package api

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"ecommerce/backend/internal/config"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/gin-gonic/gin"
)

func TestPublicShopHandlers(t *testing.T) {
	gin.SetMode(gin.TestMode)

	tests := []struct {
		name      string
		path      string
		setupMock func(sqlmock.Sqlmock)
	}{
		{
			name: "get shop",
			path: "/api/shops/main",
			setupMock: func(mock sqlmock.Sqlmock) {
				expectActiveShop(mock)
			},
		},
		{
			name: "list categories",
			path: "/api/shops/main/categories",
			setupMock: func(mock sqlmock.Sqlmock) {
				expectActiveShop(mock)
				mock.ExpectQuery("FROM categories").
					WithArgs("10000000-0000-0000-0000-000000000001").
					WillReturnRows(sqlmock.NewRows([]string{"id", "parent_id", "name", "slug", "image_url", "sort_order", "is_active"}).
						AddRow("20000000-0000-0000-0000-000000000001", "", "Category", "category", "", 1, true))
			},
		},
		{
			name: "get product",
			path: "/api/shops/main/products/widget",
			setupMock: func(mock sqlmock.Sqlmock) {
				expectActiveShop(mock)
				mock.ExpectQuery("FROM products p").
					WithArgs("10000000-0000-0000-0000-000000000001", "widget").
					WillReturnRows(sqlmock.NewRows([]string{
						"id", "name", "slug", "description", "price", "compare_price", "images", "stock",
						"low_stock_threshold", "sku", "is_active", "hide_when_out_of_stock", "attributes",
						"category_id", "category_name", "category_slug",
					}).AddRow(
						"30000000-0000-0000-0000-000000000001", "Widget", "widget", "Description", 1000, 1200,
						`["https://placehold.co/100x100"]`, 10, 5, "SKU-1", true, false, `{}`,
						"20000000-0000-0000-0000-000000000001", "Category", "category",
					))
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

			req := httptest.NewRequest(http.MethodGet, tt.path, nil)
			res := httptest.NewRecorder()
			router.ServeHTTP(res, req)

			if res.Code != http.StatusOK {
				t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusOK, res.Body.String())
			}
			if tt.name == "get shop" {
				assertPublicShopBrandingSettings(t, res.Body.Bytes())
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatalf("unmet expectations: %v", err)
			}
		})
	}
}

func TestListProductsSupportsPriceFilters(t *testing.T) {
	gin.SetMode(gin.TestMode)

	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("sqlmock.New: %v", err)
	}
	defer db.Close()

	expectActiveShop(mock)
	mock.ExpectQuery("SELECT COUNT").
		WithArgs("10000000-0000-0000-0000-000000000001", 500, 2000).
		WillReturnRows(sqlmock.NewRows([]string{"count"}).AddRow(0))
	mock.ExpectQuery("FROM products p").
		WithArgs("10000000-0000-0000-0000-000000000001", 500, 2000, 100, 0).
		WillReturnRows(sqlmock.NewRows([]string{
			"id", "name", "slug", "price", "compare_price", "images", "stock", "is_active",
			"category_id", "category_name", "category_slug",
		}))

	router, err := NewRouter(RouterDeps{
		Config:      config.Config{CORSAllowOrigins: []string{"*"}},
		DB:          db,
		AuthService: fakeRouterAuthService{},
	})
	if err != nil {
		t.Fatalf("NewRouter: %v", err)
	}

	req := httptest.NewRequest(http.MethodGet, "/api/shops/main/products?min_price=500&max_price=2000&limit=999", nil)
	res := httptest.NewRecorder()
	router.ServeHTTP(res, req)

	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusOK, res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestListProductsRejectsInvalidPriceFilter(t *testing.T) {
	gin.SetMode(gin.TestMode)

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

	req := httptest.NewRequest(http.MethodGet, "/api/shops/main/products?min_price=2000&max_price=500", nil)
	res := httptest.NewRecorder()
	router.ServeHTTP(res, req)

	if res.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusBadRequest, res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func assertPublicShopBrandingSettings(t *testing.T, body []byte) {
	t.Helper()

	var out struct {
		Data struct {
			Settings map[string]interface{} `json:"settings"`
		} `json:"data"`
	}
	if err := json.Unmarshal(body, &out); err != nil {
		t.Fatalf("json.Unmarshal: %v", err)
	}

	if out.Data.Settings["logo_url"] != "https://res.cloudinary.com/demo/logo.png" {
		t.Fatalf("logo_url = %v", out.Data.Settings["logo_url"])
	}
	if out.Data.Settings["banner_url"] != "https://res.cloudinary.com/demo/banner.png" {
		t.Fatalf("banner_url = %v", out.Data.Settings["banner_url"])
	}
	if out.Data.Settings["short_description"] != "Fresh daily essentials" {
		t.Fatalf("short_description = %v", out.Data.Settings["short_description"])
	}
	if _, ok := out.Data.Settings["internal"]; ok {
		t.Fatal("internal setting leaked in public shop response")
	}
}

func expectActiveShop(mock sqlmock.Sqlmock) {
	mock.ExpectQuery("FROM shops").
		WithArgs("main").
		WillReturnRows(sqlmock.NewRows([]string{"id", "name", "slug", "city", "address", "pincode", "whatsapp_number", "settings"}).
			AddRow("10000000-0000-0000-0000-000000000001", "Main Shop", "main", "Bengaluru", "Address", "560001", "9876543210", `{"pickup_enabled":true,"logo_url":"https://res.cloudinary.com/demo/logo.png","banner_url":"https://res.cloudinary.com/demo/banner.png","short_description":"Fresh daily essentials","internal":"hidden"}`))
}
