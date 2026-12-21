package sync

import (
	"bytes"
	"context"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/coder/websocket"
)

type memStore struct {
	mu      sync.Mutex
	updates [][]byte
}

func (m *memStore) Load(context.Context, string) ([][]byte, int64, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	return append([][]byte(nil), m.updates...), int64(len(m.updates)), nil
}

func (m *memStore) Append(_ context.Context, _ string, u []byte) (int64, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.updates = append(m.updates, bytes.Clone(u))
	return int64(len(m.updates)), nil
}

func (m *memStore) Compact(context.Context, string, int64, []byte) error { return nil }

func setup(t *testing.T) (*Gateway, *memStore, func(canWrite bool) *websocket.Conn, context.Context) {
	store := &memStore{}
	g := NewGateway(store, nil, slog.New(slog.NewTextHandler(io.Discard, nil)))
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		g.ServeDoc(w, r, "d1", Peer{UserID: "u", CanWrite: r.URL.Query().Get("w") == "1"})
	}))
	t.Cleanup(srv.Close)
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	t.Cleanup(cancel)
	dial := func(canWrite bool) *websocket.Conn {
		url := "ws" + strings.TrimPrefix(srv.URL, "http")
		if canWrite {
			url += "?w=1"
		}
		c, _, err := websocket.Dial(ctx, url, nil)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { c.CloseNow() })
		return c
	}
	return g, store, dial, ctx
}

func read(t *testing.T, ctx context.Context, c *websocket.Conn) []byte {
	t.Helper()
	_, data, err := c.Read(ctx)
	if err != nil {
		t.Fatal(err)
	}
	return data
}

func TestUpdatesArePersistedRelayedAndReplayed(t *testing.T) {
	_, _, dial, ctx := setup(t)
	a, b := dial(true), dial(true)
	read(t, ctx, a) // synced
	read(t, ctx, b)

	update := []byte{msgUpdate, 1, 2, 3}
	if err := a.Write(ctx, websocket.MessageBinary, update); err != nil {
		t.Fatal(err)
	}
	if got := read(t, ctx, b); !bytes.Equal(got, update) {
		t.Fatalf("peer got %v", got)
	}
	if got := read(t, ctx, dial(true)); !bytes.Equal(got, update) {
		t.Fatalf("late joiner got %v", got)
	}
}

func TestReadOnlyPeerCannotWrite(t *testing.T) {
	_, store, dial, ctx := setup(t)
	c := dial(false)
	read(t, ctx, c)
	if err := c.Write(ctx, websocket.MessageBinary, []byte{msgUpdate, 1}); err != nil {
		t.Fatal(err)
	}
	if _, _, err := c.Read(ctx); websocket.CloseStatus(err) != websocket.StatusPolicyViolation {
		t.Fatalf("expected policy violation, got %v", err)
	}
	if u, _, _ := store.Load(ctx, "d1"); len(u) != 0 {
		t.Fatal("viewer update was stored")
	}
}

func TestDisconnect(t *testing.T) {
	g, _, dial, ctx := setup(t)
	c := dial(true)
	read(t, ctx, c)
	g.Disconnect(func(p Peer) bool { return p.UserID == "u" })
	if _, _, err := c.Read(ctx); err == nil {
		t.Fatal("expected connection to close")
	}
}
