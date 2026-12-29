// The home screen: 3D books standing on a shelf in a swipeable carousel.
import { App } from './app.js';
import { Covers } from './covers.js';
import { Sound } from './sound.js';
import { UI } from './ui.js';
export const Shelf = (() => {
  let carousel, track, countEl;
  const slots = new Map();
  let newSlot = null;
  let scrollX = 0, spacing = 260, bw = 200, bh = 280, viewW = 800;
  let scrollRAF = 0, wheelTimer = 0, autoRAF = 0;
  let g = null;           // active gesture
  let dragId = null, dragLeft = 0, lastPX = 0;

  const esc = Covers.esc;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);

  function init() {
    carousel = document.getElementById('carousel');
    track = document.getElementById('track');
    countEl = document.getElementById('shelfCount');
    carousel.addEventListener('pointerdown', onDown);
    carousel.addEventListener('pointermove', onMove);
    carousel.addEventListener('pointerup', onUp);
    carousel.addEventListener('pointercancel', onUp);
    carousel.addEventListener('wheel', onWheel, { passive: false });
    track.addEventListener('focusin', onSlotFocus);
    track.addEventListener('keydown', onSlotKey);
    document.getElementById('newBookBtn').addEventListener('click', () => App.newBook());
    document.getElementById('themeBtn').addEventListener('click', () => { if (!App.busy) UI.editShelf(); });
    window.addEventListener('resize', () => { measure(); scrollX = clamp(scrollX, 0, maxScroll()); layout(); });
    window.addEventListener('keydown', (e) => {
      if (document.getElementById('shelf').classList.contains('hidden') || App.reading || App.busy) return;
      if (document.querySelector('.sheet-backdrop, .menu-backdrop')) return;
      // Only when nothing in particular has focus; focused books and buttons handle their own keys.
      if (e.target !== document.body) return;
      const i = Math.round(scrollX / spacing);
      if (e.key === 'ArrowRight') animateScroll(clamp(i + 1, 0, items() - 1) * spacing);
      else if (e.key === 'ArrowLeft') animateScroll(clamp(i - 1, 0, items() - 1) * spacing);
      else if (e.key === 'Enter' && App.books[i]) App.openBook(App.books[i].id);
    });
  }

  const items = () => App.books.length + 1;
  const maxScroll = () => (items() - 1) * spacing;

  function slotInner(b) {
    return `<div class="shadow"></div>
      <div class="book">
        <div class="face back" style="${Covers.boardStyle(b)}"></div>
        <div class="face pages" style="${Covers.pagesStyle(b)}"></div>
        <div class="face spine" style="${Covers.spineStyle(b)}"><span>${esc(b.title)}</span></div>
        <div class="face front"><div class="cover">${Covers.frontHTML(b)}</div></div>
      </div>`;
  }

  // Keyboard and screen-reader access: each book is a focusable button. Focusing one brings it to the
  // centre; Enter or Space opens it; the context-menu key (or Shift+F10) opens its edit menu.
  const bookLabel = (b) => `${b.title}, journal, ${b.pages.length} page${b.pages.length === 1 ? '' : 's'}`;
  // One Tab stop for the whole shelf (roving tabindex); arrow keys move between books.
  function setRover(slot) {
    for (const c of track.children) c.tabIndex = c === slot ? 0 : -1;
  }
  function keyable(el, label) {
    if (!el.hasAttribute('tabindex')) el.tabIndex = -1;
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', label);
    for (const c of el.children) c.setAttribute('aria-hidden', 'true');
  }
  function onSlotFocus(e) {
    const slot = e.target.closest('.slot');
    if (!slot) return;
    setRover(slot);
    if (g) return;
    const i = [...track.children].indexOf(slot);
    if (i >= 0 && Math.abs(i * spacing - scrollX) > 1) animateScroll(i * spacing);
  }
  function onSlotKey(e) {
    const slot = e.target.closest('.slot');
    if (!slot || App.busy) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault(); e.stopPropagation();
      if (slot === newSlot) App.newBook(); else App.openBook(slot.dataset.id);
    } else if ((e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) && slot !== newSlot) {
      e.preventDefault(); e.stopPropagation();
      openMenu(slot);
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault(); e.stopPropagation();
      const next = e.key === 'ArrowRight' ? slot.nextElementSibling : slot.previousElementSibling;
      if (next) next.focus({ preventScroll: true });
    }
  }

  function render() {
    const hadFocus = track.contains(document.activeElement) ? document.activeElement.dataset.id || 'new' : null;
    track.innerHTML = '';
    slots.clear();
    for (const b of App.books) {
      const el = document.createElement('div');
      el.className = 'slot';
      el.dataset.id = b.id;
      el.innerHTML = slotInner(b);
      keyable(el, bookLabel(b));
      track.appendChild(el);
      slots.set(b.id, el);
    }
    newSlot = document.createElement('div');
    newSlot.className = 'slot new-slot';
    newSlot.innerHTML = '<div class="new-book" aria-hidden="true"><b>+</b><em>New journal</em></div>';
    keyable(newSlot, 'New journal');
    track.appendChild(newSlot);
    const n = App.books.length;
    countEl.textContent = n === 1 ? '1 journal' : `${n} journals`;
    measure();
    scrollX = clamp(scrollX, 0, maxScroll());
    track.classList.add('live');
    layout();
    track.offsetWidth; // flush so newly created slots don't animate in from 0
    track.classList.remove('live');
    setRover(track.children[clamp(Math.round(scrollX / spacing), 0, items() - 1)]);
    if (hadFocus) (hadFocus === 'new' ? newSlot : slots.get(hadFocus) || newSlot).focus({ preventScroll: true });
  }

  function updateSlot(b) {
    const el = slots.get(b.id);
    if (el) { el.innerHTML = slotInner(b); keyable(el, bookLabel(b)); }
  }

  function measure() {
    viewW = carousel.clientWidth;
    if (newSlot) { bw = newSlot.offsetWidth; bh = newSlot.offsetHeight; }
    spacing = Math.round(bw * 1.3);
  }

  let passed = 0;
  function layout() {
    const nearest = Math.round(scrollX / spacing);
    if (nearest !== passed) { passed = nearest; if (scrollRAF || g) Sound.play('tick'); }
    const base = viewW / 2 - bw / 2;
    const list = App.books.map((b) => slots.get(b.id));
    list.push(newSlot);
    list.forEach((el, i) => {
      if (!el) return;
      let left = base + i * spacing - scrollX;
      if (dragId && el.dataset.id === dragId) left = dragLeft;
      const d = (left - base) / spacing;
      const ad = Math.min(Math.abs(d), 3);
      const rot = clamp(-d * 16, -34, 34);
      el.style.transform = `translate3d(${left.toFixed(1)}px,0,${(-ad * 80).toFixed(1)}px) rotateY(${rot.toFixed(2)}deg)`;
    });
  }

  // ---------- scrolling ----------
  function stopScroll() { cancelAnimationFrame(scrollRAF); scrollRAF = 0; }
  function animateScroll(to, dur = 420, done) {
    stopScroll();
    const from = scrollX, t0 = performance.now();
    track.classList.add('live');
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur);
      scrollX = from + (to - from) * easeOut(k);
      layout();
      if (k < 1) scrollRAF = requestAnimationFrame(step);
      else { scrollRAF = 0; track.classList.remove('live'); done && done(); }
    };
    scrollRAF = requestAnimationFrame(step);
  }
  function snap(v = 0) {
    const target = scrollX - v * 280;
    const idx = clamp(Math.round(target / spacing), 0, items() - 1);
    animateScroll(idx * spacing, 380 + Math.min(300, Math.abs(idx * spacing - scrollX) * 0.4));
  }
  function scrollTo(id) {
    const i = App.books.findIndex((b) => b.id === id);
    if (i >= 0) animateScroll(i * spacing);
  }
  function centerOn(id) {
    stopScroll();
    const i = App.books.findIndex((b) => b.id === id);
    if (i < 0) return;
    scrollX = i * spacing;
    track.classList.add('live');
    layout();
    track.offsetWidth;
    track.classList.remove('live');
  }

  function onWheel(e) {
    e.preventDefault();
    if (App.busy) return;
    stopScroll();
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    scrollX = clamp(scrollX + delta, -spacing * 0.3, maxScroll() + spacing * 0.3);
    track.classList.add('live');
    layout();
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => snap(0), 140);
  }

  // ---------- gestures: tap / swipe / long-press / drag-reorder ----------
  function onDown(e) {
    if (App.busy || g || (e.pointerType === 'mouse' && e.button !== 0)) return;
    stopScroll();
    const slot = e.target.closest('.slot');
    const now = performance.now();
    g = { id: e.pointerId, x0: e.clientX, y0: e.clientY, s0: scrollX, slot, mode: 'press', hist: [{ x: e.clientX, t: now }] };
    lastPX = e.clientX;
    try { carousel.setPointerCapture(e.pointerId); } catch (_) {}
    if (slot && slot.dataset.id) g.timer = setTimeout(longPress, 480);
  }

  function onMove(e) {
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
    lastPX = e.clientX;
    g.hist.push({ x: e.clientX, t: performance.now() });
    if (g.hist.length > 6) g.hist.shift();
    if (g.mode === 'press') {
      if (Math.hypot(dx, dy) < 8) return;
      clearTimeout(g.timer);
      g.mode = 'scroll';
      track.classList.add('live');
    }
    if (g.mode === 'lifted') {
      if (Math.hypot(dx, dy) < 8) return;
      startReorder(e);
    }
    if (g.mode === 'scroll') {
      let s = g.s0 - dx;
      const mx = maxScroll();
      if (s < 0) s *= 0.35;
      else if (s > mx) s = mx + (s - mx) * 0.35;
      scrollX = s;
      layout();
    } else if (g.mode === 'reorder') {
      moveReorder(e.clientX);
    }
  }

  function velocity() {
    const h = g.hist;
    if (h.length < 2) return 0;
    const a = h[0], b = h[h.length - 1];
    if (performance.now() - b.t > 90 || b.t === a.t) return 0;
    return (b.x - a.x) / (b.t - a.t);
  }

  function onUp(e) {
    if (!g || e.pointerId !== g.id) return;
    clearTimeout(g.timer);
    const { mode, slot } = g;
    const cancelled = e.type === 'pointercancel';
    if (mode === 'scroll') snap(velocity());
    else if (mode === 'press' && !cancelled) tap(slot);
    else if (mode === 'lifted') {
      slot.classList.remove('lifted');
      if (!cancelled) openMenu(slot);
    } else if (mode === 'reorder') endReorder();
    g = null;
  }

  function tap(slot) {
    if (!slot) return;
    if (slot === newSlot) return App.newBook();
    const i = App.books.findIndex((b) => b.id === slot.dataset.id);
    if (i < 0) return;
    if (Math.abs(i * spacing - scrollX) > spacing * 0.35) animateScroll(i * spacing);
    else App.openBook(slot.dataset.id);
  }

  function longPress() {
    if (!g || g.mode !== 'press') return;
    g.mode = 'lifted';
    g.slot.classList.add('lifted');
    Sound.play('slide');
    if (navigator.vibrate) navigator.vibrate(8);
  }

  function startReorder(e) {
    g.mode = 'reorder';
    dragId = g.slot.dataset.id;
    g.slot.classList.add('dragging');
    const i = App.books.findIndex((b) => b.id === dragId);
    const base = viewW / 2 - bw / 2;
    const slotLeft = base + i * spacing - scrollX;
    const r = carousel.getBoundingClientRect();
    g.grab = g.x0 - r.left - slotLeft;
    dragLeft = slotLeft;
    const loop = () => {
      if (!g || g.mode !== 'reorder') return;
      const rr = carousel.getBoundingClientRect();
      const edge = 90;
      const maxBook = (App.books.length - 1) * spacing;
      let ds = 0;
      if (lastPX < rr.left + edge) ds = -Math.min(12, (rr.left + edge - lastPX) / 6);
      else if (lastPX > rr.right - edge) ds = Math.min(12, (lastPX - (rr.right - edge)) / 6);
      if (ds) {
        scrollX = clamp(scrollX + ds, 0, maxBook);
        moveReorder(lastPX);
      }
      autoRAF = requestAnimationFrame(loop);
    };
    autoRAF = requestAnimationFrame(loop);
    moveReorder(e.clientX);
  }

  function moveReorder(cx) {
    const r = carousel.getBoundingClientRect();
    const base = viewW / 2 - bw / 2;
    dragLeft = cx - r.left - g.grab;
    const f = (dragLeft - base + scrollX) / spacing;
    const ni = clamp(Math.round(f), 0, App.books.length - 1);
    const cur = App.books.findIndex((b) => b.id === dragId);
    if (ni !== cur) {
      const [b] = App.books.splice(cur, 1);
      App.books.splice(ni, 0, b);
    }
    layout();
  }

  function endReorder() {
    cancelAnimationFrame(autoRAF);
    const el = slots.get(dragId);
    dragId = null;
    if (el) el.classList.remove('lifted', 'dragging');
    Sound.play('place', App.settings.plankTexture);
    layout();
    App.saveOrder();
  }

  function openMenu(slot) {
    const b = App.books.find((x) => x.id === slot.dataset.id);
    if (!b) return;
    const rect = slot.querySelector('.face.front').getBoundingClientRect();
    UI.menu(rect, [
      { label: 'Open', action: () => { centerOn(b.id); App.openBook(b.id); } },
      { label: 'Rename', action: () => UI.editBook(b, 'title') },
      { label: 'Change cover…', action: () => UI.editBook(b) },
      { label: 'Duplicate', action: () => App.duplicate(b) },
      { label: 'Delete', danger: true, action: () => App.deleteBook(b) },
    ]);
  }

  // ---------- theme (wall + shelf plank) ----------
  const WALL_COLORS = ['#3b2b20', '#1e2a36', '#26352b', '#4a2830', '#1c1c1e', '#7a6a58', '#d9cdb8', '#efe9df', '#b9c7c9', '#e7c9b8'];
  const WALL_TEXTURES = [['plain', 'Plain'], ['plaster', 'Plaster'], ['stripes', 'Stripes'], ['panels', 'Panels'], ['linen', 'Fabric']];
  const PLANK_COLORS = ['#8a6141', '#5c3a22', '#c79a6b', '#3a2a20', '#e9e4da', '#1f1f22', '#7d8a8f', '#a3473a'];
  const PLANK_TEXTURES = [['wood', 'Wood grain'], ['plain', 'Painted'], ['marble', 'Stone']];
  const PLASTER = Covers.noise(0.13, 0.8);

  function wallLayers(t) {
    switch (t) {
      case 'plaster': return PLASTER;
      case 'stripes': return `repeating-linear-gradient(90deg, rgba(255,255,255,.045) 0 26px, rgba(0,0,0,.05) 26px 52px), ${PLASTER}`;
      case 'panels': return `repeating-linear-gradient(90deg, rgba(0,0,0,.24) 0 2px, rgba(255,255,255,.05) 2px 4px, transparent 4px 140px), ${Covers.GRAIN}`;
      case 'linen': return Covers.layers('linen');
      default: return '';
    }
  }

  function applyTheme(t) {
    const shelfEl = document.getElementById('shelf');
    const mix = Covers.mix;
    const wall = t.wallColor || '#3b2b20';
    const tone = t.wallImage ? t.wallTone || '#444444' : wall;
    const light = !Covers.isDark(tone);
    const vignette = light
      ? 'radial-gradient(ellipse 90% 70% at 50% 38%, rgba(255,255,255,.18) 0%, rgba(0,0,0,0) 55%, rgba(0,0,0,.18) 100%)'
      : 'radial-gradient(ellipse 90% 70% at 50% 38%, rgba(255,255,255,.12) 0%, rgba(0,0,0,0) 55%, rgba(0,0,0,.5) 100%)';
    shelfEl.classList.toggle('light', light);
    if (t.wallImage) {
      // a soft scrim at the top keeps the title readable over busy pictures
      const scrim = light ? 'rgba(255,255,255,.45)' : 'rgba(0,0,0,.4)';
      shelfEl.style.background = `linear-gradient(${scrim}, transparent 150px), ${vignette}, url('${t.wallImage}') center/cover no-repeat, ${tone}`;
    } else {
      const tex = wallLayers(t.wallTexture);
      shelfEl.style.background = `${vignette}, ${tex ? tex + ', ' : ''}${wall}`;
    }
    document.querySelector('meta[name=theme-color]').setAttribute('content', mix(tone, '#000000', 0.3));
    document.body.style.background = mix(tone, '#000000', 0.3);

    const p = t.plankColor || '#8a6141';
    const top = carousel.querySelector('.plank-top'), front = carousel.querySelector('.plank-front');
    if (t.plankImage) {
      top.style.background = `linear-gradient(180deg, rgba(0,0,0,.35), rgba(0,0,0,0) 70%), url('${t.plankImage}') center/cover, ${p}`;
      front.style.background = `linear-gradient(180deg, rgba(255,255,255,.2), rgba(0,0,0,.25) 60%, rgba(0,0,0,.6)), url('${t.plankImage}') center/cover, ${p}`;
    } else {
      const grain = t.plankTexture === 'wood'
        ? `repeating-linear-gradient(90deg, rgba(0,0,0,.07) 0 2px, transparent 2px 11px, rgba(255,255,255,.05) 11px 12px, transparent 12px 37px), ${Covers.GRAIN}, `
        : t.plankTexture === 'marble' ? Covers.layers('marble') + ', ' : '';
      top.style.background = `${grain}linear-gradient(180deg, ${mix(p, '#000000', 0.28)} 0%, ${mix(p, '#000000', 0.08)} 55%, ${p} 100%)`;
      front.style.background = `${grain}linear-gradient(180deg, ${mix(p, '#ffffff', 0.14)}, ${mix(p, '#000000', 0.3)} 70%, ${mix(p, '#000000', 0.6)})`;
    }
    document.getElementById('shelfTitle').textContent = t.name || 'Journals';
  }

  return {
    WALL_COLORS, WALL_TEXTURES, PLANK_COLORS, PLANK_TEXTURES, applyTheme,
    init, render, updateSlot, scrollTo, centerOn,
    slotEl: (id) => slots.get(id),
    size: () => ({ bw, bh }),
  };
})();
