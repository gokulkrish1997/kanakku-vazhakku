# கணக்கு வழக்கு

**Kanakku Vazhakku** — plan a month, track what you spend, and find out at the end where it actually went.

👉 **[Open the app](https://gokulkrish1997.github.io/kanakku-vazhakku/)** — nothing to install, nothing to sign up for.

Your data never leaves your device unless you connect your own Google Drive, or choose to use the optional assistant with your own Anthropic key. There is no server.

<p align="center">
  <img src="screenshots/month.png" width="30%" alt="The month view">
  <img src="screenshots/review.png" width="30%" alt="The month-end review">
  <img src="screenshots/setup.png" width="30%" alt="First-run setup">
</p>

---

## Why this exists

I tracked my spending in a spreadsheet for years and it never once changed how I spent. A list of numbers tells you what happened. It doesn't tell you what to do differently.

So I built this, and used it myself for a month. The month it broke was the month it taught me something.

My salary arrives on the last working day. On 31 August the money landed, I recorded it as August income, and the app told me I had spent almost nothing all month and had a huge surplus. Then September opened at zero — as if the money sitting in my bank didn't exist. Every app I had used did this. **They all assume a month starts from nothing.**

It doesn't. A month starts holding whatever the last one left. Once I rebuilt this around that single idea the confusion disappeared, and so did the question of whether to record the salary on the 31st or the 1st. Record it when it arrives. What is left over moves forward on its own.

## The one idea

> **Your money doesn't reset on the 1st.**

The big number on the month screen is not an allowance. It is **what your accounts actually hold** — the same figure your bank app shows. It opens each month with what the last one left, and the line underneath spells it out:

> ₹81,400 carried in · ₹60,000 came in · ₹46,200 gone

There is no "savings" category, on purpose. Money you do not spend simply carries into next month. **That carry is the saving.** You never have to move it anywhere or remember to set it aside. If you do keep a separate savings account, mark it as **Saving**: it is left out of what you have to spend, shown on its own, and money moved into it still counts as saved.

## What you get

**Setup that doesn't start with a blank page.** Most people cannot answer "what is your grocery budget?" on day one. Nearly everyone can say what they earn, what is already committed, how many people eat at home, and whether the place is expensive. Answer those four and you get a draft month you can edit. Or skip it and write your own categories — the app does not mind.

**Adding an expense takes about five seconds.** Amount, category, account, done. Notes autocomplete from what you have typed before, so the second visit to the same shop is two taps.

**Accounts that match reality.** Banks, cash, credit cards, savings. Move money between them. Credit card purchases count once, when you buy — settling the card is a transfer, not a second expense, and a refund on the card cuts what you owe. When your bank app disagrees with this one, you record the difference as a correction rather than quietly bending the entries that produced it. Tap any line in an account's history to open it, change it or delete it — deletes can be undone for a few seconds.

**A plan for each month.** Budgets change over time, and last month's report should not change with them. A change in Setup applies from the month on screen onward; earlier months keep the plan they had. A category can be a one-off for a single month, and removing one keeps it — and its spending — in the months that used it.

**It notices the same expense entered twice.** Same amount, same day, same category: it asks before adding it again.

**A month-end review that says something.** This is the part meant to change behaviour:

> **August 2026 left you ₹13,800 better off**
>
> Where you went over: Groceries +₹11,700, Transport & fuel +₹3,400
>
> **₹4,200 was unplanned** — money that did not belong to any category you set. Some months that is bad luck. If it happens every month, it is a category you have not named yet.

**A budget that corrects itself.** After two complete months the app compares your budget with what you actually spend, and offers to fix it:

> ☑ **Eating out** ₹4,000 → **₹1,100**
> *Never close to ₹4,000 in 3 of 3 months. Dropping it frees ₹2,900 to save.*
>
> ☑ **Groceries** ₹5,000 → **₹7,500**
> *Over in 3 of the last 3 months. ₹7,500 is nearer what it actually costs.*

Tick the ones you accept; the new figures apply from the next month on, never to months already behind you. It counts only *complete* months, so a half-finished one cannot drag the figures down, and a category has to miss in two months out of three before anything moves — one bad week is not a verdict.

**The whole year at a glance.** Insights → Year shows twelve months at once — what came in, what went, what was kept — and every category against its budget month by month, so a habit shows up as a run of dots. January to December, or April to March if you think in financial years.

**An optional assistant.** Ask about your own money in plain words — “how much did I spend eating out since June?”, “where can I save?” — or hand it a bill photo or a bank statement and it fills in the entries. **Nothing is saved until you approve it**, row by row. It uses your own Anthropic API key, which stays in your browser and is never synced or backed up; the questions, attachments and the figures needed to answer go to Anthropic, and the app shows roughly what each answer cost. Leave the key out and the assistant simply is not there.

**Works offline.** Fully. On a train, on a plane, in a basement. Once installed it is a real app, not a page that needs the network.

## Your money data is yours

- Everything is stored **in your browser, on your device**.
- There is **no server**. No account, no sign-up, no analytics, no tracking, no ads.
- I cannot see your data. Nobody can. There is nowhere for it to go.
- The assistant is off unless you add your own Anthropic key. When you use it, your question and the figures needed to answer it go straight from your browser to Anthropic — not through me.
- Connect Google Drive and the file goes into **your** Drive, in your account, under a permission that only lets this app touch the one file it created.

The trade-off is honest: if you clear your browser data and have no backup, it is gone. So take a backup, or connect Drive.

## Install it on your phone

It is a website that becomes an app.

- **Android / Chrome** — open the link, then ⋮ → **Add to Home screen**
- **iPhone** — open the link **in Safari**, then Share → **Add to Home Screen** (Chrome on iOS cannot do this)
- **Windows / Mac** — open in Chrome or Edge and click the install icon in the address bar

You get an icon, a full screen with no browser chrome, and offline use.

## Keeping it safe

**Backup (JSON)** in Setup downloads a file. Keep it wherever you keep things; it restores everything.

**CSV export** lists every entry — expenses, income, transfers, card payments, corrections — so it can be checked line by line against a bank statement.

**Google Drive sync** is optional and takes about ten minutes to set up once. It keeps one file in your own Drive, and it lets you use the same data on your phone and your laptop — merging both rather than letting one overwrite the other. See **[SETUP.md](SETUP.md)**.

## Running it yourself

There is no build step. It is HTML, CSS and JavaScript, with no dependencies and no framework. (The optional assistant loads Anthropic's SDK from a CDN, and only when it is used.)

```bash
git clone https://github.com/gokulkrish1997/kanakku-vazhakku.git
cd kanakku-vazhakku
python -m http.server 8899
```

Then open `http://localhost:8899`. Opening `index.html` directly will not work — service workers need a real server.

## Feedback

Found a bug, or something confusing? **[Open an issue](https://github.com/gokulkrish1997/kanakku-vazhakku/issues)**. Tell me what you expected and what happened instead. I read all of them.

## Licence

Free to use. Not free to copy — see **[LICENSE](LICENSE)**. The source is published so you can check what it does with your money, which seemed more useful than asking you to take my word for it.
