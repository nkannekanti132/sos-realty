/**
 * Cloudflare Worker for SOS Realty.
 * Serves the site through the ASSETS binding and stores our tables in D1.
 * Listing facts stay in the Trestle feed. This database stores everything we own.
 */
import { calcPdfRoute } from './calc-pdf.js';
import { taskImageRoute, TASK_IMAGE_SRC } from './task-images.js';
import { securityMigrate, secFlags, withSecurityHeaders, deviceCookie, checkSession, notMeRoute, sessionsAction, SECURITY_RESET_TABLES, turnstileOk, TURNSTILE_MSG, securityCleanup } from './security.js';
import { agreementsMigrate, agreementsRoute } from './agreements.js';
import { seoRoute, seoPaths, isIndexable } from './seo.js';
import { sitePage, featureHomes } from './site-pages.js';
import { ROOMS_SCHEMA, ROOMS_RESET_TABLES, roomsColumns, roomsApi, roomsPage, roomsForgetUser } from './rooms.js';
import { addColumn } from './db-columns.js';
import { AUTOMATION_SCHEMA, AUTOMATION_RESET_TABLES, scanListings, reviewAction, saveFlag, resetFlag, automationState,
  gmailConnectUrl, gmailCallback, backfillListingDates, listingHistory, priceChanges, gmailDisconnect, sendTestAlert, recordErrors, runScheduled, feedConfigured, scanConfigured, agentRemarks, reviewArchive, publicCatalog, refreshCatalogCache, onFeedScan, runFeedScanners, automationMigrate } from './assumable-automation.js';
import { APP_SECRETS } from './app-secrets.js';
import { recordIdsMigrate } from './record-ids.js';
import { submitInquiry } from './inquiries.js';
import { twofaMigrate } from './twofa.js';
import { buildBackup, saveBackup, listBackups, runBackups, restoreRows, backupSummary } from './backups.js';
import { dropdownsState, dropdownAction, getDropdowns, listValue } from './dropdowns.js';
import { audit as auditLog } from './assumable-automation.js';
import { isTestAccountKey, testAccountAction, testAccountEmails } from './test-accounts.js';
import { CLOSED_SCHEMA, CLOSED_RESET_TABLES, closedState, closedAction, closedMigrate } from './closed.js';
import { VENDORS_SCHEMA, VENDORS_RESET_TABLES, vendorsState, vendorsAction, vendorsMigrate } from './vendors.js';
import { PUSH_SCHEMA, pushAction, runPushSchedule } from './push.js';
import { SHOWINGS_SCHEMA, SHOWINGS_RESET_TABLES, showingsState, showingsAction, SHOWING_STAGES, OFFER_STATUSES } from './showings.js';
import { PARTNERS_SCHEMA, PARTNERS_RESET_TABLES, partnersState, partnersAction, PARTNER_STATES, LISTREPORTS_CHOICES, partnersMigrate } from './partners.js';
import { importRows } from './importer.js';
import { INVESTOR_SCHEMA, INVESTOR_RESET_TABLES, investorAccess, investorTeasers, investorAction, investorAdminState } from './investor.js';
import { RENTALS_SCHEMA, RENTALS_RESET_TABLES, rentalsState, rentalsAction, scanRentals } from './rentals.js';
import { LOAN_PAYMENTS_SCHEMA, LOAN_PAYMENTS_RESET_TABLES, loanPaymentsState, loanPaymentsAction } from './loan-payments.js';
import { PAYMENTS_SCHEMA, PAYMENTS_RESET_TABLES, paymentsState, paymentsAction } from './payments.js';
import { GREETINGS_SCHEMA, GREETINGS_RESET_TABLES, greetingsState, greetingsAction, runGreetings, sendTestEmail } from './greetings.js';
import { CLOSED_LOANS_SCHEMA, CLOSED_LOANS_RESET_TABLES, closedLoansState, closedLoansAction, closedLoansMigrate, LOAN_CHANNELS, COMP_PAID } from './closed-loans.js';
import { loadBrand, brandAsset, brandResponse, brandEmailBinding, brandAction } from './brand.js';
import { workAction } from './work-hours.js';
import { PLAN_SCHEMA, PLAN_RESET_TABLES, planApi, planPage } from './plan.js';
import { armAction, armMigrate, ARM_RESET_TABLES } from './arm-records.js';
import { LOST_LOANS_SCHEMA, LOST_LOANS_RESET_TABLES, lostLoansState, lostLoansAction, lostLoansMigrate } from './lost-loans.js';
import { BUILDER_RATES_SCHEMA, BUILDER_RATES_RESET_TABLES, builderRatesState, builderRatesAction, runBuilderRates } from './builder-rates.js';
import { QMI_SCHEMA, QMI_RESET_TABLES, qmiAction, runQmiTick } from './quick-moveins.js';
import { PAGE_ACCESS_SCHEMA, PAGE_ACCESS_RESET_TABLES, pageAccessState, pageAccessAction } from './page-access.js';
import { NEWSLETTER_SCHEMA, NEWSLETTER_RESET_TABLES, newsletterAction, newsletterRoute, runNewsletterTick } from './newsletter.js';
import { PRICE_REVIEW_SCHEMA, PRICE_REVIEW_RESET_TABLES, pricesAction, runPriceNightly } from './price-checks.js';
import { REFI_SCHEMA, REFI_RESET_TABLES, refiState, refiAction } from './refi.js';
import { DEALS_SCHEMA, DEALS_RESET_TABLES, dealsSeed, dealsState, dealsAction } from './deals.js';
import { menuState, menuAction } from './site-menu.js';
import { AUTH_SCHEMA, AUTH_RESET_TABLES, authMigrate, makeAuth, smsConfigured, sendCloudflareOtpEmail } from './auth.js';
import { inboxMigrate, emailToTask, tokenAction, inboxRoute, shareTaskRedirect } from './task-inbox.js';
import { CRM_SCHEMA, CRM_RESET_TABLES, crmMigrate, crmSeed, crmState, crmAction, captureLead, leadFromSignUp, syncClients, accountMatchAction } from './crm.js';

// Keys come from Cloudflare secrets first, then from app-secrets.js.
function withSecrets(env) {
  const out = Object.create(env);
  for (const [key, value] of Object.entries(APP_SECRETS)) {
    if (!env[key] && value) Object.defineProperty(out, key, { value, enumerable: true });
  }
  return out;
}
// Turnkey rentals scan the same Trestle listings as the assumable scan.
onFeedScan(async (env, listings, source) => ({ rentals: await scanRentals(env, listings, source) }));

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS assumable_data (
    unique_id TEXT PRIMARY KEY, listing_key TEXT UNIQUE NOT NULL, interest_rate REAL,
    remaining_balance REAL, down_payment_required REAL, rental_restrictions TEXT NOT NULL DEFAULT 'Not known',
    balance_loan_term INTEGER, non_va_buyers TEXT NOT NULL DEFAULT 'Not known', monthly_payment REAL)`,
  `CREATE TABLE IF NOT EXISTS custom_categories (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, icon TEXT, badge TEXT, note TEXT)`,
  `CREATE TABLE IF NOT EXISTS custom_fields (
    id TEXT PRIMARY KEY, category_id TEXT, name TEXT NOT NULL, type TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS custom_values (
    listing_key TEXT NOT NULL, field_id TEXT NOT NULL, value TEXT NOT NULL,
    PRIMARY KEY (listing_key, field_id))`,
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password_hash TEXT,
    role TEXT NOT NULL, phone TEXT, created_at TEXT NOT NULL,
    google_id TEXT, facebook_id TEXT, email_verified INTEGER NOT NULL DEFAULT 0, email_verified_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created_at TEXT NOT NULL)`,
  /* Sessions closed because the same admin account signed in somewhere else, so that page can say why. */
  `CREATE TABLE IF NOT EXISTS ended_sessions (
    id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, reason TEXT NOT NULL, ended_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS leads (
    id TEXT PRIMARY KEY, name TEXT, email TEXT, phone TEXT, intent TEXT, source TEXT, home TEXT,
    message TEXT, status TEXT NOT NULL DEFAULT 'New', submitted_at TEXT NOT NULL, sample INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS favorites (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, client_id TEXT, home_id INTEGER NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS saved_searches (
    id TEXT PRIMARY KEY, user_id INTEGER, client_id TEXT, payload TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS alerts (
    id TEXT PRIMARY KEY, user_id INTEGER, client_id TEXT, payload TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, payload TEXT, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY, task TEXT NOT NULL, owner TEXT, sub_owner TEXT, priority TEXT NOT NULL DEFAULT '3',
    frequency TEXT NOT NULL DEFAULT 'One-time', status TEXT NOT NULL DEFAULT 'Not started', due_date TEXT,
    category TEXT, lead_id TEXT, running_notes TEXT, next_task_id TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  // Deleted tasks are kept here for 30 days (whole row, running notes included) so they can be restored.
  `CREATE TABLE IF NOT EXISTS task_trash (id TEXT PRIMARY KEY, task TEXT, data TEXT NOT NULL, deleted_by TEXT, deleted_at TEXT NOT NULL)`,
  ...AUTOMATION_SCHEMA,
  ...AUTH_SCHEMA,
  ...PARTNERS_SCHEMA,
  ...VENDORS_SCHEMA,
  ...SHOWINGS_SCHEMA,
  ...PUSH_SCHEMA,
  ...QMI_SCHEMA,
  ...PAGE_ACCESS_SCHEMA,
  ...NEWSLETTER_SCHEMA,
  ...CRM_SCHEMA,
  ...DEALS_SCHEMA,
  ...CLOSED_SCHEMA,
  ...CLOSED_LOANS_SCHEMA,
  ...LOST_LOANS_SCHEMA,
  ...REFI_SCHEMA,
  ...PRICE_REVIEW_SCHEMA,
  ...BUILDER_RATES_SCHEMA,
  ...GREETINGS_SCHEMA,
  ...PAYMENTS_SCHEMA,
  ...LOAN_PAYMENTS_SCHEMA,
  ...RENTALS_SCHEMA,
  ...ROOMS_SCHEMA,
  ...PLAN_SCHEMA,
  ...INVESTOR_SCHEMA
];

// Mock data: one assumable listing, so the detection and review flow can be tested end to end.
// GLVAR24012 is also the only mock listing whose remarks mention an assumable loan (see data-source.js).
const ASSUMABLE = [
  ['AD-GLVAR24012','GLVAR24012',2.25,468000,null,'No',348]
];
const CATEGORIES = [['cat-verification','Verification','check','Verified','Shows on the public card when any field in this category is set.']];
const FIELDS = [
  ['fld-loan-program',null,'Loan program','text'],
  ['fld-loan-verified','cat-verification','Loan verified','yes_no'],
  ['fld-servicer','cat-verification','Servicer confirmed','yes_no'],
  ['fld-rate','cat-verification','Rate verified','yes_no'],
  ['fld-balance','cat-verification','Balance verified','yes_no'],
  ['fld-photos','cat-verification','Photos verified','yes_no']
];
const VALUES = [
  ['GLVAR24012','fld-loan-program','VA']
];
const USERS = [
  [1,'Janardhan Vangala','admin@sosrealty.demo','Admin@2026','admin','(702) 215-1838','2026-09-01T16:00:00Z'],
  [2,'Alex Morgan','buyer@sosrealty.demo','Buyer@2026','user','(702) 555-0142','2026-10-04T18:20:00Z'],
  [3,'Priya Natarajan','priya.n@example.com',null,'user','(702) 555-0175','2026-10-12T15:05:00Z'],
  [4,'Marcus Reed','marcus.reed@example.com',null,'user','(725) 555-0110','2026-10-19T21:40:00Z'],
  [5,'Dana Whitfield','dana.w@example.com',null,'user','','2026-10-28T17:12:00Z'],
  [6,'Luis Ortega','l.ortega@example.com',null,'user','(702) 555-0193','2026-11-03T14:30:00Z']
];
const LEADS = [
  ['L-1001','Priya Natarajan','priya.n@example.com','(702) 555-0175','tour','property-detail','The North Star','Can we see it Saturday? We have a VA certificate.','2026-11-08T16:22:00Z'],
  ['L-1002','Marcus Reed','marcus.reed@example.com','(725) 555-0110','buy','assumable','The Heritage House','Interested in assuming the 2.25% VA loan.','2026-11-07T19:03:00Z'],
  ['L-1003','Grace Kim','grace.kim@example.com','','sell','valuation','—','Henderson 4 bed, thinking of listing in spring.','2026-11-06T13:47:00Z'],
  ['L-1004','Dana Whitfield','dana.w@example.com','','info','search','The Desert Horizon','What is the equity gap on this one?','2026-11-04T22:15:00Z'],
  ['L-1005','Tom Becker','tbecker@example.com','(702) 555-0128','buy','community-detail','—','Relocating from Denver, Boulder City only.','2026-11-02T17:30:00Z'],
  ['L-1006','Luis Ortega','l.ortega@example.com','(702) 555-0193','tour','map','The Mesa Collection','FHA assumption — what credit score is needed?','2026-10-30T15:58:00Z']
];
// Priority 1 is the most urgent, 5 the least.
const TASK_PRIORITIES = ['1', '2', '3', '4', '5'];
const TASK_FREQUENCIES = ['One-time', 'Daily', 'Weekly', 'Semi-monthly', 'Monthly', 'Quarterly', 'Yearly'];
const TASK_STATUSES = ['Not started', 'In progress', 'Waiting', 'Done'];
const TASK_CATEGORIES = ['Personal Tasks', 'Loans', 'Homes', 'Both Home and Loan', 'Personal Finances', 'Website Tasks', 'Other'];
const TASKS = [
  ['T-1001','Call Priya about Saturday tour','Janardhan Vangala','','1','One-time','Not started','2026-11-28','Homes'],
  ['T-1002','Request VA assumption package from servicer','Janardhan Vangala','Loan officer','1','One-time','In progress','2026-12-02','Both Home and Loan'],
  ['T-1003','Review monthly budget','Neetha Vangala','Janardhan Vangala','3','Monthly','Not started','2026-12-01','Personal Finances'],
  ['T-1004','Check new assumable loans in the feed','Janardhan Vangala','','2','Weekly','Not started','2026-11-30','Loans']
];

function json(data, status = 200, cookies = []) {
  const headers = new Headers({ 'content-type': 'application/json; charset=utf-8' });
  cookies.forEach(c => headers.append('Set-Cookie', c));
  return new Response(JSON.stringify(data), { status, headers });
}
function cookie(request, name) {
  const raw = request.headers.get('cookie') || '';
  const match = raw.match(new RegExp('(?:^|; )' + name + '=([^;]+)'));
  return match ? decodeURIComponent(match[1]) : '';
}
function setCookie(name, value, maxAge, httpOnly, request) {
  const https = request && new URL(request.url).protocol === 'https:';
  const flags = (httpOnly ? 'HttpOnly; ' : '') + (https ? 'Secure; ' : '') + 'SameSite=Lax; Path=/; Max-Age=' + maxAge;
  return name + '=' + encodeURIComponent(value) + '; ' + flags;
}
async function hashPassword(password, saltBytes) {
  const salt = saltBytes || crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, key, 256);
  const saltB64 = btoa(String.fromCharCode(...salt));
  const hashB64 = btoa(String.fromCharCode(...new Uint8Array(bits)));
  return 'pbkdf2$' + saltB64 + '$' + hashB64;
}
async function checkPassword(password, stored) {
  if (!stored || !password) return false;
  const [, saltB64, hashB64] = String(stored).split('$');
  if (!saltB64 || !hashB64) return false;
  const salt = Uint8Array.from(atob(saltB64), c => c.charCodeAt(0));
  const next = await hashPassword(password, salt);
  return next === 'pbkdf2$' + saltB64 + '$' + hashB64;
}
function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    phone: row.phone || '',
    createdAt: row.created_at,
    emailVerified: !!row.email_verified,
    emailVerifiedAt: row.email_verified_at || null,
    phoneVerified: !!row.phone_verified,
    hasPassword: !!row.password_hash,
    adminLocked: row.adminLocked || null,
    twofaMethod: row.twofa_method || null,
    twofaEnabledAt: row.twofa_enabled_at || null,
    twofaBackupLeft: row.twofa_backup ? (() => { try { return JSON.parse(row.twofa_backup).length; } catch { return 0; } })() : 0,
    twofaRemindAfter: row.twofa_nudge_until || null,
    signInWith: [row.google_id ? 'Google' : '', row.facebook_id ? 'Facebook' : ''].filter(Boolean)
  };
}
// Columns added after a table first shipped. CREATE TABLE IF NOT EXISTS does not add them to an existing table.
const migratedDbs = new WeakSet();
async function migrate(env) {
  if (migratedDbs.has(env.DB)) return;
  await roomsColumns(env, addColumn);
  const cols = await env.DB.prepare('PRAGMA table_info(tasks)').all();
  if (!cols.results.some(c => c.name === 'sub_owner')) await addColumn(env, 'ALTER TABLE tasks ADD COLUMN sub_owner TEXT');
  if (!cols.results.some(c => c.name === 'description')) await addColumn(env, 'ALTER TABLE tasks ADD COLUMN description TEXT');
  // Running notes: a JSON list of { id, text, at, by, editedAt, editedBy }, oldest first.
  if (!cols.results.some(c => c.name === 'running_notes')) await addColumn(env, 'ALTER TABLE tasks ADD COLUMN running_notes TEXT');
  // Repeating tasks: the task made when this one was completed, so marking it Done twice never makes two.
  if (!cols.results.some(c => c.name === 'next_task_id')) await addColumn(env, 'ALTER TABLE tasks ADD COLUMN next_task_id TEXT');
  // Non-VA buyers accepted (Dec 2026): Yes / No / Not known, on every assumable loan.
  const adCols = (await env.DB.prepare('PRAGMA table_info(assumable_data)').all()).results;
  if (adCols.length && !adCols.some(c => c.name === 'non_va_buyers')) await addColumn(env, "ALTER TABLE assumable_data ADD COLUMN non_va_buyers TEXT NOT NULL DEFAULT 'Not known'");
  // The seller's actual monthly payment (PITI: principal, interest, taxes, insurance and any MI).
  if (adCols.length && !adCols.some(c => c.name === 'monthly_payment')) await addColumn(env, 'ALTER TABLE assumable_data ADD COLUMN monthly_payment REAL');
  await crmMigrate(env);
  await partnersMigrate(env).catch(e => console.log('partnersMigrate', e && e.message));
  await vendorsMigrate(env).catch(e => console.log('vendorsMigrate', e && e.message));
  await securityMigrate(env).catch(e => console.log('securityMigrate', e && e.message));
  await agreementsMigrate(env).catch(e => console.log('agreementsMigrate', e && e.message));
  await inboxMigrate(env).catch(e => console.log('inboxMigrate', e && e.message));
  await tasksContactMigrate(env);
  await closedLoansMigrate(env);
  await lostLoansMigrate(env);
  await armMigrate(env);
  await closedMigrate(env);
  await recordIdsMigrate(env);
  await authMigrate(env);
  await twofaMigrate(env);
  await automationMigrate(env);
  migratedDbs.add(env.DB);
}
async function ensure(env) {
  await env.DB.batch(SCHEMA.map(sql => env.DB.prepare(sql)));
  await migrate(env);
  const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first();
  if (count && count.n) return;
  const stmts = [];
  for (const row of ASSUMABLE) stmts.push(env.DB.prepare('INSERT INTO assumable_data (unique_id, listing_key, interest_rate, remaining_balance, down_payment_required, rental_restrictions, balance_loan_term) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(...row));
  for (const row of CATEGORIES) stmts.push(env.DB.prepare('INSERT INTO custom_categories (id, name, icon, badge, note) VALUES (?, ?, ?, ?, ?)').bind(...row));
  for (const row of FIELDS) stmts.push(env.DB.prepare('INSERT INTO custom_fields (id, category_id, name, type) VALUES (?, ?, ?, ?)').bind(...row));
  for (const row of VALUES) stmts.push(env.DB.prepare('INSERT INTO custom_values (listing_key, field_id, value) VALUES (?, ?, ?)').bind(...row));
  for (const row of USERS) {
    const hash = row[3] ? await hashPassword(row[3]) : null;
    stmts.push(env.DB.prepare('INSERT INTO users (id, name, email, password_hash, role, phone, created_at, email_verified, email_verified_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)').bind(row[0], row[1], row[2], hash, row[4], row[5], row[6], row[6]));
  }
  const seeded = new Date().toISOString();
  for (const row of TASKS) stmts.push(env.DB.prepare('INSERT INTO tasks (id, task, owner, sub_owner, priority, frequency, status, due_date, category, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(...row, seeded, seeded));
  for (const row of LEADS) stmts.push(env.DB.prepare("INSERT INTO leads (id, name, email, phone, intent, source, home, message, status, submitted_at, sample) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'New', ?, 1)").bind(...row));
  stmts.push(...crmSeed(env, seeded));
  stmts.push(...dealsSeed(env, seeded));
  if (stmts.length) await env.DB.batch(stmts);
}
async function currentUser(env, request) {
  const sid = cookie(request, 'sos_session');
  if (!sid) return null;
  // Security (Dec 30, 2026): admins are signed out after inactivity; with "Admins must use two-step sign-in" on,
  // an admin without it is treated as a regular user until it is set up (security.js).
  await securityMigrate(env).catch(() => {});
  const row = await env.DB.prepare('SELECT users.*, sessions.last_seen AS __last_seen, sessions.created_at AS __created_at, sessions.label AS __label FROM sessions JOIN users ON users.id = sessions.user_id WHERE sessions.id = ?').bind(sid).first()
    .catch(() => env.DB.prepare('SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id WHERE sessions.id = ?').bind(sid).first());
  return checkSession(env, sid, row, request);
}
async function readState(env, request) {
  const user = await currentUser(env, request);
  const client = cookie(request, 'sos_client');
  // QA issue CHR-02/15 (Dec 28, 2026): homes, searches and alerts saved on this browser before signing in move to the account.
  if (user && client) {
    await env.DB.batch(['favorites', 'saved_searches', 'alerts'].map(t => env.DB.prepare(`UPDATE ${t} SET user_id = ?, client_id = NULL WHERE client_id = ? AND user_id IS NULL`).bind(user.id, client))).catch(() => {});
    await env.DB.prepare('DELETE FROM favorites WHERE user_id = ? AND id NOT IN (SELECT MIN(id) FROM favorites WHERE user_id = ? GROUP BY home_id)').bind(user.id, user.id).run().catch(() => {});
  }
  const [assumable, categories, fields, values, users, leads, favorites, searches, alerts, events] = await Promise.all([
    env.DB.prepare('SELECT * FROM assumable_data').all(),
    env.DB.prepare('SELECT * FROM custom_categories').all(),
    env.DB.prepare('SELECT * FROM custom_fields').all(),
    env.DB.prepare('SELECT * FROM custom_values').all(),
    env.DB.prepare('SELECT id, name, email, role, phone, created_at, email_verified, email_verified_at FROM users ORDER BY id').all(),
    Promise.resolve(null),
    user
      ? env.DB.prepare('SELECT home_id FROM favorites WHERE user_id = ?').bind(user.id).all()
      : env.DB.prepare('SELECT home_id FROM favorites WHERE client_id = ? AND user_id IS NULL').bind(client).all(),
    user
      ? env.DB.prepare('SELECT * FROM saved_searches WHERE user_id = ? ORDER BY created_at DESC').bind(user.id).all()
      : env.DB.prepare('SELECT * FROM saved_searches WHERE client_id = ? AND user_id IS NULL ORDER BY created_at DESC').bind(client).all(),
    user
      ? env.DB.prepare('SELECT * FROM alerts WHERE user_id = ? ORDER BY created_at DESC').bind(user.id).all()
      : env.DB.prepare('SELECT * FROM alerts WHERE client_id = ? AND user_id IS NULL ORDER BY created_at DESC').bind(client).all(),
    env.DB.prepare('SELECT type, payload, created_at FROM events ORDER BY id DESC LIMIT 3000').all()
  ]);
  const isAdmin = !!user && user.role === 'admin';
  const tasks = isAdmin ? await env.DB.prepare('SELECT * FROM tasks ORDER BY due_date IS NULL, due_date, created_at').all() : { results: [] };
  const automation = await automationState(env, isAdmin);
  const crm = await crmState(env, isAdmin);
  const deals = await dealsState(env, isAdmin);
  const closedHomes = await closedState(env, isAdmin);
  const realtorPartners = await partnersState(env, isAdmin);
  const vendors = await vendorsState(env, isAdmin).catch(() => []);
  const showings = await showingsState(env, isAdmin, user).catch(() => []);
  const closedLoans = await closedLoansState(env, isAdmin);
  const lostLoans = await lostLoansState(env, isAdmin);
  const refi = await refiState(env, isAdmin).catch(() => null);
  const builderRates = await builderRatesState(env, isAdmin).catch(() => null);
  const pageAccess = await pageAccessState(env, user, isAdmin).catch(() => ({ myPages: [], userPages: null, shareablePages: null }));
  const dropdowns = isAdmin ? await dropdownsState(env) : null;
  // Admin menu order and section headings (Admin → Arrange menu), shared by all admins.
  let adminMenu = null;
  if (isAdmin) { try { const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'admin_menu'").first(); adminMenu = r ? JSON.parse(r.value) : null; } catch { adminMenu = null; } }
  // Contact screen layout (which panel sits where, and which are hidden), shared by all admins.
  let crmLayout = null;
  if (isAdmin) { try { const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'crm_layout'").first(); crmLayout = r ? JSON.parse(r.value) : null; } catch { crmLayout = null; } }
  // Admin Overview and CRM Dashboard layouts (Customize layout), shared by all admins.
  const layouts = {};
  if (isAdmin) { try { const rs = (await env.DB.prepare("SELECT key, value FROM settings WHERE key IN ('layout:overview','layout:crmdash')").all()).results || []; rs.forEach(r => { try { layouts[r.key.slice(7)] = JSON.parse(r.value); } catch {} }); } catch {} }
  // Recently deleted tasks (kept 30 days; older ones are cleared here) and task history from the audit log.
  let deletedTasks = [], taskAudit = [];
  if (isAdmin) { try { taskAudit = (await env.DB.prepare("SELECT actor, action, target, old_value, new_value, created_at FROM audit_log WHERE action LIKE 'task.%' ORDER BY id DESC LIMIT 1000").all()).results || []; } catch { taskAudit = []; } }
  if (isAdmin) { try {
    const cut = new Date(Date.now() - 30 * 864e5).toISOString();
    await env.DB.prepare('DELETE FROM task_trash WHERE deleted_at < ?').bind(cut).run();
    deletedTasks = ((await env.DB.prepare('SELECT id, task, data, deleted_by, deleted_at FROM task_trash ORDER BY deleted_at DESC LIMIT 200').all()).results || [])
      .map(r => { let d = {}; try { d = JSON.parse(r.data); } catch {} return { id: r.id, task: r.task, status: d.status || '', dueDate: d.due_date || '', owner: d.owner || '', category: d.category || '', deletedBy: r.deleted_by || '', deletedAt: r.deleted_at }; });
  } catch { deletedTasks = []; } }
  const greetings = await greetingsState(env, isAdmin);
  const closedPayments = await paymentsState(env, isAdmin);
  const loanPayments = await loanPaymentsState(env, isAdmin);
  const rentals = await rentalsState(env, isAdmin);
  const menu = await menuState(env, new URL(request.url).origin);
  const num = v => v == null ? null : Number(v);
  // Investor access: without a signed agreement, nothing that ties an assumable or rental deal to a listing is sent.
  const investor = await investorAccess(env, user, isAdmin);
  let assumableRows = assumable.results, valueRows = values.results, teasers = null;
  if (!investor.access) {
    const rentalKeys = await env.DB.prepare('SELECT listing_key FROM rental_listings').all().then(r => r.results.map(x => x.listing_key)).catch(() => []);
    const hidden = new Set([...assumableRows.map(r => r.listing_key), ...(automation.assumable_review || []).map(r => r.listing_key), ...rentalKeys]);
    assumableRows = [];
    valueRows = valueRows.filter(v => !hidden.has(v.listing_key));
    automation.assumable_review = [];
    rentals.rentals = [];
    teasers = await investorTeasers(env);
  } else if (isAdmin) {
    // The admin can preview the page the way visitors without the agreement see it.
    teasers = await investorTeasers(env).catch(() => null);
  }
  const investorAgreements = await investorAdminState(env, isAdmin);
  // License and ID numbers shown on the admin Overview.
  const AGENT_IDS = { realtorPublicId: '253612', stateLicense: 'S.0199103', licenseExpires: '2028-02-29' };
  const idsRow = isAdmin ? await env.DB.prepare("SELECT value FROM settings WHERE key = 'agent_ids'").first().catch(() => null) : null;
  let agentIds = null; if (isAdmin) { try { agentIds = { ...AGENT_IDS, ...(idsRow ? JSON.parse(idsRow.value) : {}) }; } catch { agentIds = AGENT_IDS; } }
  // Words added to the spelling dictionary (shared by everyone who signs in as admin).
  const spellRow = isAdmin ? await env.DB.prepare("SELECT value FROM settings WHERE key = 'spell_words'").first().catch(() => null) : null;
  let spellWords = []; try { spellWords = spellRow ? JSON.parse(spellRow.value) : []; } catch {}
  let sessionEnded = null;
  if (!user && cookie(request, 'sos_session')) {
    const e = await env.DB.prepare('SELECT reason, ended_at FROM ended_sessions WHERE id = ?').bind(cookie(request, 'sos_session')).first().catch(() => null);
    sessionEnded = e ? { reason: e.reason, at: e.ended_at } : { reason: 'expired', at: null };
  }
  return {
    mode: 'database',
    user: publicUser(user),
    sessionEnded,
    spellWords,
    agentIds,
    smsReady: smsConfigured(env),
    assumable_data: assumableRows.map(r => ({ unique_id: r.unique_id, listing_key: r.listing_key, interest_rate: num(r.interest_rate), remaining_balance: num(r.remaining_balance), down_payment_required: num(r.down_payment_required), rental_restrictions: r.rental_restrictions || 'Not known', balance_loan_term: num(r.balance_loan_term), non_va_buyers: r.non_va_buyers || 'Not known', monthly_payment: num(r.monthly_payment) })),
    custom_categories: categories.results,
    custom_fields: fields.results.map(r => ({ ...r, category_id: r.category_id || null })),
    custom_values: valueRows,
    // Other people's accounts are for admins only.
    users: (isAdmin ? users.results : []).map(r => ({ id: r.id, name: r.name, email: r.email, role: r.role, phone: r.phone || '', createdAt: r.created_at, emailVerified: !!r.email_verified, emailVerifiedAt: r.email_verified_at || null })),
    leads: crm.leads,
    crm: crm.crm,
    builderDeals: deals.deals,
    closedHomes,
    realtorPartners, vendors, showings, showingChoices: { stages: SHOWING_STAGES, offers: OFFER_STATUSES }, partnerChoices: { states: PARTNER_STATES, listReports: LISTREPORTS_CHOICES },
    closedLoans,
    lostLoans,
    refi,
    builderRates,
    myPages: pageAccess.myPages,
    userPages: pageAccess.userPages,
    shareablePages: pageAccess.shareablePages,
    dropdowns,
    adminMenu,
    crmLayout,
    deletedTasks,
    taskAudit,
    layouts,
    greetings,
    closedPayments,
    loanPayments,
    ...rentals,
    siteMenu: menu.siteMenu,
    investor: { gate: investor.gate, signedIn: investor.signedIn, agreed: investor.agreed, access: investor.access, version: investor.version, agreement: investor.agreement, signedAt: investor.signedAt, signedOldVersion: investor.signedOldVersion },
    investorTeasers: teasers,
    investorAgreements,
    dealTypes: deals.types,
    favorites: favorites.results.map(r => r.home_id),
    savedSearches: searches.results.map(r => ({ ...JSON.parse(r.payload), id: r.id, createdAt: r.created_at })),
    alerts: alerts.results.map(r => ({ ...JSON.parse(r.payload), id: r.id, active: !!r.active, createdAt: r.created_at })),
    events: events.results.map(r => ({ type: r.type, ...(r.payload ? JSON.parse(r.payload) : {}), at: r.created_at })).reverse(),
    tasks: tasks.results.map(taskOut),
    ...automation
  };
}
/* Leads and clients are one Contacts list, so a task links to one contact (lead_id) and the old free-text
   Client column goes. Runs once, only while that column still exists. Before it is dropped:
   1. a task with a Client name but no linked contact is linked to the one contact with that exact name;
   2. a Client name that matches no contact (or several) is kept at the top of the task's description
      as "Contact: <name>", so no text is lost.
   The counts are kept in settings under once_tasks_contact_2026_12_15. */
async function tasksContactMigrate(env) {
  const cols = (await env.DB.prepare('PRAGMA table_info(tasks)').all()).results.map(c => c.name);
  if (!cols.includes('client')) return;
  const now = new Date().toISOString();
  const nameSql = "lower(trim(COALESCE(NULLIF(trim(l.name), ''), trim(COALESCE(l.first_name, '') || ' ' || COALESCE(l.last_name, '')))))";
  const loose = "TRIM(COALESCE(client, '')) != '' AND (lead_id IS NULL OR lead_id = '')";
  const linked = await env.DB.prepare(`UPDATE tasks SET lead_id = (SELECT l.id FROM leads l WHERE ${nameSql} = lower(trim(tasks.client))), updated_at = ?
    WHERE ${loose} AND (SELECT COUNT(*) FROM leads l WHERE ${nameSql} = lower(trim(tasks.client))) = 1`).bind(now).run();
  const kept = await env.DB.prepare(`UPDATE tasks SET description = 'Contact: ' || TRIM(client) || CASE WHEN TRIM(COALESCE(description, '')) != '' THEN char(10) || char(10) || description ELSE '' END, updated_at = ?
    WHERE ${loose}`).bind(now).run();
  await env.DB.prepare('ALTER TABLE tasks DROP COLUMN client').run();
  const n = r => (r && r.meta && Number(r.meta.changes)) || 0;
  await env.DB.prepare('INSERT INTO settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO NOTHING')
    .bind('once_tasks_contact_2026_12_15', JSON.stringify({ linkedByName: n(linked), keptInDescription: n(kept) }), 'One-time update: task Client column removed', now).run();
}
/* Repeating (period) tasks. Every repeating task has a due date (today if none was given) and its name ends with
   the period that date falls in, after " — ":
     Daily "Dec 15, 2026" · Weekly "Week of Dec 14, 2026" (Monday) · Semi-monthly "Dec 1–15, 2026" / "Dec 16–31, 2026"
     Monthly "Dec 2026" · Quarterly "Q4 2026" · Yearly "2026"
   Marking one Done keeps it as the record for that period and creates the next one: same details and contact,
   status back to the first status, no running notes, due one period later (moved on past any periods already
   gone, so the new task is never overdue the day it is made). */
const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const PERIOD_SUFFIX = / — (?:(?:Week of )?[A-Z][a-z]{2} \d{1,2}(?:–\d{1,2})?, \d{4}|[A-Z][a-z]{2} \d{4}|Q[1-4] \d{4}|\d{4})$/;
const ymd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const isoDay = d => d.toISOString().slice(0, 10);
const monthEnd = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
const vegasDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());
export function taskPeriodLabel(freq, due) {
  if (!due || freq === 'One-time') return '';
  const d = ymd(due), y = d.getUTCFullYear(), m = d.getUTCMonth(), day = d.getUTCDate(), mon = MONTH_ABBR[m];
  if (freq === 'Daily') return `${mon} ${day}, ${y}`;
  if (freq === 'Weekly') { const w = new Date(d); w.setUTCDate(day - ((d.getUTCDay() + 6) % 7)); return `Week of ${MONTH_ABBR[w.getUTCMonth()]} ${w.getUTCDate()}, ${w.getUTCFullYear()}`; }
  if (freq === 'Semi-monthly') return day <= 15 ? `${mon} 1–15, ${y}` : `${mon} 16–${monthEnd(y, m)}, ${y}`;
  if (freq === 'Monthly') return `${mon} ${y}`;
  if (freq === 'Quarterly') return `Q${Math.floor(m / 3) + 1} ${y}`;
  if (freq === 'Yearly') return String(y);
  return '';
}
export function taskWithPeriod(name, freq, due) {
  const base = String(name || '').replace(PERIOD_SUFFIX, '').trim(), label = taskPeriodLabel(freq, due);
  return label ? `${base} — ${label}` : base;
}
const addMonths = (d, n) => {
  const y = d.getUTCFullYear(), m = d.getUTCMonth(), day = d.getUTCDate(), last = day === monthEnd(y, m);
  const t = new Date(Date.UTC(y, m + n, 1)), ty = t.getUTCFullYear(), tm = t.getUTCMonth();
  return new Date(Date.UTC(ty, tm, last ? monthEnd(ty, tm) : Math.min(day, monthEnd(ty, tm))));
};
function nextDue(freq, due) {
  const d = ymd(due), y = d.getUTCFullYear(), m = d.getUTCMonth(), day = d.getUTCDate();
  if (freq === 'Daily') return isoDay(new Date(d.getTime() + 864e5));
  if (freq === 'Weekly') return isoDay(new Date(d.getTime() + 7 * 864e5));
  if (freq === 'Semi-monthly') return day <= 15 ? isoDay(new Date(Date.UTC(y, m, Math.min(day + 15, monthEnd(y, m))))) : isoDay(new Date(Date.UTC(y, m + 1, Math.max(1, day - 15))));
  if (freq === 'Monthly') return isoDay(addMonths(d, 1));
  if (freq === 'Quarterly') return isoDay(addMonths(d, 3));
  if (freq === 'Yearly') return isoDay(addMonths(d, 12));
  return '';
}
export function nextTaskDue(freq, due, today = vegasDay()) {
  let n = nextDue(freq, due);
  for (let i = 0; n && n < today && i < 1000; i++) n = nextDue(freq, n);
  return n;
}
/* Task history for the audit log: a short line per changed field. */
/* Task descriptions may carry simple formatting (bold, italic, underline, bullet and numbered lists, line
   breaks). Only those tags are kept, with no attributes; anything else is removed. */
const RICH_TAGS = /^(b|strong|i|em|u|ul|ol|li|br|div|p)$/i;
function richSafe(s) {
  if (!/<[a-z/]/i.test(s)) return s;
  return s.replace(/<(script|style|iframe|object|embed|template)[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<\/?([a-z0-9]+)\b[^>]*>/gi, (m, tag) => {
      // Dec 30, 2026: a pasted screenshot is kept only as <img src="/api/task-image/…"> (stored on this site), with no other attributes.
      if (/^img$/i.test(tag)) { const src = (m.match(/\ssrc\s*=\s*"([^"]*)"/i) || m.match(/\ssrc\s*=\s*'([^']*)'/i) || [])[1] || ''; return TASK_IMAGE_SRC.test(src) ? `<img src="${src}" alt="Screenshot">` : ''; }
      return RICH_TAGS.test(tag) ? (m[1] === '/' ? `</${tag.toLowerCase()}>` : `<${tag.toLowerCase()}>`) : '';
    });
}
const richPlain = s => String(s || '').replace(/<li>/gi, ' • ').replace(/<(br|\/div|\/p)>/gi, ' ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
const TASK_HIST = [['task', 'Task'], ['status', 'Status'], ['due_date', 'Due'], ['owner', 'Owner'], ['sub_owner', 'Sub-owner'], ['priority', 'Priority'], ['category', 'Category'], ['frequency', 'Repeats'], ['lead_id', 'Contact'], ['description', 'Description']];
function taskDiff(a, b) {
  const o = [], n = [];
  for (const [k, label] of TASK_HIST) {
    const x = a ? String(a[k] ?? '') : '', y = b ? String(b[k] ?? '') : '';
    if (a && x === y) continue;
    if (!a && !y) continue;
    if (k === 'description') { const px = richPlain(x), py = richPlain(y); if (a) o.push(label + ': ' + (px ? px.slice(0, 120) : '—')); n.push(label + ': ' + (py ? py.slice(0, 120) : '—')); continue; }
    if (a) o.push(label + ': ' + (x || '—'));
    n.push(label + ': ' + (y || '—'));
  }
  return [o.join(' · '), n.join(' · ')];
}
/* One task's history from the audit log (newest first). */
async function taskHistoryOf(env, id) {
  try { return (await env.DB.prepare('SELECT actor, action, target, old_value, new_value, created_at FROM audit_log WHERE target LIKE ? ORDER BY id DESC LIMIT 100').bind(String(id) + ' %').all()).results || []; } catch { return []; }
}
function taskOut(r) {
  return { id: r.id, task: r.task, description: r.description || '', owner: r.owner || '', subOwner: r.sub_owner || '', priority: r.priority, frequency: r.frequency, status: r.status, dueDate: r.due_date || '', category: r.category || '', leadId: r.lead_id || '', runningNotes: taskNotes(r), nextTaskId: r.next_task_id || '', createdAt: r.created_at, updatedAt: r.updated_at };
}
function taskNotes(r) {
  try { const a = JSON.parse(r && r.running_notes || '[]'); return Array.isArray(a) ? a.filter(n => n && n.id && n.text) : []; } catch { return []; }
}
/* Task inbox (Dec 31, 2026): a new task from an email or the Share menu, saved like one added on screen. */
async function inboxCreateTask(env, fields, actor) {
  const lists = await getDropdowns(env).catch(() => ({}));
  const t = cleanTask({ ...fields, priority: '3', status: 'Not started', frequency: 'One-time' }, lists, {});
  const now = new Date().toISOString(), id = 'T-' + crypto.randomUUID();
  await env.DB.prepare('INSERT INTO tasks (id, task, owner, sub_owner, priority, frequency, status, due_date, category, lead_id, created_at, updated_at, description) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, t.task || 'Task', t.owner, t.subOwner, t.priority, t.frequency, t.status, t.dueDate || null, t.category, fields.leadId ? String(fields.leadId) : null, now, now, t.description || null).run();
  const row = await env.DB.prepare('SELECT * FROM tasks WHERE id = ?').bind(id).first();
  await auditLog(env, actor, 'task.create', id + ' · ' + String(row.task).slice(0, 120), null, null).catch(() => {});
  return { id, task: row.task };
}
function cleanTask(input, lists = {}, cur = {}) {
  const text = v => String(v == null ? '' : v).trim().slice(0, 500);
  const pick = (v, list, fallback) => list.includes(v) ? v : fallback;
  const due = text(input.dueDate);
  return {
    task: text(input.task),
    description: richSafe(String(input.description == null ? '' : input.description).replace(/\r\n?/g, '\n').trim()).slice(0, 12000),
    owner: text(input.owner),
    subOwner: text(input.subOwner),
    // Priority, status and category come from Admin → Dropdowns; the value a task already has stays allowed.
    priority: pickList(lists['task.priority'] || TASK_PRIORITIES, input.priority, cur.priority, '3'),
    frequency: pick(input.frequency, TASK_FREQUENCIES, 'One-time'),
    status: pickList(lists['task.status'] || TASK_STATUSES, input.status, cur.status, 'Not started'),
    dueDate: /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : '',
    category: text(input.category) ? pickList(lists['task.category'] || TASK_CATEGORIES, input.category, cur.category, 'Other') : ''
  };
}
/* A list value (any capitalization), else the current value, else the fallback if the list has it, else the first. */
function pickList(list, raw, current, fallback) {
  const v = listValue(list, String(raw == null ? '' : raw), current);
  if (v) return v;
  if (current && listValue(list, current, current)) return String(current);
  return list.includes(fallback) ? fallback : (list[0] || fallback);
}
function owner(user, client) {
  return user ? { column: 'user_id', value: user.id } : { column: 'client_id', value: client };
}
/* Backups: GET /api/backup downloads a full copy now; GET /api/backup/file?key= downloads a saved copy. Admins only. */
async function backupRoute(env, request, url) {
  const user = await currentUser(env, request);
  if (!user || user.role !== 'admin') return json({ ok: false, error: 'Admins only.' }, 403);
  const site = /qa/.test(url.hostname) ? 'sos-realty-QA' : 'sos-realty';
  if (url.pathname === '/api/backup' && url.searchParams.get('table')) {
    // One table as it is now (used to compare with a backup before restoring). Not saved, not a download.
    return json(await buildBackup(env, 'Current', user.name || user.email, url.searchParams.get('table')));
  }
  if (url.pathname === '/api/backup') {
    const label = (url.searchParams.get('label') || 'Backup now').slice(0, 80);
    const b = await buildBackup(env, label, user.name || user.email);
    // Saved to storage as well when it is connected, so a "Backup now" also shows up in the list.
    if (env.BACKUPS && url.searchParams.get('save') !== '0') await saveBackup(env, { label, by: user.name || user.email }).catch(() => {});
    await env.DB.prepare('INSERT INTO audit_log (actor, action, target, old_value, new_value, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(user.name || user.email, 'backup.download', label, '', JSON.stringify(backupSummary(b)), new Date().toISOString()).run().catch(() => {});
    const name = `${site}-backup-${b.createdAt.slice(0, 16).replace(/[T:]/g, '-')}.json`;
    return new Response(JSON.stringify(b), { headers: { 'content-type': 'application/json', 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'no-store' } });
  }
  if (url.pathname === '/api/backup/file') {
    if (!env.BACKUPS) return json({ ok: false, error: 'The backup storage is not connected.' }, 404);
    const key = url.searchParams.get('key') || '';
    const obj = await env.BACKUPS.get(key);
    if (!obj) return json({ ok: false, error: 'That backup no longer exists.' }, 404);
    const body = obj.body.pipeThrough(new DecompressionStream('gzip'));
    const name = `${site}-${key.replace(/^.*\//, '').replace(/\.gz$/, '')}`;
    return new Response(body, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...(url.searchParams.get('dl') ? { 'content-disposition': `attachment; filename="${name}"` } : {}) } });
  }
  return json({ ok: false, error: 'Not found.' }, 404);
}

async function mutate(env, request, body) {
  const user = await currentUser(env, request);
  const client = cookie(request, 'sos_client');
  const admin = user && user.role === 'admin';
  const { action, payload = {} } = body || {};
  const own = owner(user, client);
  // Bulk import: each row is saved through the normal action below, with the same checks.
  if (action === 'import.rows') return importRows(env, { user, client, admin }, payload, (a, p) => a === 'import.rows' ? json({ ok: false, error: 'Not allowed.' }, 400) : mutate(env, request, { action: a, payload: p }));
  if (action === 'agentids.save') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    const t = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
    const v = { realtorPublicId: t(payload.realtorPublicId, 40), stateLicense: t(payload.stateLicense, 40), licenseExpires: t(payload.licenseExpires, 10) };
    if (v.licenseExpires && (!/^\d{4}-\d{2}-\d{2}$/.test(v.licenseExpires) || isNaN(Date.parse(v.licenseExpires + 'T12:00:00Z')))) return json({ ok: false, error: 'Enter the expiry as a date.' }, 400);
    await env.DB.prepare("INSERT INTO settings (key, value, updated_by, updated_at) VALUES ('agent_ids', ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at").bind(JSON.stringify(v), user.name || user.email, new Date().toISOString()).run();
    return json({ ok: true, agentIds: v });
  }
  if (action === 'spell.add' || action === 'spell.remove') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    const word = String(payload.word || '').trim().toLowerCase().slice(0, 60);
    if (!/^[a-z][a-z'\-]*$/i.test(word)) return json({ ok: false, error: 'That is not a word.' }, 400);
    const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'spell_words'").first().catch(() => null);
    let list = []; try { list = row ? JSON.parse(row.value) : []; } catch {}
    list = action === 'spell.add' ? [...new Set([...list, word])].sort() : list.filter(w => w !== word);
    await env.DB.prepare("INSERT INTO settings (key, value, updated_by, updated_at) VALUES ('spell_words', ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at").bind(JSON.stringify(list.slice(0, 5000)), user.name || user.email, new Date().toISOString()).run();
    return json({ ok: true, spellWords: list });
  }
  if (/^backup\./.test(action)) {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    const by = user.name || user.email;
    if (action === 'backup.list') {
      const last = await env.DB.prepare("SELECT value FROM settings WHERE key = 'backup_last'").first().catch(() => null);
      return json({ ok: true, configured: !!env.BACKUPS, last: last ? JSON.parse(last.value) : null, items: await listBackups(env) });
    }
    if (action === 'backup.save') return json(await saveBackup(env, { label: String(payload.label || 'Snapshot').slice(0, 80), by }));
    if (action === 'backup.restore') {
      const res = await restoreRows(env, payload, by);
      if (res.ok && ['leads', 'closed_homes', 'closed_loans'].includes(payload.table)) await syncClients(env).catch(() => {});
      return json(res, res.ok ? 200 : 400);
    }
    return json({ ok: false, error: 'Unknown backup action.' }, 400);
  }
  const crmResult = await crmAction(env, { user, client, admin }, action, payload);
  if (crmResult) return crmResult;
  const dealResult = await dealsAction(env, { user, client, admin }, action, payload);
  if (dealResult) return dealResult;
  const partnerResult = await partnersAction(env, { user, client, admin }, action, payload);
  if (partnerResult) return partnerResult;
  const vendorResult = await vendorsAction(env, { user, client, admin }, action, payload);
  if (vendorResult) return vendorResult;
  const showingResult = await showingsAction(env, { user, client, admin }, action, payload);
  if (showingResult) return showingResult;
  const pushResult = await pushAction(env, { user, client, admin }, action, payload);
  if (pushResult) return pushResult;
  const pageResult = await pageAccessAction(env, { user, client, admin }, action, payload);
  if (pageResult) return pageResult;
  const qmiResult = await qmiAction(env, { user, client, admin }, action, payload);
  if (qmiResult) return qmiResult;
  const nlResult = await newsletterAction(env, { user, client, admin }, action, payload, request);
  if (nlResult) return nlResult;
  const closedResult = await closedAction(env, { user, client, admin }, action, payload);
  if (closedResult) return closedResult;
  const loanResult = await closedLoansAction(env, { user, client, admin }, action, payload);
  if (loanResult) return loanResult;
  const lostResult = await lostLoansAction(env, { user, client, admin }, action, payload);
  if (lostResult) return lostResult;
  // ARM records (Admin → Data → ARM Records), admins only.
  const armResult = await armAction(env, { user, client, admin }, action, payload);
  if (armResult) return armResult;
  // Branding (Admin → Branding), admins only.
  const brandResult = await brandAction(env, { user, client, admin }, action, payload);
  if (brandResult) return brandResult;
  // Work Hours (Admin → Settings), admins only.
  const workResult = await workAction(env, { user, client, admin }, action, payload);
  if (workResult) return workResult;
  // Accounts to review (new account looks like an existing contact), admins only.
  const matchResult = await accountMatchAction(env, { user, client, admin }, action, payload);
  if (matchResult) return matchResult;
  const refiResult = await refiAction(env, { user, client, admin }, action, payload);
  if (refiResult) return refiResult;
  // Price Changes: prices.pull and prices.review (admins), prices.public (everyone).
  const pricesResult = await pricesAction(env, { user, client, admin }, action, payload);
  if (pricesResult) return pricesResult;
  const brResult = await builderRatesAction(env, { user, client, admin }, action, payload);
  if (brResult) return brResult;
  const greetResult = await greetingsAction(env, { user, client, admin }, action, payload);
  if (greetResult) return greetResult;
  const payResult = await paymentsAction(env, { user, client, admin }, action, payload);
  if (payResult) return payResult;
  const loanPayResult = await loanPaymentsAction(env, { user, client, admin }, action, payload);
  if (loanPayResult) return loanPayResult;
  const rentalResult = await rentalsAction(env, { user, client, admin }, action, payload);
  if (rentalResult) return rentalResult;
  const menuResult = await menuAction(env, { user, client, admin }, action, payload);
  if (menuResult) return menuResult;
  const investorResult = await investorAction(env, { user, client, admin }, action, payload, request);
  if (investorResult) return investorResult;
  // Assumable for Review: the Rejected and Off market rows, loaded when the admin asks for them.
  if (action === 'review.archive') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    return json({ ok: true, rows: await reviewArchive(env) });
  }
  // A home's agent remarks (MLS PrivateRemarks), for admins only, on the home's details page.
  if (action === 'listing.agentRemarks') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    return json(await agentRemarks(env, payload.key, payload.mls));
  }
  if (action === 'listing.history') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    return json(await listingHistory(env, payload.key, payload.mls));
  }
  if (action === 'listing.save') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    const key = payload.listingKey;
    if (!key) return json({ ok: false, error: 'That listing has no id.' }, 400);
    if (payload.removed) {
      await env.DB.prepare('DELETE FROM assumable_data WHERE listing_key = ?').bind(key).run();
    } else if (payload.row) {
      const row = payload.row;
      const rate = row.interest_rate == null || row.interest_rate === '' ? null : Number(Number(row.interest_rate).toFixed(3));
      const amount = v => v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v);
      const rental = ['Yes', 'No', 'Not known'].includes(row.rental_restrictions) ? row.rental_restrictions : 'Not known';
      const nonVa = ['Yes', 'No', 'Not known'].includes(row.non_va_buyers) ? row.non_va_buyers : 'Not known';
      await env.DB.prepare('INSERT INTO assumable_data (unique_id, listing_key, interest_rate, remaining_balance, down_payment_required, rental_restrictions, balance_loan_term, non_va_buyers, monthly_payment) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(listing_key) DO UPDATE SET interest_rate = excluded.interest_rate, remaining_balance = excluded.remaining_balance, down_payment_required = excluded.down_payment_required, rental_restrictions = excluded.rental_restrictions, balance_loan_term = excluded.balance_loan_term, non_va_buyers = excluded.non_va_buyers, monthly_payment = excluded.monthly_payment').bind(row.unique_id || ('AD-' + key), key, rate, amount(row.remaining_balance), amount(row.down_payment_required), rental, amount(row.balance_loan_term), nonVa, amount(row.monthly_payment)).run();
    }
    if (Array.isArray(payload.values)) {
      await env.DB.prepare('DELETE FROM custom_values WHERE listing_key = ?').bind(key).run();
      for (const value of payload.values) {
        if (value && value.field_id && String(value.value || '').trim()) await env.DB.prepare('INSERT INTO custom_values (listing_key, field_id, value) VALUES (?, ?, ?)').bind(key, value.field_id, String(value.value).trim()).run();
      }
    }
    return json({ ok: true });
  }
  if (action === 'assumable.save') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    const key = payload.listingKey;
    const patch = payload.patch || {};
    const existing = await env.DB.prepare('SELECT * FROM assumable_data WHERE listing_key = ?').bind(key).first();
    const row = existing || { unique_id: 'AD-' + key, listing_key: key, interest_rate: null, remaining_balance: null, down_payment_required: null, rental_restrictions: 'Not known', balance_loan_term: null };
    Object.entries(patch).forEach(([k, v]) => {
      if (v === undefined || v === '' || v === null) return;
      if (k === 'interest_rate') row.interest_rate = Number(Number(v).toFixed(3));
      else if (k === 'remaining_balance' || k === 'down_payment_required' || k === 'balance_loan_term' || k === 'monthly_payment') row[k] = Number(v);
      else if (k === 'rental_restrictions') row.rental_restrictions = ['Yes', 'No', 'Not known'].includes(v) ? v : 'Not known';
      else if (k === 'non_va_buyers') row.non_va_buyers = ['Yes', 'No', 'Not known'].includes(v) ? v : 'Not known';
    });
    await env.DB.prepare('INSERT INTO assumable_data (unique_id, listing_key, interest_rate, remaining_balance, down_payment_required, rental_restrictions, balance_loan_term, non_va_buyers, monthly_payment) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(listing_key) DO UPDATE SET interest_rate = excluded.interest_rate, remaining_balance = excluded.remaining_balance, down_payment_required = excluded.down_payment_required, rental_restrictions = excluded.rental_restrictions, balance_loan_term = excluded.balance_loan_term, non_va_buyers = excluded.non_va_buyers, monthly_payment = excluded.monthly_payment').bind(row.unique_id, key, row.interest_rate, row.remaining_balance, row.down_payment_required, row.rental_restrictions || 'Not known', row.balance_loan_term, row.non_va_buyers || 'Not known', row.monthly_payment ?? null).run();
    return json({ ok: true });
  }
  /* Admin → Configuration → Remove demo records: deletes rows tied to the built-in sample homes (listing keys
     GLVAR + digits, which never exist in the MLS) from loans, loan details, assumable review and turnkey rentals.
     With dryRun it only counts. Nothing else is touched; the result is written to the audit log. */
  if (action === 'demo.purge') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    const TABLES = ['assumable_data', 'custom_values', 'assumable_review', 'rental_listings'];
    const counts = {};
    for (const t of TABLES) {
      const r = await env.DB.prepare(`SELECT listing_key FROM ${t} WHERE listing_key LIKE 'GLVAR%'`).all().catch(() => ({ results: [] }));
      counts[t] = (r.results || []).filter(x => /^GLVAR\d+$/.test(x.listing_key)).length;
    }
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    if (payload.dryRun || !total) return json({ ok: true, dryRun: !!payload.dryRun, counts, total });
    for (const t of TABLES) await env.DB.prepare(`DELETE FROM ${t} WHERE listing_key GLOB 'GLVAR[0-9]*' AND listing_key NOT GLOB 'GLVAR*[^0-9]*'`).run();
    await auditLog(env, user ? user.name : 'Admin', 'demo.purge', 'sample listing keys', JSON.stringify(counts), 'deleted');
    return json({ ok: true, counts, total });
  }
  if (action === 'assumable.remove') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    await env.DB.prepare('DELETE FROM assumable_data WHERE listing_key = ?').bind(payload.listingKey).run();
    return json({ ok: true });
  }
  if (action === 'assumable.reset') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    const key = payload.listingKey;
    const seed = ASSUMABLE.find(r => r[1] === key);
    await env.DB.prepare('DELETE FROM assumable_data WHERE listing_key = ?').bind(key).run();
    await env.DB.prepare('DELETE FROM custom_values WHERE listing_key = ?').bind(key).run();
    if (seed) await env.DB.prepare('INSERT INTO assumable_data (unique_id, listing_key, interest_rate, remaining_balance, down_payment_required, rental_restrictions, balance_loan_term) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(...seed).run();
    for (const row of VALUES.filter(v => v[0] === key)) await env.DB.prepare('INSERT INTO custom_values (listing_key, field_id, value) VALUES (?, ?, ?)').bind(...row).run();
    return json({ ok: true });
  }
  if (action === 'category.create') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    const name = String(payload.name || '').trim();
    if (!name) return json({ ok: false, error: 'A category needs a name.' }, 400);
    await env.DB.prepare('INSERT INTO custom_categories (id, name, icon, badge, note) VALUES (?, ?, ?, ?, ?)').bind(payload.id, name, payload.icon || '', payload.badge || '', payload.note || '').run();
    return json({ ok: true });
  }
  if (action === 'field.create') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    const name = String(payload.name || '').trim();
    if (!name) return json({ ok: false, error: 'A field needs a name.' }, 400);
    await env.DB.prepare('INSERT INTO custom_fields (id, category_id, name, type) VALUES (?, ?, ?, ?)').bind(payload.id, payload.category_id || null, name, payload.type || 'text').run();
    return json({ ok: true });
  }
  if (action === 'value.set') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    await env.DB.prepare('DELETE FROM custom_values WHERE listing_key = ? AND field_id = ?').bind(payload.listingKey, payload.fieldId).run();
    if (payload.value != null && String(payload.value).trim() !== '') await env.DB.prepare('INSERT INTO custom_values (listing_key, field_id, value) VALUES (?, ?, ?)').bind(payload.listingKey, payload.fieldId, String(payload.value).trim()).run();
    return json({ ok: true });
  }
  if (action === 'lead.add') {
    // A visitor's message: saved as a lead, then emailed to the agent with a confirmation to the visitor.
    // Bot check (Turnstile, Dec 30, 2026) for visitors, when switched on and set up.
    if (!(user && user.role === 'admin') && !(await turnstileOk(env, request))) return json({ ok: false, code: 'TURNSTILE', error: TURNSTILE_MSG }, 403);
    const res = await submitInquiry(env, request, payload, user, client);
    return json(res, res.ok ? 200 : 400);
  }
  if (action === 'favorite.toggle') {
    const homeId = Number(payload.homeId);
    const existing = user
      ? await env.DB.prepare('SELECT id FROM favorites WHERE user_id = ? AND home_id = ?').bind(user.id, homeId).first()
      : await env.DB.prepare('SELECT id FROM favorites WHERE client_id = ? AND user_id IS NULL AND home_id = ?').bind(client, homeId).first();
    if (existing) await env.DB.prepare('DELETE FROM favorites WHERE id = ?').bind(existing.id).run();
    else await env.DB.prepare('INSERT INTO favorites (user_id, client_id, home_id, created_at) VALUES (?, ?, ?, ?)').bind(user ? user.id : null, user ? null : client, homeId, new Date().toISOString()).run();
    return json({ ok: true });
  }
  if (action === 'search.save') {
    await env.DB.prepare('INSERT INTO saved_searches (id, user_id, client_id, payload, created_at) VALUES (?, ?, ?, ?, ?)').bind(payload.id, user ? user.id : null, user ? null : client, JSON.stringify(payload.data || {}), payload.createdAt).run();
    return json({ ok: true });
  }
  if (action === 'search.remove') {
    await env.DB.prepare('DELETE FROM saved_searches WHERE id = ? AND (' + own.column + ' = ?)').bind(String(payload.id), own.value).run();
    return json({ ok: true });
  }
  if (action === 'alert.save') {
    await env.DB.prepare('INSERT INTO alerts (id, user_id, client_id, payload, active, created_at) VALUES (?, ?, ?, ?, 1, ?)').bind(payload.id, user ? user.id : null, user ? null : client, JSON.stringify(payload.data || {}), payload.createdAt).run();
    return json({ ok: true });
  }
  // Delete an alert (the owner), and admin views of a user's saves (QA issue CHR-02, Dec 28, 2026).
  if (action === 'alert.remove') {
    await env.DB.prepare('DELETE FROM alerts WHERE id = ? AND (' + own.column + ' = ?)').bind(String(payload.id), own.value).run();
    return json({ ok: true });
  }
  if (action === 'user.activity' || action === 'user.activity.remove') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    const uid = Number(payload.userId);
    if (action === 'user.activity.remove') {
      const table = { favorite: 'favorites', search: 'saved_searches', alert: 'alerts' }[payload.kind];
      if (!table) return json({ ok: false, error: 'Unknown item.' }, 400);
      const col = payload.kind === 'favorite' ? 'home_id' : 'id';
      await env.DB.prepare(`DELETE FROM ${table} WHERE user_id = ? AND ${col} = ?`).bind(uid, payload.kind === 'favorite' ? Number(payload.id) : String(payload.id)).run();
    }
    const [f, se, al] = await Promise.all([
      env.DB.prepare('SELECT home_id, created_at FROM favorites WHERE user_id = ? ORDER BY created_at DESC').bind(uid).all(),
      env.DB.prepare('SELECT id, payload, created_at FROM saved_searches WHERE user_id = ? ORDER BY created_at DESC').bind(uid).all(),
      env.DB.prepare('SELECT id, payload, active, created_at FROM alerts WHERE user_id = ? ORDER BY created_at DESC').bind(uid).all()]);
    const parse = x => { try { return JSON.parse(x || '{}'); } catch (e) { return {}; } };
    return json({ ok: true, favorites: f.results, searches: se.results.map(r => ({ id: r.id, createdAt: r.created_at, ...parse(r.payload) })), alerts: al.results.map(r => ({ id: r.id, active: !!r.active, createdAt: r.created_at, ...parse(r.payload) })) });
  }
  if (action === 'alert.toggle') {
    await env.DB.prepare('UPDATE alerts SET active = CASE active WHEN 1 THEN 0 ELSE 1 END WHERE id = ? AND (' + own.column + ' = ?)').bind(String(payload.id), own.value).run();
    return json({ ok: true });
  }
  if (/^twofa\./.test(action)) return user ? auth().twofaAccount(env, user, action, payload) : json({ ok: false, error: 'Sign in first.' }, 401);
  if (action === 'profile.phone') return user ? auth().savePhone(env, user, payload) : json({ ok: false, error: 'Sign in first.' }, 401);
  if (action === 'phone.start') return user ? auth().phoneStart(env, user, payload) : json({ ok: false, error: 'Sign in first.' }, 401);
  if (action === 'phone.verify') return user ? auth().phoneVerify(env, user, payload) : json({ ok: false, error: 'Sign in first.' }, 401);
  if (action === 'profile.save') return user ? auth().saveProfile(env, user, payload) : json({ ok: false, error: 'Sign in first.' }, 401);
  if (action === 'profile.password') return user ? auth().changePassword(env, user, payload, cookie(request, 'sos_session')) : json({ ok: false, error: 'Sign in first.' }, 401);
  if (action === 'user.update') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    if (payload.role) await env.DB.prepare('UPDATE users SET role = ? WHERE id = ?').bind(payload.role, Number(payload.id)).run();
    return json({ ok: true });
  }
  if (action === 'user.delete') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    if (user.id === Number(payload.id)) return json({ ok: false, error: 'You cannot remove your own account.' }, 400);
    await roomsForgetUser(env, Number(payload.id));
    await env.DB.prepare('DELETE FROM users WHERE id = ?').bind(Number(payload.id)).run();
    await env.DB.prepare('DELETE FROM user_pages WHERE user_id = ?').bind(Number(payload.id)).run().catch(() => {});
    return json({ ok: true });
  }
  if (action === 'task.save') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    const cur = payload.id ? await env.DB.prepare('SELECT * FROM tasks WHERE id = ?').bind(String(payload.id)).first() : null;
    const lists = await getDropdowns(env);
    /* Two laptops on one task: the page sends only the fields it changed (fields) and the values it started from
       (orig). Other fields keep what is in the database now, so a change made elsewhere is not overwritten. If the
       same field was changed elsewhere since this page loaded it, nothing is saved and the latest task comes back. */
    let input = payload;
    if (cur && Array.isArray(payload.fields)) {
      const COL = { task: 'task', description: 'description', owner: 'owner', subOwner: 'sub_owner', priority: 'priority', frequency: 'frequency', status: 'status', dueDate: 'due_date', category: 'category', leadId: 'lead_id' };
      const LABEL = { task: 'Task', description: 'Description', owner: 'Owner', subOwner: 'Sub-owner', priority: 'Priority', frequency: 'Repeats', status: 'Status', dueDate: 'Due date', category: 'Category', leadId: 'Contact' };
      const norm = v => String(v == null ? '' : v).replace(/\r\n?/g, '\n').trim();
      const fields = payload.fields.filter(k => COL[k]), orig = payload.orig || {};
      const clash = fields.filter(k => norm(cur[COL[k]]) !== norm(orig[k]) && norm(cur[COL[k]]) !== norm(payload[k]));
      if (clash.length) {
        const last = await env.DB.prepare("SELECT actor, created_at FROM audit_log WHERE target LIKE ? AND action IN ('task.edit','task.create') ORDER BY id DESC LIMIT 1").bind(cur.id + ' %').first().catch(() => null);
        const when = last ? new Date(last.created_at).toLocaleString('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
        return json({ ok: false, conflict: true, fields: clash.map(k => LABEL[k]),
          error: `${clash.map(k => LABEL[k]).join(', ')} ${clash.length === 1 ? 'was' : 'were'} changed ${last ? 'by ' + last.actor + ' on ' + when : 'on another device'} after this page opened the task, so your change to ${clash.length === 1 ? 'it' : 'them'} was not saved. The latest version is shown now.`,
          task: taskOut(cur) }, 409);
      }
      input = { id: cur.id };
      for (const [k, c] of Object.entries(COL)) input[k] = fields.includes(k) ? payload[k] : cur[c];
    }
    const t = cleanTask(input, lists, cur || {});
    if (!t.task) return json({ ok: false, error: 'A task needs a description.' }, 400);
    // Repeating tasks always have a due date, and their name ends with that date's period.
    const repeats = t.frequency !== 'One-time';
    if (repeats && !t.dueDate) t.dueDate = vegasDay();
    t.task = taskWithPeriod(t.task, t.frequency, repeats ? t.dueDate : '').slice(0, 500);
    const now = new Date().toISOString();
    const id = payload.id ? String(payload.id) : 'T-' + crypto.randomUUID();
    await env.DB.prepare('INSERT INTO tasks (id, task, owner, sub_owner, priority, frequency, status, due_date, category, lead_id, created_at, updated_at, description) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET task = excluded.task, description = CASE WHEN ? = 1 THEN excluded.description ELSE tasks.description END, owner = excluded.owner, sub_owner = excluded.sub_owner, priority = excluded.priority, frequency = excluded.frequency, status = excluded.status, due_date = excluded.due_date, category = excluded.category, lead_id = CASE WHEN ? = 1 THEN excluded.lead_id ELSE tasks.lead_id END, updated_at = excluded.updated_at').bind(id, t.task, t.owner, t.subOwner, t.priority, t.frequency, t.status, t.dueDate || null, t.category, input.leadId ? String(input.leadId) : null, now, now, t.description || null, 'description' in input ? 1 : 0, 'leadId' in input ? 1 : 0).run();
    const row = await env.DB.prepare('SELECT * FROM tasks WHERE id = ?').bind(id).first();
    { const [o, n] = taskDiff(cur, row); if (!cur || o || n) await auditLog(env, user.name || user.email, cur ? 'task.edit' : 'task.create', id + ' · ' + String(row.task).slice(0, 120), cur ? o : null, n).catch(() => {}); }
    // Completed a repeating task: make the next one (once — next_task_id remembers it).
    let next = null;
    const done = row.status === 'Done' && (!cur || cur.status !== 'Done');
    if (repeats && done && !(row.next_task_id && await env.DB.prepare('SELECT id FROM tasks WHERE id = ?').bind(row.next_task_id).first())) {
      const due = nextTaskDue(row.frequency, row.due_date || vegasDay());
      const nid = 'T-' + crypto.randomUUID(), firstStatus = (lists['task.status'] || TASK_STATUSES).find(s => s !== 'Done') || 'Not started';
      await env.DB.batch([
        env.DB.prepare('INSERT INTO tasks (id, task, owner, sub_owner, priority, frequency, status, due_date, category, lead_id, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(nid, taskWithPeriod(row.task, row.frequency, due).slice(0, 500), row.owner, row.sub_owner, row.priority, row.frequency, firstStatus, due, row.category, row.lead_id, row.description, now, now),
        env.DB.prepare('UPDATE tasks SET next_task_id = ? WHERE id = ?').bind(nid, id)
      ]);
      next = taskOut(await env.DB.prepare('SELECT * FROM tasks WHERE id = ?').bind(nid).first());
      await auditLog(env, 'Repeating task', 'task.create', nid + ' · ' + String(next.task).slice(0, 120), null, 'Next ' + row.frequency.toLowerCase() + ' task after ' + id + ' was done · Due: ' + due).catch(() => {});
    }
    return json({ ok: true, task: taskOut(await env.DB.prepare('SELECT * FROM tasks WHERE id = ?').bind(id).first()), next, history: await taskHistoryOf(env, id) });
  }
  /* QA only: copy assumable-for-review and turnkey-rental rows (taken from Production) into this database, so QA
     can be tested with realistic data. Refused on any other site, so it can never write into Production. */
  if (action === 'qa.copy') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    const host = new URL(request.url).hostname;
    if (!/^qa\.|^sos-realty-qa\.|^(localhost|127\.0\.0\.1)$/.test(host)) return json({ ok: false, error: 'Copying rows in is only allowed on the QA site.' }, 403);
    const COLS = {
      assumable_review: ['listing_key', 'mls_number', 'address', 'city', 'list_price', 'mls_status', 'match_type', 'matched_field', 'matched_term', 'matched_snippet', 'remarks_hash',
        'keyword_removed', 'review_status', 'reject_reason', 'reviewed_by', 'reviewed_at', 'verified', 'verified_by', 'verified_at', 'agent_name', 'agent_first_name', 'agent_email',
        'email_status', 'email_sent_at', 'email_draft_id', 'email_error', 'first_detected_at', 'last_checked_at', 'loan_hints'],
      rental_listings: ['listing_key', 'mls_number', 'address', 'city', 'mls_status', 'list_price', 'living_area', 'beds', 'baths', 'tax_annual', 'hoa_monthly', 'source', 'confidence',
        'matched_snippet', 'rent_detected', 'rent_source', 'rent_override', 'lease_end', 'lease_end_override', 'lease_term', 'tenant_pays', 'occupant_type', 'ai_checked_hash', 'ai_result',
        'ai_error', 'remarks_hash', 'review_status', 'reviewed_by', 'reviewed_at', 'notes', 'first_detected_at', 'last_checked_at']
    };
    const cols = COLS[payload.table];
    if (!cols) return json({ ok: false, error: 'Unknown table.' }, 400);
    const rows = Array.isArray(payload.rows) ? payload.rows.slice(0, 200) : [];
    // remove: listing keys to delete first (QA only, like the rest of this action).
    const remove = Array.isArray(payload.remove) ? payload.remove.slice(0, 500).map(String) : [];
    if (remove.length) await env.DB.batch(remove.map(k => env.DB.prepare(`DELETE FROM ${payload.table} WHERE listing_key = ?`).bind(k)));
    const now = new Date().toISOString(), need = { review_status: 'New', first_detected_at: now, last_checked_at: now, keyword_removed: 0, email_status: 'Not sent' };
    const stmts = rows.filter(r => r && r.listing_key).map(r => {
      const vals = cols.map(c => { const v = r[c] === undefined || r[c] === '' ? null : r[c]; return v == null && c in need ? need[c] : (v != null && typeof v === 'object' ? JSON.stringify(v) : v); });
      return env.DB.prepare(`INSERT OR REPLACE INTO ${payload.table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).bind(...vals);
    });
    if (stmts.length) await env.DB.batch(stmts);
    return json({ ok: true, copied: stmts.length, removed: remove.length });
  }
  if (action === 'layout.save' || action === 'layout.reset') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    const screen = String(payload && payload.screen || '');
    if (!['overview', 'crmdash'].includes(screen)) return json({ ok: false, error: 'Unknown screen.' }, 400);
    if (action === 'layout.reset') { await env.DB.prepare('DELETE FROM settings WHERE key = ?').bind('layout:' + screen).run(); return json({ ok: true }); }
    const ids = v => (Array.isArray(v) ? v : []).map(x => String(x).slice(0, 40)).filter(x => /^[a-z0-9-]{1,40}$/.test(x)).slice(0, 40);
    const lay = payload && payload.layout || {}, span = {};
    Object.entries(lay.span || {}).forEach(([k, v]) => { if (/^[a-z0-9-]{1,40}$/.test(k) && [2, 3, 4, 6].includes(Number(v))) span[k] = Number(v); });
    const layout = { order: ids(lay.order), span, hidden: ids(lay.hidden) };
    await env.DB.prepare("INSERT INTO settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at")
      .bind('layout:' + screen, JSON.stringify(layout), user ? user.name : 'Admin', new Date().toISOString()).run();
    return json({ ok: true, layout });
  }
  if (action === 'crmlayout.save' || action === 'crmlayout.reset') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    if (action === 'crmlayout.reset') { await env.DB.prepare("DELETE FROM settings WHERE key = 'crm_layout'").run(); return json({ ok: true }); }
    const ids = v => (Array.isArray(v) ? v : []).map(x => String(x).slice(0, 40)).filter(x => /^[a-z0-9-]{1,40}$/.test(x)).slice(0, 40);
    const lay = payload && payload.layout || {};
    const layout = { top: ids(lay.top), left: ids(lay.left), right: ids(lay.right), hidden: ids(lay.hidden) };
    await env.DB.prepare("INSERT INTO settings (key, value, updated_by, updated_at) VALUES ('crm_layout', ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at")
      .bind(JSON.stringify(layout), user ? user.name : 'Admin', new Date().toISOString()).run();
    return json({ ok: true, layout });
  }
  if (action === 'adminmenu.save' || action === 'adminmenu.reset') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    if (action === 'adminmenu.reset') { await env.DB.prepare("DELETE FROM settings WHERE key = 'admin_menu'").run(); return json({ ok: true }); }
    // Items: a menu key (like "loans") or a section heading written "h:Heading".
    const items = (Array.isArray(payload.items) ? payload.items : []).slice(0, 80).map(x => String(x || '').trim())
      .filter(x => /^\^?[a-z]{2,20}(-[a-z]{2,20})?$/.test(x) || /^h:.{1,40}$/.test(x)).map(x => x.startsWith('h:') ? 'h:' + x.slice(2).replace(/\s+/g, ' ').trim() : x);
    await env.DB.prepare("INSERT INTO settings (key, value, updated_by, updated_at) VALUES ('admin_menu', ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at")
      .bind(JSON.stringify(items), user.name, new Date().toISOString()).run();
    return json({ ok: true, items });
  }
  if (action === 'dropdown.save' || action === 'dropdown.reset') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    return dropdownAction(env, user, action, payload, auditLog);
  }
  /* Running notes on a task. Each note keeps the date and time it was entered (and who entered it);
     an edit keeps that date and adds editedAt / editedBy. Saving the task itself never touches them. */
  if (action === 'task.note.add' || action === 'task.note.edit' || action === 'task.note.delete') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    const row = await env.DB.prepare('SELECT * FROM tasks WHERE id = ?').bind(String(payload.id || '')).first();
    if (!row) return json({ ok: false, error: 'That task no longer exists.' }, 404);
    const notes = taskNotes(row), now = new Date().toISOString(), by = user.name || user.email || 'Admin';
    const body = String(payload.text == null ? '' : payload.text).replace(/\r\n?/g, '\n').trim().slice(0, 2000);
    if (action === 'task.note.add') {
      if (!body) return json({ ok: false, error: 'Type a note first.' }, 400);
      notes.push({ id: 'TN-' + crypto.randomUUID(), text: body, at: now, by });
    } else {
      const i = notes.findIndex(n => n.id === String(payload.noteId || ''));
      if (i < 0) return json({ ok: false, error: 'That note no longer exists.' }, 404);
      if (action === 'task.note.delete') notes.splice(i, 1);
      else if (!body) return json({ ok: false, error: 'A note can’t be empty. Delete it instead.' }, 400);
      else if (notes[i].text !== body) notes[i] = { ...notes[i], text: body, editedAt: now, editedBy: by };
    }
    await env.DB.prepare('UPDATE tasks SET running_notes = ?, updated_at = ? WHERE id = ?').bind(JSON.stringify(notes), now, row.id).run();
    await auditLog(env, by, action, row.id + ' · ' + String(row.task).slice(0, 120), null, body ? body.slice(0, 200) : 'Note deleted').catch(() => {});
    return json({ ok: true, task: taskOut(await env.DB.prepare('SELECT * FROM tasks WHERE id = ?').bind(row.id).first()), history: await taskHistoryOf(env, row.id) });
  }
  if (action === 'task.delete') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    const row = await env.DB.prepare('SELECT * FROM tasks WHERE id = ?').bind(String(payload.id)).first();
    if (row) {
      const now = new Date().toISOString(), by = user.name || user.email || 'Admin';
      await env.DB.batch([
        env.DB.prepare('INSERT OR REPLACE INTO task_trash (id, task, data, deleted_by, deleted_at) VALUES (?, ?, ?, ?, ?)').bind(row.id, row.task, JSON.stringify(row), by, now),
        env.DB.prepare('DELETE FROM tasks WHERE id = ?').bind(row.id)
      ]);
      await auditLog(env, by, 'task.delete', row.id + ' · ' + String(row.task).slice(0, 120), taskDiff(null, row)[1], 'Moved to Recently deleted (kept 30 days)').catch(() => {});
    }
    return json({ ok: true });
  }
  /* Recently deleted tasks: restore puts the task back exactly as it was (running notes included). */
  if (action === 'task.restore') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    const t = await env.DB.prepare('SELECT * FROM task_trash WHERE id = ?').bind(String(payload.id || '')).first();
    if (!t) return json({ ok: false, error: 'That task is no longer in Recently deleted.' }, 404);
    if (await env.DB.prepare('SELECT id FROM tasks WHERE id = ?').bind(t.id).first()) return json({ ok: false, error: 'That task is already in the task list.' }, 400);
    const r = JSON.parse(t.data), cols = Object.keys(r).filter(k => /^[a-z_]+$/.test(k));
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO tasks (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).bind(...cols.map(k => r[k])),
      env.DB.prepare('DELETE FROM task_trash WHERE id = ?').bind(t.id)
    ]);
    await auditLog(env, user.name || user.email, 'task.restore', t.id + ' · ' + String(t.task).slice(0, 120), 'Deleted by ' + (t.deleted_by || '?') + ' on ' + new Date(t.deleted_at).toLocaleString('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }), 'Restored').catch(() => {});
    return json({ ok: true, task: taskOut(await env.DB.prepare('SELECT * FROM tasks WHERE id = ?').bind(t.id).first()), history: await taskHistoryOf(env, t.id) });
  }
  if (action === 'assumable.scan') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    const summary = await scanListings(env, payload.listings, user.name + ' (admin portal)');
    summary.extra = await runFeedScanners(env, payload.listings, user.name + ' (admin portal)');
    return json({ ok: true, summary });
  }
  if (action === 'feed.pull') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    if (!scanConfigured(env) && !feedConfigured(env)) return json({ ok: true, notConnected: true });
    if (!scanConfigured(env) && feedConfigured(env)) {
      try {
        const catalog = await refreshCatalogCache(env);
        return json({ ok: true, summary: { scanned: catalog.homes || 0, detected: 0, catalog } });
      } catch (err) {
        return json({ ok: false, error: 'The feed pull failed: ' + (err.message || err) }, 502);
      }
    }
    const res = await runScheduled(env, user.name + ' (Pull live feed now)');
    if (res.skipped) return json({ ok: false, error: res.skipped }, 409);
    if (res.error) return json({ ok: false, error: 'The feed pull failed: ' + res.error }, 502);
    return json({ ok: true, summary: res });
  }
  if (action === 'assumable.review') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    const res = await reviewAction(env, user, payload);
    return json(res, res.ok ? 200 : 400);
  }
  if (action === 'flag.save' || action === 'flag.reset') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    if (isTestAccountKey(payload.key)) return testAccountAction(env, user, action, payload.key, payload.value, hashPassword);
    const res = action === 'flag.save' ? await saveFlag(env, user, payload.key, payload.value) : await resetFlag(env, user, payload.key);
    return json(res, res.ok ? 200 : 400);
  }
  if (action === 'automation.dismiss') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    if (payload.all) await env.DB.prepare('UPDATE automation_errors SET dismissed = 1').run();
    else await env.DB.prepare('UPDATE automation_errors SET dismissed = 1 WHERE id = ?').bind(Number(payload.id)).run();
    return json({ ok: true });
  }
  if (action === 'email.test') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    const res = await sendTestEmail(env, user, payload);
    return json(res, res.ok ? 200 : 400);
  }
  if (action === 'alert.test') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    const res = await sendTestAlert(env);
    return json(res, res.ok ? 200 : 400);
  }
  if (action === 'gmail.disconnect') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    return json(await gmailDisconnect(env, user));
  }
  if (action === 'event.add') {
    await env.DB.prepare('INSERT INTO events (type, payload, created_at) VALUES (?, ?, ?)').bind(payload.type || 'view', JSON.stringify(payload.data || {}), payload.at || new Date().toISOString()).run();
    return json({ ok: true });
  }
  return json({ ok: false, error: 'Unknown action.' }, 400);
}
async function resetDatabase(env, request) {
  const user = await currentUser(env, request);
  if (!user || user.role !== 'admin') return json({ ok: false, error: 'Admins only.' }, 403);
  // QA issue CHR-06 (Dec 28, 2026): never on the live site (it erases users, contacts and saves). QA only, with RESET typed.
  if (isIndexable(new URL(request.url).hostname)) return json({ ok: false, error: 'Reset is turned off on the live site. To bring data back, use Admin → Backups.' }, 403);
  const body = await request.json().catch(() => ({}));
  if (body.confirm !== 'RESET') return json({ ok: false, error: 'Type RESET to confirm.' }, 400);
  if (env.BACKUPS) await saveBackup(env, { label: 'Before database reset', by: user.name || 'admin' }).catch(() => {});
  await env.DB.batch([...SECURITY_RESET_TABLES, 'user_agreements', 'sessions','ended_sessions','favorites','saved_searches','alerts','events','leads','tasks','task_trash','custom_values','custom_fields','custom_categories','assumable_data','users',...ROOMS_RESET_TABLES,...PLAN_RESET_TABLES,...VENDORS_RESET_TABLES,...SHOWINGS_RESET_TABLES,...AUTOMATION_RESET_TABLES,...AUTH_RESET_TABLES,...PARTNERS_RESET_TABLES,...CRM_RESET_TABLES,...DEALS_RESET_TABLES,...CLOSED_RESET_TABLES,...CLOSED_LOANS_RESET_TABLES,...LOST_LOANS_RESET_TABLES,...REFI_RESET_TABLES,...PRICE_REVIEW_RESET_TABLES,...BUILDER_RATES_RESET_TABLES,...QMI_RESET_TABLES,...PAGE_ACCESS_RESET_TABLES,...NEWSLETTER_RESET_TABLES,...GREETINGS_RESET_TABLES,...PAYMENTS_RESET_TABLES,...LOAN_PAYMENTS_RESET_TABLES,...RENTALS_RESET_TABLES,...INVESTOR_RESET_TABLES].map(table => env.DB.prepare('DELETE FROM ' + table)));
  await ensure(env);
  return json({ ok: true });
}
// Sign-in and account creation (Cloudflare email OTP verification, Google, Facebook) live in auth.js.
let AUTH;
const auth = () => AUTH || (AUTH = makeAuth({ json, cookie, setCookie, hashPassword, checkPassword, publicUser, leadFromSignUp, testAccountEmails }));

// Google sends the admin back here after they allow Gmail access.
async function gmailRoute(env, request, url) {
  const back = status => new Response(null, { status: 302, headers: { location: '/?gmail=' + encodeURIComponent(status) + '#studio/admin' } });
  const user = await currentUser(env, request);
  if (!user || user.role !== 'admin') return back('admins-only');
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return back('not-set-up');
  if (url.pathname === '/api/gmail/connect') {
    const state = crypto.randomUUID();
    const hint = (await env.DB.prepare("SELECT value FROM settings WHERE key = 'outreach_email'").first())?.value || 'realtorjanardhan@gmail.com';
    return new Response(null, { status: 302, headers: { location: gmailConnectUrl(env, url.origin, state, hint), 'Set-Cookie': setCookie('sos_gmail_state', state, 600, true, request) } });
  }
  const clear = setCookie('sos_gmail_state', '', 0, true, request);
  const done = status => { const r = back(status); r.headers.append('Set-Cookie', clear); return r; };
  if (url.searchParams.get('error')) return done('declined');
  if (!url.searchParams.get('state') || url.searchParams.get('state') !== cookie(request, 'sos_gmail_state')) return done('expired');
  try {
    await gmailCallback(env, url.origin, url.searchParams.get('code') || '', user);
    return done('connected');
  } catch (err) {
    await recordErrors(env, null, [{ automation: 'Gmail connection', listing: null, message: err.message || String(err) }]);
    return done('failed');
  }
}

function notFoundPage(indexable) {
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Page not found | Janardhan Vangala, SOS Realty Group</title>
<style>body{margin:0;font:16px/1.6 'DM Sans',Arial,sans-serif;background:#0a1830;color:#fff;display:grid;place-items:center;min-height:100vh;padding:24px;box-sizing:border-box}main{max-width:560px;text-align:center}img{height:64px;margin-bottom:18px}h1{font:500 36px/1.2 Georgia,serif;margin:0 0 10px}p{color:#cbd5e1;margin:0 0 22px}nav{display:flex;flex-wrap:wrap;gap:10px;justify-content:center}a{display:inline-block;padding:10px 16px;border-radius:8px;border:1px solid #c9a24e;color:#fff;text-decoration:none;font-weight:600}a.p{background:#c9a24e;color:#0a1830}small{display:block;margin-top:28px;color:#94a3b8}</style></head>
<body><main><img src="/assets/sos-logo-white.webp" alt="SOS Realty Group"><h1>We couldn’t find that page.</h1><p>The link may be old or mistyped. These will get you where you were going:</p>
<nav><a class="p" href="/homes-for-sale">Search homes</a><a href="/assumable-homes">Assumable homes</a><a href="/mortgage-calculator">Mortgage calculators</a><a href="/contact">Contact Janardhan</a><a href="/">Home page</a></nav>
<small>Janardhan Vangala · SOS Realty Group LLC · (702) 215-1838</small></main></body></html>`;
  return new Response(html, { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', ...(indexable ? {} : { 'X-Robots-Tag': 'noindex' }) } });
}
/* Branding (brand.js): emails sent through the email binding or Resend carry the configured names. */
async function withBrand(env) {
  const brand = await loadBrand(env).catch(() => null);
  if (brand && brand.changed) { env.EMAIL = brandEmailBinding(env.EMAIL, brand); env.__brandJson = s => brand.json(s); }
  env.__brand = brand;
  return brand;
}
const WORKER = {
  /* Task inbox (Dec 31, 2026): Cloudflare Email Routing sends tasks@<domain> here. */
  async email(message, rawEnv, ctx) {
    const env = withSecrets(rawEnv);
    try { await ensure(env); await emailToTask(message, env, { createTask: inboxCreateTask, sendEmail: sendCloudflareOtpEmail }); }
    catch (e) { console.log('task inbox email', e && e.message); try { message.setReject('The task could not be created. Please try again or add it on the site.'); } catch { } }
  },
  async scheduled(event, rawEnv, ctx) {
    const env = withSecrets(rawEnv);
    ctx.waitUntil((async () => {
      await ensure(env);
      await withBrand(env);
      // Every 15 minutes: phone notifications only (showing reminders, the 7 AM task summary).
      if (event.cron === '*/15 * * * *') {
        await runPushSchedule(env).catch(e => console.log('push schedule', e && e.message));
        await runNewsletterTick(env).catch(e => console.log('newsletter', e && e.message));   // 7 AM daily / Monday weekly
        await runPriceNightly(env).catch(e => console.log('price changes nightly', e && e.message));   // 3 AM: saved Price Changes report
        await runQmiTick(env).catch(e => console.log('quick move-in scan', e && e.message));   // 2 builders per run
        await backfillListingDates(env).catch(e => console.log('listing dates', e && e.message));   // review rows found before listing dates were saved
        return;
      }
      // Each job runs even if the other fails. The backup runs first, before the jobs change anything.
      await runBackups(env, recordErrors).catch(() => {});
      await securityCleanup(env).catch(e => console.log('security cleanup', e && e.message));
      await runScheduled(env).catch(() => {});
      await runGreetings(env).catch(() => {});
      await runBuilderRates(env).catch(() => {});
    })());
  },
  /* Security (Dec 30, 2026): every response gets the browser security headers (switchable) and, once, the device cookie. */
  async fetch(request, rawEnv) {
    let res = await WORKER.handle(request, rawEnv);
    try {
      const env = withSecrets(rawEnv);
      const s = env.DB ? await secFlags(env) : { headers: true };
      res = withSecurityHeaders(res, request, s.headers);
      const dc = deviceCookie(request);
      if (dc && res.status === 200 && /text\/html/i.test(res.headers.get('content-type') || '')) { res = new Response(res.body, res); res.headers.append('Set-Cookie', dc); }
    } catch { /* never break a response over a header */ }
    return res;
  },
  async handle(request, rawEnv) {
    const url = new URL(request.url);
    // QA issue CHR-01 (Dec 28, 2026): www.cherishhomesrealty.com (any www. address) goes to the same page on the main address.
    if (/^www\./i.test(url.hostname)) { url.hostname = url.hostname.replace(/^www\./i, ''); url.protocol = 'https:'; return Response.redirect(url.toString(), 301); }
    const env = withSecrets(rawEnv);
    const brand = await withBrand(env);
    // The admin iPhone app (Dec 22, 2026): "Add to Home Screen" reads this. QA gets its own name and icon.
    // Newsletter confirm / unsubscribe / change pages (links in the emails).
    if (url.pathname.startsWith('/nl/')) { await env.DB.batch(NEWSLETTER_SCHEMA.map(q => env.DB.prepare(q))).catch(() => {}); const r = await newsletterRoute(env, request, url); if (r) return r; }
    if (url.pathname === '/share-task') return shareTaskRedirect(url);   // Android Share menu → new task
    if (url.pathname === '/app.webmanifest') {
      const qa = /(^|\.)qa\.|sos-realty-qa\./i.test(url.hostname), s = qa ? '-qa' : '';
      return new Response(JSON.stringify({
        name: qa ? 'SOS Admin (QA)' : 'SOS Admin', short_name: qa ? 'SOS QA' : 'SOS Admin',
        description: 'Cherish Homes Realty admin: today, tasks, contacts and showings.',
        id: '/?app=admin', start_url: '/?app=admin#studio/admin', scope: '/', display: 'standalone', orientation: 'portrait',
        background_color: '#0a1830', theme_color: qa ? '#3b1d5e' : '#0a1830',
        // Android: the installed app appears in the Share menu; shared text becomes a new task (Dec 31, 2026).
        share_target: { action: '/share-task', method: 'GET', params: { title: 'title', text: 'text', url: 'url' } },
        icons: [{ src: `/assets/app/icon-192${s}.png`, sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: `/assets/app/icon-512${s}.png`, sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
          { src: `/assets/app/apple-touch-icon${s}.png`, sizes: '180x180', type: 'image/png' }]
      }), { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'no-cache' } });
    }
    // The admin guide is for signed-in admins only (Help → Admin guide). Everything else outside /api/ is a plain file.
    if (url.pathname === '/docs/admin-guide.md' || url.pathname === '/docs/tools-guide.md' || url.pathname === '/docs/work-log.json') {
      await ensure(env);
      const user = await currentUser(env, request).catch(() => null);
      if (!user || user.role !== 'admin') return new Response('Admins only.', { status: 403, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
      const r = await env.ASSETS.fetch(request);
      const h = new Headers(r.headers); h.set('Cache-Control', 'private, no-store');
      return new Response(r.body, { status: r.status, headers: h });
    }
    // Rooms & Roommates (rooms.js): its own page at /rooms.
    if (url.pathname === '/rooms' || url.pathname === '/rooms/') { const r = roomsPage(url, isIndexable(url.hostname)); return brand ? brandResponse(r, brand) : r; }
    // 100 Day Plan (plan.js): its own page at /plan, admins only.
    if (url.pathname === '/plan' || url.pathname === '/plan/') { await ensure(env); return planPage(url, await currentUser(env, request).catch(() => null)); }
    // Tax cap checker, moving hub and homes by feature (site-pages.js).
    if (request.method === 'GET' && !url.pathname.startsWith('/api/')) { const r = sitePage(url, isIndexable(url.hostname)); if (r) return brand && r.status === 200 ? brandResponse(r, brand) : r; }
    // SEO and AI search (Dec 27, 2026): robots.txt, sitemap.xml, llms.txt and the crawlable page addresses (seo.js).
    if (!url.pathname.startsWith('/api/') && request.method === 'GET') { const r = await seoRoute(env, request, url).catch(() => null); if (r) return brand ? brandResponse(r, brand) : r; }
    // Branding: replaced images and the configured names in pages, scripts and styles (brand.js).
    if (!url.pathname.startsWith('/api/') && brand) { const r = await brandAsset(env, request, url, brand).catch(e => { console.log('brand asset', e && e.message); return null; }); if (r) return r; }
    if (!url.pathname.startsWith('/api/')) {
      const res = await env.ASSETS.fetch(request);
      // QA issue CHR-20 (Dec 28, 2026): a page that doesn't exist gets a proper page with ways forward, not a bare "404".
      if (res.status === 404 && request.method === 'GET' && /text\/html/.test(request.headers.get('Accept') || '')) {
        const page = notFoundPage(isIndexable(url.hostname));
        return brand ? brandResponse(page, brand) : page;
      }
      return res;
    }
    try {
      await ensure(env);
      const client = cookie(request, 'sos_client') || crypto.randomUUID();
      const clientCookie = cookie(request, 'sos_client') ? [] : [setCookie('sos_client', client, 60 * 60 * 24 * 365, false, request)];
      if (url.pathname === '/api/listings' && request.method === 'GET') {
        const body = await publicCatalog(env, url);
        const headers = new Headers({ 'content-type': 'application/json; charset=utf-8', 'cache-control': body && body.cached ? 'public, max-age=60' : 'no-store' });
        return new Response(JSON.stringify(body), { status: 200, headers });
      }
      if (url.pathname === '/api/rooms' || url.pathname.startsWith('/api/rooms/')) return await roomsApi(env, request, url, await currentUser(env, request));
      if (url.pathname === '/api/plan' || url.pathname.startsWith('/api/plan/')) return await planApi(env, request, url, await currentUser(env, request));
      if (url.pathname.startsWith('/api/homes/') && request.method === 'GET') return await featureHomes(env, url);
      if (url.pathname === '/api/session' && request.method === 'GET') {
        const user = await currentUser(env, request);
        const cookies = [...clientCookie];
        const sid = cookie(request, 'sos_session');
        if (user && sid) cookies.push(setCookie('sos_session', sid, 60 * 60 * 24 * 30, true, request));
        return json({ user: publicUser(user) }, 200, cookies);
      }
      if (url.pathname === '/api/state' && request.method === 'GET') {
        const state = await readState(env, request);
        const cookies = [...clientCookie];
        const sid = cookie(request, 'sos_session');
        if (state.user && sid) cookies.push(setCookie('sos_session', sid, 60 * 60 * 24 * 30, true, request));
        return json(state, 200, cookies);
      }
      if (url.pathname === '/api/auth/sign-in' && request.method === 'POST') return auth().signIn(env, request, await request.json());
      if (url.pathname === '/api/auth/2fa' && request.method === 'POST') return auth().twofaVerify(env, request, await request.json());
      if (url.pathname === '/api/auth/2fa/resend' && request.method === 'POST') return auth().twofaResend(env, await request.json());
      if (url.pathname === '/api/auth/sign-up' && request.method === 'POST') return auth().signUp(env, request, await request.json());
      if (url.pathname === '/api/auth/verify' && request.method === 'POST') return auth().verify(env, request, await request.json());
      if (url.pathname === '/api/auth/set-password' && request.method === 'POST') return auth().setPassword(env, request, await request.json());
      if (url.pathname === '/api/auth/resend' && request.method === 'POST') return auth().resend(env, await request.json());
      if (url.pathname === '/api/auth/forgot-password' && request.method === 'POST') return auth().forgotPassword(env, await request.json());
      if (url.pathname === '/api/auth/reset-password' && request.method === 'POST') return auth().resetPassword(env, request, await request.json());
      if (/^\/api\/auth\/(google|facebook)(\/callback)?$/.test(url.pathname) && request.method === 'GET') return auth().oauthRoute(env, request, url);
      if (url.pathname === '/api/auth/sign-out' && request.method === 'POST') {
        const sid = cookie(request, 'sos_session');
        if (sid) await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(sid).run();
        return json({ ok: true }, 200, [setCookie('sos_session', '', 0, true, request)]);
      }
      if ((url.pathname === '/api/gmail/connect' || url.pathname === '/api/gmail/callback') && request.method === 'GET') return gmailRoute(env, request, url);
      if (url.pathname === '/api/calc-pdf' && request.method === 'POST') return await calcPdfRoute(env, request);
      if (url.pathname === '/api/security/not-me' && request.method === 'GET') { await ensure(env); return await notMeRoute(env, url); }
      if (url.pathname === '/api/task-inbox' && request.method === 'POST') { await ensure(env); return await inboxRoute(env, request, { createTask: inboxCreateTask }); }
      if (url.pathname === '/api/task-tokens' && request.method === 'POST') { await ensure(env); return await tokenAction(env, await currentUser(env, request), await request.json().catch(() => ({}))); }
      if (url.pathname === '/api/agreements' || url.pathname.startsWith('/api/agreements/')) { await ensure(env); return await agreementsRoute(env, request, url, await currentUser(env, request)); }
      if (url.pathname === '/api/sessions' && request.method === 'POST') { await ensure(env); return await sessionsAction(env, await currentUser(env, request), cookie(request, 'sos_session'), await request.json().catch(() => ({}))); }
      if (url.pathname === '/api/task-image' || url.pathname.startsWith('/api/task-image/')) { await ensure(env); return await taskImageRoute(env, request, url, await currentUser(env, request).catch(() => null)); }
      if (url.pathname === '/api/mutate' && request.method === 'POST') {
        const body = await request.json();
        try {
          return await mutate(env, request, body);
        } catch (error) {
          // Automation actions report their failures by email as well.
          if (body && /^(assumable\.|flag\.|alert\.|gmail\.)/.test(String(body.action))) {
            await recordErrors(env, null, [{ automation: 'Admin action ' + body.action, listing: body.payload && (body.payload.key || body.payload.listingKey) || null, message: error.message || String(error) }]).catch(() => {});
          }
          throw error;
        }
      }
      if (url.pathname === '/api/reset' && request.method === 'POST') return resetDatabase(env, request);
      if (url.pathname.startsWith('/api/backup') && request.method === 'GET') return backupRoute(env, request, url);
      return json({ ok: false, error: 'Not found.' }, 404);
    } catch (error) {
      return json({ ok: false, error: error.message || 'Database error.' }, 500);
    }
  }
};
export default WORKER;
