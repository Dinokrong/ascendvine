// "What's new" pop-up: shown once per person (per browser) until SHOW_UNTIL, then never again.
// Add ?whatsnew=1 to any page to see it again (for checking the wording; doesn't mark it seen).
const RELEASE = '2026-12-library-2';
const SHOW_UNTIL = new Date('2027-02-28T23:59:59');
const KEY = 'avine-whats-new-seen-' + RELEASE;
const PAST_WORK_ROLES = ['analyst', 'associate', 'vp', 'senior', 'president', 'admin'];

// [title, text, roles that see it (optional)]
const ALL_ITEMS = [
  ['Video Library', 'Click Videos in the top menu. Full courses sit on a cassette shelf: Lumovest for intuition across all the technicals and modeling, plus WSP packets for Accounting, Corporate Finance and PowerPoint. Lessons come with their practice files to download. Open the letter on the shelf for a quick guide on where to start.'],
  ['Practice Video Interview', 'In the Question Bank, click "Practice Video Interview" on any question to record yourself answering it. You get a transcript plus feedback on pace, filler words and key terms. The video stays on your device and is never uploaded or saved.'],
  ['AIG Past Work', 'Click Past Work in the top menu to browse past AIG pitches and decks, organized by semester on a bookshelf.', PAST_WORK_ROLES],
];

// Remembered on the account (so it never repeats on another device) and in this browser.
export async function maybeShowWhatsNew(roles = []) {
  const ITEMS = ALL_ITEMS.filter((it) => !it[2] || it[2].some((r) => roles.includes(r)));
  const forced = new URLSearchParams(location.search).has('whatsnew');
  let seenHere = false;
  try { seenHere = !!localStorage.getItem(KEY); } catch {}
  if (!forced && (seenHere || new Date() > SHOW_UNTIL)) return;
  let supabase = null;
  try {
    ({ supabase } = await import('./auth-client.js'));
    const { data } = await supabase.auth.getSession();
    const user = data?.session?.user;
    if (!user) return;
    if (!forced && user.user_metadata?.[KEY]) { try { localStorage.setItem(KEY, user.user_metadata[KEY]); } catch {} return; }
  } catch { return; }
  if (document.querySelector('.wn-dialog')) return;

  const style = document.createElement('style');
  style.textContent = `
    .wn-dialog { width: min(520px, calc(100vw - 2rem)); max-height: calc(100vh - 2rem); margin: auto; padding: 0; border: 1px solid var(--border, #e4e4e7); border-radius: 20px; background: #fff; color: var(--text, #18181b); box-shadow: 0 30px 80px rgba(9,9,11,.25); overflow: auto; }
    .wn-dialog::backdrop { background: rgba(9,9,11,.4); backdrop-filter: blur(2px); }
    .wn-head { padding: 1.5rem 1.6rem .5rem; }
    .wn-eyebrow { display: inline-flex; align-items: center; gap: .45rem; color: var(--text-muted, #71717a); font-size: .78rem; font-weight: 500; }
    .wn-eyebrow::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: var(--orange, #D4882A); }
    .wn-head h2 { margin: .35rem 0 0; font-size: 1.6rem; font-weight: 600; letter-spacing: -.02em; }
    .wn-head h2 em { font-family: var(--font-display, Georgia, serif); font-weight: 400; }
    .wn-list { display: grid; gap: .75rem; margin: 0; padding: 1rem 1.6rem 1.25rem; list-style: none; }
    .wn-list li { display: grid; grid-template-columns: 1.6rem 1fr; gap: .2rem .6rem; }
    .wn-list b { grid-column: 2; grid-row: 1; font-size: .95rem; font-weight: 600; }
    .wn-list span:last-child { grid-column: 2; grid-row: 2; color: #52525b; font-size: .88rem; line-height: 1.5; }
    .wn-num { grid-column: 1; grid-row: 1 / span 2; width: 1.6rem; height: 1.6rem; border-radius: 50%; background: var(--orange-tint, #F5EDE0); color: var(--orange-deeper, #a3611a); display: grid; place-items: center; font-size: .75rem; font-weight: 700; }
    .wn-foot { display: flex; justify-content: flex-end; padding: 1rem 1.6rem 1.4rem; border-top: 1px solid var(--border, #e4e4e7); background: #fafafa; }
    .wn-foot button { border: 0; border-radius: 10px; padding: .7rem 1.3rem; background: var(--text, #18181b); color: #fff; font: inherit; font-weight: 500; cursor: pointer; }`;
  document.head.appendChild(style);

  const dialog = document.createElement('dialog');
  dialog.className = 'wn-dialog';
  dialog.setAttribute('aria-labelledby', 'wn-title');
  dialog.innerHTML =
    '<div class="wn-head"><span class="wn-eyebrow">New on Avine</span><h2 id="wn-title">What’s <em>new</em></h2></div>' +
    '<ul class="wn-list">' + ITEMS.map(([title, text], i) =>
      '<li><span class="wn-num">' + (i + 1) + '</span><b></b><span></span></li>').join('') + '</ul>' +
    '<div class="wn-foot"><button type="button">Got it</button></div>';
  dialog.querySelectorAll('.wn-list li').forEach((li, i) => {
    li.querySelector('b').textContent = ITEMS[i][0];
    li.querySelector('span:last-child').textContent = ITEMS[i][1];
  });
  const done = () => {
    const at = new Date().toISOString();
    try { localStorage.setItem(KEY, at); } catch {}
    supabase.auth.updateUser({ data: { [KEY]: at } }).catch(() => {});
  };
  dialog.querySelector('button').addEventListener('click', () => dialog.close());
  document.body.appendChild(dialog);
  dialog.showModal();
  if (!forced) done(); // counts as seen as soon as it appears, even if they refresh or leave
}
