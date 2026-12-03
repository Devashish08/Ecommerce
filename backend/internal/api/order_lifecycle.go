package api

import (
	"context"
	"database/sql"
	"sort"
)

// The order statuses, as the orders.status CHECK constraint lists them.
const (
	orderStatusPending        = "pending"
	orderStatusConfirmed      = "confirmed"
	orderStatusProcessing     = "processing"
	orderStatusReady          = "ready"
	orderStatusShipped        = "shipped"
	orderStatusOutForDelivery = "out_for_delivery"
	orderStatusDelivered      = "delivered"
	orderStatusCancelled      = "cancelled"
	// The customer did not come for a pickup order, or could not be reached for a
	// delivery. The order ends here and its stock returns.
	orderStatusNotCollected = "not_collected"
)

// Why an order was cancelled, as the orders.cancel_reason CHECK constraint lists them.
const (
	cancelReasonCustomer = "customer"
	cancelReasonShop     = "shop"
	cancelReasonExpired  = "expired"
)

// Guest checkout has no phone verification, so a guest cannot hold stock for long
// without the shop confirming the order.
const (
	// maxPendingGuestOrdersPerPhone is how many unconfirmed orders one guest phone
	// number may have at one shop.
	maxPendingGuestOrdersPerPhone = 2
	// guestOrderExpiryHours is how long a guest order may wait for the shop to
	// confirm it before the expiry job cancels it.
	guestOrderExpiryHours = 24
	// expireGuestOrdersBatchSize bounds the work of one call of the expiry job.
	expireGuestOrdersBatchSize = 50
)

var orderStatuses = []string{
	orderStatusPending,
	orderStatusConfirmed,
	orderStatusProcessing,
	orderStatusReady,
	orderStatusShipped,
	orderStatusOutForDelivery,
	orderStatusDelivered,
	orderStatusCancelled,
	orderStatusNotCollected,
}

// The single forward step that each status allows, per delivery method.
var orderStatusFlow = map[string]map[string]string{
	"pickup": {
		orderStatusPending:    orderStatusConfirmed,
		orderStatusConfirmed:  orderStatusProcessing,
		orderStatusProcessing: orderStatusReady,
		orderStatusReady:      orderStatusDelivered,
	},
	"delivery": {
		orderStatusPending:        orderStatusConfirmed,
		orderStatusConfirmed:      orderStatusProcessing,
		orderStatusProcessing:     orderStatusShipped,
		orderStatusShipped:        orderStatusOutForDelivery,
		orderStatusOutForDelivery: orderStatusDelivered,
	},
}

// The one status per delivery method from which the shop may mark the order not
// collected. It is a second way out of that status, next to its forward step in
// orderStatusFlow: the customer is the one who has to act there.
var orderStatusNotCollectedFrom = map[string]string{
	"pickup":   orderStatusReady,
	"delivery": orderStatusOutForDelivery,
}

func isKnownOrderStatus(status string) bool {
	for _, known := range orderStatuses {
		if status == known {
			return true
		}
	}
	return false
}

// An order can be cancelled, by the customer or the shop, until the goods are
// ready to hand over.
func isCancellableOrderStatus(status string) bool {
	switch status {
	case orderStatusPending, orderStatusConfirmed, orderStatusProcessing:
		return true
	default:
		return false
	}
}

// nullableString is the JSON value of a nullable text column: the text, or null.
func nullableString(value sql.NullString) *string {
	if !value.Valid {
		return nil
	}
	return &value.String
}

// Entering one of these statuses returns the order's items to stock.
func orderStatusRestoresStock(status string) bool {
	return status == orderStatusCancelled || status == orderStatusNotCollected
}

func isAllowedStatusTransitionForDeliveryMethod(from, to, deliveryMethod string) bool {
	if from == to {
		return true
	}
	if to == orderStatusCancelled {
		return isCancellableOrderStatus(from)
	}
	if to == orderStatusNotCollected {
		allowedFrom, ok := orderStatusNotCollectedFrom[deliveryMethod]
		return ok && from == allowedFrom
	}
	steps, ok := orderStatusFlow[deliveryMethod]
	if !ok {
		return false
	}
	next, ok := steps[from]
	return ok && next == to
}

// restoreOrderStockTx returns every item of the order to stock. The caller holds
// the order row locked.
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

	// Same lock order as deductOrderStockTx, so a cancel and a new order that
	// share products cannot deadlock.
	sort.Slice(items, func(i, j int) bool { return items[i].ProductID < items[j].ProductID })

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
