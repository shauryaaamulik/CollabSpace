package sync

import (
	"bytes"
	"context"
	"testing"
)

func TestMemoryHubPublishSubscribe(t *testing.T) {
	hub := NewMemoryHub()
	ctx := context.Background()

	ch, unsub, err := hub.Subscribe(ctx, "doc-1")
	if err != nil {
		t.Fatalf("subscribe failed: %v", err)
	}
	defer unsub()

	payload := []byte{1, 2, 3, 4}
	if err := hub.Publish(ctx, "doc-1", payload); err != nil {
		t.Fatalf("publish failed: %v", err)
	}

	got := <-ch
	if !bytes.Equal(got, payload) {
		t.Fatalf("expected %v, got %v", payload, got)
	}
}
