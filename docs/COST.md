# Cost

| Component | Free allowance (checked December 2026) |
|---|---|
| Container Apps | 180,000 vCPU-seconds, 360,000 GiB-seconds and 2 million requests per month |
| Static Web Apps | 100 GB bandwidth per month, 10 apps |
| Neon | 1 GB storage per project, 100 compute-unit hours per month |

The backend uses 0.25 vCPU and 0.5 GiB, so the Container Apps grant covers about
**200 hours of running time per month**. It scales to zero when unused, but an
open document or chat tab keeps it running. Hidden tabs disconnect after five
minutes. A tab left visible around the clock would pass the free grant and be
billed to your credit.

Set a budget alert: Azure Portal → Cost Management → Budgets.
