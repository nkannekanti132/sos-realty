# Tools, accounts and costs

Everything the SOS Realty / Cherish Homes website runs on: what each tool does, where its settings live, how a change gets to the live site, how the data is backed up, and what it all costs. Admins only (Help → Tools and costs). Last checked December 27, 2026; prices change, so confirm on each provider's pricing page before budgeting.

**Never put a password, key or token in this file, in the code or in a chat.** Secrets live only in the Cloudflare dashboard (Workers → the worker → Settings → Variables and Secrets) or, on your own computer, in `.dev.vars` (which is never committed).

## The big picture

```mermaid
flowchart LR
  VS[VS Code or Claude: edit code] --> GH[GitHub repo nkannekanti132/sos-realty]
  GH -->|push to qa| QA[Cloudflare Worker sos-realty-qa<br>qa.cherishhomesrealty.com]
  GH -->|pull request qa → prod| PR[prod branch]
  PR --> PROD[Cloudflare Worker sos-realty<br>cherishhomesrealty.com]
  PROD --- D1[(D1 database sos-realty)]
  PROD --- R2[(R2 bucket cherish-realty-backups)]
  PROD --- AI[Workers AI and Browser Run]
  PROD --> TR[Trestle MLS feed: IDX + VOW]
  PROD --> GG[Google: sign-in and Gmail]
  PROD --> TW[Twilio Verify: text codes]
  PROD --> EM[Cloudflare Email Service and Resend: email]
```

## The tools

| Tool | What it's used for | Account / where | Cost |
|---|---|---|---|
| **VS Code** | Code editor on your computer (optional; Claude edits the code in the cloud) | code.visualstudio.com | Free |
| **GitHub** | Holds the code. Two branches: `qa` (test site) and `prod` (live site). Changes reach the live site only through a pull request from `qa` to `prod`, which you create and merge | github.com/nkannekanti132/sos-realty | Free |
| **GitHub Desktop** | Optional app for pulling the code to your computer | desktop.github.com | Free |
| **Node.js** | Runs the automated tests (`node tests/…`) and local test copies of the site (`start-local.bat`) | nodejs.org | Free |
| **Wrangler** | Cloudflare's command-line tool, for local runs and manual deploys; settings in `wrangler.jsonc` | npm package `wrangler` | Free |
| **Cloudflare Workers** | Runs the whole website: pages, the API, scheduled jobs. Two workers: `sos-realty` (live) and `sos-realty-qa` (test) | dash.cloudflare.com → Workers & Pages | Workers Paid plan, see Costs |
| **Cloudflare Workers Builds** | Deploys automatically about 3 minutes after a push: `qa` → test site, `prod` → live site | Worker → Settings → Build | Included |
| **Cloudflare DNS and domain** | `cherishhomesrealty.com` and `qa.cherishhomesrealty.com` (custom domains on the workers), email records (MX, SPF, DKIM) | Cloudflare → the domain | Domain renewal, see Costs |
| **Cloudflare D1** | The database: contacts, tasks, showings, loans, listings data, settings, users | `sos-realty` (live), `sos-realty-qa` (test) | Included |
| **Cloudflare R2** | File storage: nightly database backups, uploaded documents (ARM Records), branding images, task screenshots (`task-images/`), cached city list and catalog | `cherish-realty-backups` (live), `cherish-realty-qa-backups` (test); binding `BACKUPS` | Free up to 10 GB |
| **Workers AI** | Reads web pages and documents: builder rate offers, quick move-in homes, turnkey rentals, ARM riders | binding `AI` | Small daily free amount, then per use |
| **Browser Run** (Browser Rendering) | Opens builder websites that need a real browser, and prints the calculator PDFs | binding `BROWSER` | 10 hours a month included |
| **Cloudflare Email Service** | Sends sign-in codes and system emails from the site's domain | binding `EMAIL`; `OTP_FROM_EMAIL`, `OTP_FROM_NAME` | 3,000 a month included |
| **Trestle (CoreLogic)** | The Las Vegas REALTORS® MLS feed. **IDX** key: listings shown to the public. **VOW** key: agent-only fields (agent remarks, showing instructions) | trestle.corelogic.com; `TRESTLE_CLIENT_ID/SECRET`, `TRESTLE_VOW_CLIENT_ID/SECRET` | Billed through the MLS / CoreLogic; check your invoice |
| **Google Cloud** | One OAuth client (project owned by realtorjanardhan@gmail.com) for "Sign in with Google" and the **Gmail connection** that sends listing alerts | console.cloud.google.com → APIs & Services → Credentials; `GOOGLE_CLIENT_ID` (public), `GOOGLE_CLIENT_SECRET` (secret) | Free |
| **Gmail** | Sends listing alerts as you (Configurations → Gmail). The connection needs "Manage drafts and send emails" ticked | Admin → Configurations → Gmail | Free |
| **Resend** | Sends the newsletter; also the SMTP server for Gmail "Send mail as" your domain address | resend.com; `RESEND_API_KEY` | Free tier, or Pro |
| **Twilio Verify** | Texts sign-in and phone-check codes. Uses an approved Trust Hub Individual profile | twilio.com/console; `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SID` | Per successful code |
| **Web Push** | Phone notifications for the admin app (showings, 7 AM task summary) | `VAPID_PRIVATE_JWK`, `PUSH_CONTACT` | Free |
| **Facebook Login** | Optional "Sign in with Facebook" | developers.facebook.com; `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET` | Free |
| **Cloudflare Turnstile** | Optional bot check on Create account and website message forms (Configurations → Security) | Cloudflare dashboard → Turnstile; site key in Configurations, `TURNSTILE_SECRET` | Free |
| **Cloudflare Email Routing** | Receives tasks@cherishhomesrealty.com and hands each email to the Worker, which makes a task (Task inbox) | Cloudflare → Email → Email Routing → route `tasks` to the Worker | Free |
| **Have I Been Pwned** (Pwned Passwords) | Refuses new passwords known from data leaks; only the first 5 characters of a one-way code of the password are sent (Configurations → Security) | No account (api.pwnedpasswords.com) | Free |
| **Maps** | Leaflet map library (unpkg.com) with OpenStreetMap tiles | No account | Free; keep usage fair (OpenStreetMap tile policy) |
| **Google Fonts** | DM Sans, Manrope, Playfair Display | No account | Free |
| **Claude** | Builds and changes the site, checks QA, writes the guides | claude.ai | Your Claude plan |

## Secrets and settings

Set each one on **both** workers (`sos-realty` and `sos-realty-qa`) unless it's live-only. Plain settings (`vars`) are in `wrangler.jsonc`; secrets only in the dashboard.

| Name | Kind | What it is |
|---|---|---|
| `TRESTLE_CLIENT_ID`, `TRESTLE_CLIENT_SECRET` | Secret | MLS IDX feed key (live site only; QA has no MLS feed) |
| `TRESTLE_VOW_CLIENT_ID`, `TRESTLE_VOW_CLIENT_SECRET` | Secret | MLS VOW feed key (agent-only fields) |
| `GOOGLE_CLIENT_ID` | Setting | Google OAuth client ID (public by design) |
| `GOOGLE_CLIENT_SECRET` | Secret | Google OAuth client secret |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SID` | Secret | Twilio account and Verify service |
| `RESEND_API_KEY` | Secret | Resend, for the newsletter |
| `OTP_FROM_EMAIL`, `OTP_FROM_NAME` | Setting | Sender of sign-in emails (on a domain onboarded to Cloudflare Email Service) |
| `VAPID_PRIVATE_JWK`, `PUSH_CONTACT` | Secret / setting | Web Push keys and contact |
| `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET` | Setting / secret | Facebook Login (optional) |
| `TURNSTILE_SECRET` | Secret | Cloudflare Turnstile secret key (optional; the site key goes in Configurations → Security) |
| `SITE_URL` | Setting | The site's address, used in email links |
| Bindings `DB`, `BACKUPS`, `AI`, `BROWSER`, `EMAIL`, `ASSETS` | `wrangler.jsonc` | Database, R2 bucket, Workers AI, Browser Run, email, site files |

Other settings live in the database and are changed in the admin: Configurations (Gmail, alerts, Featured listings agent, feature switches), Branding, Newsletter, Today's Rates, Website Menu.

## Security (Dec 30, 2026)

The site's own protections are switched on and off in **Admin → Configurations → Security**: wrong-password pause (with an email to the owner), browser security headers, "Admins must use two-step sign-in", admin sign-out after inactivity, new-device sign-in emails, refusing leaked passwords, and the Turnstile bot check. Sign-up verifies the email before a password is chosen. Each person's agreements (Terms, Privacy, Investor Access Agreement, newsletter and contact consent) are kept with a copy of the text. Details: Admin Guide → Security settings.

Outside the site, keep these safe too:

| Account | What to do |
|---|---|
| GitHub, Cloudflare, Google, Twilio, Resend, Trestle | Turn on two-step sign-in. Whoever gets into one of these controls the website or its data. |
| GitHub `prod` branch | Branch protection: changes only through a pull request; no force-push. Turn on Dependabot and secret scanning. |
| Your email domain | SPF, DKIM and DMARC records (Cloudflare → Email → DMARC Management), so nobody can send email that looks like it's from your domain (wire-fraud scams). |
| The QA site | Optional: Cloudflare Access (free for small teams) so only you and Nikhil can open it. |
| Backups | Restore one backup to the QA site once a quarter, so you know restoring works. |

## How a change gets to the live site

1. The change is made and pushed to the **`qa`** branch. Cloudflare deploys the QA site in about 3 minutes.
2. Check it on **qa.cherishhomesrealty.com** (orange border = QA). Sign in with the QA demo accounts only there.
3. On GitHub, open the pull request **qa → prod** (github.com/nkannekanti132/sos-realty/compare/prod...qa) and merge it. The live site deploys in about 3 minutes.
4. **Data fixes** (not code) can be made on the live database directly, after a backup.

If a deploy breaks the live site: on Cloudflare → `sos-realty` → **Deployments**, roll back to the previous version, then fix on `qa`.

## Backups

| What | When | Kept |
|---|---|---|
| Full database copy to R2 (`cherish-realty-backups`) | Every morning (the 6 AM Pacific job) | 90 days, older ones removed automatically |
| Copy before risky changes (merging duplicates, restoring) | Automatically, labelled with the reason | 90 days |
| **Backup now** download (one JSON file) | Whenever you click it (Admin → Backups) | On your computer; keep one somewhere safe each month |
| D1 Time Travel (Cloudflare's own point-in-time restore) | Always on | 30 days on Workers Paid (restore with `wrangler d1 time-travel`) |

Restore a table, or chosen records, from Admin → Backups. Sign-in sessions, codes and the Gmail connection are not backed up (they're re-created by signing in or reconnecting). Uploaded files and branding images live in R2 itself; R2 is durable storage, but download anything irreplaceable.

## Scheduled jobs

| Schedule (UTC) | Pacific | What runs |
|---|---|---|
| `0 14 * * *` | 6 AM daily | Database backup to R2 and the daily MLS scan |
| `*/15 * * * *` | Every 15 minutes | Phone notifications, newsletter (7 AM daily / Monday weekly), nightly price changes (3 AM), quick move-in scan, listing dates |

## Costs

Typical month for this site, at today's traffic:

| Service | Plan | What's included | Beyond that | Expected |
|---|---|---|---|---|
| Cloudflare Workers Paid | $5 / month minimum per account | 10 million requests and 30 million CPU ms a month | $0.30 per million requests, $0.02 per million CPU ms | **$5** |
| Cloudflare D1 | Included | 25 billion rows read, 50 million rows written, 5 GB a month | $0.001 per million rows read, $1.00 per million written, $0.75 per GB | $0 |
| Cloudflare R2 | Free tier | 10 GB stored, 1 million writes, 10 million reads a month | $0.015 per GB-month | $0 |
| Workers AI | Free daily amount | 10,000 Neurons a day | $0.011 per 1,000 Neurons | $0 to a few dollars |
| Browser Run | Included | 10 browser hours a month | $0.09 per hour | $0 |
| Cloudflare Email Service | Included | 3,000 emails a month | $0.35 per 1,000 | $0 |
| Cloudflare Turnstile | Free | Unlimited checks | | $0 |
| Have I Been Pwned (Pwned Passwords) | Free | No limit for this use | | $0 |
| Domain (.com) | Cloudflare Registrar, at cost | | | about $10 to $11 a **year** |
| Twilio Verify (SMS) | Pay as you go | | $0.05 per successful code + about $0.008 per text (US) | about $0.06 per code |
| Resend | Free | 3,000 emails a month, 100 a day | Pro $20 / month for 50,000 | $0 (Pro if the newsletter outgrows 100 a day) |
| Trestle IDX / VOW | Through the MLS / CoreLogic | | | See your invoice |
| GitHub, VS Code, Node.js, Google Cloud, Gmail, maps, fonts | Free | | | $0 |
| Claude | Your plan | | | Your plan |

**Rough total:** about **$5 a month** for Cloudflare, plus about $1 a month for the domain, plus Twilio codes as used, plus the MLS feed fees. Watch the Cloudflare dashboard (Billing and Workers → Usage) once a month.

Where usage could grow: Workers AI (document reading, builder scans), Browser Run (builder websites), and the newsletter (Resend's free 100-a-day limit).

## Setting the site up for another agent

1. **Code:** fork or copy the GitHub repo; connect it to two new Cloudflare workers (live and QA) with Workers Builds.
2. **Cloudflare:** create the D1 databases and R2 buckets; update their names and IDs in `wrangler.jsonc`; add the custom domains.
3. **Secrets:** the agent's own Trestle IDX / VOW keys (from their MLS), Google OAuth client, Twilio, Resend, VAPID keys.
4. **Email:** onboard their domain to Cloudflare Email Service; set `OTP_FROM_EMAIL` / `OTP_FROM_NAME`.
5. **Admin → Branding:** names, licenses, phone, domain, colors, logos, hero and other images.
6. **Admin → Configurations:** connect Gmail; Featured listings agent name / MLS ID; Newsletter sender.
7. **Market:** if it's not Las Vegas, the MLS feed, cities and map area need code changes (ask Claude).

## When something breaks

| Symptom | Where to look |
|---|---|
| Site down or blank | Cloudflare → worker → Deployments (roll back) and Logs |
| No listings | Cloudflare → `sos-realty` → Logs; Trestle keys; Admin → Configurations → last pull time |
| Text codes fail | Admin error message shows the Twilio code; twilio.com/console → Monitor → Logs |
| Emails not arriving | Cloudflare → Email Service → activity; Resend → Emails; Gmail connection in Configurations |
| Google sign-in error | Google Cloud → Credentials → the OAuth client's redirect addresses |
| Need old data back | Admin → Backups (restore), or D1 Time Travel |
