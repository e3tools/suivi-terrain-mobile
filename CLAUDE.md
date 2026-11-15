@AGENTS.md

# Suivi Terrain — field app (Expo SDK 57, iOS first)

Check-in / check-out app for field staff (FT, FC, SC) and safeguard specialists. Backend:
the field monitoring API in e3MIS (`e3tools/e3MIS`, `fieldmonitoring/`; demo https://e3mis-demo.vercel.app). The spec pack is in the local
workspace (`../spec/`, `../CLAUDE.md`); its non-negotiables apply here too: server time only,
check-out never skippable, a failed check is "not counted as missed", visits go through the retry
queue (not a sync engine) and offline ones are dated by the trusted clock (`src/lib/trusted-clock.ts`,
native module `modules/trusted-clock`).

## Map of the app

| Screen | File |
|---|---|
| Tabs: Visites · Supervision (SC) · Formulaires · Historique | `src/app/(app)/(tabs)/_layout.tsx` (badge on Forms: items to review, else unsent) |
| Home (facilitator / specialist) | `src/components/home/*` via `src/app/(app)/(tabs)/index.tsx` |
| Forms home | `src/app/(app)/(tabs)/forms.tsx` |
| Nearby check-in ("¿Dónde está?") | `src/app/(app)/nearby.tsx` |
| Arrival (location, map, photo) | `src/app/(app)/arrival.tsx`, `src/components/worksite-map.tsx` |
| Camera (in-app only, no gallery) | `src/app/(app)/camera.tsx`, `src/lib/photo.ts` |
| On site → departure → exception | `on-site.tsx` (visit form card: `src/components/visit-forms.tsx`), `departure.tsx`, `exception.tsx` |
| History and visit detail | `(tabs)/history.tsx`, `visit/[id].tsx` |
| Supervision (SC only, 4th tab): tiles, visits to review, team | `(tabs)/supervision.tsx` |
| Visit to review (evidence + decision, BR-10) · positions to confirm (BR-9) | `supervision/visit/[id].tsx`, `supervision/positions.tsx` |

`src/lib/api.ts` (all endpoints, token refresh), `src/lib/queue.ts` (retry queue),
`src/lib/check-in.ts` (shared check-in flow, `arrivalParams`), `src/lib/current-visit.ts`.

## Supervision in the app (`src/lib/supervision.ts`)

Native screens for the SC with the web dashboard's data, read live from the same endpoints
(`/team/presence/`, `/review/queue/`, `/review/<id>/`, `/coordinates/…`). Online only: nothing is
cached or queued, so no decision is taken on old data. A change to supervision must be made in
both places (web `suivi-terrain-web` and here). Items decided on a screen stay hidden whatever a
reload answers. "Mark as missed" asks once (thumb slip); a simulated position needs a note and
opens the case. RdP/admin stay web-only (`(app)/_layout.tsx`). Still on the web only: team member
page, worksite page, weekly warning, pauses, high risk, configuration.

## Visit forms and sub-project lifecycle

- `src/lib/forms/lifecycle.ts` mirrors e3MIS `trackableobjects/lifecycle.py`: a record's stage is
  the server's plus the rules of answers not sent yet, so the next form opens offline.
- `src/lib/forms/visit.ts`: on a site whose record type `creates_worksite` (COSO "Sous-projet"),
  forms saved during a visit carry `visit_key` = the check-in idempotency key
  (`CurrentVisit.checkinKey`); form 1 also carries `worksite_id`. `departure.tsx` blocks check-out
  until one is saved, or the agent gives a reason (`form_missing_note` → review).
- Worksites carry `record_id` / `record_client_uuid` (the sub-project record), passed through
  `arrivalParams` and `nearby.tsx` into `CurrentVisit.worksite`.
- `src/lib/forms/site-check-in.ts`: check in at a record's site (syncs, then finds the site in
  `/me/worksites/`). Used by "Nouveau sous-projet" (form 1 with `then=checkin`) and the record
  screen's "Pointer sur ce site". On sub-project records the Formulaires tab does not offer new
  follow-ups: they are filled during a visit (decided 2026-10-09).
- On sub-project visits `on-site.tsx` skips the "État du chantier" status questions (F2 covers
  them) and goes straight to departure.
- Administrative-level fields honour `min_admin_level_order` (`UnitPicker` `minOrder`): form 1
  accepts a village only. The village's zone and radius show under the picker.
- Offline, `offline-cache.ts` keeps my sites without a confirmed position in the nearby list
  (unranked). `useFocusRefresh` also reloads when the app returns to the foreground, so a position
  confirmed on the dashboard shows its circle without a restart.

## MIS forms (offline-first, `src/lib/forms/`)

Forms come from e3MIS's `/api/v1/forms/` (see e3MIS `CLAUDE.md`). Unlike visits, they work with no
signal at all (merge plan D2):
- `db.ts` — SQLite (`expo-sqlite`): `docs` + ordered `outbox`. `db.web.ts` is a localStorage stand-in
  for web UI checks only.
- `store.ts` — in-memory state written through to SQLite; `useForms(selector)` must return a stable
  slice (`s => s.records`), not a new array. Saving is local-first: `saveRecord`/`saveResponse` queue
  one outbox op per item (a later edit of a queued item just updates its answers).
- `sync.ts` — push outbox (ordered batches) → upload photos whose owner now has a server id → pull
  changes since `lastServerTime`. Runs on sign-in, reconnect (NetInfo), foreground, after each save and
  "Sync now". Server outcomes other than created/updated/duplicate become `attention` on the item
  (screen `forms/attention.tsx`: keep server / keep mine / fix / discard). Nothing is dropped silently.
- `schema.ts` — reads MIS schemas like the server: all pages, `order`, display conditions (values
  compared as text, `True`/`False` for booleans), checks. Geolocation answers are `"lat lng accuracy"`.
- Keys: `client_uuid` for items created on the phone, `s:<id>` for items from the web.
- Form photos use the same in-app camera (`/camera?purpose=form`, no gallery, BR-11); the answer is the
  `"Attachment"` marker and the file uploads after the answers.
- Local data is per user and wiped on sign-out (the sign-out warning counts unsent forms too).


- **Retry queue, not a sync engine.** Every write goes through `submit()` with a fixed idempotency
  key. Photos never block other ops; order is kept per visit for the rest.
- **Photo upload uses `expo/fetch` + an `expo-file-system` `File`.** The legacy React Native
  `{ uri, name, type }` FormData failed silently on device. Do not revert.
- **Photos are compressed on device** (long side ≤1280 px, ~200 KB). This strips EXIF by design.
- **i18n:** every string goes through `t()`. `src/i18n/fr.ts` is the source; `en.ts` and `es.ts`
  are typed `Dictionary`, so a missing key fails `tsc`.
- **React Compiler lint:** no synchronous `setState` in effects (set state in promise callbacks or
  handlers) and no impure calls during render (`useState(() => Date.now())`).
- **Typed routes:** after adding a screen, run `npx expo start` once to regenerate
  `.expo/types/router.d.ts`, or `tsc` rejects the new path.
- **Backend compatibility:** builds already in TestFlight keep sending their field names; change the
  backend to accept both before renaming anything in the app.
- `react-native-maps` uses Apple Maps on iOS (no key). Android uses Google Maps with the key in
  `GOOGLE_MAPS_ANDROID_API_KEY` (EAS secret; `.env.local` locally; read by `app.config.js`). The key
  lives in Google Cloud project `suivi-terrain-maps`, restricted to this package + the EAS and local
  debug SHA-1s and to Maps SDK for Android (budget alert 1 EUR). A build without the key hides the
  map on Android instead of crashing.
  `worksite-map.web.tsx` is a no-op so the web build still runs.

## Demo and production apps

Two apps from the same code (`app.config.js`, `APP_VARIANT`):
- **Production** (`production` iOS, `preview` APK): “Field Monitoring”, `org.e3initiative.fieldmonitoring`,
  ASC 6816637659, server `https://mis.coso.gouv.bj`.
- **Demo** (`demo` iOS, `demo-preview` APK, `development`): “DÉMO Field Monitoring”,
  `org.e3initiative.fieldmonitoring.demo`, own ASC app, server e3mis-demo, DÉMO icon and the orange
  band of `src/components/environment-band.tsx` on every screen.
Every TestFlight *What to Test* note starts with `SERVER: DEMO` or `SERVER: PRODUCTION`. Icons are
generated by `../materials/tools/build-app-icons.mjs`.

## Commands

```bash
npx tsc --noEmit && npx expo lint && npx expo-doctor   # run before calling anything done
npx expo start                                         # dev; web build (w) is fine for UI checks
EAS_BUILD_NO_EXPO_GO_WARNING=true eas build -p ios --profile production --auto-submit --non-interactive --no-wait
```

Release: `eas.json` production profile points at the Vercel API, build numbers auto-increment
remotely, `ascAppId` 6816637659 is set, so builds submit to TestFlight without an Apple login.
The iOS Simulator has no camera: photo capture can only be tested on a phone. Web-build photos do
not load (they need the auth header, which only native `expo-image` sends).

End commit messages with the `Co-Authored-By` line the session provides.
