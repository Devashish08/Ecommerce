package api

import (
	"encoding/json/v2"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"ecommerce/backend/internal/auth"
	"ecommerce/backend/internal/config"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/gin-gonic/gin"
)

func TestCreateOrderRejectsUnusableContact(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, tt := range []struct{ name, fields, profileName, profilePhone string }{
		{"missing phone", ``, "Customer", ""},
		{"missing name", ``, "", "+919876543210"},
		{"invalid explicit phone", `,"contact_phone":"abc9876543210"`, "Customer", "+919876543210"},
		{"overlong explicit name", `,"contact_name":"` + strings.Repeat("界", 121) + `"`, "Customer", "+919876543210"},
		{"invalid profile phone", ``, "Customer", "1234"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			db, mock, err := sqlmock.New()
			if err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() { _ = db.Close() })
			expectActiveShop(mock)
			router, err := NewRouter(RouterDeps{Config: config.Config{CORSAllowOrigins: []string{"*"}}, DB: db,
				AuthService: fakeRouterAuthService{result: auth.VerifyTokenResult{User: auth.User{
					ID: "00000000-0000-0000-0000-000000000002", Role: "customer", Name: tt.profileName, Phone: tt.profilePhone}}}})
			if err != nil {
				t.Fatal(err)
			}
			req := httptest.NewRequest(http.MethodPost, "/api/shops/main/orders", strings.NewReader(`{"delivery_method":"pickup","payment_method":"cod"`+tt.fields+`}`))
			req.Header.Set("Authorization", "Bearer test-token")
			req.Header.Set("Content-Type", "application/json")
			res := httptest.NewRecorder()
			router.ServeHTTP(res, req)
			if res.Code != http.StatusBadRequest || !strings.Contains(res.Body.String(), `"VALIDATION_ERROR"`) || !strings.Contains(res.Body.String(), "contact_") {
				t.Fatalf("status=%d body=%s", res.Code, res.Body.String())
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatal(err)
			}
		})
	}
}

func TestAdminOrderContactFields(t *testing.T) {
	gin.SetMode(gin.TestMode)
	const shopID = "10000000-0000-0000-0000-000000000001"
	const orderID = "40000000-0000-0000-0000-000000000001"
	createdAt := time.Date(2026, 9, 26, 0, 0, 0, 0, time.UTC)
	for _, surface := range []string{"list", "detail", "recent"} {
		t.Run(surface, func(t *testing.T) {
			db, mock, err := sqlmock.New()
			if err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() { _ = db.Close() })
			if surface != "recent" {
				expectUploadShopAdmin(mock)
			}
			if surface == "list" {
				mock.ExpectQuery("SELECT COUNT.*FROM orders o WHERE o.shop_id").WithArgs(shopID).
					WillReturnRows(sqlmock.NewRows([]string{"count"}).AddRow(1))
			}
			query := mock.ExpectQuery(`LEFT JOIN users u ON u.id = o.user_id.*WHERE .*o.shop_id =`)
			if surface == "detail" {
				query.WithArgs(orderID, shopID).WillReturnRows(sqlmock.NewRows([]string{
					"id", "number", "status", "cancel_reason", "subtotal", "discount", "delivery", "total", "payment_method", "payment_status",
					"delivery_method", "address", "notes", "guest_name", "guest_phone", "created_at", "customer_name", "customer_phone", "customer_email",
				}).AddRow(orderID, "000001", "pending", nil, 1000, 0, 0, 1000, "cod", "pending", "pickup", "null", "", "", "", createdAt, "Order Contact", "+919876543210", "customer@example.test"))
				mock.ExpectQuery("FROM order_items oi").WithArgs(orderID).WillReturnRows(sqlmock.NewRows([]string{"id", "product", "name", "quantity", "price", "total"}))
			} else {
				if surface == "list" {
					query.WithArgs(shopID, 50, 0)
				} else {
					query.WithArgs(shopID)
				}
				if surface == "list" {
					query.WillReturnRows(sqlmock.NewRows([]string{"id", "number", "status", "cancel_reason", "total", "payment_method", "payment_status", "delivery_method",
						"guest_name", "guest_phone", "item_count", "created_at", "customer_name", "customer_phone", "customer_email"}).
						AddRow(orderID, "000001", "pending", nil, 1000, "cod", "pending", "pickup", "", "", 1, createdAt, "Order Contact", "+919876543210", "customer@example.test"))
				} else {
					query.WillReturnRows(sqlmock.NewRows([]string{"id", "number", "status", "cancel_reason", "total", "payment_method", "payment_status", "delivery_method",
						"guest_name", "guest_phone", "created_at", "customer_name", "customer_phone", "customer_email"}).
						AddRow(orderID, "000001", "pending", nil, 1000, "cod", "pending", "pickup", "", "", createdAt, "Order Contact", "+919876543210", "customer@example.test"))
				}
			}
			var order map[string]any
			if surface == "recent" {
				rows, err := NewServer(RouterDeps{DB: db}).adminDashboardRecentOrders(t.Context(), shopID)
				if err != nil {
					t.Fatal(err)
				}
				if len(rows) != 1 {
					t.Fatalf("rows=%v", rows)
				}
				order = rows[0]
			} else {
				router, err := NewRouter(RouterDeps{Config: config.Config{CORSAllowOrigins: []string{"*"}}, DB: db,
					AuthService: fakeRouterAuthService{result: auth.VerifyTokenResult{User: auth.User{
						ID: "00000000-0000-0000-0000-000000000001", Role: "shop_admin"}}}})
				if err != nil {
					t.Fatal(err)
				}
				path := "/api/admin/orders"
				if surface == "detail" {
					path += "/" + orderID
				}
				req := httptest.NewRequest(http.MethodGet, path, nil)
				req.Header.Set("Authorization", "Bearer test-token")
				res := httptest.NewRecorder()
				router.ServeHTTP(res, req)
				if res.Code != http.StatusOK {
					t.Fatalf("status=%d body=%s", res.Code, res.Body.String())
				}
				var envelope struct {
					Data map[string]any `json:"data"`
				}
				if err := json.Unmarshal(res.Body.Bytes(), &envelope); err != nil {
					t.Fatal(err)
				}
				order = envelope.Data
				if surface == "list" {
					order = envelope.Data["orders"].([]any)[0].(map[string]any)
				}
			}
			for key, want := range map[string]string{"customer_name": "Order Contact", "customer_phone": "9876543210", "customer_email": "customer@example.test"} {
				if order[key] != want {
					t.Errorf("%s=%v, want %s", key, order[key], want)
				}
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatal(err)
			}
		})
	}
}
