# Cost Breakdown

CollabSpace is designed to run on an **Azure for Students** subscription with near-zero idle cost. See [ADR-0005](adr/0005-cost-constrained-infrastructure.md).

## Resource Choices & Trade-offs

| Component | Choice | Estimated Cost | Trade-off |
|---|---|---|---|
| Frontend | Azure Static Web Apps (Free) | \$0 / mo | Static export only; no Next.js SSR |
| Backend | Azure Container Apps (Consumption, min 0 / max 1) | ~\$0 idle | Cold start when scaled to zero; single replica in prod |
| Database | Azure PostgreSQL Flexible Server (B1ms) | ~\$12–15 / mo (covered by student credit) | Limited IOPS/RAM; mitigated by snapshot compaction |
| Pub/Sub | In-memory Hub in prod (`SYNC_HUB=memory`) | \$0 / mo | Single replica in prod; Redis tested locally and in load tests |
| Secrets | Container Apps secrets + GitHub secrets | \$0 / mo | No Azure Key Vault |
| Telemetry | Application Insights (0.1 GB/day cap) | \$0 / mo (within free tier) | Telemetry drops if daily cap is exceeded |
| Registry | GitHub Container Registry (public) | \$0 / mo | Public images only |

## Cost Controls

- Scale-to-zero on Container Apps (`min_replicas = 0`).
- Daily ingestion cap on Application Insights (`0.1 GB/day`).
- `terraform destroy` via `infra/terraform/` to tear down all stateful/billable resources when idle.
