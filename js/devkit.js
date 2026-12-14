// Developer references and generators: explain a cron schedule (with its next run times), HTTP status codes, an ASCII
// table, a library of common regular expressions, sample data as CSV, JSON, SQL or Python, copying the terminal output,
// and a check for broken links between Markdown files. The pure functions are exported for tests.

/* ---------- cron ---------- */
const DOW = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MACROS = { "@yearly": "0 0 1 1 *", "@annually": "0 0 1 1 *", "@monthly": "0 0 1 * *", "@weekly": "0 0 * * 0", "@daily": "0 0 * * *", "@midnight": "0 0 * * *", "@hourly": "0 * * * *" };
const NAMES = { mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6, sun: 0, jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const RANGES = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 7]];
function field(src, [lo, hi]) {
  const set = new Set();
  for (const part of src.toLowerCase().split(",")) {
    const m = /^(\*|[\w]+(?:-[\w]+)?)(?:\/(\d+))?$/.exec(part);
    if (!m) throw new Error(`cannot read "${part}"`);
    const num = (s) => { const v = NAMES[s] ?? (/^\d+$/.test(s) ? +s : NaN); if (!(v >= lo && v <= hi)) throw new Error(`"${s}" is out of range ${lo}-${hi}`); return v; };
    let a = lo, b = hi;
    if (m[1] !== "*") { const [x, y] = m[1].split("-"); a = num(x); b = y != null ? num(y) : m[2] ? hi : a; }
    const step = m[2] ? +m[2] : 1;
    if (!step) throw new Error("a step of 0 never matches");
    for (let v = a; v <= b; v += step) set.add(v);
  }
  return set;
}
export function parseCron(expr) {
  const src = MACROS[expr.trim().toLowerCase()] || expr.trim();
  const parts = src.split(/\s+/);
  if (parts.length !== 5) throw new Error("a cron schedule has 5 parts: minute, hour, day of month, month, day of week");
  const [min, hour, dom, mon, dow] = parts.map((p, i) => field(p, RANGES[i]));
  if (dow.has(7)) { dow.delete(7); dow.add(0); }
  return { min, hour, dom, mon, dow, raw: parts, domAny: parts[2] === "*", dowAny: parts[4] === "*" };
}
const list = (xs) => (xs.length <= 2 ? xs.join(" and ") : xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1]);
const pad2 = (n) => String(n).padStart(2, "0");
function describeSet(set, [lo, hi], name, fmt = String, span = (a, b) => `${name}s ${fmt(a)} to ${fmt(b)}`) {
  const v = [...set].sort((a, b) => a - b);
  if (v.length === hi - lo + 1) return null;
  if (v.length > 2) { const d = v[1] - v[0]; if (v.every((x, i) => !i || x - v[i - 1] === d) && v[0] === lo && v[v.length - 1] + d > hi) return `every ${d} ${name}s`; }
  if (v.length > 2 && v.every((x, i) => !i || x - v[i - 1] === 1)) return span(v[0], v[v.length - 1]);
  return list(v.map(fmt));
}
export function explainCron(expr) {
  const c = parseCron(expr);
  const mins = [...c.min], hours = [...c.hour];
  let time;
  if (mins.length === 60 && hours.length === 24) time = "every minute";
  else if (mins.length === 1 && hours.length <= 6) time = "at " + list(hours.sort((a, b) => a - b).map((hh) => `${pad2(hh)}:${pad2(mins[0])}`));
  else {
    const m = describeSet(c.min, RANGES[0], "minute"), hh = describeSet(c.hour, RANGES[1], "hour", (x) => pad2(x) + ":00", (a, b) => `between ${pad2(a)}:00 and ${pad2(b)}:59`);
    time = (m ? (m.startsWith("every") ? m : `at minute ${m}`) : "every minute") + (hh ? (hh.startsWith("every") || hh.startsWith("between") ? `, ${hh}` : ` past ${hh}`) : "");
  }
  const parts = [time[0].toUpperCase() + time.slice(1)];
  const dom = describeSet(c.dom, RANGES[2], "day"), dow = describeSet(c.dow, [0, 6], "weekday", (d) => DOW[d], (a, b) => `${DOW[a]} to ${DOW[b]}`), mon = describeSet(c.mon, RANGES[3], "month", (m) => MON[m - 1], (a, b) => `${MON[a - 1]} to ${MON[b - 1]}`);
  if (dom && dow) parts.push(`on day ${dom} of the month or on ${dow}`);
  else if (dom) parts.push(dom.startsWith("every") ? dom : `on day ${dom} of the month`);
  else if (dow) parts.push(dow.startsWith("every") ? dow : `on ${dow}`);
  if (mon) parts.push(mon.startsWith("every") ? mon : mon.includes(" to ") ? `from ${mon}` : `in ${mon}`);
  return parts.join(", ");
}
export function nextRuns(expr, from = new Date(), n = 5) {
  const c = parseCron(expr), out = [];
  const d = new Date(from.getTime()); d.setSeconds(0, 0); d.setMinutes(d.getMinutes() + 1);
  for (let guard = 0; out.length < n && guard < 600000; guard++) {
    if (!c.mon.has(d.getMonth() + 1)) { d.setMonth(d.getMonth() + 1, 1); d.setHours(0, 0, 0, 0); continue; }
    const domOk = c.dom.has(d.getDate()), dowOk = c.dow.has(d.getDay());
    const dayOk = c.domAny && c.dowAny ? true : c.domAny ? dowOk : c.dowAny ? domOk : domOk || dowOk;
    if (!dayOk) { d.setDate(d.getDate() + 1); d.setHours(0, 0, 0, 0); continue; }
    if (!c.hour.has(d.getHours())) { d.setHours(d.getHours() + 1, 0, 0, 0); continue; }
    if (!c.min.has(d.getMinutes())) { d.setMinutes(d.getMinutes() + 1, 0, 0); continue; }
    out.push(new Date(d.getTime())); d.setMinutes(d.getMinutes() + 1);
  }
  return out;
}

/* ---------- HTTP status codes ---------- */
export const HTTP = [
  [100, "Continue", "Keep sending the request body."], [101, "Switching Protocols", "The server is switching, e.g. to WebSocket."], [103, "Early Hints", "Preload hints before the real response."],
  [200, "OK", "The request worked."], [201, "Created", "A new resource was created (usually after POST)."], [202, "Accepted", "Accepted for processing, not finished yet."], [204, "No Content", "It worked and there is no body."],
  [206, "Partial Content", "Part of the resource, for a Range request."], [301, "Moved Permanently", "The resource has a new permanent URL."], [302, "Found", "Temporary redirect."], [303, "See Other", "Get the result from another URL with GET."],
  [304, "Not Modified", "Use your cached copy."], [307, "Temporary Redirect", "Temporary redirect, keep the same method."], [308, "Permanent Redirect", "Permanent redirect, keep the same method."],
  [400, "Bad Request", "The request is malformed."], [401, "Unauthorized", "You need to sign in (authentication is missing or wrong)."], [402, "Payment Required", "Reserved, sometimes used for paywalls."],
  [403, "Forbidden", "Signed in, but not allowed."], [404, "Not Found", "Nothing at this URL."], [405, "Method Not Allowed", "This URL does not accept that method."], [406, "Not Acceptable", "No version matches your Accept headers."],
  [408, "Request Timeout", "The server gave up waiting for the request."], [409, "Conflict", "Conflicts with the current state, e.g. an edit clash."], [410, "Gone", "It was here and is gone for good."],
  [411, "Length Required", "Send a Content-Length header."], [412, "Precondition Failed", "An If-Match style condition failed."], [413, "Content Too Large", "The request body is too big."], [414, "URI Too Long", "The URL is too long."],
  [415, "Unsupported Media Type", "The body's Content-Type is not accepted."], [416, "Range Not Satisfiable", "The requested range is outside the file."], [418, "I'm a teapot", "An April Fools' joke that stuck."],
  [422, "Unprocessable Content", "Well formed but the data is not valid."], [425, "Too Early", "Replay risk, try again later."], [426, "Upgrade Required", "Switch to another protocol."], [428, "Precondition Required", "Send a conditional request."],
  [429, "Too Many Requests", "Rate limited, slow down (see Retry-After)."], [431, "Request Header Fields Too Large", "The headers are too big."], [451, "Unavailable For Legal Reasons", "Blocked for legal reasons."],
  [500, "Internal Server Error", "The server crashed or hit a bug."], [501, "Not Implemented", "The server does not support this."], [502, "Bad Gateway", "A proxy got a bad answer from the server behind it."],
  [503, "Service Unavailable", "Down or overloaded, try later."], [504, "Gateway Timeout", "A proxy timed out waiting for the server behind it."], [505, "HTTP Version Not Supported", "That HTTP version is not supported."],
  [507, "Insufficient Storage", "The server is out of space."], [508, "Loop Detected", "An infinite loop while processing."], [511, "Network Authentication Required", "Sign in to the network (captive portal)."],
];

/* ---------- ASCII ---------- */
const CTRL = ["NUL null", "SOH start of heading", "STX start of text", "ETX end of text", "EOT end of transmission", "ENQ enquiry", "ACK acknowledge", "BEL bell \\a", "BS backspace \\b", "HT tab \\t", "LF line feed \\n", "VT vertical tab \\v", "FF form feed \\f", "CR carriage return \\r", "SO shift out", "SI shift in",
  "DLE data link escape", "DC1 XON", "DC2 device control 2", "DC3 XOFF", "DC4 device control 4", "NAK negative acknowledge", "SYN synchronous idle", "ETB end of block", "CAN cancel", "EM end of medium", "SUB substitute", "ESC escape \\x1b", "FS file separator", "GS group separator", "RS record separator", "US unit separator"];
export const asciiRow = (i) => ({ code: i, hex: i.toString(16).toUpperCase().padStart(2, "0"), char: i < 32 ? CTRL[i].split(" ")[0] : i === 32 ? "space" : i === 127 ? "DEL" : String.fromCharCode(i), name: i < 32 ? CTRL[i].split(" ").slice(1).join(" ") : i === 127 ? "delete" : "" });

/* ---------- regex library ---------- */
export const REGEXES = [
  ["Email address", String.raw`[\w.+-]+@[\w-]+(\.[\w-]+)+`, "ann@example.com"],
  ["URL (http or https)", String.raw`https?:\/\/[^\s/$.?#][^\s]*`, "https://example.com/path?q=1"],
  ["IPv4 address", String.raw`\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b`, "192.168.0.1"],
  ["IPv6 address (full form)", String.raw`(?:[0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}`, "2001:0db8:0000:0000:0000:ff00:0042:8329"],
  ["ISO date (YYYY-MM-DD)", String.raw`\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])`, "2026-12-14"],
  ["Time (HH:MM or HH:MM:SS, 24 hour)", String.raw`(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?`, "09:30, 23:59:59"],
  ["Hex color", String.raw`#(?:[0-9a-fA-F]{3,4}){1,2}\b`, "#4c8dff, #fff"],
  ["UUID", String.raw`[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}`, "123e4567-e89b-12d3-a456-426614174000"],
  ["Integer", String.raw`-?\d+`, "42, -7"],
  ["Decimal number", String.raw`-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?`, "3.14, -2e10"],
  ["Semantic version", String.raw`\bv?\d+\.\d+\.\d+(?:-[\w.]+)?(?:\+[\w.]+)?\b`, "1.4.2, v2.0.0-beta.1"],
  ["Phone number (international, loose)", String.raw`\+?\d[\d\s().-]{6,}\d`, "+1 (555) 123-4567"],
  ["US ZIP code", String.raw`\b\d{5}(?:-\d{4})?\b`, "90210, 12345-6789"],
  ["URL slug", String.raw`^[a-z0-9]+(?:-[a-z0-9]+)*$`, "my-first-post"],
  ["Identifier (variable name)", String.raw`[A-Za-z_][A-Za-z0-9_]*`, "user_name, Total2"],
  ["Leading or trailing spaces", String.raw`^\s+|\s+$`, "  text  "],
  ["Blank line", String.raw`^\s*$`, ""],
  ["Repeated word", String.raw`\b(\w+)\s+\1\b`, "the the"],
  ["HTML tag", String.raw`<\/?[a-zA-Z][^>]*>`, "<div class=\"x\">"],
  ["Quoted string (double quotes)", String.raw`"(?:[^"\\]|\\.)*"`, "\"say \\\"hi\\\"\""],
  ["MAC address", String.raw`(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}`, "00:1A:2B:3C:4D:5E"],
  ["Domain name", String.raw`\b(?:[a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}\b`, "docs.example.co.uk"],
  ["JWT token", String.raw`eyJ[\w-]+\.[\w-]+\.[\w-]+`, "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2ln"],
  ["Base64 string", String.raw`^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$`, "SGVsbG8="],
  ["Strong password (8+, upper, lower, digit)", String.raw`^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$`, "Passw0rd!"],
  ["Credit card number (shape only)", String.raw`\b(?:\d[ -]?){13,16}\b`, "4111 1111 1111 1111"],
];

/* ---------- sample data ---------- */
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const FIRST = ["Ann", "Ben", "Cara", "Dev", "Emma", "Femi", "Gus", "Hana", "Ivan", "Jade", "Kofi", "Lena", "Mateo", "Nia", "Omar", "Priya", "Quinn", "Rosa", "Sami", "Tara", "Uma", "Viktor", "Wen", "Yara", "Zoe"];
const LAST = ["Andersen", "Brown", "Chen", "Diaz", "Evans", "Fischer", "Garcia", "Hughes", "Ito", "Jensen", "Kowalski", "Lopez", "Mensah", "Nguyen", "Okafor", "Patel", "Rossi", "Silva", "Tanaka", "Virtanen"];
const CITY = ["Helsinki", "Lisbon", "Nairobi", "Osaka", "Toronto", "Lima", "Oslo", "Seoul", "Austin", "Lyon", "Pune", "Accra", "Melbourne", "Krakow", "Bogota"];
export function sampleRows(n, seed = 7) {
  const r = rng(seed), pick = (a) => a[Math.floor(r() * a.length)];
  return Array.from({ length: n }, (_, i) => {
    const first = pick(FIRST), last = pick(LAST);
    const d = new Date(Date.UTC(2020, 0, 1) + Math.floor(r() * 6 * 365) * 86400000);
    return { id: i + 1, name: `${first} ${last}`, email: `${first}.${last}${i + 1}@example.com`.toLowerCase(), city: pick(CITY), age: 18 + Math.floor(r() * 60), joined: d.toISOString().slice(0, 10), score: Math.round(r() * 1000) / 10, active: r() > 0.3 };
  });
}
export function formatRows(rows, kind) {
  const cols = Object.keys(rows[0] || {});
  if (kind === "json") return JSON.stringify(rows, null, 2);
  if (kind === "csv") return [cols.join(","), ...rows.map((o) => cols.map((c) => (/[",\n]/.test(String(o[c])) ? `"${String(o[c]).replace(/"/g, '""')}"` : o[c])).join(","))].join("\n");
  if (kind === "sql") {
    const type = (c) => (typeof rows[0][c] === "number" ? (Number.isInteger(rows[0][c]) ? "INTEGER" : "REAL") : typeof rows[0][c] === "boolean" ? "BOOLEAN" : "TEXT");
    const val = (v) => (typeof v === "string" ? `'${v.replace(/'/g, "''")}'` : typeof v === "boolean" ? (v ? 1 : 0) : v);
    return [`CREATE TABLE people (\n${cols.map((c) => `  ${c} ${type(c)}${c === "id" ? " PRIMARY KEY" : ""}`).join(",\n")}\n);`, "", `INSERT INTO people (${cols.join(", ")}) VALUES`, rows.map((o) => `  (${cols.map((c) => val(o[c])).join(", ")})`).join(",\n") + ";"].join("\n");
  }
  if (kind === "python") return "people = [\n" + rows.map((o) => "    {" + cols.map((c) => `${JSON.stringify(c)}: ${typeof o[c] === "boolean" ? (o[c] ? "True" : "False") : JSON.stringify(o[c])}`).join(", ") + "},").join("\n") + "\n]";
  if (kind === "js") return "const people = [\n" + rows.map((o) => "  { " + cols.map((c) => `${c}: ${JSON.stringify(o[c])}`).join(", ") + " },").join("\n") + "\n];";
  return "";
}

/* ---------- Markdown links ---------- */
export const slugHeading = (t) => t.trim().toLowerCase().replace(/<[^>]+>/g, "").replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-");
export function brokenMarkdownLinks(files, exists) {
  const out = [];
  const headings = (text) => new Set(text.split("\n").filter((l) => /^#{1,6}\s/.test(l)).map((l) => slugHeading(l.replace(/^#+\s*/, ""))));
  const resolve = (from, target) => { const parts = from.split("/").slice(0, -1); for (const s of target.split("/")) { if (s === "..") parts.pop(); else if (s && s !== ".") parts.push(s); } return parts.join("/"); };
  for (const [path, text] of Object.entries(files)) {
    if (!/\.(md|mdx|markdown)$/i.test(path)) continue;
    let fence = false;
    text.split("\n").forEach((line, i) => {
      if (/^\s*(```|~~~)/.test(line)) { fence = !fence; return; }
      if (fence) return;
      for (const m of line.replace(/`[^`]*`/g, "").matchAll(/!?\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) {
        const raw = m[1];
        if (/^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith("//")) continue;
        const [pth, hash] = raw.split("#");
        let target = path, ok = true, why = "";
        if (pth) { let p; try { p = decodeURI(pth.split("?")[0]); } catch (_) { p = pth; } target = p.startsWith("/") ? p.slice(1) : resolve(path, p); if (!exists(target) && !exists(target.replace(/\/$/, ""))) { ok = false; why = "no such file"; } }
        if (ok && hash && files[target] != null && /\.(md|mdx|markdown)$/i.test(target) && !headings(files[target]).has(hash.toLowerCase())) { ok = false; why = `no heading #${hash}`; }
        if (!ok) out.push({ path, line: i + 1, target: raw, why });
      }
    });
  }
  return out;
}

/* =====================================================================
 * Commands
 * ===================================================================== */
export function createDevKit(A) {
  const { toast } = A;
  const editorFor = () => { const e = A.editor, m = e?.getModel(); return m && !e.getOption(A.monaco.editor.EditorOption.readOnly) ? e : null; };
  function insert(text, label) {
    const e = editorFor();
    if (!e) return false;
    e.pushUndoStop(); e.executeEdits("dexna-devkit", e.getSelections().map((r) => ({ range: r, text, forceMoveMarkers: true }))); e.pushUndoStop(); e.focus();
    A.setStatusFlash(label);
    return true;
  }
  const copy = async (text, what) => { try { await navigator.clipboard.writeText(text); A.setStatusFlash(`Copied ${what}`); } catch (_) { toast("The browser did not allow copying to the clipboard.", "warn"); } };

  const commands = [
    { id: "dk-cron", label: "Explain Cron Schedule (and when it runs next)", cat: "Tools", run: async () => {
      const e = A.editor, m = e?.getModel();
      let guess = "";
      if (m) {
        const s = e.getSelection(), t = s.isEmpty() ? m.getLineContent(s.startLineNumber) : m.getValueInRange(s);
        const words = t.trim().split(/\s+/);
        for (let i = 0; i < words.length && !guess; i++) for (const len of [1, 5]) {
          const cand = words.slice(i, i + len).join(" ");
          if ((len === 1 && !cand.startsWith("@")) || words.length < i + len) continue;
          try { parseCron(cand); guess = cand; break; } catch (_) {}
        }
      }
      const v = await A.promptDialog({ title: "Explain a cron schedule", message: "Five parts: minute, hour, day of month, month, day of week. Or @daily, @hourly…", value: guess || "*/15 9-17 * * mon-fri", okLabel: "Explain" });
      if (!v) return;
      try {
        const text = explainCron(v), runs = nextRuns(v).map((d) => d.toLocaleString(undefined, { weekday: "short", year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }));
        const node = A.h("div", { class: "modal ek-info" }, A.h("div", { class: "modal-head" }, A.h("code", {}, v.trim())),
          A.h("div", { class: "modal-body" }, A.h("p", { class: "dk-cron-text" }, text + "."), A.h("div", { class: "st-sub" }, "Next runs (your time zone)"), A.h("ol", { class: "dk-runs" }, ...runs.map((r) => A.h("li", {}, r)))),
          A.h("div", { class: "modal-foot" }, A.h("button", { class: "btn", onclick: () => { copy(text, "the explanation"); } }, "Copy"), A.h("button", { class: "btn primary", onclick: () => A.closeModal() }, "Close")));
        A.openModal(node); node.querySelector(".btn.primary").focus();
      } catch (err) { toast("Not a cron schedule: " + err.message, "error"); }
    } },
    { id: "dk-http", label: "HTTP Status Codes…", cat: "Help", run: () => A.quickPick({
      placeholder: "Search by number or name: 404, redirect, rate limit… Pick one to insert the number.",
      source: (q) => HTTP.filter(([c, n, d]) => !q || `${c} ${n} ${d}`.toLowerCase().includes(q.toLowerCase())).map(([c, n, d]) => ({ label: `${c} ${n}`, detail: d, run: () => { if (!insert(String(c), `Inserted ${c}`)) copy(`${c} ${n}`, `${c} ${n}`); } })),
    }) },
    { id: "dk-ascii", label: "ASCII Table…", cat: "Help", run: () => A.quickPick({
      placeholder: "Search by character, number or name. Pick one to insert the character (control characters as an escape).",
      source: (q) => Array.from({ length: 128 }, (_, i) => asciiRow(i)).filter((r) => !q || [r.code, "0x" + r.hex, r.char, r.name].some((x) => String(x).toLowerCase() === q.toLowerCase() || (q.length > 1 && String(x).toLowerCase().includes(q.toLowerCase()))))
        .map((r) => ({ label: `${String(r.code).padStart(3)}  0x${r.hex}  ${r.char}`, detail: r.name, run: () => insert(r.code < 32 || r.code === 127 ? `\\x${r.hex.toLowerCase()}` : String.fromCharCode(r.code), `Inserted ${r.char}`) })),
    }) },
    { id: "dk-regex-lib", label: "Insert a Common Regular Expression…", cat: "Tools", run: () => A.quickPick({
      placeholder: "Email, URL, date, UUID, IP address… Pick one to insert it (or copy it when no file is open).",
      source: (q) => REGEXES.filter(([n, re, ex]) => !q || `${n} ${ex}`.toLowerCase().includes(q.toLowerCase())).map(([n, re, ex]) => ({ label: n, detail: ex ? `matches ${ex}` : "", desc: re.length > 40 ? re.slice(0, 40) + "…" : re, run: () => { if (!insert(re, `Inserted the ${n.toLowerCase()} pattern`)) copy(re, "the pattern"); } })),
    }) },
    { id: "dk-sample", label: "Insert Sample Data… (CSV, JSON, SQL, Python, JavaScript)", cat: "Tools", run: () => {
      const kinds = [["csv", "CSV", "data.csv"], ["json", "JSON", "data.json"], ["sql", "SQL table with rows", "data.sql"], ["python", "Python list of dicts", "data.py"], ["js", "JavaScript array of objects", "data.js"]];
      A.quickPick({ placeholder: "Made-up people with names, emails, cities, ages, dates and scores. In which format?", source: (q) => kinds.filter(([, label]) => !q || label.toLowerCase().includes(q.toLowerCase())).map(([k, label, file]) => ({ label, run: async () => {
        const v = await A.promptDialog({ title: `Sample data: ${label}`, message: "How many rows?", value: "10", okLabel: "Insert" });
        const n = Math.min(10000, parseInt(v, 10)); if (!n) return;
        const text = formatRows(sampleRows(n, Date.now() & 0xffff), k) + "\n";
        if (!insert(text, `Inserted ${n} rows`)) { let name = file, i = 2; while (A.project.files[name] != null) name = file.replace(".", `${i++}.`); A.ws.createFile(name, text); toast(`Created ${name} with ${n} rows`, "ok"); }
      } })) });
    } },
    { id: "dk-term-copy", label: "Copy Terminal Output", cat: "Run", run: () => {
      const view = document.querySelector(".panel-view.active .term") || document.getElementById("terminal");
      const text = (view?.innerText || "").replace(/\n{3,}/g, "\n\n").trim();
      if (!text) return toast("The terminal is empty.", "info");
      copy(text + "\n", `${text.split("\n").length} lines of output`);
    } },
    { id: "dk-md-links", label: "Find Broken Links in Markdown Files", cat: "Tools", run: () => {
      const files = A.project.files, assets = A.project.assets || {}, dirs = new Set(A.project.dirs || []);
      const exists = (p) => files[p] != null || assets[p] != null || dirs.has(p) || Object.keys(files).some((f) => f.startsWith(p + "/"));
      const bad = brokenMarkdownLinks(files, exists);
      if (!Object.keys(files).some((p) => /\.(md|mdx|markdown)$/i.test(p))) return toast("This project has no Markdown files.", "info");
      if (!bad.length) return toast("Every link between your Markdown files works.", "ok");
      A.quickPick({ placeholder: `${bad.length} broken link${bad.length > 1 ? "s" : ""}. Pick one to go to it.`, source: (q) => bad.filter((b) => !q || `${b.path} ${b.target}`.toLowerCase().includes(q.toLowerCase()))
        .map((b) => ({ iconHtml: A.fileIconSvg(b.path), label: `${b.path}:${b.line}`, detail: `${b.target}: ${b.why}`, run: () => A.openFile(b.path, { line: b.line }) })) });
    } },
  ];
  return { commands };
}
