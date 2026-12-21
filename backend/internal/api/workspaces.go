package api

import (
	"database/sql"
	"errors"
	"net/http"
	"strings"

	"github.com/collabspace/backend/internal/auth"
	csync "github.com/collabspace/backend/internal/sync"
	"github.com/collabspace/backend/internal/workspace"
)

type workspaceDTO struct {
	ID   string         `json:"id"`
	Name string         `json:"name"`
	Role workspace.Role `json:"role"`
}

type memberDTO struct {
	ID    string         `json:"id"`
	Name  string         `json:"name"`
	Email string         `json:"email"`
	Role  workspace.Role `json:"role"`
}

func (a *API) listWorkspaces(w http.ResponseWriter, r *http.Request, u auth.User) error {
	list, err := queryList(r.Context(), a.db,
		func(rows *sql.Rows, d *workspaceDTO) error { return rows.Scan(&d.ID, &d.Name, &d.Role) },
		`SELECT w.id, w.name, m.role FROM workspaces w JOIN memberships m ON m.workspace_id = w.id
		 WHERE m.user_id = $1 ORDER BY w.created_at`, u.ID)
	if err != nil {
		return err
	}
	return writeJSON(w, http.StatusOK, list)
}

func (a *API) createWorkspace(w http.ResponseWriter, r *http.Request, u auth.User) error {
	var in struct {
		Name string `json:"name"`
	}
	if err := readJSON(w, r, &in); err != nil {
		return err
	}
	name, ok := clean(in.Name, 80)
	if !ok {
		return fail(http.StatusBadRequest, "name must be 1 to 80 characters")
	}
	tx, err := a.db.BeginTx(r.Context(), nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	id, err := insertWorkspace(r.Context(), tx, u.ID, name)
	if err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	return writeJSON(w, http.StatusCreated, workspaceDTO{id, name, workspace.RoleOwner})
}

func (a *API) listMembers(w http.ResponseWriter, r *http.Request, u auth.User) error {
	wsID, err := pathID(r, "ws")
	if err != nil {
		return err
	}
	if _, err := a.require(r.Context(), u, wsID, workspace.RoleViewer); err != nil {
		return err
	}
	list, err := queryList(r.Context(), a.db,
		func(rows *sql.Rows, d *memberDTO) error { return rows.Scan(&d.ID, &d.Name, &d.Email, &d.Role) },
		`SELECT u.id, u.name, u.email, m.role FROM memberships m JOIN users u ON u.id = m.user_id
		 WHERE m.workspace_id = $1 ORDER BY u.name`, wsID)
	if err != nil {
		return err
	}
	return writeJSON(w, http.StatusOK, list)
}

// addMember adds an existing account, or changes its role.
func (a *API) addMember(w http.ResponseWriter, r *http.Request, u auth.User) error {
	wsID, err := pathID(r, "ws")
	if err != nil {
		return err
	}
	if _, err := a.require(r.Context(), u, wsID, workspace.RoleOwner); err != nil {
		return err
	}
	var in struct {
		Email string         `json:"email"`
		Role  workspace.Role `json:"role"`
	}
	if err := readJSON(w, r, &in); err != nil {
		return err
	}
	if in.Role != workspace.RoleEditor && in.Role != workspace.RoleViewer {
		return fail(http.StatusBadRequest, "role must be editor or viewer")
	}
	var userID string
	err = a.db.QueryRowContext(r.Context(), `SELECT id FROM users WHERE email = $1`,
		strings.ToLower(strings.TrimSpace(in.Email))).Scan(&userID)
	if errors.Is(err, sql.ErrNoRows) {
		return fail(http.StatusNotFound, "no account with that email yet; ask them to sign up first")
	}
	if err != nil {
		return err
	}
	res, err := a.db.ExecContext(r.Context(),
		`INSERT INTO memberships (user_id, workspace_id, role) VALUES ($1, $2, $3)
		 ON CONFLICT (workspace_id, user_id) DO UPDATE SET role = EXCLUDED.role
		 WHERE memberships.role <> 'owner'`, userID, wsID, in.Role)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return fail(http.StatusBadRequest, "the owner's role cannot be changed")
	}
	// Reconnecting picks up the new role.
	a.gateway.Disconnect(func(p csync.Peer) bool { return p.UserID == userID && p.WorkspaceID == wsID })
	w.WriteHeader(http.StatusNoContent)
	return nil
}

// removeMember lets an owner remove someone, or a member leave.
func (a *API) removeMember(w http.ResponseWriter, r *http.Request, u auth.User) error {
	wsID, err := pathID(r, "ws")
	if err != nil {
		return err
	}
	target, err := pathID(r, "user")
	if err != nil {
		return err
	}
	need := workspace.RoleOwner
	if target == u.ID {
		need = workspace.RoleViewer
	}
	if _, err := a.require(r.Context(), u, wsID, need); err != nil {
		return err
	}
	res, err := a.db.ExecContext(r.Context(),
		`DELETE FROM memberships WHERE workspace_id = $1 AND user_id = $2 AND role <> 'owner'`, wsID, target)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return fail(http.StatusBadRequest, "the owner cannot be removed")
	}
	a.gateway.Disconnect(func(p csync.Peer) bool { return p.UserID == target && p.WorkspaceID == wsID })
	w.WriteHeader(http.StatusNoContent)
	return nil
}
