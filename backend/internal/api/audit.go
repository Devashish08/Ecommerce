package api

import (
	"context"
	"encoding/json"

	"github.com/gin-gonic/gin"

	"ecommerce/backend/internal/middleware"
)

func (s *Server) audit(c *gin.Context, shopID, action, resourceType, resourceID string, metadata map[string]interface{}) error {
	user, _ := middleware.CurrentUser(c)
	return s.insertAuditLog(
		c.Request.Context(),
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

func (s *Server) insertAuditLog(ctx context.Context, actorUserID, actorRole, shopID, requestID, action, resourceType, resourceID string, metadata map[string]interface{}) error {
	if metadata == nil {
		metadata = map[string]interface{}{}
	}
	metadataJSON, err := json.Marshal(metadata)
	if err != nil {
		return err
	}

	_, err = s.deps.DB.ExecContext(ctx, `
INSERT INTO audit_logs (actor_user_id, shop_id, actor_role, request_id, action, resource_type, resource_id, metadata)
VALUES (NULLIF($1, '')::uuid, NULLIF($2, '')::uuid, NULLIF($3, ''), NULLIF($4, ''), $5, $6, $7, $8::jsonb)
`, actorUserID, shopID, actorRole, requestID, action, resourceType, resourceID, string(metadataJSON))
	return err
}
