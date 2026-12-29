// QR code for a short link (up to 62 characters): version 4, medium error correction, 33 x 33 squares.
export function qr(text) {
  const N = 33, src = new TextEncoder().encode(text); if (src.length > 62) throw new Error('Link too long');
  const bits = []; const put = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push(v >> i & 1); }; put(4, 4); put(src.length, 8); src.forEach(b => put(b, 8)); put(0, Math.min(4, 512 - bits.length)); while (bits.length % 8) bits.push(0);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2)); for (let i = 0; data.length < 64; i++) data.push(i % 2 ? 17 : 236);
  const mul = (a, b) => { let r = 0; for (; b; b >>= 1) { if (b & 1) r ^= a; a = a << 1 ^ (a & 128 ? 285 : 0); } return r; };
  let gen = [1]; for (let i = 0, x = 1; i < 18; i++, x = mul(x, 2)) { const g = [...gen, 0]; gen.forEach((c, j) => g[j + 1] ^= mul(c, x)); gen = g; }
  const ecc = d => { const r = [...d, ...Array(18).fill(0)]; for (let i = 0; i < d.length; i++) { const f = r[i]; if (f) gen.forEach((c, j) => r[i + j] ^= mul(c, f)); } return r.slice(d.length); };
  const A = data.slice(0, 32), B = data.slice(32), ea = ecc(A), eb = ecc(B), all = []; for (let i = 0; i < 32; i++) all.push(A[i], B[i]); for (let i = 0; i < 18; i++) all.push(ea[i], eb[i]);
  const m = Array.from({ length: N }, () => Array(N).fill(null)), set = (x, y, v) => { if (x >= 0 && y >= 0 && x < N && y < N) m[y][x] = v ? 1 : 0; };
  for (const [cx, cy] of [[3, 3], [N - 4, 3], [3, N - 4]]) for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const d = Math.max(Math.abs(x), Math.abs(y)); set(cx + x, cy + y, d !== 2 && d !== 4); }
  for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(26 + x, 26 + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
  for (let i = 8; i < N - 8; i++) { m[6][i] = m[i][6] = i % 2 ? 0 : 1; } set(8, N - 8, 1);
  const spots = []; for (let i = 0; i < 15; i++) spots.push([i < 6 ? [8, i] : i < 8 ? [8, i + 1] : i === 8 ? [7, 8] : [14 - i, 8], i < 8 ? [N - 1 - i, 8] : [8, N - 15 + i]]);
  spots.flat().forEach(([x, y]) => m[y][x] = 0); const free = []; let up = true;
  for (let c = N - 1; c > 0; c -= 2) { if (c === 6) c--; for (let k = 0; k < N; k++) { const y = up ? N - 1 - k : k; for (const x of [c, c - 1]) if (m[y][x] === null) free.push([x, y]); } up = !up; }
  const masks = [(x, y) => (x + y) % 2, (x, y) => y % 2, x => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2, (x, y) => x * y % 2 + x * y % 3, (x, y) => (x * y % 2 + x * y % 3) % 2, (x, y) => ((x + y) % 2 + x * y % 3) % 2]; let best = null, low = 1e9;
  masks.forEach((f, k) => {
    const q = m.map(r => [...r]); free.forEach(([x, y], i) => q[y][x] = (i < 800 ? all[i >> 3] >> 7 - i % 8 & 1 : 0) ^ (f(x, y) ? 0 : 1));
    let r = k; for (let i = 0; i < 10; i++) r = r << 1 ^ (r >> 9) * 0x537; const fmt = (k << 10 | r) ^ 0x5412; spots.forEach((s, i) => s.forEach(([x, y]) => q[y][x] = fmt >> i & 1));
    let pen = 0, dark = 0; const line = g => { let run = 0, last = -1, s = ''; for (let i = 0; i < N; i++) { const v = g(i); s += v; run = v === last ? run + 1 : 1; last = v; if (run === 5) pen += 3; else if (run > 5) pen++; } for (const w of ['10111010000', '00001011101']) for (let i = s.indexOf(w); i >= 0; i = s.indexOf(w, i + 1)) pen += 40; };
    for (let i = 0; i < N; i++) { line(j => q[i][j]); line(j => q[j][i]); for (let j = 0; j < N; j++) { dark += q[i][j]; if (i && j && q[i][j] === q[i - 1][j] && q[i][j] === q[i][j - 1] && q[i][j] === q[i - 1][j - 1]) pen += 3; } } pen += Math.floor(Math.abs(dark * 20 / N / N - 10)) * 10; if (pen < low) { low = pen; best = q; }
  }); return best;
}
export function qrCanvas(text, px = 5) { const q = qr(text), n = q.length + 8, c = document.createElement('canvas'); c.width = c.height = n * px; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#191316'; q.forEach((r, j) => r.forEach((v, i) => v && x.fillRect((i + 4) * px, (j + 4) * px, px, px))); c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'QR code to join the live session'); return c; }
