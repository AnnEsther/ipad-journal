// Page paper + stroke rendering. All coordinates are in logical page units (PW x PH),
// so drawings are resolution independent.
export const Ink = (() => {
  const PW = 1000, PH = 1400;

  const DEFAULT_PAGE = '#fbf8f0';
  const lum = (hex) => {
    const n = parseInt(String(hex || DEFAULT_PAGE).replace('#', ''), 16);
    return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  };

  // spec: a paper style name, or { paper, color, img (decoded image), fade (0..1 picture strength) }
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
  // Engines:
  //   line  - round, pressure-sized segments (gel pen, ballpoint, brush pen)
  //   nib   - a flat nib swept along the path, so width depends on direction (fountain, calligraphy)
  //   flat  - one even translucent path (marker, highlighter)
  //   stamp - textured dabs stamped along the path (pencil, watercolour)
  const PENS = {
    pen:      { label: 'Gel pen',      kind: 'line',  sizes: [2.5, 4.5, 8],  palette: 'ink', w: (s, p) => s * (0.35 + p * 1.3) },
    ball:     { label: 'Ballpoint',    kind: 'line',  sizes: [1.6, 2.6, 4],  palette: 'ink', w: (s, p) => s * (0.8 + p * 0.4) },
    fountain: { label: 'Fountain pen', kind: 'nib',   sizes: [2, 3.5, 6],    palette: 'ink', nib: 1.05, core: 0.45, angle: -0.6 },
    callig:   { label: 'Calligraphy',  kind: 'nib',   sizes: [4, 7, 12],     palette: 'ink', nib: 1.5, core: 0.12, angle: -0.785 },
    brush:    { label: 'Brush pen',    kind: 'line',  sizes: [3, 6, 11],     palette: 'ink', w: (s, p) => s * (0.1 + p * 2.3), taper: true, tiltW: 1.4 },
    pencil:   { label: 'Pencil',       kind: 'stamp', sizes: [3.5, 6, 10],   palette: 'pencil', dab: 'grain' },
    marker:   { label: 'Marker',       kind: 'flat',  sizes: [5, 9, 15],     palette: 'ink', alpha: 0.86, wk: 1.5 },
    hl:       { label: 'Highlighter',  kind: 'flat',  sizes: [2.5, 4.5, 8],  palette: 'hl', alpha: 0.38, wk: 4.2, multiply: true, cap: 'butt' },
    water:    { label: 'Watercolour',  kind: 'stamp', sizes: [12, 22, 38],   palette: 'water', dab: 'soft', multiply: true },
  };
  const ORDER = ['pen', 'ball', 'fountain', 'callig', 'brush', 'pencil', 'marker', 'hl', 'water'];
  const pen = (s) => PENS[s.tool] || PENS.pen;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const hash = (i, seed) => { const x = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453; return x - Math.floor(x); };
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

  function lineStroke(ctx, s, P) {
    const p = s.pts, n = p.length / 3, tl = s.tl;
    const W = (i) => {
      let w = P.w(s.size, p[i * 3 + 2]);
      if (tl && P.tiltW) w *= 1 + shadeOf(tl[i * 2]) * P.tiltW;
      if (P.taper) w *= 0.2 + 0.8 * Math.min(1, (i + 1) / 7, (n - i) / 7);
      return Math.max(0.3, w);
    };
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = ctx.fillStyle = s.color;
    if (n === 1) { ctx.beginPath(); ctx.arc(p[0], p[1], W(0) / 2, 0, Math.PI * 2); ctx.fill(); return; }
    let px = p[0], py = p[1], mx = px, my = py;
    for (let i = 1; i < n; i++) {
      const x = p[i * 3], y = p[i * 3 + 1];
      const nx = (px + x) / 2, ny = (py + y) / 2;
      ctx.lineWidth = (W(i - 1) + W(i)) / 2;
      ctx.beginPath(); ctx.moveTo(mx, my); ctx.quadraticCurveTo(px, py, nx, ny); ctx.stroke();
      mx = nx; my = ny; px = x; py = y;
    }
    ctx.lineWidth = W(n - 1);
    ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(px, py); ctx.stroke();
  }

  function nibStroke(ctx, s, P) {
    const p = s.pts, n = p.length / 3, tl = s.tl;
    // With tilt, the nib's edge turns with the Pencil (perpendicular to the way it leans).
    const ang = (i) => (tl && tl[i * 2] < 0.95 ? tl[i * 2 + 1] + Math.PI / 2 : P.angle); // upright has no lean direction
    const half = (i) => s.size * P.nib * (0.45 + 0.9 * p[i * 3 + 2]) * (tl ? 1 + shadeOf(tl[i * 2]) * 0.6 : 1);
    ctx.fillStyle = ctx.strokeStyle = s.color;
    ctx.beginPath();
    const q = new Array(8);
    for (let i = 0; i < n; i++) {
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
    smoothPath(ctx, p, n);
    ctx.stroke();
  }

  function flatStroke(ctx, s, P) {
    const p = s.pts, n = p.length / 3, tl = s.tl;
    let w = s.size * P.wk;
    if (tl && !P.multiply) {
      let a = 0;
      for (let i = 0; i < n; i++) a += shadeOf(tl[i * 2]);
      w *= 1 + (a / n) * 1.2;
    }
    ctx.globalAlpha = P.alpha;
    if (P.multiply) ctx.globalCompositeOperation = 'multiply';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = s.color;
    ctx.lineWidth = w;
    smoothPath(ctx, p, n);
    ctx.stroke();
  }

  // ---- stamp engine
  const DAB = 64;
  const dabCache = new Map();
  function baseDabs(kind) {
    const key = 'base|' + kind;
    if (dabCache.has(key)) return dabCache.get(key);
    const out = [];
    const variants = kind === 'grain' ? 4 : 2;
    for (let v = 0; v < variants; v++) {
      const c = document.createElement('canvas');
      c.width = c.height = DAB;
      const ctx = c.getContext('2d');
      const img = ctx.createImageData(DAB, DAB);
      const r = DAB / 2;
      for (let y = 0; y < DAB; y++) {
        for (let x = 0; x < DAB; x++) {
          const d = Math.hypot(x + 0.5 - r, y + 0.5 - r) / r;
          if (d >= 1) continue;
          const rnd = hash(x * 131 + y * 7 + v * 977, 3.1);
          let a;
          if (kind === 'grain') a = Math.min(1, (1 - d) * 2.2) * (rnd < 0.5 ? rnd * 0.5 : 0.35 + 0.65 * rnd);
          else a = Math.pow(1 - d, 1.4) * (0.82 + 0.18 * rnd);
          img.data[(y * DAB + x) * 4 + 3] = Math.round(a * 255);
        }
      }
      ctx.putImageData(img, 0, 0);
      out.push(c);
    }
    dabCache.set(key, out);
    return out;
  }
  function tintedDabs(kind, color) {
    const key = kind + '|' + color;
    let t = dabCache.get(key);
    if (t) return t;
    t = baseDabs(kind).map((b) => {
      const c = document.createElement('canvas');
      c.width = c.height = DAB;
      const ctx = c.getContext('2d');
      ctx.drawImage(b, 0, 0);
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, DAB, DAB);
      return c;
    });
    dabCache.set(key, t);
    if (dabCache.size > 60) { const k = [...dabCache.keys()].find((x) => !x.startsWith('base|')); dabCache.delete(k); }
    return t;
  }

  function dabParams(s, pr, alt, az, k) {
    const seed = s.seed || 1;
    const sh = alt == null ? 0 : shadeOf(alt);
    if (s.tool === 'water') {
      const w = s.size * (0.7 + 0.5 * pr) * (1 + sh * 1.2);
      return { w, h: w, rot: hash(k, seed) * 6.283, a: 0.03 + 0.05 * pr, v: k & 1, gap: Math.max(1, w * 0.1) };
    }
    // pencil: tipping the Pencil over widens the lead into a broad, lighter shading stroke
    const w = s.size * (0.55 + 0.55 * pr);
    return {
      w: w * (1 + sh * 6), h: w * (1 + sh * 1.6),
      rot: alt == null ? hash(k, seed) * 6.283 : az + Math.PI / 2,
      a: (0.22 + 0.6 * pr) * (1 - sh * 0.62),
      v: Math.floor(hash(k + 0.5, seed) * 4),
      gap: Math.max(0.5, w * (1 + sh * 1.6) * 0.22),
    };
  }

  // st = { i, carry } lets the live preview stamp only the new part of a stroke each frame.
  function stampStroke(ctx, s, P, st) {
    const p = s.pts, n = p.length / 3, tl = s.tl;
    if (!n) return;
    const dabs = tintedDabs(P.dab, s.color);
    if (P.multiply) ctx.globalCompositeOperation = 'multiply';
    const base = ctx.getTransform();
    let k = st ? st.k || 0 : 0;
    const put = (x, y, pr, alt, az) => {
      const d = dabParams(s, pr, alt, az, k++);
      ctx.setTransform(base);
      ctx.translate(x, y);
      ctx.rotate(d.rot);
      ctx.globalAlpha = d.a;
      ctx.drawImage(dabs[d.v % dabs.length], -d.w / 2, -d.h / 2, d.w, d.h);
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
    if (st) { st.i = n; st.carry = carry; st.k = k; }
  }

  function drawStroke(ctx, s, st) {
    if (!s.pts.length) return;
    const P = pen(s);
    ctx.save();
    if (P.kind === 'line') lineStroke(ctx, s, P);
    else if (P.kind === 'nib') nibStroke(ctx, s, P);
    else if (P.kind === 'flat') flatStroke(ctx, s, P);
    else stampStroke(ctx, s, P, st);
    ctx.restore();
  }

  function renderPage(ctx, strokes, paper) {
    drawPaper(ctx, paper);
    for (const s of strokes) drawStroke(ctx, s);
  }

  // Roughly how far ink reaches from the centre line, for erasing.
  function halfWidth(s) {
    const P = pen(s);
    let h;
    if (P.kind === 'line') h = P.w(s.size, 1) / 2;
    else if (P.kind === 'nib') h = s.size * P.nib * 1.35;
    else if (P.kind === 'flat') h = s.size * P.wk / 2;
    else h = s.size * 0.6;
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
    const rr = r + halfWidth(s);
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
    const p = s.pts, n = p.length / 3, tl = s.tl;
    const pieces = [];
    let cur = null;
    const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;
    const add = (px, py, pp, a, z) => {
      if (Math.hypot(px - x, py - y) < rr) { if (cur) { pieces.push(cur); cur = null; } return; }
      if (!cur) cur = { pts: [], tl: tl ? [] : null };
      cur.pts.push(r1(px), r1(py), r2(pp));
      if (tl) cur.tl.push(r2(a), r2(z));
    };
    for (let i = 0; i < n; i++) {
      if (i) {
        const x0 = p[i * 3 - 3], y0 = p[i * 3 - 2], x1 = p[i * 3], y1 = p[i * 3 + 1];
        const steps = Math.floor(Math.hypot(x1 - x0, y1 - y0) / Math.max(1, rr / 3));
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

  return { PW, PH, DEFAULT_PAGE, PENS, ORDER, lum, drawPaper, drawStroke, renderPage, hit, cut, halfWidth };
})();
