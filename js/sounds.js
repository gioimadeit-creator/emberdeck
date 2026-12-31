// The synth sounds are made here. The recorded ones live in instruments.js.
import { m2f, SCALES } from './dsp.js';
import { REAL, REAL_KITS, load, playReal, realDrum, hasFailed, isLoaded, hold } from './instruments.js';

// o: oscillators [type, semitones, detune cents, level]; fm: [ratio, index, decay]; env a/d/s/r; f: [cutoff, Q, env octaves, decay]
export const INSTRUMENTS = {
  'Soft piano': { cat: 'Keys', o: [['triangle', 0, 0, 1], ['sine', 12, 0, .35], ['sine', 19, 2, .12]], a: .003, d: 1.6, s: .05, r: .3, f: [2600, .5, 1.4, .5] },
  'Bright piano': { cat: 'Keys', o: [['sawtooth', 0, 0, .5], ['triangle', 0, 3, .8], ['sine', 12, 0, .3]], a: .002, d: 1.4, s: .04, r: .25, f: [2200, .6, 2, .35] },
  'Electric keys': { cat: 'Keys', o: [['sine', 0, 0, 1]], fm: [1, 1.6, .7], a: .003, d: 1.8, s: .12, r: .35 },
  'Glass bells': { cat: 'Keys', o: [['sine', 0, 0, 1]], fm: [3.5, 2.4, .9], a: .002, d: 2.2, s: 0, r: 1.2 },
  'Church organ': { cat: 'Keys', o: [['sine', 0, 0, 1], ['sine', 12, 0, .6], ['sine', 19, 0, .35], ['sine', 24, 0, .3], ['sine', -12, 0, .5]], a: .03, d: .1, s: 1, r: .2 },
  Clavi: { cat: 'Keys', o: [['square', 0, 0, .7], ['sawtooth', 0, 4, .4]], a: .001, d: .5, s: .1, r: .08, f: [1800, 3, 2, .15] },
  Marimba: { cat: 'Plucked', o: [['sine', 0, 0, 1], ['sine', 24, 0, .25]], a: .001, d: .45, s: 0, r: .2 },
  'Nylon guitar': { cat: 'Plucked', o: [['triangle', 0, 0, 1], ['sawtooth', 0, 3, .25]], a: .002, d: .9, s: .02, r: .2, f: [1500, .8, 2.2, .18] },
  Harp: { cat: 'Plucked', o: [['triangle', 0, 0, 1], ['sine', 12, 0, .4]], a: .002, d: 1.5, s: 0, r: .8 },
  'Soft pluck': { cat: 'Plucked', o: [['square', 0, -5, .5], ['square', 0, 5, .5]], a: .002, d: .35, s: 0, r: .2, f: [900, 2, 2.5, .14] },
  'Round bass': { cat: 'Bass', o: [['triangle', 0, 0, 1], ['sine', 0, 0, .5]], a: .004, d: .5, s: .6, r: .08, f: [700, .8, 1.4, .15] },
  'Sub bass': { cat: 'Bass', o: [['sine', 0, 0, 1.3]], a: .006, d: .2, s: .95, r: .09 },
  'Long 808': { cat: 'Bass', o: [['sine', 0, 0, 1.4], ['triangle', 0, 0, .15]], a: .002, d: 2.6, s: .05, r: .15, drop: [12, .035] },
  'Acid bass': { cat: 'Bass', o: [['sawtooth', 0, 0, 1]], a: .002, d: .3, s: .5, r: .05, f: [350, 11, 3, .16] },
  'Growl bass': { cat: 'Bass', o: [['sawtooth', 0, -12, .7], ['sawtooth', 0, 12, .7], ['square', -12, 0, .5]], a: .004, d: .4, s: .7, r: .08, f: [900, 4, 1.5, .25] },
  'String section': { cat: 'Strings', o: [['sawtooth', 0, -9, .5], ['sawtooth', 0, 9, .5], ['sawtooth', 0, 0, .4]], a: .18, d: .3, s: .85, r: .5, f: [2600, .5, 0, .1], vib: 6 },
  'Short strings': { cat: 'Strings', o: [['sawtooth', 0, -7, .6], ['sawtooth', 0, 7, .6]], a: .01, d: .22, s: .05, r: .15, f: [2400, .6, 1, .12] },
  Brass: { cat: 'Winds', o: [['sawtooth', 0, -4, .6], ['sawtooth', 0, 4, .6]], a: .05, d: .2, s: .8, r: .12, f: [1100, .8, 1.6, .3] },
  Flute: { cat: 'Winds', o: [['sine', 0, 0, 1], ['triangle', 12, 0, .15]], n: .03, a: .06, d: .1, s: .9, r: .12, vib: 9 },
  'Warm pad': { cat: 'Pads', o: [['sawtooth', 0, -11, .4], ['sawtooth', 0, 11, .4], ['triangle', -12, 0, .5]], a: .5, d: .5, s: .85, r: 1.2, f: [1000, .7, .6, 1] },
  'Glow pad': { cat: 'Pads', o: [['triangle', 0, -8, .6], ['triangle', 12, 8, .4], ['sine', 7, 0, .15]], a: .7, d: .6, s: .8, r: 1.8 },
  Choir: { cat: 'Pads', o: [['sawtooth', 0, -6, .4], ['sawtooth', 0, 7, .4]], n: .015, a: .25, d: .3, s: .85, r: .6, f: [850, 2.5, .2, .5], vib: 10 },
  'Sine lead': { cat: 'Leads', o: [['sine', 0, 0, 1], ['triangle', 0, 0, .3]], a: .01, d: .2, s: .8, r: .12, vib: 8 },
  'Super saw': { cat: 'Leads', o: [['sawtooth', 0, -22, .35], ['sawtooth', 0, -9, .35], ['sawtooth', 0, 0, .35], ['sawtooth', 0, 10, .35], ['sawtooth', 0, 21, .35]], a: .008, d: .3, s: .8, r: .25, f: [6500, .5, 0, .1] },
  'Square lead': { cat: 'Leads', o: [['square', 0, 0, .7]], a: .005, d: .2, s: .7, r: .1, f: [3000, 1, .8, .2], vib: 6 },
  Whistle: { cat: 'Leads', o: [['sine', 12, 0, 1]], n: .02, a: .04, d: .1, s: .9, r: .1, vib: 14 },
};
const ABOUT = { 'Soft piano': 'Gentle, fits everything', 'Bright piano': 'Cuts through a busy beat', 'Electric keys': 'Mellow and round', 'Glass bells': 'Cold and shiny, for trap', 'Church organ': 'Smooth and full', Clavi: 'Funky and snappy', Marimba: 'Soft wooden taps', 'Nylon guitar': 'Simple plucked strings', Harp: 'Light, falling notes', 'Soft pluck': 'Short and bouncy', 'Round bass': 'Easy low end', 'Sub bass': 'Felt more than heard', 'Long 808': 'Booming trap bass', 'Acid bass': 'Squelchy, for dance', 'Growl bass': 'Rough and heavy', 'String section': 'Wide and slow', 'Short strings': 'Quick stabs', Brass: 'Bold synth horns', Flute: 'Soft and breathy', 'Warm pad': 'A blanket of sound', 'Glow pad': 'Slow and dreamy', Choir: 'Ghostly voices', 'Sine lead': 'Pure and smooth', 'Super saw': 'Huge, for EDM drops', 'Square lead': 'Old video game sound', Whistle: 'High and catchy' };
const MOVE = { Marimba: 'Mallets', 'Glass bells': 'Mallets', 'Nylon guitar': 'Guitars', Harp: 'Strings', 'Soft pluck': 'Leads', Brass: 'Brass', Flute: 'Woodwinds', Choir: 'Voices' }, DRAW = { Marimba: 'mallets', 'Glass bells': 'mallets', 'Nylon guitar': 'guitar', Harp: 'harp', Brass: 'trumpet', Flute: 'flute', Choir: 'voice', 'Church organ': 'organ', 'String section': 'strings', 'Short strings': 'strings' }, PLAY = { Bass: ['bass', 36], Pads: ['hold', 60], Leads: ['riff', 60], Keys: ['chord', 60], Strings: ['hold', 60] };
for (const n in INSTRUMENTS) { const I = INSTRUMENTS[n]; I.cat = MOVE[n] || I.cat; I.pic = DRAW[n] || (I.cat === 'Keys' ? 'keys' : 'synth'); [I.play, I.home] = { 'Short strings': ['riff', 60], Harp: ['sweep', 60], 'Nylon guitar': ['strum', 52], Choir: ['hold', 60], Marimba: ['sweep', 60] }[n] || PLAY[I.cat] || ['tune', 65]; I.about = ABOUT[n]; }
Object.assign(INSTRUMENTS, REAL);
let nz; const noiseBuf = () => { if (!nz) { nz = new AudioBuffer({ length: 88200, sampleRate: 44100 }); const d = nz.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } return nz; };
// Working out a synth note live costs a lot. Each different note of a song is made once, in the background, then simply played back.
const kept = new Map(), todo = new Map(), small = matchMedia('(pointer:coarse)').matches; let size = 0, making = false; const ROOM = (small ? 40 : 160) * 1e6;
const synthOf = name => { const P = INSTRUMENTS[name] || INSTRUMENTS['Soft piano']; return P.real ? null : name in INSTRUMENTS ? name : 'Soft piano'; };
export function prepare(sr, dur, midi, vel, name) {
  name = synthOf(name); if (!name || dur > 8) return null; const v = Math.round(vel * 100) / 100, d = Math.max(.03, Math.round(dur * 1000) / 1000), id = [name, midi, v, d, sr].join('|'), k = kept.get(id);
  if (k) { k.at = performance.now(); return k; } if (!todo.has(id) && todo.size < 3000) todo.set(id, { id, name, midi, v, d, sr, len: Math.ceil((d + INSTRUMENTS[name].r * 1.6 + .03) * sr) }); if (!making) { making = true; setTimeout(make, 60); } return null;
}
async function make() {
  try {
    while (todo.size) {
      const list = []; let at = 0, sr = 0; for (const q of todo.values()) { if (list.length && (q.sr !== sr || at + q.len > sr * 12)) continue; sr = q.sr; q.o = at; at += Math.ceil(q.len / 128) * 128; list.push(q); if (at > sr * 12) break; }
      if (size + at * 4 > ROOM) { const old = performance.now() - 60000; for (const [id, k] of kept) if (k.at < old) { kept.delete(id); size -= k.buf.length * 4; } if (size + at * 4 > ROOM) { todo.clear(); break; } } // full: the rest is played live, as before
      const c = new OfflineAudioContext(1, at, sr); for (const q of list) { todo.delete(q.id); playNote(c, c.destination, q.o / sr, q.d, q.midi, q.v, q.name); }
      const x = (await c.startRendering()).getChannelData(0); for (const q of list) { const b = new AudioBuffer({ length: q.len, sampleRate: sr }); b.copyToChannel(x.subarray(q.o, q.o + q.len), 0); kept.set(q.id, { buf: b, at: performance.now() }); size += q.len * 4; }
      await new Promise(r => setTimeout(r, 30));
    }
  } catch (e) { console.warn(e); todo.clear(); } making = false;
}
function playKept(ctx, dest, t, k) {
  const s = ctx.createBufferSource(), g = ctx.createGain(); t = Math.max(t, ctx.currentTime); s.buffer = k.buf; s.connect(g).connect(dest); s.start(t); s.onended = () => g.disconnect();
  return { off(at, quick) { if (!quick) return; at = Math.max(at, ctx.currentTime); g.gain.setTargetAtTime(0, at, .005); try { s.stop(at + .05); } catch { } }, end: t + k.buf.duration };
}
export function playNote(ctx, dest, t, dur, midi, vel, name) {
  if (dur != null && !(ctx instanceof OfflineAudioContext)) { const k = prepare(ctx.sampleRate, dur, midi, vel, name); if (k) return playKept(ctx, dest, t, k); }
  let P = INSTRUMENTS[name] || INSTRUMENTS['Soft piano']; if (P.real) { const v = playReal(ctx, dest, t, dur, midi, vel, P); if (v) return v; const lost = hasFailed(P.real); load(P.real).catch(() => { }); if (!lost) return { off() { }, end: 0 }; P = INSTRUMENTS[P.alt]; } // silent until the recording is here; a stand-in only when it cannot be loaded
  const f0 = m2f(midi), amp = ctx.createGain(), src = [], total = P.o.reduce((s, o) => s + o[3], 0), pk = vel * .3 / Math.sqrt(total); let head = amp;
  t = Math.max(t, ctx.currentTime);
  amp.gain.value = 0; amp.gain.setValueAtTime(0, t); amp.gain.linearRampToValueAtTime(pk, t + P.a); amp.gain.setTargetAtTime(pk * P.s, t + P.a, P.d / 3); amp.connect(dest);
  if (P.f) { const f = ctx.createBiquadFilter(), c = Math.min(16000, P.f[0] * Math.pow(2, (midi - 60) / 24) * (.6 + vel * .5)); f.type = 'lowpass'; f.Q.value = P.f[1]; f.frequency.setValueAtTime(Math.min(19000, c * Math.pow(2, P.f[2])), t); f.frequency.setTargetAtTime(c, t, P.f[3]); f.connect(amp); head = f; }
  for (const [ty, st, det, lv] of P.o) {
    const o = ctx.createOscillator(), g = ctx.createGain(), f = f0 * Math.pow(2, st / 12); o.type = ty; o.detune.value = det; g.gain.value = lv; o.frequency.setValueAtTime(f, t);
    if (P.drop) { o.frequency.setValueAtTime(f * Math.pow(2, P.drop[0] / 12), t); o.frequency.setTargetAtTime(f, t, P.drop[1]); }
    if (P.fm) { const m = ctx.createOscillator(), mg = ctx.createGain(); m.frequency.value = f * P.fm[0]; mg.gain.setValueAtTime(f * P.fm[0] * P.fm[1] * vel, t); mg.gain.setTargetAtTime(f * .1, t, P.fm[2] / 3); m.connect(mg).connect(o.frequency); src.push(m); }
    if (P.vib) { const v = ctx.createOscillator(), vg = ctx.createGain(); v.frequency.value = 5.2; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(P.vib, t + .5); v.connect(vg).connect(o.detune); src.push(v); }
    o.connect(g).connect(head); src.push(o);
  }
  if (P.n) { const n = ctx.createBufferSource(), g = ctx.createGain(); n.buffer = noiseBuf(); n.loop = true; g.gain.value = P.n * 3; n.connect(g).connect(head); src.push(n); }
  src.forEach(s => s.start(t));
  let ended = false;
  const off = (at, quick) => { if (ended && !quick) return; ended = true; at = Math.max(at, ctx.currentTime); const r = quick ? .02 : P.r; hold(amp.gain, at); amp.gain.setTargetAtTime(0, at, r / 4); src.forEach(s => { try { s.stop(at + r * 1.6 + .02); } catch { } }); };
  src[src.length - 1].onended = () => amp.disconnect();
  if (dur != null) off(t + Math.max(.03, dur));
  return { off, end: dur == null ? Infinity : t + dur + P.r * 2 };
}

export const PADS = ['Kick', 'Snare', 'Clap', 'Closed hat', 'Open hat', 'Tom', 'Rim', 'Shaker'];
export const KITS = {
  'Studio kit': { k: [50, 150, .28, .5], s: [190, .17, .6], hat: [.05, .3], tone: 1, dirt: 0 }, 'Boom kit': { k: [42, 130, .8, .15], s: [170, .22, .5], hat: [.04, .4], tone: .9, dirt: .1 },
  'Club kit': { k: [48, 260, .34, .6], s: [210, .15, .7], hat: [.045, .26], tone: 1.1, dirt: .15 }, 'Dusty kit': { k: [56, 120, .22, .3], s: [165, .2, .8], hat: [.035, .2], tone: .6, dirt: .3 }, 'Tiny kit': { k: [70, 300, .12, .4], s: [260, .09, .5], hat: [.025, .12], tone: 1.3, dirt: .5 },
};
Object.assign(KITS, REAL_KITS); export const padName = (t, i) => t.pads[i].name || (t.kit === 'Empty pads' ? 'Pad ' + (i + 1) : (KITS[t.kit]?.names || PADS)[i]);
const drumCache = {};
export function drum(kit, pad) {
  if (KITS[kit]?.real) { const b = realDrum(kit, pad); if (b) return b; const lost = hasFailed(KITS[kit].real), here = isLoaded(KITS[kit].real); load(KITS[kit].real).catch(() => { }); if (!lost && !here) return null; kit = 'Studio kit'; } const id = kit + pad; if (drumCache[id]) return drumCache[id];
  const K = KITS[kit] || KITS['Studio kit'], sr = 48000, len = [K.k[2] * 3 + .1, .45, .45, .16, .7, .6, .1, .12][pad], n = Math.floor(sr * len), b = new AudioBuffer({ length: n, sampleRate: sr }), d = b.getChannelData(0);
  let ph = 0, l1 = 0, l2 = 0, sd = 99 + pad; const rnd = () => (sd = (sd * 16807) % 2147483647) / 1073741823.5 - 1, TAU = 2 * Math.PI, hp = (x, c) => { l1 += (x - l1) * c; return x - l1; };
  for (let i = 0; i < n; i++) {
    const t = i / sr, w = rnd(); let v = 0;
    if (pad === 0) { ph += TAU * (K.k[0] + K.k[1] * Math.exp(-t * 32)) / sr; v = Math.sin(ph) * Math.exp(-t / K.k[2] * 1.6) + hp(w, .4) * Math.exp(-t * 380) * K.k[3]; }
    else if (pad === 1) { ph += TAU * (K.s[0] + 90 * Math.exp(-t * 60)) / sr; v = Math.sin(ph) * Math.exp(-t * 22) * .7 + hp(w, .25) * Math.exp(-t / K.s[1] * 1.7) * K.s[2]; }
    else if (pad === 2) { const e = t < .03 ? Math.exp(-((t % .01) * 260)) : Math.exp(-(t - .03) * 17); l2 += (hp(w, .18) - l2) * .45; v = l2 * e * 1.4; }
    else if (pad === 3 || pad === 4) { const m = [3170, 4210, 5430, 6790, 8210].reduce((s, f) => s + Math.sign(Math.sin(TAU * f * K.tone * t)), 0) / 5; v = hp(hp(m * .6 + w * .7, .75), .6) * Math.exp(-t / K.hat[pad - 3]) * .75; }
    else if (pad === 5) { ph += TAU * (105 + 70 * Math.exp(-t * 18)) / sr; v = Math.sin(ph) * Math.exp(-t * 8) + w * .1 * Math.exp(-t * 60); }
    else if (pad === 6) v = (Math.sin(TAU * 1720 * t) + Math.sin(TAU * 1050 * t) * .6) * Math.exp(-t * 90) * .7;
    else v = hp(w, .6) * Math.min(1, t * 60) * Math.exp(-t * 38) * .8;
    if (K.dirt) v = Math.tanh(v * (1 + K.dirt * 4)) * (1 - K.dirt * .3);
    d[i] = v * .8 * Math.min(1, (n - i) / 1200);
  }
  for (let i = 1, p = d[0]; i < n - 1; i++) { const c = d[i]; d[i] = c * .8 + (p + d[i + 1]) * .1; p = c; } // a touch softer on top, the tone these kits always had
  return drumCache[id] = b;
}

// ---------- loops and ideas ----------
const STYLES = {
  'Hip-hop': { bpm: 90, kit: 'Dusty kit', bass: 'Round bass', chord: 'Electric keys', lead: 'Soft pluck', d: [{ 0: 'x..x..x...x.....', 1: '....x.......x..x', 3: 'x.x.x.x.x.x.x.x.' }, { 0: 'x.....x..x......', 1: '....x.......x...', 3: 'x.xxx.x.x.x.x.xx', 6: '.......x........' }] },
  Trap: { bpm: 140, kit: 'Boom kit', bass: 'Long 808', chord: 'Glass bells', lead: 'Sine lead', d: [{ 0: 'x.....x...x.....', 2: '........x.......', 3: 'x.x.x.x.x.xxx.x.' }, { 0: 'x..x......x..x..', 1: '........x.......', 2: '........x.......', 3: 'xxx.x.x.xxx.xxxx', 4: '......x.........' }] },
  House: { bpm: 124, kit: 'Club kit', bass: 'Growl bass', chord: 'Bright piano', lead: 'Square lead', d: [{ 0: 'x...x...x...x...', 2: '....x.......x...', 4: '..x...x...x...x.' }, { 0: 'x...x...x...x..x', 2: '....x.......x...', 3: 'x.xxx.xxx.xxx.xx', 7: '.x.x.x.x.x.x.x.x' }] },
  'Lo-fi': { bpm: 78, kit: 'Dusty kit', bass: 'Sub bass', chord: 'Electric keys', lead: 'Nylon guitar', d: [{ 0: 'x......x..x.....', 1: '....x.......x...', 3: 'x.x.x.x.x.x.x.x.' }, { 0: 'x.x.......x.....', 6: '....x.......x..x', 7: 'x.x.x.x.x.x.x.x.' }] },
  Pop: { bpm: 112, kit: 'Studio kit', bass: 'Round bass', chord: 'Soft piano', lead: 'Marimba', d: [{ 0: 'x.......x.x.....', 1: '....x.......x...', 3: 'x.x.x.x.x.x.x.x.' }, { 0: 'x..x..x.x..x..x.', 2: '....x.......x...', 3: '..x...x...x...x.' }] },
  Rock: { bpm: 126, kit: 'Studio kit', bass: 'Growl bass', chord: 'Clavi', lead: 'Super saw', d: [{ 0: 'x.....x.x.......', 1: '....x.......x...', 3: 'x.x.x.x.x.x.x.x.' }, { 0: 'x.x...x.x.x.....', 1: '....x.......x...', 4: 'x...x...x...x...' }] },
  'R&B': { bpm: 84, kit: 'Boom kit', bass: 'Sub bass', chord: 'Warm pad', lead: 'Flute', d: [{ 0: 'x......x.x......', 2: '....x.......x...', 3: 'x.xx.xx.x.xx.xx.' }, { 0: 'x....x....x.....', 6: '....x.......x...', 7: 'x.x.x.x.x.x.x.x.' }] },
  Ambient: { bpm: 70, kit: 'Tiny kit', bass: 'Sub bass', chord: 'Glow pad', lead: 'Harp', d: [{ 0: 'x...............', 6: '..........x.....', 7: 'x...x...x...x...' }, { 0: 'x.........x.....', 5: '......x.........', 7: '..x...x...x...x.' }] },
};
const PROG = [[0, 5, 3, 4], [0, 4, 5, 3], [5, 3, 0, 4], [0, 3, 5, 4], [0, 2, 3, 3], [3, 4, 0, 5]];
export const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export function makeLoop(style, part, seed, key, scaleName, prog) {
  const S = STYLES[style], R = rng(seed), sc = SCALES[scaleName], par = sc && sc.length === 7 ? sc : sc && sc.includes(4) ? SCALES.Major : SCALES.Minor, pr = prog || PROG[Math.floor(R() * PROG.length)];
  const deg = (d, base) => base + key + par[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7), notes = [], add = (b, d, p, v = .8) => notes.push({ b, d, p, v });
  if (part.startsWith('Beat')) { const pt = S.d[part.endsWith('B') ? 1 : 0]; for (const pad in pt) [...pt[pad]].forEach((c, i) => { if (c === 'x') add(i / 4, .2, +pad, pad == 3 || pad == 7 ? .45 + (i % 4 === 0 ? .2 : 0) : .9); }); return { type: 'drum', kit: S.kit, notes, clip: 4, name: style + ' ' + part.toLowerCase() }; }
  for (let bar = 0; bar < 4; bar++) {
    const c = pr[bar], o = bar * 4;
    if (part === 'Chords') { const cut = ['House', 'Rock', 'Pop'].includes(style) && seed % 2; const tri = [c, c + 2, c + 4].concat(['Hip-hop', 'Lo-fi', 'R&B'].includes(style) ? [c + 6] : []); for (const [b, d] of cut ? [[0, .7], [1.5, .7], [3, .7]] : [[0, 3.9]]) for (const t of tri) add(o + b, d, deg(t, 60) - (deg(t, 60) > 74 ? 12 : 0), .6); }
    else if (part === 'Bass') { const hits = style === 'House' ? [[.5, .4], [1.5, .4], [2.5, .4], [3.5, .4]] : style === 'Rock' ? [0, .5, 1, 1.5, 2, 2.5, 3, 3.5].map(b => [b, .45]) : style === 'Ambient' ? [[0, 3.8]] : [[0, 1.3], [R() < .5 ? 1.5 : 1.75, .6], [2.5, 1.2]]; hits.forEach(([b, d], i) => add(o + b, d, deg(c + (i === hits.length - 1 && R() < .35 ? 4 : 0), 36), .85)); }
    else { let d = c + [0, 2, 4][Math.floor(R() * 3)]; for (let b = 0; b < 4;) { const L = [.5, .5, 1, 1, 1.5][Math.floor(R() * 5)]; if (R() < .72) add(o + b, Math.min(L, 4 - b) * .9, deg(d, 72), .55 + R() * .3); d += Math.floor(R() * 5) - 2; if (d > 9) d -= 3; if (d < -3) d += 3; b += L; } }
  }
  return { type: 'inst', inst: { Chords: S.chord, Bass: S.bass, Melody: S.lead }[part], notes, clip: 16, name: style + ' ' + part.toLowerCase() };
}
export const LIBRARY = Object.keys(STYLES).flatMap((s, i) => ['Beat A', 'Beat B', 'Bass', 'Chords', 'Melody'].map((p, j) => ({ style: s, part: p, seed: 100 + i * 17 + j * 5, prog: PROG[i % PROG.length] })));
export const STYLE_NAMES = Object.keys(STYLES);
export function makeIdea(style, seed, key, scale) {
  const R = rng(seed), prog = PROG[Math.floor(R() * PROG.length)];
  return { bpm: STYLES[style].bpm + Math.floor(R() * 9) - 4, parts: [R() < .5 ? 'Beat A' : 'Beat B', 'Bass', 'Chords', 'Melody'].map((p, i) => makeLoop(style, p, seed + i * 31, key, scale, prog)) };
}
