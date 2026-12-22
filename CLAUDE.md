# கணக்கு வழக்கு — working notes

An offline-first PWA for planning a month and tracking what gets spent. Public
version of an app the author built for himself and used for a month; the private
build lives in a separate folder and is not this repo.

## Shape of the thing

No build step, no dependencies, no framework. Open `index.html` on a server and
that is the app.

```
index.html     markup for all five sections
app.js         the whole application (~5,500 lines)
agent.js       optional assistant: Claude with the user's own API key
styles.css     Console design system
charts.js      inline SVG charts, no library
drive.js       optional Google Drive sync
sw.js          app-shell cache — bump CACHE on every deploy
```

State is one object in `localStorage` under `ebp.state.v1`, versioned by `SCHEMA`
and normalised by `migrate()` on every load.

## Rules that are not up for renegotiation

**A month opens holding what the last one closed with.** This is the idea the app
exists for. The headline figure is an account position, never an allowance, and it
always equals what the Accounts panel shows. There is no savings category on
purpose — unspent money carries forward, and that carry *is* the saving. If a
change would make a month start from zero, the change is wrong.

**Ask before adding functionality.** The author's standing instruction: new charts,
tables or features get confirmed before they are built. Fixing what exists does not
need permission; inventing does.

**A budget plan belongs to a month.** A category may start (`from`) and stop
(`until`), and its amount may change from a month on (`amounts`). Read budgets
through `budgetsIn`, `amountIn` and `plannedFor`, and change them with
`setAmountFrom` — never assign `b.amount` for a live plan, or every earlier
month changes with it. Repeat cycles (`everyMonths`) are not per month: leave
them alone when applying a plan wholesale.

**The assistant proposes, the user approves.** It reads through `window.BPData`
and can only change anything through `window.BPWrite`, called from an approval
card. Its key lives under `kv.ai`, outside the app state, so sync, backup and
CSV never carry it.

**Ids are derived from names** (`slugId`), never random. Two devices that both
start fresh and then sync have to agree that their "Groceries" is the same
Groceries. Random ids gave two of everything.

**Deletes write tombstones.** `state.deleted` is why a deleted category stays
deleted after a merge instead of being resurrected by the other device.

**Sync merges, it does not overwrite.** Entry-level union by id, newer `ts` wins,
tombstones respected. This is the most dangerous code in the app — treat it that
way.

## Design

Console: committed to dark, this palette is the design and not a mode of it.
Tone rather than borders — panels separate by a shift in darkness, nothing is a
card floating on a page. One warm metal (copper `--accent`) carries every
interactive state; jade is money in, coral is money out; nothing else is coloured.
Figures are tabular monospace with the currency mark shrunk and dimmed, so money
lines up down the page. Five full screens, each filling the viewport.

Tokens live at the top of `styles.css`. Use them; do not introduce new colours.

## Things that have already gone wrong

**`.modal input` styles every field full-width and sets `appearance: none`.** A
checkbox inside a modal will render 336px wide and then, once sized, paint nothing
at all. Both have to be handed back explicitly (see `.rv-adv input[type=checkbox]`).

**A flex item's default `min-width` is its content width.** `flex: 0 0 104px` on
an `<input>` loses to its intrinsic size and eats the field next to it. Set
`min-width: 0`.

**`[hidden]` loses to any class that sets `display`.** There is a global
`[hidden] { display: none !important }` for this reason.

**Headless Chrome lays out wider than `--window-size` and crops the PNG.** A
screenshot that looks broken is not evidence. Measure geometry in the page before
changing any CSS — this has caused more wasted work than any real bug.

## Testing

Headless Chrome driving the real app in an iframe on `localhost`, asserting on the
DOM and on `localStorage`. Harnesses seed a state, drive the UI, and print results
into the page for `--dump-dom` to read.

Watch for the iframe firing `load` twice (`about:blank` first) — unguarded, every
check runs twice against the previous page and the results contradict each other.

## Licence

All rights reserved. The source is published so people can verify what the app
does with their money; it is not an invitation to copy it. Do not add an
open-source licence file or licence headers.
