// SEO pages (seo.js), with a small stand-in for Cloudflare's HTMLRewriter. Run: node tests/seo.test.mjs
import assert from 'node:assert';
globalThis.HTMLRewriter = class { constructor() { this.h = []; } on(s, h) { this.h.push([s, h]); return this; }
  transform(res) { const self = this; const p = (async () => { let html = await res.text();
    for (const [s, h] of self.h) h.element({ setInnerContent: t => { html = html.replace(/<title>[^<]*<\/title>/, '<title>' + t + '</title>'); },
      setAttribute: (a, v) => { html = html.replace(/<meta content="[^"]*" name="description"\/>/, '<meta content="' + v + '" name="description"/>'); },
      append: x => { const tag = s === 'head' ? '</head>' : '</body>'; html = html.replace(tag, x + tag); } });
    return html; })();
    return new Response(new ReadableStream({ async start(c) { c.enqueue(new TextEncoder().encode(await p)); c.close(); } }), { headers: res.headers }); } };
const { landingPaths } = await import('../site-pages.js');
const { seoPage, robotsTxt, sitemapXml, llmsTxt, PAGES } = await import('../seo.js');
const env = { ASSETS: { fetch: async () => new Response('<html><head><meta content="old" name="description"/><title>Old</title></head><body></body></html>', { headers: { 'Content-Type': 'text/html' } }) } };
const get = async u => { const r = await seoPage(env, new Request(u), new URL(u)); return r && { r, t: r.status === 200 ? await r.text() : '' }; };
let x = await get('https://cherishhomesrealty.com/buydown-calculator');
assert.match(x.t, /<title>Temporary Buydown/); assert.match(x.t, /FAQPage/); assert.match(x.t, /#studio\/buydown-calculator/); assert.match(x.t, /rel="canonical" href="https:\/\/cherishhomesrealty.com\/buydown-calculator"/);
JSON.parse(x.t.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1]);
x = await get('https://cherishhomesrealty.com/'); assert.match(x.t, /RealEstateAgent/); assert.doesNotMatch(x.t, /#studio\//); assert.ok(!x.r.headers.get('X-Robots-Tag'));
x = await get('https://qa.cherishhomesrealty.com/'); assert.equal(x.r.headers.get('X-Robots-Tag'), 'noindex, nofollow'); assert.match(x.t, /noindex/);
x = await get('https://cherishhomesrealty.com/Buydown-Calculator/'); assert.equal(x.r.status, 301);
assert.equal(await seoPage(env, new Request('https://cherishhomesrealty.com/nope'), new URL('https://cherishhomesrealty.com/nope')), null);
assert.equal(robotsTxt(new URL('https://qa.cherishhomesrealty.com/robots.txt')), 'User-agent: *\nDisallow: /\n');
assert.match(robotsTxt(new URL('https://cherishhomesrealty.com/robots.txt')), /User-agent: ClaudeBot\nAllow: \//);
assert.equal((sitemapXml().match(/<url>/g) || []).length, Object.keys(PAGES).length + 2 + landingPaths().length);
assert.match(llmsTxt(true), /What is an assumable mortgage\?/);
for (const p of Object.keys(PAGES)) assert.ok(!p.slice(1).includes('/'), 'one-level address so relative asset paths work: ' + p);
console.log('seo: all checks passed');
