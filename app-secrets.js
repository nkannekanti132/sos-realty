/**
 * Keys for the SOS Realty Worker. This file is never served to visitors (.assetsignore).
 * It IS committed to git so Cloudflare can build the site. Only put real keys here if the
 * GitHub repository is private; otherwise add them in Cloudflare → Settings → Variables and Secrets.
 *
 * A Cloudflare secret with the same name (npx wrangler secret put ...) wins over the value here.
 * Leave a value empty ('') to turn that feature off.
 */
export const APP_SECRETS = {
  // The Google keys are stored as Cloudflare secrets (Workers & Pages → sos-realty → Settings → Variables and Secrets),
  // so they are not in git. Leave these empty.
  // Google OAuth client for "Connect Gmail" (Google Cloud Console → Clients → Web application).
  GOOGLE_CLIENT_ID: '',
  GOOGLE_CLIENT_SECRET: '',
  // Live Trestle (CoreLogic) feed. The client id is committed. The client secret stays a Cloudflare secret.
  TRESTLE_CLIENT_ID: 'trestle_SOSRealtyGroupCherishHomesbyJana20261201115220',
  TRESTLE_CLIENT_SECRET: ''
};
