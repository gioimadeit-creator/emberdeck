import * as D from './dsp.js';
import { features } from './automix.js';
const jobs = {
  stretch: a => D.stretch(a.chs, a.sr, a.v), pitch: a => D.pitchShift(a.chs, a.sr, a.v),
  clean: (a, p) => D.cleanVoice(a.chs, a.v, p), split: (a, p) => D.splitStems(a.chs, a.sr, p),
  key: a => D.detectKey(D.mono(a.chs), a.sr), loud: a => D.loudness(a.chs, a.sr), wav: a => D.encodeWav(a.chs, a.sr, a.v),
  notes: a => { const pitch = D.trackPitch(D.mono(a.chs), a.sr); return { pitch, notes: D.findNotes(pitch) }; },
  features: a => features(a),
  retune: a => D.renderRetune(a.chs, a.sr, a.pitch, a.notes),
};
onmessage = e => {
  const { id, job, args } = e.data;
  try { postMessage({ id, ok: jobs[job](args, v => postMessage({ id, p: v })) }); } catch (err) { postMessage({ id, err: String(err) }); }
};
