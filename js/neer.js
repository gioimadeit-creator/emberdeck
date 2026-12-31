// EmberNeer AI, the AutoMix window: renders and measures every track, builds a mix, checks it by rendering again, and lets you compare.
// The song itself only changes when you press Apply. Recordings are never changed at all.
import { eng, buffers, job, uid, regionLen } from './engine.js';
import { WEB, h, icon, btn, pick, toast, dialog } from './kit.js';
import { GENRES, ROLES, guessRoles, decide, readPrompt, checkMods, effects, dress, strip } from './automix.js';

// To connect an outside AI later: ember.neer.service = async (text, { genre, tracks }) => ({ mods, said }), in the form readPrompt() returns.
// Only your words and the track names and roles are handed to it, never sound. Without one, everything is worked out on this device.
export const neer = { service: null, last: null };
const SR = 32000, SPAN = WEB ? 30 : 45, SOFT = .25, EX = ['Make my vocals louder and clearer', 'Give my vocals more space and depth', 'Make the 808 hit harder without overpowering the vocals', 'Make my ad-libs wider in stereo', 'Give my vocals a professional studio sound', 'Make the beat and vocals blend together better'];
const gain = v => Math.pow(10, v / 20), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const flat = t => ({ ...t, vol: SOFT, pan: 0, mute: false, solo: false, send: 0, auto: { ...t.auto, vol: [], pan: [] } });

// ---- the work
// Picks the stretch of the song where the most is going on, so everything can be judged together.
function busiest(tracks, bpm, span) {
  const end = Math.max(...tracks.flatMap(t => t.regions.filter(r => !r.mute).map(r => r.start + regionLen(r, bpm)))), len = Math.min(end, span * bpm / 60), step = Math.max(1, len / 12); let best = { a: 0, v: -1 };
  for (let a = 0; a <= end - len + 1e-6; a += step) { let v = 0; for (const t of tracks) v += Math.sqrt(cover(t, a, a + len, bpm) / len); if (v > best.v + 1e-6) best = { a, v }; } return { a: best.a, b: best.a + len };
}
const cover = (t, a, b, bpm) => { let s = 0; for (const r of t.regions) if (!r.mute) s += Math.max(0, Math.min(b, r.start + regionLen(r, bpm)) - Math.max(a, r.start)); return Math.min(b - a, s); };
// Two at a time on computers, one on phones, so there is always room left for everything else.
async function each(list, fn, width = WEB ? 1 : 2) { const q = [...list]; await Promise.all(Array.from({ length: width }, async () => { while (q.length) await fn(q.shift()); })); }
const stopIf = c => { if (c.stop) throw new Error('stopped'); };

async function listen(c, say) {
  const song = JSON.parse(JSON.stringify(strip(eng.p))), all = song.tracks.filter(t => !t.mute && t.regions.some(r => !r.mute)); if (!all.length) throw new Error('Record or add something to the song first.');
  const W = busiest(all, song.bpm, SPAN); let n = 0; c.song = song; c.win = W; c.heard = []; c.quiet = [];
  await each(all, async t => {
    stopIf(c); const own = cover(t, W.a, W.b, song.bpm) * 60 / song.bpm, tot = cover(t, 0, 1e9, song.bpm) * 60 / song.bpm, here = own >= Math.min(4, tot * .4), w = here ? W : busiest([t], song.bpm, Math.min(SPAN, 25));
    const chs = await eng.render({ p: { ...song, tracks: [flat(t)] }, only: t.id, from: w.a, to: w.b, master: false, sr: SR, tail: .3 }); stopIf(c); for (const x of chs) for (let i = 0; i < x.length; i++) x[i] /= SOFT;
    const f = await job('features', { chs, sr: SR }); say(++n / all.length, t.name); if (!(f.lufs > -66)) { c.quiet.push(t.name); return; } if (!here) f.frames = [];
    stopIf(c); const buf = 'neer' + uid(), b = new AudioBuffer({ numberOfChannels: 2, length: chs[0].length, sampleRate: SR }); chs.forEach((x, i) => b.copyToChannel(x, i)); buffers.set(buf, b); c.bufs.push(buf);
    c.heard.push({ id: t.id, name: t.name, color: t.color, type: t.type, inst: t.inst, f, here, stand: { ...t, type: 'audio', tune: { ...t.tune, on: false }, fx: [], fade: { i: 0, o: 0 }, auto: { ...t.auto, vol: [], pan: [] }, regions: [{ id: 'r', name: '', start: W.a, buf, off: 0, dur: b.duration, fi: 0, fo: 0, gain: 1 }] } });
  });
  if (!c.heard.length) throw new Error('Every track is silent.'); c.heard.sort((a, b) => song.tracks.findIndex(t => t.id === a.id) - song.tracks.findIndex(t => t.id === b.id));
  c.roles = guessRoles(c.heard);
}
async function mix(c, { genre, text, dials }, say) {
  let ask = readPrompt(text); if (neer.service && text.trim()) try { const r = checkMods(await Promise.race([neer.service(text, { genre, tracks: c.heard.map(t => ({ name: t.name, role: c.roles[t.id] })) }), new Promise((_, no) => setTimeout(() => no(new Error('no answer')), 15000))])); if (!r.missed) ask = r; } catch (e) { console.warn('EmberNeer service:', e.message); }
  stopIf(c); const song = c.song, plan = decide(c.heard.map(t => ({ ...t, role: c.roles[t.id] })), genre, ask.mods, dials), stand = { ...song, tracks: c.heard.map(t => t.stand) }; plan.said = ask.said; plan.missed = ask.missed; let n = 0; const total = c.heard.length + 4;
  // Hear each track through its new effects, and set its level from what really comes out.
  await each(c.heard, async t => {
    stopIf(c); const q = plan.tracks[t.id], s = { ...flat(t.stand), fx: effects(t.id, q, 1) }, sec = t.stand.regions[0].dur, from = c.win.a, chs = await eng.render({ p: { ...song, tracks: [s] }, only: t.id, from, to: from + sec * song.bpm / 60, master: false, sr: SR, tail: .1 });
    const l = await job('loud', { chs, sr: SR }), need = q.target - (l.lufs - 20 * Math.log10(SOFT)); if (Number.isFinite(need)) { q.comp.out = Math.round(clamp(need + 2, -14, 18) * 10) / 10; q.vol = clamp(gain(need - q.comp.out), .03, 1.4); } else q.vol = .8; say(++n / total, 'Setting the level of ' + t.name);
  });
  // Then the whole mix, corrected until it has the loudness of the style.
  const now = { ...stand, tracks: stand.tracks.filter((_, i) => c.heard[i].here) }, run = async p => { stopIf(c); const chs = await eng.render({ p, from: c.win.a, to: c.win.b, sr: SR, tail: .1 }); say(++n / total, 'Checking the whole mix'); return job('loud', { chs, sr: SR }); };
  if (now.tracks.length) { c.was ??= await run(now); for (let i = 0; i < 2; i++) { const l = await run(dress(now, plan, 1)); plan.lufs = l.lufs; plan.peak = l.peak; const d = plan.master.loud - l.lufs; if (Math.abs(d) < .5 || !Number.isFinite(d)) break; plan.master.input = Math.round(clamp(plan.master.input + d * (d > 0 ? 1.25 : 1), -12, 12) * 10) / 10; if (i === 1) { const e = await run(dress(now, plan, 1)); plan.lufs = e.lufs; plan.peak = e.peak; } } }
  say(1, 'Done'); return plan;
}
export function applyPlan(plan, k) {
  eng.view = null; eng.edit(p => {
    const base = strip(p), d = dress(p, plan, k), before = { tracks: Object.fromEntries(base.tracks.filter(t => plan.tracks[t.id]).map(t => [t.id, { vol: t.vol, pan: t.pan }])), master: { ...base.master } };
    for (const t of p.tracks) { const q = d.tracks.find(x => x.id === t.id); t.vol = Math.round(q.vol * 1000) / 1000; t.pan = Math.round(q.pan * 100) / 100; t.fx = q.fx; if (q.send) t.send = q.send; else delete t.send; }
    p.space = d.space; Object.assign(p.master, d.master, { intensity: Math.round(d.master.intensity) }); p.ai = { genre: plan.genre, k, before };
  });
}
export function removeMix() { if (!eng.p.ai) return; eng.edit(p => { const b = strip(p); for (const t of p.tracks) { const q = b.tracks.find(x => x.id === t.id); t.vol = q.vol; t.pan = q.pan; t.fx = q.fx; delete t.send; } Object.assign(p.master, b.master); delete p.space; delete p.ai; }); }
// Changes what you hear during a very short dip, so there is no click.
async function swap(view) { const o = eng.out.gain, c = eng.ctx; if (eng.playing) { o.setTargetAtTime(0, c.currentTime, .006); await new Promise(r => setTimeout(r, 45)); } eng.view = view; eng.soft(); if (eng.ctx === c) o.setTargetAtTime(1, c.currentTime + .03, .012); }

// ---- the window
export function neerDialog({ toggle, goTo, undo }) {
  if (eng.recording) return toast('Stop recording first'); if (eng.playing) eng.stop(); let set = {}; try { set = JSON.parse(localStorage.getItem('emberdeck-neer') || '{}'); } catch { }
  let c = { stop: false, bufs: [], heard: null }; const st = { genre: GENRES[set.genre] ? set.genre : 'Hip-Hop', text: '', dials: { vocals: 0, low: 0, space: 0, width: 0, loud: 0 }, k: 1, side: 'after' }, body = h('div', { className: 'neer' }), d = dialog('', body, { cancel: null }); d.classList.add('neerdlg'); d.querySelector('h2').remove(); d.setAttribute('aria-label', 'EmberNeer AI'); let plan = null, busyNow = false, tick = 0;
  const head = sub => h('header', {}, h('div', { className: 'orb' }, icon('spark')), h('div', { className: 'grow' }, h('h2', {}, 'EmberNeer ', h('em', {}, 'AI')), h('p', { className: 'dim' }, sub)), btn('Close', () => d.close(), { className: 'flat' }));
  d.addEventListener('close', () => { c.stop = true; clearInterval(tick); if (eng.view) swap(null); for (const b of c.bufs) buffers.delete(b); neer.open = null; }); neer.open = d;

  function setup() {
    const area = h('textarea', { rows: 3, maxLength: 600, placeholder: 'Say how you want it to sound. For example: make my vocals louder and give them more space.', value: st.text, 'aria-label': 'Tell EmberNeer what you want', oninput: e => { st.text = e.target.value; } }), about = h('p', { className: 'dim about' }), dials = h('div', { className: 'dials' });
    const styles = h('div', { className: 'styles', role: 'radiogroup', 'aria-label': 'Style' }), show = () => {
      styles.replaceChildren(...Object.keys(GENRES).map(g => h('button', { role: 'radio', 'aria-checked': String(g === st.genre), className: g === st.genre ? 'on' : '', onclick: () => { st.genre = g; localStorage.setItem('emberdeck-neer', JSON.stringify({ genre: g })); show(); } }, g))); about.textContent = GENRES[st.genre].about + '.';
      dials.replaceChildren(...(st.genre === 'Custom' ? [['vocals', 'Vocals', 'Lower', 'Higher'], ['low', 'Low end', 'Light', 'Heavy'], ['space', 'Space', 'Dry', 'Roomy'], ['width', 'Width', 'Narrow', 'Wide'], ['loud', 'Loudness', 'Relaxed', 'Loud']].map(([k, n, a, b]) => h('label', {}, h('span', {}, n), h('small', {}, a), h('input', { type: 'range', min: -5, max: 5, step: 1, value: st.dials[k], oninput: e => { st.dials[k] = +e.target.value; } }), h('small', {}, b))) : []));
    }; show();
    body.replaceChildren(head('Listens to every track, then mixes your song like an engineer would.'), ...(eng.p.ai ? [h('div', { className: 'has' }, h('span', {}, `This song has an EmberNeer mix (${eng.p.ai.genre}, ${Math.round(eng.p.ai.k * 100)}%). A new one replaces it.`), btn('Remove it', () => { removeMix(); toast('EmberNeer mix removed. Your own settings are back.', 4000); setup(); }))] : []),
      h('section', {}, h('h3', {}, 'Style'), styles, about, dials), h('section', {}, h('h3', {}, 'Your words ', h('small', { className: 'dim' }, 'optional')), area, h('div', { className: 'chips ex' }, EX.map(x => btn(x, () => { st.text = area.value = (area.value.trim() ? area.value.trim().replace(/[.,]?$/, '. ') : '') + x; })))),
      h('footer', {}, h('span', { className: 'dim grow' }, 'Your recordings are never changed. Works on this device, nothing is uploaded.'), btn('Mix my song', go, { className: 'go big' })));
  }
  async function go() {
    if (busyNow) return; busyNow = true; let quit, last = performance.now(); const me = c, left = new Promise((_, no) => { quit = no; }), dog = setInterval(() => { if (performance.now() - last > 60000) { me.stop = true; quit(new Error('This is taking too long. Close other heavy programs and try again.')); } }, 2000); left.catch(() => { }); st.side = 'after'; if (eng.playing) eng.stop(); if (eng.view) await swap(null); const line = h('p', { className: 'step', role: 'status' }), fill = h('i'), num = h('b', { className: 'num' }), wave = h('div', { className: 'listen', 'aria-hidden': 'true' }, Array.from({ length: 28 }, (_, i) => h('i', { style: `--d:${(i * 137 % 100) / 100}s;--h:${.35 + (i * 61 % 65) / 100}` })));
    const say = (a, b) => (p, t) => { if (me.stop) return; last = performance.now(); const v = a + (b - a) * p; fill.style.transform = `scaleX(${v})`; num.textContent = Math.round(v * 100) + '%'; line.textContent = t; };
    body.replaceChildren(head(st.genre + ' mix'), h('div', { className: 'work' }, wave, num, h('div', { className: 'prog', role: 'progressbar' }, fill), line, btn('Cancel', () => { me.stop = true; quit(new Error('stopped')); }))); const again = !!c.heard && JSON.stringify(strip(eng.p)) === c.sig;
    try {
      if (!again) { for (const b of c.bufs.splice(0)) buffers.delete(b); c.was = undefined; const roles = c.roles, s = say(0, .55); s(0, 'Listening to your tracks'); await Promise.race([listen(c, (p, t) => s(p, 'Listened to ' + t)), left]); c.sig = JSON.stringify(strip(eng.p)); if (roles) for (const id in c.roles) if (c.picked?.[id]) c.roles[id] = c.picked[id]; }
      const s = say(again ? 0 : .55, 1); s(0, 'Planning the mix'); plan = await Promise.race([mix(c, st, s), left]); neer.last = plan; busyNow = false; if (!d.open) return; st.k = 1; eng.view = view(); eng.soft(); eng.warm(); result();
    } catch (e) { busyNow = false; if (!d.open) return; if (e.message !== 'stopped') { console.error(e); toast(e.message === 'Failed to fetch' ? 'Something could not load. Check your internet connection.' : e.message, 6000); } me.stop = true; for (const b of me.bufs.splice(0)) buffers.delete(b); c = { stop: false, bufs: [], heard: null, picked: me.picked, roles: me.roles }; setup(); } finally { clearInterval(dog); } // a fresh start, so nothing half done is left over
  }
  const view = () => { const { k } = st, P = plan; return p => dress(p, P, k); }, kinds = id => effects(id, plan.tracks[id], 1).map(f => f.type).join();
  const hear = side => { if (st.side === side) return; st.side = side; swap(side === 'after' ? view() : null); mark(); };
  let mark = () => { };
  function result() {
    const play = btn('', () => { toggle(); setTimeout(mark, 60); }, { className: 'pl' }), A = btn('Original', () => hear('before')), B = btn('EmberNeer', () => hear('after')), amt = h('b', { className: 'num' }, '100%'), apply = btn('Apply mix', done, { className: 'go big' });
    const live = () => { if (st.side !== 'after') return hear('after'); eng.view = view(); eng.soft(); }; mark = () => { A.className = st.side === 'before' ? 'on' : ''; B.className = st.side === 'after' ? 'on' : ''; play.replaceChildren(icon(eng.playing ? 'pause' : 'play'), eng.playing ? 'Stop' : 'Listen'); }; mark(); clearInterval(tick); tick = setInterval(() => { if (play.was !== eng.playing) { play.was = eng.playing; mark(); } }, 250);
    const redo = h('div', { className: 'has', hidden: true }, h('span', {}, 'You changed what a track is.'), btn('Mix again', go, { className: 'go' }));
    const rows = c.heard.map(t => {
      const q = plan.tracks[t.id], more = h('div', { className: 'fine', hidden: true }), notes = plan.notes.filter(n => n[0] === t.id).map(n => n[1]); let made = false;
      const dial = (n, min, max, step, get, put, fmt) => { const v = h('b', { className: 'num' }, fmt(get())); return h('label', {}, h('span', {}, n), h('input', { type: 'range', min, max, step, value: get(), 'aria-label': n + ' of ' + t.name, oninput: e => { const was = kinds(t.id); put(+e.target.value); v.textContent = fmt(get()); if (was !== kinds(t.id) && st.side === 'after') swap(view()); else live(); } }), v); }, pc = v => Math.round(v * 100) + '%', de = v => (v > 0 ? '+' : '') + (+v).toFixed(1) + ' dB';
      const fine = () => { if (made) return; made = true; more.append(dial('Volume', -36, 3, .5, () => 20 * Math.log10(q.vol), v => q.vol = gain(v), de), dial('Low', -10, 10, .5, () => q.eq.low, v => q.eq.low = v, de), dial('Mid', -10, 10, .5, () => q.eq.lm, v => q.eq.lm = v, de), dial('Presence', -10, 10, .5, () => q.eq.hm, v => q.eq.hm = v, de), dial('High', -10, 10, .5, () => q.eq.high, v => q.eq.high = v, de), dial('Compression', 1, 10, .1, () => q.comp.ratio, v => q.comp.ratio = v, v => (+v).toFixed(1) + ':1'), dial('Reverb', 0, .8, .01, () => q.send, v => q.send = v, pc), dial('Delay', 0, .6, .01, () => q.delay.mix, v => q.delay.mix = v, pc), dial('Stereo width', 0, 2, .05, () => q.width, v => q.width = v, pc), dial('Pan', -1, 1, .01, () => q.pan, v => q.pan = Math.abs(v) < .03 ? 0 : v, v => v ? Math.round(Math.abs(v) * 100) + (v < 0 ? ' L' : ' R') : 'Center')); };
      return h('div', { className: 'trk', style: '--c:' + t.color }, h('div', { className: 'row' }, h('i', { className: 'dot' }), h('b', { className: 'nm' }, t.name), pick(Object.entries(ROLES), c.roles[t.id], v => { c.roles[t.id] = v; (c.picked ||= {})[t.id] = v; redo.hidden = false; }, { 'aria-label': 'What ' + t.name + ' is' }), btn('Adjust', e => { fine(); more.hidden = !more.hidden; e.currentTarget.classList.toggle('on', !more.hidden); })), h('p', { className: 'dim' }, notes.join(' · ') || 'Level set, nothing else needed'), more);
    });
    const loud = plan.lufs > -60 ? h('span', { className: 'dim num' }, (c.was?.lufs > -60 ? c.was.lufs.toFixed(1) + ' → ' : '') + plan.lufs.toFixed(1) + ' LUFS') : null;
    body.replaceChildren(head(st.genre + ' mix is ready. Compare, then keep it or not.'),
      h('div', { className: 'ab' }, play, h('div', { className: 'seg2' }, A, B), h('label', { className: 'amt' }, h('span', {}, 'Intensity'), h('input', { type: 'range', min: 0, max: 100, step: 1, value: 100, 'aria-label': 'Intensity', oninput: e => { st.k = e.target.value / 100; amt.textContent = e.target.value + '%'; live(); } }), amt), loud),
      ...(plan.said.length ? [h('div', { className: 'said' }, h('b', {}, 'From your words'), plan.said.map(x => h('span', {}, x)))] : plan.missed ? [h('div', { className: 'said' }, h('b', {}, 'I did not understand your words'), h('span', {}, 'The ' + st.genre + ' mix is used without them. Try naming a track and what to change, like “vocals louder” or “more reverb on the ad-libs”.'))] : []), redo,
      h('div', { className: 'trks' }, rows, c.quiet.length ? h('p', { className: 'dim' }, 'Left alone because they are silent: ' + c.quiet.join(', ')) : null), h('footer', {}, btn('Discard', () => d.close()), btn('Change style or words', async () => { if (eng.playing) eng.stop(); await swap(null); setup(); }), h('span', { className: 'grow' }), apply)); d.scrollTop = 0; goTo(c.win.a);
  }
  function done() {
    clearInterval(tick); applyPlan(plan, st.k); const n = c.heard.length, un = btn('Undo', () => { undo(); toast('Mix undone'); d.close(); });
    body.replaceChildren(head('Mix applied.'), h('div', { className: 'work' }, h('div', { className: 'orb big' }, icon('spark')), h('h3', {}, n === 1 ? '1 track mixed' : n + ' tracks mixed'), h('p', { className: 'dim' }, 'You can change everything by hand in the Mixer, Effects and Mastering tabs. To get your own settings back later, open EmberNeer AI and press Remove it.')), h('footer', {}, un, h('span', { className: 'grow' }), btn('Done', () => d.close(), { className: 'go big' })));
  }
  setup(); return d;
}
