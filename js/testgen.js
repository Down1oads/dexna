// Generate Tests: write a starting set of tests for the Python function at the cursor. Examples in its docstring
// (>>> lines) become real assertions; the rest are runnable tests with sample values taken from the type hints and
// defaults, checking the kind of result. They use plain `assert`, so they run in Dexna's Tests panel as they are.
import { pyCode, defSignature, enclosingDef } from "./refactor.js";

const indentOf = (l) => /^[ \t]*/.exec(l)[0].replace(/\t/g, "    ").length;
const blank = (l) => !l.trim();
const splitTop = (s) => { const out = []; let d = 0, cur = ""; for (const c of s) { if ("([{".includes(c)) d++; else if (")]}".includes(c)) d--; if (c === "," && d === 0) { out.push(cur); cur = ""; } else cur += c; } if (cur.trim()) out.push(cur); return out; };

/** The def at lines[idx]: name, parameters, return type, the class it is in, its docstring and what its body does. Exported for tests. */
export function parseDef(text, idx) {
  const lines = text.split("\n"), code = pyCode(text).split("\n");
  const m = /^(\s*)(async\s+)?def\s+([A-Za-z_]\w*)/.exec(code[idx] || ""); if (!m) return null;
  const ind = indentOf(lines[idx]), ds = defSignature(code, idx);
  let sig = ""; for (let k = idx; k <= ds.end; k++) sig += code[k] + " ";
  const open = sig.indexOf("("); let depth = 0, close = -1;
  for (let i = open; i < sig.length; i++) { if (sig[i] === "(") depth++; else if (sig[i] === ")") { depth--; if (!depth) { close = i; break; } } }
  const params = [];
  for (let p of splitTop(sig.slice(open + 1, close))) {
    p = p.trim(); if (!p || p === "*" || p === "/") continue; const star = /^\*+/.exec(p)?.[0] || "";
    const mm = /^\*{0,2}([A-Za-z_]\w*)\s*(?::\s*([^=]+?))?\s*(?:=\s*(.+))?$/.exec(p); if (!mm) continue;
    params.push({ name: mm[1], star, type: (mm[2] || "").trim(), def: mm[3] ? mm[3].trim() : null });
  }
  const ret = (/->\s*(.+?)\s*:\s*(?:$|\S)/.exec(sig.slice(close + 1)) || [])[1] || "";
  const body = []; for (let k = ds.end + 1; k < lines.length; k++) { if (!blank(lines[k]) && indentOf(lines[k]) <= ind) break; body.push(k); }
  const first = body.find((k) => !blank(lines[k]));
  let doc = ""; if (first != null) { const q = /^\s*[rRuU]?("""|'''|"|')/.exec(lines[first]); if (q) { const quote = q[1]; let s = lines[first].slice(q[0].length), k = first; const isTriple = quote.length === 3; const endIdx = s.indexOf(quote); if (endIdx >= 0) doc = s.slice(0, endIdx); else { doc = s; while (++k < lines.length) { const e = lines[k].indexOf(quote); if (e >= 0) { doc += "\n" + lines[k].slice(0, e); break; } doc += "\n" + lines[k]; } void isTriple; } } }
  const bodyCode = body.map((k) => code[k]).join("\n");
  let cls = null, kind = "function";
  for (let k = idx - 1, want = ind; k >= 0 && want > 0; k--) { if (blank(lines[k])) continue; const li = indentOf(lines[k]); if (li < want) { const c = /^\s*class\s+([A-Za-z_]\w*)/.exec(code[k]); if (c) { cls = c[1]; break; } if (/^\s*(async\s+)?def\s/.test(code[k])) return { nested: true, name: m[3] }; want = li; } }
  if (cls) { const above = lines.slice(Math.max(0, idx - 3), idx).join(" "); kind = /@staticmethod/.test(above) ? "static" : /@classmethod/.test(above) ? "class" : /@property/.test(above) ? "property" : "method"; }
  return { name: m[3], params, ret, cls, kind, doc, raises: [...new Set([...bodyCode.matchAll(/\braise\s+([A-Za-z_][\w.]*)/g)].map((x) => x[1]))], returnsValue: /\breturn\s+[^\s#]/.test(bodyCode), isGen: /\byield\b/.test(bodyCode), isAsync: !!m[2], indent: ind, init: cls && m[3] !== "__init__" ? findInit(text, idx, cls) : null };
}
function findInit(text, idx, cls) {
  const lines = text.split("\n"), code = pyCode(text).split("\n");
  let start = -1; for (let k = 0; k < lines.length; k++) if (new RegExp(`^\\s*class\\s+${cls}\\b`).test(code[k])) { start = k; break; }
  if (start < 0) return null;
  const ci = indentOf(lines[start]);
  for (let k = start + 1; k < lines.length; k++) { if (!blank(lines[k]) && indentOf(lines[k]) <= ci) break; if (/^\s*def\s+__init__\b/.test(code[k])) { const d = parseDef(text, k); return d && !d.nested ? d.params.filter((p) => p.name !== "self" && !p.star) : null; } }
  return [];
}

const BY_NAME = [[/^(n|i|j|k|x|y|z|num|number|count|size|length|width|height|age|index|idx|limit|total|a|b)$/i, "int"], [/^(name|text|s|string|word|path|title|label|key|msg|message|line|query|url|prefix|suffix)$/i, "str"], [/^(items|values|nums|numbers|lst|lines|words|data_list|xs|seq|array|rows|names)$/i, "list"], [/^(is_|has_|flag|enabled|verbose|debug)/i, "bool"], [/^(d|data|mapping|options|config|kwargs|opts|params)$/i, "dict"]];
/** Three sample Python values (typical, empty or zero, another) for a type hint, a default or a parameter name. Exported for tests. */
export function samples(type, def, name = "") {
  let t = (type || "").replace(/\s+/g, "");
  if (!t && def != null && def !== "None") { if (/^-?\d+$/.test(def)) t = "int"; else if (/^-?\d*\.\d+$/.test(def)) t = "float"; else if (/^["']/.test(def)) t = "str"; else if (/^(True|False)$/.test(def)) t = "bool"; else if (/^\[/.test(def)) t = "list"; else if (/^\{/.test(def)) t = def.includes(":") ? "dict" : "set"; else if (/^\(/.test(def)) t = "tuple"; }
  if (!t) { const hit = BY_NAME.find(([re]) => re.test(name)); t = hit ? hit[1] : ""; }
  let m;
  if ((m = /^Optional\[(.+)\]$/.exec(t) || /^(.+)\|None$/.exec(t) || /^None\|(.+)$/.exec(t))) { const s = samples(m[1], null, name); return [s[0], "None", s[2]]; }
  if ((m = /^(?:Union)\[([^,\]]+),.*\]$/.exec(t))) return samples(m[1], null, name);
  if ((m = /^(?:list|List|Sequence|Iterable|MutableSequence|Collection)(?:\[(.+)\])?$/.exec(t))) { const s = m[1] ? samples(m[1], null, name) : ["1", "2", "3"]; return [`[${s[0]}, ${s[2]}]`, "[]", `[${s[0]}]`]; }
  if ((m = /^(?:dict|Dict|Mapping|MutableMapping)(?:\[[^,]+,(.+)\])?$/.exec(t))) { const v = m[1] ? samples(m[1], null, name) : ["1", "2", "3"]; return [`{"a": ${v[0]}}`, "{}", `{"a": ${v[0]}, "b": ${v[2]}}`]; }
  if ((m = /^(?:set|Set|frozenset|FrozenSet)(?:\[(.+)\])?$/.exec(t))) { const s = m[1] ? samples(m[1], null, name) : ["1", "2", "3"]; return [`{${s[0]}, ${s[2]}}`, "set()", `{${s[0]}}`]; }
  if ((m = /^(?:tuple|Tuple)(?:\[(.+)\])?$/.exec(t))) return ["(1, 2)", "()", "(3,)"];
  switch (t) {
    case "int": return ["3", "0", "-7"]; case "float": return ["1.5", "0.0", "-2.25"]; case "str": return ['"abc"', '""', '"Hello, World"'];
    case "bool": return ["True", "False", "True"]; case "bytes": return ['b"abc"', 'b""', 'b"xyz"']; case "Path": return ['"file.txt"', '""', '"a/b.txt"'];
    case "list": return ["[1, 2, 3]", "[]", "[5]"]; case "dict": return ['{"a": 1}', "{}", '{"a": 1, "b": 2}']; case "set": return ["{1, 2}", "set()", "{3}"];
    case "None": return ["None", "None", "None"]; case "Any": case "object": return ["1", "None", '"x"'];
  }
  return ["1", "0", "2"];
}
const KIND_CHECK = { int: "int", float: "float", str: "str", bool: "bool", bytes: "bytes", list: "list", List: "list", dict: "dict", Dict: "dict", set: "set", Set: "set", tuple: "tuple", Tuple: "tuple" };

/** The >>> examples in a docstring as lines of test code: setup statements and asserts. Exported for tests. */
export function doctestLines(doc) {
  const L = doc.split("\n").map((l) => l.replace(/^\s{0,8}/, "")), out = [];
  for (let i = 0; i < L.length; i++) {
    const m = /^>>>\s?(.*)$/.exec(L[i]); if (!m) continue;
    let stmt = m[1]; while (/^\.\.\.\s?/.test(L[i + 1] || "")) { stmt += "\n" + L[++i].replace(/^\.\.\.\s?/, ""); }
    const exp = []; while (i + 1 < L.length && L[i + 1].trim() && !/^>>>/.test(L[i + 1])) exp.push(L[++i].trim());
    const expected = exp.join("\n");
    if (!expected) { if (!/^(print|import )/.test(stmt) || /^import /.test(stmt)) out.push(stmt); continue; }
    if (/^<|^Traceback|^\.\.\./.test(expected) || /^(for|while|if|def|class|with|try)\b/.test(stmt) || /^print\(/.test(stmt)) continue;
    if (/^\w+\s*=[^=]/.test(stmt)) { out.push(stmt); continue; }
    out.push(`assert ${stmt.includes("\n") ? "(" + stmt + ")" : stmt} == ${expected}`);
  }
  return out;
}

/** The tests for one parsed def: { imports, tests: [{ name, code }] }. Exported for tests. */
export function buildTests(d, modPath) {
  const mod = modPath.replace(/\.pyi?$/, "").replace(/\/__init__$/, "").replace(/\//g, ".");
  const imports = [`from ${mod} import ${d.cls || d.name}`];
  const use = (args) => { const call = d.cls ? (d.kind === "static" || d.kind === "class" ? `${d.cls}.${d.name}(${args})` : `obj.${d.name}(${args})`) : `${d.name}(${args})`; return d.isAsync ? `asyncio.run(${call})` : call; };
  const pre = d.cls && d.kind !== "static" && d.kind !== "class" ? [`obj = ${d.cls}(${(d.init || []).filter((p) => p.def == null).map((p) => samples(p.type, p.def, p.name)[0]).join(", ")})`] : [];
  const pad = (lines) => lines.map((l) => "    " + l).join("\n");
  const base = (d.cls ? d.cls.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase() + "_" : "") + d.name.replace(/^_+/, "");
  const tests = [];
  if (d.kind === "property") return { imports, tests: [{ name: `test_${base}`, code: `def test_${base}():\n${pad([...pre, `result = obj.${d.name}`, "assert result is not None  # TODO: check the real value"])}\n` }] };
  const needs = d.params.filter((p) => !p.star && !(p.name === "self" || p.name === "cls") && p.def == null), withDef = d.params.filter((p) => !p.star && p.def != null && p.name !== "self" && p.name !== "cls");
  const callArgs = (k, all) => [...needs, ...(all ? withDef : [])].map((p) => `${samples(p.type, p.def, p.name)[k]}`).join(", ");
  const check = (() => { const r = d.ret.replace(/\s+/g, ""); if (d.isGen) return "result = list(result)"; if (r === "None") return "assert result is None"; const k = KIND_CHECK[r.replace(/\[.*$/, "")]; if (k) return `assert isinstance(result, ${k})`; if (!d.ret && !d.returnsValue) return "assert result is None"; return "assert result is not None  # TODO: check the real result"; })();
  const runLine = (args) => {
    const tail = d.raises.length ? [`try:`, `    result = ${use(args)}`, `except Exception:`, `    return  # this input is rejected, which is fine`, check] : [`result = ${use(args)}`, check];
    return tail;
  };
  const ex = doctestLines(d.doc);
  if (ex.length) tests.push({ name: `test_${base}_examples`, code: `def test_${base}_examples():\n${pad([...pre, ...ex])}\n` });
  const seen = new Set();
  [["typical", 0], ["edge", 1], ["varied", 2]].forEach(([label, k]) => { const args = callArgs(k, true); if (seen.has(args)) return; seen.add(args); tests.push({ name: `test_${base}_${label}`, code: `def test_${base}_${label}():\n${pad([...pre, ...(label === "typical" && needs.length + withDef.length ? ["# TODO: replace these sample values with ones that mean something"] : []), ...runLine(args)])}\n` }); });
  if (withDef.length) { const args = callArgs(0, false); if (!seen.has(args)) tests.push({ name: `test_${base}_defaults`, code: `def test_${base}_defaults():\n${pad([...pre, ...runLine(args)])}\n` }); }
  for (const r of d.raises.slice(0, 3)) { const short = r.split(".").pop(); tests.push({ name: `test_${base}_raises_${short.toLowerCase()}`, code: `def test_${base}_raises_${short.toLowerCase()}():\n${pad(["return  # TODO: remove this line once the arguments below make it raise " + short, ...pre, "try:", `    ${use(callArgs(2, true))}`, `except ${r}:`, "    pass", "else:", `    assert False, "expected ${short}"`])}\n` }); }
  if (d.isAsync) imports.unshift("import asyncio");
  return { imports, tests };
}

/** Adds the new tests to a test file's text (a new file if empty), skipping names that already exist. Returns { text, added, skipped }. Exported for tests. */
export function mergeTests(existing, gen) {
  const have = new Set([...existing.matchAll(/^def (test\w*)\s*\(/gm)].map((m) => m[1]));
  const fresh = gen.tests.filter((t) => !have.has(t.name)), skipped = gen.tests.length - fresh.length;
  if (!fresh.length) return { text: existing, added: 0, skipped };
  let head = existing; const missing = gen.imports.filter((i) => !head.includes(i));
  if (missing.length) {
    const lines = head.split("\n"); let at = 0; lines.forEach((l, i) => { if (/^(import|from)\s/.test(l)) at = i + 1; });
    head = [...lines.slice(0, at), ...missing, ...(at === 0 && head.trim() ? [""] : []), ...lines.slice(at)].join("\n");
    if (!existing.trim()) head = missing.join("\n") + "\n";
  }
  const sep = head.trim() ? (head.endsWith("\n\n\n") ? "" : head.endsWith("\n\n") ? "\n" : head.endsWith("\n") ? "\n\n" : "\n\n\n") : "\n\n";
  return { text: head + sep + fresh.map((t) => t.code).join("\n\n"), added: fresh.length, skipped };
}

export function createTestGen(A) {
  const { toast } = A;
  async function run() {
    const e = A.editor, m = e?.getModel(), path = A.currentPath();
    if (!m || !path || !/\.pyi?$/.test(path)) return toast("Put the cursor in a Python function first", "info");
    const text = m.getValue(), lines = text.split("\n"); let idx = e.getPosition().lineNumber - 1;
    if (!/^\s*(async\s+)?def\s/.test(lines[idx])) { const sc = enclosingDef(lines, idx); idx = sc ? sc.start : -1; }
    const d = idx >= 0 ? parseDef(text, idx) : null;
    if (!d) return toast("Put the cursor on a def line, or inside a function, first", "info");
    if (d.nested) return toast(`${d.name}() is inside another function, so a test cannot reach it. Try the function around it.`, "info", 6000);
    const files = A.currentFiles(), hasTests = Object.keys(files).some((p) => /^tests?\//.test(p)), dir = path.includes("/") ? path.slice(0, path.lastIndexOf("/") + 1) : "";
    const name = path.split("/").pop().replace(/\.pyi?$/, ""), target = (hasTests ? Object.keys(files).find((p) => /^tests?\//.test(p)).split("/")[0] + "/" : dir) + `test_${name}.py`;
    const gen = buildTests(d, path), merged = mergeTests(files[target] ?? "", gen);
    if (!merged.added) return toast(`The tests for ${d.name}() are already in ${target}`, "info", 5000);
    await A.writeFiles({ [target]: merged.text + (merged.text.endsWith("\n") ? "" : "\n") });
    A.openFile(target);
    toast(`Wrote ${merged.added} test${merged.added === 1 ? "" : "s"} for ${d.cls ? d.cls + "." : ""}${d.name}() in ${target}${merged.skipped ? ` (${merged.skipped} were already there)` : ""}. Run them in the Tests panel.`, "ok", 7000);
  }
  return { commands: [{ id: "generate-tests", label: "Generate Tests for This Function (Python)", cat: "Refactor", run }], run };
}
