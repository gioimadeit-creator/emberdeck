// Emberdeck's playback system. It picks how much sound to prepare ahead, keeps time away from the page,
// watches for dropouts, and handles Bluetooth headphones, which need a bigger buffer and a separate microphone.
export const LEVELS = [['Fastest', 'interactive'], ['Fast', .03], ['Balanced', .06], ['Steady', .12], ['Steadiest', .25]];
const BT = /bluetooth|hands-?free|\bhfp\b|\bag audio\b|airpod|\bbuds\b|earbuds|galaxy buds|\bbeats\b|\bwh-|\bwf-|quietcomfort|\bbose\b|\bjabra\b|\bjbl\b|soundcore|\btws\b|wireless head/i, NOTMIC = /stereo mix|what u hear|line in|virtual|loopback|monitor of/i;
const clean = l => (l || '').replace(/^(Default|Communications) - /, '').replace(/ \(Bluetooth\)$/, '');
export const wirelessName = l => BT.test(l || '');

export const player = {
  mode: 'auto', bt: 'auto', out: '', level: 0, raised: {}, air: {}, heavy: 0, mics: [], outs: [], drops: 0, onstep: () => { }, ontick: () => { }, onroute: () => { },
  // ---- devices ----
  async look() {
    let ds = []; try { ds = await navigator.mediaDevices.enumerateDevices(); } catch { }
    this.mics = ds.filter(d => d.kind === 'audioinput'); this.outs = ds.filter(d => d.kind === 'audiooutput'); return this;
  },
  outLabel() { const o = this.outs.find(d => d.deviceId === (this.out || 'default')) || this.outs[0]; return clean(o?.label); },
  // Phones do not list what they play through, but a Bluetooth headset shows up among the microphones.
  wireless(ctx) {
    if (this.bt !== 'auto') return this.bt === 'on';
    const o = this.outs.find(d => d.deviceId === (this.out || 'default')) || this.outs[0]; if (o?.label) return wirelessName(o.label);
    return this.mics.some(d => wirelessName(d.label)) || (ctx?.outputLatency || 0) > .13;
  },
  // Using a headset's own microphone drops its sound to phone-call quality. Take another one when there is one.
  chooseMic(want) {
    if (want) { const d = this.mics.find(m => m.deviceId === want); return { id: want, name: clean(d?.label), wireless: wirelessName(d?.label) }; }
    const def = this.mics.find(m => m.deviceId === 'default') || this.mics.find(m => wirelessName(m.label)) || this.mics[0]; /* iPhones name no default, and take the headset when there is one */ if (!def?.label || !wirelessName(def.label)) return { id: '', name: clean(def?.label), wireless: false };
    const other = this.mics.find(m => m.deviceId !== 'default' && m.deviceId !== 'communications' && m.label && !wirelessName(m.label) && !NOTMIC.test(m.label));
    return other ? { id: other.deviceId, name: clean(other.label), wireless: false, swapped: true } : { id: '', name: clean(def.label), wireless: true };
  },
  // ---- buffer ----
  key() { return this.outLabel() || 'any'; },
  // A browser may hide what you listen with. Then it could be Bluetooth, so the buffer is never the smallest one.
  want(ctx) { if (this.mode !== 'auto') return +this.mode; return Math.min(4, Math.max(this.wireless(ctx) || !this.outs.some(o => o.label) ? 1 : 0, this.heavy, this.raised[this.key()] || 0)); },
  open() { this.level = this.want(); const c = new AudioContext({ latencyHint: LEVELS[this.level][1], sampleRate: 48000 }); if (this.out && c.setSinkId) c.setSinkId(this.out).catch(() => { this.out = ''; }); this.reset(); return c; },
  // Windows often leaves out the time the radio link itself takes. This is a usual value; Measure replaces it.
  radio(ctx) { const a = this.air[this.key()]; if (a != null && this.wireless(ctx)) return a; return this.wireless(ctx) && (ctx.outputLatency || 0) < .1 && !/iPhone|iPad|Mac/.test(navigator.userAgent) ? .15 : 0; },
  // ---- steady clock ----
  // The browser's clock moves in jumps as big as the buffer. The highest recent offset gives a smooth one.
  reset() { this.offs = []; this.mark = null; this.slow = 0; },
  now(ctx) {
    const p = performance.now() / 1000, d = ctx.currentTime - p, o = this.offs; while (o.length && o[0].p < p - .8) o.shift(); while (o.length && o[o.length - 1].d <= d) o.pop(); o.push({ p, d });
    return p + o[0].d;
  },
  // ---- dropout watch ----
  // While playing: has the sound clock fallen behind real time, or did the browser count gaps?
  watch(ctx) {
    const p = performance.now() / 1000, c = ctx.currentTime, st = ctx.playbackStats || ctx.playoutStats, gaps = st ? (st.underrunEvents ?? st.fallbackFramesEvents ?? 0) : 0, m = this.mark;
    if (!m || ctx.state !== 'running') { this.mark = { p, c, gaps }; return false; } if (p - m.p < 1) return false;
    const lost = (p - m.p) - (c - m.c), bad = (p - m.p < 6 && lost > .05 + (ctx.baseLatency || 0) * 1.5) || gaps - m.gaps > 1; this.mark = { p, c, gaps }; if (bad) this.drops++; this.slow = bad ? this.slow + 1 : Math.max(0, this.slow - .25);
    return this.slow >= 2;
  },
  raise() { if (this.mode !== 'auto' || this.level >= 4) return false; this.raised[this.key()] = this.level + 1; this.slow = 0; return true; },
  // ---- helper thread ----
  start(ms) { this.w.postMessage({ tick: ms }); }, stop() { this.w.postMessage({ tick: 0 }); },
};
try { player.w = new Worker('js/sound-worker.js'); } catch { }
if (!player.w) { let t; player.w = { postMessage(d) { if ('tick' in d) { clearInterval(t); if (d.tick) t = setInterval(() => player.ontick(), d.tick); } } }; }
player.w.onmessage = e => { if (e.data.tick) player.ontick(); else player.take?.data(e.data); };

// ---- recorder ----
// Reads the microphone directly instead of through playback, so a playback hiccup cannot damage the take.
export class Take {
  static can(stream) { return !!(window.MediaStreamTrackProcessor && stream?.getAudioTracks().length); }
  constructor(stream, ch) { this.parts = []; this.track = stream.getAudioTracks()[0].clone(); const p = new MediaStreamTrackProcessor({ track: this.track, maxBufferSize: 200 }); player.take = this; player.w.postMessage({ mic: p.readable, ch }, [p.readable]); }
  data(d) { if (d.done) this.fin?.(); else if (d.x) { if (!this.parts.length) this.first = performance.now(); this.parts.push(d); } }
  start(ctx) { this.parts = []; this.c0 = null; this.ctx = ctx; player.w.postMessage({ on: true }); }
  async stop() { await new Promise(r => { const t = setTimeout(r, 400); this.fin = () => { clearTimeout(t); r(); }; player.w.postMessage({ on: false }); }); return this.join(); }
  // Fills any real gap with silence, so everything after it stays in time.
  join() {
    const q = this.parts; if (!q.length) return null; const sr = q[0].sr, out = []; let at = 0, holes = 0; const t0 = q[0].t;
    for (const c of q) { const want = Math.round((c.t - t0) * sr); if (want - at > sr * .03) { out.push(new Float32Array(want - at)); holes += want - at; at = want; } out.push(c.x); at += c.x.length; }
    const x = new Float32Array(at); let o = 0; for (const c of out) { x.set(c, o); o += c.length; } return { x, sr, holes };
  }
  close() { player.w.postMessage({ end: true }); this.track.stop(); if (player.take === this) player.take = null; }
}
// Phone microphones are quiet when their call processing is off. This brings a voice up to a normal level, and holds back
// the few loudest peaks so nothing distorts. It never turns a take down. force: use this much gain (as a factor).
export function lift(x, sr, force) {
  const B = Math.round(sr * .05), r = []; for (let i = 0; i + B <= x.length; i += B) { let s = 0; for (let j = i; j < i + B; j++) s += x[j] * x[j]; r.push(Math.sqrt(s / B)); } if (!r.length) return { x, g: 1 };
  const q = [...r].sort((a, b) => a - b), loud = q[Math.floor(q.length * .95)], voice = q.filter(v => v > loud * .18), rms = Math.sqrt(voice.reduce((s, v) => s + v * v, 0) / (voice.length || 1));
  let g = force || (loud < 4e-4 ? 1 : Math.min(32, Math.max(1, .126 / rms))); if (g < 1.05) return { x, g: 1 }; // only noise, or loud enough already
  const top = .89, D = Math.max(1, Math.round(sr * .001)), n = Math.ceil(x.length / D), a = new Float32Array(n); let peak = 0; for (let k = 0; k < n; k++) { let m = 0; for (let i = k * D, e = Math.min(x.length, i + D); i < e; i++) { const v = Math.abs(x[i]); if (v > m) m = v; } a[k] = m * g; if (a[k] > peak) peak = a[k]; }
  const down = force ? 1 : Math.min(g, Math.max(1, peak / (top * 2.5))); g /= down; const y = new Float32Array(x.length); // at most 8 dB of peak control
  const c = new Float32Array(n); for (let k = 0; k < n; k++) c[k] = Math.min(1, top / (a[k] / down + 1e-9)); for (let k = n - 2; k >= 0; k--) c[k] = Math.min(c[k], c[k + 1] + .12); for (let k = 1; k < n; k++) c[k] = Math.min(c[k], c[k - 1] + .012);
  for (let k = 0; k < n; k++) { const u = Math.min(c[k], c[k - 1] ?? 1), v = Math.min(c[k], c[k + 1] ?? 1); for (let i = 0, o = k * D; i < D && o < x.length; i++, o++) y[o] = Math.max(-.99, Math.min(.99, x[o] * g * (u + (v - u) * i / D))); } return { x: y, g };
}
export function resample(x, k) { // k = new samples per old sample
  if (Math.abs(k - 1) < 1e-7) return x; const n = Math.floor(x.length * k), o = new Float32Array(n);
  for (let i = 0; i < n; i++) { const p = i / k, j = Math.floor(p), f = p - j, a = x[j - 1] || 0, b = x[j] || 0, c = x[j + 1] || 0, d = x[j + 2] || 0; o[i] = b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))); }
  return o;
}
// Finds where the clean take sits on the song's own timeline, by matching it with what playback heard of the mic.
// Returns the clean take trimmed and sped to fit, or null when there is nothing sure enough to match.
export function fit(clean, ref, sr, span = .6) {
  const D = 8, dec = x => { const o = new Float32Array(Math.floor(x.length / D)); for (let i = 0; i < o.length; i++) { let s = 0; for (let j = 0; j < D; j++) s += x[i * D + j]; o[i] = s / D; } return o; };
  const a = dec(clean), b = dec(ref), W = Math.round(sr * .25 / D), R = Math.round(sr * span / D), wins = [], parts = Math.min(10, Math.max(1, Math.floor(b.length / W / 1.5))), sec = b.length / parts;
  for (let k = 0; k < parts; k++) { let best = 0, at = -1; for (let i = Math.floor(k * sec); i + W < (k + 1) * sec; i += W >> 2) { let e = 0; for (let j = 0; j < W; j++) e += b[i + j] ** 2; if (e > best) { best = e; at = i; } } if (at >= 0 && best / W > 1e-7) wins.push(at); }
  const score = (x, y, i, j, n) => { let s = 0, e = 1e-12, f = 1e-12; for (let k = 0; k < n; k++) { const u = x[i + k] || 0, v = y[j + k]; s += u * v; e += u * u; f += v * v; } return s / Math.sqrt(e * f); };
  const hits = []; for (const j of wins) { let q = 0, off = 0; for (let z = 0; z <= 2 * R; z++) { const d = z & 1 ? (z + 1) >> 1 : -(z >> 1); /* nearest first, so a steady note does not match a later copy of itself */ if (j + d < 0 || j + d + W > a.length) continue; const v = score(a, b, j + d, j, W); if (v > q * 1.004) { q = v; off = d; } } if (q < .6) continue; let fq = 0, fo = 0; const n = W * D; for (let d = off * D - D; d <= off * D + D; d++) { const v = score(clean, ref, j * D + d, j * D, n); if (v > fq) { fq = v; fo = d; } } if (fq > .7) hits.push({ j: j * D, o: fo, q: fq }); }
  if (!hits.length) return null; const mid = [...hits].sort((x, y) => x.o - y.o)[hits.length >> 1].o; let k = 0, c = mid;
  const near = hits.filter(h => Math.abs(h.o - mid) < sr * .05); if (near.length < hits.length * .6) return null; // a steady tone can match in several places
  if (near.length >= 3) { const mx = near.reduce((s, h) => s + h.j, 0) / near.length, my = near.reduce((s, h) => s + h.o, 0) / near.length, sxx = near.reduce((s, h) => s + (h.j - mx) ** 2, 0), sl = near.reduce((s, h) => s + (h.j - mx) * (h.o - my), 0) / sxx, res = Math.max(...near.map(h => Math.abs(h.o - my - sl * (h.j - mx)))); if (res < sr * .003 && Math.abs(sl) * ref.length > sr * .004 && Math.abs(sl) < .01) { k = sl; c = my - sl * mx; } }
  const o = Math.round(c), x = o >= 0 ? clean.subarray(Math.min(o, clean.length)) : (() => { const z = new Float32Array(clean.length - o); z.set(ref.subarray(0, -o)); z.set(clean, -o); return z; })(); // the reader starts a moment later, so the first bit comes from the playback side
  return { x: k ? resample(x, 1 / (1 + k)) : x.slice(), offset: o, drift: k };
}
