package middleware

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"ecommerce/backend/internal/auth"

	"github.com/gin-gonic/gin"
)

type fakeAuthService struct {
	result auth.VerifyTokenResult
	err    error
	token  string
}

func (s *fakeAuthService) VerifyTokenAndUpsertUser(_ context.Context, idToken string) (auth.VerifyTokenResult, error) {
	s.token = idToken
	return s.result, s.err
}

func TestBearerToken(t *testing.T) {
	tests := []struct {
		header string
		want   string
	}{
		{"Bearer token", "token"},
		{"bearer token", "token"},
		{"  Bearer   token  ", "token"},
		{"Basic token", ""},
		{"Bearer", ""},
		{"", ""},
	}

	for _, tt := range tests {
		if got := bearerToken(tt.header); got != tt.want {
			t.Fatalf("bearerToken(%q) = %q, want %q", tt.header, got, tt.want)
		}
	}
}

func TestRequireAuth(t *testing.T) {
	gin.SetMode(gin.TestMode)

	tests := []struct {
		name          string
		header        string
		serviceResult auth.VerifyTokenResult
		serviceErr    error
		want          int
		wantNext      bool
		wantToken     string
	}{
		{
			name:   "missing token",
			want:   http.StatusUnauthorized,
			header: "",
		},
		{
			name:          "valid token",
			header:        "Bearer id-token",
			serviceResult: auth.VerifyTokenResult{User: auth.User{ID: "user-1", Role: "customer"}},
			want:          http.StatusNoContent,
			wantNext:      true,
			wantToken:     "id-token",
		},
		{
			name:       "invalid token",
			header:     "Bearer bad-token",
			serviceErr: auth.ErrInvalidToken,
			want:       http.StatusUnauthorized,
			wantToken:  "bad-token",
		},
		{
			name:       "verifier not configured",
			header:     "Bearer id-token",
			serviceErr: auth.ErrVerifierNotConfigured,
			want:       http.StatusInternalServerError,
			wantToken:  "id-token",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			service := &fakeAuthService{result: tt.serviceResult, err: tt.serviceErr}
			router := gin.New()
			called := false
			router.GET("/me", RequireAuth(service), func(c *gin.Context) {
				called = true
				user, ok := CurrentUser(c)
				if !ok || user.ID != tt.serviceResult.User.ID {
					t.Fatalf("CurrentUser = %+v, %v", user, ok)
				}
				c.Status(http.StatusNoContent)
			})

			req := httptest.NewRequest(http.MethodGet, "/me", nil)
			if tt.header != "" {
				req.Header.Set("Authorization", tt.header)
			}
			res := httptest.NewRecorder()

			router.ServeHTTP(res, req)

			if res.Code != tt.want {
				t.Fatalf("status = %d, want %d", res.Code, tt.want)
			}
			if called != tt.wantNext {
				t.Fatalf("next called = %v, want %v", called, tt.wantNext)
			}
			if service.token != tt.wantToken {
				t.Fatalf("token = %q, want %q", service.token, tt.wantToken)
			}
		})
	}
}

func TestOptionalAuth(t *testing.T) {
	gin.SetMode(gin.TestMode)

	tests := []struct {
		name       string
		header     string
		serviceErr error
		wantUser   bool
		wantStatus int
	}{
		{name: "missing token", wantStatus: http.StatusNoContent},
		{name: "valid token", header: "Bearer id-token", wantUser: true, wantStatus: http.StatusNoContent},
		{name: "invalid token stops request", header: "Bearer bad-token", serviceErr: auth.ErrInvalidToken, wantStatus: http.StatusUnauthorized},
		{name: "malformed header stops request", header: "Basic bad-token", wantStatus: http.StatusUnauthorized},
		{name: "outage stops request", header: "Bearer id-token", serviceErr: errors.New("database unavailable"), wantStatus: http.StatusInternalServerError},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			service := &fakeAuthService{
				result: auth.VerifyTokenResult{User: auth.User{ID: "user-1", Role: "customer"}},
				err:    tt.serviceErr,
			}
			router := gin.New()
			called := false
			router.GET("/cart", OptionalAuth(service), func(c *gin.Context) {
				called = true
				_, hasUser := CurrentUser(c)
				if hasUser != tt.wantUser {
					t.Fatalf("has user = %v, want %v", hasUser, tt.wantUser)
				}
				c.Status(http.StatusNoContent)
			})

			req := httptest.NewRequest(http.MethodGet, "/cart", nil)
			if tt.header != "" {
				req.Header.Set("Authorization", tt.header)
			}
			res := httptest.NewRecorder()

			router.ServeHTTP(res, req)

			if res.Code != tt.wantStatus {
				t.Fatalf("status = %d, want %d", res.Code, tt.wantStatus)
			}
			if called != (tt.wantStatus == http.StatusNoContent) {
				t.Fatalf("downstream called = %v", called)
			}
		})
	}
}

func TestRequireRole(t *testing.T) {
	gin.SetMode(gin.TestMode)

	router := gin.New()
	router.GET("/admin", func(c *gin.Context) {
		c.Set(contextUserKey, auth.User{ID: "user-1", Role: c.Query("role")})
	}, RequireRole("super_admin"), func(c *gin.Context) {
		c.Status(http.StatusNoContent)
	})

	tests := []struct {
		name string
		role string
		want int
	}{
		{"allowed", "super_admin", http.StatusNoContent},
		{"forbidden", "customer", http.StatusForbidden},
		{"missing", "", http.StatusForbidden},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, "/admin?role="+tt.role, nil)
			res := httptest.NewRecorder()

			router.ServeHTTP(res, req)

			if res.Code != tt.want {
				t.Fatalf("status = %d, want %d", res.Code, tt.want)
			}
		})
	}
}

func TestRequireRoleWithoutUser(t *testing.T) {
	gin.SetMode(gin.TestMode)

	router := gin.New()
	router.GET("/admin", RequireRole("super_admin"), func(c *gin.Context) {
		c.Status(http.StatusNoContent)
	})

	req := httptest.NewRequest(http.MethodGet, "/admin", nil)
	res := httptest.NewRecorder()

	router.ServeHTTP(res, req)

	if res.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want %d", res.Code, http.StatusUnauthorized)
	}
}
