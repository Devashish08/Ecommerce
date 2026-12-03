package api

import (
	"database/sql"
	"fmt"
	"net/http"
	"net/mail"
	"regexp"
	"strings"

	"ecommerce/backend/internal/httpapi"
	"ecommerce/backend/internal/middleware"

	"github.com/gin-gonic/gin"
)

// --- Public inquiries ---

type createInquiryRequest struct {
	Name      string `json:"name"`
	Phone     string `json:"phone"`
	Email     string `json:"email"`
	Message   string `json:"message"`
	ProductID string `json:"product_id"`
}

const (
	maxInquiryNameChars    = 120
	maxInquiryEmailChars   = 254
	maxInquiryMessageChars = 1000
)

func (s *Server) CreateInquiry(c *gin.Context) {
	shop, err := s.getActiveShopBySlug(c.Request.Context(), c.Param("slug"))
	if err != nil {
		httpapi.Respond(c, err)
		return
	}

	var req createInquiryRequest
	if !bindJSON(c, &req) {
		return
	}

	req.Name = strings.TrimSpace(req.Name)
	req.Phone = strings.TrimSpace(req.Phone)
	req.Email = strings.TrimSpace(req.Email)
	req.Message = strings.TrimSpace(req.Message)
	req.ProductID = strings.TrimSpace(req.ProductID)

	if req.Name == "" || req.Phone == "" || req.Message == "" {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "name, phone and message are required", nil)
		return
	}
	if len([]rune(req.Name)) > maxInquiryNameChars {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "name is too long", nil)
		return
	}
	if len([]rune(req.Email)) > maxInquiryEmailChars {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "email is too long", nil)
		return
	}
	if req.Email != "" {
		addr, err := mail.ParseAddress(req.Email)
		if err != nil || addr.Address != req.Email {
			httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid email", nil)
			return
		}
	}
	if len([]rune(req.Message)) > maxInquiryMessageChars {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "message is too long", nil)
		return
	}

	phone10, ok := normalizeIndianMobile10(req.Phone)
	if !ok {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid phone", nil)
		return
	}
	req.Phone = phone10

	if req.ProductID != "" {
		if !isUUID(req.ProductID) {
			httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid product_id", nil)
			return
		}
		var ok bool
		row := s.deps.DB.QueryRowContext(c.Request.Context(), `
SELECT EXISTS (
  SELECT 1
  FROM products
  WHERE id = $1 AND shop_id = $2 AND is_active = TRUE
)
`, req.ProductID, shop.ID)
		if err := row.Scan(&ok); err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to validate product_id", map[string]interface{}{"error": err.Error()})
			return
		}
		if !ok {
			httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "product_id not found in this shop", nil)
			return
		}
	}

	var id string
	row := s.deps.DB.QueryRowContext(c.Request.Context(), `
INSERT INTO inquiries (shop_id, name, phone, email, message, product_id)
VALUES ($1, $2, $3, NULLIF($4, ''), $5, NULLIF($6, '')::uuid)
RETURNING id::text
`, shop.ID, req.Name, req.Phone, req.Email, req.Message, req.ProductID)
	if err := row.Scan(&id); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to create inquiry", map[string]interface{}{"error": err.Error()})
		return
	}

	httpapi.OK(c, gin.H{"id": id})
}

// --- Admin customers ---

func (s *Server) AdminListCustomers(c *gin.Context) {
	shopID, ok := middleware.ShopID(c)
	if !ok {
		httpapi.Fail(c, http.StatusForbidden, "FORBIDDEN", "shop context missing", nil)
		return
	}

	page := clampInt(readIntQuery(c, "page", 1), 1, 10000)
	limit := clampInt(readIntQuery(c, "limit", 50), 1, 100)
	offset := (page - 1) * limit

	args := []interface{}{shopID}
	searchWhere := ""
	search := strings.TrimSpace(c.Query("search"))
	if search != "" {
		args = append(args, "%"+search+"%")
		placeholder := fmt.Sprintf("$%d", len(args))
		searchWhere = fmt.Sprintf("WHERE (name ILIKE %s OR phone ILIKE %s OR email ILIKE %s)", placeholder, placeholder, placeholder)
	}

	customersCTE := `
WITH customers AS (
  SELECT
    u.id::text AS customer_id,
    COALESCE(u.name, '') AS name,
    COALESCE(u.phone, '') AS phone,
    COALESCE(u.email, '') AS email,
    COUNT(*)::int AS orders_count,
    COALESCE(SUM(o.total), 0)::int AS total_spent,
    MAX(o.created_at) AS last_order_at,
    FALSE AS is_guest
  FROM orders o
  JOIN users u ON u.id = o.user_id
  WHERE o.shop_id = $1
  GROUP BY u.id, u.name, u.phone, u.email
  UNION ALL
  SELECT
    ('guest:' || o.guest_phone) AS customer_id,
    COALESCE(o.guest_name, '') AS name,
    COALESCE(o.guest_phone, '') AS phone,
    '' AS email,
    COUNT(*)::int AS orders_count,
    COALESCE(SUM(o.total), 0)::int AS total_spent,
    MAX(o.created_at) AS last_order_at,
    TRUE AS is_guest
  FROM orders o
  WHERE o.shop_id = $1
    AND o.user_id IS NULL
    AND COALESCE(o.guest_phone, '') <> ''
  GROUP BY o.guest_phone, o.guest_name
)
`

	var total int
	countQuery := fmt.Sprintf("%s SELECT COUNT(*) FROM customers %s", customersCTE, searchWhere)
	if err := s.deps.DB.QueryRowContext(c.Request.Context(), countQuery, args...).Scan(&total); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to count customers", map[string]interface{}{"error": err.Error()})
		return
	}

	queryArgs := append(append([]interface{}{}, args...), limit, offset)
	limitPlaceholder := fmt.Sprintf("$%d", len(queryArgs)-1)
	offsetPlaceholder := fmt.Sprintf("$%d", len(queryArgs))

	rows, err := s.deps.DB.QueryContext(c.Request.Context(), fmt.Sprintf(`
%s
SELECT customer_id, name, phone, email, orders_count, total_spent, last_order_at::text, is_guest
FROM customers
%s
ORDER BY last_order_at DESC
LIMIT %s OFFSET %s
`, customersCTE, searchWhere, limitPlaceholder, offsetPlaceholder), queryArgs...)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to list customers", map[string]interface{}{"error": err.Error()})
		return
	}
	defer rows.Close()

	type customer struct {
		ID          string `json:"id"`
		Name        string `json:"name"`
		Phone       string `json:"phone"`
		Email       string `json:"email,omitempty"`
		OrdersCount int    `json:"orders_count"`
		TotalSpent  int    `json:"total_spent"`
		LastOrderAt string `json:"last_order_at"`
		IsGuest     bool   `json:"is_guest"`
	}

	out := make([]customer, 0)
	for rows.Next() {
		var item customer
		if err := rows.Scan(&item.ID, &item.Name, &item.Phone, &item.Email, &item.OrdersCount, &item.TotalSpent, &item.LastOrderAt, &item.IsGuest); err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to scan customer", map[string]interface{}{"error": err.Error()})
			return
		}
		out = append(out, item)
	}
	if err := rows.Err(); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to list customers", map[string]interface{}{"error": err.Error()})
		return
	}

	totalPages := 0
	if total > 0 {
		totalPages = (total + limit - 1) / limit
	}

	httpapi.OK(c, gin.H{
		"customers": out,
		"pagination": gin.H{
			"page":        page,
			"limit":       limit,
			"total":       total,
			"total_pages": totalPages,
		},
	})
}

func (s *Server) AdminGetCustomerOrders(c *gin.Context) {
	shopID, ok := middleware.ShopID(c)
	if !ok {
		httpapi.Fail(c, http.StatusForbidden, "FORBIDDEN", "shop context missing", nil)
		return
	}

	customerID := strings.TrimSpace(c.Param("id"))
	if customerID == "" {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "customer id is required", nil)
		return
	}

	ctx := c.Request.Context()

	type order struct {
		ID           string  `json:"id"`
		OrderNumber  string  `json:"order_number"`
		Status       string  `json:"status"`
		CancelReason *string `json:"cancel_reason"`
		Total        int     `json:"total"`
		CreatedAt    string  `json:"created_at"`
	}

	var rows *sql.Rows
	var err error

	if strings.HasPrefix(customerID, "guest:") {
		phone := strings.TrimSpace(strings.TrimPrefix(customerID, "guest:"))
		phone10, ok := normalizeIndianMobile10(phone)
		if !ok {
			httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "guest customer id must include a valid phone", nil)
			return
		}
		rows, err = s.deps.DB.QueryContext(ctx, `
SELECT id::text, order_number, status, cancel_reason, total, created_at::text
FROM orders
WHERE shop_id = $1
  AND user_id IS NULL
  AND guest_phone = $2
ORDER BY created_at DESC
LIMIT 200
`, shopID, phone10)
	} else {
		if !isUUID(customerID) {
			httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "customer id must be a UUID or guest:<phone>", nil)
			return
		}
		rows, err = s.deps.DB.QueryContext(ctx, `
SELECT id::text, order_number, status, cancel_reason, total, created_at::text
FROM orders
WHERE shop_id = $1
  AND user_id = $2
ORDER BY created_at DESC
LIMIT 200
`, shopID, customerID)
	}
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to list customer orders", map[string]interface{}{"error": err.Error()})
		return
	}
	defer rows.Close()

	out := make([]order, 0)
	for rows.Next() {
		var o order
		var cancelReason sql.NullString
		if err := rows.Scan(&o.ID, &o.OrderNumber, &o.Status, &cancelReason, &o.Total, &o.CreatedAt); err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to scan order", map[string]interface{}{"error": err.Error()})
			return
		}
		o.CancelReason = nullableString(cancelReason)
		out = append(out, o)
	}
	if err := rows.Err(); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to list customer orders", map[string]interface{}{"error": err.Error()})
		return
	}

	httpapi.OK(c, gin.H{"orders": out})
}

// --- Admin inquiries ---

func (s *Server) AdminListInquiries(c *gin.Context) {
	shopID, ok := middleware.ShopID(c)
	if !ok {
		httpapi.Fail(c, http.StatusForbidden, "FORBIDDEN", "shop context missing", nil)
		return
	}

	rows, err := s.deps.DB.QueryContext(c.Request.Context(), `
SELECT id::text, name, phone, COALESCE(email, ''), message, COALESCE(product_id::text, ''), status, created_at::text
FROM inquiries
WHERE shop_id = $1
ORDER BY created_at DESC
LIMIT 500
`, shopID)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to list inquiries", map[string]interface{}{"error": err.Error()})
		return
	}
	defer rows.Close()

	type inquiry struct {
		ID        string `json:"id"`
		Name      string `json:"name"`
		Phone     string `json:"phone"`
		Email     string `json:"email,omitempty"`
		Message   string `json:"message"`
		ProductID string `json:"product_id,omitempty"`
		Status    string `json:"status"`
		CreatedAt string `json:"created_at"`
	}

	out := make([]inquiry, 0)
	for rows.Next() {
		var it inquiry
		if err := rows.Scan(&it.ID, &it.Name, &it.Phone, &it.Email, &it.Message, &it.ProductID, &it.Status, &it.CreatedAt); err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to scan inquiry", map[string]interface{}{"error": err.Error()})
			return
		}
		out = append(out, it)
	}
	if err := rows.Err(); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to list inquiries", map[string]interface{}{"error": err.Error()})
		return
	}

	httpapi.OK(c, gin.H{"inquiries": out})
}

type inquiryStatusPayload struct {
	Status string `json:"status"`
}

func (s *Server) AdminUpdateInquiryStatus(c *gin.Context) {
	shopID, ok := middleware.ShopID(c)
	if !ok {
		httpapi.Fail(c, http.StatusForbidden, "FORBIDDEN", "shop context missing", nil)
		return
	}

	inquiryID, ok := requireUUIDParam(c, "id")
	if !ok {
		return
	}
	if inquiryID == "" {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "inquiry id is required", nil)
		return
	}

	var req inquiryStatusPayload
	if !bindJSON(c, &req) {
		return
	}
	req.Status = strings.ToLower(strings.TrimSpace(req.Status))
	switch req.Status {
	case "new", "contacted", "closed":
	default:
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid status", nil)
		return
	}

	ctx := c.Request.Context()
	var previousStatus string
	txErr := s.withTx(ctx, func(tx *sql.Tx) error {
		row := tx.QueryRowContext(ctx, `
WITH target AS (
  SELECT status
  FROM inquiries
  WHERE id = $2 AND shop_id = $3
),
updated AS (
  UPDATE inquiries
  SET status = $1
  WHERE id = $2 AND shop_id = $3
  RETURNING id
)
SELECT target.status
FROM target
JOIN updated ON TRUE
`, req.Status, inquiryID, shopID)
		if err := row.Scan(&previousStatus); err != nil {
			if err == sql.ErrNoRows {
				return httpapi.NewError(http.StatusNotFound, "INQUIRY_NOT_FOUND", "inquiry not found", nil)
			}
			return httpapi.DBError("failed to update inquiry", err)
		}

		if err := s.audit(c, tx, shopID, "admin.inquiry.status_update", "inquiry", inquiryID, map[string]interface{}{
			"from": previousStatus,
			"to":   req.Status,
		}); err != nil {
			return httpapi.DBError("failed to write audit log", err)
		}
		return nil
	})
	if txErr != nil {
		httpapi.Respond(c, txErr)
		return
	}

	httpapi.OK(c, gin.H{"id": inquiryID, "status": req.Status})
}

var uuidRe = regexp.MustCompile(`^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$`)

func isUUID(s string) bool {
	return uuidRe.MatchString(strings.ToLower(s))
}
