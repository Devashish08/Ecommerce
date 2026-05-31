package api

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"ecommerce/backend/internal/config"
	"ecommerce/backend/internal/middleware"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/gin-gonic/gin"
)

func TestReportFrontendErrorRecordsMetric(t *testing.T) {
	gin.SetMode(gin.TestMode)

	db, _, err := sqlmock.New()
	if err != nil {
		t.Fatalf("sqlmock.New: %v", err)
	}
	defer db.Close()

	metrics := middleware.NewOperationalMetrics()
	router, err := NewRouter(RouterDeps{
		Config:  config.Config{CORSAllowOrigins: []string{"*"}},
		DB:      db,
		Metrics: metrics,
	})
	if err != nil {
		t.Fatalf("NewRouter: %v", err)
	}

	body := `{"type":"runtime_error","message":"Failed to render","path":"/main","source":"window.error"}`
	req := httptest.NewRequest(http.MethodPost, "/api/telemetry/frontend-error", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	res := httptest.NewRecorder()

	router.ServeHTTP(res, req)

	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusOK, res.Body.String())
	}
	if got := metrics.Snapshot().FrontendErrorReports; got != 1 {
		t.Fatalf("FrontendErrorReports = %d, want 1", got)
	}
}

func TestReportFrontendErrorRejectsInvalidType(t *testing.T) {
	gin.SetMode(gin.TestMode)

	db, _, err := sqlmock.New()
	if err != nil {
		t.Fatalf("sqlmock.New: %v", err)
	}
	defer db.Close()

	router, err := NewRouter(RouterDeps{
		Config: config.Config{CORSAllowOrigins: []string{"*"}},
		DB:     db,
	})
	if err != nil {
		t.Fatalf("NewRouter: %v", err)
	}

	body := `{"type":"debug","message":"test"}`
	req := httptest.NewRequest(http.MethodPost, "/api/telemetry/frontend-error", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	res := httptest.NewRecorder()

	router.ServeHTTP(res, req)

	if res.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusBadRequest, res.Body.String())
	}
}

func TestTelemetryRedactionRemovesTokensAndPII(t *testing.T) {
	raw := `Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyIn0.signature ` +
		`X-Guest-Order-Token=guest-secret guest_token=guest-query ` +
		`guest_phone="+91 98765 43210" shipping_address="Main Road, Pune"`

	redacted := redactTelemetryField(raw)
	for _, forbidden := range []string{
		"eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyIn0.signature",
		"guest-secret",
		"guest-query",
		"98765 43210",
		"Main Road, Pune",
	} {
		if strings.Contains(redacted, forbidden) {
			t.Fatalf("redacted telemetry still contains %q: %s", forbidden, redacted)
		}
	}

	for _, expected := range []string{
		"Bearer [redacted-token]",
		"X-Guest-Order-Token=[redacted-token]",
		"guest_token=[redacted-token]",
		"guest_phone=[redacted-phone]",
		"shipping_address=[redacted-address]",
	} {
		if !strings.Contains(redacted, expected) {
			t.Fatalf("redacted telemetry missing %q: %s", expected, redacted)
		}
	}
}

func TestTelemetryPathRedactionDropsQueryAndFragment(t *testing.T) {
	path := redactTelemetryPath("/orders/123?guest_token=secret#section")
	if path != "/orders/123" {
		t.Fatalf("redactTelemetryPath() = %q", path)
	}
}
