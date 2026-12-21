// Package workspace implements role-based access to workspaces.
package workspace

import (
	"context"
	"database/sql"
	"errors"
)

// Role defines workspace authorization levels.
type Role string

// Roles, from most to least privileged.
const (
	RoleOwner  Role = "owner"
	RoleEditor Role = "editor"
	RoleViewer Role = "viewer"
)

var rank = map[Role]int{RoleViewer: 1, RoleEditor: 2, RoleOwner: 3}

// Valid reports whether r is a known role.
func (r Role) Valid() bool { return rank[r] > 0 }

// AtLeast reports whether r grants everything required does.
func (r Role) AtLeast(required Role) bool { return r.Valid() && rank[r] >= rank[required] }

// Service looks up memberships.
type Service struct {
	db *sql.DB
}

// NewService constructs a workspace Service.
func NewService(db *sql.DB) *Service {
	return &Service{db: db}
}

// RoleOf returns the user's role, or "" when the user is not a member.
// workspaceID must already be a well-formed UUID.
func (s *Service) RoleOf(ctx context.Context, userID, workspaceID string) (Role, error) {
	var r Role
	err := s.db.QueryRowContext(ctx,
		`SELECT role FROM memberships WHERE user_id = $1 AND workspace_id = $2`,
		userID, workspaceID).Scan(&r)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	return r, err
}
