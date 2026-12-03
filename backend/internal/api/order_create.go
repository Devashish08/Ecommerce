package api

import (
	"cmp"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"ecommerce/backend/internal/httpapi"
	"ecommerce/backend/internal/middleware"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgconn"
)

const (
	idempotencyKeyHeader      = "Idempotency-Key"
	idempotencyKeyMinChars    = 20
	idempotencyKeyMaxChars    = 128
	orderIdempotencyIndexName = "orders_shop_idempotency_key_idx"
)

// The payment methods, as the orders.payment_method CHECK constraint lists them.
// UPI is paid outside the service, to the shop's own UPI address; the shop marks
// the order paid after it sees the money.
const (
	paymentMethodCOD        = "cod"
	paymentMethodPayAtStore = "pay_at_store"
	paymentMethodUPI        = "upi"
)

const ordersPausedDefaultMessage = "This shop is not taking orders right now. Please try again later."

type orderCreateRequest struct {
	ExpectedCart    *expectedCart          `json:"expected_cart"`
	DeliveryMethod  string                 `json:"delivery_method"` // pickup | delivery
	PaymentMethod   string                 `json:"payment_method"`  // cod | pay_at_store | upi
	ShippingAddress map[string]interface{} `json:"shipping_address"`
	Notes           string                 `json:"notes"`
	GuestName       string                 `json:"guest_name"`
	GuestPhone      string                 `json:"guest_phone"`
	ContactName     string                 `json:"contact_name"`
	ContactPhone    string                 `json:"contact_phone"`
}

// orderDraft is a validated, normalised order request. Building it needs no
// database access, so every failure to build one is a client error.
type orderDraft struct {
	req      orderCreateRequest
	hasUser  bool
	userID   string
	identity cartIdentity

	// idempotencyKeyHash is empty when the client sent no Idempotency-Key.
	idempotencyKeyHash   string
	guestAccessToken     string
	guestAccessTokenHash string
}

// placedOrder is what the order endpoint answers, for a new order and for a replay.
type placedOrder struct {
	ID               string
	ShopID           string
	OrderNumber      string
	Status           string
	Subtotal         int
	Discount         int
	DeliveryCharge   int
	Total            int
	PaymentMethod    string
	PaymentStatus    string
	DeliveryMethod   string
	CreatedAt        time.Time
	GuestAccessToken string
	Replayed         bool
}

func (o placedOrder) response() gin.H {
	resp := gin.H{
		"id":              o.ID,
		"shop_id":         o.ShopID,
		"order_number":    o.OrderNumber,
		"status":          o.Status,
		"subtotal":        o.Subtotal,
		"discount":        o.Discount,
		"delivery_charge": o.DeliveryCharge,
		"total":           o.Total,
		"payment_method":  o.PaymentMethod,
		"payment_status":  o.PaymentStatus,
		"delivery_method": o.DeliveryMethod,
		"created_at":      o.CreatedAt.UTC().Format(time.RFC3339),
	}
	if o.GuestAccessToken != "" {
		resp["guest_access_token"] = o.GuestAccessToken
	}
	if o.Replayed {
		resp["replayed"] = true
	}
	return resp
}

func (s *Server) CreateOrder(c *gin.Context) {
	shop, err := s.getActiveShopBySlug(c.Request.Context(), c.Param("slug"))
	if err != nil {
		httpapi.Respond(c, err)
		return
	}

	var req orderCreateRequest
	if !bindJSON(c, &req) {
		return
	}

	draft, err := s.newOrderDraft(c, shop, req)
	if err != nil {
		httpapi.Respond(c, err)
		return
	}

	ctx := c.Request.Context()
	var placed placedOrder
	if err := s.withTx(ctx, func(tx *sql.Tx) error {
		var err error
		placed, err = s.placeOrderTx(ctx, tx, shop, draft)
		return err
	}); err != nil {
		httpapi.Respond(c, err)
		return
	}
	httpapi.OK(c, placed.response())
}

// newOrderDraft validates and normalises the request. It returns an *httpapi.Error on failure.
func (s *Server) newOrderDraft(c *gin.Context, shop shopRow, req orderCreateRequest) (orderDraft, error) {
	idempotencyKey, err := idempotencyKeyFromRequest(c)
	if err != nil {
		return orderDraft{}, err
	}

	req.DeliveryMethod = strings.ToLower(strings.TrimSpace(req.DeliveryMethod))
	req.PaymentMethod = strings.ToLower(strings.TrimSpace(req.PaymentMethod))
	req.Notes = strings.TrimSpace(req.Notes)
	req.GuestName = strings.TrimSpace(req.GuestName)
	req.GuestPhone = strings.TrimSpace(req.GuestPhone)

	if len([]rune(req.Notes)) > maxOrderNotesChars {
		return orderDraft{}, orderValidationError("notes is too long")
	}

	if req.DeliveryMethod == "" {
		req.DeliveryMethod = "pickup"
	}
	if req.DeliveryMethod != "pickup" && req.DeliveryMethod != "delivery" {
		return orderDraft{}, orderValidationError("delivery_method must be pickup or delivery")
	}

	// Payment rules. Whether the shop accepts UPI depends on its stored settings,
	// so placeOrderTx checks that, after the idempotency replay.
	if req.DeliveryMethod == "delivery" && req.PaymentMethod != paymentMethodCOD && req.PaymentMethod != paymentMethodUPI {
		return orderDraft{}, orderValidationError("delivery orders must use cod or upi")
	}
	if req.DeliveryMethod == "pickup" && req.PaymentMethod == "" {
		req.PaymentMethod = paymentMethodCOD
	}
	if req.PaymentMethod != paymentMethodCOD && req.PaymentMethod != paymentMethodPayAtStore && req.PaymentMethod != paymentMethodUPI {
		return orderDraft{}, orderValidationError("payment_method must be cod, pay_at_store or upi")
	}
	if req.DeliveryMethod == "delivery" && req.PaymentMethod == paymentMethodPayAtStore {
		return orderDraft{}, orderValidationError("pay_at_store is only valid for pickup")
	}

	draft := orderDraft{}
	user, hasUser := middleware.CurrentUser(c)
	draft.hasUser = hasUser
	if hasUser {
		draft.userID = user.ID
	}
	draft.identity, err = s.cartIdentity(c)
	if err != nil {
		return orderDraft{}, httpapi.NewError(http.StatusBadRequest, "BAD_REQUEST", err.Error(), nil)
	}

	if !hasUser {
		// Guest checkout requires contact details
		if req.GuestName == "" || req.GuestPhone == "" {
			return orderDraft{}, orderValidationError("guest_name and guest_phone are required for guest checkout")
		}
		if len([]rune(req.GuestName)) > maxOrderNameChars {
			return orderDraft{}, orderValidationError("guest_name is too long")
		}

		phone10, ok := normalizeIndianMobile10(req.GuestPhone)
		if !ok {
			return orderDraft{}, orderValidationError("invalid guest_phone")
		}
		req.GuestPhone = phone10
	}

	var normalizedShippingAddress map[string]interface{}
	if req.DeliveryMethod == "delivery" {
		normalizedShippingAddress, err = normalizeDeliveryShippingAddress(req.ShippingAddress)
		if err != nil {
			return orderDraft{}, orderValidationError(err.Error())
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
		return orderDraft{}, orderValidationError("contact_name is required and must be at most 120 characters")
	}
	contactPhone, validPhone := normalizeIndianMobile10(req.ContactPhone)
	if !validPhone {
		return orderDraft{}, orderValidationError("contact_phone must be a valid Indian mobile number")
	}
	req.ContactPhone = contactPhone

	if idempotencyKey != "" {
		draft.idempotencyKeyHash = tokenHash(idempotencyKey)
	}
	if !hasUser {
		if idempotencyKey != "" {
			draft.guestAccessToken, draft.guestAccessTokenHash = deriveGuestOrderAccessToken(shop.ID, idempotencyKey)
		} else {
			token, hash, err := generateGuestOrderAccessToken()
			if err != nil {
				return orderDraft{}, httpapi.NewError(http.StatusInternalServerError, "SERVER_ERROR", "failed to generate guest token", map[string]interface{}{"error": err.Error()})
			}
			draft.guestAccessToken, draft.guestAccessTokenHash = token, hash
		}
	}

	// Fulfillment must be explicitly enabled and delivery areas configured.
	if err := s.validateShopFulfillment(shop, req.DeliveryMethod, req.ShippingAddress); err != nil {
		return orderDraft{}, httpapi.NewError(http.StatusBadRequest, "DELIVERY_NOT_AVAILABLE", err.Error(), nil)
	}

	draft.req = req
	return draft, nil
}

func orderValidationError(message string) *httpapi.Error {
	return httpapi.NewError(http.StatusBadRequest, "VALIDATION_ERROR", message, nil)
}

// idempotencyKeyFromRequest returns the Idempotency-Key header, or "" when the
// client sent none. A header that is present but unusable (empty, repeated, too
// short or long, or with other characters) is an error: treating it as absent
// would silently drop the protection the client asked for.
func idempotencyKeyFromRequest(c *gin.Context) (string, error) {
	values, present := c.Request.Header[http.CanonicalHeaderKey(idempotencyKeyHeader)]
	if !present {
		return "", nil
	}
	if len(values) != 1 || !validIdempotencyKey(values[0]) {
		return "", orderValidationError("Idempotency-Key must be 20 to 128 characters of letters, digits, '-' or '_'")
	}
	return values[0], nil
}

func validIdempotencyKey(key string) bool {
	if len(key) < idempotencyKeyMinChars || len(key) > idempotencyKeyMaxChars {
		return false
	}
	for i := 0; i < len(key); i++ {
		ch := key[i]
		switch {
		case ch >= 'a' && ch <= 'z', ch >= 'A' && ch <= 'Z', ch >= '0' && ch <= '9', ch == '-', ch == '_':
		default:
			return false
		}
	}
	return true
}

// deriveGuestOrderAccessToken builds the guest access token of an order that was
// placed with an Idempotency-Key. Only the token hash is stored, so a replay could
// not return a random token again; deriving the token from the shop and the key
// lets the replay recompute it, and only a client that knows the key can do so.
func deriveGuestOrderAccessToken(shopID, idempotencyKey string) (token, hash string) {
	sum := sha256.Sum256([]byte("guest-order-token" + "\x00" + shopID + "\x00" + idempotencyKey))
	token = base64.RawURLEncoding.EncodeToString(sum[:])
	return token, tokenHash(token)
}

func isOrderIdempotencyConflict(err error) bool {
	pgErr, ok := errors.AsType[*pgconn.PgError](err)
	return ok && pgErr.Code == "23505" && pgErr.ConstraintName == orderIdempotencyIndexName
}

func idempotencyConflictError() *httpapi.Error {
	return httpapi.NewError(http.StatusConflict, "IDEMPOTENCY_KEY_CONFLICT", "this Idempotency-Key was used for another order", nil)
}

// placeOrderTx does the database work of one order. With an Idempotency-Key it
// first looks for an order that already carries the key, and again after the
// cart lock, because a concurrent request with the same key waits on that lock.
// The shop's pause and its UPI setting are checked next, and then a guest order
// against the per-phone limit, so a replay is never refused by any of them.
func (s *Server) placeOrderTx(ctx context.Context, tx *sql.Tx, shop shopRow, draft orderDraft) (placedOrder, error) {
	req := draft.req

	if draft.idempotencyKeyHash != "" {
		if replay, found, err := draft.replayTx(ctx, tx, shop.ID); err != nil || found {
			return replay, err
		}
	}

	cartID, found, err := s.findCartIDTx(ctx, tx, shop.ID, draft.identity)
	if err != nil {
		return placedOrder{}, httpapi.DBError("failed to load cart", err)
	}
	if !found {
		return placedOrder{}, httpapi.NewError(http.StatusBadRequest, "EMPTY_CART", "cart is empty", nil)
	}

	if err := lockCartTx(ctx, tx, cartID, shop.ID); err != nil {
		return placedOrder{}, httpapi.DBError("failed to lock cart", err)
	}

	if draft.idempotencyKeyHash != "" {
		if replay, found, err := draft.replayTx(ctx, tx, shop.ID); err != nil || found {
			return replay, err
		}
	}

	if err := checkShopTakesOrderTx(ctx, tx, shop.ID, req.PaymentMethod); err != nil {
		return placedOrder{}, err
	}

	if !draft.hasUser {
		if err := guestOrderLimitTx(ctx, tx, shop.ID, req.GuestPhone); err != nil {
			return placedOrder{}, err
		}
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
			return placedOrder{}, httpapi.NewError(http.StatusBadRequest, code, message, map[string]interface{}{
				"items": invalid.Items,
			})
		}

		return placedOrder{}, httpapi.DBError("failed to load cart items", err)
	}
	if len(items) == 0 {
		return placedOrder{}, httpapi.NewError(http.StatusBadRequest, "EMPTY_CART", "cart is empty", nil)
	}

	discount := 0
	deliveryCharge := calculateDeliveryCharge(shop, subtotal, req.DeliveryMethod)
	total := subtotal - discount + deliveryCharge
	if !req.ExpectedCart.matches(items, total) {
		return placedOrder{}, httpapi.NewError(http.StatusConflict, "CART_CHANGED", "Your cart or total changed. Review your cart before placing the order.", nil)
	}

	orderSeq, err := nextOrderNumberTx(ctx, tx, shop.ID)
	if err != nil {
		return placedOrder{}, httpapi.DBError("failed to generate order number", err)
	}
	orderNumber := fmt.Sprintf("%06d", orderSeq)

	shippingAddressJSON := []byte("null")
	if req.DeliveryMethod == "delivery" {
		b, err := json.Marshal(req.ShippingAddress)
		if err != nil {
			return placedOrder{}, orderValidationError("invalid shipping_address")
		}
		shippingAddressJSON = b
	}

	var userID interface{}
	if draft.hasUser {
		userID = draft.userID
	}
	var idempotencyKeyHash interface{}
	if draft.idempotencyKeyHash != "" {
		idempotencyKeyHash = draft.idempotencyKeyHash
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
  idempotency_key_hash,
  created_at, updated_at
)
VALUES (
  $1, $2::uuid, $3, 'pending',
  $4, $5, $6, $7,
  $8, 'pending',
  $9, $10::jsonb, NULLIF($11, ''),
  NULLIF($12, ''), NULLIF($13, ''), NULLIF($14, ''),
  $15, $16,
  $17,
  NOW(), NOW()
)
RETURNING id::text
`, shop.ID, userID, orderNumber, subtotal, discount, deliveryCharge, total, req.PaymentMethod, req.DeliveryMethod, string(shippingAddressJSON), req.Notes, req.GuestName, req.GuestPhone, draft.guestAccessTokenHash, req.ContactName, req.ContactPhone, idempotencyKeyHash)
	if err := row.Scan(&orderID); err != nil {
		if isOrderIdempotencyConflict(err) {
			return placedOrder{}, idempotencyConflictError()
		}
		return placedOrder{}, httpapi.DBError("failed to create order", err)
	}

	for _, it := range items {
		if _, err := tx.ExecContext(ctx, `
	INSERT INTO order_items (order_id, product_id, product_name_snapshot, quantity, unit_price_snapshot, total)
	VALUES ($1, $2, $3, $4, $5, $6)
	`, orderID, it.ProductID, it.ProductName, it.Quantity, it.UnitPrice, it.LineTotal); err != nil {
			return placedOrder{}, httpapi.DBError("failed to create order items", err)
		}
	}

	if productID, err := deductOrderStockTx(ctx, tx, items, shop.ID); err != nil {
		if errors.Is(err, errInsufficientStock) {
			return placedOrder{}, httpapi.NewError(http.StatusBadRequest, "INSUFFICIENT_STOCK", "insufficient stock while placing order", map[string]interface{}{
				"product_id": productID,
			})
		}
		return placedOrder{}, httpapi.NewError(http.StatusInternalServerError, "DB_ERROR", "failed to update stock", map[string]interface{}{
			"error":      err.Error(),
			"product_id": productID,
		})
	}

	// Clear cart
	if _, err := tx.ExecContext(ctx, `DELETE FROM cart_items WHERE cart_id = $1`, cartID); err != nil {
		return placedOrder{}, httpapi.DBError("failed to clear cart", err)
	}

	return placedOrder{
		ID:               orderID,
		ShopID:           shop.ID,
		OrderNumber:      orderNumber,
		Status:           orderStatusPending,
		Subtotal:         subtotal,
		Discount:         discount,
		DeliveryCharge:   deliveryCharge,
		Total:            total,
		PaymentMethod:    req.PaymentMethod,
		PaymentStatus:    "pending",
		DeliveryMethod:   req.DeliveryMethod,
		CreatedAt:        time.Now().UTC(),
		GuestAccessToken: draft.guestAccessToken,
	}, nil
}

// checkShopTakesOrderTx refuses an order when the shop has paused orders, or
// when the order is paid by UPI and the shop has no UPI address. It reads the
// shop's settings inside the order transaction (see readShopSettingsForOrderTx).
func checkShopTakesOrderTx(ctx context.Context, tx *sql.Tx, shopID, paymentMethod string) error {
	settings, err := readShopSettingsForOrderTx(ctx, tx, shopID)
	if err != nil {
		return err
	}
	if paused, _ := settings["orders_paused"].(bool); paused {
		message, _ := settings["orders_paused_message"].(string)
		return httpapi.NewError(http.StatusConflict, "SHOP_ORDERS_PAUSED", cmp.Or(strings.TrimSpace(message), ordersPausedDefaultMessage), nil)
	}
	if paymentMethod == paymentMethodUPI {
		if upiID, _ := settings["upi_id"].(string); upiID == "" {
			return orderValidationError("This shop does not accept UPI payments")
		}
	}
	return nil
}

// guestOrderLimitTx refuses a guest order when the phone number already has the
// most orders that wait for the shop to confirm them. Guest checkout has no phone
// verification, so this bounds the stock one phone number can reserve. The
// advisory lock makes two concurrent orders of one phone number take turns, so
// both cannot count one order less than there is. The lock ends with the transaction.
func guestOrderLimitTx(ctx context.Context, tx *sql.Tx, shopID, guestPhone string) error {
	if _, err := tx.ExecContext(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, "guest-order-limit:"+shopID+":"+guestPhone); err != nil {
		return httpapi.DBError("failed to lock guest order limit", err)
	}
	var pending int
	if err := tx.QueryRowContext(ctx, `
SELECT COUNT(*)
FROM orders
WHERE shop_id = $1 AND user_id IS NULL AND guest_phone = $2 AND status = 'pending'
`, shopID, guestPhone).Scan(&pending); err != nil {
		return httpapi.DBError("failed to count pending guest orders", err)
	}
	if pending >= maxPendingGuestOrdersPerPhone {
		return httpapi.NewError(http.StatusConflict, "GUEST_ORDER_LIMIT",
			fmt.Sprintf("You already have %d orders waiting for the shop to confirm. Wait for the shop, or cancel one of them.", maxPendingGuestOrdersPerPhone),
			map[string]interface{}{"limit": maxPendingGuestOrdersPerPhone})
	}
	return nil
}

// replayTx looks for the order that already carries the draft's Idempotency-Key.
// When it finds one it returns that order as the answer, or an
// IDEMPOTENCY_KEY_CONFLICT error when the caller is not allowed to see it. It
// runs no statement besides the lookup.
func (d orderDraft) replayTx(ctx context.Context, tx *sql.Tx, shopID string) (order placedOrder, found bool, err error) {
	var userID, storedTokenHash sql.NullString
	row := tx.QueryRowContext(ctx, `
SELECT id::text, order_number, status, subtotal, discount, delivery_charge, total,
  payment_method, payment_status, delivery_method, created_at,
  user_id::text, guest_access_token_hash
FROM orders
WHERE shop_id = $1 AND idempotency_key_hash = $2
`, shopID, d.idempotencyKeyHash)
	order = placedOrder{ShopID: shopID, Replayed: true}
	err = row.Scan(&order.ID, &order.OrderNumber, &order.Status, &order.Subtotal, &order.Discount, &order.DeliveryCharge, &order.Total,
		&order.PaymentMethod, &order.PaymentStatus, &order.DeliveryMethod, &order.CreatedAt, &userID, &storedTokenHash)
	if errors.Is(err, sql.ErrNoRows) {
		return placedOrder{}, false, nil
	}
	if err != nil {
		return placedOrder{}, false, httpapi.DBError("failed to look up order", err)
	}

	// An order that belongs to a user is replayed to that user only. A guest
	// order is replayed to whoever can derive its access token, which needs the key.
	var allowed bool
	if userID.Valid {
		allowed = d.hasUser && d.userID == userID.String
	} else {
		allowed = d.guestAccessToken != "" && storedTokenHash.Valid && tokenHashMatches(d.guestAccessToken, storedTokenHash.String)
		if allowed {
			order.GuestAccessToken = d.guestAccessToken
		}
	}
	if !allowed {
		return placedOrder{}, false, idempotencyConflictError()
	}
	return order, true, nil
}
