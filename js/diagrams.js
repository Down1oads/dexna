// Code diagrams: a class diagram of your Python classes (inheritance and which class holds which), and a call
// graph (which function calls which). Drawn as SVG you can zoom and drag, click to open the code, and copy as
// Mermaid text for a README. The analysis and layout are plain functions (exported for tests).
import { pyCode, defSignature } from "./refactor.js";

const indentOf = (l) => /^[ \t]*/.exec(l)[0].replace(/\t/g, "    ").length;
const blank = (l) => !l.trim();
const lastName = (s) => s.trim().split(".").pop().replace(/\[.*$/, "");

/** Classes with their bases, methods and attributes, and the links between them. Exported for tests. */
export function parseClasses(files) {
  const classes = [];
  for (const [path, text] of Object.entries(files)) {
    if (!/\.pyi?$/i.test(path)) continue;
    const lines = text.split("\n"), code = pyCode(text).split("\n");
    for (let i = 0; i < lines.length; i++) {
      const m = /^(\s*)class\s+([A-Za-z_]\w*)\s*(\(([^)]*)\))?\s*:/.exec(code[i]); if (!m) continue;
      const ind = indentOf(lines[i]); let end = i;
      for (let k = i + 1; k < lines.length; k++) { if (!blank(lines[k]) && indentOf(lines[k]) <= ind) break; if (!blank(lines[k])) end = k; }
      const bases = []; { let d = 0, cur = ""; for (const c of m[4] || "") { if ("([{".includes(c)) d++; else if (")]}".includes(c)) d--; if (c === "," && d === 0) { bases.push(cur); cur = ""; } else cur += c; } if (cur.trim()) bases.push(cur); }
      const cls = { id: `${path}::${m[2]}`, name: m[2], path, line: i + 1, bases: bases.map((b) => b.trim()).filter((b) => b && !/=/.test(b)).map(lastName).filter((b) => b && b !== "object"), methods: [], attrs: [], holds: [] };
      const bodyInd = (() => { for (let k = i + 1; k <= end; k++) if (!blank(lines[k])) return indentOf(lines[k]); return ind + 4; })();
      let deco = "";
      for (let k = i + 1; k <= end; k++) {
        if (blank(code[k])) continue; const li = indentOf(lines[k]), t = code[k].trim();
        if (li === bodyInd) {
          if (/^@/.test(t)) { deco += t; continue; }
          const d = /^(?:async\s+)?def\s+([A-Za-z_]\w*)/.exec(t);
          if (d) { cls.methods.push({ name: d[1], line: k + 1, kind: /staticmethod/.test(deco) ? "static" : /classmethod/.test(deco) ? "class" : /property/.test(deco) ? "property" : "method" }); deco = ""; continue; }
          deco = "";
          const a = /^([A-Za-z_]\w*)\s*(?::\s*([^=]+?))?\s*(?:=\s*(.*))?$/.exec(t);
          if (a && !/^(class|def|if|for|while|with|try|return|pass|import|from)\b/.test(t)) { if (!cls.attrs.includes(a[1])) cls.attrs.push(a[1]); if (a[2]) cls.holds.push({ attr: a[1], type: lastName(a[2].replace(/^(Optional|List|list|Set|set|Dict|dict)\[/, "").replace(/\]$/, "")) }); else if (a[3]) { const c = /^([A-Za-z_][\w.]*)\s*\(/.exec(a[3]); if (c) cls.holds.push({ attr: a[1], type: lastName(c[1]) }); } }
        } else deco = "";
        const s = /\bself\.([A-Za-z_]\w*)\s*(?::\s*([^=]+?))?\s*=(?!=)\s*(.*)$/.exec(t);
        if (s) { if (!cls.attrs.includes(s[1])) cls.attrs.push(s[1]); const c = /^([A-Za-z_][\w.]*)\s*\(/.exec(s[3] || ""); if (c) cls.holds.push({ attr: s[1], type: lastName(c[1]) }); else if (s[2]) cls.holds.push({ attr: s[1], type: lastName(s[2]) }); }
      }
      classes.push(cls);
    }
  }
  const byName = new Map(); for (const c of classes) (byName.get(c.name) || byName.set(c.name, []).get(c.name)).push(c);
  const find = (name, from) => { const l = byName.get(name); return l ? l.find((c) => c.path === from.path) || l[0] : null; };
  const edges = [], seen = new Set();
  for (const c of classes) {
    for (const b of c.bases) { const t = find(b, c); const key = `i|${c.id}|${t ? t.id : b}`; if (seen.has(key)) continue; seen.add(key); if (t && t !== c) edges.push({ from: c.id, to: t.id, kind: "inherits" }); else if (!t) edges.push({ from: c.id, to: "ext::" + b, kind: "inherits", external: b }); }
    for (const h of c.holds) { const t = find(h.type, c); if (!t || t === c) continue; const key = `h|${c.id}|${t.id}|${h.attr}`; if (seen.has(key)) continue; seen.add(key); edges.push({ from: c.id, to: t.id, kind: "has", label: h.attr }); }
  }
  for (const e of edges) if (e.external && !classes.some((c) => c.id === e.to)) classes.push({ id: e.to, name: e.external, path: "", line: 0, bases: [], methods: [], attrs: [], holds: [], external: true });
  return { classes, edges };
}

/** Which function calls which, by name, across the project's Python files. Exported for tests. */
export function parseCalls(files) {
  const funcs = [];
  for (const [path, text] of Object.entries(files)) {
    if (!/\.pyi?$/i.test(path)) continue;
    const lines = text.split("\n"), code = pyCode(text).split("\n"), classStack = [];
    for (let i = 0; i < lines.length; i++) {
      const ind = blank(lines[i]) ? null : indentOf(lines[i]);
      if (ind != null) while (classStack.length && classStack[classStack.length - 1].ind >= ind) classStack.pop();
      let m = /^\s*class\s+([A-Za-z_]\w*)/.exec(code[i]); if (m) { classStack.push({ name: m[1], ind }); continue; }
      m = /^(\s*)(?:async\s+)?def\s+([A-Za-z_]\w*)/.exec(code[i]); if (!m) continue;
      const dsig = defSignature(code, i), sig = dsig.end;
      let end = sig; for (let k = sig + 1; k < lines.length; k++) { if (!blank(lines[k]) && indentOf(lines[k]) <= ind) break; if (!blank(lines[k])) end = k; }
      const cls = classStack.length && classStack[classStack.length - 1].ind < ind ? classStack[classStack.length - 1].name : null;
      funcs.push({ id: `${path}::${cls ? cls + "." : ""}${m[2]}`, name: m[2], cls, label: cls ? `${cls}.${m[2]}` : m[2], path, line: i + 1, body: dsig.inline + "\n" + code.slice(sig + 1, end + 1).join("\n") });
    }
  }
  const byName = new Map(); for (const f of funcs) (byName.get(f.name) || byName.set(f.name, []).get(f.name)).push(f);
  const edges = [], seen = new Set();
  for (const f of funcs) {
    const add = (t) => { if (!t || t.id === f.id) return; const k = f.id + ">" + t.id; if (!seen.has(k)) { seen.add(k); edges.push({ from: f.id, to: t.id }); } };
    for (const m of f.body.matchAll(/(?<![\w.])([A-Za-z_]\w*)\s*\(/g)) { const c = byName.get(m[1]); if (c) add(c.find((x) => !x.cls && x.path === f.path) || c.find((x) => !x.cls) || (c.length === 1 ? c[0] : null)); }
    for (const m of f.body.matchAll(/\b(self|cls)\.([A-Za-z_]\w*)\s*\(/g)) { const c = byName.get(m[2]); if (c) add(c.find((x) => x.cls === f.cls && x.path === f.path) || (c.length === 1 ? c[0] : null)); }
    for (const m of f.body.matchAll(/(?<!\bself)(?<!\bcls)\.([A-Za-z_]\w*)\s*\(/g)) { const c = byName.get(m[1]); if (c && c.length === 1 && c[0].cls && m[1].length > 2 && !m[1].startsWith("__")) add(c[0]); }
  }
  return { nodes: funcs.map(({ body, ...n }) => n), edges };
}

/** Layers for a hierarchy: edges say who is above whom. Returns { pos: Map(id -> {x, y, w, h}), width, height }. Exported for tests. */
export function layerLayout(nodes, edges, sizeOf, { hgap = 36, vgap = 64 } = {}) {
  const ids = nodes.map((n) => n.id), idset = new Set(ids), down = new Map(ids.map((i) => [i, []])), up = new Map(ids.map((i) => [i, []]));
  for (const e of edges) if (idset.has(e.above) && idset.has(e.below) && e.above !== e.below) { down.get(e.above).push(e.below); up.get(e.below).push(e.above); }
  // cut the edges that close a circle, so every node gets a layer
  const state = new Map(), keep = new Map(ids.map((i) => [i, []]));
  const visit = (root) => {
    const stack = [[root, 0]]; state.set(root, 1);
    while (stack.length) {
      const top = stack[stack.length - 1], [n, i] = top, outs = down.get(n);
      if (i < outs.length) { top[1]++; const w = outs[i]; if (state.get(w) === 1) continue; keep.get(n).push(w); if (!state.has(w)) { state.set(w, 1); stack.push([w, 0]); } }
      else { state.set(n, 2); stack.pop(); }
    }
  };
  for (const i of ids) if (!state.has(i)) visit(i);
  const layer = new Map(ids.map((i) => [i, 0]));
  const indeg = new Map(ids.map((i) => [i, 0])); for (const [a, outs] of keep) for (const b of outs) indeg.set(b, indeg.get(b) + 1);
  const queue = ids.filter((i) => !indeg.get(i));
  while (queue.length) { const n = queue.shift(); for (const w of keep.get(n)) { layer.set(w, Math.max(layer.get(w), layer.get(n) + 1)); indeg.set(w, indeg.get(w) - 1); if (!indeg.get(w)) queue.push(w); } }
  const rows = []; for (const i of ids) (rows[layer.get(i)] ||= []).push(i);
  for (let r = 0; r < rows.length; r++) rows[r] ||= [];
  // order inside a layer by the middle of the parents (a few sweeps down and up)
  const order = new Map(); const reindex = () => rows.forEach((row) => row.forEach((id, k) => order.set(id, k)));
  reindex();
  const bary = (id, nb) => { const l = nb.get(id).filter((x) => idset.has(x)); return l.length ? l.reduce((s, x) => s + order.get(x), 0) / l.length : order.get(id); };
  for (let sweep = 0; sweep < 4; sweep++) {
    for (let r = 1; r < rows.length; r++) { rows[r].sort((a, b) => bary(a, up) - bary(b, up)); reindex(); }
    for (let r = rows.length - 2; r >= 0; r--) { rows[r].sort((a, b) => bary(a, down) - bary(b, down)); reindex(); }
  }
  const sizes = new Map(ids.map((i) => [i, sizeOf(nodes.find((n) => n.id === i))]));
  const rowW = rows.map((row) => row.reduce((s, id) => s + sizes.get(id).w, 0) + Math.max(0, row.length - 1) * hgap), maxW = Math.max(0, ...rowW);
  const pos = new Map(); let y = 0;
  rows.forEach((row, r) => { let x = (maxW - rowW[r]) / 2; const rh = Math.max(0, ...row.map((id) => sizes.get(id).h)); for (const id of row) { const s = sizes.get(id); pos.set(id, { x, y, w: s.w, h: s.h, layer: r }); x += s.w + hgap; } y += rh + vgap; });
  return { pos, width: maxW, height: Math.max(0, y - vgap) };
}

const mid = (s) => s.replace(/[^A-Za-z0-9_]/g, "_");
/** The classes as Mermaid classDiagram text, to paste in a README. Exported for tests. */
export function classesToMermaid({ classes, edges }) {
  const out = ["classDiagram"], id = new Map(classes.map((c) => [c.id, mid(c.name) + (classes.filter((x) => x.name === c.name).length > 1 ? "_" + mid(c.path) : "")]));
  for (const c of classes.filter((x) => !x.external)) { out.push(`  class ${id.get(c.id)} {`); for (const a of c.attrs.slice(0, 12)) out.push(`    +${a}`); for (const m of c.methods.slice(0, 16)) out.push(`    +${m.name}()${m.kind === "static" ? "$" : ""}`); out.push("  }"); }
  for (const e of edges) { if (!id.has(e.from) || !id.has(e.to)) continue; out.push(e.kind === "inherits" ? `  ${id.get(e.to)} <|-- ${id.get(e.from)}` : `  ${id.get(e.from)} --> ${id.get(e.to)} : ${e.label}`); }
  return out.join("\n") + "\n";
}
/** The calls as a Mermaid flowchart. */
export function callsToMermaid({ nodes, edges }) {
  const id = new Map(nodes.map((n, i) => [n.id, "f" + i])), out = ["flowchart TD"];
  for (const n of nodes) out.push(`  ${id.get(n.id)}["${n.label}()"]`);
  for (const e of edges) if (id.has(e.from) && id.has(e.to)) out.push(`  ${id.get(e.from)} --> ${id.get(e.to)}`);
  return out.join("\n") + "\n";
}

/* =====================================================================
 * The window
 * ===================================================================== */
const NS = "http://www.w3.org/2000/svg", CW = 7.2;
export function showDiagrams(A, tab = "classes") {
  const { h, toast } = A, files = A.currentFiles();
  const classData = parseClasses(files), callData = parseCalls(files);
  if (!classData.classes.filter((c) => !c.external).length && !callData.nodes.length) return toast("There is no Python code in this project to draw yet", "info");
  const stage = h("div", { class: "dg-stage" }), tabs = h("div", { class: "de-tabs dg-tabs" }), controls = h("div", { class: "dg-controls" }), info = h("span", { class: "muted small" });
  let cur = tab, scale = 1, tx = 0, ty = 0, view = null, W = 0, H = 0;
  const el = (tag, attrs = {}, ...kids) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); for (const k of kids) e.append(k); return e; };
  const apply = () => view?.setAttribute("transform", `translate(${tx},${ty}) scale(${scale})`);
  const fit = () => { const r = stage.getBoundingClientRect(); if (!W || !r.width) return; scale = Math.min(1, (r.width - 40) / W, (r.height - 40) / H); tx = (r.width - W * scale) / 2; ty = Math.max(16, (r.height - H * scale) / 2); apply(); };

  function draw(spec) { // spec: { nodes: [{ id, title, lines: [text], dim, onclick, external }], links: [{ above, below, kind, label }] }
    stage.replaceChildren();
    const sizeOf = (n) => ({ w: Math.max(110, Math.max(n.title.length * CW * 1.1, ...n.lines.map((l) => l.length * CW)) + 24), h: 30 + n.lines.length * 17 + (n.lines.length ? 8 : 0) });
    const L = layerLayout(spec.nodes, spec.links, sizeOf); W = L.width + 40; H = L.height + 40;
    const svg = el("svg", { class: "dg-svg", width: "100%", height: "100%" }), defs = el("defs");
    defs.innerHTML = `<marker id="dg-tri" viewBox="0 0 12 12" refX="11" refY="6" markerWidth="11" markerHeight="11" orient="auto"><path d="M1,1 L11,6 L1,11 z" class="dg-tri"/></marker><marker id="dg-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0,1 L9,5 L0,9" class="dg-arr"/></marker>`;
    svg.append(defs); view = el("g"); svg.append(view);
    const gEdges = el("g"), gNodes = el("g"); view.append(gEdges, gNodes);
    const ox = 20, oy = 20, nodeEls = new Map(), edgeEls = [];
    for (const l of spec.links) {
      const a = L.pos.get(l.above), b = L.pos.get(l.below); if (!a || !b) continue;
      const inh = l.kind === "inherits", x1 = a.x + ox + a.w / 2, y1 = a.y + oy + a.h, x2 = b.x + ox + b.w / 2, y2 = b.y + oy, up = y2 < y1;
      const sx = inh ? x2 : x1, sy = inh ? y2 : y1, ex = inh ? x1 : x2, ey = inh ? y1 : y2, my = (sy + ey) / 2;
      const path = el("path", { d: up || Math.abs(y2 - y1) < 2 ? `M${sx},${sy} C${sx},${sy - 40} ${ex},${ey + 40} ${ex},${ey}` : `M${sx},${sy} C${sx},${my} ${ex},${my} ${ex},${ey}`, class: "dg-edge" + (l.kind === "has" ? " has" : ""), "marker-end": inh ? "url(#dg-tri)" : "url(#dg-arr)" });
      gEdges.append(path); edgeEls.push({ path, l });
      if (l.label) gEdges.append(Object.assign(el("text", { x: (sx + ex) / 2 + 4, y: my, class: "dg-label" }), { textContent: l.label }));
    }
    for (const n of spec.nodes) {
      const p = L.pos.get(n.id); const g = el("g", { class: "dg-node" + (n.external ? " ext" : "") + (n.dim ? " dim" : ""), transform: `translate(${p.x + ox},${p.y + oy})` });
      g.append(el("rect", { width: p.w, height: p.h, rx: 6 }), Object.assign(el("text", { x: p.w / 2, y: 20, class: "dg-title", "text-anchor": "middle" }), { textContent: n.title }));
      if (n.lines.length) { g.append(el("line", { x1: 0, x2: p.w, y1: 28, y2: 28, class: "dg-sep" })); n.lines.forEach((t, i) => g.append(Object.assign(el("text", { x: 10, y: 46 + i * 17, class: "dg-line" }), { textContent: t }))); }
      g.append(Object.assign(el("title"), { textContent: n.tip || n.title }));
      if (n.onclick) g.addEventListener("click", n.onclick);
      g.addEventListener("mouseenter", () => { const near = new Set([n.id]); for (const e of edgeEls) { const on = e.l.above === n.id || e.l.below === n.id; e.path.classList.toggle("on", on); if (on) { near.add(e.l.above); near.add(e.l.below); } } for (const [id, ne] of nodeEls) ne.classList.toggle("faded", !near.has(id)); });
      g.addEventListener("mouseleave", () => { for (const e of edgeEls) e.path.classList.remove("on"); for (const ne of nodeEls.values()) ne.classList.remove("faded"); });
      gNodes.append(g); nodeEls.set(n.id, g);
    }
    stage.append(svg); requestAnimationFrame(fit);
  }

  /* ---- the two diagrams ---- */
  const open = (path, line) => () => { if (!path) return; A.closeModal(); A.openFile(path, { line }); };
  function classes() {
    const q = filter.value.trim().toLowerCase(), hideLone = lone.checked;
    const linked = new Set(classData.edges.flatMap((e) => [e.from, e.to]));
    let list = classData.classes.filter((c) => (!hideLone || linked.has(c.id)) && (!q || c.name.toLowerCase().includes(q) || classData.edges.some((e) => (e.from === c.id || e.to === c.id) && classData.classes.find((x) => x.id === (e.from === c.id ? e.to : e.from))?.name.toLowerCase().includes(q))));
    const ids = new Set(list.map((c) => c.id));
    info.textContent = `${list.filter((c) => !c.external).length} classes, ${classData.edges.filter((e) => ids.has(e.from) && ids.has(e.to)).length} links`;
    if (!list.length) { stage.replaceChildren(h("div", { class: "muted pad" }, "No classes match.")); return; }
    draw({
      nodes: list.map((c) => ({ id: c.id, title: c.name, external: c.external, dim: q && !c.name.toLowerCase().includes(q), tip: c.path ? `${c.path}:${c.line}` : "from outside the project", lines: [...c.attrs.slice(0, 6).map((a) => "+ " + a), ...(c.attrs.length > 6 ? [`  … ${c.attrs.length - 6} more`] : []), ...c.methods.slice(0, 8).map((m) => `${m.kind === "static" ? "s " : m.kind === "class" ? "c " : "+ "}${m.name}()`), ...(c.methods.length > 8 ? [`  … ${c.methods.length - 8} more`] : [])], onclick: open(c.path, c.line) })),
      links: classData.edges.filter((e) => ids.has(e.from) && ids.has(e.to)).map((e) => (e.kind === "inherits" ? { above: e.to, below: e.from, kind: "inherits" } : { above: e.from, below: e.to, kind: "has", label: e.label })),
    });
  }
  const filter = h("input", { class: "dg-filter", placeholder: "Find a class", spellcheck: "false" }), lone = h("input", { type: "checkbox" });
  const focus = h("select", { class: "dg-focus" }), depth = h("select", { class: "dg-depth" }, [["1", "1 step"], ["2", "2 steps"], ["3", "3 steps"]].map(([v, l]) => h("option", { value: v, selected: v === "2" }, l)));
  focus.append(h("option", { value: "" }, "The busiest functions"), ...[...callData.nodes].sort((a, b) => a.label.localeCompare(b.label)).map((n) => h("option", { value: n.id }, `${n.label}  (${n.path})`)));
  function calls() {
    const { nodes, edges } = callData; let keep;
    if (focus.value) { const d = +depth.value; keep = new Set([focus.value]); for (let s = 0; s < d; s++) for (const e of edges) { if (keep.has(e.from)) keep.add(e.to); if (keep.has(e.to)) keep.add(e.from); } }
    else { const deg = new Map(nodes.map((n) => [n.id, 0])); for (const e of edges) { deg.set(e.from, deg.get(e.from) + 1); deg.set(e.to, deg.get(e.to) + 1); } keep = new Set([...nodes].filter((n) => deg.get(n.id) > 0 || nodes.length <= 40).sort((a, b) => deg.get(b.id) - deg.get(a.id)).slice(0, 60).map((n) => n.id)); }
    const list = nodes.filter((n) => keep.has(n.id)), links = edges.filter((e) => keep.has(e.from) && keep.has(e.to));
    info.textContent = `${list.length} of ${nodes.length} functions, ${links.length} calls${!focus.value && nodes.length > list.length ? " (pick one above to see its callers and what it calls)" : ""}`;
    if (!list.length) { stage.replaceChildren(h("div", { class: "muted pad" }, "No function calls another function of the project yet.")); return; }
    draw({ nodes: list.map((n) => ({ id: n.id, title: n.label + "()", lines: [], dim: focus.value && n.id !== focus.value, tip: `${n.path}:${n.line}`, onclick: open(n.path, n.line) })), links: links.map((e) => ({ above: e.from, below: e.to, kind: "calls" })) });
  }
  const render = () => {
    tabs.replaceChildren(...[["classes", `Classes (${classData.classes.filter((c) => !c.external).length})`], ["calls", `Calls (${callData.nodes.length})`]].map(([k, l]) => h("button", { class: "de-tab" + (cur === k ? " active" : ""), onclick: () => { cur = k; render(); } }, l)));
    controls.replaceChildren(...(cur === "classes" ? [filter, h("label", { class: "lv-check small" }, lone, "only classes with links")] : [h("span", { class: "muted small" }, "Show"), focus, h("span", { class: "muted small" }, "and"), depth, h("span", { class: "muted small" }, "around it")]), info);
    cur === "classes" ? classes() : calls();
  };
  filter.addEventListener("input", () => cur === "classes" && classes()); lone.addEventListener("change", classes); focus.addEventListener("change", calls); depth.addEventListener("change", calls);
  stage.addEventListener("wheel", (e) => { e.preventDefault(); const r = stage.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top, f = e.deltaY < 0 ? 1.15 : 1 / 1.15, ns = Math.max(0.1, Math.min(4, scale * f)); tx = mx - ((mx - tx) * ns) / scale; ty = my - ((my - ty) * ns) / scale; scale = ns; apply(); }, { passive: false });
  let drag = null; stage.addEventListener("pointerdown", (e) => { if (e.target.closest(".dg-node")) return; drag = { x: e.clientX, y: e.clientY, tx, ty }; stage.setPointerCapture(e.pointerId); });
  stage.addEventListener("pointermove", (e) => { if (!drag) return; tx = drag.tx + e.clientX - drag.x; ty = drag.ty + e.clientY - drag.y; apply(); });
  stage.addEventListener("pointerup", () => { drag = null; });
  const mermaid = () => (cur === "classes" ? classesToMermaid(classData) : callsToMermaid(callData));
  A.openModal(h("div", { class: "modal dg-modal" }, h("div", { class: "modal-head" }, "Code diagrams"),
    h("div", { class: "modal-body dg-body" }, tabs, controls, stage, h("div", { class: "muted small" }, "Scroll to zoom, drag to move, click a box to open the code. Hover one to light up what it is linked to. Triangle: inherits from. Dashed arrow: holds an instance of.")),
    h("div", { class: "modal-foot" },
      h("button", { class: "btn", onclick: fit }, "Fit to window"),
      h("button", { class: "btn", title: "Mermaid text, which GitHub and many Markdown tools draw as a diagram", onclick: async (e) => { try { await navigator.clipboard.writeText(mermaid()); e.currentTarget.textContent = "Copied"; } catch (_) { toast("Could not copy", "warn"); } } }, "Copy as Mermaid"),
      h("button", { class: "btn", onclick: () => { const svg = stage.querySelector("svg"); if (!svg) return; const c = svg.cloneNode(true); c.setAttribute("xmlns", NS); c.setAttribute("viewBox", `0 0 ${W} ${H}`); c.setAttribute("width", W); c.setAttribute("height", H); c.querySelector("g:not(defs g)")?.setAttribute("transform", ""); const css = [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules]; } catch (_) { return []; } }).filter((r) => r.selectorText?.startsWith(".dg-")).map((r) => r.cssText).join("\n"); c.insertBefore(Object.assign(document.createElementNS(NS, "style"), { textContent: css.replace(/var\(--bg[^)]*\)/g, "#fff").replace(/var\(--fg[^)]*\)/g, "#222").replace(/var\(--[a-z-]+[^)]*\)/g, "#888") }), c.firstChild); A.downloadBlob(new Blob([new XMLSerializer().serializeToString(c)], { type: "image/svg+xml" }), `${cur === "classes" ? "class-diagram" : "call-graph"}.svg`); } }, "Download SVG"),
      h("button", { class: "btn primary", onclick: () => A.closeModal() }, "Close"))));
  render();
}
