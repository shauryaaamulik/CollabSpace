output "api_url" {
  value = "https://${azurerm_container_app.backend.ingress[0].fqdn}"
}

output "web_url" {
  value = "https://${azurerm_static_web_app.frontend.default_host_name}"
}

output "static_web_app_token" {
  value     = azurerm_static_web_app.frontend.api_key
  sensitive = true
}
