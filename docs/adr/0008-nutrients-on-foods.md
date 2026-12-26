# 0008. Nutrients on foods: all that the reference shows

- **Status:** Accepted (Ivan, 2026-12-26: Option B, and that nutrients without a value go in a part that opens on a tap. What is marked as a draft below is Claude's and waits for his confirmation)
- **Date:** 2026-12-25, decided 2026-12-26

## Context

A food holds calories, protein, fat and carbs, and the spec left micronutrients out of the MVP. The reference screens for the food windows ([food-windows.md](../food-windows.md)) list many more values, and Ivan asked for more nutrients in the first version.

There are three sources for them:

- **The label**, typed by the user. A UK label gives energy, fat, saturates, carbohydrate, sugars, protein and salt, and often fibre.
- **The full export of the app Ivan uses now** (checked 2026-12-26). Next to calories and the macros it has columns for 51 nutrients, which cover the reference screens. Most foods with values have saturated fat, sugars, fibre and sodium, and many have most of the others too. An empty cell and a 0 are told apart.
- **Open Food Facts** (record 0003), which is filled in from labels. How often each value is present is measured in task M8a.

The reference shows a nutrient it has no value for as 0. With some 50 rows, that buries the ones that say something.

## Options considered

### Option A — The label's nutrients: saturated fat, sugars, fibre and salt

- Pros: all three sources have them; four more fields are quick to type; few gaps.
- Cons: less than the reference screens show.

### Option B — Everything the reference screens show

- Pros: the same detail as the app Ivan uses now; nothing of his own foods is lost in the import.
- Cons: labels don't have most of it, so foods typed by hand or taken from Open Food Facts have many gaps; about 50 values to store, copy and add up.

### Option C — Only fibre

- Pros: the smallest change.
- Cons: leaves out values that are on every label.

## Decision

Option B (Ivan, 2026-12-26). The gaps are dealt with on the screen: a window lists the nutrients that have a value, the main ones first, and those without one are in a part that is closed until it is tapped.

**The 51 nutrients**, by group. The groups, their order and which four are the main ones: draft — Ivan to confirm.

| Group | Nutrients |
| --- | --- |
| Main | Saturated fat, Sugars, Fibre, Salt (g) |
| Carbs | Starch, Added sugars (g) |
| Fats | Monounsaturated, Polyunsaturated, Trans fat, Omega-3, Omega-3 ALA, Omega-3 EPA, Omega-3 DHA, Omega-6 (g) |
| Amino acids | Cysteine, Histidine, Isoleucine, Leucine, Lysine, Methionine, Phenylalanine, Threonine, Tryptophan, Tyrosine, Valine (g) |
| Vitamins | A, D, K, B12, Folate (mcg); B1, B2, B3, B5, B6, C, E (mg) |
| Minerals | Calcium, Copper, Iron, Magnesium, Manganese, Phosphorus, Potassium, Zinc (mg); Selenium (mcg) |
| Other | Alcohol, Water (g); Caffeine, Cholesterol, Choline (mg) |

The rules (draft — Ivan to confirm):

- **Each is optional.** A food still needs only calories, protein, fat and carbs. A value left out is unknown, which is not 0. A 0 is a value and is shown as one.
- **Stored** per 100 g next to the macros, in one `jsonb` column that holds only the nutrients with a value, keyed by a fixed list in the code. They are only ever read and copied together with their food and never searched by, so 51 columns in each table would add nothing. The API checks names and limits, as the database doesn't.
- **Copied** wherever the macros are: into a recipe's ingredients, and into a log entry when it is logged. Past entries never change, so those logged before this have none.
- **Limits:** a nutrient weighs no more than the food it is in, so at most 100 g per 100 g in its own unit, with at most three decimal places as typed. Saturated, monounsaturated, polyunsaturated and trans fat and the omegas are each at most the fat; sugars and starch at most the carbs; added sugars at most the sugars; each amino acid at most the protein. All with the margin of 0.5 g for a label's rounding. When the larger one is unknown there is nothing to check against. Parts are not added up and checked together, as sources round and measure them differently.
- **Fibre is a value of its own**, not a part of the carbs, as on a UK label. The reference's "Net (Non-fiber)" is left out for that reason: carbs here already leave fibre out, and taking it off twice gives figures below 0.
- **Salt, not sodium**, as on a UK label. Where a source gives sodium, salt is 2.5 times that.
- **Sums:** when an ingredient's value is unknown, a recipe shows the sum of the known ones as "at least". A nutrient that no ingredient has is unknown for the recipe.
- **No targets** for these nutrients, though the reference has some, and calories are not worked out from them, alcohol included.
- Quick adds don't have them.

## Consequences

- One additive migration, with a column that may be empty in each of the tables for foods, ingredients and entries; nothing that exists has to change.
- The food editor asks for the four main ones in sight and the other 47 in the part that opens.
- The import of own foods (M8e) reads all 51 columns. An imported food is never refreshed, so this has to be in place before the real import on production.
- The Open Food Facts table (M8a) keeps the nutrients a product has. A product isn't dropped for missing them, and the size limit of 200 MB is measured with them.
- Adding a nutrient later is one more name in the list, with no migration.
- Tasks M4e, M4f, M8a and M8g.
