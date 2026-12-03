package api

import (
	"context"
	"database/sql"
	"errors"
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

func TestGuestCartIdentityRequiresUUIDSession(t *testing.T) {
	gin.SetMode(gin.TestMode)

	tests := []struct {
		name      string
		sessionID string
		wantErr   bool
	}{
		{name: "missing", wantErr: true},
		{name: "invalid", sessionID: "session", wantErr: true},
		{name: "valid", sessionID: "00000000-0000-0000-0000-000000000001"},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			w := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(w)
			c.Request = httptest.NewRequest(http.MethodGet, "/cart", nil)
			if tt.sessionID != "" {
				c.Request.Header.Set("X-Session-Id", tt.sessionID)
			}

			ident, err := NewServer(RouterDeps{}).cartIdentity(c)
			if (err != nil) != tt.wantErr {
				t.Fatalf("err = %v, wantErr %v", err, tt.wantErr)
			}
			if !tt.wantErr && ident.SessionID != tt.sessionID {
				t.Fatalf("SessionID = %q, want %q", ident.SessionID, tt.sessionID)
			}
		})
	}
}

func TestGuestOrderTokenHashMatches(t *testing.T) {
	token, hash, err := generateGuestOrderAccessToken()
	if err != nil {
		t.Fatalf("generateGuestOrderAccessToken: %v", err)
	}
	if token == "" || hash == "" {
		t.Fatalf("token=%q hash=%q", token, hash)
	}
	if !tokenHashMatches(token, hash) {
		t.Fatal("expected token to match generated hash")
	}
	if tokenHashMatches(token+"x", hash) {
		t.Fatal("expected modified token not to match")
	}
}

func TestNormalizeDeliveryShippingAddress(t *testing.T) {
	raw := map[string]interface{}{
		"name":          "  Dev Customer  ",
		"phone":         "+91 98765 43210",
		"address_line1": "  Main Road  ",
		"address_line2": "  Near Market  ",
		"city":          "  Pune  ",
		"state":         "  Maharashtra  ",
		"pincode":       " 411001 ",
	}

	normalized, err := normalizeDeliveryShippingAddress(raw)
	if err != nil {
		t.Fatalf("normalizeDeliveryShippingAddress() error = %v", err)
	}

	expected := map[string]interface{}{
		"name":          "Dev Customer",
		"phone":         "9876543210",
		"address_line1": "Main Road",
		"address_line2": "Near Market",
		"city":          "Pune",
		"state":         "Maharashtra",
		"pincode":       "411001",
	}
	for key, want := range expected {
		if got := normalized[key]; got != want {
			t.Fatalf("%s = %v, want %v", key, got, want)
		}
	}
}

func TestNormalizeDeliveryShippingAddressRejectsInvalidInput(t *testing.T) {
	tests := []struct {
		name string
		raw  map[string]interface{}
	}{
		{
			name: "missing required field",
			raw: map[string]interface{}{
				"name":          "Dev Customer",
				"phone":         "9876543210",
				"address_line1": "Main Road",
				"city":          "Pune",
			},
		},
		{
			name: "invalid phone",
			raw: map[string]interface{}{
				"name":          "Dev Customer",
				"phone":         "12345",
				"address_line1": "Main Road",
				"city":          "Pune",
				"pincode":       "411001",
			},
		},
		{
			name: "extra field",
			raw: map[string]interface{}{
				"name":          "Dev Customer",
				"phone":         "9876543210",
				"address_line1": "Main Road",
				"city":          "Pune",
				"pincode":       "411001",
				"admin_note":    "not allowed",
			},
		},
		{
			name: "non-string required field",
			raw: map[string]interface{}{
				"name":          "Dev Customer",
				"phone":         "9876543210",
				"address_line1": "Main Road",
				"city":          "Pune",
				"pincode":       411001,
			},
		},
		{
			name: "too long address field",
			raw: map[string]interface{}{
				"name":          "Dev Customer",
				"phone":         "9876543210",
				"address_line1": strings.Repeat("a", maxOrderAddressChars+1),
				"city":          "Pune",
				"pincode":       "411001",
			},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if _, err := normalizeDeliveryShippingAddress(tt.raw); err == nil {
				t.Fatal("expected validation error")
			}
		})
	}
}

func TestCanCancelOrder(t *testing.T) {
	tests := []struct {
		name          string
		status        string
		paymentStatus string
		want          bool
	}{
		{"pending unpaid", "pending", "pending", true},
		{"confirmed unpaid", "confirmed", "pending", true},
		{"processing unpaid", "processing", "pending", true},
		{"cancelled paid remains idempotent", "cancelled", "paid", true},
		{"paid active order blocked", "pending", "paid", false},
		{"ready blocked", "ready", "pending", false},
		{"shipped blocked", "shipped", "pending", false},
		{"delivered blocked", "delivered", "pending", false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, _, _ := canCancelOrder(tt.status, tt.paymentStatus)
			if got != tt.want {
				t.Fatalf("canCancelOrder(%q, %q) = %v, want %v", tt.status, tt.paymentStatus, got, tt.want)
			}
		})
	}
}

func TestDeductOrderStockTx(t *testing.T) {
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("sqlmock.New: %v", err)
	}
	defer db.Close()

	mock.ExpectBegin()
	mock.ExpectQuery("UPDATE products").
		WithArgs(1, "10000000-0000-0000-0000-000000000001", "shop-1").
		WillReturnRows(sqlmock.NewRows([]string{"stock"}).AddRow(4))
	mock.ExpectQuery("UPDATE products").
		WithArgs(2, "20000000-0000-0000-0000-000000000001", "shop-1").
		WillReturnRows(sqlmock.NewRows([]string{"stock"}).AddRow(3))

	tx, err := db.Begin()
	if err != nil {
		t.Fatalf("Begin: %v", err)
	}

	productID, err := deductOrderStockTx(context.Background(), tx, []orderCartItem{
		{ProductID: "20000000-0000-0000-0000-000000000001", Quantity: 2},
		{ProductID: "10000000-0000-0000-0000-000000000001", Quantity: 1},
	}, "shop-1")
	if err != nil {
		t.Fatalf("deductOrderStockTx: %v", err)
	}
	if productID != "" {
		t.Fatalf("productID = %q, want empty", productID)
	}
	mock.ExpectRollback()
	_ = tx.Rollback()
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestDeductOrderStockTxInsufficientStock(t *testing.T) {
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("sqlmock.New: %v", err)
	}
	defer db.Close()

	mock.ExpectBegin()
	mock.ExpectQuery("UPDATE products").
		WithArgs(2, "10000000-0000-0000-0000-000000000001", "shop-1").
		WillReturnError(sql.ErrNoRows)

	tx, err := db.Begin()
	if err != nil {
		t.Fatalf("Begin: %v", err)
	}

	productID, err := deductOrderStockTx(context.Background(), tx, []orderCartItem{
		{ProductID: "10000000-0000-0000-0000-000000000001", Quantity: 2},
	}, "shop-1")
	if !errors.Is(err, errInsufficientStock) {
		t.Fatalf("err = %v, want errInsufficientStock", err)
	}
	if productID != "10000000-0000-0000-0000-000000000001" {
		t.Fatalf("productID = %q", productID)
	}
	mock.ExpectRollback()
	_ = tx.Rollback()
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestRestoreOrderStockTx(t *testing.T) {
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("sqlmock.New: %v", err)
	}
	defer db.Close()

	mock.ExpectBegin()
	mock.ExpectQuery("FROM order_items").
		WithArgs("order-1").
		WillReturnRows(sqlmock.NewRows([]string{"product_id", "quantity"}).
			AddRow("10000000-0000-0000-0000-000000000001", 2))
	mock.ExpectExec("UPDATE products").
		WithArgs(2, "10000000-0000-0000-0000-000000000001", "shop-1").
		WillReturnResult(sqlmock.NewResult(0, 1))

	tx, err := db.Begin()
	if err != nil {
		t.Fatalf("Begin: %v", err)
	}

	if err := restoreOrderStockTx(context.Background(), tx, "order-1", "shop-1"); err != nil {
		t.Fatalf("restoreOrderStockTx: %v", err)
	}
	mock.ExpectRollback()
	_ = tx.Rollback()
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestValidateShopFulfillmentRespectsSettings(t *testing.T) {
	srv := NewServer(RouterDeps{})

	tests := []struct {
		name            string
		settings        string
		deliveryMethod  string
		shippingAddress map[string]interface{}
		wantErr         string
	}{
		{
			name:           "delivery disabled",
			settings:       `{"delivery_enabled":false,"pickup_enabled":true}`,
			deliveryMethod: "delivery",
			shippingAddress: map[string]interface{}{
				"pincode": "560001",
			},
			wantErr: "delivery is not enabled for this shop",
		},
		{
			name:           "pickup disabled",
			settings:       `{"delivery_enabled":true,"pickup_enabled":false}`,
			deliveryMethod: "pickup",
			wantErr:        "pickup is not enabled for this shop",
		},
		{
			name:           "unserviceable pincode",
			settings:       `{"delivery_enabled":true,"serviceable_pincodes":["560001"]}`,
			deliveryMethod: "delivery",
			shippingAddress: map[string]interface{}{
				"pincode": "560002",
			},
			wantErr: "pincode not serviceable by this shop",
		},
		{
			name:           "serviceable delivery",
			settings:       `{"delivery_enabled":true,"serviceable_pincodes":["560001"]}`,
			deliveryMethod: "delivery",
			shippingAddress: map[string]interface{}{
				"pincode": "560001",
			},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := srv.validateShopFulfillment(shopRow{SettingsJSON: []byte(tt.settings)}, tt.deliveryMethod, tt.shippingAddress)
			if tt.wantErr == "" {
				if err != nil {
					t.Fatalf("validateShopFulfillment: %v", err)
				}
				return
			}
			if err == nil || err.Error() != tt.wantErr {
				t.Fatalf("err = %v, want %q", err, tt.wantErr)
			}
		})
	}
}

func TestCalculateDeliveryChargeRespectsSettings(t *testing.T) {
	shop := shopRow{SettingsJSON: []byte(`{"delivery_charge":4000,"free_delivery_above":10000}`)}

	if got := calculateDeliveryCharge(shop, 5000, "delivery"); got != 4000 {
		t.Fatalf("delivery charge below free threshold = %d, want 4000", got)
	}
	if got := calculateDeliveryCharge(shop, 10000, "delivery"); got != 0 {
		t.Fatalf("delivery charge at free threshold = %d, want 0", got)
	}
	if got := calculateDeliveryCharge(shop, 5000, "pickup"); got != 0 {
		t.Fatalf("pickup delivery charge = %d, want 0", got)
	}
}

func TestGuestCartCRUDHandlers(t *testing.T) {
	gin.SetMode(gin.TestMode)

	const (
		sessionID = "00000000-0000-0000-0000-000000000001"
		cartID    = "10000000-0000-0000-0000-000000000001"
		productID = "20000000-0000-0000-0000-000000000001"
		itemID    = "30000000-0000-0000-0000-000000000001"
		shopID    = "10000000-0000-0000-0000-000000000001"
	)

	tests := []struct {
		name      string
		method    string
		path      string
		body      string
		setupMock func(sqlmock.Sqlmock)
	}{
		{
			name:   "add creates cart and item",
			method: http.MethodPost,
			path:   "/api/shops/main/cart",
			body:   `{"product_id":"` + productID + `","quantity":2}`,
			setupMock: func(mock sqlmock.Sqlmock) {
				expectActiveShop(mock)
				mock.ExpectBegin()
				expectFindCartBySession(mock, shopID, sessionID, "")
				mock.ExpectQuery("INSERT INTO carts").
					WithArgs(shopID, sessionID).
					WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow(cartID))
				expectLockCart(mock, cartID, shopID)
				mock.ExpectQuery("SELECT stock").
					WithArgs(productID, shopID).
					WillReturnRows(sqlmock.NewRows([]string{"stock"}).AddRow(10))
				mock.ExpectQuery("SELECT quantity").
					WithArgs(cartID, productID).
					WillReturnError(sql.ErrNoRows)
				mock.ExpectExec("INSERT INTO cart_items").
					WithArgs(cartID, productID, 2).
					WillReturnResult(sqlmock.NewResult(0, 1))
				mock.ExpectCommit()
				expectLoadCart(mock, cartID, itemID, productID)
			},
		},
		{
			name:   "update item",
			method: http.MethodPut,
			path:   "/api/shops/main/cart/" + itemID,
			body:   `{"quantity":3}`,
			setupMock: func(mock sqlmock.Sqlmock) {
				expectActiveShop(mock)
				mock.ExpectBegin()
				expectFindCartBySession(mock, shopID, sessionID, cartID)
				expectLockCart(mock, cartID, shopID)
				mock.ExpectQuery("FROM cart_items ci").
					WithArgs(itemID, cartID, shopID).
					WillReturnRows(sqlmock.NewRows([]string{"product_id", "stock", "is_active"}).AddRow(productID, 10, true))
				mock.ExpectExec("UPDATE cart_items").
					WithArgs(3, itemID, cartID).
					WillReturnResult(sqlmock.NewResult(0, 1))
				mock.ExpectCommit()
				expectLoadCart(mock, cartID, itemID, productID)
			},
		},
		{
			name:   "remove item",
			method: http.MethodDelete,
			path:   "/api/shops/main/cart/" + itemID,
			setupMock: func(mock sqlmock.Sqlmock) {
				expectActiveShop(mock)
				mock.ExpectBegin()
				expectFindCartBySession(mock, shopID, sessionID, cartID)
				expectLockCart(mock, cartID, shopID)
				mock.ExpectExec("DELETE FROM cart_items").
					WithArgs(itemID, cartID).
					WillReturnResult(sqlmock.NewResult(0, 1))
				mock.ExpectCommit()
				expectLoadCart(mock, cartID, itemID, productID)
			},
		},
		{
			name:   "clear cart",
			method: http.MethodDelete,
			path:   "/api/shops/main/cart",
			setupMock: func(mock sqlmock.Sqlmock) {
				expectActiveShop(mock)
				mock.ExpectBegin()
				expectFindCartBySession(mock, shopID, sessionID, cartID)
				expectLockCart(mock, cartID, shopID)
				mock.ExpectExec("DELETE FROM cart_items").
					WithArgs(cartID).
					WillReturnResult(sqlmock.NewResult(0, 1))
				mock.ExpectCommit()
			},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			db, mock, err := sqlmock.New()
			if err != nil {
				t.Fatalf("sqlmock.New: %v", err)
			}
			defer db.Close()
			tt.setupMock(mock)

			router, err := NewRouter(RouterDeps{
				Config:      config.Config{CORSAllowOrigins: []string{"*"}},
				DB:          db,
				AuthService: fakeRouterAuthService{},
			})
			if err != nil {
				t.Fatalf("NewRouter: %v", err)
			}

			req := httptest.NewRequest(tt.method, tt.path, strings.NewReader(tt.body))
			req.Header.Set("Content-Type", "application/json")
			req.Header.Set("X-Session-Id", sessionID)
			res := httptest.NewRecorder()

			router.ServeHTTP(res, req)

			if res.Code != http.StatusOK {
				t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusOK, res.Body.String())
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatalf("unmet expectations: %v", err)
			}
		})
	}
}

func TestCreateGuestOrderTransaction(t *testing.T) {
	gin.SetMode(gin.TestMode)

	const (
		sessionID = "00000000-0000-0000-0000-000000000001"
		cartID    = "10000000-0000-0000-0000-000000000001"
		shopID    = "10000000-0000-0000-0000-000000000001"
		productID = "20000000-0000-0000-0000-000000000001"
		itemID    = "30000000-0000-0000-0000-000000000001"
		orderID   = "40000000-0000-0000-0000-000000000001"
	)

	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("sqlmock.New: %v", err)
	}
	defer db.Close()

	expectActiveShop(mock)
	mock.ExpectBegin()
	expectFindCartBySession(mock, shopID, sessionID, cartID)
	expectLockCart(mock, cartID, shopID)
	expectOrderShopSettings(mock, shopID, pickupShopSettings)
	expectGuestLimitCheck(mock, shopID, "9876543210", 0)
	mock.ExpectQuery("LEFT JOIN products p").
		WithArgs(cartID).
		WillReturnRows(sqlmock.NewRows([]string{
			"cart_item_id", "product_id", "quantity", "name", "price", "stock", "is_active", "product_shop_id",
		}).AddRow(itemID, productID, 2, "Widget", 1000, 10, true, shopID))
	mock.ExpectExec("INSERT INTO order_counters").
		WithArgs(shopID).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectQuery("UPDATE order_counters").
		WithArgs(shopID).
		WillReturnRows(sqlmock.NewRows([]string{"next_number"}).AddRow(7))
	mock.ExpectQuery("INSERT INTO orders").
		WithArgs(shopID, nil, "000007", 2000, 0, 0, 2000, "cod", "pickup", "null", "", "Guest User", "9876543210", sqlmock.AnyArg(), "Guest User", "9876543210", nil).
		WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow(orderID))
	mock.ExpectExec("INSERT INTO order_items").
		WithArgs(orderID, productID, "Widget", 2, 1000, 2000).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectQuery("UPDATE products").
		WithArgs(2, productID, shopID).
		WillReturnRows(sqlmock.NewRows([]string{"stock"}).AddRow(8))
	mock.ExpectExec("DELETE FROM cart_items").
		WithArgs(cartID).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectCommit()

	router, err := NewRouter(RouterDeps{
		Config:      config.Config{CORSAllowOrigins: []string{"*"}},
		DB:          db,
		AuthService: fakeRouterAuthService{},
	})
	if err != nil {
		t.Fatalf("NewRouter: %v", err)
	}

	body := `{"delivery_method":"pickup","payment_method":"cod","guest_name":"Guest User","guest_phone":"+91 98765 43210"}`
	req := httptest.NewRequest(http.MethodPost, "/api/shops/main/orders", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Session-Id", sessionID)
	res := httptest.NewRecorder()

	router.ServeHTTP(res, req)

	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusOK, res.Body.String())
	}
	if !strings.Contains(res.Body.String(), "guest_access_token") {
		t.Fatalf("expected guest_access_token in response: %s", res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestCreateOrderRejectsOverlongTextFields(t *testing.T) {
	gin.SetMode(gin.TestMode)

	tests := []struct {
		name string
		body string
	}{
		{
			name: "notes too long",
			body: `{"delivery_method":"pickup","payment_method":"cod","guest_name":"Guest User","guest_phone":"9876543210","notes":"` + strings.Repeat("x", maxOrderNotesChars+1) + `"}`,
		},
		{
			name: "guest name too long",
			body: `{"delivery_method":"pickup","payment_method":"cod","guest_name":"` + strings.Repeat("x", maxOrderNameChars+1) + `","guest_phone":"9876543210"}`,
		},
	}

	const sessionID = "00000000-0000-0000-0000-000000000001"

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			db, mock, err := sqlmock.New()
			if err != nil {
				t.Fatalf("sqlmock.New: %v", err)
			}
			defer db.Close()
			expectActiveShop(mock)

			router, err := NewRouter(RouterDeps{
				Config:      config.Config{CORSAllowOrigins: []string{"*"}},
				DB:          db,
				AuthService: fakeRouterAuthService{},
			})
			if err != nil {
				t.Fatalf("NewRouter: %v", err)
			}

			req := httptest.NewRequest(http.MethodPost, "/api/shops/main/orders", strings.NewReader(tt.body))
			req.Header.Set("Content-Type", "application/json")
			req.Header.Set("X-Session-Id", sessionID)
			res := httptest.NewRecorder()

			router.ServeHTTP(res, req)

			if res.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusBadRequest, res.Body.String())
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatalf("unmet expectations: %v", err)
			}
		})
	}
}

func TestCreateLoggedInOrderTransaction(t *testing.T) {
	gin.SetMode(gin.TestMode)

	const (
		userID    = "00000000-0000-0000-0000-000000000002"
		cartID    = "10000000-0000-0000-0000-000000000001"
		shopID    = "10000000-0000-0000-0000-000000000001"
		productID = "20000000-0000-0000-0000-000000000001"
		itemID    = "30000000-0000-0000-0000-000000000001"
		orderID   = "40000000-0000-0000-0000-000000000001"
	)

	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("sqlmock.New: %v", err)
	}
	defer db.Close()

	expectActiveShop(mock)
	mock.ExpectBegin()
	expectFindCartByUser(mock, shopID, userID, cartID)
	expectLockCart(mock, cartID, shopID)
	expectOrderShopSettings(mock, shopID, pickupShopSettings)
	mock.ExpectQuery("LEFT JOIN products p").
		WithArgs(cartID).
		WillReturnRows(sqlmock.NewRows([]string{
			"cart_item_id", "product_id", "quantity", "name", "price", "stock", "is_active", "product_shop_id",
		}).AddRow(itemID, productID, 2, "Widget", 1000, 10, true, shopID))
	mock.ExpectExec("INSERT INTO order_counters").
		WithArgs(shopID).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectQuery("UPDATE order_counters").
		WithArgs(shopID).
		WillReturnRows(sqlmock.NewRows([]string{"next_number"}).AddRow(7))
	mock.ExpectQuery("INSERT INTO orders").
		WithArgs(shopID, userID, "000007", 2000, 0, 0, 2000, "cod", "pickup", "null", "", "", "", "", "Customer", "9876543210", nil).
		WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow(orderID))
	mock.ExpectExec("INSERT INTO order_items").
		WithArgs(orderID, productID, "Widget", 2, 1000, 2000).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectQuery("UPDATE products").
		WithArgs(2, productID, shopID).
		WillReturnRows(sqlmock.NewRows([]string{"stock"}).AddRow(8))
	mock.ExpectExec("DELETE FROM cart_items").
		WithArgs(cartID).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectCommit()

	router, err := NewRouter(RouterDeps{
		Config: config.Config{CORSAllowOrigins: []string{"*"}},
		DB:     db,
		AuthService: fakeRouterAuthService{result: auth.VerifyTokenResult{
			User: auth.User{ID: userID, Role: "customer", Name: "Customer", Phone: "+919876543210"},
		}},
	})
	if err != nil {
		t.Fatalf("NewRouter: %v", err)
	}

	body := `{"delivery_method":"pickup","payment_method":"cod"}`
	req := httptest.NewRequest(http.MethodPost, "/api/shops/main/orders", strings.NewReader(body))
	req.Header.Set("Authorization", "Bearer test-token")
	req.Header.Set("Content-Type", "application/json")
	res := httptest.NewRecorder()

	router.ServeHTTP(res, req)

	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusOK, res.Body.String())
	}
	if strings.Contains(res.Body.String(), "guest_access_token") {
		t.Fatalf("logged-in order response must not include guest_access_token: %s", res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestListMyOrdersIncludesShopLinkData(t *testing.T) {
	gin.SetMode(gin.TestMode)

	const userID = "00000000-0000-0000-0000-000000000001"

	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("sqlmock.New: %v", err)
	}
	defer db.Close()

	mock.ExpectQuery("FROM orders o").
		WithArgs(userID).
		WillReturnRows(sqlmock.NewRows([]string{
			"id", "order_number", "status", "cancel_reason", "total", "payment_method", "payment_status", "delivery_method", "item_count", "created_at", "slug", "name",
		}).AddRow(
			"40000000-0000-0000-0000-000000000001", "000007", "pending", nil, 2000, "cod", "pending", "pickup", 3, time.Date(2026, 5, 31, 0, 0, 0, 0, time.UTC), "main", "Main Shop",
		))

	router, err := NewRouter(RouterDeps{
		Config: config.Config{CORSAllowOrigins: []string{"*"}},
		DB:     db,
		AuthService: fakeRouterAuthService{result: auth.VerifyTokenResult{
			User: auth.User{ID: userID, Role: "customer"},
		}},
	})
	if err != nil {
		t.Fatalf("NewRouter: %v", err)
	}

	req := httptest.NewRequest(http.MethodGet, "/api/orders", nil)
	req.Header.Set("Authorization", "Bearer test-token")
	res := httptest.NewRecorder()

	router.ServeHTTP(res, req)

	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusOK, res.Body.String())
	}
	if !strings.Contains(res.Body.String(), `"slug":"main"`) {
		t.Fatalf("expected shop slug in response: %s", res.Body.String())
	}
	if !strings.Contains(res.Body.String(), `"item_count":3`) || !strings.Contains(res.Body.String(), `"created_at":"2026-05-31T00:00:00Z"`) {
		t.Fatalf("expected quantity count and RFC3339 timestamp in response: %s", res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func expectFindCartBySession(mock sqlmock.Sqlmock, shopID, sessionID, cartID string) {
	exp := mock.ExpectQuery("SELECT id::text FROM carts WHERE shop_id = \\$1 AND session_id = \\$2").
		WithArgs(shopID, sessionID)
	if cartID == "" {
		exp.WillReturnError(sql.ErrNoRows)
		return
	}
	exp.WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow(cartID))
}

func expectFindCartByUser(mock sqlmock.Sqlmock, shopID, userID, cartID string) {
	exp := mock.ExpectQuery("SELECT id::text FROM carts WHERE shop_id = \\$1 AND user_id = \\$2").
		WithArgs(shopID, userID)
	if cartID == "" {
		exp.WillReturnError(sql.ErrNoRows)
		return
	}
	exp.WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow(cartID))
}

func expectLockCart(mock sqlmock.Sqlmock, cartID, shopID string) {
	mock.ExpectQuery("FROM carts").
		WithArgs(cartID, shopID).
		WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow(cartID))
}

func expectLoadCart(mock sqlmock.Sqlmock, cartID, itemID, productID string) {
	mock.ExpectQuery("FROM cart_items ci").
		WithArgs(cartID).
		WillReturnRows(sqlmock.NewRows([]string{"id", "quantity", "product_id", "name", "slug", "price", "compare_price", "images", "stock"}).
			AddRow(itemID, 2, productID, "Widget", "widget", 1000, 0, `[]`, 10))
}
