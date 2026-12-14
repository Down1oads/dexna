// A built-in AWK (POSIX awk with the common gawk extras): patterns and actions, BEGIN/END, ranges,
// fields, associative arrays, user functions, printf, getline, and the string and math built-ins.
//
// Input: name project files in a comment at the top ("# input: data.txt more.txt"). Without one, a
// program that reads input asks for lines in the terminal (an empty line ends the input).

class AwkError extends Error {}
class Next {} class NextFile {} class Exit { constructor(code) { this.code = code; } }
class Break {} class Continue {} class Return { constructor(v) { this.v = v; } }

const BUILTINS = new Set(["length", "substr", "index", "split", "sub", "gsub", "match", "sprintf", "sin", "cos", "atan2", "exp", "log", "sqrt", "int", "rand", "srand", "tolower", "toupper", "system", "close", "fflush", "strftime", "systime", "gensub", "asort", "asorti"]);
const KEYWORDS = new Set(["BEGIN", "END", "function", "func", "if", "else", "while", "for", "do", "break", "continue", "next", "nextfile", "exit", "return", "delete", "in", "getline", "print", "printf"]);

/* ------------------------------ lexer ------------------------------ */
function lex(src) {
  const toks = []; let i = 0, line = 1;
  const push = (t, v, extra = {}) => toks.push({ t, v, line, ...extra });
  const regexOk = () => {
    const p = toks[toks.length - 1];
    if (!p) return true;
    if (p.t === "num" || p.t === "str" || p.t === "re" || p.t === "name" || p.t === "func" || p.t === "builtin") return false;
    if (p.t === "op" && (p.v === ")" || p.v === "]" || p.v === "$" || p.v === "++" || p.v === "--")) return false;
    if (p.t === "kw" && p.v === "getline") return false;
    return true;
  };
  while (i < src.length) {
    const c = src[i];
    if (c === "\\" && src[i + 1] === "\n") { i += 2; line++; continue; }
    if (c === "\\" && src[i + 1] === "\r" && src[i + 2] === "\n") { i += 3; line++; continue; }
    if (c === " " || c === "\t" || c === "\r") { i++; continue; }
    if (c === "\n") { push("nl", "\n"); i++; line++; continue; }
    if (c === "#") { while (i < src.length && src[i] !== "\n") i++; continue; }
    if (c === '"') {
      let s = ""; i++;
      while (i < src.length && src[i] !== '"') {
        if (src[i] === "\n") throw new AwkError(`line ${line}: unterminated string`);
        if (src[i] === "\\") { i++; s += unescape(src, i, (n) => (i = n)); continue; }
        s += src[i++];
      }
      i++; push("str", s); continue;
    }
    if (c === "/" && regexOk()) {
      let s = ""; i++; let inClass = false;
      while (i < src.length && (src[i] !== "/" || inClass)) {
        if (src[i] === "\n") throw new AwkError(`line ${line}: unterminated regular expression`);
        if (src[i] === "\\" && i + 1 < src.length) { if (src[i + 1] === "/") { s += "/"; i += 2; continue; } s += src[i] + src[i + 1]; i += 2; continue; }
        if (src[i] === "[" && !inClass) { inClass = true; s += src[i++]; if (src[i] === "^") s += src[i++]; if (src[i] === "]") s += src[i++]; continue; }
        if (src[i] === "]" && inClass) inClass = false;
        s += src[i++];
      }
      i++; push("re", s); continue;
    }
    const num = /^(0[xX][0-9a-fA-F]+|(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?)/.exec(src.slice(i, i + 64));
    if (num && /[\d.]/.test(c)) { push("num", Number(num[0])); i += num[0].length; continue; }
    const id = /^[A-Za-z_]\w*/.exec(src.slice(i, i + 256));
    if (id) {
      const w = id[0]; i += w.length;
      if (KEYWORDS.has(w)) push("kw", w === "func" ? "function" : w);
      else if (BUILTINS.has(w)) push("builtin", w);
      else if (src[i] === "(") push("func", w);
      else push("name", w);
      continue;
    }
    const ops = ["**=", "^=", "+=", "-=", "*=", "/=", "%=", "==", "<=", ">=", "!=", "!~", "&&", "||", "++", "--", ">>", "**", "|&"];
    const op = ops.find((o) => src.startsWith(o, i));
    if (op) { push("op", op === "**=" ? "^=" : op === "**" ? "^" : op); i += op.length; continue; }
    if ("{}()[];,+-*/%^!<>|?:~$=".includes(c)) { push("op", c); i++; continue; }
    throw new AwkError(`line ${line}: unexpected character '${c}'`);
  }
  push("eof", null);
  return toks;
}
function unescape(src, i, set) {
  const c = src[i];
  const map = { n: "\n", t: "\t", r: "\r", "\\": "\\", '"': '"', "/": "/", a: "\x07", b: "\b", f: "\f", v: "\v" };
  if (c in map) { set(i + 1); return map[c]; }
  if (/[0-7]/.test(c)) { const m = /^[0-7]{1,3}/.exec(src.slice(i)); set(i + m[0].length); return String.fromCharCode(parseInt(m[0], 8)); }
  set(i + 1); return "\\" + c;
}

/* ------------------------------ parser ------------------------------ */
function parse(src) {
  const toks = lex(src); let p = 0;
  const peek = (o = 0) => toks[p + o];
  const is = (t, v) => peek().t === t && (v === undefined || peek().v === v);
  const isOp = (v) => is("op", v);
  const next = () => toks[p++];
  const fail = (msg) => { throw new AwkError(`line ${peek().line}: ${msg}${peek().t === "eof" ? " (at the end of the program)" : ` near '${peek().v === "\n" ? "newline" : peek().v}'`}`); };
  const expect = (t, v) => { if (!is(t, v)) fail(`expected '${v ?? t}'`); return next(); };
  const nls = () => { while (is("nl")) next(); };
  const terms = () => { while (is("nl") || isOp(";")) next(); };

  const prog = { begin: [], end: [], rules: [], funcs: Object.create(null) };
  terms();
  while (!is("eof")) {
    if (is("kw", "BEGIN")) { next(); nls(); prog.begin.push(block()); }
    else if (is("kw", "END")) { next(); nls(); prog.end.push(block()); }
    else if (is("kw", "function")) {
      next(); const name = is("func") || is("name") ? next().v : fail("expected a function name");
      expect("op", "("); const params = [];
      while (!isOp(")")) { params.push(expect("name").v); if (isOp(",")) { next(); nls(); } }
      next(); nls();
      prog.funcs[name] = { params, body: block() };
    } else {
      let pat = null, pat2 = null;
      if (!isOp("{")) { pat = expr(); if (isOp(",")) { next(); nls(); pat2 = expr(); } }
      const body = isOp("{") ? block() : null;
      prog.rules.push({ pat, pat2, body, inRange: false });
    }
    terms();
  }
  return prog;

  function block() {
    expect("op", "{"); const list = [];
    terms();
    while (!isOp("}")) { list.push(stmt()); terms(); }
    next();
    return { k: "block", list };
  }
  function simpleEnd() { if (isOp(";") || is("nl")) { next(); return; } if (isOp("}") || is("eof")) return; fail("expected ';' or a new line"); }
  function stmt() {
    if (isOp("{")) return block();
    if (isOp(";")) { next(); return { k: "block", list: [] }; }
    const t = peek();
    if (t.t === "kw") {
      switch (t.v) {
        case "if": {
          next(); expect("op", "("); const c = expr(); expect("op", ")"); nls();
          const a = stmt(); const save = p; terms();
          if (is("kw", "else")) { next(); nls(); return { k: "if", c, a, b: stmt() }; }
          p = save; return { k: "if", c, a };
        }
        case "while": { next(); expect("op", "("); const c = expr(); expect("op", ")"); if (isOp(";")) { next(); return { k: "while", c, body: { k: "block", list: [] } }; } nls(); return { k: "while", c, body: stmt() }; }
        case "do": { next(); nls(); const body = stmt(); terms(); expect("kw", "while"); expect("op", "("); const c = expr(); expect("op", ")"); simpleEnd(); return { k: "do", body, c }; }
        case "for": {
          next(); expect("op", "(");
          if ((is("name") && peek(1).t === "kw" && peek(1).v === "in") || (isOp("(") && peek(1).t === "name" && peek(2).t === "kw" && peek(2).v === "in" && peek(3).t === "name" && peek(4).t === "op" && peek(4).v === ")" && peek(5).t === "op" && peek(5).v === ")")) {
            const paren = isOp("(") && next();
            const v = next().v; next(); const arr = expect("name").v; if (paren) expect("op", ")"); expect("op", ")"); nls();
            return { k: "forin", v, arr, body: stmt() };
          }
          const init = isOp(";") ? null : simpleStmt(); expect("op", ";"); nls();
          const c = isOp(";") ? null : expr(); expect("op", ";"); nls();
          const step = isOp(")") ? null : simpleStmt(); expect("op", ")");
          if (isOp(";")) { next(); return { k: "for", init, c, step, body: { k: "block", list: [] } }; }
          nls(); return { k: "for", init, c, step, body: stmt() };
        }
        case "break": next(); simpleEnd(); return { k: "break" };
        case "continue": next(); simpleEnd(); return { k: "continue" };
        case "next": next(); simpleEnd(); return { k: "next" };
        case "nextfile": next(); simpleEnd(); return { k: "nextfile" };
        case "exit": { next(); const e = isOp(";") || is("nl") || isOp("}") ? null : expr(); simpleEnd(); return { k: "exit", e }; }
        case "return": { next(); const e = isOp(";") || is("nl") || isOp("}") ? null : expr(); simpleEnd(); return { k: "return", e }; }
      }
    }
    const s = simpleStmt(); simpleEnd(); return s;
  }
  function simpleStmt() {
    if (is("kw", "print") || is("kw", "printf")) {
      const kind = next().v; let args = [];
      if (isOp("(")) {
        // print (a, b) > "f"  or  print (a)(b)
        const save = p; next();
        const list = [];
        if (!isOp(")")) { list.push(expr(true)); while (isOp(",")) { next(); nls(); list.push(expr(true)); } }
        if (isOp(")") && (peek(1).t === "nl" || (peek(1).t === "op" && [";", "}", ">", ">>", "|"].includes(peek(1).v)) || peek(1).t === "eof")) { next(); args = list; }
        else { p = save; args = exprList(true); }
      } else if (!(isOp(";") || is("nl") || isOp("}") || isOp(">") || isOp(">>") || isOp("|") || is("eof"))) args = exprList(true);
      let redir = null;
      if (isOp(">") || isOp(">>") || isOp("|")) { const op = next().v; redir = { op, e: concat(true) }; }
      return { k: kind, args, redir };
    }
    if (is("kw", "delete")) {
      next(); const name = expect("name").v;
      if (isOp("[")) { next(); const idx = exprList(); expect("op", "]"); return { k: "delete", name, idx }; }
      return { k: "delete", name };
    }
    return { k: "expr", e: expr() };
  }
  function exprList(noGt) { const l = [expr(noGt)]; while (isOp(",")) { next(); nls(); l.push(expr(noGt)); } return l; }

  // precedence climbing, lowest first. noGt: inside print, a bare > is a redirection
  function expr(noGt) { return ternary(noGt); }
  function ternary(noGt) {
    const c = or(noGt);
    if (isOp("?")) { next(); nls(); const a = ternary(noGt); nls(); expect("op", ":"); nls(); const b = ternary(noGt); return { k: "cond", c, a, b }; }
    if (is("op") && ["=", "+=", "-=", "*=", "/=", "%=", "^="].includes(peek().v) && isLvalue(c)) { const op = next().v; nls(); return { k: "assign", op, target: c, e: ternary(noGt) }; }
    return c;
  }
  function isLvalue(n) { return n.k === "var" || n.k === "index" || n.k === "field"; }
  function or(noGt) { let l = and(noGt); while (isOp("||")) { next(); nls(); l = { k: "or", l, r: and(noGt) }; } return l; }
  function and(noGt) { let l = inop(noGt); while (isOp("&&")) { next(); nls(); l = { k: "and", l, r: inop(noGt) }; } return l; }
  function inop(noGt) {
    let l = match(noGt);
    while (is("kw", "in")) { next(); l = { k: "in", idx: l.k === "group" ? l.list : [l], arr: expect("name").v }; }
    return l;
  }
  function match(noGt) {
    let l = compare(noGt);
    while (isOp("~") || isOp("!~")) { const op = next().v; l = { k: "match", neg: op === "!~", l, r: compare(noGt) }; }
    return l;
  }
  function compare(noGt) {
    const l = concat(noGt);
    if (is("op") && ["<", "<=", "!=", "==", ">=", ">"].includes(peek().v) && !(noGt && peek().v === ">")) {
      const op = next().v; return { k: "cmp", op, l, r: concat(noGt) };
    }
    return l;
  }
  function startsOperand() {
    const t = peek();
    if (t.t === "num" || t.t === "str" || t.t === "re" || t.t === "name" || t.t === "func" || t.t === "builtin") return true;
    if (t.t === "op" && ["$", "!", "(", "-", "+", "++", "--"].includes(t.v)) return true;
    return false;
  }
  function concat(noGt) {
    let l = additive();
    while (startsOperand() && !(is("kw", "in"))) {
      // "a -1" is subtraction (handled by additive); here only true juxtaposition
      l = { k: "cat", l, r: additive() };
    }
    if (is("op", "|") && peek(1).t === "kw" && peek(1).v === "getline") { next(); next(); const v = isLvalueStart() ? primaryLvalue() : null; l = { k: "pipeget", cmd: l, v }; }
    return l;
  }
  function isLvalueStart() { return is("name") || isOp("$"); }
  function primaryLvalue() { if (isOp("$")) { next(); return { k: "field", e: incdec() }; } const n = next().v; if (isOp("[")) { next(); const idx = exprList(); expect("op", "]"); return { k: "index", name: n, idx }; } return { k: "var", name: n }; }
  function additive() { let l = mult(); while (isOp("+") || isOp("-")) { const op = next().v; l = { k: "bin", op, l, r: mult() }; } return l; }
  function mult() { let l = unary(); while (isOp("*") || isOp("/") || isOp("%")) { const op = next().v; l = { k: "bin", op, l, r: unary() }; } return l; }
  function unary() {
    if (isOp("!")) { next(); return { k: "not", e: unary() }; }
    if (isOp("-")) { next(); return { k: "neg", e: unary() }; }
    if (isOp("+")) { next(); return { k: "plus", e: unary() }; }
    return power();
  }
  function power() {
    const l = incdec();
    if (isOp("^")) { next(); return { k: "bin", op: "^", l, r: unaryPow() }; }
    return l;
  }
  function unaryPow() { if (isOp("-")) { next(); return { k: "neg", e: unaryPow() }; } if (isOp("+")) { next(); return unaryPow(); } if (isOp("!")) { next(); return { k: "not", e: unaryPow() }; } return power(); }
  function incdec() {
    if (isOp("++") || isOp("--")) { const op = next().v; const t = incdec(); if (!isLvalue(t)) fail(`${op} needs a variable`); return { k: "pre", op, t }; }
    const e = primary();
    if ((isOp("++") || isOp("--")) && isLvalue(e)) { const op = next().v; return { k: "post", op, t: e }; }
    return e;
  }
  function primary() {
    const t = peek();
    if (t.t === "num") { next(); return { k: "num", v: t.v }; }
    if (t.t === "str") { next(); return { k: "str", v: t.v }; }
    if (t.t === "re") { next(); return { k: "re", v: t.v }; }
    if (isOp("$")) { next(); return { k: "field", e: incdec() }; }
    if (isOp("(")) {
      next(); nls(); const list = exprList(); nls(); expect("op", ")");
      if (list.length > 1) { if (!is("kw", "in")) fail("a list in ( ) must be followed by 'in'"); return { k: "group", list }; }
      return { k: "paren", e: list[0] };
    }
    if (t.t === "kw" && t.v === "getline") {
      next(); const v = isLvalueStart() ? primaryLvalue() : null;
      if (isOp("<")) { next(); return { k: "getline", v, file: incdec() }; }
      return { k: "getline", v };
    }
    if (t.t === "builtin") {
      next();
      if (t.v === "length" && !isOp("(")) return { k: "call", name: "length", args: [] };
      expect("op", "("); const args = isOp(")") ? [] : exprList(); expect("op", ")");
      return { k: "call", name: t.v, args };
    }
    if (t.t === "func") { next(); expect("op", "("); nls(); const args = isOp(")") ? [] : exprList(); nls(); expect("op", ")"); return { k: "ucall", name: t.v, args }; }
    if (t.t === "name") {
      next();
      if (isOp("[")) { next(); const idx = exprList(); expect("op", "]"); return { k: "index", name: t.v, idx }; }
      return { k: "var", name: t.v };
    }
    fail("expected an expression");
  }
}

/* ------------------------------ values ------------------------------ */
// Values are numbers or strings. Strings that came from input (fields, getline, split) are "strnums":
// they compare as numbers when they look like numbers. They are kept as instances of StrNum.
class StrNum { constructor(s) { this.s = s; } toString() { return this.s; } }
const UNINIT = new StrNum(""); // an unset variable: both "" and 0
const looksNumeric = (s) => /^\s*[+-]?(\d+\.?\d*([eE][+-]?\d+)?|\.\d+([eE][+-]?\d+)?)\s*$/.test(s);
function toNum(v) {
  if (typeof v === "number") return v;
  const s = String(v);
  const m = /^\s*[+-]?(0[xX][0-9a-fA-F]+|(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?|inf(inity)?|nan)/i.exec(s);
  if (!m) return 0;
  const t = m[0].trim().toLowerCase();
  if (/inf/.test(t)) return t.startsWith("-") ? -Infinity : Infinity;
  if (/nan/.test(t)) return NaN;
  if (/0x/.test(t)) return 0; // POSIX awk does not read hex from input
  return Number(t);
}

/* ------------------------------ printf ------------------------------ */
export function awkSprintf(fmt, args, toStrFn = String) {
  let out = "", ai = 0;
  const nextArg = () => (ai < args.length ? args[ai++] : "");
  for (let i = 0; i < fmt.length; i++) {
    const c = fmt[i];
    if (c !== "%") { out += c; continue; }
    const m = /^%([-+ #0]*)(\*|\d+)?(?:\.(\*|\d+))?([diouxXeEfFgGcs%])/.exec(fmt.slice(i));
    if (!m) { out += c; continue; }
    i += m[0].length - 1;
    let [, flags, width, prec, conv] = m;
    if (conv === "%") { out += "%"; continue; }
    if (width === "*") width = String(toNum(nextArg()) | 0);
    if (prec === "*") prec = String(toNum(nextArg()) | 0);
    let w = width ? +width : 0; if (w < 0) { flags += "-"; w = -w; }
    const p = prec !== undefined ? +prec : undefined;
    const a = nextArg();
    let s;
    if (conv === "c") s = typeof a === "number" ? String.fromCodePoint(a) : String(a)[0] || "";
    else if (conv === "s") { s = toStrFn(a); if (p !== undefined) s = s.slice(0, p); }
    else {
      const n = toNum(a);
      let sign = "";
      if ("dioxXu".includes(conv)) {
        let v = Math.trunc(n); if (!isFinite(v)) { s = String(v); }
        else {
          if (v < 0 && "di".includes(conv)) { sign = "-"; v = -v; } else if (v < 0) v = 2 ** 32 + v;
          s = conv === "o" ? v.toString(8) : conv === "x" ? v.toString(16) : conv === "X" ? v.toString(16).toUpperCase() : BigInt(v).toString();
          if (p !== undefined) s = s.padStart(p, "0");
          if (flags.includes("#") && conv === "o" && s[0] !== "0") s = "0" + s;
          if (flags.includes("#") && /x/i.test(conv) && v) s = (conv === "x" ? "0x" : "0X") + s;
        }
      } else {
        let v = n; if (v < 0 || Object.is(v, -0)) { sign = "-"; v = -v; }
        const pr = p === undefined ? 6 : p;
        if (!isFinite(v)) s = isNaN(v) ? "nan" : "inf";
        else if (conv === "f" || conv === "F") s = v.toFixed(pr);
        else if (conv === "e" || conv === "E") s = expo(v, pr);
        else s = gfmt(v, pr === 0 ? 1 : pr, flags.includes("#"));
        if (conv === "E" || conv === "G") s = s.toUpperCase();
      }
      if (!sign && flags.includes("+")) sign = "+"; else if (!sign && flags.includes(" ")) sign = " ";
      if (flags.includes("0") && !flags.includes("-") && !(p !== undefined && "dioxXu".includes(conv))) s = s.padStart(w - sign.length, "0");
      s = sign + s;
    }
    out += flags.includes("-") ? s.padEnd(w) : s.padStart(w);
  }
  return out;
}
const expo = (v, p) => { const s = v.toExponential(p); return s.replace(/e([+-])(\d)$/, "e$10$2"); };
function gfmt(v, p, alt) {
  if (v === 0) return alt ? (0).toFixed(p - 1) : "0";
  const e = Math.floor(Math.log10(v));
  let s;
  const ex = Number(v.toExponential(p - 1).split("e")[1]);
  if (ex < -4 || ex >= p) { s = expo(v, p - 1); if (!alt) s = s.replace(/\.?0+e/, "e"); }
  else { s = v.toFixed(Math.max(0, p - 1 - ex)); if (!alt && s.includes(".")) s = s.replace(/\.?0+$/, ""); }
  void e; return s;
}

/* ------------------------------ regex ------------------------------ */
const CLASSES = { alpha: "A-Za-z", digit: "0-9", alnum: "A-Za-z0-9", upper: "A-Z", lower: "a-z", space: " \\t\\n\\r\\f\\v", blank: " \\t", punct: "!-\\/:-@\\[-`{-~", print: " -~", graph: "!-~", cntrl: "\\x00-\\x1f\\x7f", xdigit: "0-9A-Fa-f", word: "\\w" };
const reCache = new Map();
export function awkRegex(src, flags = "") {
  const key = src + "/" + flags;
  let re = reCache.get(key);
  if (re) return re;
  let js = src.replace(/\[:(\w+):\]/g, (m, n) => CLASSES[n] ?? m);
  // a "{" that does not start a repetition is a literal in awk
  js = js.replace(/\{(?!\d+(,\d*)?\})/g, "\\{");
  try { re = new RegExp(js, flags); } catch (e) { throw new AwkError(`bad regular expression /${src}/: ${e.message}`); }
  if (reCache.size > 500) reCache.clear();
  reCache.set(key, re);
  return re;
}

/* ------------------------------ interpreter ------------------------------ */
export async function runAwk({ files, entry, io, inputLines = null }) {
  const src = files[entry] ?? "";
  let out = "";
  const flush = () => { if (out) { io.out(out); out = ""; } };
  const write = (s) => { out += s; if (out.length > 8192) flush(); };
  let prog;
  try { prog = parse(src); } catch (e) { io.err(`awk: ${e.message}\n`); return 2; }

  const G = new Map(); // globals: name -> value or Map (array)
  const set = (n, v) => G.set(n, v);
  set("FS", " "); set("OFS", " "); set("ORS", "\n"); set("RS", "\n"); set("NR", 0); set("NF", 0); set("FNR", 0);
  set("SUBSEP", "\x1c"); set("CONVFMT", "%.6g"); set("OFMT", "%.6g"); set("RSTART", 0); set("RLENGTH", -1); set("FILENAME", "");
  set("ENVIRON", new Map([["HOME", "/home/dexna"], ["USER", "dexna"], ["PATH", "/usr/bin"]]));

  // input sources: "# input: a.txt b.txt", or the terminal
  const dir = /^\s*#\s*input\s*:\s*(.+)$/im.exec(src);
  const inputs = dir ? dir[1].trim().split(/\s+/) : [];
  const argv = new Map([["0", "awk"]]); inputs.forEach((f, i) => argv.set(String(i + 1), f));
  set("ARGV", argv); set("ARGC", inputs.length + 1);
  const outFiles = new Map(); // writes to files are kept and shown at the end

  let fields = [""], nf = 0, record = "";
  const str = (v) => {
    if (typeof v === "number") { if (Number.isInteger(v) && Math.abs(v) < 1e16) return String(v); return isNaN(v) ? "nan" : !isFinite(v) ? (v < 0 ? "-inf" : "inf") : awkSprintf(String(G.get("CONVFMT")), [v]); }
    return String(v);
  };
  const outStr = (v) => (typeof v === "number" && !(Number.isInteger(v) && Math.abs(v) < 1e16) && isFinite(v) ? awkSprintf(String(G.get("OFMT")), [v]) : str(v));
  const bool = (v) => (typeof v === "number" ? v !== 0 : v instanceof StrNum ? (looksNumeric(v.s) ? toNum(v.s) !== 0 : v.s !== "") : v !== "");

  function splitRecord(s, fs) {
    if (s === "") return [];
    if (fs === " ") return s.split(/[ \t\n]+/).filter((x, i, a) => !((i === 0 || i === a.length - 1) && x === ""));
    if (fs.length === 1 && fs !== "\\") return fs === "\t" ? s.split("\t") : s.split(fs);
    return s.split(awkRegex(fs));
  }
  function setRecord(s) {
    record = s;
    const parts = splitRecord(s, str(G.get("FS")));
    fields = [s, ...parts.map((x) => new StrNum(x))]; nf = parts.length;
  }
  function rebuild() { const ofs = str(G.get("OFS")); record = fields.slice(1, nf + 1).map((f) => str(f ?? "")).join(ofs); fields[0] = record; }
  function getField(i) {
    i = Math.trunc(i); if (i < 0) throw new AwkError(`attempt to access field ${i}`);
    if (i === 0) return new StrNum(record);
    return i <= nf ? fields[i] ?? "" : "";
  }
  function setField(i, v) {
    i = Math.trunc(i); if (i < 0) throw new AwkError(`attempt to access field ${i}`);
    if (i === 0) { setRecord(str(v)); return; }
    if (i > nf) { for (let k = nf + 1; k < i; k++) fields[k] = ""; nf = i; }
    fields[i] = v; rebuild();
  }

  // reading input
  const readers = { cur: -1, lines: null, pos: 0 };
  let stdinLines = inputLines;
  async function stdin() {
    if (stdinLines) return stdinLines;
    stdinLines = [];
    io.out?.(""); flush();
    for (;;) {
      const l = await io.input(stdinLines.length ? "" : "Input for awk (an empty line ends it):");
      if (l == null || l === "") break;
      stdinLines.push(...String(l).split("\n"));
    }
    return stdinLines;
  }
  const fileText = (f) => { if (outFiles.has(f)) return outFiles.get(f); if (f in files) return files[f]; return null; };
  function recordsOf(text) {
    const rs = str(G.get("RS"));
    if (text === "") return [];
    let parts;
    if (rs === "") parts = text.replace(/^\n+/, "").split(/\n\n+/);
    else if (rs.length === 1) parts = text.split(rs);
    else parts = text.split(awkRegex(rs));
    if (parts.length && parts[parts.length - 1].replace(/\n+$/, "") === "" && (rs !== "" || true)) { if (parts[parts.length - 1] === "" || rs === "") parts[parts.length - 1] = parts[parts.length - 1].replace(/\n+$/, ""); if (parts[parts.length - 1] === "") parts.pop(); }
    return parts;
  }
  async function nextMainRecord() {
    for (;;) {
      if (readers.lines && readers.pos < readers.lines.length) return readers.lines[readers.pos++];
      readers.cur++;
      const argc = toNum(G.get("ARGC")), av = G.get("ARGV");
      if (readers.cur === 0 && argc <= 1) { readers.lines = recordsOf((await stdin()).join("\n") + "\n"); readers.pos = 0; G.set("FILENAME", ""); G.set("FNR", 0); readers.cur = Infinity; continue; }
      if (readers.cur === 0) readers.cur = 1;
      if (readers.cur >= argc) return null;
      const name = str(av.get(String(readers.cur)) ?? "");
      if (!name) continue;
      if (/^\w+=/.test(name)) { const [k, ...v] = name.split("="); G.set(k, new StrNum(v.join("="))); continue; }
      const t = fileText(name);
      if (t == null) throw new AwkError(`cannot open "${name}" (no such file in the project)`);
      readers.lines = recordsOf(t); readers.pos = 0; G.set("FILENAME", name); G.set("FNR", 0);
    }
  }
  const getlineFiles = new Map();
  function readFrom(name) {
    if (name === "-" || name === "/dev/stdin") { const st = getlineFiles.get("-") || { lines: stdinLines || [], pos: 0 }; getlineFiles.set("-", st); return st.pos < st.lines.length ? st.lines[st.pos++] : null; }
    let st = getlineFiles.get(name);
    if (!st) { const t = fileText(name); if (t == null) return undefined; st = { lines: recordsOf(t), pos: 0 }; getlineFiles.set(name, st); }
    return st.pos < st.lines.length ? st.lines[st.pos++] : null;
  }

  // variables, with function frames
  let frame = null; // { vars: Map } of the current function call
  const isArr = (v) => v instanceof Map;
  function lookup(name) {
    if (frame && frame.vars.has(name)) return frame.vars;
    return G;
  }
  function getVar(name) {
    if (name === "NF") return nf;
    const scope = lookup(name);
    const v = scope.get(name);
    if (isArr(v)) throw new AwkError(`can't use array ${name} in a scalar context`);
    return v === undefined ? UNINIT : v;
  }
  function setVar(name, v) {
    if (name === "NF") { const n = Math.trunc(toNum(v)); if (n > nf) for (let k = nf + 1; k <= n; k++) fields[k] = ""; nf = n; fields.length = n + 1; rebuild(); return v; }
    const scope = lookup(name);
    if (isArr(scope.get(name))) throw new AwkError(`can't assign to ${name}; it's an array name.`);
    scope.set(name, v); return v;
  }
  function getArr(name) {
    const scope = lookup(name);
    let a = scope.get(name);
    if (a === undefined || (scope !== G && a === UNSET)) { a = new Map(); if (scope !== G && frame.vars.get(name) === UNSET) frame.vars.set(name, a); else scope.set(name, a); }
    if (!isArr(a)) throw new AwkError(`can't use scalar ${name} as an array`);
    return a;
  }
  const UNSET = Symbol("unset");
  const key = (idx) => idx.map((e) => str(ev(e))).join(str(G.get("SUBSEP")));

  function lvalGet(t) { if (t.k === "var") return getVar(t.name); if (t.k === "field") return getField(toNum(ev(t.e))); const a = getArr(t.name), k = key(t.idx); return a.has(k) ? a.get(k) : (a.set(k, ""), ""); }
  function lvalSet(t, v) {
    if (t.k === "var") return setVar(t.name, v);
    if (t.k === "field") { setField(toNum(ev(t.e)), v); return v; }
    getArr(t.name).set(key(t.idx), v); return v;
  }
  function lvalSetPrepared(t, v, prepared) {
    if (t.k === "field") { setField(prepared, v); return v; }
    if (t.k === "index") { getArr(t.name).set(prepared, v); return v; }
    return setVar(t.name, v);
  }
  function prep(t) { return t.k === "field" ? toNum(ev(t.e)) : t.k === "index" ? key(t.idx) : null; }
  function getPrepared(t, pr) { if (t.k === "field") return getField(pr); if (t.k === "index") { const a = getArr(t.name); return a.has(pr) ? a.get(pr) : ""; } return getVar(t.name); }

  function cmp(op, a, b, an, bn) {
    const numeric = (v) => typeof v === "number" || v === UNINIT || (v instanceof StrNum && looksNumeric(v.s));
    let r;
    if (numeric(a, an) && numeric(b, bn)) { const x = toNum(a), y = toNum(b); r = x < y ? -1 : x > y ? 1 : 0; }
    else { const x = str(a), y = str(b); r = x < y ? -1 : x > y ? 1 : 0; }
    return { "<": r < 0, "<=": r <= 0, "==": r === 0, "!=": r !== 0, ">=": r >= 0, ">": r > 0 }[op] ? 1 : 0;
  }
  const toRe = (n) => (n.k === "re" ? awkRegex(n.v) : awkRegex(str(ev(n))));

  let pending = null; // a getline in an expression needs to await; expressions are evaluated synchronously, so getline uses pre-read data
  function ev(n) {
    switch (n.k) {
      case "num": return n.v;
      case "str": return n.v;
      case "re": return awkRegex(n.v).test(record) ? 1 : 0;
      case "paren": return ev(n.e);
      case "group": throw new AwkError("a list in ( ) must be followed by 'in'");
      case "var": return getVar(n.name);
      case "field": return getField(toNum(ev(n.e)));
      case "index": { const a = getArr(n.name), k = key(n.idx); if (!a.has(k)) a.set(k, UNINIT); return a.get(k); }
      case "in": return getArr(n.arr).has(key(n.idx)) ? 1 : 0;
      case "assign": {
        const pr = prep(n.target);
        if (n.op === "=") { let v = ev(n.e); if (isArr(v)) throw new AwkError("can't assign an array"); return lvalSetPrepared(n.target, v, pr); }
        const r = toNum(ev(n.e)), l = toNum(getPrepared(n.target, pr));
        const v = arith(n.op[0], l, r);
        return lvalSetPrepared(n.target, v, pr);
      }
      case "cond": return bool(ev(n.c)) ? ev(n.a) : ev(n.b);
      case "or": return bool(ev(n.l)) || bool(ev(n.r)) ? 1 : 0;
      case "and": return bool(ev(n.l)) && bool(ev(n.r)) ? 1 : 0;
      case "match": { const s = str(ev(n.l)); const r = toRe(n.r).test(s); return r !== n.neg ? 1 : 0; }
      case "cmp": { const a = ev(n.l), b = ev(n.r); return cmp(n.op, a, b, n.l, n.r); }
      case "cat": return str(ev(n.l)) + str(ev(n.r));
      case "bin": return arith(n.op, toNum(ev(n.l)), toNum(ev(n.r)));
      case "not": return bool(ev(n.e)) ? 0 : 1;
      case "neg": return -toNum(ev(n.e));
      case "plus": return toNum(ev(n.e));
      case "pre": { const pr = prep(n.t); const v = toNum(getPrepared(n.t, pr)) + (n.op === "++" ? 1 : -1); lvalSetPrepared(n.t, v, pr); return v; }
      case "post": { const pr = prep(n.t); const old = toNum(getPrepared(n.t, pr)); lvalSetPrepared(n.t, old + (n.op === "++" ? 1 : -1), pr); return old; }
      case "call": return builtin(n);
      case "ucall": return callUser(n);
      case "getline": return doGetline(n);
      case "pipeget": throw new AwkError("running commands (cmd | getline) is not available in the browser");
    }
    throw new AwkError("unknown expression " + n.k);
  }
  function arith(op, a, b) {
    switch (op) {
      case "+": return a + b; case "-": return a - b; case "*": return a * b;
      case "/": if (b === 0) throw new AwkError("division by zero"); return a / b;
      case "%": if (b === 0) throw new AwkError("division by zero in %"); return a % b;
      case "^": return a ** b;
    }
  }
  function doGetline(n) {
    if (n.file) {
      const name = str(ev(n.file));
      const r = readFrom(name);
      if (r === undefined) return -1;
      if (r === null) return 0;
      if (n.v) lvalSet(n.v, new StrNum(r)); else { setRecord(r); }
      if (!n.v) G.set("NR", toNum(G.get("NR")));
      return 1;
    }
    // plain getline: the next main record (pre-read so this stays synchronous)
    if (!pending) throw new AwkError("getline is not available here");
    const r = pending();
    if (r === null) return 0;
    G.set("NR", toNum(G.get("NR")) + 1); G.set("FNR", toNum(G.get("FNR")) + 1);
    if (n.v) lvalSet(n.v, new StrNum(r)); else setRecord(r);
    return 1;
  }
  let seeded = 0, rng = mulberry(0);
  function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function subst(n, global) {
    const re = toRe(n.args[0]), repl = str(ev(n.args[1]));
    const target = n.args[2] || { k: "field", e: { k: "num", v: 0 } };
    const pr = prep(target);
    const s = str(getPrepared(target, pr));
    let count = 0;
    const g = new RegExp(re.source, "g");
    let res = "", last = 0, m;
    while ((m = g.exec(s))) {
      res += s.slice(last, m.index);
      res += repl.replace(/\\\\|\\&|&/g, (x) => (x === "&" ? m[0] : x === "\\&" ? "&" : "\\"));
      last = m.index + m[0].length; count++;
      if (m[0] === "") { if (m.index < s.length) res += s[m.index]; last = m.index + 1; g.lastIndex = m.index + 1; }
      if (!global) break;
    }
    if (!count) return 0;
    res += s.slice(last);
    lvalSetPrepared(target, res, pr);
    return count;
  }
  function builtin(n) {
    const a = n.args, A = (i) => ev(a[i]);
    switch (n.name) {
      case "length": {
        if (!a.length) return record.length;
        if (a[0].k === "var") { const sc = lookup(a[0].name).get(a[0].name); if (isArr(sc)) return sc.size; }
        return str(A(0)).length;
      }
      case "substr": {
        const s = str(A(0)); let m = Math.round(toNum(A(1)));
        let len = a.length > 2 ? Math.round(toNum(A(2))) : Infinity;
        if (isNaN(m)) m = 1;
        let start = m, end = m + len;
        if (start < 1) start = 1; if (end > s.length + 1) end = s.length + 1;
        return end <= start ? "" : s.slice(start - 1, end - 1);
      }
      case "index": return str(A(0)).indexOf(str(A(1))) + 1;
      case "split": {
        const s = str(A(0)); const name = a[1].name; if (a[1].k !== "var") throw new AwkError("split: the second argument must be an array");
        const arr = getArr(name); arr.clear();
        let parts;
        if (a.length > 2) { const sep = a[2].k === "re" ? null : str(A(2)); parts = sep === null ? (s === "" ? [] : s.split(awkRegex(a[2].v))) : splitRecord(s, sep); }
        else parts = splitRecord(s, str(G.get("FS")));
        if (a.length > 3 && a[3].k === "var") { const sa = getArr(a[3].name); sa.clear(); }
        parts.forEach((x, i) => arr.set(String(i + 1), new StrNum(x)));
        return parts.length;
      }
      case "sub": return subst(n, false);
      case "gsub": return subst(n, true);
      case "gensub": {
        const re = toRe(a[0]), repl = str(A(1)), how = str(A(2)), s = a.length > 3 ? str(A(3)) : record;
        const all = /^g/i.test(how), which = all ? 0 : Math.max(1, toNum(how) | 0);
        let k = 0;
        return s.replace(new RegExp(re.source, "g"), (...m) => { k++; if (!all && k !== which) return m[0]; return repl.replace(/\\(\d)|&|\\&/g, (x, d) => (x === "&" ? m[0] : x === "\\&" ? "&" : m[+d] ?? "")); });
      }
      case "match": {
        const s = str(A(0)), m = toRe(a[1]).exec(s);
        if (a.length > 2 && a[2].k === "var") { const arr = getArr(a[2].name); arr.clear(); if (m) m.forEach((g, i) => { if (g !== undefined) { arr.set(String(i), new StrNum(g)); arr.set(i + SUBSEP_() + "start", m.index + 1); arr.set(i + SUBSEP_() + "length", g.length); } }); }
        if (!m) { G.set("RSTART", 0); G.set("RLENGTH", -1); return 0; }
        G.set("RSTART", m.index + 1); G.set("RLENGTH", m[0].length); return m.index + 1;
      }
      case "sprintf": return awkSprintf(str(A(0)), a.slice(1).map(ev), str);
      case "sin": return Math.sin(toNum(A(0))); case "cos": return Math.cos(toNum(A(0)));
      case "atan2": return Math.atan2(toNum(A(0)), toNum(A(1)));
      case "exp": return Math.exp(toNum(A(0))); case "log": return Math.log(toNum(A(0))); case "sqrt": return Math.sqrt(toNum(A(0)));
      case "int": return Math.trunc(toNum(A(0)));
      case "rand": return rng();
      case "srand": { const old = seeded; seeded = a.length ? toNum(A(0)) : Math.floor(Date.now() / 1000); rng = mulberry(seeded); return old; }
      case "tolower": return str(A(0)).toLowerCase(); case "toupper": return str(A(0)).toUpperCase();
      case "system": throw new AwkError("system() is not available in the browser");
      case "close": { const f = str(A(0)); getlineFiles.delete(f); return 0; }
      case "fflush": flush(); return 0;
      case "systime": return Math.floor(Date.now() / 1000);
      case "strftime": { const t = a.length > 1 ? new Date(toNum(A(1)) * 1000) : new Date(); const f = a.length ? str(A(0)) : "%a %b %e %H:%M:%S %Z %Y"; return strftime(f, t); }
      case "asort": case "asorti": {
        const src2 = getArr(a[0].name); const vals = n.name === "asort" ? [...src2.values()] : [...src2.keys()];
        vals.sort((x, y) => { const nx = typeof x === "number" || (x instanceof StrNum && looksNumeric(x.s)), ny = typeof y === "number" || (y instanceof StrNum && looksNumeric(y.s)); if (nx && ny) return toNum(x) - toNum(y); if (nx) return -1; if (ny) return 1; return str(x) < str(y) ? -1 : str(x) > str(y) ? 1 : 0; });
        const dest = a.length > 1 ? getArr(a[1].name) : src2; dest.clear(); vals.forEach((v, i) => dest.set(String(i + 1), v)); return vals.length;
      }
    }
    throw new AwkError(`${n.name} is not supported`);
  }
  const SUBSEP_ = () => str(G.get("SUBSEP"));
  let depth = 0;
  function callUser(n) {
    const f = prog.funcs[n.name];
    if (!f) throw new AwkError(`function ${n.name} is not defined`);
    if (n.args.length > f.params.length) throw new AwkError(`function ${n.name} called with ${n.args.length} arguments, it takes ${f.params.length}`);
    const vars = new Map();
    f.params.forEach((p, i) => {
      if (i >= n.args.length) { vars.set(p, UNSET); return; }
      const arg = n.args[i];
      if (arg.k === "var") { const v = lookup(arg.name).get(arg.name); if (isArr(v)) { vars.set(p, v); return; } if (v === undefined || v === UNSET) { // could be an array the function fills in
          const m = new Map(); const sc = lookup(arg.name); vars.set(p, new LazyArr(sc, arg.name, m)); return; } }
      vars.set(p, ev(arg));
    });
    for (const [k, v] of vars) if (v instanceof LazyArr) vars.set(k, v);
    const saved = frame; frame = { vars };
    if (++depth > 3000) throw new AwkError("too much recursion");
    try { execBlock(f.body); return ""; }
    catch (e) { if (e instanceof Return) return e.v; throw e; }
    finally { depth--; frame = saved; }
  }
  // an uninitialised variable passed to a function: an array if the function uses it as one, else ""
  class LazyArr { constructor(scope, name, m) { this.scope = scope; this.name = name; this.m = m; } }
  const origGetArr = getArr;
  getArr = function (name) { // eslint-disable-line no-func-assign
    if (frame && frame.vars.has(name) && frame.vars.get(name) instanceof LazyArr) { const l = frame.vars.get(name); l.scope.set(l.name, l.m); frame.vars.set(name, l.m); return l.m; }
    return origGetArr(name);
  };
  const origGetVar = getVar;
  getVar = function (name) { // eslint-disable-line no-func-assign
    if (frame && frame.vars.has(name)) { const v = frame.vars.get(name); if (v instanceof LazyArr || v === UNSET) return UNINIT; }
    return origGetVar(name);
  };

  function doPrint(s) {
    let text;
    if (s.k === "print") text = (s.args.length ? s.args.map((e) => outStr(ev(e))).join(str(G.get("OFS"))) : record) + str(G.get("ORS"));
    else { if (!s.args.length) throw new AwkError("printf needs a format"); text = awkSprintf(str(ev(s.args[0])), s.args.slice(1).map(ev), str); }
    if (!s.redir) return write(text);
    const target = str(ev(s.redir.e));
    if (s.redir.op === "|") { if (target === "cat 1>&2" || target === "cat >&2") { flush(); io.err(text); return; } throw new AwkError("piping to commands is not available in the browser"); }
    if (target === "/dev/stderr") { flush(); io.err(text); return; }
    if (target === "/dev/stdout" || target === "-") return write(text);
    const prev = outFiles.has(target) ? outFiles.get(target) : null;
    outFiles.set(target, (prev ?? (s.redir.op === ">>" && target in files ? files[target] : "")) + text);
  }
  function execBlock(b) { for (const s of b.list) exec(s); }
  let steps = 0;
  function exec(s) {
    switch (s.k) {
      case "block": return execBlock(s);
      case "expr": ev(s.e); return;
      case "print": case "printf": return doPrint(s);
      case "if": if (bool(ev(s.c))) exec(s.a); else if (s.b) exec(s.b); return;
      case "while": while (bool(ev(s.c))) { try { exec(s.body); } catch (e) { if (e instanceof Break) break; if (!(e instanceof Continue)) throw e; } } return;
      case "do": do { try { exec(s.body); } catch (e) { if (e instanceof Break) break; if (!(e instanceof Continue)) throw e; } } while (bool(ev(s.c))); return;
      case "for": for (s.init && exec(s.init); s.c ? bool(ev(s.c)) : true; s.step && exec(s.step)) { try { exec(s.body); } catch (e) { if (e instanceof Break) break; if (!(e instanceof Continue)) throw e; } } return;
      case "forin": {
        const arr = getArr(s.arr);
        for (const k of [...arr.keys()]) {
          if (!arr.has(k)) continue;
          lvalSet({ k: "var", name: s.v }, new StrNum(k));
          try { exec(s.body); } catch (e) { if (e instanceof Break) break; if (!(e instanceof Continue)) throw e; }
        }
        return;
      }
      case "break": throw new Break();
      case "continue": throw new Continue();
      case "next": throw new Next();
      case "nextfile": throw new NextFile();
      case "exit": throw new Exit(s.e ? toNum(ev(s.e)) : null);
      case "return": throw new Return(s.e ? ev(s.e) : "");
      case "delete": { const a = getArr(s.name); if (s.idx) a.delete(key(s.idx)); else a.clear(); return; }
    }
    void steps;
    throw new AwkError("unknown statement " + s.k);
  }

  function ruleMatches(r) {
    if (!r.pat) return true;
    if (!r.pat2) return bool(ev(r.pat));
    if (!r.inRange) { if (bool(ev(r.pat))) { r.inRange = !bool(ev(r.pat2)); return true; } return false; }
    if (bool(ev(r.pat2))) r.inRange = false;
    return true;
  }

  let code = 0, exiting = false;
  const finish = () => {
    flush();
    for (const [f, t] of outFiles) {
      io.out(`\n--- ${f} (written by the program; not saved to the project) ---\n${t}`);
    }
  };
  try {
    try { for (const b of prog.begin) execBlock(b); }
    catch (e) { if (e instanceof Exit) { exiting = true; if (e.code != null) code = e.code; } else if (e instanceof Next) throw new AwkError("next used in BEGIN"); else throw e; }
    const needsInput = prog.rules.length || prog.end.length;
    if (!exiting && needsInput) {
      // read all input up front (terminal input is async); getline takes from the same queue
      const queue = [];
      let fileOf = [];
      for (;;) { const r = await nextMainRecord(); if (r === null) break; queue.push(r); fileOf.push(G.get("FILENAME")); }
      let qi = 0;
      pending = () => (qi < queue.length ? (G.set("FILENAME", fileOf[qi]), queue[qi++]) : null);
      let lastFile = null;
      while (qi < queue.length) {
        const fname = fileOf[qi];
        if (fname !== lastFile) { G.set("FNR", 0); lastFile = fname; }
        G.set("FILENAME", fname);
        const rec = queue[qi++];
        G.set("NR", toNum(G.get("NR")) + 1); G.set("FNR", toNum(G.get("FNR")) + 1);
        setRecord(rec);
        try { for (const r of prog.rules) if (ruleMatches(r)) { if (r.body) execBlock(r.body); else doPrint({ k: "print", args: [] }); } }
        catch (e) {
          if (e instanceof Next) continue;
          if (e instanceof NextFile) { while (qi < queue.length && fileOf[qi] === fname) qi++; continue; }
          if (e instanceof Exit) { exiting = true; if (e.code != null) code = e.code; break; }
          throw e;
        }
      }
    }
    try { for (const b of prog.end) execBlock(b); }
    catch (e) { if (e instanceof Exit) { if (e.code != null) code = e.code; } else throw e; }
    finish();
    return code;
  } catch (e) {
    flush();
    if (e instanceof AwkError) { io.err(`awk: ${e.message}\n`); return 2; }
    if (e instanceof Break || e instanceof Continue) { io.err("awk: break or continue outside a loop\n"); return 2; }
    if (e instanceof Return) { io.err("awk: return outside a function\n"); return 2; }
    if (e instanceof RangeError) { io.err("awk: too much recursion\n"); return 2; }
    throw e;
  }
}

function strftime(f, d) {
  const p2 = (n) => String(n).padStart(2, "0");
  const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  return f.replace(/%([a-zA-Z%])/g, (m, c) => ({
    Y: d.getFullYear(), m: p2(d.getMonth() + 1), d: p2(d.getDate()), e: String(d.getDate()).padStart(2), H: p2(d.getHours()), M: p2(d.getMinutes()), S: p2(d.getSeconds()),
    a: days[d.getDay()].slice(0, 3), A: days[d.getDay()], b: months[d.getMonth()].slice(0, 3), B: months[d.getMonth()], y: p2(d.getFullYear() % 100), j: String(Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 864e5)).padStart(3, "0"),
    Z: "", p: d.getHours() < 12 ? "AM" : "PM", I: p2(d.getHours() % 12 || 12), "%": "%", F: `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`, T: `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`, s: Math.floor(d / 1000), u: d.getDay() || 7, w: d.getDay(),
  }[c] ?? m));
}
