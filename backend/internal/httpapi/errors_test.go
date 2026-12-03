package httpapi

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

func respondTo(t *testing.T, err error) (*httptest.ResponseRecorder, Response) {
	t.Helper()
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.GET("/x", func(c *gin.Context) { Respond(c, err) })
	res := httptest.NewRecorder()
	router.ServeHTTP(res, httptest.NewRequest(http.MethodGet, "/x", nil))
	var body Response
	if jsonErr := json.Unmarshal(res.Body.Bytes(), &body); jsonErr != nil {
		t.Fatalf("json.Unmarshal: %v", jsonErr)
	}
	if body.Error == nil {
		t.Fatal("expected error response")
	}
	return res, body
}

func TestErrorStringAndConstructors(t *testing.T) {
	e := NewError(http.StatusConflict, "PRODUCT_SLUG_EXISTS", "slug taken", nil)
	if got, want := e.Error(), "PRODUCT_SLUG_EXISTS: slug taken"; got != want {
		t.Fatalf("Error() = %q, want %q", got, want)
	}
	if e.Status != http.StatusConflict || e.Code != "PRODUCT_SLUG_EXISTS" || e.Message != "slug taken" || e.Details != nil {
		t.Fatalf("unexpected fields: %+v", e)
	}

	d := DBError("failed to commit", errors.New("boom"))
	if d.Status != http.StatusInternalServerError || d.Code != "DB_ERROR" || d.Message != "failed to commit" {
		t.Fatalf("unexpected DBError: %+v", d)
	}
	if d.Details["error"] != "boom" {
		t.Fatalf("details = %+v, want error cause", d.Details)
	}
}

func TestRespondWritesTypedError(t *testing.T) {
	res, body := respondTo(t, NewError(http.StatusNotFound, "PRODUCT_NOT_FOUND", "product not found", nil))
	if res.Code != http.StatusNotFound || body.Error.Code != "PRODUCT_NOT_FOUND" || body.Error.Message != "product not found" {
		t.Fatalf("status=%d body=%s", res.Code, res.Body.String())
	}

	// A typed error wrapped by another error is still found.
	res, body = respondTo(t, fmt.Errorf("wrapped: %w", DBError("failed to commit", errors.New("boom"))))
	if res.Code != http.StatusInternalServerError || body.Error.Code != "DB_ERROR" || body.Error.Message != "failed to commit" {
		t.Fatalf("status=%d body=%s", res.Code, res.Body.String())
	}
	if body.Error.Details["error"] != "boom" {
		t.Fatalf("details = %+v, want cause", body.Error.Details)
	}
}

func TestRespondWrapsPlainErrorAsServerError(t *testing.T) {
	res, body := respondTo(t, errors.New("plain failure"))
	if res.Code != http.StatusInternalServerError || body.Error.Code != "SERVER_ERROR" || body.Error.Message != "internal error" {
		t.Fatalf("status=%d body=%s", res.Code, res.Body.String())
	}
	if body.Error.Details["error"] != "plain failure" {
		t.Fatalf("details = %+v, want cause", body.Error.Details)
	}
}

func TestRespondDropsDetailsWhenDisabled(t *testing.T) {
	previous := ExposeErrorDetails
	ExposeErrorDetails = false
	t.Cleanup(func() { ExposeErrorDetails = previous })

	for name, err := range map[string]error{
		"typed": DBError("failed", errors.New("secret cause")),
		"plain": errors.New("secret cause"),
	} {
		t.Run(name, func(t *testing.T) {
			_, body := respondTo(t, err)
			if body.Error.Details != nil {
				t.Fatalf("details = %+v, want nil", body.Error.Details)
			}
		})
	}
}
