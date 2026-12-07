// Code Health: which functions are the most complicated (cyclomatic complexity, length, nesting) and which
// blocks of code are copied in more than one place. Pure functions on text, exported for tests, and a report window.
import { pyCode, defSignature } from "./refactor.js";

const PY = /\.pyi?$/i, JS = /\.(m?js|cjs|jsx|ts|tsx)$/i;
export const isCode = (p) => PY.test(p) || JS.test(p);
const indentOf = (l) => /^[ \t]*/.exec(l)[0].replace(/\t/g, "    ").length;
const blank = (l) => !l.trim();

/** JavaScript with strings, template literals, comments and regex-free text blanked (same length and line breaks). */
export function jsCode(src) {
  let out = "", i = 0; const n = src.length, b = (s) => s.replace(/[^\n]/g, " ");
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (c === "/" && d === "/") { while (i < n && src[i] !== "\n") { out += " "; i++; } continue; }
    if (c === "/" && d === "*") { const e = src.indexOf("*/", i + 2), end = e < 0 ? n : e + 2; out += b(src.slice(i, end)); i = end; continue; }
    if (c === '"' || c === "'" || c === "`") {
      let j = i + 1; while (j < n && src[j] !== c) { if (src[j] === "\\") j++; else if (c !== "`" && src[j] === "\n") break; j++; }
      out += b(src.slice(i, j + 1)); i = j + 1; continue;
    }
    out += c; i++;
  }
  return out;
}

/** The functions of one file with their size and complexity. */
export function analyzeFunctions(path, text) {
  const lines = text.split("\n"), out = [];
  if (PY.test(path)) {
    const code = pyCode(text).split("\n");
    for (let i = 0; i < lines.length; i++) {
      const m = /^(\s*)(async\s+)?def\s+([A-Za-z_]\w*)/.exec(code[i]); if (!m) continue;
      const ind = indentOf(lines[i]), ds = defSignature(code, i), sigEnd = ds.end; let end = sigEnd;
      for (let k = sigEnd + 1; k < lines.length; k++) { if (!blank(lines[k]) && indentOf(lines[k]) <= ind) break; if (!blank(lines[k])) end = k; }
      const body = [...(ds.inline ? [ds.inline] : []), ...code.slice(sigEnd + 1, end + 1)];
      let depth = 0; const unit = (body.map((l) => (blank(l) ? 0 : indentOf(l))).filter((x) => x > ind).sort((a, b) => a - b)[0] || ind + 4) - ind || 4;
      for (const l of body) if (!blank(l)) depth = Math.max(depth, Math.round((indentOf(l) - ind) / unit) - 1);
      const flat = body.join("\n"), decisions = (flat.match(/\b(if|elif|for|while|except|and|or|case)\b/g) || []).length;
      out.push({ path, name: m[3], line: i + 1, endLine: end + 1, length: Math.max(1, end - sigEnd + (ds.inline ? 1 : 0)), complexity: 1 + decisions, depth });
    }
  } else if (JS.test(path)) {
    const code = jsCode(text), re = /(?:\bfunction\s*\*?\s*([A-Za-z_$][\w$]*)\s*\()|(?:\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*(?::[^=]+)?=>)|(?:^[ \t]*(?:static\s+|async\s+|get\s+|set\s+)*([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*(?::[^{]+)?\{)/gm;
    const skip = new Set(["if", "for", "while", "switch", "catch", "function", "return", "else", "with"]);
    let m;
    while ((m = re.exec(code))) {
      const name = m[1] || m[2] || m[3]; if (!name || skip.has(name)) continue;
      const open = code.indexOf("{", m.index + m[0].length - (m[3] ? 1 : 0));
      let bodyStart = open, endIdx;
      if (m[2] && !/^\s*\{/.test(code.slice(m.index + m[0].length, m.index + m[0].length + 4))) { // an arrow function with an expression body
        const e = code.indexOf("\n", m.index + m[0].length); endIdx = e < 0 ? code.length : e; bodyStart = m.index + m[0].length;
      } else {
        if (open < 0) continue; let depth = 0, k = open; for (; k < code.length; k++) { if (code[k] === "{") depth++; else if (code[k] === "}") { depth--; if (!depth) break; } } endIdx = k; bodyStart = open + 1;
      }
      const body = code.slice(bodyStart, endIdx), line = code.slice(0, m.index).split("\n").length + (m[3] ? 0 : 0), endLine = code.slice(0, endIdx).split("\n").length;
      const decisions = (body.match(/\b(if|for|while|case|catch)\b|&&|\|\||\?\?|[^?.]\?(?![.?])/g) || []).length;
      let depth = 0, maxd = 0; for (const ch of body) { if (ch === "{") { depth++; maxd = Math.max(maxd, depth); } else if (ch === "}") depth--; }
      out.push({ path, name, line, endLine, length: Math.max(1, endLine - line), complexity: 1 + decisions, depth: Math.max(0, maxd - 1) });
    }
  }
  return out;
}
export const rate = (c) => (c > 20 ? "very high" : c > 10 ? "high" : "ok");

/** Blocks of code that appear in more than one place: [{ size (lines), sample, places: [{ path, start, end }] }]. */
export function findDuplicates(files, { window = 6, minChars = 80, max = 40 } = {}) {
  const sig = new Map(), perFile = new Map();
  for (const [path, text] of Object.entries(files)) {
    if (!isCode(path)) continue;
    const raw = text.split("\n"), cleaned = (PY.test(path) ? pyCode(text) : jsCode(text)).split("\n"), keep = [];
    raw.forEach((l, i) => { const t = l.trim().replace(/\s+/g, " "), c = cleaned[i].trim(); if (!t || !c || /^[})\]{;,]+$/.test(c) || /^(import|from)\s/.test(c) || /^#!/.test(t)) return; keep.push({ n: i + 1, t }); });
    perFile.set(path, keep);
    for (let s = 0; s + window <= keep.length; s++) {
      const key = keep.slice(s, s + window).map((x) => x.t).join("\n"); if (key.length < minChars) continue;
      (sig.get(key) || sig.set(key, []).get(key)).push([path, s]);
    }
  }
  const dupStarts = new Map(); // path -> Set of window starts that are duplicated
  for (const places of sig.values()) if (places.length > 1) for (const [p, s] of places) (dupStarts.get(p) || dupStarts.set(p, new Set()).get(p)).add(s);
  // merge neighbouring windows into regions, then group identical regions
  const groups = new Map();
  for (const [p, set] of dupStarts) {
    const keep = perFile.get(p), starts = [...set].sort((a, b) => a - b);
    for (let i = 0; i < starts.length; ) {
      let j = i; while (j + 1 < starts.length && starts[j + 1] === starts[j] + 1) j++;
      const a = starts[i], b = starts[j] + window - 1, text = keep.slice(a, b + 1).map((x) => x.t).join("\n");
      (groups.get(text) || groups.set(text, []).get(text)).push({ path: p, start: keep[a].n, end: keep[b].n, size: b - a + 1 });
      i = j + 1;
    }
  }
  const out = [];
  for (const [text, places] of groups) if (places.length > 1) out.push({ size: places[0].size, sample: text.split("\n").slice(0, 8).join("\n"), places });
  // a region contained in a bigger one adds nothing
  out.sort((a, b) => b.size * b.places.length - a.size * a.places.length);
  return out.slice(0, max);
}

export function healthReport(files) {
  const funcs = []; let codeLines = 0;
  for (const [p, t] of Object.entries(files)) if (isCode(p)) { funcs.push(...analyzeFunctions(p, t)); codeLines += t.split("\n").filter((l) => l.trim()).length; }
  funcs.sort((a, b) => b.complexity - a.complexity || b.length - a.length);
  return { funcs, dupes: findDuplicates(files), codeLines };
}

export function showHealth(A) {
  const { h } = A, files = A.currentFiles();
  const r = healthReport(files);
  let tab = "complexity";
  const tabs = h("div", { class: "de-tabs ch-tabs" }), body = h("div", { class: "ch-body" });
  const jump = (p, line) => { A.closeModal(); A.openFile(p, { line }); };
  const dupLines = r.dupes.reduce((s, d) => s + d.size * (d.places.length - 1), 0);
  const draw = () => {
    tabs.replaceChildren(...[["complexity", `Complex functions (${r.funcs.filter((f) => f.complexity > 10).length})`], ["long", "Longest functions"], ["dupes", `Duplicate code (${r.dupes.length})`]].map(([k, l]) => h("button", { class: "de-tab" + (tab === k ? " active" : ""), onclick: () => { tab = k; draw(); } }, l)));
    if (tab === "dupes") {
      body.replaceChildren(...(r.dupes.length ? r.dupes.map((d) => h("div", { class: "ch-dup" },
        h("div", { class: "ch-dup-h" }, h("b", {}, `${d.size} lines`), h("span", { class: "muted small" }, `  in ${d.places.length} places`)),
        h("pre", { class: "ch-sample" }, d.sample + (d.size > 8 ? "\n…" : "")),
        h("div", { class: "ch-places" }, ...d.places.map((p) => h("button", { class: "btn sm", onclick: () => jump(p.path, p.start) }, `${p.path}:${p.start}-${p.end}`))))) : [h("div", { class: "muted pad" }, "No blocks of six or more lines are repeated. Nice.")]));
      return;
    }
    const list = (tab === "complexity" ? r.funcs.filter((f) => f.complexity > 5) : [...r.funcs].sort((a, b) => b.length - a.length)).slice(0, 80);
    body.replaceChildren(h("table", { class: "ch-table" },
      h("thead", {}, h("tr", {}, ...["Function", "Where", "Complexity", "Lines", "Nesting"].map((x) => h("th", {}, x)))),
      h("tbody", {}, ...(list.length ? list.map((f) => h("tr", { class: "ch-row", onclick: () => jump(f.path, f.line) }, h("td", { class: "ch-fn" }, f.name + "()"), h("td", { class: "muted small" }, `${f.path}:${f.line}`), h("td", {}, h("span", { class: "ch-badge " + rate(f.complexity).replace(" ", "-") }, f.complexity), h("span", { class: "muted small" }, "  " + rate(f.complexity))), h("td", {}, f.length), h("td", {}, f.depth))) : [h("tr", {}, h("td", { colspan: 5, class: "muted pad" }, "Nothing to show. No function is more complicated than 5 decision points."))]))));
  };
  A.openModal(h("div", { class: "modal ch-modal" }, h("div", { class: "modal-head" }, "Code health", h("span", { class: "muted small" }, `  ${r.funcs.length} functions, ${r.codeLines.toLocaleString()} lines of code, ${dupLines.toLocaleString()} lines repeated elsewhere`)),
    h("div", { class: "modal-body" }, tabs, body, h("p", { class: "muted small" }, "Complexity counts the decision points in a function (if, loops, and, or, except, case) plus one: up to 10 is fine, over 10 is worth splitting, over 20 is hard to test. Click a row to open it.")),
    h("div", { class: "modal-foot" }, h("button", { class: "btn primary", onclick: () => A.closeModal() }, "Close"))));
  draw();
}
