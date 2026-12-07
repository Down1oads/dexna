// Refactoring tools: Extract Variable, Extract Function (Python), and Generate Docstring. The analysis is plain
// functions on text (exported for tests); the commands apply their result to the editor as one undoable edit.

const KW = new Set("False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case".split(" "));
const BUILTINS = new Set("abs all any ascii bin bool breakpoint bytearray bytes callable chr classmethod compile complex delattr dict dir divmod enumerate eval exec filter float format frozenset getattr globals hasattr hash help hex id input int isinstance issubclass iter len list locals map max memoryview min next object oct open ord pow print property range repr reversed round set setattr slice sorted staticmethod str sum super tuple type vars zip Exception BaseException ValueError TypeError KeyError IndexError RuntimeError StopIteration NotImplementedError AttributeError OSError ImportError ZeroDivisionError FileNotFoundError __name__ __file__ __doc__".split(" "));
const IDENT = /^[A-Za-z_]\w*$/;

/** Python source with strings and comments blanked out (same length and line breaks), but the parts of f-strings in { } kept as code. */
export function pyCode(src) {
  let out = "", i = 0; const n = src.length;
  const blank = (s) => s.replace(/[^\n]/g, " ");
  while (i < n) {
    const c = src[i];
    if (c === "#") { while (i < n && src[i] !== "\n") { out += " "; i++; } continue; }
    let prefix = "", q = null;
    if (/[A-Za-z]/.test(c) && (i === 0 || !/\w/.test(src[i - 1]))) { const m = /^[rRbBuUfF]{1,2}(?=["'])/.exec(src.slice(i, i + 3)); if (m) prefix = m[0]; }
    const qi = i + prefix.length;
    if (src[qi] === '"' || src[qi] === "'") q = src.startsWith(src[qi].repeat(3), qi) ? src[qi].repeat(3) : src[qi];
    if (q) {
      const raw = /[rR]/.test(prefix), fstr = /[fF]/.test(prefix);
      out += blank(src.slice(i, qi + q.length)); i = qi + q.length;
      while (i < n) {
        if (src[i] === "\\" ) { out += blank(src.slice(i, i + 2)); i += 2; continue; }
        if (src.startsWith(q, i)) { out += blank(q); i += q.length; break; }
        if (q.length === 1 && src[i] === "\n") break; // an unterminated string stops at the end of the line
        if (fstr && src[i] === "{") {
          if (src[i + 1] === "{") { out += "  "; i += 2; continue; }
          let depth = 1, j = i + 1;
          while (j < n && depth) { if (src[j] === "{") depth++; else if (src[j] === "}") depth--; j++; }
          out += " " + src.slice(i + 1, j - 1).replace(/![rsa]\b|:[^{}]*$/g, (m) => " ".repeat(m.length)) + " "; i = j; continue;
        }
        out += src[i] === "\n" ? "\n" : " "; i++;
      }
      continue;
    }
    out += c; i++;
  }
  return out;
}
const indentOf = (l) => /^[ \t]*/.exec(l)[0].replace(/\t/g, "    ").length;
const isBlank = (l) => !l.trim();

/** Names in a piece of (blanked) code that are read: not attributes, keywords, builtins or keyword-argument names. */
function readNames(code) {
  const out = [], re = /[A-Za-z_]\w*|\d[\w.]*|[()\[\]{}]|==|=|\S/g, stack = []; let m, prev = "", pending = null;
  const toks = []; while ((m = re.exec(code))) toks.push(m[0]);
  for (let k = 0; k < toks.length; k++) {
    const t = toks[k];
    if ("([{".includes(t)) stack.push(t); else if (")]}".includes(t)) stack.pop();
    else if (/^[A-Za-z_]/.test(t) && prev !== "." && !KW.has(t) && !BUILTINS.has(t)) {
      const isKwarg = toks[k + 1] === "=" && stack[stack.length - 1] === "(";
      if (!isKwarg) out.push(t);
    }
    prev = t;
  }
  return out;
}
const namesIn = (s) => (s.match(/[A-Za-z_]\w*/g) || []).filter((x) => !KW.has(x));
/** One line of code: the names it defines, and the names it reads (before defining them). */
function lineFacts(line) {
  const defs = [], t = line.trim();
  let reads = null, m;
  const lhsPure = (seg) => /^[\s(\[*]*[A-Za-z_]\w*[\s,)\]*]*(,[\s(\[*]*[A-Za-z_]\w*[\s,)\]*]*)*$/.test(seg);
  if ((m = /^(async\s+)?for\s+(.+?)\s+in\s+(.*?):?\s*$/.exec(t))) { defs.push(...namesIn(m[2])); reads = readNames(m[3]); }
  else if ((m = /^(?:async\s+)?def\s+([A-Za-z_]\w*)/.exec(t))) { return { defs: [m[1]], reads: [], kind: "def" }; }
  else if ((m = /^class\s+([A-Za-z_]\w*)/.exec(t))) { return { defs: [m[1]], reads: [], kind: "def" }; }
  else if (/^(from\s+\S+\s+)?import\s/.test(t)) { const names = t.replace(/^from\s+\S+\s+import\s+/, "").replace(/^import\s+/, "").split(",").map((x) => x.trim().split(/\s+as\s+/).pop().split(".")[0].replace(/[()]/g, "")).filter((x) => IDENT.test(x)); return { defs: names, reads: [], kind: "def" }; }
  else {
    // assignments: a = b = expr, a, b = expr, x += expr, x: int = expr
    const eq = []; let depth = 0;
    for (let i = 0; i < line.length; i++) { const c = line[i]; if ("([{".includes(c)) depth++; else if (")]}".includes(c)) depth--; else if (c === "=" && depth === 0 && line[i + 1] !== "=" && !"=!<>".includes(line[i - 1] || " ") && !(line[i - 1] === ":" )) eq.push(i); }
    if (eq.length && !/^(if|elif|while|return|assert|with|print)\b/.test(t) || (eq.length && /^with\b/.test(t) === false && !/^(if|elif|while|return|assert)\b/.test(t))) {
      const segs = []; let from = 0; for (const e of eq) { segs.push(line.slice(from, e)); from = e + 1; } const rhs = line.slice(from);
      const aug = /[-+*/%@&|^]$|\/\/$|\*\*$|<<$|>>$/.test(segs[segs.length - 1].trimEnd());
      const rd = [];
      for (let seg of segs) {
        seg = seg.replace(/(\/\/|\*\*|<<|>>|[-+*/%@&|^])$/, "").replace(/:\s*[^=]*$/, (a) => (/^\s*[A-Za-z_]\w*\s*:/.test(seg) ? "" : a));
        if (lhsPure(seg.trim())) { defs.push(...namesIn(seg)); if (aug) rd.push(...namesIn(seg)); } else rd.push(...readNames(seg));
      }
      reads = [...readNames(rhs), ...rd];
    } else if ((m = /^with\s+(.*)\s+as\s+([A-Za-z_]\w*)\s*:?$/.exec(t))) { defs.push(m[2]); reads = readNames(m[1]); }
    else if ((m = /^except\s+(.*)\s+as\s+([A-Za-z_]\w*)\s*:?$/.exec(t))) { defs.push(m[2]); reads = readNames(m[1]); }
  }
  if (!reads) reads = readNames(line);
  // names bound inside comprehensions and lambdas on this line are not outside reads
  const local = new Set(); for (const c of line.matchAll(/\bfor\s+([\w\s,()*]+?)\s+in\b/g)) for (const x of namesIn(c[1])) local.add(x);
  for (const c of line.matchAll(/\blambda\s*([\w\s,*=]*):/g)) for (const x of namesIn(c[1])) local.add(x);
  for (const c of line.matchAll(/\(\s*([A-Za-z_]\w*)\s*:=/g)) defs.push(c[1]);
  return { defs, reads: reads.filter((x) => !local.has(x) || defs.includes(x)), kind: "stmt" };
}

/** Where a def's signature ends: the line holding its colon (at bracket depth 0), and any code after that colon on the same line. */
export function defSignature(code, i) {
  let depth = 0;
  for (let k = i; k < Math.min(code.length, i + 60); k++) {
    const line = code[k];
    for (let c = 0; c < line.length; c++) {
      const ch = line[c];
      if ("([{".includes(ch)) depth++; else if (")]}".includes(ch)) depth--;
      else if (ch === ":" && depth === 0) return { end: k, inline: line.slice(c + 1).trim() };
    }
  }
  return { end: i, inline: "" };
}

/** The def line (index) enclosing a line, and where its body ends; or null at module level. */
export function enclosingDef(lines, idx) {
  let base = Infinity; for (let i = idx; i < lines.length && i <= idx; i++) if (!isBlank(lines[i])) base = indentOf(lines[i]);
  if (base === Infinity) base = 0;
  for (let i = idx - 1; i >= 0 && base > 0; i--) {
    if (isBlank(lines[i])) continue;
    const ind = indentOf(lines[i]);
    if (ind < base) {
      if (/^\s*(async\s+)?def\s/.test(lines[i])) { let end = lines.length - 1; for (let j = i + 1; j < lines.length; j++) if (!isBlank(lines[j]) && indentOf(lines[j]) <= ind) { end = j - 1; break; } while (end > i && isBlank(lines[end])) end--; return { start: i, end, indent: ind }; }
      if (/^\s*class\s/.test(lines[i])) return null;
      base = ind;
    }
  }
  return null;
}

/**
 * Extract Function on lines [from, to] (0-based, whole lines) of a Python file.
 * Returns { error } or { call, fnText, insertAt, params, returns, method }.
 */
export function extractFunction(text, from, to, name, { indentUnit = "    " } = {}) {
  const lines = text.split("\n"), code = pyCode(text).split("\n");
  const sel = []; for (let i = from; i <= to; i++) sel.push(i);
  const nonBlank = sel.filter((i) => !isBlank(lines[i]));
  if (!nonBlank.length) return { error: "Select some lines of code first" };
  const base = Math.min(...nonBlank.map((i) => indentOf(lines[i])));
  // whole statements only: the line after the selection must not belong to a block opened inside it
  const last = nonBlank[nonBlank.length - 1];
  if (/:\s*$/.test(code[last].trimEnd())) return { error: "The selection ends on a line that opens a block (it ends with a colon). Select the whole block." };
  for (const i of nonBlank) if (/^\s*(elif|else|except|finally)\b/.test(code[i]) && indentOf(lines[i]) === base) return { error: "The selection starts in the middle of an if or try block. Select from its first line." };
  const body = nonBlank.map((i) => code[i]);
  if (body.some((l) => /\byield\b/.test(l))) return { error: "Extract Function does not handle code with yield" };
  const loopOpen = body.some((l) => /^\s*(for|while)\b/.test(l) && indentOf(l) === base);
  if (!loopOpen && body.some((l) => /^\s*(break|continue)\b/.test(l))) return { error: "The selection has break or continue that belongs to a loop outside it" };
  const returns = nonBlank.filter((i) => /^\s*return\b/.test(code[i]));
  const endsWithReturn = returns.length === 1 && returns[0] === last && indentOf(lines[last]) === base;
  if (returns.length && !endsWithReturn) return { error: "The selection has a return in the middle. Select code that either has no return, or ends with one." };
  const scope = enclosingDef(lines, nonBlank[0]);
  const scopeStart = scope ? scope.start : 0, scopeEnd = scope ? scope.end : lines.length - 1;
  // names known before the selection (variables), and parameters of the enclosing def
  const known = new Set(); let usesSelf = false, selfName = null;
  if (scope) {
    let sig = ""; for (let i = scope.start; i < lines.length; i++) { sig += code[i] + " "; if (/:\s*$/.test(code[i].trimEnd()) && (sig.match(/\(/g) || []).length === (sig.match(/\)/g) || []).length) break; }
    const inner = sig.slice(sig.indexOf("(") + 1, sig.lastIndexOf(")"));
    let depth = 0, cur = ""; const ps = []; for (const c of inner) { if ("([{".includes(c)) depth++; else if (")]}".includes(c)) depth--; if (c === "," && depth === 0) { ps.push(cur); cur = ""; } else cur += c; } if (cur.trim()) ps.push(cur);
    ps.forEach((p, k) => { const nm = p.trim().replace(/^\*+/, "").split(/[:=\s]/)[0]; if (IDENT.test(nm)) { if (k === 0 && (nm === "self" || nm === "cls")) selfName = nm; else known.add(nm); } });
  }
  const typesDefined = new Set();
  for (let i = scopeStart + (scope ? 1 : 0); i < nonBlank[0]; i++) { if (isBlank(code[i])) continue; const f = lineFacts(code[i]); for (const d of f.defs) { if (f.kind === "def") typesDefined.add(d); else known.add(d); } }
  for (const d of typesDefined) known.delete(d);
  // go through the selection in order
  const definedHere = new Set(), exposed = new Set(), assigned = new Set();
  for (const i of nonBlank) {
    const f = lineFacts(code[i]);
    for (const r of f.reads) { if (r === "self" || r === "cls") { if (selfName && r === selfName) usesSelf = true; continue; } if (!definedHere.has(r)) exposed.add(r); }
    for (const d of f.defs) { definedHere.add(d); if (f.kind !== "def") assigned.add(d); }
    // a function or class defined inside the selection brings its own names
  }
  const params = [...known].filter((n) => exposed.has(n)); // in the order of the enclosing function's own parameters, then as defined
  const after = code.slice(to + 1, scopeEnd + 1).join("\n");
  const afterNames = new Set(namesIn(after.replace(/\b(self|cls)\b/g, " ")));
  const outs = endsWithReturn ? [] : [...assigned].filter((n) => afterNames.has(n) && !typesDefined.has(n));
  const args = params.join(", ");
  const callee = usesSelf ? `self.${name}` : name;
  const pad = " ".repeat(base);
  const callText = `${callee}(${args})`;
  const call = endsWithReturn ? `${pad}return ${callText}` : outs.length ? `${pad}${outs.join(", ")} = ${callText}` : `${pad}${callText}`;
  const defIndent = scope ? scope.indent : 0;
  const bodyPad = " ".repeat(defIndent) + indentUnit;
  const dedented = sel.map((i) => (isBlank(lines[i]) ? "" : bodyPad + lines[i].replace(/\t/g, "    ").slice(base)));
  while (dedented.length && dedented[dedented.length - 1] === "") dedented.pop();
  while (dedented.length && dedented[0] === "") dedented.shift();
  const ret = !endsWithReturn && outs.length ? [`${bodyPad}return ${outs.join(", ")}`] : [];
  const sigParams = [...(usesSelf ? [selfName] : []), ...params].join(", ");
  const fnText = [`${" ".repeat(defIndent)}def ${name}(${sigParams}):`, ...dedented, ...ret].join("\n");
  // where it goes: above the enclosing def (and its decorators), or above the top-level statement the selection is in
  let insertAt = scope ? scope.start : nonBlank[0];
  if (!scope) { while (insertAt > 0 && (isBlank(lines[insertAt]) || indentOf(lines[insertAt]) > 0)) insertAt--; if (isBlank(lines[insertAt]) || indentOf(lines[insertAt]) > 0) insertAt = 0; }
  while (insertAt > 0 && /^\s*@/.test(lines[insertAt - 1])) insertAt--;
  return { call, fnText, insertAt, params, returns: outs, method: usesSelf, name, firstLine: from, lastLine: to, defIndent };
}

/** Applies an extractFunction result to the text (for tests, and as the model of the edit). */
export function applyExtract(text, r) {
  const lines = text.split("\n");
  const replaced = [...lines.slice(0, r.firstLine), r.call, ...lines.slice(r.lastLine + 1)];
  replaced.splice(r.insertAt, 0, ...insertionBlock(lines, r));
  return replaced.join("\n");
}
/** The new function's lines with the blank lines around it that Python style wants (two at the top level, one in a class). */
export function insertionBlock(lines, r) {
  const blanks = r.defIndent > 0 ? 1 : 2, before = r.insertAt > 0 && !isBlank(lines[r.insertAt - 1]) ? Array(blanks).fill("") : [];
  return [...before, ...r.fnText.split("\n"), ...Array(blanks).fill("")];
}

/** Generate Docstring: a Google or NumPy style docstring for the def that starts at lines[idx]. Returns { error } or { text, insertAfter, indent }. */
export function docstringFor(text, idx, style = "google") {
  const lines = text.split("\n"), code = pyCode(text).split("\n");
  if (!/^\s*(async\s+)?def\s+\w+/.test(code[idx] || "")) return { error: "Put the cursor on a def line (or inside a function) first" };
  const defIndent = indentOf(lines[idx]);
  let sig = "", end = idx, found = false;
  for (let i = idx; i < Math.min(lines.length, idx + 40); i++) { sig += code[i] + " "; end = i; if (/:\s*$/.test(code[i].trimEnd()) && (sig.match(/\(/g) || []).length === (sig.match(/\)/g) || []).length) { found = true; break; } }
  if (!found) return { error: "Could not read this def. Put its body on the lines below it first." };
  const fname = /def\s+(\w+)/.exec(sig)[1];
  const open = sig.indexOf("("); let depth = 0, close = -1;
  for (let i = open; i < sig.length; i++) { if (sig[i] === "(") depth++; else if (sig[i] === ")") { depth--; if (!depth) { close = i; break; } } }
  const inner = sig.slice(open + 1, close), tail = sig.slice(close + 1);
  const ret = (/->\s*(.+?)\s*:\s*$/.exec(tail) || [])[1] || "";
  const params = []; { let d = 0, cur = ""; const parts = []; for (const c of inner) { if ("([{".includes(c)) d++; else if (")]}".includes(c)) d--; if (c === "," && d === 0) { parts.push(cur); cur = ""; } else cur += c; } if (cur.trim()) parts.push(cur);
    for (let p of parts) { p = p.trim(); if (!p || p === "*" || p === "/") continue; const star = /^\*+/.exec(p)?.[0] || ""; const m = /^\*{0,2}([A-Za-z_]\w*)\s*(?::\s*([^=]+?))?\s*(?:=\s*(.+))?$/.exec(p); if (!m) continue; if (!star && (m[1] === "self" || m[1] === "cls") && !params.length) continue; params.push({ name: star + m[1], type: (m[2] || "").trim(), def: m[3] ? m[3].trim() : null }); } }
  // what the body does
  const bodyLines = []; for (let i = end + 1; i < lines.length; i++) { if (!isBlank(lines[i]) && indentOf(lines[i]) <= defIndent) break; bodyLines.push(i); }
  const first = bodyLines.find((i) => !isBlank(lines[i]));
  const bodyIndent = first != null ? indentOf(lines[first]) : defIndent + 4;
  if (first != null && /^\s*[rRuU]?("""|''')/.test(lines[first]) || (first != null && /^\s*[rRuU]?("|')/.test(lines[first]) && !/^\s*[rRuU]?["'].*["']\s*[.,)\]+]/.test(lines[first]) && /^\s*[rRuU]?("[^"]*"|'[^']*')\s*$/.test(lines[first]))) return { error: `${fname}() already has a docstring` };
  const body = bodyLines.map((i) => code[i]).join("\n");
  const raises = [...new Set([...body.matchAll(/\braise\s+([A-Za-z_][\w.]*)/g)].map((m) => m[1]))];
  const returnsValue = /\breturn\s+[^\s#]/.test(body) && !/^\s*None\s*$/.test(ret), yields = /\byield\b/.test(body);
  const sentence = fname.replace(/^_+/, "").replace(/_+/g, " ").trim(); const summary = (sentence ? sentence[0].toUpperCase() + sentence.slice(1) : "Summary") + ".";
  const pad = " ".repeat(bodyIndent), L = [];
  const pdesc = (p) => (p.def != null ? `Defaults to ${p.def}.` : "");
  if (style === "numpy") {
    L.push(summary, "");
    if (params.length) { L.push("Parameters", "----------"); for (const p of params) L.push(`${p.name} : ${p.type || "type"}${p.def != null ? ", optional" : ""}`, `    Description.${p.def != null ? " " + pdesc(p) : ""}`); L.push(""); }
    if (returnsValue || yields) L.push(yields ? "Yields" : "Returns", "-------" + (yields ? "-" : ""), `${ret || "type"}`, "    Description.", "");
    if (raises.length) { L.push("Raises", "------"); for (const r of raises) L.push(r, "    When this is raised."); L.push(""); }
  } else {
    L.push(summary, "");
    if (params.length) { L.push("Args:"); for (const p of params) L.push(`    ${p.name}${p.type ? ` (${p.type}${p.def != null ? ", optional" : ""})` : ""}: Description.${p.def != null ? " " + pdesc(p) : ""}`); L.push(""); }
    if (returnsValue || yields) L.push(yields ? "Yields:" : "Returns:", `    ${ret ? ret + ": " : ""}Description.`, "");
    if (raises.length) { L.push("Raises:"); for (const r of raises) L.push(`    ${r}: When this is raised.`); L.push(""); }
  }
  while (L.length && L[L.length - 1] === "") L.pop();
  const oneLine = L.length === 1;
  const out = oneLine ? [`${pad}"""${L[0]}"""`] : [`${pad}"""${L[0]}`, ...L.slice(1).map((l) => (l ? pad + l : "")), `${pad}"""`];
  return { text: out.join("\n"), insertAfter: end, indent: bodyIndent, summaryLine: 0 };
}

/** Extract Variable: for one line and a column range. Returns { line (0-based, where to insert), insertText, replaceWith }. */
export function extractVariable(text, lineIdx, c1, c2, name, lang = "python") {
  const lines = text.split("\n"), code = lang === "python" ? pyCode(text).split("\n") : lines;
  const line = lines[lineIdx], expr = line.slice(c1, c2).trim();
  if (!expr) return { error: "Select the expression to pull out first" };
  if (!IDENT.test(name)) return { error: `"${name}" is not a valid name` };
  // the statement may start on an earlier line when this one continues inside brackets
  let start = lineIdx;
  if (lang === "python") {
    let d = 0; const depthAt = []; for (let i = 0; i <= lineIdx; i++) { depthAt[i] = d; for (const ch of code[i]) { if ("([{".includes(ch)) d++; else if (")]}".includes(ch)) d--; } }
    while (start > 0 && depthAt[start] > 0) start--;
  } else { while (start > 0 && /[,(\[{+\-*/&|?:]\s*$/.test(lines[start - 1].trimEnd())) start--; }
  const indent = /^[ \t]*/.exec(lines[start])[0];
  const decl = lang === "python" ? `${indent}${name} = ${expr}` : `${indent}const ${name} = ${expr};`;
  return { startLine: start, insertText: decl, expr };
}

/* =====================================================================
 * The commands
 * ===================================================================== */
export function createRefactor(A) {
  const { toast } = A;
  const ed = () => A.editor, M = () => A.monaco;
  const lang = () => { const l = ed()?.getModel()?.getLanguageId(); return l === "python" ? "python" : ["javascript", "typescript", "javascriptreact", "typescriptreact"].includes(l) ? "js" : null; };
  const unit = (m) => (m.getOptions().insertSpaces ? " ".repeat(m.getOptions().tabSize || 4) : "\t");
  const ask = (title, message, value) => A.promptDialog({ title, message, value, okLabel: "Extract" });
  const edit = (edits, sel) => { const e = ed(); e.pushUndoStop(); e.executeEdits("refactor", edits, sel ? () => sel : undefined); e.pushUndoStop(); e.focus(); };

  async function runExtractFunction() {
    const e = ed(), m = e?.getModel(); if (!m) return toast("Open a Python file first", "info");
    if (lang() !== "python") return toast("Extract Function works in Python files", "info");
    const s = e.getSelection(); let from = s.startLineNumber, to = s.endLineNumber;
    if (s.isEmpty()) return toast("Select the lines to pull out into a function first", "info");
    if (to > from && s.endColumn === 1) to--;
    const name = await ask("Extract function", "A name for the new function. Dexna works out what it needs and what it gives back.", "extracted");
    if (!name) return;
    if (!IDENT.test(name.trim()) || KW.has(name.trim())) return toast(`"${name}" is not a valid function name`, "warn");
    const text = m.getValue(), r = extractFunction(text, from - 1, to - 1, name.trim(), { indentUnit: unit(m) });
    if (r.error) return toast(r.error, "warn", 7000);
    const block = insertionBlock(text.split("\n"), r);
    edit([
      { range: new (M().Range)(from, 1, to, m.getLineMaxColumn(to)), text: r.call },
      { range: new (M().Range)(r.insertAt + 1, 1, r.insertAt + 1, 1), text: block.join("\n") + "\n", forceMoveMarkers: true },
    ]);
    toast(`Extracted ${r.name}(${r.params.join(", ")})${r.returns.length ? ` that gives back ${r.returns.join(", ")}` : ""}`, "ok", 5000);
  }
  async function runExtractVariable(all = false) {
    const e = ed(), m = e?.getModel(); if (!m) return toast("Open a file first", "info");
    const l = lang(); if (!l) return toast("Extract Variable works in Python, JavaScript and TypeScript files", "info");
    const s = e.getSelection();
    if (s.isEmpty() || s.startLineNumber !== s.endLineNumber) return toast("Select one expression on a single line first", "info");
    const name = await ask("Extract variable", "A name for the value.", "value");
    if (!name) return;
    const text = m.getValue(), expr = m.getValueInRange(s), nm = name.trim(), L = l === "python" ? "python" : "javascript";
    const spots = []; // every place that gets replaced: line (0-based) and column
    if (all) {
      const lines = text.split("\n"), scope = l === "python" ? enclosingDef(lines, s.startLineNumber - 1) : null, a = scope ? scope.start : 0, b = scope ? scope.end : lines.length - 1;
      const w = new RegExp(`${/^\w/.test(expr) ? "(?<![\\w.])" : ""}${expr.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}${/\w$/.test(expr) ? "(?!\\w)" : ""}`, "g");
      for (let i = a; i <= b; i++) for (const mm of lines[i].matchAll(w)) spots.push({ line: i, col: mm.index });
    } else spots.push({ line: s.startLineNumber - 1, col: s.startColumn - 1 });
    const r = extractVariable(text, spots[0].line, spots[0].col, spots[0].col + expr.length, nm, L);
    if (r.error) return toast(r.error, "warn", 6000);
    const edits = spots.map((p) => ({ range: new (M().Range)(p.line + 1, p.col + 1, p.line + 1, p.col + 1 + expr.length), text: nm }));
    edits.push({ range: new (M().Range)(r.startLine + 1, 1, r.startLine + 1, 1), text: r.insertText + "\n", forceMoveMarkers: true });
    edit(edits);
    toast(all ? `Replaced ${spots.length} place${spots.length === 1 ? "" : "s"} with ${nm}` : `Extracted ${nm}`, "ok", 4000);
  }
  function docstring() {
    const e = ed(), m = e?.getModel(); if (!m || lang() !== "python") return toast("Generate Docstring works in Python files", "info");
    const text = m.getValue(), lines = text.split("\n"); let idx = e.getPosition().lineNumber - 1;
    if (!/^\s*(async\s+)?def\s/.test(lines[idx])) { const sc = enclosingDef(lines, idx); if (!sc) return toast("Put the cursor on a def line, or inside a function, first", "info"); idx = sc.start; }
    const style = A.settings.docstringStyle || "google", d = docstringFor(text, idx, style);
    if (d.error) return toast(d.error, "info", 5000);
    const at = d.insertAfter + 1;
    edit([{ range: new (M().Range)(at, m.getLineMaxColumn(at), at, m.getLineMaxColumn(at)), text: "\n" + d.text }]);
    // select the summary so typing replaces it
    const ln = at + 1, line = m.getLineContent(ln), start = line.indexOf('"""') + 4, oneLiner = line.endsWith('"""') && line.indexOf('"""') !== line.lastIndexOf('"""'), end = (oneLiner ? line.length - 3 : line.length) + 1;
    ed().setSelection(new (M().Range)(ln, start, ln, Math.max(start, end)));
  }
  function onEditorReady() {
    const e = ed();
    const act = (id, label, order, fn, pre) => e.addAction({ id, label, contextMenuGroupId: "1_modification", contextMenuOrder: order, precondition: pre, run: fn });
    act("dx.extractFunction", "Extract Function…", 1.6, () => runExtractFunction(), "editorHasSelection && editorLangId == python");
    act("dx.extractVariable", "Extract Variable…", 1.61, () => runExtractVariable(false), "editorHasSelection");
    act("dx.docstring", "Generate Docstring", 1.62, () => docstring(), "editorLangId == python");
  }
  const commands = [
    { id: "extract-function", label: "Extract Function… (Python)", cat: "Refactor", run: runExtractFunction },
    { id: "extract-variable", label: "Extract Variable…", cat: "Refactor", run: () => runExtractVariable(false) },
    { id: "extract-variable-all", label: "Extract Variable, Replace All Occurrences…", cat: "Refactor", run: () => runExtractVariable(true) },
    { id: "docstring", label: "Generate Docstring (Python)", cat: "Refactor", run: docstring },
  ];
  return { commands, onEditorReady };
}
