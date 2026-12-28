/* Rooms & Roommates page (/rooms). Server side: rooms.js. Pages are #find, #home/ID, #mates, #profile, #post, #post/ID, #mine, #messages, #messages/ID, #admin. */
(function () {
  'use strict';
  const root = document.getElementById('rm'), nav = document.getElementById('rmNav');
  const S = { data: null, view: 'list', f: { q: '', city: '', area: '', max: '', by: '', bath: '', pets: false, furnished: false, util: false, nodep: false } };
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const usd = n => '$' + Number(n || 0).toLocaleString('en-US');
  const br = t => esc(t).replace(/\n/g, '<br>');
  const day = d => d ? new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
  const when = d => new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  const pic = id => '/api/rooms/photo/' + encodeURIComponent(id);
  const $ = (s, el = root) => el.querySelector(s), $$ = (s, el = root) => [...el.querySelectorAll(s)];

  async function api(path, opts) {
    try {
      const r = await fetch('/api/rooms' + path, { credentials: 'same-origin', ...opts });
      return await r.json();
    } catch { return { ok: false, error: 'We could not reach the website. Check your connection and try again.' }; }
  }
  const send = (action, payload) => api('', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, payload }) });
  async function load() { const d = await api(''); if (d.ok) S.data = d; return d; }
  function toast(msg, isBad) {
    let t = document.getElementById('rmToast');
    if (!t) { t = document.createElement('div'); t.id = 'rmToast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = msg; t.className = 'on' + (isBad ? ' bad' : ''); clearTimeout(toast.t); toast.t = setTimeout(() => { t.className = ''; }, 5000);
  }
  /* Runs one action with the button switched off, then shows the result. */
  async function go(btn, action, payload, done) {
    if (btn) btn.disabled = true;
    const r = await send(action, payload);
    if (btn) btn.disabled = false;
    if (!r.ok) { toast(r.error || 'That did not work. Please try again.', true); return r; }
    if (done) toast(done);
    return r;
  }
  const opts = (list, v, blank) => (blank != null ? `<option value="">${esc(blank)}</option>` : '') + list.map(x => `<option${x === v ? ' selected' : ''}>${esc(x)}</option>`).join('');
  const field = (label, html, hint) => `<label class="rm-f"><span>${esc(label)}</span>${html}${hint ? `<small>${esc(hint)}</small>` : ''}</label>`;
  const checks = (name, list, on) => `<div class="rm-checks">${list.map(x => `<label><input type="checkbox" name="${name}" value="${esc(x)}"${on.includes(x) ? ' checked' : ''}> ${esc(x)}</label>`).join('')}</div>`;
  const tag = (t, c) => t ? `<span class="rm-tag${c ? ' ' + c : ''}">${esc(t)}</span>` : '';
  /* Rent can be weekly or monthly. Lists and filters compare the monthly amount (52 weeks / 12 months). */
  const monthly = r => r.period === 'week' ? Math.round(r.rent * 52 / 12) : r.rent;
  const per = r => r.period === 'week' ? '/week' : '/month';
  const signIn = what => `<div class="rm-empty"><h2>Confirm your email to ${esc(what)}</h2><p>No account or password needed. We email you a code.</p><button class="rm-btn" type="button" data-who>Continue with email</button></div>`;
  document.addEventListener('click', async e => { if (e.target.closest('[data-who]') && await identify()) route(); });
  /* Asks for a name and email, then the code we email. Resolves true once we know who it is. No account is made. */
  function identify() {
    if (S.data.user) return Promise.resolve(true);
    const old = document.getElementById('rmWho'); if (old) old.remove();
    const d = document.createElement('dialog'); d.id = 'rmWho'; d.className = 'rm-dialog'; d.setAttribute('aria-labelledby', 'rmWhoT'); document.body.appendChild(d);
    return new Promise(done => {
      let ok = false, sent = null;
      const finish = async () => { await load(); ok = !!S.data.user; d.close(); };
      d.addEventListener('close', () => { d.remove(); done(ok); });
      const err = m => { d.querySelector('[role=alert]').textContent = m || ''; };
      function ask() {
        d.innerHTML = `<form><h2 id="rmWhoT">Where can we reach you?</h2><p>No account needed. We email you a 6-digit code so posts and messages come from real people.</p>${field('First name', `<input name="name" required maxlength="30" autocomplete="given-name" value="${esc(sent ? sent.name : '')}">`)}${field('Email', `<input name="email" type="email" required maxlength="200" autocomplete="email" value="${esc(sent ? sent.email : '')}">`, 'Never shown to other people.')}<p role="alert" class="rm-err"></p><div class="rm-acts"><button class="rm-btn">Email me a code</button><button type="button" class="rm-link" data-x>Cancel</button></div><p class="rm-muted">Have an account? <a href="/#studio/account" target="_blank" rel="noopener">Sign in</a>, then come back to this tab.</p></form>`;
        d.querySelector('[data-x]').onclick = () => d.close();
        const f = d.querySelector('form'), b = f.querySelector('button');
        f.onsubmit = async e => { e.preventDefault(); err(); b.disabled = true; const v = { name: f.elements.name.value, email: f.elements.email.value }, r = await send('guest.code', v); b.disabled = false; if (!r.ok) return err(r.error); sent = { ...v, id: r.id }; code(); };
      }
      function code() {
        d.innerHTML = `<form><h2 id="rmWhoT">Check your email</h2><p>We sent a code to <b>${esc(sent.email)}</b>. If you don’t see it, look in spam.</p>${field('6-digit code', '<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required class="rm-code">')}<p role="alert" class="rm-err"></p><div class="rm-acts"><button class="rm-btn">Continue</button><button type="button" class="rm-link" data-x>Change email or resend</button></div></form>`;
        d.querySelector('[data-x]').onclick = ask;
        const f = d.querySelector('form'), b = f.querySelector('button'); f.elements.code.focus();
        f.onsubmit = async e => { e.preventDefault(); err(); b.disabled = true; const r = await send('guest.confirm', { id: sent.id, code: f.elements.code.value }); if (!r.ok) { b.disabled = false; return err(r.error); } await finish(); if (!ok) toast('Your browser is blocking cookies, so we could not remember you.', true); };
      }
      ask(); d.showModal();
      /* Signed in on another tab meanwhile */
      const back = async () => { if (!d.open) return window.removeEventListener('focus', back); await load(); if (S.data.user) finish(); };
      window.addEventListener('focus', back);
    });
  }

  function drawNav(on) {
    const d = S.data || {}, u = d.user;
    const L = [['find', 'Find a room'], ['mates', 'Roommates'], ['post', 'Post a room'], ...(u ? [['mine', 'My posts'], ['messages', 'Messages' + (d.unread ? ` (${d.unread})` : '')]] : [['mine', 'My posts & messages']]), ...(u && u.admin ? [['admin', 'Review' + (d.waiting ? ` (${d.waiting})` : '')]] : [])];
    nav.innerHTML = L.map(([k, t]) => `<a href="#${k}"${k === on ? ' aria-current="page"' : ''}>${esc(t)}</a>`).join('');
    const cur = nav.querySelector('[aria-current]'); if (cur) nav.scrollLeft = cur.offsetLeft - nav.offsetLeft - 20;
  }

  /* ---------- Find a room ---------- */
  const openRooms = h => h.rooms.filter(r => r.status === 'Available');
  function hits() {
    const f = S.f, q = f.q.toLowerCase();
    const okRoom = r => (!f.max || monthly(r) <= +f.max) && (!f.nodep || r.deposit === 0) && (!f.by || !r.available || r.available <= f.by) && (!f.bath || r.bath === f.bath) && (!f.furnished || r.furnished);
    return S.data.homes.map(h => ({ h, rooms: openRooms(h).filter(okRoom) })).filter(({ h, rooms }) => rooms.length && (!f.city || h.city === f.city) && (!f.area || h.area === f.area) &&
      (!f.pets || h.pets !== 'No pets') && (!f.util || h.utilities === 'All included') && (!q || [h.title, h.city, h.area, h.zip, h.description, h.homeType, ...h.features].join(' ').toLowerCase().includes(q)));
  }
  const cover = h => h.photos.length ? `<img src="${pic(h.photos[0])}" alt="" loading="lazy">` : '<span class="rm-nopic">No photo yet</span>';
  function card({ h, rooms }) {
    const low = rooms.slice().sort((a, b) => monthly(a) - monthly(b))[0], soon = rooms.map(r => r.available || '').sort()[0];
    return `<a class="rm-card" href="#home/${h.id}"><span class="rm-pic">${cover(h)}</span><span class="rm-body"><b class="rm-price">${rooms.length > 1 ? 'From ' : ''}${usd(low.rent)}<small>${per(low)}${low.period === 'week' ? ` · about ${usd(monthly(low))} a month` : ''}</small></b><strong>${esc(h.title)}</strong>
      <span class="rm-muted">${esc([h.area && h.area !== 'Other' ? h.area : '', h.city, h.zip].filter(Boolean).join(' · '))}</span>
      <span>${tag(plural(rooms.length, 'room') + ' open', 'gold')}${tag(!soon || soon <= today() ? 'Available now' : 'From ' + day(soon))}${h.utilities === 'All included' ? tag('Utilities included', 'green') : ''}${rooms.some(r => r.deposit === 0) ? tag('No deposit', 'green') : ''}${rooms.some(r => r.furnished) ? tag('Furnished') : ''}</span></span></a>`;
  }
  let map = null;
  function drawFind() {
    const c = S.data.choices, f = S.f;
    root.innerHTML = `<section class="rm-hero"><h1>Rooms for rent in Las Vegas, simple and free</h1><p>Private rooms in shared homes across the Las Vegas Valley. No fees and no sign-up needed.</p>
      <div><a class="rm-btn gold" href="#post">Post a room</a> <a class="rm-btn line" href="#mates">Find a roommate</a></div></section>
      <ol class="rm-steps"><li><b>Find a room</b> Compare the price, what is included and the move-in date.</li><li><b>Message the owner</b> Just your name and email. Your details stay private.</li><li><b>See it and move in</b> You agree on the terms with each other. We charge nothing.</li></ol>
      <form class="rm-filters" id="rmF">
        ${field('Keyword', `<input name="q" value="${esc(f.q)}" placeholder="Pool, UNLV, 89148">`)}
        ${field('City', `<select name="city">${opts(c.city, f.city, 'Any city')}</select>`)}
        ${field('Area', `<select name="area">${opts(c.area, f.area, 'Any area')}</select>`)}
        ${field('Most rent a month', `<input name="max" inputmode="numeric" value="${esc(f.max)}" placeholder="900">`)}
        ${field('Move in by', `<input name="by" type="date" value="${esc(f.by)}">`)}
        ${field('Bathroom', `<select name="bath">${opts(c.bath, f.bath, 'Any')}</select>`)}
        <label class="rm-tick"><input type="checkbox" name="util"${f.util ? ' checked' : ''}> Utilities included</label>
        <label class="rm-tick"><input type="checkbox" name="nodep"${f.nodep ? ' checked' : ''}> No deposit</label>
        <label class="rm-tick"><input type="checkbox" name="pets"${f.pets ? ' checked' : ''}> I have a pet</label>
        <label class="rm-tick"><input type="checkbox" name="furnished"${f.furnished ? ' checked' : ''}> Furnished</label>
      </form>
      <div class="rm-bar"><span id="rmCount" role="status"></span><span class="rm-seg"><button type="button" data-v="list">List</button><button type="button" data-v="map">Map</button></span></div><div id="rmOut"></div>`;
    const form = $('#rmF');
    form.addEventListener('submit', e => e.preventDefault());
    form.addEventListener('input', () => { for (const el of form.elements) if (el.name) f[el.name] = el.type === 'checkbox' ? el.checked : el.name === 'max' ? el.value.replace(/\D/g, '') : el.value.trim(); results(); });
    $$('[data-v]').forEach(b => b.onclick = () => { S.view = b.dataset.v; results(); });
    results();
  }
  function results() {
    const list = hits(), out = $('#rmOut');
    if (map) { map.remove(); map = null; }
    $$('[data-v]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === S.view));
    $('#rmCount').textContent = plural(list.length, 'home') + ' with open rooms';
    if (!list.length) {
      const none = !S.data.homes.length;
      out.innerHTML = `<div class="rm-empty"><h2>${none ? 'No rooms posted yet' : 'No rooms match'}</h2><p>${none ? 'Have a room to rent? Yours can be the first.' : 'Try a higher rent, a later date or another area.'}</p>${none ? '<a class="rm-btn" href="#post">Post a room</a>' : '<button class="rm-btn" type="button" id="rmClear">Clear filters</button>'}</div>`;
      const b = $('#rmClear'); if (b) b.onclick = () => { S.f = { q: '', city: '', area: '', max: '', by: '', bath: '', pets: false, furnished: false, util: false, nodep: false }; drawFind(); };
      return;
    }
    if (S.view === 'list') { out.innerHTML = `<div class="rm-grid">${list.map(card).join('')}</div>`; return; }
    const pins = list.filter(x => x.h.lat != null);
    out.innerHTML = `<p class="rm-muted">Pins show the general area, not the address.${pins.length < list.length ? ` ${plural(list.length - pins.length, 'home')} without a pin ${list.length - pins.length === 1 ? 'is' : 'are'} only in the list.` : ''}</p><div id="rmMap" class="rm-map"></div>`;
    map = makeMap('rmMap'); if (!map) return;
    pins.forEach(({ h, rooms }) => L.marker([h.lat, h.lng], { icon: L.divIcon({ className: 'rm-pin', html: usd(Math.min(...rooms.map(monthly))) + '/mo', iconSize: null }), title: h.title }).addTo(map)
      .bindPopup(`<b>${esc(h.title)}</b><br>${plural(rooms.length, 'room')} open<br><a href="#home/${h.id}">See the rooms</a>`));
    if (pins.length) map.fitBounds(pins.map(p => [p.h.lat, p.h.lng]), { padding: [40, 40], maxZoom: 13 });
  }
  function makeMap(id) {
    if (!window.L) { document.getElementById(id).textContent = 'The map could not load.'; return null; }
    const m = L.map(id).setView([36.13, -115.16], 10);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap contributors' }).addTo(m);
    return m;
  }

  /* ---------- One home ---------- */
  function drawHome(id) {
    const h = S.data.homes.find(x => x.id === id);
    if (!h) { root.innerHTML = '<div class="rm-empty"><h2>This home is no longer listed</h2><p>The rooms may be rented.</p><a class="rm-btn" href="#find">See other rooms</a></div>'; return; }
    const facts = [['Home', h.homeType], ['Bedrooms', h.bedrooms], ['People living there now', h.people], ['Utilities', h.utilities], ['Smoking', h.smoking], ['Pets', h.pets], ['Shortest stay', h.minMonths === 1 ? '1 month (31 days or more)' : h.minMonths + ' months'], ['Posted by', `${h.posterName}, ${h.poster === 'Owner' ? 'owner' : 'current tenant'}`]].filter(x => x[1] != null && x[1] !== '');
    root.innerHTML = `<a class="rm-back" href="#find">‹ All rooms</a><h1>${esc(h.title)}</h1><p class="rm-muted">${esc([h.area && h.area !== 'Other' ? h.area : '', h.city, 'NV ' + h.zip].filter(Boolean).join(' · '))}</p>
      ${h.photos.length ? `<div class="rm-photos">${h.photos.map((p, i) => `<img src="${pic(p)}" alt="Photo ${i + 1} of the home">`).join('')}</div>` : ''}
      <div class="rm-two"><div><h2>Rooms</h2>${h.rooms.map(r => `<div class="rm-room${r.status === 'Rented' ? ' off' : ''}"><div><strong>${esc(r.name)}</strong><span>${[r.size, r.bath, r.furnished ? 'Furnished' : 'Unfurnished', r.status === 'Rented' ? '' : !r.available || r.available <= today() ? 'Available now' : 'From ' + day(r.available), r.deposit === 0 ? 'No deposit' : r.deposit ? usd(r.deposit) + ' deposit' : '', r.period === 'week' ? 'about ' + usd(monthly(r)) + ' a month' : ''].filter(Boolean).map(esc).join(' · ')}</span></div><b>${r.status === 'Rented' ? 'Rented' : usd(r.rent) + `<small>${per(r)}</small>`}</b></div>`).join('')}
        ${h.description ? `<h2>About the home</h2><p>${br(h.description)}</p>` : ''}${h.features.length ? `<p>${h.features.map(x => tag(x)).join('')}</p>` : ''}${h.rules ? `<h2>House rules</h2><p>${br(h.rules)}</p>` : ''}
        <h2>Details</h2><dl class="rm-dl">${facts.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl></div>
      <aside class="rm-side"><h2>Message ${esc(h.posterName)}</h2>${messageForm('Hi, is the room still available? I would like to move in around…')}<button type="button" class="rm-link" id="rmReport">Report this post</button></aside></div>`;
    wireMessage('home', h.id); wireReport('home', h.id);
  }
  const messageForm = ph => `<form id="rmMsg"><textarea name="body" rows="5" maxlength="2000" required aria-label="Your message" placeholder="${esc(ph)}"></textarea><button class="rm-btn">Send message</button><small class="rm-muted">Your email and phone stay private unless you share them. We read a conversation only if one of you reports it.</small></form>`;
  function wireMessage(kind, ref) {
    const f = $('#rmMsg'); if (!f) return;
    f.onsubmit = async e => { e.preventDefault(); if (!await identify()) return; const r = await go($('button', f), 'message.start', { kind, ref, body: f.body.value }, 'Message sent.'); if (r.ok) location.hash = 'messages/' + r.thread; };
  }
  function wireReport(kind, ref) {
    const b = $('#rmReport'); if (!b) return;
    b.onclick = () => {
      const box = document.createElement('form'); box.className = 'rm-report';
      box.innerHTML = `${field('What is wrong?', `<select name="reason">${opts(S.data.choices.report, '', 'Choose')}</select>`)}${field('Details (optional)', '<textarea name="details" rows="3" maxlength="1000"></textarea>')}<button class="rm-btn">Send report</button>`;
      b.replaceWith(box);
      box.onsubmit = async e => { e.preventDefault(); if (!await identify()) return; const r = await go($('button', box), 'report', { kind, ref, reason: box.reason.value, details: box.details.value }); if (r.ok) box.innerHTML = '<p>Thank you. We will look at it.</p>'; };
    };
  }

  /* ---------- Roommates ---------- */
  const mateFacts = m => [m.sleep, m.tidy, m.guests ? 'Guests: ' + m.guests.toLowerCase() : '', m.homeWork, m.smoking, m.pets].filter(Boolean);
  async function drawMates() {
    if (!S.data.user) { root.innerHTML = '<h1>Find a roommate</h1>' + signIn('see roommates'); return; }
    const d = await api('/mates'); if (!d.ok) return fail(d);
    root.innerHTML = `<div class="rm-bar"><h1>Find a roommate</h1><a class="rm-btn" href="#profile">${d.profile ? 'Edit my profile' : 'Create my profile'}</a></div>
      ${d.profile ? `<p class="rm-muted">Sorted by how well your answers fit.${d.profile.status === 'Pending' ? ' Your own profile is waiting for review, so others can’t see it yet.' : ''}</p>` : '<p>Create a profile to see how well each person fits you, and so they can find you.</p>'}
      ${d.mates.length ? `<div class="rm-grid">${d.mates.map(m => `<article class="rm-card mate"><span class="rm-body"><span class="rm-bar"><strong>${esc(m.name)}</strong>${m.match ? `<b class="rm-match">${m.match.score}% fit</b>` : ''}</span><b class="rm-price">Up to ${usd(m.budget)}<small>/month</small></b>
        <span class="rm-muted">${esc([m.areas.slice(0, 3).join(', ') || 'Any area', m.moveIn ? 'from ' + day(m.moveIn) : 'flexible date'].join(' · '))}</span>${m.about ? `<p>${br(m.about)}</p>` : ''}<span>${mateFacts(m).map(x => tag(x)).join('')}</span>
        ${m.match && m.match.why.length ? `<small>Fits: ${esc(m.match.why.join(', '))}</small>` : ''}${m.match && m.match.differ.length ? `<small class="rm-muted">Talk about: ${esc(m.match.differ.join(', ').toLowerCase())}</small>` : ''}
        <button class="rm-btn" type="button" data-write="${m.id}">Message ${esc(m.name)}</button></span></article>`).join('')}</div>` : '<div class="rm-empty"><h2>No roommate profiles yet</h2><p>Add yours, so the next person can find you.</p></div>'}`;
    $$('[data-write]').forEach(b => b.onclick = () => {
      const box = document.createElement('div'), id = b.dataset.write; $$('#rmMsg').forEach(x => x.closest('div').remove()); $$('[data-write]').forEach(x => { x.hidden = false; });
      box.innerHTML = messageForm('Hi, I am also looking for a place around…') + '<button type="button" class="rm-link" id="rmReport">Report this profile</button>'; b.after(box); b.hidden = true;
      wireMessage('mate', id); wireReport('mate', id); $('textarea', box).focus();
    });
  }
  async function drawProfile() {
    const d = S.data.user ? await api('/mine') : { ok: true }; if (!d.ok) return fail(d);
    const m = d.profile || { name: S.data.user ? S.data.user.name : '', areas: [] }, c = S.data.choices, sel = (n, l, v) => `<select name="${n}">${opts(l, v, 'Choose')}</select>`;
    root.innerHTML = `<a class="rm-back" href="#mates">‹ Roommates</a><h1>My roommate profile</h1><p class="rm-muted">Only people who confirmed their email see it. We check each profile before it goes live.</p><form class="rm-form" id="rmP">
      <div class="rm-cols">${field('First name', `<input name="name" required maxlength="30" value="${esc(m.name)}">`)}${field('Most rent a month', `<input name="budget" required inputmode="numeric" value="${esc(m.budget || '')}" placeholder="900">`)}
      ${field('Move-in date', `<input type="date" name="moveIn" value="${esc(m.moveIn || '')}">`)}${field('How many months?', `<input name="months" inputmode="numeric" value="${esc(m.months || '')}" placeholder="12">`)}</div>
      <fieldset><legend>Areas you like</legend>${checks('areas', c.area.filter(x => x !== 'Other'), m.areas)}</fieldset>
      <div class="rm-cols">${field('Sleep', sel('sleep', c.sleep, m.sleep))}${field('Tidiness', sel('tidy', c.tidy, m.tidy))}${field('Guests over', sel('guests', c.guests, m.guests))}${field('Work', sel('homeWork', c.homeWork, m.homeWork))}${field('Smoking', sel('smoking', c.mySmoking, m.smoking))}${field('Pets', sel('pets', c.myPets, m.pets))}</div>
      ${field('About you', `<textarea name="about" rows="5" maxlength="1500">${esc(m.about || '')}</textarea>`, 'Daily routine, hobbies, what makes a good home. Leave out your phone, email and workplace address.')}
      <label class="rm-tick"><input type="checkbox" name="adult" required${d.profile ? ' checked' : ''}> I am 18 or older</label><button class="rm-btn">Send for review</button></form>`;
    const f = $('#rmP');
    f.onsubmit = async e => { e.preventDefault(); if (!await identify()) return; const v = Object.fromEntries(new FormData(f)); const r = await go($('button', f), 'mate.save', { ...v, areas: $$('[name=areas]:checked', f).map(x => x.value), adult: f.adult.checked }, 'Sent. We will email you when it is live.'); if (r.ok) location.hash = 'mine'; };
  }

  /* ---------- Post a room ---------- */
  function roomRow(r = {}) {
    const c = S.data.choices;
    return `<div class="rm-roomrow" data-id="${esc(r.id || '')}" data-status="${esc(r.status || 'Available')}"><div class="rm-cols">${field('Room name', `<input data-k="name" maxlength="60" value="${esc(r.name || '')}" placeholder="Upstairs room">`)}${field('Rent', `<input data-k="rent" inputmode="numeric" value="${esc(r.rent || '')}" placeholder="850">`)}${field('Paid', `<select data-k="period"><option value="month">Monthly</option><option value="week"${r.period === 'week' ? ' selected' : ''}>Weekly</option></select>`)}${field('Deposit', `<input data-k="deposit" inputmode="numeric" value="${esc(r.deposit == null ? '' : r.deposit)}" placeholder="0">`, '0 means no deposit')}${field('Available from', `<input data-k="available" type="date" value="${esc(r.available || '')}">`)}${field('Bathroom', `<select data-k="bath">${opts(c.bath, r.bath, 'Choose')}</select>`)}${field('Size', `<select data-k="size">${opts(c.size, r.size, 'Choose')}</select>`)}</div>
      <div class="rm-bar"><label class="rm-tick"><input type="checkbox" data-k="furnished"${r.furnished ? ' checked' : ''}> Furnished</label><button type="button" class="rm-link" data-rm>Remove room</button></div></div>`;
  }
  async function drawPost(id) {
    if (id && !S.data.user) { root.innerHTML = '<h1>Edit your post</h1>' + signIn('edit your post'); return; }
    let h = { features: [], rooms: [{}], photos: [], minMonths: 1 };
    if (id) { const d = await api('/mine'); if (!d.ok) return fail(d); h = d.homes.find(x => x.id === id); if (!h) { location.hash = 'mine'; return; } }
    const c = S.data.choices, sel = (n, l, v, b = 'Choose') => `<select name="${n}">${opts(l, v, b)}</select>`;
    root.innerHTML = `<h1>${id ? 'Edit your post' : 'Post a room'}</h1><p class="rm-muted">Free, with no sign-up. We check each post before it goes live${id ? ', so a changed post is hidden until we approve it' : ''}.</p><form class="rm-form" id="rmH" novalidate>
      <fieldset><legend>You are the…</legend><div class="rm-checks"><label><input type="radio" name="poster" value="Owner"${h.poster === 'Owner' ? ' checked' : ''}> Owner</label><label><input type="radio" name="poster" value="Tenant"${h.poster === 'Tenant' ? ' checked' : ''}> Tenant with a spare room</label></div></fieldset>
      <h2>The home</h2>${field('Title', `<input name="title" maxlength="90" value="${esc(h.title || '')}" placeholder="Two rooms near Green Valley Ranch">`)}
      <div class="rm-cols">${field('Street address', `<input name="address" maxlength="160" autocomplete="street-address" value="${esc(h.address || '')}">`, 'Private. Visitors see only the area and ZIP code.')}${field('City', sel('city', c.city, h.city))}${field('ZIP code', `<input name="zip" inputmode="numeric" maxlength="5" value="${esc(h.zip || '')}">`)}${field('Area', sel('area', c.area, h.area))}${field('Utilities', sel('utilities', c.utilities, h.utilities))}</div>
      <h2>Rooms</h2><div id="rmRooms">${h.rooms.map(roomRow).join('')}</div><button type="button" class="rm-btn line dark" id="rmAdd">+ Add room</button>
      <h2>Photos</h2>${S.data.photos ? `<div class="rm-thumbs" id="rmThumbs"></div><label class="rm-btn line dark">+ Add photos<input type="file" id="rmFiles" accept="image/*" multiple hidden></label><small class="rm-muted">Up to 12.</small>` : '<p class="rm-muted">Photos can’t be added right now. You can post without them.</p>'}
      <details class="rm-more"${id ? ' open' : ''}><summary>More details (optional)</summary><div class="rm-cols">${field('Home type', sel('homeType', c.homeType, h.homeType))}${field('Bedrooms in the home', `<input name="bedrooms" inputmode="numeric" value="${esc(h.bedrooms || '')}">`)}${field('People living there now', `<input name="people" inputmode="numeric" value="${esc(h.people == null ? '' : h.people)}">`)}${field('Smoking', sel('smoking', c.smoking, h.smoking))}${field('Pets', sel('pets', c.pets, h.pets))}${field('Shortest stay, in months', `<input name="minMonths" inputmode="numeric" value="${esc(h.minMonths || 1)}">`, 'Stays must be 31 days or more.')}</div>
      <fieldset><legend>What the home has</legend>${checks('features', c.features, h.features)}</fieldset>
      ${field('About the home', `<textarea name="description" rows="5" maxlength="3000">${esc(h.description || '')}</textarea>`, 'Describe the home, not who you want living there. Fair housing law limits statements about preferred tenants.')}
      ${field('House rules', `<textarea name="rules" rows="3" maxlength="1500">${esc(h.rules || '')}</textarea>`)}
      <div class="rm-f"><span>Map pin (optional)</span><small>Tap the map near the home. Visitors see a rounded spot, about half a mile off.</small><div id="rmPick" class="rm-map small"></div><button type="button" class="rm-link" id="rmNoPin">Remove pin</button></div>
      </details>
      <label class="rm-tick"><input type="checkbox" name="allowed"> <span id="rmAllow"></span></label><button class="rm-btn" id="rmSave">Send for review</button></form>`;
    const f = $('#rmH'), files = []; let pin = h.lat != null ? [h.lat, h.lng] : null, mark = null, savedId = id || '';
    let photos = h.photos.slice();
    const allow = () => { $('#rmAllow').textContent = f.poster.value === 'Tenant' ? 'My lease or landlord allows me to rent out this room, for 31 days or more' : 'I own this home or may rent it out, for 31 days or more'; }; allow();
    f.addEventListener('change', allow);
    const m = makeMap('rmPick');
    if (m) { const put = () => { if (mark) mark.remove(); mark = pin ? L.circleMarker(pin, { radius: 10, color: '#0a1830', fillColor: '#c9a24e', fillOpacity: 1 }).addTo(m) : null; }; if (pin) m.setView(pin, 13); put(); m.on('click', e => { pin = [e.latlng.lat, e.latlng.lng]; put(); }); $('#rmNoPin').onclick = () => { pin = null; put(); }; }
    $('#rmAdd').onclick = () => { if ($$('.rm-roomrow').length >= 12) return toast('Add at most 12 rooms.', true); $('#rmRooms').insertAdjacentHTML('beforeend', roomRow()); };
    $('#rmRooms').onclick = e => { if (!e.target.matches('[data-rm]')) return; if ($$('.rm-roomrow').length < 2) return toast('Keep at least one room.', true); e.target.closest('.rm-roomrow').remove(); };
    const thumbs = () => {
      const t = $('#rmThumbs'); if (!t) return;
      t.innerHTML = photos.map((p, i) => `<span><img src="${pic(p)}" alt="Photo ${i + 1}"><button type="button" data-old="${esc(p)}" aria-label="Remove photo ${i + 1}">×</button></span>`).join('') + files.map((x, i) => `<span><img src="${x.url}" alt="New photo ${i + 1}"><button type="button" data-new="${i}" aria-label="Remove new photo ${i + 1}">×</button></span>`).join('');
      $$('[data-new]', t).forEach(b => b.onclick = () => { URL.revokeObjectURL(files[+b.dataset.new].url); files.splice(+b.dataset.new, 1); thumbs(); });
      $$('[data-old]', t).forEach(b => b.onclick = async () => { const r = await go(b, 'home.photoDelete', { id: savedId, photo: b.dataset.old }); if (r.ok) { photos = photos.filter(x => x !== b.dataset.old); thumbs(); } });
    }; thumbs();
    const pickFiles = $('#rmFiles');
    if (pickFiles) pickFiles.onchange = async () => {
      for (const file of [...pickFiles.files]) {
        if (photos.length + files.length >= 12) { toast('Add at most 12 photos.', true); break; }
        try { const blob = await shrink(file); files.push({ blob, url: URL.createObjectURL(blob) }); } catch { toast(file.name + ' could not be read. Try a JPEG or PNG.', true); }
      }
      pickFiles.value = ''; thumbs();
    };
    f.onsubmit = async e => {
      e.preventDefault();
      const v = Object.fromEntries(new FormData(f)), btn = $('#rmSave');
      const rows = $$('.rm-roomrow'), rooms = rows.map(el => ({ id: el.dataset.id, status: el.dataset.status, ...Object.fromEntries($$('[data-k]', el).map(x => [x.dataset.k, x.type === 'checkbox' ? x.checked : x.value])) }));
      if (!await identify()) return;
      const r = await go(btn, 'home.save', { ...v, id: savedId, features: $$('[name=features]:checked', f).map(x => x.value), allowed: f.allowed.checked, lat: pin ? pin[0] : null, lng: pin ? pin[1] : null, rooms });
      if (!r.ok) return;
      savedId = r.id;   // if a photo fails below, trying again updates this post instead of making a second one
      btn.disabled = true;
      while (files.length) {
        btn.textContent = `Uploading photos (${files.length} left)…`;
        const u = await api('/photo?home=' + encodeURIComponent(savedId), { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: files[0].blob });
        if (!u.ok) { btn.disabled = false; btn.textContent = 'Try the photos again'; thumbs(); return toast('Your post is saved, but a photo did not upload: ' + u.error, true); }
        photos.push(u.id); URL.revokeObjectURL(files.shift().url);
      }
      toast('Sent. We will email you when it is live.'); location.hash = 'mine';
    };
  }
  /* Smaller copy of a photo (at most 1600 px). Redrawing it also drops the location a phone saves in the file. */
  async function shrink(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image(); img.src = url; await img.decode();
      const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
      for (const q of [0.82, 0.65, 0.45]) { const b = await new Promise(r => c.toBlob(r, 'image/jpeg', q)); if (b && b.size <= 1400000) return b; }
      throw new Error('too large');
    } finally { URL.revokeObjectURL(url); }
  }

  /* ---------- My posts ---------- */
  const STATE = { Pending: 'Waiting for review', Live: 'Live', Paused: 'Paused', Rejected: 'Needs a change' };
  const stateTag = x => tag(x.stale ? 'Hidden: confirm it is still open' : STATE[x.status], x.stale || x.status === 'Rejected' ? 'red' : x.status === 'Live' ? 'green' : 'gold');
  const controls = x => (x.stale ? '<button class="rm-btn" data-op="confirm">Still available</button>' : '') + (x.status === 'Live' ? '<button class="rm-btn line dark" data-op="pause">Pause</button>' : x.status === 'Paused' ? '<button class="rm-btn line dark" data-op="resume">Show again</button>' : '');
  async function drawMine() {
    if (!S.data.user) { root.innerHTML = '<h1>My posts</h1>' + signIn('see your posts'); return; }
    const d = await api('/mine'); if (!d.ok) return fail(d);
    root.innerHTML = `<div class="rm-bar"><h1>My posts</h1><a class="rm-btn" href="#post">Post a room</a></div>
      ${d.homes.length ? d.homes.map(h => `<article class="rm-mine" data-home="${h.id}"><div class="rm-bar"><strong>${esc(h.title)}</strong>${stateTag(h)}</div>${h.reviewNote ? `<p class="rm-note">${esc(h.reviewNote)}</p>` : ''}
        ${h.rooms.map(r => `<div class="rm-room"><div><strong>${esc(r.name)}</strong><span>${usd(r.rent)} a ${r.period}</span></div><button type="button" class="rm-link" data-room="${esc(r.id)}" data-to="${r.status === 'Rented' ? 'Available' : 'Rented'}">${r.status === 'Rented' ? 'Rented · mark open' : 'Mark rented'}</button></div>`).join('')}
        <div class="rm-acts"><a class="rm-btn line dark" href="#post/${h.id}">Edit</a>${controls(h)}<button type="button" class="rm-link red" data-del>Delete</button></div></article>`).join('') : '<div class="rm-empty"><h2>You have no room posts</h2><p>Posting is free.</p></div>'}
      <h2>My roommate profile</h2>${d.profile ? `<article class="rm-mine" data-mate><div class="rm-bar"><strong>${esc(d.profile.name)}, up to ${usd(d.profile.budget)} a month</strong>${stateTag(d.profile)}</div>${d.profile.reviewNote ? `<p class="rm-note">${esc(d.profile.reviewNote)}</p>` : ''}<div class="rm-acts"><a class="rm-btn line dark" href="#profile">Edit</a>${controls(d.profile)}<button type="button" class="rm-link red" data-del>Delete</button></div></article>` : '<p>None yet. <a href="#profile">Create one</a> to find a roommate.</p>'}${S.data.user.guest ? '<p class="rm-muted">This browser remembers you for 180 days. <button type="button" class="rm-link" id="rmLeave">Forget me on this device</button></p>' : ''}`;
    if ($('#rmLeave')) $('#rmLeave').onclick = async e => { const r = await go(e.target, 'guest.leave', {}, 'Done. Your posts stay up. Confirm your email again to manage them.'); if (r.ok) { await load(); location.hash = 'find'; } };
    const redo = async r => { if (r.ok) { await load(); route(); } };
    $$('.rm-mine').forEach(el => {
      const id = el.dataset.home;
      $$('[data-op]', el).forEach(b => b.onclick = async () => redo(await go(b, id ? 'home.status' : 'mate.status', { id, op: b.dataset.op })));
      $$('[data-room]', el).forEach(b => b.onclick = async () => redo(await go(b, 'home.room', { id, room: b.dataset.room, status: b.dataset.to })));
      $('[data-del]', el).onclick = async e => { if (confirm(id ? 'Delete this post and its photos? This can’t be undone.' : 'Delete your roommate profile? This can’t be undone.')) redo(await go(e.target, id ? 'home.delete' : 'mate.status', { id, op: 'delete' }, 'Deleted.')); };
    });
  }

  /* ---------- Messages ---------- */
  async function drawMessages(id) {
    if (!S.data.user) { root.innerHTML = '<h1>Messages</h1>' + signIn('read your messages'); return; }
    if (!id) {
      const d = await api('/threads'); if (!d.ok) return fail(d);
      root.innerHTML = '<h1>Messages</h1>' + (d.threads.length ? d.threads.map(t => `<a class="rm-thread${t.unread ? ' new' : ''}" href="#messages/${esc(t.id)}"><span><strong>${esc(t.name)}</strong> · ${esc(t.about)}<small>${esc(t.last)}</small></span><time>${esc(when(t.lastAt))}${t.unread ? ' ' + tag(t.unread + ' new', 'gold') : ''}</time></a>`).join('') : '<div class="rm-empty"><h2>No messages yet</h2><p>Message someone from a room or roommate post.</p></div>');
      return;
    }
    const d = await api('/thread?id=' + encodeURIComponent(id)); if (!d.ok) return fail(d);
    root.innerHTML = `<a class="rm-back" href="#${d.readOnly ? 'admin' : 'messages'}">‹ Back</a><h1>${esc(d.readOnly ? 'Reported conversation' : d.name)}</h1><p class="rm-muted">${esc(d.about)}</p>
      <div class="rm-chat">${d.messages.map(m => `<div class="${m.mine ? 'me' : ''}"><p>${br(m.body)}</p><small>${esc(m.name)} · ${esc(when(m.at))}</small></div>`).join('')}</div>
      ${d.readOnly ? '' : `<form id="rmReply" class="rm-form"><textarea name="body" rows="3" maxlength="2000" required aria-label="Your reply" placeholder="Write a reply"></textarea><button class="rm-btn">Send</button></form><p class="rm-muted">Don’t send money before you see the home and sign an agreement.</p><div class="rm-acts"><button type="button" class="rm-link" id="rmReport">Report</button><button type="button" class="rm-link red" id="rmBlock">Block ${esc(d.name)}</button></div>`}`;
    if (d.readOnly) return;
    load().then(() => drawNav('messages'));
    const f = $('#rmReply'); f.onsubmit = async e => { e.preventDefault(); const r = await go($('button', f), 'message.send', { id, body: f.body.value }); if (r.ok) drawMessages(id); };
    wireReport('thread', id);
    $('#rmBlock').onclick = async e => { if (confirm(`Block ${d.name}? You won’t see or get their messages.`)) { const r = await go(e.target, 'message.block', { id }, 'Blocked.'); if (r.ok) location.hash = 'messages'; } };
  }

  /* ---------- Admin review ---------- */
  async function drawAdmin() {
    if (!S.data.user || !S.data.user.admin) { location.hash = 'find'; return; }
    const d = await api('/admin'); if (!d.ok) return fail(d);
    const who = u => `<p class="rm-muted">${esc(u.name)} · <a href="mailto:${esc(u.email)}">${esc(u.email)}</a>${u.phone ? ' · ' + esc(u.phone) : ''}</p>`;
    const flags = x => x.flags.length ? `<div class="rm-note"><b>Check the wording:</b> ${esc(x.flags.join('; '))}</div>` : '';
    const acts = (x, kind) => `<div class="rm-acts" data-id="${esc(x.id)}" data-kind="${kind}" data-seen="${esc(x.seen)}" data-user="${x.user.id}">${x.status !== 'Live' && x.status !== 'Paused' ? '<button class="rm-btn" data-do="approve">Approve</button>' : ''}${x.status !== 'Rejected' ? `<button class="rm-btn line dark" data-do="reject">${x.status === 'Pending' ? 'Ask for a change' : 'Take down'}</button>` : ''}<button class="rm-link red" data-do="ban">Block this person</button></div>`;
    const home = h => `<article class="rm-mine"><div class="rm-bar"><strong>${esc(h.id)} · ${esc(h.title)}</strong>${stateTag(h)}</div>${who(h.user)}${flags(h)}<p><b>${esc(h.poster)}</b> · ${esc(h.address)}, ${esc(h.city)} ${esc(h.zip)} · shortest stay ${plural(h.minMonths, 'month')}</p>
      <p>${h.rooms.map(r => `${esc(r.name)}: ${usd(r.rent)} a ${r.period}${r.status === 'Rented' ? ' (rented)' : ''}`).join('<br>')}</p>${h.description ? `<p>${br(h.description)}</p>` : ''}${h.rules ? `<p><b>Rules:</b> ${br(h.rules)}</p>` : ''}${h.photos.length ? `<div class="rm-thumbs">${h.photos.map(p => `<a href="${pic(p)}" target="_blank" rel="noopener"><img src="${pic(p)}" alt="Photo" loading="lazy"></a>`).join('')}</div>` : ''}${acts(h, 'home')}</article>`;
    const mate = m => `<article class="rm-mine"><div class="rm-bar"><strong>${esc(m.id)} · ${esc(m.name)}</strong>${stateTag(m)}</div>${who(m.user)}${flags(m)}<p>Up to ${usd(m.budget)} · ${esc(m.areas.join(', ') || 'Any area')}</p>${m.about ? `<p>${br(m.about)}</p>` : ''}<p>${mateFacts(m).map(x => tag(x)).join('')}</p>${acts(m, 'mate')}</article>`;
    const wait = [...d.homes.filter(x => x.status === 'Pending').map(home), ...d.mates.filter(x => x.status === 'Pending').map(mate)], rest = [...d.homes.filter(x => x.status !== 'Pending').map(home), ...d.mates.filter(x => x.status !== 'Pending').map(mate)];
    root.innerHTML = `<h1>Rooms review</h1><h2>Waiting (${wait.length})</h2>${wait.join('') || '<p>Nothing is waiting.</p>'}
      <h2>Reports (${d.reports.length})</h2>${d.reports.map(r => `<article class="rm-mine"><strong>${esc(r.reason)}</strong><p class="rm-muted">${esc(r.kind === 'thread' ? 'Conversation' : r.ref)} · by ${esc(r.byName || 'someone')} · ${esc(when(r.at))}</p>${r.details ? `<p>${br(r.details)}</p>` : ''}<div class="rm-acts">${r.kind === 'thread' ? `<a class="rm-btn line dark" href="#messages/${esc(r.ref)}">Read conversation</a>` : ''}<button class="rm-btn line dark" data-close="${esc(r.id)}">Close report</button></div></article>`).join('') || '<p>No open reports.</p>'}
      <details><summary>All other posts (${rest.length})</summary>${rest.join('')}</details>
      <details><summary>Blocked people (${d.banned.length})</summary>${d.banned.map(b => `<p>${esc(b.name)} · ${esc(b.email)} <button class="rm-link" data-unban="${b.id}">Unblock</button></p>`).join('')}</details>`;
    const redo = async r => { if (r.ok) { await load(); route(); } };
    $$('[data-do]').forEach(b => b.onclick = async () => {
      const x = b.closest('[data-id]').dataset, op = b.dataset.do;
      if (op === 'ban') { if (confirm('Block this person from Rooms & Roommates? Their posts are hidden and they can’t send messages.')) redo(await go(b, 'admin.ban', { userId: x.user, on: true }, 'Blocked.')); return; }
      const note = op === 'reject' ? prompt('What should they change? They will see this.') : ''; if (note === null) return;
      redo(await go(b, 'admin.review', { id: x.id, kind: x.kind, seen: x.seen, op, note }, op === 'approve' ? 'Live now.' : 'Sent to the poster.'));
    });
    $$('[data-close]').forEach(b => b.onclick = async () => redo(await go(b, 'admin.closeReport', { id: b.dataset.close })));
    $$('[data-unban]').forEach(b => b.onclick = async () => redo(await go(b, 'admin.ban', { userId: b.dataset.unban, on: false }, 'Unblocked.')));
  }

  const fail = d => { root.innerHTML = `<div class="rm-empty"><h2>That did not load</h2><p>${esc(d.error || 'Please try again.')}</p><button class="rm-btn" type="button" id="rmAgain">Try again</button></div>`; $('#rmAgain').onclick = start; };
  let turn = 0;
  async function route() {
    const mine = ++turn, [page, id] = (location.hash.slice(1) || 'find').split('/');
    if (map) { map.remove(); map = null; }
    drawNav({ home: 'find', profile: 'mates' }[page] || page);
    const draw = { find: drawFind, home: drawHome, mates: drawMates, profile: drawProfile, post: drawPost, mine: drawMine, messages: drawMessages, admin: drawAdmin }[page] || drawFind;
    await draw(id ? decodeURIComponent(id) : undefined);
    if (mine === turn) window.scrollTo(0, 0); else route();   // another page was opened while this one loaded
  }
  async function start() { const d = await load(); if (!d.ok) return fail(d); await route(); }
  window.addEventListener('hashchange', async () => { if (!S.data) return; if (/^#?(find|home)/.test(location.hash.slice(1)) || !location.hash) await load(); route(); });
  /* Back from signing in on another tab. */
  window.addEventListener('focus', async () => { if (S.data && !S.data.user) { await load(); if (S.data.user) route(); } });
  start();
})();
