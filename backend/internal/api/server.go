package api

import (
	"context"
	"net/http"
	"time"

	"ecommerce/backend/internal/auth"
	"ecommerce/backend/internal/httpapi"

	"github.com/gin-gonic/gin"
)

type Server struct {
	deps RouterDeps
}

func NewServer(deps RouterDeps) *Server {
	return &Server{deps: deps}
}

func (s *Server) Health(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c.Request.Context(), 2*time.Second)
	defer cancel()

	if err := s.deps.DB.PingContext(ctx); err != nil {
		httpapi.Fail(c, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "database unavailable", map[string]interface{}{
			"error": err.Error(),
		})
		return
	}

	httpapi.OK(c, gin.H{"status": "ok"})
}

func (s *Server) VerifyToken(c *gin.Context) {
	idToken := bearerToken(c.GetHeader("Authorization"))
	if idToken == "" {
		httpapi.Fail(c, http.StatusUnauthorized, "UNAUTHORIZED", "missing Authorization bearer token", nil)
		return
	}

	result, err := s.deps.AuthService.VerifyTokenAndUpsertUser(c.Request.Context(), idToken)
	if err != nil {
		status := http.StatusUnauthorized
		code := "UNAUTHORIZED"
		message := "invalid token"
		if err == auth.ErrVerifierNotConfigured {
			status = http.StatusInternalServerError
			code = "AUTH_NOT_CONFIGURED"
			message = "auth not configured"
		}

		httpapi.Fail(c, status, code, message, map[string]interface{}{
			"error": err.Error(),
		})
		return
	}

	httpapi.OK(c, result)
}
