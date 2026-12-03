package config

import (
	"errors"
	"fmt"
	"log/slog"
	"net/netip"
	"net/url"
	"os"
	"strconv"
	"strings"
)

const minProductionJobsTokenChars = 32

type Config struct {
	Port        int
	DatabaseURL string

	DatabaseMaxOpenConns          int
	DatabaseMaxIdleConns          int
	DatabaseConnMaxLifetimeMinute int

	Env string

	// Auth
	FirebaseProjectID string
	DevAuthEnabled    bool

	// JobsToken guards the internal job endpoints that an external scheduler calls.
	// Empty turns those endpoints off.
	JobsToken string

	// Image uploads
	CloudinaryCloudName    string
	CloudinaryAPIKey       string
	CloudinaryAPISecret    string
	CloudinaryUploadFolder string

	// Runtime
	LogLevel                       slog.Level
	ServerReadHeaderTimeoutSeconds int
	ServerReadTimeoutSeconds       int
	ServerWriteTimeoutSeconds      int
	ServerIdleTimeoutSeconds       int

	CORSAllowOrigins []string
	TrustedProxies   []string
	TrustedPlatform  string
}

func Load() (Config, error) {
	var cfg Config
	var err error

	cfg.Port = readIntEnv("PORT", 8080)
	cfg.DatabaseURL = strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if cfg.DatabaseURL == "" {
		return Config{}, errors.New("DATABASE_URL is required")
	}
	cfg.DatabaseMaxOpenConns = readIntEnv("DATABASE_MAX_OPEN_CONNS", 25)
	cfg.DatabaseMaxIdleConns = readIntEnv("DATABASE_MAX_IDLE_CONNS", 25)
	cfg.DatabaseConnMaxLifetimeMinute = readIntEnv("DATABASE_CONN_MAX_LIFETIME_MINUTES", 30)
	if cfg.DatabaseMaxOpenConns <= 0 {
		return Config{}, errors.New("DATABASE_MAX_OPEN_CONNS must be positive")
	}
	if cfg.DatabaseMaxIdleConns < 0 {
		return Config{}, errors.New("DATABASE_MAX_IDLE_CONNS cannot be negative")
	}
	if cfg.DatabaseMaxIdleConns > cfg.DatabaseMaxOpenConns {
		return Config{}, errors.New("DATABASE_MAX_IDLE_CONNS cannot exceed DATABASE_MAX_OPEN_CONNS")
	}
	if cfg.DatabaseConnMaxLifetimeMinute <= 0 {
		return Config{}, errors.New("DATABASE_CONN_MAX_LIFETIME_MINUTES must be positive")
	}

	cfg.Env = strings.ToLower(strings.TrimSpace(os.Getenv("ENV")))
	if cfg.Env == "" {
		cfg.Env = "development"
		slog.Warn("ENV is unset; defaulting to development")
	}
	if cfg.Env != "development" && cfg.Env != "test" && cfg.Env != "production" {
		return Config{}, errors.New("ENV must be development, test, or production")
	}
	if raw := strings.TrimSpace(os.Getenv("TRUSTED_PROXIES")); raw != "" {
		for value := range strings.SplitSeq(raw, ",") {
			prefix, err := netip.ParsePrefix(strings.TrimSpace(value))
			if err != nil || prefix.Bits() == 0 {
				return Config{}, errors.New("TRUSTED_PROXIES must contain explicit CIDRs, never all addresses")
			}
			cfg.TrustedProxies = append(cfg.TrustedProxies, prefix.String())
		}
	}
	cfg.TrustedPlatform = strings.TrimSpace(os.Getenv("TRUSTED_PLATFORM"))
	switch cfg.TrustedPlatform {
	case "":
	case "CF-Connecting-IP", "X-Real-IP":
		if len(cfg.TrustedProxies) == 0 {
			return Config{}, errors.New("TRUSTED_PLATFORM requires TRUSTED_PROXIES")
		}
	default:
		return Config{}, errors.New("TRUSTED_PLATFORM must be empty, CF-Connecting-IP, or X-Real-IP")
	}

	cfg.FirebaseProjectID = strings.TrimSpace(os.Getenv("FIREBASE_PROJECT_ID"))
	cfg.DevAuthEnabled = readBoolEnv("DEV_AUTH_ENABLED", false)
	cfg.JobsToken = strings.TrimSpace(os.Getenv("JOBS_TOKEN"))
	// Firebase is required for protected endpoints, but the service can still boot without it for health checks.

	cfg.CloudinaryCloudName = strings.TrimSpace(os.Getenv("CLOUDINARY_CLOUD_NAME"))
	cfg.CloudinaryAPIKey = strings.TrimSpace(os.Getenv("CLOUDINARY_API_KEY"))
	cfg.CloudinaryAPISecret = strings.TrimSpace(os.Getenv("CLOUDINARY_API_SECRET"))
	cfg.CloudinaryUploadFolder = strings.Trim(strings.TrimSpace(os.Getenv("CLOUDINARY_UPLOAD_FOLDER")), "/")
	if cfg.CloudinaryUploadFolder == "" {
		cfg.CloudinaryUploadFolder = "ecommerce"
	}

	cfg.LogLevel = slog.LevelInfo
	if v := strings.TrimSpace(os.Getenv("LOG_LEVEL")); v != "" {
		cfg.LogLevel = parseLogLevel(v)
	}
	if cfg.ServerReadHeaderTimeoutSeconds, err = readPositiveIntEnv("SERVER_READ_HEADER_TIMEOUT_SECONDS", 10); err != nil {
		return Config{}, err
	}
	if cfg.ServerReadTimeoutSeconds, err = readPositiveIntEnv("SERVER_READ_TIMEOUT_SECONDS", 30); err != nil {
		return Config{}, err
	}
	if cfg.ServerWriteTimeoutSeconds, err = readPositiveIntEnv("SERVER_WRITE_TIMEOUT_SECONDS", 30); err != nil {
		return Config{}, err
	}
	if cfg.ServerIdleTimeoutSeconds, err = readPositiveIntEnv("SERVER_IDLE_TIMEOUT_SECONDS", 60); err != nil {
		return Config{}, err
	}

	cfg.CORSAllowOrigins = parseCSVEnv("CORS_ALLOW_ORIGINS", []string{"*"})
	if cfg.Env == "production" {
		if !hasSecureDatabaseSSLMode(cfg.DatabaseURL) {
			return Config{}, errors.New("DATABASE_URL must use sslmode=require, verify-ca, or verify-full in production")
		}
		for _, origin := range cfg.CORSAllowOrigins {
			if err := validateProductionCORSOrigin(origin); err != nil {
				return Config{}, err
			}
		}
		if cfg.FirebaseProjectID == "" {
			return Config{}, errors.New("FIREBASE_PROJECT_ID is required in production")
		}
		if cfg.DevAuthEnabled {
			return Config{}, errors.New("DEV_AUTH_ENABLED must be false in production")
		}
		if cfg.CloudinaryCloudName == "" || cfg.CloudinaryAPIKey == "" || cfg.CloudinaryAPISecret == "" {
			return Config{}, errors.New("Cloudinary credentials are required in production")
		}
		// An unset token turns the job endpoints off; a token that is set must be hard to guess.
		if cfg.JobsToken != "" && len(cfg.JobsToken) < minProductionJobsTokenChars {
			return Config{}, fmt.Errorf("JOBS_TOKEN must be at least %d characters in production", minProductionJobsTokenChars)
		}
	}

	return cfg, nil
}

func (c Config) Addr() string {
	return fmt.Sprintf(":%d", c.Port)
}

func readIntEnv(key string, fallback int) int {
	raw := strings.TrimSpace(os.Getenv(key))
	if raw == "" {
		return fallback
	}
	v, err := strconv.Atoi(raw)
	if err != nil {
		return fallback
	}
	return v
}

func readPositiveIntEnv(key string, fallback int) (int, error) {
	raw := strings.TrimSpace(os.Getenv(key))
	if raw == "" {
		return fallback, nil
	}
	v, err := strconv.Atoi(raw)
	if err != nil || v <= 0 {
		return 0, fmt.Errorf("%s must be a positive integer", key)
	}
	return v, nil
}

func readBoolEnv(key string, fallback bool) bool {
	raw := strings.ToLower(strings.TrimSpace(os.Getenv(key)))
	if raw == "" {
		return fallback
	}
	switch raw {
	case "1", "true", "yes", "y", "on":
		return true
	case "0", "false", "no", "n", "off":
		return false
	default:
		return fallback
	}
}

func parseLogLevel(v string) slog.Level {
	switch strings.ToLower(strings.TrimSpace(v)) {
	case "debug":
		return slog.LevelDebug
	case "warn", "warning":
		return slog.LevelWarn
	case "error":
		return slog.LevelError
	default:
		return slog.LevelInfo
	}
}

func parseCSVEnv(key string, fallback []string) []string {
	raw := strings.TrimSpace(os.Getenv(key))
	if raw == "" {
		return fallback
	}

	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		p = strings.TrimSpace(p)
		if p == "" {
			continue
		}
		out = append(out, p)
	}
	if len(out) == 0 {
		return fallback
	}
	return out
}

func hasSecureDatabaseSSLMode(databaseURL string) bool {
	parsed, err := url.Parse(databaseURL)
	if err != nil {
		return false
	}
	switch strings.ToLower(strings.TrimSpace(parsed.Query().Get("sslmode"))) {
	case "require", "verify-ca", "verify-full":
		return true
	default:
		return false
	}
}

func validateProductionCORSOrigin(origin string) error {
	origin = strings.TrimSpace(origin)
	if origin == "" || origin == "*" {
		return errors.New("CORS_ALLOW_ORIGINS must be an explicit allowlist in production")
	}

	parsed, err := url.Parse(origin)
	if err != nil || parsed.Scheme != "https" || parsed.Host == "" {
		return errors.New("CORS_ALLOW_ORIGINS must contain only HTTPS origins in production")
	}
	if parsed.Path != "" || parsed.RawQuery != "" || parsed.Fragment != "" || parsed.User != nil {
		return errors.New("CORS_ALLOW_ORIGINS entries must be origins only in production")
	}

	host := strings.ToLower(parsed.Hostname())
	if host == "localhost" ||
		host == "0.0.0.0" ||
		strings.HasPrefix(host, "127.") ||
		strings.HasPrefix(host, "10.") ||
		strings.HasPrefix(host, "192.168.") ||
		isPrivate172Host(host) {
		return errors.New("CORS_ALLOW_ORIGINS must not contain local or private hosts in production")
	}

	return nil
}

func isPrivate172Host(host string) bool {
	if !strings.HasPrefix(host, "172.") {
		return false
	}
	parts := strings.Split(host, ".")
	if len(parts) < 2 {
		return false
	}
	second, err := strconv.Atoi(parts[1])
	if err != nil {
		return false
	}
	return second >= 16 && second <= 31
}
