output "backend_fqdn" {
  value = azurerm_container_app.backend.ingress[0].fqdn
}

output "frontend_default_host_name" {
  value = azurerm_static_web_app.frontend.default_host_name
}
