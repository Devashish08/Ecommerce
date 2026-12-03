package api

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"ecommerce/backend/internal/auth"
	"ecommerce/backend/internal/config"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/gin-gonic/gin"
)

const (
	superAdminActorID = "00000000-0000-0000-0000-000000000001"
	superAdminShopID  = "10000000-0000-0000-0000-000000000001"
	superAdminUserID  = "20000000-0000-0000-0000-000000000001"
)

func TestSuperShopUserAssignmentDoesNotDowngradeSuperAdmin(t *testing.T) {
	gin.SetMode(gin.TestMode)

	tests := []struct {
		name      string
		action    string
		setupMock func(sqlmock.Sqlmock)
	}{
		{
			name:   "assign keeps super admin role",
			action: "assign",
			setupMock: func(mock sqlmock.Sqlmock) {
				mock.ExpectBegin()
				expectSuperShopUserEntitiesExist(mock)
				mock.ExpectQuery("FROM shop_users").
					WithArgs(superAdminUserID, superAdminShopID).
					WillReturnError(sql.ErrNoRows)
				mock.ExpectExec("INSERT INTO shop_users").
					WithArgs(superAdminShopID, superAdminUserID).
					WillReturnResult(sqlmock.NewResult(0, 1))
				mock.ExpectExec("WHERE id = \\$1 AND role != 'super_admin'").
					WithArgs(superAdminUserID).
					WillReturnResult(sqlmock.NewResult(0, 0))
				expectAuditInsert(mock)
				mock.ExpectCommit()
			},
		},
		{
			name:   "remove only downgrades shop admin users",
			action: "remove",
			setupMock: func(mock sqlmock.Sqlmock) {
				mock.ExpectBegin()
				expectSuperShopUserEntitiesExist(mock)
				mock.ExpectExec("DELETE FROM shop_users").
					WithArgs(superAdminShopID, superAdminUserID).
					WillReturnResult(sqlmock.NewResult(0, 1))
				mock.ExpectQuery("SELECT COUNT\\(\\*\\) FROM shop_users").
					WithArgs(superAdminUserID).
					WillReturnRows(sqlmock.NewRows([]string{"count"}).AddRow(0))
				mock.ExpectExec("WHERE id = \\$1 AND role = 'shop_admin'").
					WithArgs(superAdminUserID).
					WillReturnResult(sqlmock.NewResult(0, 0))
				expectAuditInsert(mock)
				mock.ExpectCommit()
			},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			router, mock, cleanup := newSuperAdminRouter(t)
			defer cleanup()
			tt.setupMock(mock)

			res := performSuperAdminJSONRequest(router, http.MethodPut, "/api/super-admin/shop-users", map[string]interface{}{
				"shop_id": superAdminShopID,
				"user_id": superAdminUserID,
				"action":  tt.action,
			})

			if res.Code != http.StatusOK {
				t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusOK, res.Body.String())
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatalf("unmet expectations: %v", err)
			}
		})
	}
}

func TestSuperShopUserAssignmentRejectsDifferentExistingShop(t *testing.T) {
	gin.SetMode(gin.TestMode)

	router, mock, cleanup := newSuperAdminRouter(t)
	defer cleanup()

	mock.ExpectBegin()
	expectSuperShopUserEntitiesExist(mock)
	mock.ExpectQuery("FROM shop_users").
		WithArgs(superAdminUserID, superAdminShopID).
		WillReturnRows(sqlmock.NewRows([]string{"shop_id"}).AddRow("30000000-0000-0000-0000-000000000001"))
	mock.ExpectRollback()

	res := performSuperAdminJSONRequest(router, http.MethodPut, "/api/super-admin/shop-users", map[string]interface{}{
		"shop_id": superAdminShopID,
		"user_id": superAdminUserID,
		"action":  "assign",
	})

	if res.Code != http.StatusConflict {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusConflict, res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestSuperShopUserAssignmentRejectsMissingShopOrUser(t *testing.T) {
	gin.SetMode(gin.TestMode)

	tests := []struct {
		name       string
		setupMock  func(sqlmock.Sqlmock)
		wantStatus int
	}{
		{
			name: "missing shop",
			setupMock: func(mock sqlmock.Sqlmock) {
				mock.ExpectBegin()
				mock.ExpectQuery("SELECT EXISTS").
					WithArgs(superAdminShopID).
					WillReturnRows(sqlmock.NewRows([]string{"exists"}).AddRow(false))
				mock.ExpectRollback()
			},
			wantStatus: http.StatusNotFound,
		},
		{
			name: "missing user",
			setupMock: func(mock sqlmock.Sqlmock) {
				mock.ExpectBegin()
				mock.ExpectQuery("SELECT EXISTS").
					WithArgs(superAdminShopID).
					WillReturnRows(sqlmock.NewRows([]string{"exists"}).AddRow(true))
				mock.ExpectQuery("SELECT EXISTS").
					WithArgs(superAdminUserID).
					WillReturnRows(sqlmock.NewRows([]string{"exists"}).AddRow(false))
				mock.ExpectRollback()
			},
			wantStatus: http.StatusNotFound,
		},
		{
			name: "missing assignment on remove",
			setupMock: func(mock sqlmock.Sqlmock) {
				mock.ExpectBegin()
				expectSuperShopUserEntitiesExist(mock)
				mock.ExpectExec("DELETE FROM shop_users").
					WithArgs(superAdminShopID, superAdminUserID).
					WillReturnResult(sqlmock.NewResult(0, 0))
				mock.ExpectRollback()
			},
			wantStatus: http.StatusNotFound,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			router, mock, cleanup := newSuperAdminRouter(t)
			defer cleanup()
			tt.setupMock(mock)

			action := "assign"
			if tt.name == "missing assignment on remove" {
				action = "remove"
			}
			res := performSuperAdminJSONRequest(router, http.MethodPut, "/api/super-admin/shop-users", map[string]interface{}{
				"shop_id": superAdminShopID,
				"user_id": superAdminUserID,
				"action":  action,
			})

			if res.Code != tt.wantStatus {
				t.Fatalf("status = %d, want %d; body=%s", res.Code, tt.wantStatus, res.Body.String())
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatalf("unmet expectations: %v", err)
			}
		})
	}
}

func TestSuperShopRejectsUnsafeBrandingImageURLs(t *testing.T) {
	gin.SetMode(gin.TestMode)

	tests := []struct {
		name   string
		method string
		path   string
	}{
		{
			name:   "create",
			method: http.MethodPost,
			path:   "/api/super-admin/shops",
		},
		{
			name:   "update",
			method: http.MethodPut,
			path:   "/api/super-admin/shops/" + superAdminShopID,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			router, mock, cleanup := newSuperAdminRouter(t)
			defer cleanup()

			res := performSuperAdminJSONRequest(router, tt.method, tt.path, map[string]interface{}{
				"name": "Unsafe Branding Shop",
				"slug": "unsafe-branding-shop",
				"settings": map[string]interface{}{
					"pickup_enabled": true,
					"logo_url":       "http://cdn.example/logo.png",
				},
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

func newSuperAdminRouter(t *testing.T) (*gin.Engine, sqlmock.Sqlmock, func()) {
	t.Helper()

	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("sqlmock.New: %v", err)
	}

	router, err := NewRouter(RouterDeps{
		Config: config.Config{CORSAllowOrigins: []string{"*"}},
		DB:     db,
		AuthService: fakeRouterAuthService{result: auth.VerifyTokenResult{
			User: auth.User{ID: superAdminActorID, Role: "super_admin"},
		}},
	})
	if err != nil {
		_ = db.Close()
		t.Fatalf("NewRouter: %v", err)
	}

	return router, mock, func() { _ = db.Close() }
}

func performSuperAdminJSONRequest(router http.Handler, method, path string, body map[string]interface{}) *httptest.ResponseRecorder {
	var payload bytes.Buffer
	_ = json.NewEncoder(&payload).Encode(body)

	req := httptest.NewRequest(method, path, &payload)
	req.Header.Set("Authorization", "Bearer test-token")
	req.Header.Set("Content-Type", "application/json")

	res := httptest.NewRecorder()
	router.ServeHTTP(res, req)
	return res
}

func expectSuperShopUserEntitiesExist(mock sqlmock.Sqlmock) {
	mock.ExpectQuery("SELECT EXISTS").
		WithArgs(superAdminShopID).
		WillReturnRows(sqlmock.NewRows([]string{"exists"}).AddRow(true))
	mock.ExpectQuery("SELECT EXISTS").
		WithArgs(superAdminUserID).
		WillReturnRows(sqlmock.NewRows([]string{"exists"}).AddRow(true))
}
