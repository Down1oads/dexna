// Interpreters that run on your device, in the runner worker: Windows Batch (.bat, .cmd) and Brainfuck (.bf).
// Both are plain functions over an `io` object, { out(text), err(text), input(prompt) -> Promise<string|null> },
// so they can be tested without a browser.

/* ------------------------------------------------------------------ */
/* Brainfuck                                                           */
/* ------------------------------------------------------------------ */
export async function runBrainfuck(src, io) {
  const code = [...src].filter((c) => "+-<>[].,".includes(c)).join("");
  const jump = new Int32Array(code.length), stack = [];
  // the position of a bracket is reported in the original file
  const where = [];
  [...src].forEach((c, i) => { if ("+-<>[].,".includes(c)) where.push(i); });
  const place = (k) => { const before = src.slice(0, where[k]); const line = before.split("\n").length; return `line ${line}, column ${where[k] - before.lastIndexOf("\n")}`; };
  for (let i = 0; i < code.length; i++) {
    if (code[i] === "[") stack.push(i);
    else if (code[i] === "]") { if (!stack.length) throw new Error(`Unmatched ] at ${place(i)}`); const o = stack.pop(); jump[o] = i; jump[i] = o; }
  }
  if (stack.length) throw new Error(`Unmatched [ at ${place(stack.pop())}`);
  let tape = new Uint8Array(30000), ptr = 0, buf = "", inp = null, inpAt = 0;
  const flush = () => { if (buf) { io.out(buf); buf = ""; } };
  for (let pc = 0; pc < code.length; pc++) {
    switch (code[pc]) {
      case "+": tape[ptr]++; break;
      case "-": tape[ptr]--; break;
      case ">": if (++ptr >= tape.length) { const t = new Uint8Array(tape.length * 2); t.set(tape); tape = t; } break;
      case "<": if (--ptr < 0) throw new Error(`The pointer moved left of the first cell at ${place(pc)}`); break;
      case ".": buf += String.fromCharCode(tape[ptr]); if (tape[ptr] === 10 || buf.length > 512) flush(); break;
      case ",": {
        if (inp == null) { flush(); const line = await io.input(""); inp = line == null ? "" : line + "\n"; }
        tape[ptr] = inpAt < inp.length ? inp.charCodeAt(inpAt++) & 255 : 0; break;
      }
      case "[": if (!tape[ptr]) pc = jump[pc]; break;
      case "]": if (tape[ptr]) pc = jump[pc]; break;
    }
  }
  flush();
  return 0;
}

/* ------------------------------------------------------------------ */
/* Batch                                                               */
/* ------------------------------------------------------------------ */
class Goto { constructor(label) { this.label = label; } }
class Return { constructor(code) { this.code = code; } }
class Quit { constructor(code) { this.code = code; } }

const U = (s) => s.toUpperCase();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Index of the ")" that closes the "(" at i, or -1. Quotes and ^ escapes are respected. */
export function matchParen(s, i) {
  let d = 0, q = false;
  for (let k = i; k < s.length; k++) {
    const c = s[k];
    if (c === "^" && !q) { k++; continue; }
    if (c === '"') q = !q;
    else if (!q) { if (c === "(") d++; else if (c === ")" && --d === 0) return k; }
  }
  return -1;
}

const BLOCK_KW = /^\s*(if|for|else)\b/i;
/** Net "(" minus ")" of one physical line, counting only parentheses that can open or close a block. */
function parenDelta(line, inside) {
  if (!inside && !BLOCK_KW.test(line) && !/^\s*\(/.test(line)) return 0;
  let d = 0, q = false;
  for (let k = 0; k < line.length; k++) {
    const c = line[k];
    if (c === "^" && !q) { k++; continue; }
    if (c === '"') q = !q;
    else if (!q) { if (c === "(") d++; else if (c === ")") d--; }
  }
  return d;
}

/** Splits a script into logical lines (a ( ... ) block is one) and finds its labels. Exported for tests. */
export function parseBatch(text) {
  const lines = [], labels = new Map();
  const phys = text.replace(/\r/g, "").split("\n");
  for (let i = 0; i < phys.length; i++) {
    let line = phys[i];
    const lm = /^\s*:([^:\s][^\s]*)/.exec(line);
    if (lm) { const name = U(lm[1]); if (!labels.has(name)) labels.set(name, lines.length); continue; }
    if (/^\s*::/.test(line)) continue;
    let depth = parenDelta(line, false);
    while (depth > 0 && i + 1 < phys.length) { i++; line += "\n" + phys[i]; depth += parenDelta(phys[i], true); }
    if (line.trim()) lines.push({ text: line, no: i + 1 });
  }
  return { lines, labels };
}

/** Splits at & && || | and line breaks that are outside quotes and blocks: [{ text, op }] (op is how it joins the one before). */
export function splitTop(s) {
  const out = []; let cur = "", q = false, depth = 0, op = "&", kw = null;
  const push = (nextOp) => { out.push({ text: cur, op }); cur = ""; op = nextOp; kw = null; };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "^" && !q) { cur += c + (s[i + 1] ?? ""); i++; continue; }
    if (kw === null && /\S/.test(c)) { const m = /^(\(|[A-Za-z]+)/.exec(s.slice(i)); kw = m ? m[1].toLowerCase() : ""; }
    if (c === '"') q = !q;
    if (!q) {
      if ((kw === "if" || kw === "for" || kw === "else" || kw === "(" || depth > 0)) { if (c === "(") depth++; else if (c === ")" && depth > 0) depth--; }
      if (depth === 0) {
        if (c === "\n") { push("&"); continue; }
        if (c === "&" && s[i - 1] !== ">") { if (s[i + 1] === "&") { i++; push("&&"); } else push("&"); continue; }
        if (c === "|") { if (s[i + 1] === "|") { i++; push("||"); } else push("|"); continue; }
      }
    }
    cur += c;
  }
  out.push({ text: cur, op });
  return out.filter((x) => x.text.trim() || x.op === "|");
}

/** The tokens of an expression for SET /A, evaluated against get/set. Exported for tests. */
export function evalArith(expr, get, set) {
  const toks = [];
  const re = /\s*(0x[0-9a-f]+|\d+|[A-Za-z_#$@][\w#$@]*|<<=|>>=|<<|>>|[+\-*\/%&|^]=|[-+*\/%&|^~!(),=])/gy;
  let m; re.lastIndex = 0;
  while (re.lastIndex < expr.length && (m = re.exec(expr))) toks.push(m[1]);
  if (re.lastIndex < expr.trimEnd().length) throw new Error("Missing operator.");
  let p = 0;
  const peek = () => toks[p], next = () => toks[p++];
  const num = (t) => (/^0x/i.test(t) ? parseInt(t, 16) : /^0\d/.test(t) ? parseInt(t, 8) : parseInt(t, 10)) | 0;
  const isId = (t) => t != null && /^[A-Za-z_#$@]/.test(t);
  const value = (name) => { const v = get(name); if (v == null || v === "") return 0; const n = /^\s*-?(0x[0-9a-f]+|\d+)\s*$/i.test(v) ? (/^\s*-/.test(v) ? -num(v.replace("-", "")) : num(v)) : 0; return n | 0; };
  const comma = () => { let v = assign(); while (peek() === ",") { next(); v = assign(); } return v; };
  const assign = () => {
    if (isId(peek()) && /^([+\-*\/%&|^]|<<|>>)?=$/.test(toks[p + 1] || "")) {
      const name = next(), op = next(); let rhs = assign();
      if (op !== "=") { const cur = value(name), o = op.slice(0, -1); rhs = bin(o, cur, rhs); }
      set(name, String(rhs | 0)); return rhs | 0;
    }
    return bitor();
  };
  const bin = (o, a, b) => {
    switch (o) {
      case "+": return (a + b) | 0; case "-": return (a - b) | 0; case "*": return Math.imul(a, b);
      case "/": if (!b) throw new Error("Divide by zero error."); return (a / b) | 0;
      case "%": if (!b) throw new Error("Divide by zero error."); return a % b;
      case "<<": return a << b; case ">>": return a >> b; case "&": return a & b; case "|": return a | b; case "^": return a ^ b;
    }
    return 0;
  };
  const level = (ops, sub) => () => { let v = sub(); while (ops.includes(peek())) { const o = next(); v = bin(o, v, sub()); } return v; };
  const unary = () => {
    const t = peek();
    if (t === "-") { next(); return (-unary()) | 0; } if (t === "+") { next(); return unary(); }
    if (t === "~") { next(); return ~unary(); } if (t === "!") { next(); return unary() ? 0 : 1; }
    return primary();
  };
  const primary = () => {
    const t = next();
    if (t === undefined) throw new Error("Missing operand.");
    if (t === "(") { const v = comma(); if (next() !== ")") throw new Error("Missing right parenthesis."); return v; }
    if (/^(0x[0-9a-f]+|\d+)$/i.test(t)) return num(t);
    if (isId(t)) return value(t);
    throw new Error("Invalid number. Numeric constants are either decimal (17), hexadecimal (0x11), or octal (021).");
  };
  const mul = level(["*", "/", "%"], unary), add = level(["+", "-"], mul), shift = level(["<<", ">>"], add);
  const band = level(["&"], shift), bxor = level(["^"], band), bitor = level(["|"], bxor);
  if (!toks.length) throw new Error("Missing operand.");
  const v = comma();
  if (p < toks.length) throw new Error("Missing operator.");
  return v;
}

const DEFAULT_ENV = { OS: "Windows_NT", USERNAME: "user", USERDOMAIN: "DEXNA", COMPUTERNAME: "DEXNA", USERPROFILE: "C:\\Users\\user", HOMEDRIVE: "C:", HOMEPATH: "\\Users\\user", SYSTEMROOT: "C:\\Windows", WINDIR: "C:\\Windows", TEMP: "C:\\Users\\user\\AppData\\Local\\Temp", TMP: "C:\\Users\\user\\AppData\\Local\\Temp", PATH: "C:\\Windows\\system32;C:\\Windows", PATHEXT: ".COM;.EXE;.BAT;.CMD", NUMBER_OF_PROCESSORS: "4", PROCESSOR_ARCHITECTURE: "AMD64", COMSPEC: "C:\\Windows\\system32\\cmd.exe", PROMPT: "$P$G" };
const TIME_CAP = 3000; // timeout and ping waits are shortened so a script never sits for minutes

export async function runBatch({ files, entry, io, args = [] }) {
  const fs = new Map(); // lower-cased path -> { path, text }
  const norm = (p) => p.replace(/\\/g, "/").replace(/^[A-Za-z]:/, "").replace(/^\.?\/+/, "").replace(/\/+$/, "");
  for (const [p, t] of Object.entries(files)) fs.set(norm(p).toLowerCase(), { path: norm(p), text: t });
  const dirs = new Set([""]);
  for (const { path } of fs.values()) { const parts = path.split("/"); for (let i = 1; i < parts.length; i++) dirs.add(parts.slice(0, i).join("/").toLowerCase()); }
  const entryDir = norm(entry).includes("/") ? norm(entry).replace(/\/[^/]*$/, "") : "";
  let cwd = entryDir;
  const resolve = (p) => { const s = p.replace(/\\/g, "/").replace(/^[A-Za-z]:/, ""); const parts = (s.startsWith("/") ? [] : cwd ? cwd.split("/") : []); for (const seg of s.split("/")) { if (seg === "..") parts.pop(); else if (seg && seg !== ".") parts.push(seg); } return parts.join("/"); };
  const getFile = (p) => fs.get(resolve(p).toLowerCase());
  const winPath = (rel) => "C:\\" + (rel ? rel.replace(/\//g, "\\") : "");
  const prompt = () => winPath(cwd) + ">";

  let vars = new Map(), echoOn = true, delayed = false, errorlevel = 0, steps = 0;
  const setStack = [];
  for (const [k, v] of Object.entries(DEFAULT_ENV)) vars.set(k, { name: k, value: v });
  const getVar = (n) => vars.get(U(n))?.value;
  const setVar = (n, v) => { if (v == null || v === "") vars.delete(U(n)); else vars.set(U(n), { name: n, value: v }); };
  const out = (t) => io.out(t), err = (t) => io.err(t);

  /* ---- %var% and !var! ---- */
  const modify = (name, mod) => {
    let v = getVar(name) ?? "";
    let m;
    if ((m = /^~(-?\d+)(?:,(-?\d+))?$/.exec(mod))) { let s = +m[1], n = m[2] == null ? null : +m[2]; if (s < 0) s = Math.max(0, v.length + s); v = n == null ? v.slice(s) : n < 0 ? v.slice(s, v.length + n) : v.slice(s, s + n); return v; }
    if ((m = /^(\*)?([^=]+)=(.*)$/.exec(mod))) { const from = m[2]; if (m[1]) { const i = v.toLowerCase().indexOf(from.toLowerCase()); return i < 0 ? v : m[3] + v.slice(i + from.length); } return v.replace(new RegExp(from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), () => m[3]); }
    return v;
  };
  const special = (n) => {
    switch (U(n)) {
      case "ERRORLEVEL": return String(errorlevel);
      case "RANDOM": return String(Math.floor(Math.random() * 32768));
      case "CD": return winPath(cwd);
      case "DATE": return new Date().toLocaleDateString("en-US", { weekday: "short", month: "2-digit", day: "2-digit", year: "numeric" }).replace(/,/g, "").replace(/(\w+) (\d+)\/(\d+)\/(\d+)/, "$1 $2/$3/$4");
      case "TIME": { const d = new Date(), p = (x, n = 2) => String(x).padStart(n, "0"); return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())},${p(Math.floor(d.getMilliseconds() / 10))}`; }
      case "CMDCMDLINE": return "cmd /c " + entry;
    }
    return undefined;
  };
  const lookup = (n, mod) => { const sp = special(n); if (sp !== undefined && getVar(n) === undefined) return sp; return mod ? modify(n, mod) : getVar(n); };
  const argExpand = (frame, mods, d) => {
    const i = +d, a = i === 0 ? frame.script : frame.args[i - 1];
    if (a == null) return "";
    let v = a; if (mods.includes("~") || mods) { v = v.replace(/^"(.*)"$/, "$1"); }
    const f = norm(v), full = winPath(resolve(v)), name = f.split("/").pop() || "", dot = name.lastIndexOf(".");
    const base = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : "";
    const letters = mods.replace("~", "");
    if (!letters) return v;
    let r = "";
    if (/f/.test(letters)) return full;
    if (/d/.test(letters)) r += "C:";
    if (/p/.test(letters)) { const dir = full.slice(2, full.lastIndexOf("\\") + 1); r += dir; }
    if (/n/.test(letters)) r += base;
    if (/x/.test(letters)) r += ext;
    if (/z/.test(letters)) r += String((getFile(v)?.text || "").length);
    return r;
  };
  const expandPct = (s, frame) => s.replace(/%(?:(%[A-Za-z](?![\w]))|(%)|(\*)|(~[a-zA-Z]*)?(\d)|([^%\n]+)%)/g, (all, forv, pp, star, mods, dig, body) => {
    if (forv) return "%" + forv;
    if (pp) return "%";
    if (star) return frame.args.join(" ");
    if (dig !== undefined) return argExpand(frame, mods || "", dig);
    if (body !== undefined) {
      const m = /^([^:]+)(?::(.*))?$/.exec(body);
      if (!m) return "";
      const v = lookup(m[1], m[2]);
      return v === undefined ? "" : v;
    }
    return all;
  });
  const expandBang = (s) => (delayed ? s.replace(/\^?!([^!\n]+)!/g, (all, body) => { if (all[0] === "^") return all.slice(1); const m = /^([^:]+)(?::(.*))?$/.exec(body); const v = m ? lookup(m[1], m[2]) : undefined; return v ?? ""; }) : s);

  /* ---- files ---- */
  const writeFile = (p, text, append) => { const r = resolve(p), k = r.toLowerCase(), old = fs.get(k); fs.set(k, { path: r, text: (append && old ? old.text : "") + text }); };
  const wildRe = (pat) => new RegExp("^" + pat.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$", "i");
  const listDir = (dir) => { const pre = dir ? dir.toLowerCase() + "/" : ""; const files = [], subs = new Set(); for (const [k, f] of fs) { if (!k.startsWith(pre)) continue; const rest = f.path.slice(pre.length); if (rest.includes("/")) subs.add(rest.split("/")[0]); else files.push(rest); } for (const d of dirs) if (d && d.startsWith(pre) && d.length > pre.length && !d.slice(pre.length).includes("/")) { const orig = [...fs.values()].map((f) => f.path.split("/")).find((a) => a.slice(0, d.split("/").length).join("/").toLowerCase() === d); subs.add(orig ? orig[d.split("/").length - 1] : d.slice(pre.length)); } return { files: files.sort((a, b) => a.localeCompare(b)), subs: [...subs].sort((a, b) => a.localeCompare(b)) }; };
  const matchFiles = (pat) => { const r = resolve(pat), i = r.lastIndexOf("/"), dir = i < 0 ? "" : r.slice(0, i), re = wildRe(i < 0 ? r : r.slice(i + 1)); return listDir(dir).files.map((f) => (dir ? dir + "/" : "") + f).filter((f) => re.test(f.slice(dir ? dir.length + 1 : 0))); };

  /* ---- command line pieces ---- */
  const takeToken = (s) => { s = s.trimStart(); if (s[0] === '"') { const e = s.indexOf('"', 1); return e < 0 ? [s, ""] : [s.slice(0, e + 1), s.slice(e + 1)]; } const m = /^\S+/.exec(s); return m ? [m[0], s.slice(m[0].length)] : ["", s]; };
  const unquote = (s) => s.replace(/^"(.*)"$/, "$1");
  const splitArgs = (s) => { const a = []; const re = /"[^"]*"|[^\s"]+(?:"[^"]*")?/g; let m; while ((m = re.exec(s))) a.push(m[0]); return a; };
  const parseRedirects = (text) => {
    const r = { out: null, err: null, errToOut: false, inp: null };
    let cmd = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === "^" && !q) { cmd += text[i + 1] ?? ""; i++; continue; }
      if (c === '"') { q = !q; cmd += c; continue; }
      if (!q && (c === ">" || c === "<")) {
        let handle = c === "<" ? 0 : 1;
        if (c === ">" && /\s[12]$/.test(" " + cmd) && /^[12]$/.test(cmd.slice(-1)) && (cmd.length === 1 || /\s/.test(cmd[cmd.length - 2]))) { handle = +cmd.slice(-1); cmd = cmd.slice(0, -1); }
        let append = false; if (c === ">" && text[i + 1] === ">") { append = true; i++; }
        if (c === ">" && text[i + 1] === "&") { i++; const d = text[i + 1]; i++; if (handle === 2 && d === "1") r.errToOut = true; else if (handle === 1 && d === "2") r.out = { redirectTo: "err" }; continue; }
        const rest = text.slice(i + 1), m = /^\s*("[^"]*"|[^\s<>&|]+)/.exec(rest);
        const target = m ? unquote(m[1]) : "";
        i += m ? m[0].length : 0;
        if (c === "<") r.inp = target; else if (handle === 2) r.err = { file: target, append }; else r.out = { file: target, append };
        continue;
      }
      cmd += c;
    }
    return { cmd, ...r };
  };

  /* ---- running ---- */
  const frames = [];
  const loadProgram = (text) => parseBatch(text);
  const programs = new Map();
  const programFor = (file) => { const k = file.text; if (!programs.has(file)) programs.set(file, loadProgram(k)); return programs.get(file); };

  async function runFrame(prog, startAt, frame) {
    frame.prog = prog;
    frames.push(frame);
    const mark = setStack.length;
    let pc = startAt;
    try {
      while (pc < prog.lines.length) {
        const ln = prog.lines[pc++];
        if (++steps % 3000 === 0) await sleep(0);
        try {
          let text = expandPct(ln.text, frame);
          if (echoOn && !/^\s*@/.test(text) && text.trim()) out(prompt() + text.trim() + "\n");
          await execSeq(text, {});
        } catch (e) {
          if (e instanceof Goto) {
            if (e.label === "EOF") throw new Return(errorlevel);
            if (!prog.labels.has(e.label)) { err(`The system cannot find the batch label specified - ${e.label.toLowerCase() === e.label ? e.label : e.label}\n`); throw new Quit(1); }
            pc = prog.labels.get(e.label);
          } else throw e;
        }
      }
    } catch (e) {
      if (e instanceof Return) { errorlevel = e.code ?? errorlevel; } else throw e;
    } finally {
      frames.pop();
      while (setStack.length > mark) { const s = setStack.pop(); vars = s.vars; delayed = s.delayed; }
    }
  }

  async function execSeq(text, opts) {
    const segs = splitTop(text);
    let i = 0, ran = true;
    while (i < segs.length) {
      const seg = segs[i];
      if (seg.op === "&&" && errorlevel !== 0) { i++; continue; }
      if (seg.op === "||" && errorlevel === 0) { i++; continue; }
      // a pipe chain: each stage's output feeds the next
      let j = i, stdin = opts.stdin;
      while (j + 1 < segs.length && segs[j + 1].op === "|") {
        const cap = []; await execCmd(segs[j].text, { ...opts, stdin, capture: cap }); stdin = cap.join(""); j++;
      }
      await execCmd(segs[j].text, { ...opts, stdin });
      i = j + 1;
    }
    return ran;
  }

  const outTarget = (opts, red) => {
    const sink = (t) => (opts.capture ? opts.capture.push(t) : out(t));
    let o = sink, e = err;
    const file = (r) => { let first = true; return (t) => { if (/^nul$/i.test(r.file)) return; writeFile(r.file, t, r.append || !first); first = false; }; };
    if (red.out && red.out.file != null) o = file(red.out);
    if (red.err && red.err.file != null) e = file(red.err);
    if (red.errToOut) e = o;
    if (red.out && red.out.redirectTo === "err") o = e;
    return { out: o, err: e };
  };

  async function execCmd(raw, opts) {
    let text = raw.trim().replace(/^@+\s*/, "");
    if (!text) return;
    if (text[0] === ":") return;
    if (text[0] === "(") { const e = matchParen(text, 0); const body = e < 0 ? text.slice(1) : text.slice(1, e); await execSeq(body, opts); const rest = e < 0 ? "" : text.slice(e + 1).trim(); if (rest && !/^else\b/i.test(rest)) await execSeq(rest, opts); return; }
    const kw0 = /^[A-Za-z]+/.exec(text)?.[0]?.toLowerCase();
    if (kw0 === "if" && /^if\b/i.test(text)) return doIf(text.slice(2), opts);
    if (kw0 === "for" && /^for\b/i.test(text)) return doFor(text.slice(3), opts);
    text = expandBang(text);
    const red = parseRedirects(text);
    const w = outTarget(opts, red);
    let stdin = opts.stdin;
    if (red.inp) { const f = getFile(red.inp); stdin = f ? f.text : (w.err(`The system cannot find the file specified.\n`), ""); }
    const cmd = red.cmd.trim();
    const m = /^([^\s\/\\"<>|=,;()]+|[^\s]*?)(?=[\s\/]|$)(.*)$/s.exec(cmd);
    let name = (m ? m[1] : cmd).toLowerCase(), rest = m ? m[2] : "";
    // echo. echo: echo( print the rest of the line after that one character
    if (/^echo[.:(]/i.test(cmd)) { w.out(cmd.slice(5) + "\n"); return; }
    const fn = COMMANDS[name];
    if (fn) { try { await fn(rest, { ...opts, stdin, w, raw: cmd }); } catch (e) { if (e instanceof Goto || e instanceof Return || e instanceof Quit) throw e; w.err(String(e.message || e) + "\n"); errorlevel = 1; } return; }
    // a batch file in the project
    const f = getFile(name) || getFile(name + ".bat") || getFile(name + ".cmd");
    if (f) return callFile(f, splitArgs(rest.trim()));
    w.err(`'${cmd.split(/\s/)[0]}' is not recognized as an internal or external command,\noperable program or batch file.\n`);
    errorlevel = 9009;
  }

  async function callFile(f, args) {
    const prog = programFor(f);
    await runFrame(prog, 0, { args, script: f.path.split("/").pop() ? winPath(f.path) : f.path });
  }

  /* ---- if ---- */
  const isNum = (s) => /^-?(\d+|0x[0-9a-f]+)$/i.test(s.trim());
  const toNum = (s) => (/^-?0x/i.test(s) ? parseInt(s, 16) : parseInt(s, 10));
  async function doIf(rest, opts) {
    let s = rest.trim(), neg = false, ci = false;
    for (;;) { if (/^\/i\b/i.test(s)) { ci = true; s = s.slice(2).trim(); } else if (/^not\b/i.test(s)) { neg = !neg; s = s.slice(3).trim(); } else break; }
    let cond, body, mm;
    if ((mm = /^exist\s+/i.exec(s))) { const [tok, r] = takeToken(expandBang(s.slice(mm[0].length))); const p = unquote(tok); cond = !!(getFile(p) || dirs.has(resolve(p).toLowerCase()) || (/[*?]/.test(p) && matchFiles(p).length)); body = r; }
    else if ((mm = /^defined\s+/i.exec(s))) { const [tok, r] = takeToken(s.slice(mm[0].length)); cond = vars.has(U(unquote(tok))); body = r; }
    else if ((mm = /^errorlevel\s+/i.exec(s))) { const [tok, r] = takeToken(s.slice(mm[0].length)); cond = errorlevel >= (parseInt(tok, 10) || 0); body = r; }
    else if ((mm = /^cmdextversion\s+/i.exec(s))) { const [, r] = takeToken(s.slice(mm[0].length)); cond = true; body = r; }
    else {
      s = expandBang(s);
      let a, b, op = "==", r;
      const wm = /^("[^"]*"|\S+?)\s+(EQU|NEQ|LSS|LEQ|GTR|GEQ)\s+("[^"]*"|\S+)/i.exec(s);
      if (wm) { a = wm[1]; op = U(wm[2]); b = wm[3]; r = s.slice(wm[0].length); }
      else {
        let q = false, idx = -1;
        for (let i = 0; i < s.length - 1; i++) { if (s[i] === '"') q = !q; else if (!q && s[i] === "=" && s[i + 1] === "=") { idx = i; break; } }
        if (idx < 0) throw new Error("The syntax of the command is incorrect.");
        a = s.slice(0, idx).trim(); const [tok, rr] = takeToken(s.slice(idx + 2)); b = tok; r = rr;
      }
      const A = ci ? a.toLowerCase() : a, B = ci ? b.toLowerCase() : b;
      const numeric = isNum(a) && isNum(b), x = numeric ? toNum(a) : A, y = numeric ? toNum(b) : B;
      cond = op === "==" || op === "EQU" ? x === y : op === "NEQ" ? x !== y : op === "LSS" ? x < y : op === "LEQ" ? x <= y : op === "GTR" ? x > y : x >= y;
      body = r;
    }
    if (neg) cond = !cond;
    body = body.trim();
    let thenPart = body, elsePart = null;
    if (body[0] === "(") {
      const e = matchParen(body, 0);
      thenPart = e < 0 ? body.slice(1) : body.slice(1, e);
      const after = e < 0 ? "" : body.slice(e + 1).trim();
      const em = /^else\b\s*/i.exec(after);
      if (em) elsePart = after.slice(em[0].length);
      else if (after) { if (cond) { await execSeq(thenPart, opts); return execSeq(after, opts); } return execSeq(after, opts); }
    }
    const run = (p) => { p = p.trim(); if (p[0] === "(") { const e = matchParen(p, 0); const inner = e < 0 ? p.slice(1) : p.slice(1, e); const tail = e < 0 ? "" : p.slice(e + 1).trim(); return execSeq(inner, opts).then(() => (tail ? execSeq(tail, opts) : null)); } return execSeq(p, opts); };
    if (cond) await execSeq(thenPart, opts);
    else if (elsePart != null) await run(elsePart);
  }

  /* ---- for ---- */
  const forSub = (text, vals) => text.replace(/%%(~[a-zA-Z]*)?([A-Za-z])/g, (all, mods, v) => {
    if (!(v in vals)) return all;
    let x = vals[v];
    if (mods) { const letters = mods.slice(1); const unq = x.replace(/^"(.*)"$/, "$1"); const f = norm(unq), name = f.split("/").pop(), dot = name.lastIndexOf("."); if (!letters) return unq; let r = ""; if (/f/.test(letters)) return winPath(resolve(unq)); if (/d/.test(letters)) r += "C:"; if (/p/.test(letters)) r += "\\" + (f.includes("/") ? f.slice(0, f.lastIndexOf("/")).replace(/\//g, "\\") + "\\" : ""); if (/n/.test(letters)) r += dot > 0 ? name.slice(0, dot) : name; if (/x/.test(letters)) r += dot > 0 ? name.slice(dot) : ""; return r; }
    return x;
  });
  const parseTokens = (spec) => { const out = []; let star = false; for (const part of spec.split(",")) { if (part === "*") { star = true; continue; } const m = /^(\d+)(?:-(\d+))?(\*)?$/.exec(part.trim()); if (!m) continue; const a = +m[1], b = m[2] ? +m[2] : a; for (let i = a; i <= b; i++) out.push(i); if (m[3]) star = true; } return { list: out.length || star ? out : [1], star }; };
  async function doFor(rest, opts) {
    let s = rest.trim(), mode = "", fopts = "";
    const mm = /^\/([lfdr])\b\s*/i.exec(s);
    if (mm) { mode = mm[1].toLowerCase(); s = s.slice(mm[0].length); }
    if (mode === "r" && !/^%%/.test(s)) { const [, r] = takeToken(s); s = r.trim(); }
    if (mode === "f" && !/^%%/.test(s)) { const [tok, r] = takeToken(s); fopts = unquote(tok); s = r.trim(); }
    const vm = /^%%([A-Za-z])\s+in\s*\(/i.exec(s);
    if (!vm) throw new Error("The syntax of the command is incorrect.");
    const open = vm[0].length - 1, close = matchParen(s, open);
    if (close < 0) throw new Error("The syntax of the command is incorrect.");
    const setText = s.slice(open + 1, close), dm = /^\s*do\b\s*/i.exec(s.slice(close + 1));
    if (!dm) throw new Error("The syntax of the command is incorrect.");
    let body = s.slice(close + 1 + dm[0].length).trim();
    if (body[0] === "(") { const e = matchParen(body, 0); body = body.slice(1, e < 0 ? undefined : e); }
    const v = vm[1];
    const iter = async (vals) => { await execSeq(forSub(body, vals), opts); };
    if (mode === "l") {
      const [a, st, b] = expandBang(setText).split(",").map((x) => parseInt(x.trim(), 10));
      if (!st) throw new Error("The syntax of the command is incorrect.");
      for (let i = a; st > 0 ? i <= b : i >= b; i += st) await iter({ [v]: String(i) });
      return;
    }
    if (mode === "f") {
      const o = { eol: null, skip: 0, delims: " \t", tokens: "1", usebackq: false };
      for (const m of fopts.matchAll(/(eol|skip|delims|tokens|usebackq)(?:=((?:[^ ]| (?=[^a-z]*$))*?))?(?= (?:eol|skip|delims|tokens|usebackq)\b|$)/gi)) { const k = m[1].toLowerCase(); if (k === "usebackq") o.usebackq = true; else if (k === "delims") o.delims = m[2] ?? ""; else if (k === "skip") o.skip = +m[2] || 0; else if (k === "eol") o.eol = m[2]?.[0] ?? null; else o.tokens = m[2] ?? "1"; }
      const src = expandBang(setText).trim();
      let lines = [];
      const lit = (t) => lines.push(...t.replace(/\r/g, "").split("\n"));
      const files2 = [];
      if ((src[0] === '"' && !o.usebackq) || (src[0] === "'" && !o.usebackq === false) ) lit(unquote(src));
      else if (src[0] === "'" || (o.usebackq && src[0] === "`")) { const cap = []; await execSeq(src.slice(1, -1), { capture: cap }); lit(cap.join("")); }
      else if (o.usebackq && src[0] === '"') files2.push(unquote(src));
      else files2.push(...splitArgs(src).map(unquote));
      for (const f of files2) { const file = getFile(f); if (!file) { err(`The system cannot find the file ${f}.\n`); continue; } lit(file.text); }
      if (lines.length && lines[lines.length - 1] === "" && lines.length > 1) lines.pop();
      const { list, star } = parseTokens(o.tokens), delimRe = o.delims ? new RegExp("[" + o.delims.replace(/[\]\\^-]/g, "\\$&") + "]+") : null;
      lines = lines.slice(o.skip);
      for (const line of lines) {
        if (!line.trim() && o.delims.includes(" ")) continue;
        if (o.eol && line.trimStart().startsWith(o.eol)) continue;
        const parts = delimRe ? line.replace(new RegExp("^[" + o.delims.replace(/[\]\\^-]/g, "\\$&") + "]+"), "").split(delimRe) : [line];
        const vals = {}; let ch = v.charCodeAt(0);
        list.forEach((t, i) => { vals[String.fromCharCode(ch + i)] = parts[t - 1] ?? ""; });
        if (star) { const lastTok = list.length ? Math.max(...list) : 0; const restTxt = restAfter(line, list.length ? lastTok : 0, delimRe, o.delims); vals[String.fromCharCode(ch + list.length)] = restTxt; }
        if (!(list.length ? parts[list[0] - 1] ?? "" : line.trim())) continue;
        await iter(vals);
      }
      return;
    }
    // plain, /D and /R: words, and wildcards against the project's files
    const items = [];
    for (const w of expandBang(setText).split(/[\s,;]+/).filter(Boolean)) {
      const t = unquote(w);
      if (/[*?]/.test(t)) { const hits = mode === "d" ? listDir(resolve(t.replace(/[*?].*$/, "").replace(/[^/\\]*$/, ""))).subs.filter((d) => wildRe(t.split(/[\\/]/).pop()).test(d)) : matchFiles(t).map((f) => f.split("/").pop()); items.push(...hits); }
      else items.push(t);
    }
    for (const it of items) await iter({ [v]: it });
  }
  const restAfter = (line, n, delimRe, delims) => { let rest = line.replace(new RegExp("^[" + (delims || " ").replace(/[\]\\^-]/g, "\\$&") + "]+"), ""); for (let i = 0; i < n; i++) { const m = delimRe ? delimRe.exec(rest) : null; if (!m) return ""; rest = rest.slice(m.index + m[0].length); } return rest; };

  /* ---- commands ---- */
  const done = (n = 0) => { errorlevel = n; };
  const readInput = async (p) => { const v = await io.input(p); return v; };
  const COMMANDS = {
    rem: async () => {},
    echo: async (rest, { w }) => {
      const t = rest.replace(/^ /, "");
      if (!rest.trim()) return w.out(`ECHO is ${echoOn ? "on" : "off"}.\n`);
      if (/^\s*(on|off)\s*$/i.test(rest)) { echoOn = /on/i.test(rest); return; }
      w.out(t + "\n");
    },
    set: async (rest, { w }) => {
      let s = rest.replace(/^\s+/, "");
      if (/^\/a\b/i.test(s)) {
        let expr = s.slice(2).trim(); if (/^".*"$/.test(expr)) expr = expr.slice(1, -1);
        try { const last = evalArith(expr, getVar, (n, v) => setVar(n, v)); done(0); if (opts0.interactive) w.out(last + "\n"); } catch (e) { w.err(e.message + "\n"); done(1073750993); }
        return;
      }
      if (/^\/p\b/i.test(s)) {
        s = s.slice(2).trim(); const eq = s.indexOf("="); if (eq < 0) throw new Error("The syntax of the command is incorrect.");
        const name = s.slice(0, eq).trim(), p = unquote(s.slice(eq + 1));
        const v = await readInput(p); if (v == null) { done(1); return; } setVar(name, v); done(0); return;
      }
      if (!s) { for (const k of [...vars.keys()].sort()) w.out(`${vars.get(k).name}=${vars.get(k).value}\n`); return; }
      if (s[0] === '"') { const e = s.lastIndexOf('"'); s = s.slice(1, e > 0 ? e : undefined); }
      const eq = s.indexOf("=");
      if (eq < 0) { const hit = [...vars.keys()].filter((k) => k.startsWith(U(s))).sort(); if (!hit.length) { w.err(`Environment variable ${s} not defined\n`); return done(1); } for (const k of hit) w.out(`${vars.get(k).name}=${vars.get(k).value}\n`); return; }
      setVar(s.slice(0, eq).trim(), s.slice(eq + 1)); done(0);
    },
    setlocal: async (rest) => { setStack.push({ vars: new Map(vars), delayed }); if (/enabledelayedexpansion/i.test(rest)) delayed = true; else if (/disabledelayedexpansion/i.test(rest)) delayed = false; },
    endlocal: async () => { const s = setStack.pop(); if (s) { vars = s.vars; delayed = s.delayed; } },
    goto: async (rest) => { const l = U(unquote(rest.trim().split(/\s/)[0] || "")).replace(/^:/, ""); if (!l) throw new Error("No batch label specified to GOTO command."); throw new Goto(l); },
    call: async (rest, { w, stdin }) => {
      const r = rest.trim();
      if (r[0] === ":") {
        const [first, tail] = takeToken(r), label = U(first.slice(1)), frame = frames[frames.length - 1], prog = frame.prog;
        const dest = frame.prog.labels.get(label);
        if (dest == null) { w.err(`The system cannot find the batch label specified - ${first.slice(1)}\n`); return done(1); }
        await runFrame(prog, dest, { args: splitArgs(expandPct(tail, frame)), script: frame.script, prog });
        return;
      }
      const [first, tail] = takeToken(r), f = getFile(unquote(first)) || getFile(unquote(first) + ".bat") || getFile(unquote(first) + ".cmd");
      if (f) { const pr = programFor(f); await runFrame(pr, 0, { args: splitArgs(tail.trim()), script: winPath(f.path), prog: pr }); return; }
      // call set x=%%y%% and the like: one more round of expansion
      await execSeq(expandPct(r, frames[frames.length - 1]), { stdin });
    },
    exit: async (rest) => { const m = /^\s*(\/b)?\s*(-?\d+)?/i.exec(rest); const code = m?.[2] != null ? +m[2] : errorlevel; if (m?.[1]) throw new Return(code); throw new Quit(code); },
    shift: async () => { const f = frames[frames.length - 1]; f.args.shift(); },
    pause: async (_, { w }) => { w.out("Press any key to continue . . . "); await readInput(""); w.out("\n"); },
    cls: async (_, { w }) => { w.out("\x1b[2J\x1b[3J\x1b[H"); },
    title: async () => {}, color: async () => {}, mode: async () => {}, chcp: async (_, { w }) => w.out("Active code page: 437\n"), prompt: async () => {}, assoc: async () => {}, path: async (r, { w }) => { if (r.trim()) setVar("PATH", r.trim().replace(/^=/, "")); else w.out("PATH=" + getVar("PATH") + "\n"); },
    ver: async (_, { w }) => w.out("\nMicrosoft Windows [Version 10.0.19045.3693]\n"),
    hostname: async (_, { w }) => w.out("DEXNA\n"), whoami: async (_, { w }) => w.out("dexna\\user\n"),
    date: async (r, { w }) => { w.out(special("DATE") + "\n"); }, time: async (r, { w }) => { w.out(special("TIME").slice(0, 5) + "\n"); },
    start: async (rest, o) => { let r = rest.trim(); if (r[0] === '"') r = takeToken(r)[1].trim(); r = r.replace(/^\/\w+\s+/g, ""); await execSeq(r, o); },
    cd: async (rest, { w }) => { const p = unquote(rest.trim().replace(/^\/d\s+/i, "")); if (!p) return w.out(winPath(cwd) + "\n"); const r = resolve(p); if (r && !dirs.has(r.toLowerCase())) { w.err("The system cannot find the path specified.\n"); return done(1); } cwd = r; done(0); },
    pushd: async (rest, { w }) => { (pushed ||= []).push(cwd); await COMMANDS.cd(rest, { w }); },
    popd: async () => { if (pushed?.length) cwd = pushed.pop(); },
    md: async (rest) => { const r = resolve(unquote(rest.trim())); if (r) { const parts = r.split("/"); for (let i = 1; i <= parts.length; i++) dirs.add(parts.slice(0, i).join("/").toLowerCase()); } },
    rd: async (rest) => { const r = resolve(unquote(rest.replace(/\/[sq]\b/gi, "").trim())); dirs.delete(r.toLowerCase()); for (const k of [...fs.keys()]) if (k.startsWith(r.toLowerCase() + "/")) fs.delete(k); },
    del: async (rest, { w }) => { const pats = splitArgs(rest.replace(/\/[a-z]\b/gi, "")).map(unquote); let n = 0; for (const p of pats) { const hits = /[*?]/.test(p) ? matchFiles(p) : getFile(p) ? [resolve(p)] : []; for (const h of hits) { fs.delete(h.toLowerCase()); n++; } if (!hits.length && !/[*?]/.test(p)) w.err(`Could Not Find ${winPath(resolve(p))}\n`); } },
    type: async (rest, { w, stdin }) => { for (const p of splitArgs(rest).map(unquote)) { const f = getFile(p); if (!f) { w.err("The system cannot find the file specified.\n"); done(1); continue; } w.out(f.text.replace(/\r?\n/g, "\n") + (f.text.endsWith("\n") ? "" : "")); } },
    copy: async (rest, { w }) => { const a = splitArgs(rest.replace(/\/[a-z]\b/gi, "")).map(unquote); if (a.length < 2) throw new Error("The syntax of the command is incorrect."); const f = getFile(a[0]); if (!f) { w.err("The system cannot find the file specified.\n"); return done(1); } let dst = a[1]; if (dirs.has(resolve(dst).toLowerCase())) dst = resolve(dst) + "/" + f.path.split("/").pop(); writeFile(dst, f.text); w.out("        1 file(s) copied.\n"); },
    ren: async (rest, { w }) => { const a = splitArgs(rest).map(unquote); const f = getFile(a[0]); if (!f) { w.err("The system cannot find the file specified.\n"); return done(1); } fs.delete(resolve(a[0]).toLowerCase()); const dir = resolve(a[0]).replace(/[^/]*$/, ""); writeFile(dir + a[1], f.text); },
    move: async (rest, { w }) => { const a = splitArgs(rest).map(unquote); const f = getFile(a[0]); if (!f) { w.err("The system cannot find the file specified.\n"); return done(1); } fs.delete(resolve(a[0]).toLowerCase()); let dst = a[1]; if (dirs.has(resolve(dst).toLowerCase())) dst = resolve(dst) + "/" + f.path.split("/").pop(); writeFile(dst, f.text); w.out("        1 file(s) moved.\n"); },
    dir: async (rest, { w }) => {
      const bare = /\/b/i.test(rest), pat = splitArgs(rest.replace(/\/[a-z](?::\w+)?\b/gi, "")).map(unquote)[0];
      let list;
      if (pat && /[*?]/.test(pat)) { list = { files: matchFiles(pat).map((f) => f.split("/").pop()), subs: [] }; } else list = listDir(pat ? resolve(pat) : cwd);
      if (bare) { for (const d of list.subs) w.out(d + "\n"); for (const f of list.files) w.out(f + "\n"); return; }
      w.out(` Volume in drive C is DEXNA\n Directory of ${winPath(cwd)}\n\n`);
      for (const d of list.subs) w.out(`01/01/2025  12:00 PM    <DIR>          ${d}\n`);
      let bytes = 0; for (const f of list.files) { const sz = (fs.get((cwd ? cwd + "/" : "").toLowerCase() + f.toLowerCase())?.text.length) || 0; bytes += sz; w.out(`01/01/2025  12:00 PM ${String(sz).padStart(14)} ${f}\n`); }
      w.out(`${String(list.files.length).padStart(15)} File(s) ${String(bytes).padStart(14)} bytes\n${String(list.subs.length).padStart(15)} Dir(s)\n`);
      if (!list.files.length && !list.subs.length && pat) { w.err("File Not Found\n"); done(1); }
    },
    timeout: async (rest, { w }) => { const m = /\/t\s+(-?\d+)/i.exec(rest) || /^\s*(-?\d+)/.exec(rest); const n = m ? +m[1] : 1; if (!/\/nobreak/i.test(rest) || true) w.out(`\nWaiting for ${n} seconds, press a key to continue ...\n`); await sleep(Math.min(Math.max(n, 0) * 1000, TIME_CAP)); },
    ping: async (rest, { w }) => { const n = +(/-n\s+(\d+)/i.exec(rest)?.[1] || 4), host = splitArgs(rest.replace(/-\w\s+\d+/g, "")).pop() || "127.0.0.1"; w.out(`\nPinging ${host} with 32 bytes of data:\n`); for (let i = 0; i < Math.min(n, 4); i++) { w.out(`Reply from ${host}: bytes=32 time<1ms TTL=128\n`); await sleep(Math.min(1000, TIME_CAP / 4)); } },
    choice: async (rest, { w }) => {
      const keys = (/\/c\s+(\S+)/i.exec(rest)?.[1] || "YN").toUpperCase(), msg = /\/m\s+("[^"]*"|\S+)/i.exec(rest)?.[1];
      const label = `${msg ? unquote(msg) : ""}[${keys.split("").join(",")}]?`;
      for (;;) { const v = await readInput(label); if (v == null) return done(255); const i = keys.indexOf(v.trim().slice(0, 1).toUpperCase()); if (i >= 0) return done(i + 1); }
    },
    find: async (rest, o) => findLike(rest, o, true), findstr: async (rest, o) => findLike(rest, o, false),
    sort: async (rest, { w, stdin }) => { const rev = /\/r/i.test(rest); const file = splitArgs(rest.replace(/\/\w+/g, "")).map(unquote)[0]; const t = file ? getFile(file)?.text ?? "" : stdin ?? ""; const l = t.replace(/\r/g, "").split("\n").filter((x, i, a) => x || i < a.length - 1).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" })); if (rev) l.reverse(); w.out(l.join("\n") + (l.length ? "\n" : "")); },
    more: async (rest, { w, stdin }) => { const file = splitArgs(rest.replace(/\/\w+/g, "")).map(unquote)[0]; w.out(file ? getFile(file)?.text ?? "" : stdin ?? ""); },
    clip: async () => {}, tasklist: async (_, { w }) => w.out("Image Name                     PID Session Name\n========================= ====== ============\ncmd.exe                     1234 Console\n"),
    where: async (rest, { w }) => { const a = splitArgs(rest)[0]; const f = a && (getFile(a)); if (f) w.out(winPath(f.path) + "\n"); else done(1); },
    help: async (_, { w }) => w.out("Commands: ECHO SET IF FOR GOTO CALL EXIT SHIFT SETLOCAL ENDLOCAL PAUSE CHOICE TIMEOUT TYPE COPY DEL REN MOVE DIR CD MD RD FIND FINDSTR SORT MORE CLS TITLE COLOR VER\n"),
  };
  let pushed = null;
  const opts0 = { interactive: false };
  function findLike(rest, { w, stdin }, isFind) {
    const flags = { i: false, v: false, n: false, c: false, r: false, b: false, x: false };
    const lits = []; const words = [];
    const toks = splitArgs(rest);
    for (let t of toks) {
      let m;
      if ((m = /^\/c:(.*)$/i.exec(t))) { lits.push(unquote(m[1])); continue; }
      if ((m = /^\/([a-z])$/i.exec(t))) { const k = m[1].toLowerCase(); if (k in flags) flags[k] = true; continue; }
      words.push(t);
    }
    let pats = [], files2 = [];
    if (isFind) { pats = [unquote(words[0] || "")]; files2 = words.slice(1).map(unquote); }
    else if (lits.length) { pats = lits; files2 = words.map(unquote); }
    else { pats = unquote(words[0] || "").split(/\s+/); files2 = words.slice(1).map(unquote); }
    const re = pats.map((p) => new RegExp(isFind || !flags.r ? p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : p, flags.i ? "i" : ""));
    const run = (text, label) => {
      let count = 0; const lines = text.replace(/\r/g, "").split("\n"); if (lines.length && lines[lines.length - 1] === "") lines.pop();
      if (isFind && label) w.out(`\n---------- ${label.toUpperCase()}\n`);
      lines.forEach((l, i) => { let hit = re.some((r) => r.test(l)); if (flags.v) hit = !hit; if (hit) { count++; if (!flags.c) w.out((flags.n ? `[${i + 1}]`.replace(/^\[(\d+)\]$/, isFind ? "[$1]" : "$1:") : "") + l + "\n"); } });
      if (flags.c) w.out(label && isFind ? `${count}\n` : `${count}\n`);
      return count;
    };
    let total = 0;
    if (files2.length) for (const f of files2) { const file = getFile(f); if (!file) { w.err(`${isFind ? "File not found - " + f.toUpperCase() : "FINDSTR: Cannot open " + f}\n`); done(2); continue; } total += run(file.text, f); }
    else total = run(stdin ?? "", null);
    done(total ? 0 : 1);
  }

  /* ---- go ---- */
  const main = getFile(entry) || { path: norm(entry), text: files[entry] ?? "" };
  const prog = programFor(main);
  const frame = { args: args.slice(), script: winPath(main.path), prog };
  try {
    await runFrame(prog, 0, frame);
  } catch (e) {
    if (e instanceof Quit) errorlevel = e.code;
    else if (e instanceof Return) errorlevel = e.code;
    else throw e;
  }
  return errorlevel;
}
