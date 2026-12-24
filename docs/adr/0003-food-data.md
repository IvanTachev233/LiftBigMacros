# 0003. Food data: own foods and Open Food Facts' UK products

- **Status:** Accepted (Ivan, 2026-12-24; the decisions are his, from the plan review of 2026-12-22. The open question for task M8a stands and is answered there as an addendum)
- **Date:** 2026-12-22

## Context

Quick logging needs foods to pick from. Ivan's log is mostly UK branded products. His current app can't export own foods or recipes as files, so those are re-entered by hand whatever is chosen here.

Facts checked on 2026-12-22:

- **Open Food Facts:** 203,379 UK products. No UK-only file: the full CSV is about 0.9 GB compressed and is filtered locally. The columns needed come to an estimated 35 to 80 MB. Its API allows 10 searches a minute per IP and its docs say not to use it for search-as-you-type. The database is under ODbL, the contents under the Database Contents License: credit and a link in the app, changes shared back, and its docs say not to mix it with other product data. How many UK products have complete macros was not found.
- **UK CoFID 2021:** about 2,900 generic foods, Open Government Licence.
- **USDA FoodData Central:** public domain.

## Options considered

### Option A — Own foods first, then Open Food Facts' UK products in their own table

- Pros: the only open source that covers UK brands; fits Neon's 1 GB with room to spare; local search is fast and has no rate limit.
- Cons: licence duties (credit, separation, sharing back); crowd-sourced quality varies; an import to run and refresh.

### Option B — Open Food Facts' live API

- Pros: no import, always current.
- Cons: ruled out by its own limits for a search field.

### Option C — A generic dataset (CoFID or USDA), with or instead of A

- Pros: clean, reviewed values for unbranded foods.
- Cons: no UK brands; mixing it with Open Food Facts in one table goes against that project's guidance.

### Option D — Own foods only

- Pros: no licence, no import.
- Cons: every product typed in by hand; a slow switch.

## Decision

Option A (Ivan, 2026-12-22, Q12).

- Own foods and recents come first and work without any dataset.
- Open Food Facts' UK products are filtered from its export into their own table, keeping only products with complete energy, protein, fat and carbohydrate values, and searched locally.
- Its credit and link are shown in the app.
- Generic datasets are left out of the MVP. If added later they go in a separate table.
- A database product can be copied into own foods to correct it (Q31).
- Barcode scanning is left out of the MVP and is the first addition after the switch (Q18). The table keeps the barcode for it.

## Consequences

- The import measures first: how many UK products have complete macros, and the real table size. Both go in the build log.
- Downloading the export is a 0.9 GB file from a third party; Ivan approves it when the task starts.
- Open question for task M8a, before the import: what sharing back means for a correction a user makes to their own copy of a product. The docs read on 2026-12-22 say changes "must be shared back"; whether that covers a private copy has to be read from the licence and the project's reuse guidance, and answered here as an addendum.
- The table is refreshed by running the import again; there is no schedule in the MVP.
- Log entries keep a copy of the values they were logged with, so a refresh or a correction never changes past days.
