# 0001. Product, repository, hosting and accounts

- **Status:** Accepted (Ivan, 2026-12-24; the decisions are his, from the plan review of 2026-12-22. The accounts line was changed by [0005](0005-accounts-password-sign-in-and-open-registration.md) and the app kind by [0007](0007-native-android-and-ios-apps.md))
- **Date:** 2026-12-22

## Context

LiftBig Macros is a food and weight tracker whose main feature is an estimate of daily energy expenditure. It is built for Ivan alone at first, so that invited people can join later (plan review Q1), and it is finished when he logs only in it (Q2). LiftBig already has a stack, a design, a domain (`liftbig.co`), OpenTofu modules and a build-once pipeline, and Vision is the precedent for a second product in its own repository.

Facts checked on 2026-12-22: Neon Free gives each project 100 CU-hours a month, 1 GB and a 6-hour restore window. Cloud Run domain mapping is still Preview, works in `europe-west1` and maps a whole host. Required reviewers on GitHub Free exist only for public repositories.

## Options considered

### Option A — A separate product on LiftBig's stack and infrastructure code

- Pros: nothing new to learn; the theme, sign-in, pipeline and modules are copied or reused; its data and access are separate from LiftBig's.
- Cons: two Google Cloud projects, two Neon projects and a second pipeline to set up; the copied theme can drift from LiftBig's.

### Option B — A module inside LiftBig (same API, database and app)

- Pros: one login, one deploy, no new projects.
- Cons: food and weight data sit beside training data; LiftBig's releases and Play review gate a tool only Ivan uses; the two can't be separated later without a migration.

### Option C — Separate, but production only at first

- Pros: half the manual setup.
- Cons: an exception to LiftBig's rule of a project per product and environment; no staging to promote from; Ivan's real log would be the test environment.

## Decision

Option A (Ivan, 2026-12-22).

- **Separate for good** (Q3): its own repository, login and database. LiftBig shares only its design and infrastructure code.
- **Stack** (Q4): NestJS, TypeORM and Postgres with migrations only; Ionic and Angular.
- **App kind** (Q15): an installable web app first; Android through Play later from the same code. No offline saving in the MVP (Q5).
- **Layout** (Q25): `api/`, `app/`, `infra/`, `.github/`, `docs/`. The expenditure engine is a folder inside the API that imports nothing from the framework or the database.
- **Serving** (Q24): one Cloud Run service per environment serves the built app and the API under `/api`, at `macros.liftbig.co` and `staging-macros.liftbig.co`.
- **Projects** (Q17): a production and a staging Google Cloud project and Neon project from the start, built from Vision's bootstrap and LiftBig's modules by tag. Region `europe-west1`; Neon in LiftBig's region (Q28).
- **Accounts** (Q16): own accounts with LiftBig's mechanism, a code by email and sessions that refresh. Only addresses on an allow-list can sign up.
- **Operations** (Q28): LiftBig's Sentry account with a new project, its mail provider with a `liftbig.co` sender, alerts through the shared monitoring module. Staging starts empty, never receives production data and writes sign-in codes to its log.
- **Backups** (Q27): a nightly dump of the production database to a private bucket, kept 30 days.
- **Planning** (Q14): `Plans.md` and `docs/` are public and live here, separate from LiftBig's. They hold no secrets, personal data or material from the reference app. `CLAUDE.md` files stay out of git.

Main reason: the value is the expenditure engine and daily use, and reusing what LiftBig has is the shortest way there without tying the two products' data together.

## Consequences

- The allow-list's addresses are personal data in a public repository's pipeline, so they come from a secret or a variable set outside the code, never from a file here.
- One service for app and API means they deploy together; an Android build later calls `https://macros.liftbig.co/api`.
- The domain mapping carries the same Preview caveat as LiftBig's; the fallback is a load balancer, by DNS change only.
- Before a second person uses it: explicit consent for health-related data, a privacy policy and terms, and a record of processing. Not needed for the first release.
- The theme is copied with a note of its source commit. When the two apps drift, a shared package replaces the copy.
- Decision records, the build log and the spec are public, so they are written for that.
- Costs, estimated and not checked against price pages: about $0 to $2 a month.
