# Build log

A running log of what was built, the decisions made, the problems hit and how they were fixed. Newest entry at the top. Past entries are never rewritten or deleted; add a new entry instead. Architecture-level decisions also get a record in [adr/](adr/README.md).

This repository is public: no secrets, personal data or figures from anyone's real food and weight history in this file.

## Entry template

```markdown
## YYYY-MM-DD — <short title>
**Did:** one or two lines
**Decision:** what was chosen and why (or "none")
**Problem:** what went wrong (or "none")
**Fix:** how it was solved
**Learned:** one line
**Next:** next step or ticket
```

---

## 2026-12-22 — Engine package, trend weight, export reader and API skeleton (M1a, M1b, M1e, M2a)
**Did:** Created `api/`. M1a: the package on LiftBig's tool versions (Node 24, TypeScript 5.9 strict, ESLint 9, Jest 30) and a seeded generator of made-up histories in `src/expenditure/testing/`, with the shared day type and date helpers in `day.ts`. M1b: `trendWeight` in `src/expenditure/trend-weight.ts`. M1e: `readExport` in `src/history-import/`, which reads the current app's export (an `.xlsx` workbook) into one record per day, tested on a workbook the test builds from made-up values. M2a: a NestJS 11 app with the `api` prefix, `GET /api/health`, TypeORM 0.3 on Postgres with migrations only, a root `docker-compose.yml` and `.env.example` for a local database, e2e tests on a database built by the migration runner, and a test that the engine folder imports nothing outside itself. 206 unit tests and 9 e2e tests pass; lint, type check, build and `migration:check` are clean; `npm audit` reports nothing high. M1a was not in the request and was built first, because the other three depend on it. One worker per task, tests written and seen failing first, one independent review of the whole working tree at the end (approved; its two minor findings and three small ones fixed and re-checked). Uncommitted.
**Decision:** Ivan's: the trend's target for a flat 75 kg with ±1 kg noise is a largest distance after day 14 under 0.35 kg in the median history and under 0.6 kg in the worst, over 100 seeds, with the 10-day constant kept. Proposed by Claude and confirmed by Ivan the same day: LiftBig's major versions (NestJS 11, TypeORM 0.3, TypeScript 5.9, ESLint 9, CommonJS) and not the newer ones, so the two products move together; the trend as a time-weighted average of all weigh-ins so far, where a single weigh-in after a gap pulls less than in the textbook form; "±1 kg" read as uniform noise; in the export reader an empty cell is missing, a 0 stays 0 and the days come back in the file's order; Postgres published on this machine only, on port 5434, and the API on 3100, next to LiftBig's ports. Claude's, still open: `read-excel-file` for the export, with columns found by header name and a wrong layout reported as one error type naming the row and column; the root `.env` read by a few lines around Node's `util.parseEnv`; no switch that turns `synchronize` on; the generator's option shapes (draft — Ivan to confirm)
**Problem:** The trend's first target, "spread under 0.35 kg", could not be met: read as the largest distance from 75 kg, no smoothing constant from 5 to 1,000 days reached it on every seed (the 10-day constant measured 0.565 kg at worst and 0.303 kg in the median). The latest majors of the stack don't fit together yet: TypeScript 7 is ahead of what ts-jest and typescript-eslint accept, and NestJS 12 is ESM-only. A workbook with a cut-off XML part made the spreadsheet library throw a plain error past the reader's own error type (found in review). All workers shared one worktree, because the harness names it after the session.
**Fix:** The failing test was left failing and the measurements went to Ivan, who set the target above. Versions pinned to LiftBig's majors. The reader now turns any library failure into its own error type, with tests on a workbook cut in two places. Each worker was given its own files, and dependencies were installed once by the lead before the parallel work started.
**Learned:** A target written as one number needs its statistic named (median or worst, over how many histories) before a test can hold it (draft — Ivan to confirm)
**Next:** M1c (the expenditure filter) and M2b (users and sign-in), which can run side by side. Follow-ups from the review are listed under the backlog in `Plans.md`, each against the row it belongs to. Ivan: confirm the drafts above, and export a longer time frame into `import/` before M1f.

## 2026-12-22 — Plan, review and task rows (M0)
**Did:** Wrote `docs/macros-plan.md` from the reference screenshots, the saved expenditure article and LiftBig's hosting decisions. Reviewed it with Ivan in four rounds, 34 questions, all recorded in the plan's § 2. Wrote four decision records (`docs/adr/0001` to `0004`, Proposed), `docs/spec.md`, 40 task rows in `Plans.md` for M1 to M8 and H, and a `.gitignore` that keeps `reference/` and `import/` out of this public repository. Nothing built. Uncommitted.
**Decision:** Ivan's, in the review: a separate product for himself first, on LiftBig's stack; an installable web app; one service per environment on `macros.liftbig.co`; two Google Cloud projects; own foods and then Open Food Facts' UK products; goals, targets and a weekly check-in in the MVP, with a warning on aggressive speeds and no hard limits; the engine built and judged first. Claude's: the two-value filter as the expenditure method, its test numbers, the four warning lines and the macro styles' figures, which Ivan accepted as starting points (draft — Ivan to confirm)
**Problem:** The article explains the reference app's principles and withholds its method, so there is nothing to follow. Open Food Facts allows 10 searches a minute, so it can't back a search field directly. The current app can't export own foods or recipes as files.
**Fix:** An own method with measurable targets, compared against the current app's figures from its export. A local copy of Open Food Facts' UK products. Own foods and recipes are re-entered by hand at the switch.
**Learned:** none yet (draft — Ivan to confirm)
**Next:** M1a (the engine's package and history generator). Ivan: put an export from the current app in `import/` for M1e, and read the four records. Ha's runbook can be written alongside.
