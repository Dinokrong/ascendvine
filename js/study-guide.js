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
})();
