// One hundred more effects. Each has a "view": the picture in visual2.js that you grab and pull.
export function more({ N, O, G, BQ, chain, db, sm, wetDry, lfo, worklet }) {
  const X = {}, add = (id, group, view, name, desc, params, make, extra = {}) => { X[id] = { name, group, desc, view, params, make, ...extra }; };
  const MIX = d => N('mix', 'Mix', 0, 1, d, '%'), OUT = d => N('out', 'Output', -24, 12, d, 'dB');
  const LOG = (k, n, a, b, d) => N(k, n, a, b, d, 'Hz', 1), shape = (ctx, f, over = '4x') => { const s = ctx.createWaveShaper(), c = new Float32Array(2049); for (let i = 0; i < 2049; i++) c[i] = f(i / 1024 - 1); s.curve = c; s.oversample = over; return s; };
  const tanh = k => x => Math.tanh(x * k) / Math.tanh(k), abs = ctx => shape(ctx, Math.abs, 'none'), delay = (ctx, t, max = 1) => { const d = ctx.createDelay(max); d.delayTime.value = t; return d; }, pan = (ctx, v) => { const p = ctx.createStereoPanner(); p.pan.value = v; return p; };
  const env = (ctx, from, amt, ...to) => { const g = G(ctx, amt); chain(from, abs(ctx), BQ(ctx, 'lowpass', 9, .5), g); to.forEach(t => g.connect(t)); return g; };

  // ---- Tone: pull the ribbon ----
  const tone = (id, name, desc, f, amt, list, min = 0) => add(id, 'Tone', 'ribbon', name, desc, [LOG('f', 'Where', Math.max(25, f / 4), Math.min(f * 4, 18000), f), N('amt', 'Amount', min, 1, amt, '%')],
    (ctx, p) => { const b = list(p.f, p.amt).map(q => BQ(ctx, ...q)); chain(...b); return { in: b[0], out: b[b.length - 1], set: q => list(q.f, q.amt).forEach(([, fr, Q, g], i) => { sm(ctx, b[i].frequency, fr); sm(ctx, b[i].Q, Q); sm(ctx, b[i].gain, g); }) }; }, { list });
  tone('air', 'Air lift', 'Opens up the very top', 10000, .5, (f, a) => [['highshelf', f, .7, a * 13], ['peaking', f * .55, 1, -a * 2]]);
  tone('warm', 'Warm glow', 'Fuller lows, softer top', 220, .5, (f, a) => [['lowshelf', f, .7, a * 8], ['highshelf', 6500, .7, -a * 6]]);
  tone('bassup', 'Bass boost', 'Big low end', 85, .5, (f, a) => [['lowshelf', f, .7, a * 11], ['peaking', f * .7, 1.2, a * 4], ['peaking', f * 3.4, 1, -a * 3]]);
  tone('mud', 'Mud cut', 'Clears a cloudy sound', 290, .5, (f, a) => [['peaking', f, 1, -a * 13]]);
  tone('present', 'Presence', 'Brings words forward', 4000, .5, (f, a) => [['peaking', f, .9, a * 9], ['peaking', f / 11, 1, -a * 2]]);
  tone('smile', 'Smile curve', 'More lows and highs, less middle', 850, .5, (f, a) => [['peaking', f, .5, -a * 9], ['lowshelf', f / 8, .7, a * 6], ['highshelf', Math.min(18000, f * 9), .7, a * 6]]);
  tone('tilt', 'Tilt', 'Tip the whole sound dark or bright', 900, .3, (f, a) => [['lowshelf', f, .5, -a * 9], ['highshelf', f, .5, a * 9]], -1);
  tone('body', 'Voice body', 'Adds chest to a thin voice', 180, .5, (f, a) => [['peaking', f, .8, a * 8], ['highpass', 60, .7, 0]]);
  tone('harsh', 'Harsh tamer', 'Takes the sting out', 3300, .5, (f, a) => [['peaking', f, 1.3, -a * 12], ['peaking', f * 2.2, 1.6, -a * 5]]);
  tone('subs', 'Sub focus', 'One tight, deep bump', 52, .5, (f, a) => [['highpass', f * .55, .7, 0], ['peaking', f, 1.5, a * 13], ['peaking', f * 2.4, 1.2, -a * 4]]);

  // ---- Voice: small speakers. Drag the edges of the window ----
  const win = (id, name, desc, lo, hi, dirt, { peak, dust = 0, hard, mix = 1, out = 0 } = {}) => add(id, 'Voice', 'window', name, desc, [LOG('lo', 'Low edge', 30, 2500, lo), LOG('hi', 'High edge', 400, 16000, hi), N('dirt', 'Dirt', 0, 1, dirt, '%'), MIX(mix)],
    (ctx, p) => { const w = wetDry(ctx), h = [0, 1].map(() => BQ(ctx, 'highpass', p.lo)), l = [0, 1].map(() => BQ(ctx, 'lowpass', p.hi)), pre = G(ctx), s = shape(ctx, hard ? x => Math.max(-.7, Math.min(.7, x * 1.4)) : tanh(2)), g = G(ctx), pk = peak ? BQ(ctx, 'peaking', ...peak) : G(ctx); chain(w.i, ...h, pre, s, g, ...l, pk); let e = pk; if (dust) { const d = worklet(ctx, 'dust', { amt: dust, mix: .35, hiss: dust * 6, size: .3 }); pk.connect(d.in); e = d.out; } e.connect(w.w);
      const set = q => { h.forEach(b => sm(ctx, b.frequency, q.lo)); l.forEach(b => sm(ctx, b.frequency, Math.max(q.hi, q.lo * 1.3))); const k = .5 + q.dirt * 12; pre.gain.value = k; g.gain.value = db(out) * 1.15 / Math.pow(k, .72); w.mix(q.mix); }; set(p); return { in: w.i, out: w.o, set }; });
  win('oldphone', 'Old phone', 'Thin and nasal, like a landline', 420, 3000, .25, { peak: [1700, 1.2, 5], out: -6 });
  win('mega', 'Megaphone', 'Loud, hard and honky', 550, 4200, .65, { peak: [1250, 2, 8], hard: 1, out: -2 });
  win('walkie', 'Walkie-talkie', 'Clipped speech with hiss', 600, 2700, .8, { dust: .5, hard: 1, out: -2 });
  win('oldradio', 'Old radio', 'A small wooden radio', 250, 4600, .35, { peak: [800, .9, 4], dust: .25, out: -8 });
  win('gramo', 'Gramophone', 'A very old record', 320, 2400, .4, { peak: [950, 3, 7], dust: .9, out: -7 });
  win('nextroom', 'Next room', 'Heard through a wall', 45, 520, .05, { out: -8 });
  win('tincan', 'Tin can', 'A cup on a string', 700, 5200, .3, { peak: [2300, 7, 13], out: -3 });

  // ---- Voice: a mouth you open and shape ----
  const VOW = [[800, 1150, 2900], [400, 1700, 2600], [300, 2200, 3000], [450, 800, 2830], [325, 700, 2700]], form = (v, z) => { const i = Math.min(3, Math.floor(v)), f = v - i; return VOW[i].map((a, k) => a * Math.pow(VOW[i + 1][k] / a, f) * Math.pow(2, z)); };
  const mouth = (id, name, desc, d, o = {}) => add(id, 'Voice', 'mouth', name, desc, [N('vowel', 'Vowel', 0, 4, d.vowel), N('size', 'Throat', -.7, .7, d.size, 'oct'), ...(o.move ? [N('rate', o.env ? 'Reaction' : 'Speed', .2, 8, d.rate, o.env ? '' : 'Hz')] : []), MIX(d.mix)],
    (ctx, p) => { const w = wetDry(ctx), f = form(p.vowel, p.size).map(q => BQ(ctx, 'bandpass', q, 7)), s = G(ctx, o.drive ? 1 : 3.2), stop = []; let head = w.i; if (o.drive) { const k = shape(ctx, tanh(5)); head.connect(k); head = k; } f.forEach((b, i) => { const g = G(ctx, [1, .75, .45][i]); head.connect(b).connect(g).connect(s); }); const low = BQ(ctx, 'lowpass', 180), lg = G(ctx, .25); head.connect(low).connect(lg).connect(s); s.connect(w.w); let mv, l;
      if (o.env) mv = env(ctx, w.i, 0, f[0].detune, f[1].detune); else if (o.move) { l = lfo(ctx, p.rate, 900, f[0].detune); const inv = G(ctx, -1.2); l.g.connect(inv).connect(f[1].detune); stop.push(l.o); }
      const set = q => { form(q.vowel, q.size).forEach((v, i) => sm(ctx, f[i].frequency, v)); if (mv) mv.gain.value = q.rate * 1500; if (l) l.o.frequency.value = q.rate; w.mix(q.mix); }; set(p); return { in: w.i, out: w.o, set, dispose() { stop.forEach(x => x.stop()); } }; }, { move: o.move });
  mouth('vowels', 'Vowel morph', 'Slide between A, E, I, O and U', { vowel: 0, size: 0, mix: .8 });
  mouth('talkwah', 'Talking wah', 'Opens wider when you get louder', { vowel: 3.4, size: 0, rate: 3, mix: .85 }, { move: 1, env: 1 });
  mouth('yahyah', 'Yah-yah', 'A mouth that keeps moving', { vowel: 1, size: .1, rate: 2.5, mix: .8 }, { move: 1 });
  mouth('monster', 'Monster mouth', 'A huge, growling throat', { vowel: 3, size: -.6, mix: .9 }, { drive: 1 });

  // ---- Texture: strings you tune by dragging ----
  const str = (id, name, desc, base, v, ringT, mix, o = {}) => add(id, 'Texture', 'strings', name, desc, [N('a', 'String 1', -12, 24, v[0], 'st'), N('b', 'String 2', -12, 24, v[1], 'st'), N('c', 'String 3', -12, 24, v[2], 'st'), N('ring', 'Ring', .1, 6, ringT, 's'), MIX(mix)],
    (ctx, p) => { const m = q => ({ v: [q.a, q.b, q.c].map(Math.round), base, ring: q.ring, mix: q.mix, ...o }), n = worklet(ctx, 'strings', m(p)); return { ...n, set: q => n.set(m(q)) }; }, { base });
  str('strings3', 'Ringing strings', 'Three strings hum along', 48, [0, 7, 12], 1.4, .4, { tone: .6 });
  str('glass', 'Glass bowls', 'Clear, high and long', 72, [0, 4, 11], 3.5, .35, { tone: .95 });
  str('pipe', 'Metal pipe', 'Sung through a pipe', 45, [0, 1, 13], .35, .5, { tone: .8, odd: 1 });
  str('sitar', 'Sitar buzz', 'Strings with a rattle', 50, [0, 7, 14], 1.8, .4, { tone: .9, buzz: 1 });
  str('chordbell', 'Chord bells', 'Turns hits into a chord', 60, [3, 7, 10], 2.2, .4, { tone: .75 });

  // ---- Rhythm: paint sixteen steps ----
  const RATES = { '1/8': .5, '1/16': .25, '1/32': .125 }, step = (id, name, desc, mode, s, rate = '1/16', mix = 1) => add(id, 'Rhythm', 'steps', name, desc, [O('rate', 'Step', Object.keys(RATES), rate), ...[...s].map((c, i) => ({ ...N('s' + (i + 1), 'Step ' + (i + 1), 0, 1, +c / 9, '%'), hide: 1 })), MIX(mix)],
    (ctx, p, env) => { const m = q => ({ mode, bpm: env.bpm, rate: RATES[q.rate], mix: q.mix, s: Array.from({ length: 16 }, (_, i) => q['s' + (i + 1)]) }), n = worklet(ctx, 'rhythm', { ...m(p), t0: env.t0, b0: env.b0 }); return { ...n, set: q => n.set(m(q)), beat: (t, b) => n.set({ beat: { t, b } }) }; }, { mode });
  step('trance', 'Trance gate', 'Chops the sound into a beat', 'gate', '9090990909909090');
  step('stepfilter', 'Step filter', 'A new brightness every step', 'filter', '3595739436859472');
  step('steppan', 'Step pan', 'Jumps from side to side', 'pan', '1809270918902709');
  step('stepcrush', 'Step crush', 'Breaks up on some steps', 'crush', '0040006000500079');
  step('stutter', 'Stutter', 'Repeats tiny pieces', 'stutter', '0004000700040059', '1/8');
  step('backspin', 'Backspin', 'Plays steps backwards', 'back', '0009000000090099', '1/8');
  step('tapestop', 'Tape stop', 'Slows down like a stopping tape', 'stop', '0000000900000099', '1/8');
  step('stepdrive', 'Step drive', 'Distorts to the beat', 'drive', '7030503070305090');

  // ---- Rhythm: bend the pump ----
  const LONG = { '1/8': .5, '1/4': 1, '1/2': 2, '1 bar': 4 }, pump = (id, name, desc, rate, d, h, b, flip) => add(id, 'Rhythm', 'pump', name, desc, [O('rate', 'Every', Object.keys(LONG), rate), N('depth', 'Depth', 0, 1, d, '%'), N('hold', 'Hold', 0, .8, h, '%'), N('bend', 'Bend', .3, 5, b)],
    (ctx, p, env) => { const m = q => ({ mode: 'pump', bpm: env.bpm, rate: LONG[q.rate], depth: q.depth, hold: q.hold, bend: q.bend, flip }), n = worklet(ctx, 'rhythm', { ...m(p), t0: env.t0, b0: env.b0 }); return { ...n, set: q => n.set(m(q)), beat: (t, b) => n.set({ beat: { t, b } }) }; }, { flip });
  pump('pumper', 'Sidechain pump', 'Ducks on every beat, like club music', '1/4', .8, .06, 1.6);
  pump('breath', 'Slow breath', 'Swells in and out over a bar', '1 bar', .7, .05, 1.2);
  pump('bounce', 'Offbeat bounce', 'Falls away after each hit', '1/4', .75, .15, 1.8, 1);

  // ---- Pitch: drag each voice up or down ----
  const pit = (id, name, desc, v, mix, o = {}) => add(id, 'Pitch', 'ladder', name, desc, [...v.map((q, i) => N('v' + (i + 1), v.length > 1 ? 'Voice ' + (i + 1) : 'Pitch', -(o.span || 12), o.span || 12, q, 'st')), ...(o.fb ? [N('fb', 'Repeats', 0, .8, o.fb, '%')] : []), MIX(mix)],
    (ctx, p) => { const m = q => ({ v: v.map((_, i) => o.fine ? q['v' + (i + 1)] : Math.round(q['v' + (i + 1)])), mix: o.verb ? 1 : q.mix, fb: q.fb || 0, gap: o.gap || 0 }), n = worklet(ctx, 'shift', m(p)); if (!o.verb) return { ...n, set: q => n.set(m(q)) };
      const w = wetDry(ctx), c = ctx.createConvolver(); c.normalize = false; c.buffer = room(ctx.sampleRate, 'hall', 4, 9000); w.i.connect(n.in); n.out.connect(c).connect(w.w); w.mix(p.mix); return { in: w.i, out: w.o, set: q => { w.mix(q.mix); n.set(m(q)); } }; }, { voices: v.length, fine: o.fine });
  pit('octdown', 'Octave under', 'Adds a voice an octave down', [-12], .45);
  pit('octup', 'Octave over', 'Adds a voice an octave up', [12], .35);
  pit('chip', 'Chipmunk', 'Small and squeaky', [7], 1);
  pit('deep', 'Deep voice', 'Slow giant', [-5], 1);
  pit('fifth', 'Power fifth', 'A fifth above, for hooks', [7], .4);
  pit('choir', 'Choir stack', 'Three extra singers', [-12, 7, 12], .45);
  pit('double', 'Micro double', 'Two near copies, left and right', [-.12, .12], .5, { fine: 1, span: 1, gap: .012 });
  pit('fall', 'Falling echo', 'Each repeat drops lower', [-3], .4, { fb: .55, gap: .25 });
  pit('shimmer', 'Shimmer', 'A glowing octave in a big hall', [12, 7], .35, { verb: 1 });

  // ---- Motion: spin the wheel ----
  const RING = (id, name, desc, rate, depth, make) => add(id, 'Texture', 'wheel', name, desc, [LOG('rate', 'Pitch', 5, 2000, rate), N('depth', 'Depth', 0, 1, depth, '%')], (ctx, p) => { const g = G(ctx, 1), m = G(ctx, 0), oc = make(ctx, m.gain), i = G(ctx), o = G(ctx); i.connect(g).connect(o); i.connect(m).connect(o); const set = q => { oc.forEach(([n, k, a]) => { n.frequency.value = q.rate * k; a.gain.value = q.depth * a.lv; }); g.gain.value = 1 - q.depth; }; set(p); return { in: i, out: o, set, dispose() { oc.forEach(([n]) => n.stop()); } }; }, { hum: 1 });
  const osc = (ctx, type, k, lv, to) => { const l = lfo(ctx, 100, 0, to); l.o.type = type; l.g.lv = lv; return [l.o, k, l.g]; };
  RING('ringmod', 'Ring modulator', 'Clangy, science fiction', 220, .6, (c, t) => [osc(c, 'sine', 1, 1.3, t)]);
  RING('robot', 'Robot voice', 'Buzzing machine speech', 62, .85, (c, t) => [osc(c, 'sawtooth', 1, 1.4, t)]);
  RING('tinbot', 'Tin robot', 'Harsh and hollow', 32, .9, (c, t) => [osc(c, 'square', 1, 1, t)]);
  RING('drift', 'Radio drift', 'A station that will not tune in', 600, .5, (c, t) => { const a = osc(c, 'sine', 1, 1.3, t), l = lfo(c, .23, 380, a[0].frequency); const st = a[0].stop.bind(a[0]); a[0].stop = () => { st(); l.o.stop(); }; return [a]; });
  RING('bell', 'Bell tone', 'Turns notes into bells', 640, .5, (c, t) => [osc(c, 'sine', 1, .9, t), osc(c, 'sine', 2.76, .6, t)]);
  const spin = (id, name, desc, rate, depth, mix, max, build) => add(id, 'Motion', 'wheel', name, desc, [N('rate', 'Speed', .05, max, rate, 'Hz', 1), N('depth', 'Depth', 0, 1, depth, '%'), ...(mix == null ? [] : [MIX(mix)])], (ctx, p) => { const w = wetDry(ctx), L = [], osc = (k, a, ...t) => { const l = lfo(ctx, 1, 0, ...t); L.push([l, k, a]); return l; }, extra = build(ctx, w, osc); const set = q => { L.forEach(([l, k, a]) => { l.o.frequency.value = Math.min(40, q.rate * k); l.g.gain.value = typeof a === 'function' ? a(q) : a * q.depth; }); extra?.(q); w.mix(q.mix ?? 1); }; set(p); return { in: w.i, out: w.o, set, dispose() { L.forEach(([l]) => l.o.stop()); } }; });
  spin('rotary', 'Rotary speaker', 'A spinning organ speaker', 5.5, .6, .9, 10, (c, w, o) => { const x = BQ(c, 'lowpass', 800), y = BQ(c, 'highpass', 800), d = delay(c, .004), p = pan(c, 0), g = G(c), p2 = pan(c, 0); chain(w.i, y, d, g, p, w.w); chain(w.i, x, p2, w.w); o(1, .0011, d.delayTime); o(1, .8, p.pan); o(1, .35, g.gain); o(.13, .5, p2.pan); });
  spin('vibrato', 'Vibrato', 'Shakes the pitch', 5, .35, null, 12, (c, w, o) => { const d = delay(c, .008); chain(w.i, d, w.w); o(1, q => q.depth * .012 / q.rate, d.delayTime); });
  spin('wobtape', 'Tape wobble', 'A worn cassette', .7, .5, null, 4, (c, w, o) => { const d = delay(c, .02), l = BQ(c, 'lowpass', 9000); chain(w.i, d, l, w.w); o(1, .0035, d.delayTime); o(3.7, .0007, d.delayTime); o(.31, .004, d.delayTime); });
  spin('vhs', 'Video flutter', 'Shaky old video sound', 6, .5, null, 14, (c, w, o) => { const d = delay(c, .008), l = BQ(c, 'lowpass', 6000), h = BQ(c, 'highpass', 120), g = G(c); chain(w.i, d, h, l, g, w.w); o(1, .0006, d.delayTime); o(1.73, .0004, d.delayTime); o(.4, .15, g.gain); });
  spin('sweep', 'Slow sweep', 'The filter opens and closes', .12, .7, null, 2, (c, w, o) => { const l = BQ(c, 'lowpass', 1400, 2.5); chain(w.i, l, w.w); o(1, 2900, l.detune); });
  spin('wobble', 'Wobble', 'Growling, moving bass', 3, .7, null, 12, (c, w, o) => { const l = BQ(c, 'lowpass', 520, 6), l2 = BQ(c, 'lowpass', 900), g = G(c, 1.1); chain(w.i, l, l2, g, w.w); o(1, 2600, l.detune, l2.detune); });
  spin('ensemble', 'Ensemble', 'One voice becomes a group', .6, .5, .55, 4, (c, w, o) => { [[1, -.9, .017], [1.21, 0, .023], [.83, .9, .029]].forEach(([k, v, t], i) => { const d = delay(c, t), p = pan(c, v), g = G(c, .7); chain(w.i, d, g, p, w.w); o(k, (i % 2 ? -1 : 1) * .005, d.delayTime); o(k * 6.1, .0004, d.delayTime); }); });
  spin('jet', 'Jet sweep', 'A plane passing over', .15, .8, .6, 3, (c, w, o) => { const d = delay(c, .0035), f = G(c, -.75); chain(w.i, d, w.w); chain(d, f, d); o(1, .003, d.delayTime); });

  // ---- Space: move the sound around your head ----
  const head = (id, name, desc, x, y, o, build) => add(id, 'Space', 'head', name, desc, [N('x', 'Side', -1, 1, x), N('y', 'Distance', 0, 1, y, '%'), ...(o.rate ? [N('rate', 'Speed', .03, 3, o.rate, 'Hz', 1)] : []), ...(o.mix ? [MIX(o.mix)] : [])], build, { orbit: !!o.rate, twin: o.twin });
  const p3 = ctx => { const n = ctx.createPanner(); n.panningModel = 'HRTF'; n.distanceModel = 'linear'; n.rolloffFactor = 0; n.positionZ.value = -1; return n; }, far = (ctx, i, to) => { const l = BQ(ctx, 'lowpass', 18000), g = G(ctx), c = ctx.createConvolver(), r = G(ctx, 0); c.normalize = false; c.buffer = room(ctx.sampleRate, 'room', 1.2, 5000); chain(i, l, g, to); chain(l, c, r, to); return y => { l.frequency.value = 18000 * Math.pow(.12, y); g.gain.value = 1 - y * .75; r.gain.value = y * .45; }; };
  head('place3d', '3D place', 'Put the sound anywhere around you', .5, .25, {}, (ctx, p) => { const i = G(ctx), n = p3(ctx), o = G(ctx, 1.3), f = far(ctx, i, n); n.connect(o); const set = q => { const a = q.x * Math.PI * .95; sm(ctx, n.positionX, Math.sin(a)); sm(ctx, n.positionZ, -Math.cos(a)); f(q.y); }; set(p); return { in: i, out: o, set }; });
  head('orbit', 'Orbit', 'Circles around your head', 0, .2, { rate: .25 }, (ctx, p) => { const i = G(ctx), n = p3(ctx), o = G(ctx, 1.3), f = far(ctx, i, n); n.positionZ.value = 0; n.connect(o); const a = lfo(ctx, p.rate, 1, n.positionX), d = delay(ctx, .25 / p.rate, 10), b = G(ctx, 1); a.o.connect(d).connect(b).connect(n.positionZ); const set = q => { a.o.frequency.value = q.rate; d.delayTime.value = Math.min(9.9, .25 / q.rate); n.positionY.value = q.x; f(q.y); }; set(p); return { in: i, out: o, set, dispose() { a.o.stop(); } }; });
  head('faraway', 'Far away', 'Down the end of a corridor', 0, .7, {}, (ctx, p) => { const i = G(ctx), o = pan(ctx, p.x), f = far(ctx, i, o); const set = q => { f(q.y); sm(ctx, o.pan, q.x); }; set(p); return { in: i, out: o, set }; });
  head('close', 'Close whisper', 'Right up at your ear', .15, .1, {}, (ctx, p) => { const c = ctx.createDynamicsCompressor(), l = BQ(ctx, 'lowshelf', 190), h = BQ(ctx, 'highshelf', 7000), o = pan(ctx, p.x), g = G(ctx, .6); c.threshold.value = -34; c.ratio.value = 5; c.attack.value = .004; c.release.value = .14; chain(c, l, h, g, o); const set = q => { const k = 1 - q.y; l.gain.value = 6 * k; h.gain.value = 7 * k; g.gain.value = .35 + .3 * k; sm(ctx, o.pan, q.x); }; set(p); return { in: c, out: o, set, gr: () => c.reduction }; });
  head('sides', 'Twin sides', 'Copies on both sides, you in the middle', .8, .4, { mix: .45, twin: 1 }, (ctx, p) => { const w = wetDry(ctx), a = delay(ctx, .017), b = delay(ctx, .029), l = pan(ctx, -.8), r = pan(ctx, .8), hi = BQ(ctx, 'highpass', 180); chain(w.i, hi, a, l, w.w); chain(hi, b, r, w.w); const set = q => { const s = Math.abs(q.x); l.pan.value = -s; r.pan.value = s; a.delayTime.value = .009 + q.y * .02; b.delayTime.value = .014 + q.y * .034; w.mix(q.mix); }; set(p); return { in: w.i, out: w.o, set }; });
  head('ears', 'Ear to ear', 'Wide, using tiny time gaps', .5, .3, {}, (ctx, p) => { const i = G(ctx), a = delay(ctx, 0), b = delay(ctx, 0), m = ctx.createChannelMerger(2), z = BQ(ctx, 'highshelf', 3500), z2 = BQ(ctx, 'highshelf', 3500); i.channelCount = 1; i.channelCountMode = 'explicit'; const e = G(ctx), f = far(ctx, i, e); e.connect(a).connect(z).connect(m, 0, 0); e.connect(b).connect(z2).connect(m, 0, 1); const set = q => { a.delayTime.value = Math.max(0, q.x) * .018; b.delayTime.value = Math.max(0, -q.x) * .018; z.gain.value = -4 * Math.max(0, q.x); z2.gain.value = -4 * Math.max(0, -q.x); f(q.y); }; set(p); return { in: i, out: m, set }; });

  // ---- Space: stretch the room ----
  const irs = new Map(); function room(sr, kind, size, tone) {
    const key = [sr, kind, size.toFixed(1), Math.round(tone / 500)].join(); if (irs.has(key)) return irs.get(key); if (irs.size > 40) irs.delete(irs.keys().next().value);
    const n = Math.max(2000, Math.floor(sr * size)), b = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: sr }); let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 1073741823.5 - 1, K = { room: [.004, .5], plate: [0, 0], hall: [.025, .35], cathedral: [.05, .25], stadium: [.09, .5], cave: [.03, .6], tiles: [.002, 1], gated: [0, .2], reverse: [0, 0], spring: [.02, 0] }[kind];
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c), pre = Math.floor(K[0] * sr); let lp = 0, e = 0;
      for (let i = pre; i < n; i++) {
        const t = (i - pre) / (n - pre); let v = kind === 'gated' ? (t < .75 ? 1 - t * .3 : Math.exp(-(t - .75) * 60)) : kind === 'reverse' ? Math.pow(t, 3) * (t > .985 ? (1 - t) / .015 : 1) : Math.exp(-6.9 * t); if (kind === 'cathedral' || kind === 'hall') v *= Math.min(1, t * (kind === 'hall' ? 60 : 25)); if (kind === 'cave') v *= .5 + .5 * Math.cos(t * size * 9 + c); if (kind === 'stadium') v *= .35 + .65 * Math.pow(Math.max(0, Math.cos(t * size * 14)), 6);
        const f = tone * (kind === 'plate' || kind === 'gated' || kind === 'reverse' ? 1 : 1 - .75 * t), a = Math.exp(-2 * Math.PI * f / sr); lp = rnd() * (1 - a) + lp * a; d[i] = kind === 'spring' ? 0 : lp * v;
      }
      if (kind === 'spring') for (let r = 0; r < 26; r++) { const st = pre + r * sr * (.037 + c * .0021), g = Math.pow(.001, r * .039 / size), L = sr * (.03 + r * .004); let ph = 0; for (let i = 0; i < L && st + i < n; i++) { const q = i / L; ph += Math.min(tone, 200 + 4200 * q * q) / sr; d[Math.floor(st + i)] += Math.sin(ph * 6.2832) * g * Math.sin(Math.PI * q) * (r % 2 ? -1 : 1) / Math.sqrt(1 + r * .15); } }
      const top = Math.max(...d.subarray(0, Math.min(n, sr)).map(Math.abs)); for (let r = 0; r < 7; r++) d[Math.min(n - 1, Math.floor(pre + (.003 + r * r * .0016 + (rnd() + 1) * .004) * sr * (1 + size * .25)))] += rnd() * top * 6 * K[1]; for (const v of d) e += v * v; const g = 1 / Math.sqrt(e || 1); for (let i = 0; i < n; i++) d[i] *= g;
    }
    irs.set(key, b); return b;
  }
  const verb = (id, name, desc, kind, size, toneF, mix, max = 8) => add(id, 'Space', 'room', name, desc, [N('size', 'Length', .2, max, size, 's'), LOG('tone', 'Tone', 1000, 14000, toneF), MIX(mix)],
    (ctx, p) => { const w = wetDry(ctx), c = ctx.createConvolver(); c.normalize = false; chain(w.i, c, w.w); let last, tm; const load = q => { const b = room(ctx.sampleRate, kind, q.size, q.tone); if (b !== last) c.buffer = last = b; }; load(p); w.mix(p.mix); return { in: w.i, out: w.o, set: q => { w.mix(q.mix); clearTimeout(tm); tm = setTimeout(() => load({ ...q }), 120); }, dispose() { clearTimeout(tm); } }; }, { kind });
  verb('smallroom', 'Small room', 'Close walls, natural', 'room', .5, 7000, .25, 2); verb('plate', 'Studio plate', 'Smooth and bright, made for vocals', 'plate', 1.8, 10000, .22); verb('hall', 'Concert hall', 'Wide and rich', 'hall', 2.8, 6500, .28); verb('cathedral', 'Cathedral', 'Huge stone space', 'cathedral', 6.5, 5000, .35); verb('spring', 'Spring tank', 'Boingy, like a guitar amp', 'spring', 2, 5000, .3, 4);
  verb('stadium', 'Stadium', 'Slaps back from far seats', 'stadium', 3.2, 5000, .3); verb('tiles', 'Bathroom tiles', 'Hard, shiny walls', 'tiles', .9, 13000, .3, 2); verb('cave', 'Cave', 'Dark and dripping', 'cave', 4.5, 2600, .4); verb('gated', 'Gated room', 'Big, then suddenly gone', 'gated', .45, 9000, .35, 1.5); verb('revroom', 'Reverse room', 'Swells up into each word', 'reverse', .9, 8000, .4, 2.5);

  // ---- Echo: drag the bouncing balls ----
  const BEATS = { '1/16': .25, '1/8': .5, '1/8 triplet': 1 / 3, '1/8 dotted': .75, '1/4': 1, '1/4 dotted': 1.5, '1/2': 2 };
  const echo = (id, name, desc, time, fb, toneF, mix, o = {}) => add(id, 'Echo', 'taps', name, desc, [typeof time === 'number' ? N('ms', 'Time', 40, 1000, time, 'ms', 1) : O('time', 'Time', Object.keys(BEATS), time), N('fb', 'Repeats', 0, .92, fb, '%'), LOG('tone', 'Tone', 500, 14000, toneF), MIX(mix)],
    (ctx, p, env0) => { const w = wetDry(ctx), i = G(ctx), a = delay(ctx, .3, 4), b = delay(ctx, .3, 4), f = G(ctx), t = BQ(ctx, 'lowpass', p.tone), h = BQ(ctx, 'highpass', o.cut || 60), s = o.drive ? shape(ctx, x => Math.tanh(x * (1 + o.drive * 2)) / (1 + o.drive * 2), '2x') : G(ctx), duck = G(ctx), W = o.wide || 0, pa = pan(ctx, -W), pb = pan(ctx, W), L = []; i.channelCount = 1; i.channelCountMode = 'explicit'; chain(w.i, i, a); duck.connect(w.w); const g2 = G(ctx, o.wide ? 1 : 0);
      if (o.wide) { chain(a, t, h, s, b, f, a); chain(s, pa, duck); chain(b, pb, duck); } else { chain(a, t, h, s, f, a); chain(s, duck); }
      if (o.multi) [[.5, .7, .6], [1.5, -.7, .45], [2.25, .3, .3]].forEach(([k, v, lv]) => { const d = delay(ctx, .1, 4), g = G(ctx, lv), q = pan(ctx, v); chain(i, d, g, q, duck); L.push([d, k]); });
      const wob = o.wob && lfo(ctx, o.wob[0], o.wob[1], a.delayTime), dk = o.duck && env(ctx, w.i, -o.duck, duck.gain); const set = q => { const d = Math.min(3.9, q.ms ? q.ms / 1000 : BEATS[q.time] * 60 / env0.bpm); a.delayTime.value = b.delayTime.value = d; L.forEach(([n, k]) => n.delayTime.value = Math.min(3.9, d * k)); f.gain.value = q.fb; t.frequency.value = q.tone; w.mix(q.mix); }; set(p); return { in: w.i, out: w.o, set, dispose() { wob && wob.o.stop(); } }; }, { wide: o.wide || 0, beats: BEATS });
  echo('slap', 'Slapback', 'One quick repeat, vintage style', 110, .08, 6000, .3); echo('tapeecho', 'Tape echo', 'Warm repeats that drift', '1/8 dotted', .45, 3200, .28, { drive: .5, wob: [.8, .0012], cut: 140 }); echo('dub', 'Dub echo', 'Dark and nearly endless', '1/4 dotted', .74, 1500, .35, { drive: .9, cut: 220 }); echo('ping', 'Ping-pong', 'Bounces left and right', '1/8', .5, 7000, .28, { wide: 1 });
  echo('multitap', 'Multi tap', 'Several echoes around you', '1/8 triplet', .3, 7000, .3, { multi: 1 }); echo('lofiecho', 'Phone echo', 'Small, scratchy repeats', '1/4', .4, 2400, .3, { cut: 700, drive: 1 }); echo('duckecho', 'Polite echo', 'Waits until you stop singing', '1/4', .45, 6000, .4, { duck: 4, wide: .6 }); echo('space', 'Space echo', 'Swirling, swimming trails', '1/8 dotted', .62, 4200, .34, { wide: .8, wob: [.27, .004], drive: .3 });

  // ---- Drive: bend the line ----
  const bend = (id, name, desc, fn, amt, sym, toneF, out, { band, mix = 1 } = {}) => add(id, 'Drive', 'bend', name, desc, [N('amt', 'Drive', 0, 1, amt, '%'), N('sym', 'Lean', -1, 1, sym), LOG('tone', 'Tone', 800, 18000, toneF), MIX(mix), OUT(out)],
    (ctx, p) => { const w = wetDry(ctx), s = ctx.createWaveShaper(), dc = BQ(ctx, 'highpass', 18), t = BQ(ctx, 'lowpass', p.tone), g = G(ctx), b = band && BQ(ctx, ...band), keep = band && BQ(ctx, band[0] === 'lowpass' ? 'highpass' : 'lowpass', band[1]); s.oversample = '4x'; chain(...[w.i, b, s, dc, t, g, w.w].filter(Boolean)); if (keep) chain(w.i, keep, w.w); let last; const set = q => { const k = q.amt.toFixed(2) + q.sym.toFixed(2); if (k !== last) { last = k; s.curve = curve2(fn, q.amt, q.sym); } sm(ctx, t.frequency, q.tone); g.gain.value = db(q.out); w.mix(q.mix); }; set(p); return { in: w.i, out: w.o, set }; }, { fn });
  const cl = x => Math.max(-1, Math.min(1, x)), curve2 = (fn, a, y) => { const c = new Float32Array(2049); let m = 0; const z = fn(y * .3 * a, a); for (let i = 0; i < 2049; i++) { c[i] = fn(i / 1024 - 1 + y * .3 * a, a) - z; m = Math.max(m, Math.abs(c[i])); } for (let i = 0; i < 2049; i++) c[i] *= .9 / (m || 1); return c; }; add.curve = curve2;
  bend('softclip', 'Soft clip', 'Smooth, musical push', (x, a) => Math.tanh(x * (1 + a * 9)), .3, 0, 14000, -8); bend('hardclip', 'Hard clip', 'Flat tops, aggressive', (x, a) => cl(x * (1 + a * 16)), .35, 0, 9000, -13); bend('foldback', 'Foldback', 'The wave folds in on itself', (x, a) => Math.sin(x * (1.2 + a * 12)), .35, 0, 9000, -8); bend('octfuzz', 'Octave fuzz', 'Screaming, an octave up', (x, a) => Math.tanh((Math.abs(x) * 1.6 - .4 * (1 - a) * (x < 0 ? -1 : 1) * Math.abs(x)) * (1 + a * 9)), .4, 0, 5500, -10);
  bend('tapeheat', 'Tape heat', 'Thick and round', (x, a) => x * (1 + a * 5) / (1 + Math.abs(x) * a * 5), .45, .3, 10000, -3); bend('exciter', 'Exciter', 'New sparkle on top', (x, a) => Math.tanh(x * (2 + a * 16)), .35, .5, 17000, -13, { band: ['highpass', 3200], mix: .5 }); bend('bassgrit', 'Bass grit', 'Dirt on the lows only', (x, a) => Math.tanh(x * (1.5 + a * 12)), .4, .2, 2500, -7, { band: ['lowpass', 320], mix: .6 });

  // ---- Dynamics: squeeze the wave ----
  const jaws = (id, name, desc, sq, sp, out, o = {}) => add(id, 'Dynamics', 'jaws', name, desc, [N('squeeze', 'Squeeze', 0, 1, sq, '%'), N('speed', 'Speed', 0, 1, sp, '%'), ...(o.mix ? [MIX(o.mix)] : []), OUT(out)],
    (ctx, p) => { const w = wetDry(ctx), c = ctx.createDynamicsCompressor(), g = G(ctx), c2 = o.two && ctx.createDynamicsCompressor(); chain(...[w.i, c, c2, g, w.w].filter(Boolean)); const set = q => { const s = q.squeeze; c.threshold.value = -6 - s * (o.deep || 34); c.ratio.value = 1 + s * (o.ratio || 5); c.knee.value = o.knee ?? 12; c.attack.value = .06 * Math.pow(.02, q.speed); c.release.value = .6 * Math.pow(.1, q.speed); if (c2) { c2.threshold.value = -14 - s * 14; c2.ratio.value = 8; c2.attack.value = .001; c2.release.value = .06; } g.gain.value = db(q.out); w.mix(q.mix ?? 1); }; set(p); return { in: w.i, out: w.o, set, gr: () => c.reduction + (c2 ? c2.reduction : 0) }; });
  jaws('leveler', 'Leveler', 'Slowly evens out loud and quiet', .5, .2, -3, { ratio: 3, knee: 24 }); jaws('glue', 'Glue', 'Holds a mix together', .3, .35, -1, { ratio: 2, knee: 16 }); jaws('lock', 'Vocal lock', 'Keeps a voice right in front', .6, .7, -7, { two: 1 }); jaws('smash', 'Parallel smash', 'Crushed copy under the clean one', .85, .85, -8, { mix: .4, ratio: 18, deep: 42, knee: 3 });
  add('snap', 'Dynamics', 'jaws', 'Snap and sustain', 'Sharper hits, longer tails', [N('punch', 'Snap', -1, 1, .4, '%'), N('tail', 'Sustain', -1, 1, 0, '%')], (ctx, p) => worklet(ctx, 'snap', p), { snap: 1 });

  // ---- Texture: push the cloud ----
  const cloud = (id, name, desc, size, amt, mix, names, build, max = 1) => add(id, 'Texture', 'cloud', name, desc, [N('size', names[0], .03, max, size, names[2] || 's'), N('amt', names[1], 0, 1, amt, '%'), MIX(mix)], (ctx, p) => { const [n, e] = build, m = q => ({ ...q, ...e }), k = worklet(ctx, n, m(p)); return { ...k, set: q => k.set(m(q)) }; });
  cloud('graincloud', 'Grain cloud', 'Scatters the sound into dots', .12, .5, .5, ['Dot size', 'How many'], ['grains', { back: .5, notes: [0, 0, 12] }], .4); cloud('haze', 'Frozen haze', 'A slow blur that hangs in the air', .7, .6, .45, ['Blur', 'Thickness'], ['grains', { back: 3, notes: [0, 0, 12, -12] }], 1.2);
  cloud('whisper', 'Whisper maker', 'Turns singing into breath', .1, .5, .8, ['Smoothness', 'Air', '%'], ['speak', {}]); cloud('synthvoice', 'Synth voice', 'Your words, played by a chord', .15, .3, .9, ['Smoothness', 'Air', '%'], ['speak', { notes: [45, 52, 57, 60] }]); cloud('vinyl', 'Vinyl dust', 'Crackle from an old record', .3, .4, .5, ['Dust size', 'How much', '%'], ['dust', { hiss: .5 }]);
  X.curve = curve2; return X;
}

// Twenty new starting points.
export const MORE_RACKS = {
  'New vocals': {
    'Radio-ready': [['eq', { cut: 95, lm: -2.5, hm: 1.5, high: 2 }], ['lock', { squeeze: .5 }], ['deess', { amt: .5 }], ['exciter', { mix: .3 }], ['plate', { mix: .16 }]], 'Bedroom pop': [['body', { amt: .35 }], ['leveler', {}], ['double', { mix: .45 }], ['wobtape', { depth: .15 }], ['smallroom', { mix: .22 }]], 'Trap star': [['eq', { cut: 120, lm: -3, high: 3 }], ['lock', { squeeze: .7 }], ['deess', { amt: .6 }], ['duckecho', { mix: .3 }], ['hall', { size: 2.2, mix: .16 }]], 'Intimate whisper': [['close', { y: 0, x: 0 }], ['deess', { amt: .7 }], ['plate', { size: 1.1, mix: .1 }]],
    'Stadium anthem': [['eq', { cut: 100, lm: -2, hm: 2.5 }], ['lock', {}], ['choir', { mix: .28 }], ['stadium', { mix: .26 }]], 'Soul gold': [['tapeheat', { amt: .3 }], ['leveler', { squeeze: .4 }], ['warm', { amt: .3 }], ['plate', { size: 2.2, tone: 7000, mix: .2 }]], 'Drill dark': [['eq', { cut: 110, hm: 2, high: -1 }], ['lock', { squeeze: .65 }], ['octdown', { mix: .25 }], ['lofiecho', { mix: .14 }]], 'Hook doubler': [['lock', { squeeze: .5 }], ['sides', { mix: .45 }], ['double', { mix: .4 }], ['air', { amt: .35 }], ['hall', { mix: .15 }]],
    'Dream haze': [['leveler', {}], ['shimmer', { mix: .3 }], ['space', { mix: .22 }], ['haze', { mix: .2 }]], 'Robot lead': [['lock', {}], ['robot', { depth: .55 }], ['present', { amt: .5 }], ['ping', { mix: .15 }]], 'Midnight radio': [['oldradio', { mix: .85 }], ['tapeecho', { mix: .2 }], ['vinyl', { mix: .3 }]], 'Gospel stack': [['leveler', {}], ['choir', { v1: -12, v2: 4, v3: 7, mix: .4 }], ['cathedral', { size: 4, mix: .2 }]], 'Chopped hook': [['lock', {}], ['trance', { mix: .8 }], ['ping', { mix: .22 }], ['plate', { mix: .15 }]], 'Podcast voice': [['gate', { thresh: -52 }], ['eq', { cut: 80, lm: -2, hm: 1.5 }], ['body', { amt: .25 }], ['lock', { squeeze: .55 }], ['deess', { amt: .5 }]],
  },
  Instruments: {
    'Late night keys': [['warm', { amt: .45 }], ['wobtape', { depth: .3 }], ['ensemble', { mix: .3 }], ['smallroom', { mix: .25 }]], 'Cinematic piano': [['present', { amt: .25 }], ['cathedral', { mix: .3 }], ['shimmer', { mix: .18 }]], 'Rubber bass': [['bassgrit', { mix: .5 }], ['leveler', { squeeze: .6 }], ['bassup', { amt: .3 }]], 'Festival synth': [['softclip', { amt: .25 }], ['ensemble', { mix: .45 }], ['pumper', {}], ['hall', { mix: .2 }]], 'Desert guitar': [['tapeheat', {}], ['spring', { mix: .3 }], ['slap', { mix: .22 }]], 'Dusty drums': [['snap', { punch: .5 }], ['tapeheat', { amt: .5, out: -6 }], ['smash', { mix: .3 }], ['vinyl', { mix: .25 }]],
  },
};
