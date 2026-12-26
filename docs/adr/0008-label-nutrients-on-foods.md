# 0008. Label nutrients on foods: saturated fat, sugars, fibre and salt

- **Status:** Proposed (that the MVP has more nutrients is Ivan's decision, 2026-12-25. Which ones, and the rules below, are Claude's and wait for his confirmation)
- **Date:** 2026-12-25

## Context

A food holds calories, protein, fat and carbs, and the spec left micronutrients out of the MVP. The reference screens for the food windows ([food-windows.md](../food-windows.md)) list many more values, and Ivan asked for more nutrients in the first version.

A value is only worth a row if it can be filled in. There are three sources:

- **The label**, typed by the user. A UK label gives energy, fat, saturates, carbohydrate, sugars, protein and salt, and often fibre.
- **The full export of the app Ivan uses now** (checked 2026-12-25). It has columns for about 50 nutrients. Of the foods with values, most have saturated fat, sugars, fibre and sodium; the fatty acids, amino acids, vitamins and minerals are missing more often.
- **Open Food Facts** (record 0003), which is filled in from labels. How often each value is present is measured in task M8a.

## Options considered

### Option A — The label's nutrients: saturated fat, sugars, fibre and salt

- Pros: all three sources have them; four more fields are quick to type; few gaps.
- Cons: less than the reference screens show.

### Option B — Everything the reference screens show

- Pros: the same detail as the app Ivan uses now.
- Cons: labels don't have it, so foods typed by hand or taken from Open Food Facts would have mostly gaps; about 50 values to store, copy and add up.

### Option C — Only fibre

- Pros: the smallest change.
- Cons: leaves out values that are on every label.

## Decision

Option A. (draft — Ivan to confirm)

- **Each is optional.** A food still needs only calories, protein, fat and carbs. A value left out is unknown, which is not 0.
- **Stored** per 100 g next to the macros, and copied wherever those are: into a recipe's ingredients, and into a log entry when it is logged. Past entries never change, so those logged before this have none.
- **Limits:** each is 0 to 100 g per 100 g with one decimal place, salt with two. Saturated fat is at most the fat and sugars at most the carbs, each with the margin of 0.5 g for a label's rounding.
- **Fibre is a value of its own**, not a part of the carbs, as on a UK label.
- **Salt, not sodium**, as on a UK label. Where a source gives sodium, salt is 2.5 times that.
- **Sums:** when an ingredient's value is unknown, a recipe shows the sum of the known ones as "at least".
- **No targets** for these four, and calories are not worked out from them.
- Quick adds don't have them.

## Consequences

- One additive migration with columns that may be empty; nothing that exists has to change.
- The food editor grows by four fields, below the required ones and marked as optional.
- The import of own foods (M8e) reads four more columns. An imported food is never refreshed, so this has to be in place before the real import on production.
- The Open Food Facts table (M8a) gets four more columns. A product isn't dropped for missing them, and the size limit of 200 MB is measured with them.
- Adding a nutrient later is again a column that may be empty, with past entries having none. Vitamins, minerals, fatty acids and amino acids stay out of the MVP.
- Tasks M4e, M4f and M8g; M8a changes.
