<div align="center">

# CollabSpace

**A real-time collaborative editor built to survive flaky networks, concurrent edits and real load.**

[![CI](https://github.com/<your-username>/collabspace/actions/workflows/ci.yml/badge.svg)](https://github.com/<your-username>/collabspace/actions/workflows/ci.yml)
[![Deploy](https://github.com/<your-username>/collabspace/actions/workflows/deploy.yml/badge.svg)](https://github.com/<your-username>/collabspace/actions/workflows/deploy.yml)
![License](https://img.shields.io/badge/license-MIT-blue)

[Live demo](#) · [Architecture](ARCHITECTURE.md) · [Benchmarks](docs/BENCHMARKS.md) · [Design decisions](docs/adr)

<!-- Add a 10-15 second GIF here: two browser windows editing the same doc with live cursors -->
<!-- ![demo](docs/assets/demo.gif) -->

</div>

---

## TL;DR (for recruiters)

CollabSpace is a Google-Docs-style collaborative editor. Several people can edit the same document at once, see each other's cursors, go offline, come back, and end up with the same content, with no lost edits.

It is deliberately **narrow and deep** rather than wide. Instead of cloning three products shallowly, it focuses on the hard parts:

| Problem | What I built | Where to read |
|---|---|---|
| Concurrent edits without conflicts | CRDT sync (Yjs), then a from-scratch CRDT for comparison | [ADR-0001](docs/adr/0001-use-crdt-over-ot.md) |
| Scaling WebSocket connections horizontally | Stateless Go gateways + Redis pub/sub fan-out | [ARCHITECTURE.md](ARCHITECTURE.md#scaling-websockets) |
| Clients that disconnect and reconnect | Offline queue + state-vector resync | [ARCHITECTURE.md](ARCHITECTURE.md#offline-and-reconnect) |
| Proving it works under load | k6 load tests with published p50/p95/p99 | [BENCHMARKS.md](docs/BENCHMARKS.md) |
| Shipping it on a student budget | GitHub Actions to Azure, Terraform, scale-to-zero, spend caps | [DEPLOYMENT.md](docs/DEPLOYMENT.md), [COST.md](docs/COST.md) |

> **Status:** see the [Roadmap](ROADMAP.md). Nothing in this README is claimed unless it is implemented. Unfinished items are marked.

## Key results

> Fill these in with real numbers from [BENCHMARKS.md](docs/BENCHMARKS.md) once measured. Delete rows you can't back up.

| Metric | Result | Conditions |
|---|---|---|
| Concurrent WebSocket connections per instance | _TBD_ | _instance size, test tool_ |
| p99 edit-propagation latency | _TBD ms_ | _N clients, same region_ |
| Convergence after 60 s offline edit | _TBD_ | _property-based tests_ |
| Test coverage (backend) | _TBD %_ | `go test -cover ./...` |

## Features

- Rich-text documents with live collaboration
- Presence: live cursors and who's online
- Offline editing with automatic merge on reconnect
- Auth: email/password and OAuth (GitHub, Google)
- Workspaces with roles (owner, editor, viewer) and share links
- Document version history and restore
- Rate limiting, idempotent writes, structured logging, tracing

**Intentionally out of scope:** Kanban boards, chat, and file attachments. See [ROADMAP.md](ROADMAP.md) for the reasoning and what might come later.

## Tech stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | Next.js, TypeScript, Tailwind, shadcn/ui | Familiar, fast to build UI |
| Editor | TipTap (ProseMirror) + Yjs | Mature rich-text model with first-class Yjs binding |
| Backend | Go | Goroutines suit many long-lived connections |
| Database | PostgreSQL (Azure Database for PostgreSQL Flexible Server) | Relational data, document snapshots, update log |
| Fan-out | In-memory hub by default, Redis pub/sub adapter | Prod runs one instance (cost); multi-instance is tested locally and in load tests |
| Frontend hosting | Azure Static Web Apps (Free) | Static export, no server cost |
| Backend hosting | Azure Container Apps (consumption, scale to zero) | WebSockets, scale to zero, capped at 1 replica |
| Registry | GitHub Container Registry | Free for public packages |
| IaC | Terraform | Reproducible infrastructure |
| CI/CD | GitHub Actions (OIDC to Azure) | No long-lived cloud secrets |
| Observability | OpenTelemetry, Application Insights (0.1 GB/day cap) | Traces, metrics, logs with bounded cost |
| Load testing | k6 | Scriptable WebSocket scenarios |

Kubernetes, NATS, managed Redis and a microservice split were considered and rejected for now. Reasoning is in [ADR-0003](docs/adr/0003-modular-monolith.md), [ADR-0004](docs/adr/0004-redis-pubsub-over-nats.md) and [ADR-0005](docs/adr/0005-cost-constrained-infrastructure.md).

## Cost

Runs on an Azure for Students subscription with near-zero idle cost: free-tier frontend, scale-to-zero backend capped at one replica, capped telemetry, and `make down` to destroy everything. Full breakdown and trade-offs: [docs/COST.md](docs/COST.md).

## Architecture at a glance

```mermaid
flowchart LR
  B1[Browser A] <-->|WebSocket| G1[Go gateway 1]
  B2[Browser B] <-->|WebSocket| G2[Go gateway 2]
  G1 <--> R[(Redis pub/sub)]
  G2 <--> R
  G1 --> P[(PostgreSQL)]
  G2 --> P
  B1 -->|REST| A[Go API]
  A --> P
```

Full write-up: [ARCHITECTURE.md](ARCHITECTURE.md).

## Run it locally (macOS)

### Prerequisites

```bash
# Install Homebrew first if needed: https://brew.sh
brew install go node pnpm postgresql@16 redis k6 terraform azure-cli
brew install --cask docker
```

### Start everything with Docker

```bash
git clone https://github.com/<your-username>/collabspace.git
cd collabspace
cp .env.example .env
docker compose up --build
```

- Frontend: http://localhost:3000
- API: http://localhost:8080
- Health check: http://localhost:8080/healthz

### Or run services individually

```bash
docker compose up -d postgres redis      # infra only

# backend
cd backend && go run ./cmd/server

# frontend (new terminal)
cd frontend && pnpm install && pnpm dev
```

### Tests

```bash
cd backend && go test ./... -race -cover
cd frontend && pnpm test
k6 run loadtest/ws-sync.js               # load test, see docs/BENCHMARKS.md
```

## Project structure

```text
collabspace/
├── backend/            # Go: API, WebSocket gateway, domain logic
│   ├── cmd/server/
│   └── internal/       # auth, workspace, document, sync, platform
├── frontend/           # Next.js app
├── infra/terraform/    # Azure resources
├── loadtest/           # k6 scripts
├── docs/
│   ├── adr/            # Architecture Decision Records
│   ├── DEPLOYMENT.md
│   ├── COST.md
│   └── BENCHMARKS.md
├── .github/workflows/  # ci.yml, deploy.yml
├── Makefile            # up / down / status / db-stop helpers
├── ARCHITECTURE.md
├── ROADMAP.md
├── CONTRIBUTING.md
└── SECURITY.md
```

## Engineering practices

- **Architecture Decision Records** for every significant choice, including rejected options
- **Property-based tests** that check replicas converge for any ordering of operations
- **Integration tests** against real Postgres and Redis (Testcontainers)
- **CI gates:** lint, type-check, unit tests with `-race`, build, container scan
- **Zero long-lived secrets:** GitHub Actions authenticates to Azure via OIDC
- **Observability:** structured logs, traces and metrics wired in from the start

## What I learned / trade-offs

> Write 4-6 honest bullets once you've built it. Examples of the kind of thing worth saying:
> - Why Yjs tombstones make documents grow and how I handled compaction
> - What broke first under load and how I found it
> - What I'd change with more time

## License

MIT. See [LICENSE](LICENSE).