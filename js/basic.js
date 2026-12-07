// Classic line-numbered BASIC that runs on your device (.bas files).
// PRINT (; , TAB SPC), INPUT, LET, IF/THEN/ELSE, FOR/NEXT/STEP, WHILE/WEND, GOTO, GOSUB/RETURN, ON GOTO/GOSUB,
// DIM, DATA/READ/RESTORE, DEF FN, REM, END/STOP, CLS, RANDOMIZE, and the usual string and math functions.
// runBasic({ files, entry, io }) with io = { out(text), err(text), input(prompt) -> Promise<string|null> }.

class BasicError extends Error {}
const LIMIT = 3e7;

/* ---- expressions: parsed once into closures ---- */
function tokenizeExpr(s) {
  const toks = []; let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === " " || c === "\t") { i++; continue; }
    if (c === '"') { let j = i + 1, t = ""; while (j < s.length && s[j] !== '"') t += s[j++]; if (j >= s.length) throw new BasicError("Missing closing quote"); toks.push({ k: "str", v: t }); i = j + 1; continue; }
    if (/[0-9.]/.test(c)) { const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(s.slice(i)); if (!m) throw new BasicError("Bad number near " + s.slice(i, i + 6)); toks.push({ k: "num", v: Number(m[0]) }); i += m[0].length; continue; }
    if (c === "&" && /^&h[0-9a-f]+/i.test(s.slice(i))) { const m = /^&h([0-9a-f]+)/i.exec(s.slice(i)); toks.push({ k: "num", v: parseInt(m[1], 16) }); i += m[0].length; continue; }
    if (/[A-Za-z_]/.test(c)) { const m = /^[A-Za-z_][A-Za-z0-9_.]*[$%#!]?/.exec(s.slice(i)); toks.push({ k: "id", v: m[0].toUpperCase() }); i += m[0].length; continue; }
    const two = s.slice(i, i + 2);
    if (["<>", "<=", ">=", "><", "=<", "=>"].includes(two)) { toks.push({ k: "op", v: { "><": "<>", "=<": "<=", "=>": ">=" }[two] || two }); i += 2; continue; }
    if ("+-*/^=<>(),;:".includes(c)) { toks.push({ k: "op", v: c }); i++; continue; }
    throw new BasicError(`Unexpected character "${c}"`);
  }
  return toks;
}

export async function runBasic({ files, entry, io }) {
  const src = files[entry];
  if (src === undefined) { io.err("No such file: " + entry + "\n"); return 1; }
  let out = "", col = 0;
  const emit = (t) => { out += t; const nl = t.lastIndexOf("\n"); col = nl >= 0 ? t.length - nl - 1 : col + t.length; if (out.length > 4096 || t.includes("\n")) flush(); };
  const flush = () => { if (out) { io.out(out); out = ""; } };

  /* ---- program text -> statements ---- */
  const lines = [];
  try { src.split(/\r?\n/).forEach((raw, k) => {
    const m = /^\s*(\d+)\s?(.*)$/.exec(raw);
    if (m) lines.push({ num: Number(m[1]), text: m[2], file: k + 1 });
    else if (raw.trim() && !/^\s*(rem\b|')/i.test(raw)) throw new BasicError(`Line ${k + 1} needs a line number: ${raw.trim().slice(0, 40)}`);
  });
  } catch (e) { if (e instanceof BasicError) { io.err(e.message + "\n"); return 1; } throw e; }
  if (!lines.length) { io.err("The program is empty. Start each line with a number, like: 10 PRINT \"Hello\"\n"); return 1; }
  lines.sort((a, b) => a.num - b.num);
  const vars = new Map(), arrays = new Map(), fns = new Map();
  const data = []; let dataPos = 0;
  const stmts = []; const lineStart = new Map();

  // splits a line on ':' outside quotes (and keeps the rest of an IF on its own)
  const splitStmts = (t) => {
    const parts = []; let cur = "", q = false, depth = 0;
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (c === '"') q = !q;
      if (!q) {
        if (c === "(") depth++; else if (c === ")") depth--;
        if (c === ":" && !depth) { parts.push(cur); cur = ""; continue; }
        // after IF ... THEN everything belongs to the IF
        if (/^\s*if\b/i.test(cur) && /\bthen\b/i.test(cur)) { cur += t.slice(i); break; }
        if (/^\s*rem\b/i.test(cur) || /^\s*'/.test(cur)) { cur += t.slice(i); break; }
        if (/^\s*data\b/i.test(cur) && c === ":") { /* data values never contain a bare colon */ }
      }
      cur += c;
    }
    parts.push(cur);
    return parts.map((p) => p.trim()).filter((p) => p.length);
  };

  /* ---- expression parser ---- */
  const parseExpr = (toks, p) => {
    const peek = () => toks[p.i];
    const isOp = (v) => toks[p.i] && toks[p.i].k === "op" && toks[p.i].v === v;
    const num = (f) => (v) => { if (typeof v !== "number") throw new BasicError("Type mismatch: expected a number, got a string"); return f(v); };
    const level = (next, ops) => () => {
      let l = next();
      while (peek() && peek().k === "op" && ops[peek().v]) { const f = ops[peek().v]; p.i++; const r = next(); const a = l; l = (() => { const x = a, y = r; return () => f(x(), y()); })(); }
      return l;
    };
    const chk = (a, b, name) => { if (typeof a !== typeof b) throw new BasicError(`Type mismatch in ${name}: cannot mix text and numbers`); };
    const orE = () => { let l = andE(); while (peek() && peek().k === "id" && (peek().v === "OR" || peek().v === "XOR")) { const x = peek().v; p.i++; const r = andE(), a = l; l = x === "OR" ? () => a() | r() : () => a() ^ r(); } return l; };
    const andE = () => { let l = notE(); while (peek() && peek().k === "id" && peek().v === "AND") { p.i++; const r = notE(), a = l; l = () => a() & r(); } return l; };
    const notE = () => { if (peek() && peek().k === "id" && peek().v === "NOT") { p.i++; const r = notE(); return () => ~r(); } return cmpE(); };
    const cmpOps = { "=": (a, b) => (chk(a, b, "="), a === b ? -1 : 0), "<>": (a, b) => (chk(a, b, "<>"), a !== b ? -1 : 0), "<": (a, b) => (chk(a, b, "<"), a < b ? -1 : 0), ">": (a, b) => (chk(a, b, ">"), a > b ? -1 : 0), "<=": (a, b) => (chk(a, b, "<="), a <= b ? -1 : 0), ">=": (a, b) => (chk(a, b, ">="), a >= b ? -1 : 0) };
    const cmpE = level(() => addE(), cmpOps);
    const addE = level(() => modE(), { "+": (a, b) => (typeof a === "string" || typeof b === "string" ? (chk(a, b, "+"), a + b) : a + b), "-": (a, b) => num((x) => x - num((y) => y)(b))(a) });
    const modE = () => { let l = mulE(); while (peek() && peek().k === "id" && peek().v === "MOD") { p.i++; const r = mulE(), a = l; l = () => { const d = Math.round(r()); if (!d) throw new BasicError("Division by zero"); return Math.round(a()) % d; }; } return l; };
    const mulE = level(() => powE(), { "*": (a, b) => num((x) => x * num((y) => y)(b))(a), "/": (a, b) => { if (num((y) => y)(b) === 0) throw new BasicError("Division by zero"); return num((x) => x)(a) / b; } });
    const powE = () => { const l = unE(); if (isOp("^")) { p.i++; const r = powE(); return () => Math.pow(l(), r()); } return l; };
    const unE = () => {
      if (isOp("-")) { p.i++; const r = unE(); return () => -num((x) => x)(r()); }
      if (isOp("+")) { p.i++; return unE(); }
      return prim();
    };
    const args = () => {
      const a = []; if (!isOp("(")) return a; p.i++;
      if (isOp(")")) { p.i++; return a; }
      for (;;) { a.push(orE()); if (isOp(",")) { p.i++; continue; } if (isOp(")")) { p.i++; break; } throw new BasicError("Missing ) in expression"); }
      return a;
    };
    const prim = () => {
      const t = toks[p.i++];
      if (!t) throw new BasicError("The expression ends too soon");
      if (t.k === "num") return () => t.v;
      if (t.k === "str") return () => t.v;
      if (t.k === "op" && t.v === "(") { const e = orE(); if (!isOp(")")) throw new BasicError("Missing )"); p.i++; return e; }
      if (t.k === "id") {
        const name = t.v;
        if (name === "FN" || (name.startsWith("FN") && fns.has(name))) {
          const fname = name === "FN" ? "FN" + toks[p.i++].v : name; const a = args();
          return () => callFn(fname, a.map((f) => f()));
        }
        if (FUNCS[name]) { const f = FUNCS[name]; const a = args(); if (a.length < f.min || a.length > f.max) throw new BasicError(`${name} takes ${f.min === f.max ? f.min : f.min + " to " + f.max} argument${f.max === 1 ? "" : "s"}`); return () => f.fn(...a.map((g) => g())); }
        if (isOp("(")) { const a = args(); return () => getArr(name, a.map((g) => Math.trunc(g()))); }
        return () => getVar(name);
      }
      throw new BasicError(`Unexpected "${t.v}" in expression`);
    };
    return orE();
  };
  const compile = (text) => { const toks = tokenizeExpr(text); const p = { i: 0 }; const e = parseExpr(toks, p); if (p.i < toks.length) throw new BasicError(`Unexpected "${toks[p.i].v}" in expression`); return e; };
  // an expression followed by other things (used by PRINT, FOR, ...): returns {fn, next}
  const compileFrom = (toks, p) => parseExpr(toks, p);

  const isStr = (n) => n.endsWith("$");
  const getVar = (n) => (vars.has(n) ? vars.get(n) : isStr(n) ? "" : 0);
  const setVar = (n, v) => { if (isStr(n) !== (typeof v === "string")) throw new BasicError(`Type mismatch: ${n} cannot hold ${typeof v === "string" ? "text" : "a number"}`); vars.set(n, v); };
  const getArr = (n, idx) => { const a = arrays.get(n); if (!a) { if (idx.length === 1 && idx[0] >= 0 && idx[0] <= 10) return isStr(n) ? "" : 0; throw new BasicError(`${n} is not an array; use DIM first`); } return a.at(idx, n); };
  const mkArr = (n, dims) => {
    const sizes = dims.map((d) => d + 1); const total = sizes.reduce((x, y) => x * y, 1);
    if (total > 5e6) throw new BasicError("The array is too large");
    const cells = new Array(total).fill(isStr(n) ? "" : 0);
    const where = (idx, who) => { if (idx.length !== sizes.length) throw new BasicError(`${who} needs ${sizes.length} index${sizes.length === 1 ? "" : "es"}`); let o = 0; for (let k = 0; k < idx.length; k++) { if (idx[k] < 0 || idx[k] >= sizes[k]) throw new BasicError(`Index ${idx[k]} is outside ${who}(${dims.join(",")})`); o = o * sizes[k] + idx[k]; } return o; };
    return { at: (idx, who) => cells[where(idx, who)], set: (idx, v, who) => { cells[where(idx, who)] = v; } };
  };
  const callFn = (name, a) => { const f = fns.get(name); if (!f) throw new BasicError("Undefined function " + name); const saved = f.params.map((q) => [q, vars.get(q)]); f.params.forEach((q, k) => vars.set(q, a[k])); try { return f.body(); } finally { for (const [q, v] of saved) { if (v === undefined) vars.delete(q); else vars.set(q, v); } } };
  let seed = Date.now() % 2147483647 || 1;
  const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  const needNum = (v, who) => { if (typeof v !== "number") throw new BasicError(`${who} needs a number`); return v; };
  const needStr = (v, who) => { if (typeof v !== "string") throw new BasicError(`${who} needs text`); return v; };
  const FUNCS = {
    ABS: { min: 1, max: 1, fn: (x) => Math.abs(needNum(x, "ABS")) }, INT: { min: 1, max: 1, fn: (x) => Math.floor(needNum(x, "INT")) }, FIX: { min: 1, max: 1, fn: (x) => Math.trunc(needNum(x, "FIX")) },
    SGN: { min: 1, max: 1, fn: (x) => Math.sign(needNum(x, "SGN")) }, SQR: { min: 1, max: 1, fn: (x) => { if (needNum(x, "SQR") < 0) throw new BasicError("SQR of a negative number"); return Math.sqrt(x); } },
    SIN: { min: 1, max: 1, fn: (x) => Math.sin(needNum(x, "SIN")) }, COS: { min: 1, max: 1, fn: (x) => Math.cos(needNum(x, "COS")) }, TAN: { min: 1, max: 1, fn: (x) => Math.tan(needNum(x, "TAN")) },
    ATN: { min: 1, max: 1, fn: (x) => Math.atan(needNum(x, "ATN")) }, EXP: { min: 1, max: 1, fn: (x) => Math.exp(needNum(x, "EXP")) },
    LOG: { min: 1, max: 1, fn: (x) => { if (needNum(x, "LOG") <= 0) throw new BasicError("LOG needs a positive number"); return Math.log(x); } },
    RND: { min: 0, max: 1, fn: (x) => (x === undefined || x !== 0 ? rnd() : rnd()) }, TIMER: { min: 0, max: 0, fn: () => (Date.now() - new Date().setHours(0, 0, 0, 0)) / 1000 },
    LEN: { min: 1, max: 1, fn: (s) => needStr(s, "LEN").length }, LEFT$: { min: 2, max: 2, fn: (s, n) => needStr(s, "LEFT$").slice(0, Math.max(0, n)) },
    RIGHT$: { min: 2, max: 2, fn: (s, n) => (n <= 0 ? "" : needStr(s, "RIGHT$").slice(-n)) }, MID$: { min: 2, max: 3, fn: (s, a, n) => needStr(s, "MID$").substr(Math.max(0, a - 1), n === undefined ? Infinity : Math.max(0, n)) },
    STR$: { min: 1, max: 1, fn: (n) => (n >= 0 ? " " : "") + fmtNum(needNum(n, "STR$")) }, VAL: { min: 1, max: 1, fn: (s) => { const m = /^\s*[-+]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(needStr(s, "VAL")); return m ? Number(m[0]) : 0; } },
    CHR$: { min: 1, max: 1, fn: (n) => String.fromCodePoint(needNum(n, "CHR$")) }, ASC: { min: 1, max: 1, fn: (s) => { if (!needStr(s, "ASC")) throw new BasicError("ASC of an empty string"); return s.codePointAt(0); } },
    UCASE$: { min: 1, max: 1, fn: (s) => needStr(s, "UCASE$").toUpperCase() }, LCASE$: { min: 1, max: 1, fn: (s) => needStr(s, "LCASE$").toLowerCase() },
    INSTR: { min: 2, max: 3, fn: (a, b, c) => (typeof a === "string" ? a.indexOf(b) + 1 : c.indexOf(needStr(b, "INSTR"), a - 1) + 1) },
    SPACE$: { min: 1, max: 1, fn: (n) => " ".repeat(Math.max(0, needNum(n, "SPACE$"))) }, STRING$: { min: 2, max: 2, fn: (n, c) => (typeof c === "string" ? c[0] : String.fromCodePoint(c)).repeat(Math.max(0, n)) },
    HEX$: { min: 1, max: 1, fn: (n) => Math.trunc(n).toString(16).toUpperCase() }, TAB: { min: 1, max: 1, fn: (n) => ({ tab: n }) }, SPC: { min: 1, max: 1, fn: (n) => " ".repeat(Math.max(0, n)) },
    MAX: { min: 2, max: 2, fn: Math.max }, MIN: { min: 2, max: 2, fn: Math.min }, PI: { min: 0, max: 0, fn: () => Math.PI },
  };
  function fmtNum(n) {
    if (Number.isInteger(n)) return String(n);
    if (!Number.isFinite(n)) return n > 0 ? "Infinity" : n < 0 ? "-Infinity" : "NaN";
    let s = Number(n.toPrecision(9)).toString();
    if (/e/.test(s)) s = s.replace("e+", "E+").replace("e-", "E-");
    return s;
  }

  /* ---- compile every statement ---- */
  const place = (i) => lines[i];
  const kw = (text, word) => new RegExp("^\\s*" + word + "\\b", "i").test(text);
  const nameOf = (text) => { const m = /^[A-Za-z_][A-Za-z0-9_.]*[$%#!]?/.exec(text.trim()); if (!m) throw new BasicError(`Expected a variable name near "${text.trim().slice(0, 12)}"`); return m[0].toUpperCase(); };
  // a target such as A, A$, or A(I,J): returns { name, idx: fn[]|null }
  const parseTarget = (text) => {
    const t = text.trim(); const m = /^([A-Za-z_][A-Za-z0-9_.]*[$%#!]?)\s*(\((.*)\))?$/s.exec(t);
    if (!m) throw new BasicError(`Cannot assign to "${t.slice(0, 20)}"`);
    const name = m[1].toUpperCase();
    if (!m[2]) return { name, idx: null };
    const toks = tokenizeExpr(m[3]); const p = { i: 0 }; const idx = [];
    for (;;) { idx.push(parseExpr(toks, p)); if (toks[p.i] && toks[p.i].v === ",") { p.i++; continue; } break; }
    return { name, idx };
  };
  const assign = (tg, v) => { if (tg.idx) { const a = arrays.get(tg.name) || (arrays.set(tg.name, mkArr(tg.name, tg.idx.map(() => 10))), arrays.get(tg.name)); if (isStr(tg.name) !== (typeof v === "string")) throw new BasicError(`Type mismatch: ${tg.name} cannot hold ${typeof v === "string" ? "text" : "a number"}`); a.set(tg.idx.map((f) => Math.trunc(f())), v, tg.name); } else setVar(tg.name, v); };
  const splitTop = (text, sep) => { const parts = []; let cur = "", q = false, d = 0; for (const c of text) { if (c === '"') q = !q; if (!q) { if (c === "(") d++; else if (c === ")") d--; if (c === sep && !d) { parts.push(cur); cur = ""; continue; } } cur += c; } parts.push(cur); return parts; };

  const compileStmt = (text, li) => {
    let m;
    if (/^\s*(rem\b|')/i.test(text)) return { op: "nop" };
    if ((m = /^\s*let\s+(.*)$/is.exec(text)) ) text = m[1];
    if (kw(text, "print") || /^\s*\?/.test(text)) {
      const rest = text.replace(/^\s*(print|\?)/i, "");
      const toks = tokenizeExpr(rest); const items = []; let p = { i: 0 };
      while (p.i < toks.length) {
        const t = toks[p.i];
        if (t.k === "op" && (t.v === ";" || t.v === ",")) { items.push({ sep: t.v }); p.i++; continue; }
        items.push({ e: parseExpr(toks, p) });
      }
      return { op: "print", items };
    }
    if (kw(text, "input")) {
      let rest = text.replace(/^\s*input\b/i, "").trim(); let prompt = "? ";
      const pm = /^"([^"]*)"\s*([;,])\s*(.*)$/s.exec(rest);
      if (pm) { prompt = pm[1] + (pm[2] === ";" ? "? " : ""); rest = pm[3]; }
      return { op: "input", prompt, targets: splitTop(rest, ",").map(parseTarget) };
    }
    if (kw(text, "if")) {
      const body = text.replace(/^\s*if\b/i, "");
      const tm = /\bthen\b/i.exec(body) || /\bgoto\b/i.exec(body);
      if (!tm) throw new BasicError("IF needs THEN");
      const cond = compile(body.slice(0, tm.index));
      let after = /\bthen\b/i.test(tm[0]) ? body.slice(tm.index + 4) : "GOTO" + body.slice(tm.index + 4);
      let thenPart = after, elsePart = null; let q = false, d = 0;
      for (let i = 0; i < after.length; i++) { const c = after[i]; if (c === '"') q = !q; if (!q && /^else\b/i.test(after.slice(i)) && (i === 0 || /\W/.test(after[i - 1]))) { thenPart = after.slice(0, i); elsePart = after.slice(i + 4); break; } void d; }
      const sub = (t) => { t = t.trim(); if (/^\d+$/.test(t)) return [compileStmt("GOTO " + t, li)]; return splitStmts(t).map((s) => compileStmt(s, li)); };
      return { op: "if", cond, then: sub(thenPart), else: elsePart === null ? null : sub(elsePart) };
    }
    if (kw(text, "for")) {
      const mm = /^\s*for\s+([A-Za-z_][A-Za-z0-9_.]*)\s*=\s*(.*?)\s+to\s+(.*?)(?:\s+step\s+(.*))?$/is.exec(text);
      if (!mm) throw new BasicError("FOR needs the form: FOR I = 1 TO 10 [STEP 2]");
      return { op: "for", v: mm[1].toUpperCase(), from: compile(mm[2]), to: compile(mm[3]), step: mm[4] ? compile(mm[4]) : () => 1 };
    }
    if (kw(text, "next")) return { op: "next", vs: text.replace(/^\s*next\b/i, "").split(",").map((s) => s.trim().toUpperCase()).filter(Boolean) };
    if (kw(text, "while")) return { op: "while", cond: compile(text.replace(/^\s*while\b/i, "")) };
    if (kw(text, "wend")) return { op: "wend" };
    if ((m = /^\s*(goto|go\s+to)\s+(\d+)\s*$/i.exec(text))) return { op: "goto", n: Number(m[2]) };
    if ((m = /^\s*gosub\s+(\d+)\s*$/i.exec(text))) return { op: "gosub", n: Number(m[1]) };
    if ((m = /^\s*on\s+(.*?)\s+(goto|gosub)\s+([\d,\s]+)$/i.exec(text))) return { op: "on", e: compile(m[1]), sub: m[2].toLowerCase() === "gosub", targets: m[3].split(",").map((x) => Number(x.trim())) };
    if (kw(text, "return")) return { op: "return" };
    if (/^\s*(end|stop|system)\s*$/i.test(text)) return { op: "end" };
    if (kw(text, "dim")) {
      const items = splitTop(text.replace(/^\s*dim\b/i, ""), ",").map((s) => { const mm = /^\s*([A-Za-z_][A-Za-z0-9_.]*[$%#!]?)\s*\((.*)\)\s*$/s.exec(s); if (!mm) throw new BasicError("DIM needs the form: DIM A(10)"); return { name: mm[1].toUpperCase(), dims: splitTop(mm[2], ",").map(compile) }; });
      return { op: "dim", items };
    }
    if (kw(text, "data")) { for (const raw of splitTop(text.replace(/^\s*data\b/i, ""), ",")) { const t = raw.trim(); data.push(/^".*"$/.test(t) ? t.slice(1, -1) : /^[-+]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t) ? Number(t) : t); } return { op: "nop" }; }
    if (kw(text, "read")) return { op: "read", targets: splitTop(text.replace(/^\s*read\b/i, ""), ",").map(parseTarget) };
    if (kw(text, "restore")) return { op: "restore" };
    if (kw(text, "cls")) return { op: "cls" };
    if (kw(text, "randomize")) return { op: "nop" };
    if ((m = /^\s*def\s+fn\s*([A-Za-z_][A-Za-z0-9_.]*[$%#!]?)\s*(\(([^)]*)\))?\s*=\s*(.*)$/is.exec(text))) {
      const name = "FN" + m[1].toUpperCase(); const params = m[3] ? m[3].split(",").map((s) => s.trim().toUpperCase()) : [];
      fns.set(name, { params, body: null }); const body = compile(m[4]); fns.get(name).body = body; return { op: "nop" };
    }
    if (kw(text, "swap")) { const [a, b] = splitTop(text.replace(/^\s*swap\b/i, ""), ",").map(parseTarget); return { op: "swap", a, b }; }
    if (kw(text, "color") || kw(text, "locate") || kw(text, "screen") || kw(text, "width") || kw(text, "sleep")) return { op: "nop" };
    // assignment
    const eq = (() => { let q = false, d = 0; for (let i = 0; i < text.length; i++) { const c = text[i]; if (c === '"') q = !q; if (q) continue; if (c === "(") d++; else if (c === ")") d--; else if (c === "=" && !d) return i; } return -1; })();
    if (eq > 0) { const tg = parseTarget(text.slice(0, eq)); return { op: "let", tg, e: compile(text.slice(eq + 1)) }; }
    throw new BasicError(`I do not understand: ${text.trim().slice(0, 30)}`);
  };

  const errAt = (e, li) => { throw Object.assign(e, { line: li }); };
  for (let li = 0; li < lines.length; li++) {
    lineStart.set(lines[li].num, stmts.length);
    try { for (const s of splitStmts(lines[li].text)) stmts.push({ ...compileStmt(s, li), li }); }
    catch (e) { if (e instanceof BasicError) return reportErr(e, li); throw e; }
  }
  function reportErr(e, li) { flush(); io.err(`Error in line ${lines[li].num}: ${e.message}\n`); return 1; }

  /* ---- run ---- */
  const target = (n) => { if (!lineStart.has(n)) throw new BasicError(`Line ${n} does not exist`); return lineStart.get(n); };
  const forStack = [], gosubStack = [], whileStack = [];
  let pc = 0, steps = 0;
  const show = (v) => (typeof v === "number" ? (v >= 0 ? " " : "") + fmtNum(v) + " " : v);
  const execStmts = async (list, s) => { for (const t of list) { const r = await execOne(t); if (r !== undefined) return r; } };
  // returns undefined to continue, or {jump: pc}
  async function execOne(s) {
    switch (s.op) {
      case "nop": return;
      case "print": {
        let nl = true;
        for (const it of s.items) {
          if (it.sep) { nl = false; if (it.sep === ",") { const next = Math.ceil((col + 1) / 14) * 14; emit(" ".repeat(next - col)); } continue; }
          nl = true; const v = it.e();
          if (v && typeof v === "object" && "tab" in v) { if (v.tab - 1 > col) emit(" ".repeat(v.tab - 1 - col)); continue; }
          emit(show(v));
        }
        if (nl) emit("\n"); return;
      }
      case "let": assign(s.tg, s.e()); return;
      case "swap": { const a = s.a.idx ? getArr(s.a.name, s.a.idx.map((f) => Math.trunc(f()))) : getVar(s.a.name), b = s.b.idx ? getArr(s.b.name, s.b.idx.map((f) => Math.trunc(f()))) : getVar(s.b.name); assign(s.a, b); assign(s.b, a); return; }
      case "if": { const r = s.cond() !== 0 ? s.then : s.else; return r ? execStmts(r) : undefined; }
      case "goto": return { jump: target(s.n) };
      case "gosub": gosubStack.push(pc + 1); if (gosubStack.length > 10000) throw new BasicError("Too many nested GOSUBs"); return { jump: target(s.n) };
      case "on": { const k = Math.trunc(s.e()); if (k >= 1 && k <= s.targets.length) { if (s.sub) gosubStack.push(pc + 1); return { jump: target(s.targets[k - 1]) }; } return; }
      case "return": if (!gosubStack.length) throw new BasicError("RETURN without GOSUB"); return { jump: gosubStack.pop() };
      case "end": return { jump: stmts.length };
      case "cls": flush(); emit("\x1b[2J\x1b[H"); return;
      case "dim": for (const it of s.items) arrays.set(it.name, mkArr(it.name, it.dims.map((d) => Math.trunc(d())))); return;
      case "restore": dataPos = 0; return;
      case "read": for (const t of s.targets) { if (dataPos >= data.length) throw new BasicError("Out of DATA"); let v = data[dataPos++]; if (isStr(t.name)) v = String(v); else if (typeof v !== "number") throw new BasicError(`READ expected a number but found "${v}"`); assign(t, v); } return;
      case "for": {
        const from = s.from(), to = s.to(), step = s.step();
        setVar(s.v, from);
        for (let k = forStack.length - 1; k >= 0; k--) if (forStack[k].v === s.v) forStack.splice(k);
        forStack.push({ v: s.v, to, step, at: pc + 1 });
        if (step >= 0 ? from > to : from < to) { // skip the body
          let depth = 0;
          for (let k = pc + 1; k < stmts.length; k++) { if (stmts[k].op === "for") depth++; else if (stmts[k].op === "next") { if (!depth) { forStack.pop(); return { jump: k + 1 }; } depth--; } }
          throw new BasicError("FOR without NEXT");
        }
        return;
      }
      case "next": {
        const names = s.vs.length ? s.vs : [null];
        for (const nm of names) {
          let k = forStack.length - 1; while (k >= 0 && nm && forStack[k].v !== nm) k--;
          if (k < 0) throw new BasicError("NEXT without FOR");
          forStack.length = k + 1; const f = forStack[k];
          const v = getVar(f.v) + f.step; setVar(f.v, v);
          if (f.step >= 0 ? v <= f.to : v >= f.to) return { jump: f.at };
          forStack.pop();
        }
        return;
      }
      case "while": if (s.cond() !== 0) { whileStack.push(pc); return; } { let depth = 0; for (let k = pc + 1; k < stmts.length; k++) { if (stmts[k].op === "while") depth++; else if (stmts[k].op === "wend") { if (!depth) return { jump: k + 1 }; depth--; } } throw new BasicError("WHILE without WEND"); }
      case "wend": { if (!whileStack.length) throw new BasicError("WEND without WHILE"); const w = whileStack.pop(); return { jump: w }; }
      case "input": {
        flush();
        for (let ti = 0; ti < s.targets.length; ti++) {
          for (;;) {
            const prompt = ti === 0 ? s.prompt : "?? ";
            emit(prompt); flush();
            const line = await io.input(prompt);
            if (line === null) throw Object.assign(new BasicError("Input ended"), { quiet: true });
            const parts = s.targets.length > 1 && ti === 0 ? splitTop(line, ",") : [line];
            const tg = s.targets[ti];
            const raw = parts[0].trim();
            if (isStr(tg.name)) { assign(tg, raw.replace(/^"(.*)"$/, "$1")); break; }
            if (raw !== "" && !Number.isNaN(Number(raw))) { assign(tg, Number(raw)); break; }
            emit("Please enter a number.\n");
          }
        }
        return;
      }
    }
  }

  try {
    while (pc < stmts.length) {
      if (++steps > LIMIT) throw new BasicError("This program ran for too long and was stopped");
      const s = stmts[pc];
      let r;
      try { r = await execOne(s); } catch (e) { if (e instanceof BasicError) { e.li = s.li; throw e; } throw e; }
      if (r && "jump" in r) pc = r.jump; else pc++;
      if (steps % 20000 === 0) await new Promise((res) => setTimeout(res, 0)); // let the stop button work
    }
    flush();
    return 0;
  } catch (e) {
    flush();
    if (e instanceof BasicError) { if (e.quiet) return 0; io.err(`Error in line ${lines[e.li ?? 0].num}: ${e.message}\n`); return 1; }
    if (e instanceof RangeError) { io.err("Error: the program nested too deeply\n"); return 1; }
    throw e;
  }
}
