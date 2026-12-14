// A built-in Tcl (8.6 style): everything is a string, commands with $ and [ ] substitution, proc,
// expr, if/while/for/foreach, lists, dicts, arrays, string, regexp, format, catch/try/error,
// upvar/uplevel and gets stdin. No Tk, sockets, files on disk or namespaces beyond ::.

class TclError extends Error { constructor(msg, code = 1) { super(msg); this.code = code; } }
class Ctl { constructor(code, value = "") { this.code = code; this.value = value; } } // return, break, continue
const RETURN = 2, BREAK = 3, CONTINUE = 4;

/* ------------------------------ lists ------------------------------ */
export function parseList(s) {
  s = String(s); const out = []; let i = 0;
  const ws = (c) => c === " " || c === "\t" || c === "\n" || c === "\r" || c === "\f" || c === "\v";
  while (i < s.length) {
    while (i < s.length && ws(s[i])) i++;
    if (i >= s.length) break;
    if (s[i] === "{") {
      let d = 1, j = i + 1;
      for (; j < s.length && d; j++) { if (s[j] === "\\") { j++; continue; } if (s[j] === "{") d++; else if (s[j] === "}") d--; }
      if (d) throw new TclError("unmatched open brace in list");
      out.push(s.slice(i + 1, j - 1)); i = j;
      if (i < s.length && !ws(s[i])) throw new TclError("list element in braces followed by \"" + s.slice(i, i + 5) + "\" instead of space");
    } else if (s[i] === '"') {
      let j = i + 1, v = "";
      for (; j < s.length && s[j] !== '"'; j++) { if (s[j] === "\\") { const r = backslash(s, j); v += r.v; j = r.end - 1; } else v += s[j]; }
      if (j >= s.length) throw new TclError("unmatched open quote in list");
      out.push(v); i = j + 1;
    } else {
      let v = "";
      while (i < s.length && !ws(s[i])) { if (s[i] === "\\") { const r = backslash(s, i); v += r.v; i = r.end; } else v += s[i++]; }
      out.push(v);
    }
  }
  return out;
}
export function quoteElem(e) {
  e = String(e);
  if (e === "") return "{}";
  if (!/[\s{}"\\$[\];#]/.test(e)) return e;
  // braces work when they balance and there is no backslash at the end
  let d = 0, ok = !/\\$/.test(e);
  for (let i = 0; i < e.length && ok; i++) { if (e[i] === "\\") { i++; continue; } if (e[i] === "{") d++; else if (e[i] === "}" && --d < 0) ok = false; }
  if (ok && d === 0) return "{" + e + "}";
  return e.replace(/[\\{}"$[\];\s]/g, (c) => ({ "\n": "\\n", "\t": "\\t" }[c] || "\\" + c));
}
export const makeList = (arr) => arr.map(quoteElem).join(" ");

function backslash(s, i) {
  const c = s[i + 1];
  const map = { n: "\n", t: "\t", r: "\r", a: "\x07", b: "\b", f: "\f", v: "\v", "\\": "\\", "\n": " " };
  if (c === undefined) return { v: "\\", end: i + 1 };
  if (c === "\n") { let j = i + 2; while (s[j] === " " || s[j] === "\t") j++; return { v: " ", end: j }; }
  if (c in map) return { v: map[c], end: i + 2 };
  if (c === "x") { const m = /^[0-9a-fA-F]{1,2}/.exec(s.slice(i + 2)); if (m) return { v: String.fromCharCode(parseInt(m[0], 16)), end: i + 2 + m[0].length }; }
  if (c === "u") { const m = /^[0-9a-fA-F]{1,4}/.exec(s.slice(i + 2)); if (m) return { v: String.fromCharCode(parseInt(m[0], 16)), end: i + 2 + m[0].length }; }
  if (/[0-7]/.test(c)) { const m = /^[0-7]{1,3}/.exec(s.slice(i + 1)); return { v: String.fromCharCode(parseInt(m[0], 8)), end: i + 1 + m[0].length }; }
  return { v: c, end: i + 2 };
}

/* ------------------------------ script parser ------------------------------ */
// A script becomes a list of commands; a command is a list of words; a word is a list of parts:
// { t: "lit", v } | { t: "var", name, idx: parts|null } | { t: "cmd", script } ; plus expand {*}
const cache = new Map();
function parseScript(src) {
  let r = cache.get(src);
  if (r) return r;
  r = new ScriptParser(src).script(null);
  if (cache.size > 2000) cache.clear();
  cache.set(src, r);
  return r;
}
class ScriptParser {
  constructor(s) { this.s = s; this.i = 0; this.line = 1; }
  err(m) { throw new TclError(m); }
  script(close) {
    const cmds = [], s = this.s;
    for (;;) {
      // skip blanks, newlines and semicolons; comments where a command starts
      for (;;) {
        while (this.i < s.length && /[ \t\r\n;]/.test(s[this.i])) { if (s[this.i] === "\n") this.line++; this.i++; }
        if (s[this.i] === "\\" && s[this.i + 1] === "\n") { this.i += 2; continue; }
        if (s[this.i] === "#") { while (this.i < s.length && s[this.i] !== "\n") { if (s[this.i] === "\\" && s[this.i + 1] === "\n") this.i++; this.i++; } continue; }
        break;
      }
      if (this.i >= s.length) { if (close) this.err("missing close-bracket"); return cmds; }
      if (close && s[this.i] === close) { this.i++; return cmds; }
      const line = this.line, words = [];
      for (;;) {
        while (this.i < s.length && (s[this.i] === " " || s[this.i] === "\t" || (s[this.i] === "\\" && s[this.i + 1] === "\n"))) this.i += s[this.i] === "\\" ? 2 : 1;
        const c = s[this.i];
        if (this.i >= s.length || c === "\n" || c === ";" || (close && c === close)) break;
        words.push(this.word(close));
      }
      if (words.length) cmds.push({ words, line });
    }
  }
  word(close) {
    const s = this.s;
    let expand = false;
    if (s.startsWith("{*}", this.i) && this.i + 3 < s.length && !/\s/.test(s[this.i + 3])) { expand = true; this.i += 3; }
    if (s[this.i] === "{") {
      let d = 1, j = this.i + 1;
      for (; j < s.length && d; j++) { if (s[j] === "\\") { j++; continue; } if (s[j] === "{") d++; else if (s[j] === "}") d--; else if (s[j] === "\n") this.line++; }
      if (d) this.err("missing close-brace");
      const v = s.slice(this.i + 1, j - 1).replace(/\\\n[ \t]*/g, " ");
      this.i = j;
      if (this.i < s.length && !/[\s;]/.test(s[this.i]) && s[this.i] !== close) this.err("extra characters after close-brace");
      return { parts: [{ t: "lit", v }], expand, braced: true };
    }
    if (s[this.i] === '"') {
      this.i++;
      const parts = this.parts((c) => c === '"');
      if (s[this.i] !== '"') this.err('missing "');
      this.i++;
      if (this.i < s.length && !/[\s;]/.test(s[this.i]) && s[this.i] !== close) this.err('extra characters after close-quote');
      return { parts, expand };
    }
    return { parts: this.parts((c) => /[\s;]/.test(c) || c === close), expand };
  }
  parts(stop) {
    const s = this.s, parts = []; let lit = "";
    const flush = () => { if (lit) { parts.push({ t: "lit", v: lit }); lit = ""; } };
    while (this.i < s.length && !stop(s[this.i])) {
      const c = s[this.i];
      if (c === "\\") { const r = backslash(s, this.i); lit += r.v; this.i = r.end; continue; }
      if (c === "$") {
        const v = this.varRef();
        if (v) { flush(); parts.push(v); } else { lit += "$"; this.i++; }
        continue;
      }
      if (c === "[") { flush(); this.i++; parts.push({ t: "cmd", script: this.script("]") }); continue; }
      if (c === "\n") this.line++;
      lit += c; this.i++;
    }
    flush();
    return parts;
  }
  varRef() {
    const s = this.s; let j = this.i + 1;
    if (s[j] === "{") { const e = s.indexOf("}", j); if (e < 0) this.err("missing close-brace for variable name"); this.i = e + 1; return { t: "var", name: s.slice(j + 1, e), idx: null }; }
    const m = /^(::)?[A-Za-z0-9_]+(::[A-Za-z0-9_]+)*/.exec(s.slice(j));
    if (!m) return null;
    this.i = j + m[0].length;
    const name = m[0].replace(/^::/, "");
    if (s[this.i] === "(") { this.i++; const idx = this.parts((c) => c === ")"); if (s[this.i] !== ")") this.err("missing )"); this.i++; return { t: "var", name, idx }; }
    return { t: "var", name, idx: null };
  }
}

/* ------------------------------ numbers ------------------------------ */
const INT_RE = /^\s*[+-]?(0x[0-9a-f]+|0b[01]+|0o[0-7]+|\d+)\s*$/i;
const DBL_RE = /^\s*[+-]?((\d+\.?\d*|\.\d+)(e[+-]?\d+)?|inf(inity)?|nan)\s*$/i;
function parseIntStr(s) {
  const t = String(s).trim().toLowerCase(); let neg = false, b = t;
  if (b[0] === "-" || b[0] === "+") { neg = b[0] === "-"; b = b.slice(1); }
  let v = b.startsWith("0x") ? BigInt(b) : b.startsWith("0b") ? BigInt(b) : b.startsWith("0o") ? BigInt(b) : BigInt(b);
  return neg ? -v : v;
}
function num(s, what = "") {
  if (typeof s === "number" || typeof s === "bigint") return s;
  const t = String(s);
  if (INT_RE.test(t)) { const v = parseIntStr(t); return v >= -(2n ** 53n) && v <= 2n ** 53n ? Number(v) : v; }
  if (DBL_RE.test(t)) { const x = t.trim().toLowerCase(); return /nan/.test(x) ? NaN : /inf/.test(x) ? (x.startsWith("-") ? -Infinity : Infinity) : Number(x); }
  throw new TclError(`expected ${what || "number"} but got "${t}"`);
}
const isNum = (s) => typeof s === "number" || typeof s === "bigint" || INT_RE.test(String(s)) || DBL_RE.test(String(s));
const isIntVal = (v) => typeof v === "bigint" || (typeof v === "number" && Number.isInteger(v) && !Object.is(v, -0) && Math.abs(v) <= 2 ** 53 && !String(v).includes("e"));
function fmtNum(v) {
  if (typeof v === "bigint") return v.toString();
  if (typeof v === "boolean") return v ? "1" : "0";
  if (typeof v !== "number") return String(v);
  return v;
}
// doubles always print with a decimal point (like Tcl: expr 1.0 gives 1.0)
class Dbl { constructor(v) { this.v = v; } toString() { const v = this.v; if (isNaN(v)) return "NaN"; if (!isFinite(v)) return v < 0 ? "-Inf" : "Inf"; let s = String(v); if (/e/.test(s)) { s = s.replace(/e\+?/, "e+").replace("e+-", "e-"); if (!/\./.test(s.split("e")[0])) s = s.replace("e", ".0e"); return s.replace(/e([+-])(\d)$/, "e$10$2"); } return /\./.test(s) ? s : s + ".0"; } }
const tclStr = (v) => (v instanceof Dbl ? v.toString() : typeof v === "boolean" ? (v ? "1" : "0") : String(fmtNum(v)));

/* ------------------------------ expr ------------------------------ */
function exprLex(s) {
  const toks = []; let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    const n = /^(0x[0-9a-fA-F]+|0b[01]+|0o[0-7]+|(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?)/.exec(s.slice(i));
    if (n && /[\d.]/.test(c)) { toks.push({ t: "num", v: n[0] }); i += n[0].length; continue; }
    if (c === "$") { const p = new ScriptParser(s); p.i = i; const v = p.varRef(); if (!v) throw new TclError(`invalid character "$" in expression "${s}"`); toks.push({ t: "var", v }); i = p.i; continue; }
    if (c === "[") { const p = new ScriptParser(s); p.i = i + 1; const script = p.script("]"); toks.push({ t: "cmd", v: script }); i = p.i; continue; }
    if (c === '"') { const p = new ScriptParser(s); p.i = i + 1; const parts = p.parts((x) => x === '"'); if (s[p.i] !== '"') throw new TclError(`missing " in expression "${s}"`); toks.push({ t: "word", v: parts }); i = p.i + 1; continue; }
    if (c === "{") { let d = 1, j = i + 1; for (; j < s.length && d; j++) { if (s[j] === "{") d++; else if (s[j] === "}") d--; } toks.push({ t: "str", v: s.slice(i + 1, j - 1) }); i = j; continue; }
    const id = /^[A-Za-z_]\w*/.exec(s.slice(i));
    if (id) { toks.push({ t: "id", v: id[0] }); i += id[0].length; continue; }
    const ops = ["**", "<<", ">>", "<=", ">=", "==", "!=", "&&", "||", "+", "-", "*", "/", "%", "<", ">", "!", "~", "&", "|", "^", "?", ":", "(", ")", ","];
    const op = ops.find((o) => s.startsWith(o, i));
    if (!op) throw new TclError(`invalid character "${c}" in expression "${s}"`);
    toks.push({ t: "op", v: op }); i += op.length;
  }
  return toks;
}
const EXPR_CACHE = new Map();
function parseExpr(s) {
  let r = EXPR_CACHE.get(s);
  if (r) return r;
  const toks = exprLex(s); let p = 0;
  const peek = () => toks[p];
  const isOp = (v) => peek()?.t === "op" && peek().v === v;
  const isId = (v) => peek()?.t === "id" && peek().v === v;
  const fail = () => { throw new TclError(`syntax error in expression "${s}"`); };
  const bin = (next, ops) => () => { let l = next(); for (;;) { const t = peek(); if (t && ((t.t === "op" && ops.includes(t.v)) || (t.t === "id" && ops.includes(t.v)))) { p++; l = { k: "bin", op: t.v, l, r: next() }; } else return l; } };
  const unary = () => {
    if (isOp("-") || isOp("+") || isOp("!") || isOp("~")) { const op = toks[p++].v; return { k: "un", op, e: unary() }; }
    return pow();
  };
  const pow = () => { const l = primary(); if (isOp("**")) { p++; return { k: "bin", op: "**", l, r: unary() }; } return l; };
  const mul = bin(unary, ["*", "/", "%"]);
  const add = bin(mul, ["+", "-"]);
  const shift = bin(add, ["<<", ">>"]);
  const rel = bin(shift, ["<", ">", "<=", ">=", "lt", "gt", "le", "ge"]);
  const eq = bin(rel, ["==", "!=", "eq", "ne", "in", "ni"]);
  const band = bin(eq, ["&"]), bxor = bin(band, ["^"]), bor = bin(bxor, ["|"]);
  const land = () => { let l = bor(); while (isOp("&&")) { p++; l = { k: "and", l, r: bor() }; } return l; };
  const lor = () => { let l = land(); while (isOp("||")) { p++; l = { k: "or", l, r: land() }; } return l; };
  const tern = () => { const c = lor(); if (isOp("?")) { p++; const a = tern(); if (!isOp(":")) fail(); p++; const b = tern(); return { k: "cond", c, a, b }; } return c; };
  function primary() {
    const t = toks[p++];
    if (!t) fail();
    if (t.t === "num") return { k: "lit", v: t.v };
    if (t.t === "str") return { k: "lit", v: t.v, str: true };
    if (t.t === "var") return { k: "var", v: t.v };
    if (t.t === "cmd") return { k: "cmd", v: t.v };
    if (t.t === "word") return { k: "word", v: t.v };
    if (t.t === "op" && t.v === "(") { const e = tern(); if (!isOp(")")) fail(); p++; return e; }
    if (t.t === "id") {
      if (isOp("(")) { p++; const args = []; if (!isOp(")")) { args.push(tern()); while (isOp(",")) { p++; args.push(tern()); } } if (!isOp(")")) fail(); p++; return { k: "fn", name: t.v, args }; }
      if (/^(true|false|yes|no|on|off)$/i.test(t.v)) return { k: "lit", v: /^(true|yes|on)$/i.test(t.v) ? "1" : "0" };
      if (/^(inf|nan)$/i.test(t.v)) return { k: "lit", v: t.v };
      throw new TclError(`invalid bareword "${t.v}" in expression "${s}"`);
    }
    fail();
  }
  r = tern();
  if (p < toks.length) fail();
  if (EXPR_CACHE.size > 2000) EXPR_CACHE.clear();
  EXPR_CACHE.set(s, r);
  return r;
}

/* ------------------------------ interpreter ------------------------------ */
export async function runTcl({ files, entry, io }) {
  let out = "";
  const flush = () => { if (out) { io.out(out); out = ""; } };
  const write = (s) => { out += s; if (out.length > 8192) flush(); };
  const globals = new Map();
  let frame = { vars: globals, up: null, level: 0, links: new Map() };
  const procs = new Map();
  const cmds = new Map();
  let stdinBuf = null, stdinEof = false;

  // variables: a value is a string; an array is a Map
  const resolveLink = (f, name) => { let fr = f, n = name, guard = 0; while (fr.links.has(n) && guard++ < 100) { const l = fr.links.get(n); fr = l.frame; n = l.name; } return [fr, n]; };
  function getVar(name, idx) {
    let [f, n] = resolveLink(frame, name);
    const ai = /^([^(]+)\((.*)\)$/s.exec(n); if (ai && idx == null) { n = ai[1]; idx = ai[2]; [f, n] = resolveLink(f, n); }
    const v = f.vars.get(n);
    if (v === undefined) throw new TclError(`can't read "${name}${idx != null ? `(${idx})` : ""}": no such variable`);
    if (idx != null) { if (!(v instanceof Map)) throw new TclError(`can't read "${name}(${idx})": variable isn't array`); if (!v.has(idx)) throw new TclError(`can't read "${name}(${idx})": no such element in array`); return v.get(idx); }
    if (v instanceof Map) throw new TclError(`can't read "${name}": variable is array`);
    return v;
  }
  function setVar(name, value, idx) {
    let [f, n] = resolveLink(frame, name);
    const ai = /^([^(]+)\((.*)\)$/s.exec(n); if (ai && idx == null) { n = ai[1]; idx = ai[2]; [f, n] = resolveLink(f, n); }
    value = tclStr(value);
    if (idx != null) { let a = f.vars.get(n); if (a === undefined) { a = new Map(); f.vars.set(n, a); } if (!(a instanceof Map)) throw new TclError(`can't set "${name}(${idx})": variable isn't array`); a.set(idx, value); return value; }
    if (f.vars.get(n) instanceof Map) throw new TclError(`can't set "${name}": variable is array`);
    f.vars.set(n, value); return value;
  }
  function varExists(name) { try { getVar(name); return true; } catch (_) { try { let [f, n] = resolveLink(frame, name); return f.vars.get(n) instanceof Map; } catch (_) { return false; } } }
  function unsetVar(name) { let [f, n] = resolveLink(frame, name); const ai = /^([^(]+)\((.*)\)$/s.exec(n); if (ai) { const a = f.vars.get(ai[1]); if (a instanceof Map) a.delete(ai[2]); return; } f.vars.delete(n); frame.links.delete(name); }

  let steps = 0;
  async function evalScript(src) {
    const script = typeof src === "string" ? parseScript(src) : src;
    let result = "";
    for (const c of script) result = await evalCommand(c);
    return result;
  }
  async function substParts(parts) {
    if (parts.length === 1 && parts[0].t === "lit") return parts[0].v;
    let s = "";
    for (const p of parts) {
      if (p.t === "lit") s += p.v;
      else if (p.t === "var") s += getVar(p.name, p.idx ? await substParts(p.idx) : null);
      else s += await evalScript(p.script);
    }
    return s;
  }
  let curLine = 0;
  async function evalCommand(c) {
    const argv = [];
    curLine = c.line;
    for (const w of c.words) {
      const v = await substParts(w.parts);
      if (w.expand) argv.push(...parseList(v)); else argv.push(v);
    }
    if (!argv.length) return "";
    if ((++steps & 0x3fff) === 0) { flush(); await new Promise((r) => setTimeout(r, 0)); }
    curLine = c.line;
    return invoke(argv);
  }
  async function invoke(argv) {
    const name = argv[0].replace(/^::/, "");
    const p = procs.get(name);
    if (p) return callProc(name, p, argv);
    const f = cmds.get(name);
    if (f) return tclStr(await f(argv));
    if (procs.has("unknown")) return callProc("unknown", procs.get("unknown"), ["unknown", ...argv]);
    throw new TclError(`invalid command name "${argv[0]}"`);
  }
  let depth = 0;
  async function callProc(name, p, argv) {
    const vars = new Map();
    const args = argv.slice(1);
    for (let i = 0; i < p.params.length; i++) {
      const [pn, def] = p.params[i];
      if (pn === "args" && i === p.params.length - 1) { vars.set("args", makeList(args.slice(i))); break; }
      if (i < args.length) vars.set(pn, args[i]);
      else if (def !== undefined) vars.set(pn, def);
      else throw new TclError(`wrong # args: should be "${[name, ...p.params.map(([n, d]) => (d !== undefined ? `?${n}?` : n))].join(" ")}"`);
    }
    if (args.length > p.params.length && p.params.at(-1)?.[0] !== "args") throw new TclError(`wrong # args: should be "${[name, ...p.params.map(([n, d]) => (d !== undefined ? `?${n}?` : n))].join(" ")}"`);
    if (++depth > 1000) { depth = 0; throw new TclError("too many nested evaluations (infinite loop?)"); }
    const saved = frame; frame = { vars, up: saved, level: saved.level + 1, links: new Map() };
    try { return await evalScript(p.body); }
    catch (e) { if (e instanceof Ctl) { if (e.code === RETURN) return e.value; if (e.code === BREAK) throw new TclError('invoked "break" outside of a loop'); if (e.code === CONTINUE) throw new TclError('invoked "continue" outside of a loop'); } throw e; }
    finally { depth--; frame = saved; }
  }

  // expr evaluation; values are numbers (number, bigint, Dbl) or strings
  const val = (v) => (v instanceof Dbl ? v.v : v);
  function toNumber(v, s) {
    if (v instanceof Dbl) return v.v;
    if (typeof v === "number" || typeof v === "bigint") return v;
    if (typeof v === "boolean") return v ? 1 : 0;
    if (isNum(v)) { const n = num(v); return DBL_RE.test(v) && !INT_RE.test(v) ? new Dbl(n).v : n; }
    throw new TclError(`can't use non-numeric string "${v}" as operand of "${s}"`);
  }
  const isDblVal = (v) => v instanceof Dbl || (typeof v === "string" && DBL_RE.test(v) && !INT_RE.test(v));
  function arith(op, a, b) {
    const da = isDblVal(a), db = isDblVal(b);
    let x = toNumber(a, op), y = toNumber(b, op);
    if (!da && !db) {
      x = BigInt(x); y = BigInt(y);
      switch (op) {
        case "+": return norm(x + y); case "-": return norm(x - y); case "*": return norm(x * y);
        case "/": { if (y === 0n) throw new TclError("divide by zero"); let q = x / y; if ((x % y !== 0n) && ((x < 0n) !== (y < 0n))) q -= 1n; return norm(q); }
        case "%": { if (y === 0n) throw new TclError("divide by zero"); let r = x % y; if (r !== 0n && ((r < 0n) !== (y < 0n))) r += y; return norm(r); }
        case "**": { if (y < 0n) return x === 1n ? 1 : x === -1n ? (y % 2n ? -1 : 1) : 0; return norm(x ** y); }
        case "<<": return norm(x << y); case ">>": return norm(x >> y);
        case "&": return norm(x & y); case "|": return norm(x | y); case "^": return norm(x ^ y);
      }
    }
    x = Number(x); y = Number(y);
    switch (op) {
      case "+": return new Dbl(x + y); case "-": return new Dbl(x - y); case "*": return new Dbl(x * y);
      case "/": if (y === 0) throw new TclError("divide by zero"); return new Dbl(x / y);
      case "**": return new Dbl(x ** y);
      case "%": case "<<": case ">>": case "&": case "|": case "^": throw new TclError(`can't use floating-point value as operand of "${op}"`);
    }
  }
  const norm = (b) => (b >= -(2n ** 53n) && b <= 2n ** 53n ? Number(b) : b);
  const truthy = (v) => {
    if (v instanceof Dbl) return v.v !== 0;
    if (typeof v === "number") return v !== 0;
    if (typeof v === "bigint") return v !== 0n;
    const s = String(v).trim().toLowerCase();
    if (/^(1|true|yes|on|t|y)$/.test(s)) return true; if (/^(0|false|no|off|f|n)$/.test(s)) return false;
    if (isNum(s)) return Number(num(s)) !== 0;
    throw new TclError(`expected boolean value but got "${v}"`);
  };
  async function evalExpr(node) {
    switch (node.k) {
      case "lit": return node.str ? node.v : isNum(node.v) ? (DBL_RE.test(node.v) && !INT_RE.test(node.v) ? new Dbl(Number(node.v)) : num(node.v)) : node.v;
      case "var": return getVar(node.v.name, node.v.idx ? await substParts(node.v.idx) : null);
      case "cmd": return evalScript(node.v);
      case "word": return substParts(node.v);
      case "un": {
        const v = await evalExpr(node.e);
        if (node.op === "!") return truthy(v) ? 0 : 1;
        if (node.op === "~") return norm(~BigInt(toNumber(v, "~")));
        if (node.op === "+") { toNumber(v, "+"); return v; }
        return isDblVal(v) ? new Dbl(-toNumber(v, "-")) : norm(-BigInt(toNumber(v, "-")));
      }
      case "and": return truthy(await evalExpr(node.l)) && truthy(await evalExpr(node.r)) ? 1 : 0;
      case "or": return truthy(await evalExpr(node.l)) || truthy(await evalExpr(node.r)) ? 1 : 0;
      case "cond": return truthy(await evalExpr(node.c)) ? evalExpr(node.a) : evalExpr(node.b);
      case "fn": return mathFn(node.name, await Promise.all([]).then(async () => { const a = []; for (const x of node.args) a.push(await evalExpr(x)); return a; }));
      case "bin": {
        const a = await evalExpr(node.l), b = await evalExpr(node.r), op = node.op;
        if (op === "eq" || op === "ne" || op === "lt" || op === "gt" || op === "le" || op === "ge") {
          const x = tclStr(a), y = tclStr(b), c = x < y ? -1 : x > y ? 1 : 0;
          return { eq: c === 0, ne: c !== 0, lt: c < 0, gt: c > 0, le: c <= 0, ge: c >= 0 }[op] ? 1 : 0;
        }
        if (op === "in" || op === "ni") { const has = parseList(tclStr(b)).includes(tclStr(a)); return (op === "in") === has ? 1 : 0; }
        if (["==", "!=", "<", ">", "<=", ">="].includes(op)) {
          let c;
          const na = isNum(tclStr(a)) || typeof a !== "string", nb = isNum(tclStr(b)) || typeof b !== "string";
          if (na && nb) { const x = val(toNumber(a, op)), y = val(toNumber(b, op)); c = x < y ? -1 : x > y ? 1 : x == y ? 0 : NaN; } // eslint-disable-line eqeqeq
          else { const x = tclStr(a), y = tclStr(b); c = x < y ? -1 : x > y ? 1 : 0; }
          return { "==": c === 0, "!=": c !== 0, "<": c < 0, ">": c > 0, "<=": c <= 0, ">=": c >= 0 }[op] ? 1 : 0;
        }
        return arith(op, a, b);
      }
    }
  }
  function mathFn(name, a) {
    const n = (i) => Number(val(toNumber(a[i], name)));
    const D = (x) => new Dbl(x);
    const need = (k) => { if (a.length !== k) throw new TclError(`${a.length < k ? "too few" : "too many"} arguments for math function "${name}"`); };
    switch (name) {
      case "abs": need(1); return isDblVal(a[0]) ? D(Math.abs(n(0))) : norm(((x) => (x < 0n ? -x : x))(BigInt(toNumber(a[0], name))));
      case "int": case "wide": case "entier": need(1); return norm(BigInt(Math.trunc(n(0))));
      case "double": need(1); return D(n(0));
      case "round": need(1); return norm(BigInt(Math.sign(n(0)) * Math.round(Math.abs(n(0)))));
      case "floor": need(1); return D(Math.floor(n(0))); case "ceil": need(1); return D(Math.ceil(n(0)));
      case "sqrt": need(1); return D(Math.sqrt(n(0))); case "exp": need(1); return D(Math.exp(n(0)));
      case "log": need(1); return D(Math.log(n(0))); case "log10": need(1); return D(Math.log10(n(0)));
      case "sin": return D(Math.sin(n(0))); case "cos": return D(Math.cos(n(0))); case "tan": return D(Math.tan(n(0)));
      case "asin": return D(Math.asin(n(0))); case "acos": return D(Math.acos(n(0))); case "atan": return D(Math.atan(n(0)));
      case "sinh": return D(Math.sinh(n(0))); case "cosh": return D(Math.cosh(n(0))); case "tanh": return D(Math.tanh(n(0)));
      case "atan2": need(2); return D(Math.atan2(n(0), n(1))); case "hypot": need(2); return D(Math.hypot(n(0), n(1)));
      case "pow": need(2); return D(n(0) ** n(1)); case "fmod": need(2); return D(n(0) % n(1));
      case "min": case "max": { if (!a.length) throw new TclError(`too few arguments for math function "${name}"`); let best = a[0]; for (const x of a.slice(1)) { const c = Number(val(toNumber(x, name))) - Number(val(toNumber(best, name))); if (name === "min" ? c < 0 : c > 0) best = x; } return best; }
      case "rand": return D(rng());
      case "srand": rng = mulberry(n(0) | 0); return D(rng());
      case "bool": return truthy(a[0]) ? 1 : 0;
      case "isqrt": return norm(BigInt(Math.floor(Math.sqrt(n(0)))));
    }
    throw new TclError(`invalid command name "tcl::mathfunc::${name}"`);
  }
  let rng = mulberry(Date.now() & 0xffff);
  function mulberry(s) { return () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  async function expr(s) { return evalExpr(parseExpr(s)); }
  const exprStr = async (s) => tclStr(await expr(s));

  const wrong = (usage) => { throw new TclError(`wrong # args: should be "${usage}"`); };
  const def = (name, f) => cmds.set(name, f);
  const loopBody = async (body) => { try { await evalScript(body); return 0; } catch (e) { if (e instanceof Ctl && e.code === BREAK) return 1; if (e instanceof Ctl && e.code === CONTINUE) return 0; throw e; } };

  /* ---- core ---- */
  def("set", (a) => { if (a.length === 2) return getVar(a[1]); if (a.length === 3) return setVar(a[1], a[2]); wrong("set varName ?newValue?"); });
  def("unset", (a) => { for (const n of a.slice(1)) { if (n === "-nocomplain" || n === "--") continue; unsetVar(n); } return ""; });
  def("puts", (a) => {
    let args = a.slice(1), nl = true;
    if (args[0] === "-nonewline") { nl = false; args = args.slice(1); }
    if (args.length === 2) { const ch = args[0]; if (ch === "stderr") { flush(); io.err(args[1] + (nl ? "\n" : "")); return ""; } if (ch !== "stdout") throw new TclError(`can not find channel named "${ch}"`); args = args.slice(1); }
    if (args.length !== 1) wrong("puts ?-nonewline? ?channelId? string");
    write(args[0] + (nl ? "\n" : "")); return "";
  });
  def("flush", () => { flush(); return ""; });
  def("expr", (a) => exprStr(a.slice(1).join(" ")));
  def("incr", (a) => { const cur = varExists(a[1]) ? getVar(a[1]) : "0"; return setVar(a[1], tclStr(arith("+", num(cur, "integer"), a.length > 2 ? num(a[2], "integer") : 1))); });
  def("append", (a) => { let v = varExists(a[1]) ? getVar(a[1]) : ""; for (const x of a.slice(2)) v += x; return setVar(a[1], v); });
  def("if", async (a) => {
    let i = 1;
    for (;;) {
      const cond = a[i++]; if (cond === undefined) wrong("if expr ?then? body ?elseif expr body ...? ?else body?");
      if (a[i] === "then") i++;
      const body = a[i++];
      if (truthy(await expr(cond))) return evalScript(body);
      if (i >= a.length) return "";
      if (a[i] === "elseif") { i++; continue; }
      if (a[i] === "else") i++;
      return evalScript(a[i]);
    }
  });
  def("while", async (a) => { if (a.length !== 3) wrong("while test command"); while (truthy(await expr(a[1]))) if (await loopBody(a[2])) break; return ""; });
  def("for", async (a) => { if (a.length !== 5) wrong("for start test next command"); await evalScript(a[1]); while (truthy(await expr(a[2]))) { if (await loopBody(a[4])) break; await evalScript(a[3]); } return ""; });
  async function foreachImpl(a, collect) {
    if (a.length < 4 || a.length % 2) wrong(`${a[0]} varList list ?varList list ...? command`);
    const pairs = []; for (let i = 1; i < a.length - 1; i += 2) pairs.push([parseList(a[i]), parseList(a[i + 1])]);
    const n = Math.max(...pairs.map(([v, l]) => Math.ceil(l.length / v.length)));
    const res = [];
    for (let k = 0; k < n; k++) {
      for (const [vars, list] of pairs) vars.forEach((v, j) => setVar(v, list[k * vars.length + j] ?? ""));
      try { const r = await evalScript(a[a.length - 1]); if (collect) res.push(r); }
      catch (e) { if (e instanceof Ctl && e.code === BREAK) break; if (e instanceof Ctl && e.code === CONTINUE) continue; throw e; }
    }
    return collect ? makeList(res) : "";
  }
  def("foreach", (a) => foreachImpl(a, false));
  def("lmap", (a) => foreachImpl(a, true));
  def("break", () => { throw new Ctl(BREAK); });
  def("continue", () => { throw new Ctl(CONTINUE); });
  def("return", (a) => {
    let i = 1, code = RETURN;
    while (i < a.length - 1 && a[i].startsWith("-")) { if (a[i] === "-code") { const c = a[i + 1]; code = { ok: RETURN, error: "error", return: RETURN, break: BREAK, continue: CONTINUE }[c] ?? (Number(c) === 0 ? RETURN : Number(c) === 1 ? "error" : Number(c)); } i += 2; }
    if (code === "error") throw new TclError(a[i] ?? "");
    throw new Ctl(code, a[i] ?? "");
  });
  def("proc", (a) => {
    if (a.length !== 4) wrong("proc name args body");
    const params = parseList(a[2]).map((p) => { const l = parseList(p); return [l[0], l.length > 1 ? l[1] : undefined]; });
    procs.set(a[1].replace(/^::/, ""), { params, body: a[3] }); return "";
  });
  def("apply", async (a) => { const l = parseList(a[1]); const params = parseList(l[0]).map((p) => { const x = parseList(p); return [x[0], x.length > 1 ? x[1] : undefined]; }); return callProc("apply", { params, body: l[1] }, ["apply", ...a.slice(2)]); });
  def("rename", (a) => { const from = a[1].replace(/^::/, ""), to = a[2].replace(/^::/, ""); const p = procs.get(from), c = cmds.get(from); if (!p && !c) throw new TclError(`can't rename "${a[1]}": command doesn't exist`); procs.delete(from); cmds.delete(from); if (to) { if (p) procs.set(to, p); else cmds.set(to, c); } return ""; });
  def("global", (a) => { for (const n of a.slice(1)) { const nm = n.replace(/^::/, ""); if (frame.level) frame.links.set(nm, { frame: rootFrame, name: nm }); } return ""; });
  def("variable", (a) => { for (let i = 1; i < a.length; i += 2) { const nm = a[i].replace(/^::/, ""); if (frame.level) frame.links.set(nm, { frame: rootFrame, name: nm }); if (i + 1 < a.length) rootFrame.vars.set(nm, a[i + 1]); } return ""; });
  const levelFrame = (spec, dflt = 1) => {
    let target;
    if (spec != null && /^#\d+$/.test(spec)) { const lv = +spec.slice(1); target = frame; while (target && target.level > lv) target = target.up; }
    else { const n = spec != null && /^\d+$/.test(spec) ? +spec : dflt; target = frame; for (let i = 0; i < n && target.up; i++) target = target.up; }
    return target || rootFrame;
  };
  def("upvar", (a) => {
    let i = 1, f = levelFrame(null);
    if (/^#?\d+$/.test(a[1]) && a.length % 2 === 0) { f = levelFrame(a[1]); i = 2; }
    for (; i + 1 < a.length; i += 2) frame.links.set(a[i + 1], { frame: f, name: a[i] });
    return "";
  });
  def("uplevel", async (a) => {
    let i = 1, f = levelFrame(null);
    if (a.length > 2 && /^#?\d+$/.test(a[1])) { f = levelFrame(a[1]); i = 2; }
    const saved = frame; frame = f;
    try { return await evalScript(a.slice(i).join(" ")); } finally { frame = saved; }
  });
  def("eval", (a) => evalScript(a.length === 2 ? a[1] : a.slice(1).join(" ")));
  def("subst", async (a) => { const s = a.at(-1); const p = new ScriptParser(s); return substParts(p.parts(() => false)); });
  def("catch", async (a) => {
    try { const r = await evalScript(a[1]); if (a[2]) setVar(a[2], r); return 0; }
    catch (e) {
      if (e instanceof Ctl) { if (a[2]) setVar(a[2], e.value); return e.code; }
      if (e instanceof TclError) { if (a[2]) setVar(a[2], e.message); if (a[3]) setVar(a[3], makeList(["-code", "1", "-errorinfo", e.message, "-errorcode", e.errorcode || "NONE"])); return 1; }
      throw e;
    }
  });
  def("error", (a) => { const e = new TclError(a[1] ?? ""); if (a[3]) e.errorcode = a[3]; throw e; });
  def("throw", (a) => { const e = new TclError(a[2] ?? ""); e.errorcode = a[1]; throw e; });
  def("try", async (a) => {
    const body = a[1]; const handlers = []; let fin = null;
    for (let i = 2; i < a.length;) {
      if (a[i] === "on") { handlers.push({ kind: "on", code: a[i + 1], vars: parseList(a[i + 2]), body: a[i + 3] }); i += 4; }
      else if (a[i] === "trap") { handlers.push({ kind: "trap", pattern: parseList(a[i + 1]), vars: parseList(a[i + 2]), body: a[i + 3] }); i += 4; }
      else if (a[i] === "finally") { fin = a[i + 1]; i += 2; }
      else throw new TclError(`bad handler "${a[i]}": must be "on", "trap", or "finally"`);
    }
    let result, pending = null;
    try {
      try { result = await evalScript(body); }
      catch (e) {
        const isErr = e instanceof TclError, isCtl = e instanceof Ctl;
        if (!isErr && !isCtl) throw e;
        const code = isErr ? 1 : e.code, msg = isErr ? e.message : e.value;
        const h = handlers.find((h) => (h.kind === "on" && ({ ok: 0, error: 1, return: 2, break: 3, continue: 4 }[h.code] ?? Number(h.code)) === code) || (h.kind === "trap" && isErr && parseList(e.errorcode || "NONE").slice(0, h.pattern.length).join(" ") === h.pattern.join(" ")));
        if (!h) throw e;
        if (h.vars[0]) setVar(h.vars[0], msg);
        if (h.vars[1]) setVar(h.vars[1], makeList(["-code", String(code), "-errorcode", (isErr && e.errorcode) || "NONE"]));
        result = await evalScript(h.body);
      }
    } catch (e) { pending = e; }
    if (fin) await evalScript(fin);
    if (pending) throw pending;
    return result;
  });
  def("switch", async (a) => {
    let i = 1, mode = "exact", nocase = false;
    while (a[i]?.startsWith("-")) { const o = a[i++]; if (o === "--") break; if (o === "-glob") mode = "glob"; else if (o === "-regexp") mode = "regexp"; else if (o === "-exact") mode = "exact"; else if (o === "-nocase") nocase = true; }
    const str = a[i++];
    let pairs = a.slice(i);
    if (pairs.length === 1) pairs = parseList(pairs[0]);
    if (pairs.length % 2) throw new TclError("extra switch pattern with no body");
    for (let k = 0; k < pairs.length; k += 2) {
      const pat = pairs[k];
      const hit = pat === "default" && k === pairs.length - 2 ? true : mode === "exact" ? (nocase ? pat.toLowerCase() === str.toLowerCase() : pat === str) : mode === "glob" ? globMatch(pat, str, nocase) : new RegExp(pat, nocase ? "i" : "").test(str);
      if (hit) { let b = k + 1; while (pairs[b] === "-" && b < pairs.length) b += 2; return pairs[b] === undefined ? "" : evalScript(pairs[b]); }
    }
    return "";
  });
  def("exit", (a) => { throw Object.assign(new Ctl("exit"), { exitCode: a[1] ? Number(a[1]) : 0 }); });
  def("after", async (a) => { const ms = Number(a[1]); if (isNaN(ms)) throw new TclError("after: only \"after ms\" is supported"); flush(); await new Promise((r) => setTimeout(r, Math.min(ms, 3000))); return ""; });
  def("time", async (a) => { const n = a[2] ? Number(a[2]) : 1; const t0 = performance.now(); for (let i = 0; i < n; i++) await evalScript(a[1]); return `${Math.round(((performance.now() - t0) * 1000) / n)} microseconds per iteration`; });
  def("gets", async (a) => {
    if (a[1] !== "stdin") throw new TclError(`can not find channel named "${a[1]}"`);
    flush();
    let line = null;
    if (!stdinEof) { line = await io.input(""); if (line == null) stdinEof = true; }
    if (a.length > 2) { setVar(a[2], line ?? ""); return line == null ? -1 : line.length; }
    return line ?? "";
  });
  def("eof", () => (stdinEof ? 1 : 0));
  def("fconfigure", () => ""); def("package", (a) => (a[1] === "require" ? (a[2] === "Tcl" ? "8.6" : (() => { throw new TclError(`can't find package ${a[2]}`); })()) : ""));
  def("namespace", async (a) => { if (a[1] === "eval") return evalScript(a.slice(3).join(" ")); if (a[1] === "current") return "::"; if (a[1] === "import" || a[1] === "export" || a[1] === "path" || a[1] === "ensemble") return ""; throw new TclError(`namespace ${a[1]} is not supported`); });
  def("source", (a) => { const f = files[a[1]] ?? files[a[1].replace(/^\.\//, "")]; if (f == null) throw new TclError(`couldn't read file "${a[1]}": no such file or directory`); return evalScript(f); });
  def("clock", (a) => {
    const sub = a[1];
    if (sub === "seconds") return Math.floor(Date.now() / 1000);
    if (sub === "milliseconds") return Date.now();
    if (sub === "microseconds") return Math.floor(performance.timeOrigin * 1000 + performance.now() * 1000);
    if (sub === "clicks") return Math.floor(performance.now() * 1000);
    if (sub === "format") { const t = new Date(Number(a[2]) * 1000); const fi = a.indexOf("-format"); return strftime(fi > 0 ? a[fi + 1] : "%a %b %d %H:%M:%S %Z %Y", t); }
    throw new TclError(`clock ${sub} is not supported`);
  });
  def("info", (a) => {
    const sub = a[1];
    if (sub === "exists") return varExists(a[2]) ? 1 : 0;
    if (sub === "procs") return makeList([...procs.keys()].filter((n) => !a[2] || globMatch(a[2], n)));
    if (sub === "commands") return makeList([...procs.keys(), ...cmds.keys()].filter((n) => !a[2] || globMatch(a[2], n)));
    if (sub === "vars" || sub === "locals" || sub === "globals") return makeList([...(sub === "globals" ? rootFrame : frame).vars.keys(), ...(sub === "vars" ? frame.links.keys() : [])].filter((n) => !a[2] || globMatch(a[2], n)));
    if (sub === "level") return frame.level;
    if (sub === "body") { const p = procs.get(a[2]); if (!p) throw new TclError(`"${a[2]}" isn't a procedure`); return p.body; }
    if (sub === "args") { const p = procs.get(a[2]); if (!p) throw new TclError(`"${a[2]}" isn't a procedure`); return makeList(p.params.map((x) => x[0])); }
    if (sub === "patchlevel") return "8.6.14"; if (sub === "tclversion") return "8.6";
    if (sub === "script") return entry;
    if (sub === "complete") { try { parseScript(a[2]); return 1; } catch (_) { return 0; } }
    throw new TclError(`info ${sub} is not supported`);
  });

  /* ---- lists ---- */
  const idxOf = (s, len) => {
    s = String(s).trim();
    if (s === "end") return len - 1;
    let m = /^end([+-]\d+)$/.exec(s); if (m) return len - 1 + Number(m[1]);
    m = /^(-?\d+)([+-]\d+)$/.exec(s); if (m) return Number(m[1]) + Number(m[2]);
    if (/^-?\d+$/.test(s)) return Number(s);
    throw new TclError(`bad index "${s}": must be integer?[+-]integer? or end?[+-]integer?`);
  };
  def("list", (a) => makeList(a.slice(1)));
  def("llength", (a) => parseList(a[1]).length);
  def("lindex", (a) => { let v = a[1]; const idx = a.length === 3 ? parseList(a[2]) : a.slice(2); if (a.length === 2) return v; for (const ix of idx) { const l = parseList(v); const k = idxOf(ix, l.length); v = k >= 0 && k < l.length ? l[k] : ""; } return v; });
  def("lrange", (a) => { const l = parseList(a[1]); const f = Math.max(0, idxOf(a[2], l.length)), t = idxOf(a[3], l.length); return makeList(l.slice(f, t + 1)); });
  def("lappend", (a) => { const cur = varExists(a[1]) ? getVar(a[1]) : ""; const l = parseList(cur); l.push(...a.slice(2)); return setVar(a[1], makeList(l)); });
  def("linsert", (a) => { const l = parseList(a[1]); let k = idxOf(a[2], l.length + (a[2].startsWith("end") ? 1 : 0)); k = Math.max(0, Math.min(l.length, k)); l.splice(k, 0, ...a.slice(3)); return makeList(l); });
  def("lreplace", (a) => { const l = parseList(a[1]); let f = Math.max(0, idxOf(a[2], l.length)), t = idxOf(a[3], l.length); l.splice(f, Math.max(0, t - f + 1), ...a.slice(4)); return makeList(l); });
  def("lset", (a) => {
    const idx = a.length === 4 ? parseList(a[2]) : a.slice(2, -1);
    const set = (lst, path, v) => { if (!path.length) return v; const l = parseList(lst); const k = idxOf(path[0], l.length); if (k < 0 || k > l.length) throw new TclError("list index out of range"); l[k] = set(l[k] ?? "", path.slice(1), v); return makeList(l); };
    return setVar(a[1], set(getVar(a[1]), idx, a.at(-1)));
  });
  def("lreverse", (a) => makeList(parseList(a[1]).reverse()));
  def("lrepeat", (a) => { const out = []; for (let i = 0; i < Number(a[1]); i++) out.push(...a.slice(2)); return makeList(out); });
  def("lassign", (a) => { const l = parseList(a[1]); a.slice(2).forEach((v, i) => setVar(v, l[i] ?? "")); return makeList(l.slice(a.length - 2)); });
  def("concat", (a) => a.slice(1).map((x) => x.trim()).filter(Boolean).join(" "));
  def("join", (a) => parseList(a[1]).join(a.length > 2 ? a[2] : " "));
  def("split", (a) => { const s = a[1], chars = a.length > 2 ? a[2] : " \t\n\r"; if (chars === "") return makeList([...s]); const out = []; let cur = ""; for (const c of s) { if (chars.includes(c)) { out.push(cur); cur = ""; } else cur += c; } out.push(cur); return makeList(out); });
  def("lsearch", (a) => {
    let i = 1, mode = "glob", all = false, inline = false, nocase = false, not = false;
    while (a[i]?.startsWith("-") && i < a.length - 2) { const o = a[i++]; if (o === "-exact") mode = "exact"; else if (o === "-glob") mode = "glob"; else if (o === "-regexp") mode = "regexp"; else if (o === "-all") all = true; else if (o === "-inline") inline = true; else if (o === "-nocase") nocase = true; else if (o === "-not") not = true; }
    const l = parseList(a[i]), pat = a[i + 1];
    const hit = (e) => (mode === "exact" ? (nocase ? e.toLowerCase() === pat.toLowerCase() : e === pat) : mode === "glob" ? globMatch(pat, e, nocase) : new RegExp(pat, nocase ? "i" : "").test(e)) !== not;
    if (all) { const r = []; l.forEach((e, k) => hit(e) && r.push(inline ? e : String(k))); return makeList(r); }
    const k = l.findIndex(hit); return inline ? (k < 0 ? "" : l[k]) : k;
  });
  def("lsort", async (a) => {
    let i = 1, mode = "ascii", dec = false, uniq = false, cmd = null, index = null, nocase = false;
    while (i < a.length - 1) { const o = a[i++]; if (o === "-integer") mode = "int"; else if (o === "-real") mode = "real"; else if (o === "-dictionary") mode = "dict"; else if (o === "-ascii") mode = "ascii"; else if (o === "-decreasing") dec = true; else if (o === "-increasing") dec = false; else if (o === "-unique") uniq = true; else if (o === "-nocase") nocase = true; else if (o === "-command") cmd = a[i++]; else if (o === "-index") index = a[i++]; }
    let l = parseList(a.at(-1));
    const keyOf = (e) => (index != null ? (() => { const x = parseList(e); return x[idxOf(index, x.length)] ?? ""; })() : e);
    const cmpf = (x, y) => {
      x = keyOf(x); y = keyOf(y);
      if (mode === "int" || mode === "real") { const p = Number(num(x)), q = Number(num(y)); return p - q; }
      if (mode === "dict") return x.localeCompare(y, undefined, { numeric: true, sensitivity: "base" }) || (x < y ? -1 : x > y ? 1 : 0);
      if (nocase) { x = x.toLowerCase(); y = y.toLowerCase(); }
      return x < y ? -1 : x > y ? 1 : 0;
    };
    if (cmd) {
      // merge sort with an async comparator
      const msort = async (arr) => { if (arr.length < 2) return arr; const m = arr.length >> 1; const L = await msort(arr.slice(0, m)), R = await msort(arr.slice(m)); const o = []; while (L.length && R.length) { const c = Number(await invoke([...parseList(cmd), keyOf(L[0]), keyOf(R[0])])); o.push((dec ? -c : c) <= 0 ? L.shift() : R.shift()); } return o.concat(L, R); };
      l = await msort(l);
    } else l.sort((x, y) => (dec ? -cmpf(x, y) : cmpf(x, y)));
    if (uniq) l = l.filter((e, k) => k === 0 || cmpf(e, l[k - 1]) !== 0);
    return makeList(l);
  });

  /* ---- strings ---- */
  def("string", (a) => {
    const sub = a[1], s = a[2] ?? "";
    switch (sub) {
      case "length": return [...s].length;
      case "index": { const c = [...s]; const k = idxOf(a[3], c.length); return c[k] ?? ""; }
      case "range": { const c = [...s]; const f = Math.max(0, idxOf(a[3], c.length)), t = idxOf(a[4], c.length); return c.slice(f, t + 1).join(""); }
      case "toupper": return s.toUpperCase(); case "tolower": return s.toLowerCase();
      case "totitle": return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
      case "trim": return trimChars(s, a[3], true, true); case "trimleft": return trimChars(s, a[3], true, false); case "trimright": return trimChars(s, a[3], false, true);
      case "repeat": return s.repeat(Math.max(0, Number(a[3])));
      case "reverse": return [...s].reverse().join("");
      case "first": { const st = a[4] ? idxOf(a[4], a[3].length) : 0; return a[3].indexOf(s, Math.max(0, st)); }
      case "last": return a[3].lastIndexOf(s, a[4] ? idxOf(a[4], a[3].length) : Infinity);
      case "equal": { const opts = a.slice(2, -2); const x = a.at(-2), y = a.at(-1); const nc = opts.includes("-nocase"); return (nc ? x.toLowerCase() === y.toLowerCase() : x === y) ? 1 : 0; }
      case "compare": { const opts = a.slice(2, -2); let x = a.at(-2), y = a.at(-1); if (opts.includes("-nocase")) { x = x.toLowerCase(); y = y.toLowerCase(); } return x < y ? -1 : x > y ? 1 : 0; }
      case "match": { const nc = a[2] === "-nocase"; const pat = nc ? a[3] : a[2], str = nc ? a[4] : a[3]; return globMatch(pat, str, nc) ? 1 : 0; }
      case "map": { const nc = a[2] === "-nocase"; const m = parseList(nc ? a[3] : a[2]); let str = nc ? a[4] : a[3]; let res = ""; outer: for (let i = 0; i < str.length;) { for (let k = 0; k < m.length; k += 2) { const key = m[k]; if (key && (nc ? str.slice(i, i + key.length).toLowerCase() === key.toLowerCase() : str.startsWith(key, i))) { res += m[k + 1] ?? ""; i += key.length; continue outer; } } res += str[i++]; } return res; }
      case "replace": { const c = [...s]; const f = Math.max(0, idxOf(a[3], c.length)), t = idxOf(a[4], c.length); if (t < f) return s; c.splice(f, t - f + 1, a[5] ?? ""); return c.join(""); }
      case "cat": return a.slice(2).join("");
      case "is": {
        let i = 2; const cls = a[i++]; let strict = false; while (a[i]?.startsWith("-") && i < a.length - 1) { if (a[i] === "-strict") strict = true; i++; }
        const v = a[i] ?? "";
        if (v === "" && !strict && cls !== "true" && cls !== "false") return 1;
        const R = { integer: () => INT_RE.test(v), entier: () => INT_RE.test(v), wideinteger: () => INT_RE.test(v), double: () => isNum(v), boolean: () => /^(0|1|true|false|yes|no|on|off)$/i.test(v), true: () => /^(1|true|yes|on)$/i.test(v), false: () => /^(0|false|no|off)$/i.test(v), alpha: () => /^[\p{L}]+$/u.test(v), digit: () => /^\d+$/.test(v), alnum: () => /^[\p{L}\d]+$/u.test(v), space: () => /^\s+$/.test(v), upper: () => /^[\p{Lu}]+$/u.test(v), lower: () => /^[\p{Ll}]+$/u.test(v), punct: () => /^[\p{P}\p{S}]+$/u.test(v), xdigit: () => /^[0-9a-f]+$/i.test(v), wordchar: () => /^\w+$/.test(v), list: () => { try { parseList(v); return true; } catch (_) { return false; } }, ascii: () => /^[\x00-\x7f]*$/.test(v), print: () => /^[^\x00-\x1f\x7f]+$/.test(v), control: () => /^[\x00-\x1f\x7f]+$/.test(v), graph: () => /^[^\s\x00-\x1f\x7f]+$/.test(v) }[cls];
        if (!R) throw new TclError(`bad class "${cls}"`);
        return R() ? 1 : 0;
      }
      case "bytelength": return new TextEncoder().encode(s).length;
      case "wordstart": { let k = Number(a[3]); while (k > 0 && /\w/.test(s[k - 1])) k--; return k; }
      case "wordend": { let k = Number(a[3]); while (k < s.length && /\w/.test(s[k])) k++; return k; }
    }
    throw new TclError(`unknown or ambiguous subcommand "${sub}": must be cat, compare, equal, first, index, is, last, length, map, match, range, repeat, replace, reverse, tolower, totitle, toupper, trim, trimleft, or trimright`);
  });
  def("format", (a) => tclFormat(a[1], a.slice(2)));
  def("scan", (a) => {
    const s = a[1], fmt = a[2]; const vals = []; let i = 0;
    for (let k = 0; k < fmt.length; k++) {
      const c = fmt[k];
      if (/\s/.test(c)) { while (/\s/.test(s[i])) i++; continue; }
      if (c !== "%") { if (s[i] !== c) break; i++; continue; }
      const m = /^%(\d*)([dsfcxeg])/.exec(fmt.slice(k)); if (!m) break; k += m[0].length - 1;
      if (m[2] !== "c") while (/\s/.test(s[i])) i++;
      const rest = s.slice(i), w = m[1] ? +m[1] : Infinity;
      let mm;
      if (m[2] === "d") mm = /^[+-]?\d+/.exec(rest); else if (m[2] === "x") mm = /^[0-9a-fA-F]+/.exec(rest); else if (m[2] === "s") mm = /^\S+/.exec(rest); else if (m[2] === "c") mm = /^[\s\S]/.exec(rest); else mm = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(rest);
      if (!mm) break;
      let t = mm[0].slice(0, w); i += t.length;
      vals.push(m[2] === "x" ? String(parseInt(t, 16)) : m[2] === "c" ? String(t.codePointAt(0)) : m[2] === "d" ? String(Number(t)) : t);
    }
    if (a.length > 3) { a.slice(3).forEach((v, k) => { if (k < vals.length) setVar(v, vals[k]); }); return vals.length; }
    return makeList(vals);
  });
  def("regexp", (a) => {
    let i = 1, nocase = false, all = false, inline = false, indices = false;
    while (a[i]?.startsWith("-")) { const o = a[i++]; if (o === "--") break; if (o === "-nocase") nocase = true; else if (o === "-all") all = true; else if (o === "-inline") inline = true; else if (o === "-indices") indices = true; }
    const re = tclRegex(a[i], (nocase ? "i" : "") + (all ? "g" : "")), s = a[i + 1], vars = a.slice(i + 2);
    if (all) {
      const ms = [...s.matchAll(re)];
      if (inline) return makeList(ms.flatMap((m) => [...m].map((g) => g ?? "")));
      if (vars.length && ms.length) { const m = ms.at(-1); vars.forEach((v, k) => setVar(v, m[k] ?? "")); }
      return ms.length;
    }
    const m = re.exec(s);
    if (inline) return m ? makeList([...m].map((g) => g ?? "")) : "";
    if (!m) return 0;
    vars.forEach((v, k) => setVar(v, indices ? makeList([String(m.index + (k ? m[0].indexOf(m[k] ?? "") : 0)), String(m.index + (k ? m[0].indexOf(m[k] ?? "") : 0) + (m[k] ?? "").length - 1)]) : m[k] ?? ""));
    return 1;
  });
  def("regsub", (a) => {
    let i = 1, nocase = false, all = false;
    while (a[i]?.startsWith("-")) { const o = a[i++]; if (o === "--") break; if (o === "-nocase") nocase = true; else if (o === "-all") all = true; }
    const re = tclRegex(a[i], (nocase ? "i" : "") + (all ? "g" : "")), s = a[i + 1], sub = a[i + 2];
    let n = 0;
    const r = s.replace(re, (...m) => { n++; return sub.replace(/\\(\d)|&|\\&|\\\\/g, (x, d) => (x === "&" ? m[0] : x === "\\&" ? "&" : x === "\\\\" ? "\\" : m[+d] ?? "")); });
    if (a[i + 3] !== undefined) { setVar(a[i + 3], r); return n; }
    return r;
  });

  /* ---- arrays and dicts ---- */
  def("array", (a) => {
    const sub = a[1], name = a[2];
    const [f, n] = resolveLink(frame, name);
    let arr = f.vars.get(n);
    switch (sub) {
      case "exists": return arr instanceof Map ? 1 : 0;
      case "set": { if (arr === undefined) { arr = new Map(); f.vars.set(n, arr); } if (!(arr instanceof Map)) throw new TclError(`can't array set "${name}": variable isn't array`); const l = parseList(a[3]); for (let k = 0; k < l.length; k += 2) arr.set(l[k], l[k + 1] ?? ""); return ""; }
      case "get": { if (!(arr instanceof Map)) return ""; return makeList([...arr].filter(([k]) => !a[3] || globMatch(a[3], k)).flat()); }
      case "names": { if (!(arr instanceof Map)) return ""; return makeList([...arr.keys()].filter((k) => !a[3] || globMatch(a[3], k))); }
      case "size": return arr instanceof Map ? arr.size : 0;
      case "unset": { if (!(arr instanceof Map)) return ""; if (a[3]) { for (const k of [...arr.keys()]) if (globMatch(a[3], k)) arr.delete(k); } else f.vars.delete(n); return ""; }
    }
    throw new TclError(`unknown or ambiguous subcommand "${sub}": must be exists, get, names, set, size, or unset`);
  });
  const dictOf = (s) => { const l = parseList(s); if (l.length % 2) throw new TclError("missing value to go with key"); const m = new Map(); for (let i = 0; i < l.length; i += 2) m.set(l[i], l[i + 1]); return m; };
  const dictStr = (m) => makeList([...m].flat());
  def("dict", async (a) => {
    const sub = a[1];
    switch (sub) {
      case "create": { const m = new Map(); for (let i = 2; i < a.length; i += 2) m.set(a[i], a[i + 1] ?? ""); return dictStr(m); }
      case "get": { let v = a[2]; if (a.length === 3) return dictStr(dictOf(v)); for (const k of a.slice(3)) { const m = dictOf(v); if (!m.has(k)) throw new TclError(`key "${k}" not known in dictionary`); v = m.get(k); } return v; }
      case "getdef": case "getwithdefault": { let v = a[2]; const keys = a.slice(3, -1); for (const k of keys) { const m = dictOf(v); if (!m.has(k)) return a.at(-1); v = m.get(k); } return v; }
      case "exists": { let v = a[2]; for (const k of a.slice(3)) { let m; try { m = dictOf(v); } catch (_) { return 0; } if (!m.has(k)) return 0; v = m.get(k); } return 1; }
      case "set": { const keys = a.slice(3, -1), value = a.at(-1); const put = (d, ks) => { const m = dictOf(d); if (ks.length === 1) m.set(ks[0], value); else m.set(ks[0], put(m.get(ks[0]) ?? "", ks.slice(1))); return dictStr(m); }; return setVar(a[2], put(varExists(a[2]) ? getVar(a[2]) : "", keys)); }
      case "unset": { const keys = a.slice(3); const del = (d, ks) => { const m = dictOf(d); if (ks.length === 1) m.delete(ks[0]); else if (m.has(ks[0])) m.set(ks[0], del(m.get(ks[0]), ks.slice(1))); return dictStr(m); }; return setVar(a[2], del(varExists(a[2]) ? getVar(a[2]) : "", keys)); }
      case "keys": return makeList([...dictOf(a[2]).keys()].filter((k) => !a[3] || globMatch(a[3], k)));
      case "values": return makeList([...dictOf(a[2]).values()].filter((k) => !a[3] || globMatch(a[3], k)));
      case "size": return dictOf(a[2]).size;
      case "incr": { const m = dictOf(varExists(a[2]) ? getVar(a[2]) : ""); m.set(a[3], tclStr(arith("+", num(m.get(a[3]) ?? "0"), a[4] ? num(a[4]) : 1))); return setVar(a[2], dictStr(m)); }
      case "append": { const m = dictOf(varExists(a[2]) ? getVar(a[2]) : ""); m.set(a[3], (m.get(a[3]) ?? "") + a.slice(4).join("")); return setVar(a[2], dictStr(m)); }
      case "lappend": { const m = dictOf(varExists(a[2]) ? getVar(a[2]) : ""); m.set(a[3], makeList([...parseList(m.get(a[3]) ?? ""), ...a.slice(4)])); return setVar(a[2], dictStr(m)); }
      case "merge": { const m = new Map(); for (const d of a.slice(2)) for (const [k, v] of dictOf(d)) m.set(k, v); return dictStr(m); }
      case "remove": { const m = dictOf(a[2]); for (const k of a.slice(3)) m.delete(k); return dictStr(m); }
      case "replace": { const m = dictOf(a[2]); for (let i = 3; i < a.length; i += 2) m.set(a[i], a[i + 1] ?? ""); return dictStr(m); }
      case "for": { const [kv, vv] = parseList(a[2]); for (const [k, v] of dictOf(a[3])) { setVar(kv, k); setVar(vv, v); if (await loopBody(a[4])) break; } return ""; }
      case "map": { const [kv, vv] = parseList(a[2]); const r = new Map(); for (const [k, v] of dictOf(a[3])) { setVar(kv, k); setVar(vv, v); r.set(k, await evalScript(a[4])); } return dictStr(r); }
      case "filter": { const m = dictOf(a[2]); if (a[3] === "key") return dictStr(new Map([...m].filter(([k]) => a.slice(4).some((p) => globMatch(p, k))))); if (a[3] === "value") return dictStr(new Map([...m].filter(([, v]) => a.slice(4).some((p) => globMatch(p, v))))); throw new TclError("dict filter: only key and value filters are supported"); }
      case "with": throw new TclError("dict with is not supported");
    }
    throw new TclError(`unknown or ambiguous subcommand "${sub}"`);
  });

  const rootFrame = frame;
  let code = 0;
  try {
    await evalScript(files[entry] ?? "");
  } catch (e) {
    flush();
    if (e instanceof Ctl && e.code === "exit") { code = e.exitCode; }
    else if (e instanceof Ctl) { if (e.code === BREAK || e.code === CONTINUE) { io.err(`invoked "${e.code === BREAK ? "break" : "continue"}" outside of a loop\n`); code = 1; } }
    else if (e instanceof TclError) { io.err(`${e.message}\n    (line ${curLine})\n`); code = 1; }
    else if (e instanceof RangeError) { io.err("too many nested evaluations (infinite loop?)\n"); code = 1; }
    else throw e;
  }
  flush();
  return code;
}

function trimChars(s, chars, left, right) {
  const set = chars == null ? null : new Set(chars);
  const is = (c) => (set ? set.has(c) : /\s/.test(c));
  let a = 0, b = s.length;
  if (left) while (a < b && is(s[a])) a++;
  if (right) while (b > a && is(s[b - 1])) b--;
  return s.slice(a, b);
}
export function globMatch(pat, s, nocase) {
  let re = "^";
  for (let i = 0; i < pat.length; i++) {
    const c = pat[i];
    if (c === "*") re += "[\\s\\S]*"; else if (c === "?") re += "[\\s\\S]";
    else if (c === "[") { const e = pat.indexOf("]", i + 1); if (e < 0) { re += "\\["; continue; } re += "[" + pat.slice(i + 1, e).replace(/\\/g, "\\\\") + "]"; i = e; }
    else if (c === "\\" && i + 1 < pat.length) re += "\\" + pat[++i].replace(/[a-zA-Z0-9]/, (x) => x).replace(/^([a-zA-Z0-9])$/, "$1");
    else re += c.replace(/[.+^${}()|\\/]/g, "\\$&");
  }
  return new RegExp(re + "$", nocase ? "i" : "").test(s);
}
function tclRegex(src, flags) {
  let js = src.replace(/\[\[:(\w+):\]\]/g, (m, n) => ({ alpha: "[A-Za-z]", digit: "\\d", alnum: "[A-Za-z0-9]", space: "\\s", upper: "[A-Z]", lower: "[a-z]", punct: "[!-\\/:-@\\[-`{-~]", xdigit: "[0-9A-Fa-f]" }[n] ?? m))
    .replace(/\[:(\w+):\]/g, (m, n) => ({ alpha: "A-Za-z", digit: "0-9", alnum: "A-Za-z0-9", space: "\\s", upper: "A-Z", lower: "a-z" }[n] ?? m))
    .replace(/\\m/g, "\\b(?=\\w)").replace(/\\M/g, "\\b(?<=\\w)").replace(/\\y/g, "\\b");
  let f = flags;
  if (js.startsWith("(?i)")) { js = js.slice(4); f += "i"; }
  try { return new RegExp(js, f); } catch (e) { throw new TclError(`couldn't compile regular expression pattern: ${e.message}`); }
}
export function tclFormat(fmt, args) {
  let out = "", ai = 0;
  for (let i = 0; i < fmt.length; i++) {
    const c = fmt[i];
    if (c !== "%") { out += c; continue; }
    const m = /^%(?:(\d+)\$)?([-+ #0]*)(\*|\d+)?(?:\.(\*|\d+))?(?:ll|l|h)?([diouxXcsfeEgGb%])/.exec(fmt.slice(i));
    if (!m) throw new TclError(`bad field specifier "${fmt[i + 1] ?? ""}"`);
    i += m[0].length - 1;
    let [, pos, flags, width, prec, conv] = m;
    if (conv === "%") { out += "%"; continue; }
    if (pos) ai = +pos - 1;
    if (width === "*") width = String(args[ai++]);
    if (prec === "*") prec = String(args[ai++]);
    if (ai >= args.length) throw new TclError("not enough arguments for all format specifiers");
    const a = args[ai++];
    let w = width ? +width : 0; if (w < 0) { flags += "-"; w = -w; }
    const p = prec !== undefined ? +prec : undefined;
    let s, sign = "";
    if (conv === "s") { s = String(a); if (p !== undefined) s = s.slice(0, p); }
    else if (conv === "c") s = String.fromCodePoint(Number(num(a, "integer")));
    else if ("diouxXb".includes(conv)) {
      let v; const n = num(a, "integer"); v = typeof n === "bigint" ? n : BigInt(Math.trunc(Number(n)));
      if (v < 0n && "di".includes(conv)) { sign = "-"; v = -v; } else if (v < 0n) v = (1n << 64n) + v;
      s = conv === "o" ? v.toString(8) : conv === "x" ? v.toString(16) : conv === "X" ? v.toString(16).toUpperCase() : conv === "b" ? v.toString(2) : v.toString();
      if (p !== undefined) s = s.padStart(p, "0");
      if (flags.includes("#") && /x/i.test(conv) && v) s = (conv === "x" ? "0x" : "0X") + s;
    } else {
      let v = Number(num(a)); if (v < 0 || Object.is(v, -0)) { sign = "-"; v = -v; }
      const pr = p === undefined ? 6 : p;
      if (!isFinite(v)) s = isNaN(v) ? "NaN" : "Inf";
      else if (conv === "f") s = v.toFixed(pr);
      else if (conv === "e" || conv === "E") s = v.toExponential(pr).replace(/e([+-])(\d)$/, "e$10$2");
      else { const P = pr || 1; const ex = v === 0 ? 0 : Number(v.toExponential(P - 1).split("e")[1]); s = ex < -4 || ex >= P ? v.toExponential(P - 1).replace(/e([+-])(\d)$/, "e$10$2") : v.toFixed(Math.max(0, P - 1 - ex)); if (!flags.includes("#")) s = s.includes("e") ? s.replace(/\.?0+e/, "e") : s.includes(".") ? s.replace(/\.?0+$/, "") : s; }
      if (conv === "E" || conv === "G") s = s.toUpperCase();
    }
    if (!sign && conv !== "s" && conv !== "c" && flags.includes("+")) sign = "+"; else if (!sign && conv !== "s" && conv !== "c" && flags.includes(" ")) sign = " ";
    if (flags.includes("0") && !flags.includes("-") && conv !== "s") s = s.padStart(w - sign.length, "0");
    s = sign + s;
    out += flags.includes("-") ? s.padEnd(w) : s.padStart(w);
  }
  return out;
}
function strftime(f, d) {
  const p2 = (n) => String(n).padStart(2, "0");
  const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  return f.replace(/%([a-zA-Z%])/g, (m, c) => ({ Y: d.getFullYear(), m: p2(d.getMonth() + 1), d: p2(d.getDate()), e: String(d.getDate()).padStart(2), H: p2(d.getHours()), M: p2(d.getMinutes()), S: p2(d.getSeconds()), a: days[d.getDay()].slice(0, 3), A: days[d.getDay()], b: months[d.getMonth()].slice(0, 3), B: months[d.getMonth()], y: p2(d.getFullYear() % 100), Z: "", p: d.getHours() < 12 ? "AM" : "PM", I: p2(d.getHours() % 12 || 12), "%": "%", s: Math.floor(d / 1000) }[c] ?? m));
}
