package api

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	"ecommerce/backend/internal/httpapi"
	"ecommerce/backend/internal/middleware"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgconn"
)

func (s *Server) AdminDashboard(c *gin.Context) {
	shopID, ok := middleware.ShopID(c)
	if !ok {
		httpapi.Fail(c, http.StatusForbidden, "FORBIDDEN", "shop context missing", nil)
		return
	}

	ctx := c.Request.Context()

	var ordersToday, revenueToday, pending, ordersThisWeek, ordersThisMonth, revenueThisWeek, revenueThisMonth int
	if err := s.deps.DB.QueryRowContext(ctx, `
SELECT
  COUNT(*) FILTER (WHERE created_at >= DATE_TRUNC('day', NOW() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata')::int,
  COALESCE(SUM(total) FILTER (WHERE created_at >= DATE_TRUNC('day', NOW() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata' AND status <> 'cancelled'), 0)::int,
  COUNT(*) FILTER (WHERE status IN ('pending', 'confirmed', 'processing'))::int,
  COUNT(*) FILTER (WHERE created_at >= DATE_TRUNC('week', NOW() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata')::int,
  COUNT(*) FILTER (WHERE created_at >= DATE_TRUNC('month', NOW() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata')::int,
  COALESCE(SUM(total) FILTER (WHERE created_at >= DATE_TRUNC('week', NOW() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata' AND status <> 'cancelled'), 0)::int,
  COALESCE(SUM(total) FILTER (WHERE created_at >= DATE_TRUNC('month', NOW() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata' AND status <> 'cancelled'), 0)::int
FROM orders
WHERE shop_id = $1
`, shopID).Scan(&ordersToday, &revenueToday, &pending, &ordersThisWeek, &ordersThisMonth, &revenueThisWeek, &revenueThisMonth); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load dashboard", map[string]interface{}{"error": err.Error()})
		return
	}

	var totalProducts, lowStock int
	if err := s.deps.DB.QueryRowContext(ctx, `
SELECT
  COUNT(*) FILTER (WHERE is_active = TRUE)::int,
  COUNT(*) FILTER (WHERE is_active = TRUE AND stock <= low_stock_threshold)::int
FROM products
WHERE shop_id = $1
`, shopID).Scan(&totalProducts, &lowStock); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load dashboard", map[string]interface{}{"error": err.Error()})
		return
	}

	var totalCustomers int
	if err := s.deps.DB.QueryRowContext(ctx, `
SELECT ((
  SELECT COUNT(DISTINCT user_id)
  FROM orders
  WHERE shop_id = $1 AND user_id IS NOT NULL
) + (
  SELECT COUNT(DISTINCT guest_phone)
  FROM orders
  WHERE shop_id = $1 AND user_id IS NULL AND COALESCE(guest_phone, '') <> ''
))::int
`, shopID).Scan(&totalCustomers); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load dashboard", map[string]interface{}{"error": err.Error()})
		return
	}

	recentOrders, err := s.adminDashboardRecentOrders(ctx, shopID)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load dashboard", map[string]interface{}{"error": err.Error()})
		return
	}

	lowStockProducts, err := s.adminDashboardLowStockProducts(ctx, shopID)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load dashboard", map[string]interface{}{"error": err.Error()})
		return
	}

	httpapi.OK(c, gin.H{
		"orders_today":       ordersToday,
		"revenue_today":      revenueToday,
		"pending_orders":     pending,
		"low_stock_count":    lowStock,
		"orders_this_week":   ordersThisWeek,
		"orders_this_month":  ordersThisMonth,
		"revenue_this_week":  revenueThisWeek,
		"revenue_this_month": revenueThisMonth,
		"total_products":     totalProducts,
		"total_customers":    totalCustomers,
		"recent_orders":      recentOrders,
		"low_stock_products": lowStockProducts,
		"shop_id":            shopID,
		"operational":        s.deps.Metrics.Snapshot(),
		"generated_at_utc":   time.Now().UTC().Format(time.RFC3339),
	})
}

func (s *Server) adminDashboardRecentOrders(ctx context.Context, shopID string) ([]gin.H, error) {
	rows, err := s.deps.DB.QueryContext(ctx, `
SELECT o.id::text, o.order_number, o.status, o.total, o.payment_method, o.payment_status, o.delivery_method,
       COALESCE(o.guest_name, ''), COALESCE(o.guest_phone, ''), o.created_at,
       `+orderCustomerColumns+`
FROM orders o
LEFT JOIN users u ON u.id = o.user_id
WHERE o.shop_id = $1
ORDER BY o.created_at DESC
LIMIT 5
`, shopID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]gin.H, 0)
	for rows.Next() {
		var id, orderNumber, status, paymentMethod, paymentStatus, deliveryMethod, guestName, guestPhone string
		var customerName, customerPhone, customerEmail string
		var createdAt time.Time
		var total int
		if err := rows.Scan(&id, &orderNumber, &status, &total, &paymentMethod, &paymentStatus, &deliveryMethod, &guestName, &guestPhone, &createdAt, &customerName, &customerPhone, &customerEmail); err != nil {
			return nil, err
		}
		if normalized, ok := normalizeIndianMobile10(customerPhone); ok {
			customerPhone = normalized
		}
		out = append(out, gin.H{
			"id":              id,
			"order_number":    orderNumber,
			"status":          status,
			"total":           total,
			"payment_method":  paymentMethod,
			"payment_status":  paymentStatus,
			"delivery_method": deliveryMethod,
			"guest_name":      guestName,
			"guest_phone":     guestPhone,
			"customer_name":   customerName,
			"customer_phone":  customerPhone,
			"customer_email":  customerEmail,
			"created_at":      createdAt.UTC().Format(time.RFC3339),
		})
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	return out, nil
}

func (s *Server) adminDashboardLowStockProducts(ctx context.Context, shopID string) ([]gin.H, error) {
	rows, err := s.deps.DB.QueryContext(ctx, `
SELECT id::text, COALESCE(category_id::text, ''), name, slug, COALESCE(description, ''),
       price, COALESCE(compare_price, 0), images::text, stock, low_stock_threshold,
       COALESCE(sku, ''), is_active, hide_when_out_of_stock, attributes::text,
       created_at::text, updated_at::text
FROM products
WHERE shop_id = $1
  AND is_active = TRUE
  AND stock <= low_stock_threshold
ORDER BY stock ASC, updated_at DESC
LIMIT 5
`, shopID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]gin.H, 0)
	for rows.Next() {
		p, err := scanAdminProduct(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, gin.H{
			"id":                     p.ID,
			"category_id":            p.CategoryID,
			"name":                   p.Name,
			"slug":                   p.Slug,
			"description":            p.Description,
			"price":                  p.Price,
			"compare_price":          p.ComparePrice,
			"images":                 p.Images,
			"stock":                  p.Stock,
			"low_stock_threshold":    p.LowStockThreshold,
			"sku":                    p.SKU,
			"is_active":              p.IsActive,
			"hide_when_out_of_stock": p.HideWhenOutOfStock,
			"attributes":             p.Attributes,
			"created_at":             p.CreatedAt,
			"updated_at":             p.UpdatedAt,
		})
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	return out, nil
}

// --- Products ---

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

	var id string
	row := s.deps.DB.QueryRowContext(c.Request.Context(), `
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
			httpapi.Fail(c, http.StatusConflict, "PRODUCT_SLUG_EXISTS", "product slug already exists in this shop", nil)
			return
		}
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to create product", map[string]interface{}{"error": err.Error()})
		return
	}
	if err := s.audit(c, shopID, "admin.product.create", "product", id, map[string]interface{}{
		"category_id": req.CategoryID,
		"slug":        req.Slug,
		"is_active":   isActive,
	}); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to write audit log", map[string]interface{}{"error": err.Error()})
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

	res, err := s.deps.DB.ExecContext(c.Request.Context(), `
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
			httpapi.Fail(c, http.StatusConflict, "PRODUCT_SLUG_EXISTS", "product slug already exists in this shop", nil)
			return
		}
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to update product", map[string]interface{}{"error": err.Error()})
		return
	}
	affected, _ := res.RowsAffected()
	if affected == 0 {
		var exists bool
		if err := s.deps.DB.QueryRowContext(c.Request.Context(), `
SELECT EXISTS (SELECT 1 FROM products WHERE id = $1 AND shop_id = $2)
`, productID, shopID).Scan(&exists); err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to verify product stock", map[string]interface{}{"error": err.Error()})
			return
		}
		if !exists {
			httpapi.Fail(c, http.StatusNotFound, "PRODUCT_NOT_FOUND", "product not found", nil)
			return
		}
		httpapi.Fail(c, http.StatusConflict, "PRODUCT_STOCK_CHANGED", "stock changed while this product was open; reload the product and try again", nil)
		return
	}
	if err := s.audit(c, shopID, "admin.product.update", "product", productID, map[string]interface{}{
		"category_id": req.CategoryID,
		"slug":        req.Slug,
		"is_active":   isActive,
	}); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to write audit log", map[string]interface{}{"error": err.Error()})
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

	res, err := s.deps.DB.ExecContext(c.Request.Context(), `
UPDATE products
SET is_active = FALSE, updated_at = NOW()
WHERE id = $1 AND shop_id = $2
`, productID, shopID)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to delete product", map[string]interface{}{"error": err.Error()})
		return
	}
	affected, _ := res.RowsAffected()
	if affected == 0 {
		httpapi.Fail(c, http.StatusNotFound, "PRODUCT_NOT_FOUND", "product not found", nil)
		return
	}
	if err := s.audit(c, shopID, "admin.product.deactivate", "product", productID, nil); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to write audit log", map[string]interface{}{"error": err.Error()})
		return
	}

	httpapi.OK(c, gin.H{"id": productID})
}

// --- Categories ---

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

	row := s.deps.DB.QueryRowContext(c.Request.Context(), `
INSERT INTO categories (shop_id, parent_id, name, slug, image_url, sort_order, is_active)
VALUES ($1, NULLIF($2, '')::uuid, $3, $4, NULLIF($5, ''), $6, $7)
RETURNING id::text, COALESCE(parent_id::text, ''), name, slug, COALESCE(image_url, ''), sort_order, is_active,
          created_at::text, updated_at::text
`, shopID, req.ParentID, req.Name, req.Slug, req.ImageURL, req.SortOrder, isActive)
	category, err := scanAdminCategory(row)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to create category", map[string]interface{}{"error": err.Error()})
		return
	}
	if err := s.audit(c, shopID, "admin.category.create", "category", category.ID, map[string]interface{}{
		"slug":      category.Slug,
		"parent_id": category.ParentID,
		"is_active": category.IsActive,
	}); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to write audit log", map[string]interface{}{"error": err.Error()})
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

	row := s.deps.DB.QueryRowContext(c.Request.Context(), `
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
	category, err := scanAdminCategory(row)
	if errors.Is(err, sql.ErrNoRows) {
		httpapi.Fail(c, http.StatusNotFound, "CATEGORY_NOT_FOUND", "category not found", nil)
		return
	}
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to update category", map[string]interface{}{"error": err.Error()})
		return
	}
	if err := s.audit(c, shopID, "admin.category.update", "category", categoryID, map[string]interface{}{
		"slug":      category.Slug,
		"parent_id": category.ParentID,
		"is_active": category.IsActive,
	}); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to write audit log", map[string]interface{}{"error": err.Error()})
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

	row := s.deps.DB.QueryRowContext(c.Request.Context(), `
UPDATE categories
SET is_active = FALSE, updated_at = NOW()
WHERE id = $1 AND shop_id = $2
RETURNING id::text, COALESCE(parent_id::text, ''), name, slug, COALESCE(image_url, ''), sort_order, is_active,
          created_at::text, updated_at::text
`, categoryID, shopID)
	category, err := scanAdminCategory(row)
	if errors.Is(err, sql.ErrNoRows) {
		httpapi.Fail(c, http.StatusNotFound, "CATEGORY_NOT_FOUND", "category not found", nil)
		return
	}
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to delete category", map[string]interface{}{"error": err.Error()})
		return
	}
	if err := s.audit(c, shopID, "admin.category.deactivate", "category", categoryID, nil); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to write audit log", map[string]interface{}{"error": err.Error()})
		return
	}

	httpapi.OK(c, category)
}

// --- Orders ---

// Snapshot contact wins; historical orders fall back to existing contact data.
// All consumers use orders o LEFT JOIN users u and scope access by o.shop_id.
const orderCustomerColumns = `
COALESCE(NULLIF(o.contact_name, ''), NULLIF(o.shipping_address->>'name', ''), NULLIF(o.guest_name, ''), u.name, '') AS customer_name,
COALESCE(NULLIF(o.contact_phone, ''), NULLIF(o.shipping_address->>'phone', ''), NULLIF(o.guest_phone, ''), u.phone, '') AS customer_phone,
COALESCE(u.email, '') AS customer_email`

func (s *Server) AdminListOrders(c *gin.Context) {
	shopID, ok := middleware.ShopID(c)
	if !ok {
		httpapi.Fail(c, http.StatusForbidden, "FORBIDDEN", "shop context missing", nil)
		return
	}

	page := clampInt(readIntQuery(c, "page", 1), 1, 10000)
	limit := clampInt(readIntQuery(c, "limit", 50), 1, 100)
	offset := (page - 1) * limit

	status := strings.ToLower(strings.TrimSpace(c.Query("status")))
	startDate := strings.TrimSpace(c.Query("start_date"))
	endDate := strings.TrimSpace(c.Query("end_date"))

	where := []string{"o.shop_id = $1"}
	args := []interface{}{shopID}

	if status != "" && status != "all" {
		if !isKnownOrderStatus(status) {
			httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid status", nil)
			return
		}
		args = append(args, status)
		where = append(where, fmt.Sprintf("o.status = $%d", len(args)))
	}

	if startDate != "" {
		if _, err := time.Parse("2006-01-02", startDate); err != nil {
			httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid start_date", nil)
			return
		}
		args = append(args, startDate)
		where = append(where, fmt.Sprintf("o.created_at >= $%d::date::timestamp AT TIME ZONE 'Asia/Kolkata'", len(args)))
	}

	if endDate != "" {
		if _, err := time.Parse("2006-01-02", endDate); err != nil {
			httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid end_date", nil)
			return
		}
		args = append(args, endDate)
		where = append(where, fmt.Sprintf("o.created_at < ($%d::date + INTERVAL '1 day') AT TIME ZONE 'Asia/Kolkata'", len(args)))
	}

	whereSQL := strings.Join(where, " AND ")

	var total int
	countQuery := fmt.Sprintf("SELECT COUNT(*) FROM orders o WHERE %s", whereSQL)
	if err := s.deps.DB.QueryRowContext(c.Request.Context(), countQuery, args...).Scan(&total); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to count orders", map[string]interface{}{"error": err.Error()})
		return
	}

	queryArgs := append(append([]interface{}{}, args...), limit, offset)
	limitPlaceholder := fmt.Sprintf("$%d", len(queryArgs)-1)
	offsetPlaceholder := fmt.Sprintf("$%d", len(queryArgs))
	query := fmt.Sprintf(`
SELECT o.id::text, o.order_number, o.status, o.total, o.payment_method, o.payment_status, o.delivery_method,
       COALESCE(o.guest_name, ''), COALESCE(o.guest_phone, ''),
       COALESCE((SELECT SUM(oi.quantity)::int FROM order_items oi WHERE oi.order_id = o.id), 0) AS item_count,
       o.created_at,
       `+orderCustomerColumns+`
FROM orders o
LEFT JOIN users u ON u.id = o.user_id
WHERE %s
ORDER BY o.created_at DESC
LIMIT %s OFFSET %s
`, whereSQL, limitPlaceholder, offsetPlaceholder)

	rows, err := s.deps.DB.QueryContext(c.Request.Context(), query, queryArgs...)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to list orders", map[string]interface{}{"error": err.Error()})
		return
	}
	defer rows.Close()

	type order struct {
		ID             string `json:"id"`
		OrderNumber    string `json:"order_number"`
		Status         string `json:"status"`
		Total          int    `json:"total"`
		PaymentMethod  string `json:"payment_method"`
		PaymentStatus  string `json:"payment_status"`
		DeliveryMethod string `json:"delivery_method"`
		GuestName      string `json:"guest_name,omitempty"`
		GuestPhone     string `json:"guest_phone,omitempty"`
		CustomerName   string `json:"customer_name"`
		CustomerPhone  string `json:"customer_phone"`
		CustomerEmail  string `json:"customer_email"`
		ItemCount      int    `json:"item_count"`
		CreatedAt      string `json:"created_at"`
	}

	out := make([]order, 0)
	for rows.Next() {
		var o order
		var createdAt time.Time
		if err := rows.Scan(&o.ID, &o.OrderNumber, &o.Status, &o.Total, &o.PaymentMethod, &o.PaymentStatus, &o.DeliveryMethod, &o.GuestName, &o.GuestPhone, &o.ItemCount, &createdAt, &o.CustomerName, &o.CustomerPhone, &o.CustomerEmail); err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to scan order", map[string]interface{}{"error": err.Error()})
			return
		}
		if normalized, ok := normalizeIndianMobile10(o.CustomerPhone); ok {
			o.CustomerPhone = normalized
		}
		o.CreatedAt = createdAt.UTC().Format(time.RFC3339)
		out = append(out, o)
	}
	if err := rows.Err(); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to list orders", map[string]interface{}{"error": err.Error()})
		return
	}

	totalPages := 0
	if total > 0 {
		totalPages = (total + limit - 1) / limit
	}

	httpapi.OK(c, gin.H{
		"orders": out,
		"pagination": gin.H{
			"page":        page,
			"limit":       limit,
			"total":       total,
			"total_pages": totalPages,
		},
	})
}

func (s *Server) AdminGetOrder(c *gin.Context) {
	shopID, ok := middleware.ShopID(c)
	if !ok {
		httpapi.Fail(c, http.StatusForbidden, "FORBIDDEN", "shop context missing", nil)
		return
	}

	orderID, ok := requireUUIDParam(c, "id")
	if !ok {
		return
	}
	if orderID == "" || !isUUID(orderID) {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid order id", nil)
		return
	}

	row := s.deps.DB.QueryRowContext(c.Request.Context(), `
SELECT
  o.id::text, o.order_number, o.status,
  o.subtotal, o.discount, o.delivery_charge, o.total,
  o.payment_method, o.payment_status, o.delivery_method,
  COALESCE(o.shipping_address::text, ''), COALESCE(o.notes, ''),
  COALESCE(o.guest_name, ''), COALESCE(o.guest_phone, ''),
  o.created_at,
  `+orderCustomerColumns+`
FROM orders o
LEFT JOIN users u ON u.id = o.user_id
WHERE o.id = $1 AND o.shop_id = $2
LIMIT 1
`, orderID, shopID)

	var (
		orderNumber, status, paymentMethod, paymentStatus, deliveryMethod string
		subtotal, discount, deliveryCharge, total                         int
		shippingAddressText, notes, guestName, guestPhone                 string
		customerName, customerPhone, customerEmail                        string
		createdAt                                                         time.Time
	)
	if err := row.Scan(&orderID, &orderNumber, &status, &subtotal, &discount, &deliveryCharge, &total, &paymentMethod, &paymentStatus, &deliveryMethod, &shippingAddressText, &notes, &guestName, &guestPhone, &createdAt, &customerName, &customerPhone, &customerEmail); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			httpapi.Fail(c, http.StatusNotFound, "ORDER_NOT_FOUND", "order not found", nil)
			return
		}
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load order", map[string]interface{}{"error": err.Error()})
		return
	}
	if normalized, ok := normalizeIndianMobile10(customerPhone); ok {
		customerPhone = normalized
	}

	shippingAddress := map[string]interface{}{}
	if shippingAddressText != "" {
		_ = json.Unmarshal([]byte(shippingAddressText), &shippingAddress)
	}

	items, err := s.loadOrderItems(c.Request.Context(), orderID)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load order items", map[string]interface{}{"error": err.Error()})
		return
	}

	httpapi.OK(c, gin.H{
		"id":               orderID,
		"order_number":     orderNumber,
		"status":           status,
		"subtotal":         subtotal,
		"discount":         discount,
		"delivery_charge":  deliveryCharge,
		"total":            total,
		"payment_method":   paymentMethod,
		"payment_status":   paymentStatus,
		"delivery_method":  deliveryMethod,
		"shipping_address": shippingAddress,
		"notes":            notes,
		"guest_name":       guestName,
		"guest_phone":      guestPhone,
		"customer_name":    customerName,
		"customer_phone":   customerPhone,
		"customer_email":   customerEmail,
		"items":            items,
		"created_at":       createdAt.UTC().Format(time.RFC3339),
	})
}

type adminOrderStatusPayload struct {
	Status string `json:"status"`
}

func (s *Server) AdminUpdateOrderStatus(c *gin.Context) {
	shopID, ok := middleware.ShopID(c)
	if !ok {
		httpapi.Fail(c, http.StatusForbidden, "FORBIDDEN", "shop context missing", nil)
		return
	}

	orderID, ok := requireUUIDParam(c, "id")
	if !ok {
		return
	}
	if orderID == "" || !isUUID(orderID) {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid order id", nil)
		return
	}

	var req adminOrderStatusPayload
	if !bindJSON(c, &req) {
		return
	}
	req.Status = strings.ToLower(strings.TrimSpace(req.Status))
	if req.Status == "" {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "status is required", nil)
		return
	}

	ctx := c.Request.Context()
	tx, err := s.deps.DB.BeginTx(ctx, &sql.TxOptions{})
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to start transaction", map[string]interface{}{"error": err.Error()})
		return
	}
	defer func() { _ = tx.Rollback() }()

	var current, deliveryMethod, paymentStatus string
	row := tx.QueryRowContext(ctx, `
SELECT status, delivery_method, payment_status
FROM orders
WHERE id = $1 AND shop_id = $2
FOR UPDATE
`, orderID, shopID)
	if err := row.Scan(&current, &deliveryMethod, &paymentStatus); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			httpapi.Fail(c, http.StatusNotFound, "ORDER_NOT_FOUND", "order not found", nil)
			return
		}
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load order", map[string]interface{}{"error": err.Error()})
		return
	}

	if current == req.Status {
		httpapi.OK(c, gin.H{"id": orderID, "status": current, "already": true})
		return
	}

	if req.Status == "cancelled" && paymentStatus == "paid" {
		httpapi.Fail(c, http.StatusBadRequest, "STATUS_NOT_ALLOWED", "paid orders cannot be cancelled without a refund workflow", map[string]interface{}{
			"payment_status": paymentStatus,
		})
		return
	}

	if !isAllowedStatusTransitionForDeliveryMethod(current, req.Status, deliveryMethod) {
		httpapi.Fail(c, http.StatusBadRequest, "STATUS_NOT_ALLOWED", "invalid status transition", map[string]interface{}{
			"delivery_method": deliveryMethod,
			"from":            current,
			"to":              req.Status,
		})
		return
	}

	// If cancelling, restore stock (same as customer cancellation).
	if req.Status == "cancelled" {
		if err := restoreOrderStockTx(ctx, tx, orderID, shopID); err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to restore stock", map[string]interface{}{"error": err.Error()})
			return
		}
	}

	if _, err := tx.ExecContext(ctx, `UPDATE orders SET status = $1, updated_at = NOW() WHERE id = $2 AND shop_id = $3`, req.Status, orderID, shopID); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to update status", map[string]interface{}{"error": err.Error()})
		return
	}

	if err := tx.Commit(); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to commit", map[string]interface{}{"error": err.Error()})
		return
	}
	if err := s.audit(c, shopID, "admin.order.status_update", "order", orderID, map[string]interface{}{
		"from":            current,
		"to":              req.Status,
		"delivery_method": deliveryMethod,
	}); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to write audit log", map[string]interface{}{"error": err.Error()})
		return
	}

	httpapi.OK(c, gin.H{"id": orderID, "status": req.Status})
}

func (s *Server) AdminMarkOrderPaid(c *gin.Context) {
	shopID, ok := middleware.ShopID(c)
	if !ok {
		httpapi.Fail(c, http.StatusForbidden, "FORBIDDEN", "shop context missing", nil)
		return
	}

	orderID, ok := requireUUIDParam(c, "id")
	if !ok {
		return
	}
	if orderID == "" || !isUUID(orderID) {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid order id", nil)
		return
	}

	ctx := c.Request.Context()
	tx, err := s.deps.DB.BeginTx(ctx, nil)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to start transaction", map[string]interface{}{"error": err.Error()})
		return
	}
	defer func() { _ = tx.Rollback() }()

	var status, paymentStatus, paymentMethod string
	var amount int
	row := tx.QueryRowContext(ctx, `
SELECT status, payment_status, payment_method, total
FROM orders
WHERE id = $1 AND shop_id = $2
FOR UPDATE
`, orderID, shopID)
	if err := row.Scan(&status, &paymentStatus, &paymentMethod, &amount); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			httpapi.Fail(c, http.StatusNotFound, "ORDER_NOT_FOUND", "order not found", nil)
			return
		}
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load order", map[string]interface{}{"error": err.Error()})
		return
	}
	if status == "cancelled" {
		httpapi.Fail(c, http.StatusBadRequest, "STATUS_NOT_ALLOWED", "cannot mark a cancelled order as paid", map[string]interface{}{
			"status": status,
		})
		return
	}
	if paymentStatus == "paid" {
		httpapi.OK(c, gin.H{"id": orderID, "payment_status": "paid", "already_paid": true})
		return
	}

	res, err := tx.ExecContext(ctx, `
	UPDATE orders
	SET payment_status = 'paid', updated_at = NOW()
	WHERE id = $1 AND shop_id = $2 AND payment_status = 'pending'
`, orderID, shopID)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to mark paid", map[string]interface{}{"error": err.Error()})
		return
	}
	affected, _ := res.RowsAffected()
	if affected == 0 {
		httpapi.Fail(c, http.StatusNotFound, "ORDER_NOT_FOUND", "order not found", nil)
		return
	}

	user, _ := middleware.CurrentUser(c)
	metadataJSON, err := json.Marshal(map[string]interface{}{
		"source": "admin_mark_paid",
	})
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "SERVER_ERROR", "failed to encode payment metadata", map[string]interface{}{"error": err.Error()})
		return
	}

	var paymentID string
	if err := tx.QueryRowContext(ctx, `
INSERT INTO payments (
  order_id,
  shop_id,
  method,
  status,
  amount,
  collected_by_user_id,
  collected_at,
  metadata
)
VALUES ($1, $2, $3, 'paid', $4, NULLIF($5, '')::uuid, NOW(), $6::jsonb)
RETURNING id::text
`, orderID, shopID, paymentMethod, amount, user.ID, string(metadataJSON)).Scan(&paymentID); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to record payment collection", map[string]interface{}{"error": err.Error()})
		return
	}

	if err := tx.Commit(); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to commit", map[string]interface{}{"error": err.Error()})
		return
	}
	if err := s.audit(c, shopID, "admin.order.mark_paid", "order", orderID, map[string]interface{}{
		"from":       "pending",
		"to":         "paid",
		"method":     paymentMethod,
		"amount":     amount,
		"payment_id": paymentID,
	}); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to write audit log", map[string]interface{}{"error": err.Error()})
		return
	}

	httpapi.OK(c, gin.H{"id": orderID, "payment_status": "paid", "payment_id": paymentID})
}

// --- Settings ---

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

// --- Super Admin ---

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
	if err := normalizeAdminShopSettings(req.Settings); err != nil {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", err.Error(), nil)
		return
	}
	settingsJSON, _ := json.Marshal(req.Settings)

	var id string
	row := s.deps.DB.QueryRowContext(c.Request.Context(), `
INSERT INTO shops (name, slug, city, address, pincode, whatsapp_number, settings, is_active)
VALUES ($1, $2, NULLIF($3, ''), NULLIF($4, ''), NULLIF($5, ''), NULLIF($6, ''), $7::jsonb, $8)
RETURNING id::text
`, req.Name, req.Slug, req.City, req.Address, req.Pincode, req.WhatsappNumber, string(settingsJSON), isActive)
	if err := row.Scan(&id); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to create shop", map[string]interface{}{"error": err.Error()})
		return
	}
	if err := s.audit(c, "", "super.shop.create", "shop", id, map[string]interface{}{
		"slug":      req.Slug,
		"is_active": isActive,
	}); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to write audit log", map[string]interface{}{"error": err.Error()})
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

	if err := normalizeAdminShopSettings(req.Settings); err != nil {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", err.Error(), nil)
		return
	}

	var settingsAny interface{} = nil
	if req.Settings != nil {
		settingsJSON, _ := json.Marshal(req.Settings)
		settingsAny = string(settingsJSON)
	}

	var isActiveAny interface{} = nil
	if req.IsActive != nil {
		isActiveAny = *req.IsActive
	}

	res, err := s.deps.DB.ExecContext(c.Request.Context(), `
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
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to update shop", map[string]interface{}{"error": err.Error()})
		return
	}
	affected, _ := res.RowsAffected()
	if affected == 0 {
		httpapi.Fail(c, http.StatusNotFound, "SHOP_NOT_FOUND", "shop not found", nil)
		return
	}
	if err := s.audit(c, shopID, "super.shop.update", "shop", shopID, map[string]interface{}{
		"slug": req.Slug,
	}); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to write audit log", map[string]interface{}{"error": err.Error()})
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

	if err := tx.Commit(); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to commit", map[string]interface{}{"error": err.Error()})
		return
	}
	if err := s.audit(c, req.ShopID, "super.shop_user."+req.Action, "shop_user", req.ShopID+":"+req.UserID, map[string]interface{}{
		"shop_id": req.ShopID,
		"user_id": req.UserID,
		"action":  req.Action,
	}); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to write audit log", map[string]interface{}{"error": err.Error()})
		return
	}

	httpapi.OK(c, gin.H{"ok": true})
}

// --- helpers ---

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

func isKnownOrderStatus(status string) bool {
	switch status {
	case "pending", "confirmed", "processing", "ready", "shipped", "out_for_delivery", "delivered", "cancelled":
		return true
	default:
		return false
	}
}

func isAllowedStatusTransitionForDeliveryMethod(from, to, deliveryMethod string) bool {
	if from == to {
		return true
	}

	if to == "cancelled" {
		return from == "pending" || from == "confirmed" || from == "processing"
	}

	var allowed map[string]map[string]bool
	switch deliveryMethod {
	case "pickup":
		allowed = map[string]map[string]bool{
			"pending":    {"confirmed": true},
			"confirmed":  {"processing": true},
			"processing": {"ready": true},
			"ready":      {"delivered": true},
		}
	case "delivery":
		allowed = map[string]map[string]bool{
			"pending":          {"confirmed": true},
			"confirmed":        {"processing": true},
			"processing":       {"shipped": true},
			"shipped":          {"out_for_delivery": true},
			"out_for_delivery": {"delivered": true},
		}
	default:
		return false
	}

	if next, ok := allowed[from]; ok {
		return next[to]
	}
	return false
}

func restoreOrderStockTx(ctx context.Context, tx *sql.Tx, orderID, shopID string) error {
	rows, err := tx.QueryContext(ctx, `
SELECT product_id::text, quantity
FROM order_items
WHERE order_id = $1
`, orderID)
	if err != nil {
		return err
	}
	defer rows.Close()

	type item struct {
		ProductID string
		Quantity  int
	}
	var items []item
	for rows.Next() {
		var it item
		if err := rows.Scan(&it.ProductID, &it.Quantity); err != nil {
			return err
		}
		items = append(items, it)
	}
	if err := rows.Err(); err != nil {
		return err
	}

	for _, it := range items {
		if _, err := tx.ExecContext(ctx, `
UPDATE products
SET stock = stock + $1, updated_at = NOW()
WHERE id = $2 AND shop_id = $3
`, it.Quantity, it.ProductID, shopID); err != nil {
			return err
		}
	}

	return nil
}

var slugRe = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)

func isValidSlug(slug string) bool {
	return slugRe.MatchString(slug)
}

var reservedShopSlugs = map[string]struct{}{
	"admin":    {},
	"auth":     {},
	"account":  {},
	"api":      {},
	"cart":     {},
	"checkout": {},
}

func isReservedShopSlug(slug string) bool {
	_, ok := reservedShopSlugs[strings.ToLower(strings.TrimSpace(slug))]
	return ok
}

var slugCleanupRe = regexp.MustCompile(`[^a-z0-9]+`)

func slugify(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	s = slugCleanupRe.ReplaceAllString(s, "-")
	s = strings.Trim(s, "-")
	return s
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
