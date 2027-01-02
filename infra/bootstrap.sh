#!/usr/bin/env bash
# What OpenTofu needs before it can run, kept outside OpenTofu so an apply can
# never lock itself out: the first APIs, the state bucket and, per project, the
# identities github-tofu-plan (read-only) and github-tofu (applies). From
# Vision's script.
#
# A new project takes two runs, because the halves need each other. The first
# makes the state bucket, which `tofu init` needs, and stops. The first `tofu
# apply` then makes the Workload Identity pool and provider (module github-ci),
# which the identities in the second run are trusted through.
# Safe to run again: IAM grants are only ever added. --dry-run prints every
# changing command of both runs and reads nothing from Google.

set -euo pipefail

BUCKET_LOCATION=europe-west1
POOL=github
PROVIDER=github-actions
# The repository's immutable OIDC subject prefix
# (gh api repos/IvanTachev233/LiftBigMacros/actions/oidc/customization/sub)
GITHUB_SUB_PREFIX="repo:IvanTachev233@63864892/LiftBigMacros@1506875931"
# Saved plans can hold values in cleartext, so they don't stay around.
PLAN_RETENTION_DAYS=14
# Older copies of the state kept for recovery.
STATE_VERSIONS_KEPT=30
# The project ids, which stay out of the repository (docs/runbooks/hosting.md 5.1)
VARS_FILE="$(cd "$(dirname "$0")" && pwd)/local.tfvars"

usage() {
  cat <<'EOF'
Usage: infra/bootstrap.sh --environment staging|production [--dry-run]

One-time setup for OpenTofu in one LiftBig Macros project. The project ids come
from infra/local.tfvars. Run it with --dry-run first.

A new project takes two runs: the first makes the state bucket and stops; after
the first `tofu apply` (infra/README.md), the second makes the two GitHub
Actions identities.

Options:
  --environment NAME   staging or production
  --dry-run            Print the changing commands instead of running them;
                       needs no login
  -h, --help           Show this help
EOF
}

die() {
  echo "Error: $*" >&2
  exit 1
}

DRY_RUN=false
ENVIRONMENT=
while [ $# -gt 0 ]; do
  case "$1" in
    --environment)
      [ $# -ge 2 ] || die "$1 needs a value"
      ENVIRONMENT=$2
      shift
      ;;
    --environment=*) ENVIRONMENT=${1#*=} ;;
    --dry-run) DRY_RUN=true ;;
    -h | --help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
  shift
done

project_id() {
  local id
  [ -f "$VARS_FILE" ] || die "$VARS_FILE is missing (docs/runbooks/hosting.md 5.1)"
  id="$(sed -nE "s/^[[:space:]]*$1[[:space:]]*=[[:space:]]*\"([^\"]*)\".*/\1/p" "$VARS_FILE")"
  [[ "$id" =~ ^[a-z][a-z0-9-]{4,28}[a-z0-9]$ ]] || die "$1 in $VARS_FILE is not a project id: '$id'"
  echo "$id"
}

# The APIs the first plan and apply call. OpenTofu manages them afterwards.
apis=(cloudresourcemanager.googleapis.com serviceusage.googleapis.com storage.googleapis.com
  iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com run.googleapis.com
  secretmanager.googleapis.com monitoring.googleapis.com)
case "$ENVIRONMENT" in
  staging)
    PROJECT="$(project_id staging_project_id)"
    STAGING_PROJECT=
    ;;
  production)
    PROJECT="$(project_id production_project_id)"
    # Production's root looks up staging's project number, so both of
    # production's identities need to read that project too.
    STAGING_PROJECT="$(project_id staging_project_id)"
    [ "$PROJECT" != "$STAGING_PROJECT" ] || die "staging and production have the same project id"
    apis+=(artifactregistry.googleapis.com)
    ;;
  *) die "--environment must be staging or production" ;;
esac

# Changing gcloud calls go through run: printed under --dry-run, run otherwise.
run() {
  if [ "$DRY_RUN" = true ]; then
    printf '+'
    printf ' %q' "$@"
    printf '\n'
  else
    "$@"
  fi
}

# Under --dry-run everything counts as missing, so the output shows every create.
exists() {
  [ "$DRY_RUN" = false ] && "$@" >/dev/null 2>&1
}

# IAM is eventually consistent: a service account created a moment ago may not
# be found yet, so retry with backoff (about 2.5 minutes in all).
grant() {
  local delay
  if [ "$DRY_RUN" = true ]; then
    run "$@" --quiet
    return
  fi
  for delay in 5 10 20 40 80; do
    "$@" --quiet >/dev/null 2>&1 && return 0
    echo "Grant failed ($*); retrying in ${delay}s..." >&2
    sleep "$delay"
  done
  "$@" --quiet >/dev/null
}

if [ "$DRY_RUN" = true ]; then
  project_number="<number-of-$PROJECT>"
else
  command -v gcloud >/dev/null 2>&1 || die "gcloud CLI not found"
  project_number="$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')" ||
    die "can't read project $PROJECT; check your gcloud login"
fi

subject_member() {
  echo "principal://iam.googleapis.com/projects/$project_number/locations/global/workloadIdentityPools/$POOL/subject/$GITHUB_SUB_PREFIX:$1"
}

bucket="$PROJECT-tfstate"
plan_sa="github-tofu-plan@$PROJECT.iam.gserviceaccount.com"
apply_sa="github-tofu@$PROJECT.iam.gserviceaccount.com"
github_environment="infra-$ENVIRONMENT"

echo "Bootstrapping OpenTofu for $ENVIRONMENT in $PROJECT."

run gcloud services enable "${apis[@]}" --project="$PROJECT"

if exists gcloud storage buckets describe "gs://$bucket"; then
  echo "Bucket gs://$bucket exists; versioning and lifecycle are re-applied."
else
  echo "Creating the state bucket gs://$bucket ($BUCKET_LOCATION)..."
  run gcloud storage buckets create "gs://$bucket" --project="$PROJECT" \
    --location="$BUCKET_LOCATION" --uniform-bucket-level-access --public-access-prevention
fi

lifecycle_file="$(mktemp)"
trap 'rm -f "$lifecycle_file"' EXIT
printf '{"rule":[{"action":{"type":"Delete"},"condition":{"age":%s,"matchesPrefix":["plans/"]}},{"action":{"type":"Delete"},"condition":{"isLive":false,"numNewerVersions":%s}}]}\n' \
  "$PLAN_RETENTION_DAYS" "$STATE_VERSIONS_KEPT" >"$lifecycle_file"
[ "$DRY_RUN" = false ] || echo "  lifecycle: $(cat "$lifecycle_file")"
run gcloud storage buckets update "gs://$bucket" --versioning --lifecycle-file="$lifecycle_file"

# The second run carries on from here. Without the provider this is the first
# one, and what it made is all that the first apply needs.
if [ "$DRY_RUN" = false ] &&
  ! gcloud iam workload-identity-pools providers describe "$PROVIDER" --project="$PROJECT" \
    --location=global --workload-identity-pool="$POOL" >/dev/null 2>&1; then
  echo
  echo "State bucket gs://$bucket is ready; provider $PROVIDER not found in $PROJECT yet."
  echo "Apply infra/envs/$ENVIRONMENT once (infra/README.md), then run this script again"
  echo "to make github-tofu-plan and github-tofu."
  exit 0
fi

create_sa() {
  local name=$1 description=$2
  if exists gcloud iam service-accounts describe "$name@$PROJECT.iam.gserviceaccount.com" \
    --project="$PROJECT"; then
    echo "Service account $name exists; left unchanged."
  else
    echo "Creating the service account $name..."
    run gcloud iam service-accounts create "$name" --project="$PROJECT" \
      --display-name="$name" --description="$description"
  fi
}

project_grant() {
  grant gcloud projects add-iam-policy-binding "$PROJECT" \
    --member="serviceAccount:$1" --role="$2" --condition=None
}

impersonation_grant() {
  grant gcloud iam service-accounts add-iam-policy-binding "$1" --project="$PROJECT" \
    --role=roles/iam.workloadIdentityUser --member="$(subject_member "$2")"
}

staging_read_grant() {
  [ -n "$STAGING_PROJECT" ] || return 0
  grant gcloud projects add-iam-policy-binding "$STAGING_PROJECT" \
    --member="serviceAccount:$1" --role=roles/browser --condition=None
}

# --- Read-only: plans on pull requests and on main ---------------------------
# It sees that secrets exist but not their values. Viewer also reads the objects
# of any bucket that keeps Cloud Storage's default bindings, and every pull
# request from this repository can use this identity: a bucket with private data
# (the nightly backups, He) needs an IAM policy of its own without them.
create_sa github-tofu-plan "Runs tofu plan from GitHub Actions, read-only"
for role in roles/viewer roles/iam.securityReviewer roles/storage.bucketViewer \
  roles/serviceusage.serviceUsageConsumer; do
  project_grant "$plan_sa" "$role"
done
# --condition=None: once the conditional binding below exists, gcloud refuses to
# add a binding without saying which it is.
grant gcloud storage buckets add-iam-policy-binding "gs://$bucket" \
  --member="serviceAccount:$plan_sa" --role=roles/storage.objectViewer --condition=None
# It writes saved plans under plans/ and nothing else, so never the state.
grant gcloud storage buckets add-iam-policy-binding "gs://$bucket" \
  --member="serviceAccount:$plan_sa" --role=roles/storage.objectCreator \
  --condition="expression=resource.name.startsWith('projects/_/buckets/$bucket/objects/plans/'),title=plans-only,description=Saved plans only"
staging_read_grant "$plan_sa"
impersonation_grant "$plan_sa" pull_request
impersonation_grant "$plan_sa" ref:refs/heads/main

# --- Applies: only jobs in this project's GitHub environment ----------------
# Listed roles rather than Owner. Together they are close to it (the IAM admin
# roles can grant more); the environment's branch rule and reviewer guard them.
create_sa github-tofu "Runs tofu apply from GitHub Actions in $github_environment"
apply_roles=(roles/run.admin roles/iam.serviceAccountAdmin roles/iam.serviceAccountUser
  roles/iam.workloadIdentityPoolAdmin roles/resourcemanager.projectIamAdmin
  roles/secretmanager.admin roles/storage.admin roles/monitoring.admin
  roles/serviceusage.serviceUsageAdmin)
[ "$ENVIRONMENT" != production ] || apply_roles+=(roles/artifactregistry.admin)
for role in "${apply_roles[@]}"; do
  project_grant "$apply_sa" "$role"
done
staging_read_grant "$apply_sa"
impersonation_grant "$apply_sa" "environment:$github_environment"

provider_name="projects/$project_number/locations/global/workloadIdentityPools/$POOL/providers/$PROVIDER"
suffix="$(printf '%s' "$ENVIRONMENT" | tr '[:lower:]' '[:upper:]')"
echo
if [ "$DRY_RUN" = true ]; then
  echo "Dry run: nothing was changed."
else
  echo "Done: gs://$bucket, $plan_sa and $apply_sa."
fi
echo
echo "GitHub → Settings → Environments → $github_environment → variables:"
echo "  TOFU_WIF_PROVIDER=$provider_name"
echo "  TOFU_SA=$apply_sa"
echo "Repository variables (Settings → Secrets and variables → Actions → Variables):"
echo "  TOFU_PLAN_WIF_PROVIDER_$suffix=$provider_name"
echo "  TOFU_PLAN_SA_$suffix=$plan_sa"
