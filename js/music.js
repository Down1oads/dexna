// Chiptune Maker: write music for games in the style of old consoles. Four channels (two pulse waves, a
// stepped triangle and a drum kit made of noise), patterns drawn on a piano roll, a song that plays the
// patterns in order, and a WAV export. Songs are saved as small JSON files (.chip).

import { RATE, encodeWav } from "./sfx.js";
import { askIn } from "./modalask.js";

export const CHANNELS = [
  { name: "Pulse 1", kind: "pulse", color: "#4c8dff" },
  { name: "Pulse 2", kind: "pulse", color: "#2fb67c" },
  { name: "Triangle", kind: "triangle", color: "#e0a030" },
  { name: "Drums", kind: "drums", color: "#d0508a" },
];
export const DRUMS = ["Kick", "Snare", "Closed hat", "Open hat", "Clap", "Low tom", "High tom", "Crash"];
export const DUTIES = [0.125, 0.25, 0.5, 0.75];
export const LOW = 36, HIGH = 95; // C2 to B6
const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export const noteName = (n) => NAMES[n % 12] + (Math.floor(n / 12) - 1);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** A short original tune, so a new song plays something right away. Notes are [step, note, length]. */
export function newSong() {
  const A = [
    [[0, 72, 2], [2, 76, 2], [4, 79, 4], [8, 77, 2], [10, 76, 2], [12, 74, 4]],
    [[0, 60, 1], [1, 64, 1], [2, 67, 1], [3, 64, 1], [4, 60, 1], [5, 64, 1], [6, 67, 1], [7, 64, 1], [8, 62, 1], [9, 65, 1], [10, 69, 1], [11, 65, 1], [12, 62, 1], [13, 65, 1], [14, 69, 1], [15, 65, 1]],
    [[0, 48, 3], [4, 48, 3], [8, 50, 3], [12, 50, 3]],
    [[0, 0, 1], [2, 2, 1], [4, 1, 1], [6, 2, 1], [8, 0, 1], [10, 2, 1], [12, 1, 1], [14, 3, 1]],
  ];
  const B = [
    [[0, 76, 2], [2, 74, 2], [4, 72, 2], [6, 71, 2], [8, 72, 6], [14, 67, 2]],
    [[0, 57, 1], [1, 60, 1], [2, 64, 1], [3, 60, 1], [4, 55, 1], [5, 59, 1], [6, 62, 1], [7, 59, 1], [8, 60, 1], [9, 64, 1], [10, 67, 1], [11, 64, 1], [12, 60, 1], [13, 64, 1], [14, 67, 1], [15, 72, 1]],
    [[0, 45, 3], [4, 43, 3], [8, 48, 6], [14, 43, 2]],
    [[0, 0, 1], [2, 2, 1], [4, 1, 1], [6, 2, 1], [8, 0, 1], [9, 0, 1], [10, 2, 1], [12, 1, 1], [13, 4, 1], [14, 2, 1], [15, 2, 1]],
  ];
  return {
    dexnaChip: 1, tempo: 132, steps: 16,
    channels: [{ duty: 0.25, volume: 0.5 }, { duty: 0.125, volume: 0.32 }, { volume: 0.8 }, { volume: 0.6 }],
    patterns: [{ name: "A", notes: A }, { name: "B", notes: B }],
    order: [0, 0, 1, 0],
  };
}
export const emptyPattern = (name) => ({ name, notes: [[], [], [], []] });

/** What is wrong with a song file, or null. */
export function songProblem(s) {
  if (!s || typeof s !== "object") return "it is not a song";
  if (!s.dexnaChip) return "it is not a Chiptune Maker song (no dexnaChip field)";
  if (!Array.isArray(s.patterns) || !s.patterns.length) return "it has no patterns";
  if (!Array.isArray(s.order)) return "it has no song order";
  for (const p of s.patterns) if (!p || !Array.isArray(p.notes)) return "a pattern has no notes list";
  return null;
}
/** Fill in defaults and keep every value in range. */
export function normalizeSong(s) {
  const out = { dexnaChip: 1, tempo: clamp(Math.round(+s.tempo || 120), 30, 300), steps: [8, 12, 16, 24, 32, 48, 64].includes(+s.steps) ? +s.steps : 16 };
  if (s.title) out.title = String(s.title);
  const defs = newSong().channels;
  out.channels = CHANNELS.map((c, i) => {
    const src = (s.channels || [])[i] || {};
    const ch = { volume: clamp(+(src.volume ?? defs[i].volume), 0, 1) };
    if (c.kind === "pulse") ch.duty = DUTIES.includes(+src.duty) ? +src.duty : defs[i].duty;
    if (src.mute) ch.mute = true;
    return ch;
  });
  out.patterns = s.patterns.map((p, k) => ({
    name: String(p.name || String.fromCharCode(65 + (k % 26))),
    notes: CHANNELS.map((c, ch) => (Array.isArray(p.notes[ch]) ? p.notes[ch] : [])
      .filter((n) => Array.isArray(n) && n.length >= 2 && Number.isFinite(+n[0]) && Number.isFinite(+n[1]))
      .map(([st, n, l = 1]) => [clamp(Math.round(st), 0, out.steps - 1), c.kind === "drums" ? clamp(Math.round(n), 0, DRUMS.length - 1) : clamp(Math.round(n), LOW, HIGH), c.kind === "drums" ? 1 : clamp(Math.round(l), 1, out.steps)])
      .sort((a, b) => a[0] - b[0] || a[1] - b[1])),
  }));
  out.order = s.order.map((i) => Math.round(+i)).filter((i) => i >= 0 && i < out.patterns.length);
  if (!out.order.length) out.order = [0];
  return out;
}
/** The file text: readable JSON with each channel's notes on one line. */
export function songText(s) {
  const j = JSON.stringify;
  const head = { dexnaChip: 1, ...(s.title ? { title: s.title } : {}), tempo: s.tempo, steps: s.steps };
  const lines = Object.entries(head).map(([k, v]) => `  ${j(k)}: ${j(v)},`);
  lines.push(`  "channels": [\n${s.channels.map((c) => "    " + j(c)).join(",\n")}\n  ],`);
  lines.push(`  "patterns": [\n${s.patterns.map((p) => `    { "name": ${j(p.name)}, "notes": [\n${p.notes.map((ns) => "      " + j(ns)).join(",\n")}\n    ] }`).join(",\n")}\n  ],`);
  lines.push(`  "order": ${j(s.order)}`);
  return `{\n${lines.join("\n")}\n}\n`;
}

/** The note covering (step, note) in a channel's list, or -1. */
export const noteAt = (list, step, n) => list.findIndex(([s, m, l]) => m === n && step >= s && step < s + l);

export const stepSeconds = (song) => 60 / song.tempo / 4;
export const patternSeconds = (song) => song.steps * stepSeconds(song);
export const songSeconds = (song, pattern = null) => (pattern == null ? song.order.length : 1) * patternSeconds(song);
const TAIL = 1.0; // room for the last notes to ring out

function rng(seed) { let x = seed >>> 0 || 1; return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return ((x >>> 0) / 4294967296) * 2 - 1; }; }

/** Add one note of a channel to the buffer. */
function voice(out, kind, duty, n, start, dur, gain, rate, noise) {
  const i0 = Math.floor(start * rate);
  if (kind === "drums") return drum(out, n, i0, gain, rate, noise);
  const f = 440 * Math.pow(2, (n - 69) / 12), rel = kind === "triangle" ? 0.012 : 0.04, len = Math.floor((dur + rel) * rate), d = dur * rate;
  let ph = 0;
  for (let i = 0; i < len && i0 + i < out.length; i++) {
    const t = i / rate;
    let env = Math.min(1, t / 0.003);
    if (kind === "pulse") env *= 0.72 + 0.28 * Math.exp(-t * 5);
    if (i > d) env *= Math.max(0, 1 - (i - d) / (rel * rate));
    ph += f / rate; ph -= Math.floor(ph);
    const v = kind === "pulse" ? (ph < duty ? 1 : -1) : Math.round((1 - 4 * Math.abs(ph - 0.5)) * 7.5) / 7.5;
    out[i0 + i] += v * env * gain;
  }
}
function drum(out, n, i0, gain, rate, noise) {
  const name = DRUMS[n];
  const len = Math.floor(({ Kick: 0.3, Snare: 0.22, "Closed hat": 0.07, "Open hat": 0.4, Clap: 0.22, "Low tom": 0.32, "High tom": 0.26, Crash: 1.1 })[name] * rate);
  let ph = 0, held = 0, prev = 0;
  for (let i = 0; i < len && i0 + i < out.length; i++) {
    const t = i / rate;
    let v = 0;
    if (name === "Kick" || name === "Low tom" || name === "High tom") {
      const [hi, lo, k, dec] = name === "Kick" ? [160, 42, 22, 11] : name === "Low tom" ? [150, 85, 7, 9] : [240, 140, 7, 10];
      ph += (lo + (hi - lo) * Math.exp(-t * k)) / rate; ph -= Math.floor(ph);
      v = Math.round((1 - 4 * Math.abs(ph - 0.5)) * 7.5) / 7.5 * Math.exp(-t * dec);
      if (name === "Kick" && t < 0.004) v += noise() * 0.6;
    } else {
      // noise held for a few samples: shorter is brighter, like a sound chip's noise clock
      const hold = name === "Snare" || name === "Clap" ? 3 : name === "Crash" ? 2 : 1;
      if (i % hold === 0) held = noise();
      let x = held;
      if (name.includes("hat")) { x = held - prev; prev = held; } // a crude high-pass for a thin hat
      const env = name === "Snare" ? Math.exp(-t * 20) : name === "Closed hat" ? Math.exp(-t * 55) : name === "Open hat" ? Math.exp(-t * 8) : name === "Crash" ? Math.exp(-t * 3.2) : (t < 0.03 ? (Math.floor(t / 0.01) % 2 ? 0.5 : 1) : Math.exp(-(t - 0.03) * 18));
      v = x * env * (name.includes("hat") ? 0.55 : 0.8);
      if (name === "Snare") { ph += 185 / rate; ph -= Math.floor(ph); v += Math.sin(ph * 2 * Math.PI) * Math.exp(-t * 28) * 0.5; }
    }
    out[i0 + i] += v * gain;
  }
}

/** The whole song (or one pattern) as samples from -1 to 1. */
export function renderSong(song, { rate = RATE, pattern = null, tail = TAIL } = {}) {
  const seq = pattern == null ? song.order : [pattern];
  const st = stepSeconds(song), pl = patternSeconds(song);
  const out = new Float32Array(Math.ceil((seq.length * pl + tail) * rate));
  const noise = rng(0x9e3779b9);
  seq.forEach((pi, k) => {
    const pat = song.patterns[pi]; if (!pat) return;
    CHANNELS.forEach((c, ch) => {
      const cfg = song.channels[ch] || {};
      if (cfg.mute || !cfg.volume) return;
      const gain = 0.32 * cfg.volume * (c.kind === "triangle" ? 1.25 : 1);
      for (const [s, n, l] of pat.notes[ch] || []) voice(out, c.kind, cfg.duty ?? 0.5, n, k * pl + s * st, l * st, gain, rate, noise);
    });
  });
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i] * 1.2) / 1.05;
  return out;
}
/** One note on its own, for hearing a key or a note you just placed. */
export function renderNote(song, ch, n, steps = 1, rate = RATE) {
  const c = CHANNELS[ch], cfg = song.channels[ch] || {};
  const dur = Math.min(0.6, steps * stepSeconds(song)), out = new Float32Array(Math.ceil((dur + 1.2) * rate));
  voice(out, c.kind, cfg.duty ?? 0.5, n, 0, dur, 0.32 * Math.max(0.3, cfg.volume ?? 0.5), rate, rng(7));
  return out;
}

export function createMusic(A) {
  const { h, toast, icon } = A;
  let S = null, ctx = null;
  const songs = () => Object.keys(A.currentFiles()).filter((p) => /\.chip$/i.test(p)).sort();
  const freeName = (base) => { const f = A.currentFiles(); if (f[base + ".chip"] == null) return base + ".chip"; for (let i = 2; ; i++) if (f[`${base}${i}.chip`] == null) return `${base}${i}.chip`; };
  const audio = () => { ctx ||= new (window.AudioContext || window.webkitAudioContext)(); ctx.resume?.(); return ctx; };

  async function newSongFile() {
    const path = freeName("music/song");
    A.writeFiles({ [path]: songText(newSong()) });
    A.rerenderFiles?.();
    open(path);
  }
  function open(path) {
    if (!path) {
      const list = songs();
      return A.quickPick({ placeholder: "Open which song?", source: () => [{ label: "New song…", run: newSongFile }, ...list.map((p) => ({ label: p, run: () => open(p) }))] });
    }
    let raw;
    try { raw = JSON.parse(A.textOf(path) ?? A.currentFiles()[path]); } catch (e) { return toast(`${path} is not valid JSON: ${e.message}`, "error"); }
    const problem = songProblem(raw);
    if (problem) return toast(`${path}: ${problem}`, "error", 7000);
    show(path, normalizeSong(raw));
  }

  function show(path, song) {
    if (S) A.closeModal();
    const stage = h("div", { class: "mus-stage" });
    const canvas = h("canvas", { class: "mus-roll" });
    stage.append(canvas);
    const pathInput = h("input", { class: "sfx-path", value: path, spellcheck: "false", title: "Where the song is saved" });
    const info = h("span", { class: "muted small mus-info" });
    const playBtn = h("button", { class: "btn primary sm mus-play", title: "Play or stop (Space)", onclick: () => (S.src ? stop() : play()) }, "Play");
    const modeBtn = h("button", { class: "btn sm spr-toggle", title: "Play the whole song, or only the pattern you are editing" }, "Song");
    const loopBtn = h("button", { class: "btn sm spr-toggle on", title: "Start again at the end" }, "Loop");
    const tempo = h("input", { type: "number", class: "mus-num", min: 30, max: 300, value: song.tempo, title: "Beats per minute" });
    const stepsSel = h("select", { class: "mus-num", title: "Steps per pattern (4 steps make a beat)" }, ...[8, 12, 16, 24, 32, 48, 64].map((n) => h("option", { value: n }, n)));
    stepsSel.value = song.steps;
    const chBox = h("div", { class: "mus-chs" }), patBox = h("div", { class: "mus-chips" }), orderBox = h("div", { class: "mus-chips" });
    const root = h("div", { class: "modal spr-modal mus-modal", tabindex: "-1" },
      h("div", { class: "modal-head" }, h("span", { class: "spr-title" }, "Chiptune Maker"), info,
        h("span", { class: "spr-head-acts" }, pathInput,
          h("button", { class: "btn sm", title: "Save the song as a WAV file next to it", onclick: () => exportWav() }, "Export WAV"),
          h("button", { class: "btn sm primary", title: "Save (Ctrl+S)", onclick: () => save() }, "Save"),
          h("button", { class: "btn icon sm", title: "Close (Esc)", onclick: () => close() }, icon("close")))),
      h("div", { class: "mus-bar" }, playBtn, modeBtn, loopBtn,
        h("label", { class: "mus-field" }, "Tempo", tempo), h("label", { class: "mus-field" }, "Steps", stepsSel),
        h("span", { class: "muted small mus-hint" }, "Click to add a note, drag to lengthen it, click a note to remove it. Space plays.")),
      h("div", { class: "mus-body" },
        h("div", { class: "spr-side mus-side" },
          h("div", { class: "sfx-label" }, "Channels"), chBox,
          h("div", { class: "sfx-label" }, "Patterns"), patBox,
          h("div", { class: "spr-frame-acts" },
            h("button", { class: "btn sm", title: "A new empty pattern", onclick: () => addPattern(false) }, "New"),
            h("button", { class: "btn sm", title: "A copy of this pattern", onclick: () => addPattern(true) }, "Copy"),
            h("button", { class: "btn sm", title: "Remove every note in this channel of the pattern", onclick: () => clearChannel() }, "Clear channel"),
            h("button", { class: "btn sm", title: "Delete this pattern", onclick: () => deletePattern() }, "Delete")),
          h("div", { class: "sfx-label" }, "Song order"), orderBox,
          h("div", { class: "spr-frame-acts" },
            h("button", { class: "btn sm", title: "Play the pattern you are editing after the others", onclick: () => { snapshot(); S.song.order.push(S.pat); changed(); } }, "Add pattern"),
            h("button", { class: "btn sm", title: "Remove the last pattern from the song", onclick: () => { if (S.song.order.length < 2) return; snapshot(); S.song.order.pop(); changed(); } }, "Remove last"))),
        stage));
    S = { path, song, root, canvas, stage, info, playBtn, chBox, patBox, orderBox, ch: 0, pat: song.order[0] ?? 0, songMode: true, loop: true, undo: [], redo: [], dirty: false, src: null, drag: null };
    const ask = (opts) => askIn(root, h, opts);

    /* layout and drawing */
    const KEYS = 46;
    const rows = () => (CHANNELS[S.ch].kind === "drums" ? DRUMS.map((_, i) => DRUMS.length - 1 - i) : Array.from({ length: HIGH - LOW + 1 }, (_, i) => HIGH - i));
    const rowH = () => (CHANNELS[S.ch].kind === "drums" ? 28 : 15);
    function geom() { const n = S.song.steps, w = Math.max(16, Math.floor((stage.clientWidth - KEYS - 2) / n)); return { cw: w, rh: rowH(), W: KEYS + w * n, H: rowH() * rows().length }; }
    function draw() {
      if (!S) return;
      const g = geom(), dpr = devicePixelRatio || 1;
      if (canvas.width !== Math.round(g.W * dpr) || canvas.height !== Math.round(g.H * dpr)) { canvas.width = Math.round(g.W * dpr); canvas.height = Math.round(g.H * dpr); canvas.style.width = g.W + "px"; canvas.style.height = g.H + "px"; }
      const cx = canvas.getContext("2d"), css = getComputedStyle(document.documentElement), v = (k, d) => css.getPropertyValue(k).trim() || d;
      cx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const bg = v("--bg-1", v("--bg", "#1e1e1e")), line = v("--border", "#444"), dim = v("--fg-faint", "#777"), fg = v("--fg", "#ddd");
      cx.fillStyle = bg; cx.fillRect(0, 0, g.W, g.H);
      const list = rows(), drums = CHANNELS[S.ch].kind === "drums", pat = S.song.patterns[S.pat];
      list.forEach((n, r) => {
        const y = r * g.rh, black = !drums && [1, 3, 6, 8, 10].includes(n % 12);
        if (black) { cx.fillStyle = "rgba(128,128,128,.10)"; cx.fillRect(KEYS, y, g.W - KEYS, g.rh); }
        cx.fillStyle = black ? "rgba(128,128,128,.28)" : "rgba(128,128,128,.12)"; cx.fillRect(0, y, KEYS - 2, g.rh - 1);
        if (drums || n % 12 === 0) { cx.fillStyle = drums ? fg : dim; cx.font = `${drums ? 11 : 10}px system-ui, sans-serif`; cx.textBaseline = "middle"; cx.fillText(drums ? DRUMS[n] : noteName(n), 4, y + g.rh / 2, KEYS - 8); }
        if (!drums && n % 12 === 0) { cx.fillStyle = line; cx.fillRect(KEYS, y + g.rh - 1, g.W - KEYS, 1); }
        else if (drums) { cx.fillStyle = line; cx.fillRect(KEYS, y + g.rh - 1, g.W - KEYS, 1); }
      });
      for (let s = 0; s <= S.song.steps; s++) { cx.fillStyle = s % 4 ? "rgba(128,128,128,.14)" : line; cx.fillRect(KEYS + s * g.cw, 0, 1, g.H); }
      const rowOf = (n) => list.indexOf(n);
      if (!drums) CHANNELS.forEach((c, ch) => {
        if (ch === S.ch || c.kind === "drums") return;
        cx.fillStyle = c.color + "40";
        for (const [s, n, l] of pat.notes[ch]) { const r = rowOf(n); if (r >= 0) cx.fillRect(KEYS + s * g.cw + 1, r * g.rh + 2, l * g.cw - 2, g.rh - 4); }
      });
      const col = CHANNELS[S.ch].color;
      for (const [s, n, l] of pat.notes[S.ch]) {
        const r = rowOf(n); if (r < 0) continue;
        cx.fillStyle = col; cx.fillRect(KEYS + s * g.cw + 1, r * g.rh + 1, l * g.cw - 2, g.rh - 2);
        cx.fillStyle = "rgba(255,255,255,.35)"; cx.fillRect(KEYS + s * g.cw + 1, r * g.rh + 1, 2, g.rh - 2);
      }
      if (S.head && S.head.pat === S.pat) { cx.fillStyle = fg; cx.fillRect(KEYS + S.head.step * g.cw, 0, 2, g.H); }
      if (S.song.channels[S.ch].mute) { cx.fillStyle = "rgba(0,0,0,.25)"; cx.fillRect(KEYS, 0, g.W - KEYS, g.H); }
    }
    function renderSide() {
      chBox.replaceChildren(...CHANNELS.map((c, i) => {
        const cfg = S.song.channels[i];
        const vol = h("input", { type: "range", min: 0, max: 1, step: 0.05, value: cfg.volume, title: "Volume" });
        vol.addEventListener("input", () => { cfg.volume = +vol.value; S.dirty = true; status(); restartSoon(); });
        vol.addEventListener("pointerdown", () => snapshot());
        const mute = h("button", { class: "btn sm spr-toggle" + (cfg.mute ? " on" : ""), title: "Mute this channel" }, "M");
        mute.onclick = (e) => { e.stopPropagation(); snapshot(); cfg.mute = !cfg.mute; if (!cfg.mute) delete cfg.mute; changed(); };
        const parts = [h("span", { class: "mus-dot", style: `background:${c.color}` }), h("span", { class: "mus-chname" }, c.name), mute];
        const row = h("div", { class: "mus-ch" + (i === S.ch ? " on" : ""), title: `Edit ${c.name} (${i + 1})` }, h("div", { class: "mus-chtop" }, ...parts), vol);
        if (c.kind === "pulse") {
          const duty = h("select", { class: "mus-duty", title: "Pulse width: changes the tone" }, ...DUTIES.map((d) => h("option", { value: d }, `${d * 100}%`)));
          duty.value = cfg.duty;
          duty.onchange = () => { snapshot(); cfg.duty = +duty.value; changed(); };
          duty.onclick = (e) => e.stopPropagation();
          row.append(duty);
        }
        row.onclick = (e) => { if (e.target.closest("input, select, button")) return; S.ch = i; renderSide(); draw(); scrollToNotes(); };
        return row;
      }));
      patBox.replaceChildren(...S.song.patterns.map((p, i) => h("button", { class: "btn sm mus-chip" + (i === S.pat ? " on" : ""), title: `Edit pattern ${p.name}`, onclick: () => { S.pat = i; renderSide(); draw(); } }, p.name)));
      orderBox.replaceChildren(...S.song.order.map((pi, k) => h("button", { class: "btn sm mus-chip" + (S.head && S.head.k === k && S.songMode ? " playing" : "") + (pi === S.pat ? " on" : ""), title: `Part ${k + 1}: pattern ${S.song.patterns[pi].name}. Click to edit it; right-click to remove it from the song`, onclick: () => { S.pat = pi; renderSide(); draw(); }, oncontextmenu: (e) => { e.preventDefault(); if (S.song.order.length < 2) return; snapshot(); S.song.order.splice(k, 1); changed(); } }, S.song.patterns[pi].name)));
      status();
    }
    function status() {
      const secs = songSeconds(S.song);
      info.textContent = `${S.song.patterns.length} pattern${S.song.patterns.length === 1 ? "" : "s"}, ${Math.floor(secs / 60)}:${String(Math.round(secs % 60)).padStart(2, "0")}${S.dirty ? " · unsaved" : ""}`;
    }
    function scrollToNotes() {
      if (CHANNELS[S.ch].kind === "drums") { stage.scrollTop = 0; return; }
      const notes = S.song.patterns[S.pat].notes[S.ch];
      const mid = notes.length ? notes.reduce((a, n) => a + n[1], 0) / notes.length : 66;
      stage.scrollTop = Math.max(0, (HIGH - mid) * rowH() - stage.clientHeight / 2);
    }

    /* editing */
    const snapshot = () => { S.undo.push(JSON.stringify(S.song)); if (S.undo.length > 200) S.undo.shift(); S.redo.length = 0; };
    function restore(from, to) { if (!from.length) return; to.push(JSON.stringify(S.song)); S.song = JSON.parse(from.pop()); S.pat = Math.min(S.pat, S.song.patterns.length - 1); syncInputs(); changed(); }
    function changed() { S.dirty = true; renderSide(); draw(); restartSoon(); }
    function syncInputs() { tempo.value = S.song.tempo; stepsSel.value = S.song.steps; }
    function cellAt(e) {
      const g = geom(), r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      const row = Math.floor(y / g.rh), list = rows();
      if (row < 0 || row >= list.length) return null;
      return { key: x < KEYS, step: clamp(Math.floor((x - KEYS) / g.cw), 0, S.song.steps - 1), n: list[row] };
    }
    canvas.addEventListener("pointerdown", (e) => {
      const c = cellAt(e); if (!c) return;
      if (c.key) { preview(c.n, 1); return; }
      const list = S.song.patterns[S.pat].notes[S.ch];
      const at = noteAt(list, c.step, c.n);
      snapshot();
      if (at >= 0 || e.button === 2) { if (at >= 0) list.splice(at, 1); changed(); return; }
      const note = [c.step, c.n, 1];
      list.push(note); list.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      preview(c.n, 1);
      if (CHANNELS[S.ch].kind !== "drums") { S.drag = { note, list }; canvas.setPointerCapture(e.pointerId); }
      changed();
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!S.drag) { const c = cellAt(e); canvas.title = c ? (c.key ? (CHANNELS[S.ch].kind === "drums" ? DRUMS[c.n] : noteName(c.n)) + ": click to hear it" : `${CHANNELS[S.ch].kind === "drums" ? DRUMS[c.n] : noteName(c.n)}, step ${c.step + 1}`) : ""; return; }
      const c = cellAt(e); if (!c) return;
      const { note, list } = S.drag;
      // a note can grow until the next note on the same row
      const next = Math.min(S.song.steps, ...list.filter((m) => m !== note && m[1] === note[1] && m[0] > note[0]).map((m) => m[0]));
      const l = clamp(c.step - note[0] + 1, 1, next - note[0]);
      if (l !== note[2]) { note[2] = l; draw(); }
    });
    const endDrag = () => { if (S?.drag) { S.drag = null; changed(); } };
    canvas.addEventListener("pointerup", endDrag); canvas.addEventListener("pointercancel", endDrag);
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    tempo.addEventListener("change", () => { const v = clamp(Math.round(+tempo.value || 120), 30, 300); if (v === S.song.tempo) { tempo.value = v; return; } snapshot(); S.song.tempo = v; tempo.value = v; changed(); });
    stepsSel.addEventListener("change", () => {
      snapshot(); S.song.steps = +stepsSel.value;
      for (const p of S.song.patterns) p.notes = p.notes.map((list) => list.filter((n) => n[0] < S.song.steps).map(([s, n, l]) => [s, n, Math.min(l, S.song.steps - s)]));
      changed();
    });
    modeBtn.classList.add("on");
    modeBtn.onclick = () => { S.songMode = !S.songMode; modeBtn.classList.toggle("on", S.songMode); modeBtn.textContent = S.songMode ? "Song" : "Pattern"; if (S.src) play(); };
    loopBtn.onclick = () => { S.loop = !S.loop; loopBtn.classList.toggle("on", S.loop); if (S.src) play(); };
    function addPattern(copy) {
      if (S.song.patterns.length >= 52) return toast("A song can have 52 patterns", "info");
      snapshot();
      const used = new Set(S.song.patterns.map((p) => p.name));
      let name = ""; for (let i = 0; i < 52 && (!name || used.has(name)); i++) name = i < 26 ? String.fromCharCode(65 + i) : String.fromCharCode(97 + i - 26);
      const p = copy ? { name, notes: JSON.parse(JSON.stringify(S.song.patterns[S.pat].notes)) } : emptyPattern(name);
      S.song.patterns.push(p); S.pat = S.song.patterns.length - 1; changed();
    }
    function clearChannel() { const list = S.song.patterns[S.pat].notes[S.ch]; if (!list.length) return; snapshot(); list.length = 0; changed(); }
    async function deletePattern() {
      if (S.song.patterns.length < 2) return toast("A song needs at least one pattern", "info");
      const p = S.song.patterns[S.pat];
      if (p.notes.some((l) => l.length) && (await ask({ title: "Delete pattern", message: `Delete pattern ${p.name} and take it out of the song?`, buttons: [{ label: "Cancel" }, { label: "Delete", value: "yes", primary: true }] })) !== "yes") return;
      snapshot();
      const k = S.pat;
      S.song.patterns.splice(k, 1);
      S.song.order = S.song.order.filter((i) => i !== k).map((i) => (i > k ? i - 1 : i));
      if (!S.song.order.length) S.song.order = [0];
      S.pat = Math.max(0, k - 1); changed();
    }

    /* sound */
    function preview(n, steps) {
      try { const ac = audio(), data = renderNote(S.song, S.ch, n, steps), buf = ac.createBuffer(1, data.length, RATE); buf.copyToChannel(data, 0); const src = ac.createBufferSource(); src.buffer = buf; src.connect(ac.destination); src.start(); } catch (_) {}
    }
    function play(at = 0) {
      stop(true);
      let ac;
      try { ac = audio(); } catch (e) { return toast("Sound is not available here: " + e.message, "error"); }
      const pattern = S.songMode ? null : S.pat, data = renderSong(S.song, { pattern, tail: S.loop ? 0.02 : 1.0 }), len = songSeconds(S.song, pattern);
      const buf = ac.createBuffer(1, data.length, RATE); buf.copyToChannel(data, 0);
      const src = ac.createBufferSource(); src.buffer = buf; src.connect(ac.destination);
      if (S.loop) { src.loop = true; src.loopStart = 0; src.loopEnd = len; }
      const offset = Math.min(at, len - 0.001);
      src.start(0, Math.max(0, offset));
      S.src = src; S.t0 = ac.currentTime - offset; S.len = len; S.pattern = pattern;
      src.onended = () => { if (S && S.src === src) stop(); };
      playBtn.textContent = "Stop";
      const tick = () => {
        if (!S || S.src !== src) return;
        let pos = ac.currentTime - S.t0;
        if (S.loop) pos %= len;
        if (pos < len) {
          const st = stepSeconds(S.song), i = Math.floor(pos / st), k = Math.floor(i / S.song.steps);
          const pat = pattern == null ? S.song.order[k] : pattern;
          const prevK = S.head?.k;
          S.head = { k: pattern == null ? k : -1, pat, step: i % S.song.steps, pos };
          if (prevK !== S.head.k) renderSide();
        } else S.head = null;
        draw();
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }
    function stop(quiet) {
      if (S?.src) { const s = S.src; S.src = null; try { s.stop(); } catch (_) {} }
      if (!S) return;
      S.head = null; playBtn.textContent = "Play";
      if (!quiet) { renderSide(); draw(); }
    }
    let restartTimer = 0;
    function restartSoon() {
      if (!S?.src) return;
      clearTimeout(restartTimer);
      restartTimer = setTimeout(() => { if (S?.src) play(S.head ? S.head.pos : 0); }, 150);
    }

    /* files */
    function target() {
      let p = pathInput.value.trim().replace(/^\/+/, "");
      if (!p) return null;
      if (!/\.chip$/i.test(p)) p += ".chip";
      pathInput.value = p; return p;
    }
    async function save() {
      const p = target(); if (!p) { toast("Give the song a file name, like music/theme.chip", "warn"); return false; }
      A.writeFiles({ [p]: songText(S.song) });
      if (p !== S.path) A.rerenderFiles?.();
      S.path = p; S.dirty = false; status();
      toast(`Saved ${p}`, "ok");
      return true;
    }
    async function exportWav() {
      const p = (target() || "music/song.chip").replace(/\.chip$/i, ".wav");
      if (A.currentFiles()[p] != null) return toast(`${p} is a text file`, "warn");
      const data = renderSong(S.song, { tail: 1.0 });
      let end = data.length; while (end > RATE && Math.abs(data[end - 1]) < 1e-4) end--;
      await A.addAssets({ [p]: encodeWav(data.subarray(0, end), RATE) });
      toast(`Saved ${p} (${(end / RATE).toFixed(1)} s). Play it in a page with new Audio("${p}").play()`, "ok", 6000);
    }
    async function close() {
      if (!S) return;
      if (S.dirty) {
        const v = await ask({ title: "Unsaved song", message: "Save your changes before closing?", buttons: [{ label: "Cancel" }, { label: "Discard", value: "discard" }, { label: "Save", value: "save", primary: true }] });
        if (!v) return;
        if (v === "save" && !(await save())) return;
        if (S) S.dirty = false;
      }
      A.closeModal();
    }
    root.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !e.target.closest(".spr-ask")) { e.preventDefault(); e.stopPropagation(); close(); return; }
      if (e.target.closest(".spr-ask")) return;
      const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
      if (mod && k === "s") { e.preventDefault(); e.stopPropagation(); save(); return; }
      if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
      if (mod && k === "z" && !e.shiftKey) { e.preventDefault(); restore(S.undo, S.redo); }
      else if (mod && (k === "y" || (k === "z" && e.shiftKey))) { e.preventDefault(); restore(S.redo, S.undo); }
      else if (!mod && !e.altKey && k === " ") { e.preventDefault(); S.src ? stop() : play(); }
      else if (!mod && !e.altKey && /^[1-4]$/.test(k)) { e.preventDefault(); S.ch = +k - 1; renderSide(); draw(); scrollToNotes(); }
    }, true);
    const ro = new ResizeObserver(() => draw());
    A.openModal(root, () => {
      ro.disconnect();
      const was = S; stop(true); S = null;
      if (was?.dirty) { toast("The song has unsaved changes: save or discard them first", "info"); show(was.path, was.song); Object.assign(S, { undo: was.undo, redo: was.redo, dirty: true, ch: was.ch, pat: was.pat }); renderSide(); draw(); }
    });
    ro.observe(stage);
    renderSide();
    requestAnimationFrame(() => { if (!S) return; draw(); scrollToNotes(); root.focus(); });
  }

  return {
    open,
    isSong: (p) => /\.chip$/i.test(p),
    commands: [
      { id: "mus-new", label: "Chiptune Maker: New Song", cat: "File", run: newSongFile },
      { id: "mus-open", label: "Chiptune Maker: Open Song…", cat: "File", run: () => open() },
    ],
  };
}
