// WebAssembly text (.wat): compile with wabt (downloaded once) and run in the runner worker.
// The module gets a small set of imports for printing and reading, plus enough WASI for
// fd_write-style "hello world" programs. Its main, _start or run export is called.

const FEATURES = { exceptions: true, mutable_globals: true, sat_float_to_int: true, sign_extension: true, simd: true, threads: false, multi_value: true, tail_call: true, bulk_memory: true, reference_types: true, annotations: true, gc: false, memory64: false, multi_memory: true, extended_const: true };

let wabtReady = null;
async function loadWabt(url) {
  if (!wabtReady) {
    wabtReady = (async () => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Could not download the WebAssembly tools (${res.status})`);
      const code = await res.text();
      const factory = new Function("module", "exports", "define", "require", code + "\n;return WabtModule;")();
      return factory();
    })().catch((e) => { wabtReady = null; throw e; });
  }
  return wabtReady;
}

/** Compile WebAssembly text to binary. Errors throw with wabt's file:line:col messages. */
export async function compileWat(url, name, text) {
  const wabt = await loadWabt(url);
  let mod;
  try {
    mod = wabt.parseWat(name, text, FEATURES);
    mod.resolveNames();
    mod.validate(FEATURES);
    return mod.toBinary({ log: false, write_debug_names: true }).buffer;
  } catch (e) {
    throw new Error(String(e.message || e).replace(/^(parseWat|validate) failed:\s*/, "").trim());
  } finally { try { mod?.destroy(); } catch (_) {} }
}

const fmtNum = (v) => (typeof v === "bigint" ? v.toString() : Number.isInteger(v) ? String(v) : String(+v.toPrecision(15)));

/** Run a .wat file: { files, entry, io: { out, err, inputSync }, wabt } -> exit code */
export async function runWat({ files, entry, io, wabt }) {
  let bin;
  try { bin = await compileWat(wabt, entry, files[entry] ?? ""); }
  catch (e) { io.err(e.message + "\n"); return 1; }
  const module = await WebAssembly.compile(bin);
  let memory = null, exitCode = null;
  const mem = () => { if (!memory) throw new Error("Printing a string needs a memory: add (memory (export \"memory\") 1) to the module"); return memory; };
  const str = (ptr, len) => new TextDecoder().decode(new Uint8Array(mem().buffer, ptr >>> 0, len >>> 0));
  const cstr = (ptr) => { const b = new Uint8Array(mem().buffer); let end = ptr >>> 0; while (end < b.length && b[end]) end++; return new TextDecoder().decode(b.subarray(ptr >>> 0, end)); };
  const ask = (p) => { const v = io.inputSync ? io.inputSync(p) : null; if (v == null) throw new Error("Reading input needs Full mode (see the status bar)"); return v; };
  class Exit { constructor(code) { this.code = code; } }
  const provided = {
    env: {
      print: (ptr, len) => io.out(str(ptr, len)),
      println: (ptr, len) => io.out(str(ptr, len) + "\n"),
      print_str: (ptr) => io.out(cstr(ptr)),
      print_i32: (v) => io.out(fmtNum(v) + "\n"),
      print_i64: (v) => io.out(fmtNum(v) + "\n"),
      print_f32: (v) => io.out(fmtNum(v) + "\n"),
      print_f64: (v) => io.out(fmtNum(v) + "\n"),
      print_char: (c) => io.out(String.fromCodePoint(c >>> 0)),
      print_hex: (v) => io.out("0x" + (v >>> 0).toString(16) + "\n"),
      read_i32: () => parseInt(ask("? "), 10) | 0,
      read_f64: () => parseFloat(ask("? ")) || 0,
      random: () => Math.random(),
      now: () => Date.now(),
      abort: () => { throw new Error("abort() was called"); },
    },
    wasi_snapshot_preview1: {
      fd_write: (fd, iovs, n, written) => {
        const dv = new DataView(mem().buffer);
        let total = 0, text = "";
        for (let i = 0; i < n; i++) { const p = dv.getUint32(iovs + i * 8, true), l = dv.getUint32(iovs + i * 8 + 4, true); text += str(p, l); total += l; }
        (fd === 2 ? io.err : io.out)(text);
        dv.setUint32(written, total, true);
        return 0;
      },
      fd_read: (fd, iovs, n, read) => {
        const dv = new DataView(mem().buffer);
        const bytes = new TextEncoder().encode(ask("") + "\n");
        let off = 0;
        for (let i = 0; i < n && off < bytes.length; i++) { const p = dv.getUint32(iovs + i * 8, true), l = dv.getUint32(iovs + i * 8 + 4, true); const chunk = bytes.subarray(off, off + l); new Uint8Array(mem().buffer).set(chunk, p); off += chunk.length; }
        dv.setUint32(read, off, true);
        return 0;
      },
      proc_exit: (code) => { throw new Exit(code); },
      random_get: (ptr, len) => { crypto.getRandomValues(new Uint8Array(mem().buffer, ptr, len)); return 0; },
      clock_time_get: (id, prec, out) => { new DataView(mem().buffer).setBigUint64(out, BigInt(Date.now()) * 1000000n, true); return 0; },
      args_sizes_get: (argc, size) => { const dv = new DataView(mem().buffer); dv.setUint32(argc, 0, true); dv.setUint32(size, 0, true); return 0; },
      args_get: () => 0,
      environ_sizes_get: (n, size) => { const dv = new DataView(mem().buffer); dv.setUint32(n, 0, true); dv.setUint32(size, 0, true); return 0; },
      environ_get: () => 0,
      fd_close: () => 0, fd_seek: () => 0, fd_fdstat_get: () => 0,
    },
    console: { log: (...a) => io.out(a.map(fmtNum).join(" ") + "\n") },
  };
  const imports = {}, missing = [];
  for (const imp of WebAssembly.Module.imports(module)) {
    imports[imp.module] ||= {};
    if (imp.kind === "memory") { memory = new WebAssembly.Memory({ initial: 1, maximum: 65536 }); imports[imp.module][imp.name] = memory; continue; }
    if (imp.kind === "function") {
      const fn = provided[imp.module]?.[imp.name] || (imp.module === "js" || imp.module === "imports" ? provided.console.log : null);
      if (fn) imports[imp.module][imp.name] = fn; else missing.push(`${imp.module}.${imp.name}`);
      continue;
    }
    missing.push(`${imp.module}.${imp.name} (${imp.kind})`);
  }
  if (missing.length) {
    io.err(`The module imports ${missing.join(", ")}, which Dexna does not provide.\nAvailable: ${Object.keys(provided.env).map((k) => "env." + k).join(", ")}, console.log, and WASI fd_write, fd_read, proc_exit, random_get, clock_time_get.\n`);
    return 1;
  }
  let instance;
  try {
    instance = await WebAssembly.instantiate(module, imports); // the start function runs here
    if (instance.exports.memory instanceof WebAssembly.Memory) memory = instance.exports.memory;
    const main = ["main", "_start", "run"].map((n) => instance.exports[n]).find((f) => typeof f === "function");
    if (!main) {
      const names = Object.keys(instance.exports);
      io.out(`No main, _start or run export to call. The module exports: ${names.length ? names.join(", ") : "nothing"}.\n`);
      return 0;
    }
    if (main.length) { io.err("main should take no parameters\n"); return 1; }
    const r = main();
    if (r !== undefined) io.out(`main returned ${Array.isArray(r) ? r.map(fmtNum).join(", ") : fmtNum(r)}\n`);
  } catch (e) {
    if (e instanceof Exit) { exitCode = e.code; }
    else { io.err((e instanceof WebAssembly.RuntimeError ? "RuntimeError: " : "") + (e.message || e) + "\n"); return 1; }
  }
  return exitCode ?? 0;
}
