// Everything grainy, generated in code: brush dab shapes and paper textures. No image files.
export const hash = (i, seed) => { const x = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453; return x - Math.floor(x); };

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
// Small seeded generator, so textures are identical on every device and every visit.
const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
// Smooth noise 0..1 that repeats every `cells` cells, so tiles join without a seam.
function noise(cells, seed) {
  const r = rng(seed), g = new Float32Array(cells * cells);
  for (let i = 0; i < g.length; i++) g[i] = r();
  return (u, v) => {
    const x = (((u % 1) + 1) % 1) * cells, y = (((v % 1) + 1) % 1) * cells;
    const x0 = Math.floor(x) % cells, y0 = Math.floor(y) % cells, x1 = (x0 + 1) % cells, y1 = (y0 + 1) % cells;
    let fx = x - Math.floor(x), fy = y - Math.floor(y);
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const a = g[y0 * cells + x0], b = g[y0 * cells + x1], c = g[y1 * cells + x0], d = g[y1 * cells + x1];
    return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
  };
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ------------------------------------------------------------------ brush dabs
const TAU = Math.PI * 2;
// per-pixel shapes: (x, y in -1..1, d distance from centre, white noise 0..1, smooth noise fn) -> opacity
const PIXEL = {
  grain: { n: 4, size: 64, f: (x, y, d, r) => Math.min(1, (1 - d) * 2.2) * (r < 0.5 ? r * 0.5 : 0.35 + 0.65 * r) },
  soft: { n: 2, size: 64, f: (x, y, d, r) => Math.pow(1 - d, 1.4) * (0.82 + 0.18 * r) },
  air: { n: 1, size: 128, f: (x, y, d) => Math.max(0, Math.exp(-d * d * 4.5) - 0.011) },
  hard: { n: 1, size: 96, f: (x, y, d) => clamp((1 - d) * 14, 0, 1) },
  charcoal: { n: 4, size: 96, f: (x, y, d, r, s) => clamp((1 - d) * 3, 0, 1) * clamp((s(x * 2, y * 2) - 0.42) * 6, 0, 1) * (0.35 + 0.65 * r) },
  chalk: { n: 4, size: 96, f: (x, y, d, r, s) => clamp((1 - d + (s(x, y) - 0.5) * 0.5) * 6, 0, 1) * (r > 0.42 ? 0.5 + r * 0.5 : 0.04) },
  sponge: { n: 4, size: 96, f: (x, y, d, r, s) => clamp((0.95 - d + (s(x, y) - 0.5) * 0.7) * 7, 0, 1) * clamp((s(x * 1.7 + 0.3, y * 1.7) - 0.28) * 7, 0, 1) },
  blot: { n: 4, size: 96, f: (x, y, d, r, s) => clamp((0.72 - d + (s(x * 0.8, y * 0.8) - 0.5) * 0.7) * 12, 0, 1) },
  wash: { n: 4, size: 128, f: (x, y, d, r, s) => clamp((0.86 - d + (s(x * 0.6, y * 0.6) - 0.5) * 0.5) * 5, 0, 1) * (0.55 + 0.45 * s(x, y)) },
  ring: { n: 4, size: 128, f: (x, y, d, r, s) => { const e = 0.84 - d + (s(x * 0.6, y * 0.6) - 0.5) * 0.4; return clamp(e * 16, 0, 1) * (0.25 + 0.75 * Math.exp(-Math.max(0, e) * 11)); } },
  cloud: { n: 4, size: 128, f: (x, y, d, r, s) => Math.pow(clamp(1 - d, 0, 1), 0.9) * clamp((s(x * 0.6, y * 0.6) - 0.2) * 1.6, 0, 1) },
  slab: { n: 1, size: 96, box: true, f: (x, y, d, r, s) => (Math.abs(y) > 0.16 || Math.abs(x) > 0.96 ? 0 : 0.35 + 0.65 * s(x * 1.5, 0.3)) },
};
// drawn shapes: (ctx scaled so the dab is 2 x 2 around the centre, random)
const dots = (n, lo, hi, reach = 0.95) => (c, r) => {
  for (let i = 0; i < n; i++) {
    const a = r() * TAU, d = Math.pow(r(), 0.6) * reach, s = lo + (hi - lo) * Math.pow(r(), 3);
    c.globalAlpha = 0.5 + 0.5 * r();
    c.beginPath(); c.arc(Math.cos(a) * d * (1 - s), Math.sin(a) * d * (1 - s), s, 0, TAU); c.fill();
  }
};
const lines = (c, n, w) => {
  c.lineWidth = w;
  for (let i = 0; i < n; i++) { const x = -1 + (2 * (i + 0.5)) / n; c.beginPath(); c.moveTo(x - 0.12, -0.9); c.lineTo(x + 0.12, 0.9); c.stroke(); }
};
const bristles = (count, gaps) => (c, r) => {      // hairs laid across the stroke; dragging them makes streaks
  for (let i = 0; i < count; i++) {
    const y = -0.95 + (1.9 * i) / (count - 1);
    if (r() < gaps) continue;
    c.globalAlpha = 0.35 + 0.65 * r();
    c.beginPath(); c.ellipse((r() - 0.5) * 0.12, y, 0.07 + r() * 0.05, (0.9 / count) * (0.8 + r() * 0.9), 0, 0, TAU); c.fill();
  }
};
const DRAWN = {
  bristle: { n: 1, size: 128, f: bristles(26, 0.35) },
  bristleFull: { n: 1, size: 128, f: bristles(34, 0.05) },
  mist: { n: 4, size: 160, f: dots(420, 0.006, 0.022) },
  fleck: { n: 4, size: 160, f: dots(26, 0.018, 0.06) },
  glitter: { n: 4, size: 160, f: dots(60, 0.01, 0.045) },
  snow: { n: 4, size: 160, f: dots(14, 0.03, 0.12) },
  splat: { n: 4, size: 160, f: (c, r) => {
    const k = 9 + Math.floor(r() * 4), pts = [];
    for (let i = 0; i < k; i++) { const a = (i / k) * TAU, d = 0.24 + r() * 0.2; pts.push([Math.cos(a) * d, Math.sin(a) * d]); }
    c.beginPath();
    pts.forEach((p, i) => { const q = pts[(i + 1) % k], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; if (!i) c.moveTo(m[0], m[1]); else c.quadraticCurveTo(p[0], p[1], m[0], m[1]); });
    c.quadraticCurveTo(pts[0][0], pts[0][1], (pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2);
    c.fill();
    dots(22, 0.012, 0.11)(c, r);
  } },
  halftone: { n: 1, size: 128, f: (c) => { for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) { c.beginPath(); c.arc(-0.8 + x * 0.4, -0.8 + y * 0.4, 0.05 + 0.024 * (4 - y), 0, TAU); c.fill(); } } },
  hatch: { n: 1, size: 128, f: (c) => lines(c, 5, 0.05) },
  cross: { n: 1, size: 128, f: (c) => { lines(c, 5, 0.045); c.rotate(Math.PI / 2); lines(c, 5, 0.045); } },
  weave: { n: 1, size: 128, f: (c) => { for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) { const v = (x + y) & 1; c.globalAlpha = v ? 0.9 : 0.5; const cx = -0.833 + x / 3, cy = -0.833 + y / 3; c.fillRect(cx - (v ? 0.16 : 0.09), cy - (v ? 0.09 : 0.16), v ? 0.32 : 0.18, v ? 0.18 : 0.32); } } },
  leaf: { n: 3, size: 96, f: (c, r) => {
    const w = 0.34 + r() * 0.18;
    c.beginPath(); c.moveTo(-0.9, 0); c.quadraticCurveTo(-0.1, -w * 1.7, 0.9, 0); c.quadraticCurveTo(-0.1, w * 1.7, -0.9, 0); c.fill();
    c.globalCompositeOperation = 'destination-out'; c.globalAlpha = 0.55; c.lineWidth = 0.05;
    c.beginPath(); c.moveTo(-0.9, 0); c.lineTo(0.75, 0);
    for (let i = 0; i < 4; i++) { const x = -0.5 + i * 0.3; c.moveTo(x, 0); c.lineTo(x + 0.2, -w * 0.6); c.moveTo(x, 0); c.lineTo(x + 0.2, w * 0.6); }
    c.stroke();
  } },
  grass: { n: 4, size: 128, f: (c, r) => { for (let i = 0; i < 5; i++) { const x = -0.4 + r() * 0.8, b = (r() - 0.5) * 0.9, h = 1 + r() * 0.8; c.globalAlpha = 0.6 + r() * 0.4; c.beginPath(); c.moveTo(x - 0.05, 0.95); c.quadraticCurveTo(x, 0.95 - h * 0.6, x + b, 0.95 - h); c.quadraticCurveTo(x + 0.08, 0.95 - h * 0.6, x + 0.05, 0.95); c.fill(); } } },
  petal: { n: 2, size: 96, f: (c, r) => { const w = 0.6 + r() * 0.25; c.beginPath(); c.moveTo(0, 0.9); c.bezierCurveTo(-w * 1.3, 0.2, -w, -0.9, 0, -0.65); c.bezierCurveTo(w, -0.9, w * 1.3, 0.2, 0, 0.9); c.fill(); } },
  flower: { n: 2, size: 128, f: (c) => {
    for (let i = 0; i < 5; i++) { c.save(); c.rotate((i / 5) * TAU); c.globalAlpha = 0.8; c.beginPath(); c.ellipse(0, -0.52, 0.3, 0.42, 0, 0, TAU); c.fill(); c.restore(); }
    c.globalCompositeOperation = 'destination-out'; c.beginPath(); c.arc(0, 0, 0.15, 0, TAU); c.fill();
    c.globalCompositeOperation = 'source-over'; c.beginPath(); c.arc(0, 0, 0.08, 0, TAU); c.fill();
  } },
  rain: { n: 4, size: 160, f: (c, r) => { c.lineCap = 'round'; for (let i = 0; i < 7; i++) { const x = -0.85 + r() * 1.7, y = -0.9 + r() * 1.2, l = 0.25 + r() * 0.35; c.globalAlpha = 0.4 + r() * 0.6; c.lineWidth = 0.014 + r() * 0.014; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + l); c.stroke(); } } },
  bubble: { n: 1, size: 128, f: (c) => {
    c.globalAlpha = 0.14; c.beginPath(); c.arc(0, 0, 0.9, 0, TAU); c.fill();
    c.globalAlpha = 1; c.lineWidth = 0.06; c.beginPath(); c.arc(0, 0, 0.9, 0, TAU); c.stroke();
    c.lineCap = 'round'; c.lineWidth = 0.09; c.beginPath(); c.arc(0, 0, 0.62, Math.PI * 1.05, Math.PI * 1.4); c.stroke();
  } },
  fur: { n: 4, size: 128, f: (c, r) => { c.lineCap = 'round'; for (let i = 0; i < 9; i++) { const y = -0.8 + r() * 1.6; c.globalAlpha = 0.4 + r() * 0.6; c.lineWidth = 0.02 + r() * 0.025; c.beginPath(); c.moveTo(-0.8, y); c.quadraticCurveTo(0, y, 0.6 + r() * 0.3, y + (r() - 0.3) * 0.5); c.stroke(); } } },
  star: { n: 1, size: 128, f: (c) => { c.beginPath(); for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU - Math.PI / 2, b = a + TAU / 8; c.lineTo(Math.cos(a) * 0.98, Math.sin(a) * 0.98); c.lineTo(Math.cos(b) * 0.15, Math.sin(b) * 0.15); } c.closePath(); c.fill(); } },
  bokeh: { n: 1, size: 128, f: (c) => { c.globalAlpha = 0.6; c.beginPath(); c.arc(0, 0, 0.9, 0, TAU); c.fill(); c.globalAlpha = 1; c.lineWidth = 0.07; c.beginPath(); c.arc(0, 0, 0.88, 0, TAU); c.stroke(); } },
  stitch: { n: 1, size: 96, f: (c) => { c.lineCap = 'round'; c.lineWidth = 0.22; c.beginPath(); c.moveTo(-0.62, 0); c.lineTo(0.42, 0); c.stroke(); } },
  link: { n: 1, size: 96, f: (c) => { c.lineWidth = 0.17; c.beginPath(); c.ellipse(0, 0, 0.82, 0.42, 0, 0, TAU); c.stroke(); } },
  heart: { n: 1, size: 96, f: (c) => { c.beginPath(); c.moveTo(0, 0.8); c.bezierCurveTo(-1.35, -0.15, -0.65, -1.15, 0, -0.4); c.bezierCurveTo(0.65, -1.15, 1.35, -0.15, 0, 0.8); c.fill(); } },
};

const baseCache = new Map(), tintCache = new Map();
function baseDabs(kind) {
  let out = baseCache.get(kind);
  if (out) return out;
  out = [];
  const D = PIXEL[kind] || DRAWN[kind], N = D.size;
  for (let v = 0; v < D.n; v++) {
    const c = canvas(N, N), ctx = c.getContext('2d');
    if (PIXEL[kind]) {
      const img = ctx.createImageData(N, N), sm = noise(9, 40 + v * 17), r = N / 2;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const px = (x + 0.5 - r) / r, py = (y + 0.5 - r) / r, d = Math.hypot(px, py);
        if (d >= 1 && !D.box) continue;
        img.data[(y * N + x) * 4 + 3] = Math.round(clamp(D.f(px, py, d, hash(x * 131 + y * 7 + v * 977, 3.1), sm), 0, 1) * 255);
      }
      ctx.putImageData(img, 0, 0);
    } else {
      ctx.translate(N / 2, N / 2); ctx.scale(N / 2, N / 2);
      D.f(ctx, rng(100 + v * 31));
    }
    out.push(c);
  }
  baseCache.set(kind, out);
  return out;
}
// The dab images for a brush in one ink colour.
export function dabs(kind, color) {
  const key = kind + '|' + color;
  let t = tintCache.get(key);
  if (t) return t;
  t = baseDabs(kind).map((b) => {
    const c = canvas(b.width, b.height), ctx = c.getContext('2d');
    ctx.drawImage(b, 0, 0);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, c.width, c.height);
    return c;
  });
  tintCache.set(key, t);
  if (tintCache.size > 60) tintCache.delete(tintCache.keys().next().value);
  return t;
}

// ------------------------------------------------------------------ paper
export const PAPER_TEXTURES = [
  ['smooth', 'Smooth'], ['vellum', 'Fine grain'], ['cold', 'Watercolour'], ['rough', 'Rough'], ['laid', 'Laid'],
  ['linen', 'Linen'], ['canvas', 'Canvas'], ['kraft', 'Recycled'], ['washi', 'Washi'], ['parchment', 'Parchment'],
];
const TILE = 512;
// Fibres: short curved hairs, drawn wrapped around the edges so the tile stays seamless.
function fibres(ctx, n, len, width, light, seed) {
  const r = rng(seed);
  ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const x = r() * TILE, y = r() * TILE, a = r() * TAU, l = len * (0.4 + r()), b = (r() - 0.5) * l * 0.7;
    const dx = Math.cos(a) * l, dy = Math.sin(a) * l;
    ctx.strokeStyle = r() < light ? `rgba(255,255,255,${0.35 + r() * 0.45})` : `rgba(70,45,20,${0.15 + r() * 0.35})`;
    ctx.lineWidth = width * (0.5 + r());
    for (const ox of [-TILE, 0, TILE]) for (const oy of [-TILE, 0, TILE]) {
      if (x + ox < -l * 2 || x + ox > TILE + l * 2 || y + oy < -l * 2 || y + oy > TILE + l * 2) continue;
      ctx.beginPath(); ctx.moveTo(x + ox, y + oy); ctx.quadraticCurveTo(x + ox + dx / 2 - b * Math.sin(a), y + oy + dy / 2 + b * Math.cos(a), x + ox + dx, y + oy + dy); ctx.stroke();
    }
  }
}
// Relief height -1..1 at each point: above 0 catches light, below 0 is in shade.
const RELIEF = {
  vellum: () => { const r = rng(5); return () => (r() - 0.5) * 0.55; },
  cold: () => { const a = noise(74, 1), b = noise(150, 2), k = 2.2 / TILE; const h = (u, v) => a(u, v) * 0.7 + b(u, v) * 0.3; return (u, v) => (h(u, v) - h(u + k, v + k)) * 2.6; },
  rough: () => { const a = noise(38, 3), b = noise(96, 4), k = 3.2 / TILE; const h = (u, v) => a(u, v) * 0.7 + b(u, v) * 0.3; return (u, v) => (h(u, v) - h(u + k, v + k)) * 3.2; },
  laid: () => { const n = noise(120, 6); return (u, v) => Math.sin(v * TAU * 85) * 0.3 + (Math.abs(((u * 5) % 1) - 0.5) < 0.012 ? -0.45 : 0) + (n(u, v) - 0.5) * 0.35; },
  linen: () => { const x = noise(64, 7), y = noise(64, 8), n = noise(128, 10); return (u, v) => Math.sin(u * TAU * 64) * 0.38 * x(u, v * 0.3) + Math.sin(v * TAU * 64) * 0.38 * y(u * 0.3, v) + (n(u, v) - 0.5) * 0.3; },
  canvas: () => { const n = noise(110, 9); return (u, v) => { const a = u * 64, b = v * 64, over = (Math.floor(a) + Math.floor(b)) & 1, t = over ? b : a; return Math.sin((t - Math.floor(t)) * Math.PI) * 1.1 - 0.72 + (n(u, v) - 0.5) * 0.3; }; },
  kraft: () => { const r = rng(11), n = noise(20, 12); return (u, v) => (r() - 0.5) * 0.45 + (n(u, v) - 0.5) * 0.3; },
  washi: () => { const n = noise(14, 13), r = rng(14); return (u, v) => (n(u, v) - 0.5) * 0.35 + (r() - 0.5) * 0.12; },
  parchment: () => { const a = noise(4, 15), b = noise(11, 16), c = noise(40, 17), r = rng(18); return (u, v) => (a(u, v) * 0.52 + b(u + c(u, v) * 0.05, v) * 0.42 + c(u, v) * 0.06 - 0.56) * 1.5 + (r() - 0.5) * 0.12; },
};
const paperCache = new Map();
// A seamless tile of highlights and shadows that works over any page colour; null for smooth paper.
export function paperTile(name) {
  if (!RELIEF[name]) return null;
  let c = paperCache.get(name);
  if (c) return c;
  c = canvas(TILE, TILE);
  const ctx = c.getContext('2d'), img = ctx.createImageData(TILE, TILE), f = RELIEF[name]();
  for (let y = 0, i = 0; y < TILE; y++) for (let x = 0; x < TILE; x++, i += 4) {
    const h = clamp(f(x / TILE, y / TILE), -1, 1);
    if (h > 0) { img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = h * 200; }
    else { img.data[i] = 60; img.data[i + 1] = 40; img.data[i + 2] = 18; img.data[i + 3] = -h * 105; }
  }
  ctx.putImageData(img, 0, 0);
  if (name === 'kraft') fibres(ctx, 420, 16, 1.1, 0.3, 21);
  if (name === 'washi') fibres(ctx, 130, 90, 1.3, 0.8, 22);
  paperCache.set(name, c);
  return c;
}
