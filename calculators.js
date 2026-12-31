/* Mortgage calculators (Mortgage Calculator menu, Dec 26, 2026).
 * Pages, each a form that recalculates as you type:
 *   calculator            Regular mortgage payment (PITI, PMI, HOA)
 *   buydown-calculator    Temporary buydown (3-2-1, 2-1, 1-0, 1-1): payments by year and what the buydown costs
 *   buydown-vs-regular    Regular rate vs. a higher note rate with a temporary buydown (any buydown, or custom)
 *   fixed-vs-arm          Fixed rate vs. adjustable rate (3/6, 5/6, 7/6, 10/6, 5/1, 7/1, 10/1), with caps, floor and three rate scenarios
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
  /* Property tax as % of the price per year, $ per year or $ per month (Dec 30, 2026). Switching the unit converts the number. */
  const TAX_UNITS = [['%', '% / yr'], ['yr', '$ / yr'], ['mo', '$ / mo']];
  const taxFields = (v = 0.6, hint = 'Clark County is often about 0.5–0.7% of the price. Or pick $ / yr or $ / mo to type the amount from the tax bill.') =>
    `<div class="mc-pair mc-pair-tax">${field('tax', 'Property tax', v, { hint })}${field('taxUnit', ' ', '%', { select: TAX_UNITS })}</div>`;
  const taxMonthly = (f, price) => { const v = num(f, 'tax'), u = f.elements.taxUnit ? f.elements.taxUnit.value : '%'; return u === 'mo' ? v : u === 'yr' ? v / 12 : price * v / 1200; };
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
        + taxFields()
        + field('insurance', 'Home insurance', 1500, { pre: '$', post: '/ yr' }) + field('hoa', 'HOA dues', 0, { pre: '$', post: '/ mo' })
        + field('pmi', 'Mortgage insurance (PMI)', 0.5, { post: '% / yr', hint: 'Used only when the down payment is under 20%.' }),
      calc(f) {
        const { price, loan, downAmt, downPct } = loanFrom(f), rate = num(f, 'rate'), months = num(f, 'years', 30) * 12;
        const pi = pmt(loan, rate, months), tax = taxMonthly(f, price), ins = num(f, 'insurance') / 12, hoa = num(f, 'hoa');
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
  /* ---------- More calculators (Dec 26, 2026) ---------- */
  const row = (k, v, cls = '') => `<tr><td>${esc(k)}</td><td class="${cls}">${v}</td></tr>`;
  const list = rows => `<div class="mc-table-wrap"><table class="mc-table mc-kv"><tbody>${rows.join('')}</tbody></table></div>`;
  const pctField = (name, label, v, hint) => field(name, label, v, { post: '%', hint });
  const money = (name, label, v, post, hint) => field(name, label, Number(v).toLocaleString('en-US'), { pre: '$', post, hint });

  CALCS['affordability-calculator'] = {
    title: 'How much house can I afford?', kicker: 'MORTGAGE CALCULATOR',
    intro: 'The highest price that keeps your payment within common lender limits for your income and debts.',
    form: () => money('income', 'Household income', 120000, '/ yr', 'Before taxes.') + money('debts', 'Monthly debt payments', 500, '/ mo', 'Car, student loans, minimum card payments. Not rent.')
      + money('down', 'Down payment', 50000) + field('rate', 'Interest rate', 6.5, { post: '%' }) + termSelect(30)
      + pctField('tax', 'Property tax', 0.6, '% of the price each year.') + money('insurance', 'Home insurance', 1500, '/ yr') + money('hoa', 'HOA dues', 0, '/ mo')
      + `<div class="mc-pair mc-pair-even">${pctField('front', 'Housing limit', 28)}${pctField('back', 'Total debt limit', 36)}</div><small class="mc-hint">Common limits are 28% / 36% of gross income (FHA often allows 31% / 43%, some loans more).</small>`,
    calc(f) {
      const inc = num(f, 'income') / 12, debts = num(f, 'debts'), D = num(f, 'down'), rate = num(f, 'rate'), n = num(f, 'years', 30) * 12;
      const t = num(f, 'tax') / 1200, c = num(f, 'insurance') / 12 + num(f, 'hoa'), k = pmt(1, rate, n), pmiR = 0.5 / 1200;
      const M = Math.max(0, Math.min(inc * num(f, 'front') / 100, inc * num(f, 'back') / 100 - debts));
      let P = (M - c + D * k) / (k + t), pmi = 0;               // without mortgage insurance
      if (P > 0 && D / P < 0.2) { P = (M - c + D * (k + pmiR)) / (k + t + pmiR); pmi = Math.max(P - D, 0) * pmiR; }
      P = Math.max(P, 0);
      const loan = Math.max(P - D, 0), pi = loan * k, tax = P * t;
      const why = inc * num(f, 'front') / 100 <= inc * num(f, 'back') / 100 - debts ? 'the housing limit' : 'the total debt limit';
      return `<div class="mc-big"><small>Home price you can afford</small><b>${usd(P)}</b><em>with ${usd(D)} down · payment ${usd(M)}/mo (set by ${why})</em></div>
        ${list([row('Loan amount', usd(loan)), row('Principal & interest', usd(pi) + '/mo'), row('Property tax', usd(tax) + '/mo'), row('Insurance + HOA', usd(c) + '/mo'), ...(pmi ? [row('Mortgage insurance (est. 0.5%/yr)', usd(pmi) + '/mo')] : []),
          row('Housing payment ÷ income', inc ? (+(M / inc * 100).toFixed(1)) + '%' : '—'), row('All debts ÷ income', inc ? (+((M + debts) / inc * 100).toFixed(1)) + '%' : '—')])}
        <p class="mc-note">Lenders also look at credit, savings and the loan program. A pre-approval gives you the real number.</p>${note}`;
    }
  };

  CALCS['rent-vs-buy'] = {
    title: 'Rent vs. buy calculator', kicker: 'MORTGAGE CALCULATOR',
    intro: 'What renting and buying each cost you over the years you plan to stay, counting home value growth and what your cash could earn instead.',
    form: () => priceFields(450000, 10) + field('rate', 'Interest rate', 6.5, { post: '%' }) + termSelect(30) + money('rent', 'Monthly rent instead', 2300, '/ mo')
      + field('stay', 'Years you plan to stay', 7, { select: [1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20].map(y => [y, y + (y === 1 ? ' year' : ' years')]) })
      + pctField('appreciation', 'Home value growth', 3, 'Per year.') + pctField('rentUp', 'Rent increase', 3, 'Per year.')
      + pctField('tax', 'Property tax', 0.6) + money('insurance', 'Home insurance', 1500, '/ yr') + money('hoa', 'HOA dues', 0, '/ mo')
      + pctField('maint', 'Upkeep', 1, '% of the value each year.') + pctField('buyCost', 'Closing costs to buy', 3) + pctField('sellCost', 'Costs to sell', 6) + pctField('invest', 'What your cash could earn', 4, 'Per year, if you rent.'),
    calc(f) {
      const { price, loan, downAmt, downPct } = loanFrom(f), rate = num(f, 'rate'), n = num(f, 'years', 30) * 12, Y = num(f, 'stay', 7);
      const g = num(f, 'appreciation') / 100, ru = num(f, 'rentUp') / 100, inv = num(f, 'invest') / 100, upfront = downAmt + price * num(f, 'buyCost') / 100;
      const s = schedule(loan, rate, n), pi = s.full, pmi = downPct < 20 ? loan * 0.005 / 12 : 0, years = [];
      let own = upfront, rentSum = 0, rent = num(f, 'rent'), breakEven = null;
      for (let y = 1; y <= Y; y++) {
        const value = price * Math.pow(1 + g, y), start = price * Math.pow(1 + g, y - 1);
        own += 12 * (pi + pmi + num(f, 'hoa')) + start * num(f, 'tax') / 100 + num(f, 'insurance') + start * num(f, 'maint') / 100;
        rentSum += rent * 12; rent *= 1 + ru;
        const bal = s.rows[Math.min(y * 12, s.rows.length) - 1]?.bal ?? 0;
        const buyNet = own - (value * (1 - num(f, 'sellCost') / 100) - bal);           // what owning cost after selling
        const rentNet = rentSum - (upfront * Math.pow(1 + inv, y) - upfront);           // rent, less what the cash earned
        years.push({ y, buyNet, rentNet });
        if (breakEven == null && buyNet < rentNet) breakEven = y;
      }
      const last = years[years.length - 1] || { buyNet: 0, rentNet: 0 }, better = last.buyNet < last.rentNet;
      return `<div class="mc-big"><small>After ${Y} year${Y === 1 ? '' : 's'}</small><b>${better ? 'Buying' : 'Renting'} saves ${usd(Math.abs(last.rentNet - last.buyNet))}</b><em>${breakEven ? `Buying comes out ahead from year ${breakEven}.` : 'Buying does not come out ahead in this time.'}</em></div>
        <div class="mc-table-wrap"><table class="mc-table"><thead><tr><th>Year</th><th>Net cost of buying</th><th>Net cost of renting</th><th>Difference</th></tr></thead><tbody>
        ${years.map(r => `<tr><td>${r.y}</td><td>${usd(r.buyNet)}</td><td>${usd(r.rentNet)}</td><td class="${r.buyNet < r.rentNet ? 'mc-good' : ''}">${r.buyNet < r.rentNet ? 'Buy' : 'Rent'} by ${usd(Math.abs(r.rentNet - r.buyNet))}</td></tr>`).join('')}</tbody></table></div>
        <p class="mc-note">Net cost of buying = down payment, closing costs, payments, taxes, insurance, HOA and upkeep, minus what you would keep after selling. Net cost of renting = rent paid, minus what your down payment and closing costs could have earned. Taxes and tax deductions are left out.</p>${note}`;
    }
  };

  CALCS['refinance-calculator'] = {
    title: 'Refinance break-even calculator', kicker: 'MORTGAGE CALCULATOR',
    intro: 'Your new payment, what you save each month, and how long until the savings pay back the closing costs.',
    form: () => money('balance', 'Current loan balance', 340000) + field('oldRate', 'Current rate', 7.5, { post: '%' })
      + field('left', 'Years left on current loan', 28, { post: 'years' }) + field('newRate', 'New rate', 6.25, { post: '%' }) + termSelect(30)
      + money('costs', 'Refinance closing costs', 6000) + field('roll', 'Pay closing costs', 'cash', { select: [['cash', 'In cash'], ['roll', 'Add them to the new loan']] }),
    calc(f) {
      const bal = num(f, 'balance'), oldN = Math.round(num(f, 'left') * 12), newN = num(f, 'years', 30) * 12, costs = num(f, 'costs'), roll = f.elements.roll.value === 'roll';
      const oldPay = pmt(bal, num(f, 'oldRate'), oldN), newLoan = bal + (roll ? costs : 0), newPay = pmt(newLoan, num(f, 'newRate'), newN), save = oldPay - newPay;
      const oldInt = oldPay * oldN - bal, newInt = newPay * newN - newLoan, months = save > 0 ? Math.ceil(costs / save) : null;
      return `<div class="mc-big"><small>Monthly savings</small><b class="${save > 0 ? 'mc-good' : ''}">${usd(save)}<i>/mo</i></b><em>${months ? `Closing costs are paid back in ${months} months (${(months / 12).toFixed(1)} years).` : 'The new payment is not lower, so the costs are not paid back.'}</em></div>
        ${list([row('Current payment (P&I)', usd(oldPay) + '/mo'), row('New payment (P&I)', usd(newPay) + '/mo'), row('New loan amount', usd(newLoan)),
          row('Interest left on current loan', usd(oldInt)), row('Interest on new loan', usd(newInt)), row('Interest difference', usd(oldInt - newInt), oldInt > newInt ? 'mc-good' : '')])}
        <p class="mc-note">A longer new term can lower the payment while adding interest overall. Compare the interest lines, not only the payment.</p>${note}`;
    }
  };

  CALCS['assumable-calculator'] = {
    title: 'Assumable loan vs. new loan', kicker: 'MORTGAGE CALCULATOR',
    intro: 'Taking over the seller’s low-rate loan (and covering the equity gap with cash and, if needed, a second loan) compared with a new loan.',
    form: () => money('price', 'Price', 450000) + money('balance', 'Assumable loan balance', 300000) + field('aRate', 'Assumable rate', 3.25, { post: '%' })
      + field('aLeft', 'Years left on it', 26, { post: 'years' }) + money('cash', 'Cash you put in', 60000, '', 'Toward the equity gap (price minus balance).')
      + field('sRate', 'Second loan rate', 8.5, { post: '%', hint: 'For the part of the gap your cash does not cover.' }) + field('sYears', 'Second loan term', 30, { post: 'years' })
      + field('nRate', 'New loan rate', 6.5, { post: '%' }) + termSelect(30),
    calc(f) {
      const price = num(f, 'price'), bal = Math.min(num(f, 'balance'), price), gap = price - bal, cash = Math.min(num(f, 'cash'), price), second = Math.max(gap - cash, 0);
      const aPay = pmt(bal, num(f, 'aRate'), Math.round(num(f, 'aLeft') * 12)), sPay = pmt(second, num(f, 'sRate'), num(f, 'sYears', 30) * 12);
      const nLoan = Math.max(price - cash, 0), nPay = pmt(nLoan, num(f, 'nRate'), num(f, 'years', 30) * 12), save = nPay - (aPay + sPay);
      return `<div class="mc-big"><small>Assuming saves</small><b class="${save > 0 ? 'mc-good' : ''}">${usd(save)}<i>/mo</i></b><em>${usd(save * 12)} a year · ${usd(save * 60)} over 5 years (principal and interest)</em></div>
        <div class="mc-table-wrap"><table class="mc-table"><thead><tr><th></th><th>Assume the loan</th><th>New loan</th></tr></thead><tbody>
        <tr><td>Cash you put in</td><td>${usd(Math.min(cash, gap))}</td><td>${usd(cash)}</td></tr>
        <tr><td>First loan</td><td>${usd(bal)} at ${pct(num(f, 'aRate'))}</td><td>${usd(nLoan)} at ${pct(num(f, 'nRate'))}</td></tr>
        <tr><td>Second loan</td><td>${second ? usd(second) + ' at ' + pct(num(f, 'sRate')) : 'None'}</td><td>—</td></tr>
        <tr><td>Monthly payment</td><td><b>${usd(aPay + sPay)}</b>${second ? `<small> (${usd(aPay)} + ${usd(sPay)})</small>` : ''}</td><td><b>${usd(nPay)}</b></td></tr></tbody></table></div>
        <div class="mc-stats">${stat('Equity gap', usd(gap), 'price minus the assumable balance')}${stat('Blended rate', bal + second ? pct(((bal * num(f, 'aRate')) + second * num(f, 'sRate')) / (bal + second)) : '—', 'both loans together')}</div>
        <p class="mc-note">The loan servicer must approve the buyer, and an assumption has its own fees and timing. VA loans can affect the seller’s VA entitlement. See the Las Vegas assumption guide.</p>${note}`;
    }
  };

  CALCS['fha-va-calculator'] = {
    title: 'FHA and VA loan calculator', kicker: 'MORTGAGE CALCULATOR',
    intro: 'The payment with FHA mortgage insurance or the VA funding fee built in.',
    form: () => field('program', 'Loan program', 'FHA', { select: [['FHA', 'FHA'], ['VA', 'VA']] }) + priceFields(400000, 3.5) + field('rate', 'Interest rate', 6.25, { post: '%' }) + termSelect(30)
      + field('vaUse', 'VA: loan use', 'first', { select: [['first', 'First VA loan'], ['subsequent', 'Used a VA loan before'], ['exempt', 'Exempt from the funding fee (disability)']] })
      + taxFields() + money('insurance', 'Home insurance', 1500, '/ yr') + money('hoa', 'HOA dues', 0, '/ mo'),
    calc(f) {
      const { price, loan, downPct } = loanFrom(f), fha = f.elements.program.value === 'FHA', rate = num(f, 'rate'), n = num(f, 'years', 30) * 12;
      let upfront, upLabel, monthlyMI = 0, warn = '';
      if (fha) {
        if (downPct < 3.5) warn = 'FHA needs at least 3.5% down (10% with a credit score of 500–579).';
        upfront = loan * 0.0175; upLabel = 'FHA upfront mortgage insurance (1.75%)';
        const ltv = price ? loan / price * 100 : 0, annual = n > 180 ? (ltv > 95 ? 0.55 : 0.50) : (ltv > 90 ? 0.40 : 0.15);
        monthlyMI = loan * annual / 100 / 12; upLabel += ''; warn += (warn ? ' ' : '') + `Annual MIP ${annual}% (${n > 180 ? 'over 15 years' : '15 years or less'}, ${ltv > (n > 180 ? 95 : 90) ? 'over' : 'at or under'} ${n > 180 ? 95 : 90}% of the value). With under 10% down it lasts for the life of the loan; with 10% or more, 11 years.`;
      } else {
        const use = f.elements.vaUse.value, r = use === 'exempt' ? 0 : downPct >= 10 ? 1.25 : downPct >= 5 ? 1.5 : use === 'subsequent' ? 3.3 : 2.15;
        upfront = loan * r / 100; upLabel = `VA funding fee (${r}%)`; warn = 'VA loans have no monthly mortgage insurance.';
      }
      const total = loan + upfront, pi = pmt(total, rate, n), tax = taxMonthly(f, price), ins = num(f, 'insurance') / 12, hoa = num(f, 'hoa'), pay = pi + monthlyMI + tax + ins + hoa;
      return `<div class="mc-big"><small>Estimated monthly payment</small><b>${usd(pay)}<i>/mo</i></b><em>${fha ? 'FHA' : 'VA'} · ${usd(total)} loan with the ${fha ? 'upfront MIP' : 'funding fee'} added</em></div>
        ${list([row('Base loan', usd(loan)), row(upLabel, usd(upfront) + ' (added to the loan)'), row('Principal & interest', usd(pi) + '/mo'), ...(fha ? [row('Monthly mortgage insurance', usd(monthlyMI) + '/mo')] : []), row('Property tax', usd(tax) + '/mo'), row('Insurance + HOA', usd(ins + hoa) + '/mo')])}
        <p class="mc-note">${esc(warn)} FHA and VA charges change from time to time; the lender confirms them. FHA loan limits apply.</p>${note}`;
    }
  };

  CALCS['dscr-calculator'] = {
    title: 'Investor DSCR and cash flow calculator', kicker: 'MORTGAGE CALCULATOR',
    intro: 'Whether a rental pays for itself: debt service coverage (DSCR) for an investor loan, monthly cash flow, cap rate and cash-on-cash return.',
    form: () => priceFields(400000, 25) + field('rate', 'Interest rate', 7.5, { post: '%' }) + termSelect(30) + money('rent', 'Monthly rent', 2600, '/ mo')
      + money('tax', 'Property tax', 2400, '/ yr') + money('insurance', 'Insurance', 1400, '/ yr') + money('hoa', 'HOA dues', 0, '/ mo')
      + pctField('vacancy', 'Vacancy', 5, '% of rent.') + pctField('mgmt', 'Property management', 8, '% of rent.') + pctField('repairs', 'Repairs and upkeep', 5, '% of rent.') + pctField('closing', 'Closing costs', 3, '% of the price.'),
    calc(f) {
      const { price, loan, downAmt } = loanFrom(f), rent = num(f, 'rent'), pi = pmt(loan, num(f, 'rate'), num(f, 'years', 30) * 12);
      const tax = num(f, 'tax') / 12, ins = num(f, 'insurance') / 12, hoa = num(f, 'hoa'), pitia = pi + tax + ins + hoa;
      const ops = rent * (num(f, 'vacancy') + num(f, 'mgmt') + num(f, 'repairs')) / 100, flow = rent - ops - pitia, dscr = pitia ? rent / pitia : 0;
      const noi = (rent - ops) * 12 - (tax + ins + hoa) * 12, cash = downAmt + price * num(f, 'closing') / 100;
      const grade = dscr >= 1.25 ? 'Strong: most DSCR lenders want 1.0–1.25 or more.' : dscr >= 1 ? 'Rent covers the payment; some lenders want 1.25.' : 'Rent does not cover the payment; expect a higher rate or a larger down payment.';
      return `<div class="mc-big"><small>DSCR</small><b class="${dscr >= 1 ? 'mc-good' : ''}">${dscr.toFixed(2)}</b><em>${esc(grade)}</em></div>
        <div class="mc-stats">${stat('Cash flow', usd(flow) + '/mo', usd(flow * 12) + ' a year')}${stat('Cap rate', price ? (+(noi / price * 100).toFixed(2)) + '%' : '—', 'NOI ÷ price')}${stat('Cash-on-cash', cash ? (+(flow * 12 / cash * 100).toFixed(2)) + '%' : '—', 'cash flow ÷ cash in')}</div>
        ${list([row('Payment with tax, insurance and HOA (PITIA)', usd(pitia) + '/mo'), row('Operating costs (vacancy, management, repairs)', usd(ops) + '/mo'), row('Net operating income', usd(noi) + '/yr'), row('Cash in (down + closing)', usd(cash))])}
        <p class="mc-note">DSCR here is monthly rent ÷ PITIA, the way most DSCR lenders figure it. Lenders may use market rent from an appraisal instead of the lease.</p>${note}`;
    }
  };

  CALCS['cash-to-close'] = {
    title: 'Cash to close calculator', kicker: 'MORTGAGE CALCULATOR',
    intro: 'Roughly how much cash you bring to closing: down payment, closing costs, pre-paids and escrow, less your deposit and credits.',
    form: () => priceFields(450000, 10) + field('rate', 'Interest rate', 6.5, { post: '%' }) + pctField('closing', 'Closing costs', 2.5, '% of the loan: lender, title and escrow fees. Your loan estimate has the real figure.')
      + `<label class="mc-field"><span>Closing date</span><span class="mc-input"><input name="close" type="date" value="${todayIso()}" aria-label="Closing date"></span></label>`
      + taxFields() + money('insurance', 'Home insurance', 1500, '/ yr', 'The first year is paid at closing.')
      + field('taxMonths', 'Tax months held in escrow', 3, { post: 'months' }) + field('insMonths', 'Insurance months held in escrow', 2, { post: 'months' })
      + money('emd', 'Earnest money already paid', 5000) + money('seller', 'Seller credits', 0) + money('lender', 'Lender credits', 0),
    calc(f) {
      const { price, loan, downAmt } = loanFrom(f), costs = loan * num(f, 'closing') / 100, ins = num(f, 'insurance'), taxM = taxMonthly(f, price);
      const [y, m, d] = String(f.elements.close.value || todayIso()).split('-').map(Number), days = y ? new Date(y, m, 0).getDate() - d + 1 : 0;
      const prepaidInt = loan * num(f, 'rate') / 100 / 365 * days, escrow = taxM * num(f, 'taxMonths') + ins / 12 * num(f, 'insMonths');
      const credits = num(f, 'emd') + num(f, 'seller') + num(f, 'lender'), total = downAmt + costs + prepaidInt + ins + escrow - credits;
      return `<div class="mc-big"><small>Estimated cash to close</small><b>${usd(Math.max(total, 0))}</b><em>${usd(downAmt)} down + ${usd(costs + prepaidInt + ins + escrow)} costs and pre-paids − ${usd(credits)} deposit and credits</em></div>
        ${list([row('Down payment', usd(downAmt)), row('Closing costs', usd(costs)), row(`Pre-paid interest (${days} days)`, usd(prepaidInt)), row('First year of home insurance', usd(ins)), row('Escrow deposit (tax and insurance)', usd(escrow)),
          row('Earnest money already paid', '−' + usd(num(f, 'emd')), 'mc-good'), row('Seller credits', '−' + usd(num(f, 'seller')), 'mc-good'), row('Lender credits', '−' + usd(num(f, 'lender')), 'mc-good')])}
        <p class="mc-note">Your Closing Disclosure, three days before closing, has the exact amount. Wire it only after calling the title company at a number you already know: wire fraud often comes as an email that looks real.</p>${note}`;
    }
  };

  /* Regular rate vs. a temporary buydown at a higher note rate (Dec 30, 2026). Example: a regular loan at 6.875%,
     or a 7.125% note with a 1-0 buydown (6.125% in year 1, then 7.125%). Works for every buydown, including a custom one. */
  const BD_OPTS = [...Object.keys(BUYDOWNS).map(k => [k, BUYDOWN_LABEL[k]]), ['1.5-0.5', '1.5-0.5 (1.5% off year 1, 0.5% year 2)'], ['custom', 'Custom: type the rate for each year']];
  const bdRates = (f, note) => {
    const k = f.elements.buydown.value;
    if (k === 'custom') return String(f.elements.customRates?.value || '').split(/[,;\s]+/).map(Number).filter(v => Number.isFinite(v) && v > 0).slice(0, 10);
    const cuts = k === '1.5-0.5' ? [1.5, 0.5] : (BUYDOWNS[k] || []);
    return cuts.map(c => Math.max(note - c, 0));
  };
  CALCS['buydown-vs-regular'] = {
    title: 'Regular rate vs. temporary buydown', kicker: 'MORTGAGE CALCULATOR',
    intro: 'Compare a loan at a regular rate with a loan at a higher note rate plus a temporary buydown: the payment each year, when the buydown stops paying off, and the total over the years you expect to keep the loan.',
    form: () => priceFields() + termSelect(30)
      + `<div class="mc-pair mc-pair-even">${pctField('reg', 'Regular rate', 6.875, 'No buydown.')}${pctField('note', 'Buydown note rate', 7.125, 'The rate after the buydown ends.')}</div>`
      + field('buydown', 'Buydown', '1-0', { select: BD_OPTS })
      + field('customRates', 'Custom rates by year', '6.125, 6.625', { post: '%', hint: 'Used only with Custom. Year 1, year 2, … separated by commas.' })
      + field('payer', 'Who pays the buydown', 'seller', { select: [['seller', 'Seller or builder (a concession)'], ['lender', 'Lender (a lender credit)'], ['buyer', 'Me, the buyer, at closing']] })
      + money('regCost', 'Points or costs on the regular loan', 0, '', 'Optional: discount points paid to get the regular rate, in dollars.')
      + field('keep', 'Compare over', 5, { select: [1, 2, 3, 4, 5, 7, 10, 15, 30].map(y => [y, y + (y === 1 ? ' year' : ' years')]) }),
    calc(f) {
      const cr = f.elements.customRates?.closest('label'); if (cr) cr.hidden = f.elements.buydown.value !== 'custom';
      const { loan } = loanFrom(f), months = num(f, 'years', 30) * 12, reg = num(f, 'reg'), note = num(f, 'note');
      const rates = bdRates(f, note), n = rates.length, keep = Math.min(num(f, 'keep', 5) * 12, months);
      const regPay = pmt(loan, reg, months), notePay = pmt(loan, note, months);
      const bdPay = y => y < n ? Math.min(pmt(loan, rates[y], months), notePay) : notePay;        // what you pay in year y (0-based)
      const cost = rates.reduce((a, r) => a + Math.max(notePay - pmt(loan, r, months), 0) * 12, 0);
      const buyerUp = f.elements.payer.value === 'buyer' ? cost : 0, regUp = Math.max(num(f, 'regCost'), 0);
      // Month by month: running difference (regular − buydown) in what you pay, including upfront costs.
      let cum = buyerUp ? -buyerUp + regUp : regUp, best = cum, even = null, prev = cum;
      for (let m = 0; m < months; m++) { cum += regPay - bdPay(Math.floor(m / 12)); if (cum > best) best = cum; if (even === null && prev > 0 && cum <= 0) even = m; prev = cum; }
      const bal = (r, k) => { const i = r / 1200, p = pmt(loan, r, months); return i ? loan * Math.pow(1 + i, k) - p * (Math.pow(1 + i, k) - 1) / i : loan - p * k; };
      let paidReg = regUp, paidBd = buyerUp;
      for (let m = 0; m < keep; m++) { paidReg += regPay; paidBd += bdPay(Math.floor(m / 12)); }
      const balReg = bal(reg, keep), balBd = bal(note, keep), netReg = paidReg + balReg, netBd = paidBd + balBd, winner = netBd < netReg ? 'buydown' : 'regular';
      // One row per year, until the running total turns red (the regular loan is ahead) after the buydown years (Dec 30, 2026).
      // If it never turns red, stop two years after the buydown ends.
      const yrs = [], termYears = months / 12, never = notePay <= regPay;
      let run = regUp - buyerUp;
      for (let y = 0; y < termYears; y++) {
        const d = regPay - bdPay(y); run += d * 12; yrs.push({ y, r: y < n ? rates[y] : note, bp: bdPay(y), d, run });
        if (y >= n && (run < 0 || (never && y >= Math.max(n + 1, 2)))) break;
      }
      const ym = m => m === null ? '' : `${Math.floor(m / 12)} yr ${m % 12} mo`;
      const kY = keep / 12, kLabel = kY + (kY === 1 ? ' year' : ' years');
      const head = `<div class="mc-big"><small>Year 1 payment</small><b>${usd(bdPay(0))}<i>/mo</i></b><em>with the buydown, vs. ${usd(regPay)}/mo at the regular rate · ${regPay - bdPay(0) >= 0 ? usd(regPay - bdPay(0)) + '/mo lower' : usd(bdPay(0) - regPay) + '/mo higher'}</em></div>`;
      const table = `<div class="mc-table-wrap"><table class="mc-table"><thead><tr><th>Year</th><th>Regular ${pct(reg)}</th><th>Buydown rate</th><th>Buydown payment</th><th>Difference</th><th>Running total</th></tr></thead><tbody>
        ${yrs.map(x => `<tr><td>${x.y + 1}${never && x.y === yrs.length - 1 && x.y >= n ? '+' : ''}</td><td>${usd(regPay)}/mo</td><td>${pct(x.r)}</td><td>${usd(x.bp)}/mo</td><td class="${x.d >= 0 ? 'mc-good' : 'mc-bad'}">${x.d >= 0 ? usd(x.d) + ' less' : usd(-x.d) + ' more'}/mo</td><td class="${x.run >= 0 ? 'mc-good' : 'mc-bad'}">${x.run >= 0 ? usd(x.run) + ' ahead' : usd(-x.run) + ' behind'}</td></tr>`).join('')}
        </tbody></table></div><p class="mc-hint">Running total: how far ahead (or behind) the buydown loan is against the regular loan in what you pay${buyerUp || regUp ? ', counting upfront costs' : ''}, shown year by year until the regular loan comes out ahead (red).</p>`;
      const evenTxt = notePay <= regPay ? 'The buydown loan never costs more per month, so it stays ahead.'
        : best <= 0 ? 'The buydown loan never gets ahead of the regular loan.'
        : `The buydown loan is ahead by up to ${usd(best)}. After ${ym(even)} the regular loan has paid less in total — so the buydown pays off if you sell or refinance before then.`;
      const cmp = list([
        row(`Buydown cost (${({ buyer: 'you pay at closing', lender: 'lender pays: you bring no funds for it', seller: 'seller or builder pays: you bring no funds for it' })[f.elements.payer.value] || ''})`, usd(cost) + (loan ? ` · ${(+(cost / loan * 100).toFixed(2))}% of the loan` : '')),
        row('Payment after the buydown ends', `${usd(notePay)}/mo vs. ${usd(regPay)}/mo regular · ${notePay >= regPay ? usd(notePay - regPay) + '/mo more' : usd(regPay - notePay) + '/mo less'}`, notePay > regPay ? 'mc-bad' : 'mc-good'),
        row(`Paid in ${kLabel} — regular`, usd(paidReg) + (regUp ? ` (incl. ${usd(regUp)} points)` : '')),
        row(`Paid in ${kLabel} — buydown`, usd(paidBd) + (buyerUp ? ` (incl. ${usd(buyerUp)} buydown)` : '')),
        row(`Balance left after ${kLabel}`, `${usd(balReg)} regular · ${usd(balBd)} buydown`),
        row(`Cost of ${kLabel} (paid + balance left)`, `${winner === 'buydown' ? 'Buydown' : 'Regular'} is ${usd(Math.abs(netReg - netBd))} cheaper`, 'mc-good')]);
      return head + table + `<div class="mc-stats">${stat('Loan amount', usd(loan))}${stat('Buydown cost', usd(cost))}${stat('Break-even', notePay > regPay && best > 0 ? ym(even) || 'beyond the term' : '—', notePay > regPay && best > 0 ? 'regular loan comes out ahead after this' : '')}</div>`
        + `<p class="mc-note"><b>${esc(evenTxt)}</b></p>` + cmp
        + `<p class="mc-note">Principal and interest only. "Balance left" matters because the higher note rate pays the loan down a little slower. Lenders usually qualify you at the full ${pct(note)} payment on the buydown loan, not the year 1 payment. Seller or builder credits are limited by the loan program (often 3–6% of the price for conventional, 6% for FHA, 4% for VA).${f.elements.payer.value === 'lender' ? ' A lender-paid buydown is funded by a lender credit, usually in exchange for pricing on the loan; it appears as a credit on your Loan Estimate and Closing Disclosure, so you bring no money for it.' : ''}</p>${note}`;
    }
  };

  /* Fixed rate vs. ARM (Dec 30, 2026). The ARM keeps its start rate for the fixed period, then adjusts every 6 or 12 months
     toward index + margin (rounded to the nearest 1/8%), limited by the caps (first, each later, lifetime) and a floor (the margin
     unless set). Scenarios: rates stay as today, rise as fast as the caps allow, or fall to the floor. The payment is recalculated
     at each adjustment on the balance left over the months left. */
  const ARM_TYPES = { '3/6': [3, 6, [2, 1, 5]], '5/6': [5, 6, [2, 1, 5]], '7/6': [7, 6, [5, 1, 5]], '10/6': [10, 6, [5, 1, 5]], '5/1': [5, 12, [2, 2, 5]], '7/1': [7, 12, [5, 2, 5]], '10/1': [10, 12, [5, 2, 5]] };
  const ARM_LABEL = { '3/6': '3/6 ARM (fixed 3 years, then every 6 months)', '5/6': '5/6 ARM (fixed 5 years, then every 6 months)', '7/6': '7/6 ARM (fixed 7 years, then every 6 months)', '10/6': '10/6 ARM (fixed 10 years, then every 6 months)', '5/1': '5/1 ARM (fixed 5 years, then yearly)', '7/1': '7/1 ARM (fixed 7 years, then yearly)', '10/1': '10/1 ARM (fixed 10 years, then yearly)' };
  const r8 = x => Math.round(x * 8) / 8;
  function armRun(loan, months, o, scen) {
    const ceil = o.start + o.life, floor = o.floor, target = scen === 'up' ? ceil : scen === 'down' ? floor : Math.min(Math.max(r8(o.index + o.margin), floor), ceil);
    let bal = loan, rate = o.start, pay = pmt(loan, rate, months), adj = 0;
    const rows = [];
    for (let m = 0; m < months && bal > 0.005; m++) {
      if (m >= o.fixed * 12 && (m - o.fixed * 12) % o.every === 0) {
        const cap = adj === 0 ? o.first : o.per, want = Math.min(Math.max(target, floor), ceil);
        rate = Math.min(Math.max(want, rate - cap), rate + cap); rate = Math.min(Math.max(rate, floor), ceil); adj++;
        pay = pmt(bal, rate, months - m);
      }
      const int = bal * rate / 1200, prin = Math.min(pay - int, bal); bal -= prin;
      rows.push({ m, rate, pay: prin + int, bal: Math.max(bal, 0) });
    }
    return rows;
  }
  CALCS['fixed-vs-arm'] = {
    title: 'Fixed rate vs. adjustable rate (ARM)', kicker: 'MORTGAGE CALCULATOR',
    intro: 'Compare a fixed-rate loan with an ARM: the payment each year, what happens when the ARM adjusts, the highest it can go, and which costs less over the years you expect to keep the loan.',
    form: () => priceFields() + termSelect(30)
      + `<div class="mc-pair mc-pair-even">${pctField('fixed', 'Fixed rate', 6.875)}${pctField('start', 'ARM start rate', 6.25, 'Can be the same as the fixed rate.')}</div>`
      + field('armType', 'ARM type', '5/6', { select: Object.keys(ARM_TYPES).map(k => [k, ARM_LABEL[k]]) })
      + `<div class="mc-pair mc-pair-even">${pctField('index', 'Index today', 4.0, 'For example 30-day average SOFR.')}${pctField('margin', 'Margin', 2.75, 'From the loan terms.')}</div>`
      + `<div class="mc-trio">${pctField('capFirst', 'First cap', 2)}${pctField('capPer', 'Each later cap', 1)}${pctField('capLife', 'Lifetime cap', 5)}</div><small class="mc-hint">Caps limit how much the rate can change at the first adjustment, at each later one, and over the life of the loan (above the start rate). They fill in for the ARM type; change them to match the loan terms.</small>`
      + pctField('floor', 'Floor (lowest rate)', 2.75, 'Usually the margin.')
      + field('scen', 'After the fixed period', 'same', { select: [['same', 'The index stays where it is today'], ['up', 'Rates rise as fast as the caps allow (worst case)'], ['down', 'Rates fall to the floor (best case)']] })
      + field('keep', 'Compare over', 7, { select: [3, 5, 7, 10, 15, 30].map(y => [y, y + ' years']) }),
    calc(f) {
      const { loan } = loanFrom(f), months = num(f, 'years', 30) * 12, fixed = num(f, 'fixed'), [fy, every] = ARM_TYPES[f.elements.armType.value] || ARM_TYPES['5/6'];
      const o = { start: num(f, 'start'), fixed: Math.min(fy, months / 12), every, index: num(f, 'index'), margin: num(f, 'margin'), first: num(f, 'capFirst'), per: num(f, 'capPer'), life: num(f, 'capLife'), floor: num(f, 'floor') };
      const scen = f.elements.scen.value, arm = armRun(loan, months, o, scen), worst = armRun(loan, months, o, 'up');
      const fixPay = pmt(loan, fixed, months), keep = Math.min(num(f, 'keep', 7) * 12, months);
      const fixBal = k => { const i = fixed / 1200; return i ? loan * Math.pow(1 + i, k) - fixPay * (Math.pow(1 + i, k) - 1) / i : loan - fixPay * k; };
      // Year rows until the running total turns red after the fixed period (or 2 years past it if it never does).
      const yrs = []; let run = 0;
      for (let y = 0; y < months / 12; y++) {
        const ms = arm.slice(y * 12, y * 12 + 12); if (!ms.length) break;
        const ap = ms.reduce((a, x) => a + x.pay, 0), d = fixPay * 12 - ap; run += d;
        const lo = Math.min(...ms.map(x => x.rate)), hi = Math.max(...ms.map(x => x.rate));
        yrs.push({ y, rate: lo === hi ? pct(lo) : pct(lo) + '–' + pct(hi), ap: ap / ms.length, d: d / 12, run });
        if (y + 1 >= o.fixed && (run < 0 || y + 1 >= o.fixed + 2 && run >= 0 && yrs.length >= Math.max(o.fixed + 2, keep / 12))) break;
      }
      let cum = 0, even = null, prev = 0;
      for (const x of arm) { cum += fixPay - x.pay; if (even === null && prev > 0 && cum <= 0) even = x.m; prev = cum; }
      const paidArm = arm.slice(0, keep).reduce((a, x) => a + x.pay, 0), paidFix = fixPay * keep, balArm = keep < arm.length ? arm[keep - 1].bal : 0, balFix = fixBal(keep);
      const netF = paidFix + balFix, netA = paidArm + balArm;
      const topRate = Math.max(...worst.map(x => x.rate)), wMax = worst.find(x => x.rate === topRate);   // the first month at the highest rate
      const ym = m => `${Math.floor(m / 12)} yr ${m % 12} mo`, kY = keep / 12;
      const indexed = Math.min(Math.max(r8(o.index + o.margin), o.floor), o.start + o.life);
      const scenTxt = { same: `the index stays at ${pct(o.index)}, so the ARM moves toward ${pct(indexed)} (index + margin)`, up: `rates rise as fast as the caps allow, up to ${pct(o.start + o.life)}`, down: `rates fall to the floor of ${pct(o.floor)}` }[scen];
      const head = `<div class="mc-big"><small>Year 1 payment</small><b>${usd(arm[0] ? arm[0].pay : 0)}<i>/mo</i></b><em>ARM at ${pct(o.start)}, vs. ${usd(fixPay)}/mo fixed at ${pct(fixed)} · ${Math.abs(fixPay - (arm[0] ? arm[0].pay : 0)) < 0.5 ? 'the same payment' : fixPay - arm[0].pay > 0 ? usd(fixPay - arm[0].pay) + '/mo lower' : usd(arm[0].pay - fixPay) + '/mo higher'}</em></div>`;
      const table = `<div class="mc-table-wrap"><table class="mc-table"><thead><tr><th>Year</th><th>Fixed ${pct(fixed)}</th><th>ARM rate</th><th>ARM payment</th><th>Difference</th><th>Running total</th></tr></thead><tbody>
        ${yrs.map(x => `<tr><td>${x.y + 1}</td><td>${usd(fixPay)}/mo</td><td>${x.rate}</td><td>${usd(x.ap)}/mo</td><td class="${x.d >= 0 ? 'mc-good' : 'mc-bad'}">${Math.abs(x.d) < 0.5 ? 'same' : x.d >= 0 ? usd(x.d) + ' less/mo' : usd(-x.d) + ' more/mo'}</td><td class="${x.run >= 0 ? 'mc-good' : 'mc-bad'}">${x.run >= 0 ? usd(x.run) + ' ahead' : usd(-x.run) + ' behind'}</td></tr>`).join('')}
        </tbody></table></div><p class="mc-hint">Running total: how far ahead (or behind) the ARM is against the fixed loan in what you pay, year by year until the fixed loan comes out ahead (red). Scenario: ${esc(scenTxt)}.</p>`;
      const evenTxt = even !== null ? `In this scenario the ARM is ahead until ${ym(even)}; after that the fixed loan has paid less in total.` : cum >= 0 ? 'In this scenario the ARM never costs more in total than the fixed loan.' : 'In this scenario the ARM never gets ahead of the fixed loan.';
      const cmp = list([
        row(`Fixed period of the ARM`, `${o.fixed} years at ${pct(o.start)}, then every ${every === 6 ? '6 months' : 'year'}`),
        row('Savings during the fixed period', usd(Math.max(fixPay - pmt(loan, o.start, months), 0) * 12 * o.fixed) + (o.start >= fixed ? ' (start rate is not lower)' : ''), 'mc-good'),
        row('Highest ARM payment (worst case)', `${usd(wMax ? wMax.pay : 0)}/mo at ${pct(wMax ? wMax.rate : 0)}, from year ${wMax ? Math.floor(wMax.m / 12) + 1 : '—'}`, 'mc-bad'),
        row(`Paid in ${kY} years — fixed`, usd(paidFix)), row(`Paid in ${kY} years — ARM`, usd(paidArm)),
        row(`Balance left after ${kY} years`, `${usd(balFix)} fixed · ${usd(balArm)} ARM`),
        row(`Cost of ${kY} years (paid + balance left)`, `${netA < netF ? 'ARM' : 'Fixed'} is ${usd(Math.abs(netF - netA))} cheaper`, 'mc-good')]);
      return head + table + `<div class="mc-stats">${stat('Loan amount', usd(loan))}${stat('Fully indexed rate', pct(indexed), 'index + margin, within the caps')}${stat('Break-even', even !== null ? ym(even) : '—', even !== null ? 'fixed comes out ahead after this' : '')}</div>`
        + `<p class="mc-note"><b>${esc(evenTxt)}</b></p>` + cmp
        + `<p class="mc-note">Principal and interest only. Nobody knows where rates will go: try all three scenarios. The worst case shows the most the payment can rise under the caps. Lenders often qualify ARMs at a rate above the start rate, and ARM terms (index, margin, caps, floor) are on your Loan Estimate.</p>${note}`;
    }
  };

  const ORDER = ['calculator', 'affordability-calculator', 'buydown-calculator', 'buydown-vs-regular', 'fixed-vs-arm', 'amortization', 'amortization-buydown', 'prepaid-interest', 'cash-to-close', 'fha-va-calculator', 'refinance-calculator', 'assumable-calculator', 'rent-vs-buy', 'dscr-calculator'];
  const SHORT = { calculator: 'Mortgage payment', 'affordability-calculator': 'Affordability', 'buydown-calculator': 'Temporary buydown', 'buydown-vs-regular': 'Regular vs. buydown', 'fixed-vs-arm': 'Fixed vs. ARM', amortization: 'Amortization', 'amortization-buydown': 'Amortization with buydown', 'prepaid-interest': 'Pre-paid interest',
    'cash-to-close': 'Cash to close', 'fha-va-calculator': 'FHA / VA', 'refinance-calculator': 'Refinance', 'assumable-calculator': 'Assumable vs. new', 'rent-vs-buy': 'Rent vs. buy', 'dscr-calculator': 'Investor DSCR' };

  function view(route) {
    const c = CALCS[route];
    if (!c) return '';
    return `<section class="mc-page" data-mc="${esc(route)}">
      <nav class="mc-tabs" aria-label="Mortgage calculators">${ORDER.map(k => `<button type="button" data-studio="${k}" class="${k === route ? 'on' : ''}" ${k === route ? 'aria-current="page"' : ''}>${esc(SHORT[k])}</button>`).join('')}</nav>
      <div class="mc-head"><span class="mc-kicker">${esc(c.kicker)}</span><h1>${esc(c.title)}</h1><p>${esc(c.intro)}</p><button type="button" class="mc-pdf-btn" data-mc-pdf="${esc(route)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m0 0-5-5m5 5 5-5M4 19h16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>Download PDF</button></div>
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
  document.addEventListener('change', e => {
    const f = e.target.closest && e.target.closest('form[data-mc-form]');
    if (!f) return;
    if (e.target.name === 'taxUnit' && f.elements.tax) {
      // Keep the same tax when the unit changes: 0.6 % of $450,000 → $2,700 / yr → $225 / mo.
      const from = e.target.dataset.was || '%', to = e.target.value, price = num(f, 'price'), v = num(f, 'tax');
      const perMo = from === 'mo' ? v : from === 'yr' ? v / 12 : price * v / 1200;
      const out = to === 'mo' ? perMo : to === 'yr' ? perMo * 12 : price ? perMo * 1200 / price : 0;
      f.elements.tax.value = to === '%' ? String(+out.toFixed(3)) : Math.round(out).toLocaleString('en-US');
    }
    if (e.target.name === 'taxUnit') e.target.dataset.was = e.target.value;
    if (e.target.name === 'armType' && ARM_TYPES[e.target.value]) { const [, , c] = ARM_TYPES[e.target.value]; f.elements.capFirst.value = c[0]; f.elements.capPer.value = c[1]; f.elements.capLife.value = c[2]; }
    run(f);
  });
  document.addEventListener('click', e => {
    const t = e.target.closest && e.target.closest('[data-mc-toggle]');
    if (!t) return;
    const y = t.dataset.mcToggle, open = t.getAttribute('aria-expanded') !== 'true';
    t.setAttribute('aria-expanded', String(open));
    t.closest('table').querySelectorAll(`tr[data-mc-of="${y}"]`).forEach(r => { r.hidden = !open; });
  });
  new MutationObserver(() => bind()).observe(document.documentElement, { childList: true, subtree: true });

  /* Download PDF (Dec 30, 2026): the page's inputs and results go to /api/calc-pdf as plain text (no HTML),
     and the server prints a branded PDF. If that fails, the browser's own print dialog opens (Save as PDF). */
  const txt = el => (el ? el.textContent : '').replace(/\s+/g, ' ').trim();
  function pdfData(page) {
    const form = page.querySelector('form[data-mc-form]'), out = page.querySelector('.mc-out'), c = CALCS[form.dataset.mcForm];
    const inputs = [];
    form.querySelectorAll('label.mc-field').forEach(l => {
      if (l.hidden || l.closest('[hidden]')) return;
      const name = txt(l.querySelector(':scope > span')), sel = l.querySelector('select'), inp = l.querySelector('input');
      const pre = txt(l.querySelector('.mc-input > i:first-child')), post = txt(l.querySelector('.mc-input > input ~ i'));
      let v = sel ? txt(sel.options[sel.selectedIndex]) : inp ? (pre + inp.value + (post ? (post === '%' ? '%' : ' ' + post) : '')).trim() : '';
      if (!name && inputs.length) { inputs[inputs.length - 1][1] += v === '$' ? ' (in dollars)' : v === '%' ? '%' : ' ' + v; return; }
      if (name) inputs.push([name, v]);
    });
    const blocks = [];
    [...out.children].forEach(el => {
      if (el.matches('.mc-big')) blocks.push({ type: 'big', small: txt(el.querySelector('small')), b: txt(el.querySelector('b')), em: txt(el.querySelector('em')) });
      else if (el.matches('.mc-stats')) blocks.push({ type: 'stats', items: [...el.querySelectorAll('.mc-stat')].map(s => [txt(s.querySelector('small')), txt(s.querySelector('b')), txt(s.querySelector('em'))]) });
      else if (el.matches('ul.mc-parts')) blocks.push({ type: 'parts', items: [...el.querySelectorAll('li')].map(li => [txt(li).replace(txt(li.querySelector('b')), '').trim(), txt(li.querySelector('b'))]) });
      else if (el.matches('.mc-table-wrap') || el.matches('table')) {
        const t = el.matches('table') ? el : el.querySelector('table');
        if (!t) return;
        const head = [...t.querySelectorAll('thead th')].map(txt);
        const rows = [...t.querySelectorAll('tbody tr')].filter(r => !r.classList.contains('mc-month')).map(r => [...r.children].map(td => ({ t: txt(td), c: td.classList.contains('mc-good') ? 'good' : td.classList.contains('mc-bad') ? 'bad' : '' })));
        blocks.push({ type: 'table', head, rows });
      } else if (el.matches('p') && !/Tap a year/.test(txt(el))) blocks.push({ type: 'note', t: txt(el), strong: !!el.querySelector('b') && txt(el.querySelector('b')) === txt(el) });
    });
    return { title: c ? c.title : txt(page.querySelector('h1')), intro: c ? c.intro : '', inputs, blocks };
  }
  async function downloadPdf(btn) {
    const page = btn.closest('.mc-page');
    if (!page || btn.disabled) return;
    const label = btn.innerHTML, data = pdfData(page);
    btn.disabled = true; btn.textContent = 'Making the PDF…';
    try {
      const r = await fetch('/api/calc-pdf', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
      if (!r.ok || !/pdf/.test(r.headers.get('content-type') || '')) { const j = await r.json().catch(() => ({})); throw new Error(j.error || 'The PDF could not be made.'); }
      const blob = await r.blob(), url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = `${data.title.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')}-${new Date().toISOString().slice(0, 10)}.pdf`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e) {
      if (confirm((e && e.message ? e.message + '\n\n' : '') + 'Open the print dialog instead? Choose "Save as PDF" there.')) { document.body.classList.add('mc-printing'); setTimeout(() => { window.print(); document.body.classList.remove('mc-printing'); }, 50); }
    } finally { btn.disabled = false; btn.innerHTML = label; }
  }
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-mc-pdf]'); if (b) { e.preventDefault(); downloadPdf(b); } });
  /* The Mortgage Calculator menu, in this order (omnipress adds it to menus saved before it existed). */
  const MENU = [['calculator', 'Mortgage payment calculator'], ['affordability-calculator', 'How much house can I afford?'], ['buydown-calculator', 'Temporary buydown calculator'], ['buydown-vs-regular', 'Regular rate vs. temporary buydown'], ['fixed-vs-arm', 'Fixed rate vs. ARM'],
    ['amortization', 'Amortization calculator'], ['amortization-buydown', 'Amortization with temporary buydown'], ['prepaid-interest', 'Pre-paid interest calculator'],
    ['cash-to-close', 'Cash to close calculator'], ['fha-va-calculator', 'FHA and VA loan calculator'], ['refinance-calculator', 'Refinance break-even calculator'],
    ['assumable-calculator', 'Assumable loan vs. new loan'], ['rent-vs-buy', 'Rent vs. buy calculator'], ['dscr-calculator', 'Investor DSCR and cash flow']];
  window.SOSCalc = { views: CALCS, order: ORDER, names: SHORT, menu: MENU, view, bind, pdfData };
})();
