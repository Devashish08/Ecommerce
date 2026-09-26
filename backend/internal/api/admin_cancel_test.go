package api

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
)

func TestAdminCancelAlreadyCancelledDoesNotRestoreStock(t *testing.T) {
	router, mock, cleanup := newAdminPaymentRouter(t)
	t.Cleanup(cleanup)

	expectAdminPaymentShopResolution(mock)
	mock.ExpectBegin()
	mock.ExpectQuery("SELECT status, delivery_method, payment_status").
		WithArgs(adminPaymentOrderID, adminPaymentShopID).
		WillReturnRows(sqlmock.NewRows([]string{"status", "delivery_method", "payment_status"}).
			AddRow("cancelled", "pickup", "pending"))
	mock.ExpectRollback()

	req := httptest.NewRequest(http.MethodPut, "/api/admin/orders/"+adminPaymentOrderID+"/status",
		strings.NewReader(`{"status":"cancelled"}`))
	req.Header.Set("Authorization", "Bearer test-token")
	req.Header.Set("Content-Type", "application/json")
	res := httptest.NewRecorder()
	router.ServeHTTP(res, req)

	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusOK, res.Body.String())
	}
	if !strings.Contains(res.Body.String(), `"already":true`) {
		t.Fatalf("expected idempotent response: %s", res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}
