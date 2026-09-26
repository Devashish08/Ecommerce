package migrations

import (
	"bytes"
	"context"
	"database/sql"
	"fmt"
	"net"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	_ "github.com/jackc/pgx/v5/stdlib"
)

func TestPostgresMigrationLifecycle(t *testing.T) {
	databaseURL := os.Getenv("MIGRATIONS_TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set MIGRATIONS_TEST_DATABASE_URL to a dedicated local PostgreSQL database")
	}
	u, err := url.Parse(databaseURL)
	if err != nil || (u.Scheme != "postgres" && u.Scheme != "postgresql") || u.Path == "" || u.Path == "/" {
		t.Fatal("MIGRATIONS_TEST_DATABASE_URL must be a PostgreSQL URL with a database name")
	}
	host := u.Hostname()
	ip := net.ParseIP(host)
	if host != "localhost" && (ip == nil || !ip.IsLoopback()) {
		t.Fatal("MIGRATIONS_TEST_DATABASE_URL must use localhost or a loopback IP")
	}
	for key := range u.Query() {
		switch strings.ToLower(key) {
		case "host", "hostaddr", "service", "servicefile":
			t.Fatalf("MIGRATIONS_TEST_DATABASE_URL must not override its local host with %s", key)
		}
	}
	for _, key := range []string{"PGHOSTADDR", "PGSERVICE", "PGSERVICEFILE"} {
		if os.Getenv(key) != "" {
			t.Fatalf("%s must be unset for the local-only migration test", key)
		}
	}

	admin, err := sql.Open("pgx", databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	defer admin.Close()
	var publicRelations int
	if err := admin.QueryRowContext(t.Context(), `
SELECT COUNT(*)
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'`).Scan(&publicRelations); err != nil {
		t.Fatal(err)
	}
	if publicRelations != 0 {
		t.Fatalf("refusing populated database: public contains %d relations", publicRelations)
	}

	schema := fmt.Sprintf("migration_test_%d", time.Now().UnixNano())
	if _, err := admin.ExecContext(t.Context(), `CREATE SCHEMA `+schema); err != nil {
		t.Fatal(err)
	}
	defer func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if _, err := admin.ExecContext(ctx, `DROP SCHEMA `+schema+` CASCADE`); err != nil {
			t.Errorf("drop test schema: %v", err)
		}
	}()
	query := u.Query()
	query.Set("search_path", schema)
	u.RawQuery = query.Encode()
	db, err := sql.Open("pgx", u.String())
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	base := []migration{
		testMigration("001_first.sql", `CREATE TABLE first_table (id integer PRIMARY KEY)`),
		testMigration("002_second.sql", `ALTER TABLE first_table ADD COLUMN name text`),
	}
	if err := run(t.Context(), db, base); err != nil {
		t.Fatalf("fresh run: %v", err)
	}
	if err := run(t.Context(), db, base); err != nil {
		t.Fatalf("replay: %v", err)
	}

	if _, err := db.ExecContext(t.Context(), `UPDATE schema_migrations SET checksum = 'changed' WHERE version = '001_first.sql'`); err != nil {
		t.Fatal(err)
	}
	if err := run(t.Context(), db, base); err == nil || !strings.Contains(err.Error(), "checksum mismatch") {
		t.Fatalf("checksum run error = %v", err)
	}
	if _, err := db.ExecContext(t.Context(), `UPDATE schema_migrations SET checksum = $1 WHERE version = $2`, base[0].checksum, base[0].name); err != nil {
		t.Fatal(err)
	}

	broken := append(base, testMigration("003_broken.sql", `CREATE TABLE rolled_back (id integer); SELECT 1/0`))
	if err := run(t.Context(), db, broken); err == nil {
		t.Fatal("broken migration unexpectedly succeeded")
	}
	var rolledBack bool
	if err := db.QueryRowContext(t.Context(), `SELECT to_regclass('rolled_back') IS NULL`).Scan(&rolledBack); err != nil || !rolledBack {
		t.Fatalf("failed migration left schema changes: rolledBack=%v err=%v", rolledBack, err)
	}
	var brokenRecords int
	if err := db.QueryRowContext(t.Context(), `SELECT COUNT(*) FROM schema_migrations WHERE version = '003_broken.sql'`).Scan(&brokenRecords); err != nil || brokenRecords != 0 {
		t.Fatalf("failed migration record count = %d, err=%v", brokenRecords, err)
	}

	concurrent := append(base, testMigration("003_concurrent.sql", `SELECT pg_sleep(0.2); CREATE TABLE concurrent_table (id integer)`))
	errors := make(chan error, 2)
	var wg sync.WaitGroup
	for range 2 {
		wg.Go(func() { errors <- run(t.Context(), db, concurrent) })
	}
	wg.Wait()
	close(errors)
	for err := range errors {
		if err != nil {
			t.Fatalf("concurrent run: %v", err)
		}
	}
	var concurrentRecords int
	if err := db.QueryRowContext(t.Context(), `SELECT COUNT(*) FROM schema_migrations WHERE version = '003_concurrent.sql'`).Scan(&concurrentRecords); err != nil || concurrentRecords != 1 {
		t.Fatalf("concurrent migration record count = %d, err=%v", concurrentRecords, err)
	}

	cancellable := append(concurrent, testMigration("004_cancel.sql", `SELECT pg_sleep(0.2); CREATE TABLE cancelled_table (id integer)`))
	ctx, cancel := context.WithTimeout(t.Context(), 20*time.Millisecond)
	err = run(ctx, db, cancellable)
	cancel()
	if err == nil {
		t.Fatal("cancelled migration unexpectedly succeeded")
	}
	if err := run(t.Context(), db, cancellable); err != nil {
		t.Fatalf("run after cancellation: %v", err)
	}

	assertServerDoesNotListenOnMigrationFailure(t, u.String())
}

func TestWaitForServerProcessReapsCancelledChild(t *testing.T) {
	ctx, cancel := context.WithTimeout(t.Context(), 20*time.Millisecond)
	defer cancel()
	cmd := exec.CommandContext(ctx, "sleep", "10")
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	done := make(chan error, 1)
	go func() { done <- cmd.Wait() }()

	listened, err := waitForServerProcess(ctx, done, 0)
	if err == nil {
		t.Fatal("cancelled child unexpectedly exited successfully")
	}
	if listened {
		t.Fatal("unexpected listener")
	}
	if cmd.ProcessState == nil {
		t.Fatal("cancelled child was not waited")
	}
}

func assertServerDoesNotListenOnMigrationFailure(t *testing.T, databaseURL string) {
	t.Helper()
	binary := filepath.Join(t.TempDir(), "server")
	build := exec.CommandContext(t.Context(), "go", "build", "-buildvcs=false", "-o", binary, "./cmd/server")
	build.Dir = ".."
	if output, err := build.CombinedOutput(); err != nil {
		t.Fatalf("build server: %v\n%s", err, output)
	}

	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	port := listener.Addr().(*net.TCPAddr).Port
	if err := listener.Close(); err != nil {
		t.Fatal(err)
	}

	ctx, cancel := context.WithTimeout(t.Context(), 20*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, binary)
	cmd.Env = []string{
		"DATABASE_URL=" + databaseURL,
		"ENV=test",
		"PORT=" + strconv.Itoa(port),
		"CORS_ALLOW_ORIGINS=http://localhost",
		"DEV_AUTH_ENABLED=true",
		"LOG_LEVEL=error",
	}
	var output bytes.Buffer
	cmd.Stdout = &output
	cmd.Stderr = &output
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	done := make(chan error, 1)
	go func() { done <- cmd.Wait() }()

	listened, processErr := waitForServerProcess(ctx, done, port)
	if listened {
		t.Fatal("server accepted an HTTP connection before migration failure")
	}
	if processErr == nil || !strings.Contains(output.String(), "failed to migrate database") || !strings.Contains(output.String(), "unknown migration") {
		t.Fatalf("server exit = %v, output = %s", processErr, output.String())
	}
}

func waitForServerProcess(ctx context.Context, done <-chan error, port int) (bool, error) {
	listened := false
	ticker := time.NewTicker(10 * time.Millisecond)
	defer ticker.Stop()
	for {
		select {
		case processErr := <-done:
			return listened, processErr
		case <-ticker.C:
			connection, err := net.DialTimeout("tcp", fmt.Sprintf("127.0.0.1:%d", port), 5*time.Millisecond)
			if err == nil {
				listened = true
				_ = connection.Close()
			}
		case <-ctx.Done():
			processErr := <-done
			if processErr == nil {
				processErr = ctx.Err()
			}
			return listened, processErr
		}
	}
}
