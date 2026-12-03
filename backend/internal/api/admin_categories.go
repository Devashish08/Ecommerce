package api

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"ecommerce/backend/internal/httpapi"
	"ecommerce/backend/internal/middleware"

	"github.com/gin-gonic/gin"
)

type adminCategoryPayload struct {
	ParentID  string `json:"parent_id"`
	Name      string `json:"name"`
	Slug      string `json:"slug"`
	ImageURL  string `json:"image_url"`
	SortOrder int    `json:"sort_order"`
	IsActive  *bool  `json:"is_active"`
}

type adminCategoryResponse struct {
	ID        string `json:"id"`
	ParentID  string `json:"parent_id,omitempty"`
	Name      string `json:"name"`
	Slug      string `json:"slug"`
	ImageURL  string `json:"image_url,omitempty"`
	SortOrder int    `json:"sort_order"`
	IsActive  bool   `json:"is_active"`
	CreatedAt string `json:"created_at"`
	UpdatedAt string `json:"updated_at"`
}

func adminCategorySelectSQL() string {
	return `
SELECT id::text, COALESCE(parent_id::text, ''), name, slug, COALESCE(image_url, ''), sort_order, is_active,
       created_at::text, updated_at::text
FROM categories`
}

func scanAdminCategory(scanner interface{ Scan(dest ...any) error }) (adminCategoryResponse, error) {
	var item adminCategoryResponse
	if err := scanner.Scan(
		&item.ID,
		&item.ParentID,
		&item.Name,
		&item.Slug,
		&item.ImageURL,
		&item.SortOrder,
		&item.IsActive,
		&item.CreatedAt,
		&item.UpdatedAt,
	); err != nil {
		return adminCategoryResponse{}, err
	}
	return item, nil
}

func (s *Server) categorySlugAvailable(ctx context.Context, shopID, slug, excludeID string) (bool, error) {
	if excludeID == "" {
		var exists bool
		err := s.deps.DB.QueryRowContext(ctx, `
SELECT EXISTS (
  SELECT 1 FROM categories WHERE shop_id = $1 AND slug = $2
)
`, shopID, slug).Scan(&exists)
		return !exists, err
	}

	var exists bool
	err := s.deps.DB.QueryRowContext(ctx, `
SELECT EXISTS (
  SELECT 1 FROM categories WHERE shop_id = $1 AND slug = $2 AND id <> $3
)
`, shopID, slug, excludeID).Scan(&exists)
	return !exists, err
}

func (s *Server) AdminListCategories(c *gin.Context) {
	shopID, ok := middleware.ShopID(c)
	if !ok {
		httpapi.Fail(c, http.StatusForbidden, "FORBIDDEN", "shop context missing", nil)
		return
	}

	rows, err := s.deps.DB.QueryContext(c.Request.Context(), fmt.Sprintf(`
%s
WHERE shop_id = $1
ORDER BY sort_order ASC, name ASC
`, adminCategorySelectSQL()), shopID)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to list categories", map[string]interface{}{"error": err.Error()})
		return
	}
	defer rows.Close()

	out := make([]adminCategoryResponse, 0)
	for rows.Next() {
		item, err := scanAdminCategory(rows)
		if err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to scan category", map[string]interface{}{"error": err.Error()})
			return
		}
		out = append(out, item)
	}
	if err := rows.Err(); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to list categories", map[string]interface{}{"error": err.Error()})
		return
	}

	httpapi.OK(c, gin.H{"categories": out})
}

func (s *Server) AdminCreateCategory(c *gin.Context) {
	shopID, ok := middleware.ShopID(c)
	if !ok {
		httpapi.Fail(c, http.StatusForbidden, "FORBIDDEN", "shop context missing", nil)
		return
	}

	var req adminCategoryPayload
	if !bindJSON(c, &req) {
		return
	}
	req.Name = strings.TrimSpace(req.Name)
	req.Slug = strings.TrimSpace(req.Slug)
	req.ParentID = strings.TrimSpace(req.ParentID)
	req.ImageURL = strings.TrimSpace(req.ImageURL)

	if req.Name == "" {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "name is required", nil)
		return
	}
	if req.Slug == "" {
		req.Slug = slugify(req.Name)
	}
	if req.Slug == "" || !isValidSlug(req.Slug) {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid slug", nil)
		return
	}
	var err error
	req.ImageURL, err = normalizeAdminImageURL(req.ImageURL)
	if err != nil {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", err.Error(), nil)
		return
	}

	available, err := s.categorySlugAvailable(c.Request.Context(), shopID, req.Slug, "")
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to validate slug", map[string]interface{}{"error": err.Error()})
		return
	}
	if !available {
		httpapi.Fail(c, http.StatusConflict, "CATEGORY_SLUG_EXISTS", "category slug already exists in this shop", nil)
		return
	}

	if req.ParentID != "" {
		if !isUUID(req.ParentID) {
			httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid parent_id", nil)
			return
		}
		var exists bool
		if err := s.deps.DB.QueryRowContext(c.Request.Context(), `
SELECT EXISTS (
  SELECT 1 FROM categories WHERE id = $1 AND shop_id = $2
)
`, req.ParentID, shopID).Scan(&exists); err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to validate parent_id", map[string]interface{}{"error": err.Error()})
			return
		}
		if !exists {
			httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "parent_id not found in this shop", nil)
			return
		}
	}

	isActive := true
	if req.IsActive != nil {
		isActive = *req.IsActive
	}

	ctx := c.Request.Context()
	var category adminCategoryResponse
	txErr := s.withTx(ctx, func(tx *sql.Tx) error {
		row := tx.QueryRowContext(ctx, `
INSERT INTO categories (shop_id, parent_id, name, slug, image_url, sort_order, is_active)
VALUES ($1, NULLIF($2, '')::uuid, $3, $4, NULLIF($5, ''), $6, $7)
RETURNING id::text, COALESCE(parent_id::text, ''), name, slug, COALESCE(image_url, ''), sort_order, is_active,
          created_at::text, updated_at::text
`, shopID, req.ParentID, req.Name, req.Slug, req.ImageURL, req.SortOrder, isActive)
		var err error
		category, err = scanAdminCategory(row)
		if err != nil {
			return httpapi.DBError("failed to create category", err)
		}
		if err := s.audit(c, tx, shopID, "admin.category.create", "category", category.ID, map[string]interface{}{
			"slug":      category.Slug,
			"parent_id": category.ParentID,
			"is_active": category.IsActive,
		}); err != nil {
			return httpapi.DBError("failed to write audit log", err)
		}
		return nil
	})
	if txErr != nil {
		httpapi.Respond(c, txErr)
		return
	}

	httpapi.OK(c, category)
}

func (s *Server) AdminUpdateCategory(c *gin.Context) {
	shopID, ok := middleware.ShopID(c)
	if !ok {
		httpapi.Fail(c, http.StatusForbidden, "FORBIDDEN", "shop context missing", nil)
		return
	}

	categoryID, ok := requireUUIDParam(c, "id")
	if !ok {
		return
	}
	if categoryID == "" || !isUUID(categoryID) {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid category id", nil)
		return
	}

	var req adminCategoryPayload
	if !bindJSON(c, &req) {
		return
	}
	req.Name = strings.TrimSpace(req.Name)
	req.Slug = strings.TrimSpace(req.Slug)
	req.ParentID = strings.TrimSpace(req.ParentID)
	req.ImageURL = strings.TrimSpace(req.ImageURL)

	if req.Name == "" {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "name is required", nil)
		return
	}
	if req.Slug == "" {
		req.Slug = slugify(req.Name)
	}
	if req.Slug == "" || !isValidSlug(req.Slug) {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid slug", nil)
		return
	}
	var err error
	req.ImageURL, err = normalizeAdminImageURL(req.ImageURL)
	if err != nil {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", err.Error(), nil)
		return
	}

	available, err := s.categorySlugAvailable(c.Request.Context(), shopID, req.Slug, categoryID)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to validate slug", map[string]interface{}{"error": err.Error()})
		return
	}
	if !available {
		httpapi.Fail(c, http.StatusConflict, "CATEGORY_SLUG_EXISTS", "category slug already exists in this shop", nil)
		return
	}

	if req.ParentID != "" {
		if req.ParentID == categoryID {
			httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "parent_id cannot be the same category", nil)
			return
		}
		if !isUUID(req.ParentID) {
			httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid parent_id", nil)
			return
		}
		var exists bool
		if err := s.deps.DB.QueryRowContext(c.Request.Context(), `
SELECT EXISTS (
  SELECT 1 FROM categories WHERE id = $1 AND shop_id = $2
)
`, req.ParentID, shopID).Scan(&exists); err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to validate parent_id", map[string]interface{}{"error": err.Error()})
			return
		}
		if !exists {
			httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "parent_id not found in this shop", nil)
			return
		}
	}

	isActive := true
	if req.IsActive != nil {
		isActive = *req.IsActive
	}

	ctx := c.Request.Context()
	var category adminCategoryResponse
	txErr := s.withTx(ctx, func(tx *sql.Tx) error {
		row := tx.QueryRowContext(ctx, `
UPDATE categories
SET
  parent_id = NULLIF($1, '')::uuid,
  name = $2,
  slug = $3,
  image_url = NULLIF($4, ''),
  sort_order = $5,
  is_active = $6,
  updated_at = NOW()
WHERE id = $7 AND shop_id = $8
RETURNING id::text, COALESCE(parent_id::text, ''), name, slug, COALESCE(image_url, ''), sort_order, is_active,
          created_at::text, updated_at::text
`, req.ParentID, req.Name, req.Slug, req.ImageURL, req.SortOrder, isActive, categoryID, shopID)
		var err error
		category, err = scanAdminCategory(row)
		if errors.Is(err, sql.ErrNoRows) {
			return httpapi.NewError(http.StatusNotFound, "CATEGORY_NOT_FOUND", "category not found", nil)
		}
		if err != nil {
			return httpapi.DBError("failed to update category", err)
		}
		if err := s.audit(c, tx, shopID, "admin.category.update", "category", categoryID, map[string]interface{}{
			"slug":      category.Slug,
			"parent_id": category.ParentID,
			"is_active": category.IsActive,
		}); err != nil {
			return httpapi.DBError("failed to write audit log", err)
		}
		return nil
	})
	if txErr != nil {
		httpapi.Respond(c, txErr)
		return
	}

	httpapi.OK(c, category)
}

func (s *Server) AdminDeleteCategory(c *gin.Context) {
	shopID, ok := middleware.ShopID(c)
	if !ok {
		httpapi.Fail(c, http.StatusForbidden, "FORBIDDEN", "shop context missing", nil)
		return
	}

	categoryID, ok := requireUUIDParam(c, "id")
	if !ok {
		return
	}
	if categoryID == "" || !isUUID(categoryID) {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid category id", nil)
		return
	}

	ctx := c.Request.Context()
	var category adminCategoryResponse
	txErr := s.withTx(ctx, func(tx *sql.Tx) error {
		row := tx.QueryRowContext(ctx, `
UPDATE categories
SET is_active = FALSE, updated_at = NOW()
WHERE id = $1 AND shop_id = $2
RETURNING id::text, COALESCE(parent_id::text, ''), name, slug, COALESCE(image_url, ''), sort_order, is_active,
          created_at::text, updated_at::text
`, categoryID, shopID)
		var err error
		category, err = scanAdminCategory(row)
		if errors.Is(err, sql.ErrNoRows) {
			return httpapi.NewError(http.StatusNotFound, "CATEGORY_NOT_FOUND", "category not found", nil)
		}
		if err != nil {
			return httpapi.DBError("failed to delete category", err)
		}
		if err := s.audit(c, tx, shopID, "admin.category.deactivate", "category", categoryID, nil); err != nil {
			return httpapi.DBError("failed to write audit log", err)
		}
		return nil
	})
	if txErr != nil {
		httpapi.Respond(c, txErr)
		return
	}

	httpapi.OK(c, category)
}
