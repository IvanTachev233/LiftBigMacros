---
_harness_template: "Plans.md.template"
_harness_version: "5.16.0"
---

# Plans.md - Task Tracking

> **Project**: LiftBig Macros
> **Last updated**: 2026-12-23 (M2e, M2g, M3a and M4a done and M2f built, all uncommitted; M2f closes on the first pull request. M1c, M1d, M1f and Ha wait for Ivan. Everything finished earlier is on `main`, the reader and the report since pull request 7)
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
| M0b | [lane:gate] Plan review with Ivan in rounds, every decision recorded in `docs/macros-plan.md` § 2; `.gitignore` keeps `reference/` and `import/` out of the public repository [tdd:skip:docs-only] | § 10 "Open questions" of the plan is empty; `git status` doesn't list `reference/` | M0a | cc:done (2026-12-22: Q1 to Q34 in the plan's § 2, § 10 empty; `.gitignore` written and `git status` no longer lists `reference/`) |
| M0c | [lane:gate] Task rows for M1 to M8 and H in this file, each with a checkable DoD; decision records and the spec written where M0b places them [tdd:skip:docs-only] | Rows cover every item of the plan's § 4; M1's targets are numbers | M0b | cc:done (2026-12-22: 40 rows below; `docs/adr/0001` to `0004`, all Proposed, with the index; `docs/spec.md` § Macros MVP; `docs/build-log.md`. The rules and numbers that are Claude's and not from the review are marked for Ivan to confirm) |

### How the rows below work

Order (Q33): M1, then M2 with H alongside, M3, M4, M5 (live from here), M6, M7, M8. Product rules are in `docs/spec.md`; the reasons are in `docs/adr/`. Each task first looks up the current docs of the libraries and services it touches (Context7) and names the versions it used. Ivan commits; a task is `cc:done` with its changes uncommitted.

Facts checked while planning (2026-12-22): NestJS's `@nestjs/serve-static` answers every path that no controller handles with `index.html`; Angular 20's `ng add @angular/pwa` adds the service worker, the manifest, icons and `ngsw-config.json`; Neon supports the `pg_trgm` extension and `pg_dump` over an unpooled connection string; a Cloud Run job is run on a schedule by a Cloud Scheduler HTTP call to its `:run` address; LiftBig's shared modules are at tag `infra-modules-v2`; LiftBig runs Node 24.

### M1 Expenditure engine (planned 2026-12-22)

A module with no dependencies in `api/src/expenditure/`, proven on generated histories before any screen exists (ADR 0002). A target the engine can't meet is reported with the measured value; the test is not loosened without Ivan.

| Task | Content | DoD | Depends | Status |
| --- | --- | --- | --- | --- |
| M1a | [lane:gate] `api/` as a bare TypeScript package (strict, eslint, Jest, Node from `.nvmrc`), and a generator of histories with a seed: a true expenditure series, intake, true weight by (intake − expenditure) / 7,700, scale weight with noise, days removed on request [tdd:required] | `npm test` and `npm run lint` pass in `api/`; the same seed gives the same history; in a 120-day history the true weight's change equals the summed (intake − expenditure) / 7,700 to 0.001 kg | M0c | cc:done (2026-12-22: `api/` on LiftBig's tool versions, TypeScript 5.9 strict, CommonJS; the generator in `api/src/expenditure/testing/` with the shared day type and date helpers in `day.ts`; 69 tests; the balance check holds to 1e-12 kg over 1,000 seeds. "±1 kg" is uniform noise (Ivan, 2026-12-22). The generator's option shapes are Claude's, draft — Ivan to confirm) |
| M1b | [lane:gate] Trend weight: time-aware exponential smoothing of scale weight alone, over gaps [tdd:required] | Tests: for a flat 75 kg with ±1 kg noise over 120 days, the largest distance of the trend from 75 kg after day 14 is under 0.35 kg in the median history and under 0.6 kg in the worst, over 100 seeds (Ivan, 2026-12-22; the first target, "spread under 0.35 kg", could not be met by any smoothing constant, measured 0.565 kg worst and 0.303 kg median); a 10-day gap gives no jump larger than the next weigh-in's difference; a history with one weigh-in returns that value | M1a | cc:done (2026-12-22: `api/src/expenditure/trend-weight.ts`, a 10-day time constant, which trails a steady change of 0.5 kg a week by 0.68 kg; 17 tests) |
| M1c | [lane:gate] The two-value filter per ADR 0002: missing weigh-ins, missing or unusable intake, less weight for outlying weigh-ins, the range, and the holding rule of Q22 [tdd:required] | Tests with the ADR's numbers: constant 2,500 with ±1 kg noise over 120 days, after day 28 average error under 100 kcal and bias under 30; a step to 2,800 within 150 kcal in 21 days; a 2 kg drop over 3 days moves it less than 150 kcal; half the intake days deleted (10 seeds) within 150 kcal of the full-data estimate; 10 days without weigh-ins holds with no jump on return; no result is ever `NaN` or negative | M1b | cc:wip (2026-12-23, waiting for Ivan: the filter is built in `api/src/expenditure/expenditure-filter.ts`. On generated histories, by the readings written in the tests (drafts): constant error 50 and 51 kcal, bias 7 and 9, and the step 135 and 130 kcal short at 21 days are met; the 2 kg water drop measures 295 against 150 and half the intake removed 178 and 207 against 150, so those tests are left failing. The 10-day row is tested as an estimate that stays still with Q22's flag off. The filter has two rules beyond ADR 0002, a shift rule and a cap. All figures: `npx ts-node src/expenditure/testing/compare-methods.ts` in `api/`) |
| M1d | [lane:gate] The comparison method (average intake minus the weight slope × 7,700 over 3 weeks) and two measures: average day-to-day change, and days to come within 150 kcal after a step [tdd:required] | A test shows the filter's day-to-day change is smaller than the comparison's on the constant case and its days-to-step no greater; both measures are printed by one script | M1c | cc:wip (2026-12-23, waiting for Ivan: `moving-window.ts`, the two measures and the script are built. The filter changes 21.8 kcal from day to day against the comparison's 70.6. Read on the mean of 100 histories it takes 20 days to come within 150 kcal of a step against the comparison's 10, so that test is left failing; read on single histories the median is 22 days against 59) |
| M1e | [lane:gate] Reader for Ivan's export in `import/` (the file type is found by looking at the real file; its library is looked up then): days with scale weight, calories, protein, fat, carbs, and the app's own expenditure and trend for comparison [tdd:required] | Tests on a small made-up file in the same layout: every column read, an empty cell is a missing value, a wrong layout fails with a message naming the column; no real data or file from `import/` is tracked by git | M1a, Ivan's export in `import/` | cc:done (2026-12-22: the export is an `.xlsx` workbook, read with `read-excel-file` 9.3 from its daily sheet, columns found by header; `api/src/history-import/`, 70 tests on a workbook built in the test from made-up values; the real export reads without error; `git ls-files import` is empty) |
| M1f | [lane:gate] Report on Ivan's history, written to `import/` and kept out of git: the forecast of trend-weight change over each following 2 and 4 weeks against what happened, and the difference from his current app's figure; final test numbers agreed [tdd:skip:spike-report] | Ivan has read the report; the average difference over the last three months is stated, and a gap above 150 kcal has a written cause; ADR 0002's targets are confirmed or changed by Ivan and the ADR is Accepted | M1c, M1d, M1e, M1g | cc:wip (2026-12-23: the report command is built, `npx ts-node src/history-report/run-history-report.ts <export> [folder]`, with 29 tests on made-up data. The report on the real history is in `import/`: at 2 and 4 weeks the filter forecasts the change of trend weight better than the comparison method and than the current app's figure; the difference from the app over the last three months is above 150 kcal and has a written cause. Waiting for Ivan to read it and to confirm or change ADR 0002's targets) |
| M1g | [lane:gate] Reader for the app's full export, added 2026-12-23: a workbook with one sheet per series, where M1e's has one sheet for everything. It reads scale weight, calories and macros, the app's own expenditure and trend, and the days marked partly logged, and returns the same days as M1e's reader with the partly-logged mark added. Which reader a file gets is decided by the sheets it has (draft — Ivan to confirm) [tdd:required] | Tests on a small made-up workbook in the same layout: every series is read and joined by date; a day absent from a sheet is a missing value; a date written as text (day/month/year) reads the same as a date cell; a missing sheet or column fails with a message naming it; M1e's file still reads as before; the real export reads without error; no real data or file from `import/` is tracked by git | M1e, Ivan's full export in `import/` | cc:done (2026-12-23: `readExport` reads both layouts, chosen by the sheets a file has; `partlyLogged` is true, false or, where the file doesn't say, null; 182 tests on made-up workbooks; the real full export reads without error; M1e's spec gained one line for the new field. The rules that are Claude's are marked in `export-reader.ts`, draft — Ivan to confirm) |

### M2 Skeleton (planned 2026-12-22)

| Task | Content | DoD | Depends | Status |
| --- | --- | --- | --- | --- |
| M2a | [lane:gate] NestJS in `api/` around the engine: config, global prefix `api`, `GET /api/health`, TypeORM with Postgres and migrations only (no schema sync), a local Postgres in `docker-compose.yml`, `.env.example` [tdd:required] | Unit and e2e tests pass against a database built from the migrations; a migration drift check exits clean; the engine folder imports nothing outside itself (a lint rule or test proves it) | M1a | cc:done (2026-12-22: NestJS 11 and TypeORM 0.3 as LiftBig; `synchronize` always off; 9 e2e tests on a database built by the migration runner; `migration:check` clean, and shown to exit 1 with a throwaway entity; `api/src/engine-isolation.spec.ts` proves the engine rule. No entity or migration exists yet: the first comes with M2b. Postgres on port 5434, on this machine only, and the API on 3100 (Ivan, 2026-12-22)) |
| M2b | [lane:gate] Sign-in copied from LiftBig (`liftbig-api/src/auth`, `email-codes`, `mail`): register with an email address and a password, a mailed code to confirm the address and to reset a forgotten password, log in with the password, sessions that refresh; no roles or coach invites; anyone can register (ADR 0005, Ivan 2026-12-23, in place of the code-only sign-in and the allow-list) [tdd:required] | Tests: register, confirm with the code and log in; a second registration of an address is refused; a wrong password and an unknown address get the same answer; an unconfirmed account can't log in and is sent a new code; a reset ends every earlier session and the old password stops working; refresh rotation and reuse detection as in LiftBig's specs; without a mail key the code goes to the log; no address appears in the repository | M2a | cc:done (2026-12-23: first built as a code-only sign-in with an allow-list, reworked the same day to LiftBig's password mechanism after Ivan's decision; `POST /api/auth/register`, `verify-email`, `resend-verification`, `forgot-password`, `reset-password`, `login`, `refresh`, `logout` and `GET /api/users/me`; the first migration, `Accounts`, generated again with the password hash; then two limits added at Ivan's word: five wrong passwords lock an account's login for 15 minutes, and 15 wrong code entries in 24 hours stop that kind of code for the account; 687 unit tests pass beside the seven open engine ones, 91 e2e tests, drift check clean. Beyond LiftBig and draft — Ivan to confirm: a password over 72 bytes is refused, login with an unknown address takes as long as with a known one, a failed query is logged without its values, and the numbers of the two limits) |
| M2c | [lane:gate] Ionic and Angular app in `app/` with LiftBig's theme (`src/theme`, fonts) and the shared components it needs, their source commit noted in `app/THEME_SOURCE.md`; four tabs (Log, Trends, Library, Profile) with empty pages; Login, Register, Check your email and Reset password screens (ADR 0005); the API at `/api` [tdd:required] | `npm run lint`, `npm test` and `npm run build` pass in `app/`; signing in locally lands on Log; dark and light themes both render; component styles stay within the budget | M2b | cc:done (2026-12-23: Angular 20.3 and Ionic 8.8 as LiftBig, the theme copied at the commit in `app/THEME_SOURCE.md`; the two code sign-in steps replaced the same day by LiftBig's four password screens; lint, 210 tests and the production build pass, 725 kB initial; in a browser against the real API: register, confirm with the code from the log, land on Log, a refresh after a 20-second token ran out, sign out, reset the password and log in with the new one, and the message for a locked login. `ng serve` on port 4300 and the wording and behaviour choices listed in the follow-ups are draft — Ivan to confirm. Angular 20 is out of support: see the follow-ups) |
| M2d | [lane:fast] Installable web app: service worker, manifest and icons; with no connection the app opens and says that saving isn't possible (Q5) [tdd:required] | A test covers the no-connection notice on a failed save; by hand in Chrome on Android: the production build offers "Install", opens from the home screen, and opens again in flight mode | M2c | cc:todo |
| M2e | [lane:gate] One image: a root `Dockerfile` builds the app and the API, and the API serves the built app beside `/api`; non-root user, `.dockerignore` [tdd:required] | e2e: `/api/health` is 200; `/` and `/trends` return the app's `index.html`; `/api/nope` returns a JSON 404, not the app; `docker compose up --build` serves all of it on one port | M2c | cc:done (2026-12-23: `ClientModule` serves the built app from `CLIENT_DIR` (by default `client` beside `dist`) for every path outside `/api`, with a content security policy and cache headers; the root `Dockerfile` builds both projects in stages, fails without the app's `index.html` and runs as the unprivileged `node` user; compose has an `app` service on 127.0.0.1:3200. 30 e2e tests. `docker compose up --build` checked on one port, and register, confirm and the tabs opened in a browser with no policy violation. Draft — Ivan to confirm: the policy's values, the cache times, the 404 for a missing path whose last part has a dot, port 3200, the name `CLIENT_DIR`, the restart policy, and starting without the app when its folder is missing) |
| M2f | [lane:gate] CI in `.github/workflows/`: for `api/` and `app/` lint, tests, build, the drift check, `npm audit` at high, a secret scan; one always-running `ci-ok` job; Dependabot for npm, actions and the Dockerfile; actions pinned by SHA [tdd:skip:ci-config] | Green on the first pull request; a deliberately failing test turns `ci-ok` red (shown once, then removed) | M2e | cc:wip (2026-12-23, built, waiting for the first pull request: `.github/workflows/ci.yml` with the jobs `changes`, `api`, `app` (from `app.yml`), `image`, `addresses`, `secrets` and `ci-ok`, two small scripts that fail a run with a skipped test, and `.github/dependabot.yml`; actions pinned by SHA; type check, `--max-warnings 0` and both audits included. Every command the jobs run passes locally except the unit tests with the seven open engine failures, so the API job and `ci-ok` stay red until Ivan decides M1c and M1d. Only GitHub can show: the runs themselves, the call to `app.yml`, the secret-scan action's settings, Dependabot accepting its file, and the deliberately failing test) |
| M2g | [lane:fast] Colour tokens for protein, fat and carbs in both themes, used by charts and the totals bar [tdd:required] | A test computes contrast: each colour at least 3:1 against `--surface` and `--bg` in both themes, and the three stay distinguishable under simulated red-green and blue-yellow colour blindness (the method and tool are named in the task) | M2c | cc:done (2026-12-23: `--macro-protein`, `--macro-fat` and `--macro-carbs` in `app/src/theme/_macro-colours.scss`, blue, violet and pink, each with a dark and a light value; the test reads the tokens from the page in both themes. Method: simulation by Machado, Oliveira and Fernandes (2009) at full severity on linear-light sRGB, difference as distance in OKLab × 100, at least 15 between every pair in normal vision and 8 under protanopia, deuteranopia and tritanopia, WCAG 2 contrast of at least 3:1; the tool is the test's own `colour.testing.ts`, which holds the published constants, and a second implementation of the same method gave the same results when the colours were picked. Lowest contrast 3.42, closest pair 11.1. Nothing uses the tokens yet; M4b and the charts will. Draft — Ivan to confirm: the six values, which macro has which hue, and the limits 15 and 8) |

### H Hosting (planned 2026-12-22)

Alongside M2 to M5; finished by M5d. Ivan's own steps are marked. Model: LiftBig's ADRs on hosting and Vision's `infra/`.

| Task | Content | DoD | Depends | Status |
| --- | --- | --- | --- | --- |
| Ha | [lane:release] Runbook `docs/runbooks/hosting.md` for Ivan's setup, then Ivan runs it: Google Cloud projects for production and staging (ids chosen there; they can't be renamed), billing and budgets, two Neon projects in LiftBig's region, GitHub environments with Ivan as reviewer for production [tdd:skip:external-console] | The runbook lists each step with what to check after it; both projects and both Neon projects exist; no id, address or billing detail that is private is written into the repository | M0c | cc:wip (2026-12-23: the runbook is written, 17 steps each with a check; Ivan to run it, choosing the Postgres version first) |
| Hb | [lane:gate] `infra/`: a bootstrap script from Vision's, and a root per environment using LiftBig's `service`, `github-ci` and `monitoring` modules by tag (the newest tag is checked then): the service, its runtime identity, secret containers without values, an image registry, the domain mapping, deploy and plan identities [tdd:skip:infra-as-code] | `tofu validate` passes in both roots; a read-only plan of each lists only additions; the bootstrap's dry run prints every command; shellcheck clean; no secret value, address or billing id in the code | Ha | cc:todo |
| Hc | [lane:gate] Pipeline as LiftBig's build once and promote: an image built once on `main`, deployed to staging by digest with a `/api/health` check, promoted to production from the `production` branch after Ivan's approval; OpenTofu plan on pull requests and apply on merge [tdd:skip:ci-config] | A merge to `main` deploys staging and the check passes; a merge to `production` waits for approval and then deploys the same digest; production never builds | Hb, M2f | cc:todo |
| Hd | [lane:release] Ivan: DNS records for `macros.liftbig.co` and `staging-macros.liftbig.co`, secret values (database address, token secret, mail key), public access to both services, the first deploys [tdd:skip:external-console] | Both hosts serve the app over HTTPS; on staging a registration is confirmed with the code read from the log; on production the code arrives by email | Hc | cc:todo |
| He | [lane:gate] Nightly backup: a scheduled job dumps the production database over an unpooled connection to a private bucket that deletes after 30 days; an alert when a run fails; the restore steps written down [tdd:skip:infra-as-code] | A dump made by the job is restored into a scratch database and every table's row count matches production's at dump time; the bucket refuses public access; a failed run raises the alert (shown once) | Hd | cc:todo |
| Hf | [lane:gate] Error tracking and alerts: a Sentry project for API and app with the environment named, reports stripped of food and weight values; an uptime check on a path that doesn't wake the database; the shared alert set [tdd:required] | A test proves a report built from a request carrying food and weight fields contains none of them; a test error from staging appears in Sentry as `staging`; the uptime check is green and its path runs no query | Hd | cc:todo |
| Hg | [lane:gate] Export and delete: the user downloads all their data as one file and can delete their account, from Profile [tdd:required] | Tests: the export holds every row the user owns across all tables and nothing of another user; after deletion no row of the user remains and their sessions stop working | M4a | cc:todo |

### M3 Weigh-ins and trend (planned 2026-12-22)

| Task | Content | DoD | Depends | Status |
| --- | --- | --- | --- | --- |
| M3a | [lane:gate] API: weigh-ins by calendar date, one per day with a second replacing the first, limits per the spec; a weight series with scale and trend for a date range [tdd:required] | Tests: two weigh-ins on one day leave one; out-of-range values are refused with a message; the series' trend equals the engine's for the same data; a user never sees another's rows | M2b, M1b | cc:done (2026-12-23: `PUT` and `DELETE /api/weigh-ins/:date`, `GET /api/weigh-ins` and `GET /api/weight-series`; table `weigh_in` with one row per user and date, saved in one insert-or-replace statement. The series has a row per day with the scale weight and the engine's trend, which is fed every earlier weigh-in. 31 e2e tests, among them six saves of one day at once and a trend compared with the engine's. Draft — Ivan to confirm: dates between 1900 and 2199; a series covers at most 7,320 days and without a start is the last 7,320 up to its end; with no bounds it runs from the first to the last weigh-in; the trend is sent unrounded; deleting a day without a weigh-in answers 404) |
| M3b | [lane:gate] App: a weigh-in sheet opened from Log and Trends, list with edit and delete with undo, the weight chart (scale and trend) with ranges 1W to All, the weight card on Trends [tdd:required] | Component tests for the sheet, undo and range switching; by hand on the phone: a weigh-in entered shows on the chart without reloading | M3a, M2c | cc:todo |

### M4 Food log core (planned 2026-12-22)

| Task | Content | DoD | Depends | Status |
| --- | --- | --- | --- | --- |
| M4a | [lane:gate] API: own foods with named servings; log entries with time of day and a copy of name, calories and macros; quick add; a day with its entries and totals; the partly-logged mark; recent and frequent foods [tdd:required] | Tests: editing or deleting a food leaves past entries and day totals unchanged; a food entered per serving is stored per 100 g and reads back the same; quick add with calories only works; a user never sees another's rows | M2b | cc:done (2026-12-23: foods at `/api/foods` with `recent` and `frequent`; entries at `POST /api/log-entries/food` and `/quick-add` with `PATCH` and `DELETE`; the day at `GET /api/days/:date` and its mark at `PUT /api/days/:date/partly-logged`; tables `own_food`, `own_food_serving`, `log_entry` and `log_day`. An entry stores its own per-100 g copy and its worked-out totals, so a day reads the same after its food is edited or deleted; a food's values are kept with the weight they were typed for and read back as typed. Logging a food locks it against a delete at the same moment. 64 e2e tests. The limits, decimal places, rounding and the 1,000-entry window for recent and frequent are in `docs/spec.md`, draft — Ivan to confirm) |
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

- Before production is opened to anyone but Ivan (anyone can register, ADR 0005): explicit consent for health-related data, a privacy policy and terms, a record of processing, and registration that records the acceptance as LiftBig's does; how production stays closed until then is open. Revisit the single 1,500 kcal warning line (ADR 0004).
- Barcode scanning (Q18).
- Saving without a connection (Q5).
- From the review of M1a, M1b, M1e and M2a (2026-12-22), each for the row named:
  - M1f: the first export in `import/` covered a short time frame. The full export (2026-12-23, read by M1g) covers the whole history; its last three months are logged less steadily than the long stretches before them, so the report states the difference for both.
  - M5b: the app has two export layouts (M1e's and M1g's); Ivan to say which one the import in Macros takes each week.
  - M8d: the full export also lists his own foods and recipes, which could be imported instead of re-entered; not planned.
  - ESLint 9 is marked unsupported by npm, and the move to 10 is one to make together with LiftBig.
  - M5b: an uploaded export is passed to the reader as bytes, so every failure arrives as one error type; a day the export holds as 0 is read as 0, not as missing, and the import decides what that means; the reader's messages stay out of error reports.
  - Hc or Hf: LiftBig's JSON logger for Cloud Run is not carried over yet.
  - Ha: the local database image is `postgres:15-alpine`, as LiftBig; create the Neon projects on a version it stands in for, or change the image. The runbook's step 3.1 puts the choice (15 or 18) before the projects are made.
- NestJS 12 and TypeORM 1 are out; Macros stays on LiftBig's majors (11 and 0.3) and moves when LiftBig does.
- Angular 20 is out of support by Angular's own table (22 is active, 21 in long-term support) and Ionic 9 is out. The app is on LiftBig's majors (Angular 20, Ionic 8) by the same rule, and its build tools carry 7 high and 3 critical advisories that only `npm audit --omit=dev` leaves out. Move both products together; `app/THEME_SOURCE.md` says how the copies are refreshed.
- From the run of 2026-12-23, for Ivan to decide before the row named can close:
  - M1c: the water target (295 against 150 on the worst of 10 histories; the middle history never moves 150, the worst is that far off for 41 days) and the half-intake target (178 and 207 against 150; with only Q22's intake condition taken out, in a scratch copy, 38 and 43). Options: change the reading, the target, Q22 or the filter.
  - M1c: the readings of the targets, each marked in the tests: the statistic of every row, the start 300 kcal off, the step as the mean of 100 histories (56 to 62 in 100 single histories are within 150 at 21 days, 87 at 28), and the 10-day row against Q22's wording (the flag turns on after 13 days without a weigh-in, not 10).
  - M1c: the two rules beyond ADR 0002. The shift rule cuts a typical water swing from about 500 to about 50 kcal and sometimes delays a real change; the cap of 70 kcal for one weigh-in sits just under the 75 kcal the tests call a jump, and the week after a gap can still move 148. Record both, and the settings, in ADR 0002 before it is Accepted.
  - M1c: Q22's 7-day window ends on the day estimated, so today always counts as a day without intake; whether the windows should end the day before.
  - M1c: with weigh-ins on about 3 days in 7 the step is 185 to 193 kcal short at 21 days; no test covers sparse weigh-ins yet. The cap and the shift rule count weigh-ins, not days.
  - M1c: the limit of 50 kcal for one wild weigh-in (Claude's) is missed at 50.3; after a shift the weight restarts from a single weigh-in.
  - M1d: whether "days to a step" is read on the mean of 100 histories (20 against the comparison's 10) or on single histories (median 22 against 59).
  - M1g: when a file has both layouts the short one wins and the partly-logged marks are dropped; a date twice on one sheet fails the whole read; the message for a file with neither layout names only the short layout's sheet.
  - M2b: with no mail key the code goes to the log in every environment, production included; make logging an explicit setting when the secrets are set (Hd). The mail provider's own error text is logged and could repeat an address.
  - M2b, as LiftBig, and weightier now that anyone can register: the password minimum is 6 characters; registering says whether an address has an account; someone can register another person's address first, and the owner can then neither register nor reset, because an unconfirmed account never expires and gets no reset mail; changing a password while signed in isn't built.
  - M2b, the two limits (2026-12-23; numbers draft — Ivan to confirm): they count per account, so anyone who knows an address can keep its login locked (5 wrong passwords, again every 15 minutes) and can block its "Forgot password" for up to 24 hours with 15 wrong codes; signed-in sessions keep working. A limit per network address would reduce this and isn't built. A locked answer shows that the address has an account.
  - M2b, from the review of the limits, for Ivan: the login limit slows guessing and doesn't end it (5 guesses per 15 minutes is about 480 a day on one account, with a 6-character minimum). The code cap can also block confirming a new account for up to 24 hours, and that account has no other way in. A locked account that isn't confirmed is told it can reset its password, but no reset mail is sent to an unconfirmed address. Kept code rows are removed only when the same account asks for another code of that kind; a periodic sweep would bound the table (Hf or a later task). Lock and cap times assume the API runs in UTC, as Cloud Run does.
  - M2b, from the review of the password sign-in (approved; these are for Ivan): anyone can have 5 confirmation mails an hour sent to an unconfirmed address, with no end; cap them or let unconfirmed accounts expire. The forgotten-password request takes longer for a confirmed account, and the code routes answer an existing account differently from an unknown address. The access token carries the address, so it sits in `localStorage` until sign-out.
  - M2c: from LiftBig's theme as copied: the light placeholder is 4.43:1 against the spec's 4.5:1 (pinned in the theme test as an exception), the session-ended alert's button is about 2.8:1 in light, the segment buttons are 38 px against 44 px, and the small header title can show together with the large one on a tab that can't scroll. Fix in LiftBig and copy again.
  - M2c: the refresh token is kept in `localStorage`, as LiftBig's web build does; two tabs that refresh at the same instant can end one session.
  - M2c, where the screens differ from LiftBig's (draft — Ivan to confirm): the address is never in the URL (kept in the tab's storage or the router's state); Check your email without an address goes to Login; login errors show under the form; no name field, role choice or acceptance boxes; passwords over 72 bytes are refused in the form; the fields are emptied on the way to Check your email; the two taglines and the message texts.
  - M2c, the messages for the two limits (draft — Ivan to confirm): "Too many wrong passwords. Try again in 15 min. You can also reset your password." and "Too many wrong codes. Try again in 5 h 10 min."; the reset link inside the sentence is smaller than 44 px, with "Forgot password?" above it opening the same screen.
- From the same run, for the row named:
  - M3b: the first screen that needs a signed-in user beyond `users/me`; open the tab pages only after the API has confirmed the session.
  - M5a: what a day with `partlyLogged: null` and a day with 0 calories count as; the report treats 0 as missing.
  - Hd: the database role must be able to create the `uuid-ossp` extension on first start, as LiftBig's does.
  - Hf: Nest logs an unexpected database error with its parameters, which is an address today and food and weight values later; log such errors without them.
  - There is no `.nvmrc` at the repository root; `app/.nvmrc` is LiftBig's (24).
- From the run of 2026-12-23 on M2e, M2f, M2g, M3a and M4a, for Ivan to decide:
  - M2f: CI can't be green before M1c and M1d are decided, because the seven open engine tests fail the API job. After that, make `ci-ok` a required check on `main`. Jobs run by changed paths, so a pull request that touches only the app or the docs shows a green `ci-ok` while the API tests are red on `main`. Dependabot will propose new majors of Angular, Ionic, NestJS and TypeORM although they move with LiftBig; ignore rules would stop that. The e2e tests run even after failing unit tests (draft).
  - M2e: the image sets no `NODE_ENV`, so it connects to the database without TLS and accepts the example `JWT_SECRET` unless the deploy sets both (Hd). The policy allows inline styles, which Ionic needs, and the image sends no `X-Content-Type-Options`, `Referrer-Policy` or HSTS header. A path such as `/.git/config` answers with the app's page, never a file. `docker compose up -d` now also builds and starts the app; `docker compose up -d postgres` starts the database alone. Compose passes no mail settings, so codes appear in the container's log.
  - M2g: under simulated blue-yellow colour blindness the light theme's protein blue is close to the success green (4.9), so the two must not be told apart by colour alone; in the dark theme neighbours in the bar differ little in lightness, which is worth a look on the phone in M4b.
  - M3a: future days are accepted, because the API doesn't know the user's today. A weigh-in mistyped far in the future ends a series without bounds there, so M3b should send the user's today as the end.
  - M4a: a very small serving can go over the limit per 100 g through label rounding, for example 5 g of protein in a 4.6 g scoop, and is refused. "Frequent" counts the last 1,000 foods logged, not all time. A quick add of 0 kcal makes a day count as logged with no intake (see M5a below). There is no cap on foods per user or entries per day, which matters once others register. Saving a food gives its servings new ids.
- From the same run, for the row named:
  - M3b: treat a 404 on deleting a weigh-in as done, since a retry after a lost answer gets one. For "All", leave the start out: a fixed early start is refused once the last weigh-in is more than 7,320 days after it.
  - M4b: recent and frequent foods carry no amount or serving last used; undo of a delete needs either a delete sent when the notice closes or a restore route, because a food edited or deleted since can't be logged again as it was; the week strip needs seven day requests or a summary route; an entry can't be moved to another day.
  - M5b: `weigh_in` needs a mark for typed or imported; imported day totals need their own table, since an entry needs a time; the import must apply the weigh-in limits itself, as only the HTTP layer checks them.
  - M7c: the check on `log_entry` lists the kinds it knows, so a recipe entry extends it in its own migration.
  - Hg: deleting an account while that user logs a food can deadlock or fail a foreign key.
  - Hd: set `NODE_ENV=production` and the secrets on the deploy; the image doesn't.
  - Only the first pull request can show whether the secret-scan action accepts `GITLEAKS_ENABLE_COMMENTS` and works without the checkout's token, and whether Dependabot groups one pull request per dependency type or per project.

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

- **Updated at**: 2026-12-23 (M2e, M2g, M3a and M4a done, M2f built, uncommitted; M1c, M1d, M1f, M2f and Ha waiting for Ivan; next M2d, M3b, M4b and M4c, then M5b, M7a, M7c, M7d and Hg)
- **Last session owner**: Claude Code
- **Branch**: main
