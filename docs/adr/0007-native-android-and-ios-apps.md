# 0007. Native Android and iOS apps

- **Status:** Proposed (going native now is Ivan's decision, 2026-12-25. The points marked as drafts below are Claude's and wait for his confirmation)
- **Date:** 2026-12-25

## Context

Record 0001 chose an installable web app first, with Android through Play later from the same code (Q15), and left iOS out. Task M2d was to add the service worker, manifest and icons. Before it started, Ivan pointed out that LiftBig is an Ionic app packaged for Android and iOS, and decided that Macros is packaged the same way now.

What exists: `app/` is Ionic 8 and Angular 20 without Capacitor. It calls the API at `/api`, on the address it is served from, and keeps its tokens in `localStorage`. The API serves the built app and accepts no other origin.

Facts checked on 2026-12-25:

- LiftBig uses Capacitor 8 with both native projects. It releases on Google Play; iOS has not been released, so there is no iOS release to copy.
- Capacitor 8 needs Android Studio 2025.2.1 and Xcode 26.0 or newer ([environment setup](https://capacitorjs.com/docs/v8/getting-started/environment-setup)). The Mac used for building has a newer Android Studio, but Xcode 16.4.
- A Capacitor app runs its pages on `https://localhost` on Android and `capacitor://localhost` on iOS by default ([configuration](https://capacitorjs.com/docs/v8/config)). To the API these are other origins.
- Capacitor's [security guide](https://capacitorjs.com/docs/guides/security) says to keep tokens in the Keychain or Keystore, and its [Preferences page](https://capacitorjs.com/docs/apis/preferences) says that a mobile system may clear `localStorage`.
- LiftBig is on Capacitor 8.5.3. (Corrected in task M2d: this record first said 8.2.0, from an old note of LiftBig's about broken safe-area insets on 8.5.x. On 8.5.3 they are right on web views 133 and 159.)

Not checked: Apple's and Google's current rules and prices for test and store releases. Tasks Hh and Hi check them before anything is set up.

## Options considered

### Option A — Installable web app first (record 0001)

- Pros: no signing, no stores and no second release path; a deploy updates every user at once.
- Cons: not the kind of app LiftBig is; the work on installing and the service worker isn't needed once the native apps exist; tokens stay in browser storage.

### Option B — Capacitor for Android and iOS now

- Pros: the same kind of app as LiftBig, whose Android project, plugins and release automation can be followed; tokens in the system's secure storage; the app's files are on the phone, so it opens without a connection and without a service worker; the camera is in reach for barcode scanning later (Q18).
- Cons: signing and a release path for each system; an installed app can be older than the API; iOS needs a newer Xcode and an Apple developer account, and has no LiftBig release to follow.

### Option C — Native Android now, iOS later

- Pros: everything it needs is in place and proven in LiftBig.
- Cons: not what Ivan asked for.

## Decision

Option B (Ivan, 2026-12-25). It changes the "App kind" line of record 0001 and Q15. Everything else in 0001 stays.

How, each point a draft — Ivan to confirm, except where it says otherwise:

- **Order:** Android first. iOS has its own tasks, so waiting for Xcode or the Apple account holds up nothing else.
- **Versions:** LiftBig's Capacitor and plugin versions, moved together with LiftBig.
- **App id:** `com.liftbig.macros` on both systems (confirmed by Ivan, 2026-12-25). It can't be changed once the app is in a store. The name is "LiftBig Macros", still a draft.
- **Web build:** it stays, served by the API as built in M2e, for development, the end-to-end check of the image and use on a computer. It gets no service worker or manifest.
- **API address:** native builds call `https://macros.liftbig.co/api`, or staging's. The API accepts the two Capacitor origins and no others. The web build keeps `/api`.
- **Sessions:** native builds keep both tokens in the Keychain or Keystore with the plugin LiftBig uses. The web build keeps `localStorage`.
- **Releases:** testing tracks first, Play's internal testing and Apple's TestFlight. A public store release waits for the consent and privacy texts, as open registration does (record 0005).

## Consequences

- M2d becomes the Capacitor project for Android. New tasks: M2n (API address and origins), M2o (secure storage), M2p (no connection), M2q (iOS), Hh (Android release) and Hi (iOS release).
- The switch (M8d) waits for the Android release, since the installed app is what Ivan will log in.
- An installed app can be older than the API, so an API change has to keep working for released builds. LiftBig's update check is the pattern to copy; it has no task yet.
- The content security policy the API sends covers only the web build. The native build needs its own.
- A file download works differently in a native app, so the export (Hg) needs the system's share sheet there. Choosing a file for the import (M5b) is to be checked on both systems.
- Error tracking (Hf) covers native crashes too.
- Signing keys and store accounts are Ivan's. None of them goes into this public repository.
- Risk accepted: more to build before the first tab screens are on a phone, and two release paths kept by one person.
