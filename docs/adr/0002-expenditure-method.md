# 0002. The expenditure method and how it is judged

- **Status:** Proposed (the method is Claude's proposal, accepted by Ivan in outline in the plan review of 2026-12-22; the numbers are confirmed in task M1f)
- **Date:** 2026-12-22

## Context

Expenditure is the product's highest priority: from daily scale weight and logged food, estimate how much energy the user spends each day. Body weight changes by energy eaten minus energy spent, so with both known, expenditure is the unknown that makes them agree. The difficulty is noise. Scale weight moves by a kilogram on water alone, and food logs have gaps.

The app Ivan uses now publishes the principles and the behaviour of its algorithm, and says its method is not published. So there is nothing to copy; the published behaviour can only serve as a yardstick. Nobody can measure Ivan's true expenditure, so "accurate" needs an agreed test (Q13).

## Options considered

### Option A — A two-value state filter over the whole history

Two hidden values per day, true weight and expenditure. Weight tomorrow is weight today plus (intake − expenditure) / 7,700; expenditure drifts slowly; a weigh-in is true weight plus water noise.

- Pros: missing weigh-ins and missing intake are handled by the same mechanism; it yields a range for free; one drift setting trades steadiness against speed; pure arithmetic, easy to test.
- Cons: three settings to tune (drift, water noise, how much to distrust an outlier); harder to explain than an average.

### Option B — A moving window: average intake minus the weight slope × 7,700

- Pros: two lines of arithmetic; easy to explain.
- Cons: a short window is noisy and a long one is slow; no principled answer for missing days; no range.

### Option C — A formula from body data (age, sex, height, activity level)

- Pros: an answer on day one.
- Cons: a population average, not the user's own figure; collects personal details the product otherwise doesn't need.

## Decision

Option A, with Option B built as the comparison it must beat, and Option C not used.

- **Energy density:** 7,700 kcal per kg, the same for gaining and losing. Unequal values push the estimate upward over time.
- **A usable day** (Q6): at least one entry, not marked partly logged, and not today.
- **Missing intake:** the average of recently logged days, with extra uncertainty.
- **Outliers:** a weigh-in far from the prediction is given less weight.
- **Holding** (Q22): the estimate stops moving when more than 3 of the last 7 days have no usable intake, or fewer than 2 weigh-ins fall in the last 14 days.
- **Start** (Q22): from the imported history; a user without one types a starting figure. No age, sex or height.
- **Trend weight** is a time-aware exponential smoothing of scale weight alone.
- **Nothing is stored:** estimates are recomputed from the log on each read, and the response names the algorithm version.

**How it is judged** (Q13): on generated histories with a known answer, and on how well it forecasts Ivan's own trend-weight change. Agreement with his current app is reported, not required; a gap above about 150 kcal on average over three months is looked into before any screen is built. Starting targets:

| Case | Target |
| --- | --- |
| Constant 2,500 kcal, weight noise ±1 kg, 120 days | after day 28: average error under 100 kcal, bias under 30 kcal |
| Step from 2,500 to 2,800 | within 150 kcal of the new value in 21 days |
| A 2 kg water drop over 3 days, nothing else changed | estimate moves less than 150 kcal |
| Half the intake days deleted at random (10 seeds) | within 150 kcal of the full-data estimate |
| No weigh-ins for 10 days | holding, no jump on return |
| Against Option B | steadier day to day and no slower to a step |

These numbers are Claude's first guesses. A target the engine can't meet is reported with the measured value, and Ivan decides whether the target or the engine changes. (draft — Ivan to confirm)

## Consequences

- The engine is built and tested before any screen, as a module with no dependencies.
- Recomputing on each read means a change of algorithm changes past values too. The version in the response makes that visible; storing daily estimates can be added if it matters.
- The first days of a diet change move water, which the filter can only dampen. A better model of it is a later improvement, measured with the same tests.
- A half-logged day that isn't marked pulls the estimate down. The weekly check-in's review of the week is the guard (record 0004).
- Ivan's history is personal data: the export and any report with his figures stay in the git-ignored `import/`.
