// Study Guide pages keep no content in the website files: it loads from the
// database (study_guides) for signed-in, approved members only.
import { supabase, requireApprovedUser } from './auth-client.js';

const body = document.getElementById('guide-body');
const slug = (location.pathname.match(/topic-([a-z0-9-]+)\.html$/) || [])[1];

(async () => {
  const user = await requireApprovedUser();
  if (!user) return;
  const { data, error } = await supabase.from('study_guides').select('title, html').eq('slug', slug).maybeSingle();
  if (error || !data) {
    body.textContent = 'Could not load this guide. Please refresh the page.';
    return;
  }
  body.classList.remove('guide-loading');
  body.innerHTML = data.html;
  document.title = 'Avine — ' + data.title;
  addContents();
})();

// "On this page": a list of every section, so long guides are easy to move around.
function addContents() {
  const headings = Array.from(body.querySelectorAll('.article-section > h2'));
  if (headings.length < 4) return;
  const used = new Set();
  const items = headings.map((h, i) => {
    let id = h.textContent.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'section-' + (i + 1);
    while (used.has(id)) id += '-' + (i + 1);
    used.add(id);
    h.id = id;
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = '#' + id;
    a.textContent = h.textContent;
    li.appendChild(a);
    return li;
  });
  const box = document.createElement('details');
  box.className = 'guide-toc';
  const summary = document.createElement('summary');
  summary.textContent = 'On this page (' + headings.length + ' sections)';
  const list = document.createElement('ol');
  list.append(...items);
  box.append(summary, list);
  const anchor = body.querySelector('.article-intro') || body.querySelector('h1');
  if (anchor) anchor.after(box); else body.prepend(box);
  if (location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
}
