package middleware

import (
	"database/sql"
	"errors"
	"net/http"

	"ecommerce/backend/internal/httpapi"

	"github.com/gin-gonic/gin"
)

const contextShopIDKey = "auth.shop_id"

func RequireShopAdmin(db *sql.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		user, ok := CurrentUser(c)
		if !ok {
			httpapi.Fail(c, http.StatusUnauthorized, "UNAUTHORIZED", "not authenticated", nil)
			c.Abort()
			return
		}

		if user.Role != "shop_admin" {
			httpapi.Fail(c, http.StatusForbidden, "FORBIDDEN", "shop admin access required", nil)
			c.Abort()
			return
		}

		row := db.QueryRowContext(c.Request.Context(), `
SELECT su.shop_id::text, s.is_active
FROM shop_users su
JOIN shops s ON s.id = su.shop_id
WHERE su.user_id = $1
LIMIT 1
`, user.ID)
		var shopID string
		var shopActive bool
		if err := row.Scan(&shopID, &shopActive); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				httpapi.Fail(c, http.StatusForbidden, "FORBIDDEN", "no shop assigned to this admin", nil)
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
