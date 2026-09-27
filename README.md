# Suivi Terrain — Mobile

Field app for FT, FC, SC and safeguard specialists. Expo SDK 57, React Native, TypeScript,
Expo Router. French, English and Spanish through `src/i18n` (`fr.ts` is the source; `en.ts` and
`es.ts` must mirror its keys, which TypeScript enforces). The FR / EN / ES switcher on the sign-in
screen and home header saves the choice on the phone and on the user's profile.

## Run

```bash
npm install
cp .env.example .env        # EXPO_PUBLIC_API_URL for a physical device
npx expo start              # i = iOS simulator, a = Android emulator
```

The backend must be running (`../backend`). Camera and location need a real device or a
simulator with a set location; the iOS Simulator has no camera, so photo capture must be tested
on a phone. RdP and admin accounts are pointed to the web dashboard.

## Flows

| Screen | File |
|---|---|
| My day (FT/FC/SC): presence vs own threshold, worksites oldest-first, banners | `src/components/home/facilitator-home.tsx` |
| Quota tracker (specialists): fortnight / monthly mission, least-recently-visited ranking | `src/components/home/specialist-home.tsx` |
| Where are you? — nearby worksites, rotation notice, "not listed" | `src/app/(app)/nearby.tsx` |
| Arrival — location card (distance computed by the server), map with the check-in zone, in-app photo | `src/app/(app)/arrival.tsx`, `src/components/worksite-map.tsx` |
| In-app camera (no gallery anywhere); long side capped at 1280 px, ~200 KB target | `src/app/(app)/camera.tsx`, `src/lib/photo.ts` |
| On site — timer + three-field status form | `src/app/(app)/on-site.tsx` |
| Departure — summary, departure fix, next nearest site | `src/app/(app)/departure.tsx` |
| Exception — "This visit is not counted as missed", reason | `src/app/(app)/exception.tsx` |

## Behaviour that matters

- **Server time only.** The app never sends a timestamp that is stored; queued submissions carry
  their capture time as metadata only.
- **Capture token** requested before the camera opens (BR-11).
- **Retry queue, not a sync engine** (`src/lib/queue.ts`): every write is queued with its
  idempotency key and sent immediately; on network failure it is kept on the phone and retried
  in order. Sign-out warns if anything is pending.
- **Location** is read once at check-in and once at check-out, foreground only. The map on the
  arrival and nearby screens shows the live position (blue dot) only while that screen is open. Background
  location, audio and media-library permissions are blocked in `app.json`.

## Checks

```bash
npx tsc --noEmit
npx expo lint
npx expo-doctor
```

## TestFlight

EAS project: `@leonardogutierrezh/field-monitoring`. The `production` profile in `eas.json`
points the app at `https://suivi-terrain-backend.vercel.app` and auto-increments the build number.

```bash
eas build -p ios --profile production --auto-submit
```

The first run asks for your Apple Developer sign-in to create the certificate, provisioning
profile and App Store Connect app; later builds reuse them.

## Maps

`react-native-maps`: Apple Maps on iOS needs no key. **Android needs a Google Maps API key** before
an Android build (add the `react-native-maps` config plugin with `androidGoogleMapsApiKey`).

## Photo EXIF

Photos are re-encoded on the phone to keep uploads small, which strips EXIF. The server's EXIF
position cross-check (BR-11) therefore does not fire for app photos; the check-in position and the
capture token remain the evidence. Keeping GPS EXIF would need a native re-encoder that preserves it.
