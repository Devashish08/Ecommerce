package middleware

import (
	"bytes"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"ecommerce/backend/internal/httpapi"

	"github.com/gin-gonic/gin"
)

func TestRequestLogsKeepSafeServerCauseAndDowngradeRateLimit(t *testing.T) {
	var logs bytes.Buffer
	previous := slog.Default()
	slog.SetDefault(slog.New(slog.NewJSONHandler(&logs, nil)))
	t.Cleanup(func() { slog.SetDefault(previous) })
	previousDetails := httpapi.ExposeErrorDetails
	httpapi.ExposeErrorDetails = false
	t.Cleanup(func() { httpapi.ExposeErrorDetails = previousDetails })
	router := gin.New()
	router.Use(RequestID(), StructuredRequestLogger())
	router.GET("/error", func(c *gin.Context) {
		httpapi.Fail(c, 500, "DB_ERROR", "failed", map[string]any{"error": `database unavailable phone="+91 98765 43210" email="person@example.test" Authorization: Bearer secret-token`})
	})
	router.GET("/limited", func(c *gin.Context) { httpapi.Fail(c, 429, "RATE_LIMITED", "try later", nil) })
	req := httptest.NewRequest("GET", "/error", nil)
	req.Header.Set("X-Request-Id", "safe-request-id")
	res := httptest.NewRecorder()
	router.ServeHTTP(res, req)
	for _, want := range []string{"database unavailable", "safe-request-id", `"severity":"page"`} {
		if !strings.Contains(logs.String(), want) {
			t.Errorf("log missing %q", want)
		}
	}
	for _, secret := range []string{"98765", "person@example.test", "secret-token"} {
		if strings.Contains(logs.String(), secret) {
			t.Errorf("log leaked %q", secret)
		}
	}
	if strings.Contains(res.Body.String(), "details") {
		t.Fatal("server cause exposed to client")
	}
	logs.Reset()
	router.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest("GET", "/limited", nil))
	if !strings.Contains(logs.String(), `"alert_kind":"rate_limited"`) || !strings.Contains(logs.String(), `"severity":"warning"`) || strings.Contains(logs.String(), `"level":"ERROR"`) {
		t.Fatalf("wrong rate limit severity: %s", &logs)
	}
}

func TestBackendAlertKind(t *testing.T) {
	tests := []struct {
		name      string
		path      string
		method    string
		status    int
		errorCode string
		want      string
	}{
		{
			name:   "health failure",
			path:   "/api/health",
			method: http.MethodGet,
			status: http.StatusServiceUnavailable,
			want:   "backend_health_failure",
		},
		{
			name:      "database error",
			path:      "/api/admin/dashboard",
			method:    http.MethodGet,
			status:    http.StatusInternalServerError,
			errorCode: "DB_ERROR",
			want:      "database_error",
		},
		{
			name:   "order validation failure",
			path:   "/api/shops/:slug/orders",
			method: http.MethodPost,
			status: http.StatusBadRequest,
			want:   "order_creation_failure",
		},
		{
			name:   "upload failure",
			path:   "/api/admin/upload-image",
			method: http.MethodPost,
			status: http.StatusBadGateway,
			want:   "upload_failure",
		},
		{
			name:   "admin order update failure",
			path:   "/api/admin/orders/:id/status",
			method: http.MethodPut,
			status: http.StatusInternalServerError,
			want:   "admin_order_update_failure",
		},
		{
			name:   "non-alert client error",
			path:   "/api/shops/:slug/products",
			method: http.MethodGet,
			status: http.StatusNotFound,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := backendAlertKind(tt.path, tt.method, tt.status, tt.errorCode)
			if got != tt.want {
				t.Fatalf("backendAlertKind() = %q, want %q", got, tt.want)
			}
		})
	}
}
