/* ============================================================
   Charts — plain inline SVG, no libraries.

   Two data colours only, both taken from the app's money semantics
   rather than a chart palette: jade --series-income for in, coral
   --series-spent for out, on the dark Console panels. Direct value
   labels stay on every bar, because a number beats a hue.
   Copper (--accent) is reserved for reference marks — the average rule —
   so it never competes with the data.
   ============================================================ */
window.BPCharts = (function () {
'use strict';

const NS = 'http://www.w3.org/2000/svg';

const esc = s => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/* Indian short scale: 12,50,000 -> ₹12.5L */
function short(n) {
  const a = Math.abs(n);
  if (a >= 10000000) return '₹' + trim(n / 10000000) + 'Cr';
  if (a >= 100000)   return '₹' + trim(n / 100000) + 'L';
  if (a >= 1000)     return '₹' + trim(n / 1000) + 'k';
  return '₹' + Math.round(n);
}
function trim(v) {
  const r = Math.round(v * 10) / 10;
  return (r % 1 === 0 ? r.toFixed(0) : r.toFixed(1));
}
const full = n => '₹' + Math.round(n).toLocaleString('en-IN');

/* "nice" axis maximum so gridlines land on round numbers */
function niceMax(v) {
  if (v <= 0) return 1000;
  const mag = Math.pow(10, Math.floor(Math.log10(v)));
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].filter(s => s * mag >= v)[0] || 10;
  return step * mag;
}

/* Bars are near-square: this palette's weight comes from the fills and the
   hairline grid, so rounding them softens exactly the wrong thing. */
const R_V = 1.5, R_H = 2;

/* bar path with only the data-end corners rounded, anchored to the baseline */
function barV(x, y, w, h, r) {
  r = Math.min(r, w / 2, h);
  if (h <= 0.5) return '';
  return 'M' + x + ',' + (y + h) + 'V' + (y + r) +
         'a' + r + ',' + r + ' 0 0 1 ' + r + ',' + -r +
         'h' + (w - 2 * r) +
         'a' + r + ',' + r + ' 0 0 1 ' + r + ',' + r +
         'V' + (y + h) + 'Z';
}
function barH(x, y, w, h, r) {
  r = Math.min(r, h / 2, w);
  if (w <= 0.5) return '';
  return 'M' + x + ',' + y + 'H' + (x + w - r) +
         'a' + r + ',' + r + ' 0 0 1 ' + r + ',' + r +
         'v' + (h - 2 * r) +
         'a' + r + ',' + r + ' 0 0 1 ' + -r + ',' + r +
         'H' + x + 'Z';
}

/* ---------- tooltip ---------- */
const tip = () => document.getElementById('tip');
function showTip(html, ev) {
  const el = tip();
  el.innerHTML = html;
  el.hidden = false;
  const pad = 12;
  const r = el.getBoundingClientRect();
  let x = ev.clientX + 14, y = ev.clientY - r.height - 10;
  if (x + r.width > window.innerWidth - pad) x = ev.clientX - r.width - 14;
  if (x < pad) x = pad;
  if (y < pad) y = ev.clientY + 18;
  el.style.left = x + 'px';
  el.style.top = y + 'px';
}
function hideTip() { tip().hidden = true; }

function attach(svg) {
  svg.querySelectorAll('[data-tip]').forEach(el => {
    const html = el.getAttribute('data-tip');
    el.addEventListener('mouseenter', e => showTip(html, e));
    el.addEventListener('mousemove', e => showTip(html, e));
    el.addEventListener('mouseleave', hideTip);
    el.addEventListener('touchstart', e => {
      const t = e.touches[0];
      showTip(html, { clientX: t.clientX, clientY: t.clientY });
      clearTimeout(el._tt);
      el._tt = setTimeout(hideTip, 2200);
    }, { passive: true });
  });
}

function mount(host, svgMarkup) {
  host.innerHTML = svgMarkup;
  const svg = host.querySelector('svg');
  if (svg) attach(svg);
}
function empty(host, msg) {
  host.innerHTML = '<p class="empty">' + esc(msg) + '</p>';
}

/* ============================================================
   1. Income vs spending — grouped bars, 2 series over time
   ============================================================ */
function trend(host, data, opts) {
  opts = opts || {};
  if (!data.length || !data.some(d => d.income || d.spent)) {
    empty(host, opts.emptyMsg || 'Nothing to chart yet. Add income and a few expenses.');
    return;
  }
  // drop leading months from before anything was recorded — they only pad the axis.
  // A year keeps all twelve slots, so every year reads the same way.
  if (!opts.keepAll) while (data.length > 2 && !data[0].income && !data[0].spent) data = data.slice(1);
  const W = Math.max(280, host.clientWidth || 320);
  const H = 200;
  const m = { top: 12, right: 6, bottom: 26, left: 42 };
  const iw = W - m.left - m.right;
  const ih = H - m.top - m.bottom;

  const max = niceMax(Math.max.apply(null, data.map(d => Math.max(d.income, d.spent))));
  const y = v => m.top + ih - (v / max) * ih;

  const slot = iw / data.length;
  const gap = 2;                       // 2px surface gap between adjacent fills
  const bw = Math.min(26, (slot - 14 - gap) / 2);

  let g = '';
  for (let i = 0; i <= 2; i++) {
    const v = (max / 2) * i;
    const yy = y(v);
    g += '<line class="' + (i === 0 ? 'baseline' : 'gridline') + '" x1="' + m.left + '" x2="' + (W - m.right) + '" y1="' + yy + '" y2="' + yy + '"/>' +
         '<text class="tick" x="' + (m.left - 7) + '" y="' + (yy + 3.5) + '" text-anchor="end">' + short(v) + '</text>';
  }

  let bars = '';
  data.forEach((d, i) => {
    const cx = m.left + slot * i + slot / 2;
    const x1 = cx - bw - gap / 2;
    const x2 = cx + gap / 2;
    const tipHtml = '<b>' + esc(d.label) + '</b><br>Income ' + full(d.income) + '<br>Spent ' + full(d.spent) +
                    '<br>' + (d.income - d.spent >= 0 ? 'Saved ' : 'Over ') + full(Math.abs(d.income - d.spent));

    bars += '<path d="' + barV(x1, y(d.income), bw, m.top + ih - y(d.income), R_V) + '" fill="var(--series-income)"/>';
    bars += '<path d="' + barV(x2, y(d.spent), bw, m.top + ih - y(d.spent), R_V) + '" fill="var(--series-spent)"/>';
    bars += '<rect class="hitbox" data-tip="' + esc(tipHtml) + '" x="' + (cx - slot / 2) + '" y="' + m.top + '" width="' + slot + '" height="' + ih + '"/>';
    bars += '<text class="tick name" x="' + cx + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(d.label) + '</text>';
  });

  mount(host, '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" ' +
    'aria-label="' + esc(opts.aria || 'Income versus spending by month') + '">' + g + bars + '</svg>');
}

/* ============================================================
   2 & 3. Ranked horizontal bars — single series, direct labels
   ============================================================ */
function ranked(host, rows, opts) {
  opts = opts || {};
  rows = rows.filter(r => r.value > 0).sort((a, b) => b.value - a.value).slice(0, opts.limit || 8);
  if (!rows.length) { empty(host, opts.emptyMsg || 'No spending recorded yet.'); return; }

  const W = Math.max(280, host.clientWidth || 320);
  const rowH = 30, barH_ = 15;
  const labelW = Math.min(120, Math.max(78, Math.round(W * 0.30)));
  const valueW = 62;
  const H = rows.length * rowH + 6;
  const trackW = W - labelW - valueW - 8;
  const max = Math.max.apply(null, rows.map(r => r.value));
  const color = opts.color || 'var(--series-spent)';

  let out = '';
  rows.forEach((r, i) => {
    const yTop = i * rowH + 4;
    const yMid = yTop + barH_ / 2;
    const w = Math.max(2, (r.value / max) * trackW);
    const sub = r.sub ? '<br>' + esc(r.sub) : '';
    out +=
      '<text class="tick name" x="0" y="' + (yMid + 4) + '">' + esc(clip(r.label, labelW)) + '</text>' +
      '<rect x="' + labelW + '" y="' + yTop + '" width="' + trackW + '" height="' + barH_ + '" rx="1" fill="var(--track)"/>' +
      '<path d="' + barH(labelW, yTop, w, barH_, R_H) + '" fill="' + color + '"/>' +
      '<text class="vlabel" x="' + (W - 2) + '" y="' + (yMid + 4) + '" text-anchor="end">' + short(r.value) + '</text>' +
      '<rect class="hitbox" data-tip="' + esc('<b>' + esc(r.label) + '</b><br>' + full(r.value) + sub) + '" ' +
        'x="0" y="' + yTop + '" width="' + W + '" height="' + barH_ + '"/>';
  });

  mount(host, '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" ' +
    'aria-label="' + esc(opts.aria || 'Ranked spending') + '">' + out + '</svg>');
}

function clip(s, px) {
  const maxChars = Math.floor(px / 6.2);
  s = String(s);
  return s.length > maxChars ? s.slice(0, maxChars - 1) + '…' : s;
}

/* ============================================================
   4. Columns — one thin bar per day, with the average as a rule
   ============================================================ */
function columns(host, data, opts) {
  opts = opts || {};
  if (!data.length || !data.some(d => d.value > 0)) {
    empty(host, opts.emptyMsg || 'Nothing spent yet this month.');
    return;
  }
  const W = Math.max(280, host.clientWidth || 320);
  const H = 172;
  const m = { top: 12, right: 6, bottom: 22, left: 42 };
  const iw = W - m.left - m.right;
  const ih = H - m.top - m.bottom;

  const max = niceMax(Math.max.apply(null, data.map(d => d.value)));
  const y = v => m.top + ih - (v / max) * ih;
  const slot = iw / data.length;
  const bw = Math.max(2, Math.min(14, slot - 2));

  let g = '';
  for (let i = 0; i <= 2; i++) {
    const v = (max / 2) * i, yy = y(v);
    g += '<line class="' + (i === 0 ? 'baseline' : 'gridline') + '" x1="' + m.left + '" x2="' + (W - m.right) +
         '" y1="' + yy + '" y2="' + yy + '"/>' +
         '<text class="tick" x="' + (m.left - 7) + '" y="' + (yy + 3.5) + '" text-anchor="end">' + short(v) + '</text>';
  }

  /* the average is the point of the chart — it is what a "normal day" costs */
  const spentDays = data.filter(d => d.value > 0);
  const avg = spentDays.length ? spentDays.reduce((a, d) => a + d.value, 0) / spentDays.length : 0;
  if (avg > 0 && avg <= max) {
    const ya = y(avg);
    g += '<line class="avgline" x1="' + m.left + '" x2="' + (W - m.right) + '" y1="' + ya + '" y2="' + ya + '"/>' +
         '<text class="tick avg" x="' + (W - m.right) + '" y="' + (ya - 5) + '" text-anchor="end">avg ' + short(avg) + '</text>';
  }

  let bars = '';
  data.forEach((d, i) => {
    const cx = m.left + slot * i + slot / 2;
    const h = m.top + ih - y(d.value);
    if (d.value > 0) {
      bars += '<path d="' + barV(cx - bw / 2, y(d.value), bw, h, R_V) + '" fill="var(--series-spent)"' +
              (d.value > avg * 1.8 ? ' opacity="1"' : ' opacity="0.82"') + '/>';
    }
    if (d.tip) {
      bars += '<rect class="hitbox" data-tip="' + esc(d.tip) + '" x="' + (cx - slot / 2) + '" y="' + m.top +
              '" width="' + slot + '" height="' + ih + '"/>';
    }
    // only a few day numbers, or the axis turns to mush on a phone
    if (d.tick) {
      bars += '<text class="tick name" x="' + cx + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(d.label) + '</text>';
    }
  });

  mount(host, '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" ' +
    'aria-label="' + esc(opts.aria || 'Spending by day') + '">' + g + bars + '</svg>');
}

/* ============================================================
   5. Delta — change against the previous month, diverging from a
      centre rule: right means you spent more, left means less.
   ============================================================ */
function delta(host, rows, opts) {
  opts = opts || {};
  rows = rows.filter(r => Math.abs(r.value) >= (opts.floor || 1))
             .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
             .slice(0, opts.limit || 7);
  if (!rows.length) { empty(host, opts.emptyMsg || 'Nothing changed enough to show.'); return; }

  const W = Math.max(280, host.clientWidth || 320);
  const rowH = 30, bh = 15;
  const labelW = Math.min(112, Math.max(72, Math.round(W * 0.28)));
  const valueW = 62;
  const H = rows.length * rowH + 6;
  const trackW = W - labelW - valueW - 8;
  const mid = labelW + trackW / 2;
  const max = Math.max.apply(null, rows.map(r => Math.abs(r.value))) || 1;

  let out = '<line class="baseline" x1="' + mid + '" x2="' + mid + '" y1="2" y2="' + (H - 4) + '"/>';
  rows.forEach((r, i) => {
    const yTop = i * rowH + 4;
    const yMid = yTop + bh / 2;
    const w = Math.max(2, (Math.abs(r.value) / max) * (trackW / 2));
    const up = r.value > 0;
    const x = up ? mid : mid - w;
    const color = up ? 'var(--series-spent)' : 'var(--series-income)';
    const label = (up ? '+' : '−') + short(Math.abs(r.value));
    out +=
      '<text class="tick name" x="0" y="' + (yMid + 4) + '">' + esc(clip(r.label, labelW)) + '</text>' +
      '<rect x="' + x + '" y="' + yTop + '" width="' + w + '" height="' + bh + '" rx="1" fill="' + color + '"/>' +
      '<text class="vlabel" x="' + (W - 2) + '" y="' + (yMid + 4) + '" text-anchor="end" fill="' + color + '">' + label + '</text>' +
      '<rect class="hitbox" data-tip="' + esc('<b>' + esc(r.label) + '</b><br>Now ' + full(r.now) +
        '<br>Before ' + full(r.before) + '<br>' + (up ? 'Up ' : 'Down ') + full(Math.abs(r.value))) + '" ' +
        'x="0" y="' + yTop + '" width="' + W + '" height="' + bh + '"/>';
  });

  mount(host, '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" ' +
    'aria-label="' + esc(opts.aria || 'Change against last month') + '">' + out + '</svg>');
}

return { trend: trend, ranked: ranked, columns: columns, delta: delta, short: short, hideTip: hideTip,
         tips: attach };     // hover tooltips for any [data-tip] marks, e.g. the year grid
})();
