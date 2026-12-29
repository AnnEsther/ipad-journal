// Page paper + stroke rendering. All coordinates are in logical page units (PW x PH),
// so drawings are resolution independent.
import { PENS, GROUPS, PALETTES } from './pens.js';
import { dabs, hash, paperTile } from './textures.js';

export const Ink = (() => {
  const PW = 1000, PH = 1400;

  const DEFAULT_PAGE = '#fbf8f0';
  const lum = (hex) => {
    const n = parseInt(String(hex || DEFAULT_PAGE).replace('#', ''), 16);
    return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  };

  // spec: a paper style name, or { paper, color, img (decoded image), fade (0..1 picture strength),
  //         texture (a name from PAPER_TEXTURES), grain (0..1 texture strength) }
  function drawPaper(ctx, spec) {
    const o = typeof spec === 'string' ? { paper: spec } : spec || {};
    const paper = o.paper || 'blank';
    const color = o.color || DEFAULT_PAGE;
    const dark = lum(color) < 0.45;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, PW, PH);
    if (o.img && o.img.width) {
      const s = Math.max(PW / o.img.width, PH / o.img.height);
      const w = o.img.width * s, h = o.img.height * s;
      ctx.save();
      ctx.globalAlpha = o.fade == null ? 1 : o.fade;
      ctx.drawImage(o.img, (PW - w) / 2, (PH - h) / 2, w, h);
      ctx.restore();
    }
    const tile = paperTile(o.texture);
    if (tile) {
      ctx.save();
      ctx.globalAlpha = (o.grain == null ? 0.45 : o.grain) * (dark ? 0.35 : 1);   // highlights glare on dark paper
      ctx.fillStyle = ctx.createPattern(tile, 'repeat');
      ctx.fillRect(0, 0, PW, PH);
      ctx.restore();
    }
    const g = ctx.createRadialGradient(PW / 2, PH / 2, PH * 0.25, PW / 2, PH / 2, PH * 0.8);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(1, dark ? 'rgba(0,0,0,0.18)' : 'rgba(140,110,60,0.07)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, PW, PH);
    const line = dark ? 'rgba(255,255,255,0.22)' : 'rgba(80,120,175,0.26)';
    const faint = dark ? 'rgba(255,255,255,0.14)' : 'rgba(80,120,175,0.17)';
    const dot = dark ? 'rgba(255,255,255,0.3)' : 'rgba(70,70,70,0.26)';

    if (paper === 'lined') {
      ctx.strokeStyle = line;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let y = 150; y < PH - 40; y += 48) { ctx.moveTo(0, y); ctx.lineTo(PW, y); }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(205,85,85,0.35)';
      ctx.beginPath(); ctx.moveTo(120, 0); ctx.lineTo(120, PH); ctx.stroke();
    } else if (paper === 'dotted') {
      ctx.fillStyle = dot;
      for (let y = 50; y < PH; y += 50) {
        for (let x = 50; x < PW; x += 50) { ctx.beginPath(); ctx.arc(x, y, 2.3, 0, Math.PI * 2); ctx.fill(); }
      }
    } else if (paper === 'grid') {
      ctx.strokeStyle = faint;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      for (let y = 50; y < PH; y += 50) { ctx.moveTo(0, y); ctx.lineTo(PW, y); }
      for (let x = 50; x < PW; x += 50) { ctx.moveTo(x, 0); ctx.lineTo(x, PH); }
      ctx.stroke();
    }
  }

  // ------------------------------------------------------------------ pens
  //
  // A stroke is { tool, color, size, pts: [x, y, pressure, ...], tl?: [altitude, azimuth, ...], seed? }.
  // tl is only recorded when tilt is switched on and an Apple Pencil is used. altitude is 0..1
  // (1 = pencil upright, ~0.3 = lying on its side), azimuth is the direction it leans, in radians.
  //
  // The pens themselves are in pens.js; this file is the engines that draw them.
  //
  // Every engine takes an optional live state `st`. With it, only the part of the stroke that is new
  // since the last call is drawn, so a long stroke costs no more per frame than a short one.
  const pen = (s) => PENS[s.tool] || PENS.pen;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // how far the Pencil is tipped over, 0 = writing position, 1 = lying on its side
  const shadeOf = (alt) => clamp((0.72 - alt) / 0.45, 0, 1);

  function smoothPath(ctx, p, n) {
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    if (n === 1) ctx.lineTo(p[0] + 0.1, p[1]);
    for (let i = 1; i < n - 1; i++) {
      const x = p[i * 3], y = p[i * 3 + 1];
      ctx.quadraticCurveTo(x, y, (x + p[i * 3 + 3]) / 2, (y + p[i * 3 + 4]) / 2);
    }
    if (n > 1) ctx.lineTo(p[(n - 1) * 3], p[(n - 1) * 3 + 1]);
  }

  function lineStroke(ctx, s, P, st) {
    const p = s.pts, n = p.length / 3, tl = s.tl;
    const W = (i) => {
      let w = P.w(s.size, p[i * 3 + 2]);
      if (tl && P.tiltW) w *= 1 + shadeOf(tl[i * 2]) * P.tiltW;
      // while drawing, the end isn't known yet, so only the start tapers
      if (P.taper) w *= 0.2 + 0.8 * Math.min(1, (i + 1) / 7, st ? 1 : (n - i) / 7);
      return Math.max(0.3, w);
    };
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = ctx.fillStyle = s.color;
    if (n === 1) { ctx.beginPath(); ctx.arc(p[0], p[1], W(0) / 2, 0, Math.PI * 2); ctx.fill(); return; }
    const from = Math.max(1, st ? st.i : 1);
    let px = p[from * 3 - 3], py = p[from * 3 - 2];
    let mx = from > 1 ? (p[from * 3 - 6] + px) / 2 : px, my = from > 1 ? (p[from * 3 - 5] + py) / 2 : py;
    for (let i = from; i < n; i++) {
      const x = p[i * 3], y = p[i * 3 + 1];
      const nx = (px + x) / 2, ny = (py + y) / 2;
      ctx.lineWidth = (W(i - 1) + W(i)) / 2;
      ctx.beginPath(); ctx.moveTo(mx, my); ctx.quadraticCurveTo(px, py, nx, ny); ctx.stroke();
      mx = nx; my = ny; px = x; py = y;
    }
    ctx.lineWidth = W(n - 1);
    ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(px, py); ctx.stroke();
    if (st) st.i = n;
  }

  function nibStroke(ctx, s, P, st) {
    const p = s.pts, n = p.length / 3, tl = s.tl;
    // With tilt, the nib's edge turns with the Pencil (perpendicular to the way it leans).
    const ang = (i) => (tl && tl[i * 2] < 0.95 ? tl[i * 2 + 1] + Math.PI / 2 : P.angle); // upright has no lean direction
    const half = (i) => s.size * P.nib * (0.45 + 0.9 * p[i * 3 + 2]) * (tl ? 1 + shadeOf(tl[i * 2]) * 0.6 : 1);
    ctx.fillStyle = ctx.strokeStyle = s.color;
    ctx.beginPath();
    const q = new Array(8);
    const from = st ? st.i : 0;
    for (let i = from; i < n; i++) {
      const j = i ? i - 1 : 0;
      const a0 = ang(j), h0 = half(j), a1 = ang(i), h1 = half(i);
      let x0 = p[j * 3], y0 = p[j * 3 + 1];
      const x1 = p[i * 3], y1 = p[i * 3 + 1];
      if (n > 1 && i === 0) continue;
      if (n === 1) x0 -= 0.5;
      q[0] = x0 + Math.cos(a0) * h0; q[1] = y0 + Math.sin(a0) * h0;
      q[2] = x1 + Math.cos(a1) * h1; q[3] = y1 + Math.sin(a1) * h1;
      q[4] = x1 - Math.cos(a1) * h1; q[5] = y1 - Math.sin(a1) * h1;
      q[6] = x0 - Math.cos(a0) * h0; q[7] = y0 - Math.sin(a0) * h0;
      // keep every quad wound the same way so the nonzero fill never cancels overlaps
      let area = 0;
      for (let k = 0; k < 8; k += 2) area += q[k] * q[(k + 3) % 8] - q[(k + 2) % 8] * q[k + 1];
      if (area >= 0) { ctx.moveTo(q[0], q[1]); ctx.lineTo(q[2], q[3]); ctx.lineTo(q[4], q[5]); ctx.lineTo(q[6], q[7]); }
      else { ctx.moveTo(q[6], q[7]); ctx.lineTo(q[4], q[5]); ctx.lineTo(q[2], q[3]); ctx.lineTo(q[0], q[1]); }
      ctx.closePath();
    }
    ctx.fill();
    // a thin round core so strokes running along the nib edge never vanish
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.lineWidth = s.size * P.core;
    if (st && from) {
      ctx.beginPath(); ctx.moveTo(p[from * 3 - 3], p[from * 3 - 2]);
      for (let i = from; i < n; i++) ctx.lineTo(p[i * 3], p[i * 3 + 1]);
    } else smoothPath(ctx, p, n);
    ctx.stroke();
    if (st) st.i = n;
  }

  // Drawn live, a translucent stroke is laid down solid and the live canvas itself is made
  // translucent (see liveStyle), so overlapping pieces don't show as darker joints.
  function flatStroke(ctx, s, P, st) {
    const p = s.pts, n = p.length / 3, tl = s.tl;
    let w = s.size * P.wk;
    if (tl && !P.multiply) {
      let a = 0;
      for (let i = 0; i < n; i++) a += shadeOf(tl[i * 2]);
      w *= 1 + (a / n) * 1.2;
    }
    if (!st) {
      ctx.globalAlpha = P.alpha;
      if (P.multiply) ctx.globalCompositeOperation = 'multiply';
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = s.color;
    ctx.lineWidth = w;
    if (st && st.i > 1) {
      const k = (st.i - 2) * 3;
      smoothPath(ctx, p.slice(k), n - st.i + 2);
    } else smoothPath(ctx, p, n);
    ctx.stroke();
    if (st) st.i = n;
  }

  // ---- whole-path engines: cheap enough to redraw every frame
  function dashStroke(ctx, s, P) {
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = s.color;
    ctx.lineWidth = s.size;
    ctx.setLineDash(P.dash.map((v) => v * s.size));
    smoothPath(ctx, s.pts, s.pts.length / 3);
    ctx.stroke();
  }
  function rakeStroke(ctx, s, P) {
    const n = s.pts.length / 3, c = Math.cos(P.angle), v = Math.sin(P.angle);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = s.color;
    ctx.lineWidth = s.size * P.lw;
    for (const o of P.off) {
      ctx.save();
      ctx.translate(c * o * s.size, v * o * s.size);
      smoothPath(ctx, s.pts, n);
      ctx.stroke();
      ctx.restore();
    }
  }
  function glowStroke(ctx, s, P) {
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = s.color;
    smoothPath(ctx, s.pts, s.pts.length / 3);
    for (let k = 5; k > 0; k--) {
      ctx.globalAlpha = 0.09 + (5 - k) * 0.03;
      ctx.lineWidth = s.size * (1 + ((P.halo - 1) * k) / 5);
      ctx.stroke();
    }
    ctx.globalAlpha = 1; ctx.lineWidth = s.size; ctx.stroke();
    ctx.globalAlpha = P.white; ctx.strokeStyle = '#fff'; ctx.lineWidth = s.size * 0.5; ctx.stroke();
  }

  // ---- stamp engine
  function dabParams(s, P, pr, alt, az, k, dir) {
    const seed = s.seed || 1;
    const sh = alt == null ? 0 : shadeOf(alt);
    if (s.tool === 'water') {
      const w = s.size * (0.7 + 0.5 * pr) * (1 + sh * 1.2);
      return { w, h: w, rot: hash(k, seed) * 6.283, a: 0.03 + 0.05 * pr, v: k & 1, gap: Math.max(1, w * 0.1) };
    }
    if (s.tool === 'pencil') {
      // tipping the Pencil over widens the lead into a broad, lighter shading stroke
      const w = s.size * (0.55 + 0.55 * pr);
      return {
        w: w * (1 + sh * 6), h: w * (1 + sh * 1.6),
        rot: alt == null ? hash(k, seed) * 6.283 : az + Math.PI / 2,
        a: (0.22 + 0.6 * pr) * (1 - sh * 0.62),
        v: Math.floor(hash(k + 0.5, seed) * 4),
        gap: Math.max(0.5, w * (1 + sh * 1.6) * 0.22),
      };
    }
    const full = s.size * (P.w[0] + P.w[1] * pr) * (1 + sh * (P.tw || 0));
    const w = full * (1 - (P.jw || 0) * hash(k + 0.21, seed));
    let a = (P.a[0] + P.a[1] * pr) * (1 - sh * (P.ta || 0)) * (1 - (P.ja || 0) * hash(k + 0.37, seed));
    if (P.dry) a *= Math.max(0.12, 1 - k * P.dry);
    return {
      w, h: w * (P.asp || 1),
      rot: P.rot === 'rand' ? hash(k, seed) * 6.283 : P.rot === 'path' ? dir : P.rot,
      a: Math.min(1, a),
      v: Math.floor(hash(k + 0.5, seed) * 4),
      dx: P.sc ? (hash(k + 0.61, seed) - 0.5) * 2 * P.sc * full : 0,
      dy: P.sc ? (hash(k + 0.83, seed) - 0.5) * 2 * P.sc * full : 0,
      gap: Math.max(0.6, full * P.gap),
    };
  }

  function stampStroke(ctx, s, P, st) {
    const p = s.pts, n = p.length / 3, tl = s.tl;
    if (!n) return;
    const path = P.rot === 'path';
    if (path && st && n === 1) return;            // no direction yet: wait for the second point
    const imgs = dabs(P.dab, s.color);
    if (P.multiply) ctx.globalCompositeOperation = 'multiply';
    const base = ctx.getTransform();
    let k = st ? st.k || 0 : 0;
    // direction of travel, eased so that small wobbles don't make the brush flutter
    let ux = st && st.i ? st.ux : n > 1 ? p[3] - p[0] : 1, uy = st && st.i ? st.uy : n > 1 ? p[4] - p[1] : 0;
    const put = (x, y, pr, alt, az) => {
      const d = dabParams(s, P, pr, alt, az, k++, path ? Math.atan2(uy, ux) : 0);
      ctx.setTransform(base);
      ctx.translate(x + (d.dx || 0), y + (d.dy || 0));
      if (d.rot) ctx.rotate(d.rot);
      ctx.globalAlpha = d.a;
      ctx.drawImage(imgs[d.v % imgs.length], -d.w / 2, -d.h / 2, d.w, d.h);
      return d.gap;
    };
    let i0 = st ? st.i : 0, carry = st ? st.carry : 0;
    if (i0 === 0) {
      carry = put(p[0], p[1], p[2], tl ? tl[0] : null, tl ? tl[1] : 0);
      i0 = 1;
    }
    for (let i = i0; i < n; i++) {
      const x0 = p[i * 3 - 3], y0 = p[i * 3 - 2], x1 = p[i * 3], y1 = p[i * 3 + 1];
      const d = Math.hypot(x1 - x0, y1 - y0);
      if (path && d) {
        const e = Math.min(1, d / (s.size * 0.35)), l = Math.hypot(ux, uy) || 1;
        ux = (ux / l) * (1 - e) + ((x1 - x0) / d) * e; uy = (uy / l) * (1 - e) + ((y1 - y0) / d) * e;
      }
      let t = carry;
      while (t <= d) {
        const f = d ? t / d : 1;
        const pr = p[i * 3 - 1] + (p[i * 3 + 2] - p[i * 3 - 1]) * f;
        const alt = tl ? tl[i * 2 - 2] + (tl[i * 2] - tl[i * 2 - 2]) * f : null;
        const az = tl ? tl[i * 2 + 1] : 0;
        t += put(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, pr, alt, az);
      }
      carry = t - d;
    }
    ctx.setTransform(base);
    if (st) { st.i = n; st.carry = carry; st.k = k; st.ux = ux; st.uy = uy; }
  }

  const ENGINES = { line: lineStroke, nib: nibStroke, flat: flatStroke, dash: dashStroke, rake: rakeStroke, glow: glowStroke, stamp: stampStroke };
  function drawStroke(ctx, s, st) {
    if (!s.pts.length) return;
    const P = pen(s);
    ctx.save();
    ENGINES[P.kind](ctx, s, P, st);
    ctx.restore();
  }
  // Build a brush's dabs ahead of time so its first stroke starts at once.
  const warm = (id, color) => { if (PENS[id].dab) dabs(PENS[id].dab, color); };
  // Can this pen be drawn piece by piece while the Pencil moves?
  const isIncremental = (id) => ['line', 'nib', 'flat', 'stamp'].includes(PENS[id].kind);
  // How the live canvas is blended over the page while drawing with this pen.
  const liveStyle = (id) => ({ blend: PENS[id].multiply ? 'multiply' : 'normal', opacity: PENS[id].kind === 'flat' ? PENS[id].alpha : 1 });

  // box = [x0, y0, x1, y1] draws only the strokes that reach into it (the caller clips).
  function renderPage(ctx, layers, paper, box) {
    drawPaper(ctx, paper);
    renderLayers(ctx, layers, box);
  }
  // Layers bottom to top. An ordinary layer is drawn straight onto what is below it, so highlighters
  // tint the layers underneath. One with its own opacity or blend mode is drawn apart, then laid on as
  // a whole. cover: only what hides ink underneath (leaves out see-through highlighters and blends).
  let group = null;
  function renderLayers(ctx, layers, box, cover) {
    const draw = (to, strokes) => {
      for (const s of strokes) {
        if (cover && pen(s).multiply) continue;
        if (box) { const b = bounds(s); if (b[0] > box[2] || b[2] < box[0] || b[1] > box[3] || b[3] < box[1]) continue; }
        drawStroke(to, s);
      }
    };
    for (const l of layers) {
      if (l.hidden || !l.opacity || !l.strokes.length || (cover && l.blend !== 'normal')) continue;
      if (l.opacity === 1 && l.blend === 'normal') { draw(ctx, l.strokes); continue; }
      const w = ctx.canvas.width, h = ctx.canvas.height, m = ctx.getTransform();
      if (!group) group = document.createElement('canvas');
      if (group.width < w || group.height < h) { group.width = Math.max(w, group.width); group.height = Math.max(h, group.height); }
      const [x, y, r, b] = box
        ? [Math.floor(box[0] * m.a), Math.floor(box[1] * m.d), Math.ceil(box[2] * m.a), Math.ceil(box[3] * m.d)] : [0, 0, w, h];
      if (r <= x || b <= y) continue;
      const g = group.getContext('2d');
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.beginPath(); g.rect(x, y, r - x, b - y); g.clip();
      g.clearRect(x, y, r - x, b - y);
      g.setTransform(m);
      draw(g, l.strokes);
      g.restore();
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = l.opacity;
      if (l.blend !== 'normal') ctx.globalCompositeOperation = l.blend;
      ctx.drawImage(group, x, y, r - x, b - y, x, y, r - x, b - y);
      ctx.restore();
    }
  }
  const release = () => { if (group) { group.width = group.height = 0; group = null; } };   // give the memory back

  // Everything a stroke can possibly touch, on the generous side. Strokes never change once made.
  const boundsCache = new WeakMap();
  function bounds(s) {
    let b = boundsCache.get(s);
    if (b) return b;
    const P = pen(s), p = s.pts;
    let r;
    if (P.kind === 'stamp') r = P.w ? s.size * (P.w[0] + P.w[1]) * (1 + (s.tl ? P.tw || 0 : 0)) * (0.75 + (P.sc || 0)) : s.size * (s.tl ? 6 : 1);
    else if (P.kind === 'rake') r = s.size * (Math.max(...P.off.map(Math.abs)) + P.lw);
    else if (P.kind === 'glow') r = s.size * P.halo;
    else r = halfWidth(s) * 2;
    b = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < p.length; i += 3) {
      if (p[i] < b[0]) b[0] = p[i]; if (p[i] > b[2]) b[2] = p[i];
      if (p[i + 1] < b[1]) b[1] = p[i + 1]; if (p[i + 1] > b[3]) b[3] = p[i + 1];
    }
    b = [b[0] - r - 2, b[1] - r - 2, b[2] + r + 2, b[3] + r + 2];
    boundsCache.set(s, b);
    return b;
  }

  // Roughly how far ink reaches from the centre line, for erasing.
  function halfWidth(s) {
    const P = pen(s);
    let h;
    if (P.kind === 'line') h = P.w(s.size, 1) / 2;
    else if (P.kind === 'nib') h = s.size * P.nib * 1.35;
    else if (P.kind === 'flat') h = s.size * P.wk / 2;
    else if (P.kind === 'dash' || P.kind === 'glow') h = s.size / 2;
    else if (P.kind === 'rake') h = s.size * Math.max(...P.off.map(Math.abs));
    else h = s.size * (P.w ? 0.5 * (P.w[0] + P.w[1] * 0.5) + (P.sc || 0) * 0.5 : 0.6);
    return s.tl ? h * 1.6 : h;
  }

  function segDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
    let t = l ? ((px - ax) * dx + (py - ay) * dy) / l : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
  }

  function hit(s, x, y, r) {
    const p = s.pts, n = p.length / 3;
    const rr = r + halfWidth(s), b = bounds(s);
    if (x < b[0] - r || x > b[2] + r || y < b[1] - r || y > b[3] + r) return false;
    if (n === 1) return Math.hypot(x - p[0], y - p[1]) < rr;
    for (let i = 1; i < n; i++) {
      if (segDist(x, y, p[i * 3 - 3], p[i * 3 - 2], p[i * 3], p[i * 3 + 1]) < rr) return true;
    }
    return false;
  }

  // Partial eraser: cut the part of a stroke under the eraser out, leaving the rest as new strokes.
  // Returns null when the stroke isn't touched, otherwise the remaining pieces (possibly none).
  function cut(s, x, y, r) {
    const rr = r + halfWidth(s) * 0.5;
    if (!hit(s, x, y, r - halfWidth(s) * 0.5)) return null;
    return split(s, (px, py) => Math.hypot(px - x, py - y) < rr, Math.max(1, rr / 3));
  }
  // Lasso eraser: cut away whatever lies inside a closed outline [[x, y], ...].
  function cutInside(s, poly) {
    const b = bounds(s);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (b[0] > x1 || b[2] < x0 || b[1] > y1 || b[3] < y0) return null;
    let touched = false;
    const inside = (px, py) => {
      if (px < x0 || px > x1 || py < y0 || py > y1) return false;
      let c = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i], [xj, yj] = poly[j];
        if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) c = !c;
      }
      if (c) touched = true;
      return c;
    };
    const out = split(s, inside, 4);
    return touched ? out : null;
  }
  function split(s, inside, step) {
    const p = s.pts, n = p.length / 3, tl = s.tl;
    const pieces = [];
    let cur = null;
    const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;
    const add = (px, py, pp, a, z) => {
      if (inside(px, py)) { if (cur) { pieces.push(cur); cur = null; } return; }
      if (!cur) cur = { pts: [], tl: tl ? [] : null };
      cur.pts.push(r1(px), r1(py), r2(pp));
      if (tl) cur.tl.push(r2(a), r2(z));
    };
    for (let i = 0; i < n; i++) {
      if (i) {
        const x0 = p[i * 3 - 3], y0 = p[i * 3 - 2], x1 = p[i * 3], y1 = p[i * 3 + 1];
        const steps = Math.floor(Math.hypot(x1 - x0, y1 - y0) / step);
        for (let k = 1; k < steps; k++) {
          const f = k / steps;
          add(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, p[i * 3 - 1] + (p[i * 3 + 2] - p[i * 3 - 1]) * f,
            tl ? tl[i * 2 - 2] + (tl[i * 2] - tl[i * 2 - 2]) * f : 0, tl ? tl[i * 2 + 1] : 0);
        }
      }
      add(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], tl ? tl[i * 2] : 0, tl ? tl[i * 2 + 1] : 0);
    }
    if (cur) pieces.push(cur);
    return pieces.filter((c) => c.pts.length >= 6).map((c) => {
      const o = { ...s, pts: c.pts };
      if (c.tl) o.tl = c.tl; else delete o.tl;
      return o;
    });
  }

  return { PW, PH, DEFAULT_PAGE, PENS, GROUPS, PALETTES, lum, drawPaper, drawStroke, renderPage, renderLayers, release, bounds, warm, isIncremental, liveStyle, hit, cut, cutInside, halfWidth };
})();
