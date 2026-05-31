package api

import (
	"log/slog"
	"net/http"
	"regexp"
	"strings"

	"ecommerce/backend/internal/httpapi"
	"ecommerce/backend/internal/middleware"

	"github.com/gin-gonic/gin"
)

type frontendErrorPayload struct {
	Type           string `json:"type"`
	Message        string `json:"message"`
	Source         string `json:"source"`
	Path           string `json:"path"`
	Stack          string `json:"stack"`
	ComponentStack string `json:"component_stack"`
	UserAgent      string `json:"user_agent"`
}

func (s *Server) ReportFrontendError(c *gin.Context) {
	var req frontendErrorPayload
	if !bindJSON(c, &req) {
		return
	}

	req.Type = cleanTelemetryField(req.Type, 40)
	req.Message = redactTelemetryField(cleanTelemetryField(req.Message, 500))
	req.Source = redactTelemetryField(cleanTelemetryField(req.Source, 120))
	req.Path = redactTelemetryPath(cleanTelemetryField(req.Path, 300))
	req.Stack = redactTelemetryField(cleanTelemetryField(req.Stack, 2000))
	req.ComponentStack = redactTelemetryField(cleanTelemetryField(req.ComponentStack, 2000))
	req.UserAgent = cleanTelemetryField(req.UserAgent, 300)

	switch req.Type {
	case "runtime_error", "unhandled_rejection", "react_error":
	default:
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid telemetry type", nil)
		return
	}
	if req.Message == "" {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "message is required", nil)
		return
	}

	s.deps.Metrics.RecordFrontendError()
	slog.Warn("frontend_error",
		"request_id", middleware.RequestIDFromContext(c),
		"type", req.Type,
		"message", req.Message,
		"source", req.Source,
		"path", req.Path,
		"stack", req.Stack,
		"component_stack", req.ComponentStack,
		"user_agent", req.UserAgent,
	)

	httpapi.OK(c, gin.H{"recorded": true})
}

func cleanTelemetryField(value string, maxLen int) string {
	value = strings.TrimSpace(value)
	value = strings.ReplaceAll(value, "\x00", "")
	if len(value) <= maxLen {
		return value
	}
	runes := []rune(value)
	if len(runes) <= maxLen {
		return value
	}
	return string(runes[:maxLen])
}

var telemetryRedactions = []struct {
	pattern     *regexp.Regexp
	replacement string
}{
	{
		pattern:     regexp.MustCompile(`(?i)(authorization\s*[:=]\s*bearer\s+)[^\s,"']+`),
		replacement: `${1}[redacted-token]`,
	},
	{
		pattern:     regexp.MustCompile(`(?i)(x-guest-order-token\s*[:=]\s*)[^\s,"']+`),
		replacement: `${1}[redacted-token]`,
	},
	{
		pattern:     regexp.MustCompile(`(?i)(guest_token=)[^&\s]+`),
		replacement: `${1}[redacted-token]`,
	},
	{
		pattern:     regexp.MustCompile(`eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+`),
		replacement: `[redacted-token]`,
	},
	{
		pattern:     regexp.MustCompile(`(?i)((guest_)?phone|phone_number)\s*[:=]\s*["']?\+?[0-9][0-9\s().-]{7,}[0-9]`),
		replacement: `${1}=[redacted-phone]`,
	},
	{
		pattern:     regexp.MustCompile(`(?i)(address|address_line1|address_line2|shipping_address)\s*[:=]\s*["'][^"']+["']`),
		replacement: `${1}=[redacted-address]`,
	},
	{
		pattern:     regexp.MustCompile(`\+?91[\s-]?[6-9][0-9]{9}\b|\b[6-9][0-9]{9}\b`),
		replacement: `[redacted-phone]`,
	},
}

func redactTelemetryField(value string) string {
	for _, redaction := range telemetryRedactions {
		value = redaction.pattern.ReplaceAllString(value, redaction.replacement)
	}
	return value
}

func redactTelemetryPath(value string) string {
	if cut := strings.IndexAny(value, "?#"); cut >= 0 {
		value = value[:cut]
	}
	return redactTelemetryField(value)
}
