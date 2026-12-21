package api

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/collabspace/backend/internal/auth"
	csync "github.com/collabspace/backend/internal/sync"
	"github.com/collabspace/backend/internal/workspace"
)

type channelDTO struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type messageDTO struct {
	Type      string    `json:"type"`
	ID        int64     `json:"id"`
	ChannelID string    `json:"channelId"`
	UserID    string    `json:"userId"`
	Author    string    `json:"author"`
	Body      string    `json:"body"`
	CreatedAt time.Time `json:"createdAt"`
}

func (a *API) listChannels(w http.ResponseWriter, r *http.Request, u auth.User) error {
	wsID, err := pathID(r, "ws")
	if err != nil {
		return err
	}
	if _, err := a.require(r.Context(), u, wsID, workspace.RoleViewer); err != nil {
		return err
	}
	list, err := queryList(r.Context(), a.db,
		func(rows *sql.Rows, c *channelDTO) error { return rows.Scan(&c.ID, &c.Name) },
		`SELECT id, name FROM channels WHERE workspace_id = $1 ORDER BY created_at`, wsID)
	if err != nil {
		return err
	}
	return writeJSON(w, http.StatusOK, list)
}

func (a *API) createChannel(w http.ResponseWriter, r *http.Request, u auth.User) error {
	wsID, err := pathID(r, "ws")
	if err != nil {
		return err
	}
	if _, err := a.require(r.Context(), u, wsID, workspace.RoleEditor); err != nil {
		return err
	}
	var in channelDTO
	if err := readJSON(w, r, &in); err != nil {
		return err
	}
	name, ok := clean(strings.ToLower(in.Name), 40)
	if !ok {
		return fail(http.StatusBadRequest, "channel name must be 1 to 40 characters")
	}
	c := channelDTO{Name: name}
	err = a.db.QueryRowContext(r.Context(),
		`INSERT INTO channels (workspace_id, name) VALUES ($1, $2)
		 ON CONFLICT (workspace_id, name) DO NOTHING RETURNING id`, wsID, name).Scan(&c.ID)
	if errors.Is(err, sql.ErrNoRows) {
		return fail(http.StatusConflict, "that channel already exists")
	}
	if err != nil {
		return err
	}
	return writeJSON(w, http.StatusCreated, c)
}

// listMessages returns up to 50 messages older than ?before, oldest first.
func (a *API) listMessages(w http.ResponseWriter, r *http.Request, u auth.User) error {
	channelID, err := pathID(r, "channel")
	if err != nil {
		return err
	}
	var wsID string
	err = a.db.QueryRowContext(r.Context(), `SELECT workspace_id FROM channels WHERE id = $1`, channelID).Scan(&wsID)
	if errors.Is(err, sql.ErrNoRows) {
		return errNotFound
	}
	if err != nil {
		return err
	}
	if _, err := a.require(r.Context(), u, wsID, workspace.RoleViewer); err != nil {
		return err
	}
	before, err := strconv.ParseInt(r.URL.Query().Get("before"), 10, 64)
	if err != nil || before <= 0 {
		before = 1<<63 - 1
	}
	list, err := queryList(r.Context(), a.db,
		func(rows *sql.Rows, m *messageDTO) error {
			m.Type = "message"
			return rows.Scan(&m.ID, &m.ChannelID, &m.UserID, &m.Author, &m.Body, &m.CreatedAt)
		},
		`SELECT * FROM (
		   SELECT m.id, m.channel_id, m.user_id, u.name, m.body, m.created_at FROM messages m
		   JOIN users u ON u.id = m.user_id WHERE m.channel_id = $1 AND m.id < $2
		   ORDER BY m.id DESC LIMIT 50
		 ) recent ORDER BY id`, channelID, before)
	if err != nil {
		return err
	}
	return writeJSON(w, http.StatusOK, list)
}

// socketUser authenticates a WebSocket. Browsers cannot set headers on one, so
// the token travels as a subprotocol, which keeps it out of URLs and logs.
func (a *API) socketUser(r *http.Request) (auth.User, string, error) {
	for _, p := range strings.Split(r.Header.Get("Sec-WebSocket-Protocol"), ",") {
		if token, ok := strings.CutPrefix(strings.TrimSpace(p), "token."); ok {
			u, err := a.auth.Verify(r.Context(), token)
			if errors.Is(err, auth.ErrInvalidToken) {
				err = fail(http.StatusUnauthorized, "please sign in")
			}
			return u, string(auth.TokenHash(token)), err
		}
	}
	return auth.User{}, "", fail(http.StatusUnauthorized, "please sign in")
}

func (a *API) docSocket(w http.ResponseWriter, r *http.Request) error {
	u, session, err := a.socketUser(r)
	if err != nil {
		return err
	}
	f, err := a.file(r, u, workspace.RoleViewer)
	if err != nil {
		return err
	}
	a.gateway.ServeDoc(w, r, f.ID, csync.Peer{
		UserID: u.ID, WorkspaceID: f.WorkspaceID, Session: session,
		Role: string(f.Role), CanWrite: f.Role.AtLeast(workspace.RoleEditor),
	})
	return nil
}

func (a *API) chatSocket(w http.ResponseWriter, r *http.Request) error {
	u, session, err := a.socketUser(r)
	if err != nil {
		return err
	}
	wsID, err := pathID(r, "ws")
	if err != nil {
		return err
	}
	role, err := a.require(r.Context(), u, wsID, workspace.RoleViewer)
	if err != nil {
		return err
	}
	peer := csync.Peer{
		UserID: u.ID, WorkspaceID: wsID, Session: session,
		Role: string(role), CanWrite: role.AtLeast(workspace.RoleEditor),
	}
	a.gateway.ServeChat(w, r, peer, func(ctx context.Context, data []byte) (any, error) {
		var in struct {
			ChannelID string `json:"channelId"`
			Body      string `json:"body"`
		}
		if err := json.Unmarshal(data, &in); err != nil {
			return nil, err
		}
		body, ok := clean(in.Body, 4000)
		if !ok || !uuidRe.MatchString(in.ChannelID) {
			return nil, errors.New("invalid message")
		}
		m := messageDTO{Type: "message", ChannelID: in.ChannelID, UserID: u.ID, Author: u.Name, Body: body}
		// The join rejects channels that belong to another workspace.
		err := a.db.QueryRowContext(ctx,
			`INSERT INTO messages (channel_id, user_id, body)
			 SELECT id, $2, $3 FROM channels WHERE id = $1 AND workspace_id = $4
			 RETURNING id, created_at`, in.ChannelID, u.ID, body, wsID).Scan(&m.ID, &m.CreatedAt)
		return m, err
	})
	return nil
}
