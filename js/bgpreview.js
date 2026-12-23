// Small pictures of the animated backgrounds, for the picker in Settings. Each one is drawn by the background itself,
// in the colours it will have, one at a time while the browser is idle. Pointing at a card plays it.

/** What kind of background each one is, for the filter buttons. One background can be in more than one group. */
export const KINDS = [
  ["scenery", "Scenery", ["forest", "mountains", "lake", "sunset", "desert", "meadow", "waterfall", "cabin", "volcano", "tropical", "northern", "lighthouse", "campfire", "cloudsea", "balloons", "windfarm",
    "hills", "clouds", "animesky", "lavender", "rainforest", "moonsea", "canyon", "terraces", "murmuration", "lowpoly", "outrun", "birch", "sunflowers", "savanna", "glacier", "fogbridge"]],
  ["water", "Water", ["sunset", "lake", "underwater", "koi", "jellyfish", "waterfall", "tropical", "lighthouse", "moonsea", "waves", "ripples", "bubbles", "layers", "pixelaquarium", "pixelharbor", "pixelicebergs", "glacier", "reef", "canal"]],
  ["space", "Space", ["stars", "startrails", "planet", "blackhole", "galaxy", "meteors", "warp", "milkyway", "eclipse", "ministars", "orbits", "orbits2", "moonphase", "northern", "pixelplanet", "pixelmoonbase", "earth", "nebula"]],
  ["city", "City and cozy", ["city", "train", "rainwindow", "snowwindow", "fireplace", "neon", "cabin", "campfire", "lanterns", "fireworks", "pixelcity", "pixelrooftops", "pixelbridge", "canal", "ferris", "fogbridge"]],
  ["weather", "Weather and nature", ["snow", "sakura", "leaves", "fireflies", "lightning", "rainglass", "rainwindow", "snowwindow", "clouds", "northern", "murmuration", "aurora", "pixelsnow", "birch"]],
  ["pixel", "Pixel art", ["pixelcity", "pixelsunset", "pixelmarble", "pixellayers", "pixelholo", "pixelfire", "pixelplanet", "pixelaquarium", "pixelforest", "pixelmeadow", "pixelshrine", "pixelsnow", "pixelbamboo", "pixelcanyon",
    "pixelcave", "pixelharbor", "pixelrooftops", "pixelwindmill", "pixelbridge", "pixelcastle", "pixelicebergs", "pixelmoonbase", "pixelruins", "pixelsavanna", "pixelfadeember", "pixelfadeneon", "pixelfadeocean", "pixelfadesky"]],
  ["calm", "Calm", ["dust", "eclipse", "dotgrid", "waveline", "sonar", "ministars", "driftlines", "orbits2", "graphpaper", "paper", "vignette", "clock", "moonphase", "zen", "breathe", "blueprint", "terrazzo",
    "fadeember", "fadeglow", "fadeneon", "fadeocean", "fadepastel", "fadesky"]],
  ["color", "Color and light", ["aurora", "gradient", "silk", "lava", "plasma", "ink", "beams", "mesh", "bokeh", "holo", "liquidglass", "chrome", "satin", "prism", "marble", "orbs", "layers", "shards", "bubbles",
    "fadeember", "fadeglow", "fadeneon", "fadeocean", "fadepastel", "fadesky", "pixelmarble", "pixelholo", "nebula", "attractor"]],
  ["pattern", "Patterns", ["particles", "grid", "rain", "dotsea", "flow", "topo", "circuit", "hexgrid", "dna", "equalizer", "graphpaper", "blueprint", "terrazzo", "dotgrid", "waveline", "life", "stainedglass", "truchet", "kaleido", "ridgelines", "cubes", "halftone", "spirograph", "cells", "turing", "maze", "attractor"]],
];

// these build their picture up over time, so a first frame would be almost empty: [seconds to run]
const WARM = { flow: 5, rain: 5, ink: 3, fireworks: 4, life: 2, particles: 1, sonar: 2, ripples: 5, topo: 1, circuit: 3, meteors: 4, warp: 2, pixelfire: 4 };
const W = 1120, H = 630, SCALE = 0.3; // the window the picture pretends to be, and how much smaller it is drawn

export function createPreviews(makeEffects) {
  let effects = null;
  const cache = new Map(); // key -> object URL
  const waiting = new Map(); // key -> { job, done: [callbacks] }
  let busy = false;

  function stage(effect, look) {
    effects ||= makeEffects();
    const fx = effects[effect];
    if (!fx) return null;
    const px = fx.pixel ? fx.lowRes : Math.min(fx.lowRes ?? SCALE, 0.5); // a scene drawn at full size on the page is drawn at half size here
    const small = Object.assign(document.createElement("canvas"), { width: Math.max(2, Math.round(W * px)), height: Math.max(2, Math.round(H * px)) });
    const s = { w: small.width, h: small.height, px, colors: look.colors, fg: look.fg, dark: look.dark, solid: look.solid, mouse: null };
    const own = Object.create(fx); // an effect may keep things on itself: give each picture its own copy
    own.init?.(s);
    const ctx = small.getContext("2d");
    return { small, pixel: !!fx.pixel, draw: (t, dt) => own.draw(ctx, s, t, dt) };
  }
  function paint(st, out, look) {
    const c = out.getContext("2d");
    c.globalAlpha = 1; c.fillStyle = look.bg; c.fillRect(0, 0, out.width, out.height);
    c.imageSmoothingEnabled = !st.pixel; c.imageSmoothingQuality = "high";
    c.drawImage(st.small, 0, 0, out.width, out.height);
  }
  /** How much a picture varies: about 0 when it is one flat colour. */
  function contrast(out) {
    const { data } = out.getContext("2d").getImageData(0, 0, out.width, out.height); let sum = 0, sq = 0, n = 0;
    for (let i = 0; i < data.length; i += 4 * 7) { const v = data[i] + data[i + 1] + data[i + 2]; sum += v; sq += v * v; n++; }
    return Math.sqrt(Math.max(0, sq / n - (sum / n) ** 2));
  }
  const canvas = () => Object.assign(document.createElement("canvas"), { width: Math.round(W * SCALE), height: Math.round(H * SCALE) });

  async function make({ effect, look }) {
    const st = stage(effect, look);
    if (!st) return null;
    const warm = WARM[effect] || 0, step = 1 / 20;
    for (let t = 8 - warm; t < 8 && warm; t += step) st.draw(t, step);
    st.draw(8, 0);
    const out = canvas();
    paint(st, out, look);
    // some are very faint on purpose: lay those over themselves a few times, so the picture shows what they are
    for (let k = 0; k < 4 && contrast(out) < 9; k++) { const c = out.getContext("2d"); c.imageSmoothingEnabled = !st.pixel; c.drawImage(st.small, 0, 0, out.width, out.height); }
    const blob = await new Promise((res) => out.toBlob(res, "image/webp", 0.86));
    return blob && URL.createObjectURL(blob);
  }
  const idle = window.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 250 }) : (f) => setTimeout(f, 16);
  function next() {
    if (busy || !waiting.size) return;
    busy = true;
    idle(async () => {
      const first = waiting.entries().next().value;
      if (!first) { busy = false; return; }
      const [key, { job, done }] = first;
      waiting.delete(key);
      let url = null;
      try { url = await make(job); } catch (e) { console.warn("Background preview failed:", job.effect, e); }
      cache.set(key, url);
      for (const f of done) f(url);
      busy = false;
      next();
    });
  }

  const keyOf = (effect, look) => [effect, look.id, look.colors[0], look.solid].join("|");
  /** Call `done(url)` with the picture: at once if it is known, otherwise when it is ready. Returns a function that gives up. */
  function picture(effect, look, done) {
    const key = keyOf(effect, look);
    if (cache.has(key)) { done(cache.get(key)); return () => {}; }
    const w = waiting.get(key) || { job: { effect, look }, done: [] };
    w.done.push(done);
    waiting.set(key, w);
    next();
    return () => { w.done = w.done.filter((f) => f !== done); if (!w.done.length && waiting.get(key) === w) waiting.delete(key); };
  }

  /** Play a background inside `host` until the returned function is called. */
  function play(effect, look, host) {
    const st = stage(effect, look);
    if (!st) return () => {};
    const out = canvas();
    out.className = "bgp-live";
    let raf = 0, last = 0, t = 8;
    for (let k = 8 - (WARM[effect] || 0); k < 8; k += 1 / 20) st.draw(k, 1 / 20);
    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      if (last && now - last < 31) return;
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now; t += dt;
      st.draw(t, dt); paint(st, out, look);
      if (!out.isConnected) host.append(out);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); out.remove(); };
  }
  return { picture, play, cached: (effect, look) => cache.get(keyOf(effect, look)), get left() { return waiting.size + (busy ? 1 : 0); } };
}
