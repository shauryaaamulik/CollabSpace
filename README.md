<div align="center">

# CollabSpace

### One workspace. Sheets, docs, boards and chat. All in real time.

A collaborative productivity platform where teams can work together using conflict-free editing powered by CRDTs.

[🚀 Live Demo](https://witty-plant-0a7e31500.3.azurestaticapps.net) · [GitHub Repository](https://github.com/shauryaaamulik/CollabSpace) · [Report a Bug](https://github.com/shauryaaamulik/CollabSpace/issues)

</div>

---

## Overview

CollabSpace brings spreadsheets, rich-text documents, Kanban boards, and channel-based chat into a single collaborative workspace.

Built around **Yjs CRDTs**, it supports concurrent editing without traditional document-locking mechanisms. Changes are synchronized between collaborators, while offline edits can be applied when a user reconnects.

**Try it live:** https://witty-plant-0a7e31500.3.azurestaticapps.net

## Features

- **Authentication** — Account registration, login, revocable sessions, and securely hashed passwords.
- **Workspaces** — Collaborative spaces with owner, editor, and viewer roles.
- **Spreadsheets** — 26 columns × 100 rows, formulas, paste support, and CSV export.
- **Documents** — Rich-text collaborative editing.
- **Kanban Boards** — Task management with drag-and-drop interactions.
- **Channel Chat** — Message history and @mention highlighting.
- **Comments** — Contextual collaboration and discussions.
- **Version History** — View and restore previous document states.
- **Offline Tolerance** — Reconnect and synchronize edits made while disconnected.
- **Real-Time Collaboration** — Concurrent updates synchronized using Yjs.

## Tech Stack

| Layer | Technologies |
|---|---|
| Frontend | Next.js, TypeScript |
| Rich Text Editing | TipTap |
| Real-Time Collaboration | Yjs, WebSockets |
| Backend | Go |
| Database | PostgreSQL |
| Containerization | Docker |
| Infrastructure as Code | Terraform |
| Cloud Deployment | Microsoft Azure |
| Frontend Hosting | Azure Static Web Apps |
| Backend Hosting | Azure Container Apps |
| Database Hosting | Neon PostgreSQL |
| CI/CD | GitHub Actions |
| Container Registry | Docker Hub |

## Architecture

```mermaid
flowchart TD
    U[Users / Browsers]

    subgraph Azure
        FE[Next.js Frontend<br/>Azure Static Web Apps]
        BE[Go API + WebSocket Server<br/>Azure Container Apps]
    end

    DB[(Neon PostgreSQL)]

    U -->|HTTPS| FE
    FE <-->|REST API / WebSockets| BE
    BE <-->|SQL| DB
```

### Real-Time Collaboration Flow

1. A user makes an edit to a document.
2. Yjs generates a CRDT update.
3. The backend persists the update.
4. The update is broadcast to connected collaborators.
5. Other clients merge the update into their local document state.

CRDTs allow concurrent changes to merge without requiring a central conflict-resolution mechanism.

## Cloud Deployment

CollabSpace is deployed on Microsoft Azure using a cost-conscious architecture.

| Component | Deployment | Configuration |
|---|---|---|
| Frontend | Azure Static Web Apps | Free tier |
| Backend | Azure Container Apps | Consumption plan |
| Database | Neon PostgreSQL | Free tier |
| Container Images | Docker Hub | Public repository |
| CI/CD | GitHub Actions | Automated deployment |
| Infrastructure | Terraform | Infrastructure as Code |

### Deployment Highlights

- Automated testing and Docker image publishing through GitHub Actions.
- Backend deployment to Azure Container Apps.
- Frontend deployment to Azure Static Web Apps.
- GitHub Actions authentication with Azure using OpenID Connect.
- Backend configured with scale-to-zero and a maximum of one replica.
- PostgreSQL connection managed through Neon.

**Live Application:**  
https://witty-plant-0a7e31500.3.azurestaticapps.net

**Backend Health Check:**  
https://collabspace-api.blackriver-a1fbab48.eastasia.azurecontainerapps.io/healthz

**Backend Readiness Check:**  
https://collabspace-api.blackriver-a1fbab48.eastasia.azurecontainerapps.io/readyz

For deployment instructions, see [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

## Getting Started Locally

### Prerequisites

- Git
- Docker
- Docker Compose

### Clone the Repository

```bash
git clone https://github.com/shauryaaamulik/CollabSpace.git

cd CollabSpace
```

### Start the Application

```bash
docker compose up --build
```

Open the application:

```text
http://localhost:3000
```

### Running Tests

Backend:

```bash
cd backend
go test ./...
```

Frontend:

```bash
cd frontend
pnpm test
```

## Project Structure

```text
CollabSpace/
├── backend/              # Go backend and WebSocket server
├── frontend/             # Next.js frontend
├── infra/
│   └── terraform/        # Azure infrastructure
├── docs/
│   ├── DEPLOYMENT.md     # Deployment instructions
│   └── COST.md           # Cost and free-tier information
├── .github/
│   └── workflows/        # CI/CD workflows
├── Architecture.md
├── ROADMAP.md
├── docker-compose.yml
└── README.md
```

## Key Engineering Decisions

| Decision | Reason |
|---|---|
| Yjs CRDTs | Enable concurrent editing without traditional locking. |
| WebSockets | Provide low-latency real-time communication. |
| PostgreSQL | Persist users, collaboration updates, and chat history. |
| Single backend replica | Maintain in-memory connection and collaboration state without introducing Redis or NATS. |
| Azure Consumption | Keep hosting costs low for a small-scale deployment. |
| Terraform | Make cloud infrastructure reproducible. |
| GitHub Actions | Automate testing, image publishing, and deployment. |

## What I Learned

- Implementing real-time collaborative systems using CRDTs.
- Designing WebSocket-based communication between clients and servers.
- Building full-stack applications with Go and Next.js.
- Managing persistent application data with PostgreSQL.
- Containerizing applications using Docker.
- Deploying applications to Azure using Terraform.
- Implementing CI/CD pipelines with GitHub Actions and Azure OIDC authentication.
- Designing cloud infrastructure with cost and scalability constraints in mind.

## Roadmap

See [`ROADMAP.md`](ROADMAP.md) for planned improvements.

## Author

**Shaurya Mulik**

- GitHub: [@shauryaaamulik](https://github.com/shauryaaamulik)
- LinkedIn: [Shaurya Mulik](https://www.linkedin.com/in/shaurya-mulik-03a962361/)

## License

This project is licensed under the [MIT License](LICENSE).
