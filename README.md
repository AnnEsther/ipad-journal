# Shelf — a journal app that feels like real books

Plain HTML/CSS and JavaScript modules: no build step, no dependencies. Journals are stored on the device
in IndexedDB; the app itself is cached by a service worker so it opens with no connection.

## Run it

```
python -m http.server 5187
```

Then open http://localhost:5187. To use it on an iPad, run the server with `--bind 0.0.0.0`,
open `http://<this-computer's-IP>:5187` in Safari on the iPad, and choose **Share → Add to Home Screen**
for a full-screen app with its own icon. (Journals live in that browser's storage on that device.)

**Offline needs https.** Browsers only allow the offline cache (service worker) and persistent storage on
`https://` or `localhost`. Over `http://<IP>:5187` the iPad app works while the computer is serving it,
but won't open without it. To make it fully offline on the iPad, host the folder on any https static host
(for example GitHub Pages or Netlify) and add *that* address to the Home Screen.

## Pens

83 built-in pens and brushes in 12 sets: Sketching, Inking, Calligraphy, Markers, Charcoal & pastel, Painting,
Water, Airbrush & spray, Textures, Nature, Light, Lines & patterns. Each remembers its own colour and size
(3 sizes; the rainbow swatch picks any colour). The toolbar shows your three most recent pens; the case button
opens all of them with live samples. They are original brushes drawn in code; Procreate brush files can't be imported.

- **Pressure** changes width and/or darkness on most pens. A few (fineliner, monoline, marker, highlighter,
  dashed lines) are even on purpose.
- **Tilt** (toolbar button or the switch in the pen case, off by default) records the Pencil's angle with each
  stroke: lean over to shade with pencils and charcoal, broaden brushes and turn the nibs.
- **Eraser**: pick it and the colours are replaced by three modes. *Stroke* removes whole strokes, *Area* rubs
  out only what it touches, *Lasso* clears whatever you circle.
- **Palm rejection**: the Pencil always wins over a resting hand, and touches just after it lifts are ignored.

To add a pen, add an entry to `PENS` and its id to a set in `GROUPS` in `js/pens.js`.

## Layers

Every page has its own layers (up to 16). The stacked-sheets button opens the panel: tap a layer to draw on it, the
eye hides it, drag the grip to reorder, and set its name, opacity and blend mode (Normal, Multiply, Screen, Overlay).
Layers can also be locked, duplicated, merged down, cleared or deleted, and all of it can be undone. Pens and erasers
only touch the chosen layer. Ink drawn on a lower layer goes under the ones above as you draw.
Pages made before layers existed open as a single layer. Backups include layers; older backups still import.

## Sound

Sounds are synthesised in `js/sound.js`; there are no audio files. Pens, brushes and erasers scratch, swish or hiss
as you draw, following speed, pressure and paper texture. Pages rustle, covers creak and shut, and books knock on
the shelf (wood and stone sound different). Palette button → *Sound* turns them off, turns off just the pen
sounds, or sets the volume. The iPad's silent mode mutes them, and they mix with music that is playing.

## Customising

- **A book** (long-press → Change cover…): *Cover* tab sets any colour (swatches or the rainbow swatch for
  any colour), a texture, or a picture. *Pages* tab sets the page colour, paper texture
  (watercolour, laid, linen, canvas, washi and more) with a strength slider, lines (lined/dotted/grid/blank),
  and a page picture with a strength slider. Lines switch to light ink automatically on dark pages.
- **The shelf** (palette button, top right): shelf name; wall colour, finish or picture; shelf colour,
  finish (wood grain / painted / stone) or picture.

## Where your journals are saved

Everything is stored on the device itself, in the browser's IndexedDB storage. On iPad that is Safari's
storage for this site or, if you added it to the Home Screen, the Home Screen app's own separate storage.
Nothing is uploaded. Notes:

- It is not visible in the Files app, and Safari and the Home Screen app don't share journals.
- Deleting the Home Screen icon, or Settings → Safari → Clear History and Website Data, erases it.
- The app asks the system to keep the storage persistent. Safari can still clear data for sites you haven't
  used in a while, which the Home Screen app avoids, so use the Home Screen app on iPad.
- **Back up**: palette button → Storage → *Export backup…* opens the share sheet, where *Save to Files*
  writes a `.json` file (iCloud Drive or On My iPad). *Import backup…* restores it on any device and adds
  the journals alongside the ones already there.

## How it works

| Gesture | Result |
|---|---|
| Swipe the shelf | Scroll the carousel (snaps to a book) |
| Tap a book | Centre it; tap again to open (cover zooms toward you and swings open on its spine) |
| Long-press a book | Menu: open, rename, change cover (colour / texture / photo / paper), duplicate, delete |
| Long-press and drag | Reorder books |
| Apple Pencil | Always draws, everywhere, never turns pages |
| Finger from the outer ~15% of a page | Grab and turn the page (follows the finger; past halfway completes, otherwise springs back) |
| Tap the outer edge | Turn one page |
| Turn past the last page | A blank page is added |
| Pinch out | Zoom in (page turning is off while zoomed) |
| Pinch in on a page | Page overview grid; pinch in again there to close the book |
| Back button / Esc | Close the book (reverse animation back onto the shelf) |
| ✋ toolbar button | Allow drawing with a finger too (mouse always draws) |
| ← / → keys, Ctrl/Cmd+Z | Turn pages, undo/redo |
| Tab, arrows, Enter, Esc | Keyboard: move between books and controls, open, close |

## Standards

- **Architecture**: native ES modules (`js/app.js` is the entry point; nothing on `window`), strict mode,
  a Content-Security-Policy that allows only the app's own scripts, and an installable web app manifest
  with standard and maskable icons.
- **Offline**: `sw.js` serves the app from its cache and refreshes it in the background, so an update
  shows up on the next launch. Bump `VERSION` in `sw.js` when adding or removing files.
- **Accessibility**: every control has a name and on/off state for VoiceOver; dialogs, menus and the pen
  case trap focus, close with Esc and return focus; editor tabs follow the ARIA tab pattern; the shelf is
  one Tab stop (arrow keys move between books, Enter/Space opens, Shift+F10 or the menu key edits); a
  focus ring shows for keyboard use only; messages are announced through a polite live region.
- **System settings**: *Reduce Motion* turns the flying/opening book into an instant change and stops
  interface animations; *Increase Contrast* and Windows high-contrast mode are respected; layout keeps
  clear of the notch and Home indicator (safe areas) and uses dynamic viewport units.
- Page zoom is handled by the app itself (pinch on a page), so browser zoom is turned off.

## Files

- `js/flip.js`: page-curl renderer (fold line, reflected back-of-page, crease and drop shadows), drawn
  on one canvas from cached page images so it stays smooth while turning.
- `js/reader.js`: input routing (Pencil vs finger vs pinch), drawing, undo, zoom, page turning, overview.
- `js/shelf.js`: 3D book carousel, long-press menu, drag-to-reorder.
- `js/app.js`: entry point; book management, backups and the open/close book animations.
- `sw.js`, `manifest.webmanifest`, `icons/`: offline cache and Home Screen app.
- `js/pens.js`: the brush library. `js/textures.js`: brush shapes and paper textures, generated in code.
- `js/layers.js`: page layers, and the Layers panel.
- `js/ink.js`, `js/covers.js`, `js/ui.js`, `js/db.js`: strokes and paper, cover styles, sheets/menus, storage.
