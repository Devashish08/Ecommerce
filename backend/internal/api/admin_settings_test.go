package api

import (
	"errors"
	"net/http"
	"strings"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
)

func TestAdminUpdateSettingsIgnoresIsActive(t *testing.T) {
	router, mock, closeDB := newAdminCRUDRouter(t)
	t.Cleanup(closeDB)

	expectAdminShopResolution(mock)
	mock.ExpectBegin()
	expectShopSettingsLock(mock, adminCRUDShopID, `{}`)
	// Six arguments (four columns, settings JSON, shop id): an is_active value
	// from the payload must not be sent to the database.
	mock.ExpectExec("UPDATE shops").
		WithArgs("919876543210", "Pune", "Main Road", "411001", sqlmock.AnyArg(), adminCRUDShopID).
		WillReturnResult(sqlmock.NewResult(0, 1))
	expectAuditInsert(mock)
	mock.ExpectQuery("FROM shops").
		WithArgs(adminCRUDShopID).
		WillReturnRows(sqlmock.NewRows([]string{
			"id", "name", "slug", "city", "address", "pincode", "whatsapp_number", "settings", "is_active",
		}).AddRow(adminCRUDShopID, "Main Shop", "main-shop", "Pune", "Main Road", "411001", "919876543210", `{}`, true))
	mock.ExpectCommit()

	res := performAdminJSONRequest(router, http.MethodPut, "/api/admin/settings", map[string]interface{}{
		"whatsapp_number": "9876543210",
		"city":            "Pune",
		"address":         "Main Road",
		"pincode":         "411001",
		"settings":        map[string]interface{}{"pickup_enabled": true},
		"is_active":       true,
	})

	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusOK, res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestAdminUpdateSettingsRollsBackWhenReloadFails(t *testing.T) {
	router, mock, closeDB := newAdminCRUDRouter(t)
	t.Cleanup(closeDB)

	expectAdminShopResolution(mock)
	mock.ExpectBegin()
	expectShopSettingsLock(mock, adminCRUDShopID, `{}`)
	mock.ExpectExec("UPDATE shops").
		WillReturnResult(sqlmock.NewResult(0, 1))
	expectAuditInsert(mock)
	mock.ExpectQuery("FROM shops").
		WithArgs(adminCRUDShopID).
		WillReturnError(errors.New("connection reset"))
	mock.ExpectRollback()

	res := performAdminJSONRequest(router, http.MethodPut, "/api/admin/settings", map[string]interface{}{
		"city":     "Pune",
		"settings": map[string]interface{}{"pickup_enabled": true},
	})

	if res.Code != http.StatusInternalServerError {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusInternalServerError, res.Body.String())
	}
	if !strings.Contains(res.Body.String(), "failed to load updated settings") {
		t.Fatalf("expected reload failure message: %s", res.Body.String())
	}
	// A Commit before the reload would not match the expected order, so unmet
	// expectations here mean the change was committed although the client got an error.
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("settings change was not rolled back with the failed reload: %v", err)
	}
}
