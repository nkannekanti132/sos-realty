/* Branding (Dec 27, 2026): make the site re-brandable for another agent from Admin → Branding, with no code changes.
   How it works: the site's files keep the original branding (the defaults below). When an admin saves different values,
   the Worker swaps the defaults for the new values as it serves every page, script, stylesheet, SEO file and email.
   Images: each image slot (hero, logos, portrait, icons, area photos...) can be replaced with an uploaded file, kept in
   R2 (BACKUPS bucket, brand/...), and served at the original address, so every page, stylesheet and script picks it up.
   Settings live in D1 (brand_settings, one row). Cached in memory for 60 seconds per Worker instance. */

export const BRAND_DEFAULTS = {
  agentName: 'Janardhan Vangala', agentFirst: 'Janardhan', agentTitle: 'REALTOR\u00ae', agentLicense: 'S.0199103',
  agentPhone: '(702) 215-1838',
  brokerageName: 'SOS Realty Group LLC', brokerageShort: 'SOS Realty Group', brokerageLicense: 'B.143998',
  brokerageStreet: '3450 E. Russell Rd, Suite 209', brokerageCityLine: 'Las Vegas, NV 89120',
  companyName: 'Cherish Homes Realty', tagline: 'A World of Experience', siteDomain: 'cherishhomesrealty.com',
  mainColor: '#0a1830', accentColor: '#c9a24e'
};

/* Fields shown in Admin → Branding: [key, label, help]. */
export const BRAND_FIELDS = [
  ['agentName', 'Agent full name', 'As it should appear everywhere (header, about, emails, SEO).'],
  ['agentFirst', 'Agent first name', 'Used in "Talk with …", "Ask …".'],
  ['agentTitle', 'Agent title', 'For example REALTOR® or Broker-Salesperson.'],
  ['agentLicense', 'Agent license number', ''],
  ['agentPhone', 'Agent phone', 'Format (702) 555-1234. Every format of the old number on the site is changed, and call links too.'],
  ['companyName', 'Own company / team name', 'The site name (for example "Cherish Homes Realty").'],
  ['brokerageName', 'Brokerage legal name', 'For example "ABC Realty LLC".'],
  ['brokerageShort', 'Brokerage short name', 'The name without LLC / Inc.'],
  ['brokerageLicense', 'Brokerage license number', ''],
  ['brokerageStreet', 'Brokerage street address', ''],
  ['brokerageCityLine', 'Brokerage city, state ZIP', ''],
  ['tagline', 'Brokerage tagline', 'Shown with the logo.'],
  ['siteDomain', 'Website domain', 'Without https:// (for example myhomes.com). Used in links, SEO and email addresses on that domain.'],
  ['mainColor', 'Main color', 'The dark navy used for headings, header and buttons.'],
  ['accentColor', 'Accent color', 'The gold used for highlights.']
];

/* Image slots: [key, label, original files served at these addresses]. */
export const BRAND_IMAGES = [
  ['heroImage', 'Hero image (home page, sign-in page)', ['assets/vegas-valley.jpg']],
  ['brokerageLogoLight', 'Brokerage logo, light (header and footer, on dark)', ['assets/sos-logo-white.webp']],
  ['brokerageLogo', 'Brokerage logo, color (about section)', ['assets/sos-realty-logo.png']],
  ['companyLogo', 'Own company logo (shown next to the brokerage logo in the header and footer)', []],
  ['agentPhoto', 'Agent portrait', ['assets/janardhan-vangala.webp', 'assets/janardhan-vangala.jpg']],
  ['siteIcon', 'Site icon (browser tab, phone home screen; square PNG, 512 px)', ['favicon-192.png', 'apple-touch-icon.png', 'assets/app/icon-512.png', 'assets/app/icon-192.png']],
  ['area1', 'Area photo: Las Vegas', ['assets/las-vegas.jpg']],
  ['area2', 'Area photo: Henderson', ['assets/henderson.jpg']],
  ['area3', 'Area photo: North Las Vegas', ['assets/north-las-vegas.jpg']],
  ['area4', 'Area photo: Boulder City', ['assets/boulder-city.jpg']],
  ['area5', 'Area photo: Lake Las Vegas', ['assets/lake-las-vegas.jpg']],
  ['home1', 'Sample home photo 1', ['assets/home-01.jpg']], ['home2', 'Sample home photo 2', ['assets/home-02.jpg']],
  ['home3', 'Sample home photo 3', ['assets/home-03.jpg']], ['home4', 'Sample home photo 4', ['assets/home-04.jpg']],
  ['home5', 'Sample home photo 5', ['assets/home-05.jpg']], ['home6', 'Sample home photo 6', ['assets/home-06.jpg']],
  ['statement', 'Background pattern (statement section)', ['assets/statement.svg']]
];

export const BRAND_SCHEMA = ['CREATE TABLE IF NOT EXISTS brand_settings (id INTEGER PRIMARY KEY, data TEXT, updated_at TEXT)'];

let cache = null;
export async function loadBrand(env, fresh) {
  if (!fresh && cache && cache.until > Date.now()) return cache.value;
  let data = {};
  try {
    await env.DB.prepare(BRAND_SCHEMA[0]).run();
    const row = await env.DB.prepare('SELECT data, updated_at FROM brand_settings WHERE id=1').first();
    if (row && row.data) data = JSON.parse(row.data);
  } catch (e) { data = {}; }
  const value = compile(data);
  cache = { until: Date.now() + 60000, value };
  return value;
}

const digits = s => String(s || '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
function phoneForms(p) {
  const d = digits(p); if (d.length !== 10) return [];
  const a = d.slice(0, 3), b = d.slice(3, 6), c = d.slice(6);
  return [`(${a}) ${b}-${c}`, `+1-${a}-${b}-${c}`, `+1${d}`, `${a}-${b}-${c}`, `${a}.${b}.${c}`, d];
}
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/* Build the replacement plan from saved settings. */
function compile(data) {
  const v = { ...BRAND_DEFAULTS }, set = {};
  for (const [k] of BRAND_FIELDS) { const x = data.fields && data.fields[k]; if (x != null && String(x).trim() && String(x).trim() !== BRAND_DEFAULTS[k]) { v[k] = String(x).trim(); set[k] = v[k]; } }
  const pairs = [];
  const add = (from, to) => { if (from && to != null && from !== to) pairs.push([from, to]); };
  if (set.agentName) add(BRAND_DEFAULTS.agentName, v.agentName);
  if (set.brokerageName) add(BRAND_DEFAULTS.brokerageName, v.brokerageName);
  if (set.brokerageShort || set.brokerageName) { const s = set.brokerageShort || v.brokerageName.replace(/,?\s+(LLC|L\.L\.C\.|Inc\.?|Corp\.?)$/i, ''); add(BRAND_DEFAULTS.brokerageShort, s); add('SOS Realty', s); }
  if (set.companyName) { add(BRAND_DEFAULTS.companyName, v.companyName); add('CherishHomes', v.companyName.replace(/\s+/g, '')); add('Cherish Homes', v.companyName); }
  if (set.brokerageStreet) add(BRAND_DEFAULTS.brokerageStreet, v.brokerageStreet);
  if (set.brokerageCityLine) add(BRAND_DEFAULTS.brokerageCityLine, v.brokerageCityLine);
  if (set.agentLicense) add(BRAND_DEFAULTS.agentLicense, v.agentLicense);
  if (set.brokerageLicense) add(BRAND_DEFAULTS.brokerageLicense, v.brokerageLicense);
  if (set.tagline) add(BRAND_DEFAULTS.tagline, v.tagline);
  if (set.siteDomain) add(BRAND_DEFAULTS.siteDomain, v.siteDomain.replace(/^https?:\/\//, '').replace(/\/.*$/, ''));
  if (set.agentPhone) { const o = phoneForms(BRAND_DEFAULTS.agentPhone), n = phoneForms(v.agentPhone); if (n.length) o.forEach((f, i) => add(f, n[i])); }
  if (set.agentFirst) add(BRAND_DEFAULTS.agentFirst, v.agentFirst);
  if (set.agentTitle) add(BRAND_DEFAULTS.agentTitle, v.agentTitle);
  // Custom "find => replace" lines from the admin, for anything else.
  for (const line of String(data.custom || '').split('\n')) { const m = line.match(/^(.+?)\s*=>\s*(.*)$/); if (m && m[1].trim().length >= 3) add(m[1].trim(), m[2].trim()); }
  const colors = [];
  if (set.mainColor && /^#[0-9a-f]{6}$/i.test(v.mainColor)) colors.push([BRAND_DEFAULTS.mainColor, v.mainColor]);
  if (set.accentColor && /^#[0-9a-f]{6}$/i.test(v.accentColor)) colors.push([BRAND_DEFAULTS.accentColor, v.accentColor]);
  pairs.sort((a, b) => b[0].length - a[0].length);
  const map = new Map(pairs), re = pairs.length ? new RegExp(pairs.map(p => escRe(p[0])).join('|'), 'g') : null;
  const cmap = new Map(colors.map(([a, b]) => [a.toLowerCase(), b])), cre = colors.length ? new RegExp(colors.map(c => escRe(c[0])).join('|'), 'gi') : null;
  const images = {}; for (const [k] of BRAND_IMAGES) if (data.images && data.images[k] && data.images[k].key) images[k] = data.images[k];
  const byPath = new Map(); for (const [k, , paths] of BRAND_IMAGES) if (images[k]) for (const p of paths) byPath.set('/' + p, images[k]);
  const version = String(data.version || 0);
  return {
    data, values: v, images, byPath, version,
    changed: !!(re || cre),
    /* Replace the default branding in a text file. One pass, so a new value is never replaced again. */
    text(s, kind) {
      let out = re ? String(s).replace(re, m => map.get(m)) : String(s);
      if (cre && kind !== 'email') out = out.replace(cre, m => cmap.get(m.toLowerCase()));
      return out;
    },
    /* The same, for text inside a JSON string (email bodies sent through an API). */
    json(s) {
      if (!re) return s;
      return String(s).replace(re, m => JSON.stringify(map.get(m)).slice(1, -1));
    }
  };
}

const TEXT_EXT = /\.(html?|js|mjs|css|md|txt|xml|json|webmanifest)$/i;

/* Serve a static file with the branding applied. Returns null when nothing changes for this request. */
const textCache = new Map();
export async function brandAsset(env, request, url, brand) {
  if (request.method !== 'GET') return null;
  const path = url.pathname === '/' ? '/index.html' : url.pathname;
  // Replaced image: serve the uploaded file at the original address.
  const img = brand.byPath.get(path);
  if (img && env.BACKUPS) {
    const obj = await env.BACKUPS.get(img.key);
    if (obj) return new Response(obj.body, { headers: { 'Content-Type': img.type || 'application/octet-stream', 'Cache-Control': 'public, max-age=300' } });
  }
  if (path.startsWith('/brand-file/')) {
    const k = path.slice(12), im = brand.images[k];
    const obj = im && env.BACKUPS ? await env.BACKUPS.get(im.key) : null;
    return obj ? new Response(obj.body, { headers: { 'Content-Type': im.type || 'application/octet-stream', 'Cache-Control': 'public, max-age=300' } }) : new Response('Not found', { status: 404 });
  }
  if (!brand.changed || !TEXT_EXT.test(path)) return null;
  const ck = brand.version + '|' + path + url.search;
  const hit = textCache.get(ck);
  if (hit) return new Response(hit.body, { headers: hit.headers });
  const res = await env.ASSETS.fetch(request);
  if (!res.ok) return res;
  const body = brand.text(await res.text(), 'file');
  const headers = new Headers(res.headers); headers.delete('Content-Length'); headers.delete('ETag');
  headers.set('Cache-Control', /\.html?$/.test(path) ? 'no-cache' : 'public, max-age=300');
  if (textCache.size > 120) textCache.delete(textCache.keys().next().value);
  textCache.set(ck, { body, headers: [...headers] });
  return new Response(body, { headers });
}

/* Apply the branding to a page the Worker built (SEO pages, robots.txt, llms.txt ...), and add the company logo. */
export async function brandResponse(res, brand) {
  if (!res || !brand) return res;
  const type = res.headers.get('Content-Type') || '';
  if (!/text\/|xml|json/.test(type)) return res;
  let body = await res.text();
  if (brand.changed) body = brand.text(body, 'file');
  if (/text\/html/.test(type) && brand.images.companyLogo) {
    const tag = `<img class="brand-company-logo" src="/brand-file/companyLogo?v=${brand.version}" alt="${brand.values.companyName.replace(/"/g, '&quot;')} logo">`;
    body = body.replace(/(<img[^>]*src="assets\/sos-logo-white\.webp"[^>]*>)/g, '$1' + tag);
  }
  const h = new Headers(res.headers); h.delete('Content-Length');
  return new Response(body, { status: res.status, headers: h });
}

/* Emails sent through the Cloudflare email binding get the same branding. */
export function brandEmailBinding(binding, brand) {
  if (!binding || !brand || !brand.changed || typeof binding.send !== 'function') return binding;
  return new Proxy(binding, { get(t, k) {
    if (k !== 'send') { const x = t[k]; return typeof x === 'function' ? x.bind(t) : x; }
    return msg => {
      const m = { ...msg };
      for (const f of ['subject', 'html', 'text']) if (typeof m[f] === 'string') m[f] = brand.text(m[f], 'email');
      if (m.from && typeof m.from === 'object' && m.from.name) m.from = { ...m.from, name: brand.text(m.from.name, 'email') };
      else if (typeof m.from === 'string') m.from = brand.text(m.from, 'email');
      return t.send(m);
    };
  } });
}

/* Admin actions: brand.get, brand.save, brand.upload, brand.reset. */
export async function brandAction(env, { admin }, action, payload) {
  if (!/^brand\./.test(action)) return null;
  const json = (o, s) => new Response(JSON.stringify(o), { status: s || 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
  const cur = (await loadBrand(env, true)).data || {};
  const save = async data => {
    data.version = Date.now();
    await env.DB.prepare('INSERT INTO brand_settings (id, data, updated_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at').bind(JSON.stringify(data), new Date().toISOString()).run();
    cache = null;
    return state(await loadBrand(env, true));
  };
  const state = b => ({ ok: true, fields: BRAND_FIELDS, defaults: BRAND_DEFAULTS, images: BRAND_IMAGES.map(([k, l, p]) => ({ key: k, label: l, original: p[0] || '', set: !!b.images[k], name: b.images[k] && b.images[k].name || '' })),
    saved: b.data.fields || {}, custom: b.data.custom || '', version: b.version });
  if (action === 'brand.get') return json(state(await loadBrand(env, true)));
  if (action === 'brand.save') {
    const fields = {};
    for (const [k] of BRAND_FIELDS) { const x = payload.fields && payload.fields[k]; if (x != null && String(x).trim()) fields[k] = String(x).trim().slice(0, 300); }
    if (fields.mainColor && !/^#[0-9a-f]{6}$/i.test(fields.mainColor)) return json({ ok: false, error: 'Main color must look like #0a1830.' });
    if (fields.accentColor && !/^#[0-9a-f]{6}$/i.test(fields.accentColor)) return json({ ok: false, error: 'Accent color must look like #c9a24e.' });
    return json(await save({ ...cur, fields, custom: String(payload.custom || '').slice(0, 5000) }));
  }
  if (action === 'brand.upload') {
    const slot = BRAND_IMAGES.find(([k]) => k === payload.slot);
    if (!slot) return json({ ok: false, error: 'Unknown image.' });
    if (!env.BACKUPS) return json({ ok: false, error: 'File storage (R2) is not connected.' });
    const type = String(payload.type || '');
    if (!/^image\/(png|jpe?g|webp|svg\+xml|gif)$/.test(type)) return json({ ok: false, error: 'Use a PNG, JPG, WebP, SVG or GIF image.' });
    const bytes = Uint8Array.from(atob(String(payload.data || '')), c => c.charCodeAt(0));
    if (bytes.length > 6 * 1024 * 1024) return json({ ok: false, error: 'The image is larger than 6 MB.' });
    const key = `brand/${slot[0]}-${Date.now()}`;
    await env.BACKUPS.put(key, bytes, { httpMetadata: { contentType: type } });
    const old = cur.images && cur.images[slot[0]];
    if (old && old.key) await env.BACKUPS.delete(old.key).catch(() => {});
    return json(await save({ ...cur, images: { ...(cur.images || {}), [slot[0]]: { key, type, name: String(payload.name || '').slice(0, 120) } } }));
  }
  if (action === 'brand.reset') {
    const images = { ...(cur.images || {}) }, old = images[payload.slot];
    if (old && old.key && env.BACKUPS) await env.BACKUPS.delete(old.key).catch(() => {});
    delete images[payload.slot];
    return json(await save({ ...cur, images }));
  }
  return json({ ok: false, error: 'Unknown action.' }, 400);
}
