package api

import (
	"net/http"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
)

func TestFulfillmentRejectsUnconfiguredModesAndDeliveryZones(t *testing.T) {
	for _, tt := range []struct{ name, settings, method string }{
		{"missing delivery flag", `{}`, "delivery"},
		{"missing pickup flag", `{}`, "pickup"},
		{"malformed delivery flag", `{"delivery_enabled":"true"}`, "delivery"},
		{"missing zones", `{"delivery_enabled":true}`, "delivery"},
		{"empty zones", `{"delivery_enabled":true,"serviceable_pincodes":[]}`, "delivery"},
		{"malformed zones", `{"delivery_enabled":true,"serviceable_pincodes":"560001"}`, "delivery"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			err := NewServer(RouterDeps{}).validateShopFulfillment(
				shopRow{SettingsJSON: []byte(tt.settings)}, tt.method, map[string]any{"pincode": "560001"})
			if err == nil {
				t.Fatal("unconfigured fulfillment was accepted")
			}
		})
	}
}

func TestFulfillmentSettingsRequireDeliveryAreas(t *testing.T) {
	for _, settings := range []map[string]any{
		{"delivery_enabled": true},
		{"delivery_enabled": true, "serviceable_pincodes": []any{}},
		{"delivery_enabled": true, "serviceable_pincodes": nil},
	} {
		if _, err := normalizeAdminShopSettings(settings); err == nil {
			t.Errorf("enabled delivery with no areas was accepted: %v", settings)
		}
	}
}

func TestFulfillmentNewShopStoresExplicitDefaults(t *testing.T) {
	router, mock, cleanup := newSuperAdminRouter(t)
	t.Cleanup(cleanup)
	mock.ExpectBegin()
	mock.ExpectQuery("INSERT INTO shops").
		WithArgs("Test Shop", "test-shop", "", "", "", "", `{"delivery_enabled":false,"pickup_enabled":true}`, true).
		WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow(superAdminShopID))
	expectAuditInsert(mock)
	mock.ExpectCommit()
	res := performSuperAdminJSONRequest(router, http.MethodPost, "/api/super-admin/shops",
		map[string]any{"name": "Test Shop", "slug": "test-shop"})
	if res.Code != http.StatusOK {
		t.Fatalf("status=%d body=%s", res.Code, res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatal(err)
	}
}
