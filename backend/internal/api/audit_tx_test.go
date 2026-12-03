package api

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
)

func TestAdminUpdateOrderStatusRollsBackWhenAuditInsertFails(t *testing.T) {
	router, mock, cleanup := newAdminPaymentRouter(t)
	t.Cleanup(cleanup)

	expectAdminPaymentShopResolution(mock)
	mock.ExpectBegin()
	mock.ExpectQuery("SELECT status, delivery_method, payment_status").
		WithArgs(adminPaymentOrderID, adminPaymentShopID).
		WillReturnRows(sqlmock.NewRows([]string{"status", "delivery_method", "payment_status"}).
			AddRow("confirmed", "pickup", "pending"))
	mock.ExpectExec("UPDATE orders SET status").
		WithArgs("processing", adminPaymentOrderID, adminPaymentShopID).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectExec("INSERT INTO audit_logs").
		WillReturnError(errors.New("audit table unavailable"))
	mock.ExpectRollback()

	req := httptest.NewRequest(http.MethodPut, "/api/admin/orders/"+adminPaymentOrderID+"/status",
		strings.NewReader(`{"status":"processing"}`))
	req.Header.Set("Authorization", "Bearer test-token")
	req.Header.Set("Content-Type", "application/json")
	res := httptest.NewRecorder()
	router.ServeHTTP(res, req)

	if res.Code != http.StatusInternalServerError {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusInternalServerError, res.Body.String())
	}
	if !strings.Contains(res.Body.String(), "failed to write audit log") {
		t.Fatalf("expected audit failure message: %s", res.Body.String())
	}
	// A Commit before the audit insert would not match the expected order, so
	// unmet or unexpected statements here mean the mutation was committed.
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("mutation was not rolled back with the failed audit insert: %v", err)
	}
}

func TestAdminDeleteProductRollsBackWhenAuditInsertFails(t *testing.T) {
	router, mock, closeDB := newAdminCRUDRouter(t)
	t.Cleanup(closeDB)

	expectAdminShopResolution(mock)
	mock.ExpectBegin()
	mock.ExpectExec("UPDATE products").
		WithArgs(adminCRUDProductID, adminCRUDShopID).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectExec("INSERT INTO audit_logs").
		WillReturnError(errors.New("audit table unavailable"))
	mock.ExpectRollback()

	res := performAdminJSONRequest(router, http.MethodDelete, "/api/admin/products/"+adminCRUDProductID, nil)

	if res.Code != http.StatusInternalServerError {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusInternalServerError, res.Body.String())
	}
	if !strings.Contains(res.Body.String(), "failed to write audit log") {
		t.Fatalf("expected audit failure message: %s", res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("mutation was not rolled back with the failed audit insert: %v", err)
	}
}

func TestAdminDeleteProductReportsCommitFailureAfterAudit(t *testing.T) {
	router, mock, closeDB := newAdminCRUDRouter(t)
	t.Cleanup(closeDB)

	expectAdminShopResolution(mock)
	mock.ExpectBegin()
	mock.ExpectExec("UPDATE products").
		WithArgs(adminCRUDProductID, adminCRUDShopID).
		WillReturnResult(sqlmock.NewResult(0, 1))
	expectAuditInsert(mock)
	mock.ExpectCommit().WillReturnError(errors.New("commit failed"))

	res := performAdminJSONRequest(router, http.MethodDelete, "/api/admin/products/"+adminCRUDProductID, nil)

	if res.Code != http.StatusInternalServerError {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusInternalServerError, res.Body.String())
	}
	if !strings.Contains(res.Body.String(), "failed to commit") {
		t.Fatalf("expected commit failure message: %s", res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}
