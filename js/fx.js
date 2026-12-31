import { more, MORE_RACKS } from './fx2.js';
// Effects. Each entry: params + make(ctx, p, env) -> { in, out, set, dispose }
const N = (k, name, min, max, def, unit = '', log) => ({ k, name, min, max, def, unit, log });
const O = (k, name, opts, def) => ({ k, name, opts, def });
const G = (ctx, v = 1) => { const g = ctx.createGain(); g.gain.value = v; return g; };
const BQ = (ctx, type, f, q = .7, g = 0) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = g; return b; };
const chain = (...n) => { for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]); return n; };
const db = v => Math.pow(10, v / 20);
const sm = (ctx, prm, v) => prm.setTargetAtTime(v, ctx.currentTime, .015);
function wetDry(ctx) { const i = G(ctx), o = G(ctx), d = G(ctx), w = G(ctx); i.connect(d).connect(o); w.connect(o); return { i, o, d, w, mix: m => { d.gain.value = Math.cos(m * Math.PI / 2); w.gain.value = Math.sin(m * Math.PI / 2); } }; }
function lfo(ctx, rate, amt, ...to) { const o = ctx.createOscillator(), g = G(ctx, amt); o.frequency.value = rate; o.connect(g); to.forEach(t => g.connect(t)); o.start(); return { o, g }; }
const worklet = (ctx, name, p) => { const n = new AudioWorkletNode(ctx, name, { processorOptions: p, outputChannelCount: [2] }); return { in: n, out: n, set: q => n.port.postMessage({ ...q }) }; };

// While something plays, a changed setting glides to its new value. A jump would be heard as a click.
const VAL = Object.getOwnPropertyDescriptor(AudioParam.prototype, 'value'), aim = new WeakMap(); let gliding = null;
Object.defineProperty(AudioParam.prototype, 'value', { ...VAL, set(v) { if (gliding === null) { VAL.set.call(this, v); return; } if (Math.abs((aim.get(this) ?? VAL.get.call(this)) - v) < 1e-6) return; aim.set(this, v); this.setTargetAtTime(v, gliding, .012); } });
export const glide = (ctx, fn) => { if (ctx instanceof OfflineAudioContext) return fn(); gliding = ctx.currentTime; try { fn(); } finally { gliding = null; } };

const curves = {};
export function curve(type, amt) {
  const key = type + amt.toFixed(2); if (curves[key]) return curves[key];
  const c = new Float32Array(2049), k = 1 + amt * 30;
  for (let i = 0; i < 2049; i++) {
    const x = i / 1024 - 1;
    c[i] = type === 'Fuzz' ? Math.sign(x) * (1 - Math.exp(-Math.abs(x) * k * 2)) * .8 : type === 'Tube' ? (x < 0 ? Math.tanh(x * k * .6) : Math.tanh(x * k)) * .8 : Math.tanh(x * k) / Math.tanh(k);
  }
  return curves[key] = c;
}
const irs = {};
function impulse(sr, size, tone) {
  const key = [sr, size.toFixed(1), Math.round(tone)].join(); if (irs[key]) return irs[key];
  const n = Math.floor(sr * size), b = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: sr }), pre = Math.floor(sr * .012);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 1073741823.5 - 1;
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c); let lp = 0, e = 0;
    for (let i = pre; i < n; i++) { const t = (i - pre) / n, a = Math.exp(-2 * Math.PI * tone * (1 - .7 * t) / sr); lp = rnd() * (1 - a) + lp * a; d[i] = lp * Math.exp(-6.9 * t); e += d[i] * d[i]; }
    const g = 1 / Math.sqrt(e); for (let i = 0; i < n; i++) d[i] *= g;
  }
  return irs[key] = b;
}

export const FX = {
  eq: { name: 'Equalizer', group: 'Tone', params: [N('cut', 'Low cut', 20, 400, 20, 'Hz', 1), N('low', 'Low', -15, 15, 0, 'dB'), N('lm', 'Low mid', -15, 15, 0, 'dB'), N('hm', 'High mid', -15, 15, 0, 'dB'), N('high', 'High', -15, 15, 0, 'dB'), N('lf', 'Low freq', 30, 500, 110, 'Hz', 1), N('lmf', 'Low mid freq', 100, 2000, 450, 'Hz', 1), N('hmf', 'High mid freq', 700, 9000, 2800, 'Hz', 1), N('hf', 'High freq', 2500, 16000, 8000, 'Hz', 1)],
    make(ctx, p) {
      const c = BQ(ctx, 'highpass', p.cut), l = BQ(ctx, 'lowshelf', p.lf, .7, p.low), m = BQ(ctx, 'peaking', p.lmf, .9, p.lm), h = BQ(ctx, 'peaking', p.hmf, .9, p.hm), t = BQ(ctx, 'highshelf', p.hf, .7, p.high); chain(c, l, m, h, t);
      return { in: c, out: t, set: q => { sm(ctx, c.frequency, q.cut); sm(ctx, l.gain, q.low); sm(ctx, m.gain, q.lm); sm(ctx, h.gain, q.hm); sm(ctx, t.gain, q.high); sm(ctx, l.frequency, q.lf); sm(ctx, m.frequency, q.lmf); sm(ctx, h.frequency, q.hmf); sm(ctx, t.frequency, q.hf); } };
    } },
  filter: { name: 'Filter', group: 'Tone', params: [O('type', 'Type', ['lowpass', 'highpass', 'bandpass'], 'lowpass'), N('freq', 'Cutoff', 60, 18000, 2000, 'Hz', 1), N('q', 'Resonance', .1, 18, 1)],
    make(ctx, p) { const f = BQ(ctx, p.type, p.freq, p.q); return { in: f, out: f, set: q => { f.type = q.type; sm(ctx, f.frequency, q.freq); sm(ctx, f.Q, q.q); } }; } },
  comp: { name: 'Compressor', group: 'Dynamics', params: [N('thresh', 'Threshold', -60, 0, -22, 'dB'), N('ratio', 'Ratio', 1, 20, 4, ':1'), N('attack', 'Attack', 0, 200, 8, 'ms'), N('release', 'Release', 10, 1000, 160, 'ms'), N('out', 'Output', -18, 18, 0, 'dB')],
    make(ctx, p) { const c = ctx.createDynamicsCompressor(), g = G(ctx); c.connect(g); const set = q => { c.threshold.value = q.thresh; c.ratio.value = q.ratio; c.attack.value = q.attack / 1000; c.release.value = q.release / 1000; c.knee.value = 8; g.gain.value = db(q.out); }; set(p); return { in: c, out: g, set, gr: () => c.reduction }; } },
  gate: { name: 'Noise gate', group: 'Dynamics', params: [N('thresh', 'Threshold', -80, -10, -45, 'dB'), N('release', 'Release', 10, 600, 120, 'ms')], make: (ctx, p) => worklet(ctx, 'gate', p) },
  deess: { name: 'De-esser', group: 'Dynamics', params: [N('freq', 'Frequency', 3000, 10000, 5500, 'Hz', 1), N('amt', 'Amount', 0, 1, .5, '%')],
    make(ctx, p) {
      const i = G(ctx), o = G(ctx), l = BQ(ctx, 'lowpass', p.freq), l2 = BQ(ctx, 'lowpass', p.freq), h = BQ(ctx, 'highpass', p.freq), h2 = BQ(ctx, 'highpass', p.freq), c = ctx.createDynamicsCompressor(), d = ctx.createDelay(.05), mk = G(ctx);
      d.delayTime.value = .006; c.knee.value = 6; c.ratio.value = 12; c.attack.value = .001; c.release.value = .06; chain(i, l, l2, d, o); chain(i, h, h2, c, mk, o);
      const set = q => { [l, l2, h, h2].forEach(f => f.frequency.value = q.freq); const t = -20 - 26 * q.amt; c.threshold.value = t; mk.gain.value = Math.pow(db(-t - t / -12), -.6); }; set(p); return { in: i, out: o, set, gr: () => c.reduction };
    } },
  limit: { name: 'Limiter', group: 'Dynamics', params: [N('drive', 'Drive', 0, 24, 3, 'dB'), N('ceil', 'Ceiling', -12, 0, -1, 'dB')], make: (ctx, p) => worklet(ctx, 'limit', p) },
  dist: { name: 'Distortion', group: 'Drive', params: [O('type', 'Type', ['Warm', 'Tube', 'Fuzz'], 'Warm'), N('amt', 'Drive', 0, 1, .3, '%'), N('tone', 'Tone', 800, 16000, 7000, 'Hz', 1), N('mix', 'Mix', 0, 1, 1, '%'), N('out', 'Output', -24, 6, -6, 'dB')],
    make(ctx, p) { const w = wetDry(ctx), s = ctx.createWaveShaper(), t = BQ(ctx, 'lowpass', p.tone), g = G(ctx); s.oversample = '4x'; chain(w.i, s, t, g, w.w); const set = q => { s.curve = curve(q.type, q.amt); t.frequency.value = q.tone; g.gain.value = db(q.out); w.mix(q.mix); }; set(p); return { in: w.i, out: w.o, set }; } },
  amp: { name: 'Guitar amp', group: 'Drive', params: [N('gain', 'Gain', 0, 1, .4, '%'), N('bass', 'Bass', -12, 12, 2, 'dB'), N('mid', 'Mid', -12, 12, 0, 'dB'), N('treble', 'Treble', -12, 12, 2, 'dB'), N('out', 'Output', -24, 6, -8, 'dB')],
    make(ctx, p) { const hp = BQ(ctx, 'highpass', 90), s = ctx.createWaveShaper(), b = BQ(ctx, 'lowshelf', 160), m = BQ(ctx, 'peaking', 700), t = BQ(ctx, 'highshelf', 2600), c1 = BQ(ctx, 'lowpass', 4800, 1), c2 = BQ(ctx, 'lowpass', 5200), g = G(ctx); s.oversample = '4x'; chain(hp, s, b, m, t, c1, c2, g); const set = q => { s.curve = curve('Tube', q.gain); b.gain.value = q.bass; m.gain.value = q.mid; t.gain.value = q.treble; g.gain.value = db(q.out); }; set(p); return { in: hp, out: g, set }; } },
  crush: { name: 'Bit crusher', group: 'Drive', params: [N('bits', 'Bits', 2, 16, 8), N('rate', 'Rate', 1000, 44100, 12000, 'Hz', 1), N('mix', 'Mix', 0, 1, 1, '%')], make: (ctx, p) => worklet(ctx, 'crush', p) },
  reverb: { name: 'Reverb', group: 'Space', params: [N('size', 'Length', .3, 8, 2, 's'), N('tone', 'Tone', 1000, 14000, 6000, 'Hz', 1), N('mix', 'Mix', 0, 1, .25, '%')],
    make(ctx, p) { const w = wetDry(ctx), c = ctx.createConvolver(); c.normalize = false; w.i.connect(c).connect(w.w); let last, tm; const load = q => { const b = impulse(ctx.sampleRate, q.size, Math.round(q.tone / 500) * 500); if (b !== last) c.buffer = last = b; }; load(p); w.mix(p.mix); return { in: w.i, out: w.o, set: q => { w.mix(q.mix); clearTimeout(tm); tm = setTimeout(() => load({ ...q }), 120); } }; } },
  delay: { name: 'Echo', group: 'Space', params: [O('time', 'Time', ['1/16', '1/8', '1/8 dotted', '1/4', '1/4 dotted', '1/2'], '1/8 dotted'), N('fb', 'Repeats', 0, .92, .35, '%'), N('tone', 'Tone', 500, 14000, 5000, 'Hz', 1), N('width', 'Ping-pong', 0, 1, .4, '%'), N('mix', 'Mix', 0, 1, .25, '%')],
    make(ctx, p, env) {
      const w = wetDry(ctx), a = ctx.createDelay(4), b = ctx.createDelay(4), f = G(ctx), t = BQ(ctx, 'lowpass', p.tone), pl = ctx.createStereoPanner(), pr = ctx.createStereoPanner(), m = G(ctx); m.channelCount = 1; m.channelCountMode = 'explicit';
      chain(w.i, m, a, t, b, f, a); t.connect(pl).connect(w.w); b.connect(pr).connect(w.w);
      const set = q => { const beats = { '1/16': .25, '1/8': .5, '1/8 dotted': .75, '1/4': 1, '1/4 dotted': 1.5, '1/2': 2 }[q.time] * 60 / env.bpm; a.delayTime.value = b.delayTime.value = Math.min(4, beats); f.gain.value = q.fb; t.frequency.value = q.tone; pl.pan.value = -q.width; pr.pan.value = q.width; w.mix(q.mix); }; set(p); return { in: w.i, out: w.o, set };
    } },
  chorus: { name: 'Chorus', group: 'Motion', params: [N('rate', 'Rate', .05, 6, .8, 'Hz'), N('depth', 'Depth', 0, 1, .4, '%'), N('mix', 'Mix', 0, 1, .5, '%')],
    make(ctx, p) { const w = wetDry(ctx), a = ctx.createDelay(.1), b = ctx.createDelay(.1), pa = ctx.createStereoPanner(), pb = ctx.createStereoPanner(); a.delayTime.value = .016; b.delayTime.value = .022; pa.pan.value = -.8; pb.pan.value = .8; w.i.connect(a).connect(pa).connect(w.w); w.i.connect(b).connect(pb).connect(w.w); const l = lfo(ctx, p.rate, 0, a.delayTime), k = lfo(ctx, p.rate * 1.13, 0, b.delayTime); const set = q => { l.o.frequency.value = q.rate; k.o.frequency.value = q.rate * 1.13; l.g.gain.value = q.depth * .007; k.g.gain.value = -q.depth * .007; w.mix(q.mix); }; set(p); return { in: w.i, out: w.o, set, dispose() { l.o.stop(); k.o.stop(); } }; } },
  flanger: { name: 'Flanger', group: 'Motion', params: [N('rate', 'Rate', .05, 4, .3, 'Hz'), N('depth', 'Depth', 0, 1, .6, '%'), N('fb', 'Feedback', 0, .92, .5, '%'), N('mix', 'Mix', 0, 1, .5, '%')],
    make(ctx, p) { const w = wetDry(ctx), d = ctx.createDelay(.05), f = G(ctx); d.delayTime.value = .005; w.i.connect(d); d.connect(w.w); d.connect(f).connect(d); const l = lfo(ctx, p.rate, 0, d.delayTime); const set = q => { l.o.frequency.value = q.rate; l.g.gain.value = q.depth * .0018; f.gain.value = q.fb; w.mix(q.mix); }; set(p); return { in: w.i, out: w.o, set, dispose() { l.o.stop(); } }; } },
  phaser: { name: 'Phaser', group: 'Motion', params: [N('rate', 'Rate', .05, 6, .4, 'Hz'), N('depth', 'Depth', 0, 1, .7, '%'), N('mix', 'Mix', 0, 1, .5, '%')],
    make(ctx, p) { const w = wetDry(ctx), a = [300, 600, 1100, 1900].map(f => BQ(ctx, 'allpass', f, .7)); chain(w.i, ...a, w.w); const l = lfo(ctx, p.rate, 0, ...a.map(f => f.detune)); const set = q => { l.o.frequency.value = q.rate; l.g.gain.value = q.depth * 2000; w.mix(q.mix); }; set(p); return { in: w.i, out: w.o, set, dispose() { l.o.stop(); } }; } },
  trem: { name: 'Tremolo', group: 'Motion', params: [N('rate', 'Rate', .2, 16, 5, 'Hz'), N('depth', 'Depth', 0, 1, .5, '%')],
    make(ctx, p) { const g = G(ctx), l = lfo(ctx, p.rate, 0, g.gain); const set = q => { l.o.frequency.value = q.rate; g.gain.value = 1 - q.depth / 2; l.g.gain.value = q.depth / 2; }; set(p); return { in: g, out: g, set, dispose() { l.o.stop(); } }; } },
  autopan: { name: 'Auto pan', group: 'Motion', params: [N('rate', 'Rate', .05, 10, .5, 'Hz'), N('depth', 'Depth', 0, 1, .7, '%')],
    make(ctx, p) { const g = ctx.createStereoPanner(), l = lfo(ctx, p.rate, 0, g.pan); const set = q => { l.o.frequency.value = q.rate; l.g.gain.value = q.depth; }; set(p); return { in: g, out: g, set, dispose() { l.o.stop(); } }; } },
  width: { name: 'Stereo width', group: 'Space', params: [N('w', 'Width', 0, 2, 1.3, '%')], make: (ctx, p) => { const w = widener(ctx, p.w); return { in: w.in, out: w.out, set: q => w.set(q.w) }; } },
};
export function widener(ctx, v) {
  const i = G(ctx), s = ctx.createChannelSplitter(2), m = ctx.createChannelMerger(2), a = G(ctx), b = G(ctx), c = G(ctx), d = G(ctx); i.channelCount = 2; i.channelCountMode = 'explicit'; i.connect(s);
  s.connect(a, 0); s.connect(b, 1); s.connect(c, 0); s.connect(d, 1); a.connect(m, 0, 0); b.connect(m, 0, 0); c.connect(m, 0, 1); d.connect(m, 0, 1);
  const set = w => { a.gain.value = d.gain.value = (1 + w) / 2; b.gain.value = c.gain.value = (1 - w) / 2; }; set(v); return { in: i, out: m, set };
}
// Pictures for the first effects
for (const [k, v] of Object.entries({ reverb: 'room', delay: 'taps', dist: 'bend', chorus: 'wheel', flanger: 'wheel', phaser: 'wheel', trem: 'wheel', autopan: 'wheel', width: 'fan', crush: 'pixels' })) FX[k].view = v;
const EXTRA = more({ N, O, G, BQ, chain, db, sm, wetDry, lfo, worklet }); Object.defineProperty(FX.eq, 'curve2', { value: EXTRA.curve }); delete EXTRA.curve; Object.assign(FX, EXTRA); FX.delay.group = 'Echo';
export const defaults = t => Object.fromEntries(FX[t].params.map(p => [p.k, p.def]));
export const RACKS = {
  Vocals: { 'Clean lead': [['eq', { cut: 90, lm: -2, hm: 2, high: 2 }], ['comp', { thresh: -24, ratio: 3, out: -4 }], ['deess', {}], ['reverb', { size: 1.4, mix: .14 }]], 'Airy pop': [['eq', { cut: 120, lm: -3, hm: 2, high: 5 }], ['comp', { thresh: -28, ratio: 4, out: -5 }], ['deess', { amt: .6 }], ['chorus', { mix: .2 }], ['delay', { mix: .14 }], ['reverb', { size: 2.6, mix: .22 }]], 'Rap upfront': [['gate', {}], ['eq', { cut: 100, lm: -2, hm: 3, high: 2 }], ['comp', { thresh: -30, ratio: 6, attack: 3, out: -6 }], ['dist', { amt: .06, mix: .3 }], ['delay', { time: '1/4', mix: .08 }]], 'Dark melodic': [['eq', { cut: 100, hm: 1, high: -2 }], ['comp', { thresh: -28, ratio: 5, out: -5 }], ['delay', { mix: .24, tone: 2500 }], ['reverb', { size: 4, tone: 3000, mix: .3 }]], Phone: [['filter', { type: 'bandpass', freq: 1500, q: 1.2 }], ['dist', { amt: .25 }]] },
  Guitar: { 'Clean shimmer': [['comp', { out: -3 }], ['chorus', {}], ['reverb', { size: 2.4 }]], Crunch: [['amp', { gain: .35 }], ['reverb', { size: 1, mix: .12 }]], 'High gain': [['gate', { thresh: -50 }], ['amp', { gain: .85, mid: -3, out: -12 }], ['delay', { mix: .12 }]] },
  Creative: { 'Dusty tape': [['filter', { freq: 5200, q: .7 }], ['crush', { bits: 10, rate: 16000, mix: .5 }], ['chorus', { rate: .4, depth: .3, mix: .3 }]], 'Wide space': [['width', { w: 1.6 }], ['delay', { width: 1, mix: .3 }], ['reverb', { size: 6, mix: .4 }]], Underwater: [['filter', { freq: 700, q: 3 }], ['phaser', {}], ['reverb', { mix: .3 }]] },
  Drums: { Punch: [['eq', { low: 3, lm: -3, high: 2 }], ['comp', { thresh: -18, ratio: 4, attack: 20, out: -2 }]], Smash: [['comp', { thresh: -36, ratio: 12, attack: 2, out: -8 }], ['dist', { amt: .15, mix: .5 }]] },
};
Object.assign(RACKS, MORE_RACKS);

// low, lowmid, highmid, air (dB), comp, saturation, width, loudness — all at full intensity
export const MASTERS = {
  Balanced: { eq: [1.5, -1, 1, 2], comp: .5, sat: .15, w: 1.1, loud: 7 }, Loud: { eq: [2, -1.5, 2, 2.5], comp: .8, sat: .35, w: 1.05, loud: 12 }, Warm: { eq: [3, 1, -1, -1], comp: .5, sat: .5, w: 1.05, loud: 7 },
  Crisp: { eq: [0, -2, 2.5, 4.5], comp: .45, sat: .1, w: 1.15, loud: 7 }, 'Deep bass': { eq: [5, -2, .5, 1.5], comp: .6, sat: .3, w: 1.05, loud: 8 }, Panorama: { eq: [1, -1, 1, 3], comp: .4, sat: .1, w: 1.5, loud: 6 },
  Cassette: { eq: [2, 1.5, -1.5, -4], comp: .7, sat: .8, w: .9, loud: 7 }, Gentle: { eq: [.5, 0, .5, 1], comp: .2, sat: .05, w: 1, loud: 4 },
};
export function makeMaster(ctx, m) {
  const pre = G(ctx), l = BQ(ctx, 'lowshelf', 90), lm = BQ(ctx, 'peaking', 320, .8), hm = BQ(ctx, 'peaking', 3200, .8), h = BQ(ctx, 'highshelf', 9500), ul = BQ(ctx, 'lowshelf', 200), um = BQ(ctx, 'peaking', 1000, .6), uh = BQ(ctx, 'highshelf', 5000);
  const c = ctx.createDynamicsCompressor(), mk = G(ctx), dry = G(ctx), sat = G(ctx), s = ctx.createWaveShaper(), sum = G(ctx), w = widener(ctx, 1), lim = worklet(ctx, 'limit', { drive: 0, ceil: -.3 }), out = G(ctx);
  s.oversample = '2x'; s.curve = curve('Warm', .04); chain(pre, l, lm, hm, h, ul, um, uh, c, mk); chain(mk, dry, sum); chain(mk, s, sat, sum); sum.connect(w.in); w.out.connect(lim.in); lim.out.connect(out);
  const set = q => {
    const P = MASTERS[q.preset] || MASTERS.Balanced, k = q.on ? q.intensity / 10 : 0, on = q.on ? 1 : 0;
    pre.gain.value = db(on * q.input); [l, lm, hm, h].forEach((f, i) => f.gain.value = P.eq[i] * k); ul.gain.value = on * q.low; um.gain.value = on * q.mid; uh.gain.value = on * q.high;
    const th = -24 * P.comp * k, ra = 1 + 2.5 * P.comp * k; c.threshold.value = th; c.ratio.value = ra; c.knee.value = 6; c.attack.value = .02; c.release.value = .2;
    mk.gain.value = 1; const x = P.sat * k; dry.gain.value = 1 - x * .6; sat.gain.value = x * .5; w.set(1 + (P.w - 1) * k); lim.set({ drive: P.loud * k * .7, ceil: -.3 }); out.gain.value = q.vol;
  };
  // The limiter needs its first settings before an offline render begins.
  const P0 = MASTERS[m.preset] || MASTERS.Balanced; if (m.on) { lim.out.disconnect(); w.out.disconnect(); const l2 = worklet(ctx, 'limit', { drive: P0.loud * m.intensity / 10 * .7, ceil: -.3 }); lim.in = l2.in; lim.set = l2.set; w.out.connect(l2.in); l2.out.connect(out); }
  set(m); return { in: pre, out, set };
}
