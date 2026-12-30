// Runs away from the page: the playback clock, which browsers would slow down in the background, and the microphone reader.
let tick = 0, reader = null, on = false, ch = 'Both';
onmessage = async e => {
  const d = e.data;
  if ('tick' in d) { clearInterval(tick); if (d.tick) tick = setInterval(() => postMessage({ tick: 1 }), d.tick); }
  if (d.ch) ch = d.ch;
  if ('on' in d) { on = d.on; if (!on) postMessage({ done: 1 }); }
  if (d.mic) {
    const r = reader = d.mic.getReader();
    try {
      for (;;) {
        const { value: a, done } = await r.read(); if (done || !a) break;
        if (on && r === reader) {
          const n = a.numberOfFrames, get = i => { const x = new Float32Array(n); a.copyTo(x, { planeIndex: i, format: 'f32-planar' }); return x; }, two = a.numberOfChannels > 1, x = get(ch === 'Right' && two ? 1 : 0);
          if (ch === 'Both' && two) { const y = get(1); for (let i = 0; i < n; i++) x[i] = (x[i] + y[i]) / 2; }
          postMessage({ x, sr: a.sampleRate, t: a.timestamp / 1e6 }, [x.buffer]);
        }
        a.close();
      }
    } catch { }
  }
  if (d.end && reader) { const r = reader; reader = null; r.cancel().catch(() => { }); }
};
