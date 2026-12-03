package api

import (
	"database/sql"
	"encoding/json/v2"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"ecommerce/backend/internal/auth"
	"ecommerce/backend/internal/config"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/gin-gonic/gin"
)

func TestCartCreationConflictKeepsTransactionUsable(t *testing.T) {
	for _, identity := range []cartIdentity{{UserID: "user-1"}, {SessionID: "session-1"}} {
		t.Run(identity.UserID+identity.SessionID, func(t *testing.T) {
			db, mock, err := sqlmock.New()
			if err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() { _ = db.Close() })
			mock.ExpectBegin()
			mock.ExpectQuery("SELECT id::text FROM carts").WillReturnError(sql.ErrNoRows)
			mock.ExpectQuery("INSERT INTO carts.*ON CONFLICT DO NOTHING RETURNING id::text").WillReturnError(sql.ErrNoRows)
			mock.ExpectQuery("SELECT id::text FROM carts").WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow("winning-cart"))
			mock.ExpectRollback()
			tx, err := db.BeginTx(t.Context(), nil)
			if err != nil {
				t.Fatal(err)
			}
			id, err := NewServer(RouterDeps{DB: db}).getOrCreateCartIDTx(t.Context(), tx, "shop-1", identity)
			_ = tx.Rollback()
			if err != nil || id != "winning-cart" {
				t.Fatalf("id=%q err=%v", id, err)
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatal(err)
			}
		})
	}
}

func TestCreateOrderRejectsChangedCart(t *testing.T) {
	gin.SetMode(gin.TestMode)
	const shopID = "10000000-0000-0000-0000-000000000001"
	const productID = "20000000-0000-0000-0000-000000000001"
	const userID = "00000000-0000-0000-0000-000000000002"
	for _, expected := range []string{
		`{"items":[{"product_id":"` + productID + `","quantity":2,"unit_price":900}],"total":1800}`,
		`{"items":[{"product_id":"other-product","quantity":2,"unit_price":1000}],"total":2000}`,
		`{"items":[{"product_id":"` + productID + `","quantity":1,"unit_price":1000}],"total":2000}`,
		`{"items":[{"product_id":"` + productID + `","quantity":2,"unit_price":1000}],"total":2500}`,
	} {
		t.Run(expected, func(t *testing.T) {
			db, mock, err := sqlmock.New()
			if err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() { _ = db.Close() })
			expectActiveShop(mock)
			mock.ExpectBegin()
			expectFindCartByUser(mock, shopID, userID, "cart-1")
			expectLockCart(mock, "cart-1", shopID)
			expectOrderShopSettings(mock, shopID, pickupShopSettings)
			mock.ExpectQuery("LEFT JOIN products p").WithArgs("cart-1").WillReturnRows(
				sqlmock.NewRows([]string{"id", "product_id", "quantity", "name", "price", "stock", "active", "shop_id"}).
					AddRow("item-1", productID, 2, "Widget", 1000, 10, true, shopID))
			mock.ExpectRollback()
			router, err := NewRouter(RouterDeps{Config: config.Config{CORSAllowOrigins: []string{"*"}}, DB: db,
				AuthService: fakeRouterAuthService{result: auth.VerifyTokenResult{User: auth.User{ID: userID, Role: "customer", Name: "Customer", Phone: "+919876543210"}}}})
			if err != nil {
				t.Fatal(err)
			}
			req := httptest.NewRequest(http.MethodPost, "/api/shops/main/orders", strings.NewReader(
				`{"delivery_method":"pickup","payment_method":"cod","expected_cart":`+expected+`}`))
			req.Header.Set("Authorization", "Bearer test-token")
			req.Header.Set("Content-Type", "application/json")
			res := httptest.NewRecorder()
			router.ServeHTTP(res, req)
			if res.Code != http.StatusConflict {
				t.Fatalf("status=%d body=%s", res.Code, res.Body.String())
			}
			var body struct {
				Error struct {
					Code string `json:"code"`
				} `json:"error"`
			}
			if err := json.Unmarshal(res.Body.Bytes(), &body); err != nil {
				t.Fatal(err)
			}
			if body.Error.Code != "CART_CHANGED" {
				t.Fatalf("code=%s", body.Error.Code)
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatal(err)
			}
		})
	}
}

func TestCartMergeRequiresAuthentication(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router, err := NewRouter(RouterDeps{Config: config.Config{CORSAllowOrigins: []string{"*"}},
		AuthService: fakeRouterAuthService{}})
	if err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest(http.MethodPost, "/api/shops/main/cart/merge", nil)
	req.Header.Set("X-Session-Id", "00000000-0000-0000-0000-000000000001")
	res := httptest.NewRecorder()
	router.ServeHTTP(res, req)
	if res.Code != http.StatusUnauthorized {
		t.Fatalf("status=%d body=%s", res.Code, res.Body.String())
	}
}

func TestCartMergeCombinesAndCapsQuantities(t *testing.T) {
	gin.SetMode(gin.TestMode)
	const shopID = "10000000-0000-0000-0000-000000000001"
	const userID = "00000000-0000-0000-0000-000000000002"
	const sessionID = "00000000-0000-0000-0000-000000000003"
	for _, tt := range []struct {
		name                     string
		guest, user, stock, want int
	}{
		{"sum", 3, 2, 10, 5}, {"stock cap", 3, 2, 4, 4}, {"quantity cap", 80, 40, 200, 99},
	} {
		t.Run(tt.name, func(t *testing.T) {
			db, mock, err := sqlmock.New()
			if err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() { _ = db.Close() })
			expectActiveShop(mock)
			mock.ExpectBegin()
			expectFindCartBySession(mock, shopID, sessionID, "guest-cart")
			expectFindCartByUser(mock, shopID, userID, "user-cart")
			mock.ExpectQuery("FROM carts.*ORDER BY id FOR UPDATE").WithArgs(shopID, "user-cart", "guest-cart").
				WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow("guest-cart").AddRow("user-cart"))
			mock.ExpectQuery("FROM cart_items ci.*FOR UPDATE OF p").WithArgs("guest-cart", "user-cart").
				WillReturnRows(sqlmock.NewRows([]string{"product_id", "guest_quantity", "user_quantity", "stock", "active", "shop_id"}).
					AddRow("product-1", tt.guest, tt.user, tt.stock, true, shopID))
			mock.ExpectExec("INSERT INTO cart_items.*ON CONFLICT").WithArgs("user-cart", "product-1", tt.want).
				WillReturnResult(sqlmock.NewResult(0, 1))
			mock.ExpectExec("DELETE FROM carts").WithArgs("guest-cart", shopID, sessionID).
				WillReturnResult(sqlmock.NewResult(0, 1))
			mock.ExpectCommit()
			mock.ExpectQuery("FROM cart_items ci").WithArgs("user-cart").WillReturnRows(sqlmock.NewRows(
				[]string{"id", "quantity", "product_id", "name", "slug", "price", "compare_price", "images", "stock"}).
				AddRow("item-1", tt.want, "product-1", "Widget", "widget", 1000, 0, `[]`, tt.stock))
			router, err := NewRouter(RouterDeps{Config: config.Config{CORSAllowOrigins: []string{"*"}}, DB: db,
				AuthService: fakeRouterAuthService{result: auth.VerifyTokenResult{User: auth.User{ID: userID, Role: "customer"}}}})
			if err != nil {
				t.Fatal(err)
			}
			req := httptest.NewRequest(http.MethodPost, "/api/shops/main/cart/merge", nil)
			req.Header.Set("Authorization", "Bearer test-token")
			req.Header.Set("X-Session-Id", sessionID)
			res := httptest.NewRecorder()
			router.ServeHTTP(res, req)
			if res.Code != http.StatusOK {
				t.Fatalf("status=%d body=%s", res.Code, res.Body.String())
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatal(err)
			}
		})
	}
}
