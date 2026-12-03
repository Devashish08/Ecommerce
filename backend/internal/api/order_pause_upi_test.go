package api

import (
	"database/sql"
	"database/sql/driver"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
)

const pausedDefaultMessage = "This shop is not taking orders right now. Please try again later."

const (
	pickupShopSettings   = `{"pickup_enabled":true}`
	pickupUPIShopSetting = `{"pickup_enabled":true,"upi_id":"shop@okhdfc"}`
	deliveryUPISettings  = `{"pickup_enabled":true,"delivery_enabled":true,"serviceable_pincodes":["560001"],"upi_id":"shop@okhdfc"}`
	deliveryUPIBody      = `{"delivery_method":"delivery","payment_method":"upi","shipping_address":{"name":"Delivery Customer","phone":"9123456789","address_line1":"12 Main Road","city":"Bengaluru","pincode":"560001"}}`
	upiPickupBody        = `{"delivery_method":"pickup","payment_method":"upi"}`
)

// newShopControlsMock is newIdemMock for a shop whose settings the test chooses.
func newShopControlsMock(t *testing.T, shopSettings string) (*sql.DB, sqlmock.Sqlmock) {
	t.Helper()
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("sqlmock.New: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	mock.ExpectQuery("FROM shops").
		WithArgs("main").
		WillReturnRows(sqlmock.NewRows([]string{"id", "name", "slug", "city", "address", "pincode", "whatsapp_number", "settings"}).
			AddRow(idemShopID, "Main Shop", "main", "Bengaluru", "Address", "560001", "9876543210", shopSettings))
	return db, mock
}

// expectOrderShopSettings expects the read of the shop's settings that order
// placement does after the replay lookups.
func expectOrderShopSettings(mock sqlmock.Sqlmock, shopID, settings string) {
	mock.ExpectQuery(`(?s)SELECT COALESCE\(settings::text.*FROM shops.*WHERE id = \$1.*FOR SHARE`).
		WithArgs(shopID).
		WillReturnRows(sqlmock.NewRows([]string{"settings"}).AddRow(settings))
}

type errorEnvelope struct {
	Error struct {
		Code    string         `json:"code"`
		Message string         `json:"message"`
		Details map[string]any `json:"details"`
	} `json:"error"`
}

func decodeErrorEnvelope(t *testing.T, res *httptest.ResponseRecorder) errorEnvelope {
	t.Helper()
	var envelope errorEnvelope
	if err := json.Unmarshal(res.Body.Bytes(), &envelope); err != nil {
		t.Fatalf("decode %s: %v", res.Body.String(), err)
	}
	return envelope
}

func TestCreateOrderRefusedWhileShopIsPaused(t *testing.T) {
	tests := []struct {
		name        string
		shopSetting string
		wantMessage string
	}{
		{"custom message", `{"pickup_enabled":true,"orders_paused":true,"orders_paused_message":"Closed for Diwali until Friday."}`, "Closed for Diwali until Friday."},
		{"no message", `{"pickup_enabled":true,"orders_paused":true}`, pausedDefaultMessage},
		{"empty message", `{"pickup_enabled":true,"orders_paused":true,"orders_paused_message":""}`, pausedDefaultMessage},
	}
	for _, tt := range tests {
		for _, guest := range []bool{false, true} {
			name := tt.name + " signed in"
			if guest {
				name = tt.name + " guest"
			}
			t.Run(name, func(t *testing.T) {
				db, mock := newIdemMock(t)
				mock.ExpectBegin()
				if guest {
					expectFindCartBySession(mock, idemShopID, idemSessionID, idemCartID)
				} else {
					expectFindCartByUser(mock, idemShopID, idemUserID, idemCartID)
				}
				expectLockCart(mock, idemCartID, idemShopID)
				expectOrderShopSettings(mock, idemShopID, tt.shopSetting)
				// No guest limit check, cart load or insert follows: the next statement would fail the mock.
				mock.ExpectRollback()

				userID, body := idemUserID, idemUserBody
				if guest {
					userID, body = "", idemGuestBody
				}
				res := serveIdemOrder(t, db, userID, "", body)
				if res.Code != http.StatusConflict {
					t.Fatalf("status = %d, want 409; body=%s", res.Code, res.Body.String())
				}
				envelope := decodeErrorEnvelope(t, res)
				if envelope.Error.Code != "SHOP_ORDERS_PAUSED" || envelope.Error.Message != tt.wantMessage {
					t.Fatalf("error = %+v, want SHOP_ORDERS_PAUSED %q", envelope.Error, tt.wantMessage)
				}
				if err := mock.ExpectationsWereMet(); err != nil {
					t.Fatalf("unmet expectations: %v", err)
				}
			})
		}
	}
}

func TestCreateOrderAcceptedWhenPauseIsOff(t *testing.T) {
	db, mock := newIdemMock(t)
	mock.ExpectBegin()
	expectFindCartByUser(mock, idemShopID, idemUserID, idemCartID)
	expectLockCart(mock, idemCartID, idemShopID)
	expectOrderShopSettings(mock, idemShopID, `{"pickup_enabled":true,"orders_paused":false,"orders_paused_message":"Back soon"}`)
	expectCartItemsAndOrderNumber(mock)
	mock.ExpectQuery("INSERT INTO orders").
		WithArgs(idemShopID, idemUserID, "000007", 2000, 0, 0, 2000, "cod", "pickup", "null", "", "", "", "", "Customer", "9876543210", nil).
		WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow(idemOrderID))
	mock.ExpectExec("INSERT INTO order_items").WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectQuery("UPDATE products").WillReturnRows(sqlmock.NewRows([]string{"stock"}).AddRow(8))
	mock.ExpectExec("DELETE FROM cart_items").WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectCommit()

	res := serveIdemOrder(t, db, idemUserID, "", idemUserBody)
	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body=%s", res.Code, res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

// A replay returns the stored order before the pause is looked at, so a client
// that lost the answer of an order placed just before the pause still gets it.
func TestCreateOrderReplayIsAnsweredWhileShopIsPaused(t *testing.T) {
	token := idemGuestToken(idemShopID, idemKey)
	tests := []struct {
		name  string
		setup func(mock sqlmock.Sqlmock)
	}{
		{"found before the cart lock", func(mock sqlmock.Sqlmock) {
			expectReplayLookup(mock, idemKey, "", idemKeyHash(token))
		}},
		{"found after the cart lock", func(mock sqlmock.Sqlmock) {
			expectReplayLookup(mock, idemKey, "none", nil)
			expectFindCartBySession(mock, idemShopID, idemSessionID, idemCartID)
			expectLockCart(mock, idemCartID, idemShopID)
			expectReplayLookup(mock, idemKey, "", idemKeyHash(token))
		}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			// The shop is paused: the mock has no settings read, so a pause check
			// that ran before the replay would fail the test on an unexpected statement.
			db, mock := newShopControlsMock(t, `{"pickup_enabled":true,"orders_paused":true}`)
			mock.ExpectBegin()
			tt.setup(mock)
			mock.ExpectCommit()

			res := serveIdemOrder(t, db, "", idemKey, idemGuestBody)
			if res.Code != http.StatusOK {
				t.Fatalf("status = %d, want 200; body=%s", res.Code, res.Body.String())
			}
			assertStoredOrderFields(t, decodeIdemData(t, res))
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatalf("unmet expectations: %v", err)
			}
		})
	}
}

func TestCreateOrderUPIRefusedWithoutUPIID(t *testing.T) {
	for _, settings := range []string{
		pickupShopSettings,
		`{"pickup_enabled":true,"upi_id":""}`,
		`{"pickup_enabled":true,"upi_payee_name":"Main Shop"}`,
	} {
		t.Run(settings, func(t *testing.T) {
			db, mock := newIdemMock(t)
			mock.ExpectBegin()
			expectFindCartByUser(mock, idemShopID, idemUserID, idemCartID)
			expectLockCart(mock, idemCartID, idemShopID)
			expectOrderShopSettings(mock, idemShopID, settings)
			mock.ExpectRollback()

			res := serveIdemOrder(t, db, idemUserID, "", upiPickupBody)
			if res.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, want 400; body=%s", res.Code, res.Body.String())
			}
			envelope := decodeErrorEnvelope(t, res)
			if envelope.Error.Code != "VALIDATION_ERROR" || envelope.Error.Message != "This shop does not accept UPI payments" {
				t.Fatalf("error = %+v", envelope.Error)
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatalf("unmet expectations: %v", err)
			}
		})
	}
}

func TestCreateOrderUPIAcceptedWithUPIID(t *testing.T) {
	tests := []struct {
		name         string
		shopSettings string
		body         string
		wantArgs     []driver.Value
	}{
		{
			"pickup", pickupUPIShopSetting, upiPickupBody,
			[]driver.Value{idemShopID, idemUserID, "000007", 2000, 0, 0, 2000, "upi", "pickup", "null", "", "", "", "", "Customer", "9876543210", nil},
		},
		{
			"delivery", deliveryUPISettings, deliveryUPIBody,
			[]driver.Value{idemShopID, idemUserID, "000007", 2000, 0, 0, 2000, "upi", "delivery", sqlmock.AnyArg(), "", "", "", "", "Delivery Customer", "9123456789", nil},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			db, mock := newShopControlsMock(t, tt.shopSettings)
			mock.ExpectBegin()
			expectFindCartByUser(mock, idemShopID, idemUserID, idemCartID)
			expectLockCart(mock, idemCartID, idemShopID)
			expectOrderShopSettings(mock, idemShopID, tt.shopSettings)
			expectCartItemsAndOrderNumber(mock)
			mock.ExpectQuery("INSERT INTO orders").
				WithArgs(tt.wantArgs...).
				WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow(idemOrderID))
			mock.ExpectExec("INSERT INTO order_items").WillReturnResult(sqlmock.NewResult(0, 1))
			mock.ExpectQuery("UPDATE products").WillReturnRows(sqlmock.NewRows([]string{"stock"}).AddRow(8))
			mock.ExpectExec("DELETE FROM cart_items").WillReturnResult(sqlmock.NewResult(0, 1))
			mock.ExpectCommit()

			res := serveIdemOrder(t, db, idemUserID, "", tt.body)
			if res.Code != http.StatusOK {
				t.Fatalf("status = %d, want 200; body=%s", res.Code, res.Body.String())
			}
			data := decodeIdemData(t, res)
			if data["payment_method"] != "upi" || data["payment_status"] != "pending" || data["status"] != "pending" {
				t.Fatalf("order = %v, want a pending upi order with payment pending", data)
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatalf("unmet expectations: %v", err)
			}
		})
	}
}

// The existing payment rules stay: they are checked before any statement runs.
func TestCreateOrderPaymentMethodRulesNeedNoDatabase(t *testing.T) {
	tests := []struct {
		name string
		body string
	}{
		{"delivery with pay_at_store", `{"delivery_method":"delivery","payment_method":"pay_at_store","shipping_address":{"name":"A","phone":"9123456789","address_line1":"1 Road","city":"Pune","pincode":"560001"}}`},
		{"delivery without method", `{"delivery_method":"delivery","shipping_address":{"name":"A","phone":"9123456789","address_line1":"1 Road","city":"Pune","pincode":"560001"}}`},
		{"unknown method", `{"delivery_method":"pickup","payment_method":"card"}`},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			db, mock := newShopControlsMock(t, deliveryUPISettings)
			res := serveIdemOrder(t, db, idemUserID, "", tt.body)
			if res.Code != http.StatusBadRequest || decodeErrorEnvelope(t, res).Error.Code != "VALIDATION_ERROR" {
				t.Fatalf("status = %d, want 400 VALIDATION_ERROR; body=%s", res.Code, res.Body.String())
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatalf("unmet expectations: %v", err)
			}
		})
	}
}
