package middleware

import (
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestLimitJSONBodyRejectsLargeJSON(t *testing.T) {
	gin.SetMode(gin.TestMode)

	router := gin.New()
	router.POST("/json", LimitJSONBody(8), func(c *gin.Context) {
		c.Status(http.StatusNoContent)
	})

	req := httptest.NewRequest(http.MethodPost, "/json", strings.NewReader(`{"too":"large"}`))
	req.Header.Set("Content-Type", "application/json")
	res := httptest.NewRecorder()

	router.ServeHTTP(res, req)

	if res.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("status = %d, want %d", res.Code, http.StatusRequestEntityTooLarge)
	}
}

func TestLimitJSONBodyRejectsLargeNonJSON(t *testing.T) {
	gin.SetMode(gin.TestMode)

	router := gin.New()
	router.POST("/upload", LimitJSONBody(8), func(c *gin.Context) {
		c.Status(http.StatusNoContent)
	})

	req := httptest.NewRequest(http.MethodPost, "/upload", strings.NewReader(strings.Repeat("x", 32)))
	req.Header.Set("Content-Type", "multipart/form-data; boundary=test")
	res := httptest.NewRecorder()

	router.ServeHTTP(res, req)

	if res.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("status = %d, want %d", res.Code, http.StatusRequestEntityTooLarge)
	}
}

func TestBodyLimitCannotBeBypassedByContentTypeOrChunking(t *testing.T) {
	for _, contentType := range []string{"", "text/plain", "application/problem+json", "application/json", "multipart/form-data; boundary=test"} {
		for _, length := range []int64{-1, 32} {
			t.Run(contentType+fmt.Sprint(length), func(t *testing.T) {
				router := gin.New()
				router.POST("/body", LimitJSONBody(8), func(c *gin.Context) {
					_, err := io.ReadAll(c.Request.Body)
					if _, ok := errors.AsType[*http.MaxBytesError](err); ok {
						c.Status(413)
						return
					}
					if err != nil {
						t.Fatal(err)
					}
					c.Status(204)
				})
				req := httptest.NewRequest("POST", "/body", strings.NewReader(strings.Repeat("x", 32)))
				req.ContentLength = length
				req.Header.Set("Content-Type", contentType)
				res := httptest.NewRecorder()
				router.ServeHTTP(res, req)
				if res.Code != 413 {
					t.Fatalf("status %d, want 413", res.Code)
				}
			})
		}
	}
}
