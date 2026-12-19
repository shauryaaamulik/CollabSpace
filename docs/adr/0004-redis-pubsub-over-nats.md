# ADR-0004: Redis Pub/Sub over NATS for WebSocket Fan-out

## Status
Accepted

## Context
When multiple WebSocket gateway instances run concurrently, an update received by Gateway 1 must be delivered to clients connected to Gateway 2.

## Decision
Define a `Hub` interface in `backend/internal/sync/`. Use an in-memory implementation by default (`SYNC_HUB=memory`) for single-replica production, and a Redis pub/sub implementation (`SYNC_HUB=redis`) for multi-instance local/load-test deployments.

## Alternatives Considered
- **NATS / Kafka:** Stronger delivery guarantees and stream replay, but adds operational footprint and cost. Since PostgreSQL is already the durable source of truth (`doc_update`), pub/sub only needs best-effort real-time fan-out; missed messages are recovered via Yjs state-vector resync on reconnect.

## Consequences
- Simple, stateless gateway scaling with Redis pub/sub.
- Zero external pub/sub cost in single-replica production.
