"""Number-mask image editor — Flask app served on localhost.

Workflow:
  1. Render a number as a binary mask filling a configurable canvas.
  2. User draws cutting lines on the mask, slicing it into regions.
  3. Each region gets an uploaded image with adjustable position / scale.
  4. Export composites all assigned images, masked by the regions.
"""
from __future__ import annotations

import io
import os
import socket
import sys
import threading
import time
import uuid
import webbrowser
from typing import Optional

import cv2
import numpy as np
from flask import Flask, abort, jsonify, request, send_file, send_from_directory
from PIL import Image, ImageDraw, ImageFilter, ImageFont


# ---------------------------------------------------------------------------
# Paths (PyInstaller-aware)
# ---------------------------------------------------------------------------
def resource_path(rel: str) -> str:
    base = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))
    return os.path.join(base, rel)


STATIC_DIR = resource_path("static")
FONTS_DIR = resource_path("fonts")


def find_default_font() -> Optional[str]:
    candidates = [
        os.path.join(FONTS_DIR, "default.ttf"),
        r"C:\Windows\Fonts\arialbd.ttf",
        r"C:\Windows\Fonts\arial.ttf",
        r"C:\Windows\Fonts\segoeuib.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/Library/Fonts/Arial Bold.ttf",
    ]
    for p in candidates:
        if os.path.isfile(p):
            return p
    return None


# ---------------------------------------------------------------------------
# In-memory project state
# ---------------------------------------------------------------------------
class ProjectState:
    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.width = 3840
        self.height = 2160
        self.padding = 120
        self.number = ""
        self.font_path: Optional[str] = find_default_font()
        self.mask: Optional[np.ndarray] = None          # uint8 HxW (0 / 255)
        self.label_map: Optional[np.ndarray] = None     # int32 HxW (0 = background)
        self.regions: dict[int, dict] = {}              # id -> {bbox, area, color}
        self.lines: list[dict] = []                     # [{x1,y1,x2,y2,width}]
        self.images: dict[str, Image.Image] = {}        # image_id -> PIL.Image RGBA
        self.image_names: dict[str, str] = {}           # image_id -> original filename
        self.assignments: dict[int, dict] = {}          # region_id -> {image_id, offset_x, offset_y, scale}

        # Background
        self.bg_color: Optional[list[int]] = None       # [r,g,b,a] or None
        self.bg_image_id: Optional[str] = None
        self.bg_mode: str = "cover"                     # cover|contain|stretch

        # Effects applied to the number silhouette
        self.effects: dict = {
            "drop_shadow": {
                "enabled": False,
                "offset_x": 30, "offset_y": 30,
                "blur": 40, "color": [0, 0, 0], "opacity": 0.6,
            },
            "glow": {
                "enabled": False,
                "offset_x": 0, "offset_y": 0,
                "blur": 60, "color": [255, 255, 255], "opacity": 0.55,
            },
        }

        # Text overlays — list of {id, content, x, y, size, color, image_mask_id, shadow, glow}
        # x, y are full-resolution canvas coords (center anchor).
        self.texts: list[dict] = []

        # Composite cache (full-res RGBA Image). Bumped on every state change.
        self._cache: Optional[Image.Image] = None
        self._cache_version: int = -1
        self._state_version: int = 0

    def invalidate(self) -> None:
        self._state_version += 1


STATE = ProjectState()


# ---------------------------------------------------------------------------
# Image / mask helpers
# ---------------------------------------------------------------------------
def render_number_mask(number: str, width: int, height: int, padding: int, font_path: Optional[str]) -> np.ndarray:
    """Render `number` centered on a (width x height) canvas, sized to fit (W-2p, H-2p).

    Returns a uint8 HxW array (255 inside the digit shapes, 0 outside).
    """
    if not font_path:
        raise RuntimeError("No usable TTF font found on this system.")
    if not number:
        return np.zeros((height, width), dtype=np.uint8)

    target_w = max(1, width - 2 * padding)
    target_h = max(1, height - 2 * padding)

    # Binary-search the largest font size that still fits the target box.
    lo, hi = 8, max(height, width) * 2
    best = lo
    while lo <= hi:
        mid = (lo + hi) // 2
        font = ImageFont.truetype(font_path, mid)
        bbox = font.getbbox(number)
        w = bbox[2] - bbox[0]
        h = bbox[3] - bbox[1]
        if w <= target_w and h <= target_h:
            best = mid
            lo = mid + 1
        else:
            hi = mid - 1

    font = ImageFont.truetype(font_path, best)
    img = Image.new("L", (width, height), 0)
    draw = ImageDraw.Draw(img)
    bbox = font.getbbox(number)
    text_w = bbox[2] - bbox[0]
    text_h = bbox[3] - bbox[1]
    x = (width - text_w) // 2 - bbox[0]
    y = (height - text_h) // 2 - bbox[1]
    draw.text((x, y), number, fill=255, font=font)

    arr = np.array(img, dtype=np.uint8)
    arr = (arr > 127).astype(np.uint8) * 255
    return arr


def deterministic_color(idx: int) -> tuple[int, int, int]:
    """Return a distinct RGB color for region index idx (1-based)."""
    # Spread hues with golden-ratio rotation for good visual separation.
    h = (idx * 0.61803398875) % 1.0
    s, v = 0.7, 0.95
    i = int(h * 6)
    f = h * 6 - i
    p = v * (1 - s)
    q = v * (1 - f * s)
    t = v * (1 - (1 - f) * s)
    i %= 6
    r, g, b = [
        (v, t, p), (q, v, p), (p, v, t),
        (p, q, v), (t, p, v), (v, p, q),
    ][i]
    return int(r * 255), int(g * 255), int(b * 255)


def downscaled_png(arr: np.ndarray, max_dim: int) -> bytes:
    img = Image.fromarray(arr)
    img.thumbnail((max_dim, max_dim), Image.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def compute_label_map_locked(lines: list[dict]) -> tuple[np.ndarray, dict[int, dict]]:
    """Apply cutting lines to the current mask, then label connected components."""
    assert STATE.mask is not None
    work = STATE.mask.copy()
    for line in lines:
        x1, y1 = int(line["x1"]), int(line["y1"])
        x2, y2 = int(line["x2"]), int(line["y2"])
        w = max(1, int(line.get("width", 8)))
        cv2.line(work, (x1, y1), (x2, y2), 0, w, cv2.LINE_8)

    binary = (work > 127).astype(np.uint8)
    num_labels, labels, stats, _ = cv2.connectedComponentsWithStats(binary, connectivity=8)

    regions: dict[int, dict] = {}
    new_labels = np.zeros_like(labels, dtype=np.int32)
    min_area = max(20, (STATE.width * STATE.height) // 200_000)
    next_id = 1
    for lab in range(1, num_labels):
        x, y, w_, h_, area = stats[lab]
        if area < min_area:
            continue
        regions[next_id] = {
            "bbox": [int(x), int(y), int(w_), int(h_)],
            "area": int(area),
            "color": list(deterministic_color(next_id)),
        }
        new_labels[labels == lab] = next_id
        next_id += 1
    return new_labels, regions


def render_regions_overlay(label_map: np.ndarray, regions: dict[int, dict]) -> Image.Image:
    """Render a colored RGBA overlay where each region has its own color."""
    h, w = label_map.shape
    out = np.zeros((h, w, 4), dtype=np.uint8)
    for rid, info in regions.items():
        mask = label_map == rid
        color = info["color"]
        out[mask] = [color[0], color[1], color[2], 200]
    return Image.fromarray(out, mode="RGBA")


def place_bg_image(img: Image.Image, canvas_size: tuple[int, int], mode: str) -> Image.Image:
    """Render `img` over a transparent canvas using cover/contain/stretch."""
    W, H = canvas_size
    iw, ih = img.size
    if iw == 0 or ih == 0:
        return Image.new("RGBA", (W, H), (0, 0, 0, 0))
    if mode == "stretch":
        scaled = img.resize((W, H), Image.LANCZOS)
    else:
        if mode == "contain":
            s = min(W / iw, H / ih)
        else:  # cover
            s = max(W / iw, H / ih)
        nw, nh = max(1, int(round(iw * s))), max(1, int(round(ih * s)))
        scaled = img.resize((nw, nh), Image.LANCZOS)
    if scaled.mode != "RGBA":
        scaled = scaled.convert("RGBA")
    out = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ox = (W - scaled.width) // 2
    oy = (H - scaled.height) // 2
    out.paste(scaled, (ox, oy), scaled)
    return out


def render_effect_layer(silhouette_alpha: Image.Image, params: dict, size: tuple[int, int]) -> Image.Image:
    """Render a drop-shadow / glow layer at full canvas size."""
    W, H = size
    if not params or not params.get("enabled"):
        return Image.new("RGBA", (W, H), (0, 0, 0, 0))
    color = params.get("color", [0, 0, 0])
    opacity = max(0.0, min(1.0, float(params.get("opacity", 0.6))))
    blur = max(0.0, float(params.get("blur", 0)))
    dx = int(params.get("offset_x", 0))
    dy = int(params.get("offset_y", 0))

    alpha = np.array(silhouette_alpha, dtype=np.uint8)
    if opacity < 1.0:
        alpha = (alpha.astype(np.float32) * opacity).astype(np.uint8)

    rgba = np.zeros((H, W, 4), dtype=np.uint8)
    rgba[..., 0] = int(color[0])
    rgba[..., 1] = int(color[1])
    rgba[..., 2] = int(color[2])
    rgba[..., 3] = alpha
    layer = Image.fromarray(rgba, "RGBA")
    if blur > 0:
        layer = layer.filter(ImageFilter.GaussianBlur(blur))
    if dx or dy:
        translated = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        translated.paste(layer, (dx, dy))
        layer = translated
    return layer


def text_bbox(item: dict, font_path: Optional[str]) -> list[float]:
    """Compute (x, y, w, h) bbox in canvas coords for a text item (center-anchored)."""
    cx = float(item.get("x", 0))
    cy = float(item.get("y", 0))
    content = (item.get("content") or "").strip()
    if not content or not font_path:
        return [cx, cy, 0.0, 0.0]
    size = max(8, int(item.get("size", 100)))
    try:
        font = ImageFont.truetype(font_path, size)
        b = font.getbbox(content)
        w = b[2] - b[0]
        h = b[3] - b[1]
        return [float(cx - w / 2), float(cy - h / 2), float(w), float(h)]
    except Exception:  # noqa: BLE001
        return [cx, cy, 0.0, 0.0]


def render_text_layer(item: dict, canvas_size: tuple[int, int],
                     images: dict, font_path: Optional[str]) -> Image.Image:
    """Render a single text item as an RGBA layer at canvas_size.

    Supports color fill OR image-mask fill, plus per-text shadow + glow effects.
    """
    W, H = canvas_size
    out = Image.new("RGBA", (W, H), (0, 0, 0, 0))

    content = (item.get("content") or "").strip()
    if not content or not font_path:
        return out

    size = max(8, int(item.get("size", 100)))
    try:
        font = ImageFont.truetype(font_path, size)
    except Exception:  # noqa: BLE001
        return out

    b = font.getbbox(content)
    text_w = b[2] - b[0]
    text_h = b[3] - b[1]
    cx = float(item.get("x", W / 2))
    cy = float(item.get("y", H / 2))
    text_x = cx - text_w / 2 - b[0]
    text_y = cy - text_h / 2 - b[1]

    # Render the text shape as an L-mode mask
    mask_layer = Image.new("L", (W, H), 0)
    ImageDraw.Draw(mask_layer).text((text_x, text_y), content, fill=255, font=font)
    text_mask_arr = np.array(mask_layer, dtype=np.uint8)

    # Build the fill: image-masked or solid color
    image_id = item.get("image_mask_id")
    if image_id and image_id in images:
        src = images[image_id]
        iw, ih = src.size
        if iw > 0 and ih > 0 and text_w > 0 and text_h > 0:
            scale = max(text_w / iw, text_h / ih)
            new_w = max(1, int(round(iw * scale)))
            new_h = max(1, int(round(ih * scale)))
            scaled = src.resize((new_w, new_h), Image.LANCZOS)
            if scaled.mode != "RGBA":
                scaled = scaled.convert("RGBA")
            fill_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
            pos_x = int(round(cx - new_w / 2))
            pos_y = int(round(cy - new_h / 2))
            fill_layer.paste(scaled, (pos_x, pos_y), scaled)
            r, g, b_, a = fill_layer.split()
            new_a = (np.array(a, dtype=np.uint16) * text_mask_arr.astype(np.uint16) // 255).astype(np.uint8)
            text_img = Image.merge("RGBA", (r, g, b_, Image.fromarray(new_a, "L")))
        else:
            text_img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    else:
        color = item.get("color", [255, 255, 255])
        rgba = np.zeros((H, W, 4), dtype=np.uint8)
        rgba[..., 0] = int(color[0])
        rgba[..., 1] = int(color[1])
        rgba[..., 2] = int(color[2])
        rgba[..., 3] = text_mask_arr
        text_img = Image.fromarray(rgba, "RGBA")

    # Effects (drop shadow + glow) rendered BELOW the text, then the text on top
    silhouette = Image.fromarray(text_mask_arr, "L")
    for eff_key in ("shadow", "glow"):
        eff = item.get(eff_key)
        if eff and eff.get("enabled"):
            out = Image.alpha_composite(out, render_effect_layer(silhouette, eff, (W, H)))
    out = Image.alpha_composite(out, text_img)
    return out


def make_default_text(content: str = "Szöveg", x: Optional[float] = None,
                      y: Optional[float] = None, size: int = 200) -> dict:
    if x is None:
        x = STATE.width / 2.0
    if y is None:
        y = STATE.height / 2.0
    return {
        "id": "t_" + uuid.uuid4().hex[:8],
        "content": str(content),
        "x": float(x),
        "y": float(y),
        "size": int(size),
        "color": [255, 255, 255],
        "image_mask_id": None,
        "shadow": {
            "enabled": False,
            "offset_x": 20, "offset_y": 20, "blur": 20,
            "color": [0, 0, 0], "opacity": 0.6,
        },
        "glow": {
            "enabled": False,
            "offset_x": 0, "offset_y": 0, "blur": 30,
            "color": [255, 255, 255], "opacity": 0.55,
        },
    }


def render_composite_full() -> Image.Image:
    """Render the full-resolution composite using current STATE. Caller holds STATE.lock."""
    W, H = STATE.width, STATE.height
    out = Image.new("RGBA", (W, H), (0, 0, 0, 0))

    # Background fill
    if STATE.bg_color:
        c = STATE.bg_color
        out = Image.new("RGBA", (W, H), (int(c[0]), int(c[1]), int(c[2]), int(c[3]) if len(c) > 3 else 255))
    if STATE.bg_image_id and STATE.bg_image_id in STATE.images:
        bg_layer = place_bg_image(STATE.images[STATE.bg_image_id], (W, H), STATE.bg_mode)
        out = Image.alpha_composite(out, bg_layer)

    if STATE.mask is None:
        return out

    silhouette = Image.fromarray(STATE.mask, "L")

    # Effects below the number
    for key in ("drop_shadow", "glow"):
        params = STATE.effects.get(key)
        if params and params.get("enabled"):
            out = Image.alpha_composite(out, render_effect_layer(silhouette, params, (W, H)))

    # Number fill layer
    number_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    if STATE.label_map is None:
        # No regions yet — show the mask itself in white
        rgba = np.zeros((H, W, 4), dtype=np.uint8)
        rgba[..., 0:3] = 255
        rgba[..., 3] = STATE.mask
        number_layer = Image.fromarray(rgba, "RGBA")
    else:
        for region_id, info in STATE.regions.items():
            region_mask = (STATE.label_map == region_id).astype(np.uint8) * 255
            assn = STATE.assignments.get(region_id)
            if assn:
                src = STATE.images.get(assn["image_id"])
                if src is None:
                    continue
                scale = max(0.01, float(assn["scale"]))
                new_size = (
                    max(1, int(round(src.width * scale))),
                    max(1, int(round(src.height * scale))),
                )
                scaled = src.resize(new_size, Image.LANCZOS)
                layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
                layer.paste(scaled, (int(round(assn["offset_x"])), int(round(assn["offset_y"]))), scaled)
                r, g, b, alpha = layer.split()
                new_alpha = Image.fromarray(
                    (np.array(alpha, dtype=np.uint16) * np.array(region_mask, dtype=np.uint16) // 255).astype(np.uint8),
                    mode="L",
                )
                layer = Image.merge("RGBA", (r, g, b, new_alpha))
                number_layer = Image.alpha_composite(number_layer, layer)
            else:
                # Unassigned: tint with region color so it's still visible & clickable
                color = info["color"]
                tint = np.zeros((H, W, 4), dtype=np.uint8)
                tint[region_mask > 0] = [int(color[0]), int(color[1]), int(color[2]), 150]
                number_layer = Image.alpha_composite(number_layer, Image.fromarray(tint, "RGBA"))

    out = Image.alpha_composite(out, number_layer)

    # Text overlays on top of everything
    for t in STATE.texts:
        out = Image.alpha_composite(out, render_text_layer(t, (W, H), STATE.images, STATE.font_path))

    return out


def get_composite_cached() -> Image.Image:
    """Return the cached full-res composite, rebuilding it if stale. Caller holds STATE.lock."""
    if STATE._cache is None or STATE._cache_version != STATE._state_version:
        STATE._cache = render_composite_full()
        STATE._cache_version = STATE._state_version
    return STATE._cache


def composite_default_transform(region_bbox: list[int], image_size: tuple[int, int],
                                  fill_ratio: float = 0.5) -> dict:
    """Default transform: image centered in the region, sized to occupy `fill_ratio`
    of the region's bounding box (so the whole image fits inside, scaled to that ratio).

    fill_ratio = 0.5 -> image fits inside 50% of the bbox (the new default)
    fill_ratio = 1.0 -> image fits exactly inside the bbox (contain)
    """
    x, y, w, h = region_bbox
    iw, ih = image_size
    if iw == 0 or ih == 0:
        return {"offset_x": x, "offset_y": y, "scale": 1.0}
    # Contain at fill_ratio: image fully visible inside (bbox * fill_ratio)
    scale = max(0.01, min(w / iw, h / ih) * fill_ratio)
    scaled_w = iw * scale
    scaled_h = ih * scale
    offset_x = x + (w - scaled_w) / 2.0
    offset_y = y + (h - scaled_h) / 2.0
    return {"offset_x": float(offset_x), "offset_y": float(offset_y), "scale": float(scale)}


def composite_cover_transform(region_bbox: list[int], image_size: tuple[int, int]) -> dict:
    """'Cover' transform: scale image so it covers the region bbox, centered.

    Kept for callers that want the old behavior (image fills the entire region, may overflow).
    """
    x, y, w, h = region_bbox
    iw, ih = image_size
    if iw == 0 or ih == 0:
        return {"offset_x": x, "offset_y": y, "scale": 1.0}
    scale = max(w / iw, h / ih)
    new_w, new_h = iw * scale, ih * scale
    offset_x = x + (w - new_w) / 2.0
    offset_y = y + (h - new_h) / 2.0
    return {"offset_x": float(offset_x), "offset_y": float(offset_y), "scale": float(scale)}


# ---------------------------------------------------------------------------
# Flask app
# ---------------------------------------------------------------------------
app = Flask(__name__, static_folder=STATIC_DIR, static_url_path="/static")
app.config["MAX_CONTENT_LENGTH"] = 64 * 1024 * 1024  # 64 MB uploads


@app.route("/")
def index():
    return send_from_directory(STATIC_DIR, "index.html")


@app.route("/api/state")
def api_state():
    with STATE.lock:
        return jsonify({
            "width": STATE.width,
            "height": STATE.height,
            "padding": STATE.padding,
            "number": STATE.number,
            "has_mask": STATE.mask is not None,
            "regions": [{"id": k, **v} for k, v in STATE.regions.items()],
            "lines": STATE.lines,
            "images": [
                {"id": iid, "name": STATE.image_names.get(iid, "image"),
                 "width": img.width, "height": img.height}
                for iid, img in STATE.images.items()
            ],
            "assignments": [{"region_id": rid, **a} for rid, a in STATE.assignments.items()],
            "font_loaded": STATE.font_path is not None,
            "background": {
                "color": STATE.bg_color,
                "image_id": STATE.bg_image_id,
                "mode": STATE.bg_mode,
            },
            "effects": STATE.effects,
            "texts": [{**t, "bbox": text_bbox(t, STATE.font_path)} for t in STATE.texts],
            "state_version": STATE._state_version,
        })


@app.route("/api/render-mask", methods=["POST"])
def api_render_mask():
    data = request.get_json(force=True)
    number = str(data.get("number", "")).strip()
    width = int(data.get("width", 3840))
    height = int(data.get("height", 2160))
    padding = int(data.get("padding", 120))
    width = max(64, min(8000, width))
    height = max(64, min(8000, height))
    padding = max(0, min(min(width, height) // 2 - 1, padding))

    with STATE.lock:
        STATE.width = width
        STATE.height = height
        STATE.padding = padding
        STATE.number = number
        STATE.mask = render_number_mask(number, width, height, padding, STATE.font_path)
        STATE.label_map = None
        STATE.regions = {}
        STATE.assignments = {}
        STATE.lines = []
        STATE.invalidate()
    return jsonify({"ok": True, "width": width, "height": height})


@app.route("/api/mask-preview")
def api_mask_preview():
    max_dim = int(request.args.get("max_dim", 1600))
    with STATE.lock:
        if STATE.mask is None:
            abort(404)
        png = downscaled_png(STATE.mask, max_dim)
    return send_file(io.BytesIO(png), mimetype="image/png")


@app.route("/api/compute-regions", methods=["POST"])
def api_compute_regions():
    data = request.get_json(force=True)
    lines = data.get("lines", [])
    with STATE.lock:
        if STATE.mask is None:
            return jsonify({"error": "No mask. Render the number first."}), 400
        STATE.lines = lines
        label_map, regions = compute_label_map_locked(lines)
        STATE.label_map = label_map
        STATE.regions = regions
        # Drop assignments whose regions disappeared
        STATE.assignments = {rid: a for rid, a in STATE.assignments.items() if rid in regions}
        STATE.invalidate()
    return jsonify({"regions": [{"id": k, **v} for k, v in regions.items()]})


@app.route("/api/regions-preview")
def api_regions_preview():
    max_dim = int(request.args.get("max_dim", 1600))
    with STATE.lock:
        if STATE.label_map is None:
            abort(404)
        overlay = render_regions_overlay(STATE.label_map, STATE.regions)
    overlay.thumbnail((max_dim, max_dim), Image.NEAREST)
    buf = io.BytesIO()
    overlay.save(buf, format="PNG")
    buf.seek(0)
    return send_file(buf, mimetype="image/png")


@app.route("/api/pick-region", methods=["POST"])
def api_pick_region():
    data = request.get_json(force=True)
    x = int(data.get("x", -1))
    y = int(data.get("y", -1))
    with STATE.lock:
        if STATE.label_map is None:
            return jsonify({"region_id": 0})
        if 0 <= x < STATE.width and 0 <= y < STATE.height:
            rid = int(STATE.label_map[y, x])
            return jsonify({"region_id": rid})
    return jsonify({"region_id": 0})


@app.route("/api/upload-image", methods=["POST"])
def api_upload_image():
    if "file" not in request.files:
        return jsonify({"error": "No file"}), 400
    f = request.files["file"]
    try:
        img = Image.open(f.stream).convert("RGBA")
    except Exception as e:  # noqa: BLE001
        return jsonify({"error": f"Bad image: {e}"}), 400
    image_id = uuid.uuid4().hex
    with STATE.lock:
        STATE.images[image_id] = img
        STATE.image_names[image_id] = f.filename or "image"
        STATE.invalidate()
    return jsonify({
        "image_id": image_id,
        "name": f.filename or "image",
        "width": img.width,
        "height": img.height,
    })


@app.route("/api/image/<image_id>")
def api_image(image_id):
    with STATE.lock:
        img = STATE.images.get(image_id)
    if img is None:
        abort(404)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    buf.seek(0)
    return send_file(buf, mimetype="image/png")


@app.route("/api/region-mask/<int:region_id>")
def api_region_mask(region_id):
    """Return a PNG (alpha = mask) of just this region, full-canvas sized but downscaled."""
    max_dim = int(request.args.get("max_dim", 1200))
    with STATE.lock:
        if STATE.label_map is None or region_id not in STATE.regions:
            abort(404)
        mask = (STATE.label_map == region_id).astype(np.uint8) * 255
        h, w = mask.shape
        rgba = np.zeros((h, w, 4), dtype=np.uint8)
        rgba[..., 0:3] = 255
        rgba[..., 3] = mask
    img = Image.fromarray(rgba, mode="RGBA")
    img.thumbnail((max_dim, max_dim), Image.NEAREST)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    buf.seek(0)
    return send_file(buf, mimetype="image/png")


@app.route("/api/default-transform/<int:region_id>")
def api_default_transform(region_id):
    image_id = request.args.get("image_id", "")
    mode = request.args.get("mode", "centered")  # "centered" (default) | "cover"
    try:
        fill = float(request.args.get("fill", "0.5"))
    except ValueError:
        fill = 0.5
    fill = max(0.05, min(2.0, fill))
    with STATE.lock:
        if region_id not in STATE.regions:
            return jsonify({"error": "no region"}), 404
        img = STATE.images.get(image_id)
        if img is None:
            return jsonify({"error": "no image"}), 404
        bbox = STATE.regions[region_id]["bbox"]
        if mode == "cover":
            t = composite_cover_transform(bbox, img.size)
        else:
            t = composite_default_transform(bbox, img.size, fill_ratio=fill)
    return jsonify(t)


@app.route("/api/assign-region", methods=["POST"])
def api_assign_region():
    data = request.get_json(force=True)
    region_id = int(data.get("region_id", 0))
    image_id = data.get("image_id")
    with STATE.lock:
        if region_id not in STATE.regions:
            return jsonify({"error": "region not found"}), 404
        if not image_id or image_id not in STATE.images:
            return jsonify({"error": "image not found"}), 404
        STATE.assignments[region_id] = {
            "image_id": image_id,
            "offset_x": float(data.get("offset_x", 0)),
            "offset_y": float(data.get("offset_y", 0)),
            "scale": float(data.get("scale", 1.0)),
        }
        STATE.invalidate()
    return jsonify({"ok": True})


@app.route("/api/unassign-region", methods=["POST"])
def api_unassign_region():
    data = request.get_json(force=True)
    region_id = int(data.get("region_id", 0))
    with STATE.lock:
        STATE.assignments.pop(region_id, None)
        STATE.invalidate()
    return jsonify({"ok": True})


# ---------------------------------------------------------------------------
# Background + effects + composite preview
# ---------------------------------------------------------------------------
@app.route("/api/set-background", methods=["POST"])
def api_set_background():
    data = request.get_json(force=True) or {}
    with STATE.lock:
        if "color" in data:
            c = data.get("color")
            if c is None:
                STATE.bg_color = None
            else:
                STATE.bg_color = [
                    int(clamp_int(c[0], 0, 255)),
                    int(clamp_int(c[1], 0, 255)),
                    int(clamp_int(c[2], 0, 255)),
                    int(clamp_int(c[3] if len(c) > 3 else 255, 0, 255)),
                ]
        if "image_id" in data:
            iid = data.get("image_id")
            STATE.bg_image_id = iid if (iid and iid in STATE.images) else None
        if "mode" in data:
            m = str(data.get("mode") or "cover").lower()
            STATE.bg_mode = m if m in ("cover", "contain", "stretch") else "cover"
        STATE.invalidate()
    return jsonify({"ok": True})


@app.route("/api/set-effects", methods=["POST"])
def api_set_effects():
    data = request.get_json(force=True) or {}
    with STATE.lock:
        for key in ("drop_shadow", "glow"):
            if key in data and isinstance(data[key], dict):
                cur = STATE.effects.get(key, {})
                in_p = data[key]
                cur["enabled"] = bool(in_p.get("enabled", cur.get("enabled", False)))
                cur["offset_x"] = int(in_p.get("offset_x", cur.get("offset_x", 0)))
                cur["offset_y"] = int(in_p.get("offset_y", cur.get("offset_y", 0)))
                cur["blur"] = max(0, float(in_p.get("blur", cur.get("blur", 0))))
                cur["opacity"] = max(0.0, min(1.0, float(in_p.get("opacity", cur.get("opacity", 0.6)))))
                col = in_p.get("color", cur.get("color", [0, 0, 0]))
                cur["color"] = [int(clamp_int(col[0], 0, 255)),
                                int(clamp_int(col[1], 0, 255)),
                                int(clamp_int(col[2], 0, 255))]
                STATE.effects[key] = cur
        STATE.invalidate()
    return jsonify({"ok": True, "effects": STATE.effects})


# ---------------------------------------------------------------------------
# Text overlays
# ---------------------------------------------------------------------------
def _merge_text_effect(cur: dict, incoming: dict) -> dict:
    """Merge incoming effect params into cur, clamping values."""
    if not isinstance(incoming, dict):
        return cur
    if "enabled" in incoming:
        cur["enabled"] = bool(incoming["enabled"])
    if "offset_x" in incoming:
        cur["offset_x"] = int(incoming["offset_x"])
    if "offset_y" in incoming:
        cur["offset_y"] = int(incoming["offset_y"])
    if "blur" in incoming:
        cur["blur"] = max(0.0, float(incoming["blur"]))
    if "opacity" in incoming:
        cur["opacity"] = max(0.0, min(1.0, float(incoming["opacity"])))
    if "color" in incoming:
        col = incoming["color"]
        cur["color"] = [int(clamp_int(col[0], 0, 255)),
                        int(clamp_int(col[1], 0, 255)),
                        int(clamp_int(col[2], 0, 255))]
    return cur


@app.route("/api/text-add", methods=["POST"])
def api_text_add():
    data = request.get_json(force=True) or {}
    with STATE.lock:
        item = make_default_text(
            content=str(data.get("content") or "Szöveg"),
            x=data.get("x"),
            y=data.get("y"),
            size=int(data.get("size", 200)),
        )
        STATE.texts.append(item)
        STATE.invalidate()
        return jsonify({"ok": True, "text": {**item, "bbox": text_bbox(item, STATE.font_path)}})


@app.route("/api/text-update", methods=["POST"])
def api_text_update():
    data = request.get_json(force=True) or {}
    tid = str(data.get("id") or "")
    with STATE.lock:
        target = next((t for t in STATE.texts if t["id"] == tid), None)
        if target is None:
            return jsonify({"error": "text not found"}), 404
        if "content" in data:
            target["content"] = str(data["content"])
        if "x" in data:
            target["x"] = float(data["x"])
        if "y" in data:
            target["y"] = float(data["y"])
        if "size" in data:
            target["size"] = max(8, int(data["size"]))
        if "color" in data:
            col = data["color"]
            target["color"] = [int(clamp_int(col[0], 0, 255)),
                               int(clamp_int(col[1], 0, 255)),
                               int(clamp_int(col[2], 0, 255))]
        if "image_mask_id" in data:
            iid = data["image_mask_id"]
            target["image_mask_id"] = iid if (iid and iid in STATE.images) else None
        if "shadow" in data and isinstance(data["shadow"], dict):
            target["shadow"] = _merge_text_effect(target.get("shadow", {}), data["shadow"])
        if "glow" in data and isinstance(data["glow"], dict):
            target["glow"] = _merge_text_effect(target.get("glow", {}), data["glow"])
        STATE.invalidate()
        return jsonify({"ok": True, "text": {**target, "bbox": text_bbox(target, STATE.font_path)}})


@app.route("/api/text-delete", methods=["POST"])
def api_text_delete():
    data = request.get_json(force=True) or {}
    tid = str(data.get("id") or "")
    with STATE.lock:
        before = len(STATE.texts)
        STATE.texts = [t for t in STATE.texts if t["id"] != tid]
        if len(STATE.texts) != before:
            STATE.invalidate()
        return jsonify({"ok": True})


@app.route("/api/composite-preview")
def api_composite_preview():
    max_dim = int(request.args.get("max_dim", 1600))
    with STATE.lock:
        if STATE.mask is None and not STATE.bg_color and not STATE.bg_image_id:
            abort(404)
        composite = get_composite_cached().copy()
    if max_dim and (composite.width > max_dim or composite.height > max_dim):
        composite.thumbnail((max_dim, max_dim), Image.LANCZOS)
    buf = io.BytesIO()
    composite.save(buf, format="PNG")
    buf.seek(0)
    return send_file(buf, mimetype="image/png")


def clamp_int(v, lo, hi):
    try:
        v = int(v)
    except (TypeError, ValueError):
        v = lo
    return max(lo, min(hi, v))


@app.route("/api/export")
def api_export():
    """Final image: background + effects + regions filled with assigned images.

    The 'transparent' query flag controls whether surrounds stay transparent
    (when no background color/image is set) or get a white fill.
    """
    keep_outside_transparent = request.args.get("transparent", "1") == "1"
    with STATE.lock:
        if STATE.mask is None:
            return jsonify({"error": "Render a mask first."}), 400
        # Final export always renders unassigned regions as TRANSPARENT (not tinted),
        # so we render a one-off composite with assignments only.
        composite = render_export_composite()
        if not keep_outside_transparent and not STATE.bg_color and not STATE.bg_image_id:
            bg = Image.new("RGBA", composite.size, (255, 255, 255, 255))
            composite = Image.alpha_composite(bg, composite)
        number = STATE.number or "output"
    buf = io.BytesIO()
    composite.save(buf, format="PNG")
    buf.seek(0)
    return send_file(
        buf,
        mimetype="image/png",
        as_attachment=True,
        download_name=f"number-mask-{number}.png",
    )


def render_export_composite() -> Image.Image:
    """Like render_composite_full but unassigned regions stay transparent."""
    W, H = STATE.width, STATE.height
    out = Image.new("RGBA", (W, H), (0, 0, 0, 0))

    if STATE.bg_color:
        c = STATE.bg_color
        out = Image.new("RGBA", (W, H), (int(c[0]), int(c[1]), int(c[2]),
                                         int(c[3]) if len(c) > 3 else 255))
    if STATE.bg_image_id and STATE.bg_image_id in STATE.images:
        bg_layer = place_bg_image(STATE.images[STATE.bg_image_id], (W, H), STATE.bg_mode)
        out = Image.alpha_composite(out, bg_layer)

    if STATE.mask is not None:
        silhouette = Image.fromarray(STATE.mask, "L")
        for key in ("drop_shadow", "glow"):
            params = STATE.effects.get(key)
            if params and params.get("enabled"):
                out = Image.alpha_composite(
                    out, render_effect_layer(silhouette, params, (W, H)))

    if STATE.label_map is not None:
        number_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        for region_id in STATE.regions:
            assn = STATE.assignments.get(region_id)
            if not assn:
                continue
            src = STATE.images.get(assn["image_id"])
            if src is None:
                continue
            scale = max(0.01, float(assn["scale"]))
            new_size = (max(1, int(round(src.width * scale))),
                        max(1, int(round(src.height * scale))))
            scaled = src.resize(new_size, Image.LANCZOS)
            layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
            layer.paste(scaled,
                        (int(round(assn["offset_x"])), int(round(assn["offset_y"]))),
                        scaled)
            region_mask = (STATE.label_map == region_id).astype(np.uint8) * 255
            r, g, b, alpha = layer.split()
            new_alpha = Image.fromarray(
                (np.array(alpha, dtype=np.uint16) * np.array(region_mask, dtype=np.uint16) // 255).astype(np.uint8),
                mode="L",
            )
            layer = Image.merge("RGBA", (r, g, b, new_alpha))
            number_layer = Image.alpha_composite(number_layer, layer)
        out = Image.alpha_composite(out, number_layer)

    # Text overlays on top of everything (same as preview)
    for t in STATE.texts:
        out = Image.alpha_composite(out, render_text_layer(t, (W, H), STATE.images, STATE.font_path))
    return out


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------
def pick_free_port(preferred: int = 5173) -> int:
    for port in (preferred, 5174, 5175, 7321, 7777, 8088, 8765):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
    # OS-assigned fallback
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def open_browser_when_ready(url: str) -> None:
    def _go():
        time.sleep(1.0)
        try:
            webbrowser.open(url)
        except Exception:  # noqa: BLE001
            pass
    threading.Thread(target=_go, daemon=True).start()


def main() -> None:
    port = pick_free_port()
    url = f"http://127.0.0.1:{port}/"
    print(f"\n=== Number Mask Image Editor ===")
    print(f"Open: {url}")
    print(f"(Ctrl+C in this window to stop)\n")
    open_browser_when_ready(url)
    # Use Flask's built-in server; threaded for concurrent asset/preview fetches.
    app.run(host="127.0.0.1", port=port, threaded=True, debug=False, use_reloader=False)


if __name__ == "__main__":
    main()
