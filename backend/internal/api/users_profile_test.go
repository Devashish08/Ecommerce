package api

import (
	"encoding/json/v2"
	"net/http"
	"strings"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/gin-gonic/gin"
)

func TestUpdateMeContactEmail(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, tt := range []struct {
		name        string
		body        map[string]any
		setEmail    bool
		email       string
		storedEmail string
	}{
		{"save", map[string]any{"name": "Customer", "email": " contact@example.com "}, true, "contact@example.com", "contact@example.com"},
		{"clear", map[string]any{"name": "Customer", "email": ""}, true, "", ""},
		{"omit", map[string]any{"name": "Customer"}, false, "", "existing@example.com"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			router, mock, closeDB := newAdminCRUDRouter(t)
			t.Cleanup(closeDB)
			mock.ExpectQuery("UPDATE users").
				WithArgs(true, "Customer", false, "", tt.setEmail, tt.email, adminCRUDUserID).
				WillReturnRows(sqlmock.NewRows([]string{"id", "firebase_uid", "phone", "email", "name", "role", "preferred_language", "created_at", "updated_at"}).
					AddRow(adminCRUDUserID, "firebase-1", "9876543210", tt.storedEmail, "Customer", "shop_admin", "en", "", ""))
			res := performAdminJSONRequest(router, http.MethodPut, "/api/users/me", tt.body)
			if res.Code != http.StatusOK {
				t.Fatalf("status=%d body=%s", res.Code, res.Body.String())
			}
			var body struct {
				Data struct {
					User middlewareUser `json:"user"`
				} `json:"data"`
			}
			if err := json.Unmarshal(res.Body.Bytes(), &body); err != nil {
				t.Fatal(err)
			}
			if body.Data.User.Email != tt.storedEmail || body.Data.User.Role != "shop_admin" || body.Data.User.ID != adminCRUDUserID {
				t.Fatalf("user=%+v", body.Data.User)
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatal(err)
			}
		})
	}
}

func TestUpdateMeRejectsInvalidEmail(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, email := range []string{"invalid", "Customer <contact@example.com>", "a@example.com, b@example.com", "a\n@example.com", strings.Repeat("a", 255) + "@example.com"} {
		t.Run(email, func(t *testing.T) {
			router, mock, closeDB := newAdminCRUDRouter(t)
			t.Cleanup(closeDB)
			res := performAdminJSONRequest(router, http.MethodPut, "/api/users/me", map[string]any{"name": "Customer", "email": email})
			if res.Code != http.StatusBadRequest || !strings.Contains(res.Body.String(), "VALIDATION_ERROR") {
				t.Fatalf("status=%d body=%s", res.Code, res.Body.String())
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatal(err)
			}
		})
	}
}
