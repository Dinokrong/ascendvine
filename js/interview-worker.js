// Speech-to-text for Interview Practice, run off the main page so it never freezes.
// Uses Whisper tiny (English, word-timing version) through Transformers.js (Apache-2.0); the model is MIT licensed.
// Audio arrives as numbers from the page and never leaves this browser; only the model files are downloaded
// (about 40 MB the first time, then reused from the browser's cache).
const LIB = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';
const MODEL = 'onnx-community/whisper-tiny.en_timestamped';
const RATE = 16000;

let ready = null;

function load() {
  if (!ready) {
    ready = (async () => {
      const { pipeline, env } = await import(LIB);
      env.allowLocalModels = false;
      const seen = {};
      const asr = await pipeline('automatic-speech-recognition', MODEL, {
        dtype: 'q8',
        device: 'wasm',
        progress_callback: (p) => {
          if (p.status !== 'progress' || !p.total) return;
          seen[p.file] = [p.loaded, p.total];
          let loaded = 0, total = 0;
          for (const [l, t] of Object.values(seen)) { loaded += l; total += t; }
          postMessage({ type: 'progress', loaded, total });
        }
      });
      postMessage({ type: 'ready' });
      return asr;
    })().catch((error) => { ready = null; throw error; });
  }
  return ready;
}

// Whisper tidies speech and usually leaves out "um"/"uh". We find them from the sound itself:
// a stretch of steady, voiced sound (a held vowel, not a breath or an "s") between two words
// that the transcriber didn't turn into a word is very likely a filler.
function findHesitations(audio, words) {
  const F = 320; // 20 ms frames
  const n = Math.floor(audio.length / F);
  const rms = new Float32Array(n), zcr = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    let e = 0, z = 0, prev = audio[f * F];
    for (let i = f * F; i < (f + 1) * F; i++) {
      const v = audio[i]; e += v * v;
      if ((v >= 0) !== (prev >= 0)) z++;
      prev = v;
    }
    rms[f] = Math.sqrt(e / F); zcr[f] = z / F;
  }
  const inWords = [];
  for (const w of words) for (let f = Math.floor(w.s * 50); f < Math.min(n, Math.ceil(w.e * 50)); f++) inWords.push(rms[f]);
  if (!inWords.length) return [];
  inWords.sort((a, b) => a - b);
  const speech = inWords[Math.floor(inWords.length / 2)];
  const thr = Math.max(0.006, speech * 0.3);
  const voiced = (f) => rms[f] > thr && zcr[f] < 0.12;
  const found = [];
  for (let k = 0; k + 1 < words.length; k++) {
    const a = Math.ceil(words[k].e * 50) + 2, b = Math.floor(words[k + 1].s * 50) - 2; // small margin around words
    if (b - a < 12) continue; // gap shorter than ~0.25 s
    let run = 0, best = 0, bestEnd = 0;
    for (let f = a; f <= b && f < n; f++) {
      run = voiced(f) ? run + 1 : 0;
      if (run > best) { best = run; bestEnd = f; }
    }
    if (best >= 12) found.push({ w: 'uh', s: (bestEnd - best + 1) / 50, e: (bestEnd + 1) / 50, inferred: true });
  }
  return found;
}

onmessage = async (event) => {
  const { type, id, audio } = event.data || {};
  try {
    if (type === 'load') { await load(); return; }
    if (type === 'transcribe') {
      const asr = await load();
      const out = await asr(audio, { return_timestamps: 'word', chunk_length_s: 30, stride_length_s: 5 });
      let words = ((out && out.chunks) || [])
        .map((c) => ({ w: String(c.text || '').trim(), s: c.timestamp[0] ?? 0, e: c.timestamp[1] ?? (c.timestamp[0] ?? 0) + 0.3 }))
        .filter((x) => x.w);
      let extra = [];
      try { extra = findHesitations(audio, words); } catch { /* optional */ }
      words = words.concat(extra).sort((x, y) => x.s - y.s);
      postMessage({ type: 'result', id, words, text: words.map((x) => x.w).join(' ') });
    }
  } catch (error) {
    postMessage({ type: 'error', id, message: String((error && error.message) || error) });
  }
};
