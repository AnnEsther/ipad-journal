// Cover colours, textures and markup shared by the shelf, the opening animation and the edit sheet.
export const Covers = (() => {
  const COLORS = ['#7a2e2e', '#2f4a3a', '#1f3a5f', '#c9a227', '#d97757', '#6b4f8a', '#2b2b2b', '#b8a68a', '#e8c9c1', '#4f7c82', '#8c5a3c', '#f1ead8'];
  const TEXTURES = [
    ['plain', 'Smooth'], ['linen', 'Linen'], ['leather', 'Leather'], ['cloth', 'Cloth'], ['marble', 'Marbled'],
  ];
  const PAGE_COLORS = ['#fbf8f0', '#ffffff', '#f3e7cf', '#e9eef2', '#eaf1e4', '#f6e3e3', '#2b2b2e', '#1d2a3a'];
  const PAPERS = [['lined', 'Lined'], ['dotted', 'Dotted'], ['grid', 'Grid'], ['blank', 'Blank']];

  const noise = (alpha, freq) => {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='${freq}' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${alpha} 0'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>`;
    return `url('data:image/svg+xml,${encodeURIComponent(svg).replace(/'/g, '%27')}')`;
  };
  const NOISE = noise(0.28, 0.85);
  const GRAIN = noise(0.5, 1.6);

  function layers(t) {
    switch (t) {
      case 'linen':
        return `repeating-linear-gradient(0deg, rgba(255,255,255,.07) 0 1px, transparent 1px 3px), repeating-linear-gradient(90deg, rgba(0,0,0,.08) 0 1px, transparent 1px 3px), ${NOISE}`;
      case 'leather':
        return `radial-gradient(120% 80% at 30% 18%, rgba(255,255,255,.14), transparent 60%), radial-gradient(100% 90% at 85% 100%, rgba(0,0,0,.32), transparent 60%), ${GRAIN}, ${NOISE}`;
      case 'cloth':
        return `repeating-linear-gradient(45deg, rgba(255,255,255,.08) 0 2px, transparent 2px 5px), repeating-linear-gradient(-45deg, rgba(0,0,0,.09) 0 2px, transparent 2px 5px), ${NOISE}`;
      case 'marble':
        return `linear-gradient(118deg, transparent 38%, rgba(255,255,255,.16) 42%, transparent 47%), linear-gradient(64deg, transparent 58%, rgba(0,0,0,.14) 61%, transparent 66%), radial-gradient(60% 40% at 20% 30%, rgba(255,255,255,.2), transparent 70%), radial-gradient(50% 60% at 80% 65%, rgba(255,255,255,.12), transparent 70%), radial-gradient(45% 30% at 50% 92%, rgba(0,0,0,.24), transparent 70%), ${NOISE}`;
      default:
        return NOISE;
    }
  }

  function hexToRgb(h) {
    const n = parseInt(h.replace('#', ''), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbToHex(r, g, b) {
    return '#' + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
  }
  function mix(a, b, t) {
    const x = hexToRgb(a), y = hexToRgb(b);
    return rgbToHex(x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t);
  }
  function isDark(c) {
    const [r, g, b] = hexToRgb(c);
    return 0.299 * r + 0.587 * g + 0.114 * b < 150;
  }
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Board = the cloth/leather cover material without any photo.
  function boardStyle(b) {
    return `background-color:${b.color};background-image:${layers(b.texture)};`;
  }
  function artStyle(b) {
    if (b.coverImage) return `background:url('${b.coverImage}') center/cover no-repeat, ${b.color};`;
    return boardStyle(b);
  }
  function frontHTML(b) {
    const cls = b.coverImage ? 'img' : isDark(b.color) ? 'foil' : 'ink';
    return `<div class="cover-art" style="${artStyle(b)}"></div><div class="hinge"></div><div class="label ${cls}"><span>${esc(b.title || 'Untitled')}</span></div><div class="sheen"></div>`;
  }
  function spineStyle(b) {
    const text = isDark(b.color) ? '#ead08f' : '#2b2118';
    return `background:linear-gradient(90deg, rgba(0,0,0,.4), rgba(255,255,255,.12) 30%, rgba(0,0,0,.08) 70%, rgba(0,0,0,.45)), ${b.color};color:${text};`;
  }

  // Page-block edge seen on the shelf, tinted to the book's page colour.
  function pagesStyle(b) {
    if (!b.pageColor) return '';
    return `background:linear-gradient(90deg, rgba(0,0,0,.25), rgba(0,0,0,0) 20%, rgba(0,0,0,0) 80%, rgba(0,0,0,.25)), repeating-linear-gradient(90deg, ${mix(b.pageColor, '#ffffff', 0.15)} 0 1px, ${mix(b.pageColor, '#000000', 0.15)} 1px 2px);`;
  }

  // Decoded images by data URL, so pictures are decoded once per session.
  const imgCache = new Map();
  function loadImage(url) {
    if (!url) return Promise.resolve(null);
    if (imgCache.has(url)) return imgCache.get(url);
    const p = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });
    imgCache.set(url, p);
    if (imgCache.size > 24) imgCache.delete(imgCache.keys().next().value);
    return p;
  }

  // Read a picked photo, centre-crop it to w x h and return a JPEG data URL plus its average colour.
  async function readPhoto(file, w, h, q = 0.84) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
      const iw = img.naturalWidth * s, ih = img.naturalHeight * s;
      ctx.drawImage(img, (w - iw) / 2, (h - ih) / 2, iw, ih);
      const t = document.createElement('canvas');
      t.width = t.height = 1;
      const tc = t.getContext('2d');
      tc.drawImage(c, 0, 0, 1, 1);
      const d = tc.getImageData(0, 0, 1, 1).data;
      return { url: c.toDataURL('image/jpeg', q), avg: rgbToHex(d[0], d[1], d[2]) };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // Endpaper (inside of the cover), drawn to a canvas so the reader's left page matches it exactly.
  function endpaper(b, w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    const base = mix(b.color, '#efe6d2', 0.4);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    const step = Math.max(12, Math.round(w / 24));
    ctx.fillStyle = isDark(base) ? 'rgba(255,255,255,.11)' : 'rgba(0,0,0,.08)';
    for (let y = step / 2, row = 0; y < h + step; y += step * 0.866, row++) {
      for (let x = row % 2 ? step : step / 2; x < w + step; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, y - step * 0.22); ctx.lineTo(x + step * 0.16, y); ctx.lineTo(x, y + step * 0.22); ctx.lineTo(x - step * 0.16, y);
        ctx.fill();
      }
    }
    return c;
  }

  return { NOISE, GRAIN, noise, layers, COLORS, TEXTURES, PAPERS, PAGE_COLORS, mix, isDark, esc, boardStyle, artStyle, frontHTML, spineStyle, pagesStyle, endpaper, loadImage, readPhoto };
})();
