# Where the theme comes from

LiftBig Macros began with LiftBig's theme and a few of its shared components. Since [ADR 0009](../docs/adr/0009-macros-own-look-and-five-tabs.md) it has a look of its own, so the theme is no longer copied. The components keep LiftBig's behaviour: when that changes, compare against the source below and carry the change over by hand.

- **Source:** the public repository `IvanTachev233/LiftBig`, folder `liftbig-app/`
- **Commit:** `78672d83e20c2f1c75386388753d21c68e6e992a`, on LiftBig's branch `L3a-Feature-Flags` and also contained in `origin/master`
- Paths are the same in both apps unless noted.

## Copied unchanged

| What | Files |
| --- | --- |
| Components | `src/app/shared/ui/`: `code-field.component.ts`, `large-title.component.ts`, with `code-field.component.spec.ts` and `tab-header.spec.ts`; the bottom sheet: `bottom-sheet.component.*`, `bottom-sheet.service.ts` and `bottom-sheet.spec.ts`; `swipe-delete-row.component.ts`; the week strip and the chips: `week-strip.component.*` and `chip-group.component.*` (the sheet and the week strip with other styles); the `⋯` menu: `overflow-menu.service.ts` and its spec |
| Mailed codes | `src/app/core/email-code.ts` |
| The device's day | `src/app/core/local-date.ts` |
| Start-up and tests | `src/zone-flags.ts`, `src/polyfills.ts`, `src/test.ts`, `src/app/core/theme.service.spec.ts` |
| Tool settings | `.browserslistrc`, `.editorconfig`, `.eslintrc.json`, `.nvmrc`, `karma.conf.js`, `tsconfig.json`, `tsconfig.app.json`, `tsconfig.spec.json` |

## Copied and changed

| File | Change |
| --- | --- |
| `src/theme/tokens.scss`, `variables.scss`, `_components.scss`, `_screens.scss`, `src/app/pages/tabs/tabs.scss` | Restyled by Ivan's design: other colours, the phone's own font instead of font files, a type scale, other sizes. Without the styles of parts Macros doesn't have |
| `src/app/shared/ui/tab-header.component.ts` | Measures the large title again when it gets its size, so that the title isn't shown twice |
| `src/global.scss` | Without the styles Macros has no use for: set inputs, section title, cards, date pickers, exercise names, the personal-best trophy, and the import of `_workout.scss`. Loads Macros' own `_macro-colours.scss`. The logo is a picture. The links in `.auth-footer` have a touch target of at least 48 px; `.auth-form .password-rule` sits as close to its field as `.field-error` |
| `src/app/core/theme.service.ts` | Styles both system bars through Capacitor's `SystemBars` (`native.ts`), where LiftBig's plugin styles the status bar alone; stores the choice under `macros-theme`; tells which theme shows, for the charts |
| `src/app/core/auth.service.ts` | Email and password only, with no name, role, consents or invitations; no waiting changes or sessions without a refresh token; takes over a session another tab renewed and ends with it when another tab signs out; asks the API for the signed-in user; changes the password, which is in LiftBig's `profile.service.ts`, and holds back every refresh until that has ended; keeps the pair of a password changed in another tab |
| `src/app/core/auth.interceptor.ts` | Sends the token to the API of that build only; after a 401 doesn't repeat a request for someone who has signed in since |
| `src/app/core/token-store.ts` | Without the key of LiftBig's first builds; takes secure storage from `native.ts`; on the web it can be read at once and tells when another tab signed out |
| `src/app/core/auth.guard.ts`, `signed-out.guard.ts` | Only `/login` and `/log`, as there are no roles |
| `src/app/core/auth.testing.ts` | Tokens without a role, with the user id as the subject; also clears a spec's stored session |
| `src/app/core/auth.service.spec.ts`, `auth.interceptor.spec.ts`, `token-store.spec.ts` | Follow the changes to the files they test |
| `src/app/pages/login/` | The email never goes in the URL, which the server logs, but in the navigation's state; errors show under the fields instead of in a toast (confirmed by Ivan, 2026-12-24). In `login.page.scss` "Forgot password?" has a touch target of 48 px |
| `src/app/pages/register/` | Email and password only: no name, role, Terms or consents; passwords over 72 bytes are refused; errors show under the fields (confirmed by Ivan, 2026-12-24). Shows and checks Macros' password rule; says so when registration is closed |
| `src/app/pages/verify-email/` | The address comes from `pending-email.ts` instead of the URL; without one it opens Login instead of Register (confirmed by Ivan, 2026-12-24) |
| `src/app/pages/forgot-password/` | The email comes from and goes to Login in the navigation's state; passwords over 72 bytes are refused; shows and checks Macros' password rule; the notice after "Resend code" promises less, as the API doesn't say when it skips a mail (confirmed by Ivan, 2026-12-24) |
| The specs of these four pages | Follow the changes. On all four, the form can't be used while a request is running |
| `src/app/pages/tabs/tabs.page.*` | From `athlete-tabs.page.*` and `tabs.page.spec.ts`, with Macros' tabs, icons of its own and no resume bar; a line above the tab bar while there is no connection |
| `src/app/pages/more/` | From LiftBig's profile: the theme and account rows, laid out by Ivan's design |
| `src/app/pages/more/change-password-sheet.component.*` | The template is in a file of its own and is a form, so Enter sends it; checks and shows Macros' password rule; the helper line says that other devices are signed out; names the account in a hidden field for password managers; puts the focus back in the current password after an error; can't be closed while a request runs, and closes when the session ends |
| `src/app/shared/ui/undo-toast.service.ts` | No resume bar to sit above, but a tab's own buttons. Hiding the page sends a waiting delete at once; Undo counts from the tap, not from when the toast has slid out; when the user signs out or changes, the toast goes at once and its delete is not sent (draft — Ivan to confirm). Where the toast goes is a function that other notices use too |
| `src/app/shared/ui/destructive-actions.spec.ts` | Only the swipe row and the undo toast, with foods; follows the changes to the toast |
| `package.json`, `angular.json`, `src/index.html`, `src/main.ts`, `src/app/app.module.ts` | With Capacitor's core, Android, iOS, App, Network and Preferences packages and the secure storage plugin only, at LiftBig's versions but pinned exactly; with LiftBig's chart packages and, unlike LiftBig, `@angular/cdk`, which `ng2-charts` asks for, so that npm's peer checks can stay on; without Sentry, icons and the manifest; three native build configurations (`npm run native`, `native:staging`, `native:local`) in place of LiftBig's staging and docker ones; a content security policy in the page; `ng serve` on port 4300 (draft — Ivan to confirm), because LiftBig's containers use 4200. The `test` script is a single headless run (`ng test --watch=false --browsers=ChromeHeadless`) instead of `ng test` |

## Written for Macros

`src/app/core/native.ts` (what only the installed app has), `theme-system-bars.spec.ts` and `token-store-native.spec.ts`; `src/app/core/connection.service.ts` (whether there is a connection) and its spec, `src/app/pages/tabs/no-connection.spec.ts` and `src/app/pages/login/unreadable-storage.spec.ts`; `src/app/core/last-day.service.ts` (the day kept on the phone) and `src/app/pages/log/last-day.spec.ts`; `src/app/app.component.ts` (the phone's back button) and its spec; `src/environments/environment.native*.ts` and `src/app/core/native-api-address.spec.ts` (the API address of each native build); `capacitor.config.ts`; `android/`, made by `npx cap add android`, with the icon, splash screen, `MainActivity.java` and the backup setting changed on the pattern of LiftBig's. `src/app/core/pending-email.ts` and its spec; `src/app/core/account-form.ts` (the checks and messages Login, Register, Reset password and Change password share) and its spec; `src/app/core/registration.service.ts` (whether registration is open) and its spec; `src/app/core/wrong-tries.ts` and its spec (the messages after too many wrong passwords or codes); `src/app/core/nutrition.ts` (the amounts and totals, by the API's rules), `typed-number.ts` (reads a typed decimal), `foods.service.ts` (the user's own, recent and frequent foods) and `save-error.ts` (the messages for a failed save or load), each with its spec; `src/app/core/food-log.service.ts` (the food log, one day at a time) and its spec; `src/app/shared/ui/notice.service.ts` ("Added …" with Undo, looking like the undo toast) and its spec; `src/app/shared/ui/full-modal.service.ts` (opens a component over the whole screen); `src/app/core/local-date.spec.ts`; `src/app/shared/page.testing.ts` (the page specs' helper); `src/app/core/weigh-ins.service.ts` (the weigh-ins and the trend weight) and its spec; `src/app/pages/trends/`: the Trends page with the weight card, the weight page with its chart and ranges, the weigh-in sheet, their specs and `trends.testing.ts`; `src/app/pages/log/`: the Log tab with its sheets, the add flow and their specs; `src/app/pages/library/`: the Library tab, the food editor with its form (`food-form.ts`), their specs and `food.testing.ts`; `src/app/app-routing.module.ts` and its spec, on the pattern of LiftBig's; `src/app/pages/more/more.page.spec.ts`; `src/theme/_macro-colours.scss` (the colours of protein, fat and carbs, loaded from `src/global.scss`) and `macro-colours.spec.ts`; `src/theme/colour.testing.ts` (the colour maths of the theme's specs) and its spec; `src/theme/theme.spec.ts`; `src/theme/base.spec.ts` (the sizes and colours of the shared parts); `src/app/shared/ui/icons.ts` (the design's own icons); `src/environments/environment.ts`; `proxy.conf.json`; `.gitignore`.

## Left out

`src/theme/_workout.scss`; the other components in `src/app/shared/ui/` (confirm sheet and the rest), which later tasks copy when a screen needs them; everything about workouts, programs, coaching, consents and offline saving.
