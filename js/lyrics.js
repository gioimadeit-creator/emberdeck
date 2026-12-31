// Timed Lyrics Helper: gives each line of the lyrics a place in the song, and shows them like a teleprompter.
// The times live in the song as timed: [{ x: line, b: beat or null }], in beats, so they follow the tempo.
import { eng } from './engine.js';
import { WEB, h, icon, btn, pick, toast } from './kit.js';

export const lines = s => (s || '').split('\n').map(l => l.trim()).filter(Boolean);
// Lyrics change while you write. Lines keep their time when they are still there, and a reworded line keeps the time of the one it replaced.
export function align(old, now) {
  const n = old.length, m = now.length, L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1)); for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = old[i].x === now[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = now.map(x => ({ x, b: null })), pairs = []; let i = 0, j = 0; while (i < n && j < m) if (old[i].x === now[j]) pairs.push([i++, j++]); else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++;
  let a = 0, b = 0; for (const [p, q] of [...pairs, [n, m]]) { if (p - a === q - b) for (let k = 0; k < p - a; k++) out[b + k].b = old[a + k].b; if (p < n && q < m) out[q].b = old[p].b; a = p + 1; b = q + 1; } return out;
}
export const timedOf = p => align(p.timed || [], lines(p.lyrics));
// Where every line starts. Lines without their own time are spread between the ones that have it.
export function starts(T, gap) {
  const s = T.map(t => t.b); let last = -1; for (let i = 0; i <= s.length; i++) if (i === s.length || s[i] != null) {
    const from = last < 0 ? null : s[last], to = i < s.length ? s[i] : null; for (let k = last + 1; k < i; k++) s[k] = from == null ? to == null ? k * gap : Math.max(0, to - (i - k) * gap) : to == null ? from + (k - last) * gap : from + (to - from) * (k - last) / (i - last); last = i;
  } return s;
}
export const lineAt = (s, b) => { let k = -1; for (let i = 0; i < s.length && s[i] <= b + 1e-6; i++) k = i; return k; };
const store = T => eng.edit(p => { p.timed = T; });
const clock = b => { const s = Math.max(0, b) * 60 / eng.p.bpm; return Math.floor(s / 60) + ':' + (s % 60).toFixed(1).padStart(4, '0'); };

// ---- the list in the side panel
export function timedPanel({ play, record, goTo, write }) {
  const T = timedOf(eng.p), done = T.filter(t => t.b != null).length, box = h('div', { className: 'tlist' });
  if (!T.length) return [h('p', { className: 'dim' }, 'Write or paste your lyrics first, one line for each phrase you sing. Then come back here.'), btn('Write lyrics', write, { className: 'go' })];
  const move = (i, d) => { const q = timedOf(eng.p); if (!q[i]) return; q[i].b = Math.max(0, (q[i].b ?? eng.position()) + d); store(q); };
  T.forEach((t, i) => box.append(h('div', { className: 'tl' + (t.b == null ? ' no' : ''), 'data-i': i }, h('button', { className: 'at num', title: t.b == null ? 'Give this line the time where the song is now' : 'Go to this line', onclick: () => t.b == null ? move(i, 0) : goTo(t.b) }, t.b == null ? 'Set' : clock(t.b)), h('span', {}, t.x), t.b == null ? null : h('span', { className: 'nudge' }, btn('−', () => move(i, -eng.p.bpm / 600), { title: 'A little earlier' }), btn('+', () => move(i, eng.p.bpm / 600), { title: 'A little later' })))));
  return [
    btn('Open teleprompter', () => prompter({ play, record, goTo }), { className: 'go big' }),
    h('div', { className: 'row' }, btn(done ? 'Time it again' : 'Tap in the timing', () => prompter({ play, record, goTo, tap: true }), { style: 'flex:1' }), done ? btn('Clear times', () => { store(T.map(t => ({ x: t.x, b: null }))); toast('Times cleared. Undo brings them back.'); }) : null),
    h('p', { className: 'dim', style: 'margin:0' }, done === T.length ? 'Every line is timed.' : done ? done + ' of ' + T.length + ' lines timed. The rest are spread evenly.' : 'Play your song and tap once at the start of each line. Without times, the lines scroll evenly.'), box];
}
// ---- the big view
let open = null; export const prompterOpen = () => !!open;
export function prompter({ play, record, goTo, tap = false }) {
  open?.close(); let set = {}; try { set = JSON.parse(localStorage.getItem('emberdeck-prompter') || '{}'); } catch { }
  const cfg = { size: WEB ? 30 : 46, gap: 4, mirror: false, ...set }, keep = () => localStorage.setItem('emberdeck-prompter', JSON.stringify(cfg));
  let T = timedOf(eng.p), s = starts(T, cfg.gap), at = -2, raf = 0, tapped = tap ? T.map(t => ({ x: t.x, b: null })) : null, next = 0, key = '', began = -9999;
  const words = h('div', { className: 'words' }), view = h('div', { className: 'view' }, words), dots = h('div', { className: 'dots' }, h('i'), h('i'), h('i')), time = h('span', { className: 'num dim' }), bar = h('div', { className: 'ctl' });
  const el = h('section', { className: 'prompter', role: 'dialog', 'aria-label': 'Timed Lyrics Helper' }, h('header', {}, h('b', {}, tap ? 'Tap in the timing' : 'Timed Lyrics Helper'), time, h('span', { className: 'grow' }), h('div', { className: 'opts' }), h('button', { className: 'flat', title: 'Close (Esc)', 'aria-label': 'Close', onclick: () => close() }, 'Close')), dots, view, bar);
  const build = () => { words.replaceChildren(...T.map((t, i) => h('p', { onclick: () => { if (!tapped && !eng.recording) goTo(s[i]); } }, h('span', {}, t.x)))); at = -2; };
  const look = () => { el.style.setProperty('--fs', cfg.size + 'px'); view.classList.toggle('mirror', cfg.mirror); at = -2; };
  const show = k => { // only when the line changes, so it costs nothing while a line is sung
    [...words.children].forEach((p, i) => { p.className = i === k ? 'now' : i < k ? 'past' : i === k + 1 ? 'next' : ''; }); const p = words.children[Math.max(0, k)]; if (p) words.style.transform = `translateY(${Math.round(view.clientHeight * .36 - p.offsetTop - p.offsetHeight / 2)}px)`; at = k;
  };
  const hitTap = () => {
    if (!eng.playing) { if (performance.now() - began < 1200) return; began = performance.now(); if (next) goTo(tapped[next - 1].b); play(true); return; } // a stop in the middle keeps the lines you already tapped
    if (next >= T.length) return; tapped[next].b = Math.max(0, eng.position()); next++; show(next - 1);
    if (next === T.length) { store(tapped); toast('All lines are timed'); play(false); tapped = null; T = timedOf(eng.p); s = starts(T, cfg.gap); el.querySelector('header b').textContent = 'Timed Lyrics Helper'; tools(); }
  };
  const tools = () => {
    const st = [eng.playing, eng.recording, !!tapped, next].join(); if (st === key) return; key = st;
    if (tapped) bar.replaceChildren(h('button', { className: 'go tapbig', onpointerdown: e => { e.preventDefault(); hitTap(); } }, !eng.playing ? next ? 'Carry on from the last line' : 'Start the song' : next < T.length ? 'Tap when this starts: ' + T[next].x : 'Done'), next && eng.playing ? btn('Back one', () => { next = Math.max(0, next - 1); tapped[next].b = null; show(next - 1); key = ''; tools(); }) : null, next ? btn('Save so far', () => { store(tapped); play(false); close(); toast('Saved'); }) : null);
    else bar.replaceChildren(h('button', { title: 'Back to start', 'aria-label': 'Back to start', onclick: () => goTo(0) }, icon('start')), h('button', { className: 'rec' + (eng.recording ? ' on' : ''), title: 'Record', 'aria-label': 'Record', onclick: record }, icon(eng.recording ? 'stop' : 'rec')), h('button', { title: 'Play', 'aria-label': 'Play', onclick: () => play(!eng.playing) }, icon(eng.playing ? 'pause' : 'play')));
  };
  const opts = el.querySelector('.opts'); opts.append(btn('A−', () => { cfg.size = Math.max(18, cfg.size - 4); keep(); look(); }, { title: 'Smaller words' }), btn('A+', () => { cfg.size = Math.min(110, cfg.size + 4); keep(); look(); }, { title: 'Bigger words' }), btn('Mirror', e => { cfg.mirror = !cfg.mirror; e.currentTarget.classList.toggle('on', cfg.mirror); keep(); look(); }, { className: cfg.mirror ? 'on' : '', title: 'Flips the words for a glass teleprompter' }),
    ...(T.every(t => t.b == null) && !tap ? [pick([[2, 'Fast'], [4, 'Normal speed'], [8, 'Slow'], [16, 'Very slow']], cfg.gap, v => { cfg.gap = +v; keep(); s = starts(T, cfg.gap); at = -2; }, { title: 'How fast the lines go by' })] : []));
  const onkey = e => { if (document.querySelector('dialog[open]')) return; if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } else if (tapped && (e.code === 'Space' || e.code === 'Enter')) { e.preventDefault(); e.stopPropagation(); if (!e.repeat) hitTap(); } };
  addEventListener('keydown', onkey, true); const ro = new ResizeObserver(() => { at = -2; }); ro.observe(view);
  function run() {
    raf = requestAnimationFrame(run); const b = eng.position(), idle = !eng.playing; tools(); const c = clock(b); if (time.textContent !== c) time.textContent = c;
    if (tapped) { if (at === -2) show(next - 1); return; } const k = lineAt(s, b); if (k !== at) show(k);
    const wait = (s[k + 1] ?? 1e9) - b, long = s[k + 1] != null && (k < 0 || s[k + 1] - s[k] > 6), n = !idle && long && wait <= 3 ? Math.ceil(wait) : 0; if (dots.n !== n) { dots.n = n; [...dots.children].forEach((d, i) => d.classList.toggle('on', i < n)); } // counts you in after a pause
  }
  const fresh = () => { if (tapped) return; const q = timedOf(eng.p); if (JSON.stringify(q) !== JSON.stringify(T)) { T = q; s = starts(T, cfg.gap); build(); } };
  function close() { cancelAnimationFrame(raf); removeEventListener('keydown', onkey, true); ro.disconnect(); el.remove(); if (open?.el === el) open = null; }
  document.body.append(el); open = { el, close, fresh }; build(); look(); if (tap && eng.playing) play(false); if (tap) goTo(0); run(); return open;
}
export const refreshPrompter = () => open?.fresh();
