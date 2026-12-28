/**
 * Website menu builder (Admin → Website menu).
 *
 * The header menu and the mobile menu can be customised from the admin portal:
 * show or hide menus and items, rename them, reorder them, move items between
 * menus, and add new ones that open a site page, a community page or an outside link.
 *
 * The menu is stored as JSON in the settings table under the key "site_menu".
 * With no saved menu, the site shows the menu written in index.html (the default).
 * Everyone receives the saved menu (it is public, like the menu itself). Only admins can change it.
 */

export const MENU_KEY = 'site_menu';
const LIMITS = { menus: 12, items: 30, label: 60, kicker: 80, url: 500 };
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const text = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
const PAGE_RE = /^[a-z0-9-]{1,40}$/;
const URL_RE = /^(https?:\/\/[^\s"'<>]+|mailto:[^\s"'<>]+|tel:[+\d\s().-]+)$/i;

/** One link: a site page, a community page or an outside link. Returns { link } or { error }. */
function cleanLink(raw, where) {
  const type = raw && raw.type;
  if (type === 'page') {
    const page = text(raw.page, 40);
    if (!PAGE_RE.test(page)) return { error: where + ': choose a page.' };
    return { link: { type: 'page', page } };
  }
  if (type === 'area') {
    const area = text(raw.area, 60);
    if (!area) return { error: where + ': choose a city.' };
    return { link: { type: 'area', area } };
  }
  if (type === 'url') {
    const url = text(raw.url, LIMITS.url);
    if (!URL_RE.test(url)) return { error: where + ': enter a full web address starting with https:// (or mailto:/tel:).' };
    return { link: { type: 'url', url } };
  }
  return { error: where + ': choose where it goes.' };
}

/* The Rooms & Roommates menu (Dec 28, 2026): /rooms is its own page, so its items are web addresses. */
export const ROOMS_MENU = {
  id: 'm-rooms', label: 'Rooms', kicker: 'FREE ROOM RENTALS & ROOMMATES', link: { type: 'url', url: 'https://cherishhomesrealty.com/rooms' }, hidden: false,
  items: [['find', 'Find a room'], ['mates', 'Find a roommate'], ['post', 'Post a room (free)'], ['mine', 'My posts'], ['messages', 'My messages']]
    .map(([k, label]) => ({ id: 'i-rooms-' + k, label, link: { type: 'url', url: 'https://cherishhomesrealty.com/rooms#' + k }, hidden: false }))
};
/** Adds it, before About, to a menu that was saved without it and has no link to /rooms yet. */
export function withRooms(menu) {
  if (!menu || menu.rooms || !Array.isArray(menu.menus)) return menu;
  const linked = x => x && x.link && x.link.type === 'url' && /\/rooms\b/.test(x.link.url || '');
  if (menu.menus.some(m => linked(m) || (m.items || []).some(linked))) return menu;
  const at = menu.menus.findIndex(m => /^about/i.test(m.label || '')), menus = menu.menus.slice();
  menus.splice(at < 0 ? menus.length : at, 0, ROOMS_MENU);
  return { ...menu, menus };
}

/** Checks a whole menu sent by the admin. Returns { menu } or { error }. */
export function validateMenu(input) {
  const menus = input && Array.isArray(input.menus) ? input.menus : null;
  if (!menus) return { error: 'The menu was not sent correctly.' };
  if (!menus.length) return { error: 'Keep at least one menu.' };
  if (menus.length > LIMITS.menus) return { error: 'Use at most ' + LIMITS.menus + ' menus.' };
  const ids = new Set();
  const out = [];
  for (const [i, m] of menus.entries()) {
    const label = text(m && m.label, LIMITS.label);
    const where = 'Menu ' + (i + 1) + (label ? ' (' + label + ')' : '');
    if (!label) return { error: where + ': give it a name.' };
    const id = ID_RE.test(String(m.id || '')) ? String(m.id) : null;
    if (!id || ids.has(id)) return { error: where + ': it is missing an id. Reload and try again.' };
    ids.add(id);
    const link = cleanLink(m.link, where);
    if (link.error) return link;
    const items = Array.isArray(m.items) ? m.items : [];
    if (items.length > LIMITS.items) return { error: where + ': use at most ' + LIMITS.items + ' items.' };
    const cleanItems = [];
    for (const [j, it] of items.entries()) {
      const itemLabel = text(it && it.label, LIMITS.label);
      const itemWhere = where + ', item ' + (j + 1) + (itemLabel ? ' (' + itemLabel + ')' : '');
      if (!itemLabel) return { error: itemWhere + ': give it a name.' };
      const itemId = ID_RE.test(String(it.id || '')) ? String(it.id) : null;
      if (!itemId || ids.has(itemId)) return { error: itemWhere + ': it is missing an id. Reload and try again.' };
      ids.add(itemId);
      const itemLink = cleanLink(it.link, itemWhere);
      if (itemLink.error) return itemLink;
      cleanItems.push({ id: itemId, label: itemLabel, link: itemLink.link, hidden: !!it.hidden });
    }
    out.push({ id, label, kicker: text(m.kicker, LIMITS.kicker), link: link.link, hidden: !!m.hidden, items: cleanItems });
  }
  if (!out.some(m => !m.hidden)) return { error: 'Keep at least one menu visible.' };
  // Version 2 (Dec 25, 2026): saved after the Multiple Dwellings menu was added, so the page no longer adds it by itself.
  // Version 4 (Dec 27, 2026): saved after the menus were tidied (Mortgage Calculator menu, Multi-Family under Investors), so the page leaves the saved menu as it is.
  // rooms: saved after the Rooms menu was added (Dec 28, 2026), so readMenu no longer adds it. An admin can hide or delete it.
  return { menu: { version: 4, rooms: true, menus: out } };
}

async function readMenu(env) {
  const row = await env.DB.prepare('SELECT value, updated_by, updated_at FROM settings WHERE key = ?').bind(MENU_KEY).first();
  if (!row || !row.value) return null;
  try {
    const menu = JSON.parse(row.value);
    // Dec 26, 2026: the page was renamed Multi-Family Homes; menus saved with the old name show the new one.
    const rename = x => x && /^multiple dwellings$/i.test(String(x.label || '').trim()) ? { ...x, label: 'Multi-Family Homes' } : x;
    if (Array.isArray(menu.menus)) menu.menus = menu.menus.map(m => ({ ...rename(m), items: Array.isArray(m.items) ? m.items.map(rename) : m.items }));
    return { ...withRooms(menu), updatedBy: row.updated_by || null, updatedAt: row.updated_at || null };
  } catch { return null; }
}

/** Sent to every visitor: the saved menu, or null for the default menu in index.html. */
export async function menuState(env, origin) {
  const menu = await readMenu(env);
  // The Rooms links stay on the site being viewed (QA, or another agent's copy).
  const here = l => l && l.type === 'url' && origin ? { ...l, url: l.url.replace(/^https:\/\/(?:qa\.)?cherishhomesrealty\.com(?=\/rooms\b)/, origin) } : l;
  if (menu && Array.isArray(menu.menus)) menu.menus = menu.menus.map(m => ({ ...m, link: here(m.link), items: (m.items || []).map(i => ({ ...i, link: here(i.link) })) }));
  return { siteMenu: menu };
}

async function audit(env, actor, action, oldValue, newValue) {
  await env.DB.prepare('INSERT INTO audit_log (actor, action, target, old_value, new_value, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(actor, action, 'Website menu', oldValue, newValue, new Date().toISOString()).run();
}
const summary = menu => menu ? menu.menus.map(m => (m.hidden ? '(hidden) ' : '') + m.label + ' [' + m.items.filter(i => !i.hidden).length + '/' + m.items.length + ']').join(', ').slice(0, 2000) : 'Default menu';

/** Handles menu.save and menu.reset. Returns null for any other action. */
export async function menuAction(env, ctx, action, payload) {
  if (action !== 'menu.save' && action !== 'menu.reset') return null;
  if (!ctx.admin) return json({ ok: false, error: 'Admins only.' }, 403);
  const before = await readMenu(env);
  const who = ctx.user ? ctx.user.name : 'Admin';
  const now = new Date().toISOString();
  if (action === 'menu.reset') {
    await env.DB.prepare('DELETE FROM settings WHERE key = ?').bind(MENU_KEY).run();
    await audit(env, who, 'menu.reset', summary(before), 'Default menu');
    return json({ ok: true });
  }
  const checked = validateMenu(payload && payload.menu);
  if (checked.error) return json({ ok: false, error: checked.error }, 400);
  await env.DB.prepare('INSERT INTO settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at')
    .bind(MENU_KEY, JSON.stringify(checked.menu), who, now).run();
  await audit(env, who, 'menu.save', summary(before), summary(checked.menu));
  return json({ ok: true, menu: checked.menu });
}
