package config

import "testing"

func TestLoadRequiresDatabaseURL(t *testing.T) {
	t.Setenv("DATABASE_URL", "")

	if _, err := Load(); err == nil {
		t.Fatal("expected DATABASE_URL error")
	}
}

func TestLoadRejectsWildcardCORSInProduction(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://example")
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

func TestLoadRequiresProductionFirebaseProject(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://example")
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

func TestLoadRequiresProductionCloudinaryCredentials(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://example")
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

func TestLoadProductionConfig(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://example")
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
}
