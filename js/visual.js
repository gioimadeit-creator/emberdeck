// Live, draggable pictures for effects. Each view is { el, draw() }; the frame loop calls draw().
import { eng } from './engine.js';
import { h, fmt } from './kit.js';
import { FX, curve } from './fx.js';
import { noteName } from './dsp.js';

const C = { bg: '#171114', grid: '#ffffff12', dim: '#ffffff2e', tx: '#b39fa3', em: '#ff9b54', teal: '#5cc8b8', red: '#f2556b', hi: '#f6ebe4' };
const cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), toDb = v => 20 * Math.log10(v + 1e-7);
export const norm = (p, v) => p.log ? Math.log(v / p.min) / Math.log(p.max / p.min) : (v - p.min) / (p.max - p.min);
export const denorm = (p, n) => p.log ? p.min * Math.pow(p.max / p.min, cl(n)) : p.min + cl(n) * (p.max - p.min);

function stage(w, ht) {
  const cv = h('canvas', { className: 'vis' }), c = cv.getContext('2d'), d = Math.min(2, devicePixelRatio || 1);
  cv.width = w * d; cv.height = ht * d; cv.style.width = w + 'px'; cv.style.height = ht + 'px'; c.scale(d, d);
  return { cv, c, w, h: ht, clear() { c.globalAlpha = 1; c.fillStyle = C.bg; c.fillRect(0, 0, w, ht); } };
}
// Dragging: down(x, y) picks something and returns move(x, y, event), or null.
function drag(cv, down, dbl) {
  const at = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  cv.onpointerdown = e => { if (e.button) return; eng.checkpoint(); const mv = down(...at(e)); if (!mv) return; cv.setPointerCapture(e.pointerId); mv(...at(e), e); eng.soft(); cv.onpointermove = m => { mv(...at(m), m); eng.soft(); }; cv.onpointerup = cv.onpointercancel = () => { cv.onpointermove = cv.onpointerup = null; eng.emit('touch'); }; };
  if (dbl) cv.ondblclick = e => { dbl(...at(e)); eng.soft(); eng.emit('touch'); };
}
function dot(c, x, y, col, on, label) {
  c.globalAlpha = on ? .3 : .16; c.fillStyle = col; c.beginPath(); c.arc(x, y, on ? 14 : 11, 0, 7); c.fill(); c.globalAlpha = 1;
  c.beginPath(); c.arc(x, y, 6.5, 0, 7); c.fill(); c.lineWidth = 2; c.strokeStyle = on ? '#fff' : '#1a1316'; c.stroke();
  if (label) { c.fillStyle = C.hi; c.font = '600 11px Segoe UI, system-ui, sans-serif'; c.textAlign = 'center'; c.fillText(label, x, y - 14 < 12 ? y + 24 : y - 14); c.textAlign = 'left'; }
}

// ---- signal readers ----
const wave = new Float32Array(2048), spec = new Float32Array(1024);
function peak(an) { if (!an) return 0; an.getFloatTimeDomainData(wave); let m = 0; const n = Math.min(an.fftSize, 2048); for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(wave[i])); return m; }
const FMIN = 20, FMAX = 20000, fx2 = (f, w) => Math.log(f / FMIN) / Math.log(FMAX / FMIN) * w, x2f = (x, w) => FMIN * Math.pow(FMAX / FMIN, cl(x / w));
function spectrum(s, an, col) {
  if (!an) return; const { c, w, h: H } = s, n = an.frequencyBinCount, sr = eng.ctx.sampleRate; an.getFloatFrequencyData(spec);
  const y = db => H - cl((db + 100) / 80) * H; c.beginPath(); c.moveTo(0, H);
  for (let x = 0; x <= w; x += 2) { const a = x2f(x, w) / sr * 2 * n, b = x2f(x + 2, w) / sr * 2 * n; let v = -200; if (b - a < 1) { const i = Math.floor(a), f = a - i; v = (spec[i] || -200) * (1 - f) + (spec[Math.min(n - 1, i + 1)] || -200) * f; } else for (let i = Math.floor(a); i < b && i < n; i++) v = Math.max(v, spec[i]); c.lineTo(x, y(Number.isFinite(v) ? v : -200)); }
  c.lineTo(w, H); const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, col + 'aa'); g.addColorStop(1, col + '18'); c.fillStyle = g; c.fill();
}
function freqGrid(s) { const { c, w, h: H } = s; c.fillStyle = C.grid; for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) c.fillRect(fx2(f, w), 0, 1, H); c.fillStyle = C.tx; c.font = '9px Segoe UI, system-ui, sans-serif'; for (const [f, t] of [[100, '100'], [1000, '1k'], [10000, '10k']]) c.fillText(t, fx2(f, w) + 3, H - 4); }

// ---- exact filter curves, computed by the browser's own filters ----
const lab = new OfflineAudioContext(1, 1, 48000), PTS = 150, freqs = new Float32Array(PTS).map((_, i) => FMIN * Math.pow(FMAX / FMIN, i / (PTS - 1))), mag = new Float32Array(PTS), ph = new Float32Array(PTS);
function response(filters) { const o = new Float32Array(PTS); for (const f of filters) { const b = new BiquadFilterNode(lab, { type: f.type, frequency: f.f, Q: f.q, gain: f.g || 0 }); b.getFrequencyResponse(freqs, mag, ph); for (let i = 0; i < PTS; i++) o[i] += toDb(mag[i]); } return o; }
function drawResponse(s, r, y, col) { const { c, w } = s; c.beginPath(); for (let i = 0; i < PTS; i++) { const x = i / (PTS - 1) * w; i ? c.lineTo(x, y(r[i])) : c.moveTo(x, y(r[i])); } c.strokeStyle = col; c.lineWidth = 2.5; c.stroke(); c.lineTo(w, y(0)); c.lineTo(0, y(0)); c.fillStyle = col + '22'; c.fill(); }

const BAND = ['#c58bff', '#6aa9ff', '#5cc8b8', '#ffd05c', '#ff9b54'];
// bands: { name, type, q, f(), setF?, g?(), setG?, reset() }
export function eqView({ bands, range, an, w = 380, ht = 150, onpick }) {
  const s = stage(w, ht), y = db => ht / 2 - cl(db / (range * 1.15), -1, 1) * (ht / 2 - 6); let sel = -1, key, res;
  const pos = b => [fx2(b.f(), w), y(b.g ? b.g() : 0)], near = (x, yy) => { let k = -1, d = 26; bands.forEach((b, i) => { const [a, q] = pos(b), z = Math.hypot(a - x, q - yy); if (z < d) { d = z; k = i; } }); return k; };
  drag(s.cv, (x, yy) => { const k = near(x, yy); if (k < 0) return null; sel = k; onpick && onpick(k); const b = bands[k], [a, q] = pos(b), ox = a - x, oy = q - yy; return (mx, my) => { if (b.setF) b.setF(x2f(mx + ox, w)); if (b.setG) b.setG(cl((ht / 2 - (my + oy)) / (ht / 2 - 6) * range * 1.15, -range, range)); onpick && onpick(k); }; }, (x, yy) => { const k = near(x, yy); if (k >= 0) { bands[k].reset(); onpick && onpick(k); } });
  return { el: s.cv, select: i => sel = i, draw() {
    const { c } = s; s.clear(); freqGrid(s); c.fillStyle = C.grid; for (const d of [-range / 2, 0, range / 2]) c.fillRect(0, y(d), w, 1); spectrum(s, an(), C.teal);
    const fl = bands.filter(b => !b.off || !b.off()).map(b => ({ type: b.type, f: b.f(), q: b.q, g: b.g ? b.g() : 0 })), k = JSON.stringify(fl); if (k !== key) { key = k; res = response(fl); }
    drawResponse(s, res, y, C.em); bands.forEach((b, i) => { const [a, q] = pos(b); dot(c, cl(a, 9, w - 9), q, BAND[i % 5], i === sel, i === sel ? (b.g ? (b.g() > 0 ? '+' : '') + b.g().toFixed(1) + ' dB  ' : '') + fmt(b.f(), 'Hz') : ''); });
  } };
}

// ---- before / after wave ----
export function waveView(pre, post, w = 250, ht = 150, col = C.em) {
  const s = stage(w, ht), n = Math.floor(w / 2), a = new Float32Array(n), b = new Float32Array(n); let i = 0;
  return { el: s.cv, draw() {
    a[i] = peak(pre()); b[i] = peak(post()); i = (i + 1) % n; const { c } = s; s.clear(); c.fillStyle = C.grid; c.fillRect(0, ht / 2, w, 1);
    for (const [arr, k, al] of [[a, '#ffffff', .22], [b, col, .95]]) { c.fillStyle = k; c.globalAlpha = al; for (let x = 0; x < n; x++) { const v = Math.pow(cl(arr[(i + x) % n]), .7) * (ht / 2 - 4); c.fillRect(x * 2, ht / 2 - v, 1.4, v * 2 + .6); } } c.globalAlpha = 1;
  } };
}

// ---- loudness over time, with a line you can drag (compressor, gate, limiter) ----
function levelView(type, P, get, set, node, w, ht) {
  const s = stage(w, ht), comp = type === 'comp', cw = comp ? ht : 0, hw = w - cw, n = Math.floor(hw / 2), a = new Float32Array(n).fill(-90), b = new Float32Array(n).fill(-90), r = new Float32Array(n); let i = 0, hold = '';
  const LO = type === 'gate' ? -84 : -62, y = d => (1 - cl((d - LO) / (3 - LO))) * ht, inv = yy => LO + (1 - yy / ht) * (3 - LO), k = type === 'limit' ? 'ceil' : 'thresh', X = d => hw + cl((d - LO) / (3 - LO)) * cw;
  const outAt = d => { const t = get('thresh'); return d <= t ? d : t + (d - t) / get('ratio'); };
  drag(s.cv, (x, yy) => {
    if (comp && x > hw) { const e = outAt(0); hold = Math.hypot(X(0) - x, y(e) - yy) < 30 ? 'ratio' : 'thresh'; return (mx, my) => { if (hold === 'thresh') set('thresh', LO + (mx - hw) / cw * (3 - LO)); else { const t = get('thresh'), o = cl(inv(my), t * .95, -.01); set('ratio', cl(-t / Math.max(.01, o - t), 1, 20)); } }; }
    hold = k; const o = y(get(k)) - yy, off = Math.abs(o) < 30 ? o : 0; return (mx, my) => set(k, inv(my + off));
  });
  s.cv.addEventListener('pointerup', () => hold = '');
  return { el: s.cv, draw() {
    const x = node(), { c } = s; a[i] = toDb(peak(x && x.pre)); b[i] = toDb(peak(x && x.post)); r[i] = x && x.gr ? -x.gr() : 0; i = (i + 1) % n; s.clear();
    c.fillStyle = C.grid; for (let d = -12; d > LO; d -= 12) c.fillRect(0, y(d), hw, 1);
    for (const [q, col, al] of [[a, '#fff', .2], [b, C.teal, .85]]) { c.fillStyle = col; c.globalAlpha = al; for (let p = 0; p < n; p++) { const v = y(q[(i + p) % n]); c.fillRect(p * 2, v, 1.5, ht - v); } } c.globalAlpha = 1;
    if (comp) { c.fillStyle = C.red; for (let p = 0; p < n; p++) c.fillRect(p * 2, 0, 1.5, cl(r[(i + p) % n] / 24) * ht); }
    const ly = y(get(k)); c.strokeStyle = C.em; c.lineWidth = 2; c.setLineDash([6, 4]); c.beginPath(); c.moveTo(0, ly); c.lineTo(hw, ly); c.stroke(); c.setLineDash([]); dot(c, hw - 16, ly, C.em, hold === k); c.fillStyle = C.hi; c.font = '600 11px Segoe UI, system-ui, sans-serif'; c.fillText(get(k).toFixed(1) + ' dB', 6, ly < 18 ? ly + 14 : ly - 6);
    if (comp) { c.fillStyle = '#1f171b'; c.fillRect(hw, 0, cw, ht); c.strokeStyle = C.dim; c.lineWidth = 1; c.beginPath(); c.moveTo(X(LO), y(LO)); c.lineTo(X(0), y(0)); c.stroke(); c.strokeStyle = C.em; c.lineWidth = 2.5; c.beginPath(); c.moveTo(X(LO), y(LO)); c.lineTo(X(get('thresh')), y(get('thresh'))); c.lineTo(X(0), y(outAt(0))); c.stroke(); const lv = a[(i + n - 1) % n]; if (lv > LO) { c.fillStyle = C.teal; c.beginPath(); c.arc(X(lv), y(outAt(lv)), 4, 0, 7); c.fill(); } dot(c, X(get('thresh')), y(get('thresh')), BAND[0], hold === 'thresh'); dot(c, X(0) - 3, y(outAt(0)), BAND[3], hold === 'ratio', hold === 'ratio' ? get('ratio').toFixed(1) + ':1' : ''); }
  } };
}

// ---- one-dot pictures: drag sideways for one setting, up and down for another ----
const rnd = new Float32Array(400).map((_, i) => .45 + .55 * Math.abs(Math.sin(i * 12.9898) * 43758.5453 % 1));
const PAD = { filter: ['freq', 'q'], deess: ['freq', 'amt'], dist: ['tone', 'amt'], amp: [null, 'gain'], crush: ['rate', 'bits'], reverb: ['size', 'mix'], delay: ['fb', 'mix'], chorus: ['rate', 'depth'], flanger: ['rate', 'depth'], phaser: ['rate', 'depth'], trem: ['rate', 'depth'], autopan: ['rate', 'depth'], width: ['w', null] };
function padView(type, P, get, set, node, w, ht) {
  const s = stage(w, ht), [kx, ky] = PAD[type], px = P[kx], py = P[ky], m = 14, inW = w - 2 * m, inH = ht - 2 * m; let on = false, phase = 0, last = 0, lev = 0;
  const freqAxis = type === 'filter' || type === 'deess', X = () => !px ? w / 2 : freqAxis ? fx2(get(kx), w) : m + norm(px, get(kx)) * inW, Y = () => py ? m + (1 - norm(py, get(ky))) * inH : ht / 2;
  drag(s.cv, () => { on = true; return (x, y) => { if (px) set(kx, freqAxis ? x2f(x, w) : denorm(px, (x - m) / inW)); if (py) set(ky, denorm(py, 1 - (y - m) / inH)); }; }, () => { if (px) set(kx, px.def); if (py) set(ky, py.def); }); s.cv.addEventListener('pointerup', () => on = false);
  const line = (f, col, lw = 2, al = 1) => { const { c } = s; c.beginPath(); for (let x = 0; x <= w; x += 2) { const y = f(x / w); x ? c.lineTo(x, y) : c.moveTo(x, y); } c.strokeStyle = col; c.lineWidth = lw; c.globalAlpha = al; c.stroke(); c.globalAlpha = 1; };
  const scope = an => { if (!an) return false; an.getFloatTimeDomainData(wave); let p = 0, st = 0; for (let i = 0; i < 1024; i++) p = Math.max(p, Math.abs(wave[i])); if (p < .003) return false; for (let i = 1; i < 900; i++) if (wave[i - 1] < 0 && wave[i] >= 0) { st = i; break; } const o = wave.slice(st, st + 1024), k = .85 / Math.max(.25, p); return t => ht / 2 - cl(o[Math.floor(t * 1023)] * k, -1, 1) * (ht / 2 - 8); };
  return { el: s.cv, draw() {
    const x = node(), { c } = s, now = performance.now() / 1000, dt = Math.min(.1, now - last); last = now; s.clear(); const v = peak(x && x.post); lev = Math.max(v, lev * .88);
    if (freqAxis) {
      freqGrid(s); spectrum(s, x && x.post, C.teal);
      if (type === 'filter') drawResponse(s, response([{ type: get('type'), f: get('freq'), q: get('q') }]), d => ht * .45 - cl(d / 26, -2, 1) * ht * .4, C.em);
      else { const a = X(), gr = x && x.gr ? -x.gr() : 0; c.fillStyle = '#f2556b' + '30'; c.fillRect(a, 0, w - a, ht); c.fillStyle = C.red; c.fillRect(a, 0, w - a, cl(gr / 24) * ht); c.fillStyle = C.em; c.fillRect(a - 1, 0, 2, ht); c.fillStyle = C.tx; c.font = '10px Segoe UI, system-ui, sans-serif'; c.fillText('softens this part', Math.min(a + 8, w - 82), 13); }
    } else if (type === 'dist' || type === 'amp' || type === 'crush') {
      c.fillStyle = C.grid; c.fillRect(0, ht / 2, w, 1); const a = scope(x && x.pre), live = a && scope(x.post), sine = t => Math.sin(t * Math.PI * 4);
      const shape = type === 'crush' ? t => { const st = 1 / cl(get('rate') / 500, 6, 90), q = Math.pow(2, Math.min(7, get('bits') - 1)); return Math.round(sine(Math.floor(t / st) * st) * q) / q; } : (() => { const cu = curve(type === 'amp' ? 'Tube' : get('type'), type === 'amp' ? get('gain') : get('amt')); return t => cu[Math.round((sine(t) * .8 + 1) * 1024)]; })();
      if (live) { line(a, '#fff', 1.5, .3); line(live, C.em, 2.5); } else { line(t => ht / 2 - sine(t) * .8 * (ht / 2 - 12), '#fff', 1.5, .25); line(t => ht / 2 - shape(t) * (ht / 2 - 12), C.em, 2.5); }
    } else if (type === 'reverb') {
      const sec = get('size'), n = Math.floor(inW / 4); for (let i = 0; i < n; i++) { const t = i / n * 8.3, e = Math.exp(-6.9 * t / sec), H = Math.max(1.5, e * rnd[i] * inH * (.35 + .65 * get('mix'))) * (1 + lev * .5); if (e < .002) break; c.fillStyle = i ? C.teal : C.hi; c.globalAlpha = .3 + .7 * e; c.beginPath(); c.roundRect(m + i * 4, ht - m - H, 2.6, H, 1.3); c.fill(); } c.globalAlpha = 1; c.fillStyle = C.tx; c.font = '10px Segoe UI, system-ui, sans-serif'; for (let t = 2; t <= 8; t += 2) c.fillText(t + ' s', m + t / 8.3 * inW - 6, ht - 3);
    } else if (type === 'delay') {
      const st = { '1/16': .25, '1/8': .5, '1/8 dotted': .75, '1/4': 1, '1/4 dotted': 1.5, '1/2': 2 }[get('time')], wide = get('width'), beat = inW / 8; c.fillStyle = C.grid; for (let i = 0; i <= 8; i++) c.fillRect(m + i * beat, 0, 1, ht); const base = ht / 2, b = (bx, H, dir, col) => { c.fillStyle = col; c.beginPath(); c.roundRect(bx, dir < 0 ? base - H : base, 8, Math.max(2, H), 3); c.fill(); }; b(m, inH / 2, -1, C.hi); b(m, inH / 2, 1, C.hi);
      for (let i = 1, g = .35 + .65 * get('mix'); i < 40; i++) { const bx = m + i * st * beat; if (bx > w - 8 || g < .02) break; const H = g * inH / 2 * (1 + lev * .3), L = i % 2 ? 1 : 1 - wide, R = i % 2 ? 1 - wide : 1; c.globalAlpha = .35 + .65 * g; b(bx, H * L, -1, C.teal); b(bx, H * R, 1, '#c58bff'); if (i % 2 === 0) g *= Math.max(.02, get('fb')); } c.globalAlpha = 1; c.fillStyle = C.tx; c.font = '10px Segoe UI, system-ui, sans-serif'; c.fillText('Left', w - 28, 12); c.fillText('Right', w - 33, ht - 5);
    } else if (type === 'width') {
      const sp = get('w') / 2 * 1.35, cx0 = w / 2, by = ht - 12; for (let i = 5; i > 0; i--) { c.beginPath(); c.moveTo(cx0, by); c.arc(cx0, by, i / 5 * (ht - 24) * (.85 + lev * .15), -Math.PI / 2 - sp, -Math.PI / 2 + sp); c.closePath(); c.fillStyle = C.teal; c.globalAlpha = .1 + (lev > i / 6 ? .12 : 0); c.fill(); } c.globalAlpha = 1; c.fillStyle = C.tx; c.font = '10px Segoe UI, system-ui, sans-serif'; c.fillText('Mono', m, ht - 5); c.textAlign = 'right'; c.fillText('Wide', w - m, ht - 5); c.textAlign = 'left';
    } else {
      phase += dt * get('rate'); const d = get('depth'), cyc = 1 + get('rate') * .6, f = (o, k) => t => ht / 2 - Math.sin((t * cyc + phase * k) * 2 * Math.PI + o) * d * (ht / 2 - 14); c.fillStyle = C.grid; c.fillRect(0, ht / 2, w, 1);
      if (type === 'phaser') for (let i = 3; i > 0; i--) line(f(i * .5, 1), C.teal, 1.5, .5 - i * .12); if (type === 'chorus' || type === 'flanger') line(f(1.7, 1.13), '#c58bff', 2, .7); line(f(0, 1), C.teal, 2.5);
      const a = scope(x && x.post); if (a) line(a, '#fff', 1, .28); if (type === 'autopan') { c.fillStyle = C.tx; c.font = '10px Segoe UI, system-ui, sans-serif'; c.fillText('Left', 5, 12); c.fillText('Right', 5, ht - 5); }
    }
    const lab = [px && fmt(get(kx), px.unit), py && fmt(get(ky), py.unit)].filter(Boolean).join('  '); dot(c, cl(X(), 9, w - 9), cl(Y(), 9, ht - 9), C.em, on, on ? lab : '');
  } };
}

// Slim slider with its value, used under the pictures
export function bar(P, val, on) {
  const r = h('input', { type: 'range', min: 0, max: 1, step: .001, value: norm(P, val()), 'aria-label': P.name }), b = h('span', { className: 'num' });
  const show = () => { b.textContent = fmt(val(), P.unit); r.style.setProperty('--n', r.value * 100 + '%'); }, el = h('label', { className: 'bar', title: 'Double-click to reset' }, h('span', { className: 'dim' }, P.name), r, b);
  r.onpointerdown = () => eng.checkpoint(); r.oninput = () => { on(denorm(P, +r.value)); eng.soft(); show(); }; r.onchange = () => eng.emit('touch'); r.ondblclick = () => { on(P.def); eng.soft(); el.sync(); eng.emit('touch'); };
  el.sync = () => { const v = norm(P, val()); if (Math.abs(v - r.value) > .0006) r.value = v; show(); }; show(); return el;
}

// Builds the picture and sliders for one effect on a track
export function fxBody(t, f, W = 380, H = 150) {
  const F = FX[f.type], P = Object.fromEntries(F.params.map(p => [p.k, p])), get = k => f.p[k] ?? P[k].def, bars = []; const set = (k, v) => { f.p[k] = P[k].opts ? v : cl(v, P[k].min, P[k].max); bars.forEach(b => b.sync()); };
  const node = () => eng.g.t.get(t.id)?.fx.find(x => x.id === f.id), mk = k => { const b = bar(P[k], () => get(k), v => set(k, v)); bars.push(b); return b; }; let view, under;
  if (f.type === 'eq') {
    const def = [['Low cut', 'cut', null, 'highpass', .7], ['Low', 'lf', 'low', 'lowshelf', .7], ['Low mid', 'lmf', 'lm', 'peaking', .9], ['High mid', 'hmf', 'hm', 'peaking', .9], ['High', 'hf', 'high', 'highshelf', .7]], under2 = h('div', { className: 'bars' }), chips = h('div', { className: 'bandrow' });
    const bands = def.map(([name, fk, gk, type, q]) => ({ name, type, q, f: () => get(fk), setF: v => set(fk, v), g: gk && (() => get(gk)), setG: gk && (v => set(gk, v)), reset: () => { set(fk, P[fk].def); if (gk) set(gk, 0); } })); let cur = -1;
    const pickBand = i => { if (i === cur) { bars.forEach(b => b.sync()); return; } cur = i; view.select(i); bars.length = 0; under2.replaceChildren(...[def[i][1], def[i][2]].filter(Boolean).map(mk)); [...chips.children].forEach((b, j) => b.classList.toggle('on', j === i)); };
    view = eqView({ bands, range: 15, an: () => node()?.post, w: W, ht: H, onpick: pickBand }); chips.append(...def.map(([n], i) => h('button', { style: `--b:${BAND[i]}`, onclick: () => pickBand(i) }, n))); pickBand(2); under = [chips, under2];
  } else { view = ['comp', 'gate', 'limit'].includes(f.type) ? levelView(f.type, P, get, set, node, W, H) : padView(f.type, P, get, set, node, W, H); under = [h('div', { className: 'bars' }, F.params.filter(p => !p.opts).map(p => mk(p.k)))]; }
  return { el: h('div', { className: 'fxbody' }, view.el, under), draw: view.draw, sync: () => bars.forEach(b => b.sync()) };
}

// ---- sung note against corrected note, over time ----
export function pitchView(w = 330, ht = 150) {
  const s = stage(w, ht), n = 150, a = new Float32Array(n), b = new Float32Array(n); let i = 0, mid = 60, cur = { midi: 0, target: null };
  return { el: s.cv, feed: d => cur = d, draw() {
    const live = cur.midi && cur.target !== null; a[i] = live ? cur.midi : 0; b[i] = live ? cur.target : 0; i = (i + 1) % n; if (live) mid += (cur.target - mid) * .06; const { c } = s; s.clear(); const y = m => ht / 2 - (m - mid) * ht / 14, x = p => p / n * (w - 34) + 34; c.font = '10px Segoe UI, system-ui, sans-serif';
    for (let m = Math.ceil(mid - 7); m <= mid + 7; m++) { c.fillStyle = C.grid; c.fillRect(34, y(m), w, 1); c.fillStyle = C.tx; if (!noteName(m).includes('#')) c.fillText(noteName(m), 6, y(m) + 3); }
    for (const [q, col, lw] of [[a, '#ffffff66', 2], [b, C.em, 4]]) { c.strokeStyle = col; c.lineWidth = lw; c.lineJoin = 'round'; c.beginPath(); let st = false; for (let p = 0; p < n; p++) { const v = q[(i + p) % n]; if (!v) { st = false; continue; } st ? c.lineTo(x(p), y(v)) : c.moveTo(x(p), y(v)); st = true; } c.stroke(); }
    if (!live) { c.fillStyle = C.tx; c.fillText('Press play or sing to see your pitch', 44, 14); }
  } };
}
