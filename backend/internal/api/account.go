package api

import (
	"database/sql"
	"errors"
	"net/http"
	"net/mail"
	"strings"
	"unicode/utf8"

	"github.com/collabspace/backend/internal/auth"
	csync "github.com/collabspace/backend/internal/sync"
)

type credentials struct {
	Email    string `json:"email"`
	Name     string `json:"name"`
	Password string `json:"password"`
}

func clean(s string, maxLen int) (string, bool) {
	s = strings.TrimSpace(s)
	n := utf8.RuneCountInString(s)
	return s, n > 0 && n <= maxLen
}

func normalEmail(s string) string { return strings.ToLower(strings.TrimSpace(s)) }

func validPassword(p string) error {
	if len(p) < 8 || len(p) > 200 {
		return fail(http.StatusBadRequest, "password must be 8 to 200 characters")
	}
	return nil
}

func (a *API) throttle(key string) error {
	if !a.limiter.allow(key) {
		return fail(http.StatusTooManyRequests, "too many attempts, try again in a minute")
	}
	return nil
}

func (a *API) hash(password string) (string, error) {
	a.hashing <- struct{}{}
	defer func() { <-a.hashing }()
	return auth.HashPassword(password)
}

func (a *API) check(encoded, password string) bool {
	a.hashing <- struct{}{}
	defer func() { <-a.hashing }()
	return auth.CheckPassword(encoded, password)
}

func (a *API) register(w http.ResponseWriter, r *http.Request) error {
	if err := a.throttle("register:" + a.clientIP(r)); err != nil {
		return err
	}
	var in credentials
	if err := readJSON(w, r, &in); err != nil {
		return err
	}
	email := normalEmail(in.Email)
	if addr, err := mail.ParseAddress(email); err != nil || addr.Address != email || len(email) > 254 {
		return fail(http.StatusBadRequest, "enter a valid email address")
	}
	name, ok := clean(in.Name, 60)
	if !ok {
		return fail(http.StatusBadRequest, "name must be 1 to 60 characters")
	}
	if err := validPassword(in.Password); err != nil {
		return err
	}
	hash, err := a.hash(in.Password)
	if err != nil {
		return err
	}

	ctx := r.Context()
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	u := auth.User{Email: email, Name: name}
	err = tx.QueryRowContext(ctx,
		`INSERT INTO users (email, name, password_hash) VALUES ($1, $2, $3)
		 ON CONFLICT (email) DO NOTHING RETURNING id`, email, name, hash).Scan(&u.ID)
	if errors.Is(err, sql.ErrNoRows) {
		return fail(http.StatusConflict, "an account with this email already exists")
	}
	if err != nil {
		return err
	}
	if _, err := insertWorkspace(ctx, tx, u.ID, name+"'s workspace"); err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	return a.startSession(w, r, u)
}

func (a *API) startSession(w http.ResponseWriter, r *http.Request, u auth.User) error {
	token, err := a.auth.Issue(r.Context(), u.ID)
	if err != nil {
		return err
	}
	return writeJSON(w, http.StatusOK, map[string]any{"token": token, "user": u})
}

func (a *API) login(w http.ResponseWriter, r *http.Request) error {
	var in credentials
	if err := readJSON(w, r, &in); err != nil {
		return err
	}
	email := normalEmail(in.Email)
	if err := a.throttle("login:" + a.clientIP(r) + ":" + email); err != nil {
		return err
	}
	var u auth.User
	var hash string
	err := a.db.QueryRowContext(r.Context(),
		`SELECT id, email, name, password_hash FROM users WHERE email = $1`, email).
		Scan(&u.ID, &u.Email, &u.Name, &hash)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	if hash == "" {
		// Spend the same time as a real check so emails cannot be probed by timing.
		_, _ = a.hash(in.Password)
	}
	if hash == "" || !a.check(hash, in.Password) {
		return fail(http.StatusUnauthorized, "wrong email or password")
	}
	return a.startSession(w, r, u)
}

func (a *API) logout(w http.ResponseWriter, r *http.Request, _ auth.User) error {
	hash := auth.TokenHash(bearer(r))
	if _, err := a.db.ExecContext(r.Context(), `DELETE FROM sessions WHERE token_hash = $1`, hash); err != nil {
		return err
	}
	a.gateway.Disconnect(func(p csync.Peer) bool { return p.Session == string(hash) })
	w.WriteHeader(http.StatusNoContent)
	return nil
}

func (a *API) me(w http.ResponseWriter, _ *http.Request, u auth.User) error {
	return writeJSON(w, http.StatusOK, u)
}

// updateMe changes the display name and, optionally, the password. A password
// change signs out every other session.
func (a *API) updateMe(w http.ResponseWriter, r *http.Request, u auth.User) error {
	var in struct {
		Name            string `json:"name"`
		CurrentPassword string `json:"currentPassword"`
		NewPassword     string `json:"newPassword"`
	}
	if err := readJSON(w, r, &in); err != nil {
		return err
	}
	name, ok := clean(in.Name, 60)
	if !ok {
		return fail(http.StatusBadRequest, "name must be 1 to 60 characters")
	}
	ctx := r.Context()
	if in.NewPassword != "" {
		if err := a.throttle("password:" + u.ID); err != nil {
			return err
		}
		if err := validPassword(in.NewPassword); err != nil {
			return err
		}
		var old string
		if err := a.db.QueryRowContext(ctx, `SELECT password_hash FROM users WHERE id = $1`, u.ID).Scan(&old); err != nil {
			return err
		}
		if !a.check(old, in.CurrentPassword) {
			return fail(http.StatusBadRequest, "current password is wrong")
		}
		hash, err := a.hash(in.NewPassword)
		if err != nil {
			return err
		}
		keep := auth.TokenHash(bearer(r))
		if _, err := a.db.ExecContext(ctx, `UPDATE users SET password_hash = $1 WHERE id = $2`, hash, u.ID); err != nil {
			return err
		}
		if _, err := a.db.ExecContext(ctx, `DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2`, u.ID, keep); err != nil {
			return err
		}
		a.gateway.Disconnect(func(p csync.Peer) bool { return p.UserID == u.ID && p.Session != string(keep) })
	}
	if _, err := a.db.ExecContext(ctx, `UPDATE users SET name = $1 WHERE id = $2`, name, u.ID); err != nil {
		return err
	}
	u.Name = name
	return writeJSON(w, http.StatusOK, u)
}
