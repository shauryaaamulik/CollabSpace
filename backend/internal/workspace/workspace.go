package workspace

import (
	"context"
	"log/slog"
)

// Role defines workspace authorization levels.
type Role string

const (
	RoleOwner  Role = "owner"
	RoleEditor Role = "editor"
	RoleViewer Role = "viewer"
)

// Authorizer checks whether a user has at least the required role in a workspace.
type Authorizer interface {
	Authorize(ctx context.Context, userID, workspaceID string, required Role) (bool, error)
}

// Service manages workspaces, memberships, and roles.
type Service struct {
	logger *slog.Logger
}

// NewService constructs a workspace Service.
func NewService(logger *slog.Logger) *Service {
	return &Service{logger: logger}
}

// Authorize enforces workspace role permissions.
func (s *Service) Authorize(_ context.Context, _, _ string, _ Role) (bool, error) {
	return false, nil
}
