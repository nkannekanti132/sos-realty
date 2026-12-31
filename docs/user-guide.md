# Cherish Homes Realty: User Guide

This guide is for home buyers, sellers, investors and anyone visiting **cherishhomesrealty.com**. It covers finding homes, assumable loans, saving homes, setting up alerts, managing your account and reaching Janardhan.

> **Who's behind the site:** Janardhan Vangala, Realtor with SOS Realty Group LLC (Nevada license S.0199103) and mortgage loan officer with Tri Valley Home Loans (NMLS #2234508).

---

## 1. Getting around the site

The menu at the top of every page groups the site into seven areas. On a phone, tap the **☰** menu button.

```mermaid
flowchart LR
  Home([Home page]) --> Buy
  Home --> Investors
  Home --> MD[Multi-Family Homes]
  Home --> Assumable
  Home --> NC[New Construction]
  Home --> Sell
  Home --> About
  Buy --> B1[Search homes] & B2[Map search] & B3[Just listed] & B4[Price reductions] & B5[Open houses] & B6[Mortgage calculator] & B7[Saved homes & alerts]
  Investors --> I1[Turnkey rentals<br/>tenant in place]
  MD --> M1[Duplexes, triplexes, fourplexes<br/>and houses with extra units]
  Assumable --> A1[All assumable properties] & A2[How assumable loans work<br/>+ estimator]
  NC --> N1[New homes & builder deals] & N2[Search all new homes]
  Sell --> S1[Home valuation request] & S2[Past sales] & S3[Seller resources]
  About --> AB1[Meet Janardhan] & AB2[Buyer resources] & AB3[Blog] & AB4[Send a message]
```

You don't need an account to browse. An account lets you save homes and searches, get listing alerts, and see more detail on assumable and rental homes.

---

## 2. Finding a home

```mermaid
flowchart TD
  Start([Buy → Search homes]) --> F[Set filters:<br/>city, price, beds, baths,<br/>type, status, views]
  F --> R[Results list]
  R -->|Map search| M[Map: pan & zoom<br/>to the area you want]
  M --> R
  R --> P[Open a home]
  P --> H{What next?}
  H -->|♥| Save[Save to your favorites]
  H --> Tour[Schedule a tour]
  H --> Info[Request info]
  H --> Share[Share the link]
  H --> Sim[Look at similar homes]
```

The site shows **every home for sale in the Las Vegas REALTORS® MLS**: Las Vegas, Henderson, North Las Vegas and Boulder City, plus Pahrump, Mesquite, Laughlin and every other area in the feed. The **Location** menu lists each city with how many homes are for sale there, busiest first.

**Featured listings** (Buy menu) shows the homes for sale that Janardhan is the listing agent for. **Just listed** shows homes that came on the market in the last 7 days.

**Search as you move the map:** pan or zoom the map and the list below shows only the homes in that map area (the count says *in this map area*). Click **Show all** to go back to every home. The map always shows every pin.

Each home card shows the price, beds, baths, square feet and address, with a small **Est. $…/mo**: principal and interest for a 30-year loan with 20% down (taxes, insurance and HOA not included). Assumable homes also show the loan's own rate and payment.

**Ways to search**
| Page | Use it for |
|---|---|
| **Search homes** | Quick search with the main filters |
| **Advanced property search** | Every filter, including views (Mountain, Strip, Lake, Golf, City), pool, one story, RV parking, new construction and price decreases |
| **Map search** | Drawing your search around a neighborhood |
| **Featured listings** | Homes Janardhan recommends |
| **Just listed** | The newest homes on the market |
| **Price reductions** | Homes whose price recently dropped |
| **Open houses** | Upcoming open houses, by day |
| **Past sales** | Homes that have sold, to compare prices |

**On a home's page** you'll find photos, the details, an **estimated monthly payment**, schools (Clark County School District), Walk Score and a map link. If the home is assumable, the page also shows the loan that can be taken over.

### Scheduling a tour

```mermaid
sequenceDiagram
  actor You
  participant Site as Home page
  participant J as Janardhan
  You->>Site: Schedule tour
  Site->>You: Pick a day and time<br/>(Morning 9–12 · Afternoon 12–4 · Evening 4–7)
  You->>Site: Request this tour
  Site->>J: Your request is sent right away
  J-->>You: Confirms the time by phone, text or email
```

---

## 3. Assumable homes

An **assumable loan** lets you take over the seller's existing mortgage, often at a much lower interest rate than today's. FHA, VA and USDA loans are usually assumable.

```mermaid
flowchart TD
  A[Find a home marked Assumable] --> B[Look at the loan:<br/>rate, remaining balance, payment]
  B --> C[Use the estimator:<br/>price − remaining balance = cash or 2nd loan needed]
  C --> D{Does it work for you?}
  D -->|Yes| E[Request info / schedule a tour]
  E --> F[Janardhan checks you qualify<br/>with the loan's servicer]
  F --> G[Make an offer]
  G --> H[Servicer approves the assumption]
  H --> I([Close: you keep the seller's low rate])
  D -->|Not sure| J[Read How assumable loans work<br/>or send a message]
```

- **All assumable properties** lists every home where an assumable loan was found. You can sort it by rate.
- **How assumable loans work & estimator** explains the process and estimates your payment and the cash you'd need.
- Until you sign in and accept the investor/viewer agreement, some details (address, photos) may be hidden. You still see the numbers and the zip code.

---

## 4. Investors: turnkey rentals

**Investors → Turnkey rentals** lists homes for sale that already have a tenant and a lease, so rent starts on day one. Each listing shows the price, the current rent, and the numbers investors look at first.

---

### Multi-family homes: duplexes, triplexes and fourplexes

**Multi-Family Homes** in the top menu lists the buildings for sale in the Multiple Dwelling section of the Las Vegas REALTORS® MLS. They have their own page and are not mixed into **Search homes**.

- Filter by city, **building type**, price, status, size and year built. The building types and cities show how many are for sale now.
- Each card shows the price, price per unit, building type, number of units and total size. A building's page adds income figures when the MLS has them.
- The list shows Active, Coming Soon and under-contract buildings still open to showings. Pick **Pending** or **Sold** under **More filters** to see those.

```mermaid
flowchart LR
  MD([Multi-Family Homes]) --> L[List and map of<br/>buildings for sale]
  L --> F[Filter: city, building type,<br/>price, size, year]
  F --> B[Open a building:<br/>units, price per unit, income]
  B --> T[Schedule a tour,<br/>ask a question or save it]
```

### Complete your profile

If your account is missing your **first name**, **last name** or **phone number** (phone only once text-message codes are set up on the site), a **Complete your profile** box appears after you sign in. Type your first and last name and click **Save name**. **Add phone number** opens Account settings, where your phone is confirmed with a texted code. **Remind me later** hides the box for a week; **×** hides it until you next sign in.

### The newsletter: new deals by email

Get new assumable-loan homes and turnkey rentals by email, **daily** or **weekly**:

- Sign up in the box at the bottom of every page, on the **Assumable homes** and **Turnkey rentals** pages, or tick **Email me new assumable homes and turnkey rentals** when you create an account.
- If you are not signed in, we email you a link first. Open it and click **Yes, confirm**; nothing is sent until you do.
- **Daily** comes at 7 AM (Las Vegas time) on days with new homes. **Weekly** comes Mondays at 7 AM with the week's new homes and the best current ones.
- If you have signed the Investor Access Agreement, the emails include addresses, photos and links. If not, you get the same summaries as the website, and a button to sign.
- To change daily or weekly, or to stop the emails, use the links at the bottom of any newsletter, or **Account → Newsletter**.

```mermaid
flowchart LR
  S[Subscribe box<br/>or Create account] --> Q{Signed in?}
  Q -->|Yes| ON[Subscribed]
  Q -->|No| E[Confirmation email] --> C[Click Yes, confirm] --> ON
  ON --> D[Daily 7 AM<br/>when something is new]
  ON --> W[Weekly<br/>Mondays 7 AM]
  D --> U[Unsubscribe or change<br/>link in every email]
  W --> U
```

---

## 5. New construction

**New Construction** shows new homes and current **builder deals** (rate buydowns, closing-cost credits and similar). Deals appear only between their start and end dates. Use **Talk with Janardhan about builders** before you visit a sales office. Bringing your own agent usually has to be arranged on the first visit.

---

## 6. Selling your home

```mermaid
flowchart LR
  V[Sell → Home valuation request] --> T[Tell us about your home]
  T --> S[Send my request]
  S --> J[Janardhan prepares a<br/>price opinion from recent sales]
  J --> M[Meets you to go over<br/>pricing, staging and timing]
```

**Past sales**, **Seller resources**, **Home staging** and **Home improvements** help you prepare.

---

## 7. Your account

### Creating an account and signing in

```mermaid
flowchart TD
  A([Sign in / sign up]) --> B{How?}
  B -->|Email| C[Enter email → code sent → type the code]
  B -->|Phone| D[Text me a code → type the code]
  B -->|Password| E[Use a password]
  B -->|Google| G[Continue with Google]
  B -->|Facebook| FB[Continue with Facebook]
  C & D & E & G & FB --> T{Two-step sign-in on?}
  T -->|No| OK([Signed in])
  T -->|Yes| S[Enter the code from your app,<br/>text message or email]
  S --> OK
  E -.->|Forgot password| R[Reset link by email]
```

**Creating an account with email (Dec 30, 2026)** takes three steps, so a password is only ever set by the person who owns the email address:

1. **Your details:** name, email, phone (optional), and agree to the terms. No password yet.
2. **Verify your email:** type the 6-digit code we email you (it expires in 10 minutes; "Send a new code" if needed).
3. **Choose your password:** type it twice. This step stays open for 30 minutes after the code. Your account is then ready and you are signed in.

If you stop before step 3, sign in with your email later: we send a new code and take you to the password step. Google and Facebook sign-up work as before.

```mermaid
flowchart LR
  A[1. Name, email, phone,<br/>agree to terms] --> B[2. Email code<br/>6 digits, 10 minutes]
  B -->|code correct| C[3. Choose your password<br/>within 30 minutes]
  C --> D([Account ready, signed in])
  B -.->|left before step 3| E[Sign in with your email later →<br/>new code → password step]
```

### Keeping your account safe (Dec 30, 2026)

- **Too many wrong passwords:** after several wrong passwords, sign-in for that account pauses for a few minutes and the owner gets an email. Use **Forgot password?** if you've forgotten it.
- **Leaked passwords are refused:** when you choose a password, the site checks it against passwords known from data leaks on other websites (without ever sending your password). Choose another if it's refused.
- **Signed-in devices:** **Account → Settings → Signed-in devices** lists every browser and phone signed in to your account, with **Sign out** for each and **Sign out all other devices**.
- **New-device emails** (if your account gets them): an email when your account signs in on a new device, with a **This wasn't me** button that signs you out everywhere. Then reset your password.
- **Agreements:** **Account → Settings → Agreements** lists what you have agreed to on this site (Terms of use and Privacy policy when you created your account, the Investor Access Agreement if you signed it, newsletter consent, OK to contact), each with its date and **View copy**, which shows the document exactly as it read when you agreed.
- **Admins only:** an admin may be signed out after a period without activity, and may be asked to set up two-step sign-in before opening Admin.

### Two-step sign-in (recommended)

Two-step sign-in asks for a second code after your password, so nobody can get in with your password alone. Turn it on under **Account → Settings → Two-step sign-in**.

```mermaid
flowchart LR
  A[Account settings] --> B[Two-step sign-in → Set up]
  B --> C{Pick a method}
  C -->|Authenticator app| D[Scan the QR code<br/>Google Authenticator, Microsoft Authenticator, 1Password…]
  C -->|Text message| E[Codes go to your verified phone]
  C -->|Email| F[Codes go to your email]
  D & E & F --> G[Type a code to confirm]
  G --> H[Save your 10 backup codes<br/>somewhere safe]
```

- **Trust this browser for 30 days** skips the second step on your own computer.
- Lost your phone? Use one of your **backup codes**. Each one works once.

### Saved homes, saved searches and listing alerts

```mermaid
flowchart LR
  H[Tap ♥ on any home] --> O[Saved homes & searches]
  S[Run a search] --> SS[Save this search] --> O
  O --> A[Create a listing alert]
  A --> F{How often?}
  F --> I[Instant]
  F --> D[Daily]
  I & D --> E([New matches arrive by email])
```

### Mortgage calculators

The **Mortgage Calculator** menu has fourteen calculators. Each recalculates as you type; nothing is saved or sent.

| Calculator | What it shows |
|---|---|
| **Mortgage payment** | The monthly payment: principal and interest, property tax, home insurance, HOA and mortgage insurance (when the down payment is under 20%). Property tax can be typed as a % of the price per year, or as a dollar amount per year or per month (for example from the tax bill); switching the unit converts the number. The FHA / VA and Cash to close calculators have the same choice |
| **Temporary buydown** | The payment for each bought-down year (3-2-1, 2-1, 1-0 or 1-1), what you save, and what the buydown costs (usually paid by the seller or builder) |
| **Regular vs. buydown** | A loan at a regular rate against a loan at a higher note rate with a temporary buydown (1-0, 2-1, 3-2-1, 1-1, 1.5-0.5 or your own rates, for example 6.875% regular vs. 7.125% with 6.125% in year 1). Shows the payment each year and the running difference, one row per year until the running total turns red (the regular loan is ahead), then the break-even point after which the regular loan has paid less, what the buydown costs, and which loan costs less over the years you expect to keep it (payments plus the balance left) |
| **Fixed vs. ARM** | A fixed-rate loan against an adjustable-rate loan (3/6, 5/6, 7/6, 10/6, 5/1, 7/1 or 10/1), with the same or a different start rate. Enter the index, margin, caps (first / each later / lifetime, filled in for the ARM type) and floor, and pick a scenario: the index stays as today, rates rise as fast as the caps allow, or fall to the floor. Shows the payment each year until the fixed loan comes out ahead, the break-even, the highest the ARM payment can go, and which costs less over the years you keep the loan |
| **Amortization** | Interest, principal and balance for every payment, the payoff date, and how much an extra monthly payment saves. Tap a year to see its months |
| **Amortization with buydown** | The same schedule when the first years are bought down: what you pay, what the buydown account pays, and the balance |
| **Pre-paid interest** | The interest due at closing, from the closing day through the end of that month (daily interest × days), and the first payment date |
| **How much house can I afford?** | The highest price that keeps the payment within lender limits (28% / 36% of income by default) for your income, debts and down payment |
| **Cash to close** | Down payment, closing costs, pre-paid interest, first-year insurance and escrow, less your earnest money and credits |
| **FHA and VA** | The payment with FHA upfront and monthly mortgage insurance, or the VA funding fee (first use, later use or exempt) |
| **Refinance break-even** | The new payment, monthly savings, months until closing costs are paid back, and the interest difference |
| **Assumable vs. new loan** | Taking over a seller's low-rate loan (cash plus a second loan for the equity gap) compared with a new loan |
| **Rent vs. buy** | The net cost of renting and of buying for each year you plan to stay, with home value growth and what your cash could earn |
| **Investor DSCR and cash flow** | Rent ÷ PITIA (DSCR), monthly cash flow, cap rate and cash-on-cash return for a rental |

```mermaid
flowchart LR
  M[Mortgage Calculator menu] --> P[Mortgage payment]
  M --> B[Temporary buydown]
  M --> A[Amortization]
  M --> AB[Amortization with buydown]
  M --> PI[Pre-paid interest]
  M --> MORE[Affordability, cash to close,<br/>FHA / VA, refinance, assumable,<br/>rent vs. buy, investor DSCR]
  B -. same loan .-> AB
```

The results are estimates, not a loan offer or a rate quote.

### Your pages

Janardhan can open some of his research pages to you, such as **Price Changes**, **Builder Deals** or **Builder Quick Move-in Homes**. When he does, they appear under **Your pages** on your account. Click one to see it as a table: click a column heading to sort, and **Refresh** for the latest. These pages are view only. Pages with assumable-loan or rental details ask you to sign the Investor Access Agreement first, on the Assumable homes page.

```mermaid
flowchart LR
  A[Your account] --> B[Your pages]
  B --> C[Click a page]
  C --> D[View-only table:<br/>sort, filter, refresh]
```

### Homes Janardhan picked for you

When you're touring homes with Janardhan, the homes he picks for you appear at the top of **Saved homes**. Sign in with the same email you gave Janardhan to see them. For each home you can answer:

| Button | What it tells Janardhan |
|---|---|
| **♥ Love it** | This one's a favorite |
| **👁 Watch** | Keep an eye on it (price changes, still available) |
| **📅 Request a showing** | You'd like to see it; he'll reach out to set a time |
| **✕ Not for me** | You're passing; pick a reason (price, location, layout…) |

You can also **add a note** to any home. Janardhan sees your answers right away. A scheduled showing shows its day and time on the card.

```mermaid
flowchart LR
  J[Janardhan adds homes<br/>to your list] --> S[Saved homes →<br/>Homes picked for you]
  S --> A{Your answer}
  A -->|♥ Love it| L[Top of his list]
  A -->|👁 Watch| W[Watch list]
  A -->|📅 Request a showing| T[He schedules it]
  A -->|✕ Not for me + reason| P[Moved to Passed]
  T --> V[Showing day & time<br/>appear on the card]
  V --> O[Tour → offer → under contract]
```

---

## 8. Contacting Janardhan

Use **About → Send a message**, **Request info** on any home, or call **(702) 215-1838**. You can also use the form at the bottom of the home page.

The contact and home valuation forms ask you to tick a box agreeing to be contacted by phone, text or email about your request. A message can’t be sent without it, and it is not a condition of any purchase.

```mermaid
sequenceDiagram
  actor You
  participant Site
  participant J as Janardhan
  You->>Site: Send a message / Request info
  Site->>J: Saved and sent to Janardhan immediately
  J-->>You: Replies, usually the same day
  Note over You,J: Mortgage questions are answered<br/>by Janardhan as your loan officer too
```

---

### Download a calculator as a PDF

Every calculator has a **Download PDF** button under its title. The PDF has your numbers, the results (yearly tables, not every month), the date, and the agent and brokerage details. If the PDF can't be made, the button offers your browser's print dialog instead: choose **Save as PDF** there.

```mermaid
flowchart LR
  A[Calculator page] -->|Download PDF| B[Your numbers and results<br/>sent as plain text]
  B --> C[Site builds a branded page]
  C --> D[Browser service prints it]
  D --> E[PDF downloads]
  B -.->|if it fails| F[Print dialog → Save as PDF]
```

### Regular rate vs. temporary buydown

```mermaid
flowchart LR
  A[Price, down payment, term] --> B[Regular rate]
  A --> C[Buydown note rate + buydown type<br/>1-0, 2-1, 3-2-1, 1-1, 1.5-0.5 or custom]
  B --> D[Payment by year]
  C --> D
  D --> E[Running difference and break-even]
  C --> F[Buydown cost<br/>seller/builder or buyer pays]
  E --> G[Cost over the years you keep the loan<br/>payments + upfront + balance left]
  F --> G
```

If you'll sell or refinance before the break-even point, the buydown loan usually costs less. After it, the regular rate does. **Who pays the buydown** can be the seller or builder, the **lender** (a lender credit, so you bring no funds for it), or you. If you pay for it yourself, it's counted as an upfront cost. You'll usually still qualify at the full note rate.

### Fixed rate vs. ARM

```mermaid
flowchart LR
  A[ARM start rate] -->|fixed period 3/5/7/10 years| B[First adjustment]
  B -->|toward index + margin,<br/>at most the first cap| C[Later adjustments<br/>every 6 or 12 months]
  C -->|at most the later cap each time,<br/>never above start + lifetime cap<br/>or below the floor| C
  S[Scenario: same / worst case / best case] --> B
  C --> D[Payment recalculated on the balance left]
  D --> E[Compare with the fixed payment:<br/>running total, break-even, cost over N years]
```

## 9. Mortgage calculator

**Buy → Mortgage calculator** estimates your monthly payment from the home price, down payment, interest rate, loan term, property tax rate and home insurance. It shows principal and interest, taxes and insurance separately. Mortgage insurance, HOA fees and closing costs are not included. The numbers are estimates only, not a loan offer.

---

## 10. Privacy

Your information is used only to help you buy, sell or finance a home. See the **Privacy** and **Terms** links at the bottom of every page.

---

*This guide is updated as new features are added to the site.*

## 11. Rooms and roommates

Rent a room, rent out a room, or find a roommate in the Las Vegas Valley at **/rooms**. It is free and needs no account: open **Rooms** in the top menu. To post or send a message, give your first name and email, then type the 6-digit code we email you. If you have a site account, you can sign in instead.

```mermaid
flowchart LR
  A[Post a room or a roommate profile] --> V[Type the code we email you] --> B[We review it]
  B -->|Approved| C[Live]
  B -->|Needs a change| D[Email with the reason] --> A
  C --> E[People message you on the site]
  E --> F[Meet, see the home, sign your own agreement]
```

- **Find a room:** filter by city, area, rent, move-in date, bathroom, utilities included and no deposit, as a list or on a map. Map pins show the general area only.
- **Post a room:** owners can post, and so can tenants whose lease or landlord allows it. Add each room with its own weekly or monthly rent, deposit and date. Everything under **More details** is optional. Stays must be 31 days or more.
- **Roommates:** create a profile to see how well each person fits you by area, budget, dates and habits. Only people who confirmed their email see profiles.
- **Messages:** your email, phone number and street address stay private unless you share them. You can report or block anyone.
- **On another device:** open My posts, and confirm the same email to see your posts and messages.
- **My posts:** edit, pause or delete a post, or mark a room rented. An edited post is reviewed again. A post is hidden after 60 days until you choose **Still available**.

We only introduce people. We never collect rent or deposits. See the home and sign an agreement before you pay anything.

## 12. Local guides and tools

```mermaid
flowchart LR
  A[Property tax cap checker] --> D[Your answer, and who to call]
  B[Moving to Las Vegas] --> E[Tax savings, areas that fit, checklist]
  C[Homes by feature] --> F[Homes for sale now]
  D --> G[Ask Janardhan]
  E --> G
  F --> G
```

- **Property tax cap checker** (`/property-tax-cap`): answer a few questions to see if your home should have the 3% cap, and how to correct it. Add your last two tax bills to see the difference.
- **Moving to Las Vegas** (`/moving-to-las-vegas`): compare California and Nevada income tax, match areas to your commute and interests, and tick off a new-resident checklist. Your ticks stay in your browser.
- **Homes by feature** (`/homes`): RV garage or parking, casita, pool, single-story, 55+, no HOA, and near Nellis AFB. Each page says how homes were found. Searches that read the listing description can miss homes or include a near match, so confirm the feature before you tour.

Results are estimates and general information, not tax or legal advice.

### Saving homes, searches and alerts (updated Dec 28, 2026)

- If you're not signed in, saved homes and searches are kept on this browser only. Sign in or create a free account to keep them on all your devices; what you saved moves to your account.
- When you save a search while signed in, you're asked whether to also get a daily email of new homes that match. Saving a search alone doesn't send emails.
- Alerts can be paused, resumed or **deleted** under Saved homes & searches.
- Creating an account asks you to type your password twice and to agree to the Terms of use and Privacy policy. The newsletter box is off unless you tick it.
- Every listing shows **Listed by**, the brokerage that listed the home.
