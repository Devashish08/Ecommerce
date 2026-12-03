package api

import (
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

func TestAdminOrderListUsesISTDatesQuantityCountAndRFC3339(t *testing.T) {
	gin.SetMode(gin.TestMode)
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	expectUploadShopAdmin(mock)
	mock.ExpectQuery(`(?s)SELECT COUNT.*::date::timestamp AT TIME ZONE 'Asia/Kolkata'.*AT TIME ZONE 'Asia/Kolkata'`).
		WithArgs(adminCRUDShopID, "2026-09-26", "2026-09-26").
		WillReturnRows(sqlmock.NewRows([]string{"count"}).AddRow(1))
	mock.ExpectQuery(`(?s)SUM\(oi.quantity\).*o.created_at.*LEFT JOIN users`).
		WithArgs(adminCRUDShopID, "2026-09-26", "2026-09-26", 50, 0).
		WillReturnRows(sqlmock.NewRows([]string{
			"id", "number", "status", "cancel_reason", "total", "payment_method", "payment_status", "delivery_method",
			"guest_name", "guest_phone", "item_count", "created_at", "customer_name", "customer_phone", "customer_email",
		}).AddRow(adminPaymentOrderID, "000001", "pending", nil, 3000, "cod", "pending", "pickup", "", "", 3,
			time.Date(2026, 9, 25, 20, 0, 0, 0, time.UTC), "Customer", "9876543210", "customer@example.test"))
	router, err := NewRouter(RouterDeps{
		Config: config.Config{CORSAllowOrigins: []string{"*"}},
		DB:     db,
		AuthService: fakeRouterAuthService{result: auth.VerifyTokenResult{
			User: auth.User{ID: adminCRUDUserID, Role: "shop_admin"},
		}},
	})
	if err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest(http.MethodGet, "/api/admin/orders?start_date=2026-09-26&end_date=2026-09-26", nil)
	req.Header.Set("Authorization", "Bearer test-token")
	res := httptest.NewRecorder()
	router.ServeHTTP(res, req)
	if res.Code != http.StatusOK {
		t.Fatalf("status=%d body=%s", res.Code, res.Body.String())
	}
	for _, field := range []string{`"item_count":3`, `"created_at":"2026-09-25T20:00:00Z"`} {
		if !strings.Contains(res.Body.String(), field) {
			t.Fatalf("missing %s in %s", field, res.Body.String())
		}
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatal(err)
	}
}

func TestOrderDetailTimestampsAreRFC3339(t *testing.T) {
	gin.SetMode(gin.TestMode)
	const userID = "00000000-0000-0000-0000-000000000001"
	for _, admin := range []bool{false, true} {
		t.Run(map[bool]string{false: "customer", true: "admin"}[admin], func(t *testing.T) {
			db, mock, err := sqlmock.New()
			if err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() { _ = db.Close() })
			if admin {
				expectUploadShopAdmin(mock)
				mock.ExpectQuery(`(?s)o.created_at,\s+COALESCE.*FROM orders o.*LEFT JOIN users.*WHERE o.id`).
					WithArgs(adminPaymentOrderID, adminCRUDShopID).
					WillReturnRows(sqlmock.NewRows([]string{
						"id", "number", "status", "cancel_reason", "subtotal", "discount", "delivery", "total", "payment_method", "payment_status",
						"delivery_method", "address", "notes", "guest_name", "guest_phone", "created_at", "customer_name", "customer_phone", "customer_email",
					}).AddRow(adminPaymentOrderID, "000001", "pending", nil, 1000, 0, 0, 1000, "cod", "pending", "pickup", "null", "", "", "",
						time.Date(2026, 9, 25, 20, 0, 0, 0, time.UTC), "Customer", "9876543210", "customer@example.test"))
			} else {
				mock.ExpectQuery(`(?s)o.created_at\s+FROM orders o.*WHERE o.id`).WithArgs(adminPaymentOrderID).
					WillReturnRows(sqlmock.NewRows([]string{
						"id", "shop_id", "number", "status", "cancel_reason", "subtotal", "discount", "delivery", "total", "payment_method", "payment_status",
						"delivery_method", "address", "notes", "guest_name", "guest_phone", "token", "user_id", "created_at",
					}).AddRow(adminPaymentOrderID, adminCRUDShopID, "000001", "pending", nil, 1000, 0, 0, 1000, "cod", "pending", "pickup", "null", "", "", "", "", userID,
						time.Date(2026, 9, 25, 20, 0, 0, 0, time.UTC)))
			}
			mock.ExpectQuery("FROM order_items oi").WithArgs(adminPaymentOrderID).
				WillReturnRows(sqlmock.NewRows([]string{"id", "product", "name", "quantity", "price", "total"}))
			role := "customer"
			path := "/api/orders/" + adminPaymentOrderID
			if admin {
				role = "shop_admin"
				path = "/api/admin/orders/" + adminPaymentOrderID
			}
			router, err := NewRouter(RouterDeps{
				Config: config.Config{CORSAllowOrigins: []string{"*"}},
				DB:     db,
				AuthService: fakeRouterAuthService{result: auth.VerifyTokenResult{
					User: auth.User{ID: userID, Role: role},
				}},
			})
			if err != nil {
				t.Fatal(err)
			}
			req := httptest.NewRequest(http.MethodGet, path, nil)
			req.Header.Set("Authorization", "Bearer test-token")
			res := httptest.NewRecorder()
			router.ServeHTTP(res, req)
			if res.Code != http.StatusOK || !strings.Contains(res.Body.String(), `"created_at":"2026-09-25T20:00:00Z"`) {
				t.Fatalf("status=%d body=%s", res.Code, res.Body.String())
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatal(err)
			}
		})
	}
}
