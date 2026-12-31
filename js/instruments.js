// Real instruments: recordings in the "real" folder, one small file per instrument, loaded the first time they are needed.
import { TABLE } from './real.js';

// name: [family, recording, picture, home note for previews, how it is previewed, how long it rings after a key is let go, about]
const L = {
  'Grand piano': ['Keys', 'grand', 'grand', 60, 'chord', .28, 'A big concert piano'],
  'Upright piano': ['Keys', 'upright', 'upright', 60, 'chord', .22, 'Warm and a little old'],
  'Electric piano': ['Keys', 'epiano', 'keys', 60, 'chord', .3, 'Smooth, for R&B and lo-fi'],
  Harpsichord: ['Keys', 'harpsichord', 'keys', 60, 'chord', .15, 'Plucked keys, very old school'],
  'Pipe organ': ['Keys', 'organ', 'organ', 60, 'hold', .35, 'A real church organ'],
  'Drawbar organ': ['Keys', 'rockorgan', 'organ', 60, 'hold', .08, 'Gospel, soul and rock'],
  Accordion: ['Keys', 'accordion', 'accordion', 64, 'tune', .12, 'Squeezebox, street style'],
  'Acoustic guitar': ['Guitars', 'steel', 'guitar', 52, 'strum', .3, 'Bright steel strings'],
  'Classical guitar': ['Guitars', 'nylon', 'guitar', 52, 'strum', .3, 'Soft nylon strings'],
  'Clean electric': ['Guitars', 'clean', 'eguitar', 52, 'strum', .3, 'Clear, add your own effects'],
  'Jazz guitar': ['Guitars', 'jazz', 'eguitar', 52, 'strum', .3, 'Round and mellow'],
  'Muted guitar': ['Guitars', 'muted', 'eguitar', 52, 'riff', .1, 'Palm muted, short and tight'],
  'Overdrive guitar': ['Guitars', 'overdrive', 'eguitar', 45, 'riff', .15, 'Warm amp crunch'],
  'Distortion guitar': ['Guitars', 'distortion', 'eguitar', 40, 'riff', .15, 'Heavy, for rock and metal'],
  Banjo: ['Guitars', 'banjo', 'banjo', 60, 'strum', .3, 'Twangy and quick'],
  Strumstick: ['Guitars', 'strumstick', 'banjo', 62, 'strum', .4, 'Folk sound, three strings'],
  'Finger bass': ['Bass', 'fingerbass', 'bass', 33, 'bass', .1, 'The classic electric bass'],
  'Pick bass': ['Bass', 'pickbass', 'bass', 33, 'bass', .1, 'More bite, for rock'],
  'Slap bass': ['Bass', 'slapbass', 'bass', 33, 'bass', .08, 'Funky pops and slaps'],
  'Fretless bass': ['Bass', 'fretless', 'bass', 33, 'bass', .14, 'Smooth and singing'],
  'Upright bass': ['Bass', 'bassplk', 'cello', 33, 'bass', .2, 'Plucked by hand, for jazz'],
  'Solo violin': ['Strings', 'violin', 'violin', 67, 'tune', .2, 'One player, lots of feeling'],
  'Violin section': ['Strings', 'violins', 'strings', 67, 'hold', .4, 'A group of violins'],
  'Viola section': ['Strings', 'violas', 'strings', 60, 'hold', .4, 'Darker than violins'],
  'Cello section': ['Strings', 'cellos', 'cello', 48, 'hold', .4, 'Deep and emotional'],
  'Double bass': ['Strings', 'bass', 'cello', 36, 'tune', .3, 'The lowest strings, bowed'],
  'Violin pluck': ['Strings', 'pizz', 'violin', 67, 'riff', .3, 'Plucked violins'],
  'Cello pluck': ['Strings', 'cellopizz', 'cello', 48, 'riff', .3, 'Plucked cellos'],
  'Short violins': ['Strings', 'shortstr', 'strings', 67, 'riff', .3, 'Quick bow strokes, for beats'],
  'Short cellos': ['Strings', 'shortcel', 'cello', 48, 'riff', .3, 'Punchy, like movie music'],
  'Trembling strings': ['Strings', 'tremolo', 'strings', 67, 'hold', .4, 'Fast bows, full of tension'],
  'Concert harp': ['Strings', 'harp', 'harp', 60, 'sweep', .9, 'Big, dreamy sweeps'],
  Trumpet: ['Brass', 'trumpet', 'trumpet', 65, 'tune', .14, 'Loud and proud'],
  'Muted trumpet': ['Brass', 'mutetpt', 'trumpet', 67, 'tune', .14, 'Smoky jazz club'],
  Trombone: ['Brass', 'trombone', 'trombone', 50, 'tune', .16, 'Big, sliding brass'],
  'French horn': ['Brass', 'horn', 'horn', 57, 'tune', .25, 'Round and heroic'],
  Tuba: ['Brass', 'tuba', 'horn', 41, 'tune', .18, 'The lowest brass'],
  'Concert flute': ['Woodwinds', 'flute', 'flute', 72, 'tune', .16, 'Airy and light'],
  Piccolo: ['Woodwinds', 'piccolo', 'flute', 84, 'tune', .12, 'A tiny, very high flute'],
  Recorder: ['Woodwinds', 'recorder', 'reed', 72, 'tune', .12, 'Simple and sweet'],
  Oboe: ['Woodwinds', 'oboe', 'reed', 69, 'tune', .14, 'Thin and touching'],
  Clarinet: ['Woodwinds', 'clarinet', 'reed', 62, 'tune', .14, 'Smooth and woody'],
  Bassoon: ['Woodwinds', 'bassoon', 'reed', 48, 'tune', .14, 'Low and playful'],
  'Soprano sax': ['Woodwinds', 'sopranosax', 'reed', 69, 'tune', .14, 'High and silky'],
  'Alto sax': ['Woodwinds', 'altosax', 'sax', 62, 'tune', .12, 'The pop and soul sax'],
  'Tenor sax': ['Woodwinds', 'tenorsax', 'sax', 57, 'tune', .14, 'Deep and breathy'],
  'Pan flute': ['Woodwinds', 'panflute', 'panflute', 69, 'tune', .16, 'Mountain air'],
  Ocarina: ['Woodwinds', 'ocarina', 'ocarina', 72, 'tune', .14, 'Like a video game hero'],
  Harmonica: ['Woodwinds', 'harmonica', 'harmonica', 67, 'tune', .1, 'Blues in your pocket'],
  'Wood marimba': ['Mallets', 'marimba', 'mallets', 60, 'sweep', .8, 'Warm wooden bars'],
  Vibraphone: ['Mallets', 'vibraphone', 'mallets', 65, 'chord', .9, 'Soft, glowing metal bars'],
  Xylophone: ['Mallets', 'xylophone', 'mallets', 77, 'sweep', .6, 'Bright, hard knocks'],
  Glockenspiel: ['Mallets', 'glockenspiel', 'mallets', 84, 'sweep', 1.2, 'Tiny sparkling bells'],
  'Tubular bells': ['Mallets', 'tubular', 'tubes', 65, 'bell', 2.2, 'Church tower bells'],
  'Steel drums': ['Mallets', 'steeldrums', 'steel', 65, 'tune', .5, 'Sunny island sound'],
  Balafon: ['Mallets', 'balafon', 'mallets', 67, 'sweep', .5, 'West African wood bars'],
  Kalimba: ['Mallets', 'kalimba', 'kalimba', 66, 'sweep', 1, 'Thumb piano, great for lo-fi'],
  Timpani: ['Mallets', 'timpani', 'timpani', 43, 'bass', 1.2, 'Giant orchestra drums'],
  Sitar: ['World', 'sitar', 'sitar', 60, 'tune', .5, 'India, with a buzzing ring'],
  Koto: ['World', 'koto', 'sitar', 62, 'sweep', .5, 'Japan, plucked long strings'],
  Shamisen: ['World', 'shamisen', 'banjo', 60, 'riff', .3, 'Japan, sharp and snappy'],
  'Dan tranh': ['World', 'dantranh', 'sitar', 62, 'sweep', .6, 'Vietnam, bright and shiny'],
  Shakuhachi: ['World', 'shakuhachi', 'reed', 69, 'tune', .2, 'Japan, breathy bamboo flute'],
  'Choir aah': ['Voices', 'choir', 'voice', 60, 'hold', .4, 'A group singing "aah"'],
  'Choir ooh': ['Voices', 'oohs', 'voice', 60, 'hold', .35, 'A group singing "ooh"'],
};
const ALT = { Keys: 'Soft piano', Guitars: 'Nylon guitar', Bass: 'Round bass', Strings: 'String section', Brass: 'Brass', Woodwinds: 'Flute', Mallets: 'Marimba', World: 'Nylon guitar', Voices: 'Choir' };
export const REAL = Object.fromEntries(Object.entries(L).map(([n, [cat, file, pic, home, play, r, about]]) => [n, { cat, real: file, pic, home, play, r, about, alt: ALT[cat] }]));
export const REAL_KITS = {
  'Real drum kit': { real: 'kit1', about: 'A recorded kit for any song' },
  'Real rock kit': { real: 'kit2', about: 'Harder hits and a loud snare', names: ['Kick', 'Snare', 'Clap', 'Closed hat', 'Loose hat', 'Low tom', 'Rimshot', 'Tambourine'] },
  'Street percussion': { real: 'kit3', about: 'Cajon, darbuka and friends', names: ['Cajon low', 'Cajon high', 'Darbuka', 'Shaker', 'Tambourine', 'Tumba', 'Wood block', 'Cowbell'] },
  'Hand drums': { real: 'kit4', about: 'Congas, bongos and claves', names: ['Tumba', 'Conga', 'Quinto', 'Claves', 'Tambourine', 'Low bongo', 'High bongo', 'Shaker'] },
};
export const CREDITS = [['VCSL and VSCO 2 Community Edition', 'Versilian Studios', 'Public domain (CC0 1.0)', 'https://versilian-studios.com', x => x === 'VCSL' || x === 'VSCO'], ['Fluid (R3) GM SoundFont', 'Copyright 2000-2002, 2008 Frank Wen. MP3 versions by Benjamin Gleitzman', 'CC BY 3.0. Shortened, looped and re-packed for Emberdeck', 'https://github.com/gleitz/midi-js-soundfonts', x => x === 'FLUID']]
  .map(([set, by, licence, url, f]) => ({ set, by, licence, url, names: [...Object.keys(REAL), ...Object.keys(REAL_KITS)].filter(n => f(TABLE[(REAL[n] || REAL_KITS[n]).real].lib)) }));

// ---------- loading ----------
const VER = 2, PH = matchMedia('(pointer:coarse)').matches, failed = new Set(), packs = new Map(), going = new Map(); // packs: file -> { buf, at }
export const isLoaded = file => packs.has(file), hasFailed = file => failed.has(file);
// Browsers that lack cancelAndHoldAtTime (Firefox) carry on from the current value by themselves.
export const hold = (prm, t) => prm.cancelAndHoldAtTime ? prm.cancelAndHoldAtTime(t) : prm.cancelScheduledValues(t);
export const loader = { used: () => [], done: null }; // the engine fills these in
export function load(file) {
  const p = packs.get(file); if (p) { packs.delete(file); packs.set(file, p); return Promise.resolve(p); } // newest last
  if (going.has(file)) return going.get(file);
  const job = (async () => {
    const r = await fetch(new URL(`../real/${file}.m4a?v=${VER}`, import.meta.url)); if (!r.ok) throw new Error('Could not load this sound');
    const raw = await r.arrayBuffer(), dec = new OfflineAudioContext(1, 1, raw.byteLength < (PH ? 4e5 : 16e5) ? 96000 : 48000), /* the browser changes pitch in a rough way that adds grit; twice the detail keeps it far too quiet to hear */ buf = await new Promise((ok, no) => { const q = dec.decodeAudioData(raw, ok, no); q?.catch?.(no); });
    // Every file begins with a tick at 0.05 s. Browsers add a different little gap in front, so this finds the true start.
    const d = buf.getChannelData(0), n = Math.min(d.length, buf.sampleRate * .112 | 0); let k = 0; for (let i = 0; i < n; i++) if (Math.abs(d[i]) > Math.abs(d[k])) k = i;
    const p = { buf, at: k / buf.sampleRate - .05 }; failed.delete(file); packs.set(file, p);
    const keep = new Set(loader.used()); for (const f of [...packs.keys()]) { if (packs.size <= 10) break; if (f !== file && !keep.has(f)) packs.delete(f); } // keeps phones from running out of memory
    return p;
  })().catch(e => { failed.add(file); throw e; }).finally(() => going.delete(file));
  going.set(file, job); job.then(() => loader.done?.(file), () => { }); return job;
}
export const fileOf = t => t.type === 'inst' ? REAL[t.inst]?.real : t.type === 'drum' ? REAL_KITS[t.kit]?.real : null;
export const filesOf = p => [...new Set(p.tracks.map(fileOf).filter(Boolean))];
export const ready = p => filesOf(p).every(isLoaded);
export const loadAll = p => Promise.all(filesOf(p).map(load));

// ---------- playing ----------
export function playReal(ctx, dest, t, dur, midi, vel, I) {
  const P = packs.get(I.real); if (!P) return null;
  const T = TABLE[I.real], q = T.n.reduce((a, b) => Math.abs(b[0] - midi) < Math.abs(a[0] - midi) ? b : a), [root, at, len, ls, le] = q, s = ctx.createBufferSource(), g = ctx.createGain(), rate = Math.pow(2, (midi - root) / 12);
  t = Math.max(t, ctx.currentTime); s.buffer = P.buf; s.playbackRate.value = rate; let head = g;
  if (vel < .75) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = .3; f.frequency.value = Math.min(18000, 1400 * Math.pow(2, vel * 4.6 + (midi - 60) / 30)); f.connect(g); head = f; } // softer notes are darker, like on the real thing
  g.gain.value = 0; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(Math.pow(vel, 1.15) * T.g, t + .003); s.connect(head); g.connect(dest);
  const o = Math.max(0, P.at + at), loop = le > 0; if (loop) { s.loop = true; s.loopStart = o + ls; s.loopEnd = o + le; s.start(t, o); } else s.start(t, o, len);
  s.onended = () => g.disconnect(); let ended = false;
  const off = (when, quick) => { if (ended && !quick) return; ended = true; when = Math.max(when, ctx.currentTime); const r = quick ? .02 : I.r; hold(g.gain, when); g.gain.setTargetAtTime(0, when, r / 4); try { s.stop(when + r * 1.6 + .02); } catch { } };
  if (dur != null) off(t + Math.max(.03, dur)); return { off, end: dur == null ? Infinity : t + dur + I.r * 2 };
}
const hits = new Map();
export function realDrum(kit, pad) { // cut out of the kit file once, then kept
  const f = REAL_KITS[kit].real, id = f + pad; if (hits.has(id)) return hits.get(id); const P = packs.get(f), q = TABLE[f].n[pad]; if (!P || !q) return null;
  const sr = P.buf.sampleRate, o = Math.max(0, Math.round((P.at + q[1]) * sr)), n = Math.min(P.buf.length - o, Math.round(q[2] * sr)), b = new AudioBuffer({ length: n, sampleRate: sr }); b.copyToChannel(P.buf.getChannelData(0).subarray(o, o + n), 0); hits.set(id, b); return b;
}

// ---------- previews: [seconds, half steps from the home note, length, loudness] ----------
export const PHRASES = {
  chord: [[0, 0, .5, .7], [.22, 4, .5, .7], [.44, 7, .5, .72], [.66, 12, .6, .8], [1.15, -5, 1.6, .75], [1.15, 5, 1.6, .7], [1.15, 9, 1.6, .7], [1.15, 12, 1.6, .75]],
  hold: [[0, 0, 1.25, .7], [0, 7, 1.25, .65], [0, 16, 1.25, .7], [1.3, -3, 1.5, .7], [1.3, 5, 1.5, .65], [1.3, 12, 1.5, .7]],
  tune: [[0, 0, .3, .75], [.3, 4, .3, .75], [.6, 7, .55, .85], [1.2, 9, .28, .8], [1.5, 7, .28, .75], [1.8, 4, 1, .8]],
  strum: [[0, 0, 1.2, .7], [.03, 7, 1.2, .7], [.06, 12, 1.2, .7], [.09, 16, 1.2, .72], [.7, 19, .4, .7], [.95, 16, .4, .65], [1.2, -3, 1.6, .75], [1.23, 4, 1.6, .7], [1.26, 12, 1.6, .7], [1.29, 16, 1.6, .72]],
  riff: [[0, 0, .16, .85], [.2, 0, .14, .65], [.4, 3, .16, .8], [.6, 5, .16, .8], [.9, 7, .16, .85], [1.1, 5, .16, .75], [1.3, 3, .16, .75], [1.5, 0, .7, .88]],
  bass: [[0, 0, .3, .85], [.4, 0, .14, .7], [.6, 7, .22, .8], [.9, 10, .22, .8], [1.2, 12, .3, .85], [1.6, 7, .2, .75], [1.85, 0, .8, .85]],
  sweep: [[0, 0, .3, .7], [.13, 4, .3, .7], [.26, 7, .3, .72], [.39, 9, .3, .74], [.52, 12, .3, .78], [.65, 16, .3, .8], [.78, 19, .8, .85], [1.3, 16, .3, .7], [1.5, 12, 1, .75]],
  bell: [[0, 7, .8, .75], [.7, 3, .8, .72], [1.4, 0, 1.8, .8]],
};
export const BEAT = [[0, 0, .9], [.25, 3, .5], [.5, 1, .85], [.5, 3, .6], [.75, 3, .5], [.875, 0, .8], [1, 0, .9], [1.25, 4, .6], [1.5, 1, .9], [1.5, 2, .5], [1.75, 7, .6], [1.875, 6, .7], [2, 5, .85], [2.125, 5, .7], [2.25, 6, .7], [2.5, 0, .95], [2.5, 4, .7]];
