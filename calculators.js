/* Mortgage calculators (Mortgage Calculator menu, Dec 26, 2026).
 * Four pages, each a form that recalculates as you type:
 *   calculator            Regular mortgage payment (PITI, PMI, HOA)
 *   buydown-calculator    Temporary buydown (3-2-1, 2-1, 1-0, 1-1): payments by year and what the buydown costs
 *   amortization          Amortization schedule, with an optional extra monthly payment
 *   amortization-buydown  Amortization schedule with a temporary buydown
 * omnipress.js draws a page with SOSCalc.view(route) when SOSCalc.views has the route.
 * Everything is calculated in the browser; nothing is sent or saved. */
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const usd = (n, cents = false) => (n < 0 ? '−' : '') + '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });
  const pct = n => (+Number(n).toFixed(3)) + '%';
  const num = (f, k, d = 0) => { const v = parseFloat(String(f.elements[k]?.value ?? '').replace(/[$,%\s]/g, '')); return Number.isFinite(v) ? v : d; };
  /* Monthly principal and interest. */
  const pmt = (loan, ratePct, months) => { if (loan <= 0 || months <= 0) return 0; const r = ratePct / 1200; return r ? loan * r / (1 - Math.pow(1 + r, -months)) : loan / months; };

  const BUYDOWNS = { '3-2-1': [3, 2, 1], '2-1': [2, 1], '1-0': [1], '1-1': [1, 1] };
  const BUYDOWN_LABEL = { '3-2-1': '3-2-1 (3% off year 1, 2% year 2, 1% year 3)', '2-1': '2-1 (2% off year 1, 1% year 2)', '1-0': '1-0 (1% off year 1)', '1-1': '1-1 (1% off years 1 and 2)' };

  const field = (name, label, value, opts = {}) => `<label class="mc-field"><span>${esc(label)}</span>${opts.select
    ? `<select name="${name}">${opts.select.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(value) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`
    : `<span class="mc-input">${opts.pre ? `<i>${opts.pre}</i>` : ''}<input name="${name}" inputmode="decimal" value="${esc(value)}" ${opts.type === 'month' ? 'type="month"' : 'type="text"'} aria-label="${esc(label)}">${opts.post ? `<i>${opts.post}</i>` : ''}</span>`}${opts.hint ? `<small>${esc(opts.hint)}</small>` : ''}</label>`;
  const termSelect = v => field('years', 'Loan term', v, { select: [[30, '30 years'], [25, '25 years'], [20, '20 years'], [15, '15 years'], [10, '10 years']] });
  const thisMonth = () => { const d = new Date(); d.setMonth(d.getMonth() + 1); return d.toISOString().slice(0, 7); };
  const monthName = (start, i) => { const [y, m] = String(start || thisMonth()).split('-').map(Number); const d = new Date(y, (m || 1) - 1 + i, 1); return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }); };

  /* Loan amount from price and down payment (% or $). */
  function loanFrom(f) {
    const price = num(f, 'price'), down = num(f, 'down'), unit = f.elements.downUnit ? f.elements.downUnit.value : '%';
    const downAmt = unit === '%' ? price * down / 100 : down;
    return { price, downAmt: Math.min(Math.max(downAmt, 0), price), loan: Math.max(price - downAmt, 0), downPct: price ? downAmt / price * 100 : 0 };
  }
  const priceFields = (price = 450000, down = 20) => field('price', 'Home price', price.toLocaleString('en-US'), { pre: '$' })
    + `<div class="mc-pair">${field('down', 'Down payment', down)}${field('downUnit', ' ', '%', { select: [['%', '%'], ['$', '$']] })}</div>`;
  const buydownSelect = v => field('buydown', 'Buydown', v, { select: Object.keys(BUYDOWNS).map(k => [k, BUYDOWN_LABEL[k]]) });

  /* Month-by-month schedule. reduce = [rate cut for year 1, year 2, ...] (a temporary buydown: the borrower pays the
     lower payment, the buydown funds pay the rest, and the loan pays down as at the note rate). */
  function schedule(loan, rate, months, { extra = 0, reduce = [] } = {}) {
    const full = pmt(loan, rate, months), r = rate / 1200, rows = [];
    let bal = loan, totalInt = 0, totalSub = 0;
    for (let i = 0; i < months && bal > 0.005; i++) {
      const yr = Math.floor(i / 12), cut = reduce[yr] || 0;
      const interest = bal * r;
      let principal = Math.min(full - interest + extra, bal);
      const pay = principal + interest;
      const paid = cut ? Math.min(pmt(loan, rate - cut, months), pay) : pay;   // what the borrower pays this month
      const subsidy = pay - paid;
      bal -= principal; totalInt += interest; totalSub += subsidy;
      rows.push({ i, yr, rate: rate - cut, interest, principal, pay, paid, subsidy, bal: Math.max(bal, 0) });
    }
    return { rows, full, totalInt, totalSub, months: rows.length };
  }
  const byYear = rows => {
    const out = [];
    rows.forEach(x => { const y = out[x.yr] || (out[x.yr] = { yr: x.yr, rate: x.rate, interest: 0, principal: 0, paid: 0, subsidy: 0, months: 0, bal: 0, first: x.i }); y.interest += x.interest; y.principal += x.principal; y.paid += x.paid; y.subsidy += x.subsidy; y.months++; y.bal = x.bal; });
    return out;
  };
  const stat = (label, value, sub = '') => `<div class="mc-stat"><small>${esc(label)}</small><b>${value}</b>${sub ? `<em>${sub}</em>` : ''}</div>`;
  const note = '<p class="mc-note">Estimates only, not a loan offer or a rate quote. Your actual rate, payment and costs depend on your credit, the loan program and the property. Ask Janardhan Vangala (Tri Valley Home Loans) for a quote.</p>';

  /* Yearly amortization table, each year opening to its months. */
  function scheduleTable(s, start, withSub) {
    const years = byYear(s.rows);
    const head = `<tr><th>Year</th>${withSub ? '<th>Rate you pay</th><th>Your payment</th><th>Buydown pays</th>' : ''}<th>Interest</th><th>Principal</th><th>Balance</th></tr>`;
    return `<div class="mc-table-wrap"><table class="mc-table"><thead>${head}</thead><tbody>${years.map(y => {
      const rows = s.rows.filter(x => x.yr === y.yr);
      return `<tr class="mc-year" data-mc-year="${y.yr}"><td><button type="button" class="mc-toggle" data-mc-toggle="${y.yr}" aria-expanded="false">${y.yr + 1} <span>${esc(monthName(start, y.first))}</span></button></td>${withSub ? `<td>${pct(y.rate)}</td><td>${usd(y.paid / y.months)}/mo</td><td>${y.subsidy > 0.5 ? usd(y.subsidy) : '—'}</td>` : ''}<td>${usd(y.interest)}</td><td>${usd(y.principal)}</td><td>${usd(y.bal)}</td></tr>`
        + rows.map(x => `<tr class="mc-month" data-mc-of="${y.yr}" hidden><td>${esc(monthName(start, x.i))}</td>${withSub ? `<td>${pct(x.rate)}</td><td>${usd(x.paid, true)}</td><td>${x.subsidy > 0.005 ? usd(x.subsidy, true) : '—'}</td>` : ''}<td>${usd(x.interest, true)}</td><td>${usd(x.principal, true)}</td><td>${usd(x.bal, true)}</td></tr>`).join('');
    }).join('')}</tbody></table></div><p class="mc-hint">Tap a year to see its months.</p>`;
  }

  const CALCS = {
    calculator: {
      title: 'Mortgage payment calculator', kicker: 'MORTGAGE CALCULATOR',
      intro: 'Your estimated monthly payment, with taxes, insurance, HOA and mortgage insurance.',
      form: () => priceFields() + field('rate', 'Interest rate', 6.5, { post: '%' }) + termSelect(30)
        + field('tax', 'Property tax', 0.6, { post: '% / yr', hint: 'Clark County is often about 0.5–0.7% of the price.' })
        + field('insurance', 'Home insurance', 1500, { pre: '$', post: '/ yr' }) + field('hoa', 'HOA dues', 0, { pre: '$', post: '/ mo' })
        + field('pmi', 'Mortgage insurance (PMI)', 0.5, { post: '% / yr', hint: 'Used only when the down payment is under 20%.' }),
      calc(f) {
        const { price, loan, downAmt, downPct } = loanFrom(f), rate = num(f, 'rate'), months = num(f, 'years', 30) * 12;
        const pi = pmt(loan, rate, months), tax = price * num(f, 'tax') / 100 / 12, ins = num(f, 'insurance') / 12, hoa = num(f, 'hoa');
        const pmi = downPct < 20 ? loan * num(f, 'pmi') / 100 / 12 : 0, total = pi + tax + ins + hoa + pmi;
        const parts = [['Principal & interest', pi, '#0a1830'], ['Property tax', tax, '#c9a24e'], ['Home insurance', ins, '#7a8fb5'], ['HOA dues', hoa, '#9cc2a5'], ['Mortgage insurance', pmi, '#d98c6a']].filter(p => p[1] > 0.005);
        return `<div class="mc-big"><small>Estimated monthly payment</small><b>${usd(total)}<i>/mo</i></b></div>
          <div class="mc-bar">${parts.map(p => `<span style="flex:${p[1]};background:${p[2]}" title="${esc(p[0])}"></span>`).join('')}</div>
          <ul class="mc-parts">${parts.map(p => `<li><i style="background:${p[2]}"></i>${esc(p[0])}<b>${usd(p[1])}</b></li>`).join('')}</ul>
          <div class="mc-stats">${stat('Loan amount', usd(loan))}${stat('Down payment', usd(downAmt), (+downPct.toFixed(1)) + '%')}${stat('Total interest', usd(pi * months - loan), 'over the loan')}</div>${note}`;
      }
    },
    'buydown-calculator': {
      title: 'Temporary buydown calculator', kicker: 'MORTGAGE CALCULATOR',
      intro: 'A temporary buydown lowers your rate for the first one to three years. A seller or builder usually pays for it at closing.',
      form: () => priceFields() + field('rate', 'Note rate', 6.5, { post: '%', hint: 'The rate on the loan after the buydown ends.' }) + termSelect(30) + buydownSelect('2-1'),
      calc(f) {
        const { loan } = loanFrom(f), rate = num(f, 'rate'), months = num(f, 'years', 30) * 12, cuts = BUYDOWNS[f.elements.buydown.value] || [];
        const full = pmt(loan, rate, months);
        const years = cuts.map((c, i) => { const p = pmt(loan, rate - c, months); return { y: i + 1, rate: rate - c, pay: p, save: full - p }; });
        const cost = years.reduce((a, y) => a + y.save * 12, 0);
        return `<div class="mc-big"><small>Cost of the buydown</small><b>${usd(cost)}</b><em>${loan ? (+(cost / loan * 100).toFixed(2)) + '% of the loan, usually paid by the seller or builder' : ''}</em></div>
          <div class="mc-table-wrap"><table class="mc-table"><thead><tr><th>Year</th><th>Rate</th><th>Monthly payment</th><th>You save</th></tr></thead><tbody>
          ${years.map(y => `<tr><td>${y.y}</td><td>${pct(y.rate)}</td><td>${usd(y.pay)}/mo</td><td class="mc-good">${usd(y.save)}/mo · ${usd(y.save * 12)}/yr</td></tr>`).join('')}
          <tr><td>${cuts.length + 1}+</td><td>${pct(rate)}</td><td>${usd(full)}/mo</td><td>—</td></tr></tbody></table></div>
          <div class="mc-stats">${stat('Loan amount', usd(loan))}${stat('Payment after the buydown', usd(full) + '/mo')}${stat('Total savings', usd(cost))}</div>
          <p class="mc-note">Payments are principal and interest only. With a temporary buydown you usually still qualify at the full note rate payment.</p>${note}`;
      }
    },
    amortization: {
      title: 'Amortization calculator', kicker: 'MORTGAGE CALCULATOR',
      intro: 'How each payment splits between interest and principal, and how extra payments shorten the loan.',
      form: () => field('loan', 'Loan amount', '360,000', { pre: '$' }) + field('rate', 'Interest rate', 6.5, { post: '%' }) + termSelect(30)
        + field('start', 'First payment', thisMonth(), { type: 'month' }) + field('extra', 'Extra principal each month', 0, { pre: '$', hint: 'Optional.' }),
      calc(f) {
        const loan = num(f, 'loan'), rate = num(f, 'rate'), months = num(f, 'years', 30) * 12, extra = Math.max(num(f, 'extra'), 0), start = f.elements.start.value;
        const base = schedule(loan, rate, months), s = extra ? schedule(loan, rate, months, { extra }) : base;
        const saved = base.totalInt - s.totalInt, sooner = base.months - s.months;
        return `<div class="mc-big"><small>Monthly principal & interest</small><b>${usd(s.full + extra)}<i>/mo</i></b>${extra ? `<em>${usd(s.full)} + ${usd(extra)} extra</em>` : ''}</div>
          <div class="mc-stats">${stat('Total interest', usd(s.totalInt))}${stat('Paid off', esc(monthName(start, s.months - 1)), `${Math.floor(s.months / 12)} yr ${s.months % 12} mo`)}${extra ? stat('Extra payments save', usd(saved), `and ${Math.floor(sooner / 12)} yr ${sooner % 12} mo sooner`) : stat('Total paid', usd(loan + s.totalInt))}</div>
          ${scheduleTable(s, start, false)}${note}`;
      }
    },
    'amortization-buydown': {
      title: 'Amortization with a temporary buydown', kicker: 'MORTGAGE CALCULATOR',
      intro: 'The full schedule when the first years are bought down: what you pay, what the buydown pays, and the balance each year.',
      form: () => field('loan', 'Loan amount', '360,000', { pre: '$' }) + field('rate', 'Note rate', 6.5, { post: '%' }) + termSelect(30) + buydownSelect('2-1')
        + field('start', 'First payment', thisMonth(), { type: 'month' }),
      calc(f) {
        const loan = num(f, 'loan'), rate = num(f, 'rate'), months = num(f, 'years', 30) * 12, start = f.elements.start.value, cuts = BUYDOWNS[f.elements.buydown.value] || [];
        const s = schedule(loan, rate, months, { reduce: cuts });
        const yr1 = s.rows[0] ? s.rows[0].paid : 0;
        return `<div class="mc-big"><small>Year 1 payment (principal & interest)</small><b>${usd(yr1)}<i>/mo</i></b><em>rises to ${usd(s.full)}/mo in year ${cuts.length + 1}</em></div>
          <div class="mc-stats">${stat('Buydown cost', usd(s.totalSub), 'paid into the buydown account at closing')}${stat('Total interest', usd(s.totalInt))}${stat('Paid off', esc(monthName(start, s.months - 1)))}</div>
          <p class="mc-note">The loan pays down at the note rate: each month the buydown account pays the difference between your payment and the full payment.</p>
          ${scheduleTable(s, start, true)}${note}`;
      }
    }
  };
  /* Pre-paid interest (Dec 26, 2026): interest from the closing day through the end of that month, paid at closing.
     The first payment is due on the 1st of the second month after closing (interest is paid in arrears). */
  const todayIso = () => new Date().toISOString().slice(0, 10);
  CALCS['prepaid-interest'] = {
    title: 'Pre-paid interest calculator', kicker: 'MORTGAGE CALCULATOR',
    intro: 'The interest you pay at closing, from the closing day to the end of that month, and when your first payment is due.',
    form: () => field('loan', 'Loan amount', '360,000', { pre: '$' }) + field('rate', 'Interest rate', 6.5, { post: '%' })
      + `<label class="mc-field"><span>Closing date</span><span class="mc-input"><input name="close" type="date" value="${todayIso()}" aria-label="Closing date"></span></label>`
      + field('basis', 'Days in a year', 365, { select: [[365, '365 days (most loans)'], [360, '360 days']], hint: 'Your loan estimate says which one your lender uses.' }),
    calc(f) {
      const loan = num(f, 'loan'), rate = num(f, 'rate'), basis = num(f, 'basis', 365);
      const [y, m, d] = String(f.elements.close.value || todayIso()).split('-').map(Number);
      if (!y || !m || !d) return '<p class="mc-note">Pick a closing date.</p>';
      const last = new Date(y, m, 0).getDate(), days = last - d + 1, daily = loan * rate / 100 / basis, total = daily * days;
      const first = new Date(y, m + 1, 1).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
      const end = new Date(y, m - 1, last).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const lateDay = Math.max(d, last - 2), lateTotal = daily * (last - lateDay + 1);
      return `<div class="mc-big"><small>Pre-paid interest at closing</small><b>${usd(total, true)}</b><em>${days} day${days === 1 ? '' : 's'} × ${usd(daily, true)} a day (closing through ${esc(end)})</em></div>
        <div class="mc-stats">${stat('Daily interest', usd(daily, true), `${pct(rate)} ÷ ${basis} days`)}${stat('Days charged', String(days), 'closing day included')}${stat('First payment due', esc(first))}</div>
        <p class="mc-note">Mortgage interest is paid in arrears, so there is no payment the month after closing. Closing later in the month means fewer pre-paid days${lateDay > d ? ` (closing on day ${lateDay} would be about ${usd(lateTotal, true)})` : ''}, which lowers the cash due at closing. It does not lower the total interest: the same interest is paid either way, only at a different time.</p>${note}`;
    }
  };
  const ORDER = ['calculator', 'buydown-calculator', 'amortization', 'amortization-buydown', 'prepaid-interest'];
  const SHORT = { calculator: 'Mortgage payment', 'buydown-calculator': 'Temporary buydown', amortization: 'Amortization', 'amortization-buydown': 'Amortization with buydown', 'prepaid-interest': 'Pre-paid interest' };

  function view(route) {
    const c = CALCS[route];
    if (!c) return '';
    return `<section class="mc-page" data-mc="${esc(route)}">
      <nav class="mc-tabs" aria-label="Mortgage calculators">${ORDER.map(k => `<button type="button" data-studio="${k}" class="${k === route ? 'on' : ''}" ${k === route ? 'aria-current="page"' : ''}>${esc(SHORT[k])}</button>`).join('')}</nav>
      <div class="mc-head"><span class="mc-kicker">${esc(c.kicker)}</span><h1>${esc(c.title)}</h1><p>${esc(c.intro)}</p></div>
      <div class="mc-grid"><form class="mc-form" data-mc-form="${esc(route)}" onsubmit="return false">${c.form()}</form><div class="mc-out" aria-live="polite"></div></div></section>`;
  }
  function run(form) {
    const c = CALCS[form.dataset.mcForm], out = form.closest('.mc-page')?.querySelector('.mc-out');
    if (!c || !out) return;
    try { out.innerHTML = c.calc(form); } catch (e) { out.innerHTML = '<p class="mc-note">Check the numbers above.</p>'; }
  }
  /* Draw results for any calculator form on the page (called after omnipress draws a page). */
  function bind(root = document) { root.querySelectorAll('form[data-mc-form]').forEach(f => { if (!f.dataset.mcBound) { f.dataset.mcBound = '1'; run(f); } }); }
  document.addEventListener('input', e => { const f = e.target.closest && e.target.closest('form[data-mc-form]'); if (f) run(f); });
  document.addEventListener('change', e => { const f = e.target.closest && e.target.closest('form[data-mc-form]'); if (f) run(f); });
  document.addEventListener('click', e => {
    const t = e.target.closest && e.target.closest('[data-mc-toggle]');
    if (!t) return;
    const y = t.dataset.mcToggle, open = t.getAttribute('aria-expanded') !== 'true';
    t.setAttribute('aria-expanded', String(open));
    t.closest('table').querySelectorAll(`tr[data-mc-of="${y}"]`).forEach(r => { r.hidden = !open; });
  });
  new MutationObserver(() => bind()).observe(document.documentElement, { childList: true, subtree: true });
  window.SOSCalc = { views: CALCS, order: ORDER, names: SHORT, view, bind };
})();
