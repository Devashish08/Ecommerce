package migrations

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"embed"
	"fmt"
	"io/fs"
	"regexp"
	"slices"
	"strings"
)

const advisoryLockID int64 = 816893754

const createTrackingTable = `CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  checksum TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)`

var migrationFilenamePattern = regexp.MustCompile(`^[0-9]{3}_[a-z0-9_]+\.sql$`)

//go:embed *.sql
var files embed.FS

type migration struct {
	name     string
	contents []byte
	checksum string
}

// Run validates and applies the embedded SQL migrations in one locked transaction.
func Run(ctx context.Context, db *sql.DB) error {
	migrations, err := load()
	if err != nil {
		return err
	}
	return run(ctx, db, migrations)
}

func load() ([]migration, error) {
	return loadFS(files)
}

func loadFS(fsys fs.FS) ([]migration, error) {
	entries, err := fs.ReadDir(fsys, ".")
	if err != nil {
		return nil, fmt.Errorf("read embedded migrations: %w", err)
	}

	migrations := make([]migration, 0, len(entries))
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".sql") {
			continue
		}
		if !migrationFilenamePattern.MatchString(entry.Name()) {
			return nil, fmt.Errorf("invalid migration filename: %s", entry.Name())
		}
		contents, err := fs.ReadFile(fsys, entry.Name())
		if err != nil {
			return nil, fmt.Errorf("read embedded migration %s: %w", entry.Name(), err)
		}
		migrations = append(migrations, migration{
			name:     entry.Name(),
			contents: contents,
			checksum: fmt.Sprintf("%x", sha256.Sum256(contents)),
		})
	}
	slices.SortFunc(migrations, func(a, b migration) int {
		return strings.Compare(a.name, b.name)
	})
	if len(migrations) == 0 {
		return nil, fmt.Errorf("no embedded SQL migrations")
	}
	return migrations, nil
}

func run(ctx context.Context, db *sql.DB, migrations []migration) (err error) {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin migration transaction: %w", err)
	}
	defer func() {
		if err != nil {
			_ = tx.Rollback()
		}
	}()

	if _, err = tx.ExecContext(ctx, `SELECT pg_advisory_xact_lock($1)`, advisoryLockID); err != nil {
		return fmt.Errorf("acquire migration lock: %w", err)
	}
	if _, err = tx.ExecContext(ctx, createTrackingTable); err != nil {
		return fmt.Errorf("create migration tracking table: %w", err)
	}

	applied, err := readApplied(ctx, tx)
	if err != nil {
		return err
	}
	if len(applied) == 0 {
		var legacySchema bool
		if err = tx.QueryRowContext(ctx, `SELECT to_regclass('public.shops') IS NOT NULL`).Scan(&legacySchema); err != nil {
			return fmt.Errorf("check for legacy schema: %w", err)
		}
		if legacySchema {
			return fmt.Errorf("existing schema has no migration records; verify it and use migrate_psql.sh with MIGRATIONS_BASELINE_EXISTING=1")
		}
	}
	if err = validateApplied(migrations, applied); err != nil {
		return err
	}

	for _, migration := range migrations {
		if _, ok := applied[migration.name]; ok {
			continue
		}
		if _, err = tx.ExecContext(ctx, string(migration.contents)); err != nil {
			return fmt.Errorf("apply migration %s: %w", migration.name, err)
		}
		if _, err = tx.ExecContext(ctx,
			`INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)`,
			migration.name, migration.checksum,
		); err != nil {
			return fmt.Errorf("record migration %s: %w", migration.name, err)
		}
	}

	if err = tx.Commit(); err != nil {
		return fmt.Errorf("commit migrations: %w", err)
	}
	return nil
}

func readApplied(ctx context.Context, tx *sql.Tx) (map[string]string, error) {
	rows, err := tx.QueryContext(ctx, `SELECT version, checksum FROM schema_migrations ORDER BY version`)
	if err != nil {
		return nil, fmt.Errorf("read applied migrations: %w", err)
	}
	defer rows.Close()

	applied := make(map[string]string)
	for rows.Next() {
		var version, checksum string
		if err := rows.Scan(&version, &checksum); err != nil {
			return nil, fmt.Errorf("scan applied migration: %w", err)
		}
		applied[version] = checksum
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("read applied migrations: %w", err)
	}
	return applied, nil
}

func validateApplied(migrations []migration, applied map[string]string) error {
	known := make(map[string]struct{}, len(migrations))
	for _, migration := range migrations {
		known[migration.name] = struct{}{}
	}
	for version := range applied {
		if _, ok := known[version]; !ok {
			return fmt.Errorf("database contains unknown migration %s", version)
		}
	}

	missing := false
	for _, migration := range migrations {
		checksum, ok := applied[migration.name]
		if !ok {
			missing = true
			continue
		}
		if missing {
			return fmt.Errorf("applied migrations are not an ordered prefix; %s follows a missing migration", migration.name)
		}
		if checksum != migration.checksum {
			return fmt.Errorf("checksum mismatch for applied migration %s", migration.name)
		}
	}
	return nil
}
