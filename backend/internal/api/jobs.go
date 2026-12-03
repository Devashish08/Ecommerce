package api

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"errors"
	"fmt"
	"log/slog"
	"net/http"

	"ecommerce/backend/internal/httpapi"
	"ecommerce/backend/internal/middleware"

	"github.com/gin-gonic/gin"
)

const jobsTokenHeader = "X-Jobs-Token"

// errOrderNotExpirable ends the transaction of an order that is no longer a
// pending guest order, so that nothing is committed for it.
var errOrderNotExpirable = errors.New("order is not a pending guest order")

// RequireJobsToken guards the endpoints that an external scheduler calls. The
// service runs with CPU throttling and may have no instance running, so it has no
// timer of its own. It answers 404 when no JOBS_TOKEN is configured, so that the
// endpoints do not exist for a deployment that did not ask for them.
func (s *Server) RequireJobsToken(c *gin.Context) {
	want := s.deps.Config.JobsToken
	if want == "" {
		httpapi.Fail(c, http.StatusNotFound, "NOT_FOUND", "not found", nil)
		c.Abort()
		return
	}

	// A repeated header is refused: the scheduler sends exactly one.
	values := c.Request.Header.Values(jobsTokenHeader)
	if len(values) != 1 || !jobsTokenMatches(values[0], want) {
		httpapi.Fail(c, http.StatusUnauthorized, "UNAUTHORIZED", "invalid jobs token", nil)
		c.Abort()
		return
	}
	c.Next()
}

// jobsTokenMatches compares in constant time. Comparing digests keeps the time
// independent of the length of the supplied value too.
func jobsTokenMatches(got, want string) bool {
	gotSum := sha256.Sum256([]byte(got))
	wantSum := sha256.Sum256([]byte(want))
	return subtle.ConstantTimeCompare(gotSum[:], wantSum[:]) == 1
}

// ExpireGuestOrders cancels the guest orders that the shop did not confirm in
// time and returns their stock. Each order has its own transaction, so one
// failure leaves the others done. When the batch is full the answer says that
// more may remain, and the scheduler's next call continues.
func (s *Server) ExpireGuestOrders(c *gin.Context) {
	ctx := c.Request.Context()
	requestID := middleware.RequestIDFromContext(c)

	rows, err := s.deps.DB.QueryContext(ctx, fmt.Sprintf(`
SELECT id::text
FROM orders
WHERE user_id IS NULL
  AND status = 'pending'
  AND payment_status = 'pending'
  AND created_at < NOW() - INTERVAL '%d hours'
ORDER BY created_at
LIMIT %d
`, guestOrderExpiryHours, expireGuestOrdersBatchSize))
	if err != nil {
		httpapi.Respond(c, httpapi.DBError("failed to list expired guest orders", err))
		return
	}
	defer rows.Close()

	var orderIDs []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			httpapi.Respond(c, httpapi.DBError("failed to scan expired guest order", err))
			return
		}
		orderIDs = append(orderIDs, id)
	}
	if err := rows.Err(); err != nil {
		httpapi.Respond(c, httpapi.DBError("failed to list expired guest orders", err))
		return
	}
	// A pooled connection is held until the cursor closes, and each order needs its own.
	_ = rows.Close()

	expired, failed := 0, 0
	for _, orderID := range orderIDs {
		done, err := s.expireGuestOrder(ctx, orderID, requestID)
		switch {
		case err != nil:
			failed++
			slog.Error("failed to expire guest order", "order_id", orderID, "error", httpapi.SafeErrorCause(err.Error()))
		case done:
			expired++
		}
	}

	httpapi.OK(c, gin.H{
		"expired":   expired,
		"failed":    failed,
		"remaining": len(orderIDs) >= expireGuestOrdersBatchSize,
	})
}

// expireGuestOrder cancels one order in its own transaction. It returns false
// without an error when the order is no longer a pending guest order, or another
// transaction holds it: the shop or the customer acted first, or a second job is
// running, and that must stand.
func (s *Server) expireGuestOrder(ctx context.Context, orderID, requestID string) (bool, error) {
	expired := false
	err := s.withTx(ctx, func(tx *sql.Tx) error {
		var shopID string
		err := tx.QueryRowContext(ctx, `
SELECT shop_id::text
FROM orders
WHERE id = $1
  AND user_id IS NULL
  AND status = 'pending'
  AND payment_status = 'pending'
FOR UPDATE SKIP LOCKED
`, orderID).Scan(&shopID)
		if errors.Is(err, sql.ErrNoRows) {
			return errOrderNotExpirable
		}
		if err != nil {
			return err
		}

		if err := restoreOrderStockTx(ctx, tx, orderID, shopID); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE orders SET status = $1, cancel_reason = $2, updated_at = NOW() WHERE id = $3`,
			orderStatusCancelled, cancelReasonExpired, orderID); err != nil {
			return err
		}
		if err := s.insertAuditLog(ctx, tx, "", "", shopID, requestID, "system.order.expire", "order", orderID, map[string]interface{}{
			"from":          orderStatusPending,
			"to":            orderStatusCancelled,
			"cancel_reason": cancelReasonExpired,
		}); err != nil {
			return err
		}
		expired = true
		return nil
	})
	if errors.Is(err, errOrderNotExpirable) {
		return false, nil
	}
	return expired, err
}
