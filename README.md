# Number Mask · Image Editor

A desktop-class web app that turns a giant digit shape into a multi-image collage.
You type a number, cut it into regions with freehand lines, drop a different
photo into each region, sprinkle in styled text overlays, then export a clean
4K PNG. Runs as a local Flask server (no cloud), packages to a single Windows
`.exe`, and ships with **Hungarian / English / German** UI.

---

## What it makes

![Example output — the digits "2026" composed of travel photos with a caption underneath](docs/example-2026.png)

Big numerals (e.g. *2026*, *7*, *50*) split into segments by hand-drawn cuts,
each segment filled with its own image, optionally with background, drop
shadow, glow, and freely placed text on top. Useful for birthday and
anniversary graphics, year-in-review collages, milestone posters, store-front
graphics, social-media wrap-ups — anywhere you'd otherwise reach for Photoshop
just to cut a number into photo segments.

## The editor

![Editor screenshot — left panel with text controls, central canvas showing the "2026" composition in progress, right panel with the regions list and multi-select active](docs/editor.png)

Three-column layout — workflow panels on the left, live composite canvas in
the middle, regions + images on the right. Top bar tracks progress through
the four steps (Mask → Cut → Fill → Export) and houses the language switcher
(🇭🇺 🇬🇧 🇩🇪 — rendered as inline SVG so the flags display reliably on every
OS) plus the in-app help.

---

## Highlights

- **No installation for the end user** — single Windows `.exe`, double-click to launch.
- **Up to 4K canvases** (configurable). Default 3840 × 2160.
- **Live composite preview** — every change re-renders server-side and refreshes
  on the canvas (debounced).
- **Region editor**:
  - Freehand cut lines with adjustable width
  - Each line is post-editable: list, select, drag endpoints, change width, delete
  - Eye-icon toggle to peek at the preview without the cut overlay
- **Image fill per region** in a modal:
  - Centered, ~50 % of the region by default; slider, drag, scroll-wheel zoom
  - Separate **region viewport zoom** (`Ctrl + scroll`) for tight editing
  - Drag-and-drop image library; reuse one image across many regions
- **Multi-region fill**: `Ctrl + click` on regions (or the canvas) to multi-select,
  then `Fill with one image` — the same picture spans many segments seamlessly.
- **Style panel**: background color OR transparent (mutually exclusive), optional
  background image (cover / contain / stretch), per-shape drop shadow + glow with
  blur, offset, color, opacity.
- **Text overlays**: any number of texts, each with its own content, size, solid
  color **or** image-mask fill, drop shadow, glow. Drag on the canvas to place,
  edit or delete from the side panel.
- **Built-in help** modal with a step-by-step walkthrough.
- **Trilingual UI** — Hungarian (default), English, German — switchable from the
  top bar, persisted in `localStorage`.
- **Branding-ready** — drop in your logo (`static/logo.png`), favicon
  (`static/favicon.png`), and exe icon (`icon.ico`) and rebuild.

---

## Quick start (run from source)

```bash
pip install -r requirements.txt
python app.py
```

A browser tab opens automatically at `http://127.0.0.1:<auto-port>/`. Default
tries 5173 and falls back to the next free port.

### Build a single-file `.exe`

```bash
build.bat
```

Output: `dist\number-mask-editor.exe` (≈ 64 MB). Bundles the static assets, the
optional `fonts/` folder, and your `icon.ico` if present. Console window stays
open while the server runs.

---

## Workflow

The left sidebar guides you in numbered steps; the help button (`?`) in the
top bar opens the same walkthrough at any time.

| # | Step | Where |
|---|---|---|
| 1 | **Render mask** — type the number, set canvas size + padding, click *Render mask* | Left panel 1 |
| 2 | **Cut** — pick the *Draw cut* tool, click-drag lines across the number | Left panel 2 + canvas |
| 3 | **Compute regions** — slices the mask into colored regions via connected components | Left panel 2 |
| 4 | **Upload images** — drag-drop into the *Images* tab on the right (or via the modal) | Right sidebar |
| 5 | **Fill regions** — switch to *Select* tool, click a region, pick an image, drag/scale, *Apply* | Modal |
| 6 | **Style** *(optional)* — background, drop shadow, glow on the number silhouette | Left panel 3 |
| 7 | **Texts** *(optional)* — add labels, dates, names; per-text effects, drag on canvas | Left panel 4 |
| 8 | **Export** — full-resolution RGBA PNG download | Top-right button |

### Useful tricks

- `Ctrl+Z` undoes the last cut line, `Del` deletes the selected line or text.
- `V` / `L` toggle the Select / Draw tools.
- `Ctrl+click` (or `Shift+click`) on regions to multi-select; the action bar
  exposes *Fill with one image* — that single picture covers all of them with a
  shared transform so it looks continuous.
- `Ctrl+A` selects every region.
- In the region-fill modal, plain `scroll` zooms the image,
  `Ctrl + scroll` zooms the **viewport** (how much of the region you see).
- An image can be the background AND the fill for multiple regions AND a text mask
  simultaneously — uploaded images are first-class library assets.

---

## Project structure

```
number-image-mask/
├── app.py                 Flask server (text + image rendering, compositing, endpoints)
├── build.spec             PyInstaller spec (bundles static/ and icon.ico)
├── build.bat              Convenience build script
├── requirements.txt
├── icon.ico               Windows exe icon (replace with your own)
├── static/
│   ├── index.html         UI structure (data-i18n driven)
│   ├── app.js             All client-side logic
│   ├── i18n.js            HU / EN / DE translations + runtime
│   ├── style.css          Dark theme (palette derived from the Larix brand)
│   ├── logo.png           Top-bar logo
│   ├── favicon.png
│   └── apple-touch-icon.png
├── docs/
│   ├── editor.png         Screenshot used in this README
│   └── example-2026.png   Example export used in this README
├── LICENSE
└── README.md
```

---

## Tech stack

- **Backend**: Python 3.10+, [Flask](https://flask.palletsprojects.com),
  [Pillow](https://python-pillow.org), [NumPy](https://numpy.org),
  [OpenCV](https://opencv.org) (connected components + line rasterization).
- **Frontend**: plain HTML / CSS / vanilla JS — no build step. Canvas API for
  drawing, fetch + JSON for the API, inline SVG icons.
- **Packaging**: [PyInstaller](https://pyinstaller.org) one-file mode.

The whole frontend is roughly one HTML + one JS + one CSS file plus the i18n
table; no framework, no bundler. The backend renders everything at full
resolution server-side (Pillow + NumPy + OpenCV) and returns PNGs.

---

## Customization

| Replace this file | And you get |
|---|---|
| `static/logo.png` | Custom top-bar logo (≤ 40 px tall is ideal) |
| `static/favicon.png` | Custom browser-tab icon |
| `static/apple-touch-icon.png` | Custom home-screen icon (180 × 180) |
| `icon.ico` | Custom exe icon (multi-size `.ico`) |
| `fonts/default.ttf` (optional) | Custom font used for both the number and the texts |

To generate an `icon.ico` from a square PNG:

```bash
python -c "from PIL import Image; Image.open('logo-square.png').save('icon.ico', sizes=[(16,16),(32,32),(48,48),(64,64),(128,128),(256,256)])"
```

The dark palette can be swapped by editing the `--accent`, `--bg-*`, and
`--fg-*` CSS variables at the top of `static/style.css`.

---

## License

The application code in this repository is licensed under the MIT License.
See [`LICENSE`](LICENSE) for the full text.

The bundled placeholder graphics (`static/logo.png`, `static/favicon.png`,
`icon.ico`, `static/apple-touch-icon.png`) are not covered by that license —
they represent the project owner's brand identity and should be replaced
when forking. Drop your own marks in those paths and you're set.
