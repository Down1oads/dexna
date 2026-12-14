// Transform Selection: a list of everyday text conversions you pick by name (HTML entities, colour formats, px and rem,
// timestamps and dates, hashes, wrapping, quoting, lists, slugs, JSON minify and prettify, CSV to a table, and more).
// Each is a plain function of text (exported for tests), so it works on the selection, or on the whole file if nothing is selected.
import { MORE } from "./transforms2.js";

/* ---------- colours ---------- */
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const hex2 = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0");
function toRgb(s) {
  s = s.trim(); let m;
  if ((m = /^#([0-9a-f]{3,4})$/i.exec(s))) { const h = m[1].split("").map((c) => parseInt(c + c, 16)); return { r: h[0], g: h[1], b: h[2], a: h[3] == null ? 1 : h[3] / 255 }; }
  if ((m = /^#([0-9a-f]{6}|[0-9a-f]{8})$/i.exec(s))) { const v = m[1]; return { r: parseInt(v.slice(0, 2), 16), g: parseInt(v.slice(2, 4), 16), b: parseInt(v.slice(4, 6), 16), a: v.length === 8 ? parseInt(v.slice(6, 8), 16) / 255 : 1 }; }
  if ((m = /^rgba?\(\s*([\d.]+)(%?)[\s,]+([\d.]+)(%?)[\s,]+([\d.]+)(%?)(?:[\s,/]+([\d.]+)(%?))?\s*\)$/i.exec(s))) { const f = (v, p) => (p ? (+v * 255) / 100 : +v); return { r: f(m[1], m[2]), g: f(m[3], m[4]), b: f(m[5], m[6]), a: m[7] == null ? 1 : m[8] ? +m[7] / 100 : +m[7] }; }
  if ((m = /^hsla?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%(?:[\s,/]+([\d.]+)(%?))?\s*\)$/i.exec(s))) {
    const h = ((+m[1] % 360) + 360) % 360 / 360, sat = +m[2] / 100, l = +m[3] / 100, q = l < 0.5 ? l * (1 + sat) : l + sat - l * sat, p = 2 * l - q;
    const hue = (t) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
    return { r: sat === 0 ? l * 255 : hue(h + 1 / 3) * 255, g: sat === 0 ? l * 255 : hue(h) * 255, b: sat === 0 ? l * 255 : hue(h - 1 / 3) * 255, a: m[4] == null ? 1 : m[5] ? +m[4] / 100 : +m[4] };
  }
  return null;
}
const trim = (n, d = 3) => String(+n.toFixed(d));
function fromRgb({ r, g, b, a }, fmt) {
  if (fmt === "hex") return "#" + hex2(r) + hex2(g) + hex2(b) + (a < 1 ? hex2(a * 255) : "");
  if (fmt === "rgb") return a < 1 ? `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${trim(a)})` : `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
  const R = r / 255, G = g / 255, B = b / 255, mx = Math.max(R, G, B), mn = Math.min(R, G, B), l = (mx + mn) / 2, d = mx - mn;
  let h = 0, s = 0;
  if (d) { s = d / (1 - Math.abs(2 * l - 1)); h = mx === R ? ((G - B) / d) % 6 : mx === G ? (B - R) / d + 2 : (R - G) / d + 4; h = (h * 60 + 360) % 360; }
  return a < 1 ? `hsla(${Math.round(h)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%, ${trim(a)})` : `hsl(${Math.round(h)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`;
}
const COLOR_RE = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b|\b(?:rgba?|hsla?)\([^)]*\)/gi;
export const convertColors = (text, fmt) => text.replace(COLOR_RE, (c) => { const rgb = toRgb(c); return rgb ? fromRgb(rgb, fmt) : c; });

/* ---------- wrapping, quoting, lists ---------- */
export function wrapText(text, width = 80) {
  return text.split(/\n{2,}/).map((para) => {
    const indent = /^[ \t]*/.exec(para)[0], words = para.trim().split(/\s+/).filter(Boolean), out = []; let line = indent;
    for (const w of words) { if (line.trim() && (line + " " + w).length > width) { out.push(line); line = indent + w; } else line = line.trim() ? line + " " + w : indent + w; }
    if (line.trim()) out.push(line);
    return out.join("\n");
  }).join("\n\n");
}
const unwrapText = (text) => text.split(/\n{2,}/).map((p) => p.split("\n").map((l) => l.trim()).filter(Boolean).join(" ")).join("\n\n");
const lines = (t) => t.split("\n");
const slug = (t) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/* ---------- CSV to a Markdown table ---------- */
function parseCsv(text, sep) {
  const rows = []; let row = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"' && f === "") q = true; else if (c === sep) { row.push(f); f = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(f); rows.push(row); row = []; f = ""; } else f += c;
  }
  if (f !== "" || row.length) { row.push(f); rows.push(row); }
  return rows.filter((r) => r.length > 1 || r[0] !== "");
}
export function csvToMarkdown(text) {
  const first = text.split("\n", 1)[0], sep = first.includes("\t") ? "\t" : first.includes(";") && !first.includes(",") ? ";" : ",";
  const rows = parseCsv(text.trim(), sep); if (!rows.length) return text;
  const w = Math.max(...rows.map((r) => r.length)), cell = (v) => String(v ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
  const widths = Array.from({ length: w }, (_, j) => Math.max(3, ...rows.map((r) => cell(r[j]).length)));
  const line = (r) => "| " + widths.map((n, j) => cell(r[j]).padEnd(n)).join(" | ") + " |";
  return [line(rows[0]), "| " + widths.map((n) => "-".repeat(n)).join(" | ") + " |", ...rows.slice(1).map(line)].join("\n");
}

/* ---------- the list ---------- */
const HTML = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const hash = async (algo, text) => [...new Uint8Array(await crypto.subtle.digest(algo, new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, "0")).join("");
const LOREM = "Lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua Ut enim ad minim veniam quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur Excepteur sint occaecat cupidatat non proident sunt in culpa qui officia deserunt mollit anim id est laborum".split(" ");
export function lorem(paragraphs = 3) {
  let k = 0; const out = [];
  for (let p = 0; p < paragraphs; p++) { const sentences = []; for (let s = 0; s < 4 + (p % 3); s++) { const n = 8 + ((p * 5 + s * 3) % 9), words = []; for (let i = 0; i < n; i++) words.push(LOREM[k++ % LOREM.length].toLowerCase()); sentences.push(words[0][0].toUpperCase() + words.join(" ").slice(1) + "."); } out.push(sentences.join(" ")); }
  return out.join("\n\n");
}
export const TRANSFORMS = [
  { id: "html-encode", group: "Encode", label: "HTML entities: encode", desc: "< > & \" ' become &lt; &gt; &amp; and so on", run: (t) => t.replace(/[&<>"']/g, (c) => HTML[c]) },
  { id: "html-decode", group: "Encode", label: "HTML entities: decode", desc: "&lt; &amp; &#39; &#x41; become the characters", run: (t) => { const d = document.createElement("textarea"); d.innerHTML = t; return d.value; } },
  { id: "regex-escape", group: "Encode", label: "Escape for a regular expression", desc: "Put a backslash before . * + ? ( ) and the rest", run: (t) => t.replace(/[.*+?^${}()|[\]\\\/]/g, "\\$&") },
  { id: "sha256", group: "Encode", label: "SHA-256 hash", desc: "Replace the text with its hash (64 characters)", run: (t) => hash("SHA-256", t) },
  { id: "sha1", group: "Encode", label: "SHA-1 hash", desc: "Replace the text with its hash (40 characters)", run: (t) => hash("SHA-1", t) },
  { id: "color-hex", group: "Colors", label: "Colors to hex", desc: "rgb(), hsl() and hex colors in the text become #rrggbb", run: (t) => convertColors(t, "hex") },
  { id: "color-rgb", group: "Colors", label: "Colors to rgb()", desc: "hex, hsl() and rgb() colors become rgb(r, g, b)", run: (t) => convertColors(t, "rgb") },
  { id: "color-hsl", group: "Colors", label: "Colors to hsl()", desc: "hex, rgb() and hsl() colors become hsl(h, s%, l%)", run: (t) => convertColors(t, "hsl") },
  { id: "px-rem", group: "CSS", label: "px to rem (16px = 1rem)", desc: "24px becomes 1.5rem", run: (t) => t.replace(/(-?\d*\.?\d+)px\b/g, (m, n) => (+n === 0 ? "0" : trim(+n / 16, 4) + "rem")) },
  { id: "rem-px", group: "CSS", label: "rem to px (1rem = 16px)", desc: "1.5rem becomes 24px", run: (t) => t.replace(/(-?\d*\.?\d+)rem\b/g, (m, n) => (+n === 0 ? "0" : trim(+n * 16, 3) + "px")) },
  { id: "css-sort", group: "CSS", label: "Sort CSS properties A to Z", desc: "Inside each { } block, one property per line", run: (t) => t.replace(/\{([^{}]*)\}/g, (all, body) => { const decls = body.split(";").map((d) => d.trim()).filter(Boolean); if (decls.length < 2 || /[{}]/.test(body)) return all; const ind = (/\n([ \t]+)\S/.exec(body) || [])[1] ?? "  "; return "{\n" + decls.sort((a, b) => a.localeCompare(b)).map((d) => `${ind}${d};`).join("\n") + "\n}"; }) },
  { id: "ts-date", group: "Numbers and dates", label: "Unix timestamps to dates", desc: "1700000000 becomes 2023-11-14T22:13:20.000Z (seconds or milliseconds)", run: (t) => t.replace(/\b(\d{13}|\d{10})\b/g, (m) => new Date(m.length === 10 ? +m * 1000 : +m).toISOString()) },
  { id: "date-ts", group: "Numbers and dates", label: "ISO dates to Unix timestamps", desc: "2023-11-14T22:13:20Z becomes 1700000000 (seconds)", run: (t) => t.replace(/\b\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?\b/g, (m) => { const d = new Date(/[T ]/.test(m) ? m.replace(" ", "T") + (/(Z|[+-]\d{2}:?\d{2})$/.test(m) ? "" : "Z") : m + "T00:00:00Z"); return Number.isNaN(+d) ? m : String(Math.floor(+d / 1000)); }) },
  { id: "dec-hex", group: "Numbers and dates", label: "Decimal numbers to hex", desc: "255 becomes 0xff", run: (t) => t.replace(/(?<![\w.#])\d+(?![\w.])/g, (m) => "0x" + Number(m).toString(16)) },
  { id: "hex-dec", group: "Numbers and dates", label: "Hex numbers to decimal", desc: "0xff becomes 255", run: (t) => t.replace(/\b0x[0-9a-f]+\b/gi, (m) => String(parseInt(m, 16))) },
  { id: "wrap", group: "Text", label: "Wrap text at 80 columns", desc: "Break long lines at word edges, keeping paragraphs", run: (t) => wrapText(t, 80) },
  { id: "unwrap", group: "Text", label: "Join wrapped paragraphs into single lines", desc: "Undo wrapping: each paragraph becomes one line", run: unwrapText },
  { id: "slugify", group: "Text", label: "Make a URL slug", desc: "Hello, Wörld & Co! becomes hello-world-and-co", run: (t) => lines(t).map(slug).join("\n") },
  { id: "accents", group: "Text", label: "Remove accents", desc: "café becomes cafe", run: (t) => t.normalize("NFD").replace(/[̀-ͯ]/g, "") },
  { id: "strip-html", group: "Text", label: "Strip HTML tags", desc: "Keep only the text", run: (t) => t.replace(/<[^>]*>/g, "").replace(/[ \t]+\n/g, "\n") },
  { id: "collapse", group: "Text", label: "Collapse extra spaces and blank lines", desc: "Runs of spaces become one, three blank lines become one", run: (t) => t.replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n") },
  { id: "extract-urls", group: "Extract", label: "Pull out the URLs, one per line", desc: "Every http and https address in the text", run: (t) => [...new Set((t.match(/https?:\/\/[^\s<>"')\]]+/g) || []).map((u) => u.replace(/[.,;:!?]+$/, "")))].join("\n") },
  { id: "extract-emails", group: "Extract", label: "Pull out the email addresses, one per line", desc: "Every address, once", run: (t) => [...new Set(t.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) || [])].join("\n") },
  { id: "extract-numbers", group: "Extract", label: "Pull out the numbers, one per line", desc: "Every number, including decimals and negatives", run: (t) => (t.match(/-?\d+(?:\.\d+)?/g) || []).join("\n") },
  { id: "join-comma", group: "Lines", label: "Join lines with commas", desc: "a, b, c on one line", run: (t) => lines(t).map((l) => l.trim()).filter(Boolean).join(", ") },
  { id: "split-comma", group: "Lines", label: "Split at commas, one per line", desc: "The reverse of joining", run: (t) => t.split(/\s*,\s*/).filter((x) => x !== "").join("\n") },
  { id: "quote-lines", group: "Lines", label: "Put each line in double quotes", desc: "Quotes inside are escaped", run: (t) => lines(t).map((l) => JSON.stringify(l)).join("\n") },
  { id: "quote-lines-comma", group: "Lines", label: "Quote each line and add a comma", desc: "Ready to paste into a list in code", run: (t) => lines(t).filter((l) => l.trim()).map((l) => JSON.stringify(l.trim()) + ",").join("\n") },
  { id: "unquote-lines", group: "Lines", label: "Remove quotes and trailing commas from each line", desc: "The reverse of quoting", run: (t) => lines(t).map((l) => l.trim().replace(/,$/, "").replace(/^(["'`])(.*)\1$/, "$2")).join("\n") },
  { id: "bullets", group: "Lines", label: "Make a Markdown bullet list", desc: "- one line each", run: (t) => lines(t).filter((l) => l.trim()).map((l) => "- " + l.trim().replace(/^[-*]\s+/, "")).join("\n") },
  { id: "numbered", group: "Lines", label: "Make a numbered list", desc: "1. 2. 3. one line each", run: (t) => lines(t).filter((l) => l.trim()).map((l, i) => `${i + 1}. ` + l.trim().replace(/^(\d+[.)]|[-*])\s+/, "")).join("\n") },
  { id: "json-min", group: "Data", label: "JSON: minify", desc: "Everything on one line", run: (t) => JSON.stringify(JSON.parse(t)) },
  { id: "json-pretty", group: "Data", label: "JSON: pretty print", desc: "Two spaces of indentation", run: (t) => JSON.stringify(JSON.parse(t), null, 2) },
  { id: "csv-md", group: "Data", label: "CSV to a Markdown table", desc: "Commas, semicolons or tabs, quoted cells too", run: csvToMarkdown },
  { id: "lorem", group: "Insert", label: "Lorem ipsum, three paragraphs", desc: "Placeholder text (replaces the selection)", run: () => lorem(3), insert: true },
];
TRANSFORMS.push(...MORE);
/** Runs a transform on text. Returns { text } or { error }. Exported for tests. */
export async function runTransform(id, text) {
  const t = TRANSFORMS.find((x) => x.id === id); if (!t) return { error: "Unknown transform" };
  try { const out = await t.run(text); return { text: String(out) }; }
  catch (e) { return { error: id.startsWith("json") ? `That is not valid JSON: ${e.message}` : e.message }; }
}

export function createTransforms(A) {
  const { toast } = A;
  function pick() {
    const e = A.editor, m = e?.getModel(); if (!m) return toast("Open a file first", "info");
    const sel = e.getSelection(), whole = sel.isEmpty(), range = whole ? m.getFullModelRange() : sel;
    A.quickPick({
      placeholder: whole ? "Transform the whole file: type to search, like color, px, hash, wrap…" : "Transform the selection: type to search, like color, px, hash, wrap…",
      source: (q) => (q ? TRANSFORMS.map((t) => [t, `${t.group}: ${t.label}`.toLowerCase().includes(q.toLowerCase()) ? 0 : A.fuzzy(q, `${t.group} ${t.label}`) ? 1 : A.fuzzy(q, t.desc) ? 2 : 3]).filter((x) => x[1] < 3).sort((a, b) => a[1] - b[1]).map((x) => x[0]) : TRANSFORMS).map((t) => ({ label: `${t.group}: ${t.label}`, desc: t.desc, run: () => apply(t.id, range, whole) })),
    });
  }
  async function apply(id, range, whole) {
    const e = A.editor, m = e.getModel(), t = TRANSFORMS.find((x) => x.id === id);
    const src = t.insert ? "" : m.getValueInRange(range);
    if (!t.insert && !src.trim()) return toast("There is no text to transform", "info");
    const r = await runTransform(id, src);
    if (r.error) return toast(r.error, "warn", 6000);
    const target = t.insert && whole ? new (A.monaco.Range)(e.getPosition().lineNumber, e.getPosition().column, e.getPosition().lineNumber, e.getPosition().column) : range;
    if (r.text === src) return toast("Nothing to change: the text is already like that", "info");
    e.pushUndoStop(); e.executeEdits("transform", [{ range: target, text: r.text }]); e.pushUndoStop(); e.focus();
    toast(`${t.label}${whole && !t.insert ? " (the whole file)" : ""}`, "ok", 2500);
  }
  return { commands: [{ id: "transform", label: "Transform Selection… (colors, px to rem, hash, wrap, lists, JSON…)", cat: "Edit", run: pick }], pick };
}
