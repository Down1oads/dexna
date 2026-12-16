// Automata and Turing machines from a small text format (.fsm), for theory of computation courses:
//
//   # binary numbers divisible by 3
//   start: q0
//   accept: q0
//   q0 0 -> q0
//   q0 1 -> q1
//   test: 110 accept
//
// A rule is `from symbols -> to` (symbols separated by commas; ε, eps or epsilon for an empty move). A rule
// with a symbol to write and a move (`q0 1 -> q1 0 R`) makes the file a Turing machine. The machine type is
// worked out from the rules (DFA, NFA or Turing machine) unless a `type:` line says it.

export const EPS = "ε";
const EPS_WORDS = new Set(["ε", "eps", "epsilon", "λ", "lambda"]);

/** Parse the text. Returns { machine, errors: [{line, message}] }. */
export function parseMachine(text) {
  const errors = [], rules = [], tests = [];
  const m = { type: null, declaredType: null, start: null, startLine: 0, accept: new Set(), blank: "_", states: new Set(), alphabet: new Set(), rules, tests, name: "" };
  let seen = false, lastComment = "";
  const lines = String(text || "").replace(/\r\n?/g, "\n").split("\n");
  lines.forEach((raw, i) => {
    const line = i + 1;
    const t = raw.replace(/^\s*#.*$/, "").replace(/(^|\s)\/\/.*$/, "").trim(); // # starts a comment only at the start of a line: it is a common tape symbol
    if (!t) { if (!seen && /^\s*(#|\/\/)\s*\S/.test(raw)) lastComment = raw.replace(/^\s*(#|\/\/)\s*/, "").trim(); return; }
    if (!seen) { seen = true; m.name = (lastComment || "").replace(/[.:]$/, ""); }
    let d;
    if ((d = /^(start|initial|accept|accepting|final|blank|type|test|alphabet)(?:\s*:\s*|\s+)(.*)$/i.exec(t)) && !/->|→/.test(t)) {
      const key = d[1].toLowerCase(), val = d[2].trim();
      if (key === "start" || key === "initial") {
        if (/[\s,]/.test(val)) errors.push({ line, message: "A machine has one start state" });
        else { m.start = val; m.startLine = line; m.states.add(val); }
      } else if (key === "accept" || key === "accepting" || key === "final") for (const s of val.split(/[\s,]+/).filter(Boolean)) { m.accept.add(s); m.states.add(s); }
      else if (key === "blank") { if ([...val].length !== 1) errors.push({ line, message: "The blank is one symbol, such as _" }); else m.blank = val; }
      else if (key === "type") {
        const v = val.toLowerCase().replace(/[\s-]/g, "");
        const ty = { dfa: "dfa", nfa: "nfa", enfa: "nfa", tm: "tm", turing: "tm", turingmachine: "tm" }[v];
        if (!ty) errors.push({ line, message: `Unknown type "${val}": use dfa, nfa or turing` }); else m.declaredType = ty;
      } else if (key === "alphabet") for (const s of val.split(/[\s,]+/).filter(Boolean)) m.alphabet.add(s);
      else if (key === "test") {
        const tm = /^(\S*|""|'')\s*(?:(accept|accepts|yes|reject|rejects|no)\b)?\s*(?:(?:=>|⇒)\s*(\S*))?\s*$/i.exec(val);
        if (!tm) errors.push({ line, message: "Write a test as  test: 0110 accept  (or reject; a Turing machine can add  => expected tape)" });
        else {
          const input = /^(""|'')$/.test(tm[1]) ? "" : tm[1];
          tests.push({ line, input, expect: tm[2] ? /^(accept|accepts|yes)$/i.test(tm[2]) : null, tape: tm[3] ?? null });
        }
      }
      return;
    }
    const r = /^(\S+)\s+(.+?)\s*(?:->|→)\s*(.+)$/.exec(t);
    if (!r) { errors.push({ line, message: `Can't read this line. A rule looks like  q0 1 -> q1${/->|→/.test(t) ? " (it needs a state, a symbol, an arrow and a state)" : ""}` }); return; }
    const syms = r[2].split(/\s*,\s*|\s+/).filter(Boolean).map((s) => (EPS_WORDS.has(s.toLowerCase()) ? EPS : s));
    const right = r[3].split(/\s*,\s*|\s+/).filter(Boolean);
    const bad = syms.find((s) => s !== EPS && [...s].length !== 1);
    if (bad) { errors.push({ line, message: `"${bad}" is more than one symbol: list symbols with commas, like 0,1` }); return; }
    if (right.length !== 1 && right.length !== 3) { errors.push({ line, message: "After the arrow comes the next state, or for a Turing machine the next state, the symbol to write and L, R or S" }); return; }
    const rule = { line, from: r[1], syms, to: right[0] };
    if (right.length === 3) {
      const mv = right[2].toUpperCase();
      if (!["L", "R", "S", "N"].includes(mv)) { errors.push({ line, message: `"${right[2]}" is not a move: use L, R or S (stay)` }); return; }
      if ([...right[1]].length !== 1) { errors.push({ line, message: `"${right[1]}" is not one symbol to write` }); return; }
      if (syms.includes(EPS)) { errors.push({ line, message: "A Turing machine always reads a symbol (use the blank, _, for an empty cell)" }); return; }
      rule.write = right[1]; rule.move = mv === "N" ? "S" : mv;
    }
    m.states.add(rule.from); m.states.add(rule.to);
    for (const s of syms) if (s !== EPS) m.alphabet.add(s);
    rules.push(rule);
  });
  const tmRules = rules.filter((r) => r.write != null);
  if (tmRules.length && tmRules.length !== rules.length) {
    for (const r of rules) if (r.write == null) errors.push({ line: r.line, message: "This is a Turing machine: every rule needs a symbol to write and a move, like  q0 1 -> q1 0 R" });
  }
  const isTm = tmRules.length > 0;
  const nondet = () => { const seen = new Set(); for (const r of rules) for (const s of r.syms) { if (s === EPS) return r; const k = r.from + "\u0000" + s; if (seen.has(k)) return r; seen.add(k); } return null; };
  if (m.declaredType === "tm" && !isTm && rules.length) errors.push({ line: rules[0].line, message: "A Turing machine's rules write a symbol and move: q0 1 -> q1 0 R" });
  if (m.declaredType && m.declaredType !== "tm" && isTm) errors.push({ line: tmRules[0].line, message: `type is ${m.declaredType.toUpperCase()}, but this rule writes and moves like a Turing machine` });
  m.type = isTm ? "tm" : m.declaredType === "dfa" ? "dfa" : m.declaredType === "nfa" ? "nfa" : nondet() ? "nfa" : "dfa";
  if (m.type === "dfa" && m.declaredType === "dfa") { const r = nondet(); if (r) errors.push({ line: r.line, message: r.syms.includes(EPS) ? "A DFA has no ε moves (say type: nfa)" : `A DFA has one move per symbol: ${r.from} already has a rule for this symbol (say type: nfa)` }); }
  if (m.type === "tm") {
    const seen = new Map();
    for (const r of rules) for (const s of r.syms) { const k = r.from + "\u0000" + s; if (seen.has(k)) errors.push({ line: r.line, message: `${r.from} already has a rule for ${s} (line ${seen.get(k)}): a Turing machine here is deterministic` }); else seen.set(k, r.line); }
  }
  if (!m.start) { if (rules.length) { m.start = rules[0].from; } else if (!errors.length) errors.push({ line: 1, message: "Add rules such as  q0 1 -> q1  and a start: line" }); }
  for (const a of m.accept) if (!rules.some((r) => r.from === a || r.to === a) && a !== m.start && rules.length) m.states.add(a);
  return { machine: m, errors };
}

const sortedStates = (set) => [...set].sort();

/** The ε-closure of a set of states. */
function closure(m, states) {
  const out = new Set(states), stack = [...states];
  while (stack.length) { const s = stack.pop(); for (const r of m.rules) if (r.from === s && r.syms.includes(EPS) && !out.has(r.to)) { out.add(r.to); stack.push(r.to); } }
  return out;
}
/** Run a DFA or NFA on an input. Returns { accepted, steps: [{pos, states: [..], used: [rule lines]}], stuck }. */
export function runFinite(m, input) {
  const syms = [...input];
  let cur = closure(m, m.start ? [m.start] : []);
  const steps = [{ pos: 0, states: sortedStates(cur), used: [] }];
  for (let i = 0; i < syms.length; i++) {
    const next = new Set(), used = [];
    for (const s of cur) for (const r of m.rules) if (r.from === s && r.syms.includes(syms[i])) { next.add(r.to); used.push(r.line); }
    cur = closure(m, next);
    steps.push({ pos: i + 1, states: sortedStates(cur), used, sym: syms[i] });
    if (!cur.size) return { accepted: false, steps, stuck: i };
  }
  return { accepted: [...cur].some((s) => m.accept.has(s)), steps, stuck: -1 };
}
/** Run a Turing machine. It stops in an accepting state or when no rule fits. */
export function runTuring(m, input, limit = 100000) {
  const tape = new Map(); [...input].forEach((c, i) => tape.set(i, c));
  const read = (i) => tape.get(i) ?? m.blank;
  let state = m.start, head = 0, n = 0;
  const snap = (used) => { const keys = [...tape.keys()]; const lo = Math.min(0, head, ...keys), hi = Math.max(0, head, ...keys); let s = ""; for (let i = lo; i <= hi; i++) s += read(i); return { state, head: head - lo, tape: s, used }; };
  const steps = [snap(null)];
  const record = limit <= 100000 ? 2000 : 0; // keep the first steps for stepping through
  for (; n < limit; n++) {
    if (m.accept.has(state)) break;
    const sym = read(head);
    const r = m.rules.find((x) => x.from === state && x.syms.includes(sym));
    if (!r) break;
    if (r.write === m.blank) tape.delete(head); else tape.set(head, r.write);
    state = r.to; head += r.move === "L" ? -1 : r.move === "R" ? 1 : 0;
    if (steps.length < record) steps.push(snap(r.line));
  }
  const final = snap(null);
  const out = final.tape.replace(new RegExp(`^${escapeRe(m.blank)}+|${escapeRe(m.blank)}+$`, "g"), "");
  return { accepted: m.accept.has(state), halted: n < limit, steps, count: n, final, output: out, truncated: steps.length >= record && n >= record };
}
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export const runMachine = (m, input) => (m.type === "tm" ? runTuring(m, input) : runFinite(m, input));

/** Check the file's test: lines. Returns [{line, input, ok, message}]. */
export function runTests(m) {
  return m.tests.map((t) => {
    const r = runMachine(m, t.input);
    const shown = t.input === "" ? "(empty)" : t.input;
    if (m.type === "tm" && !r.halted) return { line: t.line, input: t.input, ok: false, message: `${shown}: did not stop within ${r.count} steps` };
    const got = r.accepted ? "accept" : "reject";
    let ok = t.expect == null || t.expect === r.accepted, message = `${shown}: ${got}${t.expect == null ? "" : ok ? "" : ` (expected ${t.expect ? "accept" : "reject"})`}`;
    if (t.tape != null && m.type === "tm") { const want = t.tape.replace(new RegExp(escapeRe(m.blank), "g"), m.blank); if (r.output !== want) { ok = false; message += ` - tape is ${r.output || "(blank)"}, expected ${want}`; } else message += `, tape ${r.output || "(blank)"}`; }
    return { line: t.line, input: t.input, ok, message };
  });
}

/** Graphviz text for the state diagram. */
export function machineDot(m) {
  const q = (s) => '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
  const out = ["digraph machine {", "  rankdir=LR; bgcolor=transparent;", '  node [shape=circle, fontname="Helvetica", fontsize=13, style=filled, fillcolor="#ffffff", color="#3c4450"];', '  edge [fontname="Helvetica", fontsize=12, color="#5b6573"];', '  __start [shape=point, width=0.12, label="", color="#3c4450"];'];
  for (const s of sortedStates(m.states)) out.push(`  ${q(s)} [id=${q("st-" + s)}${m.accept.has(s) ? ", shape=doublecircle" : ""}];`);
  if (m.start) out.push(`  __start -> ${q(m.start)};`);
  const edges = new Map();
  for (const r of m.rules) {
    const k = r.from + "\u0000" + r.to;
    if (!edges.has(k)) edges.set(k, { from: r.from, to: r.to, labels: [], lines: [] });
    const e = edges.get(k);
    e.lines.push(r.line);
    if (r.write != null) for (const s of r.syms) e.labels.push(`${s}→${r.write},${r.move}`);
    else e.labels.push(...r.syms);
  }
  let n = 0;
  for (const e of edges.values()) out.push(`  ${q(e.from)} -> ${q(e.to)} [id="ed-${n++}-${e.lines.join("-")}", label=${q(e.labels.join(m.type === "tm" ? "\n" : ", "))}];`);
  out.push("}");
  return out.join("\n");
}
export const typeName = (t) => ({ dfa: "DFA", nfa: "NFA", tm: "Turing machine" })[t] || t;

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/** The preview page: the diagram, an input to run, and stepping. It follows the file through messages. */
export function machinePage({ src, path, lib, dark = false }) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(path)}</title><style>
:root { color-scheme: ${dark ? "dark" : "light"}; --bg: ${dark ? "#1b1d22" : "#eef0f3"}; --bar: ${dark ? "#25282e" : "#fff"}; --fg: ${dark ? "#d6d8dc" : "#24272c"}; --muted: ${dark ? "#8b9099" : "#6b7079"}; --line: ${dark ? "#353941" : "#d9dce1"}; --ok: #2e9d5b; --bad: #c83c3c; --hi: #f2b632; }
* { box-sizing: border-box; }
html, body { margin: 0; height: 100%; background: var(--bg); color: var(--fg); font: 13px system-ui, sans-serif; }
body { display: flex; flex-direction: column; }
#bar { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; padding: 6px 8px; background: var(--bar); border-bottom: 1px solid var(--line); }
#bar button, #bar input { font: inherit; color: inherit; background: transparent; border: 1px solid var(--line); border-radius: 5px; padding: 4px 9px; }
#bar button { cursor: pointer; } #bar button:hover { border-color: var(--muted); }
#input { width: 12em; font-family: ui-monospace, monospace !important; }
#kind { color: var(--muted); }
#verdict { font-weight: 600; padding: 2px 8px; border-radius: 10px; }
#verdict.ok { color: #fff; background: var(--ok); } #verdict.bad { color: #fff; background: var(--bad); } #verdict.run { color: var(--fg); border: 1px solid var(--line); }
#where { padding: 6px 10px; font-family: ui-monospace, monospace; display: flex; gap: 2px; flex-wrap: wrap; align-items: center; min-height: 36px; border-bottom: 1px solid var(--line); }
.cell { min-width: 22px; height: 24px; display: inline-grid; place-items: center; border: 1px solid var(--line); background: var(--bar); border-radius: 3px; padding: 0 3px; }
.cell.done { opacity: .45; } .cell.head { border-color: var(--hi); box-shadow: 0 0 0 2px var(--hi); }
.lbl { color: var(--muted); margin-right: 6px; font-family: system-ui, sans-serif; }
#states { margin-left: 10px; font-family: system-ui, sans-serif; }
#diagram { flex: 1; overflow: auto; display: grid; place-items: center; padding: 12px; }
#paper { background: #fff; border-radius: 6px; padding: 8px; box-shadow: 0 1px 4px rgba(0,0,0,.2); }
#paper svg { display: block; max-width: 100%; height: auto; }
#paper .node.cur ellipse { fill: #ffe7a6; stroke: #d29a10; stroke-width: 2.5; }
#paper .edge.used path { stroke: #d29a10; stroke-width: 2.5; } #paper .edge.used polygon { fill: #d29a10; stroke: #d29a10; }
#err { display: none; white-space: pre-wrap; font: 12px ui-monospace, monospace; color: #fff; background: rgba(176, 40, 40, .94); padding: 8px 10px; }
#msg { color: var(--muted); }
</style></head><body>
<div id="bar"><span id="kind"></span><input id="input" placeholder="input, e.g. 0110" spellcheck="false" title="The input string (empty is allowed)"><button id="run" title="Run to the end (Enter)">Run</button><button id="back" title="One step back">◀ Step</button><button id="step" title="One step forward">Step ▶</button><button id="reset" title="Back to the start">Reset</button><span id="verdict"></span></div>
<div id="where"></div><pre id="err"></pre>
<div id="diagram"><div id="paper"><span id="msg">Loading Graphviz…</span></div></div>
<script>
const EPS = "ε", EPS_WORDS = new Set(["ε", "eps", "epsilon", "λ", "lambda"]);
${[parseMachine, closure, runFinite, runTuring, runMachine, machineDot, typeName, sortedStates, escapeRe].map((f) => `const ${f.name} = ${f.toString()};`).join("\n")}
const P = { parseMachine, runMachine, machineDot, typeName };
let src = ${JSON.stringify(src).replace(/</g, "\\u003c")}, viz = null, m = null, run = null, at = 0;
const $ = (id) => document.getElementById(id);
const post = (x) => parent.postMessage({ __dexna: 1, ...x }, "*");
function load(announce) {
  const res = P.parseMachine(src); m = res.machine;
  post({ type: "fsm-problems", errors: res.errors, announce });
  $("err").style.display = res.errors.length ? "block" : "none";
  $("err").textContent = res.errors.map((e) => "Line " + e.line + ": " + e.message).join("\\n");
  $("kind").textContent = P.typeName(m.type) + " · " + m.states.size + " state" + (m.states.size === 1 ? "" : "s");
  if (viz) { try { $("paper").innerHTML = viz.renderString(P.machineDot(m), { format: "svg" }).replace(/^[\\s\\S]*?(?=<svg)/, ""); } catch (e) { $("paper").textContent = String(e.message || e); } }
  if (!$("input").value && m.tests.length && !load.done) { $("input").value = m.tests[0].input; load.done = 1; }
  compute(); show();
}
function compute() { run = m && m.start ? P.runMachine(m, $("input").value) : null; at = 0; }
function show() {
  const where = $("where"); where.replaceChildren();
  for (const el of document.querySelectorAll("#paper .cur, #paper .used")) el.classList.remove("cur", "used");
  if (!run) { $("verdict").textContent = ""; $("verdict").className = ""; return; }
  const steps = run.steps, s = steps[Math.min(at, steps.length - 1)], last = at >= steps.length - 1;
  const cell = (t, cls) => { const c = document.createElement("span"); c.className = "cell " + (cls || ""); c.textContent = t; return c; };
  const lbl = (t) => { const l = document.createElement("span"); l.className = "lbl"; l.textContent = t; return l; };
  let states;
  if (m.type === "tm") {
    where.append(lbl("Tape"), ...[...s.tape].map((c, i) => cell(c, i === s.head ? "head" : "")));
    states = [s.state];
  } else {
    const input = [...$("input").value];
    where.append(lbl("Input"), ...(input.length ? input.map((c, i) => cell(c, i < s.pos ? "done" : i === s.pos && !last ? "head" : "")) : [cell("(empty)")]));
    states = s.states;
  }
  const st = document.createElement("span"); st.id = "states";
  st.textContent = (m.type === "tm" ? "State " : "In ") + (states.length ? states.join(", ") : "no state (stuck)") + " · step " + at + (m.type === "tm" ? " of " + run.count + (run.truncated ? " (first " + (steps.length - 1) + " shown)" : "") : " of " + (steps.length - 1));
  where.append(st);
  for (const q of states) document.getElementById("st-" + q)?.classList.add("cur");
  const used = m.type === "tm" ? (s.used ? [s.used] : []) : s.used || [];
  for (const e of document.querySelectorAll("#paper g.edge")) { const lines = e.id.split("-").slice(2).map(Number); if (lines.some((l) => used.includes(l))) e.classList.add("used"); }
  const v = $("verdict");
  if (!last) { v.textContent = "running"; v.className = "run"; }
  else if (m.type === "tm" && !run.halted) { v.textContent = "did not stop"; v.className = "bad"; }
  else { v.textContent = run.accepted ? "accepted" : "rejected"; v.className = run.accepted ? "ok" : "bad"; }
}
$("input").addEventListener("input", () => { compute(); show(); });
$("input").addEventListener("keydown", (e) => { if (e.key === "Enter") { at = run ? run.steps.length - 1 : 0; show(); } });
$("run").onclick = () => { if (run) { at = run.steps.length - 1; show(); } };
$("step").onclick = () => { if (run && at < run.steps.length - 1) { at++; show(); } };
$("back").onclick = () => { if (at > 0) { at--; show(); } };
$("reset").onclick = () => { at = 0; show(); };
addEventListener("keydown", (e) => { if (e.target.tagName === "INPUT") return; if (e.key === "ArrowRight") $("step").click(); else if (e.key === "ArrowLeft") $("back").click(); });
addEventListener("message", (e) => { const x = e.data; if (!x || !x.dexnaFsm) return; src = x.src; const keep = at; load(!!x.announce); if (run) { at = Math.min(keep, run.steps.length - 1); show(); } });
load(true);
const s = document.createElement("script"); s.src = ${JSON.stringify(lib)};
s.onload = () => Viz.instance().then((v) => { viz = v; const keep = at; load(false); at = keep; show(); }, (e) => { $("msg").textContent = "Graphviz did not start: " + e.message; });
s.onerror = () => { $("msg").textContent = "Could not load Graphviz, so the diagram is missing. Running and stepping still work."; };
document.head.append(s);
<\/script></body></html>`;
}
