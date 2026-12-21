variable "subscription_id" {
  type        = string
  description = "Azure subscription ID (az account show --query id -o tsv)"
}

variable "database_url" {
  type        = string
  description = "Neon connection string"
  sensitive   = true
}

variable "backend_image" {
  type        = string
  description = "Public image, e.g. docker.io/yourname/collabspace-backend:latest"
}

variable "prefix" {
  type        = string
  description = "Resource name prefix"
  default     = "collabspace"
}

variable "location" {
  type        = string
  description = "Region for the backend"
  default     = "centralindia"
}

variable "web_location" {
  type        = string
  description = "Static Web Apps region: eastasia, westeurope, centralus, eastus2 or westus2"
  default     = "eastasia"
}
