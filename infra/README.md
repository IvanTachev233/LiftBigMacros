# Infrastructure

Google Cloud for LiftBig Macros, managed with OpenTofu. Staging and production are a project each, with a root in `envs/` and its state in that project's `<project>-tfstate` bucket. The modules are LiftBig's (`service`, `github-ci`, `monitoring`), read from the public LiftBig repository at a tag (`ref` in each root's `locals`); move both roots to a new tag together.

This repository is public: no secrets, email addresses or billing ids in code. The project ids stay out as well; they come from `local.tfvars`, which git ignores ([runbook](../docs/runbooks/hosting.md), 5.1).

| | staging | production |
| --- | --- | --- |
| Service `macros`, public | `staging-macros.liftbig.co`, max 2 instances | `macros.liftbig.co`, max 2 instances |
| Secrets, without values | `DATABASE_URL`, `JWT_SECRET` | the same, and `MAIL_PROVIDER_KEY` |
| `github-deployer`, trusted from | environment `staging` | environment `production` |
| Registry `macros` | pulls from production's | `github-builder` pushes from `main` |
| Uptime check | the service's `run.app` address, `/` | the same |

- `bootstrap.sh` makes what OpenTofu needs before it can run: the first APIs, the state bucket, and the identities `github-tofu-plan` (read-only) and `github-tofu` (applies). It stays outside OpenTofu so an apply can't lock itself out.
- Cloud Run: this code owns the service's shape (CPU, memory, scaling, identity, domain). The deploy owns the image, settings, secret references and startup probe.
- By hand: projects and billing, budgets, Neon, DNS, secret values and the GitHub settings.
- A bucket with private data needs an IAM policy of its own: `github-tofu-plan` runs on pull requests, and its Viewer role reads every bucket that keeps Cloud Storage's default bindings.

## First time

Staging first: production's registry names staging's deployer and its Cloud Run service agent. Needs OpenTofu 1.13.9, and `gcloud auth login` and `gcloud auth application-default login` as an account that owns both projects and is a verified owner of `liftbig.co` in Search Console, or the domain mapping is refused.

1. Look at what the script would do, then run it. It makes the state bucket and stops.

   ```bash
   infra/bootstrap.sh --environment staging --dry-run
   ```

   ```bash
   infra/bootstrap.sh --environment staging
   ```

2. Apply the root. Read the plan before you answer `yes`: it should only add.

   ```bash
   export TF_VAR_alert_email=<alert address>
   ```

   ```bash
   cd infra/envs/staging && tofu init -var-file=../../local.tfvars && tofu apply -var-file=../../local.tfvars
   ```

3. Run the script again. It makes the two identities and prints the GitHub variables to set.
4. The same three steps with `production`.

Until the first deploy both services show Google's placeholder page. The domains answer once their DNS records exist.

## Working locally

```bash
cd infra/envs/staging && tofu init -var-file=../../local.tfvars && tofu plan -lock=false -var-file=../../local.tfvars
```

Staging warns about `production_project_id`, which only production's root uses.
