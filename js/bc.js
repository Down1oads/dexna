// A built-in bc: the arbitrary-precision calculator language. Numbers have as many digits as you
// like; "scale" sets how many digits come after the point. Variables, arrays, functions (define),
// if/while/for, ibase/obase, and the math library (s, c, a, l, e, sqrt), as with "bc -l".
// The math library scale (20) is used when the first line mentions -l, otherwise scale starts at 0.

class BcError extends Error {}
class Ret { constructor(v) { this.v = v; } }
class Brk {} class Cont {} class Quit {}

/* ------------------------------ numbers ------------------------------ */
// value = n / 10^s with n a BigInt and s >= 0
const N = (n, s = 0) => ({ n: BigInt(n), s });
const P10 = []; const p10 = (k) => (P10[k] ??= 10n ** BigInt(k));
const rescale = (a, s) => (s === a.s ? a : s > a.s ? { n: a.n * p10(s - a.s), s } : { n: a.n / p10(a.s - s), s }); // truncates
const add = (a, b) => { const s = Math.max(a.s, b.s); return { n: rescale(a, s).n + rescale(b, s).n, s }; };
const sub = (a, b) => { const s = Math.max(a.s, b.s); return { n: rescale(a, s).n - rescale(b, s).n, s }; };
const mul = (a, b, scale) => { const full = { n: a.n * b.n, s: a.s + b.s }; return rescale(full, Math.min(a.s + b.s, Math.max(scale, a.s, b.s))); };
const div = (a, b, scale) => { if (b.n === 0n) throw new BcError("Divide by zero"); return { n: (a.n * p10(scale + b.s)) / (b.n * p10(a.s)), s: scale }; };
const mod = (a, b, scale) => { if (b.n === 0n) throw new BcError("Modulo by zero"); const q = div(a, b, scale); return sub(a, mul(q, b, Math.max(scale + b.s, a.s))); };
const cmp = (a, b) => { const s = Math.max(a.s, b.s); const x = rescale(a, s).n, y = rescale(b, s).n; return x < y ? -1 : x > y ? 1 : 0; };
const isZero = (a) => a.n === 0n;
const neg = (a) => ({ n: -a.n, s: a.s });
const intPart = (a) => a.n / p10(a.s);
function pow(a, b, scale) {
  if (b.n % p10(b.s) !== 0n) throw new BcError("non-zero scale in exponent");
  let e = intPart(b);
  if (e === 0n) return N(1);
  const negExp = e < 0n; if (negExp) e = -e;
  if (e > 1000000n) throw new BcError("exponent too large");
  const target = negExp ? scale : Math.min(a.s * Number(e), Math.max(scale, a.s));
  let r = N(1), base = a;
  // exact power then truncate
  while (e > 0n) { if (e & 1n) r = { n: r.n * base.n, s: r.s + base.s }; e >>= 1n; if (e) base = { n: base.n * base.n, s: base.s * 2 }; }
  if (negExp) return div(N(1), r, scale);
  return rescale(r, target);
}
function sqrt(a, scale) {
  if (a.n < 0n) throw new BcError("Square root of a negative number");
  const s = Math.max(scale, a.s);
  // isqrt(a * 10^(2s)) / 10^s
  const v = rescale(a, 2 * s).n;
  if (v === 0n) return N(0, s);
  let x = BigInt(Math.floor(Math.sqrt(Number(v)))) || 1n;
  for (;;) { const y = (x + v / x) >> 1n; if (y >= x && y - x <= 1n) { while (y * y > v && x * x > v) x--; break; } x = y; }
  while (x * x > v) x--; while ((x + 1n) * (x + 1n) <= v) x++;
  return { n: x, s };
}
const digitsOf = (a) => { const t = (a.n < 0n ? -a.n : a.n).toString(); return a.n === 0n ? Math.max(1, a.s) : Math.max(t.length, a.s); };
const DIG = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
function parseNum(text, ibase) {
  const [ip, fp = ""] = text.split(".");
  let n = 0n; const B = BigInt(ibase);
  for (const c of ip) n = n * B + BigInt(Math.min(DIG.indexOf(c), text.length === 1 ? 35 : ibase - 1));
  if (!fp) return N(n);
  if (ibase === 10) return { n: BigInt((ip || "0") + fp), s: fp.length };
  let num = n, den = 1n;
  for (const c of fp) { num = num * B + BigInt(DIG.indexOf(c)); den *= B; }
  return { n: (num * p10(fp.length)) / den, s: fp.length };
}
export function formatBc(a, obase = 10) {
  const negv = a.n < 0n, n = negv ? -a.n : a.n;
  if (n === 0n) return "0";
  if (obase === 10) {
    let t = n.toString().padStart(a.s + 1, "0");
    let ip = a.s ? t.slice(0, -a.s) : t, fp = a.s ? t.slice(-a.s) : "";
    if (ip === "0") ip = "";
    return (negv ? "-" : "") + ip + (a.s ? "." + fp : "");
  }
  const big = obase > 16;
  const dig = (d) => (big ? " " + String(d).padStart(String(obase - 1).length, "0") : DIG[d]);
  let ip = n / p10(a.s), frac = n % p10(a.s);
  let s = "";
  if (ip === 0n) s = ""; else { const B = BigInt(obase); while (ip > 0n) { s = dig(Number(ip % B)) + s; ip /= B; } }
  if (a.s && frac) {
    s += big ? " ." : ".";
    const B = BigInt(obase), D = p10(a.s);
    let got = 1n, out = "";
    while (got < D) { frac *= B; out += dig(Number(frac / D)); frac %= D; got *= B; }
    s += out;
  }
  return (negv ? "-" : "") + (s || "0");
}

/* ------------------------------ lexer & parser ------------------------------ */
function lex(src) {
  const toks = []; let i = 0, line = 1;
  const push = (t, v) => toks.push({ t, v, line });
  while (i < src.length) {
    const c = src[i];
    if (c === "\\" && src[i + 1] === "\n") { i += 2; line++; continue; }
    if (c === " " || c === "\t" || c === "\r") { i++; continue; }
    if (c === "\n") { push("nl"); i++; line++; continue; }
    if (c === "#") { while (i < src.length && src[i] !== "\n") i++; continue; }
    if (src.startsWith("/*", i)) { const e = src.indexOf("*/", i + 2); if (e < 0) throw new BcError(`line ${line}: comment end not found`); line += src.slice(i, e).split("\n").length - 1; i = e + 2; continue; }
    if (c === '"') { const e = src.indexOf('"', i + 1); if (e < 0) throw new BcError(`line ${line}: string end not found`); const v = src.slice(i + 1, e); line += v.split("\n").length - 1; push("str", v); i = e + 1; continue; }
    const m = /^([0-9A-Z]+(\.[0-9A-Z]*)?|\.[0-9A-Z]+)/.exec(src.slice(i, i + 4096));
    if (m && /[0-9A-Z.]/.test(c) && !(c === "." && !/[0-9A-Z]/.test(src[i + 1] || ""))) { push("num", m[0]); i += m[0].length; continue; }
    if (c === "." ) { push("name", "last"); i++; continue; }
    const id = /^[a-z_][a-z0-9_]*/.exec(src.slice(i, i + 256));
    if (id) { const w = id[0]; push(["if", "else", "while", "for", "break", "continue", "return", "define", "auto", "quit", "halt", "print", "length", "sqrt", "scale", "read", "limits", "abs", "warranty"].includes(w) ? "kw" : "name", w); i += w.length; continue; }
    const ops = ["^=", "*=", "/=", "%=", "+=", "-=", "==", "<=", ">=", "!=", "&&", "||", "++", "--", "+", "-", "*", "/", "%", "^", "=", "<", ">", "!", "(", ")", "[", "]", "{", "}", ",", ";"];
    const op = ops.find((o) => src.startsWith(o, i));
    if (!op) throw new BcError(`line ${line}: unexpected character '${c}'`);
    push("op", op); i += op.length;
  }
  push("eof");
  return toks;
}
function parse(src) {
  const toks = lex(src); let p = 0;
  const peek = (o = 0) => toks[p + o];
  const is = (t, v) => peek().t === t && (v === undefined || peek().v === v);
  const isOp = (v) => is("op", v);
  const next = () => toks[p++];
  const fail = (m) => { throw new BcError(`line ${peek().line}: ${m}`); };
  const expect = (t, v) => { if (!is(t, v)) fail(`expected ${v ?? t}${peek().t === "eof" ? " at the end of the file" : ` but found '${peek().v ?? "end of line"}'`}`); return next(); };
  const nls = () => { while (is("nl")) next(); };
  const body = [];
  while (!is("eof")) {
    if (is("nl") || isOp(";")) { next(); continue; }
    body.push(stmt(true));
  }
  return body;

  function stmt(top) {
    if (isOp("{")) { next(); const list = []; for (;;) { while (is("nl") || isOp(";")) next(); if (isOp("}")) { next(); break; } if (is("eof")) fail("missing }"); list.push(stmt()); } return { k: "block", list }; }
    if (is("str")) return { k: "str", v: next().v };
    if (is("kw")) {
      const w = peek().v;
      if (w === "if") { next(); expect("op", "("); const c = expr(); expect("op", ")"); nls(); const a = stmt(); const save = p; while (is("nl") || isOp(";")) next(); if (is("kw", "else")) { next(); nls(); return { k: "if", c, a, b: stmt() }; } p = save; return { k: "if", c, a }; }
      if (w === "while") { next(); expect("op", "("); const c = expr(); expect("op", ")"); nls(); return { k: "while", c, body: stmt() }; }
      if (w === "for") { next(); expect("op", "("); const a = isOp(";") ? null : expr(); expect("op", ";"); const c = isOp(";") ? null : expr(); expect("op", ";"); const s = isOp(")") ? null : expr(); expect("op", ")"); nls(); return { k: "for", a, c, s, body: stmt() }; }
      if (w === "break") { next(); return { k: "break" }; }
      if (w === "continue") { next(); return { k: "continue" }; }
      if (w === "quit") { next(); return { k: "quit" }; }
      if (w === "halt") { next(); return { k: "quit" }; }
      if (w === "warranty" || w === "limits") { next(); return { k: "str", v: w === "limits" ? "BC_BASE_MAX = unlimited\nBC_SCALE_MAX = unlimited\n" : "" }; }
      if (w === "return") { next(); if (isOp("(")) { next(); const e = isOp(")") ? null : expr(); expect("op", ")"); return { k: "return", e }; } if (is("nl") || isOp(";") || isOp("}") || is("eof")) return { k: "return", e: null }; return { k: "return", e: expr() }; }
      if (w === "print") { next(); const items = []; do { if (isOp(",")) next(); items.push(is("str") ? { k: "str", v: next().v } : expr()); } while (isOp(",")); return { k: "print", items }; }
      if (w === "define") {
        if (!top) fail("define is only allowed at the top level");
        next(); if (is("name", "void")) next(); const name = expect("name").v; expect("op", "("); const params = [];
        while (!isOp(")")) { const n = is("op", "*") ? (next(), expect("name").v) : expect("name").v; let arr = false; if (isOp("[")) { next(); expect("op", "]"); arr = true; } params.push({ n, arr }); if (isOp(",")) next(); }
        next(); nls(); expect("op", "{"); const autos = []; const list = [];
        for (;;) {
          while (is("nl") || isOp(";")) next();
          if (isOp("}")) { next(); break; }
          if (is("kw", "auto")) { next(); do { if (isOp(",")) next(); const n = expect("name").v; let arr = false; if (isOp("[")) { next(); expect("op", "]"); arr = true; } autos.push({ n, arr }); } while (isOp(",")); continue; }
          if (is("eof")) fail("missing } at the end of the function");
          list.push(stmt());
        }
        return { k: "define", name, params, autos, body: { k: "block", list } };
      }
    }
    return { k: "expr", e: expr() };
  }
  function expr() { return or(); }
  function or() { let l = and(); while (isOp("||")) { next(); l = { k: "or", l, r: and() }; } return l; }
  function and() { let l = not(); while (isOp("&&")) { next(); l = { k: "and", l, r: not() }; } return l; }
  function not() { if (isOp("!")) { next(); return { k: "not", e: not() }; } return rel(); }
  function rel() { const l = assign(); if (is("op") && ["<", "<=", ">", ">=", "==", "!="].includes(peek().v)) { const op = next().v; return { k: "rel", op, l, r: assign() }; } return l; }
  function assign() {
    const l = addsub();
    if (is("op") && ["=", "+=", "-=", "*=", "/=", "%=", "^="].includes(peek().v)) { if (l.k !== "var" && l.k !== "idx") fail("can only assign to a variable"); const op = next().v; return { k: "assign", op, t: l, e: assign() }; }
    return l;
  }
  function addsub() { let l = muldiv(); while (isOp("+") || isOp("-")) { const op = next().v; l = { k: "bin", op, l, r: muldiv() }; } return l; }
  function muldiv() { let l = power(); while (isOp("*") || isOp("/") || isOp("%")) { const op = next().v; l = { k: "bin", op, l, r: power() }; } return l; }
  function power() { const l = unary(); if (isOp("^")) { next(); return { k: "bin", op: "^", l, r: power() }; } return l; }
  function unary() { if (isOp("!")) { next(); return { k: "not", e: unary() }; } if (isOp("-")) { next(); return { k: "neg", e: unary() }; } if (isOp("+")) { next(); return unary(); } return incdec(); }
  function incdec() {
    if (isOp("++") || isOp("--")) { const op = next().v; const t = primary(); if (t.k !== "var" && t.k !== "idx") fail(`${op} needs a variable`); return { k: "pre", op, t }; }
    const e = primary();
    if ((isOp("++") || isOp("--")) && (e.k === "var" || e.k === "idx")) { const op = next().v; return { k: "post", op, t: e }; }
    return e;
  }
  function primary() {
    const t = peek();
    if (t.t === "num") { next(); return { k: "num", v: t.v }; }
    if (isOp("(")) { next(); const e = expr(); expect("op", ")"); return { k: "paren", e }; }
    if (t.t === "kw" && ["length", "sqrt", "scale", "abs"].includes(t.v)) {
      next();
      if (t.v === "scale" && !isOp("(")) return { k: "var", name: "scale" };
      expect("op", "("); const e = expr(); expect("op", ")"); return { k: "fn", name: t.v, e };
    }
    if (t.t === "kw" && t.v === "read") { next(); expect("op", "("); expect("op", ")"); return { k: "read" }; }
    if (t.t === "name") {
      next();
      if (isOp("(")) { next(); const args = []; while (!isOp(")")) { if (is("name") && peek(1).t === "op" && peek(1).v === "[" && peek(2).t === "op" && peek(2).v === "]") { const n = next().v; next(); next(); args.push({ k: "arr", name: n }); } else args.push(expr()); if (isOp(",")) next(); else if (!isOp(")")) fail("expected , or )"); } next(); return { k: "call", name: t.v, args }; }
      if (isOp("[")) { next(); const i = expr(); expect("op", "]"); return { k: "idx", name: t.v, i }; }
      return { k: "var", name: t.v };
    }
    fail(t.t === "eof" ? "unexpected end of the file" : `unexpected '${t.v ?? "end of line"}'`);
  }
}

const MATHLIB = `
define e(x) {
  auto s, r, t, i, n, k
  s = scale; scale = s + 25
  n = 0; if (x < 0) { n = 1; x = -x }
  k = 0; while (x > 1) { x = x / 2; k = k + 1 }
  scale = scale + k
  r = 1; t = 1
  for (i = 1; i < 10000; i++) { t = t * x / i; if (t == 0) break; r = r + t }
  while (k > 0) { r = r * r; k = k - 1 }
  if (n) r = 1 / r
  scale = s
  return (r / 1)
}
define l(x) {
  auto s, r, k, t, y, i, z
  if (x <= 0) { print "l: the argument must be positive\\n"; return (0) }
  s = scale; scale = s + 25
  k = 0
  while (x > 2) { x = sqrt(x); k = k + 1 }
  while (x < .5) { x = sqrt(x); k = k + 1 }
  y = (x - 1) / (x + 1); z = y * y; r = y; t = y
  for (i = 3; i < 100000; i = i + 2) { t = t * z; if (t == 0) break; r = r + t / i }
  r = 2 * r * 2 ^ k
  scale = s
  return (r / 1)
}
define a(x) {
  auto s, r, t, i, k, n, z
  s = scale; scale = s + 25
  n = 1; if (x < 0) { n = -1; x = -x }
  k = 0
  while (x > .2) { x = x / (1 + sqrt(1 + x * x)); k = k + 1 }
  z = x * x; r = x; t = x
  for (i = 3; i < 100000; i = i + 2) { t = -t * z; if (t == 0) break; r = r + t / i }
  r = r * 2 ^ k * n
  scale = s
  return (r / 1)
}
define s(x) {
  auto s, r, t, i, p, n, z
  s = scale; scale = s + 25
  p = 8 * a(1)
  scale = 0; n = x / p; scale = s + 25
  x = x - n * p
  z = x * x; r = x; t = x
  for (i = 2; i < 100000; i = i + 2) { t = -t * z / (i * (i + 1)); if (t == 0) break; r = r + t }
  scale = s
  return (r / 1)
}
define c(x) {
  auto s, r
  s = scale; scale = s + 25
  r = s(x + 2 * a(1))
  scale = s
  return (r / 1)
}
`;

/* ------------------------------ interpreter ------------------------------ */
export async function runBc({ files, entry, io }) {
  const src = files[entry] ?? "";
  let out = "", col = 0;
  const flush = () => { if (out) { io.out(out); out = ""; } };
  const LINE = 70;
  const emit = (s) => { out += s; const nl = s.lastIndexOf("\n"); col = nl >= 0 ? s.length - nl - 1 : col + s.length; if (out.length > 8192) flush(); };
  const emitNumber = (s) => { // long numbers are split with a backslash, like bc
    while (col + s.length > LINE - 1) { const k = LINE - 1 - col; out += s.slice(0, k) + "\\\n"; s = s.slice(k); col = 0; }
    emit(s);
  };
  const G = new Map(), A = new Map(), F = new Map();
  let scale = /^.*-l\b/.test(src.split("\n")[0]) ? 20 : 0, ibase = 10, obase = 10, last = N(0);
  let frames = [];
  const scopeOf = (name, arr) => { for (let i = frames.length - 1; i >= 0; i--) { const m = arr ? frames[i].a : frames[i].v; if (m.has(name)) return m; } return arr ? A : G; };
  function getVar(name) {
    if (name === "scale") return N(scale); if (name === "ibase") return N(ibase); if (name === "obase") return N(obase); if (name === "last") return last;
    return scopeOf(name, false).get(name) ?? N(0);
  }
  function setVar(name, v) {
    if (name === "scale") { const x = Number(intPart(v)); if (x < 0) throw new BcError("negative scale"); scale = x; return; }
    if (name === "ibase") { const x = Number(intPart(v)); if (x < 2 || x > 36) throw new BcError("ibase must be between 2 and 36"); ibase = x; return; }
    if (name === "obase") { const x = Number(intPart(v)); if (x < 2) throw new BcError("obase must be 2 or more"); obase = x; return; }
    if (name === "last") { last = v; return; }
    scopeOf(name, false).set(name, v);
  }
  const arrOf = (name) => { const m = scopeOf(name, true); let a = m.get(name); if (!a) { a = new Map(); m.set(name, a); } return a; };
  const idxNum = (v) => { const i = Number(intPart(v)); if (i < 0 || i > 16777215) throw new BcError(`array index ${i} out of bounds`); return i; };
  const getT = (t) => (t.k === "var" ? getVar(t.name) : arrOf(t.name).get(idxNum(ev(t.i))) ?? N(0));
  const setT = (t, v, i) => { if (t.k === "var") setVar(t.name, v); else arrOf(t.name).set(i, v); };
  const truth = (v) => !isZero(v);
  const B = (x) => N(x ? 1 : 0);
  function binop(op, a, b) {
    switch (op) { case "+": return add(a, b); case "-": return sub(a, b); case "*": return mul(a, b, scale); case "/": return div(a, b, scale); case "%": return mod(a, b, scale); case "^": return pow(a, b, scale); }
  }
  let steps = 0;
  function ev(n) {
    switch (n.k) {
      case "num": return parseNum(n.v, ibase);
      case "paren": return ev(n.e);
      case "var": return getVar(n.name);
      case "idx": return arrOf(n.name).get(idxNum(ev(n.i))) ?? N(0);
      case "neg": return neg(ev(n.e));
      case "not": return B(!truth(ev(n.e)));
      case "or": return B(truth(ev(n.l)) || truth(ev(n.r)));
      case "and": return B(truth(ev(n.l)) && truth(ev(n.r)));
      case "rel": { const c = cmp(ev(n.l), ev(n.r)); return B({ "<": c < 0, "<=": c <= 0, ">": c > 0, ">=": c >= 0, "==": c === 0, "!=": c !== 0 }[n.op]); }
      case "bin": return binop(n.op, ev(n.l), ev(n.r));
      case "assign": {
        const i = n.t.k === "idx" ? idxNum(ev(n.t.i)) : null;
        let v = ev(n.e);
        if (n.op !== "=") { const cur = n.t.k === "idx" ? arrOf(n.t.name).get(i) ?? N(0) : getVar(n.t.name); v = binop(n.op[0], cur, v); }
        setT(n.t, v, i); return v;
      }
      case "pre": case "post": {
        const i = n.t.k === "idx" ? idxNum(ev(n.t.i)) : null;
        const cur = n.t.k === "idx" ? arrOf(n.t.name).get(i) ?? N(0) : getVar(n.t.name);
        const v = n.op === "++" ? add(cur, N(1)) : sub(cur, N(1));
        setT(n.t, v, i); return n.k === "pre" ? v : cur;
      }
      case "fn": {
        if (n.name === "scale") { const v = ev(n.e); return N(v.s); }
        if (n.name === "length") return N(digitsOf(ev(n.e)));
        if (n.name === "sqrt") return sqrt(ev(n.e), scale);
        if (n.name === "abs") { const v = ev(n.e); return v.n < 0n ? neg(v) : v; }
        break;
      }
      case "read": throw new BcError("read() is not available here");
      case "call": return call(n);
    }
    throw new BcError("unknown expression");
  }
  let depth = 0;
  function call(n) {
    const f = F.get(n.name);
    if (!f) throw new BcError(`function ${n.name}() is not defined`);
    if (n.args.length !== f.params.length) throw new BcError(`${n.name}() takes ${f.params.length} argument${f.params.length === 1 ? "" : "s"}, ${n.args.length} given`);
    const fr = { v: new Map(), a: new Map() };
    f.params.forEach((p, i) => {
      const a = n.args[i];
      if (p.arr) { if (a.k !== "arr") throw new BcError(`${n.name}(): argument ${i + 1} must be an array (name[])`); fr.a.set(p.n, new Map(arrOf(a.name))); }
      else { if (a.k === "arr") throw new BcError(`${n.name}(): argument ${i + 1} must be a number`); fr.v.set(p.n, ev(a)); }
    });
    for (const a of f.autos) { if (a.arr) fr.a.set(a.n, new Map()); else fr.v.set(a.n, N(0)); }
    if (++depth > 5000) throw new BcError("too much recursion");
    frames.push(fr);
    try { exec(f.body); return N(0); }
    catch (e) { if (e instanceof Ret) return e.v; throw e; }
    finally { frames.pop(); depth--; }
  }
  const strEsc = (s) => s.replace(/\\([abfnrtq\\e])/g, (m, c) => ({ a: "\x07", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t", q: '"', "\\": "\\", e: "\\" }[c]));
  function exec(s) {
    if ((++steps & 0xffff) === 0) flush();
    switch (s.k) {
      case "block": for (const x of s.list) exec(x); return;
      case "str": emit(s.v); return;
      case "print": for (const it of s.items) { if (it.k === "str") emit(strEsc(it.v)); else { const v = ev(it); last = v; emitNumber(formatBc(v, obase)); } } return;
      case "expr": { const v = ev(s.e); if (s.e.k !== "assign") { last = v; emitNumber(formatBc(v, obase)); emit("\n"); } return; }
      case "if": if (truth(ev(s.c))) exec(s.a); else if (s.b) exec(s.b); return;
      case "while": while (truth(ev(s.c))) { try { exec(s.body); } catch (e) { if (e instanceof Brk) break; if (!(e instanceof Cont)) throw e; } } return;
      case "for": for (s.a && ev(s.a); s.c ? truth(ev(s.c)) : true; s.s && ev(s.s)) { try { exec(s.body); } catch (e) { if (e instanceof Brk) break; if (!(e instanceof Cont)) throw e; } } return;
      case "break": throw new Brk();
      case "continue": throw new Cont();
      case "return": if (!frames.length) throw new BcError("return outside a function"); throw new Ret(s.e ? ev(s.e) : N(0));
      case "quit": throw new Quit();
      case "define": F.set(s.name, s); return;
    }
  }
  try {
    for (const s of parse(MATHLIB)) exec(s);
    const prog = parse(src);
    for (const s of prog) if (s.k === "define") exec(s); // functions can be used before their definition
    for (const s of prog) { if (s.k === "define") continue; exec(s); }
  } catch (e) {
    flush();
    if (e instanceof Quit) return 0;
    if (e instanceof BcError) { io.err(`bc: ${e.message}\n`); return 1; }
    if (e instanceof Brk || e instanceof Cont) { io.err("bc: break or continue outside a loop\n"); return 1; }
    if (e instanceof RangeError) { io.err("bc: too much recursion\n"); return 1; }
    throw e;
  }
  flush();
  return 0;
}
