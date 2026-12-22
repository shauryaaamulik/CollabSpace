package platform

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"os"
	"strconv"
)

// Config holds runtime configuration loaded from environment variables.
type Config struct {
	Env         string
	Port        string
	DatabaseURL string
	// FrontendURL lists the browser origins (comma separated) allowed to call the API.
	FrontendURL string
	// StaticDir, when set, is served at / so one container can run the whole app.
	StaticDir string
	// TrustProxy reads the client address from X-Forwarded-For.
	TrustProxy bool
	// AuthRateLimit is how many sign-up or sign-in attempts one address may make per minute.
	AuthRateLimit int
}

// LoadConfig reads configuration from environment variables with local defaults.
func LoadConfig() Config {
	return Config{
		Env:           getEnv("APP_ENV", "development"),
		Port:          getEnv("PORT", "8080"),
		DatabaseURL:   getEnv("DATABASE_URL", ""),
		FrontendURL:   getEnv("FRONTEND_URL", "http://localhost:3000"),
		StaticDir:     getEnv("STATIC_DIR", ""),
		TrustProxy:    getEnv("TRUST_PROXY", "") == "true",
		AuthRateLimit: envInt("AUTH_RATE_LIMIT", 10),
	}
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

// NewLogger returns a structured JSON logger.
func NewLogger(env string) *slog.Logger {
	level := slog.LevelInfo
	if env == "development" {
		level = slog.LevelDebug
	}
	return slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: level}))
}

// HealthHandler serves the /healthz liveness probe.
func HealthHandler() http.HandlerFunc {
	return func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_ = json.NewEncoder(w).Encode(map[string]string{"status": "ok"})
	}
}

// ReadyHandler serves the /readyz readiness probe.
func ReadyHandler(check func(context.Context) error) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if check != nil {
			if err := check(r.Context()); err != nil {
				w.WriteHeader(http.StatusServiceUnavailable)
				_ = json.NewEncoder(w).Encode(map[string]string{"status": "unavailable", "error": err.Error()})
				return
			}
		}
		w.WriteHeader(http.StatusOK)
		_ = json.NewEncoder(w).Encode(map[string]string{"status": "ready"})
	}
}

func envInt(key string, fallback int) int {
	if n, err := strconv.Atoi(os.Getenv(key)); err == nil && n > 0 {
		return n
	}
	return fallback
}
