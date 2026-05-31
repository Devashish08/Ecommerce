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
SELECT shop_id::text
FROM shop_users
WHERE user_id = $1
LIMIT 1
`, user.ID)
		var shopID string
		if err := row.Scan(&shopID); err != nil {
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
