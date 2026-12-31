import { AutoTuner, Ring } from './dsp.js';

class Tune extends AudioWorkletProcessor {
  constructor(o) { super(); this.t = new AutoTuner(sampleRate, o.processorOptions); this.port.onmessage = e => this.t.set(e.data); this.n = 0; this.m = new Float32Array(128); this.idle = 0; }
  process(i, o) {
    const a = i[0], out = o[0]; let x = null;
    if (a.length) { x = this.m; const k = a.length; for (let s = 0; s < x.length; s++) { let v = 0; for (let c = 0; c < k; c++) v += a[c][s]; x[s] = v / k; } }
    let on = false; if (x) for (let s = 0; s < x.length; s++) if (x[s] !== 0) { on = true; break; } this.idle = on ? 0 : this.idle + 128; if (this.idle > sampleRate) { for (const c of out) c.fill(0); return true; } // one second of silence empties it completely
    this.t.process(x, out[0]); for (let c = 1; c < out.length; c++) out[c].set(out[0]);
    if (++this.n % 12 === 0) this.port.postMessage({ midi: this.t.midi, target: this.t.heard });
    return true;
  }
}
class Gate extends AudioWorkletProcessor {
  constructor(o) { super(); this.p = o.processorOptions; this.port.onmessage = e => this.p = e.data; this.e = 0; this.g = 0; this.h = 0; }
  process(i, o) {
    const a = i[0], b = o[0]; if (!a.length) return true;
    const th = Math.pow(10, this.p.thresh / 20), rel = Math.exp(-1 / (sampleRate * this.p.release / 1000)), n = a[0].length;
    for (let s = 0; s < n; s++) {
      let v = 0; for (const c of a) v = Math.max(v, Math.abs(c[s]));
      this.e = v > this.e ? v : this.e * .9995; if (this.e > th) this.h = sampleRate * .04; else this.h--;
      this.g = this.h > 0 ? this.g + (1 - this.g) * .01 : this.g * rel;
      for (let c = 0; c < b.length; c++) b[c][s] = (a[c] || a[0])[s] * this.g;
    }
    return true;
  }
}
class Crush extends AudioWorkletProcessor {
  constructor(o) { super(); this.p = o.processorOptions; this.port.onmessage = e => this.p = e.data; this.c = 0; this.v = [0, 0]; }
  process(i, o) {
    const a = i[0], b = o[0]; if (!a.length) return true;
    const q = Math.pow(2, this.p.bits - 1), st = Math.max(1, sampleRate / this.p.rate), m = this.p.mix;
    for (let s = 0; s < a[0].length; s++) {
      if (++this.c >= st) { this.c -= st; for (let c = 0; c < b.length; c++) this.v[c] = Math.round((a[c] || a[0])[s] * q) / q; }
      for (let c = 0; c < b.length; c++) b[c][s] = this.v[c] * m + (a[c] || a[0])[s] * (1 - m);
    }
    return true;
  }
}
class Limit extends AudioWorkletProcessor {
  constructor(o) { super(); this.p = o.processorOptions; this.port.onmessage = e => this.p = e.data; this.L = Math.round(sampleRate * .004); this.b = [new Float32Array(this.L), new Float32Array(this.L)]; this.i = 0; this.g = 1; this.pk = 0; this.h = 0; this.D = Math.pow(10, this.p.drive / 20); }
  process(i, o) {
    const a = i[0], b = o[0], cl = Math.pow(10, this.p.ceil / 20), D2 = Math.pow(10, this.p.drive / 20), ds = 1 / (sampleRate * .02), at = 1 - Math.exp(-5 / this.L), rl = 1 - Math.exp(-1 / (sampleRate * .09));
    for (let s = 0; s < b[0].length; s++) {
      const dr = this.D += (D2 - this.D) * ds; let v = 0; for (const c of a) v = Math.max(v, Math.abs(c[s] * dr));
      if (v >= this.pk) { this.pk = v; this.h = sampleRate * .014; } else if (this.h > 0) this.h--; else this.pk = Math.max(v, this.pk * .995);
      const t = this.pk > cl ? cl / this.pk : 1; this.g += (t - this.g) * (t < this.g ? at : rl);
      for (let c = 0; c < b.length; c++) { const y = this.b[c][this.i] * this.g; b[c][s] = y > cl ? cl : y < -cl ? -cl : y; this.b[c][this.i] = a.length ? (a[c] || a[0])[s] * dr : 0; }
      this.i = (this.i + 1) % this.L;
    }
    return true;
  }
}
class Rec extends AudioWorkletProcessor {
  constructor() { super(); this.on = false; this.ch = 'Both'; this.b = new Float32Array(512); this.n = 0; this.port.onmessage = e => { if ('on' in e.data) { this.on = e.data.on; if (this.on) this.n = 0; } if (e.data.ch) this.ch = e.data.ch; if (e.data.flush) { this.send(); this.port.postMessage({ done: true }); } }; }
  send() { if (!this.n) return; const x = this.b.slice(0, this.n); this.n = 0; this.port.postMessage({ t: this.t, x }, [x.buffer]); } // a few blocks at a time, so the page has less to do
  process(i, o) {
    const a = i[0]; if (!a.length) return true;
    const x = new Float32Array(a[0].length), L = a[0], R = a[1] || a[0];
    for (let s = 0; s < x.length; s++) x[s] = this.ch === 'Left' ? L[s] : this.ch === 'Right' ? R[s] : (L[s] + R[s]) / 2;
    for (const c of o[0]) c.set(x);
    if (this.on) { if (!this.n) this.t = currentTime; this.b.set(x, this.n); this.n += x.length; if (this.n >= 512) this.send(); }
    return true;
  }
}
// Stereo buffer between the ASIO clock and this one; reads slightly faster or slower to hold its fill steady.
class AsioIn extends AudioWorkletProcessor {
  constructor(o) {
    super(); const p = o.processorOptions; this.l = new Ring(16); this.r = new Ring(16); this.k = p.ratio; this.t = p.target; this.pos = 0; this.avg = 0; this.run = false; this.under = 0; this.live = true;
    this.port.onmessage = e => {
      if (e.data === 'end') { this.live = false; if (this.line) this.line.onmessage = null; return; }
      this.line = e.data.port; this.line.onmessage = m => { const x = new Float32Array(m.data); for (let i = 0; i < x.length; i += 2) { this.l.push(x[i]); this.r.push(x[i + 1]); } };
    };
  }
  process(i, o) {
    const [a, b] = o[0], n = a.length, w = this.l.w, T = this.t; let fill = w - this.pos;
    if (!this.run) { if (w < 8 || fill < T) return this.live; this.run = true; this.seated = false; this.age = this.sum = this.cnt = this.off = 0; this.pos = w - T; fill = this.avg = T; }
    if (fill < n * this.k * 1.01 + 4) { this.under++; this.run = false; this.pos = w; this.port.postMessage({ under: this.under }); return this.live; }
    if (fill > T * 4 + 6000) { this.pos = w - T; this.avg = T; }
    this.avg += (fill - this.avg) * Math.min(1, n / (sampleRate * .5));
    // Measure for a second, jump once to the exact target, then hold the speed within 1 cent.
    let k = this.k; this.age += n / sampleRate;
    if (!this.seated) { this.sum += fill; this.cnt++; if (this.age >= 1) { this.pos += this.sum / this.cnt - T; this.avg = T; this.seated = true; } }
    else if ((this.off = Math.abs(this.avg - T) > sampleRate * this.k * .008 ? this.off + n / sampleRate : 0) > .4) { this.seated = false; this.age = this.sum = this.cnt = this.off = 0; } // a dropout left it far off: measure and jump again
    else k *= 1 + Math.max(-.0005, Math.min(.0005, (this.avg - T) / T * .003));
    for (let s = 0; s < n; s++) { a[s] = this.l.at(this.pos); if (b) b[s] = this.r.at(this.pos); this.pos += k; }
    return this.live;
  }
}
class AsioOut extends AudioWorkletProcessor {
  constructor(o) { super(); this.n = o.processorOptions.block; this.b = new Float32Array(this.n * 2); this.i = 0; this.live = true; this.port.onmessage = e => { if (e.data === 'end') this.live = false; else this.line = e.data.port; }; }
  process(i, o) {
    const a = i[0], L = a[0], R = a[1] || a[0], n = o[0][0].length;
    for (let s = 0; s < n; s++) { this.b[this.i++] = L ? L[s] : 0; this.b[this.i++] = R ? R[s] : 0; if (this.i === this.n * 2) { if (this.line) this.line.postMessage(this.b.buffer, [this.b.buffer]); this.b = new Float32Array(this.n * 2); this.i = 0; } }
    return this.live;
  }
}
registerProcessor('asioin', AsioIn); registerProcessor('asioout', AsioOut);
registerProcessor('tune', Tune); registerProcessor('gate', Gate); registerProcessor('crush', Crush); registerProcessor('limit', Limit); registerProcessor('rec', Rec);
