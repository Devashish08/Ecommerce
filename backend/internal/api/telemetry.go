package api

import (
	"log/slog"
	"net/http"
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
	req.Message = cleanTelemetryField(redactTelemetryField(req.Message), 500)
	req.Source = cleanTelemetryField(redactTelemetryField(req.Source), 120)
	req.Path = cleanTelemetryField(redactTelemetryPath(req.Path), 300)
	req.Stack = cleanTelemetryField(redactTelemetryField(req.Stack), 2000)
	req.ComponentStack = cleanTelemetryField(redactTelemetryField(req.ComponentStack), 2000)
	req.UserAgent = cleanTelemetryField(redactTelemetryField(req.UserAgent), 300)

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

func redactTelemetryField(value string) string {
	return httpapi.RedactSensitive(value)
}

func redactTelemetryPath(value string) string {
	if cut := strings.IndexAny(value, "?#"); cut >= 0 {
		value = value[:cut]
	}
	return redactTelemetryField(value)
}
