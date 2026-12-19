// My Bookmarks: the questions this member saved in the Question Bank, with their own notes.
import { supabase, requireApprovedUser } from './auth-client.js';

const list = document.getElementById('bm-list');
const tools = document.getElementById('bm-tools');
const search = document.getElementById('bm-search');
const topicSelect = document.getElementById('bm-topic');
let rows = [];
const timers = new Map();

const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const when = (iso) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

function visible() {
  const term = search.value.trim().toLowerCase();
  const topic = topicSelect.value;
  return rows.filter((row) => {
    const q = row.question_bank;
    if (topic && q.topic !== topic) return false;
    if (!term) return true;
    return (q.question + ' ' + (q.answer || '') + ' ' + row.note).toLowerCase().includes(term);
  });
}

function render() {
  tools.hidden = !rows.length;
  if (!rows.length) {
    list.innerHTML = '<div class="bm-empty">No bookmarks yet.<br>In the <a href="questionbank.html">Question Bank</a>, click the bookmark at the top right of a card, or press B.</div>';
    return;
  }
  const shown = visible();
  if (!shown.length) { list.innerHTML = '<div class="bm-empty">No bookmarks match.</div>'; return; }
  list.innerHTML = shown.map((row) => {
    const q = row.question_bank;
    return '<article class="bm-item" data-id="' + q.id + '">' +
      '<div class="bm-tags"><span class="bm-tag">' + esc(q.topic) + '</span><span class="bm-tag plain">' + esc(q.difficulty) + '</span>' +
        '<span class="bm-saved">Saved ' + when(row.created_at) + '</span></div>' +
      '<p class="bm-q">' + esc(q.question) + '</p>' +
      '<p class="bm-a" hidden>' + (q.answerLoaded ? esc(q.answer || 'No answer provided for this question.') : '') + '</p>' +
      '<label class="bm-note-label" for="note-' + q.id + '">My notes <span class="bm-note-status" data-status></span></label>' +
      '<textarea class="bm-note" id="note-' + q.id + '" maxlength="4000" placeholder="Add your own notes: what you got wrong, how you\'d answer it, follow-ups to prepare…">' + esc(row.note) + '</textarea>' +
      '<div class="bm-actions">' +
        '<button type="button" class="primary" data-act="answer">Show answer</button>' +
        '<a href="questionbank.html?q=' + q.id + '">Open in Question Bank</a>' +
        '<button type="button" class="bm-remove" data-act="remove">Remove bookmark</button>' +
      '</div></article>';
  }).join('');
}

async function saveNote(id, text, status) {
  status.textContent = 'Saving…';
  const { error } = await supabase.from('question_bookmarks')
    .update({ note: text, note_updated_at: new Date().toISOString() }).eq('question_id', id);
  if (error) { status.textContent = 'Not saved. Check your connection'; return; }
  const row = rows.find((r) => r.question_bank.id === id);
  if (row) row.note = text;
  status.textContent = 'Saved';
}

list.addEventListener('input', (event) => {
  const box = event.target.closest('.bm-note');
  if (!box) return;
  const item = box.closest('[data-id]');
  const id = Number(item.dataset.id);
  const status = item.querySelector('[data-status]');
  status.textContent = 'Typing…';
  clearTimeout(timers.get(id));
  timers.set(id, setTimeout(() => { timers.delete(id); saveNote(id, box.value, status); }, 700));
});

list.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-act]');
  if (!button) return;
  const item = button.closest('[data-id]');
  const id = Number(item.dataset.id);
  if (button.dataset.act === 'answer') {
    const answer = item.querySelector('.bm-a');
    answer.hidden = !answer.hidden;
    button.textContent = answer.hidden ? 'Show answer' : 'Hide answer';
    const q = rows.find((r) => r.question_bank.id === id)?.question_bank;
    if (!answer.hidden && q && !q.answerLoaded) {
      // Answers are fetched one at a time (counted toward the daily limit).
      answer.textContent = 'Loading\u2026';
      const { data, error } = await supabase.rpc('get_question_answer', { target_question: id });
      if (error) {
        answer.textContent = (error.message || '').includes('DAILY_LIMIT')
          ? error.message.replace(/^.*DAILY_LIMIT:\s*/, '') : 'Couldn\u2019t load the answer. Try again.';
        return;
      }
      q.answer = data?.[0]?.answer || '';
      q.answerLoaded = true;
      answer.textContent = q.answer || 'No answer provided for this question.';
    }
    return;
  }
  const row = rows.find((r) => r.question_bank.id === id);
  if (row && row.note.trim() && !confirm('Remove this bookmark? Your notes on it will be deleted too.')) return;
  button.disabled = true;
  const { error } = await supabase.from('question_bookmarks').delete().eq('question_id', id);
  if (error) { button.disabled = false; button.textContent = 'Try again'; return; }
  rows = rows.filter((r) => r.question_bank.id !== id);
  fillTopics();
  render();
});

function fillTopics() {
  const current = topicSelect.value;
  const topics = [...new Set(rows.map((r) => r.question_bank.topic))].sort();
  topicSelect.innerHTML = '<option value="">All topics (' + rows.length + ')</option>' +
    topics.map((t) => '<option value="' + esc(t) + '">' + esc(t) + ' (' + rows.filter((r) => r.question_bank.topic === t).length + ')</option>').join('');
  topicSelect.value = topics.includes(current) ? current : '';
}
search.addEventListener('input', render);
topicSelect.addEventListener('change', render);

// Save notes still waiting to save if the member leaves the page.
window.addEventListener('beforeunload', (event) => {
  if (timers.size) { event.preventDefault(); event.returnValue = ''; }
});

(async () => {
  const user = await requireApprovedUser();
  if (!user) return;
  const { data, error } = await supabase
    .from('question_bookmarks')
    .select('created_at, note, question_bank!inner(id, question, topic, difficulty, active)')
    .eq('question_bank.active', true)
    .order('created_at', { ascending: false })
    .limit(2000);
  if (error) { list.innerHTML = '<div class="bm-empty">Could not load your bookmarks. Please refresh the page.</div>'; return; }
  rows = data.map((r) => ({ ...r, note: r.note || '' }));
  fillTopics();
  render();
})();
