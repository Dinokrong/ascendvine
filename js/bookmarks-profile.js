// Profile → Bookmarks: the questions this member saved in the Question Bank.
import { supabase } from './auth-client.js';

const list = document.getElementById('bm-list');
const count = document.getElementById('bm-count');
let rows = [];

const esc = (value) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function render() {
  count.textContent = rows.length || '';
  if (!rows.length) {
    list.innerHTML = '<p class="bm-empty">No bookmarks yet. In the Question Bank, click the bookmark at the top right of a card, or press B.</p>';
    return;
  }
  list.innerHTML = rows.map((row) => {
    const q = row.question_bank;
    return '<article class="bm-item" data-id="' + q.id + '">' +
      '<div class="bm-top"><span>' + esc(q.topic) + '</span><span>&middot;</span><span>' + esc(q.difficulty) + '</span></div>' +
      '<p class="bm-q">' + esc(q.question) + '</p>' +
      '<p class="bm-a" hidden>' + esc(q.answer || 'No answer provided for this question.') + '</p>' +
      '<div class="bm-actions">' +
        '<button type="button" data-act="answer">Show answer</button>' +
        '<a href="questionbank.html?q=' + q.id + '">Open in Question Bank</a>' +
        '<button type="button" class="bm-remove" data-act="remove">Remove</button>' +
      '</div></article>';
  }).join('');
}

list.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-act]');
  if (!button) return;
  const item = button.closest('[data-id]');
  const id = Number(item.dataset.id);
  if (button.dataset.act === 'answer') {
    const answer = item.querySelector('.bm-a');
    answer.hidden = !answer.hidden;
    button.textContent = answer.hidden ? 'Show answer' : 'Hide answer';
    return;
  }
  button.disabled = true;
  const { error } = await supabase.from('question_bookmarks').delete().eq('question_id', id);
  if (error) { button.disabled = false; button.textContent = 'Try again'; return; }
  rows = rows.filter((row) => row.question_bank.id !== id);
  render();
});

(async () => {
  const { data, error } = await supabase
    .from('question_bookmarks')
    .select('created_at, question_bank!inner(id, question, answer, topic, difficulty, active)')
    .eq('question_bank.active', true)
    .order('created_at', { ascending: false })
    .limit(1000);
  if (error) {
    list.innerHTML = '<p class="bm-empty">Could not load your bookmarks. Please refresh the page.</p>';
    return;
  }
  rows = data;
  render();
  if (location.hash === '#bookmarks') document.getElementById('bookmarks').scrollIntoView();
})();
