/* 100 Day Plan page (/plan). Draws everything from /api/plan. */
import { addDays, daysBetween, period, planEnd, progress, standing, targetFor, isWeekend, CADENCES } from './plan-core.js?v=2';
const $ = (q, r = document) => r.querySelector(q), main = $('#plan'), dlg = $('#plDialog');
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (d, o = { weekday: 'short', month: 'short', day: 'numeric' }) => d ? new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', ...o }) : '';
const short = d => fmt(d, { month: 'short', day: 'numeric' }), usd = n => '$' + Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
const TABS = [['check', 'Checklist'], ['days', '100 days'], ['ideas', 'Ideas'], ['los', 'Loan officers'], ['results', 'Results'], ['settings', 'Settings']];
const TOPICS = ['Assumable loans', 'Turnkey rentals', 'New construction', 'Price drops and increases', 'Multi-family homes', 'Mortgage calculators', 'Rooms and Roommates'];
const LABEL = { realtor: 'Realtor', friend: 'Friend', vendor: 'Vendor', client: 'Old client', idea: 'Idea', website: 'Website presentation', lo: 'Loan officer', assumable: 'Assumable partner', product: 'Product sale', landlord: 'Landlord', other: 'Other' };
let S = null, day = '', tab = 'check';

const toast = (m, err) => { const t = $('#plToast'); t.textContent = m; t.className = err ? 'on err' : 'on'; clearTimeout(toast.t); toast.t = setTimeout(() => { t.className = ''; }, err ? 7000 : 3000); };
async function call(action, payload) {
  const r = await fetch('/api/plan', action ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, payload }) } : { cache: 'no-store' });
  const j = await r.json().catch(() => ({ ok: false, error: 'The server did not answer. Try again.' }));
  if (!j.ok) throw new Error(r.status === 403 ? 'Your sign-in ended. Sign in on the admin page, then come back.' : j.error || 'Something went wrong.');
  return j;
}
const load = async () => { S = await call(); if (!day) day = S.today < S.plan.start ? S.plan.start : S.today; };
async function save(action, payload, msg) {
  try { const j = await call(action, payload); await load(); if (dlg.open) dlg.close(); draw(); if (msg) toast(msg); return j; }
  catch (e) { const er = $('.pl-err', dlg); if (dlg.open && er) { er.textContent = e.message; er.hidden = false; } else toast(e.message, true); return null; }
}
const goalOf = id => S.goals.find(g => g.id === id), live = () => S.goals.filter(g => g.active);
const inRange = (g, p) => S.entries.filter(e => e.goalId === g.id && e.day >= p.from && e.day <= p.to);
const stand = g => standing(g, S.plan, S.entries.filter(e => e.goalId === g.id && e.status === 'done').map(e => e.day), S.today);
const doneCount = g => S.entries.filter(e => e.goalId === g.id && e.status === 'done').length;

/* ---------- Checklist ---------- */
function row(e, late) {
  const done = e.status === 'done', bits = [e.topic, e.newLeads != null ? `${e.newLeads} new contact${e.newLeads === 1 ? '' : 's'}` : '', e.followUp ? 'Follow up ' + short(e.followUp) : '', e.day !== day ? fmt(e.day) : ''].filter(Boolean);
  return `<li class="pl-row${done ? ' done' : ''}"><label class="pl-tick"><input type="checkbox" data-do="done" data-id="${esc(e.id)}"${done ? ' checked' : ''}><span class="sr">Done: ${esc(e.title)}</span></label>
    <button class="pl-what" data-do="edit" data-id="${esc(e.id)}"><b>${esc(e.title)}</b>${bits.length ? `<small>${esc(bits.join(' · '))}</small>` : ''}${e.notes ? `<small>${esc(e.notes.slice(0, 140))}</small>` : ''}</button>
    ${late ? `<button class="pl-link" data-do="move" data-id="${esc(e.id)}">Move to today</button>` : ''}</li>`;
}
function card(g) {
  const p = period(g, S.plan, day), list = inRange(g, p), done = list.filter(e => e.status === 'done').length, off = g.cadence === 'day' && g.weekdaysOnly && isWeekend(day), pr = progress(g, S.plan, doneCount(g), S.today);
  const st = stand(g), slot = st.slots.get(p.from), due = slot ? slot.due : g.target, extra = slot ? slot.extra : 0, now = S.today >= p.from && S.today <= p.to, unit = { day: 'day', week: 'week', month: 'month' }[g.cadence];
  const empty = off ? 0 : Math.max(0, due - extra - list.length), full = !off && done + extra >= due, owe = now ? st.behind : 0;
  const notes = (extra ? `<li class="pl-credit">✓ ${extra === 1 ? 'Covered by an extra' : extra + ' covered by extras'} from another ${unit}</li>` : '') + (owe ? `<li class="pl-row blank owe"><button data-do="add" data-goal="${g.id}"><i aria-hidden="true"></i>Catch up: ${owe} missed earlier</button></li>` : '');
  const when = { day: 'today', week: 'this week', month: 'this month', once: g.dueOn ? 'by ' + short(g.dueOn) : 'in the plan' }[g.cadence];
  return `<article class="pl-card${full ? ' full' : ''}"><header><h3>${esc(g.title)}</h3><span class="pl-count" title="Done ${when}">${off ? 'Day off' : `${done} of ${due}`}</span></header>
    <ul>${list.map(e => row(e)).join('')}${Array.from({ length: empty }, () => `<li class="pl-row blank"><button data-do="add" data-goal="${g.id}"><i aria-hidden="true"></i>${g.kind === 'idea' ? 'Pick or add an idea' : 'Add who or what'}</button></li>`).join('')}${notes}</ul>
    <footer><button class="pl-link" data-do="add" data-goal="${g.id}">+ Add</button><button class="pl-link" data-do="bulk" data-goal="${g.id}">Plan ahead</button><small${st.behind ? ' class="warn"' : st.ahead ? ' class="good"' : ''}>${g.cadence === 'once' && g.dueOn ? 'Due ' + fmt(g.dueOn, { month: 'short', day: 'numeric', year: 'numeric' }) : `${pr.done} of ${pr.total} overall`}${st.behind ? ` · ${st.behind} behind` : st.ahead ? ` · ${st.ahead} ahead` : ''}</small></footer></article>`;
}
function viewCheck() {
  const n = daysBetween(S.plan.start, day) + 1, end = planEnd(S.plan), where = n < 1 ? `Starts in ${1 - n} day${n === 0 ? '' : 's'}` : n > S.plan.days ? 'After the plan' : `Day ${n} of ${S.plan.days}`;
  const late = S.entries.filter(e => e.status === 'planned' && e.day < S.today && period(goalOf(e.goalId) || { cadence: 'day' }, S.plan, e.day).to < S.today), follow = S.entries.filter(e => e.followUp && e.followUp <= S.today && e.followUp >= addDays(S.today, -30));
  const sec = (title, c, sub) => { const g = live().filter(x => x.cadence === c); return g.length ? `<section><h2>${title}<small>${sub}</small></h2><div class="pl-grid">${g.map(card).join('')}</div></section>` : ''; };
  const any = { cadence: 'week' }, w = period(any, S.plan, day), m = period({ cadence: 'month' }, S.plan, day);
  return `<div class="pl-day"><button data-do="day" data-n="-1" aria-label="Previous day">‹</button><div><h1>${fmt(day, { weekday: 'long', month: 'long', day: 'numeric' })}</h1><p>${where} · ${short(S.plan.start)} to ${short(end)}</p></div><button data-do="day" data-n="1" aria-label="Next day">›</button>
      <label>Go to <input type="date" id="plGo" value="${day}"></label>${day !== S.today ? '<button class="pl-btn line" data-do="today">Today</button>' : ''}</div>
    ${late.length ? `<section class="pl-late"><h2>Planned but not done<small>${late.length}</small></h2><ul>${late.map(e => row(e, true)).join('')}</ul></section>` : ''}
    ${follow.length ? `<section class="pl-late soft"><h2>Follow-ups due<small>${follow.length}</small></h2><ul>${follow.map(e => `<li class="pl-row"><button class="pl-what" data-do="edit" data-id="${esc(e.id)}"><b>${esc(e.title)}</b><small>${esc((goalOf(e.goalId) || {}).title)} · due ${short(e.followUp)}${e.notes ? ' · ' + esc(e.notes.slice(0, 120)) : ''}</small></button><button class="pl-link" data-do="followed" data-id="${esc(e.id)}">Clear</button></li>`).join('')}</ul></section>` : ''}
    ${sec('Every day', 'day', '')}${sec('This week', 'week', `${short(w.from)} to ${short(w.to)}`)}${sec('This month', 'month', `${short(m.from)} to ${short(m.to)}`)}${sec('One-time goals', 'once', '')}`;
}

/* ---------- 100 days ---------- */
function viewDays() {
  const daily = live().filter(g => g.cadence === 'day').map(stand);
  const cells = Array.from({ length: S.plan.days }, (_, i) => {
    const d = addDays(S.plan.start, i), x = daily.map(t => t.slots.get(d)).filter(Boolean), due = x.reduce((a, t) => a + t.due, 0), did = x.reduce((a, t) => a + t.own + t.extra, 0), extra = x.reduce((a, t) => a + t.extra, 0);
    const all = S.entries.filter(e => e.day === d && e.status === 'done').length, cls = due && did >= due ? 'full' : d > S.today ? 'next' : all || did ? 'part' : d === S.today ? 'now' : 'none';
    return `<button class="pl-cell ${cls}${d === S.today ? ' today' : ''}" data-do="goto" data-day="${d}" title="${fmt(d)}: ${all} done${extra ? `, ${extra} covered by extras` : ''}" aria-label="Day ${i + 1}, ${fmt(d)}: ${all} done${extra ? `, ${extra} covered by extras` : ''}"><b>${i + 1}</b><small>${short(d)}</small></button>`;
  }).join('');
  return `<h1>100 days</h1><p>Green: every daily goal done, or covered by extras from other days. Gold: partly done. Red: missed and not made up yet. Click a day to open it.</p><div class="pl-cells">${cells}</div><h2>Progress by goal</h2>
    <div class="pl-scroll"><table><thead><tr><th>Goal</th><th>How often</th><th>Done</th><th>Plan total</th><th>Status</th></tr></thead><tbody>${live().map(g => { const p = progress(g, S.plan, doneCount(g), S.today), b = stand(g); return `<tr><td>${esc(g.title)}</td><td>${g.target} ${CADENCES[g.cadence]}</td><td>${p.done}</td><td>${p.total}</td><td>${p.done >= p.total ? '<b class="ok">Complete</b>' : b.behind ? `<b class="warn">${b.behind} behind</b>` : b.ahead ? `<b class="ok">${b.ahead} ahead</b>` : 'On track'}</td></tr>`; }).join('')}</tbody></table></div>`;
}

/* ---------- Ideas ---------- */
function viewIdeas() {
  const g = live().find(x => x.kind === 'idea');
  return `<h1>Ideas</h1><p>Keep every idea here. Use one for your weekly goal, and ticking it off marks the idea Done.</p>
    <form data-form="ideas" class="pl-box"><label>Add ideas, one per line<textarea name="lines" rows="4" required></textarea></label><button class="pl-btn">Add ideas</button></form>
    ${S.ideas.length ? S.ideaStatus.map(st => { const l = S.ideas.filter(i => i.status === st); return l.length ? `<h2>${st}<small>${l.length}</small></h2><ul class="pl-list">${l.map(i => { const used = S.entries.find(e => e.ref === i.id); return `<li><button class="pl-what" data-do="idea" data-id="${i.id}"><b>${esc(i.title)}</b>${i.details ? `<small>${esc(i.details.slice(0, 160))}</small>` : ''}${used ? `<small>${used.status === 'done' ? 'Done' : 'Planned for'} ${fmt(used.day)}</small>` : ''}</button>${!used && g && st !== 'Done' ? `<button class="pl-link" data-do="useidea" data-id="${i.id}">Use this week</button>` : ''}</li>`; }).join('')}</ul>` : ''; }).join('') : '<p class="pl-none">No ideas yet. Paste your list above.</p>'}`;
}

/* ---------- Loan officers ---------- */
function viewLos() {
  const L = S.loLoans, sum = f => L.filter(f).reduce((a, l) => a + l.fee, 0), name = id => (S.los.find(x => x.id === id) || {}).name || '—';
  return `<h1>Loan officers</h1><p>People you recruit, the loans they close, and what you are owed on each.</p>
    <div class="pl-stats"><div><b>${S.los.filter(l => l.status === 'Joined').length}</b>Joined</div><div><b>${L.length}</b>Loans closed</div><div><b>${usd(sum(() => true))}</b>Earned</div><div><b>${usd(sum(l => l.paidOn))}</b>Paid</div><div class="${sum(l => !l.paidOn) ? 'due' : ''}"><b>${usd(sum(l => !l.paidOn))}</b>Still owed</div></div>
    <div class="pl-head"><h2>Recruits</h2><button class="pl-btn" data-do="lo">+ Add loan officer</button></div>
    ${S.los.length ? `<div class="pl-scroll"><table><thead><tr><th>Name</th><th>Status</th><th>Joined</th><th>Per loan</th><th>Loans</th><th>Owed</th></tr></thead><tbody>${S.los.map(l => { const mine = L.filter(x => x.loId === l.id); return `<tr><td><button class="pl-link" data-do="lo" data-id="${l.id}">${esc(l.name)}</button></td><td>${l.status}</td><td>${short(l.joinedOn) || '—'}</td><td>${usd(l.fee)}</td><td>${mine.length}</td><td>${usd(mine.filter(x => !x.paidOn).reduce((a, x) => a + x.fee, 0))}</td></tr>`; }).join('')}</tbody></table></div>` : '<p class="pl-none">Nobody yet. Anyone you add to the weekly recruiting goal appears here too.</p>'}
    <div class="pl-head"><h2>Their closed loans</h2><span>${L.length ? '<button class="pl-link" data-do="csv">Export CSV</button>' : ''}${S.los.length ? '<button class="pl-btn" data-do="loan">+ Add loan</button>' : ''}</span></div>
    ${L.length ? `<div class="pl-scroll"><table><thead><tr><th>Loan</th><th>Loan officer</th><th>Closed</th><th>Loan amount</th><th>You earn</th><th>Paid</th></tr></thead><tbody>${L.map(l => `<tr><td><button class="pl-link" data-do="loan" data-id="${l.id}">${esc(l.label)}</button></td><td>${esc(name(l.loId))}</td><td>${fmt(l.closedOn, { month: 'short', day: 'numeric', year: 'numeric' })}</td><td>${l.loanAmount ? usd(l.loanAmount) : '—'}</td><td>${usd(l.fee)}</td><td><label class="pl-tick"><input type="checkbox" data-do="paid" data-id="${l.id}"${l.paidOn ? ' checked' : ''}>${l.paidOn ? short(l.paidOn) : 'Not yet'}</label></td></tr>`).join('')}</tbody></table></div>` : '<p class="pl-none">No loans yet.</p>'}`;
}

/* ---------- Results ---------- */
function viewResults() {
  const R = S.results, c = R.closings, from = c.filter(x => x.planRef), vol = l => l.reduce((a, x) => a + (x.amount || 0), 0), n = (l, t) => l.filter(x => x.type === t).length, unknown = c.filter(x => !x.sourceRef && !x.planRef).length;
  const names = ids => ids.map(i => (goalOf(i) || {}).title).filter(Boolean).join(', ');
  const web = S.entries.filter(e => e.status === 'done' && (goalOf(e.goalId) || {}).kind === 'website'), topics = [...new Set(web.map(e => e.topic || 'No topic'))];
  return `<h1>Results</h1><p>Who you reached, and the closed loans and homes that came from them. This uses <b>Referred by</b> on each client, so keep that filled in.</p>
    <div class="pl-stats"><div><b>${R.people.length}</b>People reached</div><div><b>${R.people.reduce((a, p) => a + p.referred, 0)}</b>New contacts they sent</div><div><b>${n(from, 'loan')}</b>Closed loans from them</div><div><b>${n(from, 'home')}</b>Closed homes from them</div><div><b>${usd(vol(from.filter(x => x.type === 'loan')))}</b>Loan volume</div></div>
    <h2>Closings since ${short(S.plan.start)}<small>${c.length}</small></h2>${unknown ? `<p class="pl-note">${unknown} closing${unknown === 1 ? ' has' : 's have'} no source. Set who sent the client so it counts for the right person.</p>` : ''}
    ${c.length ? `<div class="pl-scroll"><table><thead><tr><th>Client</th><th>Type</th><th>Closed</th><th>Amount</th><th>Came from</th><th>From this plan</th></tr></thead><tbody>${c.map(x => `<tr><td>${esc(x.client)}</td><td>${x.type === 'loan' ? 'Loan' : 'Home'}</td><td>${short(x.day)}</td><td>${x.amount ? usd(x.amount) : '—'}</td><td><button class="pl-link" data-do="source" data-lead="${esc(x.leadId)}" data-name="${esc(x.client)}">${esc(x.source) || 'Set who sent them'}</button></td><td>${x.planRef ? '<b class="ok">Yes</b>' : '—'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="pl-none">No closings since the plan started.</p>'}
    <h2>People reached<small>${R.people.length}</small></h2>${R.people.length ? `<div class="pl-scroll"><table><thead><tr><th>Name</th><th>Goal</th><th>Times</th><th>Last</th><th>New contacts sent</th><th>Loans</th><th>Homes</th></tr></thead><tbody>${R.people.map(p => `<tr><td>${esc(p.name)}</td><td>${esc(names(p.goals))}</td><td>${p.times}</td><td>${short(p.last)}</td><td>${p.referred}</td><td>${p.loans}</td><td>${p.homes}</td></tr>`).join('')}</tbody></table></div>` : '<p class="pl-none">Only people picked from your records show here. Names typed without a record can’t be matched to a closing.</p>'}
    <h2>Who has sent you business before<small>all time</small></h2>${R.sources.length ? `<div class="pl-scroll"><table><thead><tr><th>Name</th><th>Loans</th><th>Homes</th><th>Last closing</th><th>Reached in this plan</th></tr></thead><tbody>${R.sources.map(s => `<tr><td>${esc(s.name)}</td><td>${s.loans}</td><td>${s.homes}</td><td>${fmt(s.last, { month: 'short', year: 'numeric' }) || '—'}</td><td>${s.reached ? short(s.reached) : '<b class="warn">Not yet</b>'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="pl-none">No client has Referred by filled in with a saved record yet.</p>'}
    <h2>Website presentations<small>by topic</small></h2>${web.length ? `<div class="pl-scroll"><table><thead><tr><th>Topic</th><th>Presentations</th><th>New contacts</th></tr></thead><tbody>${topics.map(t => { const l = web.filter(e => (e.topic || 'No topic') === t); return `<tr><td>${esc(t)}</td><td>${l.length}</td><td>${l.reduce((a, e) => a + (e.newLeads || 0), 0)}</td></tr>`; }).join('')}</tbody></table></div>` : '<p class="pl-none">None done yet.</p>'}`;
}

/* ---------- Settings ---------- */
function viewSettings() {
  return `<h1>Settings</h1><form data-form="settings" class="pl-box"><div class="pl-cols"><label>Start date<input type="date" name="start" value="${S.plan.start}" required></label><label>Number of days<input type="number" name="days" min="7" max="366" value="${S.plan.days}" required></label><label>You earn per recruited loan<input name="loFee" inputmode="decimal" value="${S.plan.loFee}" required><small>Used for new loan officers. Each one can differ.</small></label></div><button class="pl-btn">Save</button></form>
    <div class="pl-head"><h2>Goals</h2><button class="pl-btn" data-do="goal">+ Add goal</button></div><div class="pl-scroll"><table><thead><tr><th>Goal</th><th>How often</th><th>What it's for</th><th>Plan total</th><th></th></tr></thead><tbody>${S.goals.map(g => `<tr${g.active ? '' : ' class="off"'}><td><button class="pl-link" data-do="goal" data-id="${g.id}">${esc(g.title)}</button></td><td>${g.target} ${CADENCES[g.cadence]}${g.weekdaysOnly ? ', weekdays' : ''}${g.dueOn ? ', by ' + fmt(g.dueOn, { month: 'short', day: 'numeric', year: 'numeric' }) : ''}</td><td>${esc(S.purposes[g.purpose])}</td><td>${targetFor(g, S.plan, S.plan.days)}</td><td>${g.active ? '' : 'Off'}</td></tr>`).join('')}</tbody></table></div>`;
}

/* ---------- Dialogs ---------- */
const opts = (list, v) => list.map(x => Array.isArray(x) ? x : [x, x]).map(([k, l]) => `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(l)}</option>`).join('');
function open(title, form, body, del) {
  dlg.innerHTML = `<form data-form="${form}" method="dialog"><header><h2>${esc(title)}</h2><button type="button" class="pl-x" data-do="close" aria-label="Close">×</button></header>${body}<p class="pl-err" role="alert" hidden></p><footer>${del ? `<button type="button" class="pl-link red" data-do="${del}">Delete</button>` : ''}<button type="button" class="pl-btn line" data-do="close">Cancel</button><button class="pl-btn">Save</button></footer></form>`;
  if (!dlg.open) dlg.showModal();
}
const finder = (kind, name, ref, label, hint) => `<div class="pl-find" data-kind="${kind}"><label>${label}<input name="title" value="${esc(name)}" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="plHits"></label><input type="hidden" name="ref" value="${esc(ref)}"><p class="pl-linked"${ref ? '' : ' hidden'}>✓ Linked to a saved record</p><div id="plHits" class="pl-hits" role="listbox" hidden></div>${hint ? `<small>${hint}</small>` : ''}</div>`;
function entryDialog(g, e = {}) {
  const k = g.kind, people = ['realtor', 'friend', 'vendor', 'client'].includes(k), isNew = !e.id;
  const label = { idea: 'Idea', website: 'Who you presented to', product: 'Who is buying', assumable: 'Partner’s name', lo: 'Loan officer’s name', landlord: 'Landlord’s name' }[k] || 'Name';
  const hint = people ? 'Click the box for suggestions, or type to search your records.' : k === 'lo' ? 'New names are added to Loan officers.' : k === 'idea' ? 'New ideas are added to your Ideas list.' : '';
  open(isNew ? 'Add: ' + g.title : 'Edit: ' + g.title, 'entry', `<input type="hidden" name="id" value="${esc(e.id)}"><input type="hidden" name="goalId" value="${g.id}">
    ${finder(['website', 'assumable', 'product', 'landlord', 'other'].includes(k) ? 'any' : k, e.title || '', e.ref || '', label, hint)}
    ${['realtor', 'friend', 'vendor'].includes(k) ? `<div class="pl-new"${e.ref ? ' hidden' : ''}><label class="pl-tick"><input type="checkbox" name="addNew"${isNew ? ' checked' : ''}> If this name is new, save it under ${k === 'realtor' ? 'Realtor partners' : k === 'vendor' ? 'Vendors as' : 'Referral sources'}</label>${k === 'vendor' ? `<select name="vendorKind" aria-label="Vendor type">${opts(S.vendorKinds, 'contractor')}</select>` : ''}<small>A saved record is what lets closings be matched to this person.</small></div>` : ''}
    ${k === 'website' ? `<label>Topic<input name="topic" list="plTopics" value="${esc(e.topic)}"><datalist id="plTopics">${TOPICS.map(t => `<option value="${t}">`).join('')}</datalist></label><label>New contacts from it<input name="newLeads" type="number" min="0" value="${e.newLeads == null ? '' : e.newLeads}"></label>` : ''}
    ${k === 'assumable' ? `<label>City<input name="topic" value="${esc(e.topic)}"></label>` : ''}
    <div class="pl-cols"><label>Date<input type="date" name="day" value="${e.day || day}" required></label><label>Status<select name="status">${opts([['planned', 'Planned'], ['done', 'Done']], e.status || (day > S.today ? 'planned' : 'done'))}</select></label><label>Follow up on<input type="date" name="followUp" value="${esc(e.followUp)}"></label></div>
    <label>Notes<textarea name="notes" rows="3">${esc(e.notes)}</textarea></label>`, isNew ? '' : 'del-entry');
  if (isNew) setTimeout(() => $('[name=title]', dlg).focus(), 30);
}
const bulkDialog = g => open('Plan ahead: ' + g.title, 'bulk', `<input type="hidden" name="goalId" value="${g.id}"><label>One per line<textarea name="lines" rows="8" required placeholder="${g.kind === 'idea' ? 'First idea\nSecond idea' : 'First name\nSecond name'}"></textarea></label><label>Starting<input type="date" name="day" value="${day < S.today ? S.today : day}" required></label><small>They are spread out at ${g.target} ${CADENCES[g.cadence]}, after anything already planned. A name that exactly matches one saved record is linked to it.</small>`);
const loDialog = l => open(l.id ? 'Edit loan officer' : 'Add loan officer', 'lo', `<input type="hidden" name="id" value="${esc(l.id)}"><label>Name<input name="name" value="${esc(l.name)}" required></label><div class="pl-cols"><label>Phone<input name="phone" type="tel" value="${esc(l.phone)}"></label><label>Email<input name="email" type="email" value="${esc(l.email)}"></label><label>State<input name="state" value="${esc(l.state)}"></label></div><div class="pl-cols"><label>Status<select name="status">${opts(S.loStatus, l.status || 'Reached out')}</select></label><label>Joined<input type="date" name="joinedOn" value="${esc(l.joinedOn)}"></label><label>You earn per loan<input name="fee" inputmode="decimal" value="${l.fee == null ? S.plan.loFee : l.fee}" required></label></div><label>Notes<textarea name="notes" rows="3">${esc(l.notes)}</textarea></label>`, l.id ? 'del-lo' : '');
const loanDialog = l => open(l.id ? 'Edit loan' : 'Add a closed loan', 'loan', `<input type="hidden" name="id" value="${esc(l.id)}"><label>Loan officer<select name="loId">${opts(S.los.map(x => [x.id, x.name]), l.loId)}</select></label><label>Loan number or borrower<input name="label" value="${esc(l.label)}" required></label><div class="pl-cols"><label>Closed on<input type="date" name="closedOn" value="${esc(l.closedOn || S.today)}" required></label><label>Loan amount<input name="loanAmount" inputmode="decimal" value="${l.loanAmount == null ? '' : l.loanAmount}"></label><label>You earn<input name="fee" inputmode="decimal" value="${l.fee == null ? '' : l.fee}" placeholder="Their usual amount"></label></div><label>Paid to you on<input type="date" name="paidOn" value="${esc(l.paidOn)}"><small>Leave empty until you are paid.</small></label><label>Notes<textarea name="notes" rows="2">${esc(l.notes)}</textarea></label>`, l.id ? 'del-loan' : '');
const ideaDialog = i => open('Edit idea', 'idea', `<input type="hidden" name="id" value="${i.id}"><label>Idea<input name="title" value="${esc(i.title)}" required></label><label>Details<textarea name="details" rows="5">${esc(i.details)}</textarea></label><label>Status<select name="status">${opts(S.ideaStatus, i.status)}</select></label>`, 'del-idea');
const goalDialog = g => open(g.id ? 'Edit goal' : 'Add goal', 'goal', `<input type="hidden" name="id" value="${esc(g.id)}"><label>Goal<input name="title" value="${esc(g.title)}" required></label><div class="pl-cols"><label>How many<input type="number" name="target" min="1" max="100" value="${g.target || 1}" required></label><label>How often<select name="cadence">${opts([['day', 'Per day'], ['week', 'Per week'], ['month', 'Per month'], ['once', 'In total']], g.cadence || 'week')}</select></label><label>Due date<input type="date" name="dueOn" value="${esc(g.dueOn)}"><small>Only for “In total”.</small></label></div><div class="pl-cols"><label>Type<select name="kind">${opts(S.kinds.map(k => [k, LABEL[k]]), g.kind || 'other')}</select></label><label>What it's for<select name="purpose">${opts(Object.entries(S.purposes), g.purpose || 'other')}</select></label></div><label class="pl-tick"><input type="checkbox" name="weekdaysOnly"${g.weekdaysOnly ? ' checked' : ''}> Daily goals: weekdays only</label><label class="pl-tick"><input type="checkbox" name="active"${g.active === false ? '' : ' checked'}> Show on the checklist</label>`);
const sourceDialog = (lead, name) => open('Who sent ' + name + '?', 'source', `<input type="hidden" name="leadId" value="${esc(lead)}">${finder('any', '', '', 'Search contacts, Realtors and vendors', 'This is saved as Referred by on the client.')}`);

/* ---------- Draw and events ---------- */
const VIEWS = { check: viewCheck, days: viewDays, ideas: viewIdeas, los: viewLos, results: viewResults, settings: viewSettings };
function draw() {
  $('#plNav').innerHTML = TABS.map(([k, l]) => `<a href="#${k}"${k === tab ? ' aria-current="page"' : ''}>${l}</a>`).join('');
  main.innerHTML = VIEWS[tab]();
}
const route = () => { const h = location.hash.slice(1); tab = VIEWS[h] ? h : 'check'; if (S) { draw(); scrollTo(0, 0); } };
const entry = id => S.entries.find(e => e.id === id);
document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-do]'); if (!el || el.type === 'checkbox') return;
  const d = el.dataset, id = d.id, f = $('form', dlg), fid = f && f.elements.id ? f.elements.id.value : '';
  const del = (action, q) => { if (confirm(q)) save(action, { id: fid }, 'Deleted'); };
  ({
    day: () => { day = addDays(day, Number(d.n)); draw(); }, today: () => { day = S.today; draw(); }, goto: () => { day = d.day; location.hash = 'check'; },
    add: () => entryDialog(goalOf(d.goal)), bulk: () => bulkDialog(goalOf(d.goal)), edit: () => { const e = entry(id); entryDialog(goalOf(e.goalId), e); }, move: () => save('entry.move', { id, day: S.today }, 'Moved to today'),
    followed: () => { const e = entry(id); save('entry.save', { ...e, followUp: '' }, 'Follow-up cleared'); },
    idea: () => ideaDialog(S.ideas.find(i => i.id === id)), useidea: () => { const g = live().find(x => x.kind === 'idea'), i = S.ideas.find(x => x.id === id); save('entry.save', { goalId: g.id, title: i.title, ref: i.id, day: S.today < S.plan.start ? S.plan.start : S.today, status: 'planned' }, 'Added to this week'); },
    lo: () => loDialog(S.los.find(l => l.id === id) || {}), loan: () => loanDialog(S.loLoans.find(l => l.id === id) || {}), goal: () => goalDialog(goalOf(id) || {}), source: () => sourceDialog(d.lead, d.name), csv,
    close: () => dlg.close(), 'del-entry': () => del('entry.delete', 'Delete this entry?'), 'del-lo': () => del('lo.delete', 'Delete this loan officer?'), 'del-loan': () => del('loan.delete', 'Delete this loan?'), 'del-idea': () => del('idea.delete', 'Delete this idea?'),
    pick: () => pick(el)
  }[d.do] || (() => {}))();
});
document.addEventListener('change', ev => {
  const el = ev.target;
  if (el.id === 'plGo' && el.value) { day = el.value; draw(); }
  if (el.dataset.do === 'done') save('entry.done', { id: el.dataset.id, done: el.checked }, el.checked ? 'Done ✓' : 'Marked not done').then(r => { if (!r) draw(); });
  if (el.dataset.do === 'paid') save('loan.paid', { id: el.dataset.id, paid: el.checked }, el.checked ? 'Marked paid' : 'Marked not paid').then(r => { if (!r) draw(); });
});
document.addEventListener('submit', async ev => {
  const f = ev.target.closest('[data-form]'); if (!f) return; ev.preventDefault();
  const b = $('button:not([type])', f), p = Object.fromEntries(new FormData(f)); for (const c of f.querySelectorAll('input[type=checkbox]')) p[c.name] = c.checked;
  const A = { entry: ['entry.save', 'Saved'], bulk: ['entry.bulk', 'Planned'], lo: ['lo.save', 'Saved'], loan: ['loan.save', 'Saved'], idea: ['idea.save', 'Saved'], ideas: ['idea.add', 'Ideas added'], goal: ['goal.save', 'Saved'], settings: ['settings.save', 'Saved'], source: ['source.set', 'Saved as Referred by'] }[f.dataset.form];
  if (f.dataset.form === 'source' && !p.ref) { const er = $('.pl-err', f); er.textContent = 'Pick the person from the list.'; er.hidden = false; return; }
  b.disabled = true; await save(A[0], p, A[1]); b.disabled = false;
});
/* Search box for people, ideas and loan officers. */
let seq = 0, timer;
async function find(input) {
  const box = input.closest('.pl-find'), hits = $('.pl-hits', box), q = input.value.trim(), kind = box.dataset.kind, my = ++seq;
  if (!q && !['realtor', 'vendor', 'client', 'idea', 'lo'].includes(kind)) { hits.hidden = true; return; }
  const j = await fetch(`/api/plan/people?kind=${kind}&q=${encodeURIComponent(q)}`, { cache: 'no-store' }).then(r => r.json()).catch(() => ({}));
  if (my !== seq || !hits.isConnected) return;
  const l = j.people || []; hits.innerHTML = (!q && l.length && kind !== 'idea' && kind !== 'lo' ? '<p>Not reached yet in this plan</p>' : '') + l.map(p => `<button type="button" role="option" data-do="pick" data-ref="${esc(p.ref)}" data-name="${esc(p.name)}"><b>${esc(p.name)}</b><small>${esc(p.what)}${p.last ? ` · last ${kind === 'client' || p.what === 'Client' ? 'closing' : 'contact'} ${fmt(p.last, { month: 'short', year: 'numeric' })}` : ''}</small></button>`).join('');
  hits.hidden = !l.length; input.setAttribute('aria-expanded', String(!!l.length));
}
function pick(el) {
  const box = el.closest('.pl-find'), f = el.closest('form'); box.querySelector('[name=title]').value = el.dataset.name; box.querySelector('[name=ref]').value = el.dataset.ref;
  $('.pl-hits', box).hidden = true; $('.pl-linked', box).hidden = false; const n = $('.pl-new', f); if (n) n.hidden = true; seq++;
}
document.addEventListener('input', ev => {
  const box = ev.target.closest('.pl-find'); if (!box) return;
  $('[name=ref]', box).value = ''; $('.pl-linked', box).hidden = true; const n = $('.pl-new', dlg); if (n) n.hidden = false;
  clearTimeout(timer); timer = setTimeout(() => find(ev.target), 200);
});
document.addEventListener('focusin', ev => { if (ev.target.matches('.pl-find [name=title]') && !$('[name=ref]', ev.target.closest('.pl-find')).value) find(ev.target); });
document.addEventListener('pointerdown', ev => { const h = $('.pl-hits', dlg); if (h && !ev.target.closest('.pl-find')) h.hidden = true; });
function csv() {
  const q = v => { v = String(v == null ? '' : v); if (/^[=+\-@]/.test(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; };
  const rows = [['Loan', 'Loan officer', 'Closed', 'Loan amount', 'You earn', 'Paid on', 'Notes'], ...S.loLoans.map(l => [l.label, (S.los.find(x => x.id === l.loId) || {}).name, l.closedOn, l.loanAmount, l.fee, l.paidOn, l.notes])];
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(q).join(',')).join('\r\n')], { type: 'text/csv' })); a.download = 'loan-officer-loans.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
addEventListener('hashchange', route);
load().then(route).catch(e => { main.innerHTML = `<h1>The plan didn’t load</h1><p>${esc(e.message)}</p><p><a class="pl-btn" href="/plan">Try again</a></p>`; });
