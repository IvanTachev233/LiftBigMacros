# 0009. Macros' own look, and five tabs

- **Status:** Accepted (Ivan, 2026-12-26, with his design handover. What is marked as a draft below is Claude's and waits for his confirmation)
- **Date:** 2026-12-26

## Context

Record [0001](0001-product-repository-hosting-and-accounts.md) has Macros look like LiftBig, with LiftBig's theme copied file by file, and the plan review settled on four tabs: Log, Trends, Library and Profile (Q32). Since then Ivan has redesigned the app's windows and handed over the result: a document, drawn screens, and a file with the colours and sizes. It has a Dashboard and a Plan that the four tabs have no place for, and it differs from LiftBig's theme in type, sizes and components.

## Options considered

### Option A — Keep LiftBig's theme and four tabs, and fit the new windows into them

- Pros: one look for both products; a change in LiftBig can be copied over.
- Cons: not the design Ivan wants; the overview and the goal would stay inside Trends and Profile.

### Option B — Macros' own theme and five tabs, by the handover

- Pros: the design as drawn; the overview and the goal have a tab each; the phone's own font reads like the rest of the phone and leaves 14 font files out of the app.
- Cons: the two apps drift apart, so a fix in LiftBig's theme has to be carried over by hand; numbers are wider than in the condensed face.

## Decision

Option B.

- **Tabs:** Dashboard, Log, Library, Plan, More. Until Dashboard and Plan are built they are hidden, and the app opens on Log. This replaces Q32.
- **More** takes what was in Profile. The Trends tab goes. Its cards move to Dashboard; until that is built, the page opens from a row in More (draft — Ivan to confirm).
- **Type:** the phone's own font for text and numbers, SF Pro or Roboto, with figures of equal width. The app ships no font files, and the logo on Log in is a picture.
- **Colour:** orange is for the main action, the active tab, the chosen day in Log's week strip, and expenditure. Anything selected is filled with the text colour.
- **Sizes:** touch targets of at least 48 px in place of 44, and buttons and fields 52 px high.
- What the handover doesn't name keeps LiftBig's value: the greens of success and the amber of a warning (draft — Ivan to confirm).

## Consequences

- `app/THEME_SOURCE.md` no longer promises the same theme. Components copied from LiftBig keep their behaviour and change their look.
- The windows are redrawn one step at a time (task R1 and those after it), so for a while some pages have the new colours, type and buttons in their old layout.
- `docs/food-windows.md` was written for the old look. It is brought in line when the food windows are built.
