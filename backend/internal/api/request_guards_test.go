package api

import (
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"ecommerce/backend/internal/auth"
	"ecommerce/backend/internal/config"
	"ecommerce/backend/internal/middleware"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/gin-gonic/gin"
)

func TestRouterUploadKeepsOwnBodyLimit(t *testing.T) {
	previous := uploadImageToProvider
	called := false
	uploadImageToProvider = func(_, _, _, _, _ string, file multipart.File, _ string) (string, string, error) {
		called = true
		data, err := io.ReadAll(file)
		if err != nil || len(data) <= int(middleware.DefaultMaxJSONBodyBytes) {
			t.Fatalf("upload truncated: bytes=%d err=%v", len(data), err)
		}
		return "https://res.cloudinary.com/demo/image/upload/pixel.png", "test/asset-1", nil
	}
	t.Cleanup(func() { uploadImageToProvider = previous })
	router, mock, closeDB := newUploadTestRouter(t)
	defer closeDB()
	expectUploadShopAdmin(mock)
	mock.ExpectExec("INSERT INTO image_assets").WillReturnResult(sqlmock.NewResult(0, 1))
	content := append(append([]byte{}, tinyPNG...), make([]byte, middleware.DefaultMaxJSONBodyBytes)...)
	body, contentType := multipartUploadBody(t, "image", "pixel.png", content)
	req := httptest.NewRequest("POST", "/api/admin/upload-image", body)
	req.Header.Set("Content-Type", contentType)
	req.Header.Set("Authorization", "Bearer test-token")
	res := httptest.NewRecorder()
	router.ServeHTTP(res, req)
	if res.Code != 200 || !called {
		t.Fatalf("upload status %d; provider called %v", res.Code, called)
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatal(err)
	}
}

func TestRouterRateLimitIgnoresSpoofedForwardingHeaders(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router, err := NewRouter(RouterDeps{Config: config.Config{CORSAllowOrigins: []string{"*"}}})
	if err != nil {
		t.Fatal(err)
	}
	for i := range 11 {
		req := httptest.NewRequest(http.MethodPost, "/api/auth/verify-token", nil)
		req.RemoteAddr = "192.0.2.1:12345"
		req.Header.Set("X-Forwarded-For", fmt.Sprintf("203.0.113.%d", i+1))
		req.Header.Set("X-Real-IP", fmt.Sprintf("203.0.113.%d", i+1))
		res := httptest.NewRecorder()
		router.ServeHTTP(res, req)
		want := http.StatusUnauthorized
		if i == 10 {
			want = http.StatusTooManyRequests
		}
		if res.Code != want {
			t.Fatalf("request %d: status %d, want %d", i+1, res.Code, want)
		}
	}
}

func TestRouterTrustsOnlyConfiguredProxy(t *testing.T) {
	gin.SetMode(gin.TestMode)
	t.Setenv("DATABASE_URL", "postgres://localhost/test")
	t.Setenv("ENV", "test")
	t.Setenv("CORS_ALLOW_ORIGINS", "*")
	t.Setenv("TRUSTED_PROXIES", "192.0.2.0/24")
	for _, platform := range []string{"", "CF-Connecting-IP", "X-Real-IP"} {
		t.Run(platform, func(t *testing.T) {
			t.Setenv("TRUSTED_PLATFORM", platform)
			cfg, err := config.Load()
			if err != nil {
				t.Fatal(err)
			}
			router, err := NewRouter(RouterDeps{Config: cfg})
			if err != nil {
				t.Fatal(err)
			}
			router.GET("/client-ip", func(c *gin.Context) { c.String(200, c.ClientIP()) })
			for _, peer := range []string{"192.0.2.5", "198.51.100.5"} {
				req := httptest.NewRequest("GET", "/client-ip", nil)
				req.RemoteAddr = peer + ":12345"
				req.Header.Set("X-Forwarded-For", "203.0.113.9")
				req.Header.Set("CF-Connecting-IP", "203.0.113.9")
				req.Header.Set("X-Real-IP", "203.0.113.9")
				res := httptest.NewRecorder()
				router.ServeHTTP(res, req)
				want := peer
				if peer == "192.0.2.5" {
					want = "203.0.113.9"
				}
				if res.Body.String() != want {
					t.Fatalf("peer %s: client IP %q, want %q", peer, res.Body.String(), want)
				}
			}
		})
	}
}

func TestRouterAuthFailuresDoNotBecomeGuestRequests(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, tt := range []struct {
		name    string
		service middleware.AuthService
		want    int
	}{
		{"invalid token", auth.NewService(nil, auth.NewDevVerifier()), http.StatusUnauthorized},
		{"database unavailable", fakeRouterAuthService{err: errors.New("database unavailable")}, http.StatusInternalServerError},
		{"verifier missing", auth.NewService(nil, nil), http.StatusInternalServerError},
	} {
		for _, route := range []struct{ method, path string }{
			{"POST", "/api/auth/verify-token"}, {"GET", "/api/users/me"},
			{"GET", "/api/shops/main/cart"},
		} {
			t.Run(tt.name+route.path, func(t *testing.T) {
				db, _, err := sqlmock.New()
				if err != nil {
					t.Fatal(err)
				}
				defer db.Close()
				router, err := NewRouter(RouterDeps{Config: config.Config{CORSAllowOrigins: []string{"*"}}, DB: db, AuthService: tt.service})
				if err != nil {
					t.Fatal(err)
				}
				req := httptest.NewRequest(route.method, route.path, nil)
				req.Header.Set("Authorization", "Bearer invalid")
				res := httptest.NewRecorder()
				router.ServeHTTP(res, req)
				if res.Code != tt.want {
					t.Fatalf("status %d, want %d", res.Code, tt.want)
				}
			})
		}
	}
}

func TestRouterRejectsWrongRoleOnEveryAdminRoute(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, role := range []string{"customer", "shop_admin"} {
		db, mock, err := sqlmock.New()
		if err != nil {
			t.Fatal(err)
		}
		defer db.Close()
		router, err := NewRouter(RouterDeps{
			Config: config.Config{CORSAllowOrigins: []string{"*"}}, DB: db,
			AuthService: fakeRouterAuthService{result: auth.VerifyTokenResult{User: auth.User{ID: "user-1", Role: role}}},
		})
		if err != nil {
			t.Fatal(err)
		}
		for _, route := range router.Routes() {
			if !strings.HasPrefix(route.Path, "/api/super-admin/") && !(role == "customer" && strings.HasPrefix(route.Path, "/api/admin/")) {
				continue
			}
			t.Run(role+route.Method+route.Path, func(t *testing.T) {
				path := strings.ReplaceAll(route.Path, ":id", "00000000-0000-0000-0000-000000000001")
				req := httptest.NewRequest(route.Method, path, nil)
				req.Header.Set("Authorization", "Bearer id-token")
				res := httptest.NewRecorder()
				router.ServeHTTP(res, req)
				if res.Code != http.StatusForbidden {
					t.Fatalf("status %d, want 403", res.Code)
				}
			})
		}
		if err := mock.ExpectationsWereMet(); err != nil {
			t.Fatal(err)
		}
	}
}
