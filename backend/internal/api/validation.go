package api

import (
	"net/http"
	"strings"

	"ecommerce/backend/internal/httpapi"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

func digitsOnly(s string) string {
	var b strings.Builder
	b.Grow(len(s))
	for _, r := range s {
		if r >= '0' && r <= '9' {
			b.WriteRune(r)
		}
	}
	return b.String()
}

func normalizeIndianMobile10(s string) (string, bool) {
	d := strings.NewReplacer(" ", "", "-", "").Replace(strings.TrimSpace(s))
	switch {
	case len(d) == 13 && strings.HasPrefix(d, "+91"):
		d = d[3:]
	case len(d) == 12 && strings.HasPrefix(d, "91"):
		d = d[2:]
	case len(d) == 11 && strings.HasPrefix(d, "0"):
		d = d[1:]
	}
	if len(d) != 10 || d[0] < '6' || d[0] > '9' || digitsOnly(d) != d {
		return "", false
	}
	return d, true
}

func normalizeIndianPincode6(s string) (string, bool) {
	d := strings.ReplaceAll(strings.TrimSpace(s), " ", "")
	if len(d) != 6 || d[0] == '0' || digitsOnly(d) != d {
		return "", false
	}
	return d, true
}

func requireUUIDParam(c *gin.Context, name string) (string, bool) {
	id := strings.TrimSpace(c.Param(name))
	if _, err := uuid.Parse(id); err != nil {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", name+" must be a valid UUID", nil)
		return "", false
	}
	return id, true
}

func bindJSON(c *gin.Context, dst interface{}) bool {
	if err := c.ShouldBindJSON(dst); err != nil {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid json", map[string]interface{}{"error": err.Error()})
		return false
	}
	return true
}
