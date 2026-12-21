package main

import (
	"context"
	"errors"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/collabspace/backend/internal/api"
	"github.com/collabspace/backend/internal/document"
	"github.com/collabspace/backend/internal/platform"
	"github.com/collabspace/backend/internal/sync"
	"github.com/collabspace/backend/migrations"
)

func main() {
	cfg := platform.LoadConfig()
	logger := platform.NewLogger(cfg.Env)

	if cfg.DatabaseURL == "" {
		logger.Error("DATABASE_URL is required")
		os.Exit(1)
	}
	db, err := platform.OpenDB(cfg.DatabaseURL)
	if err != nil {
		logger.Error("database", "err", err)
		os.Exit(1)
	}
	defer db.Close()

	startCtx, startCancel := context.WithTimeout(context.Background(), time.Minute)
	err = platform.Migrate(startCtx, db, migrations.Files)
	startCancel()
	if err != nil {
		logger.Error("migrate", "err", err)
		os.Exit(1)
	}

	origins := api.Origins(cfg.FrontendURL)
	gateway := sync.NewGateway(document.NewStore(db), api.OriginHosts(origins), logger)

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           api.New(db, gateway, cfg, logger).Handler(),
		ReadHeaderTimeout: 5 * time.Second,
		IdleTimeout:       2 * time.Minute,
	}

	go func() {
		logger.Info("server starting", "port", cfg.Port)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			logger.Error("server error", "err", err)
			os.Exit(1)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGTERM, syscall.SIGINT)
	<-stop

	logger.Info("shutting down gracefully")
	gateway.Disconnect(func(sync.Peer) bool { return true })
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(ctx); err != nil {
		logger.Error("graceful shutdown failed", "err", err)
	}
}
