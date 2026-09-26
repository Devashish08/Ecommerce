package api

import (
	"cmp"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"sort"
	"strings"
	"time"

	"ecommerce/backend/internal/httpapi"
	"ecommerce/backend/internal/middleware"

	"github.com/gin-gonic/gin"
)

type cartProduct struct {
	ID           string   `json:"id"`
	Name         string   `json:"name"`
	Slug         string   `json:"slug"`
	Price        int      `json:"price"`
	ComparePrice int      `json:"compare_price,omitempty"`
	Images       []string `json:"images"`
	Stock        int      `json:"stock"`
}

type cartItem struct {
	ID        string      `json:"id"`
	Product   cartProduct `json:"product"`
	Quantity  int         `json:"quantity"`
	LineTotal int         `json:"line_total"`
}

type cartResponse struct {
	ID       string     `json:"id,omitempty"`
	Items    []cartItem `json:"items"`
	Subtotal int        `json:"subtotal"`
}

const (
	maxOrderNameChars    = 120
	maxOrderAddressChars = 240
	maxOrderNotesChars   = 500
)

func (s *Server) GetCart(c *gin.Context) {
	shop, err := s.getActiveShopBySlug(c.Request.Context(), c.Param("slug"))
	if err != nil {
		httpapi.Fail(c, http.StatusNotFound, "SHOP_NOT_FOUND", "shop not found", nil)
		return
	}

	identity, err := s.cartIdentity(c)
	if err != nil {
		httpapi.Fail(c, http.StatusBadRequest, "BAD_REQUEST", err.Error(), nil)
		return
	}

	cartID, found, err := s.findCartID(c.Request.Context(), shop.ID, identity)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load cart", map[string]interface{}{"error": err.Error()})
		return
	}
	if !found {
		httpapi.OK(c, cartResponse{Items: []cartItem{}, Subtotal: 0})
		return
	}

	cart, err := s.loadCart(c.Request.Context(), cartID)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load cart", map[string]interface{}{"error": err.Error()})
		return
	}
	httpapi.OK(c, cart)
}

type addToCartRequest struct {
	ProductID string `json:"product_id"`
	Quantity  int    `json:"quantity"`
}

func (s *Server) AddToCart(c *gin.Context) {
	shop, err := s.getActiveShopBySlug(c.Request.Context(), c.Param("slug"))
	if err != nil {
		httpapi.Fail(c, http.StatusNotFound, "SHOP_NOT_FOUND", "shop not found", nil)
		return
	}

	var req addToCartRequest
	if !bindJSON(c, &req) {
		return
	}
	req.ProductID = strings.TrimSpace(req.ProductID)
	if req.ProductID == "" || !isUUID(req.ProductID) {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid product_id", nil)
		return
	}
	if req.Quantity <= 0 {
		req.Quantity = 1
	}
	if req.Quantity > 99 {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "quantity too large", nil)
		return
	}

	identity, err := s.cartIdentity(c)
	if err != nil {
		httpapi.Fail(c, http.StatusBadRequest, "BAD_REQUEST", err.Error(), nil)
		return
	}

	ctx := c.Request.Context()
	tx, err := s.deps.DB.BeginTx(ctx, &sql.TxOptions{})
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to start transaction", map[string]interface{}{"error": err.Error()})
		return
	}
	defer func() { _ = tx.Rollback() }()

	cartID, err := s.getOrCreateCartIDTx(ctx, tx, shop.ID, identity)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to get cart", map[string]interface{}{"error": err.Error()})
		return
	}

	if err := lockCartTx(ctx, tx, cartID, shop.ID); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to lock cart", map[string]interface{}{"error": err.Error()})
		return
	}

	var stock int
	productRow := tx.QueryRowContext(ctx, `
	SELECT stock
	FROM products
WHERE id = $1 AND shop_id = $2 AND is_active = TRUE
FOR UPDATE
`, req.ProductID, shop.ID)
	if err := productRow.Scan(&stock); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			httpapi.Fail(c, http.StatusNotFound, "PRODUCT_NOT_FOUND", "product not found", nil)
			return
		}
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load product", map[string]interface{}{"error": err.Error()})
		return
	}
	if stock <= 0 {
		httpapi.Fail(c, http.StatusBadRequest, "OUT_OF_STOCK", "product is out of stock", nil)
		return
	}

	var existingQty int
	existingRow := tx.QueryRowContext(ctx, `
SELECT quantity
FROM cart_items
WHERE cart_id = $1 AND product_id = $2
LIMIT 1
`, cartID, req.ProductID)
	if err := existingRow.Scan(&existingQty); err != nil {
		if !errors.Is(err, sql.ErrNoRows) {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load cart item", map[string]interface{}{"error": err.Error()})
			return
		}
		existingQty = 0
	}

	newQty := existingQty + req.Quantity
	if newQty > stock {
		httpapi.Fail(c, http.StatusBadRequest, "INSUFFICIENT_STOCK", "insufficient stock", map[string]interface{}{
			"available": stock,
		})
		return
	}

	if existingQty == 0 {
		_, err = tx.ExecContext(ctx, `
INSERT INTO cart_items (cart_id, product_id, quantity)
VALUES ($1, $2, $3)
`, cartID, req.ProductID, newQty)
	} else {
		_, err = tx.ExecContext(ctx, `
UPDATE cart_items
SET quantity = $1, updated_at = NOW()
WHERE cart_id = $2 AND product_id = $3
`, newQty, cartID, req.ProductID)
	}
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to update cart", map[string]interface{}{"error": err.Error()})
		return
	}

	if err := tx.Commit(); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to commit", map[string]interface{}{"error": err.Error()})
		return
	}

	cart, err := s.loadCart(ctx, cartID)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load cart", map[string]interface{}{"error": err.Error()})
		return
	}
	httpapi.OK(c, cart)
}

type updateCartItemRequest struct {
	Quantity int `json:"quantity"`
}

func (s *Server) UpdateCartItem(c *gin.Context) {
	shop, err := s.getActiveShopBySlug(c.Request.Context(), c.Param("slug"))
	if err != nil {
		httpapi.Fail(c, http.StatusNotFound, "SHOP_NOT_FOUND", "shop not found", nil)
		return
	}

	var req updateCartItemRequest
	if !bindJSON(c, &req) {
		return
	}
	if req.Quantity <= 0 {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "quantity must be > 0", nil)
		return
	}
	if req.Quantity > 99 {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "quantity too large", nil)
		return
	}

	identity, err := s.cartIdentity(c)
	if err != nil {
		httpapi.Fail(c, http.StatusBadRequest, "BAD_REQUEST", err.Error(), nil)
		return
	}

	ctx := c.Request.Context()
	tx, err := s.deps.DB.BeginTx(ctx, &sql.TxOptions{})
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to start transaction", map[string]interface{}{"error": err.Error()})
		return
	}
	defer func() { _ = tx.Rollback() }()

	cartID, err := s.getOrCreateCartIDTx(ctx, tx, shop.ID, identity)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to get cart", map[string]interface{}{"error": err.Error()})
		return
	}

	itemID, ok := requireUUIDParam(c, "itemId")
	if !ok {
		return
	}
	if itemID == "" || !isUUID(itemID) {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid itemId", nil)
		return
	}

	if err := lockCartTx(ctx, tx, cartID, shop.ID); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to lock cart", map[string]interface{}{"error": err.Error()})
		return
	}

	var productID string
	var stock int
	var isActive bool
	row := tx.QueryRowContext(ctx, `
	SELECT ci.product_id::text, p.stock, p.is_active
	FROM cart_items ci
	JOIN products p ON p.id = ci.product_id
	WHERE ci.id = $1 AND ci.cart_id = $2 AND p.shop_id = $3
	LIMIT 1
	`, itemID, cartID, shop.ID)
	if err := row.Scan(&productID, &stock, &isActive); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			httpapi.Fail(c, http.StatusNotFound, "CART_ITEM_NOT_FOUND", "cart item not found", nil)
			return
		}
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load cart item", map[string]interface{}{"error": err.Error()})
		return
	}

	if !isActive {
		httpapi.Fail(c, http.StatusBadRequest, "PRODUCT_NOT_AVAILABLE", "product is not available", map[string]interface{}{
			"product_id": productID,
		})
		return
	}

	if req.Quantity > stock {
		httpapi.Fail(c, http.StatusBadRequest, "INSUFFICIENT_STOCK", "insufficient stock", map[string]interface{}{
			"available": stock,
		})
		return
	}

	if _, err := tx.ExecContext(ctx, `
UPDATE cart_items
SET quantity = $1, updated_at = NOW()
WHERE id = $2 AND cart_id = $3
`, req.Quantity, itemID, cartID); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to update cart item", map[string]interface{}{"error": err.Error()})
		return
	}

	if err := tx.Commit(); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to commit", map[string]interface{}{"error": err.Error()})
		return
	}

	cart, err := s.loadCart(ctx, cartID)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load cart", map[string]interface{}{"error": err.Error()})
		return
	}
	httpapi.OK(c, cart)
}

func (s *Server) RemoveCartItem(c *gin.Context) {
	shop, err := s.getActiveShopBySlug(c.Request.Context(), c.Param("slug"))
	if err != nil {
		httpapi.Fail(c, http.StatusNotFound, "SHOP_NOT_FOUND", "shop not found", nil)
		return
	}

	identity, err := s.cartIdentity(c)
	if err != nil {
		httpapi.Fail(c, http.StatusBadRequest, "BAD_REQUEST", err.Error(), nil)
		return
	}

	ctx := c.Request.Context()

	itemID, ok := requireUUIDParam(c, "itemId")
	if !ok {
		return
	}
	if itemID == "" || !isUUID(itemID) {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid itemId", nil)
		return
	}

	tx, err := s.deps.DB.BeginTx(ctx, &sql.TxOptions{})
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to start transaction", map[string]interface{}{"error": err.Error()})
		return
	}
	defer func() { _ = tx.Rollback() }()

	cartID, found, err := s.findCartIDTx(ctx, tx, shop.ID, identity)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load cart", map[string]interface{}{"error": err.Error()})
		return
	}
	if !found {
		httpapi.OK(c, cartResponse{Items: []cartItem{}, Subtotal: 0})
		return
	}

	if err := lockCartTx(ctx, tx, cartID, shop.ID); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to lock cart", map[string]interface{}{"error": err.Error()})
		return
	}

	if _, err := tx.ExecContext(ctx, `DELETE FROM cart_items WHERE id = $1 AND cart_id = $2`, itemID, cartID); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to remove item", map[string]interface{}{"error": err.Error()})
		return
	}

	if err := tx.Commit(); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to commit", map[string]interface{}{"error": err.Error()})
		return
	}

	cart, err := s.loadCart(ctx, cartID)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load cart", map[string]interface{}{"error": err.Error()})
		return
	}
	httpapi.OK(c, cart)
}

func (s *Server) ClearCart(c *gin.Context) {
	shop, err := s.getActiveShopBySlug(c.Request.Context(), c.Param("slug"))
	if err != nil {
		httpapi.Fail(c, http.StatusNotFound, "SHOP_NOT_FOUND", "shop not found", nil)
		return
	}

	identity, err := s.cartIdentity(c)
	if err != nil {
		httpapi.Fail(c, http.StatusBadRequest, "BAD_REQUEST", err.Error(), nil)
		return
	}

	ctx := c.Request.Context()
	tx, err := s.deps.DB.BeginTx(ctx, &sql.TxOptions{})
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to start transaction", map[string]interface{}{"error": err.Error()})
		return
	}
	defer func() { _ = tx.Rollback() }()

	cartID, found, err := s.findCartIDTx(ctx, tx, shop.ID, identity)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load cart", map[string]interface{}{"error": err.Error()})
		return
	}
	if !found {
		httpapi.OK(c, cartResponse{Items: []cartItem{}, Subtotal: 0})
		return
	}

	if err := lockCartTx(ctx, tx, cartID, shop.ID); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to lock cart", map[string]interface{}{"error": err.Error()})
		return
	}

	if _, err := tx.ExecContext(ctx, `DELETE FROM cart_items WHERE cart_id = $1`, cartID); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to clear cart", map[string]interface{}{"error": err.Error()})
		return
	}

	if err := tx.Commit(); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to commit", map[string]interface{}{"error": err.Error()})
		return
	}

	httpapi.OK(c, cartResponse{ID: cartID, Items: []cartItem{}, Subtotal: 0})
}

type orderCreateRequest struct {
	ExpectedCart    *expectedCart          `json:"expected_cart"`
	DeliveryMethod  string                 `json:"delivery_method"` // pickup | delivery
	PaymentMethod   string                 `json:"payment_method"`  // cod | pay_at_store
	ShippingAddress map[string]interface{} `json:"shipping_address"`
	Notes           string                 `json:"notes"`
	GuestName       string                 `json:"guest_name"`
	GuestPhone      string                 `json:"guest_phone"`
	ContactName     string                 `json:"contact_name"`
	ContactPhone    string                 `json:"contact_phone"`
}

func (s *Server) CreateOrder(c *gin.Context) {
	shop, err := s.getActiveShopBySlug(c.Request.Context(), c.Param("slug"))
	if err != nil {
		httpapi.Fail(c, http.StatusNotFound, "SHOP_NOT_FOUND", "shop not found", nil)
		return
	}

	var req orderCreateRequest
	if !bindJSON(c, &req) {
		return
	}

	req.DeliveryMethod = strings.ToLower(strings.TrimSpace(req.DeliveryMethod))
	req.PaymentMethod = strings.ToLower(strings.TrimSpace(req.PaymentMethod))
	req.Notes = strings.TrimSpace(req.Notes)
	req.GuestName = strings.TrimSpace(req.GuestName)
	req.GuestPhone = strings.TrimSpace(req.GuestPhone)

	if len([]rune(req.Notes)) > maxOrderNotesChars {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "notes is too long", nil)
		return
	}

	if req.DeliveryMethod == "" {
		req.DeliveryMethod = "pickup"
	}
	if req.DeliveryMethod != "pickup" && req.DeliveryMethod != "delivery" {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "delivery_method must be pickup or delivery", nil)
		return
	}

	// MVP payment rules
	if req.DeliveryMethod == "delivery" && req.PaymentMethod != "cod" {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "delivery orders must use COD in MVP", nil)
		return
	}
	if req.DeliveryMethod == "pickup" && req.PaymentMethod == "" {
		req.PaymentMethod = "cod"
	}
	if req.PaymentMethod != "cod" && req.PaymentMethod != "pay_at_store" {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "payment_method must be cod or pay_at_store", nil)
		return
	}
	if req.DeliveryMethod == "delivery" && req.PaymentMethod == "pay_at_store" {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "pay_at_store is only valid for pickup", nil)
		return
	}

	user, hasUser := middleware.CurrentUser(c)
	identity, err := s.cartIdentity(c)
	if err != nil {
		httpapi.Fail(c, http.StatusBadRequest, "BAD_REQUEST", err.Error(), nil)
		return
	}

	if !hasUser {
		// Guest checkout requires contact details
		if req.GuestName == "" || req.GuestPhone == "" {
			httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "guest_name and guest_phone are required for guest checkout", nil)
			return
		}
		if len([]rune(req.GuestName)) > maxOrderNameChars {
			httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "guest_name is too long", nil)
			return
		}

		phone10, ok := normalizeIndianMobile10(req.GuestPhone)
		if !ok {
			httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid guest_phone", nil)
			return
		}
		req.GuestPhone = phone10
	}

	var normalizedShippingAddress map[string]interface{}
	if req.DeliveryMethod == "delivery" {
		normalizedShippingAddress, err = normalizeDeliveryShippingAddress(req.ShippingAddress)
		if err != nil {
			httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", err.Error(), nil)
			return
		}
		req.ShippingAddress = normalizedShippingAddress
	}

	name, phone := req.GuestName, req.GuestPhone
	if hasUser {
		name, phone = strings.TrimSpace(user.Name), user.Phone
	}
	req.ContactName = cmp.Or(strings.TrimSpace(req.ContactName), stringMapValue(normalizedShippingAddress, "name"), name)
	req.ContactPhone = cmp.Or(strings.TrimSpace(req.ContactPhone), stringMapValue(normalizedShippingAddress, "phone"), phone)
	if req.ContactName == "" || len([]rune(req.ContactName)) > maxOrderNameChars {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "contact_name is required and must be at most 120 characters", nil)
		return
	}
	contactPhone, validPhone := normalizeIndianMobile10(req.ContactPhone)
	if !validPhone {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "contact_phone must be a valid Indian mobile number", nil)
		return
	}
	req.ContactPhone = contactPhone

	guestAccessToken := ""
	guestAccessTokenHash := ""
	if !hasUser {
		token, hash, err := generateGuestOrderAccessToken()
		if err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "SERVER_ERROR", "failed to generate guest token", map[string]interface{}{"error": err.Error()})
			return
		}
		guestAccessToken = token
		guestAccessTokenHash = hash
	}

	// Fulfillment must be explicitly enabled and delivery areas configured.
	if err := s.validateShopFulfillment(shop, req.DeliveryMethod, req.ShippingAddress); err != nil {
		httpapi.Fail(c, http.StatusBadRequest, "DELIVERY_NOT_AVAILABLE", err.Error(), nil)
		return
	}

	ctx := c.Request.Context()
	tx, err := s.deps.DB.BeginTx(ctx, &sql.TxOptions{})
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to start transaction", map[string]interface{}{"error": err.Error()})
		return
	}
	defer func() { _ = tx.Rollback() }()

	cartID, found, err := s.findCartIDTx(ctx, tx, shop.ID, identity)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load cart", map[string]interface{}{"error": err.Error()})
		return
	}
	if !found {
		httpapi.Fail(c, http.StatusBadRequest, "EMPTY_CART", "cart is empty", nil)
		return
	}

	if err := lockCartTx(ctx, tx, cartID, shop.ID); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to lock cart", map[string]interface{}{"error": err.Error()})
		return
	}

	items, subtotal, err := s.loadCartItemsForOrderTx(ctx, tx, cartID, shop.ID)
	if err != nil {
		var invalid cartInvalidItemsError
		if errors.As(err, &invalid) {
			code := "INSUFFICIENT_STOCK"
			for _, it := range invalid.Items {
				if it.Reason != "insufficient_stock" {
					code = "CART_INVALID"
					break
				}
			}

			message := "cart has invalid items"
			if code == "INSUFFICIENT_STOCK" {
				message = "insufficient stock"
			}
			httpapi.Fail(c, http.StatusBadRequest, code, message, map[string]interface{}{
				"items": invalid.Items,
			})
			return
		}

		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load cart items", map[string]interface{}{
			"error": err.Error(),
		})
		return
	}
	if len(items) == 0 {
		httpapi.Fail(c, http.StatusBadRequest, "EMPTY_CART", "cart is empty", nil)
		return
	}

	discount := 0
	deliveryCharge := calculateDeliveryCharge(shop, subtotal, req.DeliveryMethod)
	total := subtotal - discount + deliveryCharge
	if !req.ExpectedCart.matches(items, total) {
		httpapi.Fail(c, http.StatusConflict, "CART_CHANGED", "Your cart or total changed. Review your cart before placing the order.", nil)
		return
	}

	orderSeq, err := nextOrderNumberTx(ctx, tx, shop.ID)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to generate order number", map[string]interface{}{"error": err.Error()})
		return
	}
	orderNumber := fmt.Sprintf("%06d", orderSeq)

	shippingAddressJSON := []byte("null")
	if req.DeliveryMethod == "delivery" {
		b, err := json.Marshal(normalizedShippingAddress)
		if err != nil {
			httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid shipping_address", nil)
			return
		}
		shippingAddressJSON = b
	}

	var userID interface{}
	if hasUser {
		userID = user.ID
	}

	var orderID string
	row := tx.QueryRowContext(ctx, `
INSERT INTO orders (
  shop_id, user_id, order_number, status,
  subtotal, discount, delivery_charge, total,
  payment_method, payment_status,
  delivery_method, shipping_address, notes,
  guest_name, guest_phone, guest_access_token_hash,
  contact_name, contact_phone,
  created_at, updated_at
)
VALUES (
  $1, $2::uuid, $3, 'pending',
  $4, $5, $6, $7,
  $8, 'pending',
  $9, $10::jsonb, NULLIF($11, ''),
  NULLIF($12, ''), NULLIF($13, ''), NULLIF($14, ''),
  $15, $16,
  NOW(), NOW()
)
RETURNING id::text
`, shop.ID, userID, orderNumber, subtotal, discount, deliveryCharge, total, req.PaymentMethod, req.DeliveryMethod, string(shippingAddressJSON), req.Notes, req.GuestName, req.GuestPhone, guestAccessTokenHash, req.ContactName, req.ContactPhone)
	if err := row.Scan(&orderID); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to create order", map[string]interface{}{"error": err.Error()})
		return
	}

	for _, it := range items {
		if _, err := tx.ExecContext(ctx, `
	INSERT INTO order_items (order_id, product_id, product_name_snapshot, quantity, unit_price_snapshot, total)
	VALUES ($1, $2, $3, $4, $5, $6)
	`, orderID, it.ProductID, it.ProductName, it.Quantity, it.UnitPrice, it.LineTotal); err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to create order items", map[string]interface{}{"error": err.Error()})
			return
		}
	}

	if productID, err := deductOrderStockTx(ctx, tx, items, shop.ID); err != nil {
		if errors.Is(err, errInsufficientStock) {
			httpapi.Fail(c, http.StatusBadRequest, "INSUFFICIENT_STOCK", "insufficient stock while placing order", map[string]interface{}{
				"product_id": productID,
			})
		} else {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to update stock", map[string]interface{}{
				"error":      err.Error(),
				"product_id": productID,
			})
		}
		return
	}

	// Clear cart
	if _, err := tx.ExecContext(ctx, `DELETE FROM cart_items WHERE cart_id = $1`, cartID); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to clear cart", map[string]interface{}{"error": err.Error()})
		return
	}

	if err := tx.Commit(); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to commit order", map[string]interface{}{"error": err.Error()})
		return
	}

	resp := gin.H{
		"id":              orderID,
		"shop_id":         shop.ID,
		"order_number":    orderNumber,
		"status":          "pending",
		"subtotal":        subtotal,
		"discount":        discount,
		"delivery_charge": deliveryCharge,
		"total":           total,
		"payment_method":  req.PaymentMethod,
		"payment_status":  "pending",
		"delivery_method": req.DeliveryMethod,
		"created_at":      time.Now().UTC().Format(time.RFC3339),
	}
	if guestAccessToken != "" {
		resp["guest_access_token"] = guestAccessToken
	}
	httpapi.OK(c, resp)
}

func (s *Server) ListMyOrders(c *gin.Context) {
	user, ok := middleware.CurrentUser(c)
	if !ok {
		httpapi.Fail(c, http.StatusUnauthorized, "UNAUTHORIZED", "not authenticated", nil)
		return
	}

	rows, err := s.deps.DB.QueryContext(c.Request.Context(), `
SELECT
  o.id::text, o.order_number, o.status, o.total, o.payment_method, o.payment_status, o.delivery_method,
  COALESCE((SELECT SUM(oi.quantity)::int FROM order_items oi WHERE oi.order_id = o.id), 0) AS item_count,
  o.created_at,
  s.slug, s.name
FROM orders o
JOIN shops s ON s.id = o.shop_id
WHERE o.user_id = $1
ORDER BY o.created_at DESC
LIMIT 200
`, user.ID)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to list orders", map[string]interface{}{"error": err.Error()})
		return
	}
	defer rows.Close()

	type orderListItem struct {
		ID             string `json:"id"`
		OrderNumber    string `json:"order_number"`
		Status         string `json:"status"`
		Total          int    `json:"total"`
		PaymentMethod  string `json:"payment_method"`
		PaymentStatus  string `json:"payment_status"`
		DeliveryMethod string `json:"delivery_method"`
		ItemCount      int    `json:"item_count"`
		CreatedAt      string `json:"created_at"`
		Shop           gin.H  `json:"shop"`
	}

	out := make([]orderListItem, 0)
	for rows.Next() {
		var item orderListItem
		var shopSlug, shopName string
		var createdAt time.Time
		if err := rows.Scan(&item.ID, &item.OrderNumber, &item.Status, &item.Total, &item.PaymentMethod, &item.PaymentStatus, &item.DeliveryMethod, &item.ItemCount, &createdAt, &shopSlug, &shopName); err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to scan order", map[string]interface{}{"error": err.Error()})
			return
		}
		item.CreatedAt = createdAt.UTC().Format(time.RFC3339)
		item.Shop = gin.H{"slug": shopSlug, "name": shopName}
		out = append(out, item)
	}
	if err := rows.Err(); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to list orders", map[string]interface{}{"error": err.Error()})
		return
	}

	httpapi.OK(c, gin.H{"orders": out})
}

func (s *Server) GetOrder(c *gin.Context) {
	orderID, ok := requireUUIDParam(c, "id")
	if !ok {
		return
	}
	if orderID == "" || !isUUID(orderID) {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid order id", nil)
		return
	}

	user, hasUser := middleware.CurrentUser(c)
	guestToken := strings.TrimSpace(c.GetHeader("X-Guest-Order-Token"))
	if guestToken == "" && s.deps.Config.Env != "production" {
		guestToken = strings.TrimSpace(c.Query("guest_token"))
		if guestToken != "" {
			slog.Warn("guest_token query parameter is deprecated; use X-Guest-Order-Token header")
		}
	}

	row := s.deps.DB.QueryRowContext(c.Request.Context(), `
SELECT
  o.id::text, o.shop_id::text, o.order_number, o.status,
  o.subtotal, o.discount, o.delivery_charge, o.total,
  o.payment_method, o.payment_status, o.delivery_method,
  COALESCE(o.shipping_address::text, ''), COALESCE(o.notes, ''),
  COALESCE(o.guest_name, ''), COALESCE(o.guest_phone, ''),
  COALESCE(o.guest_access_token_hash, ''),
  COALESCE(o.user_id::text, ''), o.created_at
FROM orders o
WHERE o.id = $1
LIMIT 1
`, orderID)

	var (
		shopID, orderNumber, status                               string
		subtotal, discount, deliveryCharge, total                 int
		paymentMethod, paymentStatus, deliveryMethod              string
		shippingAddressText, notes, gName, gPhone, guestTokenHash string
		userID                                                    string
		createdAt                                                 time.Time
	)
	if err := row.Scan(&orderID, &shopID, &orderNumber, &status, &subtotal, &discount, &deliveryCharge, &total, &paymentMethod, &paymentStatus, &deliveryMethod, &shippingAddressText, &notes, &gName, &gPhone, &guestTokenHash, &userID, &createdAt); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			httpapi.Fail(c, http.StatusNotFound, "ORDER_NOT_FOUND", "order not found", nil)
			return
		}
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load order", map[string]interface{}{"error": err.Error()})
		return
	}

	// Authorization: user must own the order; guest orders require token or OTP login.
	if userID != "" {
		if !hasUser || user.ID != userID {
			httpapi.Fail(c, http.StatusForbidden, "FORBIDDEN", "not allowed", nil)
			return
		}
	} else {
		if hasUser && phoneMatches(user.Phone, gPhone) {
			// ok
		} else if guestToken != "" && guestTokenHash != "" && tokenHashMatches(guestToken, guestTokenHash) {
			// ok
		} else {
			httpapi.Fail(c, http.StatusForbidden, "FORBIDDEN", "X-Guest-Order-Token header or login required to view this order", nil)
			return
		}

		// If the customer logs in with the same phone, attach the guest order to their account for future order history.
		if hasUser && phoneMatches(user.Phone, gPhone) {
			if _, err := s.deps.DB.ExecContext(c.Request.Context(), `
UPDATE orders
SET user_id = $1, updated_at = NOW()
WHERE id = $2 AND user_id IS NULL
`, user.ID, orderID); err != nil {
				slog.Warn("failed to attach guest order to user", "order_id", orderID, "user_id", user.ID, "error", err)
			}
		}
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
		"shop_id":          shopID,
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
		"guest_name":       gName,
		"guest_phone":      gPhone,
		"items":            items,
		"created_at":       createdAt.UTC().Format(time.RFC3339),
	})
}

func (s *Server) CancelOrder(c *gin.Context) {
	orderID, ok := requireUUIDParam(c, "id")
	if !ok {
		return
	}
	if orderID == "" || !isUUID(orderID) {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid order id", nil)
		return
	}

	user, hasUser := middleware.CurrentUser(c)
	guestToken := strings.TrimSpace(c.GetHeader("X-Guest-Order-Token"))
	if guestToken == "" && s.deps.Config.Env != "production" {
		guestToken = strings.TrimSpace(c.Query("guest_token"))
		if guestToken != "" {
			slog.Warn("guest_token query parameter is deprecated; use X-Guest-Order-Token header")
		}
	}

	ctx := c.Request.Context()
	tx, err := s.deps.DB.BeginTx(ctx, &sql.TxOptions{})
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to start transaction", map[string]interface{}{"error": err.Error()})
		return
	}
	defer func() { _ = tx.Rollback() }()

	var (
		shopID, status, paymentStatus, userID, gPhone, guestTokenHash string
	)
	row := tx.QueryRowContext(ctx, `
	SELECT shop_id::text, status, payment_status, COALESCE(user_id::text, ''), COALESCE(guest_phone, ''), COALESCE(guest_access_token_hash, '')
	FROM orders
	WHERE id = $1
	FOR UPDATE
	`, orderID)
	if err := row.Scan(&shopID, &status, &paymentStatus, &userID, &gPhone, &guestTokenHash); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			httpapi.Fail(c, http.StatusNotFound, "ORDER_NOT_FOUND", "order not found", nil)
			return
		}
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load order", map[string]interface{}{"error": err.Error()})
		return
	}

	if userID != "" {
		if !hasUser || user.ID != userID {
			httpapi.Fail(c, http.StatusForbidden, "FORBIDDEN", "not allowed", nil)
			return
		}
	} else {
		if hasUser && phoneMatches(user.Phone, gPhone) {
			// ok
		} else if guestToken != "" && guestTokenHash != "" && tokenHashMatches(guestToken, guestTokenHash) {
			// ok
		} else {
			httpapi.Fail(c, http.StatusForbidden, "FORBIDDEN", "X-Guest-Order-Token header or login required to cancel this order", nil)
			return
		}

		// If the customer logs in with the same phone, attach the guest order to their account for future order history.
		if hasUser && phoneMatches(user.Phone, gPhone) {
			if _, err := tx.ExecContext(ctx, `
UPDATE orders
SET user_id = $1, updated_at = NOW()
WHERE id = $2 AND user_id IS NULL
`, user.ID, orderID); err != nil {
				httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to attach order to user", map[string]interface{}{"error": err.Error()})
				return
			}
		}
	}

	if ok, message, details := canCancelOrder(status, paymentStatus); !ok {
		httpapi.Fail(c, http.StatusBadRequest, "CANCEL_NOT_ALLOWED", message, details)
		return
	}
	if status == "cancelled" {
		httpapi.OK(c, gin.H{"id": orderID, "status": "cancelled"})
		return
	}

	// Restore stock from order items
	rows, err := tx.QueryContext(ctx, `
SELECT product_id::text, quantity
FROM order_items
WHERE order_id = $1
`, orderID)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load order items", map[string]interface{}{"error": err.Error()})
		return
	}
	defer rows.Close()

	type restoreItem struct {
		ProductID string
		Quantity  int
	}
	restore := make([]restoreItem, 0)
	for rows.Next() {
		var it restoreItem
		if err := rows.Scan(&it.ProductID, &it.Quantity); err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to scan order item", map[string]interface{}{"error": err.Error()})
			return
		}
		restore = append(restore, it)
	}
	if err := rows.Err(); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load order items", map[string]interface{}{"error": err.Error()})
		return
	}

	if _, err := tx.ExecContext(ctx, `UPDATE orders SET status = 'cancelled', updated_at = NOW() WHERE id = $1`, orderID); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to cancel order", map[string]interface{}{"error": err.Error()})
		return
	}

	for _, it := range restore {
		if _, err := tx.ExecContext(ctx, `
UPDATE products
SET stock = stock + $1, updated_at = NOW()
WHERE id = $2 AND shop_id = $3
`, it.Quantity, it.ProductID, shopID); err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to restore stock", map[string]interface{}{"error": err.Error()})
			return
		}
	}

	if err := tx.Commit(); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to commit cancellation", map[string]interface{}{"error": err.Error()})
		return
	}

	httpapi.OK(c, gin.H{"id": orderID, "status": "cancelled"})
}

// --- helpers ---

type cartIdentity struct {
	UserID    string
	SessionID string
}

func (s *Server) cartIdentity(c *gin.Context) (cartIdentity, error) {
	if user, ok := middleware.CurrentUser(c); ok {
		return cartIdentity{UserID: user.ID}, nil
	}

	sessionID := strings.TrimSpace(c.GetHeader("X-Session-Id"))
	if sessionID == "" {
		return cartIdentity{}, errors.New("X-Session-Id header is required for guest cart")
	}
	if !isUUID(sessionID) {
		return cartIdentity{}, errors.New("X-Session-Id must be a UUID")
	}
	return cartIdentity{SessionID: sessionID}, nil
}

func lockCartTx(ctx context.Context, tx *sql.Tx, cartID, shopID string) error {
	row := tx.QueryRowContext(ctx, `
SELECT id::text
FROM carts
WHERE id = $1 AND shop_id = $2
FOR UPDATE
`, cartID, shopID)
	var id string
	return row.Scan(&id)
}

func generateGuestOrderAccessToken() (token string, hash string, err error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", "", err
	}

	token = base64.RawURLEncoding.EncodeToString(b)
	hash = tokenHash(token)
	return token, hash, nil
}

func tokenHash(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

func tokenHashMatches(token, expectedHash string) bool {
	actual := tokenHash(token)
	return subtle.ConstantTimeCompare([]byte(actual), []byte(expectedHash)) == 1
}

func phoneMatches(a, b string) bool {
	na, oka := normalizeIndianMobile10(a)
	nb, okb := normalizeIndianMobile10(b)
	if oka && okb {
		return na == nb
	}

	da := digitsOnly(a)
	db := digitsOnly(b)
	if da == "" || db == "" {
		return false
	}
	return da == db
}

func normalizeDeliveryShippingAddress(raw map[string]interface{}) (map[string]interface{}, error) {
	if raw == nil {
		return nil, errors.New("shipping_address is required for delivery")
	}

	allowed := map[string]struct{}{
		"name":          {},
		"phone":         {},
		"address_line1": {},
		"address_line2": {},
		"city":          {},
		"state":         {},
		"pincode":       {},
	}
	for key := range raw {
		if _, ok := allowed[key]; !ok {
			return nil, fmt.Errorf("shipping_address.%s is not allowed", key)
		}
	}

	for _, field := range []string{"name", "phone", "address_line1", "city", "pincode"} {
		if strings.TrimSpace(stringMapValue(raw, field)) == "" {
			return nil, fmt.Errorf("shipping_address.%s is required for delivery", field)
		}
	}

	name := strings.TrimSpace(stringMapValue(raw, "name"))
	phone, ok := normalizeIndianMobile10(stringMapValue(raw, "phone"))
	if !ok {
		return nil, errors.New("shipping_address.phone must be a valid Indian mobile number")
	}
	addressLine1 := strings.TrimSpace(stringMapValue(raw, "address_line1"))
	addressLine2 := strings.TrimSpace(stringMapValue(raw, "address_line2"))
	city := strings.TrimSpace(stringMapValue(raw, "city"))
	state := strings.TrimSpace(stringMapValue(raw, "state"))
	pincode, ok := normalizeIndianPincode6(stringMapValue(raw, "pincode"))
	if !ok {
		return nil, errors.New("shipping_address.pincode must be a 6 digit pincode")
	}

	if len([]rune(name)) > maxOrderNameChars {
		return nil, errors.New("shipping_address.name is too long")
	}
	for field, value := range map[string]string{
		"address_line1": addressLine1,
		"address_line2": addressLine2,
		"city":          city,
		"state":         state,
	} {
		if len([]rune(value)) > maxOrderAddressChars {
			return nil, fmt.Errorf("shipping_address.%s is too long", field)
		}
	}

	normalized := map[string]interface{}{
		"name":          name,
		"phone":         phone,
		"address_line1": addressLine1,
		"city":          city,
		"pincode":       pincode,
	}
	if addressLine2 != "" {
		normalized["address_line2"] = addressLine2
	}
	if state != "" {
		normalized["state"] = state
	}
	return normalized, nil
}

func stringMapValue(values map[string]interface{}, key string) string {
	value, ok := values[key]
	if !ok || value == nil {
		return ""
	}
	text, ok := value.(string)
	if !ok {
		return ""
	}
	return text
}

func canCancelOrder(status, paymentStatus string) (bool, string, map[string]interface{}) {
	if status != "cancelled" && paymentStatus == "paid" {
		return false, "paid orders cannot be cancelled", map[string]interface{}{
			"payment_status": paymentStatus,
		}
	}

	switch status {
	case "pending", "confirmed", "processing", "cancelled":
		return true, "", nil
	default:
		return false, "order cannot be cancelled at this stage", map[string]interface{}{
			"status": status,
		}
	}
}

func (s *Server) findCartID(ctx context.Context, shopID string, ident cartIdentity) (string, bool, error) {
	if ident.UserID != "" {
		return findCartIDByUser(ctx, s.deps.DB, shopID, ident.UserID)
	}
	return findCartIDBySession(ctx, s.deps.DB, shopID, ident.SessionID)
}

func (s *Server) findCartIDTx(ctx context.Context, tx *sql.Tx, shopID string, ident cartIdentity) (string, bool, error) {
	if ident.UserID != "" {
		return findCartIDByUserTx(ctx, tx, shopID, ident.UserID)
	}
	return findCartIDBySessionTx(ctx, tx, shopID, ident.SessionID)
}

func (s *Server) getOrCreateCartIDTx(ctx context.Context, tx *sql.Tx, shopID string, ident cartIdentity) (string, error) {
	if cartID, found, err := s.findCartIDTx(ctx, tx, shopID, ident); err != nil {
		return "", err
	} else if found {
		return cartID, nil
	}

	if ident.UserID != "" {
		var cartID string
		row := tx.QueryRowContext(ctx, `INSERT INTO carts (shop_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING id::text`, shopID, ident.UserID)
		scanErr := row.Scan(&cartID)
		if scanErr == nil {
			return cartID, nil
		}
		if !errors.Is(scanErr, sql.ErrNoRows) {
			return "", scanErr
		}
		if cartID, found, err := findCartIDByUserTx(ctx, tx, shopID, ident.UserID); err != nil {
			return "", err
		} else if found {
			return cartID, nil
		}
		if scanErr != nil {
			return "", scanErr
		}
		return "", errors.New("failed to create cart")
	}

	var cartID string
	row := tx.QueryRowContext(ctx, `INSERT INTO carts (shop_id, session_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING id::text`, shopID, ident.SessionID)
	scanErr := row.Scan(&cartID)
	if scanErr == nil {
		return cartID, nil
	}
	if !errors.Is(scanErr, sql.ErrNoRows) {
		return "", scanErr
	}
	if cartID, found, err := findCartIDBySessionTx(ctx, tx, shopID, ident.SessionID); err != nil {
		return "", err
	} else if found {
		return cartID, nil
	}
	if scanErr != nil {
		return "", scanErr
	}
	return "", errors.New("failed to create cart")
}

func findCartIDByUser(ctx context.Context, db *sql.DB, shopID, userID string) (string, bool, error) {
	row := db.QueryRowContext(ctx, `SELECT id::text FROM carts WHERE shop_id = $1 AND user_id = $2 LIMIT 1`, shopID, userID)
	var id string
	if err := row.Scan(&id); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return "", false, nil
		}
		return "", false, err
	}
	return id, true, nil
}

func findCartIDBySession(ctx context.Context, db *sql.DB, shopID, sessionID string) (string, bool, error) {
	row := db.QueryRowContext(ctx, `SELECT id::text FROM carts WHERE shop_id = $1 AND session_id = $2 LIMIT 1`, shopID, sessionID)
	var id string
	if err := row.Scan(&id); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return "", false, nil
		}
		return "", false, err
	}
	return id, true, nil
}

func findCartIDByUserTx(ctx context.Context, tx *sql.Tx, shopID, userID string) (string, bool, error) {
	row := tx.QueryRowContext(ctx, `SELECT id::text FROM carts WHERE shop_id = $1 AND user_id = $2 LIMIT 1`, shopID, userID)
	var id string
	if err := row.Scan(&id); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return "", false, nil
		}
		return "", false, err
	}
	return id, true, nil
}

func findCartIDBySessionTx(ctx context.Context, tx *sql.Tx, shopID, sessionID string) (string, bool, error) {
	row := tx.QueryRowContext(ctx, `SELECT id::text FROM carts WHERE shop_id = $1 AND session_id = $2 LIMIT 1`, shopID, sessionID)
	var id string
	if err := row.Scan(&id); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return "", false, nil
		}
		return "", false, err
	}
	return id, true, nil
}

func (s *Server) loadCart(ctx context.Context, cartID string) (cartResponse, error) {
	rows, err := s.deps.DB.QueryContext(ctx, `
SELECT
  ci.id::text, ci.quantity,
  p.id::text, p.name, p.slug, p.price, COALESCE(p.compare_price, 0), p.images::text, p.stock
FROM cart_items ci
JOIN products p ON p.id = ci.product_id
WHERE ci.cart_id = $1
ORDER BY ci.created_at ASC
`, cartID)
	if err != nil {
		return cartResponse{}, err
	}
	defer rows.Close()

	items := make([]cartItem, 0)
	subtotal := 0
	for rows.Next() {
		var it cartItem
		var imagesText string
		if err := rows.Scan(&it.ID, &it.Quantity, &it.Product.ID, &it.Product.Name, &it.Product.Slug, &it.Product.Price, &it.Product.ComparePrice, &imagesText, &it.Product.Stock); err != nil {
			return cartResponse{}, err
		}
		if imagesText != "" {
			if err := json.Unmarshal([]byte(imagesText), &it.Product.Images); err != nil {
				slog.Warn("failed to decode product images", "product_id", it.Product.ID, "error", err)
				it.Product.Images = []string{}
			}
		} else {
			it.Product.Images = []string{}
		}
		it.LineTotal = it.Product.Price * it.Quantity
		subtotal += it.LineTotal
		items = append(items, it)
	}
	if err := rows.Err(); err != nil {
		return cartResponse{}, err
	}

	return cartResponse{
		ID:       cartID,
		Items:    items,
		Subtotal: subtotal,
	}, nil
}

type orderCartItem struct {
	ProductID   string
	ProductName string
	Quantity    int
	UnitPrice   int
	LineTotal   int
}

type cartInvalidItem struct {
	CartItemID     string `json:"cart_item_id,omitempty"`
	ProductID      string `json:"product_id"`
	Reason         string `json:"reason"`
	AvailableStock int    `json:"available_stock,omitempty"`
}

type cartInvalidItemsError struct {
	Items []cartInvalidItem
}

func (e cartInvalidItemsError) Error() string {
	return "cart contains invalid items"
}

var errInsufficientStock = errors.New("insufficient stock")

func deductOrderStockTx(ctx context.Context, tx *sql.Tx, items []orderCartItem, shopID string) (string, error) {
	stockItems := make([]orderCartItem, len(items))
	copy(stockItems, items)
	sort.Slice(stockItems, func(i, j int) bool {
		return stockItems[i].ProductID < stockItems[j].ProductID
	})

	for _, it := range stockItems {
		res := tx.QueryRowContext(ctx, `
	UPDATE products
	SET stock = stock - $1, updated_at = NOW()
	WHERE id = $2 AND shop_id = $3 AND stock >= $1
	RETURNING stock
	`, it.Quantity, it.ProductID, shopID)
		var newStock int
		if err := res.Scan(&newStock); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return it.ProductID, errInsufficientStock
			}
			return it.ProductID, err
		}
	}

	return "", nil
}

func (s *Server) loadCartItemsForOrderTx(ctx context.Context, tx *sql.Tx, cartID string, shopID string) ([]orderCartItem, int, error) {
	rows, err := tx.QueryContext(ctx, `
	SELECT
	  ci.id::text,
	  ci.product_id::text,
	  ci.quantity,
	  COALESCE(p.name, ''),
	  COALESCE(p.price, 0),
	  COALESCE(p.stock, 0),
	  COALESCE(p.is_active, FALSE),
	  COALESCE(p.shop_id::text, '')
	FROM cart_items ci
	LEFT JOIN products p ON p.id = ci.product_id
	WHERE ci.cart_id = $1
	ORDER BY ci.created_at ASC
	FOR UPDATE OF ci
	`, cartID)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	items := make([]orderCartItem, 0)
	invalid := make([]cartInvalidItem, 0)
	subtotal := 0
	for rows.Next() {
		var it orderCartItem
		var cartItemID string
		var stock int
		var isActive bool
		var productShopID string
		if err := rows.Scan(&cartItemID, &it.ProductID, &it.Quantity, &it.ProductName, &it.UnitPrice, &stock, &isActive, &productShopID); err != nil {
			return nil, 0, err
		}

		if it.ProductID == "" || productShopID == "" {
			invalid = append(invalid, cartInvalidItem{
				CartItemID: cartItemID,
				ProductID:  it.ProductID,
				Reason:     "product_not_found",
			})
			continue
		}

		if productShopID != shopID {
			invalid = append(invalid, cartInvalidItem{
				CartItemID: cartItemID,
				ProductID:  it.ProductID,
				Reason:     "product_shop_mismatch",
			})
			continue
		}

		if it.Quantity <= 0 {
			invalid = append(invalid, cartInvalidItem{
				CartItemID: cartItemID,
				ProductID:  it.ProductID,
				Reason:     "invalid_quantity",
			})
			continue
		}

		if !isActive {
			invalid = append(invalid, cartInvalidItem{
				CartItemID: cartItemID,
				ProductID:  it.ProductID,
				Reason:     "product_inactive",
			})
			continue
		}

		if stock < it.Quantity {
			invalid = append(invalid, cartInvalidItem{
				CartItemID:     cartItemID,
				ProductID:      it.ProductID,
				Reason:         "insufficient_stock",
				AvailableStock: stock,
			})
			continue
		}

		it.LineTotal = it.UnitPrice * it.Quantity
		subtotal += it.LineTotal
		items = append(items, it)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}

	if len(invalid) > 0 {
		return nil, 0, cartInvalidItemsError{Items: invalid}
	}

	return items, subtotal, nil
}

func nextOrderNumberTx(ctx context.Context, tx *sql.Tx, shopID string) (int, error) {
	if _, err := tx.ExecContext(ctx, `INSERT INTO order_counters (shop_id) VALUES ($1) ON CONFLICT (shop_id) DO NOTHING`, shopID); err != nil {
		return 0, err
	}

	var n int
	row := tx.QueryRowContext(ctx, `
UPDATE order_counters
SET next_number = next_number + 1, updated_at = NOW()
WHERE shop_id = $1
RETURNING next_number - 1
`, shopID)
	if err := row.Scan(&n); err != nil {
		return 0, err
	}
	return n, nil
}

func (s *Server) loadOrderItems(ctx context.Context, orderID string) ([]gin.H, error) {
	rows, err := s.deps.DB.QueryContext(ctx, `
SELECT
  oi.id::text, oi.product_id::text, oi.product_name_snapshot, oi.quantity, oi.unit_price_snapshot, oi.total
FROM order_items oi
WHERE oi.order_id = $1
ORDER BY oi.created_at ASC
`, orderID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]gin.H, 0)
	for rows.Next() {
		var (
			id, productID, productName string
			qty, unitPrice, total      int
		)
		if err := rows.Scan(&id, &productID, &productName, &qty, &unitPrice, &total); err != nil {
			return nil, err
		}
		out = append(out, gin.H{
			"id":           id,
			"product_id":   productID,
			"product_name": productName,
			"quantity":     qty,
			"price":        unitPrice,
			"total":        total,
		})
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return out, nil
}

func (s *Server) validateShopFulfillment(shop shopRow, deliveryMethod string, shippingAddress map[string]interface{}) error {
	settings := map[string]interface{}{}
	if len(shop.SettingsJSON) > 0 {
		_ = json.Unmarshal(shop.SettingsJSON, &settings)
	}

	if deliveryMethod == "pickup" {
		if settings["pickup_enabled"] != true {
			return errors.New("pickup is not enabled for this shop")
		}
		return nil
	}

	// delivery
	if settings["delivery_enabled"] != true {
		return errors.New("delivery is not enabled for this shop")
	}

	pincode, _ := shippingAddress["pincode"].(string)
	pincode = strings.TrimSpace(pincode)
	if pincode == "" {
		return errors.New("shipping_address.pincode is required for delivery")
	}
	if normalized, ok := normalizeIndianPincode6(pincode); ok {
		pincode = normalized
	} else {
		return errors.New("shipping_address.pincode must be a 6 digit pincode")
	}

	areas, _ := settings["serviceable_pincodes"].([]any)
	for _, area := range areas {
		if text, ok := area.(string); ok {
			if normalized, valid := normalizeIndianPincode6(text); valid && normalized == pincode {
				return nil
			}
		}
	}
	return errors.New("pincode not serviceable by this shop")
}

func calculateDeliveryCharge(shop shopRow, subtotal int, deliveryMethod string) int {
	if deliveryMethod != "delivery" {
		return 0
	}

	settings := map[string]interface{}{}
	if len(shop.SettingsJSON) > 0 {
		_ = json.Unmarshal(shop.SettingsJSON, &settings)
	}

	freeAbove := intSetting(settings, "free_delivery_above")
	if freeAbove > 0 && subtotal >= freeAbove {
		return 0
	}

	charge := intSetting(settings, "delivery_charge")
	if charge < 0 {
		return 0
	}
	return charge
}

func intSetting(settings map[string]interface{}, key string) int {
	v, ok := settings[key]
	if !ok {
		return 0
	}

	switch n := v.(type) {
	case float64:
		return int(n)
	case int:
		return n
	case json.Number:
		i, _ := n.Int64()
		return int(i)
	default:
		return 0
	}
}
