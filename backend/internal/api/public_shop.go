package api

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"strconv"
	"strings"

	"ecommerce/backend/internal/httpapi"

	"github.com/gin-gonic/gin"
)

type shopRow struct {
	ID             string
	Name           string
	Slug           string
	City           string
	Address        string
	Pincode        string
	WhatsappNumber string
	SettingsJSON   []byte
}

type shopDirectoryItem struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Slug string `json:"slug"`
	City string `json:"city,omitempty"`
}

func (s *Server) ListShops(c *gin.Context) {
	rows, err := s.deps.DB.QueryContext(c.Request.Context(), `
SELECT id::text, name, slug, COALESCE(city, '')
FROM shops
WHERE is_active = TRUE
ORDER BY name ASC
`)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to list shops", map[string]any{"error": err.Error()})
		return
	}
	defer rows.Close()

	shops := make([]shopDirectoryItem, 0)
	for rows.Next() {
		var shop shopDirectoryItem
		if err := rows.Scan(&shop.ID, &shop.Name, &shop.Slug, &shop.City); err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to scan shop", map[string]any{"error": err.Error()})
			return
		}
		shops = append(shops, shop)
	}
	if err := rows.Err(); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to list shops", map[string]any{"error": err.Error()})
		return
	}

	httpapi.OK(c, gin.H{"shops": shops})
}

func (s *Server) GetShop(c *gin.Context) {
	shop, err := s.getActiveShopBySlug(c.Request.Context(), c.Param("slug"))
	if err != nil {
		httpapi.Respond(c, err)
		return
	}

	settings := map[string]interface{}{}
	if len(shop.SettingsJSON) > 0 {
		_ = json.Unmarshal(shop.SettingsJSON, &settings)
	}
	settings = filterPublicShopSettings(settings)

	httpapi.OK(c, gin.H{
		"id":              shop.ID,
		"name":            shop.Name,
		"slug":            shop.Slug,
		"city":            shop.City,
		"address":         shop.Address,
		"pincode":         shop.Pincode,
		"whatsapp_number": shop.WhatsappNumber,
		"is_active":       true,
		"settings":        settings,
	})
}

var publicShopSettingsAllowlist = map[string]struct{}{
	"delivery_enabled":     {},
	"delivery_charge":      {},
	"free_delivery_above":  {},
	"pickup_enabled":       {},
	"pickup_hours":         {},
	"store_address":        {},
	"serviceable_pincodes": {},
	"logo_url":             {},
	"banner_url":           {},
	"short_description":    {},
}

func filterPublicShopSettings(settings map[string]interface{}) map[string]interface{} {
	out := make(map[string]interface{})
	if settings == nil {
		return out
	}
	for k := range publicShopSettingsAllowlist {
		if v, ok := settings[k]; ok {
			out[k] = v
		}
	}
	return out
}

type categoryItem struct {
	ID        string `json:"id"`
	ParentID  string `json:"parent_id,omitempty"`
	Name      string `json:"name"`
	Slug      string `json:"slug"`
	ImageURL  string `json:"image_url,omitempty"`
	SortOrder int    `json:"sort_order"`
	IsActive  bool   `json:"is_active"`
}

func (s *Server) ListCategories(c *gin.Context) {
	shop, err := s.getActiveShopBySlug(c.Request.Context(), c.Param("slug"))
	if err != nil {
		httpapi.Respond(c, err)
		return
	}

	rows, err := s.deps.DB.QueryContext(c.Request.Context(), `
SELECT id::text, COALESCE(parent_id::text, ''), name, slug, COALESCE(image_url, ''), sort_order, is_active
FROM categories
WHERE shop_id = $1 AND is_active = TRUE
ORDER BY sort_order ASC, name ASC
`, shop.ID)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to list categories", map[string]interface{}{"error": err.Error()})
		return
	}
	defer rows.Close()

	out := make([]categoryItem, 0)
	for rows.Next() {
		var item categoryItem
		if err := rows.Scan(&item.ID, &item.ParentID, &item.Name, &item.Slug, &item.ImageURL, &item.SortOrder, &item.IsActive); err != nil {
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

type productListItem struct {
	ID           string                 `json:"id"`
	Name         string                 `json:"name"`
	Slug         string                 `json:"slug"`
	Price        int                    `json:"price"`
	ComparePrice int                    `json:"compare_price,omitempty"`
	Images       []string               `json:"images"`
	Stock        int                    `json:"stock"`
	IsActive     bool                   `json:"is_active"`
	CategoryID   string                 `json:"category_id"`
	Category     map[string]interface{} `json:"category,omitempty"`
}

func (s *Server) ListProducts(c *gin.Context) {
	shop, err := s.getActiveShopBySlug(c.Request.Context(), c.Param("slug"))
	if err != nil {
		httpapi.Respond(c, err)
		return
	}

	page := clampInt(readIntQuery(c, "page", 1), 1, 10_000)
	limit := clampInt(readIntQuery(c, "limit", 20), 1, 100)
	offset := (page - 1) * limit

	categorySlug := strings.TrimSpace(c.Query("category"))
	search := strings.TrimSpace(c.Query("search"))
	if search == "" {
		search = strings.TrimSpace(c.Query("q"))
	}
	inStockOnly := readBoolQuery(c, "in_stock", false)
	sort := strings.TrimSpace(c.Query("sort"))
	orderBy := "p.created_at DESC"
	switch sort {
	case "price_asc":
		orderBy = "p.price ASC"
	case "price_desc":
		orderBy = "p.price DESC"
	case "newest":
		orderBy = "p.created_at DESC"
	}

	var where []string
	var args []interface{}
	where = append(where, "p.shop_id = $1")
	args = append(args, shop.ID)
	where = append(where, "p.is_active = TRUE")
	where = append(where, "(p.hide_when_out_of_stock = FALSE OR p.stock > 0)")

	if inStockOnly {
		where = append(where, "p.stock > 0")
	}

	minPrice, hasMinPrice, ok := readNonNegativeIntQuery(c, "min_price")
	if !ok {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "min_price must be a non-negative integer", nil)
		return
	}
	maxPrice, hasMaxPrice, ok := readNonNegativeIntQuery(c, "max_price")
	if !ok {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "max_price must be a non-negative integer", nil)
		return
	}
	if hasMinPrice && hasMaxPrice && minPrice > maxPrice {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "min_price must be less than or equal to max_price", nil)
		return
	}
	if hasMinPrice {
		args = append(args, minPrice)
		where = append(where, fmt.Sprintf("p.price >= $%d", len(args)))
	}
	if hasMaxPrice {
		args = append(args, maxPrice)
		where = append(where, fmt.Sprintf("p.price <= $%d", len(args)))
	}

	if search != "" {
		args = append(args, "%"+search+"%")
		idx := len(args)
		where = append(where, fmt.Sprintf("(p.name ILIKE $%d OR p.description ILIKE $%d)", idx, idx))
	}

	var categoryID string
	if categorySlug != "" {
		row := s.deps.DB.QueryRowContext(c.Request.Context(), `
SELECT id::text
FROM categories
WHERE shop_id = $1 AND slug = $2 AND is_active = TRUE
`, shop.ID, categorySlug)
		if err := row.Scan(&categoryID); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				httpapi.OK(c, gin.H{
					"products":   []productListItem{},
					"pagination": gin.H{"page": page, "limit": limit, "total": 0, "total_pages": 0},
				})
				return
			}
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to resolve category", map[string]interface{}{"error": err.Error()})
			return
		}
		args = append(args, categoryID)
		where = append(where, fmt.Sprintf("p.category_id = $%d", len(args)))
	}

	whereSQL := strings.Join(where, " AND ")

	var total int
	countQuery := fmt.Sprintf(`
SELECT COUNT(*)
FROM products p
LEFT JOIN categories c ON c.id = p.category_id AND c.shop_id = p.shop_id
WHERE %s
`, whereSQL)
	if err := s.deps.DB.QueryRowContext(c.Request.Context(), countQuery, args...).Scan(&total); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to count products", map[string]interface{}{"error": err.Error()})
		return
	}

	totalPages := 0
	if total > 0 {
		totalPages = int(math.Ceil(float64(total) / float64(limit)))
	}

	argsWithPage := append([]interface{}{}, args...)
	argsWithPage = append(argsWithPage, limit, offset)
	limitIdx := len(argsWithPage) - 1
	offsetIdx := len(argsWithPage)

	listQuery := fmt.Sprintf(`
SELECT
  p.id::text, p.name, p.slug, p.price, COALESCE(p.compare_price, 0), p.images::text, p.stock, p.is_active,
  COALESCE(c.id::text, ''), COALESCE(c.name, ''), COALESCE(c.slug, '')
FROM products p
LEFT JOIN categories c ON c.id = p.category_id AND c.shop_id = p.shop_id
WHERE %s
ORDER BY %s
LIMIT $%d OFFSET $%d
`, whereSQL, orderBy, limitIdx, offsetIdx)

	rows, err := s.deps.DB.QueryContext(c.Request.Context(), listQuery, argsWithPage...)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to list products", map[string]interface{}{"error": err.Error()})
		return
	}
	defer rows.Close()

	products := make([]productListItem, 0)
	for rows.Next() {
		var item productListItem
		var imagesText string
		var categoryID, categoryName, categorySlug string
		if err := rows.Scan(&item.ID, &item.Name, &item.Slug, &item.Price, &item.ComparePrice, &imagesText, &item.Stock, &item.IsActive, &categoryID, &categoryName, &categorySlug); err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to scan product", map[string]interface{}{"error": err.Error()})
			return
		}

		item.Images = []string{}
		if imagesText != "" {
			_ = json.Unmarshal([]byte(imagesText), &item.Images)
		}

		if categoryID != "" {
			item.CategoryID = categoryID
			item.Category = map[string]interface{}{
				"id":   categoryID,
				"name": categoryName,
				"slug": categorySlug,
			}
		}

		products = append(products, item)
	}
	if err := rows.Err(); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to list products", map[string]interface{}{"error": err.Error()})
		return
	}

	httpapi.OK(c, gin.H{
		"products": products,
		"pagination": gin.H{
			"page":        page,
			"limit":       limit,
			"total":       total,
			"total_pages": totalPages,
		},
	})
}

func (s *Server) SearchProducts(c *gin.Context) {
	if strings.TrimSpace(c.Query("q")) == "" && strings.TrimSpace(c.Query("search")) == "" {
		httpapi.OK(c, gin.H{
			"products":   []productListItem{},
			"pagination": gin.H{"page": 1, "limit": 0, "total": 0, "total_pages": 0},
		})
		return
	}
	s.ListProducts(c)
}

func (s *Server) GetProduct(c *gin.Context) {
	shop, err := s.getActiveShopBySlug(c.Request.Context(), c.Param("slug"))
	if err != nil {
		httpapi.Respond(c, err)
		return
	}

	productSlug := c.Param("productSlug")

	row := s.deps.DB.QueryRowContext(c.Request.Context(), `
SELECT
  p.id::text, p.name, p.slug, COALESCE(p.description, ''), p.price, COALESCE(p.compare_price, 0),
  p.images::text, p.stock, p.low_stock_threshold, p.sku, p.is_active, p.hide_when_out_of_stock,
  p.attributes::text,
  COALESCE(c.id::text, ''), COALESCE(c.name, ''), COALESCE(c.slug, '')
FROM products p
LEFT JOIN categories c ON c.id = p.category_id AND c.shop_id = p.shop_id
WHERE p.shop_id = $1
  AND p.slug = $2
  AND p.is_active = TRUE
  AND (p.hide_when_out_of_stock = FALSE OR p.stock > 0)
LIMIT 1
`, shop.ID, productSlug)

	var (
		productID, name, slug, description     string
		price, comparePrice                    int
		imagesText                             string
		stock, lowStockThreshold               int
		sku                                    sql.NullString
		isActive                               bool
		hideWhenOutOfStock                     bool
		attributesText                         string
		categoryID, categoryName, categorySlug string
	)
	if err := row.Scan(
		&productID, &name, &slug, &description, &price, &comparePrice,
		&imagesText, &stock, &lowStockThreshold, &sku, &isActive, &hideWhenOutOfStock,
		&attributesText,
		&categoryID, &categoryName, &categorySlug,
	); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			httpapi.Fail(c, http.StatusNotFound, "PRODUCT_NOT_FOUND", "product not found", nil)
			return
		}
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load product", map[string]interface{}{"error": err.Error()})
		return
	}

	images := []string{}
	if imagesText != "" {
		_ = json.Unmarshal([]byte(imagesText), &images)
	}

	attributes := map[string]interface{}{}
	if attributesText != "" {
		_ = json.Unmarshal([]byte(attributesText), &attributes)
	}

	resp := gin.H{
		"id":                     productID,
		"name":                   name,
		"slug":                   slug,
		"description":            description,
		"price":                  price,
		"compare_price":          comparePrice,
		"images":                 images,
		"stock":                  stock,
		"low_stock_threshold":    lowStockThreshold,
		"sku":                    sku.String,
		"category_id":            categoryID,
		"is_active":              isActive,
		"hide_when_out_of_stock": hideWhenOutOfStock,
		"attributes":             attributes,
	}
	if categoryID != "" {
		resp["category"] = gin.H{"id": categoryID, "name": categoryName, "slug": categorySlug}
	}

	httpapi.OK(c, resp)
}

type categoryWithProductsResponse struct {
	Category categoryItem      `json:"category"`
	Products []productListItem `json:"products"`
}

func (s *Server) GetCategoryWithProducts(c *gin.Context) {
	shop, err := s.getActiveShopBySlug(c.Request.Context(), c.Param("slug"))
	if err != nil {
		httpapi.Respond(c, err)
		return
	}

	categorySlug := c.Param("categorySlug")

	var category categoryItem
	row := s.deps.DB.QueryRowContext(c.Request.Context(), `
SELECT id::text, COALESCE(parent_id::text, ''), name, slug, COALESCE(image_url, ''), sort_order, is_active
FROM categories
WHERE shop_id = $1 AND slug = $2 AND is_active = TRUE
LIMIT 1
`, shop.ID, categorySlug)
	if err := row.Scan(&category.ID, &category.ParentID, &category.Name, &category.Slug, &category.ImageURL, &category.SortOrder, &category.IsActive); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			httpapi.Fail(c, http.StatusNotFound, "CATEGORY_NOT_FOUND", "category not found", nil)
			return
		}
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load category", map[string]interface{}{"error": err.Error()})
		return
	}

	page := clampInt(readIntQuery(c, "page", 1), 1, 10_000)
	limit := clampInt(readIntQuery(c, "limit", 20), 1, 100)
	offset := (page - 1) * limit

	rows, err := s.deps.DB.QueryContext(c.Request.Context(), `
SELECT
  p.id::text, p.name, p.slug, p.price, COALESCE(p.compare_price, 0), p.images::text, p.stock, p.is_active
FROM products p
WHERE p.shop_id = $1
  AND p.category_id = $2
  AND p.is_active = TRUE
  AND (p.hide_when_out_of_stock = FALSE OR p.stock > 0)
ORDER BY p.created_at DESC
LIMIT $3 OFFSET $4
`, shop.ID, category.ID, limit, offset)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to list category products", map[string]interface{}{"error": err.Error()})
		return
	}
	defer rows.Close()

	products := make([]productListItem, 0)
	for rows.Next() {
		var item productListItem
		var imagesText string
		if err := rows.Scan(&item.ID, &item.Name, &item.Slug, &item.Price, &item.ComparePrice, &imagesText, &item.Stock, &item.IsActive); err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to scan product", map[string]interface{}{"error": err.Error()})
			return
		}
		item.Images = []string{}
		if imagesText != "" {
			_ = json.Unmarshal([]byte(imagesText), &item.Images)
		}
		item.CategoryID = category.ID
		products = append(products, item)
	}
	if err := rows.Err(); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to list category products", map[string]interface{}{"error": err.Error()})
		return
	}

	httpapi.OK(c, categoryWithProductsResponse{
		Category: category,
		Products: products,
	})
}

// getActiveShopBySlug returns an error that httpapi.Respond can write as it is:
// 404 for a missing or inactive shop, 500 for a database failure.
func (s *Server) getActiveShopBySlug(ctx context.Context, slug string) (shopRow, error) {
	notFound := httpapi.NewError(http.StatusNotFound, "SHOP_NOT_FOUND", "shop not found", nil)
	slug = strings.TrimSpace(slug)
	if slug == "" {
		return shopRow{}, notFound
	}

	row := s.deps.DB.QueryRowContext(ctx, `
SELECT id::text, name, slug, COALESCE(city, ''), COALESCE(address, ''), COALESCE(pincode, ''), COALESCE(whatsapp_number, ''),
       COALESCE(settings::text, '')
FROM shops
WHERE slug = $1 AND is_active = TRUE
LIMIT 1
`, slug)

	var shop shopRow
	var settingsText string
	if err := row.Scan(&shop.ID, &shop.Name, &shop.Slug, &shop.City, &shop.Address, &shop.Pincode, &shop.WhatsappNumber, &settingsText); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return shopRow{}, notFound
		}
		return shopRow{}, httpapi.DBError("failed to load shop", err)
	}
	shop.SettingsJSON = []byte(settingsText)
	return shop, nil
}

func readIntQuery(c *gin.Context, key string, fallback int) int {
	raw := strings.TrimSpace(c.Query(key))
	if raw == "" {
		return fallback
	}
	v, err := strconv.Atoi(raw)
	if err != nil {
		return fallback
	}
	return v
}

func readNonNegativeIntQuery(c *gin.Context, key string) (value int, present bool, ok bool) {
	raw := strings.TrimSpace(c.Query(key))
	if raw == "" {
		return 0, false, true
	}
	v, err := strconv.Atoi(raw)
	if err != nil || v < 0 {
		return 0, true, false
	}
	return v, true, true
}

func clampInt(v, min, max int) int {
	if v < min {
		return min
	}
	if v > max {
		return max
	}
	return v
}

func readBoolQuery(c *gin.Context, key string, fallback bool) bool {
	raw := strings.TrimSpace(c.Query(key))
	if raw == "" {
		return fallback
	}
	switch strings.ToLower(raw) {
	case "1", "true", "yes", "y", "on":
		return true
	case "0", "false", "no", "n", "off":
		return false
	default:
		return fallback
	}
}
