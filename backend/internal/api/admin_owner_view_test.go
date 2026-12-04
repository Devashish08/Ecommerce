package api

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"ecommerce/backend/internal/auth"
	"ecommerce/backend/internal/config"
	"ecommerce/backend/internal/middleware"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/gin-gonic/gin"
)

const (
	ownerViewOwnerID = "00000000-0000-0000-0000-0000000000aa"
	ownerViewShopID  = "10000000-0000-0000-0000-0000000000bb"
)

func newOwnerViewRouter(t *testing.T, user auth.User) (*gin.Engine, sqlmock.Sqlmock, func()) {
	t.Helper()
	gin.SetMode(gin.TestMode)
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("sqlmock.New: %v", err)
	}
	router, err := NewRouter(RouterDeps{
		Config:      config.Config{CORSAllowOrigins: []string{"https://shops.example"}},
		DB:          db,
		AuthService: fakeRouterAuthService{result: auth.VerifyTokenResult{User: user}},
	})
	if err != nil {
		t.Fatalf("NewRouter: %v", err)
	}
	return router, mock, func() { db.Close() }
}

func ownerViewStockRequest(shopHeader string) *http.Request {
	req := httptest.NewRequest(http.MethodPatch, "/api/admin/products/"+adminCRUDProductID+"/stock", strings.NewReader(`{"stock":7}`))
	req.Header.Set("Authorization", "Bearer test-token")
	req.Header.Set("Content-Type", "application/json")
	if shopHeader != "" {
		req.Header.Set(middleware.AdminShopHeader, shopHeader)
	}
	return req
}

func TestPlatformOwnerChangesTheNamedShopAndIsTheAuditActor(t *testing.T) {
	router, mock, closeDB := newOwnerViewRouter(t, auth.User{ID: ownerViewOwnerID, Role: "super_admin"})
	defer closeDB()

	mock.ExpectQuery(`FROM shops\s+WHERE id = \$1`).
		WithArgs(ownerViewShopID).
		WillReturnRows(sqlmock.NewRows([]string{"id", "is_active"}).AddRow(ownerViewShopID, true))
	mock.ExpectBegin()
	mock.ExpectQuery(`(?s)SELECT stock\s+FROM products\s+WHERE id = \$1 AND shop_id = \$2\s+FOR UPDATE`).
		WithArgs(adminCRUDProductID, ownerViewShopID).
		WillReturnRows(sqlmock.NewRows([]string{"stock"}).AddRow(5))
	mock.ExpectExec(`UPDATE products\s+SET stock = \$1`).
		WithArgs(7, adminCRUDProductID, ownerViewShopID).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectExec("INSERT INTO audit_logs").
		WithArgs(ownerViewOwnerID, ownerViewShopID, "super_admin", sqlmock.AnyArg(),
			"admin.product.stock.update", "product", adminCRUDProductID, jsonEqual{`{"from":5,"to":7}`}).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectCommit()

	res := httptest.NewRecorder()
	router.ServeHTTP(res, ownerViewStockRequest(ownerViewShopID))

	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body=%s", res.Code, res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestShopAdminCannotReachAnotherShopWithTheOwnerHeader(t *testing.T) {
	router, mock, closeDB := newOwnerViewRouter(t, auth.User{ID: adminCRUDUserID, Role: "shop_admin"})
	defer closeDB()

	// The product is looked up in the assigned shop, not in the shop of the header.
	expectAdminShopResolution(mock)
	expectStockLock(mock, 5)
	mock.ExpectExec(`UPDATE products\s+SET stock = \$1`).
		WithArgs(7, adminCRUDProductID, adminCRUDShopID).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectExec("INSERT INTO audit_logs").
		WithArgs(adminCRUDUserID, adminCRUDShopID, "shop_admin", sqlmock.AnyArg(),
			"admin.product.stock.update", "product", adminCRUDProductID, jsonEqual{`{"from":5,"to":7}`}).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectCommit()

	res := httptest.NewRecorder()
	router.ServeHTTP(res, ownerViewStockRequest(ownerViewShopID))

	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body=%s", res.Code, res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestPlatformOwnerWithoutAShopIsRefusedBeforeAnyQuery(t *testing.T) {
	router, mock, closeDB := newOwnerViewRouter(t, auth.User{ID: ownerViewOwnerID, Role: "super_admin"})
	defer closeDB()

	res := httptest.NewRecorder()
	router.ServeHTTP(res, ownerViewStockRequest(""))

	if res.Code != http.StatusForbidden {
		t.Fatalf("status = %d, want 403; body=%s", res.Code, res.Body.String())
	}
	if envelope := decodeErrorEnvelope(t, res); envelope.Error.Code != "SHOP_NOT_SELECTED" {
		t.Fatalf("error code = %q, want SHOP_NOT_SELECTED", envelope.Error.Code)
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestBrowserOfAnotherOriginMaySendTheOwnerHeader(t *testing.T) {
	router, _, closeDB := newOwnerViewRouter(t, auth.User{})
	defer closeDB()

	req := httptest.NewRequest(http.MethodOptions, "/api/admin/dashboard", nil)
	req.Header.Set("Origin", "https://shops.example")
	req.Header.Set("Access-Control-Request-Method", http.MethodGet)
	req.Header.Set("Access-Control-Request-Headers", "authorization,x-admin-shop-id")
	res := httptest.NewRecorder()
	router.ServeHTTP(res, req)

	allowed := strings.ToLower(res.Header().Get("Access-Control-Allow-Headers"))
	if res.Code != http.StatusNoContent || !strings.Contains(allowed, "x-admin-shop-id") {
		t.Fatalf("preflight status = %d, allowed headers = %q; want 204 with x-admin-shop-id", res.Code, allowed)
	}
}
