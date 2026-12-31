import { SCALES } from './dsp.js';
import { FX, defaults, makeMaster, glide } from './fx.js';
import { playNote, drum, prepare } from './sounds.js';
import { loader, loadAll, ready, filesOf, fileOf, isLoaded, load as loadSound } from './instruments.js';
import { apply } from './sync.js';
import { player, Take, fit, resample, lift } from './player.js';

const PHONE = /iPhone|iPad|Android/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const uid = () => Math.random().toString(36).slice(2, 10);
export const COLORS = ['#2c9df2', '#9264f5', '#ec5fa8', '#f4483c', '#ff8a3d', '#f2b01e', '#43c553', '#24c4ae'];
export const buffers = new Map(); // id -> AudioBuffer
export const newProject = () => ({ id: uid(), name: 'Untitled song', bpm: 100, sig: 4, key: 0, scale: 'Major', loop: { on: false, a: 0, b: 16 }, punch: { on: false, a: 4, b: 8 }, tracks: [], lyrics: '', master: { on: false, preset: 'Balanced', intensity: 5, input: 0, low: 0, mid: 0, high: 0, vol: .9 } });
export const newTune = () => ({ on: false, mode: 'Classic', follow: true, key: 0, scale: 'Major', custom: [0, 2, 4, 5, 7, 9, 11], strength: 1, speed: 15, mix: 1, harm: .6, amt: .8, human: 0, vib: 0, shift: 0, fine: 0 });
export function newTrack(type, n, extra = {}) {
  return { id: uid(), type, name: { audio: 'Voice / Audio', inst: 'Instrument', drum: 'Drum machine' }[type] + ' ' + (n + 1), color: COLORS[n % COLORS.length], vol: .8, pan: 0, mute: false, solo: false, inst: 'Soft piano', kit: 'Studio kit', pads: Array.from({ length: 8 }, () => ({ vol: 1, tune: 0 })), fx: [], tune: newTune(), auto: { show: false, param: 'vol', vol: [], pan: [] }, fade: { i: 0, o: 0 }, regions: [], ...extra };
}
// Clips with beats [a, b) cut out. Muted clips are left alone, since they are not heard.
export function carve(regions, a, b, bpm) {
  const spb = 60 / bpm, out = [];
  for (const r of regions) {
    const s = r.start, e = s + regionLen(r, bpm); if (r.mute || e <= a + 1e-6 || s >= b - 1e-6) { out.push(r); continue; }
    const cl = r.clip || r.len;
    if (a - s > .01) out.push(r.buf ? { ...r, dur: (a - s) * spb, fi: Math.min(r.fi || 0, (a - s) * spb), fo: 0 } : { ...r, clip: cl, len: a - s });
    if (e - b > .01) { const d = b - s, c = { ...r, id: a - s > .01 ? uid() : r.id, start: b }; if (r.buf) { c.off = r.off + d * spb; c.dur = r.dur - d * spb; c.fi = 0; c.fo = Math.min(r.fo || 0, c.dur); } else { c.clip = cl; c.nOff = ((r.nOff || 0) + d) % cl; c.len = r.len - d; c.notes = r.notes.map(n => ({ ...n })); } out.push(c); }
  }
  return out;
}
export const regionLen = (r, bpm) => r.buf ? r.dur * bpm / 60 : r.len;
// Whole-track fades, in seconds, measured from where the track's first clip starts to where its last clip ends.
export const trackSpan = (t, bpm) => { let a = 1e9, b = 0; for (const r of t.regions) if (!r.mute) { a = Math.min(a, r.start); b = Math.max(b, r.start + regionLen(r, bpm)); } return b > a ? { a, b } : null; };
export const fadeAt = (f, s, b, bpm) => { const c = (d, n) => n ? Math.max(0, Math.min(1, d * 60 / bpm / n)) : 1, v = c(b - s.a, f.i) * c(s.b - b, f.o); return v * v; };
export const tuneParams = (t, p) => { const u = t.tune; return { ...u, key: u.follow ? p.key : u.key, scale: u.scale === 'Custom' && !u.follow ? u.custom.map(n => (n - u.key + 12) % 12) : SCALES[u.follow ? p.scale : u.scale] }; };
export const autoAt = (pts, b) => { if (!pts.length) return null; if (b <= pts[0].b) return pts[0].v; for (let i = 1; i < pts.length; i++) if (b < pts[i].b) { const a = pts[i - 1], c = pts[i]; return a.v + (c.v - a.v) * (b - a.b) / (c.b - a.b || 1); } return pts[pts.length - 1].v; };

const modules = ctx => Promise.all(['js/worklets.js', 'js/worklets2.js'].map(u => ctx.audioWorklet.addModule(u)));
const J = .004; // seconds of fade wherever a sound begins or ends in the middle
// Lets sound through unchanged up to 80%, then bends it softly, so loud chords cannot crackle. Adds no delay.
const softLid = ctx => { const a = ctx.createGain(), s = ctx.createWaveShaper(), c = new Float32Array(8193); for (let i = 0; i < c.length; i++) { const x = (i / 4096 - 1) * 8, v = Math.abs(x); c[i] = Math.sign(x) * (v < .8 ? v : .8 + .19 * Math.tanh((v - .8) / .19)); } a.gain.value = 1 / 8; s.curve = c; a.connect(s); return { in: a, out: s }; };
// The audio graph for one context; used live and for rendering. at says which beat is heard when, for rhythm effects.
export class Graph {
  constructor(ctx, p, at = {}) { this.ctx = ctx; this.env = { bpm: p.bpm, t0: 0, b0: 0, ...at }; this.t = new Map(); this.bus = ctx.createGain(); this.master = makeMaster(ctx, p.master); this.g1 = ctx.createGain(); this.g2 = ctx.createGain(); this.g2.gain.value = 0; this.bus.connect(this.g1).connect(this.master.in); this.bus.connect(this.g2); this.an = ctx.createAnalyser(); this.an.fftSize = 2048; this.master.out.connect(this.an); this.byp = ctx.createGain(); const lid = softLid(ctx); this.g2.connect(lid.in); lid.out.connect(this.byp).connect(this.an); this.fast = false; this.an.connect(ctx.out || ctx.destination); this.live = new Set(); this.onTune = null; this.sync(p); }
  sync(p) {
    const ctx = this.ctx, solo = p.tracks.some(t => t.solo), env = this.env, off = ctx instanceof OfflineAudioContext, put = (a, v) => off ? a.value = v : a.setTargetAtTime(v, ctx.currentTime, .012);
    env.bpm = p.bpm;
    for (const [id, n] of this.t) if (!p.tracks.some(t => t.id === id)) { this.drop(n); this.t.delete(id); }
    for (const t of p.tracks) {
      let n = this.t.get(t.id);
      if (!n) { n = { src: ctx.createGain(), inp: ctx.createGain(), vol: ctx.createGain(), av: ctx.createGain(), pan: ctx.createStereoPanner(), ap: ctx.createStereoPanner(), fd: ctx.createGain(), an: ctx.createAnalyser(), gate: ctx.createGain(), fx: [], sig: null }; n.an.fftSize = 512; n.vol.channelCount = 2; n.vol.channelCountMode = 'explicit'; /* keeps mono and stereo chains equally loud */ n.src.connect(n.inp); n.vol.connect(n.av).connect(n.pan).connect(n.ap).connect(n.fd).connect(n.gate).connect(this.bus); n.gate.connect(n.an); n.vol.gain.value = t.vol; n.pan.pan.value = t.pan; this.t.set(t.id, n); }
      const on = t.fx.filter(f => f.on && FX[f.type]), sig = (t.tune.on && t.type === 'audio' ? 'T' : '') + on.map(f => f.id + f.type).join();
      if (sig !== n.sig) {
        const was = n.end && { head: n.head, end: n.end, fx: n.fx }, head = n.head = ctx.createGain(), end = n.end = ctx.createGain(); n.inp.connect(head); n.fx = []; n.tune = null; let h = head; if (!off) n.pre ??= this.tap(n.inp, 512);
        if (sig[0] === 'T') { const w = new AudioWorkletNode(ctx, 'tune', { processorOptions: tuneParams(t, p), outputChannelCount: [2] }); w.port.onmessage = e => this.onTune && this.onTune(t.id, e.data); h.connect(w); h = w; n.tune = w; n.fx.push({ out: w }); }
        for (const f of on) { const x = FX[f.type].make(ctx, { ...defaults(f.type), ...f.p }, env); x.id = f.id; if (!off) { x.pre = this.tap(h); x.post = this.tap(x.out); } h.connect(x.in); h = x.out; n.fx.push(x); }
        h.connect(end).connect(n.vol); n.sig = sig;
        if (was) { const T = ctx.currentTime + .01 + (ctx.baseLatency || 0); end.gain.value = 0; end.gain.setValueAtTime(0, T); end.gain.linearRampToValueAtTime(1, T + .02); was.end.gain.setValueAtTime(1, T); was.end.gain.linearRampToValueAtTime(0, T + .02); setTimeout(() => { try { n.inp.disconnect(was.head); } catch { } this.unchain(was); }, this.gone); } // the new effects fade in over the old ones
      } else { if (n.tune) n.tune.port.postMessage(tuneParams(t, p)); glide(ctx, () => { for (const x of n.fx) if (x.id) { const f = on.find(f => f.id === x.id); f && x.set({ ...defaults(f.type), ...f.p }); } }); }
      put(n.vol.gain, t.vol); put(n.pan.pan, t.pan); put(n.gate.gain, t.mute || (solo && !t.solo) ? 0 : 1);
    }
    // One reverb for the whole song. Each track sends as much into it as it likes, which costs far less than a reverb each.
    const S = p.space, wet = S && p.tracks.some(t => t.send > 0); if (wet && !this.room) { const f = FX.reverb.make(ctx, { ...defaults('reverb'), size: S.size, tone: S.tone, mix: 1 }, env), hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 180; hp.connect(f.in); f.out.connect(this.bus); this.room = { in: hp, f, k: S.size + '|' + S.tone }; }
    if (this.room && S && this.room.k !== S.size + '|' + S.tone) { this.room.k = S.size + '|' + S.tone; this.room.f.set({ size: S.size, tone: S.tone, mix: 1 }); }
    if (this.room) for (const t of p.tracks) { const n = this.t.get(t.id), v = S ? t.send || 0 : 0; if (!n.snd) { if (!v) continue; n.snd = ctx.createGain(); n.snd.gain.value = off ? v : 0; n.gate.connect(n.snd).connect(this.room.in); } put(n.snd.gain, v); }
    glide(ctx, () => { this.master.set(p.master); this.byp.gain.value = p.master.vol; });
  }
  // How long to wait before taking something apart that is fading out: the fade, plus what the device already holds.
  get gone() { return 90 + (this.ctx.baseLatency || 0) * 2500; }
  unchain(w) { w.fx.forEach(f => { try { f.out.disconnect(); f.dispose && f.dispose(); } catch { } }); w.end.disconnect(); }
  setFast(v) { if (v === this.fast) return; this.fast = v; const t = this.ctx.currentTime; for (const [g, x] of [[this.g1, v ? 0 : 1], [this.g2, v ? 1 : 0]]) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(x, t, .008); } setTimeout(() => { if (this.fast !== v) return; const g = (v ? this.g1 : this.g2).gain; g.cancelScheduledValues(0); g.value = 0; }, this.gone + 60); }
  tap(node, size = 2048) { const a = this.ctx.createAnalyser(); a.fftSize = size; a.smoothingTimeConstant = .75; node.connect(a); return a; }
  drop(n) { const t = this.ctx.currentTime; n.gate.gain.cancelScheduledValues(t); n.gate.gain.setTargetAtTime(0, t, .006); setTimeout(() => { n.gate.disconnect(); n.snd?.disconnect(); n.inp.disconnect(); this.unchain(n); }, this.gone); }
  silence(only) { // only: just these tracks, while the others play on
    for (const s of this.live) if (!only || only.has(s.t)) { s.kill(); this.live.delete(s); } const now = this.ctx.currentTime;
    for (const [id, n] of this.t) { if (only && !only.has(id)) continue; const o = n.src; o.gain.setTargetAtTime(0, now, .004); setTimeout(() => o.disconnect(), this.gone); n.src = this.ctx.createGain(); n.src.connect(n.inp); for (const [g, v] of [[n.av.gain, 1], [n.ap.pan, 0]]) { g.cancelScheduledValues(now); g.setTargetAtTime(v, now, .01); } if (n.faded) { n.fd.gain.cancelScheduledValues(now); n.fd.gain.setTargetAtTime(1, now + 3, .3); } } // waits, so echoes left over from a fade-out stay quiet
  }
  // Clips that are sounding now get a new place to stop, for when the loop changes.
  until(end, spb) {
    const now = this.ctx.currentTime; for (const h of this.live) if (h.src && h.end > now) {
      if (h.cut) { if (h.cut < now + .01) continue; h.x.cancelScheduledValues(h.cut - 1e-3); } const cut = end < h.re - 1e-6, t = Math.max(now + .005, h.z + Math.min(h.re, end) * spb); h.cut = cut ? t : 0; h.end = t + (cut ? J + .002 : h.more);
      if (cut) { h.x.setValueAtTime(1, t); h.x.linearRampToValueAtTime(0, t + J); } try { h.src.stop(h.end); } catch { }
    }
  }
  unfade(id) { const n = this.t.get(id), now = this.ctx.currentTime; if (n && n.faded) { n.fd.gain.cancelScheduledValues(now); n.fd.gain.setTargetAtTime(1, now, .005); n.faded = false; } }
  hit(t, midi, vel, when, dur) { // one note or pad
    const n = this.t.get(t.id); if (!n) return null;
    if (t.type === 'drum') {
      const pad = t.pads[midi] || { vol: 1, tune: 0 }, b = pad.buf ? buffers.get(pad.buf) : t.kit === 'Empty pads' ? null : drum(t.kit, midi); if (!b) return null;
      const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = b; s.playbackRate.value = Math.pow(2, pad.tune / 12); g.gain.value = vel * pad.vol; s.connect(g).connect(n.src); s.start(Math.max(when, this.ctx.currentTime));
      s.onended = () => g.disconnect(); const h = { t: t.id, kill: () => { const q = this.ctx.currentTime; g.gain.setTargetAtTime(0, q, .005); try { s.stop(q + .05); } catch { } }, off() { }, end: when + b.duration / s.playbackRate.value }; this.live.add(h); return h;
    }
    const v = playNote(this.ctx, n.src, when, dur, midi, vel, t.inst), h = { t: t.id, kill: () => v.off(0, true), off: at => { v.off(at); h.end = at + 4; }, end: v.end }; this.live.add(h); return h;
  }
  // Schedules beats [from, to). t0 is the context time of `from`; fresh means playback begins or wraps here.
  schedule(p, from, to, t0, end, fresh, skip) {
    const spb = 60 / p.bpm, at = b => t0 + (b - from) * spb, now = this.ctx.currentTime;
    for (const h of this.live) if (h.end < now) this.live.delete(h);
    if (fresh) { this.env.t0 = t0; this.env.b0 = from; for (const n of this.t.values()) for (const x of n.fx) x.beat?.(t0, from); } // rhythm effects follow the song
    for (const t of p.tracks) {
      const n = this.t.get(t.id), lat = n.tune ? .01 : 0;
      for (const [k, prm] of [['vol', n.av.gain], ['pan', n.ap.pan]]) { const pts = t.auto[k]; if (!pts.length) continue; for (let b = from; b < to; b += .05 / spb) prm.setTargetAtTime(autoAt(pts, b), Math.max(0, at(b)), .015); }
      const F = t.fade, sp = F && (F.i || F.o) ? trackSpan(t, p.bpm) : null, fd = n.fd.gain, T0 = Math.max(0, at(from));
      if (sp) { if (fresh || !n.faded) { fd.cancelScheduledValues(T0 + 1e-4); fd.setValueAtTime(fadeAt(F, sp, from, p.bpm), T0); } for (let b = from; b < to - 1e-9;) { b = Math.min(to, b + .04 / spb); fd.linearRampToValueAtTime(fadeAt(F, sp, b, p.bpm), Math.max(0, at(b))); } n.faded = true; }
      else if (n.faded) { fd.cancelScheduledValues(T0 + 1e-4); fd.setTargetAtTime(1, T0, .01); n.faded = false; }
      for (const r of t.regions) {
        if (r.mute || r.id === skip) continue; const rs = r.start, re = rs + regionLen(r, p.bpm); if (re <= from + 1e-6 || rs >= to) continue;
        if (r.buf) {
          if (rs < from - 1e-6 && !fresh) continue; const b = buffers.get(r.buf); if (!b) continue;
          const s = Math.max(rs, from), e = Math.min(re, end), T0 = Math.max(0, at(s) - lat), late = Math.max(0, this.ctx.currentTime + .008 - T0), T = T0 + (late > 0 ? late : 0), src = this.ctx.createBufferSource(), g = this.ctx.createGain(), o = (s - rs) * spb + T - T0, nx = r.fo ? null : t.regions.find(q => q !== r && q.buf === r.buf && !q.mute && !q.fi && Math.abs(q.start - re) < 1e-4 && Math.abs(q.off - r.off - r.dur) < 1e-3 && (q.gain ?? 1) === (r.gain ?? 1)), more = nx ? J : 0, D = r.dur + more, fi = Math.max(J, r.fi || 0), fo = Math.max(J, r.fo || 0), x = this.ctx.createGain(), cut = e < re - 1e-6, Z = T0 + (e - s) * spb; // two halves of a cut clip overlap a little, so the cut cannot be heard
          const env = v => (r.gain ?? 1) * Math.max(0, Math.min(1, v / fi, (D - v) / fo)); src.buffer = b; if (T - T0 >= (e - s) * spb) continue; g.gain.value = env(o); g.gain.setValueAtTime(env(o), T); // a clip that starts late joins in at the right spot
          for (const v of [fi, D - fo, D].sort((a, b) => a - b)) if (v > o) g.gain.linearRampToValueAtTime(env(v), T + v - o);
          if (o > .0015) { x.gain.value = 0; x.gain.setValueAtTime(0, T); /* silent from the very first sample: the sound can begin a hair before this time */ x.gain.linearRampToValueAtTime(1, T + J); } if (cut) { x.gain.setValueAtTime(1, Math.max(Z, T + J)); x.gain.linearRampToValueAtTime(0, Math.max(Z, T + J) + J); } // starting or stopping inside a clip
          src.connect(g).connect(x).connect(n.src); const h = { t: t.id, src, re, x: x.gain, more, cut: cut ? Z : 0, z: t0 - from * spb, kill: () => { try { src.stop(this.ctx.currentTime + .05); } catch { } }, end: Z + (cut ? J * 2 + .002 : more) }; src.onended = () => x.disconnect(); src.start(T, r.off + o); src.stop(h.end); this.live.add(h); // stop can be moved later, a fixed length cannot
        } else {
          const clip = r.clip || r.len, base = rs - (r.nOff || 0), k0 = Math.max(0, Math.floor((from - base) / clip) - 1), k1 = Math.ceil((Math.min(to, re) - base) / clip);
          for (let k = k0; k <= k1; k++) for (const q of r.notes) {
            if (q.b >= clip) continue; const b = base + k * clip + q.b; if (b < from - 1e-6 || b >= to - 1e-6 || b < rs - 1e-6 || b >= re - 1e-6 || at(b) < now - .12) continue; // after a stall, missed notes are left out, not played all at once
            this.hit(t, q.p, q.v, at(b), Math.min(q.d, re - b) * spb);
          }
        }
      }
    }
  }
}

// Look-ahead of the compressor and limiter in makeMaster (measured: 480 samples at 48 kHz, on or off).
export const CHAIN = .01;
class Engine {
  constructor() { this.p = newProject(); this.undoS = []; this.redoS = []; this.playing = false; this.recording = false; this.pos = this.base = 0; this.segs = []; this.metro = false; this.countIn = true; this.latMs = 0; this.monitor = false; this.inCh = 'Both'; this.device = ''; this.boost = 'auto'; this.lifted = 1; this.on = {}; this.sel = null; this.held = new Map(); this.rem = []; this.at = new Map(); this.stale = false; }
  emit(k, v) { this.on[k] && this.on[k](v); }
  async init() {
    if (this.ctx) return; this.session('playback'); await player.look(); player.ontick = () => { if (this.playing) this.pump(); }; await this.build();
    navigator.mediaDevices?.addEventListener?.('devicechange', () => { clearTimeout(this.routeT); this.routeT = setTimeout(() => this.route(), 700); }); this.routed = this.routeKey(); setInterval(() => this.guard(), 1000);
  }
  // ---- playback device ----
  routeKey() { return player.outLabel() + '|' + player.wireless(this.ctx) + '|' + player.mics.length; }
  // Opens the sound device with the buffer it needs. The old one keeps going until the new one is ready.
  async build() {
    const ctx = player.open(), was = this.ctx; if (was) ctx.resume().catch(() => { }); await modules(ctx); this.ctx = ctx;
    this.out = this.ctx.out = this.ctx.createGain(); this.out.connect(this.ctx.destination); this.clickOut = this.ctx.createDelay(.1); this.clickOut.delayTime.value = CHAIN; this.held.clear(); this.clickOut.connect(this.out); this.g = new Graph(this.ctx, this.heard); this.g.onTune = (id, d) => this.emit('tune', { id, ...d }); this.click = this.ctx.createGain(); this.click.connect(this.clickOut); if (was) was.close().catch(() => { });
  }
  // Starts playback over on the current device, and carries on from the same place.
  rebuild(stream = this.mic && this.stream) {
    if (this.recording || this.asio) return Promise.resolve(); if (this.building) return this.building;
    return this.building = (async () => { const go = this.playing, fast = this.g.fast, base = this.base; if (go) { this.pos = this.position(); this.halt(); } this.stale = false; if (this.mic) this.closeMic(true); await this.build(); if (stream) await this.openMic(stream); this.setFast(fast); this.building = null; if (go) { await this.play(); this.base = base; } this.emit('transport'); })().catch(e => { this.building = null; throw e; });
  }
  async route() { await player.look(); const k = this.routeKey(); if (k === this.routed) return; this.routed = k; this.emit('route'); if (this.recording || !(this.playing || this.mic)) this.stale = true; else await this.rebuild().catch(() => { this.stale = true; }); }
  guard() {
    if (this.playing && !this.asio && !this.building && this.ctx.state !== 'running' && this.ctx.state !== 'closed') this.ctx.resume().catch(() => { }); // a phone call or a headset reconnecting pauses the sound
    if (!this.playing && !this.building && this.ctx.state === 'running') { const w = player.wireless(this.ctx); if (w !== this.air) { this.air = w; this.routed = this.routeKey(); if (player.want(this.ctx) > player.level && !this.asio && !this.recording) this.stale = true; this.emit('route'); } }
    if (!this.playing || this.asio || this.building) { player.mark = null; return; } if (!player.watch(this.ctx)) return;
    if (this.recording) this.short = true; else if (player.raise()) { this.emit('steady'); this.rebuild().catch(() => { }); }
  }
  async wake() { this.weigh(); if (!this.playing && !this.recording && !this.asio && player.want(this.ctx) > player.level) this.stale = true; if (this.building) await this.building; if ((this.stale || this.ctx.state === 'closed') && !this.playing && !this.recording) await this.rebuild(); if (this.ctx.state !== 'running') await Promise.race([this.ctx.resume(), new Promise(r => setTimeout(r, 1500))]); }
  session(type) { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch { } } // iPhone: play even when the ring switch is on silent
  // ---- recorded instruments ----
  // Fetches what the song needs. Waits a little before playing, so the first notes are already the real thing.
  async sounds(wait) { if (ready(this.p)) return; let bad = false; const all = loadAll(this.p).catch(() => { bad = true; }); if (wait) { this.emit('loading', true); await Promise.race([all, new Promise(r => setTimeout(r, wait))]); if (!bad) return this.emit('loading', false); } await all; if (bad && (wait || Date.now() - (this.warned || 0) > 60000)) { this.warned = Date.now(); this.emit('nosound'); } }
  arrived(file) { if (this.playing && !this.recording) { const ids = this.p.tracks.filter(t => t.regions.length && fileOf(t) === file).map(t => t.id); if (ids.length) this.renew(ids); } }
  // ---- editing ----
  // Live sessions: rem lists what other people changed, and at says how much of it each undo step already includes.
  snap() { const s = JSON.stringify(this.p); if (this.shared || this.rem.length) { this.at.set(s, this.rem.length); if (this.at.size > 900) { const k = new Set([...this.undoS, ...this.redoS]); for (const q of this.at.keys()) if (q !== s && !k.has(q)) this.at.delete(q); } } return s; }
  checkpoint(s = this.snap()) { if (this.undoS[this.undoS.length - 1] !== s) { this.undoS.push(s); if (this.undoS.length > 150) this.undoS.shift(); } this.redoS = []; }
  edit(fn) { this.checkpoint(); const r = fn(this.p); this.changed(); return r; }
  get heard() { return this.view ? this.view(this.p) : this.p; }
  soft() { this.g.sync(this.heard); }
  changed() { this.g.sync(this.heard); this.sounds(); this.warm(); if (this.playing && !this.recording) this.renew(); this.emit('change'); }
  // What playback depends on, track by track. Volume, mute, effects and names take effect by themselves.
  parts() { const p = this.p, s = new Map(p.tracks.map(t => [t.id, JSON.stringify([t.type, t.inst, t.kit, t.pads, t.regions, t.auto.vol, t.auto.pan, t.fade, t.tune.on])])); s.all = JSON.stringify([p.bpm, p.sig]); s.loop = JSON.stringify(p.loop); return s; }
  // After an edit, only the tracks that changed start again. Everything else plays on without a gap.
  renew(force) {
    const was = this.drawn, is = this.drawn = this.parts(); if (!was || was.all !== is.all) return this.reseek();
    if (was.loop !== is.loop) { const L = this.p.loop, a = JSON.parse(was.loop), last = this.segs[this.segs.length - 1], on = L.on && L.b - L.a > .2, spb = 60 / this.p.bpm; if (last.t > this.ctx.currentTime || this.position() < last.b - .001 || (on && this.sb >= L.b && this.position() < L.b)) return this.reseek(); if (on || a.on) this.g.until(on && this.sb < L.b ? L.b : 1e9, spb); }
    const ids = new Set(force || []); for (const [id, s] of is) if (was.get(id) !== s) ids.add(id); if (!ids.size) return;
    const t = this.ctx.currentTime + .045 + this.ahead, g = this.segs[this.segs.length - 1], b = g.b + (t - g.t) * this.p.bpm / 60; if (t < g.t || b < 0) return this.reseek(); // just around a loop point or the first beat
    if (b >= this.sb) { this.pump(); return; } const L = this.p.loop, end = L.on && !this.recording && L.b - L.a > .2 && b < L.b ? L.b : 1e9; this.g.silence(ids); this.g.schedule({ ...this.p, tracks: this.p.tracks.filter(t => ids.has(t.id)) }, b, this.sb, t, end, true);
  }
  // How much work the song is, in rough percent of one processor core (measured). A big song gets a bigger buffer before it can crackle.
  weigh() { const big = { shimmer: 24, cathedral: 20, cave: 13, reverb: 12, stadium: 10, place3d: 9, hall: 8, spring: 6, orbit: 6, plate: 6, ears: 5, graincloud: 4, haze: 4, faraway: 4, choir: 3, oldradio: 3, eq: .3, comp: .7, delay: .4, chorus: .8, width: .2 }; const H = this.heard; let s = H.space && H.tracks.some(t => t.send > 0) ? 7 : 2; for (const t of H.tracks) { if (t.mute) continue; s += t.type === 'audio' ? .5 : 1.3; if (t.tune.on && t.type === 'audio') s += 2.5; for (const f of t.fx) if (f.on) s += big[f.type] || 1.2; } if (PHONE) s *= 2; player.heavy = this.monitor || s < 18 ? 0 : s < 45 ? 1 : s < 80 ? 2 : 3; }
  // Makes the song's synth notes and the right buffer ready before they are needed.
  warm() { clearTimeout(this.warmT); this.warmT = setTimeout(() => { this.weigh(); if (this.ctx && !this.playing && !this.recording && !this.opening && !this.asio && !this.held.size && !this.building && this.ctx.state === 'running' && player.want(this.ctx) !== player.level) this.rebuild().catch(() => { this.stale = true; }); const spb = 60 / this.p.bpm, sr = this.ctx?.sampleRate; if (!sr || this.recording) return; for (const t of this.p.tracks) if (t.type === 'inst') for (const r of t.regions) if (r.notes && !r.mute) for (const q of r.notes) prepare(sr, Math.min(q.d, (r.clip || r.len) - q.b, r.len) * spb, q.p, q.v, t.inst); }, 250); }
  history(from, to) { if (!from.length || this.recording) return; to.push(this.snap()); const s = from.pop(); this.p = JSON.parse(s); for (const o of this.rem.slice(this.at.get(s) ?? 0)) apply(this.p, o); if (!this.track()) this.sel = this.p.tracks[0]?.id || null; this.changed(); } // undoes your own changes and keeps theirs
  // Changes from other people in a live session.
  remote(ops) { apply(this.p, ops); this.rem.push(ops); if (!this.track()) this.sel = this.p.tracks[0]?.id || null; this.g.sync(this.heard); this.sounds(); const quiet = q => ['vol', 'pan', 'mute', 'solo', 'name', 'color', 'lyrics', 'gain'].includes(q.p[q.p.length - 1]) || ['fx', 'tune', 'master'].some(k => q.p.includes(k)); this.warm(); if (this.playing && !this.recording && !ops.every(quiet)) this.renew(); this.emit('change'); }
  undo() { this.history(this.undoS, this.redoS); } redo() { this.history(this.redoS, this.undoS); }
  load(p) { this.emit('load'); this.stop(); this.rem = []; this.at.clear(); p.punch ??= newProject().punch; p.tracks.forEach(t => t.fade ??= { i: 0, o: 0 }); this.p = p; this.undoS = []; this.redoS = []; this.pos = this.base = 0; this.sel = p.tracks[0]?.id || null; this.changed(); }
  track(id = this.sel) { return this.p.tracks.find(t => t.id === id); }
  region(id) { for (const t of this.p.tracks) for (const r of t.regions) if (r.id === id) return { t, r }; return null; }
  length() { return Math.max(0, ...this.p.tracks.flatMap(t => t.regions.map(r => r.start + regionLen(r, this.p.bpm)))); }
  addBuffer(chs, sr) { const b = new AudioBuffer({ numberOfChannels: chs.length, length: Math.max(1, chs[0].length), sampleRate: sr }); chs.forEach((c, i) => b.copyToChannel(c, i)); const id = uid(); buffers.set(id, b); return id; }
  async decode(ab) { const b = await this.ctx.decodeAudioData(ab); const id = uid(); buffers.set(id, b); return id; }
  // ---- transport ----
  // Delay from the studio to your ears, and the full trip out and back in for recordings.
  outLat() { return this.asio && this.asio.out != null ? this.asio.out : (this.ctx.outputLatency || 0) + player.radio(this.ctx); }
  recLat() { return this.loopLat() + this.chain; }
  get chain() { return this.g.fast ? 0 : CHAIN; }
  setFast(v) { this.warm(); this.g.setFast(v); this.clickOut.delayTime.value = this.chain; } // skips mastering while you listen to yourself
  loopLat() { const a = this.asio, base = this.ctx.baseLatency || 0; return a && this.asioIn ? a.in + (a.out != null ? a.out : base + this.outLat()) + a.latMs / 1000 : (a && a.out != null ? 0 : base) + this.outLat() + this.latMs / 1000; }
  position() { if (!this.playing) return this.pos; const now = player.now(this.ctx) - (this.asio && this.asio.out != null ? 0 : this.ctx.baseLatency || 0) - this.outLat() - this.chain; let s = this.segs[0]; for (const x of this.segs) if (x.t <= now) s = x; return Math.max(s.b, s.b + (now - s.t) * this.p.bpm / 60); }
  async play(lead = .06) {
    if (this.playing || this.opening) return; await this.wake(); if (!ready(this.p)) { this.opening = true; try { await this.sounds(8000); } finally { this.opening = false; } } if (this.playing) return; player.reset(); this.playing = true; this.drawn = this.parts(); const spb = 60 / this.p.bpm; let t0 = this.ctx.currentTime + lead + this.ahead;
    this.clicking = false; if (this.recording && this.countIn) { for (let i = 0; i < this.p.sig; i++) this.tickSound(t0 + i * spb, i === 0); t0 += this.p.sig * spb; }
    if (this.p.loop.on && !this.recording && this.pos >= this.p.loop.b - 1e-6) this.pos = this.p.loop.a; this.base = this.pos;
    this.begin(t0); player.start(40); this.pump(); this.emit('transport');
  }
  // base is the start point: play begins there and stop goes back to it. Clicking the timeline moves it.
  seek(b) { this.base = Math.max(0, b); this.reseek(b); }
  get ahead() { const b = this.ctx.baseLatency || 0; return b > .02 ? b * 1.2 : 0; } // big buffers are filled in one go, so sounds have to be ready earlier
  begin(t0) { this.segs = [{ t: t0, b: this.pos }]; this.sb = this.pos; this.st = t0; this.fresh = true; }
  reseek(b = this.position()) { if (this.playing) this.drawn = this.parts(); if (!this.playing) { this.pos = Math.max(0, b); return; } this.g.silence(); this.click.disconnect(); this.click = this.ctx.createGain(); this.click.connect(this.clickOut); this.pos = Math.max(0, b); this.begin(this.ctx.currentTime + .045 + this.ahead); this.pump(); }
  pump() {
    if (this.clicking && !this.metro) { const o = this.click; o.disconnect(); this.click = this.ctx.createGain(); this.click.connect(this.clickOut); } this.clicking = this.metro; // off means off now
    const P = this.recording && this.recPunch; // stop once the last wanted sound has come back in
    if (P && this.ctx.currentTime > this.segs[0].t + (P.b - this.recStart) * 60 / this.p.bpm + (this.recNotes ? this.outLat() + this.chain : this.recLat()) + .08) { this.stopRec(); return; }
    const p = this.recording ? { ...this.p, tracks: this.p.tracks.map(t => t.id === this.recTrack ? { ...t, fade: null, regions: P ? carve(t.regions, P.a, P.b, this.p.bpm) : t.regions } : t) } : this.p, /* you always hear yourself in full */ spb = 60 / p.bpm, L = p.loop, looping = L.on && !this.recording && L.b - L.a > .2; let guard = 0;
    while (this.st < this.ctx.currentTime + .8 + (this.ctx.baseLatency || 0) * 2.5 && guard++ < 50) {
      const end = looping && this.sb < L.b ? L.b : 1e9, to = Math.min(end, this.sb + .15 / spb);
      this.g.schedule(p, this.sb, to, this.st, end, this.fresh, null);
      if (this.metro) for (let b = Math.ceil(this.sb - 1e-6); b < to - 1e-6; b++) this.tickSound(this.st + (b - this.sb) * spb, b % p.sig === 0);
      this.st += (to - this.sb) * spb; this.sb = to; this.fresh = false;
      if (to === end) { this.sb = L.a; this.fresh = true; this.segs.push({ t: this.st, b: L.a }); if (this.segs.length > 8) this.segs.shift(); }
    }
    if (!this.recording && !looping && this.position() > this.length() + p.sig && this.length() > 0) { if (this.base >= this.length() - .01) this.base = 0; this.stop(); }
  }
  tickSound(t, hi) { const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.frequency.value = hi ? 1650 : 1100; g.gain.value = 0; g.gain.setValueAtTime(.25, t); g.gain.exponentialRampToValueAtTime(.001, t + .05); o.connect(g).connect(this.click); o.start(t); o.stop(t + .06); }
  stop(here) { if (this.recording) { this.stopRec(); return; } if (!this.playing) return; if (here) this.base = this.position(); this.pos = this.base; this.halt(); }
  halt() { this.playing = false; player.stop(); this.g.silence(); this.click.disconnect(); this.click = this.ctx.createGain(); this.click.connect(this.clickOut); this.emit('transport'); }
  // ---- live notes ----
  noteOn(midi, vel = .85) { const t = this.track(); if (!t || t.type === 'audio') return; this.wake(); if (!this.playing) this.g.unfade(t.id); const pit = t.type === 'drum' ? ((midi % 12) + 12) % 12 % 8 : midi; this.noteOff(midi); const n = { h: null, b: this.position(), p: pit, v: vel }, go = () => { if (this.held.get(midi) === n) n.h = this.g.hit(t, pit, vel, this.ctx.currentTime, null); }, f = fileOf(t); this.held.set(midi, n); if (f && !isLoaded(f)) loadSound(f).then(go, go); else go(); } // waits for the real sound, never plays a different one first
  noteOff(midi) { const n = this.held.get(midi); if (!n) return; this.held.delete(midi); n.h && n.h.off(this.ctx.currentTime); if (this.recording && this.recNotes) { const s = this.recStart; if (n.b >= s - .2 && this.ctx.currentTime > this.segs[0].t) this.recNotes.push({ b: Math.max(0, n.b - s), d: Math.max(.05, this.position() - n.b), p: n.p, v: n.v }); } }
  // ---- recording ----
  async openMic(stream) {
    if (this.mic && !stream) return;
    this.closeMic(!!stream); const direct = !stream && this.asioIn; if (!direct) this.session('play-and-record');
    if (!direct && !stream) {
      const get = id => navigator.mediaDevices.getUserMedia({ audio: { deviceId: id ? { exact: id } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false } }), named = player.mics.some(m => m.label);
      let c = player.chooseMic(this.device), s; try { s = await get(c.id); } catch (e) { if (!c.swapped) throw e; s = await get(''); }
      await player.look(); if (!named) { c = player.chooseMic(this.device); if (c.swapped) try { const q = await get(c.id); s.getTracks().forEach(t => t.stop()); s = q; } catch { c = { ...c, swapped: false, wireless: true }; } } // names are only shown after you allow the microphone
      this.micInfo = c; this.emit('mic', c);
      // A Bluetooth headset changes how it plays when a microphone opens. Give it a moment, then open playback again to match.
      const wl = !this.asio && player.wireless(this.ctx), moved = c.wireless || PHONE || this.routeKey() !== this.routed; this.moved = wl && moved;
      if (!this.asio && moved && (c.wireless || wl)) { await new Promise(r => setTimeout(r, c.wireless ? 900 : 350)); await player.look(); this.routed = this.routeKey(); if (this.building) await this.building; await this.rebuild(s); return; }
      stream = s;
    }
    this.stream = direct ? null : stream; if (stream) stream.getAudioTracks()[0].onended = () => { if (this.stream !== stream) return; if (this.recording) this.stopRec(); this.closeMic(); this.emit('miclost'); };
    this.mic = direct || this.ctx.createMediaStreamSource(this.stream); this.rec = new AudioWorkletNode(this.ctx, 'rec', { outputChannelCount: [1] }); this.rec.port.postMessage({ ch: direct ? 'Both' : this.inCh }); this.recAn = this.ctx.createAnalyser(); this.recAn.fftSize = 2048;
    const z = this.ctx.createGain(); z.gain.value = 0; this.monG = this.ctx.createGain(); this.monG.gain.value = 0; this.mic.connect(this.rec); this.rec.connect(this.recAn).connect(z).connect(this.ctx.destination); this.rec.connect(this.monG); this.routeMon(); this.emit('transport');
  }
  closeMic(keep) { if (!this.mic) return; this.mic.disconnect(); this.rec.disconnect(); this.monG.disconnect(); if (!keep && this.stream) this.stream.getTracks().forEach(t => t.stop()); this.mic = null; if (keep) return; this.stream = null; this.session('playback'); if (this.moved && player.wireless(this.ctx)) this.stale = true; this.moved = false; }
  // How much louder the microphone is made: by itself on phones, or a fixed amount you pick (in dB).
  get micGain() { return this.asioIn || this.boost === 'off' ? 1 : this.boost === 'auto' ? PHONE ? Math.max(2, Math.min(6, this.lifted)) : 1 : Math.pow(10, this.boost / 20); }
  routeMon() { if (!this.mic) return; this.monG.disconnect(); const t = this.track(); if (t && t.type === 'audio' && this.monitor) { this.monG.connect(this.g.t.get(t.id).inp); this.monG.gain.value = this.micGain; } }
  async record() {
    if (this.recording) return this.stopRec(); const t = this.track(); if (!t) return; await this.wake(); await this.sounds(8000); if (this.playing) this.stop(true);
    if (t.type === 'audio') { await this.openMic(); this.routeMon(); this.chunks = []; this.peaks = []; this.rec.port.onmessage = e => { if (e.data.x) { this.chunks.push(e.data); let m = 0; for (const v of e.data.x) m = Math.max(m, Math.abs(v)); this.peaks.push({ t: e.data.t, m }); } }; this.take = this.stream && Take.can(this.stream) && (player.level > 0 || this.micInfo?.wireless || player.wireless(this.ctx)) ? new Take(this.stream, this.inCh) : null; this.take?.start(); this.rec.port.postMessage({ on: true }); this.recNotes = null; }
    else this.recNotes = [];
    const P = this.p.punch; this.recPunch = P.on ? { a: P.a, b: P.b } : null; if (P.on && this.pos >= P.a - 1e-6) this.pos = Math.max(0, P.a - this.p.sig); // lead in from one bar before
    this.recGain = this.micGain; this.recording = true; this.recChain = this.chain; this.recTrack = t.id; this.recStart = this.pos; await this.play();
  }
  async stopRec() {
    this.saving = performance.now() + 2000;
    for (const m of [...this.held.keys()]) this.noteOff(m);
    const endPos = this.position(), t0 = this.segs[0].t, t = this.track(this.recTrack), start = this.recStart, audio = !this.recNotes, P = this.recPunch, bpm = this.p.bpm; let made = null;
    const from = P ? P.a : start, early = P && endPos <= P.a + .05, place = len => { if (P) t.regions = carve(t.regions, made.start, Math.min(P.b, made.start + len), bpm); t.regions.push(made); };
    this.recording = false; this.pos = this.base = start; this.halt();
    if (audio) {
      const port = this.rec.port, prev = port.onmessage; await new Promise(res => { const to = setTimeout(res, 300); port.onmessage = e => { if (e.data.done) { clearTimeout(to); res(); } else prev(e); }; port.postMessage({ on: false, flush: true }); });
      const take = this.take, clean = take ? await take.stop() : null; take?.close(); this.take = null;
      const sr = this.ctx.sampleRate, lat = this.loopLat() + this.recChain, ch = this.chunks;
      if (ch.length && t && !early) {
        const n0 = ch.reduce((s, c) => s + c.x.length, 0); let all = new Float32Array(n0), o = 0; for (const c of ch) { all.set(c.x, o); o += c.x.length; }
        if (clean) try { const f = fit(clean.sr === sr ? clean.x : resample(clean.x, sr / clean.sr), all, sr); this.lastFit = f && { offset: f.offset, drift: f.drift, holes: clean.holes }; if (f) all = f.x; } catch (e) { console.warn(e); }
        const n = all.length, cut = Math.round((t0 + (from - start) * 60 / bpm + lat - ch[0].t) * sr), raw = all.slice(Math.max(0, cut), P ? Math.max(0, cut + Math.round((P.b - P.a) * 60 / bpm * sr)) : n); let x = raw; if (!this.asioIn && this.boost !== 'off' && (PHONE || this.boost !== 'auto')) { const L = lift(raw, sr, this.boost === 'auto' ? P && this.lifted > 1 ? this.lifted : 0 : this.micGain); x = L.x; if (L.g > 1) this.lifted = L.g; } const st = cut >= 0 ? from : from - cut / sr * bpm / 60;
        if (x.length > sr * .05) this.edit(() => { const id = this.addBuffer([x], sr); made = { id: uid(), name: 'Take ' + (t.regions.length + 1), start: st, buf: id, off: 0, dur: x.length / sr, fi: 0, fo: 0, gain: 1 }; place(regionLen(made, bpm)); });
      }
      this.chunks = [];
    } else if (P) {
      const e = Math.min(endPos, P.b), len = e - P.a, notes = early ? [] : this.recNotes.map(n => ({ ...n, b: n.b + start - P.a })).filter(n => n.b > -.1 && n.b < len - .01).map(n => { const b = Math.max(0, n.b); return { ...n, b, d: Math.max(.05, Math.min(n.d + n.b - b, len - b)) }; });
      if (t && notes.length) this.edit(() => { made = { id: uid(), name: 'Played part', start: P.a, len, clip: len, notes }; place(len); });
    } else if (t && this.recNotes.length) { const len = Math.max(1, Math.ceil((endPos - start) / this.p.sig) * this.p.sig), notes = this.recNotes; this.edit(() => { made = { id: uid(), name: 'Played part', start, len, clip: len, notes }; t.regions.push(made); }); }
    this.recNotes = null; if (this.short) { this.short = false; if (player.raise()) { this.stale = true; this.emit('steady'); } } if (P && !made) this.emit('punchmiss', early); this.saving = 0; this.emit('recorded', made); this.emit('transport');
  }
  // ---- rendering ----
  async render({ p: src = this.p, only, from = 0, to, master = true, sr = 48000, tail = 2.5 } = {}) {
    const p = JSON.parse(JSON.stringify(src)); if (only) { p.tracks = p.tracks.filter(t => t.id === only); p.tracks.forEach(t => { t.solo = false; t.mute = false; }); }
    if (!master) p.master = { ...p.master, on: false, vol: 1 }; const spb = 60 / p.bpm; to = to ?? this.length(); const sec = Math.max(.1, (to - from) * spb + tail), ctx = new OfflineAudioContext(2, Math.ceil(sec * sr), sr);
    for (const f of filesOf(p)) await loadSound(f).catch(() => { throw new Error('an instrument could not load. Check your internet connection and try again.'); }); // an export never uses stand-ins
    await modules(ctx); const g = new Graph(ctx, p, { t0: .02, b0: from }); g.schedule(p, from, to, .02, to, true); const b = await ctx.startRendering(); return [b.getChannelData(0), b.getChannelData(1)];
  }
}
export const eng = new Engine(); loader.used = () => filesOf(eng.p); loader.done = f => eng.arrived(f);

// ---- worker jobs ----
const W = new Worker('js/worker.js', { type: 'module' }), wait = new Map(); let jid = 0;
W.onmessage = e => { const { id, ok, err, p } = e.data, w = wait.get(id); if (!w) return; if (p !== undefined) return w.prog && w.prog(p); wait.delete(id); err ? w.rej(new Error(err)) : w.res(ok); };
export const job = (name, args, prog) => new Promise((res, rej) => { wait.set(++jid, { res, rej, prog }); W.postMessage({ id: jid, job: name, args }); });
export const chans = b => Array.from({ length: Math.min(2, b.numberOfChannels) }, (_, i) => b.getChannelData(i));
export const regionAudio = r => { const b = buffers.get(r.buf), s = Math.floor(r.off * b.sampleRate), e = Math.min(b.length, Math.ceil((r.off + r.dur) * b.sampleRate)); return { chs: chans(b).map(c => c.slice(s, e)), sr: b.sampleRate }; };

// ---- storage ----
const dbp = new Promise((res, rej) => { const q = indexedDB.open('emberdeck', 1); q.onupgradeneeded = () => { q.result.createObjectStore('projects'); q.result.createObjectStore('audio'); }; q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
const tx = async (store, mode, fn) => { const db = await dbp; return new Promise((res, rej) => { const t = db.transaction(store, mode), r = fn(t.objectStore(store)); t.oncomplete = () => res(r && r.result); t.onerror = t.onabort = () => rej(t.error); }); };
export const usedBuffers = p => [...new Set(p.tracks.flatMap(t => [...t.regions.map(r => r.buf), ...t.pads.map(d => d.buf)]).filter(Boolean))];
const stored = new Set();
export async function saveLocal(p) { p = JSON.parse(JSON.stringify(p)); for (const id of usedBuffers(p)) if (!stored.has(id) && buffers.has(id)) { const b = buffers.get(id); await tx('audio', 'readwrite', s => s.put({ sr: b.sampleRate, chs: chans(b).map(c => c.slice()) }, id)); stored.add(id); } await tx('projects', 'readwrite', s => s.put({ p, at: Date.now() }, p.id)); }
export const listLocal = async () => (await tx('projects', 'readonly', s => s.getAll())).sort((a, b) => b.at - a.at);
export async function openLocal(p) { for (const id of usedBuffers(p)) if (!buffers.has(id)) { const a = await tx('audio', 'readonly', s => s.get(id)); if (a) { eng.addBufferAs(id, a.chs, a.sr); stored.add(id); } } eng.load(p); }
export async function deleteLocal(id) {
  await tx('projects', 'readwrite', s => s.delete(id)); const keep = new Set((await listLocal()).flatMap(x => usedBuffers(x.p))); usedBuffers(eng.p).forEach(b => keep.add(b));
  const keys = await tx('audio', 'readonly', s => s.getAllKeys()); for (const k of keys) if (!keep.has(k)) { await tx('audio', 'readwrite', s => s.delete(k)); stored.delete(k); }
}
Engine.prototype.addBufferAs = function (id, chs, sr) { const b = new AudioBuffer({ numberOfChannels: chs.length, length: chs[0].length, sampleRate: sr }); chs.forEach((c, i) => b.copyToChannel(c, i)); buffers.set(id, b); };
// Project file: "EMBR" + header length + JSON header + raw 32-bit audio
export function packProject(p) { const audio = [], parts = []; for (const id of usedBuffers(p)) { const b = buffers.get(id); if (!b) continue; const c = chans(b); audio.push({ id, sr: b.sampleRate, n: b.length, ch: c.length }); parts.push(...c); } const h = new TextEncoder().encode(JSON.stringify({ v: 1, p, audio })); return new Blob(['EMBR', new Uint32Array([h.length]), h, ...parts]); }
export function unpackProject(ab) {
  if (new DataView(ab).getUint32(0) === 0x504b0304) { const z = new DataView(ab), at = 30 + z.getUint16(26, true) + z.getUint16(28, true); if (z.getUint16(8, true)) throw new Error('Unzip this file first, then open the .embr file inside it.'); ab = ab.slice(at, at + z.getUint32(18, true)); } // saved from the iPhone version
  const dv = new DataView(ab); if (new TextDecoder().decode(new Uint8Array(ab, 0, 4)) !== 'EMBR') throw new Error('This is not an Emberdeck project file.');
  const n = dv.getUint32(4, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 8, n))); let o = 8 + n;
  for (const a of h.audio) { const c = []; for (let i = 0; i < a.ch; i++) { c.push(new Float32Array(ab.slice(o, o + a.n * 4))); o += a.n * 4; } eng.addBufferAs(a.id, c, a.sr); } return h.p;
}
