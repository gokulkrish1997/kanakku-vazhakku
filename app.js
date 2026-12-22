/* ============================================================
   Expense & Budget Planner — offline-first PWA
   State lives in localStorage under STORE_KEY; optional Drive sync.
   ============================================================ */
(function () {
'use strict';

const STORE_KEY = 'ebp.state.v1';
const SCHEMA = 2;

/* ---------------- helpers ---------------- */
const $  = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => Array.prototype.slice.call((root || document).querySelectorAll(sel));

/* Currency and locale are the user's, not the author's. These are rebuilt
   by setCurrency() once state is loaded; the defaults only cover the
   moment before that. */
let CUR = { code: 'INR', locale: 'en-IN' };
let money, moneyExact, curSym;
function buildFormatters() {
  const opt = { style: 'currency', currency: CUR.code };
  try {
    money = new Intl.NumberFormat(CUR.locale, Object.assign({ maximumFractionDigits: 0 }, opt));
    moneyExact = new Intl.NumberFormat(CUR.locale,
      Object.assign({ minimumFractionDigits: 0, maximumFractionDigits: 2 }, opt));
  } catch (e) {
    // an unknown code would throw on every render — fall back rather than break
    CUR = { code: 'INR', locale: 'en-IN' };
    money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
    moneyExact = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 });
  }
  const part = money.formatToParts(1).filter(x => x.type === 'currency')[0];
  curSym = part ? part.value : CUR.code;
}
buildFormatters();
function setCurrency(code, locale) {
  CUR = { code: code || 'INR', locale: locale || 'en-IN' };
  buildFormatters();
}
const fmt  = n => money.format(Math.round(n || 0));
const fmtx = n => moneyExact.format(n || 0);
/* the currency mark is a unit, not part of the number — split so it can be
   set smaller and quieter, which is what makes columns of money line up */
const rs = s => String(s).split(curSym).join('<span class="rs">' + curSym + '</span>');
const fmtH  = n => rs(fmt(n));
const fmtxH = n => rs(fmtx(n));

const esc = s => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad2 = n => (n < 10 ? '0' : '') + n;
const todayStr = () => dateStr(new Date());
function dateStr(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function monthKeyOf(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1); }
function monthKeyFromDateStr(s) { return String(s).slice(0, 7); }
function parseMonth(key) { const p = key.split('-'); return new Date(+p[0], +p[1] - 1, 1); }
function monthShift(key, n) { const d = parseMonth(key); d.setMonth(d.getMonth() + n); return monthKeyOf(d); }
function monthDiff(a, b) {
  const A = parseMonth(a), B = parseMonth(b);
  return (B.getFullYear() - A.getFullYear()) * 12 + (B.getMonth() - A.getMonth());
}
function daysInMonth(key) { const d = parseMonth(key); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); }
function monthLabel(key, long) {
  const d = parseMonth(key);
  return d.toLocaleDateString(CUR.locale, { month: long ? 'long' : 'short', year: 'numeric' });
}
function monthShortLabel(key) {
  const d = parseMonth(key);
  return d.toLocaleDateString(CUR.locale, { month: 'short' });
}
function dayLabel(s) {
  const p = String(s).split('-');
  const d = new Date(+p[0], +p[1] - 1, +p[2]);
  return d.toLocaleDateString(CUR.locale, { weekday: 'short', day: 'numeric', month: 'short' });
}
/* inside a month's own table the month is a given — weekday and date carry it,
   and the weekday is what tells a Sunday market run from a Tuesday one */
function shortDay(s) {
  const p = String(s).split('-');
  const d = new Date(+p[0], +p[1] - 1, +p[2]);
  return d.toLocaleDateString(CUR.locale, { weekday: 'short' }) + ' ' + (+p[2]);
}

/* ---------------- ids ----------------
   Ids are derived from the name, not random. Two devices that both start
   fresh then sync must agree that their "Groceries" is the same
   Groceries — with random ids the merge saw two of everything. */
const slugId = (prefix, name) =>
  prefix + ':' + String(name).toLowerCase().replace(/[^a-z0-9]+/g, '');

/* ---------------- starter data ----------------
   None of this is applied on its own. A fresh install starts genuinely
   empty and first-run setup fills it: either suggestBudgets() drafts a
   plan from what the user tells us, or they pick a pack to edit, or they
   start blank and name every category themselves. */

/* Weights are shares of what is left AFTER fixed commitments, not shares
   of income. `people` and `city` say how each share shifts for a bigger
   household or a costlier place — they move the mix, not the total, since
   the total is already decided by what someone earns and owes. */
const CAT_LIBRARY = [
  { name: 'Groceries',           w: 26, people: 0.55, city: [1.00, 0.98, 0.95], simple: true },
  { name: 'Eating out',          w: 13, people: 0.20, city: [1.18, 0.95, 0.78], simple: true },
  { name: 'Transport & fuel',    w: 14, people: 0.25, city: [1.15, 0.96, 0.85], simple: true },
  { name: 'Electricity & gas',   w: 10, people: 0.35, city: [1.05, 1.00, 0.95], simple: true },
  { name: 'Phone & internet',    w:  6, people: 0.20, city: [1.05, 1.00, 0.95] },
  { name: 'Health & medicine',   w:  7, people: 0.50, city: [1.05, 1.00, 0.95] },
  { name: 'Clothes & shopping',  w:  9, people: 0.35, city: [1.10, 0.97, 0.85] },
  { name: 'Household & repairs', w:  6, people: 0.35, city: [1.05, 1.00, 0.95] },
  { name: 'Personal care',       w:  5, people: 0.40, city: [1.05, 1.00, 0.95] },
  { name: 'Subscriptions',       w:  3, people: 0.10, city: [1.00, 1.00, 1.00] }
];

const CITY_TIERS = [
  { id: 'metro', name: 'Big city',        note: 'Rent and daily costs run high', i: 0 },
  { id: 'city',  name: 'Mid-size city',   note: 'Somewhere in between', i: 1 },
  { id: 'town',  name: 'Town or village', note: 'Lower rents, cheaper day to day', i: 2 }
];

/* round to a figure a person would actually write down */
function roundMoney(n) {
  if (!(n > 0)) return 0;
  const step = n >= 5000 ? 500 : n >= 1000 ? 100 : n >= 300 ? 50 : 10;
  return Math.max(step, Math.round(n / step) * step);
}

const mkCat = (name, amount, anchor, fixed) => ({
  id: slugId('cat', name), name: String(name).trim(),
  amount: Math.max(0, Math.round(amount) || 0),
  everyMonths: 1, anchor: anchor, fixed: !!fixed, track: false
});

/* no budget on purpose — it exists to be measured, not to be met */
const trackingBucket = anchor => ({
  id: slugId('cat', 'Unexpected'), name: 'Unexpected', amount: 0,
  everyMonths: 1, anchor: anchor, fixed: false, track: true
});

/* Turn "I earn this, I owe these, we are this many, we live here" into a
   first draft of a month. A draft on purpose: reviewBudgets() corrects it
   later from what actually happened, which beats any table of averages. */
function suggestBudgets(opts, anchor) {
  const income = Math.max(0, Number(opts.income) || 0);
  const household = Math.min(12, Math.max(1, parseInt(opts.household, 10) || 1));
  const tier = CITY_TIERS.filter(t => t.id === opts.city)[0] || CITY_TIERS[1];

  const commitments = (opts.commitments || [])
    .filter(c => c && String(c.name || '').trim() && Number(c.amount) > 0)
    .map(c => ({ name: String(c.name).trim(), amount: Math.round(Number(c.amount)) }));
  const fixedTotal = commitments.reduce((t, c) => t + c.amount, 0);

  const left = Math.max(0, income - fixedTotal);
  const share = income > 0 ? left / income : 0;

  /* Hold back a slice as the saving rather than planning every rupee. There
     is no savings category on purpose — money not spent simply carries into
     next month, and that carry IS the saving.

     The slice shrinks as commitments grow, and reaches zero when they have
     eaten the month: telling somebody with ₹4,000 left to save a fifth of it
     is advice they cannot take, and pretending otherwise is how budgets get
     abandoned in week two. */
  const saveRate = share >= 0.45 ? 0.22 : share >= 0.30 ? 0.15 : share >= 0.20 ? 0.08 : 0;
  const spendable = left * (1 - saveRate);

  const pf = 1 + 0.5 * (household - 1);   // a second person costs about half a first
  const rows = CAT_LIBRARY.map(c => ({
    name: c.name, weight: c.w * (1 + c.people * (pf - 1)) * c.city[tier.i]
  }));
  const totalWeight = rows.reduce((t, r) => t + r.weight, 0) || 1;

  const budgets = commitments.map(c => mkCat(c.name, c.amount, anchor, true));
  rows.forEach(r => budgets.push(mkCat(r.name, roundMoney(spendable * r.weight / totalWeight), anchor)));
  budgets.push(trackingBucket(anchor));

  const planned = budgets.reduce((t, b) => t + b.amount, 0);

  /* Below a fifth left over, no arrangement of these numbers is comfortable.
     Say so plainly instead of handing back a tidy table that quietly gives
     three people ₹900 of groceries. */
  const tight = income > 0 && share < 0.20;

  return {
    budgets: budgets,
    income: income,
    commitments: fixedTotal,
    left: left,
    planned: planned,
    saving: income - planned,      // negative means the plan does not fit
    tight: tight,
    tier: tier, household: household
  };
}

/* the hand-built route: a list to edit rather than a plan to accept */
function starterPack(which, anchor) {
  if (which === 'blank') return [trackingBucket(anchor)];
  const pick = which === 'simple' ? CAT_LIBRARY.filter(c => c.simple) : CAT_LIBRARY;
  const list = pick.map(c => mkCat(c.name, 0, anchor));
  list.push(trackingBucket(anchor));
  return list;
}

/* Paying habits are regional. Offer what fits, let them delete the rest. */
function starterMethods(code) {
  const base = ['Cash', 'Card', 'Bank transfer'];
  const extra = code === 'INR' ? ['UPI', 'Net banking'] : ['Direct debit'];
  return base.concat(extra).map(n => ({ id: slugId('met', n), name: n }));
}

const CURRENCIES = [
  { code: 'INR', locale: 'en-IN', name: 'Indian rupee' },
  { code: 'USD', locale: 'en-US', name: 'US dollar' },
  { code: 'EUR', locale: 'de-DE', name: 'Euro' },
  { code: 'GBP', locale: 'en-GB', name: 'British pound' },
  { code: 'AED', locale: 'en-AE', name: 'UAE dirham' },
  { code: 'SGD', locale: 'en-SG', name: 'Singapore dollar' },
  { code: 'AUD', locale: 'en-AU', name: 'Australian dollar' },
  { code: 'CAD', locale: 'en-CA', name: 'Canadian dollar' },
  { code: 'MYR', locale: 'en-MY', name: 'Malaysian ringgit' },
  { code: 'LKR', locale: 'en-LK', name: 'Sri Lankan rupee' }
];

/* A fresh install owns nothing and knows nothing. `setup.done` is what
   stands between this and the app: until it is true, the wizard runs. The
   lone person in `people` keeps the split code honest without asking
   anybody to name their household on day one. */
function defaultState() {
  const me = { id: slugId('who', 'Me'), name: 'Me', share: 100 };
  return {
    v: SCHEMA,
    setup: { done: false, city: '', household: 1, income: 0, commitments: [] },
    currency: { code: 'INR', locale: 'en-IN' },
    modules: { lending: false, split: false },
    defaultIncome: 0,
    yearStart: 1,                  // Insights → Year: 1 = Jan–Dec, 4 = Apr–Mar
    lastBackup: null,
    updatedAt: new Date().toISOString(),
    dismissed: {},
    budgets: [],
    accounts: [],
    methods: [],
    parties: [],
    people: [me],
    me: me.id,
    savingsAdjust: [],             // money moved in/out of savings outside the app
    deleted: {},                   // tombstones, so a delete survives a merge
    drive: { clientId: '', fileId: null, lastSync: null, syncedAt: null },
    months: {}
  };
}

/* ============================================================
   DEDUPE

   Two devices that each started fresh generated their own ids for the
   same default categories, so a sync unioned them into two of
   everything. This folds same-named entries back together and
   re-points every reference at the survivor, so no entry is orphaned.
   Idempotent — running it on clean data does nothing.
   ============================================================ */
const CONFIG_LISTS = [
  { key: 'budgets',  refs: [['expenses', 'cat']] },
  { key: 'accounts', refs: [['expenses', 'account'], ['income', 'account'],
                            ['repayments', 'account'], ['settlements', 'account'], ['settlements', 'from'],
                            ['adjusts', 'account'], ['transfers', 'from'], ['transfers', 'to']] },
  { key: 'methods',  refs: [['expenses', 'method']] },
  { key: 'parties',  refs: [['expenses', 'party'], ['repayments', 'party']] },
  { key: 'people',   refs: [['expenses', 'by'], ['splits', 'from'], ['splits', 'to']] }
];

const normName = s => String(s == null ? '' : s).trim().toLowerCase().replace(/\s+/g, ' ');

function dedupeConfig(s) {
  let mergedTotal = 0;

  CONFIG_LISTS.forEach(spec => {
    const list = s[spec.key];
    if (!Array.isArray(list) || list.length < 2) return;

    // how often each id is actually referenced — the used one should survive
    const uses = {};
    Object.keys(s.months || {}).forEach(k => {
      const m = s.months[k] || {};
      spec.refs.forEach(ref => {
        (m[ref[0]] || []).forEach(item => {
          const v = item && item[ref[1]];
          if (v) uses[v] = (uses[v] || 0) + 1;
        });
      });
    });

    const keepFor = {}, remap = {};
    const kept = [];
    list.forEach(item => {
      if (!item || !item.id) return;
      // a category that starts or stops is its own period — a same-named one in another period is not a duplicate
      if (spec.key === 'budgets' && (item.from || item.until)) { kept.push(item); return; }
      const name = normName(item.name);
      const winner = keepFor[name];
      if (!winner) { keepFor[name] = item; kept.push(item); return; }
      // same name twice: keep whichever is actually in use
      if ((uses[item.id] || 0) > (uses[winner.id] || 0)) {
        remap[winner.id] = item.id;
        kept[kept.indexOf(winner)] = item;
        keepFor[name] = item;
        // anything already pointed at the old winner follows it
        Object.keys(remap).forEach(k => { if (remap[k] === winner.id) remap[k] = item.id; });
      } else {
        remap[item.id] = winner.id;
      }
      mergedTotal++;
    });

    if (!Object.keys(remap).length) return;
    s[spec.key] = kept;

    Object.keys(s.months || {}).forEach(k => {
      const m = s.months[k] || {};
      spec.refs.forEach(ref => {
        (m[ref[0]] || []).forEach(item => {
          if (item && remap[item[ref[1]]]) item[ref[1]] = remap[item[ref[1]]];
        });
      });
      // closed months carry a plan keyed by category id
      if (spec.key === 'budgets' && m.plan) {
        const plan = {};
        Object.keys(m.plan).forEach(id => {
          const target = remap[id] || id;
          plan[target] = Math.max(plan[target] || 0, m.plan[id]);
        });
        m.plan = plan;
      }
    });

    if (spec.key === 'people' && remap[s.me]) s.me = remap[s.me];
  });

  return mergedTotal;
}

/* ---------------- state ---------------- */
let pendingDedupeNotice = 0;      // set during migrate, reported once after boot
let loadFailure = '';             // set by load() when saved data could not be opened
let state = load();
/* every figure on screen is formatted in the user's own currency */
setCurrency(state.currency.code, state.currency.locale);
let viewMonth = monthKeyOf(new Date());
let showAllCats = false;
let editingExpenseId = null;
let expType = 'personal';
let famFilter = '';           // party id, '' = everyone

function load() {
  let raw = null;
  try { raw = localStorage.getItem(STORE_KEY); }
  catch (e) { console.error('Storage unavailable', e); return defaultState(); }

  if (!raw) {
    const fresh = defaultState();
    try { localStorage.setItem(STORE_KEY, JSON.stringify(fresh)); } catch (e) { /* ignore */ }
    return fresh;
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    console.error('Saved data is not readable JSON', e);
    loadFailure = 'unreadable';
    return defaultState();
  }

  try {
    const s = migrate(parsed);
    // Write the normalised shape straight back, so an upgraded install is
    // persisted even if the user never edits anything. skipStamp keeps
    // updatedAt as it was, or Drive sync would see a phantom local change.
    try { localStorage.setItem(STORE_KEY, JSON.stringify(s)); } catch (e2) { /* ignore */ }
    return s;
  } catch (e) {
    // A bug in the upgrade path, not bad data. Never overwrite what is on
    // disk here — showing an empty app while the real data still exists
    // would look exactly like data loss.
    console.error('Could not open saved data', e);
    loadFailure = 'bug';
    return defaultState();
  }
}

function migrate(s) {
  if (!s || typeof s !== 'object') return defaultState();
  const base = defaultState();

  /* An install that predates first-run setup already has its categories
     and accounts, so there is nothing left to ask it. Only a genuinely
     empty state gets the wizard. */
  if (!s.setup || typeof s.setup !== 'object') {
    const lived = (Array.isArray(s.budgets) && s.budgets.length) ||
                  (Array.isArray(s.accounts) && s.accounts.length) ||
                  (s.months && Object.keys(s.months).length);
    s.setup = { done: !!lived, city: '', household: 1, income: 0, commitments: [] };
  }
  s.setup.done = !!s.setup.done;
  s.setup.household = Math.min(12, Math.max(1, parseInt(s.setup.household, 10) || 1));
  if (!Array.isArray(s.setup.commitments)) s.setup.commitments = [];

  if (!s.currency || !s.currency.code) s.currency = base.currency;
  if (!s.modules || typeof s.modules !== 'object') s.modules = {};
  /* an upgrade that already tracks money lent to family keeps that tab */
  if (typeof s.modules.lending !== 'boolean')
    s.modules.lending = !!(Array.isArray(s.parties) && s.parties.length);
  if (typeof s.modules.split !== 'boolean')
    s.modules.split = !!(Array.isArray(s.people) && s.people.length > 1);

  if (!Array.isArray(s.budgets) || !s.budgets.length) s.budgets = base.budgets;
  s.budgets.forEach(b => {
    if (!b.id) b.id = uid();
    b.everyMonths = Math.max(1, parseInt(b.everyMonths, 10) || 1);
    b.amount = Number(b.amount) || 0;
    if (!b.anchor) b.anchor = monthKeyOf(new Date());
    if (typeof b.fixed !== 'boolean') b.fixed = b.everyMonths > 1 ||
      /rent|emi|loan|insurance|wifi|internet|broadband|subscription|electricity/i.test(b.name);
    if (typeof b.track !== 'boolean') b.track = false;
  });
  // every upgrade gets the tracking-only bucket, once — but a fresh
  // install has no categories at all until setup runs, and one lone
  // bucket would look like a half-built list
  if (s.budgets.length && !s.budgets.some(b => b.track) &&
      !s.budgets.some(b => /^unexpected$/i.test(b.name))) {
    s.budgets.push({ id: uid(), name: 'Unexpected', amount: 0, everyMonths: 1,
                     anchor: monthKeyOf(new Date()), fixed: false, track: true });
  }

  if (!Array.isArray(s.accounts) || !s.accounts.length) s.accounts = base.accounts;
  if (!Array.isArray(s.methods) || !s.methods.length) s.methods = base.methods;
  if (!Array.isArray(s.parties) || !s.parties.length) s.parties = base.parties;
  if (!Array.isArray(s.people) || !s.people.length) s.people = base.people;
  if (!s.me || !byId(s.people, s.me)) s.me = s.people.length ? s.people[0].id : '';
  if (!Array.isArray(s.savingsAdjust)) s.savingsAdjust = [];
  if (!s.deleted || typeof s.deleted !== 'object') s.deleted = {};

  // shares drive the "who owes whom" split; default to an even split
  const noShare = s.people.filter(p => typeof p.share !== 'number');
  if (noShare.length) {
    const even = Math.round(100 / s.people.length);
    s.people.forEach(p => { if (typeof p.share !== 'number') p.share = even; });
  }
  if (!s.drive || typeof s.drive !== 'object') s.drive = base.drive;
  /* There used to be a second, hidden Drive file and a toggle for it. One
     visible file does both jobs, so an upgrading install drops the extra
     bookkeeping — the sync file it already has keeps working. */
  delete s.drive.backup;
  delete s.drive.backupId;
  delete s.drive.backupAt;

  /* an account carries a starting balance and the month it applies from;
     every later month opens where the previous one closed */
  const firstMonth = Object.keys(s.months || {}).sort()[0] || monthKeyOf(new Date());
  s.accounts.forEach(a => {
    if (!a.id) a.id = uid();
    if (!a.type) a.type = /credit|card/i.test(a.name) ? 'card' : /cash/i.test(a.name) ? 'cash' : 'bank';
    if (a.type === 'card') {
      a.billDay = Math.min(28, Math.max(1, parseInt(a.billDay, 10) || 17));
      a.dueDay = Math.min(28, Math.max(1, parseInt(a.dueDay, 10) || 6));
    }
    if (typeof a.opening !== 'number') a.opening = 0;
    if (!a.openingMonth) a.openingMonth = firstMonth;
  });

  if (!s.months || typeof s.months !== 'object') s.months = {};
  Object.keys(s.months).forEach(k => {
    const m = s.months[k];
    if (!Array.isArray(m.income)) m.income = [];
    if (!Array.isArray(m.expenses)) m.expenses = [];
    if (!Array.isArray(m.repayments)) m.repayments = [];
    if (!Array.isArray(m.settlements)) m.settlements = [];
    if (!Array.isArray(m.reserves)) m.reserves = [];
    if (!Array.isArray(m.splits)) m.splits = [];
    if (!Array.isArray(m.adjusts)) m.adjusts = [];
    if (!Array.isArray(m.transfers)) m.transfers = [];
    m.closed = !!m.closed;
    if (!m.plan) m.plan = null;
    m.expenses.forEach(x => {
      if (!x.type) x.type = 'personal';
      if (!x.by) x.by = s.me;
    });
  });

  if (!s.dismissed || typeof s.dismissed !== 'object') s.dismissed = {};
  s.defaultIncome = Number(s.defaultIncome) || 0;
  if (s.yearStart !== 4) s.yearStart = 1;
  if (!s.updatedAt) s.updatedAt = new Date().toISOString();
  s.v = SCHEMA;

  // repairs a state that a pre-fix sync doubled up
  const folded = dedupeConfig(s);
  if (folded) pendingDedupeNotice += folded;

  return s;
}

function save(skipStamp) {
  if (!skipStamp) state.updatedAt = new Date().toISOString();
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
  catch (e) { toast('Could not save — storage full or blocked'); console.error(e); }
  if (!skipStamp && typeof scheduleAutoSync === 'function') scheduleAutoSync();
}

function month(key) {
  if (!state.months[key]) {
    state.months[key] = { income: [], expenses: [], repayments: [], settlements: [], reserves: [], splits: [], adjusts: [], transfers: [], closed: false, closedAt: null, plan: null };
  }
  const m = state.months[key];
  ['repayments', 'settlements', 'reserves', 'splits', 'adjusts', 'transfers'].forEach(k => { if (!Array.isArray(m[k])) m[k] = []; });
  return m;
}
const monthExists = key => !!state.months[key];
const emptyMonth = { income: [], expenses: [], repayments: [], settlements: [], reserves: [], splits: [], adjusts: [], transfers: [], closed: false, plan: null };
const readMonth = key => (monthExists(key) ? state.months[key] : emptyMonth);

function byId(list, id) { return (list || []).filter(x => x.id === id)[0] || null; }
const budgetById  = id => byId(state.budgets, id);
const accountById = id => byId(state.accounts, id);
const nameOf = (list, id, fallback) => { const x = byId(list, id); return x ? x.name : (fallback || ''); };

/* a deleted entry must stay deleted after a merge, so remember its id */
function tombstone(id) { state.deleted[id] = Date.now(); }

/* ---------------- budget maths ---------------- */
function isDue(b, key) {
  const every = Math.max(1, b.everyMonths || 1);
  if (every === 1) return true;
  const d = monthDiff(b.anchor || key, key);
  return ((d % every) + every) % every === 0;
}
/* A category can start in one month and stop in another (b.from, b.until), and
   its amount can change from a given month on (b.amounts, oldest first). A
   category with none of these runs every month at b.amount, as it always did. */
const activeIn = (b, key) => (!b.from || key >= b.from) && (!b.until || key <= b.until);
const budgetsIn = key => state.budgets.filter(b => activeIn(b, key));
function amountIn(b, key) {
  let amt = Number(b.amount) || 0;
  (b.amounts || []).forEach(h => { if (h.from <= key) amt = Number(h.amount) || 0; });
  return amt;
}
/* the new amount holds from key onward — any later change it covers is replaced */
function setAmountFrom(b, key, n) {
  const hist = b.amounts || [{ from: '', amount: Number(b.amount) || 0 }];   // '' sorts before every month
  b.amounts = hist.filter(h => h.from < key).concat([{ from: key, amount: n }]);
  b.amount = n;                   // the latest amount, for anything that asks for one figure
}
function plannedFor(b, key) { return activeIn(b, key) && isDue(b, key) ? amountIn(b, key) : 0; }
function amortized(b, key) { return amountIn(b, key) / Math.max(1, b.everyMonths || 1); }
function nextDue(b, fromKey) {
  for (let i = 0; i < 24; i++) { const k = monthShift(fromKey, i); if (isDue(b, k)) return k; }
  return fromKey;
}
function monthAmortizedTotal(key) {
  key = key || monthKeyOf(new Date());
  return budgetsIn(key).reduce((a, b) => a + amortized(b, key), 0);
}

/* A closed month keeps the plan it was closed with, so editing budgets
   later never rewrites history. Open months follow the live plan. */
function plannedIn(m, b, key) {
  // a category missing from a closed month's plan was added after it closed, so it plans nothing there
  if (m && m.plan) return Number(m.plan[b.id]) || 0;
  return plannedFor(b, key);
}
function snapshotPlan(key) {
  const snap = {};
  state.budgets.forEach(b => { snap[b.id] = plannedFor(b, key); });
  return snap;
}

function computeMonth(key) {
  const m = readMonth(key);
  const income = m.income.reduce((a, x) => a + (Number(x.amount) || 0), 0);

  const spentBy = {}, byAccount = {}, byMethod = {};
  let spent = 0, lent = 0;

  m.expenses.forEach(x => {
    const amt = Number(x.amount) || 0;
    byAccount[x.account] = (byAccount[x.account] || 0) + amt;
    byMethod[x.method] = (byMethod[x.method] || 0) + amt;
    if (x.type === 'reimb') { lent += amt; return; }   // family money is not your budget
    spent += amt;
    spentBy[x.cat] = (spentBy[x.cat] || 0) + amt;
  });

  const received = (m.repayments || []).reduce((a, x) => a + (Number(x.amount) || 0), 0);

  /* Credit cards: he clears the full balance at month end, so the useful
     number is simply this calendar month's card spend minus what he has
     already settled — not the 17th-to-16th statement cycle. */
  const settledBy = {}, refundBy = {};
  (m.settlements || []).forEach(t => { settledBy[t.account] = (settledBy[t.account] || 0) + (Number(t.amount) || 0); });
  // a refund lands on the card as income (or money back from family), and cuts what is owed
  (m.income || []).concat(m.repayments || []).forEach(t => {
    if (t.account) refundBy[t.account] = (refundBy[t.account] || 0) + (Number(t.amount) || 0);
  });
  const cards = state.accounts.filter(a => a.type === 'card').map(a => ({
    account: a,
    charged: byAccount[a.id] || 0,
    refunded: refundBy[a.id] || 0,
    settled: settledBy[a.id] || 0,
    due: (byAccount[a.id] || 0) - (refundBy[a.id] || 0) - (settledBy[a.id] || 0)
  }));

  const reserved = (m.reserves || []).reduce((a, x) => a + (Number(x.amount) || 0), 0);

  let planned = 0;
  // a category stopped before this month still shows if this month has spending in it
  const rows = state.budgets.filter(b => activeIn(b, key) || spentBy[b.id]).map(b => {
    const p = plannedIn(m, b, key);
    planned += p;
    return { budget: b, planned: p, spent: spentBy[b.id] || 0, due: p > 0, periodic: (b.everyMonths || 1) > 1 };
  });

  let orphan = 0;
  Object.keys(spentBy).forEach(cid => { if (!budgetById(cid)) orphan += spentBy[cid]; });
  if (orphan > 0) rows.push({
    budget: { id: '__orphan', name: 'Uncategorised', everyMonths: 1 },
    planned: 0, spent: orphan, due: true, periodic: false, orphan: true
  });

  const byPerson = {};
  m.expenses.forEach(x => {
    if (x.type === 'reimb') return;
    byPerson[x.by] = (byPerson[x.by] || 0) + (Number(x.amount) || 0);
  });

  return {
    key: key, income: income, spent: spent, lent: lent, received: received,
    planned: planned, left: income - spent - lent + received,
    rows: rows, byAccount: byAccount, byMethod: byMethod, byPerson: byPerson,
    cards: cards, reserved: reserved,
    closed: !!m.closed, entries: m
  };
}

/* ---------------- account balances ----------------
   Every entry already names an account, so a month's movement per account
   falls out of the data. The one thing the app cannot know is where each
   account started, so that is set once — after that every month opens
   exactly where the previous one closed.

   Sign convention is the same for all account types: money you hold is
   positive, so a credit card sits at a negative balance while it is owed.
   A purchase on the card moves the card down and leaves the bank alone;
   settling it moves the bank down and the card back up. That is why a
   card purchase is never counted twice. */
const emptyFlow = () => ({ in: 0, out: 0, income: 0, spent: 0, family: 0,
                           back: 0, paidCard: 0, cardPaid: 0, adjust: 0, moved: 0 });

function accountFlow(key) {
  const m = readMonth(key);
  const f = {};
  const t = id => (f[id] = f[id] || emptyFlow());
  const num = v => Number(v) || 0;

  (m.income || []).forEach(x => {
    if (!x.account) return;
    const r = t(x.account); r.in += num(x.amount); r.income += num(x.amount);
  });
  (m.repayments || []).forEach(x => {
    if (!x.account) return;
    const r = t(x.account); r.in += num(x.amount); r.back += num(x.amount);
  });
  (m.expenses || []).forEach(x => {
    if (!x.account) return;
    const r = t(x.account), a = num(x.amount);
    r.out += a;
    if (x.type === 'reimb') r.family += a; else r.spent += a;
  });
  (m.settlements || []).forEach(x => {
    const a = num(x.amount);
    if (x.from) { const r = t(x.from); r.out += a; r.paidCard += a; }
    if (x.account) { const r = t(x.account); r.in += a; r.cardPaid += a; }
  });
  (m.adjusts || []).forEach(x => {
    if (!x.account) return;
    const r = t(x.account), a = num(x.amount);
    r.adjust += a;
    if (a >= 0) r.in += a; else r.out += -a;
  });
  /* moving your own money between accounts, or taking cash out of the bank:
     one side down, the other up, and never a rupee of spending */
  (m.transfers || []).forEach(x => {
    const a = num(x.amount);
    if (x.from) { const r = t(x.from); r.out += a; r.moved -= a; }
    if (x.to) { const r = t(x.to); r.in += a; r.moved += a; }
  });
  return f;
}

function accountBalances(key) {
  const keys = Object.keys(state.months).sort();
  const cache = {};
  const flowOf = k => (cache[k] = cache[k] || accountFlow(k));

  const rows = state.accounts.map(a => {
    const om = a.openingMonth || key;
    let opening = Number(a.opening) || 0;
    keys.forEach(k => {
      const r = flowOf(k)[a.id];
      if (!r) return;
      const net = r.in - r.out;
      if (k >= om && k < key) opening += net;        // roll forward to this month
      else if (k >= key && k < om) opening -= net;   // or back, for an older month
    });
    const f = flowOf(key)[a.id] || emptyFlow();
    return { account: a, opening: opening, flow: f, closing: opening + f.in - f.out };
  });

  const total = rows.reduce((a, r) => a + r.closing, 0);
  const openTotal = rows.reduce((a, r) => a + r.opening, 0);
  return { rows: rows, total: total, openingTotal: openTotal,
           anySet: state.accounts.some(a => Number(a.opening) !== 0) };
}

/* ------------------------------------------------------------
   CARRY FORWARD

   What you can spend is what your accounts actually hold, and a month
   opens holding whatever the previous one left behind. So the headline
   is a position, not a monthly allowance: last month's leftover plus
   this month's income, less what has gone out.

   That is also why the salary can be recorded on the day it lands —
   the last working day of the month it belongs to or not. Whichever
   month it falls in, the leftover carries into the next one.
   ------------------------------------------------------------ */
function monthMoney(key) {
  const bal = accountBalances(key);
  /* savings accounts are kept apart: they are not money to spend */
  const sum = (rows, f) => rows.reduce((a, r) => a + r[f], 0);
  const spend = bal.rows.filter(r => !r.account.saving);
  const savings = bal.rows.filter(r => r.account.saving);
  return {
    carryIn: sum(spend, 'opening'),     // spending accounts as the month opened
    position: sum(spend, 'closing'),    // spending accounts as they stand now
    savings: savings,                   // saving account rows, shown on their own
    toSavings: sum(savings, 'closing') - sum(savings, 'opening'),
    net: bal.total - bal.openingTotal   // every account: money moved into savings is still saved
  };
}

/* ---------------- splitting between the two of you ----------------
   Each person pays from their own accounts, so by month end one of you
   has usually carried more than their share. This works out who owes
   whom, and a payment between you clears it. */
function splitStatus(key) {
  const c = computeMonth(key);
  const m = readMonth(key);
  const total = c.spent;                    // shared living costs; family money is excluded
  const totalShare = state.people.reduce((a, p) => a + (Number(p.share) || 0), 0) || 100;

  const between = {};
  (m.splits || []).forEach(t => {
    between[t.from] = (between[t.from] || 0) + (Number(t.amount) || 0);
    between[t.to] = (between[t.to] || 0) - (Number(t.amount) || 0);
  });

  const rows = state.people.map(p => {
    const paid = c.byPerson[p.id] || 0;
    const share = total * ((Number(p.share) || 0) / totalShare);
    return { person: p, paid: paid, share: share, balance: paid - share + (between[p.id] || 0) };
  });

  const sorted = rows.slice().sort((a, b) => b.balance - a.balance);
  const creditor = sorted[0], debtor = sorted[sorted.length - 1];
  const owed = (creditor && debtor && creditor !== debtor)
    ? Math.min(creditor.balance, -debtor.balance) : 0;

  return { total: total, rows: rows, creditor: creditor, debtor: debtor, owed: owed > 0.5 ? owed : 0 };
}

function daysLeftIn(key) {
  const now = new Date();
  const cur = monthKeyOf(now);
  if (key < cur) return 0;
  if (key > cur) return daysInMonth(key);
  return daysInMonth(key) - now.getDate() + 1;
}

/* ---------------- family ledger (all-time) ---------------- */
function familyLedger() {
  const parties = {};
  const rows = [];
  const touch = pid => {
    if (!parties[pid]) parties[pid] = { id: pid, name: nameOf(state.parties, pid, 'Someone'), out: 0, back: 0 };
    return parties[pid];
  };

  Object.keys(state.months).forEach(k => {
    const m = state.months[k];
    m.expenses.forEach(x => {
      if (x.type !== 'reimb') return;
      touch(x.party).out += Number(x.amount) || 0;
      rows.push({ kind: 'out', id: x.id, monthKey: k, party: x.party, amount: Number(x.amount) || 0,
                  date: x.date, note: x.note, account: x.account, ts: x.ts || 0 });
    });
    (m.repayments || []).forEach(r => {
      touch(r.party).back += Number(r.amount) || 0;
      rows.push({ kind: 'in', id: r.id, monthKey: k, party: r.party, amount: Number(r.amount) || 0,
                  date: r.date, note: r.note, account: r.account, adjust: !!r.adjust, ts: r.ts || 0 });
    });
  });

  const list = Object.keys(parties).map(p => {
    const o = parties[p];
    o.outstanding = o.out - o.back;
    return o;
  }).sort((a, b) => b.outstanding - a.outstanding);

  rows.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : (b.ts - a.ts)));

  return {
    parties: list,
    rows: rows,
    out: list.reduce((a, p) => a + p.out, 0),
    back: list.reduce((a, p) => a + p.back, 0),
    outstanding: list.reduce((a, p) => a + p.outstanding, 0)
  };
}

/* ---------------- toast / modal ---------------- */
let toastTimer = null;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2400);
}

/* A delete can be taken back for a few seconds. The entries come back under
   new ids: if a sync has already carried the delete to the other device, its
   tombstone would swallow the old id again on the next merge. */
function toastUndo(msg, restore) {
  const el = $('#toast');
  el.innerHTML = '<span>' + esc(msg) + '</span><button type="button" class="toast-undo">Undo</button>';
  el.hidden = false;
  clearTimeout(toastTimer);
  el.querySelector('.toast-undo').addEventListener('click', () => {
    el.hidden = true; clearTimeout(toastTimer);
    restore();
  });
  toastTimer = setTimeout(() => { el.hidden = true; }, 6000);
}
function restoreEntries(listKey, recs) {
  const closed = recs.filter(r => readMonth(monthKeyFromDateStr(r.date)).closed);
  if (closed.length) { toast('That month has been closed since — reopen it to restore'); return; }
  recs.forEach(r => month(monthKeyFromDateStr(r.date))[listKey].push(Object.assign({}, r, { id: uid(), ts: Date.now() })));
  save(); renderAllLight();
  toast(recs.length === 1 ? 'Restored' : 'Restored ' + recs.length);
}

let modalActions = [];
function openModal(opts) {
  $('#modalTitle').textContent = opts.title || '';
  $('#modalBody').innerHTML = opts.body || '';
  modalActions = (opts.actions || []).filter(Boolean);   // callers may pass null to skip one
  $('#modalActions').innerHTML = modalActions.map((a, i) =>
    '<button class="' + (a.kind || 'btn-secondary') + '" data-act="' + i + '">' + esc(a.label) + '</button>'
  ).join('');
  $('#modal').hidden = false;
  if (opts.onOpen) opts.onOpen();
}
function closeModal() { $('#modal').hidden = true; modalActions = []; }

$('#modalActions').addEventListener('click', e => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const a = modalActions[+btn.dataset.act];
  if (a && a.onClick) { if (a.onClick() === false) return; }
  closeModal();
});
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });

/* generic picker markup used by forms and modals */
function pickerHTML(items, selectedId, subFn) {
  return items.map(it =>
    '<button type="button" class="cat-chip' + (it.id === selectedId ? ' sel' : '') + '" data-pick="' + it.id + '">' +
      esc(it.name) + (subFn ? '<small>' + subFn(it) + '</small>' : '') +
    '</button>'
  ).join('');
}
function wirePicker(container, hiddenInput, onPick) {
  container.addEventListener('click', e => {
    const chip = e.target.closest('[data-pick]');
    if (!chip) return;
    hiddenInput.value = chip.dataset.pick;
    $$('[data-pick]', container).forEach(c => c.classList.remove('sel'));
    chip.classList.add('sel');
    if (onPick) onPick(chip.dataset.pick);
  });
}

/* ============================================================
   MONTH VIEW
   ============================================================ */
function renderMonth() {
  const c = computeMonth(viewMonth);
  const isCurrent = viewMonth === monthKeyOf(new Date());

  $('#monthLabel').textContent = monthLabel(viewMonth, true);
  $('#monthPicker').value = viewMonth;
  const badge = $('#monthStatus');
  if (c.closed) { badge.textContent = 'Closed'; badge.className = 'badge closed'; badge.hidden = false; }
  else if (isCurrent) { badge.textContent = 'Open'; badge.className = 'badge'; badge.hidden = false; }
  else { badge.hidden = true; }

  $('#sumIncome').innerHTML = c.income ? fmtH(c.income) : '—';
  $('#sumSpent').innerHTML = fmtH(c.spent);

  const money = monthMoney(viewMonth);
  const leftEl = $('#sumLeft');
  leftEl.innerHTML = fmtH(money.position);
  leftEl.className = 'val hero-fig' + (money.position < 0 ? ' neg' : '');
  $('#leftLabel').textContent = money.position < 0 ? 'Overdrawn by' : 'Available to spend';

  /* how much of the money you had this month has gone */
  const had = money.carryIn + c.income;
  const pct = had > 0 ? ((c.spent + c.lent - c.received + money.toSavings) / had) * 100 : 0;
  const fill = $('#sumBar');
  fill.style.width = Math.min(100, Math.max(0, pct)) + '%';
  fill.className = 'bar-fill' + (pct > 100 ? ' over' : pct > 85 ? ' warn' : '');

  const bits = [];
  bits.push(fmt(money.carryIn) + ' carried in');
  if (c.income > 0) bits.push(fmt(c.income) + ' came in');
  const gone = c.spent + c.lent - c.received;
  if (gone !== 0) bits.push(fmt(Math.abs(gone)) + (gone >= 0 ? ' gone' : ' back'));
  if (Math.abs(money.toSavings) > 0.5) bits.push(fmt(Math.abs(money.toSavings)) + (money.toSavings > 0 ? ' to savings' : ' from savings'));
  $('#sumFootLeft').textContent = bits.join(' · ');

  const dl = daysLeftIn(viewMonth);
  const past = viewMonth < monthKeyOf(new Date());
  $('#daysLabel').textContent = past ? 'Month' : 'Days left';
  $('#sumFootRight').textContent = past ? (c.closed ? 'Closed' : 'Open') : String(dl);
  $('#sumFootRight').className = 'val';

  renderMonthRail(c);

  const strip = $('#familyStrip');
  if (c.lent > 0 || c.received > 0) {
    strip.hidden = false;
    strip.innerHTML = '<span>Paid for family <b>' + fmt(c.lent) + '</b></span>' +
                      '<span>Got back <b>' + fmt(c.received) + '</b></span>';
  } else strip.hidden = true;

  renderMoneyCard(c);
  renderAccountCards();

  /* a filter narrows what the breakdown counts, but never the month totals
     above — those stay the truth about the month */
  renderFilterChip();
  if (filterActive()) {
    const spentBy = {};
    (c.entries.expenses || []).forEach(x => {
      if (x.type === 'reimb' || !matchesFilter(x)) return;
      spentBy[x.cat] = (spentBy[x.cat] || 0) + (Number(x.amount) || 0);
    });
    c.rows.forEach(r => { r.spent = spentBy[r.budget.id] || 0; });
  }

  /* categories — worst overage first, then where the money went */
  const visible = c.rows.filter(r => showAllCats || r.planned > 0 || r.spent > 0);
  const overBy = r => (r.planned > 0 && r.spent > r.planned) ? r.spent - r.planned : 0;
  visible.sort((a, b) => overBy(b) - overBy(a) || b.spent - a.spent || b.planned - a.planned);
  $('#toggleZero').textContent = showAllCats ? 'Hide unused' : 'Show all';
  $('#filterBtn').textContent = filterActive() ? 'Filter on' : 'Filter';
  $('#catList').innerHTML = visible.length ? visible.map(r => {
    const p = r.planned, s = r.spent;
    const ratio = p > 0 ? (s / p) * 100 : (s > 0 ? 100 : 0);
    const over = p > 0 && s > p;
    const cls = over ? 'over' : ratio > 85 ? 'warn' : '';
    let tag = '';
    if (r.periodic) tag = r.planned > 0
      ? '<span class="tag due">due now</span>'
      : '<span class="tag">every ' + r.budget.everyMonths + ' mo</span>';
    if (r.budget.track) tag = '<span class="tag">tracking only</span>';
    if (r.orphan) tag = '<span class="tag">deleted</span>';
    const nums = p > 0 ? '<b>' + fmtH(s) + '</b> / ' + fmtH(p)
                       : '<b>' + fmtH(s) + '</b>' + (r.budget.track ? '' : (s > 0 ? ' unplanned' : ''));
    // a tracking-only bucket has nothing to fill, so show share of the month instead
    const width = r.budget.track
      ? (c.spent > 0 ? Math.min(100, (s / c.spent) * 100) : 0)
      : Math.min(100, ratio);
    return '<button class="cat-row" data-catrow="' + esc(r.budget.id) + '">' +
      '<div class="cat-top"><span class="cat-name">' + esc(r.budget.name) + '</span>' + tag +
      '<span class="cat-nums ' + (over ? 'over' : '') + '">' + nums + '</span></div>' +
      '<div class="bar"><div class="bar-fill ' + (r.budget.track ? '' : cls) + '" style="width:' + width + '%"></div></div>' +
      '</button>';
  }).join('') : '<p class="empty">No categories yet — add them in Setup.</p>';

  const inc = c.entries.income || [];
  $('#incomeHead').textContent = 'Income entries' + (inc.length > 3 ? ' · ' + inc.length : '');
  $('#incomeList').innerHTML = inc.length ? inc.map(x =>
    '<button class="entry" data-income="' + x.id + '">' +
      '<div class="entry-main"><div class="entry-title">' + esc(x.source || 'Income') + '</div>' +
      '<div class="entry-sub">' + dayLabel(x.date) + (x.account ? ' · ' + esc(nameOf(state.accounts, x.account)) : '') + '</div></div>' +
      '<div class="entry-amt income">' + fmtxH(x.amount) + '</div></button>'
  ).join('') : '<p class="empty">No income recorded for this month.</p>';

  const exp = (c.entries.expenses || []).filter(matchesFilter).sort(sortExpenses);
  $('#recentList').innerHTML = exp.length
    ? exp.slice(0, 8).map(expenseRowHTML).join('')
    : '<p class="empty">' + (filterActive() ? 'Nothing matches this filter.' : 'No expenses yet.') + '</p>';
  $('#seeAllBtn').textContent = exp.length > 8 ? 'See all ' + exp.length : 'See all';
  $('#expensesHead').textContent = 'Expenses' + (exp.length ? ' · ' + exp.length : '');
  renderExpenseTable(exp);

  $('#closeMonthBtn').textContent = c.closed ? 'Reopen month' : 'Close month';
  renderBanners();
}

/* ============================================================
   THE MONTH RAIL

   One tick per day, scaled to the heaviest day. It sits directly under
   the figure it explains, so the shape of the month — the rent spike on
   the 1st, the quiet middle, the weekend clusters — is readable without
   reading a single number. Tapping a day filters the screen to it.
   ============================================================ */
function renderMonthRail(c) {
  const n = daysInMonth(viewMonth);
  const byDay = {};
  (c.entries.expenses || []).forEach(x => {
    if (x.type === 'reimb') return;
    const d = parseInt(String(x.date).slice(8, 10), 10);
    byDay[d] = (byDay[d] || 0) + (Number(x.amount) || 0);
  });

  const vals = Object.keys(byDay).map(k => byDay[k]);
  const max = vals.length ? Math.max.apply(null, vals) : 0;
  const now = new Date();
  const today = monthKeyOf(now) === viewMonth ? now.getDate() : 0;
  const future = viewMonth > monthKeyOf(now) ? 1 : (today ? today : n + 1);

  let bars = '';
  for (let d = 1; d <= n; d++) {
    const v = byDay[d] || 0;
    const h = max > 0 && v > 0 ? Math.max(7, Math.round((v / max) * 100)) : 0;
    const cls = ['rl'];
    if (v <= 0) cls.push('nil');
    if (d === today) cls.push('today');
    if (d > future) cls.push('fut');
    if (monthFilter.day === d) cls.push('sel');
    const dateStr = viewMonth + '-' + pad2(d);
    /* one tab stop for the whole rail, arrow keys within it — 31 stops
       would bury the rest of the page for anyone on a keyboard */
    const stop = monthFilter.day ? monthFilter.day : (today || 1);
    bars += '<button class="' + cls.join(' ') + '" data-day="' + d + '"' +
      ' style="--h:' + h + '%;--i:' + d + '"' +
      ' tabindex="' + (d === stop ? '0' : '-1') + '"' +
      ' aria-label="' + esc(dayLabel(dateStr) + ', ' + (v > 0 ? fmt(v) : 'nothing spent')) + '"' +
      ' aria-pressed="' + (monthFilter.day === d ? 'true' : 'false') + '"><i></i></button>';
  }
  $('#railBars').innerHTML = bars;

  /* a few day numbers only — a full ruler is unreadable at this size. Today
     gets its own label, placed over its bar, and any number it would crowd
     is dropped rather than left to collide. */
  /* each number sits over its own day — spacing them out evenly pushed the 15th
     to the far end whenever the last day was dropped for today's label */
  const marks = [1, 15, n].filter(d => !today || Math.abs(d - today) > 3);
  let axis = marks.map(d => '<span class="' + (d === 1 ? 'first' : d === n ? 'last' : '') + '" style="left:' +
    (((d - 0.5) / n) * 100).toFixed(2) + '%">' + d + '</span>').join('');
  if (today) {
    axis += '<span class="today-mark" style="left:' +
      (((today - 0.5) / n) * 100).toFixed(2) + '%">today</span>';
  }
  $('#railAxis').innerHTML = axis;

  const spentDays = vals.filter(v => v > 0).length;
  const cap = $('#railCap');
  if (monthFilter.day) {
    const v = byDay[monthFilter.day] || 0;
    cap.innerHTML = 'Showing ' + esc(dayLabel(viewMonth + '-' + pad2(monthFilter.day))) +
      ' · <b>' + fmtH(v) + '</b> spent';
  } else if (!spentDays) {
    cap.textContent = 'Nothing spent yet this month';
  } else {
    const busiest = Object.keys(byDay).sort((a, b) => byDay[b] - byDay[a])[0];
    cap.innerHTML = 'Heaviest day <b>' + fmtH(max) + '</b> on the ' + ord(+busiest) +
      ' · ' + (n - spentDays) + ' day' + (n - spentDays === 1 ? '' : 's') + ' with nothing spent';
  }
}

$('#railBars').addEventListener('click', e => {
  const b = e.target.closest('[data-day]');
  if (!b) return;
  const d = parseInt(b.dataset.day, 10);
  monthFilter.day = monthFilter.day === d ? 0 : d;   // tapping the same day clears it
  renderMonth();
});

$('#railBars').addEventListener('keydown', e => {
  const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1
             : e.key === 'Home' ? -99 : e.key === 'End' ? 99 : 0;
  if (!step) return;
  const cur = e.target.closest('[data-day]');
  if (!cur) return;
  e.preventDefault();
  const all = $$('#railBars [data-day]');
  const i = all.indexOf(cur);
  const next = all[Math.min(all.length - 1, Math.max(0, step === -99 ? 0 : step === 99 ? all.length - 1 : i + step))];
  if (!next) return;
  all.forEach(b => { b.tabIndex = -1; });
  next.tabIndex = 0;
  next.focus();
});

/* card dues + bills fund, shown together as "money already committed" */
function renderMoneyCard(c) {
  const box = $('#moneyCard');
  const rows = [];

  c.cards.forEach(card => {
    if (card.charged <= 0 && card.settled <= 0) return;
    const done = card.due <= 0;
    rows.push(
      '<div class="mc-row">' +
        '<div class="mc-main"><div class="mc-name">' + esc(card.account.name) + '</div>' +
        '<div class="mc-sub">' + (done
          ? 'Cleared · ' + fmt(card.settled) + ' settled'
          : fmt(card.charged) + ' spent this month' + (card.refunded > 0 ? ' · ' + fmt(card.refunded) + ' refunded' : '') +
            (card.settled > 0 ? ' · ' + fmt(card.settled) + ' paid' : '')) +
        '</div></div>' +
        '<div class="mc-amt' + (done ? ' ok' : '') + '">' + (done ? '✓' : fmtH(card.due)) + '</div>' +
        (done ? '' : '<button class="mc-btn" data-settle="' + card.account.id + '">Settle</button>') +
      '</div>');
  });

  /* Not "savings" — simply what last month left behind. Whether that counts
     as saving depends on how it compares with what came in, so say which. */
  const money = monthMoney(viewMonth);
  const prevKey = monthShift(viewMonth, -1);
  const prev = monthMoney(prevKey);
  const prevIncome = computeMonth(prevKey).income;
  if (money.carryIn !== 0 || prev.net !== 0) {
    let verdict;
    if (prev.net > 0.5) {
      verdict = monthLabel(prevKey) + ' finished ' + fmt(prev.net) + ' up' +
                (prevIncome > 0 ? ' — you saved that much' : '');
    } else if (prev.net < -0.5) {
      verdict = monthLabel(prevKey) + ' ran ' + fmt(-prev.net) + ' over what came in';
    } else {
      verdict = 'What ' + monthLabel(prevKey) + ' left behind';
    }
    rows.push(
      '<div class="mc-row">' +
        '<div class="mc-main"><div class="mc-name">Carried forward</div>' +
        '<div class="mc-sub">' + esc(verdict) + '</div></div>' +
        '<div class="mc-amt' + (money.carryIn < 0 ? ' bad' : ' ok') + '">' + fmtH(money.carryIn) + '</div>' +
      '</div>');
  }

  money.savings.forEach(r => {
    const d = r.closing - r.opening;
    rows.push(
      '<div class="mc-row">' +
        '<div class="mc-main"><div class="mc-name">' + esc(r.account.name) + '</div>' +
        '<div class="mc-sub">Savings · ' + (Math.abs(d) > 0.5
          ? (d > 0 ? 'up ' : 'down ') + fmt(Math.abs(d)) + ' this month'
          : 'untouched this month') + '</div></div>' +
        '<div class="mc-amt' + (r.closing < 0 ? ' bad' : ' ok') + '">' + fmtH(r.closing) + '</div>' +
      '</div>');
  });

  if (!rows.length) { box.hidden = true; return; }
  box.hidden = false;
  box.innerHTML = rows.join('');
}

/* one box per account: what it held on the 1st, what it holds now */
function renderAccountCards() {
  const bal = accountBalances(viewMonth);
  const cards = bal.rows.filter(r => r.account.type === 'card');
  const held = bal.rows.filter(r => r.account.type !== 'card').reduce((a, r) => a + r.closing, 0);
  const owed = -cards.reduce((a, r) => a + r.closing, 0);

  const moved = bal.total - bal.openingTotal;
  $('#acctTotal').innerHTML =
    '<div class="at-row"><span class="at-label">All accounts</span>' +
      '<span class="at-flow">' + fmtH(bal.openingTotal) + '<i>→</i>' +
      '<b class="' + (bal.total < 0 ? 'neg' : '') + '">' + fmtH(bal.total) + '</b></span></div>' +
    '<div class="at-sub">' + fmt(held) + ' in accounts' +
      (owed > 0.5 ? ' · ' + fmt(owed) + ' still owed on cards' : '') +
      ' · ' + (moved >= 0 ? 'up ' : 'down ') + fmt(Math.abs(moved)) + ' this month</div>';

  $('#acctGrid').innerHTML = bal.rows.map(r => {
    const a = r.account;
    const isCard = a.type === 'card';
    const tag = isCard ? 'credit card' : a.saving ? 'savings' : a.type === 'cash' ? 'cash' : 'bank';
    let from, to, toCls, sub;

    if (isCard) {
      from = fmtH(Math.max(0, -r.opening));
      to = fmtH(Math.max(0, -r.closing));
      toCls = r.closing < -0.5 ? 'warn' : 'ok';
      sub = r.flow.spent + r.flow.family > 0
        ? fmt(r.flow.spent + r.flow.family) + ' charged' +
          (r.flow.income + r.flow.back > 0 ? ' · ' + fmt(r.flow.income + r.flow.back) + ' refunded' : '') +
          (r.flow.cardPaid > 0 ? ' · ' + fmt(r.flow.cardPaid) + ' paid' : '')
        : (r.flow.cardPaid > 0 ? fmt(r.flow.cardPaid) + ' paid off' : 'nothing on it this month');
    } else {
      from = fmtH(r.opening);
      to = fmtH(r.closing);
      toCls = r.closing < 0 ? 'neg' : '';
      const bits = [];
      if (r.flow.in > 0) bits.push('+' + fmt(r.flow.in) + ' in');
      if (r.flow.out > 0) bits.push('−' + fmt(r.flow.out) + ' out');
      sub = bits.length ? bits.join(' · ') : 'no movement this month';
    }

    return '<button class="acct-box" data-acct="' + esc(a.id) + '">' +
      '<div class="ab-top"><span class="ab-name">' + esc(a.name) + '</span>' +
        '<span class="ab-tag">' + tag + '</span></div>' +
      '<div class="ab-flow">' + (isCard ? '<span class="ab-owed">owed</span>' : '') +
        '<span class="ab-from">' + from + '</span><i>→</i>' +
        '<b class="' + toCls + '">' + to + '</b></div>' +
      '<div class="ab-sub">' + sub + '</div>' +
    '</button>';
  }).join('');
}

$('#acctGrid').addEventListener('click', e => {
  const b = e.target.closest('[data-acct]');
  if (b) accountDetail(b.dataset.acct);
});
$('#setBalancesBtn').addEventListener('click', () => setBalancesModal());

function accountMovements(id, key) {
  const m = readMonth(key);
  const items = [];
  // list + id say which entry a row is, so tapping it can open that entry
  const push = (list, x, title, sub, amt) => items.push({ list: list, id: x.id, date: x.date, title: title, sub: sub, amt: amt });

  (m.income || []).forEach(x => { if (x.account === id) push('income', x, x.source || 'Income', 'income', +x.amount); });
  (m.repayments || []).forEach(x => {
    if (x.account === id) push('repayments', x, nameOf(state.parties, x.party, 'Family') + ' paid back', 'money received', +x.amount);
  });
  (m.expenses || []).forEach(x => {
    if (x.account !== id) return;
    const title = x.type === 'reimb'
      ? 'For ' + nameOf(state.parties, x.party, 'family')
      : nameOf(state.budgets, x.cat, 'Uncategorised');
    push('expenses', x, title, x.note || nameOf(state.methods, x.method), -x.amount);
  });
  (m.settlements || []).forEach(x => {
    if (x.from === id) push('settlements', x, 'Paid ' + nameOf(state.accounts, x.account, 'card'), 'card settlement', -x.amount);
    if (x.account === id) push('settlements', x, 'Cleared from ' + nameOf(state.accounts, x.from, 'account'), 'card settlement', +x.amount);
  });
  (m.adjusts || []).forEach(x => { if (x.account === id) push('adjusts', x, 'Balance correction', x.note || 'set by hand', +x.amount); });
  (m.transfers || []).forEach(x => {
    if (x.from === id) push('transfers', x, 'Moved to ' + nameOf(state.accounts, x.to, 'another account'), x.note || 'transfer', -x.amount);
    if (x.to === id) push('transfers', x, 'Moved from ' + nameOf(state.accounts, x.from, 'another account'), x.note || 'transfer', +x.amount);
  });

  return items.sort((p, q) => (p.date < q.date ? 1 : p.date > q.date ? -1 : 0));
}

function accountDetail(id) {
  const a = accountById(id);
  if (!a) return;
  const row = accountBalances(viewMonth).rows.filter(r => r.account.id === id)[0];
  const f = row.flow;
  const isCard = a.type === 'card';
  const items = accountMovements(id, viewMonth);

  const stats = isCard
    ? line('Owed on the 1st', fmt(Math.max(0, -row.opening))) +
      line('Charged this month', fmt(f.spent + f.family)) +
      (f.income + f.back > 0 ? line('Refunded', fmt(f.income + f.back)) : '') +
      (f.adjust ? line('Corrections', (f.adjust > 0 ? '−' : '+') + fmt(Math.abs(f.adjust))) : '') +
      line('Paid off', fmt(f.cardPaid)) +
      '<div class="stat-line total"><span>Owed now</span><b>' + fmt(Math.max(0, -row.closing)) + '</b></div>'
    : line('Balance on the 1st', fmt(row.opening)) +
      line('Money in', fmt(f.in)) +
      line('Money out', fmt(f.out)) +
      '<div class="stat-line total"><span>Balance now</span><b>' + fmt(row.closing) + '</b></div>';

  openModal({
    title: a.name,
    body:
      '<div class="stat-lines">' + stats + '</div>' +
      (isCard
        ? '<p class="hint">Card purchases are already counted in the month\'s spending. Settling the card only moves money from your bank to the card — it is never counted a second time.</p>'
        : '') +
      '<div class="section-head sub"><h2>' + monthLabel(viewMonth, true) + ' movements</h2></div>' +
      '<div class="entry-list scroll-list" id="acctMoves">' + (items.length ? items.map(it =>
        '<button class="entry" data-move="' + it.list + ':' + esc(it.id) + '"><div class="entry-main">' +
          '<div class="entry-title">' + esc(it.title) + '</div>' +
          '<div class="entry-sub">' + dayLabel(it.date) + (it.sub ? ' · ' + esc(it.sub) : '') + '</div></div>' +
        '<div class="entry-amt' + (it.amt >= 0 ? ' income' : '') + '">' +
          (it.amt >= 0 ? '+' : '−') + fmtx(Math.abs(it.amt)) + '</div></button>'
      ).join('') : '<p class="empty">Nothing moved through this account.</p>') + '</div>',
    onOpen: () => $('#acctMoves').addEventListener('click', ev => {
      const btn = ev.target.closest('[data-move]');
      if (!btn) return;
      const cut = btn.dataset.move.indexOf(':');
      closeModal();
      openMovement(btn.dataset.move.slice(0, cut), btn.dataset.move.slice(cut + 1));
    }),
    actions: [
      { label: 'Close' },
      { label: 'Correct balance', kind: 'btn-primary', onClick: () => {
          setTimeout(() => correctBalanceModal(id), 0);
        } }
    ]
  });
}

/* Reality wins. If the bank app says something different, record the gap
   rather than quietly bending the entries that produced it. */
function correctBalanceModal(id) {
  const a = accountById(id);
  const row = accountBalances(viewMonth).rows.filter(r => r.account.id === id)[0];
  const isCard = a.type === 'card';
  const shown = isCard ? Math.max(0, -row.closing) : row.closing;

  openModal({
    title: 'Correct ' + a.name,
    body:
      '<p>Enter what ' + (isCard ? 'the card statement says you still owe' : 'your bank app actually shows') +
      '. The difference is recorded as a correction, so nothing you already entered is changed.</p>' +
      '<div class="stat-lines">' + line('App says', fmt(shown)) + '</div>' +
      '<div class="form">' +
        '<label class="field"><span>' + (isCard ? 'Actually owed' : 'Actual balance') + '</span>' +
        '<input type="number" id="mAdjAmt" inputmode="decimal" step="0.01" value="' + Math.round(shown) + '"></label>' +
        '<label class="field"><span>Note <em>(optional)</em></span>' +
        '<input type="text" id="mAdjNote" maxlength="40" placeholder="e.g. bank charges"></label>' +
      '</div>',
    onOpen: () => { const el = $('#mAdjAmt'); el.focus(); el.select(); },
    actions: [
      { label: 'Cancel' },
      { label: 'Record', kind: 'btn-primary', onClick: () => {
          const val = parseFloat($('#mAdjAmt').value);
          if (isNaN(val)) { toast('Enter an amount'); return false; }
          const target = isCard ? -Math.abs(val) : val;
          const diff = target - row.closing;
          if (Math.abs(diff) < 0.005) { toast('Already matches'); return true; }
          const m = month(viewMonth);
          if (m.closed) { toast('Month is closed — reopen it first'); return false; }
          m.adjusts.push({
            id: uid(), account: id, amount: diff,
            date: viewMonth === monthKeyOf(new Date()) ? todayStr() : lastDayOf(viewMonth),
            note: $('#mAdjNote').value.trim(), ts: Date.now()
          });
          save(); renderAllLight();
          toast((diff > 0 ? 'Added ' : 'Removed ') + fmt(Math.abs(diff)));
        } }
    ]
  });
}

/* A row tapped in an account's movements opens that entry — the usual editor
   where one exists; corrections get their own; transfers and card payments,
   which have no editor, can be deleted (with Undo) and entered again. */
function openMovement(list, id) {
  const m = readMonth(viewMonth);
  const rec = byId(m[list] || [], id);
  if (!rec) return;
  if (list === 'expenses') { expenseActions(id); return; }
  if (list === 'income') { incomeModal(rec); return; }
  if (list === 'repayments') { repayModal(rec); return; }
  if (list === 'adjusts') { editCorrectionModal(rec); return; }
  const what = list === 'transfers'
    ? 'Move of ' + fmtx(rec.amount) + ' from ' + nameOf(state.accounts, rec.from, 'an account') + ' to ' + nameOf(state.accounts, rec.to, 'an account')
    : 'Payment of ' + fmtx(rec.amount) + ' to ' + nameOf(state.accounts, rec.account, 'the card') + ' from ' + nameOf(state.accounts, rec.from, 'an account');
  openModal({
    title: list === 'transfers' ? 'Money moved' : 'Card payment',
    body: '<p>' + esc(what) + ' on ' + esc(dayLabel(rec.date)) + (rec.note ? ' — “' + esc(rec.note) + '”' : '') + '.</p>' +
      '<p class="hint">To change it, delete it and enter it again.</p>',
    actions: [
      { label: 'Close' },
      { label: 'Delete', kind: 'btn-danger', onClick: () => deleteMovement(list, rec) }
    ]
  });
}

function deleteMovement(list, rec) {
  const m = state.months[monthKeyFromDateStr(rec.date)];
  if (!m || m.closed) { toast('That month is closed — reopen it first'); return false; }
  tombstone(rec.id);
  m[list] = m[list].filter(x => x.id !== rec.id);
  save(); renderAllLight();
  toastUndo('Deleted', () => restoreEntries(list, [rec]));
}

/* a correction is a recorded difference, so editing it changes that difference */
function editCorrectionModal(rec) {
  const a = accountById(rec.account);
  const isCard = a && a.type === 'card';
  openModal({
    title: 'Balance correction' + (a ? ' · ' + a.name : ''),
    body:
      '<p>Recorded on ' + esc(dayLabel(rec.date)) + '. A positive figure added money to the account' +
      (isCard ? ' (cut what the card owes)' : '') + ', a negative one took it away.</p>' +
      '<div class="form">' +
        '<label class="field"><span>Correction</span>' +
        '<input type="number" id="mCorAmt" inputmode="decimal" step="0.01" value="' + esc(Math.round(rec.amount * 100) / 100) + '"></label>' +
        '<label class="field"><span>Note <em>(optional)</em></span>' +
        '<input type="text" id="mCorNote" maxlength="40" value="' + esc(rec.note || '') + '"></label>' +
      '</div>',
    onOpen: () => { const el = $('#mCorAmt'); el.focus(); el.select(); },
    actions: [
      { label: 'Delete', kind: 'btn-danger', onClick: () => deleteMovement('adjusts', rec) },
      { label: 'Save', kind: 'btn-primary', onClick: () => {
          const val = parseFloat($('#mCorAmt').value);
          if (isNaN(val) || val === 0) { toast('Enter the correction, or delete it'); return false; }
          const m = state.months[monthKeyFromDateStr(rec.date)];
          if (!m || m.closed) { toast('That month is closed — reopen it first'); return false; }
          const x = byId(m.adjusts, rec.id);
          if (!x) return;
          x.amount = val; x.note = $('#mCorNote').value.trim(); x.ts = Date.now();
          save(); renderAllLight(); toast('Correction updated');
        } }
    ]
  });
}

/* Moving your own money — bank to bank, or cash out of an ATM. It is not
   spending, so the month's totals do not budge; only the two balances do.
   Without this, every real transfer left one account permanently high and
   the other permanently low, which is exactly the drift you were correcting
   by hand each day. */
function transferModal() {
  const accs = state.accounts;
  if (accs.length < 2) { toast('You need two accounts to move money'); return; }
  const banks = accs.filter(a => a.type !== 'card');
  const fromId = (banks[0] || accs[0]).id;
  const toId = (accs.filter(a => a.id !== fromId)[0] || {}).id || '';

  openModal({
    title: 'Move money between accounts',
    body:
      '<p>For a transfer between your own accounts, or cash taken out of the bank. ' +
      'This is not spending — the month\'s total does not change, only the two balances.</p>' +
      '<div class="form">' +
        '<label class="field"><span>Amount</span>' +
        '<input type="number" id="mTrAmt" inputmode="decimal" step="0.01" min="0" placeholder="0"></label>' +
        '<span class="field-label">Out of</span>' +
        '<div class="cat-picker compact" id="mTrFrom">' + pickerHTML(accs, fromId) + '</div>' +
        '<input type="hidden" id="mTrFromVal" value="' + esc(fromId) + '">' +
        '<span class="field-label">Into</span>' +
        '<div class="cat-picker compact" id="mTrTo">' + pickerHTML(accs, toId) + '</div>' +
        '<input type="hidden" id="mTrToVal" value="' + esc(toId) + '">' +
        '<label class="field"><span>Date</span>' +
        '<input type="date" id="mTrDate" value="' + esc(todayStr()) + '"></label>' +
        '<label class="field"><span>Note <em>(optional)</em></span>' +
        '<input type="text" id="mTrNote" maxlength="40" placeholder="e.g. ATM withdrawal"></label>' +
      '</div>',
    onOpen: () => {
      wirePicker($('#mTrFrom'), $('#mTrFromVal'));
      wirePicker($('#mTrTo'), $('#mTrToVal'));
      $('#mTrAmt').focus();
    },
    actions: [
      { label: 'Cancel' },
      { label: 'Move', kind: 'btn-primary', onClick: () => {
          const amt = parseFloat($('#mTrAmt').value);
          if (!(amt > 0)) { toast('Enter an amount'); return false; }
          const from = $('#mTrFromVal').value, to = $('#mTrToVal').value;
          if (!from || !to) { toast('Pick both accounts'); return false; }
          if (from === to) { toast('Pick two different accounts'); return false; }
          const date = $('#mTrDate').value || todayStr();
          const m = month(monthKeyFromDateStr(date));
          if (m.closed) { toast('That month is closed'); return false; }
          m.transfers.push({
            id: uid(), from: from, to: to, amount: amt, date: date,
            note: $('#mTrNote').value.trim(), ts: Date.now()
          });
          save(); renderAllLight();
          toast(fmt(amt) + ' moved to ' + nameOf(state.accounts, to));
        } }
    ]
  });
}
$('#transferBtn').addEventListener('click', transferModal);

function setBalancesModal() {
  const rows = accountBalances(viewMonth).rows;
  openModal({
    title: 'Starting balances',
    body:
      '<p>This is only for the <strong>first month you ever used the app</strong>. After that every ' +
      'month opens where the previous one closed, so you never enter a balance again — if a figure ' +
      'is simply wrong, tap the account and use <strong>Correct balance</strong> instead.</p>' +
      '<p>Whatever you type here <strong>replaces</strong> the starting figure; it is not added to it.</p>' +
      '<div class="form">' +
        '<label class="field"><span>Balances are as of</span>' +
        '<input type="month" id="mBalMonth" value="' + esc(viewMonth) + '"></label>' +
        rows.map(r => {
          const a = r.account;
          const now = a.type === 'card' ? Math.max(0, -r.opening) : r.opening;
          return '<label class="field"><span>' + esc(a.name) +
            (a.type === 'card' ? ' <em>(amount owed)</em>' : '') +
            ' <em>· app has ' + fmt(now) + '</em></span>' +
            '<input type="number" inputmode="decimal" step="1" data-bal="' + esc(a.id) + '" value="' +
            (a.type === 'card' ? Math.max(0, -(Number(a.opening) || 0)) : (Number(a.opening) || 0)) + '"></label>';
        }).join('') +
      '</div>',
    actions: [
      { label: 'Cancel' },
      { label: 'Save', kind: 'btn-primary', onClick: () => {
          const mk = $('#mBalMonth').value || viewMonth;
          $$('[data-bal]').forEach(inp => {
            const a = accountById(inp.dataset.bal);
            if (!a) return;
            const v = parseFloat(inp.value) || 0;
            a.opening = a.type === 'card' ? -Math.abs(v) : v;
            a.openingMonth = mk;
          });
          save(); renderAllLight(); renderSetup(); toast('Starting balances saved');
        } }
    ]
  });
}

$('#moneyCard').addEventListener('click', e => {
  const s = e.target.closest('[data-settle]');
  if (s) { settleCardModal(s.dataset.settle); return; }
});

function settleCardModal(accountId) {
  const c = computeMonth(viewMonth);
  const card = c.cards.filter(x => x.account.id === accountId)[0];
  if (!card) return;
  const banks = state.accounts.filter(a => a.type !== 'card');
  const fromId = (banks[0] || {}).id || '';
  openModal({
    title: 'Settle ' + card.account.name,
    body:
      '<p>Paying the card off is a transfer, not a new expense — the individual purchases are already counted. This just clears the balance.</p>' +
      '<div class="form">' +
        '<label class="field"><span>Amount paid</span><input type="number" id="mStAmt" inputmode="decimal" step="0.01" min="0" value="' + card.due + '"></label>' +
        '<span class="field-label">Paid from</span><div class="cat-picker compact" id="mStFrom">' +
          pickerHTML(banks, fromId) + '</div><input type="hidden" id="mStFromVal" value="' + esc(fromId) + '">' +
        '<label class="field"><span>Date</span><input type="date" id="mStDate" value="' + esc(lastDayOf(viewMonth)) + '"></label>' +
      '</div>',
    onOpen: () => {
      wirePicker($('#mStFrom'), $('#mStFromVal'));
      const el = $('#mStAmt'); el.focus(); el.select();      // paying part of it is normal — invite a different figure
    },
    actions: [
      { label: 'Cancel' },
      { label: 'Mark settled', kind: 'btn-primary', onClick: () => {
          const amt = parseFloat($('#mStAmt').value);
          if (!(amt > 0)) { toast('Enter an amount'); return false; }
          const date = $('#mStDate').value || lastDayOf(viewMonth);
          const m = month(monthKeyFromDateStr(date));
          if (m.closed) { toast('That month is closed'); return false; }
          m.settlements.push({ id: uid(), account: accountId, amount: amt, from: $('#mStFromVal').value, date: date, ts: Date.now() });
          save(); renderAllLight(); toast(card.account.name + ' settled');
        } }
    ]
  });
}

function lastDayOf(key) { return key + '-' + pad2(daysInMonth(key)); }

function sortExpenses(a, b) {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  return (b.ts || 0) - (a.ts || 0);
}
function expenseRowHTML(x) {
  const title = x.type === 'reimb'
    ? nameOf(state.parties, x.party, 'Family')
    : nameOf(state.budgets, x.cat, 'Uncategorised');
  const bits = [dayLabel(x.date)];
  if (x.account) bits.push(nameOf(state.accounts, x.account, 'unknown account'));
  if (x.method) bits.push(nameOf(state.methods, x.method, 'unknown method'));
  if (x.note) bits.push(x.note);
  return '<button class="entry" data-exp="' + x.id + '">' +
    '<div class="entry-main"><div class="entry-title">' + esc(title) +
    (x.type === 'reimb' ? ' <span class="tag">family</span>' : '') + '</div>' +
    '<div class="entry-sub">' + esc(bits.join(' · ')) + '</div></div>' +
    '<div class="entry-amt">' + fmtxH(x.amount) + '</div></button>';
}

/* ============================================================
   THE LEDGER TABLE

   A phone gets a list of cards because a thumb reads one row at a time.
   A laptop has room for columns, and columns are what let you scan a
   month: sort by amount to find what hurt, by category to find a habit.
   Same entries, same tap-to-edit — only the shape changes.
   ============================================================ */
let tableSort = { key: 'date', dir: -1 };

const TABLE_COLS = [
  { key: 'date', label: 'Date', cls: 'day' },
  { key: 'cat', label: 'Category', cls: 'cat' },
  { key: 'note', label: 'Note', cls: 'note' },
  { key: 'account', label: 'Account', cls: 'meta' },
  { key: 'by', label: 'By', cls: 'meta col-by' },
  { key: 'amount', label: 'Amount', cls: 'num' }
];

function tableValue(x, key) {
  if (key === 'amount') return Number(x.amount) || 0;
  if (key === 'date') return String(x.date) + ' ' + (1e15 - (x.ts || 0));
  if (key === 'cat') return (x.type === 'reimb'
    ? nameOf(state.parties, x.party, 'Family') : nameOf(state.budgets, x.cat, 'Uncategorised')).toLowerCase();
  if (key === 'account') return nameOf(state.accounts, x.account).toLowerCase();
  if (key === 'by') return nameOf(state.people, x.by).toLowerCase();
  return String(x.note || '').toLowerCase();
}

function renderExpenseTable(rows) {
  const wrap = $('#expTableWrap');
  if (!rows.length) {
    wrap.innerHTML = '<p class="empty">' +
      (filterActive() ? 'Nothing matches this filter.' : 'No expenses yet this month.') + '</p>';
    return;
  }

  const sorted = rows.slice().sort((a, b) => {
    const va = tableValue(a, tableSort.key), vb = tableValue(b, tableSort.key);
    if (va < vb) return -tableSort.dir;
    if (va > vb) return tableSort.dir;
    return 0;
  });

  const head = TABLE_COLS.map(col => {
    const on = tableSort.key === col.key;
    return '<th class="' + (col.cls === 'num' ? 'num' : col.cls === 'meta col-by' ? 'col-by' : '') +
      (on ? ' sorted' : '') + '">' +
      '<button data-sort="' + col.key + '">' + col.label +
      (on ? '<span class="caret">' + (tableSort.dir === 1 ? '▲' : '▼') + '</span>' : '') +
      '</button></th>';
  }).join('');

  const body = sorted.map(x => {
    const fam = x.type === 'reimb';
    return '<tr data-exp="' + esc(x.id) + '"' + (fam ? ' class="is-family"' : '') + '>' +
      '<td class="day">' + esc(shortDay(x.date)) + '</td>' +
      '<td class="cat">' + esc(fam ? 'For ' + nameOf(state.parties, x.party, 'family')
                                   : nameOf(state.budgets, x.cat, 'Uncategorised')) + '</td>' +
      '<td class="note">' + (x.note ? esc(x.note) : '<span style="opacity:.4">—</span>') + '</td>' +
      '<td class="meta" title="' + esc(nameOf(state.accounts, x.account, 'unknown account')) + '">' +
        esc(nameOf(state.accounts, x.account, 'unknown account')) + '</td>' +
      '<td class="meta col-by">' + esc(nameOf(state.people, x.by, '—')) + '</td>' +
      '<td class="num">' + fmtxH(x.amount) + '</td>' +
    '</tr>';
  }).join('');

  const cols = '<colgroup>' +
    ['c-date', 'c-cat', 'c-note', 'c-acct', 'c-by', 'c-amt'].map(c => '<col class="' + c + '">').join('') +
    '</colgroup>';
  wrap.innerHTML = '<table class="exp-table">' + cols +
    '<thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table>';
}

$('#expTableWrap').addEventListener('click', e => {
  const th = e.target.closest('[data-sort]');
  if (th) {
    const key = th.dataset.sort;
    // a fresh column starts the way that column is usually read
    if (tableSort.key === key) tableSort.dir = -tableSort.dir;
    else tableSort = { key: key, dir: (key === 'amount' || key === 'date') ? -1 : 1 };
    renderMonth();
    return;
  }
  const row = e.target.closest('[data-exp]');
  if (row) expenseActions(row.dataset.exp);
});

/* Inside one category every row would otherwise be titled with that same
   category — useless when you opened it to find out *which* medicine. The note
   leads instead, and the category only reappears for a row that has no note. */
function noteRowHTML(x) {
  const note = (x.note || '').trim();
  const cat = nameOf(state.budgets, x.cat, 'Uncategorised');
  const bits = [dayLabel(x.date)];
  if (x.account) bits.push(nameOf(state.accounts, x.account, 'unknown account'));
  if (x.method) bits.push(nameOf(state.methods, x.method, 'unknown method'));
  if (!note) bits.push('no note');
  return '<button class="entry" data-exp="' + x.id + '">' +
    '<div class="entry-main"><div class="entry-title">' + esc(note || cat) + '</div>' +
    '<div class="entry-sub">' + esc(bits.join(' · ')) + '</div></div>' +
    '<div class="entry-amt">' + fmtxH(x.amount) + '</div></button>';
}

/* ---------------- category drill-down ---------------- */
$('#catList').addEventListener('click', e => {
  const row = e.target.closest('[data-catrow]');
  if (row) categoryDetail(row.dataset.catrow);
});

function categoryDetail(catId) {
  const c = computeMonth(viewMonth);
  const row = c.rows.filter(r => r.budget.id === catId)[0];
  if (!row) return;

  const items = (readMonth(viewMonth).expenses || [])
    .filter(x => x.type !== 'reimb' && x.cat === catId && matchesFilter(x))
    .sort(sortExpenses);

  const spent = items.reduce((a, x) => a + x.amount, 0);
  const left = row.planned - spent;

  // where this category's money actually goes
  const byAcc = {};
  items.forEach(x => { byAcc[x.account] = (byAcc[x.account] || 0) + x.amount; });
  const accLine = Object.keys(byAcc)
    .sort((a, b) => byAcc[b] - byAcc[a])
    .map(id => esc(nameOf(state.accounts, id, 'Unknown')) + ' ' + fmt(byAcc[id]))
    .join(' · ');

  openModal({
    title: row.budget.name + ' · ' + monthLabel(viewMonth),
    body:
      '<div class="stat-lines">' +
        (row.planned > 0 ? line('Budget', fmt(row.planned)) : '') +
        line('Spent', fmt(spent)) +
        (row.planned > 0
          ? '<div class="stat-line total"><span>' + (left >= 0 ? 'Left' : 'Over by') + '</span><b>' +
            fmt(Math.abs(left)) + '</b></div>'
          : '<div class="stat-line total"><span>Entries</span><b>' + items.length + '</b></div>') +
      '</div>' +
      (accLine ? '<p>' + accLine + '</p>' : '') +
      (items.length
        ? '<div class="entry-list" id="catDetailList">' + items.map(noteRowHTML).join('') + '</div>'
        : '<p>Nothing recorded in this category yet.</p>'),
    onOpen: () => {
      const list = $('#catDetailList');
      if (list) list.addEventListener('click', ev => {
        const btn = ev.target.closest('[data-exp]');
        if (btn) { closeModal(); expenseActions(btn.dataset.exp); }
      });
    },
    actions: [{ label: 'Done', kind: 'btn-primary' }]
  });
}

/* ---------------- month filter ---------------- */
let monthFilter = { by: '', account: '', method: '', day: 0 };
const filterActive = () => !!(monthFilter.by || monthFilter.account || monthFilter.method || monthFilter.day);

function matchesFilter(x) {
  if (monthFilter.by && x.by !== monthFilter.by) return false;
  if (monthFilter.account && x.account !== monthFilter.account) return false;
  if (monthFilter.method && x.method !== monthFilter.method) return false;
  if (monthFilter.day && parseInt(String(x.date).slice(8, 10), 10) !== monthFilter.day) return false;
  return true;
}

function filterLabel() {
  const bits = [];
  if (monthFilter.day) bits.push(dayLabel(viewMonth + '-' + pad2(monthFilter.day)));
  if (monthFilter.by) bits.push(nameOf(state.people, monthFilter.by));
  if (monthFilter.account) bits.push(nameOf(state.accounts, monthFilter.account));
  if (monthFilter.method) bits.push(nameOf(state.methods, monthFilter.method));
  return bits.join(' · ');
}

function renderFilterChip() {
  const chip = $('#filterChip');
  if (!filterActive()) { chip.hidden = true; $('#filterBtn').textContent = 'Filter'; return; }
  chip.hidden = false;
  $('#filterBtn').textContent = 'Filter on';
  chip.innerHTML = '<span>Showing only <strong>' + esc(filterLabel()) + '</strong></span>' +
                   '<button id="filterClear">Clear</button>';
  $('#filterClear').addEventListener('click', () => {
    monthFilter = { by: '', account: '', method: '', day: 0 };
    renderMonth();
  });
}

$('#filterBtn').addEventListener('click', () => {
  const any = { id: '', name: 'Everyone' };
  openModal({
    title: 'Filter this month',
    body:
      '<span class="field-label">Person</span><div class="cat-picker compact" id="fltBy">' +
        pickerHTML([any].concat(state.people), monthFilter.by) + '</div>' +
      '<span class="field-label">Account</span><div class="cat-picker compact" id="fltAcc">' +
        pickerHTML([{ id: '', name: 'Any account' }].concat(state.accounts), monthFilter.account) + '</div>' +
      '<span class="field-label">How paid</span><div class="cat-picker compact" id="fltMet">' +
        pickerHTML([{ id: '', name: 'Any method' }].concat(state.methods), monthFilter.method) + '</div>' +
      '<input type="hidden" id="fltByVal" value="' + esc(monthFilter.by) + '">' +
      '<input type="hidden" id="fltAccVal" value="' + esc(monthFilter.account) + '">' +
      '<input type="hidden" id="fltMetVal" value="' + esc(monthFilter.method) + '">',
    onOpen: () => {
      wirePicker($('#fltBy'), $('#fltByVal'));
      wirePicker($('#fltAcc'), $('#fltAccVal'));
      wirePicker($('#fltMet'), $('#fltMetVal'));
    },
    actions: [
      { label: 'Clear', onClick: () => { monthFilter = { by: '', account: '', method: '', day: 0 }; renderMonth(); } },
      { label: 'Apply', kind: 'btn-primary', onClick: () => {
          monthFilter = {
            by: $('#fltByVal').value, account: $('#fltAccVal').value,
            method: $('#fltMetVal').value, day: monthFilter.day
          };
          renderMonth();
        } }
    ]
  });
});

/* ---------------- banners ---------------- */
function renderBanners() {
  const cur = monthKeyOf(new Date());
  const out = [];
  const curM = monthExists(cur) ? state.months[cur] : null;

  if (!(curM && curM.income.length) && !state.dismissed['inc:' + cur]) {
    out.push({ key: 'inc:' + cur, text: 'Add your income for ' + monthLabel(cur, true) + '.', cta: 'Add income', act: 'addIncome' });
  }

  const openPast = Object.keys(state.months).filter(k =>
    k < cur && !state.months[k].closed && (state.months[k].expenses.length || state.months[k].income.length) &&
    !state.dismissed['close:' + k]
  ).sort();
  if (openPast.length) {
    out.push({ key: 'close:' + openPast[0], text: monthLabel(openPast[0], true) + ' is still open.', cta: 'Close it', act: 'closePast', arg: openPast[0] });
  } else if (new Date().getDate() === daysInMonth(cur) && curM && !curM.closed && !state.dismissed['close:' + cur]) {
    out.push({ key: 'close:' + cur, text: 'Last day of the month — time to close ' + monthLabel(cur, true) + '.', cta: 'Close', act: 'closePast', arg: cur });
  }

  /* you clear the cards at month end, so nudge in the last few days */
  const today = new Date().getDate();
  if (curM && !curM.closed && today >= daysInMonth(cur) - 3) {
    const owing = computeMonth(cur).cards.filter(c => c.due > 0);
    if (owing.length && !state.dismissed['card:' + cur]) {
      out.push({
        key: 'card:' + cur,
        text: 'Month end — ' + owing[0].account.name + ' has ' + fmt(owing[0].due) + ' to clear.',
        cta: 'Settle', act: 'settleCard', arg: owing[0].account.id
      });
    }
  }

  $('#banners').innerHTML = out.slice(0, 2).map(b =>
    '<div class="banner"><span>' + esc(b.text) + '</span>' +
    '<button data-bact="' + b.act + '" data-barg="' + esc(b.arg || '') + '">' + esc(b.cta) + '</button>' +
    '<button class="dismiss" data-bdismiss="' + esc(b.key) + '" aria-label="Dismiss">×</button></div>'
  ).join('');
}

$('#banners').addEventListener('click', e => {
  const dis = e.target.closest('[data-bdismiss]');
  if (dis) { state.dismissed[dis.dataset.bdismiss] = true; save(); renderBanners(); return; }
  const act = e.target.closest('[data-bact]');
  if (!act) return;
  if (act.dataset.bact === 'addIncome') { viewMonth = monthKeyOf(new Date()); switchView('month'); renderMonth(); incomeModal(); }
  if (act.dataset.bact === 'closePast') { viewMonth = act.dataset.barg; switchView('month'); renderMonth(); closeMonthModal(); }
  if (act.dataset.bact === 'settleCard') { viewMonth = monthKeyOf(new Date()); switchView('month'); renderMonth(); settleCardModal(act.dataset.barg); }
});

/* ---------------- month navigation ---------------- */
function goMonth(key) {
  viewMonth = key;
  monthFilter.day = 0;          // a day only means something inside its own month
  renderMonth(); renderInsights();
}
$('#prevMonth').addEventListener('click', () => goMonth(monthShift(viewMonth, -1)));
$('#nextMonth').addEventListener('click', () => goMonth(monthShift(viewMonth, 1)));
$('#toggleZero').addEventListener('click', () => { showAllCats = !showAllCats; renderMonth(); });
$('#monthPicker').addEventListener('change', e => { if (e.target.value) goMonth(e.target.value); });

/* The browser's own month picker refuses to open from script often enough that it
   cannot be relied on. This is the app's own — it always opens, it marks the months
   that actually hold something, and it looks like the rest of the app. */
function monthPickerModal() {
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let year = parseInt(viewMonth.slice(0, 4), 10);
  const thisMonth = monthKeyOf(new Date());

  const grid = () => {
    let out = '';
    for (let i = 0; i < 12; i++) {
      const key = year + '-' + pad2(i + 1);
      const m = state.months[key];
      const has = !!(m && (m.income.length || m.expenses.length || (m.repayments || []).length));
      const cls = ['mchip'];
      if (key === viewMonth) cls.push('now');
      if (has) cls.push('has');
      if (key > thisMonth) cls.push('ahead');
      out += '<button type="button" class="' + cls.join(' ') + '" data-month="' + key + '">' +
             MONTHS[i] + '</button>';
    }
    return out;
  };
  const paint = () => {
    $('#ymYear').textContent = year;
    $('#mGrid').innerHTML = grid();
  };

  openModal({
    title: 'Jump to month',
    body:
      '<div class="ym">' +
        '<button type="button" class="ym-arrow" data-yr="-1" aria-label="Previous year">‹</button>' +
        '<b id="ymYear"></b>' +
        '<button type="button" class="ym-arrow" data-yr="1" aria-label="Next year">›</button>' +
      '</div>' +
      '<div class="mgrid" id="mGrid"></div>' +
      '<p class="hint" style="margin-top:14px">A dot marks a month that already has entries.</p>',
    onOpen: () => {
      paint();
      $$('.ym-arrow').forEach(b => b.addEventListener('click', () => {
        year += parseInt(b.dataset.yr, 10);
        paint();
      }));
      $('#mGrid').addEventListener('click', e => {
        const c = e.target.closest('[data-month]');
        if (!c) return;
        goMonth(c.dataset.month);
        closeModal();
      });
    },
    actions: [{ label: 'Close' }]
  });
}
$('#monthPickBtn').addEventListener('click', monthPickerModal);

/* ---------------- income ---------------- */
$('#addIncomeBtn').addEventListener('click', () => incomeModal());

function incomeModal(existing) {
  const def = existing ? existing.amount : (state.defaultIncome || '');
  // an entry lives in the month of its own date, which may not be the one on screen
  const homeKey = existing ? monthKeyFromDateStr(existing.date) : viewMonth;
  openModal({
    title: existing ? 'Edit income' : 'Income for ' + monthLabel(viewMonth, true),
    body:
      '<div class="form">' +
        '<label class="field"><span>Amount</span><input type="number" id="mIncAmt" inputmode="decimal" step="0.01" min="0" value="' + esc(def) + '"></label>' +
        '<label class="field"><span>Source</span><input type="text" id="mIncSrc" maxlength="40" value="' + esc(existing ? existing.source : 'Salary') + '"></label>' +
        '<span class="field-label">Into</span><div class="cat-picker compact" id="mIncAcc">' +
          pickerHTML(state.accounts, existing ? existing.account : (state.accounts[0] || {}).id) + '</div>' +
        '<input type="hidden" id="mIncAccVal" value="' + esc(existing ? existing.account : (state.accounts[0] || {}).id || '') + '">' +
        '<label class="field"><span>Date</span><input type="date" id="mIncDate" value="' + esc(existing ? existing.date : viewMonth + '-01') + '"></label>' +
      '</div>',
    onOpen: () => {
      wirePicker($('#mIncAcc'), $('#mIncAccVal'));
      const el = $('#mIncAmt'); el.focus(); el.select();
    },
    actions: [
      existing
        ? { label: 'Delete', kind: 'btn-danger', onClick: () => {
            const m = month(homeKey);
            if (m.closed) { toast('Month is closed'); return false; }
            tombstone(existing.id);
            m.income = m.income.filter(i => i.id !== existing.id);
            save(); renderAllLight();
            toastUndo('Income deleted', () => restoreEntries('income', [existing]));
          } }
        : { label: 'Cancel' },
      { label: 'Save', kind: 'btn-primary', onClick: () => {
          const amt = parseFloat($('#mIncAmt').value);
          if (!(amt > 0)) { toast('Enter an amount'); return false; }
          const date = $('#mIncDate').value || viewMonth + '-01';
          const key = monthKeyFromDateStr(date);
          if (readMonth(key).closed) { toast(monthLabel(key, true) + ' is closed — reopen it first'); return false; }
          if (existing && readMonth(homeKey).closed) { toast(monthLabel(homeKey, true) + ' is closed — reopen it first'); return false; }
          const rec = {
            id: existing ? existing.id : uid(),
            amount: amt,
            source: $('#mIncSrc').value.trim() || 'Income',
            account: $('#mIncAccVal').value,
            date: date,
            ts: Date.now()            // sync keeps the newer edit by this
          };
          if (existing) {
            const om = month(homeKey);
            om.income = om.income.filter(i => i.id !== rec.id);
          }
          month(key).income.push(rec);
          save(); renderAllLight();
          toast(key === viewMonth ? 'Income saved' : 'Income saved in ' + monthLabel(key, true));
        } }
    ]
  });
}

$('#incomeList').addEventListener('click', e => {
  const btn = e.target.closest('[data-income]');
  if (!btn) return;
  const rec = byId(readMonth(viewMonth).income, btn.dataset.income);
  if (rec) incomeModal(rec);
});

/* ---------------- expense list interactions ---------------- */
function findExpense(id) {
  const keys = Object.keys(state.months);
  for (let i = 0; i < keys.length; i++) {
    const hit = byId(state.months[keys[i]].expenses, id);
    if (hit) return { key: keys[i], exp: hit };
  }
  return null;
}

function expenseActions(id) {
  const found = findExpense(id);
  if (!found) return;
  const x = found.exp;
  const title = x.type === 'reimb' ? nameOf(state.parties, x.party, 'Family') : nameOf(state.budgets, x.cat, 'Uncategorised');
  const bits = [dayLabel(x.date)];
  if (x.account) bits.push(nameOf(state.accounts, x.account, 'unknown account'));
  if (x.method) bits.push(nameOf(state.methods, x.method, 'unknown method'));
  if (x.note) bits.push(x.note);
  openModal({
    title: title + ' · ' + fmtx(x.amount),
    body: '<p>' + esc(bits.join(' · ')) + (x.type === 'reimb' ? '<br>Reimbursable — not counted in your budget.' : '') + '</p>',
    actions: [
      { label: 'Delete', kind: 'btn-danger', onClick: () => {
          const m = state.months[found.key];
          if (m.closed) { toast('Month is closed'); return false; }
          tombstone(id);
          m.expenses = m.expenses.filter(e => e.id !== id);
          save(); renderAllLight();
          toastUndo('Expense deleted', () => restoreEntries('expenses', [x]));
        } },
      { label: 'Edit', kind: 'btn-primary', onClick: () => {
          if (state.months[found.key].closed) { toast('Month is closed'); return false; }
          startEdit(x);
        } }
    ]
  });
}
$('#recentList').addEventListener('click', e => {
  const btn = e.target.closest('[data-exp]');
  if (btn) expenseActions(btn.dataset.exp);
});

$('#seeAllBtn').addEventListener('click', () => {
  // the same entries the list and its count show, so an active filter still applies
  const exp = (readMonth(viewMonth).expenses || []).filter(matchesFilter).sort(sortExpenses);
  openModal({
    title: 'All expenses · ' + monthLabel(viewMonth, true),
    body: exp.length
      ? '<div class="entry-list" id="allExpList">' + exp.map(expenseRowHTML).join('') + '</div>'
      : '<p>Nothing recorded yet.</p>',
    onOpen: () => {
      const list = $('#allExpList');
      if (list) list.addEventListener('click', ev => {
        const btn = ev.target.closest('[data-exp]');
        if (btn) { closeModal(); expenseActions(btn.dataset.exp); }
      });
    },
    actions: [{ label: 'Done', kind: 'btn-primary' }]
  });
});

/* ============================================================
   ADD EXPENSE
   ============================================================ */
function renderPickers() {
  const key = monthKeyFromDateStr($('#expDate').value || todayStr());
  const c = computeMonth(key);
  const map = {};
  c.rows.forEach(r => { map[r.budget.id] = r; });

  const sel = $('#expCategory').value;
  $('#catPicker').innerHTML = pickerHTML(state.budgets.filter(b => activeIn(b, key) || b.id === sel), sel, b => {
    const r = map[b.id];
    const left = r ? r.planned - r.spent : 0;
    if (r && r.planned > 0) return left >= 0 ? fmt(left) + ' left' : fmt(-left) + ' over';
    return r && r.spent > 0 ? fmt(r.spent) + ' spent' : 'no budget';
  });

  const led = familyLedger();
  $('#partyPicker').innerHTML = pickerHTML(state.parties, $('#expParty').value, p => {
    const row = led.parties.filter(q => q.id === p.id)[0];
    return row && row.outstanding > 0 ? fmt(row.outstanding) + ' owed' : 'settled';
  });

  $('#accountPicker').innerHTML = pickerHTML(state.accounts, $('#expAccount').value);
  $('#methodPicker').innerHTML = pickerHTML(state.methods, $('#expMethod').value);
}

wirePicker($('#catPicker'), $('#expCategory'), () => { $('#expError').hidden = true; });
wirePicker($('#partyPicker'), $('#expParty'), () => { $('#expError').hidden = true; });
wirePicker($('#accountPicker'), $('#expAccount'));
wirePicker($('#methodPicker'), $('#expMethod'));

/* ---------------- note autocomplete ----------------
   Shops repeat. Once a shop name has been typed, its first few letters should be
   enough. Picking a suggestion fills the note and nothing else. */
function noteIndex() {
  const map = {};
  Object.keys(state.months).forEach(k => {
    (state.months[k].expenses || []).forEach(x => {
      const n = (x.note || '').trim();
      if (n.length < 2) return;
      const key = n.toLowerCase();
      const e = map[key] || (map[key] = { note: n, count: 0, ts: 0 });
      e.count++;
      if ((x.ts || 0) >= e.ts) { e.ts = x.ts || 0; e.note = n; }   // the newest spelling wins
    });
  });
  return Object.keys(map).map(k => map[k])
    .sort((a, b) => b.count - a.count || b.ts - a.ts);
}

let noteMatches = [];
function renderNoteSuggest() {
  const raw = $('#expNote').value.trim().toLowerCase();
  const host = $('#noteSuggest');
  const all = noteIndex();

  if (raw) {
    const starts = all.filter(e => e.note.toLowerCase().indexOf(raw) === 0);
    const inside = all.filter(e => e.note.toLowerCase().indexOf(raw) > 0);
    noteMatches = starts.concat(inside).slice(0, 4);
    // nothing to offer if the only match is exactly what is already typed
    if (noteMatches.length === 1 && noteMatches[0].note.toLowerCase() === raw) noteMatches = [];
  } else {
    noteMatches = all.slice(0, 4);        // the usual suspects, before typing
  }

  host.innerHTML = noteMatches.map((e, i) =>
    '<button type="button" class="chip suggest" data-note="' + i + '">' + esc(e.note) +
    (e.count > 1 ? '<em>×' + e.count + '</em>' : '') + '</button>').join('');
  host.hidden = !noteMatches.length;
}

$('#expNote').addEventListener('input', renderNoteSuggest);
$('#expNote').addEventListener('focus', renderNoteSuggest);

$('#noteSuggest').addEventListener('click', e => {
  const btn = e.target.closest('[data-note]');
  if (!btn) return;
  const hit = noteMatches[parseInt(btn.dataset.note, 10)];
  if (!hit) return;
  /* only the note — the same shop can be vegetables on the card one day and
     fruit on another card the next, so what was already picked for this entry stays */
  $('#expNote').value = hit.note;
  $('#noteSuggest').hidden = true;
  noteMatches = [];
});

function setExpType(t) {
  expType = t;
  $$('#expType .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.type === t));
  $('#catBlock').hidden = t !== 'personal';
  $('#partyBlock').hidden = t !== 'reimb';
  const key = monthKeyFromDateStr($('#expDate').value || todayStr());
  const where = key === monthKeyOf(new Date()) ? '' : ' Going into ' + monthLabel(key, true) + '.';
  $('#typeHint').textContent = (t === 'personal'
    ? 'Counts against your monthly budget.'
    : 'Money you laid out for family — tracked separately, not against your budget, until they pay you back.') + where;
  $('#expError').hidden = true;
}
$$('#expType .seg-btn').forEach(b => b.addEventListener('click', () => setExpType(b.dataset.type)));

$$('[data-dayshift]').forEach(btn => btn.addEventListener('click', () => {
  const d = new Date();
  d.setDate(d.getDate() + parseInt(btn.dataset.dayshift, 10));
  $('#expDate').value = dateStr(d);
  renderPickers();
}));
$('#expDate').addEventListener('change', () => { renderPickers(); setExpType(expType); });

function startEdit(x) {
  editingExpenseId = x.id;
  setExpType(x.type === 'reimb' ? 'reimb' : 'personal');
  $('#expAmount').value = x.amount;
  $('#expCategory').value = x.cat || '';
  $('#expParty').value = x.party || '';
  $('#expAccount').value = x.account || '';
  $('#expMethod').value = x.method || '';
  $('#expDate').value = x.date;
  $('#expNote').value = x.note || '';
  $('#expSubmit').textContent = 'Update expense';
  $('#expCancel').hidden = false;
  $('#noteSuggest').hidden = true;
  switchView('add');
  renderPickers();
}
/* If you are looking at another month and tap Add, the entry almost certainly
   belongs to that month — not to today. Defaulting to today filed it silently
   in the wrong place. */
function defaultExpenseDate() {
  if (viewMonth === monthKeyOf(new Date())) return todayStr();
  return viewMonth + '-01';
}

function resetForm() {
  editingExpenseId = null;
  setExpType('personal');
  $('#expAmount').value = '';
  $('#expCategory').value = '';
  $('#expParty').value = '';
  $('#expNote').value = '';
  $('#expDate').value = defaultExpenseDate();
  $('#expAccount').value = (state.accounts[0] || {}).id || '';
  $('#expMethod').value = (state.methods[0] || {}).id || '';
  $('#expSubmit').textContent = 'Save expense';
  $('#expCancel').hidden = true;
  $('#expError').hidden = true;
  $('#noteSuggest').hidden = true;
  renderPickers();
}
$('#expCancel').addEventListener('click', resetForm);

let allowDuplicateOnce = false;
function findTwin(r) {
  return (readMonth(monthKeyFromDateStr(r.date)).expenses || []).filter(x =>
    x.date === r.date && Math.abs((Number(x.amount) || 0) - Number(r.amount)) < 0.005 &&
    (r.type === 'reimb' ? x.type === 'reimb' && x.party === r.party : x.type !== 'reimb' && x.cat === r.cat))[0] || null;
}
function duplicateModal(x) {
  const what = x.type === 'reimb' ? 'for ' + nameOf(state.parties, x.party, 'family') : nameOf(state.budgets, x.cat, 'Uncategorised');
  openModal({
    title: 'Already entered?',
    body: '<p>You already have <strong>' + esc(fmtx(x.amount) + ' ' + what) + '</strong> on ' + esc(dayLabel(x.date)) +
      (x.note ? ' — “' + esc(x.note) + '”' : '') + (x.account ? ', from ' + esc(nameOf(state.accounts, x.account)) : '') + '.</p>' +
      '<p>If this is a second, separate purchase, add it anyway.</p>',
    actions: [
      { label: 'Don’t add' },
      { label: 'Add anyway', kind: 'btn-primary', onClick: () => {
          allowDuplicateOnce = true;
          setTimeout(() => $('#expenseForm').requestSubmit(), 0);
        } }
    ]
  });
}

$('#expenseForm').addEventListener('submit', e => {
  e.preventDefault();
  const err = $('#expError');
  const fail = msg => { err.textContent = msg; err.hidden = false; return true; };

  const amt = parseFloat($('#expAmount').value);
  const date = $('#expDate').value || todayStr();
  if (!(amt > 0)) return fail('Enter an amount greater than zero.');
  if (expType === 'personal' && !$('#expCategory').value) return fail('Pick a category.');
  if (expType === 'reimb' && !$('#expParty').value) return fail('Pick who this was for.');
  if (!$('#expAccount').value) return fail('Pick which account it came from.');

  const key = monthKeyFromDateStr(date);
  if (readMonth(key).closed) return fail(monthLabel(key, true) + ' is closed. Reopen it to add expenses.');

  /* the same amount, day and category is usually the same purchase entered
     twice — from both phones, or by hand and through the assistant. Ask once. */
  if (!editingExpenseId && !allowDuplicateOnce) {
    const twin = findTwin({ type: expType, cat: $('#expCategory').value, party: $('#expParty').value, amount: amt, date: date });
    if (twin) { duplicateModal(twin); return; }
  }
  allowDuplicateOnce = false;
  const m = month(key);

  const rec = {
    id: editingExpenseId || uid(),
    type: expType,
    cat: expType === 'personal' ? $('#expCategory').value : null,
    party: expType === 'reimb' ? $('#expParty').value : null,
    amount: amt,
    date: date,
    note: $('#expNote').value.trim(),
    account: $('#expAccount').value,
    method: $('#expMethod').value,
    by: state.me,
    ts: Date.now()
  };

  const wasEdit = !!editingExpenseId;
  if (wasEdit) {
    const found = findExpense(editingExpenseId);
    if (found) {
      rec.ts = Date.now();
      rec.by = found.exp.by || state.me;
      state.months[found.key].expenses = state.months[found.key].expenses.filter(x => x.id !== editingExpenseId);
    } else {
      rec.id = uid();       // deleted since the edit began — keep what was typed, under an id no tombstone holds
    }
    m.expenses.push(rec);
    toast('Expense updated');
  } else {
    m.expenses.push(rec);
    toast(fmtx(amt) + (expType === 'reimb' ? ' logged for family' : ' saved'));
  }

  save();
  viewMonth = key;
  const keepDate = $('#expDate').value;
  resetForm();
  $('#expDate').value = keepDate;        // a run of entries is usually the same day
  renderAllLight();

  /* an edit came from the month list, so go back there; a fresh entry stays
     put, because the next one is usually right behind it */
  if (wasEdit) switchView('month');
  else $('#expAmount').focus();
});

/* ---------------- fixed bills, one tap ---------------- */
$('#fixedBillsBtn').addEventListener('click', () => {
  const c = computeMonth(viewMonth);
  if (c.closed) { toast('Month is closed — reopen it first'); return; }

  const due = c.rows.filter(r => r.budget.fixed && r.planned > 0 && r.spent <= 0);
  if (!due.length) {
    toast('All fixed bills for this month are already logged');
    return;
  }
  /* start from whatever the last batch of fixed bills was paid with, since
     these go out the same way month after month — both stay changeable */
  let last = null;
  Object.keys(state.months).forEach(k => (state.months[k].expenses || []).forEach(x => {
    if (x.note === 'Fixed bill' && (!last || (x.ts || 0) > (last.ts || 0))) last = x;
  }));
  const accId = (last && accountById(last.account) ? last.account : (state.accounts[0] || {}).id) || '';
  const metId = (last && byId(state.methods, last.method) ? last.method : (state.methods[0] || {}).id) || '';
  openModal({
    title: 'Log fixed bills · ' + monthLabel(viewMonth, true),
    body: '<p>Tick what you have paid. Amounts are pre-filled from your plan — edit any that differ.</p>' +
      due.map(r =>
        '<label class="check-row">' +
          '<input type="checkbox" checked data-fb="' + r.budget.id + '">' +
          '<span class="cr-name">' + esc(r.budget.name) +
            (r.periodic ? '<small>every ' + r.budget.everyMonths + ' months</small>' : '') + '</span>' +
          '<input type="number" inputmode="decimal" step="1" min="0" value="' + r.planned + '" data-fbamt="' + r.budget.id + '">' +
        '</label>').join('') +
      '<span class="field-label">Paid from</span><div class="cat-picker compact" id="fbAcc">' +
        pickerHTML(state.accounts, accId) + '</div><input type="hidden" id="fbAccVal" value="' + esc(accId) + '">' +
      '<span class="field-label">How</span><div class="cat-picker compact" id="fbMet">' +
        pickerHTML(state.methods, metId) + '</div><input type="hidden" id="fbMetVal" value="' + esc(metId) + '">',
    onOpen: () => {
      wirePicker($('#fbAcc'), $('#fbAccVal'));
      wirePicker($('#fbMet'), $('#fbMetVal'));
    },
    actions: [
      { label: 'Cancel' },
      { label: 'Log them', kind: 'btn-primary', onClick: () => {
          const acc = $('#fbAccVal').value;
          const met = $('#fbMetVal').value;
          if (!acc) { toast('Pick which account they came from'); return false; }
          let n = 0, total = 0;
          $$('[data-fb]').forEach(cb => {
            if (!cb.checked) return;
            const id = cb.dataset.fb;
            const amt = parseFloat($('[data-fbamt="' + id + '"]').value);
            if (!(amt > 0)) return;
            month(viewMonth).expenses.push({
              id: uid(), type: 'personal', cat: id, party: null, amount: amt,
              date: viewMonth + '-01', note: 'Fixed bill', account: acc,
              method: met, by: state.me, ts: Date.now()
            });
            n++; total += amt;
          });
          if (!n) { toast('Nothing was ticked'); return false; }
          save(); renderAllLight();
          toast(n + ' bill' + (n === 1 ? '' : 's') + ' logged · ' + fmt(total));
        } }
    ]
  });
});

/* ============================================================
   CLOSE MONTH
   ============================================================ */
$('#reviewBtn').addEventListener('click', () => reviewModal(viewMonth));
$('#replanBtn').addEventListener('click', replanModal);

$('#closeMonthBtn').addEventListener('click', () => {
  const m = readMonth(viewMonth);       // only looking — Close month itself creates it
  if (m.closed) {
    openModal({
      title: 'Reopen ' + monthLabel(viewMonth, true) + '?',
      body: '<p>You will be able to add and edit entries again. The budget plan saved with this month stays as it was.</p>',
      actions: [
        { label: 'Cancel' },
        { label: 'Reopen', kind: 'btn-primary', onClick: () => {
            m.closed = false; m.closedAt = null;
            save(); renderAllLight(); toast('Month reopened');
          } }
      ]
    });
  } else closeMonthModal();
});

function closeMonthModal() {
  const c = computeMonth(viewMonth);
  const over = c.rows.filter(r => r.planned > 0 && r.spent > r.planned);
  const under = c.rows.filter(r => r.planned > 0 && r.spent < r.planned);
  const saved = monthMoney(viewMonth).net;      // what the month itself added or took

  const body =
    '<div class="stat-lines">' +
      line('Income', fmt(c.income)) +
      line('Planned', fmt(c.planned)) +
      line('Spent', fmt(c.spent)) +
      (c.lent ? line('Paid for family', '−' + fmt(c.lent)) : '') +
      (c.received ? line('Got back', '+' + fmt(c.received)) : '') +
      '<div class="stat-line total"><span>' + (saved >= 0 ? 'Left over' : 'Overspent') + '</span><b>' + fmt(Math.abs(saved)) + '</b></div>' +
    '</div>' +
    (over.length ? '<p><strong>Over budget:</strong> ' + over.map(r => esc(r.budget.name) + ' +' + fmt(r.spent - r.planned)).join(', ') + '</p>' : '') +
    (under.length ? '<p><strong>Under budget:</strong> ' + under.slice(0, 5).map(r => esc(r.budget.name) + ' −' + fmt(r.planned - r.spent)).join(', ') + '</p>' : '') +
    '<p>Closing locks the month and saves this month\'s budget plan with it, so later edits to your plan will not rewrite this history. You can reopen it any time.</p>';

  openModal({
    title: 'Close ' + monthLabel(viewMonth, true),
    body: body,
    actions: [
      { label: 'Not yet' },
      // only when the assistant is set up; it reads, it does not close the month
      window.BPAgent && window.BPAgent.ready()
        ? { label: 'Summarise', onClick: () => {
            const key = viewMonth;
            setTimeout(() => window.BPAgent.askAbout('Summarise ' + monthLabel(key, true) + ' for me: where the money went, ' +
              'which categories ran over or under budget, how it compares with the month before, and one specific thing to change next month.'), 0);
          } }
        : null,
      { label: 'Close month', kind: 'btn-primary', onClick: () => {
          const m = month(viewMonth);
          m.closed = true;
          m.closedAt = new Date().toISOString();
          m.plan = snapshotPlan(viewMonth);
          save(); renderAllLight();
          /* the moment the month is done is the moment the review is worth reading */
          setTimeout(() => reviewModal(viewMonth), 60);
        } }
    ]
  });
}
function line(k, v) { return '<div class="stat-line"><span>' + esc(k) + '</span><b>' + v + '</b></div>'; }

/* ============================================================
   FAMILY
   ============================================================ */
function renderBetween() {
  const sp = splitStatus(viewMonth);
  const active = sp.rows.filter(r => r.paid > 0);
  const head = $('#betweenHead'), card = $('#betweenCard');

  // only meaningful once more than one of you has actually paid for something
  if (active.length < 2) { head.hidden = true; card.hidden = true; return; }
  head.hidden = false; card.hidden = false;
  $('#betweenMonth').textContent = monthLabel(viewMonth, true);

  const rows = sp.rows.map(r =>
    '<div class="mc-row">' +
      '<div class="mc-main"><div class="mc-name">' + esc(r.person.name) + '</div>' +
      '<div class="mc-sub">paid ' + fmt(r.paid) + ' · share ' + fmt(r.share) +
        ' (' + (Number(r.person.share) || 0) + '%)</div></div>' +
      '<div class="mc-amt' + (r.balance >= 0 ? ' ok' : '') + '">' +
        (r.balance >= 0 ? '+' : '−') + fmt(Math.abs(r.balance)) + '</div>' +
    '</div>');

  rows.push('<div class="mc-row">' +
    '<div class="mc-main"><div class="mc-name">' + (sp.owed > 0
      ? esc(sp.debtor.person.name) + ' owes ' + esc(sp.creditor.person.name)
      : 'Settled up') + '</div>' +
    '<div class="mc-sub">' + fmt(sp.total) + ' shared this month</div></div>' +
    '<div class="mc-amt' + (sp.owed > 0 ? '' : ' ok') + '">' + (sp.owed > 0 ? fmt(sp.owed) : '✓') + '</div>' +
    (sp.owed > 0 ? '<button class="mc-btn" data-splitsettle="1">Settle</button>' : '') +
    '</div>');

  card.innerHTML = rows.join('');
}

$('#betweenCard').addEventListener('click', e => {
  if (e.target.closest('[data-splitsettle]')) splitSettleModal();
});

function splitSettleModal() {
  const sp = splitStatus(viewMonth);
  if (!sp.owed) { toast('Already settled'); return; }
  openModal({
    title: sp.debtor.person.name + ' pays ' + sp.creditor.person.name,
    body:
      '<p>Records a payment between the two of you. It is a transfer, not spending — your monthly totals do not change.</p>' +
      '<div class="stat-lines">' +
        line(sp.creditor.person.name + ' paid', fmt(sp.creditor.paid)) +
        line(sp.debtor.person.name + ' paid', fmt(sp.debtor.paid)) +
        '<div class="stat-line total"><span>Difference to square up</span><b>' + fmt(sp.owed) + '</b></div>' +
      '</div>' +
      '<div class="form"><label class="field"><span>Amount</span>' +
      '<input type="number" id="mSpAmt" inputmode="decimal" step="1" min="0" value="' + Math.round(sp.owed) + '"></label></div>',
    onOpen: () => { const el = $('#mSpAmt'); el.focus(); el.select(); },
    actions: [
      { label: 'Cancel' },
      { label: 'Record', kind: 'btn-primary', onClick: () => {
          const amt = parseFloat($('#mSpAmt').value);
          if (!(amt > 0)) { toast('Enter an amount'); return false; }
          const m = month(viewMonth);
          if (m.closed) { toast('Month is closed'); return false; }
          m.splits.push({
            id: uid(), from: sp.debtor.person.id, to: sp.creditor.person.id,
            amount: amt, date: todayStr(), ts: Date.now()
          });
          save(); renderAllLight(); toast('Settled ' + fmt(amt));
        } }
    ]
  });
}

function renderFamily() {
  renderBetween();
  const led = familyLedger();
  $('#famOutstanding').innerHTML = fmtH(led.outstanding);
  $('#famOutstanding').style.color = led.outstanding > 0 ? 'var(--spent)' : 'var(--text)';
  $('#famPaidOut').textContent = 'Paid out ' + fmt(led.out);
  $('#famGotBack').textContent = 'Received ' + fmt(led.back);

  $('#partyList').innerHTML = led.parties.length ? led.parties.map(p => {
    const pct = p.out > 0 ? Math.min(100, (p.back / p.out) * 100) : 0;
    return '<div class="cat-row">' +
      '<div class="cat-top"><span class="cat-name">' + esc(p.name) + '</span>' +
      '<span class="cat-nums">' + (p.outstanding > 0
        ? '<b>' + fmt(p.outstanding) + '</b> owed'
        : (p.outstanding < 0 ? '<b>' + fmt(-p.outstanding) + '</b> extra' : 'settled')) + '</span></div>' +
      '<div class="bar"><div class="bar-fill" style="width:' + pct + '%"></div></div>' +
      '<div class="summary-foot"><span>Paid out ' + fmt(p.out) + '</span><span>Back ' + fmt(p.back) + '</span></div>' +
      '</div>';
  }).join('') : '<p class="empty">Nothing tracked yet. Log an expense as “Paid for family”.</p>';

  const rows = famFilter ? led.rows.filter(r => r.party === famFilter) : led.rows;
  $('#famFilterBtn').textContent = famFilter ? nameOf(state.parties, famFilter) : 'All people';
  $('#famLedger').innerHTML = rows.length ? rows.slice(0, 40).map(r =>
    '<button class="entry" data-fam="' + r.kind + ':' + r.id + '">' +
      '<div class="entry-main"><div class="entry-title">' + esc(nameOf(state.parties, r.party, 'Someone')) +
        (r.adjust ? ' <span class="tag">adjustment</span>' : '') + '</div>' +
      '<div class="entry-sub">' + esc([dayLabel(r.date), r.kind === 'out' ? 'paid out' : 'received',
        r.account ? nameOf(state.accounts, r.account) : '', r.note || ''].filter(Boolean).join(' · ')) + '</div></div>' +
      '<div class="entry-amt ' + (r.kind === 'in' ? 'income' : 'out') + '">' +
        (r.kind === 'in' ? '+' : '−') + fmtx(r.amount) + '</div></button>'
  ).join('') : '<p class="empty">No entries yet.</p>';
}

$('#famFilterBtn').addEventListener('click', () => {
  const opts = [{ id: '', name: 'All people' }].concat(state.parties);
  openModal({
    title: 'Show entries for',
    body: '<div class="cat-picker" id="famPick">' + pickerHTML(opts, famFilter) + '</div>',
    onOpen: () => $('#famPick').addEventListener('click', e => {
      const chip = e.target.closest('[data-pick]');
      if (!chip) return;
      famFilter = chip.dataset.pick;
      closeModal(); renderFamily();
    }),
    actions: [{ label: 'Close' }]
  });
});

$('#addRepayBtn').addEventListener('click', () => repayModal());

function repayModal(existing) {
  const led = familyLedger();
  const defParty = existing ? existing.party : (led.parties.filter(p => p.outstanding > 0)[0] || state.parties[0] || {}).id;
  openModal({
    title: existing ? 'Edit money received' : 'Money received back',
    body:
      '<div class="form">' +
        '<label class="field"><span>Amount received</span><input type="number" id="mRepAmt" inputmode="decimal" step="0.01" min="0" value="' + esc(existing ? existing.amount : '') + '"></label>' +
        '<span class="field-label">From</span><div class="cat-picker" id="mRepParty">' +
          pickerHTML(state.parties, defParty, p => {
            const row = led.parties.filter(q => q.id === p.id)[0];
            return row && row.outstanding > 0 ? fmt(row.outstanding) + ' owed' : 'settled';
          }) + '</div>' +
        '<input type="hidden" id="mRepPartyVal" value="' + esc(defParty || '') + '">' +
        '<span class="field-label">Into</span><div class="cat-picker compact" id="mRepAcc">' +
          pickerHTML(state.accounts, existing ? existing.account : (state.accounts[0] || {}).id) + '</div>' +
        '<input type="hidden" id="mRepAccVal" value="' + esc(existing ? existing.account : (state.accounts[0] || {}).id || '') + '">' +
        '<label class="field"><span>Date</span><input type="date" id="mRepDate" value="' + esc(existing ? existing.date : todayStr()) + '"></label>' +
        '<label class="field"><span>Note <em>(optional)</em></span><input type="text" id="mRepNote" maxlength="60" value="' + esc(existing ? existing.note : '') + '"></label>' +
      '</div>',
    onOpen: () => {
      wirePicker($('#mRepParty'), $('#mRepPartyVal'));
      wirePicker($('#mRepAcc'), $('#mRepAccVal'));
      $('#mRepAmt').focus();
    },
    actions: [
      existing
        ? { label: 'Delete', kind: 'btn-danger', onClick: () => {
            const m = month(monthKeyFromDateStr(existing.date));
            if (m.closed) { toast('That month is closed — reopen it first'); return false; }
            tombstone(existing.id);
            m.repayments = m.repayments.filter(r => r.id !== existing.id);
            save(); renderAllLight();
            toastUndo('Entry deleted', () => restoreEntries('repayments', [existing]));
          } }
        : { label: 'Cancel' },
      { label: 'Save', kind: 'btn-primary', onClick: () => {
          const amt = parseFloat($('#mRepAmt').value);
          if (!(amt > 0)) { toast('Enter an amount'); return false; }
          if (!$('#mRepPartyVal').value) { toast('Pick who paid you'); return false; }
          const date = $('#mRepDate').value || todayStr();
          const key = monthKeyFromDateStr(date);
          const m = month(key);
          if (m.closed) { toast(monthLabel(key, true) + ' is closed'); return false; }
          if (existing) {
            const om = month(monthKeyFromDateStr(existing.date));
            if (om.closed) { toast(monthLabel(monthKeyFromDateStr(existing.date), true) + ' is closed'); return false; }
            om.repayments = om.repayments.filter(r => r.id !== existing.id);
          }
          const rec = {
            id: existing ? existing.id : uid(),
            party: $('#mRepPartyVal').value,
            amount: amt, date: date,
            account: $('#mRepAccVal').value,
            note: $('#mRepNote').value.trim(),
            ts: Date.now()
          };
          if (existing && existing.adjust) rec.adjust = true;   // a settle-up stays a settle-up
          m.repayments.push(rec);
          save(); renderAllLight(); toast('Recorded ' + fmtx(amt));
        } }
    ]
  });
}

$('#famLedger').addEventListener('click', e => {
  const btn = e.target.closest('[data-fam]');
  if (!btn) return;
  const parts = btn.dataset.fam.split(':');
  if (parts[0] === 'out') { expenseActions(parts[1]); return; }
  let found = null;
  Object.keys(state.months).forEach(k => {
    const hit = byId(state.months[k].repayments || [], parts[1]);
    if (hit) found = hit;
  });
  if (found) repayModal(found);
});

/* Reimbursements come back rounded off, so the ledger drifts.
   Settle up writes the difference as a marked adjustment. */
$('#settleBtn').addEventListener('click', () => {
  const led = familyLedger();
  const owing = led.parties.filter(p => Math.abs(p.outstanding) >= 1);
  if (!owing.length) { toast('Everything is already settled'); return; }
  const first = owing[0].id;
  openModal({
    title: 'Settle up',
    body: '<p>Writes off the small difference left after a rounded-off repayment, so the balance reads zero. The original entries stay untouched.</p>' +
      '<span class="field-label">Who</span><div class="cat-picker" id="stParty">' +
      pickerHTML(owing.map(p => ({ id: p.id, name: p.name })), first, p => {
        const row = owing.filter(q => q.id === p.id)[0];
        return (row.outstanding > 0 ? fmt(row.outstanding) + ' owed' : fmt(-row.outstanding) + ' extra');
      }) + '</div><input type="hidden" id="stPartyVal" value="' + esc(first) + '">',
    onOpen: () => wirePicker($('#stParty'), $('#stPartyVal')),
    actions: [
      { label: 'Cancel' },
      { label: 'Settle', kind: 'btn-primary', onClick: () => {
          const pid = $('#stPartyVal').value;
          const row = owing.filter(p => p.id === pid)[0];
          if (!row) return false;
          const key = monthKeyOf(new Date());
          const m = month(key);
          if (m.closed) { toast('This month is closed'); return false; }
          m.repayments.push({
            id: uid(), party: pid, amount: row.outstanding, date: todayStr(),
            account: '', note: 'Rounded off', adjust: true, ts: Date.now()
          });
          save(); renderAllLight(); toast(row.name + ' settled');
        } }
    ]
  });
});

/* ============================================================
   INSIGHTS
   ============================================================ */
/* ---------------- search ---------------- */
function allExpenseRows() {
  const out = [];
  Object.keys(state.months).forEach(k => {
    state.months[k].expenses.forEach(x => out.push(x));
  });
  return out.sort(sortExpenses);
}

function runSearch(term) {
  const q = term.trim().toLowerCase();
  const wrap = $('#searchResults');
  $('#searchClear').hidden = !q;
  showInsightParts(!!q);
  if (!q) { wrap.hidden = true; return; }

  const num = parseFloat(q.replace(/[^0-9.]/g, ''));
  const hits = allExpenseRows().filter(x => {
    const hay = [
      x.type === 'reimb' ? nameOf(state.parties, x.party, 'family') : nameOf(state.budgets, x.cat, 'uncategorised'),
      x.note, nameOf(state.accounts, x.account), nameOf(state.methods, x.method),
      nameOf(state.people, x.by), x.date, String(x.amount)
    ].join(' ').toLowerCase();
    if (hay.indexOf(q) > -1) return true;
    // a bare number also matches nearby amounts, for "roughly 3500"
    return !isNaN(num) && num > 0 && Math.abs(x.amount - num) < 1;
  });

  wrap.hidden = false;
  const total = hits.reduce((a, x) => a + x.amount, 0);
  $('#searchCount').textContent = hits.length
    ? hits.length + (hits.length === 1 ? ' match' : ' matches') + ' · ' + fmt(total)
    : 'No matches';
  $('#searchList').innerHTML = hits.length
    ? hits.slice(0, 60).map(x =>
        expenseRowHTML(x).replace('class="entry"', 'class="entry" data-searchmonth="' + monthKeyFromDateStr(x.date) + '"'))
      .join('')
    : '<p class="empty">Nothing matches “' + esc(term) + '”.</p>';
}

let searchTimer = null;
$('#searchBox').addEventListener('input', e => {
  clearTimeout(searchTimer);
  const v = e.target.value;
  searchTimer = setTimeout(() => runSearch(v), 140);
});
$('#searchClear').addEventListener('click', () => {
  $('#searchBox').value = '';
  runSearch('');
});
$('#searchList').addEventListener('click', e => {
  const btn = e.target.closest('[data-exp]');
  if (btn) expenseActions(btn.dataset.exp);
});

/* four numbers that answer "how is this month going" before any chart */
function renderStatStrip(c) {
  const exps = (c.entries.expenses || []).filter(x => x.type !== 'reimb');
  const now = new Date();
  const cur = monthKeyOf(now);
  const elapsed = viewMonth < cur ? daysInMonth(viewMonth)
                : viewMonth > cur ? 0 : now.getDate();

  const byDay = {};
  exps.forEach(x => { byDay[x.date] = (byDay[x.date] || 0) + (Number(x.amount) || 0); });
  let peak = null;
  Object.keys(byDay).forEach(d => { if (!peak || byDay[d] > byDay[peak]) peak = d; });
  const biggest = exps.slice().sort((a, b) => b.amount - a.amount)[0];
  const perDay = elapsed > 0 ? c.spent / elapsed : 0;

  const tiles = [
    ['Spent', c.spent > 0 ? fmt(c.spent) : '—',
     exps.length + (exps.length === 1 ? ' entry' : ' entries') +
     (c.lent > 0 ? ' · ' + fmt(c.lent) + ' for family' : '')],
    ['A day', perDay > 0 ? fmt(perDay) : '—',
     elapsed > 0 ? 'across ' + elapsed + ' day' + (elapsed === 1 ? '' : 's') : 'not started yet'],
    ['Busiest day', peak ? fmt(byDay[peak]) : '—',
     peak ? dayLabel(peak) : 'nothing spent yet'],
    ['Biggest one', biggest ? fmt(biggest.amount) : '—',
     biggest ? (biggest.note || nameOf(state.budgets, biggest.cat, 'Uncategorised')) : 'nothing spent yet']
  ];

  $('#statStrip').innerHTML = tiles.map(t =>
    '<div class="tile"><span class="label">' + t[0] + '</span>' +
    '<strong>' + rs(t[1]) + '</strong><span class="sub">' + esc(t[2]) + '</span></div>').join('');
}

/* the month's rhythm — where the quiet stretches and the spikes are */
function renderDailyChart(c) {
  const n = daysInMonth(viewMonth);
  const byDay = {};
  (c.entries.expenses || []).forEach(x => {
    if (x.type === 'reimb') return;
    const d = parseInt(String(x.date).slice(8, 10), 10);
    byDay[d] = (byDay[d] || 0) + (Number(x.amount) || 0);
  });

  const data = [];
  let peakDay = 0;
  for (let d = 1; d <= n; d++) {
    const v = byDay[d] || 0;
    if (v > (byDay[peakDay] || 0)) peakDay = d;
    data.push({
      label: String(d), value: v, tick: d === 1 || d % 5 === 0,
      tip: '<b>' + dayLabel(viewMonth + '-' + pad2(d)) + '</b><br>' +
           (v > 0 ? fmt(v) : 'nothing spent')
    });
  }
  window.BPCharts.columns($('#chartDaily'), data, { aria: 'Spending by day of the month' });

  const spentDays = Object.keys(byDay).length;
  $('#dailySub').textContent = spentDays
    ? 'Highest ' + fmt(byDay[peakDay]) + ' on the ' + ord(peakDay) + ' · ' +
      (n - spentDays) + ' day' + (n - spentDays === 1 ? '' : 's') + ' with nothing spent'
    : 'Nothing spent this month yet';
}

/* the single most useful question: what actually changed since last month */
function renderCompareChart(c) {
  const prevKey = monthShift(viewMonth, -1);
  const p = computeMonth(prevKey);
  const card = $('#compareCard');
  if (p.spent <= 0) { card.hidden = true; return; }
  card.hidden = false;

  const before = {};
  p.rows.forEach(r => { before[r.budget.id] = r.spent; });

  const rows = c.rows.map(r => ({
    label: r.budget.name, value: r.spent - (before[r.budget.id] || 0),
    now: r.spent, before: before[r.budget.id] || 0
  }));
  // categories that stopped entirely still count as a change
  p.rows.forEach(r => {
    if (!c.rows.some(q => q.budget.id === r.budget.id) && r.spent > 0) {
      rows.push({ label: r.budget.name, value: -r.spent, now: 0, before: r.spent });
    }
  });

  window.BPCharts.delta($('#chartCompare'), rows,
    { floor: 100, limit: 7, aria: 'Change against last month',
      emptyMsg: 'Nothing moved much against ' + monthLabel(prevKey) + '.' });

  const diff = c.spent - p.spent;
  $('#compareSub').textContent = monthLabel(prevKey) + ' spent ' + fmt(p.spent) + ' · ' +
    (Math.abs(diff) < 1 ? 'level with it' : (diff > 0 ? 'up ' : 'down ') + fmt(Math.abs(diff)) + ' so far');
}

/* notes are shop names more often than not, so they rank into places */
function renderPlacesChart() {
  const totals = {};
  for (let i = 5; i >= 0; i--) {
    const k = monthShift(viewMonth, -i);
    (readMonth(k).expenses || []).forEach(x => {
      const n = (x.note || '').trim();
      if (n.length < 2) return;
      const key = n.toLowerCase();
      const t = totals[key] || (totals[key] = { name: n, value: 0, count: 0 });
      t.value += Number(x.amount) || 0;
      t.count++;
    });
  }
  /* a note written once is a one-off, not a place — only what repeats
     says anything about where the money keeps going */
  const repeat = Object.keys(totals).map(k => totals[k]).filter(t => t.count > 1);
  if (repeat.length < 2) { $('#placesCard').hidden = true; return; }
  $('#placesCard').hidden = false;

  window.BPCharts.ranked($('#chartPlaces'),
    repeat.map(t => ({
      label: t.name, value: t.value,
      sub: t.count + ' visits · ' + fmt(t.value / t.count) + ' each time'
    })),
    { aria: 'Spending by note', limit: 7, color: 'var(--series-income)',
      emptyMsg: 'Notes you use more than once will show up here.' });

  $('#placesSub').textContent = repeat.length + ' notes you have used more than once, six months to ' +
    monthLabel(viewMonth);
}

/* the five entries worth a second look */
function renderBiggest(c) {
  const rows = (c.entries.expenses || [])
    .filter(x => x.type !== 'reimb')
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5);
  $('#biggestHead').hidden = !rows.length;
  $('#biggestList').innerHTML = rows.map(expenseRowHTML).join('');
  if (rows.length) {
    const share = c.spent > 0 ? Math.round((rows.reduce((a, x) => a + x.amount, 0) / c.spent) * 100) : 0;
    $('#biggestSub').textContent = share + '% of the month';
  }
}
$('#biggestList').addEventListener('click', e => {
  const btn = e.target.closest('[data-exp]');
  if (btn) expenseActions(btn.dataset.exp);
});
/* the arrows step a month, or a whole year in the year view */
$('#insPrev').addEventListener('click', () => insMode === 'year' ? stepYear(-1) : goMonth(monthShift(viewMonth, -1)));
$('#insNext').addEventListener('click', () => insMode === 'year' ? stepYear(1) : goMonth(monthShift(viewMonth, 1)));

/* ------------------------------------------------------------
   THE YEAR

   Twelve months at once: what came in, what went, what was kept; each
   month's income against spending; and every category against its own
   budget, month by month, so a habit shows as a run of dots — "grocery has
   been over every month since June". A year is Jan–Dec or Apr–Mar
   (Setup → Year view). Closed months are judged by the plan they were
   closed with, exactly as the Month screen judges them.
   ------------------------------------------------------------ */
let insMode = 'month';
let insYearStart = null;          // first month of the year on screen, e.g. '2026-04'

function yearStartOf(key) {
  const s = state.yearStart === 4 ? 4 : 1;
  const y = +key.slice(0, 4), m = +key.slice(5, 7);
  return (m >= s ? y : y - 1) + '-' + pad2(s);
}
const yearMonths = start => Array.from({ length: 12 }, (_, i) => monthShift(start, i));
function yearLabel(start) {
  const y = +start.slice(0, 4);
  return start.slice(5) === '01' ? String(y) : 'FY ' + y + '–' + String(y + 1).slice(2);
}
function stepYear(n) {
  insYearStart = monthShift(insYearStart || yearStartOf(viewMonth), 12 * n);
  renderInsights();
}

/* which parts of Insights show — the month's, the year's, or search results */
function showInsightParts(searching) {
  const year = insMode === 'year';
  $('#statStrip').hidden = year;
  $('#insightsGrid').hidden = searching || year;
  $('#yearView').hidden = searching || !year;
}

$('#insMode').addEventListener('click', e => {
  const b = e.target.closest('[data-mode]');
  if (!b || b.dataset.mode === insMode) return;
  insMode = b.dataset.mode;
  $$('#insMode .seg-btn').forEach(x => x.classList.toggle('active', x === b));
  if (insMode === 'year') insYearStart = yearStartOf(viewMonth);   // the year of the month you were on
  window.BPCharts.hideTip();
  renderInsights();
});

const MONTH_INITIAL = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
const hasEntries = k => { const m = state.months[k]; return !!(m && (m.expenses.length || m.income.length)); };

function renderYear() {
  if (!insYearStart) insYearStart = yearStartOf(viewMonth);
  const keys = yearMonths(insYearStart);
  const cur = monthKeyOf(new Date());
  const counted = keys.filter(k => k <= cur && hasEntries(k));     // months that have actually happened, with data
  const cs = {};
  keys.forEach(k => { cs[k] = computeMonth(k); });
  $('#insMonth').textContent = yearLabel(insYearStart);

  /* ---- four headline numbers ---- */
  const income = counted.reduce((a, k) => a + cs[k].income, 0);
  const spent = counted.reduce((a, k) => a + cs[k].spent, 0);
  const saved = counted.reduce((a, k) => a + monthMoney(k).net, 0);
  const tiles = [
    ['Came in', income > 0 ? fmt(income) : '—', counted.length ? counted.length + ' month' + (counted.length === 1 ? '' : 's') + ' so far' : 'nothing yet'],
    ['Spent', spent > 0 ? fmt(spent) : '—', counted.length ? fmt(spent / counted.length) + ' a month on average' : 'nothing yet'],
    ['Saved', counted.length ? (saved < 0 ? '−' : '') + fmt(Math.abs(saved)) : '—', saved < 0 ? 'more went out than came in' : 'what your accounts gained'],
    ['Saving rate', income > 0 ? Math.round((saved / income) * 100) + '%' : '—', income > 0 ? 'of what came in' : 'needs income entries']
  ];
  $('#yearStrip').innerHTML = tiles.map(t =>
    '<div class="tile"><span class="label">' + t[0] + '</span>' +
    '<strong>' + rs(t[1]) + '</strong><span class="sub">' + esc(t[2]) + '</span></div>').join('');

  /* ---- month by month: income against spending, all twelve slots ---- */
  window.BPCharts.trend($('#chartYearTrend'),
    keys.map(k => ({ label: monthShortLabel(k), income: cs[k].income, spent: cs[k].spent, key: k })),
    { keepAll: true, aria: 'Income versus spending, each month of ' + yearLabel(insYearStart),
      emptyMsg: 'Nothing recorded in ' + yearLabel(insYearStart) + ' yet.' });

  /* ---- where it went: the year's categories, ranked ---- */
  const byCat = {};
  counted.forEach(k => cs[k].rows.forEach(r => {
    if (r.spent > 0) (byCat[r.budget.id] = byCat[r.budget.id] || { label: r.budget.name, value: 0 }).value += r.spent;
  }));
  $('#yearCatsSub').textContent = yearLabel(insYearStart) + ', by category · ' + fmt(spent) + ' in all';
  window.BPCharts.ranked($('#chartYearCats'),
    Object.keys(byCat).map(id => ({ label: byCat[id].label, value: byCat[id].value,
      sub: spent > 0 ? Math.round((byCat[id].value / spent) * 100) + '% of the year' : '' })),
    { aria: 'Spending by category over the year', emptyMsg: 'No spending recorded this year yet.' });

  renderYearGrid(keys, cs, cur);
}

/* One row per category, one dot per month. Status is carried by SHAPE as well
   as colour — an empty ring, a half dot, a full dot — because the red and the
   grey are hard to tell apart for red-green colour blindness. */
function renderYearGrid(keys, cs, cur) {
  const STATUS = { under: 'under budget', near: 'near the budget', over: 'over budget', none: 'not due', fut: 'no data yet' };
  const rows = state.budgets.filter(b => !b.track).map(b => {
    let over = 0, spentAll = 0, planAll = 0;
    const cells = keys.map(k => {
      const r = cs[k].rows.filter(x => x.budget.id === b.id)[0] || { planned: 0, spent: 0 };
      let st;
      if (k > cur || !hasEntries(k)) st = 'fut';
      else if (r.planned <= 0) st = r.spent > 0 ? 'over' : 'none';
      else st = r.spent > r.planned ? 'over' : r.spent / r.planned > 0.85 ? 'near' : 'under';
      if (st !== 'fut') { spentAll += r.spent; planAll += r.planned; }
      if (st === 'over') over++;
      return { k: k, st: st, spent: r.spent, planned: r.planned };
    });
    return { b: b, cells: cells, over: over, spent: spentAll, diff: spentAll - planAll, used: spentAll > 0 || planAll > 0 };
  }).filter(r => r.used)
    // the categories that keep running over come first
    .sort((a, b) => b.over - a.over || b.spent - a.spent);

  if (!rows.length) {
    $('#yearGrid').innerHTML = '<p class="empty">No budgeted spending in ' + esc(yearLabel(insYearStart)) + ' yet.</p>';
    return;
  }
  const head = '<tr><th class="yname" scope="col"><span class="sr">Category</span></th>' +
    keys.map(k => '<th scope="col" title="' + esc(monthLabel(k, true)) + '">' + MONTH_INITIAL[+k.slice(5) - 1] + '</th>').join('') +
    '<th class="ytot" scope="col">vs plan</th></tr>';
  const body = rows.map(r => '<tr><th class="yname" scope="row" title="' + esc(r.b.name) + '">' + esc(r.b.name) + '</th>' +
    r.cells.map(c => {
      const label = r.b.name + ', ' + monthLabel(c.k, true) + ': ' + STATUS[c.st] +
        (c.st === 'fut' ? '' : ' — spent ' + fmt(c.spent) + (c.planned > 0 ? ' of ' + fmt(c.planned) : ', no budget that month'));
      const tip = '<b>' + esc(r.b.name) + ' · ' + esc(monthLabel(c.k)) + '</b><br>' + (c.st === 'fut' ? 'No data yet'
        : 'Spent ' + esc(fmt(c.spent)) + (c.planned > 0 ? ' of ' + esc(fmt(c.planned)) : '') +
          (c.planned > 0 && c.spent > c.planned ? '<br>Over by ' + esc(fmt(c.spent - c.planned)) : '') +
          (c.planned <= 0 && c.spent > 0 ? '<br>Not budgeted that month' : ''));
      return '<td><button type="button" class="yc ' + c.st + '" data-ymonth="' + c.k + '" aria-label="' + esc(label) + '"' +
        (c.st === 'fut' ? ' disabled' : '') + ' data-tip="' + esc(tip) + '"></button></td>';
    }).join('') +
    '<td class="ytot" title="' + esc(r.diff > 0 ? fmt(r.diff) + ' over plan this year' : fmt(-r.diff) + ' under plan this year') + '">' +
      (Math.abs(r.diff) < 1 ? '±0' : (r.diff > 0 ? '+' : '−') + window.BPCharts.short(Math.abs(r.diff))) + '</td></tr>').join('');

  $('#yearGrid').innerHTML =
    '<table class="ygrid"><thead>' + head + '</thead><tbody>' + body + '</tbody></table>' +
    '<p class="ylegend"><span><i class="yc under"></i>under</span><span><i class="yc near"></i>near</span>' +
    '<span><i class="yc over"></i>over</span><span><i class="yc none"></i>not due</span><span><i class="yc fut"></i>no data</span></p>';
  window.BPCharts.tips($('#yearGrid'));
}

/* a dot opens that month */
$('#yearGrid').addEventListener('click', e => {
  const c = e.target.closest('[data-ymonth]');
  if (!c || c.disabled) return;
  goMonth(c.dataset.ymonth);
  switchView('month');
});

function renderInsights() {
  if ($('#view-insights').hidden) return;   // charts need real widths
  if ($('#searchBox').value.trim()) runSearch($('#searchBox').value);
  else showInsightParts(false);
  if (insMode === 'year') { renderYear(); return; }
  $('#insMonth').textContent = monthLabel(viewMonth, true);

  const months = [];
  for (let i = 5; i >= 0; i--) {
    const k = monthShift(viewMonth, -i);
    const c = computeMonth(k);
    months.push({ label: monthShortLabel(k), income: c.income, spent: c.spent, key: k });
  }
  window.BPCharts.trend($('#chartTrend'), months);

  const c = computeMonth(viewMonth);
  renderStatStrip(c);
  renderDailyChart(c);
  renderCompareChart(c);
  renderPlacesChart();
  renderBiggest(c);

  /* the tracking-only buckets, called out so they can be judged */
  const tracked = c.rows.filter(r => r.budget.track && r.spent > 0);
  const trackedTotal = tracked.reduce((a, r) => a + r.spent, 0);
  if (trackedTotal > 0) {
    $('#unexpectedTile').hidden = false;
    $('#unexpectedAmt').innerHTML = fmtH(trackedTotal);
    const pctOfSpend = c.spent > 0 ? Math.round((trackedTotal / c.spent) * 100) : 0;
    const sixMonth = [];
    for (let i = 5; i >= 0; i--) {
      const k = monthShift(viewMonth, -i);
      const kc = computeMonth(k);
      sixMonth.push(kc.rows.filter(r => r.budget.track).reduce((a, r) => a + r.spent, 0));
    }
    const withData = sixMonth.filter(v => v > 0);
    const avg = withData.length ? withData.reduce((a, v) => a + v, 0) / withData.length : 0;
    $('#unexpectedSub').textContent =
      pctOfSpend + '% of this month' +
      (withData.length > 1 ? ' · ' + fmt(avg) + ' average, ' +
        (trackedTotal > avg ? 'above' : 'below') + ' your usual' : '') +
      ' · nothing budgeted, by design';
  } else {
    $('#unexpectedTile').hidden = true;
  }

  $('#catChartSub').textContent = monthLabel(viewMonth, true) + ', by category';
  window.BPCharts.ranked($('#chartCats'),
    c.rows.map(r => ({
      label: r.budget.name, value: r.spent,
      sub: r.planned > 0 ? 'Budget ' + fmt(r.planned) + (r.spent > r.planned ? ' · over by ' + fmt(r.spent - r.planned) : '') : 'No budget set'
    })),
    { aria: 'Spending by category', emptyMsg: 'No spending recorded for this month yet.' });

  window.BPCharts.ranked($('#chartAccounts'),
    state.accounts.map(a => ({
      label: a.name, value: c.byAccount[a.id] || 0,
      sub: a.type === 'card' ? 'credit card' : a.type === 'cash' ? 'cash' : 'bank account'
    })),
    { aria: 'Spending by account', color: 'var(--series-income)', limit: 6,
      emptyMsg: 'No payments recorded for this month yet.' });

  const totalPaid = state.methods.reduce((a, mth) => a + (c.byMethod[mth.id] || 0), 0);
  window.BPCharts.ranked($('#chartMethods'),
    state.methods.map(mth => ({
      label: mth.name, value: c.byMethod[mth.id] || 0,
      sub: totalPaid > 0 ? Math.round(((c.byMethod[mth.id] || 0) / totalPaid) * 100) + '% of what you paid' : ''
    })),
    { aria: 'Spending by payment method', limit: 6,
      emptyMsg: 'No payments recorded for this month yet.' });

  /* only worth showing once more than one person is actually logging */
  const activePeople = state.people.filter(p => (c.byPerson[p.id] || 0) > 0);
  if (activePeople.length > 1) {
    $('#peopleCard').hidden = false;
    $('#peopleSub').textContent = monthLabel(viewMonth, true) + ', by person · ' + fmt(c.spent) + ' together';
    window.BPCharts.ranked($('#chartPeople'),
      state.people.map(p => ({
        label: p.name, value: c.byPerson[p.id] || 0,
        sub: c.spent > 0 ? Math.round(((c.byPerson[p.id] || 0) / c.spent) * 100) + '% of the month' : ''
      })),
      { aria: 'Spending by person', limit: 6, emptyMsg: 'No spending recorded yet.' });
  } else {
    $('#peopleCard').hidden = true;
  }

  renderHistory();
}

function renderHistory() {
  const keys = Object.keys(state.months).filter(k => {
    const m = state.months[k];
    return m.income.length || m.expenses.length || (m.repayments || []).length;
  }).sort().reverse();

  let closed = 0, saved = 0;
  keys.forEach(k => {
    const c = computeMonth(k);
    if (c.closed) { closed++; saved += monthMoney(k).net; }
  });
  $('#histCount').textContent = closed;
  $('#histSaved').innerHTML = closed ? fmtH(saved) : '—';

  $('#historyList').innerHTML = keys.length ? keys.map(k => {
    const c = computeMonth(k);
    const net = monthMoney(k).net;
    return '<button class="entry" data-month="' + k + '">' +
      '<div class="entry-main"><div class="entry-title">' + monthLabel(k, true) +
      (c.closed ? '' : ' <span class="tag due">open</span>') + '</div>' +
      '<div class="entry-sub">in ' + fmt(c.income) + ' · out ' + fmt(c.spent) + ' · ' + c.entries.expenses.length + ' entries</div></div>' +
      '<div class="entry-amt" style="color:' + (net >= 0 ? 'var(--income)' : 'var(--danger)') + '">' +
      (net >= 0 ? '+' : '−') + fmtH(Math.abs(net)) + '</div></button>';
  }).join('') : '<p class="empty">Nothing recorded yet.</p>';
}
$('#historyList').addEventListener('click', e => {
  const btn = e.target.closest('[data-month]');
  if (!btn) return;
  viewMonth = btn.dataset.month;
  renderMonth();
  switchView('month');
});

/* ============================================================
   SETUP
   ============================================================ */
function renderSetup() {
  const cur = monthKeyOf(new Date());
  // the plan is the one for the month on screen; every change here applies from that month on
  const plan = budgetsIn(viewMonth);
  const monthly = plan.filter(b => (b.everyMonths || 1) === 1).reduce((a, b) => a + amountIn(b, viewMonth), 0);
  const total = monthAmortizedTotal(viewMonth);
  $('#planHead').textContent = 'Budget plan · ' + monthLabel(viewMonth, true);
  $('#planSummary').textContent =
    'Changes apply from ' + monthLabel(viewMonth, true) + ' on; earlier months keep their plan. ' +
    'Pick another month on the Month screen. ' +
    fmt(monthly) + ' every month, ' + fmt(total - monthly) + '/mo set aside for periodic bills — ' +
    fmt(total) + ' true monthly cost.';

  $('#budgetList').innerHTML = plan.map(b => {
    const per = (b.everyMonths || 1) > 1
      ? 'every ' + b.everyMonths + ' months · next ' + monthLabel(nextDue(b, cur)) + ' · ' + fmt(amortized(b, viewMonth)) + '/mo'
      : 'monthly';
    const span = b.from && b.from === b.until ? ' · only ' + monthLabel(b.from)
      : (b.from ? ' · from ' + monthLabel(b.from) : '') + (b.until ? ' · until ' + monthLabel(b.until) : '');
    return '<div class="budget-row">' +
      '<div class="bname">' + esc(b.name) + '<small>' + per + (b.fixed ? ' · fixed bill' : '') + span + '</small></div>' +
      '<input type="number" inputmode="decimal" step="1" min="0" value="' + amountIn(b, viewMonth) + '" data-amt="' + b.id + '" aria-label="Budget for ' + esc(b.name) + '">' +
      '<button class="icon-btn" data-editcat="' + b.id + '" aria-label="Edit ' + esc(b.name) + '">⋯</button>' +
      '<button class="icon-btn" data-delcat="' + b.id + '" aria-label="Delete ' + esc(b.name) + '">×</button>' +
      '</div>';
  }).join('') || '<p class="empty">Nothing planned for ' + monthLabel(viewMonth, true) + ' — add a category.</p>';

  $('#accountList').innerHTML = state.accounts.map(a => {
    const kind = a.type === 'card'
      ? 'credit card · bills on the ' + ord(a.billDay) + ', due the ' + ord(a.dueDay)
      : (a.type === 'cash' ? 'cash' : 'bank account') + (a.saving ? ' · savings' : '');
    const open = Number(a.opening) || 0;
    const start = open === 0 ? 'no starting balance set'
      : (a.type === 'card' ? fmt(Math.abs(open)) + ' owed' : fmt(open)) +
        ' from ' + monthLabel(a.openingMonth || monthKeyOf(new Date()));
    return '<div class="budget-row"><div class="bname">' + esc(a.name) +
    '<small>' + kind + ' · ' + start + '</small></div>' +
    '<button class="icon-btn" data-editacc="' + a.id + '" aria-label="Edit ' + esc(a.name) + '">⋯</button>' +
    '<button class="icon-btn" data-del="acc:' + a.id + '" aria-label="Delete">×</button></div>';
  }).join('');
  $('#methodList').innerHTML = simpleRows(state.methods, 'met');
  $('#partySetupList').innerHTML = simpleRows(state.parties, 'par');

  $('#defaultIncome').value = state.defaultIncome || '';
  $$('#yearStartSeg .seg-btn').forEach(b => b.classList.toggle('active', +b.dataset.ys === (state.yearStart === 4 ? 4 : 1)));
  $('#lastBackup').textContent = state.lastBackup
    ? 'Last backup: ' + new Date(state.lastBackup).toLocaleString(CUR.locale)
    : 'No backup taken yet.';
  renderDriveBox();
  if (window.BPAgent) window.BPAgent.renderSetupBox($('#aiBox'));
}

function simpleRows(list, kind) {
  return list.map(x =>
    '<div class="budget-row"><div class="bname">' + esc(x.name) + '</div>' +
    '<button class="icon-btn" data-ren="' + kind + ':' + x.id + '" aria-label="Rename">✎</button>' +
    '<button class="icon-btn" data-del="' + kind + ':' + x.id + '" aria-label="Delete">×</button></div>'
  ).join('') || '<p class="empty">None yet.</p>';
}

function ord(n) {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
const listFor = kind => kind === 'acc' ? state.accounts : kind === 'met' ? state.methods
                      : kind === 'ppl' ? state.people : state.parties;
const labelFor = kind => kind === 'acc' ? 'Account' : kind === 'met' ? 'Payment method'
                      : kind === 'ppl' ? 'Person' : 'Person / property';

function simpleModal(kind, item) {
  openModal({
    title: (item ? 'Rename ' : 'New ') + labelFor(kind).toLowerCase(),
    body: '<div class="form"><label class="field"><span>Name</span>' +
          '<input type="text" id="mSimple" maxlength="34" value="' + esc(item ? item.name : '') + '"></label></div>',
    onOpen: () => { const el = $('#mSimple'); el.focus(); el.select(); },
    actions: [
      { label: 'Cancel' },
      { label: 'Save', kind: 'btn-primary', onClick: () => {
          const name = $('#mSimple').value.trim();
          if (!name) { toast('Name is required'); return false; }
          if (item) item.name = name;
          else listFor(kind).push({ id: uid(), name: name });
          save(); renderSetup(); renderPickers(); toast('Saved');
        } }
    ]
  });
}

function deleteSimple(kind, item) {
  const list = listFor(kind);
  if (list.length <= 1) { toast('Keep at least one'); return; }
  let used = 0;
  Object.keys(state.months).forEach(k => {
    const m = state.months[k];
    m.expenses.forEach(x => {
      if (kind === 'acc' && x.account === item.id) used++;
      if (kind === 'met' && x.method === item.id) used++;
      if (kind === 'par' && x.party === item.id) used++;
    });
    (m.repayments || []).forEach(r => { if (kind === 'par' && r.party === item.id) used++; });
  });
  openModal({
    title: 'Delete ' + item.name + '?',
    body: '<p>' + (used ? used + ' existing entr' + (used === 1 ? 'y keeps' : 'ies keep') +
          ' the old name in history but will show as unknown.' : 'Nothing uses it.') + '</p>',
    actions: [
      { label: 'Keep' },
      { label: 'Delete', kind: 'btn-danger', onClick: () => {
          const arr = listFor(kind);
          const idx = arr.map(x => x.id).indexOf(item.id);
          if (idx > -1) arr.splice(idx, 1);
          tombstone(item.id);       // or the next sync hands it straight back
          save(); renderAll(); toast('Deleted');
        } }
    ]
  });
}

['#accountList', '#methodList', '#partySetupList'].forEach(sel => {
  $(sel).addEventListener('click', e => {
    const acc = e.target.closest('[data-editacc]');
    if (acc) { accountModal(accountById(acc.dataset.editacc)); return; }
    const ren = e.target.closest('[data-ren]');
    const del = e.target.closest('[data-del]');
    const raw = (ren || del) && (ren || del).dataset[ren ? 'ren' : 'del'];
    if (!raw) return;
    /* ids carry their own colon now ("met:cash"), so only the first one
       separates the kind from the id — splitting on every colon looked up
       "met" as an id, found nothing, and silently did nothing at all */
    const cut = raw.indexOf(':');
    const kind = raw.slice(0, cut), id = raw.slice(cut + 1);
    const item = byId(listFor(kind), id);
    if (!item) return;
    if (ren) simpleModal(kind, item); else deleteSimple(kind, item);
  });
});
$('#addAccountBtn').addEventListener('click', () => accountModal(null));
$('#addMethodBtn').addEventListener('click', () => simpleModal('met', null));
$('#addPartyBtn').addEventListener('click', () => simpleModal('par', null));

function accountModal(a) {
  const isNew = !a;
  const type = a ? a.type : 'bank';
  openModal({
    title: isNew ? 'New account' : 'Edit account',
    body:
      '<div class="form">' +
        '<label class="field"><span>Name</span><input type="text" id="mAccName" maxlength="34" value="' + esc(a ? a.name : '') + '"></label>' +
        '<span class="field-label">Type</span>' +
        '<div class="seg" id="mAccType">' +
          ['bank', 'card', 'cash'].map(t =>
            '<button type="button" class="seg-btn' + (t === type ? ' active' : '') + '" data-type="' + t + '">' +
            (t === 'bank' ? 'Bank' : t === 'card' ? 'Credit card' : 'Cash') + '</button>').join('') +
        '</div>' +
        '<div id="mAccUseBox"' + (type === 'card' ? ' hidden' : '') + '>' +
          '<span class="field-label">Use</span>' +
          '<div class="seg" id="mAccUse">' +
            [['spend', 'Spending'], ['save', 'Saving']].map(u =>
              '<button type="button" class="seg-btn' + ((u[0] === 'save') === !!(a && a.saving) ? ' active' : '') + '" data-use="' + u[0] + '">' + u[1] + '</button>').join('') +
          '</div>' +
          '<p class="hint">Saving accounts are left out of Available to spend and shown on their own.</p>' +
        '</div>' +
        '<div id="mAccCard"' + (type === 'card' ? '' : ' hidden') + '>' +
          '<div class="field-row">' +
            '<label class="field"><span>Bill generated on</span><input type="number" id="mAccBill" inputmode="numeric" min="1" max="28" value="' + (a && a.billDay || 17) + '"></label>' +
            '<label class="field"><span>Payment due on</span><input type="number" id="mAccDue" inputmode="numeric" min="1" max="28" value="' + (a && a.dueDay || 6) + '"></label>' +
          '</div>' +
          '<p class="hint">Used for the month-end reminder. Card spending is tracked by calendar month, matching how you clear it.</p>' +
        '</div>' +
        '<div class="field-row">' +
          '<label class="field"><span>Starting balance</span>' +
          '<input type="number" id="mAccOpen" inputmode="decimal" step="1" value="' +
            (a ? (a.type === 'card' ? Math.max(0, -(Number(a.opening) || 0)) : (Number(a.opening) || 0)) : 0) + '"></label>' +
          '<label class="field"><span>As of</span>' +
          '<input type="month" id="mAccOpenM" value="' + esc((a && a.openingMonth) || viewMonth) + '"></label>' +
        '</div>' +
        '<p class="hint">For a credit card, enter what you owed at that point. Every later month opens where the previous one closed.</p>' +
      '</div>',
    onOpen: () => {
      $$('#mAccType .seg-btn').forEach(b => b.addEventListener('click', () => {
        $$('#mAccType .seg-btn').forEach(x => x.classList.remove('active'));
        b.classList.add('active');
        $('#mAccCard').hidden = b.dataset.type !== 'card';
        $('#mAccUseBox').hidden = b.dataset.type === 'card';
      }));
      $$('#mAccUse .seg-btn').forEach(b => b.addEventListener('click', () => {
        $$('#mAccUse .seg-btn').forEach(x => x.classList.remove('active'));
        b.classList.add('active');
      }));
    },
    actions: [
      isNew ? { label: 'Cancel' } : { label: 'Delete', kind: 'btn-danger', onClick: () => {
        setTimeout(() => deleteSimple('acc', a), 0);
      } },
      { label: 'Save', kind: 'btn-primary', onClick: () => {
          const name = $('#mAccName').value.trim();
          if (!name) { toast('Name is required'); return false; }
          const t = $('#mAccType .seg-btn.active').dataset.type;
          const rec = a || { id: uid() };
          rec.name = name; rec.type = t;
          if (t !== 'card' && $('#mAccUse .seg-btn.active').dataset.use === 'save') rec.saving = true;
          else delete rec.saving;   // a card is always spending
          if (t === 'card') {
            rec.billDay = Math.min(28, Math.max(1, parseInt($('#mAccBill').value, 10) || 17));
            rec.dueDay = Math.min(28, Math.max(1, parseInt($('#mAccDue').value, 10) || 6));
          }
          const open = parseFloat($('#mAccOpen').value) || 0;
          rec.opening = t === 'card' ? -Math.abs(open) : open;
          rec.openingMonth = $('#mAccOpenM').value || viewMonth;
          if (isNew) state.accounts.push(rec);
          save(); renderSetup(); renderPickers(); renderMonth(); toast('Saved');
        } }
    ]
  });
}

/* Typing a budget used to need a blur or Enter to stick, and anything the
   number box could not parse — a blank, or "5,000" with its comma — silently
   became zero. Now it commits as you type and simply ignores what it cannot
   read, leaving the old figure alone. */
let budgetTimer = null;
function commitBudget(inp, redraw) {
  const b = budgetById(inp.dataset.amt);
  if (!b) return;
  const raw = String(inp.value).replace(/[,\s]/g, '').split(curSym).join('');
  if (raw === '') return;                      // an empty box is mid-edit, not zero
  const n = parseFloat(raw);
  if (!isFinite(n) || n < 0) return;
  if (n === amountIn(b, viewMonth)) return;
  setAmountFrom(b, viewMonth, n);
  save();
  renderMonth();
  if (redraw) renderSetup();
}
$('#budgetList').addEventListener('input', e => {
  const inp = e.target.closest('[data-amt]');
  if (!inp) return;
  clearTimeout(budgetTimer);
  budgetTimer = setTimeout(() => commitBudget(inp, false), 400);
});
$('#budgetList').addEventListener('change', e => {
  const inp = e.target.closest('[data-amt]');
  if (!inp) return;
  clearTimeout(budgetTimer);
  commitBudget(inp, true);
});
$('#budgetList').addEventListener('click', e => {
  const del = e.target.closest('[data-delcat]');
  if (del) {
    const b = budgetById(del.dataset.delcat);
    if (b) confirmDeleteCategory(b);
    return;
  }
  const btn = e.target.closest('[data-editcat]');
  if (btn) categoryModal(budgetById(btn.dataset.editcat));
});
$('#addCatBtn').addEventListener('click', () => categoryModal(null));

$('#yearStartSeg').addEventListener('click', e => {
  const b = e.target.closest('[data-ys]');
  if (!b || +b.dataset.ys === state.yearStart) return;
  state.yearStart = +b.dataset.ys;
  insYearStart = null;                 // the year view recalculates from the month on screen
  save(); renderSetup();
  toast(state.yearStart === 4 ? 'Year view: April to March' : 'Year view: January to December');
});

$('#defaultIncome').addEventListener('change', () => {
  state.defaultIncome = Math.max(0, parseFloat($('#defaultIncome').value) || 0);
  save();
});

function categoryModal(b) {
  const cur = monthKeyOf(new Date());
  const isNew = !b;
  const every = b ? (b.everyMonths || 1) : 1;
  const anchor = b ? nextDue(b, cur) : cur;
  openModal({
    title: isNew ? 'New category' : 'Edit category',
    body:
      '<div class="form">' +
        '<label class="field"><span>Name</span><input type="text" id="mCatName" maxlength="34" value="' + esc(b ? b.name : '') + '"></label>' +
        '<label class="field"><span>Amount per occurrence <em>· from ' + esc(monthLabel(viewMonth, true)) + ' on</em></span>' +
        '<input type="number" id="mCatAmt" inputmode="decimal" step="1" min="0" value="' + (b ? amountIn(b, viewMonth) : '') + '"></label>' +
        '<div class="field-row">' +
          '<label class="field"><span>Repeats every (months)</span><input type="number" id="mCatEvery" inputmode="numeric" step="1" min="1" max="12" value="' + every + '"></label>' +
          '<label class="field"><span>Next due month</span><input type="month" id="mCatAnchor" value="' + anchor + '"></label>' +
        '</div>' +
        '<label class="check-row"><input type="checkbox" id="mCatFixed"' + (b && b.fixed ? ' checked' : '') + '>' +
          '<span class="cr-name">Fixed bill<small>Appears in “Log fixed bills” for one-tap entry</small></span></label>' +
        '<label class="check-row"><input type="checkbox" id="mCatTrack"' + (b && b.track ? ' checked' : '') + '>' +
          '<span class="cr-name">No budget — just track<small>Records the spending and never counts as over budget</small></span></label>' +
        (isNew ? '<label class="check-row"><input type="checkbox" id="mCatOnce">' +
          '<span class="cr-name">Only ' + esc(monthLabel(viewMonth, true)) + '<small>A one-off — it will not carry into later months</small></span></label>' : '') +
        '<p class="hint">Use 1 for a normal monthly budget, 2 for EB, 3 for the wifi bill.</p>' +
      '</div>',
    actions: [
      isNew ? { label: 'Cancel' }
            : { label: 'Delete', kind: 'btn-danger', onClick: () => confirmDeleteCategory(b) },
      isNew || state.budgets.length < 2 ? null
            : { label: 'Merge', onClick: () => { setTimeout(() => mergeCategoryModal(b), 0); } },
      { label: 'Save', kind: 'btn-primary', onClick: () => {
          const name = $('#mCatName').value.trim();
          const amt = parseFloat($('#mCatAmt').value);
          if (!name) { toast('Name is required'); return false; }
          if (!(amt >= 0)) { toast('Enter an amount'); return false; }
          const ev = Math.min(12, Math.max(1, parseInt($('#mCatEvery').value, 10) || 1));
          const an = $('#mCatAnchor').value || cur;
          const fixed = $('#mCatFixed').checked;
          const track = $('#mCatTrack').checked;
          if (isNew) {
            // a new category starts in the month on screen, so earlier months never see it
            const nb = { id: uid(), name: name, amount: track ? 0 : amt, everyMonths: ev, anchor: an, fixed: fixed, track: track, from: viewMonth };
            if ($('#mCatOnce').checked) nb.until = viewMonth;
            state.budgets.push(nb);
          } else {
            b.name = name; b.everyMonths = ev; b.anchor = an; b.fixed = fixed; b.track = track;
            const n = track ? 0 : amt;
            if (n !== amountIn(b, viewMonth)) setAmountFrom(b, viewMonth, n);
          }
          save(); renderSetup(); renderMonth(); renderPickers(); toast('Saved');
        } }
    ]
  });
}

/* ------------------------------------------------------------
   Merging two categories.

   Deleting one and renaming the other would strand every expense the
   deleted category held — they would survive, but as "Uncategorised".
   A merge re-points them instead, including the plan snapshot inside
   closed months, so history keeps adding up to exactly what it did
   before. The merged-away id is tombstoned, or the next sync with the
   other device would hand it straight back.
   ------------------------------------------------------------ */
function mergeCategoryModal(from) {
  const others = budgetsIn(viewMonth).filter(b => b.id !== from.id);
  if (!others.length) { toast('Nothing to merge into'); return; }

  let used = 0;
  Object.keys(state.months).forEach(k => {
    used += state.months[k].expenses.filter(x => x.cat === from.id).length;
  });
  const target = others[0].id;

  openModal({
    title: 'Merge ' + from.name + ' into…',
    body:
      '<p>Every one of ' + from.name + '\'s ' + used + ' expense' + (used === 1 ? '' : 's') +
      ' moves to the category you pick, in this month and every past one. ' + esc(from.name) +
      ' is then removed. Your totals do not change.</p>' +
      '<div class="cat-picker compact" id="mMergeTo">' + pickerHTML(others, target) + '</div>' +
      '<input type="hidden" id="mMergeToVal" value="' + esc(target) + '">' +
      '<label class="check-row" style="margin-top:14px"><input type="checkbox" id="mMergeBudget" checked>' +
        '<span class="cr-name">Add the budgets together<small>' +
        fmt(amountIn(from, viewMonth)) + ' joins whatever the other category is set to</small></span></label>' +
      '<div class="form"><label class="field"><span>Call it</span>' +
        '<input type="text" id="mMergeName" maxlength="34" value="' + esc(nameOf(state.budgets, target)) + '"></label></div>',
    onOpen: () => {
      wirePicker($('#mMergeTo'), $('#mMergeToVal'), id => {
        // the name follows the target unless it has been edited by hand
        const el = $('#mMergeName');
        if (!el.dataset.touched) el.value = nameOf(state.budgets, id);
      });
      $('#mMergeName').addEventListener('input', e => { e.target.dataset.touched = '1'; });
    },
    actions: [
      { label: 'Cancel' },
      { label: 'Merge', kind: 'btn-primary', onClick: () => {
          const toId = $('#mMergeToVal').value;
          const to = budgetById(toId);
          if (!to || to.id === from.id) { toast('Pick a category to merge into'); return false; }
          const addBudget = $('#mMergeBudget').checked;

          let moved = 0;
          Object.keys(state.months).forEach(k => {
            const m = state.months[k];
            m.expenses.forEach(x => { if (x.cat === from.id) { x.cat = toId; x.ts = Date.now(); moved++; } });
            // a closed month keeps its own plan — fold the old line into the new one
            if (m.plan && Object.prototype.hasOwnProperty.call(m.plan, from.id)) {
              m.plan[toId] = (m.plan[toId] || 0) + m.plan[from.id];
              delete m.plan[from.id];
            }
          });

          if (addBudget) setAmountFrom(to, viewMonth, amountIn(to, viewMonth) + amountIn(from, viewMonth));
          const newName = $('#mMergeName').value.trim();
          if (newName) to.name = newName;
          state.budgets = state.budgets.filter(b => b.id !== from.id);
          tombstone(from.id);

          save(); renderAll();
          toast(moved + ' expense' + (moved === 1 ? '' : 's') + ' moved into ' + to.name);
        } }
    ]
  });
}

/* Deleting removes a category from the month on screen onward. Earlier months
   keep it — its budget and its expenses — exactly as they were. Only a category
   that never ran before this month is removed outright. */
function confirmDeleteCategory(b) {
  const key = viewMonth;
  const outright = !!b.from && b.from >= key;
  let used = 0;
  Object.keys(state.months).forEach(k => {
    if (outright || k >= key) used += state.months[k].expenses.filter(x => x.cat === b.id).length;
  });
  setTimeout(() => openModal({
    title: 'Delete ' + b.name + '?',
    body: '<p>' + (outright
        ? 'It is removed completely — it was not used before ' + esc(monthLabel(key, true)) + '.'
        : 'It is removed from ' + esc(monthLabel(key, true)) + ' on. Earlier months keep it, with its budget and expenses.') + '</p>' +
      (used ? '<p>' + used + ' expense' + (used === 1 ? '' : 's') + ' from ' + esc(monthLabel(key, true)) + ' on ' +
        (outright ? 'will show as "Uncategorised".' : 'stay listed under ' + esc(b.name) + ', with no budget.') + '</p>' : ''),
    actions: [
      { label: 'Keep' },
      { label: 'Delete', kind: 'btn-danger', onClick: () => {
          if (outright) {
            state.budgets = state.budgets.filter(x => x.id !== b.id);
            tombstone(b.id);          // or the next sync hands it straight back
          } else {
            b.until = monthShift(key, -1);
          }
          save(); renderAll(); toast(outright ? 'Category deleted' : b.name + ' removed from ' + monthLabel(key, true) + ' on');
        } }
    ]
  }), 0);
}

/* ============================================================
   DATA
   ============================================================ */
function download(filename, text, mime) {
  const blob = new Blob([text], { type: (mime || 'application/json') + ';charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

$('#backupBtn').addEventListener('click', () => {
  state.lastBackup = new Date().toISOString();
  save();
  download('kanakku-vazhakku-' + todayStr() + '.json', JSON.stringify(state, null, 2));
  renderSetup();
  toast('Backup downloaded');
});

$('#csvBtn').addEventListener('click', () => {
  /* Every kind of entry, so the file can be checked line by line against a bank
     statement. Money that only moves between your own accounts — transfers and
     card settlements — names both sides, and is never spending. */
  const rows = [['Month', 'Date', 'Type', 'Category / Person', 'Amount', 'Account', 'To account', 'Method', 'Note']];
  const acct = id => nameOf(state.accounts, id);
  Object.keys(state.months).sort().forEach(k => {
    const m = state.months[k];
    const out = [];
    (m.income || []).forEach(x =>
      out.push([k, x.date, 'income', x.source || 'Income', x.amount, acct(x.account), '', '', '']));
    (m.expenses || []).forEach(x =>
      out.push([k, x.date, x.type === 'reimb' ? 'family-paid' : 'expense',
        x.type === 'reimb' ? nameOf(state.parties, x.party, 'Family') : nameOf(state.budgets, x.cat, 'Uncategorised'),
        x.amount, acct(x.account), '', nameOf(state.methods, x.method), x.note || '']));
    (m.repayments || []).forEach(r =>
      out.push([k, r.date, r.adjust ? 'family-adjust' : 'family-received',
        nameOf(state.parties, r.party, 'Family'), r.amount, acct(r.account), '', '', r.note || '']));
    (m.transfers || []).forEach(t =>
      out.push([k, t.date, 'transfer', 'Moved between accounts', t.amount, acct(t.from), acct(t.to), '', t.note || '']));
    (m.settlements || []).forEach(t =>
      out.push([k, t.date, 'card-settlement', 'Paid ' + nameOf(state.accounts, t.account, 'card'),
        t.amount, acct(t.from), acct(t.account), '', '']));
    (m.adjusts || []).forEach(a =>
      out.push([k, a.date, 'balance-correction', 'Correct balance', a.amount, acct(a.account), '', '', a.note || 'set by hand']));
    (m.splits || []).forEach(t =>
      out.push([k, t.date, 'between-us', nameOf(state.people, t.from) + ' paid ' + nameOf(state.people, t.to),
        t.amount, '', '', '', '']));
    out.sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
    out.forEach(r => rows.push(r));
  });
  const csv = rows.map(r => r.map(cell => {
    const s = String(cell == null ? '' : cell);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }).join(',')).join('\r\n');
  download('budget-export-' + todayStr() + '.csv', csv, 'text/csv');
  toast('CSV downloaded');
});

/* Turning a picked file into state, with an explanation when it is the
   wrong file. Pure so it can be tested directly. */
function readBackup(text) {
  text = String(text == null ? '' : text).replace(/^﻿/, '').trim();
  if (!text) return { error: 'That file is empty.' };

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    if (/^Month,Date,/i.test(text)) {
      return { error: 'That is the CSV export, not the backup. Pick the file named kanakku-vazhakku-….json.' };
    }
    if (/^</.test(text)) {
      return { error: 'That is a web page, not a backup — a share link was saved instead of the file. Download the file itself and retry.' };
    }
    return { error: 'That file is not valid JSON. Pick the file named kanakku-vazhakku-….json.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { error: 'That file does not contain budget data. Pick the file named kanakku-vazhakku-….json.' };
  }

  // tolerate a backup that something has wrapped in an outer object
  let s = parsed;
  if (!s.months && !s.budgets) {
    const inner = Object.keys(s).map(k => s[k])
      .filter(v => v && typeof v === 'object' && !Array.isArray(v) && (v.months || v.budgets))[0];
    if (inner) s = inner;
  }

  if (!s.months && !s.budgets) {
    if (s.start_url || s.icons || s.short_name) {
      return { error: 'That is the app’s manifest file, not your data. Pick the file named kanakku-vazhakku-….json.' };
    }
    const keys = Object.keys(parsed).slice(0, 4).join(', ');
    return { error: 'This JSON has no budget data in it' + (keys ? ' — it contains: ' + keys : '') +
                    '. Pick the file named kanakku-vazhakku-….json.' };
  }

  // one of the two may legitimately be missing; migrate() fills the rest in
  if (!s.months || typeof s.months !== 'object') s.months = {};
  if (!Array.isArray(s.budgets) || !s.budgets.length) s.budgets = null;

  let entries = 0;
  Object.keys(s.months).forEach(k => {
    const m = s.months[k] || {};
    ['income', 'expenses', 'repayments', 'settlements', 'reserves', 'splits', 'adjusts', 'transfers'].forEach(list => {
      if (Array.isArray(m[list])) entries += m[list].length;
    });
  });

  return {
    state: s,
    summary: {
      months: Object.keys(s.months).length,
      entries: entries,
      categories: s.budgets ? s.budgets.length : 0,
      hasClientId: !!(s.drive && s.drive.clientId)
    }
  };
}

function restoreProblem(msg) {
  openModal({
    title: 'That file will not restore',
    body: '<p>' + esc(msg) + '</p><p>The backup is the file you get from <strong>Backup (JSON)</strong> ' +
          'on the other device. Its name looks like <code>kanakku-vazhakku-2026-08-12.json</code>.</p>',
    actions: [{ label: 'OK', kind: 'btn-primary' }]
  });
}

$('#restoreBtn').addEventListener('click', () => $('#restoreFile').click());
$('#restoreFile').addEventListener('change', e => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onerror = () => restoreProblem('That file could not be read. Save it to the phone’s storage first, then pick it from there.');
  reader.onload = () => {
    const res = readBackup(reader.result);
    if (res.error) { restoreProblem(res.error); return; }
    const n = res.summary;
    openModal({
      title: 'Restore this backup?',
      body:
        '<div class="stat-lines">' +
          line('Months', String(n.months)) +
          line('Entries', String(n.entries)) +
          line('Categories', String(n.categories || 'default set')) +
          (n.hasClientId ? line('Drive client ID', 'included') : '') +
        '</div>' +
        '<p>This replaces everything currently on this device.</p>',
      actions: [
        { label: 'Cancel' },
        { label: 'Restore', kind: 'btn-primary', onClick: () => {
            state = migrate(res.state);
            save(); viewMonth = monthKeyOf(new Date());
            renderAll(); toast('Backup restored');
          } }
      ]
    });
  };
  reader.readAsText(file);
  e.target.value = '';
});

$('#wipeBtn').addEventListener('click', () => {
  openModal({
    title: 'Erase everything?',
    body: '<p>All months, income and expenses on this device will be deleted permanently. Take a backup first if you are not sure.</p>',
    actions: [
      { label: 'Cancel' },
      { label: 'Erase all', kind: 'btn-danger', onClick: () => {
          state = defaultState();
          save(); viewMonth = monthKeyOf(new Date());
          renderAll(); toast('All data erased');
        } }
    ]
  });
});

/* ============================================================
   MERGE

   Two people on two devices both add expenses between syncs, so
   "whichever file was saved last wins" would silently eat one of
   them. Instead every list is merged entry by entry:
     - entries are unioned by id
     - the same id on both sides resolves to the newer ts
     - anything with a tombstone on either side stays deleted
   Only settings (budgets, accounts, the plan) fall back to
   whole-value last-write-wins, because those change rarely and
   are not append-heavy.
   ============================================================ */
function mergeStates(local, remote) {
  const lT = Date.parse(local.updatedAt || 0) || 0;
  const rT = Date.parse(remote.updatedAt || 0) || 0;
  const newer = rT > lT ? remote : local;
  const older = rT > lT ? local : remote;

  const deleted = Object.assign({}, local.deleted || {}, remote.deleted || {});

  const out = {
    v: SCHEMA,
    defaultIncome: newer.defaultIncome,
    yearStart: newer.yearStart || older.yearStart || 1,
    lastBackup: newer.lastBackup || older.lastBackup,
    dismissed: Object.assign({}, older.dismissed || {}, newer.dismissed || {}),
    budgets: mergeConfig(local.budgets, remote.budgets, deleted, rT > lT),
    accounts: mergeConfig(local.accounts, remote.accounts, deleted, rT > lT),
    methods: mergeConfig(local.methods, remote.methods, deleted, rT > lT),
    parties: mergeConfig(local.parties, remote.parties, deleted, rT > lT),
    people: mergeConfig(local.people, remote.people, deleted, rT > lT),
    me: local.me,                       // whose device this is never comes from the other side
    savingsAdjust: mergeList(local.savingsAdjust, remote.savingsAdjust, deleted),
    deleted: prune(deleted),
    drive: local.drive,                 // client id / file id are per-device
    updatedAt: new Date().toISOString(),
    months: {}
  };

  const keys = {};
  Object.keys(local.months || {}).forEach(k => { keys[k] = true; });
  Object.keys(remote.months || {}).forEach(k => { keys[k] = true; });

  Object.keys(keys).forEach(k => {
    const a = (local.months || {})[k] || {};
    const b = (remote.months || {})[k] || {};
    const preferB = rT > lT;
    out.months[k] = {
      income:      mergeList(a.income, b.income, deleted),
      expenses:    mergeList(a.expenses, b.expenses, deleted),
      repayments:  mergeList(a.repayments, b.repayments, deleted),
      settlements: mergeList(a.settlements, b.settlements, deleted),
      reserves:    mergeList(a.reserves, b.reserves, deleted),
      splits:      mergeList(a.splits, b.splits, deleted),
      adjusts:     mergeList(a.adjusts, b.adjusts, deleted),
      transfers:   mergeList(a.transfers, b.transfers, deleted),
      closed: !!(preferB ? (b.closed !== undefined ? b.closed : a.closed)
                         : (a.closed !== undefined ? a.closed : b.closed)),
      closedAt: (preferB ? b.closedAt : a.closedAt) || a.closedAt || b.closedAt || null,
      plan: (preferB ? b.plan : a.plan) || a.plan || b.plan || null
    };
  });

  return migrate(out);
}

function mergeList(a, b, deleted) {
  const seen = {};
  (a || []).concat(b || []).forEach(item => {
    if (!item || !item.id || deleted[item.id]) return;
    const prev = seen[item.id];
    if (!prev || (item.ts || 0) > (prev.ts || 0)) seen[item.id] = item;
  });
  return Object.keys(seen).map(id => seen[id]);
}

/* settings: union by id, conflicts resolved toward the newer document */
function mergeConfig(a, b, deleted, preferB) {
  const first = preferB ? (b || []) : (a || []);
  const second = preferB ? (a || []) : (b || []);
  const out = [], seen = {};
  first.concat(second).forEach(item => {
    if (!item || !item.id || deleted[item.id] || seen[item.id]) return;
    seen[item.id] = true;
    out.push(item);
  });
  return out;
}

/* tombstones are only needed until every device has synced past them */
function prune(deleted) {
  const cutoff = Date.now() - 180 * 24 * 3600 * 1000;
  const out = {};
  Object.keys(deleted).forEach(id => { if (deleted[id] > cutoff) out[id] = deleted[id]; });
  return out;
}

/* ---------------- Google Drive sync ---------------- */
/* Phones mangle a pasted client ID — stray spaces, smart quotes, a stray
   newline from an email. Strip all of that before it reaches Google, which
   would otherwise just say "invalid_client". */
function normalizeClientId(v) {
  return String(v || '')
    .replace(/[\s ​]+/g, '')
    .replace(/^[<"'`]+|[>"'`,.;]+$/g, '');
}
function clientIdProblem(v) {
  if (!v) return 'Paste the client ID first.';
  if (!/\.apps\.googleusercontent\.com$/.test(v)) {
    return 'That does not look like a client ID — it must end in .apps.googleusercontent.com';
  }
  if (v.length < 30) return 'That looks too short — some characters are missing.';
  if (!/^[0-9]/.test(v)) return 'A client ID starts with digits. Check you copied the whole thing.';
  return null;
}

let driveEditing = false;

function renderDriveBox() {
  const d = state.drive || {};
  const box = $('#driveBox');
  const status = on => '<p class="drive-state' + (on ? ' on' : '') + '">' +
    (on ? 'Connected — this device syncs to your Drive.'
        : 'Not connected — this device keeps its own data, on its own.') + '</p>';

  if (!d.clientId || driveEditing) {
    box.innerHTML =
      status(false) +
      '<div class="form"><label class="field"><span>Google OAuth client ID</span>' +
      '<input type="text" id="driveId" autocapitalize="off" autocorrect="off" spellcheck="false" ' +
        'inputmode="url" placeholder="…apps.googleusercontent.com" value="' + esc(d.clientId || '') + '"></label>' +
      '<button class="btn-primary" id="driveSave">Connect Google Drive</button>' +
      (d.clientId ? '<button class="btn-ghost" id="driveCancelEdit">Cancel</button>' : '') +
      '</div>' +
      '<p class="hint">Do not have a client ID? ' +
        '<span class="link-inline" id="driveHelp">Show me how to get one</span> — ' +
        'about fifteen minutes, once, and it is free.</p>';
    $('#driveHelp').addEventListener('click', driveHelpModal);
    $('#driveSave').addEventListener('click', () => {
      const v = normalizeClientId($('#driveId').value);
      const problem = clientIdProblem(v);
      if (problem) { toast(problem); return; }
      state.drive.clientId = v;
      state.drive.fileId = null;          // a different client may see a different file
      driveEditing = false;
      window.BPDrive.signOut();
      save(); renderSetup();
      /* saving the ID is not the thing anybody wanted — connecting is */
      driveSync();
    });
    const cancel = $('#driveCancelEdit');
    if (cancel) cancel.addEventListener('click', () => { driveEditing = false; renderSetup(); });
    return;
  }

  const tail = d.clientId.length > 34 ? '…' + d.clientId.slice(-34) : d.clientId;
  box.innerHTML =
    status(true) +
    '<div class="btn-grid"><button class="btn-primary" id="driveSync">Sync now</button>' +
    '<button class="btn-secondary" id="driveEdit">Change ID</button></div>' +
    '<label class="check-row"><input type="checkbox" id="driveAuto"' + (d.auto === false ? '' : ' checked') + '>' +
      '<span class="cr-name">Sync automatically' +
      '<small>On opening the app, and a few seconds after you add something</small></span></label>' +
    '<div class="btn-grid"><button class="btn-secondary" id="driveRestore">Restore from Drive</button></div>' +
    '<p class="hint">Your data lives in one file in your own Drive called ' +
      '<code>' + esc(window.BPDrive.FILENAME) + '</code>. Syncing writes it. ' +
      'You can open, download or delete it like any other file you own.</p>' +
    '<p class="hint"><span id="syncStatus"></span>' +
      (syncNeedsSignIn ? '<strong>Auto-sync needs you to sign in again — tap Sync now.</strong><br>' : '') +
      (d.syncedAt ? 'Last synced ' + new Date(d.syncedAt).toLocaleString(CUR.locale) : 'Not synced yet.') + '<br>' +
      'Using <code>' + esc(tail) + '</code>' +
      ' · <span class="link-inline" id="driveForget">forget this ID</span></p>';
  $('#driveSync').addEventListener('click', driveSync);
  $('#driveAuto').addEventListener('change', e => {
    state.drive.auto = e.target.checked;
    save();
    toast(e.target.checked ? 'Auto-sync on' : 'Auto-sync off — use Sync now');
  });
  $('#driveRestore').addEventListener('click', restoreFromDrive);
  $('#driveEdit').addEventListener('click', () => { driveEditing = true; renderSetup(); });
  $('#driveForget').addEventListener('click', () => {
    state.drive = { clientId: '', fileId: null, lastSync: null, syncedAt: null };
    driveEditing = false;
    window.BPDrive.signOut(); save(); renderSetup();
  });
}

/* The client ID is the one genuinely awkward part of this app, and pointing at
   a README from a phone is not help. These are the same steps as SETUP.md,
   short enough to follow with the Google console open in another tab. */
function driveHelpModal() {
  openModal({
    title: 'Getting a Google client ID',
    body:
      '<p>Google makes every app identify itself. You are creating an identity for ' +
        '<em>your own copy</em> — which is exactly why the file lands in your Drive and ' +
        'nobody else can reach it. It is free.</p>' +
      '<ol class="steps">' +
        '<li><b>Make a project.</b> Go to <code>console.cloud.google.com</code>, sign in, ' +
          'and use the project dropdown at the top → <b>New Project</b>. Call it anything. ' +
          'Wait until the top bar shows it.</li>' +
        '<li><b>Turn on the Drive API.</b> <b>APIs &amp; Services → Library</b>, search ' +
          '<b>Google Drive API</b>, click <b>Enable</b>.</li>' +
        '<li><b>Set up the consent screen.</b> Go to ' +
          '<code>console.cloud.google.com/auth/audience</code>. App name anything, audience ' +
          '<b>External</b>, your email as the contact. Leave it in <b>Testing</b>.</li>' +
        '<li><b>Add yourself as a test user.</b> On that same page, <b>Test users → + Add ' +
          'users</b> → your own Gmail address → <b>Save</b>. ' +
          '<em>Skipping this is the single most common reason sign-in fails.</em></li>' +
        '<li><b>Create the ID.</b> <b>Credentials → + Create credentials → OAuth client ID</b>, ' +
          'type <b>Web application</b>. Under <b>Authorised JavaScript origins</b> add exactly:' +
          '<br><code>' + esc(location.origin) + '</code><br>' +
          'No trailing slash, no page name. Then <b>Create</b> and copy the ID.</li>' +
        '<li><b>Paste it here</b> and tap <b>Sync now</b>. Google will warn that the app is ' +
          'not verified — that is your own app in testing, so choose <b>Advanced → Go to…</b> ' +
          'and continue.</li>' +
      '</ol>' +
      '<p class="hint">On your second device, paste the <em>same</em> ID and sign in with the ' +
        '<em>same</em> Google account. Do not retype it by hand — take a Backup here and ' +
        'Restore it there, and the ID travels with it.</p>',
    actions: [{ label: 'Got it', kind: 'btn-primary' }]
  });
}

function countEntries(s) {
  let n = 0;
  Object.keys(s.months || {}).forEach(k => {
    const m = s.months[k];
    n += (m.income || []).length + (m.expenses || []).length +
         (m.repayments || []).length + (m.settlements || []).length +
         (m.reserves || []).length + (m.splits || []).length + (m.adjusts || []).length +
         (m.transfers || []).length;
  });
  return n;
}

/* ---------------- syncing ----------------
   Manual "Sync now" is interactive: it may open Google's sign-in and it
   always reports what happened. Auto-sync is the quiet version — it only
   runs when a token can be got without a popup, says nothing unless it
   actually pulled something in, and never nags on failure. */
let syncing = false;
let autoTimer = null;
let lastAutoSync = 0;
let syncNeedsSignIn = false;

const autoSyncOn = () => !!(state.drive && state.drive.clientId && state.drive.auto !== false);

function scheduleAutoSync() {
  if (syncing || !autoSyncOn()) return;
  clearTimeout(autoTimer);
  autoTimer = setTimeout(() => runSync(false), 15000);
}

function runSync(interactive) {
  const d = state.drive;
  if (!d || !d.clientId) { if (interactive) toast('Add the client ID first'); return Promise.resolve(); }
  if (syncing) return Promise.resolve();
  if (!interactive && !autoSyncOn()) return Promise.resolve();

  syncing = true;
  clearTimeout(autoTimer);
  lastAutoSync = Date.now();
  if (interactive) toast('Contacting Drive…');
  setSyncStatus('Syncing…');

  return window.BPDrive.fetchRemote(d.clientId).then(res => {
    if (!res.remote) {
      return window.BPDrive.push(d.clientId, state, res.fileId).then(id => {
        stampSync(id);
        syncNeedsSignIn = false;
        if (interactive) toast('Uploaded to Drive');
      });
    }

    const before = countEntries(state);
    const merged = mergeStates(state, res.remote);
    const gained = countEntries(merged) - before;

    state = merged;
    save(true);                       // keep the merged updatedAt; do not restamp
    return window.BPDrive.push(state.drive.clientId, state, res.fileId).then(id => {
      stampSync(id);
      syncNeedsSignIn = false;
      if (gained > 0 || interactive) renderAll();
      else renderDriveBoxIfVisible();
      if (gained > 0) {
        toast('Synced · ' + gained + ' new entr' + (gained === 1 ? 'y' : 'ies') + ' from your other device');
      } else if (interactive) {
        toast('Synced · everything up to date');
      }
    });
  }).catch(err => {
    console.warn('sync failed', err);
    if (interactive) {
      toast(err.message);
    } else {
      // silent token refresh failed — surface it quietly, do not interrupt
      syncNeedsSignIn = true;
    }
  }).then(() => {
    syncing = false;
    setSyncStatus('');
    renderDriveBoxIfVisible();
  });
}

function driveSync() { runSync(true); }

/* Pulling everything back onto a device that has nothing — a new phone, a
   cleared browser. Ordinary syncing merges; this deliberately replaces, which
   is what somebody staring at an empty app actually wants. */
function restoreFromDrive() {
  const d = state.drive;
  if (!d || !d.clientId) { toast('Add the client ID first'); return; }
  toast('Fetching from Drive…');
  window.BPDrive.fetchRemote(d.clientId, true)
    .then(res => {
      if (!res.remote) { restoreProblem('There is nothing in your Drive yet — tap Sync now first.'); return; }
      const parsed = readBackup(JSON.stringify(res.remote));
      if (parsed.error) { restoreProblem(parsed.error); return; }
      const n = parsed.summary;
      openModal({
        title: 'Replace this device with your Drive copy?',
        body:
          '<div class="stat-lines">' +
            line('Months', String(n.months)) +
            line('Entries', String(n.entries)) +
            line('Categories', String(n.categories || 'none')) +
          '</div>' +
          '<p>This replaces everything on this device with what is in your Drive. ' +
          'Anything here that has not been synced yet will be lost.</p>',
        actions: [
          { label: 'Cancel' },
          { label: 'Replace', kind: 'btn-primary', onClick: () => {
              state = migrate(parsed.state);
              state.drive.fileId = res.fileId;
              setCurrency(state.currency.code, state.currency.locale);
              save(); viewMonth = monthKeyOf(new Date());
              applyModules(); renderAll(); toast('Restored from Drive');
            } }
        ]
      });
    })
    .catch(err => restoreProblem(err.message));
}

function setSyncStatus(text) {
  const el = $('#syncStatus');
  if (el) el.textContent = text;
}
function renderDriveBoxIfVisible() {
  if (!$('#view-setup').hidden) renderDriveBox();
}

function drivePush(fileId, msg) {
  return window.BPDrive.push(state.drive.clientId, state, fileId).then(id => {
    stampSync(id); renderSetup(); toast(msg);
  }).catch(err => toast(err.message));
}
function stampSync(fileId) {
  state.drive.fileId = fileId || state.drive.fileId;
  state.drive.syncedAt = state.updatedAt;
  save(true);
}

/* ============================================================
   REPLANNING

   The first budget was drafted before there was any evidence, and lives
   change — a raise, a move, a child, an EMI paid off. This redraws the
   whole plan from the same four questions first-run setup asks.

   Replacing a plan replaces CATEGORIES, and categories have history
   filed under them. The rule here is that no expense is ever orphaned:
   a category that still holds spending is kept (at zero) rather than
   deleted, the user is told exactly which ones and how much is filed
   there, and the recategorise step is offered immediately rather than
   left for them to discover something is wrong later.
   ============================================================ */

function expensesInCat(catId) {
  const out = [];
  Object.keys(state.months).forEach(k => {
    (state.months[k].expenses || []).forEach(x => {
      if (x.type !== 'reimb' && x.cat === catId) out.push(x);
    });
  });
  return out;
}

let rp = null;

function replanModal() {
  const st = state.setup || {};
  /* Whatever is already marked as a fixed cost IS this person's commitments
     as far as the app is concerned — better than asking them to retype rent. */
  const fromPlan = state.budgets.filter(b => b.fixed && !b.track)
    // a bill every few months counts at its monthly share, which is what the plan has to set aside
    .map(b => ({ name: b.name, amount: Math.round(amortized(b, viewMonth)) }));
  rp = {
    income: st.income || state.defaultIncome || '',
    household: st.household || 1,
    city: st.city || 'city',
    commitments: (fromPlan.length ? fromPlan
      : (st.commitments || []).slice()).concat([{ name: '', amount: '' }])
  };
  openModal({
    title: 'Rebuild the budget plan',
    body: replanFormHTML(),
    onOpen: wireReplanForm,
    actions: [
      { label: 'Cancel' },
      { label: 'Build the plan', kind: 'btn-primary', onClick: () => {
          readReplanForm();
          const income = parseFloat(rp.income) || 0;
          if (income <= 0) { toast('Enter what you earn, so there is something to plan'); return false; }
          setTimeout(replanPreview, 0);
        } }
    ]
  });
}

function replanFormHTML() {
  return '' +
    '<p>Answer these four and the app drafts a whole month. Nothing changes ' +
      'until you see the draft and accept it.</p>' +
    '<div class="form"><label class="field"><span>What reaches your account each month?</span>' +
      '<input type="number" id="rpIncome" inputmode="decimal" value="' + esc(rp.income) +
      '" placeholder="Take-home pay"></label></div>' +
    '<div class="wiz-field"><span class="field-label">What is already spoken for?</span>' +
      '<p class="hint tight">Rent, EMIs, fees — anything that leaves every month whatever ' +
        'else happens. These go in at their exact amount.</p>' +
      '<div id="rpComs">' + rp.commitments.map(rpComRow).join('') + '</div>' +
      '<button type="button" class="btn-ghost wiz-add" id="rpAddCom">+ Add another</button></div>' +
    '<div class="wiz-field"><span class="field-label">How many people does this money feed?</span>' +
      '<div class="wiz-chips" id="rpHouse">' + [1, 2, 3, 4, 5, 6].map(n =>
        '<button type="button" class="cat-chip sm' + (rp.household === n ? ' sel' : '') +
        '" data-house="' + n + '">' + (n === 6 ? '6+' : n) + '</button>').join('') + '</div></div>' +
    '<div class="wiz-field"><span class="field-label">Where do you live?</span>' +
      '<div class="wiz-chips" id="rpCity">' + CITY_TIERS.map(t =>
        '<button type="button" class="cat-chip' + (rp.city === t.id ? ' sel' : '') +
        '" data-city="' + t.id + '">' + esc(t.name) + '</button>').join('') + '</div></div>';
}

const rpComRow = (c, i) =>
  '<div class="wiz-row" data-rpcom="' + i + '">' +
    '<input type="text" class="rp-com-name" maxlength="28" value="' + esc(c.name) + '" placeholder="Rent, EMI, fees…">' +
    '<input type="number" class="rp-com-amt" inputmode="decimal" value="' + esc(c.amount) + '" placeholder="0">' +
    '<button type="button" class="icon-btn rp-com-del" title="Remove">×</button>' +
  '</div>';

function readReplanForm() {
  const inc = $('#rpIncome');
  if (inc) rp.income = inc.value;
  $$('[data-rpcom]').forEach(row => {
    const c = rp.commitments[+row.dataset.rpcom];
    if (!c) return;
    c.name = $('.rp-com-name', row).value;
    c.amount = $('.rp-com-amt', row).value;
  });
}

function wireReplanForm() {
  const body = $('#modalBody');
  const redraw = () => { $('#modalBody').innerHTML = replanFormHTML(); wireReplanForm(); };
  $('#rpAddCom').addEventListener('click', () => {
    readReplanForm(); rp.commitments.push({ name: '', amount: '' }); redraw();
  });
  body.addEventListener('click', e => {
    const h = e.target.closest('[data-house]');
    if (h) { readReplanForm(); rp.household = +h.dataset.house; redraw(); return; }
    const c = e.target.closest('[data-city]');
    if (c) { readReplanForm(); rp.city = c.dataset.city; redraw(); return; }
    const d = e.target.closest('.rp-com-del');
    if (d) {
      readReplanForm();
      rp.commitments.splice(+d.closest('[data-rpcom]').dataset.rpcom, 1);
      if (!rp.commitments.length) rp.commitments.push({ name: '', amount: '' });
      redraw();
    }
  });
}

/* ---------------- the draft, and what it would cost ---------------- */

function replanPreview() {
  // like every plan change in Setup, the new plan runs from the month on screen on
  const key = viewMonth;
  const draft = suggestBudgets({
    income: parseFloat(rp.income) || 0,
    household: rp.household, city: rp.city,
    commitments: rp.commitments.map(c => ({ name: c.name, amount: parseFloat(c.amount) || 0 }))
  }, key);

  const newIds = {};
  draft.budgets.forEach(b => { newIds[b.id] = true; });

  const added = draft.budgets.filter(b => !b.track && !budgetById(b.id));
  // earlier months keep their categories, so only spending from this month on needs a new home
  const leaving = budgetsIn(key).filter(b => !b.track && !newIds[b.id])
    .map(b => ({ budget: b, items: expensesInCat(b.id).filter(x => x.date >= key) }));
  const withHistory = leaving.filter(l => l.items.length);
  const entries = withHistory.reduce((t, l) => t + l.items.length, 0);
  const spent = withHistory.reduce((t, l) =>
    t + l.items.reduce((u, x) => u + (Number(x.amount) || 0), 0), 0);

  const body =
    (draft.tight
      ? '<div class="wiz-warn"><b>This is going to be tight.</b><p>' + fmt(draft.commitments) +
        ' of your ' + fmt(draft.income) + ' is already committed, leaving ' + fmt(draft.left) +
        ' for everything else.</p></div>'
      : '<div class="stat-lines">' +
          line('Comes in', fmt(draft.income)) +
          line('Already committed', '−' + fmt(draft.commitments)) +
          line('Planned below', '−' + fmt(draft.planned - draft.commitments)) +
          '<div class="stat-line total"><span>Left over each month</span><b>' + fmt(draft.saving) + '</b></div>' +
        '</div>') +

    /* the thing he asked to be told loudly, because it is the destructive bit */
    (withHistory.length
      ? '<div class="wiz-warn"><b>This changes your categories.</b>' +
        '<p><strong>' + withHistory.length + (withHistory.length === 1 ? ' category is' : ' categories are') +
        '</strong> not in the new plan, and ' + entries +
        (entries === 1 ? ' expense is' : ' expenses are') + ' filed under ' +
        (withHistory.length === 1 ? 'it' : 'them') + ' — ' + fmt(spent) + ' of history.</p>' +
        '<p>Nothing will be deleted. Earlier months keep them as they were; from ' +
        esc(monthLabel(key, true)) + ' on they have no budget, and the next screen ' +
        'lets you move those expenses into the new categories.</p>' +
        '<p class="rp-leaving">' + withHistory.map(l =>
          esc(l.budget.name) + ' <i>(' + l.items.length + ')</i>').join(' · ') + '</p></div>'
      : '') +
    (added.length
      ? '<p class="hint"><strong>New:</strong> ' + added.map(b => esc(b.name)).join(', ') + '</p>'
      : '') +

    '<div class="section-head sub"><h2>The new plan</h2></div>' +
    '<div class="stat-lines">' + draft.budgets.filter(b => !b.track).map(b =>
      line(b.name, fmt(b.amount))).join('') + '</div>' +
    '<p class="hint">The new plan applies from ' + esc(monthLabel(key, true)) + ' on; earlier months keep ' +
      'theirs. Amounts can be edited in Setup afterwards, one by one.</p>';

  openModal({
    title: 'Here is the draft',
    body: body,
    actions: [
      { label: 'Back', onClick: () => { setTimeout(replanModal, 0); } },
      { label: 'Use this plan', kind: 'btn-primary', onClick: () => {
          applyReplan(draft, leaving, key);
        } }
    ]
  });
}

function applyReplan(draft, leaving, key) {
  /* The new plan runs from `key` on; every earlier month keeps the plan it had.
     Categories in both plans take their new amount from `key`; new ones start
     at `key`; dropped ones stop the month before. No entry is ever left
     pointing at nothing: a dropped category that only began at `key` and
     holds spending is kept with no budget. */
  draft.budgets.filter(b => !b.track).forEach(d => {
    const b = budgetById(d.id);
    if (!b) { d.from = key; state.budgets.push(d); return; }
    // the draft is all monthly; a bill every few months keeps its own cycle and amount (edit it in Setup)
    if ((b.everyMonths || 1) > 1) return;
    if (b.until && b.until < key) {            // back after a gap: nothing planned in between
      setAmountFrom(b, monthShift(b.until, 1), 0);
      delete b.until;
    }
    if (b.from && b.from > key) b.from = key;
    if (amountIn(b, key) !== d.amount) setAmountFrom(b, key, d.amount);
    b.everyMonths = d.everyMonths; b.anchor = d.anchor; b.fixed = d.fixed;
  });
  leaving.forEach(l => {
    const b = l.budget;
    if (!b.from || b.from < key) { b.until = monthShift(key, -1); return; }
    if (l.items.length) { setAmountFrom(b, key, 0); b.fixed = false; return; }
    tombstone(b.id);                           // or the next sync hands it straight back
    state.budgets = state.budgets.filter(x => x.id !== b.id);
  });
  if (!state.budgets.some(b => b.track)) state.budgets.push(trackingBucket(key));
  const withHistory = leaving.filter(l => l.items.length);

  state.setup = Object.assign(state.setup || {}, {
    income: parseFloat(rp.income) || 0,
    household: rp.household,
    city: rp.city,
    commitments: rp.commitments
      .filter(c => String(c.name || '').trim() && parseFloat(c.amount) > 0)
      .map(c => ({ name: String(c.name).trim(), amount: parseFloat(c.amount) }))
  });

  save();
  renderAll();

  if (withHistory.length) setTimeout(() => recategoriseModal(withHistory, key), 60);
  else toast('New plan saved');
}

/* ---------------- moving the history across ---------------- */

function recategoriseModal(groups, key) {
  const targets = budgetsIn(key).filter(b => !b.track).filter(b => !groups.some(g => g.budget.id === b.id));

  const body =
    '<p>These expenses are filed under categories the new plan does not have. ' +
      'Pick where each group should go, or leave them — nothing is lost either way, ' +
      'the old categories simply stay with no budget.</p>' +
    groups.map((g, i) => {
      const total = g.items.reduce((t, x) => t + (Number(x.amount) || 0), 0);
      const sample = g.items.slice()
        .sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0))
        .slice(0, 4);
      return '<div class="rc-group">' +
        '<div class="rc-head"><b>' + esc(g.budget.name) + '</b>' +
          '<span>' + g.items.length + (g.items.length === 1 ? ' expense' : ' expenses') +
          ' · ' + fmt(total) + '</span></div>' +
        '<div class="rc-items">' + sample.map(x =>
          '<span>' + esc(x.note || dayLabel(x.date)) + ' ' + fmt(x.amount) + '</span>').join('') +
          (g.items.length > sample.length
            ? '<span class="rc-more">and ' + (g.items.length - sample.length) + ' more</span>' : '') +
        '</div>' +
        '<label class="rc-move"><span>Move all to</span>' +
          '<select data-rc="' + i + '"><option value="">Leave them here</option>' +
            targets.map(t => '<option value="' + esc(t.id) + '">' + esc(t.name) + '</option>').join('') +
          '</select></label>' +
      '</div>';
    }).join('');

  openModal({
    title: 'Move these expenses?',
    body: body,
    actions: [
      { label: 'Leave them' },
      { label: 'Move them', kind: 'btn-primary', onClick: () => {
          let moved = 0;
          const emptied = [];
          $$('[data-rc]').forEach(sel => {
            const to = sel.value;
            if (!to) return;
            const g = groups[+sel.dataset.rc];
            g.items.forEach(x => { x.cat = to; x.ts = Date.now(); moved++; });
            emptied.push(g.budget.id);
          });
          if (!moved) { toast('Nothing selected'); return true; }

          /* a category with nothing left in it, and no earlier month that
             planned it, has no reason to exist — tombstoned, so the delete
             survives a sync */
          emptied.forEach(id => {
            const b = budgetById(id);
            if (!b || !b.from || b.from < key || expensesInCat(id).length) return;
            tombstone(id);
            state.budgets = state.budgets.filter(b => b.id !== id);
          });

          save();
          renderAll();
          toast(moved + (moved === 1 ? ' expense moved' : ' expenses moved'));
        } }
    ]
  });
}

/* ============================================================
   MONTH-END REVIEW

   Capture is the easy half. The point of a month of typing is the
   twenty minutes at the end when you find out where it went — so this
   is the screen that says it in words rather than leaving somebody to
   read a chart and draw their own conclusion.

   It also corrects the budget. Whatever the first plan was — drafted
   from income and city, or typed in by hand — it was a guess made
   before there was any evidence. After two complete months there is
   evidence, and a budget that never matches reality is one nobody
   looks at twice.
   ============================================================ */

/* Only complete months may testify. A half-finished September would
   drag every median down and produce confident advice to cut budgets
   that are actually fine. */
function completeMonths(uptoKey, n) {
  const cur = monthKeyOf(new Date());
  return Object.keys(state.months)
    .filter(k => k <= uptoKey && (k < cur || state.months[k].closed))
    .filter(k => (state.months[k].expenses || []).some(x => x.type !== 'reimb'))
    .sort()
    .slice(-n);
}

function spentOnCat(key, catId) {
  const m = readMonth(key);
  let t = 0;
  m.expenses.forEach(x => {
    if (x.type !== 'reimb' && x.cat === catId) t += Number(x.amount) || 0;
  });
  return t;
}

function median(xs) {
  const a = xs.slice().sort((p, q) => p - q);
  const mid = a.length >> 1;
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
}

/* Which budgets are simply wrong, judged on behaviour rather than one
   bad month. Fixed commitments are left alone — rent is not a habit,
   and nudging it would be nonsense. */
function budgetAdvice(uptoKey) {
  const keys = completeMonths(uptoKey, 3);
  if (keys.length < 2) return [];

  const out = [];
  state.budgets.forEach(b => {
    if (b.fixed || b.track) return;
    const planned = plannedFor(b, uptoKey);
    if (planned <= 0) return;

    const actuals = keys.map(k => spentOnCat(k, b.id));
    const med = median(actuals);
    const overs = actuals.filter(a => a > planned * 1.12).length;
    const unders = actuals.filter(a => a < planned * 0.65).length;

    if (overs >= 2 && med > planned) {
      const to = roundMoney(med);
      if (to > planned) out.push({
        cat: b, from: planned, to: to, dir: 'up',
        why: 'Over in ' + overs + ' of the last ' + actuals.length + ' months. ' +
             fmt(to) + ' is nearer what it actually costs.'
      });
    } else if (unders >= 2 && planned - med >= 200) {
      const to = roundMoney(med * 1.1);
      if (to < planned) out.push({
        cat: b, from: planned, to: to, dir: 'down',
        why: 'Never close to ' + fmt(planned) + ' in ' + unders + ' of ' + actuals.length +
             ' months. Dropping it frees ' + fmt(planned - to) + ' to save.'
      });
    }
  });

  /* biggest correction first — that is the one worth reading */
  return out.sort((x, y) => Math.abs(y.to - y.from) - Math.abs(x.to - x.from));
}

/* Everything the review wants to say, gathered before any of it is
   turned into markup. */
function monthReview(key) {
  const c = computeMonth(key);
  const money = monthMoney(key);
  const m = readMonth(key);

  const over = c.rows.filter(r => r.planned > 0 && r.spent > r.planned)
                     .sort((a, b) => (b.spent - b.planned) - (a.spent - a.planned));
  const under = c.rows.filter(r => r.planned > 0 && r.spent < r.planned * 0.8)
                      .sort((a, b) => (b.planned - b.spent) - (a.planned - a.spent));

  const trackRow = c.rows.filter(r => r.budget.track)[0];
  const unplanned = trackRow ? trackRow.spent : 0;

  /* The single largest thing bought — but only among things that were a
     decision. Rent is always the biggest expense and naming it every month
     teaches nobody anything. */
  let biggest = null;
  m.expenses.forEach(x => {
    if (x.type === 'reimb') return;
    const b = budgetById(x.cat);
    if (b && b.fixed) return;
    const amt = Number(x.amount) || 0;
    if (!biggest || amt > biggest.amount) {
      biggest = { amount: amt, note: x.note, cat: nameOf(state.budgets, x.cat, 'Uncategorised'), date: x.date };
    }
  });

  /* what moved against this person's own history, which beats any
     outside benchmark — earlier months only, or a category is compared
     with itself and always wins */
  const past = completeMonths(key, 4).filter(k => k !== key);
  let riser = null;
  if (past.length >= 2) {
    c.rows.forEach(r => {
      if (r.budget.fixed || r.budget.track || r.spent <= 0) return;
      const was = median(past.map(k => spentOnCat(k, r.budget.id)));
      if (was < 200) return;                      // too small to make a story of
      const jump = r.spent - was;
      if (jump > was * 0.25 && (!riser || jump > riser.jump))
        riser = { name: r.budget.name, was: was, now: r.spent, jump: jump };
    });
  }

  const advice = budgetAdvice(key);
  if (riser && advice.some(a => a.cat.name === riser.name)) riser = null;

  return {
    key: key, income: c.income, spent: c.spent, lent: c.lent,
    net: money.net, carryIn: money.carryIn, position: money.position,
    over: over, under: under, unplanned: unplanned, biggest: biggest,
    riser: riser, advice: advice, months: completeMonths(key, 3).length
  };
}

/* ---------------- the screen ---------------- */

function reviewModal(key) {
  const r = monthReview(key);
  const verdict = r.net >= 0
    ? '<b class="rv-good">' + fmt(r.net) + ' better off</b>'
    : '<b class="rv-bad">' + fmt(-r.net) + ' worse off</b>';

  const overTotal = r.over.reduce((t, x) => t + (x.spent - x.planned), 0);

  let body = '<div class="rv-head">' + monthLabel(key, true) + ' left you ' + verdict + '</div>' +
    '<div class="stat-lines">' +
      line('Started with', fmt(r.carryIn)) +
      line('Came in', '+' + fmt(r.income)) +
      line('Spent', '−' + fmt(r.spent)) +
      (r.lent ? line('Laid out for others', '−' + fmt(r.lent)) : '') +
      '<div class="stat-line total"><span>Ended with</span><b>' + fmt(r.position) + '</b></div>' +
    '</div>';

  /* where it went wrong, in order of how much it cost */
  if (r.over.length) {
    body += '<div class="section-head sub"><h2>Where you went over</h2></div>' +
      '<div class="rv-list">' + r.over.slice(0, 6).map(x =>
        '<div class="rv-row"><div class="rv-name">' + esc(x.budget.name) + '</div>' +
        '<div class="rv-bar"><span style="width:' +
          Math.min(100, Math.round((x.spent / Math.max(1, x.planned)) * 100 - 100) + 100) + '%"></span></div>' +
        '<div class="rv-amt bad">+' + fmt(x.spent - x.planned) + '</div></div>').join('') +
      '</div>' +
      '<p class="hint">' + fmt(overTotal) + ' more than planned across ' + r.over.length +
        (r.over.length === 1 ? ' category' : ' categories') + '.</p>';
  } else {
    body += '<p class="rv-clean">Nothing went over budget this month.</p>';
  }

  if (r.riser) {
    body += '<div class="rv-note"><b>' + esc(r.riser.name) + ' is climbing.</b>' +
      '<p>You usually spend about ' + fmt(r.riser.was) + ' here. This month it was ' +
      fmt(r.riser.now) + ' — ' + fmt(r.riser.jump) + ' more than your own normal.</p></div>';
  }

  if (r.unplanned > 0) {
    body += '<div class="rv-note"><b>' + fmt(r.unplanned) + ' was unplanned.</b>' +
      '<p>Money that did not belong to any category you set. Some months that is bad luck. ' +
      'If it happens every month, it is a category you have not named yet.</p></div>';
  }

  if (r.biggest && r.biggest.amount > 0) {
    body += '<div class="rv-note"><b>Biggest single expense: ' + fmt(r.biggest.amount) + '</b>' +
      '<p>' + esc(r.biggest.note || r.biggest.cat) + ' on ' + dayLabel(r.biggest.date) + '.</p></div>';
  }

  /* the part that changes next month rather than describing this one */
  if (r.advice.length) {
    body += '<div class="section-head sub"><h2>Your budget is out of date</h2></div>' +
      '<p class="hint">Based on ' + r.months + ' complete months, not this one alone.</p>' +
      '<div class="rv-advice">' + r.advice.map((a, i) =>
        '<label class="rv-adv"><input type="checkbox" data-adv="' + i + '" checked>' +
          '<span class="rv-adv-main"><b>' + esc(a.cat.name) + '</b>' +
          '<span class="rv-adv-move">' + fmt(a.from) + ' <i>→</i> ' +
            '<em class="' + (a.dir === 'up' ? 'bad' : 'good') + '">' + fmt(a.to) + '</em></span>' +
          '<span class="rv-adv-why">' + esc(a.why) + '</span></span></label>').join('') +
      '</div>';
  } else if (r.months >= 2) {
    body += '<p class="rv-clean">Your budget matches what you actually spend. Nothing to change.</p>';
  } else {
    body += '<p class="hint">After two complete months the app will start telling you which ' +
      'of your budgets are set too high or too low.</p>';
  }

  openModal({
    title: 'How ' + monthLabel(key) + ' went',
    body: body,
    actions: [
      { label: 'Close' },
      r.advice.length ? { label: 'Update budgets', kind: 'btn-primary', onClick: () => {
          // from the month after this one, never into the past: earlier months keep the plan they had
          const cur = monthKeyOf(new Date()), from = monthShift(key, 1) > cur ? monthShift(key, 1) : cur;
          let n = 0;
          $$('[data-adv]').forEach(box => {
            if (!box.checked) return;
            const a = r.advice[+box.dataset.adv];
            const b = budgetById(a.cat.id);
            if (!b) return;
            setAmountFrom(b, from, a.to);
            n++;
          });
          if (!n) { toast('Nothing selected'); return false; }
          save();
          renderAll();
          toast((n === 1 ? 'One budget updated' : n + ' budgets updated') + ' from ' + monthLabel(from, true));
        } } : null
    ]
  });
}

/* ============================================================
   FIRST RUN

   The app owns nothing until somebody tells it what they have. This
   walks that in six screens, and every one of them can be passed
   through — an empty account list and an empty budget are legal states,
   just unhelpful ones, and Setup can fix either afterwards.

   The budget screen is the point of the whole thing. Most people cannot
   answer "what is your grocery budget?" on day one; nearly everybody can
   answer what they earn, what they already owe, how many people eat at
   home and whether the place is expensive. suggestBudgets() turns the
   second set of answers into a first draft of the first, and month-end
   review corrects that draft from what actually happened.
   ============================================================ */

let wiz = null;
const wizOpen = () => !!wiz;

function startWizard() {
  wiz = {
    step: 0,
    currency: { code: state.currency.code, locale: state.currency.locale },
    accounts: [{ name: '', type: 'bank', opening: '' }],
    methods: starterMethods(state.currency.code).map(m => m.name),
    customMethod: '',
    mode: 'suggest',
    income: '', household: 1, city: 'city',
    commitments: [{ name: 'Rent', amount: '' }],
    pack: 'standard',
    budgets: null,
    lending: false
  };
  $('#wizard').hidden = false;
  document.body.classList.add('wiz-on');
  renderWiz();
}

function endWizard() {
  wiz = null;
  $('#wizard').hidden = true;
  document.body.classList.remove('wiz-on');
}

const WIZ = [
  { id: 'welcome',  label: 'Start' },
  { id: 'accounts', label: 'Accounts' },
  { id: 'methods',  label: 'Paying' },
  { id: 'plan',     label: 'Budget' },
  { id: 'review',   label: 'Review' },
  { id: 'ready',    label: 'Done' }
];

function renderWiz() {
  const step = WIZ[wiz.step];
  $('#wizDots').innerHTML = WIZ.map((s, i) =>
    '<span class="wiz-dot' + (i === wiz.step ? ' on' : '') + (i < wiz.step ? ' past' : '') +
    '" title="' + esc(s.label) + '"></span>').join('');
  $('#wizBody').innerHTML = wizBody(step.id);
  $('#wizBack').hidden = wiz.step === 0;
  $('#wizNext').textContent = step.id === 'ready' ? 'Start using it' :
                              step.id === 'plan' ? (wiz.mode === 'suggest' ? 'Draft my plan' : 'Build the list') :
                              'Next';
  $('#wizBody').scrollTop = 0;
  wizWire(step.id);
}

/* ---------------- screens ---------------- */

function wizBody(id) {
  if (id === 'welcome') {
    return '' +
      '<div class="wordmark">கணக்கு வழக்கு' +
        '<span>Kanakku Vazhakku</span></div>' +
      '<h1 class="wiz-h">Let us set up your month.</h1>' +
      '<p class="wiz-p">Six short screens. Nothing here is permanent — every answer can be ' +
        'changed later in Setup.</p>' +
      '<div class="wiz-promise">' +
        '<b>Your money stays yours.</b>' +
        '<p>Everything you enter is saved on this device. There is no server and no account. ' +
          'If you connect Google Drive later, the file goes into <em>your</em> Drive — ' +
          'nobody else can read it.</p>' +
      '</div>' +
      '<div class="wiz-field"><span class="field-label">Which currency do you use?</span>' +
        '<div class="wiz-chips" id="wizCur">' + CURRENCIES.map(c =>
          '<button type="button" class="cat-chip' + (c.code === wiz.currency.code ? ' sel' : '') +
          '" data-cur="' + c.code + '">' + c.code + '<small>' + esc(c.name) + '</small></button>').join('') +
        '</div></div>';
  }

  if (id === 'accounts') {
    return '' +
      '<h1 class="wiz-h">Where is your money?</h1>' +
      '<p class="wiz-p">Your bank accounts, cash in hand, and any credit cards. ' +
        'Put in what each one holds right now — this is the only time you are asked, ' +
        'because from here on every month opens holding whatever the last one left.</p>' +
      '<div id="wizAccs">' + wiz.accounts.map(wizAccRow).join('') + '</div>' +
      '<button type="button" class="btn-ghost wiz-add" id="wizAddAcc">+ Add another</button>' +
      '<p class="hint">For a credit card, enter what you currently owe on it. ' +
        'Billing dates can be set in Setup afterwards.</p>';
  }

  if (id === 'methods') {
    return '' +
      '<h1 class="wiz-h">How do you pay?</h1>' +
      '<p class="wiz-p">Tap to remove anything you never use. This is only so that entering ' +
        'an expense later is two taps instead of typing.</p>' +
      '<div class="wiz-chips" id="wizMeths">' +
        starterMethods(wiz.currency.code).map(m =>
          '<button type="button" class="cat-chip' + (wiz.methods.indexOf(m.name) >= 0 ? ' sel' : '') +
          '" data-meth="' + esc(m.name) + '">' + esc(m.name) + '</button>').join('') +
        wiz.methods.filter(n => !starterMethods(wiz.currency.code).some(m => m.name === n)).map(n =>
          '<button type="button" class="cat-chip sel" data-meth="' + esc(n) + '">' + esc(n) + '</button>').join('') +
      '</div>' +
      '<div class="wiz-row">' +
        '<input type="text" id="wizMethNew" maxlength="20" placeholder="Something else…">' +
        '<button type="button" class="btn-secondary" id="wizMethAdd">Add</button>' +
      '</div>';
  }

  if (id === 'plan') {
    const suggest = wiz.mode === 'suggest';
    return '' +
      '<h1 class="wiz-h">Now the budget.</h1>' +
      '<div class="wiz-modes">' +
        '<button type="button" class="wiz-mode' + (suggest ? ' sel' : '') + '" data-mode="suggest">' +
          '<b>Suggest a plan for me</b><span>Answer four things and get a draft you can edit</span></button>' +
        '<button type="button" class="wiz-mode' + (!suggest ? ' sel' : '') + '" data-mode="own">' +
          '<b>I will set my own</b><span>Start from a list of categories, or from nothing</span></button>' +
      '</div>' +
      (suggest ? wizPlanForm() : wizPackForm());
  }

  if (id === 'review') return wizReview();

  /* ready */
  const cats = (wiz.budgets || []).filter(b => !b.track);
  const planned = cats.reduce((t, b) => t + b.amount, 0);
  return '' +
    '<h1 class="wiz-h">That is everything.</h1>' +
    '<div class="stat-lines">' +
      wizLine('Accounts', String(wizCleanAccounts().length)) +
      wizLine('Categories', String(cats.length)) +
      wizLine('Planned each month', fmt(planned)) +
    '</div>' +
    '<div class="wiz-field"><span class="field-label">One last thing</span>' +
      '<button type="button" class="wiz-mode wide' + (wiz.lending ? ' sel' : '') + '" id="wizLend">' +
        '<b>I sometimes pay for someone else</b>' +
        '<span>Money you lay out for family or friends and expect back. It is tracked ' +
          'separately, never counted against your own budget. Leave this off if it is ' +
          'not something you do — it adds a whole section you will not need.</span>' +
      '</button></div>' +
    '<p class="hint">Next month, once there is something to look at, the app will start ' +
      'telling you which of these numbers you set too high or too low.</p>';
}

function wizAccRow(a, i) {
  const types = [['bank', 'Bank'], ['cash', 'Cash'], ['card', 'Credit card']];
  return '<div class="wiz-acc" data-acc="' + i + '">' +
    '<div class="wiz-row">' +
      '<input type="text" class="wiz-acc-name" maxlength="28" value="' + esc(a.name) +
        '" placeholder="' + (a.type === 'cash' ? 'Cash in hand' : a.type === 'card' ? 'Credit card' : 'Bank name') + '">' +
      (wiz.accounts.length > 1 ? '<button type="button" class="icon-btn wiz-acc-del" title="Remove">×</button>' : '') +
    '</div>' +
    '<div class="wiz-chips tight">' + types.map(t =>
      '<button type="button" class="cat-chip sm' + (a.type === t[0] ? ' sel' : '') +
      '" data-type="' + t[0] + '">' + t[1] + '</button>').join('') + '</div>' +
    '<label class="field"><span>' + (a.type === 'card' ? 'Currently owed' : 'Balance right now') + '</span>' +
      '<input type="number" class="wiz-acc-open" inputmode="decimal" value="' + esc(a.opening) + '" placeholder="0"></label>' +
  '</div>';
}

function wizPlanForm() {
  return '' +
    '<div class="wiz-field"><span class="field-label">What reaches your account each month?</span>' +
      '<input type="number" id="wizIncome" inputmode="decimal" value="' + esc(wiz.income) +
        '" placeholder="Take-home pay"></div>' +
    '<div class="wiz-field"><span class="field-label">What is already spoken for?</span>' +
      '<p class="hint tight">Rent, EMIs, fees, anything that leaves every month whatever else ' +
        'happens. These go in at their exact amount — they are not guesses.</p>' +
      '<div id="wizComs">' + wiz.commitments.map(wizComRow).join('') + '</div>' +
      '<button type="button" class="btn-ghost wiz-add" id="wizAddCom">+ Add another</button></div>' +
    '<div class="wiz-field"><span class="field-label">How many people does this money feed?</span>' +
      '<div class="wiz-chips" id="wizHouse">' + [1, 2, 3, 4, 5, 6].map(n =>
        '<button type="button" class="cat-chip sm' + (wiz.household === n ? ' sel' : '') +
        '" data-house="' + n + '">' + (n === 6 ? '6+' : n) + '</button>').join('') + '</div></div>' +
    '<div class="wiz-field"><span class="field-label">Where do you live?</span>' +
      '<div class="wiz-chips" id="wizCity">' + CITY_TIERS.map(t =>
        '<button type="button" class="cat-chip' + (wiz.city === t.id ? ' sel' : '') +
        '" data-city="' + t.id + '">' + esc(t.name) + '<small>' + esc(t.note) + '</small></button>').join('') +
      '</div></div>';
}

function wizComRow(c, i) {
  return '<div class="wiz-row" data-com="' + i + '">' +
    '<input type="text" class="wiz-com-name" maxlength="28" value="' + esc(c.name) + '" placeholder="Rent, EMI, fees…">' +
    '<input type="number" class="wiz-com-amt" inputmode="decimal" value="' + esc(c.amount) + '" placeholder="0">' +
    '<button type="button" class="icon-btn wiz-com-del" title="Remove">×</button>' +
  '</div>';
}

function wizPackForm() {
  const packs = [
    ['simple', 'Just the basics', 'Four everyday categories. Add more when you miss them.'],
    ['standard', 'A full list', 'Ten categories covering most of a month.'],
    ['blank', 'Nothing at all', 'Start empty and name every category yourself.']
  ];
  return '<div class="wiz-field"><span class="field-label">Start from</span>' +
    '<div class="wiz-modes col" id="wizPacks">' + packs.map(p =>
      '<button type="button" class="wiz-mode' + (wiz.pack === p[0] ? ' sel' : '') + '" data-pack="' + p[0] + '">' +
      '<b>' + p[1] + '</b><span>' + p[2] + '</span></button>').join('') + '</div></div>';
}

function wizReview() {
  const r = wiz.draft;
  const head = !r ? '' :
    r.tight
      ? '<div class="wiz-warn"><b>This is going to be tight.</b>' +
        '<p>' + fmt(r.commitments) + ' of your ' + fmt(r.income) + ' is already committed, which ' +
        'leaves ' + fmt(r.left) + ' for everything else. The numbers below split up what is left, ' +
        'but they are small because the month is. Seeing exactly where it goes is the part ' +
        'that helps — the app will show you that at the end of the month.</p></div>'
      : '<div class="stat-lines">' +
          wizLine('Comes in', fmt(r.income)) +
          wizLine('Already committed', '−' + fmt(r.commitments)) +
          wizLine('Planned below', '−' + fmt(r.planned - r.commitments)) +
          '<div class="stat-line total"><span>Left over each month</span><b>' + fmt(r.saving) + '</b></div>' +
        '</div>' +
        '<p class="hint">That last figure is your saving. There is no savings category on ' +
          'purpose — whatever you do not spend simply carries into next month.</p>';

  return '' +
    '<h1 class="wiz-h">' + (r ? 'Here is a first draft.' : 'Your categories.') + '</h1>' +
    (r ? '<p class="wiz-p">Change anything that looks wrong — you know your life better than ' +
         'a formula does. It only has to be roughly right; the app corrects it from what you ' +
         'actually spend.</p>' : '<p class="wiz-p">Name them, and set a monthly amount if you ' +
         'have one in mind. An amount of zero still tracks spending, it just does not judge it.</p>') +
    head +
    '<div class="wiz-cats" id="wizCats">' + wiz.budgets.map(wizCatRow).join('') + '</div>' +
    '<button type="button" class="btn-ghost wiz-add" id="wizAddCat">+ Add a category</button>';
}

function wizCatRow(b, i) {
  if (b.track) {
    return '<div class="wiz-cat locked"><div class="wiz-cat-name">' + esc(b.name) + '</div>' +
      '<div class="wiz-cat-note">tracked, never budgeted</div></div>';
  }
  return '<div class="wiz-cat" data-cat="' + i + '">' +
    '<input type="text" class="wiz-cat-name-i" maxlength="28" value="' + esc(b.name) + '" placeholder="Category">' +
    '<input type="number" class="wiz-cat-amt" inputmode="decimal" value="' + (b.amount || '') + '" placeholder="0">' +
    '<button type="button" class="icon-btn wiz-cat-del" title="Remove">×</button>' +
  '</div>';
}

const wizLine = (k, v) => '<div class="stat-line"><span>' + k + '</span><b>' + v + '</b></div>';

/* ---------------- wiring ---------------- */

function wizWire(id) {
  const body = $('#wizBody');

  if (id === 'welcome') {
    body.addEventListener('click', e => {
      const c = e.target.closest('[data-cur]');
      if (!c) return;
      const pick = CURRENCIES.filter(x => x.code === c.dataset.cur)[0];
      wiz.currency = { code: pick.code, locale: pick.locale };
      /* the rest of setup shows money, so switch immediately */
      setCurrency(pick.code, pick.locale);
      wiz.methods = starterMethods(pick.code).map(m => m.name);
      renderWiz();
    });
  }

  if (id === 'accounts') {
    $('#wizAddAcc').addEventListener('click', () => {
      wizReadAccounts();
      wiz.accounts.push({ name: '', type: 'bank', opening: '' });
      renderWiz();
    });
    body.addEventListener('click', e => {
      const row = e.target.closest('[data-acc]');
      if (!row) return;
      const i = +row.dataset.acc;
      if (e.target.closest('.wiz-acc-del')) {
        wizReadAccounts(); wiz.accounts.splice(i, 1); renderWiz(); return;
      }
      const t = e.target.closest('[data-type]');
      if (t) { wizReadAccounts(); wiz.accounts[i].type = t.dataset.type; renderWiz(); }
    });
  }

  if (id === 'methods') {
    body.addEventListener('click', e => {
      const m = e.target.closest('[data-meth]');
      if (!m) return;
      const name = m.dataset.meth, at = wiz.methods.indexOf(name);
      if (at >= 0) wiz.methods.splice(at, 1); else wiz.methods.push(name);
      m.classList.toggle('sel', at < 0);
    });
    const add = () => {
      const el = $('#wizMethNew'), name = el.value.trim();
      if (!name) return;
      if (wiz.methods.indexOf(name) < 0) wiz.methods.push(name);
      el.value = '';
      renderWiz();
    };
    $('#wizMethAdd').addEventListener('click', add);
    $('#wizMethNew').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
  }

  if (id === 'plan') {
    body.addEventListener('click', e => {
      const m = e.target.closest('[data-mode]');
      if (m) { wizReadPlan(); wiz.mode = m.dataset.mode; renderWiz(); return; }
      const h = e.target.closest('[data-house]');
      if (h) { wizReadPlan(); wiz.household = +h.dataset.house; renderWiz(); return; }
      const c = e.target.closest('[data-city]');
      if (c) { wizReadPlan(); wiz.city = c.dataset.city; renderWiz(); return; }
      const p = e.target.closest('[data-pack]');
      if (p) { wiz.pack = p.dataset.pack; renderWiz(); return; }
      const d = e.target.closest('.wiz-com-del');
      if (d) {
        wizReadPlan();
        wiz.commitments.splice(+d.closest('[data-com]').dataset.com, 1);
        if (!wiz.commitments.length) wiz.commitments.push({ name: '', amount: '' });
        renderWiz();
      }
    });
    const addCom = $('#wizAddCom');
    if (addCom) addCom.addEventListener('click', () => {
      wizReadPlan(); wiz.commitments.push({ name: '', amount: '' }); renderWiz();
    });
  }

  if (id === 'review') {
    $('#wizAddCat').addEventListener('click', () => {
      wizReadCats();
      const anchor = monthKeyOf(new Date());
      /* keep the tracking bucket last, where it reads as a footnote */
      const at = wiz.budgets.length && wiz.budgets[wiz.budgets.length - 1].track
        ? wiz.budgets.length - 1 : wiz.budgets.length;
      wiz.budgets.splice(at, 0, mkCat('', 0, anchor));
      renderWiz();
      const rows = $$('.wiz-cat-name-i', $('#wizCats'));
      if (rows[at]) rows[at].focus();
    });
    body.addEventListener('click', e => {
      const d = e.target.closest('.wiz-cat-del');
      if (!d) return;
      wizReadCats();
      wiz.budgets.splice(+d.closest('[data-cat]').dataset.cat, 1);
      renderWiz();
    });
  }

  if (id === 'ready') {
    $('#wizLend').addEventListener('click', () => {
      wiz.lending = !wiz.lending;
      $('#wizLend').classList.toggle('sel', wiz.lending);
    });
  }
}

/* Reading the DOM back into wiz before every re-render is what lets somebody
   type three category names and then add a fourth without losing the three. */
function wizReadAccounts() {
  $$('[data-acc]', $('#wizBody')).forEach(row => {
    const a = wiz.accounts[+row.dataset.acc];
    if (!a) return;
    a.name = $('.wiz-acc-name', row).value;
    a.opening = $('.wiz-acc-open', row).value;
  });
}
function wizReadPlan() {
  const inc = $('#wizIncome');
  if (inc) wiz.income = inc.value;
  $$('[data-com]', $('#wizBody')).forEach(row => {
    const c = wiz.commitments[+row.dataset.com];
    if (!c) return;
    c.name = $('.wiz-com-name', row).value;
    c.amount = $('.wiz-com-amt', row).value;
  });
}
function wizReadCats() {
  $$('[data-cat]', $('#wizBody')).forEach(row => {
    const b = wiz.budgets[+row.dataset.cat];
    if (!b) return;
    b.name = $('.wiz-cat-name-i', row).value;
    b.amount = Math.max(0, Math.round(parseFloat($('.wiz-cat-amt', row).value) || 0));
  });
}

const wizCleanAccounts = () => wiz.accounts
  .map(a => ({ name: String(a.name || '').trim(), type: a.type, opening: parseFloat(a.opening) || 0 }))
  .filter(a => a.name);

/* ---------------- moving through ---------------- */

function wizNext() {
  const id = WIZ[wiz.step].id;

  if (id === 'accounts') {
    wizReadAccounts();
    if (!wizCleanAccounts().length) {
      toast('Add at least one account — even just cash');
      return;
    }
  }

  if (id === 'plan') {
    const anchor = monthKeyOf(new Date());
    if (wiz.mode === 'suggest') {
      wizReadPlan();
      const income = parseFloat(wiz.income) || 0;
      if (income <= 0) { toast('Enter what you earn, so there is something to plan'); return; }
      wiz.draft = suggestBudgets({
        income: income, household: wiz.household, city: wiz.city,
        commitments: wiz.commitments.map(c => ({ name: c.name, amount: parseFloat(c.amount) || 0 }))
      }, anchor);
      wiz.budgets = wiz.draft.budgets;
    } else {
      wiz.draft = null;
      wiz.budgets = starterPack(wiz.pack, anchor);
    }
  }

  if (id === 'review') {
    wizReadCats();
    wiz.budgets = wiz.budgets.filter(b => b.track || String(b.name || '').trim());
    wiz.budgets.forEach(b => { b.name = String(b.name).trim(); b.id = slugId('cat', b.name); });
    if (!wiz.budgets.some(b => b.track)) wiz.budgets.push(trackingBucket(monthKeyOf(new Date())));
  }

  if (id === 'ready') { wizFinish(); return; }

  wiz.step++;
  renderWiz();
}

function wizBack() {
  const id = WIZ[wiz.step].id;
  if (id === 'accounts') wizReadAccounts();
  if (id === 'plan') wizReadPlan();
  if (id === 'review') wizReadCats();
  wiz.step = Math.max(0, wiz.step - 1);
  renderWiz();
}

function wizFinish() {
  const anchor = monthKeyOf(new Date());

  state.currency = { code: wiz.currency.code, locale: wiz.currency.locale };
  setCurrency(state.currency.code, state.currency.locale);

  state.accounts = wizCleanAccounts().map(a => {
    const acc = { id: slugId('acc', a.name), name: a.name, type: a.type,
                  opening: a.type === 'card' ? -Math.abs(a.opening) : a.opening,
                  openingMonth: anchor };
    if (a.type === 'card') { acc.billDay = 17; acc.dueDay = 6; }
    return acc;
  });

  state.methods = wiz.methods.map(n => ({ id: slugId('met', n), name: n }));
  if (!state.methods.length) state.methods = starterMethods(state.currency.code);

  state.budgets = wiz.budgets;
  state.modules = { lending: wiz.lending, split: false };
  state.parties = wiz.lending
    ? ['Family'].map(n => ({ id: slugId('par', n), name: n }))
    : [];
  state.defaultIncome = wiz.mode === 'suggest' ? (parseFloat(wiz.income) || 0) : 0;
  state.setup = {
    done: true,
    city: wiz.city,
    household: wiz.household,
    income: parseFloat(wiz.income) || 0,
    commitments: (wiz.commitments || [])
      .filter(c => String(c.name || '').trim() && parseFloat(c.amount) > 0)
      .map(c => ({ name: String(c.name).trim(), amount: parseFloat(c.amount) }))
  };

  save();
  endWizard();
  applyModules();
  renderAll();
  switchView('add');
  toast('All set — add your first expense');
}

/* ------------------------------------------------------------
   The assistant's only way to change anything — and only ever called from
   an approval card the user has tapped. Same rules as the screens: closed
   months are refused, every entry carries a ts for sync, deletes leave a
   tombstone. Each call checks the whole batch first and saves nothing unless
   all of it is valid, so a half-applied bill can never happen.
   ------------------------------------------------------------ */
const isRealDate = s => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) return false;
  const p = s.split('-'), d = new Date(+p[0], +p[1] - 1, +p[2]);
  return d.getFullYear() === +p[0] && d.getMonth() === +p[1] - 1 && d.getDate() === +p[2];
};
const money2 = v => Math.round(Number(v) * 100) / 100;
const openMonth = date => !readMonth(monthKeyFromDateStr(date)).closed;

function checkEntry(r, need) {
  if (!(Number(r.amount) > 0) || !isFinite(r.amount)) return 'enter an amount above zero';
  if (!isRealDate(r.date)) return 'pick a valid date';
  if (!openMonth(r.date)) return monthLabel(monthKeyFromDateStr(r.date), true) + ' is closed';
  for (let i = 0; i < need.length; i++) {
    const n = need[i];
    if (n === 'cat' && r.type !== 'reimb' && !budgetById(r.cat)) return 'pick a category';
    if (n === 'party' && !byId(state.parties, r.party)) return 'pick a family member';
    if (n === 'account' && !accountById(r.account)) return 'pick an account';
    if (n === 'method' && r.method && !byId(state.methods, r.method)) return 'pick a payment method';
    if (n === 'from' && !accountById(r.from)) return 'pick the account it left';
    if (n === 'to' && !accountById(r.to)) return 'pick the account it went to';
  }
  if (need.indexOf('from') > -1 && r.from === r.to) return 'pick two different accounts';
  return null;
}
function writeDone(n) { save(); renderAllLight(); return { ok: true, saved: n }; }
function writeErrors(list, need) {
  const errors = [];
  list.forEach((r, i) => {
    const e = r.type === 'reimb' ? checkEntry(r, ['party', 'account', 'method']) : checkEntry(r, need);
    if (e) errors.push({ row: i, error: e });
  });
  return errors;
}
function expenseRecord(r, id, by) {
  const fam = r.type === 'reimb';
  return {
    id: id || uid(), type: fam ? 'reimb' : 'personal',
    cat: fam ? null : r.cat, party: fam ? r.party : null,
    amount: money2(r.amount), date: r.date, note: String(r.note || '').trim().slice(0, 80),
    account: r.account, method: r.method || '', by: by || state.me, ts: Date.now()
  };
}

window.BPWrite = {
  addExpenses(list) {
    const errors = writeErrors(list, ['cat', 'account', 'method']);
    if (errors.length) return { ok: false, errors: errors };
    list.forEach(r => month(monthKeyFromDateStr(r.date)).expenses.push(expenseRecord(r)));
    return writeDone(list.length);
  },
  addIncome(list) {
    const errors = writeErrors(list, ['account']);
    if (errors.length) return { ok: false, errors: errors };
    list.forEach(r => month(monthKeyFromDateStr(r.date)).income.push({
      id: uid(), amount: money2(r.amount), source: String(r.source || 'Income').trim().slice(0, 40),
      account: r.account, date: r.date, ts: Date.now() }));
    return writeDone(list.length);
  },
  addTransfers(list) {
    const errors = writeErrors(list, ['from', 'to']);
    if (errors.length) return { ok: false, errors: errors };
    list.forEach(r => month(monthKeyFromDateStr(r.date)).transfers.push({
      id: uid(), from: r.from, to: r.to, amount: money2(r.amount), date: r.date,
      note: String(r.note || '').trim().slice(0, 40), ts: Date.now() }));
    return writeDone(list.length);
  },
  addRepayments(list) {
    const errors = writeErrors(list, ['party', 'account']);
    if (errors.length) return { ok: false, errors: errors };
    list.forEach(r => month(monthKeyFromDateStr(r.date)).repayments.push({
      id: uid(), party: r.party, amount: money2(r.amount), date: r.date, account: r.account,
      note: String(r.note || '').trim().slice(0, 60), ts: Date.now() }));
    return writeDone(list.length);
  },
  /* changes: the full new values for one expense, which may move it to another month */
  editExpense(id, r) {
    const found = findExpense(id);
    if (!found) return { ok: false, errors: [{ row: 0, error: 'that entry no longer exists' }] };
    if (state.months[found.key].closed) return { ok: false, errors: [{ row: 0, error: monthLabel(found.key, true) + ' is closed' }] };
    const errors = writeErrors([r], ['cat', 'account', 'method']);
    if (errors.length) return { ok: false, errors: errors };
    const rec = expenseRecord(r, id, found.exp.by);
    state.months[found.key].expenses = state.months[found.key].expenses.filter(x => x.id !== id);
    month(monthKeyFromDateStr(rec.date)).expenses.push(rec);
    return writeDone(1);
  },
  /* new amounts (or repeat intervals) for categories, or new categories. The
     live plan only: a closed month keeps the snapshot it was closed with. */
  setBudgets(list) {
    const taken = {};
    const cur = monthKeyOf(new Date());
    budgetsIn(cur).forEach(b => { taken[normName(b.name)] = true; });   // a category removed earlier may be added again
    const errors = [];
    list.forEach((r, i) => {
      const b = r.id ? budgetById(r.id) : null;
      const amt = Number(r.amount), every = parseInt(r.every, 10) || 1;
      const e = r.id && !b ? 'that category no longer exists'
        : (r.amount === '' || r.amount == null || !isFinite(amt) || amt < 0) ? 'enter a budget of 0 or more'
        : b && b.track && amt > 0 ? b.name + ' is tracking-only — it has no budget on purpose'
        : every < 1 || every > 12 ? 'repeat every 1 to 12 months'
        : !b && !String(r.name || '').trim() ? 'give the new category a name'
        : !b && taken[normName(r.name)] ? 'a category called ' + String(r.name).trim() + ' already exists'
        : null;
      if (e) errors.push({ row: i, error: e });
      if (!b && r.name) taken[normName(r.name)] = true;     // two new rows with one name
    });
    if (errors.length) return { ok: false, errors: errors };
    list.forEach(r => {
      const b = r.id ? budgetById(r.id) : null;
      const every = parseInt(r.every, 10) || 1;
      if (b) { if (money2(r.amount) !== amountIn(b, cur)) setAmountFrom(b, cur, money2(r.amount)); b.everyMonths = every; }
      else state.budgets.push({ id: uid(), name: String(r.name).trim().slice(0, 34), amount: money2(r.amount),
                                everyMonths: every, anchor: cur, fixed: false, track: false, from: cur });
    });
    save(); renderAll();
    return { ok: true, saved: list.length };
  },
  deleteExpenses(ids) {
    const errors = [];
    const found = ids.map((id, i) => {
      const f = findExpense(id);
      if (!f) errors.push({ row: i, error: 'that entry no longer exists' });
      else if (state.months[f.key].closed) errors.push({ row: i, error: monthLabel(f.key, true) + ' is closed' });
      return f;
    });
    if (errors.length) return { ok: false, errors: errors };
    found.forEach(f => {
      tombstone(f.exp.id);
      state.months[f.key].expenses = state.months[f.key].expenses.filter(x => x.id !== f.exp.id);
    });
    const res = writeDone(ids.length);
    const gone = found.map(f => f.exp);
    toastUndo(gone.length === 1 ? 'Expense deleted' : gone.length + ' expenses deleted', () => restoreEntries('expenses', gone));
    return res;
  }
};

/* The assistant (agent.js) reads through this and nothing else. Every figure it
   quotes comes from the same functions the screens use, so the two can never
   disagree. Read-only: changes go through BPWrite above, behind an approval card. */
window.BPData = {
  state: () => state,              // a getter — sync and restore replace the object
  findTwin: findTwin,
  computeMonth: computeMonth,
  monthMoney: monthMoney,
  accountBalances: accountBalances,
  familyLedger: familyLedger,
  daysLeftIn: daysLeftIn,
  monthAmortizedTotal: monthAmortizedTotal,
  nextDue: nextDue,
  activeIn: activeIn,
  amountIn: amountIn,
  nameOf: nameOf,
  monthKeyOf: monthKeyOf,
  todayStr: todayStr,
  monthLabel: monthLabel,
  monthShift: monthShift,
  dayLabel: dayLabel,
  fmt: fmt,
  esc: esc,
  toast: toast,
  goSetup: () => switchView('setup')
};

/* ============================================================
   NAV + BOOT
   ============================================================ */
/* ------------------------------------------------------------
   Five full screens in one page.

   Sections are ordered, and moving between them is animated in the
   direction you travelled. You can jump straight to one from the nav,
   or walk the run: arrow keys and the wheel hand over only once the
   current section has nothing left to scroll, so a long list never
   loses a fight with the page. On a phone a horizontal swipe moves
   between sections, because that gesture is not already spoken for.
   ------------------------------------------------------------ */
const ALL_VIEWS = ['month', 'add', 'family', 'insights', 'setup'];
let VIEWS = ALL_VIEWS.slice();
const VIEW_NAMES = { month: 'Month', add: 'Add', family: 'Family', insights: 'Insights', setup: 'Setup' };
let currentView = 'month';

function switchView(name, dir) {
  const known = VIEWS.indexOf(name) > -1;
  if (!known) return;
  const changed = name !== currentView;
  const step = typeof dir === 'number' ? dir : (VIEWS.indexOf(name) - VIEWS.indexOf(currentView));
  currentView = name;
  document.body.dataset.view = name;        // lets the Ask button step aside on Add

  $$('.view').forEach(v => { v.hidden = v.id !== 'view-' + name; });
  $$('.tab, .snav').forEach(t => t.classList.toggle('active', t.dataset.view === name));
  $$('#deckNav .deck-dot').forEach(d => d.classList.toggle('on', d.dataset.view === name));

  const view = $('#view-' + name);
  if (changed && view) {
    view.classList.remove('enter-down', 'enter-up');
    void view.offsetWidth;                       // restart the animation
    view.classList.add(step < 0 ? 'enter-up' : 'enter-down');
  }

  const sc = $('#view-' + name + ' .scroll');
  if (sc) sc.scrollTop = 0;
  window.BPCharts.hideTip();
  if (name === 'add') {
    if (!editingExpenseId) $('#expDate').value = defaultExpenseDate();
    renderPickers();
    setTimeout(() => $('#expAmount').focus(), 60);
  }
  if (name === 'family') renderFamily();
  if (name === 'insights') renderInsights();
  if (name === 'setup') renderSetup();
}
$$('.tab, .snav').forEach(t => t.addEventListener('click', () => switchView(t.dataset.view)));

function renderDeckNav() {
  $('#deckNav').innerHTML = VIEWS.map(v =>
    '<button class="deck-dot' + (v === currentView ? ' on' : '') + '" data-view="' + v + '"' +
    ' title="' + VIEW_NAMES[v] + '" aria-label="' + VIEW_NAMES[v] + '"></button>').join('');
}

/* A section nobody asked for is a section in the way. Lending is off unless
   somebody says they lend, and when it is off the tab, its nav dot and its
   button on the Add form all go with it. */
function applyModules() {
  const lend = !!(state.modules && state.modules.lending);
  VIEWS = ALL_VIEWS.filter(v => v !== 'family' || lend);
  $$('.tab[data-view="family"], .snav[data-view="family"]').forEach(el => { el.hidden = !lend; });
  $$('[data-type="reimb"], [data-module="lending"]').forEach(el => { el.hidden = !lend; });
  if (!lend) {
    const strip = $('#familyStrip');
    if (strip) strip.hidden = true;
    if (expType === 'reimb') setExpType('personal');
    if (currentView === 'family') { switchView('month'); return; }
  }
  renderDeckNav();
}
renderDeckNav();
$('#deckNav').addEventListener('click', e => {
  const d = e.target.closest('[data-view]');
  if (d) switchView(d.dataset.view);
});

$('#wizNext').addEventListener('click', () => wizNext());
$('#wizBack').addEventListener('click', () => wizBack());

function goSection(delta) {
  const i = VIEWS.indexOf(currentView) + delta;
  if (i < 0 || i >= VIEWS.length) return false;
  switchView(VIEWS[i], delta);
  return true;
}

/* One section per flick. A wheel or a swipe keeps firing after the change has
   landed, and the new section starts at its own top with nothing scrolled, so
   the tail of the same gesture would immediately push past the threshold again
   and carry you three or four screens. Momentum gets a cooling-off period;
   keystrokes and taps never do, because those are deliberate. */
let navLock = 0;
const navLocked = () => Date.now() < navLock;
function glideSection(delta) {
  if (navLocked()) return false;
  if (!goSection(delta)) return false;
  navLock = Date.now() + 700;       // just past the section animation
  overscroll = 0;
  return true;
}
const activeScroll = () => $('#view-' + currentView + ' .scroll');
function scrollEdge(el) {
  if (!el) return { top: true, bottom: true };
  return {
    top: el.scrollTop <= 1,
    bottom: el.scrollTop + el.clientHeight >= el.scrollHeight - 1
  };
}
const navBlocked = () => !$('#modal').hidden || wizOpen() || document.body.classList.contains('ai-open');

/* Something nested inside the section may have its own vertical scroll. It keeps
   the wheel only while it still has somewhere to go — and only if it genuinely
   scrolls vertically. A chart scrolls sideways, never down, so it must not stand
   between the wheel and the page: that was why Insights, which is nearly all
   charts, refused to move. */
function innerScrollerWithRoom(el, dy) {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if (n.classList && n.classList.contains('scroll')) return null;   // the section's own scroller
    if (n.scrollHeight > n.clientHeight + 2) {
      const oy = getComputedStyle(n).overflowY;
      if (oy === 'auto' || oy === 'scroll') {
        const atTop = n.scrollTop <= 1;
        const atBottom = n.scrollTop + n.clientHeight >= n.scrollHeight - 1;
        if ((dy > 0 && !atBottom) || (dy < 0 && !atTop)) return n;
      }
    }
  }
  return null;
}

/* the wheel only changes section after a deliberate push past the end */
let overscroll = 0, overTimer = null;
document.addEventListener('wheel', e => {
  if (navBlocked() || !e.deltaY) return;
  // while a change is settling, swallow the tail of the same flick
  if (navLocked()) { overscroll = 0; return; }
  if (e.target instanceof Element && innerScrollerWithRoom(e.target, e.deltaY)) { overscroll = 0; return; }
  const edge = scrollEdge(activeScroll());
  const past = (e.deltaY > 0 && edge.bottom) || (e.deltaY < 0 && edge.top);
  if (!past) { overscroll = 0; return; }
  overscroll += e.deltaY;
  clearTimeout(overTimer);
  overTimer = setTimeout(() => { overscroll = 0; }, 260);
  if (Math.abs(overscroll) > 180) glideSection(overscroll > 0 ? 1 : -1);
}, { passive: true });

document.addEventListener('keydown', e => {
  if (navBlocked() || e.metaKey || e.ctrlKey || e.altKey) return;
  const t = e.target;
  if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
  if (t && t.closest && t.closest('#railBars')) return;    // the rail owns left and right
  const down = e.key === 'ArrowDown' || e.key === 'PageDown';
  const up = e.key === 'ArrowUp' || e.key === 'PageUp';
  if (!down && !up) return;
  const edge = scrollEdge(activeScroll());
  if (down && edge.bottom && goSection(1)) e.preventDefault();
  else if (up && edge.top && goSection(-1)) e.preventDefault();
});

/* horizontal swipe: the one gesture no list has claimed.
   Only something that can genuinely scroll sideways gets to keep the gesture —
   a chart that fits its box cannot, so Insights swipes like everything else. */
function scrollsSideways(el) {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if (n.scrollWidth > n.clientWidth + 2) {
      const ox = getComputedStyle(n).overflowX;
      if (ox === 'auto' || ox === 'scroll') return true;
    }
  }
  return false;
}
let sw = null;
document.addEventListener('touchstart', e => {
  if (navBlocked() || e.touches.length !== 1) { sw = null; return; }
  if (e.target.closest && e.target.closest('#railBars, #aiFab')) { sw = null; return; }   // dragging Ask is not a swipe
  if (e.target instanceof Element && scrollsSideways(e.target)) { sw = null; return; }
  const t = e.touches[0];
  sw = { x: t.clientX, y: t.clientY };
}, { passive: true });
document.addEventListener('touchend', e => {
  if (!sw) return;
  const t = e.changedTouches[0];
  const dx = t.clientX - sw.x, dy = t.clientY - sw.y;
  sw = null;
  if (Math.abs(dx) > 72 && Math.abs(dx) > Math.abs(dy) * 1.8) glideSection(dx < 0 ? 1 : -1);
}, { passive: true });

/* full redraw; renderAllLight skips the heavier setup/chart passes */
function renderAll() { renderMonth(); renderFamily(); renderInsights(); renderSetup(); renderPickers(); }
function renderAllLight() { renderMonth(); renderFamily(); renderInsights(); renderPickers(); }

$('#expDate').value = todayStr();
$('#expAccount').value = (state.accounts[0] || {}).id || '';
$('#expMethod').value = (state.methods[0] || {}).id || '';
applyModules();
renderMonth();
renderPickers();

/* An install that has never been set up has nothing to show — no accounts, no
   categories, no month. Ask, before the empty screens can confuse anybody. */
if (!state.setup.done) startWizard();

/* ------------------------------------------------------------
   WHAT'S NEW — shown once, the first time an existing install opens a
   new version. Kept on this device only (not synced): each device shows
   it once. A fresh install goes through the wizard instead, so it is
   marked as seen straight away. Change WHATS_NEW for the next update.
   ------------------------------------------------------------ */
const WHATS_NEW = '2026-12';
const WN_KEY = 'kv.whatsnew';
function whatsNew() {
  let seen = '';
  try { seen = localStorage.getItem(WN_KEY) || ''; localStorage.setItem(WN_KEY, WHATS_NEW); } catch (e) { return; }
  if (!state.setup.done || seen === WHATS_NEW) return;
  const li = (b, t) => '<li><b>' + b + '</b> ' + t + '</li>';
  openModal({
    title: 'What is new',
    body:
      '<ul class="wn-list">' +
        li('Budget plan by month.', 'A change in Setup applies from the month on screen onward. Earlier months keep their plan.') +
        li('Savings accounts.', 'Setup → Accounts → edit → Saving. It stays out of what you have to spend.') +
        li('Card refunds.', 'Add the refund as income on the card. It cuts what you owe.') +
        li('Fix any entry.', 'Tap a line in an account’s history to change or delete it. Deletes can be undone for a few seconds.') +
        li('Year view.', 'Insights → Year shows twelve months and every category against its budget.') +
        li('Fewer double entries.', 'It asks before adding the same amount, day and category twice.') +
        li('Ask (optional).', 'Ask about your spending, or add entries from a bill photo. Needs your own Anthropic key in Setup → Assistant. Nothing is saved until you approve.') +
      '</ul>' +
      '<div class="section-head sub"><h2>Changed</h2></div>' +
      '<ul class="wn-list">' +
        li('Note suggestions', 'now fill only the note, never the category or account.') +
        li('Plan for me and the month-end review', 'change budgets from now on, not past months.') +
        li('Log fixed bills', 'remembers the account and method you used last time.') +
      '</ul>',
    actions: [{ label: 'Got it', kind: 'btn-primary' }]
  });
}
whatsNew();
$('#sideFoot').textContent = 'Saved on this device. Back up from Setup.';

/* a home-screen shortcut opens straight onto a section (?view=add); agent.js
   handles ?ask and ?share, and tidies the address afterwards */
const launchView = new URLSearchParams(location.search).get('view');
if (launchView && VIEWS.indexOf(launchView) > -1) switchView(launchView);

document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  renderBanners();
  renderMonth();
  // coming back to the app is exactly when the other device's entries matter
  if (autoSyncOn() && Date.now() - lastAutoSync > 120000) runSync(false);
});

if (loadFailure) {
  setTimeout(() => openModal({
    title: 'Your saved data could not be opened',
    body: loadFailure === 'unreadable'
      ? '<p>The data stored in this browser is damaged and could not be read. It has <strong>not</strong> been deleted.</p>' +
        '<p>Restore your most recent backup from Setup, or sync from your other device.</p>'
      : '<p>Something went wrong opening your data, so the app has started empty. Your saved data is <strong>still on this device</strong> and has not been changed.</p>' +
        '<p><strong>Do not add anything yet</strong> — reload the page first. If it keeps happening, restore a backup or sync from your other device.</p>',
    actions: [{ label: 'Understood', kind: 'btn-primary' }]
  }), 600);
}

if (pendingDedupeNotice) {
  setTimeout(() => {
    toast('Merged ' + pendingDedupeNotice + ' duplicated entries from syncing');
    pendingDedupeNotice = 0;
  }, 900);
}

/* the sections are walkable, but nothing on a phone says so — say it once */
if (!state.dismissed.navHint && !wizOpen()) {
  setTimeout(() => {
    toast('Swipe sideways, or scroll past the end, to move between sections');
    state.dismissed.navHint = Date.now();
    save(true);
  }, 1800);
}

// first sync of the session, once the UI has settled
if (autoSyncOn()) setTimeout(() => runSync(false), 2500);

let rt = null;
window.addEventListener('resize', () => {
  clearTimeout(rt);
  rt = setTimeout(() => { window.BPCharts.hideTip(); renderInsights(); }, 180);
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(err => console.warn('SW failed', err));
  });
}

})();
