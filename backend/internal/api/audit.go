package api

import (
	"context"
	"database/sql"
	"encoding/json"

	"github.com/gin-gonic/gin"

	"ecommerce/backend/internal/middleware"
)

// sqlExecutor is satisfied by both *sql.DB and *sql.Tx. Audit rows are written
// through the transaction of the mutation they describe, so callers pass their *sql.Tx.
type sqlExecutor interface {
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
}

// sqlQueryer is satisfied by both *sql.DB and *sql.Tx.
type sqlQueryer interface {
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
}

func (s *Server) audit(c *gin.Context, exec sqlExecutor, shopID, action, resourceType, resourceID string, metadata map[string]interface{}) error {
	user, _ := middleware.CurrentUser(c)
	return s.insertAuditLog(
		c.Request.Context(),
		exec,
		user.ID,
		user.Role,
		shopID,
		middleware.RequestIDFromContext(c),
		action,
		resourceType,
		resourceID,
		metadata,
	)
}

func (s *Server) insertAuditLog(ctx context.Context, exec sqlExecutor, actorUserID, actorRole, shopID, requestID, action, resourceType, resourceID string, metadata map[string]interface{}) error {
	if metadata == nil {
		metadata = map[string]interface{}{}
	}
	metadataJSON, err := json.Marshal(metadata)
	if err != nil {
		return err
	}

	_, err = exec.ExecContext(ctx, `
INSERT INTO audit_logs (actor_user_id, shop_id, actor_role, request_id, action, resource_type, resource_id, metadata)
VALUES (NULLIF($1, '')::uuid, NULLIF($2, '')::uuid, NULLIF($3, ''), NULLIF($4, ''), $5, $6, $7, $8::jsonb)
`, actorUserID, shopID, actorRole, requestID, action, resourceType, resourceID, string(metadataJSON))
	return err
}
