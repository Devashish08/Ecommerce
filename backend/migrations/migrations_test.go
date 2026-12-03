package migrations

import (
	"crypto/sha256"
	"errors"
	"fmt"
	"regexp"
	"testing"
	"testing/fstest"

	"github.com/DATA-DOG/go-sqlmock"
)

func TestLoadRejectsInvalidMigrationFilename(t *testing.T) {
	_, err := loadFS(fstest.MapFS{
		"010-add-index.sql": {Data: []byte("SELECT 1")},
	})
	if err == nil || !regexp.MustCompile(`invalid migration filename: 010-add-index\.sql`).MatchString(err.Error()) {
		t.Fatalf("loadFS() error = %v, want invalid filename", err)
	}
}

func TestEmbeddedMigrationsFreshAndReplay(t *testing.T) {
	migrations, err := load()
	if err != nil {
		t.Fatal(err)
	}
	if got, want := len(migrations), 10; got != want {
		t.Fatalf("embedded migration count = %d, want %d", got, want)
	}

	t.Run("fresh", func(t *testing.T) {
		db, mock, err := sqlmock.New()
		if err != nil {
			t.Fatal(err)
		}
		defer db.Close()

		expectPrelude(mock, sqlmock.NewRows([]string{"version", "checksum"}))
		mock.ExpectQuery(regexp.QuoteMeta(`SELECT to_regclass('public.shops') IS NOT NULL`)).
			WillReturnRows(sqlmock.NewRows([]string{"exists"}).AddRow(false))
		for _, migration := range migrations {
			mock.ExpectExec(regexp.QuoteMeta(string(migration.contents))).WillReturnResult(sqlmock.NewResult(0, 0))
			mock.ExpectExec(regexp.QuoteMeta(`INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)`)).
				WithArgs(migration.name, migration.checksum).
				WillReturnResult(sqlmock.NewResult(0, 1))
		}
		mock.ExpectCommit()

		if err := Run(t.Context(), db); err != nil {
			t.Fatalf("Run() error = %v", err)
		}
		if err := mock.ExpectationsWereMet(); err != nil {
			t.Fatal(err)
		}
	})

	t.Run("replay", func(t *testing.T) {
		db, mock, err := sqlmock.New()
		if err != nil {
			t.Fatal(err)
		}
		defer db.Close()

		rows := sqlmock.NewRows([]string{"version", "checksum"})
		for _, migration := range migrations {
			rows.AddRow(migration.name, migration.checksum)
		}
		expectPrelude(mock, rows)
		mock.ExpectCommit()

		if err := Run(t.Context(), db); err != nil {
			t.Fatalf("Run() error = %v", err)
		}
		if err := mock.ExpectationsWereMet(); err != nil {
			t.Fatal(err)
		}
	})
}

func TestRunFailsClosed(t *testing.T) {
	first := testMigration("001_first.sql", "SELECT 1")
	second := testMigration("002_second.sql", "SELECT 2")

	tests := []struct {
		name    string
		rows    *sqlmock.Rows
		wantErr string
	}{
		{
			name:    "checksum mismatch",
			rows:    sqlmock.NewRows([]string{"version", "checksum"}).AddRow(first.name, "changed"),
			wantErr: "checksum mismatch for applied migration 001_first.sql",
		},
		{
			name:    "unknown applied version",
			rows:    sqlmock.NewRows([]string{"version", "checksum"}).AddRow("999_unknown.sql", "anything"),
			wantErr: "database contains unknown migration 999_unknown.sql",
		},
		{
			name:    "non-prefix history",
			rows:    sqlmock.NewRows([]string{"version", "checksum"}).AddRow(second.name, second.checksum),
			wantErr: "applied migrations are not an ordered prefix",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			db, mock, err := sqlmock.New()
			if err != nil {
				t.Fatal(err)
			}
			defer db.Close()

			expectPrelude(mock, tt.rows)
			mock.ExpectRollback()
			err = run(t.Context(), db, []migration{first, second})
			if err == nil || !regexp.MustCompile(tt.wantErr).MatchString(err.Error()) {
				t.Fatalf("run() error = %v, want match %q", err, tt.wantErr)
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatal(err)
			}
		})
	}
}

func TestRunRefusesAutomaticLegacyBaseline(t *testing.T) {
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	expectPrelude(mock, sqlmock.NewRows([]string{"version", "checksum"}))
	mock.ExpectQuery(regexp.QuoteMeta(`SELECT to_regclass('public.shops') IS NOT NULL`)).
		WillReturnRows(sqlmock.NewRows([]string{"exists"}).AddRow(true))
	mock.ExpectRollback()

	err = run(t.Context(), db, []migration{testMigration("001_first.sql", "SELECT 1")})
	if err == nil || !regexp.MustCompile("existing schema has no migration records").MatchString(err.Error()) {
		t.Fatalf("run() error = %v, want legacy schema refusal", err)
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatal(err)
	}
}

func TestRunRollsBackFailedSQLAndRecord(t *testing.T) {
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	broken := testMigration("001_broken.sql", "SELECT broken")
	expectPrelude(mock, sqlmock.NewRows([]string{"version", "checksum"}))
	mock.ExpectQuery(regexp.QuoteMeta(`SELECT to_regclass('public.shops') IS NOT NULL`)).
		WillReturnRows(sqlmock.NewRows([]string{"exists"}).AddRow(false))
	mock.ExpectExec(regexp.QuoteMeta(string(broken.contents))).WillReturnError(errors.New("broken SQL"))
	mock.ExpectRollback()

	err = run(t.Context(), db, []migration{broken})
	if err == nil || !regexp.MustCompile("apply migration 001_broken.sql").MatchString(err.Error()) {
		t.Fatalf("run() error = %v, want failed migration", err)
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatal(err)
	}
}

func expectPrelude(mock sqlmock.Sqlmock, rows *sqlmock.Rows) {
	mock.ExpectBegin()
	mock.ExpectExec(regexp.QuoteMeta(`SELECT pg_advisory_xact_lock($1)`)).
		WithArgs(advisoryLockID).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectExec(regexp.QuoteMeta(createTrackingTable)).WillReturnResult(sqlmock.NewResult(0, 0))
	mock.ExpectQuery(regexp.QuoteMeta(`SELECT version, checksum FROM schema_migrations ORDER BY version`)).WillReturnRows(rows)
}

func testMigration(name, contents string) migration {
	sum := sha256.Sum256([]byte(contents))
	return migration{name: name, contents: []byte(contents), checksum: fmt.Sprintf("%x", sum)}
}
