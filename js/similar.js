// "Is this already in the Question Bank?" suggestions for the Add question form.
// Runs in the browser on the questions already loaded: no AI, nothing sent anywhere.
//
// Each question becomes a set of weighted words (rare words like "WACC" count for
// more than common ones like "company"), and questions are compared by how much
// of that weight they share (cosine similarity).

const STOP = new Set(('a an and are as at be been being but by can could did do does doing for from had has have ' +
  'how i if in into is it its me my of on or our should so than that the their them then there these they this ' +
  'to us was we were what when where which who why will with would you your yours about tell walk through explain ' +
  'describe give example time one two would let talk know think mean please also just thru through ' +
  'work works worked quick quickly briefly').split(' '));

// Common banking spellings that mean the same thing.
const SAME = {
  ev: 'enterprisevalue', 'enterprise-value': 'enterprisevalue', tev: 'enterprisevalue',
  dcf: 'dcf', 'discounted': 'dcf', lbo: 'lbo', leveraged: 'lbo', buyout: 'lbo',
  'm&a': 'mna', mergers: 'mna', merger: 'mna', acquisitions: 'mna', acquisition: 'mna',
  'p/e': 'pe', 'pe': 'pe', irr: 'irr', wacc: 'wacc', capm: 'capm', fcf: 'fcf', ufcf: 'fcf', lfcf: 'fcf',
  'free': 'free', 'statements': 'statement', 'financials': 'statement', ebitda: 'ebitda', ebit: 'ebit',
  'd&a': 'depreciation', depreciation: 'depreciation', amortization: 'depreciation',
  working: 'working', ib: 'banking', investment: 'investment', banker: 'banking', bankers: 'banking', bank: 'banking'
};

function stem(word) {
  if (SAME[word]) return SAME[word];
  if (word.length > 5 && word.endsWith('ies')) return word.slice(0, -3) + 'y';
  if (word.length > 5 && word.endsWith('ing')) return word.slice(0, -3);
  if (word.length > 4 && word.endsWith('ed')) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

export function words(text) {
  return String(text || '').toLowerCase()
    .replace(/[’']/g, '')
    .match(/[a-z0-9]+(?:[&/-][a-z0-9]+)*/g)?.map(w => SAME[w] || w)
    .flatMap(w => SAME[w] ? [SAME[w]] : w.split(/[-/]/))
    .filter(w => w.length > 1 && !STOP.has(w))
    .map(stem)
    .filter(w => !STOP.has(w)) || [];
}

// Words plus each pair of neighbouring words, so "enterprise value" counts as a phrase.
function terms(text) {
  const list = words(text);
  const pairs = [];
  for (let i = 1; i < list.length; i++) pairs.push(list[i - 1] + '_' + list[i]);
  return list.concat(pairs);
}

function vector(tokens, idf, knownOnly) {
  const counts = new Map();
  tokens.forEach(t => {
    if (knownOnly && !idf.has(t)) return; // words no question uses can't match anything
    counts.set(t, (counts.get(t) || 0) + 1);
  });
  const vec = new Map();
  let norm = 0;
  counts.forEach((n, t) => {
    const w = (1 + Math.log(n)) * (idf.get(t) || idf.unknown) * (t.includes('_') ? 0.5 : 1);
    vec.set(t, w);
    norm += w * w;
  });
  return { vec, norm: Math.sqrt(norm) || 1 };
}

// Build once from the loaded questions; returns find(text, limit) -> [{ question, score }].
export function buildIndex(questions) {
  const docs = questions.map(q => terms(q.question));
  const df = new Map();
  docs.forEach(tokens => new Set(tokens).forEach(t => df.set(t, (df.get(t) || 0) + 1)));
  const idf = new Map();
  df.forEach((n, t) => idf.set(t, Math.log((questions.length + 1) / (n + 0.5))));
  idf.unknown = Math.log(questions.length + 1);
  const vectors = docs.map(tokens => vector(tokens, idf));

  return function find(text, limit = 3, minScore = 0.42) {
    const tokens = terms(text);
    if (!tokens.length) return [];
    const query = vector(tokens, idf, true);
    if (!query.vec.size) return [];
    // If much of the question is words no saved question uses ("podcast"), it's probably new: lower the score.
    const coverage = Math.sqrt(query.norm / vector(tokens, idf, false).norm);
    const results = [];
    vectors.forEach((doc, i) => {
      let dot = 0;
      query.vec.forEach((w, t) => { const d = doc.vec.get(t); if (d) dot += w * d; });
      const score = coverage * dot / (query.norm * doc.norm);
      if (score >= minScore) results.push({ question: questions[i], score });
    });
    return results.sort((a, b) => b.score - a.score).slice(0, limit);
  };
}
