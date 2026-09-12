# Setup — laptop, mobile, and sharing with your wife

Follow this once. Total time about 25 minutes, most of it waiting on Google.

---

# Part 1 — Put the app online (laptop, 5 min)

You cannot just open `index.html` from the folder — service workers and install
need real HTTPS. Host it once and both devices use the same link.

1. On your laptop, open <https://app.netlify.com/drop>
2. Open the folder `D:\Claude learning\Expense and budget planner` in File Explorer.
3. Drag **the folder itself** onto the Netlify page. Wait for the upload.
4. You get a URL like `https://calm-otter-12ab34.netlify.app`. **Copy it.**
5. *(Recommended)* Click **Sign up** and log in with Google. Free. Without an account
   the site can be reclaimed after a while; with one it stays and you get a
   proper name via **Site settings → Change site name** — e.g.
   `gokul-budget.netlify.app`.

> Later, when you change any file: bump `CACHE = 'ebp-v8'` in `sw.js` to `ebp-v9`,
> then drag the folder onto Netlify Drop again (or **Deploys → drag and drop**).
> Without the bump, phones keep serving the cached old version.

**Test it:** open the URL on your laptop. You should see August 2026 and your categories.

---

# Part 2 — Install on your laptop (1 min)

1. Open the URL in Chrome.
2. In the address bar, click the **install icon** (⊞ or a monitor with an arrow),
   or **⋮ → Cast, save and share → Install page as app**.
3. It opens in its own window with no address bar, and gets a Start-menu entry.

---

# Part 3 — Install on your phone (2 min)

**Android / Chrome**
1. Open the same URL.
2. **⋮ → Add to Home screen** (may say *Install app*) → **Install**.
3. Open it from the home-screen icon, not the browser.

**iPhone / Safari** (must be Safari, not Chrome)
1. Open the URL.
2. **Share** button → scroll → **Add to Home Screen** → **Add**.

Do this on your wife's phone too.

**Test it:** turn on aeroplane mode and open the icon. It should still work — that's
the offline cache doing its job.

---

# Part 4 — Turn on Google Drive sync (laptop, 15 min, once)

Without this, each device keeps its own separate data. This step makes all three
devices share one file in Drive.

### 4a. Create the Google project

1. Go to <https://console.cloud.google.com/> and sign in.
2. Top bar, project dropdown → **New Project**. Name it `Budget App` → **Create**.
3. Wait for it to switch to that project (check the top bar).

### 4b. Enable the Drive API

1. Left menu → **APIs & Services → Library**.
2. Search **Google Drive API** → click it → **Enable**.

### 4c. Consent screen

Google has two versions of this screen depending on the project. Use whichever you see.

**New layout — "Google Auth Platform"** (most projects now)

1. Go straight to <https://console.cloud.google.com/auth/audience>
   — check the project name in the top bar first.
2. If it asks you to configure: App name `Budget`, your email as support contact,
   Audience **External**, your email as developer contact → **Create**.
3. On the **Audience** page, publishing status stays **Testing**.
4. Scroll to **Test users** → **+ Add users** → type **your Gmail**, and your wife's
   (or the shared budget account) → **Save**.

**Old layout — "OAuth consent screen"**

1. **APIs & Services → OAuth consent screen**.
2. User type **External** → **Create**.
3. App name `Budget`, your email for support and developer contact → **Save and continue**.
4. **Scopes** → skip → **Save and continue**.
5. **Test users** → **+ Add users** → add every Gmail that will use the app → **Save and continue**.

> **This is the step that bites.** Every Google account that signs in must be listed
> as a test user — including your own. Miss it and you get
> *"Access blocked: … has not completed the Google verification process — Error 403:
> access_denied"*. Leave the app in **Testing**; it never needs Google verification
> for personal use.

### 4d. Create the client ID

1. **APIs & Services → Credentials → + Create credentials → OAuth client ID**.
2. Application type: **Web application**. Name: `Budget web`.
3. Under **Authorised JavaScript origins** → **+ Add URI** → paste your Netlify URL
   **exactly**, e.g. `https://strong-baklava-10455f.netlify.app`
   - no trailing slash
   - no `/index.html`
   - `https://` not `http://`
4. **Create**. Copy the **Client ID** (ends `.apps.googleusercontent.com`).

### 4e. Paste it into the app

1. Open the app → **Setup → Google Drive sync** → paste the client ID → **Save client ID**.
2. Tap **Sync now** → a Google popup appears → choose your account.
3. You will see **"Google hasn't verified this app"** — expected, because it is in
   Testing. Click **Advanced → Go to Budget (unsafe)** → **Continue**. It is your own
   app; the warning only means Google has not reviewed it.
4. You should get **"Uploaded to Drive"**.

### 4f. Repeat on the other devices

On your phone and your wife's phone: **Setup → Google Drive sync** → paste the
**same client ID** → **Sync now** → sign in with the **same Google account**.

**Do not retype the client ID on a phone.** It is 70-odd characters and a single
missing one gives *"The OAuth client was not found. Error 401: invalid_client"*.
Two reliable ways to move it:

*Easiest — carry it in a backup file*

1. On the laptop: **Setup → Backup (JSON)**.
2. Send the file to the phone. **Google Drive is the reliable route** — WhatsApp
   and some mail apps rename or wrap `.json` attachments. Save it to the phone's
   own storage (Downloads) before picking it.
3. On the phone: **Setup → Restore** → pick the file from **Downloads**, not from
   inside the chat app.
4. The client ID comes across with it, already correct. Then **Sync now**.
5. That is it — a restore brings every month, category and account across exactly
   as they were.

*Or paste it*

Email/WhatsApp yourself just the client ID, then long-press → Paste into the field.
Do not type it by hand, and do not let autocorrect capitalise it. The app strips
stray spaces, quotes and line breaks automatically and refuses anything that is
clearly not a client ID, so a bad paste is caught before Google sees it.

**Test it:** add an expense on your phone → **Sync now**. On the laptop → **Sync now**.
It should appear.

**"Not a budget backup file" when restoring?** The app now tells you what it actually
got — the CSV export, the manifest, a saved web page, or unrelated JSON. Whatever it
names, the file you want is the one called `budget-backup-YYYY-MM-DD.json`. Two things
that cause it:

- **You picked the CSV.** Both downloads land in the same folder; the CSV is for Excel,
  the JSON is the backup.
- **The chat app wrapped the file.** Save the attachment to **Downloads** first, then
  pick it from the file browser rather than from inside the chat.

### 4g. If sign-in fails

**"Access blocked: … has not completed the Google verification process"**
**"Error 403: access_denied"**

The account you picked is not on the Test users list. This is the most common
stumble, and it is a one-minute fix:

1. Open <https://console.cloud.google.com/auth/audience>
   (older projects: **APIs & Services → OAuth consent screen**).
2. Confirm the **project name in the top bar** matches the project where you made
   the client ID. Wrong project is the second most common cause.
3. **Test users → + Add users** → add the exact address shown in the error
   (e.g. `neyveli.gokulakrishnan@gmail.com`) → **Save**.
4. Add every other account that will sign in — your wife's, or the shared budget account.
5. Back in the app, reload the page, then **Sync now** again and pick that account.

Other errors and what they mean:

| Error | Cause | Fix |
|---|---|---|
| **`invalid_client`** — "The OAuth client was not found. Error 401" | Google does not recognise the ID at all: characters lost in a paste, or the client was deleted | **Setup → Change ID** and re-paste from **Credentials**. Use the backup-file trick above rather than typing on a phone |
| `redirect_uri_mismatch` / `origin_mismatch` | The site URL is not an authorised origin | Add your exact Netlify URL under **Credentials → your client → Authorised JavaScript origins**, no trailing slash |
| `unauthorized_client` | ID exists but not allowed from this URL | Same fix as origin mismatch |
| `access_denied` | Account is not a Test user | See above |
| Popup closes instantly | Browser blocked it | Allow popups for the site, then retry |
| Worked before, now asks again | Testing-mode tokens are short-lived | Just sign in again; nothing is lost |

**How to tell these apart:** `access_denied` means the *account* is wrong,
`invalid_client` means the *ID* is wrong, and `origin_mismatch` means the *URL* is
wrong. The app now names which one it is instead of guessing.

The Setup screen also prints the tail of the client ID it is using
(`…apps.googleusercontent.com`). Compare that between laptop and phone — if the two
differ, that is your bug.

> If you rename the Netlify site later, the old URL stops matching. Add the new URL
> to **Authorised JavaScript origins** as well.

---

# Part 5 — Two people, one budget

### Tell each device who is using it

The app is set up for a single person, so there is nothing to choose here.
(✎ next to each), and add more with **+ Add**.

Every expense that device records is silently tagged with that person. No extra tap
when adding. Insights then shows a **Who spent it** chart with the split, and the
Month totals are the two of you combined — which is what you wanted.

### Which Google account should sync?

This is the one real decision. Drive sync stores the file in a hidden per-app,
**per-account** folder. So:

| Approach | Result |
|---|---|
| She signs in with **her own** Gmail | ✗ She gets her **own separate file**. You would not see each other's spending. |
| You both sign in with **your** Gmail | ✓ Works — but she is signed into your Google account on her phone |
| You both sign in with a **new shared Gmail** made for this | ✓ **Recommended** — works, and neither personal account is exposed |

**Recommended:** create one new Google account, e.g. `gokulfamily.budget@gmail.com`.
Add it as a Test user in step 10, and use only that account at step 17/20 on all
three devices. Nobody's personal Gmail is shared, and everyone syncs to one file.

### The habit that makes it work

**Sync now** when you pick up a device, and again after you finish adding. The merge
is entry-by-entry: if you both add expenses before syncing, both sets are kept and
combined — nothing is overwritten. Deleting on one device stays deleted after the
other syncs. Editing the *same* entry on both devices keeps the more recent edit.

If she has no internet, entries still save on her phone and go up on the next sync.

---

# Part 6 — Credit card

Your card bills on the **17th** and is due the **6th**, but you clear the whole
balance on the **31st**. The app follows how you actually work: it tracks card
spending by **calendar month**, so the figure on screen is what you owe for that
month, not a 17th-to-16th statement.

- The **Month** screen shows a card row: what you've run up, and a **Settle** button.
- Settling records a **transfer**, not a new expense — the individual purchases were
  already counted, so your Spent total does not change. It just marks the card clear.
- In the last 3 days of the month, a banner reminds you if anything is outstanding.
- Statement/due dates are stored on the account (**Setup → Accounts → ⋯**) and shown
  for reference. Change them there if the bank changes them.

If you ever stop clearing in full, tell me — carrying a balance needs different
handling (interest, and the bill stops matching the month).

---

# Part 7a — Savings, and running out of money

There is no per-category rollover: unspent grocery money does not become next
month's grocery money, because that hides overspending. Instead the **whole**
leftover from each **closed** month goes into one **Savings** pot on the Month
screen.

When a month runs over, the Savings row spells it out — "This month is ₹8,000
over — that comes out of savings, leaving ₹17,000". That is the out-of-money
cushion you asked for.

**Adjust** records money moving for a reason the app cannot see: put it into an FD,
or take a lump out. Open months never count toward savings — only closed ones, so
close each month on the 31st and the number stays honest.

---

# Part 7b — Unexpected spending

There is a category called **Unexpected** with **no budget**, deliberately. It
never goes red and never counts as over budget. Log anything unplanned there —
a car battery, a hospital run, a gift.

Insights then shows what it added up to, what share of the month it was, and
whether that is above or below your usual. That comparison is what tells you what
was genuinely unavoidable versus what was just loose spending.

You can mark any category the same way: **Setup → category → ⋯ → No budget — just track**.

---

# Part 8 — Bills fund

EB (₹1,500 every 2 months) and Wifi (₹3,500 every 3 months) average **₹1,917/month**.
The fund is bookkeeping over money already sitting in your account:

- **Add** on the Bills fund row each month puts the target aside.
- When an EB or Wifi bill is actually paid, the fund balance drops automatically.
- A positive balance means the next bill is already covered. Negative means it isn't.

---

# Quick reference

| I want to… | Where |
|---|---|
| Log a normal expense | Add → My expense |
| Log something for family | Add → Paid for family |
| Record family paying you back | Family → Record money received |
| Kill a leftover ₹58 difference | Family → Settle up |
| Enter Rent, SIP, OTT, wifi at once | Month → Log fixed bills |
| Clear the credit card | Month → card row → Settle |
| Set money aside for EB/wifi | Month → Bills fund → Add |
| Change a budget | Setup → the number next to the category |
| Push/pull between devices | Setup → Sync now |
| Get everything into Excel | Setup → Export CSV |
| Move to a new phone | Setup → Backup, then Restore on the new one |
| Log something unplanned | Add → category **Unexpected** (no budget, just tracked) |
| See who owes whom this month | Family → Between us |
| Find an old expense | Insights → search box at the top |
| Check the savings pot | Month → Savings row |

---

## Turning on the Drive backup

1. **Setup → Keep a backup file in Drive** → tick it.
2. Google asks for one more permission the first time — **"See, edit, create and
   delete only the specific Google Drive files you use with this app"**. Accept it.
   This is `drive.file`; it reaches only the files this app creates, nothing else.
3. If your consent screen lists scopes by hand (Google Auth Platform → Data access),
   add `https://www.googleapis.com/auth/drive.file` next to the `drive.appdata` one,
   then try again.
4. A file called **budget-backup.json** appears in your Drive. It is replaced each
   time, never duplicated, and refreshed once a day after a sync.
5. **Restore from Drive** in the same panel reads it back if you ever need it.

If the permission is refused, syncing carries on exactly as before — only the backup
file is skipped.
