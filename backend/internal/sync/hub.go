package sync

import (
	"context"
	"log/slog"
	"net/http"
	"sync"
)

// Hub fans out binary Yjs updates across gateway instances.
type Hub interface {
	Publish(ctx context.Context, docID string, update []byte) error
	Subscribe(ctx context.Context, docID string) (<-chan []byte, func(), error)
}

// MemoryHub is an in-memory Hub for single-replica deployments and local tests.
type MemoryHub struct {
	mu   sync.RWMutex
	subs map[string]map[chan []byte]struct{}
}

// NewMemoryHub creates a new MemoryHub.
func NewMemoryHub() *MemoryHub {
	return &MemoryHub{
		subs: make(map[string]map[chan []byte]struct{}),
	}
}

// Publish broadcasts an update to all local subscribers for docID.
func (h *MemoryHub) Publish(_ context.Context, docID string, update []byte) error {
	h.mu.RLock()
	defer h.mu.RUnlock()
	for ch := range h.subs[docID] {
		select {
		case ch <- update:
		default:
		}
	}
	return nil
}

// Subscribe registers a subscriber channel for docID and returns an unsubscribe function.
func (h *MemoryHub) Subscribe(_ context.Context, docID string) (<-chan []byte, func(), error) {
	ch := make(chan []byte, 64)
	h.mu.Lock()
	if h.subs[docID] == nil {
		h.subs[docID] = make(map[chan []byte]struct{})
	}
	h.subs[docID][ch] = struct{}{}
	h.mu.Unlock()

	unsub := func() {
		h.mu.Lock()
		delete(h.subs[docID], ch)
		if len(h.subs[docID]) == 0 {
			delete(h.subs, docID)
		}
		h.mu.Unlock()
		close(ch)
	}
	return ch, unsub, nil
}

// Gateway serves WebSocket sync connections for documents.
type Gateway struct {
	hub    Hub
	logger *slog.Logger
}

// NewGateway constructs a WebSocket sync Gateway.
func NewGateway(hub Hub, logger *slog.Logger) *Gateway {
	return &Gateway{hub: hub, logger: logger}
}

func (g *Gateway) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	http.Error(w, "websocket upgrade not yet implemented", http.StatusNotImplemented)
}
