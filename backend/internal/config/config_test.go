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
}

func TestLoadRejectsInvalidDatabasePoolConfig(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://example")
	t.Setenv("DATABASE_MAX_OPEN_CONNS", "2")
	t.Setenv("DATABASE_MAX_IDLE_CONNS", "3")

	if _, err := Load(); err == nil {
		t.Fatal("expected invalid database pool config error")
	}
}
