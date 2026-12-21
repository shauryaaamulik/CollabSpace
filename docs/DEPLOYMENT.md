# Deploying to Azure (budget setup)

| Part | Service | Plan |
|---|---|---|
| Frontend | Azure Static Web Apps | Free |
| Backend | Azure Container Apps | Consumption, 0 to 1 replica |
| Database | Neon PostgreSQL | Free |
| Images | Docker Hub (public) | Free |

Redis and NATS are not used: there is exactly one backend instance, so live
state is kept in its memory.

Everything below can be done in a browser.

## 1. Database (Neon)

1. Sign up at <https://neon.com> and create a project (Singapore is the closest region to India).
2. Copy the connection string with **connection pooling turned off**.
3. Change `sslmode=require` to `sslmode=verify-full`, so the server's certificate is checked.

Tables are created automatically when the backend starts.

## 2. Docker Hub

1. Create an account at <https://hub.docker.com>.
2. Account settings → Personal access tokens → create one with **Read & Write**.

## 3. GitHub settings

Repository → Settings → Secrets and variables → Actions:

- Variable `DOCKERHUB_USERNAME`
- Secret `DOCKERHUB_TOKEN`

## 4. Publish the first image

Merge `feature/complete-app` into `main` with a pull request. The **Deploy**
workflow tests the code and pushes `collabspace-backend` to Docker Hub. The
Azure jobs show as skipped, which is expected. Check that the repository on
Docker Hub is **public**.

## 5. Create the Azure resources

Sign in to <https://portal.azure.com> with your student account and open
**Cloud Shell** (Bash). It already has `az`, `git` and `terraform`. Choose to
mount a storage account when asked: it keeps the Terraform state between
sessions (a very small charge against your credit). Never commit that state, as
it contains the database password.

```bash
az provider register --namespace Microsoft.App --wait
az provider register --namespace Microsoft.Web --wait

git clone https://github.com/shauryaaamulik/CollabSpace.git
cd CollabSpace/infra/terraform

export TF_VAR_subscription_id=$(az account show --query id -o tsv)
export TF_VAR_backend_image=docker.io/YOUR_DOCKERHUB_NAME/collabspace-backend:latest
read -rs -p "Neon connection string: " TF_VAR_database_url && export TF_VAR_database_url

terraform init
terraform apply          # review the plan, then type yes
terraform output api_url
terraform output web_url
terraform output -raw static_web_app_token
```

Student subscriptions often allow only some regions. If apply fails with
`RequestDisallowedByAzure` or a policy error, list the allowed ones under
Portal → Policy → Assignments → "Allowed resource deployment regions", then run
`terraform apply -var location=REGION`. If Static Web Apps is refused, add
`-var web_location=REGION` using one of the regions in `variables.tf`.

## 6. Let GitHub deploy to Azure

Still in Cloud Shell:

```bash
az identity create -g rg-collabspace -n collabspace-deploy

az identity federated-credential create \
  -g rg-collabspace --identity-name collabspace-deploy --name github-main \
  --issuer https://token.actions.githubusercontent.com \
  --subject "repo:shauryaaamulik@99977737/CollabSpace@1503025069:ref:refs/heads/main" \
  --audiences api://AzureADTokenExchange

az role assignment create --role Contributor \
  --assignee-object-id $(az identity show -g rg-collabspace -n collabspace-deploy --query principalId -o tsv) \
  --assignee-principal-type ServicePrincipal \
  --scope $(az group show -n rg-collabspace --query id -o tsv)

echo "AZURE_CLIENT_ID=$(az identity show -g rg-collabspace -n collabspace-deploy --query clientId -o tsv)"
echo "AZURE_TENANT_ID=$(az account show --query tenantId -o tsv)"
echo "AZURE_SUBSCRIPTION_ID=$(az account show --query id -o tsv)"
```

The subject uses the ID-based format GitHub applies to repositories created
after 15 July 2026. If login reports that no matching federated identity was
found, copy the subject shown in that error into the credential.

## 7. Finish the GitHub settings

| Kind | Name | Value |
|---|---|---|
| Secret | `AZURE_CLIENT_ID` | printed above |
| Secret | `AZURE_TENANT_ID` | printed above |
| Secret | `AZURE_SUBSCRIPTION_ID` | printed above |
| Secret | `AZURE_STATIC_WEB_APPS_TOKEN` | `static_web_app_token` output |
| Variable | `API_URL` | `api_url` output, no trailing slash |
| Variable | `AZURE_DEPLOY` | `true` |

Then Actions → **Deploy** → **Run workflow** on `main`.

## 8. Check it

1. Open `API_URL/readyz`. It should return `{"status":"ready"}`.
2. Open the `web_url`, create an account and make a sheet.
3. Open the same sheet in a second window and type.

The first request after a quiet period takes several seconds while the backend
and database wake up.

## Troubleshooting

```bash
az containerapp logs show -n collabspace-api -g rg-collabspace --follow
```

- "Cannot reach the server" in the browser: check `API_URL`, then rerun Deploy.
- Using a custom domain: the backend only accepts origins listed in
  `FRONTEND_URL` (comma separated), so add the domain there in `main.tf`.

## Run it as one container instead

```bash
docker build -t collabspace .
docker run -p 8080:8080 \
  -e DATABASE_URL="postgres://..." \
  -e FRONTEND_URL=http://localhost:8080 collabspace
```

## Tear down

```bash
terraform destroy
```

This needs the same three `TF_VAR_` values as step 5. Delete the Neon project separately.
