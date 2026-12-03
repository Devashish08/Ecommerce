package api

import (
	"context"
	"database/sql"
	"net/http"
	"net/http/httptest"
	"testing"

	"ecommerce/backend/internal/auth"
	"ecommerce/backend/internal/config"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/gin-gonic/gin"
)

type fakeRouterAuthService struct {
	result auth.VerifyTokenResult
	err    error
}

func (s fakeRouterAuthService) VerifyTokenAndUpsertUser(context.Context, string) (auth.VerifyTokenResult, error) {
	return s.result, s.err
}

func TestAdminGetProductScopesPathIDToResolvedShop(t *testing.T) {
	gin.SetMode(gin.TestMode)

	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("sqlmock.New: %v", err)
	}
	defer db.Close()

	const (
		adminUserID = "00000000-0000-0000-0000-000000000001"
		shopID      = "10000000-0000-0000-0000-000000000001"
		productID   = "20000000-0000-0000-0000-000000000001"
	)

	mock.ExpectQuery("SELECT su.shop_id::text").
		WithArgs(adminUserID).
		WillReturnRows(sqlmock.NewRows([]string{"shop_id", "is_active"}).AddRow(shopID, true))
	mock.ExpectQuery("WHERE p.id = \\$1 AND p.shop_id = \\$2").
		WithArgs(productID, shopID).
		WillReturnError(sql.ErrNoRows)

	router, err := NewRouter(RouterDeps{
		Config: config.Config{CORSAllowOrigins: []string{"*"}},
		DB:     db,
		AuthService: fakeRouterAuthService{result: auth.VerifyTokenResult{
			User: auth.User{ID: adminUserID, Role: "shop_admin"},
		}},
	})
	if err != nil {
		t.Fatalf("NewRouter: %v", err)
	}

	req := httptest.NewRequest(http.MethodGet, "/api/admin/products/"+productID, nil)
	req.Header.Set("Authorization", "Bearer test-token")
	res := httptest.NewRecorder()

	router.ServeHTTP(res, req)

	if res.Code != http.StatusNotFound {
		t.Fatalf("status = %d, want %d", res.Code, http.StatusNotFound)
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestAdminDeleteProductScopesPathIDToResolvedShop(t *testing.T) {
	gin.SetMode(gin.TestMode)

	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("sqlmock.New: %v", err)
	}
	defer db.Close()

	const (
		adminUserID = "00000000-0000-0000-0000-000000000001"
		shopID      = "10000000-0000-0000-0000-000000000001"
		productID   = "20000000-0000-0000-0000-000000000001"
	)

	mock.ExpectQuery("SELECT su.shop_id::text").
		WithArgs(adminUserID).
		WillReturnRows(sqlmock.NewRows([]string{"shop_id", "is_active"}).AddRow(shopID, true))
	mock.ExpectBegin()
	mock.ExpectExec("WHERE id = \\$1 AND shop_id = \\$2").
		WithArgs(productID, shopID).
		WillReturnResult(sqlmock.NewResult(0, 0))
	mock.ExpectRollback()

	router, err := NewRouter(RouterDeps{
		Config: config.Config{CORSAllowOrigins: []string{"*"}},
		DB:     db,
		AuthService: fakeRouterAuthService{result: auth.VerifyTokenResult{
			User: auth.User{ID: adminUserID, Role: "shop_admin"},
		}},
	})
	if err != nil {
		t.Fatalf("NewRouter: %v", err)
	}

	req := httptest.NewRequest(http.MethodDelete, "/api/admin/products/"+productID, nil)
	req.Header.Set("Authorization", "Bearer test-token")
	res := httptest.NewRecorder()

	router.ServeHTTP(res, req)

	if res.Code != http.StatusNotFound {
		t.Fatalf("status = %d, want %d", res.Code, http.StatusNotFound)
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}
