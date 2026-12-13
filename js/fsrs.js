// Spaced repetition for the Question Bank (Review mode).
// FSRS-5, the scheduler Anki uses, with Anki-style learning steps.
// Formulas and default weights: https://github.com/open-spaced-repetition/fsrs4anki/wiki/The-Algorithm
//
// A card's progress: { state, stability, difficulty, due, last_review, reps, lapses }
//   state 0 = new, 1 = learning, 2 = review, 3 = relearning
// Ratings: 1 = Again, 2 = Hard, 3 = Good, 4 = Easy

const W = [0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192,
  1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621];
const DECAY = -0.5;
const FACTOR = 19 / 81;
const RETENTION = 0.9; // aim to remember 90% of cards when they come back
const MAX_DAYS = 365;
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

export const NEW = 0, LEARNING = 1, REVIEW = 2, RELEARNING = 3;
export const AGAIN = 1, HARD = 2, GOOD = 3, EASY = 4;

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

function retrievability(elapsedDays, stability) {
  return Math.pow(1 + FACTOR * elapsedDays / stability, DECAY);
}

function initialDifficulty(rating) {
  return clamp(W[4] - Math.exp(W[5] * (rating - 1)) + 1, 1, 10);
}

function nextDifficulty(difficulty, rating) {
  const change = -W[6] * (rating - 3);
  const damped = difficulty + change * (10 - difficulty) / 9;
  return clamp(W[7] * initialDifficulty(EASY) + (1 - W[7]) * damped, 1, 10);
}

function recallStability(difficulty, stability, recall, rating) {
  const hardPenalty = rating === HARD ? W[15] : 1;
  const easyBonus = rating === EASY ? W[16] : 1;
  return stability * (Math.exp(W[8]) * (11 - difficulty) * Math.pow(stability, -W[9]) *
    (Math.exp(W[10] * (1 - recall)) - 1) * hardPenalty * easyBonus + 1);
}

function forgetStability(difficulty, stability, recall) {
  const next = W[11] * Math.pow(difficulty, -W[12]) * (Math.pow(stability + 1, W[13]) - 1) *
    Math.exp(W[14] * (1 - recall));
  return Math.min(next, stability);
}

function sameDayStability(stability, rating) {
  return stability * Math.exp(W[17] * (rating - 3 + W[18]));
}

function intervalDays(stability) {
  const days = stability / FACTOR * (Math.pow(RETENTION, 1 / DECAY) - 1);
  return clamp(Math.round(days), 1, MAX_DAYS);
}

export function emptyCard(now = new Date()) {
  return { state: NEW, stability: 0, difficulty: 0, due: now.toISOString(), last_review: null, reps: 0, lapses: 0 };
}

// Returns the next progress for each of the 4 ratings: { 1: card, 2: card, 3: card, 4: card }.
export function schedule(card, now = new Date()) {
  const state = card.state ?? NEW;
  const elapsed = card.last_review ? Math.max(0, (now - new Date(card.last_review)) / DAY) : 0;
  const memory = {};

  for (const rating of [AGAIN, HARD, GOOD, EASY]) {
    let stability, difficulty;
    if (state === NEW) {
      stability = W[rating - 1];
      difficulty = initialDifficulty(rating);
    } else if (elapsed < 1) {
      stability = sameDayStability(card.stability, rating);
      difficulty = nextDifficulty(card.difficulty, rating);
    } else {
      const recall = retrievability(elapsed, card.stability);
      difficulty = nextDifficulty(card.difficulty, rating);
      stability = rating === AGAIN
        ? forgetStability(card.difficulty, card.stability, recall)
        : recallStability(card.difficulty, card.stability, recall, rating);
    }
    memory[rating] = { stability: Math.max(stability, 0.01), difficulty };
  }

  const base = { last_review: now.toISOString(), reps: (card.reps || 0) + 1, lapses: card.lapses || 0 };
  const inMinutes = minutes => new Date(now.getTime() + minutes * MINUTE).toISOString();
  const inDays = days => new Date(now.getTime() + days * DAY).toISOString();
  const result = {};

  if (state === REVIEW) {
    // Hard < Good < Easy, each at least a day.
    let hard = intervalDays(memory[HARD].stability);
    let good = intervalDays(memory[GOOD].stability);
    let easy = intervalDays(memory[EASY].stability);
    hard = Math.min(hard, good);
    good = Math.max(good, hard + 1);
    easy = Math.max(easy, good + 1);
    result[AGAIN] = { ...base, ...memory[AGAIN], state: RELEARNING, lapses: base.lapses + 1, due: inMinutes(10) };
    result[HARD] = { ...base, ...memory[HARD], state: REVIEW, due: inDays(hard) };
    result[GOOD] = { ...base, ...memory[GOOD], state: REVIEW, due: inDays(good) };
    result[EASY] = { ...base, ...memory[EASY], state: REVIEW, due: inDays(easy) };
    return result;
  }

  // New, learning, or relearning: short steps in minutes, then graduate to days.
  const learningState = state === NEW ? LEARNING : state;
  let good = intervalDays(memory[GOOD].stability);
  let easy = Math.max(intervalDays(memory[EASY].stability), good + 1);
  result[AGAIN] = { ...base, ...memory[AGAIN], state: learningState, due: inMinutes(1) };
  result[HARD] = { ...base, ...memory[HARD], state: learningState, due: inMinutes(state === NEW ? 6 : 10) };
  result[GOOD] = state === NEW
    ? { ...base, ...memory[GOOD], state: LEARNING, due: inMinutes(10) }
    : { ...base, ...memory[GOOD], state: REVIEW, due: inDays(good) };
  result[EASY] = { ...base, ...memory[EASY], state: REVIEW, due: inDays(easy) };
  return result;
}

// Short label for when a card would come back: "1m", "10m", "3d", "2mo".
export function formatWait(due, now = new Date()) {
  const ms = new Date(due) - now;
  const minutes = Math.round(ms / MINUTE);
  if (minutes < 60) return Math.max(1, minutes) + 'm';
  const hours = Math.round(ms / (60 * MINUTE));
  if (hours < 24) return hours + 'h';
  const days = Math.round(ms / DAY);
  if (days < 31) return days + 'd';
  const months = Math.round(days / 30.4);
  if (months < 12) return months + 'mo';
  return (days / 365).toFixed(1).replace(/\.0$/, '') + 'y';
}
