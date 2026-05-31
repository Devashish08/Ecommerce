package api

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"ecommerce/backend/internal/httpapi"
	"ecommerce/backend/internal/middleware"

	"github.com/gin-gonic/gin"
)

// --- User profile ---

func (s *Server) GetMe(c *gin.Context) {
	user, ok := middleware.CurrentUser(c)
	if !ok {
		httpapi.Fail(c, http.StatusUnauthorized, "UNAUTHORIZED", "not authenticated", nil)
		return
	}

	httpapi.OK(c, gin.H{"user": user})
}

type updateMeRequest struct {
	Name              *string `json:"name"`
	PreferredLanguage *string `json:"preferred_language"`
}

func (s *Server) UpdateMe(c *gin.Context) {
	user, ok := middleware.CurrentUser(c)
	if !ok {
		httpapi.Fail(c, http.StatusUnauthorized, "UNAUTHORIZED", "not authenticated", nil)
		return
	}

	var req updateMeRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid json", map[string]interface{}{"error": err.Error()})
		return
	}

	setName := req.Name != nil
	name := ""
	if req.Name != nil {
		name = strings.TrimSpace(*req.Name)
	}

	setLang := req.PreferredLanguage != nil
	lang := ""
	if req.PreferredLanguage != nil {
		lang = strings.ToLower(strings.TrimSpace(*req.PreferredLanguage))
	}
	if setLang && lang == "" {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "preferred_language cannot be empty", nil)
		return
	}
	if setLang && lang != "en" {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "only 'en' is supported in MVP", nil)
		return
	}

	if !setName && !setLang {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "no fields to update", nil)
		return
	}

	row := s.deps.DB.QueryRowContext(c.Request.Context(), `
UPDATE users
SET
  name = CASE WHEN $1 THEN NULLIF($2, '') ELSE name END,
  preferred_language = CASE WHEN $3 THEN $4 ELSE preferred_language END,
  updated_at = NOW()
WHERE id = $5
RETURNING id::text, firebase_uid, COALESCE(phone, ''), COALESCE(email, ''), COALESCE(name, ''), role, preferred_language,
          created_at::text, updated_at::text
`, setName, name, setLang, lang, user.ID)

	var updated middlewareUser
	if err := row.Scan(
		&updated.ID,
		&updated.FirebaseUID,
		&updated.Phone,
		&updated.Email,
		&updated.Name,
		&updated.Role,
		&updated.PreferredLanguage,
		&updated.CreatedAt,
		&updated.UpdatedAt,
	); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to update user", map[string]interface{}{"error": err.Error()})
		return
	}

	httpapi.OK(c, gin.H{"user": updated})
}

// middlewareUser matches the JSON shape of auth.User (keeps api package decoupled from auth internals).
type middlewareUser struct {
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

// --- Addresses ---

type address struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	Phone        string `json:"phone"`
	AddressLine1 string `json:"address_line1"`
	AddressLine2 string `json:"address_line2,omitempty"`
	City         string `json:"city"`
	State        string `json:"state,omitempty"`
	Pincode      string `json:"pincode"`
	IsDefault    bool   `json:"is_default"`
	CreatedAt    string `json:"created_at"`
	UpdatedAt    string `json:"updated_at"`
}

type upsertAddressRequest struct {
	Name         string `json:"name"`
	Phone        string `json:"phone"`
	AddressLine1 string `json:"address_line1"`
	AddressLine2 string `json:"address_line2"`
	City         string `json:"city"`
	State        string `json:"state"`
	Pincode      string `json:"pincode"`
	IsDefault    *bool  `json:"is_default"`
}

func (s *Server) ListMyAddresses(c *gin.Context) {
	user, ok := middleware.CurrentUser(c)
	if !ok {
		httpapi.Fail(c, http.StatusUnauthorized, "UNAUTHORIZED", "not authenticated", nil)
		return
	}

	rows, err := s.deps.DB.QueryContext(c.Request.Context(), `
SELECT id::text, name, phone, address_line1, COALESCE(address_line2, ''), city, COALESCE(state, ''), pincode, is_default,
       created_at::text, updated_at::text
FROM addresses
WHERE user_id = $1
ORDER BY is_default DESC, updated_at DESC, created_at DESC
LIMIT 50
`, user.ID)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to list addresses", map[string]interface{}{"error": err.Error()})
		return
	}
	defer rows.Close()

	out := make([]address, 0)
	for rows.Next() {
		var a address
		if err := rows.Scan(
			&a.ID,
			&a.Name,
			&a.Phone,
			&a.AddressLine1,
			&a.AddressLine2,
			&a.City,
			&a.State,
			&a.Pincode,
			&a.IsDefault,
			&a.CreatedAt,
			&a.UpdatedAt,
		); err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to scan address", map[string]interface{}{"error": err.Error()})
			return
		}
		out = append(out, a)
	}
	if err := rows.Err(); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to list addresses", map[string]interface{}{"error": err.Error()})
		return
	}

	httpapi.OK(c, gin.H{"addresses": out})
}

func (s *Server) CreateMyAddress(c *gin.Context) {
	user, ok := middleware.CurrentUser(c)
	if !ok {
		httpapi.Fail(c, http.StatusUnauthorized, "UNAUTHORIZED", "not authenticated", nil)
		return
	}

	var req upsertAddressRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid json", map[string]interface{}{"error": err.Error()})
		return
	}

	req.Name = strings.TrimSpace(req.Name)
	req.Phone = strings.TrimSpace(req.Phone)
	req.AddressLine1 = strings.TrimSpace(req.AddressLine1)
	req.AddressLine2 = strings.TrimSpace(req.AddressLine2)
	req.City = strings.TrimSpace(req.City)
	req.State = strings.TrimSpace(req.State)
	req.Pincode = strings.TrimSpace(req.Pincode)

	if req.Name == "" || req.Phone == "" || req.AddressLine1 == "" || req.City == "" || req.Pincode == "" {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "name, phone, address_line1, city and pincode are required", nil)
		return
	}

	phone10, ok := normalizeIndianMobile10(req.Phone)
	if !ok {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid phone", nil)
		return
	}
	req.Phone = phone10

	pincode6, ok := normalizeIndianPincode6(req.Pincode)
	if !ok {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid pincode", nil)
		return
	}
	req.Pincode = pincode6

	isDefault := false
	if req.IsDefault != nil {
		isDefault = *req.IsDefault
	}

	ctx := c.Request.Context()
	tx, err := s.deps.DB.BeginTx(ctx, &sql.TxOptions{})
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to start transaction", map[string]interface{}{"error": err.Error()})
		return
	}
	defer func() { _ = tx.Rollback() }()

	if !isDefault {
		var count int
		if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM addresses WHERE user_id = $1`, user.ID).Scan(&count); err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to check existing addresses", map[string]interface{}{"error": err.Error()})
			return
		}
		if count == 0 {
			isDefault = true
		}
	}

	if isDefault {
		if _, err := tx.ExecContext(ctx, `
UPDATE addresses
SET is_default = FALSE, updated_at = NOW()
WHERE user_id = $1 AND is_default = TRUE
`, user.ID); err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to update default address", map[string]interface{}{"error": err.Error()})
			return
		}
	}

	var id string
	row := tx.QueryRowContext(ctx, `
INSERT INTO addresses (user_id, name, phone, address_line1, address_line2, city, state, pincode, is_default)
VALUES ($1, $2, $3, $4, NULLIF($5, ''), $6, NULLIF($7, ''), $8, $9)
RETURNING id::text
`, user.ID, req.Name, req.Phone, req.AddressLine1, req.AddressLine2, req.City, req.State, req.Pincode, isDefault)
	if err := row.Scan(&id); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to create address", map[string]interface{}{"error": err.Error()})
		return
	}

	if err := tx.Commit(); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to commit", map[string]interface{}{"error": err.Error()})
		return
	}

	httpapi.OK(c, gin.H{"id": id})
}

func (s *Server) UpdateMyAddress(c *gin.Context) {
	user, ok := middleware.CurrentUser(c)
	if !ok {
		httpapi.Fail(c, http.StatusUnauthorized, "UNAUTHORIZED", "not authenticated", nil)
		return
	}

	addressID, ok := requireUUIDParam(c, "id")
	if !ok {
		return
	}
	if addressID == "" || !isUUID(addressID) {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid address id", nil)
		return
	}

	var req upsertAddressRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid json", map[string]interface{}{"error": err.Error()})
		return
	}

	req.Name = strings.TrimSpace(req.Name)
	req.Phone = strings.TrimSpace(req.Phone)
	req.AddressLine1 = strings.TrimSpace(req.AddressLine1)
	req.AddressLine2 = strings.TrimSpace(req.AddressLine2)
	req.City = strings.TrimSpace(req.City)
	req.State = strings.TrimSpace(req.State)
	req.Pincode = strings.TrimSpace(req.Pincode)

	if req.Name == "" || req.Phone == "" || req.AddressLine1 == "" || req.City == "" || req.Pincode == "" {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "name, phone, address_line1, city and pincode are required", nil)
		return
	}

	phone10, ok := normalizeIndianMobile10(req.Phone)
	if !ok {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid phone", nil)
		return
	}
	req.Phone = phone10

	pincode6, ok := normalizeIndianPincode6(req.Pincode)
	if !ok {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid pincode", nil)
		return
	}
	req.Pincode = pincode6

	ctx := c.Request.Context()
	tx, err := s.deps.DB.BeginTx(ctx, &sql.TxOptions{})
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to start transaction", map[string]interface{}{"error": err.Error()})
		return
	}
	defer func() { _ = tx.Rollback() }()

	var currentDefault bool
	row := tx.QueryRowContext(ctx, `
SELECT is_default
FROM addresses
WHERE id = $1 AND user_id = $2
FOR UPDATE
`, addressID, user.ID)
	if err := row.Scan(&currentDefault); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			httpapi.Fail(c, http.StatusNotFound, "ADDRESS_NOT_FOUND", "address not found", nil)
			return
		}
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load address", map[string]interface{}{"error": err.Error()})
		return
	}

	isDefault := currentDefault
	if req.IsDefault != nil {
		isDefault = *req.IsDefault
	}

	if isDefault {
		if _, err := tx.ExecContext(ctx, `
UPDATE addresses
SET is_default = FALSE, updated_at = NOW()
WHERE user_id = $1 AND is_default = TRUE AND id <> $2
`, user.ID, addressID); err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to update default address", map[string]interface{}{"error": err.Error()})
			return
		}
	}

	var updated address
	q := `
UPDATE addresses
SET
  name = $1,
  phone = $2,
  address_line1 = $3,
  address_line2 = NULLIF($4, ''),
  city = $5,
  state = NULLIF($6, ''),
  pincode = $7,
  is_default = $8,
  updated_at = NOW()
WHERE id = $9 AND user_id = $10
RETURNING id::text, name, phone, address_line1, COALESCE(address_line2, ''), city, COALESCE(state, ''), pincode, is_default,
          created_at::text, updated_at::text
`
	res := tx.QueryRowContext(ctx, q, req.Name, req.Phone, req.AddressLine1, req.AddressLine2, req.City, req.State, req.Pincode, isDefault, addressID, user.ID)
	if err := res.Scan(
		&updated.ID,
		&updated.Name,
		&updated.Phone,
		&updated.AddressLine1,
		&updated.AddressLine2,
		&updated.City,
		&updated.State,
		&updated.Pincode,
		&updated.IsDefault,
		&updated.CreatedAt,
		&updated.UpdatedAt,
	); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to update address", map[string]interface{}{"error": err.Error()})
		return
	}

	if err := tx.Commit(); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to commit", map[string]interface{}{"error": err.Error()})
		return
	}

	httpapi.OK(c, gin.H{"address": updated})
}

func (s *Server) DeleteMyAddress(c *gin.Context) {
	user, ok := middleware.CurrentUser(c)
	if !ok {
		httpapi.Fail(c, http.StatusUnauthorized, "UNAUTHORIZED", "not authenticated", nil)
		return
	}

	addressID, ok := requireUUIDParam(c, "id")
	if !ok {
		return
	}
	if addressID == "" || !isUUID(addressID) {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid address id", nil)
		return
	}

	ctx := c.Request.Context()
	tx, err := s.deps.DB.BeginTx(ctx, &sql.TxOptions{})
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to start transaction", map[string]interface{}{"error": err.Error()})
		return
	}
	defer func() { _ = tx.Rollback() }()

	var wasDefault bool
	row := tx.QueryRowContext(ctx, `
SELECT is_default
FROM addresses
WHERE id = $1 AND user_id = $2
FOR UPDATE
`, addressID, user.ID)
	if err := row.Scan(&wasDefault); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			httpapi.Fail(c, http.StatusNotFound, "ADDRESS_NOT_FOUND", "address not found", nil)
			return
		}
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load address", map[string]interface{}{"error": err.Error()})
		return
	}

	if _, err := tx.ExecContext(ctx, `DELETE FROM addresses WHERE id = $1 AND user_id = $2`, addressID, user.ID); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to delete address", map[string]interface{}{"error": err.Error()})
		return
	}

	newDefaultID := ""
	if wasDefault {
		row := tx.QueryRowContext(ctx, `
SELECT id::text
FROM addresses
WHERE user_id = $1
ORDER BY created_at DESC
LIMIT 1
`, user.ID)
		_ = row.Scan(&newDefaultID)

		if newDefaultID != "" {
			if _, err := tx.ExecContext(ctx, `
UPDATE addresses
SET is_default = TRUE, updated_at = NOW()
WHERE id = $1 AND user_id = $2
`, newDefaultID, user.ID); err != nil {
				httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to set new default address", map[string]interface{}{"error": err.Error()})
				return
			}
		}
	}

	if err := tx.Commit(); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to commit", map[string]interface{}{"error": err.Error()})
		return
	}

	payload := gin.H{"id": addressID}
	if newDefaultID != "" {
		payload["new_default_address_id"] = newDefaultID
	}
	httpapi.OK(c, payload)
}

// --- Wishlist ---

type wishlistItem struct {
	Product   wishlistProduct `json:"product"`
	CreatedAt string          `json:"created_at"`
}

type wishlistProduct struct {
	ID                 string   `json:"id"`
	Shop               gin.H    `json:"shop"`
	Name               string   `json:"name"`
	Slug               string   `json:"slug"`
	Price              int      `json:"price"`
	ComparePrice       int      `json:"compare_price,omitempty"`
	Images             []string `json:"images"`
	Stock              int      `json:"stock"`
	IsActive           bool     `json:"is_active"`
	HideWhenOutOfStock bool     `json:"hide_when_out_of_stock"`
}

func (s *Server) ListMyWishlist(c *gin.Context) {
	user, ok := middleware.CurrentUser(c)
	if !ok {
		httpapi.Fail(c, http.StatusUnauthorized, "UNAUTHORIZED", "not authenticated", nil)
		return
	}

	rows, err := s.deps.DB.QueryContext(c.Request.Context(), `
SELECT
  p.id::text,
  s.slug, s.name,
  p.name, p.slug,
  p.price, COALESCE(p.compare_price, 0),
  p.images::text,
  p.stock,
  p.is_active,
  p.hide_when_out_of_stock,
  w.created_at::text
FROM wishlists w
JOIN products p ON p.id = w.product_id
JOIN shops s ON s.id = p.shop_id
WHERE w.user_id = $1
  AND p.is_active = TRUE
  AND s.is_active = TRUE
ORDER BY w.created_at DESC
LIMIT 200
`, user.ID)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to list wishlist", map[string]interface{}{"error": err.Error()})
		return
	}
	defer rows.Close()

	out := make([]wishlistItem, 0)
	for rows.Next() {
		var (
			item                      wishlistItem
			product                   wishlistProduct
			shopSlug, shopName        string
			imagesText                string
			comparePrice              int
			hideWhenOutOfStock, alive bool
		)
		if err := rows.Scan(
			&product.ID,
			&shopSlug,
			&shopName,
			&product.Name,
			&product.Slug,
			&product.Price,
			&comparePrice,
			&imagesText,
			&product.Stock,
			&alive,
			&hideWhenOutOfStock,
			&item.CreatedAt,
		); err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to scan wishlist item", map[string]interface{}{"error": err.Error()})
			return
		}

		product.Shop = gin.H{"slug": shopSlug, "name": shopName}
		product.IsActive = alive
		product.HideWhenOutOfStock = hideWhenOutOfStock

		product.Images = []string{}
		if imagesText != "" {
			_ = json.Unmarshal([]byte(imagesText), &product.Images)
		}

		if comparePrice > 0 {
			product.ComparePrice = comparePrice
		}

		item.Product = product
		out = append(out, item)
	}
	if err := rows.Err(); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to list wishlist", map[string]interface{}{"error": err.Error()})
		return
	}

	httpapi.OK(c, gin.H{"items": out})
}

type wishlistAddRequest struct {
	ProductID string `json:"product_id"`
}

func (s *Server) AddToWishlist(c *gin.Context) {
	user, ok := middleware.CurrentUser(c)
	if !ok {
		httpapi.Fail(c, http.StatusUnauthorized, "UNAUTHORIZED", "not authenticated", nil)
		return
	}

	var req wishlistAddRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid json", map[string]interface{}{"error": err.Error()})
		return
	}
	req.ProductID = strings.TrimSpace(req.ProductID)
	if req.ProductID == "" || !isUUID(req.ProductID) {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid product_id", nil)
		return
	}

	var exists bool
	if err := s.deps.DB.QueryRowContext(c.Request.Context(), `
SELECT EXISTS (
  SELECT 1
  FROM products p
  JOIN shops s ON s.id = p.shop_id
  WHERE p.id = $1
    AND p.is_active = TRUE
    AND s.is_active = TRUE
)
`, req.ProductID).Scan(&exists); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load product", map[string]interface{}{"error": err.Error()})
		return
	}
	if !exists {
		httpapi.Fail(c, http.StatusNotFound, "PRODUCT_NOT_FOUND", "product not found", nil)
		return
	}

	if _, err := s.deps.DB.ExecContext(c.Request.Context(), `
INSERT INTO wishlists (user_id, product_id)
VALUES ($1, $2)
ON CONFLICT (user_id, product_id) DO NOTHING
`, user.ID, req.ProductID); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to add to wishlist", map[string]interface{}{"error": err.Error()})
		return
	}

	httpapi.OK(c, gin.H{"product_id": req.ProductID})
}

func (s *Server) RemoveFromWishlist(c *gin.Context) {
	user, ok := middleware.CurrentUser(c)
	if !ok {
		httpapi.Fail(c, http.StatusUnauthorized, "UNAUTHORIZED", "not authenticated", nil)
		return
	}

	productID, ok := requireUUIDParam(c, "productId")
	if !ok {
		return
	}
	if productID == "" || !isUUID(productID) {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid product id", nil)
		return
	}

	if _, err := s.deps.DB.ExecContext(c.Request.Context(), `
DELETE FROM wishlists
WHERE user_id = $1 AND product_id = $2
`, user.ID, productID); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to remove from wishlist", map[string]interface{}{"error": err.Error()})
		return
	}

	httpapi.OK(c, gin.H{"product_id": productID})
}
