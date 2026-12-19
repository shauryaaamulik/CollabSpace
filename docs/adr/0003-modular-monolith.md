# ADR-0003: Modular Monolith Backend

## Status
Accepted

## Context
The backend handles authentication, workspaces, document metadata/snapshots, and real-time WebSocket sync. Splitting into microservices early adds network hops, deployment complexity, and cost.

## Decision
Build a single Go **modular monolith** under `backend/internal/` with strict package boundaries (`auth`, `workspace`, `document`, `sync`, `platform`). Domain modules communicate via Go interfaces rather than sharing database tables directly.

## Consequences
- Single container image (`cmd/server`) serving both REST (`/api/v1`) and WebSocket (`/ws/docs/{id}`).
- Low operational overhead and zero inter-service network latency.
- Clear interface boundaries allow extracting `sync` or other modules later if needed.
