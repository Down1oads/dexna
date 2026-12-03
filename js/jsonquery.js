// JSON Query: ask questions of JSON with JSONPath (a small, safe version, no eval): $.users[*].name,
// $..price, $.items[?(@.price > 10 && @.stock)].title, slices, unions, and recursive search.

const ID = /[A-Za-z0-9_$À-￿-]/;
/** A path like $.a[0]['b'].* split into steps. Throws an Error with a message that says what is wrong. Exported for tests. */
export function parsePath(src) {
  let i = 0; const steps = [], s = String(src).trim();
  const fail = (m) => { throw new Error(`${m} (at position ${i + 1} of "${s}")`); };
  if (s[i] === "$") i++;
  while (i < s.length) {
    if (s[i] === "." && s[i + 1] === ".") { i += 2; steps.push({ t: "desc" }); if (s[i] === "[" || s[i] === "*") continue; }
    else if (s[i] === ".") i++;
    if (s[i] === "*") { i++; steps.push({ t: "wild" }); continue; }
    if (s[i] === "[") {
      const close = (() => { let d = 0, q = null; for (let k = i; k < s.length; k++) { const c = s[k]; if (q) { if (c === "\\") k++; else if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === "[") d++; else if (c === "]") { d--; if (!d) return k; } } return -1; })();
      if (close < 0) fail("Missing ]");
      const inner = s.slice(i + 1, close).trim(); i = close + 1;
      if (inner === "*") steps.push({ t: "wild" });
      else if (inner.startsWith("?")) { const e = inner.slice(1).trim(); steps.push({ t: "filter", ast: parseFilter(e.startsWith("(") && e.endsWith(")") ? e.slice(1, -1) : e) }); }
      else if (/^-?\d*\s*:\s*-?\d*(\s*:\s*-?\d*)?$/.test(inner)) { const [a, b, c] = inner.split(":").map((x) => (x.trim() === "" ? null : +x)); steps.push({ t: "slice", a, b, step: c ?? 1 }); }
      else { const parts = []; for (const m of inner.matchAll(/\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|-?\d+)\s*(,|$)/g)) parts.push(m[1][0] === '"' || m[1][0] === "'" ? m[1].slice(1, -1).replace(/\\(.)/g, "$1") : +m[1]); if (!parts.length) fail(`Cannot read [${inner}]`); steps.push(parts.length === 1 ? (typeof parts[0] === "number" ? { t: "index", i: parts[0] } : { t: "key", k: parts[0] }) : { t: "multi", keys: parts }); }
      continue;
    }
    let j = i; while (j < s.length && ID.test(s[j])) j++;
    if (j === i) fail(`Unexpected "${s[i]}"`);
    steps.push({ t: "key", k: s.slice(i, j) }); i = j;
  }
  return steps;
}

/* ---- filters: @.price > 10 && (@.tag == "a" || @.stock) ---- */
function parseFilter(src) {
  let i = 0; const s = src.trim();
  const ws = () => { while (/\s/.test(s[i] || "")) i++; };
  const fail = (m) => { throw new Error(`${m} in the filter "${s}"`); };
  const orE = () => { let l = andE(); ws(); while (s.startsWith("||", i)) { i += 2; l = { op: "||", l, r: andE() }; ws(); } return l; };
  const andE = () => { let l = cmpE(); ws(); while (s.startsWith("&&", i)) { i += 2; l = { op: "&&", l, r: cmpE() }; ws(); } return l; };
  const cmpE = () => {
    const l = unary(); ws();
    const m = /^(==|!=|<=|>=|=~|<|>)/.exec(s.slice(i));
    if (!m) return l; i += m[1].length; return { op: m[1], l, r: unary() };
  };
  const unary = () => { ws(); if (s[i] === "!" && s[i + 1] !== "=") { i++; return { op: "!", l: unary() }; } return atom(); };
  const atom = () => {
    ws(); const c = s[i];
    if (c === "(") { i++; const e = orE(); ws(); if (s[i] !== ")") fail("Missing )"); i++; return e; }
    if (c === '"' || c === "'") { let j = i + 1, out = ""; while (j < s.length && s[j] !== c) { if (s[j] === "\\") j++; out += s[j]; j++; } if (j >= s.length) fail("Unclosed string"); i = j + 1; return { lit: out }; }
    if (c === "/") { let j = i + 1; while (j < s.length && s[j] !== "/") { if (s[j] === "\\") j++; j++; } const body = s.slice(i + 1, j); i = j + 1; const fl = /^[gimsuy]*/.exec(s.slice(i))[0]; i += fl.length; try { return { lit: new RegExp(body, fl) }; } catch (e) { fail("Bad regular expression"); } }
    if (/[-\d]/.test(c || "")) { const m = /^-?\d+(\.\d+)?([eE][-+]?\d+)?/.exec(s.slice(i)); if (!m) fail("Bad number"); i += m[0].length; return { lit: +m[0] }; }
    if (c === "@" || c === "$") {
      const from = i; i++;
      while (i < s.length) {
        if (s[i] === ".") { i++; if (s[i] === ".") i++; while (i < s.length && ID.test(s[i])) i++; }
        else if (s[i] === "[") { let d = 0, q = null; for (; i < s.length; i++) { const ch = s[i]; if (q) { if (ch === "\\") i++; else if (ch === q) q = null; } else if (ch === '"' || ch === "'") q = ch; else if (ch === "[") d++; else if (ch === "]") { d--; if (!d) { i++; break; } } } }
        else break;
      }
      return { ref: c, steps: parsePath("$" + s.slice(from + 1, i)) };
    }
    const w = /^[A-Za-z]+/.exec(s.slice(i)); if (w && ["true", "false", "null"].includes(w[0])) { i += w[0].length; return { lit: w[0] === "true" ? true : w[0] === "false" ? false : null }; }
    return fail(`Unexpected "${c ?? "end"}"`);
  };
  const e = orE(); ws(); if (i < s.length) fail(`Unexpected "${s[i]}"`);
  return e;
}
const children = (v) => (Array.isArray(v) ? v.map((x, i) => [i, x]) : v && typeof v === "object" ? Object.entries(v) : []);
function evalAst(a, cur, root) {
  if ("lit" in a) return a.lit;
  if (a.ref) { const r = run(a.steps, a.ref === "@" ? cur : root, root, "$"); return r.length ? r[0].v : undefined; }
  switch (a.op) {
    case "!": return !truthy(evalAst(a.l, cur, root));
    case "&&": return truthy(evalAst(a.l, cur, root)) && truthy(evalAst(a.r, cur, root));
    case "||": return truthy(evalAst(a.l, cur, root)) || truthy(evalAst(a.r, cur, root));
    default: {
      const l = evalAst(a.l, cur, root), r = evalAst(a.r, cur, root);
      if (a.op === "==") return l === r; if (a.op === "!=") return l !== r;
      if (a.op === "=~") return typeof l === "string" && r instanceof RegExp && r.test(l);
      if (l === undefined || r === undefined || l === null || r === null || typeof l !== typeof r) return false;
      return a.op === "<" ? l < r : a.op === ">" ? l > r : a.op === "<=" ? l <= r : l >= r;
    }
  }
}
const truthy = (v) => v !== undefined && v !== null && v !== false && v !== 0 && v !== "" && !(Array.isArray(v) && !v.length);
const fmtKey = (k) => (typeof k === "number" ? `[${k}]` : /^[A-Za-z_$][\w$]*$/.test(k) ? `.${k}` : `['${String(k).replace(/'/g, "\\'")}']`);
function run(steps, start, root, p0 = "$") {
  let nodes = [{ v: start, p: p0 }];
  for (let si = 0; si < steps.length; si++) {
    const st = steps[si], next = [];
    for (const { v, p } of nodes) {
      switch (st.t) {
        case "key": if (v && typeof v === "object" && !Array.isArray(v) && Object.prototype.hasOwnProperty.call(v, st.k)) next.push({ v: v[st.k], p: p + fmtKey(st.k) }); else if (st.k === "length" && (Array.isArray(v) || typeof v === "string")) next.push({ v: v.length, p: p + ".length" }); else if (Array.isArray(v) && /^\d+$/.test(st.k) && +st.k < v.length) next.push({ v: v[+st.k], p: p + `[${st.k}]` }); break;
        case "index": if (Array.isArray(v)) { const k = st.i < 0 ? v.length + st.i : st.i; if (k >= 0 && k < v.length) next.push({ v: v[k], p: p + `[${k}]` }); } break;
        case "multi": for (const k of st.keys) { if (typeof k === "number" && Array.isArray(v)) { const kk = k < 0 ? v.length + k : k; if (kk >= 0 && kk < v.length) next.push({ v: v[kk], p: p + `[${kk}]` }); } else if (typeof k === "string" && v && typeof v === "object" && k in v) next.push({ v: v[k], p: p + fmtKey(k) }); } break;
        case "wild": for (const [k, x] of children(v)) next.push({ v: x, p: p + fmtKey(k) }); break;
        case "slice": if (Array.isArray(v)) { const n = v.length, step = st.step || 1, a0 = st.a == null ? (step > 0 ? 0 : n - 1) : st.a < 0 ? n + st.a : st.a, b0 = st.b == null ? (step > 0 ? n : -1) : st.b < 0 ? n + st.b : st.b; for (let k = a0; step > 0 ? k < Math.min(b0, n) : k > b0; k += step) if (k >= 0 && k < n) next.push({ v: v[k], p: p + `[${k}]` }); } break;
        case "filter": for (const [k, x] of children(v)) if (truthy(evalAst(st.ast, x, root))) next.push({ v: x, p: p + fmtKey(k) }); break;
        case "desc": { // this value and everything below it, then the next step applies to each
          const walk = (x, q) => { next.push({ v: x, p: q }); for (const [k, c] of children(x)) walk(c, q + fmtKey(k)); };
          walk(v, p); break;
        }
      }
    }
    nodes = next;
    if (steps[si - 0]?.t === "desc") { /* the following step runs on every node collected */ }
  }
  return nodes;
}
/** Runs a path on data. Returns { results: [{ path, value }] } or { error }. */
export function jsonQuery(data, expr) {
  let steps; try { steps = parsePath(expr); } catch (e) { return { error: e.message }; }
  try { return { results: run(steps, data, data).map((n) => ({ path: n.p, value: n.v })) }; } catch (e) { return { error: e.message }; }
}

export function showJsonQuery(A) {
  const { h, toast } = A, e = A.editor, path = A.currentPath();
  let text = e?.getModel() && !e.getSelection().isEmpty() ? e.getModel().getValueInRange(e.getSelection()) : "";
  if (!text.trim() && path && /\.(json|jsonc|geojson|webmanifest)$/i.test(path)) text = A.textOf(path) || "";
  if (!text.trim()) return toast("Select some JSON, or open a .json file, and run this again", "info");
  let data; try { data = JSON.parse(text); } catch (err) { return toast("That is not valid JSON: " + err.message, "warn", 6000); }
  const expr = h("input", { class: "jq-expr", value: A.LS.get("jsonQueryLast", "$"), spellcheck: "false", placeholder: "$.users[*].name" });
  const out = h("pre", { class: "jq-out" }), info = h("span", { class: "muted small" }), showPaths = h("input", { type: "checkbox" });
  let results = [];
  const run1 = () => {
    const r = jsonQuery(data, expr.value || "$");
    expr.classList.toggle("bad", !!r.error);
    if (r.error) { info.textContent = r.error; info.className = "small lv-err"; out.textContent = ""; results = []; return; }
    results = r.results; info.className = "muted small"; info.textContent = `${results.length.toLocaleString()} result${results.length === 1 ? "" : "s"}`;
    A.LS.set("jsonQueryLast", expr.value);
    const shown = results.slice(0, 500);
    out.textContent = showPaths.checked ? shown.map((x) => `${x.path} = ${JSON.stringify(x.value)}`).join("\n") : JSON.stringify(results.length === 1 ? results[0].value : results.map((x) => x.value).slice(0, 500), null, 2) ?? "";
    if (results.length > 500) out.textContent += `\n… and ${results.length - 500} more (they are all copied and saved)`;
  };
  const value = () => (results.length === 1 ? results[0].value : results.map((x) => x.value));
  const chips = h("div", { class: "jq-chips" });
  const topKeys = Array.isArray(data) ? ["[0]", "[*]", "[?(@.id)]"].map((k) => "$" + k) : data && typeof data === "object" ? Object.keys(data).slice(0, 12).map((k) => "$" + fmtKey(k)) : [];
  chips.append(h("span", { class: "muted small" }, "Try: "), ...[...topKeys, "$..*", "$..name"].slice(0, 14).map((c) => h("button", { class: "btn sm", onclick: () => { expr.value = c; run1(); expr.focus(); } }, c)));
  expr.addEventListener("input", run1); showPaths.addEventListener("change", run1);
  A.openModal(h("div", { class: "modal jq-modal" }, h("div", { class: "modal-head" }, "JSON query", h("span", { class: "muted small" }, `  ${path || "selection"}`)),
    h("div", { class: "modal-body" }, expr, h("div", { class: "jq-bar" }, info, h("label", { class: "lv-check small" }, showPaths, "show paths")), chips, out,
      h("p", { class: "muted small" }, "JSONPath: $.a.b, $.list[0], [-1], [1:3], [*], $..key (anywhere), $.list[?(@.price > 10 && @.stock)], [?(@.name =~ /^a/i)]")),
    h("div", { class: "modal-foot" },
      h("button", { class: "btn", onclick: async (ev) => { try { await navigator.clipboard.writeText(JSON.stringify(value(), null, 2)); ev.currentTarget.textContent = "Copied"; } catch (_) {} } }, "Copy result"),
      h("button", { class: "btn", onclick: () => { let n = "query-result.json", i = 2; while (A.currentFiles()[n] != null) n = `query-result-${i++}.json`; A.writeFiles({ [n]: JSON.stringify(value(), null, 2) + "\n" }); A.closeModal(); A.openFile(n); } }, "Save as a file"),
      h("button", { class: "btn", title: "Open the result as a table", onclick: () => { const v = value(); if (!Array.isArray(v) || !v.length) return toast("The result needs to be a list of records to show as a table", "info"); let n = "query-result.json", i = 2; while (A.currentFiles()[n] != null) n = `query-result-${i++}.json`; A.writeFiles({ [n]: JSON.stringify(v) + "\n" }); A.closeModal(); A.openFile(n); setTimeout(() => A.runCommand("data-explorer"), 300); } }, "Open as a table"),
      h("button", { class: "btn primary", onclick: () => A.closeModal() }, "Close"))));
  run1(); expr.focus(); expr.select();
}
