# 0002. The expenditure method and how it is judged

- **Status:** Accepted (Ivan, 2026-12-24. The method was Claude's proposal, accepted by Ivan in outline in the plan review of 2026-12-22; he set or confirmed the targets on 2026-12-24 after the report of task M1f. How the estimate starts was changed by [0006](0006-body-data-and-a-starting-expenditure-from-a-formula.md))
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
- **Two rules beyond that**, added while building and kept by Ivan, 2026-12-24:
  - **The shift rule.** Less weight for an outlier can't deal with water that stays off, because every later weigh-in is just as far away. When 3 of the last 4 weigh-ins are more than 1.65 standard deviations from the prediction in the same direction, the weight is taken to have shifted: it restarts from the latest weigh-in, and expenditure goes back to where it was before the first of them. It cuts a typical water swing from about 500 to about 50 kcal, and it sometimes delays a real change. After a shift the weight restarts from a single weigh-in, which Ivan accepted for now.
  - **The cap.** One weigh-in moves the estimate by at most 70 kcal. It mainly matters after a gap, when the filter would otherwise lean hard on the first weigh-in back. Its value sits just under the 75 kcal the tests call a jump, so those tests don't show that the filter would do well without it; the week after a gap can still move 148 kcal in all.
  - Both count weigh-ins, not days. Whether they should count days is part of task M1i.
- **Holding** (Q22): the estimate stops moving when more than 3 of the last 7 days have no usable intake, or fewer than 2 weigh-ins fall in the last 14 days. The 7 days of intake end the day before the day estimated (Ivan, 2026-12-24; task M1h), because today's intake is never usable.
- **The range and three states** (Ivan, 2026-12-24, as in the app he uses now). Every day's estimate comes with a range, the one meant to hold true expenditure on 9 days out of 10, and the range is shown in every state. The state says how far the figure can be trusted:
  - **On pause:** the estimate is holding. It doesn't move, and waits for more data.
  - **Updating:** there is enough data for the estimate to move, but the range is still wide.
  - **Confident:** the range is narrow enough to set calories by. Even then the figure may still be on its way to a new value, which is why the range stays.

  The width of range that divides updating from confident is not part of this record. Task M5a measures the widths on the generated histories and on Ivan's own and proposes the number to him, and `docs/spec.md` holds it.
- **Start** (Q22): from the imported history; a user without one types a starting figure. No age, sex or height.
- **Trend weight** is a time-aware exponential smoothing of scale weight alone.
- **Nothing is stored:** estimates are recomputed from the log on each read, and the response names the algorithm version.

**How it is judged** (Q13): on generated histories with a known answer, and on how well it forecasts Ivan's own trend-weight change. Agreement with his current app is reported, not required; a gap above about 150 kcal on average over three months is looked into before any screen is built. Starting targets:

| Case | Target |
| --- | --- |
| Constant 2,500 kcal, weight noise ±1 kg, 120 days | after day 28: average error under 100 kcal, bias under 30 kcal |
| Step from 2,500 to 2,800 | within 150 kcal of the new value in 21 days |
| A 2 kg water drop over 3 days, nothing else changed (10 seeds) | estimate moves less than 150 kcal in the middle history and less than 300 in the worst (Ivan, 2026-12-24) |
| Half the intake days deleted at random (10 seeds) | within 240 kcal of the full-data estimate (Ivan, 2026-12-24; 225 until task M1h, see below) |
| One weigh-in 7 kg too high or too low | estimate moves less than 75 kcal (Ivan, 2026-12-24) |
| No weigh-ins for 10 days | the estimate stays still, and there is no jump on return (reworded by Ivan, 2026-12-24: Q22's holding flag turns on only after 13 days without a weigh-in) |
| Against Option B | steadier day to day, and no slower to a step in the middle one of 100 single histories (Ivan, 2026-12-24) |

The numbers without a name were Claude's first guesses. Ivan confirmed them on 2026-12-24 as the tests read them: each statistic as named in its test, every history started 300 kcal off the truth, and the step read on the mean estimate of 100 histories. In single histories 56 to 62 of 100 are within 150 kcal of the step at 21 days, and 87 at 28. A target the engine can't meet is reported with the measured value, and Ivan decides whether the target or the engine changes.

Not covered yet: with weigh-ins on about 3 days in 7 the step is 185 to 193 kcal short at 21 days, and no test holds the filter to anything there. Task M1i adds the test (Ivan, 2026-12-24).

What the four rows marked as Ivan's replaced, and what was measured (2026-12-24, on generated histories started 300 kcal too high and too low):

- **Water:** the first target, under 150 kcal on every one of the 10 histories, measured 296 in the worst and 105 in the middle one. The limit of 300 sits just above what was measured, so it records what the filter does and does not show that it is good: in the worst history the estimate is 150 kcal or more off for 41 days.
- **Half the intake:** the first target of 150 measured 178 and 207. The distance comes from the rule of Q22, which holds the estimate while intake is missing; the limit of 225 is likewise set above what was measured.
- **One wild weigh-in:** the row is new here. Claude's first limit in the tests was 50 and measured 50.3.
- **No slower to a step:** on the mean estimate of 100 histories the filter is slower, 20 days against Option B's 10. In single histories it is faster, a median of 22 days against 59, because Option B's estimate rarely stays within 150 kcal once it gets there. A person lives one history, so the single histories are the reading.

Measured again after tasks M1h and M1i (2026-12-24, algorithm version `filter-2`):

- **Half the intake was missed again, and its limit is now 240.** With the intake window ending the day before, the worst of the 10 histories measures 195 kcal started too high and 233 started too low, against the limit of 225 set earlier the same day. Over 100 histories the mean hardly moved, from 94 to 92 kcal and from 97 to 96, while the worst rose from 312 to 359 and from 261 to 266. Ivan raised the limit to 240 (2026-12-24) and left the filter as it is. The new limit again sits just above what was measured, so it records what the filter does and does not show that it is good.
- **One wild weigh-in was tested from one start only.** Started 300 kcal too high, the worst of 20 histories moves 50 kcal. Started 300 kcal too low it moves 185, in 1 case of 40, and it did so before M1h too: the wrong weigh-in changes when the shift rule acts. No test holds this. (open — Ivan)
- **Sparse weigh-ins now have a test.** With weigh-ins on about 3 days in 7, the mean estimate of 100 histories is 137 and 138 kcal from the new value 28 days after the step, and the test holds it under 150. In single histories 65 and 63 of 100 are within 150 kcal by then, against 87 with a weigh-in every day. (draft — Ivan to confirm)
- **Both rules were tried counting days:** the cap allowing 70 kcal for each day since the last weigh-in, and the shift rule needing its 3 weigh-ins within 4 days, which sparse weigh-ins seldom give it. (reading: draft — Ivan to confirm) With a weigh-in every day that changes nothing. The cap counting days helps on sparse weigh-ins, where the error on constant expenditure falls from 63 to 59 kcal and from 71 to 60, but it misses the target for the return from a gap, at 103 and 105 kcal against 75, a limit that is itself a draft. The shift rule counting days brings the sparse step to 125 and 122 kcal, but about doubles what 2 kg of water does on sparse weigh-ins: 368 and 317 kcal in the middle history, against 207 and 151. In the worst of 100 it does better, 469 and 437 against 504 and 506. Proposal: both rules keep counting weigh-ins. (draft — Ivan to confirm)

What task M5a measured for the width that makes an estimate confident (2026-12-25, `filter-2`, 200 histories in each row, half started too high and half too low; `npx ts-node src/expenditure/testing/range-widths.ts` in `api/` prints other widths):

| Case, with a range of at most 500 kcal | Median first confident day | Confident days within 150 kcal of the truth, started 300 kcal off | The same, started 600 kcal off |
| --- | --- | --- | --- |
| Constant expenditure | 24 | 96% | 93% |
| 10 days without a weigh-in | 24 | 96% | 92% |
| 2 kg of water | 24 | 92% | 88% |
| Weigh-ins on about 3 days in 7 | 36 to 38 | 96% | 88% |
| Half the intake missing | 52 to 54 | 90% | 85% |
| A step of 300 kcal | 24 | 75% | 71% |

- The width says how much was logged, not whether the figure is right. After a step it stays narrow while the estimate is still on its way, which is why the range is shown in every state.
- With everything logged the width settles at about 360 kcal, so a limit near that would rarely be met by someone who misses days. At 700 kcal an estimate is confident from day 16, but on constant expenditure started 600 kcal off only 86% of those days are within 150 kcal, against 93%.
- Decided: 500 kcal from low to high (Ivan, 2026-12-25).

## Consequences

- The engine is built and tested before any screen, as a module with no dependencies.
- Recomputing on each read means a change of algorithm changes past values too. The version in the response makes that visible; storing daily estimates can be added if it matters.
- The first days of a diet change move water, which the filter can only dampen. A better model of it is a later improvement, measured with the same tests.
- A half-logged day that isn't marked pulls the estimate down. The weekly check-in's review of the week is the guard (record 0004).
- Ivan's history is personal data: the export and any report with his figures stay in the git-ignored `import/`.
