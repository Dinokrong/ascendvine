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
const FILLERS = [
  [/\b(?:um+|uh+|erm*|ah+|hmm+|mm+)\b/g, 1],
  [/\byou know\b/g, 1],
  [/\b(?:kind|sort) of\b(?! (?:a|an|the|thing|business|company)\b)/g, 1],
  [/\bbasically\b/g, 1],
  [/\bactually\b/g, 1],
  [/(?:^|[,.] )like,/g, 1], // only "like," used as a pause, not "companies like Apple"
  [/, like\b(?! a| an| the| how| what| when| this| that)/g, 1],
];

const norm = (s) => ' ' + String(s || '').toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, ' ') + ' ';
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
      <textarea id="iv-tx" placeholder="Your words will appear here. You can also type or paste your answer."></textarea>
      <div class="iv-row" style="margin-top:.45rem"><p class="iv-note iv-grow">Fix any misheard words, then re-check. Filler words are often left out by the transcriber, so that count is an estimate.</p>
        <button type="button" class="iv-btn" id="iv-recheck">Re-check</button></div>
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
  worker = new Worker(new URL('./interview-worker.js?v=1', import.meta.url), { type: 'module' });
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
let result = null; // { seconds, firstSpeech, lastSpeech, pauses }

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
  result = null;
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
  startedAt = performance.now();
  show('rec');
  tick = setInterval(() => {
    const t = (performance.now() - startedAt) / 1000;
    levels.push(level());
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
  result = { seconds, ...speechTiming(levels) };
  $('iv-tx').value = '';
  $('iv-tx-box').open = false;
  $('iv-ref-box').open = false;
  renderFeedback();
  loadModelAnswer();

  if (result.firstSpeech == null) {
    setStatus('');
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
    $('iv-tx').value = (out.text || '').trim();
    $('iv-tx-box').open = true;
    setStatus('');
    renderFeedback();
  } catch {
    if (mine !== attempt) return;
    setStatus('Couldn’t transcribe this recording. Type or paste your answer below to check it.');
    $('iv-tx-box').open = true;
  }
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

function countFillers(text) {
  const t = ' ' + String(text || '').toLowerCase() + ' ';
  return FILLERS.reduce((n, [re]) => n + (t.match(re) || []).length, 0);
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
  $('iv-stats').innerHTML = stats.map(([k, v]) => `<div class="iv-stat"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('');

  // Key terms: which finance terms from the model answer you also used.
  const tips = [];
  const ref = card && card.answerLoaded ? card.answer || '' : '';
  const behavioral = /behav|fit/i.test((card && (card.type || card.topic)) || '');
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
  } else if (ref && tx && behavioral) {
    $('iv-terms-h').textContent = 'Structure check';
    $('iv-terms').innerHTML = '';
    $('iv-terms-note').textContent = 'For fit questions your story will differ from the model answer, and that’s fine. Check that you covered the Situation, your Task, the Actions you took, and the Result.';
    content.hidden = false;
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
    const perMin = talk > 0 ? fillers / (talk / 60) : 0;
    if (perMin > 6) delivery.push('Lots of filler words (about ' + fillers + '). Replace “um”, “like” and “you know” with a short silent pause; it sounds more confident.');
    else if (perMin > 3) delivery.push('A few filler words (about ' + fillers + '). Try pausing silently instead of saying “um” or “like”.');
    else delivery.push('Very few filler words. Nice and clean.');
  }
  if (result.pauses >= 3) tips.push(result.pauses + ' pauses longer than ' + LONG_PAUSE_S + ' seconds. Outline your answer in your head first (for example, three steps) so you know what comes next.');
  if (result.firstSpeech != null && result.firstSpeech > 5) tips.push('You took ' + result.firstSpeech.toFixed(0) + ' seconds to start. In a live interview, open with a one-line summary while you collect your thoughts.');
  if (result.firstSpeech == null) tips.push('We didn’t hear any speech. Check that the right microphone is selected, or type your answer in the transcript box.');
  const all = delivery.concat(tips.slice(0, 2));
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
$('iv-recheck').addEventListener('click', renderFeedback);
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
