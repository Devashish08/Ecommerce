package api

import (
	"context"
	"database/sql"

	"ecommerce/backend/internal/httpapi"
)

// withTx runs fn inside one transaction: it commits when fn returns nil and rolls back otherwise.
// A failure to begin or commit is returned as an *httpapi.Error; an error from fn is returned unchanged.
func (s *Server) withTx(ctx context.Context, fn func(tx *sql.Tx) error) error {
	tx, err := s.deps.DB.BeginTx(ctx, nil)
	if err != nil {
		return httpapi.DBError("failed to start transaction", err)
	}
	// The deferred rollback also covers a panic in fn. After Commit has been
	// attempted the transaction is finished, so there is nothing to roll back.
	committing := false
	defer func() {
		if !committing {
			_ = tx.Rollback()
		}
	}()

	if err := fn(tx); err != nil {
		return err
	}
	committing = true
	if err := tx.Commit(); err != nil {
		return httpapi.DBError("failed to commit", err)
	}
	return nil
}
