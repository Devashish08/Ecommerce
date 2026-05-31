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

func TestAdminDashboardIncludesOperationalMetrics(t *testing.T) {
	gin.SetMode(gin.TestMode)

	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("sqlmock.New: %v", err)
	}
	defer db.Close()

	metrics := middleware.NewOperationalMetrics()
	metricsForTest(metrics, "/api/shops/:slug/orders", http.MethodPost, http.StatusBadRequest)

	expectUploadShopAdmin(mock)
	mock.ExpectQuery("FROM orders").
		WithArgs("10000000-0000-0000-0000-000000000001").
		WillReturnRows(sqlmock.NewRows([]string{"count"}).AddRow(2))
	mock.ExpectQuery("FROM orders").
		WithArgs("10000000-0000-0000-0000-000000000001").
		WillReturnRows(sqlmock.NewRows([]string{"count"}).AddRow(1))
	mock.ExpectQuery("FROM products").
		WithArgs("10000000-0000-0000-0000-000000000001").
		WillReturnRows(sqlmock.NewRows([]string{"count"}).AddRow(3))

	router, err := NewRouter(RouterDeps{
		Config:  config.Config{CORSAllowOrigins: []string{"*"}},
		DB:      db,
		Metrics: metrics,
		AuthService: fakeRouterAuthService{result: auth.VerifyTokenResult{
			User: auth.User{ID: "00000000-0000-0000-0000-000000000001", Role: "shop_admin"},
		}},
	})
	if err != nil {
		t.Fatalf("NewRouter: %v", err)
	}

	req := httptest.NewRequest(http.MethodGet, "/api/admin/dashboard", nil)
	req.Header.Set("Authorization", "Bearer test-token")
	res := httptest.NewRecorder()

	router.ServeHTTP(res, req)

	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusOK, res.Body.String())
	}
	if res.Header().Get("X-Request-Id") == "" {
		t.Fatal("expected request id response header")
	}
	if !strings.Contains(res.Body.String(), `"operational"`) {
		t.Fatalf("expected operational metrics in response: %s", res.Body.String())
	}
	if !strings.Contains(res.Body.String(), `"order_creation_failures":1`) {
		t.Fatalf("expected order creation failure count in response: %s", res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func metricsForTest(metrics *middleware.OperationalMetrics, fullPath, method string, status int) {
	router := gin.New()
	router.Use(middleware.RecordOperationalMetrics(metrics))
	router.Handle(method, fullPath, func(c *gin.Context) {
		c.Status(status)
	})

	res := httptest.NewRecorder()
	router.ServeHTTP(res, httptest.NewRequest(method, strings.Replace(fullPath, ":slug", "main", 1), nil))
}
