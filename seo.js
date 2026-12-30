/* SEO and AI search (Dec 27, 2026).
   The site is one page with "#studio/..." routes, which search engines and AI crawlers treat as a single page.
   This module gives each public page a real address (/buydown-calculator, /assumable-homes ...) that the Worker
   serves as index.html with that page's own title, description, canonical link, Open Graph tags, structured data
   (JSON-LD) and a readable text section written into the HTML, so crawlers that don't run JavaScript
   (GPTBot, ClaudeBot, PerplexityBot ...) can read it. A small script then opens the matching #studio route for people.
   Also: robots.txt, sitemap.xml and llms.txt. QA and workers.dev hosts are always "noindex".
   No MLS listing data and no assumable-loan data from the review tables is written here. */
import { landingPaths, landingList } from './site-pages.js';

export const SITE = {
  origin: 'https://cherishhomesrealty.com',
  name: 'Cherish Homes Realty',
  agent: 'Janardhan Vangala',
  brokerage: 'SOS Realty Group LLC',
  license: 'S.0199103',
  brokerLicense: 'B.143998',
  phone: '+1-702-215-1838',
  phoneText: '(702) 215-1838',
  street: '3450 E. Russell Rd, Suite 209',
  city: 'Las Vegas', region: 'NV', zip: '89120',
  areas: ['Las Vegas', 'Henderson', 'North Las Vegas', 'Boulder City', 'Summerlin', 'Spring Valley', 'Enterprise', 'Paradise', 'Mesquite', 'Pahrump'],
  image: '/assets/app/icon-512.png',
  updated: '2026-12-27'
};

const CALC_NOTE = 'Estimates only, not a loan offer or a commitment to lend. Rates, taxes, insurance and fees vary; talk with a licensed loan officer for numbers that fit you.';

/* path -> page. route = the #studio route the app opens. faq = [question, answer]. */
export const PAGES = {
  '/homes-for-sale': { route: 'search', title: 'Las Vegas Homes for Sale | Search the Las Vegas MLS', h1: 'Las Vegas homes for sale',
    desc: 'Search every home for sale in the Las Vegas REALTORS® MLS: Las Vegas, Henderson, North Las Vegas, Boulder City and the rest of Southern Nevada, with photos, maps and price history.',
    body: ['Search homes for sale across the Las Vegas REALTORS® MLS, updated from the MLS feed throughout the day. Filter by city, price, bedrooms, bathrooms, home type and more, save homes and get alerts for new listings.',
      'Every listing shows the listing brokerage. Ask Janardhan Vangala about any home, including homes listed by other brokerages.'],
    faq: [['How current are the listings?', 'Listings come from the Las Vegas REALTORS® MLS feed and refresh throughout the day. Status can change quickly, so confirm a home is still available before you plan a showing.'],
      ['Can I see a home listed by another brokerage?', 'Yes. A buyer\u2019s agent can show any home listed in the MLS. Call or message Janardhan to set up a showing.']] },
  '/map-search': { route: 'map', title: 'Map Search: Las Vegas Homes for Sale', h1: 'Search Las Vegas homes on a map',
    desc: 'Find Las Vegas Valley homes for sale on a map. Zoom to a neighborhood and see only the homes in that area.',
    body: ['Move or zoom the map to a neighborhood and the list shows only the homes in that area. Tap a pin for the price, photos and details.'] },
  '/featured-listings': { route: 'featured', title: 'Featured Listings by Janardhan Vangala', h1: 'Featured listings',
    desc: 'Homes for sale listed by Janardhan Vangala, SOS Realty Group LLC, Las Vegas.',
    body: ['Homes currently listed for sale by Janardhan Vangala with SOS Realty Group LLC.'] },
  '/new-listings': { route: 'new-listings', title: 'New Las Vegas Listings: Just Listed Homes', h1: 'Just listed',
    desc: 'Homes newly listed for sale in the Las Vegas Valley in the last few days.',
    body: ['Homes that came on the market in the last few days. Good homes in popular price ranges often go under contract quickly, so set a listing alert to hear about new matches first.'] },
  '/price-reductions': { route: 'price-changes', title: 'Las Vegas Price Reductions: Homes with Recent Price Drops', h1: 'Price reductions',
    desc: 'Las Vegas Valley homes for sale with a recent price reduction, with the amount and date of each change.',
    body: ['Homes whose sellers recently lowered the asking price. A price drop can mean a seller is ready to negotiate.'] },
  '/open-houses': { route: 'open-houses', title: 'Las Vegas Open Houses This Week', h1: 'Open houses',
    desc: 'Upcoming open houses in Las Vegas, Henderson, North Las Vegas and Boulder City.',
    body: ['Upcoming open houses across the Las Vegas Valley. Times can change, so check the listing before you go.'] },
  '/assumable-homes': { route: 'assumable-loans', title: 'Assumable Mortgage Homes for Sale in Las Vegas', h1: 'Las Vegas homes with assumable loans',
    desc: 'Las Vegas homes for sale where the buyer may be able to take over the seller\u2019s lower-rate FHA or VA loan. Rates, balances and cash needed, with help from a local Realtor.',
    body: ['Some Las Vegas homes for sale come with a loan the buyer can take over. When the seller\u2019s FHA or VA loan has a rate well below today\u2019s rates, assuming it can lower the monthly payment by hundreds of dollars.',
      'Janardhan Vangala tracks assumable homes listed in the Las Vegas REALTORS® MLS and checks the loan details with the listing agent. The full list, with rates, balances and the cash needed, is available after a short sign-up.'],
    faq: 'assumable' },
  '/assumable-loans': { route: 'assumable', title: 'How Assumable Loans Work: FHA and VA Loan Assumptions', h1: 'How assumable loans work',
    desc: 'What an assumable mortgage is, which loans can be assumed, how to pay the seller\u2019s equity, how long an assumption takes, and VA entitlement explained.',
    body: ['An assumable mortgage lets a buyer take over the seller\u2019s existing home loan, with its interest rate, remaining balance and remaining term, instead of getting a new loan. The buyer still applies with the seller\u2019s loan servicer and must qualify.',
      'The difference between the price and the loan balance (the seller\u2019s equity) is paid by the buyer, in cash or with a second loan where one is available.'],
    faq: 'assumable' },
  '/multi-family-homes': { route: 'multi-dwellings', title: 'Multi-Family Homes for Sale in Las Vegas: Duplexes, Triplexes, Fourplexes', h1: 'Multi-family homes for sale',
    desc: 'Duplexes, triplexes and fourplexes for sale in the Las Vegas Valley, with unit counts and income where the MLS lists them.',
    body: ['Duplexes, triplexes and fourplexes for sale in the Las Vegas Valley. Buyers who live in one unit may be able to use FHA or VA financing for up to four units.'] },
  '/turnkey-rentals': { route: 'rentals', title: 'Turnkey Rental Homes for Sale in Las Vegas (Tenant in Place)', h1: 'Turnkey rentals with a tenant in place',
    desc: 'Las Vegas investment homes for sale with a tenant already in place: rent, lease end, gross yield, cap rate and rent-to-price.',
    body: ['Homes for sale with a tenant already in place, so rent starts from the day you close. Each home shows the rent, lease end and yield figures. The full list is available to signed-in investors.'] },
  '/new-construction': { route: 'new-construction', title: 'New Construction Homes in Las Vegas: Builders, Incentives and Rates', h1: 'New construction homes in Las Vegas',
    desc: 'New construction homes and communities in the Las Vegas Valley, builder incentives and rate offers, and quick move-in homes.',
    body: ['New homes from the major Las Vegas builders, with current builder incentives and rate offers. Bring your own agent on your first visit to a builder\u2019s sales office: representation costs the buyer nothing and the builder usually requires the agent to be there on the first visit.'] },
  '/new-home-search': { route: 'new-home-search', title: 'Search New Homes and Quick Move-In Homes in Las Vegas', h1: 'Search all new homes',
    desc: 'Search new construction and quick move-in homes from Las Vegas builders in one place.',
    body: ['Search new construction homes, including quick move-in homes that are finished or nearly finished, from builders across the Las Vegas Valley.'] },
  '/home-valuation': { route: 'valuation', title: 'What Is My Las Vegas Home Worth? Free Home Valuation', h1: 'What\u2019s my home worth?',
    desc: 'Request a free home valuation from Janardhan Vangala, based on recent sales near you in the Las Vegas Valley.',
    body: ['Get a free, no-obligation estimate of your home\u2019s value, prepared by a local Realtor from recent comparable sales, not just an automated estimate.'] },
  '/sold-homes': { route: 'sold', title: 'Homes Sold by Janardhan Vangala', h1: 'Past sales',
    desc: 'Homes Janardhan Vangala has helped buyers and sellers close in the Las Vegas Valley.',
    body: ['A record of homes Janardhan Vangala has helped clients buy and sell.'] },
  '/seller-guide': { route: 'seller-guide', title: 'Selling a Home in Las Vegas: Seller Guide', h1: 'Seller resources',
    desc: 'How to prepare, price and sell a home in Las Vegas: steps, timelines, costs and tips.',
    body: ['Steps for selling a Las Vegas home: preparing and pricing it, marketing, reviewing offers, inspections and closing.'] },
  '/contact': { route: 'contact', title: 'Contact Janardhan Vangala, Las Vegas Realtor', h1: 'Talk with Janardhan',
    desc: 'Call or message Janardhan Vangala, SOS Realty Group LLC, about buying, selling, assumable loans or new construction in Las Vegas.',
    body: ['Call (702) 215-1838 or send a message. Janardhan Vangala, SOS Realty Group LLC, 3450 E. Russell Rd, Suite 209, Las Vegas, NV 89120.'] },
  // Calculators
  '/mortgage-calculator': { route: 'calculator', calc: true, title: 'Mortgage Payment Calculator (Las Vegas, NV)', h1: 'Mortgage payment calculator',
    desc: 'Estimate your monthly mortgage payment: principal, interest, property taxes, homeowners insurance, HOA and mortgage insurance.',
    body: ['Enter the price, down payment, rate and term to see the monthly payment with principal and interest, property taxes, insurance, HOA dues and mortgage insurance.'],
    faq: [['What is included in a mortgage payment?', 'Usually principal and interest, plus property taxes and homeowners insurance (often paid through an escrow account), and mortgage insurance on many loans with less than 20% down. HOA dues are paid separately but count toward what you can afford.']] },
  '/affordability-calculator': { route: 'affordability-calculator', calc: true, title: 'How Much House Can I Afford? Affordability Calculator', h1: 'How much house can I afford?',
    desc: 'Estimate the home price you can afford from your income, monthly debts, down payment and rate, using common 28% / 36% debt-to-income guidelines.',
    body: ['Enter your income, monthly debts, down payment and rate. The estimate uses the common 28% housing and 36% total debt-to-income guidelines; many loan programs allow higher ratios.'],
    faq: [['What is the 28/36 rule?', 'A guideline that housing costs stay under about 28% of gross monthly income and all monthly debts, including housing, under about 36%. FHA, VA and many conventional loans can allow more.']] },
  '/buydown-calculator': { route: 'buydown-calculator', calc: true, title: 'Temporary Buydown Calculator: 3-2-1, 2-1 and 1-0 Buydowns', h1: 'Temporary buydown calculator',
    desc: 'See the payment in each year of a 3-2-1, 2-1, 1-1 or 1-0 temporary rate buydown and what the buydown costs.',
    body: ['A temporary buydown lowers the rate for the first one to three years. A 2-1 buydown, for example, is 2% below the note rate in year 1 and 1% below in year 2. The cost is the total payment difference, often paid by the seller or builder.'],
    faq: [['Who pays for a temporary buydown?', 'Usually the seller or the builder, as a concession, though a buyer can pay for it too. The money is held in an account that makes up the payment difference each month.'],
      ['Do I qualify at the lower rate?', 'Usually not. Most loans qualify you at the full note rate.']] },
  '/buydown-vs-regular-calculator': { route: 'buydown-vs-regular', calc: true, title: 'Regular Rate vs. Temporary Buydown Calculator', h1: 'Regular rate vs. temporary buydown',
    desc: 'Compare a regular-rate mortgage with a higher note rate plus a 1-0, 2-1, 3-2-1, 1-1 or custom temporary buydown: payments by year, break-even and total cost.',
    body: ['A lender may offer a lower regular rate, or a slightly higher note rate with a temporary buydown paid by the seller or builder. For example, 6.875% regular, or 7.125% with a 1-0 buydown at 6.125% in year 1. This calculator shows the payment each year, how long the buydown loan stays ahead, and which costs less over the years you expect to keep the loan.'],
    faq: [['Is a temporary buydown better than a lower regular rate?', 'It depends on how long you keep the loan. The buydown saves money in the first years, but the higher note rate costs more every month after it ends. If you expect to sell or refinance before the break-even point, the buydown usually wins.'],
      ['What rate do I qualify at with a temporary buydown?', 'Usually the full note rate, not the bought-down year 1 rate.']] },
  '/fixed-vs-arm-calculator': { route: 'fixed-vs-arm', calc: true, title: 'Fixed vs. ARM Calculator: 5/6, 7/6, 10/6 and 5/1 ARMs', h1: 'Fixed rate vs. adjustable rate (ARM)',
    desc: 'Compare a fixed-rate mortgage with an adjustable-rate mortgage: payments by year, caps, floor, worst case, break-even and total cost over the years you keep the loan.',
    body: ['An adjustable-rate mortgage (ARM) keeps its start rate for a fixed period, often 5, 7 or 10 years, then adjusts toward the index plus the margin, limited by its caps. This calculator compares it with a fixed-rate loan under three scenarios: rates stay the same, rise as fast as the caps allow, or fall to the floor.'],
    faq: [['What do ARM caps like 2/1/5 mean?', 'The rate can change by at most 2% at the first adjustment, 1% at each later adjustment, and 5% above the start rate over the life of the loan.'],
      ['When does an ARM make sense?', 'Often when you expect to sell or refinance before the fixed period ends, and the start rate is meaningfully below the fixed rate. The worst case shows how high the payment could go if you keep the loan longer.']] },
  '/amortization-calculator': { route: 'amortization', calc: true, title: 'Amortization Calculator with Extra Payments', h1: 'Amortization calculator',
    desc: 'See a year-by-year amortization schedule and how much interest and time an extra monthly payment saves.',
    body: ['See how each payment splits between principal and interest, year by year, and how much interest and time an extra monthly principal payment saves.'] },
  '/amortization-buydown-calculator': { route: 'amortization-buydown', calc: true, title: 'Amortization Schedule with a Temporary Buydown', h1: 'Amortization with a temporary buydown',
    desc: 'Amortization schedule for a loan with a 3-2-1, 2-1 or 1-0 temporary buydown, showing the subsidy each year.',
    body: ['An amortization schedule for a loan with a temporary buydown: the payment you make, the subsidy from the buydown account and the balance, year by year.'] },
  '/prepaid-interest-calculator': { route: 'prepaid-interest', calc: true, title: 'Prepaid Interest Calculator: Per-Diem Interest at Closing', h1: 'Pre-paid interest calculator',
    desc: 'Work out the per-diem (prepaid) interest due at closing and the date of your first mortgage payment.',
    body: ['Prepaid interest covers the days from closing to the end of that month. Closing later in the month means less prepaid interest, but the first payment date is the same.'],
    faq: [['When is my first mortgage payment?', 'Usually the first day of the second month after closing. Close on January 15 and the first payment is usually due March 1.']] },
  '/cash-to-close-calculator': { route: 'cash-to-close', calc: true, title: 'Cash to Close Calculator for Home Buyers', h1: 'Cash to close calculator',
    desc: 'Estimate the cash you need at closing: down payment, closing costs, prepaids and escrow, minus credits and earnest money.',
    body: ['Add the down payment, closing costs, prepaid interest and escrow deposits, then subtract seller or lender credits and your earnest money deposit.'] },
  '/fha-va-calculator': { route: 'fha-va-calculator', calc: true, title: 'FHA and VA Loan Calculator: MIP and VA Funding Fee', h1: 'FHA and VA loan calculator',
    desc: 'Estimate FHA upfront and annual mortgage insurance, or the VA funding fee, and the monthly payment.',
    body: ['FHA loans have a 1.75% upfront mortgage insurance premium and an annual premium paid monthly. VA loans have a one-time funding fee that depends on the down payment and prior use; veterans with a service-connected disability rating are exempt.'] },
  '/refinance-calculator': { route: 'refinance-calculator', calc: true, title: 'Refinance Break-Even Calculator', h1: 'Refinance break-even calculator',
    desc: 'See how much a refinance saves each month and how many months it takes to earn back the closing costs.',
    body: ['Compare your current payment with a new loan. Divide the closing costs by the monthly savings to see how many months it takes to break even.'] },
  '/assumable-calculator': { route: 'assumable-calculator', calc: true, title: 'Assumable Loan vs. New Mortgage Calculator', h1: 'Assumable loan vs. new loan calculator',
    desc: 'Compare taking over a seller\u2019s low-rate assumable loan with getting a new mortgage: payment, cash needed and interest saved.',
    body: ['Enter the price, the assumable balance and rate, and today\u2019s rate for a new loan. See the monthly savings, the cash needed for the equity gap, and the interest saved.'], faq: 'assumable' },
  '/rent-vs-buy-calculator': { route: 'rent-vs-buy', calc: true, title: 'Rent vs. Buy Calculator (Las Vegas)', h1: 'Rent vs. buy calculator',
    desc: 'Compare the cost of renting with buying a home over time, including appreciation, equity and the return on your down payment.',
    body: ['Compare renting with buying over the years you plan to stay, counting rent increases, home appreciation, the equity you build and what your down payment could earn elsewhere.'] },
  '/dscr-calculator': { route: 'dscr-calculator', calc: true, title: 'DSCR and Cash Flow Calculator for Rental Property', h1: 'Investor DSCR and cash flow calculator',
    desc: 'Work out the debt service coverage ratio (DSCR), monthly cash flow and cap rate for a rental property.',
    body: ['DSCR is the rent divided by the monthly payment including taxes, insurance and HOA. Many DSCR lenders look for 1.0 to 1.25 or more. The calculator also shows cash flow, cap rate and cash-on-cash return.'],
    faq: [['What is a good DSCR?', 'Many DSCR lenders want at least 1.0, meaning the rent covers the full payment, and offer better terms at 1.2 to 1.25 or higher.']] }
};

const FAQ = {
  assumable: [
    ['What is an assumable mortgage?', 'A home loan that a buyer can take over from the seller, keeping the seller\u2019s interest rate, remaining balance and remaining term, instead of getting a new loan.'],
    ['Which loans are assumable?', 'FHA, VA and USDA loans are generally assumable with the loan servicer\u2019s approval. Most conventional loans are not, because they have a due-on-sale clause.'],
    ['Do I have to qualify to assume a loan?', 'Yes. The buyer applies with the seller\u2019s loan servicer, which checks credit, income and debts much like a new loan.'],
    ['How do I pay the seller\u2019s equity?', 'The difference between the price and the loan balance is paid at closing, in cash or with a second loan where a lender offers one.'],
    ['Do I need to be a veteran to assume a VA loan?', 'No. Anyone who qualifies can assume a VA loan. If the buyer is not a veteran who substitutes their own entitlement, the seller\u2019s VA entitlement stays with the loan until it is paid off, which some sellers will not accept.'],
    ['How long does a loan assumption take?', 'Often 45 to 90 days or more, depending on the servicer, so the contract should allow enough time.'],
    ['What does an assumption cost?', 'Usually less than a new loan. VA assumptions have a 0.5% funding fee, and servicers charge a processing fee. There is no new appraisal requirement in many cases.']
  ]
};

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const faqOf = p => (!p ? null : typeof p.faq === 'string' ? FAQ[p.faq] : p.faq) || [];
export const isIndexable = host => !/(^|\.)qa\.|sos-realty-qa\.|workers\.dev$|^localhost$|^127\./i.test(host);
export const seoPaths = () => Object.keys(PAGES);

function orgLd(origin) {
  const addr = { '@type': 'PostalAddress', streetAddress: SITE.street, addressLocality: SITE.city, addressRegion: SITE.region, postalCode: SITE.zip, addressCountry: 'US' };
  return [
    { '@type': 'RealEstateAgent', '@id': origin + '/#agent', name: SITE.agent + ', ' + SITE.brokerage, url: origin + '/', telephone: SITE.phone, image: origin + SITE.image,
      address: addr, areaServed: SITE.areas.map(a => ({ '@type': 'City', name: a + ', NV' })),
      parentOrganization: { '@type': 'RealEstateAgent', name: SITE.brokerage, address: addr, identifier: 'Nevada brokerage license ' + SITE.brokerLicense },
      employee: { '@id': origin + '/#person' },
      knowsAbout: ['Assumable mortgages', 'FHA and VA loan assumptions', 'New construction homes', 'Las Vegas real estate', 'Investment properties', 'Temporary buydowns'] },
    { '@type': 'Person', '@id': origin + '/#person', name: SITE.agent, jobTitle: 'REALTOR\u00ae', telephone: SITE.phone, worksFor: { '@id': origin + '/#agent' },
      identifier: 'Nevada real estate license ' + SITE.license, url: origin + '/' },
    { '@type': 'WebSite', '@id': origin + '/#website', name: SITE.name, url: origin + '/', publisher: { '@id': origin + '/#agent' }, inLanguage: 'en-US' }
  ];
}

function pageLd(origin, path, p) {
  const url = origin + path, out = [
    { '@type': p.calc ? 'WebApplication' : 'WebPage', name: p.h1, url, description: p.desc, isPartOf: { '@id': origin + '/#website' }, about: { '@id': origin + '/#agent' }, dateModified: SITE.updated,
      ...(p.calc ? { applicationCategory: 'FinanceApplication', operatingSystem: 'Any', offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' } } : {}) },
    { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: origin + '/' },
      ...(p.calc && path !== '/mortgage-calculator' ? [{ '@type': 'ListItem', position: 2, name: 'Mortgage calculators', item: origin + '/mortgage-calculator' }] : []),
      { '@type': 'ListItem', position: p.calc && path !== '/mortgage-calculator' ? 3 : 2, name: p.h1, item: url }] }];
  const faq = faqOf(p);
  if (faq.length) out.push({ '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
  return out;
}

const HOME = { title: 'Janardhan Vangala | Las Vegas Realtor | Homes for Sale, Assumable Loans, New Construction',
  desc: 'Janardhan Vangala, REALTOR\u00ae with SOS Realty Group LLC. Search every home for sale in the Las Vegas REALTORS\u00ae MLS, find homes with low-rate assumable loans, new construction and investment properties across the Las Vegas Valley.' };

const linkGroups = () => {
  const g = { 'Homes for sale': [], 'Assumable loans': [], 'Investors': [], 'New construction': [], 'Sellers': [], 'Mortgage calculators': [] };
  for (const [path, p] of Object.entries(PAGES)) {
    const k = p.calc ? 'Mortgage calculators' : /assumable/.test(path) ? 'Assumable loans' : /multi|turnkey/.test(path) ? 'Investors' : /new-con|new-home/.test(path) ? 'New construction'
      : /valuation|sold|seller/.test(path) ? 'Sellers' : 'Homes for sale';
    g[k].push([path, p.h1]);
  }
  return g;
};

function seoSection(path, p) {
  const faq = faqOf(p), groups = linkGroups();
  const nav = Object.entries(groups).map(([t, l]) => `<div><h3>${esc(t)}</h3><ul>${l.map(([h, n]) => `<li><a href="${h}">${esc(n)}</a></li>`).join('')}</ul></div>`).join('');
  return `<section class="seo-page" id="seo-page" aria-label="${esc(p ? p.h1 : 'Explore')}">`
    + (p ? `<nav class="seo-crumbs" aria-label="Breadcrumb"><a href="/">Home</a> \u203a ${esc(p.h1)}</nav><h1>${esc(p.h1)}</h1>${p.body.map(t => `<p>${esc(t)}</p>`).join('')}`
      + (faq.length ? `<h2>Common questions</h2><dl class="seo-faq">${faq.map(([q, a]) => `<dt>${esc(q)}</dt><dd>${esc(a)}</dd>`).join('')}</dl>` : '')
      + (p.calc ? `<p class="seo-note">${esc(CALC_NOTE)}</p>` : '') : '')
    + `<div class="seo-links">${nav}</div><p class="seo-nap">${esc(SITE.agent)} \u00b7 ${esc(SITE.brokerage)} \u00b7 ${esc(SITE.street)}, ${esc(SITE.city)}, ${SITE.region} ${SITE.zip} \u00b7 <a href="tel:${SITE.phone.replace(/-/g, '')}">${esc(SITE.phoneText)}</a> \u00b7 Nevada license ${SITE.license} \u00b7 Brokerage license ${SITE.brokerLicense}</p></section>`;
}

/* Serve index.html for "/" or an SEO path, with that page's tags and text. Returns null if not an SEO page. */
export async function seoPage(env, request, url) {
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const p = path === '/' || path === '/index.html' ? null : PAGES[path] || PAGES[path.toLowerCase()];
  if (path !== '/' && path !== '/index.html' && !p) return null;
  if (p && path !== url.pathname) return Response.redirect(new URL(path.toLowerCase() + url.search + url.hash, url).toString(), 301);
  const res = await env.ASSETS.fetch(new Request(new URL('/', url), request));
  if (!res.ok || !/text\/html/.test(res.headers.get('Content-Type') || '')) return res;
  const indexable = isIndexable(url.hostname), origin = indexable ? SITE.origin : url.origin, canon = origin + (p ? path : '/');
  const title = p ? p.title + ' | ' + SITE.agent : HOME.title, desc = p ? p.desc : HOME.desc;
  const ld = { '@context': 'https://schema.org', '@graph': [...orgLd(origin), ...(p ? pageLd(origin, path, p) : [])] };
  const head = [
    `<link rel="canonical" href="${esc(canon)}">`,
    `<meta name="robots" content="${indexable ? 'index, follow, max-image-preview:large, max-snippet:-1' : 'noindex, nofollow'}">`,
    `<meta property="og:type" content="website"><meta property="og:site_name" content="${esc(SITE.name)}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(canon)}"><meta property="og:image" content="${esc(origin + SITE.image)}"><meta property="og:locale" content="en_US">`,
    `<meta name="twitter:card" content="summary"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(desc)}">`,
    `<meta name="geo.region" content="US-NV"><meta name="geo.placename" content="Las Vegas">`,
    `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`,
    // Open the matching page of the app for people (the address stays clean). Runs before the app reads the route.
    p ? `<script>if(!location.hash)history.replaceState(null,'',location.pathname+location.search+'#studio/${p.route}');</script>` : ''
  ].join('');
  let sectionDone = false;
  const out = new HTMLRewriter()
    .on('title', { element(e) { e.setInnerContent(title); } })
    .on('meta[name="description"]', { element(e) { e.setAttribute('content', desc); } })
    .on('head', { element(e) { e.append(head, { html: true }); } })
    .on('body', { element(e) { if (!sectionDone) { sectionDone = true; e.append(seoSection(path, p), { html: true }); } } })
    .transform(res);
  const h = new Headers(out.headers);
  h.set('Cache-Control', 'public, max-age=300');
  if (!indexable) h.set('X-Robots-Tag', 'noindex, nofollow');
  return new Response(out.body, { status: 200, headers: h });
}

const AI_BOTS = ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'Claude-User', 'PerplexityBot', 'Perplexity-User', 'Google-Extended', 'Applebot-Extended', 'Bingbot', 'CCBot', 'Meta-ExternalAgent'];
const PRIVATE = ['/api/', '/nl/', '/docs/', '/*?app=admin'];

export function robotsTxt(url) {
  if (!isIndexable(url.hostname)) return 'User-agent: *\nDisallow: /\n';
  const rules = PRIVATE.map(d => 'Disallow: ' + d).join('\n');
  return `# ${SITE.name}: search engines and AI assistants are welcome on the public pages.\nUser-agent: *\nAllow: /\n${rules}\n\n`
    + AI_BOTS.map(b => `User-agent: ${b}\nAllow: /\n${rules}`).join('\n\n')
    + `\n\nSitemap: ${SITE.origin}/sitemap.xml\n`;
}

export function sitemapXml() {
  const u = (loc, pri) => `<url><loc>${esc(SITE.origin + loc)}</loc><lastmod>${SITE.updated}</lastmod><priority>${pri}</priority></url>`;
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
    + u('/', '1.0') + u('/rooms', '0.8') + landingPaths().map(p => u(p, '0.8')).join('') + Object.entries(PAGES).map(([path, p]) => u(path, p.calc ? '0.6' : /assumable|homes-for-sale|new-construction/.test(path) ? '0.9' : '0.7')).join('')
    + '</urlset>\n';
}

/* llms.txt (llmstxt.org): a plain summary for AI assistants. ?full=1 (llms-full.txt) adds every page's text and FAQ. */
export function llmsTxt(full) {
  const o = SITE.origin, groups = linkGroups();
  let t = `# ${SITE.name}: ${SITE.agent}, Las Vegas REALTOR\u00ae\n\n> ${SITE.agent} is a Nevada real estate agent (license ${SITE.license}) with ${SITE.brokerage} (brokerage license ${SITE.brokerLicense}), ${SITE.street}, ${SITE.city}, ${SITE.region} ${SITE.zip}. Phone ${SITE.phoneText}. The website lists every home for sale in the Las Vegas REALTORS\u00ae MLS and specializes in homes with assumable FHA and VA loans, new construction and investment properties in the Las Vegas Valley.\n\n`
    + `Areas served: ${SITE.areas.join(', ')}, Nevada.\n\nListing information comes from the Las Vegas REALTORS\u00ae MLS and is deemed reliable but not guaranteed. Calculator results are estimates, not loan offers. Equal Housing Opportunity.\n\n`;
  for (const [g, l] of Object.entries(groups)) t += `## ${g}\n\n` + l.map(([h, n]) => `- [${n}](${o}${h}): ${PAGES[h].desc}`).join('\n') + '\n\n';
  t += '## Local guides and tools\n\n' + landingList().map(p => `- [${p.h1}](${o}${p.path}): ${p.desc}`).join('\n') + `\n- [Rooms for rent and roommates](${o}/rooms): Free room rentals and roommate search in the Las Vegas Valley.\n\n`;
  t += `## Contact\n\n- [Contact ${SITE.agent}](${o}/contact): call ${SITE.phoneText}\n- [Full text for AI assistants](${o}/llms-full.txt)\n`;
  if (full) {
    t += '\n---\n';
    for (const p of landingList()) t += `\n## ${p.h1}\n\nURL: ${o}${p.path}\n\n${[p.desc, ...p.body].join('\n\n')}\n`;
    for (const [h, p] of Object.entries(PAGES)) {
      t += `\n## ${p.h1}\n\nURL: ${o}${h}\n\n${p.body.join('\n\n')}\n`;
      const faq = faqOf(p); if (faq.length) t += '\n' + faq.map(([q, a]) => `### ${q}\n\n${a}`).join('\n\n') + '\n';
    }
  }
  return t;
}

export async function seoRoute(env, request, url) {
  const txt = (body, type) => new Response(body, { headers: { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'public, max-age=3600', ...(isIndexable(url.hostname) ? {} : { 'X-Robots-Tag': 'noindex, nofollow' }) } });
  if (url.pathname === '/robots.txt') return txt(robotsTxt(url), 'text/plain');
  if (url.pathname === '/sitemap.xml') return txt(sitemapXml(), 'application/xml');
  if (url.pathname === '/llms.txt') return txt(llmsTxt(false), 'text/plain');
  if (url.pathname === '/llms-full.txt') return txt(llmsTxt(true), 'text/plain');
  return seoPage(env, request, url);
}
