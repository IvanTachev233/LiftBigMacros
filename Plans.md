---
_harness_template: "Plans.md.template"
_harness_version: "5.16.0"
---

# Plans.md - Task Tracking

> **Project**: LiftBig Macros
> **Last updated**: 2026-12-22 (M1a, M1b, M1e and M2a done, uncommitted: the `api/` package with the history generator, trend weight, the export reader and the NestJS skeleton with a local database; next M1c and M2b, and Ha's runbook for Ivan's setup steps)
> **Updated by**: Claude Code

---

## In Progress

<!-- Add tasks with cc:wip here. -->

(none)

---

## Not Started

<!-- Add tasks with cc:todo or pm:requested here. -->

### M0 Plan and decisions (requested 2026-12-22)

User request: plan a food and weight tracker in LiftBig's design language, on Google Cloud with Neon, on the `liftbig.co` domain. MVP: copy foods to any day, copy a whole day, quick add, recipes, weight input, weight trend, and expenditure, which is the highest priority. Added by Ivan in the review (2026-12-22): a goal with target weight and speed, calorie and macro targets, and a weekly check-in. Plan, facts checked and decisions: `docs/macros-plan.md`. Planning for Macros is kept in this file, separate from LiftBig's.

| Task | Content | DoD | Depends | Status |
| --- | --- | --- | --- | --- |
| M0a | [lane:gate] `docs/macros-plan.md`: what was read (the 15 reference screenshots, the expenditure article, LiftBig's hosting and infrastructure decisions), scope, the proposed expenditure method and its tests, design, data model, phases [tdd:skip:docs-only] | The document exists; each proposal is marked as decided or open; unchecked facts are named as such | - | cc:done (2026-12-22, uncommitted) |
| M0b | [lane:gate] Plan review with Ivan in rounds, every decision recorded in `docs/macros-plan.md` § 2; `.gitignore` keeps `reference/` and `import/` out of the public repository [tdd:skip:docs-only] | § 10 "Open questions" of the plan is empty; `git status` doesn't list `reference/` | M0a | cc:done (2026-12-22, uncommitted: Q1 to Q34 in the plan's § 2, § 10 empty; `.gitignore` written and `git status` no longer lists `reference/`) |
| M0c | [lane:gate] Task rows for M1 to M8 and H in this file, each with a checkable DoD; decision records and the spec written where M0b places them [tdd:skip:docs-only] | Rows cover every item of the plan's § 4; M1's targets are numbers | M0b | cc:done (2026-12-22, uncommitted: 40 rows below; `docs/adr/0001` to `0004`, all Proposed, with the index; `docs/spec.md` § Macros MVP; `docs/build-log.md`. The rules and numbers that are Claude's and not from the review are marked for Ivan to confirm) |

### How the rows below work

Order (Q33): M1, then M2 with H alongside, M3, M4, M5 (live from here), M6, M7, M8. Product rules are in `docs/spec.md`; the reasons are in `docs/adr/`. Each task first looks up the current docs of the libraries and services it touches (Context7) and names the versions it used. Ivan commits; a task is `cc:done` with its changes uncommitted.

Facts checked while planning (2026-12-22): NestJS's `@nestjs/serve-static` answers every path that no controller handles with `index.html`; Angular 20's `ng add @angular/pwa` adds the service worker, the manifest, icons and `ngsw-config.json`; Neon supports the `pg_trgm` extension and `pg_dump` over an unpooled connection string; a Cloud Run job is run on a schedule by a Cloud Scheduler HTTP call to its `:run` address; LiftBig's shared modules are at tag `infra-modules-v2`; LiftBig runs Node 24.

### M1 Expenditure engine (planned 2026-12-22)

A module with no dependencies in `api/src/expenditure/`, proven on generated histories before any screen exists (ADR 0002). A target the engine can't meet is reported with the measured value; the test is not loosened without Ivan.

| Task | Content | DoD | Depends | Status |
| --- | --- | --- | --- | --- |
| M1a | [lane:gate] `api/` as a bare TypeScript package (strict, eslint, Jest, Node from `.nvmrc`), and a generator of histories with a seed: a true expenditure series, intake, true weight by (intake − expenditure) / 7,700, scale weight with noise, days removed on request [tdd:required] | `npm test` and `npm run lint` pass in `api/`; the same seed gives the same history; in a 120-day history the true weight's change equals the summed (intake − expenditure) / 7,700 to 0.001 kg | M0c | cc:done (2026-12-22, uncommitted: `api/` on LiftBig's tool versions, TypeScript 5.9 strict, CommonJS; the generator in `api/src/expenditure/testing/` with the shared day type and date helpers in `day.ts`; 69 tests; the balance check holds to 1e-12 kg over 1,000 seeds. "±1 kg" is uniform noise (Ivan, 2026-12-22). The generator's option shapes are Claude's, draft — Ivan to confirm) |
| M1b | [lane:gate] Trend weight: time-aware exponential smoothing of scale weight alone, over gaps [tdd:required] | Tests: for a flat 75 kg with ±1 kg noise over 120 days, the largest distance of the trend from 75 kg after day 14 is under 0.35 kg in the median history and under 0.6 kg in the worst, over 100 seeds (Ivan, 2026-12-22; the first target, "spread under 0.35 kg", could not be met by any smoothing constant, measured 0.565 kg worst and 0.303 kg median); a 10-day gap gives no jump larger than the next weigh-in's difference; a history with one weigh-in returns that value | M1a | cc:done (2026-12-22, uncommitted: `api/src/expenditure/trend-weight.ts`, a 10-day time constant, which trails a steady change of 0.5 kg a week by 0.68 kg; 17 tests) |
| M1c | [lane:gate] The two-value filter per ADR 0002: missing weigh-ins, missing or unusable intake, less weight for outlying weigh-ins, the range, and the holding rule of Q22 [tdd:required] | Tests with the ADR's numbers: constant 2,500 with ±1 kg noise over 120 days, after day 28 average error under 100 kcal and bias under 30; a step to 2,800 within 150 kcal in 21 days; a 2 kg drop over 3 days moves it less than 150 kcal; half the intake days deleted (10 seeds) within 150 kcal of the full-data estimate; 10 days without weigh-ins holds with no jump on return; no result is ever `NaN` or negative | M1b | cc:todo |
| M1d | [lane:gate] The comparison method (average intake minus the weight slope × 7,700 over 3 weeks) and two measures: average day-to-day change, and days to come within 150 kcal after a step [tdd:required] | A test shows the filter's day-to-day change is smaller than the comparison's on the constant case and its days-to-step no greater; both measures are printed by one script | M1c | cc:todo |
| M1e | [lane:gate] Reader for Ivan's export in `import/` (the file type is found by looking at the real file; its library is looked up then): days with scale weight, calories, protein, fat, carbs, and the app's own expenditure and trend for comparison [tdd:required] | Tests on a small made-up file in the same layout: every column read, an empty cell is a missing value, a wrong layout fails with a message naming the column; no real data or file from `import/` is tracked by git | M1a, Ivan's export in `import/` | cc:done (2026-12-22, uncommitted: the export is an `.xlsx` workbook, read with `read-excel-file` 9.3 from its daily sheet, columns found by header; `api/src/history-import/`, 70 tests on a workbook built in the test from made-up values; the real export reads without error; `git ls-files import` is empty) |
| M1f | [lane:gate] Report on Ivan's history, written to `import/` and kept out of git: the forecast of trend-weight change over each following 2 and 4 weeks against what happened, and the difference from his current app's figure; final test numbers agreed [tdd:skip:spike-report] | Ivan has read the report; the average difference over the last three months is stated, and a gap above 150 kcal has a written cause; ADR 0002's targets are confirmed or changed by Ivan and the ADR is Accepted | M1c, M1d, M1e | cc:todo |

### M2 Skeleton (planned 2026-12-22)

| Task | Content | DoD | Depends | Status |
| --- | --- | --- | --- | --- |
| M2a | [lane:gate] NestJS in `api/` around the engine: config, global prefix `api`, `GET /api/health`, TypeORM with Postgres and migrations only (no schema sync), a local Postgres in `docker-compose.yml`, `.env.example` [tdd:required] | Unit and e2e tests pass against a database built from the migrations; a migration drift check exits clean; the engine folder imports nothing outside itself (a lint rule or test proves it) | M1a | cc:done (2026-12-22, uncommitted: NestJS 11 and TypeORM 0.3 as LiftBig; `synchronize` always off; 9 e2e tests on a database built by the migration runner; `migration:check` clean, and shown to exit 1 with a throwaway entity; `api/src/engine-isolation.spec.ts` proves the engine rule. No entity or migration exists yet: the first comes with M2b. Postgres on port 5434, on this machine only, and the API on 3100 (Ivan, 2026-12-22)) |
| M2b | [lane:gate] Sign-in copied from LiftBig (`liftbig-api/src/auth`, `email-codes`, `mail`): a code by email, sessions that refresh, no roles or coach invites; sign-up only for addresses on an allow-list read from the environment [tdd:required] | Tests: a listed address signs up and signs in; an unlisted one gets the same answer but no account and no mail; refresh rotation and reuse detection as in LiftBig's specs; without a mail key the code goes to the log; no address appears in the repository | M2a | cc:todo |
| M2c | [lane:gate] Ionic and Angular app in `app/` with LiftBig's theme (`src/theme`, fonts) and the shared components it needs, their source commit noted in `app/THEME_SOURCE.md`; four tabs (Log, Trends, Library, Profile) with empty pages; sign-in screens; the API at `/api` [tdd:required] | `npm run lint`, `npm test` and `npm run build` pass in `app/`; signing in locally lands on Log; dark and light themes both render; component styles stay within the budget | M2b | cc:todo |
| M2d | [lane:fast] Installable web app: service worker, manifest and icons; with no connection the app opens and says that saving isn't possible (Q5) [tdd:required] | A test covers the no-connection notice on a failed save; by hand in Chrome on Android: the production build offers "Install", opens from the home screen, and opens again in flight mode | M2c | cc:todo |
| M2e | [lane:gate] One image: a root `Dockerfile` builds the app and the API, and the API serves the built app beside `/api`; non-root user, `.dockerignore` [tdd:required] | e2e: `/api/health` is 200; `/` and `/trends` return the app's `index.html`; `/api/nope` returns a JSON 404, not the app; `docker compose up --build` serves all of it on one port | M2c | cc:todo |
| M2f | [lane:gate] CI in `.github/workflows/`: for `api/` and `app/` lint, tests, build, the drift check, `npm audit` at high, a secret scan; one always-running `ci-ok` job; Dependabot for npm, actions and the Dockerfile; actions pinned by SHA [tdd:skip:ci-config] | Green on the first pull request; a deliberately failing test turns `ci-ok` red (shown once, then removed) | M2e | cc:todo |
| M2g | [lane:fast] Colour tokens for protein, fat and carbs in both themes, used by charts and the totals bar [tdd:required] | A test computes contrast: each colour at least 3:1 against `--surface` and `--bg` in both themes, and the three stay distinguishable under simulated red-green and blue-yellow colour blindness (the method and tool are named in the task) | M2c | cc:todo |

### H Hosting (planned 2026-12-22)

Alongside M2 to M5; finished by M5d. Ivan's own steps are marked. Model: LiftBig's ADRs on hosting and Vision's `infra/`.

| Task | Content | DoD | Depends | Status |
| --- | --- | --- | --- | --- |
| Ha | [lane:release] Runbook `docs/runbooks/hosting.md` for Ivan's setup, then Ivan runs it: Google Cloud projects for production and staging (ids chosen there; they can't be renamed), billing and budgets, two Neon projects in LiftBig's region, GitHub environments with Ivan as reviewer for production [tdd:skip:external-console] | The runbook lists each step with what to check after it; both projects and both Neon projects exist; no id, address or billing detail that is private is written into the repository | M0c | cc:todo |
| Hb | [lane:gate] `infra/`: a bootstrap script from Vision's, and a root per environment using LiftBig's `service`, `github-ci` and `monitoring` modules by tag (the newest tag is checked then): the service, its runtime identity, secret containers without values, an image registry, the domain mapping, deploy and plan identities [tdd:skip:infra-as-code] | `tofu validate` passes in both roots; a read-only plan of each lists only additions; the bootstrap's dry run prints every command; shellcheck clean; no secret value, address or billing id in the code | Ha | cc:todo |
| Hc | [lane:gate] Pipeline as LiftBig's build once and promote: an image built once on `main`, deployed to staging by digest with a `/api/health` check, promoted to production from the `production` branch after Ivan's approval; OpenTofu plan on pull requests and apply on merge [tdd:skip:ci-config] | A merge to `main` deploys staging and the check passes; a merge to `production` waits for approval and then deploys the same digest; production never builds | Hb, M2f | cc:todo |
| Hd | [lane:release] Ivan: DNS records for `macros.liftbig.co` and `staging-macros.liftbig.co`, secret values (database address, token secret, mail key, the allow-list), public access to both services, the first deploys [tdd:skip:external-console] | Both hosts serve the app over HTTPS; on staging a sign-in works with the code read from the log; on production the code arrives by email | Hc | cc:todo |
| He | [lane:gate] Nightly backup: a scheduled job dumps the production database over an unpooled connection to a private bucket that deletes after 30 days; an alert when a run fails; the restore steps written down [tdd:skip:infra-as-code] | A dump made by the job is restored into a scratch database and every table's row count matches production's at dump time; the bucket refuses public access; a failed run raises the alert (shown once) | Hd | cc:todo |
| Hf | [lane:gate] Error tracking and alerts: a Sentry project for API and app with the environment named, reports stripped of food and weight values; an uptime check on a path that doesn't wake the database; the shared alert set [tdd:required] | A test proves a report built from a request carrying food and weight fields contains none of them; a test error from staging appears in Sentry as `staging`; the uptime check is green and its path runs no query | Hd | cc:todo |
| Hg | [lane:gate] Export and delete: the user downloads all their data as one file and can delete their account, from Profile [tdd:required] | Tests: the export holds every row the user owns across all tables and nothing of another user; after deletion no row of the user remains and their sessions stop working | M4a | cc:todo |

### M3 Weigh-ins and trend (planned 2026-12-22)

| Task | Content | DoD | Depends | Status |
| --- | --- | --- | --- | --- |
| M3a | [lane:gate] API: weigh-ins by calendar date, one per day with a second replacing the first, limits per the spec; a weight series with scale and trend for a date range [tdd:required] | Tests: two weigh-ins on one day leave one; out-of-range values are refused with a message; the series' trend equals the engine's for the same data; a user never sees another's rows | M2b, M1b | cc:todo |
| M3b | [lane:gate] App: a weigh-in sheet opened from Log and Trends, list with edit and delete with undo, the weight chart (scale and trend) with ranges 1W to All, the weight card on Trends [tdd:required] | Component tests for the sheet, undo and range switching; by hand on the phone: a weigh-in entered shows on the chart without reloading | M3a, M2c | cc:todo |

### M4 Food log core (planned 2026-12-22)

| Task | Content | DoD | Depends | Status |
| --- | --- | --- | --- | --- |
| M4a | [lane:gate] API: own foods with named servings; log entries with time of day and a copy of name, calories and macros; quick add; a day with its entries and totals; the partly-logged mark; recent and frequent foods [tdd:required] | Tests: editing or deleting a food leaves past entries and day totals unchanged; a food entered per serving is stored per 100 g and reads back the same; quick add with calories only works; a user never sees another's rows | M2b | cc:todo |
| M4b | [lane:gate] App, Log tab: the day as a timeline, a week strip and date picker, the totals bar, the add flow with recents and own foods first, quick add, change an amount, delete with undo, the partly-logged mark in the day's menu [tdd:required] | Component tests for add, edit, delete, undo and the mark; by hand: Ivan logs a full day of 12 entries from recents in under two minutes | M4a, M2c, M2g | cc:todo |
| M4c | [lane:fast] App, Library tab: create and edit own foods, per 100 g or per serving, with named servings [tdd:required] | Component tests for both ways of entering; a food made here appears in the add flow at once | M4a, M2c | cc:todo |

### M5 Expenditure in the app (planned 2026-12-22)

| Task | Content | DoD | Depends | Status |
| --- | --- | --- | --- | --- |
| M5a | [lane:gate] API: expenditure for a date range from the user's usable days and weigh-ins: estimate, range, holding, trend weight, energy balance, the algorithm version [tdd:required] | Tests: a seeded history returns the engine's values; a partly logged day and today are left out; holding is returned under both of Q22's conditions; three years of days answer in under 50 ms locally | M1c, M3a, M4a | cc:todo |
| M5b | [lane:gate] Import of Ivan's export from Profile, using M1e's reader: weigh-ins and one imported day total per day; repeatable [tdd:required] | Tests: importing the same file twice changes nothing the second time; a newer file updates imported days; a day with entries logged in Macros and a weigh-in entered in Macros are untouched; the app's own expenditure and trend columns are not stored | M1e, M4a, M3a | cc:todo |
| M5c | [lane:gate] App: the expenditure chart with its range and a holding state, ranges 1W to All; cards for expenditure, weight trend and energy balance on Trends; the import screen in Profile [tdd:required] | Component tests for the holding state and range switching; the chart's line and band use the tokens in both themes | M5a, M5b, M3b | cc:todo |
| M5d | [lane:release] Live: Ivan imports his real export on production [tdd:skip:manual-smoke] | On `macros.liftbig.co` his history shows an estimate within what M1f reported; removing recent intake by marking days partly logged shows holding; from here he imports a fresh export at least weekly | M5c, Hd, He, M1f | cc:todo |

### M6 Goal, targets and check-in (planned 2026-12-22)

| Task | Content | DoD | Depends | Status |
| --- | --- | --- | --- | --- |
| M6a | [lane:gate] API: goals and dated targets; a pure calculation of target calories, the four macro styles and the speed warnings of Q23 [tdd:required] | Tests with the spec's two worked examples (2,525 kcal; 3,075 kcal with 145 g, 70 g and 465 g); each of the four warning lines is raised alone by a case built for it and none by a moderate goal; a past day returns the target it had | M5a | cc:todo |
| M6b | [lane:gate] API: the weekly check-in for a Monday-to-Sunday week: each day's state, usable days, average intake against target, trend change against plan, a suggestion or the reason for none, accept and decline [tdd:required] | Tests: fewer than 4 usable days or a holding estimate gives no suggestion and says which; accepting writes targets from that day and declining writes nothing; at the target weight it proposes maintain; a check-in stays pending until answered, and only one exists per week | M6a | cc:todo |
| M6c | [lane:gate] App: goal setup (goal, target weight, speed with its warning, macro style) with the estimate statement; targets on the Log totals bar; the check-in card on Log and its three steps [tdd:required] | Component tests for the warning, the card's pending state and each step; by hand: Ivan completes a real check-in on a Monday and the new targets show on Log | M6b, M4b | cc:todo |

### M7 Copy and recipes (planned 2026-12-22)

| Task | Content | DoD | Depends | Status |
| --- | --- | --- | --- | --- |
| M7a | [lane:gate] API: copy chosen entries, or a whole day, to a set of dates; always adds; one undo for the whole copy [tdd:required] | Tests: the target days keep what they had; copies keep their time of day and their copied values; copying to five dates makes five sets; undo removes exactly what the copy made | M4a | cc:todo |
| M7b | [lane:gate] App: select entries on a day, "Copy to" with today, tomorrow and a multi-date picker; "Copy day to" in the day's menu; "Copy yesterday" on an empty day; undo [tdd:required] | Component tests for selection, the picker and undo; by hand: tomorrow is filled from today in three taps | M7a, M4b | cc:todo |
| M7c | [lane:gate] API: recipes from foods with gram amounts, a number of servings and an optional cooked weight; logged by servings or grams as one entry with copied values [tdd:required] | Tests: per-serving and per-gram values add up from the ingredients; editing or deleting a recipe leaves past entries unchanged; logging by grams is refused without a cooked weight | M4a | cc:todo |
| M7d | [lane:gate] App: the recipe editor in Library and logging a recipe from the add flow [tdd:required] | Component tests for the editor's totals and both ways of logging; a new recipe appears in the add flow at once | M7c, M4c | cc:todo |

### M8 Food database and the switch (planned 2026-12-22)

| Task | Content | DoD | Depends | Status |
| --- | --- | --- | --- | --- |
| M8a | [lane:gate] Open Food Facts: read its licence and reuse guidance again, answer ADR 0003's open question on sharing corrections back, and fix the credit's wording; then a tool that filters UK products with complete calories and macros from the export into their own table. The download is a 0.9 GB file and needs Ivan's go-ahead [tdd:required] | ADR 0003 has an addendum with the answer and its source; tests on a small made-up export: a product missing any of the four values is dropped, a non-UK product is dropped; the real run's counts and table size are in the build log and the table is under 200 MB | M4a | cc:todo |
| M8b | [lane:gate] API: one search over recents, own foods and the product table by name, in that order, with trigram matching; copy a product into own foods [tdd:required] | Tests: own foods and recents rank above products; a misspelt name still finds the product; on the full table locally the slowest of 100 searches is under 300 ms; a copied product is editable and the original unchanged | M8a | cc:todo |
| M8c | [lane:gate] App: search results labelled by source in the add flow; the Open Food Facts credit and link on the search screen and in Profile [tdd:required] | Component tests for the labels and the credit; by hand: a UK branded product is found by name in under a second on the phone | M8b, M4b | cc:todo |
| M8d | [lane:release] The switch: Ivan re-enters his own foods and recipes and logs one full week only in Macros [tdd:skip:manual-smoke] | Seven days in a row logged in Macros without opening the other app; what he missed is listed as follow-ups here, barcode scanning first | M8c, M7b, M7d, M6c, Hg | cc:todo |

---

## Open follow-ups (not scheduled)

- Before a second person uses the app: explicit consent for health-related data, a privacy policy and terms, a record of processing; revisit the single 1,500 kcal warning line (ADR 0004).
- Barcode scanning (Q18).
- Saving without a connection (Q5).
- From the review of M1a, M1b, M1e and M2a (2026-12-22), each for the row named:
  - M1f: the export now in `import/` covers a short time frame; the report needs at least the three months its row names.
  - M1c: the generator accepts three options that do nothing (a step on day 0, an empty list of removed days, a water event that never reaches its full offset); reject them before the filter's tests rely on them.
  - M2b: the engine-isolation check reads `.ts` files only and doesn't flag engine code importing its own `testing/` folder.
  - M2f: run `npm run typecheck` in CI (nothing else type-checks spec files) and lint with `--max-warnings 0`; ESLint 9 is marked unsupported by npm, and the move to 10 is one to make together with LiftBig.
  - M3a: Postgres `numeric` values arrive as text; convert them before the trend weight, which now refuses anything but a finite number.
  - M5b: an uploaded export is passed to the reader as bytes, so every failure arrives as one error type; a day the export holds as 0 is read as 0, not as missing, and the import decides what that means; the reader's messages stay out of error reports.
  - Hc or Hf: LiftBig's JSON logger for Cloud Run is not carried over yet.
  - Ha: the local database image is `postgres:15-alpine`, as LiftBig; create the Neon projects on a version it stands in for, or change the image.
  - `.gitignore`: a `*.xlsx` line would keep a copy of the export out of git wherever it is dropped.
- NestJS 12 and TypeORM 1 are out; Macros stays on LiftBig's majors (11 and 0.3) and moves when LiftBig does.

---

## Completed

<!-- Add tasks with cc:done or pm:approved here. -->

(none)

---

## Archive

<!-- Move older completed tasks here. -->

---

## Status Marker Legend

| Marker | Meaning |
|--------|---------|
| `pm:requested` | Requested work |
| `cc:todo` | Not started |
| `cc:wip` | In progress |
| `cc:done` | Done, awaiting confirmation |
| `pm:approved` | Confirmed complete |
| `blocked` | Blocked; include the reason next to the task |

Optional: task IDs (`T001:`), dependencies (`depends:T001`), parallel marker (`[P]`).

---

## Last Update

- **Updated at**: 2026-12-22 (M1a, M1b, M1e and M2a done, uncommitted; next M1c and M2b)
- **Last session owner**: Claude Code
- **Branch**: main
