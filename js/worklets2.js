// Sound engines behind the newer effects.
const SR = sampleRate;
class Fx extends AudioWorkletProcessor {
  constructor(o) { super(); this.p = { mix: 1, ...o.processorOptions }; this.seed = 9; this.quiet = SR; this.port.onmessage = e => { if (e.data.beat) this.next = e.data.beat; else { this.p = { ...this.p, ...e.data }; this.ready?.(); } }; }
  rnd() { return (this.seed = this.seed * 16807 % 2147483647) / 2147483647; }
  // After twelve quiet seconds every echo inside is gone, so there is nothing left to work out.
  rest(a, b) { let on = false; for (const c of a) { for (let s = 0; s < c.length; s++) if (c[s] > 1e-7 || c[s] < -1e-7) { on = true; break; } if (on) break; } this.still = on ? 0 : (this.still || 0) + 128; if (this.still < SR * 12) return false; for (const c of b) c.fill(0); return true; }
  heard(a) { if (a.length) { let m = 0; for (const v of a[0]) { const q = v < 0 ? -v : v; if (q > m) m = q; } if (m > 1e-4) this.quiet = 0; } this.quiet += 128; } // noise effects stay silent when nothing plays
}
const ring = s => [new Float32Array(s), new Float32Array(s)], read = (b, p) => { const n = b.length; p = (p % n + n) % n; const i = Math.floor(p), f = p - i; return b[i] * (1 - f) + b[i + 1 === n ? 0 : i + 1] * f; };

// Sixteen steps that follow the song.
class Rhythm extends Fx {
  constructor(o) { super(o); this.t0 = this.p.t0 || 0; this.b0 = this.p.b0 || 0; this.n = SR * 4; this.r = ring(this.n); this.w = 0; this.g = this.p.mode === 'pan' ? 0 : 1; this.lo = [0, 0]; this.bp = [0, 0]; this.h = [0, 0]; this.c = 0; this.f = 2000; }
  process(i, o) {
    if (this.rest(i[0], o[0])) return true;
    const a = i[0], b = o[0], p = this.p, m = p.mix, S = p.s, per = p.rate || .25, len = per * 60 / p.bpm * SR, X = a[0], Y = a[1] || a[0], ease = 1 - Math.exp(-1 / (SR * .003)), W = p.w * SR || 0;
    for (let s = 0; s < b[0].length; s++) {
      const T = currentTime + s / SR; if (this.next && T >= this.next.t) { this.t0 = this.next.t; this.b0 = this.next.b; this.next = null; }
      const q = (this.b0 + (T - this.t0) * p.bpm / 60) / per + 1e-7, k = Math.floor(q), f = q - k, v = S ? S[(k % 16 + 16) % 16] : 1, x = [X ? X[s] : 0, Y ? Y[s] : 0], out = [x[0], x[1]], off = f * len, edge = Math.min(1, off / 100, (len - off) / 100);
      this.r[0][this.w] = x[0]; this.r[1][this.w] = x[1];
      switch (p.mode) {
        case 'gate': this.g += (v - this.g) * ease; out[0] *= this.g; out[1] *= this.g; break;
        case 'pump': { const h = p.hold, e = f < h ? 1 : Math.pow(1 - (f - h) / (1 - h + 1e-6), p.bend), d = p.flip ? 1 - e : e; this.g += (1 - p.depth * d - this.g) * ease; out[0] *= this.g; out[1] *= this.g; break; }
        case 'pan': { this.g += (v * 2 - 1 - this.g) * ease; const t = (this.g + 1) * Math.PI / 4, c = (x[0] + x[1]) * .5 * 1.414; out[0] = c * Math.cos(t); out[1] = c * Math.sin(t); break; }
        case 'filter': { this.f += (110 * Math.pow(2, v * 7.2) - this.f) * ease * .5; const g = Math.min(.9, 2 * Math.sin(Math.PI * Math.min(this.f, SR / 6.5) / SR)); for (let c = 0; c < 2; c++) { this.lo[c] += g * this.bp[c]; const hi = x[c] - this.lo[c] - .45 * this.bp[c]; this.bp[c] += g * hi; out[c] = this.lo[c]; } break; }
        case 'crush': { if (++this.c >= 1 + v * v * 46) { this.c = 0; this.h[0] = x[0]; this.h[1] = x[1]; } const z = Math.pow(2, 15 - v * 11); out[0] = Math.round(this.h[0] * z) / z; out[1] = Math.round(this.h[1] * z) / z; break; }
        case 'drive': { const d = 1 + v * v * 30, y = 1 / Math.pow(d, .62); out[0] = Math.tanh(x[0] * d) * y; out[1] = Math.tanh(x[1] * d) * y; break; }
        case 'stutter': if (v > .05) { const L = len / (1 + Math.round(v * 5)), z = off % L, e = Math.min(1, z / 80, (L - z) / 80); for (let c = 0; c < 2; c++) out[c] = read(this.r[c], this.w - off + z) * (L < len ? e : 1); } break;
        case 'back': if (v > .05) for (let c = 0; c < 2; c++) out[c] = x[c] * (1 - v) + read(this.r[c], this.w - 2 * off) * v * edge; break;
        case 'stop': if (v > .02) for (let c = 0; c < 2; c++) out[c] = read(this.r[c], this.w - v * off * f / 2) * (v > .9 ? 1 - f * f * f : 1) * edge; break;
      }
      for (let c = 0; c < b.length; c++) b[c][s] = x[c] * (1 - m) + out[c] * m; if (++this.w === this.n) this.w = 0;
    }
    return true;
  }
}
// Moves the pitch, up to three voices at once.
class Shift extends Fx {
  constructor(o) { super(o); this.n = SR * 2; this.r = ring(this.n); this.w = 0; this.ph = [0, .33, .66]; this.fb = [0, 0]; }
  process(i, o) {
    if (this.rest(i[0], o[0])) return true;
    const a = i[0], b = o[0], p = this.p, V = p.v, X = a[0], Y = a[1] || a[0], G = SR * .07, B = (p.gap || 0) * SR, fb = p.fb || 0, m = p.mix, dry = Math.cos(m * Math.PI / 2), wet = Math.sin(m * Math.PI / 2) / Math.pow(V.length, .4), st = V.map(v => (1 - Math.pow(2, v / 12)) / G), pan = V.length === 1 ? [.5] : V.length === 2 ? [.12, .88] : [.15, .5, .85];
    for (let s = 0; s < b[0].length; s++) {
      const x = X ? X[s] : 0, y = Y ? Y[s] : 0; this.r[0][this.w] = x + this.fb[0] * fb; this.r[1][this.w] = y + this.fb[1] * fb; let L = 0, R = 0;
      for (let k = 0; k < V.length; k++) {
        let q = this.ph[k] + st[k]; q -= Math.floor(q); this.ph[k] = q; const q2 = q < .5 ? q + .5 : q - .5, g = Math.sin(Math.PI * q) ** 2, d1 = this.w - 2 - B - q * G, d2 = this.w - 2 - B - q2 * G;
        const l = read(this.r[0], d1) * g + read(this.r[0], d2) * (1 - g), r = Y === X ? l : read(this.r[1], d1) * g + read(this.r[1], d2) * (1 - g); if (V.length === 1) { L += l; R += r; } else { L += l * 1.3 * Math.cos(pan[k] * Math.PI / 2); R += r * 1.3 * Math.sin(pan[k] * Math.PI / 2); }
      }
      this.fb[0] = L; this.fb[1] = R; b[0][s] = x * dry + L * wet; if (b[1]) b[1][s] = y * dry + R * wet; if (++this.w === this.n) this.w = 0;
    }
    return true;
  }
}
// Three tuned strings that ring along with the sound.
class Strings extends Fx {
  constructor(o) { super(o); this.n = 4096; this.r = [0, 1, 2].map(() => new Float32Array(this.n)); this.w = 0; this.lp = [0, 0, 0]; this.d = [0, 0, 0]; }
  process(i, o) {
    if (this.rest(i[0], o[0])) return true;
    const a = i[0], b = o[0], p = this.p, m = p.mix, D = p.v.map(v => SR / (440 * Math.pow(2, (v + p.base - 69) / 12))), tone = p.tone ?? .5, fb = D.map(d => Math.pow(.001, d / SR / p.ring)), inG = D.map((d, k) => Math.sqrt(1 - fb[k] * fb[k]) * 1.1), dry = Math.cos(m * Math.PI / 2), wet = Math.sin(m * Math.PI / 2), X = a[0], Y = a[1] || a[0], gl = 1 - Math.exp(-1 / (SR * .02));
    for (let s = 0; s < b[0].length; s++) {
      const x = X ? X[s] : 0, y = Y ? Y[s] : 0, u = (x + y) / 2, v = [0, 0, 0];
      for (let k = 0; k < 3; k++) { this.d[k] = this.d[k] ? this.d[k] + (D[k] - this.d[k]) * gl : D[k]; let z = read(this.r[k], this.w - this.d[k] + (1 - tone) * .8); this.lp[k] += (z - this.lp[k]) * (.35 + .65 * tone); z = this.lp[k]; if (p.buzz) z = Math.tanh(z * (1 + p.buzz * 3)) / (1 + p.buzz * 2.6); this.r[k][this.w] = u * inG[k] + (p.odd ? -z : z) * fb[k]; v[k] = z; }
      b[0][s] = x * dry + (v[0] * .9 + v[1] * .6 + v[2] * .25) * wet; if (b[1]) b[1][s] = y * dry + (v[0] * .25 + v[1] * .6 + v[2] * .9) * wet; if (++this.w === this.n) this.w = 0;
    }
    return true;
  }
}
// Breaks the sound into small overlapping grains.
class Grains extends Fx {
  constructor(o) { super(o); this.n = SR * 5; this.r = ring(this.n); this.w = 0; this.g = []; this.t = 0; }
  process(i, o) {
    if (this.rest(i[0], o[0])) return true;
    const a = i[0], b = o[0], p = this.p, m = p.mix, X = a[0], Y = a[1] || a[0], L = Math.max(600, p.size * SR), gap = L / (2 + p.amt * 10), dry = Math.cos(m * Math.PI / 2), wet = Math.sin(m * Math.PI / 2) * 1.25 / Math.sqrt(2 + p.amt * 10); this.heard(a);
    for (let s = 0; s < b[0].length; s++) {
      const x = X ? X[s] : 0, y = Y ? Y[s] : 0; this.r[0][this.w] = x; this.r[1][this.w] = y;
      if (--this.t <= 0) { this.t = gap * (.6 + this.rnd() * .8); if (this.g.length < 28 && this.quiet < SR * 6) { const k = Math.pow(2, p.notes[Math.floor(this.rnd() * p.notes.length)] / 12); this.g.push({ at: this.w - Math.max(0, k - 1) * L - 50 - this.rnd() * p.back * SR, k, i: 0, l: Math.cos(this.rnd() * 1.57), r: 0 }); const q = this.g[this.g.length - 1]; q.r = Math.sqrt(1 - q.l * q.l); } }
      let l = 0, r = 0; for (const q of this.g) { const e = Math.sin(Math.PI * q.i / L) ** 2, v = q.at + q.i * q.k; l += read(this.r[0], v) * e * q.l; r += read(this.r[1], v) * e * q.r; q.i++; }
      if (this.g.length && this.g[0].i >= L) this.g = this.g.filter(q => q.i < L);
      b[0][s] = x * dry + l * wet * 1.4; if (b[1]) b[1][s] = y * dry + r * wet * 1.4; if (++this.w === this.n) this.w = 0;
    }
    return true;
  }
}
// Speaks with breath noise or with a chord instead of the voice's own tone.
class Speak extends Fx {
  constructor(o) { super(o); const N = this.N = 16; this.k = Array.from({ length: N }, (_, i) => { const f = 160 * Math.pow(7600 / 160, i / (N - 1)), w = 2 * Math.PI * f / SR, q = 5, al = Math.sin(w) / 2 / q, a0 = 1 + al; return [al / a0, -2 * Math.cos(w) / a0, (1 - al) / a0]; }); this.z = new Float32Array(N * 8); this.e = new Float32Array(N); this.ph = [0, 0, 0, 0]; }
  process(i, o) {
    if (this.rest(i[0], o[0])) return true;
    const a = i[0], b = o[0], p = this.p, m = p.mix, X = a[0], Y = a[1] || a[0], z = this.z, up = 1 - Math.exp(-1 / (SR * .004)), dn = 1 - Math.exp(-1 / (SR * (.02 + p.size * .2))), dry = Math.cos(m * Math.PI / 2), wet = Math.sin(m * Math.PI / 2), F = p.notes?.map(n => 440 * Math.pow(2, (n - 69) / 12) / SR);
    for (let s = 0; s < b[0].length; s++) {
      const x = X ? X[s] : 0, y = Y ? Y[s] : 0, u = (x + y) / 2; let c = 0; if (F) { for (let k = 0; k < F.length; k++) { this.ph[k] = (this.ph[k] + F[k]) % 1; c += this.ph[k] * 2 - 1; } c = c * .4 + (this.rnd() - .5) * .25 * p.amt; } else c = (this.rnd() * 2 - 1) * (.6 + p.amt); let v = 0;
      for (let k = 0; k < this.N; k++) { const [A, B, C] = this.k[k], j = k * 8, h = A * (u - z[j + 1]) - B * z[j + 2] - C * z[j + 3], w = A * (c - z[j + 5]) - B * z[j + 6] - C * z[j + 7]; z[j + 1] = z[j]; z[j] = u; z[j + 3] = z[j + 2]; z[j + 2] = h; z[j + 5] = z[j + 4]; z[j + 4] = c; z[j + 7] = z[j + 6]; z[j + 6] = w; const g = h < 0 ? -h : h; this.e[k] += (g - this.e[k]) * (g > this.e[k] ? up : dn); v += w * this.e[k]; }
      v *= F ? 4 : 9; b[0][s] = x * dry + v * wet; if (b[1]) b[1][s] = y * dry + v * wet;
    }
    if (!Number.isFinite(z[2])) z.fill(0); return true;
  }
}
// Record dust and hiss, only while something plays.
class Dust extends Fx {
  constructor(o) { super(o); this.v = 0; this.lp = 0; this.g = 0; }
  process(i, o) {
    if (this.rest(i[0], o[0])) return true;
    const a = i[0], b = o[0], p = this.p; this.heard(a); const on = this.quiet < SR * .8 ? 1 : 0, dec = Math.exp(-1 / (SR * (.0004 + (p.size ?? .3) * .003)));
    for (let s = 0; s < b[0].length; s++) { this.g += (on - this.g) * .0004; if (this.rnd() < (p.amt * 34 + 1) / SR) this.v += (this.rnd() - .5) * (.12 + this.rnd() ** 6 * .7); this.v *= dec; this.lp += ((this.rnd() - .5) - this.lp) * .35; const n = (this.v * p.mix + this.lp * (p.hiss || 0) * .05) * this.g; for (let c = 0; c < b.length; c++) b[c][s] = (a.length ? (a[c] || a[0])[s] : 0) + n; }
    return true;
  }
}
// Makes the start of each sound sharper or softer, and what follows longer or shorter.
class Snap extends Fx {
  constructor(o) { super(o); this.f = this.s = this.l = 0; this.g = 1; }
  process(i, o) {
    if (this.rest(i[0], o[0])) return true;
    const a = i[0], b = o[0], p = this.p; if (!a.length) return true; const up = 1 - Math.exp(-1 / (SR * .0006)), k = t => 1 - Math.exp(-1 / (SR * t)), fd = k(.03), sa = k(.025), ld = k(.45);
    for (let s = 0; s < b[0].length; s++) {
      let v = 0; for (const c of a) v = Math.max(v, Math.abs(c[s])); this.f += (v - this.f) * (v > this.f ? up : fd); this.s += (v - this.s) * (v > this.s ? sa : fd); this.l += (v - this.l) * (v > this.l ? up : ld);
      const hit = Math.min(8, (this.f + 1e-4) / (this.s + 1e-4)), tail = Math.min(8, (this.l + 1e-4) / (this.f + 1e-4)), g = Math.min(6, Math.pow(Math.max(1, hit), p.punch * 1.5) * Math.pow(tail, p.tail * .7)); this.g += (g - this.g) * .02; for (let c = 0; c < b.length; c++) b[c][s] = (a[c] || a[0])[s] * this.g;
    }
    return true;
  }
}
for (const [n, c] of Object.entries({ rhythm: Rhythm, shift: Shift, strings: Strings, grains: Grains, speak: Speak, dust: Dust, snap: Snap })) registerProcessor(n, c);
