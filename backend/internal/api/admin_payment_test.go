package api

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"ecommerce/backend/internal/auth"
	"ecommerce/backend/internal/config"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/gin-gonic/gin"
)

const (
	adminPaymentUserID  = "00000000-0000-0000-0000-000000000001"
	adminPaymentShopID  = "10000000-0000-0000-0000-000000000001"
	adminPaymentOrderID = "30000000-0000-0000-0000-000000000001"
	adminPaymentID      = "40000000-0000-0000-0000-000000000001"
)

func TestAdminMarkOrderPaidRecordsPaymentCollection(t *testing.T) {
	router, mock, cleanup := newAdminPaymentRouter(t)
	defer cleanup()

	expectAdminPaymentShopResolution(mock)
	mock.ExpectBegin()
	mock.ExpectQuery("SELECT status, payment_status, payment_method, total").
		WithArgs(adminPaymentOrderID, adminPaymentShopID).
		WillReturnRows(sqlmock.NewRows([]string{"status", "payment_status", "payment_method", "total"}).
			AddRow("confirmed", "pending", "cod", 1250))
	mock.ExpectExec("UPDATE orders").
		WithArgs(adminPaymentOrderID, adminPaymentShopID).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectQuery("INSERT INTO payments").
		WithArgs(adminPaymentOrderID, adminPaymentShopID, "cod", 1250, adminPaymentUserID, sqlmock.AnyArg()).
		WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow(adminPaymentID))
	mock.ExpectExec("INSERT INTO audit_logs").
		WithArgs(
			adminPaymentUserID,
			adminPaymentShopID,
			"shop_admin",
			"test-request-id",
			"admin.order.mark_paid",
			"order",
			adminPaymentOrderID,
			sqlmock.AnyArg(),
		).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectCommit()

	req := httptest.NewRequest(http.MethodPut, "/api/admin/orders/"+adminPaymentOrderID+"/payment", nil)
	req.Header.Set("Authorization", "Bearer test-token")
	req.Header.Set("X-Request-Id", "test-request-id")
	res := httptest.NewRecorder()

	router.ServeHTTP(res, req)

	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusOK, res.Body.String())
	}
	if !strings.Contains(res.Body.String(), `"payment_id":"`+adminPaymentID+`"`) {
		t.Fatalf("expected payment id in response: %s", res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestAdminMarkOrderPaidAlreadyPaidDoesNotDuplicatePayment(t *testing.T) {
	router, mock, cleanup := newAdminPaymentRouter(t)
	defer cleanup()

	expectAdminPaymentShopResolution(mock)
	mock.ExpectBegin()
	mock.ExpectQuery("SELECT status, payment_status, payment_method, total").
		WithArgs(adminPaymentOrderID, adminPaymentShopID).
		WillReturnRows(sqlmock.NewRows([]string{"status", "payment_status", "payment_method", "total"}).
			AddRow("confirmed", "paid", "cod", 1250))
	mock.ExpectRollback()

	req := httptest.NewRequest(http.MethodPut, "/api/admin/orders/"+adminPaymentOrderID+"/payment", nil)
	req.Header.Set("Authorization", "Bearer test-token")
	res := httptest.NewRecorder()

	router.ServeHTTP(res, req)

	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusOK, res.Body.String())
	}
	if !strings.Contains(res.Body.String(), `"already_paid":true`) {
		t.Fatalf("expected already_paid response: %s", res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestAdminMarkOrderPaidRejectsCancelledOrder(t *testing.T) {
	router, mock, cleanup := newAdminPaymentRouter(t)
	defer cleanup()

	expectAdminPaymentShopResolution(mock)
	mock.ExpectBegin()
	mock.ExpectQuery("SELECT status, payment_status, payment_method, total").
		WithArgs(adminPaymentOrderID, adminPaymentShopID).
		WillReturnRows(sqlmock.NewRows([]string{"status", "payment_status", "payment_method", "total"}).
			AddRow("cancelled", "pending", "cod", 1250))
	mock.ExpectRollback()

	req := httptest.NewRequest(http.MethodPut, "/api/admin/orders/"+adminPaymentOrderID+"/payment", nil)
	req.Header.Set("Authorization", "Bearer test-token")
	res := httptest.NewRecorder()

	router.ServeHTTP(res, req)

	if res.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusBadRequest, res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func newAdminPaymentRouter(t *testing.T) (*gin.Engine, sqlmock.Sqlmock, func()) {
	t.Helper()
	gin.SetMode(gin.TestMode)

	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("sqlmock.New: %v", err)
	}

	router, err := NewRouter(RouterDeps{
		Config: config.Config{CORSAllowOrigins: []string{"*"}},
		DB:     db,
		AuthService: fakeAdminPaymentAuthService{result: auth.VerifyTokenResult{
			User: auth.User{ID: adminPaymentUserID, Role: "shop_admin"},
		}},
	})
	if err != nil {
		db.Close()
		t.Fatalf("NewRouter: %v", err)
	}

	return router, mock, func() { db.Close() }
}

func expectAdminPaymentShopResolution(mock sqlmock.Sqlmock) {
	mock.ExpectQuery("SELECT su.shop_id::text").
		WithArgs(adminPaymentUserID).
		WillReturnRows(sqlmock.NewRows([]string{"shop_id", "is_active"}).AddRow(adminPaymentShopID, true))
}

type fakeAdminPaymentAuthService struct {
	result auth.VerifyTokenResult
	err    error
}

func (s fakeAdminPaymentAuthService) VerifyTokenAndUpsertUser(context.Context, string) (auth.VerifyTokenResult, error) {
	return s.result, s.err
}
