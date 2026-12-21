// Reports active study time (Question Bank and Videos) for the practice leaderboard.
// The page only says "still here and in use"; the database measures the time
// between reports and credits at most 120 seconds per report.
//
// Question Bank: time counts while the page is in front and was used in the last minute.
// Videos: the Drive player can't tell us if it's playing, so time counts only after they click
// into the player (pressing play), and stops when they click back on the page, open or close a
// video, or leave the tab. Every 30 minutes a "Still watching?" check pauses it until answered.
import { supabase } from './auth-client.js';

const HEARTBEAT_MS = 60000;
const IDLE_AFTER_MS = 60000;
const CHECK_MS = 30 * 60000;
const VIDEO_PAGE = /(^|\/)videos\.html$/.test(location.pathname);

let lastInteraction = Date.now();
let reporting = false;
let checkAt = 0;
let prompt = null;

function playerFocused() {
  const el = document.activeElement;
  return !!el && el.tagName === 'IFRAME' && el.isConnected;
}

function isActive() {
  if (document.visibilityState !== 'visible') return false;
  if (VIDEO_PAGE) return playerFocused() && !prompt;
  return Date.now() - lastInteraction < IDLE_AFTER_MS;
}

function beat(resume) {
  if (!supabase) return;
  supabase.rpc('record_practice_heartbeat', { resume }).then(({ error }) => {
    if (error) reporting = false;
  });
}

// Credit the time up to now, then pause.
function pause() {
  if (reporting) beat(false);
  reporting = false;
}

function tick() {
  if (VIDEO_PAGE && playerFocused() && !prompt && Date.now() >= checkAt) askStillWatching();
  if (isActive()) {
    // The first report after a pause only restarts the clock.
    beat(!reporting);
    reporting = true;
  } else {
    // Gone idle: stop without crediting the idle minute.
    reporting = false;
  }
}

function startWatching() {
  if (!reporting) checkAt = Date.now() + CHECK_MS;
  tick();
}

function askStillWatching() {
  const player = document.activeElement;
  pause();
  prompt = document.createElement('div');
  prompt.setAttribute('role', 'alertdialog');
  prompt.setAttribute('aria-label', 'Still watching?');
  prompt.style.cssText = 'position:fixed;right:20px;bottom:20px;z-index:1000;max-width:300px;padding:16px 18px;' +
    'background:#fff;border:1px solid var(--border,#e4e4e7);border-radius:14px;box-shadow:0 10px 30px rgba(0,0,0,.15);' +
    'font:inherit;color:var(--text,#18181b)';
  prompt.innerHTML = '<strong style="display:block;font-size:1rem;margin-bottom:4px">Still watching?</strong>' +
    '<span style="display:block;font-size:.85rem;color:var(--text-muted,#71717a);margin-bottom:12px">Your study time is paused until you confirm.</span>' +
    '<button type="button" style="border:0;border-radius:999px;padding:.5rem 1rem;background:var(--orange,#D4882A);color:#fff;font:inherit;font-weight:600;cursor:pointer">Yes, still watching</button>';
  prompt.querySelector('button').addEventListener('click', () => {
    prompt.remove();
    prompt = null;
    if (player && player.isConnected) {
      player.focus();
      checkAt = Date.now() + CHECK_MS;
      tick();
    }
  });
  document.body.appendChild(prompt);
}

function onInteraction() {
  lastInteraction = Date.now();
  if (!reporting) tick();
}

function onHide() {
  if (document.visibilityState === 'hidden') {
    pause();
  } else if (VIDEO_PAGE) {
    if (playerFocused()) startWatching();
  } else {
    onInteraction();
  }
}

if (!VIDEO_PAGE) {
  ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'].forEach(type =>
    window.addEventListener(type, onInteraction, { passive: true })
  );
} else {
  // Clicking into the player (to press play) moves focus into its frame: start the clock.
  window.addEventListener('blur', () => setTimeout(() => { if (playerFocused()) startWatching(); }, 0));
  // Clicking back on the page: stop.
  window.addEventListener('focus', () => { if (!playerFocused()) pause(); });
  // Opening another video or closing this one removes the player: stop.
  new MutationObserver(() => { if (reporting && !playerFocused()) pause(); })
    .observe(document.body, { childList: true, subtree: true });
}
document.addEventListener('visibilitychange', onHide);
window.setInterval(tick, HEARTBEAT_MS);
tick();
