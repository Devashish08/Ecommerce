package api

import (
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"encoding/json/v2"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"ecommerce/backend/internal/auth"
	"ecommerce/backend/internal/config"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgconn"
)

const (
	idemShopID    = "10000000-0000-0000-0000-000000000001"
	idemCartID    = "10000000-0000-0000-0000-000000000002"
	idemSessionID = "00000000-0000-0000-0000-000000000001"
	idemUserID    = "00000000-0000-0000-0000-000000000002"
	idemOtherUser = "00000000-0000-0000-0000-000000000003"
	idemProductID = "20000000-0000-0000-0000-000000000001"
	idemItemID    = "30000000-0000-0000-0000-000000000001"
	idemOrderID   = "40000000-0000-0000-0000-000000000001"
	idemKey       = "0b9d2c7e-5a41-4f0e-9a3d-7c1f2e8b6a10"

	idemGuestBody = `{"delivery_method":"pickup","payment_method":"cod","guest_name":"Guest User","guest_phone":"9876543210"}`
	idemUserBody  = `{"delivery_method":"pickup","payment_method":"cod"}`
)

var idemCreatedAt = time.Date(2026, 12, 1, 10, 30, 0, 0, time.UTC)

// idemKeyHash and idemGuestToken restate the specified formulas on purpose, so a
// change in the production helpers cannot silently change what the tests expect.
func idemKeyHash(key string) string {
	sum := sha256.Sum256([]byte(key))
	return hex.EncodeToString(sum[:])
}

func idemGuestToken(shopID, key string) string {
	sum := sha256.Sum256([]byte("guest-order-token" + "\x00" + shopID + "\x00" + key))
	return base64.RawURLEncoding.EncodeToString(sum[:])
}

// expectReplayLookup expects the idempotency lookup. A userID of "none" returns no row.
func expectReplayLookup(mock sqlmock.Sqlmock, key, userID string, storedTokenHash any) {
	rows := sqlmock.NewRows([]string{
		"id", "order_number", "status", "subtotal", "discount", "delivery_charge", "total",
		"payment_method", "payment_status", "delivery_method", "created_at", "user_id", "guest_access_token_hash",
	})
	if userID != "none" {
		var storedUser any
		if userID != "" {
			storedUser = userID
		}
		rows.AddRow(idemOrderID, "000007", "confirmed", 2000, 0, 0, 2000, "cod", "pending", "pickup", idemCreatedAt, storedUser, storedTokenHash)
	}
	mock.ExpectQuery(`FROM orders WHERE shop_id = \$1 AND idempotency_key_hash = \$2`).
		WithArgs(idemShopID, idemKeyHash(key)).
		WillReturnRows(rows)
}

func expectCartItemsAndOrderNumber(mock sqlmock.Sqlmock) {
	mock.ExpectQuery("LEFT JOIN products p").
		WithArgs(idemCartID).
		WillReturnRows(sqlmock.NewRows([]string{
			"cart_item_id", "product_id", "quantity", "name", "price", "stock", "is_active", "product_shop_id",
		}).AddRow(idemItemID, idemProductID, 2, "Widget", 1000, 10, true, idemShopID))
	mock.ExpectExec("INSERT INTO order_counters").WithArgs(idemShopID).WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectQuery("UPDATE order_counters").WithArgs(idemShopID).
		WillReturnRows(sqlmock.NewRows([]string{"next_number"}).AddRow(7))
}

// expectGuestLimitCheck expects the per-phone advisory lock and the count of the
// guest orders that still wait for the shop.
func expectGuestLimitCheck(mock sqlmock.Sqlmock, shopID, phone string, pending int) {
	mock.ExpectExec(`SELECT pg_advisory_xact_lock\(hashtextextended\(\$1, 0\)\)`).
		WithArgs("guest-order-limit:" + shopID + ":" + phone).
		WillReturnResult(sqlmock.NewResult(0, 0))
	mock.ExpectQuery(`(?s)SELECT COUNT\(\*\)\s+FROM orders\s+WHERE shop_id = \$1 AND user_id IS NULL AND guest_phone = \$2 AND status = 'pending'`).
		WithArgs(shopID, phone).
		WillReturnRows(sqlmock.NewRows([]string{"count"}).AddRow(pending))
}

// serveIdemOrder posts an order as the signed-in user, or as a guest when userID is empty.
func serveIdemOrder(t *testing.T, db *sql.DB, userID, key, body string) *httptest.ResponseRecorder {
	t.Helper()
	gin.SetMode(gin.TestMode)
	authService := fakeRouterAuthService{}
	if userID != "" {
		authService = fakeRouterAuthService{result: auth.VerifyTokenResult{
			User: auth.User{ID: userID, Role: "customer", Name: "Customer", Phone: "+919876543210"},
		}}
	}
	router, err := NewRouter(RouterDeps{Config: config.Config{CORSAllowOrigins: []string{"*"}}, DB: db, AuthService: authService})
	if err != nil {
		t.Fatalf("NewRouter: %v", err)
	}
	req := httptest.NewRequest(http.MethodPost, "/api/shops/main/orders", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	if userID != "" {
		req.Header.Set("Authorization", "Bearer test-token")
	} else {
		req.Header.Set("X-Session-Id", idemSessionID)
	}
	if key != "" {
		req.Header.Set("Idempotency-Key", key)
	}
	res := httptest.NewRecorder()
	router.ServeHTTP(res, req)
	return res
}

func newIdemMock(t *testing.T) (*sql.DB, sqlmock.Sqlmock) {
	t.Helper()
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("sqlmock.New: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	expectActiveShop(mock)
	return db, mock
}

func decodeIdemData(t *testing.T, res *httptest.ResponseRecorder) map[string]any {
	t.Helper()
	var envelope struct {
		Data  map[string]any `json:"data"`
		Error map[string]any `json:"error"`
	}
	if err := json.Unmarshal(res.Body.Bytes(), &envelope); err != nil {
		t.Fatalf("decode %s: %v", res.Body.String(), err)
	}
	if envelope.Data == nil {
		return map[string]any{"error": envelope.Error}
	}
	return envelope.Data
}

func assertIdemConflict(t *testing.T, res *httptest.ResponseRecorder) {
	t.Helper()
	if res.Code != http.StatusConflict {
		t.Fatalf("status = %d, want 409; body=%s", res.Code, res.Body.String())
	}
	body := res.Body.String()
	if !strings.Contains(body, `"IDEMPOTENCY_KEY_CONFLICT"`) || !strings.Contains(body, "this Idempotency-Key was used for another order") {
		t.Fatalf("unexpected conflict body: %s", body)
	}
}

func assertStoredOrderFields(t *testing.T, data map[string]any) {
	t.Helper()
	want := map[string]any{
		"id": idemOrderID, "shop_id": idemShopID, "order_number": "000007", "status": "confirmed",
		"subtotal": float64(2000), "discount": float64(0), "delivery_charge": float64(0), "total": float64(2000),
		"payment_method": "cod", "payment_status": "pending", "delivery_method": "pickup",
		"created_at": "2026-12-01T10:30:00Z", "replayed": true,
	}
	for k, v := range want {
		if data[k] != v {
			t.Errorf("%s = %v, want %v", k, data[k], v)
		}
	}
}

func TestCreateOrderReplayBySignedInUser(t *testing.T) {
	db, mock := newIdemMock(t)
	mock.ExpectBegin()
	expectReplayLookup(mock, idemKey, idemUserID, nil)
	mock.ExpectCommit()

	res := serveIdemOrder(t, db, idemUserID, idemKey, idemUserBody)
	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body=%s", res.Code, res.Body.String())
	}
	data := decodeIdemData(t, res)
	assertStoredOrderFields(t, data)
	if _, ok := data["guest_access_token"]; ok {
		t.Fatalf("signed-in order must not carry guest_access_token: %s", res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestCreateOrderReplayByGuestReturnsDerivedToken(t *testing.T) {
	token := idemGuestToken(idemShopID, idemKey)
	db, mock := newIdemMock(t)
	mock.ExpectBegin()
	expectReplayLookup(mock, idemKey, "", idemKeyHash(token))
	mock.ExpectCommit()

	res := serveIdemOrder(t, db, "", idemKey, idemGuestBody)
	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body=%s", res.Code, res.Body.String())
	}
	data := decodeIdemData(t, res)
	assertStoredOrderFields(t, data)
	if data["guest_access_token"] != token {
		t.Fatalf("guest_access_token = %v, want %s", data["guest_access_token"], token)
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestCreateOrderReplayRefusedForAnotherOwner(t *testing.T) {
	tests := []struct {
		name          string
		requestUserID string
		body          string
		storedUser    string
		storedHash    any
	}{
		{"order of another user", idemUserID, idemUserBody, idemOtherUser, nil},
		{"guest request for a user order", "", idemGuestBody, idemOtherUser, nil},
		{"user request for a guest order", idemUserID, idemUserBody, "", idemKeyHash(idemGuestToken(idemShopID, idemKey))},
		{"guest order stored under another token", "", idemGuestBody, "", idemKeyHash("some-other-token")},
		{"guest order without a stored token", "", idemGuestBody, "", nil},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			db, mock := newIdemMock(t)
			mock.ExpectBegin()
			expectReplayLookup(mock, idemKey, tt.storedUser, tt.storedHash)
			mock.ExpectRollback()

			res := serveIdemOrder(t, db, tt.requestUserID, idemKey, tt.body)
			assertIdemConflict(t, res)
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatalf("unmet expectations: %v", err)
			}
		})
	}
}

func TestCreateOrderRejectsInvalidIdempotencyKey(t *testing.T) {
	for _, key := range []string{
		strings.Repeat("a", 19),
		strings.Repeat("a", 129),
		"abcdefghij abcdefghij",
		"abcdefghij.abcdefghij",
		"abcdefghij/abcdefghij",
		"abcdefghijklmnopqrsté",
	} {
		t.Run(key, func(t *testing.T) {
			db, mock := newIdemMock(t)
			res := serveIdemOrder(t, db, idemUserID, key, idemUserBody)
			if res.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, want 400; body=%s", res.Code, res.Body.String())
			}
			body := res.Body.String()
			if !strings.Contains(body, `"VALIDATION_ERROR"`) || !strings.Contains(body, "Idempotency-Key must be 20 to 128 characters of letters, digits, ") {
				t.Fatalf("unexpected body: %s", body)
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatalf("unmet expectations: %v", err)
			}
		})
	}
}

func TestCreateOrderAcceptsKeyBoundaryLengths(t *testing.T) {
	for name, key := range map[string]string{"20 characters": strings.Repeat("a", 20), "128 characters": strings.Repeat("A-_9", 32)} {
		t.Run(name, func(t *testing.T) {
			db, mock := newIdemMock(t)
			mock.ExpectBegin()
			mock.ExpectQuery(`FROM orders WHERE shop_id = \$1 AND idempotency_key_hash = \$2`).
				WithArgs(idemShopID, idemKeyHash(key)).
				WillReturnError(sql.ErrConnDone)
			mock.ExpectRollback()
			res := serveIdemOrder(t, db, idemUserID, key, idemUserBody)
			if res.Code != http.StatusInternalServerError {
				t.Fatalf("status = %d, want 500 from the lookup error; body=%s", res.Code, res.Body.String())
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatalf("unmet expectations: %v", err)
			}
		})
	}
}

func TestCreateOrderReplayFoundAfterCartLock(t *testing.T) {
	db, mock := newIdemMock(t)
	mock.ExpectBegin()
	expectReplayLookup(mock, idemKey, "none", nil)
	expectFindCartByUser(mock, idemShopID, idemUserID, idemCartID)
	expectLockCart(mock, idemCartID, idemShopID)
	expectReplayLookup(mock, idemKey, idemUserID, nil)
	mock.ExpectCommit()

	res := serveIdemOrder(t, db, idemUserID, idemKey, idemUserBody)
	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body=%s", res.Code, res.Body.String())
	}
	assertStoredOrderFields(t, decodeIdemData(t, res))
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestCreateOrderWithKeyStoresKeyHash(t *testing.T) {
	token := idemGuestToken(idemShopID, idemKey)
	tests := []struct {
		name       string
		userID     string
		body       string
		wantUser   any
		wantHash   any
		wantGuest  string
		wantGuestN string
	}{
		{"guest", "", idemGuestBody, nil, idemKeyHash(token), "Guest User", "9876543210"},
		{"signed in", idemUserID, idemUserBody, idemUserID, "", "", ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			db, mock := newIdemMock(t)
			mock.ExpectBegin()
			expectReplayLookup(mock, idemKey, "none", nil)
			if tt.userID == "" {
				expectFindCartBySession(mock, idemShopID, idemSessionID, idemCartID)
			} else {
				expectFindCartByUser(mock, idemShopID, tt.userID, idemCartID)
			}
			expectLockCart(mock, idemCartID, idemShopID)
			expectReplayLookup(mock, idemKey, "none", nil)
			expectOrderShopSettings(mock, idemShopID, pickupShopSettings)
			if tt.userID == "" {
				expectGuestLimitCheck(mock, idemShopID, "9876543210", 0)
			}
			expectCartItemsAndOrderNumber(mock)
			mock.ExpectQuery("INSERT INTO orders").
				WithArgs(idemShopID, tt.wantUser, "000007", 2000, 0, 0, 2000, "cod", "pickup", "null", "",
					tt.wantGuest, tt.wantGuestN, tt.wantHash, orDefault(tt.wantGuest, "Customer"), "9876543210", idemKeyHash(idemKey)).
				WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow(idemOrderID))
			mock.ExpectExec("INSERT INTO order_items").
				WithArgs(idemOrderID, idemProductID, "Widget", 2, 1000, 2000).
				WillReturnResult(sqlmock.NewResult(0, 1))
			mock.ExpectQuery("UPDATE products").WithArgs(2, idemProductID, idemShopID).
				WillReturnRows(sqlmock.NewRows([]string{"stock"}).AddRow(8))
			mock.ExpectExec("DELETE FROM cart_items").WithArgs(idemCartID).WillReturnResult(sqlmock.NewResult(0, 1))
			mock.ExpectCommit()

			res := serveIdemOrder(t, db, tt.userID, idemKey, tt.body)
			if res.Code != http.StatusOK {
				t.Fatalf("status = %d, want 200; body=%s", res.Code, res.Body.String())
			}
			data := decodeIdemData(t, res)
			if _, replayed := data["replayed"]; replayed {
				t.Fatalf("a fresh order must not carry replayed: %s", res.Body.String())
			}
			if tt.userID == "" && data["guest_access_token"] != token {
				t.Fatalf("guest_access_token = %v, want derived token %s", data["guest_access_token"], token)
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatalf("unmet expectations: %v", err)
			}
		})
	}
}

func TestCreateOrderInsertKeyConflictAnswers409(t *testing.T) {
	db, mock := newIdemMock(t)
	mock.ExpectBegin()
	expectReplayLookup(mock, idemKey, "none", nil)
	expectFindCartByUser(mock, idemShopID, idemUserID, idemCartID)
	expectLockCart(mock, idemCartID, idemShopID)
	expectReplayLookup(mock, idemKey, "none", nil)
	expectOrderShopSettings(mock, idemShopID, pickupShopSettings)
	expectCartItemsAndOrderNumber(mock)
	mock.ExpectQuery("INSERT INTO orders").
		WillReturnError(&pgconn.PgError{Code: "23505", ConstraintName: "orders_shop_idempotency_key_idx"})
	mock.ExpectRollback()

	res := serveIdemOrder(t, db, idemUserID, idemKey, idemUserBody)
	assertIdemConflict(t, res)
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestCreateOrderWithoutKeyRunsNoLookup(t *testing.T) {
	db, mock := newIdemMock(t)
	mock.ExpectBegin()
	expectFindCartByUser(mock, idemShopID, idemUserID, idemCartID)
	expectLockCart(mock, idemCartID, idemShopID)
	expectOrderShopSettings(mock, idemShopID, pickupShopSettings)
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

func TestIdempotencyKeyAllowedInCORS(t *testing.T) {
	gin.SetMode(gin.TestMode)
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	_ = mock
	router, err := NewRouter(RouterDeps{Config: config.Config{CORSAllowOrigins: []string{"http://shop.example"}}, DB: db, AuthService: fakeRouterAuthService{}})
	if err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest(http.MethodOptions, "/api/shops/main/orders", nil)
	req.Header.Set("Origin", "http://shop.example")
	req.Header.Set("Access-Control-Request-Method", "POST")
	req.Header.Set("Access-Control-Request-Headers", "idempotency-key")
	res := httptest.NewRecorder()
	router.ServeHTTP(res, req)
	if allowed := res.Header().Get("Access-Control-Allow-Headers"); !strings.Contains(strings.ToLower(allowed), "idempotency-key") {
		t.Fatalf("Access-Control-Allow-Headers = %q, want it to list Idempotency-Key", allowed)
	}
}

func orDefault(value, fallback string) string {
	if value == "" {
		return fallback
	}
	return value
}

// --- guest order limit ---

func TestCreateOrderRefusesGuestOverTheLimit(t *testing.T) {
	phoneVariants := map[string]string{
		"plain number":      idemGuestBody,
		"number with +91":   `{"delivery_method":"pickup","payment_method":"cod","guest_name":"Guest User","guest_phone":"+91 98765 43210"}`,
		"number with 0":     `{"delivery_method":"pickup","payment_method":"cod","guest_name":"Guest User","guest_phone":"09876543210"}`,
		"contact differs":   `{"delivery_method":"pickup","payment_method":"cod","guest_name":"Guest User","guest_phone":"9876543210","contact_phone":"9123456789"}`,
		"surrounding space": `{"delivery_method":"pickup","payment_method":"cod","guest_name":"Guest User","guest_phone":"  9876543210  "}`,
	}
	for name, body := range phoneVariants {
		for _, withKey := range []bool{false, true} {
			for _, pending := range []int{2, 5} {
				t.Run(fmt.Sprintf("%s key=%v pending=%d", name, withKey, pending), func(t *testing.T) {
					key := ""
					if withKey {
						key = idemKey
					}
					db, mock := newIdemMock(t)
					mock.ExpectBegin()
					if withKey {
						expectReplayLookup(mock, key, "none", nil)
					}
					expectFindCartBySession(mock, idemShopID, idemSessionID, idemCartID)
					expectLockCart(mock, idemCartID, idemShopID)
					if withKey {
						expectReplayLookup(mock, key, "none", nil)
					}
					expectOrderShopSettings(mock, idemShopID, pickupShopSettings)
					expectGuestLimitCheck(mock, idemShopID, "9876543210", pending)
					// No cart load and no insert follow: the next statement would fail the mock.
					mock.ExpectRollback()

					res := serveIdemOrder(t, db, "", key, body)
					if res.Code != http.StatusConflict {
						t.Fatalf("status = %d, want 409; body=%s", res.Code, res.Body.String())
					}
					var envelope struct {
						Error struct {
							Code    string         `json:"code"`
							Message string         `json:"message"`
							Details map[string]any `json:"details"`
						} `json:"error"`
					}
					if err := json.Unmarshal(res.Body.Bytes(), &envelope); err != nil {
						t.Fatalf("decode %s: %v", res.Body.String(), err)
					}
					if envelope.Error.Code != "GUEST_ORDER_LIMIT" {
						t.Fatalf("code = %q, want GUEST_ORDER_LIMIT; body=%s", envelope.Error.Code, res.Body.String())
					}
					const wantMessage = "You already have 2 orders waiting for the shop to confirm. Wait for the shop, or cancel one of them."
					if envelope.Error.Message != wantMessage {
						t.Fatalf("message = %q", envelope.Error.Message)
					}
					if envelope.Error.Details["limit"] != float64(2) {
						t.Fatalf("details = %v, want limit 2", envelope.Error.Details)
					}
					if err := mock.ExpectationsWereMet(); err != nil {
						t.Fatalf("unmet expectations: %v", err)
					}
				})
			}
		}
	}
}

func TestCreateOrderAcceptsGuestBelowTheLimit(t *testing.T) {
	db, mock := newIdemMock(t)
	mock.ExpectBegin()
	expectFindCartBySession(mock, idemShopID, idemSessionID, idemCartID)
	expectLockCart(mock, idemCartID, idemShopID)
	expectOrderShopSettings(mock, idemShopID, pickupShopSettings)
	expectGuestLimitCheck(mock, idemShopID, "9876543210", 1)
	expectCartItemsAndOrderNumber(mock)
	mock.ExpectQuery("INSERT INTO orders").
		WithArgs(idemShopID, nil, "000007", 2000, 0, 0, 2000, "cod", "pickup", "null", "",
			"Guest User", "9876543210", sqlmock.AnyArg(), "Guest User", "9876543210", nil).
		WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow(idemOrderID))
	mock.ExpectExec("INSERT INTO order_items").WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectQuery("UPDATE products").WillReturnRows(sqlmock.NewRows([]string{"stock"}).AddRow(8))
	mock.ExpectExec("DELETE FROM cart_items").WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectCommit()

	res := serveIdemOrder(t, db, "", "", idemGuestBody)
	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body=%s", res.Code, res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

// The mock expects its statements in order, so a lock or a count that ran for a
// signed-in user would not match the cart load and would fail the test.
func TestCreateOrderSignedInUserRunsNoGuestLimitCheck(t *testing.T) {
	db, mock := newIdemMock(t)
	mock.ExpectBegin()
	expectFindCartByUser(mock, idemShopID, idemUserID, idemCartID)
	expectLockCart(mock, idemCartID, idemShopID)
	expectOrderShopSettings(mock, idemShopID, pickupShopSettings)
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

// A replay returns before the limit check, also the replay that is found only
// after the cart lock. A guest at the limit must still get the order back.
func TestCreateOrderGuestReplayIsNotBlockedByTheLimit(t *testing.T) {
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
			db, mock := newIdemMock(t)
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
