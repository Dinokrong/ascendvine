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
  { name: 'Lum0vest Foundational Modeling', blurb: 'Stocks, valuation, and building a model from scratch.' },
  { name: 'Avine Advanced Modeling', blurb: 'Deeper modeling. Coming later.', soon: true },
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
let current = -1;

function fileButton(f) {
  return '<a class="vl-file" href="' + download(f.drive_id) + '" rel="noopener noreferrer" download>' +
    '<span class="vl-ext ' + esc(f.ext) + '">' + esc(f.ext) + '</span>' + esc(f.title) + '<span class="vl-dl">Download ↓</span></a>';
}

function renderFiles(lesson) {
  const forLesson = files.filter((f) => f.module_no === lesson.module_no && f.lesson_no === lesson.lesson_no);
  const forModule = files.filter((f) => f.module_no === lesson.module_no && f.lesson_no == null);
  const box = document.getElementById('vl-files');
  box.innerHTML =
    '<h3>Files for this lesson</h3>' +
    (forLesson.length ? '<div class="vl-file-list">' + forLesson.map(fileButton).join('') + '</div>' : '<p class="vl-none">No files for this lesson.</p>') +
    (forModule.length ? '<h3 style="margin-top:1rem">' + esc(lesson.module) + ' · module files</h3><div class="vl-file-list">' + forModule.map(fileButton).join('') + '</div>' : '');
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
  return list.filter((c) => c.ready || c.soon);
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
  if (!all.some((r) => r.kind === 'video')) { root.innerHTML = '<p class="vl-message">No videos yet.</p>'; return; }

  root.innerHTML =
    '<div class="vl-courses" id="vl-courses"></div>' +
    '<div class="vl-layout">' +
      '<aside class="vl-side">' +
        '<div class="vl-side-top"><p class="vl-course"><span id="vl-course-name"></span> <span class="vl-progress" id="vl-progress"></span></p>' +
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

  // One-time move of the old single-course "last lesson" into the per-course key.
  // Course was renamed: keep each person's "last lesson" under the new name.
  const renamed = localStorage.getItem(LAST_KEY + ':Avine Foundation Modeling');
  if (renamed && !localStorage.getItem(LAST_KEY + ':' + COURSES[0].name)) localStorage.setItem(LAST_KEY + ':' + COURSES[0].name, renamed);
  if (localStorage.getItem(COURSE_KEY) === 'Avine Foundation Modeling') localStorage.setItem(COURSE_KEY, COURSES[0].name);
  const oldLast = localStorage.getItem(LAST_KEY);
  if (oldLast && !localStorage.getItem(LAST_KEY + ':' + COURSES[0].name)) localStorage.setItem(LAST_KEY + ':' + COURSES[0].name, oldLast);
  const ready = courseList().filter((c) => c.ready).map((c) => c.name);
  const wanted = new URLSearchParams(location.search).get('course') || localStorage.getItem(COURSE_KEY);
  chooseCourse(ready.includes(wanted) ? wanted : ready[0]);

  document.getElementById('vl-courses').addEventListener('click', (e) => {
    const b = e.target.closest('[data-course]');
    if (b && b.dataset.course !== course) chooseCourse(b.dataset.course);
  });

  document.getElementById('vl-search').addEventListener('input', (e) => renderList(e.target.value));
  document.getElementById('vl-list').addEventListener('click', (e) => {
    const b = e.target.closest('.vl-lesson');
    if (b) play(Number(b.dataset.index), true);
  });
  document.getElementById('vl-prev').addEventListener('click', () => play(current - 1, false));
  document.getElementById('vl-next').addEventListener('click', () => play(current + 1, false));
}

document.addEventListener('contextmenu', (e) => { if (e.target.closest('.vl-player')) e.preventDefault(); });

start().catch(() => { root.innerHTML = '<p class="vl-message">Could not load the library. Please refresh.</p>'; });
