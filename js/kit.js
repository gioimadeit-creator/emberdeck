// Small UI toolkit
import { eng } from './engine.js';
export const WEB = document.documentElement.classList.contains('web'); // the iPhone and iPad version
export const SITE = document.querySelector('meta[name=emberdeck-site]')?.content || ''; // 'mobile' or 'desktop' on the public website
export const EXE = !WEB && !SITE; // in the window that Emberdeck.exe opens
export const APP = !!window.webkit?.messageHandlers?.emberSave; // inside the installed iPhone app
export const $ = s => document.querySelector(s);
// Sliders draw their own fill, so they need to know how far along they are, also when the code moves them.
const VAL = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
function track(e) { const paint = () => { const a = +e.min || 0, b = e.max === '' ? 100 : +e.max, n = (VAL.get.call(e) - a) / (b - a || 1) * 100; e.style.setProperty('--n', n + '%'); if (a < 0 && b > 0) { const z = -a / (b - a) * 100; e.style.setProperty('--a', Math.min(z, n) + '%'); e.style.setProperty('--n', Math.max(z, n) + '%'); } }; Object.defineProperty(e, 'value', { get: () => VAL.get.call(e), set: v => { VAL.set.call(e, v); paint(); } }); e.addEventListener('input', paint); paint(); }
export function h(tag, at = {}, ...kids) {
  const e = document.createElement(tag);
  for (const k in at) { const v = at[k]; if (v == null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'style') e.style.cssText = v; else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v); }
  if (e.type === 'range') track(e); e.append(...kids.flat(9).filter(k => k != null && k !== false)); return e;
}
const P = { spark: '<path class="f" d="M11 2.500l2.300 6.200 6.200 2.300-6.200 2.300L11 19.500l-2.300-6.200L2.500 11l6.200-2.300z"/><path class="f" d="M19 15.500l.9 2.600 2.600.9-2.600.9-.9 2.600-.9-2.600-2.600-.9 2.600-.9z"/>', menu: '<path d="M4 6.5h16M4 12h16M4 17.5h16"/>', mic: '<rect x="8.7" y="3" width="6.6" height="11" rx="3.3"/><path d="M5.5 11.5a6.5 6.5 0 0013 0M12 18v3"/>', piano: '<path class="f" d="M4 5h3.4v9H9v5H4zM10 14h1.6V5h.8v9H14v5h-4zM16.600 5H20v14h-5v-5h1.600z"/>', pads: '<rect class="f" x="3.500" y="3.500" width="7.500" height="7.500" rx="2"/><rect class="f" x="13" y="3.500" width="7.500" height="7.500" rx="2"/><rect class="f" x="3.500" y="13" width="7.500" height="7.500" rx="2"/><rect class="f" x="13" y="13" width="7.500" height="7.500" rx="2"/>', stop: '<rect class="f" x="6.500" y="6.500" width="11" height="11" rx="2"/>', play: '<path class="f" d="M7 4.5v15l13-7.5z"/>', pause: '<path class="f" d="M6 5h4.5v14H6zM13.5 5H18v14h-4.5z"/>', rec: '<circle class="f" cx="12" cy="12" r="7"/>', start: '<path class="f" d="M19 5v14L8 12z"/><path d="M6 5v14"/>', loop: '<path d="M17 3l3 3-3 3M4 11V9a3 3 0 013-3h13M7 21l-3-3 3-3M20 13v2a3 3 0 01-3 3H4"/>', undo: '<path d="M9 7L4 12l5 5M4 12h10a6 6 0 010 8"/>', redo: '<path d="M15 7l5 5-5 5M20 12H10a6 6 0 000 8"/>', metro: '<path d="M8 3h8l4 18H4zM12 15l6-9"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', bolt: '<path class="f" d="M13 2L5 13.5h5.5L10 22l8.5-12H13z"/>', pen: '<path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3"/>', keys: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M9 5v8M15 5v8"/>', sliders: '<path d="M3 7h9M18 7h3M3 17h3M12 17h9"/><circle cx="15" cy="7" r="3"/><circle cx="9" cy="17" r="3"/>', ear: '<path d="M4 14v-2a8 8 0 0116 0v2M4 14h3v6H4zM17 14h3v6h-3z"/>' };
export const icon = n => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i'); s.innerHTML = P[n]; return s; };
let tt; export function toast(m, ms = 2800) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(tt); if (ms) tt = setTimeout(() => t.classList.remove('show'), ms); }
export async function busy(label, fn) { toast(label + '…', 0); try { const r = await fn(p => toast(`${label}… ${Math.round(p * 100)}%`, 0)); toast(label + ' finished'); return r; } catch (e) { console.error(e); toast(label + ' failed: ' + e.message, 6000); } }
export const fmt = (v, u) => u === '%' ? Math.round(v * 100) + '%' : u === 'Hz' && v >= 1000 ? (v / 1000).toFixed(1) + ' kHz' : (Math.abs(v) >= 100 ? Math.round(v) : +v.toFixed(Math.abs(v) < 10 ? 1 : 0)) + (u ? ' ' + u : '');
export function knob({ name, min, max, def, unit, log, step, big }, val, on) {
  const to = v => log ? Math.log(v / min) / Math.log(max / min) : (v - min) / (max - min), from = n => { const v = log ? min * Math.pow(max / min, n) : min + n * (max - min); return step ? Math.round(v / step) * step : v; };
  let n = to(val); const b = h('b', { className: 'num' }), d = h('div', { className: 'd', tabIndex: 0, role: 'slider', 'aria-label': name });
  const show = () => { d.style.setProperty('--v', n); b.textContent = fmt(from(n), unit); d.setAttribute('aria-valuetext', b.textContent); d.setAttribute('aria-valuenow', from(n)); }; show();
  const set = v => { n = Math.max(0, Math.min(1, v)); show(); on(from(n)); eng.soft(); };
  d.onpointerdown = e => { eng.checkpoint(); d.setPointerCapture(e.pointerId); let y = e.clientY; d.onpointermove = m => { set(n + (y - m.clientY) / (m.shiftKey ? 900 : 180)); y = m.clientY; }; d.onpointerup = d.onpointercancel = () => { d.onpointermove = d.onpointerup = d.onpointercancel = null; eng.emit('touch'); }; };
  d.ondblclick = () => { eng.checkpoint(); set(to(def)); eng.emit('touch'); }; d.addEventListener('wheel', e => { e.preventDefault(); set(n - Math.sign(e.deltaY) * .03); eng.emit('touch'); }, { passive: false });
  d.onkeydown = e => { const s = { ArrowUp: .02, ArrowRight: .02, ArrowDown: -.02, ArrowLeft: -.02 }[e.key]; if (s) { e.preventDefault(); e.stopPropagation(); eng.checkpoint(); set(n + s); eng.emit('touch'); } };
  return h('div', { className: big ? 'knob giant' : 'knob', title: 'Drag up or down. Double-click to reset.' }, d, b, name);
}
export const slider = (a, on) => h('input', { type: 'range', step: .01, ...a, onpointerdown: () => eng.checkpoint(), oninput: e => { on(+e.target.value); eng.soft(); }, onchange: () => eng.emit('touch') });
export const pick = (opts, val, on, at = {}) => h('select', { ...at, onchange: e => { on(e.target.value); e.target.blur(); } }, opts.map(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; return h('option', { value: v, selected: String(v) === String(val) }, t); }));
export const btn = (t, on, at = {}) => h('button', { onclick: on, ...at }, t);
export function menu(x, y, items) {
  document.querySelectorAll('.menu').forEach(m => m.remove());
  const m = h('div', { className: 'menu' }, items.filter(Boolean).map(i => i === '-' ? h('hr') : i.head ? h('div', { className: 'hd' }, i.head) : h('button', { onclick: () => { m.remove(); i.do(); } }, i.t, i.k ? h('small', {}, i.k) : null)));
  document.body.append(m); m.style.left = Math.max(4, Math.min(x, innerWidth - m.offsetWidth - 6)) + 'px'; m.style.top = Math.max(4, Math.min(y, innerHeight - m.offsetHeight - 6)) + 'px';
  setTimeout(() => addEventListener('pointerdown', function f(e) { if (!m.contains(e.target)) m.remove(); removeEventListener('pointerdown', f, true); if (m.isConnected) addEventListener('pointerdown', f, true); }, true));
}
export function dialog(title, body, { ok, cancel = 'Cancel', onok, lock } = {}) {
  const d = h('dialog', {}, h('h2', {}, title), body, ok || cancel ? h('div', { className: 'end' }, cancel && btn(cancel, () => d.close()), ok && btn(ok, async () => { if (await onok?.() !== false) d.close(); }, { className: 'go' })) : null);
  d.onclose = () => d.remove(); if (lock) d.oncancel = e => e.preventDefault(); d.onkeydown = e => e.stopPropagation(); document.body.append(d); d.showModal(); return d;
}
export const ask = (title, name, val, at = {}) => new Promise(res => { const i = h('input', { type: 'number', value: val, ...at }); let r = null; const d = dialog(title, h('div', { className: 'f' }, name, i), { ok: 'Apply', onok: () => { r = i.type === 'text' ? i.value : +i.value; } }); i.addEventListener('keydown', e => { if (e.key === 'Enter') { r = i.type === 'text' ? i.value : +i.value; d.close(); } }); i.select(); d.addEventListener('close', () => res(r === null || Number.isNaN(r) ? null : r)); });
// One stored file in a .zip. The page host does not allow .wav or .embr downloads directly.
async function zip(blob, name) {
  const x = new Uint8Array(await blob.arrayBuffer()), n = new TextEncoder().encode(name), T = new Uint32Array(256).map((_, i) => { for (let k = 0; k < 8; k++) i = i & 1 ? 0xedb88320 ^ (i >>> 1) : i >>> 1; return i; }); let c = -1; for (let i = 0; i < x.length; i++) c = T[(c ^ x[i]) & 255] ^ (c >>> 8); c = ~c >>> 0;
  const d = new Date(), tm = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, dt = (d.getFullYear() - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate();
  const rec = (...f) => { const b = new DataView(new ArrayBuffer(f.reduce((s, q) => s + q[0], 0))); let o = 0; for (const [w, v] of f) { w === 2 ? b.setUint16(o, v, true) : b.setUint32(o, v, true); o += w; } return b.buffer; }, mid = [[2, 20], [2, 2048], [2, 0], [2, tm], [2, dt], [4, c], [4, x.length], [4, x.length], [2, n.length], [2, 0]];
  const cen = 46 + n.length; return new Blob([rec([4, 0x04034b50], ...mid), n, x, rec([4, 0x02014b50], [2, 20], ...mid, [2, 0], [2, 0], [2, 0], [4, 0], [4, 0]), n, rec([4, 0x06054b50], [2, 0], [2, 0], [2, 1], [2, 1], [4, cen], [4, 30 + n.length + x.length], [2, 0])], { type: 'application/zip' });
}
let dl = null; if (WEB && window.claude?.use) window.claude.use('downloads').then(d => dl = d).catch(() => { });
async function saveWeb(blob, name) {
  if (window.claude?.use) {
    if (!dl) { toast('Saving files does not work in this view. Open this page in Safari.', 6000); return false; }
    try { await dl.save({ filename: name.replace(/\.\w+$/, '') + '.zip', data: await zip(blob, name) }); return true; } catch (e) { if (e.code !== 'declined') toast('Could not save: ' + (e.message || e.code), 6000); return false; }
  }
  const f = new File([blob], name, { type: blob.type || 'application/octet-stream' });
  if (navigator.canShare?.({ files: [f] })) try { await navigator.share({ files: [f] }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  return null;
}
// The installed app hands the file over in pieces, then opens the iPhone's own share sheet.
async function saveApp(blob, name) {
  const to = window.webkit.messageHandlers.emberSave, N = 3 << 20; await to.postMessage({ do: 'start', name });
  for (let i = 0; i < blob.size; i += N) { const u = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(blob.slice(i, i + N)); }); await to.postMessage({ do: 'add', b64: u.slice(u.indexOf(',') + 1) }); }
  return !!await to.postMessage({ do: 'share' });
}
export async function saveFile(blob, name) {
  if (APP) try { return await saveApp(blob, name); } catch (e) { toast('Could not save: ' + (e.message || e), 6000); return false; }
  if (WEB) { const r = await saveWeb(blob, name); if (r !== null) return r; }
  if (window.showSaveFilePicker) try { const ext = '.' + name.split('.').pop(), f = await showSaveFilePicker({ suggestedName: name, types: [{ description: ext.slice(1).toUpperCase() + ' file', accept: { [ext === '.wav' ? 'audio/wav' : 'application/octet-stream']: [ext] } }] }), w = await f.createWritable(); await w.write(blob); await w.close(); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  const a = h('a', { href: URL.createObjectURL(blob), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); return true;
}
export const chooseFile = (accept, multiple) => new Promise(res => { const i = h('input', { type: 'file', accept: WEB && accept.startsWith('.embr') ? '' : accept, multiple, style: 'display:none', onchange: () => { i.remove(); res([...i.files]); } }); document.body.append(i); i.click(); });
