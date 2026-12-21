package api

import (
	"context"
	"database/sql"
)

// queryList scans every row with scan and never returns a nil slice, so the
// JSON is always an array.
func queryList[T any](ctx context.Context, db *sql.DB, scan func(*sql.Rows, *T) error, query string, args ...any) ([]T, error) {
	rows, err := db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []T{}
	for rows.Next() {
		var item T
		if err := scan(rows, &item); err != nil {
			return nil, err
		}
		out = append(out, item)
	}
	return out, rows.Err()
}

func insertWorkspace(ctx context.Context, tx *sql.Tx, userID, name string) (string, error) {
	var id string
	if err := tx.QueryRowContext(ctx, `INSERT INTO workspaces (name) VALUES ($1) RETURNING id`, name).Scan(&id); err != nil {
		return "", err
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO memberships (user_id, workspace_id, role) VALUES ($1, $2, 'owner')`, userID, id); err != nil {
		return "", err
	}
	_, err := tx.ExecContext(ctx, `INSERT INTO channels (workspace_id, name) VALUES ($1, 'general')`, id)
	return id, err
}
