// Dexna runner worker: runs JavaScript, TypeScript (pre-compiled), Lua, SQL, Batch, PowerShell, Scheme, Forth, Prolog, AWK, Tcl, bc, Befunge and Brainfuck.
// One fresh worker per run; the main thread terminates it to stop a program.
import { runBatch, runBrainfuck } from "./interp.js";
import { runPowerShell } from "./powershell.js";
import { runScheme } from "./scheme.js";
import { runForth } from "./forth.js";
import { runProlog } from "./prolog.js";
import { runAwk } from "./awk.js";
import { runTcl } from "./tcl.js";
import { runBc } from "./bc.js";
import { runBefunge } from "./befunge.js";
import { runJq } from "./jq.js";
import { runWat } from "./wat.js";
import { runMips } from "./mips.js";
import { runRiscv } from "./riscv.js";
import { runBasic } from "./basic.js";
const post = (type, data = {}) => self.postMessage({ type, ...data });
const out = (text) => post("stdout", { text });
const err = (text) => post("stderr", { text });

let inputResolve = null;
self.onmessage = (e) => {
  const m = e.data;
  if (m.cmd === "input-reply" && inputResolve) { const r = inputResolve; inputResolve = null; r(m.value); }
  else if (m.cmd === "run") run(m).catch((ex) => { err(String(ex && ex.stack || ex) + "\n"); post("done", { ok: false, time: 0 }); });
};
function readInput(prompt) {
  return new Promise((resolve) => { inputResolve = resolve; post("input-request", { prompt: prompt || "" }); });
}
// prompt() has to pause the program until you answer, like on a web page. A worker can only do that
// with shared memory, which needs Full mode (cross-origin isolation): the page writes the answer there.
let SAB = null;
function readInputSync(prompt) {
  if (!SAB) throw new Error('prompt() needs Full mode (see the status bar). In Limited mode use: const answer = await input("Question? ")');
  const ctrl = new Int32Array(SAB.ctrl), data = new Uint8Array(SAB.data);
  Atomics.store(ctrl, 0, 0);
  post("input-request", { prompt: prompt || "", sync: true });
  Atomics.wait(ctrl, 0, 0);
  if (ctrl[0] === 2) return null; // the input was cancelled
  return new TextDecoder().decode(data.slice(0, ctrl[1]));
}

/* ------------------------------------------------------------------ */
/* console / inspect                                                   */
/* ------------------------------------------------------------------ */
function inspect(v, depth = 2, seen = new Set(), top = true, indent = 0) {
  const t = typeof v;
  if (v === null) return "null";
  if (v === undefined) return "undefined";
  if (t === "string") return top ? v : "'" + v.replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\n/g, "\\n") + "'";
  if (t === "number" || t === "boolean") return Object.is(v, -0) ? "-0" : String(v);
  if (t === "bigint") return v + "n";
  if (t === "symbol") return v.toString();
  if (t === "function") {
    const cls = /^class\b/.test(Function.prototype.toString.call(v));
    return `[${cls ? "class" : "Function"}${v.name ? (cls ? " " : ": ") + v.name : cls ? "" : " (anonymous)"}]`;
  }
  if (seen.has(v)) return "[Circular]";
  if (v instanceof Error) return v.stack || `${v.name}: ${v.message}`;
  if (v instanceof Date) return isNaN(v) ? "Invalid Date" : v.toISOString();
  if (v instanceof RegExp) return String(v);
  if (v instanceof Promise) return "Promise { <pending> }";
  const name = v.constructor && v.constructor.name;
  const isArr = Array.isArray(v);
  const isMap = v instanceof Map, isSet = v instanceof Set;
  if (depth < 0) return isArr ? "[Array]" : `[${name || "Object"}]`;
  seen.add(v);
  const sub = (x) => inspect(x, depth - 1, seen, false, indent + 2);
  let items = [], open = "{", close = "}", prefix = "";
  if (isArr) {
    open = "["; close = "]";
    let holes = 0;
    for (let i = 0; i < Math.min(v.length, 100); i++) { if (!(i in v)) { holes++; continue; } if (holes) { items.push(`<${holes} empty item${holes > 1 ? "s" : ""}>`); holes = 0; } items.push(sub(v[i])); }
    if (v.length > 100) items.push(`... ${v.length - 100} more items`);
    for (const k of Object.keys(v)) if (!/^\d+$/.test(k)) items.push(`${k}: ${sub(v[k])}`);
  } else if (isMap) {
    prefix = `Map(${v.size}) `; for (const [k, x] of v) items.push(`${sub(k)} => ${sub(x)}`);
  } else if (isSet) {
    prefix = `Set(${v.size}) `; for (const x of v) items.push(sub(x));
  } else {
    if (name && name !== "Object") prefix = name + " ";
    else if (!name) prefix = "[Object: null prototype] ";
    for (const k of Reflect.ownKeys(v)) {
      const d = Object.getOwnPropertyDescriptor(v, k);
      if (!d.enumerable) continue;
      const key = typeof k === "symbol" ? `[${k.toString()}]` : /^[A-Za-z_$][\w$]*$/.test(k) ? k : `'${k}'`;
      items.push(`${key}: ${d.get ? (d.set ? "[Getter/Setter]" : "[Getter]") : sub(d.value)}`);
    }
  }
  seen.delete(v);
  if (!items.length) return prefix + open + close;
  const one = `${prefix}${open} ${items.join(", ")} ${close}`;
  if (one.length + indent <= 72 && !one.includes("\n")) return one;
  const pad = " ".repeat(indent + 2);
  return `${prefix}${open}\n${pad}${items.join(",\n" + pad)}\n${" ".repeat(indent)}${close}`;
}

function format(args) {
  if (typeof args[0] === "string" && /%[sdifjoOc%]/.test(args[0]) && args.length > 1) {
    let i = 1;
    const first = args[0].replace(/%([sdifjoOc%])/g, (m, c) => {
      if (c === "%") return "%";
      if (i >= args.length) return m;
      const a = args[i++];
      switch (c) {
        case "s": return typeof a === "string" ? a : inspect(a, 0, new Set(), false);
        case "d": case "i": return typeof a === "bigint" ? a + "n" : String(c === "i" ? parseInt(a) : Number(a));
        case "f": return String(parseFloat(a));
        case "j": try { return JSON.stringify(a); } catch { return "[Circular]"; }
        case "c": return "";
        default: return inspect(a, 4, new Set(), false);
      }
    });
    return [first, ...args.slice(i).map((a) => inspect(a))].join(" ");
  }
  return args.map((a) => inspect(a)).join(" ");
}

function table(data) {
  if (data === null || typeof data !== "object") return inspect(data);
  const rows = Array.isArray(data) ? data.map((v, i) => [String(i), v]) : Object.entries(data);
  const cols = [];
  let hasValues = false;
  const cell = (v) => inspect(v, 0, new Set(), false);
  const body = rows.map(([k, v]) => {
    const r = { "(index)": k };
    if (v !== null && typeof v === "object") for (const c of Object.keys(v)) { if (!cols.includes(c)) cols.push(c); r[c] = cell(v[c]); }
    else { hasValues = true; r.Values = cell(v); }
    return r;
  });
  const head = ["(index)", ...cols, ...(hasValues ? ["Values"] : [])];
  const w = head.map((h) => Math.max(h.length, ...body.map((r) => (r[h] ?? "").length)) + 2);
  const line = (l, m, r) => l + w.map((n) => "─".repeat(n)).join(m) + r;
  const row = (r) => "│" + head.map((h, i) => { const s = r[h] ?? ""; const left = Math.floor((w[i] - s.length) / 2); return " ".repeat(left) + s + " ".repeat(w[i] - s.length - left); }).join("│") + "│";
  return [line("┌", "┬", "┐"), row(Object.fromEntries(head.map((h) => [h, h]))), line("├", "┼", "┤"), ...body.map(row), line("└", "┴", "┘")].join("\n");
}

function makeConsole() {
  let groupIndent = "";
  const counts = new Map(), timers = new Map();
  const emit = (stream, text) => { const t = groupIndent ? text.split("\n").map((l) => groupIndent + l).join("\n") : text; (stream === "err" ? err : out)(t + "\n"); };
  return {
    log: (...a) => emit("out", format(a)), info: (...a) => emit("out", format(a)), debug: (...a) => emit("out", format(a)),
    warn: (...a) => emit("err", format(a)), error: (...a) => emit("err", format(a)),
    trace: (...a) => emit("err", "Trace: " + format(a) + "\n" + (new Error().stack || "").split("\n").slice(2).join("\n")),
    dir: (v) => emit("out", inspect(v, 4, new Set(), false)), table: (d) => emit("out", table(d)),
    assert: (c, ...a) => { if (!c) emit("err", "Assertion failed" + (a.length ? ": " + format(a) : "")); },
    group: (...a) => { if (a.length) emit("out", format(a)); groupIndent += "  "; }, groupEnd: () => { groupIndent = groupIndent.slice(2); },
    count: (l = "default") => { counts.set(l, (counts.get(l) || 0) + 1); emit("out", `${l}: ${counts.get(l)}`); },
    countReset: (l = "default") => counts.delete(l),
    time: (l = "default") => timers.set(l, performance.now()),
    timeEnd: (l = "default") => { if (timers.has(l)) { emit("out", `${l}: ${(performance.now() - timers.get(l)).toFixed(3)}ms`); timers.delete(l); } },
    timeLog: (l = "default") => { if (timers.has(l)) emit("out", `${l}: ${(performance.now() - timers.get(l)).toFixed(3)}ms`); },
  };
}

/* ------------------------------------------------------------------ */
/* JavaScript / TypeScript                                             */
/* ------------------------------------------------------------------ */
const normalize = (p) => { const out = []; for (const s of p.split("/")) { if (!s || s === ".") continue; if (s === "..") out.pop(); else out.push(s); } return out.join("/"); };
const dirOf = (p) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");

async function runJs(m) {
  const files = m.files; // path -> JavaScript source (TypeScript was compiled by the main thread)
  const urlToFile = new Map();
  const esmBase = new URL(m.libs.esm, self.location.href).href;
  const built = new Map();
  const SPEC = /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(["'])([^"'\n]+)\2/g;

  function find(from, spec) {
    const base = normalize((dirOf(from) ? dirOf(from) + "/" : "") + spec);
    const stem = base.replace(/\.(m?js|ts|coffee)$/, "");
    for (const c of [base, base + ".js", base + ".ts", base + ".mjs", base + ".coffee", stem + ".ts", stem + ".js", base + "/index.js", base + "/index.ts"]) if (c in files) return c;
    return null;
  }
  function build(path, stack) {
    if (built.has(path)) return built.get(path);
    if (stack.includes(path)) throw new Error(`Circular import: ${[...stack, path].join(" -> ")}. Dexna does not support circular imports between files yet.`);
    const code = files[path].replace(SPEC, (all, pre, q, spec) => {
      if (/^\.{1,2}\//.test(spec)) {
        const target = find(path, spec);
        if (!target) throw new Error(`Cannot find module '${spec}' imported from ${path}`);
        return `${pre}${q}${build(target, [...stack, path])}${q}`;
      }
      if (/^(https?:|data:|blob:)/.test(spec)) return all;
      if (spec.startsWith("node:")) throw new Error(`'${spec}' is a Node.js module and is not available in the browser.`);
      const bare = /^(@[^/]+\/[^/@]+|[^./@][^/@]*)(\/.*)?$/.exec(spec);
      if (!bare) throw new Error(`Cannot import '${spec}' from ${path}`);
      // npm package: load it from the CDN, pinned to the version chosen in the Packages view
      const version = m.npm && m.npm[bare[1]];
      return `${pre}${q}${esmBase}${bare[1]}${version ? "@" + version : ""}${bare[2] || ""}${q}`;
    });
    const url = URL.createObjectURL(new Blob([code + `\n//# sourceURL=${path}`], { type: "text/javascript" }));
    urlToFile.set(url, path);
    built.set(path, url);
    return url;
  }

  const cons = makeConsole();
  const timers = new Set();
  const realST = self.setTimeout.bind(self), realSI = self.setInterval.bind(self);
  self.setTimeout = (fn, ms, ...a) => { const id = realST((...x) => { timers.delete(id); try { typeof fn === "function" ? fn(...x) : 0; } catch (ex) { report(ex); } }, ms, ...a); timers.add(id); return id; };
  self.setInterval = (fn, ms, ...a) => { const id = realSI((...x) => { try { fn(...x); } catch (ex) { report(ex); } }, ms, ...a); timers.add(id); return id; };
  const clearT = self.clearTimeout.bind(self), clearI = self.clearInterval.bind(self);
  self.clearTimeout = (id) => { timers.delete(id); clearT(id); };
  self.clearInterval = (id) => { timers.delete(id); clearI(id); };
  self.console = Object.assign(Object.create(null), cons);
  self.input = async (prompt = "") => { out(String(prompt)); const v = await readInput(prompt); return v; };
  // the browser's dialogs, in the terminal
  self.prompt = (message = "", defaultValue = "") => {
    out(String(message) + (message && !/\s$/.test(String(message)) ? " " : ""));
    const v = readInputSync(String(message));
    return v === null ? null : v === "" && defaultValue !== "" ? String(defaultValue) : v;
  };
  self.alert = (message = "") => { out(String(message) + "\n"); };
  self.confirm = (message = "") => /^\s*(y|yes|ok|true)\s*$/i.test(self.prompt(String(message) + " (y/n)") || "");

  let ok = true;
  // file:line:col in compiled TypeScript -> the line and column in the .ts file
  const maps = m.maps || {};
  const remap = (file, line, col) => {
    const segs = maps[file] && maps[file][line - 1];
    if (!segs || !segs.length) return null;
    let best = segs[0];
    for (const s of segs) if (s[0] <= col - 1) best = s; else break;
    return `${file}:${best[1] + 1}:${best[2] + 1 + Math.max(0, col - 1 - best[0])}`;
  };
  const clean = (s) => {
    for (const [u, f] of urlToFile) s = s.split(u).join(f);
    for (const f of Object.keys(maps)) {
      const esc = f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      s = s.replace(new RegExp(`(^|[\\s(@/])(${esc}):(\\d+):(\\d+)`, "g"), (all, pre, file, l, c) => { const r = remap(file, +l, +c); return r ? pre + r : all; });
    }
    return s;
  };
  function report(ex) {
    ok = false;
    const text = ex instanceof Error ? ex.stack || `${ex.name}: ${ex.message}` : "Uncaught " + inspect(ex);
    err(clean(text) + "\n");
  }
  self.addEventListener("unhandledrejection", (e) => { e.preventDefault(); report(e.reason instanceof Error ? e.reason : new Error("Unhandled promise rejection: " + inspect(e.reason))); });
  self.addEventListener("error", (e) => { e.preventDefault(); report(e.error || new Error(e.message)); });

  const t0 = performance.now();
  try {
    const entryUrl = build(m.entry, []);
    await import(entryUrl);
  } catch (ex) {
    report(ex);
  }
  // keep the program alive while timers are pending, like an event loop
  await new Promise((r) => realST(r, 0));
  while (timers.size) await new Promise((r) => realST(r, 25));
  // let the browser report promises that failed with nobody handling them (it does so a moment later)
  await new Promise((r) => realST(r, 30));
  post("done", { ok, time: (performance.now() - t0) / 1000 });
}

/* ------------------------------------------------------------------ */
/* Lua (wasmoon: Lua 5.4 compiled to WebAssembly)                      */
/* ------------------------------------------------------------------ */
async function runLua(m) {
  const base = m.libs.wasmoon;
  const code = await (await fetch(base + "index.js")).text();
  const mod = { exports: {} };
  new Function("module", "exports", code).call(mod.exports, mod, mod.exports);
  const { LuaFactory } = mod.exports;
  const factory = new LuaFactory(base + "glue.wasm");
  for (const [p, c] of Object.entries(m.files)) if (p.endsWith(".lua")) await factory.mountFile("/project/" + p, c);
  const lua = await factory.createEngine();
  const t0 = performance.now();
  let ok = true;
  try {
    lua.global.set("__dx_write", (s) => out(String(s)));
    lua.global.set("__dx_err", (s) => err(String(s)));
    lua.global.set("__dx_read", () => readInput(""));
    lua.global.set("__dx_src", m.files[m.entry]);
    lua.global.set("__dx_name", m.entry);
    await lua.doString(`
      local write, ewrite, read = __dx_write, __dx_err, __dx_read
      package.path = "/project/?.lua;/project/?/init.lua"
      local function fmt(...)
        local t = {}
        for i = 1, select("#", ...) do t[i] = tostring((select(i, ...))) end
        return table.concat(t, "\\t")
      end
      print = function(...) write(fmt(...) .. "\\n") end
      io.write = function(...)
        for i = 1, select("#", ...) do write(tostring((select(i, ...)))) end
      end
      io.stderr = { write = function(_, ...) for i = 1, select("#", ...) do ewrite(tostring((select(i, ...)))) end end }
      io.read = function(f)
        f = tostring(f or "l"):gsub("^%*", "")
        local line = read():await()
        if line == nil then return nil end
        if f == "n" then return tonumber(line) end
        if f == "L" then return line .. "\\n" end
        return line
      end
      io.lines = function() return function() return io.read("l") end end
      os.exit = function() error("os.exit called", 0) end
    `);
    await lua.doString(`
      local f, e = load(__dx_src, "@" .. __dx_name)
      if not f then error(e, 0) end
      local ok, msg = xpcall(f, function(m)
        if type(m) ~= "string" then m = tostring(m) end
        return debug.traceback(m, 2)
      end)
      if not ok then error(msg, 0) end
    `);
  } catch (ex) {
    ok = false;
    // keep the lines about the person's code; drop the ones about Dexna's own wrapper
    const text = String(ex && ex.message || ex).replace(/^Error: /, "");
    const lines = text.split("\n").filter((l) => !/\[string "|in function 'xpcall'|^\s*\[C\]: in \?$/.test(l));
    err(lines.join("\n").replace(/\nstack traceback:\s*$/, "") + "\n");
  } finally {
    lua.global.close();
  }
  post("done", { ok, time: (performance.now() - t0) / 1000 });
}

/* ------------------------------------------------------------------ */
/* SQL (SQLite compiled to WebAssembly, in-memory database)            */
/* ------------------------------------------------------------------ */
function renderTable(cols, rows) {
  const show = (v) => (v === null ? "NULL" : typeof v === "object" ? `<blob ${v.length} bytes>` : String(v));
  const cells = rows.map((r) => r.map(show));
  const w = cols.map((c, i) => Math.min(60, Math.max(c.length, ...cells.map((r) => r[i].length))));
  const fit = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
  const numeric = cols.map((_, i) => rows.length && rows.every((r) => r[i] === null || typeof r[i] === "number" || typeof r[i] === "bigint"));
  const pad = (s, n, right) => (right ? fit(s, n).padStart(n) : fit(s, n).padEnd(n));
  const line = (l, mid, r) => l + w.map((n) => "─".repeat(n + 2)).join(mid) + r;
  const row = (r) => "│ " + r.map((s, i) => pad(s, w[i], numeric[i])).join(" │ ") + " │";
  return [line("┌", "┬", "┐"), row(cols), line("├", "┼", "┤"), ...cells.map(row), line("└", "┴", "┘")].join("\n");
}

async function runSql(m) {
  const base = m.libs.sqlite;
  const { default: init } = await import(base + "sqlite3.mjs");
  const sqlite3 = await init({ print: () => {}, printErr: () => {}, locateFile: (f) => base + f });
  const db = new sqlite3.oo1.DB(":memory:", "c");
  // like the sqlite3 command line tool: "text" in double quotes is a string when it is not a column name
  try {
    const capi = sqlite3.capi;
    if (capi.SQLITE_DBCONFIG_DQS_DML != null) capi.sqlite3_db_config(db.pointer, capi.SQLITE_DBCONFIG_DQS_DML, 1, 0);
    if (capi.SQLITE_DBCONFIG_DQS_DDL != null) capi.sqlite3_db_config(db.pointer, capi.SQLITE_DBCONFIG_DQS_DDL, 1, 0);
  } catch (_) {}
  const t0 = performance.now();
  let ok = true;
  try {
    const lines = m.files[m.entry].split("\n");
    let buf = "", startLine = 1, count = 0;
    const execOne = (sql, line) => {
      if (!sql.replace(/--[^\n]*|\/\*[\s\S]*?\*\//g, "").trim()) return;
      count++;
      const cols = [], rows = [];
      try {
        db.exec({ sql, rowMode: "array", resultRows: rows, columnNames: cols });
      } catch (ex) {
        throw new Error(`Error in statement starting at line ${line}: ${String(ex.message).replace(/^SQLITE_\w+: sqlite3 result code \d+: /, "")}`);
      }
      if (cols.length) {
        out(renderTable(cols, rows) + "\n" + `(${rows.length} row${rows.length === 1 ? "" : "s"})\n\n`);
      } else {
        const n = db.selectValue("select changes()");
        const head = sql.replace(/--[^\n]*\n?|\/\*[\s\S]*?\*\//g, "").trim().split(/\s+/).slice(0, 2).join(" ").toUpperCase();
        out(/^(INSERT|UPDATE|DELETE|REPLACE)/.test(head) ? `${head.split(" ")[0]} OK, ${n} row${n === 1 ? "" : "s"} affected\n` : `${head.replace(/;$/, "")} OK\n`);
      }
    };
    lines.forEach((ln, i) => {
      if (!buf.trim()) startLine = i + 1;
      buf += (buf ? "\n" : "") + ln;
      if (sqlite3.capi.sqlite3_complete(buf) && buf.trim()) { execOne(buf, startLine); buf = ""; }
    });
    if (buf.trim()) execOne(buf, startLine);
    if (!count) out("Nothing to run: the file has no SQL statements.\n");
  } catch (ex) {
    ok = false;
    err(ex.message + "\n");
  } finally {
    db.close();
  }
  post("done", { ok, time: (performance.now() - t0) / 1000 });
}

/** Batch and Brainfuck: small interpreters in interp.js. */
async function runInterp(m) {
  const t0 = performance.now();
  let ok = true;
  try {
    const io = { out, err, input: (p) => readInput(p) };
    if (m.lang === "gwbasic") { const code = await runBasic({ files: m.files, entry: m.entry, io }); if (code) ok = false; }
    else if (m.lang === "scheme") { const code = await runScheme({ files: m.files, entry: m.entry, io: { ...io, inputSync: (p) => readInputSync(p) } }); if (code) ok = false; }
    else if (m.lang === "prolog") { const code = await runProlog({ files: m.files, entry: m.entry, io: { ...io, inputSync: (p) => readInputSync(p) } }); if (code) ok = false; }
    else if (m.lang === "awk") { const code = await runAwk({ files: m.files, entry: m.entry, io }); if (code) ok = false; }
    else if (m.lang === "tcl") { const code = await runTcl({ files: m.files, entry: m.entry, io }); if (code) ok = false; }
    else if (m.lang === "bc") { const code = await runBc({ files: m.files, entry: m.entry, io }); if (code) ok = false; }
    else if (m.lang === "mips") { const code = await runMips({ files: m.files, entry: m.entry, io }); if (code) ok = false; }
    else if (m.lang === "riscv") { const code = await runRiscv({ files: m.files, entry: m.entry, io }); if (code) ok = false; }
    else if (m.lang === "wat") { const code = await runWat({ files: m.files, entry: m.entry, io: { ...io, inputSync: (p) => readInputSync(p) }, wabt: m.libs.wabt }); if (code) ok = false; }
    else if (m.lang === "jq") { const code = await runJq({ files: m.files, entry: m.entry, io }); if (code) ok = false; }
    else if (m.lang === "befunge") { const code = await runBefunge({ files: m.files, entry: m.entry, io }); if (code) ok = false; }
    else if (m.lang === "forth") { const code = await runForth({ files: m.files, entry: m.entry, io }); if (code) ok = false; }
    else if (m.lang === "powershell") { const code = await runPowerShell({ files: m.files, entry: m.entry, io }); if (code) ok = false; }
    else if (m.lang === "batch") { const code = await runBatch({ files: m.files, entry: m.entry, io }); if (code) ok = false; }
    else await runBrainfuck(m.files[m.entry] || "", io);
  } catch (ex) { ok = false; err(String(ex && ex.message || ex) + "\n"); }
  post("done", { ok, time: (performance.now() - t0) / 1000 });
}

async function run(m) {
  SAB = m.sab || null;
  if (m.lang === "batch" || m.lang === "brainfuck" || m.lang === "powershell" || m.lang === "scheme" || m.lang === "forth" || m.lang === "prolog" || m.lang === "gwbasic" || m.lang === "awk" || m.lang === "tcl" || m.lang === "bc" || m.lang === "befunge" || m.lang === "jq" || m.lang === "wat" || m.lang === "mips" || m.lang === "riscv") return runInterp(m);
  if (m.lang === "javascript" || m.lang === "typescript" || m.lang === "coffee") return runJs(m);
  if (m.lang === "lua") return runLua(m);
  if (m.lang === "sql") return runSql(m);
  throw new Error("Unsupported language: " + m.lang);
}
