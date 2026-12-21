terraform {
  required_version = ">= 1.6.0"

  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "~> 4.0"
    }
  }
}

provider "azurerm" {
  features {}
  subscription_id = var.subscription_id
}

resource "azurerm_resource_group" "main" {
  name     = "rg-${var.prefix}"
  location = var.location
}

# No Log Analytics workspace: it is billed by data volume. Use
# `az containerapp logs show --follow` to read live logs.
resource "azurerm_container_app_environment" "main" {
  name                = "${var.prefix}-env"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
}

resource "azurerm_static_web_app" "frontend" {
  name                = "${var.prefix}-web"
  resource_group_name = azurerm_resource_group.main.name
  location            = var.web_location
  sku_tier            = "Free"
  sku_size            = "Free"
}

resource "azurerm_container_app" "backend" {
  name                         = "${var.prefix}-api"
  container_app_environment_id = azurerm_container_app_environment.main.id
  resource_group_name          = azurerm_resource_group.main.name
  revision_mode                = "Single"

  secret {
    name  = "database-url"
    value = var.database_url
  }

  template {
    min_replicas = 0
    # Live sync state is held in memory, so there must never be a second replica.
    max_replicas = 1

    container {
      name   = "backend"
      image  = var.backend_image
      cpu    = 0.25
      memory = "0.5Gi"

      env {
        name        = "DATABASE_URL"
        secret_name = "database-url"
      }
      env {
        name  = "FRONTEND_URL"
        value = "https://${azurerm_static_web_app.frontend.default_host_name}"
      }
      env {
        name  = "APP_ENV"
        value = "production"
      }
      env {
        name  = "TRUST_PROXY"
        value = "true"
      }

      # /healthz does not touch the database, so probes never wake Neon.
      liveness_probe {
        transport = "HTTP"
        path      = "/healthz"
        port      = 8080
      }
    }
  }

  ingress {
    external_enabled = true
    target_port      = 8080
    traffic_weight {
      latest_revision = true
      percentage      = 100
    }
  }

  lifecycle {
    # GitHub Actions rolls out new images after the first apply.
    ignore_changes = [template[0].container[0].image]
  }
}
