<p align="center">
  <img src="assets/banner.png" alt="Don't Fuck With Scroll" width="100%" />
</p>

Multi-browser extension (Chrome, Firefox, Safari) that kills scroll jacking and restores native browser scrolling.

### What it stops
- Wheel & trackpad hijacking (forces passive listeners & blocks `preventDefault()`)
- Programmatic `scrollTo` / `scrollBy` smooth-scroll loops
- `scroll-behavior: smooth`, `scroll-snap-type`, and smooth-scroll `overflow: hidden` locks
- Keyboard scroll hijacking (`Space`, `PageUp`/`PageDown`, `Home`/`End`, Arrow keys)

Pinch-to-zoom, canvases, maps, and text inputs are left alone.

### Build & install
```bash
mise install
bun run build
```

- **Chrome / Brave / Edge / Arc:** `chrome://extensions` → Developer mode → Load unpacked → `dist/chrome`
- **Firefox:** `about:debugging#/runtime/this-firefox` → Load Temporary Add-on → `dist/firefox/manifest.json`
- **Safari:** `xcrun safari-web-extension-converter dist/safari`

Test it on `test/demo.html`.
