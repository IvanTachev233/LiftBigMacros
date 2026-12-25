# LiftBig Macros: MVP plan

Draft of 2026-12-22, written by Claude for Ivan. Nothing here is built. The plan review is finished: every decision is recorded in § 2 and no question is open. Tracked in `Plans.md`.

## 1. What was asked

A food and weight tracker in LiftBig's design language, hosted on Google Cloud with a Neon database, on the `liftbig.co` domain. The MVP is quick tracking (copy foods to any day, copy a whole day, quick add, recipes), weight input, weight trend, and expenditure. **Expenditure is the highest priority.** Added in the review: goals, calorie and macro targets, and a weekly check-in.

## 2. Decisions (Ivan, 2026-12-22)

| # | Decision |
| --- | --- |
| Q1 | Built for Ivan alone, so that invited people can join later. No public sign-up. Consent and privacy texts are written before the second user. (Changed by ADR 0005, 2026-12-23: anyone can register.) |
| Q2 | The MVP is done when Ivan logs every day in Macros and no longer opens his current app. Both run side by side until then. |
| Q3 | Separate from LiftBig for good: own repo, login and database. Shared: the design and the infrastructure code. |
| Q4 | Same stack as LiftBig: NestJS, TypeORM, Postgres, Ionic and Angular. |
| Q5 | No offline saving in the MVP. The app opens offline and shows the last loaded day; saving needs a connection and says so. |
| Q6 | A day with at least one entry counts as logged. A day can be marked **partly logged**, which leaves it out of the calculations. The mark is also offered in the weekly check-in. Today doesn't count until it is over. |
| Q7 | **The app gives targets.** A goal (gain, lose or maintain), a target weight and a speed give the calorie target, using 7,700 kcal per kg (the "3,500 kcal per pound" rule) as a planning shortcut. Macro targets come from a chosen style: high protein, high carb, high fat or custom. A **weekly check-in** at the start of each week looks at the past week and suggests new target calories. |
| Q8 | The log is a timeline by time of day, with no meal names. A copy keeps the entry's time of day. |
| Q9 | Kilograms, grams and kilocalories only, in storage and on screen. |
| Q10 | `reference/` stays on disk and out of git (`.gitignore`). |
| Q11 | Ivan's history is imported from his current app's export: each day's scale weight as a weigh-in, each day's calories and macros as one quick-add entry. The export's own expenditure and trend columns are only compared against ours, not stored. The file lives in the git-ignored `import/`. |
| Q12 | Own foods and recents first. Then Open Food Facts' UK products in their own table, searched locally, with its credit and link shown in the app. Generic-food datasets are left out of the MVP. |
| Q13 | The engine is judged on generated histories with a known answer and on how well it predicts Ivan's own trend-weight change. Agreement with his current app is reported, not required; a gap above about 150 kcal on average over three months is looked into before any screen is built. |
| Q14 | Planning is public and lives here: `Plans.md` and `docs/` are committed, holding no secrets, personal data or material from the reference app. Decision records in `docs/adr/` from 0001, the build log in `docs/build-log.md`, product rules in `docs/spec.md`. `CLAUDE.md` files stay out of git. Separate from LiftBig's planning. |
| Q15 | An installable web app first; Android through Play later from the same code. (Changed by ADR 0007, 2026-12-25: native Android and iOS apps now, no installable web app.) |
| Q16 | Own accounts with LiftBig's mechanism (a code by email, sessions that refresh); only addresses on an allow-list can sign up. (Changed by ADR 0005, 2026-12-23: email and password, the code only to confirm and to reset, no allow-list.) |
| Q17 | A production and a staging Google Cloud project from the start, built from Vision's bootstrap and the shared modules. |
| Q18 | Barcode scanning is left out of the MVP; it is the first addition after the switch. |
| Q19 | **No hard limits on the goal.** Target calories = expenditure ± speed × 7,700 / 7. When the user chooses a speed, the app shows a **warning** if the choice is aggressive, and the user may keep it (thresholds in Q23). |
| Q20 | Macro styles: protein from trend weight, fat as a share of calories, carbs the remainder, rounded to 5 g, the same every day. High carb 2.0 g per kg and 20%; high protein 2.4 g per kg and 25%; high fat 2.0 g per kg and 40%; custom sets both. |
| Q21 | The weekly check-in: a week starts on Monday; it waits as a card on the Log tab and applies nothing by itself; the suggested calories are rounded to 25 kcal and accepted or declined; no suggestion when the estimate is holding or fewer than 4 days of the week are usable; at the target weight it proposes maintaining; a changed goal recalculates the targets at once. |
| Q22 | The estimate holds when more than 3 of the last 7 days have no usable intake, or fewer than 2 weigh-ins fall in the last 14 days. It starts from the imported history; a user without one types a starting figure. No age, sex or height is asked for until someone other than Ivan needs it. (Changed by ADR 0006, 2026-12-24: sex, age, height and activity level are asked for, and the estimate starts from a formula.) |
| Q23 | The speed warning shows when the choice means losing faster than 1% of body weight a week, gaining faster than 0.5%, or a calorie target more than 25% below expenditure or under 1,500 kcal. It names the line crossed and lets the user continue. The check-in repeats it only when a new suggestion crosses a line not already accepted. (Changed by ADR 0006, 2026-12-24: the low line is 1,500 kcal for a man and 1,200 for a woman.) |
| Q24 | One Cloud Run service per environment serves the built app and the API under `/api`, at `macros.liftbig.co` and `staging-macros.liftbig.co`. |
| Q25 | Layout: `api/`, `app/`, `infra/`, `.github/`, `docs/`. The expenditure engine is a folder inside the API that imports nothing from the framework or the database; only the API runs it. |
| Q26 | The import can be run again with each new export. It refreshes imported weigh-ins and imported day totals and never touches a day with entries logged in Macros. Until the switch, Ivan logs in his current app and feeds Macros by export. |
| Q27 | A nightly job dumps the production database to a private Cloud Storage bucket, kept 30 days. |
| Q28 | Operations reuse LiftBig's: the same Sentry account with a new project (no food or weight values in reports), the same mail provider with a `liftbig.co` sender, alerts through the shared monitoring module, `europe-west1` and LiftBig's Neon region. Staging starts empty, never receives production data, and writes sign-in codes to its log. |
| Q29 | A copy always adds, never replaces. Entries or a whole day go to today, tomorrow or any set of dates, past or future, keeping their time of day. A new entry takes the current time, which can be changed. One weigh-in per day; a second replaces the first. Every add, copy and delete can be undone from a short notice. |
| Q30 | A recipe is foods with gram amounts and a number of servings, with an optional cooked weight for logging by grams. It is one log entry holding a copy of its values; editing the recipe changes only future logs. |
| Q31 | An own food is entered per 100 g, or per serving with the serving's weight, and stored per 100 g with named servings. Editing changes only future logs. A database product can be copied into own foods to correct it. |
| Q32 | Four tabs: Log, Trends, Library (foods and recipes), Profile. LiftBig's theme files and shared components are copied in with a note of their source commit; dark and light themes both ship. Protein, fat and carbs get new colour tokens checked for contrast in both themes. |
| Q33 | Phase order as in § 9: the engine first, then the skeleton with hosting alongside, weigh-ins, the food log core, expenditure in the app with the repeatable import (live from here), goal and check-in, copy and recipes, food search, then the switch. What needs calendar weeks to judge goes first. |
| Q34 | Four decision records in `docs/adr/`, written before any code: (1) product, repository, hosting and accounts; (2) the expenditure method and how it is judged; (3) food data and the Open Food Facts terms; (4) goals, targets and the weekly check-in. The other answers go in `docs/spec.md` as product rules. |

## 3. What was read

- **`reference/` screenshots (15):** the app Ivan uses now. A food log on a timeline by hour with a running kcal / P / F / C header and a week strip; a dashboard of small cards; detail charts for scale weight, trend weight and expenditure with range buttons (1W to All); a weekly check-in with a countdown and a week of daily targets; a shortcuts sheet.
- **`reference/expenditrue-reference.html`:** the vendor's article on its third expenditure algorithm. It explains the principles and the behaviour, and says the method itself is not published. So Macros has its own method (§ 5).
- **LiftBig:** its decisions on Cloud Run, a project and database per product and environment, `liftbig.co` hostnames, build once and promote, and OpenTofu with shared modules; its theme and design handoff.

Facts checked on 2026-12-22:

- **Neon Free:** 100 projects; per project 100 CU-hours a month, 1 GB of storage, scale to zero after 5 minutes, a 6-hour restore window.
- **Cloud Run domain mapping:** still Preview, available in `europe-west1`, maps a whole host, Google-managed certificate.
- **Open Food Facts:** 203,379 UK products; no UK-only file (the full CSV is about 0.9 GB compressed, filtered locally); an estimated 35 to 80 MB for the columns needed. 10 searches a minute per IP, so it can't back a search field directly. Database under ODbL: credit and link in the app, share corrections back, and its docs say not to mix it with other product data. How many UK products have complete macros: not found.
- **Generic foods:** UK CoFID 2021, about 2,900 foods, Open Government Licence. USDA FoodData Central, public domain.
- **The current app's export:** one spreadsheet of daily scale weight, trend weight, expenditure, calories and macros for a chosen time frame (vendor's help pages). The file type and a per-entry food export are only third-party reports. Own foods and recipes can't be exported as files, so they are re-entered by hand.
- **GitHub:** required reviewers on the Free plan exist only for public repositories. This repository is public.

## 4. MVP scope

| Area | What |
| --- | --- |
| Weight | A weigh-in for any day (one per day, kg); list and edit; scale-weight and trend-weight chart |
| Expenditure | Daily estimate with a range, a "holding" state when data is too thin, chart with 1W / 1M / 3M / 6M / 1Y / All; energy balance |
| Goal and targets | Goal, target weight and speed give target calories; a macro style gives protein, fat and carbs |
| Weekly check-in | At the start of a week: review the past week, mark partly logged days, see progress against the goal, accept or decline new target calories |
| Food log | A day on a timeline with running kcal / P / F / C against the targets; add, edit amount, delete; the partly-logged mark |
| Quick add | Calories, optional protein, fat, carbs, optional name |
| Foods | Own foods (per 100 g, with named servings); recent and frequent foods first; then search of UK products |
| Copy | Select entries, copy to today, tomorrow or any set of dates; copy a whole day to any dates; "copy yesterday" on an empty day |
| Recipes | Combine foods with amounts, set the number of servings, log a serving count or grams |
| Account | Sign in (invited addresses only), export all data, delete the account; a nightly backup of the database |
| Import | Ivan's history from his current app's export, repeatable until the switch |

Out, for later: barcode scanning (first after the switch), photo or text logging, micronutrients, body-fat and step tracking, habit cards, offline saving, other units, generic-food datasets, a shared LiftBig login, public sign-up (changed by ADR 0005: anyone can register), Android through Play (changed by ADR 0007: native Android and iOS apps are in).

## 5. Expenditure: the proposed method

**Principle.** Body weight changes by the energy eaten minus the energy spent. With intake and weight both known, expenditure is the unknown that makes them agree. The difficulty is noise: scale weight moves by a kilogram on water alone.

**Inputs per calendar day:** scale weight (may be missing), intake in kcal (missing, or left out because the day is marked partly logged).

**Model** (a two-value state filter, run over the whole history each time):

- Two hidden values per day: true weight `W` (kg) and expenditure `E` (kcal).
- `W` tomorrow = `W` today + (intake − `E`) / 7700. The same 7,700 kcal per kg for gaining and losing: the article shows that unequal values push the estimate upward over time.
- `E` tomorrow = `E` today plus a small random drift, so it follows real changes but not daily noise.
- A weigh-in is `W` plus water noise. A day without a weigh-in is simply predicted.
- A day without intake uses the average of recently logged days, with extra uncertainty, so a few missed days widen the range and don't break the estimate.
- A weigh-in far from what was predicted (a salty meal, a "whoosh") is given less weight.

**Outputs per day:** the expenditure estimate, its range (from the filter's own uncertainty), and trend weight.

**Rules** (Q6, Q22):

- **Holding:** when more than 3 of the last 7 days have no usable intake, or fewer than 2 weigh-ins fall in the last 14 days, the estimate stops moving and is shown as holding.
- **Start:** from the imported history; without one, from a figure the user types.
- **Trend weight** is a time-aware exponential smoothing of scale weight alone, so it works with no food logged and is easy to explain.
- Nothing is stored: estimates are recomputed from the log on each read, and the response names the algorithm version.

**How it is proven before any screen exists.** The engine is a pure TypeScript module with no dependencies. Proposed targets, to be set for real from the first runs:

| Case | Target |
| --- | --- |
| Constant 2500 kcal, weight noise ±1 kg, 120 days | after day 28: average error under 100 kcal, bias under 30 kcal |
| Step from 2500 to 2800 | within 150 kcal of the new value in 21 days |
| A 2 kg water drop over 3 days, nothing else changed | estimate moves less than 150 kcal |
| Half the intake days deleted at random (10 seeds) | within 150 kcal of the full-data estimate |
| No weigh-ins for 10 days | holding, no jumps on return |
| A simple comparison method (average intake minus the weight slope over 3 weeks) | the filter is steadier day to day and no slower |
| Ivan's history: forecast of trend-weight change over the following weeks | error target set from the first run |
| Ivan's history: difference from his current app's figure | reported; above about 150 kcal on average, looked into |

## 6. Goal, targets and the weekly check-in

Decided in Q7 and Q19 to Q21.

- **Calorie target** = expenditure ± speed × 7,700 / 7. Losing 0.5 kg a week is a deficit of 550 kcal a day; maintaining is expenditure itself. Nothing is capped: an aggressive speed gets a warning at the moment it is chosen (Q19), and the user decides.
- **Macro targets** from the style (Q20): protein from trend weight, fat as a share of calories, carbs the remainder; "custom" sets both. The same targets every day of the week.
- **Weekly check-in** (Q21), pending from Monday until done:
  1. The past week's days, each showing logged, partly logged or empty; any can be marked partly logged.
  2. Progress: trend-weight change against the planned change, average intake against the target, expenditure now.
  3. A suggested calorie target from the current expenditure and the goal, which Ivan accepts or declines. Macros follow from the style.
- Targets are kept with the date they start, so past days show the target they had.
- The 7,700 figure is a planning shortcut, as Ivan notes. The check-in corrects for it each week from what actually happened.

## 7. Design

Same tokens, fonts and principles as LiftBig ("Graphite + Signal"): one accent, numbers as the hero in the condensed face, bottom tabs, no floating button, bottom sheets, 44 px targets, 4.5:1 contrast, dark default with a light theme.

- **Tabs (Q32):** Log · Trends · Library (foods and recipes) · Profile. The check-in opens from a card on Log when it is due.
- **Log:** day title and week strip, a totals bar (kcal, P, F, C against targets), entries on a timeline, a search field pinned above the tab bar as the single primary action.
- **Trends:** cards for expenditure, weight trend and energy balance; each opens a full chart with the range buttons. Expenditure in the accent colour with a tinted range band; trend weight as the strong line over a muted scale-weight line.
- **New tokens needed:** chart series colours for protein, fat and carbs, checked for contrast and colour-blind separation in both themes.
- The reference app is a guide to what the screens do, not to how they look. Its names for things are not used.
- Charts: Chart.js through ng2-charts, as in LiftBig; versions looked up when the task starts.

## 8. Data model (outline)

- `users`, `sessions`: as LiftBig. An allow-list of addresses that may sign up. (Changed by ADR 0005: no allow-list.)
- `foods`: source (`user` or `off`), owner, name, brand, barcode, per 100 g: kcal, protein, fat, carbs, fibre. Open Food Facts rows in their own table. `food_servings`: label and grams.
- `recipes`, `recipe_ingredients`: food, amount; servings; optional cooked weight.
- `log_entries`: user, local date, time, kind (food, recipe, quick), the amount, and a **copy of the name and the kcal / P / F / C at the time of logging**. Editing a food later doesn't rewrite history, and copying an entry copies these values.
- `weigh_ins`: user, local date, kg; one per day.
- `day_flags`: partly logged.
- `goals`: kind, target weight, speed, macro style, from a date. `targets`: kcal, P, F, C from a date, and whether they came from a check-in. `check_ins`: week, suggested and accepted values.

Days are stored as calendar dates in the user's own day, never as timestamps. Everything is metric.

## 9. Phases

Order decided in Q33. The task rows are in `Plans.md`, the product rules in `docs/spec.md`, the reasons in `docs/adr/`.

| Phase | What | Done when |
| --- | --- | --- |
| M0 | Review rounds, decisions recorded, `reference/` out of git | No open question in § 10 |
| M1 | Expenditure engine as a tested module, with the comparison method and a run on Ivan's export | The § 5 table passes with agreed numbers; Ivan has read the report |
| M2 | Repo skeleton: API and app with LiftBig's theme, sign-in, CI, local Docker stack | Sign in locally; lint, tests and build green in CI |
| H | Alongside M2 to M5, done by M5. Hosting: both projects, OpenTofu, Neon, pipeline, domain, nightly backup, export and delete | The app is served on its `liftbig.co` host from the pipeline, promoted from staging |
| M3 | Weigh-ins and the weight trend chart | A weigh-in entered on the phone shows on the chart |
| M4 | Food log core: own foods, quick add, day view, recents, partly-logged mark | A full day logged in under two minutes from recents |
| M5 | Expenditure in the app: endpoint, chart with range and holding, energy balance, the repeatable import | Live on `macros.liftbig.co`: Ivan's export shows an estimate; holding appears when data is removed |
| M6 | Goal, targets and the weekly check-in | A goal gives targets; a check-in suggests new calories from a week of data |
| M7 | Copy entries, copy day, recipes | Tomorrow filled from today in three taps; a recipe logged by serving |
| M8 | Food database search, then the switch | A UK branded product found by name in under a second; Ivan logs only in Macros |

H needs Ivan's manual steps (projects, DNS, secrets), so it starts alongside M2.

## 10. Open questions

None. Closed on 2026-12-22 with Q34.

## 11. Privacy

Weight and food logs are health-related data, a special category under UK and EU GDPR. Before anyone but Ivan uses it (Q1): explicit consent at sign-up, a privacy policy and terms, a record of processing. Export and deletion are in the MVP. Because the app now suggests calorie targets, it also needs a plain statement that these are estimates and not medical advice. It warns about aggressive goals and does not block them (Q19). Error reports must carry no food or weight values. (draft — Ivan to confirm)

## 12. Costs (estimates, not checked against price pages)

Cloud Run scales to zero and should stay within the free tier at this use; Neon Free is $0; the registry costs cents; the domain exists. About $0 to $2 a month.

## 13. Risks

- **The estimate needs weeks of honest data.** The partly-logged mark, the check-in's weekly review and the import are the mitigations.
- **Targets built on a wrong estimate are wrong targets.** While the estimate is holding or its range is wide, the check-in should say so and not move the target.
- **The first days of a diet change** move water, which reads as a false expenditure change. The filter dampens it; the M1 tests measure how well.
- **Food data quality** in a crowd-sourced database varies; the import drops products without complete macros, and entries stay editable as own foods.
- **Own foods and recipes can't be exported from the current app**, so the switch includes re-entering them.
- **Domain mapping is Preview**; the fallback is a load balancer, by DNS change only.
- **Two apps, one design:** the theme is copied at first and can drift. Extract a shared package when it does.
