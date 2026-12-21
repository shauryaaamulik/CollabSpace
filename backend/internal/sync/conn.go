package sync

import (
	"context"
	"time"

	"github.com/coder/websocket"
)

const (
	sendBuffer   = 512
	writeTimeout = 15 * time.Second
	pingEvery    = 30 * time.Second
)

type frame struct {
	kind websocket.MessageType
	data []byte
}

// client is one WebSocket connection.
type client struct {
	ws          *websocket.Conn
	send        chan frame
	userID      string
	workspaceID string
	session     string
	canWrite    bool
	cancel      context.CancelFunc
}

// queue never blocks. A client that cannot keep up is disconnected rather than
// silently losing messages; it resynchronises when it reconnects.
func (c *client) queue(kind websocket.MessageType, data []byte) {
	select {
	case c.send <- frame{kind, data}:
	default:
		c.cancel()
	}
}

// writeLoop sends the initial frames, then everything queued afterwards.
func (c *client) writeLoop(ctx context.Context, initial []frame) {
	defer c.cancel()
	write := func(f frame) error {
		wctx, cancel := context.WithTimeout(ctx, writeTimeout)
		defer cancel()
		return c.ws.Write(wctx, f.kind, f.data)
	}
	for _, f := range initial {
		if write(f) != nil {
			return
		}
	}
	ticker := time.NewTicker(pingEvery)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case f := <-c.send:
			if write(f) != nil {
				return
			}
		case <-ticker.C:
			pctx, cancel := context.WithTimeout(ctx, writeTimeout)
			err := c.ws.Ping(pctx)
			cancel()
			if err != nil {
				return
			}
		}
	}
}
