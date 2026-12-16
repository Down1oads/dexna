// A tilemap editor: paint game levels from a tileset image, in layers, and save them as Tiled JSON maps
// (.tmj), the format Tiled writes and game engines (Phaser, Excalibur, LittleJS, Godot importers...) read.
// Maps made in Tiled open here too (orthogonal maps with an embedded or .tsj tileset).

import { askIn } from "./modalask.js";

const FLIP_MASK = 0x1fffffff; // Tiled keeps flip flags in the top bits of a tile id

/* ---------------- pure helpers (tested on their own) ---------------- */

/** A new map object in Tiled's JSON format. */
export function newMap({ width, height, tileWidth, tileHeight, image, imageWidth, imageHeight, layers = ["Ground"] }) {
  const columns = Math.max(1, Math.floor(imageWidth / tileWidth)), rows = Math.max(1, Math.floor(imageHeight / tileHeight));
  return {
    compressionlevel: -1, height, width, infinite: false,
    layers: layers.map((name, i) => ({ data: new Array(width * height).fill(0), height, id: i + 1, name, opacity: 1, type: "tilelayer", visible: true, width, x: 0, y: 0 })),
    nextlayerid: layers.length + 1, nextobjectid: 1, orientation: "orthogonal", renderorder: "right-down", tiledversion: "1.10.2",
    tileheight: tileHeight, tilewidth: tileWidth, type: "map", version: "1.10",
    tilesets: [{ columns, firstgid: 1, image, imageheight: imageHeight, imagewidth: imageWidth, margin: 0, name: (image.split("/").pop() || "tiles").replace(/\.\w+$/, ""), spacing: 0, tilecount: columns * rows, tileheight: tileHeight, tilewidth: tileWidth }],
  };
}

/** Check a parsed .tmj and say what is wrong, or null when it can be edited. */
export function mapProblem(m) {
  if (!m || typeof m !== "object" || !Array.isArray(m.layers)) return "This is not a Tiled map (it has no layers)";
  if (m.infinite) return "Infinite maps (made of chunks) can't be edited here. In Tiled: Map > Map Properties > Infinite off";
  if ((m.orientation || "orthogonal") !== "orthogonal") return `Only orthogonal maps can be edited here (this one is ${m.orientation})`;
  if (!Array.isArray(m.tilesets) || !m.tilesets.length) return "The map has no tileset";
  if (!(m.width > 0 && m.height > 0 && m.tilewidth > 0 && m.tileheight > 0)) return "The map has no size";
  for (const l of m.layers) if (l.type === "tilelayer" && typeof l.data === "string") return "Tile data is compressed or base64 encoded. In Tiled set Tile Layer Format to CSV and save again";
  return null;
}

/** Flood fill on one layer's data (4-way) from (x, y) with a tile id. Returns the number of tiles changed. */
export function fillTiles(data, w, h, x, y, gid, pattern) {
  const target = data[y * w + x];
  const put = pattern || (() => gid);
  if (!pattern && target === gid) return 0;
  const seen = new Uint8Array(w * h), stack = [y * w + x];
  let n = 0;
  while (stack.length) {
    const i = stack.pop();
    if (seen[i] || data[i] !== target) continue;
    seen[i] = 1; data[i] = put(i % w, (i / w) | 0); n++;
    const cx = i % w, cy = (i / w) | 0;
    if (cx > 0) stack.push(i - 1);
    if (cx < w - 1) stack.push(i + 1);
    if (cy > 0) stack.push(i - w);
    if (cy < h - 1) stack.push(i + w);
  }
  return n;
}

/** Resize every tile layer, keeping tiles at the top left. */
export function resizeMap(m, nw, nh) {
  for (const l of m.layers) {
    if (l.type !== "tilelayer") continue;
    const d = new Array(nw * nh).fill(0);
    for (let y = 0; y < Math.min(m.height, nh); y++) for (let x = 0; x < Math.min(m.width, nw); x++) d[y * nw + x] = l.data[y * m.width + x];
    l.data = d; l.width = nw; l.height = nh;
  }
  m.width = nw; m.height = nh;
  return m;
}

/** Map JSON with each layer's tiles one row per line, like Tiled writes it (readable diffs). */
export function mapText(m) {
  const marks = [];
  const copy = { ...m, layers: m.layers.map((l) => { if (l.type !== "tilelayer" || !Array.isArray(l.data)) return l; marks.push(l); return { ...l, data: `\u0000${marks.length - 1}\u0000` }; }) };
  return JSON.stringify(copy, null, 1).replace(/"\\u0000(\d+)\\u0000"/g, (_, k) => {
    const l = marks[+k], rows = [];
    for (let y = 0; y < l.height; y++) rows.push(l.data.slice(y * l.width, (y + 1) * l.width).join(", "));
    return "[" + rows.join(",\n  ") + "]";
  }) + "\n";
}

/** A path relative to a directory (both project paths). */
export function relativePath(fromFile, to) {
  const a = fromFile.split("/").slice(0, -1), b = to.split("/");
  let i = 0;
  while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++;
  return [...a.slice(i).map(() => ".."), ...b.slice(i)].join("/");
}
export function resolvePath(fromFile, rel) {
  const parts = fromFile.split("/").slice(0, -1);
  for (const p of rel.replace(/^\.\//, "").split("/")) { if (p === "..") parts.pop(); else if (p !== ".") parts.push(p); }
  return parts.join("/");
}

/** A starter tileset (8 tiles of 16×16, 4 across): grass, flowers, dirt, sand, water, stone, brick, wood. Returns RGBA pixels. */
export function starterTilesetPixels() {
  const T = 16, W = T * 4, H = T * 2, px = new Uint8ClampedArray(W * H * 4);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const put = (x, y, [r, g, b]) => { const i = (y * W + x) * 4; px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = 255; };
  const tile = (k, f) => { const ox = (k % 4) * T, oy = Math.floor(k / 4) * T; for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) put(ox + x, oy + y, f(x, y)); };
  const speck = (base, alt, p) => () => (rnd() < p ? alt : base);
  tile(0, speck([79, 154, 44], [58, 120, 34], 0.18));
  tile(1, (x, y) => { const f = [[3, 4], [11, 3], [6, 10], [13, 12], [2, 13]].find(([a, b]) => Math.abs(a - x) + Math.abs(b - y) <= 1); return f ? ((x + y) % 2 ? [255, 210, 63] : [242, 96, 107]) : rnd() < 0.15 ? [58, 120, 34] : [79, 154, 44]; });
  tile(2, speck([140, 74, 47], [110, 56, 34], 0.22));
  tile(3, speck([240, 210, 140], [214, 182, 112], 0.2));
  tile(4, (x, y) => ((y + Math.round(Math.sin(x / 2.5) * 1.5)) % 6 === 0 ? [127, 190, 255] : [47, 95, 208]));
  tile(5, (x, y) => (x % 8 === 0 || y % 8 === 0 ? [80, 78, 92] : (x + y) % 5 === 0 ? [140, 137, 150] : [120, 117, 132]));
  tile(6, (x, y) => (y % 4 === 3 || (x + (Math.floor(y / 4) % 2) * 4) % 8 === 7 ? [216, 213, 224] : rnd() < 0.1 ? [160, 40, 52] : [192, 48, 63]));
  tile(7, (x, y) => (y % 4 === 3 ? [90, 45, 30] : (x * 7 + y * 3) % 11 === 0 ? [140, 74, 47] : [199, 123, 74]));
  return { px, w: W, h: H };
}

/* ---------------- the editor ---------------- */
const TOOLS = [["brush", "Brush", "B"], ["eraser", "Eraser", "E"], ["fill", "Fill", "G"], ["rect", "Rectangle", "R"], ["picker", "Pick a tile", "I"]];
const TOOL_ICON = {
  brush: '<path d="M3 13l1-3.5 6.5-6.5 2.5 2.5L6.5 12z"/><path d="M9.5 4l2.5 2.5"/>',
  eraser: '<path d="M6 13h7"/><path d="M2.5 9.5 8 4l4 4-4.5 4.5h-2z"/>',
  fill: '<path d="M3 8l5-5 5 5-5 5z"/><path d="M13 10.5c.8 1 1.2 1.7 1.2 2.2a1.2 1.2 0 0 1-2.4 0c0-.5.4-1.2 1.2-2.2z"/>',
  rect: '<rect x="3" y="4" width="10" height="8" rx=".5"/>',
  picker: '<path d="M9.5 3.5l3 3M11 2a1.4 1.4 0 0 1 2 2l-1 1-2-2z"/><path d="M10 5 4 11l-.5 2 2-.5L11.5 7"/>',
};
const svg = (d) => `<svg class="icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;

export function createTilemap(A) {
  const { h, toast, icon } = A;
  let S = null;
  const ask = (o) => askIn(S.root, h, o);

  async function loadImage(path) {
    const url = A.assetDataUrl(path);
    if (!url) throw new Error(`${path} is not an image in this project`);
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error(`Could not read ${path}`)); img.src = url; });
    return img;
  }
  async function makeStarterTileset(path) {
    const { px, w, h: hh } = starterTilesetPixels();
    const c = document.createElement("canvas"); c.width = w; c.height = hh;
    c.getContext("2d").putImageData(new ImageData(px, w, hh), 0, 0);
    const blob = await new Promise((r) => c.toBlob(r, "image/png"));
    await A.addAssets({ [path]: new Uint8Array(await blob.arrayBuffer()) });
  }
  const images = () => Object.keys(A.assetFiles()).filter((p) => /\.(png|gif|bmp|webp|jpe?g)$/i.test(p)).sort();
  const maps = () => Object.keys(A.currentFiles()).filter((p) => /\.tmj$/i.test(p) || (/\.json$/i.test(p) && /"tilesets"\s*:/.test(A.currentFiles()[p] || "") && /"tilewidth"\s*:/.test(A.currentFiles()[p] || ""))).sort();

  /* ---------- the setup form for a new map ---------- */
  function setupForm() {
    const imgs = images();
    const sel = h("select", { class: "tm-in" }, h("option", { value: "" }, "Make a starter tileset (8 tiles, 16×16)"), ...imgs.map((p) => h("option", { value: p }, p)));
    const tw = h("input", { class: "tm-in tm-num", type: "number", min: 1, max: 256, value: 16 });
    const th = h("input", { class: "tm-in tm-num", type: "number", min: 1, max: 256, value: 16 });
    const mw = h("input", { class: "tm-in tm-num", type: "number", min: 1, max: 500, value: 30 });
    const mh = h("input", { class: "tm-in tm-num", type: "number", min: 1, max: 500, value: 20 });
    let n = 1; while (A.currentFiles()[`maps/level${n}.tmj`] != null) n++;
    const name = h("input", { class: "tm-in", value: `maps/level${n}.tmj`, spellcheck: "false" });
    const go = async () => {
      let path = name.value.trim().replace(/^\/+/, "");
      if (!path) return toast("Give the map a file name", "warn");
      if (!/\.(tmj|json)$/i.test(path)) path += ".tmj";
      if (A.currentFiles()[path] != null) return toast(`${path} already exists`, "warn");
      const W = +mw.value, H = +mh.value, TW = +tw.value, TH = +th.value;
      if (!(W >= 1 && W <= 500 && H >= 1 && H <= 500)) return toast("A map is 1 to 500 tiles each way", "warn");
      if (!(TW >= 1 && TW <= 256 && TH >= 1 && TH <= 256)) return toast("Tiles are 1 to 256 pixels each way", "warn");
      let image = sel.value;
      if (!image) {
        image = "tiles/tileset.png";
        for (let i = 2; A.assetFiles()[image]; i++) image = `tiles/tileset${i}.png`;
        await makeStarterTileset(image);
      }
      let img;
      try { img = await loadImage(image); } catch (e) { return toast(e.message, "error"); }
      if (img.width < TW || img.height < TH) return toast(`${image} is smaller than one tile`, "warn");
      const map = newMap({ width: W, height: H, tileWidth: TW, tileHeight: TH, image: relativePath(path, image), imageWidth: img.width, imageHeight: img.height, layers: ["Ground", "Decoration"] });
      A.writeFiles({ [path]: mapText(map) });
      A.closeModal();
      open(path);
    };
    sel.addEventListener("change", () => { if (!sel.value) { tw.value = 16; th.value = 16; } });
    const row = (label, ...el) => h("label", { class: "tm-row" }, h("span", {}, label), ...el);
    A.openModal(h("div", { class: "modal tm-setup" },
      h("div", { class: "modal-head" }, "New tilemap"),
      h("div", { class: "modal-body" },
        h("p", {}, "A level painted from a tileset image, saved as a Tiled map (.tmj) that game engines can load."),
        row("Tileset", sel), row("Tile size", tw, h("span", { class: "muted" }, "×"), th, h("span", { class: "muted small" }, "pixels")),
        row("Map size", mw, h("span", { class: "muted" }, "×"), mh, h("span", { class: "muted small" }, "tiles")), row("File", name)),
      h("div", { class: "modal-foot" }, h("button", { class: "btn", onclick: () => A.closeModal() }, "Cancel"), h("button", { class: "btn primary", onclick: go }, "Create Map"))));
    name.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
    sel.focus();
  }

  /* ---------- opening ---------- */
  async function open(path) {
    if (!path) {
      const list = maps();
      return A.quickPick({ placeholder: "Open which tilemap?", source: () => [{ label: "New tilemap…", run: setupForm }, ...list.map((p) => ({ label: p, run: () => open(p) }))] });
    }
    let map;
    try { map = JSON.parse(A.textOf(path) ?? A.currentFiles()[path]); } catch (e) { return toast(`${path} is not valid JSON: ${e.message}`, "error"); }
    const problem = mapProblem(map);
    if (problem) return toast(`${path}: ${problem}`, "error", 8000);
    let ts = map.tilesets[0], tsPath = null;
    if (ts.source) {
      tsPath = resolvePath(path, ts.source);
      try { ts = { ...JSON.parse(A.currentFiles()[tsPath]), firstgid: ts.firstgid }; } catch (_) { return toast(`The tileset ${ts.source} (${tsPath}) is not a JSON tileset in this project`, "error", 8000); }
    }
    if (!ts.image) return toast("The tileset has no single image (collections of images are not supported)", "error", 7000);
    const imgPath = resolvePath(tsPath || path, ts.image);
    let img;
    try { img = await loadImage(imgPath); } catch (e) { return toast(`${e.message} (the map's tileset image)`, "error", 7000); }
    if (map.tilesets.length > 1) toast("This map has several tilesets: only the first one can be painted with here", "info", 6000);
    show({ path, map, ts: { ...ts, imgPath, columns: ts.columns || Math.floor(((ts.imagewidth || img.width) - 2 * (ts.margin || 0) + (ts.spacing || 0)) / (ts.tilewidth + (ts.spacing || 0))) }, img });
  }

  /* ---------- the editor window ---------- */
  function show({ path, map, ts, img }) {
    const tileLayers = () => map.layers.filter((l) => l.type === "tilelayer");
    const tw = map.tilewidth, th = map.tileheight;
    const first = ts.firstgid || 1, count = ts.tilecount || ts.columns * Math.floor((ts.imageheight || img.height) / ts.tileheight);
    const srcOf = (gid) => { const k = (gid & FLIP_MASK) - first; if (k < 0 || k >= count) return null; const m = ts.margin || 0, sp = ts.spacing || 0; return [m + (k % ts.columns) * (ts.tilewidth + sp), m + Math.floor(k / ts.columns) * (ts.tileheight + sp)]; };

    const canvas = h("canvas", { class: "tm-canvas" });
    const stage = h("div", { class: "tm-stage" }, canvas);
    const pal = h("canvas", { class: "tm-pal" });
    const palBox = h("div", { class: "tm-palbox" }, pal);
    const toolBox = h("div", { class: "tm-tools" }, ...TOOLS.map(([id, name, key]) => { const b = h("button", { class: "btn icon sm spr-tb", title: `${name} (${key})`, onclick: () => setTool(id) }); b.dataset.t = id; b.innerHTML = svg(TOOL_ICON[id]); return b; }));
    const layerBox = h("div", { class: "tm-layers" });
    const title = h("span", { class: "spr-title" }), sizeLabel = h("span", { class: "muted small" }), posLabel = h("span", { class: "muted small tm-pos" });
    const gridBtn = h("button", { class: "btn sm spr-toggle on", title: "Show the tile grid" }, "Grid");
    const dimBtn = h("button", { class: "btn sm spr-toggle", title: "Fade the layers you are not painting on" }, "Dim others");
    const root = h("div", { class: "modal spr-modal tm-modal", tabindex: "-1" },
      h("div", { class: "modal-head spr-head" }, title, sizeLabel,
        h("span", { class: "spr-head-acts" },
          h("button", { class: "btn sm", title: "Undo (Ctrl+Z)", onclick: () => restore(S.undo, S.redo) }, "Undo"),
          h("button", { class: "btn sm", title: "Redo (Ctrl+Y)", onclick: () => restore(S.redo, S.undo) }, "Redo"),
          h("button", { class: "btn sm", title: "Change the map size", onclick: resize }, "Size…"),
          h("button", { class: "btn sm", title: "Zoom out (-)", onclick: () => zoomBy(-1) }, "−"),
          h("button", { class: "btn sm", title: "Zoom in (+)", onclick: () => zoomBy(1) }, "+"),
          h("button", { class: "btn sm", title: "Save the whole map as one PNG image", onclick: exportPng }, "Export PNG"),
          h("button", { class: "btn sm primary", title: "Save (Ctrl+S)", onclick: () => save() }, "Save"),
          h("button", { class: "btn icon sm", title: "Close (Esc)", onclick: close }, icon("close")))),
      h("div", { class: "tm-body" },
        h("div", { class: "spr-side tm-side" }, toolBox,
          h("div", { class: "sfx-label" }, "Tiles"), h("div", { class: "muted small" }, "Click a tile, or drag to pick several as a stamp."), palBox,
          h("div", { class: "sfx-label" }, "Layers"), layerBox,
          h("div", { class: "spr-frame-acts" },
            h("button", { class: "btn sm", title: "A new layer above this one", onclick: addLayer }, "New"),
            h("button", { class: "btn sm", title: "Rename this layer", onclick: renameLayer }, "Rename"),
            h("button", { class: "btn sm", title: "Move this layer up (drawn later)", onclick: () => moveLayer(1) }, "↑"),
            h("button", { class: "btn sm", title: "Move this layer down", onclick: () => moveLayer(-1) }, "↓"),
            h("button", { class: "btn sm", title: "Delete this layer", onclick: deleteLayer }, "Delete")),
          h("div", { class: "spr-opts" }, gridBtn, dimBtn), posLabel),
        stage));
    S = { path, map, ts, img, root, canvas, stage, pal, layerBox, toolBox, title, sizeLabel, posLabel, tool: "brush", layer: 0, stamp: { x: 0, y: 0, w: 1, h: 1 }, zoom: 0, scale: 2, grid: true, dim: false, undo: [], redo: [], dirty: false, drag: null, hover: null, layerCanvas: [] };
    gridBtn.onclick = () => { S.grid = !S.grid; gridBtn.classList.toggle("on", S.grid); draw(); };
    dimBtn.onclick = () => { S.dim = !S.dim; dimBtn.classList.toggle("on", S.dim); draw(); };

    const L = () => tileLayers()[S.layer];
    const stampGid = (dx, dy) => first + (S.stamp.y + ((dy % S.stamp.h) + S.stamp.h) % S.stamp.h) * ts.columns + S.stamp.x + ((dx % S.stamp.w) + S.stamp.w) % S.stamp.w;

    /* layer canvases: one per tile layer at 1×, updated tile by tile */
    function buildLayers() {
      S.layerCanvas = tileLayers().map((l) => {
        const c = document.createElement("canvas"); c.width = map.width * tw; c.height = map.height * th;
        const cx = c.getContext("2d");
        for (let i = 0; i < l.data.length; i++) { const s = l.data[i] && srcOf(l.data[i]); if (s) cx.drawImage(img, s[0], s[1], ts.tilewidth, ts.tileheight, (i % map.width) * tw, Math.floor(i / map.width) * th, tw, th); }
        return c;
      });
    }
    function paintCell(li, x, y) {
      const l = tileLayers()[li], c = S.layerCanvas[li], cx = c.getContext("2d"), gid = l.data[y * map.width + x], s = gid && srcOf(gid);
      cx.clearRect(x * tw, y * th, tw, th);
      if (s) cx.drawImage(img, s[0], s[1], ts.tilewidth, ts.tileheight, x * tw, y * th, tw, th);
    }
    function setCell(x, y, gid) {
      if (x < 0 || y < 0 || x >= map.width || y >= map.height) return;
      const l = L(); if (!l) return;
      const i = y * map.width + x;
      if (l.data[i] === gid) return;
      l.data[i] = gid; paintCell(S.layer, x, y);
    }

    /* drawing */
    function layout() {
      const box = stage.getBoundingClientRect();
      const fit = Math.max(0.25, Math.min((box.width - 24) / (map.width * tw), (box.height - 24) / (map.height * th)));
      const z = S.zoom || Math.max(1, Math.min(4, Math.floor(fit * 4) / 4 || 1));
      S.scale = z;
      canvas.width = Math.round(map.width * tw * z); canvas.height = Math.round(map.height * th * z);
      canvas.style.width = canvas.width + "px"; canvas.style.height = canvas.height + "px";
      sizeLabel.textContent = `${map.width} × ${map.height} tiles of ${tw}×${th}, ${Math.round(z * 100)}%`;
    }
    function draw() {
      if (!S) return;
      const z = S.scale, cx = canvas.getContext("2d");
      cx.imageSmoothingEnabled = false;
      cx.clearRect(0, 0, canvas.width, canvas.height);
      cx.fillStyle = "rgba(128,128,128,.12)";
      const cs = Math.max(8, tw * z / 2);
      for (let y = 0; y < canvas.height; y += cs) for (let x = (Math.round(y / cs) % 2) * cs; x < canvas.width; x += cs * 2) cx.fillRect(x, y, cs, cs);
      tileLayers().forEach((l, i) => {
        if (!l.visible) return;
        cx.globalAlpha = (l.opacity ?? 1) * (S.dim && i !== S.layer ? 0.3 : 1);
        cx.drawImage(S.layerCanvas[i], 0, 0, canvas.width, canvas.height);
      });
      cx.globalAlpha = 1;
      if (S.grid && tw * z >= 6) {
        cx.strokeStyle = "rgba(128,128,128,.3)"; cx.lineWidth = 1; cx.beginPath();
        for (let x = 1; x < map.width; x++) { const X = Math.round(x * tw * z) + 0.5; cx.moveTo(X, 0); cx.lineTo(X, canvas.height); }
        for (let y = 1; y < map.height; y++) { const Y = Math.round(y * th * z) + 0.5; cx.moveTo(0, Y); cx.lineTo(canvas.width, Y); }
        cx.stroke();
      }
      const hv = S.hover;
      if (hv && !S.drag?.rect) {
        const w = S.tool === "brush" ? S.stamp.w : 1, hh = S.tool === "brush" ? S.stamp.h : 1;
        if (S.tool === "brush") {
          cx.globalAlpha = 0.6;
          for (let dy = 0; dy < hh; dy++) for (let dx = 0; dx < w; dx++) { const s = srcOf(stampGid(dx, dy)); if (s) cx.drawImage(img, s[0], s[1], ts.tilewidth, ts.tileheight, (hv[0] + dx) * tw * z, (hv[1] + dy) * th * z, tw * z, th * z); }
          cx.globalAlpha = 1;
        }
        cx.strokeStyle = "rgba(255,255,255,.85)"; cx.strokeRect(hv[0] * tw * z + 0.5, hv[1] * th * z + 0.5, w * tw * z - 1, hh * th * z - 1);
      }
      const r = S.drag?.rect;
      if (r) { cx.strokeStyle = "rgba(76,141,255,.9)"; cx.lineWidth = 2; cx.strokeRect(r[0] * tw * z + 1, r[1] * th * z + 1, (r[2] - r[0] + 1) * tw * z - 2, (r[3] - r[1] + 1) * th * z - 2); cx.lineWidth = 1; }
      title.textContent = path.split("/").pop() + (S.dirty ? " •" : "");
    }
    function drawPalette() {
      const box = palBox.clientWidth || 200, iw = ts.imagewidth || img.width, ih = ts.imageheight || img.height;
      const z = Math.max(1, Math.floor(box / iw)) || 1, scale = iw * z > box ? box / iw : z;
      pal.width = Math.round(iw * scale); pal.height = Math.round(ih * scale);
      const cx = pal.getContext("2d"); cx.imageSmoothingEnabled = false;
      cx.drawImage(img, 0, 0, pal.width, pal.height);
      S.palScale = scale;
      cx.strokeStyle = "rgba(128,128,128,.35)"; cx.beginPath();
      const m = ts.margin || 0, sp = ts.spacing || 0, rows = Math.ceil(count / ts.columns);
      for (let c = 0; c <= ts.columns; c++) { const X = Math.round((m + c * (ts.tilewidth + sp)) * scale) + 0.5; cx.moveTo(X, 0); cx.lineTo(X, pal.height); }
      for (let r = 0; r <= rows; r++) { const Y = Math.round((m + r * (ts.tileheight + sp)) * scale) + 0.5; cx.moveTo(0, Y); cx.lineTo(pal.width, Y); }
      cx.stroke();
      const st = S.stamp;
      cx.strokeStyle = "#4c8dff"; cx.lineWidth = 2;
      cx.strokeRect((m + st.x * (ts.tilewidth + sp)) * scale + 1, (m + st.y * (ts.tileheight + sp)) * scale + 1, st.w * (ts.tilewidth + sp) * scale - 2, st.h * (ts.tileheight + sp) * scale - 2);
      cx.lineWidth = 1;
    }
    function renderLayers() {
      const list = tileLayers();
      layerBox.replaceChildren(...list.map((l, i) => i).reverse().map((i) => {
        const l = list[i];
        const eye = h("button", { class: "btn icon sm tm-eye" + (l.visible ? " on" : ""), title: l.visible ? "Hide" : "Show", onclick: (e) => { e.stopPropagation(); l.visible = !l.visible; mark(); renderLayers(); draw(); } }, l.visible ? "◉" : "○");
        return h("div", { class: "tm-layer" + (i === S.layer ? " on" : ""), onclick: () => { S.layer = i; renderLayers(); draw(); } }, eye, h("span", {}, l.name || `Layer ${i + 1}`));
      }));
    }

    /* input */
    const cellAt = (e) => { const r = canvas.getBoundingClientRect(); return [Math.floor(((e.clientX - r.left) / r.width) * map.width), Math.floor(((e.clientY - r.top) / r.height) * map.height)]; };
    function snapshot() {
      S.undo.push({ layers: tileLayers().map((l) => l.data.slice()), w: map.width, h: map.height, names: tileLayers().map((l) => [l.name, l.visible]), all: map.layers.slice() });
      if (S.undo.length > 100) S.undo.shift();
      S.redo = []; mark();
    }
    function restore(from, to) {
      const s = from.pop(); if (!s) return;
      to.push({ layers: tileLayers().map((l) => l.data.slice()), w: map.width, h: map.height, names: tileLayers().map((l) => [l.name, l.visible]), all: map.layers.slice() });
      map.layers = s.all; map.width = s.w; map.height = s.h;
      tileLayers().forEach((l, i) => { l.data = s.layers[i]; l.width = s.w; l.height = s.h; [l.name, l.visible] = s.names[i]; });
      S.layer = Math.min(S.layer, tileLayers().length - 1);
      mark(); buildLayers(); layout(); renderLayers(); draw();
    }
    function mark() { S.dirty = true; }
    const stampAt = (x, y) => { for (let dy = 0; dy < S.stamp.h; dy++) for (let dx = 0; dx < S.stamp.w; dx++) setCell(x + dx, y + dy, stampGid(dx, dy)); };
    canvas.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 && e.button !== 2) return;
      e.preventDefault(); canvas.setPointerCapture(e.pointerId);
      const [x, y] = cellAt(e), l = L();
      if (!l) return toast("Add a layer first", "info");
      if (S.tool === "picker" || e.altKey) {
        const gid = l.data[y * map.width + x] & FLIP_MASK;
        if (gid >= first && gid < first + count) { const k = gid - first; S.stamp = { x: k % ts.columns, y: Math.floor(k / ts.columns), w: 1, h: 1 }; drawPalette(); if (S.tool === "picker") setTool("brush"); }
        return;
      }
      if (!l.visible) toast(`"${l.name}" is hidden`, "info");
      snapshot();
      const erase = S.tool === "eraser" || e.button === 2;
      if (S.tool === "fill" && !erase) { if (x >= 0 && y >= 0 && x < map.width && y < map.height) { fillTiles(l.data, map.width, map.height, x, y, 0, (cx, cy) => stampGid(cx - x, cy - y)); buildLayers(); } draw(); return; }
      if (S.tool === "fill") { fillTiles(l.data, map.width, map.height, x, y, 0); buildLayers(); draw(); return; }
      if (S.tool === "rect") { S.drag = { rect: [x, y, x, y], x0: x, y0: y, erase }; draw(); return; }
      S.drag = { last: [x, y], x0: x, y0: y, erase };
      if (erase) setCell(x, y, 0); else stampAt(x, y);
      draw();
    });
    canvas.addEventListener("pointermove", (e) => {
      const [x, y] = cellAt(e);
      S.hover = x >= 0 && y >= 0 && x < map.width && y < map.height ? [x, y] : null;
      posLabel.textContent = S.hover ? `${x}, ${y}` : "";
      const g = S.drag;
      if (g?.rect) { g.rect = [Math.min(g.x0, x), Math.min(g.y0, y), Math.max(g.x0, x), Math.max(g.y0, y)].map((v, i) => Math.max(0, Math.min(i % 2 ? map.height - 1 : map.width - 1, v))); }
      else if (g) {
        // step along the line so fast strokes leave no gaps; a bigger stamp is laid on a grid from where the stroke began
        const [lx, ly] = g.last, n = Math.max(Math.abs(x - lx), Math.abs(y - ly)), one = S.stamp.w === 1 && S.stamp.h === 1;
        for (let k = 1; k <= n; k++) {
          const px = Math.round(lx + ((x - lx) * k) / n), py = Math.round(ly + ((y - ly) * k) / n);
          if (g.erase) setCell(px, py, 0); else if (one) setCell(px, py, stampGid(0, 0)); else if ((px - g.x0) % S.stamp.w === 0 && (py - g.y0) % S.stamp.h === 0) stampAt(px, py);
        }
        g.last = [x, y];
      }
      draw();
    });
    const up = () => {
      const g = S.drag; if (!g) return; S.drag = null;
      if (g.rect) { const [x0, y0, x1, y1] = g.rect; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) setCell(x, y, g.erase ? 0 : stampGid(x - x0, y - y0)); }
      draw();
    };
    canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("pointerleave", () => { S.hover = null; posLabel.textContent = ""; draw(); });
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    stage.addEventListener("wheel", (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoomBy(e.deltaY < 0 ? 1 : -1); }, { passive: false });
    // tileset palette: click or drag a rectangle of tiles
    const palCell = (e) => { const r = pal.getBoundingClientRect(), m = ts.margin || 0, sp = ts.spacing || 0; const px = (e.clientX - r.left) / S.palScale - m, py = (e.clientY - r.top) / S.palScale - m; return [Math.max(0, Math.min(ts.columns - 1, Math.floor(px / (ts.tilewidth + sp)))), Math.max(0, Math.min(Math.ceil(count / ts.columns) - 1, Math.floor(py / (ts.tileheight + sp))))]; };
    pal.addEventListener("pointerdown", (e) => { pal.setPointerCapture(e.pointerId); const [x, y] = palCell(e); S.palDrag = [x, y]; S.stamp = { x, y, w: 1, h: 1 }; if (S.tool !== "brush" && S.tool !== "fill" && S.tool !== "rect") setTool("brush"); drawPalette(); });
    pal.addEventListener("pointermove", (e) => { if (!S.palDrag) return; const [x, y] = palCell(e), [x0, y0] = S.palDrag; S.stamp = { x: Math.min(x, x0), y: Math.min(y, y0), w: Math.abs(x - x0) + 1, h: Math.abs(y - y0) + 1 }; drawPalette(); });
    pal.addEventListener("pointerup", () => { S.palDrag = null; });

    function setTool(t) { S.tool = t; for (const b of toolBox.children) b.classList.toggle("on", b.dataset.t === t); canvas.style.cursor = t === "picker" ? "copy" : "crosshair"; draw(); }
    function zoomBy(k) { const steps = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8]; const cur = S.zoom || S.scale; let i = steps.findIndex((s) => s >= cur - 1e-6); if (i < 0) i = steps.length - 1; S.zoom = steps[Math.max(0, Math.min(steps.length - 1, i + k))]; layout(); draw(); }

    /* layers */
    function addLayer() {
      snapshot();
      const id = map.nextlayerid || Math.max(0, ...map.layers.map((l) => l.id || 0)) + 1;
      map.nextlayerid = id + 1;
      const layer = { data: new Array(map.width * map.height).fill(0), height: map.height, id, name: `Layer ${tileLayers().length + 1}`, opacity: 1, type: "tilelayer", visible: true, width: map.width, x: 0, y: 0 };
      const cur = L(), at = cur ? map.layers.indexOf(cur) + 1 : map.layers.length;
      map.layers.splice(at, 0, layer);
      S.layer = tileLayers().indexOf(layer);
      buildLayers(); renderLayers(); draw();
    }
    async function renameLayer() {
      const l = L(); if (!l) return;
      const v = await ask({ title: "Rename layer", value: l.name || "", buttons: [{ label: "Cancel" }, { label: "Rename", primary: true }] });
      if (!v || v === l.name) return;
      snapshot(); l.name = v; renderLayers(); draw();
    }
    function moveLayer(dir) {
      const list = tileLayers(), j = S.layer + dir; if (j < 0 || j >= list.length) return;
      snapshot();
      const a = map.layers.indexOf(list[S.layer]), b = map.layers.indexOf(list[j]);
      [map.layers[a], map.layers[b]] = [map.layers[b], map.layers[a]];
      S.layer = j; buildLayers(); renderLayers(); draw();
    }
    async function deleteLayer() {
      const l = L(); if (!l) return;
      if (tileLayers().length === 1) return toast("A map needs at least one tile layer", "info");
      if (l.data.some((g) => g) && (await ask({ title: "Delete layer", message: `Delete "${l.name}" and its tiles?`, buttons: [{ label: "Cancel" }, { label: "Delete", value: "yes", primary: true }] })) !== "yes") return;
      snapshot(); map.layers.splice(map.layers.indexOf(l), 1); S.layer = Math.max(0, S.layer - 1); buildLayers(); renderLayers(); draw();
    }
    async function resize() {
      const v = await ask({ title: "Map size", message: "Width × height in tiles (up to 500). Tiles stay at the top left.", value: `${map.width}x${map.height}`, buttons: [{ label: "Cancel" }, { label: "Resize", primary: true }] });
      if (!v) return;
      const m = /^\s*(\d+)\s*[x×*, ]\s*(\d+)\s*$/i.exec(v);
      if (!m || +m[1] < 1 || +m[2] < 1 || +m[1] > 500 || +m[2] > 500) return toast("Give a size like 40x30, up to 500x500", "warn");
      snapshot(); resizeMap(map, +m[1], +m[2]); buildLayers(); layout(); draw();
    }

    /* saving */
    async function save() {
      A.writeFiles({ [path]: mapText(map) });
      S.dirty = false; draw();
      toast(`Saved ${path}`, "ok");
      return true;
    }
    async function exportPng() {
      const c = document.createElement("canvas"); c.width = map.width * tw; c.height = map.height * th;
      const cx = c.getContext("2d");
      tileLayers().forEach((l, i) => { if (l.visible) { cx.globalAlpha = l.opacity ?? 1; cx.drawImage(S.layerCanvas[i], 0, 0); } });
      const blob = await new Promise((r) => c.toBlob(r, "image/png"));
      const out = path.replace(/\.(tmj|json)$/i, "") + ".png";
      await A.addAssets({ [out]: new Uint8Array(await blob.arrayBuffer()) });
      toast(`Saved ${out} (${c.width}×${c.height})`, "ok");
    }
    async function close() {
      if (!S) return;
      if (S.dirty) {
        const v = await ask({ title: "Unsaved map", message: "Save your changes before closing?", buttons: [{ label: "Cancel" }, { label: "Discard", value: "discard" }, { label: "Save", value: "save", primary: true }] });
        if (!v) return;
        if (v === "save") await save();
        if (S) S.dirty = false;
      }
      A.closeModal();
    }

    root.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !e.target.closest(".spr-ask")) { e.preventDefault(); e.stopPropagation(); if (S.drag) { S.drag = null; draw(); } else close(); return; }
      if (e.target.tagName === "INPUT" || e.target.closest(".spr-ask")) return;
      const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
      if (mod && k === "z" && !e.shiftKey) { e.preventDefault(); restore(S.undo, S.redo); }
      else if (mod && (k === "y" || (k === "z" && e.shiftKey))) { e.preventDefault(); restore(S.redo, S.undo); }
      else if (mod && k === "s") { e.preventDefault(); e.stopPropagation(); save(); }
      else if (!mod && !e.altKey) {
        const t = TOOLS.find((x) => x[2].toLowerCase() === k);
        if (t) setTool(t[0]);
        else if (k === "+" || k === "=") zoomBy(1);
        else if (k === "-") zoomBy(-1);
        else return;
        e.preventDefault();
      }
    }, true);
    const ro = new ResizeObserver(() => { if (S && !S.zoom) { layout(); draw(); } drawPalette(); });
    A.openModal(root, () => {
      ro.disconnect();
      const was = S; S = null;
      if (was?.dirty) { toast("The map has unsaved changes: save or discard them first", "info"); show({ path: was.path, map: was.map, ts: was.ts, img: was.img }); Object.assign(S, { undo: was.undo, redo: was.redo, dirty: true, layer: was.layer, stamp: was.stamp }); }
    });
    ro.observe(stage); ro.observe(palBox);
    buildLayers(); renderLayers(); setTool("brush");
    requestAnimationFrame(() => { if (!S) return; layout(); drawPalette(); draw(); root.focus(); });
  }

  return {
    open,
    isMap: (p) => /\.tmj$/i.test(p),
    commands: [
      { id: "tm-new", label: "Tilemap: New Map…", cat: "File", run: setupForm },
      { id: "tm-open", label: "Tilemap: Open Map…", cat: "File", run: () => open() },
    ],
  };
}
