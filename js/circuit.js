// Logic circuit simulator: place switches, gates, LEDs, clocks, flip-flops and hex displays, wire them, and
// see the signals live. Circuits are saved as small JSON files (.circ). The simulation is a pure part of
// this file (Sim), so it can be tested without a page.

import { askIn } from "./modalask.js";

const G = 20; // grid
export const GATES = ["and", "or", "nand", "nor", "xor", "xnor"];
export const PARTS = {
  switch: { name: "Switch", ins: 0, outs: 1, w: 40, h: 40, hint: "An input: click it to turn it on or off" },
  button: { name: "Button", ins: 0, outs: 1, w: 40, h: 40, hint: "On only while you hold it down" },
  clock: { name: "Clock", ins: 0, outs: 1, w: 40, h: 40, hint: "Turns on and off by itself" },
  high: { name: "Constant 1", ins: 0, outs: 1, w: 40, h: 40, hint: "Always on" },
  led: { name: "LED", ins: 1, outs: 0, w: 40, h: 40, hint: "An output: lights when its input is on" },
  hex: { name: "Hex display", ins: 4, outs: 0, w: 60, h: 80, hint: "Shows a 4-bit number (inputs 1, 2, 4 and 8 from the top) as 0-F" },
  not: { name: "NOT", ins: 1, outs: 1, w: 60, h: 40 },
  buffer: { name: "Buffer", ins: 1, outs: 1, w: 60, h: 40 },
  and: { name: "AND", ins: 2, outs: 1, w: 60, h: 40 },
  or: { name: "OR", ins: 2, outs: 1, w: 60, h: 40 },
  nand: { name: "NAND", ins: 2, outs: 1, w: 60, h: 40 },
  nor: { name: "NOR", ins: 2, outs: 1, w: 60, h: 40 },
  xor: { name: "XOR", ins: 2, outs: 1, w: 60, h: 40 },
  xnor: { name: "XNOR", ins: 2, outs: 1, w: 60, h: 40 },
  dff: { name: "D flip-flop", ins: 2, outs: 2, w: 60, h: 60, hint: "Stores D when CLK goes from 0 to 1. Outputs Q and not Q" },
};
const INPUTS = new Set(["switch", "button"]);
export const insOf = (p) => (GATES.includes(p.type) ? Math.min(8, Math.max(2, p.inputs || 2)) : PARTS[p.type].ins);
export const sizeOf = (p) => { const d = PARTS[p.type]; return { w: d.w, h: GATES.includes(p.type) ? Math.max(d.h, insOf(p) * G) : d.h }; };
/** Pin positions: inputs on the left, outputs on the right, a short stub out from the body. */
export function pinsOf(p) {
  const { w, h } = sizeOf(p), n = insOf(p), o = PARTS[p.type].outs;
  const at = (k, count) => p.y + Math.round(((h / count) * (k + 0.5)) / (G / 2)) * (G / 2);
  return {
    ins: Array.from({ length: n }, (_, k) => ({ x: p.x - 10, y: at(k, n) })),
    outs: Array.from({ length: o }, (_, k) => ({ x: p.x + w + 10, y: at(k, o) })),
  };
}

/* ---------------- files ---------------- */
export function circuitProblem(c) {
  if (!c || typeof c !== "object") return "it is not a circuit";
  if (!c.dexnaCircuit) return "it is not a Dexna circuit (no dexnaCircuit field)";
  if (!Array.isArray(c.parts) || !Array.isArray(c.wires)) return "it needs parts and wires lists";
  return null;
}
export function normalizeCircuit(c) {
  const parts = [], ids = new Set();
  for (const p of c.parts) {
    if (!p || !PARTS[p.type] || !Number.isFinite(+p.id) || ids.has(+p.id)) continue;
    const q = { id: +p.id, type: p.type, x: Math.round((+p.x || 0) / G) * G, y: Math.round((+p.y || 0) / G) * G };
    if (p.label) q.label = String(p.label).slice(0, 24);
    if (GATES.includes(p.type) && +p.inputs > 2) q.inputs = Math.min(8, Math.round(+p.inputs));
    if (p.type === "switch" && p.on) q.on = true;
    if (p.type === "clock") q.hz = Math.min(20, Math.max(0.25, +p.hz || 1));
    ids.add(q.id); parts.push(q);
  }
  const byId = new Map(parts.map((p) => [p.id, p])), taken = new Set();
  const wires = [];
  for (const w of c.wires) {
    if (!w || !Array.isArray(w.from) || !Array.isArray(w.to)) continue;
    const a = byId.get(+w.from[0]), b = byId.get(+w.to[0]);
    if (!a || !b || +w.from[1] >= PARTS[a.type].outs || +w.to[1] >= insOf(b) || +w.from[1] < 0 || +w.to[1] < 0) continue;
    const key = b.id + ":" + +w.to[1];
    if (taken.has(key)) continue; // an input takes one wire
    taken.add(key); wires.push({ from: [a.id, +w.from[1]], to: [b.id, +w.to[1]] });
  }
  return { dexnaCircuit: 1, ...(c.title ? { title: String(c.title) } : {}), parts, wires };
}
export function circuitText(c) {
  const j = JSON.stringify;
  return `{\n  "dexnaCircuit": 1,${c.title ? `\n  "title": ${j(c.title)},` : ""}\n  "parts": [\n${c.parts.map((p) => "    " + j(p)).join(",\n")}\n  ],\n  "wires": [\n${c.wires.map((w) => "    " + j(w)).join(",\n")}\n  ]\n}\n`;
}
export const EXAMPLES = {
  "Half adder": () => ({ parts: [{ id: 1, type: "switch", x: 80, y: 80, label: "A" }, { id: 2, type: "switch", x: 80, y: 180, label: "B" }, { id: 3, type: "xor", x: 240, y: 80 }, { id: 4, type: "and", x: 240, y: 180 }, { id: 5, type: "led", x: 400, y: 80, label: "Sum" }, { id: 6, type: "led", x: 400, y: 180, label: "Carry" }],
    wires: [{ from: [1, 0], to: [3, 0] }, { from: [2, 0], to: [3, 1] }, { from: [1, 0], to: [4, 0] }, { from: [2, 0], to: [4, 1] }, { from: [3, 0], to: [5, 0] }, { from: [4, 0], to: [6, 0] }] }),
  "Full adder": () => ({ parts: [{ id: 1, type: "switch", x: 60, y: 60, label: "A" }, { id: 2, type: "switch", x: 60, y: 140, label: "B" }, { id: 3, type: "switch", x: 60, y: 240, label: "Cin" }, { id: 4, type: "xor", x: 200, y: 80 }, { id: 5, type: "xor", x: 360, y: 100 }, { id: 6, type: "and", x: 200, y: 200 }, { id: 7, type: "and", x: 360, y: 220 }, { id: 8, type: "or", x: 500, y: 200 }, { id: 9, type: "led", x: 640, y: 100, label: "Sum" }, { id: 10, type: "led", x: 640, y: 200, label: "Cout" }],
    wires: [{ from: [1, 0], to: [4, 0] }, { from: [2, 0], to: [4, 1] }, { from: [4, 0], to: [5, 0] }, { from: [3, 0], to: [5, 1] }, { from: [1, 0], to: [6, 0] }, { from: [2, 0], to: [6, 1] }, { from: [4, 0], to: [7, 0] }, { from: [3, 0], to: [7, 1] }, { from: [6, 0], to: [8, 0] }, { from: [7, 0], to: [8, 1] }, { from: [5, 0], to: [9, 0] }, { from: [8, 0], to: [10, 0] }] }),
  "SR latch": () => ({ parts: [{ id: 1, type: "switch", x: 80, y: 80, label: "S" }, { id: 2, type: "switch", x: 80, y: 200, label: "R" }, { id: 3, type: "nor", x: 240, y: 80 }, { id: 4, type: "nor", x: 240, y: 200 }, { id: 5, type: "led", x: 420, y: 200, label: "Q" }, { id: 6, type: "led", x: 420, y: 80, label: "not Q" }],
    wires: [{ from: [1, 0], to: [3, 0] }, { from: [4, 0], to: [3, 1] }, { from: [2, 0], to: [4, 1] }, { from: [3, 0], to: [4, 0] }, { from: [4, 0], to: [5, 0] }, { from: [3, 0], to: [6, 0] }] }),
  "Counter with a clock": () => ({ parts: [{ id: 1, type: "clock", x: 60, y: 120, hz: 2, label: "CLK" }, { id: 2, type: "dff", x: 200, y: 100 }, { id: 3, type: "dff", x: 380, y: 180 }, { id: 4, type: "led", x: 560, y: 20, label: "bit 0" }, { id: 5, type: "led", x: 560, y: 300, label: "bit 1" }, { id: 6, type: "hex", x: 700, y: 100 }],
    wires: [{ from: [1, 0], to: [2, 1] }, { from: [2, 1], to: [2, 0] }, { from: [2, 1], to: [3, 1] }, { from: [3, 1], to: [3, 0] }, { from: [2, 0], to: [4, 0] }, { from: [3, 0], to: [5, 0] }, { from: [2, 0], to: [6, 0] }, { from: [3, 0], to: [6, 1] }] }),
  Empty: () => ({ parts: [], wires: [] }),
};
export const newCircuit = (kind = "Half adder") => normalizeCircuit({ dexnaCircuit: 1, ...EXAMPLES[kind]() });

/* ---------------- simulation ---------------- */
function gate(type, ins) {
  const ones = ins.reduce((a, v) => a + v, 0), n = ins.length;
  switch (type) {
    case "and": return ones === n ? 1 : 0;
    case "or": return ones ? 1 : 0;
    case "nand": return ones === n ? 0 : 1;
    case "nor": return ones ? 0 : 1;
    case "xor": return ones % 2;
    case "xnor": return 1 - (ones % 2);
    case "not": return 1 - ins[0];
    case "buffer": return ins[0];
  }
  return 0;
}
/** A running simulation of a circuit. Inputs (switch on, button held, clock level) live here. */
export class Sim {
  constructor(c) { this.c = c; this.out = new Map(); this.q = new Map(); this.clkPrev = new Map(); this.held = new Set(); this.clock = new Map(); this.rebuild(); }
  rebuild() {
    const c = this.c;
    this.byId = new Map(c.parts.map((p) => [p.id, p]));
    this.src = new Map(c.wires.map((w) => [w.to[0] + ":" + w.to[1], w.from[0] + ":" + w.from[1]]));
    for (const k of [...this.out.keys()]) if (!this.byId.has(+k.split(":")[0])) this.out.delete(k);
    this.settle();
  }
  get(id, pin) { return this.out.get(id + ":" + pin) || 0; }
  input(p, k) { const s = this.src.get(p.id + ":" + k); return s ? this.out.get(s) || 0 : 0; }
  ins(p) { return Array.from({ length: insOf(p) }, (_, k) => this.input(p, k)); }
  /** Compute until nothing changes. Flip-flops sample their D inputs together on a rising clock. Returns false if it never settled. */
  settle() {
    let stable = true;
    for (let round = 0; round < 20; round++) {
      stable = this.combinational();
      const edges = [];
      for (const p of this.c.parts) if (p.type === "dff") { const clk = this.input(p, 1), was = this.clkPrev.has(p.id) ? this.clkPrev.get(p.id) : clk; /* no edge at power-on */ if (clk && !was) edges.push([p, this.input(p, 0)]); this.clkPrev.set(p.id, clk); }
      if (!edges.length) break;
      for (const [p, d] of edges) this.q.set(p.id, d);
    }
    this.stable = stable;
    return stable;
  }
  combinational() {
    const set = (id, pin, v) => { const k = id + ":" + pin; if ((this.out.get(k) || 0) !== v) { this.out.set(k, v); return true; } return false; };
    for (let it = 0; it < 200; it++) {
      let changed = false;
      for (const p of this.c.parts) {
        const t = p.type;
        if (t === "switch") changed = set(p.id, 0, p.on ? 1 : 0) || changed;
        else if (t === "button") changed = set(p.id, 0, this.held.has(p.id) ? 1 : 0) || changed;
        else if (t === "clock") changed = set(p.id, 0, this.clock.get(p.id) || 0) || changed;
        else if (t === "high") changed = set(p.id, 0, 1) || changed;
        else if (t === "dff") { const q = this.q.get(p.id) || 0; changed = set(p.id, 0, q) || changed; changed = set(p.id, 1, 1 - q) || changed; }
        else if (PARTS[t].outs) changed = set(p.id, 0, gate(t, this.ins(p))) || changed;
      }
      if (!changed) return true;
    }
    return false; // it oscillates, like a NOT gate wired to itself
  }
  /** Value shown by an output part: an LED's input, or a hex display's number. */
  shown(p) { if (p.type === "led") return this.input(p, 0); if (p.type === "hex") return this.ins(p).reduce((a, v, k) => a + (v << k), 0); return null; }
}
const labelOf = (p, n) => p.label || `${PARTS[p.type].name} ${n}`;
/** Every combination of the switches and buttons, with the LEDs and hex displays for each. */
export function truthTable(c, limit = 10) {
  const ins = c.parts.filter((p) => INPUTS.has(p.type)).sort((a, b) => a.y - b.y || a.x - b.x);
  const outs = c.parts.filter((p) => p.type === "led" || p.type === "hex").sort((a, b) => a.y - b.y || a.x - b.x);
  if (!ins.length) return { error: "Add a switch or button: the table lists every combination of them" };
  if (!outs.length) return { error: "Add an LED or hex display: the table shows what they show" };
  if (ins.length > limit) return { error: `The table takes up to ${limit} inputs (this circuit has ${ins.length})` };
  const rows = [];
  let unstable = false;
  for (let k = 0; k < 1 << ins.length; k++) {
    const copy = JSON.parse(JSON.stringify(c));
    const sim = new Sim(copy);
    ins.forEach((p, i) => { const bit = (k >> (ins.length - 1 - i)) & 1; const q = copy.parts.find((x) => x.id === p.id); if (p.type === "switch") q.on = !!bit; else if (bit) sim.held.add(p.id); });
    if (!sim.settle()) unstable = true;
    rows.push([...ins.map((p, i) => (k >> (ins.length - 1 - i)) & 1), ...outs.map((p) => { const v = sim.shown(copy.parts.find((x) => x.id === p.id)); return p.type === "hex" ? v.toString(16).toUpperCase() : v; })]);
  }
  const count = {};
  const name = (p) => { count[p.type] = (count[p.type] || 0) + 1; return labelOf(p, count[p.type]); };
  return { inputs: ins.map(name), outputs: outs.map(name), rows, unstable };
}
export function tableMarkdown(t) {
  const head = [...t.inputs, ...t.outputs];
  return [`| ${head.join(" | ")} |`, `|${head.map(() => " --- ").join("|")}|`, ...t.rows.map((r) => `| ${r.join(" | ")} |`)].join("\n") + "\n";
}

/** Points along a wire: an S-curve forwards, or a loop below the parts when it runs backwards. */
export function wirePoints(a, b) {
  const bez = (p0, c0, c1, p1, n = 24) => Array.from({ length: n + 1 }, (_, s) => { const t = s / n, u = 1 - t; return { x: u * u * u * p0.x + 3 * u * u * t * c0.x + 3 * u * t * t * c1.x + t * t * t * p1.x, y: u * u * u * p0.y + 3 * u * u * t * c0.y + 3 * u * t * t * c1.y + t * t * t * p1.y }; });
  if (b.x >= a.x + 20) { const dx = Math.max(30, (b.x - a.x) / 2); return bez(a, { x: a.x + dx, y: a.y }, { x: b.x - dx, y: b.y }, b); }
  const low = Math.max(a.y, b.y) + 50, r = 30;
  return [...bez(a, { x: a.x + r, y: a.y }, { x: a.x + r, y: low }, { x: a.x, y: low }, 12), ...bez({ x: b.x, y: low }, { x: b.x - r, y: low }, { x: b.x - r, y: b.y }, b, 12)];
}
const segDist = (p, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0; return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy); };

/* ---------------- editor ---------------- */
const SEG = { 0: "abcdef", 1: "bc", 2: "abdeg", 3: "abcdg", 4: "bcfg", 5: "acdfg", 6: "acdefg", 7: "abc", 8: "abcdefg", 9: "abcdfg", 10: "abcefg", 11: "cdefg", 12: "adef", 13: "bcdeg", 14: "adefg", 15: "aefg" };

export function createCircuit(A) {
  const { h, toast, icon } = A;
  let S = null;
  const files = () => Object.keys(A.currentFiles()).filter((p) => /\.circ$/i.test(p)).sort();
  const freeName = (base) => { const f = A.currentFiles(); if (f[base + ".circ"] == null) return base + ".circ"; for (let i = 2; ; i++) if (f[`${base}${i}.circ`] == null) return `${base}${i}.circ`; };

  function newFile() {
    A.quickPick({ placeholder: "Start from…", source: () => Object.keys(EXAMPLES).map((k) => ({ label: k, run: () => {
      const path = freeName("circuits/" + (k === "Empty" ? "circuit" : k.toLowerCase().replace(/[^a-z]+/g, "-").replace(/-$/, "")));
      A.writeFiles({ [path]: circuitText(newCircuit(k)) });
      A.rerenderFiles?.();
      open(path);
    } })) });
  }
  function open(path) {
    if (!path) return A.quickPick({ placeholder: "Open which circuit?", source: () => [{ label: "New circuit…", run: newFile }, ...files().map((p) => ({ label: p, run: () => open(p) }))] });
    let raw;
    try { raw = JSON.parse(A.textOf(path) ?? A.currentFiles()[path]); } catch (e) { return toast(`${path} is not valid JSON: ${e.message}`, "error"); }
    const problem = circuitProblem(raw);
    if (problem) return toast(`${path}: ${problem}`, "error", 7000);
    show(path, normalizeCircuit(raw));
  }

  function show(path, circ) {
    if (S) A.closeModal();
    const canvas = h("canvas", { class: "circ-canvas", tabindex: "-1" });
    const stage = h("div", { class: "circ-stage" }, canvas);
    const info = h("span", { class: "muted small mus-info" });
    const pathInput = h("input", { class: "sfx-path", value: path, spellcheck: "false", title: "Where the circuit is saved" });
    const props = h("div", { class: "circ-props" });
    const clockBtn = h("button", { class: "btn sm spr-toggle on", title: "Run or pause the clocks" }, "Clocks on");
    const palette = h("div", { class: "circ-palette" }, ...Object.entries(PARTS).map(([type, d]) => h("button", { class: "btn sm", title: (d.hint || `${d.name} gate`) + ". Click to add it, or drag it onto the board", "data-type": type, onclick: () => add(type) }, d.name)));
    const root = h("div", { class: "modal spr-modal circ-modal", tabindex: "-1" },
      h("div", { class: "modal-head" }, h("span", { class: "spr-title" }, "Circuit"), info,
        h("span", { class: "spr-head-acts" }, pathInput,
          h("button", { class: "btn sm", title: "List the outputs for every combination of the inputs", onclick: () => showTable() }, "Truth table"),
          h("button", { class: "btn sm primary", title: "Save (Ctrl+S)", onclick: () => save() }, "Save"),
          h("button", { class: "btn icon sm", title: "Close (Esc)", onclick: () => close() }, icon("close")))),
      h("div", { class: "mus-body circ-body" },
        h("div", { class: "spr-side" },
          h("div", { class: "sfx-label" }, "Add a part"), palette,
          h("div", { class: "sfx-label" }, "Selected"), props,
          h("div", { class: "sfx-label" }, "Clocks"), h("div", { class: "spr-opts" }, clockBtn, h("button", { class: "btn sm", title: "Flip every clock once", onclick: () => tickClocks(true) }, "Tick")),
          h("p", { class: "muted small circ-help" }, "Drag from a pin to another pin to connect them. Click a switch to flip it. Select a part or wire and press Delete to remove it. Ctrl+Z undoes.")),
        stage));
    S = { path, c: circ, sim: new Sim(circ), root, canvas, stage, sel: null, drag: null, undo: [], redo: [], dirty: false, clocksOn: true, timers: [], hover: null };
    const ask = (opts) => askIn(root, h, opts);

    /* drawing */
    const W = 2400, H = 1600;
    function size() { const dpr = devicePixelRatio || 1; canvas.width = W * dpr; canvas.height = H * dpr; canvas.style.width = W + "px"; canvas.style.height = H + "px"; }
    function color(k, d) { return getComputedStyle(document.documentElement).getPropertyValue(k).trim() || d; }
    function draw() {
      if (!S) return;
      const cx = canvas.getContext("2d"), dpr = devicePixelRatio || 1;
      cx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const bg = color("--bg-1", color("--bg", "#1e1e1e")), fg = color("--fg", "#ddd"), dim = color("--fg-faint", "#888"), line = color("--border", "#444"), acc = color("--accent", "#4c8dff");
      const ON = "#36c26b", OFF = dim;
      cx.fillStyle = bg; cx.fillRect(0, 0, W, H);
      cx.fillStyle = line;
      const vx = S.stage.scrollLeft, vy = S.stage.scrollTop, vw = S.stage.clientWidth, vh = S.stage.clientHeight;
      for (let x = Math.floor(vx / G) * G; x < vx + vw + G; x += G) for (let y = Math.floor(vy / G) * G; y < vy + vh + G; y += G) cx.fillRect(x, y, 1, 1);
      const sim = S.sim, byId = sim.byId;
      // wires
      for (const w of S.c.wires) {
        const a = byId.get(w.from[0]), b = byId.get(w.to[0]); if (!a || !b) continue;
        const p0 = pinsOf(a).outs[w.from[1]], p1 = pinsOf(b).ins[w.to[1]];
        const on = sim.get(w.from[0], w.from[1]);
        cx.strokeStyle = S.sel?.wire === w ? acc : on ? ON : OFF; cx.lineWidth = S.sel?.wire === w ? 3.5 : 2.5;
        wirePath(cx, p0, p1); cx.stroke();
      }
      if (S.drag?.wire) { cx.strokeStyle = acc; cx.lineWidth = 2; cx.setLineDash([5, 4]); const { a, b } = S.drag.wire; wirePath(cx, a, b); cx.stroke(); cx.setLineDash([]); }
      // parts
      for (const p of S.c.parts) drawPart(cx, p, { fg, dim, line, acc, ON, OFF, bg });
      info.textContent = `${S.c.parts.length} part${S.c.parts.length === 1 ? "" : "s"}, ${S.c.wires.length} wire${S.c.wires.length === 1 ? "" : "s"}${sim.stable === false ? " · unstable (it keeps changing)" : ""}${S.dirty ? " · unsaved" : ""}`;
    }
    function wirePath(cx, a, b) { const pts = wirePoints(a, b); cx.beginPath(); cx.moveTo(pts[0].x, pts[0].y); for (const q of pts) cx.lineTo(q.x, q.y); }
    function drawPart(cx, p, k) {
      const { w, h: hh } = sizeOf(p), pins = pinsOf(p), sim = S.sim, sel = S.sel?.part === p;
      cx.lineWidth = 2;
      // pin stubs
      pins.ins.forEach((q, i) => { cx.strokeStyle = sim.input(p, i) ? k.ON : k.OFF; cx.beginPath(); cx.moveTo(q.x, q.y); cx.lineTo(p.x + (GATES.includes(p.type) || p.type === "not" || p.type === "buffer" ? 6 : 0), q.y); cx.stroke(); pinDot(cx, q, S.hover && S.hover.part === p && S.hover.side === "in" && S.hover.k === i); });
      pins.outs.forEach((q, i) => { cx.strokeStyle = sim.get(p.id, i) ? k.ON : k.OFF; cx.beginPath(); cx.moveTo(p.x + w, q.y); cx.lineTo(q.x, q.y); cx.stroke(); pinDot(cx, q, S.hover && S.hover.part === p && S.hover.side === "out" && S.hover.k === i); });
      cx.strokeStyle = sel ? k.acc : k.fg; cx.fillStyle = k.bg; cx.lineWidth = sel ? 3 : 2;
      const x = p.x, y = p.y, t = p.type, mid = y + hh / 2;
      const bubble = (bx) => { cx.beginPath(); cx.arc(bx + 4, mid, 4, 0, Math.PI * 2); cx.fill(); cx.stroke(); };
      if (t === "and" || t === "nand") { const r = hh / 2, e = t === "nand" ? w - 8 : w; cx.beginPath(); cx.moveTo(x + 6, y); cx.lineTo(x + e - r, y); cx.arc(x + e - r, mid, r, -Math.PI / 2, Math.PI / 2); cx.lineTo(x + 6, y + hh); cx.closePath(); cx.fill(); cx.stroke(); if (t === "nand") bubble(x + e); }
      else if (t === "or" || t === "nor" || t === "xor" || t === "xnor") {
        const e = t === "nor" || t === "xnor" ? w - 8 : w, l = x + 6 + (t.includes("x") ? 6 : 0);
        cx.beginPath(); cx.moveTo(l, y); cx.quadraticCurveTo(x + e * 0.6, y, x + e, mid); cx.quadraticCurveTo(x + e * 0.6, y + hh, l, y + hh); cx.quadraticCurveTo(l + 14, mid, l, y); cx.closePath(); cx.fill(); cx.stroke();
        if (t.includes("x")) { cx.beginPath(); cx.moveTo(x + 4, y); cx.quadraticCurveTo(x + 18, mid, x + 4, y + hh); cx.stroke(); }
        if (t === "nor" || t === "xnor") bubble(x + e);
      } else if (t === "not" || t === "buffer") { const e = t === "not" ? w - 8 : w; cx.beginPath(); cx.moveTo(x + 6, y); cx.lineTo(x + e, mid); cx.lineTo(x + 6, y + hh); cx.closePath(); cx.fill(); cx.stroke(); if (t === "not") bubble(x + e); }
      else if (t === "switch" || t === "button" || t === "high") {
        const on = sim.get(p.id, 0);
        cx.beginPath(); cx.roundRect(x, y, w, hh, t === "button" ? 20 : 6); cx.fillStyle = on ? k.ON : k.bg; cx.fill(); cx.stroke();
        cx.fillStyle = on ? "#fff" : k.fg; cx.font = "bold 13px system-ui, sans-serif"; cx.textAlign = "center"; cx.textBaseline = "middle"; cx.fillText(t === "high" ? "1" : on ? "1" : "0", x + w / 2, mid);
      } else if (t === "clock") {
        const on = sim.get(p.id, 0);
        cx.beginPath(); cx.roundRect(x, y, w, hh, 6); cx.fill(); cx.stroke();
        cx.strokeStyle = on ? k.ON : k.dim; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(x + 8, y + 26); cx.lineTo(x + 14, y + 26); cx.lineTo(x + 14, y + 14); cx.lineTo(x + 24, y + 14); cx.lineTo(x + 24, y + 26); cx.lineTo(x + 32, y + 26); cx.stroke();
      } else if (t === "led") {
        const on = sim.input(p, 0);
        cx.beginPath(); cx.arc(x + w / 2, mid, 16, 0, Math.PI * 2); cx.fillStyle = on ? "#ff5a4f" : "#4a2a2a"; if (on) { cx.shadowColor = "#ff5a4f"; cx.shadowBlur = 16; } cx.fill(); cx.shadowBlur = 0; cx.stroke();
      } else if (t === "hex") {
        cx.beginPath(); cx.roundRect(x, y, w, hh, 4); cx.fillStyle = "#141414"; cx.fill(); cx.stroke();
        const v = sim.shown(p), on = SEG[v] || "", sx = x + 16, sy = y + 12, L = 28, T = 5;
        const seg = { a: [sx, sy, L, T], b: [sx + L, sy, T, L], c: [sx + L, sy + L, T, L], d: [sx, sy + 2 * L, L, T], e: [sx - T + 1, sy + L, T, L], f: [sx - T + 1, sy, T, L], g: [sx, sy + L, L, T] };
        for (const [n, r] of Object.entries(seg)) { cx.fillStyle = on.includes(n) ? "#ff5a4f" : "#3a1f1f"; cx.fillRect(...r); }
        cx.fillStyle = k.dim; cx.font = "9px system-ui, sans-serif"; cx.textAlign = "right"; cx.textBaseline = "middle";
        pins.ins.forEach((q, i) => cx.fillText(String(1 << i), x - 12, q.y - 7));
      } else if (t === "dff") {
        cx.beginPath(); cx.rect(x, y, w, hh); cx.fill(); cx.stroke();
        cx.fillStyle = k.fg; cx.font = "11px system-ui, sans-serif"; cx.textBaseline = "middle";
        cx.textAlign = "left"; cx.fillText("D", x + 5, pins.ins[0].y); cx.beginPath(); cx.moveTo(x, pins.ins[1].y - 6); cx.lineTo(x + 8, pins.ins[1].y); cx.lineTo(x, pins.ins[1].y + 6); cx.stroke();
        cx.textAlign = "right"; cx.fillText("Q", x + w - 5, pins.outs[0].y); cx.fillText("Q̄", x + w - 5, pins.outs[1].y);
      }
      // label
      const tag = p.label || (GATES.includes(t) ? PARTS[t].name : t === "clock" ? `${p.hz || 1} Hz` : "");
      if (tag) { cx.fillStyle = p.label ? k.fg : k.dim; cx.font = `${p.label ? 12 : 10}px system-ui, sans-serif`; cx.textAlign = "center"; cx.textBaseline = "top"; cx.fillText(tag, x + w / 2, y + hh + 4); }
    }
    function pinDot(cx, q, hot) { cx.save(); cx.fillStyle = hot ? color("--accent", "#4c8dff") : color("--fg-faint", "#888"); cx.beginPath(); cx.arc(q.x, q.y, hot ? 5 : 3, 0, Math.PI * 2); cx.fill(); cx.restore(); }

    /* properties of the selected part */
    function renderProps() {
      const p = S.sel?.part;
      if (S.sel?.wire) { props.replaceChildren(h("div", { class: "muted small" }, "A wire."), h("button", { class: "btn sm", onclick: () => removeSel() }, "Delete wire")); return; }
      if (!p) { props.replaceChildren(h("div", { class: "muted small" }, "Click a part to change it.")); return; }
      const label = h("input", { value: p.label || "", placeholder: "Label", maxlength: 24, title: "Shown under the part and in the truth table" });
      label.addEventListener("change", () => { snapshot(); if (label.value.trim()) p.label = label.value.trim(); else delete p.label; changed(); });
      const rows = [h("div", { class: "circ-pname" }, PARTS[p.type].name), label];
      if (GATES.includes(p.type)) {
        const n = h("select", { title: "Number of inputs" }, ...[2, 3, 4, 5, 6, 7, 8].map((k) => h("option", { value: k }, `${k} inputs`)));
        n.value = insOf(p);
        n.onchange = () => { snapshot(); const k = +n.value; if (k > 2) p.inputs = k; else delete p.inputs; S.c.wires = S.c.wires.filter((w) => !(w.to[0] === p.id && w.to[1] >= k)); rebuild(); };
        rows.push(n);
      }
      if (p.type === "clock") {
        const hz = h("select", { title: "How fast it ticks" }, ...[0.25, 0.5, 1, 2, 4, 8, 16].map((k) => h("option", { value: k }, `${k} Hz`)));
        hz.value = p.hz || 1;
        hz.onchange = () => { snapshot(); p.hz = +hz.value; startClocks(); changed(); };
        rows.push(hz);
      }
      rows.push(h("button", { class: "btn sm", title: "Delete (Del)", onclick: () => removeSel() }, "Delete part"));
      props.replaceChildren(...rows);
    }

    /* editing */
    const snapshot = () => { S.undo.push(JSON.stringify(S.c)); if (S.undo.length > 200) S.undo.shift(); S.redo.length = 0; };
    function restore(from, to) { if (!from.length) return; to.push(JSON.stringify(S.c)); S.c = JSON.parse(from.pop()); S.sim.c = S.c; S.sel = null; rebuild(); }
    function rebuild() { S.sim.c = S.c; S.sim.rebuild(); startClocks(); changed(); }
    function changed() { S.dirty = true; renderProps(); draw(); }
    const nextId = () => Math.max(0, ...S.c.parts.map((p) => p.id)) + 1;
    function add(type, at) {
      snapshot();
      const p = { id: nextId(), type, x: 0, y: 0 };
      if (type === "clock") p.hz = 1;
      if (at) { p.x = at.x; p.y = at.y; }
      else {
        // a free spot near the middle of what is in view
        const cx0 = S.stage.scrollLeft + S.stage.clientWidth / 2 - 40, cy0 = S.stage.scrollTop + S.stage.clientHeight / 2 - 40;
        for (let r = 0; r < 30; r++) { const x = Math.round((cx0 + (r % 6) * 40) / G) * G, y = Math.round((cy0 + Math.floor(r / 6) * 60) / G) * G; if (!S.c.parts.some((q) => Math.abs(q.x - x) < 70 && Math.abs(q.y - y) < 60)) { p.x = x; p.y = y; break; } p.x = x; p.y = y; }
      }
      p.x = Math.max(G, Math.min(W - 100, Math.round(p.x / G) * G)); p.y = Math.max(G, Math.min(H - 100, Math.round(p.y / G) * G));
      S.c.parts.push(p); S.sel = { part: p }; rebuild();
    }
    function removeSel() {
      if (!S.sel) return;
      snapshot();
      if (S.sel.wire) S.c.wires = S.c.wires.filter((w) => w !== S.sel.wire);
      else { const id = S.sel.part.id; S.c.parts = S.c.parts.filter((p) => p.id !== id); S.c.wires = S.c.wires.filter((w) => w.from[0] !== id && w.to[0] !== id); S.sim.q.delete(id); }
      S.sel = null; rebuild();
    }
    function connect(out, inp) {
      snapshot();
      S.c.wires = S.c.wires.filter((w) => !(w.to[0] === inp.part.id && w.to[1] === inp.k)); // an input takes one wire
      S.c.wires.push({ from: [out.part.id, out.k], to: [inp.part.id, inp.k] });
      rebuild();
    }

    /* pointer */
    const pos = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    function pinAt(pt) {
      for (let i = S.c.parts.length - 1; i >= 0; i--) {
        const p = S.c.parts[i], pins = pinsOf(p);
        for (const [side, list] of [["out", pins.outs], ["in", pins.ins]]) for (let k = 0; k < list.length; k++) if (Math.hypot(list[k].x - pt.x, list[k].y - pt.y) <= 8) return { part: p, side, k, at: list[k] };
      }
      return null;
    }
    function partAt(pt) { for (let i = S.c.parts.length - 1; i >= 0; i--) { const p = S.c.parts[i], { w, h: hh } = sizeOf(p); if (pt.x >= p.x - 2 && pt.x <= p.x + w + 2 && pt.y >= p.y - 2 && pt.y <= p.y + hh + 2) return p; } return null; }
    function wireAt(pt) {
      for (const w of S.c.wires) {
        const a = S.sim.byId.get(w.from[0]), b = S.sim.byId.get(w.to[0]); if (!a || !b) continue;
        const pts = wirePoints(pinsOf(a).outs[w.from[1]], pinsOf(b).ins[w.to[1]]);
        for (let i = 1; i < pts.length; i++) if (segDist(pt, pts[i - 1], pts[i]) < 6) return w;
      }
      return null;
    }
    canvas.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      canvas.focus();
      const pt = pos(e), pin = pinAt(pt);
      if (pin) { S.drag = { pin, wire: { a: pin.at, b: pt } }; canvas.setPointerCapture(e.pointerId); draw(); return; }
      const p = partAt(pt);
      if (p) {
        S.sel = { part: p }; renderProps();
        if (p.type === "button") { S.sim.held.add(p.id); S.sim.settle(); }
        S.drag = { part: p, dx: pt.x - p.x, dy: pt.y - p.y, moved: false, snap: JSON.stringify(S.c) };
        canvas.setPointerCapture(e.pointerId); draw(); return;
      }
      const w = wireAt(pt);
      S.sel = w ? { wire: w } : null; renderProps(); draw();
      if (!w) { S.drag = { pan: true, x: e.clientX, y: e.clientY, sl: S.stage.scrollLeft, st: S.stage.scrollTop }; canvas.setPointerCapture(e.pointerId); }
    });
    canvas.addEventListener("pointermove", (e) => {
      const pt = pos(e), d = S.drag;
      if (!d) { const hp = pinAt(pt); const key = hp ? hp.part.id + hp.side + hp.k : ""; if (key !== (S.hoverKey || "")) { S.hover = hp; S.hoverKey = key; draw(); } canvas.style.cursor = hp ? "crosshair" : partAt(pt) ? "move" : "default"; return; }
      if (d.pan) { S.stage.scrollLeft = d.sl - (e.clientX - d.x); S.stage.scrollTop = d.st - (e.clientY - d.y); return; }
      if (d.pin) { d.wire.b = pt; S.hover = pinAt(pt); draw(); return; }
      const nx = Math.max(G, Math.min(W - 100, Math.round((pt.x - d.dx) / G) * G)), ny = Math.max(G, Math.min(H - 100, Math.round((pt.y - d.dy) / G) * G));
      if (nx !== d.part.x || ny !== d.part.y) { d.part.x = nx; d.part.y = ny; d.moved = true; draw(); }
    });
    function endDrag(e) {
      const d = S?.drag; if (!d) return;
      S.drag = null;
      if (d.pin) {
        const to = pinAt(pos(e));
        if (to && to.side !== d.pin.side && to.part !== d.pin.part) { const [out, inp] = d.pin.side === "out" ? [d.pin, to] : [to, d.pin]; connect(out, inp); }
        else draw();
        return;
      }
      if (d.part) {
        if (d.part.type === "button") { S.sim.held.delete(d.part.id); S.sim.settle(); }
        if (d.moved) { S.undo.push(d.snap); S.redo.length = 0; changed(); }
        else if (d.part.type === "switch") { snapshot(); d.part.on = !d.part.on; if (!d.part.on) delete d.part.on; S.sim.settle(); changed(); }
        else draw();
      }
    }
    canvas.addEventListener("pointerup", endDrag); canvas.addEventListener("pointercancel", endDrag);
    canvas.addEventListener("dblclick", (e) => { const p = partAt(pos(e)); if (p) { S.sel = { part: p }; renderProps(); props.querySelector("input")?.focus(); } });
    // drag a part from the palette onto the board
    palette.addEventListener("pointerdown", (e) => {
      const b = e.target.closest("button[data-type]"); if (!b) return;
      const type = b.dataset.type, start = { x: e.clientX, y: e.clientY };
      const move = (ev) => { if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 6) canvas.style.cursor = "copy"; };
      const up = (ev) => {
        removeEventListener("pointermove", move); removeEventListener("pointerup", up); canvas.style.cursor = "";
        const r = canvas.getBoundingClientRect(), s = stage.getBoundingClientRect();
        if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 6 && ev.clientX >= s.left && ev.clientX <= s.right && ev.clientY >= s.top && ev.clientY <= s.bottom) {
          b.dataset.dropped = "1"; add(type, { x: ev.clientX - r.left - 20, y: ev.clientY - r.top - 20 });
        }
      };
      addEventListener("pointermove", move); addEventListener("pointerup", up);
    });
    palette.addEventListener("click", (e) => { const b = e.target.closest("button[data-dropped]"); if (b) { e.stopImmediatePropagation(); delete b.dataset.dropped; } }, true);
    stage.addEventListener("scroll", () => draw());

    /* clocks */
    function startClocks() {
      for (const t of S.timers) clearInterval(t);
      S.timers = [];
      if (!S.clocksOn) return;
      for (const p of S.c.parts) if (p.type === "clock") S.timers.push(setInterval(() => { if (!S) return; S.sim.clock.set(p.id, 1 - (S.sim.clock.get(p.id) || 0)); S.sim.settle(); draw(); }, 500 / (p.hz || 1)));
    }
    function tickClocks() { for (const p of S.c.parts) if (p.type === "clock") S.sim.clock.set(p.id, 1 - (S.sim.clock.get(p.id) || 0)); S.sim.settle(); draw(); }
    clockBtn.onclick = () => { S.clocksOn = !S.clocksOn; clockBtn.classList.toggle("on", S.clocksOn); clockBtn.textContent = S.clocksOn ? "Clocks on" : "Clocks paused"; startClocks(); };

    /* truth table */
    function showTable() {
      const t = truthTable(S.c);
      if (t.error) return toast(t.error, "info", 5000);
      const head = [...t.inputs, ...t.outputs];
      const table = h("table", { class: "circ-table" }, h("thead", {}, h("tr", {}, ...head.map((x, i) => h("th", { class: i === t.inputs.length ? "sep" : "" }, x)))),
        h("tbody", {}, ...t.rows.map((r) => h("tr", {}, ...r.map((v, i) => h("td", { class: (i === t.inputs.length ? "sep " : "") + (i >= t.inputs.length && (v === 1 || (typeof v === "string" && v !== "0")) ? "on" : "") }, String(v)))))));
      const panel = h("div", { class: "spr-ask" }, h("div", { class: "spr-ask-box circ-table-box" },
        h("div", { class: "spr-ask-title" }, "Truth table"),
        t.unstable ? h("p", {}, "Some rows never settled (the circuit keeps changing), so their outputs may vary.") : "",
        h("p", {}, "Flip-flops start at 0 in every row."),
        h("div", { class: "circ-table-wrap" }, table),
        h("div", { class: "spr-ask-foot" },
          h("button", { class: "btn", onclick: () => { navigator.clipboard?.writeText(tableMarkdown(t)).then(() => toast("Copied the table as Markdown", "ok"), () => toast("Could not copy", "error")); } }, "Copy as Markdown"),
          h("button", { class: "btn primary", onclick: () => panel.remove() }, "Close"))));
      panel.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); panel.remove(); root.focus(); } });
      root.append(panel);
      panel.querySelector(".btn.primary").focus();
    }

    /* files */
    async function save() {
      let p = pathInput.value.trim().replace(/^\/+/, "");
      if (!p) { toast("Give the circuit a file name, like circuits/adder.circ", "warn"); return false; }
      if (!/\.circ$/i.test(p)) p += ".circ";
      pathInput.value = p;
      A.writeFiles({ [p]: circuitText(S.c) });
      if (p !== S.path) A.rerenderFiles?.();
      S.path = p; S.dirty = false; draw();
      toast(`Saved ${p}`, "ok");
      return true;
    }
    async function close() {
      if (!S) return;
      if (S.dirty) {
        const v = await ask({ title: "Unsaved circuit", message: "Save your changes before closing?", buttons: [{ label: "Cancel" }, { label: "Discard", value: "discard" }, { label: "Save", value: "save", primary: true }] });
        if (!v) return;
        if (v === "save" && !(await save())) return;
        if (S) S.dirty = false;
      }
      A.closeModal();
    }
    root.addEventListener("keydown", (e) => {
      if (e.target.closest(".spr-ask")) return;
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); if (S.drag) { S.drag = null; draw(); } else close(); return; }
      const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
      if (mod && k === "s") { e.preventDefault(); e.stopPropagation(); save(); return; }
      if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
      if (mod && k === "z" && !e.shiftKey) { e.preventDefault(); restore(S.undo, S.redo); }
      else if (mod && (k === "y" || (k === "z" && e.shiftKey))) { e.preventDefault(); restore(S.redo, S.undo); }
      else if ((k === "delete" || k === "backspace") && S.sel) { e.preventDefault(); removeSel(); }
    }, true);
    A.openModal(root, () => {
      const was = S; for (const t of was?.timers || []) clearInterval(t); S = null;
      if (was?.dirty) { toast("The circuit has unsaved changes: save or discard them first", "info"); show(was.path, was.c); Object.assign(S, { undo: was.undo, redo: was.redo, dirty: true }); draw(); }
    });
    size(); renderProps(); startClocks();
    requestAnimationFrame(() => { if (!S) return; draw(); root.focus(); });
  }

  return {
    open,
    isCircuit: (p) => /\.circ$/i.test(p),
    commands: [
      { id: "circ-new", label: "Circuit: New Circuit…", cat: "File", run: newFile },
      { id: "circ-open", label: "Circuit: Open Circuit…", cat: "File", run: () => open() },
    ],
  };
}
