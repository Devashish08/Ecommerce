package middleware

import (
	"database/sql"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"ecommerce/backend/internal/auth"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/gin-gonic/gin"
)

func TestRequireShopAdmin(t *testing.T) {
	gin.SetMode(gin.TestMode)

	tests := []struct {
		name      string
		user      auth.User
		setupMock func(sqlmock.Sqlmock)
		want      int
		wantShop  string
		wantCode  string
	}{
		{
			name: "missing user",
			want: http.StatusUnauthorized,
		},
		{
			name: "non admin user",
			user: auth.User{ID: "user-1", Role: "customer"},
			want: http.StatusForbidden,
		},
		{
			name: "shop admin without assignment",
			user: auth.User{ID: "user-1", Role: "shop_admin"},
			setupMock: func(mock sqlmock.Sqlmock) {
				mock.ExpectQuery("SELECT su.shop_id::text").
					WithArgs("user-1").
					WillReturnError(sql.ErrNoRows)
			},
			want: http.StatusForbidden,
		},
		{
			name: "database error",
			user: auth.User{ID: "user-1", Role: "shop_admin"},
			setupMock: func(mock sqlmock.Sqlmock) {
				mock.ExpectQuery("SELECT su.shop_id::text").
					WithArgs("user-1").
					WillReturnError(errors.New("db down"))
			},
			want: http.StatusInternalServerError,
		},
		{
			name: "inactive shop",
			user: auth.User{ID: "user-1", Role: "shop_admin"},
			setupMock: func(mock sqlmock.Sqlmock) {
				mock.ExpectQuery("SELECT su.shop_id::text").
					WithArgs("user-1").
					WillReturnRows(sqlmock.NewRows([]string{"shop_id", "is_active"}).AddRow("shop-1", false))
			},
			want:     http.StatusForbidden,
			wantCode: "SHOP_INACTIVE",
		},
		{
			name: "assigned shop admin",
			user: auth.User{ID: "user-1", Role: "shop_admin"},
			setupMock: func(mock sqlmock.Sqlmock) {
				mock.ExpectQuery("SELECT su.shop_id::text").
					WithArgs("user-1").
					WillReturnRows(sqlmock.NewRows([]string{"shop_id", "is_active"}).AddRow("shop-1", true))
			},
			want:     http.StatusNoContent,
			wantShop: "shop-1",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			db, mock, err := sqlmock.New()
			if err != nil {
				t.Fatalf("sqlmock.New: %v", err)
			}
			defer db.Close()
			if tt.setupMock != nil {
				tt.setupMock(mock)
			}

			router := gin.New()
			router.GET("/admin", func(c *gin.Context) {
				if tt.user.ID != "" {
					c.Set(contextUserKey, tt.user)
				}
			}, RequireShopAdmin(db), func(c *gin.Context) {
				shopID, ok := ShopID(c)
				if !ok || shopID != tt.wantShop {
					t.Fatalf("ShopID = %q, %v; want %q", shopID, ok, tt.wantShop)
				}
				c.Status(http.StatusNoContent)
			})

			req := httptest.NewRequest(http.MethodGet, "/admin", nil)
			res := httptest.NewRecorder()

			router.ServeHTTP(res, req)

			if res.Code != tt.want {
				t.Fatalf("status = %d, want %d", res.Code, tt.want)
			}
			if tt.wantCode != "" && !strings.Contains(res.Body.String(), `"code":"`+tt.wantCode+`"`) {
				t.Fatalf("body = %s, want error code %s", res.Body.String(), tt.wantCode)
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatalf("unmet expectations: %v", err)
			}
		})
	}
}
