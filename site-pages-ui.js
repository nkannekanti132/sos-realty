/* Tools on the pages in site-pages.js: tax cap checker, moving hub, homes by feature, and the contact form. */
(function (g) {
  'use strict';
  /* ---------- The maths (also used by tests/site-pages.test.mjs) ---------- */
  /* California 2026 tax rates, from the FTB's October 2026 Tax News. Update each fall. */
  const CA = {
    year: 2026, std: { single: 5900, joint: 11800, head: 11800 }, credit: { single: 158, joint: 316, head: 158 }, child: 491, rates: [1, 2, 4, 6, 8, 9.3, 10.3, 11.3, 12.3],
    from: { single: [0, 11456, 27157, 42861, 59498, 75197, 384109, 460927, 768213], joint: [0, 22912, 54314, 85722, 118996, 150394, 768218, 921854, 1536426], head: [0, 22927, 54316, 70018, 86654, 102356, 522385, 626864, 1044771] }
  };
  function caTax(income, status, kids) {
    const t = Math.max(0, income - CA.std[status]), f = CA.from[status];
    let tax = 0;
    f.forEach((lo, i) => { const hi = f[i + 1] || Infinity; if (t > lo) tax += (Math.min(t, hi) - lo) * CA.rates[i] / 100; });
    if (t > 1e6) tax += (t - 1e6) * 0.01;
    return Math.max(0, Math.round(tax - CA.credit[status] - CA.child * (kids || 0)));
  }
  /* The fiscal year runs July 1 to June 30. A cap can be corrected until it ends. */
  function fiscal(d) { const y = d.getFullYear() + (d.getMonth() >= 6 ? 0 : -1); return { label: y + '–' + String(y + 1).slice(2), deadline: 'June 30, ' + (y + 1) }; }
  /* a: { use: live|rent|other, isNew, shown: low|high|unknown, changed, last, now }. Returns { kind, title, lines, extra, rise }. */
  function capCheck(a, d) {
    const fy = fiscal(d), rise = a.last > 0 && a.now > 0 ? (a.now / a.last - 1) * 100 : null, over = rise != null && rise > 3.05;
    const extra = a.use === 'live' && over && !a.isNew ? Math.round(a.now - a.last * 1.03) : 0, out = (kind, title, lines) => ({ kind, title, lines, extra, rise, fy });
    if (a.use === 'rent') return out('info', 'A rental usually gets the higher cap, up to 8%', ['Some rentals qualify for 3% if the rent on every unit is at or below the county’s yearly limit.', 'The Assessor mails owners a rental affidavit in April or May. Fill it in and return it if your rents qualify.']);
    if (a.use === 'other') return out('info', 'The higher cap, up to 8%, looks right', ['The 3% cap is for the one Nevada home you live in.', 'If you move into this home later, tell the Assessor so the cap can change.']);
    if (a.isNew) return out('info', 'No cap applies in a new home’s first fiscal year', ['The cap starts the next fiscal year. Return the Assessor’s postcard now, so it starts at 3%.', 'Your first bills may cover only the land. Expect a higher bill once the finished house is added.']);
    if (a.shown === 'high') return out('act', 'You may be paying more than you should', ['This is your primary residence, so ask the Assessor to change it to the 3% cap.', `You have until ${fy.deadline} to correct the ${fy.label} fiscal year.`]);
    if (a.shown === 'low') return out(over ? 'check' : 'ok', over ? 'Your cap is right, but the bill rose more than 3%' : 'You have the right cap', [over ? 'New construction, such as a pool or addition, and special assessments are not capped. Ask the Treasurer or Assessor what changed.' : 'Nothing to do now.', 'If you change the title or move the home into a trust, watch for a new postcard and return it.']);
    if (over) return out('act', 'Your bill rose more than 3%, so check your cap', ['Ask the Assessor which cap your home has. If it is not 3%, ask to correct it.', `You have until ${fy.deadline} to correct the ${fy.label} fiscal year.`]);
    return out('check', a.changed ? 'Check your cap: a recent purchase or title change can reset it' : 'Confirm your cap with the Assessor', ['Call with your address or parcel number and ask, “Is my home set to the 3% primary residence cap?”', a.changed ? 'If you got a postcard from the Assessor, sign it and return it.' : 'It takes one call, and the answer stays the same until the title changes.']);
  }
  /* Places are described by location and features only. */
  const AREAS = [
    ['Summerlin', 'West side, next to Red Rock Canyon. A large planned community with many trails, parks and golf courses.', ['west', 'strip', 'home'], ['trails', 'golf', 'planned', 'new']],
    ['Centennial Hills & Skye Canyon', 'Northwest edge of the valley, near US-95 and the mountains.', ['west', 'nellis', 'home'], ['new', 'space', 'planned']],
    ['Southwest & Mountains Edge', 'South of the 215, west of I-15. Many homes built since 2000.', ['strip', 'west', 'home'], ['new', 'planned']],
    ['Spring Valley', 'Central west, close to the Strip, Chinatown dining and the 215.', ['strip', 'west', 'downtown'], ['city', 'established']],
    ['Downtown & Arts District', 'The older city center, with restaurants, galleries and historic homes.', ['downtown', 'strip'], ['city', 'established']],
    ['Silverado Ranch', 'South valley, near the airport, I-15 and the 215.', ['strip', 'henderson'], ['established']],
    ['Green Valley', 'Established part of Henderson, with parks and shopping districts.', ['henderson', 'strip'], ['established', 'trails', 'planned']],
    ['Anthem & Inspirada', 'Henderson foothills, with newer homes, parks and valley views.', ['henderson', 'home'], ['new', 'planned', 'trails', 'golf']],
    ['Cadence', 'East Henderson, a newer planned community near Lake Mead.', ['henderson', 'home'], ['new', 'planned', 'lake', 'trails']],
    ['Lake Las Vegas', 'A resort community around a lake, at the east end of Henderson.', ['henderson', 'home'], ['lake', 'golf', 'planned']],
    ['Aliante & North Las Vegas', 'North valley, near the 215, with parks and new construction.', ['nellis', 'downtown'], ['new', 'planned', 'golf']],
    ['Boulder City', 'A small, historic town near Hoover Dam and Lake Mead.', ['henderson', 'home'], ['small', 'lake', 'established']]
  ];
  function areaMatch(go, wants) {
    return AREAS.map(([name, about, near, traits]) => { const hit = wants.filter(w => traits.includes(w)); return { name, about, near: near.includes(go), hit, score: (near.includes(go) ? 2 : 0) + hit.length * 1.5 }; })
      .filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 3);
  }
  g.SitePages = { caTax, capCheck, fiscal, areaMatch, CA };
  if (typeof document === 'undefined') return;

  /* ---------- Page ---------- */
  const main = document.getElementById('sp'), tool = document.getElementById('spTool');
  if (!main) return;
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const usd = n => '$' + Math.round(n).toLocaleString('en-US'), num = v => Number(String(v || '').replace(/[$,\s]/g, '')) || 0;
  const f = (label, html, hint) => `<label class="rm-f"><span>${esc(label)}</span>${html}${hint ? `<small>${esc(hint)}</small>` : ''}</label>`;
  const money = (n, ph) => `<input name="${n}" inputmode="decimal" placeholder="${ph}">`;
  const sel = (n, o) => `<select name="${n}">${o.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('')}</select>`;
  const radios = (n, o) => `<div class="rm-checks">${o.map(([v, t], i) => `<label><input type="radio" name="${n}" value="${v}"${i ? '' : ' checked'}> ${esc(t)}</label>`).join('')}</div>`;
  let context = '';   // what the visitor worked out, added to their message only when they send it

  function taxTool() {
    tool.innerHTML = `<form class="sp-card" id="spT"><fieldset><legend>How do you use this home?</legend>${radios('use', [['live', 'I live in it'], ['rent', 'I rent it out'], ['other', 'Second home or vacant']])}</fieldset>
      <div id="spOwn"><fieldset><legend>Which cap does your home have now?</legend>${radios('shown', [['unknown', 'I don’t know'], ['low', '3%'], ['high', 'More than 3%']])}</fieldset>
      <label class="rm-tick"><input type="checkbox" name="changed"> I bought it, or the title changed, in the last two years</label><label class="rm-tick"><input type="checkbox" name="isNew"> It is newly built and this is its first tax year</label></div>
      <div class="rm-cols">${f('Last year’s tax bill (optional)', money('last', '2,400'), 'The full year, not one installment')}${f('This year’s tax bill (optional)', money('now', '2,592'))}</div><button class="rm-btn">Check my tax cap</button></form><div id="spR" aria-live="polite"></div>`;
    const form = tool.querySelector('form'), own = tool.querySelector('#spOwn');
    form.addEventListener('change', () => { own.hidden = form.use.value !== 'live'; });
    form.onsubmit = e => {
      e.preventDefault();
      const a = { use: form.use.value, shown: form.shown.value, changed: form.changed.checked, isNew: form.isNew.checked, last: num(form.last.value), now: num(form.now.value) }, r = capCheck(a, new Date());
      const base = a.now || a.last, grow = p => base * Math.pow(1 + p, 5), call = r.kind === 'act' || r.kind === 'check';
      tool.querySelector('#spR').innerHTML = `<div class="sp-result ${r.kind}"><h2>${esc(r.title)}</h2>${r.lines.map(x => `<p>${esc(x)}</p>`).join('')}
        ${r.rise != null ? `<p>Your bill ${r.rise >= 0 ? 'rose' : 'fell'} <b>${Math.abs(r.rise).toFixed(1)}%</b>.${r.extra ? ` At 3% it would be about <b>${usd(r.extra)}</b> lower this year.` : ''}</p>` : ''}
        ${base && a.use === 'live' && r.kind !== 'ok' ? `<p>If your bill rose by the full cap for five years, it would be about ${usd(grow(.03))} a year at 3%, or ${usd(grow(.08))} at 8%.</p>` : ''}
        ${call ? '<p><a class="rm-btn" href="tel:+17024553882">Call the Assessor: (702) 455-3882</a></p>' : ''}<p class="rm-muted">Based only on your answers. The Clark County Assessor decides which cap applies.</p></div>`;
      context = 'Tax cap checker: ' + r.title;
      tool.querySelector('#spR').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    };
  }

  const STEPS = [['Before you move', [['lender', 'Talk with a lender, and ask how a job change affects your loan'], ['visit', 'Visit your top areas on a weekday and drive the commute'], ['hoa', 'Read the HOA rules before you make an offer'], ['power', 'Set up power (NV Energy), gas (Southwest Gas) and water. The water provider depends on the address']]],
    ['Your first 30 days', [['license', 'Get a Nevada driver license at the DMV', 'https://dmv.nv.gov/newresident.htm'], ['car', 'Register your vehicles. Bring Nevada insurance, a VIN inspection and an emissions test if yours needs one', 'https://dmv.nv.gov/newresident.htm'], ['mail', 'Change your address with USPS, your bank and your employer']]],
    ['After you settle in', [['cap', 'Return the Assessor’s postcard to claim the 3% tax cap', '/property-tax-cap'], ['tax', 'Ask a tax professional about your part-year return in the state you left']]]];
  function moveTool() {
    tool.innerHTML = `<section><h2>What could you save on state income tax?</h2><form class="sp-card" id="spC"><div class="rm-cols">${f('Household income a year', money('income', '150,000'))}${f('How you file', sel('status', [['joint', 'Married, jointly'], ['single', 'Single'], ['head', 'Head of household']]))}${f('Children or dependents', '<input name="kids" inputmode="numeric" placeholder="0">')}${f('Housing cost a month now (optional)', money('nowH', '4,200'))}${f('Housing cost a month in Las Vegas (optional)', money('newH', '3,100'))}</div><button class="rm-btn">Compare</button></form><div id="spS" aria-live="polite"></div></section>
      <section><h2>Which areas fit you?</h2><form class="sp-card" id="spQ">${f('Where will you go most days?', sel('go', [['strip', 'The Strip or the airport'], ['downtown', 'Downtown'], ['west', 'West side or Summerlin'], ['henderson', 'Henderson'], ['nellis', 'Nellis Air Force Base'], ['home', 'I work from home']]))}
        <fieldset><legend>What matters to you?</legend><div class="rm-checks">${[['new', 'Newer homes'], ['established', 'Established streets'], ['trails', 'Trails and parks'], ['planned', 'Planned community'], ['golf', 'Golf'], ['lake', 'Near a lake'], ['city', 'City life and dining'], ['small', 'Small town'], ['space', 'Edge of town']].map(([v, t]) => `<label><input type="checkbox" name="want" value="${v}"> ${t}</label>`).join('')}</div></fieldset><button class="rm-btn">Show my areas</button></form><div id="spA" aria-live="polite"></div></section>
      <section><h2>New-resident checklist</h2><div class="sp-card">${STEPS.map(([t, l]) => `<h3>${t}</h3>${l.map(([k, x, h]) => `<label class="rm-tick"><input type="checkbox" data-step="${k}"> <span>${esc(x)}${h ? ` · <a href="${h}"${h[0] === '/' ? '' : ' target="_blank" rel="noopener"'}>How</a>` : ''}</span></label>`).join('')}`).join('')}<p class="rm-muted">Your ticks are saved in this browser.</p></div></section>`;
    const c = tool.querySelector('#spC'), q = tool.querySelector('#spQ');
    c.onsubmit = e => {
      e.preventDefault(); const inc = num(c.income.value), box = tool.querySelector('#spS');
      if (!inc) { box.innerHTML = '<p class="sp-err">Enter your household income, like 150,000.</p>'; return; }
      const tax = caTax(inc, c.status.value, Math.min(20, Math.max(0, Math.floor(num(c.kids.value))))), house = num(c.nowH.value) && num(c.newH.value) ? (num(c.nowH.value) - num(c.newH.value)) * 12 : null, net = tax + (house || 0);
      box.innerHTML = `<div class="sp-result ok"><h2>About ${usd(tax)} a year in state income tax</h2><table class="sp-tab"><tr><th scope="row">California income tax</th><td>${usd(tax)}</td></tr><tr><th scope="row">Nevada income tax</th><td>$0</td></tr>${house == null ? '' : `<tr><th scope="row">Housing, ${house >= 0 ? 'saved' : 'added'} a year</th><td>${usd(Math.abs(house))}</td></tr><tr><th scope="row"><b>${net >= 0 ? 'Total saved a year' : 'Total added a year'}</b></th><td><b>${usd(Math.abs(net))}</b></td></tr>`}</table>
        <p class="rm-muted">An estimate with ${CA.year} rates, the standard deduction and basic credits. It leaves out disability insurance, itemized deductions and other taxes. California can still tax wages for work you do there. Ask a tax professional about your case.</p></div>`;
      context = 'Compared California and Nevada costs';
    };
    q.onsubmit = e => {
      e.preventDefault(); const go = q.go.value, wants = [...q.querySelectorAll('[name=want]:checked')].map(x => x.value), label = Object.fromEntries([...q.querySelectorAll('[name=want]')].map(x => [x.value, x.parentNode.textContent.trim()])), r = areaMatch(go, wants);
      tool.querySelector('#spA').innerHTML = `<div class="rm-grid sp-areas">${r.map(x => `<article class="rm-card"><span class="rm-body"><strong>${esc(x.name)}</strong><span>${esc(x.about)}</span><span>${x.near && go !== 'home' ? '<span class="rm-tag green">Closer to your day</span>' : ''}${x.hit.map(h => `<span class="rm-tag">${esc(label[h])}</span>`).join('')}</span></span></article>`).join('')}</div><p class="rm-muted">A starting point from your answers. Prices and drive times vary, so see each area in person.</p><p><a class="rm-btn" href="/map-search">See homes on the map</a></p>`;
      context = 'Areas matched: ' + r.map(x => x.name).join(', ');
    };
    let done = []; try { done = JSON.parse(localStorage.getItem('sosMoveSteps') || '[]'); } catch {}
    tool.querySelectorAll('[data-step]').forEach(b => { b.checked = done.includes(b.dataset.step); b.onchange = () => { try { localStorage.setItem('sosMoveSteps', JSON.stringify([...tool.querySelectorAll('[data-step]:checked')].map(x => x.dataset.step))); } catch {} }; });
  }

  function homesTool() {
    const p = new URLSearchParams(location.search), keys = ['city', 'minPrice', 'maxPrice', 'minBeds', 'sort'];
    const prices = [300, 400, 500, 600, 750, 1000, 1500, 2000].map(k => [String(k * 1000), usd(k * 1000)]);
    tool.innerHTML = `<form class="rm-filters" id="spF">${f('City', sel('city', [['', 'Any city'], ...['Las Vegas', 'Henderson', 'North Las Vegas', 'Boulder City', 'Pahrump', 'Mesquite'].map(x => [x, x])]))}${f('Lowest price', sel('minPrice', [['', 'Any'], ...prices]))}${f('Highest price', sel('maxPrice', [['', 'Any'], ...prices]))}${f('Bedrooms', sel('minBeds', [['', 'Any'], ...[2, 3, 4, 5].map(n => [String(n), n + ' or more'])]))}${f('Sort', sel('sort', [['', 'Recently updated'], ['newest', 'Newest listings'], ['price-asc', 'Lowest price'], ['price-desc', 'Highest price']]))}</form><p id="spN" role="status"></p><div class="rm-grid" id="spG"></div><p><button type="button" class="rm-btn" id="spM" hidden>Show more homes</button></p>`;
    const form = tool.querySelector('form'), grid = tool.querySelector('#spG'), note = tool.querySelector('#spN'), more = tool.querySelector('#spM');
    keys.forEach(k => { if (p.get(k)) form[k].value = p.get(k); if (form[k].selectedIndex < 0) form[k].value = ''; });
    let shown = 0, turn = 0;
    async function get(add) {
      const mine = ++turn, q = new URLSearchParams(); keys.forEach(k => { if (form[k].value) q.set(k, form[k].value); });
      if (!add) { shown = 0; grid.innerHTML = ''; note.textContent = 'Loading homes…'; history.replaceState(null, '', location.pathname + (q.size ? '?' + q : '')); }
      if (shown) q.set('skip', shown);
      more.disabled = true; let d = null; try { d = await (await fetch('/api/homes/' + main.dataset.feature + '?' + q)).json(); } catch {}
      if (mine !== turn) return;   // the visitor changed a filter meanwhile
      more.disabled = false;
      if (!d || !d.live) { note.innerHTML = 'The listings could not load right now. <button type="button" class="rm-link">Try again</button>'; note.querySelector('button').onclick = () => get(add); return; }
      shown += d.properties.length; more.hidden = !d.properties.length || shown >= d.total;
      note.textContent = d.total ? `${d.total.toLocaleString('en-US')} home${d.total === 1 ? '' : 's'} for sale, found by ${d.matchedBy}` : 'No homes match. Try another city or a wider price range.';
      grid.insertAdjacentHTML('beforeend', d.properties.map(h => `<a class="rm-card" href="/#studio/property-detail/${encodeURIComponent(h.id)}"><span class="rm-pic">${h.photo ? `<img src="${esc(h.photo)}" alt="" loading="lazy">` : '<span class="rm-nopic">No photo</span>'}</span><span class="rm-body"><b class="rm-price">${usd(h.price)}</b><strong>${esc(h.address)}</strong><span class="rm-muted">${esc(h.city)}</span><span>${[h.beds ? h.beds + ' bed' : '', h.baths ? h.baths + ' bath' : '', h.sqft ? Number(h.sqft).toLocaleString('en-US') + ' sq ft' : '', h.year ? 'built ' + h.year : ''].filter(Boolean).join(' · ')}</span>${h.office ? `<small class="rm-muted">Listed by ${esc(h.office)}</small>` : ''}</span></a>`).join(''));
      context = main.dataset.about + [...q].filter(([k]) => k !== 'skip' && k !== 'sort').map(([k, v]) => ', ' + ({ city: '', minPrice: 'from $', maxPrice: 'up to $', minBeds: 'beds ' }[k]) + v).join('');
    }
    form.onchange = () => get(false); form.onsubmit = e => e.preventDefault(); more.onclick = () => get(true); get(false);
  }

  function askForm() {
    const a = document.getElementById('spAsk'); if (!a) return;
    a.innerHTML = `<div class="rm-cols">${f('Name', '<input name="name" autocomplete="name" required maxlength="120">')}${f('Email', '<input name="email" type="email" autocomplete="email" required maxlength="200">')}${f('Phone (optional)', '<input name="phone" type="tel" autocomplete="tel" maxlength="40">')}</div>${f('Message', '<textarea name="message" rows="3" maxlength="1800"></textarea>')}<label class="rm-tick"><input type="checkbox" name="ok" required> <span>Janardhan Vangala and SOS Realty Group LLC may contact me about this by phone, text or email. Consent is not required to buy.</span></label><button class="rm-btn">Send</button><p role="status" class="sp-msg"></p>`;
    a.onsubmit = async e => {
      e.preventDefault(); const b = a.querySelector('button'), m = a.querySelector('.sp-msg'); b.disabled = true; m.textContent = '';
      let r = null; try { r = await (await fetch('/api/mutate', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'lead.add', payload: { name: a.name.value, email: a.email.value, phone: a.phone.value, message: [a.message.value.trim(), context ? '(' + context + ')' : ''].filter(Boolean).join('\n'), home: main.dataset.about, intent: main.dataset.intent, source: location.pathname.slice(1).slice(0, 60), contactConsent: a.ok.checked ? 'yes' : '' } }) })).json(); } catch {}
      b.disabled = false;
      if (r && r.ok) a.innerHTML = '<p class="sp-msg">Thank you. Janardhan will reply soon.</p>'; else m.textContent = (r && r.error) || 'That did not send. Please try again, or call (702) 215-1838.';
    };
  }
  const t = main.dataset.tool; if (t === 'tax') taxTool(); else if (t === 'move') moveTool(); else if (t === 'homes') homesTool();
  askForm();
})(globalThis);
