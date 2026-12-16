// A jq interpreter (jq 1.7 language): filters, paths and assignment, functions with closures,
// reduce/foreach, try/catch, label/break, string interpolation and formats, regexes, dates and
// the standard library. Values are JSON values; filters are lazy generators, so limit/first work
// on endless streams.

/* ---------------- values ---------------- */
const typeOf = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v === "object" ? "object" : typeof v);
const ORDER = { null: 0, boolean: 1, number: 3, string: 4, array: 5, object: 6 };
const rank = (v) => (v === false ? 1 : v === true ? 2 : ORDER[typeOf(v)]);
export function compare(a, b) {
  const ra = rank(a), rb = rank(b);
  if (ra !== rb) return ra < rb ? -1 : 1;
  if (typeof a === "number") return a < b ? -1 : a > b ? 1 : 0;
  if (typeof a === "string") { const x = [...a], y = [...b]; for (let i = 0; i < Math.min(x.length, y.length); i++) { const c = x[i].codePointAt(0) - y[i].codePointAt(0); if (c) return c < 0 ? -1 : 1; } return x.length - y.length < 0 ? -1 : x.length > y.length ? 1 : 0; }
  if (Array.isArray(a)) { for (let i = 0; i < Math.min(a.length, b.length); i++) { const c = compare(a[i], b[i]); if (c) return c; } return a.length < b.length ? -1 : a.length > b.length ? 1 : 0; }
  if (a && typeof a === "object") {
    const ka = Object.keys(a).sort(compare), kb = Object.keys(b).sort(compare);
    const c = compare(ka, kb); if (c) return c;
    for (const k of ka) { const d = compare(a[k], b[k]); if (d) return d; }
  }
  return 0;
}
const equal = (a, b) => compare(a, b) === 0;
const truthy = (v) => v !== null && v !== false;
const obj = () => ({});
const put = (o, k, v) => { if (k === "__proto__") Object.defineProperty(o, k, { value: v, enumerable: true, writable: true, configurable: true }); else o[k] = v; return o; };
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/** JSON text the way jq writes it: 2-space indent (or compact), finite numbers only. */
export function toJson(v, indent = 2, sortKeys = false, level = 0) {
  const pad = (n) => (indent ? "\n" + " ".repeat(indent * n) : "");
  const sep = indent ? ": " : ":";
  if (v === null || v === undefined) return "null";
  if (typeof v === "number") return numText(v);
  if (typeof v === "string") return strText(v);
  if (typeof v === "boolean") return String(v);
  if (Array.isArray(v)) {
    if (!v.length) return "[]";
    return "[" + v.map((x) => pad(level + 1) + toJson(x, indent, sortKeys, level + 1)).join(",") + pad(level) + "]";
  }
  let keys = Object.keys(v);
  if (!keys.length) return "{}";
  if (sortKeys) keys = keys.sort(compare);
  return "{" + keys.map((k) => pad(level + 1) + strText(k) + sep + toJson(v[k], indent, sortKeys, level + 1)).join(",") + pad(level) + "}";
}
function numText(n) {
  if (Number.isNaN(n)) return "null";
  if (!Number.isFinite(n)) return n > 0 ? "1.7976931348623157e+308" : "-1.7976931348623157e+308";
  if (Object.is(n, -0)) return "-0";
  const s = String(n);
  return s.includes("e") ? s.replace(/e\+?/, "e+").replace("e+-", "e-") : s;
}
const strText = (s) => JSON.stringify(s).replace(/\u007f/g, "\\u007f");

class JqError extends Error { constructor(value) { super(typeof value === "string" ? value : toJson(value, 0)); this.value = value; } }
class Break { constructor(label) { this.label = label; } }
const fail = (msg) => { throw new JqError(msg); };
const desc = (v) => { const t = toJson(v, 0); return `${typeOf(v)} (${t.length > 11 ? t.slice(0, 10) + "..." : t})`; };

/* ---------------- lexer ---------------- */
const KEYWORDS = new Set(["def", "if", "then", "elif", "else", "end", "as", "reduce", "foreach", "try", "catch", "label", "import", "include", "and", "or", "__loc__"]);
function lex(src) {
  const toks = [];
  let i = 0;
  const err = (m) => { throw new SyntaxError(`${m} at line ${src.slice(0, i).split("\n").length}`); };
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === "#") { while (i < src.length && src[i] !== "\n") i++; continue; }
    const start = i;
    if (c === '"') { toks.push(lexString()); continue; }
    if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(src[i + 1] || ""))) {
      const m = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(src.slice(i));
      toks.push({ t: "num", v: Number(m[0]), at: start }); i += m[0].length; continue;
    }
    if (c === "." && src[i + 1] === ".") { toks.push({ t: "..", at: start }); i += 2; continue; }
    if (c === "." && /[A-Za-z_]/.test(src[i + 1] || "")) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i + 1));
      toks.push({ t: "field", v: m[0], at: start }); i += 1 + m[0].length; continue;
    }
    if (c === "$" && /[A-Za-z_]/.test(src[i + 1] || "")) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*(?:::[A-Za-z_][A-Za-z0-9_]*)*/.exec(src.slice(i + 1));
      toks.push({ t: "var", v: m[0], at: start }); i += 1 + m[0].length; continue;
    }
    if (c === "@" && /[A-Za-z]/.test(src[i + 1] || "")) {
      const m = /^[A-Za-z0-9_]+/.exec(src.slice(i + 1));
      toks.push({ t: "format", v: m[0], at: start }); i += 1 + m[0].length; continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*(?:::[A-Za-z_][A-Za-z0-9_]*)*/.exec(src.slice(i));
      toks.push({ t: KEYWORDS.has(m[0]) ? m[0] : "ident", v: m[0], at: start }); i += m[0].length; continue;
    }
    const ops = ["?//=", "?//", "|=", "+=", "-=", "*=", "/=", "%=", "//=", "==", "!=", "<=", ">=", "//", "|", ",", "+", "-", "*", "/", "%", "=", "<", ">", ".", "[", "]", "{", "}", "(", ")", ":", ";", "?"];
    const op = ops.find((o) => src.startsWith(o, i));
    if (!op) err(`Unexpected character ${JSON.stringify(c)}`);
    toks.push({ t: op, at: start }); i += op.length;
  }
  toks.push({ t: "eof", at: src.length });
  return toks;

  function lexString() {
    const at = i;
    i++; // opening quote
    const parts = [];
    let cur = "";
    while (true) {
      if (i >= src.length) err("Unterminated string");
      const ch = src[i];
      if (ch === '"') { i++; break; }
      if (ch === "\\") {
        const n = src[i + 1];
        if (n === "(") { // interpolation: find the matching parenthesis
          if (cur) parts.push(cur); cur = "";
          let depth = 1, j = i + 2;
          while (j < src.length && depth) {
            if (src[j] === '"') { j++; while (j < src.length && src[j] !== '"') { if (src[j] === "\\") j++; j++; } }
            else if (src[j] === "(") depth++;
            else if (src[j] === ")") depth--;
            j++;
          }
          if (depth) err("Unterminated interpolation");
          parts.push({ src: src.slice(i + 2, j - 1) });
          i = j; continue;
        }
        const map = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", "/": "/", "\\": "\\", '"': '"' };
        if (map[n] != null) { cur += map[n]; i += 2; continue; }
        if (n === "u") {
          let cp = parseInt(src.slice(i + 2, i + 6), 16); i += 6;
          if (cp >= 0xd800 && cp < 0xdc00 && src[i] === "\\" && src[i + 1] === "u") { const lo = parseInt(src.slice(i + 2, i + 6), 16); if (lo >= 0xdc00 && lo < 0xe000) { cp = 0x10000 + ((cp - 0xd800) << 10) + (lo - 0xdc00); i += 6; } }
          cur += String.fromCodePoint(cp); continue;
        }
        err(`Invalid escape \\${n}`);
      }
      cur += ch; i++;
    }
    if (cur || !parts.length) parts.push(cur);
    return { t: "str", parts, at };
  }
}

/* ---------------- parser ---------------- */
export function parse(src) {
  const toks = lex(src);
  let k = 0;
  const peek = (o = 0) => toks[k + o];
  const at = (t) => toks[k].t === t;
  const eat = (t) => (toks[k].t === t ? toks[k++] : null);
  const lineOf = (tok) => src.slice(0, tok.at).split("\n").length;
  const expect = (t) => { if (toks[k].t !== t) throw new SyntaxError(`Expected ${t} but found ${toks[k].t === "eof" ? "the end" : toks[k].v ?? toks[k].t} at line ${lineOf(toks[k])}`); return toks[k++]; };

  function pipe() {
    if (at("def")) { const d = funcDef(); return { t: "def", def: d, rest: pipe() }; }
    let left = comma();
    if (eat("|")) return { t: "pipe", l: left, r: pipe() };
    return left;
  }
  function funcDef() {
    expect("def");
    const nameTok = toks[k]; if (!["ident", ...KEYWORDS].includes(nameTok.t) || nameTok.t === "eof") expect("ident"); k++;
    const params = [];
    if (eat("(")) { do { if (at("var")) params.push("$" + toks[k++].v); else params.push(expect("ident").v); } while (eat(";")); expect(")"); }
    expect(":");
    const body = pipe();
    expect(";");
    return { name: nameTok.v, params, body };
  }
  function comma() { let l = alt(); while (eat(",")) l = { t: "comma", l, r: alt() }; return l; }
  function alt() { const l = assign(); if (eat("//")) return { t: "alt", l, r: alt() }; return l; }
  function assign() {
    const l = or();
    for (const op of ["=", "|=", "+=", "-=", "*=", "/=", "%=", "//="]) if (eat(op)) return { t: "assign", op, l, r: alt() };
    return l;
  }
  function or() { let l = and(); while (eat("or")) l = { t: "or", l, r: and() }; return l; }
  function and() { let l = cmp(); while (eat("and")) l = { t: "and", l, r: cmp() }; return l; }
  function cmp() {
    const l = add();
    for (const op of ["==", "!=", "<=", ">=", "<", ">"]) if (eat(op)) return { t: "bin", op, l, r: add() };
    return l;
  }
  function add() { let l = mul(); for (;;) { if (eat("+")) l = { t: "bin", op: "+", l, r: mul() }; else if (eat("-")) l = { t: "bin", op: "-", l, r: mul() }; else return l; } }
  function mul() { let l = unary(); for (;;) { const op = ["*", "/", "%"].find((o) => at(o)); if (!op) return l; k++; l = { t: "bin", op, l, r: unary() }; } }
  function unary() { if (eat("-")) return { t: "neg", e: unary() }; return postfix(); }

  function postfix() {
    let e = primary();
    for (;;) {
      if (at("field")) { e = { t: "index", target: e, key: { t: "lit", v: toks[k++].v } }; continue; }
      if (at(".") && peek(1).t === "str") { k++; e = { t: "index", target: e, key: string(toks[k++]) }; continue; }
      if (at(".") && peek(1).t === "[") { k++; continue; }
      if (at("[")) { e = bracket(e); continue; }
      if (eat("?")) { e = { t: "try", body: e }; continue; }
      if (at("as")) {
        k++;
        const pats = [pattern()];
        while (eat("?//")) pats.push(pattern());
        expect("|");
        return { t: "as", src: e, pats, body: pipe() };
      }
      return e;
    }
  }
  function bracket(target) {
    expect("[");
    if (eat("]")) return { t: "each", target };
    if (eat(":")) { const to = pipe(); expect("]"); return { t: "slice", target, from: null, to }; }
    const a = pipe();
    if (eat(":")) { const to = at("]") ? null : pipe(); expect("]"); return { t: "slice", target, from: a, to }; }
    expect("]");
    return { t: "index", target, key: a };
  }
  function pattern() {
    if (at("var")) return { t: "pvar", name: toks[k++].v };
    if (eat("[")) { const items = []; if (!at("]")) do items.push(pattern()); while (eat(",")); expect("]"); return { t: "parr", items }; }
    if (eat("{")) {
      const entries = [];
      do {
        if (at("var")) { const name = toks[k++].v; let sub = null; if (eat(":")) sub = pattern(); entries.push({ key: { t: "lit", v: name }, bind: name, sub }); }
        else {
          let key;
          if (at("ident") || KEYWORDS.has(toks[k].v)) key = { t: "lit", v: toks[k++].v };
          else if (at("str")) key = string(toks[k++]);
          else if (eat("(")) { key = pipe(); expect(")"); }
          else expect("ident");
          expect(":");
          entries.push({ key, sub: pattern() });
        }
      } while (eat(","));
      expect("}");
      return { t: "pobj", entries };
    }
    return expect("var");
  }
  function string(tok, format = null) {
    const parts = tok.parts.map((p) => (typeof p === "string" ? p : parse(p.src)));
    if (parts.length === 1 && typeof parts[0] === "string") return { t: "lit", v: parts[0] };
    return { t: "str", parts, format };
  }
  function primary() {
    const tok = toks[k];
    switch (tok.t) {
      case "num": k++; return { t: "lit", v: tok.v };
      case "str": k++; return string(tok);
      case "format": k++; if (at("str")) return string(toks[k++], tok.v); return { t: "format", name: tok.v };
      case ".": k++; if (at("str")) return { t: "index", target: { t: "id" }, key: string(toks[k++]) }; return { t: "id" };
      case "..": k++; return { t: "call", name: "recurse", args: [] };
      case "field": k++; return { t: "index", target: { t: "id" }, key: { t: "lit", v: tok.v } };
      case "var": k++; return tok.v === "__loc__" ? { t: "lit", v: { file: "<top-level>", line: lineOf(tok) } } : { t: "var", name: tok.v };
      case "(": { k++; const e = pipe(); expect(")"); return e; }
      case "[": { k++; if (eat("]")) return { t: "lit", v: [] }; const e = pipe(); expect("]"); return { t: "collect", e }; }
      case "{": return object();
      case "if": {
        k++;
        const cond = pipe(); expect("then"); const then = pipe();
        const elifs = [];
        while (eat("elif")) { const c = pipe(); expect("then"); elifs.push([c, pipe()]); }
        const els = eat("else") ? pipe() : null;
        expect("end");
        return { t: "if", cond, then, els: elifs.reduceRight((acc, [c, b]) => ({ t: "if", cond: c, then: b, els: acc }), els) };
      }
      case "try": { k++; const body = postBody(); const handler = eat("catch") ? postBody() : null; return { t: "try", body, handler, explicit: true }; }
      case "reduce": {
        k++; const srcE = postfixNoAs(); expect("as"); const pat = pattern();
        expect("("); const init = pipe(); expect(";"); const update = pipe(); expect(")");
        return { t: "reduce", src: srcE, pat, init, update };
      }
      case "foreach": {
        k++; const srcE = postfixNoAs(); expect("as"); const pat = pattern();
        expect("("); const init = pipe(); expect(";"); const update = pipe(); let extract = null; if (eat(";")) extract = pipe(); expect(")");
        return { t: "foreach", src: srcE, pat, init, update, extract };
      }
      case "label": { k++; const name = expect("var").v; expect("|"); return { t: "label", name, body: pipe() }; }
      case "def": { const d = funcDef(); return { t: "def", def: d, rest: pipe() }; }
      case "-": k++; return { t: "neg", e: postfix() };
      case "ident": {
        k++;
        if (tok.v === "break") { const name = expect("var").v; return { t: "break", name }; }
        if (!at("(") && (tok.v === "null" || tok.v === "true" || tok.v === "false")) return { t: "lit", v: JSON.parse(tok.v) };
        const args = [];
        if (eat("(")) { do args.push(pipe()); while (eat(";")); expect(")"); }
        return { t: "call", name: tok.v, args };
      }
      default:
        throw new SyntaxError(`Unexpected ${tok.t === "eof" ? "end of program" : tok.v ?? tok.t} at line ${lineOf(tok)}`);
    }
  }
  // the term after reduce/foreach: a postfix term without "as" (which belongs to reduce)
  function postfixNoAs() {
    let e = primary();
    for (;;) {
      if (at("field")) { e = { t: "index", target: e, key: { t: "lit", v: toks[k++].v } }; continue; }
      if (at(".") && peek(1).t === "str") { k++; e = { t: "index", target: e, key: string(toks[k++]) }; continue; }
      if (at(".") && peek(1).t === "[") { k++; continue; }
      if (at("[")) { e = bracket(e); continue; }
      if (eat("?")) { e = { t: "try", body: e }; continue; }
      return e;
    }
  }
  function postBody() { return postfixNoAs(); }
  function object() {
    expect("{");
    const entries = [];
    if (!at("}")) do {
      let key, val = null;
      if (at("var")) { const v = toks[k++].v; key = { t: "lit", v }; val = v === "__loc__" ? { t: "lit", v: { file: "<top-level>", line: 1 } } : { t: "var", name: v }; if (eat(":")) val = objVal(); entries.push({ key, val }); continue; }
      if (at("ident") || (KEYWORDS.has(toks[k].v) && toks[k].t !== "str")) { const name = toks[k++].v; key = { t: "lit", v: name }; }
      else if (at("num")) { key = { t: "lit", v: toks[k++].v }; }
      else if (at("str")) key = string(toks[k++]);
      else if (at("format") && peek(1).t === "str") { const f = toks[k++].v; key = string(toks[k++], f); }
      else if (eat("(")) { key = pipe(); expect(")"); if (!at(":")) throw new SyntaxError(`Object keys in parentheses need a value at line ${lineOf(toks[k])}`); }
      else throw new SyntaxError(`Unexpected ${toks[k].v ?? toks[k].t} in an object at line ${lineOf(toks[k])}`);
      if (eat(":")) val = objVal();
      else val = { t: "index", target: { t: "id" }, key };
      entries.push({ key, val });
    } while (eat(","));
    expect("}");
    return { t: "object", entries };
  }
  function objVal() {
    let l = objTerm();
    while (eat("|")) l = { t: "pipe", l, r: objTerm() };
    return l;
  }
  function objTerm() { return alt(); }

  const ast = at("eof") ? { t: "id" } : pipe();
  if (!at("eof")) throw new SyntaxError(`Unexpected ${toks[k].v ?? toks[k].t} at line ${lineOf(toks[k])}`);
  return ast;
}

/* ---------------- paths ---------------- */
function getpath(v, path) {
  for (const p of path) {
    if (v === null) return null;
    v = indexValue(v, p);
  }
  return v;
}
function indexValue(v, key) {
  if (key !== null && typeof key === "object" && !Array.isArray(key)) { // a slice {start, end}
    if (v === null) return null;
    return slice(v, key.start, key.end);
  }
  if (v === null) { if (typeof key === "string" || typeof key === "number" || key === null) return null; fail(`Cannot index null with ${typeOf(key)}`); }
  if (typeof key === "string") { if (v && typeof v === "object" && !Array.isArray(v)) return has(v, key) ? v[key] : null; fail(`Cannot index ${typeOf(v)} with "${key}"`); }
  if (typeof key === "number") {
    if (Array.isArray(v)) { if (Number.isNaN(key)) return null; let i = Math.floor(key); if (i < 0) i += v.length; return i >= 0 && i < v.length ? v[i] : null; }
    fail(`Cannot index ${typeOf(v)} with number`);
  }
  if (Array.isArray(key) && Array.isArray(v)) return indicesOf(v, key);
  fail(`Cannot index ${typeOf(v)} with ${typeOf(key)}`);
}
function sliceBounds(len, start, end) {
  const fix = (x, d) => { if (x === null || x === undefined) return d; if (typeof x !== "number") fail("Start and end indices of an array slice must be numbers"); x = Math.floor(x); if (x < 0) x += len; return Math.max(0, Math.min(len, x)); };
  const s = fix(start, 0), e = fix(end, len);
  return [s, Math.max(s, e)];
}
function slice(v, start, end) {
  if (typeof v === "string") { const cps = [...v]; const [s, e] = sliceBounds(cps.length, start, end); return cps.slice(s, e).join(""); }
  if (Array.isArray(v)) { const [s, e] = sliceBounds(v.length, start, end); return v.slice(s, e); }
  fail(`Cannot index ${typeOf(v)} with object`);
}
function setpath(v, path, nv, i = 0) {
  if (i === path.length) return nv;
  const key = path[i];
  if (key !== null && typeof key === "object" && !Array.isArray(key)) { // slice
    if (v === null) v = [];
    if (!Array.isArray(v)) fail(`Cannot update field at object index of ${typeOf(v)}`);
    const [s, e] = sliceBounds(v.length, key.start, key.end);
    const inner = setpath(v.slice(s, e), path, nv, i + 1);
    if (!Array.isArray(inner)) fail("A slice of an array can only be assigned another array");
    return [...v.slice(0, s), ...inner, ...v.slice(e)];
  }
  if (typeof key === "string") {
    if (v === null) v = {};
    if (typeof v !== "object" || Array.isArray(v)) fail(`Cannot index ${typeOf(v)} with "${key}"`);
    const o = { ...v };
    if (key === "__proto__") Object.defineProperty(o, key, { value: v[key], enumerable: true, writable: true, configurable: true });
    return put(o, key, setpath(has(v, key) ? v[key] : null, path, nv, i + 1));
  }
  if (typeof key === "number") {
    if (v === null) v = [];
    if (!Array.isArray(v)) fail(`Cannot index ${typeOf(v)} with number`);
    let n = Math.floor(key);
    if (n < 0) { n += v.length; if (n < 0) fail("Out of bounds negative array index"); }
    const a = v.slice();
    while (a.length < n) a.push(null);
    a[n] = setpath(n < v.length ? v[n] : null, path, nv, i + 1);
    return a;
  }
  fail(`Invalid path component ${toJson(key, 0)}`);
}
function delpaths(v, paths) {
  const sorted = paths.slice().sort(compare).reverse(); // longest and last first, so indices stay valid
  for (const p of sorted) v = delpath(v, p);
  return v;
}
function delpath(v, path) {
  if (!path.length) return null;
  if (v === null) return null;
  const [key, ...rest] = path;
  if (rest.length) {
    const child = indexValue(v, key);
    if (child === null) return v;
    if (key !== null && typeof key === "object" && !Array.isArray(key)) return setpath(v, [key], delpath(child, rest));
    return setpath(v, [key], delpath(child, rest));
  }
  if (typeof key === "string") { if (typeof v !== "object" || Array.isArray(v)) fail(`Cannot delete field at object index of ${typeOf(v)}`); const o = { ...v }; delete o[key]; return o; }
  if (typeof key === "number") { if (!Array.isArray(v)) fail(`Cannot delete field at index of ${typeOf(v)}`); let n = Math.floor(key); if (n < 0) n += v.length; if (n < 0 || n >= v.length) return v; const a = v.slice(); a.splice(n, 1); return a; }
  if (key && typeof key === "object") { if (!Array.isArray(v)) fail(`Cannot delete slice of ${typeOf(v)}`); const [s, e] = sliceBounds(v.length, key.start, key.end); return [...v.slice(0, s), ...v.slice(e)]; }
  fail(`Invalid path component ${toJson(key, 0)}`);
}
function indicesOf(v, x) {
  const out = [];
  if (typeof v === "string") {
    if (typeof x !== "string") fail(`Cannot determine indices of ${typeOf(x)} in string`);
    if (!x) return null;
    // byte offsets in jq 1.7; code point offsets here (the same for ASCII text)
    const cps = [...v], xs = [...x];
    for (let i = 0; i + xs.length <= cps.length; i++) if (cps.slice(i, i + xs.length).join("") === x) out.push(i);
    return out;
  }
  if (Array.isArray(v)) {
    if (Array.isArray(x)) { if (!x.length) return null; for (let i = 0; i + x.length <= v.length; i++) if (x.every((y, j) => equal(v[i + j], y))) out.push(i); return out; }
    v.forEach((y, i) => { if (equal(y, x)) out.push(i); });
    return out;
  }
  if (v === null) return null;
  fail(`Cannot determine indices in ${typeOf(v)}`);
}

/* ---------------- arithmetic ---------------- */
function arith(op, a, b) {
  const ta = typeOf(a), tb = typeOf(b);
  switch (op) {
    case "+":
      if (a === null) return b;
      if (b === null) return a;
      if (ta === "number" && tb === "number") return a + b;
      if (ta === "string" && tb === "string") return a + b;
      if (ta === "array" && tb === "array") return [...a, ...b];
      if (ta === "object" && tb === "object") { const o = { ...a }; for (const k of Object.keys(b)) put(o, k, b[k]); return o; }
      return fail(`${desc(a)} and ${desc(b)} cannot be added`);
    case "-":
      if (ta === "number" && tb === "number") return a - b;
      if (ta === "array" && tb === "array") return a.filter((x) => !b.some((y) => equal(x, y)));
      return fail(`${desc(a)} and ${desc(b)} cannot be subtracted`);
    case "*":
      if (ta === "number" && tb === "number") return a * b;
      if ((ta === "string" && tb === "number") || (ta === "number" && tb === "string")) { const [s, n] = ta === "string" ? [a, b] : [b, a]; return n < 0 ? null : s.repeat(Math.floor(n)); }
      if (ta === "object" && tb === "object") return deepMerge(a, b);
      return fail(`${desc(a)} and ${desc(b)} cannot be multiplied`);
    case "/":
      if (ta === "number" && tb === "number") { if (b === 0) fail(`${desc(a)} and ${desc(b)} cannot be divided because the divisor is zero`); return a / b; }
      if (ta === "string" && tb === "string") return splitStr(a, b);
      return fail(`${desc(a)} and ${desc(b)} cannot be divided`);
    case "%": {
      if (ta === "number" && tb === "number") {
        const x = Math.trunc(a), y = Math.trunc(b);
        if (y === 0) fail(`${desc(a)} and ${desc(b)} cannot be divided because the divisor is zero`);
        const r = x % Math.abs(y); return r === 0 ? 0 : r;
      }
      return fail(`${desc(a)} and ${desc(b)} cannot be divided`);
    }
    case "==": return equal(a, b);
    case "!=": return !equal(a, b);
    case "<": return compare(a, b) < 0;
    case "<=": return compare(a, b) <= 0;
    case ">": return compare(a, b) > 0;
    case ">=": return compare(a, b) >= 0;
  }
  fail("Unknown operator " + op);
}
function deepMerge(a, b) {
  const o = { ...a };
  for (const k of Object.keys(b)) put(o, k, o[k] && typeof o[k] === "object" && !Array.isArray(o[k]) && b[k] && typeof b[k] === "object" && !Array.isArray(b[k]) ? deepMerge(o[k], b[k]) : b[k]);
  return o;
}
const splitStr = (s, sep) => (s === "" ? [] : s.split(sep));

function contains(a, b) {
  const ta = typeOf(a), tb = typeOf(b);
  if (ta !== tb && !(rank(a) <= 2 && rank(b) <= 2 && ta === "boolean")) fail(`${desc(a)} and ${desc(b)} cannot have their containment checked`);
  if (ta === "object") return Object.keys(b).every((k) => has(a, k) && contains(a[k], b[k]));
  if (ta === "array") return b.every((y) => a.some((x) => typeOf(x) === typeOf(y) && contains(x, y)));
  if (ta === "string") return a.includes(b);
  return equal(a, b);
}

/* ---------------- formats ---------------- */
const b64enc = (s) => { const bytes = new TextEncoder().encode(s); let bin = ""; for (const x of bytes) bin += String.fromCharCode(x); return btoa(bin); };
const b64dec = (s) => { let bin; try { bin = atob(s.replace(/=+$/, "").replace(/[^A-Za-z0-9+/]/g, "") + "===".slice((s.replace(/=+$/, "").length + 3) % 4)); } catch (_) { fail(`${desc(s)} is not valid base64 data`); } return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))); };
const tostr = (v) => (typeof v === "string" ? v : toJson(v, 0));
function applyFormat(name, v) {
  switch (name) {
    case "text": return tostr(v);
    case "json": return toJson(v, 0);
    case "html": return tostr(v).replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" }[c]));
    case "uri": return [...new TextEncoder().encode(tostr(v))].map((b) => (/[A-Za-z0-9\-_.~]/.test(String.fromCharCode(b)) ? String.fromCharCode(b) : "%" + b.toString(16).toUpperCase().padStart(2, "0"))).join("");
    case "csv": case "tsv": {
      if (!Array.isArray(v)) fail(`${desc(v)} cannot be ${name}-formatted, only an array can be`);
      return v.map((x) => {
        if (typeof x === "number") return numText(x);
        if (typeof x === "boolean") return String(x);
        if (x === null) return "";
        if (typeof x === "string") return name === "csv" ? '"' + x.replace(/"/g, '""') + '"' : x.replace(/[\\\t\n\r]/g, (c) => ({ "\\": "\\\\", "\t": "\\t", "\n": "\\n", "\r": "\\r" }[c]));
        fail(`${desc(x)} is not valid in a csv row`);
      }).join(name === "csv" ? "," : "\t");
    }
    case "sh": {
      const q = (x) => { if (typeof x === "string") return "'" + x.replace(/'/g, "'\\''") + "'"; if (x === null || typeof x !== "object") return tostr(x); fail(`${desc(x)} can not be escaped for shell`); };
      return Array.isArray(v) ? v.map(q).join(" ") : q(v);
    }
    case "base64": return b64enc(tostr(v));
    case "base64d": return b64dec(tostr(v));
    case "base32": { const bytes = new TextEncoder().encode(tostr(v)), A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"; let bits = 0, val = 0, out = ""; for (const b of bytes) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += A[(val >>> (bits - 5)) & 31]; bits -= 5; } } if (bits) out += A[(val << (5 - bits)) & 31]; while (out.length % 8) out += "="; return out; }
    case "base32d": { const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"; let bits = 0, val = 0; const out = []; for (const c of tostr(v).replace(/=+$/, "")) { val = (val << 5) | A.indexOf(c); bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } } return new TextDecoder().decode(new Uint8Array(out)); }
  }
  fail(`${name} is not a valid format`);
}

/* ---------------- regex ---------------- */
function toRegex(re, flags, global = false) {
  if (typeof re !== "string") fail(`${desc(re)} cannot be matched, as it is not a string`);
  let f = "u", g = global;
  for (const c of flags || "") {
    if (c === "g") g = true; else if (c === "i") f += "i"; else if (c === "x") re = re.replace(/\\#/g, "\u0000").replace(/\s+|#.*$/gm, "").replace(/\u0000/g, "\\#"); else if (c === "s") f += "s"; else if (c === "n") { /* ignore empty matches */ } else if (c === "p") f += "s"; else if (c === "l" || c === "m") { /* longest / multiline: approximations */ } else fail(`${flags} is not a valid modifier string`);
  }
  // Oniguruma named groups (?<name>...) are the same in JavaScript
  try { return new RegExp(re, f + (g ? "g" : "")); } catch (e) { fail(`${re} (at offset 0) is not a valid regex: ${e.message}`); }
}
function matches(s, re, flags, global) {
  if (typeof s !== "string") fail(`${desc(s)} cannot be matched, as it is not a string`);
  const rx = toRegex(re, flags, global);
  const names = [];
  re.replace(/\(\?<([A-Za-z_][A-Za-z0-9_]*)>/g, (_, n) => names.push(n));
  const out = [];
  const cpIndex = (i) => [...s.slice(0, i)].length;
  const one = (m) => {
    const groupNames = [];
    // map group number to name, in order of opening parentheses
    let gi = 0; const order = [];
    re.replace(/\\.|\((\?(<([A-Za-z_]\w*)>|[:=!]|<[=!]))?/g, (all, q, named, nm) => { if (all[0] === "\\") return all; if (!q || named) { gi++; order[gi] = nm || null; } return all; });
    const caps = [];
    for (let i = 1; i < m.length; i++) {
      const str = m[i];
      const off = str == null ? -1 : cpIndex(m.index + m[0].indexOf(str) >= 0 ? s.indexOf(str, m.index) : m.index);
      caps.push({ offset: off, length: str == null ? 0 : [...str].length, string: str ?? null, name: order[i] ?? null });
    }
    void groupNames; void names;
    return { offset: cpIndex(m.index), length: [...m[0]].length, string: m[0], captures: caps };
  };
  if (rx.global) {
    let m;
    while ((m = rx.exec(s))) { if (m[0] === "" && (flags || "").includes("n")) { rx.lastIndex++; continue; } out.push(one(m)); if (m[0] === "") rx.lastIndex++; }
  } else { const m = rx.exec(s); if (m) out.push(one(m)); }
  return out;
}

/* ---------------- dates ---------------- */
const pad2 = (n) => String(n).padStart(2, "0");
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const brokenDown = (t) => { const d = new Date(t * 1000); return [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds() + (t % 1), d.getUTCDay(), Math.floor((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 864e5)]; };
const fromBroken = (b) => { if (!Array.isArray(b) || b.length < 6 || b.slice(0, 6).some((x) => typeof x !== "number")) fail("mktime requires array of 6 numbers"); return Math.floor(Date.UTC(b[0], b[1], b[2], b[3], b[4], Math.floor(b[5])) / 1000); };
function strftime(b, fmt) {
  if (typeof b === "number") b = brokenDown(b);
  if (!Array.isArray(b)) fail("strftime/1 requires parsed datetime inputs");
  if (typeof fmt !== "string") fail("strftime/1 requires a string format");
  const [Y, M, D, h, m, s, wd, yd] = b;
  return fmt.replace(/%([a-zA-Z%])/g, (_, c) => ({
    Y: String(Y), m: pad2(M + 1), d: pad2(D), H: pad2(h), M: pad2(m), S: pad2(Math.floor(s)), Z: "UTC", z: "+0000", y: pad2(Y % 100), e: String(D).padStart(2, " "),
    j: String(yd + 1).padStart(3, "0"), a: DAYS[wd].slice(0, 3), A: DAYS[wd], b: MONTHS[M].slice(0, 3), h: MONTHS[M].slice(0, 3), B: MONTHS[M], p: h < 12 ? "AM" : "PM",
    I: pad2(h % 12 || 12), u: String(wd || 7), w: String(wd), s: String(fromBroken(b)), T: `${pad2(h)}:${pad2(m)}:${pad2(Math.floor(s))}`, D: `${pad2(M + 1)}/${pad2(D)}/${pad2(Y % 100)}`,
    F: `${Y}-${pad2(M + 1)}-${pad2(D)}`, R: `${pad2(h)}:${pad2(m)}`, c: `${DAYS[wd].slice(0, 3)} ${MONTHS[M].slice(0, 3)} ${String(D).padStart(2, " ")} ${pad2(h)}:${pad2(m)}:${pad2(Math.floor(s))} ${Y}`, n: "\n", t: "\t", "%": "%",
  }[c] ?? "%" + c));
}
function strptime(s, fmt) {
  if (typeof s !== "string") fail(`strptime/1 requires string inputs and arguments`);
  const parts = { Y: 1900, m: 1, d: 1, H: 0, M: 0, S: 0 };
  let re = "", keys = [];
  for (let i = 0; i < fmt.length; i++) {
    if (fmt[i] === "%" && i + 1 < fmt.length) {
      const c = fmt[++i];
      const pats = { Y: "(\\d{4})", m: "(\\d{1,2})", d: "(\\d{1,2})", e: "\\s*(\\d{1,2})", H: "(\\d{1,2})", M: "(\\d{1,2})", S: "(\\d{1,2})", Z: "[A-Za-z]+", z: "[+-]\\d{4}", b: "([A-Za-z]{3})", B: "([A-Za-z]+)", a: "[A-Za-z]+", A: "[A-Za-z]+", y: "(\\d{2})", T: "(\\d{1,2}):(\\d{1,2}):(\\d{1,2})", "%": "%" };
      if (!(c in pats)) fail(`date "${s}" does not match format "${fmt}"`);
      re += pats[c];
      if (c === "T") keys.push("H", "M", "S"); else if (/[YmdeHMSbBy]/.test(c)) keys.push(c === "e" ? "d" : c);
    } else re += fmt[i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  const m = new RegExp("^" + re + "$").exec(s);
  if (!m) fail(`date "${s}" does not match format "${fmt}"`);
  keys.forEach((k, i) => {
    const v = m[i + 1];
    if (k === "b" || k === "B") parts.m = MONTHS.findIndex((x) => x.toLowerCase().startsWith(v.toLowerCase().slice(0, 3))) + 1;
    else if (k === "y") parts.Y = 2000 + Number(v) - (Number(v) >= 69 ? 100 : 0);
    else parts[k] = Number(v);
  });
  const t = Date.UTC(parts.Y, parts.m - 1, parts.d, parts.H, parts.M, parts.S) / 1000;
  return brokenDown(t);
}

/* ---------------- the standard library written in jq ---------------- */
const PRELUDE = `
def values: select(. != null);
def nulls: select(. == null);
def booleans: select(type == "boolean");
def numbers: select(type == "number");
def strings: select(type == "string");
def arrays: select(type == "array");
def objects: select(type == "object");
def iterables: select(type|. == "array" or . == "object");
def scalars: select(type|. != "array" and . != "object");
def map(f): [.[] | f];
def map_values(f): .[] |= f;
def to_entries: [keys_unsorted[] as $k | {key: $k, value: .[$k]}];
def with_entries(f): to_entries | map(f) | from_entries;
def del(f): delpaths([path(f)]);
def paths: path(..) | select(length > 0);
def paths(node_filter): . as $dot | paths | select(. as $p | $dot | getpath($p) | node_filter);
def leaf_paths: paths(scalars);
def any: reduce .[] as $x (false; . or $x);
def all: reduce .[] as $x (true; . and $x);
def any(f): reduce (.[] | f) as $x (false; . or $x);
def all(f): reduce (.[] | f) as $x (true; . and $x);
def any(g; cond): isempty(first(g | cond | select(.))) | not;
def all(g; cond): isempty(first(g | cond | select(. | not)));
def in(xs): . as $x | xs | has($x);
def inside(xs): . as $x | xs | contains($x);
def combinations: if length == 0 then [] else .[0][] as $x | (.[1:] | combinations) as $w | [$x] + $w end;
def combinations(n): . as $dot | [range(n)] | map($dot) | combinations;
def walk(f): def w: if type == "object" then map_values(w) elif type == "array" then map(w) else . end | f; w;
def env: $ENV;
def todate: strftime("%Y-%m-%dT%H:%M:%SZ");
def fromdateiso8601: strptime("%Y-%m-%dT%H:%M:%SZ") | mktime;
def todateiso8601: strftime("%Y-%m-%dT%H:%M:%SZ");
def fromdate: fromdateiso8601;
def date: todate;
def dateadd(u; n): . + n;
def datesub(u; n): . - n;
def finites: select(isinfinite or isnan | not);
def normals: select(isnormal);
def until(cond; update): def _until: if cond then . else (update | _until) end; _until;
def while(cond; update): def _while: if cond then ., (update | _while) else empty end; _while;
def repeat(f): def _repeat: ., (f | _repeat); _repeat;
def range($x): range(0; $x);
def flatten: flatten(1e9);
def add(f): reduce f as $x (null; . + $x);
def index($i): indices($i) | .[0];
def rindex($i): indices($i) | .[-1:][0];
def capture(re): capture(re; null);
def capture(re; flags): match(re; flags) | [.captures | .[] | select(.name != null) | { key: .name, value: .string }] | from_entries;
def scan(re): scan(re; null);
def scan(re; $flags): match(re; "g" + ($flags // "")) | if (.captures | length > 0) then [ .captures | .[] | .string ] else .string end;
def splits($re): splits($re; null);
def splits($re; flags): split($re; flags) | .[];
def tostream: path(def r: (.[]?|r), .; r) as $p | getpath($p) | reduce path(.[]?) as $q ([$p, .]; [$p+$q]);
def fromstream(f): { x: null, e: false } as $init
  | foreach f as $i ($init;
      if .e then $init else . end
      | if $i | length == 2
        then setpath(["e"]; $i[0] | length == 0) | setpath(["x"] + $i[0]; $i[1])
        else setpath(["e"]; $i[0] | length == 1) end;
      if .e then .x else empty end);
def truncate_stream(stream): . as $n | null | stream | . as $input | if (.[0]|length) > $n then setpath([0];.[0][$n:]) else empty end;
def abs: if type == "number" and . < 0 then -. else . end;
def toarray: if type == "array" then . else [.] end;
def pick(pathexps): . as $top | reduce path(pathexps) as $p (null; setpath($p; $top | getpath($p)));
def debug(msg): (msg | debug | empty), .;
def have_literal_numbers: true;
def have_decnum: false;
def getpath_or_null(p): try getpath(p) catch null;
def todate(f): strftime(f);
def get_search_list: [];
def input_filename: null;
def input_line_number: 0;
def ltrimstr($x): if type == "string" and ($x | type) == "string" and startswith($x) then .[($x | length):] else . end;
def rtrimstr($x): if type == "string" and ($x | type) == "string" and endswith($x) and ($x | length) > 0 then .[:length - ($x | length)] else . end;
def INDEX(stream; idx_expr): reduce stream as $row ({}; .[$row | idx_expr | tostring] |= $row);
def INDEX(idx_expr): INDEX(.[]; idx_expr);
def IN(s): any(s == .; .);
def IN(src; s): any(src == s; .);
def group_by(f): _group_by(map([f]));
def unique_by(f): [group_by(f)[] | .[0]];
def sort_by(f): _sort_by(map([f]));
def min_by(f): _min_by(map([f]));
def max_by(f): _max_by(map([f]));
`;

/* ---------------- evaluation ---------------- */
// Each output is [value, path]: path is an array when the value came from a path in the input
// (so path(), assignments and del can follow it), or null for a new value.
function* each(node, x, env) {
  // Tail positions (pipes, branches, function bodies) loop here instead of nesting generators,
  // so recursive jq functions can go deep.
  for (;;) {
    switch (node.t) {
      case "pipe": if (isSingle(node.l, env)) { x = one(node.l, x, env); node = node.r; continue; } break;
      case "if": if (isSingle(node.cond, env)) { if (truthy(one(node.cond, x, env)[0])) node = node.then; else if (node.els) node = node.els; else { yield x; return; } continue; } break;
      case "def": { const e2 = env.child(); e2.fns.set(node.def.name + "/" + node.def.params.length, { def: node.def, env: e2 }); env = e2; node = node.rest; continue; }
      case "as": if (node.pats.length === 1 && node.pats[0].t === "pvar" && isSingle(node.src, env)) { const v = one(node.src, x, env)[0]; env = env.child(); env.vars.set(node.pats[0].name, v); node = node.body; continue; } break;
      case "call": {
        const fn = env.getFn(node.name + "/" + node.args.length);
        if (!fn) break;
        if (fn.closure) { env = fn.env; node = fn.closure; continue; }
        const { def } = fn;
        if (def.params.some((p, i) => p[0] === "$" && !isSingle(node.args[i], env))) break;
        const callEnv = fn.env.child();
        def.params.forEach((p, i) => {
          if (p[0] === "$") { callEnv.vars.set(p.slice(1), one(node.args[i], x, env)[0]); callEnv.fns.set(p.slice(1) + "/0", { closure: node.args[i], env }); }
          else callEnv.fns.set(p + "/0", { closure: node.args[i], env });
        });
        env = callEnv; node = def.body; continue;
      }
    }
    if (isSingle(node, env)) { yield one(node, x, env); return; }
    yield* EV[node.t](node, x, env);
    return;
  }
}

/** Whether a filter always gives exactly one output (or an error). Name resolution is lexical,
 *  so the answer for a node never changes and is cached on it. */
function isSingle(n, env) {
  if (n._single !== undefined) return n._single;
  let r;
  switch (n.t) {
    case "lit": case "id": case "var": case "format": case "collect": r = true; break;
    case "index": r = isSingle(n.target, env) && isSingle(n.key, env); break;
    case "slice": r = isSingle(n.target, env) && (!n.from || isSingle(n.from, env)) && (!n.to || isSingle(n.to, env)); break;
    case "neg": r = isSingle(n.e, env); break;
    case "bin": case "and": case "or": case "pipe": r = isSingle(n.l, env) && isSingle(n.r, env); break;
    case "object": r = n.entries.every((e) => isSingle(e.key, env) && isSingle(e.val, env)); break;
    case "str": r = n.parts.every((p) => typeof p === "string" || isSingle(p, env)); break;
    case "if": r = isSingle(n.cond, env) && isSingle(n.then, env) && (!n.els || isSingle(n.els, env)); break;
    case "call": { const key = n.name + "/" + n.args.length; r = !env.getFn(key) && !!NATIVE[key]?.one && n.args.every((a) => isSingle(a, env)); break; }
    default: r = false;
  }
  n._single = r;
  return r;
}
function one(n, x, env) {
  switch (n.t) {
    case "lit": return [n.v, null];
    case "id": return x;
    case "var": return [env.getVar(n.name), null];
    case "format": return [applyFormat(n.name, x[0]), null];
    case "collect": return [[...values(n.e, x, env)], null];
    case "index": { const [t, p] = one(n.target, x, env); const k = one(n.key, x, env)[0]; return [indexValue(t, k), withPath(p, k)]; }
    case "slice": { const [t, p] = one(n.target, x, env); const key = { start: n.from ? one(n.from, x, env)[0] : null, end: n.to ? one(n.to, x, env)[0] : null }; return [indexValue(t, key), withPath(p, key)]; }
    case "neg": { const v = one(n.e, x, env)[0]; if (typeof v !== "number") fail(`${desc(v)} cannot be negated`); return [-v, null]; }
    case "bin": { const b = one(n.r, x, env)[0]; return [arith(n.op, one(n.l, x, env)[0], b), null]; }
    case "and": return [truthy(one(n.l, x, env)[0]) && truthy(one(n.r, x, env)[0]), null];
    case "or": return [truthy(one(n.l, x, env)[0]) || truthy(one(n.r, x, env)[0]), null];
    case "pipe": return one(n.r, one(n.l, x, env), env);
    case "if": return truthy(one(n.cond, x, env)[0]) ? one(n.then, x, env) : n.els ? one(n.els, x, env) : x;
    case "object": { const o = {}; for (const e of n.entries) { const k = one(e.key, x, env)[0]; if (typeof k !== "string") fail("Object keys must be strings"); put(o, k, one(e.val, x, env)[0]); } return [o, null]; }
    case "str": { let s = ""; for (const p of n.parts) s += typeof p === "string" ? p : n.format ? applyFormat(n.format, one(p, x, env)[0]) : tostr(one(p, x, env)[0]); return [s, null]; }
    case "call": return NATIVE[n.name + "/" + n.args.length].one(x, n.args.map((a) => one(a, x, env)[0]));
  }
  throw new Error("not single: " + n.t);
}
function* values(node, x, env) { for (const [v] of each(node, x, env)) yield v; }
const first = (gen) => { for (const v of gen) return v; return undefined; };
const withPath = (p, k) => (p ? [...p, k] : null);

/** The cartesian product of argument values, in jq's order (later arguments vary slowest). */
function* product(args, x, env, i = args.length - 1, acc = []) {
  if (i < 0) { yield acc; return; }
  for (const v of values(args[i], x, env)) yield* product(args, x, env, i - 1, [v, ...acc]);
}

class Env {
  constructor(parent = null) { this.parent = parent; this.vars = new Map(); this.fns = new Map(); this.labels = new Map(); }
  child() { return new Env(this); }
  getVar(n) { for (let e = this; e; e = e.parent) if (e.vars.has(n)) return e.vars.get(n); fail(`$${n} is not defined`); }
  getFn(key) { for (let e = this; e; e = e.parent) if (e.fns.has(key)) return e.fns.get(key); return null; }
  getLabel(n) { for (let e = this; e; e = e.parent) if (e.labels.has(n)) return e.labels.get(n); fail(`$*label-${n} is not defined`); }
}

function* bindPattern(pat, v, env) {
  if (pat.t === "pvar") { const e = env.child(); e.vars.set(pat.name, v); yield e; return; }
  if (pat.t === "parr") {
    if (v !== null && !Array.isArray(v)) fail(`Cannot index ${typeOf(v)} with number`);
    function* go(i, e) { if (i === pat.items.length) { yield e; return; } for (const e2 of bindPattern(pat.items[i], v === null ? null : v[i] ?? null, e)) yield* go(i + 1, e2); }
    yield* go(0, env);
    return;
  }
  if (pat.t === "pobj") {
    function* go(i, e) {
      if (i === pat.entries.length) { yield e; return; }
      const ent = pat.entries[i];
      for (const key of values(ent.key, v, e)) {
        if (typeof key !== "string") fail(`Cannot index ${typeOf(v)} with ${typeOf(key)}`);
        const val = v === null ? null : indexValue(v, key);
        let e2 = e;
        if (ent.bind) { e2 = e.child(); e2.vars.set(ent.bind, val); }
        if (ent.sub) for (const e3 of bindPattern(ent.sub, val, e2)) yield* go(i + 1, e3);
        else yield* go(i + 1, e2);
      }
    }
    yield* go(0, env);
  }
}
const patternVars = (pat, out = new Set()) => { if (pat.t === "pvar") out.add(pat.name); else if (pat.t === "parr") pat.items.forEach((p) => patternVars(p, out)); else if (pat.t === "pobj") pat.entries.forEach((e) => { if (e.bind) out.add(e.bind); if (e.sub) patternVars(e.sub, out); }); return out; };

let labelSeq = 0;
const EV = {
  *id(n, x) { yield x; },
  *lit(n) { yield [n.v, null]; },
  *var(n, x, env) { yield [env.getVar(n.name), null]; },
  *index(n, x, env) {
    for (const [t, p] of each(n.target, x, env)) {
      for (const k of values(n.key, x, env)) yield [indexValue(t, k), withPath(p, k)];
    }
  },
  *slice(n, x, env) {
    for (const [t, p] of each(n.target, x, env)) {
      for (const to of n.to ? values(n.to, x, env) : [null]) for (const from of n.from ? values(n.from, x, env) : [null]) {
        const key = { start: from, end: to };
        yield [indexValue(t, key), withPath(p, key)];
      }
    }
  },
  *each(n, x, env) {
    for (const [t, p] of each(n.target, x, env)) {
      if (Array.isArray(t)) { for (let i = 0; i < t.length; i++) yield [t[i], withPath(p, i)]; }
      else if (t && typeof t === "object") { for (const k of Object.keys(t)) yield [t[k], withPath(p, k)]; }
      else fail(`Cannot iterate over ${t === null ? "null" : desc(t)}`);
    }
  },
  *pipe(n, x, env) { for (const y of each(n.l, x, env)) yield* each(n.r, y, env); },
  *comma(n, x, env) { yield* each(n.l, x, env); yield* each(n.r, x, env); },
  *neg(n, x, env) { for (const v of values(n.e, x, env)) { if (typeof v !== "number") fail(`${desc(v)} cannot be negated`); yield [-v, null]; } },
  *bin(n, x, env) { for (const b of values(n.r, x, env)) for (const a of values(n.l, x, env)) yield [arith(n.op, a, b), null]; },
  *and(n, x, env) { for (const a of values(n.l, x, env)) { if (!truthy(a)) { yield [false, null]; continue; } for (const b of values(n.r, x, env)) yield [truthy(b), null]; } },
  *or(n, x, env) { for (const a of values(n.l, x, env)) { if (truthy(a)) { yield [true, null]; continue; } for (const b of values(n.r, x, env)) yield [truthy(b), null]; } },
  *alt(n, x, env) {
    let any = false;
    try { for (const y of each(n.l, x, env)) if (truthy(y[0])) { any = true; yield y; } } catch (e) { if (!(e instanceof JqError)) throw e; }
    if (!any) yield* each(n.r, x, env);
  },
  *if(n, x, env) {
    for (const c of values(n.cond, x, env)) {
      if (truthy(c)) yield* each(n.then, x, env);
      else if (n.els) yield* each(n.els, x, env);
      else yield x;
    }
  },
  *try(n, x, env) {
    const it = each(n.body, x, env);
    for (;;) {
      let r;
      try { r = it.next(); } catch (e) {
        if (!(e instanceof JqError) || e.isBreak) throw e;
        if (e.halt) throw e;
        if (n.handler) { const v = e.value; if (!(v && typeof v === "object" && v.__jq === "break")) yield* each(n.handler, [v, null], env); }
        return;
      }
      if (r.done) return;
      yield r.value;
    }
  },
  *collect(n, x, env) { yield [[...values(n.e, x, env)], null]; },
  *object(n, x, env) {
    function* go(i, acc) {
      if (i === n.entries.length) { yield [acc, null]; return; }
      const ent = n.entries[i];
      for (const k of values(ent.key, x, env)) {
        if (typeof k !== "string") { if (ent.key.t === "lit" && typeof k === "number") fail("Object keys must be strings"); fail(`Object keys must be strings`); }
        for (const v of values(ent.val, x, env)) yield* go(i + 1, put({ ...acc }, k, v));
      }
    }
    yield* go(0, {});
  },
  *str(n, x, env) {
    const parts = n.parts;
    function* go(i, acc) {
      if (i === parts.length) { yield [acc, null]; return; }
      const part = parts[i];
      if (typeof part === "string") { yield* go(i + 1, acc + part); return; }
      for (const v of values(part, x, env)) yield* go(i + 1, acc + (n.format ? applyFormat(n.format, v) : tostr(v)));
    }
    yield* go(0, "");
  },
  *format(n, x) { yield [applyFormat(n.name, x[0]), null]; },
  *reduce(n, x, env) {
    for (const init of each(n.init, x, env)) {
      let acc = init;
      for (const s of values(n.src, x, env)) {
        for (const e2 of bindPattern(n.pat, s, env)) {
          let last;
          for (const u of each(n.update, acc, e2)) last = u;
          acc = last === undefined ? [null, null] : last;
        }
      }
      yield [acc[0], null];
    }
  },
  *foreach(n, x, env) {
    for (const init of each(n.init, x, env)) {
      let acc = init;
      for (const s of values(n.src, x, env)) {
        for (const e2 of bindPattern(n.pat, s, env)) {
          for (const u of each(n.update, acc, e2)) {
            acc = u;
            if (n.extract) yield* each(n.extract, u, e2); else yield [u[0], null];
          }
        }
      }
    }
  },
  *as(n, x, env) {
    for (const s of values(n.src, x, env)) {
      if (n.pats.length === 1) { for (const e2 of bindPattern(n.pats[0], s, env)) yield* each(n.body, x, e2); continue; }
      // destructuring alternatives: try each pattern until one does not fail
      const all = new Set(); n.pats.forEach((p) => patternVars(p, all));
      for (let i = 0; i < n.pats.length; i++) {
        const base = env.child(); for (const v of all) base.vars.set(v, null);
        try {
          const out = [];
          for (const e2 of bindPattern(n.pats[i], s, base)) for (const y of each(n.body, x, e2)) out.push(y);
          yield* out; break;
        } catch (e) { if (!(e instanceof JqError) || i === n.pats.length - 1) throw e; }
      }
    }
  },
  *def(n, x, env) {
    const e2 = env.child();
    e2.fns.set(n.def.name + "/" + n.def.params.length, { def: n.def, env: e2 });
    yield* each(n.rest, x, e2);
  },
  *label(n, x, env) {
    const id = ++labelSeq, e2 = env.child();
    e2.labels.set(n.name, id);
    try { yield* each(n.body, x, e2); } catch (e) { if (e instanceof Break && e.label === id) return; throw e; }
  },
  *break(n, x, env) { throw new Break(env.getLabel(n.name)); },
  *assign(n, x, env) {
    const [v] = x;
    const pathsOf = (val) => [...pathsFrom(n.l, [val, []], env)];
    if (n.op === "|=") {
      let out = v; const dels = [];
      for (const p of pathsOf(v)) {
        const r = first(values(n.r, [getpath(out, p), null], env));
        if (r === undefined) dels.push(p); else out = setpath(out, p, r);
      }
      yield [dels.length ? delpaths(out, dels) : out, null];
      return;
    }
    for (const rv of values(n.r, x, env)) {
      let out = v;
      for (const p of pathsOf(v)) {
        if (n.op === "=") out = setpath(out, p, rv);
        else if (n.op === "//=") { const cur = getpath(out, p); out = setpath(out, p, truthy(cur) ? cur : rv); }
        else out = setpath(out, p, arith(n.op[0], getpath(out, p), rv));
      }
      yield [out, null];
    }
  },
  *call(n, x, env) {
    const key = n.name + "/" + n.args.length;
    const fn = env.getFn(key);
    if (fn) {
      if (fn.closure) { yield* each(fn.closure, x, fn.env); return; }
      const { def } = fn;
      const callEnv = fn.env.child();
      const valueParams = [];
      def.params.forEach((p, i) => {
        if (p[0] === "$") { valueParams.push([p.slice(1), n.args[i]]); callEnv.fns.set(p.slice(1) + "/0", { closure: n.args[i], env }); }
        else callEnv.fns.set(p + "/0", { closure: n.args[i], env });
      });
      if (!valueParams.length) { yield* each(def.body, x, callEnv); return; }
      for (const vals of product(valueParams.map((v) => v[1]), x, env)) {
        const e2 = callEnv.child();
        valueParams.forEach(([name], i) => e2.vars.set(name, vals[i]));
        yield* each(def.body, x, e2);
      }
      return;
    }
    const native = NATIVE[key];
    if (!native) fail(`${n.name}/${n.args.length} is not defined`);
    yield* native(x, n.args, env);
  },
};

/** The paths a filter points at, for path(), assignments and del. */
function* pathsFrom(node, x, env) {
  for (const [v, p] of each(node, x, env)) {
    if (p === null) fail(`Invalid path expression with result ${toJson(v, 0).slice(0, 30)}`);
    yield p;
  }
}

const sortValues = (a) => a.slice().sort(compare);
const lengthOf = (v) => {
  const t = typeOf(v);
  if (t === "null") return 0;
  if (t === "boolean") fail(`boolean (${v}) has no length`);
  if (t === "number") return Math.abs(v);
  if (t === "string") return [...v].length;
  if (t === "array") return v.length;
  return Object.keys(v).length;
};
const ones = (fn) => Object.assign(function* (x) { yield [fn(x[0]), null]; }, { one: (x) => [fn(x[0]), null] });
const withArgs = (fn) => Object.assign(function* (x, args, env) { for (const a of product(args, x, env)) yield [fn(x[0], ...a), null]; }, { one: (x, a) => [fn(x[0], ...a), null] });
const math1 = (f) => ones((v) => { if (typeof v !== "number") fail(`${desc(v)} number required`); return f(v); });
const strOnly = (name, v) => { if (typeof v !== "string") fail(`${desc(v)} cannot be ${name}`); return v; };

const NATIVE = {
  "empty/0": function* () {},
  "not/0": ones((v) => !truthy(v)),
  "length/0": ones(lengthOf),
  "utf8bytelength/0": ones((v) => { if (typeof v !== "string") fail(`${desc(v)} only strings have UTF-8 byte length`); return new TextEncoder().encode(v).length; }),
  "type/0": ones(typeOf),
  "keys/0": ones((v) => { if (Array.isArray(v)) return v.map((_, i) => i); if (v && typeof v === "object") return Object.keys(v).sort(compare); fail(`${desc(v)} has no keys`); }),
  "keys_unsorted/0": ones((v) => { if (Array.isArray(v)) return v.map((_, i) => i); if (v && typeof v === "object") return Object.keys(v); fail(`${desc(v)} has no keys`); }),
  "has/1": withArgs((v, k) => { if (v && typeof v === "object" && !Array.isArray(v) && typeof k === "string") return has(v, k); if (Array.isArray(v) && typeof k === "number") return k >= 0 && k < v.length; fail(`Cannot check whether ${typeOf(v)} has a ${typeOf(k)} key`); }),
  "contains/1": withArgs((v, b) => contains(v, b)),
  "from_entries/0": ones((v) => {
    const o = {};
    for (const e of Array.isArray(v) ? v : v && typeof v === "object" ? Object.values(v) : fail(`Cannot iterate over ${desc(v)}`)) {
      if (!e || typeof e !== "object" || Array.isArray(e)) fail(`Cannot index ${typeOf(e)} with "key"`);
      let k = e.key;
      if (k === null || k === undefined) k = [e.k, e.name, e.Name, e.K, e.Key].find((y) => truthy(y ?? null)) ?? null;
      if (k === false || k === null) k = String(k);
      if (typeof k !== "string") { if (typeof k === "number" || typeof k === "boolean") k = toJson(k, 0); else fail(`Cannot use ${desc(k)} as object key`); }
      put(o, k, has(e, "value") ? e.value : e.v ?? null);
    }
    return o;
  }),
  "add/0": ones((v) => { const xs = Array.isArray(v) ? v : v && typeof v === "object" ? Object.values(v) : v === null ? [] : fail(`Cannot iterate over ${desc(v)}`); return xs.reduce((a, b) => arith("+", a, b), null); }),
  "range/2": function* (x, args, env) { for (const [from, to] of product(args, x, env)) { if (typeof from !== "number" || typeof to !== "number") fail("Range bounds must be numeric"); for (let i = from; i < to; i++) yield [i, null]; } },
  "range/3": function* (x, args, env) { for (const [from, to, by] of product(args, x, env)) { if (by > 0) for (let i = from; i < to; i += by) yield [i, null]; else if (by < 0) for (let i = from; i > to; i += by) yield [i, null]; else if (from < to) for (;;) yield [from, null]; } },
  "floor/0": math1(Math.floor), "ceil/0": math1(Math.ceil), "round/0": math1((v) => (v < 0 ? -Math.round(-v) : Math.round(v))), "sqrt/0": math1(Math.sqrt), "fabs/0": math1(Math.abs),
  "trunc/0": math1(Math.trunc), "log/0": math1(Math.log), "log2/0": math1(Math.log2), "log10/0": math1(Math.log10), "exp/0": math1(Math.exp), "exp2/0": math1((v) => 2 ** v), "exp10/0": math1((v) => 10 ** v),
  "sin/0": math1(Math.sin), "cos/0": math1(Math.cos), "tan/0": math1(Math.tan), "asin/0": math1(Math.asin), "acos/0": math1(Math.acos), "atan/0": math1(Math.atan), "cbrt/0": math1(Math.cbrt),
  "significand/0": math1((v) => { if (!v) return 0; const e = Math.floor(Math.log2(Math.abs(v))); return v / 2 ** e; }), "logb/0": math1((v) => Math.floor(Math.log2(Math.abs(v)))),
  "pow/2": function* (x, args, env) { for (const [a, b] of product(args, x, env)) yield [a ** b, null]; },
  "atan2/2": function* (x, args, env) { for (const [a, b] of product(args, x, env)) yield [Math.atan2(a, b), null]; },
  "fmin/2": function* (x, args, env) { for (const [a, b] of product(args, x, env)) yield [Math.min(a, b), null]; },
  "fmax/2": function* (x, args, env) { for (const [a, b] of product(args, x, env)) yield [Math.max(a, b), null]; },
  "infinite/0": function* () { yield [Infinity, null]; },
  "nan/0": function* () { yield [NaN, null]; },
  "isinfinite/0": ones((v) => { if (typeof v !== "number") fail(`${desc(v)} number required`); return v === Infinity || v === -Infinity; }),
  "isnan/0": ones((v) => { if (typeof v !== "number") fail(`${desc(v)} number required`); return Number.isNaN(v); }),
  "isnormal/0": ones((v) => { if (typeof v !== "number") fail(`${desc(v)} number required`); return Number.isFinite(v) && v !== 0 && Math.abs(v) >= 2.2250738585072014e-308; }),
  "isvalid/1": function* (x, args, env) { try { for (const _ of each(args[0], x, env)) {} yield [true, null]; } catch (e) { if (!(e instanceof JqError)) throw e; yield [false, null]; } },
  "tostring/0": ones(tostr),
  "tonumber/0": ones((v) => { if (typeof v === "number") return v; if (typeof v === "string" && /^\s*-?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?\s*$/.test(v)) return Number(v); if (typeof v === "string" && /^\s*(nan|-?infinity)\s*$/i.test(v)) return Number(v.trim().replace(/^nan$/i, "NaN").replace(/infinity/i, "Infinity")); fail(`Cannot parse '${v}' as JSON`); }),
  "tojson/0": ones((v) => toJson(v, 0)),
  "fromjson/0": ones((v) => { strOnly("parsed", v); try { return JSON.parse(v); } catch (e) { if (/^\s*nan\s*$/i.test(v)) return NaN; fail(`${v} (while parsing '${v}')`); } }),
  "ascii/0": ones((v) => String.fromCharCode(v)),
  "explode/0": ones((v) => [...strOnly("exploded", v)].map((c) => c.codePointAt(0))),
  "implode/0": ones((v) => { if (!Array.isArray(v)) fail("Cannot iterate over " + desc(v)); return String.fromCodePoint(...v.map((c) => { if (typeof c !== "number") fail("Unicode codepoint must be numeric"); return c; })); }),
  "trim/0": ones((v) => strOnly("trimmed", v).trim()),
  "ltrim/0": ones((v) => strOnly("trimmed", v).replace(/^\s+/, "")),
  "rtrim/0": ones((v) => strOnly("trimmed", v).replace(/\s+$/, "")),
  "startswith/1": withArgs((v, s) => { if (typeof v !== "string" || typeof s !== "string") fail("startswith() requires string inputs"); return v.startsWith(s); }),
  "endswith/1": withArgs((v, s) => { if (typeof v !== "string" || typeof s !== "string") fail("endswith() requires string inputs"); return v.endsWith(s); }),
  "split/1": withArgs((v, sep) => { if (typeof v !== "string" || typeof sep !== "string") fail("split input and separator must be strings"); return splitStr(v, sep); }),
  "split/2": withArgs((v, re, flags) => { strOnly("split", v); const ms = matches(v, re, flags, true); const out = []; let last = 0; const cps = [...v]; for (const m of ms) { out.push(cps.slice(last, m.offset).join("")); last = m.offset + m.length; } out.push(cps.slice(last).join("")); return out; }),
  "join/1": withArgs((v, sep) => { if (!Array.isArray(v)) fail(`Cannot iterate over ${desc(v)}`); return v.map((x) => { if (x === null) return ""; if (typeof x === "object") fail(`Cannot join with ${typeOf(x)}`); return typeof x === "string" ? x : tostr(x); }).join(sep); }),
  "ascii_downcase/0": ones((v) => strOnly("lowercased", v).replace(/[A-Z]/g, (c) => c.toLowerCase())),
  "ascii_upcase/0": ones((v) => strOnly("uppercased", v).replace(/[a-z]/g, (c) => c.toUpperCase())),
  "test/1": withArgs((v, re) => matches(v, re, null, false).length > 0),
  "test/2": withArgs((v, re, f) => matches(v, re, f, false).length > 0),
  "match/1": function* (x, args, env) { for (const [re] of product(args, x, env)) for (const m of matches(x[0], re, null, false)) yield [m, null]; },
  "match/2": function* (x, args, env) { for (const [re, f] of product(args, x, env)) for (const m of matches(x[0], re, f, false)) yield [m, null]; },
  "sub/2": function* (x, args, env) { yield* subImpl(x, args[0], args[1], null, false, env); },
  "sub/3": function* (x, args, env) { for (const f of values(args[2], x, env)) yield* subImpl(x, args[0], args[1], f, false, env); },
  "gsub/2": function* (x, args, env) { yield* subImpl(x, args[0], args[1], null, true, env); },
  "gsub/3": function* (x, args, env) { for (const f of values(args[2], x, env)) yield* subImpl(x, args[0], args[1], f, true, env); },
  "sort/0": ones((v) => { if (!Array.isArray(v)) fail(`${desc(v)} cannot be sorted, as it is not an array`); return sortValues(v); }),
  "_sort_by/1": withArgs((v, keys) => v.map((x, i) => [keys[i], i, x]).sort((a, b) => compare(a[0], b[0]) || a[1] - b[1]).map((a) => a[2])),
  "_group_by/1": withArgs((v, keys) => { const s = v.map((x, i) => [keys[i], i, x]).sort((a, b) => compare(a[0], b[0]) || a[1] - b[1]); const out = []; let prev; for (const [k, , x] of s) { if (out.length && equal(k, prev)) out[out.length - 1].push(x); else out.push([x]); prev = k; } return out; }),
  "_min_by/1": withArgs((v, keys) => { if (!v.length) return null; let bi = 0; keys.forEach((k, i) => { if (compare(k, keys[bi]) < 0) bi = i; }); return v[bi]; }),
  "_max_by/1": withArgs((v, keys) => { if (!v.length) return null; let bi = 0; keys.forEach((k, i) => { if (compare(k, keys[bi]) >= 0) bi = i; }); return v[bi]; }),
  "min/0": ones((v) => { if (!Array.isArray(v)) fail(`${desc(v)} cannot be iterated`); return v.length ? v.reduce((a, b) => (compare(b, a) < 0 ? b : a)) : null; }),
  "max/0": ones((v) => { if (!Array.isArray(v)) fail(`${desc(v)} cannot be iterated`); return v.length ? v.reduce((a, b) => (compare(b, a) >= 0 ? b : a)) : null; }),
  "unique/0": ones((v) => { const s = sortValues(v); return s.filter((x, i) => i === 0 || !equal(x, s[i - 1])); }),
  "reverse/0": ones((v) => (typeof v === "string" ? [...v].reverse().join("") : v === null ? [] : Array.isArray(v) ? v.slice().reverse() : fail(`Cannot reverse ${desc(v)}`))),
  "flatten/1": withArgs((v, d) => { if (d < 0) fail("flatten depth must not be negative"); if (!Array.isArray(v)) fail(`Cannot iterate over ${desc(v)}`); const go = (a, n) => a.flatMap((x) => (Array.isArray(x) && n > 0 ? go(x, n - 1) : [x])); return go(v, d); }),
  "indices/1": withArgs((v, i) => indicesOf(v, i)),
  "transpose/0": ones((v) => { const n = Math.max(0, ...v.map((r) => r.length)); return Array.from({ length: n }, (_, i) => v.map((r) => (i < r.length ? r[i] : null))); }),
  "getpath/1": function* (x, args, env) {
    for (const p of values(args[0], x, env)) {
      if (!Array.isArray(p)) fail("Path must be specified as an array");
      yield [getpath(x[0], p), x[1] ? [...x[1], ...p] : null];
    }
  },
  "setpath/2": function* (x, args, env) { for (const [p, v] of product(args, x, env)) { if (!Array.isArray(p)) fail("Path must be specified as an array"); yield [setpath(x[0], p, v), null]; } },
  "delpaths/1": function* (x, args, env) { for (const ps of values(args[0], x, env)) { if (!Array.isArray(ps)) fail("Paths must be specified as an array"); yield [delpaths(x[0], ps), null]; } },
  "path/1": function* (x, args, env) { for (const p of pathsFrom(args[0], [x[0], []], env)) yield [p, null]; },
  "select/1": function* (x, args, env) { for (const c of values(args[0], x, env)) if (truthy(c)) yield x; },
  "recurse/0": function* (x) { function* r(y) { yield y; const [v, p] = y; if (Array.isArray(v)) for (let i = 0; i < v.length; i++) yield* r([v[i], withPath(p, i)]); else if (v && typeof v === "object") for (const k of Object.keys(v)) yield* r([v[k], withPath(p, k)]); } yield* r(x); },
  "recurse/1": function* (x, args, env) { function* r(y) { yield y; let kids; try { kids = [...each(args[0], y, env)]; } catch (e) { if (args[0].t === "try") kids = []; else throw e; } for (const k of kids) yield* r(k); } yield* r(x); },
  "recurse/2": function* (x, args, env) { function* r(y) { yield y; for (const k of each(args[0], y, env)) { if (truthy(first(values(args[1], k, env)))) yield* r(k); } } yield* r(x); },
  "first/1": function* (x, args, env) { for (const y of each(args[0], x, env)) { yield y; return; } },
  "last/1": function* (x, args, env) { let last; for (const y of each(args[0], x, env)) last = y; if (last !== undefined) yield last; },
  "first/0": function* (x) { yield [indexValue(x[0], 0), withPath(x[1], 0)]; },
  "last/0": function* (x) { yield [indexValue(x[0], -1), withPath(x[1], -1)]; },
  "nth/1": function* (x, args, env) { for (const n of values(args[0], x, env)) yield [indexValue(x[0], n), withPath(x[1], n)]; },
  "nth/2": function* (x, args, env) { for (const n of values(args[0], x, env)) { if (n < 0) fail("Out of bounds negative array index"); let i = 0; for (const y of each(args[1], x, env)) { if (i++ === n) { yield y; break; } } } },
  "limit/2": function* (x, args, env) { for (const n of values(args[0], x, env)) { if (n <= 0) continue; let i = 0; for (const y of each(args[1], x, env)) { yield y; if (++i >= n) break; } } },
  "isempty/1": function* (x, args, env) { yield [first(each(args[0], x, env)) === undefined, null]; },
  "error/0": function* (x) { throw new JqError(x[0]); },
  "error/1": function* (x, args, env) { for (const m of values(args[0], x, env)) throw new JqError(m); },
  "halt/0": function* () { const e = new JqError(null); e.halt = 0; throw e; },
  "halt_error/0": function* (x) { const e = new JqError(x[0]); e.halt = 5; throw e; },
  "halt_error/1": function* (x, args, env) { for (const c of values(args[0], x, env)) { const e = new JqError(x[0]); e.halt = c; throw e; } },
  "builtins/0": function* () { yield [[...Object.keys(NATIVE).filter((k) => NATIVE[k] && !k.startsWith("_")), ...PRELUDE_NAMES], null]; },
  "input/0": function* (x, args, env) { const q = env.getVar("__inputs"); if (!q.length) fail("No more inputs"); yield [q.shift(), null]; },
  "inputs/0": function* (x, args, env) { const q = env.getVar("__inputs"); while (q.length) yield [q.shift(), null]; },
  "debug/0": function* (x, args, env) { env.getVar("__io").err(`["DEBUG:",${toJson(x[0], 0)}]\n`); yield x; },
  "stderr/0": function* (x, args, env) { env.getVar("__io").err(toJson(x[0], 0)); yield x; },
  "now/0": function* () { yield [Date.now() / 1000, null]; },
  "mktime/0": ones(fromBroken),
  "gmtime/0": ones((v) => { if (typeof v !== "number") fail("gmtime() requires a number"); return brokenDown(v); }),
  "localtime/0": ones((v) => brokenDown(v)),
  "strftime/1": withArgs((v, f) => strftime(v, f)),
  "strflocaltime/1": withArgs((v, f) => strftime(v, f)),
  "strptime/1": withArgs((v, f) => strptime(v, f)),
  "tojson_compact/0": ones((v) => toJson(v, 0)),
  "_format/1": withArgs((v, f) => applyFormat(f, v)),
  "get_prog_origin/0": function* () { yield [null, null]; },
  "get_jq_origin/0": function* () { yield [null, null]; },
};
for (const k of Object.keys(NATIVE)) if (!NATIVE[k]) delete NATIVE[k];

function* subImpl(x, reNode, replNode, flags, global, env) {
  const s = x[0];
  if (typeof s !== "string") fail(`${desc(s)} cannot be matched, as it is not a string`);
  for (const re of values(reNode, x, env)) {
    const ms = matches(s, re, (flags || "") + (global ? "g" : ""), global);
    const cps = [...s];
    function* go(i, acc, last) {
      if (i === ms.length) { yield [acc + cps.slice(last).join(""), null]; return; }
      const m = ms[i];
      const capObj = {};
      for (const c of m.captures) if (c.name) put(capObj, c.name, c.string);
      for (const r of values(replNode, [capObj, null], env)) {
        if (typeof r !== "string") fail(`${desc(capObj)} cannot be added to a string`);
        yield* go(i + 1, acc + cps.slice(last, m.offset).join("") + r, m.offset + m.length);
      }
    }
    yield* go(0, "", 0);
  }
}

const PRELUDE_NAMES = [...PRELUDE.matchAll(/^def ([A-Za-z_@][\w]*)(\(([^)]*)\))?:/gm)].map((m) => `${m[1]}/${m[3] ? m[3].split(";").length : 0}`).filter((n) => !n.startsWith("_"));
let preludeEnv = null;
function baseEnv() {
  if (preludeEnv) return preludeEnv;
  const env = new Env();
  // the prelude is a chain of defs; evaluate it once to collect the functions into one scope
  let node = parse(PRELUDE + " .");
  while (node.t === "def") { env.fns.set(node.def.name + "/" + node.def.params.length, { def: node.def, env }); node = node.rest; }
  preludeEnv = env;
  return env;
}

/** Run a jq program over inputs. Returns { outputs: [values], error } (error is the message of a runtime error). */
export function jq(program, inputs = [null], { vars = {}, onDebug = null } = {}) {
  const ast = parse(program);
  const base = baseEnv();
  base.vars.clear();
  const env = base.child();
  const queue = inputs.slice(1);
  base.vars.set("__inputs", queue);
  base.vars.set("__io", { err: (t) => onDebug?.(t) });
  base.vars.set("ENV", { HOME: "/home/dexna", USER: "dexna", PATH: "/usr/bin", ...(vars.$ENV || {}) });
  const named = {};
  for (const [k, v] of Object.entries(vars)) if (k !== "$ENV") { env.vars.set(k, v); named[k] = v; }
  env.vars.set("ARGS", { positional: [], named });
  const outputs = [];
  try {
    for (let i = 0; i === 0 || queue.length; i++) {
      const input = i === 0 ? inputs[0] : queue.shift();
      if (input === undefined) break;
      for (const [v] of each(ast, [input, []], env)) outputs.push(v);
    }
  } catch (e) {
    if (e instanceof Break) return { outputs, error: "break" };
    if (e instanceof JqError) return { outputs, error: e.halt !== undefined && e.halt !== 5 ? null : errorText(e.value), halt: e.halt };
    if (e instanceof RangeError) return { outputs, error: "The program recursed too deeply" };
    throw e;
  }
  return { outputs };
}
const errorText = (v) => (typeof v === "string" ? v : `${toJson(v, 0)} (not a string)`);

/** Split a text holding several JSON values (one after another, like jq reads them). */
export function parseJsonStream(text) {
  const out = [];
  let i = 0;
  const s = text;
  while (i < s.length) {
    while (i < s.length && /\s/.test(s[i])) i++;
    if (i >= s.length) break;
    const start = i;
    let depth = 0, inStr = false;
    if (s[i] === "{" || s[i] === "[") {
      for (; i < s.length; i++) {
        const c = s[i];
        if (inStr) { if (c === "\\") i++; else if (c === '"') inStr = false; continue; }
        if (c === '"') inStr = true;
        else if (c === "{" || c === "[") depth++;
        else if (c === "}" || c === "]") { depth--; if (!depth) { i++; break; } }
      }
    } else if (s[i] === '"') { i++; for (; i < s.length; i++) { if (s[i] === "\\") i++; else if (s[i] === '"') { i++; break; } } }
    else { while (i < s.length && !/[\s{[\]"]/.test(s[i])) i++; }
    const chunk = s.slice(start, i);
    try { out.push(JSON.parse(chunk)); } catch (e) { throw new SyntaxError(`Invalid JSON near "${chunk.slice(0, 30)}": ${e.message}`); }
  }
  return out;
}

/** Options and inputs from comments at the top of a .jq file:
 *   # input: data.json more.json
 *   # options: -r -c -s -n -j -S --tab
 *   # arg: name value          # argjson: name {"a": 1} */
export function fileSettings(src) {
  const opt = { inputs: [], raw: false, compact: false, slurp: false, nullInput: false, join: false, sort: false, tab: false, vars: {} };
  for (const m of src.matchAll(/^\s*#\s*(input|inputs|options|arg|argjson)\s*:\s*(.+)$/gim)) {
    const kind = m[1].toLowerCase(), val = m[2].trim();
    if (kind.startsWith("input")) opt.inputs.push(...val.split(/\s+/));
    else if (kind === "options") for (const o of val.split(/\s+/)) {
      if (/^-[a-zA-Z]+$/.test(o)) for (const c of o.slice(1)) { if (c === "r") opt.raw = true; if (c === "c") opt.compact = true; if (c === "s") opt.slurp = true; if (c === "n") opt.nullInput = true; if (c === "j") { opt.join = true; opt.raw = true; } if (c === "S") opt.sort = true; }
      if (o === "--raw-output") opt.raw = true; if (o === "--compact-output") opt.compact = true; if (o === "--slurp") opt.slurp = true; if (o === "--null-input") opt.nullInput = true; if (o === "--tab") opt.tab = true; if (o === "--sort-keys") opt.sort = true; if (o === "--raw-input" || o === "-R") opt.rawInput = true;
      if (o === "-R") opt.rawInput = true;
    }
    else if (kind === "arg") { const sp = val.indexOf(" "); if (sp > 0) opt.vars[val.slice(0, sp)] = val.slice(sp + 1).trim(); }
    else if (kind === "argjson") { const sp = val.indexOf(" "); if (sp > 0) { try { opt.vars[val.slice(0, sp)] = JSON.parse(val.slice(sp + 1)); } catch (_) { opt.badArg = val.slice(0, sp); } } }
  }
  return opt;
}

/** Run a .jq file of the project (for the runner worker). */
export async function runJq({ files, entry, io }) {
  const src = files[entry] ?? "";
  const opt = fileSettings(src);
  if (opt.badArg) { io.err(`jq: --argjson ${opt.badArg}: the value is not valid JSON\n`); return 2; }
  let inputs = [];
  try {
    for (const f of opt.inputs) {
      const p = files[f] != null ? f : files[(entry.includes("/") ? entry.slice(0, entry.lastIndexOf("/") + 1) : "") + f] != null ? (entry.slice(0, entry.lastIndexOf("/") + 1) + f) : null;
      if (p == null) { io.err(`jq: error: Could not open ${f}: No such file in the project\n`); return 2; }
      if (opt.rawInput) inputs.push(...files[p].split("\n").filter((l, i, a) => i < a.length - 1 || l !== ""));
      else inputs.push(...parseJsonStream(files[p]));
    }
  } catch (e) { io.err(`jq: error: ${e.message}\n`); return 2; }
  if (opt.slurp) inputs = [opt.rawInput ? inputs.join("\n") : inputs];
  if (opt.nullInput || !opt.inputs.length) inputs = [null, ...(opt.nullInput ? inputs : [])];
  if (!opt.inputs.length && !opt.nullInput) inputs = [null];
  let res;
  try { res = jq(src, inputs, { vars: opt.vars, onDebug: (t) => io.err(t) }); }
  catch (e) { io.err(`jq: error: ${e.message}\njq: 1 compile error\n`); return 3; }
  const indent = opt.tab ? "\t" : opt.compact ? 0 : 2;
  let out = "";
  for (const v of res.outputs) {
    const text = opt.raw && typeof v === "string" ? v : typeof indent === "string" ? toJson(v, 1, opt.sort).replace(/\n( +)/g, (m, sp) => "\n" + "\t".repeat(sp.length)) : toJson(v, indent, opt.sort);
    out += text + (opt.join ? "" : "\n");
    if (out.length > 8192) { io.out(out); out = ""; }
  }
  if (out) io.out(out);
  if (res.error) { io.err(`jq: error (at ${opt.inputs[0] || "<null>"}): ${res.error}\n`); return 5; }
  if (res.halt !== undefined && res.halt !== null) return res.halt;
  return 0;
}
