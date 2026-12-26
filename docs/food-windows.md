# Food windows

How every window about a food, a recipe or a logged entry is laid out, so that they all read the same way. The product's rules are in [spec.md](spec.md); this page only says how they are shown.

**Status:** the layout is Ivan's design (2026-12-26), with the look of [ADR 0009](adr/0009-macros-own-look-and-five-tabs.md). It replaces the first version of this page, which was drawn before the design. How the parts behave in the cases that the design doesn't show is Claude's proposal. (draft — Ivan to confirm)

## Principles

1. **The amount is the main control.** It is the largest field in the window and always in reach, at the bottom.
2. **The answer is at the top.** Calories and macros for the typed amount sit under the name and change with every digit.
3. **Details are one scroll away.** The window is full height and scrolls. Nothing that has a value is hidden behind tabs or "more" buttons; only the nutrients without one are.
4. **Same place, same meaning.** A part a window has no use for is left out; the others keep their order.
5. **Unknown is not zero.** A value the app doesn't have is shown as "–", never as 0. A 0 is a value and is shown.

## The window

It opens over the whole screen. From the top:

1. **Header.** Back on the left, the name in the middle, and Edit on the right for an own food or a recipe that is being added. A product from the search has no Edit, and neither has a logged entry or a quick add.
2. **Summary**, which stays in place while the rest scrolls: the calories, then the grams of protein, fat and carbs, each with its share of the calories. While the amount is empty or refused the figures read "–".
3. **Time and Delete**, for a logged entry only.
4. **Impact on targets.** One bar each for calories, protein, fat and carbs: the day so far in grey, this amount after it in colour, and a mark at the target. The mark is at 80% of the bar, so the bar ends at 125%. For a logged entry the grey part is the day without that entry. Left out while the user has no targets.
5. **Ingredients**, for a recipe that is being added: the grams and calories that the amount has of each.
6. **Nutrients** ([ADR 0008](adr/0008-nutrients-on-foods.md)) of the amount, by group: Calories, Macros, Carbs, Fats, Vitamins, Minerals, Amino acids, Other. A group without any value has no heading.
   - A value with a target reads "15.3 / 175 g" with its percentage and a bar. One without reads "No target" and has no bar.
   - In a recipe, a sum with an ingredient missing reads "at least 5.6 g".
   - Numbers have two decimal places below 0.1, one up to 100 and none from there, without zeros at the end. A value above 0 that would round to 0 reads "<0.01".
   - Those without a value come last, in one row that opens and closes: "No data for 12 nutrients". It is closed each time a window opens, and left out when nothing is missing.
7. **Per 100 g** and, for a recipe, **Per serving**: calories and macros, whatever the amount. Only when adding, as an entry doesn't keep them.
8. **Amount bar**, fixed at the bottom: the amount with its unit, and the main button beside it.

### The amount bar while typing

- On top of the keyboard: the field over the full width, the units as chips under it, then the main button over the full width. With one unit there are no chips.
- Grams comes first, then the servings in their own order.
- Changing the unit keeps the weight.
- The phone's own keyboard is used, with `inputmode="decimal"`.
- An error shows directly under the field and is announced. The main button is off until the amount is right.
- A window opens at rest, so that the details can be read first. Only a quick add opens ready to type its calories.

## Each window

| Window | Name and macros | Time and Delete | Ingredients | Nutrients | Amount | Main button |
| --- | --- | --- | --- | --- | --- | --- |
| Add a food or a product | – | – | – | yes | grams or servings | Add |
| Add a recipe | – | – | yes | yes | servings; grams with a cooked weight | Add |
| A logged food | – | yes | – | yes | the unit it was logged in | Save |
| A logged recipe | – | yes | – | yes | servings; grams with a cooked weight | Save |
| A quick add | fields | – | – | – | calories | Add |
| A logged quick add | fields | yes | – | – | calories | Save |

- **A logged entry** shows the copy made when it was logged, so correcting the food later changes nothing here. A logged recipe keeps the recipe's totals but not its ingredients, so none are listed.
- **Edit** opens the editor of the food or recipe. Going back from there opens the same window again, with what was changed.

## The editors

A page each for a food and for a recipe, with Back on the left and one button at the bottom, "Save food" or "Save recipe". An existing one has "Delete food" or "Delete recipe" as the last line of the page.

**A food**, from the top:

1. **Name**.
2. **Per 100 g or Per serving.** Per serving adds the line "One serving weighs". Changing between the two converts the values.
3. **Calories, protein, fat and carbs.**
4. **More nutrients (optional)**, closed at first, with how many are filled in. It has the groups of the food window. An empty field means unknown and a 0 is kept. When one of them is wrong as the food is saved, the part opens.
5. **Servings**, each with a name and a weight. The one the values are for is among them.

**A recipe**, from the top:

1. **Name**.
2. **One serving**: the same summary as in the food window. It follows every change below. It reads 0 before there is an ingredient, and "–" while the number of servings is refused.
3. **Ingredients**, each with its calories, its weight and a button to remove it. "Add ingredient" opens the user's foods in the same rows as Add food; it stays open, counts on each plus and has Undo.
4. **Number of servings** and the optional **cooked weight**.
5. **Whole recipe** and, with a cooked weight, **Per 100 g**.

When a food of the recipe was deleted and its weight is changed, a line under the summary says that the figures are "about" right.

## Both themes and small phones

- Only tokens for colours, never fixed values, so dark and light both follow.
- Text has a contrast of at least 4.5:1 and touch targets are at least 48 px.
- Colour never says something alone: each bar also has its name and number.
- At 360 × 640 with the keyboard open, the header, the summary, the field and the main button are all on screen.
- Bars are hidden from screen readers; the text says it: "Calories: 1,295 of 2,400 kcal with this food, 740 of it from this food".

## What the references have and we don't

| In the references | Here |
| --- | --- |
| A nutrient without a value shown as 0 | "–", in a part that opens on a tap |
| "Net (Non-fiber)" carbs | Left out: carbs on a UK label already leave fibre out |
| Sodium | Salt, as on a UK label |
| A coloured zone for the target of each nutrient | Targets for calories and the macros only |
| "Favorite" | Not in the spec; Recent and Frequent do this job |
| Ounces and pounds | Out of the MVP: grams and servings only |
| Sums and fractions in the amount | Not in the spec; a plain number |
| Two buttons, Done and Add | One. Add goes back to the list for the next food |
| Red, yellow and green macros | Our blue, violet and pink, the same everywhere |
