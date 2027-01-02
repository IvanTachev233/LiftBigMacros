# Hosting setup

What Ivan sets up by hand before the infrastructure code (`Plans.md`, task Ha; the code is task Hb): two Google Cloud projects, two Neon projects, and the GitHub environments. Why it is built this way: [decision record 0001](../adr/0001-product-repository-hosting-and-accounts.md).

Work from top to bottom, staging before production in each part. Every step ends with a check; don't go on until it passes.

**This repository is public.** Anything in `<angle brackets>` is a placeholder. Put the real value in your terminal or the console, never in this file, `Plans.md`, the build log or a commit.

The documentation each part follows was read on 2026-12-23. If a console page looks different, trust the console and the linked page.

## 1. Before starting

### 1.1 What you need

- The Google account that will own both projects. To link billing it needs Owner on the project (creating it gives you that) and Billing Account Administrator on the billing account, or Billing Account User plus Billing Account Viewer.
- The `gcloud` CLI, signed in as that account.
- Your Neon account, the one that holds LiftBig's project.
- Admin rights on the GitHub repository.
- Your password manager.

**Check:** the first command prints the right account, and the second lists the billing account to use as open. If the account is wrong, run `gcloud auth login`.

```bash
gcloud auth list --filter=status:ACTIVE --format="value(account)"
gcloud billing accounts list
```

### 1.2 Choose the names

| Placeholder | What it is | Used later in |
| --- | --- | --- |
| `<staging-project-id>` | Google Cloud id for staging | Hb: bootstrap script, OpenTofu, state bucket. Hc: deploys |
| `<prod-project-id>` | Google Cloud id for production | The same, plus the image registry and the nightly backup (He) |
| `<billing-account-id>` | The billing account that pays for both | Part 2 only |
| `<your-email>` | Where alerts go | Hb and Hf, as a secret |
| `macros-staging`, `macros-production` | Names of the budgets and the Neon projects (draft — Ivan to confirm) | Only to find them in the consoles |

Rules for a Google Cloud project id:

- 6 to 30 characters: lowercase letters, digits and hyphens, starting with a letter.
- **It can never be changed**, and if you delete the project the id is lost.
- It becomes part of other names, such as service accounts and buckets, so put nothing personal in it.

**Check:** both ids are written in your password manager, follow the rules, and make it obvious which one is production.

## 2. Google Cloud: two projects

Follows: [create a project](https://docs.cloud.google.com/resource-manager/docs/creating-managing-projects), [`gcloud projects create`](https://docs.cloud.google.com/sdk/gcloud/reference/projects/create), [`gcloud billing projects link`](https://docs.cloud.google.com/sdk/gcloud/reference/billing/projects/link), [budgets](https://docs.cloud.google.com/billing/docs/how-to/budgets).

### 2.1 Create both projects

```bash
gcloud projects create <staging-project-id> --name="LiftBig Macros staging"
gcloud projects create <prod-project-id> --name="LiftBig Macros production"
```

If an id is taken, choose another and update your note from 1.2. The projects are created without a parent organization, which is the default.

If this fails because your account belongs to an organization that requires a parent, add `--organization=<organization-id>` to both commands. `gcloud organizations list` shows the id.

**Check:** each command prints `ACTIVE`.

```bash
gcloud projects describe <staging-project-id> --format="value(lifecycleState)"
gcloud projects describe <prod-project-id> --format="value(lifecycleState)"
```

### 2.2 Link billing

```bash
gcloud billing projects link <staging-project-id> --billing-account=<billing-account-id>
gcloud billing projects link <prod-project-id> --billing-account=<billing-account-id>
```

If a command fails with a message about the billing account's project quota, the account already has as many projects as Google allows it. Unlink a project you no longer use, or ask Google for a higher quota from the link in the message, then run the command again.

**Check:** in the console, [Billing](https://console.cloud.google.com/billing) → **My projects** shows both projects with your billing account, and neither says "Billing is disabled".

### 2.3 Create a budget for each project

Open [Budgets & alerts](https://console.cloud.google.com/billing/budgets), choose the billing account, and create one budget per project:

| Field | Value |
| --- | --- |
| Type, if asked | Alerts only |
| Name | `macros-staging`, then `macros-production` |
| Time range | Monthly |
| Scope | Only that one project, all services |
| Amount | 5 in the billing account's currency, for each (draft — Ivan to confirm; the plan expects about $0 to $2 a month in all) |
| Alerts | 50%, 90% and 100% of actual spend (the defaults) |
| Emails | Billing administrators and users |

A budget of this type only sends emails. It does not stop spending.

**Check:** the Budgets & alerts list shows two new budgets. Open each one: it covers exactly one project, and the right one.

### 2.4 Region

Nothing to set: a project has no region. Task Hb puts everything it creates in `europe-west1`. Don't create services, buckets or secrets by hand now, or OpenTofu will later collide with them.

**Check:** in the console, the Cloud Run and Cloud Storage pages of both projects list nothing. If a page offers to enable an API, leave it: Hb does that.

## 3. Neon: two projects

Follows: [manage projects](https://neon.com/docs/manage/projects), [version support](https://neon.com/docs/postgresql/postgres-version-support), [upgrading](https://neon.com/docs/postgresql/postgres-upgrade), [connection pooling](https://neon.com/docs/connect/connection-pooling), [plans](https://neon.com/docs/introduction/plans).

### 3.1 Decide the Postgres version first

Neon now creates new projects on Postgres 18 unless you choose another version. The local database runs `postgres:15-alpine`, as LiftBig's does. The two must have the same major version, or tests here prove little about the hosted database.

Neon can't upgrade a project in place. A later move means a new project and copying the data.

| Choice | What it means |
| --- | --- |
| **Postgres 15** (Ivan's choice, 2026-12-24) | Matches the local image, so nothing else changes. Postgres 15 reaches end of life on 11 November 2027, so a move is due before then. |
| **Postgres 18** | A longer life. The image in `docker-compose.yml` has to move to 18 and the tests pass on it before 3.2, and the CI (M2f) then uses 18 too. |

Whichever you choose, the `pg_dump` in the nightly backup (He) must be that major version or newer.

**Check:** you have picked one version for both projects, and the local image has the same major version:

```bash
docker run --rm postgres:15-alpine postgres --version
```

### 3.2 Create both projects

First open LiftBig's project in the [Neon console](https://console.neon.tech) and note its region. Then, for `macros-staging` and again for `macros-production`:

1. Click **New Project** and enter the name.
2. **Region:** the same region as LiftBig's Neon project. It can't be changed later.
3. Under **Services**, expand **Postgres database** and set the version from 3.1. Don't leave the default. Leave the other services off, including Neon Auth: Macros has its own sign-in.
4. Click **Create project**.

The plan assumes Neon Free: for each project 100 CU-hours a month, 1 GB of storage and a 6-hour restore window.

Create no tables and load no data. The API builds the schema from its migrations, and staging never receives production data.

**Check:** in each project, run this in the **SQL Editor**. The first number is the version you chose.

```sql
SELECT version();
```

### 3.3 Know the two connection strings

Click **Connect** in a project. The **Connection pooling** switch changes which string is shown:

| String | How to recognise it | Use it for |
| --- | --- | --- |
| Pooled (switch on, the default) | The host contains `-pooler` | An app's ordinary queries |
| Unpooled, also called direct (switch off) | No `-pooler` in the host | Migrations, and the nightly `pg_dump` (He) |

The API runs its pending migrations when it starts, using the same `DATABASE_URL` as its queries. So the value set in Hd should be the **unpooled** string, unless Hb or Hc gives migrations a connection of their own (draft — Ivan to confirm).

**Don't copy either string anywhere yet.** They contain the password. Neon keeps them, and in Hd they go from this dialog straight into Google Secret Manager. They never go into this repository, a `*.tfvars` file, a GitHub variable or a chat.

**Check:** for both projects, switching pooling off removes `-pooler` from the host. The region in the host is the same as in LiftBig's.

## 4. GitHub: environments and the `production` branch

Follows: [managing environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments), [deployments and environments](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments), [rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository).

The pipeline will work as LiftBig's does: a merge to `main` deploys staging, and a merge from `main` to `production` promotes the same image after your approval.

### 4.1 Make sure the repository is ready

`main` must be pushed, and the repository public: on GitHub Free, required reviewers exist only for public repositories.

**Check:** the repository's page shows the label **Public** and the latest commit on `main`.

### 4.2 Create the `production` branch

On the repository's page, open the branch menu with `main` selected, type `production`, and click **Create branch**. Doing it now, before any workflow exists, means that creating it can't start a deploy.

**Check:** the branch menu lists `main` and `production`.

### 4.3 Protect the `production` branch

(draft — Ivan to confirm)

**Settings → Rules → Rulesets → New ruleset → New branch ruleset:**

- Name `production`, enforcement status **Active**, target branch `production`.
- **Restrict deletions** and **Block force pushes** on.
- **Require a pull request before merging** on, with **0** required approvals: you are the only reviewer, and the approval happens in the environment instead.
- Leave required status checks off. GitHub only accepts a check that has passed here in the last seven days, and `ci-ok` doesn't exist until M2f. Hc adds it.

**Check:** the Rulesets page lists `production` as active.

### 4.4 Create the environments

**Settings → Environments → New environment**, four times:

| Environment | Deployment branches and tags: selected | Required reviewers | For |
| --- | --- | --- | --- |
| `staging` | `main` | None | Deploying the app to staging |
| `production` | `production` | You | Deploying the app to production |
| `infra-staging` (draft — Ivan to confirm) | `main` | None | OpenTofu changes to staging |
| `infra-production` (draft — Ivan to confirm) | `main` | You | OpenTofu changes to production |

- Leave **Prevent self-review** off. You start the runs and you approve them, so turning it on would lock you out.
- Click **Save protection rules** after adding yourself as reviewer.
- Type the names exactly. A workflow that names a missing environment creates it with no protection, which is also why the two `infra-` ones are made now.

**Check:** both commands print `required_reviewers` and `branch_policy`. On the Environments page, each environment shows the branch from the table.

```bash
gh api repos/IvanTachev233/LiftBigMacros/environments/production --jq '.protection_rules[].type'
gh api repos/IvanTachev233/LiftBigMacros/environments/infra-production --jq '.protection_rules[].type'
```

### 4.5 What will go in there later

Nothing to enter now. The values don't exist until Hb and Hc have run, and you set them in Hd. The names below are LiftBig's and Vision's; Hb and Hc settle the final list (draft — Ivan to confirm).

| Where | Names |
| --- | --- |
| Variables in `staging` and `production` | `GCP_PROJECT_ID`, `GCP_REGION`, `WIF_PROVIDER`, `DEPLOY_SA`, `MAIL_FROM`, `SENTRY_DSN` |
| Variables in `infra-staging` and `infra-production` | `TOFU_WIF_PROVIDER`, `TOFU_SA` |
| Repository variables | `BUILD_WIF_PROVIDER`, `BUILD_SA`, `TOFU_PLAN_WIF_PROVIDER_STAGING`, `TOFU_PLAN_SA_STAGING`, `TOFU_PLAN_WIF_PROVIDER_PRODUCTION`, `TOFU_PLAN_SA_PRODUCTION` |
| Repository secret | `ALERT_EMAIL` |
| Google Secret Manager, not GitHub | The database address, the token secret, the mail key (production only) |

GitHub shows variables unmasked in build logs, and this repository's logs are public. Anything private must be a secret.

**Check:** the four environments have no variables or secrets yet.

## 5. Hand back to Hb

### 5.1 Write the two project ids where the code can read them

Create `infra/local.tfvars` in your checkout (the name is a draft — Ivan to confirm). Git ignores every `*.tfvars` file here.

```hcl
staging_project_id    = "<staging-project-id>"
production_project_id = "<prod-project-id>"
```

A project id is not a secret, but it stays out of the repository (draft — Ivan to confirm): `infra/` reads it from this file. In CI the ids come from variables, so they can appear in public build logs.

**Check:** the first command prints the ignore rule, and the second doesn't list the file.

```bash
git check-ignore -v infra/local.tfvars
git status --short
```

### 5.2 What each value is for

| Value | Where it goes | Who uses it |
| --- | --- | --- |
| Both project ids | `infra/local.tfvars`; later GitHub variables | Hb, Hc |
| `<your-email>` for alerts | `TF_VAR_alert_email` in your terminal; later the secret `ALERT_EMAIL` | Hb, Hf |
| Postgres major version | Ha's row in `Plans.md`; it isn't private | M2f, He |
| Connection strings | Stay in Neon until Hd | Hd, He |
| Billing account id | Nowhere. Nothing after part 2 needs it | – |

**Check:** Ha's row in `Plans.md` says the setup is done and names the Postgres version, and no id, address or connection string was pasted anywhere.

### 5.3 Done when

- [ ] Both Google Cloud projects are `ACTIVE` and linked to billing (2.1, 2.2).
- [ ] Each has its own monthly budget with alerts (2.3).
- [ ] Both Neon projects exist, in LiftBig's region, on the version chosen in 3.1 (3.2).
- [ ] The local database image has the same major version (3.1).
- [ ] The `production` branch exists and is protected (4.2, 4.3).
- [ ] The environments exist, and those for production need your approval (4.4).
- [ ] `infra/local.tfvars` holds the ids and git ignores it (5.1).
- [ ] Nothing private is in the repository. **Check:** with your real values filled in, this prints nothing. It also searches files you haven't committed yet, and skips the git-ignored ones.

```bash
git grep --untracked -n -F -e "<staging-project-id>" -e "<prod-project-id>" -e "<billing-account-id>" -e "<your-email>"
```

## 6. Not in this runbook

| Later | Task |
| --- | --- |
| Bootstrap script, OpenTofu, service accounts, image registry, empty secret containers: [`infra/README.md`](../../infra/README.md) | Hb |
| Workflows, and `ci-ok` as a required check on `production` | Hc |
| DNS records for `macros.liftbig.co` and `staging-macros.liftbig.co`, secret values, public access, first deploys | Hd |
| Nightly backup of production, its private bucket, and restore steps | He |
| Sentry, uptime checks and alerts | Hf |
