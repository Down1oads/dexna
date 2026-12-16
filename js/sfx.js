// A sound effect maker for games: pick a preset (coin, jump, laser, explosion...), shape it with a few
// sliders, listen, and save it as a WAV file in the project. The settings are stored inside the WAV
// (in a chunk other programs skip), so a saved sound can be opened again and changed.

export const RATE = 44100;
export const WAVES = ["square", "saw", "triangle", "sine", "noise"];

// [key, label, min, max, step, unit, group, log scale?]
export const PARAMS = [
  ["attack", "Attack", 0, 1, 0.005, "s", "Envelope"],
  ["sustain", "Sustain", 0, 1.5, 0.005, "s", "Envelope"],
  ["punch", "Punch", 0, 1, 0.01, "", "Envelope"],
  ["decay", "Decay", 0, 2, 0.005, "s", "Envelope"],
  ["freq", "Start pitch", 30, 4000, 1, "Hz", "Pitch", true],
  ["freqEnd", "Slide to", 30, 4000, 1, "Hz", "Pitch", true],
  ["arpMul", "Jump by", 0.5, 3, 0.01, "×", "Pitch"],
  ["arpTime", "Jump after", 0, 1, 0.005, "s", "Pitch"],
  ["repeat", "Repeat every", 0, 1, 0.005, "s", "Pitch"],
  ["vibDepth", "Vibrato depth", 0, 0.5, 0.005, "", "Tone"],
  ["vibSpeed", "Vibrato speed", 0, 40, 0.1, "Hz", "Tone"],
  ["duty", "Square width", 0.05, 0.95, 0.01, "", "Tone"],
  ["dutySweep", "Width sweep", -2, 2, 0.01, "/s", "Tone"],
  ["lowpass", "Low-pass", 100, 22050, 1, "Hz", "Filter", true],
  ["highpass", "High-pass", 0, 2000, 1, "Hz", "Filter"],
  ["volume", "Volume", 0, 1, 0.01, "", "Filter"],
];
export const DEFAULTS = {
  wave: "square", attack: 0, sustain: 0.1, punch: 0, decay: 0.2, freq: 440, freqEnd: 440, arpMul: 1, arpTime: 0,
  repeat: 0, vibDepth: 0, vibSpeed: 6, duty: 0.5, dutySweep: 0, lowpass: 22050, highpass: 0, volume: 0.5,
};
const DEF = Object.fromEntries(PARAMS.map((p) => [p[0], p]));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
/** Fill in missing settings and keep every value in its range. */
export function normalize(p) {
  const out = { ...DEFAULTS };
  if (WAVES.includes(p?.wave)) out.wave = p.wave;
  for (const [k, , lo, hi] of PARAMS) if (typeof p?.[k] === "number" && isFinite(p[k])) out[k] = clamp(p[k], lo, hi);
  return out;
}
export const duration = (p) => p.attack + p.sustain + p.decay;

/** Render the sound to samples in -1..1. `rand` makes the noise repeatable in tests. */
export function renderSfx(params, rand = Math.random) {
  const p = normalize(params);
  const len = duration(p), n = Math.max(1, Math.round(len * RATE)), out = new Float32Array(n);
  const noise = new Float32Array(32);
  const refill = () => { for (let i = 0; i < 32; i++) noise[i] = rand() * 2 - 1; };
  refill();
  const lpA = 1 - Math.exp((-2 * Math.PI * p.lowpass) / RATE), hpA = 1 - Math.exp((-2 * Math.PI * Math.max(1, p.highpass)) / RATE);
  const slideLen = p.repeat > 0 ? p.repeat : len || 1, ratio = p.freqEnd / p.freq;
  let phase = 0, lp = 0, hpLow = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE, tt = p.repeat > 0 ? t % p.repeat : t;
    // the volume envelope
    let env;
    if (t < p.attack) env = t / p.attack;
    else if (t < p.attack + p.sustain) env = 1 + p.punch * 2 * (1 - (t - p.attack) / (p.sustain || 1));
    else env = p.decay > 0 ? Math.max(0, 1 - (t - p.attack - p.sustain) / p.decay) : 0;
    // the pitch: a slide from the start pitch to the end pitch, a jump, and vibrato
    let f = p.freq * Math.pow(ratio, Math.min(1, tt / slideLen));
    if (p.arpTime > 0 && tt >= p.arpTime) f *= p.arpMul;
    if (p.vibDepth > 0) f *= 1 + p.vibDepth * Math.sin(2 * Math.PI * p.vibSpeed * t);
    f = clamp(f, 10, RATE / 2);
    phase += f / RATE;
    if (phase >= 1) { phase -= Math.floor(phase); if (p.wave === "noise") refill(); }
    let s;
    switch (p.wave) {
      case "square": s = phase < clamp(p.duty + p.dutySweep * t, 0.05, 0.95) ? 1 : -1; break;
      case "saw": s = 2 * phase - 1; break;
      case "triangle": s = phase < 0.5 ? 4 * phase - 1 : 3 - 4 * phase; break;
      case "sine": s = Math.sin(2 * Math.PI * phase); break;
      default: s = noise[(phase * 32) | 0];
    }
    lp += lpA * (s - lp);
    s = p.lowpass < 22050 ? lp : s;
    if (p.highpass > 0) { hpLow += hpA * (s - hpLow); s -= hpLow; }
    out[i] = clamp(s * env * p.volume * 0.7, -1, 1);
  }
  return out;
}

/** 16-bit mono PCM WAV bytes, with the settings in a "dxsf" chunk when given. */
export function encodeWav(samples, rate = RATE, meta = null) {
  const extra = meta ? new TextEncoder().encode(JSON.stringify(meta)) : null;
  const metaSize = extra ? 8 + extra.length + (extra.length & 1) : 0;
  const dataSize = samples.length * 2, size = 44 + dataSize + metaSize;
  const buf = new ArrayBuffer(size), v = new DataView(buf), b = new Uint8Array(buf);
  const str = (o, s) => { for (let i = 0; i < 4; i++) b[o + i] = s.charCodeAt(i); };
  str(0, "RIFF"); v.setUint32(4, size - 8, true); str(8, "WAVE");
  str(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, "data"); v.setUint32(40, dataSize, true);
  for (let i = 0; i < samples.length; i++) v.setInt16(44 + i * 2, Math.round(clamp(samples[i], -1, 1) * 32767), true);
  if (extra) { const o = 44 + dataSize; str(o, "dxsf"); v.setUint32(o + 4, extra.length, true); b.set(extra, o + 8); }
  return b;
}
/** The parts of a WAV file: { fmt: {channels, rate, bits}, dataOffset, dataSize, dxsf: the saved settings } */
export function readWav(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (o) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
  if (bytes.length < 12 || tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;
  const out = {};
  for (let o = 12; o + 8 <= bytes.length;) {
    const id = tag(o), sz = v.getUint32(o + 4, true), body = o + 8;
    if (id === "fmt ") out.fmt = { channels: v.getUint16(body + 2, true), rate: v.getUint32(body + 4, true), bits: v.getUint16(body + 14, true) };
    else if (id === "data") out.dataOffset = body, out.dataSize = Math.min(sz, bytes.length - body);
    else if (id === "dxsf") { try { out.dxsf = JSON.parse(new TextDecoder().decode(bytes.subarray(body, body + sz))); } catch (_) {} }
    o = body + sz + (sz & 1);
  }
  return out;
}

/* ---------- presets ---------- */
const between = (r, a, b) => a + r() * (b - a);
const pickOf = (r, list) => list[Math.floor(r() * list.length)];
export const PRESETS = {
  coin: (r) => { const f = between(r, 700, 1300); return { wave: pickOf(r, ["square", "square", "saw"]), freq: f, freqEnd: f, arpMul: between(r, 1.25, 1.6), arpTime: between(r, 0.04, 0.1), sustain: between(r, 0.02, 0.08), punch: between(r, 0.3, 0.6), decay: between(r, 0.15, 0.35), duty: 0.5 }; },
  jump: (r) => { const f = between(r, 250, 450); return { wave: "square", duty: between(r, 0.25, 0.5), freq: f, freqEnd: f * between(r, 1.7, 2.6), sustain: between(r, 0.05, 0.15), decay: between(r, 0.1, 0.25), highpass: r() < 0.5 ? between(r, 50, 200) : 0 }; },
  laser: (r) => ({ wave: pickOf(r, ["saw", "square", "sine"]), freq: between(r, 800, 2200), freqEnd: between(r, 110, 320), sustain: between(r, 0.04, 0.14), decay: between(r, 0.05, 0.2), duty: between(r, 0.2, 0.5), dutySweep: r() < 0.5 ? between(r, 0.5, 2) : 0, punch: r() < 0.5 ? between(r, 0, 0.4) : 0 }),
  explosion: (r) => ({ wave: "noise", freq: between(r, 60, 220), freqEnd: between(r, 20, 60), sustain: between(r, 0.08, 0.3), punch: between(r, 0.3, 0.8), decay: between(r, 0.4, 1), vibDepth: r() < 0.4 ? between(r, 0.05, 0.3) : 0, vibSpeed: between(r, 4, 20), lowpass: between(r, 1500, 9000), volume: 0.6 }),
  powerup: (r) => { const f = between(r, 220, 480); return { wave: pickOf(r, ["square", "saw"]), freq: f, freqEnd: f * between(r, 2.2, 3.5), sustain: between(r, 0.2, 0.4), decay: between(r, 0.1, 0.35), repeat: r() < 0.5 ? between(r, 0.07, 0.15) : 0, vibDepth: r() < 0.5 ? between(r, 0.02, 0.1) : 0, vibSpeed: between(r, 8, 20), duty: between(r, 0.3, 0.5) }; },
  hit: (r) => ({ wave: pickOf(r, ["noise", "noise", "saw", "square"]), freq: between(r, 180, 550), freqEnd: between(r, 50, 150), sustain: between(r, 0.01, 0.05), punch: between(r, 0.2, 0.6), decay: between(r, 0.08, 0.2), highpass: r() < 0.5 ? between(r, 80, 400) : 0 }),
  blip: (r) => { const f = between(r, 500, 1600); return { wave: pickOf(r, ["square", "sine", "triangle"]), freq: f, freqEnd: f, sustain: between(r, 0.03, 0.07), decay: between(r, 0.01, 0.06), duty: between(r, 0.2, 0.5), highpass: 100 }; },
  random: (r) => {
    const out = { wave: pickOf(r, WAVES) };
    for (const [k, , lo, hi, , , , log] of PARAMS) out[k] = log ? lo * Math.pow(hi / lo, r()) : between(r, lo, hi);
    Object.assign(out, { attack: r() < 0.7 ? 0 : between(r, 0, 0.3), sustain: between(r, 0.02, 0.4), decay: between(r, 0.05, 0.6), volume: 0.5, lowpass: r() < 0.6 ? 22050 : out.lowpass, highpass: r() < 0.6 ? 0 : between(r, 0, 600), arpTime: r() < 0.6 ? 0 : out.arpTime, repeat: r() < 0.8 ? 0 : between(r, 0.05, 0.3), vibDepth: r() < 0.6 ? 0 : between(r, 0, 0.2), dutySweep: r() < 0.6 ? 0 : out.dutySweep });
    return out;
  },
};
export const PRESET_NAMES = { coin: "Coin", jump: "Jump", laser: "Laser", explosion: "Explosion", powerup: "Power-up", hit: "Hit", blip: "Blip", random: "Random" };
/** Nudge every setting a little (keeps the wave). */
export function mutate(p, r = Math.random) {
  const out = { ...p };
  for (const [k, , lo, hi, , , , log] of PARAMS) {
    if (k === "volume") continue;
    if (log) out[k] = clamp(p[k] * Math.pow(hi / lo, (r() - 0.5) * 0.12), lo, hi);
    else if (p[k] !== 0 || r() < 0.1) out[k] = clamp(p[k] + (r() - 0.5) * 0.1 * (hi - lo), lo, hi);
  }
  return out;
}
const round = (p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === "number" ? +v.toFixed(4) : v]));

/* ---------- the window ---------- */
export function createSfx(A) {
  const { h, toast, icon } = A;
  let S = null, ctx = null, playing = null;

  function play() {
    if (!S) return;
    try {
      ctx ||= new (window.AudioContext || window.webkitAudioContext)();
      ctx.resume?.();
      const buf = ctx.createBuffer(1, S.samples.length, RATE);
      buf.copyToChannel(S.samples, 0);
      try { playing?.stop(); } catch (_) {}
      const src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination); src.start();
      playing = src;
      const t0 = performance.now(), len = S.samples.length / RATE * 1000;
      const tick = () => { if (!S) return; const k = (performance.now() - t0) / len; S.playhead = k < 1 ? k : -1; drawWave(); if (k < 1) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    } catch (e) { toast("Sound is not available here: " + e.message, "error"); }
  }
  function update(andPlay) {
    S.p = normalize(S.p);
    S.samples = renderSfx(S.p);
    for (const [k, , , , step, unit, , log] of PARAMS) {
      const row = S.rows[k];
      row.input.value = log ? toSlider(k, S.p[k]) : S.p[k];
      row.val.textContent = fmt(S.p[k], step, unit);
    }
    for (const b of S.waveBox.children) b.classList.toggle("on", b.dataset.w === S.p.wave);
    S.durLabel.textContent = duration(S.p).toFixed(2) + " s";
    S.playhead = -1;
    drawWave();
    if (andPlay) play();
  }
  const fmt = (v, step, unit) => (step >= 1 ? Math.round(v) : v.toFixed(step >= 0.1 ? 1 : 2)) + (unit ? " " + unit : "");
  // log-scale sliders run 0..1000
  const toSlider = (k, v) => { const [, , lo, hi] = DEF[k]; return Math.round((Math.log(v / lo) / Math.log(hi / lo)) * 1000); };
  const fromSlider = (k, s) => { const [, , lo, hi] = DEF[k]; return lo * Math.pow(hi / lo, s / 1000); };

  function drawWave() {
    const c = S.wave, r = c.getBoundingClientRect(), dpr = devicePixelRatio || 1;
    const W = Math.max(1, Math.round(r.width * dpr)), H = Math.max(1, Math.round(r.height * dpr));
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const cx = c.getContext("2d"), css = getComputedStyle(document.documentElement);
    const fg = css.getPropertyValue("--accent").trim() || "#4c8dff", dim = css.getPropertyValue("--border").trim() || "#444";
    cx.clearRect(0, 0, W, H);
    cx.fillStyle = dim; cx.fillRect(0, Math.floor(H / 2), W, 1);
    const s = S.samples, per = s.length / W;
    cx.fillStyle = fg;
    for (let x = 0; x < W; x++) {
      let lo = 1, hi = -1;
      const a = Math.floor(x * per), b = Math.max(a + 1, Math.floor((x + 1) * per));
      for (let i = a; i < b && i < s.length; i++) { if (s[i] < lo) lo = s[i]; if (s[i] > hi) hi = s[i]; }
      if (hi < lo) continue;
      const y0 = (1 - hi) * H / 2, y1 = (1 - lo) * H / 2;
      cx.fillRect(x, y0, 1, Math.max(1, y1 - y0));
    }
    if (S.playhead >= 0) { cx.fillStyle = css.getPropertyValue("--fg").trim() || "#fff"; cx.fillRect(Math.round(S.playhead * W), 0, Math.max(1, dpr), H); }
  }

  async function save() {
    let path = S.pathInput.value.trim().replace(/^\/+/, "");
    if (!path) return toast("Give the file a name, like sounds/coin.wav", "warn");
    if (!/\.wav$/i.test(path)) path += ".wav";
    if (A.currentFiles()[path] != null) return toast(`${path} is a text file`, "warn");
    S.pathInput.value = path;
    await A.addAssets({ [path]: encodeWav(S.samples, RATE, { dexnaSfx: 1, ...round(S.p) }) });
    toast(`Saved ${path} (${duration(S.p).toFixed(2)} s). Play it in a page with new Audio("${path}").play()`, "ok", 6000);
  }

  function preset(name) {
    S.p = normalize({ ...DEFAULTS, ...PRESETS[name](Math.random) });
    if (name !== "random" && (!S.pathInput.value || /^sounds\/(coin|jump|laser|explosion|powerup|hit|blip|random|sound)\d*\.wav$/.test(S.pathInput.value))) S.pathInput.value = freeName(`sounds/${name}`);
    update(true);
  }
  function freeName(base) {
    const have = A.assetFiles();
    if (!have[base + ".wav"]) return base + ".wav";
    for (let i = 2; ; i++) if (!have[`${base}${i}.wav`]) return `${base}${i}.wav`;
  }

  function show(params, path) {
    if (S) A.closeModal();
    const wave = h("canvas", { class: "sfx-wave", title: "Click to play" });
    const waveBox = h("div", { class: "sfx-waves" }, ...WAVES.map((w) => {
      const b = h("button", { class: "btn sm", onclick: () => { S.p.wave = w; update(true); } }, w[0].toUpperCase() + w.slice(1));
      b.dataset.w = w; return b;
    }));
    const rows = {}, groups = {};
    for (const [k, label, lo, hi, step, , group, log] of PARAMS) {
      const input = h("input", { type: "range", min: log ? 0 : lo, max: log ? 1000 : hi, step: log ? 1 : step });
      input.addEventListener("input", () => { S.p[k] = log ? fromSlider(k, +input.value) : +input.value; update(false); });
      input.addEventListener("change", () => play());
      input.addEventListener("dblclick", () => { S.p[k] = DEFAULTS[k]; update(true); });
      const val = h("span", { class: "sfx-val" });
      rows[k] = { input, val };
      (groups[group] ||= []).push(h("label", { class: "sfx-row", title: "Double-click the slider to reset it" }, h("span", {}, label), input, val));
    }
    const durLabel = h("span", { class: "muted small" });
    const pathInput = h("input", { class: "sfx-path", value: path || "", placeholder: "sounds/effect.wav", spellcheck: "false", title: "Where to save the WAV file" });
    pathInput.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); save(); } });
    const root = h("div", { class: "modal sfx-modal", tabindex: "-1" },
      h("div", { class: "modal-head sfx-head" }, h("span", { class: "sfx-title" }, "Sound Effect Maker"), durLabel,
        h("span", { class: "sfx-head-acts" }, pathInput,
          h("button", { class: "btn sm primary", title: "Save as a WAV file in the project (Ctrl+S)", onclick: save }, "Save WAV"),
          h("button", { class: "btn icon sm", title: "Close (Esc)", onclick: () => A.closeModal() }, icon("close")))),
      h("div", { class: "sfx-body" },
        h("div", { class: "sfx-presets" },
          h("div", { class: "sfx-label" }, "Start from"),
          ...Object.keys(PRESETS).map((k) => h("button", { class: "btn sm", onclick: () => preset(k) }, PRESET_NAMES[k])),
          h("div", { class: "sfx-label" }, "Change"),
          h("button", { class: "btn sm", title: "Small random changes to every setting", onclick: () => { S.p = mutate(S.p); update(true); } }, "Mutate"),
          h("button", { class: "btn sm", title: "Back to a plain beep", onclick: () => { S.p = { ...DEFAULTS }; update(true); } }, "Reset")),
        h("div", { class: "sfx-main" },
          h("div", { class: "sfx-top" },
            h("button", { class: "btn primary sfx-play", title: "Play (Space)", onclick: play }, "Play"),
            waveBox),
          wave,
          h("div", { class: "sfx-groups" }, ...Object.entries(groups).map(([g, list]) => h("div", { class: "sfx-group" }, h("div", { class: "sfx-label" }, g), ...list))))));
    S = { p: normalize(params), root, wave, waveBox, rows, durLabel, pathInput, samples: null, playhead: -1 };
    wave.addEventListener("click", play);
    root.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); e.stopPropagation(); save(); }
      else if (e.key === " " && e.target.tagName !== "INPUT" && e.target.tagName !== "BUTTON") { e.preventDefault(); play(); }
    }, true);
    const ro = new ResizeObserver(() => S && drawWave());
    A.openModal(root, () => { ro.disconnect(); try { playing?.stop(); } catch (_) {} S = null; });
    ro.observe(wave);
    update(false);
    root.focus();
  }

  function open() { show({ ...DEFAULTS, ...PRESETS.coin(Math.random) }, freeName("sounds/coin")); }
  function editWav(path) {
    const bytes = A.assetFiles()[path];
    if (!bytes) return toast("That file is still loading. Try again in a moment.", "info");
    const w = readWav(bytes);
    if (!w?.dxsf?.dexnaSfx) return toast(`${path} was not made with the Sound Effect Maker, so it has no settings to change`, "info", 6000);
    show(w.dxsf, path);
  }
  return {
    editWav, open,
    canEdit: (path) => { const b = /\.wav$/i.test(path) && A.assetFiles()[path]; return !!(b && readWav(b)?.dxsf?.dexnaSfx); },
    commands: [{ id: "sfx-open", label: "Sound Effect Maker…", cat: "File", run: open }],
  };
}
