package api

import (
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net"
	"net/http"
	"net/url"
	"strings"

	"ecommerce/backend/internal/httpapi"
	"ecommerce/backend/internal/middleware"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgconn"
)

type adminProductPayload struct {
	CategoryID         string                 `json:"category_id"`
	Name               string                 `json:"name"`
	Slug               string                 `json:"slug"`
	Description        string                 `json:"description"`
	Price              int                    `json:"price"`
	ComparePrice       int                    `json:"compare_price"`
	Images             []string               `json:"images"`
	Stock              int                    `json:"stock"`
	ExpectedStock      *int                   `json:"expected_stock"`
	LowStockThreshold  int                    `json:"low_stock_threshold"`
	SKU                string                 `json:"sku"`
	IsActive           *bool                  `json:"is_active"`
	HideWhenOutOfStock *bool                  `json:"hide_when_out_of_stock"`
	Attributes         map[string]interface{} `json:"attributes"`
}

type adminProductResponse struct {
	ID                 string                 `json:"id"`
	CategoryID         string                 `json:"category_id,omitempty"`
	Name               string                 `json:"name"`
	Slug               string                 `json:"slug"`
	Description        string                 `json:"description,omitempty"`
	Price              int                    `json:"price"`
	ComparePrice       int                    `json:"compare_price,omitempty"`
	Images             []string               `json:"images"`
	Stock              int                    `json:"stock"`
	LowStockThreshold  int                    `json:"low_stock_threshold"`
	SKU                string                 `json:"sku,omitempty"`
	IsActive           bool                   `json:"is_active"`
	HideWhenOutOfStock bool                   `json:"hide_when_out_of_stock"`
	Attributes         map[string]interface{} `json:"attributes"`
	CreatedAt          string                 `json:"created_at"`
	UpdatedAt          string                 `json:"updated_at"`
}

func scanAdminProduct(scanner interface{ Scan(dest ...any) error }) (adminProductResponse, error) {
	var p adminProductResponse
	var imagesText, attributesText string
	if err := scanner.Scan(
		&p.ID, &p.CategoryID, &p.Name, &p.Slug, &p.Description,
		&p.Price, &p.ComparePrice, &imagesText,
		&p.Stock, &p.LowStockThreshold, &p.SKU,
		&p.IsActive, &p.HideWhenOutOfStock,
		&attributesText,
		&p.CreatedAt, &p.UpdatedAt,
	); err != nil {
		return adminProductResponse{}, err
	}

	p.Images = []string{}
	if imagesText != "" {
		_ = json.Unmarshal([]byte(imagesText), &p.Images)
	}
	p.Attributes = map[string]interface{}{}
	if attributesText != "" {
		_ = json.Unmarshal([]byte(attributesText), &p.Attributes)
	}

	return p, nil
}

func adminProductSelectSQL() string {
	return `
SELECT
  p.id::text, COALESCE(p.category_id::text, ''), p.name, p.slug, COALESCE(p.description, ''),
  p.price, COALESCE(p.compare_price, 0), p.images::text,
  p.stock, p.low_stock_threshold, COALESCE(p.sku, ''),
  p.is_active, p.hide_when_out_of_stock,
  p.attributes::text,
  p.created_at::text, p.updated_at::text
FROM products p`
}

func (s *Server) AdminListProducts(c *gin.Context) {
	shopID, ok := middleware.ShopID(c)
	if !ok {
		httpapi.Fail(c, http.StatusForbidden, "FORBIDDEN", "shop context missing", nil)
		return
	}

	page := clampInt(readIntQuery(c, "page", 1), 1, 10000)
	limit := clampInt(readIntQuery(c, "limit", 50), 1, 100)
	offset := (page - 1) * limit

	search := strings.TrimSpace(c.Query("search"))
	categoryID := strings.TrimSpace(c.Query("category_id"))
	lowStockOnly := readBoolQuery(c, "low_stock", false)
	status := strings.ToLower(strings.TrimSpace(c.Query("status")))

	where := []string{"p.shop_id = $1"}
	args := []interface{}{shopID}

	if search != "" {
		args = append(args, "%"+search+"%")
		placeholder := fmt.Sprintf("$%d", len(args))
		where = append(where, fmt.Sprintf("(p.name ILIKE %s OR p.slug ILIKE %s OR p.sku ILIKE %s OR p.description ILIKE %s)", placeholder, placeholder, placeholder, placeholder))
	}

	if categoryID != "" {
		if !isUUID(categoryID) {
			httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid category_id", nil)
			return
		}
		args = append(args, categoryID)
		where = append(where, fmt.Sprintf("p.category_id = $%d::uuid", len(args)))
	}

	if lowStockOnly {
		where = append(where, "p.stock <= p.low_stock_threshold")
	}

	switch status {
	case "", "all":
	case "active":
		where = append(where, "p.is_active = TRUE")
	case "inactive", "draft":
		where = append(where, "p.is_active = FALSE")
	default:
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid status", nil)
		return
	}

	whereSQL := strings.Join(where, " AND ")

	var total int
	countQuery := fmt.Sprintf("SELECT COUNT(*) FROM products p WHERE %s", whereSQL)
	if err := s.deps.DB.QueryRowContext(c.Request.Context(), countQuery, args...).Scan(&total); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to count products", map[string]interface{}{"error": err.Error()})
		return
	}

	queryArgs := append(append([]interface{}{}, args...), limit, offset)
	limitPlaceholder := fmt.Sprintf("$%d", len(queryArgs)-1)
	offsetPlaceholder := fmt.Sprintf("$%d", len(queryArgs))
	rows, err := s.deps.DB.QueryContext(c.Request.Context(), fmt.Sprintf(`
%s
WHERE %s
ORDER BY p.created_at DESC
LIMIT %s OFFSET %s
`, adminProductSelectSQL(), whereSQL, limitPlaceholder, offsetPlaceholder), queryArgs...)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to list products", map[string]interface{}{"error": err.Error()})
		return
	}
	defer rows.Close()

	out := make([]adminProductResponse, 0)
	for rows.Next() {
		p, err := scanAdminProduct(rows)
		if err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to scan product", map[string]interface{}{"error": err.Error()})
			return
		}
		out = append(out, p)
	}
	if err := rows.Err(); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to list products", map[string]interface{}{"error": err.Error()})
		return
	}

	totalPages := 0
	if total > 0 {
		totalPages = (total + limit - 1) / limit
	}

	httpapi.OK(c, gin.H{
		"products": out,
		"pagination": gin.H{
			"page":        page,
			"limit":       limit,
			"total":       total,
			"total_pages": totalPages,
		},
	})
}

func (s *Server) AdminGetProduct(c *gin.Context) {
	shopID, ok := middleware.ShopID(c)
	if !ok {
		httpapi.Fail(c, http.StatusForbidden, "FORBIDDEN", "shop context missing", nil)
		return
	}

	productID, ok := requireUUIDParam(c, "id")
	if !ok {
		return
	}
	if productID == "" || !isUUID(productID) {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid product id", nil)
		return
	}

	row := s.deps.DB.QueryRowContext(c.Request.Context(), fmt.Sprintf(`
%s
WHERE p.id = $1 AND p.shop_id = $2
LIMIT 1
`, adminProductSelectSQL()), productID, shopID)
	product, err := scanAdminProduct(row)
	if errors.Is(err, sql.ErrNoRows) {
		httpapi.Fail(c, http.StatusNotFound, "PRODUCT_NOT_FOUND", "product not found", nil)
		return
	}
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load product", map[string]interface{}{"error": err.Error()})
		return
	}

	httpapi.OK(c, product)
}

func (s *Server) AdminCreateProduct(c *gin.Context) {
	shopID, ok := middleware.ShopID(c)
	if !ok {
		httpapi.Fail(c, http.StatusForbidden, "FORBIDDEN", "shop context missing", nil)
		return
	}

	var req adminProductPayload
	if !bindJSON(c, &req) {
		return
	}
	req.Name = strings.TrimSpace(req.Name)
	req.Slug = strings.TrimSpace(req.Slug)
	req.Description = strings.TrimSpace(req.Description)
	req.SKU = strings.TrimSpace(req.SKU)
	req.CategoryID = strings.TrimSpace(req.CategoryID)

	if req.Name == "" {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "name is required", nil)
		return
	}
	if req.Price <= 0 {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "price must be > 0", nil)
		return
	}
	if req.Slug == "" {
		req.Slug = slugify(req.Name)
		if req.Slug == "" {
			var err error
			req.Slug, err = generatedProductSlug()
			if err != nil {
				httpapi.Fail(c, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to generate product slug", map[string]interface{}{"error": err.Error()})
				return
			}
		}
	}
	if req.Slug == "" || !isValidSlug(req.Slug) {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid slug", nil)
		return
	}
	if req.ComparePrice != 0 && req.ComparePrice < req.Price {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "compare_price must be greater than or equal to price", nil)
		return
	}

	if req.CategoryID != "" {
		if !isUUID(req.CategoryID) {
			httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid category_id", nil)
			return
		}
		var exists bool
		if err := s.deps.DB.QueryRowContext(c.Request.Context(), `
SELECT EXISTS (
  SELECT 1 FROM categories WHERE id = $1 AND shop_id = $2
)
`, req.CategoryID, shopID).Scan(&exists); err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to validate category_id", map[string]interface{}{"error": err.Error()})
			return
		}
		if !exists {
			httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "category_id not found in this shop", nil)
			return
		}
	}

	if req.Stock < 0 {
		req.Stock = 0
	}
	if req.LowStockThreshold <= 0 {
		req.LowStockThreshold = 5
	}
	var err error
	req.Images, err = validateAdminProductImageURLs(req.Images)
	if err != nil {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", err.Error(), nil)
		return
	}

	isActive := true
	if req.IsActive != nil {
		isActive = *req.IsActive
	}
	hideWhenOutOfStock := false
	if req.HideWhenOutOfStock != nil {
		hideWhenOutOfStock = *req.HideWhenOutOfStock
	}

	imagesJSON, _ := json.Marshal(req.Images)
	attributesJSON, _ := json.Marshal(req.Attributes)

	ctx := c.Request.Context()
	var id string
	txErr := s.withTx(ctx, func(tx *sql.Tx) error {
		row := tx.QueryRowContext(ctx, `
INSERT INTO products (
  shop_id, category_id, name, slug, description, price, compare_price,
  images, stock, low_stock_threshold, sku,
  is_active, hide_when_out_of_stock, attributes
)
VALUES (
  $1,
  NULLIF($2, '')::uuid,
  $3, $4, NULLIF($5, ''), $6, NULLIF($7, 0),
  $8::jsonb, $9, $10, NULLIF($11, ''),
  $12, $13, $14::jsonb
)
RETURNING id::text
`, shopID, req.CategoryID, req.Name, req.Slug, req.Description, req.Price, req.ComparePrice, string(imagesJSON), req.Stock, req.LowStockThreshold, req.SKU, isActive, hideWhenOutOfStock, string(attributesJSON))
		if err := row.Scan(&id); err != nil {
			if isProductSlugConflict(err) {
				return httpapi.NewError(http.StatusConflict, "PRODUCT_SLUG_EXISTS", "product slug already exists in this shop", nil)
			}
			return httpapi.DBError("failed to create product", err)
		}
		if err := s.audit(c, tx, shopID, "admin.product.create", "product", id, map[string]interface{}{
			"category_id": req.CategoryID,
			"slug":        req.Slug,
			"is_active":   isActive,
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

func (s *Server) AdminUpdateProduct(c *gin.Context) {
	shopID, ok := middleware.ShopID(c)
	if !ok {
		httpapi.Fail(c, http.StatusForbidden, "FORBIDDEN", "shop context missing", nil)
		return
	}

	productID, ok := requireUUIDParam(c, "id")
	if !ok {
		return
	}
	if productID == "" || !isUUID(productID) {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid product id", nil)
		return
	}

	var req adminProductPayload
	if !bindJSON(c, &req) {
		return
	}
	req.Name = strings.TrimSpace(req.Name)
	req.Slug = strings.TrimSpace(req.Slug)
	req.Description = strings.TrimSpace(req.Description)
	req.SKU = strings.TrimSpace(req.SKU)
	req.CategoryID = strings.TrimSpace(req.CategoryID)

	if req.Name == "" {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "name is required", nil)
		return
	}
	if req.Price <= 0 {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "price must be > 0", nil)
		return
	}
	if req.Slug != "" && !isValidSlug(req.Slug) {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid slug", nil)
		return
	}
	if req.ComparePrice != 0 && req.ComparePrice < req.Price {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "compare_price must be greater than or equal to price", nil)
		return
	}

	if req.CategoryID != "" {
		if !isUUID(req.CategoryID) {
			httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid category_id", nil)
			return
		}
		var exists bool
		if err := s.deps.DB.QueryRowContext(c.Request.Context(), `
SELECT EXISTS (
  SELECT 1 FROM categories WHERE id = $1 AND shop_id = $2
)
`, req.CategoryID, shopID).Scan(&exists); err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to validate category_id", map[string]interface{}{"error": err.Error()})
			return
		}
		if !exists {
			httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "category_id not found in this shop", nil)
			return
		}
	}

	if req.Stock < 0 {
		req.Stock = 0
	}
	expectedStock := req.Stock
	if req.ExpectedStock != nil {
		if *req.ExpectedStock < 0 {
			httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "expected_stock must be non-negative", nil)
			return
		}
		expectedStock = *req.ExpectedStock
	}
	if req.LowStockThreshold <= 0 {
		req.LowStockThreshold = 5
	}
	var err error
	req.Images, err = validateAdminProductImageURLs(req.Images)
	if err != nil {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", err.Error(), nil)
		return
	}

	isActive := true
	if req.IsActive != nil {
		isActive = *req.IsActive
	}
	hideWhenOutOfStock := false
	if req.HideWhenOutOfStock != nil {
		hideWhenOutOfStock = *req.HideWhenOutOfStock
	}

	imagesJSON, _ := json.Marshal(req.Images)
	attributesJSON, _ := json.Marshal(req.Attributes)

	ctx := c.Request.Context()
	txErr := s.withTx(ctx, func(tx *sql.Tx) error {
		res, err := tx.ExecContext(ctx, `
UPDATE products
SET
  category_id = NULLIF($1, '')::uuid,
  name = $2,
  slug = COALESCE(NULLIF($3, ''), slug),
  description = NULLIF($4, ''),
  price = $5,
  compare_price = NULLIF($6, 0),
  images = $7::jsonb,
  stock = $8,
  low_stock_threshold = $9,
  sku = NULLIF($10, ''),
  is_active = $11,
  hide_when_out_of_stock = $12,
  attributes = $13::jsonb,
  updated_at = NOW()
WHERE id = $14 AND shop_id = $15 AND stock = $16
`, req.CategoryID, req.Name, req.Slug, req.Description, req.Price, req.ComparePrice, string(imagesJSON), req.Stock, req.LowStockThreshold, req.SKU, isActive, hideWhenOutOfStock, string(attributesJSON), productID, shopID, expectedStock)
		if err != nil {
			if isProductSlugConflict(err) {
				return httpapi.NewError(http.StatusConflict, "PRODUCT_SLUG_EXISTS", "product slug already exists in this shop", nil)
			}
			return httpapi.DBError("failed to update product", err)
		}
		affected, _ := res.RowsAffected()
		if affected == 0 {
			var exists bool
			if err := tx.QueryRowContext(ctx, `
SELECT EXISTS (SELECT 1 FROM products WHERE id = $1 AND shop_id = $2)
`, productID, shopID).Scan(&exists); err != nil {
				return httpapi.DBError("failed to verify product stock", err)
			}
			if !exists {
				return httpapi.NewError(http.StatusNotFound, "PRODUCT_NOT_FOUND", "product not found", nil)
			}
			return httpapi.NewError(http.StatusConflict, "PRODUCT_STOCK_CHANGED", "stock changed while this product was open; reload the product and try again", nil)
		}
		if err := s.audit(c, tx, shopID, "admin.product.update", "product", productID, map[string]interface{}{
			"category_id": req.CategoryID,
			"slug":        req.Slug,
			"is_active":   isActive,
		}); err != nil {
			return httpapi.DBError("failed to write audit log", err)
		}
		return nil
	})
	if txErr != nil {
		httpapi.Respond(c, txErr)
		return
	}

	httpapi.OK(c, gin.H{"id": productID})
}

func (s *Server) AdminDeleteProduct(c *gin.Context) {
	shopID, ok := middleware.ShopID(c)
	if !ok {
		httpapi.Fail(c, http.StatusForbidden, "FORBIDDEN", "shop context missing", nil)
		return
	}

	productID, ok := requireUUIDParam(c, "id")
	if !ok {
		return
	}
	if productID == "" || !isUUID(productID) {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid product id", nil)
		return
	}

	ctx := c.Request.Context()
	txErr := s.withTx(ctx, func(tx *sql.Tx) error {
		res, err := tx.ExecContext(ctx, `
UPDATE products
SET is_active = FALSE, updated_at = NOW()
WHERE id = $1 AND shop_id = $2
`, productID, shopID)
		if err != nil {
			return httpapi.DBError("failed to delete product", err)
		}
		affected, _ := res.RowsAffected()
		if affected == 0 {
			return httpapi.NewError(http.StatusNotFound, "PRODUCT_NOT_FOUND", "product not found", nil)
		}
		if err := s.audit(c, tx, shopID, "admin.product.deactivate", "product", productID, nil); err != nil {
			return httpapi.DBError("failed to write audit log", err)
		}
		return nil
	})
	if txErr != nil {
		httpapi.Respond(c, txErr)
		return
	}

	httpapi.OK(c, gin.H{"id": productID})
}

// adminStockPayload is the body of a quick stock change: exactly one of the two
// fields. A pointer tells a field that was sent from one that was not.
type adminStockPayload struct {
	Stock *int `json:"stock"`
	Delta *int `json:"delta"`
}

// decodeAdminStockPayload reads the body strictly: a field that is not listed,
// a second JSON value after the first, and a body with both fields or neither
// are all refused, because a typo must not become a silent no-op on stock.
func decodeAdminStockPayload(c *gin.Context) (adminStockPayload, error) {
	var req adminStockPayload
	decoder := json.NewDecoder(c.Request.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&req); err != nil {
		return adminStockPayload{}, fmt.Errorf("invalid json: %w", err)
	}
	if _, err := decoder.Token(); !errors.Is(err, io.EOF) {
		return adminStockPayload{}, errors.New("invalid json: unexpected data after the object")
	}
	switch {
	case req.Stock != nil && req.Delta != nil:
		return adminStockPayload{}, errors.New("send either stock or delta, not both")
	case req.Stock == nil && req.Delta == nil:
		return adminStockPayload{}, errors.New("send stock or delta")
	case req.Stock != nil && (*req.Stock < 0 || *req.Stock > math.MaxInt32):
		return adminStockPayload{}, errors.New("stock must be between 0 and 2147483647")
	case req.Delta != nil && *req.Delta == 0:
		return adminStockPayload{}, errors.New("delta must not be 0")
	}
	return req, nil
}

// AdminChangeProductStock sets a product's stock, or adds to it, in one
// transaction that holds the product row locked and writes the audit row. A
// change in the stock that an order made in between is therefore not lost,
// which a full product update would do.
func (s *Server) AdminChangeProductStock(c *gin.Context) {
	shopID, ok := middleware.ShopID(c)
	if !ok {
		httpapi.Fail(c, http.StatusForbidden, "FORBIDDEN", "shop context missing", nil)
		return
	}

	productID, ok := requireUUIDParam(c, "id")
	if !ok {
		return
	}

	req, err := decodeAdminStockPayload(c)
	if err != nil {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", err.Error(), nil)
		return
	}

	ctx := c.Request.Context()
	var newStock int
	txErr := s.withTx(ctx, func(tx *sql.Tx) error {
		var current int
		err := tx.QueryRowContext(ctx, `
SELECT stock
FROM products
WHERE id = $1 AND shop_id = $2
FOR UPDATE
`, productID, shopID).Scan(&current)
		if errors.Is(err, sql.ErrNoRows) {
			return httpapi.NewError(http.StatusNotFound, "PRODUCT_NOT_FOUND", "product not found", nil)
		}
		if err != nil {
			return httpapi.DBError("failed to load product stock", err)
		}

		if req.Stock != nil {
			newStock = *req.Stock
		} else {
			// int is 64 bits, so the sum of two values of the column's range cannot overflow.
			newStock = current + *req.Delta
			if newStock < 0 {
				return httpapi.NewError(http.StatusConflict, "INSUFFICIENT_STOCK", "stock cannot go below 0", map[string]interface{}{
					"stock": current,
					"delta": *req.Delta,
				})
			}
			if newStock > math.MaxInt32 {
				return orderValidationError("stock must be between 0 and 2147483647")
			}
		}

		if _, err := tx.ExecContext(ctx, `
UPDATE products
SET stock = $1, updated_at = NOW()
WHERE id = $2 AND shop_id = $3
`, newStock, productID, shopID); err != nil {
			return httpapi.DBError("failed to update stock", err)
		}
		if err := s.audit(c, tx, shopID, "admin.product.stock.update", "product", productID, map[string]interface{}{
			"from": current,
			"to":   newStock,
		}); err != nil {
			return httpapi.DBError("failed to write audit log", err)
		}
		return nil
	})
	if txErr != nil {
		httpapi.Respond(c, txErr)
		return
	}

	httpapi.OK(c, gin.H{"id": productID, "stock": newStock})
}

func validateAdminProductImageURLs(rawURLs []string) ([]string, error) {
	if len(rawURLs) > 5 {
		return nil, errors.New("products can have at most 5 images")
	}

	out := make([]string, 0, len(rawURLs))
	for _, raw := range rawURLs {
		normalized, err := normalizeAdminImageURL(raw)
		if err != nil {
			return nil, err
		}
		if normalized != "" {
			out = append(out, normalized)
		}
	}
	return out, nil
}

func normalizeAdminImageURL(raw string) (string, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return "", nil
	}

	parsed, err := url.Parse(raw)
	if err != nil || parsed.Scheme != "https" || parsed.Host == "" {
		return "", errors.New("image URLs must be absolute HTTPS URLs")
	}
	if parsed.User != nil || parsed.Fragment != "" {
		return "", errors.New("image URLs must not contain credentials or fragments")
	}
	if strings.HasSuffix(strings.ToLower(parsed.Path), ".svg") {
		return "", errors.New("SVG images are not allowed")
	}

	host := strings.ToLower(parsed.Hostname())
	if host == "" || host == "localhost" || strings.HasSuffix(host, ".localhost") {
		return "", errors.New("image URLs must not use local hosts")
	}
	if ip := net.ParseIP(host); ip != nil {
		if ip.IsLoopback() || ip.IsPrivate() || ip.IsUnspecified() || ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() {
			return "", errors.New("image URLs must not use local or private hosts")
		}
	}

	return parsed.String(), nil
}

func generatedProductSlug() (string, error) {
	var suffix [4]byte
	if _, err := rand.Read(suffix[:]); err != nil {
		return "", err
	}
	return "p-" + hex.EncodeToString(suffix[:]), nil
}

func isProductSlugConflict(err error) bool {
	pgErr, ok := errors.AsType[*pgconn.PgError](err)
	return ok && pgErr.Code == "23505" && pgErr.ConstraintName == "products_shop_id_slug_key"
}
