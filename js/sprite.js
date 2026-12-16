// A pixel-art sprite editor: draw small images and animations and save them as PNG files in the
// project (an animation becomes a horizontal sprite sheet, one frame after another).
//
// Tools: pencil, eraser, fill, line, rectangle, ellipse, color picker and move, with mirror
// drawing, frames with onion skin, an animation preview, undo and redo.

/* ---------------- pure helpers (tested on their own) ---------------- */

/** Flood fill from (x, y) on RGBA pixels (4-way). Returns the number of pixels changed. */
export function floodFill(px, w, h, x, y, rgba) {
  const u = new Uint32Array(px.buffer, px.byteOffset, w * h);
  const target = u[y * w + x], repl = packColor(rgba);
  if (target === repl) return 0;
  const stack = [y * w + x];
  let n = 0;
  while (stack.length) {
    const i = stack.pop();
    if (u[i] !== target) continue;
    u[i] = repl; n++;
    const cx = i % w, cy = (i / w) | 0;
    if (cx > 0) stack.push(i - 1);
    if (cx < w - 1) stack.push(i + 1);
    if (cy > 0) stack.push(i - w);
    if (cy < h - 1) stack.push(i + w);
  }
  return n;
}
const PACK = new Uint32Array(1), PACK8 = new Uint8Array(PACK.buffer);
/** RGBA bytes as one number in the machine's byte order (to compare with a Uint32Array view). */
export function packColor([r, g, b, a]) { PACK8[0] = r; PACK8[1] = g; PACK8[2] = b; PACK8[3] = a; return PACK[0]; }

/** The points of a line (Bresenham). */
export function linePoints(x0, y0, x1, y1) {
  const pts = [], dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let e = dx + dy;
  for (;;) {
    pts.push([x0, y0]);
    if (x0 === x1 && y0 === y1) return pts;
    const e2 = 2 * e;
    if (e2 >= dy) { e += dy; x0 += sx; }
    if (e2 <= dx) { e += dx; y0 += sy; }
  }
}
/** The outline (or the whole area) of a rectangle between two corners. */
export function rectPoints(x0, y0, x1, y1, filled) {
  const pts = [], [ax, bx] = [Math.min(x0, x1), Math.max(x0, x1)], [ay, by] = [Math.min(y0, y1), Math.max(y0, y1)];
  for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) if (filled || x === ax || x === bx || y === ay || y === by) pts.push([x, y]);
  return pts;
}
/** An ellipse inside the box between two corners (outline or filled). */
export function ellipsePoints(x0, y0, x1, y1, filled) {
  const [ax, bx] = [Math.min(x0, x1), Math.max(x0, x1)], [ay, by] = [Math.min(y0, y1), Math.max(y0, y1)];
  const cx = (ax + bx) / 2, cy = (ay + by) / 2, rx = (bx - ax) / 2 + 0.5, ry = (by - ay) / 2 + 0.5;
  const inside = (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
  const pts = [];
  for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) {
    if (!inside(x, y)) continue;
    if (filled || !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1)) pts.push([x, y]);
  }
  return pts;
}
/** Frames side by side in one image (a sprite sheet). */
export function joinFrames(frames, w, h) {
  const out = new Uint8ClampedArray(w * frames.length * h * 4);
  frames.forEach((f, k) => { for (let y = 0; y < h; y++) out.set(f.subarray(y * w * 4, (y + 1) * w * 4), (y * w * frames.length + k * w) * 4); });
  return out;
}
/** Cut a sprite sheet into frames of fw × h. */
export function splitFrames(px, W, h, fw) {
  const n = Math.floor(W / fw), frames = [];
  for (let k = 0; k < n; k++) { const f = new Uint8ClampedArray(fw * h * 4); for (let y = 0; y < h; y++) f.set(px.subarray((y * W + k * fw) * 4, (y * W + k * fw + fw) * 4), y * fw * 4); frames.push(f); }
  return frames;
}
/** Shift pixels by (dx, dy), wrapping around the edges. */
export function shiftPixels(px, w, h, dx, dy) {
  const out = new Uint8ClampedArray(px.length), src = new Uint32Array(px.buffer, px.byteOffset, w * h), dst = new Uint32Array(out.buffer);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) dst[((y + dy + h * 64) % h) * w + ((x + dx + w * 64) % w)] = src[y * w + x];
  return out;
}
/** Copy pixels into a canvas of a new size (kept at the top left). */
export function resizePixels(px, w, h, nw, nh) {
  const out = new Uint8ClampedArray(nw * nh * 4);
  for (let y = 0; y < Math.min(h, nh); y++) out.set(px.subarray(y * w * 4, (y * w + Math.min(w, nw)) * 4), y * nw * 4);
  return out;
}

// A 32-color palette: greys, then warm to cool hues in a darker and a lighter shade.
export const PALETTE = [
  "#000000", "#1c1b24", "#3d3b4a", "#6b6878", "#a29fae", "#d8d5e0", "#ffffff", "#5a2d1e",
  "#8c4a2f", "#c77b4a", "#f0b27a", "#7a1f2b", "#c0303f", "#f2606b", "#a35a0a", "#e8920c",
  "#ffd23f", "#fff3a3", "#2f5d1f", "#4f9a2c", "#9bd94a", "#164a4a", "#1f8a7a", "#5fd3c0",
  "#1d2f6f", "#2f5fd0", "#6aa8ff", "#bfe0ff", "#3b1f5e", "#7a3fb0", "#c77dff", "#ff8ad8",
];
const hexToRgba = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16), 255];
const rgbaToHex = ([r, g, b]) => "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");

/** Encode RGBA pixels as PNG bytes (through a canvas). */
async function encodePng(px, w, h) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  c.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(px), w, h), 0, 0);
  const blob = await new Promise((r) => c.toBlob(r, "image/png"));
  return new Uint8Array(await blob.arrayBuffer());
}
/** Decode image bytes to { px, w, h }. */
async function decodeImage(bytes, type) {
  const bmp = await createImageBitmap(new Blob([bytes], { type }));
  const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height;
  const cx = c.getContext("2d"); cx.drawImage(bmp, 0, 0);
  return { px: cx.getImageData(0, 0, bmp.width, bmp.height).data, w: bmp.width, h: bmp.height };
}

const TOOLS = [
  ["pencil", "Pencil", "B"], ["eraser", "Eraser", "E"], ["fill", "Fill", "G"], ["line", "Line", "L"],
  ["rect", "Rectangle", "R"], ["ellipse", "Ellipse", "O"], ["picker", "Pick a color", "I"], ["move", "Move pixels (wraps around)", "M"],
];
const TOOL_ICON = {
  pencil: '<path d="M3 13l1-3.5 6.5-6.5 2.5 2.5L6.5 12z"/><path d="M9.5 4l2.5 2.5"/>',
  eraser: '<path d="M6 13h7"/><path d="M2.5 9.5 8 4l4 4-4.5 4.5h-2z"/>',
  fill: '<path d="M3 8l5-5 5 5-5 5z"/><path d="M13 10.5c.8 1 1.2 1.7 1.2 2.2a1.2 1.2 0 0 1-2.4 0c0-.5.4-1.2 1.2-2.2z"/>',
  line: '<path d="M3 13 13 3"/>',
  rect: '<rect x="3" y="4" width="10" height="8" rx=".5"/>',
  ellipse: '<ellipse cx="8" cy="8" rx="5.5" ry="4.5"/>',
  picker: '<path d="M9.5 3.5l3 3M11 2a1.4 1.4 0 0 1 2 2l-1 1-2-2z"/><path d="M10 5 4 11l-.5 2 2-.5L11.5 7"/>',
  move: '<path d="M8 2v12M2 8h12M8 2 6.5 3.5M8 2l1.5 1.5M8 14l-1.5-1.5M8 14l1.5-1.5M2 8l1.5-1.5M2 8l1.5 1.5M14 8l-1.5-1.5M14 8l-1.5 1.5"/>',
};
const svg = (d) => `<svg class="icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;

export function createSprite(A) {
  const { h, toast, icon } = A;
  let S = null;

  /* ---------- a small dialog inside the editor (the app's own dialogs would replace this window) ---------- */
  function ask({ title, message, value, buttons }) {
    return new Promise((resolve) => {
      const input = value != null ? h("input", { value, spellcheck: "false" }) : null;
      let done = false;
      const finish = (v) => { if (done) return; done = true; box.remove(); S?.root.focus(); resolve(v); };
      const primary = buttons.find((b) => b.primary) || buttons[buttons.length - 1];
      const pick = (b) => finish(input && b === primary ? input.value.trim() : b.value ?? null);
      const box = h("div", { class: "spr-ask" },
        h("div", { class: "spr-ask-box", role: "dialog" },
          h("div", { class: "spr-ask-title" }, title),
          message ? h("p", {}, message) : null, input,
          h("div", { class: "spr-ask-foot" }, ...buttons.map((b) => h("button", { class: "btn sm" + (b.primary ? " primary" : ""), onclick: () => pick(b) }, b.label)))));
      box.addEventListener("keydown", (e) => {
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finish(null); }
        else if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); pick(primary); }
        else e.stopPropagation();
      });
      box.addEventListener("mousedown", (e) => { if (e.target === box) finish(null); });
      S.root.append(box);
      (input || box.querySelector(".primary") || box.querySelector("button")).focus();
      input?.select();
    });
  }
  /** Close the window, asking first when there are unsaved changes. */
  async function close() {
    if (!S) return;
    if (S.doc.dirty) {
      const v = await ask({ title: "Unsaved sprite", message: "Save your changes before closing?", buttons: [{ label: "Cancel" }, { label: "Discard", value: "discard" }, { label: "Save", value: "save", primary: true }] });
      if (!v) return;
      if (v === "save" && !(await save())) return;
      if (S) S.doc.dirty = false;
    }
    A.closeModal();
  }

  /* ---------- the document ---------- */
  function newDoc(w, h_, path, frames) {
    return { w, h: h_, path, frames: frames || [new Uint8ClampedArray(w * h_ * 4)], cur: 0, undo: [], redo: [], dirty: false };
  }
  const frame = () => S.doc.frames[S.doc.cur];
  function snapshot() {
    const d = S.doc;
    d.undo.push({ frames: d.frames.map((f) => f.slice()), cur: d.cur, w: d.w, h: d.h });
    if (d.undo.length > 120) d.undo.shift();
    d.redo = [];
    d.dirty = true;
  }
  function restore(from, to) {
    const d = S.doc, s = from.pop();
    if (!s) return;
    to.push({ frames: d.frames.map((f) => f.slice()), cur: d.cur, w: d.w, h: d.h });
    Object.assign(d, { frames: s.frames, cur: Math.min(s.cur, s.frames.length - 1), w: s.w, h: s.h });
    d.dirty = true;
    layout(); renderFrames(); draw();
  }

  /* ---------- drawing ---------- */
  function setPx(px, x, y, rgba) {
    const d = S.doc;
    const put = (X, Y) => { if (X < 0 || Y < 0 || X >= d.w || Y >= d.h) return; px.set(rgba, (Y * d.w + X) * 4); };
    put(x, y);
    if (S.mirrorX) put(d.w - 1 - x, y);
    if (S.mirrorY) put(x, d.h - 1 - y);
    if (S.mirrorX && S.mirrorY) put(d.w - 1 - x, d.h - 1 - y);
  }
  const paintColor = (button) => (S.tool === "eraser" || button === 2 ? [0, 0, 0, 0] : S.color);
  function shapePoints(x0, y0, x1, y1) {
    if (S.tool === "line") return linePoints(x0, y0, x1, y1);
    if (S.tool === "rect") return rectPoints(x0, y0, x1, y1, S.filled);
    return ellipsePoints(x0, y0, x1, y1, S.filled);
  }
  function cellAt(e) {
    const r = S.canvas.getBoundingClientRect();
    return [Math.floor(((e.clientX - r.left) / r.width) * S.doc.w), Math.floor(((e.clientY - r.top) / r.height) * S.doc.h)];
  }
  function onDown(e) {
    if (e.button !== 0 && e.button !== 2) return;
    e.preventDefault();
    S.canvas.setPointerCapture(e.pointerId);
    const [x, y] = cellAt(e), d = S.doc;
    if (S.tool === "picker" || e.altKey) {
      if (x >= 0 && y >= 0 && x < d.w && y < d.h) { const i = (y * d.w + x) * 4, f = frame(); setColor([f[i], f[i + 1], f[i + 2], f[i + 3]]); }
      return;
    }
    snapshot();
    const col = paintColor(e.button);
    S.drag = { x0: x, y0: y, last: [x, y], col, base: frame().slice() };
    if (S.tool === "fill") { if (x >= 0 && y >= 0 && x < d.w && y < d.h) floodFill(frame(), d.w, d.h, x, y, col); S.drag = null; renderFrames(); draw(); return; }
    if (S.tool === "pencil" || S.tool === "eraser") setPx(frame(), x, y, col);
    draw();
  }
  function onMove(e) {
    const [x, y] = cellAt(e);
    S.hover = [x, y];
    S.posLabel.textContent = x >= 0 && y >= 0 && x < S.doc.w && y < S.doc.h ? `${x}, ${y}` : "";
    const g = S.drag;
    if (!g) return draw();
    if (S.tool === "pencil" || S.tool === "eraser") { for (const [px, py] of linePoints(g.last[0], g.last[1], x, y)) setPx(frame(), px, py, g.col); g.last = [x, y]; }
    else if (S.tool === "move") { S.doc.frames[S.doc.cur] = shiftPixels(g.base, S.doc.w, S.doc.h, x - g.x0, y - g.y0); }
    else if (["line", "rect", "ellipse"].includes(S.tool)) { const f = frame(); f.set(g.base); for (const [px, py] of shapePoints(g.x0, g.y0, x, y)) setPx(f, px, py, g.col); }
    draw();
  }
  function onUp() { if (!S.drag) return; S.drag = null; renderFrames(); draw(); }

  /* ---------- rendering ---------- */
  function layout() {
    const d = S.doc, box = S.stage.getBoundingClientRect();
    const fit = Math.max(1, Math.floor(Math.min((box.width - 24) / d.w, (box.height - 24) / d.h)));
    const z = S.zoom || Math.min(fit, 40);
    S.scale = z;
    S.canvas.width = d.w * z; S.canvas.height = d.h * z;
    S.canvas.style.width = d.w * z + "px"; S.canvas.style.height = d.h * z + "px";
    S.sizeLabel.textContent = `${d.w} × ${d.h}`;
    S.zoomLabel.textContent = z + "×";
  }
  let scratch = null;
  function pixelsCanvas(px, w, h_) {
    scratch ||= document.createElement("canvas");
    if (scratch.width !== w || scratch.height !== h_) { scratch.width = w; scratch.height = h_; }
    scratch.getContext("2d").putImageData(new ImageData(px, w, h_), 0, 0);
    return scratch;
  }
  function draw() {
    if (!S) return;
    const d = S.doc, z = S.scale, cx = S.canvas.getContext("2d");
    cx.imageSmoothingEnabled = false;
    // checkerboard for transparency
    const light = getComputedStyle(document.documentElement).getPropertyValue("--bg-2") || "#222";
    cx.fillStyle = light; cx.fillRect(0, 0, d.w * z, d.h * z);
    cx.fillStyle = "rgba(128,128,128,.18)";
    const cs = Math.max(z / 2, 4);
    for (let y = 0; y < d.h * z; y += cs) for (let x = (Math.round(y / cs) % 2) * cs; x < d.w * z; x += cs * 2) cx.fillRect(x, y, cs, cs);
    if (S.onion && d.cur > 0) { cx.globalAlpha = 0.28; cx.drawImage(pixelsCanvas(d.frames[d.cur - 1], d.w, d.h), 0, 0, d.w * z, d.h * z); cx.globalAlpha = 1; }
    cx.drawImage(pixelsCanvas(frame(), d.w, d.h), 0, 0, d.w * z, d.h * z);
    if (S.grid && z >= 6) {
      cx.strokeStyle = "rgba(128,128,128,.28)"; cx.lineWidth = 1; cx.beginPath();
      for (let x = 1; x < d.w; x++) { cx.moveTo(x * z + 0.5, 0); cx.lineTo(x * z + 0.5, d.h * z); }
      for (let y = 1; y < d.h; y++) { cx.moveTo(0, y * z + 0.5); cx.lineTo(d.w * z, y * z + 0.5); }
      cx.stroke();
    }
    if (S.mirrorX || S.mirrorY) {
      cx.strokeStyle = "rgba(76,141,255,.6)"; cx.setLineDash([4, 4]); cx.beginPath();
      if (S.mirrorX) { cx.moveTo(d.w * z / 2, 0); cx.lineTo(d.w * z / 2, d.h * z); }
      if (S.mirrorY) { cx.moveTo(0, d.h * z / 2); cx.lineTo(d.w * z, d.h * z / 2); }
      cx.stroke(); cx.setLineDash([]);
    }
    const hv = S.hover;
    if (hv && !S.drag && hv[0] >= 0 && hv[1] >= 0 && hv[0] < d.w && hv[1] < d.h) { cx.strokeStyle = "rgba(255,255,255,.8)"; cx.strokeRect(hv[0] * z + 0.5, hv[1] * z + 0.5, z - 1, z - 1); }
    drawThumb(d.cur);
    S.title.textContent = (d.path ? d.path.split("/").pop() : "Untitled sprite") + (d.dirty ? " •" : "");
  }
  function drawThumb(i) {
    const c = S.framesBox.children[i]?.querySelector("canvas");
    if (!c) return;
    const d = S.doc, cx = c.getContext("2d");
    cx.clearRect(0, 0, c.width, c.height); cx.imageSmoothingEnabled = false;
    cx.drawImage(pixelsCanvas(d.frames[i], d.w, d.h), 0, 0, c.width, c.height);
  }
  function renderFrames() {
    const d = S.doc;
    S.framesBox.replaceChildren(...d.frames.map((_, i) => {
      const s = Math.min(48 / d.w, 48 / d.h);
      const c = h("canvas", { width: Math.max(1, Math.round(d.w * s)), height: Math.max(1, Math.round(d.h * s)) });
      const el = h("button", { class: "spr-frame" + (i === d.cur ? " on" : ""), title: `Frame ${i + 1}`, onclick: () => { d.cur = i; renderFrames(); draw(); } }, c, h("span", {}, String(i + 1)));
      return el;
    }));
    d.frames.forEach((_, i) => drawThumb(i));
    S.frameLabel.textContent = `Frame ${d.cur + 1} of ${d.frames.length}`;
  }
  function animate() {
    if (!S) return;
    const d = S.doc, c = S.anim, now = performance.now();
    const k = d.frames.length > 1 ? Math.floor(now / (1000 / S.fps)) % d.frames.length : d.cur;
    const s = Math.max(1, Math.floor(Math.min(96 / d.w, 96 / d.h)));
    if (c.width !== d.w * s || c.height !== d.h * s) { c.width = d.w * s; c.height = d.h * s; }
    const cx = c.getContext("2d"); cx.imageSmoothingEnabled = false; cx.clearRect(0, 0, c.width, c.height);
    cx.drawImage(pixelsCanvas(d.frames[k], d.w, d.h), 0, 0, c.width, c.height);
    S.raf = requestAnimationFrame(animate);
  }

  /* ---------- palette and tools ---------- */
  function setColor(rgba) {
    S.color = rgba;
    S.colorInput.value = rgbaToHex(rgba);
    S.swatch.style.background = rgba[3] ? rgbaToHex(rgba) : "";
    S.swatch.classList.toggle("clear", !rgba[3]);
    for (const b of S.palBox.children) b.classList.toggle("on", b.dataset.c === (rgba[3] ? rgbaToHex(rgba) : "clear"));
    if (S.tool === "picker" || S.tool === "eraser") setTool("pencil");
  }
  function setTool(t) {
    S.tool = t;
    for (const b of S.toolBox.children) b.classList.toggle("on", b.dataset.t === t);
    S.canvas.style.cursor = t === "move" ? "move" : "crosshair";
  }
  function toggle(name, btn) { S[name] = !S[name]; btn.classList.toggle("on", S[name]); draw(); }

  /* ---------- frames ---------- */
  function addFrame(copy) { snapshot(); const d = S.doc; d.frames.splice(d.cur + 1, 0, copy ? frame().slice() : new Uint8ClampedArray(d.w * d.h * 4)); d.cur++; renderFrames(); draw(); }
  function deleteFrame() { const d = S.doc; if (d.frames.length < 2) { snapshot(); d.frames[0] = new Uint8ClampedArray(d.w * d.h * 4); } else { snapshot(); d.frames.splice(d.cur, 1); d.cur = Math.min(d.cur, d.frames.length - 1); } renderFrames(); draw(); }
  function moveFrame(dir) { const d = S.doc, j = d.cur + dir; if (j < 0 || j >= d.frames.length) return; snapshot(); [d.frames[d.cur], d.frames[j]] = [d.frames[j], d.frames[d.cur]]; d.cur = j; renderFrames(); draw(); }
  function flip(axis) {
    snapshot();
    const d = S.doc, f = frame(), u = new Uint32Array(f.buffer, f.byteOffset, d.w * d.h), copy = u.slice();
    for (let y = 0; y < d.h; y++) for (let x = 0; x < d.w; x++) u[y * d.w + x] = axis === "x" ? copy[y * d.w + (d.w - 1 - x)] : copy[(d.h - 1 - y) * d.w + x];
    renderFrames(); draw();
  }
  async function resize() {
    const d = S.doc;
    const v = await ask({ title: "Canvas size", message: "Width × height in pixels (1 to 256). Pixels stay at the top left.", value: `${d.w}x${d.h}`, buttons: [{ label: "Cancel" }, { label: "Resize", primary: true }] });
    const m = v && /^\s*(\d+)\s*[x×*, ]\s*(\d+)\s*$/i.exec(v);
    if (!v) return;
    if (!m || +m[1] < 1 || +m[2] < 1 || +m[1] > 256 || +m[2] > 256) return toast("Give a size like 32x32, up to 256x256", "warn");
    snapshot();
    const nw = +m[1], nh = +m[2];
    d.frames = d.frames.map((f) => resizePixels(f, d.w, d.h, nw, nh));
    d.w = nw; d.h = nh;
    layout(); renderFrames(); draw();
  }

  /* ---------- saving ---------- */
  async function save(asNew = false) {
    const d = S.doc;
    let path = d.path;
    if (!path || asNew) {
      const v = await ask({ title: "Save sprite", message: d.frames.length > 1 ? `The ${d.frames.length} frames are saved side by side in one PNG (a sprite sheet of ${d.w}×${d.h} frames).` : "A PNG file in the project.", value: path || "sprites/sprite.png", buttons: [{ label: "Cancel" }, { label: "Save", primary: true }] });
      if (!v) return false;
      path = v.trim().replace(/^\/+/, "");
      if (!/\.png$/i.test(path)) path += ".png";
      if (A.currentFiles()[path] != null) { toast(`${path} is a text file`, "warn"); return false; }
    }
    const px = d.frames.length > 1 ? joinFrames(d.frames, d.w, d.h) : d.frames[0];
    const bytes = await encodePng(px, d.w * d.frames.length, d.h);
    await A.addAssets({ [path]: bytes });
    d.path = path; d.dirty = false;
    draw();
    toast(d.frames.length > 1 ? `Saved ${path}: ${d.frames.length} frames of ${d.w}×${d.h}` : `Saved ${path}`, "ok");
    return true;
  }

  /* ---------- the window ---------- */
  function show(doc) {
    if (S) A.closeModal();
    const tb = (t, title, on, extra = {}) => h("button", { class: "btn icon sm spr-tb", title, onclick: on, ...extra }, t);
    const canvas = h("canvas", { class: "spr-canvas" });
    const stage = h("div", { class: "spr-stage" }, canvas);
    const toolBox = h("div", { class: "spr-tools" }, ...TOOLS.map(([id, name, key]) => {
      const b = h("button", { class: "btn icon sm spr-tb", title: `${name} (${key})`, onclick: () => setTool(id) });
      b.dataset.t = id; b.innerHTML = svg(TOOL_ICON[id]); return b;
    }));
    const swatch = h("span", { class: "spr-swatch" });
    const colorInput = h("input", { type: "color", class: "spr-color", title: "Any color", oninput: (e) => setColor(hexToRgba(e.target.value)) });
    const palBox = h("div", { class: "spr-palette" },
      ...["clear", ...PALETTE].map((c) => { const b = h("button", { class: "spr-pal" + (c === "clear" ? " clear" : ""), title: c === "clear" ? "Transparent" : c, onclick: () => setColor(c === "clear" ? [0, 0, 0, 0] : hexToRgba(c)) }); if (c !== "clear") b.style.background = c; b.dataset.c = c; return b; }));
    const mk = (label, title, name) => { const b = h("button", { class: "btn sm spr-toggle", title }, label); b.onclick = () => toggle(name, b); return b; };
    const gridBtn = mk("Grid", "Show the pixel grid", "grid"), mxBtn = mk("Mirror ↔", "Draw mirrored left and right", "mirrorX"), myBtn = mk("Mirror ↕", "Draw mirrored top and bottom", "mirrorY"), onionBtn = mk("Onion", "Show the previous frame faintly", "onion"), fillBtn = mk("Filled", "Rectangles and ellipses are filled", "filled");
    const framesBox = h("div", { class: "spr-frames" });
    const anim = h("canvas", { class: "spr-anim" });
    const fpsInput = h("input", { type: "number", min: 1, max: 60, value: 8, class: "spr-fps", title: "Frames per second", oninput: (e) => { S.fps = Math.max(1, Math.min(60, +e.target.value || 8)); } });
    const title = h("span", { class: "spr-title" }), sizeLabel = h("span", { class: "muted small" }), zoomLabel = h("span", { class: "muted small" }), posLabel = h("span", { class: "muted small spr-pos" }), frameLabel = h("span", { class: "muted small" });
    const zoomBy = (k) => { S.zoom = Math.max(1, Math.min(64, (S.zoom || S.scale) + k * Math.max(1, Math.round((S.zoom || S.scale) / 6)))); layout(); draw(); };
    const root = h("div", { class: "modal spr-modal", tabindex: "-1" },
      h("div", { class: "modal-head spr-head" }, title, sizeLabel, zoomLabel,
        h("span", { class: "spr-head-acts" },
          h("button", { class: "btn sm", title: "Undo (Ctrl+Z)", onclick: () => restore(S.doc.undo, S.doc.redo) }, "Undo"),
          h("button", { class: "btn sm", title: "Redo (Ctrl+Y)", onclick: () => restore(S.doc.redo, S.doc.undo) }, "Redo"),
          h("button", { class: "btn sm", title: "Change the canvas size", onclick: resize }, "Size…"),
          h("button", { class: "btn sm", title: "Zoom out (-)", onclick: () => zoomBy(-1) }, "−"),
          h("button", { class: "btn sm", title: "Zoom in (+)", onclick: () => zoomBy(1) }, "+"),
          h("button", { class: "btn sm", title: "Save as a new file", onclick: () => save(true) }, "Save As…"),
          h("button", { class: "btn sm primary", title: "Save (Ctrl+S)", onclick: () => save() }, "Save"),
          h("button", { class: "btn icon sm", title: "Close (Esc)", onclick: close }, icon("close")))),
      h("div", { class: "spr-body" },
        h("div", { class: "spr-side" }, toolBox,
          h("div", { class: "spr-current" }, swatch, colorInput),
          palBox,
          h("div", { class: "spr-opts" }, gridBtn, fillBtn, mxBtn, myBtn, onionBtn,
            h("button", { class: "btn sm", title: "Flip this frame left to right", onclick: () => flip("x") }, "Flip ↔"),
            h("button", { class: "btn sm", title: "Flip this frame top to bottom", onclick: () => flip("y") }, "Flip ↕"))),
        stage,
        h("div", { class: "spr-right" },
          h("div", { class: "spr-anim-box" }, anim, h("label", { class: "muted small" }, "Speed ", fpsInput, " fps")),
          frameLabel,
          h("div", { class: "spr-frame-acts" },
            h("button", { class: "btn sm", title: "A new empty frame after this one", onclick: () => addFrame(false) }, "New"),
            h("button", { class: "btn sm", title: "A copy of this frame after it", onclick: () => addFrame(true) }, "Copy"),
            h("button", { class: "btn sm", title: "Move this frame earlier", onclick: () => moveFrame(-1) }, "←"),
            h("button", { class: "btn sm", title: "Move this frame later", onclick: () => moveFrame(1) }, "→"),
            h("button", { class: "btn sm", title: "Delete this frame", onclick: deleteFrame }, "Delete")),
          framesBox, posLabel)));
    S = { doc, root, canvas, stage, toolBox, palBox, swatch, colorInput, framesBox, anim, title, sizeLabel, zoomLabel, posLabel, frameLabel, tool: "pencil", color: hexToRgba("#000000"), grid: true, mirrorX: false, mirrorY: false, onion: false, filled: false, fps: 8, zoom: 0, scale: 1, drag: null, hover: null, raf: 0 };
    gridBtn.classList.add("on");
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    canvas.addEventListener("pointerleave", () => { S.hover = null; posLabel.textContent = ""; if (!S.drag) draw(); });
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    stage.addEventListener("wheel", (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoomBy(e.deltaY < 0 ? 1 : -1); }, { passive: false });
    root.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !e.target.closest(".spr-ask")) { e.preventDefault(); e.stopPropagation(); if (S.drag) { frame().set(S.drag.base); S.drag = null; draw(); } else close(); return; }
      if (e.target.tagName === "INPUT" || e.target.closest(".spr-ask")) return;
      const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
      if (mod && k === "z" && !e.shiftKey) { e.preventDefault(); restore(S.doc.undo, S.doc.redo); }
      else if (mod && (k === "y" || (k === "z" && e.shiftKey))) { e.preventDefault(); restore(S.doc.redo, S.doc.undo); }
      else if (mod && k === "s") { e.preventDefault(); e.stopPropagation(); save(); }
      else if (!mod && !e.altKey) {
        const t = TOOLS.find((x) => x[2].toLowerCase() === k);
        if (t) setTool(t[0]);
        else if (k === "+" || k === "=") zoomBy(1);
        else if (k === "-") zoomBy(-1);
        else if (k === "arrowleft" || k === ",") { S.doc.cur = (S.doc.cur + S.doc.frames.length - 1) % S.doc.frames.length; renderFrames(); draw(); }
        else if (k === "arrowright" || k === ".") { S.doc.cur = (S.doc.cur + 1) % S.doc.frames.length; renderFrames(); draw(); }
        else return;
        e.preventDefault();
      }
    }, true);
    const ro = new ResizeObserver(() => { if (S && !S.zoom) { layout(); draw(); } });
    A.openModal(root, async () => {
      ro.disconnect(); cancelAnimationFrame(S?.raf);
      const was = S; S = null;
      // Closed by clicking outside with unsaved changes: open it again rather than lose the drawing.
      if (was?.doc.dirty) { toast("The sprite has unsaved changes: save or discard them first", "info"); show(was.doc); }
    });
    ro.observe(stage);
    setColor(hexToRgba("#000000")); setTool("pencil");
    requestAnimationFrame(() => { layout(); renderFrames(); draw(); root.focus(); });
    S.raf = requestAnimationFrame(animate);
  }

  async function newSprite() {
    const v = await A.promptDialog({ title: "New sprite", message: "Width × height in pixels (up to 256). 16x16 and 32x32 suit most game sprites.", value: "16x16", okLabel: "Create" });
    if (!v) return;
    const m = /^\s*(\d+)\s*(?:[x×*, ]\s*(\d+))?\s*$/i.exec(v);
    const w = m ? +m[1] : 0, hh = m ? +(m[2] || m[1]) : 0;
    if (!w || !hh || w > 256 || hh > 256) return toast("Give a size like 16x16, up to 256x256", "warn");
    show(newDoc(w, hh, null));
  }
  async function editImage(path) {
    if (!path) {
      const imgs = Object.keys(A.assetFiles()).filter((p) => /\.(png|gif|bmp|webp)$/i.test(p));
      if (!imgs.length) return newSprite();
      return A.quickPick({ placeholder: "Edit which image as pixel art?", source: () => [{ label: "New sprite…", run: newSprite }, ...imgs.map((p) => ({ label: p, run: () => editImage(p) }))] });
    }
    const bytes = A.assetFiles()[path];
    if (!bytes) return toast("That image is still loading. Try again in a moment.", "info");
    let img;
    try { img = await decodeImage(bytes, /\.png$/i.test(path) ? "image/png" : "image/" + path.split(".").pop()); }
    catch (_) { return toast("Could not read that image", "error"); }
    if (img.w > 1024 || img.h > 256) return toast(`${path} is ${img.w}×${img.h}: the pixel editor works on images up to 256 pixels high`, "warn", 6000);
    let fw = img.w;
    if (img.w > img.h && img.w % img.h === 0 && img.h <= 256) fw = img.h; // a strip of square frames
    if (fw > 256) return toast(`${path} is ${img.w}×${img.h}: frames can be up to 256 pixels wide`, "warn", 6000);
    const frames = fw === img.w ? [new Uint8ClampedArray(img.px)] : splitFrames(new Uint8ClampedArray(img.px), img.w, img.h, fw);
    if (frames.length > 1) toast(`Opened as ${frames.length} frames of ${fw}×${img.h}`, "info");
    show(newDoc(fw, img.h, /\.png$/i.test(path) ? path : path.replace(/\.\w+$/, ".png"), frames));
  }

  return {
    editImage,
    commands: [
      { id: "spr-new", label: "Pixel Art: New Sprite…", cat: "File", run: newSprite },
      { id: "spr-edit", label: "Pixel Art: Edit Image…", cat: "File", run: () => editImage() },
    ],
  };
}
