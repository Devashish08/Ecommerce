package middleware

import (
	"net/http"
	"testing"
)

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
