// Package migrations embeds the SQL schema so the server can apply it at startup.
package migrations

import "embed"

// Files holds the migration scripts, applied in lexical order.
//
//go:embed *.sql
var Files embed.FS
