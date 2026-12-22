// Package api exposes the REST and WebSocket endpoints.
package api

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"log/slog"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	"github.com/collabspace/backend/internal/auth"
	"github.com/collabspace/backend/internal/platform"
	csync "github.com/collabspace/backend/internal/sync"
	"github.com/collabspace/backend/internal/workspace"
)

// API holds the dependencies shared by handlers.
type API struct {
	db         *sql.DB
	auth       *auth.Service
	workspaces *workspace.Service
	gateway    *csync.Gateway
	logger     *slog.Logger
	cfg        platform.Config
	limiter    *limiter
	hashing    chan struct{} // bounds concurrent password hashing
}

// New constructs the API.
func New(db *sql.DB, gateway *csync.Gateway, cfg platform.Config, logger *slog.Logger) *API {
	return &API{
		db: db, auth: auth.NewService(db), workspaces: workspace.NewService(db),
		gateway: gateway, cfg: cfg, logger: logger,
		limiter: newLimiter(cfg.AuthRateLimit, time.Minute), hashing: make(chan struct{}, 4),
	}
}

// Origins splits FRONTEND_URL into allowed browser origins.
func Origins(frontendURL string) []string {
	var out []string
	for _, o := range strings.Split(frontendURL, ",") {
		if o = strings.TrimRight(strings.TrimSpace(o), "/"); o != "" {
			out = append(out, o)
		}
	}
	return out
}

// OriginHosts converts origins to the host patterns WebSocket checks expect.
func OriginHosts(origins []string) []string {
	var out []string
	for _, o := range origins {
		if u, err := url.Parse(o); err == nil && u.Host != "" {
			out = append(out, u.Host)
		}
	}
	return out
}

type userHandler func(w http.ResponseWriter, r *http.Request, u auth.User) error

type httpError struct {
	status int
	msg    string
}

func (e httpError) Error() string { return e.msg }

func fail(status int, msg string) error { return httpError{status, msg} }

var (
	errNotFound  = fail(http.StatusNotFound, "not found")
	errForbidden = fail(http.StatusForbidden, "you do not have permission to do that")
	uuidRe       = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)
)

func pathID(r *http.Request, name string) (string, error) {
	v := r.PathValue(name)
	if !uuidRe.MatchString(v) {
		return "", errNotFound
	}
	return v, nil
}

func writeJSON(w http.ResponseWriter, status int, v any) error {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	return json.NewEncoder(w).Encode(v)
}

func readJSON(w http.ResponseWriter, r *http.Request, v any) error {
	r.Body = http.MaxBytesReader(w, r.Body, 6<<20)
	if err := json.NewDecoder(r.Body).Decode(v); err != nil {
		return fail(http.StatusBadRequest, "invalid request body")
	}
	return nil
}

func (a *API) writeError(w http.ResponseWriter, r *http.Request, err error) {
	var he httpError
	if errors.As(err, &he) {
		_ = writeJSON(w, he.status, map[string]string{"error": he.msg})
		return
	}
	a.logger.Error("request failed", "method", r.Method, "path", r.URL.Path, "err", err)
	_ = writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "something went wrong"})
}

func bearer(r *http.Request) string {
	t, _ := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	return t
}

func (a *API) authed(h userHandler) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		u, err := a.auth.Verify(r.Context(), bearer(r))
		if errors.Is(err, auth.ErrInvalidToken) {
			err = fail(http.StatusUnauthorized, "please sign in")
		}
		if err == nil {
			err = h(w, r, u)
		}
		if err != nil {
			a.writeError(w, r, err)
		}
	}
}

func (a *API) public(h func(http.ResponseWriter, *http.Request) error) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if err := h(w, r); err != nil {
			a.writeError(w, r, err)
		}
	}
}

func (a *API) require(ctx context.Context, u auth.User, wsID string, need workspace.Role) (workspace.Role, error) {
	role, err := a.workspaces.RoleOf(ctx, u.ID, wsID)
	if err != nil {
		return "", err
	}
	if role == "" {
		return "", errNotFound // do not reveal that the workspace exists
	}
	if !role.AtLeast(need) {
		return "", errForbidden
	}
	return role, nil
}

func (a *API) clientIP(r *http.Request) string {
	if a.cfg.TrustProxy {
		// The last entry is the one appended by the ingress itself.
		parts := strings.Split(r.Header.Get("X-Forwarded-For"), ",")
		if ip := strings.TrimSpace(parts[len(parts)-1]); ip != "" {
			return ip
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

// Handler builds the router, with CORS, security headers and static files.
func (a *API) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", platform.HealthHandler())
	mux.HandleFunc("GET /readyz", platform.ReadyHandler(a.db.PingContext))

	mux.HandleFunc("POST /api/auth/register", a.public(a.register))
	mux.HandleFunc("POST /api/auth/login", a.public(a.login))
	mux.HandleFunc("POST /api/auth/logout", a.authed(a.logout))
	mux.HandleFunc("GET /api/me", a.authed(a.me))
	mux.HandleFunc("PATCH /api/me", a.authed(a.updateMe))

	mux.HandleFunc("GET /api/workspaces", a.authed(a.listWorkspaces))
	mux.HandleFunc("POST /api/workspaces", a.authed(a.createWorkspace))
	mux.HandleFunc("GET /api/workspaces/{ws}/members", a.authed(a.listMembers))
	mux.HandleFunc("POST /api/workspaces/{ws}/members", a.authed(a.addMember))
	mux.HandleFunc("DELETE /api/workspaces/{ws}/members/{user}", a.authed(a.removeMember))
	mux.HandleFunc("GET /api/workspaces/{ws}/files", a.authed(a.listFiles))
	mux.HandleFunc("POST /api/workspaces/{ws}/files", a.authed(a.createFile))
	mux.HandleFunc("GET /api/workspaces/{ws}/channels", a.authed(a.listChannels))
	mux.HandleFunc("POST /api/workspaces/{ws}/channels", a.authed(a.createChannel))

	mux.HandleFunc("GET /api/files/{id}", a.authed(a.getFile))
	mux.HandleFunc("PATCH /api/files/{id}", a.authed(a.renameFile))
	mux.HandleFunc("DELETE /api/files/{id}", a.authed(a.deleteFile))
	mux.HandleFunc("GET /api/files/{id}/comments", a.authed(a.listComments))
	mux.HandleFunc("POST /api/files/{id}/comments", a.authed(a.addComment))
	mux.HandleFunc("PATCH /api/files/{id}/comments/{comment}", a.authed(a.resolveComment))
	mux.HandleFunc("GET /api/files/{id}/versions", a.authed(a.listVersions))
	mux.HandleFunc("POST /api/files/{id}/versions", a.authed(a.saveVersion))
	mux.HandleFunc("GET /api/files/{id}/versions/{version}", a.authed(a.getVersion))
	mux.HandleFunc("GET /api/channels/{channel}/messages", a.authed(a.listMessages))

	mux.HandleFunc("GET /ws/docs/{id}", a.public(a.docSocket))
	mux.HandleFunc("GET /ws/chat/{ws}", a.public(a.chatSocket))

	if a.cfg.StaticDir != "" {
		// Lets the browser find the API on the same origin.
		mux.HandleFunc("GET /config.js", func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "text/javascript")
			w.Header().Set("Cache-Control", "no-cache")
			_, _ = w.Write([]byte(`window.__CONFIG__={apiUrl:location.origin};`))
		})
		mux.Handle("GET /", staticHandler(a.cfg.StaticDir))
	}
	return a.middleware(mux)
}

func (a *API) middleware(next http.Handler) http.Handler {
	allowed := map[string]bool{}
	for _, o := range Origins(a.cfg.FrontendURL) {
		allowed[o] = true
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Referrer-Policy", "same-origin")
		if origin := r.Header.Get("Origin"); allowed[origin] {
			h.Set("Access-Control-Allow-Origin", origin)
			h.Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
			h.Set("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE")
			h.Set("Access-Control-Max-Age", "600")
			h.Add("Vary", "Origin")
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}
