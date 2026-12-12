# Janardhan Vangala — SOS Realty Group | Professional Frontend

A clean, responsive, text-free-photography **non-3D** real-estate website redesign created for Janardhan Vangala and SOS Realty Group LLC. Built with plain HTML, CSS and JavaScript; no bundler or backend required.

## Open
- Open `index.html` in a browser (or run any static server in this folder).
- Or open the separately provided `janardhan-vangala-professional-preview.html` single-file preview, which embeds its local assets and styles.

## QA and Prod
The site runs as two separate Cloudflare Workers. Each has its own URL, database, secrets and Admin → Configuration settings, so testing on QA never touches Prod.

| | Prod | QA |
| --- | --- | --- |
| Git branch | `main` | `qa` |
| Worker | `sos-realty` | `sos-realty-qa` |
| URL | https://sos-realty.realtorjanardhan.workers.dev and https://cherishhomesrealty.com | https://sos-realty-qa.realtorjanardhan.workers.dev |
| D1 database | `sos-realty` | `sos-realty-qa` |
| Settings in `wrangler.jsonc` | top level | `env.qa` |
| Deploy command | `npx wrangler deploy` | `npx wrangler deploy --env qa` |
| Daily job (feed pull, greetings) | 14:00 UTC | off |
| "Demo accounts skip the code" | No | Yes |

How a change reaches Prod:
1. Merge or push it into `qa`. Cloudflare deploys `qa` to the QA URL.
2. Test it on QA.
3. Open a pull request from `qa` into `main` and merge it once `Workers Builds: sos-realty` passes. Choose "Create a merge commit" so `qa` and `main` keep the same history. Cloudflare deploys `main` to Prod.

If something is merged into `main` another way (a hotfix, or a squash merge), merge `main` back into `qa` afterwards.

Keep in mind:
- QA does not inherit bindings or `vars`. A var or binding added at the top level of `wrangler.jsonc` must also be added under `env.qa`, and under `previews` if pull request previews need it.
- Secrets are set per Worker. For QA: `npx wrangler secret put NAME --env qa`.
- Admin → Configuration settings are stored in the database, so Prod and QA each have their own values. "Demo accounts skip the code" and the Test Accounts are for QA only: in Prod set it to No and do not keep test accounts with known passwords.
- Google sign-in and "Connect Gmail" only work on a URL whose `/api/auth/google/callback` and `/api/gmail/callback` addresses are listed in the Google client's Authorized redirect URIs.
- Pull request previews are built under the Prod Worker and still use the production database (see `previews` in `wrangler.jsonc`).

One-time setup (QA does not exist until this is done):
1. Cloudflare: create the D1 database `sos-realty-qa` and add its `database_id` under `env.qa` in `wrangler.jsonc`.
2. Git: create the `qa` branch from `main`.
3. Cloudflare: create the Worker `sos-realty-qa` connected to this repository, with production branch `qa`, deploy command `npx wrangler deploy --env qa`, and builds for other branches turned off. Add QA's secrets.
4. GitHub: protect `main` so it only changes through a pull request with `Workers Builds: sos-realty` passing.

## Design approach
- Editorial typography, ivory and navy palette, subtle gold accents.
- Original SOS Realty Group imagery and Janardhan portrait supplied by the site/reference screenshots.
- No 3D viewers, canvas models, flythroughs or WebGL.
- The four covered communities are Las Vegas, Henderson, North Las Vegas, Boulder City.

## Mock features
- Main property search, filters, advanced search and illustrated map preview.
- Featured homes, open houses, saved favorites, saved searches and local-only listing alerts.
- Detailed valuation request form, mortgage calculator and assumable-loan estimator.
- Buyer/seller resources and agent information/contact form.
- Client-side mock data (`mock-backend.js`) with browser localStorage; demo forms **do not send anything**.

## Contact information from the original site
Janardhan Vangala / SOS Realty Group LLC
(702) 215-1838 — realtorjanardhan@gmail.com
3450 E. Russell Rd, Suite 209, Las Vegas, NV 89120

## Important before launch
- Replace fictional sample property listings, prices, open houses and map markers with a licensed IDX/MLS feed.
- Wire form submissions and alerts to a real secure backend/CRM, and provide production privacy/consent disclosures.
- Verify brokerage licensing and other required real-estate disclosures, marketing copy and current contact details.
- Replace cropped reference-site photos with original, high-resolution photography supplied by the agent for production.
- Conduct visual and usability QA in the target browsers and devices before deployment.

## Clean photo revision
- Removed typography baked into the source community screenshots by using their unobstructed upper photo portions.
- Community labels and guide actions are now separate white card sections below photographs.
- Removed hero-photo captions and promotional badges from images.
- The four source community images remain low-resolution screenshot-derived crops; replace them with licensed original photos before production.

## Four-neighborhood homepage update
- Replaced the former three service-promo cards with four community cards: Las Vegas, Henderson, North Las Vegas, Boulder City.
- Each community name, description and CTA is accessible live HTML below its picture; no text or CTA overlays on pictures.
- Cards open the corresponding community guide in the existing client-side frontend.
- Removed the duplicated lower community-card grid so the page presents one clear set of neighborhood choices.

Test Add for ReadMe file

