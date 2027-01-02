# LiftBig Macros production: the service that serves the app and its API, GitHub
# Actions access, monitoring, and the image registry staging also pulls from
# (built once, promoted by digest). Apply staging first: the registry's grants
# name staging's deployer and its Cloud Run service agent.

variable "production_project_id" {
  description = "Google Cloud project of production. Kept out of the repo: infra/local.tfvars, or TF_VAR_production_project_id."
  type        = string
}

variable "staging_project_id" {
  description = "Google Cloud project of staging, which pulls images from here. Kept out of the repo as well."
  type        = string
}

variable "alert_email" {
  description = "Address alerts go to. Kept out of the repo; set TF_VAR_alert_email."
  type        = string
  sensitive   = true
}

locals {
  project_id        = var.production_project_id
  region            = "europe-west1"
  github_repo       = "IvanTachev233/LiftBigMacros"
  github_repo_id    = "1506875931"
  github_sub_prefix = "repo:IvanTachev233@63864892/LiftBigMacros@1506875931"

  # LiftBig's modules at a tag; move both roots to a new tag together.
  modules = "git::https://github.com/IvanTachev233/LiftBig.git//infra/modules"
  ref     = "?ref=infra-modules-v3"

  apis = toset([
    "artifactregistry.googleapis.com",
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

data "google_project" "this" {
  project_id = local.project_id
}

data "google_project" "staging" {
  project_id = var.staging_project_id
}

resource "google_project_service" "this" {
  for_each = local.apis

  project = local.project_id
  service = each.value
}

# The module makes the service public, and serves a placeholder page until the
# first deploy.
module "service" {
  source = "${local.modules}/service${local.ref}"

  project_id              = local.project_id
  region                  = local.region
  name                    = "macros"
  runtime_sa_id           = "macros-runtime"
  runtime_sa_display_name = "macros-runtime"
  secrets                 = ["DATABASE_URL", "JWT_SECRET", "MAIL_PROVIDER_KEY"]
  max_instances           = 2
  domain                  = "macros.liftbig.co"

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
  github_environment    = "production"
  deployer_description  = "Deploys macros (production) from GitHub Actions"
  runtime_sa_name       = module.service.runtime_sa_name
}

# --- Registry and the identity that builds images ---------------------------

resource "google_artifact_registry_repository" "macros" {
  project                = local.project_id
  location               = local.region
  repository_id          = "macros"
  format                 = "DOCKER"
  description            = "LiftBig Macros images, built once on main and promoted by digest"
  cleanup_policy_dry_run = false

  cleanup_policies {
    id     = "delete-old"
    action = "DELETE"

    condition {
      tag_state  = "ANY"
      older_than = "2592000s"
    }
  }

  cleanup_policies {
    id     = "keep-newest"
    action = "KEEP"

    most_recent_versions {
      keep_count = 30
    }
  }

  depends_on = [google_project_service.this]
}

resource "google_service_account" "builder" {
  project      = local.project_id
  account_id   = "github-builder"
  display_name = "github-builder"
  description  = "Pushes images from main to the macros registry; can't deploy"
}

resource "google_service_account_iam_member" "builder_from_github" {
  service_account_id = google_service_account.builder.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principal://iam.googleapis.com/${module.github_ci.pool_name}/subject/${local.github_sub_prefix}:ref:refs/heads/main"
}

resource "google_artifact_registry_repository_iam_member" "writer" {
  project    = local.project_id
  location   = local.region
  repository = google_artifact_registry_repository.macros.repository_id
  role       = "roles/artifactregistry.writer"
  member     = google_service_account.builder.member
}

resource "google_artifact_registry_repository_iam_member" "reader" {
  for_each = {
    production_deployer = module.github_ci.deployer_member
    staging_deployer    = "serviceAccount:github-deployer@${var.staging_project_id}.iam.gserviceaccount.com"
    production_agent    = "serviceAccount:service-${data.google_project.this.number}@serverless-robot-prod.iam.gserviceaccount.com"
    staging_agent       = "serviceAccount:service-${data.google_project.staging.number}@serverless-robot-prod.iam.gserviceaccount.com"
  }

  project    = local.project_id
  location   = local.region
  repository = google_artifact_registry_repository.macros.repository_id
  role       = "roles/artifactregistry.reader"
  member     = each.value

  # The service agent appears once Cloud Run is in use in the project.
  depends_on = [module.service]
}

# --- Monitoring -------------------------------------------------------------

module "monitoring" {
  source = "${local.modules}/monitoring${local.ref}"

  project_id           = local.project_id
  channel_display_name = "LiftBig Macros production"
  alert_email          = var.alert_email

  uptime = {
    display_name = "LiftBig Macros up"
    # Not the domain, which fails until its DNS record exists (Hd).
    host = trimprefix(module.service.uri, "https://")
    # Not /api/health: it queries the database, and a check every 5 minutes
    # would stop Neon from scaling to zero. Hf gives the check its own path.
    path               = "/"
    alert_display_name = "LiftBig Macros uptime failure"
    notify             = true
  }
}
