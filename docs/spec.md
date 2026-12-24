# LiftBig Macros product spec

The product's rules, from the plan review of 2026-12-22 (`docs/macros-plan.md` § 2; the Q numbers refer to it). Why a rule exists is in the decision records in `docs/adr/`. A rule marked "(draft — Ivan to confirm)" is Claude's filling of a gap the review didn't cover.

## Macros MVP (planned 2026-12-22)

### Who and when

- The MVP is built for Ivan first. Anyone can register (ADR 0005, which changes Q1 and Q16); production is not opened to the public before the consent and privacy texts exist.
- It is finished when Ivan logs every day in Macros and no longer opens his current app (Q2).

### Days and units

- Kilograms, grams and kilocalories only, in storage and on screen (Q9).
- A day is a calendar date in the user's own day. It is stored as a date, never worked out from a timestamp.
- A date is between 1900 and 2199, for a weigh-in, a log entry and a day alike. (draft — Ivan to confirm)
- Every entry has a time of day. A new entry takes the current time, which can be changed (Q29).

### Weigh-ins

- One weigh-in per day, for any day. A second one for the same day replaces the first (Q29).
- A weigh-in is between 20 and 400 kg, to one decimal place. (draft — Ivan to confirm)
- One weight series covers at most 7,320 days (about twenty years); without a start date it is the last 7,320 days up to its end. (draft — Ivan to confirm)

### Food log

- The log shows one day as a timeline by time of day, with no meal names (Q8).
- The day shows running calories, protein, fat and carbs, against the targets when there are any.
- An entry is a food with an amount, a recipe with an amount, or a quick add.
- **An entry keeps a copy of its name and of its calories, protein, fat and carbs at the moment it is logged.** Editing or deleting the food or recipe later never changes a past day (Q30, Q31).
- Every add, copy and delete can be undone from a short notice (Q29).
- Saving needs a connection. Without one the app opens, shows the last loaded day, and says that saving isn't possible (Q5).
- An entry's time is hours and minutes. Entries at the same time keep the order they were added in. (draft — Ivan to confirm)
- A food is logged by weight, 0.1 to 10,000 g, or by servings, 0.01 to 100 of them and at most 10,000 g. Typed grams, calories and macros have at most one decimal place, serving counts two. (draft — Ivan to confirm)
- An entry's calories and macros are worked out once, rounded to one decimal place, and the day's totals add those rounded values. Changing an entry's amount works them out again from the entry's own copy. (draft — Ivan to confirm)
- A day can be marked partly logged whether or not it has entries. (draft — Ivan to confirm)

### Quick add

- Calories, with optional protein, fat, carbs and name.
- 0 to 10,000 kcal and 0 to 1,000 g of each macro; a name of up to 100 characters. A macro left out stays empty on the entry and counts as 0 in the day's totals. (draft — Ivan to confirm)

### Own foods

- Entered per 100 g, or per serving with the serving's weight; stored per 100 g with named servings (Q31).
- A food needs calories, protein, fat and carbs. Its values are for 0.1 to 5,000 g and come to at most 1,000 kcal and 100 g of each macro per 100 g. Names are 1 to 100 characters. (draft — Ivan to confirm)
- At most 20 servings per food, 0.1 to 5,000 g each, with names of 1 to 50 characters that differ from each other. (draft — Ivan to confirm)
- Recent and frequent foods come first when adding.
- Recent and frequent are worked out from the last 1,000 foods logged, 20 of each: recent by when a food was last added to the log, frequent by how often. (draft — Ivan to confirm)
- A product from the food database can be copied into own foods to correct it (Q31).

### Recipes

- A recipe is a list of foods with gram amounts and a number of servings, with an optional cooked weight (Q30).
- It is logged by servings, or by grams when it has a cooked weight.
- It appears in the log as one entry.

### Copy

- Selected entries, or a whole day, are copied to today, tomorrow or any set of dates, past or future (Q29).
- A copy always adds. It never replaces or removes what is on the target day.
- Copies keep their time of day (Q8).
- An empty day offers "copy yesterday".

### Logged and partly logged

- A day with at least one entry counts as logged (Q6).
- A day can be marked **partly logged**. It is then left out of every calculation: expenditure, the week's average intake and the check-in's count of usable days.
- Today is never counted until it is over.
- A **usable day** is a logged day that is not partly logged and not today.

### Trend weight

- Trend weight is a smoothing of scale weight alone. It needs no food log.
- Charts show scale weight and trend weight over 1 week, 1 month, 3 months, 6 months, 1 year or everything.

### Expenditure

- The app shows a daily estimate with a range, and the same chart ranges as weight.
- **Energy balance** is average intake over the usable days of the last 7, minus expenditure. (draft — Ivan to confirm)
- The estimate is **holding** when more than 3 of the last 7 days have no usable intake, or fewer than 2 weigh-ins fall in the last 14 days. While holding it doesn't move, and the app shows that it is holding (Q22).
- It starts from the imported history. A user without one types a starting figure. The app doesn't ask for age, sex or height (Q22).

### Goal and targets

- A goal is gain, lose or maintain, with a target weight and a speed in kg a week (Q7).
- **Target calories** = expenditure − speed × 7,700 / 7 when losing, + when gaining, rounded to 25 kcal. Maintaining is expenditure itself. Example: expenditure 3,086, losing 0.5 kg a week: 3,086 − 550 = 2,536, shown as 2,525.
- **Nothing is capped** (Q19). When a speed is chosen the app shows a warning if it means (Q23):
  - losing faster than 1% of body weight a week,
  - gaining faster than 0.5% of body weight a week,
  - a target more than 25% below expenditure, or
  - a target under 1,500 kcal.

  The warning names the line crossed and lets the user continue. Body weight here is trend weight.
- **Macro targets** come from a style (Q20). Protein is grams per kg of trend weight, fat is a share of the target calories, carbs are what is left; each is rounded to 5 g; the targets are the same every day of the week.

  | Style | Protein | Fat |
  | --- | --- | --- |
  | High carb | 2.0 g per kg | 20% of calories |
  | High protein | 2.4 g per kg | 25% |
  | High fat | 2.0 g per kg | 40% |
  | Custom | the user sets g per kg | the user sets % |

  Example: maintaining at 3,086 kcal and 73.2 kg with high carb gives 3,075 kcal, 145 g protein, 70 g fat and 465 g carbs.
- Protein and carbs count 4 kcal per gram, fat 9.
- Targets are kept with the date they start, so a past day shows the target it had.
- Where a goal is set, the app says that its figures are estimates and not medical advice.

### Weekly check-in

- A week runs Monday to Sunday (Q21).
- From Monday the check-in for the week just ended waits as a card on the Log tab until it is done. It never applies anything by itself.
- It shows, in order:
  1. The week's days, each as logged, partly logged or empty. Any day can be marked partly logged here (Q6).
  2. Progress: the change in trend weight against the planned change, average intake against the target, and expenditure now.
  3. Suggested target calories, which the user accepts or declines.
- It makes no suggestion when the estimate is holding, or when fewer than 4 days of the week are usable; it says which.
- When trend weight reaches the target weight, it proposes changing the goal to maintain.
- The speed warning is repeated only when a suggestion crosses a line the user hasn't already accepted (Q23).
- Declining keeps the current targets. Changing the goal between check-ins recalculates the targets at once.

### Import

- Ivan's history comes from his current app's export: each day's scale weight becomes a weigh-in, each day's calories and macros become one imported day total (Q11).
- The import can be run again with each new export. It refreshes what it imported before (Q26).
- It never touches a day that has entries logged in Macros, and never replaces a weigh-in entered in Macros.
- The export's own expenditure and trend figures are not stored.

### Food database

- UK products from Open Food Facts, kept apart from own foods, searched by name (Q12).
- Only products with complete calories, protein, fat and carbs are kept.
- Results show where a food comes from. The app credits Open Food Facts with a link.

### Account and data

- The user registers with an email address and a password and logs in with the password. A six-digit code sent to the address confirms it once after registering, and resets a forgotten password (ADR 0005).
- Five wrong passwords in a row lock login for that account for 15 minutes. After 15 wrong code entries in 24 hours no code of that kind is accepted or sent for the account until the 24 hours have passed (draft — Ivan to confirm).
- The user can export all their data and delete their account.
- The production database is backed up every night and the backups are kept 30 days (Q27).
- Error reports contain no food or weight values (Q28).

### Navigation and look

- Four tabs: Log, Trends, Library (foods and recipes), Profile (Q32).
- LiftBig's design: one accent colour, numbers in the condensed face, bottom tabs, bottom sheets, no floating button, touch targets of at least 44 px, text contrast of at least 4.5:1, dark by default with a light theme.
- Protein, fat and carbs each have their own colour, the same everywhere.

### Not in the MVP

Barcode scanning (first after the switch, Q18), photo or text logging, micronutrients, body-fat and step tracking, habit cards, saving without a connection, other units, generic-food datasets, a shared LiftBig login, Android through Play, targets that differ by day of the week.
