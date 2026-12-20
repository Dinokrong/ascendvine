// AIG Past Work: a bookshelf of folders built from the club's Drive.
// Members (analysts and up, alumni) can open files. Everyone else, signed in or not, gets a preview:
// the same shelves, names and stock P&L, but from past_work_public(), which has no Drive IDs,
// so files can't be opened; clicking one asks them to sign in.
import { supabase, getVerifiedUser } from './auth-client.js';
import { SUPABASE_URL } from './supabase-config.js';

const root = document.getElementById('rl-root');
const viewer = document.getElementById('rl-viewer');
const vframe = document.getElementById('rl-vframe');

// Folder colors and names, in shelf order.
const SHELVES = {
  pitches:   { name: 'End of Semester Pitches', desc: 'Semesters of teams exploring different investment ideas, taking each one from first research to a full valuation and a final call.' },
  midterms:  { name: 'Midterm Presentations', desc: 'Semesters of building industry primers, each one a team\'s deep dive into how a market works and what drives it.' },
  weekly:    { name: 'Weekly Market Updates', desc: 'Short weekly recaps of the markets and the news that moved them, prepared by members each week.' },
  templates: { name: 'Templates & Guides',    desc: 'Resume and cover letter templates, presentation guides, and sample decks to start from.' },
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const enc = encodeURIComponent;
// Members load covers from Drive; the preview loads them through our server by stand-in key (no Drive IDs).
// Saved covers load straight from storage; if one isn't saved yet, the function makes it (data-retry).
const savedCover = (id) => SUPABASE_URL + '/storage/v1/object/public/past-work-covers/' + enc(id) + '.jpg';
const coverMaker = (id) => SUPABASE_URL + '/functions/v1/past-work-cover?k=' + enc(id);
const thumb = (id) => guest ? savedCover(id) : 'https://drive.google.com/thumbnail?id=' + enc(id) + '&sz=w480';
const preview = (id) => 'https://drive.google.com/file/d/' + enc(id) + '/preview';
const download = (id) => 'https://drive.google.com/uc?export=download&id=' + enc(id);

let rows = [];
let guest = false;     // preview mode: no Drive IDs, files locked
let openShelf = null;
let semFilter = '';

function img(id, ext) {
  // Drive's thumbnail; if it can't load, show a colored tile with the file type instead.
  // Once loaded, the holder takes the file's real shape (wide slides stay wide, tall pages stay tall).
  return '<img src="' + thumb(id) + '" alt="" loading="lazy" referrerpolicy="no-referrer" ' +
    (guest ? 'data-retry="' + esc(coverMaker(id)) + '" ' : '') +
    'onload="this.parentNode.style.aspectRatio=this.naturalWidth+\'/\'+this.naturalHeight" onerror="if(this.dataset.retry){this.src=this.dataset.retry;this.removeAttribute(\'data-retry\');return;}this.replaceWith(Object.assign(document.createElement(\'div\'),{className:\'rl-fallback ext-' +
    esc(ext) + '\',textContent:\'' + esc(ext) + '\'}))">';
}

function styleVars(key) {
  const s = SHELVES[key];
  return '--fc:#8f8a84';
}

function newest(list) {
  return [...list].sort((a, b) => (b.semester_order - a.semester_order) || String(b.file_date).localeCompare(String(a.file_date)));
}

const pageIntro = document.querySelector('.vl-sub');

function renderShelf() {
  tracker = null;
  openShelf = null;
  history.replaceState(null, '', location.pathname);
  const keys = Object.keys(SHELVES).filter((k) => rows.some((r) => r.shelf === k));
  root.innerHTML = '<div class="rl-stage"><div class="rl-shelf">' + keys.map((k) => {
    const items = rows.filter((r) => r.shelf === k);
    const peek = newest(items.filter((r) => r.ext === 'pdf' || r.ext === 'pptx')).slice(0, 3);
    const sems = new Set(items.map((r) => r.semester)).size;
    return '<button type="button" class="rl-folder" data-shelf="' + k + '" style="' + styleVars(k) + '" aria-label="Open ' + esc(SHELVES[k].name) + '">' +
      '<span class="rl-back"></span>' +
      peek.map((p, i) => '<span class="rl-paper p' + (i + 1) + '">' + img(p.drive_id, p.ext) + '</span>').join('') +
      '<span class="rl-front"><strong>' + esc(SHELVES[k].name) + '</strong><span>' + items.length + ' files · ' + sems + (sems === 1 ? ' group' : ' semesters') + '</span></span>' +
    '</button>';
  }).join('') + '</div></div>';
}

// Leaving a folder plays the opening in reverse: the files shrink away, the folder zooms back
// in from the middle with its front open, closes, and glides back to its spot as the others fade in.
function closeFolder() {
  const key = openShelf;
  const inside = root.querySelector('.rl-inside');
  if (!inside || matchMedia('(prefers-reduced-motion: reduce)').matches) { renderShelf(); return; }
  inside.classList.add('leaving');
  setTimeout(() => {
    renderShelf();
    window.scrollTo({ top: 0 });
    const shelf = root.querySelector('.rl-shelf');
    const f = shelf && shelf.querySelector('[data-shelf="' + key + '"]');
    if (!f) return;
    const r = f.getBoundingClientRect(), box = shelf.getBoundingClientRect();
    const midY = Math.min(innerHeight, box.bottom) / 2 + Math.max(0, box.top) / 2;
    f.style.setProperty('--tx', Math.round(box.left + box.width / 2 - (r.left + r.width / 2)) + 'px');
    f.style.setProperty('--ty', Math.round(midY - (r.top + r.height / 2)) + 'px');
    shelf.classList.add('rl-still', 'focusing');
    f.classList.add('opening', 'opened');
    void shelf.offsetWidth;                 // apply the "fully opened" look instantly
    shelf.classList.remove('rl-still');
    requestAnimationFrame(() => requestAnimationFrame(() => {
      f.classList.add('landing'); f.classList.remove('opened');                                  // 1. zooms down into view
      // Every step overlaps the one before it, like stacked keyframes, so it's one continuous move.
      setTimeout(() => { f.classList.add('closing'); f.classList.remove('landing', 'opening'); }, 120); // front closes + glides home
      setTimeout(() => shelf.classList.remove('focusing'), 200);                                 // other folders return
      setTimeout(() => f.classList.remove('closing'), 800);
    }));
  }, 150);
}

function card(r) {
  return '<button type="button" class="rl-card" data-id="' + esc(r.drive_id) + '" title="' + esc(r.title) + '" aria-label="' + esc(r.title) + '">' +
    '<span class="rl-thumb">' + img(r.drive_id, r.ext) + '</span>' +
    '<span class="rl-name">' + esc(r.title) + '</span></button>';
}

function renderInside(term = '') {
  const t = term.trim().toLowerCase();
  const items = rows.filter((r) => r.shelf === openShelf);
  const sems = [...new Map(newest(items).map((r) => [r.semester, r.semester_order])).keys()];
  const shown = items.filter((r) => (!semFilter || r.semester === semFilter) && (!t || r.title.toLowerCase().includes(t) || r.semester.toLowerCase().includes(t)));
  document.getElementById('rl-chips').innerHTML =
    '<button type="button" class="rl-chip' + (semFilter ? '' : ' on') + '" data-sem="">All</button>' +
    sems.map((s) => '<button type="button" class="rl-chip' + (s === semFilter ? ' on' : '') + '" data-sem="' + esc(s) + '">' + esc(s) + '</button>').join('');
  const body = sems.filter((s) => shown.some((r) => r.semester === s)).map((s) => {
    const inSem = shown.filter((r) => r.semester === s);
    const groups = [...new Set(inSem.map((r) => r.grp || ''))].sort().reverse();
    return '<h3 class="rl-sem">' + esc(s) + ' · ' + inSem.length + '</h3>' + groups.map((g) => {
      const list = inSem.filter((r) => (r.grp || '') === g).sort((a, b) => a.title.localeCompare(b.title));
      return (g ? '<p class="rl-grp">' + esc(g) + '</p>' : '') + '<div class="rl-grid">' + list.map(card).join('') + '</div>';
    }).join('');
  }).join('');
  document.getElementById('rl-files').innerHTML = body || '<p class="vl-message">Nothing matches.</p>';
  if (tracker) { tracker.decorate(document.getElementById('rl-files')); tracker.setScope(semFilter, semFilter ? items.filter((r) => r.semester === semFilter).map((r) => r.drive_id) : null); }
}

// Stock Pitches get a P&L panel on the right (loaded only for that folder).
let tracker = null;

function openFolder(key, fromEl) {
  const go = () => {
    openShelf = key; semFilter = '';
    history.replaceState(null, '', '?folder=' + key);
    root.innerHTML = '<div class="rl-inside rl-in-' + key + '" style="' + styleVars(key) + '">' +
      '<div class="rl-bar"><button type="button" class="rl-backbtn" id="rl-back">← Shelf</button>' +
      '<div class="rl-titles"><h2>' + esc(SHELVES[key].name) + '</h2><p class="rl-desc">' + esc(SHELVES[key].desc) + '</p></div>' +
      '<input type="search" class="rl-search" id="rl-search" placeholder="Search this folder…" aria-label="Search this folder"></div>' +
      '<div class="rl-chips" id="rl-chips"></div>' +
      (key === 'pitches' ? '<div class="pt-layout"><div id="rl-files"></div><aside class="pt-panel" id="pt-panel" aria-live="polite"></aside></div>' : '<div id="rl-files"></div>') + '</div>';
    tracker = null;
    renderInside();
    warmUp();
    if (key === 'pitches') {
      import('./pitch-tracker.js?v=6').then((m) => {
        if (openShelf !== 'pitches' || !document.getElementById('pt-panel')) return;
        tracker = m; if (guest) m.usePublic(); m.setSemesters(new Map(rows.filter((r) => r.shelf === 'pitches').map((r) => [r.drive_id, { name: r.semester, order: r.semester_order }])), (s) => { semFilter = s; renderInside(document.getElementById('rl-search')?.value || ''); window.scrollTo({ top: 0, behavior: 'smooth' }); }); m.setScope(semFilter, semFilter ? rows.filter((r) => r.shelf === 'pitches' && r.semester === semFilter).map((r) => r.drive_id) : null); m.mountTracker(document.getElementById('pt-panel'), document.getElementById('rl-files'));
      }).catch(() => { const p = document.getElementById('pt-panel'); if (p) p.innerHTML = '<p class="pt-empty">Could not load the P&amp;L tracker.</p>'; });
    }
    window.scrollTo({ top: 0 });
    document.getElementById('rl-back').addEventListener('click', closeFolder);
    document.getElementById('rl-search').addEventListener('input', (e) => renderInside(e.target.value));
    document.getElementById('rl-chips').addEventListener('click', (e) => {
      const b = e.target.closest('[data-sem]');
      if (b) { semFilter = b.dataset.sem; renderInside(document.getElementById('rl-search').value); }
    });
  };
  const shelf = fromEl && fromEl.closest('.rl-shelf');
  if (shelf && !shelf.classList.contains('focusing') && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    // Glide the folder to the middle of what's on screen, zoom in, open it, then show its files.
    const r = fromEl.getBoundingClientRect();
    const box = shelf.getBoundingClientRect();
    const midY = Math.min(innerHeight, box.bottom) / 2 + Math.max(0, box.top) / 2;
    fromEl.style.setProperty('--tx', Math.round(box.left + box.width / 2 - (r.left + r.width / 2)) + 'px');
    fromEl.style.setProperty('--ty', Math.round(midY - (r.top + r.height / 2)) + 'px');
    shelf.classList.add('focusing');
    fromEl.classList.add('opening');
    setTimeout(() => fromEl.classList.add('opened'), 1000);
    setTimeout(go, 1240);
  } else go();
}

// ---------- Two-page view for PDFs ----------
// The PDF comes through our admin-only pass-through (Supabase function "resource-file"; nothing is stored)
// and is drawn in the browser with Mozilla's PDF.js (Apache-2.0), two pages side by side like an open book.
// The 'legacy' build adds what Safari and older browsers are missing (the modern build fails there).
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/legacy/build/';
const spread = document.getElementById('rl-spread');
const modeBox = document.getElementById('rl-vmode');
let pdfLib = null, openDoc = null, spreadToken = 0, pageObserver = null, currentFile = null;

function getPdfLib() {
  if (!pdfLib) pdfLib = import(PDFJS + 'pdf.min.mjs').then((m) => { m.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs'; return m; })
    .catch((e) => { pdfLib = null; throw e; });
  return pdfLib;
}
function setMode(n) { modeBox.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.mode === String(n))); }

function showDriveViewer(r) {
  spreadToken++;
  if (pageObserver) pageObserver.disconnect();
  spread.hidden = true; spread.replaceChildren();
  vframe.hidden = false; vframe.src = preview(r.drive_id);
  setMode(1);
}

// Downloaded PDFs are kept in memory for this visit only (last few files), so reopening is instant.
// Hovering a file starts its download early, so it's usually ready by the time you click.
const fileBytes = new Map();
function fetchBytes(id) {
  if (fileBytes.has(id)) { const p = fileBytes.get(id); fileBytes.delete(id); fileBytes.set(id, p); return p; }
  const p = supabase.functions.invoke('resource-file', { body: { id } }).then(async (res) => {
    if (res.error || !(res.data instanceof Blob)) throw res.error || new Error('No file');
    return new Uint8Array(await res.data.arrayBuffer());
  });
  p.catch(() => fileBytes.delete(id));
  fileBytes.set(id, p);
  while (fileBytes.size > 4) fileBytes.delete(fileBytes.keys().next().value);
  return p;
}
let hoverTimer = null;
function prefetchOnHover(e) {
  const c = e.target.closest && e.target.closest('.rl-card[data-id]');
  clearTimeout(hoverTimer);
  if (!c || guest) return;
  const r = rows.find((x) => x.drive_id === c.dataset.id);
  if (r && r.ext === 'pdf' && !fileBytes.has(r.drive_id)) hoverTimer = setTimeout(() => { fetchBytes(r.drive_id); getPdfLib().catch(() => {}); }, 120);
}
// Opening a folder: load the PDF viewer and wake the file function in the background.
let warmed = false;
function warmUp() {
  if (warmed || guest) return; warmed = true;
  const go = () => { getPdfLib().catch(() => {}); supabase.functions.invoke('resource-file', { body: { id: 'warmup' } }).catch(() => {}); };
  (window.requestIdleCallback || ((f) => setTimeout(f, 300)))(go);
}

async function showSpread(r, perRow) {
  const token = ++spreadToken;
  setMode(perRow);
  vframe.hidden = true; vframe.src = 'about:blank';
  spread.hidden = false;
  spread.classList.toggle('one', perRow === 1);
  if (openDoc && openDoc.id === r.drive_id) { layoutPages(openDoc.doc, token); return; }
  spread.innerHTML = '<p class="rl-msg">Loading pages…</p>';
  try {
    const [lib, bytes] = await Promise.all([getPdfLib(), fetchBytes(r.drive_id)]);
    if (token !== spreadToken) return;
    const task = lib.getDocument({ data: bytes.slice() }); // copy: the viewer takes ownership of what it's given
    const doc = await task.promise;
    if (token !== spreadToken) { closeDoc({ task }); return; }
    closeDoc(openDoc);
    openDoc = { id: r.drive_id, doc, task };
    layoutPages(doc, token);
  } catch (e) {
    console.warn('PDF viewer failed, using Google\'s viewer instead:', e);
    if (token === spreadToken) showDriveViewer(r); // fall back to Google's normal viewer
  }
}

// Close a loaded PDF and free its memory (never let a cleanup error block the next file).
function closeDoc(d) {
  if (!d) return;
  try { const p = d.task ? d.task.destroy() : d.doc?.destroy?.(); if (p && p.catch) p.catch(() => {}); } catch { /* ignore */ }
}

// Safari keeps a small, hard cap on canvas memory: shrink old pages to 0×0 so it's handed back.
function freeCanvases() { spread.querySelectorAll('canvas').forEach((c) => { c.width = 0; c.height = 0; }); }
function layoutPages(doc, token) {
  if (pageObserver) pageObserver.disconnect();
  freeCanvases();
  spread.replaceChildren();
  for (let i = 1; i <= doc.numPages; i++) {
    const box = document.createElement('div');
    box.className = 'rl-pg'; box.dataset.page = i; box.style.aspectRatio = '8.5 / 11';
    spread.appendChild(box);
  }
  spread.scrollTop = 0;
  // Draw pages only as they come into view, so long files stay light.
  pageObserver = new IntersectionObserver((entries) => entries.forEach((en) => {
    if (en.isIntersecting && !en.target.dataset.done) { en.target.dataset.done = '1'; drawPage(doc, en.target, token); }
  }), { root: spread, rootMargin: '800px 0px' });
  spread.querySelectorAll('.rl-pg').forEach((b) => pageObserver.observe(b));
}

async function drawPage(doc, box, token) {
  try {
    const page = await doc.getPage(Number(box.dataset.page));
    if (token !== spreadToken) return;
    const base = page.getViewport({ scale: 1 });
    box.style.aspectRatio = base.width + ' / ' + base.height;
    const scale = Math.min(2, ((box.clientWidth || 500) * Math.min(2, window.devicePixelRatio || 1)) / base.width); // sharp enough, much faster than 3×
    const vp = page.getViewport({ scale });
    const c = document.createElement('canvas');
    c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
    await page.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: vp }).promise;
    if (token === spreadToken) box.replaceChildren(c);
  } catch { /* leave the blank page */ }
}

function openFile(id) {
  const r = rows.find((x) => x.drive_id === id);
  if (!r) return;
  currentFile = r;
  document.getElementById('rl-vtitle').textContent = r.title;
  document.getElementById('rl-vdl').href = download(id);
  modeBox.hidden = r.ext !== 'pdf';
  viewer.showModal();
  // Weekly market updates open as a two-page spread; other files use Google's viewer (switchable for PDFs).
  // All PDFs are drawn by our own viewer (Google's embedded one often stays blank); other files use Google's.
  if (r.ext === 'pdf') showSpread(r, r.shelf === 'weekly' ? 2 : 1);
  else showDriveViewer(r);
}

modeBox.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-mode]');
  if (!b || !currentFile) return;
  if (b.dataset.mode === '2') showSpread(currentFile, 2);
  else showSpread(currentFile, 1);
});

// Clicking a file in preview mode: ask them to sign in; nothing opens.
let lockTimer = null;
function showLocked(signedIn) {
  let t = document.querySelector('.rl-lock');
  if (!t) { t = document.createElement('div'); t.className = 'rl-lock'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.innerHTML = signedIn
    ? 'Opening files is for AIG members.'
    : 'Sign in as an AIG member to open files.<a href="index.html">Sign in</a>';
  t.classList.add('show');
  clearTimeout(lockTimer);
  lockTimer = setTimeout(() => t.classList.remove('show'), 3500);
}

async function start() {
  const user = await getVerifiedUser();
  const member = user ? (await supabase.rpc('can_see_resources')).data === true : false;
  guest = !member;
  let data, error;
  if (member) {
    ({ data, error } = await supabase.from('resource_library')
      .select('drive_id, shelf, shelf_order, semester_order, semester, grp, title, ext, file_date')
      .order('shelf_order').order('semester_order', { ascending: false }).order('title'));
  } else {
    ({ data, error } = await supabase.rpc('past_work_public'));
    document.body.classList.add('rl-public');
    if (pageIntro) pageIntro.textContent = "AIG's own work: past stock pitches, midterm decks, and weekly market updates. Hover a folder to peek, click to open it.";
    root.insertAdjacentHTML('beforebegin', '<div class="rl-guest">Preview: browse every folder and see how each pitch performed. Opening files is for AIG members.' +
      (user ? '' : '<a href="index.html">Sign in →</a>') + '</div>');
  }
  if (error) { root.innerHTML = '<p class="vl-message">Could not load resources: ' + esc(error.message) + '</p>'; return; }
  rows = (data || []).filter((r) => SHELVES[r.shelf]);
  if (!rows.length) { root.innerHTML = '<p class="vl-message">No resources yet.</p>'; return; }

  // No right-click menu or dragging on files (no "copy link", "open image in new tab", etc.).
  for (const el of [root, viewer]) {
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('dragstart', (e) => e.preventDefault());
  }
  root.addEventListener('pointerover', prefetchOnHover);
  root.addEventListener('focusin', prefetchOnHover);
  root.addEventListener('click', (e) => {
    const f = e.target.closest('.rl-folder');
    if (f) return openFolder(f.dataset.shelf, f);
    const c = e.target.closest('.rl-card');
    if (c && guest) showLocked(!!user);
    else if (c) openFile(c.dataset.id);
  });
  document.getElementById('rl-vclose').addEventListener('click', () => viewer.close());
  viewer.addEventListener('close', () => {
    vframe.src = 'about:blank';
    spreadToken++;
    if (pageObserver) pageObserver.disconnect();
    freeCanvases();
    spread.replaceChildren();
    closeDoc(openDoc); openDoc = null; // free the file from memory
    currentFile = null;
  });
  viewer.addEventListener('click', (e) => { if (e.target === viewer) viewer.close(); });

  const wanted = new URLSearchParams(location.search).get('folder');
  if (wanted && SHELVES[wanted] && rows.some((r) => r.shelf === wanted)) openFolder(wanted);
  else renderShelf();
}

start().catch(() => { root.innerHTML = '<p class="vl-message">Could not load resources. Please refresh.</p>'; });
