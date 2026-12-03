package api

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"ecommerce/backend/internal/httpapi"
	"ecommerce/backend/internal/middleware"

	"github.com/gin-gonic/gin"
)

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
SELECT o.id::text, o.order_number, o.status, o.cancel_reason, o.total, o.payment_method, o.payment_status, o.delivery_method,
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
		ID             string  `json:"id"`
		OrderNumber    string  `json:"order_number"`
		Status         string  `json:"status"`
		CancelReason   *string `json:"cancel_reason"`
		Total          int     `json:"total"`
		PaymentMethod  string  `json:"payment_method"`
		PaymentStatus  string  `json:"payment_status"`
		DeliveryMethod string  `json:"delivery_method"`
		GuestName      string  `json:"guest_name,omitempty"`
		GuestPhone     string  `json:"guest_phone,omitempty"`
		CustomerName   string  `json:"customer_name"`
		CustomerPhone  string  `json:"customer_phone"`
		CustomerEmail  string  `json:"customer_email"`
		ItemCount      int     `json:"item_count"`
		CreatedAt      string  `json:"created_at"`
	}

	out := make([]order, 0)
	for rows.Next() {
		var o order
		var createdAt time.Time
		var cancelReason sql.NullString
		if err := rows.Scan(&o.ID, &o.OrderNumber, &o.Status, &cancelReason, &o.Total, &o.PaymentMethod, &o.PaymentStatus, &o.DeliveryMethod, &o.GuestName, &o.GuestPhone, &o.ItemCount, &createdAt, &o.CustomerName, &o.CustomerPhone, &o.CustomerEmail); err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to scan order", map[string]interface{}{"error": err.Error()})
			return
		}
		if normalized, ok := normalizeIndianMobile10(o.CustomerPhone); ok {
			o.CustomerPhone = normalized
		}
		o.CancelReason = nullableString(cancelReason)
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
  o.id::text, o.order_number, o.status, o.cancel_reason,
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
		cancelReason                                                      sql.NullString
		createdAt                                                         time.Time
	)
	if err := row.Scan(&orderID, &orderNumber, &status, &cancelReason, &subtotal, &discount, &deliveryCharge, &total, &paymentMethod, &paymentStatus, &deliveryMethod, &shippingAddressText, &notes, &guestName, &guestPhone, &createdAt, &customerName, &customerPhone, &customerEmail); err != nil {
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
		"cancel_reason":    nullableString(cancelReason),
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

	if req.Status == orderStatusCancelled && paymentStatus == "paid" {
		httpapi.Fail(c, http.StatusBadRequest, "STATUS_NOT_ALLOWED", "paid orders cannot be cancelled without a refund workflow", map[string]interface{}{
			"payment_status": paymentStatus,
		})
		return
	}
	if req.Status == orderStatusNotCollected && paymentStatus == "paid" {
		httpapi.Fail(c, http.StatusBadRequest, "STATUS_NOT_ALLOWED", "paid orders cannot be marked not collected without a refund workflow", map[string]interface{}{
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

	if orderStatusRestoresStock(req.Status) {
		if err := restoreOrderStockTx(ctx, tx, orderID, shopID); err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to restore stock", map[string]interface{}{"error": err.Error()})
			return
		}
	}

	if req.Status == orderStatusCancelled {
		_, err = tx.ExecContext(ctx, `UPDATE orders SET status = $1, cancel_reason = $2, updated_at = NOW() WHERE id = $3 AND shop_id = $4`, req.Status, cancelReasonShop, orderID, shopID)
	} else {
		_, err = tx.ExecContext(ctx, `UPDATE orders SET status = $1, updated_at = NOW() WHERE id = $2 AND shop_id = $3`, req.Status, orderID, shopID)
	}
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to update status", map[string]interface{}{"error": err.Error()})
		return
	}

	if err := s.audit(c, tx, shopID, "admin.order.status_update", "order", orderID, map[string]interface{}{
		"from":            current,
		"to":              req.Status,
		"delivery_method": deliveryMethod,
	}); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to write audit log", map[string]interface{}{"error": err.Error()})
		return
	}
	if err := tx.Commit(); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to commit", map[string]interface{}{"error": err.Error()})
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
	if status == orderStatusCancelled {
		httpapi.Fail(c, http.StatusBadRequest, "STATUS_NOT_ALLOWED", "cannot mark a cancelled order as paid", map[string]interface{}{
			"status": status,
		})
		return
	}
	// The goods went back to stock, so there is nothing to be paid for.
	if status == orderStatusNotCollected {
		httpapi.Fail(c, http.StatusBadRequest, "STATUS_NOT_ALLOWED", "cannot mark a not collected order as paid", map[string]interface{}{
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

	if err := s.audit(c, tx, shopID, "admin.order.mark_paid", "order", orderID, map[string]interface{}{
		"from":       "pending",
		"to":         "paid",
		"method":     paymentMethod,
		"amount":     amount,
		"payment_id": paymentID,
	}); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to write audit log", map[string]interface{}{"error": err.Error()})
		return
	}
	if err := tx.Commit(); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to commit", map[string]interface{}{"error": err.Error()})
		return
	}

	httpapi.OK(c, gin.H{"id": orderID, "payment_status": "paid", "payment_id": paymentID})
}
