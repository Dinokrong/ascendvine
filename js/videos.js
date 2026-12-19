// Video Library (beta, admins only): lessons play from Google Drive's viewer; files open in a viewer below.
// The list of lessons lives in the database (video_library), readable by admins only.
import { supabase, requireApprovedUser, getMyMemberships } from './auth-client.js';

const root = document.getElementById('vl-root');
const viewer = document.getElementById('vl-viewer');
const viewerFrame = document.getElementById('vl-viewer-frame');
const viewerTitle = document.getElementById('vl-viewer-title');
const WATCHED_KEY = 'avine-vl-watched';
const LAST_KEY = 'avine-vl-last';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const preview = (id) => 'https://drive.google.com/file/d/' + encodeURIComponent(id) + '/preview';
const watched = new Set(JSON.parse(localStorage.getItem(WATCHED_KEY) || '[]'));

let lessons = [];   // videos in course order
let files = [];
let current = -1;

function fileButton(f) {
  return '<button type="button" class="vl-file" data-file="' + esc(f.drive_id) + '">' +
    '<span class="vl-ext ' + esc(f.ext) + '">' + esc(f.ext) + '</span>' + esc(f.title) + '</button>';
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
  localStorage.setItem(LAST_KEY, lesson.drive_id);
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

function openFile(id) {
  const f = files.find((x) => x.drive_id === id);
  if (!f) return;
  viewerTitle.textContent = f.title;
  viewerFrame.src = preview(f.drive_id);
  viewer.showModal();
}

async function start() {
  const user = await requireApprovedUser();
  if (!user) return;
  const roles = (await getMyMemberships()).map((m) => m.role);
  if (!roles.includes('admin')) {
    root.innerHTML = '<p class="vl-message">The Video Library is in beta and only open to admins for now.</p>';
    return;
  }
  const { data, error } = await supabase.from('video_library')
    .select('drive_id, module_no, module, kind, lesson_no, title, ext, grp')
    .order('module_no').order('lesson_no', { nullsFirst: false }).order('title');
  if (error) { root.innerHTML = '<p class="vl-message">Could not load the library: ' + esc(error.message) + '</p>'; return; }
  lessons = data.filter((r) => r.kind === 'video');
  files = data.filter((r) => r.kind === 'file');
  if (!lessons.length) { root.innerHTML = '<p class="vl-message">No videos yet.</p>'; return; }

  root.innerHTML =
    '<div class="vl-layout">' +
      '<section>' +
        '<div class="vl-player" id="vl-frame-box"><div class="vl-empty">Pick a lesson</div></div>' +
        '<div class="vl-now"><h2 id="vl-title"></h2><div class="vl-nav"><button type="button" id="vl-prev">← Previous</button> <button type="button" id="vl-next">Next →</button></div></div>' +
        '<div class="vl-meta" id="vl-meta"></div>' +
        '<div class="vl-files" id="vl-files"></div>' +
      '</section>' +
      '<aside class="vl-side">' +
        '<div class="vl-side-top"><p class="vl-course">Avine Foundation Modeling <span class="vl-progress" id="vl-progress"></span></p>' +
        '<input type="search" class="vl-search" id="vl-search" placeholder="Search lessons…" aria-label="Search lessons"></div>' +
        '<div class="vl-list" id="vl-list"></div>' +
      '</aside>' +
    '</div>';

  const last = lessons.findIndex((l) => l.drive_id === localStorage.getItem(LAST_KEY));
  current = last >= 0 ? last : 0;
  renderList();
  play(current, false);

  document.getElementById('vl-search').addEventListener('input', (e) => renderList(e.target.value));
  document.getElementById('vl-list').addEventListener('click', (e) => {
    const b = e.target.closest('.vl-lesson');
    if (b) play(Number(b.dataset.index), true);
  });
  document.getElementById('vl-prev').addEventListener('click', () => play(current - 1, false));
  document.getElementById('vl-next').addEventListener('click', () => play(current + 1, false));
  document.getElementById('vl-files').addEventListener('click', (e) => {
    const b = e.target.closest('[data-file]');
    if (b) openFile(b.dataset.file);
  });
}

document.getElementById('vl-viewer-close').addEventListener('click', () => viewer.close());
viewer.addEventListener('close', () => { viewerFrame.src = 'about:blank'; });
document.addEventListener('contextmenu', (e) => { if (e.target.closest('.vl-player, .vl-viewer')) e.preventDefault(); });

start().catch(() => { root.innerHTML = '<p class="vl-message">Could not load the library. Please refresh.</p>'; });
