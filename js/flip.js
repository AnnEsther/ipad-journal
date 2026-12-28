// Page-curl renderer. Draws one frame of a page turn onto a 2D canvas using cached page images.
//
// Geometry (page-local coordinates, spine at x = 0, right page spans 0..W):
//   C = the grabbed corner of the turning page (W, 0) or (W, H)
//   F = where that corner is now
//   The fold line is the perpendicular bisector of C and F. The part of the page beyond the
//   fold (the side containing C) is reflected across the fold line and shows the back of the page.
export const Flip = (() => {
  function clip(poly, mx, my, nx, ny, positive) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const da = (a[0] - mx) * nx + (a[1] - my) * ny;
      const db = (b[0] - mx) * nx + (b[1] - my) * ny;
      const ina = positive ? da >= 0 : da <= 0;
      const inb = positive ? db >= 0 : db <= 0;
      if (ina) out.push(a);
      if (ina !== inb) {
        const t = da / (da - db);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    return out;
  }
  function path(ctx, poly) {
    ctx.beginPath();
    ctx.moveTo(poly[0][0], poly[0][1]);
    for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i][0], poly[i][1]);
    ctx.closePath();
  }
  function gutter(ctx, W, H, left) {
    let g = ctx.createLinearGradient(0, 0, W * 0.08, 0);
    g.addColorStop(0, 'rgba(0,0,0,0.18)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W * 0.08, H);
    if (left) {
      g = ctx.createLinearGradient(0, 0, -W * 0.08, 0);
      g.addColorStop(0, 'rgba(0,0,0,0.18)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(-W * 0.08, 0, W * 0.08, H);
    }
  }

  // s = { W, H, ox, oy, dpr, F, C, turn, under, left, paper }
  function render(ctx, s) {
    const { W, H, C, F } = s;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.setTransform(s.dpr, 0, 0, s.dpr, s.ox * s.dpr, s.oy * s.dpr);

    if (s.left) ctx.drawImage(s.left, -W, 0, W, H);
    ctx.drawImage(s.under, 0, 0, W, H);

    const vx = C.x - F.x, vy = C.y - F.y, len = Math.hypot(vx, vy);
    if (len < 0.5) {
      ctx.drawImage(s.turn, 0, 0, W, H);
      gutter(ctx, W, H, s.left);
      return;
    }
    const nx = vx / len, ny = vy / len, mx = (C.x + F.x) / 2, my = (C.y + F.y) / 2;
    const rect = [[0, 0], [W, 0], [W, H], [0, H]];
    const remain = clip(rect, mx, my, nx, ny, false);
    const folded = clip(rect, mx, my, nx, ny, true);
    const t = Math.max(0, Math.min(1, (C.x - F.x) / (2 * W)));
    const k = Math.min(1, Math.sin(Math.PI * t) * 1.8);
    const half = len / 2;

    // Crease shadow on the page being revealed underneath.
    if (folded.length > 2) {
      ctx.save();
      path(ctx, folded); ctx.clip();
      const sw = Math.min(half * 0.9, W * 0.35) + 6;
      const g = ctx.createLinearGradient(mx, my, mx + nx * sw, my + ny * sw);
      g.addColorStop(0, `rgba(0,0,0,${0.42 * k})`);
      g.addColorStop(0.35, `rgba(0,0,0,${0.13 * k})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(-W, -H, 3 * W, 3 * H);
      ctx.restore();
    }

    // The flat, not-yet-lifted part of the turning page.
    if (remain.length > 2) {
      ctx.save();
      path(ctx, remain); ctx.clip();
      ctx.drawImage(s.turn, 0, 0, W, H);
      ctx.restore();
    }
    gutter(ctx, W, H, s.left);
    if (folded.length < 3) return;

    const flap = folded.map((p) => {
      const d = (p[0] - mx) * nx + (p[1] - my) * ny;
      return [p[0] - 2 * d * nx, p[1] - 2 * d * ny];
    });

    // Soft drop shadow the lifted page casts.
    ctx.save();
    ctx.shadowColor = `rgba(0,0,0,${0.34 * k + 0.04})`;
    ctx.shadowBlur = 22 * s.dpr;
    ctx.shadowOffsetX = -nx * 8 * s.dpr * k;
    ctx.shadowOffsetY = -ny * 8 * s.dpr * k;
    path(ctx, flap);
    ctx.fillStyle = '#f6f1e6';
    ctx.fill();
    ctx.restore();

    // Back of the turning page: paper, with the front's ink faintly showing through (mirrored).
    const c = mx * nx + my * ny;
    ctx.save();
    path(ctx, flap); ctx.clip();
    ctx.transform(1 - 2 * nx * nx, -2 * nx * ny, -2 * nx * ny, 1 - 2 * ny * ny, 2 * c * nx, 2 * c * ny);
    ctx.drawImage(s.paper, 0, 0, W, H);
    ctx.globalAlpha = 0.12;
    ctx.drawImage(s.turn, 0, 0, W, H);
    ctx.restore();

    // Curvature shading across the flap: dark in the fold, a highlight, then soft falloff.
    ctx.save();
    path(ctx, flap); ctx.clip();
    const g2 = ctx.createLinearGradient(mx, my, mx - nx * half, my - ny * half);
    g2.addColorStop(0, `rgba(0,0,0,${0.24 * k})`);
    g2.addColorStop(0.16, `rgba(255,255,255,${0.12 * k})`);
    g2.addColorStop(0.55, 'rgba(255,255,255,0)');
    g2.addColorStop(1, `rgba(0,0,0,${0.1 * k})`);
    ctx.fillStyle = g2;
    ctx.fillRect(-3 * W, -2 * H, 6 * W, 5 * H);
    ctx.restore();
  }

  return { render };
})();
