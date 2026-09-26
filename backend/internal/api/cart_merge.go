package api

import (
	"context"
	"database/sql"
	"net/http"
	"strings"

	"ecommerce/backend/internal/httpapi"
	"ecommerce/backend/internal/middleware"

	"github.com/gin-gonic/gin"
)

// MergeCart consumes a guest cart once. Repeated calls only return the user cart.
func (s *Server) MergeCart(c *gin.Context) {
	user, ok := middleware.CurrentUser(c)
	if !ok {
		httpapi.Fail(c, http.StatusUnauthorized, "UNAUTHORIZED", "authentication required", nil)
		return
	}
	sessionID := strings.TrimSpace(c.GetHeader("X-Session-Id"))
	if !isUUID(sessionID) {
		httpapi.Fail(c, http.StatusBadRequest, "BAD_REQUEST", "X-Session-Id must be a UUID", nil)
		return
	}
	ctx := c.Request.Context()
	shop, err := s.getActiveShopBySlug(ctx, c.Param("slug"))
	if err != nil {
		httpapi.Fail(c, http.StatusNotFound, "SHOP_NOT_FOUND", "shop not found", nil)
		return
	}
	tx, err := s.deps.DB.BeginTx(ctx, nil)
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to start cart merge", map[string]any{"error": err.Error()})
		return
	}
	defer func() { _ = tx.Rollback() }()
	cartID, adjusted, err := s.mergeCartTx(ctx, tx, shop.ID, user.ID, sessionID)
	if err == nil {
		err = tx.Commit()
	}
	if err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to merge cart", map[string]any{"error": err.Error()})
		return
	}
	cart := cartResponse{Items: []cartItem{}}
	if cartID != "" {
		cart, err = s.loadCart(ctx, cartID)
		if err != nil {
			httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to load merged cart", map[string]any{"error": err.Error()})
			return
		}
	}
	httpapi.OK(c, struct {
		cartResponse
		Adjusted bool `json:"merge_adjusted"`
	}{cartResponse: cart, Adjusted: adjusted})
}

func (s *Server) mergeCartTx(ctx context.Context, tx *sql.Tx, shopID, userID, sessionID string) (string, bool, error) {
	guestID, found, err := findCartIDBySessionTx(ctx, tx, shopID, sessionID)
	if err != nil {
		return "", false, err
	}
	if !found {
		id, _, err := findCartIDByUserTx(ctx, tx, shopID, userID)
		return id, false, err
	}
	userCartID, err := s.getOrCreateCartIDTx(ctx, tx, shopID, cartIdentity{UserID: userID})
	if err != nil {
		return "", false, err
	}
	// Every merge takes cart locks in the same order, before locking products.
	rows, err := tx.QueryContext(ctx, `
SELECT id::text FROM carts WHERE shop_id = $1 AND id IN ($2, $3) ORDER BY id FOR UPDATE
`, shopID, userCartID, guestID)
	if err != nil {
		return "", false, err
	}
	guestExists := false
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			_ = rows.Close()
			return "", false, err
		}
		guestExists = guestExists || id == guestID
	}
	err = rows.Err()
	_ = rows.Close()
	if err != nil {
		return "", false, err
	}
	// Another request may have consumed the guest cart while we waited.
	if !guestExists {
		return userCartID, false, nil
	}
	rows, err = tx.QueryContext(ctx, `
SELECT ci.product_id::text, ci.quantity, COALESCE(u.quantity, 0), p.stock, p.is_active, p.shop_id::text
FROM cart_items ci
JOIN products p ON p.id = ci.product_id
LEFT JOIN cart_items u ON u.cart_id = $2 AND u.product_id = ci.product_id
WHERE ci.cart_id = $1
ORDER BY p.id FOR UPDATE OF p
`, guestID, userCartID)
	if err != nil {
		return "", false, err
	}
	type mergedItem struct {
		id       string
		quantity int
	}
	items := []mergedItem{}
	adjusted := false
	for rows.Next() {
		var id, productShop string
		var guestQuantity, userQuantity, stock int
		var active bool
		if err := rows.Scan(&id, &guestQuantity, &userQuantity, &stock, &active, &productShop); err != nil {
			_ = rows.Close()
			return "", false, err
		}
		if !active || stock <= 0 || productShop != shopID {
			adjusted = true
			continue
		}
		quantity := min(guestQuantity+userQuantity, stock, 99)
		adjusted = adjusted || quantity != guestQuantity+userQuantity
		items = append(items, mergedItem{id: id, quantity: quantity})
	}
	err = rows.Err()
	_ = rows.Close()
	if err != nil {
		return "", false, err
	}
	for _, item := range items {
		if _, err := tx.ExecContext(ctx, `
INSERT INTO cart_items (cart_id, product_id, quantity) VALUES ($1, $2, $3)
ON CONFLICT (cart_id, product_id) DO UPDATE SET quantity = EXCLUDED.quantity, updated_at = NOW()
`, userCartID, item.id, item.quantity); err != nil {
			return "", false, err
		}
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM carts WHERE id = $1 AND shop_id = $2 AND session_id = $3`, guestID, shopID, sessionID); err != nil {
		return "", false, err
	}
	return userCartID, adjusted, nil
}

type expectedCartItem struct {
	ProductID string `json:"product_id"`
	Quantity  int    `json:"quantity"`
	UnitPrice int    `json:"unit_price"`
}

type expectedCart struct {
	Items []expectedCartItem `json:"items"`
	Total int                `json:"total"`
}

func (expected *expectedCart) matches(items []orderCartItem, total int) bool {
	if expected == nil {
		return true
	} // Compatibility for callers predating cart review.
	if expected.Total != total || len(expected.Items) != len(items) {
		return false
	}
	byProduct := make(map[string]expectedCartItem, len(expected.Items))
	for _, item := range expected.Items {
		byProduct[item.ProductID] = item
	}
	if len(byProduct) != len(items) {
		return false
	}
	for _, item := range items {
		want, ok := byProduct[item.ProductID]
		if !ok || want.Quantity != item.Quantity || want.UnitPrice != item.UnitPrice {
			return false
		}
	}
	return true
}
