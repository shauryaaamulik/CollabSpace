# Contributing

Thanks for your interest in contributing to CollabSpace!

## Local Setup

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Start dependencies and services:
   ```bash
   docker compose up --build
   ```
   Or start only Postgres and Redis and run the backend/frontend natively:
   ```bash
   docker compose up -d postgres redis
   cd backend && go run ./cmd/server
   cd frontend && pnpm install && pnpm dev
   ```

## Guidelines

- **Modular boundaries:** Backend modules in `backend/internal/` communicate through Go interfaces. Do not import another module's internal database models or query its tables directly.
- **ADRs:** Significant architectural changes should include a new Architecture Decision Record in `docs/adr/`.
- **Tests:** Run `make test` and `make lint` before opening a pull request.
- **API changes:** Update `backend/api/openapi.yaml` alongside REST endpoint changes.
