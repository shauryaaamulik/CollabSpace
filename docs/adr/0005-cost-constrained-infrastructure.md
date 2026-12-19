# ADR-0005: Cost-Constrained Infrastructure on Azure

## Status
Accepted

## Context
CollabSpace is deployed on an Azure for Students budget and must avoid runaway idle or observability costs.

## Decision
- Host the frontend on Azure Static Web Apps (Free) using static export.
- Host the Go backend on Azure Container Apps (Consumption plan) with `min_replicas = 0` and `max_replicas = 1` in production.
- Use Azure Database for PostgreSQL Flexible Server (`Standard_B1ms`).
- Store secrets in Container Apps secrets and GitHub Actions secrets instead of Azure Key Vault.
- Cap Application Insights ingestion at `0.1 GB/day`.

## Consequences
- Near-zero idle compute cost.
- Cold starts occur when scaling from zero; clients handle this with exponential backoff + jitter and local IndexedDB caching.
- Raising `max_replicas` and enabling `SYNC_HUB=redis` is reserved for load-testing sessions.
