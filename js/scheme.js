// A Scheme interpreter (R7RS-flavoured subset) that runs on your device. .scm and .ss files.
// runScheme({ files, entry, io }) with io = { out(text), err(text), inputSync(prompt) -> string|null }.
// Tail calls are proper (a trampoline), call/cc is escape-only, numbers are JavaScript numbers.

class Sym { constructor(n) { this.n = n; } toString() { return this.n; } }
const symtab = new Map();
const S = (n) => { let s = symtab.get(n); if (!s) symtab.set(n, (s = new Sym(n))); return s; };
class Pair { constructor(a, d) { this.a = a; this.d = d; } }
const NIL = Object.freeze({ nil: true });
const UNSPEC = Object.freeze({ unspec: true });
class Char { constructor(c) { this.c = c; } }
class Str { constructor(s) { this.s = s; } } // mutable-ish string wrapper
class Lambda { constructor(params, rest, body, env, name) { this.params = params; this.rest = rest; this.body = body; this.env = env; this.name = name; } }
class Prim { constructor(name, fn, min = 0, max = Infinity) { this.name = name; this.fn = fn; this.min = min; this.max = max; } }
class Cont { constructor() { this.id = {}; } }
class Throw { constructor(k, vals) { this.k = k; this.vals = vals; } }
class SchemeError extends Error { constructor(msg, irritants = [], payload) { super(msg); this.irritants = irritants; this.payload = payload; } }
class Values { constructor(v) { this.v = v; } }
class Env { constructor(parent) { this.vars = new Map(); this.parent = parent; }
  find(s) { for (let e = this; e; e = e.parent) if (e.vars.has(s)) return e; return null; } }

const list = (arr, tail = NIL) => { let r = tail; for (let i = arr.length - 1; i >= 0; i--) r = new Pair(arr[i], r); return r; };
const toArr = (l, what = "list") => { const r = []; while (l instanceof Pair) { r.push(l.a); l = l.d; } if (l !== NIL) throw new SchemeError("Expected a proper " + what + ", got " + show(l, true)); return r; };

/* ---- reader ---- */
function read(src) {
  let i = 0, line = 1;
  const forms = [];
  const err = (m) => { throw new SchemeError(`${m} (line ${line})`); };
  const skip = () => {
    for (;;) {
      const c = src[i];
      if (c === "\n") { line++; i++; }
      else if (c === " " || c === "\t" || c === "\r") i++;
      else if (c === ";") { while (i < src.length && src[i] !== "\n") i++; }
      else if (c === "#" && src[i + 1] === "|") { let d = 1; i += 2; while (i < src.length && d) { if (src[i] === "\n") line++; if (src[i] === "|" && src[i + 1] === "#") { d--; i += 2; } else if (src[i] === "#" && src[i + 1] === "|") { d++; i += 2; } else i++; } }
      else if (c === "#" && src[i + 1] === ";") { i += 2; datum(); }
      else return;
    }
  };
  const delim = (c) => c === undefined || /[\s()";']/.test(c);
  function datum() {
    skip();
    if (i >= src.length) return undefined;
    const c = src[i];
    if (c === "(" || c === "[") { i++; return seq(c === "(" ? ")" : "]"); }
    if (c === ")" || c === "]") err("Unexpected " + c);
    if (c === "'") { i++; return list([S("quote"), need()]); }
    if (c === "`") { i++; return list([S("quasiquote"), need()]); }
    if (c === ",") { i++; if (src[i] === "@") { i++; return list([S("unquote-splicing"), need()]); } return list([S("unquote"), need()]); }
    if (c === '"') {
      i++; let s = "";
      while (i < src.length && src[i] !== '"') {
        if (src[i] === "\\") { i++; const e = src[i]; s += e === "n" ? "\n" : e === "t" ? "\t" : e === "r" ? "\r" : e === "a" ? "\x07" : e === "0" ? "\0" : e; }
        else { if (src[i] === "\n") line++; s += src[i]; }
        i++;
      }
      if (i >= src.length) err("Unterminated string");
      i++; return new Str(s);
    }
    if (c === "#") {
      if (src[i + 1] === "(") { i += 2; return { vec: toArr(seq(")")) }; }
      if (src[i + 1] === "\\") {
        i += 2; let t = src[i++];
        while (i < src.length && !delim(src[i])) t += src[i++];
        const names = { space: " ", newline: "\n", tab: "\t", nul: "\0", return: "\r", alarm: "\x07", backspace: "\b", delete: "\x7f", escape: "\x1b" };
        if (t.length > 1) { if (names[t]) return new Char(names[t]); if (/^x[0-9a-f]+$/i.test(t)) return new Char(String.fromCodePoint(parseInt(t.slice(1), 16))); t = [...t][0]; }
        return new Char(t);
      }
    }
    let t = "";
    while (i < src.length && !delim(src[i])) t += src[i++];
    if (t === "#t" || t === "#true") return true;
    if (t === "#f" || t === "#false") return false;
    if (/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t)) return Number(t);
    if (/^[+-]?\d+\/\d+$/.test(t)) { const [n, d] = t.split("/").map(Number); return n / d; }
    if (/^#x[0-9a-f]+$/i.test(t)) return parseInt(t.slice(2), 16);
    if (/^#b[01]+$/i.test(t)) return parseInt(t.slice(2), 2);
    if (t === "+inf.0") return Infinity; if (t === "-inf.0") return -Infinity; if (t === "+nan.0") return NaN;
    if (t === "") err("Unexpected character " + src[i]);
    return S(t.replace(/\|/g, "").toLowerCase() === t.toLowerCase() ? t : t);
  }
  function need() { const d = datum(); if (d === undefined) err("Unexpected end of file"); return d; }
  function seq(close) {
    const items = []; let tail = NIL;
    for (;;) {
      skip();
      if (i >= src.length) err("Missing " + close);
      if (src[i] === ")" || src[i] === "]") { i++; break; }
      if (src[i] === "." && delim(src[i + 1])) { i++; tail = need(); skip(); if (src[i] === ")" || src[i] === "]") i++; else err("Bad dotted list"); break; }
      items.push(need());
    }
    return list(items, tail);
  }
  for (;;) { const d = datum(); if (d === undefined) break; forms.push({ d, line }); }
  return forms;
}

/* ---- printing ---- */
function fmtNum(n) {
  if (Number.isInteger(n)) return Object.is(n, -0) ? "0" : String(n);
  if (n === Infinity) return "+inf.0"; if (n === -Infinity) return "-inf.0"; if (Number.isNaN(n)) return "+nan.0";
  return String(n);
}
function show(v, write = false, seen = new Set()) {
  if (v === true) return "#t"; if (v === false) return "#f";
  if (typeof v === "number") return fmtNum(v);
  if (v === NIL) return "()";
  if (v === UNSPEC || v === undefined) return "";
  if (v instanceof Sym) return v.n;
  if (v instanceof Str) return write ? JSON.stringify(v.s) : v.s;
  if (v instanceof Char) { if (!write) return v.c; const n = { " ": "space", "\n": "newline", "\t": "tab", "\0": "null" }[v.c]; return "#\\" + (n || v.c); }
  if (v instanceof Pair) {
    if (seen.has(v)) return "...";
    seen.add(v);
    if (v.a instanceof Sym && v.d instanceof Pair && v.d.d === NIL) {
      const q = { quote: "'", quasiquote: "`", unquote: ",", "unquote-splicing": ",@" }[v.a.n];
      if (q) { seen.delete(v); return q + show(v.d.a, write, seen); }
    }
    const parts = []; let p = v;
    while (p instanceof Pair) { parts.push(show(p.a, write, seen)); p = p.d; if (seen.has(p) && p instanceof Pair) { parts.push("..."); p = NIL; } }
    seen.delete(v);
    return "(" + parts.join(" ") + (p !== NIL ? " . " + show(p, write, seen) : "") + ")";
  }
  if (v && v.vec) return "#(" + v.vec.map((x) => show(x, write, seen)).join(" ") + ")";
  if (v instanceof Lambda) return `#<procedure ${v.name || "anonymous"}>`;
  if (v instanceof Prim) return `#<procedure ${v.name}>`;
  if (v instanceof Cont) return "#<continuation>";
  if (v instanceof Map) return "#<hash-table>";
  if (v && v.record) return `#<${v.type.name} ${v.fields.map((f, k) => f + "=" + show(v.vals[k], true, seen)).join(" ")}>`;
  if (v instanceof Values) return v.v.map((x) => show(x, write)).join(" ");
  return String(v);
}

/* ---- equality ---- */
const eqv = (a, b) => a === b || (a instanceof Char && b instanceof Char && a.c === b.c) || (typeof a === "number" && typeof b === "number" && Number.isNaN(a) && Number.isNaN(b));
function equal(a, b) {
  if (eqv(a, b)) return true;
  if (a instanceof Str && b instanceof Str) return a.s === b.s;
  if (a instanceof Pair && b instanceof Pair) { while (a instanceof Pair && b instanceof Pair) { if (!equal(a.a, b.a)) return false; a = a.d; b = b.d; } return equal(a, b); }
  if (a && b && a.vec && b.vec) return a.vec.length === b.vec.length && a.vec.every((x, k) => equal(x, b.vec[k]));
  return false;
}
const key = (v) => (v instanceof Str ? "s:" + v.s : v instanceof Char ? "c:" + v.c : typeof v === "number" ? "n:" + v : v instanceof Sym ? "y:" + v.n : v === true ? "t" : v === false ? "f" : v);

const truthy = (v) => v !== false;

/* ---- evaluator ---- */
class TailCall { constructor(f, args) { this.f = f; this.args = args; } }

export async function runScheme({ files, entry, io }) {
  const global = new Env(null);
  const def = (name, fn, min = 0, max = Infinity) => global.vars.set(S(name), new Prim(name, fn, min, max));
  const macros = new Map(); // syntax-rules macros by symbol
  const loaded = new Set();
  let steps = 0;
  const LIMIT = 4e7;
  let outBuf = "";
  const emit = (t) => { outBuf += t; if (outBuf.length > 4096 || t.includes("\n")) flush(); };
  const flush = () => { if (outBuf) { io.out(outBuf); outBuf = ""; } };

  function lookup(sym, env) {
    const e = env.find(sym);
    if (!e) throw new SchemeError("Unbound variable: " + sym.n);
    return e.vars.get(sym);
  }
  function bindParams(f, args) {
    const env = new Env(f.env);
    const n = f.params.length;
    if (args.length < n || (!f.rest && args.length > n))
      throw new SchemeError(`${f.name || "procedure"} expects ${f.rest ? "at least " : ""}${n} argument${n === 1 ? "" : "s"}, got ${args.length}`);
    for (let k = 0; k < n; k++) env.vars.set(f.params[k], args[k]);
    if (f.rest) env.vars.set(f.rest, list(args.slice(n)));
    return env;
  }
  function makeLambda(params, body, env, name) {
    const ps = []; let rest = null; let p = params;
    while (p instanceof Pair) { ps.push(p.a); p = p.d; }
    if (p instanceof Sym) rest = p;
    return new Lambda(ps, rest, body, env, name);
  }

  // The evaluator is a loop over an explicit stack of continuation frames, so deep recursion in a
  // Scheme program uses memory, not the JavaScript call stack. Derived forms are rewritten into core forms.
  let gs = 0;
  const fresh = (n) => new Sym(n + "%" + ++gs);
  const P = (name) => global.vars.get(S(name));
  const L = (...a) => list(a);
  const sIf = S("if"), sLambda = S("lambda"), sBegin = S("begin"), sDefine = S("define"), sSet = S("set!"), sElse = S("else"), sArrow = S("=>"), sQuote = S("quote");
  const body = (xs) => (xs.length === 1 ? xs[0] : new Pair(sBegin, list(xs)));
  const DERIVED = Object.create(null);
  DERIVED.let = (x) => {
    let name = null, bindings = x.d.a, bodyL = x.d.d;
    if (bindings instanceof Sym) { name = bindings; bindings = x.d.d.a; bodyL = x.d.d.d; }
    const bs = toArr(bindings).map((b) => (b instanceof Pair ? [b.a, b.d === NIL ? UNSPEC : b.d.a] : [b, UNSPEC]));
    const lam = new Pair(sLambda, new Pair(list(bs.map((b) => b[0])), bodyL));
    if (!name) return list(bs.map((b) => b[1]), NIL).constructor === Pair ? new Pair(lam, list(bs.map((b) => b[1]))) : L(lam);
    const maker = L(new Pair(sLambda, new Pair(NIL, L(L(sDefine, name, lam), name))));
    return new Pair(maker, list(bs.map((b) => b[1])));
  };
  DERIVED["let*"] = (x) => {
    const bs = toArr(x.d.a);
    if (bs.length <= 1) return new Pair(S("let"), x.d);
    return L(S("let"), L(bs[0]), new Pair(S("let*"), new Pair(list(bs.slice(1)), x.d.d)));
  };
  DERIVED.letrec = (x) => {
    const defs = toArr(x.d.a).map((b) => L(sDefine, b.a, b.d.a));
    return L(new Pair(sLambda, new Pair(NIL, list([...defs, ...toArr(x.d.d)]))));
  };
  DERIVED["letrec*"] = DERIVED.letrec;
  DERIVED.and = (x) => { const a = toArr(x.d); return !a.length ? true : a.length === 1 ? a[0] : L(sIf, a[0], new Pair(S("and"), list(a.slice(1))), false); };
  DERIVED.or = (x) => {
    const a = toArr(x.d);
    if (!a.length) return false; if (a.length === 1) return a[0];
    const t = fresh("t");
    return L(S("let"), L(L(t, a[0])), L(sIf, t, t, new Pair(S("or"), list(a.slice(1)))));
  };
  DERIVED.when = (x) => L(sIf, x.d.a, new Pair(sBegin, x.d.d));
  DERIVED.unless = (x) => L(sIf, x.d.a, UNSPEC, new Pair(sBegin, x.d.d));
  DERIVED.cond = (x) => {
    const cs = toArr(x.d);
    if (!cs.length) return UNSPEC;
    const c = cs[0], restForm = new Pair(S("cond"), list(cs.slice(1)));
    if (c.a === sElse) return new Pair(sBegin, c.d);
    if (c.d === NIL) { const t = fresh("t"); return L(S("let"), L(L(t, c.a)), L(sIf, t, t, restForm)); }
    if (c.d.a === sArrow) { const t = fresh("t"); return L(S("let"), L(L(t, c.a)), L(sIf, t, L(c.d.d.a, t), restForm)); }
    return L(sIf, c.a, new Pair(sBegin, c.d), restForm);
  };
  DERIVED.case = (x) => {
    const k = fresh("k");
    const cs = toArr(x.d.d).map((c) => {
      const test = c.a === sElse ? sElse : L(P("memv"), k, L(sQuote, c.a));
      if (c.d instanceof Pair && c.d.a === sArrow) return L(test, L(c.d.d.a, k));
      return new Pair(test, c.d);
    });
    return L(S("let"), L(L(k, x.d.a)), new Pair(S("cond"), list(cs)));
  };
  DERIVED.do = (x) => {
    const specs = toArr(x.d.a), test = x.d.d.a, bodyArr = toArr(x.d.d.d), loop = fresh("do");
    const step = L(loop, ...specs.map((s) => (s.d.d === NIL ? s.a : s.d.d.a)));
    return L(S("let"), loop, list(specs.map((s) => L(s.a, s.d.a))),
      L(sIf, test.a, test.d === NIL ? UNSPEC : new Pair(sBegin, test.d), new Pair(sBegin, list([...bodyArr, step]))));
  };
  DERIVED.delay = (x) => L(P("%make-promise"), L(sLambda, NIL, x.d.a));
  DERIVED["delay-force"] = DERIVED.delay; DERIVED["make-promise-lazy"] = DERIVED.delay;
  DERIVED["cons-stream"] = (x) => L(P("cons"), x.d.a, L(P("%make-promise"), L(sLambda, NIL, x.d.d.a)));
  DERIVED.assert = (x) => L(sIf, x.d.a, UNSPEC, L(P("%assert-fail"), L(sQuote, x.d.a)));
  DERIVED.receive = (x) => L(P("call-with-values"), L(sLambda, NIL, x.d.d.a), new Pair(sLambda, new Pair(x.d.a, x.d.d.d)));
  DERIVED["let-values"] = (x) => {
    const bs = toArr(x.d.a);
    if (!bs.length) return new Pair(S("let"), new Pair(NIL, x.d.d));
    const inner = bs.length === 1 ? new Pair(S("let"), new Pair(NIL, x.d.d)) : new Pair(S("let-values"), new Pair(list(bs.slice(1)), x.d.d));
    return L(P("call-with-values"), L(sLambda, NIL, bs[0].d.a), L(sLambda, bs[0].a, inner));
  };
  DERIVED["let*-values"] = DERIVED["let-values"];
  DERIVED["define-values"] = (x) => {
    const names = []; let p = x.d.a; while (p instanceof Pair) { names.push(p.a); p = p.d; }
    const tmps = names.map((n) => fresh(n.n));
    return new Pair(sBegin, list([
      ...names.map((n) => L(sDefine, n, false)),
      L(P("call-with-values"), L(sLambda, NIL, x.d.d.a), L(sLambda, list(tmps), ...names.map((n, k) => L(sSet, n, tmps[k]))))]));
  };
  const qq = (t, depth) => {
    if (!(t instanceof Pair)) {
      if (t && t.vec) return L(P("list->vector"), qq(list(t.vec), depth));
      return t instanceof Sym || t === NIL ? L(sQuote, t) : t;
    }
    if (t.a === S("unquote")) return depth === 1 ? t.d.a : L(P("list"), L(sQuote, S("unquote")), qq(t.d.a, depth - 1));
    if (t.a === S("quasiquote")) return L(P("list"), L(sQuote, S("quasiquote")), qq(t.d.a, depth + 1));
    if (t.a instanceof Pair && t.a.a === S("unquote-splicing") && depth === 1) return L(P("append"), t.a.d.a, qq(t.d, depth));
    return L(P("cons"), qq(t.a, depth), qq(t.d, depth));
  };
  DERIVED.quasiquote = (x) => qq(x.d.a, 1);
  // forms that are evaluated directly, with no sub-evaluation
  const DIRECT = Object.create(null);
  DIRECT["define-syntax"] = (x) => {
    const name = x.d.a, rules = x.d.d.a;
    if (!(rules instanceof Pair) || rules.a !== S("syntax-rules")) throw new SchemeError("Only syntax-rules macros are supported");
    macros.set(name, { lits: toArr(rules.d.a), cl: toArr(rules.d.d).map((r) => ({ pat: r.a, tmpl: r.d.a })), name });
    return UNSPEC;
  };
  DIRECT["define-record-type"] = (x, env) => {
    const [tn, ctor, pred, ...fields] = toArr(x.d);
    const type = { name: (tn instanceof Pair ? tn.a : tn).n.replace(/^<|>$/g, "") };
    const fnames = fields.map((f) => (f instanceof Pair ? f.a.n : f.n));
    env.vars.set(tn instanceof Pair ? tn.a : tn, type);
    if (ctor instanceof Pair) {
      const cf = toArr(ctor.d).map((s) => fnames.indexOf(s.n));
      env.vars.set(ctor.a, new Prim(ctor.a.n, (...a) => { const vals = new Array(fnames.length).fill(false); cf.forEach((i, k) => (vals[i] = a[k])); return { record: true, type, fields: fnames, vals }; }, cf.length, cf.length));
    } else if (ctor instanceof Sym) env.vars.set(ctor, new Prim(ctor.n, (...a) => ({ record: true, type, fields: fnames, vals: a }), fnames.length, fnames.length));
    if (pred instanceof Sym) env.vars.set(pred, new Prim(pred.n, (v) => !!(v && v.record && v.type === type), 1, 1));
    fields.forEach((f, i) => {
      if (!(f instanceof Pair)) return;
      const [, get, set] = toArr(f);
      const chk = (r, who) => { if (!(r && r.record && r.type === type)) throw new SchemeError(`${who}: not a ${type.name}: ${show(r, true)}`); };
      if (get) env.vars.set(get, new Prim(get.n, (r) => { chk(r, get.n); return r.vals[i]; }, 1, 1));
      if (set) env.vars.set(set, new Prim(set.n, (r, v) => { chk(r, set.n); r.vals[i] = v; return UNSPEC; }, 2, 2));
    });
    return UNSPEC;
  };
  DIRECT["define-structure"] = (x, env) => {
    const spec = x.d.a; const name = (spec instanceof Pair ? spec.a : spec).n; const fields = toArr(x.d.d).map((f) => (f instanceof Pair ? f.a.n : f.n));
    const type = { name };
    env.vars.set(S("make-" + name), new Prim("make-" + name, (...a) => ({ record: true, type, fields, vals: a }), fields.length, fields.length));
    env.vars.set(S(name + "?"), new Prim(name + "?", (v) => !!(v && v.record && v.type === type), 1, 1));
    fields.forEach((f, k) => { env.vars.set(S(`${name}-${f}`), new Prim(`${name}-${f}`, (r) => r.vals[k], 1, 1)); env.vars.set(S(`set-${name}-${f}!`), new Prim(`set-${name}-${f}!`, (r, v) => { r.vals[k] = v; return UNSPEC; }, 2, 2)); });
    return UNSPEC;
  };
  DIRECT.import = DIRECT["define-library"] = DIRECT["use-modules"] = DIRECT.declare = () => UNSPEC;

  const errObj = (e) => ({ record: true, type: { name: "error" }, fields: ["message", "irritants"], vals: [new Str(e.message), list(e.irritants)], isError: true });
  const F_IF = 0, F_SEQ = 1, F_APP = 2, F_DEF = 3, F_SET = 4, F_GUARD = 5;

  function exec(x0, env0) {
    const stack = [];
    let x = x0, env = env0, val = UNSPEC, ret = false;
    // enter a procedure: bind, then run its body (the last expression without a frame, so tail calls do not grow the stack)
    const enter = (f, args) => {
      for (;;) {
        if (f instanceof Prim) {
          if (args.length < f.min || args.length > f.max) throw new SchemeError(`${f.name} expects ${f.max === f.min ? f.min : f.max === Infinity ? "at least " + f.min : f.min + " to " + f.max} argument${f.min === 1 && f.max === 1 ? "" : "s"}, got ${args.length}`);
          const r = f.fn(...args);
          if (r instanceof TailCall) { f = r.f; args = r.args; continue; }
          val = r; ret = true; return;
        }
        if (f instanceof Lambda) {
          env = bindParams(f, args);
          const b = f.body;
          if (!b.length) { val = UNSPEC; ret = true; return; }
          if (b.length > 1) stack.push({ k: F_SEQ, items: b, i: 1, env });
          x = b[0]; ret = false; return;
        }
        if (f instanceof Cont) throw new Throw(f, args);
        throw new SchemeError("Not a procedure: " + show(f, true));
      }
    };
    for (;;) {
      try {
        for (;;) {
          if (++steps > LIMIT) throw new SchemeError("This program ran for too long and was stopped");
          if (!ret) {
            if (x instanceof Sym) { val = lookup(x, env); ret = true; continue; }
            if (!(x instanceof Pair)) { if (x === NIL) throw new SchemeError("Missing procedure expression: ()"); val = x; ret = true; continue; }
            const head = x.a;
            if (head instanceof Sym && !env.find(head)) {
              if (macros.has(head)) { x = expandMacro(macros.get(head), x); continue; }
              const n = head.n;
              if (n === "quote") { val = x.d.a; ret = true; continue; }
              if (n === "if") { stack.push({ k: F_IF, x, env }); x = x.d.a; continue; }
              if (n === "lambda") { val = makeLambda(x.d.a, toArr(x.d.d), env, null); ret = true; continue; }
              if (n === "begin") { const items = toArr(x.d); if (!items.length) { val = UNSPEC; ret = true; continue; } if (items.length > 1) stack.push({ k: F_SEQ, items, i: 1, env }); x = items[0]; continue; }
              if (n === "define") {
                let target = x.d.a;
                if (target instanceof Pair) {
                  let bodyArr = toArr(x.d.d);
                  while (target.a instanceof Pair) { bodyArr = [new Pair(sLambda, new Pair(target.d, list(bodyArr)))]; target = target.a; }
                  env.vars.set(target.a, makeLambda(target.d, bodyArr, env, target.a.n)); val = UNSPEC; ret = true; continue;
                }
                stack.push({ k: F_DEF, sym: target, env }); x = x.d.d === NIL ? UNSPEC : x.d.d.a; continue;
              }
              if (n === "set!") { stack.push({ k: F_SET, sym: x.d.a, env }); x = x.d.d.a; continue; }
              if (n === "guard") {
                const spec = x.d.a;
                stack.push({ k: F_GUARD, v: spec.a, clauses: toArr(spec.d), env });
                const items = toArr(x.d.d);
                x = new Pair(sBegin, list(items)); env = new Env(env); continue;
              }
              if (DERIVED[n]) { x = DERIVED[n](x); continue; }
              if (DIRECT[n]) { val = DIRECT[n](x, env); ret = true; continue; }
            }
            // a procedure call: evaluate the operator and the operands left to right
            const ex = toArr(x);
            stack.push({ k: F_APP, ex, i: 0, vals: [], env });
            x = ex[0]; continue;
          }
          // a value is ready: hand it to the frame on top of the stack
          if (!stack.length) return val;
          const fr = stack[stack.length - 1];
          switch (fr.k) {
            case F_IF: {
              stack.pop();
              const c = fr.x;
              if (truthy(val)) { x = c.d.d.a; env = fr.env; ret = false; }
              else if (c.d.d.d === NIL) { val = UNSPEC; }
              else { x = c.d.d.d.a; env = fr.env; ret = false; }
              break;
            }
            case F_SEQ: {
              if (fr.i === fr.items.length - 1) stack.pop();
              x = fr.items[fr.i++]; env = fr.env; ret = false;
              break;
            }
            case F_APP: {
              fr.vals.push(val);
              if (++fr.i < fr.ex.length) { x = fr.ex[fr.i]; env = fr.env; ret = false; break; }
              stack.pop();
              enter(fr.vals[0], fr.vals.slice(1));
              break;
            }
            case F_DEF: { stack.pop(); if (val instanceof Lambda && !val.name) val.name = fr.sym.n; fr.env.vars.set(fr.sym, val); val = UNSPEC; break; }
            case F_SET: {
              stack.pop();
              const e = fr.env.find(fr.sym);
              if (!e) throw new SchemeError("Cannot set! an unbound variable: " + fr.sym.n);
              e.vars.set(fr.sym, val); val = UNSPEC; break;
            }
            default: stack.pop(); // a guard frame: the body finished normally
          }
        }
      } catch (e) {
        // Scheme errors go to the nearest guard; continuations and everything else pass through
        const payload = e instanceof SchemeError ? (e.payload !== undefined ? e.payload : errObj(e)) : e instanceof RangeError ? errObj(new SchemeError("Recursion went too deep")) : undefined;
        let g = stack.length - 1;
        while (g >= 0 && stack[g].k !== F_GUARD) g--;
        if (payload === undefined || g < 0) throw e;
        const gf = stack[g];
        stack.length = g;
        env = new Env(gf.env); env.vars.set(gf.v, payload);
        const cs = [...gf.clauses];
        if (!cs.some((c) => c.a === sElse)) cs.push(L(sElse, L(P("%reraise"), gf.v)));
        x = new Pair(S("cond"), list(cs)); ret = false;
      }
    }
  }
  const apply = (f, args) => {
    if (f instanceof Prim) {
      if (args.length < f.min || args.length > f.max) throw new SchemeError(`${f.name} expects ${f.max === f.min ? f.min : f.max === Infinity ? "at least " + f.min : f.min + " to " + f.max} argument${f.min === 1 && f.max === 1 ? "" : "s"}, got ${args.length}`);
      const r = f.fn(...args);
      return r instanceof TailCall ? apply(r.f, r.args) : r;
    }
    return exec(new Pair(f, list(args.map((a) => L(sQuote, a)))), global);
  };
  const ev = (x, env) => exec(x, env);

  // syntax-rules, with ... following a pattern and nested ellipses
  function matchPat(pat, form, lits, b) {
    if (pat instanceof Sym) {
      if (lits.includes(pat)) return form === pat;
      if (pat !== S("_")) b.set(pat, form);
      return true;
    }
    if (pat instanceof Pair) {
      if (pat.d instanceof Pair && pat.d.a === S("...")) {
        const after = pat.d.d; let minAfter = 0; for (let p = after; p instanceof Pair; p = p.d) minAfter++;
        const items = []; let f = form;
        while (f instanceof Pair) { items.push(f.a); f = f.d; }
        const take = items.length - minAfter; if (take < 0) return false;
        const matches = [];
        for (let k = 0; k < take; k++) { const nb = new Map(); if (!matchPat(pat.a, items[k], lits, nb)) return false; matches.push(nb); }
        for (const v of patVars(pat.a, lits)) b.set(v, { ell: matches.map((m) => m.get(v)) });
        let rest = form; for (let k = 0; k < take; k++) rest = rest.d;
        return matchPat(after, rest, lits, b);
      }
      if (!(form instanceof Pair)) return false;
      return matchPat(pat.a, form.a, lits, b) && matchPat(pat.d, form.d, lits, b);
    }
    if (pat === NIL) return form === NIL;
    return equal(pat, form);
  }
  const patVars = (pat, lits, out = []) => { if (pat instanceof Sym) { if (pat !== S("...") && pat !== S("_") && !lits.includes(pat)) out.push(pat); } else if (pat instanceof Pair) { patVars(pat.a, lits, out); patVars(pat.d, lits, out); } return out; };
  function subst(t, b) {
    if (t instanceof Sym) return b.has(t) ? b.get(t) : t;
    if (t instanceof Pair) {
      if (t.a === S("...") && t.d instanceof Pair) return subst(t.d.a, new Map()); // (... ...) escape
      if (t.d instanceof Pair && t.d.a === S("...")) {
        let rest = t.d.d, depth = 1;
        while (rest instanceof Pair && rest.a === S("...")) { depth++; rest = rest.d; }
        const vars = patVars(t.a, []).filter((v) => b.has(v) && b.get(v) && b.get(v).ell);
        let results = [];
        const expand = (tm, bind, d) => {
          const vs = vars.filter((v) => bind.get(v) && bind.get(v).ell);
          if (!vs.length) return [];
          const n = Math.max(...vs.map((v) => bind.get(v).ell.length));
          const out = [];
          for (let k = 0; k < n; k++) {
            const nb = new Map(bind);
            for (const v of vs) nb.set(v, bind.get(v).ell[k]);
            if (d > 1) out.push(...expand(tm, nb, d - 1)); else out.push(subst(tm, nb));
          }
          return out;
        };
        results = expand(t.a, b, depth);
        return list(results, subst(rest, b));
      }
      return new Pair(subst(t.a, b), subst(t.d, b));
    }
    if (t && t.vec) return { vec: toArr(subst(list(t.vec), b)) };
    return t;
  }
  function expandMacro(m, form) {
    for (const r of m.cl) {
      const b = new Map();
      if (matchPat(r.pat.d, form.d, m.lits, b)) return subst(r.tmpl, b);
    }
    throw new SchemeError("No matching syntax rule for " + m.name.n + ": " + show(form, true));
  }

  const force = (p) => {
    if (!(p && p.promise)) return p;
    while (!p.done) {
      const v = apply(p.thunk, []);
      if (p.done) break;
      if (v && v.promise) { p.thunk = v.thunk; if (v.done) { p.value = v.value; p.done = true; } } else { p.value = v; p.done = true; }
    }
    return p.value;
  };
  def("%make-promise", (th) => ({ promise: true, done: false, thunk: th }), 1, 1);
  def("%reraise", (v) => { throw new SchemeError(v && v.isError ? v.vals[0].s : "Uncaught exception: " + show(v, true), [], v); }, 1, 1);
  def("%assert-fail", (e) => { throw new SchemeError("Assertion failed: " + show(e, true)); }, 1, 1);

  /* ---- builtins ---- */
  const num = (v, who) => { if (typeof v !== "number") throw new SchemeError(`${who}: expected a number, got ${show(v, true)}`); return v; };
  const str = (v, who) => { if (!(v instanceof Str)) throw new SchemeError(`${who}: expected a string, got ${show(v, true)}`); return v.s; };
  const pair = (v, who) => { if (!(v instanceof Pair)) throw new SchemeError(`${who}: expected a pair, got ${show(v, true)}`); return v; };
  const idx = (v, len, who) => { num(v, who); if (!Number.isInteger(v) || v < 0 || v >= len) throw new SchemeError(`${who}: index ${fmtNum(v)} is out of range`); return v; };
  const nums = (name, f, init) => def(name, (...a) => { let r = init; for (let k = 0; k < a.length; k++) r = k === 0 && init === undefined ? num(a[0], name) : f(r, num(a[k], name)); return r; });
  def("+", (...a) => a.reduce((s, v) => s + num(v, "+"), 0));
  def("*", (...a) => a.reduce((s, v) => s * num(v, "*"), 1));
  def("-", (...a) => (a.length === 1 ? -num(a[0], "-") : a.slice(1).reduce((s, v) => s - num(v, "-"), num(a[0], "-"))), 1);
  def("/", (...a) => { if (a.length === 1) a = [1, a[0]]; return a.slice(1).reduce((s, v) => { if (num(v, "/") === 0 && Number.isInteger(s)) throw new SchemeError("/: division by zero"); return s / v; }, num(a[0], "/")); }, 1);
  const cmp = (name, f) => def(name, (...a) => { for (let k = 0; k < a.length; k++) num(a[k], name); for (let k = 0; k + 1 < a.length; k++) if (!f(a[k], a[k + 1])) return false; return true; }, 1);
  cmp("=", (a, b) => a === b); cmp("<", (a, b) => a < b); cmp(">", (a, b) => a > b); cmp("<=", (a, b) => a <= b); cmp(">=", (a, b) => a >= b);
  const intDiv = (name, f) => def(name, (a, b) => { num(a, name); num(b, name); if (b === 0) throw new SchemeError(name + ": division by zero"); return f(a, b); }, 2, 2);
  intDiv("quotient", (a, b) => Math.trunc(a / b)); intDiv("remainder", (a, b) => a % b); intDiv("truncate-quotient", (a, b) => Math.trunc(a / b)); intDiv("truncate-remainder", (a, b) => a % b);
  intDiv("modulo", (a, b) => ((a % b) + b) % b); intDiv("floor-remainder", (a, b) => ((a % b) + b) % b); intDiv("floor-quotient", (a, b) => Math.floor(a / b));
  def("abs", (a) => Math.abs(num(a, "abs")), 1, 1); def("magnitude", (a) => Math.abs(a), 1, 1);
  def("min", (...a) => Math.min(...a.map((v) => num(v, "min"))), 1); def("max", (...a) => Math.max(...a.map((v) => num(v, "max"))), 1);
  def("gcd", (...a) => a.reduce((x, y) => { x = Math.abs(x); y = Math.abs(y); while (y) [x, y] = [y, x % y]; return x; }, 0));
  def("lcm", (...a) => a.reduce((x, y) => { if (!x || !y) return 0; let g = Math.abs(x), h = Math.abs(y); while (h) [g, h] = [h, g % h]; return Math.abs(x * y) / g; }, 1));
  for (const [n, f] of [["floor", Math.floor], ["ceiling", Math.ceil], ["truncate", Math.trunc], ["sqrt", Math.sqrt], ["exp", Math.exp], ["sin", Math.sin], ["cos", Math.cos], ["tan", Math.tan], ["asin", Math.asin], ["acos", Math.acos]]) def(n, (a) => f(num(a, n)), 1, 1);
  def("round", (a) => { num(a, "round"); const r = Math.round(a); return Math.abs(a % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r; }, 1, 1);
  def("log", (a, b) => (b === undefined ? Math.log(num(a, "log")) : Math.log(a) / Math.log(b)), 1, 2);
  def("atan", (a, b) => (b === undefined ? Math.atan(num(a, "atan")) : Math.atan2(a, b)), 1, 2);
  def("expt", (a, b) => Math.pow(num(a, "expt"), num(b, "expt")), 2, 2);
  def("exact->inexact", (a) => a, 1, 1); def("inexact->exact", (a) => a, 1, 1); def("exact", (a) => Math.round(a), 1, 1); def("inexact", (a) => a, 1, 1);
  def("square", (a) => num(a, "square") * a, 1, 1); def("cube", (a) => a * a * a, 1, 1);
  def("1+", (a) => num(a, "1+") + 1, 1, 1); def("-1+", (a) => num(a, "-1+") - 1, 1, 1); def("1-", (a) => num(a, "1-") - 1, 1, 1);
  def("number?", (a) => typeof a === "number", 1, 1); def("integer?", (a) => typeof a === "number" && Number.isInteger(a), 1, 1);
  def("rational?", (a) => typeof a === "number" && Number.isFinite(a), 1, 1); def("real?", (a) => typeof a === "number", 1, 1);
  def("exact?", (a) => typeof a === "number" && Number.isInteger(a), 1, 1); def("inexact?", (a) => typeof a === "number" && !Number.isInteger(a), 1, 1);
  def("zero?", (a) => num(a, "zero?") === 0, 1, 1); def("positive?", (a) => num(a, "positive?") > 0, 1, 1); def("negative?", (a) => num(a, "negative?") < 0, 1, 1);
  def("odd?", (a) => Math.abs(num(a, "odd?") % 2) === 1, 1, 1); def("even?", (a) => num(a, "even?") % 2 === 0, 1, 1);
  def("number->string", (a, r) => new Str(num(a, "number->string").toString(r || 10)), 1, 2);
  def("string->number", (s, r) => { const t = str(s, "string->number").trim(); const n = r ? parseInt(t, r) : Number(t); return t === "" || Number.isNaN(n) ? false : n; }, 1, 2);
  def("random", (n) => { num(n, "random"); return Number.isInteger(n) ? Math.floor(Math.random() * n) : Math.random() * n; }, 1, 1);
  def("exact-integer?", (a) => typeof a === "number" && Number.isInteger(a), 1, 1);
  def("bitwise-and", (...a) => a.reduce((x, y) => x & y, -1)); def("bitwise-or", (...a) => a.reduce((x, y) => x | y, 0)); def("bitwise-xor", (...a) => a.reduce((x, y) => x ^ y, 0));
  def("arithmetic-shift", (a, n) => (n >= 0 ? a * 2 ** n : Math.floor(a / 2 ** -n)), 2, 2);

  def("not", (a) => a === false, 1, 1);
  def("eq?", (a, b) => a === b || (a instanceof Char && b instanceof Char && a.c === b.c) || (a instanceof Str && b instanceof Str && a.s === "" && b.s === ""), 2, 2);
  def("eqv?", eqv, 2, 2); def("equal?", equal, 2, 2);
  def("boolean?", (a) => typeof a === "boolean", 1, 1); def("symbol?", (a) => a instanceof Sym, 1, 1); def("string?", (a) => a instanceof Str, 1, 1);
  def("char?", (a) => a instanceof Char, 1, 1); def("procedure?", (a) => a instanceof Lambda || a instanceof Prim || a instanceof Cont, 1, 1);
  def("pair?", (a) => a instanceof Pair, 1, 1); def("null?", (a) => a === NIL, 1, 1); def("vector?", (a) => !!(a && a.vec), 1, 1);
  def("list?", (a) => { while (a instanceof Pair) a = a.d; return a === NIL; }, 1, 1);
  def("boolean=?", (a, b) => a === b, 2, 2);
  def("default-object?", (a) => a === undefined, 1, 1);

  def("cons", (a, d) => new Pair(a, d), 2, 2);
  def("car", (p) => pair(p, "car").a, 1, 1); def("cdr", (p) => pair(p, "cdr").d, 1, 1);
  for (const path of ["aa", "ad", "da", "dd", "aaa", "aad", "ada", "add", "daa", "dad", "dda", "ddd", "addd", "dddd"]) {
    const name = "c" + path + "r";
    def(name, (p) => { let v = p; for (let k = path.length - 1; k >= 0; k--) { pair(v, name); v = path[k] === "a" ? v.a : v.d; } return v; }, 1, 1);
  }
  def("set-car!", (p, v) => { pair(p, "set-car!").a = v; return UNSPEC; }, 2, 2); def("set-cdr!", (p, v) => { pair(p, "set-cdr!").d = v; return UNSPEC; }, 2, 2);
  def("list", (...a) => list(a)); def("cons*", (...a) => list(a.slice(0, -1), a[a.length - 1]), 1); def("make-list", (n, v = UNSPEC) => list(new Array(n).fill(v)), 1, 2);
  def("length", (l) => toArr(l).length, 1, 1);
  def("append", (...ls) => { if (!ls.length) return NIL; let r = ls[ls.length - 1]; for (let k = ls.length - 2; k >= 0; k--) r = list(toArr(ls[k]), r); return r; });
  def("reverse", (l) => { let r = NIL; for (const v of toArr(l)) r = new Pair(v, r); return r; }, 1, 1);
  def("list-tail", (l, k) => { for (let i = 0; i < k; i++) l = pair(l, "list-tail").d; return l; }, 2, 2);
  def("list-ref", (l, k) => { const a = toArr(l); idx(k, a.length, "list-ref"); return a[k]; }, 2, 2);
  def("list-copy", (l) => list(toArr(l)), 1, 1); def("last-pair", (l) => { while (l.d instanceof Pair) l = l.d; return l; }, 1, 1);
  def("last", (l) => { const a = toArr(l); if (!a.length) throw new SchemeError("last: empty list"); return a[a.length - 1]; }, 1, 1);
  def("first", (l) => pair(l, "first").a, 1, 1); def("second", (l) => toArr(l)[1], 1, 1); def("third", (l) => toArr(l)[2], 1, 1); def("rest", (l) => pair(l, "rest").d, 1, 1);
  def("iota", (n, s = 0, st = 1) => list(Array.from({ length: n }, (_, k) => s + k * st)), 1, 3);
  def("list-head", (l, k) => list(toArr(l).slice(0, k)), 2, 2); def("take", (l, k) => list(toArr(l).slice(0, k)), 2, 2); def("drop", (l, k) => { for (let i = 0; i < k; i++) l = pair(l, "drop").d; return l; }, 2, 2);
  const mem = (name, eq) => def(name, (x, l, f) => { const e = f ? (a, b) => truthy(apply(f, [a, b])) : eq; for (; l instanceof Pair; l = l.d) if (e(x, l.a)) return l; return false; }, 2, 3);
  mem("memq", (a, b) => a === b); mem("memv", eqv); mem("member", equal);
  const ass = (name, eq) => def(name, (x, l, f) => { const e = f ? (a, b) => truthy(apply(f, [a, b])) : eq; for (; l instanceof Pair; l = l.d) if (l.a instanceof Pair && e(x, l.a.a)) return l.a; return false; }, 2, 3);
  ass("assq", (a, b) => a === b); ass("assv", eqv); ass("assoc", equal);
  def("map", (f, ...ls) => { const as = ls.map((l) => toArr(l)); const n = Math.min(...as.map((a) => a.length)); const r = []; for (let k = 0; k < n; k++) r.push(apply(f, as.map((a) => a[k]))); return list(r); }, 2);
  def("for-each", (f, ...ls) => { const as = ls.map((l) => toArr(l)); const n = Math.min(...as.map((a) => a.length)); for (let k = 0; k < n; k++) apply(f, as.map((a) => a[k])); return UNSPEC; }, 2);
  def("vector-map", (f, v) => ({ vec: v.vec.map((x) => apply(f, [x])) }), 2, 2); def("vector-for-each", (f, v) => { v.vec.forEach((x) => apply(f, [x])); return UNSPEC; }, 2, 2);
  def("append-map", (f, l) => { const parts = toArr(l).map((x) => toArr(apply(f, [x]))); return list(parts.flat()); }, 2, 2);
  def("filter", (f, l) => list(toArr(l).filter((x) => truthy(apply(f, [x])))), 2, 2);
  def("remove", (f, l) => list(toArr(l).filter((x) => !truthy(apply(f, [x])))), 2, 2);
  def("partition", (f, l) => { const a = toArr(l); const y = a.filter((x) => truthy(apply(f, [x]))); return new Values([list(y), list(a.filter((x) => !y.includes(x)))]); }, 2, 2);
  def("delete", (x, l) => list(toArr(l).filter((y) => !equal(x, y))), 2, 3);
  def("delete-duplicates", (l) => { const out = []; for (const x of toArr(l)) if (!out.some((y) => equal(x, y))) out.push(x); return list(out); }, 1, 2);
  def("reduce", (f, init, l) => { const a = toArr(l); if (!a.length) return init; let r = a[0]; for (let k = 1; k < a.length; k++) r = apply(f, [a[k], r]); return r; }, 3, 3);
  def("fold-left", (f, init, ...ls) => { const as = ls.map((l) => toArr(l)); let r = init; for (let k = 0; k < as[0].length; k++) r = apply(f, [r, ...as.map((a) => a[k])]); return r; }, 3);
  def("fold-right", (f, init, ...ls) => { const as = ls.map((l) => toArr(l)); let r = init; for (let k = as[0].length - 1; k >= 0; k--) r = apply(f, [...as.map((a) => a[k]), r]); return r; }, 3);
  def("fold", (f, init, ...ls) => { const as = ls.map((l) => toArr(l)); let r = init; for (let k = 0; k < as[0].length; k++) r = apply(f, [...as.map((a) => a[k]), r]); return r; }, 3);
  def("find", (f, l) => { for (const x of toArr(l)) if (truthy(apply(f, [x]))) return x; return false; }, 2, 2);
  def("find-tail", (f, l) => { for (; l instanceof Pair; l = l.d) if (truthy(apply(f, [l.a]))) return l; return false; }, 2, 2);
  def("any", (f, ...ls) => { const as = ls.map((l) => toArr(l)); for (let k = 0; k < Math.min(...as.map((a) => a.length)); k++) { const r = apply(f, as.map((a) => a[k])); if (truthy(r)) return r; } return false; }, 2);
  def("every", (f, ...ls) => { const as = ls.map((l) => toArr(l)); let r = true; for (let k = 0; k < Math.min(...as.map((a) => a.length)); k++) { r = apply(f, as.map((a) => a[k])); if (!truthy(r)) return false; } return r; }, 2);
  def("count", (f, l) => toArr(l).filter((x) => truthy(apply(f, [x]))).length, 2, 2);
  def("list-index", (f, l) => { const k = toArr(l).findIndex((x) => truthy(apply(f, [x]))); return k < 0 ? false : k; }, 2, 2);
  def("assq-ref", (l, k) => { const p = toArr(l).find((x) => x.a === k); return p ? p.d : false; }, 2, 2);
  const sortImpl = (seq, less) => {
    const a = seq && seq.vec ? [...seq.vec] : toArr(seq);
    const merge = (xs) => { if (xs.length < 2) return xs; const m = xs.length >> 1, l = merge(xs.slice(0, m)), r = merge(xs.slice(m)), o = []; let i = 0, j = 0; while (i < l.length && j < r.length) o.push(truthy(apply(less, [r[j], l[i]])) ? r[j++] : l[i++]); return o.concat(l.slice(i), r.slice(j)); };
    const s = merge(a);
    return seq && seq.vec ? { vec: s } : list(s);
  };
  def("sort", sortImpl, 2, 2); def("list-sort", (less, l) => sortImpl(l, less), 2, 2);
  def("apply", (f, ...a) => { const last = a.pop(); return new TailCall(f, [...a, ...toArr(last)]); }, 2);

  def("symbol->string", (s) => new Str(s.n), 1, 1); def("string->symbol", (s) => S(str(s, "string->symbol")), 1, 1);
  def("symbol-append", (...s) => S(s.map((x) => x.n).join("")), 1);
  let gensym = 0; def("gensym", () => S("g" + ++gensym), 0, 1); def("generate-uninterned-symbol", () => S("g" + ++gensym), 0, 1);
  def("string-length", (s) => [...str(s, "string-length")].length, 1, 1);
  def("string-ref", (s, k) => { const a = [...str(s, "string-ref")]; idx(k, a.length, "string-ref"); return new Char(a[k]); }, 2, 2);
  def("substring", (s, a, b) => { const x = [...str(s, "substring")]; const e = b === undefined ? x.length : b; if (a < 0 || e > x.length || a > e) throw new SchemeError(`substring: range ${a} to ${e} is out of range`); return new Str(x.slice(a, e).join("")); }, 2, 3);
  def("string-append", (...a) => new Str(a.map((s) => str(s, "string-append")).join("")));
  def("string", (...a) => new Str(a.map((x) => show(x, false)).join("")));
  def("make-string", (n, c) => new Str((c ? c.c : " ").repeat(n)), 1, 2);
  def("string-copy", (s, a = 0, b) => new Str([...str(s, "string-copy")].slice(a, b).join("")), 1, 3);
  def("string=?", (a, b) => str(a, "string=?") === str(b, "string=?"), 2, 2); def("string<?", (a, b) => str(a, "string<?") < str(b, "string<?"), 2, 2); def("string>?", (a, b) => str(a, "string>?") > str(b, "string>?"), 2, 2);
  def("string<=?", (a, b) => str(a, "string<=?") <= str(b, "string<=?"), 2, 2); def("string>=?", (a, b) => str(a, "string>=?") >= str(b, "string>=?"), 2, 2);
  def("string-ci=?", (a, b) => str(a, "string-ci=?").toLowerCase() === str(b, "string-ci=?").toLowerCase(), 2, 2);
  def("string-upcase", (s) => new Str(str(s, "string-upcase").toUpperCase()), 1, 1); def("string-downcase", (s) => new Str(str(s, "string-downcase").toLowerCase()), 1, 1);
  def("string-index", (s, p) => { const a = [...str(s, "string-index")]; const k = a.findIndex((c) => (p instanceof Char ? c === p.c : truthy(apply(p, [new Char(c)])))); return k < 0 ? false : k; }, 2, 2);
  def("string-search-forward", (pat, s, start) => { const k = str(s, "string-search-forward").indexOf(str(pat, "string-search-forward"), start); return k < 0 ? false : k; }, 3, 3);
  def("string-contains", (s, pat) => { const k = str(s, "string-contains").indexOf(str(pat, "string-contains")); return k < 0 ? false : k; }, 2, 2);
  def("string-prefix?", (p, s) => str(s, "string-prefix?").startsWith(str(p, "string-prefix?")), 2, 2); def("string-suffix?", (p, s) => str(s, "string-suffix?").endsWith(str(p, "string-suffix?")), 2, 2);
  def("string-null?", (s) => str(s, "string-null?") === "", 1, 1);
  def("string-reverse", (s) => new Str([...str(s, "string-reverse")].reverse().join("")), 1, 1);
  def("string-trim", (s) => new Str(str(s, "string-trim").trim()), 1, 2); def("string-pad-left", (s, n, c) => new Str(str(s, "string-pad-left").slice(-n).padStart(n, c ? c.c : " ")), 2, 3);
  def("string-pad-right", (s, n, c) => new Str(str(s, "string-pad-right").slice(0, n).padEnd(n, c ? c.c : " ")), 2, 3);
  def("string-join", (l, d) => new Str(toArr(l).map((s) => str(s, "string-join")).join(d === undefined ? " " : str(d, "string-join"))), 1, 2);
  def("string-split", (s, d) => list(str(s, "string-split").split(d instanceof Char ? d.c : d instanceof Str ? d.s : " ").map((x) => new Str(x))), 1, 2);
  def("string->list", (s) => list([...str(s, "string->list")].map((c) => new Char(c))), 1, 3);
  def("list->string", (l) => new Str(toArr(l).map((c) => c.c).join("")), 1, 1);
  def("string->vector", (s) => ({ vec: [...str(s, "string->vector")].map((c) => new Char(c)) }), 1, 1);
  def("string-for-each", (f, s) => { for (const c of str(s, "string-for-each")) apply(f, [new Char(c)]); return UNSPEC; }, 2, 2);
  def("string-map", (f, s) => new Str([...str(s, "string-map")].map((c) => apply(f, [new Char(c)]).c).join("")), 2, 2);
  def("string-count", (s, p) => [...str(s, "string-count")].filter((c) => (p instanceof Char ? c === p.c : truthy(apply(p, [new Char(c)])))).length, 2, 2);
  def("char->integer", (c) => c.c.codePointAt(0), 1, 1); def("integer->char", (n) => new Char(String.fromCodePoint(n)), 1, 1);
  def("char-upcase", (c) => new Char(c.c.toUpperCase()), 1, 1); def("char-downcase", (c) => new Char(c.c.toLowerCase()), 1, 1);
  def("char-alphabetic?", (c) => /\p{L}/u.test(c.c), 1, 1); def("char-numeric?", (c) => /\p{Nd}/u.test(c.c), 1, 1); def("char-whitespace?", (c) => /\s/.test(c.c), 1, 1);
  def("char-upper-case?", (c) => /\p{Lu}/u.test(c.c), 1, 1); def("char-lower-case?", (c) => /\p{Ll}/u.test(c.c), 1, 1);
  def("char->digit", (c) => (/\d/.test(c.c) ? Number(c.c) : false), 1, 2); def("digit->char", (n) => new Char(String(n)), 1, 2); def("digit-value", (c) => (/\d/.test(c.c) ? Number(c.c) : false), 1, 1);
  for (const [n, f] of [["char=?", (a, b) => a === b], ["char<?", (a, b) => a < b], ["char>?", (a, b) => a > b], ["char<=?", (a, b) => a <= b], ["char>=?", (a, b) => a >= b]]) def(n, (a, b) => f(a.c, b.c), 2, 2);

  def("vector", (...a) => ({ vec: a })); def("make-vector", (n, v = false) => ({ vec: new Array(n).fill(v) }), 1, 2);
  def("vector-length", (v) => v.vec.length, 1, 1);
  def("vector-ref", (v, k) => { if (!(v && v.vec)) throw new SchemeError("vector-ref: not a vector: " + show(v, true)); idx(k, v.vec.length, "vector-ref"); return v.vec[k]; }, 2, 2);
  def("vector-set!", (v, k, x) => { if (!(v && v.vec)) throw new SchemeError("vector-set!: not a vector: " + show(v, true)); idx(k, v.vec.length, "vector-set!"); v.vec[k] = x; return UNSPEC; }, 3, 3);
  def("vector->list", (v) => list(v.vec), 1, 3); def("list->vector", (l) => ({ vec: toArr(l) }), 1, 1);
  def("vector-fill!", (v, x) => { v.vec.fill(x); return UNSPEC; }, 2, 2); def("vector-grow", (v, n) => ({ vec: [...v.vec, ...new Array(n - v.vec.length).fill(false)] }), 2, 2);
  def("subvector", (v, a, b) => ({ vec: v.vec.slice(a, b) }), 3, 3); def("vector-copy", (v, a, b) => ({ vec: v.vec.slice(a, b) }), 1, 3);
  def("vector-append", (...vs) => ({ vec: vs.flatMap((v) => v.vec) }));
  def("vector-binary-search", (v, key, cmp) => { let lo = 0, hi = v.vec.length - 1; while (lo <= hi) { const m = (lo + hi) >> 1; const c = apply(cmp, [key, v.vec[m]]); if (c === 0) return v.vec[m]; if (c < 0) hi = m - 1; else lo = m + 1; } return false; }, 3, 3);

  // hash tables (several common names)
  for (const n of ["make-hash-table", "make-equal-hash-table", "make-strong-eqv-hash-table", "make-string-hash-table", "make-eqv-hash-table", "make-eq-hash-table"]) def(n, () => new Map());
  def("hash-table?", (h) => h instanceof Map, 1, 1);
  def("hash-table-set!", (h, k, v) => { h.set(key(k), [k, v]); return UNSPEC; }, 3, 3); def("hash-table/put!", (h, k, v) => { h.set(key(k), [k, v]); return UNSPEC; }, 3, 3);
  def("hash-table-ref", (h, k, fail) => { const e = h.get(key(k)); if (e) return e[1]; if (fail === undefined) throw new SchemeError("hash-table-ref: key not found: " + show(k, true)); return new TailCall(fail, []); }, 2, 3);
  def("hash-table-ref/default", (h, k, d) => { const e = h.get(key(k)); return e ? e[1] : d; }, 3, 3); def("hash-table/get", (h, k, d) => { const e = h.get(key(k)); return e ? e[1] : d; }, 3, 3);
  def("hash-table-delete!", (h, k) => { h.delete(key(k)); return UNSPEC; }, 2, 2); def("hash-table/remove!", (h, k) => { h.delete(key(k)); return UNSPEC; }, 2, 2);
  def("hash-table-contains?", (h, k) => h.has(key(k)), 2, 2); def("hash-table-exists?", (h, k) => h.has(key(k)), 2, 2);
  def("hash-table-count", (h) => h.size, 1, 1); def("hash-table-size", (h) => h.size, 1, 1); def("hash-table/count", (h) => h.size, 1, 1);
  def("hash-table-keys", (h) => list([...h.values()].map((e) => e[0])), 1, 1); def("hash-table/key-list", (h) => list([...h.values()].map((e) => e[0])), 1, 1);
  def("hash-table-values", (h) => list([...h.values()].map((e) => e[1])), 1, 1); def("hash-table/datum-list", (h) => list([...h.values()].map((e) => e[1])), 1, 1);
  def("hash-table->alist", (h) => list([...h.values()].map((e) => new Pair(e[0], e[1]))), 1, 1);
  def("hash-table-walk", (h, f) => { for (const e of [...h.values()]) apply(f, [e[0], e[1]]); return UNSPEC; }, 2, 2);
  def("hash-table-update!", (h, k, f, d) => { const e = h.get(key(k)); let cur; if (e) cur = e[1]; else if (d === undefined) throw new SchemeError("hash-table-update!: key not found: " + show(k, true)); else cur = apply(d, []); h.set(key(k), [k, apply(f, [cur])]); return UNSPEC; }, 3, 4);
  def("hash-table-update!/default", (h, k, f, d) => { const e = h.get(key(k)); h.set(key(k), [k, apply(f, [e ? e[1] : d])]); return UNSPEC; }, 4, 4);
  def("hash-table-clear!", (h) => { h.clear(); return UNSPEC; }, 1, 1);
  def("hash-table-copy", (h) => new Map(h), 1, 2);

  def("display", (v) => { emit(show(v, false)); return UNSPEC; }, 1, 2);
  def("write", (v) => { emit(show(v, true)); return UNSPEC; }, 1, 2);
  def("write-string", (v) => { emit(show(v, false)); return UNSPEC; }, 1, 2); def("write-char", (v) => { emit(v.c); return UNSPEC; }, 1, 2);
  def("write-line", (v) => { emit(show(v, true) + "\n"); return UNSPEC; }, 1, 2);
  def("newline", () => { emit("\n"); return UNSPEC; }, 0, 1); def("fresh-line", () => UNSPEC, 0, 1);
  def("print", (...a) => { emit(a.map((v) => show(v, false)).join(" ") + "\n"); return UNSPEC; });
  def("pp", (v) => { emit(show(v, true) + "\n"); return UNSPEC; }, 1, 2);
  def("read-line", (p) => { flush(); if (!io.inputSync) throw new SchemeError("read-line needs Full mode (see the status bar)"); const v = io.inputSync(p === undefined ? "" : show(p, false)); return v === null ? { eof: true } : new Str(v); }, 0, 1);
  def("read", () => { flush(); if (!io.inputSync) throw new SchemeError("read needs Full mode (see the status bar)"); const v = io.inputSync(""); if (v === null) return { eof: true }; const f = read(v); return f.length ? f[0].d : { eof: true }; }, 0, 1);
  def("eof-object", () => ({ eof: true }), 0, 0); def("eof-object?", (v) => !!(v && v.eof), 1, 1);
  def("runtime", () => performance.now() / 1000, 0, 0); def("real-time", () => Date.now(), 0, 0); def("current-time", () => Math.floor(Date.now() / 1000), 0, 0);
  def("current-milliseconds", () => Date.now(), 0, 0);
  def("exit", (c) => { flush(); const e = new Error("exit"); e.exitCode = c === undefined || c === true ? 0 : c === false ? 1 : c; throw e; }, 0, 1);
  def("void", () => UNSPEC); def("unspecific", () => UNSPEC, 0, 0);
  def("error", (msg, ...irr) => { throw new SchemeError(msg instanceof Str ? msg.s : show(msg, false), irr, undefined); }, 1);
  def("raise", (v) => { throw new SchemeError(v && v.isError ? v.vals[0].s : "Uncaught exception: " + show(v, true), [], v); }, 1, 1);
  def("raise-continuable", (v) => { throw new SchemeError("Uncaught exception: " + show(v, true), [], v); }, 1, 1);
  def("error-object?", (v) => !!(v && v.isError), 1, 1); def("error?", (v) => !!(v && v.isError), 1, 1);
  def("error-object-message", (v) => (v && v.isError ? v.vals[0] : new Str(show(v, false))), 1, 1); def("condition/report-string", (v) => (v && v.isError ? v.vals[0] : new Str(show(v, false))), 1, 1);
  def("error-object-irritants", (v) => (v && v.isError ? v.vals[1] : NIL), 1, 1); def("error-message", (v) => v.vals[0], 1, 1);
  def("with-exception-handler", (handler, thunk) => {
    try { return apply(thunk, []); }
    catch (e) {
      if (!(e instanceof SchemeError)) throw e;
      const payload = e.payload !== undefined ? e.payload : errObj(e);
      const r = apply(handler, [payload]);
      // handlers for `raise` should not return; for errors the program stops
      throw new SchemeError("Handler returned from a non-continuable exception: " + (payload.isError ? payload.vals[0].s : show(payload, true)), [], payload);
    }
  }, 2, 2);
  def("call-with-current-continuation", (f) => {
    const k = new Cont();
    try { return apply(f, [k]); }
    catch (e) { if (e instanceof Throw && e.k === k) return e.vals.length === 1 ? e.vals[0] : new Values(e.vals); throw e; }
  }, 1, 1);
  global.vars.set(S("call/cc"), global.vars.get(S("call-with-current-continuation")));
  def("within-continuation", (k, th) => { throw new Throw(k, [apply(th, [])]); }, 2, 2);
  def("dynamic-wind", (before, thunk, after) => { apply(before, []); try { return apply(thunk, []); } finally { apply(after, []); } }, 3, 3);
  def("values", (...a) => (a.length === 1 ? a[0] : new Values(a)));
  def("call-with-values", (producer, consumer) => { const v = apply(producer, []); return new TailCall(consumer, v instanceof Values ? v.v : [v]); }, 2, 2);
  def("force", force, 1, 1); def("make-parameter", (v) => { let cur = v; return new Prim("parameter", (...a) => (a.length ? ((cur = a[0]), UNSPEC) : cur), 0, 1); }, 1, 2);
  def("promise?", (p) => !!(p && p.promise), 1, 1);
  def("stream-car", (s) => pair(s, "stream-car").a, 1, 1); def("stream-cdr", (s) => force(pair(s, "stream-cdr").d), 1, 1);
  def("stream-pair?", (s) => s instanceof Pair && !!(s.d && s.d.promise), 1, 1); def("stream-null?", (s) => s === NIL, 1, 1); def("empty-stream?", (s) => s === NIL, 1, 1);
  global.vars.set(S("the-empty-stream"), NIL); global.vars.set(S("stream-nil"), NIL);
  def("stream-head", (s, n) => { const o = []; for (let k = 0; k < n; k++) { o.push(s.a); s = force(s.d); } return list(o); }, 2, 2);
  def("stream-tail", (s, n) => { for (let k = 0; k < n; k++) s = force(s.d); return s; }, 2, 2);
  def("eval", (x, e) => ev(x, global), 1, 2); def("interaction-environment", () => global, 0, 0); def("system-global-environment", () => global, 0, 0);
  global.vars.set(S("system-global-environment"), global); global.vars.set(S("user-initial-environment"), global);
  def("boolean=?", (a, b) => a === b, 2, 2);
  def("assertion-violation", (who, msg, ...irr) => { throw new SchemeError(show(msg, false), irr); }, 2);
  def("list-set!", (l, k, v) => { for (let i = 0; i < k; i++) l = l.d; l.a = v; return UNSPEC; }, 3, 3);
  def("string-builder", () => { let s = ""; return new Prim("string-builder", (x) => { if (x === undefined) return new Str(s); s += x instanceof Char ? x.c : show(x, false); return UNSPEC; }, 0, 1); }, 0, 1);
  def("assq-set!", () => UNSPEC); def("exact-rational?", (a) => typeof a === "number", 1, 1);
  def("char-ascii?", (c) => c.c.charCodeAt(0) < 128, 1, 1);
  def("boolean", (a) => truthy(a), 1, 1);
  def("string-search-all", (pat, s) => { const o = []; let k = -1; while ((k = s.s.indexOf(pat.s, k + 1)) >= 0) o.push(k); return list(o); }, 2, 2);
  def("number->string-padded", (n, w) => new Str(String(n).padStart(w, "0")), 2, 2);
  def("list-tabulate", (n, f) => list(Array.from({ length: n }, (_, k) => apply(f, [k]))), 2, 2); def("make-initialized-list", (n, f) => list(Array.from({ length: n }, (_, k) => apply(f, [k]))), 2, 2);
  def("build-list", (n, f) => list(Array.from({ length: n }, (_, k) => apply(f, [k]))), 2, 2);
  def("vector-count", (f, v) => v.vec.filter((x) => truthy(apply(f, [x]))).length, 2, 2);
  def("char-ci=?", (a, b) => a.c.toLowerCase() === b.c.toLowerCase(), 2, 2);
  def("exact->string", (a) => new Str(show(a, true)), 1, 1);
  def("assertion", () => UNSPEC);
  def("flatten", (l) => { const o = []; const go = (x) => { if (x === NIL) return; if (x instanceof Pair) { go(x.a); go(x.d); } else o.push(x); }; go(l); return list(o); }, 1, 1);

  // Scheme-level prelude for a few conveniences that are easiest to write in Scheme
  const prelude = `
    (define (caar-safe x) (car (car x)))
    (define (call-with-output-string f)
      (let ((sb (string-builder))) (f sb) (sb)))
    (define (assert-equal a b) (if (equal? a b) #t (error "Assertion failed: expected" b "got" a)))
    (define (char-ascii-digit? c) (and (char>=? c #\\0) (char<=? c #\\9)))
  `;
  for (const f of read(prelude)) ev(f.d, global);

  const resolve = (p) => {
    const norm = (s) => s.replace(/^\.\//, "");
    for (const c of [p, p + ".scm", p + ".ss", p + ".sld"]) if (files[norm(c)] !== undefined) return norm(c);
    return null;
  };
  def("load", (f) => { const p = resolve(str(f, "load")); if (!p) throw new SchemeError("load: no such file: " + f.s); runSource(p); return UNSPEC; }, 1, 1);
  const place = new Map(); let curFile = entry;
  function runSource(path) {
    if (loaded.has(path)) return;
    loaded.add(path); curFile = path;
    const forms = read(files[path]);
    for (const f of forms) {
      place.set(path, f.line);
      ev(f.d, global);
    }
  }

  try {
    if (files[entry] === undefined) throw new SchemeError("No such file: " + entry);
    runSource(entry);
    flush();
    return 0;
  } catch (e) {
    flush();
    if (e && e.exitCode !== undefined) return e.exitCode;
    if (e instanceof Throw) { io.err("Continuation invoked outside of its extent\n"); return 1; }
    if (e instanceof RangeError) { io.err("Error: recursion went too deep. Use a loop, or make the recursive call the last thing the function does (a tail call)\n"); return 1; }
    if (e instanceof SchemeError) {
      const extra = e.irritants.length ? " " + e.irritants.map((v) => show(v, true)).join(" ") : "";
      io.err(`Error: ${e.message}${extra}\nIn ${curFile}, near line ${place.get(curFile) || 1}\n`);
      return 1;
    }
    throw e;
  }
}
export { read as readScheme, show as showScheme };
