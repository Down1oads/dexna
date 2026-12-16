// Graphviz DOT diagrams: a preview page that draws a .dot/.gv file with viz.js (Graphviz compiled
// to WebAssembly) and redraws as you type. The page keeps the last drawing that worked while the
// file has errors, which it reports to Dexna so they can be marked at their line.

export const DOT_ENGINES = ["dot", "neato", "fdp", "sfdp", "circo", "twopi", "osage", "patchwork"];

/** Graphviz messages ("syntax error in line 4 near '}'") as {line, message, warning}. */
export function parseDotErrors(errors, maxLine = Infinity) {
  const out = [];
  for (const e of errors || []) {
    const message = String(e.message || "").trim();
    if (!message) continue;
    const m = /\bline (\d+)/i.exec(message);
    let line = m ? +m[1] : 0;
    if (line > maxLine) line = maxLine;
    out.push({ line, message, warning: e.level === "warning" });
  }
  return out;
}

/** The engine a file asks for with a comment such as // engine: neato (the toolbar can change it). */
export function engineOf(src) {
  const m = /^[ \t]*(?:\/\/|#)\s*engine\s*[:=]\s*(\w+)/m.exec(src || "");
  return m && DOT_ENGINES.includes(m[1].toLowerCase()) ? m[1].toLowerCase() : "dot";
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/** The preview page. lib is the URL of viz-global.js. */
export function dotPage({ src, path, lib, dark = false }) {
  const opts = DOT_ENGINES.map((e) => `<option${e === engineOf(src) ? " selected" : ""}>${e}</option>`).join("");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(path)}</title><style>
:root { color-scheme: ${dark ? "dark" : "light"}; --bg: ${dark ? "#1b1d22" : "#eef0f3"}; --bar: ${dark ? "#25282e" : "#fff"}; --fg: ${dark ? "#d6d8dc" : "#24272c"}; --muted: ${dark ? "#8b9099" : "#6b7079"}; --line: ${dark ? "#353941" : "#d9dce1"}; }
* { box-sizing: border-box; }
html, body { margin: 0; height: 100%; background: var(--bg); color: var(--fg); font: 12px system-ui, sans-serif; overflow: hidden; }
#bar { position: absolute; inset: 0 0 auto 0; height: 34px; display: flex; gap: 6px; align-items: center; padding: 0 8px; background: var(--bar); border-bottom: 1px solid var(--line); z-index: 2; }
#bar button, #bar select { font: inherit; color: inherit; background: transparent; border: 1px solid var(--line); border-radius: 5px; padding: 3px 8px; cursor: pointer; }
#bar button:hover, #bar select:hover { border-color: var(--muted); }
#info { margin-left: auto; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#view { position: absolute; inset: 34px 0 0 0; overflow: hidden; cursor: grab; touch-action: none; }
#view.drag { cursor: grabbing; }
#paper { position: absolute; left: 0; top: 0; transform-origin: 0 0; background: #fff; border-radius: 4px; box-shadow: 0 1px 4px rgba(0,0,0,.25); padding: 8px; }
#paper svg { display: block; }
#err { position: absolute; left: 10px; right: 10px; bottom: 10px; z-index: 3; display: none; white-space: pre-wrap; font: 12px ui-monospace, monospace; color: #fff; background: rgba(176, 40, 40, .94); border-radius: 6px; padding: 8px 10px; max-height: 40%; overflow: auto; }
#msg { position: absolute; inset: 34px 0 0 0; display: grid; place-items: center; color: var(--muted); }
@media (max-width: 420px) { #info { display: none; } }
</style></head><body>
<div id="bar"><select id="engine" title="Layout engine">${opts}</select><button id="fit" title="Fit the diagram to the preview (F)">Fit</button><button id="one" title="Actual size (1)">100%</button><button id="svg" title="Save the drawing as an SVG file next to this one">Save SVG</button><button id="png" title="Save the drawing as a PNG file next to this one">Save PNG</button><span id="info"></span></div>
<div id="view"><div id="paper"></div></div><div id="msg">Loading Graphviz…</div><pre id="err"></pre>
<script>
const parseDotErrors = ${parseDotErrors.toString()};
let src = ${JSON.stringify(src).replace(/</g, "\\u003c")}, lines = src.split("\\n").length, viz = null, svgText = "", scale = 1, tx = 0, ty = 0, fitted = true, announce = true;
const $ = (id) => document.getElementById(id), view = $("view"), paper = $("paper");
const post = (m) => parent.postMessage({ __dexna: 1, ...m }, "*");
function apply() { paper.style.transform = "translate(" + tx + "px," + ty + "px) scale(" + scale + ")"; $("one").textContent = Math.round(scale * 100) + "%"; }
function fit() {
  const w = paper.offsetWidth, hh = paper.offsetHeight, vw = view.clientWidth, vh = view.clientHeight;
  if (!w || !hh) return;
  scale = Math.min(1, (vw - 24) / w, (vh - 24) / hh); if (!(scale > 0)) scale = 1;
  tx = (vw - w * scale) / 2; ty = Math.max(12, (vh - hh * scale) / 2); fitted = true; apply();
}
function actual() { const vw = view.clientWidth; scale = 1; tx = Math.max(12, (vw - paper.offsetWidth) / 2); ty = 12; fitted = false; apply(); }
function draw() {
  if (!viz) return;
  let r;
  try { r = viz.render(src, { format: "svg", engine: $("engine").value }); }
  catch (e) { r = { status: "failure", errors: [{ level: "error", message: String(e && e.message || e) }] }; }
  const errors = parseDotErrors(r.errors, lines), hard = errors.filter((e) => !e.warning);
  const ok = r.status === "success" && !!r.output;
  if (ok) {
    svgText = r.output; paper.innerHTML = svgText; $("msg").style.display = "none";
    const svg = paper.querySelector("svg");
    if (svg) { svg.removeAttribute("width"); svg.removeAttribute("height"); const vb = svg.viewBox.baseVal; if (vb && vb.width) { svg.style.width = vb.width + "px"; svg.style.height = vb.height + "px"; } }
    const n = paper.querySelectorAll("g.node").length, m = paper.querySelectorAll("g.edge").length;
    $("info").textContent = n + " node" + (n === 1 ? "" : "s") + ", " + m + " edge" + (m === 1 ? "" : "s") + " · drag to pan, wheel to zoom";
    if (fitted) fit(); else apply();
  }
  $("err").style.display = hard.length ? "block" : "none";
  $("err").textContent = hard.map((e) => (e.line ? "Line " + e.line + ": " : "") + e.message).join("\\n");
  if (!ok && !svgText) $("msg").textContent = "The diagram has errors.";
  post({ type: "dot-problems", errors, ok, announce }); announce = false;
}
$("engine").onchange = () => { fitted = true; draw(); };
$("fit").onclick = fit; $("one").onclick = actual;
$("svg").onclick = () => { if (svgText) post({ type: "dot-save", ext: "svg", text: svgText }); };
$("png").onclick = () => {
  const svg = paper.querySelector("svg"); if (!svg) return;
  const vb = svg.viewBox.baseVal, k = 2, w = Math.ceil(vb.width), hh = Math.ceil(vb.height);
  const img = new Image();
  img.onload = () => {
    const c = document.createElement("canvas"); c.width = w * k; c.height = hh * k;
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    post({ type: "dot-save", ext: "png", data: c.toDataURL("image/png") });
  };
  img.onerror = () => post({ type: "error", text: "Could not turn the drawing into a PNG." });
  const copy = svg.cloneNode(true); copy.removeAttribute("style"); copy.setAttribute("width", w); copy.setAttribute("height", hh);
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(copy));
};
let drag = null;
view.addEventListener("pointerdown", (e) => { if (e.button) return; drag = { x: e.clientX - tx, y: e.clientY - ty }; view.setPointerCapture(e.pointerId); view.classList.add("drag"); });
view.addEventListener("pointermove", (e) => { if (!drag) return; tx = e.clientX - drag.x; ty = e.clientY - drag.y; fitted = false; apply(); });
const end = () => { drag = null; view.classList.remove("drag"); };
view.addEventListener("pointerup", end); view.addEventListener("pointercancel", end);
view.addEventListener("wheel", (e) => {
  e.preventDefault();
  const r = view.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
  const k = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), ns = Math.min(8, Math.max(0.05, scale * k));
  tx = px - (px - tx) * ns / scale; ty = py - (py - ty) * ns / scale; scale = ns; fitted = false; apply();
}, { passive: false });
addEventListener("keydown", (e) => { if (e.target.tagName === "SELECT") return; if (e.key === "f" || e.key === "F") fit(); else if (e.key === "1") actual(); });
addEventListener("resize", () => { if (fitted) fit(); });
addEventListener("message", (e) => {
  const m = e.data; if (!m || !m.dexnaDot) return;
  src = m.src; lines = src.split("\\n").length;
  if (m.engine && m.engine !== $("engine").value) { $("engine").value = m.engine; fitted = true; }
  announce = !!m.announce; draw();
});
const s = document.createElement("script"); s.src = ${JSON.stringify(lib)};
s.onload = () => Viz.instance().then((v) => { viz = v; draw(); }, (e) => { $("msg").textContent = "Graphviz did not start: " + e.message; });
s.onerror = () => { $("msg").textContent = "Could not load Graphviz. It is downloaded the first time it is used; check your connection."; post({ type: "error", text: "Could not load Graphviz (viz.js)." }); };
document.head.append(s);
<\/script></body></html>`;
}
