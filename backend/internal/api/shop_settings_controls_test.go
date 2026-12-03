package api

import (
	"net/http"
	"strings"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/gin-gonic/gin"
)

func TestUPIIDSettingIsNormalisedAndValidated(t *testing.T) {
	good := map[string]string{
		"shop@okhdfc":                         "shop@okhdfc",
		"  Shop.Name-1@OkSBI  ":               "shop.name-1@oksbi",
		"9876543210@ybl":                      "9876543210@ybl",
		"a_b@paytm":                           "a_b@paytm",
		"ab@ab":                               "ab@ab",
		strings.Repeat("a", 256) + "@x" + "y": strings.Repeat("a", 256) + "@xy",
		"shop@" + strings.Repeat("b", 64):     "shop@" + strings.Repeat("b", 64),
	}
	for input, want := range good {
		patch := map[string]interface{}{"upi_id": input}
		if err := normalizeShopSettingsPatch(patch); err != nil {
			t.Errorf("upi_id %q rejected: %v", input, err)
			continue
		}
		if patch["upi_id"] != want {
			t.Errorf("upi_id %q stored as %v, want %q", input, patch["upi_id"], want)
		}
	}

	bad := []interface{}{
		"",
		"   ",
		"a@ybl",
		"@ybl",
		"shop@",
		"shop",
		"shop@y",
		"shop@ok1",
		"shop@ok.hdfc",
		"shop@@ybl",
		"shop@ybl@ybl",
		"sh op@ybl",
		"shop\n@ybl",
		"sh#op@ybl",
		"shöp@ybl",
		strings.Repeat("a", 257) + "@ybl",
		"shop@" + strings.Repeat("b", 65),
		123,
		true,
		[]interface{}{"shop@ybl"},
	}
	for _, input := range bad {
		if err := normalizeShopSettingsPatch(map[string]interface{}{"upi_id": input}); err == nil {
			t.Errorf("upi_id %#v was accepted", input)
		}
	}

	// null removes the key, as for every setting.
	removal := map[string]interface{}{"upi_id": nil}
	if err := normalizeShopSettingsPatch(removal); err != nil {
		t.Fatalf("null upi_id rejected: %v", err)
	}
	if v, present := removal["upi_id"]; !present || v != nil {
		t.Fatalf("null upi_id patch = %v, want it kept as null", removal)
	}
}

func TestShopControlTextAndBoolSettingLimits(t *testing.T) {
	tests := []struct {
		name  string
		key   string
		value interface{}
		ok    bool
	}{
		{"pause message at the limit", "orders_paused_message", strings.Repeat("界", 200), true},
		{"pause message over the limit", "orders_paused_message", strings.Repeat("界", 201), false},
		{"pause message is trimmed before counting", "orders_paused_message", "  " + strings.Repeat("x", 200) + "  ", true},
		{"pause message must be text", "orders_paused_message", 5, false},
		{"refund note at the limit", "refund_policy_note", strings.Repeat("x", 1000), true},
		{"refund note over the limit", "refund_policy_note", strings.Repeat("x", 1001), false},
		{"payee name at the limit", "upi_payee_name", strings.Repeat("x", 80), true},
		{"payee name over the limit", "upi_payee_name", strings.Repeat("x", 81), false},
		{"payee name must be text", "upi_payee_name", false, false},
		{"paused true", "orders_paused", true, true},
		{"paused false", "orders_paused", false, true},
		{"paused must be a boolean", "orders_paused", "yes", false},
		{"paused number is not a boolean", "orders_paused", float64(1), false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := normalizeShopSettingsPatch(map[string]interface{}{tt.key: tt.value})
			if (err == nil) != tt.ok {
				t.Fatalf("normalize %s = %v: err = %v, want ok=%v", tt.key, tt.value, err, tt.ok)
			}
		})
	}

	patch := map[string]interface{}{"orders_paused_message": "  Back at 5  "}
	if err := normalizeShopSettingsPatch(patch); err != nil || patch["orders_paused_message"] != "Back at 5" {
		t.Fatalf("message = %v, err = %v, want it trimmed", patch["orders_paused_message"], err)
	}
}

func TestShopControlSettingsArePublic(t *testing.T) {
	for _, key := range []string{"orders_paused", "orders_paused_message", "upi_id", "upi_payee_name"} {
		spec, known := shopSettingSpecs[key]
		if !known || !spec.public {
			t.Errorf("setting %q: known=%v public=%v, want a public setting", key, known, spec.public)
		}
	}
	got := filterPublicShopSettings(map[string]interface{}{
		"orders_paused": true, "upi_id": "shop@ybl", "legacy": "hidden",
	})
	if len(got) != 2 || got["orders_paused"] != true || got["upi_id"] != "shop@ybl" {
		t.Fatalf("public settings = %v", got)
	}
}

func TestAdminUpdateSettingsStoresNormalisedUPIID(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router, mock, closeDB := newAdminCRUDRouter(t)
	defer closeDB()

	expectAdminShopResolution(mock)
	mock.ExpectBegin()
	expectShopSettingsLock(mock, adminCRUDShopID, `{"pickup_enabled":true,"delivery_enabled":false}`)
	mock.ExpectExec("UPDATE shops").
		WithArgs("", "", "", "", jsonEqual{
			`{"pickup_enabled":true,"delivery_enabled":false,"upi_id":"shop@okhdfc","upi_payee_name":"Main Shop","orders_paused":true,"orders_paused_message":"Back at 5"}`,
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
		"settings": map[string]interface{}{
			"upi_id":                " Shop@OkHDFC ",
			"upi_payee_name":        "Main Shop",
			"orders_paused":         true,
			"orders_paused_message": "Back at 5",
		},
	})
	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body=%s", res.Code, res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestAdminUpdateSettingsRejectsBadUPIID(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router, mock, closeDB := newAdminCRUDRouter(t)
	defer closeDB()
	expectAdminShopResolution(mock)

	res := performAdminJSONRequest(router, http.MethodPut, "/api/admin/settings", map[string]interface{}{
		"settings": map[string]interface{}{"upi_id": "not a upi id"},
	})
	if res.Code != http.StatusBadRequest || !strings.Contains(res.Body.String(), "upi_id") {
		t.Fatalf("status = %d, want 400 naming upi_id; body=%s", res.Code, res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}
