/**
 * Assumable listing automation for SOS Realty.
 *
 *  - Feature flags (one registry, shown on the admin Configuration page).
 *  - Keyword detection in Public Remarks and Agent Remarks (PrivateRemarks).
 *  - The "Assumable Listing for Review" queue and the per-listing Verified tag.
 *  - Emails to listing agents through Gmail: a draft or a direct send.
 *  - Error alerts: any automation failure is emailed to the configured address.
 *
 * Agent Remarks are used here only to detect and verify. They are never sent to the public site.
 */

/* ---------- Tables ---------- */
import { labelTitle, labelName, labelText, labelHtml } from './email-label.js';
import { addColumn } from './db-columns.js';
export const AUTOMATION_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY, value TEXT, updated_by TEXT, updated_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS assumable_review (
    listing_key TEXT PRIMARY KEY, mls_number TEXT, address TEXT, city TEXT, list_price REAL, mls_status TEXT,
    match_type TEXT, matched_field TEXT, matched_term TEXT, matched_snippet TEXT, remarks_hash TEXT,
    keyword_removed INTEGER NOT NULL DEFAULT 0,
    review_status TEXT NOT NULL DEFAULT 'New', reject_reason TEXT, reviewed_by TEXT, reviewed_at TEXT,
    verified INTEGER, verified_by TEXT, verified_at TEXT,
    agent_name TEXT, agent_first_name TEXT, agent_email TEXT,
    email_status TEXT NOT NULL DEFAULT 'Not sent', email_sent_at TEXT, email_draft_id TEXT, email_error TEXT,
    first_detected_at TEXT NOT NULL, last_checked_at TEXT NOT NULL, loan_hints TEXT)`,
  `CREATE TABLE IF NOT EXISTS automation_errors (
    id INTEGER PRIMARY KEY AUTOINCREMENT, automation TEXT NOT NULL, listing_key TEXT, message TEXT NOT NULL,
    created_at TEXT NOT NULL, notified INTEGER NOT NULL DEFAULT 0, notify_error TEXT, dismissed INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT, action TEXT NOT NULL, target TEXT,
    old_value TEXT, new_value TEXT, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS do_not_contact (
    email TEXT PRIMARY KEY, added_by TEXT, added_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS gmail_auth (
    id INTEGER PRIMARY KEY CHECK (id = 1), email TEXT NOT NULL, refresh_token TEXT NOT NULL, connected_at TEXT NOT NULL)`
];
/** Tables cleared by "Reset database". The Gmail connection is kept. */
export const AUTOMATION_RESET_TABLES = ['assumable_review', 'automation_errors', 'audit_log', 'do_not_contact', 'settings'];

/* ---------- Feature flag registry ----------
 * Add a flag here and the Configuration page shows it in its group. No new screen is needed.
 * type: yesno | text | longtext | gmail
 * confirm: the value that asks the admin to confirm before saving.
 */
/** The Investor Access Agreement shown before assumable and turnkey rental details are unlocked (editable in Configuration). */
export const DEFAULT_AGREEMENT = [
  'INVESTOR ACCESS AND CONFIDENTIALITY AGREEMENT',
  '',
  'SOS Realty Group LLC ("SOS Realty") gives registered users access to details of assumable-loan and turnkey rental (tenant in place) properties, including addresses, photos and listing information (the "Information"). In return for that access, you agree:',
  '',
  '1. Confidentiality. You will keep the Information confidential and use it only to evaluate buying the property for yourself or an entity you control. You will not copy, publish, post or share it with anyone else, except your own lender, attorney or tax adviser who agrees to keep it confidential.',
  '',
  '2. Working through SOS Realty. You will not contact the seller, the tenant, or the listing agent about a property you learned of here, or visit or enter the property, except through Janardhan Vangala / SOS Realty, unless SOS Realty agrees in writing.',
  '',
  '3. No guarantee. The Information comes from MLS listings and other sources and is not verified. Interest rates, balances, rents, lease terms and figures such as yields are estimates and may be wrong or out of date. You will confirm everything yourself, review the actual loan and lease documents, and get your own legal, tax and financial advice before making an offer.',
  '',
  '4. No agency created. Signing this agreement does not by itself create a buyer agency relationship. Any representation will be in a separate written agreement.',
  '',
  '5. Contact. You agree that SOS Realty may contact you by phone, text or email about properties and services. You can opt out at any time.',
  '',
  '6. Access. SOS Realty may suspend or end your access at any time. This agreement stays in effect for 12 months after your last access to the Information.',
  '',
  'By typing your full legal name and selecting "I agree", you sign this agreement electronically, and your electronic signature has the same effect as a handwritten one.'
].join('\n');

export const FLAGS = [
  { key: 'review_and_post', group: 'Assumable Listings', name: 'Review and Post', type: 'yesno', def: 'Yes', confirm: 'No',
    info: 'Yes = assumable listings wait in "Assumable Listing for Review" until an admin approves them. No = exact keyword matches post to the website straight away. "Not assumable" mentions and related wording always wait for review.',
    confirmText: 'Assumable listings will post to the website without review. Continue?' },
  { key: 'assumable_match', group: 'Assumable Listings', name: 'Match phrases', type: 'longtext',
    def: 'assumable loan\nassumable financing\nassumable mortgage\nloan is assumable\nassumption of the loan',
    info: 'One phrase per line. A listing is flagged when Public or Agent Remarks contain any of these, in any capitalization. The built-in check for “assumable”, including common misspellings, always runs as well.' },
  { key: 'assumable_block', group: 'Assumable Listings', name: 'Not assumable phrases', type: 'longtext',
    def: 'not assumable\nnon-assumable\nnonassumable\ncannot be assumed\ncan\'t be assumed',
    info: 'One phrase per line. Remarks that contain one of these wait for review as a possible negative mention and are never posted automatically. “Not assumable” and similar wording are also caught by the built-in check.' },
  { key: 'assumable_related', group: 'Assumable Listings', name: 'Related phrases', type: 'longtext',
    def: 'assumption\ntake over the loan\ntake over the mortgage\ntake over the payments',
    info: 'One phrase per line. Weaker matches. These always wait in Assumable for review, even when Review and Post is No.' },
  { key: 'verified_definition', group: 'Assumable Listings', name: 'Verified — definition', type: 'longtext',
    def: 'Details like Current Interest Rate, Remaining Loan Balance and terms, Monthly Payment are verified.',
    info: 'The text shown in the ⓘ next to the Verified tag, in the admin portal and on the website.' },
  // Assumption vs a new loan (the comparison on the Assumable properties pages and its PDF).
  { key: 'compare_rate', group: 'Assumable Comparison', name: '30-year new loan rate', type: 'number', def: '7.000', min: 0.5, max: 20, step: 0.001, unit: '%',
    info: 'Today’s rate for a new 30-year loan. Each assumable loan is compared with a new loan at this rate: the monthly payment, the down payment and the difference.' },
  { key: 'compare_term', group: 'Assumable Comparison', name: 'New loan term', type: 'number', def: '30', min: 5, max: 40, step: 1, unit: 'years',
    info: 'The term of the new loan in the comparison.' },
  { key: 'compare_down_pct', group: 'Assumable Comparison', name: 'New loan down payment', type: 'number', def: '25', min: 0, max: 100, step: 0.5, unit: '%',
    info: 'Down payment for the new loan, as a percent of the list price. Loan-to-value is 100% minus this.' },
  { key: 'compare_taxes', group: 'Assumable Comparison', name: 'Property taxes per month', type: 'number', def: '200', min: 0, max: 10000, step: 1, unit: '$',
    info: 'Used when the listing has no annual tax amount. Taxes are the same for both, so they do not change the difference.' },
  { key: 'compare_insurance', group: 'Assumable Comparison', name: 'Homeowners insurance per month', type: 'number', def: '200', min: 0, max: 10000, step: 1, unit: '$',
    info: 'The same for both, so it does not change the difference. The seller’s current insurance amount may be lower.' },
  { key: 'compare_mi_pct', group: 'Assumable Comparison', name: 'Mortgage insurance (new loan)', type: 'number', def: '0.5', min: 0, max: 3, step: 0.01, unit: '% a year',
    info: 'Added to the new loan only when its down payment is under 20%, as a percent of the loan amount per year. Approximate. 0 leaves it out.' },
  { key: 'compare_disclaimer', group: 'Assumable Comparison', name: 'Comparison disclaimer', type: 'longtext',
    def: 'Estimates for comparison only, not a loan offer or a commitment to lend. Taxes, insurance and mortgage insurance are approximate. An assumption needs the loan servicer’s approval of the buyer, and the new loan rate depends on credit, the lender and the market on the day you lock.',
    info: 'Shown under the comparison and printed on the PDF.' },
  // Admin → Review → Builder Rate Offers.
  { key: 'builder_rates_daily', group: 'Builder Rate Offers', name: 'Scan builder websites daily', type: 'yesno', def: 'Yes',
    info: 'Yes = every morning the site reads each builder’s offer page and adds any new rate offers as New, for you to verify. You can always scan by hand.' },
  { key: 'builder_rates_model', group: 'Builder Rate Offers', name: 'AI model', type: 'text', def: '@cf/google/gemma-4-26b-a4b-it',
    info: 'The Workers AI model that reads builder pages. If it fails, the site tries its standard models.' },
  // Newsletter (Admin → Newsletter): daily and weekly emails of assumable homes and turnkey rentals, sent through Resend.
  { key: 'nl_send', group: 'Newsletter', name: 'Send to subscribers', type: 'yesno', def: 'No', confirm: 'Yes',
    info: 'No = test mode: the daily and weekly editions go only to the Test emails below (one signer version and one teaser version each), never to subscribers. Yes = editions go to every confirmed subscriber at 7 AM Las Vegas time.',
    confirmText: 'The newsletter will now go to every confirmed subscriber. Continue?' },
  { key: 'nl_test_emails', group: 'Newsletter', name: 'Test emails', type: 'emaillist', optional: true, def: '',
    info: 'Where test editions go (Send test, and the scheduled editions while Send to subscribers is No). Empty = the To Email under Agent Emails.' },
  { key: 'nl_from_email', group: 'Newsletter', name: 'From email', type: 'email', def: 'newsletter@cherishhomesrealty.com',
    info: 'Must be on the domain you verified in Resend (resend.com → Domains).' },
  { key: 'nl_from_name', group: 'Newsletter', name: 'From name', type: 'text', def: 'Janardhan Vangala · SOS Realty', info: 'The sender name people see in their inbox.' },
  { key: 'nl_reply_to', group: 'Newsletter', name: 'Reply-to email', type: 'emaillist', optional: true, def: '',
    info: 'Where replies to the newsletter go. Empty = replies go to the From email.' },
  { key: 'nl_address', group: 'Newsletter', name: 'Mailing address', type: 'text', def: 'SOS Realty Group LLC, 3450 E. Russell Rd, Suite 209, Las Vegas, NV 89120',
    info: 'The postal address printed at the bottom of every newsletter. Required by US law (CAN-SPAM) for marketing email: a street address, PO box or private mailbox. Nothing is sent while it is empty.' },
  { key: 'nl_footer', group: 'Newsletter', name: 'Footer', type: 'longtext',
    def: 'Janardhan Vangala, REALTOR® · Nevada license S.0199103\nSOS Realty Group LLC · Broker: Sergio Osorio, B.143998',
    info: 'Shown above the mailing address in every newsletter: your name, license and brokerage (Nevada advertising rules require the brokerage name).' },
  { key: 'nl_intro', group: 'Newsletter', name: 'Intro', type: 'longtext',
    def: 'Here are the newest assumable-loan homes and turnkey rentals in the Las Vegas Valley.',
    info: 'The first lines of every newsletter, after "Hi {first name},".' },
  { key: 'nl_daily', group: 'Newsletter', name: 'Daily edition', type: 'yesno', def: 'Yes',
    info: 'Yes = 7 AM every day with new deals since the last daily edition (nothing is sent on a day with nothing new).' },
  { key: 'nl_weekly', group: 'Newsletter', name: 'Weekly edition', type: 'yesno', def: 'Yes',
    info: 'Yes = Mondays at 7 AM: the week’s new deals plus the lowest assumable rates and highest-yield rentals.' },
  // Admin → Review → Builder Quick Move-in Homes.
  { key: 'my_listing_agent', group: 'Featured Listings', name: 'Listing agent name', type: 'text', def: 'Janardhan Vangala',
    info: 'Featured listings shows the homes for sale where this person is the listing agent, exactly as the name appears in the MLS (Matrix → listing → List Agent).' },
  { key: 'my_listing_agent_id', group: 'Featured Listings', name: 'Listing agent MLS ID (optional)', type: 'text', def: '', optional: true,
    info: 'Your agent ID in the MLS. When set, it is used instead of the name, which is more reliable.' },
  { key: 'qmi_daily', group: 'Builder Quick Move-in Homes', name: 'Scan builder websites daily', type: 'yesno', def: 'Yes',
    info: 'Yes = about once a day the site reads each builder’s Las Vegas pages (2 builders every 15 minutes, opening pages that need it in Cloudflare’s browser) and updates the quick move-in homes: new ones added, sold ones marked Gone. It uses the same AI model as Builder Rate Offers. MLS new-construction homes are always shown.' },
  // Admin → Price Changes.
  { key: 'relist_days', group: 'Price Changes', name: 'Relisted: look back', type: 'number', def: '180', min: 7, max: 730, step: 1, unit: 'days',
    info: 'An active listing is shown as Relisted when the same address was Withdrawn, Canceled or Expired within this many days before it came back on the market. Its price change is then measured from the earlier listing.' },
  { key: 'price_check_pct', group: 'Price Changes', name: 'Unusual change: flag at', type: 'number', def: '50', min: 10, max: 95, step: 1, unit: '%',
    info: 'A price change this large (up or down) that is not a clear typo is flagged "Verify price" so you can check it. Prices off by a factor of 10, 100 or 1,000 are always flagged as a likely typo.' },
  { key: 'review_and_send_email', group: 'Agent Emails', name: 'Review and Send Email', type: 'yesno', def: 'Yes', confirm: 'No',
    info: 'An email to the listing agent is created automatically when a listing is detected. Yes = it is saved as a draft in the Gmail account below for you to review and send. No = it is sent directly.',
    confirmText: 'Emails will go to listing agents without review. Continue?' },
  { key: 'outreach_email', group: 'Agent Emails', name: 'Email', type: 'gmail', def: 'realtorjanardhan@gmail.com',
    info: 'The Gmail account that agent emails are drafted in or sent from. Replies come here, and automation error alerts are sent here. Gmail accounts only.' },
  { key: 'production', group: 'Agent Emails', name: 'Production', type: 'yesno', def: 'No', confirm: 'Yes',
    info: 'No = test mode: every automatic email (agent emails, birthday wishes and loan anniversaries) is sent from the Email above to the To Email below, never to a real agent or client. The subject starts with [TEST] and the email says who it would have gone to. Yes = agent emails go to the listing agent from the listing, and greetings go to the client\'s email on the lead.',
    confirmText: 'Automatic emails will now go to real listing agents and clients. Continue?' },
  { key: 'to_email', group: 'Agent Emails', name: 'To Email', type: 'email', def: 'realtorjanardhan@gmail.com',
    info: 'Used only while Production is No: every automatic email (agent emails, birthday wishes, loan anniversaries) is addressed here instead of to the real person. Any email address works.' },
  { key: 'bcc_emails', group: 'Agent Emails', name: 'BCC emails', type: 'emaillist', optional: true, def: '',
    info: 'Hidden copies (BCC) of every assumable-loan email to agents, birthday wish, loan anniversary and home closing anniversary go to these addresses. Separate several with commas (up to 10). Used when Production is Yes; while Production is No, test emails are not copied (use "Also send to the BCC addresses" in Send a test email to check). Sign-in codes and error alerts are never copied. Leave empty for no BCC.' },
  { key: 'send_as_email', group: 'Agent Emails', name: 'Send as', type: 'email', optional: true, def: '',
    info: 'Optional. The From address agent emails, birthday wishes and anniversaries show, for example your cherishhomesrealty.com address. It must be set up first in the connected Gmail account under Settings → Accounts and Import → Send mail as (Gmail sends it through Resend). Empty = emails come from the Gmail address above. Replies go to this address.' },
  { key: 'sender_name', group: 'Agent Emails', name: 'Sender name', type: 'text', def: 'Janardhan Vangala',
    info: 'Used for {SenderName} in the email template.' },
  { key: 'sender_phone', group: 'Agent Emails', name: 'Sender phone', type: 'text', def: '(702) 215-1838',
    info: 'Used for {SenderPhone} in the email template.' },
  { key: 'email_subject', group: 'Agent Emails', name: 'Email subject', type: 'text',
    def: 'Assumable Loan Inquiry: {Address} (MLS #{MLSNumber})',
    info: 'Placeholders: {AgentFirstName} {Address} {MLSNumber} {ListPrice} {SenderName} {SenderPhone} {SenderEmail}' },
  { key: 'email_body', group: 'Agent Emails', name: 'Email body', type: 'longtext',
    def: [
      'Dear {AgentFirstName},',
      '',
      'I hope this message finds you well. My name is Janardhan Vangala, and I am a real estate agent with SOS Realty Group in Las Vegas.',
      '',
      'I noticed in the remarks for your listing at {Address} (MLS #{MLSNumber}) that the seller\'s existing loan may be assumable by the buyer. I work with a large number of investors who are actively looking for properties with assumable financing, including VA loans that can be assumed by non-VA buyers. I am building a database of assumable loan details for these investors, so that I can quickly match qualified buyers with listings such as yours.',
      '',
      'I have filled in the details I could find in your remarks. I would be grateful if you could confirm them and complete the remaining items below:',
      '',
      '{LoanTable}',
      '',
      'If it is easier, please feel free to reply with the details in any format, or call me at 702.215.1838. Thank you for your time, and I look forward to hearing from you.',
      '',
      'Sincerely,',
      '',
      'Janardhan Vangala',
      'S.0199103',
      'SOS Realty Group',
      '3450 E Russell Rd Unit 209, Las Vegas NV 89120',
      'Cell: 702.215.1838',
      'realtorjanardhan@gmail.com'
    ].join('\n'),
    info: 'Placeholders: same as the subject, plus {LoanTable}: the loan details table (type of loan, interest rate, balance, term, monthly payment, servicer, assumption fee, non-VA buyer, rental restrictions). Rows found in the listing remarks, or entered by you for the listing, are filled in and marked "please confirm"; the agent fills the rest. Emails go out formatted (with the table) plus a plain-text copy.' },
  { key: 'email_disclaimer', group: 'Agent Emails', name: 'Email disclaimer', type: 'longtext', optional: true,
    def: [
      'Disclaimer: This email is a request for information about the loan on the listing named above, sent by {SenderName}, a licensed real estate professional with SOS Realty Group LLC, on behalf of prospective buyers. It is not an offer to purchase, a contract or a commitment of any kind, and it does not create an agency relationship with you or your seller.',
      '',
      'Whether a loan can be assumed, and on what terms, is decided by the loan servicer and the loan program (FHA, VA, USDA or other). Any assumption requires the buyer to qualify and the servicer to approve. Loan details you share may be kept in our database of assumable loans and shared with our buyers and investors so they can evaluate a possible assumption; we do not share your contact details or any personal information about the seller. Nothing in this email is legal, tax or financial advice.',
      '',
      'This email is intended only for the person it is addressed to. If you received it by mistake, please let us know and delete it. If you would prefer not to receive emails like this, reply with "Unsubscribe".',
      '',
      'Janardhan Vangala, Nevada Real Estate License S.0199103 · SOS Realty Group LLC · Broker: Sergio Osorio, Nevada Broker License B.143998 · 3450 E Russell Rd, Unit 209, Las Vegas, NV 89120 · Equal Housing Opportunity'
    ].join('\n'),
    info: 'Added at the bottom of every assumable-loan email to listing agents, below a line. Same placeholders as the subject. Leave empty and save to send no disclaimer. Your license, broker and office address are in the last line.' },
  { key: 'birthday_emails', group: 'Client Greetings', name: 'Birthday wishes', type: 'yesno', def: 'Yes', confirm: 'No',
    info: 'Yes = every lead with a Date of Birth and an email gets a birthday email on their birthday (Pacific time), once a year. Archived leads and addresses on the do-not-contact list are skipped. Follows Production and To Email above.',
    confirmText: 'Birthday wishes will stop. Continue?' },
  { key: 'anniversary_emails', group: 'Client Greetings', name: 'Loan anniversaries', type: 'yesno', def: 'Yes', confirm: 'No',
    info: 'Yes = every closed loan gets an anniversary email to its lead on each anniversary of the Closing/Signing Date (Pacific time), from the first anniversary on. Follows Production and To Email above.',
    confirmText: 'Loan anniversary emails will stop. Continue?' },
  { key: 'greetings_review', group: 'Client Greetings', name: 'Review greeting emails', type: 'yesno', def: 'No',
    info: 'No = greetings are sent automatically. Yes = they are saved as drafts in the Gmail account above for you to review and send.' },
  { key: 'birthday_subject', group: 'Client Greetings', name: 'Birthday subject', type: 'text', def: 'Happy Birthday, {FirstName}!',
    info: 'Placeholders: {FirstName} {LastName} {SenderName} {SenderPhone} {SenderEmail}' },
  { key: 'birthday_body', group: 'Client Greetings', name: 'Birthday email', type: 'longtext',
    def: [
      'Hi {FirstName},',
      '',
      'Wishing you a very happy birthday! I hope your day is filled with good company, great food and everything that makes you smile.',
      '',
      'Thank you for being part of the SOS Realty family. If there is ever anything I can do for you, your family or your friends, I am always just a call away.',
      '',
      'Warm wishes,',
      '{SenderName}, SOS Realty Group LLC',
      '{SenderPhone} · {SenderEmail}'
    ].join('\n'),
    info: 'Same placeholders as the birthday subject.' },
  { key: 'anniversary_subject', group: 'Client Greetings', name: 'Loan anniversary subject', type: 'text', def: 'Happy {Years}-year loan anniversary, {FirstName}!',
    info: 'Placeholders: {FirstName} {LastName} {Years} {YearsText} {Address} {CloseDate} {Lender} {InterestRate} {LoanType} {LoanAmount} {SenderName} {SenderPhone} {SenderEmail}' },
  { key: 'anniversary_body', group: 'Client Greetings', name: 'Loan anniversary email', type: 'longtext',
    def: [
      'Hi {FirstName},',
      '',
      'Happy anniversary! It has been {YearsText} since your loan on {Address} closed on {CloseDate}. Congratulations on another year of building equity.',
      '',
      'This is a good time for a quick check-up: with today\'s rates and your home\'s current value, it may be worth seeing whether a refinance, a lower payment or removing mortgage insurance makes sense for you. I am happy to run the numbers at no cost.',
      '',
      'Thank you for trusting me with your loan.',
      '',
      'Janardhan Vangala',
      'Mortgage Loan Officer',
      'MLO NMLS# 2234508',
      'https://Trivalleyhomeloans.com/',
      'Cell 702-215-1838',
      'Fax 916-269-2623',
      'Email: jana@trivalleyhomeloans.com',
      'Company NMLS# 2114972',
      'Nevada Office: 2850 W Horizon Ridge Parkway Office 212 Suite 200 Henderson, NV 89052',
      'Corporate Office: 7844 Madison Ave #111, Fair Oaks, CA 95628'
    ].join('\n'),
    info: 'Same placeholders as the anniversary subject.' },
  { key: 'home_anniversary_emails', group: 'Client Greetings', name: 'Home closing anniversaries', type: 'yesno', def: 'Yes', confirm: 'No',
    info: 'Yes = every closed home (Admin → Closed homes) gets an anniversary email to its lead on each anniversary of the Close Date (Pacific time), from the first anniversary on. Follows Production and To Email above.',
    confirmText: 'Home closing anniversary emails will stop. Continue?' },
  { key: 'home_anniversary_subject', group: 'Client Greetings', name: 'Home anniversary subject', type: 'text', def: 'Happy {Years}-year home anniversary, {FirstName}!',
    info: 'Placeholders: {FirstName} {LastName} {Years} {YearsText} {Address} {CloseDate} {SalePrice} {SenderName} {SenderPhone} {SenderEmail}' },
  { key: 'home_anniversary_body', group: 'Client Greetings', name: 'Home anniversary email', type: 'longtext',
    def: [
      'Hi {FirstName},',
      '',
      'Happy home anniversary! It has been {YearsText} since you closed on {Address} on {CloseDate}. Congratulations on another year in your home.',
      '',
      'I hope it continues to be a wonderful place for you and your family. If you ever want to know what your home is worth today, are thinking about your next move, or know someone who is buying or selling, I am always happy to help.',
      '',
      'Warm wishes,',
      '',
      'Janardhan Vangala',
      'S.0199103',
      'SOS Realty Group',
      '3450 E Russell Rd Unit 209, Las Vegas NV 89120',
      'Cell: 702.215.1838',
      'realtorjanardhan@gmail.com'
    ].join('\n'),
    info: 'Same placeholders as the home anniversary subject.' },
  { key: 'greetings_disclaimer', group: 'Client Greetings', name: 'Greeting email disclaimer', type: 'longtext', optional: true,
    def: [
      'Disclaimer: This is a personal greeting from {SenderName} of SOS Realty Group LLC, sent because you are a valued past or current client. If your home is currently listed with another broker, this is not a solicitation of that listing.',
      '',
      'Any mention of interest rates, refinancing, mortgage insurance, payments or home values is general information only. It is not a loan offer, a commitment to lend, a rate lock or a loan approval, and it is not legal, tax or financial advice. All loans are subject to credit approval, underwriting, property eligibility and program guidelines, and rates and terms can change without notice. Please talk with a tax or legal professional about your own situation.',
      '',
      'If you would rather not receive these greetings, reply with "Unsubscribe" and we will remove you.',
      '',
      'Janardhan Vangala, Nevada Real Estate License S.0199103 · SOS Realty Group LLC · Broker: Sergio Osorio, Nevada Broker License B.143998 · 3450 E Russell Rd, Unit 209, Las Vegas, NV 89120 · Equal Housing Opportunity'
    ].join('\n'),
    info: 'Added at the bottom of every birthday and home closing anniversary email (loan anniversaries have their own disclaimer below), below a line. Placeholders: {FirstName} {LastName} {SenderName} {SenderPhone} {SenderEmail}. Leave empty and save to send no disclaimer. Your license, broker and office address are in the last line.' },
  { key: 'loan_anniversary_disclaimer', group: 'Client Greetings', name: 'Loan anniversary disclaimer', type: 'longtext', optional: true,
    def: [
      'Disclaimer: This is a personal note from Janardhan Vangala, Mortgage Loan Officer, MLO NMLS# 2234508, sent because you are a valued past client. It is not a loan offer, a commitment to lend, a rate lock or a loan approval, and it is not legal, tax or financial advice.',
      '',
      'Any rates, payments, refinance options or mortgage insurance changes mentioned are general information only and can change without notice. All loans are subject to credit approval, underwriting, property eligibility and program guidelines, and not everyone will qualify. Refinancing may increase the total finance charges paid over the life of the loan. Please talk with a tax or legal professional about your own situation.',
      '',
      'If you would rather not receive these notes, reply with "Unsubscribe" and we will remove you.',
      '',
      'Tri Valley Home Loans · Company NMLS# 2114972 · Nevada Office: 2850 W Horizon Ridge Parkway, Office 212, Suite 200, Henderson, NV 89052 · Corporate Office: 7844 Madison Ave #111, Fair Oaks, CA 95628 · Equal Housing Lender · Licensing: www.nmlsconsumeraccess.org'
    ].join('\n'),
    info: 'Added at the bottom of every loan anniversary email, below a line, in place of the greeting email disclaimer. Same placeholders as the loan anniversary subject. Leave empty and save to send no disclaimer.' },
  { key: 'rentals_review', group: 'Turnkey Rentals', name: 'Review and Post', type: 'yesno', def: 'Yes', confirm: 'No',
    info: 'Yes = listings found with a tenant or lease in place wait in Admin → Turnkey rentals until you post them. No = high-confidence finds from Trestle fields or Public Remarks post to the Investors → Turnkey rentals page straight away. Finds that rely on Agent Remarks always wait for review.',
    confirmText: 'Turnkey rentals will post to the website without review. Continue?' },
  { key: 'rentals_match', group: 'Turnkey Rentals', name: 'Tenant phrases', type: 'longtext',
    def: 'tenant occupied\ncurrently leased\nlease in place\ntenant in place\nleased at $\nrented at $\nmonth to month tenant\nturnkey rental\ncurrent rent\nin-place tenant',
    info: 'One phrase per line. Added to the built-in tenant and lease wording. A listing is also flagged when the MLS occupant type is Tenant, or the lease fields are filled in.' },
  { key: 'rentals_block', group: 'Turnkey Rentals', name: 'Not a rental phrases', type: 'longtext',
    def: 'delivered vacant\nvacant at close\nowner occupied\nfor lease\npreviously rented\nno tenant',
    info: 'One phrase per line. Added to the built-in vacant and owner-occupied checks. A listing that says one of these is kept out, or marked low confidence when the MLS still shows a tenant.' },
  { key: 'rentals_ai', group: 'Turnkey Rentals', name: 'Use AI to read remarks', type: 'yesno', def: 'Yes',
    info: 'Yes = Cloudflare Workers AI also reads the remarks of likely listings during each scan, to confirm a tenant is in place and pick out the rent and lease end. Remarks are only sent again when they change. No = rules only.' },
  { key: 'rentals_ai_model', group: 'Turnkey Rentals', name: 'AI model', type: 'text', def: '@cf/google/gemma-4-26b-a4b-it',
    info: 'The Workers AI model used. If it is not available, two other models are tried before giving up.' },
  { key: 'investor_gate', group: 'Investor Access', name: 'Hide deal details until signed', type: 'yesno', def: 'Yes', confirm: 'No',
    info: 'Yes = on the Assumable properties and Turnkey rentals pages, visitors see the numbers (rate, payment, balance, rent, yields) and the zip code only, with no photos, address or MLS number, until they create an account and sign the agreement below. No = everyone sees full details.',
    confirmText: 'Assumable and turnkey rental addresses and photos will be visible to everyone. Continue?' },
  { key: 'investor_agreement', group: 'Investor Access', name: 'Investor Access Agreement', type: 'longtext', def: DEFAULT_AGREEMENT,
    info: 'The agreement visitors sign (typed name + I agree) to see full details. If you change it, everyone is asked to sign the new version. Have your broker or attorney review the wording.' },
  // Social media links: shown as icons in the footer of every page. Empty = hidden.
  { key: 'social_facebook', group: 'Social Media', name: 'Facebook', type: 'url', def: 'https://www.facebook.com/share/1FBbnVC4h5/?mibextid=wwXIfr', hosts: ['facebook.com', 'fb.com', 'fb.me'],
    info: 'Link to your Facebook page or profile. It shows as a Facebook icon in the footer of every page. Leave it empty and click Save to hide the icon.' },
  { key: 'social_instagram', group: 'Social Media', name: 'Instagram', type: 'url', def: '', hosts: ['instagram.com', 'instagr.am'],
    info: 'Link to your Instagram profile, for example https://www.instagram.com/yourname. It shows as an Instagram icon in the footer of every page. Leave it empty to hide the icon.' },
  { key: 'social_linkedin', group: 'Social Media', name: 'LinkedIn', type: 'url', def: '', hosts: ['linkedin.com', 'lnkd.in'],
    info: 'Link to your LinkedIn profile or company page, for example https://www.linkedin.com/in/yourname. It shows as a LinkedIn icon in the footer of every page. Leave it empty to hide the icon.' },
  { key: 'social_youtube', group: 'Social Media', name: 'YouTube', type: 'url', def: '', hosts: ['youtube.com', 'youtu.be'],
    info: 'Link to your YouTube channel, for example https://www.youtube.com/@yourname. It shows as a YouTube icon in the footer of every page. Leave it empty to hide the icon.' },
  { key: 'signin_google', group: 'Sign-in', name: 'Sign in with Google', type: 'yesno', def: 'No',
    info: 'Yes = the sign-in page shows "Continue with Google". Uses the same Google client as Gmail; before turning this on, add https://sos-realty.realtorjanardhan.workers.dev/api/auth/google/callback to the Google client\'s Authorized redirect URIs and publish the Google consent screen.' },
  { key: 'signin_facebook', group: 'Sign-in', name: 'Sign in with Facebook', type: 'yesno', def: 'Yes',
    info: 'Yes = the sign-in page shows "Continue with Facebook". It only appears once FACEBOOK_APP_ID and FACEBOOK_APP_SECRET are set in Cloudflare. People must share their email; if they do not, they are asked again.' },
  { key: 'otp_from_email', group: 'Sign-in', name: 'Verification sender email', type: 'email', optional: true, def: '',
    info: 'Override the From address used for 6-digit email verification codes (must be on a domain onboarded in Cloudflare → Compute → Email Service → Email Sending). Leave empty to use the OTP_FROM_EMAIL Worker variable (default: noreply@cherishhomesrealty.com).' },
  { key: 'signin_demo_skip', group: 'Sign-in', name: 'Demo accounts skip the code', type: 'yesno', def: 'Yes', confirm: 'No',
    info: 'DEV COPY: Yes = the two test accounts (Test Accounts below) and any @sosrealty.demo account skip email OTP verification, because test addresses cannot receive email. Everyone else must verify their email once before signing in. Set to No (and remove the test accounts) in the Prod copy.',
    confirmText: 'The demo accounts will require email OTP verification, which they cannot receive, so unverified demo accounts will not be able to sign in. Continue?' },
  { key: 'inquiry_notify_email', group: 'Website Messages', name: 'Send website messages to', type: 'email', def: 'realtorjanardhan@gmail.com',
    info: 'Every message from the website (Send a message, the home page contact and home value forms, and tour or question requests on a property) is emailed here, as well as saved as a lead in the CRM.' },
  { key: 'inquiry_confirmation', group: 'Website Messages', name: 'Email the visitor a confirmation', type: 'yesno', def: 'Yes',
    info: 'Yes = the visitor gets a short "We received your message" email with your phone number. It does not repeat what they wrote.' },
  { key: 'test_admin_email', group: 'Test Accounts', name: 'Test admin email', type: 'email', def: 'admin@sosrealty.demo',
    info: 'The sign-in email of the admin account used for testing. Saving changes that account\'s email at once (it is created if it does not exist yet). It must not be used by another account.' },
  { key: 'test_admin_password', group: 'Test Accounts', name: 'Test admin password', type: 'password', def: 'Set',
    info: 'Type a new password (at least 8 characters) and Save to change the test admin\'s password at once. For safety it is stored only in coded form, so it is never shown here or in the change history.' },
  { key: 'test_user_email', group: 'Test Accounts', name: 'Test user email', type: 'email', def: 'buyer@sosrealty.demo',
    info: 'The sign-in email of the regular (non-admin) account used for testing what visitors see. Saving changes that account\'s email at once (it is created if it does not exist yet).' },
  { key: 'test_user_password', group: 'Test Accounts', name: 'Test user password', type: 'password', def: 'Set',
    info: 'Type a new password (at least 8 characters) and Save to change the test user\'s password at once. Stored only in coded form, so it is never shown.' },
  // Task inbox (Dec 31, 2026): tasks from forwarded emails and the phone's Share menu. See task-inbox.js.
  { key: 'task_email', group: 'Task inbox', name: 'Create tasks from forwarded emails', type: 'yesno', def: 'Yes',
    info: 'Yes = an email forwarded to tasks@ your domain becomes a task (subject = task, body = description, pictures attached). Needs Cloudflare → Email → Email Routing: route tasks@ to this Worker.' },
  { key: 'task_email_senders', group: 'Task inbox', name: 'Also accept tasks from these emails', type: 'text', optional: true, def: '',
    info: 'Admin accounts\' emails are always accepted. Add other addresses you forward from (for example your Gmail), separated by commas. Emails from anyone else are refused.' },
  { key: 'task_email_reply', group: 'Task inbox', name: 'Reply when an email becomes a task', type: 'yesno', def: 'Yes',
    info: 'Yes = a short "Task created" email comes back to you with the task name.' },
  { key: 'task_share', group: 'Task inbox', name: 'Create tasks from the phone Share menu', type: 'yesno', def: 'Yes',
    info: 'Yes = the iPhone "Cherish task" Shortcut (with a key from Account → Settings → Task inbox keys) and the Android app\'s Share menu can add tasks. No = keys stop working.' },
  // Security (Dec 30, 2026): each protection can be switched off here. See security.js.
  { key: 'sec_lockout', group: 'Security', name: 'Limit wrong passwords', type: 'yesno', def: 'Yes', confirm: 'No',
    info: 'Yes = after too many wrong passwords for one email (or from one network), sign-in for it pauses for the minutes below. Stops people guessing passwords. Forgot password still works.',
    confirmText: 'Anyone will be able to keep guessing passwords without a pause. Continue?' },
  { key: 'sec_lockout_tries', group: 'Security', name: 'Wrong passwords allowed', type: 'number', def: '5', min: 3, max: 20, step: 1, unit: 'tries',
    info: 'How many wrong passwords in a row before sign-in pauses for that email. One network gets four times as many across all emails.' },
  { key: 'sec_lockout_minutes', group: 'Security', name: 'Pause after too many tries', type: 'number', def: '15', min: 1, max: 1440, step: 1, unit: 'minutes',
    info: 'How long sign-in stays paused. A correct password after the pause works as normal.' },
  { key: 'sec_lockout_email', group: 'Security', name: 'Email the account owner when it pauses', type: 'yesno', def: 'Yes',
    info: 'Yes = the account owner gets an email saying someone tried too many wrong passwords, with a reminder to use Forgot password if it was not them.' },
  { key: 'sec_headers', group: 'Security', name: 'Browser security headers', type: 'yesno', def: 'Yes',
    info: 'Yes = every page tells browsers to always use HTTPS, not to show the site inside other websites, not to guess file types, and to keep page addresses private when following links. No visible change.' },
  { key: 'sec_admin_2fa', group: 'Security', name: 'Admins must use two-step sign-in', type: 'yesno', def: 'No', confirm: 'Yes',
    info: 'Yes = an admin without two-step sign-in set up cannot open Admin or change anything until they set it up (Account → Settings → Two-step sign-in). Set it up on your own account first.',
    confirmText: 'Admins without two-step sign-in will lose admin access until they set it up in Account → Settings. Have you set it up on your own account?' },
  { key: 'sec_admin_idle_hours', group: 'Security', name: 'Sign admins out after inactivity', type: 'number', def: '12', min: 0, max: 720, step: 1, unit: 'hours',
    info: 'An admin who has not used the site for this many hours is signed out and must sign in again. 0 = never (admins stay signed in for 30 days, like buyers).' },
  { key: 'sec_device_alert_admins', group: 'Security', name: 'Email admins about sign-ins from a new device', type: 'yesno', def: 'Yes',
    info: 'Yes = when an admin account signs in on a browser or device it has not used before, its owner gets an email with the device and rough location, and a "This wasn\'t me" link that signs out everywhere.' },
  { key: 'sec_device_alert_users', group: 'Security', name: 'Email buyers about sign-ins from a new device', type: 'yesno', def: 'No',
    info: 'The same new-device email for regular (non-admin) accounts.' },
  { key: 'sec_breached_pw', group: 'Security', name: 'Refuse leaked passwords', type: 'yesno', def: 'Yes',
    info: 'Yes = a new password that appears in known data leaks (checked with Have I Been Pwned, which never sees the password itself) is refused, and the person is asked to choose another.' },
  { key: 'sec_turnstile', group: 'Security', name: 'Bot check on public forms (Turnstile)', type: 'yesno', def: 'No',
    info: 'Yes = Create account and the website message forms run Cloudflare Turnstile, a mostly invisible check that stops bots. Needs the site key below and the TURNSTILE_SECRET secret in Cloudflare; until both are set, forms work without it.' },
  { key: 'sec_turnstile_sitekey', group: 'Security', name: 'Turnstile site key', type: 'text', optional: true, def: '',
    info: 'From Cloudflare → Turnstile → Add widget (add cherishhomesrealty.com, choose Managed). Paste the Site key here; put the Secret key in the Worker as the secret TURNSTILE_SECRET.' },
  { key: 'error_alerts', group: 'Automation Alerts', name: 'Email me when an automation fails', type: 'yesno', def: 'Yes',
    info: 'When detection, posting, the feed sync or an agent email fails, a summary is emailed to the Email address above. Alerts are always sent directly, never as drafts. The same error is emailed at most once a day.' }
];
const FLAG_BY_KEY = Object.fromEntries(FLAGS.map(f => [f.key, f]));
const GMAIL_RE = /^[a-z0-9.+_-]+@(gmail|googlemail)\.com$/i;
export const EMAIL_RE = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[a-z]{2,}$/i;

export async function readFlags(env) {
  const rows = await env.DB.prepare('SELECT key, value FROM settings').all();
  const saved = Object.fromEntries(rows.results.map(r => [r.key, r.value]));
  const out = {};
  FLAGS.forEach(f => { out[f.key] = saved[f.key] != null ? saved[f.key] : f.def; });
  return out;
}

export function validateFlag(key, raw) {
  const f = FLAG_BY_KEY[key];
  if (!f) return { error: 'That setting does not exist.' };
  const value = String(raw == null ? '' : raw);
  if (f.type === 'yesno') return ['Yes', 'No'].includes(value) ? { value } : { error: f.name + ' must be Yes or No.' };
  if (f.type === 'gmail') {
    const v = value.trim().toLowerCase();
    return GMAIL_RE.test(v) ? { value: v } : { error: 'Enter a Gmail address, like name@gmail.com. Other providers are not supported.' };
  }
  if (f.type === 'emaillist') {
    const list = [...new Set(value.split(/[\s,;]+/).map(x => x.trim().toLowerCase()).filter(Boolean))];
    if (!list.length) return f.optional ? { value: '' } : { error: f.name + ' cannot be empty.' };
    const badOne = list.find(x => !EMAIL_RE.test(x));
    if (badOne) return { error: '"' + badOne + '" is not a valid email address.' };
    if (list.length > 10) return { error: 'Use at most 10 addresses.' };
    return { value: list.join(', ') };
  }
  if (f.type === 'email') {
    const v = value.trim().toLowerCase();
    if (!v && f.optional) return { value: '' };
    return EMAIL_RE.test(v) ? { value: v } : { error: 'Enter a valid email address, like name@example.com.' };
  }
  if (f.type === 'text') {
    const v = value.trim();
    if (!v) return f.optional ? { value: '' } : { error: f.name + ' cannot be empty.' };
    if (/[\r\n]/.test(v)) return { error: f.name + ' must be one line.' };
    return v.length > 200 ? { error: f.name + ' must be 200 characters or fewer.' } : { value: v };
  }
  if (f.type === 'url') {
    // Optional link (empty hides it). Must be a web address on one of the flag's own sites, e.g. facebook.com for Facebook.
    let v = value.trim();
    if (!v) return { value: '' };
    if (!/^[a-z][a-z0-9+.-]*:/i.test(v)) v = 'https://' + v;
    let u;
    try { u = new URL(v); } catch { return { error: 'Enter a full web address, like https://www.' + (f.hosts ? f.hosts[0] : 'example.com') + '/yourname.' }; }
    if (u.protocol === 'http:') u.protocol = 'https:';
    if (u.protocol !== 'https:') return { error: f.name + ' must be a web address starting with https://.' };
    const host = u.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
    if (f.hosts && !f.hosts.some(h => host === h || host.endsWith('.' + h))) return { error: 'That is not ' + (/^[AEIOU]/i.test(f.name) ? 'an ' : 'a ') + f.name + ' address. It should be on ' + f.hosts.join(' or ') + '.' };
    const out = u.toString();
    return out.length > 500 ? { error: f.name + ' link must be 500 characters or fewer.' } : { value: out };
  }
  if (f.type === 'number') {
    const t = value.replace(/[$,%\s]/g, '');
    const n = Number(t);
    if (t === '' || !Number.isFinite(n)) return { error: f.name + ' must be a number.' };
    if (n < f.min || n > f.max) return { error: `${f.name} must be between ${f.min} and ${f.max}.` };
    return { value: String(n) };
  }
  if (f.type === 'longtext') {
    const v = value.replace(/\r\n/g, '\n').trim();
    if (!v) return f.optional ? { value: '' } : { error: f.name + ' cannot be empty.' };
    return v.length > 5000 ? { error: f.name + ' must be 5,000 characters or fewer.' } : { value: v };
  }
  return { error: 'Unknown setting type.' };
}

export async function saveFlag(env, user, key, raw) {
  const checked = validateFlag(key, raw);
  if (checked.error) return { ok: false, error: checked.error };
  const flags = await readFlags(env);
  const now = new Date().toISOString();
  await env.DB.prepare('INSERT INTO settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at')
    .bind(key, checked.value, user.name, now).run();
  await audit(env, user.name, 'setting.change', key, flags[key], checked.value);
  return { ok: true, value: checked.value };
}

export async function resetFlag(env, user, key) {
  const f = FLAG_BY_KEY[key];
  if (!f) return { ok: false, error: 'That setting does not exist.' };
  const flags = await readFlags(env);
  await env.DB.prepare('DELETE FROM settings WHERE key = ?').bind(key).run();
  await audit(env, user.name, 'setting.reset', key, flags[key], f.def);
  return { ok: true, value: f.def };
}

export async function audit(env, actor, action, target, oldValue, newValue) {
  const s = v => v == null ? null : String(v).slice(0, 2000);
  await env.DB.prepare('INSERT INTO audit_log (actor, action, target, old_value, new_value, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(actor || 'System', action, target || null, s(oldValue), s(newValue), new Date().toISOString()).run();
}

/* ---------- Keyword detection ---------- */
const SPELLING = '(?:assum(?:e?able|ible|abel)|asumable)';
const PATTERNS = [
  // A mention that means the loan is NOT assumable. Checked first.
  { type: 'Possible negative mention', rank: 0,
    re: new RegExp('\\b(?:not|non|no|never|isn\'?t|is\\s+not|cannot\\s+be|can\'?t\\s+be|un)[\\s-]*(?:an?\\s+)?' + SPELLING, 'i') },
  // The keyword itself, in any capitalisation and surrounded by any punctuation (#ASSUMABLE, *Assumable*, assumable-loan).
  { type: 'Exact', rank: 1, re: /assumable/i },
  { type: 'Misspelling', rank: 2, re: /assum(?:eable|ible|abel)|asumable/i },
  // Related wording.
  { type: 'Related term', rank: 3,
    re: /\bassum(?:e|es|ing)\s+(?:(?:the|my|our|his|her|their|this|a|an|seller'?s?|sellers'?|owner'?s?)\s+){0,2}(?:(?:existing|current|low)\s+)?(?:\d+(?:\.\d+)?\s*%\s+)?(?:(?:va|fha|usda|conventional)\s+)?(?:loan|mortgage|rate|note|financing|payments?)\b|\bassumptions?\b|\btake\s+over\s+(?:the\s+|my\s+|seller'?s?\s+)?(?:payments|loan|mortgage)\b/i }
];

export function normalizeRemarks(text) {
  return String(text == null ? '' : text)
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/assum-\s*able/gi, 'assumable')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function snippetAround(text, index, length) {
  const start = Math.max(0, index - 60), end = Math.min(text.length, index + length + 60);
  return (start > 0 ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
}

/** One phrase per line, matched in any capitalization. */
export function phrasePattern(text) {
  const list = String(text || '').split(/\n/).map(s => s.trim()).filter(Boolean);
  if (!list.length) return null;
  return new RegExp(list.map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')).join('|'), 'i');
}

/* Solar noise: wording like "solar lease assumption", "solar is assumable" or "take over the solar payments"
   is about the panels, not the mortgage. A match counts as solar-only when the text around it (about 90
   characters each side) mentions solar and says nothing about a loan. Such a match is skipped and the
   search carries on, so a listing that also says "VA assumable loan at 2.25%" is still flagged. */
const SOLAR_WORDS = /\bsolar\b|\bppa\b|power\s+purchase|\bpanels?\b|\bsunrun\b|\bsunpower\b|\bvivint\b|\btesla\s+energy\b|\bphotovoltaic\b/i;
const LOAN_WORDS = /\bloans?\b|\bmortgages?\b|\bva\b|\bfha\b|\busda\b|\bconventional\b|\binterest\s+rate\b|\bnote\s+rate\b|\bfinancing\b|\bpiti\b|\bprincipal\b/i;
export function solarOnly(text, index, length) {
  const around = text.slice(Math.max(0, index - 90), Math.min(text.length, index + length + 90));
  return SOLAR_WORDS.test(around) && !LOAN_WORDS.test(around);
}
function firstRealMatch(re, t) {
  const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
  for (let m = g.exec(t); m; m = g.exec(t)) {
    if (!m[0]) { g.lastIndex++; continue; }
    if (!solarOnly(t, m.index, m[0].length)) return m;
  }
  return null;
}

function matchField(text, extras) {
  const t = normalizeRemarks(text);
  if (!t) return null;
  const steps = [
    extras && extras.block && { type: 'Possible negative mention', rank: 0, re: extras.block },
    ...PATTERNS,
    extras && extras.match && { type: 'Exact', rank: 1, re: extras.match },
    extras && extras.related && { type: 'Related term', rank: 3, re: extras.related }
  ].filter(Boolean);
  for (const p of steps) {
    const m = firstRealMatch(p.re, t);
    if (m) return { type: p.type, rank: p.rank, term: m[0], snippet: snippetAround(t, m.index, m[0].length) };
  }
  return null;
}

/** Returns null when neither field mentions an assumable loan. flags supplies the Configuration phrase lists. */
export function detectAssumable(publicRemarks, agentRemarks, flags) {
  const extras = flags ? {
    block: phrasePattern(flags.assumable_block),
    match: phrasePattern(flags.assumable_match),
    related: phrasePattern(flags.assumable_related)
  } : null;
  const pub = matchField(publicRemarks, extras), agent = matchField(agentRemarks, extras);
  if (!pub && !agent) return null;
  const best = !pub ? agent : !agent ? pub : (agent.rank < pub.rank ? agent : pub);
  return {
    matchType: best.type,
    matchedField: pub && agent ? 'Both' : pub ? 'Public' : 'Agent',
    matchedTerm: best.term,
    snippet: best.snippet
  };
}

function hashText(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16);
}

/* ---------- Scan and review queue ---------- */
// Listing statuses the scan treats as on the market. The MLS sends StandardStatus without spaces
// (ComingSoon, ActiveUnderContract); the spaced forms are kept for older rows. Pending is included to match
// the website's for-sale search, so an assumable home that goes under contract stays in Assumable.
const ACTIVE = new Set(['Active', 'ComingSoon', 'Coming Soon', 'ActiveUnderContract', 'Active Under Contract', 'Pending']);
const POSTED = new Set(['Posted', 'Posted automatically']);
const AUTO_POST_TYPES = new Set(['Exact', 'Misspelling']);
const EMAILS_PER_RUN = 20;

function cleanListing(l) {
  const s = (v, n = 500) => v == null ? '' : String(v).slice(0, n);
  return {
    key: s(l.ListingKey, 80).trim(),
    mls: s(l.ListingId, 80),
    address: s(l.UnparsedAddress, 300),
    city: s(l.City, 100),
    price: l.ListPrice == null || Number.isNaN(Number(l.ListPrice)) ? null : Number(l.ListPrice),
    status: s(l.StandardStatus, 60),
    pub: s(l.PublicRemarks, 10000),
    agent: s(l.PrivateRemarks, 10000),
    listed: s(l.ListingContractDate || l.OnMarketDate, 10) || null,
    agentName: s(l.ListAgentFullName, 200),
    agentFirst: s(l.ListAgentFirstName, 100) || s(l.ListAgentFullName, 200).split(/\s+/)[0] || '',
    agentEmail: s(l.ListAgentEmail, 254).trim().toLowerCase()
  };
}

/* Add columns that older databases do not have yet. */
export async function automationMigrate(env) {
  const cols = (await env.DB.prepare('PRAGMA table_info(assumable_review)').all()).results.map(c => c.name);
  if (cols.length && !cols.includes('loan_hints')) await addColumn(env, 'ALTER TABLE assumable_review ADD COLUMN loan_hints TEXT');
  // Dec 25, 2026: the MLS listing date (ListingContractDate, else OnMarketDate). NULL = not looked up yet; '' = the MLS has none.
  if (cols.length && !cols.includes('listing_date')) await addColumn(env, 'ALTER TABLE assumable_review ADD COLUMN listing_date TEXT');
  // Dec 25, 2026: the permissions Google granted when Gmail was connected, so a missing "send email" permission shows.
  const gcols = (await env.DB.prepare('PRAGMA table_info(gmail_auth)').all().catch(() => ({ results: [] }))).results.map(c => c.name);
  if (gcols.length && !gcols.includes('scope')) await addColumn(env, 'ALTER TABLE gmail_auth ADD COLUMN scope TEXT');
  /* One time (Dec 16, 2026): Coming Soon, Under Contract and Pending listings were skipped because of the status
     spellings above. Forget the last scan time once, so the next feed pull re-reads every on-market listing. */
  const ONCE = 'once_rescan_statuses_2026_12_16';
  if (!(await env.DB.prepare('SELECT key FROM settings WHERE key = ?').bind(ONCE).first())) {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM settings WHERE key = '_trestle_last_scan'"),
      env.DB.prepare('INSERT INTO settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO NOTHING')
        .bind(ONCE, 'full rescan requested', 'One-time update: rescan listing statuses', new Date().toISOString())
    ]);
  }
  /* One time (Dec 18, 2026): the VOW key was added so PrivateRemarks (agent remarks) are in the scan.
     Earlier pulls used the IDX key, which leaves that field empty. Forget the last scan time once. */
  const VOW = 'once_rescan_private_remarks_2026_12_18';
  if (!(await env.DB.prepare('SELECT key FROM settings WHERE key = ?').bind(VOW).first())) {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM settings WHERE key = '_trestle_last_scan'"),
      env.DB.prepare('INSERT INTO settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO NOTHING')
        .bind(VOW, 'full rescan requested', 'One-time update: rescan agent remarks', new Date().toISOString())
    ]);
  }
}

/**
 * Pick loan details out of the remarks, to pre-fill the agent email table. Only clear mentions are used;
 * anything unclear is left blank for the agent to fill in.
 */
export function extractLoanHints(...texts) {
  const t = texts.filter(Boolean).join(' | ').replace(/\s+/g, ' ');
  const out = {};
  const ctx = (m, before = 45, after = 35) => t.slice(Math.max(0, m.index - before), m.index + m[0].length + after);
  // Loan type: only when exactly one type is mentioned.
  const types = [['VA', /\bVA\b/], ['FHA', /\bFHA\b/], ['USDA', /\bUSDA\b/], ['Conventional', /\bconventional\b/i]].filter(([, re]) => re.test(t)).map(([n]) => n);
  if (types.length === 1) out.loanType = types[0];
  // Interest rate: a percentage near a loan word (skips things like "3% buyer agent compensation").
  for (const m of t.matchAll(/(\d{1,2}(?:\.\d{1,3})?)\s?%/g)) {
    const v = Number(m[1]), around = ctx(m, 40, 25);
    if (v > 0 && v < 15 && /rate|interest|assum|loan|mortgage|\bVA\b|\bFHA\b|\bUSDA\b/i.test(around) && !/commission|compensation|\bco-?op\b|\bBAC\b|\bSAC\b|down|concession|closing cost/i.test(around)) { out.rate = v + '%'; break; }
  }
  // Dollar amounts: monthly payment or remaining balance, by the words around them.
  for (const m of t.matchAll(/\$\s?(\d{1,3}(?:,\d{3})+|\d+)(\.\d{2})?\s?(k\b)?/gi)) {
    const v = Number(m[1].replace(/,/g, '') + (m[2] || '')) * (m[3] ? 1000 : 1), around = ctx(m);
    const shown = '$' + v.toLocaleString('en-US', { minimumFractionDigits: m[2] ? 2 : 0, maximumFractionDigits: 2 });
    if (!out.payment && v >= 300 && v <= 20000 && /payment|piti|p\s?&\s?i|per month|\/\s?mo\b|monthly|mortgage of/i.test(around) && !/\bHOA\b|association|dues|\brent(s|ed|al)?\b|lease|tenant/i.test(ctx(m, 25, 12))) {
      out.payment = shown;
      const kind = around.match(/\b(PITI|P\s?&\s?I)\b/i);
      if (kind) out.paymentNote = /piti/i.test(kind[1]) ? 'PITI' : 'P&I';
    } else if (!out.balance && v >= 20000 && /balance|owe[sd]?\b|remaining|loan amount|principal|payoff/i.test(around)) out.balance = shown;
  }
  // Remaining term: "25 years remaining", "312 months left".
  const term = t.match(/(\d{1,3})\s?(years?|yrs?|months?)\s+(?:remaining|left)\b/i) || t.match(/(?:remaining|left)(?: loan)? term(?: of)?:?\s?(\d{1,3})\s?(years?|yrs?|months?)/i);
  if (term) { const n = Number(term[1]), unit = /^m/i.test(term[2]) ? 'months' : 'years'; if (n > 0 && n <= (unit === 'months' ? 360 : 30)) out.term = n + ' ' + unit; }
  return out;
}

/* Loan details a listing needs before it can be marked Verified and posted. */
export const LOAN_PROGRAMS = ['FHA', 'VA', 'USDA'];
async function loanProgramField(env) {
  return env.DB.prepare("SELECT id FROM custom_fields WHERE lower(name) = 'loan program'").first().then(r => r && r.id).catch(() => null);
}
function cleanLoan(l) {
  l = l || {};
  const num = v => { const t = String(v == null ? '' : v).replace(/[$,%\s]/g, ''); return t === '' || Number.isNaN(Number(t)) ? null : Number(t); };
  const program = String(l.program || '').trim().slice(0, 40);
  const rate = num(l.rate), balance = num(l.balance), down = num(l.down), term = num(l.term);
  const rental = ['Yes', 'No', 'Not known'].includes(l.rental) ? l.rental : '';
  const nonVa = ['Yes', 'No', 'Not known'].includes(l.nonVa) ? l.nonVa : 'Not known';
  const payment = num(l.payment);
  if (payment != null && (payment <= 0 || payment > 100000)) return { error: 'Monthly payment (PITI) must be a dollar amount, or blank if not known.' };
  if (!program) return { error: 'Choose the loan program.' };
  if (rate == null || rate <= 0 || rate > 20) return { error: 'Enter the assumable interest rate, a percent like 2.875.' };
  if (balance == null || balance <= 0) return { error: 'Enter the remaining balance in dollars.' };
  if (down == null || down < 0) return { error: 'Enter the down payment required in dollars (0 if none).' };
  if (!rental) return { error: 'Choose the rental restrictions (Yes, No or Not known).' };
  if (term == null || !Number.isInteger(term) || term < 1 || term > 480) return { error: 'Enter the balance loan term in whole months, 1 to 480.' };
  return { program, rate: Number(rate.toFixed(3)), balance: Math.round(balance), down: Math.round(down), rental, term, nonVa, payment: payment == null ? null : Math.round(payment * 100) / 100 };
}
/* What a listing is still missing before it can be posted, or [] when it is ready. */
async function postingGaps(env, row) {
  const gaps = [];
  if (!row.verified) gaps.push('Verified');
  const d = await env.DB.prepare('SELECT * FROM assumable_data WHERE listing_key = ?').bind(row.listing_key).first();
  const fid = await loanProgramField(env);
  const prog = fid ? await env.DB.prepare('SELECT value FROM custom_values WHERE listing_key = ? AND field_id = ?').bind(row.listing_key, fid).first() : null;
  if (!prog || !String(prog.value || '').trim()) gaps.push('loan program');
  if (!d || d.interest_rate == null) gaps.push('interest rate');
  if (!d || d.remaining_balance == null) gaps.push('remaining balance');
  if (!d || d.down_payment_required == null) gaps.push('down payment');
  if (!d || !d.rental_restrictions) gaps.push('rental restrictions');
  if (!d || d.balance_loan_term == null) gaps.push('balance loan term');
  return gaps;
}
async function ensureLoanRow(env, key) {
  await env.DB.prepare("INSERT OR IGNORE INTO assumable_data (unique_id, listing_key, rental_restrictions) VALUES (?, ?, 'Not known')").bind('AD-' + key, key).run();
}

/**
 * Scan feed listings. Creates review rows, posts when allowed, queues and sends agent emails,
 * and emails one alert for any errors.
 */
export async function scanListings(env, listings, source) {
  const summary = { scanned: 0, detected: 0, autoPosted: 0, updated: 0, emails: 0, errors: 0 };
  const errors = [];
  let flags;
  try {
    flags = await readFlags(env);
    if (!Array.isArray(listings)) throw new Error('The feed did not return a list of listings.');
    const rows = await env.DB.prepare('SELECT * FROM assumable_review').all();
    const existing = new Map(rows.results.map(r => [r.listing_key, r]));
    const now = new Date().toISOString();
    for (const raw of listings) {
      const l = cleanListing(raw || {});
      if (!l.key) continue;
      summary.scanned++;
      try {
        const m = detectAssumable(l.pub, l.agent, flags);
        const hash = hashText(l.pub + '\u0000' + l.agent);
        const row = existing.get(l.key);
        const active = ACTIVE.has(l.status);
        if (!row) {
          if (!m || !active) continue;
          const auto = flags.review_and_post === 'No' && AUTO_POST_TYPES.has(m.matchType);
          const status = auto ? 'Posted automatically' : 'New';
          const emailStatus = m.matchType === 'Possible negative mention' ? 'Not sent' : 'Queued';
          await env.DB.prepare(`INSERT INTO assumable_review (listing_key, mls_number, address, city, list_price, mls_status, match_type, matched_field,
              matched_term, matched_snippet, remarks_hash, review_status, reviewed_by, reviewed_at, agent_name, agent_first_name, agent_email,
              email_status, first_detected_at, last_checked_at, loan_hints, listing_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .bind(l.key, l.mls, l.address, l.city, l.price, l.status, m.matchType, m.matchedField, m.matchedTerm, m.snippet, hash, status,
              auto ? 'Automatic' : null, auto ? now : null, l.agentName, l.agentFirst, l.agentEmail, emailStatus, now, now,
              JSON.stringify(extractLoanHints(l.pub, l.agent)), l.listed).run();
          if (auto) { await ensureLoanRow(env, l.key); summary.autoPosted++; }
          await audit(env, source, 'assumable.detected', l.key, null, m.matchType + ' · ' + status);
          summary.detected++;
          continue;
        }
        let status = row.review_status;
        // A listing that only ever matched related wording (e.g. a solar lease) and no longer matches at all is
        // closed automatically, unless someone has already reviewed it.
        const autoReject = !m && status === 'New' && row.match_type === 'Related term' && !row.reviewed_by;
        if (autoReject) status = 'Rejected';
        else if (!active && status !== 'Off market') status = 'Off market';
        else if (active && status === 'Off market') status = 'New';
        else if (m && status === 'Rejected' && row.remarks_hash !== hash) status = 'New';
        await env.DB.prepare(`UPDATE assumable_review SET mls_number = ?, address = ?, city = ?, list_price = ?, mls_status = ?, agent_name = ?,
            agent_first_name = ?, agent_email = ?, match_type = COALESCE(?, match_type), matched_field = COALESCE(?, matched_field),
            matched_term = COALESCE(?, matched_term), matched_snippet = COALESCE(?, matched_snippet), keyword_removed = ?, remarks_hash = ?,
            review_status = ?, last_checked_at = ?, listing_date = COALESCE(?, listing_date) WHERE listing_key = ?`)
          .bind(l.mls, l.address, l.city, l.price, l.status, l.agentName, l.agentFirst, l.agentEmail,
            m ? m.matchType : null, m ? m.matchedField : null, m ? m.matchedTerm : null, m ? m.snippet : null,
            m ? 0 : 1, hash, status, now, l.listed, l.key).run();
        if (row.remarks_hash !== hash || row.loan_hints == null) await env.DB.prepare('UPDATE assumable_review SET loan_hints = ? WHERE listing_key = ?').bind(JSON.stringify(extractLoanHints(l.pub, l.agent)), l.key).run();
        if (autoReject) await env.DB.prepare('UPDATE assumable_review SET reject_reason = ?, reviewed_by = ?, reviewed_at = ? WHERE listing_key = ?')
          .bind('No assumable loan wording (solar or related wording only)', 'Automatic', now, l.key).run();
        if (status !== row.review_status) await audit(env, source, 'assumable.status', l.key, row.review_status, status);
        summary.updated++;
      } catch (err) {
        errors.push({ automation: 'Assumable detection', listing: l.key, message: err.message || String(err) });
      }
    }
    summary.emails = await processQueuedEmails(env, flags, errors);
  } catch (err) {
    errors.push({ automation: 'Assumable detection', listing: null, message: err.message || String(err) });
  }
  summary.errors = errors.length;
  await recordErrors(env, flags, errors);
  return summary;
}

async function processQueuedEmails(env, flags, errors, onlyKey) {
  const rows = onlyKey
    ? await env.DB.prepare("SELECT * FROM assumable_review WHERE listing_key = ? AND email_status = 'Queued'").bind(onlyKey).all()
    : await env.DB.prepare("SELECT * FROM assumable_review WHERE email_status = 'Queued' ORDER BY first_detected_at LIMIT ?").bind(EMAILS_PER_RUN).all();
  let done = 0;
  for (const row of rows.results) {
    const res = await emailAgent(env, flags, row);
    if (res.error) errors.push({ automation: 'Agent email', listing: row.listing_key, message: res.error });
    else done++;
  }
  return done;
}

// A disclaimer goes under the message, below a separator line. Empty = none.
/* BCC addresses from Configuration, as a list. */
export function bccList(flags) {
  return String(flags.bcc_emails || '').split(/[\s,;]+/).map(x => x.trim().toLowerCase()).filter(x => EMAIL_RE.test(x)).slice(0, 10);
}

export function withDisclaimer(text, vars) {
  const t = String(text || '').trim();
  return t ? '\n\n----------\n' + fill(t, vars) : '';
}

export function fill(template, vars) {
  return String(template).replace(/\{(\w+)\}/g, (all, k) => vars[k] != null ? String(vars[k]) : all);
}

/* What we already know about the loan: details you entered for the listing win over what the remarks say. */
async function loanFacts(env, row) {
  let hints = {};
  try { hints = JSON.parse(row.loan_hints || '{}') || {}; } catch {}
  const d = await env.DB.prepare('SELECT * FROM assumable_data WHERE listing_key = ?').bind(row.listing_key).first().catch(() => null);
  const f = { ...hints };
  if (d) {
    if (d.interest_rate != null && d.interest_rate !== '') f.rate = (+Number(d.interest_rate).toFixed(3)) + '%';
    if (d.remaining_balance != null && d.remaining_balance !== '') f.balance = '$' + Math.round(Number(d.remaining_balance)).toLocaleString('en-US');
    if (d.balance_loan_term != null && d.balance_loan_term !== '') f.term = d.balance_loan_term + ' years';
    if (d.rental_restrictions && d.rental_restrictions !== 'Not known') f.rental = d.rental_restrictions;
    if (d.non_va_buyers && d.non_va_buyers !== 'Not known') f.nonVa = d.non_va_buyers;
    if (d.monthly_payment != null && d.monthly_payment !== '') { f.payment = '$' + Number(d.monthly_payment).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); f.paymentNote = 'PITI'; }
  }
  return f;
}

/* The rows of the loan details table: [label, known value or '', note]. */
export function loanTableRows(f) {
  const confirm = v => v || '';
  const va = !f.loanType || f.loanType === 'VA';
  return [
    ['Type of Loan', confirm(f.loanType), 'FHA, VA, USDA, Conventional or other'],
    ['Interest Rate', confirm(f.rate), ''],
    ['Remaining Loan Balance', confirm(f.balance), ''],
    ['Remaining Loan Term', confirm(f.term), 'Years or months left on the loan'],
    ['Monthly Payment (PITI)', confirm(f.payment ? f.payment + (f.paymentNote && f.paymentNote !== 'PITI' ? ' ' + f.paymentNote : '') : ''), 'PITI = Principal + Interest + Property Taxes + Insurance. MI = Mortgage Insurance or Private Mortgage Insurance. Please note if MI is included.'],
    ['Loan Servicer', '', ''],
    ['Assumption Fee and Seller Requirements', '', 'Any fees, timelines or conditions from the servicer or the seller'],
    ...(va ? [['Non-VA Buyer Acceptable?', confirm(f.nonVa), 'For VA loans: is the seller willing to let a non-VA buyer assume the loan?']] : []),
    ['Any Rental Restrictions?', confirm(f.rental), 'Does the HOA have any rental restrictions?']
  ];
}

export function loanTableText(rows) {
  return rows.map(([label, value, note]) => '- ' + label + ': ' + (value ? value + ' (please confirm)' : '__________') + (note ? '\n    (' + note + ')' : '')).join('\n');
}

const escHtml = v => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* The formatted (HTML) version of the agent email. Inline styles only, so Gmail and Outlook show it the same. */
export function agentEmailHtml({ testNote, bodyText, rows, disclaimer }) {
  const font = "font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#1f2937";
  const cell = 'border:1px solid #333333;padding:6px 10px;vertical-align:middle;';
  const table = '<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:6px 0 18px;width:100%;max-width:720px;' + font + '">'
    + rows.map(([label, value, note]) => '<tr>'
      + '<td style="' + cell + 'background:#FFC000;font-weight:bold;width:30%">' + escHtml(label) + '</td>'
      + '<td style="' + cell + 'width:24%;white-space:nowrap">' + (value ? '<b>' + escHtml(value) + '</b><br><span style="font-size:11.5px;color:#6b7280;font-style:italic">please confirm</span>' : '&nbsp;') + '</td>'
      + '<td style="' + cell + 'color:#4b5563;font-size:13px">' + (note ? escHtml(note) : '&nbsp;') + '</td></tr>').join('')
    + '</table>';
  const paras = String(bodyText).split(/\n{2,}/).map(p => p.trim() === '{LoanTable}' ? table
    : '<p style="margin:0 0 14px">' + escHtml(p).replace(/\n/g, '<br>').replace(/\{LoanTable\}/g, '</p>' + table + '<p style="margin:0 0 14px">') + '</p>').join('');
  return '<!DOCTYPE html><html><body style="margin:0;padding:0"><div style="' + font + ';max-width:760px">'
    + (testNote ? '<p style="margin:0 0 16px;padding:8px 12px;background:#fff4d6;border:1px solid #e7c66b;font-size:13px">' + escHtml(testNote) + '</p>' : '')
    + paras
    + (disclaimer ? '<hr style="border:0;border-top:1px solid #d1d5db;margin:22px 0 12px"><div style="font-size:11.5px;line-height:1.45;color:#6b7280">' + escHtml(disclaimer).replace(/\n/g, '<br>') + '</div>' : '')
    + '</div></body></html>';
}

/* Subject, plain text and formatted versions of the agent email, from the Configuration templates. */
export function composeAgentEmail(flags, vars, facts, testNote) {
  const rows = loanTableRows(facts);
  const subject = (testNote ? '[TEST] ' : '') + fill(flags.email_subject, vars);
  const bodyText = fill(flags.email_body, vars);
  const disclaimer = String(flags.email_disclaimer || '').trim() ? fill(String(flags.email_disclaimer).trim(), vars) : '';
  const body = (testNote ? testNote + '\n\n' : '') + bodyText.replace(/\{LoanTable\}/g, loanTableText(rows)) + (disclaimer ? '\n\n----------\n' + disclaimer : '');
  return { subject, body, html: agentEmailHtml({ testNote, bodyText, rows, disclaimer }) };
}

export function agentVars(flags, row) {
  return {
    AgentFirstName: row.agent_first_name || 'there',
    Address: row.address || row.listing_key,
    MLSNumber: row.mls_number || row.listing_key,
    ListPrice: row.list_price != null ? '$' + Math.round(row.list_price).toLocaleString('en-US') : '',
    SenderName: flags.sender_name, SenderPhone: flags.sender_phone, SenderEmail: flags.outreach_email
  };
}
export { loanFacts };

async function emailAgent(env, flags, row) {
  const set = (status, extra = {}) => env.DB.prepare('UPDATE assumable_review SET email_status = ?, email_sent_at = ?, email_draft_id = ?, email_error = ? WHERE listing_key = ?')
    .bind(status, extra.at || null, extra.id || null, extra.error || null, row.listing_key).run();
  const agent = String(row.agent_email || '').trim();
  if (!agent || !EMAIL_RE.test(agent)) { await set('No agent email'); return {}; }
  // Production = No: everything goes to the To Email in Configuration, never to the real agent.
  const production = flags.production === 'Yes';
  const to = production ? agent : String(flags.to_email || '').trim();
  if (!production && !EMAIL_RE.test(to)) {
    const message = 'Production is set to No, but To Email in Configuration is not a valid address.';
    await set('Failed', { error: message });
    return { error: message };
  }
  const blocked = await env.DB.prepare('SELECT email FROM do_not_contact WHERE email = ?').bind(agent.toLowerCase()).first();
  if (blocked) { await set('Do not contact'); return {}; }
  const vars = agentVars(flags, row);
  const draft = flags.review_and_send_email === 'Yes';
  const testNote = production ? '' : 'TEST MODE: Production is set to No in Configuration. In production this email goes to the listing agent, ' + agent + '.';
  const { subject, body, html } = composeAgentEmail(flags, vars, await loanFacts(env, row), testNote);
  try {
    const result = await deliver(env, flags, { to, subject, body, html, draft, bcc: production ? bccList(flags) : [] });
    await set(production ? (draft ? 'Draft created' : 'Sent') : (draft ? 'Test draft created' : 'Test sent'), { at: new Date().toISOString(), id: result.id });
    await audit(env, 'Automation', (production ? '' : 'test.') + (draft ? 'email.draft' : 'email.sent'), row.listing_key, null, production ? to : to + ' (agent: ' + agent + ')');
    return {};
  } catch (err) {
    const message = (draft ? 'Could not create the Gmail draft to ' : 'Could not send the email to ') + to + ': ' + (err.message || String(err));
    await set('Failed', { error: message });
    return { error: message };
  }
}

/** Admin actions on the review list. */
export async function reviewAction(env, user, payload) {
  const keys = Array.isArray(payload.keys) ? payload.keys.map(String) : payload.key ? [String(payload.key)] : [];
  if (!keys.length) return { ok: false, error: 'Choose a listing first.' };
  const now = new Date().toISOString();
  const op = payload.op;
  const flags = await readFlags(env);
  const errors = [];
  // Posting needs Verified and the full loan details. Check every listing first, so a bulk post is all or nothing.
  if (op === 'approve') {
    const missing = [];
    for (const key of keys) {
      const row = await env.DB.prepare('SELECT * FROM assumable_review WHERE listing_key = ?').bind(key).first();
      if (!row) return { ok: false, error: key + ' is not in the review list.' };
      const gaps = await postingGaps(env, row);
      if (gaps.length) missing.push(`${row.address || key} (needs ${gaps.join(', ')})`);
    }
    if (missing.length) return { ok: false, error: `Turn on Verified and fill in the loan details before posting. Not ready: ${missing.slice(0, 5).join('; ')}${missing.length > 5 ? ` and ${missing.length - 5} more` : ''}.` };
  }
  for (const key of keys) {
    const row = await env.DB.prepare('SELECT * FROM assumable_review WHERE listing_key = ?').bind(key).first();
    if (!row) return { ok: false, error: key + ' is not in the review list.' };
    try {
      if (op === 'approve') {
        if (row.review_status === 'Off market') return { ok: false, error: key + ' is off market and cannot be posted.' };
        await ensureLoanRow(env, key);
        await env.DB.prepare("UPDATE assumable_review SET review_status = 'Posted', reject_reason = NULL, reviewed_by = ?, reviewed_at = ? WHERE listing_key = ?").bind(user.name, now, key).run();
        await audit(env, user.name, 'assumable.approve', key, row.review_status, 'Posted');
      } else if (op === 'reject') {
        const reason = String(payload.reason || '').trim().slice(0, 500) || null;
        await env.DB.prepare("UPDATE assumable_review SET review_status = 'Rejected', reject_reason = ?, reviewed_by = ?, reviewed_at = ? WHERE listing_key = ?").bind(reason, user.name, now, key).run();
        await audit(env, user.name, 'assumable.reject', key, row.review_status, 'Rejected' + (reason ? ': ' + reason : ''));
      } else if (op === 'unpublish') {
        await env.DB.prepare("UPDATE assumable_review SET review_status = 'Unpublished', reviewed_by = ?, reviewed_at = ? WHERE listing_key = ?").bind(user.name, now, key).run();
        await audit(env, user.name, 'assumable.unpublish', key, row.review_status, 'Unpublished');
      } else if (op === 'verify') {
        const on = !!payload.on;
        // Turning Verified on saves the loan details with it; they are all required.
        if (on) {
          const loan = cleanLoan(payload.loan);
          if (loan.error) return { ok: false, error: loan.error };
          await ensureLoanRow(env, key);
          await env.DB.prepare('UPDATE assumable_data SET interest_rate = ?, remaining_balance = ?, down_payment_required = ?, rental_restrictions = ?, balance_loan_term = ?, non_va_buyers = ?, monthly_payment = ? WHERE listing_key = ?')
            .bind(loan.rate, loan.balance, loan.down, loan.rental, loan.term, loan.nonVa, loan.payment, key).run();
          const fid = await loanProgramField(env);
          if (fid) await env.DB.prepare('INSERT INTO custom_values (listing_key, field_id, value) VALUES (?, ?, ?) ON CONFLICT(listing_key, field_id) DO UPDATE SET value = excluded.value').bind(key, fid, loan.program).run();
          await audit(env, user.name, 'assumable.loan', key, null, `${loan.program} ${loan.rate}% · $${loan.balance} · down $${loan.down} · rentals ${loan.rental} · non-VA buyers ${loan.nonVa} · ${loan.term} mo`);
        }
        await env.DB.prepare('UPDATE assumable_review SET verified = ?, verified_by = ?, verified_at = ? WHERE listing_key = ?').bind(on ? 1 : null, user.name, now, key).run();
        await audit(env, user.name, 'assumable.verified', key, row.verified ? 'On' : 'Off', on ? 'On' : 'Off');
      } else if (op === 'email') {
        await env.DB.prepare("UPDATE assumable_review SET email_status = 'Queued', email_error = NULL WHERE listing_key = ?").bind(key).run();
        await audit(env, user.name, 'email.requested', key, row.email_status, flags.review_and_send_email === 'Yes' ? 'Draft' : 'Send');
        await processQueuedEmails(env, flags, errors, key);
      } else if (op === 'dnc') {
        if (row.agent_email) await env.DB.prepare('INSERT OR IGNORE INTO do_not_contact (email, added_by, added_at) VALUES (?, ?, ?)').bind(row.agent_email.toLowerCase(), user.name, now).run();
        await env.DB.prepare("UPDATE assumable_review SET email_status = 'Do not contact' WHERE agent_email = ? OR listing_key = ?").bind(row.agent_email || '', key).run();
        await audit(env, user.name, 'email.do_not_contact', key, null, row.agent_email);
      } else {
        return { ok: false, error: 'Unknown review action.' };
      }
    } catch (err) {
      errors.push({ automation: 'Assumable review', listing: key, message: err.message || String(err) });
    }
  }
  if (errors.length) {
    await recordErrors(env, flags, errors);
    return { ok: false, error: errors.map(e => e.message).join(' ') };
  }
  return { ok: true };
}

/* ---------- Errors and alerts ---------- */
export async function recordErrors(env, flags, errors) {
  if (!errors || !errors.length) return;
  const now = new Date().toISOString();
  const ids = [];
  for (const e of errors) {
    try {
      const res = await env.DB.prepare('INSERT INTO automation_errors (automation, listing_key, message, created_at) VALUES (?, ?, ?, ?)')
        .bind(e.automation, e.listing || null, String(e.message).slice(0, 2000), now).run();
      ids.push({ id: res.meta && res.meta.last_row_id, ...e });
    } catch { /* the database itself is failing; nothing more we can store */ }
  }
  try {
    flags = flags || await readFlags(env);
    if (flags.error_alerts !== 'Yes') return;
    // Email each distinct error at most once a day.
    const dayAgo = new Date(Date.now() - 864e5).toISOString();
    const fresh = [];
    for (const e of ids) {
      const seen = await env.DB.prepare('SELECT id FROM automation_errors WHERE automation = ? AND message = ? AND notified = 1 AND created_at > ? LIMIT 1')
        .bind(e.automation, String(e.message).slice(0, 2000), dayAgo).first();
      if (seen) { if (e.id) await env.DB.prepare('UPDATE automation_errors SET notified = 2 WHERE id = ?').bind(e.id).run(); }
      else fresh.push(e);
    }
    if (!fresh.length) return;
    await sendAlert(env, flags, fresh);
    for (const e of fresh) if (e.id) await env.DB.prepare('UPDATE automation_errors SET notified = 1 WHERE id = ?').bind(e.id).run();
  } catch (err) {
    const why = 'The alert email could not be sent: ' + (err.message || String(err));
    for (const e of ids) if (e.id) await env.DB.prepare('UPDATE automation_errors SET notify_error = ? WHERE id = ?').bind(why, e.id).run().catch(() => {});
  }
}

async function sendAlert(env, flags, errors, test) {
  const lines = test ? ['This is a test alert from the SOS Realty website. Automation error alerts will arrive at this address.'] : [
    errors.length + ' automation error' + (errors.length === 1 ? '' : 's') + ' on the SOS Realty website:',
    '',
    ...errors.map(e => '- ' + e.automation + (e.listing ? ' · ' + e.listing : '') + ': ' + e.message),
    '',
    'Open the admin portal → Configuration → Automation errors for details.'
  ];
  const subject = test ? 'Test alert — SOS Realty website' : 'SOS Realty website: ' + errors.length + ' automation error' + (errors.length === 1 ? '' : 's');
  return deliver(env, flags, { to: flags.outreach_email, subject, body: lines.join('\n'), draft: false });
}

export async function sendTestAlert(env) {
  const flags = await readFlags(env);
  try { await sendAlert(env, flags, [], true); return { ok: true }; }
  catch (err) { return { ok: false, error: 'The test alert could not be sent: ' + (err.message || String(err)) }; }
}

/* ---------- Gmail ---------- */
const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token';
const GMAIL_API = 'https://gmail.googleapis.com/gmail/v1/users/me/';
const GMAIL_SCOPE = 'openid email https://www.googleapis.com/auth/gmail.compose';
let tokenCache = { token: null, exp: 0, email: null };

const GMAIL_NO_SEND = 'Gmail sending was not allowed. Click Reconnect Gmail and, on Google\'s screen, tick "Manage drafts and send emails" (or Select all).';
export async function gmailStatus(env, flags) {
  const row = await env.DB.prepare('SELECT * FROM gmail_auth WHERE id = 1').first();
  return {
    setUp: !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    connected: !!row,
    email: row ? row.email : null,
    connectedAt: row ? row.connected_at : null,
    matches: !!row && row.email.toLowerCase() === String(flags.outreach_email).toLowerCase(),
    // false when Google did not grant the permission to write drafts and send (the box was unticked).
    canSend: !row || !row.scope || /gmail\.(compose|send|modify)|mail\.google\.com/.test(row.scope)
  };
}

export function gmailConnectUrl(env, origin, state, hint) {
  const q = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID, redirect_uri: origin + '/api/gmail/callback', response_type: 'code',
    scope: GMAIL_SCOPE, access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state, login_hint: hint || ''
  });
  return GOOGLE_AUTH + '?' + q.toString();
}

function jwtEmail(idToken) {
  try {
    const part = idToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(part + '='.repeat((4 - part.length % 4) % 4))).email || null;
  } catch { return null; }
}

export async function gmailCallback(env, origin, code, user) {
  const res = await fetch(GOOGLE_TOKEN, {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: origin + '/api/gmail/callback', grant_type: 'authorization_code' })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.refresh_token) throw new Error(data.error_description || data.error || 'Google did not return a refresh token.');
  // Google lets the person untick "Manage drafts and send emails". Without it every email fails, so don't connect.
  if (data.scope && !/gmail\.(compose|send|modify)|mail\.google\.com/.test(data.scope)) throw new Error(GMAIL_NO_SEND);
  let email = data.id_token ? jwtEmail(data.id_token) : null;
  if (!email) {
    const p = await fetch(GMAIL_API + 'profile', { headers: { authorization: 'Bearer ' + data.access_token } }).then(r => r.json()).catch(() => ({}));
    email = p.emailAddress || null;
  }
  if (!email) throw new Error('Google did not say which account was connected.');
  const now = new Date().toISOString();
  await env.DB.prepare('INSERT INTO gmail_auth (id, email, refresh_token, connected_at, scope) VALUES (1, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET email = excluded.email, refresh_token = excluded.refresh_token, connected_at = excluded.connected_at, scope = excluded.scope')
    .bind(email.toLowerCase(), data.refresh_token, now, String(data.scope || '')).run();
  tokenCache = { token: data.access_token, exp: Date.now() + (Number(data.expires_in || 3600) - 60) * 1000, email: email.toLowerCase() };
  await audit(env, user.name, 'gmail.connect', null, null, email);
  return email.toLowerCase();
}

export async function gmailDisconnect(env, user) {
  const row = await env.DB.prepare('SELECT email FROM gmail_auth WHERE id = 1').first();
  await env.DB.prepare('DELETE FROM gmail_auth').run();
  tokenCache = { token: null, exp: 0, email: null };
  await audit(env, user.name, 'gmail.disconnect', null, row ? row.email : null, null);
  return { ok: true };
}

async function accessToken(env) {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) throw new Error('Gmail is not set up on the server. Add the GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET secrets.');
  const row = await env.DB.prepare('SELECT * FROM gmail_auth WHERE id = 1').first();
  if (!row) throw new Error('Gmail is not connected. Open Admin → Configuration and click Connect Gmail.');
  if (tokenCache.token && tokenCache.email === row.email && Date.now() < tokenCache.exp) return { token: tokenCache.token, email: row.email };
  const res = await fetch(GOOGLE_TOKEN, {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, refresh_token: row.refresh_token, grant_type: 'refresh_token' })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    if (data.error === 'invalid_grant') throw new Error('Gmail access expired or was revoked. Reconnect Gmail in Configuration.');
    throw new Error('Google sign-in failed: ' + (data.error_description || data.error || res.status));
  }
  tokenCache = { token: data.access_token, exp: Date.now() + (Number(data.expires_in || 3600) - 60) * 1000, email: row.email };
  return { token: data.access_token, email: row.email };
}

function utf8B64(s) {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
export function buildMime({ from, to, subject, body, html, bcc }) {
  const bccLine = (bcc || []).filter(Boolean).join(', ');
  [from, to, bccLine].forEach(v => { if (/[\r\n]/.test(v)) throw new Error('An email address contains a line break.'); });
  const head = s => /^[\x20-\x7e]*$/.test(s) ? s : '=?UTF-8?B?' + utf8B64(s) + '?=';
  const b64 = text => utf8B64(String(text).replace(/\r?\n/g, '\r\n')).replace(/.{1,76}/g, '$&\r\n');
  const top = ['From: ' + from, 'To: ' + to, ...(bccLine ? ['Bcc: ' + bccLine] : []), 'Subject: ' + head(String(subject).replace(/[\r\n]+/g, ' ')), 'MIME-Version: 1.0'];
  let msg;
  if (html) {
    // Formatted email with a plain-text copy, so every mail program can show it.
    const b = 'sos_' + crypto.randomUUID().replace(/-/g, '');
    msg = [...top, 'Content-Type: multipart/alternative; boundary="' + b + '"', '',
      '--' + b, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', b64(body),
      '--' + b, 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', b64(html),
      '--' + b + '--', ''].join('\r\n');
  } else {
    msg = [...top, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', b64(body)].join('\r\n');
  }
  return utf8B64(msg).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function deliver(env, flags, { to, subject, body, html, draft, bcc }) {
  const { token, email } = await accessToken(env);
  if (email.toLowerCase() !== String(flags.outreach_email).toLowerCase()) {
    throw new Error('The connected Gmail account (' + email + ') is not the Email in Configuration (' + flags.outreach_email + '). Reconnect Gmail with ' + flags.outreach_email + ', or change the Email setting.');
  }
  // Send as: a "Send mail as" address set up in that Gmail account. Gmail uses it as the From address only if
  // it is verified there; otherwise Gmail quietly sends from the Gmail address.
  const sendAs = String(flags.send_as_email || '').trim();
  const from = sendAs ? (flags.sender_name ? `"${labelName(env, String(flags.sender_name)).replace(/["\r\n]/g, '')}" <${sendAs}>` : sendAs) : email;
  const raw = buildMime({ from, to, subject: labelTitle(env, subject), body: labelText(env, body), html: labelHtml(env, html), bcc });
  const res = await fetch(GMAIL_API + (draft ? 'drafts' : 'messages/send'), {
    method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify(draft ? { message: { raw } } : { raw })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data.error && data.error.message ? data.error.message : '';
    if (res.status === 403 && /insufficient authentication scopes/i.test(msg)) {
      // Remember it so the Gmail box on Configuration says so, instead of "Connected".
      await env.DB.prepare("UPDATE gmail_auth SET scope = 'no-send' WHERE id = 1").run().catch(() => {});
      throw new Error(GMAIL_NO_SEND);
    }
    throw new Error('Gmail answered ' + res.status + (msg ? ': ' + msg : '.'));
  }
  return { id: data.id || null };
}

/* ---------- Live Trestle feed (runs on the schedule once credentials are added) ---------- */
const TRESTLE_TOKEN = 'https://api-trestle.corelogic.com/trestle/oidc/connect/token';
const TRESTLE_PROPERTY = 'https://api-trestle.corelogic.com/trestle/odata/Property';
const TRESTLE_OPEN_HOUSE = 'https://api-trestle.corelogic.com/trestle/odata/OpenHouse';
const OPEN_FIELDS = 'OpenHouseKey,ListingKey,OpenHouseDate,OpenHouseStartTime,OpenHouseEndTime,OpenHouseRemarks,OpenHouseType,OpenHouseStatus';
const VEGAS_TZ = 'America/Los_Angeles';
const vegasDay = d => new Intl.DateTimeFormat('en-CA', { timeZone: VEGAS_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

/** "Sat, Dec 13 · 11 AM–2 PM" in Las Vegas time. Start and end may be full timestamps or plain HH:MM:SS. */
function openHouseLabel(o) {
  const date = String(o.OpenHouseDate || '').slice(0, 10);
  const at = t => {
    if (!t) return null;
    const s = String(t);
    if (/^\d{1,2}:\d{2}/.test(s)) { const [h, m] = s.split(':').map(Number); return { h, m }; }
    const d = new Date(s); if (isNaN(d)) return null;
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: VEGAS_TZ, hour: 'numeric', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map(x => [x.type, x.value]));
    return { h: Number(parts.hour), m: Number(parts.minute) };
  };
  const fmt = (t, withAmPm) => { const h12 = t.h % 12 || 12; return h12 + (t.m ? ':' + String(t.m).padStart(2, '0') : '') + (withAmPm ? (t.h < 12 ? ' AM' : ' PM') : ''); };
  const a = at(o.OpenHouseStartTime), b = at(o.OpenHouseEndTime);
  let day = '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) day = new Date(date + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
  let time = '';
  if (a && b) time = (a.h < 12) === (b.h < 12) ? fmt(a, false) + '–' + fmt(b, true) : fmt(a, true) + '–' + fmt(b, true);
  else if (a) time = fmt(a, true);
  const virtual = /virtual|live/i.test(o.OpenHouseType || '') ? ' (virtual)' : '';
  return [day, time].filter(Boolean).join(' · ') + virtual || 'Open house';
}
// Skip cancelled ones, and ones that already ended (the end time is a full timestamp in the RESO feed).
const openUsable = o => {
  if (!o || !o.ListingKey || /cancel|ended/i.test(o.OpenHouseStatus || '')) return false;
  const end = o.OpenHouseEndTime && /T/.test(String(o.OpenHouseEndTime)) ? new Date(o.OpenHouseEndTime) : null;
  return !(end && !isNaN(end) && end.getTime() < Date.now());
};

/** Upcoming open houses (today on, Las Vegas time). With keys, only for those listings; without, every one in the feed. */
async function fetchOpenHouses(token, keys) {
  const today = vegasDay(new Date());
  const get = async (filter, skip) => {
    const q = TRESTLE_OPEN_HOUSE + '?$select=' + encodeURIComponent(OPEN_FIELDS) + '&$filter=' + encodeURIComponent(filter)
      + '&$orderby=' + encodeURIComponent('OpenHouseDate asc') + '&$top=1000' + (skip ? '&$skip=' + skip : '');
    const res = await fetch(q, { headers: { authorization: 'Bearer ' + token, accept: 'application/json' } });
    if (!res.ok) { const e = new Error('Trestle answered ' + res.status + ' for open houses.'); e.status = res.status; throw e; }
    return (await res.json()).value || [];
  };
  const out = [];
  if (keys) {
    for (let i = 0; i < keys.length; i += 40) {
      const ors = keys.slice(i, i + 40).map(k => "ListingKey eq '" + String(k).replace(/'/g, "''") + "'").join(' or ');
      out.push(...await get('OpenHouseDate ge ' + today + ' and (' + ors + ')', 0));
    }
  } else {
    for (let skip = 0; skip < 6000; skip += 1000) {
      const rows = await get('OpenHouseDate ge ' + today, skip);
      out.push(...rows);
      if (rows.length < 1000) break;
    }
  }
  const time = o => String(o.OpenHouseDate || '').slice(0, 10) + ' ' + String(o.OpenHouseStartTime || '');
  return out.filter(openUsable).sort((a, b) => time(a).localeCompare(time(b)))
    .map(o => ({ ...o, Label: openHouseLabel(o) }));
}

// The open-house list changes a few times a day, so one isolate keeps it for 10 minutes.
const openCache = new Map();
async function cached(key, ms, make) {
  const hit = openCache.get(key);
  if (hit && hit.until > Date.now()) return hit.value;
  const value = await make();
  openCache.set(key, { until: Date.now() + ms, value });
  if (openCache.size > 50) openCache.delete(openCache.keys().next().value);
  return value;
}
const TRESTLE_FIELDS = 'ListingKey,ListingId,StandardStatus,ListPrice,UnparsedAddress,City,PublicRemarks,PrivateRemarks,ListAgentFullName,ListAgentFirstName,ListAgentEmail,ModificationTimestamp,ListingContractDate,OnMarketDate,'
  + 'OccupantType,LeaseExpiration,LeaseTerm,TotalActualRent,LeaseAmount,LeaseAmountFrequency,ExistingLeaseType,TenantPays,LivingArea,BedroomsTotal,BathroomsTotalInteger,TaxAnnualAmount,AssociationFee,AssociationFeeFrequency';

/* Other scans (turnkey rentals) that run on the same listings after every assumable scan. */
const feedScanners = [];
export function onFeedScan(fn) { feedScanners.push(fn); }
export async function runFeedScanners(env, listings, source) {
  const out = {};
  for (const fn of feedScanners) { try { Object.assign(out, await fn(env, listings, source)); } catch (err) { await recordErrors(env, null, [{ automation: 'Feed scan', listing: null, message: err.message || String(err) }]); } }
  return out;
}

async function setInternal(env, key, value) {
  const now = new Date().toISOString();
  await env.DB.prepare("INSERT INTO settings (key, value, updated_by, updated_at) VALUES (?, ?, 'System', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at").bind(key, value, now).run();
}
export const FEED_SCHEDULE = 'Daily at 6:00 AM Pacific (7:00 AM during daylight saving time). The website keeps the last pulled listings until the next pull.';
const hasPair = (id, secret) => !!(id && String(id).trim() && secret && String(secret).trim());
/** Public catalog uses the IDX / website Trestle key. */
export function feedConfigured(env) { return hasPair(env.TRESTLE_CLIENT_ID, env.TRESTLE_CLIENT_SECRET); }
/**
 * Daily and "Pull live feed now" use the VOW key when both TRESTLE_VOW_CLIENT_ID and
 * TRESTLE_VOW_CLIENT_SECRET are set (that feed includes PrivateRemarks). Otherwise the IDX key.
 */
export function scanCreds(env) {
  if (hasPair(env.TRESTLE_VOW_CLIENT_ID, env.TRESTLE_VOW_CLIENT_SECRET)) {
    return { clientId: env.TRESTLE_VOW_CLIENT_ID, clientSecret: env.TRESTLE_VOW_CLIENT_SECRET, source: 'vow' };
  }
  return { clientId: env.TRESTLE_CLIENT_ID, clientSecret: env.TRESTLE_CLIENT_SECRET, source: 'idx' };
}
export function scanConfigured(env) { const c = scanCreds(env); return hasPair(c.clientId, c.clientSecret); }

/** Admin → a home's details page: the listing's agent remarks (PrivateRemarks), read from the VOW feed for one
 *  listing. Agent-only: called only for admins and never sent to visitors or buyers. Dec 24, 2026. */
const agentRemarksCache = new Map();
/* Showing instructions (Dec 27, 2026): the VOW record's showing fields (directions, occupancy, lockbox, resident or
   showing contact, showing requirements), as [label, value] pairs. Agent-only, like PrivateRemarks. */
const SHOWING_ORDER = ['Directions', 'ShowingInstructions', 'ShowingRequirements', 'Occupan', 'Resident', 'LockBox', 'Lockbox', 'ShowingContact', 'Show', 'Appointment', 'Gate', 'Alarm', 'Pets'];
/* Mortgage / public-record fields (Dec 27, 2026), if the VOW record carries any (Realist tax data is usually a separate
   CoreLogic product, so this is often empty). Agent-only. */
export function recordFields(row) {
  const want = /(Mortgage|Lender|Lien|Loan(?!Term)|Deed|Recording|Borrower|Grantee|Grantor|LastSale|PriorSale|TaxSale|Assessed|Encumbrance|Owner(Name|Occupied))/i;
  const skip = /(Timestamp|Key$|Url|ListAgent|BuyerAgent|CoListAgent)/i, out = [];
  for (const [k, v] of Object.entries(row || {})) {
    if (!want.test(k) || skip.test(k)) continue;
    const val = Array.isArray(v) ? v.filter(x => x != null && String(x).trim()).join(', ') : v == null ? '' : String(v).trim();
    if (val) out.push([words(k.replace(/^[A-Z]{2,8}_/, '')), val.slice(0, 500)]);
  }
  return out;
}
export function showingFields(row) {
  const want = /^(Directions|Showing|Show[A-Z_]|Lock ?Box|LockBox|Lockbox|Occupan|Resident|Appointment|GateCode|Alarm|AccessCode|Pets?Showing|Tenant)/i;
  const skip = /(Timestamp|Date$|Key$|MlsId$|Email$|Url|YN$|Count$|Days$)/i, seen = new Set(), out = [];
  for (const [k, v] of Object.entries(row || {})) {
    const base = k.replace(/^[A-Z]{2,8}_/, '');
    if (!want.test(base) || skip.test(base)) continue;
    const val = Array.isArray(v) ? v.filter(x => x != null && String(x).trim()).join(', ') : v == null ? '' : String(v).trim();
    if (!val) continue;
    const label = words(base).replace(/Lock Box/i, 'Lockbox').replace(/\bYN\b/, '').trim(), sig = label.toLowerCase() + '|' + val.toLowerCase();
    if (seen.has(sig)) continue; seen.add(sig);
    out.push({ field: k, label, value: val.slice(0, 2000) });
  }
  const rank = f => { const i = SHOWING_ORDER.findIndex(o => f.field.replace(/^[A-Z]{2,8}_/, '').startsWith(o)); return i < 0 ? 99 : i; };
  return out.sort((a, b) => rank(a) - rank(b)).map(f => [f.label, f.value]);
}
export async function agentRemarks(env, key, mls) {
  const c = scanCreds(env);
  if (c.source !== 'vow' || !hasPair(c.clientId, c.clientSecret)) return { ok: false, reason: 'no-vow', error: 'Agent remarks need the VOW feed key (TRESTLE_VOW_CLIENT_ID and TRESTLE_VOW_CLIENT_SECRET).' };
  const k = String(key || '').trim(), n = String(mls || '').trim().replace(/^GLVAR/i, '');
  if (!k && !/^[A-Za-z0-9-]{1,20}$/.test(n)) return { ok: false, error: 'No listing given.' };
  const id = k || 'mls:' + n, hit = agentRemarksCache.get(id);
  if (hit && hit.until > Date.now()) return hit.value;
  const access = await trestleAccessToken(c.clientId, c.clientSecret);
  if (!access) return { ok: false, error: 'Could not sign in to the MLS feed.' };
  const filter = k ? "ListingKey eq '" + k.replace(/'/g, "''") + "'" : "ListingId eq '" + n + "'";
  // No $select (Dec 27, 2026): the whole record, so every showing field the MLS sends is found by name. Naming a field
  // the feed doesn't have would make Trestle refuse the request.
  const res = await fetch(TRESTLE_PROPERTY + '?$top=1&$filter=' + encodeURIComponent(filter), { headers: { authorization: 'Bearer ' + access, accept: 'application/json' } });
  if (!res.ok) return { ok: false, error: 'The MLS feed answered ' + res.status + '.' };
  const row = ((await res.json()).value || [])[0];
  const value = row ? { ok: true, found: true, listingKey: row.ListingKey, mls: row.ListingId || '', remarks: String(row.PrivateRemarks || '').trim(), updatedAt: row.ModificationTimestamp || '', showing: showingFields(row), mortgage: recordFields(row), fieldCount: Object.keys(row).length } : { ok: true, found: false };
  agentRemarksCache.set(id, { until: Date.now() + 10 * 60000, value });
  if (agentRemarksCache.size > 200) agentRemarksCache.delete(agentRemarksCache.keys().next().value);
  return value;
}

/** Admin → a home's details page: the listing's history (status and price changes) from Trestle's
 *  HistoryTransactional resource. Dec 25, 2026. Each feed key is tried separately (IDX, then VOW), because the MLS
 *  decides per feed whether history is included. The answer says, for each feed, whether it has history, so the
 *  admin knows whether it could ever be shown to buyers (IDX) or only to agents (VOW). Admins only; 10-minute cache. */
const TRESTLE_HISTORY = 'https://api-trestle.corelogic.com/trestle/odata/HistoryTransactional';
const historyCache = new Map();
export async function listingHistory(env, key, mls) {
  const k = String(key || '').trim(), n = String(mls || '').trim().replace(/^GLVAR/i, '');
  if (!k && !/^[A-Za-z0-9-]{1,20}$/.test(n)) return { ok: false, error: 'No listing given.' };
  const id = k || 'mls:' + n, hit = historyCache.get(id);
  if (hit && hit.until > Date.now()) return hit.value;
  const feeds = [];
  if (hasPair(env.TRESTLE_CLIENT_ID, env.TRESTLE_CLIENT_SECRET)) feeds.push(['IDX', env.TRESTLE_CLIENT_ID, env.TRESTLE_CLIENT_SECRET]);
  if (hasPair(env.TRESTLE_VOW_CLIENT_ID, env.TRESTLE_VOW_CLIENT_SECRET)) feeds.push(['VOW', env.TRESTLE_VOW_CLIENT_ID, env.TRESTLE_VOW_CLIENT_SECRET]);
  if (!feeds.length) return { ok: false, reason: 'no-feed', error: 'This site has no MLS feed key, so listing history cannot be checked here.' };
  const q = s => String(s).replace(/'/g, "''");
  let listingKey = k, listingId = n;
  const out = [];
  for (const [feed, cid, sec] of feeds) {
    const access = await trestleAccessToken(cid, sec);
    if (!access) { out.push({ feed, status: 'error', error: 'Could not sign in with the ' + feed + ' key.' }); continue; }
    const headers = { authorization: 'Bearer ' + access, accept: 'application/json' };
    if (!listingKey || !listingId) {   // fill in the other id from the listing itself
      const f = listingKey ? "ListingKey eq '" + q(listingKey) + "'" : "ListingId eq '" + q(listingId) + "'";
      const r = await fetch(TRESTLE_PROPERTY + '?$select=ListingKey,ListingId&$top=1&$filter=' + encodeURIComponent(f), { headers }).catch(() => null);
      const row = r && r.ok ? ((await r.json()).value || [])[0] : null;
      if (row) { listingKey = listingKey || row.ListingKey; listingId = listingId || row.ListingId || ''; }
    }
    const tries = [listingKey && "ResourceRecordKey eq '" + q(listingKey) + "'", listingId && "ResourceRecordID eq '" + q(listingId) + "'"].filter(Boolean);
    let rows = null, why = '', denied = false;
    for (const f of tries) {
      const r = await fetch(TRESTLE_HISTORY + '?$top=300&$filter=' + encodeURIComponent(f), { headers }).catch(e => ({ ok: false, status: 0, text: async () => String(e && e.message || e) }));
      if (r.ok) { rows = (await r.json()).value || []; break; }
      const body = (await r.text().catch(() => '')).slice(0, 200);
      if (r.status === 401 || r.status === 403 || r.status === 404) { denied = true; why = 'Trestle answered ' + r.status + (body ? ': ' + body : ''); break; }
      why = 'Trestle answered ' + r.status + (body ? ': ' + body : '');
    }
    if (rows) {
      const clean = rows.map(r => ({ at: r.ModificationTimestamp || r.ChangeTimestamp || r.HistoryTransactionalTimestamp || '', field: r.FieldName || r.FieldKey || '',
        from: r.PreviousValue ?? '', to: r.NewValue ?? '', type: r.ChangeType || r.ClassName || '' })).sort((a, b) => String(b.at).localeCompare(String(a.at)));
      out.push({ feed, status: 'ok', rows: clean, fields: rows[0] ? Object.keys(rows[0]).filter(x => !x.startsWith('@')).slice(0, 30) : [] });
    } else out.push({ feed, status: denied ? 'not-included' : 'error', error: why || 'No answer.' });
  }
  const value = { ok: true, listingKey, mls: listingId, feeds: out };
  historyCache.set(id, { until: Date.now() + 10 * 60000, value });
  if (historyCache.size > 200) historyCache.delete(historyCache.keys().next().value);
  return value;
}

/* One Trestle sign-in lasts about an hour. Reuse it so every listing page does not wait on a new token. */
const trestleTokens = new Map();
async function trestleAccessToken(clientId, clientSecret) {
  const key = String(clientId || '');
  const hit = trestleTokens.get(key);
  if (hit && hit.until > Date.now()) return hit.token;
  const tok = await fetch(TRESTLE_TOKEN, {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, grant_type: 'client_credentials', scope: 'api' })
  }).then(r => r.json()).catch(() => ({}));
  const token = tok.access_token || '';
  if (token) trestleTokens.set(key, { token, until: Date.now() + Math.max(60, Number(tok.expires_in || 3600) - 120) * 1000 });
  return token;
}

const PUBLIC_FIELDS = 'ListingKey,ListingId,ListOfficeName,StandardStatus,ListPrice,ClosePrice,UnparsedAddress,City,PublicRemarks,PropertyType,PropertySubType,BedroomsTotal,BathroomsTotalInteger,LivingArea,DaysOnMarket,GarageSpaces,Stories,AssociationFee,View,SubdivisionName,InteriorFeatures,HighSchoolDistrict,YearBuilt,LotSizeAcres,Latitude,Longitude,VirtualTourURLUnbranded,CloseDate,NewConstructionYN,BuilderName,BuilderModel,PropertyCondition,ModificationTimestamp';
/* Dec 25, 2026: the site shows every city and area in the MLS feed (it used to keep only Las Vegas, Henderson,
   North Las Vegas and Boulder City). A city filter is only used when a visitor picks one. */
const cityEq = city => { const c = String(city || '').trim().slice(0, 60); return c ? "City eq '" + c.replace(/'/g, "''") + "'" : ''; };

function words(value) {
  return String(value || '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').trim();
}
function asList(value) {
  if (value == null || value === '') return [];
  const parts = Array.isArray(value) ? value : String(value).split(',');
  return parts.map(part => words(part)).filter(Boolean);
}
/* Multiple dwellings (duplex, triplex, fourplex, house plus units): the MLS class of the same name. RESO calls it Residential Income.
   They have their own page and are never mixed into the home search. Dec 25, 2026. */
/* Dec 25, 2026: the Las Vegas feed sends Matrix's Multiple Dwelling class as PropertyType Residential with the
   sub-types below (Multi Family 136, Duplex 35, Triplex 15 that day), not as ResidentialIncome. Both are covered,
   and those sub-types are kept out of the home search so each listing shows in one place. */
// Trestle filters on the feed's own codes (MultiFamily, no space); a label like 'Multi Family' makes it refuse the whole
// request, which emptied every search on Dec 25, 2026. Rows are compared without spaces or hyphens, so both spellings match.
const MULTI_SUBTYPES = ['MultiFamily', 'Duplex', 'Triplex', 'Quadruplex'];
const MULTI_KEYS = new Set([...MULTI_SUBTYPES, 'Fourplex'].map(t => t.toLowerCase()));
const isMultiRow = row => row.PropertyType === 'ResidentialIncome' || (row.PropertyType === 'Residential' && MULTI_KEYS.has(String(row.PropertySubType || '').replace(/[\s-]/g, '').toLowerCase()));
const HOME_CLASS = "(PropertyType eq 'Residential' and " + MULTI_SUBTYPES.map(t => "PropertySubType ne '" + t + "'").join(' and ') + ')';
const MULTI_CLASS = "(PropertyType eq 'ResidentialIncome' or (PropertyType eq 'Residential' and (" + MULTI_SUBTYPES.map(t => "PropertySubType eq '" + t + "'").join(' or ') + ')))';
const ANY_CLASS = "(PropertyType eq 'Residential' or PropertyType eq 'ResidentialIncome')";
const MULTI_FIELDS = PUBLIC_FIELDS + ',NumberOfUnitsTotal,StructureType,NetOperatingIncome,GrossScheduledIncome';
/* Dec 28, 2026 (QA issues CHR-03/04/09/QA-24): state, ZIP, county and full / half baths. Asked for first; if the feed
   refused them, the same request is repeated with PUBLIC_FIELDS (a 400 never takes the listings down). */
const DETAIL_FIELDS = PUBLIC_FIELDS + ',StateOrProvince,PostalCode,CountyOrParish,BathroomsFull,BathroomsHalf';
export const isMultiQuery = params => params.get('class') === 'multi';
/* Map area (Dec 26, 2026): ?bbox=south,west,north,east keeps the list to the homes inside the map the visitor is looking at. */
export function bboxOf(params) {
  const b = String(params.get('bbox') || '').split(',').map(Number);
  if (b.length !== 4 || b.some(n => !Number.isFinite(n))) return null;
  const [s, w, n, e] = b;
  return s < n && w < e && s >= -90 && n <= 90 && w >= -180 && e <= 180 ? { s, w, n, e } : null;
}
/** Building type, from the MLS labels first and the number of units second. */
export function multiKind(row) {
  const label = (words(row.PropertySubType) + ' ' + asList(row.StructureType).join(' ')).toLowerCase();
  if (/house (plus|\+|and|with) ?unit/.test(label)) return 'House plus unit(s)';
  if (/duplex/.test(label)) return 'Duplex';
  if (/triplex/.test(label)) return 'Triplex';
  if (/quad(ru)?plex|four ?plex/.test(label)) return 'Fourplex';
  return { 2: 'Duplex', 3: 'Triplex', 4: 'Fourplex' }[Number(row.NumberOfUnitsTotal)] || 'Multi-unit';
}
function multiFacts(row) {
  if (!isMultiRow(row)) return {};
  return { PropertyType: row.PropertyType, MultiKind: multiKind(row), NumberOfUnitsTotal: row.NumberOfUnitsTotal ?? null,
    NetOperatingIncome: row.NetOperatingIncome ?? null, GrossScheduledIncome: row.GrossScheduledIncome ?? null };
}
function publicProperty(row) {
  const status = { ComingSoon: 'Coming Soon', ActiveUnderContract: 'Active Under Contract' }[row.StandardStatus] || row.StandardStatus;
  const media = (row.Media || []).filter(item => item && item.MediaURL)
    .sort((a, b) => (/^FrontOfStructure$/i.test(a.ImageOf || '') ? 0 : 1) - (/^FrontOfStructure$/i.test(b.ImageOf || '') ? 0 : 1) || (a.Order || 0) - (b.Order || 0))
    .slice(0, 8);
  return {
    property: {
      ListingKey: row.ListingKey, ListingId: row.ListingId, StandardStatus: status, ListPrice: row.ListPrice, ClosePrice: row.ClosePrice,
      UnparsedAddress: row.UnparsedAddress, City: row.City, PublicRemarks: row.PublicRemarks || '', PropertySubType: words(row.PropertySubType),
      BedroomsTotal: row.BedroomsTotal, BathroomsTotalInteger: row.BathroomsTotalInteger, LivingArea: row.LivingArea, DaysOnMarket: row.DaysOnMarket,
      GarageSpaces: row.GarageSpaces, Stories: row.Stories, AssociationFee: row.AssociationFee, View: asList(row.View), SubdivisionName: row.SubdivisionName,
      InteriorFeatures: asList(row.InteriorFeatures), HighSchoolDistrict: row.HighSchoolDistrict, YearBuilt: row.YearBuilt, LotSizeAcres: row.LotSizeAcres,
      Latitude: row.Latitude, Longitude: row.Longitude, VirtualTourURLUnbranded: row.VirtualTourURLUnbranded || '', CloseDate: row.CloseDate,
      NewConstructionYN: !!row.NewConstructionYN, BuilderName: row.BuilderName, BuilderModel: row.BuilderModel, PropertyCondition: words(row.PropertyCondition),
      ModificationTimestamp: row.ModificationTimestamp || null,
      // Listing brokerage (MLS attribution on every card and detail), state, ZIP, county, full / half baths.
      ListOfficeName: row.ListOfficeName || '', StateOrProvince: row.StateOrProvince || '', PostalCode: row.PostalCode || '',
      CountyOrParish: row.CountyOrParish || '', BathroomsFull: row.BathroomsFull ?? null, BathroomsHalf: row.BathroomsHalf ?? null,
      ...multiFacts(row)
    },
    media: media.map(item => ({ ResourceRecordKey: row.ListingKey, MediaURL: item.MediaURL, Order: item.Order || 0 }))
  };
}

const FOR_SALE = "(StandardStatus eq 'Active' or StandardStatus eq 'ComingSoon' or StandardStatus eq 'Pending' or StandardStatus eq 'ActiveUnderContract')";

function catalogOrder(sort, status) {
  if (status === 'Sold' && (!sort || sort === 'sold' || sort === 'recommended')) return 'CloseDate desc';
  switch (sort) {
    case 'price-asc': return 'ListPrice asc';
    case 'price-desc': return 'ListPrice desc';
    case 'newest': return 'DaysOnMarket asc';
    case 'size': return 'LivingArea desc';
    case 'sold': return 'CloseDate desc';
    default: return 'ModificationTimestamp desc';
  }
}

/** City, status, price, and beds from the search page. A listing key looks up that home with no page cap. */
function catalogFilter(params, lookupClass = ANY_CLASS) {
  // A lookup (one listing, an MLS number, an address) finds homes and multiple dwellings. A search stays in one class.
  const multi = isMultiQuery(params);
  const addr = addressTokens(params);
  if (addr.length) {
    // Address search: any status (for sale, pending, sold), Residential, each word in the address.
    const words = addr.map(w => "contains(tolower(UnparsedAddress),'" + w.replace(/'/g, "''") + "')").join(' and ');
    return "(StandardStatus eq 'Active' or StandardStatus eq 'ComingSoon' or StandardStatus eq 'Pending' or StandardStatus eq 'ActiveUnderContract' or StandardStatus eq 'Closed') and " + (multi ? MULTI_CLASS : lookupClass) + ' and ' + words;
  }
  const key = (params.get('key') || '').trim();
  // One or more MLS numbers (comma or space separated), e.g. from the MLS # box on the search page.
  const listingIds = (params.get('listingId') || '').split(/[\s,;]+/).map(x => x.trim()).filter(x => /^[A-Za-z0-9-]{1,20}$/.test(x)).slice(0, 20);
  const keys = (params.get('keys') || '').split(',').map(part => part.trim()).filter(Boolean).slice(0, 20);
  if (key || listingIds.length || keys.length) {
    const ors = [];
    if (key) ors.push("ListingKey eq '" + key.replace(/'/g, "''") + "'");
    keys.forEach(item => ors.push("ListingKey eq '" + item.replace(/'/g, "''") + "'"));
    listingIds.forEach(id => ors.push("ListingId eq '" + id + "'"));
    return '(' + ors.join(' or ') + ') and ' + (multi ? MULTI_CLASS : lookupClass);
  }
  const city = params.get('city') || '';
  const where = cityEq(city);
  const status = params.get('status') || '';
  let state = FOR_SALE;
  if (status === 'Sold') state = "StandardStatus eq 'Closed'";
  else if (status === 'Active') state = "StandardStatus eq 'Active'";
  else if (status === 'Pending') state = "(StandardStatus eq 'Pending' or StandardStatus eq 'ActiveUnderContract')";
  else if (status === 'any') state = "(StandardStatus eq 'Active' or StandardStatus eq 'ComingSoon' or StandardStatus eq 'Pending' or StandardStatus eq 'ActiveUnderContract' or StandardStatus eq 'Closed')";
  // Featured listings (Dec 26, 2026): only the listings of the site's agent (set in Configuration → Featured Listings).
  const agentId = String(params.get('agentId') || '').trim(), agentName = String(params.get('agentName') || '').trim();
  const mine = params.get('mine') === '1' ? (agentId ? "ListAgentMlsId eq '" + agentId.replace(/'/g, "''") + "'" : agentName ? "ListAgentFullName eq '" + agentName.replace(/'/g, "''") + "'" : "ListingKey eq 'none'") : '';
  const box = bboxOf(params);
  const area = box ? `Latitude ge ${box.s} and Latitude le ${box.n} and Longitude ge ${box.w} and Longitude le ${box.e}` : '';
  const parts = [state, multi ? MULTI_CLASS : HOME_CLASS, where, area, mine].filter(Boolean);
  // New construction page (QA issue CHR-10, Dec 28, 2026): only listings the MLS marks as new construction.
  if (params.get('newbuild') === '1') parts.push('NewConstructionYN eq true');
  const minPrice = Number(params.get('minPrice')), maxPrice = Number(params.get('maxPrice'));
  const minBeds = Number(params.get('minBeds')), minBaths = Number(params.get('minBaths'));
  const days = Number(params.get('days'));
  if (minPrice > 0) parts.push('ListPrice ge ' + minPrice);
  if (maxPrice > 0) parts.push('ListPrice le ' + maxPrice);
  if (minBeds > 0) parts.push('BedroomsTotal ge ' + minBeds);
  if (minBaths > 0) parts.push('BathroomsTotalInteger ge ' + minBaths);
  if (days > 0) parts.push('DaysOnMarket le ' + days);
  // "More filters": living area, lot (acres), year built, garage, stories, HOA and home type.
  const num = k => { const v = Number(params.get(k)); return Number.isFinite(v) && v > 0 ? v : 0; };
  [['minSqft', 'LivingArea ge '], ['maxSqft', 'LivingArea le '], ['minLot', 'LotSizeAcres ge '], ['maxLot', 'LotSizeAcres le '],
    ['minYear', 'YearBuilt ge '], ['maxYear', 'YearBuilt le '], ['garage', 'GarageSpaces ge ']]
    .forEach(([k, expr]) => { const v = num(k); if (v) parts.push(expr + v); });
  const stories = num('stories');
  if (stories === 1) parts.push('Stories eq 1');
  else if (stories >= 2) parts.push('Stories ge 2');
  const hoa = params.get('hoa');
  if (hoa === 'yes') parts.push('AssociationFee gt 0');
  else if (hoa === 'no') parts.push('(AssociationFee eq null or AssociationFee eq 0)');
  const type = multi ? '' : params.get('type');
  if (type === 'Townhome') parts.push("PropertySubType eq 'Townhouse'");
  else if (type === 'Condo') parts.push("PropertySubType eq 'Condominium'");
  else if (type === 'House') parts.push("PropertySubType ne 'Townhouse' and PropertySubType ne 'Condominium'");
  return parts.join(' and ');
}

/** Public listing facts for the website. Nothing here is written to the database, and agent-only fields stay out.
 *  Every response is one page of the full valley feed plus the total count. There is no 120-home cap. */
/* Coordinates of listings by key (for the assumable map). Only ListingKey, Latitude and Longitude are asked for. */
export async function listingCoords(env, keys) {
  if (!feedConfigured(env) || !keys.length) return [];
  const access = await trestleAccessToken(env.TRESTLE_CLIENT_ID, env.TRESTLE_CLIENT_SECRET);
  if (!access) return [];
  const out = [];
  for (let i = 0; i < keys.length; i += 40) {
    const ors = keys.slice(i, i + 40).map(k => "ListingKey eq '" + String(k).replace(/'/g, "''") + "'").join(' or ');
    const q = TRESTLE_PROPERTY + '?$select=ListingKey,Latitude,Longitude&$filter=' + encodeURIComponent('(' + ors + ')') + '&$top=40';
    const res = await fetch(q, { headers: { authorization: 'Bearer ' + access, accept: 'application/json' } });
    if (!res.ok) break;
    out.push(...((await res.json()).value || []));
  }
  return out;
}

/* Fill in the MLS listing date for review rows that don't have one yet (rows found before Dec 25, 2026).
   Runs on the 15-minute tick, up to `limit` rows a run, until every row has been looked up once. */
export async function backfillListingDates(env, limit = 400) {
  if (!feedConfigured(env)) return { checked: 0, found: 0, left: 0 };
  const rows = (await env.DB.prepare('SELECT listing_key FROM assumable_review WHERE listing_date IS NULL LIMIT ?').bind(limit).all().catch(() => ({ results: [] }))).results;
  if (!rows.length) return { checked: 0, found: 0, left: 0 };
  const access = await trestleAccessToken(env.TRESTLE_CLIENT_ID, env.TRESTLE_CLIENT_SECRET);
  if (!access) return { checked: 0, found: 0, left: rows.length, error: 'Trestle sign-in failed.' };
  let found = 0, checked = 0;
  for (let i = 0; i < rows.length; i += 40) {
    const keys = rows.slice(i, i + 40).map(r => r.listing_key);
    const ors = keys.map(k => "ListingKey eq '" + String(k).replace(/'/g, "''") + "'").join(' or ');
    const res = await fetch(TRESTLE_PROPERTY + '?$select=ListingKey,ListingContractDate,OnMarketDate&$filter=' + encodeURIComponent('(' + ors + ')') + '&$top=40',
      { headers: { authorization: 'Bearer ' + access, accept: 'application/json' } });
    if (!res.ok) break;
    const by = new Map(((await res.json()).value || []).map(r => [r.ListingKey, String(r.ListingContractDate || r.OnMarketDate || '').slice(0, 10)]));
    await env.DB.batch(keys.map(k => { const d = by.get(k) || ''; if (d) found++; return env.DB.prepare('UPDATE assumable_review SET listing_date = ? WHERE listing_key = ?').bind(d, k); }));
    checked += keys.length;
  }
  const left = (await env.DB.prepare('SELECT COUNT(*) AS n FROM assumable_review WHERE listing_date IS NULL').first().catch(() => ({ n: 0 }))).n;
  return { checked, found, left };
}

const catalogCache = new Map();
const CATALOG_CACHE_KEY = 'site-cache/catalog.json.gz';
let catalogSnap = { pulledAt: '', data: null };

const gzipBytes = async text => new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
async function gunzipText(buf) {
  const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

async function loadCatalogSnapshot(env) {
  // Dec 25, 2026: the memory copy is re-checked every 5 minutes. Before, a server kept the list it loaded first
  // until Cloudflare restarted it, so some visitors saw an older count after a new pull (11,965 vs 11,967).
  if (catalogSnap.data && Date.now() - (catalogSnap.checkedAt || 0) < 5 * 60 * 1000) return catalogSnap.data;
  if (!env.BACKUPS) return catalogSnap.data || null;
  try {
    if (catalogSnap.data) {
      const head = await env.BACKUPS.head(CATALOG_CACHE_KEY).catch(() => null);
      if (!head || head.etag === catalogSnap.etag) { catalogSnap.checkedAt = Date.now(); return catalogSnap.data; }
    }
    const obj = await env.BACKUPS.get(CATALOG_CACHE_KEY);
    if (!obj) return null;
    const raw = await obj.arrayBuffer();
    const text = obj.httpMetadata && obj.httpMetadata.contentEncoding === 'gzip' ? await gunzipText(raw) : new TextDecoder().decode(raw);
    const data = JSON.parse(text);
    if (!data || !Array.isArray(data.properties) || !data.properties.length) return null;
    catalogSnap = { pulledAt: data.pulledAt || '', data, etag: obj.etag, checkedAt: Date.now() };
    return data;
  } catch {
    return catalogSnap.data || null;
  }
}

/** Newsletter: for each listing in the cache, its status, MLS # (the site's listing link), first photo and listing office.
 *  null when there is no cache (then nothing can be checked, and the newsletter does not filter). */
export async function catalogIndex(env) {
  const snap = await loadCatalogSnapshot(env).catch(() => null);
  if (!snap) return null;
  const photo = new Map();
  (snap.media || []).forEach(m => { if (m && m.MediaURL && !photo.has(m.ResourceRecordKey)) photo.set(m.ResourceRecordKey, m.MediaURL); });
  return new Map((snap.properties || []).map(p => [p.ListingKey, { status: p.StandardStatus || '', mls: p.ListingId || '', photo: photo.get(p.ListingKey) || '',
    office: p.ListOfficeName || '', beds: p.BedroomsTotal ?? null, baths: p.BathroomsTotalInteger ?? null, sqft: p.LivingArea || null, price: p.ListPrice || null }]));
}

/** Admin → Builder Quick Move-in Homes: new-construction homes for sale in the listing cache (NewConstructionYN, or the
 *  condition New Construction / Under Construction / To Be Built), each with its first photo. Read-only. */
export async function newConstructionListings(env) {
  const snap = await loadCatalogSnapshot(env);
  if (!snap) return { pulledAt: '', properties: [] };
  const photo = new Map();
  (snap.media || []).forEach(m => { if (m && m.MediaURL && !photo.has(m.ResourceRecordKey)) photo.set(m.ResourceRecordKey, m.MediaURL); });
  const properties = (snap.properties || []).filter(p => (p.NewConstructionYN || /new construction|under construction|to be built/i.test(p.PropertyCondition || ''))
    && /^(Active|Coming Soon)$/i.test(String(p.StandardStatus || ''))).map(p => ({ ...p, photo: photo.get(p.ListingKey) || '' }));
  return { pulledAt: snap.pulledAt || '', properties };
}

function saleStatus(status) {
  return status === 'Coming Soon' || status === 'Active' || status === 'Pending' || status === 'Active Under Contract';
}
/* Address search (?address=494 grass range): the words of the address, with street words shortened the way the
   MLS writes them (Street → St, Avenue → Ave). Every word must be in the listing's address. Dec 24, 2026. */
const STREET_WORDS = { street: 'st', avenue: 'ave', drive: 'dr', road: 'rd', lane: 'ln', court: 'ct', circle: 'cir', boulevard: 'blvd', place: 'pl', parkway: 'pkwy', terrace: 'ter', trail: 'trl', way: 'way', north: 'n', south: 's', east: 'e', west: 'w', highway: 'hwy', square: 'sq' };
export function addressTokens(params) {
  const raw = String((params && params.get && params.get('address')) || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').trim();
  if (raw.replace(/\s/g, '').length < 3) return [];
  return raw.split(/\s+/).filter(Boolean).slice(0, 6).map(w => STREET_WORDS[w] || w);
}
const addrWords = a => String(a || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean).map(w => STREET_WORDS[w] || w);
/* A word matches the start of an address word ("gra" matches "grass"); a number must match the house number exactly when it is the first word. */
function addressMatches(address, tokens) {
  const words = addrWords(address);
  return tokens.every((tk, i) => i === 0 && /^\d+$/.test(tk) ? words[0] === tk || words.some(w => w === tk) : words.some(w => w.startsWith(tk)));
}
function catalogMatch(p, params) {
  if (params.get('newbuild') === '1' && !p.NewConstructionYN) return false;
  const addr = addressTokens(params);
  if (addr.length) return addressMatches(p.UnparsedAddress, addr);
  const key = (params.get('key') || '').trim();
  const listingIds = (params.get('listingId') || '').split(/[\s,;]+/).map(x => x.trim()).filter(Boolean);
  const keys = (params.get('keys') || '').split(',').map(part => part.trim()).filter(Boolean);
  if (key || listingIds.length || keys.length) {
    return (key && p.ListingKey === key) || keys.includes(p.ListingKey) || listingIds.includes(String(p.ListingId || ''));
  }
  const city = params.get('city') || '';
  if (city && String(p.City || '').toLowerCase() !== city.trim().toLowerCase()) return false;
  const box = bboxOf(params);
  if (box && !(Number(p.Latitude) >= box.s && Number(p.Latitude) <= box.n && Number(p.Longitude) >= box.w && Number(p.Longitude) <= box.e)) return false;
  const status = params.get('status') || '';
  if (status === 'Active' && p.StandardStatus !== 'Active') return false;
  else if (status === 'Pending' && p.StandardStatus !== 'Pending' && p.StandardStatus !== 'Active Under Contract') return false;
  else if (!status && !saleStatus(p.StandardStatus)) return false;
  const minPrice = Number(params.get('minPrice')), maxPrice = Number(params.get('maxPrice'));
  const minBeds = Number(params.get('minBeds')), minBaths = Number(params.get('minBaths'));
  const days = Number(params.get('days'));
  if (minPrice > 0 && !(Number(p.ListPrice) >= minPrice)) return false;
  if (maxPrice > 0 && !(Number(p.ListPrice) <= maxPrice)) return false;
  if (minBeds > 0 && !(Number(p.BedroomsTotal) >= minBeds)) return false;
  if (minBaths > 0 && !(Number(p.BathroomsTotalInteger) >= minBaths)) return false;
  if (days > 0 && !(p.DaysOnMarket != null && Number(p.DaysOnMarket) <= days)) return false;
  const num = k => { const v = Number(params.get(k)); return Number.isFinite(v) && v > 0 ? v : 0; };
  if (num('minSqft') && !(Number(p.LivingArea) >= num('minSqft'))) return false;
  if (num('maxSqft') && !(Number(p.LivingArea) <= num('maxSqft'))) return false;
  if (num('minLot') && !(Number(p.LotSizeAcres) >= num('minLot'))) return false;
  if (num('maxLot') && !(Number(p.LotSizeAcres) <= num('maxLot'))) return false;
  if (num('minYear') && !(Number(p.YearBuilt) >= num('minYear'))) return false;
  if (num('maxYear') && !(Number(p.YearBuilt) <= num('maxYear'))) return false;
  if (num('garage') && !(Number(p.GarageSpaces) >= num('garage'))) return false;
  const stories = num('stories');
  if (stories === 1 && Number(p.Stories) !== 1) return false;
  if (stories >= 2 && !(Number(p.Stories) >= 2)) return false;
  const hoa = params.get('hoa');
  if (hoa === 'yes' && !(Number(p.AssociationFee) > 0)) return false;
  if (hoa === 'no' && Number(p.AssociationFee) > 0) return false;
  const type = params.get('type');
  if (isMultiQuery(params)) return !type || p.MultiKind === type;
  if (p.MultiKind) return false;   // multiple dwellings have their own page
  const sub = String(p.PropertySubType || '');
  if (type === 'Townhome' && sub !== 'Townhouse' && sub !== 'Townhome') return false;
  if (type === 'Condo' && sub !== 'Condominium' && sub !== 'Condo') return false;
  if (type === 'House' && (sub === 'Townhouse' || sub === 'Townhome' || sub === 'Condominium' || sub === 'Condo')) return false;
  return true;
}
function catalogSort(a, b, sort, status) {
  const n = (x, y) => (Number(x) || 0) - (Number(y) || 0);
  if (status === 'Sold' && (!sort || sort === 'sold' || sort === 'recommended')) return String(b.CloseDate || '').localeCompare(String(a.CloseDate || ''));
  switch (sort) {
    case 'price-asc': return n(a.ListPrice, b.ListPrice);
    case 'price-desc': return n(b.ListPrice, a.ListPrice);
    case 'newest': return n(a.DaysOnMarket, b.DaysOnMarket);
    case 'size': return n(b.LivingArea, a.LivingArea);
    case 'sold': return String(b.CloseDate || '').localeCompare(String(a.CloseDate || ''));
    default: return String(b.ModificationTimestamp || '').localeCompare(String(a.ModificationTimestamp || ''));
  }
}
const citiesBySnap = new WeakMap();
function snapCities(snap) {
  if (citiesBySnap.has(snap)) return citiesBySnap.get(snap);
  const n = {};
  for (const p of snap.properties || []) { if (!saleStatus(p.StandardStatus)) continue; const c = String(p.City || '').trim(); if (c) n[c] = (n[c] || 0) + 1; }
  const list = Object.entries(n).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([city, count]) => ({ city, count }));
  citiesBySnap.set(snap, list);
  return list;
}
function catalogFromSnapshot(snap, params) {
  const lookup = !!(params.get('key') || params.get('listingId') || params.get('keys') || addressTokens(params).length);
  const pins = params.get('pins') === '1';
  const top = pins ? Math.min(1000, Math.max(1, Number(params.get('top')) || 1000)) : lookup ? Math.min(20, Math.max(1, Number(params.get('top')) || 20)) : Math.min(60, Math.max(1, Number(params.get('top')) || 48));
  const skip = Math.max(0, Number(params.get('skip')) || 0);
  const status = params.get('status') || '';
  const mediaBy = {};
  (snap.media || []).forEach(m => { (mediaBy[m.ResourceRecordKey] = mediaBy[m.ResourceRecordKey] || []).push(m); });
  let rows = (snap.properties || []).filter(p => catalogMatch(p, params));
  if (params.get('open') === '1' && !lookup) {
    const soonest = new Set((snap.openHouses || []).map(o => o.ListingKey));
    rows = rows.filter(p => soonest.has(p.ListingKey));
    const order = new Map();
    (snap.openHouses || []).forEach((o, i) => { if (!order.has(o.ListingKey)) order.set(o.ListingKey, i); });
    rows.sort((a, b) => (order.get(a.ListingKey) ?? 1e9) - (order.get(b.ListingKey) ?? 1e9));
  } else {
    rows.sort((a, b) => catalogSort(a, b, params.get('sort'), status));
  }
  const total = lookup ? Math.min(rows.length, top) : rows.length;
  const page = rows.slice(skip, skip + top);
  const properties = pins ? page.map(p => ({
    ListingKey: p.ListingKey, ListingId: p.ListingId, StandardStatus: p.StandardStatus, ListPrice: p.ListPrice, ClosePrice: p.ClosePrice,
    UnparsedAddress: p.UnparsedAddress, City: p.City, PropertySubType: p.PropertySubType, BedroomsTotal: p.BedroomsTotal,
    BathroomsTotalInteger: p.BathroomsTotalInteger, LivingArea: p.LivingArea, Latitude: p.Latitude, Longitude: p.Longitude,
    ...(p.MultiKind ? { PropertyType: p.PropertyType, MultiKind: p.MultiKind, NumberOfUnitsTotal: p.NumberOfUnitsTotal } : {})
  })) : page;
  const media = pins ? [] : page.flatMap(p => mediaBy[p.ListingKey] || []);
  const keep = new Set(page.map(p => p.ListingKey));
  const openHouses = pins || status === 'Sold' ? [] : (snap.openHouses || []).filter(o => keep.has(o.ListingKey));
  // Every city in the feed with how many homes are for sale there, for the city menus (first page only).
  const cities = !skip && !lookup ? snapCities(snap) : undefined;
  return { live: true, cached: true, pulledAt: snap.pulledAt || null, properties, media, openHouses, total: lookup ? properties.length : total, skip, top, cities };
}

/** Refresh the public for-sale catalog. Called only from a feed pull, never from a page view. */
/* The cache is held in memory while it is built and by every page that reads it, and a worker has 128 MB. About 12,000
   homes with photos need more than that, which stopped the worker part way (Dec 25, 2026). Above this size (in
   characters, about 3,500 homes) it is not built, and the pages read the live feed as they do without a cache. */
const CATALOG_CACHE_MAX = 12e6;
async function skipCatalogCache(env, homes) {
  // Never leave an older copy behind: the pages would keep showing it.
  if (env.BACKUPS.delete) await env.BACKUPS.delete(CATALOG_CACHE_KEY).catch(() => {});
  catalogSnap = { pulledAt: '', data: null };
  return { ok: false, skipped: true, homes: homes || null, note: 'Too many homes for the listing cache. The site reads the live feed instead.' };
}
export async function refreshCatalogCache(env) {
  if (!feedConfigured(env)) return { ok: false, error: 'The public Trestle feed is not connected.' };
  if (!env.BACKUPS) return { ok: false, error: 'Listing cache storage is not connected.' };
  const access = await trestleAccessToken(env.TRESTLE_CLIENT_ID, env.TRESTLE_CLIENT_SECRET);
  if (!access) return { ok: false, error: 'Could not sign in to the Trestle feed.' };
  const filter = [FOR_SALE, "PropertyType eq 'Residential'"].join(' and ');
  const expand = 'Media($select=MediaURL,Order,ImageOf;$orderby=Order asc;$top=8)';
  let url = TRESTLE_PROPERTY + '?$select=' + encodeURIComponent(PUBLIC_FIELDS) + '&$filter=' + encodeURIComponent(filter) + '&$orderby=' + encodeURIComponent('ListingKey asc') + '&$count=true&$top=100&$expand=' + encodeURIComponent(expand);
  const properties = [], media = [];
  let size = 0, count = 0;
  for (let page = 0; url && page < 250; page++) {
    let res = await fetch(url, { headers: { authorization: 'Bearer ' + access, accept: 'application/json' } });
    if (!res.ok && page === 0) {
      url = TRESTLE_PROPERTY + '?$select=' + encodeURIComponent(PUBLIC_FIELDS) + '&$filter=' + encodeURIComponent(filter) + '&$orderby=' + encodeURIComponent('ListingKey asc') + '&$count=true&$top=100';
      res = await fetch(url, { headers: { authorization: 'Bearer ' + access, accept: 'application/json' } });
    }
    if (!res.ok) throw new Error('Trestle answered ' + res.status + ' while saving the listing cache.');
    const data = await res.json();
    (data.value || []).forEach(row => {
      const packed = publicProperty(row);
      properties.push(packed.property);
      media.push(...packed.media);
      size += JSON.stringify(packed).length;
    });
    if (page === 0) count = Number(data['@odata.count']) || 0;
    // Too big already, or it will be by the last page (from the average so far and the feed's own count).
    if (size > CATALOG_CACHE_MAX || (count && properties.length && size / properties.length * count > CATALOG_CACHE_MAX)) return skipCatalogCache(env, count);
    url = data['@odata.nextLink'] || null;
  }
  if (!properties.length) throw new Error('The listing cache pull returned no homes.');
  let openHouses = [];
  try { openHouses = await fetchOpenHouses(access, null); } catch { openHouses = []; }
  const pulledAt = new Date().toISOString();
  const payload = { pulledAt, properties, media, openHouses };
  await env.BACKUPS.put(CATALOG_CACHE_KEY, await gzipBytes(JSON.stringify(payload)), {
    httpMetadata: { contentType: 'application/json', contentEncoding: 'gzip' },
    customMetadata: { pulledAt, homes: String(properties.length) }
  });
  catalogSnap = { pulledAt, data: payload };
  catalogCache.clear();
  openCache.clear();
  return { ok: true, homes: properties.length, pulledAt };
}

/* Every multiple dwelling for sale (a few hundred), kept in memory for 10 minutes and filtered here, so paging, the map,
   building types and city counts all come from one pull. Sold ones are read a page at a time like sold homes. */
const MULTI_KEEP = 10 * 60 * 1000;
let multiSnap = null, multiPull = null;
export function clearMultiCache() { multiSnap = null; multiPull = null; }
async function pullMulti(env) {
  if (!feedConfigured(env)) return null;
  const access = await trestleAccessToken(env.TRESTLE_CLIENT_ID, env.TRESTLE_CLIENT_SECRET);
  if (!access) return null;
  const media = 'Media($select=MediaURL,Order,ImageOf;$orderby=Order asc;$top=8)';
  const start = (fields, expand) => TRESTLE_PROPERTY + '?$select=' + encodeURIComponent(fields) + '&$filter=' + encodeURIComponent(FOR_SALE + ' and ' + MULTI_CLASS)
    + '&$orderby=' + encodeURIComponent('ListingKey asc') + '&$top=100' + (expand ? '&$expand=' + encodeURIComponent(expand) : '');
  const get = link => fetch(link, { headers: { authorization: 'Bearer ' + access, accept: 'application/json' } });
  // If the feed does not offer one of the extra fields, ask again without them; photos are the last thing to give up.
  let res = null;
  for (const [fields, expand] of [[MULTI_FIELDS + ',StateOrProvince,PostalCode,CountyOrParish', media], [MULTI_FIELDS, media], [PUBLIC_FIELDS, media], [PUBLIC_FIELDS, '']]) {
    res = await get(start(fields, expand));
    if (res.status !== 400) break;
  }
  const rows = [];
  for (let page = 0; page < 30; page++) {
    if (!res.ok) throw new Error('Trestle answered ' + res.status + ' for multiple dwellings.');
    const data = await res.json();
    rows.push(...(data.value || []));
    if (!data['@odata.nextLink']) break;
    res = await get(data['@odata.nextLink']);
  }
  const packed = rows.map(publicProperty);
  return { pulledAt: new Date().toISOString(), at: Date.now(), properties: packed.map(x => x.property), media: packed.flatMap(x => x.media), openHouses: [] };
}
async function multiCatalog(env, params) {
  if (!multiSnap || Date.now() - multiSnap.at > MULTI_KEEP) {
    multiPull = multiPull || pullMulti(env).finally(() => { multiPull = null; });
    // A failed refresh keeps showing the last good list.
    try { multiSnap = (await multiPull) || multiSnap; } catch { /* keep multiSnap */ }
  }
  if (!multiSnap) return { live: false, properties: [], media: [] };
  // With no status picked, leave out Pending: the same as the MLS default (Active, Coming Soon, Under Contract - Show, Contingent).
  const snap = params.get('status') ? multiSnap : { ...multiSnap, properties: multiSnap.properties.filter(p => p.StandardStatus !== 'Pending') };
  const page = catalogFromSnapshot(snap, params);
  const kinds = {};
  snap.properties.forEach(p => { kinds[p.MultiKind] = (kinds[p.MultiKind] || 0) + 1; });
  return { ...page, cities: snapCities(snap), kinds: Object.entries(kinds).sort((a, b) => b[1] - a[1]).map(([kind, count]) => ({ kind, count })) };
}

export async function publicCatalog(env, url) {
  const params = url && url.searchParams ? url.searchParams : new URLSearchParams();
  const status = params.get('status') || '';
  if (isMultiQuery(params) && status !== 'Sold' && status !== 'any') return multiCatalog(env, params);
  const soldish = status === 'Sold' || status === 'any';
  if (params.get('mine') === '1') {
    // The agent's own listings come from the live feed (the saved home list has no listing agent).
    const flags = await readFlags(env);
    params.set('agentName', String(flags.my_listing_agent || 'Janardhan Vangala').trim());
    params.set('agentId', String(flags.my_listing_agent_id || '').trim());
  }
  if (!soldish && !isMultiQuery(params) && params.get('mine') !== '1') {
    const snap = await loadCatalogSnapshot(env);
    if (snap) {
      const cached = catalogFromSnapshot(snap, params);
      const lookup = !!(params.get('key') || params.get('listingId') || params.get('keys') || addressTokens(params).length);
      if (!lookup || cached.properties.length) return cached;
    }
  }
  const key = 'catalog:' + String(url && url.search || '');
  const hit = catalogCache.get(key);
  if (hit && hit.until > Date.now()) return hit.value;
  const value = await publicCatalogLive(env, url);
  if (value && value.live) {
    catalogCache.set(key, { until: Date.now() + 45000, value });
    if (catalogCache.size > 80) catalogCache.delete(catalogCache.keys().next().value);
  }
  return value;
}

async function publicCatalogLive(env, url) {
  if (!feedConfigured(env)) return { live: false, properties: [], media: [] };
  const access = await trestleAccessToken(env.TRESTLE_CLIENT_ID, env.TRESTLE_CLIENT_SECRET);
  if (!access) return { live: false, properties: [], media: [] };
  const expands = ['Media($select=MediaURL,Order,ImageOf;$orderby=Order asc;$top=8)', ''];
  const PIN_FIELDS = 'ListingKey,ListingId,StandardStatus,ListPrice,ClosePrice,UnparsedAddress,City,PropertySubType,BedroomsTotal,BathroomsTotalInteger,LivingArea,Latitude,Longitude';
  async function pull(filter, order, top, skip = 0, withCount = false, options = {}) {
    let status = 0;
    const plans = (options.noMedia ? [''] : expands).map(expand => [options.fields || PUBLIC_FIELDS, expand]);
    if (!options.fields) plans.unshift([DETAIL_FIELDS, options.noMedia ? '' : expands[0]]);
    if (options.extra) plans.unshift([MULTI_FIELDS, expands[0]]);
    for (const [fields, expand] of plans) {
      let query = TRESTLE_PROPERTY + '?$select=' + encodeURIComponent(fields) + '&$filter=' + encodeURIComponent(filter) + '&$orderby=' + encodeURIComponent(order) + '&$top=' + top;
      if (skip) query += '&$skip=' + skip;
      if (withCount) query += '&$count=true';
      if (expand) query += '&$expand=' + encodeURIComponent(expand);
      const res = await fetch(query, { headers: { authorization: 'Bearer ' + access, accept: 'application/json' } });
      if (res.ok) {
        const data = await res.json();
        return { value: data.value || [], count: Number(data['@odata.count']) || 0 };
      }
      status = res.status;
      if (status !== 400) break;
    }
    throw new Error('Trestle answered ' + status + ' for the public catalog.');
  }
  const pack = rows => ({ live: true, properties: rows.map(row => row.property), media: rows.flatMap(row => row.media) });
  try {
    const params = url && url.searchParams ? url.searchParams : new URLSearchParams();
    const lookup = !!(params.get('key') || params.get('listingId') || params.get('keys') || addressTokens(params).length);
    const pins = params.get('pins') === '1';
    const top = pins ? Math.min(1000, Math.max(1, Number(params.get('top')) || 1000)) : lookup ? Math.min(20, Math.max(1, Number(params.get('top')) || 20)) : Math.min(60, Math.max(1, Number(params.get('top')) || 48));
    const skip = Math.max(0, Number(params.get('skip')) || 0);
    const status = params.get('status') || '';
    const pinOpts = pins ? { noMedia: true, fields: PIN_FIELDS } : {};
    if (params.get('open') === '1' && !lookup) {
      // Homes for sale with an upcoming open house, soonest first, paged like the rest of the catalog.
      const houses = await cached('all', 600000, () => fetchOpenHouses(access, null));
      const soonest = new Map();
      houses.forEach(o => { if (!soonest.has(o.ListingKey)) soonest.set(o.ListingKey, o); });
      const filter = catalogFilter(params);
      const matches = await cached('match:' + filter, 600000, async () => {
        const keys = [...soonest.keys()], found = new Set();
        for (let i = 0; i < keys.length; i += 40) {
          const ors = keys.slice(i, i + 40).map(k => "ListingKey eq '" + String(k).replace(/'/g, "''") + "'").join(' or ');
          const got = await pull(filter + ' and (' + ors + ')', 'ListingKey asc', 40, 0, false, { noMedia: true, fields: 'ListingKey' });
          got.value.forEach(r => found.add(r.ListingKey));
        }
        return keys.filter(k => found.has(k));
      });
      const slice = matches.slice(skip, skip + top);
      let rows = [];
      const step = pins ? 40 : 20;
      for (let i = 0; i < slice.length; i += step) {
        const ors = slice.slice(i, i + step).map(k => "ListingKey eq '" + String(k).replace(/'/g, "''") + "'").join(' or ');
        const got = await pull('(' + ors + ')', 'ListingKey asc', step, 0, false, pinOpts);
        rows.push(...got.value.map(publicProperty));
      }
      const order = new Map(slice.map((k, i) => [k, i]));
      rows.sort((a, b) => order.get(a.property.ListingKey) - order.get(b.property.ListingKey));
      const keep = new Set(slice);
      return { ...pack(rows), openHouses: houses.filter(o => keep.has(o.ListingKey)), total: matches.length, skip, top };
    }
    if ((lookup || isMultiQuery(params)) && !pins) pinOpts.extra = true;
    let page;
    try {
      page = await pull(catalogFilter(params), catalogOrder(params.get('sort'), status), top, skip, !lookup, pinOpts);
    } catch (err) {
      // If the feed refuses the multiple dwelling class, a lookup still finds homes.
      if (lookup && !isMultiQuery(params)) page = await pull(catalogFilter(params, HOME_CLASS), catalogOrder(params.get('sort'), status), top, skip, false, pins ? pinOpts : {});
      else if (status !== 'Sold') throw err;
      else
      page = await pull(catalogFilter(params), 'ModificationTimestamp desc', top, skip, !lookup, pinOpts);
    }
    if (!page.count && status === 'Sold') page = await pull(catalogFilter(params), 'ModificationTimestamp desc', top, skip, true, pinOpts);
    const rows = page.value.map(publicProperty);
    // Open houses for the homes on this page. A failure here never hides the listings.
    let openHouses = [];
    if (!pins && status !== 'Sold' && rows.length) {
      try {
        const keys = rows.map(r => r.property.ListingKey);
        openHouses = await cached('oh:' + keys.slice().sort().join(','), 120000, () => fetchOpenHouses(access, keys));
      } catch { openHouses = []; }
    }
    // City menus: the full list, when there is no saved home list to take it from (first page of a home search only).
    const cities = !skip && !lookup && !isMultiQuery(params) && status !== 'Sold' ? await liveCities(env, access).catch(() => undefined) : undefined;
    return { ...pack(rows), openHouses, total: lookup ? rows.length : page.count, skip, top, cities };
  } catch {
    return { live: false, properties: [], media: [] };
  }
}

/* Every city with homes for sale and how many, for the city menus, read from the feed (City only) when the saved home
   list is too big to keep (13,000+ homes since Dec 25, 2026). Kept 6 hours in storage and 30 minutes in memory. */
const CITIES_KEY = 'reports/cities-v2.json';
let citiesMem = null;
async function liveCities(env, access) {
  if (citiesMem && Date.now() - citiesMem.at < 30 * 60000) return citiesMem.list;
  if (env.BACKUPS) {
    const obj = await env.BACKUPS.get(CITIES_KEY).catch(() => null);
    const saved = obj ? await obj.json().catch(() => null) : null;
    if (saved && Array.isArray(saved.list) && Date.now() - Date.parse(saved.builtAt) < 1 * 3600000) { citiesMem = { at: Date.now(), list: saved.list }; return saved.list; }
  }
  // Dec 28, 2026 (QA issue CHR-09): each city's state too (the MLS covers some Utah and Arizona towns), so labels aren't all "NV".
  const n = {}, st = {};
  const first = sel => TRESTLE_PROPERTY + '?$select=' + sel + '&$filter=' + encodeURIComponent(FOR_SALE + ' and ' + HOME_CLASS) + '&$orderby=' + encodeURIComponent('ListingKey asc') + '&$top=1000';
  let url = first('ListingKey,City,StateOrProvince');
  for (let page = 0; url && page < 25; page++) {
    let res = await fetch(url, { headers: { authorization: 'Bearer ' + access, accept: 'application/json' } });
    if (res.status === 400 && page === 0) { url = first('ListingKey,City'); res = await fetch(url, { headers: { authorization: 'Bearer ' + access, accept: 'application/json' } }); }
    if (!res.ok) throw new Error('Trestle answered ' + res.status + ' for the city list.');
    const data = await res.json();
    for (const r of data.value || []) { const c = String(r.City || '').trim(); if (c) { n[c] = (n[c] || 0) + 1; if (r.StateOrProvince) st[c] = String(r.StateOrProvince).trim(); } }
    url = data['@odata.nextLink'] || null;
  }
  const list = Object.entries(n).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([city, count]) => ({ city, count, state: st[city] || 'NV' }));
  if (!list.length) return undefined;
  citiesMem = { at: Date.now(), list };
  if (env.BACKUPS) await env.BACKUPS.put(CITIES_KEY, JSON.stringify({ builtAt: new Date().toISOString(), list })).catch(() => {});
  return list;
}

/** Admin → Price changes: every active Las Vegas Valley listing whose price has changed, with the price-history
 *  fields the public catalog does not carry (Original and Previous List Price, Price Change Date, listing agent).
 *  Shown to admins only. Nothing is stored. */
export async function priceChanges(env) {
  if (!feedConfigured(env)) return { ok: true, live: false, rows: [] };
  const access = await trestleAccessToken(env.TRESTLE_CLIENT_ID, env.TRESTLE_CLIENT_SECRET);
  if (!access) return { ok: false, error: 'Could not sign in to the Trestle feed.' };
  const FIELDS = 'ListingKey,ListingId,StandardStatus,ListPrice,OriginalListPrice,PreviousListPrice,PriceChangeTimestamp,UnparsedAddress,City,DaysOnMarket,ListAgentFullName';
  const ACTIVE_NOW = "(StandardStatus eq 'Active' or StandardStatus eq 'ComingSoon' or StandardStatus eq 'ActiveUnderContract')";
  const base = [ACTIVE_NOW, "PropertyType eq 'Residential'"].join(' and ');
  const get = async (filter, order, top, skip, fields = FIELDS) => {
    const q = TRESTLE_PROPERTY + '?$select=' + encodeURIComponent(fields) + '&$filter=' + encodeURIComponent(filter) + '&$orderby=' + encodeURIComponent(order) + '&$top=' + top + '&$skip=' + skip + '&$count=true';
    const res = await fetch(q, { headers: { authorization: 'Bearer ' + access, accept: 'application/json' } });
    if (!res.ok) { const e = new Error('Trestle answered ' + res.status); e.status = res.status; throw e; }
    const d = await res.json();
    return { value: d.value || [], count: Number(d['@odata.count']) || 0 };
  };
  // Prefer only listings with a price change on record; if Trestle will not filter on that, take all active ones.
  const plans = [[base + ' and PriceChangeTimestamp ne null', 'PriceChangeTimestamp desc'], [base, 'ModificationTimestamp desc']];
  const PAGE = 1000, MAX = 10000;   // all of the MLS since Dec 25, 2026 (was 6000 for 4 cities)
  for (const [filter, order] of plans) {
    try {
      const rows = []; let total = 0;
      for (let skip = 0; skip < MAX; skip += PAGE) {
        const page = await get(filter, order, PAGE, skip);
        total = page.count; rows.push(...page.value);
        if (page.value.length < PAGE || rows.length >= total) break;
      }
      const status = st => ({ ComingSoon: 'Coming Soon', ActiveUnderContract: 'Active Under Contract' }[st] || st);
      const out = rows.map(r => ({ ListingKey: r.ListingKey, ListingId: r.ListingId, StandardStatus: status(r.StandardStatus), ListPrice: r.ListPrice, OriginalListPrice: r.OriginalListPrice,
        PreviousListPrice: r.PreviousListPrice, PriceChangeTimestamp: r.PriceChangeTimestamp, UnparsedAddress: r.UnparsedAddress, City: r.City, DaysOnMarket: r.DaysOnMarket, ListAgentFullName: r.ListAgentFullName }));
      // Relisted: the same address was Withdrawn, Canceled or Expired shortly before it came back. Never stops the report.
      const relist = await relistedListings(env, get, base, FIELDS, out, status).catch(err => ({ error: 'Relisted listings could not be read (' + (err.message || err) + ').' }));
      return { ok: true, live: true, total, capped: total > rows.length, onlyChanged: filter !== base, rows: out,
        relistDays: relist.days || null, relistCount: relist.count || 0, relistError: relist.error || '' };
    } catch (err) {
      if (err.status !== 400) return { ok: false, error: 'Could not read price changes from Trestle (' + (err.message || err) + ').' };
    }
  }
  return { ok: false, error: 'Trestle did not accept the price change request.' };
}

/* Normalized address + city, so a relist of the same home matches its earlier listing. */
export function addressKey(address, city) {
  const a = String(address || '').toLowerCase().replace(/[.,#]/g, ' ').replace(/\b(unit|apt|ste|suite)\b/g, ' ').replace(/\b(street)\b/g, 'st').replace(/\b(avenue)\b/g, 'ave').replace(/\b(drive)\b/g, 'dr')
    .replace(/\b(road)\b/g, 'rd').replace(/\b(court)\b/g, 'ct').replace(/\b(lane)\b/g, 'ln').replace(/\b(boulevard)\b/g, 'blvd').replace(/\b(parkway)\b/g, 'pkwy').replace(/\b(circle)\b/g, 'cir').replace(/\s+/g, ' ').trim();
  return a ? a + '|' + String(city || '').toLowerCase().trim() : '';
}
/* Match active listings with an earlier Withdrawn / Canceled / Expired listing of the same address. Adds Relist to the rows in
   place (and active listings that came back recently with no price change of their own). Returns { days, count }. */
export async function relistedListings(env, get, base, FIELDS, out, status, today = new Date()) {
  const flags = await readFlags(env);
  const days = Math.max(7, Math.min(730, Number(flags.relist_days) || 180));
  const since = new Date(today.getTime() - days * 864e5).toISOString();
  const OFF = "(StandardStatus eq 'Withdrawn' or StandardStatus eq 'Canceled' or StandardStatus eq 'Expired')";
  const offFields = 'ListingKey,ListingId,StandardStatus,ListPrice,OriginalListPrice,UnparsedAddress,City,StatusChangeTimestamp,OffMarketDate';
  const pull = async (filter, order, fields) => { const all = []; for (let skip = 0; skip < 6000; skip += 1000) { const p = await get(filter, order, 1000, skip, fields); all.push(...p.value); if (p.value.length < 1000) break; } return all; };
  const off = await pull([OFF, "PropertyType eq 'Residential'", 'StatusChangeTimestamp ge ' + since].join(' and '), 'StatusChangeTimestamp desc', offFields);
  if (!off.length) return { days, count: 0 };
  const prior = new Map();
  for (const o of off) {
    const k = addressKey(o.UnparsedAddress, o.City); if (!k) continue;
    const when = String(o.OffMarketDate || o.StatusChangeTimestamp || '').slice(0, 10);
    (prior.get(k) || prior.set(k, []).get(k)).push({ ListingKey: o.ListingKey, ListingId: o.ListingId, StandardStatus: o.StandardStatus, ListPrice: o.ListPrice, OriginalListPrice: o.OriginalListPrice, OffDate: when });
  }
  // Active listings that came back on the market recently (they may have no price change of their own).
  const have = new Set(out.map(r => r.ListingKey));
  const recent = await pull(base + ' and OnMarketDate ge ' + since.slice(0, 10), 'OnMarketDate desc', FIELDS + ',OnMarketDate').catch(() => []);
  for (const r of recent) if (!have.has(r.ListingKey) && prior.has(addressKey(r.UnparsedAddress, r.City))) {
    have.add(r.ListingKey);
    out.push({ ListingKey: r.ListingKey, ListingId: r.ListingId, StandardStatus: status(r.StandardStatus), ListPrice: r.ListPrice, OriginalListPrice: r.OriginalListPrice, PreviousListPrice: r.PreviousListPrice,
      PriceChangeTimestamp: r.PriceChangeTimestamp, UnparsedAddress: r.UnparsedAddress, City: r.City, DaysOnMarket: r.DaysOnMarket, ListAgentFullName: r.ListAgentFullName, OnMarketDate: r.OnMarketDate });
  }
  let count = 0;
  for (const r of out) {
    const list = prior.get(addressKey(r.UnparsedAddress, r.City)); if (!list) continue;
    // Back on the market: OnMarketDate, or today less Days on Market. The earlier listing must have gone off market by then (3 days' grace).
    const back = String(r.OnMarketDate || (r.DaysOnMarket != null ? new Date(today.getTime() - Number(r.DaysOnMarket) * 864e5).toISOString() : '')).slice(0, 10);
    const cands = list.filter(p => p.ListingKey !== r.ListingKey && p.OffDate && (!back || p.OffDate <= new Date(Date.parse(back + 'T12:00:00Z') + 3 * 864e5).toISOString().slice(0, 10)))
      .sort((a, b) => b.OffDate.localeCompare(a.OffDate));
    if (cands.length) { r.Relist = cands[0]; if (back) r.BackOnMarket = back; count++; }
  }
  return { days, count };
}

/** Pulls the live feed and scans it. Runs once a day on the schedule, or when an admin clicks Pull live feed now. */
export async function runScheduled(env, source = 'Daily feed pull') {
  if (!scanConfigured(env)) return { skipped: 'The live Trestle feed is not connected yet. Add the TRESTLE_CLIENT_ID and TRESTLE_CLIENT_SECRET secrets, or TRESTLE_VOW_CLIENT_ID and TRESTLE_VOW_CLIENT_SECRET for agent remarks.' };
  // One pull at a time. A pull that started more than 15 minutes ago is treated as finished.
  const running = await env.DB.prepare("SELECT value FROM settings WHERE key = '_trestle_running'").first();
  if (running && running.value && Date.now() - Date.parse(running.value) < 15 * 60 * 1000) return { skipped: 'A feed pull is already running. Try again in a few minutes.' };
  const startedAt = new Date().toISOString();
  await setInternal(env, '_trestle_running', startedAt);
  try {
    const creds = scanCreds(env);
    const access = await trestleAccessToken(creds.clientId, creds.clientSecret);
    if (!access) throw new Error('Trestle sign-in failed.');
    const last = await env.DB.prepare("SELECT value FROM settings WHERE key = '_trestle_last_scan'").first();
    const started = new Date().toISOString();
    const filter = last ? 'ModificationTimestamp gt ' + last.value : "StandardStatus eq 'Active' or StandardStatus eq 'ComingSoon' or StandardStatus eq 'ActiveUnderContract' or StandardStatus eq 'Pending'";
    // OData wants spaces as %20, not "+".
    let url = TRESTLE_PROPERTY + '?$select=' + encodeURIComponent(TRESTLE_FIELDS) + '&$filter=' + encodeURIComponent(filter) + '&$top=1000';
    const all = [];
    // Follow every next page. The counter only stops a feed that never ends.
    for (let page = 0; url && page < 80; page++) {
      const res = await fetch(url, { headers: { authorization: 'Bearer ' + access, accept: 'application/json' } });
      if (!res.ok) throw new Error('Trestle answered ' + res.status + ' for the Property feed.');
      const data = await res.json();
      all.push(...(data.value || []));
      url = data['@odata.nextLink'] || null;
    }
    // Listings still marked active here that the scan has not returned for 2 days are looked up by key, so their
    // status and remarks (and so the Agent / Public / Both field) are brought up to date. Up to 200 per pull.
    const seen = new Set(all.map(l => l && l.ListingKey));
    const cutoff = new Date(Date.now() - 2 * 86400000).toISOString();
    const stale = (await env.DB.prepare("SELECT listing_key FROM assumable_review WHERE mls_status IN ('Active','ComingSoon','ActiveUnderContract','Pending') AND last_checked_at < ? ORDER BY last_checked_at LIMIT 200").bind(cutoff).all()).results.map(r => r.listing_key).filter(k => k && !seen.has(k));
    let rechecked = 0;
    const extra = [];
    for (let i = 0; i < stale.length; i += 40) {
      const ors = stale.slice(i, i + 40).map(k => "ListingKey eq '" + String(k).replace(/'/g, "''") + "'").join(' or ');
      const res = await fetch(TRESTLE_PROPERTY + '?$select=' + encodeURIComponent(TRESTLE_FIELDS) + '&$filter=' + encodeURIComponent('(' + ors + ')') + '&$top=40', { headers: { authorization: 'Bearer ' + access, accept: 'application/json' } });
      if (!res.ok) break;
      const found = (await res.json()).value || [];
      rechecked += found.length; extra.push(...found);
    }
    const summary = await scanListings(env, extra.length ? all.concat(extra) : all, source);
    summary.rechecked = { stale: stale.length, found: rechecked };
    summary.extra = await runFeedScanners(env, all, source);
    // The pull itself is done: save that before the listing cache, so a problem there can't lose it.
    await setInternal(env, '_trestle_last_scan', started);
    await setInternal(env, '_trestle_last_run', JSON.stringify({ at: startedAt, source, ok: true, summary }));
    await setInternal(env, '_trestle_running', '');
    try { summary.catalog = await refreshCatalogCache(env); }
    catch (err) { summary.catalog = { ok: false, error: err.message || String(err) }; await recordErrors(env, null, [{ automation: 'Listing cache', listing: null, message: err.message || String(err) }]); }
    await setInternal(env, '_trestle_last_run', JSON.stringify({ at: startedAt, source, ok: true, summary }));
    return summary;
  } catch (err) {
    await setInternal(env, '_trestle_last_run', JSON.stringify({ at: startedAt, source, ok: false, error: err.message || String(err) })).catch(() => {});
    await recordErrors(env, null, [{ automation: 'Trestle feed pull', listing: null, message: err.message || String(err) }]);
    return { error: err.message || String(err) };
  } finally {
    await setInternal(env, '_trestle_running', '').catch(() => {});
  }
}

/* ---------- State sent to the browser ---------- */
export async function automationState(env, isAdmin) {
  const flags = await readFlags(env);
  const review = await env.DB.prepare('SELECT * FROM assumable_review ORDER BY first_detected_at DESC').all();
  // The public site only learns which listings are posted and verified. No remarks, no agent details.
  const publicRows = review.results.map(r => ({ listing_key: r.listing_key, review_status: r.review_status, verified: !!r.verified }));
  const cmpNum = k => { const n = Number(flags[k]); return Number.isFinite(n) ? n : Number(FLAG_BY_KEY[k].def); };
  const out = { assumable_review: publicRows, site_flags: { verified_definition: flags.verified_definition,
    // Assumption vs new loan comparison (public: it is shown to every visitor).
    compare: { rate: cmpNum('compare_rate'), term: cmpNum('compare_term'), downPct: cmpNum('compare_down_pct'), taxes: cmpNum('compare_taxes'),
      insurance: cmpNum('compare_insurance'), miPct: cmpNum('compare_mi_pct'), disclaimer: flags.compare_disclaimer || '' },
    social: { facebook: flags.social_facebook, instagram: flags.social_instagram, linkedin: flags.social_linkedin, youtube: flags.social_youtube },
    // Which sign-in buttons to show (switched on in Configuration and the keys are present).
    signin: { google: flags.signin_google === 'Yes' && !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
      facebook: flags.signin_facebook === 'Yes' && !!(env.FACEBOOK_APP_ID && env.FACEBOOK_APP_SECRET) },
    // Turnstile bot check (Dec 30, 2026): the public site key, only when switched on and the secret is set.
    turnstile: flags.sec_turnstile === 'Yes' && flags.sec_turnstile_sitekey && env.TURNSTILE_SECRET ? flags.sec_turnstile_sitekey : '' } };
  if (!isAdmin) return out;
  const [meta, errs, auditRows, dnc] = await Promise.all([
    env.DB.prepare('SELECT key, updated_by, updated_at FROM settings').all(),
    env.DB.prepare('SELECT * FROM automation_errors WHERE dismissed = 0 ORDER BY id DESC LIMIT 100').all(),
    env.DB.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT 300').all(),
    env.DB.prepare('SELECT email FROM do_not_contact').all()
  ]);
  const metaBy = Object.fromEntries(meta.results.map(r => [r.key, r]));
  /* Dec 25, 2026: Rejected and Off market rows (about 80% of the list) are not sent with every page load; the admin page
     loads them (review.archive) when the Rejected or Off market filter is picked or a search is typed. Counts are sent for all. */
  const reviewAll = review.results.map(r => ({ ...r, verified: !!r.verified, keyword_removed: !!r.keyword_removed }));
  out.assumable_review = reviewAll.filter(r => !REVIEW_ARCHIVE.has(r.review_status));
  out.assumable_review_counts = reviewAll.reduce((m, r) => (m[r.review_status || ''] = (m[r.review_status || ''] || 0) + 1, m), {});
  out.flags = FLAGS.map(f => ({
    key: f.key, group: f.group, name: f.name, type: f.type, def: f.def, info: f.info, confirm: f.confirm || null, confirmText: f.confirmText || null, optional: !!f.optional, min: f.min ?? null, max: f.max ?? null, step: f.step ?? null, unit: f.unit || '',
    value: flags[f.key], updatedBy: metaBy[f.key] ? metaBy[f.key].updated_by : null, updatedAt: metaBy[f.key] ? metaBy[f.key].updated_at : null
  }));
  out.gmail = await gmailStatus(env, flags);
  const lastRun = await env.DB.prepare("SELECT value FROM settings WHERE key = '_trestle_last_run'").first();
  let last = null;
  try { last = lastRun && lastRun.value ? JSON.parse(lastRun.value) : null; } catch { last = null; }
  const snap = await loadCatalogSnapshot(env);
  out.feed = { configured: feedConfigured(env) || scanConfigured(env), privateRemarks: scanCreds(env).source === 'vow', schedule: FEED_SCHEDULE, lastRun: last, cachedHomes: snap ? snap.properties.length : 0, cachedAt: snap ? snap.pulledAt : null };
  out.automation_errors = errs.results.map(r => ({ id: r.id, automation: r.automation, listingKey: r.listing_key, message: r.message, at: r.created_at, notified: r.notified, notifyError: r.notify_error }));
  out.audit_log = auditRows.results.map(r => ({ id: r.id, actor: r.actor, action: r.action, target: r.target, oldValue: r.old_value, newValue: r.new_value, at: r.created_at }));
  out.do_not_contact = dnc.results.map(r => r.email);
  return out;
}

export { POSTED };
/* Review rows kept out of the regular admin data (loaded on demand). */
export const REVIEW_ARCHIVE = new Set(['Rejected', 'Off market']);
export async function reviewArchive(env) {
  const rows = (await env.DB.prepare("SELECT * FROM assumable_review WHERE review_status IN ('Rejected', 'Off market') ORDER BY first_detected_at DESC").all()).results || [];
  return rows.map(r => ({ ...r, verified: !!r.verified, keyword_removed: !!r.keyword_removed }));
}

/* Homes by feature (/homes/…, site-pages.js): the live home search plus one extra condition. clauses: ways to ask the feed for
   the same thing, best first; if it refuses a field (400) the next one is tried, and the one that worked is remembered. */
const featureCache = new Map(), featurePlan = new Map();
export function clearFeatureCache() { featureCache.clear(); featurePlan.clear(); }
export async function featureCatalog(env, id, clauses, params) {
  if (!feedConfigured(env)) return { live: false, properties: [] };
  const key = id + '?' + params.toString(), hit = featureCache.get(key);
  if (hit && hit.until > Date.now()) return hit.value;
  const access = await trestleAccessToken(env.TRESTLE_CLIENT_ID, env.TRESTLE_CLIENT_SECRET);
  if (!access) return { live: false, properties: [] };
  const top = 24, skip = Math.min(5000, Math.max(0, Math.floor(Number(params.get('skip')) || 0)));
  const expand = 'Media($select=MediaURL,Order,ImageOf;$orderby=Order asc;$top=8)';
  for (let i = featurePlan.get(id) || 0; i < clauses.length; i++) {
    const filter = catalogFilter(params) + (clauses[i].filter ? ' and ' + clauses[i].filter : '');
    const res = await fetch(TRESTLE_PROPERTY + '?$select=' + encodeURIComponent(PUBLIC_FIELDS) + '&$filter=' + encodeURIComponent(filter) + '&$orderby=' + encodeURIComponent(catalogOrder(params.get('sort'), 'Active'))
      + '&$top=' + top + (skip ? '&$skip=' + skip : '') + '&$count=true&$expand=' + encodeURIComponent(expand), { headers: { authorization: 'Bearer ' + access, accept: 'application/json' } });
    if (res.status === 400) continue;
    if (!res.ok) return { live: false, properties: [] };
    featurePlan.set(id, i);
    const data = await res.json();
    const properties = (data.value || []).map(row => {
      const { property: p, media } = publicProperty(row);
      return { id: p.ListingId, address: p.UnparsedAddress, city: p.City, price: p.ListPrice, beds: p.BedroomsTotal, baths: p.BathroomsTotalInteger, sqft: p.LivingArea, lot: p.LotSizeAcres, year: p.YearBuilt,
        type: p.PropertySubType, status: p.StandardStatus, hoa: p.AssociationFee, days: p.DaysOnMarket, photo: media[0] ? media[0].MediaURL : '', office: row.ListOfficeName || '' };
    });
    const value = { live: true, matchedBy: clauses[i].by, total: Number(data['@odata.count']) || properties.length, skip, top, properties };
    featureCache.set(key, { until: Date.now() + 10 * 60000, value });
    if (featureCache.size > 150) featureCache.delete(featureCache.keys().next().value);
    return value;
  }
  return { live: false, properties: [] };
}
