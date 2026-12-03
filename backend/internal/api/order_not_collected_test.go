package api

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/gin-gonic/gin"
)

const notCollectedProductID = "20000000-0000-0000-0000-000000000001"

func TestNotCollectedTransitionRules(t *testing.T) {
	tests := []struct {
		name           string
		from           string
		deliveryMethod string
		want           bool
	}{
		{"pickup ready", "ready", "pickup", true},
		{"delivery out for delivery", "out_for_delivery", "delivery", true},
		{"pickup confirmed", "confirmed", "pickup", false},
		{"pickup processing", "processing", "pickup", false},
		{"pickup pending", "pending", "pickup", false},
		{"delivery shipped", "shipped", "delivery", false},
		{"delivery ready is not a delivery status", "ready", "delivery", false},
		{"pickup out for delivery is not a pickup status", "out_for_delivery", "pickup", false},
		{"already delivered", "delivered", "pickup", false},
		{"already cancelled", "cancelled", "pickup", false},
		{"unknown delivery method", "ready", "courier", false},
		{"empty status", "", "pickup", false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := isAllowedStatusTransitionForDeliveryMethod(tt.from, "not_collected", tt.deliveryMethod); got != tt.want {
				t.Fatalf("%s -> not_collected (%s) = %v, want %v", tt.from, tt.deliveryMethod, got, tt.want)
			}
		})
	}

	// not_collected is terminal, and the forward step from ready and from
	// out_for_delivery is still there next to it.
	for _, to := range []string{"delivered", "cancelled", "ready", "pending", "confirmed"} {
		if isAllowedStatusTransitionForDeliveryMethod("not_collected", to, "pickup") {
			t.Errorf("not_collected -> %s was allowed", to)
		}
	}
	if !isAllowedStatusTransitionForDeliveryMethod("ready", "delivered", "pickup") ||
		!isAllowedStatusTransitionForDeliveryMethod("out_for_delivery", "delivered", "delivery") {
		t.Error("the forward step from ready and from out_for_delivery was lost")
	}
	if !isKnownOrderStatus("not_collected") {
		t.Error("not_collected is not a known status, so the admin list filter would refuse it")
	}
	if !orderStatusRestoresStock("not_collected") || isCancellableOrderStatus("not_collected") {
		t.Error("not_collected must restore stock and must not be cancellable")
	}
}

func expectNotCollectedOrderLock(mock sqlmock.Sqlmock, status, deliveryMethod, paymentStatus string) {
	mock.ExpectBegin()
	mock.ExpectQuery("SELECT status, delivery_method, payment_status").
		WithArgs(adminPaymentOrderID, adminPaymentShopID).
		WillReturnRows(sqlmock.NewRows([]string{"status", "delivery_method", "payment_status"}).
			AddRow(status, deliveryMethod, paymentStatus))
}

func putOrderStatus(t *testing.T, router *gin.Engine, status string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(http.MethodPut, "/api/admin/orders/"+adminPaymentOrderID+"/status",
		strings.NewReader(`{"status":"`+status+`"}`))
	req.Header.Set("Authorization", "Bearer test-token")
	req.Header.Set("Content-Type", "application/json")
	res := httptest.NewRecorder()
	router.ServeHTTP(res, req)
	return res
}

func TestAdminMarkNotCollectedRestoresStockAndAudits(t *testing.T) {
	for _, tt := range []struct{ deliveryMethod, from string }{
		{"pickup", "ready"},
		{"delivery", "out_for_delivery"},
	} {
		t.Run(tt.deliveryMethod, func(t *testing.T) {
			router, mock, cleanup := newAdminPaymentRouter(t)
			t.Cleanup(cleanup)

			expectAdminPaymentShopResolution(mock)
			expectNotCollectedOrderLock(mock, tt.from, tt.deliveryMethod, "pending")
			mock.ExpectQuery("FROM order_items").
				WithArgs(adminPaymentOrderID).
				WillReturnRows(sqlmock.NewRows([]string{"product_id", "quantity"}).AddRow(notCollectedProductID, 3))
			mock.ExpectExec("UPDATE products").
				WithArgs(3, notCollectedProductID, adminPaymentShopID).
				WillReturnResult(sqlmock.NewResult(0, 1))
			mock.ExpectExec("UPDATE orders").
				WithArgs("not_collected", adminPaymentOrderID, adminPaymentShopID).
				WillReturnResult(sqlmock.NewResult(0, 1))
			mock.ExpectExec("INSERT INTO audit_logs").
				WithArgs(adminPaymentUserID, adminPaymentShopID, "shop_admin", sqlmock.AnyArg(),
					"admin.order.status_update", "order", adminPaymentOrderID,
					jsonEqual{`{"from":"` + tt.from + `","to":"not_collected","delivery_method":"` + tt.deliveryMethod + `"}`}).
				WillReturnResult(sqlmock.NewResult(0, 1))
			mock.ExpectCommit()

			res := putOrderStatus(t, router, "not_collected")
			if res.Code != http.StatusOK || !strings.Contains(res.Body.String(), `"status":"not_collected"`) {
				t.Fatalf("status = %d, want 200 not_collected; body=%s", res.Code, res.Body.String())
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatalf("unmet expectations: %v", err)
			}
		})
	}
}

func TestAdminMarkNotCollectedRefusals(t *testing.T) {
	tests := []struct {
		name           string
		status         string
		deliveryMethod string
		paymentStatus  string
		wantMessage    string
	}{
		{"pickup order still confirmed", "confirmed", "pickup", "pending", "invalid status transition"},
		{"pickup order still processing", "processing", "pickup", "pending", "invalid status transition"},
		{"delivery order only shipped", "shipped", "delivery", "pending", "invalid status transition"},
		{"delivery order at the pickup status", "ready", "delivery", "pending", "invalid status transition"},
		{"pickup order at the delivery status", "out_for_delivery", "pickup", "pending", "invalid status transition"},
		{"delivered order", "delivered", "pickup", "pending", "invalid status transition"},
		{"cancelled order", "cancelled", "pickup", "pending", "invalid status transition"},
		{"paid pickup order", "ready", "pickup", "paid", "paid orders cannot be marked not collected without a refund workflow"},
		{"paid delivery order", "out_for_delivery", "delivery", "paid", "paid orders cannot be marked not collected without a refund workflow"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			router, mock, cleanup := newAdminPaymentRouter(t)
			t.Cleanup(cleanup)

			expectAdminPaymentShopResolution(mock)
			// No stock restore, update or audit follows: the next statement would fail the mock.
			expectNotCollectedOrderLock(mock, tt.status, tt.deliveryMethod, tt.paymentStatus)
			mock.ExpectRollback()

			res := putOrderStatus(t, router, "not_collected")
			if res.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, want 400; body=%s", res.Code, res.Body.String())
			}
			envelope := decodeErrorEnvelope(t, res)
			if envelope.Error.Code != "STATUS_NOT_ALLOWED" || envelope.Error.Message != tt.wantMessage {
				t.Fatalf("error = %+v, want STATUS_NOT_ALLOWED %q", envelope.Error, tt.wantMessage)
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatalf("unmet expectations: %v", err)
			}
		})
	}
}

func TestAdminMarkNotCollectedTwiceDoesNotRestoreStockAgain(t *testing.T) {
	router, mock, cleanup := newAdminPaymentRouter(t)
	t.Cleanup(cleanup)

	expectAdminPaymentShopResolution(mock)
	expectNotCollectedOrderLock(mock, "not_collected", "pickup", "pending")
	mock.ExpectRollback()

	res := putOrderStatus(t, router, "not_collected")
	if res.Code != http.StatusOK || !strings.Contains(res.Body.String(), `"already":true`) {
		t.Fatalf("status = %d, want 200 already; body=%s", res.Code, res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestAdminMarkOrderPaidRefusesNotCollectedOrder(t *testing.T) {
	router, mock, cleanup := newAdminPaymentRouter(t)
	t.Cleanup(cleanup)

	expectAdminPaymentShopResolution(mock)
	mock.ExpectBegin()
	mock.ExpectQuery("SELECT status, payment_status, payment_method, total").
		WithArgs(adminPaymentOrderID, adminPaymentShopID).
		WillReturnRows(sqlmock.NewRows([]string{"status", "payment_status", "payment_method", "total"}).
			AddRow("not_collected", "pending", "upi", 1250))
	mock.ExpectRollback()

	req := httptest.NewRequest(http.MethodPut, "/api/admin/orders/"+adminPaymentOrderID+"/payment", nil)
	req.Header.Set("Authorization", "Bearer test-token")
	res := httptest.NewRecorder()
	router.ServeHTTP(res, req)

	if res.Code != http.StatusBadRequest || decodeErrorEnvelope(t, res).Error.Code != "STATUS_NOT_ALLOWED" {
		t.Fatalf("status = %d, want 400 STATUS_NOT_ALLOWED; body=%s", res.Code, res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

// The payment row carries the method of the order, so a UPI order is recorded as UPI.
func TestAdminMarkUPIOrderPaidRecordsUPIMethod(t *testing.T) {
	router, mock, cleanup := newAdminPaymentRouter(t)
	t.Cleanup(cleanup)

	expectAdminPaymentShopResolution(mock)
	mock.ExpectBegin()
	mock.ExpectQuery("SELECT status, payment_status, payment_method, total").
		WithArgs(adminPaymentOrderID, adminPaymentShopID).
		WillReturnRows(sqlmock.NewRows([]string{"status", "payment_status", "payment_method", "total"}).
			AddRow("pending", "pending", "upi", 1250))
	mock.ExpectExec("UPDATE orders").
		WithArgs(adminPaymentOrderID, adminPaymentShopID).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectQuery("INSERT INTO payments").
		WithArgs(adminPaymentOrderID, adminPaymentShopID, "upi", 1250, adminPaymentUserID, sqlmock.AnyArg()).
		WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow(adminPaymentID))
	mock.ExpectExec("INSERT INTO audit_logs").
		WithArgs(adminPaymentUserID, adminPaymentShopID, "shop_admin", sqlmock.AnyArg(),
			"admin.order.mark_paid", "order", adminPaymentOrderID,
			jsonEqual{`{"from":"pending","to":"paid","method":"upi","amount":1250,"payment_id":"` + adminPaymentID + `"}`}).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectCommit()

	req := httptest.NewRequest(http.MethodPut, "/api/admin/orders/"+adminPaymentOrderID+"/payment", nil)
	req.Header.Set("Authorization", "Bearer test-token")
	res := httptest.NewRecorder()
	router.ServeHTTP(res, req)

	if res.Code != http.StatusOK || !strings.Contains(res.Body.String(), `"payment_status":"paid"`) {
		t.Fatalf("status = %d, want 200 paid; body=%s", res.Code, res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}
