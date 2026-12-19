// Speech-to-text for Interview Practice, run off the main page so it never freezes.
// Uses Whisper tiny (English) through Transformers.js (Apache-2.0); the model is MIT/Apache licensed.
// Audio arrives as numbers from the page and never leaves this browser; only the model files are downloaded
// (about 40 MB the first time, then reused from the browser's cache).
const LIB = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';
const MODEL = 'onnx-community/whisper-tiny.en';
const RATE = 16000;

// Whisper normally tidies speech up and drops "um"/"uh". Starting it off with a sample sentence that
// contains them (a "prompt") makes it write them out, so the filler-word count is closer to real.
const FILLER_PROMPT = 'Umm, so, uh, let me think. Like, I mean, you know, it’s, um, kind of like, uh, this.';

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

// Cut long recordings into pieces of at most 28 s, at the quietest moment, so no word is split in half.
function splitAtQuiet(a) {
  const max = 28 * RATE, win = 1600, out = [];
  let start = 0;
  while (a.length - start > max) {
    let best = start + max, bestEnergy = Infinity;
    for (let i = start + 18 * RATE; i + win <= start + max; i += win / 2) {
      let e = 0;
      for (let j = i; j < i + win; j++) e += a[j] * a[j];
      if (e < bestEnergy) { bestEnergy = e; best = i + win / 2; }
    }
    out.push(a.subarray(start, best));
    start = best;
  }
  out.push(a.subarray(start));
  return out;
}

const rms = (a) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * a[i]; return Math.sqrt(s / Math.max(1, a.length)); };

async function transcribeVerbatim(asr, audio) {
  const ids = asr.tokenizer.model.tokens_to_ids;
  const prev = ids.get('<|startofprev|>'), sot = ids.get('<|startoftranscript|>'), nots = ids.get('<|notimestamps|>');
  if (prev == null || sot == null || nots == null) throw new Error('prompt tokens missing');
  const promptIds = asr.tokenizer.encode(' ' + FILLER_PROMPT, { add_special_tokens: false });
  const start = [prev, ...promptIds, sot, nots];
  const parts = [];
  for (const piece of splitAtQuiet(audio)) {
    if (piece.length < RATE / 2 || rms(piece) < 0.003) continue; // skip silence (avoids made-up words)
    const { input_features } = await asr.processor(piece);
    const out = await asr.model.generate({ inputs: input_features, decoder_input_ids: start, max_new_tokens: 220, no_repeat_ngram_size: 4 });
    const seq = (out.sequences || out).tolist()[0].map(Number);
    const from = seq.lastIndexOf(nots);
    let text = asr.tokenizer.decode(seq.slice(from + 1), { skip_special_tokens: true }).trim();
    if (text && FILLER_PROMPT.toLowerCase().includes(text.toLowerCase())) text = ''; // echoed the prompt on near-silence
    if (text) parts.push(text);
  }
  return parts.join(' ');
}

onmessage = async (event) => {
  const { type, id, audio, plain } = event.data || {};
  try {
    if (type === 'load') { await load(); return; }
    if (type === 'transcribe') {
      const asr = await load();
      let text;
      try {
        if (plain) throw new Error('standard mode requested');
        text = await transcribeVerbatim(asr, audio);
      } catch {
        // Fall back to the standard mode (fewer fillers, but always works).
        const out = await asr(audio, { chunk_length_s: 30, stride_length_s: 5 });
        text = (out && out.text) || '';
      }
      postMessage({ type: 'result', id, text: text.trim() });
    }
  } catch (error) {
    postMessage({ type: 'error', id, message: String((error && error.message) || error) });
  }
};
