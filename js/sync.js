// Turns the difference between two versions of a song into small steps that can be sent to other people.
// Things with an id (tracks, clips, effects) are matched by id, so edits to different things never clash.
// A step is { p: path, v } set, { p, d: 1 } remove, { p, n: item, a: id before it } add, { p, o: ids } order, { p, x: [at, before, removed, added] } text.
export const clone = x => JSON.parse(JSON.stringify(x));
const obj = x => x && typeof x === 'object' && !Array.isArray(x), bad = k => k === '__proto__' || k === 'constructor' || k === 'prototype';
const keyed = a => { const s = new Set(); for (const x of a) { if (!obj(x) || typeof x.id !== 'string' || s.has(x.id)) return false; s.add(x.id); } return true; };
export const same = (a, b) => {
  if (a === b) return true; if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  const k = Object.keys(a); return k.length === Object.keys(b).length && k.every(q => q in b && same(a[q], b[q]));
};
export function diff(a, b, p = [], out = []) {
  if (same(a, b)) return out;
  if (obj(a) && obj(b)) { for (const k in a) if (!(k in b)) out.push({ p: [...p, k], d: 1 }); for (const k in b) k in a ? diff(a[k], b[k], [...p, k], out) : out.push({ p: [...p, k], v: b[k] }); return out; }
  if (Array.isArray(a) && Array.isArray(b) && keyed(a) && keyed(b)) {
    const A = new Map(a.map(x => [x.id, x])), B = new Set(b.map(x => x.id)), ids = a.map(x => x.id).filter(i => B.has(i));
    for (const x of a) if (!B.has(x.id)) out.push({ p: [...p, '#' + x.id], d: 1 });
    b.forEach((x, i) => { const o = A.get(x.id), prev = i ? b[i - 1].id : null; if (o) diff(o, x, [...p, '#' + x.id], out); else { out.push({ p, n: x, a: prev }); ids.splice(prev === null ? 0 : ids.indexOf(prev) + 1, 0, x.id); } });
    if (b.some((x, i) => x.id !== ids[i])) out.push({ p, o: b.map(x => x.id) }); return out;
  }
  if (p.length === 1 && p[0] === 'lyrics' && typeof a === 'string' && typeof b === 'string') {
    let s = 0, e = 0; const m = Math.min(a.length, b.length); while (s < m && a[s] === b[s]) s++; while (e < m - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
    out.push({ p, x: [s, a.slice(Math.max(0, s - 16), s), a.slice(s, a.length - e), b.slice(s, b.length - e)] }); return out;
  }
  out.push({ p, v: b }); return out;
}
const step = (o, k) => o == null || typeof o !== 'object' ? undefined : Array.isArray(o) ? (typeof k === 'string' && k[0] === '#' ? o.find(x => x && x.id === k.slice(1)) : undefined) : bad(k) || !Object.hasOwn(o, k) ? undefined : o[k];
// Puts typed text back where it belongs even if someone changed the words around it.
function text(s, [at, pre, cut, add]) {
  const find = w => { if (!w) return -1; let best = -1; for (let i = s.indexOf(w); i >= 0; i = s.indexOf(w, i + 1)) if (best < 0 || Math.abs(i - at) < Math.abs(best - at)) best = i; return best; };
  let i = -1; for (const full = pre; i < 0 && pre.length; ) { i = find(pre + cut); if (i < 0) pre = full.slice(full.length - (pre.length >> 1), full.length * (pre.length > 1)); }
  if (i >= 0) { i += pre.length; return s.slice(0, i) + add + s.slice(i + cut.length); }
  if (s.substr(at, cut.length) === cut) i = at; else { i = find(cut); if (i < 0) { i = Math.min(at, s.length); cut = ''; } } return s.slice(0, i) + add + s.slice(i + cut.length);
}
// Applies steps in place. Steps for something that is already gone are skipped.
export function apply(root, ops) {
  for (const q of ops) {
    let o = root; const list = q.n || q.o, path = q.p, last = path[path.length - 1]; for (const k of list ? path : path.slice(0, -1)) o = step(o, k); if (o == null || typeof o !== 'object') continue;
    if (list) {
      if (!Array.isArray(o)) continue;
      if (q.n) { const v = clone(q.n), i = o.findIndex(x => x.id === v.id); if (i >= 0) { o[i] = v; continue; } const j = q.a === null ? -1 : o.findIndex(x => x.id === q.a); o.splice(q.a === null ? 0 : j < 0 ? o.length : j + 1, 0, v); }
      else { const r = new Map(q.o.map((id, i) => [id, i])); o.sort((a, b) => (r.get(a.id) ?? 1e9) - (r.get(b.id) ?? 1e9)); } continue;
    }
    if (Array.isArray(o)) { const i = o.findIndex(x => x && '#' + x.id === last); if (i < 0) continue; if (q.d) o.splice(i, 1); else o[i] = clone(q.v); }
    else if (bad(last)) continue; else if (q.d) delete o[last]; else if (q.x) { if (typeof o[last] === 'string') o[last] = text(o[last], q.x); } else o[last] = clone(q.v);
  }
  return root;
}
