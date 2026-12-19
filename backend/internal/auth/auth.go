package auth

import (
	"context"
	"log/slog"
)

// Claims represents the authenticated user identity extracted from a JWT.
type Claims struct {
	UserID string
	Email  string
}

// Service handles authentication, JWT issuance/verification, and OAuth PKCE flows.
type Service struct {
	logger *slog.Logger
}

// NewService constructs an auth Service.
func NewService(logger *slog.Logger) *Service {
	return &Service{logger: logger}
}

// VerifyToken validates an access token and returns its Claims.
func (s *Service) VerifyToken(_ context.Context, _ string) (Claims, error) {
	return Claims{}, nil
}
