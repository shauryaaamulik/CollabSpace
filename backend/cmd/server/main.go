package main

import (
	"context"
	"errors"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/collabspace/backend/internal/auth"
	"github.com/collabspace/backend/internal/document"
	"github.com/collabspace/backend/internal/platform"
	"github.com/collabspace/backend/internal/sync"
	"github.com/collabspace/backend/internal/workspace"
)

func main() {
	cfg := platform.LoadConfig()
	logger := platform.NewLogger(cfg.Env)

	hub := sync.NewMemoryHub()
	gateway := sync.NewGateway(hub, logger)

	_ = auth.NewService(logger)
	_ = workspace.NewService(logger)
	_ = document.NewService(logger)

	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", platform.HealthHandler())
	mux.HandleFunc("GET /readyz", platform.ReadyHandler(func(ctx context.Context) error {
		return nil
	}))
	mux.Handle("GET /ws/docs/{id}", gateway)

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           mux,
		ReadHeaderTimeout: 5 * time.Second,
	}

	go func() {
		logger.Info("server starting", "port", cfg.Port, "sync_hub", cfg.SyncHub)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			logger.Error("server error", "err", err)
			os.Exit(1)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGTERM, syscall.SIGINT)
	<-stop

	logger.Info("shutting down gracefully")
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(ctx); err != nil {
		logger.Error("graceful shutdown failed", "err", err)
	}
}
