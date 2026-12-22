// Package sync serves the real-time WebSocket channels. State is held in
// memory, so exactly one backend instance must be running.
package sync

import (
	"context"
	"encoding/binary"
	"encoding/json"
	"log/slog"
	"net/http"
	"sync"

	"github.com/coder/websocket"
)

// Binary frame types. The first byte of every binary message is one of these.
const (
	msgUpdate    byte = 0 // Yjs update
	msgAwareness byte = 1 // presence, relayed but never stored
	msgSnapshot  byte = 2 // client's merged state: 8-byte sequence + Yjs update
)

const (
	maxMessage   = 4 << 20
	maxAwareness = 64 << 10 // room for a stroke that is still being drawn
	compactAfter = 200
)

// Store persists the per-document update log.
type Store interface {
	Load(ctx context.Context, docID string) ([][]byte, int64, error)
	Append(ctx context.Context, docID string, update []byte) (int64, error)
	Compact(ctx context.Context, docID string, upTo int64, state []byte) error
}

// Peer describes an authorised connection.
type Peer struct {
	UserID      string
	WorkspaceID string
	Session     string // hash of the session token, used to disconnect on logout
	Role        string
	CanWrite    bool
}

// room is the set of connections on one document or workspace chat. Its lock is
// held while persisting and broadcasting so every client sees updates in the
// order they were stored.
type room struct {
	mu          sync.Mutex
	clients     map[*client]struct{}
	refs        int
	rows        int
	lastSeq     int64
	compactUpTo int64 // non-zero while a snapshot has been requested
	compactor   *client
}

func (rm *room) broadcast(from *client, kind websocket.MessageType, data []byte) {
	for c := range rm.clients {
		if c != from {
			c.queue(kind, data)
		}
	}
}

// Gateway owns all rooms.
type Gateway struct {
	store   Store
	logger  *slog.Logger
	origins []string

	mu    sync.Mutex
	rooms map[string]*room
}

// NewGateway constructs a Gateway accepting the given Origin host patterns.
func NewGateway(store Store, origins []string, logger *slog.Logger) *Gateway {
	return &Gateway{store: store, origins: origins, logger: logger, rooms: map[string]*room{}}
}

func (g *Gateway) acquire(key string) *room {
	g.mu.Lock()
	defer g.mu.Unlock()
	rm := g.rooms[key]
	if rm == nil {
		rm = &room{clients: map[*client]struct{}{}}
		g.rooms[key] = rm
	}
	rm.refs++
	return rm
}

func (g *Gateway) release(key string, rm *room, c *client) {
	rm.mu.Lock()
	delete(rm.clients, c)
	if rm.compactor == c {
		rm.compactor, rm.compactUpTo = nil, 0
	}
	rm.mu.Unlock()

	g.mu.Lock()
	defer g.mu.Unlock()
	rm.refs--
	if rm.refs == 0 {
		delete(g.rooms, key)
	}
}

// Disconnect closes every connection matching the predicate, so that removed
// members and logged-out sessions lose access immediately.
func (g *Gateway) Disconnect(match func(Peer) bool) {
	g.mu.Lock()
	rooms := make([]*room, 0, len(g.rooms))
	for _, rm := range g.rooms {
		rooms = append(rooms, rm)
	}
	g.mu.Unlock()
	for _, rm := range rooms {
		rm.mu.Lock()
		for c := range rm.clients {
			if match(Peer{UserID: c.userID, WorkspaceID: c.workspaceID, Session: c.session}) {
				c.cancel()
			}
		}
		rm.mu.Unlock()
	}
}

func (g *Gateway) accept(w http.ResponseWriter, r *http.Request, p Peer) (*client, context.Context, error) {
	ws, err := websocket.Accept(w, r, &websocket.AcceptOptions{
		Subprotocols:   []string{"collabspace"},
		OriginPatterns: g.origins,
	})
	if err != nil {
		return nil, nil, err
	}
	ws.SetReadLimit(maxMessage)
	ctx, cancel := context.WithCancel(r.Context())
	return &client{
		ws: ws, send: make(chan frame, sendBuffer), cancel: cancel,
		userID: p.UserID, workspaceID: p.WorkspaceID, session: p.Session, canWrite: p.CanWrite,
	}, ctx, nil
}

func text(v any) frame {
	b, _ := json.Marshal(v)
	return frame{websocket.MessageText, b}
}

// ServeDoc runs the sync protocol for one document until the peer disconnects.
func (g *Gateway) ServeDoc(w http.ResponseWriter, r *http.Request, docID string, p Peer) {
	c, ctx, err := g.accept(w, r, p)
	if err != nil {
		return
	}
	defer c.ws.CloseNow()
	defer c.cancel()

	key := "doc:" + docID
	rm := g.acquire(key)
	defer g.release(key, rm, c)

	rm.mu.Lock()
	updates, lastSeq, err := g.store.Load(ctx, docID)
	if err != nil {
		rm.mu.Unlock()
		g.logger.Error("load document", "doc", docID, "err", err)
		_ = c.ws.Close(websocket.StatusInternalError, "could not load document")
		return
	}
	initial := make([]frame, 0, len(updates)+1)
	for _, u := range updates {
		initial = append(initial, frame{websocket.MessageBinary, append([]byte{msgUpdate}, u...)})
	}
	initial = append(initial, text(map[string]any{"type": "synced", "role": p.Role}))
	rm.rows, rm.lastSeq = len(updates), lastSeq
	rm.clients[c] = struct{}{}
	rm.mu.Unlock()

	go c.writeLoop(ctx, initial)

	for {
		kind, data, err := c.ws.Read(ctx)
		if err != nil {
			return
		}
		if kind != websocket.MessageBinary || len(data) < 2 {
			continue
		}
		switch data[0] {
		case msgAwareness:
			if len(data) <= maxAwareness {
				rm.mu.Lock()
				rm.broadcast(c, websocket.MessageBinary, data)
				rm.mu.Unlock()
			}
		case msgUpdate:
			if !c.canWrite {
				_ = c.ws.Close(websocket.StatusPolicyViolation, "read-only")
				return
			}
			if !g.apply(ctx, docID, rm, c, data) {
				_ = c.ws.Close(websocket.StatusInternalError, "could not save")
				return
			}
		case msgSnapshot:
			g.snapshot(ctx, docID, rm, c, data[1:])
		}
	}
}

// apply persists an update before anyone else sees it, then fans it out.
func (g *Gateway) apply(ctx context.Context, docID string, rm *room, c *client, data []byte) bool {
	rm.mu.Lock()
	defer rm.mu.Unlock()
	// Keep saving even if the sender disconnects mid-write.
	seq, err := g.store.Append(context.WithoutCancel(ctx), docID, data[1:])
	if err != nil {
		g.logger.Error("append update", "doc", docID, "err", err)
		return false
	}
	rm.rows, rm.lastSeq = rm.rows+1, seq
	rm.broadcast(c, websocket.MessageBinary, data)
	c.queue(websocket.MessageText, text(map[string]any{"type": "ack"}).data)
	if rm.rows > compactAfter && rm.compactUpTo == 0 {
		// Queued after every update up to seq, so the reply includes them all.
		rm.compactUpTo, rm.compactor = seq, c
		c.queue(websocket.MessageText, text(map[string]any{"type": "compact", "upTo": seq}).data)
	}
	return true
}

func (g *Gateway) snapshot(ctx context.Context, docID string, rm *room, c *client, body []byte) {
	rm.mu.Lock()
	defer rm.mu.Unlock()
	if rm.compactor != c || len(body) <= 8 {
		return
	}
	upTo := int64(binary.BigEndian.Uint64(body[:8]))
	if upTo != rm.compactUpTo {
		return
	}
	rm.compactor, rm.compactUpTo = nil, 0
	if err := g.store.Compact(ctx, docID, upTo, body[8:]); err != nil {
		g.logger.Error("compact", "doc", docID, "err", err)
		return
	}
	rm.rows = 1
}

// ServeChat relays workspace chat. save validates and persists an incoming
// message and returns the payload to broadcast to everyone, sender included.
func (g *Gateway) ServeChat(w http.ResponseWriter, r *http.Request, p Peer,
	save func(context.Context, []byte) (any, error)) {
	c, ctx, err := g.accept(w, r, p)
	if err != nil {
		return
	}
	defer c.ws.CloseNow()
	defer c.cancel()

	key := "chat:" + p.WorkspaceID
	rm := g.acquire(key)
	defer g.release(key, rm, c)
	rm.mu.Lock()
	rm.clients[c] = struct{}{}
	rm.mu.Unlock()
	go c.writeLoop(ctx, []frame{text(map[string]any{"type": "ready"})})

	for {
		kind, data, err := c.ws.Read(ctx)
		if err != nil {
			return
		}
		if kind != websocket.MessageText || len(data) > 16<<10 || !c.canWrite {
			continue
		}
		rm.mu.Lock()
		msg, err := save(ctx, data)
		if err != nil {
			c.queue(websocket.MessageText, text(map[string]any{"type": "error", "error": "message not sent"}).data)
		} else {
			rm.broadcast(nil, websocket.MessageText, text(msg).data)
		}
		rm.mu.Unlock()
	}
}
