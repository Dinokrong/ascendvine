// Stock Pitches P&L tracker (admin beta).
// Right-hand panel next to the pitch decks: portfolio P&L by month, weekly winners & losers,
// and — while a deck is hovered — that stock's price since the pitch with its entry and target.
// Prices: free daily closes saved by the Supabase job "pitch-prices" (stock-sdk, split-adjusted).
import { supabase } from './auth-client.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = (x, d = 1) => (x == null || !isFinite(x) ? '—' : (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x * 100).toFixed(d) + '%');
const money = (x) => (x == null || !isFinite(x) ? '—' : '$' + (x >= 1000 ? x.toLocaleString('en-US', { maximumFractionDigits: 0 }) : x.toFixed(2)));
const tone = (x) => (x > 0.0005 ? 'up' : x < -0.0005 ? 'down' : 'flat');
const fmtDate = (d, o = { month: 'short', day: 'numeric', year: 'numeric' }) => new Date(d + 'T12:00:00').toLocaleDateString('en-US', o);
const NS = 'http://www.w3.org/2000/svg';

let pitches = [];          // all pitches from the database
let byId = new Map();      // drive_id -> pitch
let updated = null;
let panel = null;
let weekIdx = -1;          // which week the winners/losers list shows
let weeks = [];
let hoverId = null;
const daily = new Map();   // symbol|date -> daily closes (loaded on hover)

// ---------- maths ----------
function sign(p) { return p.direction === 'short' ? -1 : 1; }
function entryOf(p) {
  if (p.entry_override != null) return { d: p.pitch_date, c: Number(p.entry_override) * (Number(p.adj) || 1) };
  return p.entry ? { d: p.entry.d, c: Number(p.entry.c) } : null;
}
function tracked(p) { return p.symbol && p.direction !== 'none' && entryOf(p) && p.last; }
function pnl(p) { const e = entryOf(p); return tracked(p) ? (Number(p.last.c) / e.c - 1) * sign(p) : null; }
function targetAdj(p) { return p.target != null && p.adj ? Number(p.target) * Number(p.adj) : p.target != null && !p.adj ? Number(p.target) : null; }
// price series since the pitch: entry point first, then weekly closes
function series(p) {
  const e = entryOf(p);
  return [[e.d, e.c], ...(p.weekly || []).filter(([d]) => d > e.d).map(([d, c]) => [d, Number(c)])];
}
function priceAt(s, day) { let v = null; for (const [d, c] of s) { if (d <= day) v = c; else break; } return v; }

// Equal-weight portfolio of every tracked pitch from its pitch date on (shorts gain when price falls).
function monthly() {
  const live = pitches.filter(tracked).map((p) => ({ p, s: series(p), e: entryOf(p) }));
  if (!live.length) return [];
  const first = live.reduce((m, x) => (x.e.d < m ? x.e.d : m), '9999');
  const out = [];
  let y = +first.slice(0, 4), m = +first.slice(5, 7) - 1;
  const today = updated || new Date().toISOString().slice(0, 10);
  let cum = 1;
  while (true) {
    const start = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
    if (start > today) break;
    const end = new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10);
    const rs = [];
    for (const x of live) {
      if (x.e.d > end) continue;
      const a = x.e.d >= start ? x.e.c : priceAt(x.s, new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10));
      const b = priceAt(x.s, end);
      if (a && b) rs.push((b / a - 1) * sign(x.p));
    }
    const r = rs.length ? rs.reduce((s, v) => s + v, 0) / rs.length : 0;
    cum *= 1 + r;
    out.push({ key: start.slice(0, 7), r, cum: cum - 1, n: rs.length });
    m++; if (m > 11) { m = 0; y++; }
  }
  return out;
}

function buildWeeks() {
  const set = new Set();
  pitches.filter(tracked).forEach((p) => (p.weekly || []).forEach(([d]) => set.add(d)));
  // keep one date per calendar week (the latest), newest last
  const byWeek = new Map();
  [...set].sort().forEach((d) => { const t = new Date(d + 'T12:00:00'); const mon = new Date(t); mon.setDate(t.getDate() - ((t.getDay() + 6) % 7)); byWeek.set(mon.toISOString().slice(0, 10), d); });
  weeks = [...byWeek.entries()].map(([mon, d]) => ({ mon, d }));
}
function weekMoves(i) {
  const w = weeks[i]; if (!w) return [];
  const prevEnd = new Date(w.mon + 'T12:00:00'); prevEnd.setDate(prevEnd.getDate() - 1);
  const pe = prevEnd.toISOString().slice(0, 10);
  return pitches.filter(tracked).map((p) => {
    const s = series(p); const e = entryOf(p);
    if (e.d > w.d) return null;
    const a = e.d > pe ? e.c : priceAt(s, pe); const b = priceAt(s, w.d);
    return a && b ? { p, r: (b / a - 1) * sign(p) } : null;
  }).filter(Boolean).sort((a, b) => b.r - a.r);
}

// ---------- tiny SVG helpers ----------
function el(tag, attrs = {}, text) { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (text != null) n.textContent = text; return n; }
const W = 420, H = 230, PL = 44, PR = 14, PT = 14, PB = 26;

function axisY(svg, lo, hi, fmt) {
  for (let i = 0; i <= 4; i++) {
    const v = lo + (hi - lo) * i / 4; const y = PT + (H - PT - PB) * (1 - i / 4);
    svg.append(el('line', { x1: PL, x2: W - PR, y1: y, y2: y, class: 'pt-grid' }));
    svg.append(el('text', { x: PL - 6, y: y + 3, class: 'pt-ax', 'text-anchor': 'end' }, fmt(v)));
  }
}

function drawPortfolio(box) {
  const ms = monthly();
  if (!ms.length) { box.innerHTML = '<p class="pt-empty">Prices are loading for the first time. Check back in a minute.</p>'; return; }
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'pt-svg', role: 'img', 'aria-label': 'Portfolio P&L by month' });
  const vals = ms.flatMap((m) => [m.r, m.cum]);
  let lo = Math.min(0, ...vals), hi = Math.max(0, ...vals); const pad = (hi - lo) * 0.08 || 0.05; lo -= pad; hi += pad;
  const y = (v) => PT + (H - PT - PB) * (1 - (v - lo) / (hi - lo));
  const bw = (W - PL - PR) / ms.length;
  axisY(svg, lo, hi, (v) => Math.round(v * 100) + '%');
  svg.append(el('line', { x1: PL, x2: W - PR, y1: y(0), y2: y(0), class: 'pt-zero' }));
  let lastYear = '';
  ms.forEach((m, i) => {
    const x = PL + i * bw;
    const r = el('rect', { x: x + bw * 0.15, width: Math.max(1, bw * 0.7), y: Math.min(y(0), y(m.r)), height: Math.max(1, Math.abs(y(m.r) - y(0))), class: 'pt-bar ' + tone(m.r) });
    r.append(el('title', {}, fmtDate(m.key + '-15', { month: 'long', year: 'numeric' }) + ': ' + pct(m.r) + ' (' + m.n + ' stocks) · total ' + pct(m.cum)));
    svg.append(r);
    const yr = m.key.slice(0, 4);
    const firstFar = i === 0 && !ms.slice(1, 4).some((n) => n.key.endsWith('-01'));
    if (yr !== lastYear && (m.key.endsWith('-01') || firstFar)) { svg.append(el('text', { x: x + 1, y: H - 8, class: 'pt-ax' }, yr)); lastYear = yr; }
  });
  const pts = ms.map((m, i) => `${PL + (i + 0.5) * bw},${y(m.cum)}`).join(' ');
  svg.append(el('polyline', { points: pts, class: 'pt-cum' }));
  const lx = PL + (ms.length - 0.5) * bw, ly = y(ms.at(-1).cum);
  svg.append(el('circle', { cx: lx, cy: ly, r: 3, class: 'pt-dot' }));
  box.replaceChildren(svg);
  return ms;
}

function drawStock(box, p, pts) {
  const e = entryOf(p); const tgt = targetAdj(p);
  const s = pts && pts.length ? pts : series(p);
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'pt-svg', role: 'img', 'aria-label': p.ticker + ' price since the pitch' });
  const prices = s.map(([, c]) => c).concat(e.c, tgt ?? e.c);
  let lo = Math.min(...prices), hi = Math.max(...prices); const pad = (hi - lo) * 0.08 || hi * 0.05; lo -= pad; hi += pad;
  const t0 = new Date(s[0][0]).getTime(), t1 = Math.max(new Date(s.at(-1)[0]).getTime(), t0 + 864e5);
  const x = (d) => PL + (W - PL - PR - 40) * (new Date(d).getTime() - t0) / (t1 - t0);
  const y = (v) => PT + (H - PT - PB) * (1 - (v - lo) / (hi - lo));
  axisY(svg, lo, hi, (v) => '$' + (v >= 100 ? Math.round(v) : v.toFixed(v >= 10 ? 0 : 1)));
  const ref = (v, cls, label) => { svg.append(el('line', { x1: PL, x2: W - PR - 40, y1: y(v), y2: y(v), class: cls })); svg.append(el('text', { x: W - PR - 36, y: y(v) + 3, class: 'pt-ref-l ' + cls }, label)); };
  ref(e.c, 'pt-entry', 'Entry');
  if (tgt != null) ref(tgt, 'pt-target', 'Target');
  const good = (s.at(-1)[1] / e.c - 1) * sign(p) >= 0;
  svg.append(el('polyline', { points: s.map(([d, c]) => `${x(d)},${y(c)}`).join(' '), class: 'pt-line ' + (good ? 'up' : 'down') }));
  svg.append(el('circle', { cx: x(s.at(-1)[0]), cy: y(s.at(-1)[1]), r: 3.5, class: 'pt-dot ' + (good ? 'up' : 'down') }));
  svg.append(el('text', { x: PL, y: H - 8, class: 'pt-ax' }, fmtDate(s[0][0], { month: 'short', year: 'numeric' })));
  svg.append(el('text', { x: W - PR - 40, y: H - 8, class: 'pt-ax', 'text-anchor': 'end' }, fmtDate(s.at(-1)[0], { month: 'short', year: 'numeric' })));
  box.replaceChildren(svg);
}

// ---------- panel ----------
function statTiles(list) {
  return '<div class="pt-stats">' + list.map(([k, v, cls]) => '<div class="pt-stat"><span>' + esc(k) + '</span><strong class="' + (cls || '') + '">' + v + '</strong></div>').join('') + '</div>';
}

function moversHtml() {
  if (!weeks.length) return '';
  if (weekIdx < 0 || weekIdx >= weeks.length) weekIdx = weeks.length - 1;
  const mv = weekMoves(weekIdx);
  const up = mv.filter((m) => m.r > 0.0005), down = mv.filter((m) => m.r < -0.0005).reverse();
  const row = (m) => '<li data-id="' + esc(m.p.drive_id) + '"><b>' + esc(m.p.ticker) + '</b>' + (m.p.direction === 'short' ? '<i>short</i>' : '') + '<span class="' + tone(m.r) + '">' + pct(m.r) + '</span></li>';
  return '<section class="pt-week"><div class="pt-week-head"><button type="button" class="pt-wk" data-step="-1" aria-label="Previous week"' + (weekIdx <= 0 ? ' disabled' : '') + '>‹</button>' +
    '<h4>Week of ' + fmtDate(weeks[weekIdx].mon, { month: 'short', day: 'numeric', year: 'numeric' }) + '</h4>' +
    '<button type="button" class="pt-wk" data-step="1" aria-label="Next week"' + (weekIdx >= weeks.length - 1 ? ' disabled' : '') + '>›</button></div>' +
    '<p class="pt-week-sum">' + up.length + ' up · ' + down.length + ' down' + (mv.length ? ' · average ' + '<span class="' + tone(mv.reduce((s, m) => s + m.r, 0) / mv.length) + '">' + pct(mv.reduce((s, m) => s + m.r, 0) / mv.length) + '</span>' : '') + '</p>' +
    '<div class="pt-cols"><div><h5>Winners</h5><ol>' + (up.slice(0, 5).map(row).join('') || '<li class="pt-none">None</li>') + '</ol></div>' +
    '<div><h5>Losers</h5><ol>' + (down.slice(0, 5).map(row).join('') || '<li class="pt-none">None</li>') + '</ol></div></div></section>';
}

function showPortfolio() {
  hoverId = null;
  const live = pitches.filter(tracked);
  const ms = monthly();
  const total = ms.length ? ms.at(-1).cum : null;
  const wins = live.filter((p) => pnl(p) > 0).length;
  const best = [...live].sort((a, b) => pnl(b) - pnl(a))[0];
  panel.innerHTML = '<div class="pt-head"><h3>Pitch portfolio</h3><p>Equal weight, every pitch held from its pitch date. Hover a deck to see that stock.</p></div>' +
    statTiles([
      ['Total P&L', pct(total), tone(total)],
      ['Hit rate', live.length ? Math.round(wins / live.length * 100) + '%' : '—'],
      ['Positions', String(live.length)],
      ['Best call', best ? esc(best.ticker) + ' ' + pct(pnl(best), 0) : '—', best ? tone(pnl(best)) : ''],
    ]) +
    '<h4 class="pt-sub">P&L by month <span class="pt-key"><i class="sw up"></i>month <i class="sw line"></i>total</span></h4><div class="pt-chart"></div>' +
    moversHtml() + foot();
  drawPortfolio(panel.querySelector('.pt-chart'));
}

function foot() {
  return '<p class="pt-foot">Prices as of ' + (updated ? fmtDate(updated) : '—') + ' (free daily closes, split-adjusted; updates each weekday evening). Not investment advice.</p>';
}

async function showStock(p) {
  hoverId = p.drive_id;
  const e = entryOf(p); const tgt = targetAdj(p); const now = p.last ? Number(p.last.c) : null;
  const head = '<div class="pt-head"><h3>' + esc(p.ticker) + ' <span class="pt-dir ' + p.direction + '">' + (p.direction === 'short' ? 'Short' : p.direction === 'long' ? 'Buy' : 'Trade') + '</span></h3>' +
    '<p>Pitched ' + fmtDate(p.pitch_date) + (p.date_note ? ' <em>(' + esc(p.date_note) + ')</em>' : '') + '</p></div>';
  if (!tracked(p)) {
    const why = !p.symbol || p.direction === 'none' ? (p.target_note || 'No free price data for this one.')
      : 'The free price feed has no history from the pitch day.';
    panel.innerHTML = head + '<p class="pt-empty">' + esc(why) + '</p>' +
      (p.symbol && p.direction !== 'none' && !e ? '<form class="pt-fix" data-id="' + esc(p.drive_id) + '"><label>Price on pitch day ($) <input type="number" step="0.01" min="0" required></label><button type="submit">Save</button></form>' : '') + foot();
    return;
  }
  const r = pnl(p);
  const toTarget = tgt != null && now ? (tgt / now - 1) : null;
  panel.innerHTML = head + statTiles([
    ['Current', money(now)],
    ['Target', tgt != null ? money(tgt) : '—'],
    ['P&L since pitch', pct(r), tone(r)],
    [p.direction === 'short' ? 'Left to target' : 'Upside left', toTarget != null ? pct(toTarget * sign(p)) : '—'],
  ]) + '<h4 class="pt-sub">Price since pitch <span class="pt-key"><i class="sw entry"></i>entry ' + money(e.c) + (tgt != null ? ' <i class="sw target"></i>target' : '') + '</span></h4><div class="pt-chart"></div>' +
    (p.target_note ? '<p class="pt-note">' + esc(p.target_note) + '</p>' : '') +
    (p.adj && Math.abs(p.adj - 1) > 0.02 ? '<p class="pt-note">Prices adjusted for splits and dividends since the pitch; the deck\'s target of $' + Number(p.target ?? 0).toFixed(2) + ' is shown on the same basis.</p>' : '') + foot();
  const box = panel.querySelector('.pt-chart');
  drawStock(box, p);
  const key = p.symbol + '|' + e.d;
  if (!daily.has(key)) {
    const { data } = await supabase.rpc('pitch_daily', { sym: p.symbol, since: e.d });
    daily.set(key, (data || []).filter(([d]) => d >= e.d).map(([d, c]) => [d, Number(c)]));
  }
  if (hoverId === p.drive_id && daily.get(key).length > 1) drawStock(box, p, daily.get(key));
}

// ---------- card labels ----------
export function decorate(filesEl) {
  filesEl.querySelectorAll('.rl-card[data-id]').forEach((c) => {
    const p = byId.get(c.dataset.id);
    if (!p || c.querySelector('.pt-tag')) return;
    const r = pnl(p);
    const tag = document.createElement('span');
    tag.className = 'pt-tag ' + (r == null ? 'flat' : tone(r));
    tag.innerHTML = '<b>' + esc(p.ticker) + '</b>' + (p.direction === 'short' ? '<i>short</i>' : '') + (r != null ? '<span>' + pct(r, 0) + '</span>' : '');
    c.prepend(tag);
  });
}

export async function mountTracker(panelEl, filesEl) {
  panel = panelEl;
  panel.innerHTML = '<p class="pt-empty">Loading P&L…</p>';
  const { data, error } = await supabase.rpc('pitch_dashboard');
  if (error || !data) { panel.innerHTML = '<p class="pt-empty">Could not load prices.</p>'; return; }
  pitches = data.pitches || []; updated = data.updated;
  byId = new Map(pitches.map((p) => [p.drive_id, p]));
  buildWeeks(); weekIdx = weeks.length - 1;
  decorate(filesEl);
  showPortfolio();

  // Hover (or keyboard focus) on a deck shows that stock; leaving the decks returns to the portfolio.
  let leaveTimer = null;
  const enter = (e) => {
    const c = e.target.closest('.rl-card[data-id]');
    if (!c || !byId.has(c.dataset.id)) return;
    clearTimeout(leaveTimer);
    if (hoverId !== c.dataset.id) showStock(byId.get(c.dataset.id));
  };
  filesEl.addEventListener('mouseover', enter);
  filesEl.addEventListener('focusin', enter);
  filesEl.addEventListener('mouseleave', () => { leaveTimer = setTimeout(() => { if (hoverId) showPortfolio(); }, 250); });
  panel.addEventListener('mouseenter', () => clearTimeout(leaveTimer));
  panel.addEventListener('mouseleave', () => { if (hoverId && !panel.contains(document.activeElement)) showPortfolio(); });
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('.pt-wk');
    if (b) { weekIdx += Number(b.dataset.step); panel.querySelector('.pt-week').outerHTML = moversHtml(); return; }
    const li = e.target.closest('li[data-id]');
    if (li && byId.has(li.dataset.id)) showStock(byId.get(li.dataset.id));
  });
  panel.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target.closest('.pt-fix'); if (!f) return;
    const v = Number(f.querySelector('input').value);
    if (!(v > 0)) return;
    f.querySelector('button').disabled = true;
    const { error: err } = await supabase.from('stock_pitches').update({ entry_price_override: v, updated_at: new Date().toISOString() }).eq('drive_id', f.dataset.id);
    if (err) { f.querySelector('button').disabled = false; return; }
    const { data: fresh } = await supabase.rpc('pitch_dashboard');
    if (fresh) { pitches = fresh.pitches || []; byId = new Map(pitches.map((p) => [p.drive_id, p])); buildWeeks(); }
    filesEl.querySelectorAll('.pt-tag').forEach((t) => t.remove()); decorate(filesEl);
    showStock(byId.get(f.dataset.id));
  });
}
