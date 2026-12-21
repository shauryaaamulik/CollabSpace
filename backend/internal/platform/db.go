package platform

import (
	"context"
	"database/sql"
	"fmt"
	"io/fs"
	"net/url"
	"sort"
	"time"

	_ "github.com/lib/pq" // PostgreSQL driver
)

// OpenDB connects to PostgreSQL. Idle connections are released quickly so that
// serverless databases such as Neon can suspend.
func OpenDB(dsn string) (*sql.DB, error) {
	db, err := sql.Open("postgres", normalizeURL(dsn))
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(10)
	db.SetMaxIdleConns(2)
	db.SetConnMaxIdleTime(time.Minute)
	db.SetConnMaxLifetime(30 * time.Minute)
	return db, nil
}

// Migrate applies every *.sql file in files. Scripts must be idempotent.
// A transaction-scoped advisory lock serialises concurrent starts.
func Migrate(ctx context.Context, db *sql.DB, files fs.FS) error {
	names, err := fs.Glob(files, "*.sql")
	if err != nil {
		return err
	}
	sort.Strings(names)

	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	if _, err := tx.ExecContext(ctx, `SELECT pg_advisory_xact_lock(727274)`); err != nil {
		return err
	}
	for _, name := range names {
		script, err := fs.ReadFile(files, name)
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, string(script)); err != nil {
			return fmt.Errorf("migration %s: %w", name, err)
		}
	}
	return tx.Commit()
}

// normalizeURL drops channel_binding, which Neon adds to its connection strings
// but lib/pq would forward to the server as an unknown setting.
func normalizeURL(dsn string) string {
	u, err := url.Parse(dsn)
	if err != nil || u.Scheme == "" {
		return dsn
	}
	q := u.Query()
	if !q.Has("channel_binding") {
		return dsn
	}
	q.Del("channel_binding")
	u.RawQuery = q.Encode()
	return u.String()
}
