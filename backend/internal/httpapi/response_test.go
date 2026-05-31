package httpapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestFailHidesDetailsWhenDisabled(t *testing.T) {
	gin.SetMode(gin.TestMode)
	previous := ExposeErrorDetails
	ExposeErrorDetails = false
	t.Cleanup(func() {
		ExposeErrorDetails = previous
	})

	router := gin.New()
	router.GET("/fail", func(c *gin.Context) {
		Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed", map[string]interface{}{
			"error": "database details",
		})
	})

	req := httptest.NewRequest(http.MethodGet, "/fail", nil)
	res := httptest.NewRecorder()
	router.ServeHTTP(res, req)

	var body Response
	if err := json.Unmarshal(res.Body.Bytes(), &body); err != nil {
		t.Fatalf("json.Unmarshal: %v", err)
	}
	if body.Error == nil {
		t.Fatal("expected error response")
	}
	if body.Error.Details != nil {
		t.Fatalf("details = %+v, want nil", body.Error.Details)
	}
}
