// The instrument menu: tap a card to hear it, try it on the small keyboard, then press Use.
import { eng, newTrack } from './engine.js';
import { WEB, h, btn, dialog, toast } from './kit.js';
import { INSTRUMENTS, KITS, PADS } from './sounds.js';
import { load, PHRASES, BEAT, CREDITS } from './instruments.js';
import { picture } from './pics.js';

const ORDER = ['Keys', 'Guitars', 'Bass', 'Strings', 'Brass', 'Woodwinds', 'Mallets', 'World', 'Voices', 'Pads', 'Leads'];
const EMPTY = { cat: 'Drums', pic: 'pads', about: 'Load your own sounds' };
const info = (drum, n) => drum ? n === 'Empty pads' ? EMPTY : { cat: 'Drums', pic: /percussion|hand/i.test(n) ? 'hands' : 'kit', about: { 'Studio kit': 'Clean and simple', 'Boom kit': 'Deep 808 style kick', 'Club kit': 'Punchy, for dance', 'Dusty kit': 'Old, dirty and warm', 'Tiny kit': 'Small toy sounds' }[n], ...KITS[n] } : INSTRUMENTS[n] || INSTRUMENTS['Soft piano'];
const tag = I => I === EMPTY ? null : h('em', {}, I.real ? 'Real' : 'Synth');
let last = { kind: 'All', cat: 'All' };

export function soundPicker(track, use) {
  const drum = track.type === 'drum', names = drum ? [...Object.keys(KITS).sort((a, b) => !!KITS[b].real - !!KITS[a].real), 'Empty pads'] : Object.keys(INSTRUMENTS).sort((a, b) => !!INSTRUMENTS[b].real - !!INSTRUMENTS[a].real);
  const tmp = { ...newTrack(track.type, 0, { inst: track.inst, kit: track.kit }), color: track.color }, key = drum ? 'kit' : 'inst', q = h('input', { type: 'search', placeholder: drum ? 'Search drum kits' : `Search ${names.length} instruments`, 'aria-label': 'Search instruments' }), seg = h('div', { className: 'seg' }), chips = h('div', { className: 'chips' }), grid = h('div', { className: 'insgrid' }), foot = h('div', { className: 'insfoot' });
  let sel = names.includes(track[key]) ? track[key] : names[0], notes = [], run = 0, endT, st = drum ? { kind: 'All', cat: 'All' } : last; const cards = new Map(), held = new Map();
  const quiet = () => { run++; clearTimeout(endT); notes.forEach(n => n?.kill()); notes = []; for (const c of cards.values()) c.classList.remove('play', 'wait'); };
  // A spare track carries the preview, so mute, volume and effects of your own track do not get in the way.
  const wire = n => { tmp[key] = n; tmp.solo = eng.p.tracks.some(t => t.solo); eng.g.sync({ ...eng.p, tracks: [...eng.p.tracks, tmp] }); };
  async function get(n) { const f = info(drum, n).real; await Promise.all([eng.wake(), f && load(f)]); }
  async function listen(n) {
    quiet(); const me = run, c = cards.get(n), I = info(drum, n); pickOne(n); if (I === EMPTY) return; c?.classList.add('wait');
    try { await get(n); } catch { if (me === run) { quiet(); toast('Could not load this sound. Check your internet connection.', 4000); } return; }
    if (me !== run || !d.isConnected) return; c?.classList.replace('wait', 'play'); wire(n); const t0 = eng.ctx.currentTime + .04; let end = 0;
    if (drum) for (const [b, p, v] of BEAT) { notes.push(eng.g.hit(tmp, p, v, t0 + b * .95)); end = b + 1; } else for (const [a, s, l, v] of PHRASES[I.play]) { notes.push(eng.g.hit(tmp, I.home + s, v, t0 + a, l)); end = Math.max(end, a + l); }
    endT = setTimeout(() => c?.classList.remove('play'), end * 1000 + 250);
  }
  const press = async (p, k) => { const o = {}; held.set(k, o); const n = sel; try { await get(n); } catch { return; } if (held.get(k) !== o || n !== sel) return; wire(n); o.h = eng.g.hit(tmp, p, .8, eng.ctx.currentTime, null); notes.push(o.h); }, lift = k => { const o = held.get(k); held.delete(k); if (o?.h && !drum) o.h.off(eng.ctx.currentTime); };
  function piano(home) {
    const a = Math.round((home - 3) / 12) * 12, pn = h('div', { className: 'piano', 'aria-label': 'Try it' }), n = WEB && innerWidth < 700 ? 12 : 24; for (let m = a; m <= a + n; m++) pn.append(h('div', { className: [1, 3, 6, 8, 10].includes(m % 12) ? 'b' : 'w', 'data-m': m }));
    const at = new Map(), off = e => { const k = at.get(e.pointerId); if (!k) return; k.classList.remove('dn'); at.delete(e.pointerId); lift(e.pointerId); }, on = e => { const k = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.insfoot [data-m]') || null; if (k === (at.get(e.pointerId) || null)) return; off(e); if (k) { at.set(e.pointerId, k); k.classList.add('dn'); press(+k.dataset.m, e.pointerId); } };
    pn.onpointerdown = e => { pn.setPointerCapture(e.pointerId); quiet(); on(e); }; pn.onpointermove = e => { if (at.has(e.pointerId)) on(e); }; pn.onpointerup = pn.onpointercancel = off; return pn;
  }
  let homeAt = null;
  function pickOne(n) {
    cards.get(sel)?.classList.remove('sel'); cards.get(sel)?.setAttribute('aria-pressed', 'false'); sel = n; cards.get(n)?.classList.add('sel'); cards.get(n)?.setAttribute('aria-pressed', 'true'); const I = info(drum, n), at = drum ? n : Math.round((I.home - 3) / 12);
    // Same keys as before: only the name and picture change, so nothing flickers.
    if (foot.firstChild && at === homeAt) { foot.firstChild.replaceWith(picture(I.pic, I.cat, n)); foot.querySelector('.who b').textContent = n; foot.querySelector('.who small').textContent = I.about; return; } homeAt = at;
    foot.replaceChildren(picture(I.pic, I.cat, n), h('div', { className: 'who' }, h('b', {}, n), h('small', {}, I.about)), drum ? h('div', { className: 'tries' }, PADS.map((p, i) => h('button', { disabled: I === EMPTY, onpointerdown: () => { quiet(); press(i, 'd' + i); } }, I === EMPTY ? 'Empty' : (I.names || PADS)[i]))) : piano(I.home), h('div', { className: 'do' }, btn(drum ? 'Use this kit' : 'Use this', () => done(sel), { className: 'go' }), btn('Credits', credits, { className: 'flat', title: 'Who recorded these sounds' })));
  }
  const done = n => { d.close(); use(n); };
  function show(top = true) {
    const s = q.value.trim().toLowerCase(), l = names.filter(n => { const I = info(drum, n); return s ? `${n} ${I.cat} ${I.about} ${I.real ? 'real' : 'synth'}`.toLowerCase().includes(s) : (st.kind === 'All' || !!I.real === (st.kind === 'Real')) && (st.cat === 'All' || I.cat === st.cat); });
    seg.replaceChildren(...['All', 'Real', 'Synth'].map(k => btn(k, () => { st.kind = k; q.value = ''; if (!names.some(n => { const I = info(drum, n); return (k === 'All' || !!I.real === (k === 'Real')) && I.cat === st.cat; })) st.cat = 'All'; show(); }, { className: !s && st.kind === k ? 'on' : '' })));
    if (!drum) chips.replaceChildren(...['All', ...ORDER].map(c => btn(c, () => { st.cat = c; if (st.kind !== 'All' && c !== 'All' && !names.some(n => INSTRUMENTS[n].cat === c && !!INSTRUMENTS[n].real === (st.kind === 'Real'))) st.kind = 'All'; q.value = ''; show(); }, { className: !s && st.cat === c ? 'on' : '' })));
    cards.clear(); const make = n => { const I = info(drum, n), c = h('button', { className: 'ins' + (n === sel ? ' sel' : ''), title: 'Listen to ' + n, 'aria-pressed': String(n === sel), onclick: () => listen(n), ondblclick: () => done(n) }, picture(I.pic, I.cat, n), h('b', {}, n), h('small', {}, I.about), tag(I), I === EMPTY ? null : h('i', {}, h('u'), h('u'), h('u'))); cards.set(n, c); return c; };
    grid.replaceChildren(...(drum || s || st.cat !== 'All' ? l.map(make) : ORDER.flatMap(c => { const m = l.filter(n => INSTRUMENTS[n].cat === c); return m.length ? [h('h3', {}, c), ...m.map(make)] : []; })), ...(l.length ? [] : [h('p', { className: 'dim' }, 'Nothing found. Try another word.')])); if (top) grid.scrollTop = 0;
  }
  q.oninput = () => { quiet(); show(); };
  const d = dialog(drum ? 'Choose a drum kit' : 'Choose an instrument', h('div', { className: 'inspick' }, h('div', { className: 'find' }, q, seg), chips, grid, foot), { ok: null, cancel: null });
  const x = btn('✕', () => d.close(), { className: 'flat shut', title: 'Close', 'aria-label': 'Close', style: 'position:absolute;right:14px;top:14px' }); d.append(x);
  d.addEventListener('close', () => { quiet(); eng.g.sync(eng.p); }); show(); pickOne(sel); if (sel !== 'Soft piano') cards.get(sel)?.scrollIntoView({ block: 'center' }); if (!WEB) q.focus({ preventScroll: true }); else x.focus({ preventScroll: true });
}
const credits = () => dialog('Sound credits', h('div', { className: 'credits' }, h('p', { style: 'margin-bottom:14px' }, 'The real instruments are recordings that these people share for free. Thank you!'), CREDITS.map(c => h('section', {}, h('p', {}, h('b', {}, c.set)), h('p', {}, c.by), h('p', {}, c.licence, ' ', h('a', { href: c.url, target: '_blank', rel: 'noopener' }, 'Website'), c.licence.startsWith('CC BY') ? [' ', h('a', { href: 'https://creativecommons.org/licenses/by/3.0/', target: '_blank', rel: 'noopener' }, 'Licence')] : null), h('p', { className: 'dim' }, c.names.join(', '))))), { cancel: 'Close' });

// The current sound of a track, shown in the Instrument tab.
export function soundCard(t, open, step) {
  const drum = t.type === 'drum', n = drum ? t.kit : t.inst, I = info(drum, n);
  return h('div', { className: 'nowcard' }, picture(I.pic, I.cat, n), h('div', { className: 'who' }, h('b', {}, n), h('small', {}, I.about)), btn('‹', () => step(-1), { className: 'flat', title: 'Previous' }), btn('›', () => step(1), { className: 'flat', title: 'Next' }), btn(innerWidth < 700 ? 'Change' : drum ? 'Change kit' : 'Change instrument', open, { className: 'go' }));
}
