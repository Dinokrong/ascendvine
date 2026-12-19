// Interview Practice (admin beta) for the Question Bank flashcards.
// Privacy: the video, audio and transcript stay in this browser tab. Nothing is uploaded or saved;
// closing the window releases the camera and throws the recording away. The only downloads are the
// speech model files (once, then cached by the browser) and the question's model answer (same as "Show Answer").

const qb = new Proxy({}, { get: (_, k) => window.avineQB && window.avineQB[k] }); // flashcard hooks from app.js
const DURATIONS = [30, 60, 90, 120, 180];
const PREP_SECONDS = 30;
const LONG_PAUSE_S = 2;

// Finance terms we look for: [label, pattern]. Only terms that appear in the model answer are checked.
const TERMS = [
  ['WACC', /\bwacc\b|weighted average cost of capital/],
  ['EBITDA', /\bebitda\b|\bebit ?da\b|\bebida\b/],
  ['EBIT', /\bebit\b(?! ?da)|operating income/],
  ['D&A', /\bd ?(?:&|and) ?a\b|depreciation (?:and|&) amortization/],
  ['Depreciation', /depreciat/],
  ['Amortization', /amortiz/],
  ['CapEx', /\bcap ?ex\b|capital expenditure/],
  ['Working capital', /working capital|\bnwc\b/],
  ['Free cash flow', /free cash flow|\bu?fcf\b/],
  ['Unlevered', /unlevered/],
  ['Levered', /\blevered\b/],
  ['DCF', /\bdcf\b|discounted cash flow/],
  ['Terminal value', /terminal value/],
  ['Perpetuity growth', /perpetuit|gordon growth/],
  ['Exit multiple', /exit multiple/],
  ['Discount rate', /discount rate|discount(?:ed|ing)? (?:back|at)/],
  ['Present value', /present value|\bpv\b/],
  ['Cost of equity', /cost of equity/],
  ['Cost of debt', /cost of debt/],
  ['CAPM', /\bcapm\b|capital asset pricing/],
  ['Beta', /\bbeta\b/],
  ['Risk-free rate', /risk[- ]free/],
  ['Equity risk premium', /(?:equity|market) risk premium/],
  ['Enterprise value', /enterprise value|\btev\b|\bev\b/],
  ['Equity value', /equity value|market cap/],
  ['Net debt', /net debt/],
  ['Debt', /\bdebt\b/],
  ['Cash', /\bcash\b/],
  ['Preferred stock', /preferred/],
  ['Minority interest', /minority interest|non-?controlling interest/],
  ['Net income', /net income|\bearnings\b/],
  ['Revenue', /revenue|\bsales\b/],
  ['Margins', /margin/],
  ['Interest expense', /interest expense|interest payments?/],
  ['Taxes', /\btax/],
  ['Retained earnings', /retained earnings/],
  ['Balance sheet', /balance sheet/],
  ['Income statement', /income statement/],
  ['Cash flow statement', /cash flow statement|statement of cash flows/],
  ['PP&E', /\bpp ?(?:&|and) ?e\b|property,? plant/],
  ['Inventory', /inventor/],
  ['Accounts receivable', /receivable/],
  ['Accounts payable', /payable/],
  ['Goodwill', /goodwill/],
  ['Deferred taxes', /deferred tax/],
  ['LBO', /\blbo\b|leveraged buyout/],
  ['IRR', /\birr\b|internal rate of return/],
  ['MOIC', /\bmoic\b|multiple (?:of|on) (?:invested )?(?:capital|money)|cash[- ]on[- ]cash/],
  ['Leverage', /leverage/],
  ['Sponsor / PE firm', /sponsor|private equity/],
  ['Accretion', /accreti/],
  ['Dilution', /diluti/],
  ['EPS', /\beps\b|earnings per share/],
  ['P/E', /\bp ?\/ ?e\b|price[- ]to[- ]earnings|\bp ?e ratio/],
  ['Synergies', /synerg/],
  ['Comparable companies', /comparable compan|\bcomps\b|trading comps/],
  ['Precedent transactions', /precedent/],
  ['Multiples', /multiple/],
  ['Dividends', /dividend/],
  ['Share buybacks', /buyback|repurchase/],
  ['Shares outstanding', /shares outstanding|share count|diluted shares/],
  ['Yield', /\byield/],
  ['Coupon', /coupon/],
  ['Spread', /spread/],
  ['Interest rates', /interest rate/],
  ['Covenants', /covenant/],
  ['Senior debt', /senior (?:debt|secured|notes?)/],
  ['Equity', /\bequity\b/],
];
// ---------- Filler words ----------
// One finder drives both the count and the red highlights. Three kinds:
//  pause  – hesitation sounds (um, uh, er, hmm…)
//  filler – filler words and phrases (like, you know, basically, I mean…)
//  weak   – softeners (just, really, very): too common to call fillers, but worth a tip when overused
const PAUSE_SOUND = /^(?:u+m+|u+h+|e+r+m*|a+h+|h+m+|m+h*m+|mhm+|uh-?huh|nuh-?uh|er+)$/;
// Always fillers. Longer phrases first so "you know what i mean" counts once.
const FILLER_PHRASES = [
  'you know what i mean', 'at the end of the day', 'how do i say this', 'stuff like that', 'so to speak', 'whats the word',
  'to be honest', 'to be fair', 'dont you think', 'and all that', 'let me think', 'or something', 'or whatever', 'a little bit',
  'believe me', 'guess what', 'real quick', 'as it were', 'lets see', 'isnt it', 'and stuff', 'and things', 'ill just', 'i mean', 'you see',
  'basically', 'literally', 'honestly', 'seriously', 'totally', 'obviously', 'anyway', 'anyways', 'kinda', 'sorta', 'probably', 'tbh',
].map((p) => p.split(' '));
// Fillers only when used as a pause or tag: "So, …", "…, right?", "Look, …"  — not "it went up so much".
const PAUSE_WORDS = new Set(['like', 'well', 'so', 'right', 'okay', 'ok', 'yeah', 'yep', 'nah', 'look', 'listen', 'actually', 'clearly']);
const WEAK_WORDS = new Set(['just', 'really', 'very']);

function findFillers(tokens) {
  const bare = tokens.map((t) => String(t).toLowerCase().replace(/[’']/g, '').replace(/[^a-z-]/g, '').replace(/^-+|-+$/g, ''));
  const endsPause = (i) => /[,.?!…;:—-]$/.test(tokens[i] || '');
  const startsClause = (i) => i === 0 || endsPause(i - 1);
  const hits = [];
  for (let i = 0; i < tokens.length; i++) {
    const b = bare[i];
    if (!b) continue;
    if (PAUSE_SOUND.test(b)) { hits.push({ i, j: i, kind: 'pause', key: b.replace(/(.)\1+/g, '$1') }); continue; }
    // "you know" — but not "you know how to …" / "you know the …"
    if (b === 'you' && bare[i + 1] === 'know') {
      const p = FILLER_PHRASES[0];
      if (p.every((w, k) => bare[i + k] === w)) { hits.push({ i, j: i + 3, kind: 'filler', key: 'you know what I mean' }); i += 3; continue; }
      if (endsPause(i + 1) || startsClause(i) || !/^(how|what|that|the|a|an|it|about|why|when|where|who|if|this|those|these|him|her|them)$/.test(bare[i + 2] || '')) {
        hits.push({ i, j: i + 1, kind: 'filler', key: 'you know' }); i += 1; continue;
      }
    }
    // "kind of" / "sort of" as a hedge, not "a kind of business"
    if ((b === 'kind' || b === 'sort') && bare[i + 1] === 'of' && bare[i - 1] !== 'a' && bare[i - 1] !== 'the' && bare[i - 1] !== 'what' && bare[i - 1] !== 'this' && bare[i - 1] !== 'that') {
      hits.push({ i, j: i + 1, kind: 'filler', key: b + ' of' }); i += 1; continue;
    }
    const ph = FILLER_PHRASES.find((p) => p.every((w, k) => bare[i + k] === w));
    if (ph) { hits.push({ i, j: i + ph.length - 1, kind: 'filler', key: tokens.slice(i, i + ph.length).join(' ').toLowerCase().replace(/[^a-z' ]/g, '') }); i += ph.length - 1; continue; }
    if (PAUSE_WORDS.has(b)) {
      const tag = /[?]$/.test(tokens[i]) && (b === 'right' || b === 'okay' || b === 'ok' || b === 'yeah'); // "…, right?"
      const opener = startsClause(i) && endsPause(i);                                                       // "So, …" "Well, …"
      const likePause = b === 'like' && (endsPause(i) || endsPause(i - 1) || /^(um|uh|i|you|it|its|was|is|and|but|just|really|so)$/.test(bare[i + 1] || '') && endsPause(i - 1));
      if (tag || opener || likePause) { hits.push({ i, j: i, kind: 'filler', key: b }); continue; }
    }
    if (WEAK_WORDS.has(b)) hits.push({ i, j: i, kind: 'weak', key: b });
  }
  return hits;
}
function fillerStats(text) {
  const tokens = String(text || '').split(/\s+/).filter(Boolean);
  const hits = findFillers(tokens);
  const by = {};
  for (const h of hits) if (h.kind !== 'weak') by[h.key] = (by[h.key] || 0) + 1;
  return {
    pauses: hits.filter((h) => h.kind === 'pause').length,
    fillers: hits.filter((h) => h.kind === 'filler').length,
    weak: hits.filter((h) => h.kind === 'weak').length,
    top: Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 4),
  };
}

// Common speech-to-text slips on finance words. Applied to the transcript you see (you can still edit it).
const FINANCE_FIXES = [
  [/\ba creative\b/gi, 'accretive'], [/\baccreted\b/gi, 'accretive'], [/\bdie? ?lutive\b/gi, 'dilutive'],
  [/\bp\.? ?e\.?(?= ratio|\b)/gi, 'P/E'], [/\be\.? ?bit\.? ?(?:d\.? ?a|da)\b|\bebida\b|\bebitta\b/gi, 'EBITDA'],
  [/\bwhack\b/gi, 'WACC'], [/\bcap ?x\b|\bcap ex\b/gi, 'CapEx'], [/\bd ?(?:and|&) ?a\b/gi, 'D&A'],
  [/\bl\.? ?b\.? ?o\.?\b/gi, 'LBO'], [/\bd\.? ?c\.? ?f\.?\b/gi, 'DCF'], [/\bi\.? ?r\.? ?r\.?\b/gi, 'IRR'],
  [/\bmo ?ick\b|\bmoic\b/gi, 'MOIC'], [/\be\.? ?p\.? ?s\.?\b/gi, 'EPS'],
];
const fixFinance = (t) => FINANCE_FIXES.reduce((x, [re, to]) => x.replace(re, to), String(t || ''));
// Apply the same fixes to timed words, joining two-word slips ("a creative" -> "accretive").
function fixWords(words) {
  const out = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i], next = words[i + 1];
    if (next && !w.inferred && !next.inferred) {
      const pair = w.w + ' ' + next.w, fixed = fixFinance(pair);
      if (fixed !== pair && !fixed.includes(' ')) { out.push({ ...w, w: fixed, e: next.e }); i++; continue; }
      if (/^p$/i.test(w.w) && /^\.?e\.?[,.]?$/i.test(next.w)) { out.push({ ...w, w: 'P/E' + (/[,.]$/.test(next.w) ? next.w.slice(-1) : ''), e: next.e }); i++; continue; }
    }
    out.push({ ...w, w: w.inferred ? w.w : fixFinance(w.w) });
  }
  return out;
}
const norm = (s) => ' ' + fixFinance(s).toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, ' ') + ' ';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[c]));
const mmss = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const pick = (list) => list.find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || '';

// ---------- Styles ----------
document.head.insertAdjacentHTML('beforeend', `<style>
  .card-actions { flex-wrap: wrap; }
  dialog.iv [hidden] { display: none !important; }
  .iv-open { display: inline-flex; align-items: center; gap: .45rem; background: #fff; color: var(--text); border: 1px solid var(--border); border-radius: 4px;
    padding: .55rem 1.1rem; font: inherit; font-size: .8rem; letter-spacing: .03em; cursor: pointer; transition: border-color .15s, background .15s; }
  .iv-open:hover { background: #faf9f7; border-color: #cfcac3; }
  .iv-open:focus-visible { outline: 2px solid var(--text); outline-offset: 2px; }
  .iv-open svg { width: 16px; height: 16px; }
  .iv-pill { border-radius: 999px; padding: .02rem .38rem; background: #F5EDE0; color: #9A6022; font-size: .6rem; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; }
  dialog.iv { width: min(760px, calc(100vw - 2rem)); max-height: calc(100vh - 2rem); overflow: auto; margin: auto; inset: 0; padding: 0; border: 1px solid var(--border);
    border-radius: 14px; background: #fff; color: var(--text); box-shadow: 0 30px 80px -30px rgba(20,15,10,.45); }
  dialog.iv::backdrop { background: rgba(20,18,15,.38); }
  .iv-in { padding: 1.1rem 1.3rem 1.3rem; display: flex; flex-direction: column; gap: .85rem; }
  .iv-head { display: flex; align-items: center; gap: .5rem; }
  .iv-private { margin: .45rem 0 .2rem; padding: .45rem .65rem; border-radius: 8px; background: #eef6f0; color: #1f5f3a; font-size: .8rem; line-height: 1.4; }
  .iv-badge { border: 1px solid var(--border); border-radius: 999px; padding: .15rem .6rem; font-size: .72rem; color: var(--text-muted); }
  .iv-x { margin-left: auto; border: 0; background: none; font-size: 1.5rem; line-height: 1; color: var(--text-muted); cursor: pointer; padding: .1rem .35rem; }
  .iv-q { margin: 0; font-size: 1.12rem; line-height: 1.45; font-weight: 500; }
  .iv-stage { position: relative; aspect-ratio: 16 / 9; background: #151413; border-radius: 10px; overflow: hidden; }
  .iv-stage video { width: 100%; height: 100%; object-fit: cover; display: block; }
  #iv-live { transform: scaleX(-1); }
  #iv-play { object-fit: contain; background: #151413; }
  .iv-audio { position: absolute; inset: 0; display: grid; place-items: center; color: #d8d3cc; font-size: .9rem; }
  .iv-count { position: absolute; inset: 0; display: grid; place-items: center; background: rgba(15,14,13,.55); color: #fff; text-align: center; }
  .iv-count b { display: block; font-size: 3.2rem; font-weight: 600; line-height: 1; }
  .iv-count span { font-size: .85rem; opacity: .85; }
  .iv-rec { position: absolute; left: .75rem; top: .7rem; display: flex; align-items: center; gap: .4rem; background: rgba(15,14,13,.6); color: #fff;
    border-radius: 999px; padding: .2rem .65rem; font-size: .78rem; font-variant-numeric: tabular-nums; }
  .iv-rec i { width: 8px; height: 8px; border-radius: 50%; background: #e5484d; animation: iv-blink 1.2s infinite; }
  @keyframes iv-blink { 50% { opacity: .3; } }
  .iv-bar { height: 3px; background: #eeebe7; border-radius: 3px; overflow: hidden; }
  .iv-bar i { display: block; height: 100%; width: 0; background: var(--text); transition: width .1s linear; }
  .iv-ctrls { display: flex; align-items: center; gap: .9rem 1.1rem; flex-wrap: wrap; font-size: .84rem; color: var(--text-muted); }
  .iv-ctrls label { display: inline-flex; align-items: center; gap: .4rem; cursor: pointer; }
  .iv-ctrls select { font: inherit; font-size: .84rem; border: 1px solid var(--border); border-radius: 6px; padding: .25rem .4rem; background: #fff; }
  .iv-meter { width: 70px; height: 6px; background: #eeebe7; border-radius: 6px; overflow: hidden; }
  .iv-meter i { display: block; height: 100%; width: 0; background: #3f9a5a; transition: width .08s; }
  .iv-row { display: flex; align-items: center; gap: .75rem; flex-wrap: wrap; }
  .iv-row .iv-grow { flex: 1; min-width: 200px; }
  .iv-note { margin: 0; font-size: .78rem; color: var(--text-muted); }
  .iv-err { margin: 0; font-size: .84rem; color: #b42318; }
  .iv-err:empty { display: none; }
  .iv-btn { border: 1px solid var(--border); background: #fff; color: var(--text); border-radius: 4px; padding: .55rem 1.1rem; font: inherit; font-size: .8rem; letter-spacing: .03em; cursor: pointer; }
  .iv-btn:hover { background: #faf9f7; }
  .iv-btn.primary { background: var(--text); color: #fff; border-color: var(--text); text-transform: uppercase; letter-spacing: .05em; }
  .iv-btn.primary:hover { opacity: .8; background: var(--text); }
  .iv-btn:disabled { opacity: .5; cursor: default; }
  .iv-time { font-size: .84rem; color: var(--text-muted); font-variant-numeric: tabular-nums; margin-right: auto; }
  .iv-results { display: flex; flex-direction: column; gap: 1rem; border-top: 1px solid var(--border); padding-top: 1rem; }
  .iv-results h3 { margin: 0; font-size: .95rem; font-weight: 600; }
  .iv-stats { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: .5rem; }
  .iv-stat { border: 1px solid var(--border); border-radius: 8px; padding: .55rem .7rem; }
  .iv-stat span { display: block; font-size: .72rem; color: var(--text-muted); }
  .iv-stat b { font-size: 1.05rem; font-weight: 600; font-variant-numeric: tabular-nums; }
  .iv-status { font-size: .84rem; color: var(--text-muted); display: flex; align-items: center; gap: .5rem; }
  .iv-status:empty { display: none; }
  .iv-spin { width: 12px; height: 12px; border: 2px solid #ddd8d2; border-top-color: var(--text); border-radius: 50%; animation: iv-spin .8s linear infinite; }
  @keyframes iv-spin { to { transform: rotate(360deg); } }
  .iv-terms { display: flex; flex-wrap: wrap; gap: .35rem; margin-top: .45rem; }
  .iv-term { border-radius: 999px; padding: .18rem .6rem; font-size: .78rem; border: 1px solid var(--border); color: var(--text-muted); }
  .iv-term.hit { background: #eef6f0; border-color: #cfe5d6; color: #22663a; }
  .iv-tips { margin: .35rem 0 0; padding-left: 1.1rem; font-size: .88rem; line-height: 1.5; }
  .iv-results details { border: 1px solid var(--border); border-radius: 8px; padding: .55rem .75rem; }
  .iv-results summary { cursor: pointer; font-size: .88rem; font-weight: 500; }
  .iv-results textarea { width: 100%; min-height: 120px; margin-top: .55rem; border: 1px solid var(--border); border-radius: 6px; padding: .55rem; font: inherit; font-size: .88rem; line-height: 1.5; resize: vertical; box-sizing: border-box; }
  .iv-stat.sev0 { background: #eef6f0; border-color: #cfe5d6; }
  .iv-stat.sev1 { background: #fff8db; border-color: #efd98a; }
  .iv-stat.sev2 { background: #fff0e0; border-color: #f0bf88; }
  .iv-stat.sev3 { background: #fdeceb; border-color: #eeaaa6; }
  .iv-read { margin-top: .55rem; font-size: .95rem; line-height: 1.9; max-height: 220px; overflow: auto; padding: .15rem .1rem; }
  .iv-read span { border-radius: 4px; padding: .05rem .12rem; cursor: pointer; transition: background .12s; }
  .iv-read span:hover { background: #f1eee9; }
  .iv-read span.fill { color: #b42318; background: #fdeceb; font-weight: 600; }
  .iv-read span.weak { text-decoration: underline dotted #c98a00; text-underline-offset: 3px; }
  .iv-read span.cur { background: #1f1d1a; color: #fff; font-weight: 600; }
  .iv-read span.fill.cur { background: #b42318; color: #fff; }
  .iv-ref { margin-top: .55rem; font-size: .88rem; line-height: 1.55; white-space: pre-wrap; }
  .iv-foot { display: flex; gap: .6rem; justify-content: flex-end; flex-wrap: wrap; }
  @media (max-width: 560px) { .iv-in { padding: .9rem; } .iv-q { font-size: 1rem; } }
</style>`);

// ---------- Markup ----------
const CAM_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="6" width="13" height="12" rx="2"/><path d="M15.5 10.5 21 7v10l-5.5-3.5"/></svg>';
const dlg = document.createElement('dialog');
dlg.className = 'iv';
dlg.setAttribute('aria-labelledby', 'iv-q');
dlg.innerHTML = `<div class="iv-in">
  <div class="iv-head"><span class="iv-badge" id="iv-topic"></span><span class="iv-pill">Beta</span>
    <button type="button" class="iv-x" id="iv-close" aria-label="Close">×</button></div>
  <p class="iv-private" role="note"><b>Private:</b> this video is only visible to you. It isn't saved or uploaded anywhere — not on this device, not on our servers — and it's erased as soon as you close this window.</p>
  <p class="iv-q" id="iv-q"></p>
  <div class="iv-stage">
    <video id="iv-live" muted playsinline autoplay></video>
    <video id="iv-play" controls playsinline hidden></video>
    <div class="iv-audio" id="iv-audio" hidden>Camera off · audio only</div>
    <div class="iv-count" id="iv-count" hidden><div><b id="iv-count-n">30</b><span>Think about your answer</span></div></div>
    <div class="iv-rec" id="iv-rec" hidden><i></i>REC <span id="iv-rec-t">0:00</span></div>
  </div>
  <div class="iv-bar" id="iv-bar" hidden><i id="iv-bar-fill"></i></div>

  <div id="iv-setup" class="iv-in" style="padding:0">
    <div class="iv-ctrls">
      <span style="display:inline-flex;align-items:center;gap:.45rem">Mic <span class="iv-meter"><i id="iv-meter"></i></span></span>
      <label><input type="checkbox" id="iv-cam" checked> Camera</label>
      <label>Answer time <select id="iv-dur">${DURATIONS.map((d) => `<option value="${d}"${d === 120 ? ' selected' : ''}>${d < 60 ? d + ' sec' : mmss(d) + ' min'}</option>`).join('')}</select></label>
      <label><input type="checkbox" id="iv-prep" checked> ${PREP_SECONDS} sec to think first</label>
    </div>
    <div class="iv-row">
      <div class="iv-grow"><p class="iv-note">Your recording and transcript stay on this device. Nothing is uploaded or saved.</p>
        <p class="iv-note" id="iv-model"></p></div>
      <button type="button" class="iv-btn primary" id="iv-start" disabled>Start</button>
    </div>
    <p class="iv-err" id="iv-err" role="alert"></p>
  </div>

  <div class="iv-row" id="iv-live-ctrls" hidden>
    <span class="iv-time" id="iv-left"></span>
    <button type="button" class="iv-btn" id="iv-restart">Restart</button>
    <button type="button" class="iv-btn primary" id="iv-finish">Finish answer</button>
  </div>

  <div class="iv-results" id="iv-results" hidden>
    <h3>Delivery</h3>
    <div class="iv-stats" id="iv-stats"></div>
    <div class="iv-status" id="iv-status"></div>
    <section id="iv-content" hidden>
      <h3 id="iv-terms-h"></h3>
      <div class="iv-terms" id="iv-terms"></div>
      <p class="iv-note" id="iv-terms-note" style="margin-top:.45rem"></p>
    </section>
    <section id="iv-improve" hidden><h3>How to improve</h3><ul class="iv-tips" id="iv-tips"></ul></section>
    <details id="iv-tx-box"><summary>Your transcript</summary>
      <div class="iv-read" id="iv-read"></div>
      <textarea id="iv-tx" placeholder="Your words will appear here. You can also type or paste your answer." hidden></textarea>
      <div class="iv-row" style="margin-top:.45rem"><p class="iv-note iv-grow" id="iv-tx-note">Press play on your video: each word lights up as you say it, and filler words and “um”/“uh” sounds are in red, softeners (just, really, very) are underlined. Click a word to jump there.</p>
        <button type="button" class="iv-btn" id="iv-edit">Edit</button>
        <button type="button" class="iv-btn" id="iv-recheck" hidden>Re-check</button></div>
    </details>
    <details id="iv-ref-box"><summary>Model answer</summary><div class="iv-ref" id="iv-ref">Loading…</div></details>
    <div class="iv-foot">
      <button type="button" class="iv-btn" id="iv-back">Back to flashcards</button>
      <button type="button" class="iv-btn primary" id="iv-again">Try again</button>
    </div>
  </div>
</div>`;
document.body.appendChild(dlg);
const $ = (id) => dlg.querySelector('#' + id);
dlg.addEventListener('keydown', (e) => e.stopPropagation()); // keep the flashcard shortcuts (space, arrows) out of the way

// ---------- Speech model (shared worker, loaded only when practice opens) ----------
let worker = null, modelReady = false, jobId = 0;
const jobs = {};
function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./interview-worker.js?v=4', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    if (data.type === 'progress') {
      $('iv-model').textContent = 'Getting speech recognition ready (first time only): ' + Math.round(data.loaded / data.total * 100) + '%';
    } else if (data.type === 'ready') {
      modelReady = true;
      $('iv-model').textContent = 'Speech recognition ready. It runs on this device.';
    } else if (jobs[data.id]) {
      const job = jobs[data.id]; delete jobs[data.id];
      data.type === 'result' ? job.resolve(data) : job.reject(new Error(data.message));
    } else if (data.type === 'error' && !modelReady) {
      $('iv-model').textContent = 'Speech recognition couldn’t load. You can still record and type your answer.';
    }
  };
  worker.onerror = () => { $('iv-model').textContent = 'Speech recognition isn’t available in this browser. You can still record and type your answer.'; };
  worker.postMessage({ type: 'load' });
  return worker;
}
function transcribe(audio) {
  const id = ++jobId;
  return new Promise((resolve, reject) => {
    jobs[id] = { resolve, reject };
    getWorker().postMessage({ type: 'transcribe', id, audio }, [audio.buffer]);
  });
}
async function toSpeechSamples(blob) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctx({ sampleRate: 16000 });
  try {
    const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
    const a = decoded.getChannelData(0);
    if (decoded.numberOfChannels < 2) return new Float32Array(a);
    const b = decoded.getChannelData(1), mono = new Float32Array(a.length);
    for (let i = 0; i < a.length; i++) mono[i] = (a[i] + b[i]) / 2;
    return mono;
  } finally { ctx.close(); }
}

// ---------- Session state ----------
let card = null, stream = null, audioCtx = null, analyser = null, meterRaf = 0;
let recorders = [], chunks = { av: [], a: [] }, levels = [], tick = 0, prepTick = 0;
let startedAt = 0, duration = 120, recording = false, attempt = 0, playUrl = '';
let result = null; // { seconds, firstSpeech, lastSpeech, pauses, eye }
let timedWords = null, timedText = '', readRaf = 0, eyeSamples = [];

function stopStream() {
  cancelAnimationFrame(meterRaf);
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null;
  if (audioCtx) audioCtx.close().catch(() => {});
  audioCtx = null; analyser = null;
  $('iv-live').srcObject = null;
}
function clearTimers() { clearInterval(tick); clearInterval(prepTick); tick = prepTick = 0; }
function dropRecording() {
  recording = false;
  recorders.forEach((r) => { r.ondataavailable = null; r.onstop = null; if (r.state !== 'inactive') r.stop(); });
  recorders = []; chunks = { av: [], a: [] }; levels = [];
  if (playUrl) URL.revokeObjectURL(playUrl);
  playUrl = '';
  const play = $('iv-play'); play.pause(); play.removeAttribute('src'); play.load();
}
function cleanup() {
  attempt++; // any transcription still running is ignored
  clearTimers(); dropRecording(); stopStream();
  cancelAnimationFrame(readRaf);
  result = null; timedWords = null; timedText = ''; eyeSamples = [];
}

function level() {
  if (!analyser) return 0;
  const buf = new Float32Array(analyser.fftSize);
  analyser.getFloatTimeDomainData(buf);
  let sum = 0; for (const v of buf) sum += v * v;
  return Math.sqrt(sum / buf.length);
}

async function startPreview() {
  $('iv-err').textContent = '';
  $('iv-start').disabled = true;
  stopStream();
  const wantCam = $('iv-cam').checked;
  try {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw Object.assign(new Error(), { name: 'Unsupported' });
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
      video: wantCam ? { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' } : false
    });
  } catch (error) {
    const msg = {
      NotAllowedError: 'Camera or microphone access was blocked. Allow it in your browser’s address bar, then try again.',
      NotFoundError: wantCam ? 'No camera or microphone found. Try turning the camera off.' : 'No microphone found.',
      NotReadableError: 'Your camera or microphone is being used by another app.',
      Unsupported: 'This browser can’t record. Try the latest Chrome, Edge, Safari or Firefox.'
    }[error.name] || 'Couldn’t start your camera or microphone.';
    $('iv-err').textContent = msg;
    return;
  }
  if (!dlg.open) { stopStream(); return; }
  $('iv-live').hidden = !wantCam;
  $('iv-audio').hidden = wantCam;
  $('iv-live').srcObject = wantCam ? stream : null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  audioCtx = new Ctx();
  analyser = audioCtx.createAnalyser();
  analyser.fftSize = 1024;
  audioCtx.createMediaStreamSource(stream).connect(analyser);
  const meter = $('iv-meter');
  const loop = () => { meter.style.width = Math.min(100, level() * 600) + '%'; meterRaf = requestAnimationFrame(loop); };
  loop();
  $('iv-start').disabled = false;
}

function show(stage) {
  $('iv-setup').hidden = stage !== 'setup';
  $('iv-live-ctrls').hidden = !(stage === 'prep' || stage === 'rec');
  $('iv-bar').hidden = stage !== 'rec';
  $('iv-rec').hidden = stage !== 'rec';
  $('iv-count').hidden = stage !== 'prep';
  $('iv-results').hidden = stage !== 'done';
  $('iv-play').hidden = stage !== 'done';
  $('iv-restart').hidden = stage !== 'rec';
  $('iv-finish').textContent = stage === 'prep' ? 'Start now' : 'Finish answer';
  if (stage !== 'done') { $('iv-live').hidden = !$('iv-cam').checked; $('iv-audio').hidden = $('iv-cam').checked; }
  else { $('iv-live').hidden = true; $('iv-audio').hidden = true; }
}

function startPrep() {
  if (!$('iv-prep').checked) return startRecording();
  show('prep');
  let left = PREP_SECONDS;
  $('iv-count-n').textContent = left;
  $('iv-left').textContent = 'Recording starts automatically';
  prepTick = setInterval(() => {
    left -= 1;
    $('iv-count-n').textContent = left;
    if (left <= 0) startRecording();
  }, 1000);
}

function startRecording() {
  clearTimers(); dropRecording();
  if (!stream) return;
  duration = Number($('iv-dur').value) || 120;
  const hasVideo = stream.getVideoTracks().length > 0;
  const avType = hasVideo
    ? pick(['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4'])
    : pick(['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']);
  const aType = pick(['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']);
  try {
    // One recording to play back, and an audio-only copy for speech recognition.
    const av = new MediaRecorder(stream, avType ? { mimeType: avType } : undefined);
    const a = new MediaRecorder(new MediaStream(stream.getAudioTracks()), aType ? { mimeType: aType } : undefined);
    av.ondataavailable = (e) => e.data.size && chunks.av.push(e.data);
    a.ondataavailable = (e) => e.data.size && chunks.a.push(e.data);
    recorders = [av, a];
    av.start(1000); a.start(1000);
  } catch {
    $('iv-err').textContent = 'This browser couldn’t start recording.';
    show('setup');
    return;
  }
  recording = true;
  eyeSamples = [];
  startedAt = performance.now();
  show('rec');
  tick = setInterval(() => {
    const t = (performance.now() - startedAt) / 1000;
    levels.push(level());
    if (levels.length % 2 === 0) sampleEyes(t);
    $('iv-rec-t').textContent = mmss(t);
    $('iv-left').textContent = mmss(Math.max(0, duration - t)) + ' left';
    $('iv-bar-fill').style.width = Math.min(100, t / duration * 100) + '%';
    if (t >= duration) finish();
  }, 100);
}

function stopRecorder(r) {
  return new Promise((resolve) => {
    if (r.state === 'inactive') return resolve();
    r.onstop = resolve;
    r.stop();
  });
}

async function finish() {
  if (!recording) return;
  recording = false;
  clearTimers();
  const seconds = (performance.now() - startedAt) / 1000;
  const mine = ++attempt;
  const [av, a] = recorders;
  await Promise.all(recorders.map(stopRecorder));
  if (mine !== attempt) return;
  const avBlob = new Blob(chunks.av, { type: av.mimeType || 'video/webm' });
  const aBlob = new Blob(chunks.a, { type: a.mimeType || 'audio/webm' });
  recorders = []; chunks = { av: [], a: [] };
  stopStream(); // release the camera and microphone as soon as you're done

  playUrl = URL.createObjectURL(avBlob);
  const play = $('iv-play');
  play.src = playUrl;
  show('done');
  result = { seconds, ...speechTiming(levels), eye: eyeSummary(eyeSamples) };
  $('iv-tx').value = '';
  timedWords = null; timedText = '';
  showTranscriptEditor(false);
  $('iv-tx-box').open = false;
  $('iv-ref-box').open = false;
  renderFeedback();
  loadModelAnswer();

  if (result.firstSpeech == null) {
    setStatus('');
    showTranscriptEditor(true);
    $('iv-tx-box').open = true;
    return;
  }
  setStatus('Transcribing your answer…', true);
  try {
    const samples = await toSpeechSamples(aBlob);
    if (mine !== attempt) return;
    if (!modelReady) setStatus('Getting speech recognition ready, then transcribing…', true);
    const out = await transcribe(samples);
    if (mine !== attempt) return;
    timedWords = fixWords(out.words || []);
    timedText = timedWords.map((x) => x.w).join(' ');
    $('iv-tx').value = timedText || fixFinance(out.text || '').trim();
    $('iv-tx-box').open = true;
    setStatus('');
    renderFeedback();
  } catch {
    if (mine !== attempt) return;
    setStatus('Couldn’t transcribe this recording. Type or paste your answer below to check it.');
    showTranscriptEditor(true);
    $('iv-tx-box').open = true;
  }
}

// ---------- Read-along transcript ----------
function fillerFlags(tokens) {
  const flags = tokens.map(() => '');
  for (const h of findFillers(tokens)) for (let k = h.i; k <= h.j; k++) flags[k] = h.kind;
  return flags;
}
function renderReadAlong() {
  const box = $('iv-read');
  const text = $('iv-tx').value.trim();
  const timed = timedWords && text === timedText;
  const items = timed ? timedWords : text.split(/\s+/).filter(Boolean).map((w) => ({ w }));
  const flags = fillerFlags(items.map((x) => x.w));
  box.innerHTML = items.length
    ? items.map((x, i) => `<span data-i="${i}" class="${flags[i] === 'pause' || flags[i] === 'filler' ? 'fill' : flags[i] === 'weak' ? 'weak' : ''}">${esc(x.w)}</span>`).join(' ')
    : '<em style="color:var(--text-muted)">No words yet. Click Edit to type your answer.</em>';
  box.dataset.timed = timed ? '1' : '';
  $('iv-tx-note').textContent = timed
    ? 'Press play on your video: each word lights up as you say it, and filler words and “um”/“uh” sounds are in red, softeners (just, really, very) are underlined. Click a word to jump there.'
    : 'Filler words are in red, softeners are underlined. Click Edit to fix any misheard words, then Re-check.';
}
function showTranscriptEditor(on) {
  $('iv-tx').hidden = !on; $('iv-read').hidden = on;
  $('iv-recheck').hidden = !on; $('iv-edit').hidden = on;
  if (!on) renderReadAlong();
}
function followPlayback() {
  cancelAnimationFrame(readRaf);
  const play = $('iv-play'), box = $('iv-read');
  let last = -1;
  const step = () => {
    if (box.dataset.timed && timedWords) {
      const t = play.currentTime;
      let i = -1;
      for (let k = 0; k < timedWords.length; k++) { if (timedWords[k].s <= t + 0.05) i = k; else break; }
      if (i >= 0 && t > timedWords[i].e + 0.6) i = -1; // silence after a word: nothing lit
      if (i !== last) {
        box.querySelector('span.cur')?.classList.remove('cur');
        const el = i >= 0 ? box.querySelector('span[data-i="' + i + '"]') : null;
        if (el) { el.classList.add('cur'); const top = el.offsetTop - box.offsetTop; if (top < box.scrollTop || top > box.scrollTop + box.clientHeight - 30) box.scrollTop = top - 40; }
        last = i;
      }
    }
    if (!play.paused && !play.ended) readRaf = requestAnimationFrame(step);
  };
  step();
}

// ---------- Eye contact (camera only, runs on this device) ----------
// Google MediaPipe Face Landmarker (Apache-2.0). We only keep "looking at camera: yes/no" a few times a second;
// no pictures or face data are stored or sent anywhere.
const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';
let faceLoad = null, face = null;
function loadFace() {
  if (!faceLoad) faceLoad = (async () => {
    const vision = await import(MP + '/vision_bundle.mjs');
    const files = await vision.FilesetResolver.forVisionTasks(MP + '/wasm');
    const opts = (delegate) => ({ baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task', delegate }, runningMode: 'VIDEO', numFaces: 1 });
    try { face = await vision.FaceLandmarker.createFromOptions(files, opts('GPU')); }
    catch { face = await vision.FaceLandmarker.createFromOptions(files, opts('CPU')); }
    return face;
  })().catch(() => { faceLoad = null; return null; });
  return faceLoad;
}
function sampleEyes(t) {
  const video = $('iv-live');
  if (!face || !$('iv-cam').checked || video.readyState < 2) return;
  let res;
  try { res = face.detectForVideo(video, performance.now()); } catch { return; }
  const lm = res && res.faceLandmarks && res.faceLandmarks[0];
  if (!lm) { eyeSamples.push({ t, face: false, looking: false }); return; }
  const ratio = (p, a, b) => (p.x - a.x) / ((b.x - a.x) || 1e-6);
  const yaw = ratio(lm[1], lm[33], lm[263]);                               // nose between the outer eye corners
  const eyeY = (lm[33].y + lm[263].y) / 2;
  const pitch = (lm[1].y - eyeY) / ((lm[152].y - eyeY) || 1e-6);          // nose between eye line and chin
  const irisL = ratio(lm[468], lm[33], lm[133]), irisR = ratio(lm[473], lm[362], lm[263]);
  const iris = (irisL + irisR) / 2;
  const looking = yaw > 0.36 && yaw < 0.64 && pitch > 0.2 && pitch < 0.62 && iris > 0.36 && iris < 0.64;
  eyeSamples.push({ t, face: true, looking });
}
function eyeSummary(samples) {
  if (!samples.length) return null;
  const faced = samples.filter((x) => x.face);
  return {
    looking: Math.round(samples.filter((x) => x.looking).length / samples.length * 100),
    offFrame: Math.round((samples.length - faced.length) / samples.length * 100),
  };
}

// Silence vs. talking from the mic level sampled every 0.1 s.
function speechTiming(lv) {
  if (!lv.length) return { firstSpeech: null, lastSpeech: null, pauses: 0 };
  const sorted = [...lv].sort((x, y) => x - y);
  const floor = sorted[Math.floor(sorted.length * 0.1)] || 0;
  const thr = Math.max(0.012, floor * 3);
  const on = lv.map((v) => v > thr);
  let first = null, last = null;
  for (let i = 0; i + 2 < on.length; i++) if (on[i] && on[i + 1] && on[i + 2]) { first = i; break; }
  for (let i = on.length - 1; i >= 0; i--) if (on[i]) { last = i; break; }
  if (first == null) return { firstSpeech: null, lastSpeech: null, pauses: 0 };
  let pauses = 0, run = 0;
  for (let i = first; i <= last; i++) {
    if (!on[i]) run++;
    else { if (run >= LONG_PAUSE_S * 10) pauses++; run = 0; }
  }
  return { firstSpeech: first / 10, lastSpeech: (last + 1) / 10, pauses };
}

function setStatus(text, busy) {
  $('iv-status').innerHTML = text ? (busy ? '<span class="iv-spin"></span>' : '') + esc(text) : '';
}

function loadModelAnswer() {
  const ref = $('iv-ref');
  ref.textContent = 'Loading…';
  const mine = attempt;
  qb.loadAnswer(card).then((c) => {
    if (mine !== attempt) return;
    ref.textContent = c.answer || 'No model answer for this question yet.';
    renderFeedback();
  }, (error) => {
    if (mine !== attempt) return;
    const text = (error && error.message) || '';
    ref.textContent = text.includes('DAILY_LIMIT') ? text.replace(/^.*DAILY_LIMIT:\s*/, '') : 'Couldn’t load the model answer.';
  });
}

// ---------- Behavioral answers: story structure (STAR) and common mistakes ----------
// Rules only (no AI): they check the shape of the story, not how impressive it is.
const STAR = [
  ['Situation', /\b(?:when i was|while i was|at my (?:internship|job|school|club|high school|university|college|company|firm)|last (?:summer|year|semester|fall|spring|winter)|during (?:my|our|the)|in my (?:freshman|sophomore|junior|senior|first|second|third) year|back in|there was a time|one time|at the time|i was (?:working|interning|leading|serving|studying)|i was (?:an?|the) [a-z]+ (?:at|for|in|on)|in (?:my|a|our) (?:club|class|team|group|project|organization|fraternity|sorority|job|role))/],
  ['Task', /\b(?:my (?:role|job|task|responsibility|goal|assignment) was|i was (?:responsible|in charge|tasked|asked|assigned|charged)|i (?:needed|had) to|we (?:needed|had) to|the (?:goal|challenge|problem|issue|task|deadline) was|it was (?:my|up to me)|i wanted to)\b/],
  ['Action', /\bi (?:then |also |first |immediately |quickly |personally )?(?:decided to |started (?:to )?|began (?:to )?|chose to |offered to )?(?:built|created|led|organized|reached out|talked|spoke|met|set up|scheduled|proposed|analy[sz]ed|researched|developed|designed|wrote|called|emailed|asked|took|made|implemented|launched|delegated|coordinated|presented|negotiated|focused|split|divided|reorgani[sz]ed|stepped|volunteered|taught|trained|managed|ran|tracked|prioriti[sz]ed|decided|suggested|convinced|pitched|reworked|rebuilt|fixed|stayed|worked|sat down|brought|pushed|recruited|mentored|followed up)\b/g],
  ['Result', /\b(?:as a result|in the end|ultimately|eventually|by the end|the (?:result|outcome) was|which (?:led|resulted|meant)|it (?:worked|paid off)|we (?:ended up|finished|won|raised|grew|increased|reduced|cut|saved|hit|beat|exceeded|delivered|placed|got)|i (?:ended up|was able to|got|earned|received)|we were able to)\b|\d+ ?(?:%|percent)|\$ ?\d/],
];
const STORY_Q = /tell me about a time|describe a (?:time|situation)|give (?:me )?an example|walk me through a (?:time|situation)|have you ever|a time (?:when|you)|share an experience|an example of/i;

function behavioralCheck(question, tx, seconds) {
  const t = norm(tx);
  const words = t.trim().split(/\s+/).length;
  const story = STORY_Q.test(question || '');
  const found = STAR.map(([label, re]) => {
    const all = t.match(new RegExp(re.source, 'g')) || [];
    const need = label === 'Action' ? 2 : 1;
    return { label, ok: all.length >= need, example: all[0] ? all[0].trim() : '' };
  });
  const tips = [];
  const count = (re) => (t.match(re) || []).length;
  const iCount = count(/\b(?:i|i'm|i've|i'd|me|my|myself)\b/g);
  const weCount = count(/\b(?:we|we're|we've|our|us)\b/g);
  const hasNumber = /\d|\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|dozen|percent|hundred|thousand|million|twice|double|doubled|tripled|half)\b/.test(t);
  const reflect = /\b(?:i learned|taught me|takeaway|looking back|in hindsight|next time|i (?:would|'d) (?:do|have)|i realized|going forward|since then|now i)\b/.test(t);

  if (story) {
    const missing = found.filter((x) => !x.ok).map((x) => x.label);
    if (missing.includes('Result')) tips.push('Finish with the result: what happened because of what you did? A number helps (“we raised $4,000”, “cut the time in half”).');
    else if (missing.includes('Action')) tips.push('Spend more time on what you did. Walk through two or three specific actions, starting with “I”.');
    else if (missing.includes('Situation')) tips.push('Open with one or two sentences of context: where you were, when, and what was going on.');
    else if (missing.includes('Task')) tips.push('Say what your job was in that moment (“my role was…”, “I needed to…”) so the interviewer knows what you owned.');
    const firstAction = t.search(STAR[2][1]);
    if (firstAction > 0 && firstAction / t.length > 0.5) tips.push('More than half your answer was setup. Cut the background to two sentences and get to what you did sooner.');
    if (found[3].ok && !hasNumber) tips.push('Add a concrete number to the result (people, dollars, percent, time saved). It makes the outcome believable.');
  }
  if (weCount >= 5 && weCount > iCount * 1.2) tips.push('You said “we” ' + weCount + ' times and “I” ' + (iCount === 1 ? 'once' : iCount + ' times') + '. Interviewers want your part, so say what you did.');
  if (story && !reflect) tips.push('Close with a line on what you learned or would do differently. It shows self-awareness.');
  if (seconds > 150) tips.push('That ran ' + mmss(seconds) + '. Aim for about 1½–2 minutes for a behavioral answer.');
  else if (words < 80) tips.push('That was short (' + words + ' words). Add a specific example so the answer feels real.');
  if (!story && !/\b(?:for example|for instance|one time|when i|at my|last (?:summer|year)|in my)\b/.test(t)) tips.push('Back up your answer with one specific example from your own experience.');
  return { story, found, tips };
}

function countFillers(text) {
  const st = fillerStats(text);
  return st.pauses + st.fillers;
}

function renderFeedback() {
  if (!result) return;
  const tx = $('iv-tx').value.trim();
  const words = tx ? tx.split(/\s+/).filter((w) => /[a-z0-9]/i.test(w)).length : 0;
  const talk = result.firstSpeech != null ? Math.max(1, result.lastSpeech - result.firstSpeech) : result.seconds;
  const wpm = words ? Math.round(words / (talk / 60)) : null;
  const fillers = tx ? countFillers(tx) : null;
  const stats = [
    ['Answer length', mmss(result.seconds)],
    ['Time before you started', result.firstSpeech == null ? '—' : result.firstSpeech.toFixed(1) + ' s'],
    ['Pauses over ' + LONG_PAUSE_S + ' s', result.firstSpeech == null ? '—' : String(result.pauses)],
    ['Speaking speed', wpm ? wpm + ' wpm' : '—'],
    ['Filler words (est.)', fillers == null ? '—' : String(fillers)],
    ['Words', words ? String(words) : '—'],
  ];
  // Colour: green = good, yellow / orange / red = mild / clear / big issue.
  // Rate per minute, treating very short answers as 30 s so one “uh” in 10 seconds isn't called “lots”.
  const perMin = fillers != null && words ? fillers / (Math.max(talk, 30) / 60) : null;
  const sev = {
    'Filler words (est.)': perMin == null ? null : perMin < 2 ? 0 : perMin < 4 ? 1 : perMin < 7 ? 2 : 3,
    'Speaking speed': !wpm ? null : (wpm >= 120 && wpm <= 170) ? 0 : (wpm >= 105 && wpm <= 190) ? 1 : (wpm >= 90 && wpm <= 210) ? 2 : 3,
  };
  const eye = result.eye;
  if (eye) {
    const away = eye.offFrame > 50;
    stats.push(['Eye contact (est.)', away ? 'Face not in view' : eye.looking + '% of the time']);
    sev['Eye contact (est.)'] = away ? 3 : eye.looking >= 70 ? 0 : eye.looking >= 50 ? 1 : eye.looking >= 30 ? 2 : 3;
  }
  $('iv-stats').innerHTML = stats.map(([k, v]) => `<div class="iv-stat${sev[k] != null ? ' sev' + sev[k] : ''}"${k === 'Filler words (est.)' && perMin != null ? ' title="' + perMin.toFixed(1) + ' per minute"' : ''}><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('');
  if ($('iv-tx').hidden) renderReadAlong(); // keep the read-along in step with the text

  // Key terms: which finance terms from the model answer you also used.
  const tips = [];
  const ref = card && card.answerLoaded ? card.answer || '' : '';
  const behavioral = /behav/i.test((card && card.type) || '') ||
    /fit|career vision|conflict|strengths|team & leadership|work ethic/i.test((card && card.topic) || '');
  const content = $('iv-content');
  if (ref && tx && !behavioral) {
    const r = norm(ref), t = norm(tx);
    const terms = TERMS.filter(([, re]) => re.test(r));
    if (terms.length) {
      const hit = terms.filter(([, re]) => re.test(t));
      const missed = terms.filter((x) => !hit.includes(x));
      $('iv-terms-h').textContent = 'Key terms from the model answer: ' + hit.length + ' of ' + terms.length + ' mentioned';
      $('iv-terms').innerHTML = terms.map(([label, re]) => `<span class="iv-term${re.test(t) ? ' hit' : ''}">${re.test(t) ? '✓ ' : '○ '}${esc(label)}</span>`).join('');
      $('iv-terms-note').textContent = 'This checks which terms you used, not whether your explanation is right. Compare with the model answer below.';
      content.hidden = false;
      if (missed.length) tips.push('The model answer also covers ' + missed.slice(0, 3).map(([l]) => l).join(', ') + '. Try working ' + (missed.length > 1 ? 'them' : 'it') + ' in.');
    } else content.hidden = true;
  } else if (tx && behavioral) {
    const check = behavioralCheck(card.question, tx, result.seconds);
    if (check.story) {
      const n = check.found.filter((x) => x.ok).length;
      $('iv-terms-h').textContent = 'Story structure (STAR): ' + n + ' of 4 parts found';
      $('iv-terms').innerHTML = check.found.map((x) => `<span class="iv-term${x.ok ? ' hit' : ''}"${x.example ? ' title="Heard: “' + esc(x.example) + '”"' : ''}>${x.ok ? '✓ ' : '○ '}${esc(x.label)}</span>`).join('');
      $('iv-terms-note').textContent = 'Situation, Task, Action, Result. This checks the shape of your story, not how strong it is. Your story will differ from the model answer, and that’s fine.';
    } else {
      $('iv-terms-h').textContent = 'Answer check';
      $('iv-terms').innerHTML = '';
      $('iv-terms-note').textContent = 'For questions like this, a strong answer is personal, specific, and about 1–2 minutes. Compare your points with the model answer below.';
    }
    content.hidden = false;
    tips.push(...check.tips);
  } else content.hidden = true;

  // Delivery coaching: pace and filler words always get a line once we have a transcript.
  const delivery = [];
  if (wpm) {
    if (wpm > 190) delivery.push('You’re going too fast (' + wpm + ' words per minute). Slow down noticeably, aim for about 140–160, and pause after each key number.');
    else if (wpm > 170) delivery.push('You’re going a little too fast (' + wpm + ' words per minute). Ease off slightly, especially when walking through numbers.');
    else if (wpm < 100) delivery.push('You’re going too slow (' + wpm + ' words per minute). Pick up the pace to around 130–150 so the answer keeps momentum.');
    else if (wpm < 120) delivery.push('You’re going a little too slow (' + wpm + ' words per minute). Speed up slightly, to around 130–150.');
    else delivery.push('Good pace: ' + wpm + ' words per minute is in the comfortable 120–170 range.');
  }
  if (fillers != null && words) {
    const perMin = fillers / (Math.max(talk, 30) / 60);
    if (perMin > 6) delivery.push('Lots of filler words (about ' + fillers + '). Replace “um”, “like” and “you know” with a short silent pause; it sounds more confident.');
    else if (perMin > 3) delivery.push('A few filler words (about ' + fillers + '). Try pausing silently instead of saying “um” or “like”.');
    else delivery.push('Very few filler words. Nice and clean.');
    const st = fillerStats($('iv-tx').value);
    if (st.top.length && fillers >= 3) delivery.push('Your most-used: ' + st.top.map(([k, n]) => '“' + k + '” ×' + n).join(', ') + '.');
    if (st.weak / (Math.max(talk, 30) / 60) > 4) delivery.push('You leaned on softeners like “just”, “really” and “very” (' + st.weak + ' times). Cutting them makes your points sound more certain.');
  }
  if (result.pauses >= 3) tips.push(result.pauses + ' pauses longer than ' + LONG_PAUSE_S + ' seconds. Outline your answer in your head first (for example, three steps) so you know what comes next.');
  if (result.firstSpeech != null && result.firstSpeech > 5) tips.push('You took ' + result.firstSpeech.toFixed(0) + ' seconds to start. In a live interview, open with a one-line summary while you collect your thoughts.');
  if (result.firstSpeech == null) tips.push('We didn’t hear any speech. Check that the right microphone is selected, or type your answer in the transcript box.');
  if (eye) {
    if (eye.offFrame > 25) delivery.push('Your face was out of frame about ' + eye.offFrame + '% of the time. Sit centred with your head and shoulders in view.');
    else if (eye.looking < 50) delivery.push('You looked at the camera about ' + eye.looking + '% of the time. Look at the lens, not your own face on screen. A sticky note next to the camera helps.');
    else if (eye.looking < 70) delivery.push('Decent eye contact (' + eye.looking + '%). Try to hold your gaze on the camera when you make your main point.');
    else delivery.push('Strong eye contact: you looked at the camera about ' + eye.looking + '% of the time.');
  }
  const all = tips.slice(0, 3).concat(delivery);
  if (result.firstSpeech != null) all.push('Go back and rewatch your video above. Check your facial expression, eye contact with the camera, and posture. Do you look calm and engaged?');
  $('iv-improve').hidden = !all.length;
  $('iv-tips').innerHTML = all.map((t) => '<li>' + esc(t) + '</li>').join('');
}

// ---------- Open / close ----------
function open() {
  card = qb.current();
  if (!card) return;
  cleanup();
  $('iv-q').textContent = card.question || '';
  $('iv-topic').textContent = qb.topicLabel() || 'Question';
  $('iv-model').textContent = modelReady ? 'Speech recognition ready. It runs on this device.' : 'Getting speech recognition ready…';
  show('setup');
  dlg.showModal();
  getWorker();
  loadFace();
  startPreview();
}

$('iv-close').addEventListener('click', () => dlg.close());
$('iv-back').addEventListener('click', () => dlg.close());
dlg.addEventListener('close', cleanup);
dlg.addEventListener('click', (e) => { if (e.target === dlg && !recording) dlg.close(); });
$('iv-cam').addEventListener('change', startPreview);
$('iv-start').addEventListener('click', startPrep);
$('iv-finish').addEventListener('click', () => (recording ? finish() : startRecording()));
$('iv-restart').addEventListener('click', startRecording);
$('iv-recheck').addEventListener('click', () => { renderFeedback(); if ($('iv-tx').value.trim()) showTranscriptEditor(false); });
$('iv-edit').addEventListener('click', () => { showTranscriptEditor(true); $('iv-tx').focus(); });
$('iv-read').addEventListener('click', (e) => {
  const el = e.target.closest('span[data-i]');
  if (!el || !timedWords || !$('iv-read').dataset.timed) return;
  const play = $('iv-play');
  play.currentTime = Math.max(0, timedWords[Number(el.dataset.i)].s - 0.15);
  play.play().catch(() => {});
});
$('iv-play').addEventListener('play', followPlayback);
$('iv-play').addEventListener('seeked', followPlayback);
// Recorded WebM files often report an unknown length, which breaks jumping around; this makes the browser measure it once.
$('iv-play').addEventListener('loadedmetadata', function fixLength() {
  const v = $('iv-play');
  if (v.duration !== Infinity) return;
  v.currentTime = 1e7;
  v.addEventListener('timeupdate', function back() { v.removeEventListener('timeupdate', back); v.currentTime = 0; });
});
$('iv-again').addEventListener('click', () => { cleanup(); show('setup'); startPreview(); });
window.addEventListener('pagehide', cleanup);

// ---------- Button next to "Show Answer" ----------
function addButton() {
  const actions = document.querySelector('#flashcard .card-actions, .card-actions');
  if (!actions || actions.querySelector('.iv-open')) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'iv-open';
  btn.innerHTML = CAM_ICON + 'Practice Video Interview <span class="iv-pill">Beta</span>';
  btn.addEventListener('click', open);
  const after = document.getElementById('hide-answer-btn') || document.getElementById('show-answer-btn');
  after ? after.after(btn) : actions.appendChild(btn);
}
// app.js may still be setting up the flashcards; add the button as soon as they exist.
(function waitForCards(tries = 0) {
  if (window.avineQB && document.querySelector('.card-actions')) addButton();
  else if (tries < 100) setTimeout(() => waitForCards(tries + 1), 100);
})();
