// Sound effects, all synthesised with Web Audio: no audio files, so they work offline.
//
// Two kinds:
//   voices   - a continuous rub (pen on paper, eraser, a page being turned) whose loudness and tone
//              follow how fast and how hard the hand moves, and which fades out when it stops
//   one-shots - short sounds (book lifted, cover closed, button pressed)
const KEY = 'shelf-sound';
const prefs = Object.assign(
  { on: true, writing: true, volume: 0.6 },
  (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (_) { return {}; } })()
);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const vary = (v, by = 0.12) => v * (1 + (Math.random() - 0.5) * 2 * by);   // no two real sounds are identical

let ctx = null, out = null, buffers = null;

// ------------------------------------------------------------------ setup
function start() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  // "ambient" respects the silent switch and mixes with music that is already playing
  try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch (_) {}
  ctx = new AC({ latencyHint: 'interactive' });
  out = ctx.createGain();
  out.gain.value = level();
  const limit = ctx.createDynamicsCompressor();
  limit.threshold.value = -10; limit.ratio.value = 12; limit.attack.value = 0.002; limit.release.value = 0.12;
  out.connect(limit).connect(ctx.destination);

  const n = Math.floor(ctx.sampleRate * 1.7);
  const make = (fill) => { const b = ctx.createBuffer(1, n, ctx.sampleRate); fill(b.getChannelData(0)); return b; };
  buffers = {
    // smooth: soft hiss, for wet and slick tools
    smooth: make((d) => { let l = 0; for (let i = 0; i < n; i++) { l = l * 0.55 + (Math.random() * 2 - 1) * 0.45; d[i] = l; } }),
    // grain: hiss broken up by the tooth of the paper, for dry tools
    grain: make((d) => { let e = 0; for (let i = 0; i < n; i++) { if (Math.random() < 0.011) e = 0.35 + Math.random() * 0.9; e *= 0.992; d[i] = (Math.random() * 2 - 1) * (0.16 + e) * 0.8; } }),
  };
}
const level = () => (prefs.on ? prefs.volume * prefs.volume * 2.5 : 0);

// Browsers only allow sound after a touch or key press; iPadOS also pauses it after calls, Siri, etc.
function unlock() {
  if (!prefs.on || document.hidden) return;
  if (!ctx) start();
  if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
}
for (const t of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(t, unlock, { capture: true, passive: true });
document.addEventListener('visibilitychange', () => { if (document.hidden && ctx && ctx.state === 'running') ctx.suspend().catch(() => {}); });

const ready = () => prefs.on && ctx && buffers;

// ------------------------------------------------------------------ voices
// buf: noise colour, f: tone (Hz), up: how much brighter when fast, q: how focused, g: loudness
const VOICES = {
  sketch:   { buf: 'grain',  f: 2500, up: 1500, q: 0.7, g: 0.55 },
  ink:      { buf: 'smooth', f: 3600, up: 1500, q: 0.9, g: 0.27 },
  callig:   { buf: 'grain',  f: 4300, up: 1200, q: 1.3, g: 0.34 },
  marker:   { buf: 'smooth', f: 1900, up: 1100, q: 1.6, g: 0.42 },
  charcoal: { buf: 'grain',  f: 1500, up: 1100, q: 0.6, g: 0.75 },
  paint:    { buf: 'smooth', f: 1000, up: 900,  q: 0.6, g: 0.4 },
  water:    { buf: 'smooth', f: 620,  up: 600,  q: 0.7, g: 0.36 },
  spray:    { buf: 'smooth', f: 5200, up: 300,  q: 0.4, g: 0.5, even: true },
  texture:  { buf: 'grain',  f: 1300, up: 900,  q: 0.7, g: 0.5 },
  nature:   { buf: 'grain',  f: 2100, up: 900,  q: 0.7, g: 0.32 },
  light:    { buf: 'smooth', f: 5000, up: 1500, q: 2,   g: 0.3 },
  lines:    { buf: 'smooth', f: 3200, up: 1300, q: 0.9, g: 0.22 },
  eraser:   { buf: 'grain',  f: 760,  up: 500,  q: 0.7, g: 0.9 },
  page:     { buf: 'grain',  f: 1500, up: 1900, q: 0.5, g: 0.5 },
};
let voice = null;
function voiceStart(name, rough = 0) {
  voiceStop();
  if (!ready()) return;
  const V = VOICES[name] || VOICES.ink;
  const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
  src.buffer = buffers[V.buf]; src.loop = true;
  src.playbackRate.value = vary(1, 0.06);
  filter.type = 'bandpass'; filter.frequency.value = V.f; filter.Q.value = V.q;
  gain.gain.value = 0;
  src.connect(filter).connect(gain).connect(out);
  src.start(0, Math.random() * 1.5);
  voice = { V, src, filter, gain, rough };
}
// speed 0..1, pressure 0..1. Silent again shortly after the last call.
function voiceMove(speed, pressure = 0.5) {
  if (!voice || !ctx) return;
  const { V, filter, gain, rough } = voice, t = ctx.currentTime;
  const s = clamp(speed, 0, 1);
  const g = V.g * (V.even ? 0.7 + 0.3 * s : Math.pow(s, 0.7)) * (0.35 + 0.85 * pressure) * (1 + rough * 0.8);
  filter.frequency.setTargetAtTime(V.f + V.up * s, t, 0.03);
  gain.gain.cancelScheduledValues(t);
  gain.gain.setTargetAtTime(g, t, 0.012);
  gain.gain.setTargetAtTime(0, t + 0.07, 0.035);
}
function voiceStop() {
  if (!voice) return;
  const { src, gain } = voice, t = ctx.currentTime;
  voice = null;
  gain.gain.cancelScheduledValues(t);
  gain.gain.setTargetAtTime(0, t, 0.02);
  src.stop(t + 0.15);
}

// ------------------------------------------------------------------ one-shot building blocks
// A puff of noise; f may be a list of tones to sweep through.
function puff({ at = 0, dur = 0.1, buf = 'smooth', f = 1000, q = 0.7, g = 0.3, attack = 0.004, type = 'bandpass' }) {
  const t = ctx.currentTime + at, src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
  src.buffer = buffers[buf]; src.loop = true;
  filter.type = type; filter.Q.value = q;
  const tones = [].concat(f).map((v) => vary(v));
  filter.frequency.setValueAtTime(tones[0], t);
  tones.slice(1).forEach((v, i) => filter.frequency.linearRampToValueAtTime(v, t + (dur * (i + 1)) / (tones.length - 1)));
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(vary(g, 0.1), t + attack);
  gain.gain.exponentialRampToValueAtTime(0.0005, t + dur);
  src.connect(filter).connect(gain).connect(out);
  src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.02);
}
// The body of a knock or thud: a low tone that drops as it dies away.
function thud({ at = 0, dur = 0.12, from = 160, to = 80, g = 0.4 }) {
  const t = ctx.currentTime + at, osc = ctx.createOscillator(), gain = ctx.createGain();
  osc.frequency.setValueAtTime(vary(from, 0.06), t);
  osc.frequency.exponentialRampToValueAtTime(to, t + dur);
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(g, t + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0005, t + dur);
  osc.connect(gain).connect(out);
  osc.start(t); osc.stop(t + dur + 0.02);
}

const SHOTS = {
  // controls
  tap: () => { puff({ dur: 0.028, f: 2300, q: 1.2, g: 0.22, attack: 0.001 }); thud({ dur: 0.03, from: 420, to: 260, g: 0.06 }); },
  pick: () => { puff({ dur: 0.035, f: 1700, q: 1.6, g: 0.35, attack: 0.001 }); thud({ dur: 0.05, from: 330, to: 190, g: 0.14 }); puff({ at: 0.05, dur: 0.03, f: 2600, q: 1.4, g: 0.14, attack: 0.001 }); },
  // paper
  turn: () => { puff({ dur: 0.62, buf: 'grain', f: [900, 2600, 3400, 1500], q: 0.5, g: 0.5, attack: 0.2 }); puff({ at: 0.1, dur: 0.4, f: [500, 1100, 600], g: 0.16, attack: 0.15 }); },
  settle: () => { puff({ dur: 0.16, buf: 'grain', f: [1500, 600], q: 0.5, g: 0.3 }); puff({ dur: 0.09, f: 320, q: 0.5, g: 0.35, type: 'lowpass' }); },
  crumple: () => { for (let i = 0; i < 16; i++) puff({ at: i * 0.034 + Math.random() * 0.03, dur: 0.03 + Math.random() * 0.08, buf: 'grain', f: 1400 + Math.random() * 3200, q: 0.9, g: 0.25 + Math.random() * 0.45, attack: 0.002 }); },
  // books
  slide: () => puff({ dur: 0.3, buf: 'grain', f: [500, 1000, 700], q: 0.6, g: 0.42, attack: 0.07 }),
  open: () => {
    // the spine gives a few small creaks, then the pages breathe
    for (let i = 0; i < 6; i++) puff({ at: 0.05 + i * 0.045 + Math.random() * 0.02, dur: 0.035, f: 480 + i * 45, q: 5, g: 0.35, attack: 0.003 });
    puff({ at: 0.2, dur: 0.55, buf: 'grain', f: [700, 1800, 900], q: 0.5, g: 0.24, attack: 0.22 });
  },
  rest: () => { thud({ dur: 0.12, from: 130, to: 70, g: 0.28 }); puff({ dur: 0.08, f: 500, type: 'lowpass', g: 0.3 }); },
  shut: () => { thud({ dur: 0.2, from: 150, to: 52, g: 0.6 }); puff({ dur: 0.13, f: 900, q: 0.5, type: 'lowpass', g: 0.6 }); puff({ at: 0.012, dur: 0.18, buf: 'grain', f: [2200, 800], g: 0.2 }); },
  tick: () => puff({ dur: 0.022, f: 1500, q: 2, g: 0.5, attack: 0.001 }),
};
// A book set down on the shelf; the knock depends on what the shelf is made of.
SHOTS.place = (material) => {
  const [from, to, dur, f, g] = { wood: [210, 120, 0.11, 900, 0.4], marble: [420, 300, 0.05, 2600, 0.3], plain: [170, 100, 0.09, 650, 0.38] }[material] || [210, 120, 0.11, 900, 0.4];
  thud({ dur, from, to, g }); puff({ dur: dur * 0.6, f, q: 1.2, g: 0.4, attack: 0.001 });
  thud({ at: 0.075, dur: dur * 0.7, from: from * 1.1, to, g: g * 0.3 });
};

let lastTick = 0;
export const Sound = {
  get prefs() { return { ...prefs }; },
  set(change) {
    Object.assign(prefs, change);
    try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch (_) {}
    if (!prefs.on) voiceStop(); else unlock();
    if (out) out.gain.setTargetAtTime(level(), ctx.currentTime, 0.02);
  },
  play(name, arg) {
    if (!ready() || document.hidden) return;
    if (name === 'tick') { const now = performance.now(); if (now - lastTick < 45) return; lastTick = now; }
    SHOTS[name](arg);
  },
  // name: a pen set id, 'eraser' or 'page'; rough 0..1 for textured paper
  rub(name, rough) { if (name === 'page' || prefs.writing) voiceStart(name, rough); },
  move: voiceMove,
  stop: voiceStop,
};
