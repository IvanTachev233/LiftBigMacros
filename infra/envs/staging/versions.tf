terraform {
  required_version = "1.13.9"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 8.12"
    }
  }

  backend "gcs" {
    bucket = "${var.staging_project_id}-tfstate"
    prefix = "envs/staging"
  }
}

provider "google" {
  project               = var.staging_project_id
  region                = local.region
  user_project_override = true
  billing_project       = var.staging_project_id
}
