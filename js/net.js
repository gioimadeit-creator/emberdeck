// Live collab for the websites, where there is no Emberdeck.exe to act as the server.
// The browser that starts the session keeps the one ordered list of changes (same rules as src/Live.cs). Everyone else connects straight to it with WebRTC.
// Two public message servers (MQTT) only introduce the browsers to each other. What passes through them is locked with a key made from the code, so they cannot read it or join. Either one alone is enough.
const MEET = ['wss://broker.emqx.io:8084/mqtt', 'wss://test.mosquitto.org:8081/mqtt'], ABC = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ', CHUNK = 32768, MAXPEOPLE = 12;
const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
const nap = ms => new Promise(r => setTimeout(r, ms)), hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join(''), rnd = n => crypto.getRandomValues(new Uint8Array(n)), enc = new TextEncoder();
const say = (o, status = 200) => ({ status, data: JSON.stringify(o) }), fail = (status, error) => say({ error }, status);

// ---- the code gives an address to meet at and a key to lock the introduction with ----
async function keys(code) {
  const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']), b = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('emberdeck-live-1'), iterations: 250000 }, base, 384));
  return { id: hex(b.slice(0, 16)), key: await crypto.subtle.importKey('raw', b.slice(16), 'AES-GCM', false, ['encrypt', 'decrypt']) };
}
async function lock(key, kind, o) { const iv = rnd(12), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(kind) }, key, enc.encode(JSON.stringify(o)))); let s = ''; for (const x of [...iv, ...c]) s += String.fromCharCode(x); return btoa(s); }
async function unlock(key, kind, s) { const b = Uint8Array.from(atob(s), c => c.charCodeAt(0)); return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12), additionalData: enc.encode(kind) }, key, b.slice(12)))); }

// ---- the meeting place ----
const str = t => { const b = enc.encode(t); return [b.length >> 8, b.length & 255, ...b]; }, pack = (h, ...b) => { b = b.flat(); let n = b.length; const l = []; do { const x = n & 127; n >>= 7; l.push(n ? x | 128 : x); } while (n); return new Uint8Array([h, ...l, ...b]); };
class Meet {
  constructor(id, onmsg) { this.id = id; this.onmsg = onmsg; this.up = new Set(); this.ready = new Promise((ok, no) => { this.ok = ok; setTimeout(() => no(new Error('Could not reach the connection service. Check your internet and try again.')), 15000); }); this.ready.catch(() => { }); this.socks = MEET.map(() => null); MEET.forEach((u, i) => this.dial(u, i, 1000)); this.beat = setInterval(() => this.up.forEach(w => w.send(new Uint8Array([0xc0, 0]))), 25000); }
  dial(url, i, wait) {
    const w = this.socks[i] = new WebSocket(url, 'mqtt'); let buf = new Uint8Array(0); w.binaryType = 'arraybuffer';
    w.onopen = () => w.send(pack(0x10, str('MQTT'), [4, 2, 0, 60], str('e' + hex(rnd(10)))));
    w.onmessage = e => {
      const d = new Uint8Array(e.data), j = new Uint8Array(buf.length + d.length); j.set(buf); j.set(d, buf.length); buf = j; if (buf.length > 1 << 20) return w.close();
      while (buf.length > 1) {
        let n = 0, m = 1, k = 1, x; do { if (k >= buf.length) return; x = buf[k++]; n += (x & 127) * m; m *= 128; } while (x & 128); if (buf.length < k + n) return; const h = buf[0], b = buf.slice(k, k + n); buf = buf.slice(k + n);
        if (h === 0x20) { if (b[1]) return w.close(); w.send(pack(0x82, [0, 1], str('emberdeck/1/' + this.id), [0])); }
        if (h === 0x90) { wait = 1000; this.up.add(w); if (this.last) w.send(this.last); this.ok(); }
        if (h >> 4 === 3) this.onmsg(new TextDecoder().decode(b.slice(2 + (b[0] << 8 | b[1]))));
      }
    };
    w.onclose = () => { this.up.delete(w); if (!this.shut) setTimeout(() => this.shut || this.dial(url, i, Math.min(20000, wait * 2)), wait); };
  }
  send(to, text, keep) { const p = pack(0x30, str('emberdeck/1/' + to), [...enc.encode(text)]); if (keep) this.last = p; this.up.forEach(w => { if (w.readyState === 1) w.send(p); }); }
  close() { this.shut = true; clearInterval(this.beat); this.socks.forEach(w => w.close()); }
}
const gathered = pc => pc.iceGatheringState === 'complete' ? null : Promise.race([new Promise(r => pc.addEventListener('icegatheringstatechange', () => pc.iceGatheringState === 'complete' && r())), nap(2500)]);

// ---- one connection between two browsers: small messages on one channel, recordings on the other ----
class Link {
  constructor(serve) {
    this.pc = new RTCPeerConnection({ iceServers: ICE }); this.serve = serve; this.asks = new Map(); this.parts = [new Map(), new Map()]; this.n = 0; this.closed = false;
    this.ch = [0, 1].map(id => { const c = this.pc.createDataChannel(id ? 'audio' : 'song', { negotiated: true, id }); c.binaryType = 'arraybuffer'; c.bufferedAmountLowThreshold = 262144; c.onmessage = e => { try { this.got(id, e.data); } catch { this.close(); } }; c.onclose = () => this.close(); return c; });
    this.open = Promise.all(this.ch.map(c => new Promise(r => { c.onopen = r; }))); this.gone = new Promise(r => { this.bye = r; });
    this.pc.onconnectionstatechange = () => { const s = this.pc.connectionState; clearTimeout(this.lost); if (s === 'failed' || s === 'closed') this.close(); if (s === 'disconnected') this.lost = setTimeout(() => this.close(), 6000); };
    this.watch = setInterval(() => { const t = Date.now(); for (const a of this.asks.values()) if (t - a.at > 45000) return this.close(); }, 2000);
  }
  close() { if (this.closed) return; this.closed = true; clearInterval(this.watch); clearTimeout(this.lost); this.pc.close(); for (const a of this.asks.values()) a.no(new Error('The connection dropped.')); this.asks.clear(); this.parts.forEach(p => p.clear()); this.bye(); }
  async put(k, head, body, moved) {
    const c = this.ch[k], blob = body == null ? null : body instanceof Blob ? body : new Blob([body]), len = blob ? blob.size : 0; if (this.closed) throw new Error('The connection dropped.'); c.send(JSON.stringify({ ...head, len }));
    for (let at = 0; at < len; at += 1 << 20) {
      const b = new Uint8Array(await blob.slice(at, at + (1 << 20)).arrayBuffer());
      for (let i = 0; i < b.length; i += CHUNK) {
        if (c.bufferedAmount > 1 << 20) await Promise.race([new Promise(r => c.addEventListener('bufferedamountlow', r, { once: true })), this.gone]); if (this.closed) throw new Error('The connection dropped.');
        const p = b.subarray(i, i + CHUNK), m = new Uint8Array(p.length + 4); new DataView(m.buffer).setUint32(0, head.i); m.set(p, 4); c.send(m); moved?.();
      }
    }
  }
  got(k, d) {
    const P = this.parts[k]; let m;
    if (typeof d === 'string') { if (d.length > 4096) throw 0; m = JSON.parse(d); if (this.serve && (m.len > limit(m.p) || P.size > 60)) throw 0; m.b = []; m.have = 0; if (m.len) return void P.set(m.i, m); }
    else { m = P.get(new DataView(d).getUint32(0)); if (!m) return; m.b.push(new Uint8Array(d, 4)); m.have += d.byteLength - 4; const a = this.asks.get(m.i); if (a) a.at = Date.now(); if (m.have > m.len) throw 0; if (m.have < m.len) { if (m.b.length >= 512) m.b = [new Blob(m.b)]; return; } P.delete(m.i); }
    const body = new Blob(m.b);
    if (this.serve) this.serve(m, body).catch(() => fail(500, 'Something went wrong')).then(r => this.put(k, { i: m.i, s: r.status }, r.data)).catch(() => { });
    else { const a = this.asks.get(m.i); this.asks.delete(m.i); a?.ok(new Response(body, { status: m.s })); }
  }
  ask(path, { method = 'GET', body, me }) {
    return new Promise((ok, no) => { const i = ++this.n, a = { ok, no, at: Date.now() }; this.asks.set(i, a); this.put(path.startsWith('audio') ? 1 : 0, { i, p: path, m: method, id: me }, body, () => { a.at = Date.now(); }).catch(e => { this.asks.delete(i); no(e); }); });
  }
}
const limit = p => /^audio\?/.test(p) ? 400 << 20 : /^send\?/.test(p) ? 64 << 20 : 4096;

// ---- the shared song, kept by whoever started the session ----
class Room {
  constructor() { Object.assign(this, { seq: 0, snapSeq: 0, snap: null, log: [], last: new Map(), people: new Map(), pv: 1, audio: new Map(), bytes: 0, ended: false, links: new Set() }); this.fresh(); }
  fresh() { this.news = new Promise(r => { this.wake = () => { this.fresh(); r(); }; }); }
  async handle(path, method, id, body, host) {
    const [what, qs] = path.split('?'), q = new URLSearchParams(qs); if (this.ended) return fail(410, 'The live session has ended.'); if (!/^[a-z0-9]{0,16}$/.test(id ?? '')) return fail(400, 'Bad id');
    if (what === 'hello') return say({ ok: true });
    if (what === 'send') {
      const n = +q.get('n'), text = await body.text(), last = this.last.get(id) || 0; if (n <= last) return say({ seq: this.seq }); if (n !== last + 1) return fail(409, 'Out of step');
      this.last.set(id, n); this.log.push([++this.seq, id, text]); this.wake(); return say({ seq: this.seq });
    }
    if (what === 'snap' && host) { const at = +q.get('at'); if (at < this.snapSeq || at > this.seq || (at === 0 && this.snap != null)) return fail(409, 'Out of step'); this.snap = await body.text(); this.snapSeq = at; this.log = this.log.filter(m => m[0] > at); this.wake(); return say({ ok: true }); }
    if (what === 'poll') return this.poll(+q.get('after'), +q.get('pv'));
    if (what === 'who') { const t = await body.text(); let p = this.people.get(id); if (!p) this.people.set(id, p = {}); p.at = Date.now(); if (p.t !== t) { p.t = t; this.pv++; this.wake(); } return say({ ok: true }); }
    if (what === 'leave') { if (this.people.delete(id)) { this.pv++; this.wake(); } return say({ ok: true }); }
    if (what === 'audio') {
      const a = q.get('id') || ''; if (!/^[a-z0-9]{1,16}$/.test(a)) return fail(400, 'Bad id'); const have = this.audio.get(a); if (method === 'GET') return have ? { status: 200, data: have } : fail(404, 'Not here yet');
      if (have) return say({ ok: true }); if (this.bytes + body.size > 1.5 * 2 ** 30) return fail(413, 'This recording is too big to share.'); this.bytes += body.size; this.audio.set(a, body); return say({ ok: true });
    }
    return fail(404, 'Unknown');
  }
  async poll(after, pv) {
    for (const until = Date.now() + 20000; ;) {
      const now = Date.now(); let left = false; for (const [k, p] of this.people) if (now - p.at > 15000) { this.people.delete(k); left = true; } if (left) { this.pv++; this.wake(); }
      if (this.ended) return fail(410, 'The live session has ended.'); const snap = this.snap != null && (after < this.snapSeq || after < 0);
      if (snap || (this.log.length && this.seq > after) || this.pv !== pv || now >= until) return say({ m: [...(snap ? [[this.snapSeq, '', this.snap]] : []), ...this.log.filter(m => m[0] > after)], pv: this.pv, who: Object.fromEntries([...this.people].map(([k, p]) => [k, p.t])) });
      await Promise.race([this.news, nap(2000)]);
    }
  }
}

let room = null, meet = null, link = null, joining = null, code = '', turn = 0, awake = null;
// Keeps a phone's screen on during a session, because a sleeping phone drops out.
const stayOn = async () => { try { if ((room || code) && !document.hidden && !awake) { awake = await navigator.wakeLock?.request('screen'); awake?.addEventListener('release', () => { awake = null; }); } } catch { } };
document.addEventListener('visibilitychange', stayOn);

async function host() {
  if (room) return { code, url: invite() }; const c = [...rnd(10)].map(x => ABC[x & 31]).join(''), k = await keys(c), r = new Room();
  const seen = new Map(), m = new Meet(k.id, async d => {
    if (r.ended) return; let o; try { o = await unlock(k.key, 'offer', d); } catch { return; } // whoever sent this does not have the code
    const reply = async x => { const e = await lock(k.key, 'answer', { n: o.n, ...x }); seen.set(o.n, e); m.send(o.back, e); }; if (seen.has(o.n)) return m.send(o.back, seen.get(o.n)); // it comes over both servers, and again if it got lost
    if (seen.size > 500) seen.clear(); seen.set(o.n, ''); if (r.links.size >= MAXPEOPLE) return reply({ full: true }); const l = new Link((q, body) => r.handle(q.p, q.m, q.id, body, false)); r.links.add(l); l.gone.then(() => r.links.delete(l)); const t = setTimeout(() => l.close(), 30000); l.open.then(() => clearTimeout(t));
    try { await reply({}); await l.pc.setRemoteDescription({ type: 'offer', sdp: o.sdp }); await l.pc.setLocalDescription(); await gathered(l.pc); await reply({ sdp: l.pc.localDescription.sdp }); } catch { l.close(); }
  });
  try { await m.ready; } catch (e) { m.close(); throw e; } room = r; meet = m; code = c; stayOn(); return { code, url: invite() };
}
export const invite = () => new URL('./', document.baseURI).href + '#' + code;

async function connect(c) {
  const mine = turn, k = await keys(c), n = hex(rnd(8)), back = hex(rnd(16)); let m, l, again;
  try {
    let got, there = false; const answer = new Promise((ok, no) => { got = { ok, no }; }); answer.catch(() => { });
    m = new Meet(back, async d => { try { const a = await unlock(k.key, 'answer', d); if (a.n !== n) return; there = true; if (a.full) got.no(new Error('This session is full.')); if (a.sdp) got.ok(a.sdp); } catch { } });
    l = new Link(null); await l.pc.setLocalDescription(); await Promise.all([gathered(l.pc), m.ready]); const offer = await lock(k.key, 'offer', { n, back, sdp: l.pc.localDescription.sdp }); m.send(k.id, offer, true); again = setInterval(() => m.send(k.id, offer), 2500);
    setTimeout(() => there || got.no(new Error('No live session has that code right now. Check the code, and that your friend still has Emberdeck open.')), 9000); setTimeout(() => got.no(new Error('No answer. Ask your friend to keep Emberdeck open on their screen, then try again.')), 20000);
    await l.pc.setRemoteDescription({ type: 'answer', sdp: await answer }); clearInterval(again);
    await Promise.race([l.open, Promise.race([l.gone, nap(20000)]).then(() => { throw new Error('Found the session, but this network blocked the connection. Try the same Wi-Fi as your friend, or a different one.'); })]);
    if (mine !== turn) throw new Error('Left the session'); l.gone.then(() => { if (link === l) link = null; }); return link = l;
  } catch (e) { l?.close(); throw e; } finally { clearInterval(again); m?.close(); }
}
const linked = () => link && !link.closed ? link : joining ||= connect(code).finally(() => { joining = null; });
function drop() { turn++; code = ''; link?.close(); link = null; joining = null; awake?.release().catch(() => { }); }

// Answers the same requests Emberdeck.exe answers.
export async function ask(path, o) {
  const what = path.split('?')[0], ok = x => new Response(JSON.stringify(x));
  if (what === 'host') return ok(await host());
  if (what === 'info') return ok({});
  if (what === 'join') { drop(); code = new URLSearchParams(path.split('?')[1]).get('code'); try { const r = await (await linked()).ask('hello', o); stayOn(); return r; } catch (e) { drop(); throw e; } }
  if (what === 'end') { const r = room, m = meet; if (r) { r.ended = true; r.wake(); room = meet = null; setTimeout(() => { m.close(); for (const l of r.links) l.close(); }, 1500); } drop(); return ok({}); }
  if (room) { const r = await room.handle(path, o.method || 'GET', o.me, o.body instanceof Blob ? o.body : new Blob([o.body ?? '']), true); return new Response(r.data, { status: r.status }); }
  if (!code || (what === 'leave' && !link)) return new Response('{"error":"The live session has ended."}', { status: 410 });
  return (await linked()).ask(path, o);
}
export const relayed = async () => { const s = link && await link.pc.getStats(); if (!s) return null; let r = null; s.forEach(x => { if (x.type === 'candidate-pair' && x.nominated && x.state === 'succeeded') r = s.get(x.localCandidateId)?.candidateType; }); return r; };
