// A Prolog interpreter that runs on your device (.pro and .prolog files). It follows SWI-Prolog closely enough for
// teaching programs: facts and rules, backtracking, cut, if-then-else, negation, exceptions (catch/throw), assert and
// retract, DCG rules (-->), operators (op/3), strings, big integers, findall/bagof/setof, format/2, assoc lists and the
// usual list library. Files can start with directives (:- initialization(main).) and may contain queries (?- goal.),
// whose answers are printed like the SWI-Prolog prompt does.
// runProlog({ files, entry, io }) with io = { out(text), err(text), input(prompt) -> Promise<string|null> }.

/* ------------------------------------------------------------------ terms */
const VAR = 0, ATOM = 1, INT = 2, FLT = 3, STR = 4, CMP = 5;
let varCounter = 0;
const atoms = new Map();
const mkAtom = (n) => { let a = atoms.get(n); if (!a) { a = { k: ATOM, n }; atoms.set(n, a); } return a; };
const mkVar = () => ({ k: VAR, ref: null, id: ++varCounter, name: null });
const mkInt = (v) => ({ k: INT, v: typeof v === "bigint" ? v : BigInt(v) });
const mkFlt = (v) => ({ k: FLT, v });
const mkStr = (v) => ({ k: STR, v });
const mkCmp = (n, a) => ({ k: CMP, n, a });
const NIL = mkAtom("[]"), TRUE = mkAtom("true"), FALSE = mkAtom("false"), EMPTY_BLOCK = mkAtom("{}"), MINUS = mkAtom("-");
const cons = (h, t) => mkCmp(".", [h, t]);
const list = (arr, tail = NIL) => { let l = tail; for (let i = arr.length - 1; i >= 0; i--) l = cons(arr[i], l); return l; };
const deref = (t) => { while (t.k === VAR && t.ref) t = t.ref; return t; };
const isCallable = (t) => t.k === ATOM || t.k === CMP;
const isList = (t) => { t = deref(t); while (t.k === CMP && t.n === "." && t.a.length === 2) t = deref(t.a[1]); return t === NIL; };
const keyOf = (t) => (t.k === ATOM ? t.n + "/0" : t.n + "/" + t.a.length);
const mk = (n, ...a) => mkCmp(n, a);

class PrologError extends Error { constructor(term) { super("prolog error"); this.term = term; } }
class Halt extends Error { constructor(code) { super("halt"); this.code = code; } }
const err = (formal, ctx) => new PrologError(mk("error", formal, ctx || mkVar()));
const instErr = () => err(mkAtom("instantiation_error"));
const typeErr = (type, culprit) => err(mk("type_error", mkAtom(type), culprit));
const domErr = (d, culprit) => err(mk("domain_error", mkAtom(d), culprit));
const existErr = (kind, what) => err(mk("existence_error", mkAtom(kind), what));
const permErr = (action, type, culprit) => err(mk("permission_error", mkAtom(action), mkAtom(type), culprit));
const reprErr = (what) => err(mk("representation_error", mkAtom(what)));
const evalErr = (what) => err(mk("evaluation_error", mkAtom(what)));

/* ------------------------------------------------------------------ trail & unification */
const trail = [];
function bind(v, t) { v.ref = t; trail.push(v); }
function untrail(to) { while (trail.length > to) { const e = trail.pop(); if (typeof e === "function") e(); else e.ref = null; } }
function unify(a, b) {
  for (;;) {
    a = deref(a); b = deref(b);
    if (a === b) return true;
    if (a.k === VAR) { bind(a, b); return true; }
    if (b.k === VAR) { bind(b, a); return true; }
    if (a.k !== b.k) return false;
    switch (a.k) {
      case INT: case FLT: case STR: return a.v === b.v;
      case CMP: {
        if (a.n !== b.n || a.a.length !== b.a.length) return false;
        const n = a.a.length;
        for (let i = 0; i < n - 1; i++) if (!unify(a.a[i], b.a[i])) return false;
        a = a.a[n - 1]; b = b.a[n - 1]; continue;
      }
      default: return false;
    }
  }
}
function copyTerm(t, map = new Map()) {
  t = deref(t);
  if (t.k === VAR) { let v = map.get(t); if (!v) { v = mkVar(); map.set(t, v); } return v; }
  if (t.k !== CMP) return t;
  // iterate along the last argument so long lists do not overflow the stack
  const head = mkCmp(t.n, new Array(t.a.length)); let cur = head, src = t;
  for (;;) {
    const n = src.a.length;
    for (let i = 0; i < n - 1; i++) cur.a[i] = copyTerm(src.a[i], map);
    const last = deref(src.a[n - 1]);
    if (last.k === CMP) { const nx = mkCmp(last.n, new Array(last.a.length)); cur.a[n - 1] = nx; cur = nx; src = last; }
    else { cur.a[n - 1] = last.k === VAR ? copyTerm(last, map) : last; break; }
  }
  return head;
}
/** Fully dereferenced copy that keeps variables (used for exceptions and findall results). */
const resolve = (t) => copyTerm(t);
function termVars(t, acc = [], seen = new Set()) {
  for (;;) {
    t = deref(t);
    if (t.k === VAR) { if (!seen.has(t)) { seen.add(t); acc.push(t); } return acc; }
    if (t.k !== CMP) return acc;
    const n = t.a.length;
    for (let i = 0; i < n - 1; i++) termVars(t.a[i], acc, seen);
    t = t.a[n - 1];
  }
}
function isGround(t) {
  for (;;) {
    t = deref(t);
    if (t.k === VAR) return false;
    if (t.k !== CMP) return true;
    const n = t.a.length;
    for (let i = 0; i < n - 1; i++) if (!isGround(t.a[i])) return false;
    t = t.a[n - 1];
  }
}
const ord = (t) => (t.k === VAR ? 0 : t.k === FLT || t.k === INT ? 1 : t.k === ATOM ? 3 : t.k === STR ? 4 : 5);
function compare(a, b) {
  for (;;) {
    a = deref(a); b = deref(b);
    if (a === b) return 0;
    const oa = ord(a), ob = ord(b);
    if (oa !== ob) return oa < ob ? -1 : 1;
    switch (oa) {
      case 0: return a.id < b.id ? -1 : 1;
      case 1: { const x = a.k === INT ? Number(a.v) : a.v, y = b.k === INT ? Number(b.v) : b.v;
        if (a.k === INT && b.k === INT) return a.v < b.v ? -1 : a.v > b.v ? 1 : 0;
        if (x < y) return -1; if (x > y) return 1; return a.k === b.k ? 0 : a.k === FLT ? -1 : 1; }
      case 3: return a.n < b.n ? -1 : a.n > b.n ? 1 : 0;
      case 4: return a.v < b.v ? -1 : a.v > b.v ? 1 : 0;
      default: {
        if (a.a.length !== b.a.length) return a.a.length < b.a.length ? -1 : 1;
        if (a.n !== b.n) return a.n < b.n ? -1 : 1;
        const n = a.a.length;
        for (let i = 0; i < n - 1; i++) { const c = compare(a.a[i], b.a[i]); if (c) return c; }
        a = a.a[n - 1]; b = b.a[n - 1];
      }
    }
  }
}
/** A Prolog list to a JS array (throws on partial or improper lists). */
function listToArray(t) {
  const out = []; t = deref(t);
  while (t.k === CMP && t.n === "." && t.a.length === 2) { out.push(t.a[0]); t = deref(t.a[1]); }
  if (t.k === VAR) throw instErr();
  if (t !== NIL) throw typeErr("list", t);
  return out;
}

/* ------------------------------------------------------------------ operators */
const defaultOps = () => {
  const m = { prefix: new Map(), infix: new Map(), postfix: new Map() };
  const add = (p, type, names) => { for (const n of names.split(" ")) (type.length === 2 ? (type[0] === "f" ? m.prefix : m.postfix) : m.infix).set(n, { p, type }); };
  add(1200, "xfx", ":- -->"); add(1200, "fx", ":- ?-"); add(1100, "xfy", "; |"); add(1105, "xfy", "|"); add(1050, "xfy", "-> *->");
  add(1000, "xfy", ","); add(990, "xfx", ":="); add(900, "fy", "\\+");
  add(700, "xfx", "= \\= == \\== @< @> @=< @>= =.. is =:= =\\= < > =< >= >:< :< as");
  add(600, "xfy", ":"); add(500, "yfx", "+ - /\\ \\/ xor"); add(400, "yfx", "* / // mod rem << >> div rdiv divmod");
  add(200, "xfx", "**"); add(200, "xfy", "^"); add(200, "fy", "- + \\"); add(100, "yfx", "."); add(1, "fx", "$");
  add(1150, "fx", "dynamic discontiguous initialization meta_predicate module_transparent multifile public thread_local table");
  return m;
};

/* ------------------------------------------------------------------ reader */
const SYM = "+-*/\\^<>=~:.?@#&$";
const isAlnum = (c) => /[\p{L}\p{N}_]/u.test(c);
class Lexer {
  constructor(text, flags) { this.s = text; this.i = 0; this.flags = flags; this.line = 1; }
  error(msg) { throw err(mk("syntax_error", mkAtom(msg)), mk("line", mkInt(this.line))); }
  skip() {
    const s = this.s;
    for (;;) {
      const c = s[this.i];
      if (c === undefined) return;
      if (c === "\n") { this.line++; this.i++; }
      else if (/\s/.test(c)) this.i++;
      else if (c === "%") { while (this.i < s.length && s[this.i] !== "\n") this.i++; }
      else if (c === "/" && s[this.i + 1] === "*") { const e = s.indexOf("*/", this.i + 2); const stop = e < 0 ? s.length : e + 2; for (let j = this.i; j < stop; j++) if (s[j] === "\n") this.line++; this.i = stop; }
      else return;
    }
  }
  /** Next token: { t: kind, v, layoutBefore } kinds: atom qatom var int float str bq punct end eof */
  next() {
    const before = this.i; this.skip();
    const layout = this.i > before, s = this.s, st = this.i, c = s[st];
    if (c === undefined) return { t: "eof", layout };
    if (/\d/.test(c)) return this.number(layout);
    if (c === "_" || /\p{Lu}/u.test(c)) { let j = st; while (j < s.length && isAlnum(s[j])) j++; this.i = j; return { t: "var", v: s.slice(st, j), layout }; }
    if (/\p{L}/u.test(c)) { let j = st; while (j < s.length && isAlnum(s[j])) j++; this.i = j; return { t: "atom", v: s.slice(st, j), layout }; }
    if (c === "'") return { t: "qatom", v: this.quoted("'"), layout };
    if (c === '"') return { t: "str", v: this.quoted('"'), layout };
    if (c === "`") return { t: "bq", v: this.quoted("`"), layout };
    if ("()[]{},|".includes(c)) { this.i++; return { t: "punct", v: c, layout }; }
    if (c === "!" || c === ";") { this.i++; return { t: "atom", v: c, layout }; }
    if (c === "." && (s[st + 1] === undefined || /\s|%/.test(s[st + 1]))) { this.i++; return { t: "end", layout }; }
    if (SYM.includes(c)) { let j = st; while (j < s.length && SYM.includes(s[j])) j++; this.i = j; return { t: "atom", v: s.slice(st, j), layout }; }
    this.i++; this.error(`illegal character ${c}`);
  }
  quoted(q) {
    const s = this.s; let i = this.i + 1, out = "";
    for (;;) {
      const c = s[i];
      if (c === undefined) { this.i = i; this.error("end of file in quoted"); }
      if (c === q) { if (s[i + 1] === q) { out += q; i += 2; continue; } i++; break; }
      if (c === "\\") {
        const d = s[i + 1]; i += 2;
        switch (d) {
          case "n": out += "\n"; break; case "t": out += "\t"; break; case "r": out += "\r"; break; case "a": out += "\x07"; break; case "b": out += "\b"; break;
          case "f": out += "\f"; break; case "v": out += "\v"; break; case "0": case "1": case "2": case "3": case "4": case "5": case "6": case "7": {
            let o = d; while (/[0-7]/.test(s[i])) o += s[i++]; if (s[i] === "\\") i++; out += String.fromCodePoint(parseInt(o, 8)); break; }
          case "x": { let h = ""; while (/[0-9a-fA-F]/.test(s[i])) h += s[i++]; if (s[i] === "\\") i++; out += String.fromCodePoint(parseInt(h, 16)); break; }
          case "u": out += String.fromCodePoint(parseInt(s.slice(i, i + 4), 16)); i += 4; break;
          case "\n": this.line++; break; case "e": out += "\x1b"; break; case "s": out += " "; break;
          default: out += d;
        }
        continue;
      }
      if (c === "\n") this.line++;
      out += c; i++;
    }
    this.i = i; return out;
  }
  number(layout) {
    const s = this.s, st = this.i; let m;
    if (s[st] === "0" && s[st + 1] === "'") {
      const c = s[st + 2];
      if (c === "\\") { this.i = st + 1; const save = this.s; const q = this.quoted("'"); void save; return { t: "int", v: BigInt(q.codePointAt(0)), layout }; }
      if (c === "'" && s[st + 3] === "'") { this.i = st + 4; return { t: "int", v: 39n, layout }; }
      if (c !== undefined) { const cp = s.codePointAt(st + 2); this.i = st + 2 + (cp > 0xffff ? 2 : 1); return { t: "int", v: BigInt(cp), layout }; }
    }
    if ((m = /^0x[0-9a-fA-F]+/.exec(s.slice(st, st + 40)))) { this.i = st + m[0].length; return { t: "int", v: BigInt(m[0]), layout }; }
    if ((m = /^0o[0-7]+/.exec(s.slice(st, st + 40)))) { this.i = st + m[0].length; return { t: "int", v: BigInt(m[0]), layout }; }
    if ((m = /^0b[01]+/.exec(s.slice(st, st + 80)))) { this.i = st + m[0].length; return { t: "int", v: BigInt(m[0]), layout }; }
    m = /^\d[\d_]*(?:\.\d+)?(?:[eE][-+]?\d+)?/.exec(s.slice(st, st + 400));
    let txt = m[0];
    if (/^\d+'/.test(s.slice(st, st + 4))) { const r = /^(\d+)'([0-9a-zA-Z]+)/.exec(s.slice(st, st + 100)); if (r && +r[1] >= 2 && +r[1] <= 36) { this.i = st + r[0].length; let v = 0n; for (const ch of r[2].toLowerCase()) v = v * BigInt(r[1]) + BigInt(parseInt(ch, 36)); return { t: "int", v, layout }; } }
    this.i = st + txt.length; txt = txt.replace(/_/g, "");
    return /[.eE]/.test(txt) ? { t: "float", v: parseFloat(txt), layout } : { t: "int", v: BigInt(txt), layout };
  }
}
class Reader {
  constructor(text, I) { this.lx = new Lexer(text, I.flags); this.I = I; this.tok = null; this.varMap = null; this.peeked = null; }
  peek() { return (this.peeked ||= this.lx.next()); }
  take() { const t = this.peek(); this.peeked = null; this.last = t; return t; }
  /** Read one clause or term; returns null at end of file. */
  readTerm() {
    this.varMap = new Map(); this.varList = [];
    const t = this.peek();
    if (t.t === "eof") return null;
    try {
      const term = this.parse(1200);
      const e = this.take();
      if (e.t !== "end") this.lx.error("operator expected");
      return term;
    } catch (e) {
      // skip to the end of this clause so the next one can still be read
      if (e instanceof PrologError) { const wasEnd = this.last && (this.last.t === "end" || this.last.t === "eof") && !this.peeked; this.peeked = null; for (; !wasEnd;) { try { const t = this.lx.next(); if (t.t === "end" || t.t === "eof") break; } catch (_) { /* keep skipping */ } } }
      throw e;
    }
  }
  isTermStart(t) {
    if (t.t === "end" || t.t === "eof") return false;
    if (t.t === "punct") return "([{".includes(t.v);
    if (t.t === "atom") { const o = this.I.ops; if (o.infix.has(t.v) && !o.prefix.has(t.v)) return false; }
    return true;
  }
  parse(max) {
    let left, leftP = 0;
    const t = this.take();
    switch (t.t) {
      case "int": left = mkInt(t.v); break;
      case "float": left = mkFlt(t.v); break;
      case "var": {
        if (t.v === "_") left = mkVar();
        else { left = this.varMap.get(t.v); if (!left) { left = mkVar(); left.name = t.v; this.varMap.set(t.v, left); this.varList.push([t.v, left]); } }
        break;
      }
      case "str": left = this.I.flags.double_quotes === "codes" ? list([...t.v].map((c) => mkInt(c.codePointAt(0)))) : this.I.flags.double_quotes === "chars" ? list([...t.v].map((c) => mkAtom(c))) : this.I.flags.double_quotes === "atom" ? mkAtom(t.v) : mkStr(t.v); break;
      case "bq": left = list([...t.v].map((c) => mkInt(c.codePointAt(0)))); break;
      case "punct": {
        if (t.v === "(") { left = this.parse(1200); this.expect(")"); }
        else if (t.v === "[") {
          if (this.peek().t === "punct" && this.peek().v === "]") { this.take(); left = this.atomOrCompound("[]", false); }
          else {
            const items = [this.parse(999)]; let tail = NIL;
            for (;;) { const n = this.take(); if (n.t === "punct" && n.v === ",") items.push(this.parse(999)); else if (n.t === "punct" && n.v === "|") { tail = this.parse(999); this.expect("]"); break; } else if (n.t === "punct" && n.v === "]") break; else this.lx.error("illegal start of term in list"); }
            left = list(items, tail);
          }
        } else if (t.v === "{") {
          if (this.peek().t === "punct" && this.peek().v === "}") { this.take(); left = this.atomOrCompound("{}", false); }
          else { const inner = this.parse(1200); this.expect("}"); left = mk("{}", inner); }
        } else this.lx.error(`unexpected ${t.v}`);
        break;
      }
      case "qatom": left = this.atomOrCompound(t.v, true); break;
      case "atom": {
        const name = t.v, nx = this.peek();
        if (nx.t === "punct" && nx.v === "(" && !nx.layout) { left = this.atomOrCompound(name, false); break; }
        if (name === "-" || name === "+") { if ((nx.t === "int" || nx.t === "float") && !nx.layout) { this.take(); const v = name === "-" ? -nx.v : nx.v; left = nx.t === "int" ? mkInt(v) : mkFlt(v); break; } }
        const pre = this.I.ops.prefix.get(name);
        if (pre && this.isTermStart(nx) && !(nx.t === "atom" && this.I.ops.infix.has(nx.v) && !this.I.ops.prefix.has(nx.v))) {
          let p = pre.p, argMax = pre.type === "fy" ? p : p - 1;
          if (p > max) { p = 999; argMax = 999; }
          const save = [this.lx.i, this.peeked, this.lx.line];
          try { const arg = this.parse(argMax); left = mk(name, arg); leftP = p; break; }
          catch (e) { if (!(e instanceof PrologError)) throw e; this.lx.i = save[0]; this.peeked = save[1]; this.lx.line = save[2]; }
        }
        left = mkAtom(name); leftP = pre || this.I.ops.infix.has(name) ? Math.max(pre ? pre.p : 0, (this.I.ops.infix.get(name) || { p: 0 }).p) : 0; if (leftP > max) leftP = 0;
        break;
      }
      default: this.lx.error(t.t === "end" ? "unexpected end of clause" : "unexpected end of file");
    }
    for (;;) {
      const nx = this.peek(); let name = null;
      if (nx.t === "atom") name = nx.v;
      else if (nx.t === "punct" && (nx.v === "," || nx.v === "|")) name = nx.v;
      else break;
      const inf = this.I.ops.infix.get(name), post = this.I.ops.postfix.get(name);
      if (inf) {
        const p = inf.p, la = inf.type[0] === "y" ? p : p - 1, ra = inf.type[2] === "y" ? p : p - 1;
        if (p <= max && leftP <= la) { this.take(); const right = this.parse(ra); left = mk(name === "|" ? ";" : name, left, right); leftP = p; continue; }
      }
      if (post && post.p <= max) { this.take(); left = mk(name, left); leftP = post.p; continue; }
      break;
    }
    return left;
  }
  atomOrCompound(name, quoted) {
    const nx = this.peek();
    if (nx.t === "punct" && nx.v === "(" && !nx.layout) {
      this.take(); const args = [this.parse(999)];
      for (;;) { const n = this.take(); if (n.t === "punct" && n.v === ",") args.push(this.parse(999)); else if (n.t === "punct" && n.v === ")") break; else this.lx.error("illegal start of term"); }
      return mkCmp(name, args);
    }
    return mkAtom(name);
  }
  expect(p) { const t = this.take(); if (t.t !== "punct" || t.v !== p) this.lx.error(`expected ${p}`); }
}

/* ------------------------------------------------------------------ writer */
const isSolo = (n) => n === "[]" || n === "!" || n === ";" || n === "{}" || n === ",";
function atomText(n, quoted) {
  if (!quoted) return n;
  if (n === "[]" || n === "!" || n === ";" || n === "{}") return n;
  if (/^[a-z][\p{L}\p{N}_]*$/u.test(n)) return n;
  if (n !== "" && [...n].every((c) => SYM.includes(c))) return n;
  return "'" + n.replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\n/g, "\\n").replace(/\t/g, "\\t") + "'";
}
function fmtFloat(v) {
  if (v === Infinity) return "inf"; if (v === -Infinity) return "-inf"; if (Number.isNaN(v)) return "nan";
  let s = String(v);
  if (/e/.test(s) && !/\./.test(s)) s = s.replace("e", ".0e");
  else if (!/[.e]/.test(s)) s += ".0";
  return s.replace(/e\+/, "e+").replace(/e(\d)/, "e+$1");
}
function writeTerm(t, o, I) {
  const q = !!o.quoted, ops = I.ops, nv = o.numbervars !== false;
  const out = [];
  const varName = (v) => "_" + v.id;
  const w = (t, max) => {
    t = deref(t);
    switch (t.k) {
      case VAR: out.push(varName(t)); return;
      case INT: out.push(t.v.toString()); return;
      case FLT: out.push(fmtFloat(t.v)); return;
      case STR: out.push(q ? JSON.stringify(t.v) : t.v); return;
      case ATOM: { const s = atomText(t.n, q); const isOp = ops.infix.has(t.n) || ops.prefix.has(t.n); out.push(isOp && max < 1200 && !isSolo(t.n) && ((ops.infix.get(t.n) || ops.prefix.get(t.n)).p > max) ? "(" + s + ")" : s); return; }
    }
    const n = t.n, a = t.a;
    if (n === "." && a.length === 2) { listOut(t); return; }
    if (nv && n === "$VAR" && a.length === 1) { const x = deref(a[0]); if (x.k === INT) { const i = Number(x.v); out.push(String.fromCharCode(65 + (i % 26)) + (i >= 26 ? Math.floor(i / 26) : "")); return; } }
    if (n === "{}" && a.length === 1 && !o.ignore_ops) { out.push("{"); w(a[0], 1200); out.push("}"); return; }
    if (!o.ignore_ops) {
      if (a.length === 2) {
        const op = ops.infix.get(n);
        if (op) {
          const p = op.p, lm = op.type[0] === "y" ? p : p - 1, rm = op.type[2] === "y" ? p : p - 1;
          if (p > max) out.push("(");
          w(a[0], lm);
          if (n === ",") out.push(",");
          else if (/^[a-z]/.test(n)) out.push(" " + atomText(n, q) + " ");
          else {
            out.push(atomText(n, q));
          }
          const before = out.length; w(a[1], rm);
          if (/^[-+]/.test(out[before] ?? "") && /[-+*/\\^<>=~:.?@#&$]$/.test(n) && n !== ",") out[before - 1] += " ";
          if (p > max) out.push(")");
          return;
        }
      }
      if (a.length === 1) {
        const op = ops.prefix.get(n);
        if (op && n !== "-" && n !== "+" || (op && (n === "-" || n === "+"))) {
          const p = op.p, am = op.type === "fy" ? p : p - 1;
          if (p > max) out.push("(");
          out.push(atomText(n, q));
          const x = deref(a[0]);
          if (/^[a-z]/.test(n) || x.k === INT || x.k === FLT || (x.k === ATOM && (ops.prefix.has(x.n) || ops.infix.has(x.n))) || (x.k === CMP && ops.prefix.has(x.n) && x.a.length === 1 && /[-+*/\\^<>=~:.?@#&$]$/.test(n))) out.push(" ");
          w(a[0], am);
          if (p > max) out.push(")");
          return;
        }
        const po = ops.postfix.get(n);
        if (po) { if (po.p > max) out.push("("); w(a[0], po.p - 1); out.push(atomText(n, q)); if (po.p > max) out.push(")"); return; }
      }
    }
    out.push(atomText(n, q)); out.push("(");
    for (let i = 0; i < a.length; i++) { if (i) out.push(o.spacing ? ", " : ","); w(a[i], 999); }
    out.push(")");
  };
  const listOut = (t) => {
    out.push("[");
    let first = true;
    for (;;) {
      t = deref(t);
      if (t.k === CMP && t.n === "." && t.a.length === 2) { if (!first) out.push(o.spacing ? ", " : ","); first = false; w(t.a[0], 999); t = t.a[1]; }
      else if (t === NIL) break;
      else { out.push("|"); w(t, 999); break; }
    }
    out.push("]");
  };
  w(t, o.priority ?? 1200);
  return out.join("");
}

/* ------------------------------------------------------------------ text helpers */
function textOf(t, what = "text") {
  t = deref(t);
  if (t.k === VAR) throw instErr();
  if (t.k === ATOM) return t.n;
  if (t.k === STR) return t.v;
  if (t.k === INT) return t.v.toString();
  if (t.k === FLT) return fmtFloat(t.v);
  if (t.k === CMP && t.n === "." && t.a.length === 2) {
    let s = "";
    for (const x of listToArray(t)) { const d = deref(x); if (d.k === INT) s += String.fromCodePoint(Number(d.v)); else if (d.k === ATOM && [...d.n].length === 1) s += d.n; else if (d.k === VAR) throw instErr(); else throw typeErr(what, t); }
    return s;
  }
  throw typeErr(what, t);
}
const parseNumber = (s) => {
  const x = s.trim();
  if (/^[-+]?\d+$/.test(x)) return mkInt(BigInt(x));
  if (/^[-+]?\d+\.\d+([eE][-+]?\d+)?$/.test(x) || /^[-+]?\d+[eE][-+]?\d+$/.test(x)) return mkFlt(parseFloat(x));
  if (/^[-+]?0x[0-9a-fA-F]+$/.test(x)) return mkInt(BigInt(x.replace(/^\+/, "")));
  if (/^0'.$/u.test(x)) return mkInt(BigInt(x.codePointAt(2)));
  if (/^[-+]?(inf|nan)$/.test(x)) return mkFlt(x.includes("nan") ? NaN : x[0] === "-" ? -Infinity : Infinity);
  return null;
};
const codesOf = (s) => list([...s].map((c) => mkInt(c.codePointAt(0))));
const charsOf = (s) => list([...s].map((c) => mkAtom(c)));

/* ------------------------------------------------------------------ arithmetic */
const big = (x) => typeof x === "bigint";
const toNum = (x) => (big(x) ? Number(x) : x);
const need = (x, who) => { if (!big(x)) throw typeErr("integer", mkFlt(x)); return x; void who; };
const num2term = (x) => (big(x) ? mkInt(x) : mkFlt(x));
function bigPow(a, b) { if (b < 0n) { if (a === 1n) return 1n; if (a === -1n) return b % 2n ? -1n : 1n; if (a === 0n) throw evalErr("zero_divisor"); throw typeErr("float", mkInt(a)); } return a ** b; }
const floorDiv = (a, b) => { const q = a / b; return (a % b !== 0n && (a < 0n) !== (b < 0n)) ? q - 1n : q; };
const chk = (x) => { if (typeof x === "number" && !Number.isFinite(x) && !Number.isNaN(x)) throw evalErr("float_overflow"); return x; };
const FN1 = {
  "-": (x) => (big(x) ? -x : -x), "+": (x) => x, abs: (x) => (big(x) ? (x < 0n ? -x : x) : Math.abs(x)), sign: (x) => (big(x) ? (x > 0n ? 1n : x < 0n ? -1n : 0n) : Math.sign(x)),
  min: null, sqrt: (x) => { x = toNum(x); if (x < 0) throw evalErr("undefined"); return Math.sqrt(x); }, sin: (x) => Math.sin(toNum(x)), cos: (x) => Math.cos(toNum(x)), tan: (x) => Math.tan(toNum(x)),
  asin: (x) => Math.asin(toNum(x)), acos: (x) => Math.acos(toNum(x)), atan: (x) => Math.atan(toNum(x)), exp: (x) => Math.exp(toNum(x)),
  log: (x) => { x = toNum(x); if (x <= 0) { if (x === 0) throw evalErr("undefined"); throw evalErr("undefined"); } return Math.log(x); }, log2: (x) => Math.log2(toNum(x)),
  sinh: (x) => Math.sinh(toNum(x)), cosh: (x) => Math.cosh(toNum(x)), tanh: (x) => Math.tanh(toNum(x)),
  float: (x) => toNum(x), integer: (x) => (big(x) ? x : BigInt(Math.round(x))), float_integer_part: (x) => Math.trunc(toNum(x)), float_fractional_part: (x) => toNum(x) - Math.trunc(toNum(x)),
  truncate: (x) => (big(x) ? x : BigInt(Math.trunc(x))), round: (x) => (big(x) ? x : BigInt(Math.round(x))), ceiling: (x) => (big(x) ? x : BigInt(Math.ceil(x))), floor: (x) => (big(x) ? x : BigInt(Math.floor(x))),
  "\\": (x) => ~need(x), succ: (x) => need(x) + 1n, random: (x) => BigInt(Math.floor(Math.random() * Number(need(x)))), random_float: () => Math.random(),
};
const FN2 = {
  "+": (a, b) => (big(a) && big(b) ? a + b : chk(toNum(a) + toNum(b))), "-": (a, b) => (big(a) && big(b) ? a - b : chk(toNum(a) - toNum(b))),
  "*": (a, b) => (big(a) && big(b) ? a * b : chk(toNum(a) * toNum(b))),
  "/": (a, b) => { if (big(a) && big(b)) { if (b === 0n) throw evalErr("zero_divisor"); return a % b === 0n ? a / b : Number(a) / Number(b); } if (toNum(b) === 0) throw evalErr("zero_divisor"); return chk(toNum(a) / toNum(b)); },
  "//": (a, b) => { need(a); need(b); if (b === 0n) throw evalErr("zero_divisor"); return a / b; }, div: (a, b) => { need(a); need(b); if (b === 0n) throw evalErr("zero_divisor"); return floorDiv(a, b); },
  mod: (a, b) => { need(a); need(b); if (b === 0n) throw evalErr("zero_divisor"); const r = a % b; return r !== 0n && (r < 0n) !== (b < 0n) ? r + b : r; }, rem: (a, b) => { need(a); need(b); if (b === 0n) throw evalErr("zero_divisor"); return a % b; },
  min: (a, b) => (toNum(a) <= toNum(b) ? a : b), max: (a, b) => (toNum(a) >= toNum(b) ? a : b),
  "**": (a, b) => (big(a) && big(b) ? bigPow(a, b) : chk(Math.pow(toNum(a), toNum(b)))), "^": (a, b) => { if (big(a) && big(b)) return bigPow(a, b); return chk(Math.pow(toNum(a), toNum(b))); },
  ">>": (a, b) => need(a) >> need(b), "<<": (a, b) => need(a) << need(b), "/\\": (a, b) => need(a) & need(b), "\\/": (a, b) => need(a) | need(b), xor: (a, b) => need(a) ^ need(b),
  atan2: (a, b) => Math.atan2(toNum(a), toNum(b)), atan: (a, b) => Math.atan2(toNum(a), toNum(b)), copysign: (a, b) => Math.sign(toNum(b)) * Math.abs(toNum(a)),
  gcd: (a, b) => { a = need(a); b = need(b); a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a; }, log: (a, b) => Math.log(toNum(b)) / Math.log(toNum(a)),
  truncate: null, random: null,
};
const CONSTS = { pi: Math.PI, e: Math.E, inf: Infinity, infinite: Infinity, nan: NaN, epsilon: Number.EPSILON, max_tagged_integer: (1n << 60n) - 1n, random: () => Math.random(), cputime: () => performance.now() / 1000, realtime: () => BigInt(Math.floor(Date.now() / 1000)), random_float: () => Math.random() };
function evalArith(t) {
  t = deref(t);
  switch (t.k) {
    case INT: return t.v;
    case FLT: return t.v;
    case VAR: throw instErr();
    case STR: if ([...t.v].length === 1) return BigInt(t.v.codePointAt(0)); throw typeErr("evaluable", t);
    case ATOM: { const c = CONSTS[t.n]; if (c !== undefined) return typeof c === "function" ? c() : c; if (t.n === "[]") throw typeErr("evaluable", t); throw typeErr("evaluable", mk("/", t, mkInt(0))); }
  }
  const n = t.n;
  if (t.a.length === 2) {
    if (n === "." && deref(t.a[1]) === NIL) return evalArith(t.a[0]);
    const f = FN2[n]; if (f) return f(evalArith(t.a[0]), evalArith(t.a[1]));
  } else if (t.a.length === 1) { const f = FN1[n]; if (f) return f(evalArith(t.a[0])); }
  throw typeErr("evaluable", mk("/", mkAtom(n), mkInt(t.a.length)));
}
const numCmp = (a, b) => { if (big(a) && big(b)) return a < b ? -1 : a > b ? 1 : 0; const x = toNum(a), y = toNum(b); return x < y ? -1 : x > y ? 1 : x === y ? 0 : NaN; };

/* ------------------------------------------------------------------ clause store */
function compileClause(head, body) {
  const map = new Map(); let n = 0;
  const c = (t) => {
    t = deref(t);
    if (t.k === VAR) { let r = map.get(t); if (!r) { r = { k: 6, i: n++ }; map.set(t, r); } return r; }
    if (t.k !== CMP) return t;
    return mkCmp(t.n, t.a.map(c));
  };
  const h = c(head), b = c(body);
  const first = h.k === CMP ? h.a[0] : null;
  return { head: h, body: b, nvars: n, key: first ? argKey(first) : null, erased: false };
}
function argKey(t) {
  if (t.k === ATOM) return "a" + t.n; if (t.k === INT) return "i" + t.v; if (t.k === CMP) return "f" + t.n + "/" + t.a.length;
  if (t.k === STR) return "s" + t.v; if (t.k === FLT) return "d" + t.v; return null;
}
function inst(t, env) {
  if (t.k === 6) { return env[t.i] || (env[t.i] = mkVar()); }
  if (t.k !== CMP) return t;
  const a = new Array(t.a.length);
  for (let i = 0; i < a.length; i++) { const x = t.a[i]; a[i] = x.k === CMP || x.k === 6 ? inst(x, env) : x; }
  return mkCmp(t.n, a);
}
function unifyHead(p, t, env) {
  for (;;) {
    if (p.k === 6) { const e = env[p.i]; if (e === undefined) { env[p.i] = t; return true; } return unify(e, t); }
    t = deref(t);
    if (p.k !== CMP) {
      if (t.k === VAR) { bind(t, p); return true; }
      if (p === t) return true;
      if (p.k !== t.k) return false;
      return p.k === ATOM ? false : p.v === t.v;
    }
    if (t.k === VAR) { bind(t, inst(p, env)); return true; }
    if (t.k !== CMP || t.n !== p.n || t.a.length !== p.a.length) return false;
    const n = p.a.length;
    for (let i = 0; i < n - 1; i++) if (!unifyHead(p.a[i], t.a[i], env)) return false;
    p = p.a[n - 1]; t = t.a[n - 1];
  }
}

/* ------------------------------------------------------------------ the machine */
const K_ALT = 0, K_CLAUSES = 1, K_GEN = 2, K_CATCH = 3;
const CUT = (h) => ({ k: CMP, n: "$cut", a: [h] });
class Run {
  constructor(I, goal) { this.I = I; this.cps = []; this.goals = { g: goal, next: null, cb: 0 }; this.started = false; this.done = false; this.base = trail.length; }
  next() {
    if (this.done) return false;
    if (this.started) { if (!this.backtrack()) { this.done = true; untrail(this.base); return false; } }
    this.started = true;
    const r = this.run();
    if (!r) { this.done = true; untrail(this.base); }
    return r;
  }
  close() { this.done = true; this.cps.length = 0; }
  cutTo(h) { if (this.cps.length > h) this.cps.length = h; if (!h && this.I.depth === 1 && !this.cps.length && trail.length > 50000) trail.length = 0; }
  nextClause(cl, from, n, key) { for (let i = from; i < n; i++) { const c = cl[i]; if (c.erased) continue; if (key === null || c.key === null || c.key === key) return i; } return -1; }
  backtrack() {
    const I = this.I;
    for (;;) {
      const cp = this.cps.pop();
      if (!cp) return false;
      untrail(cp.trail);
      if (cp.dead) continue;
      switch (cp.kind) {
        case K_ALT: this.goals = cp.goals; return true;
        case K_CLAUSES: {
          const i = cp.idx, j = this.nextClause(cp.cl, i + 1, cp.n, cp.key);
          const cb = this.cps.length;
          if (j >= 0) { cp.idx = j; this.cps.push(cp); }
          if (this.tryClause(cp.cl[i], cp.goal, cp.rest, cb)) return true;
          if (j < 0) continue;
          // the clause failed: loop will pop cp again and try the next
          continue;
        }
        case K_GEN: {
          const r = cp.gen.next();
          if (r.done) continue;
          this.cps.push(cp); this.goals = cp.goals; return true;
        }
        default: continue;
      }
    }
  }
  tryClause(c, goal, rest, cb) {
    const env = new Array(c.nvars);
    if (goal.k === CMP) { const ha = c.head.a, ga = goal.a; for (let i = 0; i < ha.length; i++) if (!unifyHead(ha[i], ga[i], env)) return false; }
    this.goals = c.body === TRUE ? rest : { g: inst(c.body, env), next: rest, cb };
    return true;
  }
  run() {
    const I = this.I;
    for (;;) {
      try { if (this.loop()) return true; else return false; }
      catch (e) {
        if (!(e instanceof PrologError)) { if (e instanceof RangeError && /call stack/i.test(e.message)) e = err(mk("resource_error", mkAtom("stack_overflow"))); else throw e; }
        const ball = resolve(e.term);
        let handled = false;
        while (this.cps.length) {
          const cp = this.cps.pop();
          if (cp.kind !== K_CATCH || !cp.active) continue;
          untrail(cp.trail);
          const mark = trail.length;
          if (unify(cp.catcher, ball)) { this.goals = { g: cp.recovery, next: cp.goals, cb: cp.cb }; handled = true; break; }
          untrail(mark);
        }
        if (!handled) throw new PrologError(ball);
      }
    }
  }
  loop() {
    const I = this.I;
    for (;;) {
      const fr = this.goals;
      if (!fr) return true;
      this.goals = fr.next;
      if (++I.steps > I.limit) throw err(mk("resource_error", mkAtom("inference_limit")));
      let g = deref(fr.g);
      if (g.k === VAR) throw instErr();
      if (g.k !== ATOM && g.k !== CMP) throw typeErr("callable", g);
      const name = g.n, ar = g.k === CMP ? g.a.length : 0;
      // control constructs
      if (ar === 2 && name === ",") { this.goals = { g: g.a[0], next: { g: g.a[1], next: this.goals, cb: fr.cb }, cb: fr.cb }; continue; }
      if (ar === 0) {
        if (name === "true") continue;
        if (name === "!") { this.cutTo(fr.cb); continue; }
        if (name === "fail" || name === "false") { if (!this.backtrack()) return false; continue; }
        if (name === "halt") throw new Halt(0);
      }
      if (name === "$cut" && ar === 1) { this.cutTo(g.a[0]); continue; }
      if (name === "$softcut" && ar === 1) { g.a[0].dead = true; continue; }
      if (name === "$exitcatch" && ar === 1) { const cp = g.a[0]; if (this.cps[this.cps.length - 1] === cp) this.cps.pop(); else { cp.active = false; trail.push(() => { cp.active = true; }); } continue; }
      if (ar === 2 && (name === ";" || name === "|")) {
        const l = deref(g.a[0]);
        const rest = this.goals;
        if (l.k === CMP && l.a.length === 2 && l.n === "->") {
          const B = this.cps.length;
          this.cps.push({ kind: K_ALT, trail: trail.length, goals: { g: g.a[1], next: rest, cb: fr.cb } });
          this.goals = { g: l.a[0], cb: B + 1, next: { g: CUT(B), next: { g: l.a[1], next: rest, cb: fr.cb }, cb: 0 } };
          continue;
        }
        if (l.k === CMP && l.a.length === 2 && l.n === "*->") {
          const B = this.cps.length, cp = { kind: K_ALT, trail: trail.length, goals: { g: g.a[1], next: rest, cb: fr.cb } };
          this.cps.push(cp);
          this.goals = { g: l.a[0], cb: B + 1, next: { g: mk("$softcut", cp), next: { g: l.a[1], next: rest, cb: fr.cb }, cb: 0 } };
          continue;
        }
        this.cps.push({ kind: K_ALT, trail: trail.length, goals: { g: g.a[1], next: rest, cb: fr.cb } });
        this.goals = { g: l, next: rest, cb: fr.cb };
        continue;
      }
      if (ar === 2 && name === "->") {
        const B = this.cps.length;
        this.cps.push({ kind: K_ALT, trail: trail.length, goals: { g: mkAtom("fail"), next: null, cb: 0 } });
        this.goals = { g: g.a[0], cb: B + 1, next: { g: CUT(B), next: { g: g.a[1], next: this.goals, cb: fr.cb }, cb: 0 } };
        continue;
      }
      if (ar === 2 && name === "*->") { this.goals = { g: g.a[0], cb: this.cps.length, next: { g: g.a[1], next: this.goals, cb: fr.cb }, }; continue; }
      if (ar === 1 && (name === "\\+" || name === "not")) {
        const B = this.cps.length;
        this.cps.push({ kind: K_ALT, trail: trail.length, goals: this.goals });
        this.goals = { g: g.a[0], cb: B + 1, next: { g: CUT(B), next: { g: mkAtom("fail"), next: null, cb: 0 }, cb: 0 } };
        continue;
      }
      if (name === "call" && ar >= 1) {
        let goal = deref(g.a[0]);
        if (ar > 1) goal = addArgs(goal, g.a.slice(1));
        this.goals = { g: goal, next: this.goals, cb: this.cps.length };
        continue;
      }
      if (ar === 3 && name === "catch") {
        const cp = { kind: K_CATCH, trail: trail.length, catcher: g.a[1], recovery: g.a[2], goals: this.goals, cb: fr.cb, active: true };
        this.cps.push(cp);
        this.goals = { g: g.a[0], cb: this.cps.length, next: { g: mk("$exitcatch", cp), next: this.goals, cb: 0 } };
        continue;
      }
      if (ar === 3 && name === "findall") {
        const results = [], sub = I.sub(g.a[1]);
        while (sub.next()) results.push(copyTerm(g.a[0]));
        if (!unify(g.a[2], list(results))) { if (!this.backtrack()) return false; }
        continue;
      }
      if (ar === 4 && name === "findall") {
        const results = [], sub = I.sub(g.a[1]);
        while (sub.next()) results.push(copyTerm(g.a[0]));
        if (!unify(g.a[2], list(results, g.a[3]))) { if (!this.backtrack()) return false; }
        continue;
      }
      if (ar === 2 && name === "forall") {
        const mark = trail.length, sub = I.sub(g.a[0]); let okAll = true;
        while (sub.next()) { const s2 = I.sub(g.a[1]); const r = s2.next(); s2.close(); if (!r) { okAll = false; break; } }
        sub.close(); untrail(mark);
        if (!okAll) { if (!this.backtrack()) return false; }
        continue;
      }
      // user predicates
      const key = name + "/" + ar;
      const pred = I.db.get(key);
      if (pred) {
        const cl = pred.clauses, n = cl.length;
        const ak = ar ? argKey(deref(g.a[0])) : null;
        const i = this.nextClause(cl, 0, n, ak);
        if (i < 0) { if (!this.backtrack()) return false; continue; }
        const j = this.nextClause(cl, i + 1, n, ak), cb = this.cps.length;
        if (j >= 0) this.cps.push({ kind: K_CLAUSES, trail: trail.length, cl, idx: j, n, key: ak, goal: g, rest: this.goals });
        if (!this.tryClause(cl[i], g, this.goals, cb)) { if (!this.backtrack()) return false; }
        continue;
      }
      const det = I.det.get(key);
      if (det) { if (!det.call(I, g.k === CMP ? g.a : [], this, fr)) { if (!this.backtrack()) return false; } continue; }
      const nd = I.nondet.get(key);
      if (nd) {
        const mark = trail.length, gen = nd.call(I, g.k === CMP ? g.a : [], this);
        const r = gen.next();
        if (r.done) { untrail(mark); if (!this.backtrack()) return false; continue; }
        this.cps.push({ kind: K_GEN, trail: mark, gen, goals: this.goals });
        continue;
      }
      if (I.flags.unknown === "fail" || I.dynamic.has(key)) { if (!this.backtrack()) return false; continue; }
      throw existErr("procedure", mk("/", mkAtom(name), mkInt(ar)));
    }
  }
}
function addArgs(goal, extra) {
  goal = deref(goal);
  if (goal.k === VAR) throw instErr();
  if (goal.k === ATOM) return mkCmp(goal.n, extra);
  if (goal.k === CMP) return mkCmp(goal.n, goal.a.concat(extra));
  throw typeErr("callable", goal);
}

/* ------------------------------------------------------------------ the library written in Prolog */
const PRELUDE = `
append([], L, L).
append([H|T], L, [H|R]) :- append(T, L, R).
append(Ls, L) :- foldl_app_(Ls, L).
foldl_app_([], []).
foldl_app_([L|Ls], R) :- append(L, R0, R), foldl_app_(Ls, R0).
member(X, [X|_]).
member(X, [_|T]) :- member(X, T).
memberchk(X, L) :- member(X, L), !.
reverse(L, R) :- reverse_(L, [], R).
reverse_([], A, A).
reverse_([H|T], A, R) :- reverse_(T, [H|A], R).
nth0(I, L, E) :- nth_(L, 0, I, E).
nth1(I, L, E) :- nth_(L, 1, I, E).
nth_(L, B, I, E) :- integer(I), !, Skip is I - B, Skip >= 0, nth_fixed_(Skip, L, E).
nth_([H|T], B, I, E) :- var(I), nth_var_(T, H, B, I, E).
nth_fixed_(0, [E|_], E) :- !.
nth_fixed_(N, [_|T], E) :- N1 is N - 1, nth_fixed_(N1, T, E).
nth_var_(_, H, B, B, H).
nth_var_([H|T], _, B, I, E) :- B1 is B + 1, nth_var_(T, H, B1, I, E).
nth0(I, L, E, R) :- integer(I), !, I >= 0, nth_del_(I, L, E, R).
nth0(I, L, E, R) :- var(I), nth_gen_(L, E, R, 0, I).
nth1(I, L, E, R) :- integer(I), !, I0 is I - 1, nth0(I0, L, E, R).
nth1(I, L, E, R) :- nth0(I0, L, E, R), I is I0 + 1.
nth_del_(0, [E|T], E, T) :- !.
nth_del_(N, [H|T], E, [H|R]) :- N1 is N - 1, nth_del_(N1, T, E, R).
nth_gen_([E|T], E, T, B, B).
nth_gen_([H|T], E, [H|R], B, I) :- B1 is B + 1, nth_gen_(T, E, R, B1, I).
last([X], X) :- !.
last([_|T], X) :- last(T, X).
sum_list(L, S) :- sum_list_(L, 0, S).
sum_list_([], S, S).
sum_list_([H|T], A, S) :- A1 is A + H, sum_list_(T, A1, S).
sumlist(L, S) :- sum_list(L, S).
max_list([H|T], M) :- foldl(max_, T, H, M).
min_list([H|T], M) :- foldl(min_, T, H, M).
max_(X, Y, Z) :- Z is max(X, Y).
min_(X, Y, Z) :- Z is min(X, Y).
max_member(M, L) :- max_member_(L, M).
max_member_([H|T], M) :- foldl(maxm_, T, H, M).
maxm_(X, Y, Z) :- ( X @> Y -> Z = X ; Z = Y ).
min_member(M, L) :- min_member_(L, M).
min_member_([H|T], M) :- foldl(minm_, T, H, M).
minm_(X, Y, Z) :- ( X @< Y -> Z = X ; Z = Y ).
numlist(L, H, []) :- L > H, !.
numlist(L, H, [L|T]) :- L1 is L + 1, numlist(L1, H, T).
select(X, [X|T], T).
select(X, [H|T], [H|R]) :- select(X, T, R).
selectchk(X, L, R) :- select(X, L, R), !.
select(X, Xs, Y, Ys) :- select4_(Xs, X, Y, Ys).
select4_([X|T], X, Y, [Y|T]).
select4_([H|T], X, Y, [H|T2]) :- select4_(T, X, Y, T2).
exclude(_, [], []).
exclude(P, [H|T], R) :- ( call(P, H) -> R = R1 ; R = [H|R1] ), exclude(P, T, R1).
include(_, [], []).
include(P, [H|T], R) :- ( call(P, H) -> R = [H|R1] ; R = R1 ), include(P, T, R1).
partition(_, [], [], []).
partition(P, [H|T], I, E) :- ( call(P, H) -> I = [H|I1], E = E1 ; I = I1, E = [H|E1] ), partition(P, T, I1, E1).
maplist(_, []).
maplist(G, [A|As]) :- call(G, A), maplist(G, As).
maplist(_, [], []).
maplist(G, [A|As], [B|Bs]) :- call(G, A, B), maplist(G, As, Bs).
maplist(_, [], [], []).
maplist(G, [A|As], [B|Bs], [C|Cs]) :- call(G, A, B, C), maplist(G, As, Bs, Cs).
maplist(_, [], [], [], []).
maplist(G, [A|As], [B|Bs], [C|Cs], [D|Ds]) :- call(G, A, B, C, D), maplist(G, As, Bs, Cs, Ds).
foldl(G, L, A0, A) :- foldl_(L, G, A0, A).
foldl_([], _, A, A).
foldl_([X|Xs], G, A0, A) :- call(G, X, A0, A1), foldl_(Xs, G, A1, A).
foldl(G, L1, L2, A0, A) :- foldl_(L1, L2, G, A0, A).
foldl_([], [], _, A, A).
foldl_([X|Xs], [Y|Ys], G, A0, A) :- call(G, X, Y, A0, A1), foldl_(Xs, Ys, G, A1, A).
delete([], _, []).
delete([H|T], X, R) :- ( H \\= X -> R = [H|R1] ; R = R1 ), delete(T, X, R1).
subtract([], _, []).
subtract([H|T], L, R) :- ( memberchk(H, L) -> R = R1 ; R = [H|R1] ), subtract(T, L, R1).
intersection([], _, []).
intersection([H|T], L, R) :- ( memberchk(H, L) -> R = [H|R1] ; R = R1 ), intersection(T, L, R1).
union([], L, L).
union([H|T], L, R) :- ( memberchk(H, L) -> R = R1 ; R = [H|R1] ), union(T, L, R1).
list_to_set(L, S) :- lts_(L, [], S).
lts_([], _, []).
lts_([H|T], Seen, R) :- ( memberchk_eq_(H, Seen) -> R = R1 ; R = [H|R1] ), lts_(T, [H|Seen], R1).
memberchk_eq_(X, [Y|T]) :- ( X == Y -> true ; memberchk_eq_(X, T) ).
permutation([], []).
permutation(L, [H|T]) :- select(H, L, R), permutation(R, T).
flatten(L, F) :- flatten_(L, [], F0), !, F = F0.
flatten_(V, T, [V|T]) :- var(V), !.
flatten_([], T, T) :- !.
flatten_([H|Rest], T, F) :- !, flatten_(H, F1, F), flatten_(Rest, T, F1).
flatten_(A, T, [A|T]).
pairs_keys_values([], [], []).
pairs_keys_values([K-V|T], [K|Ks], [V|Vs]) :- pairs_keys_values(T, Ks, Vs).
pairs_keys([], []).
pairs_keys([K-_|T], [K|Ks]) :- pairs_keys(T, Ks).
pairs_values([], []).
pairs_values([_-V|T], [V|Vs]) :- pairs_values(T, Vs).
predsort(P, L, Sorted) :- length(L, N), ( N < 2 -> ( L = [] -> Sorted = [] ; Sorted = L ) ; predsort_(P, N, L, _, Sorted1), Sorted = Sorted1 ).
predsort_(P, 2, [X1,X2|L], L, R) :- !, call(P, Delta, X1, X2), psort2_(Delta, X1, X2, R).
predsort_(_, 1, [X|L], L, [X]) :- !.
predsort_(_, 0, L, L, []) :- !.
predsort_(P, N, L1, L3, R) :- N1 is N // 2, plus(N1, N2, N), predsort_(P, N1, L1, L2, R1), predsort_(P, N2, L2, L3, R2), predmerge_(P, R1, R2, R).
psort2_(<, X1, X2, [X1,X2]).
psort2_(=, X1, _, [X1]).
psort2_(>, X1, X2, [X2,X1]).
predmerge_(_, [], R, R) :- !.
predmerge_(_, R, [], R) :- !.
predmerge_(P, [H1|T1], [H2|T2], Result) :- call(P, Delta, H1, H2), !, predmerge__(Delta, P, H1, H2, T1, T2, Result).
predmerge__(<, P, H1, H2, T1, T2, [H1|R]) :- predmerge_(P, T1, [H2|T2], R).
predmerge__(=, P, H1, _, T1, T2, [H1|R]) :- predmerge_(P, T1, T2, R).
predmerge__(>, P, H1, H2, T1, T2, [H2|R]) :- predmerge_(P, [H1|T1], T2, R).
ord_union(A, B, C) :- append(A, B, D), sort(D, C).
ord_subtract(A, B, C) :- subtract(A, B, C).
ord_memberchk(X, L) :- memberchk(X, L).
ord_insert(S, E, S2) :- ord_union(S, [E], S2).
once(G) :- call(G), !.
ignore(G) :- ( call(G) -> true ; true ).
apply(G, Args) :- G =.. L0, append(L0, Args, L1), G2 =.. L1, call(G2).
concat_atom(L, R) :- atomic_list_concat(L, R).
concat_atom(L, S, R) :- atomic_list_concat(L, S, R).
phrase(G, L) :- phrase(G, L, []).
phrase(G, L, R) :- call(G, L, R).
bagof(T, G, L) :- bagof_split_(G, G1, W0), term_variables(W0, Wv0), term_variables(T, Tv), bag_free_(G1, T, Tv, Wv0, Free),
  ( Free == [] -> findall(T, G1, L), L \\== []
  ; W =.. [v|Free], findall(W-T, G1, Pairs), Pairs \\== [], keysort(Pairs, Sorted), bag_pick_(Sorted, W, L) ).
bagof_split_(V^G, G1, V-W) :- !, bagof_split_(G, G1, W0), W = W0.
bagof_split_(G, G, []).
bag_free_(G, T, Tv, Wv0, Free) :- term_variables(G, Gv), bag_excl_(Gv, Tv, Wv0, Free).
bag_excl_([], _, _, []).
bag_excl_([V|Vs], Tv, Wv, F) :- ( ( memberchk_eq_(V, Tv) ; memberchk_eq_(V, Wv) ) -> F = F1 ; F = [V|F1] ), bag_excl_(Vs, Tv, Wv, F1).
bag_pick_(Sorted, W, L) :- bag_groups_(Sorted, Groups), member(W-L, Groups).
bag_groups_([], []).
bag_groups_([W-T|Rest], [W-[T|Ts]|Gs]) :- bag_same_(Rest, W, Ts, Rest1), bag_groups_(Rest1, Gs).
bag_same_([W2-T|Rest], W, [T|Ts], Rest1) :- W2 == W, !, bag_same_(Rest, W, Ts, Rest1).
bag_same_(Rest, _, [], Rest).
setof(T, G, S) :- bagof(T, G, L), sort(L, S).
aggregate_all(count, G, C) :- !, findall(x, G, L), length(L, C).
aggregate_all(sum(E), G, S) :- !, findall(E, G, L), sum_list(L, S).
aggregate_all(max(E), G, M) :- !, findall(E, G, L), L \\== [], max_list(L, M).
aggregate_all(min(E), G, M) :- !, findall(E, G, L), L \\== [], min_list(L, M).
aggregate_all(bag(E), G, L) :- !, findall(E, G, L).
aggregate_all(set(E), G, S) :- !, findall(E, G, L), sort(L, S).
empty_assoc(t).
get_assoc(K, t(K1,V1,L,R), V) :- compare(O, K, K1), ( O = (=) -> V = V1 ; O = (<) -> get_assoc(K, L, V) ; get_assoc(K, R, V) ).
put_assoc(K, t, V, t(K,V,t,t)).
put_assoc(K, t(K1,V1,L,R), V, T) :- compare(O, K, K1), ( O = (=) -> T = t(K1,V,L,R) ; O = (<) -> put_assoc(K, L, V, L1), T = t(K1,V1,L1,R) ; put_assoc(K, R, V, R1), T = t(K1,V1,L,R1) ).
list_to_assoc(L, A) :- foldl(lta_, L, t, A).
lta_(K-V, A0, A) :- put_assoc(K, A0, V, A).
assoc_to_list(t, []).
assoc_to_list(t(K,V,L,R), List) :- assoc_to_list(L, LL), assoc_to_list(R, RL), append(LL, [K-V|RL], List).
assoc_to_keys(A, Ks) :- assoc_to_list(A, L), pairs_keys(L, Ks).
assoc_to_values(A, Vs) :- assoc_to_list(A, L), pairs_values(L, Vs).
subsumes_term(G, S) :- \\+ \\+ ( term_variables(S, V1), G = S, term_variables(V1, V2), V1 == V2 ).
read_term(T, _) :- read(T).
read_term(_, T, _) :- read(T).
`;

/* ------------------------------------------------------------------ the interpreter */
class Interp {
  constructor(files, io) {
    this.files = files; this.io = io; this.db = new Map(); this.dynamic = new Set(); this.ops = defaultOps();
    this.flags = { double_quotes: "string", unknown: "error" }; this.globals = new Map();
    this.steps = 0; this.limit = 3e8; this.depth = 0; this.outBuf = ""; this.capture = []; this.loaded = new Set();
    this.initGoals = []; this.halted = false; this.det = new Map(); this.nondet = new Map(); this.stdinBuf = ""; this.flagsExtra = new Map();
    this.flagTable = new Map();
    installBuiltins(this);
    this.libraryMode = true;
    this.consultText(PRELUDE, "prelude");
    this.libraryMode = false;
    this.library = new Set(this.db.keys());
  }
  sub(goal) { const I = this, r = new Run(I, goal), n = r.next.bind(r); r.next = () => { I.depth++; try { return n(); } finally { I.depth--; } }; return r; }
  write(s) { if (this.capture.length) this.capture[this.capture.length - 1].push(s); else { this.outBuf += s; if (this.outBuf.length > 2048 || s.includes("\n")) this.flush(); } }
  flush() { if (this.outBuf) { this.io.out(this.outBuf); this.outBuf = ""; } }
  pred(key) { let p = this.db.get(key); if (!p) { p = { clauses: [], dynamic: false }; this.db.set(key, p); } return p; }
  addClause(term, front = false, fromConsult = false) {
    term = deref(term);
    let head = term, body = TRUE;
    if (term.k === CMP && term.n === ":-" && term.a.length === 2) { head = deref(term.a[0]); body = deref(term.a[1]); }
    if (head.k === VAR) throw instErr();
    if (head.k === CMP && head.n === ":" && head.a.length === 2) head = deref(head.a[1]);
    if (!isCallable(head)) throw typeErr("callable", head);
    const key = keyOf(head);
    if (this.det.has(key) || this.nondet.has(key) || ["call/1", ",/2", ";/2", "->/2", "!/0", "findall/3", "catch/3", "\\+/1"].includes(key)) throw permErr("modify", "static_procedure", mk("/", mkAtom(head.n ?? head.name), mkInt(head.k === CMP ? head.a.length : 0)));
    if (this.library && this.library.has(key) && fromConsult && !this.libraryMode) { this.db.delete(key); this.library.delete(key); } // user definitions replace library ones
    const p = this.pred(key);
    const c = compileClause(head, body);
    if (front) p.clauses = [c, ...p.clauses]; else p.clauses.push(c);
    this.dynamic.delete(key);
  }
  consultText(text, name) {
    const rd = new Reader(text, this), queries = [];
    for (;;) {
      let t;
      try { t = rd.readTerm(); } catch (e) { if (e instanceof PrologError) { this.printError(e.term, name, rd.lx.line); continue; } throw e; }
      if (t === null) break;
      try { this.handleClause(t, rd, name); } catch (e) { if (e instanceof PrologError) this.printError(e.term, name, rd.lx.line); else throw e; }
    }
  }
  handleClause(t, rd, name) {
    t = deref(t);
    if (t.k === CMP && t.n === ":-" && t.a.length === 1) { this.directive(t.a[0], name); return; }
    if (t.k === CMP && t.n === "?-" && t.a.length === 1) { this.query(t.a[0], rd); return; }
    if (t.k === CMP && t.n === "-->" && t.a.length === 2) { t = dcgTransform(t); }
    if (this.libraryMode) { this.addClause(t, false, false); return; }
    this.addClause(t, false, true);
  }
  directive(d, name) {
    d = deref(d);
    if (d.k === CMP && d.n === "initialization") {
      if (d.a.length === 2 && deref(d.a[1]).n === "main") this.initGoals.push({ goal: mk(",", d.a[0], mkAtom("halt")), main: true });
      else this.initGoals.push({ goal: d.a[0] });
      return;
    }
    this.runDirective(d);
  }
  runDirective(goal) {
    const sub = this.sub(goal);
    try {
      if (!sub.next()) { this.flush(); this.io.err(`Warning: Goal (directive) failed: user:${writeTerm(goal, { quoted: true }, this)}\n`); }
    } catch (e) {
      if (e instanceof PrologError) this.printError(e.term); else throw e;
    } finally { sub.close(); }
  }
  query(goal, rd) {
    const names = rd.varList.filter(([n]) => !n.startsWith("_"));
    const sub = this.sub(goal); let count = 0;
    try {
      while (sub.next()) {
        count++;
        const bs = names.map(([n, v]) => [n, deref(v)]).filter(([n, v]) => !(v.k === VAR && v.name === n)).map(([n, v]) => `${n} = ${writeTerm(v, { quoted: true, priority: 699 }, this)}`);
        const more = sub.cps.length > 0 && count < 20;
        this.write((bs.length ? bs.join(",\n") : "true") + (more ? " ;\n" : ".\n"));
        if (!more) break;
      }
      if (!count) this.write("false.\n");
      this.write("\n");
    } catch (e) { if (e instanceof PrologError) this.printError(e.term); else throw e; } finally { sub.close(); }
  }
  printError(term, file, line) {
    this.flush();
    this.io.err(messageOf(term, this) + "\n");
  }
  consultFile(name) {
    const cands = [name, name + ".pl", name + ".pro", name + ".prolog"];
    for (const c of cands) if (this.files[c] != null) { if (this.loaded.has(c)) return true; this.loaded.add(c); this.consultText(this.files[c], c); return true; }
    return false;
  }
  async main(entry) {
    try {
      if (!this.consultFile(entry)) { this.io.err(`${entry}: file not found\n`); return 1; }
      for (const ig of this.initGoals) { this.runDirective(ig.goal); }
      this.flush();
      return 0;
    } catch (e) {
      this.flush();
      if (e instanceof Halt) return e.code;
      throw e;
    }
  }
}
function messageOf(t, I) {
  t = deref(t);
  const q = (x) => writeTerm(x, { quoted: true }, I);
  if (t.k === CMP && t.n === "error" && t.a.length === 2) {
    const f = deref(t.a[0]), ctx = deref(t.a[1]);
    const where = ctx.k === CMP && ctx.n === "line" ? ` (line ${deref(ctx.a[0]).v})` : "";
    if (f.k === ATOM && f.n === "instantiation_error") return "ERROR: Arguments are not sufficiently instantiated";
    if (f.k === CMP) {
      const a = f.a.map(deref);
      switch (f.n) {
        case "type_error": return `ERROR: Type error: \`${q(a[0])}' expected, found \`${q(a[1])}' (${kindOf(a[1])})`;
        case "domain_error": return `ERROR: Domain error: \`${q(a[0])}' expected, found \`${q(a[1])}'`;
        case "existence_error": return a[0].n === "procedure" ? `ERROR: Unknown procedure: ${q(a[1])}` : `ERROR: ${a[0].n} \`${q(a[1])}' does not exist`;
        case "permission_error": return `ERROR: No permission to ${a[0].n} ${a[1].n} \`${q(a[2])}'`;
        case "evaluation_error": return `ERROR: Arithmetic: evaluation error: ${a[0].n}`;
        case "resource_error": return `ERROR: Not enough resources: ${a[0].n}`;
        case "representation_error": return `ERROR: Cannot represent due to \`${a[0].n}'`;
        case "syntax_error": return `ERROR: Syntax error${where}: ${a[0].n ?? q(a[0])}`;
      }
    }
    if (f.k === ATOM && f.n === "syntax_error") return "ERROR: Syntax error";
  }
  return `ERROR: Unhandled exception: Unknown message: ${q(t)}`;
}
const kindOf = (x) => (x.k === INT ? "an integer" : x.k === FLT ? "a float" : x.k === ATOM ? "an atom" : x.k === STR ? "a string" : x.k === CMP ? "a compound" : "a var");

/* ------------------------------------------------------------------ DCG */
function dcgTransform(rule) {
  let head = deref(rule.a[0]), body = deref(rule.a[1]), pushback = null;
  if (head.k === CMP && head.n === "," && head.a.length === 2) { pushback = deref(head.a[1]); head = deref(head.a[0]); }
  const s0 = mkVar(), s = mkVar();
  let nh;
  if (pushback) { const mid = mkVar(); nh = addArgs(head, [s0, s]); return mk(":-", nh, mk(",", dcgBody(body, s0, mid), terminals(pushback, s, mid))); }
  nh = addArgs(head, [s0, s]);
  return mk(":-", nh, dcgBody(body, s0, s));
}
function terminals(lst, s0, s) { const items = listToArray(lst); return mk("=", s0, list(items, s)); }
function dcgBody(b, s0, s) {
  b = deref(b);
  if (b.k === VAR) return mk("phrase", b, s0, s);
  if (b.k === CMP && b.a.length === 2 && (b.n === "," )) { const mid = mkVar(); return mk(",", dcgBody(b.a[0], s0, mid), dcgBody(b.a[1], mid, s)); }
  if (b.k === CMP && b.a.length === 2 && (b.n === ";" || b.n === "|")) return mk(";", dcgBody(b.a[0], s0, s), dcgBody(b.a[1], s0, s));
  if (b.k === CMP && b.a.length === 2 && b.n === "->") { const mid = mkVar(); return mk("->", dcgBody(b.a[0], s0, mid), dcgBody(b.a[1], mid, s)); }
  if (b.k === CMP && b.a.length === 1 && b.n === "\\+") return mk(",", mk("\\+", dcgBody(b.a[0], s0, mkVar())), mk("=", s0, s));
  if (b.k === ATOM && b.n === "!") return mk(",", mkAtom("!"), mk("=", s0, s));
  if (b === NIL) return mk("=", s0, s);
  if (b.k === CMP && b.n === "{}" && b.a.length === 1) return mk(",", b.a[0], mk("=", s0, s));
  if (b.k === CMP && b.n === "call") return mkCmp("call", b.a.concat([s0, s]));
  if (b.k === STR) return mk("=", s0, list([...b.v].map((c) => mkInt(c.codePointAt(0))), s));
  if (b.k === CMP && b.n === "." && b.a.length === 2) return terminals(b, s0, s);
  return addArgs(b, [s0, s]);
}

/* ------------------------------------------------------------------ builtins */
function installBuiltins(I) {
  const D = (name, arity, fn) => I.det.set(name + "/" + arity, fn);
  const N = (name, arity, fn) => I.nondet.set(name + "/" + arity, fn);
  const W = (t, o = {}) => writeTerm(t, o, I);
  const text = (t) => textOf(t);
  const intArg = (t) => { t = deref(t); if (t.k === VAR) throw instErr(); if (t.k !== INT) throw typeErr("integer", t); return t.v; };
  const num = (t) => { t = deref(t); if (t.k === VAR) throw instErr(); if (t.k !== INT && t.k !== FLT) throw typeErr("number", t); return t; };
  const atomArg = (t) => { t = deref(t); if (t.k === VAR) throw instErr(); if (t.k !== ATOM) throw typeErr("atom", t); return t.n; };
  const callableArg = (t) => { t = deref(t); if (t.k === VAR) throw instErr(); if (!isCallable(t)) throw typeErr("callable", t); return t; };
  // type checks
  D("var", 1, (a) => deref(a[0]).k === VAR); D("nonvar", 1, (a) => deref(a[0]).k !== VAR);
  D("atom", 1, (a) => deref(a[0]).k === ATOM); D("number", 1, (a) => { const k = deref(a[0]).k; return k === INT || k === FLT; });
  D("integer", 1, (a) => deref(a[0]).k === INT); D("float", 1, (a) => deref(a[0]).k === FLT);
  D("atomic", 1, (a) => { const k = deref(a[0]).k; return k !== VAR && k !== CMP; }); D("compound", 1, (a) => deref(a[0]).k === CMP);
  D("callable", 1, (a) => isCallable(deref(a[0]))); D("is_list", 1, (a) => isList(a[0])); D("string", 1, (a) => deref(a[0]).k === STR);
  D("ground", 1, (a) => isGround(a[0])); D("is_dict", 1, () => false); D("is_assoc", 1, (a) => { const t = deref(a[0]); return t === mkAtom("t") || (t.k === CMP && t.n === "t"); });
  // unification and comparison
  D("=", 2, (a) => unify(a[0], a[1])); D("\\=", 2, (a) => { const m = trail.length; const r = unify(a[0], a[1]); untrail(m); return !r; });
  D("==", 2, (a) => compare(a[0], a[1]) === 0); D("\\==", 2, (a) => compare(a[0], a[1]) !== 0);
  D("@<", 2, (a) => compare(a[0], a[1]) < 0); D("@>", 2, (a) => compare(a[0], a[1]) > 0); D("@=<", 2, (a) => compare(a[0], a[1]) <= 0); D("@>=", 2, (a) => compare(a[0], a[1]) >= 0);
  D("compare", 3, (a) => { const c = compare(a[1], a[2]); return unify(a[0], mkAtom(c < 0 ? "<" : c > 0 ? ">" : "=")); });
  D("unify_with_occurs_check", 2, (a) => unify(a[0], a[1]));
  // arithmetic
  D("is", 2, (a) => unify(a[0], num2term(evalArith(a[1]))));
  D("=:=", 2, (a) => numCmp(evalArith(a[0]), evalArith(a[1])) === 0); D("=\\=", 2, (a) => numCmp(evalArith(a[0]), evalArith(a[1])) !== 0);
  D("<", 2, (a) => numCmp(evalArith(a[0]), evalArith(a[1])) < 0); D(">", 2, (a) => numCmp(evalArith(a[0]), evalArith(a[1])) > 0);
  D("=<", 2, (a) => numCmp(evalArith(a[0]), evalArith(a[1])) <= 0); D(">=", 2, (a) => numCmp(evalArith(a[0]), evalArith(a[1])) >= 0);
  D("succ", 2, (a) => { const x = deref(a[0]); if (x.k === INT) { if (x.v < 0n) throw typeErr("not_less_than_zero", x); return unify(a[1], mkInt(x.v + 1n)); } const y = deref(a[1]); if (y.k === VAR) throw instErr(); if (y.k !== INT) throw typeErr("integer", y); if (y.v <= 0n) return false; return unify(x, mkInt(y.v - 1n)); });
  D("plus", 3, (a) => { const x = deref(a[0]), y = deref(a[1]), z = deref(a[2]); if (z.k === VAR) return unify(z, mkInt(intArg(x) + intArg(y))); if (y.k === VAR) return unify(y, mkInt(intArg(z) - intArg(x))); return unify(x, mkInt(intArg(z) - intArg(y))); });
  N("between", 3, function* (a) {
    const lo = intArg(a[0]), hiT = deref(a[1]), x = deref(a[2]);
    const hi = hiT.k === ATOM && (hiT.n === "inf" || hiT.n === "infinite") ? null : intArg(hiT);
    if (x.k === INT) { if (x.v >= lo && (hi === null || x.v <= hi)) yield true; return; }
    if (x.k !== VAR) throw typeErr("integer", x);
    for (let i = lo; hi === null || i <= hi; i++) { const m = trail.length; bind(x, mkInt(i)); yield true; untrail(m); }
  });
  // control-ish
  D("halt", 1, (a) => { throw new Halt(Number(intArg(a[0]))); });
  D("throw", 1, (a) => { const b = deref(a[0]); if (b.k === VAR) throw instErr(); throw new PrologError(resolve(b)); });
  D("garbage_collect", 0, () => true); D("nb_setval", 2, (a) => { I.globals.set(text(a[0]), resolve(a[1])); return true; }); D("b_setval", 2, (a) => { I.globals.set(text(a[0]), resolve(a[1])); return true; });
  D("nb_getval", 2, (a) => { const k = text(a[0]); if (!I.globals.has(k)) throw existErr("variable", mkAtom(k)); return unify(a[1], I.globals.get(k)); }); I.det.set("b_getval/2", I.det.get("nb_getval/2"));
  D("tab", 1, (a) => { I.write(" ".repeat(Math.max(0, Number(evalArith(a[0]))))); return true; });
  D("nl", 0, () => { I.write("\n"); return true; }); D("nl", 1, () => { I.write("\n"); return true; });
  D("write", 1, (a) => { I.write(W(a[0], {})); return true; }); D("print", 1, (a) => { I.write(W(a[0], { quoted: true })); return true; });
  D("write", 2, (a) => { I.write(W(a[1], {})); return true; }); D("writeln", 2, (a) => { I.write(W(a[1], {}) + "\n"); return true; });
  D("writeln", 1, (a) => { I.write(W(a[0], {}) + "\n"); return true; }); D("writeq", 1, (a) => { I.write(W(a[0], { quoted: true })); return true; });
  D("write_canonical", 1, (a) => { I.write(W(a[0], { quoted: true, ignore_ops: true, numbervars: false })); return true; });
  D("write_term", 2, (a) => { const o = {}; for (const x of listToArray(a[1])) { const d = deref(x); if (d.k === CMP && d.a.length === 1) o[d.n] = deref(d.a[0]) === TRUE; } I.write(W(a[0], o)); return true; });
  D("write_term", 3, (a) => { const o = {}; for (const x of listToArray(a[2])) { const d = deref(x); if (d.k === CMP && d.a.length === 1) o[d.n] = deref(d.a[0]) === TRUE; } I.write(W(a[1], o)); return true; });
  D("put_char", 1, (a) => { I.write(atomArg(a[0])); return true; }); D("flush_output", 0, () => { I.flush(); return true; }); D("flush_output", 1, () => { I.flush(); return true; });
  D("portray_clause", 1, (a) => { I.write(portray(a[0], I) + "\n"); return true; });
  D("listing", 1, (a) => { const spec = deref(a[0]); let n, ar = null; if (spec.k === CMP && spec.n === "/") { n = atomArg(spec.a[0]); ar = Number(intArg(spec.a[1])); } else n = atomArg(spec); for (const [k, p] of I.db) { const [pn, pa] = [k.slice(0, k.lastIndexOf("/")), +k.slice(k.lastIndexOf("/") + 1)]; if (pn !== n || (ar !== null && pa !== ar)) continue; if (p.dynamic || I.dynamic.has(k)) I.write(`:- dynamic ${pn}/${pa}.\n\n`); for (const c of p.clauses) { if (c.erased) continue; const env = []; const h = inst(c.head, env), b = inst(c.body, env); I.write(portray(b === TRUE ? h : mk(":-", h, b), I) + "\n"); } I.write("\n"); } return true; });
  D("format", 1, (a) => { I.write(format(text(a[0]), [], I)); return true; });
  D("format", 2, (a) => { I.write(format(text(a[0]), fmtArgs(a[1]), I)); return true; });
  D("format", 3, (a) => { const s = deref(a[0]); const out = format(text(a[1]), fmtArgs(a[2]), I); if (s.k === CMP && s.a.length === 1) { const kind = s.n; const v = kind === "atom" ? mkAtom(out) : kind === "string" ? mkStr(out) : kind === "codes" ? codesOf(out) : charsOf(out); return unify(s.a[0], v); } I.write(out); return true; });
  D("with_output_to", 2, function (a, run) {
    const s = deref(a[0]); if (s.k !== CMP) throw domErr("output_sink", s);
    I.capture.push([]); let ok;
    const sub = I.sub(a[1]);
    try { ok = sub.next(); } finally { sub.close(); }
    const out = I.capture.pop().join("");
    if (!ok) return false;
    const kind = s.n; return unify(s.a[0], kind === "atom" ? mkAtom(out) : kind === "string" ? mkStr(out) : kind === "codes" ? codesOf(out) : charsOf(out));
  });
  D("sformat", 3, (a) => unify(a[0], mkStr(format(text(a[1]), fmtArgs(a[2]), I))));
  D("term_to_atom", 2, (a) => { const t = deref(a[0]); if (t.k !== VAR) return unify(a[1], mkAtom(W(t, { quoted: true }))); return unify(t, parseTermText(text(a[1]), I)); });
  D("term_string", 2, (a) => { const t = deref(a[0]); if (t.k !== VAR) return unify(a[1], mkStr(W(t, { quoted: true }))); return unify(t, parseTermText(text(a[1]), I)); });
  // term inspection
  D("functor", 3, (a) => {
    const t = deref(a[0]);
    if (t.k === VAR) { const n = Number(intArg(a[2])), f = deref(a[1]); if (n === 0) return unify(t, f); if (f.k === CMP) throw typeErr("atomic", f); return unify(t, mkCmp(atomArg(f), Array.from({ length: n }, mkVar))); }
    if (t.k === CMP) return unify(a[1], mkAtom(t.n)) && unify(a[2], mkInt(t.a.length));
    return unify(a[1], t) && unify(a[2], mkInt(0));
  });
  N("arg", 3, function* (a) {
    const n = deref(a[0]), t = deref(a[1]); if (t.k !== CMP) throw typeErr("compound", t);
    if (n.k === INT) { const i = Number(n.v); if (i >= 1 && i <= t.a.length && unify(a[2], t.a[i - 1])) yield true; return; }
    for (let i = 0; i < t.a.length; i++) { const m = trail.length; if (unify(n, mkInt(i + 1)) && unify(a[2], t.a[i])) yield true; untrail(m); }
  });
  D("=..", 2, (a) => {
    const t = deref(a[0]);
    if (t.k === CMP) return unify(a[1], cons(mkAtom(t.n), list(t.a)));
    if (t.k !== VAR) return unify(a[1], list([t]));
    const l = listToArray(a[1]); if (!l.length) throw domErr("non_empty_list", NIL);
    const f = deref(l[0]); if (l.length === 1) return unify(t, f);
    return unify(t, mkCmp(atomArg(f), l.slice(1)));
  });
  D("copy_term", 2, (a) => unify(a[1], copyTerm(a[0])));
  D("term_variables", 2, (a) => unify(a[1], list(termVars(a[0]))));
  D("setarg", 3, (a) => { const i = Number(intArg(a[0])), t = deref(a[1]); const old = t.a[i - 1]; t.a[i - 1] = deref(a[2]); trail.push(() => { t.a[i - 1] = old; }); return true; });
  D("nb_setarg", 3, (a) => { const i = Number(intArg(a[0])), t = deref(a[1]); t.a[i - 1] = resolve(a[2]); return true; });
  D("numbervars", 3, (a) => { let n = Number(intArg(a[1])); for (const v of termVars(a[0])) bind(v, mk("$VAR", mkInt(n++))); return unify(a[2], mkInt(n)); });
  // atoms and strings
  D("atom_codes", 2, (a) => { const t = deref(a[0]); if (t.k !== VAR) return unify(a[1], codesOf(text(t))); return unify(t, mkAtom(text(a[1]))); });
  D("atom_chars", 2, (a) => { const t = deref(a[0]); if (t.k !== VAR) return unify(a[1], charsOf(text(t))); return unify(t, mkAtom(text(a[1]))); });
  D("char_code", 2, (a) => { const t = deref(a[0]); if (t.k === ATOM) return unify(a[1], mkInt(t.n.codePointAt(0))); return unify(t, mkAtom(String.fromCodePoint(Number(intArg(a[1]))))); });
  D("atom_length", 2, (a) => unify(a[1], mkInt([...text(a[0])].length))); D("string_length", 2, (a) => unify(a[1], mkInt([...text(a[0])].length)));
  D("atom_number", 2, (a) => { const t = deref(a[0]); if (t.k === VAR) { const n = deref(a[1]); if (n.k === VAR) throw instErr(); return unify(t, mkAtom(text(n))); } const n = parseNumber(text(t)); return n ? unify(a[1], n) : false; });
  D("number_codes", 2, (a) => { const t = deref(a[0]); if (t.k !== VAR) return unify(a[1], codesOf(text(t))); const n = parseNumber(text(a[1])); if (!n) throw err(mk("syntax_error", mkAtom("illegal_number"))); return unify(t, n); });
  D("number_chars", 2, (a) => { const t = deref(a[0]); if (t.k !== VAR) return unify(a[1], charsOf(text(t))); const n = parseNumber(text(a[1])); if (!n) throw err(mk("syntax_error", mkAtom("illegal_number"))); return unify(t, n); });
  D("atom_string", 2, (a) => { const t = deref(a[0]); if (t.k !== VAR) return unify(a[1], mkStr(text(t))); return unify(t, mkAtom(text(a[1]))); });
  D("number_string", 2, (a) => { const s = deref(a[1]); if (s.k !== VAR) { const n = parseNumber(text(s)); return n ? unify(a[0], n) : false; } return unify(s, mkStr(text(a[0]))); });
  D("atom_to_term", 3, (a) => { const rd = new Reader(text(a[0]) + " .", I); const t = rd.readTerm(); return unify(a[1], t) && unify(a[2], list(rd.varList.map(([n, v]) => mk("=", mkAtom(n), v)))); });
  D("string_chars", 2, (a) => { const t = deref(a[0]); if (t.k !== VAR) return unify(a[1], charsOf(text(t))); return unify(t, mkStr(text(a[1]))); });
  D("string_codes", 2, (a) => { const t = deref(a[0]); if (t.k !== VAR) return unify(a[1], codesOf(text(t))); return unify(t, mkStr(text(a[1]))); });
  D("string_to_atom", 2, (a) => { const t = deref(a[0]); if (t.k !== VAR) return unify(a[1], mkAtom(text(t))); return unify(t, mkStr(text(a[1]))); });
  D("string_code", 3, (a) => { const i = Number(intArg(a[0])), s = [...text(a[1])]; return i >= 1 && i <= s.length && unify(a[2], mkInt(s[i - 1].codePointAt(0))); });
  D("string", 1, (a) => deref(a[0]).k === STR);
  D("text_to_string", 2, (a) => unify(a[1], mkStr(text(a[0]))));
  D("string_number_", 2, () => false);
  D("term_string", 3, (a) => unify(a[1], mkStr(W(a[0], { quoted: true }))));
  D("string_lower", 2, (a) => unify(a[1], mkStr(text(a[0]).toLowerCase()))); D("string_upper", 2, (a) => unify(a[1], mkStr(text(a[0]).toUpperCase())));
  D("upcase_atom", 2, (a) => unify(a[1], mkAtom(text(a[0]).toUpperCase()))); D("downcase_atom", 2, (a) => unify(a[1], mkAtom(text(a[0]).toLowerCase())));
  D("normalize_space", 2, (a) => { const s = deref(a[0]); const out = text(a[1]).trim().split(/\s+/).join(" "); if (s.k !== CMP) throw domErr("output_sink", s); return unify(s.a[0], s.n === "atom" ? mkAtom(out) : s.n === "string" ? mkStr(out) : s.n === "codes" ? codesOf(out) : charsOf(out)); });
  D("split_string", 4, (a) => {
    const s = text(a[0]), seps = text(a[1]), pad = text(a[2]); const parts = [];
    let cur = ""; if (seps === "") parts.push(s); else { for (const c of s) { if (seps.includes(c)) { parts.push(cur); cur = ""; } else cur += c; } parts.push(cur); }
    const strip = (x) => { let st = 0, en = x.length; while (st < en && pad.includes(x[st])) st++; while (en > st && pad.includes(x[en - 1])) en--; return x.slice(st, en); };
    return unify(a[3], list(parts.map((p) => mkStr(strip(p)))));
  });
  D("string_concat", 3, (a) => { const x = deref(a[0]), y = deref(a[1]); if (x.k !== VAR && y.k !== VAR) return unify(a[2], mkStr(text(x) + text(y))); const z = text(a[2]); if (x.k !== VAR) { const p = text(x); return z.startsWith(p) && unify(y, mkStr(z.slice(p.length))); } if (y.k !== VAR) { const p = text(y); return z.endsWith(p) && unify(x, mkStr(z.slice(0, z.length - p.length))); } throw instErr(); });
  N("atom_concat", 3, function* (a) {
    const x = deref(a[0]), y = deref(a[1]);
    if (x.k !== VAR && y.k !== VAR) { if (unify(a[2], mkAtom(text(x) + text(y)))) yield true; return; }
    const z = [...text(a[2])];
    for (let i = 0; i <= z.length; i++) { const m = trail.length; if (unify(x, mkAtom(z.slice(0, i).join(""))) && unify(y, mkAtom(z.slice(i).join("")))) yield true; untrail(m); }
  });
  const subText = (mkT) => function* (a) {
    const s = [...text(a[0])], n = s.length, subT = deref(a[4]);
    const Bt = deref(a[1]), Lt = deref(a[2]), At = deref(a[3]);
    if (subT.k !== VAR) {
      const sub = [...text(subT)]; const sl = sub.length, str = s.join("");
      if (Bt.k === INT) { const b = Number(Bt.v); if (s.slice(b, b + sl).join("") === sub.join("") && unify(Lt, mkInt(sl)) && unify(At, mkInt(n - b - sl))) yield true; return; }
      let from = 0;
      for (;;) {
        const idx = indexOfCp(s, sub, from); if (idx < 0) return;
        const m = trail.length; if (unify(Bt, mkInt(idx)) && unify(Lt, mkInt(sl)) && unify(At, mkInt(n - idx - sl))) yield true; untrail(m);
        from = idx + 1;
      }
    }
    const fixed = (t) => (t.k === INT ? Number(t.v) : null);
    const b0 = fixed(Bt), l0 = fixed(Lt), a0 = fixed(At);
    for (let b = 0; b <= n; b++) {
      if (b0 !== null && b !== b0) continue;
      for (let l = 0; b + l <= n; l++) {
        if (l0 !== null && l !== l0) continue; if (a0 !== null && n - b - l !== a0) continue;
        const m = trail.length;
        if (unify(Bt, mkInt(b)) && unify(Lt, mkInt(l)) && unify(At, mkInt(n - b - l)) && unify(subT, mkT(s.slice(b, b + l).join("")))) yield true;
        untrail(m);
      }
    }
  };
  N("sub_atom", 5, subText(mkAtom)); N("sub_string", 5, subText(mkStr));
  D("atomic_list_concat", 2, (a) => unify(a[1], mkAtom(listToArray(a[0]).map(text).join(""))));
  D("atomic_list_concat", 3, (a) => {
    const sep = text(a[1]); const l = deref(a[0]);
    let items = null; try { items = listToArray(l); if (items.some((x) => deref(x).k === VAR)) items = null; } catch (_) { items = null; }
    if (items) return unify(a[2], mkAtom(items.map(text).join(sep)));
    if (sep === "") throw domErr("non_empty_atom", deref(a[1]));
    return unify(l, list(text(a[2]).split(sep).map((p) => mkAtom(p))));
  });
  N("char_type", 2, function* (a) {
    const c = deref(a[0]), ty = deref(a[1]); if (c.k === VAR) throw instErr();
    const ch = text(c), tn = ty.k === CMP ? ty.n : ty.n;
    const test = { alpha: /^[\p{L}\p{N}_]$/u, alnum: /^[\p{L}\p{N}]$/u, digit: /^\d$/, space: /^\s$/, white: /^[ \t]$/, upper: /^\p{Lu}$/u, lower: /^\p{Ll}$/u, punct: /^[!-/:-@[-`{-~]$/, csym: /^[\p{L}\p{N}_]$/u, csymf: /^[\p{L}_]$/u, graph: /^[!-~]$/, print: /^[ -~]$/, end_of_line: /^[\n\r]$/ }[tn];
    if (!test) { if (tn === "to_lower" || tn === "to_upper" || tn === "upper" || tn === "lower") { /* fallthrough below */ } else return; }
    if (ty.k === CMP) {
      const arg = ty.a[0];
      if (tn === "digit") { if (/^\d$/.test(ch) && unify(arg, mkInt(+ch))) yield true; return; }
      if (tn === "to_lower") { if (unify(arg, mkAtom(ch.toLowerCase()))) yield true; return; }
      if (tn === "to_upper") { if (unify(arg, mkAtom(ch.toUpperCase()))) yield true; return; }
      if (tn === "upper") { if (/^\p{Lu}$/u.test(ch) && unify(arg, mkAtom(ch.toLowerCase()))) yield true; return; }
      if (tn === "lower") { if (/^\p{Ll}$/u.test(ch) && unify(arg, mkAtom(ch.toUpperCase()))) yield true; return; }
      return;
    }
    if (test.test(ch)) yield true;
  });
  I.nondet.set("code_type/2", function* (a) { const c = deref(a[0]); const ch = c.k === INT ? mkAtom(String.fromCodePoint(Number(c.v))) : c; yield* I.nondet.get("char_type/2").call(I, [ch, a[1]]); });
  // sorting and lists in JS
  N("length", 2, function* (a) {
    let t = deref(a[0]), n = 0;
    while (t.k === CMP && t.n === "." && t.a.length === 2) { n++; t = deref(t.a[1]); }
    if (t === NIL) { if (unify(a[1], mkInt(n))) yield true; return; }
    if (t.k !== VAR) throw typeErr("list", deref(a[0]));
    const L = deref(a[1]);
    if (L.k === INT) { const k = Number(L.v) - n; if (k >= 0 && unify(t, list(Array.from({ length: k }, mkVar)))) yield true; return; }
    if (L.k !== VAR) throw typeErr("integer", L);
    for (let k = 0; ; k++) { const m = trail.length; if (unify(t, list(Array.from({ length: k }, mkVar))) && unify(L, mkInt(n + k))) yield true; untrail(m); }
  });
  D("msort", 2, (a) => unify(a[1], list(listToArray(a[0]).sort(compare))));
  D("sort", 2, (a) => { const l = listToArray(a[0]).sort(compare); return unify(a[1], list(l.filter((x, i) => i === 0 || compare(x, l[i - 1]) !== 0))); });
  D("sort", 4, (a) => {
    const k = Number(intArg(a[0])), o = atomArg(a[1]), l = listToArray(a[2]);
    const key = (x) => { if (!k) return x; const d = deref(x); if (d.k !== CMP) throw typeErr("compound", d); return d.a[k - 1]; };
    const cmp = (x, y) => compare(key(x), key(y)); const dir = o[0] === "@" && o[1] === ">" ? -1 : 1;
    let s = [...l].sort((x, y) => dir * cmp(x, y));
    if (o === "@<" || o === "@>") s = s.filter((x, i) => i === 0 || cmp(x, s[i - 1]) !== 0);
    return unify(a[3], list(s));
  });
  D("keysort", 2, (a) => { const l = listToArray(a[0]).map((x, i) => { const d = deref(x); if (d.k === VAR) throw instErr(); if (d.k !== CMP || d.n !== "-" || d.a.length !== 2) throw typeErr("pair", d); return [d, i]; }); l.sort((x, y) => compare(x[0].a[0], y[0].a[0]) || x[1] - y[1]); return unify(a[1], list(l.map((x) => x[0]))); });
  D("list_to_ord_set", 2, (a) => { const l = listToArray(a[0]).sort(compare); return unify(a[1], list(l.filter((x, i) => i === 0 || compare(x, l[i - 1]) !== 0))); });
  D("random", 1, (a) => unify(a[0], mkFlt(Math.random())));
  D("random_between", 3, (a) => { const lo = intArg(a[0]), hi = intArg(a[1]); return unify(a[2], mkInt(lo + BigInt(Math.floor(Math.random() * Number(hi - lo + 1n))))); });
  D("random_member", 2, (a) => { const l = listToArray(a[1]); return unify(a[0], l[Math.floor(Math.random() * l.length)]); });
  D("random_permutation", 2, (a) => { const l = listToArray(a[0]); for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return unify(a[1], list(l)); });
  D("get_time", 1, (a) => unify(a[0], mkFlt(Date.now() / 1000)));
  D("statistics", 2, (a) => { const k = atomArg(a[0]); const ms = Math.floor(performance.now()); if (k === "inferences") return unify(a[1], mkInt(I.steps)); return unify(a[1], list([mkInt(ms), mkInt(0)])); });
  // database
  const clauseParts = (t) => { t = deref(t); let h = t, b = TRUE; if (t.k === CMP && t.n === ":-" && t.a.length === 2) { h = deref(t.a[0]); b = deref(t.a[1]); } if (h.k === CMP && h.n === ":" && h.a.length === 2) h = deref(h.a[1]); return [callableArg(h), b]; };
  D("assert", 1, (a) => { I.addClause(copyTerm(a[0])); const [h] = clauseParts(a[0]); I.pred(keyOf(h)).dynamic = true; return true; });
  D("assertz", 1, (a) => { I.addClause(copyTerm(a[0])); const [h] = clauseParts(a[0]); I.pred(keyOf(h)).dynamic = true; return true; });
  D("asserta", 1, (a) => { I.addClause(copyTerm(a[0]), true); const [h] = clauseParts(a[0]); I.pred(keyOf(h)).dynamic = true; return true; });
  N("retract", 1, function* (a) {
    const [h, b] = clauseParts(a[0]); const p = I.db.get(keyOf(h)); if (!p) return;
    for (const c of [...p.clauses]) {
      if (c.erased) continue;
      const m = trail.length, env = [];
      if (unify(h, inst(c.head, env)) && unify(b, inst(c.body, env))) { c.erased = true; p.clauses = p.clauses.filter((x) => x !== c); yield true; return; }
      untrail(m);
    }
  });
  D("retractall", 1, (a) => { const h = callableArg(a[0]), key = keyOf(h); let p = I.db.get(key); if (!p) { I.pred(key).dynamic = true; return true; } for (const c of [...p.clauses]) { const m = trail.length, env = []; if (unify(h, inst(c.head, env))) { c.erased = true; p.clauses = p.clauses.filter((x) => x !== c); } untrail(m); } return true; });
  D("abolish", 1, (a) => { const s = deref(a[0]); I.db.delete(text(s.a[0]) + "/" + s.a[1].v); return true; });
  N("clause", 2, function* (a) {
    const h = callableArg(a[0]); const p = I.db.get(keyOf(h)); if (!p) return;
    for (const c of p.clauses) { if (c.erased) continue; const m = trail.length, env = []; if (unify(h, inst(c.head, env)) && unify(a[1], inst(c.body, env))) yield true; untrail(m); }
  });
  const declDynamic = (spec) => { spec = deref(spec); if (spec.k === CMP && (spec.n === "," || spec.n === "/") && spec.n === ",") { declDynamic(spec.a[0]); declDynamic(spec.a[1]); return; } if (spec.k === CMP && spec.n === "." ) { for (const x of listToArray(spec)) declDynamic(x); return; } if (spec.k === CMP && spec.n === "/" ) { const key = atomArg(spec.a[0]) + "/" + intArg(spec.a[1]); const p = I.pred(key); p.dynamic = true; I.dynamic.add(key); if (!p.clauses.length) I.dynamic.add(key); return; } if (spec === NIL) return; throw typeErr("predicate_indicator", spec); };
  D("dynamic", 1, (a) => { declDynamic(a[0]); return true; }); D("discontiguous", 1, () => true); D("multifile", 1, () => true); D("table", 1, () => true); D("module", 2, () => true);
  D("use_module", 1, () => true); D("use_module", 2, () => true); D("ensure_loaded", 1, (a) => { I.consultFile(text(a[0])); return true; }); D("set_stream", 2, () => true); D("style_check", 1, () => true); D("license", 1, () => true);
  D("initialization", 1, (a) => { I.initGoals.push({ goal: a[0] }); return true; });
  D("consult", 1, (a) => { const t = deref(a[0]); const names = t.k === CMP && t.n === "." ? listToArray(t).map(text) : [text(t)]; for (const n of names) if (!I.consultFile(n)) throw existErr("source_sink", mkAtom(n)); return true; });
  D("set_prolog_flag", 2, (a) => { I.flags[atomArg(a[0])] = text(a[1]); return true; });
  D("current_prolog_flag", 2, (a) => { const k = deref(a[0]); if (k.k === ATOM && k.n === "bounded") return unify(a[1], FALSE); if (k.k === ATOM && k.n === "max_integer") return unify(a[1], mkInt(9223372036854775807n)); if (k.k === ATOM && k.n === "min_integer") return unify(a[1], mkInt(-9223372036854775808n)); if (k.k === ATOM && I.flags[k.n] !== undefined) return unify(a[1], mkAtom(I.flags[k.n])); return false; });
  D("op", 3, (a) => {
    const p = Number(intArg(a[0])), ty = atomArg(a[1]); const names = deref(a[2]).k === CMP && deref(a[2]).n === "." ? listToArray(a[2]).map(atomArg) : [atomArg(a[2])];
    for (const n of names) { const tbl = ty.length === 3 ? I.ops.infix : ty[0] === "f" ? I.ops.prefix : I.ops.postfix; if (p === 0) tbl.delete(n); else tbl.set(n, { p, type: ty }); }
    return true;
  });
  N("current_op", 3, function* (a) {
    for (const [tbl] of [[I.ops.prefix], [I.ops.infix], [I.ops.postfix]]) for (const [n, o] of tbl) { const m = trail.length; if (unify(a[0], mkInt(o.p)) && unify(a[1], mkAtom(o.type)) && unify(a[2], mkAtom(n))) yield true; untrail(m); }
  });
  N("current_predicate", 1, function* (a) {
    const s = deref(a[0]); if (s.k !== CMP || s.n !== "/") throw typeErr("predicate_indicator", s);
    for (const [k, p] of [...I.db]) { if (I.library.has(k) || (!p.clauses.length && !p.dynamic)) continue; const i = k.lastIndexOf("/"); const m = trail.length; if (unify(s.a[0], mkAtom(k.slice(0, i))) && unify(s.a[1], mkInt(+k.slice(i + 1)))) yield true; untrail(m); }
  });
  D("predicate_property", 2, (a) => { const h = deref(a[0]); if (!isCallable(h)) return false; const k = keyOf(h); if (I.db.has(k)) return unify(a[1], I.db.get(k).dynamic ? mkAtom("dynamic") : mkAtom("defined")); if (I.det.has(k) || I.nondet.has(k)) return unify(a[1], mkAtom("built_in")); return false; });
  D("read_term_from_atom", 3, (a) => unify(a[1], parseTermText(text(a[0]), I)));
  D("sleep", 1, () => true); D("shell", 1, () => true); D("shell", 2, (a) => unify(a[1], mkInt(0)));
  D("prompt", 2, () => true); D("garbage_collect_", 0, () => true); D("nodebug", 0, () => true); D("notrace", 0, () => true);
  D("tab", 2, (a) => { I.write(" ".repeat(Math.max(0, Number(evalArith(a[1]))))); return true; });
  D("print_message", 2, (a) => { const k = deref(a[0]); if (k.n === "error") I.io.err(messageOf(a[1], I) + "\n"); return true; });
  D("print_message_lines", 3, () => true); D("message_to_codes", 3, () => true);
  D("assertion", 1, (a) => { const s = I.sub(a[0]); const ok = s.next(); s.close(); if (!ok) throw new PrologError(mk("assertion_failed", copyTerm(a[0]))); return true; });
  D("must_be", 2, (a) => {
    const ty = deref(a[0]), v = deref(a[1]), tn = ty.n;
    const bad = () => { if (v.k === VAR) throw instErr(); throw typeErr(tn, v); };
    switch (tn) { case "integer": if (v.k !== INT) bad(); break; case "atom": if (v.k !== ATOM) bad(); break; case "callable": if (!isCallable(v)) bad(); break; case "var": if (v.k !== VAR) throw err(mk("uninstantiation_error", v)); break; case "boolean": if (v !== TRUE && v !== FALSE) bad(); break; case "list": case "proper_list": if (!isList(v)) bad(); break; case "number": if (v.k !== INT && v.k !== FLT) bad(); break; case "atomic": if (v.k === VAR || v.k === CMP) bad(); break; case "positive_integer": if (v.k !== INT) bad(); if (v.v <= 0n) throw typeErr("positive_integer", v); break; case "nonneg": if (v.k !== INT) bad(); if (v.v < 0n) throw typeErr("nonneg", v); break; default: break; }
    return true;
  });
  D("nb_current", 2, (a) => { const k = deref(a[0]); return k.k !== VAR && I.globals.has(text(k)) && unify(a[1], I.globals.get(text(k))); });
  D("dcg_translate_rule", 2, (a) => unify(a[1], dcgTransform(deref(a[0]))));
  D("expand_term", 2, (a) => { const t = deref(a[0]); return unify(a[1], t.k === CMP && t.n === "-->" ? dcgTransform(t) : t); });
}
function indexOfCp(s, sub, from) { outer: for (let i = from; i + sub.length <= s.length; i++) { for (let j = 0; j < sub.length; j++) if (s[i + j] !== sub[j]) continue outer; return i; } return -1; }
function fmtArgs(t) { t = deref(t); if (t === NIL || (t.k === CMP && t.n === "." && t.a.length === 2 && isList(t))) return listToArray(t); return [t]; }
function parseTermText(s, I) { const rd = new Reader(s + " .", I); const t = rd.readTerm(); if (t === null) throw err(mk("syntax_error", mkAtom("end_of_file"))); return t; }
function portray(t, I) {
  t = copyTerm(t); let i = 0; for (const v of termVars(t)) bind(v, mk("$VAR", mkInt(i++)));
  const o = { quoted: true, spacing: true };
  t = deref(t);
  if (t.k === CMP && t.n === ":-" && t.a.length === 2) {
    const body = deref(t.a[1]); const goals = []; let b = body; while (b.k === CMP && b.n === "," && b.a.length === 2) { goals.push(b.a[0]); b = deref(b.a[1]); } goals.push(b);
    return writeTerm(t.a[0], o, I) + " :-\n" + goals.map((g) => "    " + writeTerm(g, { ...o, priority: 999 }, I)).join(",\n") + ".";
  }
  return writeTerm(t, o, I) + ".";
}

/* ------------------------------------------------------------------ format/2 */
function format(f, args, I) {
  let out = "", lineStart = 0, segStart = 0, fills = [], ai = 0;
  const nextArg = () => { if (ai >= args.length) throw err(mk("format", mkStr("not enough arguments"))); return args[ai++]; };
  const col = () => out.length - lineStart;
  const chars = [...f];
  const doColumn = (target) => {
    const cur = col(), pad = target - cur;
    if (pad > 0) {
      const seg = out.slice(segStart);
      if (!fills.length) out += " ".repeat(pad);
      else {
        const per = Math.floor(pad / fills.length); let extra = pad - per * fills.length; let res = "", last = 0;
        fills.forEach((fp, i) => { res += seg.slice(last, fp.pos - segStart) + fp.ch.repeat(per + (i === fills.length - 1 ? extra : 0)); last = fp.pos - segStart; });
        out = out.slice(0, segStart) + res + seg.slice(last);
      }
    }
    segStart = out.length; fills = [];
  };
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (c !== "~") { out += c; if (c === "\n") { lineStart = out.length; segStart = out.length; fills = []; } continue; }
    i++; let numArg = null, d = chars[i];
    if (d === "*") { numArg = Number(deref(nextArg()).v); d = chars[++i]; }
    else if (d === "`") { numArg = chars[i + 1].codePointAt(0); i += 2; d = chars[i]; }
    else if (/\d/.test(d)) { let s = ""; while (/\d/.test(chars[i])) s += chars[i++]; numArg = +s; d = chars[i]; }
    switch (d) {
      case "w": out += writeTerm(nextArg(), {}, I); break;
      case "p": out += writeTerm(nextArg(), { quoted: true }, I); break;
      case "q": out += writeTerm(nextArg(), { quoted: true }, I); break;
      case "a": { const x = deref(nextArg()); out += textOf(x); break; }
      case "d": case "D": {
        const x = deref(nextArg()); if (x.k === VAR) throw instErr(); if (x.k !== INT) throw err(mk("format", mkStr("~d expects an integer argument")));
        let s = (x.v < 0n ? -x.v : x.v).toString(), frac = "";
        if (numArg) { s = s.padStart(numArg + 1, "0"); frac = "." + s.slice(-numArg); s = s.slice(0, -numArg); }
        if (d === "D") s = s.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
        out += (x.v < 0n ? "-" : "") + s + frac; break;
      }
      case "f": case "e": case "g": {
        let x = evalArith(nextArg()); const n = numArg ?? 6;
        if (d === "f") { if (big(x) && n === 0) out += x.toString(); else if (big(x)) out += x.toString() + (n ? "." + "0".repeat(n) : ""); else out += x.toFixed(n); }
        else if (d === "e") out += toNum(x).toExponential(n).replace(/e([+-])(\d)$/, "e$10$2"); else out += String(toNum(x));
        break;
      }
      case "n": out += "\n".repeat(numArg ?? 1); lineStart = out.length; segStart = out.length; fills = []; break;
      case "c": { const code = Number(deref(nextArg()).v); out += String.fromCodePoint(code).repeat(numArg ?? 1); break; }
      case "r": case "R": { const x = deref(nextArg()); let s = x.v.toString(numArg ?? 8); out += d === "R" ? s.toUpperCase() : s; break; }
      case "s": out += textOf(nextArg()); break;
      case "i": nextArg(); break;
      case "~": out += "~"; break;
      case "t": fills.push({ pos: out.length, ch: numArg ? String.fromCodePoint(numArg) : " " }); break;
      case "|": doColumn(numArg ?? col()); break;
      case "+": doColumn(segStart - lineStart + (numArg ?? 8)); break;
      default: throw err(mk("format", mkStr(`unknown directive ~${d}`)));
    }
  }
  if (ai < args.length) throw err(mk("format", mkStr("too many arguments")));
  return out;
}

/* ------------------------------------------------------------------ entry point */
export async function runProlog({ files, entry, io }) {
  const I = new Interp(files, io);
  const readLine = (prompt) => { if (!io.inputSync) throw err(mk("permission_error", mkAtom("input"), mkAtom("stream"), mkAtom("user_input")), mkAtom("reading_needs_full_mode")); return io.inputSync(prompt); };
  I.det.set("read/1", (a) => {
    let text = I.stdinBuf; I.stdinBuf = "";
    for (;;) {
      if (/\.\s*$/.test(text.trim() + " ") && text.trim()) break;
      const line = readLine("|: ");
      if (line === null) { if (!text.trim()) return unify(a[0], mkAtom("end_of_file")); break; }
      text += line + "\n";
    }
    return unify(a[0], parseTermText(text.replace(/\.\s*$/, ""), I));
  });
  I.det.set("read/2", (a) => I.det.get("read/1")([a[1]]));
  I.det.set("read_line_to_string/2", (a) => { const l = readLine(""); return unify(a[1], l === null ? mkAtom("end_of_file") : mkStr(l.replace(/\r?\n$/, ""))); });
  I.det.set("read_line_to_codes/2", (a) => { const l = readLine(""); return unify(a[1], l === null ? mkInt(-1) : codesOf(l.replace(/\r?\n$/, ""))); });
  return I.main(entry);
}
export const _test = { Reader, writeTerm, Interp };
