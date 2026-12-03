package api

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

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
	mock.ExpectQuery("(?s)COUNT\\(\\*\\) FILTER.*Asia/Kolkata").
		WithArgs("10000000-0000-0000-0000-000000000001").
		WillReturnRows(sqlmock.NewRows([]string{
			"orders_today", "revenue_today", "pending_orders", "orders_this_week",
			"orders_this_month", "revenue_this_week", "revenue_this_month",
		}).AddRow(2, 15000, 1, 7, 20, 53000, 125000))
	mock.ExpectQuery("FROM products").
		WithArgs("10000000-0000-0000-0000-000000000001").
		WillReturnRows(sqlmock.NewRows([]string{"total_products", "low_stock_count"}).AddRow(12, 3))
	mock.ExpectQuery("COUNT\\(DISTINCT user_id\\)").
		WithArgs("10000000-0000-0000-0000-000000000001").
		WillReturnRows(sqlmock.NewRows([]string{"total_customers"}).AddRow(5))
	mock.ExpectQuery("ORDER BY o.created_at DESC").
		WithArgs("10000000-0000-0000-0000-000000000001").
		WillReturnRows(sqlmock.NewRows([]string{
			"id", "order_number", "status", "cancel_reason", "total", "payment_method", "payment_status", "delivery_method",
			"guest_name", "guest_phone", "created_at", "customer_name", "customer_phone", "customer_email",
		}).AddRow("50000000-0000-0000-0000-000000000001", "GG-0001", "pending", nil, 15000, "cod", "pending", "delivery", "Dev Customer", "9876543210", time.Date(2026, 5, 31, 10, 0, 0, 0, time.UTC), "Dev Customer", "9876543210", ""))
	mock.ExpectQuery("ORDER BY stock ASC").
		WithArgs("10000000-0000-0000-0000-000000000001").
		WillReturnRows(sqlmock.NewRows([]string{
			"id", "category_id", "name", "slug", "description", "price", "compare_price", "images",
			"stock", "low_stock_threshold", "sku", "is_active", "hide_when_out_of_stock",
			"attributes", "created_at", "updated_at",
		}).AddRow(
			"30000000-0000-0000-0000-000000000001", "", "Widget", "widget", "Description", 1000, 0, `["https://placehold.co/100x100"]`,
			2, 5, "SKU-1", true, false, `{}`, "2026-05-31 10:00:00+00", "2026-05-31 10:00:00+00",
		))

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

	var out struct {
		Data struct {
			OrdersToday      int `json:"orders_today"`
			RevenueToday     int `json:"revenue_today"`
			OrdersThisWeek   int `json:"orders_this_week"`
			RevenueThisMonth int `json:"revenue_this_month"`
			TotalProducts    int `json:"total_products"`
			TotalCustomers   int `json:"total_customers"`
			RecentOrders     []struct {
				CreatedAt string `json:"created_at"`
			} `json:"recent_orders"`
			LowStockProducts []interface{} `json:"low_stock_products"`
		} `json:"data"`
	}
	if err := json.Unmarshal(res.Body.Bytes(), &out); err != nil {
		t.Fatalf("unmarshal dashboard response: %v", err)
	}
	if out.Data.OrdersToday != 2 || out.Data.RevenueToday != 15000 || out.Data.OrdersThisWeek != 7 || out.Data.RevenueThisMonth != 125000 {
		t.Fatalf("unexpected order dashboard metrics: %+v", out.Data)
	}
	if out.Data.TotalProducts != 12 || out.Data.TotalCustomers != 5 {
		t.Fatalf("unexpected catalog/customer metrics: %+v", out.Data)
	}
	if len(out.Data.RecentOrders) != 1 || len(out.Data.LowStockProducts) != 1 {
		t.Fatalf("expected recent order and low stock product in dashboard: %+v", out.Data)
	}
	if out.Data.RecentOrders[0].CreatedAt != "2026-05-31T10:00:00Z" {
		t.Fatalf("recent order created_at = %q", out.Data.RecentOrders[0].CreatedAt)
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
