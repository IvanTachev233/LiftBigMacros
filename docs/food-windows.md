# Food windows

How every window about a food, a recipe or a logged entry is laid out, so that they all read the same way. The product's rules are in [spec.md](spec.md); this page only says how they are shown.

**Status:** draft — Ivan to confirm. From Ivan (2026-12-25): a big amount field on top of the keyboard; the layout and the amount of data of the screens he gave as references; one language for all food windows, recipes included; more nutrients than the macros. From Ivan (2026-12-26): all the nutrients of the references, with those that have no value in a part that opens on a tap. Everything else here is Claude's proposal.

The colours, fonts and buttons are those of [ADR 0009](adr/0009-macros-own-look-and-five-tabs.md); this page was written before it and is brought in line when the food windows are built. The references decide the layout and how much is shown.

## Principles

1. **The amount is the main control.** It is the largest field in the window and always in reach, at the bottom.
2. **The answer is at the top.** Calories and macros for the typed amount sit under the name and change with every digit.
3. **Details are one scroll away.** The window is full height and scrolls. Nothing that has a value is hidden behind tabs or "more" buttons; only the nutrients without one are.
4. **Same place, same meaning.** A part a window has no use for is left out; the others keep their order.
5. **Unknown is not zero.** A value the app doesn't have is shown as "–", never as 0. A 0 is a value and is shown.

## The window

```text
At rest                              While typing the amount
┌──────────────────────────────┐    ┌──────────────────────────────┐
│ ‹   Greek yogurt             │ 1  │ ‹   Greek yogurt             │
├──────────────────────────────┤    ├──────────────────────────────┤
│ 165      ▪ 37%  ▪ 46%  ▪ 16% │ 2  │ 165      ▪ 37%  ▪ 46%  ▪ 16% │
│ kcal     15.3   8.5    6.8   │    │ kcal     15.3   8.5    6.8   │
│          Protein Fat   Carbs │    │          Protein Fat   Carbs │
│ [Edit]                       │ 3  ├──────────────────────────────┤
│ ──────────────────────────── │    │ ┌──────────────────────────┐ │
│ Impact on targets            │ 4  │ │ 1             Pot (170 g)│ │ 6
│  (7%)   (11%)  (12%)  (3%)   │    │ └──────────────────────────┘ │
│                              │    │ (Grams) (•Pot (170 g)•) (Tab…│
│ Breakdown                    │ 5  │ [            Add            ]│
│ Fat        8.5 / 70 g    12% │    ├──────────────────────────────┤
│ ▓▓▓░░░░░░░░░░░░░░░░░░░░░░░░░ │    │                              │
│   Saturated fat       5.6 g  │    │       the phone's own        │
├──────────────────────────────┤    │       number keyboard        │
│ [ 1   Pot (170 g) ] [  Add  ]│ 6  │                              │
└──────────────────────────────┘    └──────────────────────────────┘
```

It opens over the whole screen with `FullModalService`, not as a bottom sheet: a bottom sheet grows with its content and doesn't scroll.

### 1. Header

- Back or close on the left, 44 px. The name beside it, 17 px, weight 600, on at most two lines and then cut with "…". The full name stays available to screen readers.
- The header stays in place while the rest scrolls.

### 2. Summary

- Calories on the left: `.num`, 40 px, weight 600, `--text`, with "kcal" under it in `--text-2`. The same size as the day's total on Log.
- Protein, fat and carbs beside it, always in this order: grams in `.num`, 22 px, weight 600, with the name under them, 13 px, `--text-2`.
- Above each macro a pill with its share of the calories: `--surface-2`, text 12 px in `--text-soft`, and an 8 px swatch in the macro's colour. The macro colours are fills and don't carry text.
- The share is a macro's calories (4, 9 and 4 kcal per g) out of the three together, as in the split bar on Log. With none of the three it is "–".
- While the amount is refused or empty, the figures show "–" and the layout doesn't move.

### 3. Actions

- A row of small buttons (`.btn-secondary`, an icon and a word) for what can be done with the item itself, such as Edit. No row when there is none.
- Deleting a logged entry is not here but at the end of the scroll, as red text.

### 4. Impact on targets

- Four rings: calories, protein, fat, carbs. Each shows how much of the day's target **this amount** uses, not the day so far.
- 64 px wide, a 5 px line on a `--surface-2` track. The macros use their own colours. Calories use `--text`, as the accent is kept for actions and expenditure.
- The percentage is inside, `.num`, 18 px. Over 100% the ring is full and the number goes on.
- The whole section is left out while the user has no targets. It never shows empty rings.

### 5. Breakdown

One kind of row, for every list of values:

- Name on the left, value in the middle, percentage on the right; 15 px, the numbers in `.num`.
- Under it a bar, 8 px high, on a `--surface-2` track. With a target: "15.3 / 140 g" and the bar filled to the percentage. Without one: the value alone, with no bar.
- Rows are 16 px apart; a section starts with `.heading-section` and `--gap-section` above it.

What the rows hold depends on the item:

| Item | Sections |
| --- | --- |
| Food | The nutrients for the amount; then "Per 100 g" with calories and the same nutrients |
| Recipe | The nutrients for the amount; then "Ingredients": name and grams, calories, and share of the recipe's calories, with the bar in `--text-3`; then "Per serving", and "Per 100 g" when it has a cooked weight |

**The nutrients** ([ADR 0008](adr/0008-nutrients-on-foods.md)) that have a value start with the main ones, always in this order:

1. Protein
2. Fat, and indented under it Saturated fat
3. Carbs, and indented under it Sugars
4. Fibre
5. Salt

- The indented rows start 16 px further in, with the name in `--text-2`. Fibre and salt are rows of their own: on a UK label fibre is not part of the carbs.
- After them come the other groups of ADR 0008, each under its own small heading: Carbs, Fats, Amino acids, Vitamins, Minerals, Other. Within a group the order is that of the record. A group without any value has no heading.
- Only protein, fat and carbs have a target. Every other nutrient shows a value without a bar or percentage, in rows 8 px apart, so that a food with many of them stays short.
- Numbers have at most two decimal places below 10 and one from 10 up, without zeros at the end. A value above 0 that would round to 0 reads "<0.01".
- In a recipe, a sum with an ingredient missing reads "at least 5.6 g".

**The nutrients without a value** come last in the breakdown for the amount, in one row that opens and closes:

- Closed, which it is each time a window opens: "No data for 12 nutrients" in `--text-2` with a chevron, over the full width and at least 44 px high. It is a button that tells screen readers whether it is open.
- Open: their names under it, by group and in the same order, each with "–". For an own food, a line above them says that values can be added with Edit.
- It is left out when nothing is missing. A nutrient moves out of it as soon as it has a value.
- "Per 100 g" and "Per serving" list the same nutrients with a value and don't repeat this row.

### 6. Amount bar

Fixed at the bottom, on `--surface` with a `--line` border above it.

**At rest:** the field and the main button side by side, the field taking about 60% of the width. Tapping the field starts typing.

**While typing**, on top of the keyboard, from the top down:

1. **The field**, over the full width, 60 px high, radius `--radius-md`, `--surface-input`, with a 2 px `--accent-text` border. The number is `.num`, 32 px, weight 600, on the left. The unit is on the right, 15 px, `--text-2`. The old number is selected, so typing replaces it.
2. **The unit chips** in one row that scrolls: Grams first, then the servings in their own order. Grams is short and always in view, and the chosen chip is scrolled into view. With one unit there are no chips.
3. **The main button**, `.btn-primary`, over the full width.

Also:

- Changing the unit keeps the weight, as today.
- The phone's own keyboard is used, with `inputmode="decimal"`. A keypad of our own would lose what the phone offers, such as its accessibility settings and external keyboards.
- The window scrolls to the top when typing starts, so the summary shows above the bar.
- An error shows directly under the field, in `--danger-text`, and is announced. The main button is disabled until the amount is right.
- On opening from Add food the field is ready to type in. In the windows for changing something it is not, so the details can be read first.

## Each window

| Window | Summary | Actions | Impact | Breakdown | Amount bar | Main button |
| --- | --- | --- | --- | --- | --- | --- |
| Add a food | yes | Edit, for an own food | yes | food | servings and grams | Add |
| Add a recipe | yes | Edit | yes | recipe | servings; grams with a cooked weight | Add |
| A logged food | yes | – | yes | food | the unit it was logged in | Save |
| A logged recipe | yes | – | yes | without ingredients | servings; grams with a cooked weight | Save |
| A quick add, new or logged | what is typed | – | yes | – | calories take the place of the amount | Add or Save |
| Food editor | what is typed, for the weight it is typed for | – | – | the form | – | Save food |
| Recipe editor | one serving | – | – | ingredients | for the ingredient being changed | Save recipe |

- **A logged entry** also has its time, as a row under the summary, and Delete at the end. It shows the copy made when it was logged, so correcting the food later changes nothing here. A logged recipe keeps the recipe's totals but not its ingredients, so none are listed.
- **A quick add** has a big calories field in the amount bar, without chips. Name and the three macros are normal fields in the scrolling part. A macro left out shows "–". It has no other nutrients.
- **The food editor** keeps its fields and their order. The summary above them follows what is typed. Below the four required values, "More nutrients (optional)" has fields for saturated fat, sugars, fibre and salt, as a label has them, and for every other nutrient that has a value. The rest are in a part under them that opens on a tap, "Add other nutrients", by group. A field typed there stays where it is until the food is saved. Each field shows its unit. An empty field stays unknown. An error in the closed part opens it.

### Recipes

- **The unit chips** are Servings, then Grams when the recipe has a cooked weight. This is the one case where Grams isn't first: servings are how a recipe is always logged.
- **The editor**, from the top: name; the summary for one serving, with the whole recipe's calories in a line under it; "Ingredients"; number of servings; cooked weight, marked as optional.
- An ingredient is the breakdown row above. Tapping it opens the same amount bar for its grams. Removing is a swipe, with Undo.
- "Add ingredient" opens the list of Add food. Picking a food shows the same window as adding it to the log, in grams only, with "Add to recipe" as its button.

## Both themes and small phones

- Only tokens for colours, never fixed values, so dark and light both follow.
- Text has a contrast of at least 4.5:1 and touch targets are at least 44 px.
- Colour never says something alone: each ring, bar and pill also has its name and number.
- At 360 × 640 with the keyboard open, the header, the summary, the field and the main button are all on screen. The space gives way in this order: the pills above the macros, then the gaps.
- Rings and bars are hidden from screen readers; the text says it: "Protein, 15.3 g, 11% of the day's target".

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
