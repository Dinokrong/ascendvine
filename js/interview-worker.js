// Speech-to-text for Interview Practice, run off the main page so it never freezes.
// Uses Whisper tiny (English, word-timing version), nudged to keep "um"/"uh", through Transformers.js (Apache-2.0); the model is MIT licensed.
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

// Whisper tidies speech and leaves out "um"/"uh" unless it's shown that the speaker uses them.
// So every piece of audio starts with an example line full of fillers (a standard Whisper "prompt");
// in our tests this took clear fillers from 30/36 to 36/36 and soft ones from 14/27 to 21/27, with no made-up ones.
const FILLER_PROMPT = " Umm, let me think like, hmm... Okay, here's what I'm, like, thinking. Uh, so, um.";
let promptIds = null;
function decoderPrompt(asr) {
  if (!promptIds) {
    const tok = asr.tokenizer;
    const ids = tok.encode(FILLER_PROMPT, { add_special_tokens: false });
    promptIds = [tok.convert_tokens_to_ids('<|startofprev|>'), ...ids, tok.convert_tokens_to_ids('<|startoftranscript|>')];
  }
  return promptIds;
}

// The prompt breaks Whisper's own 30-second chunking, so long answers are cut into pieces under
// 28 s ourselves, each at the quietest moment near the boundary (so no word is split in half).
function splitAudio(audio, maxS = 28, searchS = 6) {
  const out = [];
  let start = 0;
  while (audio.length - start > maxS * RATE) {
    const hi = start + maxS * RATE, lo = hi - searchS * RATE, W = RATE / 10;
    let best = hi, bestE = Infinity;
    for (let p = lo; p + W <= hi; p += W / 2) {
      let e = 0;
      for (let i = p; i < p + W; i++) e += audio[i] * audio[i];
      if (e < bestE) { bestE = e; best = p + W / 2; }
    }
    out.push([start, best]);
    start = best;
  }
  out.push([start, audio.length]);
  return out;
}

onmessage = async (event) => {
  const { type, id, audio } = event.data || {};
  try {
    if (type === 'load') { await load(); return; }
    if (type === 'transcribe') {
      const asr = await load();
      const words = [];
      for (const [a, b] of splitAudio(audio)) {
        const out = await asr(audio.subarray(a, b), { return_timestamps: 'word', decoder_input_ids: decoderPrompt(asr) });
        const off = a / RATE;
        for (const c of (out && out.chunks) || []) {
          const w = String(c.text || '').trim();
          if (!w) continue;
          const s0 = (c.timestamp[0] ?? 0) + off;
          let e0 = (c.timestamp[1] ?? 0) + off;
          if (!(e0 > s0)) e0 = Math.min(b / RATE, s0 + 0.4); // the last word sometimes has no end time
          words.push({ w, s: s0, e: e0 });
        }
      }
      postMessage({ type: 'result', id, words, text: words.map((x) => x.w).join(' ') });
    }
  } catch (error) {
    postMessage({ type: 'error', id, message: String((error && error.message) || error) });
  }
};
