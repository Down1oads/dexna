// A Forth interpreter that runs on your device (.fs, .fth, .4th files). Standard words for the stack, math,
// logic, control flow (IF ELSE THEN, DO LOOP, BEGIN UNTIL/WHILE/REPEAT, CASE), defining words (: ; VARIABLE
// CONSTANT CREATE ALLOT , @ !), strings (." S" TYPE) and a few helpers. Cells are 32-bit signed integers.
// runForth({ files, entry, io }) with io = { out(text), err(text), input(prompt) -> Promise<string|null> }.

class ForthError extends Error {}
const LIMIT = 6e7;

export async function runForth({ files, entry, io }) {
  const ds = [], rs = [];                // data stack, return stack
  const mem = new Int32Array(1 << 16);  // cell memory (VARIABLE, CREATE, ALLOT)
  let here = 16;
  const dict = new Map();                // name -> { prim(fn) | body(array of ops), immediate }
  let out = "", steps = 0, base = 10, inputBuf = "";
  const emit = (t) => { out += t; if (out.length > 4096 || t.includes("\n")) flush(); };
  const flush = () => { if (out) { io.out(out); out = ""; } };
  const strings = []; // string literals live here; (addr len) pairs refer to them via a high address
  const SBASE = 1 << 20;

  const pop = (who = "") => { if (!ds.length) throw new ForthError("Stack underflow" + (who ? " in " + who : "")); return ds.pop(); };
  const push = (v) => ds.push(v | 0);
  const cell = (a, who) => { if (a < 0 || a >= mem.length) throw new ForthError(`${who}: bad address ${a}`); return a; };
  const fmt = (n) => (base === 10 ? String(n) : (n < 0 ? "-" : "") + Math.abs(n).toString(base).toUpperCase());

  const P = (name, fn, imm = false) => dict.set(name.toUpperCase(), { fn, imm });
  const bin = (name, f) => P(name, () => { const b = pop(name), a = pop(name); push(f(a, b)); });
  const un = (name, f) => P(name, () => push(f(pop(name))));
  bin("+", (a, b) => a + b); bin("-", (a, b) => a - b); bin("*", (a, b) => Math.imul(a, b));
  bin("/", (a, b) => { if (!b) throw new ForthError("Division by zero"); return Math.trunc(a / b); });
  bin("MOD", (a, b) => { if (!b) throw new ForthError("Division by zero"); return a % b; });
  P("/MOD", () => { const b = pop(), a = pop(); if (!b) throw new ForthError("Division by zero"); push(a % b); push(Math.trunc(a / b)); });
  P("*/", () => { const c = pop(), b = pop(), a = pop(); if (!c) throw new ForthError("Division by zero"); push(Math.trunc((a * b) / c)); });
  bin("MIN", Math.min); bin("MAX", Math.max); bin("AND", (a, b) => a & b); bin("OR", (a, b) => a | b); bin("XOR", (a, b) => a ^ b);
  bin("LSHIFT", (a, b) => a << b); bin("RSHIFT", (a, b) => a >>> b);
  un("NEGATE", (a) => -a); un("ABS", Math.abs); un("INVERT", (a) => ~a); un("1+", (a) => a + 1); un("1-", (a) => a - 1);
  un("2*", (a) => a * 2); un("2/", (a) => a >> 1); un("0=", (a) => (a === 0 ? -1 : 0)); un("0<", (a) => (a < 0 ? -1 : 0)); un("0>", (a) => (a > 0 ? -1 : 0));
  un("SQRT", (a) => Math.floor(Math.sqrt(a)));
  bin("=", (a, b) => (a === b ? -1 : 0)); bin("<>", (a, b) => (a !== b ? -1 : 0)); bin("<", (a, b) => (a < b ? -1 : 0)); bin(">", (a, b) => (a > b ? -1 : 0));
  bin("<=", (a, b) => (a <= b ? -1 : 0)); bin(">=", (a, b) => (a >= b ? -1 : 0));
  P("DUP", () => { const a = pop("DUP"); ds.push(a, a); }); P("?DUP", () => { const a = pop(); ds.push(a); if (a) ds.push(a); });
  P("DROP", () => pop("DROP")); P("SWAP", () => { const b = pop("SWAP"), a = pop("SWAP"); ds.push(b, a); });
  P("OVER", () => { const b = pop("OVER"), a = pop("OVER"); ds.push(a, b, a); }); P("ROT", () => { const c = pop("ROT"), b = pop("ROT"), a = pop("ROT"); ds.push(b, c, a); });
  P("-ROT", () => { const c = pop(), b = pop(), a = pop(); ds.push(c, a, b); }); P("NIP", () => { const b = pop(), a = pop(); ds.push(b); void a; });
  P("TUCK", () => { const b = pop(), a = pop(); ds.push(b, a, b); });
  P("2DUP", () => { const b = pop(), a = pop(); ds.push(a, b, a, b); }); P("2DROP", () => { pop(); pop(); }); P("2SWAP", () => { const d = pop(), c = pop(), b = pop(), a = pop(); ds.push(c, d, a, b); });
  P("2OVER", () => { const d = pop(), c = pop(), b = pop(), a = pop(); ds.push(a, b, c, d, a, b); });
  P("DEPTH", () => push(ds.length));
  P("PICK", () => { const n = pop(); if (n >= ds.length) throw new ForthError("Stack underflow in PICK"); push(ds[ds.length - 1 - n]); });
  P("ROLL", () => { const n = pop(); if (n >= ds.length) throw new ForthError("Stack underflow in ROLL"); const [v] = ds.splice(ds.length - 1 - n, 1); ds.push(v); });
  P(">R", () => rs.push(pop(">R"))); P("R>", () => { if (!rs.length) throw new ForthError("Return stack underflow"); push(rs.pop()); }); P("R@", () => { if (!rs.length) throw new ForthError("Return stack underflow"); push(rs[rs.length - 1]); });
  P("@", () => push(mem[cell(pop("@"), "@")])); P("!", () => { const a = cell(pop("!"), "!"); mem[a] = pop("!"); });
  P("+!", () => { const a = cell(pop("+!"), "+!"); mem[a] += pop("+!"); }); P("?", () => emit(fmt(mem[cell(pop("?"), "?")]) + " "));
  P("C@", () => push(mem[cell(pop(), "C@")] & 255)); P("C!", () => { const a = cell(pop(), "C!"); mem[a] = pop() & 255; });
  P("CELLS", () => {}); P("CELL+", () => push(pop() + 1)); P("HERE", () => push(here)); P("ALLOT", () => { here += pop(); if (here > mem.length) throw new ForthError("Out of memory"); });
  P(",", () => { mem[here++] = pop(); }); P("ERASE", () => { const n = pop(), a = pop(); mem.fill(0, a, a + n); }); P("FILL", () => { const v = pop(), n = pop(), a = pop(); mem.fill(v, a, a + n); });
  P(".", () => emit(fmt(pop(".")) + " ")); P("U.", () => emit((pop() >>> 0).toString(base).toUpperCase() + " "));
  P(".R", () => { const w = pop(), n = pop(); emit(fmt(n).padStart(w)); });
  P("CR", () => emit("\n")); P("SPACE", () => emit(" ")); P("SPACES", () => { const n = pop(); if (n > 0) emit(" ".repeat(Math.min(n, 1000))); });
  P("EMIT", () => emit(String.fromCodePoint(pop("EMIT") & 0x1fffff))); P("PAGE", () => emit("\x1b[2J\x1b[H"));
  P(".S", () => emit(`<${ds.length}> ` + ds.map(fmt).join(" ") + (ds.length ? " " : "")));
  P("DECIMAL", () => { base = 10; }); P("HEX", () => { base = 16; }); P("BINARY", () => { base = 2; }); P("BASE", () => push(2));
  P("TRUE", () => push(-1)); P("FALSE", () => push(0)); P("BL", () => push(32));
  P("WITHIN", () => { const hi = pop(), lo = pop(), n = pop(); push(((n - lo) >>> 0) < ((hi - lo) >>> 0) ? -1 : 0); });
  P("RANDOM", () => { const n = pop(); push(Math.floor(Math.random() * n)); });
  P("MS", () => { pop(); }); P("BYE", () => { throw Object.assign(new Error("bye"), { bye: true }); });
  P("TYPE", () => { const n = pop("TYPE"), a = pop("TYPE"); emit(readStr(a, n)); });
  P("COUNT", () => { const a = pop(); const s = readStr(a, 255); push(a); push(s.length); });
  P("ACCEPT", () => { throw new ForthError("ACCEPT is not available; use KEY or ASK"); });
  const readStr = (a, n) => {
    if (a >= SBASE) { const s = strings[a - SBASE]; return s === undefined ? "" : s.slice(0, n); }
    let r = ""; for (let k = 0; k < n; k++) r += String.fromCharCode(mem[cell(a + k, "TYPE")] & 255); return r;
  };
  const addStr = (s) => { strings.push(s); return SBASE + strings.length - 1; };

  /* ---- reading source ---- */
  let src = "", pos = 0;
  const word = () => {
    while (pos < src.length && /\s/.test(src[pos])) pos++;
    if (pos >= src.length) return null;
    const s = pos; while (pos < src.length && !/\s/.test(src[pos])) pos++;
    return src.slice(s, pos);
  };
  const until = (ch) => { const e = src.indexOf(ch, pos); const t = e < 0 ? src.slice(pos) : src.slice(pos, e); if (e < 0) throw new ForthError(`Missing ${ch}`); pos = e + 1; return t; };
  const lineOf = () => src.slice(0, pos).split("\n").length;

  /* ---- compiler: a definition is an array of ops [fn] or control ops ---- */
  let compiling = null; // { name, ops, ctrl: [] }
  const num = (w) => {
    const neg = w[0] === "-";
    const t = neg ? w.slice(1) : w;
    if (t === "") return null;
    const pre = { "$": 16, "#": 10, "%": 2 }[t[0]];
    const b2 = pre || base; const digits = pre ? t.slice(1) : t;
    const ok = digits !== "" && [...digits.toLowerCase()].every((c) => { const d = parseInt(c, 36); return !Number.isNaN(d) && d < b2; });
    if (!ok) { if (/^'.'$/.test(w)) return w.charCodeAt(1); return null; }
    const v = parseInt(digits, b2); return neg ? -v : v;
  };
  const ops = () => compiling.ops;
  const IMM = new Map();
  const imm = (name, fn) => IMM.set(name, fn);
  const here_ = () => compiling.ops.length;
  const cp = (op) => compiling.ops.push(op);
  imm("IF", () => { compiling.ctrl.push({ t: "if", at: here_() }); cp({ jz: 0 }); });
  imm("ELSE", () => { const c = compiling.ctrl.pop(); if (!c || c.t !== "if") throw new ForthError("ELSE without IF"); const j = here_(); cp({ jmp: 0 }); compiling.ops[c.at].jz = here_(); compiling.ctrl.push({ t: "if", at: j }); });
  imm("THEN", () => { const c = compiling.ctrl.pop(); if (!c || c.t !== "if") throw new ForthError("THEN without IF"); const o = compiling.ops[c.at]; if ("jz" in o) o.jz = here_(); else o.jmp = here_(); });
  imm("BEGIN", () => compiling.ctrl.push({ t: "begin", at: here_() }));
  imm("UNTIL", () => { const c = compiling.ctrl.pop(); if (!c || c.t !== "begin") throw new ForthError("UNTIL without BEGIN"); cp({ jz: c.at }); });
  imm("AGAIN", () => { const c = compiling.ctrl.pop(); if (!c || c.t !== "begin") throw new ForthError("AGAIN without BEGIN"); cp({ jmp: c.at }); });
  imm("WHILE", () => { const c = compiling.ctrl.pop(); if (!c || c.t !== "begin") throw new ForthError("WHILE without BEGIN"); compiling.ctrl.push(c); compiling.ctrl.push({ t: "while", at: here_() }); cp({ jz: 0 }); });
  imm("REPEAT", () => { const w = compiling.ctrl.pop(), b = compiling.ctrl.pop(); if (!w || w.t !== "while" || !b) throw new ForthError("REPEAT without WHILE"); cp({ jmp: b.at }); compiling.ops[w.at].jz = here_(); });
  imm("DO", () => { cp({ doStart: true }); compiling.ctrl.push({ t: "do", at: here_(), leaves: [] }); });
  imm("?DO", () => { const at = here_(); cp({ qdo: 0 }); compiling.ctrl.push({ t: "do", at: here_(), leaves: [at] }); });
  const endLoop = (plus) => { const c = compiling.ctrl.pop(); if (!c || c.t !== "do") throw new ForthError("LOOP without DO"); cp({ loop: c.at, plus }); for (const l of c.leaves) { const o = compiling.ops[l]; if ("qdo" in o) o.qdo = here_(); else o.leave = here_(); } };
  imm("LOOP", () => endLoop(false)); imm("+LOOP", () => endLoop(true));
  imm("LEAVE", () => { const c = [...compiling.ctrl].reverse().find((x) => x.t === "do"); if (!c) throw new ForthError("LEAVE outside a loop"); c.leaves.push(here_()); cp({ leave: 0 }); });
  imm("RECURSE", () => cp({ call: compiling.entry }));
  imm("EXIT", () => cp({ exit: true }));
  imm("CASE", () => compiling.ctrl.push({ t: "case", ofs: [] }));
  imm("OF", () => { compiling.ctrl.push({ t: "of", at: here_() }); cp({ of: 0 }); });
  imm("ENDOF", () => { const o = compiling.ctrl.pop(); if (!o || o.t !== "of") throw new ForthError("ENDOF without OF"); const c = compiling.ctrl[compiling.ctrl.length - 1]; c.ofs.push(here_()); cp({ jmp: 0 }); compiling.ops[o.at].of = here_(); });
  imm("ENDCASE", () => { const c = compiling.ctrl.pop(); if (!c || c.t !== "case") throw new ForthError("ENDCASE without CASE"); cp({ fn: () => pop() }); for (const j of c.ofs) compiling.ops[j].jmp = here_(); });
  imm("I", () => cp({ idx: 0 })); imm("J", () => cp({ idx: 1 })); imm("K", () => cp({ idx: 2 }));
  imm('."', () => { if (src[pos] === " ") pos++; const t = until('"'); cp({ fn: () => emit(t) }); });
  imm('S"', () => { if (src[pos] === " ") pos++; const t = until('"'); const a = addStr(t); cp({ fn: () => { ds.push(a, t.length); } }); });
  imm(".(", () => { const t = until(")"); cp({ fn: () => emit(t) }); });
  imm("(", () => { until(")"); }); imm("\\", () => { const e = src.indexOf("\n", pos); pos = e < 0 ? src.length : e + 1; });
  imm("[CHAR]", () => { const w = word(); cp({ fn: () => push(w.codePointAt(0)) }); });
  imm("LITERAL", () => { const v = ds.pop(); cp({ fn: () => push(v) }); });
  imm(";", () => { throw new ForthError("; outside a definition"); });
  imm("DOES>", () => { throw new ForthError("DOES> is not supported"); });

  // interpret-mode versions of words that need the source
  const interpretOnly = {
    "(": () => { until(")"); }, "\\": () => { const e = src.indexOf("\n", pos); pos = e < 0 ? src.length : e + 1; },
    '."': () => { if (src[pos] === " ") pos++; emit(until('"')); },
    ".(": () => emit(until(")")),
    'S"': () => { if (src[pos] === " ") pos++; const t = until('"'); ds.push(addStr(t), t.length); },
    "CHAR": () => { const w = word(); push(w.codePointAt(0)); },
    "VARIABLE": () => { const n = word(); const a = here++; dict.set(n.toUpperCase(), { fn: () => push(a) }); },
    "CONSTANT": () => { const n = word(); const v = pop(); dict.set(n.toUpperCase(), { fn: () => push(v) }); },
    "VALUE": () => { const n = word(); const a = here++; mem[a] = pop(); dict.set(n.toUpperCase(), { fn: () => push(mem[a]), valueAt: a }); },
    "TO": () => { const n = word(); const e = dict.get(n.toUpperCase()); if (!e || e.valueAt === undefined) throw new ForthError(n + " is not a VALUE"); mem[e.valueAt] = pop(); },
    "CREATE": () => { const n = word(); const a = here; dict.set(n.toUpperCase(), { fn: () => push(a) }); },
    "'": () => { const n = word(); const e = dict.get(n.toUpperCase()); if (!e) throw new ForthError(n + " ?"); push(execToken(e)); },
    "ASK": null,
    "[": () => {}, "]": () => {},
    "FORGET": () => { const n = word(); dict.delete(n.toUpperCase()); },
    "INCLUDE": () => { const n = word(); includeFile(n); },
    "REQUIRE": () => { const n = word(); includeFile(n); },
    "S\\\"": () => { throw new ForthError('S\\" is not supported'); },
  };
  const tokens = []; const execToken = (e) => { tokens.push(e); return tokens.length; };
  P("EXECUTE", () => { const t = pop("EXECUTE"); const e = tokens[t - 1]; if (!e) throw new ForthError("EXECUTE: bad execution token"); runEntry(e); });
  P("KEY", () => { throw new ForthError("KEY is not available; use ASK to read a line"); });
  const included = new Set();
  const includeFile = (n) => {
    const name = n.replace(/^["']|["']$/g, "").replace(/^\.\//, "");
    const f = [name, name + ".fs", name + ".fth", name + ".4th"].find((c) => files[c] !== undefined);
    if (!f) throw new ForthError("INCLUDE: no such file: " + n);
    if (included.has(f)) return; included.add(f);
    const saved = [src, pos]; src = files[f]; pos = 0; interpret(); [src, pos] = saved;
  };

  /* ---- running a compiled definition ---- */
  const runEntry = (e) => {
    if (e.fn) return e.fn();
    const code = e.ops, loops = [];
    let pc = 0;
    while (pc < code.length) {
      if (++steps > LIMIT) throw new ForthError("This program ran for too long and was stopped");
      const o = code[pc++];
      if (o.fn) { o.fn(); continue; }
      if ("jz" in o) { if (pop() === 0) pc = o.jz; continue; }
      if ("jmp" in o) { pc = o.jmp; continue; }
      if (o.call) { if (rs.length > 20000) throw new ForthError("Return stack overflow (recursion went too deep)"); runEntry(o.call); continue; }
      if (o.entry) { runEntry(o.entry); continue; }
      if (o.exit) return;
      if (o.doStart) { const start = pop("DO"), limit = pop("DO"); loops.push({ i: start, limit }); continue; }
      if ("qdo" in o) { const start = pop(), limit = pop(); if (start === limit) pc = o.qdo; else loops.push({ i: start, limit }); continue; }
      if ("loop" in o) {
        const l = loops[loops.length - 1];
        const step = o.plus ? pop() : 1;
        const prev = l.i; l.i += step;
        void prev;
        if (step >= 0 ? l.i >= l.limit : l.i < l.limit) loops.pop(); else pc = o.loop;
        continue;
      }
      if ("leave" in o) { loops.pop(); pc = o.leave; continue; }
      if ("idx" in o) { const l = loops[loops.length - 1 - o.idx]; if (!l) throw new ForthError("I, J or K used outside a loop"); push(l.i); continue; }
      if ("of" in o) { const t = pop(), v = pop(); if (v === t) { /* matched: drop selector handled by ENDCASE not needed */ } else { ds.push(v); pc = o.of; } continue; }
    }
  };
  // `exit` inside loops of a caller is not an issue: each definition has its own loop stack
  const run = (e) => runEntry(e);

  const exec = (w) => {
    const u = w.toUpperCase();
    if (compiling) {
      if (u === ";" && !compiling.once) { dict.set(compiling.name, { ops: compiling.ops }); compiling.entryRef.ops = compiling.ops; compiling = null; return; }
      const done = () => { if (compiling && compiling.once && !compiling.ctrl.length) { const c = compiling; compiling = null; run(c.entry); } };
      if (IMM.has(u)) { IMM.get(u)(); done(); return; }
      const e = dict.get(u);
      if (e) { if (e.imm) { e.fn(); return; } cp(e.fn ? { fn: e.fn } : { entry: e }); done(); return; }
      const n = num(w);
      if (n === null) throw new ForthError(`${w} ?`);
      cp({ fn: () => push(n) }); done(); return;
    }
    if (u === ":") {
      const n = word(); if (!n) throw new ForthError("Missing name after :");
      const entry = { ops: [] };
      compiling = { name: n.toUpperCase(), ops: entry.ops, ctrl: [], entry, entryRef: entry };
      dict.set(n.toUpperCase(), entry);
      return;
    }
    // control words used directly at the top level: compile the loop or branch as a one-off definition and run it
    if (["IF", "DO", "?DO", "BEGIN", "CASE"].includes(u)) {
      const entry = { ops: [] };
      compiling = { name: "", ops: entry.ops, ctrl: [], entry, entryRef: entry, once: true };
    }
    if (compiling) return exec(w);
    if (interpretOnly[u]) { interpretOnly[u](); return; }
    if (u === "ASK") { return askWord(); }
    const e = dict.get(u);
    if (e) { run(e); return; }
    const n = num(w);
    if (n === null) throw new ForthError(`${w} ?`);
    push(n);
  };
  // ASK ( -- addr len ) reads a line from the box that asks for input
  let askWord = async () => {};
  const interpret = () => { for (let w; (w = word()) !== null;) { if (w === "ASK" || w.toUpperCase() === "ASK") throw new ForthError("ASK needs the async runner"); exec(w); } };

  // the async runner: like interpret(), but ASK can wait for input
  async function interpretAsync() {
    for (let w; (w = word()) !== null;) {
      if (w.toUpperCase() === "ASK" && !compiling) {
        flush(); const line = await io.input(""); if (line === null) { ds.push(0, 0); continue; }
        ds.push(addStr(line), line.length); continue;
      }
      exec(w);
    }
  }

  try {
    if (files[entry] === undefined) throw new ForthError("No such file: " + entry);
    src = files[entry]; pos = 0;
    await interpretAsync();
    if (compiling) throw new ForthError(compiling.once ? "Unfinished control structure (a loop or IF is not closed)" : "Missing ; for " + compiling.name);
    flush();
    return 0;
  } catch (e) {
    flush();
    if (e && e.bye) return 0;
    if (e instanceof ForthError || e instanceof RangeError) {
      io.err(`Error: ${e instanceof RangeError ? "recursion went too deep" : e.message}\nIn ${entry}, line ${lineOf()}${ds.length ? "   (stack: " + ds.map(fmt).join(" ") + ")" : ""}\n`);
      return 1;
    }
    throw e;
  }
}
