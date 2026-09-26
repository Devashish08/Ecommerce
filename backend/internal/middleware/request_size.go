package middleware

import (
	"net/http"

	"ecommerce/backend/internal/httpapi"

	"github.com/gin-gonic/gin"
)

const DefaultMaxJSONBodyBytes int64 = 1 << 20

func LimitJSONBody(maxBytes int64) gin.HandlerFunc {
	return func(c *gin.Context) {
		if maxBytes <= 0 || c.Request.Body == nil {
			c.Next()
			return
		}

		if c.Request.ContentLength > maxBytes {
			httpapi.Fail(c, http.StatusRequestEntityTooLarge, "REQUEST_TOO_LARGE", "request body too large", nil)
			c.Abort()
			return
		}

		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxBytes)
		c.Next()
	}
}
