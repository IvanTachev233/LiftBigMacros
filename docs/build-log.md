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

## 2026-12-22 — Plan, review and task rows (M0)
**Did:** Wrote `docs/macros-plan.md` from the reference screenshots, the saved expenditure article and LiftBig's hosting decisions. Reviewed it with Ivan in four rounds, 34 questions, all recorded in the plan's § 2. Wrote four decision records (`docs/adr/0001` to `0004`, Proposed), `docs/spec.md`, 40 task rows in `Plans.md` for M1 to M8 and H, and a `.gitignore` that keeps `reference/` and `import/` out of this public repository. Nothing built. Uncommitted.
**Decision:** Ivan's, in the review: a separate product for himself first, on LiftBig's stack; an installable web app; one service per environment on `macros.liftbig.co`; two Google Cloud projects; own foods and then Open Food Facts' UK products; goals, targets and a weekly check-in in the MVP, with a warning on aggressive speeds and no hard limits; the engine built and judged first. Claude's: the two-value filter as the expenditure method, its test numbers, the four warning lines and the macro styles' figures, which Ivan accepted as starting points (draft — Ivan to confirm)
**Problem:** The article explains the reference app's principles and withholds its method, so there is nothing to follow. Open Food Facts allows 10 searches a minute, so it can't back a search field directly. The current app can't export own foods or recipes as files.
**Fix:** An own method with measurable targets, compared against the current app's figures from its export. A local copy of Open Food Facts' UK products. Own foods and recipes are re-entered by hand at the switch.
**Learned:** none yet (draft — Ivan to confirm)
**Next:** M1a (the engine's package and history generator). Ivan: put an export from the current app in `import/` for M1e, and read the four records. Ha's runbook can be written alongside.
