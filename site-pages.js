/**
 * Pages that bring in search visitors (Dec 27, 2026). Each has its own address and is written on the server, so search
 * engines and AI crawlers can read it; site-pages-ui.js adds the tools.
 *   /property-tax-cap       Clark County property tax cap checker (3% or up to 8%)
 *   /moving-to-las-vegas    California vs. Nevada costs, area match quiz, new-resident checklist
 *   /homes                  Homes by feature, and /homes/<feature> below
 * MLS listings are loaded by the page from /api/homes/<feature> and never written into the HTML (same rule as seo.js).
 *
 * YEARLY CHECK: the California tax figures are in site-pages-ui.js (CA). The tax cap rules come from the Assessor's page.
 */
import { featureCatalog } from './assumable-automation.js';

const has = (...w) => '(' + w.map(x => `contains(tolower(PublicRemarks),'${x}')`).join(' or ') + ')';
const TEXT = 'the listing description', FIELD = 'the MLS fields';
const NELLIS = 'Latitude ge 36.12 and Latitude le 36.36 and Longitude ge -115.18 and Longitude le -114.89';

/* params: conditions the normal home search already knows. clauses: extra conditions for the feed, best first. */
export const FEATURES = {
  'rv-garage': { nav: 'RV garage or parking', h1: 'Las Vegas homes with RV parking or an RV garage', title: 'Las Vegas Homes for Sale with RV Garage or RV Parking',
    desc: 'Homes for sale around Las Vegas whose listing mentions an RV garage, RV parking or RV access. Live from the MLS.',
    body: ['Not every “RV” home fits every rig. Before you tour, measure your rig’s length and height, and ask for the gate width, the garage door height and whether there is a hookup or dump.', 'HOA rules matter too. Some communities limit how long an RV can be parked where neighbors can see it, even on your own lot.'],
    faq: [['Does every HOA allow RV parking?', 'No. Many limit or ban visible RV parking. Read the community’s rules (CC&Rs) before you make an offer.'], ['What size RV garage do I need?', 'Measure your rig with the air conditioner and hitch included, then compare it with the door height and the depth inside. Ask for real measurements, not the listing’s estimate.']],
    clauses: [{ filter: has('rv garage', 'rv parking', 'rv access', 'rv gate'), by: TEXT }] },
  'casita': { nav: 'Casita or guest house', h1: 'Las Vegas homes with a casita or guest house', title: 'Las Vegas Homes for Sale with a Casita or Guest House',
    desc: 'Homes for sale around Las Vegas whose listing mentions a casita or guest house, for visitors, family or a home office. Live from the MLS.',
    body: ['A casita can be a detached guest house or an attached suite with its own entrance. Ask whether it has its own bathroom, kitchen and air conditioning, and whether it was built with permits.', 'Read the description closely: some listings say there is room to build a casita, not that one exists.'],
    faq: [['Can I rent out a casita?', 'It depends on the city or county rules, the HOA and the length of the stay. Stays of 30 days or less usually need a short-term rental license. Check before you count on the income.']],
    clauses: [{ filter: has('casita', 'guest house', 'guesthouse'), by: TEXT }] },
  'pool': { nav: 'Pool', h1: 'Las Vegas homes with a pool', title: 'Las Vegas Homes for Sale with a Private Pool',
    desc: 'Homes for sale around Las Vegas with a private pool. Filter by city, price and bedrooms. Live from the MLS.',
    body: ['Have the pool inspected as well as the house: the pump, heater, filter, surface and any leaks. Ask for a year of power and water bills so the running cost is no surprise.'],
    faq: [['Should I get a separate pool inspection?', 'Yes, it is a good idea. A general home inspection may not cover the pool equipment in detail.']],
    clauses: [{ filter: 'PoolPrivateYN eq true', by: FIELD }, { filter: has('private pool', 'sparkling pool', 'pool and spa', 'pool & spa', 'heated pool'), by: TEXT }] },
  'single-story': { nav: 'Single-story', h1: 'Single-story homes in Las Vegas', title: 'Single-Story Homes for Sale in Las Vegas',
    desc: 'One-level houses for sale around Las Vegas, with no stairs. Filter by city, price and bedrooms. Live from the MLS.',
    body: ['One-level homes have no stairs and one roofline to cool. They often sit on wider lots, so compare the price per square foot with two-story homes nearby.'],
    faq: [['Are single-story homes more expensive in Las Vegas?', 'Often, per square foot, because they need more land for the same living space. Compare recent sales in the same neighborhood.']],
    params: { stories: '1', type: 'House' }, clauses: [{ filter: '', by: FIELD }] },
  '55-plus': { nav: '55+ communities', h1: '55+ community homes in Las Vegas', title: '55+ Communities in Las Vegas: Homes for Sale',
    desc: 'Homes for sale in age-restricted (55+) communities around Las Vegas. Filter by city, price and bedrooms. Live from the MLS.',
    body: ['Age-restricted communities usually ask that at least one resident is 55 or older, and set their own rules for younger residents and guests. Compare what the HOA fee covers: clubhouse, pool, golf, yard care and security vary widely.'],
    faq: [['Can someone under 55 live in a 55+ community?', 'Sometimes. Federal law lets these communities have some younger residents, and each community sets its own rules. Read them before you make an offer.']],
    clauses: [{ filter: 'SeniorCommunityYN eq true', by: FIELD }, { filter: has('55+', 'age restricted', 'age-restricted'), by: TEXT }] },
  'no-hoa': { nav: 'No HOA', h1: 'Las Vegas homes with no HOA', title: 'Las Vegas Homes for Sale with No HOA',
    desc: 'Homes for sale around Las Vegas with no HOA fee listed. Filter by city, price and bedrooms. Live from the MLS.',
    body: ['These listings show no HOA fee. A blank fee is not proof, so confirm there is no HOA in the title report. City and county rules still apply to parking, fences and additions.'],
    faq: [['How do I confirm a home has no HOA?', 'The preliminary title report lists recorded community rules (CC&Rs). Ask your agent to check it during your due diligence period.']],
    params: { hoa: 'no', type: 'House' }, clauses: [{ filter: '', by: FIELD }] },
  'near-nellis-afb': { nav: 'Near Nellis AFB', h1: 'Homes for sale near Nellis Air Force Base', title: 'Homes for Sale near Nellis AFB, Las Vegas',
    desc: 'Homes for sale within about eight miles of Nellis Air Force Base, for service members, veterans and civilians. Live from the MLS.',
    body: ['This search covers homes within about eight miles of the base, in northeast Las Vegas and North Las Vegas. Drive the route at your commute time, and check for aircraft noise in person.', 'Buying with a VA loan? You may be able to buy with no down payment, and some sellers have a low-rate VA loan you could take over.'],
    faq: [['Can a VA loan be assumed?', 'Yes, with the loan servicer’s approval, and the buyer does not have to be a veteran. The seller’s entitlement can stay tied up unless an eligible veteran substitutes their own.'], ['Do I need a down payment with a VA loan?', 'Often not, if you qualify and have full entitlement. Your lender confirms this with your Certificate of Eligibility.']],
    clauses: [{ filter: NELLIS, by: 'the map location' }], links: [['/assumable-homes', 'Homes with assumable VA and FHA loans'], ['/fha-va-calculator', 'VA loan calculator']] }
};

const ASSESSOR = 'https://www.clarkcountynv.gov/government/assessor/general_information/tax-abatement';
const PAGES = {
  '/property-tax-cap': { nav: 'Property tax cap checker', h1: 'Is your Las Vegas property tax cap right?', title: 'Clark County Property Tax Cap Checker: 3% or 8%?',
    desc: 'Free checker for Clark County homeowners. See if your home should have the 3% property tax cap, what a higher cap may cost, and how to correct it.',
    lede: 'Nevada limits how fast your tax bill can rise: 3% a year for the home you live in, up to 8% for other property. New owners often have to claim the lower cap. Check yours in a minute.', tool: 'tax',
    faq: [['Who gets the 3% property tax cap in Clark County?', 'The owner of a primary residence: a house, townhouse, condo or manufactured home. You can claim only one in Nevada. Some rentals with low enough rents can qualify too.'],
      ['Is the 3% cap automatic when I buy?', 'Don’t assume so. The Assessor mails a postcard after a sale or ownership change. Sign it and return it to say the home is your primary residence.'],
      ['Can I lose the 3% cap?', 'Yes. A newly recorded ownership document, such as moving the home into a trust or adding someone to the title, removes it until you return a new postcard. A refinance with no ownership document does not.'],
      ['Does the cap apply to a brand-new home?', 'Not in the first fiscal year. The 3% or up-to-8% cap starts the next fiscal year.'],
      ['How do I correct my tax cap?', 'Call the Clark County Assessor at (702) 455-3882. You can correct the cap for the current fiscal year until June 30.'],
      ['Is the tax cap the same as a homestead?', 'No. A Nevada homestead declaration protects home equity from some creditors. It does not change your property tax.']],
    sources: [['Clark County Assessor: tax abatement', ASSESSOR], ['Clark County Assessor', 'https://www.clarkcountynv.gov/government/assessor/']], ask: 'Questions about your home’s taxes or value?', about: 'Property tax cap checker', intent: 'info' },
  '/moving-to-las-vegas': { nav: 'Moving to Las Vegas', h1: 'Moving to Las Vegas', title: 'Moving to Las Vegas from California: Costs, Areas and Checklist',
    desc: 'Compare California and Nevada income tax, find Las Vegas areas that fit how you live, and use a new-resident checklist. Free, from a local Realtor.',
    lede: 'See what the move could save you, which parts of the valley fit your life, and what to do when you arrive.', tool: 'move',
    faq: [['Does Nevada have a state income tax?', 'No, Nevada does not tax personal income. If you keep working in California, California can still tax the wages you earn there.'],
      ['How long do I have to get a Nevada driver license?', 'New residents have 30 days to get a Nevada license and register their vehicles.'],
      ['What is the sales tax in Las Vegas?', '8.375% across Clark County.'],
      ['How fast can property taxes go up?', 'Up to 3% a year on the home you live in once the lower cap is set, and up to 8% on other property. New owners should return the Assessor’s postcard to claim it.'],
      ['Can I buy a home before I move?', 'Yes. Many buyers tour by video first, then visit once to choose. Talk with your lender early if your job is changing, because income rules can affect the loan.']],
    sources: [['Nevada DMV: new residents', 'https://dmv.nv.gov/newresident.htm'], ['California FTB: 2026 tax rates', 'https://www.ftb.ca.gov/about-ftb/newsroom/tax-news/2026/10.html'], ['Nevada Department of Taxation', 'https://tax.nv.gov/tax-types/sales-tax-use-tax'], ['Clark County Assessor', ASSESSOR]],
    ask: 'Planning a move? Tell me your timing and budget.', about: 'Moving to Las Vegas', intent: 'buy' },
  '/homes': { nav: 'Homes by feature', h1: 'Find Las Vegas homes by what matters to you', title: 'Las Vegas Homes by Feature: RV Garage, Casita, Pool, No HOA, 55+',
    desc: 'Search Las Vegas homes for sale by feature: RV garage, casita, pool, single-story, 55+ communities, no HOA, or near Nellis AFB.',
    lede: 'Pick a feature to see homes for sale now, live from the MLS.', tool: 'index', faq: [], ask: 'Looking for something else? Tell me what you need.', about: 'Homes by feature', intent: 'buy' }
};
for (const [k, f] of Object.entries(FEATURES)) PAGES['/homes/' + k] = { ...f, lede: f.desc, tool: 'homes', feature: k, ask: 'Want to see one, or hear about new ones first?', about: f.nav + ' homes', intent: 'buy' };

export const landingPaths = () => Object.keys(PAGES);
export const landingList = () => Object.entries(PAGES).map(([path, p]) => ({ path, h1: p.h1, desc: p.desc, body: [...(p.body || []), ...p.faq.map(([q, a]) => q + ' ' + a)] }));

const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NAV = [['/homes', 'Homes by feature'], ['/moving-to-las-vegas', 'Moving here'], ['/property-tax-cap', 'Tax cap checker'], ['/rooms', 'Rooms']];

/** The page for this address, or null. */
export function sitePage(url, indexable) {
  const path = url.pathname.replace(/\/+$/, '').toLowerCase(), p = Object.hasOwn(PAGES, path) ? PAGES[path] : null;
  if (!p) return null;
  if (path !== url.pathname) return Response.redirect(new URL(path + url.search, url).toString(), 301);
  const origin = indexable ? 'https://cherishhomesrealty.com' : url.origin, canon = origin + path, qa = /^qa\.|^sos-realty-qa\.|^(localhost|127\.0\.0\.1)$/.test(url.hostname), title = p.title + ' | Janardhan Vangala';
  const crumbs = [['Home', '/'], ...(p.feature ? [['Homes by feature', '/homes']] : []), [p.nav, path]];
  const ld = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'WebPage', name: p.h1, url: canon, description: p.desc, about: { '@id': origin + '/#agent' } },
    { '@type': 'BreadcrumbList', itemListElement: crumbs.map(([name, h], i) => ({ '@type': 'ListItem', position: i + 1, name, item: origin + h })) },
    ...(p.faq.length ? [{ '@type': 'FAQPage', mainEntity: p.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }] : [])] };
  const others = Object.entries(FEATURES).filter(([k]) => k !== p.feature).map(([k, f]) => `<a class="rm-tag" href="/homes/${k}">${esc(f.nav)}</a>`).join('');
  const html = `<!DOCTYPE html>
<html lang="en"${qa ? ' class="env-qa"' : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#0a1830">
<title>${qa ? '[QA] ' : ''}${esc(title)}</title><meta name="description" content="${esc(p.desc)}"><meta name="robots" content="${indexable ? 'index, follow, max-image-preview:large' : 'noindex, nofollow'}"><link rel="canonical" href="${esc(canon)}">
<meta property="og:type" content="website"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(p.desc)}"><meta property="og:url" content="${esc(canon)}"><meta property="og:image" content="${origin}/assets/app/icon-512.png">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
<link rel="icon" href="/favicon.ico?v=1"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Playfair+Display:wght@500;600&display=swap" rel="stylesheet"><link href="/rooms.css?v=2" rel="stylesheet"></head>
<body><header class="rm-top"><a class="rm-brand" href="/"><img src="/assets/sos-logo-white.webp" alt="SOS Realty Group" width="52" height="44"><span>Janardhan Vangala<small>SOS Realty Group LLC</small></span></a><nav aria-label="Main menu">${NAV.map(([h, t]) => `<a href="${h}"${h === path || (h === '/homes' && p.feature) ? ' aria-current="page"' : ''}>${esc(t)}</a>`).join('')}</nav></header>
<main id="sp" data-tool="${p.tool}"${p.feature ? ` data-feature="${p.feature}"` : ''} data-about="${esc(p.about)}" data-intent="${p.intent}">
<nav class="sp-crumbs" aria-label="Breadcrumb">${crumbs.map(([t, h], i) => i === crumbs.length - 1 ? `<span aria-current="page">${esc(t)}</span>` : `<a href="${h}">${esc(t)}</a> › `).join('')}</nav>
<h1>${esc(p.h1)}</h1><p class="sp-lede">${esc(p.lede)}</p>
${p.tool === 'index' ? `<ul class="sp-list">${Object.entries(FEATURES).map(([k, f]) => `<li><a href="/homes/${k}"><strong>${esc(f.nav)}</strong><span>${esc(f.desc.replace(/ (Filter by|Live from).*$/, ''))}</span></a></li>`).join('')}</ul>` : '<div id="spTool"><noscript>Turn on JavaScript to use this tool.</noscript></div>'}
${p.body ? `<section class="sp-text"><h2>Before you choose</h2>${p.body.map(t => `<p>${esc(t)}</p>`).join('')}${(p.links || []).map(([h, t]) => `<p><a href="${h}">${esc(t)}</a></p>`).join('')}</section>` : ''}
${p.faq.length ? `<section class="sp-text"><h2>Common questions</h2>${p.faq.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join('')}</section>` : ''}
${p.feature ? `<section class="sp-text"><h2>More searches</h2><p>${others}</p></section>` : ''}
<section class="sp-ask"><h2>${esc(p.ask)}</h2><form id="spAsk" class="rm-form"></form></section>
${p.sources ? `<p class="rm-muted">Sources: ${p.sources.map(([t, h]) => `<a href="${esc(h)}" rel="noopener" target="_blank">${esc(t)}</a>`).join(' · ')}. Checked December 27, 2026.</p>` : ''}</main>
<footer class="rm-foot"><p>Janardhan Vangala, REALTOR®, SOS Realty Group LLC · Nevada license S.0199103 · 3450 E. Russell Rd, Suite 209, Las Vegas, NV 89120 · <a href="tel:+17022151838">(702) 215-1838</a></p>
<p>${p.tool === 'homes' ? 'Listing information comes from the Las Vegas REALTORS® MLS and is deemed reliable but not guaranteed. Homes may be listed by other brokerages. ' : 'Estimates and general information only, not tax or legal advice. '}Equal Housing Opportunity.</p>
<p><a href="/homes-for-sale">All homes for sale</a> · <a href="/contact">Contact</a> · <a href="/terms.html">Terms</a> · <a href="/privacy.html">Privacy</a></p></footer>${qa ? '<div class="rm-qa" role="note">QA test site · not the live website</div>' : ''}
<script src="/site-pages-ui.js?v=1" defer></script></body></html>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300', ...(indexable ? {} : { 'X-Robots-Tag': 'noindex, nofollow' }) } });
}

/** GET /api/homes/<feature>?city=&minPrice=&maxPrice=&minBeds=&sort=&skip= */
export async function featureHomes(env, url) {
  const id = url.pathname.slice('/api/homes/'.length), f = Object.hasOwn(FEATURES, id) ? FEATURES[id] : null;
  const send = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': data.live ? 'public, max-age=300' : 'no-store' } });
  if (!f) return send({ live: false, properties: [], error: 'Unknown search.' }, 404);
  // Only these reach the feed, cleaned, so a visitor cannot ask for anything else (sold homes, other classes, agents).
  const q = new URLSearchParams({ status: 'Active' }), city = (url.searchParams.get('city') || '').trim();
  if (/^[A-Za-z .'-]{2,40}$/.test(city)) q.set('city', city);
  for (const k of ['minPrice', 'maxPrice', 'minBeds', 'skip']) { const n = Math.floor(Number(url.searchParams.get(k))); if (n > 0 && n < 1e9) q.set(k, String(n)); }
  if (['price-asc', 'price-desc', 'newest'].includes(url.searchParams.get('sort'))) q.set('sort', url.searchParams.get('sort'));
  for (const [k, v] of Object.entries(f.params || {})) q.set(k, v);
  return send(await featureCatalog(env, id, f.clauses, q).catch(() => ({ live: false, properties: [] })));
}
