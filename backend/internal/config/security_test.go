package config

import (
	"bytes"
	"log/slog"
	"strings"
	"testing"
)

func TestLoadRejectsUnknownEnvironment(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://localhost/test")
	for _, value := range []string{"prod", "staging", "productoin"} {
		t.Run(value, func(t *testing.T) {
			t.Setenv("ENV", value)
			if _, err := Load(); err == nil || !strings.Contains(err.Error(), "ENV") {
				t.Fatalf("expected invalid ENV error, got %v", err)
			}
		})
	}
}

func TestLoadWarnsOnDefaultEnvironment(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://localhost/test")
	t.Setenv("ENV", "")
	var logs bytes.Buffer
	previous := slog.Default()
	slog.SetDefault(slog.New(slog.NewTextHandler(&logs, nil)))
	t.Cleanup(func() { slog.SetDefault(previous) })
	cfg, err := Load()
	if err != nil || cfg.Env != "development" {
		t.Fatalf("environment = %q, error = %v", cfg.Env, err)
	}
	if !strings.Contains(logs.String(), "WARN") || !strings.Contains(logs.String(), "ENV") {
		t.Fatal("missing warning about default development environment")
	}
}

func TestLoadRejectsUnsafeProxyConfig(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://localhost/test")
	t.Setenv("ENV", "test")
	for _, tt := range []struct{ proxies, platform string }{
		{"not-a-cidr", ""}, {"0.0.0.0/0", ""}, {"::/0", ""},
		{"127.0.0.1", ""}, {",", ""}, {"192.0.2.0/24,", ""},
		{"", "CF-Connecting-IP"}, {"192.0.2.0/24", "Authorization"},
	} {
		t.Run(tt.proxies+"/"+tt.platform, func(t *testing.T) {
			t.Setenv("TRUSTED_PROXIES", tt.proxies)
			t.Setenv("TRUSTED_PLATFORM", tt.platform)
			if _, err := Load(); err == nil {
				t.Fatal("unsafe proxy configuration accepted")
			}
		})
	}
}
