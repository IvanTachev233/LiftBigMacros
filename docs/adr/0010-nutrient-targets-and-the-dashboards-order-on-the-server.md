# 0010. Nutrient targets, and the Dashboard's order, on the server

- **Status:** Proposed (the design is Ivan's, 2026-12-26; how it is stored and the defaults marked below are Claude's and wait for his confirmation)
- **Date:** 2026-12-26

## Context

Ivan's design has a Dashboard whose cards the user can move, remove and add, and a target for each nutrient that the user can change. The specification had left out targets for nutrients other than the macros. Record [0008](0008-nutrients-on-foods.md) says which nutrients there are, and that an unknown value is not 0. The charts also need a day's nutrients added up over as much as a year.

## Options considered

### Option A — Keep both in the app, on the phone

- Pros: no change to the API; works at once.
- Cons: lost with the phone or a new installation, and different on a second device; the export of a user's data would lack them.

### Option B — Keep both on the server, with the defaults in the API

- Pros: the same on every device; part of the account, so exported and deleted with it; the API can refuse a value that makes no sense.
- Cons: a migration, two more resources, and a request more for the Dashboard.

### Adding up the nutrients

In the app, from every entry of a year, or in the API. The API already has the rules for which days count, and sends a phone one line a day in place of every entry.

## Decision

Option B, and the API adds up.

- **Targets:** a nutrient has a target to reach at least, one to stay below, or none. Only what the user changed is stored, so a corrected default reaches everybody else. The calories and macros keep the goal's targets.
- **Defaults:** the daily reference values printed on labels in the UK and the EU, and the UK's advice on fibre, sugars, saturated fat and salt. Not from the design, and to be checked by Ivan: vitamins B3, B5, E and K, copper, manganese and selenium (draft — Ivan to confirm).
- **Order:** the groups and their cards as one list. Nothing is stored while the user has the default, so a card that a later version adds shows up there.
- **Sums:** the amount, from how many foods it is known, and of how many. The app writes "at least" when they differ. An average is over the days that count for the expenditure estimate, so today and a partly logged day are left out.

## Consequences

- The API and the app each have a list of the cards, and the API one of the nutrients' defaults. Both lists of cards have to change together; a comment in each says so.
- An app that is older than the saved order leaves out the cards it doesn't know, and would save the order without them.
- The export and the deletion of an account (task Hg) have to include both.
