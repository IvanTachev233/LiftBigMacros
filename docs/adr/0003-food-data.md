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

## Addendum, 2026-12-26: sharing corrections back, and the credit (task M8a)

Read on 2026-12-26: Open Food Facts' [data page](https://world.openfoodfacts.org/data) and [terms of use](https://world.openfoodfacts.org/terms-of-use), its page on [reuse and the licence](https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/tutorials/license-be-on-the-legal-side/), the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/) (ODbL) and the [Database Contents License 1.0](https://opendatacommons.org/licenses/dbcl/1-0/). The project's wiki page on the licence and its support pages could not be opened. This is Claude's reading of the texts, not legal advice (draft — Ivan to confirm).

**Does a correction that a user makes to their own copy of a product have to be shared back? No.**

- The duty to share is on a *derivative database*, made from the whole or a substantial part of the original (ODbL 1), that is *publicly used* (ODbL 4.4 a). The few products a user copies are no substantial part, though the licence names no threshold.
- "Publicly" means to people other than "you" (ODbL 1), and an own food is seen by the user who made it and by nobody else. The licence doesn't say whether "you" is here the user or whoever runs the app. If it is the latter, a user who sees their own correction is already someone else, and the answer rests on the first point alone.
- The data page puts it in short: who publicly uses an adapted version offers that version under the same licence and shares the changes. So the "must be shared back" of the docs is about public use too, not about every change. The page also asks apps whose users add or correct products to send that back to Open Food Facts, "in the spirit of" the licence. That is a wish, not a duty. Offering it to the user would be a feature of its own, and is not planned.
- This changes as soon as a user's corrected foods are shown to others. The product table must then be looked at again.

**The product table itself is a changed database, and is publicly used once others use the app.** It is a selection of products and columns with rounded values. What follows from that:

- It stays under the ODbL, and whoever uses the app can get either the whole table or the method that makes it (ODbL 4.6). The method is enough, and it is public: the tool `api/src/products/` in this repository makes the table from the export and changes nothing by hand.
- For that to stay true, nothing else goes into the table: no corrections, no own foods, no other source. Own foods and the table are independent databases next to each other, which the licence allows (ODbL 4.5 a).

**The credit.** On the search screen and in Profile, with the links:

> Contains data from [Open Food Facts](https://world.openfoodfacts.org), available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/).

This is the data page's own example. In Profile a second line names the licence of the single entries, the [Database Contents License](https://opendatacommons.org/licenses/dbcl/1-0/), and links to the tool. Pictures of products have a licence of their own (CC BY-SA) and are not used.
