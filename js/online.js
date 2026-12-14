// Online runners: compiled languages that cannot run inside the browser are sent to a public
// compile service: Compiler Explorer (godbolt.org), Judge0 CE or Wandbox. Each language lists the
// services it runs on, tried in that order; the next one is used only if one is down or busy.
//
// Only the program source and its input are sent. Dexna asks for consent before the first run.

import { prepareSource, mapDiagnostics } from "./wrap.js";
import { caseHint } from "./langdata.js";

export const JUDGE0 = "https://ce.judge0.com";
export const WANDBOX = "https://wandbox.org";
export const CE = "https://godbolt.org";

// id: Dexna language id; judge0: Judge0 language id (or null); ce: Compiler Explorer compiler;
// wandbox: { language, prefer, options } (optional backup); monaco: the editor language id
const L = (id, name, ext, judge0, extra = {}) => ({ id, name, ext, judge0, ...extra });
export const ONLINE_LANGS = [
  L("csharp", "C#", ["cs"], 51, { monaco: "csharp", ce: { compiler: "dotnet100csharpcoreclr", lang: "csharp" }, order: ["judge0", "ce", "wandbox"], retry: true, wandbox: { language: "C#", prefer: "mono" }, note: "Mono first (fast); code that needs newer C# runs on .NET 10." }),
  L("java", "Java", ["java"], 91, { monaco: "java", ce: { compiler: "java2500", lang: "java" }, order: ["judge0", "ce"], retry: true, note: "JDK 17 first (fast); code that needs a newer Java runs on JDK 25. The class with main can have any name." }),
  L("c", "C", ["c"], 103, { monaco: "c", ce: { compiler: "cg162", lang: "c" }, order: ["ce", "judge0", "wandbox"], wandbox: { language: "C", prefer: "gcc-1" }, note: "GCC 16" }),
  L("cpp", "C++", ["cpp", "cc", "cxx"], 105, { monaco: "cpp", ce: { compiler: "g162", lang: "c++" }, order: ["ce", "judge0", "wandbox"], wandbox: { language: "C++", prefer: "gcc-1" }, note: "GCC 16 (C++23: ranges, std::format, std::print)" }),
  L("go", "Go", ["go"], 107, { monaco: "go", ce: { compiler: "gl1260", lang: "go" }, order: ["judge0", "ce", "wandbox"], wandbox: { language: "Go", prefer: "go-1" }, note: "Go 1.23" }),
  L("rust", "Rust", ["rs"], 108, { monaco: "rust", ce: { compiler: "r11000", lang: "rust" }, order: ["ce", "judge0", "wandbox"], wandbox: { language: "Rust", prefer: "rust-1" }, note: "Rust 1.100" }),
  L("kotlin", "Kotlin", ["kt"], 111, { monaco: "kotlin", note: "Kotlin 2.1" }),
  L("swift", "Swift", ["swift"], 83, { monaco: "swift", ce: { compiler: "swift642", lang: "swift" }, order: ["judge0", "ce"], retry: true, note: "Swift 5.2 first (fast); code that needs a newer Swift runs on Swift 6.4." }),
  L("php", "PHP", ["php"], 98, { monaco: "php", wandbox: { language: "PHP", prefer: "php-8" }, note: "PHP 8.3" }),
  L("ruby", "Ruby", ["rb"], 72, { monaco: "ruby", ce: { compiler: "ruby347", lang: "ruby" }, order: ["ce", "judge0", "wandbox"], wandbox: { language: "Ruby", prefer: "ruby-3" }, note: "Ruby 3.4" }),
  L("perl", "Perl", ["pl"], 85, { monaco: "perl", ce: { compiler: "perl5440", lang: "perl" }, order: ["ce", "judge0", "wandbox"], wandbox: { language: "Perl", prefer: "perl-5" }, note: "Perl 5.44" }),
  L("dart", "Dart", ["dart"], 90, { monaco: "dart", ce: { compiler: "dart3140", lang: "dart" }, order: ["judge0", "ce"], retry: true, note: "Dart 2 first (fast); code that needs Dart 3 (records, patterns) runs on Dart 3.14." }),
  L("scala", "Scala", ["scala"], 112, { monaco: "scala", wandbox: { language: "Scala", prefer: "scala-" } }),
  L("r", "R", ["r"], 99, { monaco: "r", wandbox: { language: "R", prefer: "r-" } }),
  L("haskell", "Haskell", ["hs"], 61, { monaco: "haskell", ce: { compiler: "ghc9122", lang: "haskell" }, order: ["ce", "judge0", "wandbox"], wandbox: { language: "Haskell", prefer: "ghc-" }, note: "GHC 9.12" }),
  L("elixir", "Elixir", ["ex", "exs"], 57, { monaco: "elixir", wandbox: { language: "Elixir", prefer: "elixir-" } }),
  L("pascal", "Pascal", ["pas"], 67, { monaco: "pascal", ce: { compiler: "fpc322", lang: "pascal" }, order: ["ce", "judge0", "wandbox"], wandbox: { language: "Pascal", prefer: "fpc-" }, note: "Free Pascal 3.2" }),
  L("fortran", "Fortran", ["f90", "f95"], 59, { monaco: "fortran", ce: { compiler: "gfortran162", lang: "fortran" }, order: ["ce", "judge0"], note: "gfortran 16" }),
  L("groovy", "Groovy", ["groovy"], 88, { monaco: "groovy", wandbox: { language: "Groovy", prefer: "groovy-" } }),
  L("clojure", "Clojure", ["clj"], 86, { monaco: "clojure" }),
  L("ocaml", "OCaml", ["ml"], 65, { monaco: "ocaml", ce: { compiler: "ocaml5502", lang: "ocaml" }, order: ["ce", "judge0", "wandbox"], wandbox: { language: "OCaml", prefer: "ocaml-" }, note: "OCaml 5.5" }),
  L("fsharp", "F#", ["fs"], 87, { monaco: "fsharp", ce: { compiler: "dotnet100fsharpcoreclr", lang: "fsharp" }, order: ["ce", "judge0"], note: "F# on .NET 10" }),
  L("vb", "Visual Basic", ["vb"], 84, { monaco: "vb", ce: { compiler: "dotnet100vbcoreclr", lang: "vb" }, order: ["judge0", "ce"], retry: true, note: "The Mono compiler first (fast); code it cannot compile runs on .NET 10." }),
  L("objc", "Objective-C", ["m"], 79, { monaco: "objective-c" }),
  L("d", "D", ["d"], 56, { monaco: "dlang", ce: { compiler: "ldc1_42", lang: "d" }, order: ["ce", "judge0", "wandbox"], wandbox: { language: "D", prefer: "dmd-" }, note: "LDC 1.42" }),
  L("erlang", "Erlang", ["erl"], 58, { monaco: "erlang", wandbox: { language: "Erlang", prefer: "erlang-" } }),
  L("lisp", "Common Lisp", ["lisp"], 55, { monaco: "commonlisp", wandbox: { language: "Lisp", prefer: "sbcl-" } }),
  L("cobol", "COBOL", ["cob"], 77, { monaco: "cobol", ce: { compiler: "gnucobol32", lang: "cobol" }, order: ["ce", "judge0"], note: "GnuCOBOL 3.2" }),
  L("bash", "Bash", ["sh"], 46, { monaco: "shell" }),
  L("asm", "Assembly (NASM)", ["asm"], 45, { monaco: "nasm" }),
  L("julia", "Julia", ["jl"], null, { monaco: "julia", ce: { compiler: "julia_1_12_5", lang: "julia" }, wandbox: { language: "Julia", prefer: "julia-1.10" }, note: "Julia 1.12" }),
  L("zig", "Zig", ["zig"], null, { monaco: "zig", ce: { compiler: "z0140", lang: "zig" }, wandbox: { language: "Zig", prefer: "zig-0.13" }, note: "Zig 0.14" }),
  L("nim", "Nim", ["nim"], null, { monaco: "nim", wandbox: { language: "Nim", prefer: "nim-2", options: "--hints:off" }, note: "Nim 2.2" }),
  L("crystal", "Crystal", ["cr"], null, { monaco: "crystal", ce: { compiler: "crystal1221", lang: "crystal" }, note: "Crystal 1.22" }),
  L("ada", "Ada", ["adb"], null, { monaco: "ada", ce: { compiler: "gnat162", lang: "ada" }, note: "GNAT 16" }),
  L("odin", "Odin", ["odin"], null, { monaco: "odin", ce: { compiler: "odin202610", lang: "odin" }, note: "Odin dev-2026-10" }),
  L("raku", "Raku", ["raku"], null, { monaco: "raku", ce: { compiler: "rakudo-moar-2026-06-01", lang: "raku" }, note: "Rakudo 2026.06" }),
  L("vala", "Vala", ["vala"], null, { monaco: "vala", ce: { compiler: "valac05606", lang: "vala" }, note: "Vala 0.56" }),
  L("mojo", "Mojo", ["mojo"], null, { monaco: "mojo", ce: { compiler: "mojo_1_2_0", lang: "mojo" }, note: "Mojo 1.2" }),
  L("modula2", "Modula-2", ["mod"], null, { monaco: "modula2", ce: { compiler: "gm2162", lang: "modula2" }, note: "GNU Modula-2 (GCC 16)" }),
  L("carbon", "Carbon", ["carbon"], null, { monaco: "carbon", ce: { compiler: "carbon-x86-trunk", lang: "carbon" }, note: "Carbon (trunk, experimental): Core.Print for numbers, Core.PrintChar and Core.ReadChar" }),
  L("hylo", "Hylo", ["hylo"], null, { monaco: "hylo", ce: { compiler: "hylotrunk", lang: "hylo" }, note: "Hylo (trunk, experimental)" }),
  L("hook", "Hook", ["hk"], null, { monaco: "hook", ce: { compiler: "hook010", lang: "hook" }, note: "Hook 0.1" }),
  L("cuda", "CUDA", ["cu", "cuh"], null, { monaco: "cpp", ce: { compiler: "nvcc135u1", lang: "cuda" }, note: "NVCC 13.5 on a real GPU: kernels, cudaMalloc and cudaMemcpy work" }),
  L("cmake", "CMake", ["cmake"], null, { monaco: "cmake", ce: { compiler: "cmake-4_5_1", lang: "cmakescript" }, stderrOut: true, note: "CMake 4.5 in script mode (cmake -P): message, set, foreach, math, string, list" }),
  L("llvm", "LLVM IR", ["ll"], null, { monaco: "llvm", ce: { compiler: "irclangtrunk", lang: "llvm" }, note: "Built and run with clang (trunk); call printf or puts to print" }),
  L("basic", "FreeBASIC", ["bas"], 47, { monaco: "freebasic", note: "FreeBASIC 1.07" }),
  L("octave", "Octave", ["m"], 66, { monaco: "octave", note: "GNU Octave 5.1. Shares .m with Objective-C: a .m file is Objective-C if it has #import, @interface or int main(...)." }),
];
export const ONLINE_BY_ID = Object.fromEntries(ONLINE_LANGS.map((l) => [l.id, l]));
export const ONLINE_BY_EXT = Object.fromEntries(ONLINE_LANGS.flatMap((l) => l.ext.map((e) => [e, l])));
ONLINE_BY_EXT.m = ONLINE_BY_ID.objc;

/** Objective-C and Octave both use .m (like GitHub's Linguist, decide by the contents). */
export const isObjC = (code) => /^\s*#\s*(import|include)\b|@(interface|implementation|autoreleasepool)\b|\bint\s+main\s*\(/m.test(code || "");

/** Does this source look like it reads from standard input? Used to ask for input before running. */
export function readsInput(lang, code) {
  const rx = {
    csharp: /Console\s*\.\s*(ReadLine|Read|In)\b/, java: /\bScanner\b|System\.in\b|BufferedReader/, c: /\b(scanf|gets|fgets|getchar|fscanf)\s*\(/,
    cpp: /\bcin\b|\bgetline\s*\(|\bscanf\s*\(|\bgetchar\s*\(/, go: /\bfmt\.Scan|bufio\.New(Reader|Scanner)|os\.Stdin/, rust: /\bstdin\s*\(\)/,
    kotlin: /\breadLine\s*\(|\breadln\s*\(|System\.`in`|readLine/, swift: /\breadLine\s*\(/, php: /\b(fgets|fscanf|readline|stream_get_contents)\s*\(|STDIN|php:\/\/stdin/,
    ruby: /\bgets\b|STDIN|\$stdin/, perl: /<STDIN>|<>/, dart: /stdin\./, scala: /StdIn|scala\.io/, r: /readLines|scan\s*\(|readline/,
    haskell: /\bgetLine\b|getContents|interact/, elixir: /IO\.(gets|read)/, pascal: /\bread(ln)?\b/i, fortran: /\bread\s*\(/i, groovy: /System\.in|\.nextLine|readLine/,
    bash: /\bread\b/, julia: /\breadline\s*\(|readlines|stdin/, zig: /getStdIn|stdin/, nim: /readLine|stdin/, crystal: /\bgets\b|STDIN/, ada: /Get_Line|\bGet\s*\(/,
    odin: /os\.stdin|bufio/, carbon: /ReadChar/, hylo: /readLine/, hook: /\breadln\b|stdin/, cuda: /\bcin\b|\bscanf\s*\(|\bgetline\s*\(|getchar/, llvm: /@(scanf|getchar|fgets)\b/, cmake: /$^/, raku: /\bget\b|\bprompt\b|\$\*IN|lines\(\)/, vala: /stdin\.read_line|stdin\./, mojo: /\binput\s*\(/, modula2: /ReadString|ReadInt|ReadCard|\bRead\s*\(/,
    basic: /\b(Input|Line\s+Input)\b/i, octave: /\binput\s*\(|fgetl|fgets|scanf/, ocaml: /read_line|input_line/, d: /readln|stdin/, erlang: /io:(get_line|read)/, lisp: /read-line|\(read\)/, prolog: /\bread(_term|_line_to_string|_line_to_codes)?\s*\(|get_char\s*\(/, cobol: /ACCEPT/i,
    clojure: /\(read-line\)|\(read\)|\*in\*|line-seq/, fsharp: /Console\s*\.\s*(ReadLine|Read|In)\b|stdin\./, vb: /Console\s*\.\s*(ReadLine|Read|In)\b|\bInputBox\b/,
    objc: /\b(scanf|gets|fgets|getchar|fscanf)\s*\(|fileHandleWithStandardInput|readDataToEndOfFile/,
    asm: /\bsys_read\b|\bmov\s+(eax|rax),\s*(3|0)\s*(;|$)[\s\S]*?(int\s+0x80|syscall)/im,
  }[lang];
  return !!rx && rx.test(code);
}

/** Java: Judge0 runs class Main. If the program's main class has another name, add a tiny Main that calls it. */
function adaptJava(code) {
  if (/\bclass\s+Main\b/.test(code)) return code;
  const m = /(?:public\s+)?(?:final\s+)?class\s+(\w+)[^{]*\{[\s\S]*?static\s+void\s+main\s*\(/.exec(code);
  if (!m) return code;
  const name = m[1];
  const stripped = code.replace(new RegExp(`\\bpublic\\s+(final\\s+)?class\\s+${name}\\b`), "$1class " + name);
  return `${stripped}\n\npublic class Main {\n    public static void main(String[] args) throws Exception { ${name}.main(args); }\n}\n`;
}

const timeout = (ms, signal) => { const c = new AbortController(); const t = setTimeout(() => c.abort(new DOMException("timeout", "TimeoutError")), ms); signal?.addEventListener("abort", () => c.abort(signal.reason)); return { signal: c.signal, done: () => clearTimeout(t) }; };

// Judge0 wants base64 so that any text (accented letters, emoji) survives in both directions
const b64enc = (str) => { const bytes = new TextEncoder().encode(str); let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(bin); };
const b64dec = (b64) => {
  if (!b64) return "";
  const bin = atob(b64), bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch (_) { return new TextDecoder("windows-1252").decode(bytes); } // a program that printed Latin-1
};
const transient = (message) => Object.assign(new Error(message), { transient: true });
const isAbort = (e, signal) => e.name === "AbortError" || e.name === "TimeoutError" || signal?.aborted;

async function judge0(lang, prep, stdin, signal) {
  const src = lang.id === "java" ? adaptJava(prep.code) : prep.code;
  const t = timeout(45000, signal);
  try {
    const r = await fetch(`${JUDGE0}/submissions?base64_encoded=true&wait=true&fields=stdout,stderr,compile_output,message,time,memory,status`, {
      method: "POST", headers: { "Content-Type": "application/json" }, signal: t.signal,
      body: JSON.stringify({ source_code: b64enc(src), language_id: lang.judge0, stdin: b64enc(stdin || ""), cpu_time_limit: 10, wall_time_limit: 15 }), // slow-starting runtimes (R, the JVM languages) need more than the default 5 s
    });
    if (r.status === 429) throw transient("The online compiler is busy (rate limit). Try again in a few seconds.");
    if (!r.ok) throw Object.assign(new Error(`The online compiler returned ${r.status}.`), { transient: r.status >= 500 });
    const j = await r.json();
    const id = j.status?.id;
    const out = { provider: "ce.judge0.com", stdout: b64dec(j.stdout), stderr: "", compile: b64dec(j.compile_output), time: j.time ? Number(j.time) : 0, memory: j.memory || 0, status: j.status?.description || "" };
    const msg = b64dec(j.message), err = b64dec(j.stderr);
    if (id === 6) { out.ok = false; out.kind = "compile"; }
    else if (id === 5) { out.ok = false; out.kind = "timeout"; out.stderr = "Time limit exceeded."; }
    else if (id === 13 || id === 14) { out.ok = false; out.kind = "internal"; out.stderr = msg || j.status?.description || "The online compiler had an internal error."; }
    else if (id >= 7 && id <= 12) { out.ok = false; out.kind = "runtime"; out.stderr = err || msg || j.status.description; }
    else { out.ok = true; out.stderr = err; }
    return out;
  } catch (e) {
    if (isAbort(e, signal) || e.transient !== undefined) throw e;
    throw transient("Could not reach the online compiler (" + (e.message || e) + ").");
  } finally { t.done(); }
}

const ceText = (lines) => (lines || []).map((l) => l.text).join("\n") + (lines?.length ? "\n" : "");
async function compilerExplorer(lang, prep, stdin, signal) {
  const t = timeout(60000, signal);
  // Compiler Explorer saves Java as example.java, where a public class called something else will not compile
  const source = lang.id === "java" ? prep.code.replace(/^(\s*)public\s+((?:final\s+|abstract\s+|sealed\s+)*(?:class|interface|enum|record)\b)/gm, "$1$2") : prep.code;
  try {
    const r = await fetch(`${CE}/api/compiler/${lang.ce.compiler}/compile`, {
      method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, signal: t.signal,
      body: JSON.stringify({ source, lang: lang.ce.lang, options: { userArguments: "", executeParameters: { args: [], stdin: stdin || "" }, compilerOptions: { executorRequest: true }, filters: { execute: true }, tools: [], libraries: [] } }),
    });
    if (r.status === 429) throw transient("Compiler Explorer is busy (rate limit).");
    if (!r.ok) throw Object.assign(new Error(`Compiler Explorer returned ${r.status}.`), { transient: r.status >= 500 });
    const j = await r.json();
    // a compiler version Compiler Explorer no longer has: not your code's fault, so use the next service
    if (/Compiler with ID .* not found/i.test(ceText(j.stderr) + ceText(j.buildResult?.stderr))) throw transient(`Compiler Explorer no longer has ${lang.ce.compiler}.`);
    const build = j.buildResult || {};
    const noise = (l) => /file name does not match unit name/.test(l.text) || /^Compiler returned: 0$/.test(l.text); // CE always names the file example.*
    const buildText = ceText((build.stdout || []).filter((l) => !noise(l))) + ceText((build.stderr || []).filter((l) => !noise(l)));
    const base = { provider: "godbolt.org", time: (j.execTime || 0) / 1000, memory: 0, stdout: "", stderr: "", compile: "" };
    if (!j.didExecute && j.code !== 0) return { ...base, ok: false, kind: "compile", compile: buildText || ceText(j.stderr) };
    const ok = j.code === 0;
    // CMake prints message() to standard error: that is the program's output, not an error
    if (lang.stderrOut && ok) return { ...base, ok, kind: "", stdout: ceText([...(j.stdout || []), ...(j.stderr || [])]), stderr: "", time: (j.execTime || 0) / 1000 };
    return { ...base, ok, kind: ok ? "" : "runtime", stdout: ceText(j.stdout), stderr: ceText(j.stderr), time: (j.execTime || 0) / 1000 };
  } catch (e) {
    if (isAbort(e, signal) || e.transient !== undefined) throw e;
    throw transient("Could not reach Compiler Explorer (" + (e.message || e) + ").");
  } finally { t.done(); }
}

let wandboxList = null;
async function wandbox(lang, prep, stdin, signal) {
  const code = prep.code;
  if (!lang.wandbox) throw new Error(`${lang.name} is not available on the backup compiler.`);
  const t = timeout(45000, signal);
  try {
    wandboxList ||= await (await fetch(`${WANDBOX}/api/list.json`, { signal: t.signal })).json();
    const all = wandboxList.filter((c) => c.language === lang.wandbox.language);
    const compiler = (all.find((c) => c.name.startsWith(lang.wandbox.prefer) && !c.name.includes("head")) || all.find((c) => !c.name.includes("head")) || all[0])?.name;
    if (!compiler) throw new Error(`${lang.name} is not available on the backup compiler.`);
    const r = await fetch(`${WANDBOX}/api/compile.json`, { method: "POST", headers: { "Content-Type": "application/json" }, signal: t.signal, body: JSON.stringify({ compiler, code, stdin: stdin || "", save: false, ...(lang.wandbox.options ? { "compiler-option-raw": lang.wandbox.options } : {}) }) });
    if (!r.ok) throw Object.assign(new Error(`Wandbox returned ${r.status}.`), { transient: r.status >= 500 || r.status === 429 });
    const j = await r.json();
    const failedCompile = j.status !== "0" && (j.compiler_error || "").trim() && !(j.program_output || j.program_error);
    return { provider: "wandbox.org", ok: j.status === "0", kind: failedCompile ? "compile" : j.status === "0" ? "" : "runtime", stdout: j.program_output || "", stderr: failedCompile ? "" : j.program_error || "", compile: failedCompile ? j.compiler_error : "", time: 0, memory: 0, status: "" };
  } catch (e) {
    if (isAbort(e, signal) || e.transient !== undefined || /not available on the backup/.test(e.message)) throw e;
    throw transient("Could not reach Wandbox (" + (e.message || e) + ")."); // a network hiccup: worth another try
  } finally { t.done(); }
}

/**
 * Compile and run `code` online. Tries the services in order and moves on only when one is down or busy.
 * @returns {Promise<{ok:boolean, kind:string, stdout:string, stderr:string, compile:string, time:number, memory:number, provider:string}>}
 */
export async function runOnline(lang, code, stdin, signal, fileName = "Main") {
  const RUNNERS = { ce: [compilerExplorer, { modern: true }], judge0: [judge0, {}], wandbox: [wandbox, {}] };
  const has = { ce: !!lang.ce, judge0: !!lang.judge0, wandbox: !!lang.wandbox };
  const attempts = (lang.order || ["ce", "judge0", "wandbox"]).filter((n) => has[n]).map((n) => [n, ...RUNNERS[n]]);
  let firstError = null;
  let compileFail = null; // a compile error from an older compiler, kept in case the newer one is unreachable
  for (const round of [0, 1]) { // one more round after a short pause when every service was unreachable or busy
    if (round) { if (!firstError?.transient) break; await new Promise((r) => setTimeout(r, 1500)); if (signal?.aborted) throw signal.reason; firstError = null; }
    for (const [name, run, opts] of attempts) {
      // programs without an entry point (just statements) get one added; error lines are mapped back afterwards
      const prep = prepareSource(lang.id, code, opts);
      try {
        const r = await run(lang, prep, stdin, signal);
        r.wrapped = prep.wrapped;
        r.compile = mapDiagnostics(r.compile, prep.map, fileName);
        r.stderr = mapDiagnostics(r.stderr, prep.map, fileName);
        if (r.ok || lang.id === "vb") { // JVM start-up noise from the Kotlin and Java tools, and the old VB compiler's banner
          const clean = (t) => (t || "").split("\n").filter((l) => !/^WARNING: |^Visual Basic\.Net Compiler version|^Copyright \(C\) 2004|^Assembly '.*' saved successfully|^Compilation (successful|took)|^There were \d+ errors? and|warning VBNC4202[04]:/.test(l.trim()) && !/^WARNING: /.test(l)).join("\n").replace(/^\s+$/, "");
          r.stderr = clean(r.stderr);
          r.compile = clean(r.compile);
        }
        if (!r.ok) r.hint = caseHint(lang.id, `${r.compile}\n${r.stderr}`);
        // the first compiler is older: code that does not compile there may just be newer than it
        if (lang.retry && r.kind === "compile" && name === attempts[0][0] && attempts.length > 1) { compileFail = r; continue; }
        if (compileFail) r.upgraded = true;
        else if (name !== attempts[0][0]) r.fallback = true;
        return r;
      } catch (e) {
        if (isAbort(e, signal)) throw e;
        firstError ||= e; // this service is down or busy: try the next one
        if (!e.transient) firstError.transient = false;
      }
    }
  }
  if (compileFail) return compileFail; // the newer compiler could not be reached: show the first error
  throw new Error(`${firstError?.message || "The online compilers are unavailable."}${attempts.length > 1 ? " The backup compilers failed too." : ""}`);
}
