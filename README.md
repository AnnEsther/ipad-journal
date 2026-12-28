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

Nine built-in pens, each remembering its own colour and size (3 sizes; the rainbow swatch picks any colour):
Gel pen, Ballpoint, Fountain pen, Calligraphy, Brush pen, Pencil, Marker, Highlighter, Watercolour.
The toolbar shows your three most recent pens; the case button opens all of them with live samples.

- **Pressure**: the pens, pencil, brush and watercolour respond to Apple Pencil pressure (width, and darkness for pencil/watercolour). Marker and highlighter lay down an even line, like the real thing.
- **Tilt** (toolbar button or the switch in the pen case, off by default): when on, the Pencil's angle is
  recorded with each stroke. Lean it over to shade with the pencil, broaden the brush pen, marker and
  watercolour, and turn the fountain / calligraphy nib with the way the Pencil leans. Strokes keep the
  look they were drawn with when you switch it later.
- **Eraser**: whole strokes, or partial (rubs out only what it touches). Tap the eraser again, or use the
  pen case, to switch.

## Customising

- **A book** (long-press → Change cover…): *Cover* tab sets any colour (swatches or the rainbow swatch for
  any colour), a texture, or a picture. *Pages* tab sets the page colour, lines (lined/dotted/grid/blank),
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
- `js/ink.js`, `js/covers.js`, `js/ui.js`, `js/db.js`: strokes and paper, cover styles, sheets/menus, storage.
