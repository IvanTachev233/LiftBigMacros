# 0004. Goals, targets and the weekly check-in

- **Status:** Accepted (Ivan, 2026-12-26; the decisions are Ivan's, from the plan review of 2026-12-22. He accepted the wording on 2026-12-24 and settled the low line the same day, in [0006](0006-body-data-and-a-starting-expenditure-from-a-formula.md); he confirmed the three other warning lines on 2026-12-26)
- **Date:** 2026-12-22

## Context

The first plan had the app report expenditure and leave targets to the user. In the review Ivan asked for more (Q7): the app gives calorie and macro targets from a goal, and a weekly check-in suggests new target calories from how the week went. That makes the app a source of suggestions about how much to eat, which needs rules for what it may suggest and when.

## Options considered

### Option A — No targets from the app

- Pros: no advice, nothing to get wrong.
- Cons: Ivan would still need his current app for the part he uses every week.

### Option B — Targets from a goal, a warning on aggressive choices, a check-in that asks

- Pros: replaces the current app's weekly routine; the user stays in charge of every change; a thin week can't move the target.
- Cons: the app can suggest an unwise target if the user ignores the warning; targets are only as good as the estimate under them.

### Option C — The same, with hard limits on speed and calories

- Pros: the app can never suggest below a floor.
- Cons: it overrides an informed user's choice; any single floor is wrong for some people.

## Decision

Option B (Ivan, 2026-12-22).

- **Goal** (Q7): gain, lose or maintain, with a target weight and a speed in kg a week.
- **Target calories** (Q7, Q19): expenditure ± speed × 7,700 / 7, rounded to 25 kcal. The 7,700 kcal per kg figure (the "3,500 kcal per pound" rule) is a planning shortcut, not a law; the check-in corrects for it each week.
- **No hard limits** (Q19). A **warning** shows when the speed is chosen (Q23) if it means losing faster than 1% of body weight a week, gaining faster than 0.5%, or a target more than 25% below expenditure or under a low line: 1,500 kcal for a man and 1,200 for a woman (Ivan, 2026-12-24, record 0006; one figure of 1,500 before that). It names the line crossed and lets the user continue. The check-in repeats it only when a new suggestion crosses a line not already accepted.
- **Macro styles** (Q20): protein from trend weight, fat as a share of calories, carbs the remainder, rounded to 5 g, the same every day.

  | Style | Protein | Fat |
  | --- | --- | --- |
  | High carb | 2.0 g per kg | 20% of calories |
  | High protein | 2.4 g per kg | 25% |
  | High fat | 2.0 g per kg | 40% |
  | Custom | the user sets g per kg | the user sets % |

- **Weekly check-in** (Q21): a week starts on Monday. The check-in waits as a card on the Log tab and applies nothing by itself. It shows the week's days, where any can be marked partly logged (Q6), then progress against the goal, then suggested calories to accept or decline. It makes no suggestion when the estimate is holding or fewer than 4 days of the week are usable. At the target weight it proposes maintaining. A changed goal recalculates the targets at once.
- Targets are kept with the date they start, so past days show the target they had.

## Consequences

- The app needs a plain statement that its figures are estimates and not medical advice, shown where a goal is set.
- The warning thresholds are common coaching figures, not medical guidance. The low line is Ivan's choice (record 0006). The other three were chosen by Claude and confirmed by Ivan on 2026-12-26.
- The low line was one figure for everyone while no age, sex or height was collected. Record 0006 collects them and sets the line by sex.
- The check-in depends on the partly-logged mark being used; it is where the mark is offered each week.
- Declining a suggestion keeps the current targets until the next check-in or a change of goal.
- Coaching beyond this (changing targets by day of the week, automatic changes, reminders) is out of the MVP.
