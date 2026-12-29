// iPhone and iPad only: turns holds and double-taps into the right-clicks and double-clicks the studio already understands.
import { eng } from './engine.js';

// iPhones start sound only from a finished tap, and stop it after calls or when the screen locks.
for (const k of ['pointerup', 'touchend', 'click']) addEventListener(k, () => { if (eng.ctx.state !== 'running') eng.ctx.resume().catch(() => { }); }, true);

let hold = 0, start = null, last = { t: 0, x: 0, y: 0 }, mute = 0, touched = 0;
const send = (type, el, x, y) => { const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, view: window }); el.dispatchEvent(e); return e.defaultPrevented; };
const drop = () => { clearTimeout(hold); hold = 0; };
addEventListener('pointerdown', e => {
  drop(); if (e.pointerType !== 'touch') return; touched = Date.now(); if (!e.isPrimary) { start = null; return; }
  start = { x: e.clientX, y: e.clientY, el: e.target, id: e.pointerId }; if (e.target.closest('input,textarea,select,.piano,.pads,.knob')) return;
  hold = setTimeout(() => {
    const s = start; hold = 0; if (!s) return;
    if (send('contextmenu', s.el, s.x, s.y)) { mute = Date.now() + 60000; start = null; s.el.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: s.id, pointerType: 'touch' })); }
  }, 480);
}, true);
addEventListener('pointermove', e => { if (start && e.pointerId === start.id && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8) { drop(); start = null; } }, true);
addEventListener('pointercancel', e => { if (e.isTrusted) { drop(); start = null; } }, true);
addEventListener('pointerup', e => {
  drop(); if (e.pointerType !== 'touch') return; if (mute) mute = Date.now() + 60; const s = start; start = null; if (!s) return;
  const n = Date.now(); if (n - last.t < 320 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 26) { last.t = 0; setTimeout(() => s.el.isConnected && send('dblclick', s.el, e.clientX, e.clientY)); } else last = { t: n, x: e.clientX, y: e.clientY };
}, true);
// The tap that ends a hold must not also press what is under it.
addEventListener('click', e => { if (mute && e.isTrusted) { if (Date.now() < mute) { e.stopPropagation(); e.preventDefault(); } mute = 0; } }, true);
// Some browsers send their own versions as well. Only ours count after a touch.
for (const k of ['contextmenu', 'dblclick']) addEventListener(k, e => { if (e.isTrusted && Date.now() - touched < 1500) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
document.addEventListener('gesturestart', e => e.preventDefault());

// Works offline once opened, when hosted as its own site.
if (!window.claude && !document.querySelector('meta[name=emberdeck-live]') && 'serviceWorker' in navigator && document.querySelector('link[rel=manifest]')) navigator.serviceWorker.register('sw.js').catch(() => { });
