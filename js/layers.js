// Page layers: the data model, and the Layers panel.
//
// page.layers runs bottom to top. A layer is { id, name, opacity 0..1, blend, hidden, locked, strokes }.
// page.active is the id of the layer being drawn on. Pages saved before layers existed only have
// page.strokes; normalize() turns those into a single layer that looks exactly the same.
import { Ink } from './ink.js';
import { UI } from './ui.js';

export const Layers = (() => {
  const MAX = 16;
  const BLENDS = { normal: 'Normal', multiply: 'Multiply', screen: 'Screen', overlay: 'Overlay' };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  // ------------------------------------------------------------------ model
  const make = (name, strokes = []) => ({ id: uid(), name, opacity: 1, blend: 'normal', hidden: false, locked: false, strokes });
  function normalize(page) {
    const list = Array.isArray(page.layers) ? page.layers.filter((l) => l && Array.isArray(l.strokes)) : [];
    page.layers = list.map((l, i) => ({
      id: String(l.id || uid()),
      name: String(l.name || `Layer ${i + 1}`).slice(0, 30),
      opacity: l.opacity >= 0 && l.opacity <= 1 ? l.opacity : 1,
      blend: Object.hasOwn(BLENDS, l.blend) ? l.blend : 'normal',
      hidden: !!l.hidden, locked: !!l.locked, strokes: l.strokes,
    }));
    if (!page.layers.length) page.layers = [make('Layer 1', Array.isArray(page.strokes) ? page.strokes : [])];
    delete page.strokes;
    if (!page.layers.some((l) => l.id === page.active)) page.active = page.layers[page.layers.length - 1].id;
    return page;
  }
  const blank = (id, bookId) => normalize({ id, bookId });
  const active = (page) => page.layers.find((l) => l.id === page.active) || page.layers[0];
  // A separate copy, for saving and duplicating. src may be missing or in the old format.
  function copyPage(src, id, bookId) {
    const p = normalize({ ...(src || {}), id, bookId });
    return { id, bookId, active: p.active, layers: p.layers.map((l) => ({ ...l, strokes: l.strokes.map((s) => ({ ...s, pts: s.pts.slice() })) })) };
  }
  // For undo: strokes never change once made, so only the lists need copying.
  const snapshot = (p) => ({ active: p.active, layers: p.layers.map((l) => ({ ...l, strokes: l.strokes.slice() })) });
  const restore = (page, snap) => Object.assign(page, snapshot(snap));
  const plain = (l) => l.opacity === 1 && l.blend === 'normal';

  function nextName(page) {
    const n = page.layers.map((l) => /^Layer (\d+)$/.exec(l.name)).filter(Boolean).map((m) => +m[1]);
    return `Layer ${Math.max(0, ...n) + 1}`;
  }

  // ------------------------------------------------------------------ panel
  const svg = (d) => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${d}"/></svg>`;
  const EYE = svg('M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z M12 9.2a2.8 2.8 0 100 5.6 2.8 2.8 0 000-5.6z');
  const EYE_OFF = svg('M4 4l16 16 M9.5 5.9A9 9 0 0112 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 01-3 3.7 M6 7.6A16 16 0 002.5 12S6 18.5 12 18.5a9 9 0 003.5-.7');
  const LOCK = svg('M6 11h12v9H6z M8.5 11V8a3.5 3.5 0 017 0v3');
  const GRIP = svg('M5 9h14 M5 15h14');

  // api: page() -> the page, paper -> its colour,
  //      change(fn) -> run fn(page) as one undoable step (fn returns false to do nothing),
  //      preview() -> redraw the page without an undo step, begin() / commit() -> bracket previews
  function openPanel(anchor, api) {
    const back = document.createElement('div');
    back.className = 'menu-backdrop';
    back.innerHTML = `<div class="layers-panel">
      <header><h3>Layers</h3><button type="button" class="pill-btn" data-act="add">+ New layer</button></header>
      <div class="layer-list" role="listbox" aria-label="Layers, top first"></div>
      <div class="layer-opts">
        <input type="text" maxlength="30" enterkeyhint="done" aria-label="Layer name">
        <label class="layer-range"><span>Opacity</span><input type="range" min="0" max="100" step="1"><output></output></label>
        <div class="chips" role="group" aria-label="Blend mode">${Object.entries(BLENDS).map(([k, n]) => `<button type="button" class="chip" data-blend="${k}">${n}</button>`).join('')}</div>
        <div class="chips">
          <button type="button" class="chip" data-act="up">Move up</button>
          <button type="button" class="chip" data-act="down">Move down</button>
          <button type="button" class="chip" data-act="lock"></button>
          <button type="button" class="chip" data-act="copy">Duplicate</button>
          <button type="button" class="chip" data-act="merge">Merge down</button>
          <button type="button" class="chip" data-act="clear">Clear</button>
          <button type="button" class="chip danger" data-act="delete">Delete</button>
        </div>
      </div></div>`;
    UI.present(back, { focus: false });
    const box = back.firstElementChild, list = box.querySelector('.layer-list');
    const name = box.querySelector('.layer-opts > input'), range = box.querySelector('input[type=range]'), out = box.querySelector('output');
    const r = anchor.getBoundingClientRect(), w = Math.min(340, innerWidth - 24);
    box.style.width = w + 'px';
    box.style.left = Math.max(12, Math.min(innerWidth - w - 12, r.left + r.width / 2 - w / 2)) + 'px';
    box.style.top = r.bottom + 10 + 'px';
    const cur = () => active(api.page());
    const act = (n) => box.querySelector(`[data-act=${n}]`);

    function thumb(c, l) {
      const k = Math.min(2, window.devicePixelRatio || 1);
      c.width = 40 * k; c.height = 56 * k;
      const ctx = c.getContext('2d');
      ctx.fillStyle = api.paper || Ink.DEFAULT_PAGE;
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.scale(c.width / Ink.PW, c.height / Ink.PH);
      Ink.renderLayers(ctx, [{ ...l, hidden: false }]);
    }
    function options() {
      const page = api.page(), l = cur(), i = page.layers.indexOf(l);
      name.value = l.name;
      range.value = Math.round(l.opacity * 100); out.textContent = range.value + '%';
      box.querySelectorAll('[data-blend]').forEach((b) => { const on = b.dataset.blend === l.blend; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      act('lock').textContent = l.locked ? 'Unlock' : 'Lock';
      act('up').disabled = i === page.layers.length - 1;
      act('down').disabled = act('merge').disabled = i === 0;
      act('delete').disabled = page.layers.length === 1;
      act('clear').disabled = !l.strokes.length;
      act('add').disabled = act('copy').disabled = page.layers.length >= MAX;
    }
    function show() {
      const page = api.page(), top = list.scrollTop;
      list.innerHTML = '';
      for (const l of [...page.layers].reverse()) {
        const on = l === cur(), row = document.createElement('div');
        row.className = `layer-row${on ? ' on' : ''}${l.hidden ? ' off' : ''}`;
        row.dataset.id = l.id;
        row.innerHTML = `<button type="button" class="layer-eye" aria-pressed="${!l.hidden}">${l.hidden ? EYE_OFF : EYE}</button>
          <button type="button" class="layer-pick" role="option" aria-selected="${on}"><canvas></canvas><span><b></b><em></em></span>${l.locked ? LOCK : ''}</button>
          <span class="layer-grip" title="Drag to reorder">${GRIP}</span>`;
        row.querySelector('.layer-eye').setAttribute('aria-label', `Show ${l.name}`);
        row.querySelector('b').textContent = l.name;
        row.querySelector('em').textContent = [l.hidden && 'Hidden', l.locked && 'Locked', l.opacity < 1 && Math.round(l.opacity * 100) + '%', l.blend !== 'normal' && BLENDS[l.blend]].filter(Boolean).join(' · ') || (l.strokes.length ? '' : 'Empty');
        thumb(row.querySelector('canvas'), l);
        list.appendChild(row);
      }
      list.scrollTop = top;
      const sel = list.querySelector('.on');
      if (sel) sel.scrollIntoView({ block: 'nearest' });
      options();
    }
    const change = (fn) => { api.change(fn); show(); };

    const ACTS = {
      add: (p) => { const l = make(nextName(p)); p.layers.splice(p.layers.indexOf(active(p)) + 1, 0, l); p.active = l.id; },
      up: (p) => shift(p, 1),
      down: (p) => shift(p, -1),
      lock: (p) => { const l = active(p); l.locked = !l.locked; },
      copy: (p) => { const l = active(p), n = { ...l, id: uid(), name: `${l.name} copy`.slice(0, 30), strokes: l.strokes.slice() }; p.layers.splice(p.layers.indexOf(l) + 1, 0, n); p.active = n.id; },
      merge: (p) => {
        const l = active(p), i = p.layers.indexOf(l), under = p.layers[i - 1];
        if (!under) return false;
        if (l.hidden || under.hidden || l.locked || under.locked) { UI.toast('Show and unlock both layers to merge them.'); return false; }
        if (!plain(l) || !plain(under)) { UI.toast('Both layers must be at 100% and Normal to merge.'); return false; }
        under.strokes.push(...l.strokes); p.layers.splice(i, 1); p.active = under.id;
      },
      clear: (p) => { const l = active(p); if (l.locked) { UI.toast('This layer is locked.'); return false; } l.strokes = []; },
      delete: (p) => {
        const l = active(p), i = p.layers.indexOf(l);
        if (p.layers.length === 1) return false;
        if (l.locked) { UI.toast('This layer is locked.'); return false; }
        p.layers.splice(i, 1); p.active = p.layers[Math.max(0, i - 1)].id;
        UI.toast('Layer deleted. Undo brings it back.');
      },
    };
    function shift(p, d) {
      const l = active(p), i = p.layers.indexOf(l), to = i + d;
      if (to < 0 || to >= p.layers.length) return false;
      p.layers.splice(i, 1); p.layers.splice(to, 0, l);
    }

    box.addEventListener('click', (e) => {
      const a = e.target.closest('[data-act]'), b = e.target.closest('[data-blend]'), row = e.target.closest('.layer-row');
      if (a) change(ACTS[a.dataset.act]);
      else if (b) change((p) => { if (active(p).blend === b.dataset.blend) return false; active(p).blend = b.dataset.blend; });
      else if (row && e.target.closest('.layer-eye')) {
        change((p) => { const l = p.layers.find((x) => x.id === row.dataset.id); l.hidden = !l.hidden; });
        const again = list.querySelector(`[data-id="${row.dataset.id}"] .layer-eye`);
        if (again) again.focus({ preventScroll: true });
      } else if (row && e.target.closest('.layer-pick')) {
        if (row.classList.contains('on')) return UI.closeBackdrop(back);     // tap the chosen layer again to go and draw
        api.select(row.dataset.id); show();
        list.querySelector('.on .layer-pick').focus({ preventScroll: true });
      }
    });
    name.addEventListener('change', () => {
      const v = name.value.trim();
      change((p) => { if (!v || v === active(p).name) return false; active(p).name = v; });
    });
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') name.blur(); });
    range.addEventListener('input', () => { api.begin(); cur().opacity = +range.value / 100; out.textContent = range.value + '%'; api.preview(); });
    range.addEventListener('change', () => { api.commit(); show(); });

    // Drag a row by its grip to reorder.
    list.addEventListener('pointerdown', (e) => {
      const grip = e.target.closest('.layer-grip');
      if (!grip) return;
      e.preventDefault();
      const row = grip.closest('.layer-row'), id = row.dataset.id;
      grip.setPointerCapture(e.pointerId);
      row.classList.add('drag');
      const move = (ev) => {
        const over = [...list.children].find((n) => { const q = n.getBoundingClientRect(); return n !== row && ev.clientY >= q.top && ev.clientY <= q.bottom; });
        if (!over) return;
        const q = over.getBoundingClientRect(), after = ev.clientY > q.top + q.height / 2;
        const ref = after ? over.nextSibling : over;
        if (ref !== row && ref !== row.nextSibling) list.insertBefore(row, ref);
      };
      const up = (ev) => {
        grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', up);
        const order = [...list.children].map((n) => n.dataset.id).reverse();
        change((p) => {
          if (ev.type === 'pointercancel' || p.layers.every((l, i) => l.id === order[i])) return false;
          p.layers.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
          p.active = id;
        });
      };
      grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', up);
    });

    back.addEventListener('pointerdown', (e) => { if (e.target === back) { if (document.activeElement === name) name.blur(); UI.closeBackdrop(back); } });
    show();
    list.querySelector('.on .layer-pick').focus({ preventScroll: true });
  }

  return { normalize, blank, active, copyPage, snapshot, restore, plain, openPanel };
})();
