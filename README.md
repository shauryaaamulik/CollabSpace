<div align="center">

# CollabSpace

### Sheets, docs, boards and chat in one workspace, edited together in real time.

Conflict-free collaboration built on CRDTs, a Go WebSocket backend and PostgreSQL.

**[Architecture](./Architecture.md)** &nbsp;|&nbsp; **[Report a Bug](https://github.com/shauryaaamulik/collabspace/issues)**

</div>

---

## Contents

[Overview](#overview) · [Features](#features) · [Architecture](#architecture) · [Design Decisions](#design-decisions) · [Tech Stack](#tech-stack) · [Getting Started](#getting-started) · [Deployment](#deployment) · [Roadmap](#roadmap)

## Overview

CollabSpace brings spreadsheets, documents, Kanban boards and channel chat into one workspace. Concurrent edits are merged with CRDTs (Yjs), so nobody overwrites anyone else's document.

## Features

- **Accounts** with revocable sessions and salted PBKDF2 password hashes
- **Workspaces** with owner, editor and viewer roles
- **Sheets** (26 columns by 100 rows) with bold, italic, alignment, text and fill colours, and formulas (`SUM`, `AVERAGE`, `MIN`, `MAX`, `COUNT`, `ROUND`, `IF`), paste and CSV export
- **Documents** like Word: fonts, sizes, text and highlight colours, alignment, lists, checklists, tables, links, images, find and replace, print/PDF and Word export
- **Whiteboard** to draw together: pen, shapes, arrows, text, eraser, undo, PNG export
- **Live cursors** with each person's name (lowercase) in their own colour, in documents, sheets, boards and the whiteboard
- **Kanban boards** with drag and drop
- **Channel chat** with history and @mention highlighting
- **Comments** and **version history** with restore
- **Offline tolerance**: edits made while disconnected are sent on reconnect

## Architecture

```mermaid
flowchart LR
    Client["Next.js static site<br/>Yjs document state"]
    API["Go API and<br/>WebSocket server"]
    PG[("PostgreSQL<br/>accounts, updates, chat")]
    Client <-- "HTTPS and WebSocket" --> API
    API <--> PG
```

Each edit becomes a small Yjs update. The server saves it, then relays it to everyone else on that file. The server never interprets document contents; long update logs are compacted using a merged state sent by a client.

The backend keeps connections in memory, so run **exactly one instance**.

## Design Decisions

| Decision | Why | Trade-off |
|---|---|---|
| CRDTs (Yjs) | Offline edits merge without conflicts | Documents carry merge metadata |
| Single backend instance, no Redis or NATS | Fits free tiers | Cannot scale out without adding a message bus |
| Bearer tokens, not cookies | Frontend and API are on different domains | The token sits in browser storage, so script injection must be prevented |

## Tech Stack

Next.js, TypeScript, Yjs, TipTap · Go, WebSockets · PostgreSQL · Docker, Terraform, Azure · GitHub Actions

## Getting Started

You need Docker with Compose.

```bash
git clone https://github.com/shauryaaamulik/CollabSpace.git
cd CollabSpace
docker compose up --build
```

Open <http://localhost:3000>.

### Tests

```bash
cd backend  && go test ./...        # add TEST_DATABASE_URL=postgres://... to include the database tests
cd frontend && pnpm test            # unit tests (formulas, drawing, presence)
cd frontend && pnpm test:e2e        # browser tests: needs the app running (BASE_URL, default http://localhost:8080)
```

The browser tests open two browsers at once, so they check real-time sync, live cursors, drawing and chat.
When running the server for them, set `AUTH_RATE_LIMIT=1000`. CI runs all three on every push.

## Deployment

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for Azure and [docs/COST.md](docs/COST.md) for free-tier limits.

## Roadmap

See [ROADMAP.md](ROADMAP.md).

## What I Learned

- Why CRDTs remove the need for central conflict resolution, and what they cost in memory
- Building CI/CD and infrastructure as code on a tight cloud budget

## Author

**Shaurya Mulik** &nbsp;|&nbsp; [GitHub](https://github.com/shauryaaamulik) &nbsp;|&nbsp; [LinkedIn](https://www.linkedin.com/in/shaurya-mulik-03a962361)

## License

Released under the [MIT License](./LICENSE).
