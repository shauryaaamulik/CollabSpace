> **Note:** this is the original design. The running system is simpler (one backend instance, no Redis or NATS). See the README.

# Architecture

This document explains how CollabSpace works and why it is built this way. Decisions with real alternatives have their own record in [docs/adr](docs/adr).

## Goals and non-goals

**Goals**
- Multiple users edit one document concurrently and always converge to the same state
- Clients can go offline and merge cleanly on reconnect
- Real-time layer scales horizontally
- Operable: observable, deployable by pipeline, reproducible infrastructure

**Non-goals (for now)**
- Boards, chat and file attachments
- Multi-region active-active
- End-to-end encryption

## System overview

```mermaid
flowchart TB
  subgraph Client
    UI[Next.js + TipTap]
    Y[Yjs doc + IndexedDB]
    UI <--> Y
  end

  subgraph Azure Container Apps
    API[Go API - REST]
    GW1[Go sync gateway]
    GW2[Go sync gateway]
  end

  Y <-->|WebSocket| GW1
  Y <-->|WebSocket| GW2
  UI -->|REST + JWT| API

  GW1 <--> R[(Redis pub/sub)]
  GW2 <--> R
  API --> PG[(PostgreSQL)]
  GW1 --> PG
  GW2 --> PG
```

The backend is a **modular monolith**: one Go codebase with strict internal package boundaries, deployed as a single container serving both REST and WebSocket. The diagram above shows the scaled-out view with several gateways. See [ADR-0003](docs/adr/0003-modular-monolith.md).

## Backend modules

```text
backend/internal/
├── auth/        # sessions, JWT, OAuth, password hashing
├── workspace/   # workspaces, membership, roles
├── document/    # document metadata, permissions, snapshots
├── sync/        # WebSocket gateway, Yjs update handling, presence
├── platform/    # config, db, redis, logging, tracing, rate limiting
```

Rules:
- Modules talk through Go interfaces, not by reaching into each other's tables
- `platform` depends on nothing; domain modules depend on `platform`
- Extracting a module into a service later should only require replacing an interface implementation

## Data model

```mermaid
erDiagram
  USER ||--o{ MEMBERSHIP : has
  WORKSPACE ||--o{ MEMBERSHIP : has
  WORKSPACE ||--o{ DOCUMENT : contains
  DOCUMENT ||--o{ DOC_UPDATE : logs
  DOCUMENT ||--o{ DOC_SNAPSHOT : compacts_to

  USER { uuid id PK
         text email UK
         text password_hash }
  WORKSPACE { uuid id PK
              text name }
  MEMBERSHIP { uuid user_id FK
               uuid workspace_id FK
               text role }
  DOCUMENT { uuid id PK
             uuid workspace_id FK
             text title }
  DOC_UPDATE { bigint seq PK
               uuid document_id FK
               bytea update
               timestamptz created_at }
  DOC_SNAPSHOT { uuid document_id FK
                 bigint up_to_seq
                 bytea state }
```

Indexes worth explaining in an interview:
- `doc_update (document_id, seq)` for ordered replay since a snapshot
- `membership (workspace_id, user_id)` unique, for permission checks on every request
- Snapshots keep replay bounded; see [Compaction](#compaction)

## Real-time sync

### How a document is synced

1. Client opens `wss://.../ws/docs/{id}` with a short-lived token
2. Gateway authorises the user against workspace role
3. Client and server exchange Yjs **state vectors**; each sends only what the other is missing
4. Each local edit produces a binary Yjs update, sent to the gateway
5. Gateway appends the update to `doc_update` in Postgres, then publishes it on Redis channel `doc:{id}`
6. Every gateway instance with a connection to that doc forwards the update to its clients

Persist first, then broadcast. If persistence fails, nothing is acknowledged, so clients retry.

```mermaid
sequenceDiagram
  participant A as Client A
  participant G1 as Gateway 1
  participant DB as PostgreSQL
  participant R as Redis
  participant G2 as Gateway 2
  participant B as Client B

  A->>G1: update (binary)
  G1->>DB: INSERT doc_update
  G1->>R: PUBLISH doc:{id}
  R-->>G2: update
  G2->>B: update
  G1-->>A: ack(seq)
```

### Why a CRDT

Concurrent edits commute, so no central server needs to order them and offline edits merge without a transform step. Trade-offs, including document growth, are in [ADR-0001](docs/adr/0001-use-crdt-over-ot.md).

### Scaling WebSockets

- Gateways are **stateless**. Any instance can serve any document
- A `Hub` interface fans updates out between instances: in-memory for a single replica (production default), Redis pub/sub when `SYNC_HUB=redis`. See [ADR-0004](docs/adr/0004-redis-pubsub-over-nats.md)
- Container Apps can scale on concurrent requests; production caps at one replica for cost, and the cap is raised only for load tests
- Graceful shutdown: on SIGTERM, stop accepting, send a close frame with a "reconnect" code, drain, exit. Clients reconnect to another instance and resync via state vectors
- Per-connection limits: max message size, send buffer cap, slow-consumer eviction, so one bad client can't exhaust memory

### Offline and reconnect

- Client keeps the Yjs document in IndexedDB
- Edits made offline are applied locally and queued
- On reconnect, state vectors are exchanged and only missing updates move in each direction
- Reconnect uses exponential backoff with jitter to avoid thundering herd after a deploy

### Presence

Cursor positions and "who's online" use the Yjs **awareness** protocol. It is ephemeral, kept in memory and relayed over Redis, never written to Postgres.

### Compaction

The update log grows forever if left alone. A background job per document:
1. Loads the latest snapshot and subsequent updates
2. Merges them into a new snapshot
3. Stores it and deletes updates up to `up_to_seq`

Triggered by update count or age. This bounds both storage and cold-start load time.

## Authentication and authorisation

- Passwords hashed with argon2id
- Short-lived access JWT (15 min) plus rotating refresh token in an httpOnly cookie
- OAuth via GitHub and Google (authorization code flow with PKCE)
- Roles: `owner`, `editor`, `viewer`. Enforced in a single authorisation function, called from both REST handlers and the WebSocket gateway, so rules can't drift
- Viewers' connections are read-only: the gateway drops their write messages

## API design

- REST, JSON, versioned under `/api/v1`
- **Idempotency keys** on create endpoints (`Idempotency-Key` header, stored with a TTL)
- **Rate limiting:** token bucket per user and per IP, backed by Redis
- Consistent error format (RFC 9457 problem details)
- OpenAPI spec generated and checked in CI; see `backend/api/openapi.yaml`

## Observability

- **Logs:** structured JSON with request ID and user ID
- **Traces:** OpenTelemetry, exported to Azure Application Insights
- **Metrics:** active connections, update rate, persist latency, fan-out latency, reconnect count
- **Dashboards and alerts:** connection count drop, error rate, p99 persist latency
- **Health:** `/healthz` (liveness) and `/readyz` (checks Postgres and Redis)

## Security

Summarised here, details in [SECURITY.md](SECURITY.md):
- Input validation on every endpoint, parameterised SQL only
- Strict CORS, CSP headers, secure cookies
- Secrets in Container Apps secrets and GitHub secrets (Key Vault skipped for cost, see [ADR-0005](docs/adr/0005-cost-constrained-infrastructure.md))
- Dependency and container scanning in CI

## Deployment topology

```mermaid
flowchart LR
  GH[GitHub Actions] -->|push image| GHCR[GitHub Container Registry]
  GH -->|OIDC + az containerapp update| CA
  GH -->|static export| SWA[Static Web Apps - Free]
  GHCR --> CA[Container App: Go backend, min 0 / max 1]
  CA --> PG[(Azure PostgreSQL Flexible B1ms)]
  CA --> AI[Application Insights, daily cap]
  SWA -. HTTPS + WSS .-> CA
```

Details and pipeline in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Failure modes considered

| Failure | Behaviour |
|---|---|
| Backend scaled to zero or restarting (cold start) | Clients reconnect with backoff and resync via state vector; edits made meanwhile are applied locally and sent on reconnect |
| Gateway instance dies | Clients reconnect elsewhere and resync via state vector; no data loss because updates are persisted before ack |
| Redis unavailable | Real-time fan-out between instances degrades; clients on the same instance still sync; persistence continues; clients on other instances catch up on reconnect |
| Postgres unavailable | Writes rejected, clients keep editing locally and retry; `/readyz` fails so traffic drains |
| Client sends oversized or malformed update | Rejected and connection closed with an error code |
| Deploy rolls instances | Graceful drain plus jittered reconnect |

## Future work

See [ROADMAP.md](ROADMAP.md).