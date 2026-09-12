# Expense & Budget Planner

A mobile-first web app that also lays out properly on a laptop. Enter income on the
1st, log expenses as they happen, close the month on the last day. Works offline,
installs to your home screen, no app store, no account, no server.

Plain HTML/CSS/JS — no build step, no dependencies.

---

## Your plan (already loaded)

| Category            | Amount  | Frequency |
|---------------------|--------:|-----------|
| Rent                | 18,000  | monthly (fixed) |
| Share market        | 11,000  | monthly (fixed) |
| Food & entertainment|  5,000  | monthly   |
| Grocery             |  3,000  | monthly   |
| Non-veg             |  3,000  | monthly   |
| Fruits              |  3,000  | monthly   |
| Vegetables          |  2,000  | monthly   |
| Petrol              |  2,000  | monthly   |
| Nuts                |  2,000  | monthly   |
| Medicine            |  1,000  | monthly   |
| Neyveli wifi        |  1,000  | monthly (fixed) |
| Milk                |    700  | monthly   |
| OTT                 |    300  | monthly (fixed) |
| **EB (electricity)**|  1,500  | every 2 months |
| **Wifi**            |  3,500  | every 3 months |
| **Unexpected**      |      —  | no budget — tracking only |

- **₹52,000** every month
- **₹1,917/month** to set aside for the two periodic bills (EB ₹750 + Wifi ₹1,167)
- **₹53,917** true monthly cost

The periodic bills only count in the month they actually fall due, so **Planned**
moves month to month: ₹57,000 when both land, ₹52,000 when neither does. Both are
anchored to the month you first opened the app — change **Next due month** in
Setup → ⋯ if the real billing cycle differs.

---

## How it looks, and why

**Console.** The app is built to read like a workspace, not a document. Four rules:

- **Tone, not borders.** Panels are separated by a shift in darkness and a seam of the
  ground showing through, never by a card outline. Nothing floats.
- **One warm metal.** Copper carries every interactive state — the active section, the
  focus ring, the primary button. Jade means money in, coral means money out, and
  nothing else on the screen is coloured.
- **Figures are the display type.** Every rupee amount is set in a tabular monospace
  with the ₹ shrunk and dimmed, so columns of money line up down the page.
- **Five full screens, one page.** Each section fills the viewport and animates in
  from the direction you travelled.

It is committed to dark — that palette *is* the design, not a mode of it. It renders
identically offline, because there are no downloaded fonts.

**Moving between sections.** Tap the nav to jump straight to one, or walk the run:
**arrow keys** and the **mouse wheel** hand over to the next section only once the
current one has nothing left to scroll, so a long list never loses a fight with the
page. On a phone, **swipe sideways** — the one gesture no list has claimed. Five dots
on the right edge show where you are.

A wheel or a swipe moves **exactly one section per flick**: the tail of the same
gesture is ignored for the length of the animation, so a hard scroll can't skate
through three screens. Keystrokes and taps are never held back — those are
deliberate.

Something nested inside a section keeps the wheel only while it can actually use it:
a list with more to scroll holds on until it reaches its own end, but a chart — which
scrolls sideways, never down — never stands between the wheel and the page.

**The month rail** is the signature: one tick per day under the figure it explains,
scaled to the heaviest day, with today marked by a copper hairline. Tap a day to
filter the screen to it; tap again to clear.

---

## The five screens

**Month** — three columns on a laptop, stacked on a phone:

1. **What's left**, the month rail, income and spent — then what is already committed
   (card dues, savings) and **one box per account**: what it held on the 1st, what it
   holds now, what moved through it. Tap a box for its movements and a **Correct
   balance** option.
2. **Categories**, nothing else. Anything over budget sorts to the top. A periodic
   bill — EB, wifi — is listed **only in a month it actually falls due**, and the
   planned total moves with it.
3. **Income entries** and the **expense list**, with **Filter** (by person, account or
   payment method) over it.

Each list keeps its own height — income shows three, the ledger about a dozen, both
scrolling inside their column with the table headings pinned — so the section stays
exactly one screen tall no matter how heavy the month.

Tap a category to open it. Inside, each row is titled by **its note** rather than the
category you just opened — you went in to find out *which* medicine, so "Apollo
pharmacy" leads and the category does not repeat itself down the list.

**Log fixed bills** enters Rent, Share market, OTT, wifi and EB in one go, pre-filled
from your plan. Tap the month name for the picker — a year of months with a dot on
every one that already holds entries — or step with ‹ ›. **Close month** sits at the
top right.

On a laptop the expense list becomes a **ledger table** — date, category, note,
account, who paid, amount. Click a heading to sort (amount to find what hurt,
category to find a habit), click a row to edit. The phone keeps the card list,
because a thumb reads one row at a time.

**Add** — on a laptop: the mode switch across the top, amount and category on the
left, account, method, date and note on the right, **Save expense** across the bottom.
The whole form fits one screen. Two modes:
- *My expense* — amount, category, which account it came from, how you paid, date, note.
- *Paid for family* — see below.

Saving an expense **keeps you on this screen** with the date held, because the next
entry is usually right behind it. The note field **suggests what you have typed
before** — type "pon" and *Ponarasu stores* is one tap away, and picking it
fills in the category, account and method from that entry too. Editing an expense
returns you to the Month screen, since that is where you came from.

**Family** — the reimbursement ledger (details below).

**Insights** — search across every expense you have ever entered (note, category,
person, account, amount), then: four headline numbers (spent, per day, busiest day,
biggest single expense), unexpected-spending analysis, income vs spending over six
months, where the money went by category, **day by day through the month** with your
average marked, **what changed against last month** per category, which account it
came out of, **how you paid**, **places you go back to** (from repeated notes), who
spent it, your **biggest single expenses**, and every month's history. ‹ › at the top
moves between months.

**Setup** — budget plan, accounts (with type: bank / credit card / cash), payment
methods, family members, backup and sync. Each category row has its own **×** to
delete it, and **⋯** to edit the amount, the repeat interval and the fixed-bill flag.
Typing in a budget box saves as you type: it no longer needs you to click away, and a
blank or a figure typed with a comma leaves the old value alone instead of silently
becoming zero.

To combine two categories, open one (⋯) and choose **Merge**. Every expense it holds
moves to the category you pick — in this month and every past one, including the plan
a closed month was closed with — the budgets are added together if you want, and you
can rename the result in the same step. Your totals do not change by a rupee, and
nothing lands in "Uncategorised". Deleting a category instead would strand its
expenses there, which is why Merge exists.

**Deleting anything leaves a tombstone**, so the next sync cannot hand it back from
the other device. That applies to categories, accounts, payment methods and family
members alike.

Full click-by-click install and sync instructions live in **[SETUP.md](SETUP.md)**.

---

## Family & property spending

Money you lay out for family is **not your spending**, so it never touches your
category budgets. It goes to its own ledger.

Log it under **Add → Paid for family**: amount, who it was for, which account.
When they pay you back — and they will round it off, ₹658 comes back as ₹600 or
₹700 — hit **Record money received** on the Family screen and enter what actually
arrived. The balance is always "paid out minus received", per person.

Because the amounts never match exactly, there is a **Settle up** button. It writes
the leftover difference off as a marked adjustment so the balance reads zero,
leaving the original entries untouched. If they overpay, the balance simply goes
negative ("extra") until the next thing you buy.

On the Month screen this shows as a separate strip — *Paid for family* and *Got
back* — and it is folded into **Left**, because it is real money in and out of
your pocket even though it isn't your budget.

---

## Accounts and payment methods

Every expense records **which account** it came from (SBI, Axis, PhonePe credit
card, Cash) and **how** you paid (PhonePe, GPay, Paytm, Card, Cash, Net banking).
Insights breaks spending down by account. Edit both lists in Setup — rename,
add or delete.

### Moving money between accounts

**Month → Accounts → Move money.** For a transfer between your own accounts, or cash
taken out at an ATM. One side goes down, the other goes up, and **the month's totals
do not move** — it is not spending, it is the same money in a different pocket.

This matters more than it sounds. Without it, every real transfer left one account
permanently high and the other permanently low, and no amount of correcting would
make them agree with the bank for long.

### Account balances

Tell the app once what each account held — **Month → Accounts → Starting balances**,
or per account in Setup — and it keeps them from there. Every month opens exactly
where the previous one closed, so there is nothing to re-enter.

Income lands in an account, expenses come out of one, and a card settlement moves
money from the bank to the card. **All accounts** at the top adds them up, with card
debt subtracted, so it reads as what you actually have.

If your bank app disagrees, tap the account → **Correct balance** and enter the real
figure. The difference is stored as a marked correction — it is not spending, and
nothing you already entered is altered.

### Credit card

**A card purchase is counted once.** Spending ₹100 on the card adds ₹100 to Spent and
₹100 to what the card owes; your bank balance does not move. Settling the card takes
₹100 out of the bank and clears the card — Spent does not change, because the purchase
was already counted when you made it. Nothing is double counted at any point.

Your card bills on the 17th and is due the 6th, but you clear it in full on the
31st — so the app tracks card spend by **calendar month**, matching how you
actually settle rather than the statement cycle. The Month screen shows what you
have run up on each card with a **Settle** button, and a banner nudges you in the
last three days of the month.

Settling records a **transfer, not an expense**: the individual purchases are
already counted, so marking the card paid does not change your Spent total. Bill
and due dates are stored per account (Setup → Accounts → ⋯) for the reminder.

### Carried forward

**A month opens holding whatever the last one left.** The headline figure is a
position, not an allowance: last month's leftover, plus anything that came in this
month, less what has gone out. It is the same number the Accounts panel shows,
because it *is* your accounts.

That is what makes the salary timing a non-question. **Record income on the day it
actually arrives.** If it lands on the 31st it belongs to that month; whatever is
left at midnight carries into the next one automatically. Nothing needs to be
back-dated or entered twice, and you should never record "last month's balance" as
income — carrying forward is exactly what the app already does.

The **Carried forward** row says what the previous month did with it: *"August
finished ₹37,831 up — you saved that much"*, or *"August ran ₹4,000 over what came
in"*. There is no separate savings pot to keep in your head; if money genuinely
leaves for a fixed deposit, make an FD account and **Move money** into it.

### Unexpected

A category with **no budget on purpose**. It never turns red and never counts as
over budget; it exists to be measured. Insights shows what it came to, its share of
the month, and whether it is above or below your usual — so you can judge what was
genuinely unavoidable and what was not. Flag any category this way with
**No budget — just track** in the category editor.

---

## Answers to what you asked

**"I add income once a month, then expenses one by one?"** — Income, yes: once a
month, and a banner reminds you on the 1st. Expenses, mostly yes, but **Log fixed
bills** collapses the five or six predictable ones into a single action, so in
practice you only hand-enter the variable things (vegetables, petrol, food).

**"Setup is the budget plan I can edit every month?"** — The plan is one shared
plan, not a per-month copy, so editing it changes what future months are measured
against. Closed months are protected: closing a month **saves a snapshot of the
plan with it**, so raising Rent from ₹18,000 to ₹25,000 today will never rewrite
what last month was judged against. Reopening a month keeps its snapshot.

---

## Getting it on your phone and laptop

Needs **HTTPS** for offline mode and home-screen install.

### Option A — Netlify Drop (fastest)
1. Go to <https://app.netlify.com/drop>, drag this folder onto the page.
2. Open the URL it gives you on both devices.
3. A free account lets you rename the site and keep it permanently.

### Option B — GitHub Pages
```bash
git init && git add . && git commit -m "Expense planner"
gh repo create expense-planner --private --source=. --push
```
Then **Settings → Pages → Source: main, / (root)**.

### Add to home screen
- **Android / Chrome**: ⋮ → *Add to Home screen* / *Install app*
- **iPhone / Safari**: Share → *Add to Home Screen*
- **Laptop / Chrome**: install icon in the address bar

### Running locally
```bash
python -m http.server 8000
```
Then <http://localhost:8000>. Opening `index.html` as a `file://` path will not work.

---

## Two people, one budget

The app is set up for one person, so Setup no longer asks who is using the device —
every expense is tagged to you automatically.

The two-person machinery is still in the data, dormant: per-person tags, the split
percentages and the **Between us** card all work the moment a second person exists.
Say the word and the Setup section comes back in one edit; nothing needs migrating.

**Between us** on the Family screen works out who has carried more than their
share this month, using the percentages in Setup (50/50 by default). **Settle**
records a payment between you — a transfer, so your monthly totals do not move.

Sync is an **entry-by-entry merge**, not last-file-wins: if you both add expenses
before syncing, both sets survive. A delete on one device stays deleted (tracked by
tombstone). The same entry edited on both keeps the more recent edit.

One catch worth knowing: Drive's app folder is **per Google account**, so if your
wife signs in with her own Gmail she gets a separate file and you would not see
each other's spending. Use one shared account for sync — ideally a new Gmail made
for this, so neither personal account is exposed. [SETUP.md](SETUP.md) walks through it.

## Sharing data between phone and laptop

**Signing into Chrome with the same Gmail on both devices does not do this.**
Chrome Sync covers bookmarks, passwords and history — deliberately not site
storage. Your expenses live in each browser separately. Two ways to bridge it:

### Manual — always available
**Setup → Backup (JSON)**, keep the file in Drive, **Restore** on the other device.
Fine if you enter on the phone and review on the laptop. Also how you move to a new phone.

### Google Drive sync — automatic, one-time setup
The app can keep a single private file in your Drive and sync both devices to it.
The file lives in the app's hidden `appDataFolder`: invisible in your normal Drive,
readable only by this app, and the permission grants access to **no other file you own**.

Set it up once, after deploying:

1. Go to <https://console.cloud.google.com/> and create a project (any name).
2. **APIs & Services → Library** → enable **Google Drive API**.
3. **APIs & Services → OAuth consent screen** → External → fill in app name and your
   email → add yourself under **Test users**. It does not need verification for personal use.
4. **APIs & Services → Credentials → Create credentials → OAuth client ID**
   → Application type **Web application**.
5. Under **Authorised JavaScript origins**, add your deployed URL exactly —
   e.g. `https://your-site.netlify.app` (no trailing slash, no path).
6. Copy the client ID (ends in `.apps.googleusercontent.com`).
7. In the app: **Setup → Google Drive sync** → paste it → **Sync now** → sign in.

Then hit **Sync now** on each device when you switch. If both sides changed since
the last sync, it stops and asks which copy to keep rather than guessing.

---

## Backups

Two different jobs, and it is worth knowing which is which.

**Sync** keeps your phone and laptop agreeing. It will happily agree on a mistake —
delete something by accident and the deletion syncs everywhere.

**The backup** is a frozen copy from *before* the mistake. Turn on **Setup → Keep a
backup file in Drive** and the app writes one file, `budget-backup.json`, into your
own Drive — replaced each time rather than piling up, refreshed automatically once a
day after a sync, or on demand with **Back up now**. **Restore from Drive** reads it
back after asking what it contains.

It is an ordinary file in your Drive: you can open it, download it, or email it to
yourself. The **Backup (JSON)** button still exists and still saves to the device —
use it when you want a copy that nothing automatic will ever touch.

The first time you switch the Drive backup on, Google asks for one extra permission:
`drive.file`, which lets the app create and edit **only the files it makes itself**.
It grants no access to anything else in your Drive. Accept it on the Google screen.
If your OAuth consent screen lists scopes explicitly, add
`https://www.googleapis.com/auth/drive.file` alongside the `drive.appdata` one.

---

## Your data

Stored in the browser on each device, plus Drive if you enable sync. Nothing goes
anywhere else. Clearing site data deletes the local copy — so take backups, or
turn on Drive sync.

**Export CSV** gives every income, expense, family payment and repayment as rows
for Excel or Sheets.

---

## Files

| File | Purpose |
|---|---|
| `index.html` | All five screens |
| `styles.css` | Styling, light + dark, mobile + desktop |
| `app.js` | State, budgets, months, family ledger, backup |
| `charts.js` | The Insights charts (inline SVG, no libraries) |
| `drive.js` | Optional Google Drive sync |
| `sw.js` | Service worker — offline caching |
| `manifest.webmanifest`, `icons/` | Home-screen install |

Chart colours are validated for colour-blind separation and contrast against both
the light and dark card surfaces; the light-mode green sits just under the 3:1
contrast gate, which is why every bar carries a printed value label.

After changing any file on a deployed copy, bump `CACHE` in `sw.js`
(`ebp-v2` → `ebp-v3`) so phones pick up the new version instead of the cached one.
