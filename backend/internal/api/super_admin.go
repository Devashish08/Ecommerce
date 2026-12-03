package api

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"ecommerce/backend/internal/httpapi"

	"github.com/gin-gonic/gin"
)

type superShopPayload struct {
	Name           string                 `json:"name"`
	Slug           string                 `json:"slug"`
	City           string                 `json:"city"`
	Address        string                 `json:"address"`
	Pincode        string                 `json:"pincode"`
	WhatsappNumber string                 `json:"whatsapp_number"`
	Settings       map[string]interface{} `json:"settings"`
	IsActive       *bool                  `json:"is_active"`
}

func (s *Server) SuperListShops(c *gin.Context) {
	rows, err := s.deps.DB.QueryContext(c.Request.Context(), `
SELECT id::text, name, slug, COALESCE(city, ''), COALESCE(address, ''), COALESCE(pincode, ''), COALESCE(whatsapp_number, ''),
       COALESCE(settings::text, ''), is_active, created_at::text, updated_at::text
FROM shops
ORDER BY created_at DESC
`)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to list shops", map[string]interface{}{"error": err.Error()})
		return
	}
	defer rows.Close()

	type shop struct {
		ID             string                 `json:"id"`
		Name           string                 `json:"name"`
		Slug           string                 `json:"slug"`
		City           string                 `json:"city,omitempty"`
		Address        string                 `json:"address,omitempty"`
		Pincode        string                 `json:"pincode,omitempty"`
		WhatsappNumber string                 `json:"whatsapp_number,omitempty"`
		Settings       map[string]interface{} `json:"settings"`
		IsActive       bool                   `json:"is_active"`
		CreatedAt      string                 `json:"created_at"`
		UpdatedAt      string                 `json:"updated_at"`
	}

	out := make([]shop, 0)
	for rows.Next() {
		var s shop
		var settingsText string
		if err := rows.Scan(&s.ID, &s.Name, &s.Slug, &s.City, &s.Address, &s.Pincode, &s.WhatsappNumber, &settingsText, &s.IsActive, &s.CreatedAt, &s.UpdatedAt); err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to scan shop", map[string]interface{}{"error": err.Error()})
			return
		}
		s.Settings = map[string]interface{}{}
		if settingsText != "" {
			_ = json.Unmarshal([]byte(settingsText), &s.Settings)
		}
		out = append(out, s)
	}
	if err := rows.Err(); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to list shops", map[string]interface{}{"error": err.Error()})
		return
	}

	httpapi.OK(c, gin.H{"shops": out})
}

func (s *Server) SuperCreateShop(c *gin.Context) {
	var req superShopPayload
	if !bindJSON(c, &req) {
		return
	}
	req.Name = strings.TrimSpace(req.Name)
	req.Slug = strings.TrimSpace(req.Slug)
	req.City = strings.TrimSpace(req.City)
	req.Address = strings.TrimSpace(req.Address)
	req.Pincode = strings.TrimSpace(req.Pincode)
	req.WhatsappNumber = strings.TrimSpace(req.WhatsappNumber)

	if req.Name == "" || req.Slug == "" {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "name and slug are required", nil)
		return
	}
	if !isValidSlug(req.Slug) {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid slug", nil)
		return
	}
	if isReservedShopSlug(req.Slug) {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "slug is reserved", map[string]interface{}{"slug": req.Slug})
		return
	}

	isActive := true
	if req.IsActive != nil {
		isActive = *req.IsActive
	}

	if req.Settings == nil {
		req.Settings = map[string]interface{}{}
	}
	if _, configured := req.Settings["pickup_enabled"]; !configured {
		req.Settings["pickup_enabled"] = true
	}
	if _, configured := req.Settings["delivery_enabled"]; !configured {
		req.Settings["delivery_enabled"] = false
	}
	settings, err := normalizeAdminShopSettings(req.Settings)
	if err != nil {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", err.Error(), nil)
		return
	}
	settingsJSON, _ := json.Marshal(settings)

	ctx := c.Request.Context()
	var id string
	txErr := s.withTx(ctx, func(tx *sql.Tx) error {
		row := tx.QueryRowContext(ctx, `
INSERT INTO shops (name, slug, city, address, pincode, whatsapp_number, settings, is_active)
VALUES ($1, $2, NULLIF($3, ''), NULLIF($4, ''), NULLIF($5, ''), NULLIF($6, ''), $7::jsonb, $8)
RETURNING id::text
`, req.Name, req.Slug, req.City, req.Address, req.Pincode, req.WhatsappNumber, string(settingsJSON), isActive)
		if err := row.Scan(&id); err != nil {
			return httpapi.DBError("failed to create shop", err)
		}
		if err := s.audit(c, tx, "", "super.shop.create", "shop", id, map[string]interface{}{
			"slug":      req.Slug,
			"is_active": isActive,
		}); err != nil {
			return httpapi.DBError("failed to write audit log", err)
		}
		return nil
	})
	if txErr != nil {
		httpapi.Respond(c, txErr)
		return
	}

	httpapi.OK(c, gin.H{"id": id})
}

func (s *Server) SuperUpdateShop(c *gin.Context) {
	shopID, ok := requireUUIDParam(c, "id")
	if !ok {
		return
	}
	if shopID == "" {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "shop id is required", nil)
		return
	}

	var req superShopPayload
	if !bindJSON(c, &req) {
		return
	}
	req.Name = strings.TrimSpace(req.Name)
	req.Slug = strings.TrimSpace(req.Slug)
	req.City = strings.TrimSpace(req.City)
	req.Address = strings.TrimSpace(req.Address)
	req.Pincode = strings.TrimSpace(req.Pincode)
	req.WhatsappNumber = strings.TrimSpace(req.WhatsappNumber)

	if req.Name == "" || req.Slug == "" {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "name and slug are required", nil)
		return
	}
	if !isValidSlug(req.Slug) {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid slug", nil)
		return
	}
	if isReservedShopSlug(req.Slug) {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "slug is reserved", map[string]interface{}{"slug": req.Slug})
		return
	}

	if err := normalizeShopSettingsPatch(req.Settings); err != nil {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", err.Error(), nil)
		return
	}

	var isActiveAny interface{} = nil
	if req.IsActive != nil {
		isActiveAny = *req.IsActive
	}

	ctx := c.Request.Context()
	txErr := s.withTx(ctx, func(tx *sql.Tx) error {
		// Settings are a patch: only the keys that were sent change.
		var settingsAny interface{}
		if req.Settings != nil {
			merged, err := lockAndMergeShopSettings(ctx, tx, shopID, req.Settings)
			if err != nil {
				return err
			}
			settingsAny = merged
		}
		res, err := tx.ExecContext(ctx, `
UPDATE shops
SET
  name = $1,
  slug = $2,
  city = NULLIF($3, ''),
  address = NULLIF($4, ''),
  pincode = NULLIF($5, ''),
  whatsapp_number = NULLIF($6, ''),
  settings = COALESCE($7::jsonb, settings),
  is_active = COALESCE($8, is_active),
  updated_at = NOW()
WHERE id = $9
`, req.Name, req.Slug, req.City, req.Address, req.Pincode, req.WhatsappNumber, settingsAny, isActiveAny, shopID)
		if err != nil {
			return httpapi.DBError("failed to update shop", err)
		}
		affected, _ := res.RowsAffected()
		if affected == 0 {
			return httpapi.NewError(http.StatusNotFound, "SHOP_NOT_FOUND", "shop not found", nil)
		}
		if err := s.audit(c, tx, shopID, "super.shop.update", "shop", shopID, map[string]interface{}{
			"slug": req.Slug,
		}); err != nil {
			return httpapi.DBError("failed to write audit log", err)
		}
		return nil
	})
	if txErr != nil {
		httpapi.Respond(c, txErr)
		return
	}

	httpapi.OK(c, gin.H{"id": shopID})
}

func (s *Server) SuperListUsers(c *gin.Context) {
	rows, err := s.deps.DB.QueryContext(c.Request.Context(), `
SELECT id::text, firebase_uid, COALESCE(phone, ''), COALESCE(email, ''), COALESCE(name, ''), role, preferred_language,
       created_at::text, updated_at::text
FROM users
ORDER BY created_at DESC
LIMIT 1000
`)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to list users", map[string]interface{}{"error": err.Error()})
		return
	}
	defer rows.Close()

	type user struct {
		ID                string `json:"id"`
		FirebaseUID       string `json:"firebase_uid"`
		Phone             string `json:"phone,omitempty"`
		Email             string `json:"email,omitempty"`
		Name              string `json:"name,omitempty"`
		Role              string `json:"role"`
		PreferredLanguage string `json:"preferred_language"`
		CreatedAt         string `json:"created_at"`
		UpdatedAt         string `json:"updated_at"`
	}

	out := make([]user, 0)
	for rows.Next() {
		var u user
		if err := rows.Scan(&u.ID, &u.FirebaseUID, &u.Phone, &u.Email, &u.Name, &u.Role, &u.PreferredLanguage, &u.CreatedAt, &u.UpdatedAt); err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to scan user", map[string]interface{}{"error": err.Error()})
			return
		}
		out = append(out, u)
	}
	if err := rows.Err(); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to list users", map[string]interface{}{"error": err.Error()})
		return
	}

	httpapi.OK(c, gin.H{"users": out})
}

type superShopUserPayload struct {
	ShopID string `json:"shop_id"`
	UserID string `json:"user_id"`
	Action string `json:"action"` // assign | remove
}

func (s *Server) SuperUpsertShopUser(c *gin.Context) {
	var req superShopUserPayload
	if !bindJSON(c, &req) {
		return
	}
	req.ShopID = strings.TrimSpace(req.ShopID)
	req.UserID = strings.TrimSpace(req.UserID)
	req.Action = strings.ToLower(strings.TrimSpace(req.Action))
	if req.ShopID == "" || req.UserID == "" || (req.Action != "assign" && req.Action != "remove") {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "shop_id, user_id and action are required", nil)
		return
	}
	if !isUUID(req.ShopID) || !isUUID(req.UserID) {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "shop_id and user_id must be valid UUIDs", nil)
		return
	}

	ctx := c.Request.Context()
	tx, err := s.deps.DB.BeginTx(ctx, &sql.TxOptions{})
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to start transaction", map[string]interface{}{"error": err.Error()})
		return
	}
	defer func() { _ = tx.Rollback() }()

	var shopExists bool
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM shops WHERE id = $1)`, req.ShopID).Scan(&shopExists); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to validate shop", map[string]interface{}{"error": err.Error()})
		return
	}
	if !shopExists {
		httpapi.Fail(c, http.StatusNotFound, "SHOP_NOT_FOUND", "shop not found", nil)
		return
	}

	var userExists bool
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM users WHERE id = $1)`, req.UserID).Scan(&userExists); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to validate user", map[string]interface{}{"error": err.Error()})
		return
	}
	if !userExists {
		httpapi.Fail(c, http.StatusNotFound, "USER_NOT_FOUND", "user not found", nil)
		return
	}

	switch req.Action {
	case "assign":
		var existingShopID string
		row := tx.QueryRowContext(ctx, `
SELECT shop_id::text
FROM shop_users
WHERE user_id = $1 AND shop_id <> $2
LIMIT 1
`, req.UserID, req.ShopID)
		if err := row.Scan(&existingShopID); err != nil && !errors.Is(err, sql.ErrNoRows) {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to check existing shop assignment", map[string]interface{}{"error": err.Error()})
			return
		}
		if existingShopID != "" {
			httpapi.Fail(c, http.StatusConflict, "SHOP_ADMIN_ALREADY_ASSIGNED", "shop admin is already assigned to another shop", nil)
			return
		}

		if _, err := tx.ExecContext(ctx, `
INSERT INTO shop_users (shop_id, user_id, role_in_shop)
VALUES ($1, $2, 'shop_admin')
ON CONFLICT (shop_id, user_id) DO NOTHING
`, req.ShopID, req.UserID); err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to assign admin to shop", map[string]interface{}{"error": err.Error()})
			return
		}

		if _, err := tx.ExecContext(ctx, `
UPDATE users
SET role = 'shop_admin', updated_at = NOW()
WHERE id = $1 AND role != 'super_admin'
`, req.UserID); err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to update user role", map[string]interface{}{"error": err.Error()})
			return
		}

	case "remove":
		res, err := tx.ExecContext(ctx, `DELETE FROM shop_users WHERE shop_id = $1 AND user_id = $2`, req.ShopID, req.UserID)
		if err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to remove admin from shop", map[string]interface{}{"error": err.Error()})
			return
		}
		affected, _ := res.RowsAffected()
		if affected == 0 {
			httpapi.Fail(c, http.StatusNotFound, "SHOP_USER_NOT_FOUND", "shop admin assignment not found", nil)
			return
		}

		// If user has no remaining shop assignments, downgrade to customer (unless super_admin).
		var remaining int
		if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM shop_users WHERE user_id = $1`, req.UserID).Scan(&remaining); err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to check assignments", map[string]interface{}{"error": err.Error()})
			return
		}
		if remaining == 0 {
			if _, err := tx.ExecContext(ctx, `
UPDATE users
SET role = 'customer', updated_at = NOW()
WHERE id = $1 AND role = 'shop_admin'
`, req.UserID); err != nil {
				httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to update user role", map[string]interface{}{"error": err.Error()})
				return
			}
		}
	}

	if err := s.audit(c, tx, req.ShopID, "super.shop_user."+req.Action, "shop_user", req.ShopID+":"+req.UserID, map[string]interface{}{
		"shop_id": req.ShopID,
		"user_id": req.UserID,
		"action":  req.Action,
	}); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to write audit log", map[string]interface{}{"error": err.Error()})
		return
	}
	if err := tx.Commit(); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to commit", map[string]interface{}{"error": err.Error()})
		return
	}

	httpapi.OK(c, gin.H{"ok": true})
}
