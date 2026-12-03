package api

import (
	"database/sql/driver"
	"encoding/json"
	"net/http"
	"reflect"
	"sort"
	"strings"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/gin-gonic/gin"
)

func TestShopSettingsPatchRejectsUnknownKey(t *testing.T) {
	err := normalizeShopSettingsPatch(map[string]interface{}{"pickup_enabled": true, "theme_colour": "red"})
	if err == nil || !strings.Contains(err.Error(), "theme_colour") {
		t.Fatalf("err = %v, want an error that names the unknown key", err)
	}
}

func TestMergeShopSettingsChangesOnlySentKeys(t *testing.T) {
	current := map[string]interface{}{
		"pickup_enabled":  true,
		"pickup_hours":    "10 AM - 8 PM",
		"delivery_charge": float64(4000),
		"legacy_key":      "kept",
	}
	patch := map[string]interface{}{"pickup_hours": nil, "store_address": "Main Road"}

	got := mergeShopSettings(current, patch)
	want := map[string]interface{}{
		"pickup_enabled":  true,
		"delivery_charge": float64(4000),
		"legacy_key":      "kept",
		"store_address":   "Main Road",
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("merged = %v, want %v", got, want)
	}
	if _, stillThere := current["pickup_hours"]; !stillThere {
		t.Fatal("merge must not change the stored map it was given")
	}
}

func TestValidateShopSettingsChecksTheMergedResult(t *testing.T) {
	stored := map[string]interface{}{
		"pickup_enabled":       false,
		"delivery_enabled":     true,
		"serviceable_pincodes": []interface{}{"411001"},
	}
	if err := validateShopSettings(stored); err != nil {
		t.Fatalf("stored settings rejected: %v", err)
	}
	// Each patch is valid alone and wrong only together with what is stored.
	for name, patch := range map[string]map[string]interface{}{
		"delivery off leaves no fulfilment": {"delivery_enabled": false},
		"areas removed under delivery":      {"serviceable_pincodes": nil},
	} {
		if err := normalizeShopSettingsPatch(patch); err != nil {
			t.Fatalf("%s: patch rejected alone: %v", name, err)
		}
		if err := validateShopSettings(mergeShopSettings(stored, patch)); err == nil {
			t.Errorf("%s: merged settings were accepted", name)
		}
	}
}

func TestPublicShopSettingsKeys(t *testing.T) {
	var public []string
	for key, spec := range shopSettingSpecs {
		if spec.public {
			public = append(public, key)
		}
	}
	sort.Strings(public)
	want := []string{
		"banner_url", "delivery_charge", "delivery_enabled", "free_delivery_above", "logo_url",
		"orders_paused", "orders_paused_message",
		"pickup_enabled", "pickup_hours", "refund_policy_note", "serviceable_pincodes", "short_description", "store_address",
		"upi_id", "upi_payee_name",
	}
	if !reflect.DeepEqual(public, want) {
		t.Fatalf("public settings = %v, want %v", public, want)
	}
}

func TestAdminUpdateSettingsMergesIntoStoredSettings(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router, mock, closeDB := newAdminCRUDRouter(t)
	defer closeDB()

	expectAdminShopResolution(mock)
	mock.ExpectBegin()
	mock.ExpectQuery("SELECT COALESCE\\(settings::text").
		WithArgs(adminCRUDShopID).
		WillReturnRows(sqlmock.NewRows([]string{"settings"}).
			AddRow(`{"pickup_enabled":true,"delivery_enabled":false,"pickup_hours":"10 AM - 8 PM","upi_note":"legacy"}`))
	mock.ExpectExec("UPDATE shops").
		WithArgs("919876543210", "Pune", "Main Road", "411001", jsonEqual{
			`{"pickup_enabled":true,"delivery_enabled":false,"store_address":"Main Road, Pune","upi_note":"legacy"}`,
		}, adminCRUDShopID).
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
		"settings": map[string]interface{}{
			"store_address": "Main Road, Pune",
			"pickup_hours":  nil,
		},
	})

	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusOK, res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestAdminUpdateSettingsRejectsPatchThatBreaksStoredSettings(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router, mock, closeDB := newAdminCRUDRouter(t)
	defer closeDB()

	expectAdminShopResolution(mock)
	mock.ExpectBegin()
	mock.ExpectQuery("SELECT COALESCE\\(settings::text").
		WithArgs(adminCRUDShopID).
		WillReturnRows(sqlmock.NewRows([]string{"settings"}).
			AddRow(`{"pickup_enabled":false,"delivery_enabled":true,"serviceable_pincodes":["411001"]}`))
	mock.ExpectRollback()

	res := performAdminJSONRequest(router, http.MethodPut, "/api/admin/settings", map[string]interface{}{
		"settings": map[string]interface{}{"delivery_enabled": false},
	})

	if res.Code != http.StatusBadRequest || !strings.Contains(res.Body.String(), "VALIDATION_ERROR") {
		t.Fatalf("status = %d, want 400 VALIDATION_ERROR; body=%s", res.Code, res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestAdminUpdateSettingsRejectsUnknownSetting(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router, mock, closeDB := newAdminCRUDRouter(t)
	defer closeDB()
	expectAdminShopResolution(mock)

	res := performAdminJSONRequest(router, http.MethodPut, "/api/admin/settings", map[string]interface{}{
		"settings": map[string]interface{}{"pickup_enabled": true, "is_featured": true},
	})

	if res.Code != http.StatusBadRequest || !strings.Contains(res.Body.String(), "is_featured") {
		t.Fatalf("status = %d, want 400 naming the key; body=%s", res.Code, res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

// expectShopSettingsLock is the read of the stored settings that a settings
// patch merges into.
func expectShopSettingsLock(mock sqlmock.Sqlmock, shopID, stored string) {
	mock.ExpectQuery("SELECT COALESCE\\(settings::text").
		WithArgs(shopID).
		WillReturnRows(sqlmock.NewRows([]string{"settings"}).AddRow(stored))
}

// jsonEqual matches a query argument that holds the same JSON document,
// whatever the key order.
type jsonEqual struct{ want string }

func (j jsonEqual) Match(v driver.Value) bool {
	text, ok := v.(string)
	if !ok {
		return false
	}
	var got, want interface{}
	if json.Unmarshal([]byte(text), &got) != nil || json.Unmarshal([]byte(j.want), &want) != nil {
		return false
	}
	return reflect.DeepEqual(got, want)
}
