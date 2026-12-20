// Video Library (all approved accounts): each course's lessons play from Google Drive's viewer; worksheets and PDFs download on click.
// The list of lessons lives in the database (video_library), readable by admins only.
import { supabase, requireApprovedUser } from './auth-client.js';

const root = document.getElementById('vl-root');
const WATCHED_KEY = 'avine-vl-watched';
const LAST_KEY = 'avine-vl-last';
const COURSE_KEY = 'avine-vl-course';
// Courses in display order. A "soon" course shows as a locked card until its videos are added
// to video_library with that course name; then it turns on by itself.
const COURSES = [
  { name: 'Lumovest Foundational Modeling', blurb: 'Stocks, valuation, and building a model from scratch.', color: '#2f3441', label: 'Vol. 1', spine: 'Lumovest Vol. 1' },
  { name: 'Lumovest Advanced Modeling', blurb: 'Balance sheet through M&A and 3-statement models.', color: '#c4782a', label: 'Vol. 2', spine: 'Lumovest Vol. 2' },
];

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const preview = (id) => 'https://drive.google.com/file/d/' + encodeURIComponent(id) + '/preview';
// Worksheets and PDFs download straight away when clicked (videos stay view-only).
const download = (id) => 'https://drive.google.com/uc?export=download&id=' + encodeURIComponent(id);
const watched = new Set(JSON.parse(localStorage.getItem(WATCHED_KEY) || '[]'));

let all = [];       // every row, all courses
let course = '';
let lessons = [];   // videos in the chosen course, in order
let files = [];
let meta = {}; // per-course look and shelf spot from the database (only rows you're allowed to see)
let current = -1;

function fileButton(f) {
  return '<a class="vl-file" href="' + download(f.drive_id) + '" rel="noopener noreferrer" download>' +
    '<span class="vl-ext ' + esc(f.ext) + '">' + esc(f.ext) + '</span>' + esc(f.title) + '<span class="vl-dl">Download ↓</span></a>';
}

function renderFiles(lesson) {
  const forLesson = files.filter((f) => f.module_no === lesson.module_no && f.lesson_no === lesson.lesson_no);
  const forModule = files.filter((f) => f.module_no === lesson.module_no && f.lesson_no == null);
  const forCourse = lesson.module_no === 0 ? [] : files.filter((f) => f.module_no === 0);
  const box = document.getElementById('vl-files');
  box.innerHTML =
    '<h3>Files for this lesson</h3>' +
    (forLesson.length ? '<div class="vl-file-list">' + forLesson.map(fileButton).join('') + '</div>' : '<p class="vl-none">No files for this lesson.</p>') +
    (forModule.length ? '<h3 style="margin-top:1rem">' + esc(lesson.module) + ' · module files</h3><div class="vl-file-list">' + forModule.map(fileButton).join('') + '</div>' : '') +
    (forCourse.length ? '<h3 style="margin-top:1rem">' + esc(forCourse[0].module) + ' · course files</h3><div class="vl-file-list">' + forCourse.map(fileButton).join('') + '</div>' : '');
}

function play(index, autoplay) {
  if (index < 0 || index >= lessons.length) return;
  current = index;
  const lesson = lessons[index];
  document.getElementById('vl-frame-box').innerHTML =
    '<iframe src="' + preview(lesson.drive_id) + '" allow="autoplay; fullscreen" allowfullscreen referrerpolicy="no-referrer" title="' + esc(lesson.title) + '"></iframe>';
  document.getElementById('vl-title').textContent = lesson.title;
  document.getElementById('vl-meta').textContent = 'Module ' + lesson.module_no + ' · ' + lesson.module + ' · Lesson ' + (lesson.lesson_no ?? '');
  document.getElementById('vl-prev').disabled = index === 0;
  document.getElementById('vl-next').disabled = index === lessons.length - 1;
  renderFiles(lesson);
  watched.add(lesson.drive_id);
  localStorage.setItem(WATCHED_KEY, JSON.stringify([...watched]));
  localStorage.setItem(LAST_KEY + ':' + course, lesson.drive_id);
  document.querySelectorAll('.vl-lesson').forEach((b) => {
    const on = Number(b.dataset.index) === index;
    b.classList.toggle('active', on);
    if (b.dataset.id && watched.has(b.dataset.id)) { b.classList.add('watched'); b.querySelector('.vl-no').textContent = '✓'; }
    if (on) {
      b.closest('details').open = true;
      if (!autoplay) b.scrollIntoView({ block: 'nearest' });
    }
  });
  updateProgress();
  if (autoplay) window.scrollTo({ top: 0, behavior: 'smooth' });
}

function updateProgress() {
  const done = lessons.filter((l) => watched.has(l.drive_id)).length;
  document.getElementById('vl-progress').textContent = done + ' of ' + lessons.length + ' opened';
  renderCourses();
}

function courseList() {
  const names = [...new Set(all.map((r) => r.course))];
  const list = COURSES.map((c) => ({ ...c, ready: names.includes(c.name) }));
  names.filter((n) => !COURSES.some((c) => c.name === n)).forEach((n) => list.push({ name: n, blurb: '', ready: true }));
  return list.filter((c) => c.ready || c.soon).map((c) => {
    const m = meta[c.name] || {};
    const pick = Object.fromEntries(Object.entries(m).filter(([, v]) => v != null));
    return { ...c, ...pick };
  });
}

function renderCourses() {
  const box = document.getElementById('vl-courses');
  if (!box) return;
  box.innerHTML = courseList().map((c) => {
    const vids = all.filter((r) => r.course === c.name && r.kind === 'video');
    const done = vids.filter((v) => watched.has(v.drive_id)).length;
    const pct = vids.length ? Math.round(done / vids.length * 100) : 0;
    if (!c.ready) {
      return '<div class="vl-course-card soon" aria-disabled="true" title="' + esc(c.blurb) + '">' +
        '<span class="vl-course-row"><strong>' + esc(c.name) + '</strong><span class="vl-course-tag">Coming soon</span></span></div>';
    }
    return '<button type="button" class="vl-course-card' + (c.name === course ? ' active' : '') + '" data-course="' + esc(c.name) + '">' +
      '<span class="vl-course-row"><strong>' + esc(c.name) + '</strong><span class="vl-course-tag">' + vids.length + ' lessons</span></span>' +
      '<span class="vl-course-row"><span class="vl-course-bar"><span style="width:' + pct + '%"></span></span><span class="vl-course-pct">' + pct + '% opened</span></span></button>';
  }).join('');
}

function chooseCourse(name) {
  course = name;
  localStorage.setItem(COURSE_KEY, name);
  const url = new URL(location.href); url.searchParams.set('course', name); history.replaceState(null, '', url);
  const rows = all.filter((r) => r.course === name);
  lessons = rows.filter((r) => r.kind === 'video');
  files = rows.filter((r) => r.kind === 'file');
  document.getElementById('vl-course-name').textContent = name;
  document.getElementById('vl-search').value = '';
  const last = lessons.findIndex((l) => l.drive_id === localStorage.getItem(LAST_KEY + ':' + name));
  current = last >= 0 ? last : 0;
  renderList();
  if (lessons.length) play(current, false);
  else renderCourses();
}

function renderList(term = '') {
  const t = term.trim().toLowerCase();
  const modules = [...new Map(lessons.map((l) => [l.module_no, l.module])).entries()];
  document.getElementById('vl-list').innerHTML = modules.map(([no, name]) => {
    const items = lessons.map((l, i) => ({ l, i })).filter(({ l }) => l.module_no === no && (!t || l.title.toLowerCase().includes(t)));
    if (!items.length) return '';
    const open = t || (current >= 0 && lessons[current].module_no === no);
    return '<details class="vl-module"' + (open ? ' open' : '') + '><summary>' + no + '. ' + esc(name) + '<span>' + items.length + '</span></summary>' +
      items.map(({ l, i }) => {
        const hasFiles = files.some((f) => f.module_no === l.module_no && f.lesson_no === l.lesson_no);
        return '<button type="button" class="vl-lesson' + (i === current ? ' active' : '') + (watched.has(l.drive_id) ? ' watched' : '') +
          '" data-index="' + i + '" data-id="' + esc(l.drive_id) + '"><span class="vl-no">' + (watched.has(l.drive_id) ? '✓' : (l.lesson_no ?? '')) + '</span>' +
          esc(l.title) + (hasFiles ? '<span class="vl-clip" title="Has files">📎</span>' : '') + '</button>';
      }).join('') + '</details>';
  }).join('') || '<p class="vl-none" style="padding:1rem">No lessons match.</p>';
}

async function start() {
  const user = await requireApprovedUser();
  if (!user) return;
  const { data, error } = await supabase.from('video_library')
    .select('drive_id, course, module_no, module, kind, lesson_no, title, ext, grp')
    .order('module_no').order('lesson_no', { nullsFirst: false }).order('title');
  if (error) { root.innerHTML = '<p class="vl-message">Could not load the library: ' + esc(error.message) + '</p>'; return; }
  all = data;
  const extra = await supabase.from('video_courses').select('name, shelf, align, color, label, spine, blurb, gap_before');
  meta = Object.fromEntries((extra.data || []).map((m) => [m.name, m]));
  if (!all.some((r) => r.kind === 'video')) { root.innerHTML = '<p class="vl-message">No videos yet.</p>'; return; }

  // One-time move of the old single-course "last lesson" into the per-course key.
  // Course was renamed: keep each person's "last lesson" under the new name.
  const renamed = localStorage.getItem(LAST_KEY + ':Avine Foundation Modeling');
  if (renamed && !localStorage.getItem(LAST_KEY + ':' + COURSES[0].name)) localStorage.setItem(LAST_KEY + ':' + COURSES[0].name, renamed);
  if (localStorage.getItem(COURSE_KEY) === 'Avine Foundation Modeling') localStorage.setItem(COURSE_KEY, COURSES[0].name);
  const oldLast = localStorage.getItem(LAST_KEY);
  if (oldLast && !localStorage.getItem(LAST_KEY + ':' + COURSES[0].name)) localStorage.setItem(LAST_KEY + ':' + COURSES[0].name, oldLast);
  // Advanced course was renamed too: keep each person's place.
  const adv = localStorage.getItem(LAST_KEY + ':Avine Advanced Modeling');
  if (adv && !localStorage.getItem(LAST_KEY + ':' + COURSES[1].name)) localStorage.setItem(LAST_KEY + ':' + COURSES[1].name, adv);
  // Courses were respelled Lum0vest -> Lumovest: carry each person's place over.
  for (const c of COURSES) {
    const old = localStorage.getItem(LAST_KEY + ':' + c.name.replace('Lumovest', 'Lum0vest'));
    if (old && !localStorage.getItem(LAST_KEY + ':' + c.name)) localStorage.setItem(LAST_KEY + ':' + c.name, old);
  }
  const ready = courseList().filter((c) => c.ready).map((c) => c.name);
  const wanted = new URLSearchParams(location.search).get('course');
  if (wanted && ready.includes(wanted)) openCourse(wanted); else renderShelf();
}

// ---------- The shelf: each course is a cassette tape ----------
// The tape on the reels shows progress: it winds from the left reel to the right one as you watch.
function cassette(c) {
  const vids = all.filter((r) => r.course === c.name && r.kind === 'video');
  const done = vids.filter((v) => watched.has(v.drive_id)).length;
  const p = vids.length ? done / vids.length : 0;
  const reels = '<span class="vl-reel" style="--t:' + (1 - p).toFixed(2) + '"></span><span class="vl-reel" style="--t:' + p.toFixed(2) + '"></span>';
  const inner = '<span class="vl-tape-body">' +
      '<span class="vl-tape-label"><span class="vl-tape-side">' + esc(c.label || 'Side A') + '</span><strong>' + esc(c.name) + '</strong>' +
        '<span class="vl-tape-sub">' + (c.ready ? vids.length + ' lessons · ' + Math.round(p * 100) + '% watched' : 'Coming soon') + '</span></span>' +
      '<span class="vl-tape-window">' + reels + '<span class="vl-tape-band"></span></span>' +
      '<span class="vl-tape-foot"></span>' +
    '</span>';
  const style = ' style="--tape:' + (c.ready ? (c.color || '#3a3f4b') : '#b9b4ad') + '"';
  // Standing on the shelf you only see the tape's edge with its handwritten title; hovering swings the face out.
  // A little 3D box: the edge faces you; the face is its side. Hover turns the box toward you.
  const spine = '<span class="vl-box"><span class="vl-edge"><span class="vl-spine-label">' + esc(c.spine || c.name) + '</span></span>' +
    '<span class="vl-turn"><span class="vl-tape' + (c.ready ? '' : ' soon') + '" aria-hidden="true">' + inner + '</span></span></span>';
  const face = '';
  const gap = c.gap_before > 0 ? 'margin-left:' + Number(c.gap_before) + 'px;' : '';
  const style2 = style.replace('style="', 'style="' + gap);
  return c.ready
    ? '<button type="button" class="vl-spine" data-course="' + esc(c.name) + '"' + style2 + ' aria-label="Open ' + esc(c.name) + '" title="' + esc(c.blurb || '') + '">' + spine + face + '</button>'
    : '<div class="vl-spine soon"' + style + ' aria-disabled="true">' + spine + face + '</div>';
}
function renderShelf() {
  course = null;
  const url = new URL(location.href); url.searchParams.delete('course'); history.replaceState(null, '', url);
  // A tall bookcase, 3 tapes per shelf. Extra empty shelves run past the bottom of the page,
  // so you only ever see part of the bookcase.
  // Tapes stand upright side by side like books. A course can ask for a shelf and side
  // (from the database); the rest fill shelves from the left, up to 12 per shelf.
  const shelves = [];
  const at = (i) => (shelves[i] ||= { left: [], right: [] });
  const list = courseList();
  let r = 0;
  list.filter((c) => !(c.shelf > 0)).forEach((c) => {
    while (at(r).left.length + at(r).right.length >= 12) r++;
    at(r).left.push(cassette(c));
  });
  const key = (c) => c.spine || c.label || c.name;
  list.filter((c) => c.shelf > 0).sort((a, b) => key(a).localeCompare(key(b), undefined, { numeric: true })).forEach((c) => at(c.shelf - 1)[c.align === 'right' ? 'right' : 'left'].push(cassette(c)));
  for (let i = 0; i < shelves.length; i++) at(i);
  const rows = shelves.length + 3;
  let html = '';
  for (let i = 0; i < rows; i++) {
    const s = shelves[i] || { left: [], right: [] };
    const note = i === 0 ? '<button type="button" class="vl-note" aria-label="Open letter"><span class="vl-note-sheet"></span></button>' : '';
    html += '<div class="vl-shelf"><div class="vl-stack">' + s.left.join('') + '</div><div class="vl-stack right">' + s.right.join('') + note + '</div></div>';
  }
  root.innerHTML = '<div class="vl-stage">' + html + '</div>';
  fitSpines();
}
// Long names: shrink the spine lettering until it fits the tape (it may still spill sideways).
function fitSpines() {
  const run = () => root.querySelectorAll('.vl-spine-label').forEach((el) => {
    el.style.fontSize = '';
    let size = parseFloat(getComputedStyle(el).fontSize);
    while (el.scrollHeight > el.clientHeight + 1 && size > 11) { size -= 1; el.style.fontSize = size + 'px'; }
  });
  run();
  if (document.fonts) document.fonts.ready.then(run);
}
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// Same moves as the Past Work folders: the tape glides to the middle, spins up and zooms in, then the course opens.
function openCourse(name, fromEl) {
  const go = () => { buildCourseView(); chooseCourse(name); window.scrollTo({ top: 0 }); };
  const shelf = fromEl && fromEl.closest('.vl-stage');
  if (!shelf || calm()) { go(); return; }
  const r = fromEl.getBoundingClientRect(), box = shelf.getBoundingClientRect();
  fromEl.style.setProperty('--tx', Math.round(box.left + box.width / 2 - (r.left + r.width / 2)) + 'px');
  fromEl.style.setProperty('--ty', Math.round(Math.min(innerHeight, box.bottom) / 2 + Math.max(0, box.top) / 2 - (r.top + r.height / 2)) + 'px');
  shelf.classList.add('focusing');
  fromEl.classList.add('opening');
  setTimeout(() => fromEl.classList.add('opened'), 850);
  setTimeout(go, 1150);
}
function closeCourse() {
  const name = course;
  const view = root.querySelector('.vl-layout');
  if (!view || calm()) { renderShelf(); return; }
  view.classList.add('leaving');
  setTimeout(() => {
    renderShelf();
    window.scrollTo({ top: 0 });
    const shelf = root.querySelector('.vl-stage');
    const sp = [...shelf.querySelectorAll('[data-course]')].find((x) => x.dataset.course === name);
    if (!sp) return;
    const t = sp.querySelector('.vl-tape');
    shelf.classList.add('still');
    sp.classList.add('lift');
    const r = t.getBoundingClientRect(), box = shelf.getBoundingClientRect();
    t.style.setProperty('--tx', Math.round(box.left + box.width / 2 - (r.left + r.width / 2)) + 'px');
    t.style.setProperty('--ty', Math.round(Math.min(innerHeight, box.bottom) / 2 + Math.max(0, box.top) / 2 - (r.top + r.height / 2)) + 'px');
    shelf.classList.add('still', 'focusing');
    t.classList.add('opening', 'opened');
    void shelf.offsetWidth;
    shelf.classList.remove('still');
    setTimeout(() => {
      t.classList.add('landing'); t.classList.remove('opened');                                  // zooms back down
      setTimeout(() => { t.classList.add('closing'); t.classList.remove('landing', 'opening'); }, 380); // glides home
      setTimeout(() => shelf.classList.remove('focusing'), 600);                                 // other tapes return
      setTimeout(() => t.classList.remove('closing'), 1400);
      setTimeout(() => sp.classList.remove('lift'), 1500);                                         // lies back down
    }, 16);
  }, 150);
}

function buildCourseView() {
  root.innerHTML =
        '<div class="vl-layout">' +
      '<aside class="vl-side">' +
        '<div class="vl-side-top"><button type="button" class="vl-backbtn" id="vl-back">← Shelf</button><p class="vl-course"><span id="vl-course-name"></span> <span class="vl-progress" id="vl-progress"></span></p>' +
        '<input type="search" class="vl-search" id="vl-search" placeholder="Search lessons…" aria-label="Search lessons"></div>' +
        '<div class="vl-list" id="vl-list"></div>' +
      '</aside>' +
      '<section>' +
        '<div class="vl-player" id="vl-frame-box"><div class="vl-empty">Pick a lesson</div></div>' +
        '<div class="vl-now"><h2 id="vl-title"></h2><div class="vl-nav"><button type="button" id="vl-prev">← Previous</button> <button type="button" id="vl-next">Next →</button></div></div>' +
        '<div class="vl-meta" id="vl-meta"></div>' +
        '<div class="vl-files" id="vl-files"></div>' +
      '</section>' +
    '</div>';

  document.getElementById('vl-back').addEventListener('click', closeCourse);
  document.getElementById('vl-search').addEventListener('input', (e) => renderList(e.target.value));
  document.getElementById('vl-list').addEventListener('click', (e) => {
    const b = e.target.closest('.vl-lesson');
    if (b) play(Number(b.dataset.index), true);
  });
  document.getElementById('vl-prev').addEventListener('click', () => play(current - 1, false));
  document.getElementById('vl-next').addEventListener('click', () => play(current + 1, false));
}


document.addEventListener('click', (e) => {
  const t = e.target.closest('.vl-stage [data-course]');
  if (t && !t.closest('.focusing')) { t.classList.add('lift'); openCourse(t.dataset.course, t.querySelector('.vl-tape')); }
});
function openNote() {
  const wrap = document.createElement('div');
  wrap.className = 'vl-letter-wrap';
  wrap.innerHTML = '<div class="vl-env" role="dialog" aria-label="Letter">' +
    '<div class="vl-env-flap"></div><div class="vl-env-back"></div>' +
    '<div class="vl-letter-clip"><div class="vl-letter"><button type="button" class="vl-letter-close" aria-label="Close">×</button>' +
    '<h2>How to use this shelf</h2>' +
    '<p>For Accounting and Corporate Finance, use the WSP packets (Vol. 1 and Vol. 2). They go deep on each topic.</p>' +
    '<p>Lumovest is the more general, cohesive course. It builds intuition across all the technicals, plus modeling.</p>' +
    '<p>If the WSP packets feel a little complicated or less intuitive, make sure to check out Lumovest.</p>' +
    '<p>Personally, I would recommend going through Lumovest, and using the WSP packets if you need to or just want to check them out.</p></div></div>' +
    '<div class="vl-env-front"></div></div>';
  const close = () => { if (wrap.classList.contains('out')) return; wrap.classList.add('out'); document.removeEventListener('keydown', esc); setTimeout(() => wrap.remove(), 760); };
  const esc = (e) => { if (e.key === 'Escape') close(); };
  wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.closest('.vl-letter-close')) close(); });
  document.addEventListener('keydown', esc);
  document.body.appendChild(wrap);
  wrap.querySelector('.vl-letter-close').focus({ preventScroll: true });
}
document.addEventListener('click', (e) => { if (e.target.closest('.vl-stage .vl-note')) openNote(); });
document.addEventListener('contextmenu', (e) => { if (e.target.closest('.vl-player')) e.preventDefault(); });

start().catch(() => { root.innerHTML = '<p class="vl-message">Could not load the library. Please refresh.</p>'; });
