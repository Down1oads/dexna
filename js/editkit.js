// Editing helpers that work at the cursor: number sequences for multiple cursors, quote toggling, swapping and rotating
// selections, statistics, debug log lines, coloured word highlights, line filters, column sort, text tables, regex
// selection, character info, symbols, file headers, paths, moving code to a new file, pasting as a string literal,
// colours, comparing selections, word frequency, docs lookup, and small Markdown, HTML, JavaScript and Python helpers.
// The pure text functions are exported for tests.

/* ---------- comments per language ---------- */
const HASH = "python shell ruby r yaml ini perl powershell coffeescript julia elixir nim tcl awk cmake makefile dockerfile toml graphql nix crystal".split(" ");
const SLASH = "javascript typescript java c cpp csharp go rust swift kotlin scala dart php scss less groovy zig solidity protobuf fsharp objective-c hlsl wgsl glsl hcl carbon hylo hook cuda bicep".split(" ");
const DASH = "lua sql haskell elm ada vhdl purescript".split(" ");
const SEMI = "scheme clojure lisp ini-semi asm mips".split(" ");
const PCT = "latex matlab erlang prolog bc".split(" ");
export function commentFor(lang) {
  if (HASH.includes(lang)) return { line: "#" };
  if (SLASH.includes(lang)) return { line: "//" };
  if (DASH.includes(lang)) return { line: "--" };
  if (SEMI.includes(lang)) return { line: ";" };
  if (PCT.includes(lang)) return { line: "%" };
  if (lang === "bat") return { line: "REM" };
  if (lang === "vb") return { line: "'" };
  if (lang === "fortran") return { line: "!" };
  if (lang === "forth") return { line: "\\" };
  if (lang === "css") return { block: ["/*", "*/"] };
  if (["html", "xml", "markdown", "razor", "svg"].includes(lang)) return { block: ["<!--", "-->"] };
  return { line: "//" };
}

/* ---------- number and letter sequences ---------- */
/** The n values of a sequence described like "1", "1, 2" (start, step), "001" (zero padded), "a" or "A" (letters). */
export function sequence(n, spec = "1") {
  const [rawStart = "1", rawStep = "1"] = spec.split(/[,\s]+/).filter(Boolean);
  const step = Number(rawStep) || 1;
  if (/^[a-z]$/i.test(rawStart)) {
    const base = rawStart === rawStart.toLowerCase() ? 97 : 65, s = rawStart.toLowerCase().charCodeAt(0) - 97;
    const letters = (k) => { let out = ""; k += 1; while (k > 0) { k--; out = String.fromCharCode(base + (k % 26)) + out; k = Math.floor(k / 26); } return out; };
    return Array.from({ length: n }, (_, i) => letters(s + i * step));
  }
  const start = Number(rawStart);
  if (!Number.isFinite(start)) return Array.from({ length: n }, (_, i) => String(i + 1));
  const pad = /^-?0\d/.test(rawStart) ? rawStart.replace("-", "").length : 0;
  const decimals = Math.max((rawStart.split(".")[1] || "").length, (String(rawStep).split(".")[1] || "").length);
  return Array.from({ length: n }, (_, i) => {
    const v = start + i * step;
    const s = decimals ? v.toFixed(decimals) : String(Math.round(v));
    return pad ? (v < 0 ? "-" : "") + s.replace("-", "").padStart(pad, "0") : s;
  });
}

/* ---------- quotes ---------- */
/** Find the quoted string around column col (1-based) and switch its quote: ' to " to ` (Python: ' and " only). */
export function toggleQuotes(line, col, lang = "javascript") {
  const order = lang === "python" || lang === "lua" || lang === "ruby" || lang === "php" ? ["'", '"'] : ["'", '"', "`"];
  const at = col - 1;
  for (let i = 0; i < line.length; i++) {
    const q = line[i];
    if (!order.includes(q) && !(q === "`" && order.length === 2)) continue;
    let j = i + 1;
    while (j < line.length && line[j] !== q) j += line[j] === "\\" ? 2 : 1;
    if (j >= line.length) return null;
    if (at >= i && at <= j + 1) {
      if (!order.includes(q)) return null;
      const next = order[(order.indexOf(q) + 1) % order.length];
      let inner = line.slice(i + 1, j);
      inner = inner.replace(new RegExp("\\\\" + (q === "`" ? "`" : q), "g"), q); // unescape the old quote
      inner = inner.replace(new RegExp("(?<!\\\\)" + (next === "`" ? "`" : next), "g"), "\\" + next); // escape the new one
      return { line: line.slice(0, i) + next + inner + next + line.slice(j + 1), start: i, end: i + inner.length + 2 };
    }
    i = j;
  }
  return null;
}

/* ---------- debug logs ---------- */
const LOGS = {
  python: (e) => `print(f"{${e}=}")`,
  javascript: (e) => `console.log(${JSON.stringify(e + ":")}, ${e});`,
  typescript: (e) => `console.log(${JSON.stringify(e + ":")}, ${e});`,
  lua: (e) => `print(${JSON.stringify(e + ":")}, ${e})`,
  ruby: (e) => `puts "${e.replace(/"/g, '\\"')}: #{(${e}).inspect}"`,
  go: (e) => `fmt.Println(${JSON.stringify(e + ":")}, ${e})`,
  rust: (e) => `dbg!(&${e});`,
  java: (e) => `System.out.println(${JSON.stringify(e + ": ")} + ${e});`,
  csharp: (e) => `Console.WriteLine($"${e.replace(/"/g, '\\"')}: {${e}}");`,
  cpp: (e) => `std::cerr << ${JSON.stringify(e + ": ")} << (${e}) << std::endl;`,
  kotlin: (e) => `println("${e.replace(/"/g, '\\"')}: \${${e}}")`,
  swift: (e) => `print(${JSON.stringify(e + ":")}, ${e})`,
  dart: (e) => `print('${e.replace(/'/g, "\\'")}: \${${e}}');`,
  php: (e) => `var_dump(${e});`,
  r: (e) => `cat(${JSON.stringify(e + ": ")}, format(${e}), "\\n")`,
  julia: (e) => `@show ${e}`,
  shell: (e) => `echo "${e.replace(/^\$/, "")}: \$${e.replace(/^\$/, "")}"`,
  scala: (e) => `println(s"${e.replace(/"/g, '\\"')}: \${${e}}")`,
  elixir: (e) => `IO.inspect(${e}, label: ${JSON.stringify(e)})`,
};
export const logLine = (lang, expr) => LOGS[lang]?.(expr) ?? null;
/** Lines that "Log Selected Expression" writes, plus plain one-line console.log calls in JavaScript and TypeScript. */
export function isDebugLog(line, lang) {
  const t = line.trim();
  if (lang === "python") return /^print\(f"\{.+=\}"\)$/.test(t);
  if (lang === "javascript" || lang === "typescript") return /^console\.(log|debug)\(.*\);?$/.test(t);
  if (lang === "rust") return /^dbg!\(.*\);$/.test(t);
  if (lang === "julia") return /^@show /.test(t);
  const f = LOGS[lang];
  if (!f) return false;
  return new RegExp("^" + f("__X__").replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/__X__/g, ".+") + "$").test(t);
}

/* ---------- line helpers ---------- */
export function toRegex(src) {
  const m = /^\/(.*)\/([gimsuy]*)$/.exec(src);
  if (m) return new RegExp(m[1], m[2].replace("g", ""));
  try { return new RegExp(src); } catch (_) { return new RegExp(src.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")); }
}
export function guessDelim(lines) {
  const first = lines.find((l) => l.trim()) || "";
  for (const d of ["\t", "|", ";", ","]) if (first.includes(d)) return d;
  return /\s{2,}/.test(first) ? /\s{2,}/ : /\s+/;
}
export function splitRow(line, delim) {
  if (delim === ",") { // CSV with quotes
    const out = []; let cell = "", q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) { if (c === '"') { if (line[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"' && !cell) q = true; else if (c === ",") { out.push(cell); cell = ""; } else cell += c;
    }
    out.push(cell); return out.map((c) => c.trim());
  }
  if (delim === "|") return line.replace(/^\s*\|/, "").replace(/\|\s*$/, "").split("|").map((c) => c.trim());
  return (typeof delim === "string" ? line.split(delim) : line.trim().split(delim)).map((c) => c.trim());
}
const coll = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
/** Sort lines by the given 1-based column ("2" or "2 desc"). Lines without that column keep to the end. */
export function sortByColumn(lines, spec) {
  const [n, dir] = String(spec).trim().split(/\s+/);
  const k = Math.max(1, parseInt(n, 10) || 1) - 1, desc = /^d/i.test(dir || "");
  const delim = guessDelim(lines);
  const key = (l) => splitRow(l, delim)[k];
  const num = (v) => (v != null && /^-?[\d,]*\.?\d+$/.test(v.trim()) ? Number(v.replace(/,/g, "")) : null);
  return [...lines].sort((a, b) => {
    const x = key(a), y = key(b);
    if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
    const nx = num(x), ny = num(y);
    const c = nx != null && ny != null ? nx - ny : coll.compare(x, y);
    return desc ? -c : c;
  });
}
/** Rows of CSV, TSV, pipes or spaced columns as a box-drawn text table, numbers right-aligned. */
export function textTable(text) {
  const lines = text.split("\n").filter((l) => l.trim() && !/^\s*\|?\s*:?-{3,}/.test(l));
  if (!lines.length) return text;
  const delim = guessDelim(lines);
  const rows = lines.map((l) => splitRow(l, delim));
  const cols = Math.max(...rows.map((r) => r.length));
  rows.forEach((r) => { while (r.length < cols) r.push(""); });
  const w = Array.from({ length: cols }, (_, c) => Math.max(1, ...rows.map((r) => [...r[c]].length)));
  const numeric = Array.from({ length: cols }, (_, c) => rows.slice(1).length > 0 && rows.slice(1).every((r) => r[c] === "" || /^-?[\d,]*\.?\d+%?$/.test(r[c])));
  const cell = (s, c) => (numeric[c] ? s.padStart(w[c]) : s.padEnd(w[c] + s.length - [...s].length));
  const rule = (l, m, r) => l + w.map((x) => "─".repeat(x + 2)).join(m) + r;
  const row = (r) => "│ " + r.map(cell).join(" │ ") + " │";
  return [rule("┌", "┬", "┐"), row(rows[0]), ...(rows.length > 1 ? [rule("├", "┼", "┤"), ...rows.slice(1).map(row)] : []), rule("└", "┴", "┘")].join("\n");
}
export function dedent(text) {
  const lines = text.split("\n");
  const ind = Math.min(...lines.filter((l) => l.trim()).map((l) => /^[ \t]*/.exec(l)[0].length));
  return Number.isFinite(ind) ? lines.map((l) => l.slice(Math.min(ind, /^[ \t]*/.exec(l)[0].length))).join("\n") : text;
}
/** The line with its last number one higher, keeping zero padding: item07 becomes item08. */
export function incrementLast(line) {
  const m = /(-?\d+)(?!.*\d)/.exec(line);
  if (!m) return line;
  const s = m[1], v = BigInt(s) + 1n, neg = v < 0n, body = (neg ? -v : v).toString();
  const width = s.replace("-", "").length;
  const out = (neg ? "-" : "") + (/^-?0\d/.test(s) ? body.padStart(width, "0") : body);
  return line.slice(0, m.index) + out + line.slice(m.index + s.length);
}
export function textStats(text) {
  const words = text.match(/[\p{L}\p{N}_'’-]+/gu) || [];
  const nums = (text.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  const lines = text.split("\n");
  return {
    lines: lines.length, words: words.length, uniqueWords: new Set(words.map((w) => w.toLowerCase())).size,
    chars: [...text].length, charsNoSpaces: [...text.replace(/\s/g, "")].length, bytes: new TextEncoder().encode(text).length,
    longestLine: Math.max(0, ...lines.map((l) => l.length)), sentences: (text.match(/[.!?]+(\s|$)/g) || []).length,
    numbers: nums.length, sum: nums.reduce((a, b) => a + b, 0), readingMinutes: words.length / 230,
  };
}
export function wordFrequency(text, limit = 200) {
  const counts = new Map();
  for (const w of text.match(/[\p{L}_][\p{L}\p{N}_]+/gu) || []) counts.set(w, (counts.get(w) || 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || coll.compare(a[0], b[0])).slice(0, limit);
}

/* ---------- characters ---------- */
export function charInfo(ch) {
  const cp = ch.codePointAt(0), hex = cp.toString(16).toUpperCase();
  const utf8 = [...new TextEncoder().encode(ch)].map((b) => b.toString(16).toUpperCase().padStart(2, "0")).join(" ");
  const utf16 = [...ch].length && ch.length === 2 ? [ch.charCodeAt(0), ch.charCodeAt(1)].map((u) => u.toString(16).toUpperCase()).join(" ") : hex.padStart(4, "0");
  const kind = /\p{Lu}/u.test(ch) ? "Uppercase letter" : /\p{Ll}/u.test(ch) ? "Lowercase letter" : /\p{L}/u.test(ch) ? "Letter" : /\p{Nd}/u.test(ch) ? "Digit" : /\p{N}/u.test(ch) ? "Number"
    : /\p{Zs}/u.test(ch) ? "Space" : /\p{Cc}/u.test(ch) ? "Control character" : /\p{Cf}/u.test(ch) ? "Invisible formatting character" : /\p{M}/u.test(ch) ? "Combining mark"
    : /\p{P}/u.test(ch) ? "Punctuation" : /\p{Sm}/u.test(ch) ? "Math symbol" : /\p{Sc}/u.test(ch) ? "Currency symbol" : /\p{S}/u.test(ch) ? "Symbol" : "Other";
  return {
    char: ch, code: "U+" + hex.padStart(4, "0"), decimal: cp, utf8, utf16, kind,
    html: `&#x${hex};`, js: cp > 0xffff ? `\\u{${hex}}` : `\\u${hex.padStart(4, "0")}`, python: cp > 0xffff ? `\\U${hex.padStart(8, "0")}` : `\\u${hex.padStart(4, "0")}`,
  };
}
export const SYMBOLS = [
  ["→", "right arrow"], ["←", "left arrow"], ["↑", "up arrow"], ["↓", "down arrow"], ["↔", "left right arrow"], ["⇒", "double right arrow, implies"], ["⇐", "double left arrow"], ["⇔", "if and only if"], ["↩", "return arrow"], ["↻", "clockwise, refresh"],
  ["✓", "check mark"], ["✔", "heavy check mark"], ["✗", "ballot x, cross"], ["✘", "heavy ballot x"], ["•", "bullet"], ["◦", "white bullet"], ["…", "ellipsis"], ["·", "middle dot"], ["—", "em dash"], ["–", "en dash"],
  ["‘", "left single quote"], ["’", "right single quote, apostrophe"], ["“", "left double quote"], ["”", "right double quote"], ["«", "left guillemet"], ["»", "right guillemet"], ["§", "section"], ["¶", "pilcrow, paragraph"], ["†", "dagger"], ["‡", "double dagger"],
  ["©", "copyright"], ["®", "registered"], ["™", "trade mark"], ["°", "degree"], ["′", "prime, minutes, feet"], ["″", "double prime, seconds, inches"], ["‰", "per mille"], ["№", "numero"], ["℃", "degrees celsius"], ["℉", "degrees fahrenheit"],
  ["×", "multiply, times"], ["÷", "divide"], ["±", "plus minus"], ["∓", "minus plus"], ["≠", "not equal"], ["≈", "approximately equal"], ["≡", "identical, congruent"], ["≤", "less than or equal"], ["≥", "greater than or equal"], ["≪", "much less than"],
  ["≫", "much greater than"], ["∞", "infinity"], ["√", "square root"], ["∛", "cube root"], ["∑", "sum, sigma"], ["∏", "product"], ["∫", "integral"], ["∂", "partial derivative"], ["∇", "nabla, gradient"], ["∆", "increment, delta"],
  ["∈", "element of"], ["∉", "not an element of"], ["⊂", "subset of"], ["⊆", "subset of or equal"], ["∪", "union"], ["∩", "intersection"], ["∅", "empty set"], ["∀", "for all"], ["∃", "there exists"], ["¬", "not"],
  ["∧", "logical and"], ["∨", "logical or"], ["⊕", "xor, circled plus"], ["⊤", "top, true"], ["⊥", "bottom, false, perpendicular"], ["∘", "compose, ring"], ["⌊", "left floor"], ["⌋", "right floor"], ["⌈", "left ceiling"], ["⌉", "right ceiling"],
  ["½", "one half"], ["⅓", "one third"], ["¼", "one quarter"], ["¾", "three quarters"], ["²", "superscript two, squared"], ["³", "superscript three, cubed"], ["¹", "superscript one"], ["ⁿ", "superscript n"], ["₀", "subscript zero"], ["₁", "subscript one"],
  ["α", "alpha"], ["β", "beta"], ["γ", "gamma"], ["δ", "delta"], ["ε", "epsilon"], ["θ", "theta"], ["λ", "lambda"], ["μ", "mu, micro"], ["π", "pi"], ["σ", "sigma"],
  ["τ", "tau"], ["φ", "phi"], ["ω", "omega"], ["Ω", "capital omega, ohm"], ["Σ", "capital sigma"], ["Δ", "capital delta"], ["Π", "capital pi"], ["Λ", "capital lambda"], ["Ψ", "capital psi"], ["Φ", "capital phi"],
  ["€", "euro"], ["£", "pound"], ["¥", "yen, yuan"], ["¢", "cent"], ["₹", "rupee"], ["₩", "won"], ["₽", "ruble"], ["₿", "bitcoin"], ["¤", "currency"], ["$", "dollar"],
  ["─", "box horizontal"], ["│", "box vertical"], ["┌", "box top left"], ["┐", "box top right"], ["└", "box bottom left"], ["┘", "box bottom right"], ["├", "box tee right"], ["┤", "box tee left"], ["┼", "box cross"], ["═", "box double horizontal"],
  ["█", "full block"], ["░", "light shade"], ["▒", "medium shade"], ["▓", "dark shade"], ["■", "black square"], ["□", "white square"], ["▲", "black up triangle"], ["▼", "black down triangle"], ["◆", "black diamond"], ["○", "white circle"],
  ["●", "black circle"], ["★", "black star"], ["☆", "white star"], ["♠", "spade"], ["♥", "heart"], ["♦", "diamond suit"], ["♣", "club"], ["♪", "music note"], ["⌘", "command key"], ["⌥", "option key"],
  ["⇧", "shift key"], ["⌃", "control key"], ["⏎", "return key"], ["⌫", "backspace key"], ["⇥", "tab key"], ["⎋", "escape key"], [" ", "non-breaking space"], ["​", "zero width space"], [" ", "thin space"], ["­", "soft hyphen"],
];

/* ---------- Markdown ---------- */
export function toggleCheckbox(line) {
  const m = /^(\s*(?:[-*+]|\d+[.)])\s+)\[( |x|X)\]\s?(.*)$/.exec(line);
  if (m) return `${m[1]}[${m[2] === " " ? "x" : " "}] ${m[3]}`;
  const li = /^(\s*(?:[-*+]|\d+[.)])\s+)(.*)$/.exec(line);
  if (li) return `${li[1]}[ ] ${li[2]}`;
  const ind = /^\s*/.exec(line)[0];
  return `${ind}- [ ] ${line.trim()}`;
}
export function markdownTable(cols, rows) {
  cols = Math.max(1, Math.min(20, cols)); rows = Math.max(1, Math.min(100, rows));
  const head = Array.from({ length: cols }, (_, i) => `Column ${i + 1}`);
  const line = (cells) => "| " + cells.join(" | ") + " |";
  return [line(head), line(head.map((h) => "-".repeat(h.length))), ...Array.from({ length: rows }, () => line(head.map((h) => " ".repeat(h.length))))].join("\n");
}
export function headingLines(text) {
  const out = []; let fence = false;
  text.split("\n").forEach((l, i) => {
    if (/^\s*(```|~~~)/.test(l)) fence = !fence;
    else if (!fence && /^#{1,6}\s/.test(l)) out.push(i + 1);
  });
  return out;
}

/* ---------- HTML ---------- */
const VOID = new Set("area base br col embed hr img input link meta param source track wbr".split(" "));
/** Open and close tags as offsets: [{name, open: [s, e], close: [s, e] | null}] (comments, scripts and styles skipped). */
export function scanTags(text) {
  const out = [], stack = [];
  const re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w:-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/g;
  let m;
  while ((m = re.exec(text))) {
    if (m[0].startsWith("<!--")) continue;
    const [all, slash, name, , self] = m, lname = name.toLowerCase(), s = m.index, e = s + all.length;
    if (slash) {
      for (let k = stack.length - 1; k >= 0; k--) if (stack[k].name === lname) { stack[k].close = [s, e]; stack.length = k; break; }
    } else if (!self && !VOID.has(lname)) {
      const t = { name: lname, open: [s, e], close: null };
      out.push(t); stack.push(t);
      if (lname === "script" || lname === "style") { // skip their contents
        const end = text.toLowerCase().indexOf(`</${lname}`, e);
        if (end >= 0) { re.lastIndex = end; }
      }
    }
  }
  return out.filter((t) => t.close);
}
export function enclosingTag(text, offset) {
  let best = null;
  for (const t of scanTags(text)) if (t.open[0] <= offset && offset <= t.close[1] && (!best || t.open[0] >= best.open[0])) best = t;
  return best;
}

/* ---------- JavaScript ---------- */
export function requireToImport(text) {
  return text.split("\n").map((l) => {
    let m;
    if ((m = /^(\s*)(?:const|let|var)\s+([\w$]+)\s*=\s*require\((["'`])([^"'`]+)\3\)(\.default)?;?\s*$/.exec(l))) return `${m[1]}import ${m[2]} from "${m[4]}";`;
    if ((m = /^(\s*)(?:const|let|var)\s+\{([^}]*)\}\s*=\s*require\((["'`])([^"'`]+)\3\);?\s*$/.exec(l))) {
      const names = m[2].split(",").map((s) => s.trim()).filter(Boolean).map((s) => s.replace(/^([\w$]+)\s*:\s*([\w$]+)$/, "$1 as $2"));
      return `${m[1]}import { ${names.join(", ")} } from "${m[4]}";`;
    }
    if ((m = /^(\s*)(?:const|let|var)\s+([\w$]+)\s*=\s*require\((["'`])([^"'`]+)\3\)\.([\w$]+);?\s*$/.exec(l))) return `${m[1]}import { ${m[5] === m[2] ? m[2] : `${m[5]} as ${m[2]}`} } from "${m[4]}";`;
    if ((m = /^(\s*)require\((["'`])([^"'`]+)\2\);?\s*$/.exec(l))) return `${m[1]}import "${m[3]}";`;
    return l;
  }).join("\n");
}
/** Sort the import statements at the top of a file: packages first, then relative paths, each A to Z. */
export function sortImports(text) {
  const lines = text.split("\n");
  let i = 0; const head = [];
  while (i < lines.length && (/^\s*$/.test(lines[i]) || /^\s*(\/\/|\/\*|\*|#!|["']use )/.test(lines[i]))) head.push(lines[i++]);
  const stmts = [];
  while (i < lines.length && /^\s*import\b/.test(lines[i])) {
    let s = lines[i++];
    while (!/(from\s*["'`][^"'`]+["'`]|^\s*import\s*["'`][^"'`]+["'`])\s*;?\s*$/.test(s) && i < lines.length) s += "\n" + lines[i++];
    stmts.push(s);
    while (i < lines.length && /^\s*$/.test(lines[i]) && /^\s*import\b/.test(lines[i + 1] || "")) i++; // blank lines between imports
  }
  if (stmts.length < 2) return text;
  const spec = (s) => (/["'`]([^"'`]+)["'`]\s*;?\s*$/.exec(s) || [, ""])[1];
  const rank = (s) => (/^\s*import\s*["'`]/.test(s) ? 0 : spec(s).startsWith(".") ? 2 : 1); // side-effect imports stay first
  const sorted = stmts.map((s, k) => ({ s, k })).sort((a, b) => rank(a.s) - rank(b.s) || (rank(a.s) ? coll.compare(spec(a.s), spec(b.s)) : a.k - b.k)).map((x) => x.s);
  return [...head, ...sorted, ...lines.slice(i)].join("\n");
}

/* ---------- Python ---------- */
/** Move the top-level code after the last def, class or import under if __name__ == "__main__". */
export function addMainGuard(text, indent = "    ") {
  if (/^if\s+__name__\s*==\s*["']__main__["']\s*:/m.test(text)) return null;
  const lines = text.replace(/\n+$/, "").split("\n");
  const blocks = []; // [start, end) of each top-level statement with the lines that belong to it
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l.trim() || /^\s/.test(l)) { if (blocks.length) blocks[blocks.length - 1].end = i + 1; continue; }
    blocks.push({ start: i, end: i + 1, kind: /^(async\s+def|def|class|@)\b|^@/.test(l) ? "def" : /^(import|from)\s/.test(l) ? "import" : /^#/.test(l) ? "comment" : "code" });
  }
  let k = blocks.length;
  while (k > 0 && (blocks[k - 1].kind === "code" || blocks[k - 1].kind === "comment")) k--;
  while (k < blocks.length && blocks[k].kind === "comment") k++;
  const hasMain = /^(async\s+)?def\s+main\s*\(/m.test(text);
  if (k === blocks.length) return text.replace(/\n*$/, "") + `\n\n\nif __name__ == "__main__":\n${indent}${hasMain ? "main()" : "pass"}\n`;
  const from = blocks[k].start, body = lines.slice(from).map((l) => (l.trim() ? indent + l : "")).join("\n").replace(/\n+$/, "");
  return lines.slice(0, from).join("\n").replace(/\n*$/, "") + `\n\n\nif __name__ == "__main__":\n${body}\n`;
}

/* ---------- docs ---------- */
export function docsUrl(lang, word) {
  const q = encodeURIComponent(word);
  const by = {
    python: `https://docs.python.org/3/search.html?q=${q}`, javascript: `https://developer.mozilla.org/en-US/search?q=${q}`, typescript: `https://developer.mozilla.org/en-US/search?q=${q}`,
    html: `https://developer.mozilla.org/en-US/search?q=${q}`, css: `https://developer.mozilla.org/en-US/search?q=${q}`, scss: `https://developer.mozilla.org/en-US/search?q=${q}`,
    rust: `https://doc.rust-lang.org/std/?search=${q}`, go: `https://pkg.go.dev/search?q=${q}`, lua: `https://www.lua.org/manual/5.4/manual.html#pdf-${word}`,
    java: `https://docs.oracle.com/en/java/javase/21/docs/api/search.html?q=${q}`, csharp: `https://learn.microsoft.com/en-us/search/?terms=${q}`, php: `https://www.php.net/manual-lookup.php?pattern=${q}`,
    ruby: `https://ruby-doc.org/search.html?q=${q}`, kotlin: `https://kotlinlang.org/docs/home.html?q=${q}`, sql: `https://www.sqlite.org/search?s=d&q=${q}`,
  };
  return by[lang] || `https://duckduckgo.com/?q=${encodeURIComponent(lang + " " + word)}`;
}

/* =====================================================================
 * Commands
 * ===================================================================== */
export function createEditKit(A) {
  const { h, toast } = A;
  const MARK_COLORS = 6;
  let marks = new Map(); // word -> colour index
  let markDecos = null, markHooked = false, markTimer = 0;

  function need({ write = true } = {}) {
    const editor = A.editor, model = editor?.getModel();
    if (!model) { toast("Open a file first.", "warn"); return null; }
    if (write && editor.getOption(A.monaco.editor.EditorOption.readOnly)) { toast("This file is read-only right now.", "warn"); return null; }
    return { editor, model, lang: model.getLanguageId() };
  }
  const Range = (...a) => new A.monaco.Range(...a);
  function edit(editor, edits, label) {
    editor.pushUndoStop(); editor.executeEdits("dexna-editkit", edits); editor.pushUndoStop();
    editor.focus();
    if (label) A.setStatusFlash(label);
  }
  /** Whole lines covered by the selections, or the whole file when nothing is selected. */
  function lineRanges(editor, model) {
    const sels = editor.getSelections().filter((s) => !s.isEmpty());
    if (!sels.length) return { ranges: [model.getFullModelRange()], partial: false };
    return { ranges: sels.map((s) => model.validateRange(Range(s.startLineNumber, 1, s.endColumn === 1 && s.endLineNumber > s.startLineNumber ? s.endLineNumber - 1 : s.endLineNumber, Infinity))), partial: true };
  }
  function mapLines(fn, label) {
    const c = need(); if (!c) return;
    const { ranges, partial } = lineRanges(c.editor, c.model);
    let changed = 0;
    const edits = ranges.map((range) => {
      const before = c.model.getValueInRange(range).split(/\r?\n/);
      const tail = !partial && before.length > 1 && before[before.length - 1] === ""; // keep the file's final newline out of the filter
      const after = tail ? [...fn(before.slice(0, -1)), ""] : fn(before);
      changed += Math.abs(before.length - after.length) || after.filter((l, i) => l !== before[i]).length;
      return { range, text: after.join("\n") };
    });
    edit(c.editor, edits, `${label}${partial ? " (selection)" : ""}`);
    return changed;
  }
  function selectedOrWord(editor, model) {
    const s = editor.getSelection();
    if (!s.isEmpty()) return { text: model.getValueInRange(s), range: s };
    const w = model.getWordAtPosition(s.getStartPosition());
    return w ? { text: w.word, range: Range(s.startLineNumber, w.startColumn, s.startLineNumber, w.endColumn) } : null;
  }
  const copy = async (text, what) => {
    try { await navigator.clipboard.writeText(text); A.setStatusFlash(`Copied ${what}`); }
    catch (_) { toast("The browser did not allow copying to the clipboard.", "warn"); }
  };
  const readClip = async () => { try { return await navigator.clipboard.readText(); } catch (_) { return null; } };
  const reveal = (editor, line, col = 1) => { editor.setPosition({ lineNumber: line, column: col }); editor.revealLineInCenterIfOutsideViewport(line); editor.focus(); };
  function infoModal(title, rows, extra) {
    const node = h("div", { class: "modal ek-info" },
      h("div", { class: "modal-head" }, title),
      h("div", { class: "modal-body" },
        h("table", { class: "ek-table" }, ...rows.map(([k, v]) => h("tr", {}, h("td", { class: "muted" }, k), h("td", {}, h("code", {}, String(v)))))),
        extra || null),
      h("div", { class: "modal-foot" }, h("button", { class: "btn primary", onclick: () => A.closeModal() }, "Close")));
    A.openModal(node);
    node.querySelector(".btn.primary").focus();
  }

  /* ---------- coloured word highlights ---------- */
  function refreshMarks() {
    const editor = A.editor, model = editor?.getModel();
    if (!model) return;
    const decos = [];
    for (const [word, ci] of marks) {
      for (const m of model.findMatches(word, false, false, true, /^\w+$/.test(word) ? "`~!@#$%^&*()-=+[{]}\\|;:'\",.<>/? \t" : null, false, 2000))
        decos.push({ range: m.range, options: { inlineClassName: `ek-mark ek-mark-${ci}`, overviewRuler: { color: getComputedStyle(document.documentElement).getPropertyValue(`--ek-mark-${ci}`).trim() || "#888", position: 4 } } });
    }
    if (!markDecos) markDecos = editor.createDecorationsCollection(decos); else markDecos.set(decos);
  }
  function hookMarks() {
    if (markHooked || !A.editor) return;
    markHooked = true;
    A.editor.onDidChangeModelContent(() => { clearTimeout(markTimer); markTimer = setTimeout(refreshMarks, 150); });
    A.editor.onDidChangeModel(() => { markDecos?.clear(); markDecos = null; refreshMarks(); });
  }

  /* ---------- pickers ---------- */
  function pickProjectFile(placeholder, filter, run) {
    const cur = A.currentPath();
    const files = [...Object.keys(A.project.files), ...Object.keys(A.assetFiles?.() || {})].filter((f) => f !== cur && (!filter || filter(f))).sort();
    if (!files.length) return toast("There are no other files to pick.", "info");
    A.quickPick({
      placeholder,
      source: (q) => files.map((f) => ({ f, m: A.fuzzy(q, f) })).filter((x) => x.m).sort((a, b) => b.m.score - a.m.score)
        .map(({ f, m }) => ({ iconHtml: A.fileIconSvg(f), label: f, labelHtml: A.highlight(f, m.idx), run: () => run(f) })),
    });
  }
  const relFrom = (f) => { const cur = A.currentPath(); return cur ? A.ws.relPath(cur, f) : f; };

  const commands = [
    { id: "ek-seq", label: "Insert Number Sequence at Cursors…", cat: "Edit", run: async () => {
      const c = need(); if (!c) return;
      const sels = [...c.editor.getSelections()].sort((a, b) => a.startLineNumber - b.startLineNumber || a.startColumn - b.startColumn);
      const spec = await A.promptDialog({ title: "Number sequence", message: `One value per cursor (${sels.length}). Start and step, e.g. "1", "0, 5", "001" (zero padded) or "a" (letters).`, value: "1, 1", okLabel: "Insert" });
      if (spec == null) return;
      const vals = sequence(sels.length, spec);
      edit(c.editor, sels.map((s, i) => ({ range: s, text: vals[i], forceMoveMarkers: true })), `Inserted ${vals[0]} to ${vals[vals.length - 1]}`);
    } },
    { id: "ek-quotes", label: "Toggle Quotes at Cursor (' \" `)", cat: "Edit", run: () => {
      const c = need(); if (!c) return;
      const pos = c.editor.getPosition(), line = c.model.getLineContent(pos.lineNumber);
      const r = toggleQuotes(line, pos.column, c.lang);
      if (!r) return toast("Put the cursor inside a quoted string.", "info");
      edit(c.editor, [{ range: Range(pos.lineNumber, 1, pos.lineNumber, line.length + 1), text: r.line }], "Switched quotes");
      c.editor.setPosition(pos);
    } },
    { id: "ek-swap", label: "Swap the Two Selections", cat: "Edit", run: () => {
      const c = need(); if (!c) return;
      const sels = c.editor.getSelections().filter((s) => !s.isEmpty());
      if (sels.length !== 2) return toast("Select two pieces of text first (hold Alt and drag, or Ctrl+D).", "info");
      const [a, b] = sels.map((s) => c.model.getValueInRange(s));
      edit(c.editor, [{ range: sels[0], text: b }, { range: sels[1], text: a }], "Swapped");
    } },
    { id: "ek-rotate", label: "Rotate Selections (each moves to the next cursor)", cat: "Edit", run: () => {
      const c = need(); if (!c) return;
      const sels = c.editor.getSelections().filter((s) => !s.isEmpty()).sort((a, b) => a.startLineNumber - b.startLineNumber || a.startColumn - b.startColumn);
      if (sels.length < 2) return toast("Select two or more pieces of text first.", "info");
      const texts = sels.map((s) => c.model.getValueInRange(s));
      edit(c.editor, sels.map((s, i) => ({ range: s, text: texts[(i - 1 + texts.length) % texts.length] })), `Rotated ${sels.length} selections`);
    } },
    { id: "ek-stats", label: "Selection Statistics (words, characters, numbers)", cat: "Text", run: () => {
      const c = need({ write: false }); if (!c) return;
      const sels = c.editor.getSelections().filter((s) => !s.isEmpty());
      const text = sels.length ? sels.map((s) => c.model.getValueInRange(s)).join("\n") : c.model.getValue();
      const s = textStats(text), fmt = (n) => n.toLocaleString();
      const rows = [["Lines", fmt(s.lines)], ["Words", fmt(s.words)], ["Different words", fmt(s.uniqueWords)], ["Characters", fmt(s.chars)], ["Characters without spaces", fmt(s.charsNoSpaces)],
        ["Bytes (UTF-8)", fmt(s.bytes)], ["Longest line", `${s.longestLine} characters`], ["Sentences", fmt(s.sentences)], ["Reading time", s.readingMinutes < 1 ? "under a minute" : `about ${Math.round(s.readingMinutes)} min`]];
      if (s.numbers) rows.push(["Numbers", fmt(s.numbers)], ["Their sum", String(+s.sum.toFixed(10))], ["Their average", String(+(s.sum / s.numbers).toFixed(6))]);
      infoModal(sels.length ? "Selection statistics" : `Statistics for ${A.currentPath()}`, rows);
    } },
    { id: "ek-copy-dedent", label: "Copy Without Indentation", cat: "Edit", run: () => {
      const c = need({ write: false }); if (!c) return;
      const s = c.editor.getSelection();
      const range = s.isEmpty() ? Range(s.startLineNumber, 1, s.startLineNumber, Infinity) : Range(s.startLineNumber, 1, s.endLineNumber, s.endColumn);
      copy(dedent(c.model.getValueInRange(c.model.validateRange(range))), "without indentation");
    } },
    { id: "ek-copy-ref", label: "Copy Path and Line Number (file:line)", cat: "Edit", run: () => {
      const c = need({ write: false }); if (!c) return;
      const s = c.editor.getSelection(), end = s.endColumn === 1 && s.endLineNumber > s.startLineNumber ? s.endLineNumber - 1 : s.endLineNumber;
      copy(`${A.currentPath()}:${s.startLineNumber}${end > s.startLineNumber ? "-" + end : ""}`, "the location");
    } },
    { id: "ek-log", label: "Log Selected Expression (debug print on the next line)", cat: "Run", run: () => {
      const c = need(); if (!c) return;
      const sel = selectedOrWord(c.editor, c.model);
      if (!sel || !sel.text.trim()) return toast("Select a variable or expression, or put the cursor on a name.", "info");
      const expr = sel.text.trim().replace(/\s+/g, " ");
      const code = logLine(c.lang, expr);
      if (!code) return toast(`Logging is not set up for ${A.langName(c.lang)} yet.`, "info");
      const ln = sel.range.endLineNumber, text = c.model.getLineContent(ln);
      let ind = /^\s*/.exec(text)[0];
      const opts = c.model.getOptions(), unit = opts.insertSpaces ? " ".repeat(opts.tabSize) : "\t";
      if (/[:{(\[]\s*$/.test(text) || /\b(then|do)\s*$/.test(text)) ind += unit;
      edit(c.editor, [{ range: Range(ln, text.length + 1, ln, text.length + 1), text: "\n" + ind + code }], "Added a debug line");
      c.editor.setPosition({ lineNumber: ln + 1, column: ind.length + code.length + 1 });
    } },
    { id: "ek-rm-logs", label: "Remove Debug Logs in This File", cat: "Run", run: async () => {
      const c = need(); if (!c) return;
      const lines = c.model.getLinesContent(), hits = lines.map((l, i) => (isDebugLog(l, c.lang) ? i + 1 : 0)).filter(Boolean);
      if (!hits.length) return toast("No debug log lines found in this file.", "info");
      const ok = await A.confirmDialog({ title: "Remove debug logs", message: `Remove ${hits.length} line${hits.length > 1 ? "s" : ""} (${hits.slice(0, 8).join(", ")}${hits.length > 8 ? ", …" : ""})? Undo with Ctrl+Z.`, okLabel: "Remove" });
      if (!ok) return;
      edit(c.editor, hits.reverse().map((ln) => ({ range: ln < c.model.getLineCount() ? Range(ln, 1, ln + 1, 1) : Range(ln - 1, Infinity, ln, Infinity), text: "" })).map((e) => ({ ...e, range: c.model.validateRange(e.range) })), `Removed ${hits.length} debug lines`);
    } },
    { id: "ek-mark", label: "Highlight Word Everywhere (toggle a colour mark)", cat: "Edit", run: () => {
      const c = need({ write: false }); if (!c) return;
      const sel = selectedOrWord(c.editor, c.model);
      if (!sel || !sel.text.trim() || sel.text.includes("\n")) return toast("Put the cursor on a word, or select some text on one line.", "info");
      hookMarks();
      if (marks.has(sel.text)) marks.delete(sel.text);
      else { const used = new Set(marks.values()); let ci = 0; while (used.has(ci) && ci < MARK_COLORS - 1) ci++; marks.set(sel.text, used.size >= MARK_COLORS ? marks.size % MARK_COLORS : ci); }
      refreshMarks();
      A.setStatusFlash(marks.has(sel.text) ? `Highlighted "${sel.text}"` : `Removed the highlight from "${sel.text}"`);
    } },
    { id: "ek-mark-clear", label: "Clear Word Highlights", cat: "Edit", run: () => { marks.clear(); refreshMarks(); A.setStatusFlash("Cleared highlights"); } },
    { id: "ek-keep", label: "Keep Only Lines Matching…", cat: "Text", run: async () => {
      const v = await A.promptDialog({ title: "Keep lines matching", message: "Text or a regular expression (/like this/i). Works on the selected lines, or the whole file.", okLabel: "Keep" });
      if (!v) return;
      const re = toRegex(v);
      mapLines((l) => l.filter((x) => re.test(x)), `Kept lines matching ${v}`);
    } },
    { id: "ek-drop", label: "Remove Lines Matching…", cat: "Text", run: async () => {
      const v = await A.promptDialog({ title: "Remove lines matching", message: "Text or a regular expression (/like this/i). Works on the selected lines, or the whole file.", okLabel: "Remove" });
      if (!v) return;
      const re = toRegex(v);
      mapLines((l) => l.filter((x) => !re.test(x)), `Removed lines matching ${v}`);
    } },
    { id: "ek-prefix", label: "Add Text to the Start of Each Line…", cat: "Text", run: async () => {
      const v = await A.promptDialog({ title: "Add to the start of each line", message: "Blank lines are left alone. Spaces count.", value: "- ", okLabel: "Add", raw: true });
      if (v == null || v === "") return;
      mapLines((l) => l.map((x) => (x.trim() ? v + x : x)), "Added to each line");
    } },
    { id: "ek-suffix", label: "Add Text to the End of Each Line…", cat: "Text", run: async () => {
      const v = await A.promptDialog({ title: "Add to the end of each line", message: "Blank lines are left alone. Spaces count.", value: ",", okLabel: "Add", raw: true });
      if (v == null || v === "") return;
      mapLines((l) => l.map((x) => (x.trim() ? x.replace(/\s+$/, "") + v : x)), "Added to each line");
    } },
    { id: "ek-sort-col", label: "Sort Lines by Column…", cat: "Text", run: async () => {
      const v = await A.promptDialog({ title: "Sort by column", message: "Column number, then \"desc\" for largest first. Columns are split by tabs, |, ;, commas or runs of spaces.", value: "2", okLabel: "Sort" });
      if (!v) return;
      mapLines((l) => sortByColumn(l, v), `Sorted by column ${v}`);
    } },
    { id: "ek-texttable", label: "Format as a Text Table (from CSV, TSV or columns)", cat: "Text", run: () => mapLines((l) => textTable(l.join("\n")).split("\n"), "Made a text table") },
    { id: "ek-select-re", label: "Select All Matches of a Regular Expression…", cat: "Edit", run: async () => {
      const c = need({ write: false }); if (!c) return;
      const scope = c.editor.getSelections().filter((s) => !s.isEmpty());
      const v = await A.promptDialog({ title: "Select all matches", message: `A regular expression. Every match ${scope.length ? "inside the selection " : ""}gets its own cursor, so you can edit them together.`, value: "\\d+", okLabel: "Select" });
      if (!v) return;
      let found;
      try { new RegExp(v); found = c.model.findMatches(v, scope.length ? scope : false, true, true, null, false, 5000); } catch (e) { return toast("That is not a valid regular expression: " + e.message, "error"); }
      if (!found.length) return toast("No matches.", "info");
      c.editor.setSelections(found.map((m) => new A.monaco.Selection(m.range.startLineNumber, m.range.startColumn, m.range.endLineNumber, m.range.endColumn)));
      c.editor.revealRangeInCenterIfOutsideViewport(found[0].range); c.editor.focus();
      A.setStatusFlash(`${found.length} match${found.length > 1 ? "es" : ""} selected`);
    } },
    { id: "ek-char", label: "Show Character Info at Cursor", cat: "Text", run: () => {
      const c = need({ write: false }); if (!c) return;
      const s = c.editor.getSelection(), line = c.model.getLineContent(s.startLineNumber);
      let ch = s.isEmpty() ? String.fromCodePoint(line.codePointAt(s.startColumn - 1) ?? 10) : [...c.model.getValueInRange(s)][0];
      if (s.isEmpty() && s.startColumn > line.length) ch = "\n";
      const i = charInfo(ch);
      infoModal(`Character ${i.code}`, [["Character", ch === "\n" ? "(end of line)" : /\s|\p{C}/u.test(ch) ? `(${i.kind.toLowerCase()})` : ch], ["Code point", `${i.code} (${i.decimal})`], ["Kind", i.kind], ["UTF-8 bytes", i.utf8], ["UTF-16", i.utf16], ["HTML", i.html], ["JavaScript", i.js], ["Python", i.python]]);
    } },
    { id: "ek-symbol", label: "Insert Symbol… (arrows, math, Greek, box drawing)", cat: "Edit", run: () => {
      const c = need(); if (!c) return;
      A.quickPick({
        placeholder: "Search symbols by name: arrow, check, sigma, euro, box…",
        source: (q) => SYMBOLS.map(([s, n]) => ({ s, n, m: A.fuzzy(q, n) })).filter((x) => x.m).sort((a, b) => b.m.score - a.m.score)
          .map(({ s, n, m }) => ({ label: `${/\s|­|​/.test(s) ? "␣" : s}   ${n}`, labelHtml: `<span class="ek-sym">${A.esc(/\s|­|​/.test(s) ? "␣" : s)}</span> ${A.highlight(n, m.idx)}`, desc: "U+" + s.codePointAt(0).toString(16).toUpperCase().padStart(4, "0"),
            run: () => { const e = A.editor; edit(e, e.getSelections().map((r) => ({ range: r, text: s, forceMoveMarkers: true })), `Inserted ${n}`); } })),
      });
    } },
    { id: "ek-header", label: "Insert File Header Comment", cat: "Edit", run: () => {
      const c = need(); if (!c) return;
      const path = A.currentPath(), cm = commentFor(c.lang), date = new Date().toISOString().slice(0, 10);
      const body = [path.split("/").pop(), "", "What this file does, in a sentence or two.", "", `Created ${date}`];
      const text = cm.line ? body.map((l) => (l ? `${cm.line} ${l}` : cm.line)).join("\n") + "\n\n" : `${cm.block[0]}\n${body.map((l) => (l ? "  " + l : "")).join("\n")}\n${cm.block[1]}\n\n`;
      const first = c.model.getLineContent(1), at = /^#!|^<\?php|^<!doctype/i.test(first) ? 2 : 1;
      edit(c.editor, [{ range: Range(at, 1, at, 1), text: at === 2 && c.model.getLineCount() === 1 ? "\n" + text : text }], "Added a file header");
      const descLine = at + 2;
      c.editor.setSelection(new A.monaco.Selection(descLine, c.model.getLineContent(descLine).indexOf("What") + 1, descLine, c.model.getLineMaxColumn(descLine)));
    } },
    { id: "ek-ins-path", label: "Insert Path to a Project File…", cat: "Edit", run: () => {
      if (!need()) return;
      pickProjectFile("Pick a file: its path relative to this one goes in at the cursor", null, (f) => { const e = A.editor; edit(e, e.getSelections().map((r) => ({ range: r, text: relFrom(f), forceMoveMarkers: true })), `Inserted the path to ${f}`); });
    } },
    { id: "ek-extract-file", label: "Move Selection to a New File…", cat: "Refactor", run: async () => {
      const c = need(); if (!c) return;
      const s = c.editor.getSelection();
      if (s.isEmpty()) return toast("Select the code to move first.", "info");
      const cur = A.currentPath(), dir = cur.includes("/") ? cur.slice(0, cur.lastIndexOf("/") + 1) : "", ext = cur.includes(".") ? cur.slice(cur.lastIndexOf(".")) : "";
      const name = await A.promptDialog({ title: "Move selection to a new file", message: "The selected text is cut from this file and becomes the new file.", value: `${dir}extracted${ext}`, select: [dir.length, dir.length + 9], okLabel: "Move" });
      if (!name) return;
      if (A.project.files[name] != null) return toast(`${name} already exists.`, "error");
      const text = dedent(c.model.getValueInRange(s));
      edit(c.editor, [{ range: s, text: "" }]);
      A.ws.createFile(name, text.endsWith("\n") ? text : text + "\n");
      toast(`Moved ${text.split("\n").length} lines to ${name}`, "ok");
    } },
    { id: "ek-center", label: "Scroll Cursor to the Middle of the Screen", cat: "View", run: () => {
      const c = need({ write: false }); if (!c) return;
      c.editor.revealLineInCenter(c.editor.getPosition().lineNumber); c.editor.focus();
    } },
    { id: "ek-paste-str", label: "Paste as a String Literal (escaped and quoted)", cat: "Edit", run: async () => {
      const c = need(); if (!c) return;
      const t = await readClip();
      if (t == null) return toast("The browser did not allow reading the clipboard.", "warn");
      const lit = c.lang === "sql" ? `'${t.replace(/'/g, "''")}'` : c.lang === "shell" ? `'${t.replace(/'/g, "'\\''")}'` : c.lang === "php" ? JSON.stringify(t).replace(/\$/g, "\\$") : JSON.stringify(t);
      edit(c.editor, c.editor.getSelections().map((r) => ({ range: r, text: lit, forceMoveMarkers: true })), "Pasted as a string");
    } },
    { id: "ek-md-image", label: "Markdown: Insert Image from the Project…", cat: "Text", run: () => {
      if (!need()) return;
      pickProjectFile("Pick an image", (f) => /\.(png|jpe?g|gif|svg|webp|avif|bmp|ico)$/i.test(f), (f) => {
        const e = A.editor, alt = f.split("/").pop().replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ");
        edit(e, e.getSelections().map((r) => ({ range: r, text: `![${e.getModel().getValueInRange(r) || alt}](${relFrom(f).replace(/ /g, "%20")})`, forceMoveMarkers: true })), "Inserted an image");
      });
    } },
    { id: "ek-color", label: "Insert Color… (color picker)", cat: "Edit", run: () => {
      const c = need(); if (!c) return;
      const sel = c.editor.getSelection(), cur = c.model.getValueInRange(sel).trim();
      document.querySelector(".ek-color-input")?.remove();
      const input = h("input", { type: "color", class: "ek-color-input", value: /^#[0-9a-f]{6}$/i.test(cur) ? cur : "#4c8dff" });
      input.style.cssText = "position:fixed;left:50%;top:30%;width:1px;height:1px;opacity:0;pointer-events:none";
      document.body.append(input);
      input.addEventListener("change", () => {
        const e = A.editor; edit(e, [{ range: sel, text: input.value, forceMoveMarkers: true }], `Inserted ${input.value}`); input.remove();
      });
      input.addEventListener("blur", () => setTimeout(() => input.isConnected && !input.matches(":focus") && input.remove(), 60000));
      try { input.showPicker ? input.showPicker() : input.click(); } catch (_) { input.click(); }
    } },
    { id: "ek-diff-sel", label: "Compare the Two Selections", cat: "Edit", run: () => {
      const c = need({ write: false }); if (!c) return;
      const sels = c.editor.getSelections().filter((s) => !s.isEmpty());
      if (sels.length !== 2) return toast("Select two pieces of text first (hold Alt and drag to add the second).", "info");
      const [a, b] = sels.sort((x, y) => x.startLineNumber - y.startLineNumber).map((s) => dedent(c.model.getValueInRange(s)));
      A.showDiff({ original: a, modified: b, language: c.lang, title: "Compare selections", originalLabel: `Lines ${sels[0].startLineNumber}-${sels[0].endLineNumber}`, modifiedLabel: `Lines ${sels[1].startLineNumber}-${sels[1].endLineNumber}` });
    } },
    { id: "ek-words", label: "Word Frequency (most used words, pick one to select it everywhere)", cat: "Text", run: () => {
      const c = need({ write: false }); if (!c) return;
      const s = c.editor.getSelection(), list = wordFrequency(s.isEmpty() ? c.model.getValue() : c.model.getValueInRange(s));
      if (!list.length) return toast("No words here.", "info");
      A.quickPick({
        placeholder: `${list.length} different words, most used first. Pick one to select every place it appears.`,
        source: (q) => list.filter(([w]) => !q || w.toLowerCase().includes(q.toLowerCase())).map(([w, n]) => ({ label: w, desc: `${n}×`, run: () => {
          const e = A.editor, found = e.getModel().findMatches(w, false, false, true, "`~!@#$%^&*()-=+[{]}\\|;:'\",.<>/? \t", false, 5000);
          if (found.length) { e.setSelections(found.map((m) => new A.monaco.Selection(m.range.startLineNumber, m.range.startColumn, m.range.endLineNumber, m.range.endColumn))); e.revealRangeInCenterIfOutsideViewport(found[0].range); e.focus(); }
        } })),
      });
    } },
    { id: "ek-docs", label: "Look Up Word in the Language Docs", cat: "Help", run: () => {
      const c = need({ write: false }); if (!c) return;
      const sel = selectedOrWord(c.editor, c.model);
      if (!sel || !sel.text.trim()) return toast("Put the cursor on a name first.", "info");
      let word = sel.text.trim();
      if (c.lang === "lua" || c.lang === "python") { // include the module: string.format, os.path
        const line = c.model.getLineContent(sel.range.startLineNumber), before = line.slice(0, sel.range.startColumn - 1), m = /([\w.]+\.)$/.exec(before);
        if (m && sel.range.startLineNumber === sel.range.endLineNumber) word = m[1] + word;
      }
      window.open(docsUrl(c.lang, word), "_blank", "noopener");
    } },
    { id: "ek-dup-inc", label: "Duplicate Line and Increment Its Number", cat: "Edit", run: () => {
      const c = need(); if (!c) return;
      const lines = [...new Set(c.editor.getSelections().map((s) => s.endLineNumber))].sort((a, b) => b - a);
      edit(c.editor, lines.map((ln) => { const t = c.model.getLineContent(ln); return { range: Range(ln, t.length + 1, ln, t.length + 1), text: "\n" + incrementLast(t) }; }), "Duplicated with the next number");
      if (lines.length === 1) { const p = c.editor.getPosition(); c.editor.setPosition({ lineNumber: lines[0] + 1, column: p.column }); }
    } },
    { id: "ek-md-check", label: "Markdown: Toggle Checkbox on This Line", cat: "Text", run: () => {
      const c = need(); if (!c) return;
      const lines = [...new Set(c.editor.getSelections().flatMap((s) => Array.from({ length: s.endLineNumber - s.startLineNumber + 1 }, (_, i) => s.startLineNumber + i)))];
      edit(c.editor, lines.map((ln) => { const t = c.model.getLineContent(ln); return { range: Range(ln, 1, ln, t.length + 1), text: t.trim() || lines.length === 1 ? toggleCheckbox(t) : t }; }), "Toggled the checkbox");
    } },
    { id: "ek-md-link", label: "Markdown: Insert Link…", cat: "Text", run: async () => {
      const c = need(); if (!c) return;
      const s = c.editor.getSelection(), text = c.model.getValueInRange(s);
      const clip = await Promise.race([readClip(), new Promise((r) => setTimeout(() => r(null), 400))]);
      const url = await A.promptDialog({ title: "Insert link", message: text ? `Link "${text.slice(0, 60)}" to:` : "Address of the link:", value: clip && /^(https?:|mailto:|\.{0,2}\/|#)\S+$/.test(clip.trim()) ? clip.trim() : "https://", okLabel: "Insert" });
      if (!url) return;
      const label = text || "link text";
      edit(c.editor, [{ range: s, text: `[${label}](${url})`, forceMoveMarkers: true }], "Inserted a link");
      if (!text) c.editor.setSelection(new A.monaco.Selection(s.startLineNumber, s.startColumn + 1, s.startLineNumber, s.startColumn + 1 + label.length));
    } },
    { id: "ek-md-table", label: "Markdown: Insert Table…", cat: "Text", run: async () => {
      const c = need(); if (!c) return;
      const v = await A.promptDialog({ title: "Insert table", message: "Columns by rows, e.g. 3x4.", value: "3x3", okLabel: "Insert" });
      const m = v && /^\s*(\d+)\s*[x×*, ]\s*(\d+)\s*$/i.exec(v);
      if (!m) return v && toast("Write it like 3x4 (columns x rows).", "info");
      const p = c.editor.getPosition(), atStart = p.column === 1;
      edit(c.editor, [{ range: Range(p.lineNumber, p.column, p.lineNumber, p.column), text: (atStart ? "" : "\n\n") + markdownTable(+m[1], +m[2]) + "\n", forceMoveMarkers: true }], "Inserted a table");
      const first = p.lineNumber + (atStart ? 0 : 2);
      c.editor.setSelection(new A.monaco.Selection(first, 3, first, 11));
    } },
    { id: "ek-md-next", label: "Markdown: Go to Next Heading", cat: "Go", run: () => {
      const c = need({ write: false }); if (!c) return;
      const ln = c.editor.getPosition().lineNumber, hs = headingLines(c.model.getValue()), n = hs.find((x) => x > ln) ?? hs[0];
      if (n == null) return toast("This file has no headings.", "info");
      reveal(c.editor, n);
    } },
    { id: "ek-md-prev", label: "Markdown: Go to Previous Heading", cat: "Go", run: () => {
      const c = need({ write: false }); if (!c) return;
      const ln = c.editor.getPosition().lineNumber, hs = headingLines(c.model.getValue()), n = [...hs].reverse().find((x) => x < ln) ?? hs[hs.length - 1];
      if (n == null) return toast("This file has no headings.", "info");
      reveal(c.editor, n);
    } },
    { id: "ek-md-footnote", label: "Markdown: Insert Footnote", cat: "Text", run: () => {
      const c = need(); if (!c) return;
      const text = c.model.getValue(), n = Math.max(0, ...[...text.matchAll(/\[\^(\d+)\]/g)].map((m) => +m[1])) + 1;
      const p = c.editor.getPosition(), lastLn = c.model.getLineCount(), last = c.model.getLineContent(lastLn);
      edit(c.editor, [
        { range: Range(p.lineNumber, p.column, p.lineNumber, p.column), text: `[^${n}]` },
        { range: Range(lastLn, last.length + 1, lastLn, last.length + 1), text: `${!last.trim() ? "" : /^\[\^[^\]]+\]:/.test(last) ? "\n" : "\n\n"}[^${n}]: ` },
      ], `Added footnote ${n}`);
      const end = c.model.getLineCount(); reveal(c.editor, end, c.model.getLineMaxColumn(end));
    } },
    { id: "ek-html-unwrap", label: "HTML: Remove Surrounding Tag (keep what is inside)", cat: "Edit", run: () => {
      const c = need(); if (!c) return;
      const off = c.model.getOffsetAt(c.editor.getPosition()), t = enclosingTag(c.model.getValue(), off);
      if (!t) return toast("Put the cursor inside an element first.", "info");
      const r = (a, b) => { const s = c.model.getPositionAt(a), e = c.model.getPositionAt(b); return Range(s.lineNumber, s.column, e.lineNumber, e.column); };
      edit(c.editor, [{ range: r(...t.close), text: "" }, { range: r(...t.open), text: "" }], `Removed <${t.name}>`);
    } },
    { id: "ek-html-match", label: "HTML: Go to Matching Tag", cat: "Go", run: () => {
      const c = need({ write: false }); if (!c) return;
      const off = c.model.getOffsetAt(c.editor.getPosition()), tags = scanTags(c.model.getValue());
      const inOpen = tags.find((t) => off >= t.open[0] && off <= t.open[1]), inClose = tags.find((t) => off >= t.close[0] && off <= t.close[1]);
      const target = inOpen ? inOpen.close[0] : inClose ? inClose.open[0] : enclosingTag(c.model.getValue(), off)?.open[0];
      if (target == null) return toast("Put the cursor on or inside a tag first.", "info");
      const p = c.model.getPositionAt(target + 1); reveal(c.editor, p.lineNumber, p.column);
    } },
    { id: "ek-js-esm", label: "JavaScript: Convert require() to import", cat: "Refactor", run: () => {
      const c = need(); if (!c) return;
      const before = c.model.getValue(), after = requireToImport(before);
      if (after === before) return toast("No require() lines to convert.", "info");
      edit(c.editor, [{ range: c.model.getFullModelRange(), text: after }], "Converted to import");
    } },
    { id: "ek-js-sort-imports", label: "JavaScript: Sort Import Statements", cat: "Refactor", run: () => {
      const c = need(); if (!c) return;
      const before = c.model.getValue(), after = sortImports(before);
      if (after === before) return toast("The imports are already in order.", "info");
      edit(c.editor, [{ range: c.model.getFullModelRange(), text: after }], "Sorted the imports");
    } },
    { id: "ek-py-main", label: "Python: Put Script Code under if __name__ == \"__main__\"", cat: "Refactor", run: () => {
      const c = need(); if (!c) return;
      if (c.lang !== "python") return toast("This is for Python files.", "info");
      const opts = c.model.getOptions(), after = addMainGuard(c.model.getValue(), opts.insertSpaces ? " ".repeat(opts.tabSize) : "\t");
      if (after == null) return toast("This file already has a main guard.", "info");
      edit(c.editor, [{ range: c.model.getFullModelRange(), text: after }], "Added the main guard");
    } },
  ];
  return { commands, _marks: () => marks };
}
