package config

import (
	"strings"
	"testing"
)

const productionDatabaseURL = "postgres://appuser:secret@db.prod.internal:5432/ecommerce?sslmode=require"

func TestLoadRequiresDatabaseURL(t *testing.T) {
	t.Setenv("DATABASE_URL", "")

	if _, err := Load(); err == nil {
		t.Fatal("expected DATABASE_URL error")
	}
}

func TestLoadRejectsWildcardCORSInProduction(t *testing.T) {
	t.Setenv("DATABASE_URL", productionDatabaseURL)
	t.Setenv("ENV", "production")
	t.Setenv("CORS_ALLOW_ORIGINS", "*")
	t.Setenv("FIREBASE_PROJECT_ID", "project")
	t.Setenv("CLOUDINARY_CLOUD_NAME", "cloud")
	t.Setenv("CLOUDINARY_API_KEY", "key")
	t.Setenv("CLOUDINARY_API_SECRET", "secret")

	if _, err := Load(); err == nil {
		t.Fatal("expected production wildcard CORS error")
	}
}

func TestLoadRejectsInsecureOrPrivateCORSInProduction(t *testing.T) {
	tests := []struct {
		name   string
		origin string
	}{
		{name: "http origin", origin: "http://shop.example"},
		{name: "localhost", origin: "https://localhost:3000"},
		{name: "loopback", origin: "https://127.0.0.1:3000"},
		{name: "private ten", origin: "https://10.1.2.3"},
		{name: "private 172", origin: "https://172.20.1.2"},
		{name: "private 192", origin: "https://192.168.1.10"},
		{name: "path", origin: "https://shop.example/app"},
		{name: "query", origin: "https://shop.example?preview=true"},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Setenv("DATABASE_URL", productionDatabaseURL)
			t.Setenv("ENV", "production")
			t.Setenv("CORS_ALLOW_ORIGINS", tt.origin)
			t.Setenv("FIREBASE_PROJECT_ID", "project")
			t.Setenv("CLOUDINARY_CLOUD_NAME", "cloud")
			t.Setenv("CLOUDINARY_API_KEY", "key")
			t.Setenv("CLOUDINARY_API_SECRET", "secret")

			if _, err := Load(); err == nil {
				t.Fatal("expected production CORS origin error")
			}
		})
	}
}

func TestLoadRejectsProductionDatabaseURLWithoutSecureSSLMode(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://appuser:secret@db.prod.internal:5432/ecommerce?sslmode=disable")
	t.Setenv("ENV", "production")
	t.Setenv("CORS_ALLOW_ORIGINS", "https://shop.example")
	t.Setenv("FIREBASE_PROJECT_ID", "project")
	t.Setenv("CLOUDINARY_CLOUD_NAME", "cloud")
	t.Setenv("CLOUDINARY_API_KEY", "key")
	t.Setenv("CLOUDINARY_API_SECRET", "secret")

	_, err := Load()
	if err == nil {
		t.Fatal("expected production DATABASE_URL sslmode error")
	}
	if !strings.Contains(err.Error(), "sslmode=require") {
		t.Fatalf("expected sslmode error, got %v", err)
	}
}

func TestLoadRequiresProductionFirebaseProject(t *testing.T) {
	t.Setenv("DATABASE_URL", productionDatabaseURL)
	t.Setenv("ENV", "production")
	t.Setenv("CORS_ALLOW_ORIGINS", "https://shop.example")
	t.Setenv("FIREBASE_PROJECT_ID", "")
	t.Setenv("CLOUDINARY_CLOUD_NAME", "cloud")
	t.Setenv("CLOUDINARY_API_KEY", "key")
	t.Setenv("CLOUDINARY_API_SECRET", "secret")

	if _, err := Load(); err == nil {
		t.Fatal("expected production Firebase project error")
	}
}

func TestLoadRejectsProductionDevAuth(t *testing.T) {
	t.Setenv("DATABASE_URL", productionDatabaseURL)
	t.Setenv("ENV", "production")
	t.Setenv("CORS_ALLOW_ORIGINS", "https://shop.example")
	t.Setenv("FIREBASE_PROJECT_ID", "project")
	t.Setenv("DEV_AUTH_ENABLED", "true")
	t.Setenv("CLOUDINARY_CLOUD_NAME", "cloud")
	t.Setenv("CLOUDINARY_API_KEY", "key")
	t.Setenv("CLOUDINARY_API_SECRET", "secret")

	if _, err := Load(); err == nil {
		t.Fatal("expected production dev auth error")
	}
}

func TestLoadRequiresProductionCloudinaryCredentials(t *testing.T) {
	t.Setenv("DATABASE_URL", productionDatabaseURL)
	t.Setenv("ENV", "production")
	t.Setenv("CORS_ALLOW_ORIGINS", "https://shop.example")
	t.Setenv("FIREBASE_PROJECT_ID", "project")
	t.Setenv("CLOUDINARY_CLOUD_NAME", "cloud")
	t.Setenv("CLOUDINARY_API_KEY", "")
	t.Setenv("CLOUDINARY_API_SECRET", "secret")

	if _, err := Load(); err == nil {
		t.Fatal("expected production Cloudinary credentials error")
	}
}

func TestLoadDevelopmentDevAuth(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://example")
	t.Setenv("ENV", "development")
	t.Setenv("DEV_AUTH_ENABLED", "true")

	cfg, err := Load()
	if err != nil {
		t.Fatalf("Load() error = %v", err)
	}
	if !cfg.DevAuthEnabled {
		t.Fatal("expected DevAuthEnabled")
	}
}

func TestLoadProductionConfig(t *testing.T) {
	t.Setenv("DATABASE_URL", productionDatabaseURL)
	t.Setenv("DATABASE_MAX_OPEN_CONNS", "12")
	t.Setenv("DATABASE_MAX_IDLE_CONNS", "6")
	t.Setenv("DATABASE_CONN_MAX_LIFETIME_MINUTES", "15")
	t.Setenv("ENV", "production")
	t.Setenv("CORS_ALLOW_ORIGINS", "https://shop.example,https://admin.example")
	t.Setenv("FIREBASE_PROJECT_ID", "project")
	t.Setenv("CLOUDINARY_CLOUD_NAME", "cloud")
	t.Setenv("CLOUDINARY_API_KEY", "key")
	t.Setenv("CLOUDINARY_API_SECRET", "secret")

	cfg, err := Load()
	if err != nil {
		t.Fatalf("Load() error = %v", err)
	}
	if cfg.FirebaseProjectID != "project" {
		t.Fatalf("FirebaseProjectID = %q", cfg.FirebaseProjectID)
	}
	if len(cfg.CORSAllowOrigins) != 2 {
		t.Fatalf("CORSAllowOrigins length = %d", len(cfg.CORSAllowOrigins))
	}
	if cfg.DatabaseMaxOpenConns != 12 {
		t.Fatalf("DatabaseMaxOpenConns = %d", cfg.DatabaseMaxOpenConns)
	}
	if cfg.DatabaseMaxIdleConns != 6 {
		t.Fatalf("DatabaseMaxIdleConns = %d", cfg.DatabaseMaxIdleConns)
	}
	if cfg.DatabaseConnMaxLifetimeMinute != 15 {
		t.Fatalf("DatabaseConnMaxLifetimeMinute = %d", cfg.DatabaseConnMaxLifetimeMinute)
	}
	if cfg.ServerReadHeaderTimeoutSeconds != 10 {
		t.Fatalf("ServerReadHeaderTimeoutSeconds = %d", cfg.ServerReadHeaderTimeoutSeconds)
	}
	if cfg.ServerReadTimeoutSeconds != 30 {
		t.Fatalf("ServerReadTimeoutSeconds = %d", cfg.ServerReadTimeoutSeconds)
	}
	if cfg.ServerWriteTimeoutSeconds != 30 {
		t.Fatalf("ServerWriteTimeoutSeconds = %d", cfg.ServerWriteTimeoutSeconds)
	}
	if cfg.ServerIdleTimeoutSeconds != 60 {
		t.Fatalf("ServerIdleTimeoutSeconds = %d", cfg.ServerIdleTimeoutSeconds)
	}
}

func TestLoadRejectsInvalidDatabasePoolConfig(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://example")
	t.Setenv("DATABASE_MAX_OPEN_CONNS", "2")
	t.Setenv("DATABASE_MAX_IDLE_CONNS", "3")

	if _, err := Load(); err == nil {
		t.Fatal("expected invalid database pool config error")
	}
}

func TestLoadRejectsInvalidServerTimeoutConfig(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://example")
	t.Setenv("SERVER_WRITE_TIMEOUT_SECONDS", "0")

	_, err := Load()
	if err == nil {
		t.Fatal("expected invalid server timeout config error")
	}
	if !strings.Contains(err.Error(), "SERVER_WRITE_TIMEOUT_SECONDS") {
		t.Fatalf("expected server timeout error, got %v", err)
	}
}

func TestLoadRejectsNonIntegerServerTimeoutConfig(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://example")
	t.Setenv("SERVER_IDLE_TIMEOUT_SECONDS", "soon")

	_, err := Load()
	if err == nil {
		t.Fatal("expected invalid server timeout config error")
	}
	if !strings.Contains(err.Error(), "SERVER_IDLE_TIMEOUT_SECONDS") {
		t.Fatalf("expected server timeout error, got %v", err)
	}
}

func TestLoadServerTimeoutConfig(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://example")
	t.Setenv("SERVER_READ_HEADER_TIMEOUT_SECONDS", "5")
	t.Setenv("SERVER_READ_TIMEOUT_SECONDS", "11")
	t.Setenv("SERVER_WRITE_TIMEOUT_SECONDS", "17")
	t.Setenv("SERVER_IDLE_TIMEOUT_SECONDS", "29")

	cfg, err := Load()
	if err != nil {
		t.Fatalf("Load() error = %v", err)
	}
	if cfg.ServerReadHeaderTimeoutSeconds != 5 {
		t.Fatalf("ServerReadHeaderTimeoutSeconds = %d", cfg.ServerReadHeaderTimeoutSeconds)
	}
	if cfg.ServerReadTimeoutSeconds != 11 {
		t.Fatalf("ServerReadTimeoutSeconds = %d", cfg.ServerReadTimeoutSeconds)
	}
	if cfg.ServerWriteTimeoutSeconds != 17 {
		t.Fatalf("ServerWriteTimeoutSeconds = %d", cfg.ServerWriteTimeoutSeconds)
	}
	if cfg.ServerIdleTimeoutSeconds != 29 {
		t.Fatalf("ServerIdleTimeoutSeconds = %d", cfg.ServerIdleTimeoutSeconds)
	}
}

func setProductionEnv(t *testing.T) {
	t.Helper()
	t.Setenv("DATABASE_URL", productionDatabaseURL)
	t.Setenv("ENV", "production")
	t.Setenv("CORS_ALLOW_ORIGINS", "https://shop.example")
	t.Setenv("FIREBASE_PROJECT_ID", "project")
	t.Setenv("CLOUDINARY_CLOUD_NAME", "cloud")
	t.Setenv("CLOUDINARY_API_KEY", "key")
	t.Setenv("CLOUDINARY_API_SECRET", "secret")
}

func TestLoadRejectsShortProductionJobsToken(t *testing.T) {
	setProductionEnv(t)
	short := strings.Repeat("s", 31)
	t.Setenv("JOBS_TOKEN", short)

	_, err := Load()
	if err == nil || !strings.Contains(err.Error(), "JOBS_TOKEN") {
		t.Fatalf("Load() error = %v, want a JOBS_TOKEN error", err)
	}
	if strings.Contains(err.Error(), short) {
		t.Fatalf("the error must not repeat the token: %v", err)
	}
}

func TestLoadAcceptsProductionJobsToken(t *testing.T) {
	setProductionEnv(t)
	token := strings.Repeat("t", 32)
	t.Setenv("JOBS_TOKEN", "  "+token+"  ")

	cfg, err := Load()
	if err != nil {
		t.Fatalf("Load() error = %v", err)
	}
	if cfg.JobsToken != token {
		t.Fatalf("JobsToken = %q, want the trimmed token", cfg.JobsToken)
	}
}

// An unset token turns the job endpoints off, so production may leave it out.
func TestLoadAllowsProductionWithoutJobsToken(t *testing.T) {
	setProductionEnv(t)
	t.Setenv("JOBS_TOKEN", "")

	cfg, err := Load()
	if err != nil {
		t.Fatalf("Load() error = %v", err)
	}
	if cfg.JobsToken != "" {
		t.Fatalf("JobsToken = %q, want empty", cfg.JobsToken)
	}
}

func TestLoadAcceptsShortJobsTokenOutsideProduction(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://localhost/test")
	t.Setenv("ENV", "development")
	t.Setenv("JOBS_TOKEN", "dev-token")

	cfg, err := Load()
	if err != nil {
		t.Fatalf("Load() error = %v", err)
	}
	if cfg.JobsToken != "dev-token" {
		t.Fatalf("JobsToken = %q", cfg.JobsToken)
	}
}
