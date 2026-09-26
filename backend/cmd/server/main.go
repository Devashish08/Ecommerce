package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"ecommerce/backend/internal/api"
	"ecommerce/backend/internal/auth"
	"ecommerce/backend/internal/config"
	"ecommerce/backend/internal/database"
	"ecommerce/backend/internal/httpapi"
	"ecommerce/backend/migrations"

	"github.com/gin-gonic/gin"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		slog.Error("failed to load config", "error", err)
		os.Exit(1)
	}

	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{
		Level: cfg.LogLevel,
	}))
	slog.SetDefault(logger)

	httpapi.ExposeErrorDetails = cfg.Env != "production"

	if cfg.Env == "production" {
		gin.SetMode(gin.ReleaseMode)
	}

	db, err := database.Open(cfg.DatabaseURL, database.PoolConfig{
		MaxOpenConns:    cfg.DatabaseMaxOpenConns,
		MaxIdleConns:    cfg.DatabaseMaxIdleConns,
		ConnMaxLifetime: time.Duration(cfg.DatabaseConnMaxLifetimeMinute) * time.Minute,
	})
	if err != nil {
		slog.Error("failed to connect to database", "error", err)
		os.Exit(1)
	}
	defer func() {
		_ = db.Close()
	}()

	migrationCtx, cancelMigrations := context.WithTimeout(context.Background(), 2*time.Minute)
	if err := migrations.Run(migrationCtx, db); err != nil {
		cancelMigrations()
		slog.Error("failed to migrate database", "error", err)
		os.Exit(1)
	}
	cancelMigrations()

	var verifier auth.IDTokenVerifier
	if cfg.DevAuthEnabled {
		verifier = auth.NewDevVerifier()
		slog.Warn("development auth verifier enabled; do not use in production")
	} else if cfg.FirebaseProjectID != "" {
		v, err := auth.NewFirebaseVerifier(context.Background(), cfg.FirebaseProjectID)
		if err != nil {
			if cfg.Env == "production" {
				slog.Error("firebase verifier is required in production", "error", err)
				os.Exit(1)
			}
			slog.Warn("firebase verifier not configured; auth endpoints will fail until fixed", "error", err)
		} else {
			verifier = v
		}
	} else {
		slog.Warn("FIREBASE_PROJECT_ID not set; auth endpoints will fail until fixed")
	}
	authService := auth.NewService(db, verifier)

	router, err := api.NewRouter(api.RouterDeps{
		Config:      cfg,
		DB:          db,
		AuthService: authService,
	})
	if err != nil {
		slog.Error("failed to initialize router", "error", err)
		os.Exit(1)
	}

	server := &http.Server{
		Addr:              cfg.Addr(),
		Handler:           router,
		ReadHeaderTimeout: time.Duration(cfg.ServerReadHeaderTimeoutSeconds) * time.Second,
		ReadTimeout:       time.Duration(cfg.ServerReadTimeoutSeconds) * time.Second,
		WriteTimeout:      time.Duration(cfg.ServerWriteTimeoutSeconds) * time.Second,
		IdleTimeout:       time.Duration(cfg.ServerIdleTimeoutSeconds) * time.Second,
	}

	go func() {
		slog.Info("server started", "addr", server.Addr)
		if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			slog.Error("server failed", "error", err)
			os.Exit(1)
		}
	}()

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	<-ctx.Done()
	stop()

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	slog.Info("shutting down server")
	if err := server.Shutdown(shutdownCtx); err != nil {
		slog.Error("server shutdown failed", "error", err)
		os.Exit(1)
	}
}
