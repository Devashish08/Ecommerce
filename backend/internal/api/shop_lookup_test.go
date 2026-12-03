package api

import (
	"database/sql"
	"errors"
	"net/http"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

// A storefront page that is cached on "shop not found" stays wrong after the
// database recovers, so only a missing shop may answer 404.
func TestShopLookupSeparatesDatabaseErrorFromMissingShop(t *testing.T) {
	gin.SetMode(gin.TestMode)

	tests := []struct {
		name       string
		lookupErr  error
		wantStatus int
		wantCode   string
	}{
		{"missing shop", sql.ErrNoRows, http.StatusNotFound, "SHOP_NOT_FOUND"},
		{"database failure", errors.New("connection refused"), http.StatusInternalServerError, "DB_ERROR"},
	}
	paths := []string{"/api/shops/main", "/api/shops/main/categories", "/api/shops/main/products"}

	for _, tt := range tests {
		for _, path := range paths {
			t.Run(tt.name+" "+path, func(t *testing.T) {
				router, mock, closeDB := newAdminCRUDRouter(t)
				defer closeDB()

				mock.ExpectQuery("FROM shops").WithArgs("main").WillReturnError(tt.lookupErr)

				res := performAdminJSONRequest(router, http.MethodGet, path, nil)
				if res.Code != tt.wantStatus {
					t.Fatalf("status = %d, want %d; body=%s", res.Code, tt.wantStatus, res.Body.String())
				}
				if !strings.Contains(res.Body.String(), tt.wantCode) {
					t.Fatalf("body = %s, want code %s", res.Body.String(), tt.wantCode)
				}
				if err := mock.ExpectationsWereMet(); err != nil {
					t.Fatalf("unmet expectations: %v", err)
				}
			})
		}
	}
}
