# Sketch Board

Live site (pending GitHub Pages publication): `https://peterkuo.github.io/sketch-whiteboard/`

**Sketch Board** (`v001 · Beta`) is a minimalist, zero-login, offline-first infinite whiteboard for hand-drawn architecture sketches, flowcharts, and quick diagrams. No account, no subscription, no ads, and no cloud uploads — every drawing stays right in your browser.

I write under the pen name **TaiOne**, which sounds like Taiwan. If these little tools make your day a bit easier, I hope they’ll bring Taiwan a little closer to your heart.

## Features
- **Hand-drawn sketchy engine**: Deterministic jittered rectangles, diamonds, ellipses, lines, arrows, and smooth freehand pen strokes that never flicker while panning or zooming.
- **Smart edge-snapping connectors**: Arrows snap to nearby shape edges and follow automatically whenever bound shapes move.
- **Inline text editing**: Double-click (or double-tap) any shape, arrow, or empty canvas to add or edit labels.
- **Infinite canvas**: Mouse wheel or two-finger pinch to zoom; Space + drag or Pan tool to move around; toggleable 24px dot grid and optional grid snap.
- **Styling & history**: Curated muted drafting ink & soft paper fill palettes, stroke widths (`S/M/L`), solid/dashed lines, roughness (`Clean / Sketch / Bold`), font sizes, layer order, duplicate, and 60-step Undo/Redo.
- **True transparent exports & local backup**:
  - Export **transparent or paper-backed PNG** (2× sharp resolution, capped for iOS Safari memory safety).
  - Export or copy standalone **SVG** with crisp hand-drawn paths.
  - One-click **JSON backup & restore** (validated schema) plus automatic `localStorage` persistence.
- **Ready out of the box**: Opens with an editable sample architecture flow diagram you can immediately drag, edit, or export.
- **Offline single-file download**: Click **?** → **Download offline HTML** (or press `Ctrl+S` / `⌘S`) for a fixed, self-contained HTML copy.

## Platforms & Install (PWA)
Works on modern desktop, tablet, and phone browsers (Chrome, Safari, Edge, Firefox).
- **iPhone / iPad (Safari)**: Tap **Share** → **Add to Home Screen** → **Add**.
- **Android (Chrome)**: Tap **⋮** → **Install** or **Add to Home screen**.

## Languages
- Shared help/install/update chrome supports **18 languages** (`en`, `zh-TW`, `zh-CN`, `ja`, `ko`, `es`, `pt`, `fr`, `de`, `it`, `ru`, `tr`, `ar`, `hi`, `bn`, `id`, `vi`, `th`).
- Beta whiteboard tool labels support **English** and **Traditional Chinese (`zh-TW`)**, with English fallback for other locales.

## Privacy & Analytics
- All boards, text labels, and preferences are stored strictly in your browser (`localStorage`). Nothing is uploaded to any server.
- Only when opened online on the official GitHub Pages origin (`https://peterkuo.github.io/sketch-whiteboard/`), the page sends one anonymous page-view ping to [GoatCounter](https://www.goatcounter.com/) with a fixed path and title — never URL parameters, sketch content, or keystrokes. Local previews, installed offline HTML files, and archived versions never send analytics.

## Limitations (`v001 · Beta`)
- Single-board local workspace (export JSON to keep multiple separate diagrams).
- No real-time multiplayer collaboration (intentionally local-first and account-free).
- PNG export resolution is capped (`≤ 4096px` per side, `≤ 12MP`) to protect mobile browser memory.

## Development
```sh
node tools/icons.mjs
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```

## License
MIT License — see [LICENSE](./LICENSE).
