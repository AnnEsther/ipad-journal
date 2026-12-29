// App state, book management and the open/close book animations.
import { Covers } from './covers.js';
import { DB } from './db.js';
import { Reader } from './reader.js';
import { Shelf } from './shelf.js';
import { Sound } from './sound.js';
import { UI } from './ui.js';
// With "Reduce motion" on, the book doesn't fly or swing: it just cross-fades into place.
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const motion = (ms) => (reduceMotion.matches ? 1 : ms);

export const App = {
  books: [],
  settings: null,
  busy: false,
  reading: false,

  uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); },

  async init() {
    let books = [];
    try { books = await DB.getAll('books'); } catch (err) { console.error('IndexedDB unavailable', err); }
    if (!books.length) books = await this.seed();
    books.sort((a, b) => a.order - b.order);
    this.books = books;
    let saved = null;
    try { saved = await DB.get('meta', 'shelf'); } catch (_) {}
    this.settings = { ...this.defaultSettings(), ...(saved || {}) };
    delete this.settings.id;
    Shelf.init();
    Reader.init();
    Shelf.applyTheme(this.settings);
    Shelf.render();
    // Ask the browser to keep this app's storage instead of clearing it when space runs low.
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    // Keep the app itself available offline (needs https or localhost; journals are in IndexedDB either way).
    if ('serviceWorker' in navigator && isSecureContext) {
      navigator.serviceWorker.register('sw.js').catch((err) => console.warn('Offline support unavailable', err));
    }
    // Last-chance reporting: a failed save should never pass silently.
    addEventListener('unhandledrejection', (e) => {
      console.error(e.reason);
      UI.toast('Something went wrong. Your last change may not have been saved.');
    });
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('contextmenu', (e) => { if (!e.target.closest('input')) e.preventDefault(); });
  },

  async seed() {
    const defs = [
      { title: 'Morning Pages', color: '#7a2e2e', texture: 'leather', paper: 'lined' },
      { title: 'Sketchbook', color: '#2f4a3a', texture: 'linen', paper: 'blank' },
      { title: 'Travel 2026', color: '#1f3a5f', texture: 'cloth', paper: 'dotted' },
      { title: 'Ideas', color: '#c9a227', texture: 'marble', paper: 'grid' },
    ];
    const out = [];
    for (let i = 0; i < defs.length; i++) out.push(await this.createBook({ ...defs[i], order: i }));
    return out;
  },

  async createBook(opts) {
    const id = this.uid();
    const page = { id: this.uid(), bookId: id, strokes: [] };
    const book = {
      id, title: 'Untitled', color: '#7a2e2e', texture: 'linen', paper: 'lined', coverImage: null,
      order: this.books.length, created: Date.now(), ...opts, pages: [page.id],
    };
    await DB.put('pages', page).catch(() => {});
    await DB.put('books', book).catch(() => {});
    return book;
  },

  defaultSettings() {
    return {
      name: 'Journals', wallColor: '#3b2b20', wallTexture: 'plaster', wallImage: null, wallTone: null,
      plankColor: '#8a6141', plankTexture: 'wood', plankImage: null,
    };
  },

  saveSettings(s) {
    this.settings = { ...s };
    Shelf.applyTheme(this.settings);
    return DB.put('meta', { ...this.settings, id: 'shelf' }).catch((err) => console.error(err));
  },

  // ---------------------------------------------------------------- storage & backups
  async storageInfo() {
    const where = navigator.standalone || matchMedia('(display-mode: standalone)').matches
      ? 'Saved inside this Home Screen app on this device.'
      : 'Saved in this browser on this device.';
    let used = '', kept = '';
    try {
      if (navigator.storage && navigator.storage.estimate) {
        const e = await navigator.storage.estimate();
        used = ` Using ${(e.usage / 1048576).toFixed(1)} MB.`;
      }
      if (navigator.storage && navigator.storage.persisted) {
        kept = (await navigator.storage.persisted())
          ? ' Storage is marked persistent, so the system won’t clear it to free space.'
          : ' The system may clear it if the device runs very low on space, so export a backup now and then.';
      }
    } catch (_) {}
    return `${where}${used}${kept} Nothing is uploaded anywhere.`;
  },

  async exportBackup() {
    try {
      const books = [...this.books];
      const pages = (await DB.getAll('pages')).filter((p) => books.some((b) => b.id === p.bookId));
      const data = { app: 'shelf-journal', version: 1, exported: new Date().toISOString(), settings: this.settings, books, pages };
      const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
      const name = `journals-backup-${new Date().toISOString().slice(0, 10)}.json`;
      const file = new File([blob], name, { type: 'application/json' });
      // On iPad the share sheet offers "Save to Files", AirDrop, etc.
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], title: name }); return; }
        catch (err) { if (err.name === 'AbortError') return; }
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } catch (err) {
      console.error(err);
      UI.toast('Export failed.');
    }
  },

  async importBackup(file) {
    let data;
    try { data = JSON.parse(await file.text()); } catch (_) { data = null; }
    if (!data || data.app !== 'shelf-journal' || !Array.isArray(data.books)) {
      UI.toast('That file isn’t a journal backup.');
      return;
    }
    const n = data.books.length;
    const ok = await UI.confirm('Import backup?', `Adds ${n} journal${n === 1 ? '' : 's'} from the backup to this shelf, and uses its shelf style. Journals already here are kept.`, 'Import', 'primary');
    if (!ok) return;
    const byId = new Map((data.pages || []).map((p) => [p.id, p]));
    const have = new Set(this.books.map((b) => b.id));
    for (const src of data.books) {
      const fresh = have.has(src.id);         // importing the same backup twice makes copies, never overwrites
      const book = { ...src, id: fresh ? this.uid() : src.id, order: this.books.length, pages: [] };
      for (const pid of src.pages || []) {
        const p = byId.get(pid);
        const page = { id: fresh ? this.uid() : pid, bookId: book.id, strokes: (p && p.strokes) || [] };
        book.pages.push(page.id);
        await DB.put('pages', page);
      }
      if (!book.pages.length) {
        const page = { id: this.uid(), bookId: book.id, strokes: [] };
        book.pages.push(page.id);
        await DB.put('pages', page);
      }
      await DB.put('books', book);
      this.books.push(book);
    }
    if (data.settings) await this.saveSettings({ ...this.defaultSettings(), ...data.settings });
    document.querySelectorAll('.sheet-backdrop').forEach((b) => b.remove());
    Shelf.render();
    UI.toast(`Imported ${n} journal${n === 1 ? '' : 's'}.`);
  },

  saveBook(b) { return DB.put('books', b).catch((err) => console.error(err)); },

  saveOrder() {
    this.books.forEach((b, i) => { if (b.order !== i) { b.order = i; this.saveBook(b); } });
  },

  async newBook() {
    if (this.busy) return;
    const colors = Covers.COLORS;
    const textures = Covers.TEXTURES.map((t) => t[0]);
    const b = await this.createBook({
      title: 'New journal',
      color: colors[Math.floor(Math.random() * colors.length)],
      texture: textures[1 + Math.floor(Math.random() * (textures.length - 1))],
      order: this.books.length,
    });
    this.books.push(b);
    Shelf.render();
    Shelf.scrollTo(b.id);
    setTimeout(() => UI.editBook(b, 'title'), 450);
  },

  async duplicate(b) {
    const src = await Promise.all(b.pages.map((id) => DB.get('pages', id)));
    const nb = { ...b, id: this.uid(), title: `${b.title} (copy)`, pages: [], created: Date.now() };
    for (const p of src) {
      if (!p) continue;
      const np = { id: this.uid(), bookId: nb.id, strokes: p.strokes.map((s) => ({ ...s, pts: s.pts.slice() })) };
      nb.pages.push(np.id);
      await DB.put('pages', np);
    }
    if (!nb.pages.length) {
      const np = { id: this.uid(), bookId: nb.id, strokes: [] };
      nb.pages.push(np.id);
      await DB.put('pages', np);
    }
    this.books.splice(this.books.indexOf(b) + 1, 0, nb);
    this.saveOrder();
    await this.saveBook(nb);
    Shelf.render();
    Shelf.scrollTo(nb.id);
  },

  async deleteBook(b) {
    const ok = await UI.confirm(`Delete “${b.title}”?`, `This removes the journal and all ${b.pages.length} of its pages. It can’t be undone.`, 'Delete');
    if (!ok) return;
    Sound.play('crumple');
    for (const id of b.pages) await DB.del('pages', id).catch(() => {});
    await DB.del('books', b.id).catch(() => {});
    this.books.splice(this.books.indexOf(b), 1);
    this.saveOrder();
    Shelf.render();
  },

  // ---------------------------------------------------------------- animations
  //
  // The animated book is a stand-in built at shelf-book size: a back board with the page on it and
  // a cover that hinges on its left edge. It is scaled from the shelf rect to the reader's right page
  // (plus the board margin), then the cover swings open -180° to become the left (inside-cover) page.
  buildAnim(book, pageImg, endImg, bw, bh, mx, my) {
    const root = document.createElement('div');
    root.className = 'anim-root';
    root.innerHTML = `
      <div class="anim-book" style="width:${bw}px;height:${bh}px">
        <div class="anim-board" style="${Covers.boardStyle(book)}"></div>
        <canvas class="anim-page" style="top:${my}px;width:${bw - mx}px;height:${bh - 2 * my}px"></canvas>
        <div class="anim-cover">
          <div class="anim-face front"><div class="cover">${Covers.frontHTML(book)}</div></div>
          <div class="anim-face inside" style="${Covers.boardStyle(book)}">
            <canvas style="left:${mx}px;top:${my}px;width:${bw - mx}px;height:${bh - 2 * my}px"></canvas>
          </div>
        </div>
      </div>`;
    const copy = (canvas, img) => {
      canvas.width = img.width; canvas.height = img.height;
      canvas.getContext('2d').drawImage(img, 0, 0);
    };
    copy(root.querySelector('.anim-page'), pageImg);
    copy(root.querySelector('.anim-face.inside canvas'), endImg);
    document.body.appendChild(root);
    return {
      root,
      book: root.querySelector('.anim-book'),
      cover: root.querySelector('.anim-cover'),
      front: root.querySelector('.anim-face.front'),
      inside: root.querySelector('.anim-face.inside'),
    };
  },

  geometry(R) {
    const { bw, bh } = Shelf.size();
    const kx = (R.W + R.M) / bw, ky = (R.H + 2 * R.M) / bh;
    return { bw, bh, kx, ky, mx: R.M / kx, my: R.M / ky, openT: `translate(${R.x}px,${R.y - R.M}px) scale(${kx},${ky})` };
  },
  rectT(r, bw, bh) { return `translate(${r.left}px,${r.top}px) scale(${r.width / bw},${r.height / bh})`; },

  async openBook(id) {
    if (this.busy || this.reading) return;
    const book = this.books.find((b) => b.id === id);
    const slot = Shelf.slotEl(id);
    if (!book || !slot) return;
    this.busy = true;
    let anim;
    try {
      const from = slot.querySelector('.face.front').getBoundingClientRect();
      await Reader.load(book);
      const R = Reader.pageRect();
      const G = this.geometry(R);
      anim = this.buildAnim(book, Reader.frontImg(0), Reader.endpaper(), G.bw, G.bh, G.mx, G.my);
      anim.root.style.perspectiveOrigin = `${R.x}px ${R.y + R.H / 2}px`;
      slot.style.visibility = 'hidden';
      Reader.fadeIn();

      Sound.play('slide');
      // 1. lift the book off the shelf and bring it toward the viewer
      await anim.book.animate(
        [{ transform: this.rectT(from, G.bw, G.bh) }, { transform: G.openT }],
        { duration: motion(540), easing: 'cubic-bezier(.3,.7,.15,1)', fill: 'forwards' }
      ).finished;

      // 2. swing the cover open on its spine
      Sound.play('open');
      const opts = { duration: motion(820), easing: 'cubic-bezier(.5,.05,.25,1)', fill: 'forwards' };
      anim.front.animate([{ filter: 'brightness(1)' }, { filter: 'brightness(.62)' }], opts);
      anim.inside.animate([{ filter: 'brightness(.5)' }, { filter: 'brightness(.6)', offset: 0.5 }, { filter: 'brightness(1)' }], opts);
      await anim.cover.animate([{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(-180deg)' }], opts).finished;

      Sound.play('rest');
      Reader.reveal();
      this.reading = true;
    } catch (err) {
      console.error(err);
      Reader.reveal();
      this.reading = true;
    } finally {
      document.getElementById('shelf').inert = true;
      document.getElementById('backBtn').focus({ preventScroll: true });
      if (anim) anim.root.remove();
      slot.style.visibility = '';
      this.busy = false;
    }
  },

  async closeBook() {
    if (this.busy || !this.reading || !Reader.book) return;
    this.busy = true;
    const book = Reader.book;
    let anim, slot;
    try {
      const st = Reader.prepareClose();
      const G = this.geometry(st.R);
      anim = this.buildAnim(book, st.img, st.end, G.bw, G.bh, G.mx, G.my);
      anim.root.style.perspectiveOrigin = `${st.R.x}px ${st.R.y + st.R.H / 2}px`;
      anim.book.style.transform = G.openT;
      anim.cover.style.transform = 'rotateY(-180deg)';
      anim.front.style.filter = 'brightness(.62)';

      Sound.play('slide');
      // 1. close the cover
      const opts = { duration: motion(700), easing: 'cubic-bezier(.5,.05,.3,1)', fill: 'forwards' };
      anim.front.animate([{ filter: 'brightness(.62)' }, { filter: 'brightness(1)' }], opts);
      anim.inside.animate([{ filter: 'brightness(1)' }, { filter: 'brightness(.5)' }], opts);
      await anim.cover.animate([{ transform: 'rotateY(-180deg)' }, { transform: 'rotateY(0deg)' }], opts).finished;

      Sound.play('shut');
      // 2. put it back in its place on the shelf
      Shelf.centerOn(book.id);
      slot = Shelf.slotEl(book.id);
      slot.style.visibility = 'hidden';
      const to = slot.querySelector('.face.front').getBoundingClientRect();
      Reader.fadeOut();
      await anim.book.animate(
        [{ transform: G.openT }, { transform: this.rectT(to, G.bw, G.bh) }],
        { duration: motion(520), easing: 'cubic-bezier(.35,.6,.2,1)', fill: 'forwards' }
      ).finished;
      Sound.play('place', this.settings.plankTexture);
    } catch (err) {
      console.error(err);
    } finally {
      Reader.hide();
      if (slot) slot.style.visibility = '';
      if (anim) anim.root.remove();
      Shelf.updateSlot(book);
      document.getElementById('shelf').inert = false;
      this.reading = false;
      this.busy = false;
      const back = Shelf.slotEl(book.id);
      if (back) back.focus({ preventScroll: true });
    }
  },
};

App.init();
