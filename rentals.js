/**
 * Turnkey rentals: active listings that already have a tenant / lease in place.
 *
 * Runs with every Trestle scan (the daily 6 AM feed pull, and Pull live feed now):
 *  1. Trestle fields: OccupantType = Tenant, LeaseExpiration, TotalActualRent, ExistingLeaseType.
 *  2. Rules that read Public Remarks and Agent Remarks for wording like "tenant occupied",
 *     "leased until 6/30/2027", "rented at $2,650/mo"; and wording that rules a listing out
 *     ("delivered vacant", "tenant moving out").
 *  3. AI (Cloudflare Workers AI, when the AI binding is on and the setting is Yes) reads the
 *     remarks of likely listings and returns: leased?, monthly rent, lease end, confidence.
 *     A listing's remarks are only sent to the AI again when they change.
 * Agent Remarks are used to detect only and are never sent to the public site.
 * Investor figures (rent per sq ft, yields, GRM) are worked out from rent, price, size, taxes and HOA.
 */
import { readFlags, audit, recordErrors, phrasePattern } from './assumable-automation.js';

export const RENTALS_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS rental_listings (
    listing_key TEXT PRIMARY KEY, mls_number TEXT, address TEXT, city TEXT, mls_status TEXT,
    list_price REAL, living_area REAL, beds INTEGER, baths REAL, tax_annual REAL, hoa_monthly REAL,
    source TEXT, confidence TEXT, matched_snippet TEXT,
    rent_detected REAL, rent_source TEXT, rent_override REAL, lease_end TEXT, lease_end_override TEXT,
    lease_term TEXT, tenant_pays TEXT, occupant_type TEXT,
    ai_checked_hash TEXT, ai_result TEXT, ai_error TEXT,
    remarks_hash TEXT, review_status TEXT NOT NULL DEFAULT 'New', reviewed_by TEXT, reviewed_at TEXT, notes TEXT,
    first_detected_at TEXT NOT NULL, last_checked_at TEXT NOT NULL)`
];
export const RENTALS_RESET_TABLES = ['rental_listings'];
export const RENTAL_FEED_FIELDS = ['OccupantType', 'LeaseExpiration', 'LeaseTerm', 'TotalActualRent', 'LeaseAmount', 'LeaseAmountFrequency',
  'ExistingLeaseType', 'TenantPays', 'LivingArea', 'BedroomsTotal', 'BathroomsTotalInteger', 'TaxAnnualAmount', 'AssociationFee', 'AssociationFeeFrequency'];
export const DEFAULT_AI_MODELS = ['@cf/google/gemma-4-26b-a4b-it', '@cf/zai-org/glm-4.7-flash', '@cf/meta/llama-3.1-8b-instruct'];

const ACTIVE = new Set(['Active', 'Coming Soon', 'Active Under Contract']);
const POSTED = new Set(['Posted', 'Posted automatically']);
const AI_PER_RUN = 40;
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const s = (v, n = 500) => v == null ? '' : String(v).slice(0, n);
const num = v => v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v);

/* ---------- Investor figures (same maths on the public page) ---------- */
export function rentalMetrics({ rent, price, sqft, taxAnnual, hoaMonthly, leaseEnd }, today = new Date()) {
  const r2 = x => x == null || !isFinite(x) ? null : Math.round(x * 100) / 100;
  if (!rent) return { annualRent: null, rentPerSqft: null, pricePerSqft: price && sqft ? r2(price / sqft) : null, grossYield: null, rentToPrice: null, grm: null, netYield: null, monthsLeft: null };
  const annual = rent * 12;
  let monthsLeft = null;
  if (leaseEnd && /^\d{4}-\d{2}-\d{2}$/.test(leaseEnd)) {
    const end = new Date(leaseEnd + 'T12:00:00Z');
    monthsLeft = Math.max(0, Math.round((end - today) / (30.44 * 864e5)));
  }
  return {
    annualRent: r2(annual),
    rentPerSqft: sqft ? r2(rent / sqft) : null,
    pricePerSqft: price && sqft ? r2(price / sqft) : null,
    grossYield: price ? r2(annual / price * 100) : null,
    rentToPrice: price ? r2(rent / price * 100) : null,
    grm: r2(price ? price / annual : null),
    netYield: price ? r2((annual - (taxAnnual || 0) - (hoaMonthly || 0) * 12) / price * 100) : null,
    monthsLeft
  };
}

/* ---------- Rules ---------- */
const POSITIVE = [
  /\btenant[- ]occupied\b/i, /\boccupied by (?:a |the )?tenants?\b/i, /\bcurrently (?:leased|rented|tenant[- ]occupied)\b/i,
  /\b(?:is|are) (?:currently )?(?:leased|rented)\b/i, /\blease(?:d)? (?:in place|through|thru|until|till|ends?|expires?|expiring|expiration)\b/i,
  /\btenants? (?:in place|pays?|paying|on (?:a |the )?lease|ha(?:s|ve) (?:a )?lease|would (?:like|love) to stay|wants? to stay)\b/i,
  /\b(?:rented|leased) (?:at|for) \$/i, /\bmonth[- ]to[- ]month (?:tenant|lease)\b/i, /\b(?:existing|current|long[- ]term|great|good) tenants?\b/i,
  /\bturn[- ]?key rental\b/i, /\bcurrent rent\b/i, /\bin[- ]place (?:tenant|lease|rent)\b/i, /\bdo not disturb (?:the )?(?:tenants?|occupants?)\b/i,
  /\bsold (?:with|subject to) (?:the )?(?:tenant|lease)\b/i, /\bcash[- ]flowing\b/i
];
/* Rules a listing out: it will be vacant, it is owner occupied, or it is a lease listing. */
const NEGATIVE = [
  /\b(?:delivered|deliver|will be|to be) vacant\b/i, /\bvacant (?:at|upon|on) (?:close|closing|coe)\b/i, /\bowner[- ]occupied\b/i,
  /\blease (?:has )?(?:expired|ended)\b/i, /\bno tenants?\b/i, /\brent[- ]to[- ]own\b/i, /\bfor lease\b/i, /\bpreviously (?:rented|leased)\b/i
];
/* Mixed signals: a tenant now, but leaving. Kept for review with Low confidence. */
const LEAVING = [/\btenants? (?:will |is |are )?(?:vacate|vacating|moving out|leaving|move out)\b/i];
const MAYBE = /\b(tenant|leased?|rent(?:ed|al|s)?|occupied|occupant|income)\b/i;
const RENT_RES = [
  /(?:rent(?:ed|s|al)?|leased|lease|paying|pays)[^$.]{0,30}\$\s?([\d,]{3,6}(?:\.\d{2})?)/i,
  /\$\s?([\d,]{3,6}(?:\.\d{2})?)\s*(?:\/\s*mo(?:nth)?\b|per\s+month|a\s+month|monthly|\/\s*m\b|pm\b)/i
];
const DATE_RE = /(?:lease|leased|rented|tenant|occupied)[^.]{0,40}?(?:through|thru|until|till|ends?|expires?|expiring|expiration|exp\.?|to)\s*:?\s*((?:\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})|(?:\d{1,2}[\/\-]\d{4})|(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(?:\d{1,2},?\s+)?\d{4}))/i;
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };

export function toIsoDate(t) {
  const v = String(t || '').trim();
  if (!v) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  let m = v.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (m) { let y = +m[3]; if (y < 100) y += 2000; return `${y}-${String(m[1]).padStart(2, '0')}-${String(m[2]).padStart(2, '0')}`; }
  m = v.match(/^(\d{1,2})[\/\-](\d{4})$/);
  if (m) { const y = +m[2], mo = +m[1]; const last = new Date(Date.UTC(y, mo, 0)).getUTCDate(); return `${y}-${String(mo).padStart(2, '0')}-${last}`; }
  m = v.match(/^([a-z]+)\.?\s+(?:(\d{1,2}),?\s+)?(\d{4})$/i);
  if (m && MONTHS[m[1].slice(0, 4).toLowerCase()] || (m && MONTHS[m[1].slice(0, 3).toLowerCase()])) {
    const mo = MONTHS[m[1].slice(0, 4).toLowerCase()] || MONTHS[m[1].slice(0, 3).toLowerCase()], y = +m[3];
    const d = m[2] ? +m[2] : new Date(Date.UTC(y, mo, 0)).getUTCDate();
    return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  return '';
}
function snippet(text, idx, len) {
  const a = Math.max(0, idx - 70), b = Math.min(text.length, idx + len + 70);
  return (a ? '…' : '') + text.slice(a, b) + (b < text.length ? '…' : '');
}
function rentFrom(text) {
  for (const re of RENT_RES) {
    const m = re.exec(text);
    if (m) { const v = Number(m[1].replace(/,/g, '')); if (v >= 400 && v <= 50000) return v; }
  }
  return null;
}

/** Rules only. Returns null when nothing points to a tenant or lease. flags supplies the Configuration phrase lists. */
export function detectRental(l, flags) {
  const fields = [];
  if (/tenant/i.test(l.occupantType)) fields.push('Occupant type: Tenant');
  if (l.leaseExpiration) fields.push('Lease expiration: ' + l.leaseExpiration);
  if (l.totalActualRent) fields.push('Total actual rent: $' + l.totalActualRent);
  if (l.existingLeaseType) fields.push('Existing lease: ' + l.existingLeaseType);
  const pub = l.pub.replace(/\s+/g, ' '), agent = l.agent.replace(/\s+/g, ' ');
  const scan = (text, list) => { for (const re of list) { const m = re.exec(text); if (m) return { m, text }; } return null; };
  const extra = (text, re) => { if (!re) return null; const m = re.exec(text); return m ? { m, text } : null; };
  const posExtra = phrasePattern(flags && flags.rentals_match), negExtra = phrasePattern(flags && flags.rentals_block);
  const posPub = scan(pub, POSITIVE) || extra(pub, posExtra), posAgent = scan(agent, POSITIVE) || extra(agent, posExtra);
  const neg = scan(pub, NEGATIVE) || scan(agent, NEGATIVE) || extra(pub, negExtra) || extra(agent, negExtra), leaving = scan(pub, LEAVING) || scan(agent, LEAVING);
  const vacantField = /vacant|owner/i.test(l.occupantType);
  const rent = num(l.totalActualRent) || (fields.length && /month/i.test(l.leaseAmountFrequency || 'month') ? num(l.leaseAmount) : null);
  const textRent = rentFrom(pub) || rentFrom(agent);
  const dm = DATE_RE.exec(pub) || DATE_RE.exec(agent);
  const out = {
    rent: rent || textRent, rentSource: rent ? 'Trestle fields' : textRent ? (rentFrom(pub) ? 'Public remarks' : 'Agent remarks') : '',
    leaseEnd: toIsoDate(l.leaseExpiration) || (dm ? toIsoDate(dm[1]) : ''), maybe: MAYBE.test(pub + ' ' + agent)
  };
  if (fields.length && /tenant/i.test(l.occupantType)) return { ...out, source: 'Trestle fields', confidence: 'High', snippet: fields.join(' · ') };
  // The MLS says owner-occupied or vacant: only remarks that clearly say otherwise are kept, for review.
  if (vacantField) {
    const hit = posPub || posAgent;
    return hit && !neg && !leaving ? { ...out, source: posPub ? 'Public remarks' : 'Agent remarks', confidence: 'Low', snippet: snippet(hit.text, hit.m.index, hit.m[0].length) + ' (MLS occupant type: ' + l.occupantType + ')' } : null;
  }
  if (neg) return fields.length ? { ...out, source: 'Trestle fields', confidence: 'Low', snippet: fields.join(' · ') + ' (remarks say: "' + neg.m[0] + '")' } : null;
  if ((posPub || posAgent) && !leaving) {
    const hit = posPub || posAgent;
    return { ...out, source: posPub ? 'Public remarks' : 'Agent remarks', confidence: fields.length || (posPub && posAgent) || out.rent ? 'High' : 'Medium', snippet: snippet(hit.text, hit.m.index, hit.m[0].length) };
  }
  if (posPub || posAgent) {
    const hit = posPub || posAgent;
    return { ...out, source: posPub ? 'Public remarks' : 'Agent remarks', confidence: 'Low', snippet: snippet(hit.text, hit.m.index, hit.m[0].length) + ' (also says: "' + leaving.m[0] + '")' };
  }
  if (fields.length) return { ...out, source: 'Trestle fields', confidence: 'Medium', snippet: fields.join(' · ') };
  return out.maybe ? { ...out, none: true } : null;
}

/* ---------- AI ---------- */
const AI_SYSTEM = 'You read US real estate MLS listing remarks for an investor search. Decide whether the property is being sold WITH a tenant or lease currently in place (a turnkey rental). '
  + 'A home that was rented before but will be delivered vacant is NOT leased. A home offered "for lease" is NOT leased. Answer with JSON only, no other text: '
  + '{"leased": true|false, "monthly_rent": number|null, "lease_end": "YYYY-MM-DD"|null, "confidence": "high"|"medium"|"low", "reason": "one short sentence"}';

export function aiText(res) {
  if (!res) return '';
  if (typeof res === 'string') return res;
  if (res.choices && res.choices[0] && res.choices[0].message) return String(res.choices[0].message.content || '');
  if (res.response != null) return typeof res.response === 'string' ? res.response : JSON.stringify(res.response);
  if (res.result && res.result.response) return String(res.result.response);
  return '';
}
export function parseAi(text) {
  const m = String(text || '').match(/\{[\s\S]*\}/);
  if (!m) throw new Error('The AI did not answer with JSON.');
  const j = JSON.parse(m[0]);
  const rent = num(String(j.monthly_rent ?? '').replace(/[$,]/g, ''));
  return {
    leased: j.leased === true || j.leased === 'true',
    rent: rent && rent >= 400 && rent <= 50000 ? rent : null,
    leaseEnd: toIsoDate(j.lease_end),
    confidence: ['high', 'medium', 'low'].includes(String(j.confidence).toLowerCase()) ? String(j.confidence).toLowerCase() : 'low',
    reason: s(j.reason, 300)
  };
}
async function askAi(env, flags, l) {
  const models = [String(flags.rentals_ai_model || '').trim(), ...DEFAULT_AI_MODELS].filter((v, i, a) => v && a.indexOf(v) === i);
  const user = `List price: $${l.price || '?'}\nOccupant type field: ${l.occupantType || 'not given'}\nLease expiration field: ${l.leaseExpiration || 'not given'}\n\nPUBLIC REMARKS:\n${l.pub || '(none)'}\n\nAGENT REMARKS:\n${l.agent || '(none)'}`;
  let last;
  for (const model of models) {
    try {
      const res = await env.AI.run(model, {
        messages: [{ role: 'system', content: AI_SYSTEM }, { role: 'user', content: user }],
        max_tokens: 300, temperature: 0, chat_template_kwargs: { enable_thinking: false }
      });
      return { model, ...parseAi(aiText(res)) };
    } catch (err) { last = err; }
  }
  throw new Error('AI check failed: ' + (last && last.message ? last.message : String(last)));
}

function hashText(t) { let h = 0x811c9dc5; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16); }

function clean(p) {
  const hoa = num(p.AssociationFee), freq = String(p.AssociationFeeFrequency || 'Monthly');
  return {
    key: s(p.ListingKey, 80).trim(), mls: s(p.ListingId, 80), address: s(p.UnparsedAddress, 300), city: s(p.City, 100), status: s(p.StandardStatus, 60),
    price: num(p.ListPrice), sqft: num(p.LivingArea), beds: num(p.BedroomsTotal), baths: num(p.BathroomsTotalInteger), tax: num(p.TaxAnnualAmount),
    hoa: hoa == null ? null : /annual|year/i.test(freq) ? hoa / 12 : /quarter/i.test(freq) ? hoa / 3 : hoa,
    pub: s(p.PublicRemarks, 10000), agent: s(p.PrivateRemarks, 10000),
    occupantType: s(p.OccupantType, 60), leaseExpiration: s(p.LeaseExpiration, 30), leaseTerm: s(p.LeaseTerm, 60),
    totalActualRent: num(p.TotalActualRent), leaseAmount: num(p.LeaseAmount), leaseAmountFrequency: s(p.LeaseAmountFrequency, 30),
    existingLeaseType: Array.isArray(p.ExistingLeaseType) ? p.ExistingLeaseType.join(', ') : s(p.ExistingLeaseType, 120),
    tenantPays: Array.isArray(p.TenantPays) ? p.TenantPays.join(', ') : s(p.TenantPays, 200)
  };
}

/** Scan feed listings for tenants and leases. Called by every assumable scan / feed pull. */
export async function scanRentals(env, listings, source) {
  const summary = { scanned: 0, found: 0, aiChecked: 0, updated: 0, errors: 0 };
  const errors = [];
  let flags;
  try {
    flags = await readFlags(env);
    const useAi = flags.rentals_ai === 'Yes' && !!(env.AI && env.AI.run);
    const rows = (await env.DB.prepare('SELECT * FROM rental_listings').all()).results;
    const existing = new Map(rows.map(r => [r.listing_key, r]));
    const now = new Date().toISOString();
    let aiLeft = AI_PER_RUN;
    for (const raw of Array.isArray(listings) ? listings : []) {
      const l = clean(raw || {});
      if (!l.key) continue;
      summary.scanned++;
      const row = existing.get(l.key), active = ACTIVE.has(l.status);
      try {
        if (!active) {
          if (row && row.review_status !== 'Off market') {
            await env.DB.prepare("UPDATE rental_listings SET review_status = 'Off market', mls_status = ?, last_checked_at = ? WHERE listing_key = ?").bind(l.status, now, l.key).run();
            summary.updated++;
          }
          continue;
        }
        const hash = hashText(l.pub + '\u0000' + l.agent + '\u0000' + l.occupantType + l.leaseExpiration + (l.totalActualRent || ''));
        let d = detectRental(l, flags);
        // AI: for listings the rules flagged or that mention tenants / leases / rent, when the remarks changed.
        let ai = null, aiError = null, aiHash = row ? row.ai_checked_hash : null;
        if (useAi && d && (!row || row.ai_checked_hash !== hash) && aiLeft > 0) {
          aiLeft--;
          try { ai = await askAi(env, flags, l); aiHash = hash; summary.aiChecked++; }
          catch (err) { aiError = err.message || String(err); }
        } else if (row && row.ai_result && row.ai_checked_hash === hash) {
          try { ai = JSON.parse(row.ai_result); } catch { ai = null; }
        }
        if (d && d.none) {
          if (ai && ai.leased && ai.confidence !== 'low') d = { source: 'AI', confidence: ai.confidence === 'high' ? 'High' : 'Medium', snippet: 'AI: ' + ai.reason, rent: ai.rent, rentSource: ai.rent ? 'AI' : '', leaseEnd: ai.leaseEnd };
          else d = null;
        } else if (d && ai) {
          if (!ai.leased && ai.confidence === 'high' && d.source !== 'Trestle fields') d.confidence = 'Low';
          if (ai.leased && d.confidence === 'Low' && ai.confidence !== 'low') d.confidence = 'Medium';
          if (!d.rent && ai.rent) { d.rent = ai.rent; d.rentSource = 'AI'; }
          if (!d.leaseEnd && ai.leaseEnd) d.leaseEnd = ai.leaseEnd;
        }
        const aiJson = ai ? JSON.stringify(ai) : (row ? row.ai_result : null);
        if (!d) {
          if (row && row.review_status !== 'Not a rental' && row.review_status !== 'Removed') {
            await env.DB.prepare("UPDATE rental_listings SET review_status = 'Removed', remarks_hash = ?, ai_checked_hash = ?, ai_result = ?, ai_error = ?, last_checked_at = ? WHERE listing_key = ?")
              .bind(hash, aiHash, aiJson, aiError, now, l.key).run();
            await audit(env, source, 'rental.removed', l.key, row.review_status, 'No longer mentions a tenant or lease');
            summary.updated++;
          }
          continue;
        }
        const autoPost = flags.rentals_review === 'No' && d.confidence === 'High' && d.source !== 'Agent remarks';
        if (!row) {
          await env.DB.prepare(`INSERT INTO rental_listings (listing_key, mls_number, address, city, mls_status, list_price, living_area, beds, baths, tax_annual, hoa_monthly,
              source, confidence, matched_snippet, rent_detected, rent_source, lease_end, lease_term, tenant_pays, occupant_type, ai_checked_hash, ai_result, ai_error,
              remarks_hash, review_status, reviewed_by, reviewed_at, first_detected_at, last_checked_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .bind(l.key, l.mls, l.address, l.city, l.status, l.price, l.sqft, l.beds, l.baths, l.tax, l.hoa, d.source, d.confidence, s(d.snippet, 600),
              d.rent, d.rentSource, d.leaseEnd || null, l.leaseTerm || null, l.tenantPays || null, l.occupantType || null, aiHash, aiJson, aiError,
              hash, autoPost ? 'Posted automatically' : 'New', autoPost ? 'Automatic' : null, autoPost ? now : null, now, now).run();
          await audit(env, source, 'rental.detected', l.key, null, d.source + ' · ' + d.confidence);
          summary.found++;
        } else {
          let status = row.review_status;
          if (status === 'Off market' || status === 'Removed') status = 'New';
          if (status === 'Not a rental' && row.remarks_hash !== hash) status = 'New';
          await env.DB.prepare(`UPDATE rental_listings SET mls_number = ?, address = ?, city = ?, mls_status = ?, list_price = ?, living_area = ?, beds = ?, baths = ?, tax_annual = ?, hoa_monthly = ?,
              source = ?, confidence = ?, matched_snippet = ?, rent_detected = ?, rent_source = ?, lease_end = ?, lease_term = ?, tenant_pays = ?, occupant_type = ?,
              ai_checked_hash = ?, ai_result = ?, ai_error = ?, remarks_hash = ?, review_status = ?, last_checked_at = ? WHERE listing_key = ?`)
            .bind(l.mls, l.address, l.city, l.status, l.price, l.sqft, l.beds, l.baths, l.tax, l.hoa, d.source, d.confidence, s(d.snippet, 600),
              d.rent, d.rentSource, d.leaseEnd || null, l.leaseTerm || null, l.tenantPays || null, l.occupantType || null, aiHash, aiJson, aiError, hash, status, now, l.key).run();
          if (status !== row.review_status) await audit(env, source, 'rental.status', l.key, row.review_status, status);
          summary.updated++;
        }
        if (aiError) errors.push({ automation: 'Turnkey rental AI check', listing: l.key, message: aiError });
      } catch (err) {
        errors.push({ automation: 'Turnkey rental detection', listing: l.key, message: err.message || String(err) });
      }
    }
  } catch (err) {
    errors.push({ automation: 'Turnkey rental detection', listing: null, message: err.message || String(err) });
  }
  summary.errors = errors.length;
  if (errors.length) await recordErrors(env, flags, errors);
  await env.DB.prepare("INSERT INTO settings (key, value, updated_by, updated_at) VALUES ('_rentals_last_run', ?, 'System', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
    .bind(JSON.stringify({ at: new Date().toISOString(), source, ...summary }), new Date().toISOString()).run().catch(() => {});
  return summary;
}

/* ---------- State ---------- */
const out = (r, admin) => {
  const rent = r.rent_override != null ? r.rent_override : r.rent_detected;
  const leaseEnd = r.lease_end_override || r.lease_end || '';
  let ai = null;
  try { ai = r.ai_result ? JSON.parse(r.ai_result) : null; } catch { ai = null; }
  const pub = { listingKey: r.listing_key, rent, leaseEnd, tenantPays: r.tenant_pays || '', taxAnnual: r.tax_annual, hoaMonthly: r.hoa_monthly };
  if (!admin) return pub;
  return { ...pub, mls: r.mls_number, address: r.address, city: r.city, mlsStatus: r.mls_status, price: r.list_price, sqft: r.living_area, beds: r.beds, baths: r.baths,
    source: r.source, confidence: r.confidence, snippet: r.matched_snippet, rentDetected: r.rent_detected, rentSource: r.rent_source, rentOverride: r.rent_override,
    leaseEndDetected: r.lease_end || '', leaseEndOverride: r.lease_end_override || '', leaseTerm: r.lease_term || '', occupantType: r.occupant_type || '',
    ai, aiError: r.ai_error || '', status: r.review_status, reviewedBy: r.reviewed_by, reviewedAt: r.reviewed_at, notes: r.notes || '',
    firstDetected: r.first_detected_at, lastChecked: r.last_checked_at,
    ...rentalMetrics({ rent, price: r.list_price, sqft: r.living_area, taxAnnual: r.tax_annual, hoaMonthly: r.hoa_monthly, leaseEnd }) };
};

export async function rentalsState(env, isAdmin) {
  const rows = (await env.DB.prepare('SELECT * FROM rental_listings ORDER BY first_detected_at DESC').all()).results;
  if (!isAdmin) return { rentals: rows.filter(r => POSTED.has(r.review_status)).map(r => out(r, false)) };
  const last = await env.DB.prepare("SELECT value FROM settings WHERE key = '_rentals_last_run'").first().catch(() => null);
  let lastRun = null;
  try { lastRun = last && last.value ? JSON.parse(last.value) : null; } catch { lastRun = null; }
  const flags = await readFlags(env);
  return { rentals: rows.map(r => out(r, true)), rentalScan: { lastRun, ai: flags.rentals_ai === 'Yes', aiAvailable: !!(env.AI && env.AI.run), review: flags.rentals_review === 'Yes' } };
}

/* ---------- Admin actions: rental.review (post, reject, reset) and rental.save (rent, lease end, notes) ---------- */
export async function rentalsAction(env, ctx, action, payload) {
  if (!/^rental\./.test(action)) return null;
  if (!ctx.admin) return json({ ok: false, error: 'Admins only.' }, 403);
  const who = ctx.user ? ctx.user.name : 'Admin', now = new Date().toISOString();
  const key = String(payload.key || '');
  const row = await env.DB.prepare('SELECT * FROM rental_listings WHERE listing_key = ?').bind(key).first();
  if (!row) return json({ ok: false, error: 'That listing is not in the turnkey rentals list.' }, 400);
  if (action === 'rental.review') {
    const op = payload.op, map = { post: 'Posted', reject: 'Not a rental', unpost: 'New' };
    if (!map[op]) return json({ ok: false, error: 'Unknown review action.' }, 400);
    if (op === 'post' && row.review_status === 'Off market') return json({ ok: false, error: 'That listing is off market.' }, 400);
    await env.DB.prepare('UPDATE rental_listings SET review_status = ?, reviewed_by = ?, reviewed_at = ? WHERE listing_key = ?').bind(map[op], who, now, key).run();
    await audit(env, who, 'rental.' + op, key, row.review_status, map[op]);
    return json({ ok: true });
  }
  if (action === 'rental.save') {
    const rentRaw = String(payload.rent ?? '').replace(/[$,\s]/g, '');
    let rent = null;
    if (rentRaw) { if (!/^\d{3,6}(\.\d{1,2})?$/.test(rentRaw) || +rentRaw < 100) return json({ ok: false, error: 'Monthly rent must be a dollar amount, like 2650.' }, 400); rent = +rentRaw; }
    const end = String(payload.leaseEnd || '').trim();
    if (end && (!/^\d{4}-\d{2}-\d{2}$/.test(end) || Number.isNaN(Date.parse(end + 'T00:00:00Z')))) return json({ ok: false, error: 'Enter a real lease end date.' }, 400);
    const notes = String(payload.notes || '').replace(/\r\n/g, '\n').trim().slice(0, 2000);
    await env.DB.prepare('UPDATE rental_listings SET rent_override = ?, lease_end_override = ?, notes = ? WHERE listing_key = ?')
      .bind(rent != null && rent !== row.rent_detected ? rent : null, end && end !== row.lease_end ? end : null, notes || null, key).run();
    await audit(env, who, 'rental.edit', key, null, (rent != null ? '$' + rent : 'detected rent') + (end ? ' · lease end ' + end : ''));
    return json({ ok: true });
  }
  return json({ ok: false, error: 'Unknown action.' }, 400);
}
