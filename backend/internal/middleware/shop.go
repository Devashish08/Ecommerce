package middleware

import (
	"database/sql"
	"errors"
	"net/http"
	"strings"

	"ecommerce/backend/internal/httpapi"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

const contextShopIDKey = "auth.shop_id"

// AdminShopHeader names the shop that a platform owner opens in the admin area.
const AdminShopHeader = "X-Admin-Shop-Id"

// RequireShopAdmin resolves the shop of an admin request. A shop administrator
// always gets the one assigned shop; the header counts only for a platform
// owner, so an administrator cannot name another shop.
func RequireShopAdmin(db *sql.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		user, ok := CurrentUser(c)
		if !ok {
			httpapi.Fail(c, http.StatusUnauthorized, "UNAUTHORIZED", "not authenticated", nil)
			c.Abort()
			return
		}

		var row *sql.Row
		notFoundStatus, notFoundCode, notFoundMessage := http.StatusForbidden, "FORBIDDEN", "no shop assigned to this admin"
		switch user.Role {
		case "shop_admin":
			row = db.QueryRowContext(c.Request.Context(), `
SELECT su.shop_id::text, s.is_active
FROM shop_users su
JOIN shops s ON s.id = su.shop_id
WHERE su.user_id = $1
LIMIT 1
`, user.ID)
		case "super_admin":
			header := strings.TrimSpace(c.GetHeader(AdminShopHeader))
			if header == "" {
				httpapi.Fail(c, http.StatusForbidden, "SHOP_NOT_SELECTED", "select a shop to open its admin area", nil)
				c.Abort()
				return
			}
			requested, err := uuid.Parse(header)
			if err != nil {
				httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", AdminShopHeader+" must be a shop id", nil)
				c.Abort()
				return
			}
			notFoundStatus, notFoundCode, notFoundMessage = http.StatusNotFound, "NOT_FOUND", "shop not found"
			row = db.QueryRowContext(c.Request.Context(), `
SELECT id::text, is_active
FROM shops
WHERE id = $1
`, requested.String())
		default:
			httpapi.Fail(c, http.StatusForbidden, "FORBIDDEN", "shop admin access required", nil)
			c.Abort()
			return
		}

		var shopID string
		var shopActive bool
		if err := row.Scan(&shopID, &shopActive); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				httpapi.Fail(c, notFoundStatus, notFoundCode, notFoundMessage, nil)
				c.Abort()
				return
			}
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to resolve admin shop", map[string]interface{}{
				"error": err.Error(),
			})
			c.Abort()
			return
		}

		if !shopActive {
			httpapi.Fail(c, http.StatusForbidden, "SHOP_INACTIVE", "this shop is deactivated", nil)
			c.Abort()
			return
		}

		c.Set(contextShopIDKey, shopID)
		c.Next()
	}
}

func ShopID(c *gin.Context) (string, bool) {
	v, ok := c.Get(contextShopIDKey)
	if !ok {
		return "", false
	}
	s, ok := v.(string)
	return s, ok && s != ""
}
