# Security

What this system protects, from whom, and how. Read it before changing a
migration, an Edge Function or a role.

## What we protect

1. **Donors' money.** No one should be able to fake, inflate, hide or redirect a payment.
2. **Trust in the public figures.** What the public sees must be what was really received and approved.
3. **Private people.** Donor phone numbers, payment references and beneficiary records must never become public.
4. **Accounts.** A stolen password should not be enough to move money.

## Keys and secrets

| Secret | Where it lives | Who can see it |
|---|---|---|
| Supabase anon key | `js/config.js` (public by design) | Everyone. It only grants what RLS and the views allow. |
| Supabase service-role key | Injected by Supabase into Edge Functions | The functions only. **Never** in the repo, the browser or chat. |
| WaafiPay keys (`WAAFI_*`) | Supabase → Edge Functions → Secrets | The functions only. The portal can see *whether* each one is set, never its value. |
| WaafiPay webhook signing secret | `integration_secrets` table | Service role only. RLS is on with no policy, and `anon` and `authenticated` have every privilege revoked. |
| GitHub and Supabase access tokens | Your password manager | You. Never commit them. Never put them in `.git/config`. |

**If a secret leaks:**

- WaafiPay keys: ask WAAFI to rotate them, update the Supabase secrets, then press "Dib u diiwaan geli" in Dejinta → Online.
- Service-role key: rotate it in Supabase → Settings → API.

## Controls, by threat

**Someone calls the API directly, bypassing the site.**
The browser enforces nothing that matters:

- Every table has RLS.
- Every rule (separation of duties, fund balance, Zakat categories, no edits to gateway payments) is a database trigger or constraint.
- The rules were tested by rolled-back transactions acting as each role: 20/20 RLS, 10/10 funds, 5/5 gateway guards.

**A treasurer inflates or deletes a payment.**

- Manual entries can be corrected, but every change is in the append-only `audit_log`.
- WaafiPay entries cannot change amount, reference or status at all, and cannot be deleted by any signed-in user, including the admin.

**One person moves money alone.**

- An expense needs a second person (`guddi` or `maamule`) to approve it.
- The recorder cannot approve their own expense.
- The approver's name is published with the expense.

**Someone changes where donations go.** For example, a stolen administrator session, or one administrator acting alone, puts their own wallet in place of the EVC Plus, Zaad, Sahal, eDahab, hawala or bank details, or a country's payment methods.

- These fields change only through `request_payment_change`. A second administrator approves with `decide_payment_change`, and never the one who asked. Branch administrators can only ask for their own country.
- The database refuses a direct write from any signed-in user. A new country can't be added with payment methods already set.
- Every administrator of that place is emailed: when the change is asked for, and again when it takes effect. The person who asked gets the email too, so a hijacked session is noticed.
- The public keeps seeing the old numbers until the change is approved.
- An approval only applies if the numbers are still what the request was made against.
- With a single administrator the change applies at once, and is still emailed and logged.

**Personal data leaves the portal.**

- Every staff export (each CSV list, and the full backup) is written to the activity log before the file is made: who, what and how many rows (`log_export`).
- If that record can't be written, no file is produced.

**A lost or borrowed staff phone.**

- The app's staff workspace asks for the phone's own lock (fingerprint, face or PIN) when it is first opened, and again after 5 minutes in the background.
- A phone with no screen lock is told to add one.
- The web portal signs staff out after 15 idle minutes.

**Public pages leak private data.**

- The public reads views that do not contain phone, reference, note or beneficiary columns, so a bug in a page cannot leak them.
- Anonymous donors appear as "Qof qarsoodi ah".
- Receipts are reachable only by an unguessable token and mask the reference.

**A stolen password.**

- Passwords must be 12+ characters (NIST-style, no composition rules).
- Two-step sign-in (TOTP) is required for `maamule`, `xisaabiye` and `guddi`. The database refuses their changes without it (`mfa_ok()`). The portal walks them through setting it up; the app's staff area asks them to.
- An admin can deactivate an account at once.

**One administrator takes over another staff account** (to approve their own request as someone else).

- A password link for a staff member (reset, or "invite" of an existing account) goes only to that person's email. It is never returned to the administrator who asked.
- Removing a staff member's two-step sign-in needs a second administrator, when there is one (`role_requests`, kind `reset_2fa`). The person is emailed either way.

**A staff member's phone is lost.**

- The app keeps the sign-in in the phone's encrypted store (Android Keystore, iOS Keychain; `mobile/src/lib/session-store.ts`). It is kept out of Android backups, and on iOS it never leaves the device.
- The staff area also asks for the phone's own lock (see below). "Sign out everywhere" ends the session from the portal.

**A sign-in link is sent somewhere else.** The redirect allow-list holds only the site, its Vercel address and the app (`fiqigroup://`). There are no `localhost` or `exp://` entries.

**Someone abuses "Bixi hadda" to spam PIN prompts at a stranger's phone.**
`waafi-bixi` limits:

| Limit | Value |
|---|---|
| Attempts per phone number | 3 per 10 minutes |
| Attempts per caller | 10 per 10 minutes |
| Prompts already waiting per phone | 1 |
| Attempts across the whole site | 30 per minute |
| Amount per attempt | $1–$2,000 |

Callers are counted by a salted hash of the IP address; the IP itself is not stored. Online payments work only for open, published campaigns, and only while the admin switch is on.

**Someone fakes a WaafiPay confirmation.**

- The webhook accepts only events signed with HMAC-SHA256 using the secret WaafiPay issued for our URL.
- The signature is compared in constant time.
- Events older than five minutes are refused.
- Event ids are de-duplicated.
- An "approved" event whose amount or currency differs from what we asked for is **not** credited. It is flagged for a person.
- The unsigned `webhook.test` ping is answered 200 and changes nothing.

**The same payment is credited twice** (retry, or the webhook arriving after the direct reply).
`contributions.payment_intent_id` is UNIQUE. A second insert is ignored and the existing row is returned.

**WaafiPay times out and we don't know whether money moved.**

- The attempt stays `pending`. We never guess "failed".
- The signed webhook settles it, or staff press "Hubi", which looks the payment up by our reference.
- Attempts pending longer than 15 minutes are flagged in the portal.

**A cross-site page calls our functions with a staff session.**
The functions allow only our own origins (CORS allowlist). Staff actions re-check the caller's role from `profiles` on the server.

## Hardening applied (November 2026 review)

From the Supabase security advisor and a review of the live site:

- **Browser security headers** on every page (`vercel.json`):
  - a Content-Security-Policy: `script-src 'self'`. Scripts come from this site only: no CDN and no inline scripts. The two third-party libraries, supabase-js and a QR code generator, are served from `js/vendor`, with their source and checksums in its README.
  - Fonts and styles come from this site too: `font-src 'self'`, and `style-src 'self'` plus inline styles, which the pages use for layout. IBM Plex and Spectral are in `assets/fonts`, with their OFL licences. A visit sends nothing to Google or any CDN: the only other host a page talks to is Supabase.
  - `frame-ancestors none` and `X-Frame-Options: DENY`, so no other site can embed the portal (clickjacking).
  - `nosniff`, a strict Referrer-Policy and a Permissions-Policy.
  - `noindex` on the portal, sign-in and receipt pages.
  - HTTPS-only (HSTS) is enforced by Vercel.
- **Trigger functions** are no longer callable over the API; only the database runs them.
- **Flood guard** on the three public forms (contact: 20, wells: 15, elder invitations: 30 anonymous submissions per 10 minutes). Signed-in staff are never throttled.
- **Indexes** on every foreign key the advisor flagged.
- **Sign-ups are open** (email or Google), with email confirmation. A new account is a member (`xubin`) who sees only their own records; staff roles are given only by administrators, and powerful ones need a second administrator.

- **2FA is required** for administrators and treasurers. The database refuses their changes without the second factor.
- **Closed months** can't be edited. Only an administrator can reopen one, and that is logged.
- **Public forms write only through validating functions,** never directly to tables.

**Accepted advisor findings** (deliberate, re-checked):

- *security_definer_view* on the six public views. These views exist precisely to expose a filtered subset of private tables to anonymous readers. Each one selects named columns only and filters to published campaigns and received or approved money.
- *anon-executable* `has_role`, `my_role` and `receipt`. RLS policies need the first two; receipts are public by unguessable token.
- *rls_enabled_no_policy* on `integration_secrets`. Deliberate: only the service role may touch it.

**Needs the Pro plan:** leaked-password protection (HaveIBeenPwned) and session time limits.

## Known limits

- **Rate limiting is per IP hash.** A determined attacker with many IPs can still reach the per-phone cap (3 prompts per 10 minutes). The admin switch is the emergency stop.
- **The partial-refund path flags rather than adjusts.** A partial WaafiPay refund marks the attempt for a person; the treasurer records it as an expense with its receipt.
- **The `HPP_GETTRANINFO` look-up is unconfirmed for API purchases.** WaafiPay documents it for its hosted page. If it does not find API purchases, "Hubi" reports that, and the webhook remains the source of truth.
- **Free database plan.** On Supabase's free plan there are no automatic backups, and the leaked-password check and session limits can't be turned on. Until the project is on Pro, the portal's full backup (Dejinta → Ururka) is the only copy: take one weekly.

**Error reports.** The site, portal and app report script errors to our own table (`client_errors`), not to an outside service. Anyone can add a report, as with the public forms, so the function strips emails, phone numbers, tokens and query strings, caps the size of each report and of the day's new rows, and keeps rows for 60 days. Only head office administrators can read them.

**Contact record and reminders.** `donor_contacts` records when a donor or member was sent a receipt, reminder or thank-you. It is written only by `log_contact()` (treasurers and administrators, with 2FA, in their branch) and by the reminder jobs. Staff read it within their branch; the public and members cannot. It stores the last nine digits of a phone number, not the message, and is deleted after two years. App reminders go only to the person's own signed-in phones and can be switched off on the phone or, for everyone, by head office.

**Donor statements.** `donor_statement()` shows a signed-in donor only their own gifts. With receipt tokens it shows only what those receipts already show, and an anonymous gift's name stays hidden. Looking a donor up by phone number is limited to treasurers and administrators, scoped to their branch, and written to the audit log with only the last four digits. The website carries that number after the `#`, so it never reaches the server's logs. A statement never puts one name over gifts recorded under different names. Browsers keep receipt tokens for the statement, but staff browsers don't, and the page has a button to forget them on a shared computer.

## Checklist before going live with online payments

- [ ] Sandbox keys in Supabase secrets; webhook registered; one sandbox payment approved, one declined, one reversed. Each showed correctly in the portal and on the public page.
- [ ] Live keys swapped in, webhook registered again, a $1 live payment made and then reversed.
- [ ] 2FA on for every `maamule` and `xisaabiye`.
- [ ] At least one `guddi` member appointed, so expenses can be approved by someone other than the recorder.
