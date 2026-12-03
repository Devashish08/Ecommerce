package api

import (
	"context"
	"database/sql"
)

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
