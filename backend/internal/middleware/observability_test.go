package middleware

import (
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestRequestIDRejectsUnsafeInput(t *testing.T) {
	for _, value := range []string{"", "line\nbreak", "space value", "hello@example.test", strings.Repeat("a", 65), "valid-ID-123", strings.Repeat("b", 64)} {
		router := gin.New()
		router.Use(RequestID())
		router.GET("/", func(c *gin.Context) { c.String(200, RequestIDFromContext(c)) })
		req := httptest.NewRequest("GET", "/", nil)
		req.Header.Set("X-Request-Id", value)
		res := httptest.NewRecorder()
		router.ServeHTTP(res, req)
		got := res.Header().Get("X-Request-Id")
		valid := regexp.MustCompile(`^[A-Za-z0-9-]{1,64}$`)
		if !valid.MatchString(got) || got != res.Body.String() {
			t.Fatalf("unsafe or inconsistent request ID: %q", got)
		}
		if valid.MatchString(value) && got != value {
			t.Fatalf("valid request ID changed: %q", value)
		}
	}
}

func TestOperationalMetricsRecordsCriticalFailures(t *testing.T) {
	gin.SetMode(gin.TestMode)

	metrics := NewOperationalMetrics()
	router := gin.New()
	router.Use(RequestID(), RecordOperationalMetrics(metrics))
	router.POST("/api/shops/:slug/orders", func(c *gin.Context) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "validation"})
	})
	router.PUT("/api/admin/orders/:id/status", func(c *gin.Context) {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed"})
	})
	router.POST("/api/admin/upload-image", func(c *gin.Context) {
		c.JSON(http.StatusBadGateway, gin.H{"error": "failed"})
	})

	for _, req := range []*http.Request{
		httptest.NewRequest(http.MethodPost, "/api/shops/main/orders", nil),
		httptest.NewRequest(http.MethodPut, "/api/admin/orders/order-1/status", nil),
		httptest.NewRequest(http.MethodPost, "/api/admin/upload-image", nil),
	} {
		res := httptest.NewRecorder()
		router.ServeHTTP(res, req)
		if res.Header().Get("X-Request-Id") == "" {
			t.Fatal("expected request id response header")
		}
	}

	snapshot := metrics.Snapshot()
	if snapshot.TotalRequests != 3 {
		t.Fatalf("TotalRequests = %d, want 3", snapshot.TotalRequests)
	}
	if snapshot.OrderCreationFailures != 1 {
		t.Fatalf("OrderCreationFailures = %d, want 1", snapshot.OrderCreationFailures)
	}
	if snapshot.CheckoutValidationErrors != 1 {
		t.Fatalf("CheckoutValidationErrors = %d, want 1", snapshot.CheckoutValidationErrors)
	}
	if snapshot.AdminOrderUpdateFailures != 1 {
		t.Fatalf("AdminOrderUpdateFailures = %d, want 1", snapshot.AdminOrderUpdateFailures)
	}
	if snapshot.UploadFailures != 1 {
		t.Fatalf("UploadFailures = %d, want 1", snapshot.UploadFailures)
	}
	if snapshot.ErrorRatePercent != 100 {
		t.Fatalf("ErrorRatePercent = %v, want 100", snapshot.ErrorRatePercent)
	}
}

func TestOperationalMetricsRecordsOrderCreationSuccess(t *testing.T) {
	metrics := NewOperationalMetrics()

	metrics.record("/api/shops/:slug/orders", http.MethodPost, http.StatusOK)
	snapshot := metrics.Snapshot()

	if snapshot.OrderCreationSuccesses != 1 {
		t.Fatalf("OrderCreationSuccesses = %d, want 1", snapshot.OrderCreationSuccesses)
	}
	if snapshot.OrderCreationFailures != 0 {
		t.Fatalf("OrderCreationFailures = %d, want 0", snapshot.OrderCreationFailures)
	}
	if snapshot.AvailabilityPercent != 100 {
		t.Fatalf("AvailabilityPercent = %v, want 100", snapshot.AvailabilityPercent)
	}
}
