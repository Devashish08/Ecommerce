package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
)

func TestRateLimiterBlocksAfterCapacity(t *testing.T) {
	limiter := NewRateLimiter(2, time.Minute)

	for i := 0; i < 2; i++ {
		allowed, retryAfter := limiter.Allow("client")
		if !allowed || retryAfter != 0 {
			t.Fatalf("Allow #%d = %v, %s; want allowed", i+1, allowed, retryAfter)
		}
	}

	allowed, retryAfter := limiter.Allow("client")
	if allowed {
		t.Fatal("expected third request to be rate limited")
	}
	if retryAfter <= 0 {
		t.Fatalf("retryAfter = %s, want positive duration", retryAfter)
	}
}

func TestRateLimitMiddlewareReturns429(t *testing.T) {
	gin.SetMode(gin.TestMode)

	router := gin.New()
	router.GET("/limited", RateLimit(NewRateLimiter(1, time.Minute)), func(c *gin.Context) {
		c.Status(http.StatusNoContent)
	})

	req := httptest.NewRequest(http.MethodGet, "/limited", nil)
	first := httptest.NewRecorder()
	router.ServeHTTP(first, req)
	if first.Code != http.StatusNoContent {
		t.Fatalf("first status = %d, want %d", first.Code, http.StatusNoContent)
	}

	second := httptest.NewRecorder()
	router.ServeHTTP(second, httptest.NewRequest(http.MethodGet, "/limited", nil))
	if second.Code != http.StatusTooManyRequests {
		t.Fatalf("second status = %d, want %d", second.Code, http.StatusTooManyRequests)
	}
	if second.Header().Get("Retry-After") == "" {
		t.Fatal("expected Retry-After header")
	}
}
