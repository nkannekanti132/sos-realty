/**
 * Keys for the SOS Realty Worker. This file is never served to visitors (.assetsignore).
 * It IS committed to git so Cloudflare can build the site. Only put real keys here if the
 * GitHub repository is private; otherwise add them in Cloudflare → Settings → Variables and Secrets.
 *
 * A Cloudflare secret with the same name (npx wrangler secret put ...) wins over the value here.
 * Leave a value empty ('') to turn that feature off.
 */
export const APP_SECRETS = {
  // Google OAuth client for "Connect Gmail" (Google Cloud Console → Clients → Web application).
  // The client id is public and is also set in wrangler.jsonc. The client secret stays a Cloudflare secret.
  GOOGLE_CLIENT_ID: '405623352227-9qbbq8nceo99dc5r7an4i564nl5rtds3.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: '',
  // Facebook app for "Continue with Facebook" (developers.facebook.com → your app → App settings → Basic).
  // The app id is public. The app secret stays a Cloudflare secret (FACEBOOK_APP_SECRET).
  FACEBOOK_APP_ID: '',
  FACEBOOK_APP_SECRET: '',
  // Live Trestle (CoreLogic) IDX / website feed. The client id is committed. The client secret stays a Cloudflare secret.
  TRESTLE_CLIENT_ID: 'trestle_SOSRealtyGroupCherishHomesbyJana20261201115220',
  TRESTLE_CLIENT_SECRET: '',
  // VOW feed (PrivateRemarks / agent remarks). Both values stay Cloudflare secrets. When set, the
  // daily scan and "Pull live feed now" use this pair; the public catalog stays on the IDX key above.
  TRESTLE_VOW_CLIENT_ID: '',
  TRESTLE_VOW_CLIENT_SECRET: ''
};
