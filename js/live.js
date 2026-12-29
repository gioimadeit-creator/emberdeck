// Live collab: everyone with the code works on the same song at the same time.
// The host's PC puts all changes in one order. "base" is the song everyone agrees on, and our own newer changes are kept on top of it.
import { eng, buffers, chans, usedBuffers, uid, saveLocal } from './engine.js';
import { diff, apply, clone, same } from './sync.js';
import { WEB, SITE, EXE, toast } from './kit.js';
import * as net from './net.js';

export const PAGE = !!document.querySelector('meta[name=emberdeck-live]'); // opened from someone's PC by link or QR code
export const canLive = !WEB || PAGE || !!SITE;
const COLORS = ['#5cc8b8', '#c58bff', '#f26d85', '#8fce63', '#6aa9ff', '#ffd05c'];
const nap = ms => new Promise(r => setTimeout(r, ms));

export const live = {
  on: false, state: '', code: '', url: '', host: false, people: new Map(), me: uid(), onchange() { }, busy: () => false,
  get name() { return localStorage.getItem('emberdeck-name') || (this.host ? 'Host' : 'Guest'); }, set name(v) { localStorage.setItem('emberdeck-name', v.trim().slice(0, 24)); },

  async ask(path, { code = this.code, ...o } = {}) {
    const r = SITE ? await net.ask(path, { ...o, me: this.me }) : await fetch('live/' + path, { cache: 'no-store', signal: AbortSignal.timeout(path.startsWith('audio') ? 300000 : 45000), ...o, headers: { 'X-Emberdeck': '1', 'X-Code': code, 'X-Id': this.me } });
    if (r.ok) return r; let why = ''; try { why = (await r.json()).error; } catch { } const e = new Error(why || 'The live session did not answer.'); e.status = r.status; throw e;
  },
  // Starts sharing the song that is open now.
  async start() { const i = await (await this.ask('host', { method: 'POST' })).json(); this.begin(i.code, i.url, true); this.base = clone(eng.p); await this.sendAudio(eng.p); await this.ask('snap?at=0', { method: 'POST', body: JSON.stringify(this.base) }); this.shadow = clone(this.base); this.ready = true; this.run(); },
  async join(code) {
    code = code.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (code.length !== 10) throw new Error('The code has 10 letters and numbers.');
    if (PAGE) await this.ask('hello', { code }); else await this.ask('join?code=' + code, { method: 'POST' });
    if (eng.p.tracks.length || eng.p.lyrics) await saveLocal(eng.p); this.begin(code, '', false); this.run(); await this.first;
  },
  // After the host's window is reloaded, step back into the session it was running.
  async resume() { try { const i = await (await this.ask('info')).json(); if (!i.code) return false; this.begin(i.code, i.url || '', i.host); this.run(); await this.first; return true; } catch { return false; } },
  begin(code, url, host) { Object.assign(this, { on: true, state: 'on', code, url, host, me: uid(), seq: -1, n: 0, pend: [], out: [], inbox: [], pv: 0, people: new Map(), had: new Set(), miss: new Map(), ready: false, base: null, shadow: null, run_: {}, sent: '', whoAt: 0 }); if (host && !this.resuming) this.seq = -1; this.first = new Promise((ok, no) => { this.gotFirst = ok; this.noFirst = no; }); this.first.catch(() => { }); eng.shared = true; this.onchange(); },
  run() { const r = this.run_; this.poll(r); this.push(r); this.tick(r); },
  async leave(msg) {
    if (!this.on) return; const was = this.host; if (SITE && location.hash) history.replaceState(null, '', location.pathname); // that invite is used up
    this.on = false; this.run_ = null; eng.shared = false; this.people = new Map(); this.noFirst(new Error(msg || 'Left the session')); if (this.ready && (eng.p.tracks.length || eng.p.lyrics)) saveLocal(eng.p).catch(() => { });
    this.ask('leave', { method: 'POST', keepalive: true }).catch(() => { }).finally(() => { if (!PAGE) this.ask('end', { method: 'POST' }).catch(() => { }); }); this.host = false; this.state = ''; this.onchange(); toast(msg || (was ? 'Live session ended' : 'You left the live session. A copy of the song is saved here.'), 6000);
  },

  // ---- other people's changes ----
  async poll(r) {
    let fails = 0, since = 0; while (this.run_ === r) {
      try {
        const d = await (await this.ask(`poll?after=${this.seq}&pv=${this.pv}`)).json(); if (this.run_ !== r) return; if (fails) { fails = 0; this.state = 'on'; this.onchange(); }
        for (const [seq, from, text] of d.m) { this.seq = seq; try { this.inbox.push({ seq, from, ...(from === '' ? { snap: JSON.parse(text) } : JSON.parse(text)) }); } catch { } }
        this.pv = d.pv; const old = this.people, now = new Map(); for (const id in d.who) if (id !== this.me) try { const w = JSON.parse(d.who[id]), o = old.get(id); now.set(id, o && o.raw === d.who[id] ? o : { ...w, raw: d.who[id], at: performance.now(), n: String(w.n).slice(0, 24), c: /^#[0-9a-f]{6}$/i.test(w.c) ? w.c : COLORS[0] }); } catch { }
        this.people = now; if (old.size !== now.size || [...now].some(([k, w]) => old.get(k)?.n !== w.n)) { for (const [k, w] of now) if (!old.has(k)) toast(w.n + ' joined'); for (const [k, w] of old) if (!now.has(k)) toast(w.n + ' left'); this.onchange(); } eng.emit('look'); this.take();
      } catch (e) {
        if (this.run_ !== r) return; if (e.status === 410) return this.leave('The live session ended. A copy of the song is saved here.'); if (e.status === 403 || e.status === 429) return this.leave(e.message);
        if (!fails) since = Date.now(); if (fails > 20 && Date.now() - since > 120000) return this.leave('The person who started the session could not be reached any more. A copy of the song is saved here.'); if (++fails === 2) { this.state = 'lost'; this.onchange(); } await nap(Math.min(4000, 500 * fails));
      }
    }
  },
  take() {
    if (!this.inbox.length || (this.ready && this.busy())) return; const ms = this.inbox; this.inbox = []; let fresh = null;
    for (const m of ms) { if (m.snap) { this.base = m.snap; if (!this.ready) fresh = m.snap; } else if (this.base) { apply(this.base, m.ops); if (m.from === this.me) this.pend = this.pend.filter(q => q.n > m.n); } }
    if (!this.base) return; this.sent = '';
    if (fresh) { this.loading = true; eng.load(clone(this.base)); this.loading = false; eng.shared = true; this.shadow = clone(this.base); this.ready = true; this.getAudio(); this.gotFirst(); return; }
    const cur = clone(eng.p), mine = diff(this.shadow, cur), want = clone(this.base); for (const q of this.pend) apply(want, q.ops); this.shadow = clone(want); apply(want, mine);
    const ops = diff(cur, want); if (ops.length) { eng.remote(ops); this.getAudio(); }
  },
  // ---- our own changes ----
  async push(r) {
    while (this.run_ === r) {
      await nap(150); if (this.run_ !== r || !this.ready) continue; this.take();
      try {
        if (this.host && this.seq - (this.snapAt || 0) > 1500 && !this.inbox.length && this.base) { const at = this.snapAt = this.seq; await this.ask('snap?at=' + at, { method: 'POST', body: JSON.stringify(this.base) }); }
        if (!this.out.length) {
          const s = JSON.stringify(eng.p); if (s === this.sent) continue; const p = JSON.parse(s); if (usedBuffers(p).some(b => !this.had.has(b) && buffers.has(b))) { await this.sendAudio(p); continue; } // recordings go first, so nobody sees a clip without sound
          const ops = diff(this.shadow, p); this.sent = s; if (!ops.length) continue; this.shadow = p; const m = { n: ++this.n, ops }; this.pend.push(m); this.out.push(m);
        }
        const m = this.out[0]; await this.ask('send?n=' + m.n, { method: 'POST', body: JSON.stringify(m) }); this.out.shift();
      } catch (e) { if (this.run_ === r) { if (e.status === 409) { this.out = []; this.leave('The live session got out of step. A copy of the song is saved here. Join again to continue.'); } else await nap(1200); } }
    }
  },
  // ---- recordings and samples ----
  async sendAudio(p) {
    for (const id of usedBuffers(p)) {
      const b = buffers.get(id); if (this.had.has(id) || !b) continue; const c = chans(b), big = b.length * c.length > 5e6; if (big) toast('Sharing a recording…', 0);
      await this.ask('audio?id=' + id, { method: 'PUT', body: new Blob([new Uint32Array([b.sampleRate, c.length, b.length]), ...c]) }); this.had.add(id); if (big) toast('Recording shared');
    }
  },
  getAudio() {
    const r = this.run_; for (const id of usedBuffers(eng.p)) {
      if (buffers.has(id) || this.miss.has(id)) continue; this.miss.set(id, 1); (async () => {
        while (this.run_ === r) try { const ab = await (await this.ask('audio?id=' + id)).arrayBuffer(), [sr, ch, n] = new Uint32Array(ab, 0, 3); eng.addBufferAs(id, Array.from({ length: ch }, (_, i) => new Float32Array(ab.slice(12 + i * n * 4, 12 + (i + 1) * n * 4))), sr); this.had.add(id); this.miss.delete(id); if (eng.playing && !eng.recording) eng.reseek(); eng.emit('touch'); return; } catch { await nap(1500); }
      })();
    }
  },
  // ---- who is here ----
  async tick(r) {
    while (this.run_ === r) {
      const w = JSON.stringify({ n: this.name, c: COLORS[parseInt(this.me, 36) % COLORS.length], b: Math.round(eng.position() * 4) / 4, s: eng.sel, st: eng.recording ? 'rec' : eng.playing ? 'play' : '' }), t = performance.now();
      if (w !== this.whoSent || t - this.whoAt > 5000) { this.whoSent = w; this.whoAt = t; try { await this.ask('who', { method: 'POST', body: w }); } catch { } }
      if ([...this.people.values()].some(q => q.st)) eng.emit('look'); await nap(400);
    }
  },
  where(w) { return w.st ? w.b + (performance.now() - w.at) / 1000 * eng.p.bpm / 60 : w.b; }
};
addEventListener('pagehide', () => { if (live.on && !live.host) live.ask('leave', { method: 'POST', keepalive: true }).catch(() => { }); });
// Tells Emberdeck.exe that this window is open.
export function alive() { if (!EXE) return; const s = new WebSocket(`ws://${location.host}/alive`); s.onclose = () => setTimeout(alive, 700); }
