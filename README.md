<div align="center">

# CollabSpace

### Docs, boards and chat in one workspace, edited together in real time.

Conflict-free collaboration built on CRDTs, a Go WebSocket backend and a horizontally scalable message bus.

**[Live Demo](https://YOUR-LIVE-URL)** &nbsp;|&nbsp; **[Architecture](./ARCHITECTURE.md)** &nbsp;|&nbsp; **[Report a Bug](https://github.com/shauryaaamulik/collabspace/issues)**

</div>

---

## Contents

[Overview](#overview) · [Features](#features) · [Architecture](#architecture) · [Design Decisions](#design-decisions) · [Tech Stack](#tech-stack) · [Getting Started](#getting-started) · [Deployment](#deployment) · [Performance](#performance) · [Roadmap](#roadmap)

## Overview

Teams juggle a notes app, a task tracker and a chat tool, and context gets lost between them. CollabSpace combines the ideas of **Notion** (documents), **Trello** (boards) and **Slack** (channels) in one workspace.

The real challenge, and the focus of this project, is keeping many people's concurrent edits **consistent, fast and conflict-free** while the backend scales across multiple instances.

## Features

- **Live collaborative editing** with presence and cursors; concurrent edits merge automatically with no conflicts
- **Kanban boards** where cards and columns update instantly for every teammate
- **Channel-based chat** delivered over WebSockets
- **Workspaces and authentication** with workspace-level access control
- **Offline tolerance**: edits made while disconnected merge cleanly on reconnect
- **Production-style delivery**: containerized, infrastructure as code, automated CI/CD on Azure

> Edit this list to match exactly what is implemented, and move anything unfinished to the [Roadmap](#roadmap).

## Architecture

```mermaid
flowchart LR
    Client["Next.js client<br/>Yjs document state"]
    Gateway["Go API and<br/>WebSocket gateway"]
    NATS[("NATS<br/>pub/sub across instances")]
    Redis[("Redis<br/>presence and cache")]
    PG[("PostgreSQL<br/>users, workspaces, snapshots")]

    Client <-- "HTTPS and WebSocket" --> Gateway
    Gateway <--> NATS
    Gateway <--> Redis
    Gateway <--> PG
```

**Life of a keystroke**

1. Yjs turns the edit into a small binary update **locally**, so typing never waits on the network.
2. The update travels to the Go gateway over a WebSocket.
3. The gateway publishes it on NATS, so every gateway instance can forward it to its own connected clients.
4. Peers apply the update to their copy of the document. CRDT merges are commutative, so everyone converges to the same state in any arrival order.
5. Snapshots are persisted to PostgreSQL periodically, and Redis tracks who is online.

The full design and trade-offs are in [ARCHITECTURE.md](./ARCHITECTURE.md).

## Design Decisions

| Decision | Why | Trade-off |
|---|---|---|
| **CRDTs (Yjs) over operational transform** | No central server needed to order edits, which makes offline editing and horizontal scaling much simpler | Documents carry extra metadata, so memory use grows with edit history |
| **Go for the gateway** | Goroutines make thousands of long-lived WebSocket connections cheap | Fewer collaboration libraries than the JS ecosystem, so the sync protocol lives on the client |
| **NATS between instances** | Lightweight pub/sub keeps gateway instances stateless and replaceable | An extra moving part to run and monitor |
| **Redis for presence** | Online status and cursors are ephemeral and need very low latency | Data is lost on restart, which is acceptable for presence |
| **Snapshots in PostgreSQL** | Durable recovery without storing every keystroke forever | Edits since the last snapshot rely on the live update stream |

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js, TypeScript, Yjs |
| Backend | Go, WebSockets |
| Messaging | NATS |
| Data | PostgreSQL, Redis |
| Infrastructure | Docker, Terraform, Azure |
| CI/CD | GitHub Actions |

## Getting Started

**Prerequisites:** Docker and Docker Compose. Node.js 20+ and Go 1.22+ are needed only if you run services outside Docker.

```bash
git clone https://github.com/shauryaaamulik/collabspace.git
cd collabspace

cp .env.example .env        # fill in the values
docker compose up --build
```

Open **http://localhost:3000**, then open a second browser window to see live collaboration.

**Run the tests**

```bash
cd backend && go test ./...      # backend
cd frontend && npm test          # frontend
```

<details>
<summary><b>Project structure</b></summary>

```
collabspace/
├── frontend/          # Next.js app and Yjs client
├── backend/           # Go API and WebSocket gateway
├── infra/             # Terraform for Azure resources
├── docs/              # Diagrams and assets
├── .github/workflows/ # CI/CD pipelines
├── docker-compose.yml
└── ARCHITECTURE.md
```

Adjust the folder names to match the actual repository.

</details>

## Deployment

Every push to `main` runs the GitHub Actions pipeline:

1. Run backend and frontend tests
2. Build Docker images
3. Deploy to Azure

Infrastructure is defined with Terraform and sized for Azure's free and student tiers, so the whole stack stays cost-efficient.

## Performance

<!-- Fill in after measuring. Delete any row you have not measured. -->

| Metric | Result |
|---|---|
| Concurrent collaborators tested on one document | _N_ |
| Median update propagation latency | _N_ ms |
| Backend test coverage | _N_% |

## Roadmap

- [x] Real-time collaborative document editing
- [ ] Kanban boards
- [ ] Workspace chat
- [ ] Comments and mentions
- [ ] Version history and restore
- [ ] Role-based permissions

## What I Learned

- Why CRDTs remove the need for central conflict resolution, and what they cost in memory
- Scaling WebSocket servers horizontally by decoupling instances with a message bus
- Building CI/CD and infrastructure as code on a tight cloud budget

## Author

**Shaurya Mulik** &nbsp;|&nbsp; [GitHub](https://github.com/shauryaaamulik) &nbsp;|&nbsp; [LinkedIn](https://www.linkedin.com/in/shaurya-mulik-03a962361)

## License

Released under the [MIT License](./LICENSE).
