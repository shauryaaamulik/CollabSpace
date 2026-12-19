# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in CollabSpace, please do not open a public issue. Instead, report it privately to the maintainers via GitHub Security Advisories or email.

## Security Controls

- **Authentication:** Passwords hashed with `argon2id`. Short-lived access JWTs (15 min) paired with rotating refresh tokens in `httpOnly`, `Secure`, `SameSite` cookies. OAuth uses authorization code flow with PKCE.
- **Authorisation:** Workspace roles (`owner`, `editor`, `viewer`) are enforced through a single shared authorisation function across both REST handlers and the WebSocket sync gateway. Viewers' WebSocket write frames are dropped.
- **Database & Input Validation:** All SQL queries are parameterised; all REST and WebSocket payloads are validated and size-bounded.
- **Transport & Headers:** Strict CORS, Content Security Policy (CSP) headers, and TLS in production.
- **Secrets:** Managed via Azure Container Apps secrets and GitHub Actions OIDC/secrets (no long-lived cloud credentials).
- **CI Scanning:** Dependency and container image scanning run in CI (`.github/workflows/ci.yml`).
