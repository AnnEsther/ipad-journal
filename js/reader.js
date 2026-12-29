// Inside a book: drawing, page turning, zooming and the page overview.
//
// Input rules
//   Apple Pencil (pointerType "pen")  -> always draws, anywhere, and never turns pages.
//   Finger / mouse in the outer ~15% edge zone (zoom = 1) -> grabs the page and turns it.
//   Two fingers -> pinch zoom / pan. Pinching in from 100% opens the page overview.
//   One finger elsewhere -> draws if "draw with finger" is on (always for a mouse), else pans when zoomed.
import { App } from './app.js';
import { Covers } from './covers.js';
import { DB } from './db.js';
import { Flip } from './flip.js';
import { Ink } from './ink.js';
import { Layers } from './layers.js';
import { Sound } from './sound.js';
import { UI } from './ui.js';
export const Reader = (() => {
  const PW = Ink.PW, PH = Ink.PH, ASPECT = PW / PH, M = 10; // M = cover board margin around the pages
  const ERASER_SIZES = [8, 18, 36];
  const EDGE = 0.15;
  const ICONS = {
    pen: 'M4 20l1-4L16 5l3 3L8 19z M14 7l3 3',
    ball: 'M4 20l2.2-2.2 M6.2 17.8l1-3.4 9.3-9.3 2.4 2.4-9.3 9.3z M15 6.5l2.4 2.4',
    fountain: 'M12 2.5l5 7.5-5 11-5-11z M12 10v5 M12 15.2v0',
    callig: 'M4 20l3-1 10-10-2-2L5 17z M15 7l2-4 4 4-4 2 M4 20l1.5-3.5',
    brush: 'M14 4.5c2.5-1.5 6 1.5 5 4.5l-5.5 5.5-4-4z M9.5 10.5c-3 .2-5 2.6-5 5.5v3.5H8c3 0 5.4-2 5.5-5',
    pencil: 'M4 20l1-4L16 5l3 3L8 19z M5 16l3 3 M13.5 7.5l3 3',
    marker: 'M7 21v-4.5l8.5-11 4 3.5-8.5 11z M7 16.5l4 4 M14 7l4 3.5',
    hl: 'M14 4l6 6-8 8H7v-5z M4 21h9',
    water: 'M12 3c3 4 6.5 7.3 6.5 11.2a6.5 6.5 0 01-13 0C5.5 10.3 9 7 12 3z M9 14.5a3 3 0 003 3',
    charcoal: 'M5 19l9-13 5 3.5-9 13z M5 19l5 3.5 M3 4h7 M3 7.5h4',
    paint: 'M14 4.5c2.5-1.5 6 1.5 5 4.5l-5.5 5.5-4-4z M9.5 10.5c-3 .2-5 2.6-5 5.5v3.5H8c3 0 5.4-2 5.5-5',
    spray: 'M7 10h8v11H7z M9 10V7h4v3 M17 4v0 M20 3v0 M17 7v0 M20 7v0 M20 11v0',
    texture: 'M4 4h16v16H4z M4 12l8-8 M4 20L20 4 M12 20l8-8',
    nature: 'M5 19c0-9 5-14 15-14 0 10-5 15-14 14z M5 19l8-8',
    light: 'M12 3v4 M12 17v4 M3 12h4 M17 12h4 M6 6l2 2 M16 16l2 2 M18 6l-2 2 M8 16l-2 2 M12 10v4 M10 12h4',
    lines: 'M4 6h16 M4 12h3 M10.5 12h3 M17 12h3 M4 18v0 M8 18v0 M12 18v0 M16 18v0 M20 18v0',
    eraser: 'M9 20h11 M5 15l8-8 6 6-5 5H9z M9 11l6 6',
    eraserL: 'M12 5c5 0 8.5 2.2 8.5 5.2S17 15.5 12 15.5 3.5 13.3 3.5 10.2 7 5 12 5z M7 15c-2 1-2 3.5 0 4s3 1.5 2 3',
    eraserP: 'M9 20h11 M5 15l8-8 6 6-5 5H9z M9 11l6 6 M3 21l1.5-1.5 M3 18l1 .2',
  };

  // Tool preferences survive between sessions (per device).
  const PREF_KEY = 'shelf-tools';
  const prefs = Object.assign(
    { pen: 'pen', recent: ['pen', 'pencil', 'hl'], color: {}, size: {}, tilt: false, eraser: 'stroke', eraserSize: 1 },
    (() => { try { return JSON.parse(localStorage.getItem(PREF_KEY)) || {}; } catch (_) { return {}; } })()
  );
  if (!Ink.PENS[prefs.pen]) prefs.pen = 'pen';
  const savePrefs = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (_) {} };
  const palette = (id) => Ink.PALETTES[Ink.PENS[id].palette];
  const ERASERS = { stroke: ['Stroke', 'Eraser: tap a stroke to remove all of it', 'eraser'], partial: ['Area', 'Eraser: rubs out only the area you touch', 'eraserP'], lasso: ['Lasso', 'Eraser: circle an area to clear everything inside it', 'eraserL'] };
  if (!ERASERS[prefs.eraser]) prefs.eraser = 'stroke';
  const penColor = (id) => prefs.color[id] || palette(id)[0];
  const penSize = (id) => (prefs.size[id] == null ? 1 : prefs.size[id]);

  let el, stage, spread, boardL, boardR, leftWrap, leftCanvas, rightWrap, pageCanvas, liveCanvas, flipCanvas;
  let indicator, titleEl, overviewEl, ovGrid, ovScroll;
  let book = null, pages = [], index = 0;
  const L = { W: 0, H: 0, ox: 0, oy: 0, sw: 0, sh: 0, sx: 0, sy: 0, spread: false };
  const zoom = { s: 1, tx: 0, ty: 0 };
  const tool = { kind: prefs.pen };          // a pen id from Ink.PENS, or 'eraser'
  let liveState = null, eraseBox = null, eraserAt = null;
  let penAt = -1e9;                          // when the Pencil last touched the page, for palm rejection
  let fingerDraw = !(navigator.maxTouchPoints > 0);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const tdpr = Math.min(dpr, 1.5);          // resolution of cached page images used while turning
  const cache = new Map();
  let paperImg = null, endImg = null, paperSpec = 'lined';
  const history = new Map();
  const saveTimers = new Map();

  // interaction state
  const touches = new Map();
  let mode = null;                   // null | draw | flipPending | flip | flipAnim | pinch | pan | ignore
  let drawPtr = null, drawIsPen = false, drawRect = null, stroke = null;
  let pinch = null, pan = null, flip = null;
  let flipRAF = 0, liveRAF = 0, zoomRAF = 0, zoomFinish = null;

  const $ = (id) => document.getElementById(id);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  // ------------------------------------------------------------------ setup
  function init() {
    el = $('reader'); stage = $('stage'); spread = $('spread');
    boardL = $('boardL'); boardR = $('boardR');
    leftWrap = $('leftPage'); leftCanvas = $('leftCanvas');
    rightWrap = $('rightPage'); pageCanvas = $('pageCanvas'); liveCanvas = $('liveCanvas');
    flipCanvas = $('flipCanvas'); indicator = $('pageIndicator'); titleEl = $('readerTitle');
    overviewEl = $('overview'); ovGrid = $('ovGrid'); ovScroll = $('ovScroll');

    stage.addEventListener('pointerdown', onDown);
    stage.addEventListener('pointermove', onMove);
    stage.addEventListener('pointerup', onUp);
    stage.addEventListener('pointercancel', onUp);
    stage.addEventListener('wheel', onWheel, { passive: false });
    // Safari holds back quick Pencil strokes to see whether they are Scribble handwriting or a tap
    // gesture, unless the page claims the touch itself.
    for (const t of ['touchstart', 'touchmove']) stage.addEventListener(t, (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    document.addEventListener('visibilitychange', () => { if (document.hidden) flushSaves(); });

    $('backBtn').addEventListener('click', () => App.closeBook());
    indicator.addEventListener('click', openOverview);
    $('pagesBtn').addEventListener('click', openOverview);
    $('ovDone').addEventListener('click', closeOverview);
    $('ovCloseBook').addEventListener('click', () => App.closeBook());
    $('undoBtn').addEventListener('click', undo);
    $('redoBtn').addEventListener('click', redo);
    $('fingerBtn').addEventListener('click', () => { fingerDraw = !fingerDraw; updateTools(); });
    $('toolSeg').addEventListener('click', (e) => {
      const b = e.target.closest('[data-tool]');
      if (!b) return;
      if (b.dataset.tool === 'case') return openPenCase(b);
      if (b.dataset.tool === 'eraser' && tool.kind === 'eraser') {   // tap the eraser again for the next mode
        const ids = Object.keys(ERASERS);
        return setEraser(ids[(ids.indexOf(prefs.eraser) + 1) % ids.length]);
      }
      selectTool(b.dataset.tool);
    });
    $('sizeSeg').addEventListener('click', (e) => {
      const b = e.target.closest('[data-size]');
      if (!b) return;
      if (tool.kind === 'eraser') prefs.eraserSize = +b.dataset.size;
      else prefs.size[tool.kind] = +b.dataset.size;
      savePrefs(); updateTools();
    });
    $('colorSeg').addEventListener('click', (e) => {
      const er = e.target.closest('[data-er]');
      if (er) return setEraser(er.dataset.er);
      const b = e.target.closest('[data-color]');
      if (!b) return;
      if (tool.kind === 'eraser') tool.kind = prefs.pen;
      prefs.color[tool.kind] = b.dataset.color;
      savePrefs(); updateTools();
    });
    $('colorSeg').addEventListener('input', (e) => {
      if (e.target.type !== 'color') return;
      if (tool.kind === 'eraser') tool.kind = prefs.pen;
      prefs.color[tool.kind] = e.target.value;
      savePrefs(); updateTools(true);
    });
    $('layersBtn').addEventListener('click', openLayers);
    $('tiltBtn').addEventListener('click', () => setTilt(!prefs.tilt));
    initOverviewPinch();

    window.addEventListener('resize', () => { if (book) { resetZoom(); layout(); } });
    window.addEventListener('keydown', onKey);
    window.addEventListener('pagehide', flushSaves);
    document.addEventListener('visibilitychange', () => { if (document.hidden) flushSaves(); });
  }

  function onKey(e) {
    if (!book || App.busy || document.querySelector('.sheet-backdrop, .menu-backdrop')) return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if (mode) return;
    if (!overviewEl.classList.contains('hidden')) { if (e.key === 'Escape') closeOverview(); return; }
    if (e.key === 'ArrowRight' || e.key === 'PageDown') autoFlip('fwd');
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') autoFlip('back');
    else if (e.key === 'Escape') App.closeBook();
  }

  const icon = (id) => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${ICONS[id]}"/></svg>`;

  const penIcon = (id) => icon(ICONS[id] ? id : { sketch: 'pencil', ink: 'pen' }[Ink.PENS[id].group] || Ink.PENS[id].group);

  function selectTool(id) {
    tool.kind = id;
    if (id !== 'eraser') {
      prefs.pen = id;
      prefs.recent = [id, ...prefs.recent.filter((x) => x !== id && Ink.PENS[x])].slice(0, 3);
    }
    savePrefs();
    updateTools();
  }

  function setEraser(mode) {
    prefs.eraser = mode;
    selectTool('eraser');
    UI.toast(ERASERS[mode][1]);
  }

  function setTilt(on) {
    prefs.tilt = on;
    savePrefs();
    updateTools();
    UI.toast(on
      ? 'Tilt on: lean the Pencil to shade with the pencil, widen brushes and turn the nib'
      : 'Tilt off: the Pencil’s angle is ignored');
  }

  function updateTools(keepColorInput) {
    const seg = $('toolSeg');
    const recent = prefs.recent.filter((x) => Ink.PENS[x]);
    seg.innerHTML = recent.map((id) => `<button data-tool="${id}" title="${Ink.PENS[id].label}" aria-label="${Ink.PENS[id].label}" aria-pressed="${tool.kind === id}" class="${tool.kind === id ? 'on' : ''}">${penIcon(id)}<b class="ink-dot" style="background:${penColor(id)}"></b></button>`).join('')
      + `<button data-tool="eraser" title="Eraser" aria-label="Eraser, ${ERASERS[prefs.eraser][0]}" aria-pressed="${tool.kind === 'eraser'}" class="${tool.kind === 'eraser' ? 'on' : ''}">${icon(ERASERS[prefs.eraser][2])}</button>`
      + `<button data-tool="case" title="All pens" aria-label="All pens" aria-haspopup="dialog" class="case-btn"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 7h16v12H4z M8 7V5h8v2 M8 11v4 M12 11v4 M16 11v4"/></svg></button>`;
    const id = tool.kind === 'eraser' ? prefs.pen : tool.kind;
    const cur = penColor(id);
    Ink.warm(id, cur);
    const list = palette(id);
    const custom = !list.includes(cur);
    if (tool.kind === 'eraser') {         // the colours make way for the eraser's modes
      $('colorSeg').innerHTML = Object.keys(ERASERS).map((m) => `<button class="mode${prefs.eraser === m ? ' on' : ''}" data-er="${m}" title="${ERASERS[m][1]}" aria-pressed="${prefs.eraser === m}">${ERASERS[m][0]}</button>`).join('');
      $('colorSeg').setAttribute('aria-label', 'Eraser mode');
    } else if (!keepColorInput) {
      $('colorSeg').setAttribute('aria-label', 'Ink colour');
      $('colorSeg').innerHTML = list
        .map((c) => `<button class="swatch${tool.kind !== 'eraser' && cur === c ? ' on' : ''}" data-color="${c}" style="background:${c}" aria-label="Ink ${c}" aria-pressed="${tool.kind !== 'eraser' && cur === c}"></button>`)
        .join('') + `<label class="swatch custom-ink${custom && tool.kind !== 'eraser' ? ' on' : ''}" title="Any colour" style="${custom ? 'background:' + cur : ''}"><input type="color" aria-label="Any ink colour" value="${/^#[0-9a-f]{6}$/i.test(cur) ? cur : '#000000'}"></label>`;
    } else {
      const lab = $('colorSeg').querySelector('.custom-ink');
      $('colorSeg').querySelectorAll('.swatch').forEach((b) => b.classList.remove('on'));
      lab.classList.add('on'); lab.style.background = cur;
    }
    const si = tool.kind === 'eraser' ? prefs.eraserSize : penSize(tool.kind);
    $('sizeSeg').querySelectorAll('button').forEach((b) => {
      b.classList.toggle('on', +b.dataset.size === si);
      b.setAttribute('aria-pressed', +b.dataset.size === si);
    });
    $('tiltBtn').classList.toggle('on', prefs.tilt);
    $('tiltBtn').setAttribute('aria-pressed', prefs.tilt);
    $('fingerBtn').setAttribute('aria-pressed', fingerDraw);
    $('tiltBtn').title = prefs.tilt ? 'Tilt shading on' : 'Tilt shading off';
    $('fingerBtn').classList.toggle('on', fingerDraw);
    $('fingerBtn').title = fingerDraw ? 'Finger drawing on' : 'Finger drawing off (Pencil only)';
  }

  // The pen case: every pen with a live sample of how it draws, plus eraser and tilt options.
  function sampleStroke(id, color, size, tilt) {
    const pts = [], tl = tilt ? [] : null;
    for (let i = 0; i <= 90; i++) {
      const t = i / 90;
      const x = 60 + t * 880, y = 150 + Math.sin(t * Math.PI * 2.2) * 70 * (0.6 + t * 0.4);
      const pr = Math.min(1, 0.15 + Math.sin(t * Math.PI) * 0.95);
      pts.push(x, y, pr);
      if (tl) tl.push(t < 0.5 ? 0.85 : 0.3, -0.9);
    }
    // broad brushes are shown scaled down so that every sample fits its tile
    const P = Ink.PENS[id], reach = P.kind === 'stamp' && P.w ? (P.w[0] + P.w[1]) * (1 + (P.sc || 0)) : P.kind === 'glow' ? P.halo : P.kind === 'rake' ? 5 : 2;
    const s = { tool: id, color, size: Math.min(P.sizes[size] * 2.2, 190 / reach), pts, seed: 7 };
    if (tl) s.tl = tl;
    return s;
  }
  let caseGroup = null;
  function openPenCase(anchor) {
    const back = document.createElement('div');
    back.className = 'menu-backdrop';
    if (!caseGroup) caseGroup = Ink.PENS[prefs.pen].group;
    back.innerHTML = `<div class="pen-case">
      <div class="pen-sets" role="tablist" aria-label="Pen sets">${Ink.GROUPS.map((g) => `<button role="tab" data-set="${g.id}">${g.label}</button>`).join('')}</div>
      <div class="pen-main">
        <div class="pen-grid" role="tabpanel"></div>
        <div class="pen-opts">
          <label class="switch-row"><span><b>Tilt shading</b><em>Lean the Apple Pencil to shade with pencils and charcoal, broaden brushes and turn the nibs. Samples show the tilted half on the right.</em></span><input type="checkbox"${prefs.tilt ? ' checked' : ''}></label>
        </div>
      </div></div>`;
    UI.present(back, { label: 'Pens', focus: false });
    const box = back.firstElementChild, grid = box.querySelector('.pen-grid');
    const r = anchor.getBoundingClientRect();
    const w = Math.min(720, innerWidth - 24);
    box.style.width = w + 'px';
    box.style.left = clamp(r.left + r.width / 2 - w / 2, 12, innerWidth - w - 12) + 'px';
    box.style.top = r.bottom + 10 + 'px';
    const k = Math.min(2, window.devicePixelRatio || 1);
    const draw = () => grid.querySelectorAll('.pen-tile').forEach((t) => {
      const id = t.dataset.pen, c = t.querySelector('canvas');
      const cw = c.clientWidth || 160, ch = c.clientHeight || 54;
      c.width = cw * k; c.height = ch * k;
      const ctx = c.getContext('2d');
      ctx.fillStyle = Ink.PENS[id].palette === 'light' || penColor(id) === '#ffffff' ? '#22252e' : Ink.DEFAULT_PAGE;
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.scale(c.width / 1000, c.height / 300);
      Ink.drawStroke(ctx, sampleStroke(id, penColor(id), penSize(id), prefs.tilt));
    });
    const show = (id) => {
      caseGroup = id;
      box.querySelectorAll('[data-set]').forEach((b) => {
        const on = b.dataset.set === id;
        b.classList.toggle('on', on); b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1;
        if (on) b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      });
      grid.innerHTML = Ink.GROUPS.find((g) => g.id === id).pens.map((x) => `<button class="pen-tile${tool.kind === x ? ' on' : ''}" data-pen="${x}" aria-pressed="${tool.kind === x}"><canvas></canvas><span>${Ink.PENS[x].label}</span></button>`).join('');
      grid.scrollTop = 0;
      draw();
    };
    show(caseGroup);
    (grid.querySelector('.on') || grid.firstElementChild).focus({ preventScroll: true });
    const close = () => UI.closeBackdrop(back);
    back.addEventListener('pointerdown', (e) => { if (e.target === back) close(); });
    box.addEventListener('click', (e) => {
      const g = e.target.closest('[data-set]');
      if (g) return show(g.dataset.set);
      const t = e.target.closest('[data-pen]');
      if (t) { selectTool(t.dataset.pen); close(); }
    });
    box.querySelector('.pen-sets').addEventListener('keydown', (e) => {
      const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      const n = Ink.GROUPS.length, i = Ink.GROUPS.findIndex((g) => g.id === caseGroup);
      show(Ink.GROUPS[(i + step + n) % n].id);
      box.querySelector('[data-set].on').focus();
    });
    box.querySelector('input[type=checkbox]').addEventListener('change', (e) => { setTilt(e.target.checked); draw(); });
  }

  // ------------------------------------------------------------------ open / close
  async function load(b) {
    book = b;
    index = 0;
    history.clear();
    clearCache();
    const loaded = await Promise.all(b.pages.map((id) => DB.get('pages', id)));
    pages = loaded.map((p, i) => Layers.normalize(p || { id: b.pages[i], bookId: b.id }));
    if (!pages.length) addPage();
    paperSpec = { paper: b.paper, color: b.pageColor, fade: b.pageFade, texture: b.pageTexture, grain: b.pageGrain, img: await Covers.loadImage(b.pageImage) };
    for (const w of [leftWrap, rightWrap]) w.style.background = b.pageColor || '';
    titleEl.textContent = b.title;
    boardL.style.cssText = Covers.boardStyle(b);
    boardR.style.cssText = Covers.boardStyle(b);
    zoom.s = 1; zoom.tx = 0; zoom.ty = 0;
    applyZoom();
    mode = null; flip = null; touches.clear();
    overviewEl.classList.add('hidden');
    el.style.transition = 'none';
    el.style.opacity = '0';
    el.classList.remove('hidden');
    el.classList.add('opening');
    updateTools();
    layout();
  }

  function fadeIn() {
    el.offsetWidth;
    el.style.transition = 'opacity .42s ease-out';
    el.style.opacity = '1';
  }
  function fadeOut() {
    el.style.transition = 'opacity .45s ease-in';
    el.style.opacity = '0';
  }
  function reveal() { el.classList.remove('opening'); }

  function prepareClose() {
    flushSaves();
    if (mode === 'draw') endDraw();
    flipCanvas.style.display = 'none';
    mode = null; flip = null;
    overviewEl.classList.add('hidden');
    resetZoom();
    el.classList.add('opening');
    return { img: frontImg(index), end: endImg, R: pageRect() };
  }
  function hide() {
    el.classList.add('hidden');
    el.style.opacity = '';
    book = null;
    pages = [];
    clearTimeout(settleTimer); settleBox = null;
    freeCover(); Ink.release();
    clearCache();
  }

  function pageRect() { return { x: L.sx + L.ox, y: L.sy + L.oy, W: L.W, H: L.H, M }; }

  // ------------------------------------------------------------------ layout & rendering
  function place(node, x, y, w, h) {
    node.style.left = x + 'px'; node.style.top = y + 'px';
    node.style.width = w + 'px'; node.style.height = h + 'px';
  }

  function layout() {
    if (!book) return;
    const r = stage.getBoundingClientRect();
    L.sw = r.width; L.sh = r.height; L.sx = r.left; L.sy = r.top;
    const padX = 24, padT = 22, padB = 66;
    const aw = L.sw - padX * 2, ah = L.sh - padT - padB;
    let H = ah, W = H * ASPECT;
    L.spread = 2 * (W + M) <= aw;           // landscape: a two-page spread, portrait: one page
    if (!L.spread && W + 2 * M > aw) { W = aw - 2 * M; H = W / ASPECT; }
    L.W = Math.floor(W); L.H = Math.floor(H);
    L.ox = Math.round(L.spread ? L.sw / 2 : (L.sw - L.W) / 2);
    L.oy = Math.round(padT + (ah - L.H) / 2);
    place(rightWrap, L.ox, L.oy, L.W, L.H);
    place(leftWrap, L.ox - L.W, L.oy, L.W, L.H);
    place(boardR, L.ox, L.oy - M, L.W + M, L.H + 2 * M);
    place(boardL, L.ox - L.W - M, L.oy - M, L.W + M, L.H + 2 * M);
    flipCanvas.width = Math.round(L.sw * dpr);
    flipCanvas.height = Math.round(L.sh * dpr);

    clearCache();
    const pw = Math.round(L.W * tdpr), ph = Math.round(L.H * tdpr);
    paperImg = mk(pw, ph);
    const pc = paperImg.getContext('2d');
    pc.scale(pw / PW, ph / PH);
    Ink.drawPaper(pc, paperSpec);
    endImg = Covers.endpaper(book, pw, ph);
    leftCanvas.width = pw; leftCanvas.height = ph;
    renderStatic();
  }

  function clearCache() {
    for (const c of cache.values()) { c.width = 0; c.height = 0; } // lets iOS Safari reclaim canvas memory
    cache.clear();
  }
  function remember(key, c) {
    cache.set(key, c);
    if (cache.size > 10) {
      const k = cache.keys().next().value;
      const old = cache.get(k);
      cache.delete(k);
      old.width = 0; old.height = 0;
    }
    return c;
  }
  // Front of page i as an image (blank paper for a not-yet-created page).
  function frontImg(i) {
    if (i < 0 || i >= pages.length) return paperImg;
    const p = pages[i];
    const hit = cache.get(p.id);
    if (hit) { cache.delete(p.id); cache.set(p.id, hit); return hit; }
    const c = mk(paperImg.width, paperImg.height);
    const ctx = c.getContext('2d');
    ctx.scale(c.width / PW, c.height / PH);
    Ink.renderPage(ctx, p.layers, paperSpec);
    return remember(p.id, c);
  }
  // Back of page i (what it looks like lying on the left): mirrored paper with faint show-through.
  function backImg(i) {
    if (i < 0) return endImg;
    if (i >= pages.length) return paperImg;
    const key = 'b' + pages[i].id;
    const hit = cache.get(key);
    if (hit) return hit;
    const front = frontImg(i);
    const c = mk(paperImg.width, paperImg.height);
    const ctx = c.getContext('2d');
    ctx.translate(c.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(paperImg, 0, 0);
    ctx.globalAlpha = 0.12;
    ctx.drawImage(front, 0, 0);
    return remember(key, c);
  }
  function invalidate(p) {
    for (const k of [p.id, 'b' + p.id]) {
      const c = cache.get(k);
      if (c) { c.width = 0; c.height = 0; cache.delete(k); }
    }
  }

  function stack(n, dir) {
    const layers = Math.min(9, Math.ceil(n / 2));
    const out = [];
    const pc = book && book.pageColor;
    const a = pc ? Covers.mix(pc, '#000000', 0.07) : '#e9e2d2', b = pc ? Covers.mix(pc, '#000000', 0.2) : '#cfc6b2';
    for (let k = 1; k <= layers; k++) out.push(`${dir * k * 1.3}px ${k * 0.45}px 0 ${k % 2 ? a : b}`);
    out.push(`${dir * layers * 1.3}px ${layers * 0.45 + 2}px 6px rgba(0,0,0,.28)`);
    return out.join(',');
  }

  function renderStatic() {
    renderPage();
    const lc = leftCanvas.getContext('2d');
    lc.setTransform(1, 0, 0, 1, 0, 0);
    lc.drawImage(backImg(index - 1), 0, 0, leftCanvas.width, leftCanvas.height);
    rightWrap.style.boxShadow = stack(pages.length - 1 - index, 1);
    leftWrap.style.boxShadow = stack(index, -1);
    indicator.textContent = `${index + 1} / ${pages.length}`;
    updateUndo();
  }

  function resolution() {
    let f = dpr * Math.max(1, zoom.s);
    const maxArea = 12e6;
    if (L.W * L.H * f * f > maxArea) f = Math.sqrt(maxArea / (L.W * L.H));
    return f;
  }
  function renderPage() {
    const f = resolution();
    const w = Math.round(L.W * f), h = Math.round(L.H * f);
    if (pageCanvas.width !== w || pageCanvas.height !== h) {
      pageCanvas.width = w; pageCanvas.height = h;
      liveCanvas.width = w; liveCanvas.height = h;
    }
    const ctx = pageCanvas.getContext('2d');
    ctx.setTransform(w / PW, 0, 0, h / PH, 0, 0);
    const t0 = performance.now();
    Ink.renderPage(ctx, pages[index].layers, paperSpec);
    pageCost = performance.now() - t0;
    clearTimeout(settleTimer); settleBox = null;
    coverStale = true;
    clearTimeout(coverTimer);
    if (needsUnder()) coverTimer = setTimeout(() => { if (book && !mode) buildCover(); }, 80);
    else freeCover();
  }

  // Drawing on a layer with others above it: the page canvas already shows every layer, and the wet ink
  // is drawn on the live canvas over it with the parts that the upper layers cover cut out.
  let cover = null, under = null, coverStale = true, coverTimer = 0, settleBox = null, settleTimer = 0;
  let pageCost = 0;                       // ms the last full redraw took
  function layersAbove() {
    const p = pages[index];
    return p.layers.slice(p.layers.indexOf(Layers.active(p)) + 1).filter((l) => !l.hidden && l.opacity && l.strokes.length);
  }
  // The wet stroke is kept apart if layers lie above it, or if its own layer is see-through or blended.
  const needsUnder = () => layersAbove().length > 0 || !Layers.plain(Layers.active(pages[index]));
  function buildCover() {
    coverStale = false;
    const up = layersAbove();
    if (!needsUnder()) return freeCover();
    const w = pageCanvas.width, h = pageCanvas.height;
    if (!cover) { cover = mk(w, h); under = mk(w, h); }
    for (const c of [cover, under]) if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const ctx = cover.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.setTransform(w / PW, 0, 0, h / PH, 0, 0);
    Ink.renderLayers(ctx, up, null, true);
  }
  function freeCover() {
    for (const c of [cover, under]) if (c) { c.width = 0; c.height = 0; }
    cover = under = null;
  }
  // Put the ink from the under canvas on ctx, minus what the upper layers cover.
  function blitUnder(ctx, box) {
    const kx = under.width / PW, ky = under.height / PH;
    const x = Math.max(0, Math.floor(box[0] * kx)), y = Math.max(0, Math.floor(box[1] * ky));
    const w = Math.min(under.width, Math.ceil(box[2] * kx)) - x, h = Math.min(under.height, Math.ceil(box[3] * ky)) - y;
    if (w <= 0 || h <= 0) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(x, y, w, h);
    ctx.drawImage(under, x, y, w, h, x, y, w, h);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.drawImage(cover, x, y, w, h, x, y, w, h);
    ctx.globalCompositeOperation = 'source-over';
  }
  const join = (a, b) => (a ? [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])] : b);
  // Redraw a part of the page exactly, once the hand has paused.
  function settleLater(box) {
    settleBox = join(settleBox, box);
    clearTimeout(settleTimer);
    const run = () => {
      if (!book || !settleBox) return;
      if (mode) { settleTimer = setTimeout(run, 400); return; }
      const b = settleBox; settleBox = null; renderRegion(b);
    };
    settleTimer = setTimeout(run, 600);
  }
  // Redraw only the part of the page inside box (page units), so erasing stays quick on a full page.
  function renderRegion(box) {
    const w = pageCanvas.width, h = pageCanvas.height, kx = w / PW, ky = h / PH;
    const x0 = Math.floor(clamp(box[0], 0, PW) * kx), y0 = Math.floor(clamp(box[1], 0, PH) * ky);
    const x1 = Math.ceil(clamp(box[2], 0, PW) * kx), y1 = Math.ceil(clamp(box[3], 0, PH) * ky);
    if (x1 <= x0 || y1 <= y0) return;
    const ctx = pageCanvas.getContext('2d');
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath(); ctx.rect(x0, y0, x1 - x0, y1 - y0); ctx.clip();
    ctx.setTransform(kx, 0, 0, ky, 0, 0);
    Ink.renderPage(ctx, pages[index].layers, paperSpec, [x0 / kx, y0 / ky, x1 / kx, y1 / ky]);
    ctx.restore();
  }

  // ------------------------------------------------------------------ pointer routing
  function capture(id) { try { stage.setPointerCapture(id); } catch (_) {} }
  function sp(e) { return { x: e.clientX - L.sx, y: e.clientY - L.sy }; }

  function onDown(e) {
    if (!book || App.busy) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    const pt = sp(e);

    if (e.pointerType === 'pen') {
      // The Pencil always wins: whatever a palm or finger had started gives way at once.
      penAt = performance.now();
      if (mode === 'draw') { if (drawIsPen) endDraw(); else discardStroke(); }
      else if (mode === 'flipAnim') flip.finish();
      else if (mode === 'flip') finishFlip(false);
      else if (mode === 'pinch') { zoom.s = pinch.s0; zoom.tx = pinch.tx0; zoom.ty = pinch.ty0; pinch = null; applyZoom(); }
      if (zoomFinish) zoomFinish();
      touches.clear();
      mode = null; flip = null; pan = null;
      capture(e.pointerId);
      startDraw(e);
      return;
    }

    // palm rejection: ignore touches while the Pencil is down and just after it lifts
    if (e.pointerType === 'touch' && ((mode === 'draw' && drawIsPen) || performance.now() - penAt < 400)) return;
    if (e.pointerType === 'touch') touches.set(e.pointerId, pt);
    if (mode === 'flipAnim') return;
    if (e.pointerType === 'touch' && touches.size >= 2) {
      if (mode === 'flip') return;
      if (mode === 'draw') discardStroke();
      if (touches.size === 2) {
        for (const id of touches.keys()) { try { stage.setPointerCapture(id); } catch (_) {} }
        startPinch();
      }
      return;
    }
    if (mode) return;
    capture(e.pointerId);

    const lx = pt.x - L.ox, ly = pt.y - L.oy;
    if (zoom.s <= 1.01) {
      const inY = ly > -24 && ly < L.H + 24;
      if (inY && lx > L.W * (1 - EDGE) && lx < L.W + 48) return startPending('fwd', e, pt);
      const back = L.spread ? lx < -L.W * (1 - EDGE) && lx > -L.W - 48 : lx > -48 && lx < L.W * EDGE;
      if (inY && back && index > 0) return startPending('back', e, pt);
    }
    if (e.pointerType === 'mouse' || fingerDraw) return startDraw(e);
    if (zoom.s > 1.01) { mode = 'pan'; pan = { id: e.pointerId, x: pt.x, y: pt.y }; }
  }

  function onMove(e) {
    if (!book) return;
    const pt = sp(e);
    if (e.pointerType === 'touch' && touches.has(e.pointerId)) touches.set(e.pointerId, pt);
    switch (mode) {
      case 'draw': if (e.pointerId === drawPtr) moveDraw(e); break;
      case 'flipPending':
        if (e.pointerId === flip.id && Math.hypot(pt.x - flip.start.x, pt.y - flip.start.y) > 6) { beginFlip(); moveFlip(pt); }
        break;
      case 'flip': if (e.pointerId === flip.id) moveFlip(pt); break;
      case 'pinch': movePinch(); break;
      case 'pan':
        if (e.pointerId === pan.id) {
          zoom.tx += pt.x - pan.x; zoom.ty += pt.y - pan.y; pan.x = pt.x; pan.y = pt.y;
          clampZoom(zoom); applyZoom();
        }
        break;
    }
  }

  function onUp(e) {
    const cancelled = e.type === 'pointercancel';
    touches.delete(e.pointerId);
    if (e.pointerType === 'pen') penAt = performance.now();
    switch (mode) {
      case 'draw':
        if (e.pointerId === drawPtr) { if (cancelled && !drawIsPen) discardStroke(); else endDraw(); }
        break;
      case 'flipPending':
        if (e.pointerId === flip.id) {
          const quick = !cancelled && performance.now() - flip.t0 < 350;
          const dir = flip.dir;
          mode = null; flip = null;
          if (quick) autoFlip(dir);     // a tap on the edge turns the page too
        }
        break;
      case 'flip': if (e.pointerId === flip.id) releaseFlip(cancelled); break;
      case 'pinch': if (touches.size < 2) endPinch(); break;
      case 'pan': if (e.pointerId === pan.id) { mode = null; pan = null; } break;
      case 'ignore': if (touches.size === 0) mode = null; break;
    }
  }

  function onWheel(e) {
    if (!book || mode) return;
    e.preventDefault();
    if (e.ctrlKey) {                       // trackpad pinch / ctrl+wheel
      const pt = sp(e);
      const s = clamp(zoom.s * Math.exp(-e.deltaY * 0.01), 1, 5);
      const px = (pt.x - zoom.tx) / zoom.s, py = (pt.y - zoom.ty) / zoom.s;
      zoom.s = s; zoom.tx = pt.x - px * s; zoom.ty = pt.y - py * s;
    } else if (zoom.s > 1.01) {
      zoom.tx -= e.deltaX; zoom.ty -= e.deltaY;
    } else return;
    clampZoom(zoom);
    applyZoom();
    clearTimeout(onWheel.t);
    onWheel.t = setTimeout(renderPage, 200);
  }

  // ------------------------------------------------------------------ drawing
  function lp(ev) {
    const r = drawRect;
    return [
      ((ev.clientX - r.left) / r.width) * PW,
      ((ev.clientY - r.top) / r.height) * PH,
      ev.pointerType === 'pen' ? (ev.pressure > 0 ? ev.pressure : 0.5) : 0.5,
    ];
  }
  // Apple Pencil angle -> [altitude 0..1 (1 = upright), azimuth radians]. Uses altitudeAngle /
  // azimuthAngle where the browser has them, otherwise derives them from tiltX / tiltY.
  function tiltOf(ev) {
    let alt = ev.altitudeAngle, az = ev.azimuthAngle;
    if (alt == null || az == null || (alt === Math.PI / 2 && (ev.tiltX || ev.tiltY))) {
      const X = Math.tan(((ev.tiltX || 0) * Math.PI) / 180), Y = Math.tan(((ev.tiltY || 0) * Math.PI) / 180);
      if (!X && !Y) { alt = Math.PI / 2; az = 0; }
      else { az = Math.atan2(Y, X); alt = Math.atan(1 / Math.hypot(X, Y)); }
    }
    return [Math.round((alt / (Math.PI / 2)) * 100) / 100, Math.round(az * 100) / 100];
  }

  // Scratch of the tool on the page: louder and brighter the faster it moves.
  let rubAt = null;
  const roughness = () => (paperSpec.texture && paperSpec.texture !== 'smooth' ? (paperSpec.grain == null ? 0.45 : paperSpec.grain) : 0);
  function startRub(e, name) {
    rubAt = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    Sound.rub(name, roughness());
  }
  function moveRub(e) {
    if (!rubAt) return;
    const dt = e.timeStamp - rubAt.t;
    if (dt < 6) return;
    const v = Math.hypot(e.clientX - rubAt.x, e.clientY - rubAt.y) / dt;      // CSS px per ms
    rubAt = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    if (v > 0.01) Sound.move(v / 1.6, e.pointerType === 'pen' ? e.pressure : 0.5);
  }

  let drawLayer = null, wetBox = null, reach = 0;   // the layer being drawn on; the area of the wet stroke
  function startDraw(e) {
    drawLayer = Layers.active(pages[index]);
    if (drawLayer.hidden || drawLayer.locked) {
      UI.toast(`“${drawLayer.name}” is ${drawLayer.hidden ? 'hidden' : 'locked'}. Open Layers to change that or pick another.`);
      return;
    }
    mode = 'draw';
    drawPtr = e.pointerId;
    drawIsPen = e.pointerType === 'pen';
    drawRect = pageCanvas.getBoundingClientRect();
    clearLive();
    const look = tool.kind === 'eraser' ? { blend: 'normal', opacity: 1 } : Ink.liveStyle(tool.kind);
    const ink = tool.kind !== 'eraser';
    liveCanvas.style.mixBlendMode = ink && drawLayer.blend !== 'normal' ? drawLayer.blend : look.blend;
    liveCanvas.style.opacity = ink ? look.opacity * drawLayer.opacity : 1;
    if (!ink) {
      if (prefs.eraser === 'lasso') stroke = { erase: true, partial: true, before: drawLayer.strokes.slice(), poly: [] };
      else if (prefs.eraser === 'partial') stroke = { erase: true, partial: true, before: drawLayer.strokes.slice() };
      else stroke = { erase: true, removed: [] };
      startRub(e, prefs.eraser === 'lasso' ? 'ink' : 'eraser');
      eraseAt(lp(e));
      return;
    }
    const id = tool.kind;
    stroke = { tool: id, color: penColor(id), size: Ink.PENS[id].sizes[penSize(id)], pts: [] };
    if (Ink.PENS[id].kind === 'stamp') stroke.seed = 1 + Math.floor(Math.random() * 9999);
    if (prefs.tilt && drawIsPen) stroke.tl = [];
    liveState = { i: 0, carry: 0, k: 0 };
    if (coverStale) buildCover();
    if (under) {
      const u = under.getContext('2d');
      u.setTransform(1, 0, 0, 1, 0, 0);
      u.clearRect(0, 0, under.width, under.height);
      const b = Ink.bounds({ ...stroke, pts: [0, 0, 1] });
      reach = b[2]; wetBox = null;
    }
    pushPts(e);
    scheduleLive();
    startRub(e, Ink.PENS[id].group);
  }
  function events(e) {
    const list = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
    return list && list.length ? list : [e];
  }
  function pushPts(e) {
    const p = stroke.pts;
    for (const ev of events(e)) {
      const [x, y, pr] = lp(ev);
      const n = p.length;
      if (n && Math.hypot(x - p[n - 3], y - p[n - 2]) < 0.8) continue;
      p.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10, Math.round(pr * 100) / 100);
      if (stroke.tl) stroke.tl.push(...tiltOf(ev));
      if (under) wetBox = join(wetBox, [x - reach, y - reach, x + reach, y + reach]);
    }
  }
  function moveDraw(e) {
    moveRub(e);
    if (stroke.erase) { for (const ev of events(e)) eraseAt(lp(ev)); return; }
    pushPts(e);
    scheduleLive();
  }
  function scheduleLive() {
    if (liveRAF) return;
    liveRAF = requestAnimationFrame(() => {
      liveRAF = 0;
      const live = liveCanvas.getContext('2d');
      const below = under && stroke && !stroke.erase;
      const ctx = below ? under.getContext('2d') : live;
      if (eraseBox) { const b = eraseBox; eraseBox = null; renderRegion(b); }
      const inc = stroke && !stroke.erase && Ink.isIncremental(stroke.tool);
      if (!inc) {                         // most pens add only what is new; a few redraw the whole stroke
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, liveCanvas.width, liveCanvas.height);
      }
      if (!stroke) return;
      ctx.setTransform(liveCanvas.width / PW, 0, 0, liveCanvas.height / PH, 0, 0);
      if (stroke.erase) {                 // show the eraser's reach
        if (stroke.poly) {
          ctx.beginPath();
          for (const [x, y] of stroke.poly) ctx.lineTo(x, y);
          ctx.fillStyle = 'rgba(226,184,102,.16)'; ctx.fill();
          ctx.closePath(); ctx.setLineDash([12, 9]); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(150,105,30,.95)'; ctx.stroke(); ctx.setLineDash([]);
          return;
        }
        if (!eraserAt) return;
        ctx.beginPath();
        ctx.arc(eraserAt[0], eraserAt[1], ERASER_SIZES[prefs.eraserSize], 0, Math.PI * 2);
        ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(120,120,120,.8)'; ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fill();
        return;
      }
      Ink.drawStroke(ctx, stroke, inc ? liveState : undefined);
      if (below && wetBox) blitUnder(live, wetBox);
    });
  }
  function clearLive() {
    rubAt = null; Sound.stop();
    cancelAnimationFrame(liveRAF); liveRAF = 0;
    const ctx = liveCanvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, liveCanvas.width, liveCanvas.height);
  }
  const markDirty = (b) => { eraseBox = join(eraseBox, b); };
  function eraseAt([x, y]) {
    if (stroke.poly) { stroke.poly.push([x, y]); scheduleLive(); return; }
    const r = ERASER_SIZES[prefs.eraserSize];
    eraserAt = [x, y];
    if (stroke.partial) {
      let changed = false;
      const out = [];
      for (const s of drawLayer.strokes) {
        const pieces = Ink.cut(s, x, y, r);
        if (pieces) { changed = true; markDirty(Ink.bounds(s)); out.push(...pieces); } else out.push(s);
      }
      if (changed) drawLayer.strokes = out;
    } else {
      const strokes = drawLayer.strokes;
      for (let i = strokes.length - 1; i >= 0; i--) {
        if (Ink.hit(strokes[i], x, y, r)) {
          stroke.removed.push([i, strokes[i]]);
          markDirty(Ink.bounds(strokes[i]));
          strokes.splice(i, 1);
        }
      }
    }
    scheduleLive();
  }
  function endDraw() {
    const page = pages[index], layer = drawLayer;
    if (stroke && stroke.erase) {
      if (stroke.poly && stroke.poly.length > 2) {
        layer.strokes = layer.strokes.flatMap((s) => {
          const pieces = Ink.cutInside(s, stroke.poly);
          if (pieces) markDirty(Ink.bounds(s));
          return pieces || [s];
        });
      }
      if (eraseBox) { const b = eraseBox; eraseBox = null; renderRegion(b); }
      const changed = stroke.partial ? layer.strokes.length !== stroke.before.length || layer.strokes.some((s, i) => s !== stroke.before[i]) : stroke.removed.length;
      if (changed) {
        pushHistory(page, stroke.partial ? { type: 'snap', layer: layer.id, before: stroke.before, after: layer.strokes.slice() } : { type: 'erase', layer: layer.id, items: stroke.removed });
        invalidate(page); save(page);
      } else if (eraserAt) {                // nothing here to erase: is the ink on another layer?
        const [x, y] = eraserAt, r = ERASER_SIZES[prefs.eraserSize];
        const other = page.layers.find((l) => l !== layer && !l.hidden && l.strokes.some((s) => Ink.hit(s, x, y, r)));
        if (other) UI.toast(`That ink is on “${other.name}”. Open Layers to switch to it.`);
      }
      eraserAt = null;
    } else if (stroke && stroke.pts.length) {
      layer.strokes.push(stroke);
      const ctx = pageCanvas.getContext('2d'), to = under ? under.getContext('2d') : ctx;
      if (under && pageCost < 8) renderRegion(Ink.bounds(stroke));
      else {
        if (under) { to.setTransform(1, 0, 0, 1, 0, 0); to.clearRect(0, 0, under.width, under.height); }
        to.setTransform(pageCanvas.width / PW, 0, 0, pageCanvas.height / PH, 0, 0);
        Ink.drawStroke(to, stroke);
        if (under) {
          // a crowded page: lay it on as it looked while wet; the exact version follows when the hand pauses
          const b = Ink.bounds(stroke);
          to.setTransform(1, 0, 0, 1, 0, 0);
          to.globalCompositeOperation = 'destination-out';
          to.drawImage(cover, 0, 0);
          to.globalCompositeOperation = 'source-over';
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.globalAlpha = layer.opacity;
          if (layer.blend !== 'normal') ctx.globalCompositeOperation = layer.blend;
          else if (Ink.PENS[stroke.tool].multiply) ctx.globalCompositeOperation = 'multiply';
          ctx.drawImage(under, 0, 0);
          ctx.restore();
          settleLater(b);
        }
      }
      pushHistory(page, { type: 'add', layer: layer.id, stroke });
      invalidate(page);
      save(page);
    }
    clearLive();
    stroke = null; mode = null; drawPtr = null;
  }
  function discardStroke() {
    eraserAt = null; eraseBox = null;
    if (stroke && stroke.partial) {
      drawLayer.strokes = stroke.before;
      renderPage();
    } else if (stroke && stroke.erase && stroke.removed.length) {
      const strokes = drawLayer.strokes;
      for (let k = stroke.removed.length - 1; k >= 0; k--) strokes.splice(stroke.removed[k][0], 0, stroke.removed[k][1]);
      renderPage();
    }
    clearLive();
    stroke = null; mode = null; drawPtr = null;
  }

  // ------------------------------------------------------------------ undo / redo / saving
  function hist(page) {
    let h = history.get(page.id);
    if (!h) { h = { u: [], r: [] }; history.set(page.id, h); }
    return h;
  }
  function pushHistory(page, op) {
    const h = hist(page);
    h.u.push(op);
    if (h.u.length > 200) h.u.shift();
    h.r.length = 0;
    updateUndo();
  }
  function updateUndo() {
    if (!pages[index]) return;
    const h = hist(pages[index]);
    $('undoBtn').disabled = !h.u.length;
    $('redoBtn').disabled = !h.r.length;
    const p = pages[index], n = p.layers.length, name = Layers.active(p).name;
    $('layerCount').textContent = n > 1 ? n : '';
    $('layersBtn').title = n > 1 ? `Layers: drawing on ${name}` : 'Layers';
    $('layersBtn').setAttribute('aria-label', n > 1 ? `Layers, ${n} on this page, drawing on ${name}` : 'Layers');
  }
  function revert(page, op) {
    if (op.type === 'layers') return Layers.restore(page, op.before);
    const layer = page.layers.find((l) => l.id === op.layer);
    if (op.type === 'snap') layer.strokes = op.before.slice();
    else if (op.type === 'add') {
      const i = layer.strokes.lastIndexOf(op.stroke);
      if (i >= 0) layer.strokes.splice(i, 1);
    } else {
      for (let k = op.items.length - 1; k >= 0; k--) layer.strokes.splice(op.items[k][0], 0, op.items[k][1]);
    }
  }
  function reapply(page, op) {
    if (op.type === 'layers') return Layers.restore(page, op.after);
    const layer = page.layers.find((l) => l.id === op.layer);
    if (op.type === 'snap') layer.strokes = op.after.slice();
    else if (op.type === 'add') layer.strokes.push(op.stroke);
    else for (const [i] of op.items) layer.strokes.splice(i, 1);
  }

  function openLayers() {
    if (!book || mode) return;
    let before = null;                    // state when the opacity slider was picked up
    const refresh = (page) => { invalidate(page); save(page); renderPage(); updateUndo(); };
    Layers.openPanel($('layersBtn'), {
      page: () => pages[index],
      paper: book.pageColor,
      select(id) { const page = pages[index]; page.active = id; save(page); renderPage(); updateUndo(); },
      change(fn) {
        const page = pages[index], old = Layers.snapshot(page);
        if (mode || fn(page) === false) return;
        pushHistory(page, { type: 'layers', before: old, after: Layers.snapshot(page) });
        refresh(page);
      },
      begin() { before = before || Layers.snapshot(pages[index]); },
      preview() { cancelAnimationFrame(previewRAF); previewRAF = requestAnimationFrame(() => { if (book) renderPage(); }); },
      commit() {
        if (!before) return;
        const page = pages[index];
        pushHistory(page, { type: 'layers', before, after: Layers.snapshot(page) });
        before = null;
        refresh(page);
      },
    });
  }
  let previewRAF = 0;
  function undo() {
    if (!book || mode) return;
    const page = pages[index], h = hist(page), op = h.u.pop();
    if (!op) return;
    revert(page, op); h.r.push(op);
    invalidate(page); save(page); renderPage(); updateUndo();
  }
  function redo() {
    if (!book || mode) return;
    const page = pages[index], h = hist(page), op = h.r.pop();
    if (!op) return;
    reapply(page, op); h.u.push(op);
    invalidate(page); save(page); renderPage(); updateUndo();
  }
  function serial(page) {
    return { id: page.id, bookId: page.bookId, active: page.active, layers: page.layers.map((l) => ({ ...l, strokes: l.strokes.map((s) => ({ ...s })) })) };
  }
  // Saving copies the whole page, so it waits for a pause instead of landing on the next stroke.
  function save(page) {
    clearTimeout(saveTimers.get(page.id));
    const attempt = () => {
      if (mode === 'draw') { saveTimers.set(page.id, setTimeout(attempt, 500)); return; }
      saveTimers.delete(page.id);
      DB.put('pages', serial(page));
    };
    saveTimers.set(page.id, setTimeout(attempt, 900));
  }
  function flushSaves() {
    for (const [id, t] of saveTimers) {
      clearTimeout(t);
      const p = pages.find((x) => x.id === id);
      if (p) DB.put('pages', serial(p));
    }
    saveTimers.clear();
  }
  function addPage() {
    const p = Layers.blank(App.uid(), book.id);
    pages.push(p);
    book.pages.push(p.id);
    DB.put('pages', serial(p));
    App.saveBook(book);
    return p;
  }

  // ------------------------------------------------------------------ page turning
  function startPending(dir, e, pt) {
    mode = 'flipPending';
    flip = { dir, id: e.pointerId, start: pt, t0: performance.now() };
  }

  function beginFlip() {
    const f = flip;
    const ly = f.start.y - L.oy;
    const cy = ly > L.H / 2 ? L.H : 0;           // grab the nearer corner
    f.C = { x: L.W, y: cy };
    f.kx = L.spread ? 1 : 2;                      // single page: crossing the page middle = halfway
    if (f.dir === 'fwd') {
      f.turn = frontImg(index); f.under = frontImg(index + 1); f.left = backImg(index - 1);
      f.F = { x: L.W, y: cy };
    } else {
      f.turn = frontImg(index - 1); f.under = frontImg(index); f.left = backImg(index - 2);
      f.F = { x: -L.W, y: cy };
    }
    f.hist = [];
    mode = 'flip';
    Sound.rub('page');
    drawFlip();
    flipCanvas.style.display = 'block';
  }

  function moveFlip(pt) {
    const f = flip;
    const dx = pt.x - f.start.x, dy = pt.y - f.start.y;
    const bx = f.dir === 'fwd' ? L.W : -L.W;
    f.F = { x: clamp(bx + dx * f.kx, -L.W, L.W), y: f.C.y + dy };
    f.hist.push({ x: pt.x, t: performance.now() });
    if (f.hist.length > 6) f.hist.shift();
    const a = f.hist[f.hist.length - 2], z = f.hist[f.hist.length - 1];
    if (a && z.t > a.t) Sound.move(Math.abs(z.x - a.x) / (z.t - a.t) / 1.8, 0.6);
    if (!flipRAF) flipRAF = requestAnimationFrame(() => { flipRAF = 0; drawFlip(); });
  }

  // The corner can't leave the spine: keep F within reach of both spine corners.
  function clampF(F, C) {
    const W = L.W, H = L.H;
    let x = F.x, y = F.y;
    let dy = y - C.y, d = Math.hypot(x, dy);
    if (d > W) { x = (x / d) * W; y = C.y + (dy / d) * W; }
    const s2 = H - C.y, D = Math.hypot(W, H);
    dy = y - s2; d = Math.hypot(x, dy);
    if (d > D) { x = (x / d) * D; y = s2 + (dy / d) * D; }
    return { x, y };
  }

  function drawFlip() {
    const f = flip;
    if (!f || !f.C) return;
    const t = clamp((f.C.x - f.F.x) / (2 * L.W), 0, 1);
    const lift = (f.C.y === 0 ? 1 : -1) * Math.sin(Math.PI * t) * L.H * 0.07;
    const F = clampF({ x: f.F.x, y: f.F.y + lift }, f.C);
    Flip.render(flipCanvas.getContext('2d'), {
      W: L.W, H: L.H, ox: L.ox, oy: L.oy, dpr, F, C: f.C,
      turn: f.turn, under: f.under, left: f.left, paper: paperImg,
    });
  }

  function releaseFlip(cancelled) {
    const f = flip;
    let v = 0;
    const h = f.hist;
    if (h.length > 1) {
      const a = h[0], b = h[h.length - 1];
      if (performance.now() - b.t < 100 && b.t > a.t) v = (b.x - a.x) / (b.t - a.t);
    }
    let complete;
    if (cancelled) complete = false;
    else if (f.dir === 'fwd') complete = v < -0.45 ? true : v > 0.45 ? false : f.F.x < 0;
    else complete = v > 0.45 ? true : v < -0.45 ? false : f.F.x > 0;
    Sound.stop();
    if (Math.abs((complete ? -1 : 1) * (f.dir === 'fwd' ? 1 : -1) * L.W - f.F.x) > L.W * 0.5) Sound.play('turn');
    const flat = { x: L.W, y: f.C.y }, over = { x: -L.W, y: f.C.y };
    const target = f.dir === 'fwd' ? (complete ? over : flat) : (complete ? flat : over);
    const dist = Math.abs(target.x - f.F.x) / (2 * L.W);
    animateFlipTo(target, 170 + 330 * dist, easeOut, () => finishFlip(complete));
  }

  function animateFlipTo(target, dur, ease, done) {
    mode = 'flipAnim';
    const f = flip, from = { ...f.F }, t0 = performance.now();
    f.finish = done;
    const step = (now) => {
      if (flip !== f) return;               // finished early because the Pencil came down
      const k = Math.min(1, (now - t0) / dur), e = ease(k);
      f.F = { x: from.x + (target.x - from.x) * e, y: from.y + (target.y - from.y) * e };
      drawFlip();
      if (k < 1) requestAnimationFrame(step);
      else done();
    };
    requestAnimationFrame(step);
  }

  function finishFlip(complete) {
    const dir = flip.dir;
    Sound.stop(); Sound.play('settle');
    cancelAnimationFrame(flipRAF); flipRAF = 0;
    if (complete) {
      if (dir === 'fwd') {
        if (index + 1 >= pages.length) addPage();   // turning past the last page adds a fresh one
        index++;
      } else index--;
    }
    renderStatic();
    flipCanvas.style.display = 'none';
    flip = null;
    mode = touches.size ? 'ignore' : null;
  }

  function autoFlip(dir) {
    if (!book || mode || zoom.s > 1.01) return;
    if (dir === 'back' && index === 0) return;
    flip = { dir, id: -1, start: { x: 0, y: L.oy + L.H * 0.85 }, t0: 0 };
    beginFlip();
    Sound.stop(); Sound.play('turn');
    const target = dir === 'fwd' ? { x: -L.W, y: flip.C.y } : { x: L.W, y: flip.C.y };
    animateFlipTo(target, 720, easeInOut, () => finishFlip(true));
  }

  function goTo(i) {
    index = clamp(i, 0, pages.length - 1);
    resetZoom();
    renderStatic();
  }

  // ------------------------------------------------------------------ zoom
  function applyZoom() {
    spread.style.transform = `translate3d(${zoom.tx}px,${zoom.ty}px,0) scale(${zoom.s})`;
    el.classList.toggle('zoomed', zoom.s > 1.02);
  }
  function clampZoom(z) {
    if (z.s <= 1.001) { z.s = Math.max(z.s, 1); z.tx = 0; z.ty = 0; return; }
    const s = z.s;
    const fit = (lo, size, view, t) => {
      const a = lo * s + t, w = size * s;
      if (w <= view) return t + (view - w) / 2 - a;
      if (a > 0) return t - a;
      if (a + w < view) return t + (view - (a + w));
      return t;
    };
    const lo = L.spread ? L.ox - L.W - M : L.ox - M;
    const width = L.spread ? 2 * (L.W + M) : L.W + 2 * M;
    z.tx = fit(lo, width, L.sw, z.tx);
    z.ty = fit(L.oy - M, L.H + 2 * M, L.sh, z.ty);
  }
  function animateZoom(to, done) {
    cancelAnimationFrame(zoomRAF);
    const from = { ...zoom }, t0 = performance.now();
    zoomFinish = () => {
      cancelAnimationFrame(zoomRAF);
      zoomFinish = null;
      Object.assign(zoom, { s: to.s, tx: to.tx, ty: to.ty });
      applyZoom();
      if (done) done();
    };
    const step = (now) => {
      const k = Math.min(1, (now - t0) / 240), e = easeOut(k);
      zoom.s = from.s + (to.s - from.s) * e;
      zoom.tx = from.tx + (to.tx - from.tx) * e;
      zoom.ty = from.ty + (to.ty - from.ty) * e;
      applyZoom();
      if (k < 1) zoomRAF = requestAnimationFrame(step);
      else { zoomFinish = null; if (done) done(); }
    };
    zoomRAF = requestAnimationFrame(step);
  }
  function resetZoom() {
    cancelAnimationFrame(zoomRAF);
    zoomFinish = null;
    const was = zoom.s;
    zoom.s = 1; zoom.tx = 0; zoom.ty = 0;
    applyZoom();
    if (was > 1.01 && book) renderPage();
  }
  function two() { const v = [...touches.values()]; return [v[0], v[1]]; }
  function startPinch() {
    const [a, b] = two();
    mode = 'pinch';
    pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, s0: zoom.s, tx0: zoom.tx, ty0: zoom.ty };
  }
  function movePinch() {
    if (touches.size < 2) return;
    const [a, b] = two();
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    const s = clamp((pinch.s0 * d) / pinch.d0, 0.45, 5);
    const px = (pinch.mx - pinch.tx0) / pinch.s0, py = (pinch.my - pinch.ty0) / pinch.s0;
    zoom.s = s; zoom.tx = mx - px * s; zoom.ty = my - py * s;
    applyZoom();
  }
  function endPinch() {
    mode = touches.size ? 'ignore' : null;
    const p = pinch;
    pinch = null;
    if (zoom.s < 0.85 && p.s0 <= 1.01) {
      animateZoom({ s: 1, tx: 0, ty: 0 });
      openOverview();
    } else if (zoom.s <= 1.02) {
      animateZoom({ s: 1, tx: 0, ty: 0 }, () => { if (p.s0 > 1.01) renderPage(); });
    } else {
      const z = { ...zoom };
      clampZoom(z);
      animateZoom(z, renderPage);
    }
  }

  // ------------------------------------------------------------------ overview
  function openOverview() {
    if (!book || mode === 'flip' || mode === 'flipAnim') return;
    ovGrid.innerHTML = '';
    const tw = Math.round(150 * dpr), th = Math.round(tw / ASPECT);
    pages.forEach((p, i) => {
      const tile = document.createElement('button');
      tile.className = 'ov-tile' + (i === index ? ' current' : '');
      const c = mk(tw, th);
      const ctx = c.getContext('2d');
      ctx.scale(tw / PW, th / PH);
      Ink.renderPage(ctx, p.layers, paperSpec);
      const label = document.createElement('span');
      label.textContent = i + 1;
      tile.append(c, label);
      tile.addEventListener('click', () => { if (ovBlockClick) return; goTo(i); closeOverview(); });
      ovGrid.appendChild(tile);
    });
    const add = document.createElement('button');
    add.className = 'ov-tile';
    add.innerHTML = '<div class="ov-add">+</div><span>New page</span>';
    add.addEventListener('click', () => { if (ovBlockClick) return; addPage(); goTo(pages.length - 1); closeOverview(); });
    ovGrid.appendChild(add);
    overviewEl.classList.remove('hidden');
    const cur = ovGrid.children[index];
    if (cur) cur.scrollIntoView({ block: 'center' });
  }
  function closeOverview() { overviewEl.classList.add('hidden'); ovGrid.style.transform = ''; }

  let ovBlockClick = false;
  function initOverviewPinch() {
    const pts = new Map();
    let d0 = 0, scale = 1;
    const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    overviewEl.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) { d0 = dist() || 1; scale = 1; ovGrid.classList.add('pinching'); ovBlockClick = true; }
    });
    overviewEl.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) {
        scale = clamp(dist() / d0, 0.4, 1.15);
        ovGrid.style.transform = `scale(${scale})`;
      }
    });
    const up = (e) => {
      if (!pts.has(e.pointerId)) return;
      const wasPinch = pts.size === 2;
      pts.delete(e.pointerId);
      if (!wasPinch) return;
      ovGrid.classList.remove('pinching');
      if (scale < 0.72) App.closeBook();
      else ovGrid.style.transform = '';
      setTimeout(() => { ovBlockClick = false; }, 350);
    };
    overviewEl.addEventListener('pointerup', up);
    overviewEl.addEventListener('pointercancel', up);
  }

  return {
    init, load, reveal, fadeIn, fadeOut, prepareClose, hide, pageRect,
    frontImg: (i) => frontImg(i),
    endpaper: () => endImg,
    get book() { return book; },
  };
})();
