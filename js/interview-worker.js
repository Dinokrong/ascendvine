// Speech-to-text for Interview Practice, run off the main page so it never freezes.
// Uses Whisper tiny (English) through Transformers.js (Apache-2.0); the model is MIT/Apache licensed.
// Audio arrives as numbers from the page and never leaves this browser; only the model files are downloaded
// (about 40 MB the first time, then reused from the browser's cache).
const LIB = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';
const MODEL = 'onnx-community/whisper-tiny.en';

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

onmessage = async (event) => {
  const { type, id, audio } = event.data || {};
  try {
    if (type === 'load') { await load(); return; }
    if (type === 'transcribe') {
      const asr = await load();
      const out = await asr(audio, { chunk_length_s: 30, stride_length_s: 5, return_timestamps: true });
      postMessage({ type: 'result', id, text: (out && out.text) || '', chunks: (out && out.chunks) || [] });
    }
  } catch (error) {
    postMessage({ type: 'error', id, message: String((error && error.message) || error) });
  }
};
