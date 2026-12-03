package api

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"ecommerce/backend/internal/httpapi"
	"ecommerce/backend/internal/middleware"

	"github.com/gin-gonic/gin"
)

type adminSettingsPayload struct {
	WhatsappNumber string                 `json:"whatsapp_number"`
	Settings       map[string]interface{} `json:"settings"`
	City           string                 `json:"city"`
	Address        string                 `json:"address"`
	Pincode        string                 `json:"pincode"`
	IsActive       *bool                  `json:"is_active"`
}

var adminShopSettingTextLimits = map[string]int{
	"pickup_hours":      120,
	"store_address":     240,
	"short_description": 300,
	"logo_url":          2048,
	"banner_url":        2048,
}

func normalizeAdminShopSettings(settings map[string]interface{}) error {
	if settings == nil {
		return nil
	}

	for _, key := range []string{"delivery_enabled", "pickup_enabled"} {
		if v, ok := settings[key]; ok {
			if _, valid := v.(bool); !valid {
				return fmt.Errorf("%s must be a boolean", key)
			}
		}
	}

	deliveryEnabled, hasDeliveryEnabled := settings["delivery_enabled"].(bool)
	pickupEnabled, hasPickupEnabled := settings["pickup_enabled"].(bool)
	if hasDeliveryEnabled && hasPickupEnabled && !deliveryEnabled && !pickupEnabled {
		return errors.New("at least one of delivery or pickup must be enabled")
	}

	for _, key := range []string{"delivery_charge", "free_delivery_above"} {
		v, ok := settings[key]
		if !ok || v == nil {
			continue
		}
		number, valid := v.(float64)
		if !valid || number < 0 || number != float64(int(number)) {
			return fmt.Errorf("%s must be a non-negative integer paise amount", key)
		}
		settings[key] = int(number)
	}

	for _, key := range []string{"pickup_hours", "store_address", "logo_url", "banner_url", "short_description"} {
		if v, ok := settings[key]; ok {
			text, valid := v.(string)
			if !valid {
				return fmt.Errorf("%s must be a string", key)
			}
			text = strings.TrimSpace(text)
			if limit, ok := adminShopSettingTextLimits[key]; ok && len([]rune(text)) > limit {
				return fmt.Errorf("%s is too long", key)
			}
			settings[key] = text
		}
	}
	for _, key := range []string{"logo_url", "banner_url"} {
		if v, ok := settings[key]; ok {
			text, _ := v.(string)
			normalized, err := normalizeAdminImageURL(text)
			if err != nil {
				return fmt.Errorf("%s: %w", key, err)
			}
			settings[key] = normalized
		}
	}

	if v, ok := settings["serviceable_pincodes"]; ok && v != nil {
		values, valid := v.([]interface{})
		if !valid {
			return errors.New("serviceable_pincodes must be an array")
		}
		seen := map[string]struct{}{}
		normalized := make([]string, 0, len(values))
		for _, raw := range values {
			text, valid := raw.(string)
			if !valid {
				return errors.New("serviceable_pincodes must contain strings")
			}
			pincode, ok := normalizeIndianPincode6(text)
			if !ok {
				return errors.New("serviceable_pincodes must contain 6 digit pincodes")
			}
			if _, duplicate := seen[pincode]; duplicate {
				continue
			}
			seen[pincode] = struct{}{}
			normalized = append(normalized, pincode)
		}
		settings["serviceable_pincodes"] = normalized
	}
	if deliveryEnabled {
		areas, _ := settings["serviceable_pincodes"].([]string)
		if len(areas) == 0 {
			return errors.New("serviceable_pincodes must contain at least one pincode when delivery is enabled")
		}
	}

	return nil
}

func (s *Server) adminSettingsResponse(ctx context.Context, shopID string) (gin.H, error) {
	row := s.deps.DB.QueryRowContext(ctx, `
SELECT id::text, name, slug, COALESCE(city, ''), COALESCE(address, ''), COALESCE(pincode, ''), COALESCE(whatsapp_number, ''),
       COALESCE(settings::text, ''), is_active
FROM shops
WHERE id = $1
LIMIT 1
`, shopID)

	var (
		id, name, slug, city, address, pincode, whatsapp, settingsText string
		isActive                                                       bool
	)
	if err := row.Scan(&id, &name, &slug, &city, &address, &pincode, &whatsapp, &settingsText, &isActive); err != nil {
		return nil, err
	}

	settings := map[string]interface{}{}
	if settingsText != "" {
		_ = json.Unmarshal([]byte(settingsText), &settings)
	}

	return gin.H{
		"id":              id,
		"name":            name,
		"slug":            slug,
		"city":            city,
		"address":         address,
		"pincode":         pincode,
		"whatsapp_number": whatsapp,
		"settings":        settings,
		"is_active":       isActive,
	}, nil
}

func (s *Server) AdminGetSettings(c *gin.Context) {
	shopID, ok := middleware.ShopID(c)
	if !ok {
		httpapi.Fail(c, http.StatusForbidden, "FORBIDDEN", "shop context missing", nil)
		return
	}

	settings, err := s.adminSettingsResponse(c.Request.Context(), shopID)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load settings", map[string]interface{}{"error": err.Error()})
		return
	}

	httpapi.OK(c, settings)
}

func (s *Server) AdminUpdateSettings(c *gin.Context) {
	shopID, ok := middleware.ShopID(c)
	if !ok {
		httpapi.Fail(c, http.StatusForbidden, "FORBIDDEN", "shop context missing", nil)
		return
	}

	var req adminSettingsPayload
	if !bindJSON(c, &req) {
		return
	}
	req.WhatsappNumber = strings.TrimSpace(req.WhatsappNumber)
	req.City = strings.TrimSpace(req.City)
	req.Address = strings.TrimSpace(req.Address)
	req.Pincode = strings.TrimSpace(req.Pincode)

	if req.WhatsappNumber != "" {
		mobile, ok := normalizeIndianMobile10(req.WhatsappNumber)
		if !ok {
			httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "whatsapp_number must be a valid Indian mobile number", nil)
			return
		}
		req.WhatsappNumber = "91" + mobile
	}

	if req.Pincode != "" {
		pincode, ok := normalizeIndianPincode6(req.Pincode)
		if !ok {
			httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "pincode must be a 6 digit pincode", nil)
			return
		}
		req.Pincode = pincode
	}

	if err := normalizeAdminShopSettings(req.Settings); err != nil {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", err.Error(), nil)
		return
	}

	var settingsAny interface{} = nil
	if req.Settings != nil {
		settingsJSON, _ := json.Marshal(req.Settings)
		settingsAny = string(settingsJSON)
	}

	isActive := sql.NullBool{}
	if req.IsActive != nil {
		isActive = sql.NullBool{Bool: *req.IsActive, Valid: true}
	}

	_, err := s.deps.DB.ExecContext(c.Request.Context(), `
UPDATE shops
SET
  whatsapp_number = NULLIF($1, ''),
  city = NULLIF($2, ''),
  address = NULLIF($3, ''),
  pincode = NULLIF($4, ''),
  settings = COALESCE($5::jsonb, settings),
  is_active = COALESCE($6, is_active),
  updated_at = NOW()
WHERE id = $7
`, req.WhatsappNumber, req.City, req.Address, req.Pincode, settingsAny, nullBoolToAny(isActive), shopID)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to update settings", map[string]interface{}{"error": err.Error()})
		return
	}

	settings, err := s.adminSettingsResponse(c.Request.Context(), shopID)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load updated settings", map[string]interface{}{"error": err.Error()})
		return
	}
	changed := []string{"whatsapp_number", "city", "address", "pincode", "settings"}
	if req.IsActive != nil {
		changed = append(changed, "is_active")
	}
	if err := s.audit(c, shopID, "admin.settings.update", "shop", shopID, map[string]interface{}{
		"changed_fields": changed,
	}); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to write audit log", map[string]interface{}{"error": err.Error()})
		return
	}

	httpapi.OK(c, settings)
}

func nullBoolToAny(nb sql.NullBool) interface{} {
	if !nb.Valid {
		return nil
	}
	return nb.Bool
}
