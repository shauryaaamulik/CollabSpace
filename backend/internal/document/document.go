package document

import (
	"context"
	"log/slog"
)

// Store defines persistence operations for documents, updates, and snapshots.
type Store interface {
	AppendUpdate(ctx context.Context, docID string, update []byte) (int64, error)
	Compact(ctx context.Context, docID string) error
}

// Service manages document metadata, permissions, and snapshot compaction.
type Service struct {
	logger *slog.Logger
}

// NewService constructs a document Service.
func NewService(logger *slog.Logger) *Service {
	return &Service{logger: logger}
}
