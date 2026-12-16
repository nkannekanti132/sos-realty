CREATE TABLE IF NOT EXISTS assumable_data (
  unique_id TEXT PRIMARY KEY,
  listing_key TEXT UNIQUE NOT NULL,
  interest_rate REAL,
  remaining_balance REAL,
  down_payment_required REAL,
  rental_restrictions TEXT NOT NULL DEFAULT 'Not known',
  balance_loan_term INTEGER
);
CREATE TABLE IF NOT EXISTS custom_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  icon TEXT,
  badge TEXT,
  note TEXT
);
CREATE TABLE IF NOT EXISTS custom_fields (
  id TEXT PRIMARY KEY,
  category_id TEXT,
  name TEXT NOT NULL,
  type TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS custom_values (
  listing_key TEXT NOT NULL,
  field_id TEXT NOT NULL,
  value TEXT NOT NULL,
  PRIMARY KEY (listing_key, field_id)
);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT,
  role TEXT NOT NULL,
  phone TEXT,
  created_at TEXT NOT NULL,
  google_id TEXT,
  facebook_id TEXT,
  email_verified INTEGER NOT NULL DEFAULT 0,
  email_verified_at TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS login_codes (
  id TEXT PRIMARY KEY,
  purpose TEXT NOT NULL,
  email TEXT NOT NULL,
  user_id INTEGER,
  pending TEXT,
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  used INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS login_codes_email ON login_codes (email, created_at);
CREATE TABLE IF NOT EXISTS otp_sends (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,
  sent_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS otp_sends_email ON otp_sends (email, sent_at);
CREATE TABLE IF NOT EXISTS leads (
  id TEXT PRIMARY KEY,
  name TEXT,
  email TEXT,
  phone TEXT,
  intent TEXT,
  source TEXT,
  home TEXT,
  message TEXT,
  status TEXT NOT NULL DEFAULT 'New',
  submitted_at TEXT NOT NULL,
  sample INTEGER NOT NULL DEFAULT 0,
  -- CRM columns (added by crm.js on start-up when missing)
  lead_type TEXT,
  tags TEXT NOT NULL DEFAULT '[]',
  starred INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  assigned_to TEXT,
  next_follow_up TEXT,
  last_contacted_at TEXT,
  updated_at TEXT,
  user_id INTEGER,
  client_id TEXT,
  profile TEXT NOT NULL DEFAULT '{}',
  transaction_type TEXT,
  -- name above is derived: first_name + ' ' + last_name
  first_name TEXT,
  last_name TEXT,
  date_of_birth TEXT,
  referred_by TEXT,
  credit_score INTEGER,       -- last known, 300-850
  credit_score_date TEXT      -- when that score was checked
);
CREATE TABLE IF NOT EXISTS lead_notes (
  id TEXT PRIMARY KEY,
  lead_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  body TEXT,
  outcome TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS lead_notes_lead ON lead_notes (lead_id, created_at);
CREATE TABLE IF NOT EXISTS favorites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  client_id TEXT,
  home_id INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS saved_searches (
  id TEXT PRIMARY KEY,
  user_id INTEGER,
  client_id TEXT,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS alerts (
  id TEXT PRIMARY KEY,
  user_id INTEGER,
  client_id TEXT,
  payload TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL,
  payload TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  task TEXT NOT NULL,
  owner TEXT,
  sub_owner TEXT,
  priority TEXT NOT NULL DEFAULT '3',
  frequency TEXT NOT NULL DEFAULT 'One-time',
  status TEXT NOT NULL DEFAULT 'Not started',
  due_date TEXT,
  category TEXT,
  lead_id TEXT,              -- the contact (lead or client) this task is about
  running_notes TEXT,        -- JSON list of { id, text, at, by, editedAt, editedBy }, oldest first
  next_task_id TEXT,         -- repeating tasks: the task created when this one was marked Done
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings ( key TEXT PRIMARY KEY, value TEXT, updated_by TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS assumable_review ( listing_key TEXT PRIMARY KEY, mls_number TEXT, address TEXT, city TEXT, list_price REAL, mls_status TEXT, match_type TEXT, matched_field TEXT, matched_term TEXT, matched_snippet TEXT, remarks_hash TEXT, keyword_removed INTEGER NOT NULL DEFAULT 0, review_status TEXT NOT NULL DEFAULT 'New', reject_reason TEXT, reviewed_by TEXT, reviewed_at TEXT, verified INTEGER, verified_by TEXT, verified_at TEXT, agent_name TEXT, agent_first_name TEXT, agent_email TEXT, email_status TEXT NOT NULL DEFAULT 'Not sent', email_sent_at TEXT, email_draft_id TEXT, email_error TEXT, first_detected_at TEXT NOT NULL, last_checked_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS automation_errors ( id INTEGER PRIMARY KEY AUTOINCREMENT, automation TEXT NOT NULL, listing_key TEXT, message TEXT NOT NULL, created_at TEXT NOT NULL, notified INTEGER NOT NULL DEFAULT 0, notify_error TEXT, dismissed INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS audit_log ( id INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT, action TEXT NOT NULL, target TEXT, old_value TEXT, new_value TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS do_not_contact ( email TEXT PRIMARY KEY, added_by TEXT, added_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS gmail_auth ( id INTEGER PRIMARY KEY CHECK (id = 1), email TEXT NOT NULL, refresh_token TEXT NOT NULL, connected_at TEXT NOT NULL);

-- Builder Deals for the New Construction page (managed in Admin > Builder deals; created by deals.js on start-up)
CREATE TABLE IF NOT EXISTS builder_deals (
  id TEXT PRIMARY KEY,
  builder TEXT NOT NULL,
  community TEXT,
  city TEXT,
  title TEXT NOT NULL,
  details TEXT,
  deal_type TEXT,
  amount TEXT,
  starts_on TEXT,
  ends_on TEXT,
  link TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Closed Homes (Admin > Closed homes; created by closed.js on start-up). First and last name come from the linked lead.
CREATE TABLE IF NOT EXISTS closed_homes (
  id TEXT PRIMARY KEY,
  lead_id TEXT NOT NULL,        -- leads.id (the lead's unique ID)
  side TEXT,                    -- Buyer / Seller / Both
  builder TEXT,
  sale_price INTEGER,
  address TEXT,
  financing TEXT,               -- Cash / Loan / Assumable
  note_rate REAL,               -- percent
  buydown TEXT,
  loan_term INTEGER,            -- years
  rate_type TEXT,               -- Fixed / ARM
  lender TEXT,
  close_date TEXT,              -- Year is derived from this
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS closed_homes_lead ON closed_homes (lead_id);

-- Closed Loans (Admin > Closed loans; created by closed-loans.js on start-up). First and last name come from the linked lead; Current LTV and Year are worked out.
CREATE TABLE IF NOT EXISTS closed_loans (
  id TEXT PRIMARY KEY,
  lead_id TEXT NOT NULL,           -- leads.id (the lead's unique ID)
  internal_loan_no TEXT,
  external_loan_no TEXT,  -- lender's loan number
  loan_officer TEXT,
  company TEXT,
  lender TEXT,
  realtor TEXT,
  realtor_phone TEXT,
  realtor_email TEXT,
  state TEXT,
  city TEXT,
  county TEXT,
  zip TEXT,
  address TEXT,
  interest_rate REAL,  -- percent
  sale_price INTEGER,
  appraised_value INTEGER,
  current_value INTEGER,  -- current market value
  down_payment INTEGER,
  loan_amount INTEGER,
  outstanding_balance INTEGER,
  mi_payment REAL,  -- monthly
  loan_type TEXT,
  loan_purpose TEXT,
  occupancy TEXT,
  structure TEXT,  -- house structure
  loan_term INTEGER,  -- years
  buydown TEXT,
  closing_date TEXT,  -- Year is derived from this
  funding_date TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS closed_loans_lead ON closed_loans (lead_id);

-- Client greetings log (Admin > Greetings; created by greetings.js on start-up). One row per birthday wish or loan anniversary email sent, drafted, skipped or failed.
CREATE TABLE IF NOT EXISTS greeting_log (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,              -- Birthday / Loan anniversary
  lead_id TEXT NOT NULL,           -- leads.id
  ref_id TEXT NOT NULL DEFAULT '', -- closed_loans.id for anniversaries
  occasion TEXT NOT NULL,          -- this year's date of the birthday or anniversary
  mode TEXT NOT NULL,              -- test (Production = No) / live
  trigger TEXT,
  to_email TEXT,                   -- where it actually went
  intended_email TEXT,             -- the client's email
  subject TEXT,
  status TEXT NOT NULL,
  error TEXT,
  message_id TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS greeting_log_once ON greeting_log (kind, lead_id, ref_id, occasion, mode);

-- Closed Home Payments (Admin > Home payments; created by payments.js on start-up). One row per closed home.
-- Name, address and purchase price come from the closed home and its lead. Dollar amounts are stored; percents, and the After Tax Amount, are worked out.
CREATE TABLE IF NOT EXISTS closed_home_payments (
  id TEXT PRIMARY KEY,
  closed_home_id TEXT NOT NULL UNIQUE, -- closed_homes.id
  gross_commission REAL,             -- % = of purchase price
  incentive REAL,                    -- commission incentive; % = of purchase price
  net_commission REAL,               -- % = of purchase price
  jana_status TEXT,
  jana_comments TEXT,
  tax_pct REAL,                      -- After Tax Amount = net less this %
  neetha_commission REAL,            -- % = of net commission
  neetha_status TEXT,
  neetha_date TEXT,
  neetha_comments TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Closed Loan Payments (Admin > Loan payments; created by loan-payments.js on start-up). One row per closed loan.
-- Only typed fields are stored. Net Comp, Tri Valley Processing Fee, Admin Fee, Final Compensation, Final Reimbursement,
-- Net %, After Tax Amount and Neetha Payment are worked out by the formulas in loan-payments.js. Deductions are stored negative.
CREATE TABLE IF NOT EXISTS closed_loan_payments (
  id TEXT PRIMARY KEY,
  closed_loan_id TEXT NOT NULL UNIQUE, -- closed_loans.id
  channel TEXT,                      -- NDC / LF / Broker
  employment TEXT,                   -- W2 / 1099 / LF
  lender_comp REAL,
  uw_fee REAL,
  lender_credit REAL,
  broker_comp REAL,
  third_party REAL,
  credit_paid_by TEXT,
  appraisal_paid_by TEXT,
  credit_report_fee REAL,
  appraisal_fee REAL,
  voe_fee REAL,
  borrower_processing_fee REAL,
  jana_status TEXT,
  jana_comments TEXT,
  payment_pct REAL,                  -- % of Payment (Neetha)
  neetha_status TEXT,
  neetha_date TEXT,
  neetha_comments TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Turnkey rentals (Admin > Turnkey rentals; created by rentals.js on start-up). Active Trestle listings with a tenant or lease in place,
-- found by MLS lease fields, remark rules and Cloudflare Workers AI. Investor figures (rent per sq ft, yields, GRM) are worked out, not stored.
CREATE TABLE IF NOT EXISTS rental_listings (
  listing_key TEXT PRIMARY KEY,
  mls_number TEXT, address TEXT, city TEXT, mls_status TEXT,
  list_price REAL, living_area REAL, beds INTEGER, baths REAL, tax_annual REAL, hoa_monthly REAL,
  source TEXT,                      -- Trestle fields / Public remarks / Agent remarks / AI
  confidence TEXT,                  -- High / Medium / Low
  matched_snippet TEXT,
  rent_detected REAL, rent_source TEXT, rent_override REAL,   -- monthly rent; the admin's figure wins
  lease_end TEXT, lease_end_override TEXT, lease_term TEXT, tenant_pays TEXT, occupant_type TEXT,
  ai_checked_hash TEXT, ai_result TEXT, ai_error TEXT,   -- remarks are re-sent to the AI only when they change
  remarks_hash TEXT,
  review_status TEXT NOT NULL DEFAULT 'New', -- New / Posted / Posted automatically / Not a rental / Removed / Off market
  reviewed_by TEXT, reviewed_at TEXT, notes TEXT,
  first_detected_at TEXT NOT NULL,
  last_checked_at TEXT NOT NULL
);

-- Investor access (investor.js). A signed Investor Access Agreement unlocks addresses, photos and listing details
-- of assumable and turnkey rental properties. Until then visitors get numbers and zip codes only, under anonymous deal numbers.
CREATE TABLE IF NOT EXISTS investor_agreements (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,         -- users.id
  email TEXT, name TEXT,
  signed_name TEXT NOT NULL,        -- the typed signature
  version TEXT NOT NULL,            -- hash of the agreement text signed; a new text needs a new signature
  agreement_text TEXT,              -- the exact text signed
  accepted_at TEXT NOT NULL, ip TEXT, user_agent TEXT,
  revoked_at TEXT, revoked_by TEXT
);
CREATE INDEX IF NOT EXISTS investor_agreements_user ON investor_agreements (user_id);
