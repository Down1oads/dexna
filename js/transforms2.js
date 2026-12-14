// More text transforms for "Transform Selection…" (Ctrl+Shift+P, then "Transform"). Each is a plain function of text
// (exported for tests), so it works on the selection, or on the whole file if nothing is selected.
// Entries with insert: true ignore the text and put something new at the cursor.
import { _test } from "./toolbox.js";

const lines = (t) => t.split("\n");
const trimNum = (n, d = 6) => String(+Number(n).toFixed(d));
const words = (s) => s.replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const NUM = /-?\d+(?:\.\d+)?/g;
const nums = (t) => (t.match(NUM) || []).map(Number);
const each = (fn) => (t) => lines(t).map(fn).join("\n");
const bytesOf = (s) => new TextEncoder().encode(s);
const hex = (b) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
const digest = async (algo, text) => hex(new Uint8Array(await crypto.subtle.digest(algo, bytesOf(text))));
const pick = (s, n) => Array.from({ length: n }, () => s[Math.floor(Math.random() * s.length)]).join("");
const rand = (n) => { const a = new Uint32Array(n); crypto.getRandomValues(a); return a; };
const pad = (n, w = 2) => String(n).padStart(w, "0");
const csvRow = (cells) => cells.map((c) => (/[",\n;]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c)).join(",");
function parseCsv(text, delim) {
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === delim) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.length > 1 || r[0] !== "");
}
const guessDelim = (t) => { const first = t.split("\n")[0]; return ["\t", ";", ","].map((d) => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0][0]; };
const scalar = (v) => (v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));

/* ---------- Roman numerals, number words, sizes, Morse, base32 ---------- */
const ROMAN = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
export const toRoman = (n) => { if (!(n > 0 && n < 4000)) return String(n); let r = ""; for (const [v, s] of ROMAN) while (n >= v) { r += s; n -= v; } return r; };
export const fromRoman = (s) => { let n = 0; s = s.toUpperCase(); for (const [v, r] of ROMAN) while (s.startsWith(r)) { n += v; s = s.slice(r.length); } return s ? NaN : n; };
const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
export function numberWords(n) {
  if (!Number.isInteger(n)) return String(n);
  if (n < 0) return "minus " + numberWords(-n);
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? "-" + ONES[n % 10] : "");
  if (n < 1000) return ONES[Math.floor(n / 100)] + " hundred" + (n % 100 ? " and " + numberWords(n % 100) : "");
  for (const [v, w] of [[1e12, "trillion"], [1e9, "billion"], [1e6, "million"], [1e3, "thousand"]]) if (n >= v) return numberWords(Math.floor(n / v)) + " " + w + (n % v ? (n % v < 100 ? " and " : " ") + numberWords(n % v) : "");
  return String(n);
}
export const ordinal = (n) => { const m = n % 100, s = ["th", "st", "nd", "rd"]; return n + (s[(m - 20) % 10] || s[m] || s[0]); };
export const humanSize = (b) => { const u = ["B", "KB", "MB", "GB", "TB", "PB"]; let i = 0; while (Math.abs(b) >= 1024 && i < u.length - 1) { b /= 1024; i++; } return (i ? trimNum(b, 2) : String(b)) + " " + u[i]; };
export const parseSize = (s) => { const m = /^\s*([\d.]+)\s*([kmgtp]?)i?b?\s*$/i.exec(s); return m ? Math.round(parseFloat(m[1]) * 1024 ** (m[2] ? "kmgtp".indexOf(m[2].toLowerCase()) + 1 : 0)) : NaN; };
const MORSE = { a: ".-", b: "-...", c: "-.-.", d: "-..", e: ".", f: "..-.", g: "--.", h: "....", i: "..", j: ".---", k: "-.-", l: ".-..", m: "--", n: "-.", o: "---", p: ".--.", q: "--.-", r: ".-.", s: "...", t: "-", u: "..-", v: "...-", w: ".--", x: "-..-", y: "-.--", z: "--..", 0: "-----", 1: ".----", 2: "..---", 3: "...--", 4: "....-", 5: ".....", 6: "-....", 7: "--...", 8: "---..", 9: "----.", ".": ".-.-.-", ",": "--..--", "?": "..--..", "!": "-.-.--", "/": "-..-.", "-": "-....-", ":": "---...", "'": ".----." };
const UNMORSE = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k]));
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32(bytes) { let bits = "", out = ""; for (const b of bytes) bits += b.toString(2).padStart(8, "0"); for (let i = 0; i < bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5).padEnd(5, "0"), 2)]; return out + "=".repeat((8 - (out.length % 8)) % 8); }
export function unbase32(s) { let bits = ""; for (const c of s.replace(/=+$/, "").replace(/\s+/g, "").toUpperCase()) { const i = B32.indexOf(c); if (i < 0) throw new Error("That is not Base32"); bits += i.toString(2).padStart(5, "0"); } const out = []; for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2)); return new TextDecoder().decode(Uint8Array.from(out)); }
const b64url = (s) => { let bin = ""; for (const b of bytesOf(s)) bin += String.fromCharCode(b); return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const unb64url = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));

/* ---------- JSON helpers ---------- */
export function toYaml(v, ind = 0) {
  const sp = "  ".repeat(ind);
  const str = (s) => (s === "" || /^[\s>|*&!%@`#,\[\]{}'"?:-]|[:#]\s|\s$|^(true|false|null|yes|no|~|[-+]?[\d.]+(e[-+]?\d+)?)$/i.test(s) || /\n/.test(s) ? JSON.stringify(s) : s);
  if (v === null) return "null";
  if (typeof v === "string") return str(v);
  if (typeof v !== "object") return String(v);
  if (Array.isArray(v)) {
    if (!v.length) return "[]";
    return v.map((x) => { if (x && typeof x === "object" && (Array.isArray(x) ? x.length : Object.keys(x).length)) { const inner = toYaml(x, ind + 1).split("\n"); return `${sp}- ${inner[0].trimStart()}` + (inner.length > 1 ? "\n" + inner.slice(1).join("\n") : ""); } return `${sp}- ${toYaml(x, ind + 1)}`; }).join("\n");
  }
  const keys = Object.keys(v);
  if (!keys.length) return "{}";
  return keys.map((k) => { const x = v[k], key = str(k); if (x && typeof x === "object" && (Array.isArray(x) ? x.length : Object.keys(x).length)) return `${sp}${key}:\n${toYaml(x, ind + 1)}`; return `${sp}${key}: ${toYaml(x, ind + 1)}`; }).join("\n");
}
export function flatten(v, prefix = "", out = {}) {
  if (v && typeof v === "object") { const e = Array.isArray(v) ? v.map((x, i) => [i, x]) : Object.entries(v); if (!e.length && prefix) out[prefix] = Array.isArray(v) ? [] : {}; for (const [k, x] of e) flatten(x, prefix ? `${prefix}.${k}` : String(k), out); } else out[prefix] = v;
  return out;
}
const mapKeys = (v, fn) => (Array.isArray(v) ? v.map((x) => mapKeys(x, fn)) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [fn(k), mapKeys(x, fn)])) : v);
const dropNulls = (v) => (Array.isArray(v) ? v.map(dropNulls) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null).map(([k, x]) => [k, dropNulls(x)])) : v);
const sortKeys = (v) => (Array.isArray(v) ? v.map(sortKeys) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])) : v);
const stripJsComments = (t) => t.replace(/("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (m, s) => s || "");
const frac = (n) => String(Math.round(n * 100) / 100);

const T = (group, id, label, desc, run, extra) => ({ id, group, label, desc, run, ...extra });

export const MORE = [
  /* ---------------------------------------------------------------- Case */
  T("Case", "case-swap", "Swap case", "Hello World becomes hELLO wORLD", (t) => [...t].map((c) => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase())).join("")),
  T("Case", "case-dot", "dot.case", "Hello World becomes hello.world", each((l) => words(l).map((w) => w.toLowerCase()).join("."))),
  T("Case", "case-path", "path/case", "Hello World becomes hello/world", each((l) => words(l).map((w) => w.toLowerCase()).join("/"))),
  T("Case", "case-train", "Train-Case", "hello world becomes Hello-World", each((l) => words(l).map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join("-"))),
  T("Case", "case-words", "Plain lowercase words", "helloWorld_FOO becomes hello world foo", each((l) => words(l).map((w) => w.toLowerCase()).join(" "))),
  T("Case", "case-alt", "aLtErNaTiNg case", "Letters take turns", (t) => { let i = 0; return [...t].map((c) => (/\p{L}/u.test(c) ? (i++ % 2 ? c.toUpperCase() : c.toLowerCase()) : c)).join(""); }),
  T("Case", "case-line-upper", "Capitalize the first letter of each line", "one line each", each((l) => l.replace(/^(\s*)(\p{L})/u, (_, a, b) => a + b.toUpperCase()))),
  T("Case", "case-line-lower", "Lowercase the first letter of each line", "one line each", each((l) => l.replace(/^(\s*)(\p{L})/u, (_, a, b) => a + b.toLowerCase()))),

  /* --------------------------------------------------------------- Lines */
  T("Lines", "ln-trim-both", "Trim each line (both ends)", "Remove spaces at the start and end of every line", each((l) => l.trim())),
  T("Lines", "ln-dedent", "Remove all indentation", "Every line starts at the left edge", each((l) => l.replace(/^[ \t]+/, ""))),
  T("Lines", "ln-indent2", "Indent by 2 spaces", "Adds two spaces to every non-empty line", each((l) => (l ? "  " + l : l))),
  T("Lines", "ln-indent4", "Indent by 4 spaces", "Adds four spaces to every non-empty line", each((l) => (l ? "    " + l : l))),
  T("Lines", "ln-indent-tab", "Indent with a tab", "Adds a tab to every non-empty line", each((l) => (l ? "\t" + l : l))),
  T("Lines", "ln-unindent", "Unindent one level", "Removes one tab or up to 4 spaces", each((l) => l.replace(/^(\t| {1,4})/, ""))),
  T("Lines", "ln-trim-ends", "Remove blank lines at the start and end", "Keeps the ones in the middle", (t) => t.replace(/^(\s*\n)+/, "").replace(/(\n\s*)+$/, "")),
  T("Lines", "ln-double", "Add a blank line between lines", "Double spacing", (t) => lines(t).join("\n\n")),
  T("Lines", "ln-join-space", "Join lines with spaces", "a b c on one line", (t) => lines(t).map((l) => l.trim()).filter(Boolean).join(" ")),
  T("Lines", "ln-join-none", "Join lines with nothing between", "abc on one line", (t) => lines(t).map((l) => l.trim()).join("")),
  T("Lines", "ln-join-pipe", "Join lines with |", "a | b | c on one line", (t) => lines(t).map((l) => l.trim()).filter(Boolean).join(" | ")),
  T("Lines", "ln-join-semi", "Join lines with semicolons", "a; b; c on one line", (t) => lines(t).map((l) => l.trim()).filter(Boolean).join("; ")),
  T("Lines", "ln-join-newline", "Join lines with a typed \\n", "Everything on one line, with \\n between", (t) => lines(t).join("\\n")),
  T("Lines", "ln-split-space", "Split at spaces, one per line", "One word each", (t) => t.split(/\s+/).filter(Boolean).join("\n")),
  T("Lines", "ln-split-semi", "Split at semicolons, one per line", "The reverse of joining with semicolons", (t) => t.split(/\s*;\s*/).filter(Boolean).join("\n")),
  T("Lines", "ln-split-pipe", "Split at | , one per line", "The reverse of joining with |", (t) => t.split(/\s*\|\s*/).filter(Boolean).join("\n")),
  T("Lines", "ln-split-tab", "Split at tabs, one per line", "One cell each", (t) => t.split(/\t/).join("\n")),
  T("Lines", "ln-split-sentence", "One sentence per line", "Breaks after . ! and ?", (t) => t.replace(/([.!?])\s+(?=\S)/g, "$1\n")),
  T("Lines", "ln-sort-num", "Sort lines by number, smallest first", "Uses the first number on each line", (t) => [...lines(t)].sort((a, b) => (parseFloat(a.match(NUM)?.[0] ?? "Infinity")) - (parseFloat(b.match(NUM)?.[0] ?? "Infinity"))).join("\n")),
  T("Lines", "ln-sort-num-desc", "Sort lines by number, largest first", "Uses the first number on each line", (t) => [...lines(t)].sort((a, b) => (parseFloat(b.match(NUM)?.[0] ?? "-Infinity")) - (parseFloat(a.match(NUM)?.[0] ?? "-Infinity"))).join("\n")),
  T("Lines", "ln-sort-case", "Sort lines (capitals first)", "Plain code-point order", (t) => [...lines(t)].sort().join("\n")),
  T("Lines", "ln-sort-lastword", "Sort lines by their last word", "Handy for surnames", (t) => [...lines(t)].sort((a, b) => (a.trim().split(/\s+/).pop() || "").localeCompare(b.trim().split(/\s+/).pop() || "")).join("\n")),
  T("Lines", "ln-sort-freq", "Sort lines by how often they occur", "Most common first", (t) => { const c = new Map(); for (const l of lines(t)) c.set(l, (c.get(l) || 0) + 1); return [...lines(t)].sort((a, b) => c.get(b) - c.get(a)).join("\n"); }),
  T("Lines", "ln-rot-up", "Move the first line to the end", "Rotate lines up", (t) => { const l = lines(t); l.push(l.shift()); return l.join("\n"); }),
  T("Lines", "ln-rot-down", "Move the last line to the start", "Rotate lines down", (t) => { const l = lines(t); l.unshift(l.pop()); return l.join("\n"); }),
  T("Lines", "ln-only-unique", "Keep only lines that occur once", "Drops every line that has a twin", (t) => { const c = new Map(); for (const l of lines(t)) c.set(l, (c.get(l) || 0) + 1); return lines(t).filter((l) => c.get(l) === 1).join("\n"); }),
  T("Lines", "ln-only-dupes", "Keep only repeated lines (once each)", "Shows what is duplicated", (t) => { const c = new Map(); for (const l of lines(t)) c.set(l, (c.get(l) || 0) + 1); return [...c].filter(([, n]) => n > 1).map(([l]) => l).join("\n"); }),
  T("Lines", "ln-count", "Count repeated lines (like uniq -c)", "3x apple", (t) => { const c = new Map(); for (const l of lines(t)) c.set(l, (c.get(l) || 0) + 1); return [...c].map(([l, n]) => `${n}x ${l}`).join("\n"); }),
  T("Lines", "ln-reverse-chars", "Reverse the letters on each line", "abc becomes cba", each((l) => [...l].reverse().join(""))),
  T("Lines", "ln-reverse-words", "Reverse the words on each line", "one two three becomes three two one", each((l) => l.split(/(\s+)/).reverse().join(""))),
  T("Lines", "ln-first10", "Keep only the first 10 lines", "Drops the rest", (t) => lines(t).slice(0, 10).join("\n")),
  T("Lines", "ln-last10", "Keep only the last 10 lines", "Drops the rest", (t) => lines(t).slice(-10).join("\n")),
  T("Lines", "ln-drop-first", "Remove the first line", "Handy for CSV headers", (t) => lines(t).slice(1).join("\n")),
  T("Lines", "ln-drop-last", "Remove the last line", "Drops the final line", (t) => lines(t).slice(0, -1).join("\n")),
  T("Lines", "ln-odd", "Keep every other line (1st, 3rd, 5th...)", "Drops the even-numbered lines", (t) => lines(t).filter((_, i) => i % 2 === 0).join("\n")),
  T("Lines", "ln-even", "Keep every other line (2nd, 4th, 6th...)", "Drops the odd-numbered lines", (t) => lines(t).filter((_, i) => i % 2 === 1).join("\n")),
  T("Lines", "ln-drop-comments", "Remove comment lines (# and //)", "Lines that start with # or //", (t) => lines(t).filter((l) => !/^\s*(#|\/\/)/.test(l)).join("\n")),
  T("Lines", "ln-drop-whitespace", "Remove lines that are only spaces", "Blank and whitespace-only lines", (t) => lines(t).filter((l) => l.trim() !== "").join("\n")),
  T("Lines", "ln-num-colon", "Add line numbers (1: 2: 3:)", "Adds a counter before every line", (t) => { const L = lines(t), w = String(L.length).length; return L.map((l, i) => `${String(i + 1).padStart(w, " ")}: ${l}`).join("\n"); }),
  T("Lines", "ln-num-strip", "Remove line numbers", "Takes off a leading 1: or 2. or 3) from each line", each((l) => l.replace(/^\s*\d+[:.)]\s?/, ""))),
  T("Lines", "ln-prefix-quote", "Quote with > (like an email)", "Adds > before every line", each((l) => "> " + l)),
  T("Lines", "ln-prefix-slash", "Comment out with //", "Adds // before every line", each((l) => (l ? "// " + l : "//"))),
  T("Lines", "ln-prefix-hash", "Comment out with #", "Adds # before every line", each((l) => (l ? "# " + l : "#"))),
  T("Lines", "ln-suffix-comma", "Add a comma to the end of each line", "Skips the last line", (t) => lines(t).map((l, i, a) => (i < a.length - 1 && l.trim() ? l.replace(/,?\s*$/, ",") : l)).join("\n")),
  T("Lines", "ln-suffix-semi", "Add a semicolon to the end of each line", "Skips blank lines and ones that already have one", each((l) => (l.trim() && !/[;{},]\s*$/.test(l) ? l.replace(/\s*$/, ";") : l))),
  T("Lines", "ln-single-quote", "Put each line in single quotes", "'one' 'two'", each((l) => "'" + l.replace(/\\/g, "\\\\").replace(/'/g, "\\'") + "'")),
  T("Lines", "ln-backtick", "Put each line in backticks", "`one` `two`", each((l) => "`" + l + "`")),
  T("Lines", "ln-parens", "Put each line in ( )", "(one) (two)", each((l) => "(" + l + ")")),
  T("Lines", "ln-brackets", "Put each line in [ ]", "[one] [two]", each((l) => "[" + l + "]")),
  T("Lines", "ln-li", "Wrap each line in <li> tags", "<li>one</li>", each((l) => (l.trim() ? `<li>${l.trim()}</li>` : l))),
  T("Lines", "ln-p", "Wrap each line in <p> tags", "<p>one</p>", each((l) => (l.trim() ? `<p>${l.trim()}</p>` : l))),

  /* -------------------------------------------------------------- Numbers */
  T("Numbers", "num-sum", "Replace with the sum of the numbers", "1, 2 and 3 become 6", (t) => trimNum(nums(t).reduce((a, b) => a + b, 0))),
  T("Numbers", "num-avg", "Replace with the average of the numbers", "Mean of every number found", (t) => { const n = nums(t); if (!n.length) throw new Error("There are no numbers there"); return trimNum(n.reduce((a, b) => a + b, 0) / n.length); }),
  T("Numbers", "num-min", "Replace with the smallest number", "Of every number found", (t) => { const n = nums(t); if (!n.length) throw new Error("There are no numbers there"); return String(Math.min(...n)); }),
  T("Numbers", "num-max", "Replace with the largest number", "Of every number found", (t) => { const n = nums(t); if (!n.length) throw new Error("There are no numbers there"); return String(Math.max(...n)); }),
  T("Numbers", "num-count", "Replace with how many numbers there are", "A count of the numbers found", (t) => String(nums(t).length)),
  T("Numbers", "num-thousands", "Add thousands separators", "1234567 becomes 1,234,567", (t) => t.replace(/(?<![\d.,])\d{4,}(\.\d+)?(?![\d,])/g, (m) => { const [i, f] = m.split("."); return i.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (f ? "." + f : ""); })),
  T("Numbers", "num-unthousands", "Remove thousands separators", "1,234,567 becomes 1234567", (t) => t.replace(/\d{1,3}(?:,\d{3})+(?:\.\d+)?/g, (m) => m.replace(/,/g, ""))),
  T("Numbers", "num-round2", "Round numbers to 2 decimals", "3.14159 becomes 3.14", (t) => t.replace(/-?\d+\.\d{3,}/g, (m) => trimNum(m, 2))),
  T("Numbers", "num-round0", "Round numbers to whole numbers", "3.6 becomes 4", (t) => t.replace(/-?\d+\.\d+/g, (m) => String(Math.round(+m)))),
  T("Numbers", "num-percent", "Decimals to percentages", "0.256 becomes 25.6%", (t) => t.replace(/(?<![\w.])-?0?\.\d+(?![\w.])|(?<![\w.])[01](?:\.0+)?(?![\w.%])/g, (m) => trimNum(+m * 100, 4) + "%")),
  T("Numbers", "num-roman", "Numbers to Roman numerals", "2024 becomes MMXXIV", (t) => t.replace(/\b\d{1,4}\b/g, (m) => toRoman(+m))),
  T("Numbers", "num-unroman", "Roman numerals to numbers", "MMXXIV becomes 2024", (t) => t.replace(/\b(?=[MDCLXVI]{2,}\b)M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})\b|\b[IVXLCDM]\b/g, (m) => { const n = fromRoman(m); return Number.isNaN(n) ? m : String(n); })),
  T("Numbers", "num-bin", "Decimal numbers to binary", "10 becomes 0b1010", (t) => t.replace(/(?<![\w.#])\d+(?![\w.])/g, (m) => "0b" + Number(m).toString(2))),
  T("Numbers", "num-unbin", "Binary numbers to decimal", "0b1010 becomes 10", (t) => t.replace(/\b0b[01]+\b/gi, (m) => String(parseInt(m.slice(2), 2)))),
  T("Numbers", "num-oct", "Decimal numbers to octal", "8 becomes 0o10", (t) => t.replace(/(?<![\w.#])\d+(?![\w.])/g, (m) => "0o" + Number(m).toString(8))),
  T("Numbers", "num-unoct", "Octal numbers to decimal", "0o10 becomes 8", (t) => t.replace(/\b0o[0-7]+\b/gi, (m) => String(parseInt(m.slice(2), 8)))),
  T("Numbers", "num-words", "Numbers to English words", "42 becomes forty-two", (t) => t.replace(/(?<![\w.])\d+(?![\w.])/g, (m) => numberWords(+m))),
  T("Numbers", "num-ordinal", "Numbers to ordinals", "3 becomes 3rd", (t) => t.replace(/(?<![\w.])\d+(?![\w.])/g, (m) => ordinal(+m))),
  T("Numbers", "num-size", "Bytes to a readable size", "1536 becomes 1.5 KB", (t) => t.replace(/(?<![\w.])\d+(?![\w.])/g, (m) => humanSize(+m))),
  T("Numbers", "num-unsize", "Readable sizes to bytes", "1.5 KB becomes 1536", (t) => t.replace(/\b\d+(?:\.\d+)?\s?(?:[KMGTP]i?B|B)\b/gi, (m) => { const n = parseSize(m); return Number.isNaN(n) ? m : String(n); })),
  T("Numbers", "num-hms", "Seconds to h:mm:ss", "3725 becomes 1:02:05", (t) => t.replace(/(?<![\w.:])\d+(?![\w.:])/g, (m) => { const s = +m; return `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`; })),
  T("Numbers", "num-unhms", "h:mm:ss to seconds", "1:02:05 becomes 3725", (t) => t.replace(/\b(\d+):(\d{2})(?::(\d{2}))?\b/g, (m, a, b, c) => String(c === undefined ? +a * 60 + +b : +a * 3600 + +b * 60 + +c))),
  T("Numbers", "unit-c-f", "Celsius to Fahrenheit", "100C becomes 212F", (t) => t.replace(/(-?\d+(?:\.\d+)?)\s?°?C\b/g, (m, n) => frac(+n * 9 / 5 + 32) + "F")),
  T("Numbers", "unit-f-c", "Fahrenheit to Celsius", "212F becomes 100C", (t) => t.replace(/(-?\d+(?:\.\d+)?)\s?°?F\b/g, (m, n) => frac((+n - 32) * 5 / 9) + "C")),
  T("Numbers", "unit-km-mi", "Kilometres to miles", "10 km becomes 6.21 mi", (t) => t.replace(/(-?\d+(?:\.\d+)?)\s?km\b/gi, (m, n) => frac(+n * 0.621371) + " mi")),
  T("Numbers", "unit-mi-km", "Miles to kilometres", "10 mi becomes 16.09 km", (t) => t.replace(/(-?\d+(?:\.\d+)?)\s?mi\b/gi, (m, n) => frac(+n * 1.609344) + " km")),
  T("Numbers", "unit-kg-lb", "Kilograms to pounds", "10 kg becomes 22.05 lb", (t) => t.replace(/(-?\d+(?:\.\d+)?)\s?kg\b/gi, (m, n) => frac(+n * 2.204623) + " lb")),
  T("Numbers", "unit-lb-kg", "Pounds to kilograms", "10 lb becomes 4.54 kg", (t) => t.replace(/(-?\d+(?:\.\d+)?)\s?lbs?\b/gi, (m, n) => frac(+n * 0.453592) + " kg")),

  /* --------------------------------------------------------------- Dates */
  T("Dates", "date-us", "ISO dates to MM/DD/YYYY", "2024-03-09 becomes 03/09/2024", (t) => t.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, "$2/$3/$1")),
  T("Dates", "date-eu", "ISO dates to DD.MM.YYYY", "2024-03-09 becomes 09.03.2024", (t) => t.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, "$3.$2.$1")),
  T("Dates", "date-iso-from-eu", "DD.MM.YYYY to ISO dates", "09.03.2024 becomes 2024-03-09", (t) => t.replace(/\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/g, (m, d, mo, y) => `${y}-${pad(mo)}-${pad(d)}`)),
  T("Dates", "date-weekday", "ISO dates to weekday names", "2024-03-09 becomes Saturday", (t) => t.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (m, y, mo, d) => new Date(Date.UTC(+y, +mo - 1, +d)).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" }))),
  T("Dates", "date-long", "ISO dates to long dates", "2024-03-09 becomes 9 March 2024", (t) => t.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (m, y, mo, d) => new Date(Date.UTC(+y, +mo - 1, +d)).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }))),

  /* -------------------------------------------------------------- Encode */
  T("Encode", "enc-base32", "Base32 encode", "Text to Base32", (t) => base32(bytesOf(t))),
  T("Encode", "dec-base32", "Base32 decode", "Base32 back to text", (t) => unbase32(t)),
  T("Encode", "enc-b64url", "Base64URL encode", "Like Base64, but safe in URLs", (t) => b64url(t)),
  T("Encode", "dec-b64url", "Base64URL decode", "Base64URL back to text", (t) => unb64url(t.trim())),
  T("Encode", "enc-hexbytes", "Text to hex bytes", "Hi becomes 48 69", (t) => [...bytesOf(t)].map((b) => b.toString(16).padStart(2, "0")).join(" ")),
  T("Encode", "dec-hexbytes", "Hex bytes to text", "48 69 becomes Hi", (t) => { const h = t.replace(/0x|[\s,:-]/gi, ""); if (!/^([0-9a-f]{2})+$/i.test(h)) throw new Error("That is not hex bytes"); return new TextDecoder().decode(Uint8Array.from(h.match(/../g), (x) => parseInt(x, 16))); }),
  T("Encode", "enc-ascii", "Text to character codes", "Hi becomes 72 105", (t) => [...t].map((c) => c.codePointAt(0)).join(" ")),
  T("Encode", "dec-ascii", "Character codes to text", "72 105 becomes Hi", (t) => String.fromCodePoint(...t.trim().split(/[\s,]+/).map(Number))),
  T("Encode", "enc-unicode", "Non-ASCII to \\uXXXX escapes", "café becomes caf\\u00e9", (t) => [...t].map((c) => { const n = c.codePointAt(0); return n < 128 ? c : n > 0xffff ? `\\u{${n.toString(16)}}` : "\\u" + n.toString(16).padStart(4, "0"); }).join("")),
  T("Encode", "dec-unicode", "\\uXXXX escapes to characters", "caf\\u00e9 becomes café", (t) => t.replace(/\\u\{([0-9a-f]+)\}|\\u([0-9a-f]{4})/gi, (m, a, b) => String.fromCodePoint(parseInt(a || b, 16)))),
  T("Encode", "enc-rot13", "ROT13", "Swaps each letter with the one 13 along (run again to undo)", (t) => t.replace(/[a-z]/gi, (c) => String.fromCharCode((c <= "Z" ? 90 : 122) >= (c = c.charCodeAt(0) + 13) ? c : c - 26))),
  T("Encode", "enc-morse", "Text to Morse code", "SOS becomes ... --- ...", (t) => t.toLowerCase().split(/\n/).map((l) => l.split(/\s+/).map((w) => [...w].map((c) => MORSE[c] ?? "").filter(Boolean).join(" ")).join(" / ")).join("\n")),
  T("Encode", "dec-morse", "Morse code to text", "... --- ... becomes SOS", (t) => t.split("\n").map((l) => l.split(/\s*\/\s*/).map((w) => w.trim().split(/\s+/).map((c) => UNMORSE[c] ?? "?").join("")).join(" ")).join("\n").toUpperCase()),
  T("Encode", "enc-escape", "Escape as the inside of a string", "Newlines, tabs and quotes become \\n \\t \\\"", (t) => JSON.stringify(t).slice(1, -1)),
  T("Encode", "dec-escape", "Unescape string contents", "\\n \\t \\\" become the real characters", (t) => JSON.parse('"' + t.replace(/(?<!\\)"/g, '\\"').replace(/\n/g, "\\n") + '"')),
  T("Encode", "enc-sql", "Escape for a SQL string", "A single quote becomes two", (t) => t.replace(/'/g, "''")),
  T("Encode", "enc-csv", "Make a CSV cell", "Quotes the text if it needs it", (t) => csvRow([t])),
  T("Encode", "enc-md5", "MD5 hash", "Replace the text with its hash (32 characters)", (t) => _test.md5(bytesOf(t))),
  T("Encode", "enc-sha384", "SHA-384 hash", "Replace the text with its hash (96 characters)", (t) => digest("SHA-384", t)),
  T("Encode", "enc-sha512", "SHA-512 hash", "Replace the text with its hash (128 characters)", (t) => digest("SHA-512", t)),
  T("Encode", "enc-crc32", "CRC-32 checksum", "A short checksum as 8 hex digits", (t) => _test.crc32(bytesOf(t))),
  T("Encode", "dec-jwt", "Decode a JWT token", "Shows the header and payload (the signature is not checked)", (t) => { const p = t.trim().split("."); if (p.length < 2) throw new Error("That is not a JWT"); return JSON.stringify({ header: JSON.parse(unb64url(p[0])), payload: JSON.parse(unb64url(p[1])) }, null, 2); }),
  T("Encode", "qs-json", "Query string to JSON", "a=1&b=2 becomes {\"a\":\"1\",\"b\":\"2\"}", (t) => JSON.stringify(Object.fromEntries(new URLSearchParams(t.trim().replace(/^.*\?/, ""))), null, 2)),
  T("Encode", "json-qs", "JSON to a query string", "{\"a\":1} becomes a=1", (t) => new URLSearchParams(Object.entries(JSON.parse(t)).map(([k, v]) => [k, scalar(v)])).toString()),

  /* ---------------------------------------------------------------- Clean */
  T("Clean", "cl-zerowidth", "Remove invisible characters", "Zero-width spaces, joiners and byte-order marks", (t) => t.replace(/[​-‍⁠﻿­]/g, "")),
  T("Clean", "cl-smart-straight", "Smart quotes to straight quotes", "“x” becomes \"x\"", (t) => t.replace(/[‘’‚′]/g, "'").replace(/[“”„″]/g, '"')),
  T("Clean", "cl-straight-smart", "Straight quotes to smart quotes", "\"x\" becomes “x”", (t) => t.replace(/(^|[\s([{—-])"/g, "$1“").replace(/"/g, "”").replace(/(^|[\s([{—-])'/g, "$1‘").replace(/'/g, "’")),
  T("Clean", "cl-dashes", "Fancy dashes and ellipses to plain", "— – … become -- - ...", (t) => t.replace(/—/g, "--").replace(/–/g, "-").replace(/…/g, "...")),
  T("Clean", "cl-nbsp", "Non-breaking spaces to normal spaces", "Fixes text pasted from the web", (t) => t.replace(/[  -   　]/g, " ")),
  T("Clean", "cl-tabs4", "Tabs to 4 spaces", "Every tab becomes four spaces", (t) => t.replace(/\t/g, "    ")),
  T("Clean", "cl-tabs2", "Tabs to 2 spaces", "Every tab becomes two spaces", (t) => t.replace(/\t/g, "  ")),
  T("Clean", "cl-spaces-tabs", "Leading groups of 4 spaces to tabs", "Indentation only", each((l) => l.replace(/^( {4})+/, (m) => "\t".repeat(m.length / 4)))),
  T("Clean", "cl-crlf-lf", "Windows line endings (CRLF) to LF", "Removes the carriage returns", (t) => t.replace(/\r\n?/g, "\n")),
  T("Clean", "cl-ansi", "Remove terminal color codes", "Strips ANSI escape sequences", (t) => t.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, "")),
  T("Clean", "cl-nonascii", "Remove non-ASCII characters", "Keeps only plain keyboard characters", (t) => t.replace(/[^\x00-\x7f]/g, "")),
  T("Clean", "cl-emoji", "Remove emoji", "Pictographs and flags", (t) => t.replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}️‍]+ ?/gu, "").replace(/[ \t]+$/gm, "")),
  T("Clean", "cl-alnum", "Keep only letters and numbers", "Spaces and newlines stay", (t) => t.replace(/[^\p{L}\p{N}\s]/gu, "")),
  T("Clean", "cl-digits", "Keep only digits", "Everything else goes", (t) => t.replace(/\D/g, "")),
  T("Clean", "cl-spaces-between", "Remove all spaces", "Spaces and tabs, not newlines", (t) => t.replace(/[ \t]/g, "")),
  T("Clean", "cl-sentence-space", "One space after a full stop", "Fixes double spaces between sentences", (t) => t.replace(/([.!?])[ \t]{2,}(?=\S)/g, "$1 ")),

  /* ---------------------------------------------------------------- Data */
  T("Data", "d-lines-json", "Lines to a JSON array of strings", "[\"one\", \"two\"]", (t) => JSON.stringify(lines(t).filter((l) => l.trim() !== ""), null, 2)),
  T("Data", "d-json-lines", "JSON array to lines", "One item per line", (t) => { const v = JSON.parse(t); if (!Array.isArray(v)) throw new Error("That is not a JSON array"); return v.map(scalar).join("\n"); }),
  T("Data", "d-json-yaml", "JSON to YAML", "Same data, YAML style", (t) => toYaml(JSON.parse(t))),
  T("Data", "d-json-csv", "JSON array of objects to CSV", "The keys become the header row", (t) => { const v = JSON.parse(t); if (!Array.isArray(v) || !v.every((x) => x && typeof x === "object")) throw new Error("That is not a JSON array of objects"); const keys = [...new Set(v.flatMap((x) => Object.keys(x)))]; return [csvRow(keys), ...v.map((x) => csvRow(keys.map((k) => scalar(x[k]))))].join("\n"); }),
  T("Data", "d-csv-json", "CSV to a JSON array of objects", "The first row names the keys", (t) => { const rows = parseCsv(t, guessDelim(t)); if (rows.length < 2) throw new Error("There need to be a header row and at least one row of data"); const [head, ...body] = rows; return JSON.stringify(body.map((r) => Object.fromEntries(head.map((k, i) => [k, r[i] ?? ""]))), null, 2); }),
  T("Data", "d-csv-tsv", "CSV to TSV", "Commas become tabs", (t) => parseCsv(t, ",").map((r) => r.map((c) => c.replace(/[\t\n]/g, " ")).join("\t")).join("\n")),
  T("Data", "d-tsv-csv", "TSV to CSV", "Tabs become commas", (t) => parseCsv(t, "\t").map(csvRow).join("\n")),
  T("Data", "d-md-csv", "Markdown table to CSV", "Drops the |---| row", (t) => lines(t).filter((l) => l.trim().startsWith("|") && !/^\s*\|[\s:|-]+\|\s*$/.test(l)).map((l) => csvRow(l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim()))).join("\n")),
  T("Data", "d-json-flat", "JSON: flatten to dotted keys", "{a:{b:1}} becomes {\"a.b\":1}", (t) => JSON.stringify(flatten(JSON.parse(t)), null, 2)),
  T("Data", "d-json-keys", "JSON: list the keys, one per line", "Top-level keys of an object", (t) => { const v = JSON.parse(t); if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("That is not a JSON object"); return Object.keys(v).join("\n"); }),
  T("Data", "d-json-nonull", "JSON: remove null values", "Drops every key that is null", (t) => JSON.stringify(dropNulls(JSON.parse(t)), null, 2)),
  T("Data", "d-json-sortkeys", "JSON: sort keys A to Z (all levels)", "Pretty printed with two spaces", (t) => JSON.stringify(sortKeys(JSON.parse(t)), null, 2)),
  T("Data", "d-json-4", "JSON: indent with 4 spaces", "Pretty print, four spaces", (t) => JSON.stringify(JSON.parse(t), null, 4)),
  T("Data", "d-json-tab", "JSON: indent with tabs", "Pretty print, tabs", (t) => JSON.stringify(JSON.parse(t), null, "\t")),
  T("Data", "d-json-camel", "JSON: camelCase all keys", "user_name becomes userName", (t) => JSON.stringify(mapKeys(JSON.parse(t), (k) => words(k).map((w, i) => (i ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase())).join("") || k), null, 2)),
  T("Data", "d-json-snake", "JSON: snake_case all keys", "userName becomes user_name", (t) => JSON.stringify(mapKeys(JSON.parse(t), (k) => words(k).map((w) => w.toLowerCase()).join("_") || k), null, 2)),
  T("Data", "d-json-unquote", "JSON string to plain text", "\"a\\nb\" becomes two lines", (t) => { const v = JSON.parse(t); if (typeof v !== "string") throw new Error("That is not a JSON string"); return v; }),
  T("Data", "d-env-json", "KEY=value lines to JSON", "A .env file to an object", (t) => JSON.stringify(Object.fromEntries(lines(t).map((l) => l.trim()).filter((l) => l && !l.startsWith("#") && l.includes("=")).map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim().replace(/^export\s+/, ""), l.slice(i + 1).trim().replace(/^(["'])(.*)\1$/, "$2")]; })), null, 2)),
  T("Data", "d-json-env", "JSON to KEY=value lines", "An object to a .env file", (t) => Object.entries(JSON.parse(t)).map(([k, v]) => `${k.toUpperCase().replace(/[^A-Z0-9_]/g, "_")}=${/\s/.test(scalar(v)) ? JSON.stringify(scalar(v)) : scalar(v)}`).join("\n")),

  /* ------------------------------------------------------------ Code lists */
  T("Code", "c-js-array", "Lines to a JavaScript array", "[\"a\", \"b\"]", (t) => "[" + lines(t).filter((l) => l.trim()).map((l) => JSON.stringify(l.trim())).join(", ") + "]"),
  T("Code", "c-py-list", "Lines to a Python list", "['a', 'b']", (t) => "[" + lines(t).filter((l) => l.trim()).map((l) => "'" + l.trim().replace(/\\/g, "\\\\").replace(/'/g, "\\'") + "'").join(", ") + "]"),
  T("Code", "c-sql-in", "Lines to a SQL IN (...) list", "('a', 'b'), numbers stay bare", (t) => "(" + lines(t).filter((l) => l.trim()).map((l) => (/^-?\d+(\.\d+)?$/.test(l.trim()) ? l.trim() : "'" + l.trim().replace(/'/g, "''") + "'")).join(", ") + ")"),
  T("Code", "c-regex-alt", "Lines to a regex: a|b|c", "Each line escaped, joined with |", (t) => lines(t).filter((l) => l.trim()).map((l) => l.trim().replace(/[.*+?^${}()|[\]\\\/]/g, "\\$&")).join("|")),
  T("Code", "c-html-ul", "Lines to an HTML list", "<ul> with an <li> for each line", (t) => "<ul>\n" + lines(t).filter((l) => l.trim()).map((l) => `  <li>${l.trim()}</li>`).join("\n") + "\n</ul>"),
  T("Code", "c-html-options", "Lines to <option> tags", "For a drop-down", (t) => lines(t).filter((l) => l.trim()).map((l) => `<option value="${l.trim().replace(/"/g, "&quot;")}">${l.trim()}</option>`).join("\n")),
  T("Code", "c-const-map", "Lines to constants (NAME = index)", "RED, GREEN become RED = 0 ...", (t) => lines(t).filter((l) => l.trim()).map((l, i) => `${words(l).map((w) => w.toUpperCase()).join("_")} = ${i}`).join("\n")),
  T("Code", "c-js-comments", "Remove // and /* */ comments", "For JavaScript, CSS, C and similar (strings are kept)", (t) => stripJsComments(t).replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n")),
  T("Code", "c-html-comments", "Remove <!-- --> comments", "HTML and XML comments", (t) => t.replace(/<!--[\s\S]*?-->/g, "")),
  T("Code", "c-css-min", "Minify CSS", "Removes comments and spaces", (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ").replace(/\s*([{}:;,>])\s*/g, "$1").replace(/;}/g, "}").trim()),
  T("Code", "c-html-min", "Minify HTML (collapse spaces)", "Between tags only; leaves pre and script alone", (t) => t.split(/(<(?:pre|script|style|textarea)\b[\s\S]*?<\/(?:pre|script|style|textarea)>)/i).map((p, i) => (i % 2 ? p : p.replace(/<!--[\s\S]*?-->/g, "").replace(/\s+/g, " ").replace(/>\s+</g, "><"))).join("").trim()),
  T("Code", "c-hex-long", "Short hex colors to 6 digits", "#abc becomes #aabbcc", (t) => t.replace(/#([0-9a-f])([0-9a-f])([0-9a-f])\b(?![0-9a-f])/gi, "#$1$1$2$2$3$3")),
  T("Code", "c-hex-short", "Shorten hex colors where possible", "#aabbcc becomes #abc", (t) => t.replace(/#([0-9a-f])\1([0-9a-f])\2([0-9a-f])\3\b/gi, "#$1$2$3")),
  T("Code", "c-hex-upper", "Uppercase hex colors", "#aabbcc becomes #AABBCC", (t) => t.replace(/#[0-9a-f]{3,8}\b/gi, (m) => m.toUpperCase())),
  T("Code", "c-hex-lower", "Lowercase hex colors", "#AABBCC becomes #aabbcc", (t) => t.replace(/#[0-9a-f]{3,8}\b/gi, (m) => m.toLowerCase())),
  T("Code", "c-px-em", "px to em (16px = 1em)", "24px becomes 1.5em", (t) => t.replace(/(-?\d*\.?\d+)px\b/g, (m, n) => (+n === 0 ? "0" : trimNum(+n / 16, 4) + "em"))),

  /* ------------------------------------------------------------ Markdown */
  T("Markdown", "md-bold", "Make bold (**text**)", "Wraps the text", (t) => `**${t}**`),
  T("Markdown", "md-italic", "Make italic (*text*)", "Wraps the text", (t) => `*${t}*`),
  T("Markdown", "md-code", "Make inline code (`text`)", "Wraps the text", (t) => "`" + t + "`"),
  T("Markdown", "md-strike", "Strike through (~~text~~)", "Wraps the text", (t) => `~~${t}~~`),
  T("Markdown", "md-fence", "Put in a code block", "Wraps the text in ``` fences", (t) => "```\n" + t.replace(/\n$/, "") + "\n```"),
  T("Markdown", "md-h-up", "Headings: one level higher", "## becomes #", each((l) => l.replace(/^#{2,6}(?=\s)/, (m) => m.slice(1)))),
  T("Markdown", "md-h-down", "Headings: one level lower", "# becomes ##", each((l) => l.replace(/^#{1,5}(?=\s)/, (m) => m + "#"))),
  T("Markdown", "md-task", "Make a checklist", "- [ ] for each line", (t) => lines(t).filter((l) => l.trim()).map((l) => "- [ ] " + l.trim().replace(/^([-*]|\d+[.)])\s+/, "").replace(/^\[[ xX]\]\s*/, "")).join("\n")),
  T("Markdown", "md-task-done", "Tick every checklist item", "- [ ] becomes - [x]", each((l) => l.replace(/^(\s*[-*] )\[ \]/, "$1[x]"))),
  T("Markdown", "md-task-undone", "Untick every checklist item", "- [x] becomes - [ ]", each((l) => l.replace(/^(\s*[-*] )\[[xX]\]/, "$1[ ]"))),
  T("Markdown", "md-autolink", "Turn bare URLs into Markdown links", "https://a.com becomes [a.com](https://a.com)", (t) => t.replace(/(?<![(\["<])\bhttps?:\/\/[^\s<>)\]]+/g, (u) => `[${u.replace(/^https?:\/\//, "").replace(/\/$/, "")}](${u})`)),
  T("Markdown", "md-links-plain", "Markdown links to plain text", "[a](https://a.com) becomes a (https://a.com)", (t) => t.replace(/!?\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g, (m, a, u) => (a ? `${a} (${u})` : u))),
  T("Markdown", "md-plain", "Markdown to plain text", "Removes #, **, backticks, list marks and links", (t) => t.replace(/```[\s\S]*?```/g, (b) => b.replace(/```\w*\n?/g, "")).replace(/^#{1,6}\s+/gm, "").replace(/(\*\*|__)(.*?)\1/g, "$2").replace(/(\*|_)(.*?)\1/g, "$2").replace(/~~(.*?)~~/g, "$1").replace(/`([^`]*)`/g, "$1").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/^\s*>\s?/gm, "").replace(/^\s*([-*+]|\d+\.)\s+/gm, "")),

  /* -------------------------------------------------------------- Insert */
  T("Insert", "ins-date-long", "Insert today's date, written out", "14 December 2026", () => new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }), { insert: true }),
  T("Insert", "ins-time", "Insert the time (HH:MM)", "The current time", () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }, { insert: true }),
  T("Insert", "ins-week", "Insert the ISO week number", "Like 2026-W51", () => { const d = new Date(), t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day); const y = t.getUTCFullYear(); return `${y}-W${pad(Math.ceil(((t - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7))}`; }, { insert: true }),
  T("Insert", "ins-rand100", "Insert a random number from 1 to 100", "A fresh one every time", () => String(1 + (rand(1)[0] % 100)), { insert: true }),
  T("Insert", "ins-rand-hex", "Insert a random hex color", "Like #3fa9c4", () => "#" + hex(crypto.getRandomValues(new Uint8Array(3))), { insert: true }),
  T("Insert", "ins-password", "Insert a random password (20 characters)", "Letters, numbers and symbols", () => { const set = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%^&*-_=+"; return [...rand(20)].map((n) => set[n % set.length]).join(""); }, { insert: true }),
  T("Insert", "ins-id", "Insert a short random id (10 characters)", "Letters and numbers, like k3f9x0qa7z", () => [...rand(10)].map((n) => "0123456789abcdefghijklmnopqrstuvwxyz"[n % 36]).join(""), { insert: true }),
  T("Insert", "ins-uuid-upper", "Insert an uppercase UUID", "A new random UUID in capitals", () => crypto.randomUUID().toUpperCase(), { insert: true }),
  T("Insert", "ins-words10", "Insert ten words of lorem ipsum", "A short placeholder line", () => "Lorem ipsum dolor sit amet, consectetur adipiscing elit sed do.", { insert: true }),
  T("Insert", "ins-rule", "Insert a divider line", "80 equals signs", () => "=".repeat(80), { insert: true }),
  T("Insert", "ins-box", "Put in a comment box", "Wraps the text in a block of // lines", (t) => { const L = lines(t), w = Math.max(...L.map((l) => l.length)); return ["// " + "-".repeat(w + 2), ...L.map((l) => "// " + l.padEnd(w) + "  "), "// " + "-".repeat(w + 2)].map((l) => l.replace(/\s+$/, "")).join("\n"); }),
];
