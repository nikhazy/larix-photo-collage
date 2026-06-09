/* =========================================================================
   Number Mask Image Editor — frontend logic
   ========================================================================= */
"use strict";

const $ = (id) => document.getElementById(id);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
// Short alias for the i18n runtime exposed by static/i18n.js
const t = (key, params) => (window.i18n ? window.i18n.t(key, params) : key);

// ---------------------------------------------------------------------------
// App state
// ---------------------------------------------------------------------------
const state = {
  width: 3840,
  height: 2160,
  hasMask: false,
  lines: [],            // {x1,y1,x2,y2,width} in full-resolution canvas coords
  regions: [],          // [{id, bbox, area, color}]
  regionById: {},
  images: [],           // [{id,name,width,height,_local?,_uploading?}]
  assignments: {},      // region_id -> {image_id, offset_x, offset_y, scale}
  tool: "draw",
  lineWidth: 14,
  display: { scale: 1, w: 0, h: 0 },
  drawing: null,
  selectedLineIndex: null,    // index in state.lines that's currently selected for editing
  dragHandle: null,           // {lineIndex, endpoint: 'a' | 'b'} during endpoint drag
  linesVisible: true,         // toggleable: hide line rendering to peek at composite preview
  multiSelection: new Set(),  // region IDs currently multi-selected for batch fill
  // Texts
  texts: [],                  // [{id, content, x, y, size, color, image_mask_id, shadow, glow, bbox}]
  selectedTextId: null,       // id of the text shown in the canvas overlay + sidebar editor
  textDrag: null,             // {id, startX, startY, origX, origY} during canvas drag
  bgImg: null,          // HTMLImageElement — composite preview
  hoverRegionId: null,
  regionMaskCache: new Map(),
  // Style
  background: { color: null, image_id: null, mode: "cover" },
  effects: {
    drop_shadow: { enabled: false, offset_x: 30, offset_y: 30, blur: 40, color: [0,0,0], opacity: 0.6 },
    glow:        { enabled: false, offset_x: 0,  offset_y: 0,  blur: 60, color: [255,255,255], opacity: 0.55 },
  },
  previewBust: 0,         // monotonic id for cache-busting the composite preview
  previewTimer: null,     // debounce timer
};

const bgCanvas = $("bgCanvas");
const overlayCanvas = $("overlayCanvas");
const drawCanvas = $("drawCanvas");
const hoverCanvas = $("hoverCanvas");

// ---------------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------------
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

// --- Global busy / progress indicator ---
let _busyCount = 0;
function setBusy(delta) {
  _busyCount = Math.max(0, _busyCount + delta);
  const el = document.getElementById("progressBar");
  if (el) el.classList.toggle("active", _busyCount > 0);
}
async function withBusy(fn) {
  setBusy(+1);
  try { return await fn(); }
  finally { setBusy(-1); }
}

// --- Canvas "Rendering preview…" badge ---
let _renderBadgeCount = 0;
function setRenderBadge(delta) {
  _renderBadgeCount = Math.max(0, _renderBadgeCount + delta);
  const el = document.getElementById("renderBadge");
  if (el) el.classList.toggle("hidden", _renderBadgeCount === 0);
}

// --- Modal loading overlay ---
let _modalLoadingCount = 0;
function setModalLoading(delta, message) {
  _modalLoadingCount = Math.max(0, _modalLoadingCount + delta);
  const el = document.getElementById("modalLoading");
  const txt = document.getElementById("modalLoadingText");
  if (!el) return;
  if (message && txt) txt.textContent = message;
  el.classList.toggle("hidden", _modalLoadingCount === 0);
}

// --- Persistent toast (live message + spinner) for long-running flows ---
function persistentToast(message) {
  const el = document.createElement("div");
  el.className = "toast info persistent";
  el.innerHTML = `
    <svg class="icon spin" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 2 a6 6 0 0 1 6 6"/></svg>
    <span class="toast-msg"></span>
  `;
  el.querySelector(".toast-msg").textContent = message;
  document.getElementById("toastContainer").appendChild(el);
  let dismissed = false;
  return {
    update(msg) { if (!dismissed) el.querySelector(".toast-msg").textContent = msg; },
    dismiss() {
      if (dismissed) return;
      dismissed = true;
      el.classList.add("out");
      setTimeout(() => el.remove(), 250);
    },
  };
}

function toast(message, type = "info", duration = 3000) {
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  const icon = ({
    success: '<svg class="icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8 L7 12 L13 4"/></svg>',
    error:   '<svg class="icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="8" cy="8" r="6"/><path d="M5 5 L11 11 M11 5 L5 11"/></svg>',
    warning: '<svg class="icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 2 L14 13 L2 13 Z"/><path d="M8 6 v3"/><circle cx="8" cy="11.5" r="0.5" fill="currentColor"/></svg>',
    info:    '<svg class="icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="8" cy="8" r="6"/><path d="M8 7 v4"/><circle cx="8" cy="4.5" r="0.5" fill="currentColor"/></svg>',
  })[type] || "";
  el.innerHTML = icon + `<span>${message}</span>`;
  $("toastContainer").appendChild(el);
  setTimeout(() => {
    el.classList.add("out");
    setTimeout(() => el.remove(), 250);
  }, duration);
}

function setStatus(text) {
  const pill = $("status");
  if (!text) { pill.classList.add("hidden"); return; }
  pill.classList.remove("hidden");
  $("statusText").innerHTML = text;
}

function setButtonLoading(button, busy) {
  if (busy) {
    button.dataset.label = button.innerHTML;
    button.classList.add("is-loading");
    button.disabled = true;
    button.innerHTML = '<svg class="icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 2 a6 6 0 0 1 6 6"/></svg> ' + t("btn.loading");
  } else {
    button.classList.remove("is-loading");
    button.disabled = false;
    if (button.dataset.label) {
      button.innerHTML = button.dataset.label;
      delete button.dataset.label;
    }
  }
}

function loadImage(url) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = url;
  });
}

function clientToCanvas(evt, canvas) {
  const rect = canvas.getBoundingClientRect();
  const x = (evt.clientX - rect.left) / rect.width * canvas.width;
  const y = (evt.clientY - rect.top) / rect.height * canvas.height;
  return { x, y };
}
function displayToFull(p) {
  return { x: p.x / state.display.scale, y: p.y / state.display.scale };
}

// ---------------------------------------------------------------------------
// Workflow / step progress
// ---------------------------------------------------------------------------
function updateStepsUI() {
  const hasMask = state.hasMask;
  const hasRegions = state.regions.length > 0;
  const hasAssign = Object.keys(state.assignments).length > 0;
  const allFilled = hasRegions && state.regions.every(r => state.assignments[r.id]);

  // Steps
  const step = (id, status) => {
    const el = $(id);
    el.classList.remove("active", "done");
    if (status === "active") el.classList.add("active");
    else if (status === "done") el.classList.add("done");
  };
  step("step1", hasMask ? "done" : "active");
  step("step2", hasRegions ? "done" : (hasMask ? "active" : ""));
  step("step3", allFilled ? "done" : (hasRegions ? "active" : ""));
  step("step4", hasAssign ? "active" : "");

  // Panels mirror step state
  const panel = (id, status) => {
    const el = $(id);
    if (!el) return;
    el.classList.remove("active", "done");
    if (status === "active") el.classList.add("active");
    else if (status === "done") el.classList.add("done");
  };
  panel("panel1", hasMask ? "done" : "active");
  panel("panel2", hasRegions ? "done" : (hasMask ? "active" : ""));
  panel("panel3", hasRegions ? "active" : "");

  // Enable/disable controls
  $("btnComputeRegions").disabled = !hasMask;
  $("btnUndoLine").disabled = state.lines.length === 0;
  $("btnClearLines").disabled = state.lines.length === 0;
  $("btnExport").disabled = !hasAssign;

  // Stage visibility
  $("stage").classList.toggle("hidden", !hasMask);
  $("canvasEmpty").classList.toggle("hidden", hasMask);
  $("floatBar").classList.toggle("hidden", !hasMask);

  // Lines counter + editable list
  $("linesCount").textContent = t("panel.cut.lines_count", { n: state.lines.length });
  if (state.selectedLineIndex != null && state.selectedLineIndex >= state.lines.length) {
    state.selectedLineIndex = null;
  }
  renderLinesList();

  // Tab badges
  $("regionBadge").textContent = state.regions.length;
  $("imageBadge").textContent = state.images.length;

  // Region empty state
  $("regionsEmpty").classList.toggle("hidden", state.regions.length > 0);

  // Drop multi-selection of regions that no longer exist
  if (state.multiSelection.size) {
    const keep = new Set(state.regions.map(r => r.id));
    for (const id of [...state.multiSelection]) {
      if (!keep.has(id)) state.multiSelection.delete(id);
    }
  }
  updateMultiActionBar();

  // Texts
  const btnAdd = $("btnAddText");
  if (btnAdd) btnAdd.disabled = !state.hasMask;
}

// ---------------------------------------------------------------------------
// Canvas layout & rendering
// ---------------------------------------------------------------------------
function computeDisplayScale() {
  const area = $("canvasArea");
  const availW = area.clientWidth - 60;
  const availH = area.clientHeight - 100;
  if (!state.width || !state.height) return 1;
  return Math.min(availW / state.width, availH / state.height, 1);
}

function applyDisplayLayout() {
  const scale = computeDisplayScale();
  const dw = Math.max(1, Math.floor(state.width * scale));
  const dh = Math.max(1, Math.floor(state.height * scale));
  state.display = { scale, w: dw, h: dh };
  const stage = $("stage");
  stage.style.width = dw + "px";
  stage.style.height = dh + "px";
  for (const c of [bgCanvas, overlayCanvas, hoverCanvas, drawCanvas]) {
    c.width = dw;
    c.height = dh;
  }
  renderBackground();
  renderOverlay();
  renderHover();
  renderDrawing();
}

function renderBackground() {
  const ctx = bgCanvas.getContext("2d");
  ctx.clearRect(0, 0, bgCanvas.width, bgCanvas.height);
  if (state.bgImg) {
    ctx.drawImage(state.bgImg, 0, 0, bgCanvas.width, bgCanvas.height);
  }
}

function renderOverlay() {
  const ctx = overlayCanvas.getContext("2d");
  ctx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
  const s = state.display.scale;

  // Multi-selection outlines (gold dashed bbox around each selected region + union bbox)
  if (state.multiSelection.size > 0) {
    ctx.strokeStyle = "rgba(192, 152, 104, 0.85)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    for (const id of state.multiSelection) {
      const r = state.regionById[id];
      if (!r) continue;
      const [bx, by, bw, bh] = r.bbox;
      ctx.strokeRect(bx * s + 0.5, by * s + 0.5, bw * s, bh * s);
    }
    if (state.multiSelection.size >= 2) {
      const [ux, uy, uw, uh] = unionBbox([...state.multiSelection]);
      ctx.strokeStyle = "rgba(192, 152, 104, 0.55)";
      ctx.lineWidth = 1;
      ctx.setLineDash([10, 6]);
      ctx.strokeRect(ux * s + 0.5, uy * s + 0.5, uw * s, uh * s);
    }
    ctx.setLineDash([]);
  }

  // Assignment markers
  ctx.font = "600 12px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const r of state.regions) {
    if (!state.assignments[r.id]) continue;
    const [bx, by, bw, bh] = r.bbox;
    const cx = (bx + bw / 2) * s;
    const cy = (by + bh / 2) * s;
    ctx.fillStyle = "rgba(10, 18, 14, 0.85)";
    ctx.beginPath();
    ctx.arc(cx, cy, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(74, 222, 128, 0.9)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#4ade80";
    ctx.fillText("✓", cx, cy + 1);
  }

  // Selected-text overlay (gold dashed bbox + center grab handle on canvas)
  const selText = getSelectedText();
  if (selText && selText.bbox && selText.bbox[2] > 0) {
    const [bx, by, bw, bh] = selText.bbox;
    ctx.strokeStyle = "rgba(192, 152, 104, 0.9)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(bx * s + 0.5, by * s + 0.5, bw * s, bh * s);
    ctx.setLineDash([]);
    drawHandle(ctx, (bx + bw / 2) * s, (by + bh / 2) * s, !!state.textDrag);
  }
}

function renderHover() {
  const ctx = hoverCanvas.getContext("2d");
  ctx.clearRect(0, 0, hoverCanvas.width, hoverCanvas.height);
  if (!state.hoverRegionId) return;
  const img = state.regionMaskCache.get(state.hoverRegionId);
  if (!img) return;
  // Glow + tint
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = "#fbbf24";
  ctx.fillRect(0, 0, hoverCanvas.width, hoverCanvas.height);
  ctx.globalCompositeOperation = "destination-in";
  ctx.drawImage(img, 0, 0, hoverCanvas.width, hoverCanvas.height);
  ctx.restore();
}

function renderDrawing() {
  const ctx = drawCanvas.getContext("2d");
  ctx.clearRect(0, 0, drawCanvas.width, drawCanvas.height);
  const s = state.display.scale;
  ctx.lineCap = "round";
  // Skip committed lines + endpoint handles when the user has toggled visibility off.
  // (The in-progress drag below still draws so the user gets immediate feedback while drawing.)
  if (state.linesVisible) {
    state.lines.forEach((ln, idx) => {
      const sel = idx === state.selectedLineIndex;
      ctx.strokeStyle = sel ? "rgba(192, 152, 104, 0.95)" : "rgba(248, 113, 113, 0.85)";
      ctx.lineWidth = Math.max(1, ln.width * s);
      ctx.beginPath();
      ctx.moveTo(ln.x1 * s, ln.y1 * s);
      ctx.lineTo(ln.x2 * s, ln.y2 * s);
      ctx.stroke();
    });
  }
  if (state.drawing) {
    ctx.strokeStyle = "rgba(251, 191, 36, 0.95)";
    ctx.lineWidth = Math.max(1, state.drawing.width * s);
    ctx.beginPath();
    ctx.moveTo(state.drawing.x1 * s, state.drawing.y1 * s);
    ctx.lineTo(state.drawing.x2 * s, state.drawing.y2 * s);
    ctx.stroke();
  }
  if (state.linesVisible && state.selectedLineIndex != null) {
    const ln = state.lines[state.selectedLineIndex];
    if (ln) {
      drawHandle(ctx, ln.x1 * s, ln.y1 * s, state.dragHandle?.endpoint === "a");
      drawHandle(ctx, ln.x2 * s, ln.y2 * s, state.dragHandle?.endpoint === "b");
    }
  }
}

// ---------------------------------------------------------------------------
// Multi-region selection (Ctrl+click) and batch fill
// ---------------------------------------------------------------------------
function unionBbox(regionIds) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const id of regionIds) {
    const r = state.regionById[id];
    if (!r) continue;
    const [x, y, w, h] = r.bbox;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x + w > maxX) maxX = x + w;
    if (y + h > maxY) maxY = y + h;
  }
  if (!isFinite(minX)) return [0, 0, state.width, state.height];
  return [minX, minY, maxX - minX, maxY - minY];
}

// Client-side equivalent of backend composite_default_transform (centered, fill_ratio of bbox).
function computeDefaultTransformLocal(bbox, iw, ih, fillRatio = 0.5) {
  const [x, y, w, h] = bbox;
  if (!iw || !ih) return { offset_x: x, offset_y: y, scale: 1 };
  const scale = Math.max(0.01, Math.min(w / iw, h / ih) * fillRatio);
  const sw = iw * scale;
  const sh = ih * scale;
  return {
    offset_x: x + (w - sw) / 2,
    offset_y: y + (h - sh) / 2,
    scale,
  };
}

function toggleRegionInMulti(id) {
  if (state.multiSelection.has(id)) state.multiSelection.delete(id);
  else state.multiSelection.add(id);
  renderRegionList();
  renderOverlay();
  updateMultiActionBar();
}
function clearMultiSelection() {
  if (state.multiSelection.size === 0) return;
  state.multiSelection.clear();
  renderRegionList();
  renderOverlay();
  updateMultiActionBar();
}
function selectAllRegions() {
  state.multiSelection = new Set(state.regions.map(r => r.id));
  renderRegionList();
  renderOverlay();
  updateMultiActionBar();
}
function updateMultiActionBar() {
  const bar = $("multiActionBar");
  const count = state.multiSelection.size;
  if (count >= 2) {
    bar.classList.remove("hidden");
    $("multiCount").textContent = count;
  } else {
    bar.classList.add("hidden");
  }
  // Top bar (with "Select all") only when there are any regions
  const topBar = $("regionsTopBar");
  if (topBar) topBar.hidden = state.regions.length === 0;
}

function setLinesVisible(visible) {
  state.linesVisible = !!visible;
  const btn = $("btnToggleLines");
  if (btn) {
    btn.classList.toggle("hidden-state", !state.linesVisible);
    btn.title = state.linesVisible ? "Vonalak elrejtése" : "Vonalak megjelenítése";
    btn.setAttribute("aria-pressed", String(!state.linesVisible));
  }
  renderDrawing();
}

// ---------------------------------------------------------------------------
// Texts (overlay layer with per-text color/image-mask + shadow + glow + drag)
// ---------------------------------------------------------------------------
const _textTimers = new Map();   // text_id -> setTimeout handle (debounced server save)

function getSelectedText() {
  return state.selectedTextId ? state.texts.find(t => t.id === state.selectedTextId) : null;
}

function hitTextAt(displayX, displayY) {
  const s = state.display.scale;
  // Iterate last-to-first so topmost text wins
  for (let i = state.texts.length - 1; i >= 0; i--) {
    const t = state.texts[i];
    if (!t.bbox) continue;
    const [bx, by, bw, bh] = t.bbox;
    const pad = 10;
    if (displayX >= bx * s - pad && displayY >= by * s - pad &&
        displayX <= (bx + bw) * s + pad && displayY <= (by + bh) * s + pad) {
      return t.id;
    }
  }
  return null;
}

async function addTextApi(content = "Szöveg") {
  setBusy(+1);
  try {
    const res = await fetch("/api/text-add", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content }),
    });
    const data = await res.json();
    if (data.text) {
      state.texts.push(data.text);
      state.selectedTextId = data.text.id;
      renderTextList();
      renderOverlay();
      refreshPreview();
      updateStepsUI();
      toast(t("toast.text.added"), "success");
    }
  } catch (err) { toast(t("toast.text.add_failed"), "error"); }
  finally { setBusy(-1); }
}

function updateTextApi(id, patch, immediate = false) {
  // Apply locally first for instant UI feedback
  const t = state.texts.find(t => t.id === id);
  if (t) Object.assign(t, patch);

  const send = async () => {
    _textTimers.delete(id);
    setBusy(+1);
    try {
      const res = await fetch("/api/text-update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, ...patch }),
      });
      const data = await res.json();
      if (data.text) {
        const idx = state.texts.findIndex(t => t.id === id);
        if (idx >= 0) state.texts[idx] = data.text;
      }
      renderOverlay();
      refreshPreview();
    } catch (_) { /* ignore */ }
    finally { setBusy(-1); }
  };

  if (_textTimers.has(id)) clearTimeout(_textTimers.get(id));
  if (immediate) send();
  else _textTimers.set(id, setTimeout(send, 200));
}

async function deleteTextApi(id) {
  if (_textTimers.has(id)) { clearTimeout(_textTimers.get(id)); _textTimers.delete(id); }
  setBusy(+1);
  try {
    await fetch("/api/text-delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    state.texts = state.texts.filter(t => t.id !== id);
    if (state.selectedTextId === id) state.selectedTextId = null;
    renderTextList();
    renderOverlay();
    refreshPreview();
    updateStepsUI();
  } finally { setBusy(-1); }
}

function renderTextList() {
  const root = $("textList");
  const meta = $("textsMeta");
  const countEl = $("textsCount");
  if (!root) return;
  root.innerHTML = "";
  if (meta) meta.hidden = state.texts.length === 0;
  if (countEl) countEl.textContent = t("panel.texts.count", { n: state.texts.length });

  state.texts.forEach((t, idx) => {
    const sel = t.id === state.selectedTextId;
    const row = document.createElement("div");
    row.className = "text-row" + (sel ? " selected" : "");
    row.dataset.textId = t.id;
    const preview = (t.content || "").slice(0, 32) || "(üres)";
    const fillType = t.image_mask_id ? "image" : "color";

    // Build the image-mask dropdown options
    const imgOptions = ['<option value="">— nincs —</option>']
      .concat(state.images
        .filter(im => !im._uploading && !im._error)
        .map(im => `<option value="${im.id}" ${im.id === t.image_mask_id ? "selected" : ""}>${im.name} (${im.width}×${im.height})</option>`))
      .join("");

    const sh = t.shadow || {};
    const gl = t.glow || {};

    row.innerHTML = `
      <div class="text-row-main">
        <span class="text-idx">${idx + 1}</span>
        <span class="text-preview" title="${preview.replace(/"/g, '&quot;')}">${preview}</span>
        <span class="text-meta">${Math.round(t.size)}px</span>
        <button class="icon-btn text-del" title="Szöveg törlése" data-action="delete">
          <svg class="icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M3 4 H13"/><path d="M6 4 V2 H10 V4"/><path d="M5 4 L6 14 H10 L11 4"/>
          </svg>
        </button>
      </div>
      ${sel ? `
      <div class="text-row-editor">
        <label class="field-label">Tartalom</label>
        <textarea data-field="content" placeholder="Írj ide…">${(t.content || "").replace(/</g, "&lt;")}</textarea>

        <label class="field-label">Méret</label>
        <div class="slider-row">
          <input type="range" min="10" max="2000" step="1" value="${t.size}" data-field="size-range" />
          <input type="number" min="8" max="4000" step="1" value="${t.size}" data-field="size-num" />
          <span class="lw-unit">px</span>
        </div>

        <label class="field-label">Kitöltés</label>
        <div class="text-fill-switch">
          <button class="seg-btn ${fillType === 'color' ? 'active' : ''}" data-fill="color">Tömör szín</button>
          <button class="seg-btn ${fillType === 'image' ? 'active' : ''}" data-fill="image">Kép maszk</button>
        </div>
        <div class="text-fill-row" data-fill-pane="color" ${fillType !== 'color' ? 'hidden' : ''}>
          <input type="color" class="color-square" value="${rgbToHex(t.color || [255, 255, 255])}" data-field="color" />
          <span class="grow" style="font-size: 11px; color: var(--fg-2);">Tömör szín</span>
        </div>
        <div class="text-fill-row" data-fill-pane="image" ${fillType !== 'image' ? 'hidden' : ''}>
          <select class="grow" data-field="image-mask">${imgOptions}</select>
        </div>

        <details class="fx-group" ${sh.enabled ? 'open' : ''}>
          <summary>
            <label class="check-inline" onclick="event.stopPropagation();">
              <input type="checkbox" data-field="shadow-enabled" ${sh.enabled ? 'checked' : ''} />
            </label>
            <span class="fx-title">Vetett árnyék</span>
            <span class="fx-arrow">›</span>
          </summary>
          <div class="fx-body">
            <div class="row-two">
              <div class="field">
                <label class="field-label">X eltolás</label>
                <input type="number" value="${sh.offset_x ?? 20}" step="1" data-field="shadow-x" />
              </div>
              <div class="field">
                <label class="field-label">Y eltolás</label>
                <input type="number" value="${sh.offset_y ?? 20}" step="1" data-field="shadow-y" />
              </div>
            </div>
            <label class="field-label">Elmosás</label>
            <div class="slider-row">
              <input type="range" min="0" max="200" step="1" value="${sh.blur ?? 20}" data-field="shadow-blur-range" />
              <input type="number" min="0" max="500" step="1" value="${sh.blur ?? 20}" data-field="shadow-blur-num" />
            </div>
            <div class="field-row">
              <div class="field" style="flex: 0 0 auto;">
                <label class="field-label">Szín</label>
                <input type="color" class="color-square" value="${rgbToHex(sh.color || [0,0,0])}" data-field="shadow-color" />
              </div>
              <div class="field" style="flex: 1;">
                <label class="field-label">Átlátszatlanság</label>
                <div class="slider-row">
                  <input type="range" min="0" max="1" step="0.01" value="${sh.opacity ?? 0.6}" data-field="shadow-opacity" />
                  <span class="num-pill" data-field="shadow-opacity-label">${Math.round((sh.opacity ?? 0.6) * 100)}%</span>
                </div>
              </div>
            </div>
          </div>
        </details>

        <details class="fx-group" ${gl.enabled ? 'open' : ''}>
          <summary>
            <label class="check-inline" onclick="event.stopPropagation();">
              <input type="checkbox" data-field="glow-enabled" ${gl.enabled ? 'checked' : ''} />
            </label>
            <span class="fx-title">Ragyogás</span>
            <span class="fx-arrow">›</span>
          </summary>
          <div class="fx-body">
            <label class="field-label">Elmosás</label>
            <div class="slider-row">
              <input type="range" min="0" max="300" step="1" value="${gl.blur ?? 30}" data-field="glow-blur-range" />
              <input type="number" min="0" max="500" step="1" value="${gl.blur ?? 30}" data-field="glow-blur-num" />
            </div>
            <div class="field-row">
              <div class="field" style="flex: 0 0 auto;">
                <label class="field-label">Szín</label>
                <input type="color" class="color-square" value="${rgbToHex(gl.color || [255,255,255])}" data-field="glow-color" />
              </div>
              <div class="field" style="flex: 1;">
                <label class="field-label">Átlátszatlanság</label>
                <div class="slider-row">
                  <input type="range" min="0" max="1" step="0.01" value="${gl.opacity ?? 0.55}" data-field="glow-opacity" />
                  <span class="num-pill" data-field="glow-opacity-label">${Math.round((gl.opacity ?? 0.55) * 100)}%</span>
                </div>
              </div>
            </div>
          </div>
        </details>
      </div>
      ` : ""}
    `;

    // Row selection / delete
    row.querySelector(".text-row-main").addEventListener("click", (e) => {
      if (e.target.closest(".text-del")) return;
      state.selectedTextId = sel ? null : t.id;
      renderTextList();
      renderOverlay();
    });
    row.querySelector(".text-del").addEventListener("click", (e) => {
      e.stopPropagation();
      deleteTextApi(t.id);
    });

    if (sel) {
      const editor = row.querySelector(".text-row-editor");
      // Stop click from propagating to row (which would deselect)
      editor.addEventListener("click", (e) => e.stopPropagation());

      // Content
      editor.querySelector('[data-field="content"]').addEventListener("input", (e) => {
        updateTextApi(t.id, { content: e.target.value });
        // Update preview live
        const prev = row.querySelector(".text-preview");
        if (prev) prev.textContent = e.target.value.slice(0, 32) || "(üres)";
      });

      // Size slider <-> number
      const sizeRange = editor.querySelector('[data-field="size-range"]');
      const sizeNum = editor.querySelector('[data-field="size-num"]');
      const applySize = (v) => {
        const n = clamp(parseInt(v, 10) || 100, 8, 4000);
        sizeRange.value = Math.min(n, 2000);
        sizeNum.value = n;
        row.querySelector(".text-meta").textContent = `${n}px`;
        updateTextApi(t.id, { size: n });
      };
      sizeRange.addEventListener("input", () => applySize(sizeRange.value));
      sizeNum.addEventListener("change", () => applySize(sizeNum.value));

      // Fill switch
      editor.querySelectorAll('[data-fill]').forEach(btn => {
        btn.addEventListener("click", () => {
          const which = btn.dataset.fill;
          editor.querySelectorAll('[data-fill]').forEach(b => b.classList.toggle("active", b.dataset.fill === which));
          editor.querySelector('[data-fill-pane="color"]').hidden = (which !== "color");
          editor.querySelector('[data-fill-pane="image"]').hidden = (which !== "image");
          if (which === "color") {
            updateTextApi(t.id, { image_mask_id: null }, true);
          } else {
            const sel = editor.querySelector('[data-field="image-mask"]');
            updateTextApi(t.id, { image_mask_id: sel.value || null }, true);
          }
        });
      });
      editor.querySelector('[data-field="color"]').addEventListener("input", (e) => {
        updateTextApi(t.id, { color: hexToRgb(e.target.value), image_mask_id: null });
      });
      editor.querySelector('[data-field="image-mask"]').addEventListener("change", (e) => {
        updateTextApi(t.id, { image_mask_id: e.target.value || null }, true);
      });

      // Shadow controls
      editor.querySelector('[data-field="shadow-enabled"]').addEventListener("change", (e) => {
        updateTextApi(t.id, { shadow: { ...t.shadow, enabled: e.target.checked } }, true);
        if (e.target.checked) e.target.closest("details").open = true;
      });
      editor.querySelector('[data-field="shadow-x"]').addEventListener("change", (e) => {
        updateTextApi(t.id, { shadow: { ...t.shadow, offset_x: parseInt(e.target.value) || 0 } }, true);
      });
      editor.querySelector('[data-field="shadow-y"]').addEventListener("change", (e) => {
        updateTextApi(t.id, { shadow: { ...t.shadow, offset_y: parseInt(e.target.value) || 0 } }, true);
      });
      const shBlurR = editor.querySelector('[data-field="shadow-blur-range"]');
      const shBlurN = editor.querySelector('[data-field="shadow-blur-num"]');
      const applyShBlur = (v) => {
        const n = clamp(parseFloat(v) || 0, 0, 500);
        shBlurR.value = Math.min(n, 200); shBlurN.value = n;
        updateTextApi(t.id, { shadow: { ...t.shadow, blur: n } });
      };
      shBlurR.addEventListener("input", () => applyShBlur(shBlurR.value));
      shBlurN.addEventListener("change", () => applyShBlur(shBlurN.value));
      editor.querySelector('[data-field="shadow-color"]').addEventListener("input", (e) => {
        updateTextApi(t.id, { shadow: { ...t.shadow, color: hexToRgb(e.target.value) } });
      });
      const shOp = editor.querySelector('[data-field="shadow-opacity"]');
      const shOpLbl = editor.querySelector('[data-field="shadow-opacity-label"]');
      shOp.addEventListener("input", () => {
        const v = parseFloat(shOp.value);
        shOpLbl.textContent = Math.round(v * 100) + "%";
        updateTextApi(t.id, { shadow: { ...t.shadow, opacity: v } });
      });

      // Glow controls
      editor.querySelector('[data-field="glow-enabled"]').addEventListener("change", (e) => {
        updateTextApi(t.id, { glow: { ...t.glow, enabled: e.target.checked } }, true);
        if (e.target.checked) e.target.closest("details").open = true;
      });
      const glBlurR = editor.querySelector('[data-field="glow-blur-range"]');
      const glBlurN = editor.querySelector('[data-field="glow-blur-num"]');
      const applyGlBlur = (v) => {
        const n = clamp(parseFloat(v) || 0, 0, 500);
        glBlurR.value = Math.min(n, 300); glBlurN.value = n;
        updateTextApi(t.id, { glow: { ...t.glow, blur: n } });
      };
      glBlurR.addEventListener("input", () => applyGlBlur(glBlurR.value));
      glBlurN.addEventListener("change", () => applyGlBlur(glBlurN.value));
      editor.querySelector('[data-field="glow-color"]').addEventListener("input", (e) => {
        updateTextApi(t.id, { glow: { ...t.glow, color: hexToRgb(e.target.value) } });
      });
      const glOp = editor.querySelector('[data-field="glow-opacity"]');
      const glOpLbl = editor.querySelector('[data-field="glow-opacity-label"]');
      glOp.addEventListener("input", () => {
        const v = parseFloat(glOp.value);
        glOpLbl.textContent = Math.round(v * 100) + "%";
        updateTextApi(t.id, { glow: { ...t.glow, opacity: v } });
      });
    }

    root.appendChild(row);
  });
}

function drawHandle(ctx, x, y, active) {
  const r = active ? 9 : 7;
  ctx.save();
  ctx.lineWidth = 2;
  // Outer ring (dark, for contrast on light bg)
  ctx.fillStyle = "rgba(0, 20, 31, 0.85)";
  ctx.beginPath();
  ctx.arc(x, y, r + 1, 0, Math.PI * 2);
  ctx.fill();
  // Inner brand fill
  ctx.fillStyle = active ? "#e0b078" : "#c09868";
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  // White center dot
  ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
  ctx.beginPath();
  ctx.arc(x, y, 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

const HANDLE_HIT_PX = 14;
function hitTestHandle(displayX, displayY) {
  if (state.selectedLineIndex == null) return null;
  const ln = state.lines[state.selectedLineIndex];
  if (!ln) return null;
  const s = state.display.scale;
  const points = [
    { ep: "a", x: ln.x1 * s, y: ln.y1 * s },
    { ep: "b", x: ln.x2 * s, y: ln.y2 * s },
  ];
  for (const p of points) {
    if (Math.hypot(displayX - p.x, displayY - p.y) <= HANDLE_HIT_PX) return p.ep;
  }
  return null;
}

function renderLinesList() {
  const root = $("linesList");
  if (!root) return;
  root.innerHTML = "";
  state.lines.forEach((ln, idx) => {
    const isSel = idx === state.selectedLineIndex;
    const row = document.createElement("div");
    row.className = "line-row" + (isSel ? " selected" : "");
    row.dataset.lineIndex = idx;
    const dx = Math.round(ln.x2 - ln.x1);
    const dy = Math.round(ln.y2 - ln.y1);
    const len = Math.round(Math.hypot(dx, dy));
    const angle = Math.round(Math.atan2(dy, dx) * 180 / Math.PI);
    row.innerHTML = `
      <div class="line-row-main">
        <span class="line-idx">${idx + 1}</span>
        <span class="seg" title="(${Math.round(ln.x1)}, ${Math.round(ln.y1)}) → (${Math.round(ln.x2)}, ${Math.round(ln.y2)})">${len} px · ${angle}° · ${Math.round(ln.width)}px</span>
        <button class="icon-btn line-del" title="Vonal törlése" data-line-index="${idx}">
          <svg class="icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M3 4 H13"/><path d="M6 4 V2 H10 V4"/><path d="M5 4 L6 14 H10 L11 4"/>
          </svg>
        </button>
      </div>
      ${isSel ? `
        <div class="line-row-controls">
          <span class="lw-label">Vastagság</span>
          <input class="lw-range" type="range" min="1" max="500" step="1" value="${ln.width}" />
          <input class="lw-num" type="number" min="1" max="500" step="1" value="${Math.round(ln.width)}" />
          <span class="lw-unit">px</span>
        </div>
      ` : ""}
    `;
    row.querySelector(".line-row-main").addEventListener("click", (e) => {
      if (e.target.closest(".line-del")) return;
      state.selectedLineIndex = (state.selectedLineIndex === idx) ? null : idx;
      renderLinesList();
      renderDrawing();
    });
    row.querySelector(".line-del").addEventListener("click", (e) => {
      e.stopPropagation();
      deleteLine(idx);
    });
    if (isSel) {
      const range = row.querySelector(".lw-range");
      const num = row.querySelector(".lw-num");
      const apply = (raw) => {
        const w = clamp(parseInt(raw, 10) || 1, 1, 500);
        ln.width = w;
        range.value = w;
        num.value = w;
        // Update the inline label without rebuilding the whole list (keeps focus on the input)
        const seg = row.querySelector(".seg");
        if (seg) seg.textContent = `${len} px · ${angle}° · ${w}px`;
        renderDrawing();
      };
      range.addEventListener("input", () => apply(range.value));
      num.addEventListener("change", () => apply(num.value));
      row.querySelector(".line-row-controls").addEventListener("click", (e) => e.stopPropagation());
    }
    root.appendChild(row);
  });
}

function deleteLine(idx) {
  if (idx < 0 || idx >= state.lines.length) return;
  state.lines.splice(idx, 1);
  if (state.selectedLineIndex === idx) state.selectedLineIndex = null;
  else if (state.selectedLineIndex != null && state.selectedLineIndex > idx) state.selectedLineIndex--;
  renderLinesList();
  renderDrawing();
  updateStepsUI();
}

// ---------------------------------------------------------------------------
// Sidebar rendering
// ---------------------------------------------------------------------------
function renderRegionList() {
  const list = $("regionList");
  list.innerHTML = "";
  for (const r of state.regions) {
    const row = document.createElement("div");
    const assigned = state.assignments[r.id];
    const inMulti = state.multiSelection.has(r.id);
    row.className = "region-row"
                  + (assigned ? " assigned" : "")
                  + (inMulti ? " multi-selected" : "");
    row.dataset.regionId = r.id;

    const swatch = document.createElement("span");
    swatch.className = "swatch";
    swatch.style.background = `rgb(${r.color[0]}, ${r.color[1]}, ${r.color[2]})`;
    row.appendChild(swatch);

    const lbl = document.createElement("div");
    lbl.className = "lbl";
    const imgMeta = assigned ? state.images.find(i => i.id === assigned.image_id) : null;
    lbl.innerHTML = `${t("region.label", { n: r.id })}<span class="meta">${r.bbox[2]}×${r.bbox[3]}</span>`;
    row.appendChild(lbl);

    const thumb = document.createElement("div");
    thumb.className = "thumb";
    if (imgMeta) {
      const img = document.createElement("img");
      img.src = `/api/image/${imgMeta.id}`;
      img.alt = imgMeta.name;
      thumb.appendChild(img);
    } else {
      thumb.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="2" width="12" height="12" rx="1.5"/><path d="M2 11 L6 7 L9 10 L11 8 L14 11"/><circle cx="6" cy="6" r="1.2"/></svg>';
    }
    row.appendChild(thumb);

    row.addEventListener("click", (e) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey) {
        toggleRegionInMulti(r.id);
      } else {
        if (state.multiSelection.size > 0) clearMultiSelection();
        openModal(r.id);
      }
    });
    row.addEventListener("mouseenter", () => hoverRegion(r.id));
    row.addEventListener("mouseleave", () => hoverRegion(null));

    // Drop-target for image cards
    row.addEventListener("dragover", (e) => {
      if (e.dataTransfer.types.includes("application/x-image-id")) {
        e.preventDefault();
        row.classList.add("drag-over");
      }
    });
    row.addEventListener("dragleave", () => row.classList.remove("drag-over"));
    row.addEventListener("drop", async (e) => {
      e.preventDefault();
      row.classList.remove("drag-over");
      const image_id = e.dataTransfer.getData("application/x-image-id");
      if (!image_id) return;
      const dt = await getDefaultTransform(r.id, image_id);
      await assignRegionApi(r.id, image_id, dt);
      toast(t("toast.assigned_region", { n: r.id }), "success");
    });

    list.appendChild(row);
  }
}

function renderImageList() {
  const list = $("imageList");
  list.innerHTML = "";
  for (const im of state.images) {
    const card = document.createElement("div");
    card.className = "image-card";
    if (im._uploading) card.classList.add("uploading");
    if (im._error) card.classList.add("error");
    if (!im._uploading) card.draggable = true;
    card.dataset.imageId = im.id;

    const usedBy = Object.values(state.assignments).filter(a => a.image_id === im.id).length;
    const src = im._local || `/api/image/${im.id}`;
    const dims = im.width && im.height ? `${im.width}×${im.height}` : "…";
    card.innerHTML = `
      <div class="img-wrap"><img src="${src}" alt="" /></div>
      <div class="name" title="${im.name}">${im.name}</div>
      <div class="meta">
        <span>${im._uploading ? t("image.uploading") : (im._error ? t("image.failed") : dims)}</span>
        ${usedBy ? `<span class="used-by">${t("image.used_n", { n: usedBy })}</span>` : ""}
      </div>
    `;

    if (!im._uploading && !im._error) {
      card.addEventListener("dragstart", (e) => {
        e.dataTransfer.setData("application/x-image-id", im.id);
        e.dataTransfer.effectAllowed = "copy";
        card.classList.add("dragging");
      });
      card.addEventListener("dragend", () => card.classList.remove("dragging"));
    }
    list.appendChild(card);
  }
  // Keep image-mask dropdowns inside the selected text editor in sync with the library
  if (state.selectedTextId) renderTextList();
}

async function hoverRegion(rid) {
  state.hoverRegionId = rid;
  if (rid && !state.regionMaskCache.has(rid)) {
    try {
      const img = await loadImage(`/api/region-mask/${rid}?max_dim=1400`);
      state.regionMaskCache.set(rid, img);
    } catch (_) { /* ignore */ }
  }
  renderHover();
}

// ---------------------------------------------------------------------------
// API calls
// ---------------------------------------------------------------------------
async function renderMaskApi() {
  const number = $("number").value.trim();
  const width = parseInt($("canvasW").value, 10);
  const height = parseInt($("canvasH").value, 10);
  const padding = parseInt($("padding").value, 10);
  if (!number) { toast(t("toast.enter_number"), "warning"); return; }

  const btn = $("btnRenderMask");
  setButtonLoading(btn, true);
  setStatus(t("status.mask_rendering"));
  try {
    const res = await fetch("/api/render-mask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ number, width, height, padding }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || t("toast.mask_failed"));

    state.width = data.width;
    state.height = data.height;
    state.hasMask = true;
    state.lines = [];
    state.selectedLineIndex = null;
    state.regions = [];
    state.regionById = {};
    state.assignments = {};
    state.regionMaskCache.clear();
    await refreshPreview(true);
    applyDisplayLayout();
    renderRegionList();
    populateBgImageSelect();
    updateStepsUI();
    setStatus(t("status.mask_ready"));
    toast(t("toast.mask_done"), "success");
  } catch (err) {
    toast(err.message, "error");
    setStatus("");
  } finally {
    setButtonLoading(btn, false);
  }
}

// Composite preview from server — assigned regions show their actual image.
async function refreshPreview(immediate = false) {
  if (!state.hasMask) { state.bgImg = null; renderBackground(); return; }
  if (state.previewTimer) clearTimeout(state.previewTimer);
  const fire = async () => {
    state.previewTimer = null;
    state.previewBust++;
    const bust = state.previewBust;
    setBusy(+1);
    setRenderBadge(+1);
    try {
      const img = await loadImage(`/api/composite-preview?max_dim=2000&t=${bust}`);
      // Drop a late response if a newer request was already started
      if (bust === state.previewBust) {
        state.bgImg = img;
        renderBackground();
      }
    } catch (_) { /* ignore */ }
    finally {
      setBusy(-1);
      setRenderBadge(-1);
    }
  };
  if (immediate) await fire();
  else state.previewTimer = setTimeout(fire, 120);
}

async function computeRegionsApi() {
  if (!state.hasMask) { toast(t("toast.render_mask_first"), "warning"); return; }
  const btn = $("btnComputeRegions");
  setButtonLoading(btn, true);
  setStatus(t("status.computing"));
  try {
    const res = await fetch("/api/compute-regions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lines: state.lines }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Sikertelen");
    state.regions = data.regions || [];
    state.regionById = Object.fromEntries(state.regions.map(r => [r.id, r]));
    state.regionMaskCache.clear();
    await refreshPreview(true);
    renderOverlay();
    renderRegionList();
    setTool("select");
    setStatus(state.regions.length
      ? t("status.regions_done", { n: state.regions.length })
      : t("status.no_regions"));
    if (state.regions.length) toast(t("toast.regions_found", { n: state.regions.length }), "success");
    updateStepsUI();
  } catch (err) {
    toast(err.message, "error");
  } finally {
    setButtonLoading(btn, false);
  }
}

async function uploadImageApi(file) {
  // Optimistic: drop a placeholder card in instantly with local preview + spinner.
  const tempId = "tmp_" + Math.random().toString(36).slice(2, 10);
  const localUrl = URL.createObjectURL(file);
  const placeholder = {
    id: tempId,
    name: file.name,
    width: 0,
    height: 0,
    _local: localUrl,
    _uploading: true,
  };
  state.images.push(placeholder);
  renderImageList();

  // Persistent "please wait" toast that lives across both the upload and the
  // subsequent composite-preview re-render (which can take a few seconds at 4K).
  const note = persistentToast(t("toast.upload_wait", { name: file.name }));
  setBusy(+1);

  const form = new FormData();
  form.append("file", file);
  try {
    const res = await fetch("/api/upload-image", { method: "POST", body: form });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || t("toast.upload_failed"));

    const idx = state.images.findIndex(i => i.id === tempId);
    if (idx >= 0) {
      state.images[idx] = {
        id: data.image_id, name: data.name,
        width: data.width, height: data.height,
      };
    }
    URL.revokeObjectURL(localUrl);
    renderImageList();
    populateBgImageSelect();
    updateStepsUI();

    // If this upload becomes part of the visible composite, wait for the render.
    note.update(t("toast.upload_render", { name: data.name }));
    if (state.hasMask) await refreshPreview(true);

    note.dismiss();
    toast(t("toast.upload_ready", { name: data.name }), "success");
    return data.image_id;
  } catch (err) {
    note.dismiss();
    const idx = state.images.findIndex(i => i.id === tempId);
    if (idx >= 0) {
      state.images[idx]._error = true;
      state.images[idx]._uploading = false;
      renderImageList();
      setTimeout(() => {
        state.images = state.images.filter(i => i.id !== tempId);
        renderImageList();
      }, 1400);
    }
    URL.revokeObjectURL(localUrl);
    toast(err.message, "error");
    return null;
  } finally {
    setBusy(-1);
  }
}

async function uploadMany(files) {
  let ok = 0;
  for (const f of files) {
    const id = await uploadImageApi(f);
    if (id) ok++;
  }
  if (ok) toast(t("toast.uploaded_n", { n: ok }), "success");
}

async function assignRegionApi(region_id, image_id, t) {
  const res = await fetch("/api/assign-region", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ region_id, image_id, ...t }),
  });
  if (!res.ok) { toast(t("toast.assign_failed"), "error"); return false; }
  state.assignments[region_id] = { image_id, ...t };
  renderRegionList();
  renderImageList();
  renderOverlay();
  refreshPreview();
  updateStepsUI();
  return true;
}

async function unassignRegionApi(region_id) {
  await fetch("/api/unassign-region", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ region_id }),
  });
  delete state.assignments[region_id];
  renderRegionList();
  renderImageList();
  renderOverlay();
  refreshPreview();
  updateStepsUI();
}

async function getDefaultTransform(region_id, image_id) {
  const res = await fetch(`/api/default-transform/${region_id}?image_id=${image_id}`);
  if (!res.ok) return { offset_x: 0, offset_y: 0, scale: 1 };
  return await res.json();
}

// ---------------------------------------------------------------------------
// Tool switching
// ---------------------------------------------------------------------------
function setTool(tool) {
  state.tool = tool;
  $$(".seg-btn[data-tool], .floating-tool[data-tool]").forEach(b => {
    b.classList.toggle("active", b.dataset.tool === tool);
  });
  const area = $("canvasArea");
  area.classList.remove("tool-draw", "tool-select");
  area.classList.add(`tool-${tool}`);
}

// ---------------------------------------------------------------------------
// Canvas interactions
// ---------------------------------------------------------------------------
drawCanvas.addEventListener("mousedown", (e) => {
  if (!state.hasMask) return;
  const disp = clientToCanvas(e, drawCanvas);

  // 0. Text drag — if a text is selected and click is over its bbox, start dragging it
  if (state.selectedTextId) {
    const sel = getSelectedText();
    if (sel && sel.bbox && sel.bbox[2] > 0) {
      const s = state.display.scale;
      const [bx, by, bw, bh] = sel.bbox;
      const pad = 10;
      if (disp.x >= bx * s - pad && disp.x <= (bx + bw) * s + pad &&
          disp.y >= by * s - pad && disp.y <= (by + bh) * s + pad) {
        state.textDrag = {
          id: sel.id,
          startX: disp.x,
          startY: disp.y,
          origX: sel.x,
          origY: sel.y,
        };
        renderOverlay();
        return;
      }
    }
  }
  // Also: clicking on an unselected text's bbox auto-selects it without dragging.
  // This makes texts easy to pick up from the canvas directly.
  const hitId = hitTextAt(disp.x, disp.y);
  if (hitId && state.selectedTextId !== hitId) {
    state.selectedTextId = hitId;
    renderTextList();
    renderOverlay();
    return;
  }

  // 1. If a line is selected and the click is on an endpoint handle → start dragging it
  const ep = hitTestHandle(disp.x, disp.y);
  if (ep) {
    state.dragHandle = { lineIndex: state.selectedLineIndex, endpoint: ep };
    renderDrawing();
    return;
  }
  // 2. Tool actions
  if (state.tool === "draw") {
    const p = displayToFull(disp);
    state.drawing = { x1: p.x, y1: p.y, x2: p.x, y2: p.y, width: state.lineWidth };
    renderDrawing();
  } else if (state.tool === "select") {
    const p = displayToFull(disp);
    pickRegion(Math.round(p.x), Math.round(p.y), {
      toggleMulti: e.ctrlKey || e.metaKey || e.shiftKey,
    });
  }
});
drawCanvas.addEventListener("mousemove", (e) => {
  // Text drag in progress
  if (state.textDrag) {
    const disp = clientToCanvas(e, drawCanvas);
    const t = state.texts.find(x => x.id === state.textDrag.id);
    if (t) {
      const s = state.display.scale;
      t.x = state.textDrag.origX + (disp.x - state.textDrag.startX) / s;
      t.y = state.textDrag.origY + (disp.y - state.textDrag.startY) / s;
      // Update bbox locally so the overlay follows the drag
      if (t.bbox) {
        t.bbox[0] = t.x - t.bbox[2] / 2;
        t.bbox[1] = t.y - t.bbox[3] / 2;
      }
      renderOverlay();
    }
    return;
  }
  // Endpoint drag in progress
  if (state.dragHandle) {
    const p = displayToFull(clientToCanvas(e, drawCanvas));
    const ln = state.lines[state.dragHandle.lineIndex];
    if (ln) {
      let nx = clamp(p.x, 0, state.width);
      let ny = clamp(p.y, 0, state.height);
      if (e.shiftKey) {
        // Constrain to horizontal / vertical relative to the OTHER endpoint
        const ax = state.dragHandle.endpoint === "a" ? ln.x2 : ln.x1;
        const ay = state.dragHandle.endpoint === "a" ? ln.y2 : ln.y1;
        if (Math.abs(nx - ax) > Math.abs(ny - ay)) ny = ay;
        else nx = ax;
      }
      if (state.dragHandle.endpoint === "a") { ln.x1 = nx; ln.y1 = ny; }
      else { ln.x2 = nx; ln.y2 = ny; }
      renderDrawing();
      renderLinesList();
    }
    return;
  }
  // Existing draw-line behaviour
  if (state.drawing) {
    const p = displayToFull(clientToCanvas(e, drawCanvas));
    if (e.shiftKey) {
      const dx = Math.abs(p.x - state.drawing.x1);
      const dy = Math.abs(p.y - state.drawing.y1);
      if (dx > dy) { state.drawing.x2 = p.x; state.drawing.y2 = state.drawing.y1; }
      else { state.drawing.x2 = state.drawing.x1; state.drawing.y2 = p.y; }
    } else {
      state.drawing.x2 = p.x;
      state.drawing.y2 = p.y;
    }
    renderDrawing();
    return;
  }
  // Cursor feedback over handles
  if (state.selectedLineIndex != null) {
    const disp = clientToCanvas(e, drawCanvas);
    const ep = hitTestHandle(disp.x, disp.y);
    drawCanvas.style.cursor = ep ? "grab" : "";
  }
});
window.addEventListener("mouseup", () => {
  if (state.textDrag) {
    const id = state.textDrag.id;
    const t = state.texts.find(x => x.id === id);
    state.textDrag = null;
    if (t) updateTextApi(id, { x: t.x, y: t.y }, true);
    renderOverlay();
    return;
  }
  if (state.dragHandle) {
    state.dragHandle = null;
    renderDrawing();
    return;
  }
  if (state.drawing) {
    const dx = state.drawing.x2 - state.drawing.x1;
    const dy = state.drawing.y2 - state.drawing.y1;
    if (Math.hypot(dx, dy) >= 4) state.lines.push(state.drawing);
    state.drawing = null;
    renderDrawing();
    updateStepsUI();
  }
});

async function pickRegion(x, y, options = {}) {
  const res = await fetch("/api/pick-region", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ x, y }),
  });
  const data = await res.json();
  if (data.region_id) {
    if (options.toggleMulti) {
      toggleRegionInMulti(data.region_id);
    } else {
      if (state.multiSelection.size > 0) clearMultiSelection();
      openModal(data.region_id);
    }
  } else {
    toast(t("toast.click_region"), "info", 1800);
  }
}

// Hover region on canvas highlights it (during select tool only)
drawCanvas.addEventListener("mousemove", (e) => {
  if (state.tool !== "select" || state.drawing) return;
  if (state._pickThrottle) return;
  state._pickThrottle = true;
  setTimeout(() => state._pickThrottle = false, 60);
  const p = displayToFull(clientToCanvas(e, drawCanvas));
  const x = Math.round(p.x), y = Math.round(p.y);
  fetch("/api/pick-region", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ x, y }),
  }).then(r => r.json()).then(d => {
    if (d.region_id !== state.hoverRegionId) hoverRegion(d.region_id || null);
  }).catch(() => {});
});
drawCanvas.addEventListener("mouseleave", () => hoverRegion(null));

// ---------------------------------------------------------------------------
// Toolbar wiring
// ---------------------------------------------------------------------------
$("btnRenderMask").addEventListener("click", renderMaskApi);
$("btnComputeRegions").addEventListener("click", computeRegionsApi);
$("btnUndoLine").addEventListener("click", () => {
  state.lines.pop();
  if (state.selectedLineIndex != null && state.selectedLineIndex >= state.lines.length) state.selectedLineIndex = null;
  renderDrawing(); updateStepsUI();
});
$("btnClearLines").addEventListener("click", () => {
  state.lines = []; state.selectedLineIndex = null;
  renderDrawing(); updateStepsUI();
});
$("floatUndo").addEventListener("click", () => {
  state.lines.pop();
  if (state.selectedLineIndex != null && state.selectedLineIndex >= state.lines.length) state.selectedLineIndex = null;
  renderDrawing(); updateStepsUI();
});
$("btnToggleLines")?.addEventListener("click", () => setLinesVisible(!state.linesVisible));

// Multi-region selection controls
$("btnSelectAllRegions")?.addEventListener("click", () => {
  if (state.regions.length === 0) return;
  selectAllRegions();
});
$("btnClearMulti")?.addEventListener("click", () => clearMultiSelection());
$("btnFillMulti")?.addEventListener("click", () => {
  if (state.multiSelection.size < 2) return;
  const ids = [...state.multiSelection];
  openModal(ids[0], { group: ids });
});

// Texts
$("btnAddText")?.addEventListener("click", () => addTextApi("Szöveg"));

$$(".seg-btn[data-tool]").forEach(b => b.addEventListener("click", () => setTool(b.dataset.tool)));
$$(".floating-tool[data-tool]").forEach(b => b.addEventListener("click", () => setTool(b.dataset.tool)));

$("lineWidth").addEventListener("change", (e) => {
  state.lineWidth = clamp(parseInt(e.target.value, 10) || 1, 1, 500);
});

// Pressing Enter in mask inputs renders the mask
for (const id of ["number", "canvasW", "canvasH", "padding"]) {
  $(id).addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); renderMaskApi(); }
  });
}

// Sidebar tabs
$$(".tab").forEach(t => t.addEventListener("click", () => {
  $$(".tab").forEach(x => x.classList.remove("active"));
  t.classList.add("active");
  $$(".tab-pane").forEach(p => p.classList.remove("active"));
  $(`pane${t.dataset.tab.charAt(0).toUpperCase() + t.dataset.tab.slice(1)}`).classList.add("active");
}));

// Upload + drag-drop
$("globalUpload").addEventListener("change", async (e) => {
  await uploadMany(Array.from(e.target.files || []));
  e.target.value = "";
});
const dz = $("dropzone");
["dragenter", "dragover"].forEach(ev => dz.addEventListener(ev, (e) => {
  e.preventDefault();
  dz.classList.add("drag-active");
}));
["dragleave", "drop"].forEach(ev => dz.addEventListener(ev, () => dz.classList.remove("drag-active")));
dz.addEventListener("drop", async (e) => {
  e.preventDefault();
  const files = Array.from(e.dataTransfer.files || []).filter(f => f.type.startsWith("image/"));
  if (files.length) await uploadMany(files);
});

// Whole-window drop is intercepted to prevent the browser from navigating away
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => e.preventDefault());

// Export — fetch via Blob so the progress bar covers the (potentially slow)
// full-resolution composite render. Falls back to a normal download.
$("btnExport").addEventListener("click", async () => {
  // Background type (transparent / color / image) is set explicitly in the Style panel,
  // so the backend's "transparent surrounds" mode is always the right behavior here.
  const transparent = 1;
  const note = persistentToast(t("toast.export.rendering"));
  setBusy(+1);
  try {
    const res = await fetch(`/api/export?transparent=${transparent}`);
    if (!res.ok) throw new Error(t("toast.export.failed"));
    const blob = await res.blob();
    const cd = res.headers.get("Content-Disposition") || "";
    const m = cd.match(/filename="?([^"]+)"?/);
    const filename = m ? m[1] : `number-mask-${state.images.length}.png`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    note.dismiss();
    toast(t("toast.export.ready"), "success");
  } catch (err) {
    note.dismiss();
    toast(err.message, "error");
  } finally {
    setBusy(-1);
  }
});

// Window resize relayouts the stage
window.addEventListener("resize", () => {
  if (state.hasMask) applyDisplayLayout();
});

// Keyboard shortcuts
document.addEventListener("keydown", (e) => {
  if (modal.open) return;
  const tag = (e.target.tagName || "").toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") return;

  if (e.key === "v" || e.key === "V") setTool("select");
  else if (e.key === "l" || e.key === "L") setTool("draw");
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
    e.preventDefault();
    if (state.lines.length) {
      state.lines.pop();
      if (state.selectedLineIndex != null && state.selectedLineIndex >= state.lines.length) state.selectedLineIndex = null;
      renderDrawing(); updateStepsUI();
    }
  }
  else if ((e.key === "Delete" || e.key === "Backspace") && state.selectedLineIndex != null) {
    e.preventDefault();
    deleteLine(state.selectedLineIndex);
  }
  else if (e.key === "Escape") {
    if (state.selectedLineIndex != null) {
      state.selectedLineIndex = null;
      renderLinesList(); renderDrawing();
    } else if (state.multiSelection.size > 0) {
      clearMultiSelection();
    }
  }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a" && state.regions.length) {
    e.preventDefault();
    selectAllRegions();
  }
});

// ---------------------------------------------------------------------------
// Modal (region fill)
// ---------------------------------------------------------------------------
const modal = {
  open: false,
  region: null,
  imageId: null,
  imageEl: null,
  imageDims: { w: 0, h: 0 },
  transform: { offset_x: 0, offset_y: 0, scale: 1 },
  regionMaskImg: null,
  regionGroup: null,                       // null = single mode; [ids] = multi mode (union mask + same transform applied to all)
  display: { w: 0, h: 0 },                 // modal canvas pixel size (kept stable)
  // Viewport: where we're looking on the full canvas, and at what zoom.
  // fillPct = "what % of the modal's smaller dim should the region's largest dim occupy"
  viewport: { centerX: 0, centerY: 0, scale: 1, fillPct: 50 },
  drag: null,
};

// Canvas-space (x, y) -> display-pixel (x, y)
function viewToDisp(x, y) {
  const v = modal.viewport;
  return {
    x: (x - v.centerX) * v.scale + modal.display.w / 2,
    y: (y - v.centerY) * v.scale + modal.display.h / 2,
  };
}
// Display-pixel (dx, dy) -> canvas-space (x, y)
function dispToView(dx, dy) {
  const v = modal.viewport;
  return {
    x: (dx - modal.display.w / 2) / v.scale + v.centerX,
    y: (dy - modal.display.h / 2) / v.scale + v.centerY,
  };
}

// Returns the bbox the modal is working on — union bbox in group mode, region bbox otherwise.
function getModalBbox() {
  if (modal.regionGroup && modal.regionGroup.length) return unionBbox(modal.regionGroup);
  return modal.region ? modal.region.bbox : [0, 0, state.width, state.height];
}

// Re-compute viewport scale from current fillPct + bbox + modal canvas size.
function applyModalViewportZoom() {
  if (!modal.region) return;
  const [, , bw, bh] = getModalBbox();
  const f = modal.viewport.fillPct / 100;
  const targetDim = f * Math.min(modal.display.w, modal.display.h);
  const longest = Math.max(bw, bh) || 1;
  modal.viewport.scale = targetDim / longest;
}
// Recenter the viewport on the region (used on modal open / region switch).
function setupModalViewport() {
  const [bx, by, bw, bh] = getModalBbox();
  modal.viewport.centerX = bx + bw / 2;
  modal.viewport.centerY = by + bh / 2;
  applyModalViewportZoom();
}

// Composite the union of multiple region masks onto one image (client-side).
async function loadCompositeRegionMask(regionIds) {
  if (!regionIds.length) return null;
  const masks = await Promise.all(regionIds.map(id =>
    loadImage(`/api/region-mask/${id}?max_dim=2000&t=${Date.now()}`)
  ));
  if (!masks.length) return null;
  const c = document.createElement("canvas");
  c.width = masks[0].naturalWidth;
  c.height = masks[0].naturalHeight;
  const cx = c.getContext("2d");
  for (const m of masks) cx.drawImage(m, 0, 0);
  return await new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = c.toDataURL("image/png");
  });
}

// Default transform routing: client-side for group mode (union bbox), server for single.
async function getDefaultTransformForModal(image_id) {
  if (modal.regionGroup && modal.regionGroup.length) {
    const meta = state.images.find(i => i.id === image_id);
    if (!meta) return { offset_x: 0, offset_y: 0, scale: 1 };
    return computeDefaultTransformLocal(getModalBbox(), meta.width, meta.height, 0.5);
  }
  return await getDefaultTransform(modal.region.id, image_id);
}

const modalCanvas = $("modalCanvas");

async function openModal(region_id, opts = {}) {
  const region = state.regionById[region_id];
  if (!region) return;
  modal.open = true;
  modal.region = region;
  modal.regionGroup = (opts.group && opts.group.length > 1) ? [...opts.group] : null;

  if (modal.regionGroup) {
    $("modalRegionId").textContent = t("modal.fill.group_count", { n: modal.regionGroup.length });
  } else {
    $("modalRegionId").textContent = `#${region_id}`;
  }
  $("modal").classList.remove("hidden");

  populateModalImageSelect();

  // Layout modal canvas — wait a tick so it has dimensions
  await new Promise(r => requestAnimationFrame(r));
  const wrap = modalCanvas.parentElement;
  const availW = wrap.clientWidth - 32;
  const availH = wrap.clientHeight - 32;
  modal.display = { w: Math.floor(availW), h: Math.floor(availH) };
  modalCanvas.width = modal.display.w;
  modalCanvas.height = modal.display.h;
  // Reset viewport fill to the slider's current default and recenter on the (group) bbox
  modal.viewport.fillPct = parseInt($("modalViewZoom").value, 10) || 50;
  setupModalViewport();

  setModalLoading(+1, modal.regionGroup ? "Régiók betöltése…" : "Régió betöltése…");
  try {
    try {
      if (modal.regionGroup) {
        modal.regionMaskImg = await loadCompositeRegionMask(modal.regionGroup);
      } else {
        modal.regionMaskImg = await loadImage(`/api/region-mask/${region_id}?max_dim=2000&t=${Date.now()}`);
      }
    } catch (_) {
      modal.regionMaskImg = null;
    }

    // For group mode: look for an existing assignment among the group (first match wins).
    let existing = state.assignments[region_id];
    if (modal.regionGroup) {
      for (const rid of modal.regionGroup) {
        if (state.assignments[rid]) { existing = state.assignments[rid]; break; }
      }
    }
    const anyAssigned = modal.regionGroup
      ? modal.regionGroup.some(rid => state.assignments[rid])
      : !!state.assignments[region_id];

    if (existing) {
      $("modalUnassign").hidden = !anyAssigned;
      $("modalImageSelect").value = existing.image_id;
      await onModalImageChange(false);
      modal.transform = {
        offset_x: existing.offset_x,
        offset_y: existing.offset_y,
        scale: existing.scale,
      };
      syncTransformInputs();
    } else {
      $("modalUnassign").hidden = true;
      if (state.images.length) {
        $("modalImageSelect").value = state.images[0].id;
        await onModalImageChange(true);
      }
    }
    // Update Apply button label depending on mode
    const applyBtn = $("modalApply");
    if (applyBtn) {
      applyBtn.textContent = modal.regionGroup
        ? t("modal.fill.apply_multi", { n: modal.regionGroup.length })
        : t("modal.fill.apply");
    }
    drawModalCanvas();
  } finally {
    setModalLoading(-1);
  }
}

function closeModal() {
  modal.open = false;
  $("modal").classList.add("hidden");
  modal.imageEl = null;
  modal.imageId = null;
  modal.regionGroup = null;
}

function populateModalImageSelect() {
  const sel = $("modalImageSelect");
  sel.innerHTML = '<option value="">— select image —</option>';
  for (const im of state.images) {
    const opt = document.createElement("option");
    opt.value = im.id;
    opt.textContent = `${im.name} (${im.width}×${im.height})`;
    sel.appendChild(opt);
  }
}

async function onModalImageChange(autoDefault = true) {
  const id = $("modalImageSelect").value;
  if (!id) { modal.imageEl = null; modal.imageId = null; drawModalCanvas(); return; }
  modal.imageId = id;
  const meta = state.images.find(i => i.id === id);
  setModalLoading(+1, `${meta?.name || "Kép"} betöltése…`);
  try {
    modal.imageEl = await loadImage(`/api/image/${id}`);
    modal.imageDims = { w: meta.width, h: meta.height };
    if (autoDefault) {
      modal.transform = await getDefaultTransformForModal(id);
      syncTransformInputs();
    }
    drawModalCanvas();
  } finally {
    setModalLoading(-1);
  }
}

function syncTransformInputs() {
  $("modalScale").value = modal.transform.scale;
  $("modalScaleNum").value = (+modal.transform.scale).toFixed(3);
  $("modalOffsetX").value = Math.round(modal.transform.offset_x);
  $("modalOffsetY").value = Math.round(modal.transform.offset_y);
}

function drawModalCanvas() {
  const ctx = modalCanvas.getContext("2d");
  ctx.clearRect(0, 0, modal.display.w, modal.display.h);
  const v = modal.viewport;
  // Position + size of the full canvas in display pixels:
  const ctl = viewToDisp(0, 0);
  const cW = state.width * v.scale;
  const cH = state.height * v.scale;

  // Faint context: full mask backdrop
  if (state.bgImg) {
    ctx.globalAlpha = 0.22;
    ctx.drawImage(state.bgImg, ctl.x, ctl.y, cW, cH);
    ctx.globalAlpha = 1;
  }

  // Region backdrop tint
  if (modal.regionMaskImg) {
    ctx.save();
    ctx.globalAlpha = 0.24;
    ctx.fillStyle = "#c09868";
    ctx.fillRect(0, 0, modal.display.w, modal.display.h);
    ctx.globalCompositeOperation = "destination-in";
    ctx.drawImage(modal.regionMaskImg, ctl.x, ctl.y, cW, cH);
    ctx.restore();
  }

  // Image: ghost everywhere, then full opacity inside region
  if (modal.imageEl) {
    const itl = viewToDisp(modal.transform.offset_x, modal.transform.offset_y);
    const iw = modal.imageDims.w * modal.transform.scale * v.scale;
    const ih = modal.imageDims.h * modal.transform.scale * v.scale;
    ctx.globalAlpha = 0.22;
    ctx.drawImage(modal.imageEl, itl.x, itl.y, iw, ih);
    ctx.globalAlpha = 1;

    if (modal.regionMaskImg) {
      const tmp = document.createElement("canvas");
      tmp.width = modal.display.w;
      tmp.height = modal.display.h;
      const tctx = tmp.getContext("2d");
      tctx.drawImage(modal.imageEl, itl.x, itl.y, iw, ih);
      tctx.globalCompositeOperation = "destination-in";
      tctx.drawImage(modal.regionMaskImg, ctl.x, ctl.y, cW, cH);
      ctx.drawImage(tmp, 0, 0);
    } else {
      ctx.drawImage(modal.imageEl, itl.x, itl.y, iw, ih);
    }
  }

  // Region bbox outline (Larix gold, dashed) — union bbox in group mode
  const [bx, by, bw, bh] = getModalBbox();
  const btl = viewToDisp(bx, by);
  ctx.strokeStyle = "rgba(192, 152, 104, 0.85)";
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 5]);
  ctx.strokeRect(btl.x + 0.5, btl.y + 0.5, bw * v.scale, bh * v.scale);
  ctx.setLineDash([]);
}

// Modal drag
modalCanvas.addEventListener("mousedown", (e) => {
  if (!modal.imageEl) return;
  const p = clientToCanvas(e, modalCanvas);
  modal.drag = {
    startX: p.x, startY: p.y,
    origOx: modal.transform.offset_x,
    origOy: modal.transform.offset_y,
  };
  modalCanvas.classList.add("grabbing");
});
window.addEventListener("mousemove", (e) => {
  if (!modal.drag) return;
  const p = clientToCanvas(e, modalCanvas);
  const dx = (p.x - modal.drag.startX) / modal.viewport.scale;
  const dy = (p.y - modal.drag.startY) / modal.viewport.scale;
  modal.transform.offset_x = modal.drag.origOx + dx;
  modal.transform.offset_y = modal.drag.origOy + dy;
  syncTransformInputs();
  drawModalCanvas();
});
window.addEventListener("mouseup", () => {
  if (modal.drag) { modal.drag = null; modalCanvas.classList.remove("grabbing"); }
});

modalCanvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  const factor = Math.exp(-e.deltaY * 0.0015);

  // Ctrl/Cmd + wheel → region viewport zoom (zoom the WORK area, not the image)
  if (e.ctrlKey || e.metaKey) {
    const newPct = clamp(modal.viewport.fillPct * factor, 5, 600);
    modal.viewport.fillPct = newPct;
    $("modalViewZoom").value = Math.min(newPct, 200);
    $("modalViewZoomNum").value = Math.round(newPct);
    applyModalViewportZoom();
    drawModalCanvas();
    return;
  }

  // Plain wheel → image zoom around cursor (existing behavior, viewport-aware)
  if (!modal.imageEl) return;
  const newScale = clamp(modal.transform.scale * factor, 0.05, 16);
  const p = clientToCanvas(e, modalCanvas);
  const cv = dispToView(p.x, p.y);
  const k = newScale / modal.transform.scale;
  modal.transform.offset_x = cv.x - (cv.x - modal.transform.offset_x) * k;
  modal.transform.offset_y = cv.y - (cv.y - modal.transform.offset_y) * k;
  modal.transform.scale = newScale;
  syncTransformInputs();
  drawModalCanvas();
}, { passive: false });

// View-zoom slider (the new "Régió nézet" control)
$("modalViewZoom").addEventListener("input", () => {
  const v = parseInt($("modalViewZoom").value, 10);
  modal.viewport.fillPct = v;
  $("modalViewZoomNum").value = v;
  applyModalViewportZoom();
  drawModalCanvas();
});
$("modalViewZoomNum").addEventListener("change", () => {
  const v = clamp(parseInt($("modalViewZoomNum").value, 10) || 50, 5, 1000);
  modal.viewport.fillPct = v;
  if (v <= 200) $("modalViewZoom").value = v;
  applyModalViewportZoom();
  drawModalCanvas();
});

$("modalScale").addEventListener("input", (e) => {
  const v = parseFloat(e.target.value);
  modal.transform.scale = v;
  $("modalScaleNum").value = v.toFixed(3);
  drawModalCanvas();
});
$("modalScaleNum").addEventListener("change", (e) => {
  const v = clamp(parseFloat(e.target.value) || 1, 0.05, 16);
  modal.transform.scale = v;
  $("modalScale").value = v;
  drawModalCanvas();
});
$("modalOffsetX").addEventListener("change", (e) => {
  modal.transform.offset_x = parseFloat(e.target.value) || 0;
  drawModalCanvas();
});
$("modalOffsetY").addEventListener("change", (e) => {
  modal.transform.offset_y = parseFloat(e.target.value) || 0;
  drawModalCanvas();
});

$("modalImageSelect").addEventListener("change", () => onModalImageChange(true));
$("modalUpload").addEventListener("change", async (e) => {
  const f = e.target.files[0]; if (!f) return;
  setModalLoading(+1, `${f.name} feltöltése…`);
  try {
    const id = await uploadImageApi(f);
    if (id) {
      populateModalImageSelect();
      $("modalImageSelect").value = id;
      setModalLoading(0, `${f.name} betöltése a modalba…`);
      await onModalImageChange(true);
      toast(t("toast.image_uploaded"), "success");
    }
  } finally {
    setModalLoading(-1);
  }
  e.target.value = "";
});

$("modalReset").addEventListener("click", async () => {
  if (!modal.imageId) return;
  modal.transform = await getDefaultTransformForModal(modal.imageId);
  syncTransformInputs();
  drawModalCanvas();
});

$("modalUnassign").addEventListener("click", async () => {
  if (modal.regionGroup) {
    const ids = modal.regionGroup.filter(rid => state.assignments[rid]);
    if (!ids.length) { closeModal(); return; }
    const note = persistentToast(t("toast.multi.unassigning", { n: ids.length }));
    setBusy(+1);
    try {
      for (const rid of ids) await unassignRegionApi(rid);
      note.dismiss();
      toast(t("toast.multi.unassigned", { n: ids.length }), "info");
    } finally { setBusy(-1); }
  } else if (modal.region) {
    await unassignRegionApi(modal.region.id);
    toast(t("toast.region_cleared", { n: modal.region.id }), "info");
  }
  state.multiSelection.clear();
  updateMultiActionBar();
  closeModal();
});

$("modalApply").addEventListener("click", async () => {
  if (!modal.imageId) { toast(t("toast.pick_image"), "warning"); return; }
  if (modal.regionGroup) {
    const ids = modal.regionGroup;
    const note = persistentToast(t("toast.multi.assigning", { n: ids.length }));
    setBusy(+1);
    try {
      for (const rid of ids) {
        await assignRegionApi(rid, modal.imageId, modal.transform);
      }
      note.dismiss();
      toast(t("toast.multi.assigned", { n: ids.length }), "success");
      state.multiSelection.clear();
      updateMultiActionBar();
      closeModal();
    } catch (err) {
      note.dismiss();
      toast(err.message || t("toast.multi.assign_err"), "error");
    } finally { setBusy(-1); }
  } else {
    const ok = await assignRegionApi(modal.region.id, modal.imageId, modal.transform);
    if (ok) {
      toast(t("toast.region_updated", { n: modal.region.id }), "success");
      closeModal();
    }
  }
});

$("modalCancel").addEventListener("click", closeModal);
$("modalClose").addEventListener("click", closeModal);
$("modal").addEventListener("click", (e) => {
  if (e.target.id === "modal") closeModal();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && modal.open) closeModal();
});

// ---------------------------------------------------------------------------
// Help modal — short visual guide opened from the topbar (?) button
// ---------------------------------------------------------------------------
const helpModalEl = $("helpModal");
let _helpOpen = false;
function openHelp() {
  if (!helpModalEl) return;
  helpModalEl.classList.remove("hidden");
  _helpOpen = true;
}
function closeHelp() {
  if (!helpModalEl) return;
  helpModalEl.classList.add("hidden");
  _helpOpen = false;
}
$("btnHelp")?.addEventListener("click", openHelp);

// Language picker — segmented flag buttons; persist + re-render dynamic UI
$$(".lang-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    if (window.i18n) window.i18n.setLanguage(btn.dataset.lang);
  });
});
window.addEventListener("i18n:changed", () => {
  // Re-render every list that includes runtime-translated labels / tooltips
  if (typeof renderRegionList === "function") renderRegionList();
  if (typeof renderImageList === "function") renderImageList();
  if (typeof renderLinesList === "function") renderLinesList();
  if (typeof renderTextList === "function") renderTextList();
  if (typeof updateStepsUI === "function") updateStepsUI();
  if (typeof updateMultiActionBar === "function") updateMultiActionBar();
  // The line-toggle button's tooltip flips between hide/show keys — refresh it
  if (typeof setLinesVisible === "function") setLinesVisible(state.linesVisible);
});
$("helpClose")?.addEventListener("click", closeHelp);
$("helpStart")?.addEventListener("click", closeHelp);
helpModalEl?.addEventListener("click", (e) => {
  if (e.target === helpModalEl) closeHelp();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && _helpOpen) closeHelp();
});

// ---------------------------------------------------------------------------
// Style panel: background + effects
// ---------------------------------------------------------------------------
function hexToRgb(hex) {
  hex = (hex || "#000000").replace("#", "");
  if (hex.length === 3) hex = hex.split("").map(c => c + c).join("");
  return [
    parseInt(hex.slice(0, 2), 16),
    parseInt(hex.slice(2, 4), 16),
    parseInt(hex.slice(4, 6), 16),
  ];
}
function rgbToHex([r, g, b]) {
  return "#" + [r, g, b].map(v => Math.max(0, Math.min(255, v | 0))
                                     .toString(16).padStart(2, "0")).join("");
}

function populateBgImageSelect() {
  const sel = $("bgImageSelect");
  if (!sel) return;
  const cur = sel.value;
  sel.innerHTML = '<option value="">— none —</option>';
  for (const im of state.images) {
    if (im._uploading || im._error) continue;
    const opt = document.createElement("option");
    opt.value = im.id;
    opt.textContent = `${im.name} (${im.width}×${im.height})`;
    sel.appendChild(opt);
  }
  sel.value = state.background.image_id || cur || "";
}

let _bgFlushTimer = null;
function flushBackground() {
  if (_bgFlushTimer) clearTimeout(_bgFlushTimer);
  _bgFlushTimer = setTimeout(async () => {
    setBusy(+1);
    try {
      await fetch("/api/set-background", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(state.background),
      });
    } finally {
      setBusy(-1);
    }
    refreshPreview();
  }, 80);
}

let _fxFlushTimer = null;
function flushEffects() {
  if (_fxFlushTimer) clearTimeout(_fxFlushTimer);
  _fxFlushTimer = setTimeout(async () => {
    setBusy(+1);
    try {
      await fetch("/api/set-effects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(state.effects),
      });
    } finally {
      setBusy(-1);
    }
    refreshPreview();
  }, 80);
}

// Background controls — mutually exclusive "Átlátszó | Szín" segmented switch
function setBgType(type, opts = { flush: true }) {
  // Visual segmented state
  $$('.seg-btn[data-bg-type]').forEach(b => b.classList.toggle('active', b.dataset.bgType === type));
  const picker = $("bgColor");
  if (type === "color") {
    picker.disabled = false;
    const rgb = hexToRgb(picker.value);
    state.background.color = [...rgb, 255];
  } else {
    picker.disabled = true;
    state.background.color = null;
  }
  if (opts.flush) flushBackground();
}
$$('.seg-btn[data-bg-type]').forEach(b => {
  b.addEventListener("click", () => setBgType(b.dataset.bgType));
});
$("bgColor").addEventListener("input", (e) => {
  const rgb = hexToRgb(e.target.value);
  state.background.color = [...rgb, 255];
  // Editing the color implies you want "color" mode
  setBgType("color", { flush: false });
  flushBackground();
});
$("bgImageSelect").addEventListener("change", (e) => {
  state.background.image_id = e.target.value || null;
  flushBackground();
});
// Upload a new background image directly from the Style panel
$("bgImageUpload")?.addEventListener("change", async (e) => {
  const f = e.target.files[0]; if (!f) return;
  const id = await uploadImageApi(f);
  if (id) {
    state.background.image_id = id;
    populateBgImageSelect();
    $("bgImageSelect").value = id;
    flushBackground();
    toast(t("toast.bg.image_set"), "success");
  }
  e.target.value = "";
});
$("bgMode").addEventListener("change", (e) => {
  state.background.mode = e.target.value;
  flushBackground();
});

// Effects helper: ties a numeric input + range slider together
function tieSliderNumber(rangeId, numId, set) {
  const r = $(rangeId), n = $(numId);
  if (!r || !n) return;
  const sync = (from, to) => {
    to.value = from.value;
    set(parseFloat(from.value));
  };
  r.addEventListener("input", () => sync(r, n));
  n.addEventListener("change", () => sync(n, r));
}

function tieOpacity(rangeId, labelId, set) {
  const r = $(rangeId), lbl = $(labelId);
  if (!r || !lbl) return;
  const update = () => {
    const v = parseFloat(r.value);
    lbl.textContent = Math.round(v * 100) + "%";
    set(v);
  };
  r.addEventListener("input", update);
  return update;
}

// Drop shadow
$("dsEnable").addEventListener("change", (e) => {
  state.effects.drop_shadow.enabled = e.target.checked;
  // Force-open the details when enabling
  if (e.target.checked) e.target.closest("details").open = true;
  flushEffects();
});
$("dsX").addEventListener("change", (e) => { state.effects.drop_shadow.offset_x = parseInt(e.target.value) || 0; flushEffects(); });
$("dsY").addEventListener("change", (e) => { state.effects.drop_shadow.offset_y = parseInt(e.target.value) || 0; flushEffects(); });
tieSliderNumber("dsBlur", "dsBlurNum", v => { state.effects.drop_shadow.blur = v; flushEffects(); });
$("dsColor").addEventListener("input", (e) => { state.effects.drop_shadow.color = hexToRgb(e.target.value); flushEffects(); });
tieOpacity("dsOpacity", "dsOpacityNum", v => { state.effects.drop_shadow.opacity = v; flushEffects(); });

// Glow
$("glEnable").addEventListener("change", (e) => {
  state.effects.glow.enabled = e.target.checked;
  if (e.target.checked) e.target.closest("details").open = true;
  flushEffects();
});
tieSliderNumber("glBlur", "glBlurNum", v => { state.effects.glow.blur = v; flushEffects(); });
$("glColor").addEventListener("input", (e) => { state.effects.glow.color = hexToRgb(e.target.value); flushEffects(); });
tieOpacity("glOpacity", "glOpacityNum", v => { state.effects.glow.opacity = v; flushEffects(); });

// Sync UI inputs to current state.effects (used at boot)
function syncEffectInputsFromState() {
  const ds = state.effects.drop_shadow;
  $("dsEnable").checked = !!ds.enabled;
  $("dsX").value = ds.offset_x | 0;
  $("dsY").value = ds.offset_y | 0;
  $("dsBlur").value = ds.blur; $("dsBlurNum").value = ds.blur;
  $("dsColor").value = rgbToHex(ds.color);
  $("dsOpacity").value = ds.opacity;
  $("dsOpacityNum").textContent = Math.round(ds.opacity * 100) + "%";

  const gl = state.effects.glow;
  $("glEnable").checked = !!gl.enabled;
  $("glBlur").value = gl.blur; $("glBlurNum").value = gl.blur;
  $("glColor").value = rgbToHex(gl.color);
  $("glOpacity").value = gl.opacity;
  $("glOpacityNum").textContent = Math.round(gl.opacity * 100) + "%";
}

function syncBackgroundInputsFromState() {
  if (state.background.color) {
    $("bgColor").value = rgbToHex(state.background.color);
    setBgType("color", { flush: false });
  } else {
    setBgType("transparent", { flush: false });
  }
  $("bgMode").value = state.background.mode || "cover";
  populateBgImageSelect();
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
setTool("draw");
updateStepsUI();
syncEffectInputsFromState();
syncBackgroundInputsFromState();
setStatus(t("status.boot"));

(async function boot() {
  try {
    const res = await fetch("/api/state");
    const s = await res.json();
    if (s.background) state.background = { ...state.background, ...s.background };
    if (s.effects) state.effects = { ...state.effects, ...s.effects };
    syncEffectInputsFromState();
    syncBackgroundInputsFromState();

    if (s.has_mask) {
      state.width = s.width;
      state.height = s.height;
      state.hasMask = true;
      $("number").value = s.number;
      $("canvasW").value = s.width;
      $("canvasH").value = s.height;
      $("padding").value = s.padding;
      state.regions = s.regions || [];
      state.regionById = Object.fromEntries(state.regions.map(r => [r.id, r]));
      state.images = s.images || [];
      state.lines = s.lines || [];
      state.texts = s.texts || [];
      state.assignments = {};
      for (const a of (s.assignments || [])) {
        state.assignments[a.region_id] = {
          image_id: a.image_id, offset_x: a.offset_x, offset_y: a.offset_y, scale: a.scale,
        };
      }
      await refreshPreview(true);
      applyDisplayLayout();
      renderImageList();
      renderRegionList();
      renderTextList();
      populateBgImageSelect();
      updateStepsUI();
      setStatus(state.regions.length
        ? t("status.session_loaded")
        : t("status.mask_loaded"));
    }
  } catch (_) { /* fresh start */ }
})();
