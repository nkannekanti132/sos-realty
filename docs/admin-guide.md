# Cherish Homes Realty: Admin Guide

For admins of **cherishhomesrealty.com** (production) and **qa.cherishhomesrealty.com** (QA, with fictional data). It covers every Admin page, how the records connect, and the daily routines.

> Open the admin area from **Account → Open admin dashboard**. Only users with the **admin** role can see it, and only admins can open this guide.

---

## 1. How the admin area is organized

The left menu is grouped as below. You can reorder it under **Settings → Arrange menu**.

```mermaid
mindmap
  root((Admin))
    Overview
    CRM
      Dashboard
      Contacts
      Pipeline
      Showings
      Referral Sources
      Refi Opportunities
    Review
      Listings and Loans
      Assumable for Review
      Price Changes
      Builder Deals
      Builder Rate Offers
      Builder Quick Move-in Homes
      TurnKey Rentals
      Tasks
    Data
      Closed Loans
      Loan Payments
      Lost Clients
      Closed Homes
      Home Payments
    Vendors
      Realtor Partners
      Users
      Investor Access
      CPAs
      Attorneys
      Contractors
      Insurance Agents
      Other Referral Sources
    Settings
      Phone Notifications
      Admin Guide
      Greetings
      Today's Rates
      Website Menu
      Configurations
      Validation Errors
      Dropdowns
      Database
      Backups
```

### How things work on every page

- **Pull latest data** (top right) pulls the MLS feed now. Next to it, **Last pull: Dec 24, 6:02 AM** shows when the feed was last pulled (the daily pull or your last click); hover over it for how many listings were checked. If the last pull failed, it says so in red.

| What | How |
|---|---|
| **IDs are links** | Any ID in a table (L-0012, M-0040, H-0007, RP-0001, CPA-0001…) opens that record. |
| **View and Edit** | Clicking a name or ID opens the record **read-only** (VIEW ONLY tag). You can select and copy text. Click **Edit** to change it. |
| **Save at top and bottom** | Longer forms have Save (and Cancel/Close) at the top and the bottom. |
| **Tables** | Click a header to sort. Drag a header's edge to resize (double-click the edge to reset). Each table shows its record count. |
| **Search boxes on contact pickers** | Any "pick a contact" list has a search box above it: type a name, email or ID. |
| **Export CSV** | Most lists export exactly what's on screen. |
| **After an update** | A tab that was already open keeps the old version. Press **Ctrl+Shift+R** (Mac: **Cmd+Shift+R**) to load the latest. |

```mermaid
stateDiagram-v2
  [*] --> View: click name or ID
  [*] --> Edit: click Edit on the row / + Add
  View --> Edit: Edit button<br/>(or double-click a drop-down)
  Edit --> View: Save
  Edit --> [*]: Cancel / Close
  View --> [*]: Close
```

### The admin app on your iPhone

The admin area installs on an iPhone as an app. It isn't in the App Store: it's this website, opened from its own home-screen icon. Because it *is* the website, **every deploy to production updates the app automatically** the next time you open it.

```mermaid
flowchart TD
  A[iPhone → Safari] --> B[Open cherishhomesrealty.com<br/>sign in as admin → Admin]
  B --> C[Share button ⬆ → Add to Home Screen]
  C --> D[Name: SOS Admin → Add]
  D --> E([SOS Admin icon on the home screen])
  E --> F[Opens full screen, straight into Admin]
  F --> G[Sign in once inside the app<br/>Safari's sign-in is not shared]
  G --> H[Today · Tasks · Contacts · Showings · More]
```

- **Install it from Safari** (not Chrome) while signed in as an admin. The home-screen icon and name are only offered to admins.
- **QA** installs the same way from qa.cherishhomesrealty.com as a separate **SOS QA** app (orange band on the icon), so you can try changes before they reach production.
- **On a phone** (in the app or in Safari), the side menu becomes a **bottom tab bar**: **Today** (Overview), **Tasks**, **Contacts**, **Showings** and **More** (the full menu).
- **Tasks on a phone** are cards grouped by when they're due (Overdue · Today · Tomorrow · Rest of this week…). Tap the **circle** to mark a task done, tap the task to open it, and tap **+** to add one. **Filters** opens the filter drop-downs.
- **Contacts on a phone** are cards: stage, score, next follow-up (red when overdue), open tasks and upcoming showings, with **📞 call, 💬 text and ✉️ email** buttons. Tap a card to open the contact, which has **Log note** and **+ Task** next to Email / Call / Text.
- **Showings on a phone**: today's **tour** comes first. Each stop has **✓ Toured, 👁 Watch, ✕ Reject** (asks for the reason) and **Directions**, plus **Route in Google Maps** for the whole day. Below that, every home is a card with its buyer.

```mermaid
flowchart LR
  T[Showings tab] --> D[Tour day: stops in time order]
  D --> R[Route in Google Maps]
  D --> S1[Stop: Directions]
  S1 --> A{After the showing}
  A -->|✓ Toured| X[Stage → Toured]
  A -->|👁 Watch| W[Stage → Watch list]
  A -->|✕ Reject| J[Pick a reason → Rejected]
  X & W & J --> H[Written to the buyer's history]
```
- **Updates:** close the app (swipe it away) and open it again to load the latest version right away.

#### Phone notifications

Turn them on **inside the installed app** (iPhone allows notifications only for apps on the Home Screen, iOS 16.4 or later): tap **Turn on** on the Today screen, or open **More → Settings → Phone Notifications** (also under **Account → Account settings**). Choose which ones you want, and use **Send a test** to check.

| Notification | When | Tapping it opens |
|---|---|---|
| **Buyer answers** | A buyer marks a home Love it, Watch, Request a showing or Not for me, or leaves a note | That buyer's contact |
| **New leads** | Someone sends a message or inquiry from the website, or a past contact writes again | The contact |
| **Tasks due** | 7 AM Las Vegas time, if any tasks are due today or overdue | Tasks |
| **Showing reminder** | About an hour before each scheduled showing | Showings |

```mermaid
sequenceDiagram
  participant Site as Website / server
  participant Push as Apple push service
  participant Phone as SOS Admin on your iPhone
  Site->>Site: Event (buyer answer, new lead,<br/>7 AM tasks, showing in 1 hour)
  Site->>Push: Encrypted, signed message<br/>to each admin phone that wants it
  Push->>Phone: Notification
  Phone->>Site: Tap → opens the right screen
```

- Each phone is turned on separately. **Turn off on this phone** stops them there.
- If you said *Don't Allow* by mistake: iPhone **Settings → Notifications → SOS Admin → Allow Notifications**.
- QA and Production send separately. The QA app only gets QA's notifications.
- The server checks for showings and the 7 AM summary every 15 minutes. Each alert is sent only once.

---

## 2. Your daily routine

```mermaid
flowchart TD
  A([Sign in]) --> B[Overview]
  B --> C[Priority 1 / 2 due today]
  B --> D[In escrow:<br/>due today · overdue · open tasks]
  B --> E[Hot leads]
  B --> F[License & IDs:<br/>days until license renewal]
  C & D & E --> T[Tasks page:<br/>click a count box to filter]
  T --> W[Work the task → Done]
  W --> N[Log a note / call on the contact]
  N --> R[Referral Sources:<br/>who hasn't been contacted in 90 days?]
```

The Overview widgets can be moved and shown or hidden with **Customize layout**. If two-step sign-in is not on, a banner at the top recommends turning it on.

---

## 3. Contacts (CRM)

### A contact's life

```mermaid
stateDiagram-v2
  [*] --> Lead: web form, import,<br/>or + Add contact
  Lead --> Lead: notes, calls, tasks,<br/>follow-ups
  Lead --> Client: a closed home or loan<br/>(own, as co-borrower,<br/>or the spouse's)
  Client --> Lead: the only closing is removed
  Lead --> Archived: Archive
  Client --> Archived: Archive
  Archived --> Lead: Restore
```

**Client** status is never typed. It's worked out from closings:
- the contact's own closed homes and closed loans,
- loans where they are a **co-borrower**,
- their **spouse's** closings.

"Client since" is the date of the household's earliest closing.

### The contact screen

```mermaid
flowchart LR
  C[Contact L-xxxx] --> D[Contact details<br/>stage, type, owner, next follow-up,<br/>tags, Spouse, Referred by]
  C --> P[Profile]
  C --> N[Notes & activity history]
  C --> T[Tasks<br/>+ Add task]
  C --> R[Relationships]
  C --> CH[Closed homes]
  C --> CL[Closed loans<br/>own · co-borrower · spouse's]
  R --> R1[Spouse<br/>from Contact details]
  R --> R2[Partner, Parent, Child, Sibling,<br/>Relative, Friend, Business partner…]
  R --> R3[Referred by / referred others]
```

**Setting a spouse:** in Contact details, type part of the name in the Spouse search box, then **pick the person from the list** under it and press Save details. Both contacts are linked to each other. If you type a name but don't pick one, Save stops and asks you to pick, so the spouse is never silently left out (Dec 29, 2026). Pressing Enter in the search box picks the first match, so check the list shows the right person.

- **Next follow-up** is a date on the contact, separate from task due dates. When it's in the past, the contact shows **Follow-up overdue**. Change or clear the date in Contact details.
- **Spouse**: pick from contacts (searchable). Both contacts are linked to each other.
- **Relationships**: link any two contacts. **Parent/Child**, **Grandparent/Grandchild** and **Employer/Employee** read the other way round from the other contact; other relationships read the same from both sides. You can edit the list under **Settings → Dropdowns → Contacts → Relationship**.

### Hot, Warm and Cold

Every contact shows **Hot**, **Warm** or **Cold** and a score from 0 to 100. The site works it out each time you open the CRM, from what the person did **on the website** in the last 90 days. You don't set it, and it is separate from the stage (New, Touring, Closed…).

| What they did on the site | Points | Most it can add |
|---|---|---|
| Viewed a home | 2 each | 30 |
| Saved a home (♥) | 8 each | 24 |
| Saved a search | 5 each | 15 |
| Set up an alert | 10 | 10 |
| Sent an inquiry (contact form, Let's talk, a question about a home) | 15 each | 30 |

- The first inquiry always counts (it is how they became a lead), so every contact starts at **15**.
- **Last active** 31–90 days ago: the score is halved. More than 90 days ago: one fifth.
- **Hot** = 50 or more · **Warm** = 25–49 · **Cold** = under 25.
- Your own calls, notes, texts and showings do **not** change it. Browsing before they signed in or contacted you, or on another device, isn't linked to them.
- Examples: one inquiry only = 15, Cold. Viewed 5 homes and saved 1 = 33, Warm. Viewed 10, saved 2, saved a search and an alert = 66, Hot (33, Warm, if all of that was 45 days ago).

```mermaid
flowchart LR
  A[Site activity<br/>last 90 days] --> P[Points:<br/>views 2 · saves 8 · searches 5<br/>alert 10 · inquiries 15]
  P --> R{Last active}
  R -->|30 days or less| F[Full score]
  R -->|31–90 days| H[Half]
  R -->|More than 90| T[One fifth]
  F --> S{Score}
  H --> S
  T --> S
  S -->|50+| HOT[Hot]
  S -->|25–49| WARM[Warm]
  S -->|Under 25| COLD[Cold]
```

### Duplicates

```mermaid
flowchart TD
  A[Contacts → Possible duplicates] --> B{Same person?}
  B -->|Yes| C[Merge: pick the record to keep]
  C --> D[Notes, tasks, closings, co-borrower rows,<br/>relationships and referrals move to the kept record]
  D --> E[Blank fields on the kept record<br/>are filled from the others]
  B -->|No| F[Not a duplicate: stays hidden until another<br/>matching contact appears]
```

Take a backup (Settings → Backups → **Backup now**) before a large merge.

---

## 4. Homes & showings (buyers)

Every contact has a **Homes & showings** list (IDs **SH-0001…**) for the homes you show them, especially contacts in **Touring**.

```mermaid
stateDiagram-v2
  [*] --> Suggested: + Add home / + Buyer's list
  Suggested --> ShowingScheduled: date & time set
  ShowingScheduled --> Toured
  Toured --> SecondShowing: wants another look
  SecondShowing --> Toured
  Toured --> WatchList
  WatchList --> Offer
  Toured --> Offer
  Offer --> UnderContract: offer status Accepted
  Offer --> OfferLost: Rejected / Withdrawn
  UnderContract --> Closed
  Suggested --> Rejected: with a reason
  Toured --> Rejected
  WatchList --> Rejected
  Suggested --> OffMarket
  state "Showing scheduled" as ShowingScheduled
  state "Second showing" as SecondShowing
  state "Watch list" as WatchList
  state "Under contract" as UnderContract
  state "Offer lost" as OfferLost
  state "Off market" as OffMarket
```

**Adding homes**
- On the contact: **Homes & showings → + Add home**. Either type the **MLS #** and click **Look up**, or start typing the **Address** (for example *494 grass range*) and pick the home from the list. Both fill the address, price, beds, baths, sq ft and photo from the MLS. The address search looks at homes for sale first, then at the live MLS feed (pending and sold homes too). Or type the details yourself.
- Click a home's address to open its details. Admins see an **Agent remarks** box under the photos: the listing's agent-only MLS remarks (showing instructions, offer notes), read from the VOW feed. Buyers and visitors never see it.
- Under it, **Listing history** (admins only) shows the listing's status and price changes, if the MLS includes history in your feeds. It checks each feed key separately and says which has it:
  - **IDX feed: has history** means it may be possible to show history to buyers. Check LVR's display rules first.
  - **Only the VOW feed has history** means keep it to agents.
  - **No history (not included)** means LVR doesn't send history in that feed.

```mermaid
flowchart LR
  A[Admin opens a home's details] --> B[Ask Trestle HistoryTransactional<br/>with the IDX key]
  A --> C[Ask with the VOW key]
  B --> D{Which feeds<br/>have history?}
  C --> D
  D -->|IDX| E[Show changes ·<br/>may be shown to buyers, per LVR rules]
  D -->|VOW only| F[Show changes ·<br/>agents only]
  D -->|Neither| G[Not included in your feeds]
```
- From any listing on the site: **+ Buyer's list** (admins only) → pick the buyer (Touring contacts are listed first) → stage and showing time.
- The same home can't be added twice to one buyer.

**Working the list**
- Change the **stage** from the drop-down, or use the quick links (Toured, Watch, 2nd showing, Offer, Reject).
- **Reject** asks for a reason (Price, Location, Layout, Condition, Size, HOA, Schools, Lot / yard, Noise / traffic, Sold to someone else, Other; edit under **Dropdowns → Showings**).
- **Offer**: amount, date and status (Drafting, Submitted, Countered, Accepted, Rejected, Withdrawn). *Accepted* moves the home to **Under contract**; *Rejected/Withdrawn* moves it to **Offer lost**.
- **★ rating** and **Your notes** are private: the buyer never sees them.
- Untick **Show this home to the buyer** to keep a home off their list.
- Every add, stage change, showing time and offer is written to the contact's **history**.
- Prices: when the price changes after you add a home, the card shows **↓ / ↑** and the difference.

**What the buyer sees and does**

```mermaid
sequenceDiagram
  actor A as You (admin)
  participant Site
  actor B as Buyer
  A->>Site: Add homes, schedule showings
  B->>Site: Signs in with the contact's email
  Site->>B: Saved homes → Homes Janardhan picked for you
  B->>Site: Love it / Watch / Request a showing / Not for me + reason, note
  Site->>A: Red "new from the buyer" badge on the contact,<br/>New buyer feedback on Showings, note in history
  A->>Site: Schedule, reject, offer…
```

The buyer only sees homes marked *Show to the buyer*, with the stage, price, details and showing time. Never your notes, rating or offer amounts.

### CRM → Showings

```mermaid
flowchart TD
  P[CRM → Showings] --> K[Boxes: upcoming · this week · toured 30 days · watch list ·<br/>offers out · under contract · new buyer feedback · buyers asking for a showing]
  P --> TD[Tour days: each day and buyer, stops in time order]
  TD --> R[Route in Google Maps<br/>all stops, in order]
  TD --> C[Copy itinerary<br/>paste into a text or email to the buyer]
  P --> T[Table of every home:<br/>filter by when, stage, buyer · Export CSV]
  T --> O[Click the ID → opens the buyer's contact at that home]
```

From a contact, **Plan tour day** opens Showings filtered to that buyer.

---

## 5. Referral sources

**Referred by** on a contact links to whoever sent them:

```mermaid
flowchart LR
  subgraph Sources
    L[Contact<br/>L-…]
    RP[Realtor partner<br/>RP-…]
    CPA[CPA<br/>CPA-…]
    ATT[Attorney<br/>ATT-…]
    RS[Other referral source<br/>RS-… friend, coworker…]
    TX[Typed name<br/>not linked]
  end
  L & RP & CPA & ATT & RS & TX -->|Referred by| C[New contact]
  C --> RSP[CRM → Referral Sources]
  RSP --> K[Referred · last 12 months · became clients ·<br/>closed loans & volume · last contacted]
  K --> A1[Contacted today]
  K --> A2[Add task: thank-you / check-in]
  TX -.->|Make referral source| RS
```

- A typed name that exactly matches one contact, partner, CPA, attorney or referral source links itself.
- **Not contacted in 90 days** filters to the sources that need a touch.
- Partners, CPAs, Attorneys, Contractors, Insurance Agents and Other Referral Sources each have a **Referrals** column.
- Every vendor list has separate **City** and **State** columns, a **State** filter, and **License #** and **Website** columns (Dec 30, 2026). Website opens in a new tab.

---

## 6. Tasks

```mermaid
flowchart TD
  N[+ Add task<br/>or + Add task on a contact] --> F[Task form:<br/>task, description rich text, owner, sub-owner,<br/>priority 1–5, frequency, category, due date, contact]
  F -->|autosaves while editing| S[(Saved)]
  S --> V{View}
  V --> FV[Full view]
  V --> GC[Group by category]
  V --> BD[Board]
  BD --> BY{Board by}
  BY --> DUE[Due date: Overdue · Today · Tomorrow ·<br/>Rest of this week · Rest of this month · Later · No due date]
  BY --> CAT[Category] & PRI[Priority] & ST[Status] & OW[Owner]
  DUE & CAT & PRI & ST & OW --> DRAG[Drag a card to another column<br/>to change it]
```

- **Count boxes** (Open, Overdue, Due today, Due tomorrow, by status, No due date, No category, No owner): clicking one **resets the filter drop-downs** and shows that list. Overdue is red.
- **Priority 1/2 due today** boxes appear on the Tasks page and on the Overview.
- Every change is recorded in the task's **history**. Deleted tasks go to **Recently deleted**, where they can be restored.
- **Settings → Validation Errors** lists open tasks that break a rule (for example, no owner or no due date).

---

## 7. Closings, payments and loans

```mermaid
erDiagram
  CONTACT ||--o{ CLOSED_LOAN : "main borrower"
  CONTACT ||--o{ LOAN_BORROWER : "co-borrower"
  CLOSED_LOAN ||--o{ LOAN_BORROWER : "has"
  CONTACT ||--o{ CLOSED_HOME : "buyer/seller"
  CONTACT ||--o{ LOST_CLIENT : "closed elsewhere"
  CLOSED_LOAN ||--o{ LOAN_PAYMENT : "commission paid"
  CLOSED_HOME ||--o{ HOME_PAYMENT : "commission paid"
  CONTACT ||--o| CONTACT : "spouse"
  CONTACT }o--o{ CONTACT : "relationship"
```

| Page | IDs | What it holds |
|---|---|---|
| Closed Loans | **M-…** | Each funded loan: borrower, co-borrowers, property, amount, rate, type, dates |
| Loan Payments | **LP-…** | Compensation received per loan |
| Lost Clients | **X-…** | Clients who closed with another lender (they feed Refi Opportunities) |
| Closed Homes | **H-…** | Each home sale or purchase you represented |
| Home Payments | **CP-…** | Commission received per home |

**IDs never change once given.** New records get the next number.

### Co-borrowers

```mermaid
flowchart TD
  A[Closed loan → Edit → + Add co-borrower] --> B[Search & pick the contact]
  B --> C{Relationship}
  C -->|Spouse| D[Both contacts linked as spouses<br/>unless one is married to someone else]
  C -->|Partner / Family / Friend /<br/>Business partner / Other| E[Linked in Relationships<br/>Family → Relative]
  D & E --> F[Loan shows on every borrower's contact]
  F --> G[Every borrower becomes a Client]
```

---

## 8. Refi Opportunities and Today's Rates

```mermaid
flowchart LR
  R[Settings → Today's Rates<br/>enter today's rate per product] --> RF[CRM → Refi Opportunities]
  CL[Closed Loans M-] --> RF
  LC[Lost Clients X-] --> RF
  CH[Closed Homes H- bought with a loan] --> RF
  RF --> S[Who could save, and how much per month]
  S --> T[Create tasks for the best ones]
```

---

## 9. Listings, assumable loans and the MLS feed

Every day at **6 AM Pacific** (and whenever you click **Scan listings now**), the site reads the MLS (Trestle) feed:

```mermaid
flowchart TD
  F[(MLS feed via Trestle)] --> S[Daily scan 6 AM Pacific<br/>or Scan listings now]
  S --> A[Look for assumable loans in<br/>Public remarks · Agent remarks · Both]
  S --> RT[Look for tenant / lease in place]
  S --> PC[Record price changes]
  S --> RC[Re-check homes still active<br/>not checked for 2+ days]
  S --> LP[Last pull time saved]
  LP --> SZ{Small enough for<br/>the listing cache?}
  SZ -->|Yes, about 3,500 homes or fewer| LC[Listing cache saved]
  SZ -->|No| LV[Skipped: the site reads<br/>the live MLS feed]
  A --> RV[Assumable for Review]
  RV --> D{Approve?}
  D -->|Yes| PUB[Shows on the site as Assumable]
  D -->|No| X[Hidden]
  RT --> TR[TurnKey Rentals]
  PC --> PCH[Price Changes page]
  N[Every night 3 AM Pacific] --> PR[Price Changes report<br/>built and saved]
  PR --> PCH
```

- **Last pull** is saved as soon as the listings are scanned. The **listing cache** (a saved copy of every home for sale) is built after that, and only when it fits in the site's memory (about 3,500 homes). With more homes than that it is skipped, which is not an error: home search reads the live MLS feed.
- **Assumable for Review** opens with the **New** and **Posted** listings. **Rejected** and **Off market** listings (most of the list) load when you click those buttons, type a search, or click **Load them now**; their counts always show. This keeps every admin page and every save faster.
- **Which listings the site has:** every Residential listing in the MLS feed that is Active, Coming Soon, Active Under Contract or Pending, in every city and area (since Dec 25, 2026; before, only Las Vegas, Henderson, North Las Vegas and Boulder City). Price Changes and the off-market checks cover every area too. To match the site's count in Matrix, tick Active, Coming Soon, Under Contract – Show, Contingent On Sale and **Under Contract – No Show**. The rest of the difference is listings changed since the last pull, and listings whose sellers turned off internet display (the feed never sends those).
- **Column filters:** the row under the headings filters each column. Date columns have a drop-down (has a date, last 7, 30 or 90 days, this year, more than 90 days ago, no date; columns with future dates such as Lease end offer next 30 / 90 days, next 6 months, more than 6 months away, already passed); number columns with some empty cells, such as Monthly rent on Turnkey rentals, have a drop-down (has an amount, no amount and a few price ranges); columns with a short list of repeated values (status, type, yes/no) have a drop-down of those values; other columns take typed text (blank, not blank, >100, 100-200, >2026-01-01).
- In any home cell (photo, name, MLS #, address), clicking the **name**, the **address** or the **MLS #** opens that listing.
- **Listing date** is the date the home was listed in the MLS (its listing contract date, or the on-market date when that is missing). **Date added** is when this site first found the listing. Click either heading to sort. Listings found before Dec 25, 2026 get their listing date filled in automatically, about 400 every 15 minutes; until then they show **…**, and **—** means the MLS has no date for that home.
- The **Remarks** column shows where the match was found: **Agent**, **Public** or **Both**. Agent remarks appear only in the admin area, never on the website.
- **Listings and Loans** lists the approved assumable listings and their loan details. Homes you marked assumable yourself show **By hand**.
- **Investor Access**: visitors see assumable and rental numbers and zip codes only. Signing the agreement unlocks addresses, photos and full details.
- **Price Changes** opens the report saved at **3 AM Pacific** each night, so it opens in a second or two; the top line says when it was calculated. **Refresh now** reads the MLS feed again (about 10 seconds) and saves that copy for everyone, the public Price Changes page included. The first 300 rows are drawn; **Show all** draws the rest, and sorting a column draws them all first. Search, filters and Export CSV always use every row.
- **Builder Deals** show on the New Construction page between their start and end dates (Las Vegas time). **Builder Rate Offers** holds builders' rate buydown offers.


### Multiple dwellings

The public **Multi-Family Homes** page shows Matrix's Multiple Dwelling class. The Las Vegas feed sends these listings as **Residential** with the sub-type **Multi Family, Duplex or Triplex** (other feeds use Residential Income; both are read). Those sub-types appear only on this page, not in the home search. Nothing needs to be imported or approved.

- The list refreshes from the MLS about every 10 minutes. With no status picked it leaves out Pending, to match the MLS search with Active, Coming Soon, Under Contract - Show and Contingent On Sale ticked.
- If the page says the feed could not be loaded, or the count is far from the MLS, compare with Matrix's Multiple Dwelling count (Active, Coming Soon, Under Contract – Show, Contingent On Sale); the page leaves out Pending unless you pick it.
- The menu item can be moved, renamed or hidden under **Settings → Website Menu**. A custom menu saved earlier gets it automatically, next to Investors, until you save the menu again.
- Saved searches and listing alerts cover homes only, not multiple dwellings.

```mermaid
flowchart LR
  MLS[MLS: Multiple Dwelling] --> T[Trestle feed] --> C[Site copy,<br/>refreshed every 10 min]
  C --> P[Multi-Family Homes page<br/>list, map, filters]
  P --> D[Building page]
```

### Builder Quick Move-in Homes

**Review → Builder Quick Move-in Homes** (admins only) lists the new homes Las Vegas builders have built or are building now, in one place:

- **From the MLS:** every new-construction home for sale in the listing cache (marked New Construction, Under Construction or To Be Built), with the builder and plan from the MLS. These update with each feed pull. When the listing cache is skipped because there are too many homes, this part is empty and only the builder-website homes show.
- **From builder websites:** the site reads each builder's Las Vegas page, opens up to 8 quick move-in / move-in ready pages linked from it, and AI lists the homes. Pages that load their homes with JavaScript (Lennar, Pulte, KB and most big builders) are opened in **Cloudflare's browser** first, up to 5 pages per builder.
- **When it runs:** 2 builders every 15 minutes, so every builder is read about once a day (**Configurations → Builder Quick Move-in Homes → Scan builder websites daily**). **Scan builder websites** puts all of them in line now (done in about 2 hours); **Scan** next to one builder under **Builder websites** reads that builder right away.
- **Cost:** the browser is part of the Workers Paid plan: 10 browser hours a month are included; the daily scan uses a few hours a month.
- A home on both shows **once**, with its MLS number and a **Builder page** link. A builder-site home that a later scan no longer finds becomes **Gone** (tick **Include gone** to see them).
- Many builder sites load their homes with JavaScript or block automated visits. For those, open the builder's page in your browser, select all, copy, and use **Paste page text**. Or click **+ Add home**.
- Filter by builder (click a builder chip), city, beds, price, source and **Move-in ready only**. Switch between **Cards** and **Table**, **Copy list** to text a client, or **Export CSV**.
- **Builder websites** lists the pages scanned. Edit a page, turn scanning off, or add a builder there.

```mermaid
flowchart LR
  MLS[MLS feed pull] --> CACHE[Listing cache]
  CACHE -->|New construction, for sale| LIST[Builder Quick Move-in Homes]
  SCAN[2 builders every 15 min<br/>or Scan by hand] --> PAGES[Builder Las Vegas page<br/>+ up to 8 quick move-in pages]
  PAGES -->|Prices in the page| AI[AI lists the homes]
  PAGES -->|No prices: homes load with JavaScript| BR[Cloudflare browser<br/>opens the page]
  BR --> AI
  PASTE[Paste page text] --> AI
  ADD[+ Add home] --> SITE
  AI --> SITE[Builder-site homes]
  SITE -->|Same address as an MLS listing| MERGE[Shown once, with both links]
  SITE -->|Not found by the next scan| GONE[Gone]
  SITE --> LIST
  MERGE --> LIST
```
---

## 10. Vendors

All vendor lists use the same layout and fields:

| Common columns | Each list's own columns |
|---|---|
| ID · Name · Email · Phone · Company · Referrals · Active · Last Contacted · Comments | **Realtor Partners (RP-)**: Brokerage, State, ListReports accepted · **CPAs (CPA-)**: Firm, Specialty, City/State · **Attorneys (ATT-)**: Firm, Practice area, City/State · **Contractors (CON-)**: Company, Contractor type, Contractor license # · **Insurance Agents (INS-)**: Agency / carrier, Insurance type, Insurance license # · **Other Referral Sources (RS-)**: Company, How you know them |

**Fix a closed loan or closed home on the wrong contact (Dec 30, 2026).** Either side works:
- **From the record:** open it in **Closed Loans** or **Closed Homes**, click **Edit**, change **Contact**, and save.
- **From a contact:** in **Closed homes** or **Closed loans**, click **Link existing**, search by ID, address or the contact it is on now, and click **Link to this contact**. Or click **Move** next to one of the contact's own records and pick the right contact.

The record keeps its ID (M-…, CH-…) and all details; only the contact changes. You confirm first, both contacts get a note, the new contact becomes Closed and a Client, and a contact left with no closings stops counting as a Client. A loan moved to someone who was a co-borrower on it is no longer listed twice.

```mermaid
flowchart LR
  A[Closed loan or home<br/>on the wrong contact] --> B{Where you are}
  B -->|Record: Edit → Contact| D[Confirm and save]
  B -->|Right contact: Link existing| D
  B -->|Wrong contact: Move| D
  D --> E[Same ID, new contact<br/>notes on both contacts<br/>Client status updated]
```

**Screenshots in task descriptions (Dec 30, 2026).** In a task's **Description**, paste a screenshot (Ctrl+V / ⌘V) or drag a picture file in. It shows "Adding screenshot…", then the picture in place. PNG, JPEG, GIF and WebP up to 8 MB. Pictures are kept in the site's storage (R2, `task-images/`) and only signed-in admins can open them; click one in a saved task to open it full size. Spreadsheets and searches show it as "[screenshot]".

```mermaid
flowchart LR
  A[Paste or drop a picture<br/>in Description] --> B[/api/task-image<br/>admins only, checked as a real image/]
  B --> C[(R2 task-images/)]
  C --> D[Description keeps<br/>img src=/api/task-image/…]
  D --> E[Shown in the task;<br/>click to open full size]
```

**Sign-up: email first, then password (Dec 30, 2026).** New accounts with email no longer choose a password on the first screen. The site emails a 6-digit code; only after the code is accepted does the person choose a password, using a one-time pass that lasts 30 minutes and works once (`/api/auth/set-password`, kept hashed in `login_codes` with purpose `set-password`). No session starts before the password is set. An address that already has a verified account still gets "Sign in instead", and no code. A sign-up left before the password step: signing in sends a new code and leads back to the password step; a verified account with no password is told to use **Forgot password?**. Google / Facebook sign-up is unchanged. Tests: `tests/email-first.test.mjs`.

**Insurance Agents (Dec 30, 2026).** **Vendors → Insurance Agents** (IDs INS-0001…) works like Contractors: pick an **Insurance type** (Home, Auto, Home & auto, Flood, Earthquake, Umbrella, Landlord / rental property, Condo / HO-6, Builder's risk, Life, Commercial, Other; edit in **Admin → Dropdowns → Vendors → Insurance Type**), and insurance agents are referral sources too.

### Task inbox: tasks from emails, texts and WhatsApp (Dec 31, 2026)

**Email.** Forward any email to **tasks@cherishhomesrealty.com**. The subject (without "Fwd:") becomes the task, the email text goes in the description, pictures in the email are attached, and if it is a forwarded client email, the task is linked to the contact with that email. You get a short "Task created" reply. The owner is the admin whose email sent it.
- Accepted only from admin accounts' emails and the addresses in **Configurations → Task inbox → Also accept tasks from these emails** (add your Gmail there), and only when the email passed the mail checks (SPF or DKIM), so a faked From address is refused.
- **One-time setup in Cloudflare:** Cloudflare dashboard → **cherishhomesrealty.com** → **Email** → **Email Routing** → **Routing rules** → **Create address**: custom address `tasks`, action **Send to a Worker**, destination **sos-realty** → Save. (Email Routing adds its MX records if they are not there; if the domain already receives mail elsewhere, use a subdomain such as `tasks@in.cherishhomesrealty.com` instead.)

**Texts, WhatsApp and any app (iPhone).** **Account → Settings → Task inbox → Make a key**, then build the **Cherish task** Shortcut with the steps shown there (Share Sheet → Ask for Input → Get Contents of URL with the key → Show Notification). In Messages or WhatsApp: press and hold a message → Share (or Copy, then run the Shortcut). The task can carry a due date and a picture. Keys only add tasks; **Turn off** a key if a phone is lost. **Android:** install the admin app (SOS Admin) and use **Share → SOS Admin**: a new task opens with the shared text filled in.

Settings: **Configurations → Task inbox** (create tasks from forwarded emails, extra senders, reply, Share menu on/off). Code: `task-inbox.js`; tests: `tests/task-inbox.test.mjs`.

```mermaid
flowchart LR
  A[Forward email to tasks@] --> B{Allowed sender<br/>and SPF/DKIM pass?}
  B -->|No| R[Refused]
  B -->|Yes| C[Task: subject, text,<br/>pictures, linked contact]
  C --> D[Reply: Task created]
  E[iPhone: Share → Cherish task] -->|private key| F[/api/task-inbox/]
  G[Android: Share → SOS Admin] --> H[New task form, filled in]
  F --> C2[Task with due date, picture]
```

### Agreements and device records (Dec 30, 2026)

- **Terms of use and Privacy policy:** when someone ticks "I agree…" at Create account, the site saves the date and time, network (IP) address, browser, and an exact copy of both documents as they read then. Accounts made before Dec 30, 2026, or with Google / Facebook, have no such record.
- **In one list:** **Admin → Users → View** shows each person's agreements: Terms, Privacy, Investor Access Agreement signatures (with the signed text), newsletter consent and "OK to contact" on website forms, each with date, IP and **View copy**. The person sees the same list (without IP addresses) in **Account → Settings → Agreements**.
- **Devices in Admin → Users → View:** the person's signed-in devices (browser, device, approximate location, last used) and every device they have used, with **Sign out on all devices**.
- **Kept only as long as needed:** wrong-password counters (which hold the network address) are deleted daily after a day; used or expired "This wasn't me" links after 30 days; devices not used for 400 days. Agreement records are kept.
- **Privacy policy** (privacy.html, updated Dec 30, 2026) now describes the sign-in and security information, the new-device cookie and the agreement records. Have Sergio or an attorney review it.

```mermaid
flowchart LR
  A[Create account:<br/>tick I agree] --> B[(user_agreements:<br/>time, IP, browser)]
  A --> C[(agreement_texts:<br/>exact copy of Terms and Privacy)]
  D[Investor Access Agreement] --> E[(investor_agreements:<br/>signed text)]
  F[Newsletter / OK to contact] --> G[(consent records)]
  B & C & E & G --> H[Admin → Users → View → Agreements<br/>Account → Settings → Agreements]
```

### Security settings (Dec 30, 2026)

Everything below is in **Admin → Configurations → Security**, and each can be switched off there. Code: `security.js`; tests: `tests/security.test.mjs`.

| Setting | Default | What it does |
|---|---|---|
| Limit wrong passwords | Yes | After **Wrong passwords allowed** (5) wrong passwords for one email within an hour, sign-in for it pauses for **Pause after too many tries** (15 minutes), even with the right password. One network gets 4× as many across all emails. Forgot password still works. |
| Email the account owner when it pauses | Yes | The owner gets "Too many wrong passwords on your account". |
| Browser security headers | Yes | HTTPS only (HSTS), the site can't be shown inside other websites, no file-type guessing, private referrers, camera/microphone/payment off. No visible change. |
| Admins must use two-step sign-in | **No** | Yes = an admin without two-step sign-in is treated as a regular user (no admin pages or changes) until they set it up in **Account → Settings**. **Set it up on your own account first.** |
| Sign admins out after inactivity | 12 hours | An admin not seen for this long is signed out ("For security, admins are signed out after a period without activity"). 0 = never. Buyers are not affected. |
| Email admins / buyers about sign-ins from a new device | Admins Yes, buyers No | Email with the device, rough location and time, and a **This wasn't me** button that signs the account out everywhere (link works for 7 days, once). The first device an account ever uses is not reported. |
| Refuse leaked passwords | Yes | A new password found in known data leaks is refused. Only the first 5 characters of a one-way code of the password are sent to Have I Been Pwned, never the password. If that service is down, the password is allowed. |
| Bot check on public forms (Turnstile) | No | Cloudflare Turnstile on **Create account** and website messages. Needs the **Turnstile site key** here and the secret `TURNSTILE_SECRET` in Cloudflare (see below). Admins are never checked. If Cloudflare's check is down, forms still work. |

**Signed-in devices.** Everyone (buyers and admins) sees **Account → Settings → Signed-in devices**: each browser or phone, its rough location and when it was last used, with **Sign out** for one and **Sign out all other devices**.

**Turning on Turnstile:** Cloudflare dashboard → **Turnstile** → **Add widget** → name "Cherish Homes", add `cherishhomesrealty.com` (and `qa.cherishhomesrealty.com` for QA), Widget mode **Managed** → copy the **Site key** into Configurations → Security → Turnstile site key, and add the **Secret key** to the Worker: **Workers & Pages → sos-realty → Settings → Variables and Secrets → Add → Secret**, name `TURNSTILE_SECRET`. Then set **Bot check on public forms** to Yes.

```mermaid
flowchart TD
  A[Sign-in with password] --> L{Paused for this email<br/>or network?}
  L -->|Yes| P[Paused: try later or Forgot password]
  L -->|No| W{Password right?}
  W -->|No| C[Count it; at the limit pause<br/>and email the owner]
  W -->|Yes| T{Two-step on?}
  T --> S[Session starts]
  S --> D{Device seen before?}
  D -->|No| E[Email: new sign-in +<br/>This wasn't me link]
  D -->|Yes| OK([Signed in])
  E --> OK
  OK --> I{Admin idle longer than<br/>the setting?}
  I -->|Yes| X[Signed out]
  OK --> F{Admins must use two-step,<br/>and this admin has none?}
  F -->|Yes| U[Admin pages closed until<br/>two-step is set up]
```

**Contractors (Dec 30, 2026).** **Vendors → Contractors** lists the contractors you work with (IDs CON-0001…). Pick a **Contractor type** from the drop-down (General contractor, Construction, Electrical, Plumbing, HVAC, Roofing, Flooring, Painting, and more); filter the list by type. Edit the choices in **Admin → Dropdowns → Vendors → Contractor Type**. Contractors are referral partners too: pick one as **Referred by** on a contact, and their **Referrals** count and the **Referral Sources** page include them.

```mermaid
flowchart LR
  A[Vendors → Contractors] -->|+ Add contractor| B[Name, phone, email, company,<br/>Contractor type from Dropdowns]
  B --> C[CON-0001…]
  C -->|Referred by on a contact| D[Referrals column and<br/>Referral Sources page]
  E[Admin → Dropdowns → Contractor Type] --> B
```

**Save buttons show their state (Dec 30, 2026).** On a contact's forms (Contact details, profile, tasks, notes), **Save details** turns into **Saving…** while it saves, then **✓ Saved** in green for a couple of seconds. If the save is refused, the button goes back to normal and the message at the bottom explains why.

- Forms start with **First Name, Last Name, Email, Phone**.
- **Contacted today** sets Last Contacted. More than 90 days, or never, shows in red.
- **Users** lists everyone with a site account and their role. **Investor Access** controls the investor agreement.

### Sharing Review pages with a buyer (Users → Pages)

You can let a signed-in buyer see some of the **Review** pages, view only. On **Users**, click **None · Choose** (or **2 pages · Choose**) in the buyer's **Pages** column, tick the pages, and click **Save pages**. Nothing is turned on until you do, and each buyer is set separately. Admins always see every page.

```mermaid
flowchart LR
  A[Admin → Users → Pages · Choose] --> B[Tick pages → Save pages]
  B --> C[Buyer's account:<br/>Your pages]
  C --> D{Page needs the<br/>Investor Access Agreement?}
  D -->|No, or signed| E[View-only table,<br/>sort and filter]
  D -->|Not signed| F[Asked to sign it on<br/>the Assumable homes page]
```

| Page | What the buyer sees |
|---|---|
| Listings and Loans* | Posted assumable homes: address, MLS #, price, loan, rate, balance, payment, down payment, months left, rental restrictions, non-VA buyers, verified |
| Assumable for Review* | Homes still being checked (not Rejected or Off market): address, MLS #, price, MLS status, review status, rate, balance, payment, date found |
| Price Changes | The same price changes as the public page |
| Builder Deals | Active deals |
| Builder Rate Offers | New and Verified offers |
| Builder Quick Move-in Homes | Homes not hidden or gone, plus MLS new construction |
| TurnKey Rentals* | Posted rentals: address, MLS #, price, beds, baths, rent, yields, lease end |

\* Needs the buyer to have signed the **Investor Access Agreement**, same as the public Assumable and Rentals pages.

- The server builds each buyer table itself and sends only the columns above: never notes, reject reasons, matched remarks, agent remarks, agent names or emails, email status or review history. There are no buttons that change anything.
- A page that is not turned on for that buyer returns nothing, even if they try the link directly.
- Turning a page off takes effect the next time the buyer opens or refreshes it. Removing a user removes their pages.
- Some of these pages show MLS listing data to signed-in buyers; share them only within what the MLS (VOW) rules allow.

---

## 11. Settings

| Page | What it does |
|---|---|
| **Newsletter** | Daily and weekly emails of new assumable homes and turnkey rentals to people who signed up on the site. See *Newsletter* below. |
| **Greetings** | Automatic emails for birthdays (from Date of Birth), loan anniversaries and home-closing anniversaries. Runs daily in Pacific time, at most once per person, occasion and year. With Production = No, every email goes to the test address with [TEST] in the subject. |
| **Today's Rates** | Today's rate per loan product. Used by Refi Opportunities. |
| **Website Menu** | The public site's top menu and its drop-downs. |
| **Configurations** | Site-wide switches and addresses (Production on/off, sender email, test email…). |
| **Validation Errors** | Data problems found by the rules, mostly in open tasks. Click a row to fix it. |
| **Dropdowns** | Edit the choice lists (stages, sources, categories, relationships…). Values in use can't be removed. |
| **Database** | Import from CSV/Excel and look at table data. |
| **Backups** | A full copy every morning at 6 AM Pacific, kept 90 days. **Backup now** any time. Restore single records or a whole table. |
| **Arrange menu** | Reorder and show or hide the admin menu items. |

### Assumable properties: LTV and Best deals (admins only)

Signed in as an admin, the **Assumable properties** page has an **LTV %** column (remaining loan balance ÷ list price; click the heading to sort) and a **Best deals** panel with ten lists (top 3 in each):

- **Lowest rate:** the lowest assumable interest rates.
- **Highest LTV:** the balance closest to the price, so the buyer needs the least cash for the equity gap.
- **Best of both:** each home ranked on rate and on LTV, and the two ranks added (lowest total first).
- **Biggest monthly savings:** the assumed payment vs a new loan at today's comparison rate on the same price (the same figure as the "vs new loan" column).
- **Least cash to close:** the smallest price-minus-balance gap in dollars.
- **Most interest saved:** interest saved over the first 5 years vs the new loan.
- **Best for investors:** homes with no rental restriction on file. Where the MLS has the gross income, ranked by monthly cash flow (income − assumed payment − HOA); otherwise by the lowest payment per sq ft.
- **Open to non-VA buyers:** loans marked "Yes" for non-VA buyers, lowest rate first.
- **Longest at the low rate:** the most time left on a rate below today's comparison rate.
- **New this week:** on the market 7 days or less.

```mermaid
flowchart LR
  A[Posted assumable homes] --> B[Same comparison as the vs new loan column]
  B --> C[Rate / LTV / both]
  B --> D[Savings / cash / 5-yr interest]
  B --> E[Investors / non-VA / term / new]
  C --> F[Top 3 per list]
  D --> F
  E --> F
```

Visitors and signed investors don't see the LTV column or the panel. **Listings and Loans** also shows the LTV next to each assumable loan's balance.

### How the menus are organized (Dec 27, 2026)

Each menu has one job, so every page is in one place:

| Menu | Pages |
|---|---|
| Buy | Search, advanced and map search, featured listings, just listed, price reductions, open houses, listing alerts, saved homes, account |
| Investors | Turnkey rentals, multi-family homes, investor DSCR & cash flow calculator |
| Assumable | All assumable homes, how assumable loans work, assumable vs. new loan calculator |
| Mortgage Calculator | All twelve calculators |

Menus saved before this were tidied automatically when shown (assumable and calculator links removed from Buy and Investors, Multi-Family moved under Investors). Once you save the menu again in the menu editor, it stays exactly as you save it.

### Mortgage Calculator menu

The site menu has a **Mortgage Calculator** menu (after New Construction) with fourteen calculators: payment, affordability, temporary buydown, regular rate vs. temporary buydown and fixed vs. ARM (added Dec 30, 2026), amortization (with and without a buydown), pre-paid interest, cash to close, FHA / VA, refinance break-even, assumable vs. new loan, rent vs. buy, and investor DSCR. FHA premiums and VA funding fees are built in at the rates in effect in 2026; update calculators.js if HUD or the VA change them. Menus saved before Dec 26, 2026 get it added automatically; Regular rate vs. temporary buydown (Dec 30, 2026) is added after Temporary buydown calculator in a saved menu that has that item (to take it off, hide it in the menu editor, since a deleted one is added again); after you save the menu again in the menu editor, your choice (keep, move, rename, hide or delete it) stands.


**Calculator PDFs (Dec 30, 2026).** The **Download PDF** button sends the page's inputs and results as plain text to `/api/calc-pdf`. The Worker builds a branded page from **Admin → Branding** (company, agent, license, brokerage, colors) in `calc-pdf.js`, and Cloudflare Browser Run (the `BROWSER` binding, the same one Quick Move-ins uses) prints it with JavaScript off and no network loads. Each visitor can make up to 15 PDFs in 10 minutes. Browser Run time is billed with Workers; a PDF takes a few seconds, well inside the included hours. If Browser Run fails, visitors get the browser's print dialog instead.

### Featured listings

The public **Featured listings** page shows the homes for sale where you are the listing agent, read live from the MLS feed. Set it in **Configurations → Featured Listings**: **Listing agent name** exactly as the MLS shows it (default Janardhan Vangala), or your **Listing agent MLS ID**, which is more reliable when set. If the page is empty while you have active listings, check the name's spelling against the List Agent on one of your listings in Matrix.

### Sending agent emails from your own address (Send as)

Agent emails, birthday wishes and anniversaries are drafted or sent through the **Gmail account** connected in **Configurations → Agent Emails → Email**. To have them show **From: realtorjanardhan@cherishhomesrealty.com** instead:

```mermaid
flowchart LR
  A[Site] -->|Gmail API| B[Connected Gmail account]
  B -->|Send mail as<br/>via smtp.resend.com| C[Resend]
  C --> D[Agent sees From:<br/>your cherishhomesrealty.com address]
  D -->|Reply| E[Cloudflare Email Routing]
  E --> B
```

1. **Cloudflare → Email → Email Routing:** the address forwards to the connected Gmail account (cherishhomesrealty.com mail uses Cloudflare Email Routing, not a mailbox).
2. **Resend → API Keys:** create a key with **Sending access** for cherishhomesrealty.com (separate from the newsletter key).
3. **Gmail → Settings → Accounts and Import → Send mail as → Add another email address:** SMTP server `smtp.resend.com`, port `587`, username `resend`, password = that key, TLS. Click the confirmation link Gmail sends.
4. **Configurations → Agent Emails → Send as:** enter the address. Empty = emails come from the Gmail address.

When you connect Gmail, Google shows a checkbox **Manage drafts and send emails**: it must be ticked (or **Select all**). If it isn't, the site won't connect, and the Gmail box on Configuration says **Gmail sending was not allowed** until you reconnect with it ticked.

If the address isn't verified in that Gmail account, Gmail quietly sends from the Gmail address instead. In test mode (Production = No) every email still goes to **To Email**. Resend's free plan allows 100 emails a day, shared with the newsletter.

### Newsletter

**Settings → Newsletter** sends new assumable-loan homes and turnkey rentals by email to people who signed up on the site.

- **Who gets it:** visitors who use the Subscribe box (footer, Assumable and Turnkey rentals pages) or tick the box on Create account. Visitors who aren't signed in must click **Confirm** in an email first (double opt-in). You can unsubscribe or delete someone, but only the person can subscribe.
- **When:** **Daily** at 7 AM Las Vegas time with what was posted since the last daily edition (skipped when nothing is new). **Weekly** on Mondays at 7 AM with the week's new deals plus the 5 lowest assumable rates and 5 highest-yield rentals. Only homes still for sale are included.
- **What each person sees:** people who signed the current Investor Access Agreement get addresses, photos, MLS # and links; everyone else gets the same anonymous teasers as the website (city, ZIP, rate, payment, rent, yield) and an **Unlock full details** button.
- **Unsubscribe:** every email has an **Unsubscribe** link (a page with one button) and the one-click unsubscribe Gmail and Yahoo show at the top. It takes effect at once.
- **Test mode:** while **Send to subscribers** is **No** (Configurations → Newsletter), editions go only to the **Test emails**, a signer and a teaser version each. **Preview** shows either version on screen; **Send test** emails them now.
- **Sender:** Resend (resend.com), because Cloudflare's email service may only send sign-in codes and other transactional mail. Setup: create a Resend account, add and verify the domain (resend.com → Domains, then the DNS records in Cloudflare), create an API key, and add it in Cloudflare → Workers → the site → Settings → Variables and Secrets as the secret **RESEND_API_KEY** (for QA and production). Free covers 100 emails a day / 3,000 a month.
- **The law (CAN-SPAM):** every email shows the **Mailing address** and **Footer** from Configurations (your license and the brokerage). Nothing is sent while the mailing address is empty.

```mermaid
flowchart TD
  T[Every 15 minutes] --> H{7 AM Las Vegas?}
  H -->|Daily| N{Anything posted since<br/>the last daily?}
  N -->|No| SK[Skipped: Nothing new]
  N -->|Yes| B[Build the edition]
  H -->|Monday| B
  B --> M{Send to subscribers?}
  M -->|No: test mode| TE[Test emails only<br/>signer + teaser version]
  M -->|Yes| L[Every confirmed subscriber<br/>of that frequency]
  L --> V{Signed the Investor<br/>Access Agreement?}
  V -->|Yes| F[Full details]
  V -->|No| TZ[Teasers + Unlock button]
  F --> R[Resend]
  TZ --> R
  R --> U[Unsubscribe link and<br/>one-click header in every email]
```

### Backups

```mermaid
flowchart LR
  D[Daily 6 AM Pacific] --> B[(R2 backup storage<br/>90 days)]
  M[Backup now] --> B
  B --> DL[Download a copy]
  B --> O[Open to restore]
  O --> T[Pick a table → compare with now:<br/>deleted · changed · added since the backup]
  T --> R1[Put back single records]
  T --> R2[Restore the whole table]
```

Nothing outside the table you pick is touched. Downloaded copies contain clients' personal details, so keep them somewhere safe.

Sign-in sessions and the Gmail connection are not included in backups. They come back when people sign in and Gmail is reconnected.

---

## 12. Security

```mermaid
flowchart TD
  A[Account → Settings → Two-step sign-in] --> B{Method}
  B --> APP[Authenticator app — best]
  B --> SMS[Text message]
  B --> EM[Email]
  APP & SMS & EM --> C[Confirm with a code]
  C --> D[Save the 10 backup codes]
  D --> E([Each sign-in asks for a code,<br/>unless the browser is trusted for 30 days])
```

- Codes expire after 10 minutes and allow 5 tries. An app code can't be used twice.
- Never paste passwords, API keys (Trestle, Twilio, Facebook) or secrets into chat, email or tasks. They belong in Cloudflare secrets.

### Text message codes (Twilio)

Phone numbers on accounts and **text message** two-step sign-in use **Twilio Verify**. Each worker (`sos-realty` for production, `sos-realty-qa` for QA) needs three secrets in Cloudflare → the worker → **Settings → Variables and Secrets**: `TWILIO_ACCOUNT_SID` (starts with `AC`), `TWILIO_AUTH_TOKEN` (Twilio's **Live** credentials, not Test) and `TWILIO_VERIFY_SID` (starts with `VA`, from **Verify → Services**). Until all three are set, the site says text codes aren't set up and the *Complete your profile* card doesn't ask for a phone.

```mermaid
flowchart LR
  A[Person types mobile number] --> B[Site asks Twilio Verify<br/>to text a code]
  B -->|sent| C[Person enters the 6-digit code]
  C --> D([Number saved as verified])
  B -->|refused| E[Error message<br/>admins also see Twilio's code]
```

When a code can't be sent, an admin sees Twilio's error code in brackets:

| Twilio code | Meaning | Fix |
|---|---|---|
| 20003 | Account SID or Auth Token wrong | Copy both again from Twilio's **Account Info** (Live credentials) and re-save the secrets |
| 20404 | Verify Service not found | Use the `VA…` SID from **Verify → Services** |
| 21608 | Account can only text verified numbers | Twilio needs an approved **Trust Hub → Primary Customer Profile** (Individual is enough for login codes); for a quick test add the number under **Verified Caller IDs** |
| 60410 / 60605 | Blocked by Twilio fraud or country settings | **Verify → Settings → Geo permissions**: allow United States |
| 60203 / 429 | Too many codes to one number | Wait 10 minutes |

Twilio charges per code sent, on QA as well as production. Twilio's **Monitor → Logs** shows each attempt.

---

## 13. QA, production and releases

```mermaid
flowchart LR
  DEV[New feature or fix] --> QA[qa branch → qa.cherishhomesrealty.com<br/>fictional data]
  QA --> TEST[Test on QA]
  TEST --> PR[Pull request qa → prod on GitHub]
  PR --> APP[Approve & merge<br/>repo admin]
  APP --> PROD[prod branch → cherishhomesrealty.com]
  DATA[Data-only fix] -.->|allowed directly| PROD
```

- **Code** changes always go to **qa** first. Production only changes through a reviewed pull request from qa to prod.
- **Data fixes** (correcting records) can be made directly in production.
- QA has its own database with fictional data, so test freely there. Demo sign-ins work only on QA.
- After a deploy, reload open tabs with **Ctrl+Shift+R**.

---

## 14. Rooms & Roommates

Sign in, open **/rooms**, then **Review**. New posts, changed posts and reports wait there. You also get an email (the address in Configuration → Website Messages) and a phone notification.

```mermaid
flowchart TD
  A[Post or profile sent] --> B{Review}
  B -->|Approve| C[Live, poster emailed]
  B -->|Ask for a change| D[Poster emailed your reason]
  C -->|Edited| B
  C -->|60 days, not confirmed| E[Hidden until the poster confirms]
  C -->|Take down| D
  R[Report] --> S[Read it, take the post down, or block the person]
```

- **Check the wording** lists words that may describe a preferred tenant, contact details, short stays or scam wording. It is a prompt to look, not a legal decision.
- **Approve** covers only the version you opened. If the poster changed it since, you are asked to reload.
- **Block this person** hides their posts and stops their messages. Undo it under Blocked people.
- You can read a conversation only after one of the two people reports it.
- **Rooms** is in the top menu automatically. Rename, move, hide or delete it in **Website menu**.
- **No account needed:** people confirm an email with a 6-digit code (15 minutes, 5 tries, 4 codes an hour per email). They show in Review with their name and email, and can be blocked like anyone else. This opens Rooms only, never the rest of the site or admin.
- Limits: Las Vegas Valley ZIP codes only, stays of 31 days or more, 10 homes per person, 12 rooms and 12 photos per home.
- Photos are in the backup bucket under `room-photos/`. They are not part of the daily backup file.
- Code: `rooms.js` (server), `rooms-ui.js` and `rooms.css` (page), `tests/rooms.test.mjs`.

## 15. Pages that bring in search visitors

```mermaid
flowchart LR
  A[Google or AI search] --> B[Tax cap checker, moving hub or homes by feature]
  B --> C[Contact form] --> D[Lead in Contacts, and an email to you]
  B --> E[Listing details page]
```

- Addresses: `/property-tax-cap`, `/moving-to-las-vegas`, `/homes` and `/homes/<feature>`. They are in the sitemap and `llms.txt`.
- **Leads:** the lead's source is the page address, and the note says what the visitor worked out.
- **Homes by feature** shows Active listings from the public (IDX) feed, with the listing brokerage. If the feed refuses a field, the page searches listing descriptions and says so.
- **Every fall:** update the California tax figures (`CA` in `site-pages-ui.js`) from the Franchise Tax Board. Check the Assessor's tax cap page for changes too.
- **Add a feature page:** add an entry to `FEATURES` in `site-pages.js`. Add one only if it has its own useful text, because thin copies hurt search ranking.
- To add these to the top menu: **Website menu** → add an item with an outside link.
- Code: `site-pages.js` (pages), `site-pages-ui.js` (tools), `featureCatalog` in `assumable-automation.js` (listings), `tests/site-pages.test.mjs`.

## 16. Which site sent this email?

- **QA test site:** the subject starts with **[QA]**, the sender's name ends with **QA**, and an orange bar at the top says it is a test. Phone alerts start with **[QA]** too.
- **Live site:** no label, because buyers, clients and agents read those emails.
- This covers every sender: sign-in codes, inquiries, Rooms, the newsletter and Gmail outreach. It follows `SITE_URL` in `wrangler.jsonc`. Code: `email-label.js`.

## 17. 100 Day Plan

Sign in, then open **/plan** (admins only). It holds the daily, weekly, monthly and one-time goals, and connects the people you reach to your closed loans and homes.

- **Checklist**: pick a day. Each goal shows how many are done and how many are due. Click an empty line to add one, or **Plan ahead** to paste several names, one per line; they are spread out at the goal's pace. Tick the box when it's done. To add something after the fact, go back to that day, or change the date in the form. Anything planned and missed stays at the top until you tick it, move it or delete it.
- **Catching up and getting ahead**: goals keep a running balance. What you do counts for that day (or week, or month) first. Anything extra fills the earliest one you missed, then the ones ahead. So two friends on Monday cover Monday and Tuesday. Today's card shows **Catch up** with the number still missed, and each goal shows how many you are ahead or behind. Always enter the day you really did it; there's no need to change dates.
- **100 days**: one square per day, colored by the daily goals, plus progress for every goal. A missed day turns green once an extra covers it. Weeks and months count from the plan's start date.
- **Ideas**: paste your list, one per line. **Use this week** puts an idea on the weekly goal; ticking that off marks the idea Done.
- **Loan officers**: the people you recruit, the loans they close (typed in by hand), what you earn on each, and whether you've been paid. The usual amount is in Settings and can differ per person or per loan. **Export CSV** downloads the list.
- **Results**: people reached, the contacts they sent, and the closed loans and homes that came from them.
- **Settings**: start date, number of days, the amount per loan, and the goals themselves.

```mermaid
flowchart TD
  A[Reach a Realtor, friend, vendor or old client] --> B{Already a saved record?}
  B -- Yes --> C[Pick it from the list]
  B -- No --> D[Saved as a Realtor partner, referral source or vendor]
  C --> E[Tick it Done]
  D --> E
  E --> F[They send a client: set Referred by on the contact]
  F --> G[Loan or home closes]
  G --> H{Closed on or after the day you reached them?}
  H -- Yes --> I[Counts for that person in Results]
  H -- No --> J[Shows only under business sent before]
```

- A closing counts for a person when the client's **Referred by** is that person's saved record, or the client is the old client you reached, and it closed on or after the day you first reached them. In Results, click **Came from** to set a missing source; it saves to the contact's own **Referred by**.
- Ticking someone off updates **Last contacted** on Realtor partners and vendors. Suggestions leave out people already reached in this plan, and anyone on the do-not-contact list.
- Code: `plan.js` (server), `plan-core.js` (dates and targets), `plan-ui.js` and `plan.css` (page), `tests/plan.test.mjs`.

## Keeping this guide current

These guides are the files `docs/user-guide.md` and `docs/admin-guide.md` in the site's repository. The Help pages read them directly, so every feature change updates the matching section **in the same commit**. Diagrams are written in Mermaid, so they can be edited as text.

*Last updated: January 1, 2027 (100 Day Plan).*

### Showing instructions and mortgage records (admins only)

On a home's details page, signed in as an admin, three cards come from the listing's **VOW** record (the same lookup as Agent remarks, cached 10 minutes):

- **Showing instructions:** every showing field the MLS sends for the listing: directions, occupancy, resident or showing contact phone (tap to call), lockbox location and type, showing requirements and additional notes. The fields are found by name, so new showing fields the MLS adds appear automatically.
- **Agent remarks:** as before.
- **Mortgage records:** any mortgage, lender, deed or recording fields in the VOW record. Matrix's **Mortgage history** comes from **Realist® tax data**, a separate CoreLogic product, so this card usually says the feed has none. If you get a Realist / public-records API from CoreLogic, it can be added here.

Visitors and buyers never see these cards; the server refuses the lookup for anyone but an admin.

### SEO and AI search (Dec 27, 2026)

The app's pages are "#" addresses, which search engines and AI assistants treat as one page. Each public page now also has a real address (for example `/assumable-homes`, `/buydown-calculator`, `/homes-for-sale`). The Worker (`seo.js`) serves the site with that page's title, description, canonical link, share tags, structured data (Schema.org RealEstateAgent, Person, WebPage / WebApplication, BreadcrumbList and FAQPage) and the page's text and FAQ written into the HTML, then opens the matching page of the app for people.

| Address | What it is |
|---|---|
| `/robots.txt` | Lets search engines and AI crawlers (GPTBot, ClaudeBot, PerplexityBot, Google-Extended and others) read the public pages; keeps `/api/`, newsletter links and the admin app out |
| `/sitemap.xml` | Every public address |
| `/llms.txt`, `/llms-full.txt` | A plain-text summary of the business and pages for AI assistants |

QA (`qa.cherishhomesrealty.com`) and workers.dev addresses always answer **noindex** and robots.txt blocks everything there, so test data never shows up in search.

To add or change an SEO page, edit `PAGES` in `seo.js` (address, app route, title, description, text, FAQ), then add the address to `run_worker_first` in `wrangler.jsonc`. No MLS listing or assumable-loan data is written into these pages.

After the first production deploy: add the site to **Google Search Console** and **Bing Webmaster Tools**, submit `https://cherishhomesrealty.com/sitemap.xml`, and keep the **Google Business Profile** name, address and phone exactly as on the site.

```mermaid
flowchart LR
  C[Crawler or person opens /buydown-calculator] --> W[Worker seo.js]
  W --> H[index.html + page title, description, canonical, JSON-LD, page text and FAQ]
  H --> P{Runs JavaScript?}
  P -- No: AI crawler --> R[Reads the text and FAQ in the HTML]
  P -- Yes: person or Googlebot --> A[App opens #studio/buydown-calculator]
```

### ARM Records (Data menu, admins only)

Adjustable-rate loan terms from recorded documents. In Nevada the **promissory note is not recorded**; the **Deed of Trust** is, and for an adjustable-rate loan it carries an **Adjustable Rate Rider** with the initial rate, index (for example 30-day Average SOFR), margin, first change date, how often the rate adjusts, and the first, periodic and lifetime caps.

The Clark County Recorder's website shows only a summary of recorded documents (no images), so:

1. Find the Deed of Trust in the Recorder's online records (by name, parcel or instrument number) and buy the copy.
2. In **Data → ARM Records**, click **Upload document** and choose the PDF, or photos / screenshots of the pages (a scanned PDF with no text can't be read; use page photos instead).
3. Workers AI reads the terms. Check every field against the document, fix anything wrong, and **Save**. Or use **Add by hand**.

Rows whose first rate change is within 12 months are highlighted: those owners may want to refinance. The uploaded file is kept in R2 (**File** opens it); **Delete** removes the row and the file.

**Weekly automatic pull:** not possible from the free website. Options: the Recorder's bulk subscriptions (official record images and index data, each a few hundred dollars a month, delivered by FTP), or a property-data vendor's mortgage records. Either can add rows to this same table (source "bulk").

```mermaid
flowchart LR
  R[Clark County Recorder: buy Deed of Trust + ARM rider copy] --> U[ARM Records: Upload document]
  U --> M[Workers AI: document to text]
  M --> X[AI reads rate, index, margin, change date, caps]
  X --> C[Admin checks and saves]
  C --> T[ARM Records table; changes within 12 months highlighted]
  B[Later: bulk feed or data vendor, weekly] -.-> T
```

### Branding (Settings menu, admins only)

**Admin → Branding** sets the site up for any agent without code changes:

- **Text:** agent name, first name, title, license, phone; own company / team name; brokerage legal name, short name, license, street and city line; tagline; website domain. Leave a box empty to keep the current text. A new phone number replaces every format of the old one, including call links.
- **Colors:** the main (navy) and accent (gold) colors.
- **Other text to replace:** one `old text => new text` per line, for anything else (for example a market name).
- **Images:** hero image, light and color brokerage logos, **own company logo** (added next to the brokerage logo in the header and footer), agent portrait, site icon, the area photos, the sample home photos and the background pattern. Each upload is served at the original image's address, so every page uses it; **Use original** puts the original back.

The site's files keep the original branding. The Worker (`brand.js`) swaps in the saved values as it serves every page, script, stylesheet, SEO file (robots.txt, sitemap, llms.txt, structured data) and the emails sent through the email binding and Resend. Changes show within about a minute. Settings are in D1 (`brand_settings`); images in R2 under `brand/`.

Not covered by Branding (set these separately for a new agent): the MLS feed and market (Trestle keys, cities, map area), Cloudflare secrets (email sender, Twilio, Google sign-in), the Gmail connection for alerts, the newsletter sender (Newsletter settings), Featured listings agent name / MLS ID (Configurations), and the legal pages' wording beyond the names.

```mermaid
flowchart LR
  A[Admin → Branding: names, phone, colors, images] --> D[(D1 brand_settings + R2 brand/)]
  V[Visitor or crawler requests a page, script, style or image] --> W[Worker brand.js]
  D --> W
  W -->|text files| T[Defaults swapped for the saved values]
  W -->|replaced image| I[Uploaded file at the original address]
  W -->|emails| E[Subject, body and sender name branded]
```


### Tools, accounts and costs

A separate admins-only guide lists every tool and account the site uses (GitHub, Cloudflare, D1, R2, Trestle, Google, Twilio, Resend and more), the secrets and where they're set, how changes are deployed, the backups, and the monthly costs: open `/docs/tools-guide.md` on the site while signed in as an admin.

### UI standard (buttons, menus, scroll bars)

Every screen uses the same controls (`ui.css`, loaded last):

| Control | Look | Used for |
|---|---|---|
| **Primary button** | Navy, white text | The main action of a page or form: **+ Add …**, **Save**, **Upload document**. One per toolbar or form. |
| **Secondary button** | White, thin border, gold on hover | Other actions: Export, Filter, Edit, Cancel-like actions |
| **Danger** | Red text and border (red fill when primary) | Delete, Remove |
| **Text link** | Gold text, underline on hover | Small actions inside a table row or a sentence |
| **Expand all / Collapse all** | Two secondary buttons, always in that order, at the right end of the toolbar | Tasks (Group view), Configurations, Dropdowns |

All buttons are the same height (36 px; 42 px on phones and tablets), the same corner radius, and show the same gold focus ring for keyboard users; disabled buttons are faded. Text boxes and drop-downs in the admin are the same height with the same gold focus ring. The admin side menu has one hover and one selected style. Scroll bars inside tables, menus and pop-ups are thin and grey; the page's own scroll bar is unchanged. Sideways filter bars show a thin scroll bar when you use a mouse.

**Phones: nothing wider than the screen (Dec 29, 2026).** Pages open inside the site's page view, which doesn't scroll sideways, so anything wider than the phone used to be cut off at the right edge. Now, on every public page:
- boxes count their padding inside their width, and pictures, videos and maps never go past the screen;
- long words, addresses, subdivision names and links wrap onto the next line;
- wide tables scroll sideways inside their own box (swipe the table, not the page);
- calculator fields side by side (for example *Housing limit* and *Total debt limit*) share the width evenly.
The check is run with a headless Chrome at iPhone widths (375 px and 390 px) across the listing, search, assumable, rentals, new-construction, calculator and account pages.

**Messages always on top (Dec 30, 2026).** The message box at the bottom of the screen (for example "Details saved." or an error like "This contact has 1 closed loan. Archive the contact instead…") used to sit underneath the admin pages, so a refused delete looked like nothing happened. It now shows above every page and dialog, and longer messages stay up longer (up to 9 seconds).

A contact with closed homes or closed loans can't be deleted, because those records carry its name. Archive it, or merge it into the right contact (Possible duplicates), which moves the loans across and then removes it.

### QA fixes, Dec 28, 2026

- **Users → Saves:** click **View** on a user's row to see that buyer's saved homes, saved searches and listing alerts, and **Delete** any of them. (Database → favorites / savedSearches / alerts shows only your own.) Homes, searches and alerts a visitor saved before signing in move to their account when they sign in.
- **Reset database:** turned off on the live site (it erases users, contacts and saves). On QA it needs **RESET** typed and saves a backup first. To bring data back on the live site, use **Backups**.
- **Admin addresses:** each section has its own address, for example `#studio/admin/users` or `#studio/admin/tasks`, so you can bookmark or share it.
- **Lead conversion** counts only leads from the website's forms and sign-ups (not imported contacts, closed loans or lost clients), divided by visitors.
- **Showings → Toured, last 30 days** counts homes marked Toured (or second showing, offer, under contract, closed) whose showing date was in the last 30 days. Watch list and Rejected homes are not counted.
- **Listings:** every card and listing page shows **Listed by** (the listing brokerage) from the MLS. Baths are full + half (3 full and 1 half = 3.5). Missing facts are left out instead of showing "null" or "None". The Walk Score link opens the score for the address.
- **City picker:** shows each city's real state (some MLS towns are in Utah or Arizona); counts are approximate ("about"), refreshed hourly. The map says how many homes have no map location.
- **New construction:** lists the MLS's new-construction listings (up to 60), loaded in the background.
- **Assumable ZIP codes:** read only after the state or at the end of the address, never the house number.
- **Pages that don't exist** show a page with links to search, assumable homes, calculators and contact.

```mermaid
flowchart LR
  V[Visitor saves a home or search, signed out] --> B[(Saved on this browser)]
  B -->|signs in| U[(Moved to their account)]
  U --> A[Admin → Users → Saves: view or delete]
  S[Save search] --> Q{Also email new matches?}
  Q -->|Yes| AL[Daily alert created]
  Q -->|No| N[Saved search only]
```

### Work Hours (Settings menu, admins only)

Hours per day since development started (Dec 11, 2026), Pacific time:

- **Janardhan active** and **Nikhil active**: time spent asking for changes, reading replies and testing.
- **Claude building**: build time of Claude in this workspace (passive). **Other AI building**: other Claude sessions and Cursor.
- **Changes**, **PRs merged**, and **Admin activity on the site** (sign-ins and recorded admin actions per admin).

The development numbers come from the code history (`docs/work-log.json`, rebuilt with every change by `tools/work-log.mjs`). Build time is a lower bound: work that ended without a code change isn't counted. Active time is an estimate (15 minutes per work session plus 5 minutes per pull request; Nikhil 5 minutes per commit or merge plus 15 per Cursor session). Type real minutes into any box to replace an estimate; clear the box to go back. **Export CSV** downloads the table.

### Accounts to review (Overview and Users)

When someone creates a website account and they look like a contact you already have (same email, same phone, or same first and last name), the account is **not** linked automatically. It appears under **Accounts to review** on Overview and Users, side by side with the contact, and you get a phone notification:

- **Link to this contact**: the account and the contact become one record (their saves, showings and notes together). Other look-alikes for that account are closed.
- **Different person**: kept apart. When no look-alikes are left, a new contact is made for the account, even when both have the same email address.

With no look-alike, a new contact is made at once, as before.

```mermaid
flowchart LR
  S[New website account] --> M{Same email, phone or name as a contact?}
  M -- No --> N[New contact made]
  M -- Yes --> R[Accounts to review + phone notification]
  R -->|Link to this contact| L[Account linked to the contact]
  R -->|Different person| D{Other look-alikes left?}
  D -- No --> N
  D -- Yes --> R
```
