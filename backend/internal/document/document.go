// Package document persists the Yjs update log. The server treats updates as
// opaque bytes; merging happens in the clients.
package document

import (
	"context"
	"database/sql"
)

// Store is the PostgreSQL update log.
type Store struct {
	db *sql.DB
}

// NewStore constructs a Store.
func NewStore(db *sql.DB) *Store {
	return &Store{db: db}
}

// Load returns the compacted snapshot (if any) followed by later updates, plus
// the number of rows in the log and the highest sequence number.
func (s *Store) Load(ctx context.Context, docID string) (updates [][]byte, lastSeq int64, err error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT 0 AS seq, state FROM doc_snapshots WHERE document_id = $1
		 UNION ALL
		 SELECT seq, update FROM doc_updates WHERE document_id = $1
		 ORDER BY seq`, docID)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	for rows.Next() {
		var seq int64
		var data []byte
		if err := rows.Scan(&seq, &data); err != nil {
			return nil, 0, err
		}
		updates = append(updates, data)
		lastSeq = max(lastSeq, seq)
	}
	return updates, lastSeq, rows.Err()
}

// Append stores one update and returns its sequence number.
func (s *Store) Append(ctx context.Context, docID string, update []byte) (int64, error) {
	var seq int64
	err := s.db.QueryRowContext(ctx,
		`WITH touched AS (UPDATE documents SET updated_at = now() WHERE id = $1)
		 INSERT INTO doc_updates (document_id, update) VALUES ($1, $2) RETURNING seq`,
		docID, update).Scan(&seq)
	return seq, err
}

// Compact replaces every update up to upTo with a single merged state.
func (s *Store) Compact(ctx context.Context, docID string, upTo int64, state []byte) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO doc_snapshots (document_id, up_to_seq, state) VALUES ($1, $2, $3)
		 ON CONFLICT (document_id) DO UPDATE
		 SET up_to_seq = EXCLUDED.up_to_seq, state = EXCLUDED.state, updated_at = now()`,
		docID, upTo, state); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx,
		`DELETE FROM doc_updates WHERE document_id = $1 AND seq <= $2`, docID, upTo); err != nil {
		return err
	}
	return tx.Commit()
}
