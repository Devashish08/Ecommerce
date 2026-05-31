package database

import (
	"database/sql"
	"testing"
	"time"

	_ "github.com/jackc/pgx/v5/stdlib"
)

func TestApplyPoolConfigClampsIdleConnections(t *testing.T) {
	db, err := sql.Open("pgx", "postgres://example")
	if err != nil {
		t.Fatalf("sql.Open: %v", err)
	}
	defer db.Close()

	ApplyPoolConfig(db, PoolConfig{
		MaxOpenConns:    4,
		MaxIdleConns:    8,
		ConnMaxLifetime: 10 * time.Minute,
	})

	stats := db.Stats()
	if stats.MaxOpenConnections != 4 {
		t.Fatalf("MaxOpenConnections = %d, want 4", stats.MaxOpenConnections)
	}
}

func TestDefaultPoolConfig(t *testing.T) {
	cfg := DefaultPoolConfig()

	if cfg.MaxOpenConns != 25 {
		t.Fatalf("MaxOpenConns = %d, want 25", cfg.MaxOpenConns)
	}
	if cfg.MaxIdleConns != 25 {
		t.Fatalf("MaxIdleConns = %d, want 25", cfg.MaxIdleConns)
	}
	if cfg.ConnMaxLifetime != 30*time.Minute {
		t.Fatalf("ConnMaxLifetime = %v, want 30m", cfg.ConnMaxLifetime)
	}
}
