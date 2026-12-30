// Pictures you can grab: ribbons, windows, mouths, strings, rooms and more. The live soundwave runs through each one.
import { eng } from './engine.js';
import { fmt } from './kit.js';
import { FX, curve } from './fx.js';
import { noteName } from './dsp.js';
import { stage, drag, norm, denorm, response, spectrum, freqGrid, fx2, x2f, peak, cl, C } from './visual.js';

export const HUE = { Tone: '#ff9b54', Voice: '#ff8fa3', Rhythm: '#ffd05c', Pitch: '#c58bff', Motion: '#5cc8b8', Space: '#6aa9ff', Echo: '#7fd6ff', Drive: '#ff6f4f', Dynamics: '#8fce63', Texture: '#e58bd0' };
const TAU = Math.PI * 2, FONT = 'Segoe UI, system-ui, sans-serif', mixc = (hex, k) => '#' + [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16), t = k > 0 ? 255 : 0; return Math.round(v + (t - v) * Math.abs(k)).toString(16).padStart(2, '0'); }).join('');
const still = matchMedia('(prefers-reduced-motion:reduce)');

// ---- handles ----
// ball: any direction. v and h: a grip for up-down or left-right. The value shows in a small tag while you hold it.
export function handle(c, x, y, col, on, label, shape = 'ball', W = 1e4) {
  c.save(); const r = on ? 10.5 : 9, g = c.createRadialGradient(x, y, r * .6, x, y, r * (on ? 3.2 : 2.3)); g.addColorStop(0, col + (on ? '88' : '55')); g.addColorStop(1, col + '00'); c.fillStyle = g; c.beginPath(); c.arc(x, y, r * 3.2, 0, TAU); c.fill();
  c.shadowColor = '#000a'; c.shadowBlur = 7; c.shadowOffsetY = 2;
  if (shape === 'ball') {
    c.fillStyle = '#1b1418'; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); c.shadowColor = 'transparent'; c.lineWidth = 2.4; c.strokeStyle = on ? '#fff' : mixc(col, .25); c.stroke();
    const q = c.createLinearGradient(x, y - r, x, y + r); q.addColorStop(0, mixc(col, .45)); q.addColorStop(1, mixc(col, -.12)); c.fillStyle = q; c.beginPath(); c.arc(x, y, r - 4.2, 0, TAU); c.fill();
  } else {
    const v = shape === 'v', a = v ? 15 : 8, b = v ? 8 : 15, q = c.createLinearGradient(x, y - b, x, y + b); q.addColorStop(0, mixc(col, .4)); q.addColorStop(1, mixc(col, -.15)); c.fillStyle = q; c.beginPath(); c.roundRect(x - a, y - b, a * 2, b * 2, 8); c.fill(); c.shadowColor = 'transparent'; c.lineWidth = on ? 2 : 1; c.strokeStyle = on ? '#fff' : '#ffffff55'; c.stroke();
    c.strokeStyle = '#1b1418cc'; c.lineWidth = 1.8; c.lineCap = 'round'; c.lineJoin = 'round'; for (const s of [-1, 1]) { c.beginPath(); if (v) { c.moveTo(x - 4, y + s * 1.8); c.lineTo(x, y + s * 5); c.lineTo(x + 4, y + s * 1.8); } else { c.moveTo(x + s * 1.8, y - 4); c.lineTo(x + s * 5, y); c.lineTo(x + s * 1.8, y + 4); } c.stroke(); }
  }
  if (label) { c.shadowColor = 'transparent'; c.font = '600 11px ' + FONT; const w = c.measureText(label).width + 14, px = Math.max(3, Math.min(W - w - 3, x - w / 2)), py = y - 36 < 2 ? y + 17 : y - 36; c.fillStyle = '#f6ebe4'; c.beginPath(); c.roundRect(px, py, w, 19, 9.5); c.fill(); c.fillStyle = '#2a1d20'; c.textAlign = 'left'; c.fillText(label, px + 7, py + 13.5); }
  c.restore();
}

// ---- soundwave ----
const buf = new Float32Array(2048), idle = (t, z) => Math.sin(t * 19 + z * 1.6) * .5 * Math.sin(t * Math.PI) * (.6 + .4 * Math.sin(t * 5 - z)) + .16 * Math.sin(t * 47 + z * 2.3) * Math.sin(t * Math.PI);
function scope(S, an) { // a steady picture of the sound right now, or a calm wave when nothing plays
  if (an) { an.getFloatTimeDomainData(buf); let p = 0, st = 0; for (let i = 0; i < 1100; i++) p = Math.max(p, Math.abs(buf[i])); if (p > .003) { for (let i = 1; i < 900; i++) if (buf[i - 1] < 0 && buf[i] >= 0) { st = i; break; } const o = buf.slice(st, st + 1024), k = .92 / Math.max(.22, p); return t => cl(o[Math.floor(cl(t) * 1023)] * k, -1, 1); } }
  const z = S.t; return t => idle(t, z);
}
// A filled wave, brighter in the middle. at(t, v) gives [x, y above centre, y below centre].
function body(c, col, at, al = 1, n = 110) { const up = [], dn = []; for (let i = 0; i <= n; i++) { const [x, a, b] = at(i / n); up.push([x, a]); dn.push([x, b]); } c.beginPath(); up.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); dn.reverse().forEach(([x, y]) => c.lineTo(x, y)); c.closePath(); c.globalAlpha = al * .5; c.fillStyle = col; c.fill(); c.globalAlpha = al; c.lineWidth = 1.6; c.strokeStyle = mixc(col, .3); c.lineJoin = 'round'; c.stroke(); c.globalAlpha = 1; }
const both = (f, x0, x1, mid, amp) => t => { const v = Math.abs(f(t)) * amp + .6; return [x0 + t * (x1 - x0), mid - v, mid + v]; };
function line(c, col, lw, n, at, al = 1) { c.beginPath(); for (let i = 0; i <= n; i++) { const [x, y] = at(i / n); i ? c.lineTo(x, y) : c.moveTo(x, y); } c.strokeStyle = col; c.lineWidth = lw; c.globalAlpha = al; c.lineJoin = c.lineCap = 'round'; c.stroke(); c.globalAlpha = 1; }
const text = (c, t, x, y, al = 'left', col = C.tx, f = '10px ') => { c.font = f + FONT; c.fillStyle = col; c.textAlign = al; c.fillText(t, x, y); c.textAlign = 'left'; };
const lerp = (l, v) => { const i = Math.min(l.length - 2, Math.max(0, Math.floor(v))); return l[i] + (l[i + 1] - l[i]) * (v - i); };

const V = {
  // Pull the glowing ribbon itself up, down or sideways.
  ribbon(S) {
    const { c, w, h, F, get, set } = S, y = d => h / 2 - cl(d / 17, -1, 1) * (h / 2 - 10), at = (f, a) => response(F.list(f, a).map(([type, f, q, g]) => ({ type, f, q, g }))), I = f => Math.round(fx2(f, 1) * 149); let kf, spot, unit, kr, res;
    const probe = () => { const f = get('f'); if (kf === f) return; kf = f; const r = at(f, 1); unit = 0; for (const m of [1, 3, .33, 8, .12]) { const q = Math.min(17000, Math.max(24, f * m)), v = r[I(q)]; if (Math.abs(v) > Math.abs(unit) * 1.35) { unit = v; spot = q / f; } } };
    return { grabs() { probe(); const a = get('amt'), x = fx2(get('f') * spot, w); return [{ x, y: y(unit * a), move: (mx, my) => { set('f', x2f(mx, w) / spot); set('amt', (h / 2 - my) / (h / 2 - 10) * 17 / unit); }, label: fmt(get('f'), 'Hz') + '  ' + fmt(a, '%') }]; },
      draw() { freqGrid(S.s); spectrum(S.s, S.post, S.col); c.fillStyle = C.grid; c.fillRect(0, h / 2, w, 1); const k = get('f') + '|' + get('amt'); if (k !== kr) { kr = k; res = at(get('f'), get('amt')); } const f = scope(S, S.post), p = t => y(res[Math.min(149, Math.round(t * 149))]), wv = 5 + S.lev * 13; body(c, S.col, t => { const m = p(t), v = Math.abs(f(t)) * wv + 2.5; return [t * w, m - v, m + v]; }, .75, 149); line(c, '#fff', 1.6, 149, t => [t * w, p(t)], .85); } };
  },
  // Two shutters you slide. Only the sound between them gets through.
  window(S) {
    const { c, w, h, get, set } = S, L = () => fx2(get('lo'), w), R = () => Math.max(L() + 14, fx2(get('hi'), w)), dy = () => 16 + (1 - get('dirt')) * (h - 48);
    return { grabs: () => [{ x: L(), y: h * .55, shape: 'h', move: mx => set('lo', Math.min(x2f(mx, w), get('hi') / 1.4)), label: fmt(get('lo'), 'Hz') }, { x: R(), y: h * .55, shape: 'h', move: mx => set('hi', Math.max(x2f(mx, w), get('lo') * 1.4)), label: fmt(get('hi'), 'Hz') }, { x: (L() + R()) / 2, y: dy(), shape: 'v', col: '#ffd05c', move: (mx, my) => set('dirt', 1 - (my - 16) / (h - 48)), label: 'Dirt ' + fmt(get('dirt'), '%') }],
      draw() {
        freqGrid(S.s); const l = L(), r = R(), f = scope(S, S.pre), d = get('dirt'), q = t => { const v = f(t); return Math.tanh(v * (1 + d * 7)) * (1 + d * .12 * Math.sin(t * 900)); }; line(c, '#fff', 1.2, 150, t => [t * w, h / 2 - f(t) * h * .32], .16);
        c.save(); c.beginPath(); c.roundRect(l, 8, r - l, h - 24, 8); c.clip(); const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, S.col + '3a'); g.addColorStop(1, S.col + '10'); c.fillStyle = g; c.fillRect(l, 0, r - l, h); body(c, S.col, both(q, 0, w, h / 2 - 2, h * .36), .9, 180); c.restore();
        c.fillStyle = '#100b0dcc'; c.fillRect(0, 0, l, h - 14); c.fillRect(r, 0, w - r, h - 14); c.strokeStyle = '#ffffff10'; c.lineWidth = 1; for (let i = 12; i < h - 14; i += 9) { c.beginPath(); c.moveTo(0, i); c.lineTo(l, i); c.moveTo(r, i); c.lineTo(w, i); c.stroke(); } c.fillStyle = S.col; c.fillRect(l - 1, 4, 2, h - 18); c.fillRect(r - 1, 4, 2, h - 18);
      } };
  },
  // A mouth. Sideways picks the vowel, up and down changes the throat.
  mouth(S) {
    const { c, w, h, get, set, F, P } = S, m = 26, X = () => m + get('vowel') / 4 * (w - 2 * m), Y = () => 18 + (1 - norm(P.size, get('size'))) * (h - 62), OPEN = [1, .5, .24, .72, .34], WIDE = [.8, 1, .96, .55, .34]; let sm = 0;
    return { grabs: () => [{ x: X(), y: Y(), move: (mx, my) => { set('vowel', cl((mx - m) / (w - 2 * m)) * 4); set('size', denorm(P.size, 1 - (my - 18) / (h - 62))); }, label: 'AEIOU'[Math.round(get('vowel'))] + (get('size') > .08 ? '  smaller' : get('size') < -.08 ? '  bigger' : '') }],
      draw() {
        const mv = F.move ? Math.sin(S.t * (get('rate') || 1) * 3) * .9 : 0, v = cl(get('vowel') + mv, 0, 4), sz = Math.pow(2, -get('size') * .55); sm += (S.lev - sm) * .3; const cx = w / 2, cy = h / 2 - 8, mw = lerp(WIDE, v) * w * .27 * sz, mh = (6 + lerp(OPEN, v) * h * .3 * sz) * (.72 + sm * .5), f = scope(S, S.post);
        const lips = (a, b) => { c.beginPath(); c.moveTo(cx - a, cy); c.bezierCurveTo(cx - a * .6, cy - b * 1.15, cx - a * .18, cy - b * 1.25, cx, cy - b * .95); c.bezierCurveTo(cx + a * .18, cy - b * 1.25, cx + a * .6, cy - b * 1.15, cx + a, cy); c.bezierCurveTo(cx + a * .6, cy + b * 1.5, cx - a * .6, cy + b * 1.5, cx - a, cy); c.closePath(); };
        for (const s of [-1, 1]) for (let i = 1; i < 4; i++) { c.strokeStyle = S.col; c.globalAlpha = (.3 - i * .07) * (.4 + sm); c.lineWidth = 2; c.beginPath(); c.arc(cx, cy, mw + 14 + i * 15 + sm * 8, s < 0 ? Math.PI - .55 : -.55, s < 0 ? Math.PI + .55 : .55); c.stroke(); } c.globalAlpha = 1;
        const g = c.createLinearGradient(0, cy - mh, 0, cy + mh * 1.5); g.addColorStop(0, mixc(S.col, .15)); g.addColorStop(1, mixc(S.col, -.35)); lips(mw + 13, mh + 10); c.fillStyle = g; c.fill(); lips(mw, mh); c.fillStyle = '#1a0c11'; c.fill(); c.save(); lips(mw, mh); c.clip(); c.fillStyle = '#f6ebe4d8'; c.beginPath(); c.roundRect(cx - mw * .62, cy - mh * 1.4, mw * 1.24, mh * .62, 5); c.fill(); body(c, '#ffd05c', both(f, cx - mw, cx + mw, cy + mh * .25, mh * .8), .9, 90); c.restore();
        for (let i = 0; i < 5; i++) { const on = Math.round(get('vowel')) === i; text(c, 'AEIOU'[i], m + i / 4 * (w - 2 * m), h - 7, 'center', on ? S.col : C.tx, on ? '700 14px ' : '600 11px '); }
      } };
  },
  // Three strings. Drag one up or down to tune it.
  strings(S) {
    const { c, w, h, get, set, F, P } = S, y = v => 14 + (1 - (v + 12) / 36) * (h - 28), K = ['a', 'b', 'c'], hue = ['#e58bd0', '#c58bff', '#7fd6ff']; let am = [0, 0, 0];
    return { grabs: () => K.map((k, i) => ({ x: w * (.2 + i * .3), y: y(get(k)), shape: 'v', col: hue[i], move: (mx, my) => { const v = Math.round(-12 + (1 - (my - 14) / (h - 28)) * 36); if (v !== get(k)) am[i] = 1; set(k, v); }, label: noteName(F.base + Math.round(get(k))) })),
      draw() { for (let v = -12; v <= 24; v += 12) { c.fillStyle = C.grid; c.fillRect(0, y(v), w, 1); text(c, noteName(F.base + v), 4, y(v) - 3); } const f = scope(S, S.post); K.forEach((k, i) => { am[i] = Math.max(S.lev, am[i] * .94); const n = 2 + Math.round((get(k) + 12) / 6), Y = y(get(k)), A = 1.5 + am[i] * 13; for (const e of [.35, 1]) line(c, hue[i], e === 1 ? 2.4 : 6, 120, t => [t * w, Y + Math.sin(t * Math.PI * n) * Math.sin(S.t * (17 + i * 5)) * A + f(t) * A * .5 * Math.sin(t * Math.PI)], e === 1 ? .95 : .22); }); c.fillStyle = '#4a3a41'; c.fillRect(0, 0, 3, h); c.fillRect(w - 3, 0, 3, h); } };
  },
  // Sixteen bars. Draw across them with one stroke.
  steps(S) {
    const { c, w, h, get, set, F } = S, m = 10, bw = (w - 2 * m) / 16, H = h - 26; let last = -1; const RT = { '1/8': .5, '1/16': .25, '1/32': .125 }, two = F.mode === 'pan';
    return { grabs: () => [], paint: (x, y) => { last = -1; return (mx, my) => { const i = Math.floor(cl((mx - m) / bw, 0, 15)), v = cl(1 - (my - 10) / H), q = v < .06 ? 0 : v > .95 ? 1 : v, from = last < 0 ? i : last; for (let k = Math.min(from, i); k <= Math.max(from, i); k++) set('s' + (k + 1), q); last = i; S.hot = i; }; }, clear: x => set('s' + (Math.floor(cl((x - m) / bw, 0, 15)) + 1), 0),
      draw() {
        const f = scope(S, S.post), now = eng.playing ? Math.floor(eng.position() / RT[get('rate')]) % 16 : -1; body(c, '#ffffff', both(f, m, w - m, 10 + H / 2, H * .45), .16, 160);
        for (let i = 0; i < 16; i++) { const v = get('s' + (i + 1)), x = m + i * bw + 1.5, W = bw - 3, on = i === now, y0 = two ? 10 + H / 2 : 10 + H, top = 10 + (1 - v) * H; c.fillStyle = i % 4 ? '#ffffff0a' : '#ffffff16'; c.beginPath(); c.roundRect(x, 10, W, H, 5); c.fill(); const g = c.createLinearGradient(0, 10, 0, 10 + H); g.addColorStop(0, mixc(S.col, on ? .55 : .2)); g.addColorStop(1, mixc(S.col, on ? .1 : -.4)); c.fillStyle = g; c.beginPath(); c.roundRect(x, Math.min(top, y0) - (two ? 2 : 0), W, Math.max(two ? 4 : 3, Math.abs(y0 - top)), 5); c.fill(); if (on) { c.shadowColor = S.col; c.shadowBlur = 14; c.fill(); c.shadowBlur = 0; } c.fillStyle = '#fff'; c.globalAlpha = S.hot === i ? 1 : .6; c.fillRect(x + 4, top - 1, W - 8, 2); c.globalAlpha = 1; if (i % 4 === 0) text(c, i / 4 + 1, x + W / 2, h - 4, 'center'); }
        if (two) { text(c, 'Right', w - m, 9, 'right'); text(c, 'Left', w - m, 10 + H + 2, 'right'); }
      } };
  },
  // The shape of one pump. Pull its corner and its belly.
  pump(S) {
    const { c, w, h, get, set, F } = S, m = 14, cw = (w - 2 * m) / 2, H = h - 34, y = g => 14 + (1 - g) * H, RT = { '1/8': .5, '1/4': 1, '1/2': 2, '1 bar': 4 }, G = f => { const k = get('hold'), e = f < k ? 1 : Math.pow(1 - (f - k) / (1 - k), get('bend')); return 1 - get('depth') * (F.flip ? 1 - e : e); };
    return { grabs: () => { const k = get('hold'), mid = k + (1 - k) * .4, bx = m + mid * cw; return [{ x: m + Math.max(.04, k) * cw, y: y(F.flip ? 1 - get('depth') : 1 - get('depth')), move: (mx, my) => { set('hold', (mx - m) / cw); set('depth', (my - 14) / H); }, label: 'Depth ' + fmt(get('depth'), '%') }, { x: bx, y: y(G(mid)), col: '#c58bff', move: (mx, my) => { const g = cl(1 - (my - 14) / H), e = cl(F.flip ? 1 - (1 - g) / Math.max(.05, get('depth')) : (1 - g) / Math.max(.05, get('depth')), .02, .97); set('bend', Math.log(e) / Math.log(.6)); }, label: 'Bend' }]; },
      draw() { const f = scope(S, S.pre), ph = eng.playing ? (eng.position() / RT[get('rate')]) % 1 : (S.t * .5) % 1; body(c, S.col, t => { const x = m + t * 2 * cw, g = G(t * 2 % 1) * H * .5, v = Math.abs(f(t)) * g + 1; return [x, 14 + H / 2 - v, 14 + H / 2 + v]; }, .55, 200); for (let i = 0; i <= 2; i++) { c.fillStyle = C.dim; c.fillRect(m + i * cw, 10, 1, H + 8); } for (const o of [0, 1]) line(c, o ? S.col : '#fff', o ? 2 : 3, 100, t => [m + (o + t * .9999) * cw, y(G(t))], o ? .5 : 1); const x = m + ph * cw; c.fillStyle = '#fff'; c.globalAlpha = .5; c.fillRect(x, 10, 1.5, H + 8); c.globalAlpha = 1; c.beginPath(); c.arc(x, y(G(ph)), 4, 0, TAU); c.fill(); text(c, 'one ' + (get('rate').includes('bar') ? 'bar' : get('rate') + ' note'), m + 4, h - 6); } };
  },
  // Your voice is the white wave. Lift or lower each extra voice.
  ladder(S) {
    const { c, w, h, get, set, F, P } = S, K = Array.from({ length: F.voices }, (_, i) => 'v' + (i + 1)), sp = P.v1.max, y = v => 14 + (1 - (v + sp) / (2 * sp)) * (h - 28), hue = ['#c58bff', '#ff8fa3', '#7fd6ff'];
    return { grabs: () => K.map((k, i) => ({ x: w * (i + 1) / (K.length + 1), y: y(get(k)), shape: 'v', col: hue[i], move: (mx, my) => { const v = -sp + (1 - (my - 14) / (h - 28)) * 2 * sp; set(k, F.fine ? v : Math.round(v)); }, label: F.fine ? Math.round(get(k) * 100) + ' cents' : (get(k) > 0 ? '+' : '') + Math.round(get(k)) + ' notes' })),
      draw() { const n = F.fine ? .25 : 1; for (let v = -sp; v <= sp + .01; v += n) { c.fillStyle = Math.abs(v % (F.fine ? .5 : 12)) < .01 ? '#ffffff22' : '#ffffff0a'; c.fillRect(0, y(v), w, 1); } const f = scope(S, S.pre), mix = .35 + .65 * get('mix'); K.forEach((k, i) => { const v = get(k), r = Math.pow(2, F.fine ? v : v / 12), A = 7 + S.lev * 13; body(c, hue[i], both(t => f((t * r) % 1), 0, w, y(v), A), mix * .85, 140); const x = w * (i + 1) / (K.length + 1); c.setLineDash([2, 4]); c.strokeStyle = hue[i]; c.globalAlpha = .6; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x, y(0)); c.lineTo(x, y(v)); c.stroke(); c.setLineDash([]); c.globalAlpha = 1; }); line(c, '#fff', 1.6, 150, t => [t * w, y(0) - f(t) * (6 + S.lev * 9)], .75); text(c, 'You', 5, y(0) - 8, 'left', '#fff'); } };
  },
  // A wheel. Around sets the speed, in and out sets the depth.
  wheel(S) {
    const { c, w, h, get, set, P, F } = S, cx = w / 2, cy = h / 2, R = h / 2 - 13, r0 = R * .34, A = n => -Math.PI * 1.25 + n * Math.PI * 1.5; let ph = 0, pa = 0;
    return { grabs: () => { const a = A(norm(P.rate, get('rate'))), r = r0 + get('depth') * (R - r0); return [{ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, move: (mx, my) => { let q = Math.atan2(my - cy, mx - cx) + Math.PI * 1.25; q = (q + TAU * 2) % TAU; if (q > Math.PI * 1.75) q = 0; if (Math.hypot(mx - cx, my - cy) > 9) set('rate', denorm(P.rate, q / (Math.PI * 1.5))); set('depth', (Math.hypot(mx - cx, my - cy) - r0) / (R - r0)); }, label: fmt(get('rate'), 'Hz') + '  ' + fmt(get('depth'), '%') }]; },
      draw() {
        const sp = F.hum ? .6 + norm(P.rate, get('rate')) * 1.6 : get('rate'); ph += S.dt * Math.min(sp, 5) * TAU; const f = scope(S, S.post), d = get('depth'); for (const s of [-1, 1]) body(c, S.col, t => { const x = s < 0 ? t * (cx - R - 8) : cx + R + 8 + t * (cx - R - 8), sway = Math.sin(ph - s * t * 7) * d * R * .32, v = Math.abs(f(s < 0 ? t : 1 - t)) * R * .5 * (s < 0 ? t * .5 + .5 : 1 - t * .5) + 1; return [x, cy + sway - v, cy + sway + v]; }, .55, 70);
        const g = c.createRadialGradient(cx, cy - R * .4, 2, cx, cy, R); g.addColorStop(0, '#4a3841'); g.addColorStop(1, '#241a1f'); c.fillStyle = g; c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.fill(); for (let i = 0; i <= 30; i++) { const a = A(i / 30), on = i / 30 <= norm(P.rate, get('rate')); c.strokeStyle = on ? S.col : '#ffffff24'; c.lineWidth = 2; c.beginPath(); c.moveTo(cx + Math.cos(a) * (R + 4), cy + Math.sin(a) * (R + 4)); c.lineTo(cx + Math.cos(a) * (R + 9), cy + Math.sin(a) * (R + 9)); c.stroke(); }
        const q = r0 + d * (R - r0) * .82; c.beginPath(); for (let i = 0; i <= 140; i++) { const t = i / 140, a = t * TAU + ph, r = q + f(Math.abs(t * 2 - 1)) * 9 * (1 + S.lev); i ? c.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r) : c.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } c.closePath(); c.fillStyle = S.col + '30'; c.fill(); c.strokeStyle = S.col; c.lineWidth = 2.2; c.stroke(); for (let i = 0; i < 3; i++) { const a = ph + i * TAU / 3; c.strokeStyle = '#ffffff38'; c.lineWidth = 2; c.beginPath(); c.moveTo(cx + Math.cos(a) * 9, cy + Math.sin(a) * 9); c.lineTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); c.stroke(); } c.fillStyle = '#1b1418'; c.beginPath(); c.arc(cx, cy, 5, 0, TAU); c.fill();
      } };
  },
  // Your head from above. Put the sound where you want it.
  head(S) {
    const { c, w, h, get, set, F } = S, side = F.name === '3D place', cx = w / 2, cy = side || F.orbit ? h / 2 : h - 34, top = side ? h / 2 - 12 : F.orbit ? h / 2 - 12 : h - 52, span = side ? Math.PI * .95 : Math.PI / 2, wide = w * .42, rr = () => .3 + get('y') * .7, pos = (x, y) => [cx + Math.sin(x * span) * wide * y, cy - Math.cos(x * span) * top * y]; let a = 0;
    return { grabs: () => { if (F.orbit) return [{ x: cx + wide * rr(), y: cy, move: mx => set('y', ((mx - cx) / wide - .3) / .7), shape: 'h', label: get('y') < .1 ? 'Close' : fmt(get('y'), '%') + ' away' }]; const [x, y] = pos(get('x'), rr()); return [{ x, y, move: (mx, my) => { const dx = (mx - cx) / wide, dy = (cy - my) / top; set('x', cl(Math.atan2(dx, side ? dy : Math.max(0.001, dy)) / span, -1, 1)); set('y', (Math.hypot(dx, dy) - .3) / .7); }, label: (Math.abs(get('x')) < .06 ? 'Middle' : get('x') < 0 ? 'Left' : 'Right') + (get('y') > .5 ? ', far' : '') }]; },
      draw() {
        c.strokeStyle = '#ffffff14'; c.lineWidth = 1; for (const k of [.4, .7, 1]) { c.beginPath(); c.ellipse(cx, cy, wide * k, top * k, 0, 0, TAU); c.stroke(); } const f = scope(S, S.post), src = []; if (F.orbit) { a += S.dt * get('rate') * TAU; src.push([cx + Math.sin(a) * wide * rr(), cy - Math.cos(a) * top * rr()]); c.strokeStyle = S.col + '66'; c.lineWidth = 2; c.beginPath(); c.ellipse(cx, cy, wide * rr(), top * rr(), 0, 0, TAU); c.stroke(); } else { src.push(pos(get('x'), rr())); if (F.twin) src.push(pos(-get('x'), rr())); }
        for (const [x, y] of src) { const L = Math.hypot(cx - x, cy - y) || 1, nx = -(cy - y) / L, ny = (cx - x) / L; body(c, S.col, t => { const k = 9 / L + t * (1 - 24 / L), px = x + (cx - x) * k, py = y + (cy - y) * k, v = (Math.abs(f(t)) * 12 + 1) * (.35 + t * .8); return [px + nx * v, py + ny * v, 0]; }, 0, 1); c.beginPath(); for (const s of [1, -1]) for (let i = 0; i <= 60; i++) { const t = s > 0 ? i / 60 : 1 - i / 60, k = 9 / L + t * (1 - 24 / L), v = (Math.abs(f(t)) * 13 + 1) * (.35 + t * .8) * s, px = x + (cx - x) * k + nx * v, py = y + (cy - y) * k + ny * v; s > 0 && !i ? c.moveTo(px, py) : c.lineTo(px, py); } c.closePath(); c.globalAlpha = .55; c.fillStyle = S.col; c.fill(); c.globalAlpha = 1; c.beginPath(); c.arc(x, y, 7 + S.lev * 5, 0, TAU); c.fillStyle = mixc(S.col, .3); c.fill(); }
        c.fillStyle = '#6b5560'; c.beginPath(); c.ellipse(cx - 17, cy, 4, 7, 0, 0, TAU); c.ellipse(cx + 17, cy, 4, 7, 0, 0, TAU); c.fill(); c.beginPath(); c.moveTo(cx - 5, cy - 15); c.lineTo(cx, cy - 23); c.lineTo(cx + 5, cy - 15); c.fill(); const g = c.createRadialGradient(cx - 4, cy - 5, 2, cx, cy, 17); g.addColorStop(0, '#a58c96'); g.addColorStop(1, '#6b5560'); c.fillStyle = g; c.beginPath(); c.arc(cx, cy, 16, 0, TAU); c.fill(); text(c, 'Left', 6, h - 6); text(c, 'Right', w - 6, h - 6, 'right');
      } };
  },
  // A room. Push the back wall away, close the curtain, raise the lamp.
  room(S) {
    const { c, w, h, get, set, P } = S, k = () => .82 - Math.sqrt(norm({ min: P.size.min, max: P.size.max }, get('size'))) * .6, cx = w / 2, cy = h * .46, Q = q => [cx - w / 2 * q, cy - h * .46 * q, cx + w / 2 * q, cy + h * .54 * q], T = () => norm(P.tone, get('tone')), my0 = () => { const [, t, , b] = Q(k()); return b - 8 - get('mix') * (b - t - 14); }; let rings = [], last = 0;
    return { grabs: () => { const [l, t, r, b] = Q(k()); return [{ x: r, y: b, move: mx => { const q = cl((mx - cx) / (w / 2), .22, .82); set('size', P.size.min + Math.pow((.82 - q) / .6, 2) * (P.size.max - P.size.min)); }, label: fmt(get('size'), 's') }, { x: l * T() + 2 + 12 * (1 - T()), y: cy, shape: 'h', col: '#c58bff', move: mx => { const L = Q(k())[0]; set('tone', denorm(P.tone, (mx - 14) / Math.max(20, L - 12))); }, label: T() > .6 ? 'Bright' : T() > .3 ? 'Soft' : 'Dark' }, { x: cx, y: my0(), shape: 'v', col: '#ffd05c', move: (mx, my) => { const [, t2, , b2] = Q(k()); set('mix', (b2 - 8 - my) / (b2 - t2 - 14)); }, label: 'Mix ' + fmt(get('mix'), '%') }]; },
      draw() {
        const [l, t, r, b] = Q(k()), poly = (p, col) => { c.fillStyle = col; c.beginPath(); p.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); c.fill(); }, br = .35 + T() * .4, sh = (a, k2) => mixc(S.col, -1 + a * br * (1 + S.lev * .5) * k2); poly([[0, 0], [w, 0], [r, t], [l, t]], sh(.3, 1)); poly([[0, h], [w, h], [r, b], [l, b]], sh(.55, 1)); poly([[0, 0], [l, t], [l, b], [0, h]], sh(.42, 1)); poly([[w, 0], [r, t], [r, b], [w, h]], sh(.42, 1)); poly([[l, t], [r, t], [r, b], [l, b]], sh(.7, 1));
        c.strokeStyle = '#ffffff1c'; c.lineWidth = 1; for (let i = 1; i < 6; i++) { const q = k() + (1 - k()) * Math.pow(i / 6, 1.7), [a, , d, e] = Q(q); c.beginPath(); c.moveTo(a, e); c.lineTo(d, e); c.stroke(); } for (const [a, d, e, f] of [[0, 0, l, t], [w, 0, r, t], [0, h, l, b], [w, h, r, b]]) { c.strokeStyle = '#ffffff30'; c.beginPath(); c.moveTo(a, d); c.lineTo(e, f); c.stroke(); } c.strokeRect(l, t, r - l, b - t);
        if (S.lev > .08 && S.t - last > .18) { rings.push({ t: S.t, a: S.lev }); last = S.t; } rings = rings.filter(q => S.t - q.t < Math.min(3, get('size'))); for (const q of rings) { const u = (S.t - q.t) / Math.min(3, get('size')), z = k() + (1 - k()) * u, [a, e, d, g] = Q(z); c.strokeStyle = '#fff'; c.globalAlpha = (1 - u) * .35 * q.a * (.3 + get('mix')); c.lineWidth = 1.5; c.beginPath(); c.roundRect(a, e, d - a, g - e, 10 * z); c.stroke(); } c.globalAlpha = 1;
        const f = scope(S, S.post); c.save(); c.beginPath(); c.rect(l, t, r - l, b - t); c.clip(); body(c, mixc(S.col, .3), both(f, l, r, (t + b) / 2, (b - t) * .34), .8, 100); c.restore(); const n = Math.max(4, Math.round((1 - T()) * 15)), cw = 12 + l * T(), full = T(); for (let i = 0; i < 9; i++) { const x = i * (full < .99 ? (cw / 9) : l / 9), x2 = x + cw / 9 + 1; if (1 - full < .03) break; const f1 = x / Math.max(1, l), f2 = Math.min(1, x2 / Math.max(1, l)); poly([[x, t * f1], [x2, t * f2], [x2, h - (h - b) * f2], [x, h - (h - b) * f1]], i % 2 ? '#7d58a8' : '#694793'); } const ly = my0(), g = c.createRadialGradient(cx, ly, 2, cx, ly, 60); g.addColorStop(0, '#ffd05c55'); g.addColorStop(1, '#ffd05c00'); c.globalAlpha = .3 + get('mix'); c.fillStyle = g; c.fillRect(cx - 60, ly - 60, 120, 120); c.globalAlpha = 1;
      } };
  },
  // Each echo is a bounce. Drag the first for time and loudness, the second for repeats.
  taps(S) {
    const { c, w, h, get, set, F, P } = S, B = F.beats || { '1/16': .25, '1/8': .5, '1/8 dotted': .75, '1/4': 1, '1/4 dotted': 1.5, '1/2': 2 }, m = 20, base = h - 20, H = h - 44, ms = !!P.ms, D = () => ms ? get('ms') / 1500 : B[get('time')] / 4.2, x = i => m + i * D() * (w - 2 * m), g1 = () => .22 + .78 * get('mix'), g = i => g1() * Math.pow(Math.max(.02, get('fb')), i - 1), wd = () => P.width ? get('width') : F.wide;
    return { grabs: () => { const a = [{ x: Math.min(w - 12, x(1)), y: base - g(1) * H, move: (mx, my) => { const d = (mx - m) / (w - 2 * m); if (ms) set('ms', d * 1500); else set('time', Object.keys(B).reduce((q, k) => Math.abs(B[k] / 4.2 - d) < Math.abs(B[q] / 4.2 - d) ? k : q)); set('mix', ((base - my) / H - .22) / .78); }, label: (ms ? fmt(get('ms'), 'ms') : get('time')) + '  ' + fmt(get('mix'), '%') }]; if (x(2) < w - 14) a.push({ x: x(2), y: base - g(2) * H, shape: 'v', col: '#c58bff', move: (mx, my) => set('fb', (base - my) / H / g1()), label: 'Repeats ' + fmt(get('fb'), '%') }); return a; },
      draw() {
        c.fillStyle = '#ffffff1e'; c.fillRect(m - 8, base, w - 2 * m + 16, 1.5); const f = scope(S, S.post), blip = (X, G, col, al) => { const hw = Math.min(20, D() * (w - 2 * m) * .42); body(c, col, t => { const e = Math.sin(t * Math.PI), v = Math.max(1.5, (.35 + .65 * Math.abs(f(t))) * G * H * e); return [X - hw + t * 2 * hw, base - v, base]; }, al, 26); }; blip(m, 1, '#f6ebe4', .8); const n = Math.min(24, Math.ceil(1 / D()) + 1), W = wd();
        for (let i = 1; i <= n; i++) { const G = g(i); if (x(i) > w - 6 || G < .015) break; c.strokeStyle = S.col; c.globalAlpha = .5; c.lineWidth = 1.5; c.setLineDash([3, 4]); c.beginPath(); c.moveTo(x(i - 1), base); c.quadraticCurveTo((x(i - 1) + x(i)) / 2, base - H * (i === 1 ? 1.1 : g(i - 1) * 1.5), x(i), base); c.stroke(); c.setLineDash([]); c.globalAlpha = 1; blip(x(i), G, W > .05 && i % 2 === 0 ? '#c58bff' : S.col, .35 + .6 * Math.sqrt(G)); if (W > .05) text(c, i % 2 ? 'L' : 'R', x(i), h - 6, 'center'); }
        const per = 1 / D(), q = (S.t * .7 / Math.max(.25, D() * 3)) % Math.min(per, 7), i = Math.floor(q), u = q - i, G = i ? g(i) * 1.5 : 1.1; if (G > .03) { c.fillStyle = '#fff'; c.beginPath(); c.arc(x(i) + (x(i + 1) - x(i)) * u, base - 4 - 2 * u * (1 - u) * H * G, 4, 0, TAU); c.fill(); }
      } };
  },
  // The line bends the wave. Pull it out of shape.
  bend(S) {
    const { c, w, h, get, set, F, P } = S, z = h - 20, ox = 12, oy = 10, sym = !!P.sym; let key, cu; const cv = () => { const k = [F.name, P.type && get('type'), get('amt').toFixed(2), sym && get('sym').toFixed(2)].join(); if (k !== key) { key = k; cu = F.fn ? FX.eq.curve2(F.fn, get('amt'), get('sym')) : curve(get('type'), get('amt')); } return cu; }, at = v => cv()[Math.round((cl(v, -1, 1) + 1) * 1024)], X = v => ox + (v + 1) / 2 * z, Y = v => oy + (1 - (v + 1) / 2) * z;
    return { grabs: () => { const p = .42 + (sym ? get('sym') * .3 : 0); return [{ x: X(p), y: Y(at(p)), move: (mx, my, dx, dy) => { set('amt', get('amt') - dy / z * 1.1); if (sym) set('sym', get('sym') + dx / z * 2.2); }, label: 'Drive ' + fmt(get('amt'), '%') }, { x: ox + z + 24 + norm(P.tone, get('tone')) * (w - z - 58), y: h - 15, shape: 'h', col: '#7fd6ff', move: mx => set('tone', denorm(P.tone, (mx - ox - z - 24) / (w - z - 58))), label: 'Tone ' + fmt(get('tone'), 'Hz') }]; },
      draw() {
        const g = c.createLinearGradient(0, oy, 0, oy + z); g.addColorStop(0, '#32252b'); g.addColorStop(1, '#21181c'); c.fillStyle = g; c.beginPath(); c.roundRect(ox, oy, z, z, 8); c.fill(); c.fillStyle = C.grid; c.fillRect(ox, Y(0), z, 1); c.fillRect(X(0), oy, 1, z); line(c, '#fff', 1, 1, t => [X(t * 2 - 1), Y(t * 2 - 1)], .2); c.save(); c.beginPath(); c.roundRect(ox, oy, z, z, 8); c.clip(); line(c, S.col, 9, 120, t => [X(t * 2 - 1), Y(at(t * 2 - 1))], .22); line(c, S.col, 3, 120, t => [X(t * 2 - 1), Y(at(t * 2 - 1))]); c.restore();
        const f = scope(S, S.pre), x0 = ox + z + 14, x1 = w - 10, mid = oy + (z - 18) / 2; line(c, '#fff', 1.4, 150, t => [x0 + t * (x1 - x0), mid - f(t) * (z / 2 - 14)], .28); body(c, S.col, t => { const v = at(f(t)) * (z / 2 - 12); return [x0 + t * (x1 - x0), mid - v, mid]; }, .85, 150); const v = f(.5); c.fillStyle = '#fff'; c.beginPath(); c.arc(X(v), Y(at(v)), 3.5, 0, TAU); c.fill(); c.fillStyle = '#ffffff20'; c.fillRect(x0 + 6, h - 16, x1 - x0 - 12, 2);
      } };
  },
  // Two jaws press the wave flat.
  jaws(S) {
    const { c, w, h, get, set, F } = S, mid = h / 2; if (F.snap) return V.snap(S); const gap = () => (h / 2 - 8) * (1 - get('squeeze') * .78); let red = 0;
    return { grabs: () => [{ x: w / 2, y: mid - gap(), shape: 'v', move: (mx, my) => set('squeeze', (1 - (mid - my) / (h / 2 - 8)) / .78), label: 'Squeeze ' + fmt(get('squeeze'), '%') }, { x: w / 2, y: mid + gap(), shape: 'v', move: (mx, my) => set('squeeze', (1 - (my - mid) / (h / 2 - 8)) / .78) }, { x: 24 + get('speed') * (w - 48), y: mid, shape: 'h', col: '#7fd6ff', move: mx => set('speed', (mx - 24) / (w - 48)), label: get('speed') > .66 ? 'Fast' : get('speed') > .33 ? 'Medium' : 'Slow' }],
      draw() {
        const f = scope(S, S.pre), G = gap(), k = S.gr / 20; red += (k - red) * .4; line(c, '#fff', 1.2, 170, t => [t * w, mid - f(t) * h * .46], .2); body(c, S.col, both(t => { const v = Math.abs(f(t)) * h * .46, s = v > G ? G + (v - G) * .06 : v; return s / h; }, 0, w, mid, h), .9, 170); const n = Math.max(6, Math.round(w / 26)), tw = w / n;
        for (const s of [-1, 1]) { const e = mid + s * G, o = s < 0 ? 0 : h, g = c.createLinearGradient(0, o, 0, e); g.addColorStop(0, '#5a4650'); g.addColorStop(1, red > .03 ? '#8a4a55' : '#3a2c33'); c.fillStyle = g; c.beginPath(); c.moveTo(0, o); c.lineTo(0, e); for (let i = 0; i < n; i++) { c.lineTo((i + .5) * tw, e - s * 7); c.lineTo((i + 1) * tw, e); } c.lineTo(w, o); c.closePath(); c.fill(); c.strokeStyle = red > .03 ? C.red : S.col; c.globalAlpha = .4 + Math.min(.6, red * 1.5); c.lineWidth = 1.5; c.stroke(); c.globalAlpha = 1; } if (S.gr > .3) text(c, '−' + S.gr.toFixed(1) + ' dB', w - 8, 16, 'right', '#ffd5da', '600 11px ');
      } };
  },
  snap(S) {
    const { c, w, h, get, set } = S, b = h - 14, H = h - 34, y = v => b - (.5 + v * .45) * H, px = w * .2, tx = w * .62;
    return { grabs: () => [{ x: px, y: y(get('punch')), shape: 'v', move: (mx, my) => set('punch', ((b - my) / H - .5) / .45), label: 'Snap ' + fmt(get('punch'), '%') }, { x: tx, y: b - (.28 + get('tail') * .24) * H, shape: 'v', col: '#7fd6ff', move: (mx, my) => set('tail', ((b - my) / H - .28) / .24), label: 'Sustain ' + fmt(get('tail'), '%') }],
      draw() { const p = .5 + get('punch') * .45, t0 = .28 + get('tail') * .24, f = scope(S, S.post), e = x => x < .2 ? p * Math.pow(x / .2, 3) : x < .62 ? t0 + (p - t0) * Math.pow(1 - (x - .2) / .42, 2.6) : t0 * Math.pow(1 - (x - .62) / .38, 1.4); body(c, S.col, t => [t * w, b - e(t) * H * (.62 + .38 * Math.abs(f(t))) - .5, b], .75, 170); line(c, '#fff', 2.4, 170, t => [t * w, b - e(t) * H], .9); c.fillStyle = C.dim; c.fillRect(0, b, w, 1); } };
  },
  // Push the cloud: sideways for size, up for more of it.
  cloud(S) {
    const { c, w, h, get, set, P } = S, m = 22, X = () => m + norm(P.size, get('size')) * (w - 2 * m), Y = () => m + (1 - get('amt')) * (h - 2 * m), rnd = Array.from({ length: 150 }, (_, i) => [Math.abs(Math.sin(i * 12.9898) * 43758.5453 % 1), Math.abs(Math.sin(i * 78.233) * 12543.123 % 1), Math.abs(Math.sin(i * 39.42) * 9631.77 % 1)]);
    return { grabs: () => [{ x: X(), y: Y(), move: (mx, my) => { set('size', denorm(P.size, (mx - m) / (w - 2 * m))); set('amt', 1 - (my - m) / (h - 2 * m)); }, label: P.size.name + ' ' + fmt(get('size'), P.size.unit) }],
      draw() { const f = scope(S, S.post), n = 24 + get('amt') * 126, z = norm(P.size, get('size')), cx = X(), cy = Y(); line(c, '#fff', 1.4, 140, t => [t * w, h / 2 - f(t) * h * .3], .3); for (let i = 0; i < n; i++) { const [a, b, d] = rnd[i], u = (a + S.t * .04 * (.4 + d)) % 1, pull = Math.exp(-(((u * w - cx) / 80) ** 2)), y = h / 2 - f(u) * h * .32 + (b - .5) * h * (.25 + z * .4) + (cy - h / 2) * pull * .7, r = 1.4 + z * 11 * (.35 + d * .65) + S.lev * 2.5; const g = c.createRadialGradient(u * w, y, 0, u * w, y, r); g.addColorStop(0, i % 5 ? S.col : '#ffffff'); g.addColorStop(1, S.col + '00'); c.globalAlpha = (.3 + .6 * d) * (.55 + S.lev * .6) * (.4 + .6 * get('mix')); c.fillStyle = g; c.beginPath(); c.arc(u * w, y, r, 0, TAU); c.fill(); } c.globalAlpha = 1; } };
  },
  // Open the fan.
  fan(S) {
    const { c, w, h, get, set } = S, cx = w / 2, by = h - 14, R = h - 34, wide = w / 2 - 24, A = () => get('w') / 2 * 1.42, pt = s => [cx + s * Math.sin(A()) * wide, by - Math.cos(A()) * R], mv = s => (mx, my) => set('w', cl(Math.atan2(Math.abs(mx - cx) / wide, Math.max(.001, (by - my) / R)) / 1.42) * 2);
    return { grabs: () => [-1, 1].map(s => { const [x, y] = pt(s); return { x, y: Math.min(y, by - 4), move: mv(s), label: s > 0 ? 'Width ' + fmt(get('w'), '%') : '' }; }),
      draw() { const f = scope(S, S.post), a = A(); for (let k = 5; k > 0; k--) { c.beginPath(); c.moveTo(cx, by); for (let i = 0; i <= 60; i++) { const t = -a + i / 60 * 2 * a, r = k / 5 * (1 + (k === 5 ? f(i / 60) * .1 : 0) + S.lev * .06); c.lineTo(cx + Math.sin(t) * wide * r, by - Math.cos(t) * R * r); } c.closePath(); c.globalAlpha = .13 + (S.lev > k / 6 ? .16 : 0); c.fillStyle = S.col; c.fill(); } c.globalAlpha = 1; line(c, mixc(S.col, .4), 2.5, 90, t => { const u = (t * 2 - 1) * a, r = 1 + f(t) * .1 + S.lev * .06; return [cx + Math.sin(u) * wide * r, by - Math.cos(u) * R * r]; }); text(c, 'Left', 8, h - 5); text(c, 'Right', w - 8, h - 5, 'right'); } };
  },
  // The wave as blocks. Stretch one block to make it rougher.
  pixels(S) {
    const { c, w, h, get, set, P } = S, bx = () => 5 + (1 - norm(P.rate, get('rate'))) * 58, by = () => Math.max(3, Math.min(h * .34, h * .42 / Math.pow(2, (get('bits') - 2) * .5))), ox = 14, oy = h - 12;
    return { grabs: () => [{ x: ox + bx() + 6, y: oy - by() - 6, move: (mx, my, dx, dy) => { set('rate', denorm(P.rate, 1 - (mx - ox - 11) / 58)); set('bits', get('bits') + dy / 7); }, label: Math.round(get('bits')) + ' bits  ' + fmt(get('rate'), 'Hz') }],
      draw() { const f = scope(S, S.pre), X = bx(), Y = by(), mid = h / 2; line(c, '#fff', 1.3, 150, t => [t * w, mid - f(t) * h * .4], .25); for (let x = 0; x < w; x += X) { const v = Math.round(f((x + X / 2) / w) * h * .4 / Y) * Y, n = Math.max(1, Math.round(Math.abs(v) / Y)); for (let i = 0; i < n; i++) { c.fillStyle = mixc(S.col, (i % 2 ? -.18 : 0) + .1 * (i === n - 1)); c.globalAlpha = .9; c.fillRect(x + .6, v >= 0 ? mid - (i + 1) * Y + .6 : mid + i * Y + .6, X - 1.2, Y - 1.2); } } c.globalAlpha = 1; c.fillStyle = '#ffd05c'; c.fillRect(ox, oy - Y, X, Y); c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.strokeRect(ox, oy - Y, X, Y); } };
  },
};

// thumb: a still picture without handles, for the effects list
export function grabView(F, P, get, set, node, w, ht, thumb) {
  const s = stage(w, ht), S = { s, c: s.c, w, h: ht, F, P, get, set, col: HUE[F.group] || C.em, t: 2, dt: 0, lev: thumb ? .35 : 0, gr: 0, hot: -1 }, v = V[F.view](S); let on = -1, hov = -1, last = 0;
  const pick = (x, y, d = 34) => { let k = -1; v.grabs().forEach((g, i) => { const q = Math.hypot(g.x - x, g.y - y); if (q < d) { d = q; k = i; } }); return k; };
  if (!thumb) {
    drag(s.cv, (x, y) => { if (v.paint) return v.paint(x, y); let k = pick(x, y, 60); const n = v.grabs(); if (k < 0) { if (n.length !== 1) return null; k = 0; } on = k; const ox = n[k].x - x, oy = n[k].y - y; let lx = x, ly = y; return (mx, my) => { v.grabs()[k]?.move(mx + ox, my + oy, mx - lx, my - ly); lx = mx; ly = my; }; }, (x, y) => { if (v.clear) return v.clear(x); if (pick(x, y) >= 0) for (const p of Object.values(P)) if (!p.hide && p.k !== 'out' && p.k !== 'mix') set(p.k, p.def); });
    for (const k of ['pointerup', 'pointercancel']) s.cv.addEventListener(k, () => { on = -1; S.hot = -1; }); s.cv.addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; const r = s.cv.getBoundingClientRect(); hov = pick(e.clientX - r.left, e.clientY - r.top); s.cv.style.cursor = v.paint ? 'crosshair' : on >= 0 ? 'grabbing' : hov >= 0 ? 'grab' : 'default'; }); s.cv.addEventListener('pointerleave', () => hov = -1);
  }
  return { el: s.cv, draw() {
    const x = node && node(), now = performance.now() / 1000; if (!thumb) { S.dt = last ? Math.min(.1, now - last) : 0; if (still.matches && !eng.playing) S.dt = 0; last = now; S.t += S.dt; S.pre = x?.pre; S.post = x?.post; S.lev = Math.max(Math.min(1, peak(S.post)), S.lev * .88); S.gr = x?.gr ? Math.max(0, -x.gr()) : 0; }
    s.clear(); v.draw(); if (!thumb) { const g = v.grabs(); g.forEach((q, i) => i !== on && handle(s.c, cl(q.x, 9, w - 9), cl(q.y, 9, ht - 9), q.col || S.col, false, hov === i && on < 0 ? q.label : '', q.shape, w)); if (on >= 0 && g[on]) { const q = g[on]; handle(s.c, cl(q.x, 9, w - 9), cl(q.y, 9, ht - 9), q.col || S.col, true, q.label, q.shape, w); } }
  } };
}
export const hasView = n => n in V && n !== 'snap';
