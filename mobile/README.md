# Fiqi Group — mobile app (Expo)

The Fiqi Group community app for Android and iOS. It uses the **same Supabase
database** as the website (fiqigroup.vercel.app), with the same Row Level
Security, so every rule about money, privacy and two-person approval applies
here too.

## What's in it

| Tab / screen | What it does |
|---|---|
| **Hoyga** | Live totals (in / out / balance), open campaigns, recent gifts, help, ways to take part, campaign news |
| **Ololeyaasha** | Every published campaign, with search and filters (open, near goal, closed) |
| Campaign page | Cover, progress and milestones, "what your gift does", supporters, spending (with who approved it), news, share, follow by email, sticky donate bar |
| Tabaruc | WaafiPay (EVC Plus / Zaad / Sahal) with PIN prompt and live status, giving in someone's name (xus / sharaf); while online payments are off, the organisation's numbers to copy and a WhatsApp message for the reference |
| **Caawimaad** | The 4-step help request with a review screen, a reference receipt, and the status check |
| **Ka qayb** | Give, volunteer, zakat, follow the news, contact |
| Zakat | Calculator (nisab from Dejinta, or today's gold price) → zakat-eligible campaigns |
| Mutadawac | Volunteer sign-up |
| Rasiid | A donor's receipt |
| **Portal** | Staff sign-in with 2-step code; expenses to approve or refuse; help requests (start review, decide with a reason, record help, close, case notes); new volunteers. Everything else stays on the full web portal. |

Design: Spectral serif headings, the Fiqi Group palette with its own dark
mode, monochrome line icons (the same drawings as the website), soft motion
(springs, fades, a parallax cover, animated progress bars), and haptic feedback.

## Run it

```sh
cd mobile
npm install
npx expo start          # then scan the QR code with Expo Go, or press a / i / w
```

Checks before shipping:

```sh
npx tsc --noEmit
npx eslint src
npx expo-doctor
```

## Build for the stores (Expo Application Services)

```sh
npx eas-cli@latest login
npx eas-cli@latest build --profile preview --platform android   # an installable APK for testing
npx eas-cli@latest build --profile production --platform all    # store builds
npx eas-cli@latest submit --platform android                    # Play Store
```

Identifiers are `org.fiqigroup.app` (Android package and iOS bundle id), set in
`app.json`. Publishing needs a Google Play developer account ($25 once) and,
for iOS, an Apple Developer account ($99 a year).

## Configuration

`src/lib/config.ts` holds the Supabase URL and the **public** anon key, the
same ones the website ships. They can be overridden with
`EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY`. Never put the
service-role key or any secret in the app.

## Country

The app follows the person's country, like the website: ways to give and the
numbers to send to, the contact person, and which campaigns and news come
first (`src/lib/country.tsx`, screen `src/app/dalka.tsx`). The country comes
from the phone's **approximate** location — asked only when the person taps
"Isticmaal goobtayda" — or is chosen by hand. The position is matched to a
country on the phone (`src/lib/geo.ts`, `assets/geo/countries.json`) and never
sent. `expo-location` is a native module: builds made before it was added
offer the list only. Precise and background location are blocked in
`app.json` (`android.blockedPermissions`).

## Language

Somali by default; English in Aniga → Luqadda (`src/lib/i18n.tsx`). Write
new text as `tr('Somali', 'English')`. Lists defined outside a component must
be functions (`const ITEMS = () => [tr(…), …]`), or they keep the language
the app started in. Values saved to the database (categories, skills,
funds) stay Somali — translate only what is shown.

## Events and share cards

`/munaasabado`, `/munaasabad/[id]` (RSVP + a local reminder two hours
before) and `/wadaag/[slug]` (a campaign picture for the share sheet —
react-native-view-shot + expo-sharing, native modules: new build needed).

## Notifications

`src/lib/push.tsx` (expo-notifications). Remote push — campaign news for
campaigns you follow or gave to, new campaigns in your country, your help
request's status, chat messages — is registered with the server only when the
person asks for it; each kind can be switched off in Aniga → Ogeysiisyada.
The zakat reminder is a local yearly notification. Tapping a notification
opens its screen (`data.url`). Server side: docs/ARCHITECTURE.md § 4b.

To make remote push work in a build:

1. `npx eas-cli@latest init` — adds `extra.eas.projectId` to app.json (the
   app needs it to get a push token; without it the app says notifications
   aren't set up and falls back to email for following campaigns).
2. Android: add FCM V1 credentials for `org.fiqigroup.app`
   (`npx eas-cli@latest credentials -p android` → Push Notifications).
3. iOS: let EAS create the Apple Push key when it asks during `eas build`.
4. Deploy `ogeysiis` (it sends the notifications) after applying the
   `20261206090000_push_and_reactions` migration.

Push doesn't work in Expo Go on Android — use a development build.

## Google sign-in

In app builds (not Expo Go) "Continue with Google" opens the phone's own
Google account picker — no browser — using
`@react-native-google-signin/google-signin`. Google returns an ID token for the
**Web** client in `GOOGLE_WEB_CLIENT_ID` (`src/lib/config.ts`, public), and
Supabase signs the person in with it.

- **Android:** Google Cloud → Credentials → *Create OAuth client ID* →
  Android, package `org.fiqigroup.app`, and the SHA-1 of the signing key.
  Get it with `npx eas-cli@latest credentials -p android` (one client per
  key: development/preview build key, and the Play App Signing key from the
  Play Console once published). Without it Google answers `DEVELOPER_ERROR`.
  No Firebase and no `google-services.json` are needed.
- **iOS** (when an iOS build is made): create an iOS OAuth client for bundle
  id `org.fiqigroup.app`, add its client ID to Supabase → Auth → Google
  (*Client IDs*, comma-separated after the web one), and add the plugin to
  `app.json` with the reversed client ID:
  `["@react-native-google-signin/google-signin", { "iosUrlScheme": "com.googleusercontent.apps.…" }]`.
- **Expo Go** can't contain the native module, so there it falls back to a
  secure in-app browser that returns to the app.

## Layout

```
src/app/          screens (Expo Router — every file is a route)
src/components/   campaign card, gift row, count-up, live dot
src/ui/           design system: kit (text, buttons, cards, fields…), icons, toast
src/lib/          supabase client, public data, staff data, session, formatting
src/constants/    colours, type, spacing, motion
assets/images/    app icon, splash, brand photos (CC0 photos credited in ../assets/img/CREDITS.md)
```

## Two experiences, chosen by the account

The app opens as the **public app** (Hoyga · Ololeyaal · Bulshada · Wada-hadal · Aniga) — no account is needed to give, ask for help, follow the news or chat.
Signing in (Aniga → Soo gal) decides the rest by the role the database holds for that email:

| Role | Lands on | Sees |
|---|---|---|
| maamule, guddi | Staff workspace (dark) | Guudmar dashboard, Sugaya with approve/refuse, Codsiyada with decisions, Wada-hadal inbox + team room |
| xisaabiye | Staff workspace | The same, without approval buttons; "Sugaya" shows what happened to their own submissions |
| xubin (member) | Public app | "Aniga" leads with their gifts, receipts and six months of dues |

Staff must enter the 6-digit code (2-step verification) before the workspace opens; the database refuses their writes otherwise.

## Wada-hadal (chat)

The public chat is tied to a random key kept only on the phone (the database stores its SHA-256). Staff reply from the workspace inbox with live updates (Supabase Realtime); a new conversation also emails the administrators. Office hours shown to the public: 8:00–20:00 East Africa Time, Saturday–Thursday (`src/app/(tabs)/wadahadal.tsx`).

### Members and calls

Signed-up members get their own conversation with the team (`chat_threads.kind = 'xubin'`): live messages, read ticks (one = sent, two blue = read) and in-app **voice and video calls**. Members only ever see their own conversation; any staff member can answer. When a member calls, every staff member with the app open is rung; the first to answer takes the call. Each call leaves a line in the chat ("Wicitaan cod · 3:12", "Wicitaan aan laga jawaabin").

Calls use WebRTC (`react-native-webrtc`), signalled through the `chat_calls` / `chat_call_ice` tables with Supabase Realtime (`src/lib/calls.ts`, `src/app/wac/[id].tsx`). Two things are needed:

1. **A development (or production) build — not Expo Go.** Expo Go has no WebRTC, so there the call buttons explain this instead of calling. Build once with EAS and install it on the phone:

   ```powershell
   npx.cmd eas-cli@latest build --profile development --platform android
   npx.cmd expo start --dev-client
   ```

2. **A TURN relay**, so calls connect on mobile data (carrier NAT blocks most direct connections). In the Cloudflare dashboard → *Realtime* → *TURN*, create a TURN key, then add its two values in Supabase → *Edge Functions* → *Secrets*: `CF_TURN_KEY_ID` and `CF_TURN_API_TOKEN`. The `wac-ice` Edge Function turns them into short-lived credentials for signed-in users. Without them calls still work on most Wi-Fi, and the call screen says "relay ma jiro".

Calls ring while the app is open. Ringing a phone whose app is closed needs push notifications (not set up yet).
