# How the portal works, and how its data reaches the public pages

Fiqi Group is a static site (HTML, CSS, ES modules, no build step) on GitHub
Pages, backed by one Supabase project (`bqcvittywmifvpbhztnw`). There is no
application server of our own. Every rule that matters, such as who may approve
or what the public may see, is enforced **inside Postgres**. The browser is
treated as untrusted.

```
 ┌───────────────── browser ─────────────────┐        ┌──────────── Supabase ────────────┐
 │                                           │        │                                  │
 │  Public pages (anon key)                  │──read──▶  public VIEWS (column-filtered)  │
 │  index · ololeyaasha · olole · rasiid     │        │  campaign_totals                 │
 │                                           │        │  contributions_public            │
 │  "Bixi hadda" dialog  ───────────────────────────────▶ Edge Fn  waafi-bixi ──▶ WaafiPay
 │                                           │        │        │ (service role)    │      │
 │  Portal  maamulka.html (signed in)        │──RLS──▶  TABLES  ◀─────────────────┘      │
 │  role: maamule · xisaabiye · guddi · xubin│        │  campaigns, contributions,       │
 │                                           │        │  expenses, beneficiaries, …      │
 └───────────────────────────────────────────┘        │  triggers: audit, funds, guards  │
                                                      │                                  │
                         WaafiPay ── signed webhook ──▶ Edge Fn  waafi-webhook           │
                                                      └──────────────────────────────────┘
```

## 1. Who can do what

Every signed-in person has one row in `profiles` with a `role`. The database
functions `my_role()` and `has_role(...)` read it, and every RLS policy uses them.

| Role | Label | Can |
|---|---|---|
| `maamule` | Maamule | Everything, including users, settings, deleting and switching online payments on or off |
| `xisaabiye` | Xisaabiye | Record contributions and expenses, submit expenses for approval, reconcile online payments |
| `guddi` | Guddi | Approve or reject expenses (never their own), and read everything staff can |
| `xubin` | Xubin | See their own giving history only |

Accounts are invite-only. The `maamul-isticmaale` Edge Function creates the
account and returns a one-time link that the admin sends by WhatsApp (the
project has no SMTP). New accounts always start as `xubin`, and only an admin
changes a role, through the server.

## 2. Rules the database enforces

These are not hidden buttons. They are triggers and constraints, so they hold
even against someone calling the API directly with a valid session.

- **Separation of duties:** an expense's approver must differ from the person who recorded it.
- **Funds:** each gift and expense belongs to a fund (`Guud`, `Zakada`, `Sadaqo`, `Gaar`).
  - An approved expense cannot overdraw its fund.
  - A Zakat expense must name one of the eight Qur'anic categories (9:60).
- **Audit log:** every insert, update and delete on money, campaigns, beneficiaries, wells and roles writes a line to `audit_log`.
  - Nobody can edit or delete that log.
  - Gateway payments are attributed to "WaafiPay", not to a person.
- **Gateway payments are fixed:** a contribution created by WaafiPay (`source = 'waafipay'`) can never have its amount, currency, reference, status or link changed by a signed-in user, and can never be deleted.
  - Only the webhook can mark it reversed.
  - A treasurer may still correct its fund or note.
- **Receipts:** each received contribution gets a sequential receipt number and an unguessable `receipt_token`.
- **Proof of completed work needs two people:** a `dhammays` post in `campaign_updates` can only be published after someone other than its author (`guddi` or `maamule`) confirms it.
  - The database sets the author and the confirmer from the session; the form cannot choose them.
  - Editing a confirmed proof clears the confirmation and takes it off the public site until it is confirmed again.
- **Pledges** (`ballanqaad`) may carry a `due_on` date. Overdue pledges rise to the top of Sugaya.
- **Member dues** are contributions tagged with `member_id` and `period` (the first day of the month paid for). A unique index stops the same month being counted as paid twice.
- **Matching gifts:** one live `campaign_matches` row per campaign. `match_used()` counts received gifts in the match window, in the campaign currency, excluding the sponsor's own fulfilment (`contributions.match_id`). The public sees only `campaign_matches_public` (sponsor name hidden if anonymous, cap, used, remaining).
- **Required 2FA:** `maamule` and `xisaabiye` can change money, people or cases only when signed in with their second factor (`aal2`). Restrictive RLS policies call `mfa_ok()`, and the portal guides them through setup first.
- **Closed months:** a month in `closed_periods` refuses any insert, edit or delete of its gifts, expenses and transfers by a person. The payment gateway is exempt, so late reversals still land.
- **Accounts:** gifts and expenses carry `account_id`. The database computes each reconciliation's expected balance (`account_expected`), and checks can't be edited.
- **Public submissions** (help requests, personal fundraiser pages, words of support) go through validating, throttled functions (`submit_help_request`, `submit_fundraiser`, `submit_support`). The public has no write access to those tables. Requesters check status with `help_status(ref, last 4 digits)`.
- **Zakat:** only campaigns with `zakat_eligible` offer the Zakada fund online, and `waafi-bixi` refuses zakat for any other campaign.

## 3. How data reaches the public pages

The public pages use the **anon key** only. That key cannot read the base tables
in any useful way. What it can read is a small set of **views** that select
the safe columns. Postgres views run with their owner's rights, so they can
read the tables and still expose only what they select.

| Public page | Reads | What is shown | Never shown |
|---|---|---|---|
| `index.html` (home) | `campaign_totals`, `expenses_public`, `wells` (approved) | Live totals, recent approved spending, well count | Anything unpublished |
| `xisaabtanka.html` | `campaign_updates_public` (proofs), `contributions_public`, `expenses_public` | Confirmed proofs of completed work with both names; a month-by-month statement of money in, money out and the balance, per fund, with CSV | Drafts, unconfirmed proofs, pledges, pending expenses |
| `ololeyaasha.html` | `campaign_totals`, `fund_totals`, approved `expenses` | Every published campaign and its fund split | Draft campaigns, pending or rejected expenses |
| `olole.html?olole=…` | `campaign_totals`, `contributions_public`, `expenses_public`, `fund_totals`, `campaign_updates_public`, `campaign_matches_public`, `org_settings` | Raised vs goal, donor names (or "Qof qarsoodi ah"), amounts, approved expenses with the **approver's name**, a "Wararka" timeline of updates, a live "every gift doubled" matching banner, 25/50/75% milestones, the three latest supporters, and a printable A4 poster with a QR code | Donor phone numbers, payment references, notes, beneficiaries |
| `rasiid.html?r=…` | `receipt(token)` RPC | One receipt, found only by its unguessable token | Anonymous donor's name, all but the last 4 characters of the reference |
| `bayaan.html?sannad=YYYY` | `donor_statement()` RPC (§4g) | A donor's gifts for the year: receipt numbers, totals per currency, by fund, Zakat. Built from their account, the receipts their browser kept, or (staff) their phone number after the `#` | Other donors' gifts; anonymous names from receipt links; the full phone number |
| `caawimaad.html` | `submit_help_request`, `help_status` | A form to ask for help and a status check by reference | Everything about other requests |
| `warbixin.html?sannad=YYYY` | Staff only (RLS) | The annual financial report: A4, print or PDF, with fund statement, monthly figures, zakat by category, approvals, reconciliation, community services and signature lines | — |
| `taageer.html`, footer | `org_settings`, published zakat-eligible `campaigns` | Payment numbers the admin entered; a zakat calculator (nisab from Dejinta, or the visitor's gold price) linking to zakat-eligible campaigns with the amount prefilled | Nothing typed into the calculator leaves the browser |

`contributions_public` includes a gift only when **both** are true:

- its campaign is published (`is_published`);
- the gift's status is `la helay` (received).

So, step by step:

1. **A pledge is not public.** A contribution saved as `ballanqaad` (pledge) stays out of every total until it is marked received.
2. **A reversal leaves the totals at once.** When WaafiPay reverses a payment, the webhook sets it to `la joojiyay`, and it drops out of every public total.
3. **Expenses show only after approval.** The public sees an expense only once a committee member other than the recorder has approved it, and the approver's name is shown with it. That is the accountability promise.
4. **Beneficiaries never appear.** No public view or page shows them. The portal's audit line for a beneficiary carries only the village and household size, never a name.

### The path of one gift

**Recorded by hand** (cash, hawala, or a mobile-money SMS):

1. The treasurer opens Tabaruca → "Diiwaan geli tabaruc", or pastes the SMS; the portal parses the amount and reference.
2. The row is inserted into `contributions` (RLS allows `maamule` and `xisaabiye`).
3. Triggers assign the receipt number and write the audit line.
4. The next time anyone opens the campaign page, `campaign_totals` and `contributions_public` already include it. There is no cache or publish step. Pages and app screens that are already open catch up by themselves within seconds (§4d).

**Paid online** (WaafiPay, once switched on):

1. The donor taps "Bixi hadda" and enters an amount, fund, name (or anonymous) and phone.
2. `waafi-bixi` checks that the campaign is open and published, that online payments are switched on, and the rate limits.
3. It writes a `payment_intents` row **first**, then returns a reference to the page.
4. In the background, the function calls WaafiPay `API_PURCHASE`, and WaafiPay pushes a PIN prompt to the donor's phone.
5. On approval, the function inserts the contribution (`source = 'waafipay'`, `method` = the wallet, `reference` = WaafiPay's transaction id, linked to the intent).
6. `contributions.payment_intent_id` is UNIQUE, so the same payment can never be credited twice.
7. The page polls `status`, gets the receipt token, and shows "Mahadsanid" with a link to the receipt.
8. WaafiPay's signed webhook later confirms the payment, or reverses it. Webhook events are de-duplicated by event id.

## 4. The portal

`maamulka.html` loads `js/portal/app.js`, which:

1. checks the session and the role (`requireAuth`);
2. loads everything that role may read through RLS (`data.js → loadAll`);
3. renders views from `views-money.js`, `views-ops.js` and `views-online.js`.

Each view returns `{ title, sub, actions, body }`. Saves go straight to Supabase,
and RLS decides. Errors come back in Somali through `dbMessage`.

| Sidebar | View | Who |
|---|---|---|
| Guudmar | Overview, charts, what needs attention | all |
| Sugaya | Expenses waiting for approval, proofs waiting for a second person, pledges (overdue first, one-click "La helay", part-payments split), new messages, wells to review | staff |
| Ololeyaasha | Create, publish, close or extend campaigns; cover photo; "Wararka" tab to post updates and proofs with photos | staff |
| Tabaruca | Gifts: record, paste an SMS, receipt, CSV | all (members see their own) |
| Kharashyada | Expenses: record → submit → approve or reject; receipt photo | staff |
| Sanduuqyada | Balance per fund, Zakat categories | staff |
| Lacag-bixin online | Every WaafiPay attempt; "Hubi" asks WaafiPay; stale ones flagged | staff |
| Codsiyada caawimaadda | Help requests: board (new → under review → approved → helped), committee decision with a written reason, help given, link to beneficiaries, WhatsApp updates | staff; decisions by guddi or maamule |
| Xisaabaadka | Where money sits (wallets, bank, cash), transfers with fees, monthly reconciliation, account ledger | staff |
| Xubnaha | Member register, monthly dues, 6-month paid/late grid, arrears, WhatsApp reminders, multi-month payments | staff (a member sees "Xubinnimadayda") |
| Bixiyayaasha, Ka faa'iidaystayaal | Donor relationships, beneficiary register (private) | staff |
| Diiwaanka Ceelasha, Fariimaha | Well submissions, contact messages | staff |
| Warbixino, Dhaqdhaqaaqa | Per-campaign report, month-by-month statement (the same figures as the public page), CSV; the audit log | staff |
| Isticmaalayaasha | Invite, change role, deactivate, reset link | maamule |
| Dejinta | Organisation, payment numbers, Online (WaafiPay), account, 2FA | all; editing is admin only |

## 4a. Country branches

Fiqi Group works in Somalia and with the diaspora, so the site, the app and
the portal follow a **country** (`public.countries`: Somalia, Djibouti,
Ethiopia, Kenya, Uganda, the Gulf, Türkiye, the UK, Scandinavia, the
Netherlands, Germany, North America, Australia; head office adds more in
Dejinta → Dalalka).

**Visitors.** The website (`js/country.js`) and the app (`mobile/src/lib/country.tsx`)
find the visitor's country from the device's location — only after they tap
"Isticmaal goobtayda", or silently if they allowed it before — and the visitor
can always choose instead. The position is matched to a country **on the
device** (`js/geo.js`, `mobile/src/lib/geo.ts`, outlines in
`assets/geo/countries.json`); it is never sent anywhere. Only the two-letter
code is kept. It changes three things:

| What | Where it comes from |
|---|---|
| Ways to give and the numbers to send to | `countries.payment_methods`; head office's (`org_settings`) when the country has none |
| Contact person, phone, WhatsApp, email, address | `countries`; head office's for any empty field |
| Which campaigns and news come first | `campaign_totals.country`, `campaign_updates_public.country` — the visitor's country, then campaigns for everyone, then the rest |

Help requests, volunteer sign-ups, contact messages and new accounts carry the
chosen country, so they reach that country's branch.

**Staff.** `profiles.branch` is a staff member's country. **NULL = head
office**, who see and manage every country. A branch's maamule, xisaabiye and
guddi see and change **only their country's rows** — enforced in Postgres:

- Branch-owned tables have a `country` column. Child rows take it from their
  parent in a trigger (`set_row_country`): gifts and expenses from the
  campaign (dues from the member), notes from the help request, checks and
  transfers from the account. The browser never decides it.
- One RESTRICTIVE policy per table, `branch scope`, is ANDed with every
  existing role and 2FA policy: `my_branch() is null or country = my_branch()`.
  It applies to signed-in users only; the public views and the payment
  gateway are unaffected.
- A branch's money account only holds that branch's money; a head-office
  account may hold any. A branch moves money only between its own accounts;
  head office moves it between branches (the receiving branch sees it arrive).
- A campaign or account with money booked to it cannot change country.
  Moving a help request to another branch takes its notes along.
- Organisation-wide settings, closing months, the email outbox and gateway
  events are head office only. A branch maamule edits only their own country
  (Dejinta → Dalkaaga) and manages only the people of their branch; only head
  office changes someone's branch, and there is always at least one active
  head-office maamule (`guard_last_admin`). `maamul-isticmaale` applies the
  same rules, because it runs with the service key.
- Staff emails (`ogeysiis`) about a country's request, message, expense or
  volunteer go to that branch and head office.

In the portal, head office can narrow every page to one country (top bar);
campaign, account and member forms ask head office for the country and file a
branch's own under the branch automatically.

Tests: `npm test` runs `supabase/tests/branches.test.mjs` (every migration on
a local PGlite database, then 61 checks of who can see and change what) and
`scripts/country-shapes.test.mjs` (70 real places, border towns included).
After adding a country to `SERVED` in `scripts/build-country-shapes.mjs`,
rebuild the outlines with `npm run geo:build -- <ne_10m.geojson> <ne_50m.geojson>`
(Natural Earth admin-0 countries, public domain).

## 4b. Engagement: notifications, reactions, stories, impact

**Push notifications (app).** Never asked for at first launch — only when
someone follows a campaign ("La soco"), asks to hear about their help request,
sets a zakat reminder, or opens Aniga → Ogeysiisyada.

| Kind (`push_devices.prefs`) | Who gets it |
|---|---|
| `war` — news and proof of work | phones following the campaign, and donors who gave to it while signed in |
| `olole_cusub` — a new campaign | phones in its country (all phones for a head-office campaign) |
| `codsi` — a help request's status | phones that proved the request (reference + last 4 digits of the phone; 5 wrong tries an hour) — status only, never names or stories |
| `fariin` — a chat message | the other members of a group or direct conversation; the member when the organisation replies (bursts collapse to one) |

The phone's Expo push token is its credential: every `push_*` function takes
it, and no API key can read `push_devices`, `push_follows` or `push_watches`.
Signing in links the phone to the account, signing out unlinks it. Triggers
queue events in `push_outbox` and wake `ogeysiis` with `{ push: id }` through
the same pg_net hook and key as email (no email setup needed);
`supabase/functions/_shared/push.ts` sends through Expo in batches of 100 and
switches off phones Expo reports as gone. The zakat reminder is a local,
yearly notification — it never leaves the phone.

**Reactions.** 🤲 Duco, 🙏 Mahadsanid, ❤️ under news and proofs, in the app and
on the website (`js/updates-feed.js`). A random id kept on the device counts
each kind once; `react()` is throttled (120 an hour per device) and only the
totals are public (`update_reaction_counts`).

**Stories (app, Hoyga).** One circle per campaign that posted photos in the
last 60 days, proofs marked ✅, the visitor's country first; full-screen viewer
`src/app/sheeko.tsx` (tap to move, hold to pause).

**Saamaynta (app).** What your giving did: the gifts given on this phone
(their receipts) and those recorded to your account, the campaigns they went
to, and those campaigns' latest news and proofs.

**Events (munaasabado).** Staff publish community meetings, trainings,
celebrations, du'a gatherings and volunteer days in the portal (Adeegyada
bulshada → Munaasabadaha), per branch like everything else. The app lists them
(Hoyga "Munaasabadaha soo socda", `/munaasabado`, `/munaasabad/[id]`), and
people say "Waan imanayaa" — anonymous (the same random device id as
reactions) with an optional first name only the organisers see, capacity
enforced, and a local reminder on the phone two hours before. Publishing an
event notifies phones in its country (push `munaasabad`, under the
"olole_cusub" switch). Public: `events_public` (with the "going" count) and
`rsvp()`; tables `events`, `event_rsvps`.

**Share cards (app).** `/wadaag/[slug]` draws a 4:5 picture — the campaign
photo, title, progress, short link and mark — on the phone
(react-native-view-shot) and hands it to the share sheet (expo-sharing). After
giving, the card says "Waxaan taageeray" and never shows the amount.

**Language (app).** Somali (default) or English — Aniga → Luqadda. Strings are
written in place as pairs, `tr('Bixi deeq', 'Give')` (`mobile/src/lib/i18n.tsx`);
changing the language rebuilds the screen stack so every screen redraws. The
public screens, forms and notifications settings are in both languages; the
staff workspace, the introduction and messages from the server stay Somali.

Tests: `supabase/tests/engagement.test.mjs` (30 checks) and
`supabase/tests/events.test.mjs` (24 checks) run with `npm test`.

## 4c. Account administration and self-service

- **Two people to grant power.** Making someone Maamule or Xisaabiye becomes a
  `role_requests` row when another administrator who could approve exists
  (head office, or the same branch); that administrator — never the one who
  asked — approves or declines in Isticmaalayaasha. With a single
  administrator it is granted at once and logged as such. The database
  refuses direct writes of those roles from any signed-in user, so only
  `maamul-isticmaale` (after the check) can grant them.
- **Access review**, monthly, on Isticmaalayaasha: staff not signed in for 60
  days, staff without two-step sign-in, invitations not accepted after 7
  days, blocked people who still hold a staff role. "Done" is written to the
  activity log; the sidebar shows a badge when it is overdue.
- **Sign out everywhere** (`admin_sign_out_everywhere`, server only) — also
  applied when someone is blocked. Bulk block / unblock / sign-out and a CSV
  export of the list; each person's recent activity in their panel; a
  "who can do what" table.
- **Members delete their account or download their data** themselves —
  app (Aniga → Akoonkayga) and web (`tirtir-akoon.html`), as Google Play
  requires: `delete_my_account('TIRTIR')` and `my_data_export()`. Money
  records stay in the public ledger, unlinked; staff accounts are removed
  by another administrator.

App usability: screens open with what they showed last (kept on the phone,
readable offline); one search for campaigns, events and news (`/raadi`);
the donate form remembers a returning giver; a giving plan (`/qorshe`) —
monthly, Fridays or Ramadan nights — reminds and opens the donate form
already filled in. Website: `munaasabado.html` lists events with RSVP and
an .ics calendar file. Tests: `account.test.mjs` and the role checks in
`branches.test.mjs`.

## 4d. Live updates and safe edits

**Live updates.** `live_versions` holds one counter per area: `campaigns`,
`money`, `updates`, `events`, `community`, `wells`, `settings` and `staff`.
A statement-level trigger on each table moves its area's counter, at most
once per transaction, so importing a hundred gifts is one bump. The table
is in the `supabase_realtime` publication.

- **Who can read it:** anyone can read the public areas. Only staff can read
  `staff`, which covers help requests, messages, payments in progress and
  accounts.
- **Who can write it:** nobody, directly. Only the triggers move a counter.
- **What travels:** area names and numbers only, nothing personal.
- **Left out on purpose:** anonymous reactions, poll votes and RSVPs, which
  can arrive in bursts.

Listeners refresh the affected data when a counter moves. Each one waits
for a burst of changes to settle, refreshes at most once every 5 seconds,
and catches up when the page or app comes back to the front.

- **Website** (`js/live.js`): pages listen with `onLive(areas, fn)`. A page
  waits while the visitor is giving, typing, watching a clip or selecting
  text, and keeps the open tab, the scroll position and keyboard focus. The
  project page briefly shows "… ayaa hadda bixiyay $X" for a new gift.
- **Portal** (`js/portal/app.js`): reloads only the parts of the store that
  changed (`AREA_KEYS`, `loadAll(keys)`). It says what arrived from outside
  (new gift, help request, message). While a form is open, it offers a "Xog
  cusub" button instead of redrawing the page.
- **App** (`mobile/src/lib/live.ts`): `useLoad(fn, deps, cache, live)`
  refreshes quietly, with no spinner. A screen that isn't in front waits
  until it is. There is no connection while the app is in the background.

**Safe edits.** Contributions and expenses carry an `updated_at` that every
edit moves, as campaigns already did. The portal's `saveEdit(table, row,
patch)` saves only if `updated_at` is still the one the form opened with.

- **Ordinary edit:** if someone saved in between, nothing is saved. The
  form says who changed which fields, from the activity log, and a second
  press saves over it knowingly.
- **Decisions** (approving or refusing an expense, marking a pledge as
  received) are strict: the person has to reopen the item and look at the
  new figures first.
- **App:** its expense approval applies the same rule.

Tests: `live.test.mjs`.

## 4e. Where the money goes, and what leaves the portal

The numbers the public pays into need two administrators to change: the
`org_settings` wallets, hawala and bank, and `countries.payment_methods`.
A save in Dejinta → Lacag-bixinta, or in a country's form, becomes a
`payment_change_requests` row. A second administrator approves or refuses
it in Sugaya, and the database refuses direct writes to those fields. All
administrators of that place are emailed (`ogeysiis`, event `lacag_beddel`).
With a single administrator the change applies at once and is announced.
Other settings, such as the payment note, still save directly. Code:
`js/portal/pay-changes.js`.

Staff exports (CSV lists and the backup) are logged before the file is
made (`log_export`, `logExport` in `js/portal/data.js`). The app's staff
workspace is behind the phone's own lock (`mobile/src/lib/staff-lock.tsx`).
Third-party scripts are served from this site (`js/vendor`), and the CSP
allows no others. Tests: `payment.test.mjs`.

## 4f. Jobs that run on their own, and the error log

`pg_cron` runs three jobs (migration `20261219090000`; times are UTC):

| Job | When | What |
|---|---|---|
| `fiqi-retry-outbox` → `job_retry_outbox()` | every 10 minutes | If an email (fewer than 5 tries, under 3 days old) or a push (under a day old) is still waiting, ask `ogeysiis` to flush. Nothing waiting: no call. |
| `fiqi-weekly-summary` → `job_weekly_summary()` | Saturday 05:00 (08:00 in Mogadishu) | Queue the `toddobaad` email once per ISO week. `ogeysiis` reads `week_summary()` and sends it to head office's `maamule`, `xisaabiye` and `guddi`. A week with nothing in it and nothing waiting sends nothing. Switch: Dejinta → Email. |
| `fiqi-prune` → `job_prune()` | daily 00:30 | Delete error-log rows older than 60 days, and contact records older than two years (§4h). |
| `fiqi-dues-reminders` → `job_dues_reminders()` | 1st of the month, 06:00 (09:00 in Mogadishu) | App reminder to each active member with the app whose month isn't recorded as paid. Once a month each (§4h). |
| `fiqi-pledge-reminders` → `job_pledge_reminders()` | daily 06:00 | App reminder for a pledge made while signed in, once, when it falls due (§4h). |

The jobs are plain functions, so the tests call them directly, and an administrator can
run one by hand in the SQL editor (`select public.job_retry_outbox();`). To see the
schedule and recent runs: `select * from cron.job;` and `select * from cron.job_run_details order by start_time desc limit 20;`.

**Error log.** The site and portal (`js/supabase-client.js`) and the app
(`mobile/src/lib/report-errors.ts`) send script errors to `log_client_error()`, which
keeps one row per distinct error per day in `client_errors`, with a count. The function
strips emails, phone numbers, sign-in tokens and query strings; the page or screen is
kept, not who was using it. At most 300 distinct rows a day are added; after that only
known errors are counted. Head office administrators read it in Dejinta → Nidaamka. No
outside service is involved. Tests: `jobs.test.mjs`.

## 4g. Donor statements

A donor's gifts for one calendar year on one page. It lists every received gift with its
receipt number, then totals per currency (USD and SOS are never added together), the
split by fund, and the Zakat part. It is built by `donor_statement(year, tokens, phone)`
(migration `20261220090000`), which returns JSON. There are three ways in:

| Who | How | What they get |
|---|---|---|
| A signed-in donor | their session | gifts recorded to their account (`profile_id`), the same rows the contributions policy already shows them |
| Anyone with receipt links | the receipt tokens their browser or phone kept, at most 200 | the gifts behind those receipts, which the links already open one by one. An anonymous gift's name stays hidden, as on its receipt. |
| `xisaabiye` / `maamule` | a donor's phone number | that number's gifts, matched on the last nine digits so `+252 61…` and `061…` agree. A branch sees only its own. Each lookup goes in the audit log, with only the last four digits. |

The name at the top is the account's name when every gift is the caller's own. Otherwise
it is the name the gifts were recorded under, and only if they all agree. When they don't,
each line shows its own name, so one person's name never heads someone else's gifts.

Where it appears:

- **Website:** `bayaan.html?sannad=YYYY`, an A4 sheet to print or save as PDF, in Somali
  with English underneath.
  - The site remembers receipt tokens in the browser (`js/my-receipts.js`) when someone
    gives or opens a receipt. A staff member opening a donor's receipt doesn't count.
  - The receipt page links to the year's statement.
  - For staff, the phone number goes after the `#` (`bayaan.html?sannad=2026#tel=…`), so
    it never reaches the server or its logs. The treasurer's copy has signature and stamp
    lines.
- **Portal:** Tabaruca → **Bayaan** (look a donor up by phone). Each receipt drawer also
  has that donor's statement for the year. Members get **Bayaankayga**.
- **App:** Akoonkayga → Deeqdayda → *Bayaanka deeqaha*, and a card on Saamaynta. "Wadaag
  PDF" makes the same bilingual document with `expo-print` and opens the share sheet.

Tests: `statement.test.mjs`.

## 4h. Reminders, and who was contacted

**The contact record.** `donor_contacts` (migration `20261221090000`) keeps one row for
each receipt sent, reminder and thank-you, with who sent it and when. The portal's
WhatsApp buttons write it through `log_contact(kind, contribution, member, phone,
channel)`; the helpers are in `js/portal/contacts.js`.

| Kind | What was sent | It needs |
|---|---|---|
| `rasiid` | the receipt link | a received gift |
| `ballanqaad` | a pledge reminder | an open pledge |
| `xubinnimo` | a dues reminder (for the current month) | a member |
| `mahadsanid`, `war` | a thank-you; the latest news from the campaign they gave to | a phone number or a gift |

How it behaves:

- **Who can log:** only `xisaabiye` and `maamule`, signed in with 2FA, and only within
  their branch. A double click counts as one contact.
- **Who can read:** staff in that branch. The public and members see nothing.
- **What counts as sent:** WhatsApp can't confirm a message went out, so pressing the
  button counts. "Calaamadi" marks one sent another way, recorded with channel `kale`.
- **App reminders:** the jobs below record their own rows, with channel `app`.
- **Retention:** rows are deleted after two years by `job_prune()`.

Where the portal uses it:

- **Sugaya:** a new "Rasiidyo aan la dirin" list shows gifts recorded by hand in the
  last 60 days whose receipt nobody has sent. Online donors are left out because they see
  their receipt at once. Pledge reminders there show when they were last sent.
- **Tabaruca:** a "Rasiid lama dirin" filter. Each row shows when its receipt went, and
  the receipt drawer has "Calaamadi in la diray".
- **Xubnaha:** each member shows when they were last reminded, including by the app.
- **Bixiyayaasha:** a "Muddo aan bixin" filter lists donors with no gift for six months
  or more. Each has a "War" button that sends the latest published news or proof from the
  campaign they last gave to. The donor drawer logs thank-yous and pledge reminders.

**WhatsApp links.** Every link now goes through `intlPhone()`, the same helper the help
requests already used, so a number written `061…` opens as `252 61…`. Before this, the
members, donors and receipt links used the digits as typed, and `wa.me` opened nothing
for local numbers.

**App reminders.** Two jobs queue push events. `_shared/push.ts` checks again at send
time and skips the reminder if the month was paid or the pledge received in between.

| Event | When | To | Opens |
|---|---|---|---|
| `xubinnimo` | 1st of the month | the member's phones | Aniga (dues) |
| `ballanqaad` | the pledge's due date, catching up for 30 days | the donor's phones | the campaign |

They can be switched off at two levels:

- **Per phone:** a fifth switch, `xasuusin`, added to `push_clean_prefs`. Older apps that
  don't know it leave it on.
- **Organisation-wide:** head office can stop both jobs in Dejinta → Nidaamka, which sets
  `org_settings.notify.xasuusin`. Saving the Email settings keeps that key.

Members can't pay dues inside the app, so the dues reminder only reminds them. The
treasurer still records each payment.

Tests: `reminders.test.mjs`.

## 5. Files

| Path | Role |
|---|---|
| `supabase/migrations/` | The whole schema, in order. Apply with `supabase db push`. |
| `supabase/functions/maamul-isticmaale/` | Invites and password-reset links (admin only) |
| `supabase/functions/waafi-bixi/` | Online payments: start, status, config, webhook registration, check |
| `supabase/functions/waafi-webhook/` | WaafiPay's signed notifications |
| `supabase/functions/_shared/` | WaafiPay helpers (`waafi.ts`, unit-tested), crediting, CORS |
| `js/portal/` | The portal |
| `js/live.js`, `mobile/src/lib/live.ts` | Live updates for the website and portal, and for the app (§4d) |
| `js/portal/pay-changes.js` | Requests to change payment numbers, approved by a second administrator (§4e) |
| `js/vendor/` | supabase-js and the QR code generator, served from this site (sources and checksums in its README) |
| `mobile/src/lib/staff-lock.tsx` | The phone's lock in front of the app's staff workspace |
| `js/bixi.js` | The public "Bixi hadda" dialog |
| `js/updates-feed.js`, `js/poster.js`, `js/xisaabtanka.js` | Public updates timeline, printable QR poster, monthly statement |
| `js/portal/views-updates.js` | Writing, confirming and publishing updates and proofs |
| `docs/SECURITY.md` | Threat model and controls |
| `docs/WAAFIPAY.md` | Step-by-step setup for online payments |
