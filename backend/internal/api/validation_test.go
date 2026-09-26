package api

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestNormalizeIndianMobile10(t *testing.T) {
	tests := []struct {
		input string
		want  string
		ok    bool
	}{
		{"9876543210", "9876543210", true},
		{"6123456789", "6123456789", true},
		{"+91 98765 43210", "9876543210", true},
		{"91-98765-43210", "9876543210", true},
		{"09876543210", "9876543210", true},
		{" 98765-43210 ", "9876543210", true},
		{"", "", false},
		{"12345", "", false},
		{"1234567890", "", false},
		{"5123456789", "", false},
		{"00919876543210", "", false},
		{"0009876543210", "", false},
		{"+9876543210", "", false},
		{"+1 9876543210", "", false},
		{"98765abc43210", "", false},
		{"(98765)43210", "", false},
		{"98765432101", "", false},
		{"９８７６５４３２１０", "", false},
		{"\u00859876543210\u0085", "9876543210", true},
		{"\ufeff9876543210", "", false},
	}

	for _, tt := range tests {
		got, ok := normalizeIndianMobile10(tt.input)
		if ok != tt.ok || got != tt.want {
			t.Fatalf("normalizeIndianMobile10(%q) = %q, %v; want %q, %v", tt.input, got, ok, tt.want, tt.ok)
		}
	}
}

func TestBindJSONInvalidJSON(t *testing.T) {
	gin.SetMode(gin.TestMode)

	router := gin.New()
	router.POST("/json", func(c *gin.Context) {
		var req struct {
			Name string `json:"name"`
		}
		if !bindJSON(c, &req) {
			return
		}
		c.Status(http.StatusNoContent)
	})

	req := httptest.NewRequest(http.MethodPost, "/json", strings.NewReader(`{"name"`))
	req.Header.Set("Content-Type", "application/json")
	res := httptest.NewRecorder()

	router.ServeHTTP(res, req)

	if res.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d", res.Code, http.StatusBadRequest)
	}
	var body struct {
		Success bool `json:"success"`
		Error   struct {
			Code string `json:"code"`
		} `json:"error"`
	}
	if err := json.Unmarshal(res.Body.Bytes(), &body); err != nil {
		t.Fatalf("json.Unmarshal: %v", err)
	}
	if body.Success || body.Error.Code != "VALIDATION_ERROR" {
		t.Fatalf("body = %+v", body)
	}
}

func TestNormalizeIndianPincode6(t *testing.T) {
	tests := []struct {
		input string
		want  string
		ok    bool
	}{
		{"560001", "560001", true},
		{"560 001", "560001", true},
		{" 560001 ", "560001", true},
		{"110001", "110001", true},
		{"", "", false},
		{"56001", "", false},
		{"5600012", "", false},
		{"012345", "", false},
		{"560abc001", "", false},
		{"560-001", "", false},
		{"\u0085560001\u0085", "560001", true},
		{"\ufeff560001", "", false},
	}

	for _, tt := range tests {
		got, ok := normalizeIndianPincode6(tt.input)
		if ok != tt.ok || got != tt.want {
			t.Fatalf("normalizeIndianPincode6(%q) = %q, %v; want %q, %v", tt.input, got, ok, tt.want, tt.ok)
		}
	}
}

func TestRequireUUIDParam(t *testing.T) {
	gin.SetMode(gin.TestMode)

	router := gin.New()
	router.GET("/items/:id", func(c *gin.Context) {
		id, ok := requireUUIDParam(c, "id")
		if !ok {
			return
		}
		c.String(http.StatusOK, id)
	})

	tests := []struct {
		name string
		id   string
		want int
	}{
		{"valid", "00000000-0000-0000-0000-000000000001", http.StatusOK},
		{"invalid", "not-a-uuid", http.StatusBadRequest},
		{"blank", "%20", http.StatusBadRequest},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, "/items/"+tt.id, nil)
			res := httptest.NewRecorder()

			router.ServeHTTP(res, req)

			if res.Code != tt.want {
				t.Fatalf("status = %d, want %d", res.Code, tt.want)
			}
		})
	}
}
