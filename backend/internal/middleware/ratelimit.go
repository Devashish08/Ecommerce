package middleware

import (
	"math"
	"net/http"
	"strconv"
	"sync"
	"time"

	"ecommerce/backend/internal/httpapi"

	"github.com/gin-gonic/gin"
)

type RateLimiter struct {
	mu              sync.Mutex
	buckets         map[string]*rateBucket
	capacity        float64
	refillPerSecond float64
	ttl             time.Duration
	lastCleanup     time.Time
}

type rateBucket struct {
	tokens   float64
	lastFill time.Time
	lastSeen time.Time
}

func NewRateLimiter(requests int, per time.Duration) *RateLimiter {
	if requests <= 0 {
		requests = 1
	}
	if per <= 0 {
		per = time.Minute
	}

	capacity := float64(requests)
	refillPerSecond := capacity / per.Seconds()

	return &RateLimiter{
		buckets:         make(map[string]*rateBucket),
		capacity:        capacity,
		refillPerSecond: refillPerSecond,
		ttl:             30 * time.Minute,
		lastCleanup:     time.Now(),
	}
}

func (rl *RateLimiter) Allow(key string) (bool, time.Duration) {
	now := time.Now()

	rl.mu.Lock()
	defer rl.mu.Unlock()

	rl.cleanupLocked(now)

	b, ok := rl.buckets[key]
	if !ok {
		b = &rateBucket{
			tokens:   rl.capacity,
			lastFill: now,
			lastSeen: now,
		}
		rl.buckets[key] = b
	}

	elapsed := now.Sub(b.lastFill).Seconds()
	if elapsed > 0 {
		b.tokens = math.Min(rl.capacity, b.tokens+(elapsed*rl.refillPerSecond))
		b.lastFill = now
	}
	b.lastSeen = now

	if b.tokens < 1 {
		needed := 1 - b.tokens
		retrySeconds := needed / rl.refillPerSecond
		return false, time.Duration(math.Ceil(retrySeconds * float64(time.Second)))
	}

	b.tokens -= 1
	return true, 0
}

func (rl *RateLimiter) cleanupLocked(now time.Time) {
	// Lazy cleanup to keep map bounded.
	if now.Sub(rl.lastCleanup) < 2*time.Minute {
		return
	}
	rl.lastCleanup = now

	for k, b := range rl.buckets {
		if now.Sub(b.lastSeen) > rl.ttl {
			delete(rl.buckets, k)
		}
	}
}

func RateLimit(rl *RateLimiter) gin.HandlerFunc {
	return func(c *gin.Context) {
		key := c.ClientIP()
		if key == "" {
			key = "unknown"
		}

		allowed, retryAfter := rl.Allow(key)
		if allowed {
			c.Next()
			return
		}

		c.Header("Retry-After", strconv.Itoa(int(math.Ceil(retryAfter.Seconds()))))
		httpapi.Fail(c, http.StatusTooManyRequests, "RATE_LIMITED", "too many requests", map[string]interface{}{
			"retry_after_seconds": int(math.Ceil(retryAfter.Seconds())),
		})
		c.Abort()
	}
}
