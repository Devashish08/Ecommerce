package middleware

import (
	"crypto/rand"
	"encoding/hex"
	"math"
	"net/http"
	"regexp"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
)

const (
	contextRequestIDKey = "request_id"
	requestIDHeader     = "X-Request-Id"
)

type OperationalMetrics struct {
	mu sync.RWMutex

	startedAt time.Time

	totalRequests       int64
	errorRequests       int64
	serverErrorRequests int64

	orderCreationSuccesses   int64
	orderCreationFailures    int64
	checkoutValidationErrors int64
	adminOrderUpdateFailures int64
	uploadFailures           int64
	frontendErrorReports     int64
}

type OperationalMetricsSnapshot struct {
	StartedAtUTC             string  `json:"started_at_utc"`
	TotalRequests            int64   `json:"total_requests"`
	ErrorRequests            int64   `json:"error_requests"`
	ServerErrorRequests      int64   `json:"server_error_requests"`
	ErrorRatePercent         float64 `json:"error_rate_percent"`
	AvailabilityPercent      float64 `json:"availability_percent"`
	OrderCreationSuccesses   int64   `json:"order_creation_successes"`
	OrderCreationFailures    int64   `json:"order_creation_failures"`
	CheckoutValidationErrors int64   `json:"checkout_validation_errors"`
	AdminOrderUpdateFailures int64   `json:"admin_order_update_failures"`
	UploadFailures           int64   `json:"upload_failures"`
	FrontendErrorReports     int64   `json:"frontend_error_reports"`
}

func NewOperationalMetrics() *OperationalMetrics {
	return &OperationalMetrics{startedAt: time.Now().UTC()}
}

func (m *OperationalMetrics) Snapshot() OperationalMetricsSnapshot {
	if m == nil {
		return OperationalMetricsSnapshot{
			StartedAtUTC:        time.Now().UTC().Format(time.RFC3339),
			AvailabilityPercent: 100,
		}
	}

	m.mu.RLock()
	defer m.mu.RUnlock()

	errorRate := percent(m.errorRequests, m.totalRequests)
	availability := 100 - percent(m.serverErrorRequests, m.totalRequests)
	if availability < 0 {
		availability = 0
	}

	return OperationalMetricsSnapshot{
		StartedAtUTC:             m.startedAt.Format(time.RFC3339),
		TotalRequests:            m.totalRequests,
		ErrorRequests:            m.errorRequests,
		ServerErrorRequests:      m.serverErrorRequests,
		ErrorRatePercent:         errorRate,
		AvailabilityPercent:      availability,
		OrderCreationSuccesses:   m.orderCreationSuccesses,
		OrderCreationFailures:    m.orderCreationFailures,
		CheckoutValidationErrors: m.checkoutValidationErrors,
		AdminOrderUpdateFailures: m.adminOrderUpdateFailures,
		UploadFailures:           m.uploadFailures,
		FrontendErrorReports:     m.frontendErrorReports,
	}
}

func (m *OperationalMetrics) RecordFrontendError() {
	if m == nil {
		return
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	m.frontendErrorReports++
}

func (m *OperationalMetrics) record(fullPath, method string, status int) {
	if m == nil {
		return
	}

	m.mu.Lock()
	defer m.mu.Unlock()

	m.totalRequests++
	if status >= http.StatusBadRequest {
		m.errorRequests++
	}
	if status >= http.StatusInternalServerError {
		m.serverErrorRequests++
	}

	switch {
	case method == http.MethodPost && fullPath == "/api/shops/:slug/orders":
		if status < http.StatusBadRequest {
			m.orderCreationSuccesses++
		} else {
			m.orderCreationFailures++
			if status == http.StatusBadRequest {
				m.checkoutValidationErrors++
			}
		}
	case method == http.MethodPut && (fullPath == "/api/admin/orders/:id/status" || fullPath == "/api/admin/orders/:id/payment"):
		if status >= http.StatusBadRequest {
			m.adminOrderUpdateFailures++
		}
	case method == http.MethodPost && fullPath == "/api/admin/upload-image":
		if status >= http.StatusBadRequest {
			m.uploadFailures++
		}
	}
}

func RecordOperationalMetrics(metrics *OperationalMetrics) gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Next()
		metrics.record(c.FullPath(), c.Request.Method, c.Writer.Status())
	}
}

var safeRequestID = regexp.MustCompile(`^[A-Za-z0-9-]{1,64}$`)

func RequestID() gin.HandlerFunc {
	return func(c *gin.Context) {
		requestID := c.GetHeader(requestIDHeader)
		if !safeRequestID.MatchString(requestID) {
			requestID = randomRequestID()
		}

		c.Set(contextRequestIDKey, requestID)
		c.Writer.Header().Set(requestIDHeader, requestID)
		c.Next()
	}
}

func RequestIDFromContext(c *gin.Context) string {
	v, ok := c.Get(contextRequestIDKey)
	if !ok {
		return ""
	}
	s, _ := v.(string)
	return s
}

func percent(part, total int64) float64 {
	if total <= 0 {
		return 0
	}
	v := (float64(part) / float64(total)) * 100
	return math.Round(v*100) / 100
}

func randomRequestID() string {
	var b [16]byte
	if _, err := rand.Read(b[:]); err != nil {
		return hex.EncodeToString([]byte(time.Now().UTC().Format(time.RFC3339Nano)))
	}
	return hex.EncodeToString(b[:])
}
