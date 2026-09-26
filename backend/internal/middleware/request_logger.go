package middleware

import (
	"log/slog"
	"time"

	"ecommerce/backend/internal/httpapi"

	"github.com/gin-gonic/gin"
)

func StructuredRequestLogger() gin.HandlerFunc {
	return func(c *gin.Context) {
		start := time.Now()
		c.Next()

		attrs := []any{
			"request_id", RequestIDFromContext(c),
			"method", c.Request.Method,
			"path", c.FullPath(),
			"status", c.Writer.Status(),
			"error_code", httpapi.ErrorCode(c),
			"latency_ms", time.Since(start).Milliseconds(),
			"client_ip", c.ClientIP(),
		}

		if user, ok := CurrentUser(c); ok {
			attrs = append(attrs, "actor_user_id", user.ID, "actor_role", user.Role)
		}
		if shopID, ok := ShopID(c); ok {
			attrs = append(attrs, "shop_id", shopID)
		}

		if len(c.Errors) > 0 {
			attrs = append(attrs, "errors", httpapi.SafeErrorCause(c.Errors.String()))
		}

		if alertKind := backendAlertKind(c.FullPath(), c.Request.Method, c.Writer.Status(), httpapi.ErrorCode(c)); alertKind != "" {
			if c.Writer.Status() >= 500 {
				slog.Error("backend_alert", append(attrs, "alert_kind", alertKind, "severity", "page")...)
			} else {
				slog.Warn("backend_alert", append(attrs, "alert_kind", alertKind, "severity", "warning")...)
			}
		}

		status := c.Writer.Status()
		switch {
		case status >= 500:
			slog.Error("http_request", attrs...)
		case status >= 400:
			slog.Warn("http_request", attrs...)
		default:
			slog.Info("http_request", attrs...)
		}
	}
}

func backendAlertKind(path, method string, status int, errorCode string) string {
	if status == 429 {
		return "rate_limited"
	}
	if status < 500 {
		if method == "POST" && path == "/api/shops/:slug/orders" && status >= 400 {
			return "order_creation_failure"
		}
		return ""
	}

	switch {
	case path == "/api/health":
		return "backend_health_failure"
	case errorCode == "DB_ERROR" || errorCode == "DB_UNAVAILABLE":
		return "database_error"
	case method == "POST" && path == "/api/shops/:slug/orders":
		return "order_creation_failure"
	case method == "POST" && path == "/api/admin/upload-image":
		return "upload_failure"
	case method == "PUT" && (path == "/api/admin/orders/:id/status" || path == "/api/admin/orders/:id/payment"):
		return "admin_order_update_failure"
	default:
		return "backend_server_error"
	}
}
