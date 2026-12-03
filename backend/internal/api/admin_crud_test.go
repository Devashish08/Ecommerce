package api

import (
	"bytes"
	"encoding/json"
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
	adminCRUDUserID     = "00000000-0000-0000-0000-000000000001"
	adminCRUDShopID     = "10000000-0000-0000-0000-000000000001"
	adminCRUDCategoryID = "20000000-0000-0000-0000-000000000001"
	adminCRUDProductID  = "30000000-0000-0000-0000-000000000001"
)

func TestAdminProductCRUDHandlers(t *testing.T) {
	gin.SetMode(gin.TestMode)

	tests := []struct {
		name       string
		method     string
		path       string
		body       map[string]interface{}
		setupMock  func(sqlmock.Sqlmock)
		wantStatus int
	}{
		{
			name:   "create product",
			method: http.MethodPost,
			path:   "/api/admin/products",
			body: map[string]interface{}{
				"name":                "Test Product",
				"category_id":         adminCRUDCategoryID,
				"price":               12500,
				"compare_price":       15000,
				"images":              []string{"https://placehold.co/100x100"},
				"stock":               8,
				"low_stock_threshold": 2,
				"sku":                 "SKU-TEST",
				"attributes":          map[string]string{"unit": "piece"},
			},
			setupMock: func(mock sqlmock.Sqlmock) {
				expectAdminShopResolution(mock)
				mock.ExpectQuery("SELECT EXISTS").
					WithArgs(adminCRUDCategoryID, adminCRUDShopID).
					WillReturnRows(sqlmock.NewRows([]string{"exists"}).AddRow(true))
				mock.ExpectBegin()
				mock.ExpectQuery("INSERT INTO products").
					WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow(adminCRUDProductID))
				expectAuditInsert(mock)
				mock.ExpectCommit()
			},
			wantStatus: http.StatusOK,
		},
		{
			name:   "edit product",
			method: http.MethodPut,
			path:   "/api/admin/products/" + adminCRUDProductID,
			body: map[string]interface{}{
				"name":                   "Updated Product",
				"slug":                   "updated-product",
				"category_id":            adminCRUDCategoryID,
				"price":                  13000,
				"images":                 []string{"https://placehold.co/120x120"},
				"stock":                  6,
				"low_stock_threshold":    2,
				"is_active":              true,
				"hide_when_out_of_stock": true,
			},
			setupMock: func(mock sqlmock.Sqlmock) {
				expectAdminShopResolution(mock)
				mock.ExpectQuery("SELECT EXISTS").
					WithArgs(adminCRUDCategoryID, adminCRUDShopID).
					WillReturnRows(sqlmock.NewRows([]string{"exists"}).AddRow(true))
				mock.ExpectBegin()
				mock.ExpectExec("UPDATE products").
					WillReturnResult(sqlmock.NewResult(0, 1))
				expectAuditInsert(mock)
				mock.ExpectCommit()
			},
			wantStatus: http.StatusOK,
		},
		{
			name:   "deactivate product",
			method: http.MethodDelete,
			path:   "/api/admin/products/" + adminCRUDProductID,
			setupMock: func(mock sqlmock.Sqlmock) {
				expectAdminShopResolution(mock)
				mock.ExpectBegin()
				mock.ExpectExec("UPDATE products").
					WithArgs(adminCRUDProductID, adminCRUDShopID).
					WillReturnResult(sqlmock.NewResult(0, 1))
				expectAuditInsert(mock)
				mock.ExpectCommit()
			},
			wantStatus: http.StatusOK,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			router, mock, closeDB := newAdminCRUDRouter(t)
			defer closeDB()
			tt.setupMock(mock)

			res := performAdminJSONRequest(router, tt.method, tt.path, tt.body)
			if res.Code != tt.wantStatus {
				t.Fatalf("status = %d, want %d; body=%s", res.Code, tt.wantStatus, res.Body.String())
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatalf("unmet expectations: %v", err)
			}
		})
	}
}

func TestAdminProductRejectsUnsafeImageURLs(t *testing.T) {
	gin.SetMode(gin.TestMode)

	tests := []struct {
		name   string
		images []string
	}{
		{name: "http image", images: []string{"http://cdn.example/product.png"}},
		{name: "local image", images: []string{"https://127.0.0.1/product.png"}},
		{name: "private image", images: []string{"https://192.168.1.20/product.png"}},
		{name: "svg image", images: []string{"https://cdn.example/product.svg"}},
		{name: "too many images", images: []string{
			"https://cdn.example/1.png",
			"https://cdn.example/2.png",
			"https://cdn.example/3.png",
			"https://cdn.example/4.png",
			"https://cdn.example/5.png",
			"https://cdn.example/6.png",
		}},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			router, mock, closeDB := newAdminCRUDRouter(t)
			defer closeDB()
			expectAdminShopResolution(mock)

			res := performAdminJSONRequest(router, http.MethodPost, "/api/admin/products", map[string]interface{}{
				"name":   "Unsafe Image Product",
				"price":  12500,
				"images": tt.images,
				"stock":  8,
			})

			if res.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusBadRequest, res.Body.String())
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatalf("unmet expectations: %v", err)
			}
		})
	}
}

func TestAdminCategoryCRUDHandlers(t *testing.T) {
	gin.SetMode(gin.TestMode)

	tests := []struct {
		name      string
		method    string
		path      string
		body      map[string]interface{}
		setupMock func(sqlmock.Sqlmock)
	}{
		{
			name:   "create category",
			method: http.MethodPost,
			path:   "/api/admin/categories",
			body: map[string]interface{}{
				"name":       "Seasonal",
				"slug":       "seasonal",
				"image_url":  "https://placehold.co/100x100",
				"sort_order": 10,
				"is_active":  true,
			},
			setupMock: func(mock sqlmock.Sqlmock) {
				expectAdminShopResolution(mock)
				mock.ExpectQuery("SELECT EXISTS").
					WithArgs(adminCRUDShopID, "seasonal").
					WillReturnRows(sqlmock.NewRows([]string{"exists"}).AddRow(false))
				mock.ExpectBegin()
				mock.ExpectQuery("INSERT INTO categories").
					WillReturnRows(adminCategoryRows().AddRow(adminCRUDCategoryID, "", "Seasonal", "seasonal", "https://placehold.co/100x100", 10, true, "now", "now"))
				expectAuditInsert(mock)
				mock.ExpectCommit()
			},
		},
		{
			name:   "edit category",
			method: http.MethodPut,
			path:   "/api/admin/categories/" + adminCRUDCategoryID,
			body: map[string]interface{}{
				"name":       "Updated Seasonal",
				"slug":       "updated-seasonal",
				"sort_order": 20,
				"is_active":  true,
			},
			setupMock: func(mock sqlmock.Sqlmock) {
				expectAdminShopResolution(mock)
				mock.ExpectQuery("SELECT EXISTS").
					WithArgs(adminCRUDShopID, "updated-seasonal", adminCRUDCategoryID).
					WillReturnRows(sqlmock.NewRows([]string{"exists"}).AddRow(false))
				mock.ExpectBegin()
				mock.ExpectQuery("UPDATE categories").
					WillReturnRows(adminCategoryRows().AddRow(adminCRUDCategoryID, "", "Updated Seasonal", "updated-seasonal", "", 20, true, "now", "now"))
				expectAuditInsert(mock)
				mock.ExpectCommit()
			},
		},
		{
			name:   "deactivate category",
			method: http.MethodDelete,
			path:   "/api/admin/categories/" + adminCRUDCategoryID,
			setupMock: func(mock sqlmock.Sqlmock) {
				expectAdminShopResolution(mock)
				mock.ExpectBegin()
				mock.ExpectQuery("UPDATE categories").
					WithArgs(adminCRUDCategoryID, adminCRUDShopID).
					WillReturnRows(adminCategoryRows().AddRow(adminCRUDCategoryID, "", "Seasonal", "seasonal", "", 10, false, "now", "now"))
				expectAuditInsert(mock)
				mock.ExpectCommit()
			},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			router, mock, closeDB := newAdminCRUDRouter(t)
			defer closeDB()
			tt.setupMock(mock)

			res := performAdminJSONRequest(router, tt.method, tt.path, tt.body)
			if res.Code != http.StatusOK {
				t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusOK, res.Body.String())
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatalf("unmet expectations: %v", err)
			}
		})
	}
}

func TestAdminCategoryRejectsUnsafeImageURL(t *testing.T) {
	gin.SetMode(gin.TestMode)

	tests := []struct {
		name     string
		imageURL string
	}{
		{name: "http image", imageURL: "http://cdn.example/category.png"},
		{name: "local image", imageURL: "https://localhost:3000/category.png"},
		{name: "svg image", imageURL: "https://cdn.example/category.svg"},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			router, mock, closeDB := newAdminCRUDRouter(t)
			defer closeDB()
			expectAdminShopResolution(mock)

			res := performAdminJSONRequest(router, http.MethodPost, "/api/admin/categories", map[string]interface{}{
				"name":      "Unsafe Image Category",
				"slug":      "unsafe-image-category",
				"image_url": tt.imageURL,
			})

			if res.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusBadRequest, res.Body.String())
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatalf("unmet expectations: %v", err)
			}
		})
	}
}

func TestAdminSettingsSaveHandler(t *testing.T) {
	gin.SetMode(gin.TestMode)

	router, mock, closeDB := newAdminCRUDRouter(t)
	defer closeDB()

	expectAdminShopResolution(mock)
	mock.ExpectBegin()
	expectShopSettingsLock(mock, adminCRUDShopID, `{}`)
	mock.ExpectExec("UPDATE shops").
		WillReturnResult(sqlmock.NewResult(0, 1))
	expectAuditInsert(mock)
	mock.ExpectQuery("FROM shops").
		WithArgs(adminCRUDShopID).
		WillReturnRows(sqlmock.NewRows([]string{
			"id", "name", "slug", "city", "address", "pincode", "whatsapp_number", "settings", "is_active",
		}).AddRow(
			adminCRUDShopID,
			"Main Shop",
			"main-shop",
			"Pune",
			"Main Road",
			"411001",
			"919876543210",
			`{"pickup_enabled":true,"delivery_enabled":true,"delivery_charge":4000,"serviceable_pincodes":["411001"]}`,
			true,
		))
	mock.ExpectCommit()

	res := performAdminJSONRequest(router, http.MethodPut, "/api/admin/settings", map[string]interface{}{
		"whatsapp_number": "9876543210",
		"city":            "Pune",
		"address":         "Main Road",
		"pincode":         "411001",
		"settings": map[string]interface{}{
			"pickup_enabled":       true,
			"delivery_enabled":     true,
			"delivery_charge":      4000,
			"serviceable_pincodes": []string{"411001"},
			"pickup_hours":         "10:00 AM - 8:00 PM",
			"store_address":        "Main Road, Pune",
		},
		"is_active": true,
	})

	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusOK, res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestAdminSettingsRejectsOverlongTextSettings(t *testing.T) {
	gin.SetMode(gin.TestMode)

	tests := []struct {
		name     string
		settings map[string]interface{}
	}{
		{
			name: "pickup hours too long",
			settings: map[string]interface{}{
				"pickup_enabled": true,
				"pickup_hours":   strings.Repeat("a", adminShopSettingTextLimits["pickup_hours"]+1),
			},
		},
		{
			name: "store address too long",
			settings: map[string]interface{}{
				"pickup_enabled": true,
				"store_address":  strings.Repeat("a", adminShopSettingTextLimits["store_address"]+1),
			},
		},
		{
			name: "short description too long",
			settings: map[string]interface{}{
				"pickup_enabled":    true,
				"short_description": strings.Repeat("a", adminShopSettingTextLimits["short_description"]+1),
			},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			router, mock, closeDB := newAdminCRUDRouter(t)
			defer closeDB()
			expectAdminShopResolution(mock)

			res := performAdminJSONRequest(router, http.MethodPut, "/api/admin/settings", map[string]interface{}{
				"whatsapp_number": "9876543210",
				"city":            "Pune",
				"address":         "Main Road",
				"pincode":         "411001",
				"settings":        tt.settings,
			})

			if res.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusBadRequest, res.Body.String())
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatalf("unmet expectations: %v", err)
			}
		})
	}
}

func TestAdminSettingsRejectsUnsafeBrandingImageURLs(t *testing.T) {
	gin.SetMode(gin.TestMode)

	tests := []struct {
		name     string
		settings map[string]interface{}
	}{
		{
			name: "http logo",
			settings: map[string]interface{}{
				"pickup_enabled": true,
				"logo_url":       "http://cdn.example/logo.png",
			},
		},
		{
			name: "local banner",
			settings: map[string]interface{}{
				"pickup_enabled": true,
				"banner_url":     "https://localhost:3000/banner.png",
			},
		},
		{
			name: "svg logo",
			settings: map[string]interface{}{
				"pickup_enabled": true,
				"logo_url":       "https://cdn.example/logo.svg",
			},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			router, mock, closeDB := newAdminCRUDRouter(t)
			defer closeDB()
			expectAdminShopResolution(mock)

			res := performAdminJSONRequest(router, http.MethodPut, "/api/admin/settings", map[string]interface{}{
				"whatsapp_number": "9876543210",
				"city":            "Pune",
				"address":         "Main Road",
				"pincode":         "411001",
				"settings":        tt.settings,
			})

			if res.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusBadRequest, res.Body.String())
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatalf("unmet expectations: %v", err)
			}
		})
	}
}

func newAdminCRUDRouter(t *testing.T) (*gin.Engine, sqlmock.Sqlmock, func()) {
	t.Helper()

	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("sqlmock.New: %v", err)
	}

	router, err := NewRouter(RouterDeps{
		Config: config.Config{CORSAllowOrigins: []string{"*"}},
		DB:     db,
		AuthService: fakeRouterAuthService{result: auth.VerifyTokenResult{
			User: auth.User{ID: adminCRUDUserID, Role: "shop_admin"},
		}},
	})
	if err != nil {
		_ = db.Close()
		t.Fatalf("NewRouter: %v", err)
	}

	return router, mock, func() { _ = db.Close() }
}

func performAdminJSONRequest(router http.Handler, method, path string, body map[string]interface{}) *httptest.ResponseRecorder {
	var payload bytes.Buffer
	if body != nil {
		_ = json.NewEncoder(&payload).Encode(body)
	}
	req := httptest.NewRequest(method, path, &payload)
	req.Header.Set("Authorization", "Bearer test-token")
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}

	res := httptest.NewRecorder()
	router.ServeHTTP(res, req)
	return res
}

func expectAdminShopResolution(mock sqlmock.Sqlmock) {
	mock.ExpectQuery("SELECT su.shop_id::text").
		WithArgs(adminCRUDUserID).
		WillReturnRows(sqlmock.NewRows([]string{"shop_id", "is_active"}).AddRow(adminCRUDShopID, true))
}

func expectAuditInsert(mock sqlmock.Sqlmock) {
	mock.ExpectExec("INSERT INTO audit_logs").
		WillReturnResult(sqlmock.NewResult(0, 1))
}

func adminCategoryRows() *sqlmock.Rows {
	return sqlmock.NewRows([]string{
		"id", "parent_id", "name", "slug", "image_url", "sort_order", "is_active", "created_at", "updated_at",
	})
}
