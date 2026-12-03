package api

import (
	"context"
	"database/sql"
	"net/http"
	"time"

	"ecommerce/backend/internal/httpapi"
	"ecommerce/backend/internal/middleware"

	"github.com/gin-gonic/gin"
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
  COALESCE(SUM(total) FILTER (WHERE created_at >= DATE_TRUNC('day', NOW() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata' AND status NOT IN ('cancelled', 'not_collected')), 0)::int,
  COUNT(*) FILTER (WHERE status IN ('pending', 'confirmed', 'processing'))::int,
  COUNT(*) FILTER (WHERE created_at >= DATE_TRUNC('week', NOW() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata')::int,
  COUNT(*) FILTER (WHERE created_at >= DATE_TRUNC('month', NOW() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata')::int,
  COALESCE(SUM(total) FILTER (WHERE created_at >= DATE_TRUNC('week', NOW() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata' AND status NOT IN ('cancelled', 'not_collected')), 0)::int,
  COALESCE(SUM(total) FILTER (WHERE created_at >= DATE_TRUNC('month', NOW() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata' AND status NOT IN ('cancelled', 'not_collected')), 0)::int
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
SELECT o.id::text, o.order_number, o.status, o.cancel_reason, o.total, o.payment_method, o.payment_status, o.delivery_method,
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
		var cancelReason sql.NullString
		var createdAt time.Time
		var total int
		if err := rows.Scan(&id, &orderNumber, &status, &cancelReason, &total, &paymentMethod, &paymentStatus, &deliveryMethod, &guestName, &guestPhone, &createdAt, &customerName, &customerPhone, &customerEmail); err != nil {
			return nil, err
		}
		if normalized, ok := normalizeIndianMobile10(customerPhone); ok {
			customerPhone = normalized
		}
		out = append(out, gin.H{
			"id":              id,
			"order_number":    orderNumber,
			"status":          status,
			"cancel_reason":   nullableString(cancelReason),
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
