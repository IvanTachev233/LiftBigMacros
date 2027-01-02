# LiftBig Macros staging: the service that serves the app and its API, GitHub
# Actions access and monitoring. Images come from production's registry.

variable "staging_project_id" {
  description = "Google Cloud project of staging. Kept out of the repo: infra/local.tfvars, or TF_VAR_staging_project_id."
  type        = string
}

variable "alert_email" {
  description = "Address alerts go to. Kept out of the repo; set TF_VAR_alert_email."
  type        = string
  sensitive   = true
}

locals {
  project_id        = var.staging_project_id
  region            = "europe-west1"
  github_repo       = "IvanTachev233/LiftBigMacros"
  github_repo_id    = "1506875931"
  github_sub_prefix = "repo:IvanTachev233@63864892/LiftBigMacros@1506875931"

  # LiftBig's modules at a tag; move both roots to a new tag together.
  modules = "git::https://github.com/IvanTachev233/LiftBig.git//infra/modules"
  ref     = "?ref=infra-modules-v3"

  apis = toset([
    "cloudresourcemanager.googleapis.com",
    "iam.googleapis.com",
    "iamcredentials.googleapis.com",
    "monitoring.googleapis.com",
    "run.googleapis.com",
    "secretmanager.googleapis.com",
    "serviceusage.googleapis.com",
    "storage.googleapis.com",
    "sts.googleapis.com",
  ])
}

resource "google_project_service" "this" {
  for_each = local.apis

  project = local.project_id
  service = each.value
}

# The module makes the service public, and serves a placeholder page until the
# first deploy. Staging has no mail key: it writes its codes to the log.
module "service" {
  source = "${local.modules}/service${local.ref}"

  project_id              = local.project_id
  region                  = local.region
  name                    = "macros"
  runtime_sa_id           = "macros-runtime"
  runtime_sa_display_name = "macros-runtime"
  secrets                 = ["DATABASE_URL", "JWT_SECRET"]
  max_instances           = 2
  domain                  = "staging-macros.liftbig.co"

  depends_on = [google_project_service.this]
}

module "github_ci" {
  source = "${local.modules}/github-ci${local.ref}"

  project_id            = local.project_id
  pool_display_name     = "GitHub Actions"
  provider_id           = "github-actions"
  provider_display_name = "GitHub LiftBigMacros"
  github_repo           = local.github_repo
  github_repo_id        = local.github_repo_id
  github_sub_prefix     = local.github_sub_prefix
  github_environment    = "staging"
  deployer_description  = "Deploys macros (staging) from GitHub Actions"
  runtime_sa_name       = module.service.runtime_sa_name
}

module "monitoring" {
  source = "${local.modules}/monitoring${local.ref}"

  project_id           = local.project_id
  channel_display_name = "LiftBig Macros staging"
  alert_email          = var.alert_email

  uptime = {
    display_name = "LiftBig Macros staging up"
    # Not the domain, which fails until its DNS record exists (Hd).
    host = trimprefix(module.service.uri, "https://")
    # Not /api/health: it queries the database, and a check every 5 minutes
    # would stop Neon from scaling to zero. Hf gives the check its own path.
    path               = "/"
    alert_display_name = "LiftBig Macros staging uptime failure"
    notify             = true
  }
}
