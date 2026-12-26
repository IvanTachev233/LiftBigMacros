# LiftBig Macros product spec

The product's rules, from the plan review of 2026-12-22 (`docs/macros-plan.md` § 2; the Q numbers refer to it). Why a rule exists is in the decision records in `docs/adr/`. A rule marked "(draft — Ivan to confirm)" is Claude's filling of a gap the review didn't cover.

## Macros MVP (planned 2026-12-22)

### Who and when

- The MVP is built for Ivan first. Anyone can register (ADR 0005, which changes Q1 and Q16); production is not opened to the public before the consent and privacy texts exist. Until then registration is switched off in production (Ivan, 2026-12-24). While it is off the Register screen says so, and everyone who has an account can still confirm it within its 24 hours, log in and reset the password (confirmed by Ivan, 2026-12-24). When the API doesn't answer within 10 seconds whether registration is open, the screen shows the form, and the API still decides (Ivan, 2026-12-25).
- It is finished when Ivan logs every day in Macros and no longer opens his current app (Q2).

### The app

- Macros is an app for Android and iOS, built with Ionic, Angular and Capacitor as LiftBig is (Ivan, 2026-12-25; ADR 0007, which changes Q15). Android comes first. (draft — Ivan to confirm)
- The same app also runs in a browser at `macros.liftbig.co`, and can't be installed from there. (draft — Ivan to confirm)
- On a phone the session is kept in the system's secure storage. When that can't be read, the app opens on Login and says that there was an issue, without naming the storage (Ivan, 2026-12-25).
- Android's back button closes an open sheet, or else goes back a page. On a page with none before it, a tab included, it leaves the app, which stays open in the background. (draft — Ivan to confirm)

### Days and units

- Kilograms, grams and kilocalories only, in storage and on screen (Q9).
- A day is a calendar date in the user's own day. It is stored as a date, never worked out from a timestamp.
- A date is between 1900 and 2199, for a weigh-in, a log entry and a day alike. (confirmed by Ivan, 2026-12-24)
- Every entry has a time of day. A new entry takes the current time, which can be changed (Q29).

### Weigh-ins

- One weigh-in per day, for any day. A second one for the same day replaces the first (Q29).
- A weigh-in is between 20 and 400 kg, to one decimal place. (confirmed by Ivan, 2026-12-24)
- One weight series covers at most 7,320 days (about twenty years); without a start date it is the last 7,320 days up to its end. (confirmed by Ivan, 2026-12-24)
- The app takes a weigh-in for today or an earlier day, not for one still to come. (draft — Ivan to confirm)
- The sheet says when the chosen day already has a weigh-in, and what it is. Undo after an add puts that one back, or takes the new one away when there was none. When the weigh-ins couldn't be loaded it can still be saved, without either. Changing one from the list has no Undo, and its day can't be changed. (draft — Ivan to confirm)
- A deleted weigh-in leaves the list and the scale-weight line at once, and the trend when its notice has ended. (draft — Ivan to confirm)

### Food log

- The log shows one day as a timeline by time of day, with no meal names (Q8).
- The day shows running calories, protein, fat and carbs, against the targets when there are any.
- An entry is a food with an amount, a recipe with an amount, or a quick add.
- **An entry keeps a copy of its name and of its calories, protein, fat and carbs at the moment it is logged.** Editing or deleting the food or recipe later never changes a past day (Q30, Q31).
- Every add, copy and delete can be undone from a short notice (Q29).
- Saving needs a connection. Without one the app opens, shows the last loaded day, and says that saving isn't possible (Q5), in a line above the tab bar for as long as there is none (draft — Ivan to confirm).
- The phone keeps one day, the last one loaded, with what was added and deleted since, and says so when it shows it. It is removed when the session ends. When the app opened on an older day, it goes to today once there is a connection. The browser keeps none. (draft — Ivan to confirm)
- An entry's time is hours and minutes. Entries at the same time keep the order they were added in. (confirmed by Ivan, 2026-12-24)
- A food is logged by weight, 0.1 to 10,000 g, or by servings, 0.01 to 100 of them and at most 10,000 g. Typed grams, calories and macros have at most one decimal place, serving counts two. (confirmed by Ivan, 2026-12-24)
- An entry's calories and macros are worked out once, rounded to one decimal place, and the day's totals add those rounded values. Changing an entry's amount works them out again from the entry's own copy. (confirmed by Ivan, 2026-12-24)
- A day can be marked partly logged whether or not it has entries. (confirmed by Ivan, 2026-12-24)
- One tap on a food adds its first serving, or 100 g when it has none. (draft — Ivan to confirm)
- Calories are shown as whole numbers; protein, fat and carbs with one decimal place. (draft — Ivan to confirm)
- Adding stays open for several foods. Each plus counts how often its food was added, and one line says how many were added with their calories. Its Undo takes back the last add, and tapped again the one before it. After adding is closed an entry can be deleted on the day. (Ivan, 2026-12-26; the repeated Undo is a draft — Ivan to confirm)
- Adding shows how many calories the day has left, or by how much it is over, when there are targets. (Ivan, 2026-12-26)
- A deleted entry or food is gone from the screen at once and deleted for good when its notice ends or the app is left. Signing out before that keeps it. (draft — Ivan to confirm)
- A day shown as today gives way to the new day after midnight, but not while foods are being added to it. (draft — Ivan to confirm)

### Quick add

- Calories, with optional protein, fat, carbs and name.
- 0 to 10,000 kcal and 0 to 1,000 g of each macro; a name of up to 100 characters. A macro left out stays empty on the entry and counts as 0 in the day's totals. (confirmed by Ivan, 2026-12-24)
- The app asks for more than 0 kcal, as an entry of 0 says nothing. One that already has 0 can be kept. (draft — Ivan to confirm)

### Own foods

- Entered per 100 g, or per serving with the serving's weight; stored per 100 g with named servings (Q31).
- A food needs calories, protein, fat and carbs. Its values are for 0.1 to 5,000 g and come to at most 1,000 kcal and 100 g of each macro per 100 g. Names are 1 to 100 characters. (confirmed by Ivan, 2026-12-24)
- A food can also have the 51 nutrients of ADR 0008, from saturated fat, sugars, fibre and salt to amino acids, vitamins and minerals, each optional (Ivan, 2026-12-26). One left out is unknown and is never shown as 0. An entry keeps a copy of them like the macros; one logged before a food had them has none.
- A window about a food, a recipe or an entry shows the nutrients that have a value, the main ones first. Those without one are in a part that opens on a tap (Ivan, 2026-12-26).
- A nutrient is 0 to 100 g per 100 g, given in g, mg or mcg with at most three decimal places. A kind of fat is at most the fat, sugars and starch at most the carbs, added sugars at most the sugars and an amino acid at most the protein, each with the margin for a label's rounding. Fibre is not part of the carbs, as on a UK label. (draft — Ivan to confirm)
- The limit of 100 g per 100 g has that margin too. Saving a food replaces all its nutrients: one that is no longer given is unknown again. The nutrients of an amount are worked out to four decimal places. (draft — Ivan to confirm)
- A label's rounding may take a small serving over those limits, such as 5 g of protein in a 4.6 g scoop, and such a food is accepted (Ivan, 2026-12-24). The margin: a macro may be up to 0.5 g more than the serving weighs, and calories up to 5 kcal more than its weight allows. (draft — Ivan to confirm)
- There is no cap on the number of foods a user has or of entries on a day (Ivan, 2026-12-24).
- At most 20 servings per food, 0.1 to 5,000 g each, with names of 1 to 50 characters that differ from each other. (confirmed by Ivan, 2026-12-24)
- Changing a food between per 100 g and per serving converts what was typed, its nutrients too (Ivan's design, 2026-12-26). The values are for one of the food's servings, or for a weight that no serving has. Changing back without typing anything gives the first numbers again, not rounded ones. A food without a serving gets one of 100 g to start from, and a weight that is refused counts as 100 g. (draft — Ivan to confirm)
- Recent and frequent foods come first when adding. A food made while adding comes back first in the list. (draft — Ivan to confirm)
- Recent and frequent are worked out from the last 1,000 foods logged, 20 of each: recent by when a food was last added to the log, frequent by how often. (confirmed by Ivan, 2026-12-24)
- A product from the food database can be copied into own foods to correct it (Q31).

### Recipes

- A recipe is a list of foods with gram amounts and a number of servings, with an optional cooked weight (Q30).
- It is logged by servings, or by grams when it has a cooked weight.
- It appears in the log as one entry.
- Correcting a food corrects the recipes that use it. Deleting a food leaves them as they were, and such a recipe can still be edited. (draft — Ivan to confirm)
- A recipe's calories and macros are the sum of what its ingredients show, each rounded to one decimal place, so a whole recipe adds the same to a day as its ingredients logged one by one. (draft — Ivan to confirm)
- A recipe adds up its ingredients' nutrients too. When one of them is unknown for an ingredient, the sum of the others is shown as "at least"; when no ingredient has it, it is unknown for the recipe. An entry of the recipe keeps the sums as they were, and which of them are "at least". (draft — Ivan to confirm)
- A recipe makes 1 to 100 servings and has 1 to 100 ingredients of 0.1 to 10,000 g each; a cooked weight is 0.1 to 50,000 g. Each has at most one decimal place, and names are 1 to 100 characters. There is no cap on the number of recipes. (draft — Ivan to confirm)
- A recipe is logged by 0.01 to 100 servings or by 0.1 to 10,000 g. One entry of it is at most 10,000 kcal and 1,000 g of each macro, as a quick add is, and at most 10,000 g where its weight is known. (draft — Ivan to confirm)
- An entry of a recipe is its share of the whole recipe, rounded once, so two servings can differ by 0.1 from twice what one shows. (draft — Ivan to confirm)
- An entry logged by servings can be changed to grams and back, when the recipe had a cooked weight as it was logged. (draft — Ivan to confirm)
- Library shows either foods or recipes. A recipe in the list shows its values per serving. (draft — Ivan to confirm)
- While a recipe is edited its totals count the ingredients that have a valid weight. They say "About" when the weight of an ingredient whose food was deleted has changed, as only rounded values are left of it. (draft — Ivan to confirm)
- The number of servings starts at 1 (Ivan's design, 2026-12-26).
- Several ingredients can be added one after the other, each with the food's usual amount as its weight: its first serving, or 100 g. (draft — Ivan to confirm)
- Save is off until a food has a name and calories, and a recipe a name, an ingredient and a number of servings (Ivan's design, 2026-12-26). The other three values of a food are asked for when it is saved.
- A food or a recipe can be deleted from its row in Library or from its editor, with Undo for 5 seconds. Until then it is off every list, but a recipe that is edited meanwhile keeps the food. (draft — Ivan to confirm)
- A food made while a recipe is edited becomes its next ingredient. (draft — Ivan to confirm)
- Adding food has a list of recipes next to recent, frequent and all foods, and its search finds both. One tap adds one serving, or opens the amount when one serving is more than an entry can hold. (draft — Ivan to confirm)
- When a food was deleted elsewhere while a recipe with it was edited, saving keeps the ingredient with the values it had in the recipe. One that was only just added can't be kept, and the app says so. (draft — Ivan to confirm)

### Copy

- Selected entries, or a whole day, are copied to today, tomorrow or any set of dates, past or future (Q29).
- A copy always adds. It never replaces or removes what is on the target day.
- Copies keep their time of day (Q8).
- An empty day offers "copy yesterday". On another day than today it copies the day before that one, and its button says so. (draft — Ivan to confirm)
- Entries are selected from the day's menu, which also copies the whole day. Selecting ends with Cancel, Android's back button, a finished copy, or when another day or tab is opened. (draft — Ivan to confirm)
- Today, tomorrow and days in the calendar are picked, and one button copies to all of them (Ivan, 2026-12-26). When a whole day is copied, that day itself can't be picked. (draft — Ivan to confirm)
- An entry waiting for its delete notice to end is not copied with its day. When a chosen entry is gone, the app says that nothing was copied and keeps the others selected. (draft — Ivan to confirm)
- The notice after a copy offers Undo for the latest copy only, and goes when a form opens or an entry is deleted. When the undo fails it is offered again. (draft — Ivan to confirm)
- A copy carries the entry's own values, also when its food or recipe has changed or is gone. Copies come after what the day already has at the same time, in the order of the originals. (draft — Ivan to confirm)
- A copied food counts as added to the log in the recent and frequent foods, once for each entry the copy makes. (draft — Ivan to confirm)
- Undoing a copy removes every entry it made that is still there, one changed since included, and nothing else. (draft — Ivan to confirm)
- One copy goes to 1 to 366 dates, takes up to 500 chosen entries or a whole day, and makes at most 10,000 entries. The partly-logged mark is not copied. A copy is all or nothing: a chosen entry that is gone refuses it, and so does a day without entries. (draft — Ivan to confirm)

### Logged and partly logged

- A day with at least one entry counts as logged (Q6).
- A day can be marked **partly logged**. It is then left out of every calculation: expenditure, the week's average intake and the check-in's count of usable days.
- A day whose entries add up to 0 kcal counts as not logged in those calculations (Ivan, 2026-12-24).
- A partly logged day says so on a card, with a button that marks it as logged. (Ivan, 2026-12-26)
- Today is never counted until it is over.
- A **usable day** is a logged day that is not partly logged and not today.

### Trend weight

- Trend weight is a smoothing of scale weight alone. It needs no food log.
- Charts show scale weight and trend weight over 1 week, 1 month, 3 months, 6 months, 1 year or everything.
- The ranges end today. A week is seven days; the others start on the same day of an earlier month, or on that month's last day. The weight chart opens on 3 months. (draft — Ivan to confirm)
- With the chart the app shows the trend weight now and its change over the range. Its card on the Dashboard shows the last 7 days. (draft — Ivan to confirm)
- Trend weight is the strong line and scale weight the thin one, both in neutral colours; the accent colour is kept for expenditure. (draft — Ivan to confirm)

### Expenditure

- The app shows a daily estimate with a range, and the same chart ranges as weight.
- The estimate is in one of three states, and the chart marks each day with it (Ivan, 2026-12-24, as in the app he uses now):
  - **On pause**, a square: the estimate is holding. It doesn't move, and waits for more data.
  - **Updating**, an open circle: there is enough data for the estimate to move, but the range is still wide.
  - **Confident**, a filled circle: the range is narrow enough to set calories by.
- The range is shown in all three states. A confident figure may still be on its way to a new value.
- An estimate is confident when its range, from low to high, is at most 500 kcal wide. With everything logged that takes about 24 days. (Ivan, 2026-12-25; the figures are in ADR 0002)
- Estimates begin on the first day of the history: the first with a weigh-in or usable intake. There are none before body data and a first weigh-in are saved, and the API says which of the two is missing. (draft — Ivan to confirm)
- **Energy balance** is average intake over the usable days of the last 7, minus expenditure. (confirmed by Ivan, 2026-12-24)
  - Those are the 7 days before the day itself, as for holding. Without a usable day among them there is no energy balance. (draft — Ivan to confirm)
- The estimate is **holding** when more than 3 of the last 7 days have no usable intake, or fewer than 2 weigh-ins fall in the last 14 days. While holding it doesn't move, and the app shows that it is holding (Q22).
- The 7 days of intake end the day before the day estimated, because today's intake is never usable (Ivan, 2026-12-24). The 14 days of weigh-ins still include the day itself, so a weigh-in entered today counts at once. (draft — Ivan to confirm)
- The expenditure chart and its figures show the new estimate as soon as a weigh-in is saved (Ivan, 2026-12-24).
- The chart opens on 3 months. For 1 week every day has its marker. Longer ranges have at most 14, evenly spaced and with today always among them, as more would run into each other. A touch shows any day's estimate, range and state. (draft — Ivan to confirm)
- The line and all its markers have the accent colour, the range a paler one (Ivan's design, 2026-12-26).
- Calories are shown whole. Energy balance is shown as a deficit or a surplus, without a minus sign. (draft — Ivan to confirm)
- It starts from a formula (Ivan, 2026-12-24; ADR 0006, which changes Q22). Before the first estimate the app asks for sex, age, height and activity level; weight is the first weigh-in.
  - At rest: 10 × weight in kg + 6.25 × height in cm − 5 × age, plus 5 for a man or minus 161 for a woman. The start is that times the activity level: 1.2 mostly sitting, 1.375 lightly active, 1.55 moderately active, 1.725 very active, 1.9 extremely active. Example: a man of 30, 180 cm and 80 kg, moderately active: 1,780 × 1.55 = 2,759 kcal. (draft — Ivan to confirm: this formula and these levels)
  - The formula is only the start. From then on the estimate moves by intake and weight, and nobody types a starting figure. With an imported history it starts from the formula on the history's first day. (draft — Ivan to confirm)
  - The app keeps sex, year of birth, height and activity level, and the user can correct them in More. Height is 100 to 250 cm and age 18 to 100. (draft — Ivan to confirm)
  - Height has at most one decimal place. Age is the calendar year minus the year of birth, so it can be a year too high before the birthday. The start is a whole number of kcal. The four values are saved together, never one at a time. (draft — Ivan to confirm)
  - A signed-in user without body data is taken to the setup screen from every page, and can only save it or sign out. The screen says that the figure is an estimate and not medical advice. (draft — Ivan to confirm: that the whole app waits for it, not only the estimate)
  - Only the API's answer that there is none counts as missing. When the request fails, the app opens as usual and asks again on the next page. (draft — Ivan to confirm)
  - The app asks for the year of birth, not the age. Sex is asked as which of the formula's two figures to use. Each activity level says what it means, and the screen advises the lower one when in doubt. (draft — Ivan to confirm)

### Goal and targets

- A goal is gain, lose or maintain, with a target weight and a speed in kg a week (Q7). Maintaining has a target weight too, and no speed (Ivan's design, 2026-12-26).
- **Maintaining is a range:** 0.7 kg to each side of the target weight, and 125 kcal to each side of the target calories (Ivan's design, 2026-12-26). The range is only shown. What is stored, what Log compares a day with and what the check-in suggests stay one figure, and the check-in follows expenditure, also when the weight has left the range. (draft — Ivan to confirm)
- **Target calories** = expenditure − speed × 7,700 / 7 when losing, + when gaining, rounded to 25 kcal. Maintaining is expenditure itself. Example: expenditure 3,086, losing 0.5 kg a week: 3,086 − 550 = 2,536, shown as 2,525.
- **Nothing is capped** (Q19). When a speed is chosen the app shows a warning if it means (Q23):
  - losing faster than 1% of body weight a week,
  - gaining faster than 0.5% of body weight a week,
  - a target more than 25% below expenditure, or
  - a target under 1,500 kcal for a man or under 1,200 kcal for a woman (Ivan, 2026-12-24; ADR 0006).

  The first three lines were confirmed by Ivan on 2026-12-26. The warning names the line crossed and lets the user continue. Body weight here is trend weight.
- **Macro targets** come from a style (Q20). Protein is grams per kg of trend weight, fat is a share of the target calories, carbs are what is left; each is rounded to 5 g; the targets are the same every day of the week.

  | Style | Protein | Fat |
  | --- | --- | --- |
  | High carb | 2.0 g per kg | 20% of calories |
  | High protein | 2.4 g per kg | 25% |
  | High fat | 2.0 g per kg | 40% |
  | Custom | the user sets g per kg | the user sets % |

  High carb and high fat stay at 2.0 g per kg, where the redesign had 1.8 (Ivan, 2026-12-26).

  Example: maintaining at 3,086 kcal and 73.2 kg with high carb gives 3,075 kcal, 145 g protein, 70 g fat and 465 g carbs.
- Protein and carbs count 4 kcal per gram, fat 9.
- Carbs are what the rounded protein and fat leave, as in the example. When those two alone come to more than the target calories, carbs are 0. (draft — Ivan to confirm)
- The two warnings about calories look at the rounded target, the one shown, and also come when maintaining. (draft — Ivan to confirm)
- Targets are kept with the date they start, so a past day shows the target it had.
- Goals are kept in the same way. A goal starts on the day it is saved, never on a past day, and replaces one saved earlier that day. (draft — Ivan to confirm)
- **Editing or a new one:** an edited goal goes on, with the start it had; a new one ends the goal before it, which moves to Goal history. An edit to another kind of goal is a new one. Accepting a check-in changes the targets and not the goal. (draft — Ivan to confirm)
- **Progress** goes by trend weight, from the day the goal was set to its target weight. It is 100% only once the target weight is reached as it is shown, and never below 0%. A past goal keeps the figures it had last. A goal to maintain from before it had a target weight takes the weight it started at. (draft — Ivan to confirm)
- The estimated end assumes the chosen speed from today on. A month counts as four weeks. (draft — Ivan to confirm)
- The app takes a target weight from 35 to 250 kg, below the trend weight for losing and above it for gaining, and a custom split only if it leaves calories for carbs. (draft — Ivan to confirm)
- A goal needs body data and a weigh-in, and can be set while the estimate is on pause. (draft — Ivan to confirm)
- A speed is 0.01 to 5 kg a week, to two decimal places, and a target weight has the limits of a weigh-in. Custom takes 0 to 10 g of protein per kg, to one decimal place, and 0 to 100% fat. These only keep out typing mistakes. A speed that would leave 0 kcal or less is refused, as there is no such target. (draft — Ivan to confirm)
- Where a goal is set, the app says that its figures are estimates and not medical advice.

### Weekly check-in

- A week runs Monday to Sunday (Q21).
- From Monday the check-in for the week just ended waits on the Dashboard, and as a card on Log's page of today, until it is done. It never applies anything by itself.
- It shows, in order:
  1. The week's days, each as logged, partly logged or empty. Any day can be marked partly logged here (Q6).
  2. Progress: the change in trend weight against the planned change, average intake against the target, and expenditure now.
  3. Suggested targets beside the current ones, which the user accepts or declines.
- It makes no suggestion when the estimate is holding, or when fewer than 4 days of the week are usable; it says which.
- When trend weight reaches the target weight, it proposes changing the goal to maintain. The user can also choose another goal, which declines the check-in and opens the steps of a new goal (Ivan's design, 2026-12-26; that it declines: draft — Ivan to confirm).
- The speed warning is repeated only when a suggestion crosses a line the user hasn't already accepted (Q23).
- Declining keeps the current targets. Changing the goal between check-ins recalculates the targets at once.
- Only the last whole week has a check-in, and one that is never answered gives way to the next week's. While the newest goal starts tomorrow, as after travelling west, none waits. The first is for the week in which the user set their first goal. (draft — Ivan to confirm)
- A day that comes to 0 kcal counts as empty, unless it is marked partly logged. An imported total counts as logged, or as partly logged when the export or the user marked it. (draft — Ivan to confirm)
- Progress compares the same days: from Monday, or from the day of the first goal when that is later, to Sunday. Each day is judged by the goal and the target it had, and both averages are over the usable days. The change in trend weight is from the day before to that Sunday, and is left out when there was no trend weight yet. (draft — Ivan to confirm)
- The suggestion comes while the estimate is updating too, not only once it is confident (Ivan, 2026-12-26). The state is shown with it. (draft — Ivan to confirm)
- Expenditure is compared with that of a week ago. A suggestion that changes nothing says that the targets still fit, and has one button. A day that an import marked as partly logged keeps its mark, and the check-in says so. (draft — Ivan to confirm)
- The suggestion goes by the goal, the expenditure and the trend weight of the day it is answered. (draft — Ivan to confirm)
- When there is no suggestion, the check-in names each of the two reasons that holds. When neither does, there can still be none because expenditure has fallen so far that the goal's speed leaves no calories; it then says that. Such a check-in is done by closing it, which counts as declining. (draft — Ivan to confirm)
- The target weight is reached when trend weight as shown, to one decimal place, is at it or past it. Maintaining keeps the macro style and the target weight, starts as a new goal on the day it is accepted, and is not proposed when no suggestion can be made. (draft — Ivan to confirm)
- Accepting saves the calories the user saw. When its calories, its kind of goal, its warnings or the week have changed since, nothing is saved and the app shows the check-in again. (draft — Ivan to confirm)
- A warning line counts as accepted when the user saves a goal that crosses it, or accepts a suggestion that does. A goal that the user sets starts over; maintaining at the target weight keeps the lines accepted before. (draft — Ivan to confirm)

### Import

- Ivan's history comes from his current app's export: each day's scale weight becomes a weigh-in, each day's calories and macros become one imported day total (Q11).
- The import takes the app's full export, the workbook with one sheet per series (Ivan, 2026-12-24). The quick export, with everything on one sheet, is refused with a message. A file with both is read as a full export. (draft — Ivan to confirm)
- Where the export doesn't say whether a day was partly logged, the import asks the user how such days are counted (Ivan, 2026-12-24). It asks once for the whole import, not day by day. (draft — Ivan to confirm)
  - It asks only when such a day has food to save, and saves nothing before the answer. The answer isn't kept: the next import asks again, and another answer changes these days. (draft — Ivan to confirm)
- The import screen is in More. One file is chosen, and the history and the foods are then imported from it with a button each. A file over 10 MB is refused before it is sent. (draft — Ivan to confirm)
- His own foods and recipes are imported from the same export, not entered again by hand (Ivan, 2026-12-24). The export has no values for the ingredients of a recipe and none at all for some foods, so (Ivan, 2026-12-25):
  - a recipe becomes an own food with the values of one serving. It can be logged, but not changed by its ingredients;
  - a food without values is left out and listed, to be entered by hand. No value is guessed.
- A recipe that was never weighed gets the weight of its ingredients, and the import says for which. (draft — Ivan to confirm)
- A food brings those of the 51 nutrients that the export has for it. An empty cell is unknown and a 0 is 0. A file without these columns still imports. Salt is 2.5 times the export's sodium, to three decimal places, so less than 0.2 mg of sodium counts as 0. (draft — Ivan to confirm)
- A food the user already has by that name, whatever its capitals, stays as it is, also when it was imported before and the export has changed since. A food that Macros' limits refuse is left out and listed with the reason. (draft — Ivan to confirm)
- The import can be run again with each new export. It refreshes the weigh-ins and day totals it imported before (Q26); foods are only added.
- It never touches a day that has entries logged in Macros, and never replaces a weigh-in entered in Macros.
  - An imported weigh-in that the user changes in Macros counts as entered there. One that was deleted comes back with the next import. (draft — Ivan to confirm)
  - When food is logged on a day that has an imported total, only the entries count. The total counts again once they are all deleted. (draft — Ivan to confirm)
- An imported total counts in the calculations as a logged day does. It is left out when the export or the user in Macros marks the day partly logged; taking off the mark in Macros doesn't take off the export's. (draft — Ivan to confirm)
- A day the export has as 0 kcal is kept as a total of 0 and counts as not logged. A day or weigh-in that a newer file no longer has stays as it was imported. (draft — Ivan to confirm)
- Weights, calories and macros are rounded to one decimal place. A weigh-in outside the limits of a weigh-in, and a total outside those of one quick add (10,000 kcal, 1,000 g of a macro), is left out and listed with the reason; the rest is imported. (draft — Ivan to confirm)
- After an import the user is told how many weigh-ins and day totals were added, updated, unchanged, and kept as entered in Macros. (draft — Ivan to confirm)
- The export's own expenditure and trend figures are not stored.
- A file is refused with a message when it unpacks to more than 10 MB, has more than 1,000 parts, or has a sheet of more than 100,000 rows or 1,000,000 cells, counted up to its last row and column with the empty ones between. This is next to the limit of 10 MB on the upload itself. (draft — Ivan to confirm)

### Food database

- UK products from Open Food Facts, kept apart from own foods, searched by name (Q12).
- One search finds the recent foods first, then the user's other foods, then products. Recent are those of the list of recent foods in the add flow, the last logged at the top, and each food is there once. (draft — Ivan to confirm)
- Every typed word has to be like a word of the name, in any order; a product's brand counts as a part of its name. Accents, capitals and signs make no difference. Like means that half of a word's groups of three letters are the same, so a misspelt word and one not typed to its end are found; a word of three letters needs a little more. The best match comes first, and of equal ones the shortest name. (draft — Ivan to confirm)
- A search needs two characters as typed. It looks for products from three on, not counting the signs around a word. It goes by the first ten words, takes at most 100 characters, and answers at most 20 of the user's other foods and 20 products. (draft — Ivan to confirm)
- A product copied into own foods has its values per 100 g, no servings, and the brand in front of its name unless it is in there already or there is no room. Copied twice, it is there twice. (draft — Ivan to confirm)
- In the add flow, own foods and recipes with the typed text anywhere in their name show at once. The API is asked a quarter of a second after the last key, and adds own foods with a name like the text, below the ones that are shown, and the products. These stay until the next answer, so that rows move as little as possible. When it can't be reached, the own matches stay and the app offers to try again. (draft — Ivan to confirm)
- One tap on a product adds 100 g of it. What is logged is a copy in the user's own foods, made only when the product is added. While the add flow stays open the same product is copied once. Undoing the entry leaves the copy. (draft — Ivan to confirm)
- Only products with complete calories, protein, fat and carbs are kept, with those of the 51 nutrients that they have (ADR 0008).
- A product without a name is left out. Of two with the same barcode the first is kept, and of several brands the first. (draft — Ivan to confirm)
- A product that an own food's limits refuse is left out: its values can't be right, or its name is too long to copy it into one. When only another nutrient is over its limit, that one counts as unknown. Values are rounded as an own food takes them, and alcohol, which the database has in % by volume, is turned into grams. (draft — Ivan to confirm)
- The products are only ever changed by importing a newer export. Nothing from users or from another source goes into their table, so that the public tool stays the whole way to make it, which the licence accepts in place of the table itself (ADR 0003). (draft — Ivan to confirm)
- An export that lacks more than half of the products in the table is refused, as it may be cut short. (draft — Ivan to confirm)
- Results show where a food comes from: they stand under Recent, Your foods, Recipes and Products, in that order, and a product shows its brand if it has one. The credit is under the Products heading, so it is there whenever a product is. Its links stand in a sentence and are smaller than 48 px. The app credits Open Food Facts on the search screen and in More: "Contains data from Open Food Facts, available under the Open Database License", with a link to each. More also links to the tool that makes the table. (draft — Ivan to confirm)
- A correction that a user makes to their own copy of a product stays theirs. The licence doesn't ask for it, as nobody else sees it (ADR 0003). (draft — Ivan to confirm)

### Account and data

- The user registers with an email address and a password and logs in with the password. A six-digit code sent to the address confirms it once after registering, and resets a forgotten password (ADR 0005).
- Five wrong passwords in a row lock login for that account for 15 minutes. After 15 wrong code entries in 24 hours no code of that kind is accepted or sent for the account until the 24 hours have passed (confirmed by Ivan, 2026-12-24).
- A password has at least 8 characters, with an uppercase letter, a lowercase letter, a digit and one other character (Ivan, 2026-12-24). Letters and digits of any script count, a space counts as the other character, and the form says what a typed password still lacks (confirmed by Ivan, 2026-12-24).
- An account whose address isn't confirmed within 24 hours is removed, and the address can be registered again (Ivan, 2026-12-24).
- A signed-in user can change their password in More (Ivan, 2026-12-24). It takes the current password, and signs the account out on every other device. Wrong current passwords count together with those at login towards the five that lock both (confirmed by Ivan, 2026-12-24).
- A password change keeps the user signed in on the device it was made on, also when the app asks for something else at that moment (Ivan, 2026-12-25). Without an answer within 15 seconds the sheet says that there is no connection; the password may have been changed all the same, and the user then logs in with the new one. (draft — Ivan to confirm)
- The user can export all their data and delete their account.
  - The export is one JSON file with every row of theirs in every table, under the names of the columns. It has the times of their sessions and mailed codes, but no password, code or token, not even a hash. It can't be imported again: the import reads the other app's workbook. (draft — Ivan to confirm)
  - A browser downloads the file. The phone opens its share sheet, and the app's own copy is removed with the next export or when the session ends. (draft — Ivan to confirm)
  - Deleting needs the account's address typed to confirm (Ivan's design, 2026-12-26), not the password. It is for good: every row goes at once, every session ends, and the address can be registered again.
- The production database is backed up every night and the backups are kept 30 days (Q27).
- Error reports contain no food or weight values (Q28).

### Dashboard

- The first tab, and where the app opens. At the top is what there is to do today: the weigh-in, the food and the days to the next check-in, which is on Monday (Ivan's design, 2026-12-26).
- Below are cards in four groups: Insights, Habits, Nutrition and Body. A card shows a small chart, its period and one figure, and opens its page. Without data it says how to get some.
- The user can move cards and whole groups by dragging or from a menu, remove cards, and add one for anything the app has, each nutrient too. "Reset to default" brings back the design's order. The order is kept with the account ([ADR 0010](adr/0010-nutrient-targets-and-the-dashboards-order-on-the-server.md)).
- Done saves the order, and so does Android's back button. (draft — Ivan to confirm)

### Charts and habits

- Every chart page has the same layout: two figures, the chart, its range, a legend and the details below.
- Bars are by day up to a month, by week up to about six months, then by month (Ivan's design, 2026-12-26). The bar of a week or a month is the average of its days that count.
- Averages leave out today, partly logged days and days without calories, as the expenditure estimate does, and are over as many days as the range has, ending yesterday. The design has today in them. (draft — Ivan to confirm)
- Habits show the days with a weigh-in and the days with food: this week, the streaks and a month at a time. A partly logged day counts as half and keeps a streak going (Ivan's design). A streak isn't broken by today until the day is over. (draft — Ivan to confirm)

### Nutrition

- One page has the calories, the macros and the nutrients of a day, or the daily average of 1 week, 1 month, 3 months or 1 year, each against its target.
- When a food has no value for a nutrient, its amount is "at least" what is known, with the number of foods it comes from. Nutrients that no food has a value for are in a part that opens on a tap.
- Each has a page of its own with its chart, its target and the foods of the day it came from, the most first. It names the foods without a value.
- A nutrient's target is to reach at least an amount a day, to stay below it, or none. It starts from a default that the user can change and go back to. Those of the calories and macros are set by the goal. An amount is from 0.001 to 100,000 with at most three decimal places. (limits and seven of the defaults: draft — Ivan to confirm, [ADR 0010](adr/0010-nutrient-targets-and-the-dashboards-order-on-the-server.md))

### Navigation and look

- Five tabs: Dashboard, Log, Library (foods and recipes), Plan, More (Ivan, 2026-12-26; replaces Q32). The app opens on Dashboard.
- Each row of More opens a page of its own: Account (address, change password, sign out, delete the account), Body data, Appearance, Nutrition targets, Import, Export, and About and credits. The row Dashboard opens the Dashboard to be edited. The terms come with their texts. (Ivan's design, 2026-12-26)
- In Nutrition targets a switch turns a nutrient's target off. Turned on again on the same visit it has the amount from before, else its default; without a default the app asks for an amount first. Going back to all defaults asks first. (draft — Ivan to confirm)
- Orange is only for the main action, the active tab, the chosen day in Log's week and expenditure. Other buttons that are only text have the colour of text (Ivan's design, 2026-12-26).
- Macros' own design ([ADR 0009](adr/0009-macros-own-look-and-five-tabs.md)): one accent colour, the phone's own font with figures of equal width, bottom tabs, bottom sheets, no floating button, touch targets of at least 48 px, text contrast of at least 4.5:1, dark by default with a light theme.
- Protein, fat and carbs each have their own colour, the same everywhere: blue, violet and pink (Ivan, 2026-12-24).
- Windows about a food, a recipe or a logged entry follow [food-windows.md](food-windows.md), in Ivan's design (2026-12-26).

### Not in the MVP

Barcode scanning (first after the switch, Q18), photo or text logging, nutrients beyond those of ADR 0008, body-fat and step tracking, saving without a connection, other units, generic-food datasets, a shared LiftBig login, a public release in the app stores (testing tracks only; draft — Ivan to confirm), targets that differ by day of the week.
