// Your own presets: save them, publish them with a poster, and share them as .embrfx files.
import { eng, uid } from './engine.js';
import { FX, RACKS, defaults } from './fx.js';
import { TUNE_MODES } from './dsp.js';
import { WEB, h, btn, toast, dialog, ask, saveFile, chooseFile } from './kit.js';

const PW = 800, PH = 1200, MAXFX = 40, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), text = (v, n) => typeof v === 'string' ? v.replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, n) : '';
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
export const ART = [['sunset', 'Neon sunset'], ['vinyl', 'Record'], ['galaxy', 'Galaxy'], ['mic', 'On stage'], ['ocean', 'Ocean'], ['lava', 'Lava'], ['city', 'City night'], ['bloom', 'Bloom'], ['pulse', 'Pulse'], ['dunes', 'Dunes'], ['tape', 'Cassette'], ['silk', 'Silk'], ['peaks', 'Mountains'], ['mint', 'Ripple'], ['paper', 'Paper cut'], ['rain', 'Rainy lights'], ['guitar', 'Guitar'], ['disco', 'Disco ball'], ['palms', 'Palm beach'], ['piano', 'Piano'], ['fire', 'Fire'], ['clouds', 'Clouds'], ['boombox', 'Boombox'], ['saturn', 'Saturn'], ['phones', 'Headphones'], ['reef', 'Jellyfish'], ['crown', 'Crown'], ['storm', 'Lightning'], ['robot', 'Robot'], ['drum', 'Drum kit'], ['radio', 'Old radio'], ['prism', 'Prism'], ['bedroom', 'Bedroom'], ['stadium', 'Stadium'], ['call', 'Telephone'], ['chapel', 'Stained glass']];
// The picture behind each preset that comes with Emberdeck.
const LOOKS = { 'Clean lead': 'mic', 'Airy pop': 'clouds', 'Rap upfront': 'boombox', 'Dark melodic': 'rain', Phone: 'call', 'Clean shimmer': 'guitar', Crunch: 'lava', 'High gain': 'storm', 'Dusty tape': 'tape', 'Wide space': 'galaxy', Underwater: 'reef', Punch: 'drum', Smash: 'fire', 'Radio-ready': 'pulse', 'Bedroom pop': 'bedroom', 'Trap star': 'saturn', 'Intimate whisper': 'silk', 'Stadium anthem': 'stadium', 'Soul gold': 'crown', 'Drill dark': 'city', 'Hook doubler': 'prism', 'Dream haze': 'peaks', 'Robot lead': 'robot', 'Midnight radio': 'radio', 'Gospel stack': 'chapel', 'Chopped hook': 'paper', 'Podcast voice': 'phones', 'Late night keys': 'piano', 'Cinematic piano': 'ocean', 'Rubber bass': 'mint', 'Festival synth': 'disco', 'Desert guitar': 'dunes', 'Dusty drums': 'vinyl' };
const HOME = new URL('art/', document.baseURI).href, artUrl = id => HOME + id + '.jpg', smallUrl = id => HOME + 's/' + id + '.jpg'; // the small copy is for lists

// ---------- what a preset is ----------
const TUNE = { strength: [0, 1], speed: [0, 200], mix: [0, 1], harm: [0, 1], amt: [0, 1], human: [0, 1], vib: [0, 1], shift: [-12, 12], fine: [-50, 50] };
// Files come from other people, so only settings that exist are read, and every number is kept in its range.
function cleanFx(list) {
  const out = []; let missed = 0;
  for (const q of (Array.isArray(list) ? list : []).slice(0, MAXFX)) {
    if (!Array.isArray(q) || typeof q[0] !== 'string' || !Object.hasOwn(FX, q[0])) { missed++; continue; }
    const p = defaults(q[0]), s = q[1] && typeof q[1] === 'object' ? q[1] : {};
    for (const d of FX[q[0]].params) {
      if (!Object.hasOwn(s, d.k)) continue; const v = s[d.k];
      if (d.opts) { if (d.opts.some(o => (Array.isArray(o) ? o[0] : o) === v)) p[d.k] = v; } else if (typeof v === 'number' && Number.isFinite(v)) p[d.k] = clamp(v, d.min, d.max);
    }
    out.push([q[0], p, q[2] !== false]);
  }
  return { fx: out, missed };
}
function cleanTune(u) {
  if (!u || typeof u !== 'object') return null; const o = { mode: typeof u.mode === 'string' && Object.hasOwn(TUNE_MODES, u.mode) ? u.mode : 'Classic' };
  for (const k in TUNE) if (typeof u[k] === 'number' && Number.isFinite(u[k])) o[k] = clamp(u[k], ...TUNE[k]); return o;
}
const same = (a, b) => JSON.stringify([a.fx, a.tune || null]) === JSON.stringify([b.fx, b.tune || null]);
export const fromTrack = t => ({ fx: cleanFx(t.fx.map(f => [f.type, f.p, f.on])).fx, tune: t.type === 'audio' && t.tune.on ? cleanTune(t.tune) : null });
const built = () => Object.values(RACKS).flatMap(g => Object.values(g)).map(l => JSON.stringify(cleanFx(l).fx)); let builtin;
// True when this sound is yours, not one of the presets that come with Emberdeck.
export function isCustom(t) { const q = fromTrack(t); return !!q.tune || (q.fx.length > 0 && !(builtin ||= built()).includes(JSON.stringify(q.fx))); }
export function applyPreset(id, q) {
  const t = eng.track(id); if (!t) return toast('Add a track first'); const voice = q.tune && t.type === 'audio';
  eng.edit(() => {
    t.fx = q.fx.map(([type, p, on]) => ({ id: uid(), type, on: on !== false, p: { ...p } })); if (t.preset?.tune) t.tune.on = false; // autotune that the last preset had turned on
    t.preset = { name: q.name, tune: !!voice && !t.tune.on }; if (voice) Object.assign(t.tune, q.tune, { on: true });
  });
  toast(q.tune && !voice ? `${q.name} is on. Its autotune only works on voice tracks.` : `${q.name} is on ${t.name}`, 3500);
}
const hasPreset = t => !!t && (t.fx.some(f => !f.ai) || !!(t.preset?.tune && t.tune.on));
export function removePreset(id) { const t = eng.track(id); if (!hasPreset(t)) return; eng.edit(() => { t.fx = t.fx.filter(f => f.ai); if (t.preset?.tune) t.tune.on = false; delete t.preset; }); toast('Preset removed. Undo brings it back.', 3500); }

// ---------- keeping them on this device ----------
let dbp; const db = () => dbp ||= new Promise((ok, no) => { const q = indexedDB.open('emberdeck-presets', 1); q.onupgradeneeded = () => q.result.createObjectStore('presets', { keyPath: 'id' }); q.onsuccess = () => ok(q.result); q.onerror = () => { dbp = null; no(q.error); }; });
const tx = async (mode, fn) => { const d = await db(); return new Promise((ok, no) => { const t = d.transaction('presets', mode), r = fn(t.objectStore('presets')); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error || new Error('no space left')); }); };
export const put = q => tx('readwrite', s => s.put(q)), remove = id => tx('readwrite', s => s.delete(id));
export async function listPresets() {
  const old = localStorage.getItem('emberdeck-racks'); // presets saved before posters existed move over once
  if (old) try {
    const m = JSON.parse(old); let at = Date.now();
    for (const n in m) { const { fx } = cleanFx(m[n]); if (fx.length) await put({ id: 'old-' + n, name: text(n, 40) || 'My preset', by: '', about: '', fx, tune: null, poster: null, at: at-- }); }
    localStorage.setItem('emberdeck-racks-old', old); localStorage.removeItem('emberdeck-racks');
  } catch (e) { console.warn('Old presets:', e); }
  return (await tx('readonly', s => s.getAll())).sort((a, b) => b.at - a.at);
}

// ---------- .embrfx files ----------
const pack = q => new Blob([JSON.stringify({ format: 'embrfx', v: 1, name: q.name, by: q.by, about: q.about, fx: q.fx, tune: q.tune, poster: q.poster })], { type: 'application/octet-stream' });
export async function unpack(file) {
  if (file.size > 12e6) throw new Error('This file is too big to be a preset'); let j; try { j = JSON.parse(await file.text()); } catch { throw new Error('This is not an Emberdeck preset'); }
  if (!j || j.format !== 'embrfx') throw new Error('This is not an Emberdeck preset'); const { fx, missed } = cleanFx(j.fx), tune = cleanTune(j.tune);
  if (!fx.length && !tune) throw new Error(missed ? 'This preset needs a newer Emberdeck' : 'This preset is empty'); let poster = null;
  if (typeof j.poster === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(j.poster)) try { poster = await redraw(await (await fetch(j.poster)).blob(), PW); } catch { } // drawn again, so only the picture itself is kept
  return { q: { id: uid(), name: text(j.name, 40) || 'Preset', by: text(j.by, 40), about: text(j.about, 140), fx, tune, poster, at: Date.now() }, missed };
}
const exportPreset = async q => { const ok = await saveFile(pack(q), (q.name.replace(/[\\/:*?"<>|]/g, '').trim() || 'preset') + '.embrfx'); if (ok) toast('Saved ' + q.name + '.embrfx'); return ok; };

// ---------- pictures ----------
const canvas = (w, hh) => Object.assign(document.createElement('canvas'), { width: w, height: hh });
const toUrl = c => new Promise((ok, no) => c.toBlob(b => { if (!b) return no(new Error('no picture')); const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(b); }, 'image/jpeg', .86)); // squeezed on another thread
const loadImg = async src => { const i = new Image(); i.src = src; await i.decode(); return i; };
async function redraw(blob, max) {
  let b, url; try { b = await createImageBitmap(blob); } catch { url = URL.createObjectURL(blob); try { b = await loadImg(url); } catch { throw new Error('This picture could not be opened. Try a JPG or PNG.'); } finally { URL.revokeObjectURL(url); } }
  const w = b.naturalWidth || b.width, hh = b.naturalHeight || b.height, k = Math.min(1, max / Math.min(w, hh), 4 * max / Math.max(w, hh)), c = canvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(hh * k))), x = c.getContext('2d');
  x.fillStyle = '#111'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height); b.close?.(); return toUrl(c);
}
// Same sums as the browser's own brightness and hue-rotate, because Safari cannot draw with filters.
function tint(d, light, hue) {
  const a = hue * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), m = [.213 + c * .787 - s * .213, .715 - c * .715 - s * .715, .072 - c * .072 + s * .928, .213 - c * .213 + s * .143, .715 + c * .285 + s * .14, .072 - c * .072 - s * .283, .213 - c * .213 - s * .787, .715 - c * .715 + s * .715, .072 + c * .928 + s * .072];
  for (let i = 0; i < d.length; i += 4) { const r = Math.min(255, d[i] * light), g = Math.min(255, d[i + 1] * light), b = Math.min(255, d[i + 2] * light); d[i] = r * m[0] + g * m[1] + b * m[2]; d[i + 1] = r * m[3] + g * m[4] + b * m[5]; d[i + 2] = r * m[6] + g * m[7] + b * m[8]; }
}
// Where the picture sits in the 2:3 frame, as parts of the frame. It always covers all of it.
function place(w, hh, look) { const k = Math.max(2 / w, 3 / hh) * look.zoom, a = w * k / 2, b = hh * k / 3; return { w: a, h: b, x: (1 - a) / 2 + look.x * (a - 1) / 2, y: (1 - b) / 2 + look.y * (b - 1) / 2 }; }
async function bake(src, look) {
  const i = await loadImg(src), c = canvas(PW, PH), x = c.getContext('2d', { willReadFrequently: true }), q = place(i.naturalWidth, i.naturalHeight, look); x.imageSmoothingQuality = 'high'; x.drawImage(i, q.x * PW, q.y * PH, q.w * PW, q.h * PH);
  if (Math.abs(look.light - 1) > .005 || look.hue) { const d = x.getImageData(0, 0, PW, PH); tint(d.data, look.light, look.hue); x.putImageData(d, 0, 0); } return toUrl(c);
}
const chips = q => [q.tune && 'Autotune', ...q.fx.map(([k]) => FX[k].name)].filter(Boolean);
function caption(q, max = 3) {
  const l = chips(q), n = h('b', {}, q.name), by = h('span', {}, q.by ? 'by ' + q.by : '');
  return { n, by, el: h('div', { className: 'cap' }, h('small', {}, 'EMBERDECK PRESET'), n, by, h('div', { className: 'tags' }, l.slice(0, max).map(x => h('i', {}, x)), l.length > max ? h('i', {}, '+' + (l.length - max)) : null)) };
}
const hueOf = s => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);
const poster = (q, max) => h('div', { className: 'poster', style: `--hue:${hueOf(q.name)}` }, q.poster ? h('img', { src: q.poster, alt: '', decoding: 'async', draggable: false }) : null, caption(q, max).el);
const LOGO = '<svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="#2a2026"/><path d="M7 20v-6M13 25V9M19 21V6M25 18v-4" stroke="#ff9b54" stroke-width="3.4" stroke-linecap="round"/></svg>';
function builtPoster(q) { const l = chips(q), logo = h('div', { className: 'mark' }); logo.innerHTML = LOGO; return h('div', { className: 'poster built' }, h('img', { loading: 'lazy', decoding: 'async', draggable: false, alt: '', src: smallUrl(LOOKS[q.name] || 'sunset') }), h('div', { className: 'mid' }, logo, h('b', {}, q.name), h('small', {}, q.group)), h('div', { className: 'tags' }, l.slice(0, 1).map(x => h('i', {}, x)), l.length > 1 ? h('i', {}, '+' + (l.length - 1)) : null)); }
const tilt = (box, el) => {
  if (calm || matchMedia('(hover:none)').matches) return;
  box.addEventListener('pointermove', e => { if (e.buttons) return; const r = box.getBoundingClientRect(); el.style.transform = `rotateY(${((e.clientX - r.left) / r.width - .5) * 16}deg) rotateX(${((e.clientY - r.top) / r.height - .5) * -12}deg)`; });
  box.addEventListener('pointerleave', () => el.style.transform = '');
};

// ---------- the sliding row of stock pictures ----------
function carousel(on, start = 0) {
  const N = ART.length, row = h('div', { className: 'flow', tabIndex: 0, role: 'listbox', 'aria-label': 'Stock pictures' }), name = h('b', { 'aria-live': 'polite' }), cards = ART.map(([id, n]) => h('div', { className: 'fc', role: 'option', 'aria-label': n }, h('img', { src: smallUrl(id), alt: '', decoding: 'async', draggable: false })));
  let pos = start, to = start, raf = 0, picked = -1, last = 0, grab = null, wheel = 0, sliding = false;
  const bar = h('input', { type: 'range', min: 0, max: N - 1, step: .01, value: start, 'aria-label': 'Slide through the pictures', oninput: e => { sliding = true; to = +e.target.value; go(); }, onchange: () => { sliding = false; to = Math.round(to); go(); } }); row.append(...cards);
  const draw = () => cards.forEach((c, i) => {
    const d = i - pos, a = Math.abs(d); if (a > 4.6) { if (c.style.visibility !== 'hidden') c.style.visibility = 'hidden'; return; }
    const s = Math.sign(d), k = Math.min(1, a), more = Math.max(0, a - 1); c.style.visibility = ''; c.style.transform = `translateX(${s * (k * 74 + more * 46)}%) translateZ(${-k * 90 - more * 40}px) rotateY(${-s * k * 38}deg)`; c.style.zIndex = 50 - Math.round(a * 8); c.style.opacity = a > 3.6 ? Math.max(0, 4.6 - a) : 1;
  });
  // Runs only while something moves.
  const step = t => {
    raf = 0; const dt = Math.min(50, t - last || 16); last = t; pos += (to - pos) * (calm ? 1 : 1 - Math.exp(-dt / 85)); if (Math.abs(to - pos) < .002) pos = to; draw(); if (!sliding) bar.value = pos;
    const i = clamp(Math.round(to), 0, N - 1); if (i !== picked) { cards[picked]?.classList.remove('on'); cards[picked]?.setAttribute('aria-selected', 'false'); picked = i; cards[i].classList.add('on'); cards[i].setAttribute('aria-selected', 'true'); name.textContent = ART[i][1]; }
    if (pos !== to) raf = requestAnimationFrame(step); else if (!grab && !sliding && Number.isInteger(to)) on(artUrl(ART[to][0]), to);
  };
  const go = () => { to = clamp(to, 0, N - 1); if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); } }, by = d => { to = Math.round(to) + d; go(); };
  row.onpointerdown = e => { row.setPointerCapture(e.pointerId); grab = { x: e.clientX, p: pos, far: 0, v: 0, l: e.clientX, t: e.timeStamp }; };
  row.onpointermove = e => { if (!grab) return; const w = cards[0].offsetWidth * .62, dx = e.clientX - grab.x; grab.far = Math.max(grab.far, Math.abs(dx)); grab.v = (e.clientX - grab.l) / Math.max(1, e.timeStamp - grab.t); grab.l = e.clientX; grab.t = e.timeStamp; if (grab.far > 5) { to = grab.p - dx / w; go(); } };
  row.onpointerup = e => {
    if (!grab) return; const g = grab; grab = null;
    if (g.far <= 5) { const r = row.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, w = cards[0].offsetWidth; to = Math.round(pos) + (Math.abs(x) < w * .5 ? 0 : Math.sign(x) * (1 + Math.floor((Math.abs(x) - w * .5) / (w * .46)))); } else to = Math.round(to - clamp(g.v * 1.6, -2, 2)); go();
  };
  row.onpointercancel = () => { grab = null; to = Math.round(to); go(); };
  row.addEventListener('wheel', e => { e.preventDefault(); wheel += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; if (Math.abs(wheel) > 40) { by(Math.sign(wheel)); wheel = 0; } }, { passive: false });
  row.onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); by(d); } };
  draw(); go();
  return { el: h('div', { className: 'stock' }, h('div', { className: 'flowbox' }, btn('‹', () => by(-1), { className: 'arrow', 'aria-label': 'Previous picture' }), row, btn('›', () => by(1), { className: 'arrow', 'aria-label': 'Next picture' })), h('div', { className: 'under' }, name, bar)), end: () => cancelAnimationFrame(raf) };
}

// ---------- windows ----------
function shell(label, cls = '') { const body = h('div', { className: 'pub ' + cls }), d = dialog('', body, { cancel: null }); d.classList.add('pubdlg'); d.querySelector('h2').remove(); d.setAttribute('aria-label', label); return { d, body }; }
const head = (title, sub, close, extra) => h('header', {}, h('div', { className: 'grow' }, h('h2', {}, title), h('p', { className: 'dim' }, sub)), extra, btn('✕', close, { className: 'flat x', 'aria-label': 'Close' }));

// src: { fx, tune }. old: a preset you made before, to change it.
export function publishDialog(src, old) {
  const { d, body } = shell('Publish preset'), q = { id: old?.id || uid(), name: old?.name || '', by: old?.by ?? (localStorage.getItem('emberdeck-by') || ''), about: old?.about || '', fx: src.fx, tune: src.tune, poster: null, at: Date.now() }, look = { zoom: 1, x: 0, y: 0, light: 1, hue: 0 }, tune = q.tune;
  let pic = null, stock = null, own = old?.poster || null, busy = false, turn = 0, at = Math.floor(Math.random() * ART.length), tab = own ? 'own' : 'stock', hold = null;
  const imgs = h('div', { className: 'imgs' }), cap = caption({ ...q, name: q.name || 'Name your preset' }), art = h('div', { className: 'poster live' }, imgs, cap.el), stage = h('div', { className: 'stage' }, h('div', { className: 'orb1' }), h('div', { className: 'orb2' }), art); tilt(stage, art);
  const paint = () => {
    const i = imgs.lastElementChild; if (!i || !i.naturalWidth) return; const p = place(i.naturalWidth, i.naturalHeight, look);
    i.style.width = p.w * 100 + '%'; i.style.height = p.h * 100 + '%'; i.style.left = p.x * 100 + '%'; i.style.top = p.y * 100 + '%'; i.style.filter = look.light !== 1 || look.hue ? `brightness(${look.light}) hue-rotate(${look.hue}deg)` : '';
  };
  const sliders = {}, reset = () => { Object.assign(look, { zoom: 1, x: 0, y: 0, light: 1, hue: 0 }); for (const k in sliders) sliders[k].value = look[k]; };
  const show = async src => {
    const me = ++turn; if (src === pic) return; const i = h('img', { alt: '', draggable: false }); i.src = src; try { await i.decode(); } catch { return; } if (me !== turn || !d.open) return;
    pic = src; reset(); imgs.append(i); paint(); i.getBoundingClientRect(); i.classList.add('in'); setTimeout(() => { while (imgs.firstElementChild !== i && i.isConnected) imgs.firstElementChild.remove(); }, 380);
  };
  art.onpointerdown = e => { if (!pic) return; art.setPointerCapture(e.pointerId); art.style.transform = ''; hold = { x: e.clientX, y: e.clientY, a: look.x, b: look.y }; };
  art.onpointermove = e => {
    if (!hold) return; const i = imgs.lastElementChild, p = place(i.naturalWidth, i.naturalHeight, look), r = art.getBoundingClientRect();
    if (p.w > 1.001) look.x = clamp(hold.a + (e.clientX - hold.x) / r.width / ((p.w - 1) / 2), -1, 1); if (p.h > 1.001) look.y = clamp(hold.b + (e.clientY - hold.y) / r.height / ((p.h - 1) / 2), -1, 1); paint();
  }; art.onpointerup = art.onpointercancel = () => { hold = null; };
  const mk = (k, n, min, max, step) => h('label', {}, h('span', {}, n), sliders[k] = h('input', { type: 'range', min, max, step, value: look[k], 'aria-label': n, className: k, oninput: e => { look[k] = +e.target.value; paint(); } })), adjust = h('div', { className: 'adjust' }, mk('zoom', 'Zoom', 1, 3, .01), mk('light', 'Light', .4, 1.6, .01), mk('hue', 'Color', -180, 180, 1));
  const err = h('p', { className: 'bad', role: 'alert' }), name = h('input', { type: 'text', maxLength: 40, placeholder: 'For example: Midnight vocals', value: q.name, 'aria-label': 'Preset name', oninput: e => { q.name = text(e.target.value, 40); cap.n.textContent = q.name || 'Name your preset'; err.textContent = ''; name.classList.remove('need'); } });
  const by = h('input', { type: 'text', maxLength: 40, placeholder: 'Optional', value: q.by, 'aria-label': 'Your artist name', oninput: e => { q.by = text(e.target.value, 40); cap.by.textContent = q.by ? 'by ' + q.by : ''; } }), about = h('input', { type: 'text', maxLength: 140, placeholder: 'Optional', value: q.about, 'aria-label': 'What it is good for', oninput: e => { q.about = text(e.target.value, 140); } });
  const spot = h('div', { className: 'spot' }), tabs = h('div', { className: 'seg', role: 'tablist' });
  const take = async f => { if (!f) return; if (f.size > 40e6) return toast('This picture is too big. Pick one under 40 MB.', 4000); toast('Opening your picture…', 0); try { own = await redraw(f, PW); toast('Drag the poster to move your picture'); if (d.open) { tab = 'own'; side(); } } catch (e) { toast(e.message, 5000); } }, choose = async () => take((await chooseFile('image/*'))[0]);
  function side() {
    tabs.replaceChildren(...[['stock', 'Stock pictures'], ['own', 'Your photo']].map(([k, n]) => btn(n, () => { if (tab !== k) { tab = k; side(); } }, { role: 'tab', 'aria-selected': String(tab === k), className: tab === k ? 'on' : '' }))); stock?.end(); stock = null;
    if (tab === 'stock') { stock = carousel((src, i) => { at = i; if (tab === 'stock') show(src); }, at); spot.replaceChildren(stock.el); return; }
    spot.replaceChildren(h('button', { className: 'drop', onclick: choose }, own ? h('img', { src: own, alt: '' }) : h('div', { className: 'plus' }, '+'), h('div', {}, h('b', {}, own ? 'Choose another photo' : 'Upload a photo'), h('span', { className: 'dim' }, WEB ? 'It is cut to poster shape. Drag the poster to move it.' : 'Or drop one here. It is cut to poster shape, and you can drag the poster to move it.')))); if (own) show(own);
  }
  d.addEventListener('dragover', e => e.preventDefault()); d.addEventListener('drop', e => { e.preventDefault(); take([...e.dataTransfer.files].find(f => f.type.startsWith('image/'))); });
  const finish = async share => {
    if (busy) return; if (!q.name) { err.textContent = 'Give your preset a name first.'; name.classList.remove('need'); name.getBoundingClientRect(); name.classList.add('need'); name.focus(); return; } busy = true; localStorage.setItem('emberdeck-by', q.by);
    try { q.poster = pic ? await bake(pic, look) : null; await put(q); } catch (e) { busy = false; err.textContent = 'Could not save it: ' + e.message; return; } stock?.end(); if (!d.open) return; if (share) done(); else { d.close(); toast('Saved to My presets'); }
  };
  function done() {
    const bits = calm ? null : h('div', { className: 'burst', 'aria-hidden': 'true' }, h('s'), h('s'), Array.from({ length: 26 }, (_, i) => h('i', { style: `--a:${i * 13.85}deg;--r:${150 + (i * 53 % 110)}px;--d:${(i * 37 % 20) / 100}s;--q:${['#ff9b54', '#ec5fa8', '#ffd05c', '#5cc8b8', '#9264f5'][i % 5]}` })));
    body.classList.add('doneview'); body.replaceChildren(h('div', { className: 'party' }, bits, h('div', { className: 'reveal' }, poster(q, 3))), h('div', { className: 'after' }, h('h2', {}, 'Published!'), h('p', { className: 'dim' }, h('b', {}, q.name), ' is in My presets on this device. Save the .embrfx file and send it to anyone who has Emberdeck.'), h('div', { className: 'row wrap' }, btn('Export .embrfx', () => exportPreset(q), { className: 'go lg' }), btn('Done', () => d.close(), { className: 'lg' }))));
  }
  body.append(head(old ? 'Edit your preset' : 'Publish your preset', 'Give it a name and a poster.', () => d.close()), h('div', { className: 'two' }, h('div', { className: 'left' }, stage, h('small', { className: 'dim' }, 'Drag the poster to move the picture')), h('div', { className: 'right' },
    h('label', { className: 'fld' }, h('span', {}, 'Name'), name), h('div', { className: 'pair' }, h('label', { className: 'fld' }, h('span', {}, 'Artist'), by), h('label', { className: 'fld' }, h('span', {}, 'Good for'), about)),
    tune ? h('label', { className: 'row' }, h('input', { type: 'checkbox', checked: true, onchange: e => { if (!e.target.checked && !q.fx.length) { e.target.checked = true; toast('This preset is only autotune, so it has to stay on'); return; } q.tune = e.target.checked ? tune : null; cap.el.querySelector('.tags').replaceWith(caption(q).el.querySelector('.tags')); } }), 'Include my autotune settings') : null,
    h('div', {}, tabs, spot), adjust, err)), h('footer', {}, h('span', { className: 'grow' }), btn(old ? 'Save changes' : 'Just save', () => finish(false), { className: 'lg' }), btn('Publish', () => finish(true), { className: 'go lg' })));
  d.addEventListener('close', () => { stock?.end(); turn++; }); side(); if (!WEB) name.focus(); return d;
}

// One preset, big. fresh: it just came out of a file and is not saved yet.
function detail(body, d, q, trackId, back, fresh, missed) {
  const t = eng.track(trackId), art = poster(q, 4), stage = h('div', { className: 'stage' }, h('div', { className: 'orb1' }), h('div', { className: 'orb2' }), art); tilt(stage, art); let sure = false;
  const keep = async () => { if (!fresh) return true; try { if (!(await listPresets()).some(x => x.name === q.name && same(x, q))) await put(q); fresh = false; return true; } catch (e) { toast('Could not save it: ' + e.message, 5000); return false; } };
  const del = btn('Delete', async () => { if (!sure) { sure = true; del.textContent = 'Tap again to delete'; del.classList.add('danger'); return; } try { await remove(q.id); toast(q.name + ' deleted'); back(); } catch (e) { toast('Could not delete it: ' + e.message, 5000); } });
  body.className = 'pub one'; body.replaceChildren(head(fresh ? 'New preset' : 'Preset', fresh ? 'From your file' : 'Saved on this device', () => d.close(), back ? btn('‹ Back', back, { className: 'flat' }) : null), h('div', { className: 'two' }, h('div', { className: 'left' }, stage), h('div', { className: 'right info' }, h('h3', {}, q.name), q.by ? h('p', { className: 'dim' }, 'by ' + q.by) : null, q.about ? h('p', {}, q.about) : null, h('div', { className: 'tags lg' }, chips(q).map(x => h('i', {}, x))), missed ? h('p', { className: 'bad' }, missed === 1 ? '1 effect in it needs a newer Emberdeck and is left out.' : missed + ' effects in it need a newer Emberdeck and are left out.') : null,
    h('div', { className: 'acts' }, t ? btn('Use on ' + t.name, async () => { await keep(); applyPreset(trackId, q); d.close(); }, { className: 'go lg' }) : null, fresh ? btn('Save to My presets', async () => { if (await keep()) { toast('Saved to My presets'); d.close(); } }, { className: 'lg' }) : btn('Export .embrfx', () => exportPreset(q), { className: 'lg' }), fresh ? null : h('div', { className: 'row' }, btn('Edit', () => { d.close(); publishDialog({ fx: q.fx, tune: q.tune }, q); }), del)))));
}
let lastTab = 'All';
// All presets as posters: pick one, then Use preset. Remove preset takes it off the track again.
export async function presetBrowser(trackId) {
  const { d, body } = shell('Presets', 'browse'), GROUPS = Object.keys(RACKS), stock = GROUPS.flatMap(g => Object.entries(RACKS[g]).map(([name, l]) => ({ id: 'in:' + g + name, name, group: g, fx: cleanFx(l).fx, tune: null }))); let mine = [], sel = null, find = '', cards = new Map(), turn = 0;
  const T = () => eng.track(trackId), on = () => { const t = T(); if (!hasPreset(t)) return null; const now = JSON.stringify(fromTrack(t).fx), l = [...mine, ...stock].filter(q => JSON.stringify(q.fx) === now); return l.find(q => q.name === t.preset?.name) || l[0] || null; };
  const grid = h('div', { className: 'shelfgrid', role: 'group', 'aria-label': 'Presets' }), tabs = h('div', { className: 'chips' }), what = h('div', { className: 'grow what' }), use = btn('Use preset', () => { if (sel) { applyPreset(trackId, sel); d.close(); } }, { className: 'go lg use' }), more = btn('Details', () => detail(body, d, sel, trackId, open), { className: 'lg', title: 'Export, edit or delete it' }), rm = btn('Remove preset', () => { removePreset(trackId); mark(); }, { className: 'lg rm', title: 'Takes the preset off this track' });
  const mark = () => {
    const now = on(); for (const [id, c] of cards) { c.classList.toggle('sel', id === sel?.id); c.setAttribute('aria-pressed', String(id === sel?.id)); c.classList.toggle('now', id === now?.id); }
    use.disabled = !sel || !T(); more.hidden = !sel || sel.id.startsWith('in:'); rm.disabled = !hasPreset(T()); what.replaceChildren(...(sel ? [h('b', {}, sel.name), h('small', { className: 'dim' }, chips(sel).join(', '))] : [h('span', { className: 'dim' }, 'Pick a preset')]));
  };
  const show = () => {
    const s = find.toLowerCase(), hit = q => !s || (q.name + ' ' + (q.group || 'my presets') + ' ' + (q.by || '') + ' ' + chips(q).join(' ')).toLowerCase().includes(s), l = [...(lastTab === 'All' || lastTab === 'My presets' ? mine : []), ...stock.filter(q => lastTab === 'All' || q.group === lastTab)].filter(hit);
    tabs.replaceChildren(...['All', 'My presets', ...GROUPS].map(g => btn(g, () => { lastTab = g; show(); }, { className: lastTab === g ? 'on' : '' }))); cards = new Map(l.map((q, i) => [q.id, h('button', { className: i < 10 ? 'in' : '', style: `--i:${i}`, 'aria-label': q.name, onclick: () => { sel = q; mark(); }, ondblclick: () => use.click() })])); const jobs = l.map(q => [cards.get(q.id), q]), run = ++turn;
    (function some() { if (run !== turn || !d.open) return; const t0 = performance.now(); do { const [c, q] = jobs.shift() || []; if (c) c.append(q.group ? builtPoster(q) : poster(q, 2)); } while (jobs.length && performance.now() - t0 < 5); if (jobs.length) requestAnimationFrame(some); })();
    grid.replaceChildren(...(l.length ? cards.values() : [h('p', { className: 'dim empty' }, s ? 'Nothing found. Try another word.' : 'Nothing here yet. Change some effects or autotune on a track, then choose Publish mine.')])); grid.scrollTop = 0; mark();
  };
  const search = h('input', { type: 'search', placeholder: 'Search presets', 'aria-label': 'Search presets', oninput: e => { find = e.target.value.trim(); if (find) lastTab = 'All'; show(); } });
  async function open() {
    try { mine = await listPresets(); } catch (e) { mine = []; toast('Could not open your presets: ' + e.message, 5000); } if (!d.open) return; const t = T(); sel = [...mine, ...stock].find(q => q.id === sel?.id) || on(); body.className = 'pub browse';
    const up = btn('Upload Preset', async () => { const [f] = await chooseFile('.embrfx'); if (f) try { const { q, missed } = await unpack(f); if (d.open) detail(body, d, q, trackId, open, true, missed); } catch (e) { toast(e.message, 5000); } });
    const pub = t && isCustom(t) ? [btn('Publish mine', () => { d.close(); publishDialog(fromTrack(T())); }, { className: 'go' }), btn('Quick save', async () => { const n = await ask('Save preset', 'Name', 'My preset', { type: 'text', maxLength: 40 }); if (n && T()) try { await quickSave(T(), n); if (d.open) { lastTab = 'My presets'; open(); } } catch (e) { toast('Could not save it: ' + e.message, 5000); } })] : [];
    body.replaceChildren(head('Presets', t ? 'For ' + t.name : 'Add a track first', () => d.close()), h('div', { className: 'tools' }, search, ...pub, up), tabs, grid, h('footer', {}, rm, what, more, use)); show(); if (sel) cards.get(sel.id)?.scrollIntoView({ block: 'nearest' });
  }
  await open(); return d;
}
// Shows what is in a .embrfx file before anything changes in your song.
export async function openPreset(f, trackId) { try { const { q, missed } = await unpack(f), { d, body } = shell('New preset'); detail(body, d, q, trackId, null, true, missed); return true; } catch (e) { toast(`Could not open ${f.name}: ${e.message}`, 5000); return false; } }
export async function uploadPreset(trackId) { const [f] = await chooseFile('.embrfx'); if (f) await openPreset(f, trackId); }
export async function quickSave(t, name) { const n = text(name, 40); if (!n) return; await put({ id: uid(), name: n, by: localStorage.getItem('emberdeck-by') || '', about: '', ...fromTrack(t), poster: null, at: Date.now() }); toast('Saved to My presets'); }
