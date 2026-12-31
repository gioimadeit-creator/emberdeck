// EmberNeer AI, the thinking part: measures recordings, works out what each track is, and decides on a mix.
// Nothing here touches the page or the song, so it also runs in the worker.
import { fft, loudness, detectPitch } from './dsp.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), dB = p => 10 * Math.log10(p + 1e-14), sum = a => a.reduce((s, v) => s + v, 0);
export const ROLES = { lead: 'Lead vocal', back: 'Backing vocal', adlib: 'Ad-lib', beat: 'Full beat', drums: 'Drums', kick: 'Kick', bass: 'Bass / 808', music: 'Instrument' };
export const isVoice = r => r === 'lead' || r === 'back' || r === 'adlib';

// ---------- listening ----------
const EDGES = [25, 60, 200, 450, 1500, 5000, 9000, 14500]; // sub, low, low mid, mid, presence, sibilance, air
export function features({ chs, sr }) {
  const n = chs[0].length, L = chs[0], R = chs[1] || chs[0], N = 2048, hop = 2048, re = new Float32Array(N), im = new Float32Array(N), win = new Float32Array(N).map((_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / N)), B = EDGES.length - 1, F = Math.max(1, Math.floor((n - N) / hop) + 1);
  const of = new Int8Array(N / 2).fill(-1); for (let k = 1; k < N / 2; k++) { const f = k * sr / N; for (let b = 0; b < B; b++) if (f >= EDGES[b] && f < EDGES[b + 1]) of[k] = b; }
  const rms = new Float32Array(F), pres = new Float32Array(F), bands = new Float64Array(B), frames = [], down = new Float32Array(1024); let mid = 0, side = 0, flux = 0, hits = 0, last = null, voiced = 0, tried = 0, sib = 0, body = 0; const pitches = [];
  for (let f = 0; f < F; f++) { let s = 0; for (let i = f * hop, e = Math.min(n, i + N); i < e; i++) { const m = (L[i] + R[i]) / 2, d = (L[i] - R[i]) / 2; s += m * m + d * d; mid += m * m; side += d * d; } rms[f] = dB(s / N); }
  const sorted = [...rms].sort((a, b) => a - b), top = sorted[Math.floor(F * .97)] ?? -120, gate = Math.max(-68, top - 26), act = [...rms].filter(v => v > gate).sort((a, b) => a - b), quiet = [...rms].filter(v => v <= gate && v > -100).sort((a, b) => a - b), step = Math.max(1, Math.floor(act.length / 700));
  let seen = 0; for (let f = 0; f < F; f++) {
    if (rms[f] <= gate) { frames.push(0); last = null; continue; } frames.push(1); if (seen++ % step) continue;
    for (let i = 0; i < N; i++) { re[i] = (L[f * hop + i] + R[f * hop + i]) / 2 * win[i]; im[i] = 0; } fft(re, im); const e = new Float64Array(B); let fl = 0, tot = 0; const mag = new Float32Array(N / 2);
    for (let k = 1; k < N / 2; k++) { const p = re[k] * re[k] + im[k] * im[k], b = of[k]; if (b >= 0) e[b] += p; mag[k] = Math.sqrt(p); if (last) fl += Math.max(0, mag[k] - last[k]); tot += mag[k]; }
    const t = sum([...e]) + 1e-12; for (let b = 0; b < B; b++) bands[b] += e[b]; pres[f] = dB(e[4] / t); if (e[5] > t * .35) sib++; body++; if (last) { flux += fl / (tot + 1e-9); hits++; } last = mag;
    if (seen % 3 === 1) { const d = Math.max(1, Math.round(sr / 12000)), len = Math.min(1024, Math.floor((n - f * hop) / d)); if (len === 1024) { for (let i = 0; i < 1024; i++) { let s = 0; for (let j = 0; j < d; j++) s += L[f * hop + i * d + j]; down[i] = s / d; } const p = detectPitch(down, sr / d, 65, 900); tried++; if (p.f && p.c > .86) { voiced++; pitches.push(p.f); } } }
  }
  const T = sum([...bands]) + 1e-12, share = [...bands].map(b => b / T), at = q => act.length ? act[Math.min(act.length - 1, Math.floor(act.length * q))] : -120; pitches.sort((a, b) => a - b); const l = loudness(chs, sr);
  return { lufs: l.lufs, peak: l.peak, p50: at(.5), p90: at(.9), p10: at(.1), range: at(.9) - at(.15), crest: l.peak - at(.6), active: act.length / F, floor: quiet.length ? quiet[Math.floor(quiet.length * .5)] : -120, share, bands: share.map(dB), width: Math.sqrt(side / (mid + side + 1e-12)), flux: hits ? flux / hits : 0, voiced: tried ? voiced / tried : 0, pitch: pitches.length ? pitches[pitches.length >> 1] : 0, sib: body ? sib / body : 0, frames, sec: n / sr };
}

// ---------- what is each track? ----------
const NAMES = [['adlib', /ad.?lib|hype|\bads?\b/i], ['back', /back|\bbv|\bbgv?\b|harmon|choir|double|\bdub|stack|\bhook ?[2-9]/i], ['kick', /kick|\bbd\b/i], ['bass', /808|bass|\bsub\b/i], ['drums', /drum|perc|snare|clap|hat|cymbal|loop.?beat|break/i], ['beat', /beat|instrumental|\binst\b|backing track|type beat|prod\b|minus|karaoke/i], ['lead', /vocal|\bvox|\bvoc\b|lead|verse|hook|chorus|rap|sing|\bmain\b/i], ['music', /guitar|piano|keys|synth|pad|string|organ|flute|sax|violin|pluck|melod|chord|brass|horn|bell|lead synth/i]];
export function guessRoles(list) { // list: [{ id, name, type, inst, f }]
  const out = {}, voices = [];
  for (const t of list) {
    const f = t.f, S = f.share, low = S[0] + S[1]; let r = null; const auto = /^(voice \/ audio|instrument|drum machine|sampler|take)\s*\d*$/i.test(t.name);
    if (!auto) for (const [k, re] of NAMES) if (re.test(t.name)) { r = k; break; }
    if (t.type === 'drum') r = r === 'kick' ? 'kick' : 'drums'; else if (t.type === 'inst') r = r === 'bass' || /bass|808/i.test(t.inst) ? 'bass' : r && r !== 'lead' && !['beat', 'drums', 'adlib', 'back'].includes(r) ? r : /choir/i.test(t.inst) ? 'back' : 'music';
    else if (r === 'back' && low > .5) r = 'beat';
    if (!r) {
      const wide = f.width > .12, busy = f.active > .8, voice = f.voiced > .42 && low < .72 && f.pitch > 75 && f.pitch < 700 && !wide;
      if (low > .8 && f.bands[4] < -20) r = f.flux > .5 && f.active < .5 ? 'kick' : 'bass'; else if (voice) r = 'lead'; else if (busy && low > .22 && (wide || f.flux > .2)) r = 'beat'; else if (f.voiced < .2 && f.flux > .33) r = 'drums'; else if (wide || f.voiced > .75) r = 'music'; else r = f.voiced > .25 && low < .6 ? 'lead' : busy ? 'beat' : 'music';
    }
    out[t.id] = r; if (r === 'lead') voices.push({ t, auto });
  }
  // Only one voice leads at a time. Shorter ones over the lead are ad-libs, longer ones back it up.
  if (voices.length > 1) {
    const score = v => v.t.f.active * v.t.f.sec * Math.pow(10, clamp(v.t.f.lufs + 30, -20, 10) / 40) * (/lead|main/i.test(v.t.name) ? 4 : 1), best = voices.reduce((a, b) => score(b) > score(a) ? b : a);
    for (const v of voices) { if (v === best || /lead|main|verse|hook|chorus/i.test(v.t.name)) continue; const a = best.t.f.frames, b = v.t.f.frames; let both = 0, on = 0; for (let i = 0; i < b.length; i++) if (b[i]) { on++; if (a[i]) both++; } let runs = 0; for (let i = 0; i < b.length; i++) if (b[i] && !b[i - 1] && !b[i - 2] && !b[i - 3]) runs++; const short = v.t.f.active < best.t.f.active * .45, sec = v.t.f.sec * v.t.f.active / Math.max(1, runs); if (short && (on && both / on > .3 || sec < 2)) out[v.t.id] = 'adlib'; else if (on && both / on > .3) out[v.t.id] = 'back'; }
  }
  return out;
}

// ---------- styles ----------
// Levels are in dB around the lead voice. send is how much voice goes to the shared reverb.
export const GENRES = {
  'Hip-Hop': { about: 'Voice up front, punchy drums, short space', beat: 0, drums: 1, bass: 1, music: -1, back: 0, pres: 1, air: 1, warm: .5, comp: 1, send: .1, size: 1.1, tone: 5500, delay: .07, time: '1/4', wide: 1, master: 'Balanced', loud: -10 },
  Trap: { about: 'Heavy 808, crisp voice, echoes on the ends', beat: .5, drums: 1.5, bass: 2.5, music: -2, back: 0, pres: 1.5, air: 2, warm: 0, comp: 1.2, send: .12, size: 1.6, tone: 5000, delay: .12, time: '1/4', wide: 1.2, master: 'Loud', loud: -9 },
  'R&B': { about: 'Smooth, warm voice with lush space', beat: -1, drums: -.5, bass: .5, music: 0, back: 1.5, pres: .5, air: 2.5, warm: 1.5, comp: .8, send: .22, size: 2.4, tone: 6000, delay: .1, time: '1/8 dotted', wide: 1.3, master: 'Warm', loud: -11 },
  Pop: { about: 'Bright, wide and polished', beat: -.5, drums: .5, bass: 0, music: 0, back: 1, pres: 1.5, air: 3, warm: 0, comp: 1.1, send: .17, size: 1.9, tone: 7500, delay: .08, time: '1/8 dotted', wide: 1.4, master: 'Crisp', loud: -10 },
  Drill: { about: 'Dark, sliding bass and a dry, close voice', beat: .5, drums: 1, bass: 2.5, music: -2, back: -.5, pres: 1.5, air: .5, warm: 0, comp: 1.3, send: .07, size: 1.2, tone: 4000, delay: .08, time: '1/8', wide: 1, master: 'Loud', loud: -9 },
  Rap: { about: 'Every word clear, almost no reverb', beat: -.5, drums: .5, bass: .5, music: -1.5, back: -.5, pres: 2, air: 1, warm: 0, comp: 1.3, send: .05, size: .9, tone: 5000, delay: .05, time: '1/8', wide: .9, master: 'Balanced', loud: -10 },
  Afrobeat: { about: 'Lively percussion, round bass, airy voice', beat: 0, drums: 1.5, bass: 1, music: 0, back: 1, pres: 1, air: 2, warm: .5, comp: .9, send: .16, size: 1.8, tone: 6500, delay: .12, time: '1/8 dotted', wide: 1.3, master: 'Panorama', loud: -10 },
  'Lo-Fi': { about: 'Soft highs, warm mids, relaxed and quiet', beat: 0, drums: -1.5, bass: .5, music: 1, back: 0, pres: -1, air: -3, warm: 2, comp: .8, send: .2, size: 2, tone: 3000, delay: .08, time: '1/4', wide: .9, master: 'Cassette', loud: -14 },
  Custom: { about: 'Start neutral and steer it with the sliders and your own words', beat: 0, drums: 0, bass: 0, music: 0, back: 0, pres: 1, air: 1, warm: 0, comp: 1, send: .12, size: 1.6, tone: 6000, delay: .06, time: '1/4', wide: 1, master: 'Balanced', loud: -11 },
};
const EQ = { f: [110, 450, 2800, 8000] };
// How the bands of a finished sound usually sit, in dB of its total: low, low mid, presence, air.
const SHAPE = { lead: [-11, -4.5, -10, -22], back: [-14, -5, -10, -21], adlib: [-15, -5.5, -9.5, -21], beat: [-4, -8, -13, -21], drums: [-4, -10, -11, -16], kick: [-2, -11, -17, -26], bass: [-1.5, -8, -24, -40], music: [-11, -4.5, -11, -23] };
const COMP = { lead: [9, 3.5, 8, 140], back: [10, 4, 6, 140], adlib: [10, 4.5, 5, 110], beat: [4, 1.4, 25, 220], drums: [6, 2.2, 22, 120], kick: [5, 2.5, 20, 100], bass: [8, 3.5, 18, 180], music: [6, 2, 16, 180] };
const LEVEL = { lead: 0, back: -7, adlib: -6, beat: -1.5, drums: -3, kick: -4, bass: -4, music: -6 };

// ---------- your own words ----------
const WHO = [['adlib', /ad.?libs?/], ['back', /back(ing|ground|up)?[ -]?(vocals?|voices?|singers?)|harmon(y|ies)|doubles|\bbacks\b/], ['bass', /808s?|\bbass(line)?\b|low.?end|\bsubs?\b/], ['drums', /drums?|percussion|snares?|claps?|hi.?hats?|\bhats?\b|kicks?/], ['beat', /instrumental|\bbeat\b|backing track|\bmusic\b/], ['music', /guitars?|pianos?|\bkeys\b|synths?|strings|melod(y|ies)|instruments|\bpads?\b/], ['lead', /(lead |main )?(vocals?|voices?|\bvox\b|singing|rapping|\bme\b|lyrics|words)/], ['all', /everything|whole (song|mix|track)|overall|the (song|mix|track)|\bmaster\b/]];
const ACTS = [
  ['vol', /loud(er)?|turn(ed)? up|\bup\b(?! front)|raise|boost|stand out|more volume|higher volume|bring (out|up|forward)|up.?front|in front|on top|hear .*better|bigger|cut through/, 1], ['vol', /quiet(er)?|soft(er)?|turn(ed)? down|\bdown\b|lower\b(?! end)|too loud|less (loud|volume)|behind|in the background|sit back|tuck/, -1],
  ['clear', /clear(er|ly)?|clarity|crisp(y|er)?|presence|understand|articulate|sharper|intelligible/, 1], ['bright', /bright(er)?|air(y|ier)?|sparkle|shin(e|y)|open(er)?\b/, 1], ['bright', /dark(er)?|less (harsh|bright|sharp|treble)|too (harsh|bright|sharp)|harsh|smooth(er)?|sibilan|\bess(es)?\b|muffled? it/, -1],
  ['warm', /warm(er|th)?|full(er|ness)?|thick(er)?|\bbody\b|rich(er)?/, 1], ['warm', /mud(dy)?|boomy|thin(ner)?|less low.?mid|boxy/, -1], ['space', /space|spac(y|ious)|depth|reverb|\bwet(ter)?\b|roomy|\bhall\b|atmospher|dreamy|ambien|distan/, 1], ['space', /\bdry(er)?\b|less reverb|too (much|wet) ?(reverb)?|intimate|close(r)?\b/, -1],
  ['echo', /echo(es)?|delay|repeats?/, 1], ['wide', /wid(e|er|th|en)|stereo|spread|surround|left and right/, 1], ['wide', /narrow(er)?|\bmono\b|cent(er|re)(ed)?/, -1], ['punch', /hit(s|ting)? hard(er)?|hard(er)?\b|punch(y|ier)?|knock|slam|heav(y|ier)|thump|kick more|\bbump/, 1], ['low', /more (bass|low|sub)|deep(er)?\b|bass.?(y|ier)/, 1], ['low', /less (bass|low|sub)|too (bassy|much bass)/, -1],
  ['comp', /compress|steady|even(er)?\b|consistent|control(led)?|level out|glue/, 1], ['comp', /dynamic|natural|less compress|breathe/, -1], ['pro', /profession|studio|polish|radio|industry|\bclean(er)?\b|quality/, 1], ['blend', /blend|together|glue|cohesive|\bgel\b|\bfit\b|sit (well |better |right )?in/, 1],
];
const SAY = { vol: ['louder', 'quieter'], clear: ['clearer', 'less sharp'], bright: ['brighter', 'smoother'], warm: ['warmer', 'less muddy'], space: ['more space', 'drier'], echo: ['more echo', 'less echo'], wide: ['wider', 'more centered'], punch: ['hits harder', 'softer hits'], low: ['more low end', 'less low end'], comp: ['steadier', 'more natural'], pro: ['studio polish', 'rawer'], blend: ['blended together', 'more separate'] };
// Turns a description into changes. Returns { mods: { role: { act: amount } }, said: [readable lines], missed: true when nothing was understood }.
export function readPrompt(text) {
  const mods = {}, said = [], add = (r, a, v) => { const m = mods[r] ||= {}; m[a] = clamp((m[a] || 0) + v, -2.5, 2.5); }; let lastWho = null;
  const parts = (text || '').toLowerCase().replace(/[’]/g, "'").split(/[.!?;\n,]+|\b(?:and then|then|but|while|also|plus)\b|\band (?=(?:make|give|turn|add|put|the|my|keep|more|less|don't|do not)\b)/).map(s => s.trim()).filter(Boolean);
  for (let c of parts) {
    // "without overpowering the vocals": that part protects someone
    let guard = null; const g = c.match(/(without|not|don't|do not|never)\s+(?:\w+\s+)?(overpower|drown|cover|bury|hid|mask|fight|clash|compet|too loud over)\w*(.*)/); if (g) { guard = WHO.find(([, re]) => re.test(g[3]))?.[0] || 'lead'; c = c.slice(0, g.index); }
    const k = /\b(slight(ly)?|a (little|bit|touch)|little bit|subtle|somewhat|a tad)\b/.test(c) ? .5 : /\b(much|way|a lot|lots|very|really|super|huge|extreme(ly)?|tons?|max)\b/.test(c) ? 1.7 : 1;
    let who = WHO.filter(([, re]) => re.test(c)).map(x => x[0]); if (who.includes('lead') && (who.includes('back') || (who.includes('adlib') && !/vocals?.* and |and .*vocals?/.test(c)))) who = who.filter(r => r !== 'lead'); if (who.includes('all') && who.length > 1) who = who.filter(r => r !== 'all');
    const lowAct = /\b(more|less|too much) (bass|low.?end|sub)\b/.test(c); if (!who.length) who = [lastWho && !/^(more|less|add|no)\b/.test(c) ? lastWho : 'all'].flat(); else lastWho = who;
    const flip = /\b(less|no|not|don't|do not|without|reduce|remove|cut|fewer|take (off|out|away))\b/.test(c) && !/\bnot (clear|loud|wide|bright|punchy|warm|enough)|enough/.test(c); const found = [];
    for (const [a, re, v] of ACTS) { if (!re.test(c)) continue; if (found.some(f => f[0] === a)) continue; const own = v < 0 && /less|too|down|quiet|soft|lower|dry|dark|harsh|smooth|mud|narrow|mono|cent/.test(c.match(re)[0]); let d = own ? v : flip && !/less|too/.test(c.match(re)[0]) ? -v : v; if (a === 'warm' && v < 0) d = /\bless thin|not thin|too thin\b/.test(c) ? 1 : -1; if (a === 'vol' && v > 0 && found.some(f => f[0] === 'punch')) continue; found.push([a, d * k]); }
    if (/\bno (reverb|echo|delay)\b|remove .*(reverb|echo|delay)/.test(c)) for (const f of found) if (f[0] === 'space' || f[0] === 'echo') f[1] = -2.5;
    if (/\btoo (quiet|soft|low)\b/.test(c)) { const f = found.find(f => f[0] === 'vol'); if (f) f[1] = k; else found.push(['vol', k]); }
    if (/\btoo loud\b/.test(c)) { const f = found.find(f => f[0] === 'vol'); if (f) f[1] = -k; else found.push(['vol', -k]); }
    if (/\b(don'?t|do not|never)\b/.test(c)) for (const f of found) f[1] = -.5 * Math.sign(Math.abs(f[1]) ? (ACTS.find(q => q[0] === f[0] && q[1].test(c)) || [0, 0, 1])[2] : 1); // "don't make it louder" is a nudge the other way
    for (const [a, v] of found) for (const r of who) add(lowAct && a === 'low' ? 'bass' : r, a, v);
    if (guard && (found.length || who[0] !== 'all')) add(guard, 'safe', 1); if (found.length) said.push((who.map(r => r === 'all' ? 'Whole song' : r === 'lead' ? 'Vocals' : r === 'back' ? 'Backing vocals' : r === 'adlib' ? 'Ad-libs' : r === 'bass' ? 'Bass' : r === 'drums' ? 'Drums' : r === 'beat' ? 'Beat' : 'Instruments').join(' and ')) + ': ' + found.map(([a, v]) => SAY[a][v < 0 ? 1 : 0] + (Math.abs(v) >= 1.7 ? ' (a lot)' : Math.abs(v) <= .5 ? ' (slightly)' : '')).join(', ') + (guard ? ', with the ' + (guard === 'lead' ? 'vocals' : ROLES[guard]?.toLowerCase() || 'rest') + ' kept on top' : ''));
  }
  return { mods, said, missed: !!parts.length && !said.length };
}
// Checks what an outside service answers, so a strange reply can never break a mix.
export function checkMods(x) {
  const mods = {}, said = []; if (x && typeof x === 'object') { for (const r of [...Object.keys(ROLES), 'all']) for (const a in SAY) { const v = x.mods?.[r]?.[a]; if (Number.isFinite(v) && v) (mods[r] ||= {})[a] = clamp(v, -2.5, 2.5); } for (const s of Array.isArray(x.said) ? x.said : []) if (typeof s === 'string') said.push(s.slice(0, 160)); } return { mods, said, missed: !Object.keys(mods).length };
}

// ---------- deciding ----------
// tracks: [{ id, name, role, f, pan, stereo }]. Returns settings for each track, the shared reverb and mastering, plus the reasons.
export function decide(tracks, genre, mods = {}, dials = {}) {
  const G = { ...GENRES[genre] }, D = { vocals: 0, low: 0, space: 0, width: 0, loud: 0, ...(genre === 'Custom' ? dials : {}) }, lead = tracks.find(t => t.role === 'lead'), hasBass = tracks.some(t => t.role === 'bass'), hasBeat = tracks.some(t => t.role === 'beat'), music = tracks.filter(t => t.role === 'music'), out = {}, notes = [], M = (r, a) => (mods[r]?.[a] || 0) + (a === 'vol' ? 0 : mods.all?.[a] || 0) + (r === 'kick' ? mods.drums?.[a] || 0 : 0) + (isVoice(r) && r !== 'lead' && !['vol', 'wide'].includes(a) ? (mods.lead?.[a] || 0) * .4 : 0);
  let nb = 0, na = 0, nm = 0; const bigVox = mods.lead?.vol || 0;
  for (const t of tracks) {
    const r = t.role, f = t.f, V = isVoice(r), g = [], q = { role: r }, S = SHAPE[r];
    // level
    let lv = LEVEL[r] + (r === 'lead' ? D.vocals * .5 : V ? G.back : (r === 'kick' ? G.drums : G[r]) || 0) + M(r, 'vol') * 2.6; if (r === 'music') lv -= 5 * Math.log10(Math.max(1, music.length)); if (r === 'bass') lv += D.low * .5; if (!V && lead) lv -= (mods.lead?.safe ? 1 : 0) + D.vocals * .35; if ((r === 'bass' || r === 'drums' || r === 'kick') && M(r, 'punch')) lv += M(r, 'punch') * 1.4;
    if (hasBeat && (r === 'drums' || r === 'bass' || r === 'music')) lv -= 2; // the beat already has these
    if (M(r, 'blend') > 0 && lead) lv += r === 'lead' ? -.7 : .5; q.target = -18 + clamp(lv, -18, 9);
    // tone: compare with how this kind of sound usually sits
    const b = f.bands, share = f.share, have = [dB(share[0] + share[1]), dB(share[2]), dB(share[4]), dB(share[5] + share[6])], lim = r === 'beat' ? 2 : 4.5; let e = have.map((v, i) => { const d = clamp((S[i] - v) * .4, -lim, i === 3 && b[6] < -45 ? 1 : lim * .75); return Math.abs(d) < .7 ? 0 : d; }); e = e.map((v, i) => have[i] < -36 ? Math.min(0, v) : v); if (r === 'bass') e[3] = Math.min(0, e[3]); if (r === 'music' && (hasBass || hasBeat)) e[0] = Math.min(0, e[0]); if (V) e[0] = Math.min(0, e[0]);
    if (V) { e[2] += G.pres * (r === 'lead' ? 1 : .5); e[3] += G.air * .8; e[1] += G.warm * .5; } else if (r !== 'bass' && r !== 'kick' && G.air < 0) e[3] += G.air * .7;
    e[2] += M(r, 'clear') * 1.8 + M(r, 'pro') * .6; e[1] += M(r, 'warm') * 1.8 - M(r, 'clear') * .9 - M(r, 'pro') * .6; e[3] += M(r, 'bright') * 2.4 + M(r, 'pro') * .9; if (M(r, 'bright') < 0) e[2] += M(r, 'bright') * 1.2; e[0] += M(r, 'low') * 2.4 + (r === 'bass' || r === 'kick' || r === 'drums' ? M(r, 'punch') * 1.6 + D.low * .3 : 0);
    let cut = V ? r === 'lead' ? f.pitch && f.pitch < 130 ? 75 : 95 : 140 : r === 'music' ? hasBass || hasBeat ? 120 : 50 : r === 'beat' ? 24 : r === 'bass' ? 28 : 30;
    // make room for the voice where both are strong
    if (lead && !V && r !== 'bass' && r !== 'kick') { const a = lead.f.frames, c = f.frames; let both = 0, on = 0; for (let i = 0; i < a.length; i++) if (a[i]) { on++; if (c[i]) both++; } const mask = clamp(((q.target + have[2]) - (-18 + dB(lead.f.share[4])) + 11) / 12, 0, 1) * (on ? both / on : 0), d = mask * (r === 'beat' ? 2.6 : 3.6) + Math.max(0, M('lead', 'clear')) * .6 * (on ? both / on : 0); if (d > .5) { e[2] -= d; notes.push([t.id, `Made room for the voice (${d.toFixed(1)} dB at 2.8 kHz)`]); } }
    if ((r === 'beat' || r === 'drums') && hasBass && f.share[0] + f.share[1] > .4) { e[0] -= 1.5; g.push('Less low end, so it does not fight the bass'); }
    q.eq = { cut, low: 0, lm: 0, hm: 0, high: 0 };['low', 'lm', 'hm', 'high'].forEach((k, i) => q.eq[k] = Math.round(clamp(e[i], -7, 6) * 10) / 10);
    const big = q.eq, words = [[big.lm, 'low mids', 'mud'], [big.hm, 'presence', 'harshness'], [big.high, 'air', 'sharp highs'], [big.low, 'low end', 'boom']].filter(x => Math.abs(x[0]) >= 1.2).map(([v, up, dn]) => v > 0 ? `+${v} dB ${up}` : `${v} dB ${dn}`); if (words.length) g.push('EQ: ' + words.join(', '));
    // dynamics
    const [dep, ra, at, rel] = COMP[r], amt = clamp(G.comp * (V ? 1 : .9) + M(r, 'comp') * .4 + M(r, 'pro') * .15 + (V ? clamp((f.range - 12) / 14, -.3, .5) : 0), .2, 2.2), pu = r === 'drums' || r === 'kick' || r === 'bass' ? M(r, 'punch') : 0;
    q.comp = { thresh: Math.round(clamp(f.p90 - dep * amt, -58, -4) * 10) / 10, ratio: Math.round((1 + (ra - 1) * amt) * 10) / 10, attack: Math.round(at * (1 + Math.max(0, pu) * .7)), release: rel, out: 0 }; if (q.comp.ratio > 1.8) g.push(`Compression ${q.comp.ratio}:1 for ${f.range > 16 && V ? 'an uneven performance' : 'a steady level'}`);
    q.gate = V && f.floor > -72 && f.p50 - f.floor > 22 && f.active < .93 ? Math.round(clamp(f.floor + 9, -80, f.p10 - 6)) : null; if (q.gate != null) g.push('Noise gate for the background noise between words');
    q.deess = V ? clamp((f.sib - .03) * 5 + Math.max(0, q.eq.high) * .06 + Math.max(0, -M(r, 'bright')) * .2, 0, .8) : 0; if (q.deess < .18) q.deess = 0; else g.push('De-esser for sharp S sounds');
    // space
    const sp = M(r, 'space') + (V ? D.space * .3 : 0), base = r === 'lead' ? G.send : r === 'back' ? G.send * 1.5 + .04 : r === 'adlib' ? G.send * 1.7 + .05 : r === 'music' ? G.send * .5 : r === 'drums' && !hasBeat ? G.send * .2 : 0; q.send = Math.round(clamp(sp <= -2.4 ? 0 : base * Math.pow(1.6, sp) + (sp > 0 && r !== 'bass' && r !== 'kick' ? sp * .035 : 0), 0, .7) * 100) / 100;
    const ec = M(r, 'echo') + sp * .3; q.delay = { mix: V ? Math.round(clamp((r === 'adlib' ? G.delay * 2 + .04 : r === 'lead' ? G.delay : G.delay * .5) * Math.pow(1.7, ec) + Math.max(0, M(r, 'echo')) * .06, 0, .5) * (M(r, 'echo') <= -2.4 ? 0 : 1) * 100) / 100 : Math.max(0, Math.round(M(r, 'echo') * 8) / 100), time: G.time, fb: r === 'adlib' ? .42 : .3, tone: Math.min(4500, G.tone), width: r === 'lead' ? .4 : .8 };
    if (q.send >= .08) g.push(`Reverb ${Math.round(q.send * 100)}%`); if (q.delay.mix >= .05) g.push(`Echo ${G.time}, ${Math.round(q.delay.mix * 100)}%`);
    // placement
    const wd = clamp(G.wide + M(r, 'wide') * .35 + D.width * .06, 0, 2), sideOf = n => n % 2 ? 1 : -1; q.pan = 0; q.chorus = 0; q.width = 1;
    if (r === 'adlib') { q.pan = sideOf(na++) * clamp(.38 * wd, 0, .8); q.chorus = clamp(.1 * wd + Math.max(0, M(r, 'wide')) * .16, 0, .5); } else if (r === 'back') { q.pan = sideOf(nb++) * clamp((.3 + .12 * (nb >> 1)) * wd, 0, .85); q.chorus = clamp(.12 * wd, 0, .4); } else if (r === 'music') { q.pan = music.length > 1 ? sideOf(nm++) * clamp((.18 + .1 * (nm >> 1)) * wd, 0, .6) : 0; } else if (r === 'lead' && M(r, 'wide') > 0) q.chorus = clamp(M(r, 'wide') * .12, 0, .3);
    if (f.width > .04 && r !== 'bass' && r !== 'kick') q.width = clamp(1 + (wd - 1) * .6, .3, 1.7); if (r === 'bass' || r === 'kick') q.width = .3; q.pan = Math.round(q.pan * 100) / 100; if (q.pan) g.push(`Placed ${Math.round(Math.abs(q.pan) * 100)}% ${q.pan < 0 ? 'left' : 'right'}`); q.chorus = Math.round(q.chorus * 100) / 100;
    out[t.id] = q; for (const s of g) notes.push([t.id, s]);
  }
  const glue = (mods.all?.blend || 0) + (mods.lead?.blend || 0) + (mods.beat?.blend || 0); return { genre, tracks: out, notes, space: { size: Math.round(clamp(G.size + D.space * .15 + (mods.all?.space || 0) * .4, .6, 3.2) * 10) / 10, tone: G.tone }, master: { preset: G.master, intensity: clamp(Math.round(5 + glue * .6 + (mods.all?.pro || 0)), 2, 8), loud: clamp(G.loud + (mods.all?.vol || 0) * 1.5 + D.loud * .4, -16, -7), input: 0, low: clamp((mods.all?.low || 0) * 1.5, -5, 5), mid: 0, high: clamp((mods.all?.bright || 0) * 1.5, -5, 5) }, lift: bigVox };
}

// ---------- turning decisions into effects ----------
const lerp = (a, b, k) => a + (b - a) * k, gain = v => Math.pow(10, v / 20), toDb = v => 20 * Math.log10(Math.max(v, 1e-4));
// k is the intensity from 0 to 1. The list of effects only depends on the plan, so moving k never rebuilds the sound.
export function effects(id, q, k) {
  const f = (type, p) => ({ id: 'ai' + type + id, type, on: true, ai: 1, p }), o = [], E = q.eq, C = q.comp;
  if (q.gate != null) o.push(f('gate', { thresh: lerp(-80, q.gate, k), release: 160 }));
  o.push(f('eq', { cut: Math.exp(lerp(Math.log(20), Math.log(E.cut), k)), low: E.low * k, lm: E.lm * k, hm: E.hm * k, high: E.high * k, lf: EQ.f[0], lmf: EQ.f[1], hmf: EQ.f[2], hf: EQ.f[3] }));
  if (q.deess) o.push(f('deess', { freq: 5800, amt: q.deess * k }));
  o.push(f('comp', { thresh: C.thresh, ratio: lerp(1, C.ratio, k), attack: C.attack, release: C.release, out: C.out * k }));
  if (q.chorus) o.push(f('chorus', { rate: .5, depth: .35, mix: q.chorus * k })); if (q.width !== 1) o.push(f('width', { w: lerp(1, q.width, k) })); if (q.delay.mix) o.push(f('delay', { ...q.delay, mix: q.delay.mix * k })); return o;
}
// The song without anything EmberNeer added before.
export function strip(p) {
  if (!p.ai) return p; const was = p.ai.before, q = { ...p, tracks: p.tracks.map(t => { const b = was.tracks[t.id], { send, ...rest } = t, o = { ...rest, fx: t.fx.filter(f => !f.ai) }; return b ? { ...o, vol: b.vol, pan: b.pan } : o; }), master: { ...was.master } }; delete q.ai; delete q.space; return q;
}
// The song with the plan on it. The song you give is not changed.
export function dress(song, plan, k = 1) {
  const p = strip(song), M = plan.master, tracks = p.tracks.map(t => { const q = plan.tracks[t.id]; if (!q) return t; return { ...t, vol: gain(lerp(toDb(t.vol), toDb(q.vol), k)), pan: lerp(t.pan, q.pan, k), send: q.send * k, fx: [...t.fx, ...effects(t.id, q, k)] }; });
  return { ...p, tracks, space: { ...plan.space }, master: { ...p.master, on: true, preset: M.preset, intensity: M.intensity * k, input: M.input * k, low: M.low * k, mid: M.mid * k, high: M.high * k, vol: p.master.vol } };
}
