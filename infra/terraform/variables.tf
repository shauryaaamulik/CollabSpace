variable "prefix" {
  type        = string
  description = "Resource name prefix"
  default     = "collabspace"
}

variable "resource_group_name" {
  type        = string
  description = "Azure resource group name"
  default     = "rg-collabspace"
}

variable "location" {
  type        = string
  description = "Azure region"
  default     = "eastus"
}

variable "backend_image" {
  type        = string
  description = "Container image for the Go backend"
  default     = "ghcr.io/collabspace/backend:latest"
}

variable "backend_max_replicas" {
  type        = number
  description = "Max replicas for Container App (1 in prod for cost, raised for load tests)"
  default     = 1
}
