<p align="center">
  <img src="assets/header.png" alt="Don't Fuck With Scroll — Native browser scrolling for Chrome, Firefox, and Safari" width="100%" />
</p>

# Don't Fuck With Scroll

A lightweight, zero-dependency, multi-browser WebExtension (Chrome, Edge, Brave, Arc, Firefox, Safari) that disables scroll jacking and restores native browser scrolling.

## What It Blocks

- **Wheel & trackpad hijacking** — Forces `{ passive: true }` on `wheel` / `mousewheel` / `DOMMouseScroll` listeners and neutralizes `event.preventDefault()` (including inline `onwheel` handlers) so compositor-thread native scrolling always wins.
- **Programmatic scroll fights** — Suppresses `requestAnimationFrame` / wheel-driven `window.scrollTo` & `scrollBy` overrides (e.g. Lenis, Locomotive Scroll, SmoothScroll) while preserving normal click/anchor jumps.
- **CSS smooth & scroll-snap traps** — Overrides `scroll-behavior: smooth` and `scroll-snap-type` to native `auto` / `none`, and unlocks common smooth-scroll `overflow: hidden` locks.
- **Keyboard scroll hijacking** — Stops pages from blocking `Space`, `PageUp`, `PageDown`, `Home`, `End`, and Arrow keys while still respecting inputs, editors, and ARIA widgets.
- **Smart exceptions** — Preserves pinch-to-zoom (`Ctrl`/`Cmd` + wheel) and optionally respects `<canvas>`, Google Maps, Mapbox, Leaflet, Figma, and code editors.
- **Per-site allowlist & live hijack counter** — Toggle globally or per domain from the toolbar popup, with a live badge showing how many scroll hijacks were blocked on the current tab.

## Building

Uses [mise](https://mise.jdx.dev/) + [Bun](https://bun.sh/) with zero `node_modules` required:

```bash
mise install
bun run build
# or via mise tasks
mise run build
```

This generates unpacked builds and `.zip` packages in `dist/`:
- `dist/chrome/` + `dist/dont-fuck-with-scroll-chrome.zip`
- `dist/firefox/` + `dist/dont-fuck-with-scroll-firefox.zip`
- `dist/safari/` + `dist/dont-fuck-with-scroll-safari.zip`

## Installing Locally

### Chrome / Brave / Edge / Arc / Vivaldi
1. Open `chrome://extensions` (or `edge://extensions`, `brave://extensions`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select `dist/chrome`.

### Firefox
1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…** and select `dist/firefox/manifest.json`.

### Safari (macOS / iOS)
Convert the Safari build into an Xcode Safari Web Extension project:
```bash
xcrun safari-web-extension-converter dist/safari --project-location dist/safari-xcode --app-name "Don't Fuck With Scroll"
```
Then build and run in Xcode and enable the extension in **Safari → Settings → Extensions**.

## Testing

Open `test/demo.html` in your browser (note: for `file://` URLs in Chrome, enable **"Allow access to file URLs"** in the extension's details page, or serve locally with `python3 -m http.server 8080` and visit `http://localhost:8080/test/demo.html`).
