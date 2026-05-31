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
