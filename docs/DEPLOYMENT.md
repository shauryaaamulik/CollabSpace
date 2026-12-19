# Deployment

CollabSpace deploys to Azure using Terraform (`infra/terraform/`) and GitHub Actions (`.github/workflows/deploy.yml`) with OIDC federation (no long-lived cloud credentials).

## Topology

- **Frontend:** Azure Static Web Apps (Free tier) serving the static Next.js export.
- **Backend:** Azure Container Apps (Consumption plan, scale-to-zero `min_replicas = 0`, `max_replicas = 1` in production) pulling images from GitHub Container Registry (GHCR).
- **Database:** Azure Database for PostgreSQL Flexible Server (`Standard_B1ms`).
- **Observability:** Azure Application Insights with a `0.1 GB/day` daily cap.

## Prerequisites

1. Azure subscription (e.g., Azure for Students) and Azure CLI (`az login`).
2. Terraform (`>= 1.6`).
3. GitHub repository configured with Azure OIDC secrets (`AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`).

## Provisioning Infrastructure

```bash
cd infra/terraform
terraform init
terraform plan
terraform apply
```

## Tearing Down

To avoid ongoing charges, destroy all provisioned resources when not in use:

```bash
cd infra/terraform
terraform destroy
```
