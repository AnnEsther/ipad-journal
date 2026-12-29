// Context menu, cover editor sheet and confirm dialog.
import { App } from './app.js';
import { Covers } from './covers.js';
import { Ink } from './ink.js';
import { Shelf } from './shelf.js';
import { Sound } from './sound.js';
import { PAPER_TEXTURES } from './textures.js';
export const UI = (() => {
  const esc = Covers.esc;
  function el(html) {
    const t = document.createElement('template');
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  }

  // ------------------------------------------------------------ layers (dialogs, menus, popovers)
  //
  // Every overlay goes through present(): it gets dialog/menu semantics, moves keyboard focus inside,
  // keeps Tab inside while open, closes on Escape, and hands focus back to whatever had it before.
  const restoreTo = new WeakMap();
  const FOCUSABLE = 'button:not([disabled]), input:not([type=hidden]):not([hidden]), [tabindex]:not([tabindex="-1"])';
  let seq = 0;

  function present(back, { role = 'dialog', label, dismiss, focus = true } = {}) {
    const box = back.firstElementChild;
    box.setAttribute('role', role);
    if (role === 'dialog') box.setAttribute('aria-modal', 'true');
    const h = box.querySelector('h2, h3');
    if (label) box.setAttribute('aria-label', label);
    else if (h) { h.id = h.id || `layer-h${++seq}`; box.setAttribute('aria-labelledby', h.id); }
    restoreTo.set(back, document.activeElement);
    back.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault(); e.stopPropagation();
        (dismiss || (() => closeBackdrop(back)))();
      } else if (e.key === 'Tab') {
        const list = [...box.querySelectorAll(FOCUSABLE)].filter((n) => n.offsetParent !== null);
        if (!list.length) return;
        const first = list[0], last = list[list.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        else if (!box.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      } else if (role === 'menu' && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault();
        const list = [...box.querySelectorAll('[role=menuitem]')];
        const i = list.indexOf(document.activeElement);
        list[(i + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length].focus();
      }
    });
    document.body.appendChild(back);
    if (focus) {
      const target = typeof focus === 'string' ? box.querySelector(focus) : box.querySelector(FOCUSABLE);
      (target || box).focus({ preventScroll: true });
      if (!target) box.tabIndex = -1;
    }
    return () => closeBackdrop(back);
  }

  function closeBackdrop(back) {
    if (back.classList.contains('out')) return;
    back.classList.add('out');
    const prev = restoreTo.get(back);
    if (prev && prev.isConnected && typeof prev.focus === 'function') prev.focus({ preventScroll: true });
    setTimeout(() => back.remove(), 160);
  }

  // Tabs in the editor sheets: ARIA tab pattern, also used by the pointer.
  function selectTab(back, t) {
    back.querySelectorAll('[data-tab]').forEach((b) => {
      const on = b === t;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on);
      b.tabIndex = on ? 0 : -1;
    });
    back.querySelectorAll('[data-body]').forEach((b) => b.classList.toggle('hidden', b.dataset.body !== t.dataset.tab));
  }
  function wireTabs(back) {
    const list = back.querySelector('.tabs');
    list.setAttribute('role', 'tablist');
    const tabs = [...list.querySelectorAll('[data-tab]')];
    tabs.forEach((t) => {
      const body = back.querySelector(`[data-body=${t.dataset.tab}]`);
      t.id = `tab-${++seq}`; body.id = `panel-${seq}`;
      t.setAttribute('role', 'tab'); t.setAttribute('aria-controls', body.id);
      body.setAttribute('role', 'tabpanel'); body.setAttribute('aria-labelledby', t.id);
    });
    list.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const i = tabs.indexOf(document.activeElement);
      const n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      n.focus(); n.click();
    });
    selectTab(back, tabs.find((t) => t.classList.contains('on')) || tabs[0]);
  }

  function menu(rect, items) {
    const back = el('<div class="menu-backdrop"><div class="menu"></div></div>');
    const m = back.firstElementChild;
    items.forEach((it) => {
      const b = el(`<button class="menu-item${it.danger ? ' danger' : ''}" role="menuitem">${esc(it.label)}</button>`);
      b.addEventListener('click', (e) => { e.stopPropagation(); closeBackdrop(back); it.action(); });
      m.appendChild(b);
    });
    back.addEventListener('pointerdown', (e) => { if (e.target === back) closeBackdrop(back); });
    present(back, { role: 'menu', label: 'Journal actions' });
    const mw = m.offsetWidth, mh = m.offsetHeight;
    let x = rect.left + rect.width / 2 - mw / 2;
    let y = rect.top - mh - 16;
    if (y < 12) y = Math.min(rect.bottom + 16, innerHeight - mh - 12);
    if (y < 12) y = 12;
    x = Math.max(12, Math.min(innerWidth - mw - 12, x));
    m.style.left = x + 'px';
    m.style.top = y + 'px';
  }

  // Every button clicks; picking up a pen has its own sound.
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button, .switch-row, .custom-swatch, .custom-ink');
    if (b && e.target.tagName !== 'INPUT') Sound.play(b.matches('[data-pen], [data-tool]') ? 'pick' : 'tap');
  }, true);

  function confirm(title, body, okLabel, kind = 'danger') {
    return new Promise((resolve) => {
      const back = el(`<div class="sheet-backdrop"><div class="sheet small">
        <h3>${esc(title)}</h3><p>${esc(body)}</p>
        <div class="sheet-actions"><button class="btn ghost" data-a="no">Cancel</button><button class="btn ${kind}" data-a="yes">${esc(okLabel)}</button></div>
      </div></div>`);
      back.addEventListener('click', (e) => {
        const a = e.target.closest('[data-a]');
        if (!a && e.target !== back) return;
        closeBackdrop(back);
        resolve(a ? a.dataset.a === 'yes' : false);
      });
      present(back, {
        role: 'alertdialog',
        focus: kind === 'danger' ? '[data-a=no]' : '[data-a=yes]',
        dismiss: () => { closeBackdrop(back); resolve(false); },
      });
      back.firstElementChild.setAttribute('aria-modal', 'true');
    });
  }

  const toasts = el('<div class="toasts" role="status" aria-live="polite"></div>');
  document.body.appendChild(toasts);
  function toast(msg) {
    const t = el(`<div class="toast">${esc(msg)}</div>`);
    toasts.appendChild(t);
    setTimeout(() => t.classList.add('out'), 2600);
    setTimeout(() => t.remove(), 3000);
  }

  // A row of colour swatches plus a "custom" swatch that opens the system colour picker.
  function colorRow(host, colors, get, set) {
    const wrap = el('<div class="swatches"></div>');
    colors.forEach((c) => wrap.appendChild(el(`<button type="button" data-c="${c}" style="background:${c}" aria-label="${c}"></button>`)));
    const custom = el('<label class="custom-swatch" title="Any colour"><input type="color" aria-label="Any colour"></label>');
    const input = custom.querySelector('input');
    wrap.appendChild(custom);
    host.appendChild(wrap);
    wrap.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-c]');
      if (b) { set(b.dataset.c); }
    });
    input.addEventListener('input', () => set(input.value));
    return function refresh() {
      const v = (get() || '').toLowerCase();
      let known = false;
      wrap.querySelectorAll('button[data-c]').forEach((b) => {
        const on = b.dataset.c.toLowerCase() === v;
        known = known || on;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on);
      });
      custom.classList.toggle('on', !!v && !known);
      custom.style.background = v && !known ? v : '';
      if (/^#[0-9a-f]{6}$/.test(v)) input.value = v;
    };
  }

  // "Choose picture… / Remove" chips backed by a hidden file input.
  function pictureRow(host, w, h, get, set) {
    const row = el(`<div class="chips"><button type="button" class="chip" data-p="pick">Choose picture…</button><button type="button" class="chip" data-p="clear">Remove picture</button><input type="file" accept="image/*" hidden></div>`);
    const file = row.querySelector('input');
    host.appendChild(row);
    row.addEventListener('click', (e) => {
      const b = e.target.closest('[data-p]');
      if (!b) return;
      if (b.dataset.p === 'pick') file.click();
      else set(null);
    });
    file.addEventListener('change', async () => {
      const f = file.files[0];
      file.value = '';
      if (!f) return;
      try { set(await Covers.readPhoto(f, w, h)); } catch (err) { console.error(err); toast('That picture could not be read.'); }
    });
    return () => { row.querySelector('[data-p=clear]').style.display = get() ? '' : 'none'; };
  }

  function chipRow(host, list, get, set) {
    const row = el('<div class="chips"></div>');
    list.forEach(([k, label]) => row.appendChild(el(`<button type="button" class="chip" data-k="${k}">${label}</button>`)));
    row.addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (b) set(b.dataset.k); });
    host.appendChild(row);
    return () => row.querySelectorAll('[data-k]').forEach((b) => {
      b.classList.toggle('on', b.dataset.k === get());
      b.setAttribute('aria-pressed', b.dataset.k === get());
    });
  }

  function field(host, label, cls = '') {
    const f = el(`<div class="field ${cls}"><span>${esc(label)}</span></div>`);
    host.appendChild(f);
    return f;
  }

  // ------------------------------------------------------------ book editor
  function editBook(book, focus) {
    const d = {
      title: book.title, color: book.color, texture: book.texture, coverImage: book.coverImage || null,
      paper: book.paper, pageColor: book.pageColor || Ink.DEFAULT_PAGE, pageImage: book.pageImage || null,
      pageFade: book.pageFade == null ? 0.55 : book.pageFade,
      pageTexture: book.pageTexture || 'smooth', pageGrain: book.pageGrain == null ? 0.45 : book.pageGrain,
    };
    const back = el(`<div class="sheet-backdrop"><div class="sheet">
      <div class="sheet-preview">
        <div class="preview-book"><div class="cover"></div></div>
        <canvas class="preview-page"></canvas>
      </div>
      <div class="sheet-body">
        <label class="field"><span>Title</span><input type="text" maxlength="60" enterkeyhint="done"></label>
        <div class="tabs"><button type="button" data-tab="cover" class="on">Cover</button><button type="button" data-tab="pages">Pages</button></div>
        <div class="tab-body" data-body="cover"></div>
        <div class="tab-body hidden" data-body="pages"></div>
        <div class="sheet-actions"><button class="btn ghost" data-act="cancel">Cancel</button><button class="btn primary" data-act="save">Save</button></div>
      </div></div></div>`);
    const cover = back.querySelector('.cover');
    const pageCv = back.querySelector('.preview-page');
    const input = back.querySelector('input[type=text]');
    const cb = back.querySelector('[data-body=cover]');
    const pb = back.querySelector('[data-body=pages]');
    input.value = d.title;

    const refs = [];
    const upd = (fn) => (v) => { fn(v); refresh(); };
    refs.push(colorRow(field(cb, 'Cover colour'), Covers.COLORS, () => d.color, upd((v) => { d.color = v; })));
    refs.push(chipRow(field(cb, 'Texture'), Covers.TEXTURES, () => d.texture, upd((v) => { d.texture = v; })));
    refs.push(pictureRow(field(cb, 'Cover picture'), 600, 840, () => d.coverImage, upd((v) => {
      d.coverImage = v ? v.url : null;
      if (v) d.color = v.avg; // spine, back and endpapers pick up the picture's colour
    })));
    refs.push(colorRow(field(pb, 'Page colour'), Covers.PAGE_COLORS, () => d.pageColor, upd((v) => { d.pageColor = v; })));
    refs.push(chipRow(field(pb, 'Paper texture'), PAPER_TEXTURES, () => d.pageTexture, upd((v) => { d.pageTexture = v; })));
    const grainF = field(pb, 'Texture strength');
    const grain = el('<input type="range" min="0.1" max="1" step="0.05" aria-label="Texture strength">');
    grainF.appendChild(grain);
    grain.addEventListener('input', () => { d.pageGrain = +grain.value; drawPreviewPage(); });
    refs.push(chipRow(field(pb, 'Lines'), Covers.PAPERS, () => d.paper, upd((v) => { d.paper = v; })));
    refs.push(pictureRow(field(pb, 'Page picture'), 1000, 1400, () => d.pageImage, upd((v) => { d.pageImage = v ? v.url : null; })));
    const fadeF = field(pb, 'Picture strength');
    const fade = el('<input type="range" min="0.1" max="1" step="0.05" aria-label="Picture strength">');
    fadeF.appendChild(fade);
    fade.addEventListener('input', () => { d.pageFade = +fade.value; drawPreviewPage(); });

    let pageImg = null;
    async function drawPreviewPage() {
      pageImg = await Covers.loadImage(d.pageImage);
      const w = 200, h = 280, k = Math.min(2, window.devicePixelRatio || 1);
      pageCv.width = w * k; pageCv.height = h * k;
      const ctx = pageCv.getContext('2d');
      ctx.scale(pageCv.width / Ink.PW, pageCv.height / Ink.PH);
      Ink.drawPaper(ctx, { paper: d.paper, color: d.pageColor, img: pageImg, fade: d.pageFade, texture: d.pageTexture, grain: d.pageGrain });
    }
    function refresh() {
      cover.innerHTML = Covers.frontHTML(d);
      refs.forEach((r) => r());
      grain.value = d.pageGrain;
      grainF.classList.toggle('hidden', d.pageTexture === 'smooth');
      fade.value = d.pageFade;
      fadeF.classList.toggle('hidden', !d.pageImage);
      drawPreviewPage();
    }
    input.addEventListener('input', () => { d.title = input.value; cover.innerHTML = Covers.frontHTML(d); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });

    back.addEventListener('click', (e) => {
      if (e.target === back) return closeBackdrop(back);
      const t = e.target.closest('button');
      if (!t) return;
      if (t.dataset.tab) {
        selectTab(back, t);
        back.querySelector('.sheet-preview').classList.toggle('show-page', t.dataset.tab === 'pages');
      } else if (t.dataset.act === 'cancel') closeBackdrop(back);
      else if (t.dataset.act === 'save') {
        Object.assign(book, d, {
          title: d.title.trim() || 'Untitled',
          pageColor: d.pageColor.toLowerCase() === Ink.DEFAULT_PAGE ? null : d.pageColor,
        });
        App.saveBook(book);
        Shelf.updateSlot(book);
        closeBackdrop(back);
      }
    });

    refresh();
    wireTabs(back);
    present(back, { label: `Edit “${book.title}”`, focus: focus === 'title' ? 'input' : true });
    if (focus === 'pages') back.querySelector('[data-tab=pages]').click();
    if (focus === 'title') setTimeout(() => { input.focus(); input.select(); }, 60);
  }

  // ------------------------------------------------------------ shelf editor
  function editShelf() {
    const orig = { ...App.settings };
    const d = { ...App.settings };
    const back = el(`<div class="sheet-backdrop clear"><div class="sheet column">
      <h3>Customise shelf</h3>
      <label class="field"><span>Shelf name</span><input type="text" maxlength="40" enterkeyhint="done"></label>
      <div class="tabs"><button type="button" data-tab="wall" class="on">Wall</button><button type="button" data-tab="plank">Shelf</button><button type="button" data-tab="sound">Sound</button><button type="button" data-tab="data">Storage</button></div>
      <div class="tab-body" data-body="wall"></div>
      <div class="tab-body hidden" data-body="plank"></div>
      <div class="tab-body hidden" data-body="sound">
        <label class="switch-row"><span><b>Sound effects</b><em>Pages, books, shelf and buttons. The iPad’s silent mode still mutes them.</em></span><input type="checkbox" data-s="on"></label>
        <label class="switch-row"><span><b>Pen on paper</b><em>Each kind of pen, brush and eraser sounds different as you draw.</em></span><input type="checkbox" data-s="writing"></label>
        <label class="field"><span>Volume</span><input type="range" min="0.05" max="1" step="0.05" data-s="volume"></label>
      </div>
      <div class="tab-body hidden" data-body="data">
        <p class="store-info">Checking storage…</p>
        <div class="chips"><button type="button" class="chip" data-act="export">Export backup…</button><button type="button" class="chip" data-act="import">Import backup…</button></div>
        <input type="file" accept=".json,application/json" hidden>
      </div>
      <div class="sheet-actions"><button class="btn ghost" data-act="reset">Reset</button><span style="flex:1"></span><button class="btn ghost" data-act="cancel">Cancel</button><button class="btn primary" data-act="save">Done</button></div>
    </div></div>`);
    const name = back.querySelector('input[type=text]');
    const wb = back.querySelector('[data-body=wall]');
    const pb = back.querySelector('[data-body=plank]');
    // sound settings belong to the device and apply at once
    const syncSound = () => back.querySelectorAll('[data-s]').forEach((i) => {
      const p = Sound.prefs;
      if (i.type === 'checkbox') i.checked = p[i.dataset.s]; else i.value = p[i.dataset.s];
      if (i.dataset.s !== 'on') i.disabled = !p.on;
    });
    syncSound();
    back.querySelector('[data-body=sound]').addEventListener('change', (e) => {
      const i = e.target;
      Sound.set({ [i.dataset.s]: i.type === 'checkbox' ? i.checked : +i.value });
      syncSound();
      Sound.play(i.type === 'range' ? 'turn' : 'tap');
    });
    const importInput = back.querySelector('[data-body=data] input[type=file]');
    name.value = d.name;

    const refs = [];
    const upd = (fn) => (v) => { fn(v); refresh(); };
    refs.push(colorRow(field(wb, 'Wall colour'), Shelf.WALL_COLORS, () => d.wallColor, upd((v) => { d.wallColor = v; })));
    refs.push(chipRow(field(wb, 'Wall finish'), Shelf.WALL_TEXTURES, () => d.wallTexture, upd((v) => { d.wallTexture = v; })));
    refs.push(pictureRow(field(wb, 'Wall picture'), 1600, 1200, () => d.wallImage, upd((v) => {
      d.wallImage = v ? v.url : null;
      if (v) d.wallTone = v.avg;
    })));
    refs.push(colorRow(field(pb, 'Shelf colour'), Shelf.PLANK_COLORS, () => d.plankColor, upd((v) => { d.plankColor = v; })));
    refs.push(chipRow(field(pb, 'Finish'), Shelf.PLANK_TEXTURES, () => d.plankTexture, upd((v) => { d.plankTexture = v; })));
    refs.push(pictureRow(field(pb, 'Shelf picture'), 1600, 200, () => d.plankImage, upd((v) => { d.plankImage = v ? v.url : null; })));

    function refresh() {
      refs.forEach((r) => r());
      Shelf.applyTheme(d);
    }
    name.addEventListener('input', () => { d.name = name.value; Shelf.applyTheme(d); });
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') name.blur(); });

    App.storageInfo().then((t) => { back.querySelector('.store-info').textContent = t; });
    importInput.addEventListener('change', async () => {
      const f = importInput.files[0];
      importInput.value = '';
      if (f) App.importBackup(f);
    });

    const cancel = () => { Shelf.applyTheme(orig); closeBackdrop(back); };
    back.addEventListener('click', (e) => {
      if (e.target === back) return cancel();
      const t = e.target.closest('button');
      if (!t) return;
      if (t.dataset.tab) selectTab(back, t);
      else if (t.dataset.act === 'export') App.exportBackup();
      else if (t.dataset.act === 'import') importInput.click();
      else if (t.dataset.act === 'reset') { Object.assign(d, App.defaultSettings()); name.value = d.name; refresh(); }
      else if (t.dataset.act === 'cancel') cancel();
      else if (t.dataset.act === 'save') {
        d.name = (d.name || '').trim() || 'Journals';
        App.saveSettings(d);
        closeBackdrop(back);
      }
    });
    refresh();
    wireTabs(back);
    present(back, { dismiss: cancel });
  }

  return { menu, confirm, toast, editBook, editShelf, present, closeBackdrop };
})();
