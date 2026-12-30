// ASIO connection: opens the driver through Emberdeck.exe and swaps it in for the browser's own sound.
import { eng } from './engine.js';
import { player } from './player.js';

const KEY = 'emberdeck-asio', BLOCK = 256;
const defaults = { on: false, driver: '', rate: 48000, buffer: 0, inp: '0', out: '0,1', useOut: true, safety: 25, direct: 0, latMs: 0 };
let W = null, waiting = null;

export const asio = {
  cfg: { ...defaults }, state: null, drivers: null, stats: { under: 0, inUnder: 0, peak: 0 }, busy: false, error: '', onchange: () => { }, onstats: () => { },
  load() { try { Object.assign(this.cfg, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { } },
  save() { localStorage.setItem(KEY, JSON.stringify(this.cfg)); },

  link() { // connect to the .exe, once
    if (W) return W.ready;
    const w = W = new Worker('js/asio-worker.js'); let ok, no;
    w.ready = new Promise((r, j) => { ok = r; no = j; });
    w.postMessage({ url: location.origin.replace('http', 'ws') + '/asio' });
    w.onmessage = e => {
      const d = e.data; if (w !== W) return;
      if (d.type === 'open') ok();
      else if (d.type === 'gone') { no(new Error('ASIO needs Emberdeck.exe to be running.')); W = null; w.terminate(); this.dropMon('The connection to Emberdeck.exe was lost.'); this.fail('The connection to Emberdeck.exe was lost.'); }
      else if (d.type === 'list') { this.drivers = d.drivers; this.settle('list', d); }
      else if (d.type === 'state') { const reopened = this.state && !waiting; this.state = d; this.settle('state', d); if (reopened) this.wire(); this.onchange(); }
      else if (d.type === 'closed') this.settle('closed', d);
      else if (d.type === 'error') { if (waiting) { const q = waiting; waiting = null; clearTimeout(q.t); q.rej(new Error(d.text)); } else this.fail(d.text); }
      else if (d.type === 'stats') { this.stats.under = d.under; this.stats.peak = d.peak; this.onstats(); }
      else if (d.type === 'mon' || d.type === 'monstats') this.settle(d.type, d);
      else if (d.type === 'monlost') this.dropMon(d.text);
      else if (d.type === 'note') this.onnote?.(d.text);
    };
    return w.ready;
  },
  settle(type, d) { if (waiting && waiting.type === type) { const q = waiting; waiting = null; clearTimeout(q.t); q.res(d); } },
  ask(type, msg) { return new Promise((res, rej) => { waiting = { type, res, rej, t: setTimeout(() => { waiting = null; rej(new Error('The driver did not answer.')); }, 15000) }; W.postMessage(msg); }); },
  send(msg) { W && W.postMessage(msg); },
  async list() { await this.link(); if (waiting) return this.drivers; await this.ask('list', { cmd: 'list' }); if (!this.drivers.includes(this.cfg.driver)) this.cfg.driver = this.drivers[0] || ''; return this.drivers; },

  async start() {
    if (this.busy) return; this.busy = true; this.error = '';
    try {
      await eng.wake(); if (eng.playing) await eng.stop(); await this.list(); if (!this.cfg.driver) throw new Error('No ASIO driver is installed on this PC.');
      this.unwire(); this.state = null;
      const c = this.cfg; await this.ask('state', { cmd: 'open', driver: c.driver, rate: c.rate, buffer: c.buffer, inp: c.inp, out: c.out, useOut: c.useOut ? 1 : 0, safety: c.safety, direct: c.direct, ctxRate: eng.ctx.sampleRate });
      await this.wire(); c.on = true; c.rate = this.state.rate; c.buffer = this.state.buffer; this.save();
    } catch (e) { this.unwire(); this.state = null; this.error = e.message; this.cfg.on = false; this.save(); throw e; } finally { this.busy = false; this.onchange(); }
  },
  async stop() { if (this.busy) return; if (eng.playing) await eng.stop(); this.cfg.on = false; this.save(); this.unwire(); if (this.state && W) try { await this.ask('closed', { cmd: 'close' }); } catch { } this.state = null; this.onchange(); },
  fail(text) { if (!this.state) return; if (eng.playing) eng.stop(); this.unwire(); this.state = null; this.error = text; this.onchange(); this.onfail?.(text); },

  async wire() {
    const s = this.state, ctx = eng.ctx; this.unwire(); this.inTarget = this.cfg.safety / 1000 + s.buffer / s.rate; this.stats = { under: 0, inUnder: 0, peak: 0 };
    const give = { ports: true }, moved = []; // direct lines between the worker and the audio thread
    if (s.inputs.length) {
      const n = this.inNode = new AudioWorkletNode(ctx, 'asioin', { numberOfInputs: 0, outputChannelCount: [2], processorOptions: { ratio: s.rate / ctx.sampleRate, target: this.inTarget * s.rate } });
      n.port.onmessage = e => { this.stats.inUnder = e.data.under; }; const m = new MessageChannel(); n.port.postMessage({ port: m.port2 }, [m.port2]); give.inPort = m.port1; moved.push(m.port1); eng.asioIn = n;
    }
    if (s.useOut && s.outputs.length) {
      const n = this.outNode = new AudioWorkletNode(ctx, 'asioout', { numberOfOutputs: 1, processorOptions: { block: BLOCK } }); const m = new MessageChannel(); n.port.postMessage({ port: m.port2 }, [m.port2]); give.outPort = m.port1; moved.push(m.port1);
      eng.out.disconnect(); eng.out.connect(n); this.sink = ctx.createGain(); this.sink.gain.value = 0; n.connect(this.sink).connect(ctx.destination);
      try { await ctx.setSinkId({ type: 'none' }); } catch { } // frees the Windows device in case the driver wants it alone
    }
    W.postMessage(give, moved);
    // The browser renders in 10 ms bursts, so blocks wait a little less than the buffers suggest (fitted to loopback measurements).
    const early = .005 + s.buffer / 4 / s.rate;
    eng.asio = { out: this.outNode ? s.outFill + s.outLat + BLOCK / 2 / ctx.sampleRate - early : null, in: this.inTarget + s.inLat, latMs: this.cfg.latMs };
    if (eng.monitor && this.inNode) { await eng.openMic(); eng.routeMon(); }
  },
  unwire() {
    if (this.inNode) { eng.closeMic(); this.inNode.port.postMessage('end'); this.inNode.disconnect(); this.inNode = eng.asioIn = null; }
    if (this.outNode) { eng.out.disconnect(); eng.out.connect(eng.ctx.destination); this.outNode.port.postMessage('end'); this.outNode.disconnect(); this.outNode = null; this.sink.disconnect(); eng.ctx.setSinkId?.(player.out || '').catch(() => { }); }
    eng.asio = null; if (this.mon && this.mon.asio) this.mon = null; if (eng.monitor && !eng.mic) eng.monitor = false; eng.setFast(!!(eng.monitor || this.mon));
  },
  // Hear the microphone at once, without effects. Uses the ASIO device when it is quick, otherwise Windows directly.
  mon: null,
  async monitorOn(mic) {
    await eng.wake(); await this.link(); const s = this.state, quick = s && s.useOut && s.inputs.length && s.outputs.length, ms = quick ? (s.inLat + s.outLat) * 1000 : 0;
    if (quick && ms < 30) { this.send({ cmd: 'direct', gain: 1 }); this.mon = { ms, mic: s.driver, asio: true }; }
    else { const r = await this.ask('mon', { cmd: 'mon', on: 1, gain: 1, mic }); if (!r.on) throw new Error(r.text); this.mon = r; }
    eng.monitor = false; eng.routeMon(); eng.setFast(true); this.onchange(); return this.mon;
  },
  async monitorOff() { const m = this.mon; this.mon = null; eng.setFast(eng.monitor); if (m && W) { if (m.asio) this.send({ cmd: 'direct', gain: this.cfg.direct }); else try { await this.ask('mon', { cmd: 'mon', on: 0 }); } catch { } } this.onchange(); },
  dropMon(text) { if (!this.mon) return; this.mon = null; eng.setFast(eng.monitor); this.onchange(); this.onmonlost?.(text); },
  setDirect(v) { this.cfg.direct = v; this.send({ cmd: 'direct', gain: v }); this.save(); },

  // Plays short noise bursts and finds them in the input, to line recordings up exactly.
  async measure() {
    await eng.wake(); if (eng.playing) await eng.stop(); await eng.openMic(); const ctx = eng.ctx, sr = ctx.sampleRate, N = 2048, b = ctx.createBuffer(1, N, sr), x = b.getChannelData(0); let seed = 5;
    for (let i = 0; i < N; i++) { seed = seed * 16807 % 2147483647; x[i] = (seed / 1073741823.5 - 1) * .5 * Math.sin(Math.PI * i / N); }
    const chunks = []; eng.rec.port.onmessage = e => { if (e.data.x) chunks.push(e.data); }; eng.rec.port.postMessage({ on: true }); const t0 = ctx.currentTime + .4, times = [0, .8, 1.6].map(d => t0 + d);
    for (const t of times) { const s = ctx.createBufferSource(); s.buffer = b; s.connect(eng.out); s.start(t); }
    await new Promise(r => setTimeout(r, 3000)); eng.rec.port.postMessage({ on: false }); if (!chunks.length) throw new Error('No sound came in.');
    const all = new Float32Array(chunks.reduce((s, c) => s + c.x.length, 0)); let o = 0; for (const c of chunks) { all.set(c.x, o); o += c.x.length; }
    const found = times.map(t => { const at = Math.round((t - chunks[0].t) * sr); let best = 0, lag = 0; for (let L = 0; L < sr * .6 && at + L + N < all.length; L++) { let s = 0, e = 1e-9; for (let i = 0; i < N; i += 2) { const v = all[at + L + i]; s += v * x[i]; e += v * v; } const q = s * Math.abs(s) / e; if (Math.abs(q) > Math.abs(best)) { best = q; lag = L; } } let e = 0; for (let i = 0; i < N; i += 2) e += x[i] * x[i]; return { lag: lag / sr, conf: Math.sqrt(Math.abs(best) / e) }; });
    const good = found.filter(f => f.conf > .25).sort((a, b) => a.lag - b.lag); if (good.length < 2 || good[good.length - 1].lag - good[0].lag > .02) throw new Error('The test sound was not heard clearly. Use a cable from output to input, or hold the mic next to the speaker, and try again.');
    return { lag: good[good.length >> 1].lag, spread: good[good.length - 1].lag - good[0].lag };
  },
};
