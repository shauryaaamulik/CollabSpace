package api

import (
	"database/sql"
	"errors"
	"net/http"
	"time"

	"github.com/collabspace/backend/internal/auth"
	"github.com/collabspace/backend/internal/workspace"
)

type fileDTO struct {
	ID          string         `json:"id"`
	WorkspaceID string         `json:"workspaceId"`
	Title       string         `json:"title"`
	Type        string         `json:"type"`
	UpdatedAt   time.Time      `json:"updatedAt"`
	Role        workspace.Role `json:"role,omitempty"`
}

var fileTypes = map[string]bool{"doc": true, "sheet": true, "board": true, "whiteboard": true}

type commentDTO struct {
	ID        string    `json:"id"`
	Author    string    `json:"author"`
	Body      string    `json:"body"`
	Resolved  bool      `json:"resolved"`
	CreatedAt time.Time `json:"createdAt"`
}

type versionDTO struct {
	ID        string    `json:"id"`
	Label     string    `json:"label"`
	Author    string    `json:"author"`
	CreatedAt time.Time `json:"createdAt"`
}

// file loads the {id} file and checks the caller's role in its workspace.
func (a *API) file(r *http.Request, u auth.User, need workspace.Role) (fileDTO, error) {
	var f fileDTO
	id, err := pathID(r, "id")
	if err != nil {
		return f, err
	}
	return a.fileByID(r, u, id, need)
}

func (a *API) fileByID(r *http.Request, u auth.User, id string, need workspace.Role) (fileDTO, error) {
	var f fileDTO
	err := a.db.QueryRowContext(r.Context(),
		`SELECT id, workspace_id, title, type, updated_at FROM documents WHERE id = $1`, id).
		Scan(&f.ID, &f.WorkspaceID, &f.Title, &f.Type, &f.UpdatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return f, errNotFound
	}
	if err != nil {
		return f, err
	}
	f.Role, err = a.require(r.Context(), u, f.WorkspaceID, need)
	return f, err
}

func (a *API) listFiles(w http.ResponseWriter, r *http.Request, u auth.User) error {
	wsID, err := pathID(r, "ws")
	if err != nil {
		return err
	}
	if _, err := a.require(r.Context(), u, wsID, workspace.RoleViewer); err != nil {
		return err
	}
	list, err := queryList(r.Context(), a.db,
		func(rows *sql.Rows, f *fileDTO) error {
			return rows.Scan(&f.ID, &f.WorkspaceID, &f.Title, &f.Type, &f.UpdatedAt)
		},
		`SELECT id, workspace_id, title, type, updated_at FROM documents
		 WHERE workspace_id = $1 ORDER BY updated_at DESC`, wsID)
	if err != nil {
		return err
	}
	return writeJSON(w, http.StatusOK, list)
}

func (a *API) createFile(w http.ResponseWriter, r *http.Request, u auth.User) error {
	wsID, err := pathID(r, "ws")
	if err != nil {
		return err
	}
	role, err := a.require(r.Context(), u, wsID, workspace.RoleEditor)
	if err != nil {
		return err
	}
	var in struct {
		Title string `json:"title"`
		Type  string `json:"type"`
	}
	if err := readJSON(w, r, &in); err != nil {
		return err
	}
	title, ok := clean(in.Title, 120)
	if !ok || !fileTypes[in.Type] {
		return fail(http.StatusBadRequest, "a title and a type of doc, sheet, board or whiteboard are required")
	}
	f := fileDTO{WorkspaceID: wsID, Title: title, Type: in.Type, Role: role}
	if err := a.db.QueryRowContext(r.Context(),
		`INSERT INTO documents (workspace_id, title, type) VALUES ($1, $2, $3) RETURNING id, updated_at`,
		wsID, title, in.Type).Scan(&f.ID, &f.UpdatedAt); err != nil {
		return err
	}
	return writeJSON(w, http.StatusCreated, f)
}

func (a *API) getFile(w http.ResponseWriter, r *http.Request, u auth.User) error {
	f, err := a.file(r, u, workspace.RoleViewer)
	if err != nil {
		return err
	}
	return writeJSON(w, http.StatusOK, f)
}

func (a *API) renameFile(w http.ResponseWriter, r *http.Request, u auth.User) error {
	f, err := a.file(r, u, workspace.RoleEditor)
	if err != nil {
		return err
	}
	var in struct {
		Title string `json:"title"`
	}
	if err := readJSON(w, r, &in); err != nil {
		return err
	}
	title, ok := clean(in.Title, 120)
	if !ok {
		return fail(http.StatusBadRequest, "title must be 1 to 120 characters")
	}
	if _, err := a.db.ExecContext(r.Context(),
		`UPDATE documents SET title = $1, updated_at = now() WHERE id = $2`, title, f.ID); err != nil {
		return err
	}
	f.Title = title
	return writeJSON(w, http.StatusOK, f)
}

func (a *API) deleteFile(w http.ResponseWriter, r *http.Request, u auth.User) error {
	f, err := a.file(r, u, workspace.RoleEditor)
	if err != nil {
		return err
	}
	if _, err := a.db.ExecContext(r.Context(), `DELETE FROM documents WHERE id = $1`, f.ID); err != nil {
		return err
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

func (a *API) listComments(w http.ResponseWriter, r *http.Request, u auth.User) error {
	f, err := a.file(r, u, workspace.RoleViewer)
	if err != nil {
		return err
	}
	list, err := queryList(r.Context(), a.db,
		func(rows *sql.Rows, c *commentDTO) error {
			return rows.Scan(&c.ID, &c.Author, &c.Body, &c.Resolved, &c.CreatedAt)
		},
		`SELECT c.id, u.name, c.body, c.resolved, c.created_at FROM comments c
		 JOIN users u ON u.id = c.user_id WHERE c.document_id = $1 ORDER BY c.created_at`, f.ID)
	if err != nil {
		return err
	}
	return writeJSON(w, http.StatusOK, list)
}

func (a *API) addComment(w http.ResponseWriter, r *http.Request, u auth.User) error {
	f, err := a.file(r, u, workspace.RoleEditor)
	if err != nil {
		return err
	}
	var in struct {
		Body string `json:"body"`
	}
	if err := readJSON(w, r, &in); err != nil {
		return err
	}
	body, ok := clean(in.Body, 2000)
	if !ok {
		return fail(http.StatusBadRequest, "comment must be 1 to 2000 characters")
	}
	if _, err := a.db.ExecContext(r.Context(),
		`INSERT INTO comments (document_id, user_id, body) VALUES ($1, $2, $3)`, f.ID, u.ID, body); err != nil {
		return err
	}
	w.WriteHeader(http.StatusCreated)
	return nil
}

func (a *API) resolveComment(w http.ResponseWriter, r *http.Request, u auth.User) error {
	f, err := a.file(r, u, workspace.RoleEditor)
	if err != nil {
		return err
	}
	id, err := pathID(r, "comment")
	if err != nil {
		return err
	}
	if _, err := a.db.ExecContext(r.Context(),
		`UPDATE comments SET resolved = NOT resolved WHERE id = $1 AND document_id = $2`, id, f.ID); err != nil {
		return err
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

func (a *API) listVersions(w http.ResponseWriter, r *http.Request, u auth.User) error {
	f, err := a.file(r, u, workspace.RoleViewer)
	if err != nil {
		return err
	}
	list, err := queryList(r.Context(), a.db,
		func(rows *sql.Rows, v *versionDTO) error { return rows.Scan(&v.ID, &v.Label, &v.Author, &v.CreatedAt) },
		`SELECT v.id, v.label, COALESCE(u.name, ''), v.created_at FROM doc_versions v
		 LEFT JOIN users u ON u.id = v.user_id WHERE v.document_id = $1 ORDER BY v.created_at DESC`, f.ID)
	if err != nil {
		return err
	}
	return writeJSON(w, http.StatusOK, list)
}

// saveVersion stores a full state sent by the client. The newest 30 are kept.
func (a *API) saveVersion(w http.ResponseWriter, r *http.Request, u auth.User) error {
	f, err := a.file(r, u, workspace.RoleEditor)
	if err != nil {
		return err
	}
	var in struct {
		Label string `json:"label"`
		State []byte `json:"state"` // base64 in JSON
	}
	if err := readJSON(w, r, &in); err != nil {
		return err
	}
	label, ok := clean(in.Label, 80)
	if !ok || len(in.State) == 0 || len(in.State) > 4<<20 {
		return fail(http.StatusBadRequest, "a label and a state under 4 MB are required")
	}
	if _, err := a.db.ExecContext(r.Context(),
		`INSERT INTO doc_versions (document_id, user_id, label, state) VALUES ($1, $2, $3, $4)`,
		f.ID, u.ID, label, in.State); err != nil {
		return err
	}
	if _, err := a.db.ExecContext(r.Context(),
		`DELETE FROM doc_versions WHERE document_id = $1 AND id NOT IN
		 (SELECT id FROM doc_versions WHERE document_id = $1 ORDER BY created_at DESC LIMIT 30)`, f.ID); err != nil {
		return err
	}
	w.WriteHeader(http.StatusCreated)
	return nil
}

func (a *API) getVersion(w http.ResponseWriter, r *http.Request, u auth.User) error {
	f, err := a.file(r, u, workspace.RoleViewer)
	if err != nil {
		return err
	}
	id, err := pathID(r, "version")
	if err != nil {
		return err
	}
	var state []byte
	err = a.db.QueryRowContext(r.Context(),
		`SELECT state FROM doc_versions WHERE id = $1 AND document_id = $2`, id, f.ID).Scan(&state)
	if errors.Is(err, sql.ErrNoRows) {
		return errNotFound
	}
	if err != nil {
		return err
	}
	return writeJSON(w, http.StatusOK, map[string]any{"state": state})
}
