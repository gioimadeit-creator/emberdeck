// Pure signal processing. Shared by the page, the audio worklets and the worker.
export const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const SCALES = {
  Major: [0, 2, 4, 5, 7, 9, 11], Minor: [0, 2, 3, 5, 7, 8, 10], 'Harmonic minor': [0, 2, 3, 5, 7, 8, 11],
  'Major pentatonic': [0, 2, 4, 7, 9], 'Minor pentatonic': [0, 3, 5, 7, 10], Blues: [0, 3, 5, 6, 7, 10],
  Dorian: [0, 2, 3, 5, 7, 9, 10], Mixolydian: [0, 2, 4, 5, 7, 9, 10], Chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
};
export const noteName = m => NOTES[((Math.round(m) % 12) + 12) % 12] + (Math.floor(Math.round(m) / 12) - 1);
export const f2m = f => 69 + 12 * Math.log2(f / 440);
export const m2f = m => 440 * Math.pow(2, (m - 69) / 12);

export function nearestNote(midi, key, scale) {
  if (!scale || !scale.length) return Math.round(midi);
  let best = Math.round(midi), bd = 99;
  for (let n = Math.floor(midi) - 7; n <= midi + 7; n++) {
    if (!scale.includes((((n - key) % 12) + 12) % 12)) continue;
    const d = Math.abs(n - midi);
    if (d < bd) { bd = d; best = n; }
  }
  return best;
}
export function scaleStep(note, steps, key, scale) {
  if (!scale || !scale.length) return note + steps * 2;
  let n = note, left = Math.abs(steps); const dir = Math.sign(steps);
  while (left > 0) { n += dir; if (scale.includes((((n - key) % 12) + 12) % 12)) left--; }
  return n;
}

// Normalised square difference pitch detector
let nsdf = new Float32Array(0);
export function detectPitch(x, sr, fmin = 65, fmax = 1000) {
  const W = x.length, maxLag = Math.min(Math.ceil(sr / fmin), W >> 1), n = W - maxLag;
  if (nsdf.length < maxLag + 2) nsdf = new Float32Array(maxLag + 2);
  let e0 = 0; for (let i = 0; i < n; i++) e0 += x[i] * x[i];
  const rms = Math.sqrt(e0 / n);
  if (rms < 0.002) return { f: 0, c: 0, rms };
  let e1 = e0;
  nsdf[0] = 1;
  for (let t = 1; t <= maxLag; t++) {
    e1 += x[t + n - 1] * x[t + n - 1] - x[t - 1] * x[t - 1];
    let s = 0; for (let i = 0; i < n; i++) s += x[i] * x[i + t];
    nsdf[t] = 2 * s / (e0 + e1 + 1e-12);
  }
  const minLag = Math.max(2, Math.floor(sr / fmax));
  let t = 1; while (t < maxLag && nsdf[t] > 0) t++;
  const pk = []; let mx = 0;
  while (t < maxLag) {
    while (t < maxLag && nsdf[t] <= 0) t++;
    let bi = -1, bv = 0;
    while (t < maxLag && nsdf[t] > 0) { if (nsdf[t] > bv && t >= minLag) { bv = nsdf[t]; bi = t; } t++; }
    if (bi > 0 && bi < maxLag - 1) { pk.push(bi); if (bv > mx) mx = bv; }
  }
  for (const p of pk) if (nsdf[p] >= mx * 0.88) {
    const a = nsdf[p - 1], b = nsdf[p], c = nsdf[p + 1], den = a - 2 * b + c;
    const sh = den ? 0.5 * (a - c) / den : 0;
    return { f: sr / (p + Math.max(-1, Math.min(1, sh))), c: b, rms };
  }
  return { f: 0, c: 0, rms };
}

export class Ring {
  constructor(bits = 13) { this.b = new Float32Array(1 << bits); this.m = (1 << bits) - 1; this.w = 0; }
  push(v) { this.b[this.w & this.m] = v; this.w++; }
  at(p) {
    if (p < 1) return 0;
    const i = Math.floor(p), f = p - i, b = this.b, m = this.m;
    const y0 = b[(i - 1) & m], y1 = b[i & m], y2 = b[(i + 1) & m], y3 = b[(i + 2) & m];
    const c1 = .5 * (y2 - y0), c2 = y0 - 2.5 * y1 + 2 * y2 - .5 * y3, c3 = .5 * (y3 - y0) + 1.5 * (y1 - y2);
    return ((c3 * f + c2) * f + c1) * f + y1;
  }
}
// Pitch shifter for single voices: reads at a new speed and repeats or skips whole cycles.
export const SHIFT_MIN = 300;
export class Shifter {
  constructor() { this.r = -SHIFT_MIN - 100; this.o = 0; this.fade = 0; this.fl = 1; }
  next(ring, ratio, P) {
    this.r += ratio; this.o += ratio;
    const d = ring.w - this.r;
    if (this.fade <= 0) {
      let j = 0;
      if (d < SHIFT_MIN) j = -Math.max(1, Math.ceil((SHIFT_MIN - d) / P)) * P;
      else if (d > SHIFT_MIN + 1.5 * P + 64) j = Math.max(1, Math.floor((d - SHIFT_MIN - 32) / P)) * P;
      if (j) { this.o = this.r; this.r += j; this.fl = this.fade = Math.max(32, Math.min(256, P | 0)); }
    }
    let v = ring.at(this.r);
    if (this.fade > 0) { const g = this.fade / this.fl; v = v * (1 - g) + ring.at(this.o) * g; this.fade--; }
    return v;
  }
}

export const TUNE_MODES = {
  Classic: { harm: [] }, Gentle: { harm: [], minMs: 90, max: .8 }, Hard: { harm: [], ms: 0, str: 1 },
  Duet: { harm: [2] }, Stack: { harm: [2, 4, -7] }, 'Low double': { harm: ['-12'] }, 'High double': { harm: ['12'] }, Android: { harm: [], flat: true, ms: 0, str: 1 },
};
export class AutoTuner {
  constructor(sr, p) {
    this.sr = sr; this.ring = new Ring(); this.main = new Shifter(); this.h = [new Shifter(), new Shifter(), new Shifter()];
    this.hr = [1, 1, 1]; this.hg = 0; this.d = new Float32Array(1024); this.dw = 0; this.acc = 0; this.half = 0; this.cnt = 0;
    this.win = new Float32Array(1024); this.P = sr / 200; this.corr = 0; this.ratio = 1; this.target = null; this.midi = 0; this.heard = null; this.hold = 0; this.vp = 0; this.set(p || {});
  }
  set(p) {
    this.key = p.key || 0; this.scale = p.scale && p.scale.length ? p.scale : SCALES.Chromatic;
    this.mode = TUNE_MODES[p.mode] || TUNE_MODES.Classic;
    this.strength = this.mode.str ?? Math.min(this.mode.max ?? 1, p.strength ?? 1);
    this.ms = this.mode.ms ?? Math.max(this.mode.minMs || 0, p.speed ?? 20);
    // The big knob scales everything: less of it corrects less and more slowly. Songs from before it existed sound as they did.
    const soft = (1 - Math.max(0, Math.min(1, p.amt ?? 1))) ** 2; this.strength *= 1 - soft; this.ms += soft * 200;
    this.mix = p.mix ?? 1; this.harm = p.harm ?? .6; this.human = p.human || 0; this.vib = p.vib || 0; this.off = Math.round(p.shift || 0) + (p.fine || 0) / 100;
  }
  analyse() {
    const w = this.win, d = this.d; for (let i = 0; i < 1024; i++) w[i] = d[(this.dw + i) & 1023];
    const r = detectPitch(w, this.sr / 2), dt = 512 / this.sr * 1000;
    const voiced = r.f > 0 && r.c > .8 && r.rms > .004;
    if (voiced) {
      const m = f2m(r.f); this.midi = m; this.P = this.sr / r.f;
      let t = nearestNote(m, this.key, this.scale);
      if (this.target !== null && t !== this.target && Math.abs(m - this.target) - Math.abs(m - t) < .2) t = this.target;
      if (this.mode.flat) { t = 48 + this.key; while (t < m - 6) t += 12; while (t > m + 6) t -= 12; }
      this.hold = t === this.target ? this.hold + dt : 0; this.target = t; const ms = this.ms + (this.hold > 100 ? this.human * 250 : 0); // held notes keep their own movement
      const want = (t - m) * this.strength, a = ms <= 1 ? 1 : 1 - Math.exp(-dt / ms);
      this.corr += (want - this.corr) * a;
      this.mode.harm.forEach((s, i) => {
        const n = typeof s === 'string' ? t + +s : scaleStep(t, s, this.key, this.scale);
        this.hr[i] = Math.max(.4, Math.min(2.2, Math.pow(2, (n - m) / 12)));
      });
      this.hg += ((this.mode.harm.length ? 1 : 0) - this.hg) * .5;
    } else { this.corr *= .7; this.midi = 0; this.target = null; this.hold = 0; this.hg *= .6; }
    this.vp += dt * .0055 * 2 * Math.PI; const sh = this.corr + this.off + Math.sin(this.vp) * this.vib * .5 * Math.max(0, Math.min(1, (this.hold - 120) / 250));
    this.heard = voiced ? this.midi + sh : null; this.ratioT = Math.max(.4, Math.min(2.2, Math.pow(2, sh / 12)));
  }
  process(inp, out) {
    for (let i = 0; i < out.length; i++) {
      const x = inp ? inp[i] : 0; this.ring.push(x);
      this.acc += x; if (this.half ^= 1) { /* wait for the pair */ } else { this.d[this.dw & 1023] = this.acc * .5; this.dw++; this.acc = 0; }
      if (++this.cnt >= 512) { this.cnt = 0; this.analyse(); }
      this.ratio += ((this.ratioT || 1) - this.ratio) * .02;
      let y = this.main.next(this.ring, this.ratio, this.P);
      if (this.mix < 1) y = y * this.mix + this.ring.at(this.ring.w - SHIFT_MIN - this.P / 2) * (1 - this.mix);
      const n = this.mode.harm.length;
      for (let k = 0; k < n; k++) y += this.h[k].next(this.ring, this.hr[k], this.P) * this.hg * this.harm / Math.sqrt(n);
      out[i] = y;
    }
  }
}

// ---------- offline tools ----------
export function mono(chs) {
  if (chs.length === 1) return chs[0];
  const o = new Float32Array(chs[0].length); for (let i = 0; i < o.length; i++) o[i] = (chs[0][i] + chs[1][i]) * .5; return o;
}
export function resample(x, ratio) {
  const n = Math.max(1, Math.floor(x.length / ratio)), o = new Float32Array(n);
  for (let i = 0; i < n; i++) { const p = i * ratio, k = Math.floor(p), f = p - k; o[i] = (x[k] || 0) * (1 - f) + (x[k + 1] || 0) * f; }
  return o;
}
export function stretch(chs, sr, factor) {
  if (Math.abs(factor - 1) < 1e-4) return chs.map(c => c.slice());
  const L = Math.round(sr * .045) & ~1, H = L >> 1, S = Math.round(sr * .012), m = mono(chs), N = m.length, M = Math.round(N * factor);
  const out = chs.map(() => new Float32Array(M + L)), win = new Float32Array(L);
  for (let i = 0; i < L; i++) win[i] = .5 - .5 * Math.cos(2 * Math.PI * i / L);
  let prev = 0;
  for (let k = 0, op = 0; op < M; k++, op += H) {
    let pos = Math.round(op / factor);
    if (k) {
      const ref = prev + H; let best = -1e9, bp = pos;
      const score = p => { let s = 0, e = 1e-6; for (let i = 0; i < H; i += 4) { const a = m[ref + i] || 0, b = m[p + i] || 0; s += a * b; e += b * b; } return s / Math.sqrt(e); };
      for (let p = Math.max(0, pos - S); p <= pos + S; p += 6) { const s = score(p); if (s > best) { best = s; bp = p; } }
      const c = bp; for (let p = Math.max(0, c - 5); p <= c + 5; p++) { const s = score(p); if (s > best) { best = s; bp = p; } }
      pos = bp;
    }
    for (let c = 0; c < chs.length; c++) for (let i = 0; i < L; i++) out[c][op + i] += (chs[c][pos + i] || 0) * (k === 0 && i < H ? 1 : win[i]);
    prev = pos;
  }
  return out.map(o => o.slice(0, M));
}
export function pitchShift(chs, sr, semis) {
  const r = Math.pow(2, semis / 12), n = chs[0].length;
  return stretch(chs, sr, r).map(c => { const o = new Float32Array(n); o.set(resample(c, r).subarray(0, n)); return o; });
}
export function trackPitch(x, sr) {
  const hop = Math.round(sr * .01), D = Math.max(1, Math.round(sr / 24000)), W = 1024, w = new Float32Array(W), fr = [];
  for (let p = 0; p < x.length; p += hop) {
    const s = p - (W * D >> 1);
    for (let i = 0; i < W; i++) { let a = 0; for (let k = 0; k < D; k++) a += x[s + i * D + k] || 0; w[i] = a / D; }
    const r = detectPitch(w, sr / D); fr.push(r.f > 0 && r.c > .8 && r.rms > .004 ? f2m(r.f) : 0);
  }
  for (let i = 1; i < fr.length - 1; i++) if (fr[i] && fr[i - 1] && fr[i + 1]) fr[i] = [fr[i - 1], fr[i], fr[i + 1]].sort((a, b) => a - b)[1];
  return { hop: hop / sr, frames: fr };
}
const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
export function findNotes({ hop, frames }) {
  const out = []; let cur = [], st = 0, off = 0, gap = 0;
  const flush = e => { if (cur.length * hop >= .06) { const md = median(cur); out.push({ t0: st * hop, t1: e * hop, midi: md, target: md, flat: 0 }); } cur = []; off = 0; gap = 0; };
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    if (!f) { if (cur.length && ++gap >= 3) flush(i - gap + 1); continue; }
    gap = 0;
    if (!cur.length) { st = i; cur = [f]; continue; }
    if (Math.abs(f - median(cur.slice(-20))) > .7) { if (++off >= 4) { const e = i - off + 1; flush(e); st = e; cur = frames.slice(e, i + 1).filter(Boolean); } }
    else { off = 0; cur.push(f); }
  }
  if (cur.length) flush(frames.length);
  return out;
}
export function renderRetune(chs, sr, pitch, notes) {
  const { hop, frames } = pitch, n = chs[0].length, delay = SHIFT_MIN + 120;
  const ct = new Float32Array(frames.length);
  for (const q of notes) for (let i = Math.floor(q.t0 / hop); i < Math.min(frames.length, Math.ceil(q.t1 / hop)); i++)
    ct[i] = q.target - q.midi + (frames[i] ? q.flat * (q.midi - frames[i]) : 0);
  return chs.map(x => {
    const ring = new Ring(), sh = new Shifter(), o = new Float32Array(n); let P = sr / 200, r = 1;
    for (let i = 0; i < n + delay; i++) {
      ring.push(i < n ? x[i] : 0);
      const k = Math.max(0, Math.min(frames.length - 1, Math.round((i - delay / 2) / sr / hop)));
      if (frames[k]) P = sr / m2f(frames[k]);
      r += (Math.pow(2, ct[k] / 12) - r) * .01;
      const v = sh.next(ring, r, P); if (i >= delay) o[i - delay] = v;
    }
    return o;
  });
}

export function fft(re, im, inv) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (inv ? 2 : -2) * Math.PI / len, h = len >> 1;
    let tw = fft.c[(inv ? 1 : -1) * len];
    if (!tw) { tw = fft.c[(inv ? 1 : -1) * len] = [new Float32Array(h), new Float32Array(h)]; for (let i = 0; i < h; i++) { tw[0][i] = Math.cos(a * i); tw[1][i] = Math.sin(a * i); } }
    const [cr, ci] = tw;
    for (let i = 0; i < n; i += len) for (let k = 0; k < h; k++) {
      const p = i + k, q = p + h, xr = re[q] * cr[k] - im[q] * ci[k], xi = re[q] * ci[k] + im[q] * cr[k];
      re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi;
    }
  }
  if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
fft.c = {};
export function detectKey(x, sr) {
  const N = 8192, ch = new Float64Array(12), re = new Float32Array(N), im = new Float32Array(N), step = Math.max(N >> 1, Math.floor(x.length / 400));
  for (let p = 0; p + N <= Math.max(N, x.length); p += step) {
    for (let i = 0; i < N; i++) { re[i] = (x[p + i] || 0) * (.5 - .5 * Math.cos(2 * Math.PI * i / N)); im[i] = 0; }
    fft(re, im);
    for (let k = 2; k < N / 2; k++) { const f = k * sr / N; if (f < 80) continue; if (f > 2000) break; const pc = ((Math.round(f2m(f)) % 12) + 12) % 12; ch[pc] += Math.sqrt(re[k] * re[k] + im[k] * im[k]); }
  }
  const prof = { Major: [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], Minor: [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17] };
  let best = { s: -2, key: 0, scale: 'Major' }; const mean = a => a.reduce((s, v) => s + v, 0) / 12, mc = mean([...ch]);
  for (const sc in prof) for (let k = 0; k < 12; k++) {
    const mp = mean(prof[sc]); let a = 0, b = 0, c = 0;
    for (let i = 0; i < 12; i++) { const u = ch[(i + k) % 12] - mc, v = prof[sc][i] - mp; a += u * v; b += u * u; c += v * v; }
    const s = a / Math.sqrt(b * c + 1e-12); if (s > best.s) best = { s, key: k, scale: sc };
  }
  return best;
}

// Runs a masking function over the spectrum. mask(frame, mags) returns one gain array per output.
const FN = 2048, FH = 512;
function spectrum(chs) {
  const a = chs[0], b = chs[1] || chs[0], n = a.length, T = Math.ceil((n + FN) / FH), win = new Float32Array(FN);
  for (let i = 0; i < FN; i++) win[i] = Math.sqrt(.5 - .5 * Math.cos(2 * Math.PI * i / FN));
  const load = (t, re, im) => { const s = t * FH - FN + FH; for (let i = 0; i < FN; i++) { re[i] = (a[s + i] || 0) * win[i]; im[i] = (b[s + i] || 0) * win[i]; } fft(re, im); };
  return { n, T, win, load };
}
function synth(chs, outs, maskFn, progress) {
  const S = spectrum(chs), re = new Float32Array(FN), im = new Float32Array(FN), r2 = new Float32Array(FN), i2 = new Float32Array(FN);
  const res = Array.from({ length: outs }, () => chs.map(() => new Float32Array(S.n)));
  for (let t = 0; t < S.T; t++) {
    S.load(t, re, im); const ms = maskFn(t, re, im), s = t * FH - FN + FH;
    for (let o = 0; o < outs; o++) {
      const m = ms[o]; for (let k = 0; k < FN; k++) { const g = m[k <= FN / 2 ? k : FN - k]; r2[k] = re[k] * g; i2[k] = im[k] * g; }
      fft(r2, i2, true);
      for (let i = 0; i < FN; i++) { const p = s + i; if (p < 0 || p >= S.n) continue; res[o][0][p] += r2[i] * S.win[i] * .5; if (res[o][1]) res[o][1][p] += i2[i] * S.win[i] * .5; }
    }
    if (progress && t % 200 === 0) progress(t / S.T);
  }
  return res;
}
function magnitudes(chs) {
  const S = spectrum(chs), B = FN / 2 + 1, M = new Float32Array(S.T * B), re = new Float32Array(FN), im = new Float32Array(FN);
  for (let t = 0; t < S.T; t++) { S.load(t, re, im); for (let k = 0; k < B; k++) { const q = (FN - k) % FN; M[t * B + k] = Math.sqrt((re[k] * re[k] + im[k] * im[k] + re[q] * re[q] + im[q] * im[q]) / 2); } }
  return { M, B, T: S.T };
}
export function cleanVoice(chs, amount, progress) {
  const { M, B, T } = magnitudes(chs), noise = new Float32Array(B), g = new Float32Array(B).fill(1), st = Math.max(1, Math.floor(T / 600));
  for (let k = 0; k < B; k++) { const v = []; for (let t = 4; t < T - 4; t += st) v.push(M[t * B + k]); v.sort((a, b) => a - b); noise[k] = v[Math.floor(v.length * .15)] || 0; }
  const floor = 1 - .95 * amount, over = 1.5 + 2.5 * amount;
  return synth(chs, 1, t => { for (let k = 0; k < B; k++) { const m = M[t * B + k] + 1e-9, w = Math.max(floor, 1 - over * noise[k] / m); g[k] += (w - g[k]) * (w > g[k] ? .7 : .25); } return [g]; }, progress)[0];
}
export function splitStems(chs, sr, progress) {
  const { M, B, T } = magnitudes(chs), R = 6, a = new Float32Array(2 * R + 1), voc = new Float32Array(B), dr = new Float32Array(B), mu = new Float32Array(B), st = chs.length > 1;
  const med = n => { for (let i = 1; i < n; i++) { const v = a[i]; let j = i - 1; while (j >= 0 && a[j] > v) { a[j + 1] = a[j]; j--; } a[j + 1] = v; } return a[n >> 1]; };
  const out = synth(chs, 3, (t, re, im) => {
    for (let k = 0; k < B; k++) {
      let n = 0; for (let d = -R; d <= R; d++) { const u = t + d; if (u >= 0 && u < T) a[n++] = M[u * B + k]; } const H = med(n);
      n = 0; for (let d = -R; d <= R; d++) { const u = k + d; if (u >= 0 && u < B) a[n++] = M[t * B + u]; } const Pc = med(n);
      const p = Pc * Pc / (H * H + Pc * Pc + 1e-12), q = (FN - k) % FN, f = k * sr / FN;
      let c = 1;
      if (st) { // how centred this bin is
        const lr = (re[k] + re[q]) / 2, li = (im[k] - im[q]) / 2, rr = (im[k] + im[q]) / 2, ri = (re[q] - re[k]) / 2;
        c = Math.max(0, 2 * (lr * rr + li * ri) / (lr * lr + li * li + rr * rr + ri * ri + 1e-12)); c = c ** 6;
      }
      const band = f < 110 ? 0 : f < 170 ? (f - 110) / 60 : f > 9000 ? .3 : 1;
      dr[k] = p; voc[k] = (1 - p) * c * band; mu[k] = Math.max(0, 1 - dr[k] - voc[k]);
    }
    return [voc, dr, mu];
  }, progress);
  return { Vocals: out[0], Drums: out[1], Music: out[2] };
}

function biquad(x, b0, b1, b2, a1, a2) {
  const o = new Float32Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const y = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = y; o[i] = y; } return o;
}
export function loudness(chs, sr) {
  let peak = 0; const n = chs[0].length, bl = Math.round(sr * .4), hop = Math.round(sr * .1), pw = new Float64Array(Math.max(1, Math.floor((n - bl) / hop) + 1));
  for (const x of chs) {
    for (let i = 0; i < n; i++) { const a = Math.abs(x[i]); if (a > peak) peak = a; }
    let K = Math.tan(Math.PI * 1681.974 / sr), Q = .7071752, Vh = Math.pow(10, 3.99984 / 20), Vb = Math.pow(Vh, .4996667), a0 = 1 + K / Q + K * K;
    let y = biquad(x, (Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0);
    K = Math.tan(Math.PI * 38.13547 / sr); Q = .5003270; a0 = 1 + K / Q + K * K;
    y = biquad(y, 1, -2, 1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0);
    for (let b = 0; b < pw.length; b++) { let s = 0; for (let i = b * hop, e = Math.min(n, i + bl); i < e; i++) s += y[i] * y[i]; pw[b] += s / bl * (chs.length === 1 ? 2 : 1); }
  }
  const L = p => -.691 + 10 * Math.log10(p + 1e-15), avg = a => a.reduce((s, v) => s + v, 0) / (a.length || 1);
  let g = [...pw].filter(p => L(p) > -70); const r = L(avg(g)) - 10; g = g.filter(p => L(p) > r);
  return { lufs: g.length ? L(avg(g)) : -Infinity, peak: 20 * Math.log10(peak + 1e-9) };
}
export function encodeWav(chs, sr, bits = 16) {
  const n = chs[0].length, C = chs.length, by = bits / 8, dv = new DataView(new ArrayBuffer(44 + n * C * by)), s = (o, t) => { for (let i = 0; i < t.length; i++) dv.setUint8(o + i, t.charCodeAt(i)); };
  s(0, 'RIFF'); dv.setUint32(4, 36 + n * C * by, true); s(8, 'WAVEfmt '); dv.setUint32(16, 16, true); dv.setUint16(20, bits === 32 ? 3 : 1, true); dv.setUint16(22, C, true);
  dv.setUint32(24, sr, true); dv.setUint32(28, sr * C * by, true); dv.setUint16(32, C * by, true); dv.setUint16(34, bits, true); s(36, 'data'); dv.setUint32(40, n * C * by, true);
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < C; c++) {
    let v = chs[c][i];
    if (bits === 32) dv.setFloat32(o, v, true);
    else if (bits === 24) { v = Math.round(Math.max(-1, Math.min(1, v)) * 8388607); dv.setUint8(o, v & 255); dv.setUint8(o + 1, (v >> 8) & 255); dv.setUint8(o + 2, (v >> 16) & 255); }
    else dv.setInt16(o, Math.round(Math.max(-1, Math.min(1, v + (Math.random() - Math.random()) / 32768)) * 32767), true);
    o += by;
  }
  return dv.buffer;
}
