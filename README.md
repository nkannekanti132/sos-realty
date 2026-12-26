# Janardhan Vangala — SOS Realty Group | Professional Frontend

A clean, responsive, text-free-photography **non-3D** real-estate website redesign created for Janardhan Vangala and SOS Realty Group LLC. Built with plain HTML, CSS and JavaScript; no bundler or backend required.

## Open
- Open `index.html` in a browser (or run any static server in this folder).
- Or open the separately provided `janardhan-vangala-professional-preview.html` single-file preview, which embeds its local assets and styles.

## QA and Prod
Two branches, two Cloudflare Workers. Push to a branch and Cloudflare deploys it.

| | QA | Prod |
| --- | --- | --- |
| Git branch | `qa` (default branch, not protected) | `prod` (protected) |
| Worker | `sos-realty-qa` | `sos-realty` |
| URL | https://qa.cherishhomesrealty.com (also https://sos-realty-qa.realtorjanardhan.workers.dev) | https://cherishhomesrealty.com |
| D1 database | `sos-realty-qa` | `sos-realty` |
| Settings in `wrangler.jsonc` | `env.qa` | top level |
| Deploy command | `npx wrangler deploy --env qa` | `npx wrangler deploy` |

How a change reaches Prod:
1. Push or merge it into `qa`. Cloudflare deploys it to the QA URL.
2. Test it on QA.
3. Open a pull request from `qa` into `prod` and merge it with "Create a merge commit". Cloudflare deploys it to cherishhomesrealty.com.

`prod` only changes through pull requests. `main` is the old production branch and is no longer used once Cloudflare deploys Prod from `prod`.

Keep in mind:
- QA has its own database, so sign-ups and edits on QA never reach the real data. Admin → Configuration settings are stored in the database too, so QA and Prod each have their own. "Demo accounts skip the code" and the test accounts are for QA: in Prod set it to No and change the test account passwords.
- QA does not inherit bindings or `vars`. A var or binding added at the top level of `wrangler.jsonc` must also be added under `env.qa`.
- Secrets are set per Worker. For QA: `npx wrangler secret put NAME --env qa`, or the `sos-realty-qa` Worker's Settings → Variables and Secrets.
- Trestle: `TRESTLE_CLIENT_ID` and `TRESTLE_CLIENT_SECRET` are the IDX / website feed (public listings). `TRESTLE_VOW_CLIENT_ID` and `TRESTLE_VOW_CLIENT_SECRET` are the VOW feed; when both are set, Pull live feed now and the daily scan use them so agent remarks (`PrivateRemarks`) are included. The public site never shows that field.
- Google sign-in and "Connect Gmail" only work on a URL whose `/api/auth/google/callback` and `/api/gmail/callback` addresses are in the Google client's Authorized redirect URIs.

## Design approach
- Editorial typography, ivory and navy palette, subtle gold accents.
- Original SOS Realty Group imagery and Janardhan portrait supplied by the site/reference screenshots.
- No 3D viewers, canvas models, flythroughs or WebGL.
- Listings: every city and area in the Las Vegas REALTORS® MLS feed (since Dec 25, 2026; before, only the four cities below). The four community guides are Las Vegas, Henderson, North Las Vegas, Boulder City.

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

