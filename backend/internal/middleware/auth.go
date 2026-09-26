package middleware

import (
	"context"
	"errors"
	"net/http"
	"strings"

	"ecommerce/backend/internal/auth"
	"ecommerce/backend/internal/httpapi"

	"github.com/gin-gonic/gin"
)

const contextUserKey = "auth.user"

type AuthService interface {
	VerifyTokenAndUpsertUser(ctx context.Context, idToken string) (auth.VerifyTokenResult, error)
}

func RequireAuth(authService AuthService) gin.HandlerFunc {
	return func(c *gin.Context) {
		idToken := bearerToken(c.GetHeader("Authorization"))
		if idToken == "" {
			httpapi.Fail(c, http.StatusUnauthorized, "UNAUTHORIZED", "missing Authorization bearer token", nil)
			c.Abort()
			return
		}

		result, err := authService.VerifyTokenAndUpsertUser(c.Request.Context(), idToken)
		if err != nil {
			AuthFailure(c, err)
			return
		}

		c.Set(contextUserKey, result.User)
		c.Next()
	}
}

func OptionalAuth(authService AuthService) gin.HandlerFunc {
	return func(c *gin.Context) {
		idToken := bearerToken(c.GetHeader("Authorization"))
		if idToken == "" {
			if strings.TrimSpace(c.GetHeader("Authorization")) != "" {
				AuthFailure(c, auth.ErrInvalidToken)
				return
			}
			c.Next()
			return
		}

		result, err := authService.VerifyTokenAndUpsertUser(c.Request.Context(), idToken)
		if err != nil {
			AuthFailure(c, err)
			return
		}
		c.Set(contextUserKey, result.User)
		c.Next()
	}
}

// AuthFailure preserves the difference between invalid credentials and outages.
func AuthFailure(c *gin.Context, err error) {
	switch {
	case errors.Is(err, auth.ErrInvalidToken):
		httpapi.Fail(c, http.StatusUnauthorized, "UNAUTHORIZED", "invalid token", nil)
	case errors.Is(err, auth.ErrVerifierNotConfigured):
		httpapi.Fail(c, http.StatusInternalServerError, "AUTH_NOT_CONFIGURED", "auth not configured", map[string]any{"error": err.Error()})
	default:
		httpapi.Fail(c, http.StatusInternalServerError, "AUTH_UNAVAILABLE", "authentication unavailable", map[string]any{"error": err.Error()})
	}
	c.Abort()
}

func CurrentUser(c *gin.Context) (auth.User, bool) {
	v, ok := c.Get(contextUserKey)
	if !ok {
		return auth.User{}, false
	}
	u, ok := v.(auth.User)
	return u, ok
}

func RequireRole(allowed ...string) gin.HandlerFunc {
	allowedSet := make(map[string]struct{}, len(allowed))
	for _, r := range allowed {
		allowedSet[r] = struct{}{}
	}

	return func(c *gin.Context) {
		user, ok := CurrentUser(c)
		if !ok {
			httpapi.Fail(c, http.StatusUnauthorized, "UNAUTHORIZED", "not authenticated", nil)
			c.Abort()
			return
		}

		if _, ok := allowedSet[user.Role]; !ok {
			httpapi.Fail(c, http.StatusForbidden, "FORBIDDEN", "insufficient permissions", map[string]interface{}{
				"role": user.Role,
			})
			c.Abort()
			return
		}

		c.Next()
	}
}

func bearerToken(authorizationHeader string) string {
	authorizationHeader = strings.TrimSpace(authorizationHeader)
	if authorizationHeader == "" {
		return ""
	}

	parts := strings.SplitN(authorizationHeader, " ", 2)
	if len(parts) != 2 {
		return ""
	}
	if strings.ToLower(strings.TrimSpace(parts[0])) != "bearer" {
		return ""
	}
	return strings.TrimSpace(parts[1])
}
