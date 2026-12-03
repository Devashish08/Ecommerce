package api

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strings"

	"ecommerce/backend/internal/httpapi"
)

// A shop setting is one key of the shops.settings JSON object. A key that is
// not listed here cannot be written; a stored key that is not listed (from an
// older version) is left as it is.
type shopSettingSpec struct {
	// public settings are returned by the public shop endpoint.
	public bool
	// normalize checks one value and returns the form that is stored.
	normalize func(key string, value interface{}) (interface{}, error)
}

var adminShopSettingTextLimits = map[string]int{
	"pickup_hours":      120,
	"store_address":     240,
	"short_description": 300,
	"logo_url":          2048,
	"banner_url":        2048,

	"orders_paused_message": 200,
	"upi_payee_name":        80,
	"refund_policy_note":    1000,
}

// A UPI address: a handle and a payment service provider, as in name@bank.
var upiIDPattern = regexp.MustCompile(`^[a-z0-9._-]{2,256}@[a-z]{2,64}$`)

var shopSettingSpecs = map[string]shopSettingSpec{
	"delivery_enabled":     {public: true, normalize: normalizeBoolSetting},
	"pickup_enabled":       {public: true, normalize: normalizeBoolSetting},
	"delivery_charge":      {public: true, normalize: normalizePaiseSetting},
	"free_delivery_above":  {public: true, normalize: normalizePaiseSetting},
	"pickup_hours":         {public: true, normalize: normalizeTextSetting},
	"store_address":        {public: true, normalize: normalizeTextSetting},
	"short_description":    {public: true, normalize: normalizeTextSetting},
	"logo_url":             {public: true, normalize: normalizeImageURLSetting},
	"banner_url":           {public: true, normalize: normalizeImageURLSetting},
	"serviceable_pincodes": {public: true, normalize: normalizePincodesSetting},

	// The shop stops taking new orders; carts and browsing stay open.
	"orders_paused":         {public: true, normalize: normalizeBoolSetting},
	"orders_paused_message": {public: true, normalize: normalizeTextSetting},
	// The shop's own UPI address, shown to the customer who pays by UPI. The
	// service never calls a payment provider; the shop marks the order paid.
	"upi_id":         {public: true, normalize: normalizeUPIIDSetting},
	"upi_payee_name": {public: true, normalize: normalizeTextSetting},
	// The shop's own words on returns, refunds and cancellation, shown on its
	// refund policy page above the general text.
	"refund_policy_note": {public: true, normalize: normalizeTextSetting},
}

func normalizeBoolSetting(key string, value interface{}) (interface{}, error) {
	if _, ok := value.(bool); !ok {
		return nil, fmt.Errorf("%s must be a boolean", key)
	}
	return value, nil
}

func normalizePaiseSetting(key string, value interface{}) (interface{}, error) {
	number, ok := value.(float64)
	if !ok || number < 0 || number != float64(int(number)) {
		return nil, fmt.Errorf("%s must be a non-negative integer paise amount", key)
	}
	return int(number), nil
}

func normalizeTextSetting(key string, value interface{}) (interface{}, error) {
	text, ok := value.(string)
	if !ok {
		return nil, fmt.Errorf("%s must be a string", key)
	}
	text = strings.TrimSpace(text)
	if limit, limited := adminShopSettingTextLimits[key]; limited && len([]rune(text)) > limit {
		return nil, fmt.Errorf("%s is too long", key)
	}
	return text, nil
}

func normalizeUPIIDSetting(key string, value interface{}) (interface{}, error) {
	text, ok := value.(string)
	if !ok {
		return nil, fmt.Errorf("%s must be a string", key)
	}
	text = strings.ToLower(strings.TrimSpace(text))
	if !upiIDPattern.MatchString(text) {
		return nil, fmt.Errorf("%s must be a UPI address such as name@bank", key)
	}
	return text, nil
}

func normalizeImageURLSetting(key string, value interface{}) (interface{}, error) {
	text, err := normalizeTextSetting(key, value)
	if err != nil {
		return nil, err
	}
	normalized, err := normalizeAdminImageURL(text.(string))
	if err != nil {
		return nil, fmt.Errorf("%s: %w", key, err)
	}
	return normalized, nil
}

func normalizePincodesSetting(key string, value interface{}) (interface{}, error) {
	values, ok := value.([]interface{})
	if !ok {
		return nil, fmt.Errorf("%s must be an array", key)
	}
	seen := map[string]struct{}{}
	normalized := make([]string, 0, len(values))
	for _, raw := range values {
		text, ok := raw.(string)
		if !ok {
			return nil, fmt.Errorf("%s must contain strings", key)
		}
		pincode, ok := normalizeIndianPincode6(text)
		if !ok {
			return nil, fmt.Errorf("%s must contain 6 digit pincodes", key)
		}
		if _, duplicate := seen[pincode]; duplicate {
			continue
		}
		seen[pincode] = struct{}{}
		normalized = append(normalized, pincode)
	}
	return normalized, nil
}

// normalizeShopSettingsPatch checks every key of a settings patch on its own
// and rewrites its value to the stored form. A null value stays null: it asks
// for the key to be removed.
func normalizeShopSettingsPatch(patch map[string]interface{}) error {
	for key, value := range patch {
		spec, known := shopSettingSpecs[key]
		if !known {
			return fmt.Errorf("unknown setting: %s", key)
		}
		if value == nil {
			continue
		}
		normalized, err := spec.normalize(key, value)
		if err != nil {
			return err
		}
		patch[key] = normalized
	}
	return nil
}

// mergeShopSettings returns the stored settings with the patch applied: a key
// in the patch is set, a null key is removed, every other key is kept.
func mergeShopSettings(current, patch map[string]interface{}) map[string]interface{} {
	merged := make(map[string]interface{}, len(current)+len(patch))
	for key, value := range current {
		merged[key] = value
	}
	for key, value := range patch {
		if value == nil {
			delete(merged, key)
			continue
		}
		merged[key] = value
	}
	return merged
}

// validateShopSettings checks the rules that span several keys. It runs on the
// merged settings, because a patch can be valid alone and wrong together with
// what is stored.
func validateShopSettings(settings map[string]interface{}) error {
	deliveryEnabled, hasDeliveryEnabled := settings["delivery_enabled"].(bool)
	pickupEnabled, hasPickupEnabled := settings["pickup_enabled"].(bool)
	if hasDeliveryEnabled && hasPickupEnabled && !deliveryEnabled && !pickupEnabled {
		return errors.New("at least one of delivery or pickup must be enabled")
	}
	if deliveryEnabled && countSettingListItems(settings["serviceable_pincodes"]) == 0 {
		return errors.New("serviceable_pincodes must contain at least one pincode when delivery is enabled")
	}
	return nil
}

// A list is []string when it comes from a patch and []interface{} when it
// comes from the stored JSON.
func countSettingListItems(value interface{}) int {
	switch list := value.(type) {
	case []string:
		return len(list)
	case []interface{}:
		return len(list)
	default:
		return 0
	}
}

// normalizeAdminShopSettings checks a complete settings object, as a new shop
// gets one, and returns the object to store.
func normalizeAdminShopSettings(settings map[string]interface{}) (map[string]interface{}, error) {
	if err := normalizeShopSettingsPatch(settings); err != nil {
		return nil, err
	}
	complete := mergeShopSettings(nil, settings)
	if err := validateShopSettings(complete); err != nil {
		return nil, err
	}
	return complete, nil
}

// lockAndMergeShopSettings locks the shop row and returns the stored settings
// with the patch applied, as the JSON text to store. The patch must already
// have passed normalizeShopSettingsPatch. The error is ready for
// httpapi.Respond.
func lockAndMergeShopSettings(ctx context.Context, tx *sql.Tx, shopID string, patch map[string]interface{}) (string, error) {
	var storedText string
	err := tx.QueryRowContext(ctx, `SELECT COALESCE(settings::text, '{}') FROM shops WHERE id = $1 FOR UPDATE`, shopID).Scan(&storedText)
	if errors.Is(err, sql.ErrNoRows) {
		return "", httpapi.NewError(http.StatusNotFound, "SHOP_NOT_FOUND", "shop not found", nil)
	}
	if err != nil {
		return "", httpapi.DBError("failed to load shop settings", err)
	}
	stored := map[string]interface{}{}
	if err := json.Unmarshal([]byte(storedText), &stored); err != nil {
		return "", httpapi.DBError("stored shop settings are not a JSON object", err)
	}
	merged := mergeShopSettings(stored, patch)
	if err := validateShopSettings(merged); err != nil {
		return "", httpapi.NewError(http.StatusBadRequest, "VALIDATION_ERROR", err.Error(), nil)
	}
	mergedJSON, err := json.Marshal(merged)
	if err != nil {
		return "", httpapi.DBError("failed to encode shop settings", err)
	}
	return string(mergedJSON), nil
}

// readShopSettingsForOrderTx returns the stored settings of the shop from inside
// an order transaction. The share lock on the shop row makes the read wait for a
// settings change that is still open, so once the shop has paused orders, no
// order that starts afterwards is placed. Orders do not wait for each other. The
// error is ready for httpapi.Respond.
func readShopSettingsForOrderTx(ctx context.Context, tx *sql.Tx, shopID string) (map[string]interface{}, error) {
	var storedText string
	err := tx.QueryRowContext(ctx, `SELECT COALESCE(settings::text, '{}') FROM shops WHERE id = $1 FOR SHARE`, shopID).Scan(&storedText)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, httpapi.NewError(http.StatusNotFound, "SHOP_NOT_FOUND", "shop not found", nil)
	}
	if err != nil {
		return nil, httpapi.DBError("failed to load shop settings", err)
	}
	settings := map[string]interface{}{}
	if err := json.Unmarshal([]byte(storedText), &settings); err != nil {
		return nil, httpapi.DBError("stored shop settings are not a JSON object", err)
	}
	return settings, nil
}

func filterPublicShopSettings(settings map[string]interface{}) map[string]interface{} {
	out := make(map[string]interface{})
	for key, value := range settings {
		if spec, known := shopSettingSpecs[key]; known && spec.public {
			out[key] = value
		}
	}
	return out
}
