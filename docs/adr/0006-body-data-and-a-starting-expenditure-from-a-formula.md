# 0006. Body data and a starting expenditure from a formula

- **Status:** Proposed (the decision is Ivan's, 2026-12-24. The choice of formula, the activity levels and the limits are Claude's and wait for his confirmation)
- **Date:** 2026-12-24

## Context

Records 0002 and 0004 were written for one user with years of history. The estimate started from the imported history, a user without one typed a starting figure, and the app asked for no age, sex or height (Q22). The goal warning for a low target was one figure, 1,500 kcal, for everyone, and record 0004 said to revisit it before a second person used the app.

Record 0005 then opened registration to anyone. A new user has no history to import and usually doesn't know their expenditure, so "type a starting figure" asks for the number the app exists to find. Ivan revisited the warning on 2026-12-24 and decided both points together.

## Options considered

### Option A — Keep it: a typed start, one warning line for everyone

- Pros: no more personal data than weight and food.
- Cons: a new user has to guess a figure; 1,500 kcal is too high a line for some people and too low for others.

### Option B — No body data; the warning line follows trend weight

- Pros: uses only what the app already holds; the line fits a small person and a large one.
- Cons: does nothing for the start; a figure per kg is still a rule of thumb.

### Option C — Ask for body data; start from a formula; the warning line follows sex

- Pros: anyone gets a starting estimate on the first day; the warning line is the one people know from other apps.
- Cons: more personal data to hold and protect; a formula is an average over many people and can be far from one person's figure; activity level is the user's own rating, and people tend to rate it high.

## Decision

Option C (Ivan, 2026-12-24).

- **What is asked:** sex, age, height and activity level, before the first estimate. Weight is the user's first weigh-in.
- **The starting expenditure** is "the basic formula" for sex, age, weight and activity level (Ivan). Claude reads that as the Mifflin-St Jeor equation times an activity factor. (draft — Ivan to confirm)
  - At rest: 10 × weight in kg + 6.25 × height in cm − 5 × age in years, plus 5 for a man or minus 161 for a woman.
  - Times the activity level:

    | Activity level | Factor |
    | --- | --- |
    | Mostly sitting | 1.2 |
    | Lightly active | 1.375 |
    | Moderately active | 1.55 |
    | Very active | 1.725 |
    | Extremely active | 1.9 |

  - Example: a man of 30, 180 cm and 80 kg, moderately active: 800 + 1,125 − 150 + 5 = 1,780 at rest, × 1.55 = 2,759 kcal.
- **The formula is only the start.** From the first day the estimate moves by intake and weight as record 0002 says, and body data never enters the filter. This replaces typing a starting figure, for every user. (draft — Ivan to confirm: that nobody types a figure any more)
- **With an imported history** the filter starts from the formula on the history's first day, with the weight of its first weigh-in, and the history then moves it. (draft — Ivan to confirm)
- **The warning for a low target** is under 1,500 kcal for a man and under 1,200 kcal for a woman. It replaces the single 1,500 kcal line of record 0004. The two figures were Claude's offer, and Ivan chose it.
- **Stored:** sex, year of birth, height and activity level. The year is enough for the formula, so no date of birth is kept. (draft — Ivan to confirm)
- **Limits:** height 100 to 250 cm; age 18 to 100, as the formula was made for adults; sex is one of the formula's two values. (draft — Ivan to confirm)

## Consequences

- This changes the start line of record 0002 ("No age, sex or height") and its Option C ("not used"), for the start only. The method, its rules and its targets stand.
- The app holds more personal data, next to health-related data. Before production opens to anyone but Ivan, the privacy text and the record of processing name these fields, and the export and the deletion of an account (task Hg) cover them.
- A formula can be several hundred kcal from a person's real figure. The engine's tests start every history 300 kcal from the truth; task M5e checks whether that and the starting range are wide enough for a formula's miss, and reports the figures.
- What a user chooses who fits neither of the formula's two values is open, and so is what happens to a running estimate when body data is corrected later. Task M5e proposes both.
- Calorie targets for someone under 18 are refused by the age limit, which also keeps the app out of advice it shouldn't give.
- New tasks M5e (the data and the formula) and M5f (the setup screen); M5a starts from the formula and M6a uses the two warning lines.
