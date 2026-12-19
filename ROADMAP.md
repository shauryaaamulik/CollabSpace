# Roadmap

This document tracks what is planned, in progress, and intentionally out of scope for CollabSpace.

## Phase 1: Foundation & Local Dev
- [x] Architecture & ADR documentation
- [x] Repository structure & local Docker Compose setup
- [ ] PostgreSQL schema & migrations (`user`, `workspace`, `membership`, `document`, `doc_update`, `doc_snapshot`)
- [ ] Auth module (argon2id passwords, JWT + rotating refresh cookies, GitHub/Google OAuth PKCE)

## Phase 2: Real-Time Sync Core
- [ ] WebSocket sync gateway with Yjs binary framing & state-vector exchange
- [ ] Persist-first, then broadcast (`doc_update` -> `Hub` fan-out)
- [ ] `Hub` interface: in-memory default + Redis pub/sub adapter (`SYNC_HUB=redis`)
- [ ] Presence via Yjs awareness protocol
- [ ] Offline persistence in IndexedDB + exponential backoff with jitter on reconnect
- [ ] Background document compaction into `doc_snapshot`

## Phase 3: Workspaces, History & Hardening
- [ ] Workspace roles (`owner`, `editor`, `viewer`) & share links
- [ ] Document version history & restore
- [ ] Idempotency keys (`Idempotency-Key`), Redis token-bucket rate limiting, RFC 9457 errors
- [ ] OpenTelemetry traces & metrics, `/healthz` and `/readyz`

## Phase 4: Verification & Deployment
- [ ] Property-based convergence tests & Testcontainers integration tests
- [ ] k6 WebSocket load tests & published benchmarks (`docs/BENCHMARKS.md`)
- [ ] Terraform Azure provisioning & GitHub Actions OIDC CI/CD

## Intentionally Out of Scope (for now)
- Kanban boards, chat, and file attachments (keeps focus on CRDT sync correctness and operability)
- Multi-region active-active replication
- End-to-end encryption (incompatible with server-side snapshot compaction without client-side key management)
