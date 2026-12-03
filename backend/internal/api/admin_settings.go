package api

import (
	"context"
	"database/sql"
	"encoding/json"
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
}

func (s *Server) adminSettingsResponse(ctx context.Context, q sqlQueryer, shopID string) (gin.H, error) {
	row := q.QueryRowContext(ctx, `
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

	settings, err := s.adminSettingsResponse(c.Request.Context(), s.deps.DB, shopID)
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

	if err := normalizeShopSettingsPatch(req.Settings); err != nil {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", err.Error(), nil)
		return
	}

	// Only the platform owner may change shops.is_active (SuperUpdateShop), so
	// the payload is never allowed to reach that column from here.
	ctx := c.Request.Context()
	var settings gin.H
	txErr := s.withTx(ctx, func(tx *sql.Tx) error {
		// Settings are a patch: only the keys that were sent change. NULL keeps
		// the stored settings when the request carries none.
		var settingsAny interface{}
		if req.Settings != nil {
			merged, err := lockAndMergeShopSettings(ctx, tx, shopID, req.Settings)
			if err != nil {
				return err
			}
			settingsAny = merged
		}
		if _, err := tx.ExecContext(ctx, `
UPDATE shops
SET
  whatsapp_number = NULLIF($1, ''),
  city = NULLIF($2, ''),
  address = NULLIF($3, ''),
  pincode = NULLIF($4, ''),
  settings = COALESCE($5::jsonb, settings),
  updated_at = NOW()
WHERE id = $6
`, req.WhatsappNumber, req.City, req.Address, req.Pincode, settingsAny, shopID); err != nil {
			return httpapi.DBError("failed to update settings", err)
		}
		if err := s.audit(c, tx, shopID, "admin.settings.update", "shop", shopID, map[string]interface{}{
			"changed_fields": []string{"whatsapp_number", "city", "address", "pincode", "settings"},
		}); err != nil {
			return httpapi.DBError("failed to write audit log", err)
		}
		// Read back through the transaction so a failed read rolls the change
		// back instead of reporting an error for a change that was committed.
		var err error
		settings, err = s.adminSettingsResponse(ctx, tx, shopID)
		if err != nil {
			return httpapi.DBError("failed to load updated settings", err)
		}
		return nil
	})
	if txErr != nil {
		httpapi.Respond(c, txErr)
		return
	}

	httpapi.OK(c, settings)
}
