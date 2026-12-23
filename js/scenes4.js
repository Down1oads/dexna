// Still more backgrounds. Scenes: a birch wood, sunflowers, the savanna, a glacier bay, a coral reef, the Earth from orbit, a nebula,
// canal houses, a Ferris wheel and a bridge in the fog. Patterns: ridgelines, rising cubes, halftone dots, a spirograph, cells,
// a reaction-diffusion pattern, mazes and strange attractors.
// Like scenes3.js: day versions for light themes, night versions for dark ones, and what never moves is painted once.
import { rand, TAU, mix, rgba, curve, offscreen, tile, glow, makeStars, drawStars, palette, bird, ridgeStrip } from "./scenes.js";

const still = (s, paint) => offscreen(s.w, s.h, (c) => paint(c, s));
const disc = (c, x, y, r, color) => { c.fillStyle = color; c.beginPath(); c.arc(x, y, Math.max(0, r), 0, TAU); c.fill(); };
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };
const rgbOf = (hex) => { const n = parseInt(hex.replace("#", "").slice(0, 6), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const ridge = (w, H, color, terms, rough) => ridgeStrip(w, 0, H, color, rough, terms);
function fly(c, x, y, r, phase, color) { c.strokeStyle = color; c.lineWidth = Math.max(1, r * 0.28); c.lineCap = "round"; bird(c, x, y, r, phase); }
function vertical(c, x, y, w, h, stops) { const g = c.createLinearGradient(0, y, 0, y + h); stops.forEach(([k, col]) => g.addColorStop(k, col)); c.fillStyle = g; c.fillRect(x, y, w, h); }
function dots(c, s, n, bottom) { for (let i = 0; i < n; i++) { c.globalAlpha = rand(0.15, 0.6); c.fillStyle = "#ffffff"; const r = rand(0.5, 1.3) * s.px; c.fillRect(rand(0, s.w), rand(0, bottom), r, r); } c.globalAlpha = 1; }

/** Smooth random values in 0..1 over the plane: `fbm(x, y, octaves)`. */
function noise() {
  const g = new Float32Array(65536); for (let i = 0; i < g.length; i++) g[i] = Math.random();
  const at = (x, y) => {
    const X = Math.floor(x), Y = Math.floor(y), fx = x - X, fy = y - Y, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const i = (Y & 255) << 8, j = ((Y + 1) & 255) << 8, a = X & 255, b = (X + 1) & 255;
    return (g[i | a] * (1 - u) + g[i | b] * u) * (1 - v) + (g[j | a] * (1 - u) + g[j | b] * u) * v;
  };
  return (x, y, oct = 4) => { let sum = 0, amp = 0.5, tot = 0; for (let k = 0; k < oct; k++) { sum += at(x, y) * amp; tot += amp; amp *= 0.5; x = x * 2 + 17.3; y = y * 2 + 9.1; } return sum / tot; };
}
/** A canvas filled pixel by pixel: `fn(x, y, out)` writes r, g, b, a (0..255) into out. */
function pixels(W, H, fn) {
  return offscreen(W, H, (c) => {
    const img = c.createImageData(W, H), d = img.data, out = [0, 0, 0, 255];
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) { fn(x, y, out); d[i] = out[0]; d[i + 1] = out[1]; d[i + 2] = out[2]; d[i + 3] = out[3]; }
    c.putImageData(img, 0, 0);
  });
}
/** A band of fog, solid at the bottom and torn at the top, that repeats every W. */
function fogStrip(W, H, color, a) {
  const f = curve(9, 1.2), blobs = Array.from({ length: 46 }, () => [rand(0, W), rand(0, 1), rand(0.12, 0.3)]);
  return offscreen(W, H, (c) => {
    vertical(c, 0, 0, W, H, [[0, rgba(color, 0)], [0.55, rgba(color, a * 0.75)], [1, rgba(color, a)]]);
    for (const [x, k, r] of blobs) for (const dx of [-W, 0, W]) glow(c, x + dx, H * (0.36 + 0.3 * k + 0.1 * f(x / W)), H * r * 1.7, color, a * 0.55, 0.42);
  });
}
/** A mirrored copy of the picture above `y`, broken into slices that sway: water. */
function mirror(ctx, src, y, H, t, px, amount = 1) {
  const step = Math.max(2, Math.round(3 * px));
  for (let d = 0; d < H; d += step) {
    const k = d / H, sy = y - d * 1.0 - step;
    if (sy < 0) break;
    ctx.drawImage(src, 0, sy, src.width, step, (Math.sin(d * 0.31 / px + t * 1.7) * 0.6 + Math.sin(d * 0.12 / px - t * 1.1) * 0.5) * (0.5 + k * 4) * px * amount, y + d, src.width, step);
  }
}

/* ---------- things that stand in the scenes ---------- */
function sunflower(R, p, front) {
  const S = Math.ceil(R * 2.4);
  return offscreen(S, S, (c) => {
    c.translate(S / 2, S / 2);
    for (const [n, len, col] of [[17, 1.08, p.petal2], [17, 0.98, p.petal]]) for (let i = 0; i < n; i++) {
      c.save(); c.rotate((i + (col === p.petal ? 0.5 : 0)) / n * TAU); c.fillStyle = col;
      c.beginPath(); c.moveTo(R * 0.3, -R * 0.13); c.quadraticCurveTo(R * len * 0.75, -R * 0.2, R * len, 0); c.quadraticCurveTo(R * len * 0.75, R * 0.2, R * 0.3, R * 0.13); c.fill(); c.restore();
    }
    disc(c, 0, 0, R * 0.46, p.seed);
    if (front) for (let i = 1; i < 90; i++) { const a = i * 2.39996, r = R * 0.44 * Math.sqrt(i / 90); disc(c, Math.cos(a) * r, Math.sin(a) * r, R * 0.022, i % 3 ? p.seed2 : p.petal2); }
  });
}
function acacia(c, x, y, h, color) {
  c.strokeStyle = c.fillStyle = color; c.lineCap = "round";
  const arms = [[-0.42, 0.86], [-0.16, 0.95], [0.14, 0.92], [0.44, 0.84]];
  c.lineWidth = h * 0.05; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + h * 0.03, y - h * 0.3, x - h * 0.01, y - h * 0.48); c.stroke();
  c.lineWidth = h * 0.024;
  for (const [dx, k] of arms) { c.beginPath(); c.moveTo(x - h * 0.01, y - h * 0.44); c.quadraticCurveTo(x + dx * h * 0.4, y - h * 0.66, x + dx * h, y - h * k); c.stroke(); }
  for (const [dx, k] of arms) for (let i = 0; i < 9; i++) { c.beginPath(); c.ellipse(x + (dx + rand(-0.24, 0.24)) * h, y - h * (k + rand(-0.03, 0.06)), h * rand(0.1, 0.19), h * rand(0.028, 0.055), 0, 0, TAU); c.fill(); }
}
function giraffe(c, x, y, h, dir, color, sway) {
  c.save(); c.translate(x, y); c.scale(dir * h, h); c.fillStyle = c.strokeStyle = color; c.lineCap = "round"; c.lineJoin = "round";
  c.beginPath(); c.moveTo(-0.24, -0.5); c.quadraticCurveTo(-0.05, -0.6, 0.12, -0.6); c.quadraticCurveTo(0.2, -0.52, 0.13, -0.38); c.quadraticCurveTo(-0.05, -0.33, -0.22, -0.38); c.closePath(); c.fill();
  c.lineWidth = 0.035; for (const [a, b] of [[-0.21, -0.23], [-0.16, -0.14], [0.08, 0.06], [0.13, 0.15]]) { c.beginPath(); c.moveTo(a, -0.42); c.lineTo(b, 0); c.stroke(); }
  c.lineWidth = 0.014; c.beginPath(); c.moveTo(-0.23, -0.48); c.quadraticCurveTo(-0.29, -0.4, -0.27, -0.28); c.stroke();
  const hx = 0.32 + sway * 0.03, hy = -0.96 + Math.abs(sway) * 0.02;
  c.beginPath(); c.moveTo(0.02, -0.58); c.quadraticCurveTo(0.2, -0.72, hx - 0.05, hy); c.lineTo(hx + 0.01, hy + 0.02); c.quadraticCurveTo(0.26, -0.66, 0.16, -0.46); c.closePath(); c.fill();
  c.beginPath(); c.ellipse(hx + 0.03, hy + 0.01, 0.075, 0.03, 0.42, 0, TAU); c.fill();
  c.lineWidth = 0.012; for (const o of [-0.02, 0.012]) { c.beginPath(); c.moveTo(hx + o, hy); c.lineTo(hx + o - 0.008, hy - 0.05); c.stroke(); }
  c.restore();
}
/** An iceberg: a faceted block, lit from the left. Drawn once, base at the bottom of the canvas. */
function berg(W, H, p) {
  const n = 5 + Math.floor(rand(0, 3)), top = [[0, 1]];
  for (let i = 1; i < n; i++) { const u = i / n; top.push([u + rand(-0.05, 0.05), 1 - Math.sin(u * Math.PI) ** 0.7 * rand(0.55, 1)]); }
  top.push([1, 1]);
  return offscreen(W, H, (c) => {
    const X = (u) => u * W, Y = (v) => H * (0.03 + 0.97 * v);
    for (let i = 0; i < top.length - 1; i++) {
      const [a, av] = top[i], [b, bv] = top[i + 1], foot = (a + b) / 2 + rand(-0.06, 0.06);
      c.fillStyle = bv < av ? mix(p.ice, p.iceLit, rand(0.5, 1)) : mix(p.ice, p.iceDark, rand(0.3, 0.9));
      c.beginPath(); c.moveTo(X(a), Y(av)); c.lineTo(X(b), Y(bv)); c.lineTo(X(clamp(b + 0.02)), H); c.lineTo(X(clamp(foot)), H); c.closePath(); c.fill();
      c.fillStyle = mix(p.ice, bv < av ? p.iceDark : p.iceLit, rand(0.05, 0.4));
      c.beginPath(); c.moveTo(X(a), Y(av)); c.lineTo(X(clamp(foot)), H); c.lineTo(X(clamp(a - 0.01)), H); c.closePath(); c.fill();
    }
    c.globalCompositeOperation = "source-atop"; vertical(c, 0, H * 0.72, W, H * 0.28, [[0, rgba(p.deep, 0)], [1, rgba(p.deep, 0.55)]]);
  });
}
const CORAL = {
  /** Branching coral: forks that get thinner. */
  branch(c, x, y, size, color) {
    c.strokeStyle = color; c.lineCap = "round";
    const grow = (x, y, a, len, w) => { if (len < size * 0.07) return; const X = x + Math.cos(a) * len, Y = y + Math.sin(a) * len; c.lineWidth = w; c.beginPath(); c.moveTo(x, y); c.lineTo(X, Y); c.stroke(); for (const d of [-1, 1]) grow(X, Y, a + d * rand(0.25, 0.6), len * rand(0.66, 0.82), w * 0.74); };
    grow(x, y, -Math.PI / 2, size * 0.32, size * 0.11);
  },
  /** A sea fan: ribs with a net between them. */
  fan(c, x, y, size, color) {
    c.strokeStyle = color; c.lineWidth = Math.max(1, size * 0.018);
    for (let i = 0; i <= 16; i++) { const a = -Math.PI * (0.12 + 0.76 * i / 16); c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a) * size * 0.35, y + Math.sin(a) * size * 0.6, x + Math.cos(a) * size * 0.85, y + Math.sin(a) * size); c.stroke(); }
    c.lineWidth = Math.max(0.8, size * 0.01); for (let k = 0.3; k < 1; k += 0.1) { c.beginPath(); c.ellipse(x, y, size * 0.8 * k, size * k, 0, Math.PI * 1.12, Math.PI * 1.88); c.stroke(); }
  },
  /** Brain coral: a dome with grooves. */
  dome(c, x, y, size, color) {
    c.fillStyle = color; c.beginPath(); c.ellipse(x, y, size * 0.7, size * 0.5, 0, Math.PI, TAU); c.fill();
    c.strokeStyle = "rgba(0,0,0,.16)"; c.lineWidth = size * 0.035;
    for (let k = -3; k <= 3; k++) { c.beginPath(); c.ellipse(x, y, Math.abs(k) * size * 0.19 + 0.1, size * 0.47, 0, k < 0 ? Math.PI : Math.PI * 1.5, k < 0 ? Math.PI * 1.5 : TAU); c.stroke(); }
  },
  /** Tube sponges. */
  tubes(c, x, y, size, color) {
    for (let i = -2; i <= 2; i++) { const X = x + i * size * 0.17, H = size * rand(0.4, 0.95), W = size * 0.15; c.fillStyle = color; c.beginPath(); c.roundRect(X - W / 2, y - H, W, H + 2, W * 0.4); c.fill(); c.fillStyle = "rgba(0,0,0,.3)"; c.beginPath(); c.ellipse(X, y - H + W * 0.14, W * 0.34, W * 0.13, 0, 0, TAU); c.fill(); }
  },
};
function fish(c, x, y, L, dir, color, stripe, wag) {
  c.save(); c.translate(x, y); c.scale(dir, 1); c.fillStyle = color;
  c.beginPath(); c.ellipse(0, 0, L * 0.5, L * 0.27, 0, 0, TAU); c.fill();
  c.beginPath(); c.moveTo(-L * 0.38, 0); c.lineTo(-L * 0.76, -L * 0.24 + wag * L * 0.09); c.lineTo(-L * 0.68, wag * L * 0.05); c.lineTo(-L * 0.76, L * 0.24 + wag * L * 0.09); c.closePath(); c.fill();
  c.beginPath(); c.moveTo(-L * 0.2, -L * 0.2); c.quadraticCurveTo(0, -L * 0.46, L * 0.2, -L * 0.2); c.fill();
  if (stripe) { c.fillStyle = stripe; for (const u of [-0.12, 0.16]) { c.beginPath(); c.ellipse(L * u, 0, L * 0.045, L * 0.24 * Math.sqrt(1 - (u * 2) ** 2), 0, 0, TAU); c.fill(); } }
  disc(c, L * 0.33, -L * 0.05, L * 0.04, "#10141c"); c.restore();
}
/** A row of narrow canal houses with stepped, bell and plain gables. `lit` collects the windows that can glow. */
function canalRow(c, W, base, H, p, px, lit) {
  let x = -rand(0, 30) * px;
  while (x < W) {
    const w = H * rand(0.27, 0.37), h = H * rand(0.62, 0.84), gable = H * rand(0.12, 0.17), top = base - h, col = pick(p.walls), trim = p.trim;
    c.fillStyle = col; c.fillRect(x, top, w, h);
    c.beginPath(); c.moveTo(x, top);
    const kind = Math.floor(rand(0, 3)), mid = x + w / 2;
    if (kind === 0) { for (let i = 0; i < 4; i++) { c.lineTo(x + w * 0.12 * i, top - gable * (i + 1) / 4); c.lineTo(x + w * 0.12 * (i + 1), top - gable * (i + 1) / 4); } for (let i = 3; i >= 0; i--) { c.lineTo(x + w - w * 0.12 * (i + 1), top - gable * (i + 1) / 4); c.lineTo(x + w - w * 0.12 * i, top - gable * (i + 1) / 4); } }
    else if (kind === 1) { c.quadraticCurveTo(x + w * 0.22, top, x + w * 0.27, top - gable * 0.7); c.quadraticCurveTo(mid, top - gable * 1.35, x + w * 0.73, top - gable * 0.7); c.quadraticCurveTo(x + w * 0.78, top, x + w, top); }
    else c.lineTo(mid, top - gable);
    c.lineTo(x + w, top); c.closePath(); c.fill();
    c.strokeStyle = trim; c.lineWidth = 1.6 * px; c.stroke();
    c.fillStyle = "rgba(0,0,0,.14)"; c.fillRect(x + w - 2 * px, top, 2 * px, h);
    const cols = 3, floors = Math.max(3, Math.round(h / (H * 0.17))), fh = h / floors, ww = w * 0.17, wh = fh * 0.6;
    for (let f = 0; f < floors; f++) for (let i = 0; i < cols; i++) {
      const wx = x + w * (0.14 + 0.28 * i), wy = top + fh * f + fh * 0.22;
      if (f === floors - 1 && i === 1) { c.fillStyle = pick(p.doors); c.fillRect(wx - w * 0.02, wy, ww + w * 0.04, base - wy); continue; }
      c.fillStyle = trim; c.fillRect(wx - 1.5 * px, wy - 1.5 * px, ww + 3 * px, wh + 3 * px);
      c.fillStyle = p.glass; c.fillRect(wx, wy, ww, wh);
      if (Math.random() < p.lit) lit.push({ x: wx, y: wy, w: ww, h: wh, on: Math.random() < 0.8, next: rand(3, 40), c: pick(p.lamps) });
      c.fillStyle = trim; c.fillRect(wx + ww / 2 - 0.6 * px, wy, 1.2 * px, wh); c.fillRect(wx, wy + wh * 0.42, ww, 1.2 * px);
    }
    disc(c, mid, top - gable * 0.3, w * 0.055, p.glass);
    x += w + 1 * px;
  }
}

export function makeScenes4() {
  return {
    /* ================= scenes ================= */
    birch: {
      lowRes: 1,
      init(s) {
        const p = s.p = palette(s, { far: "#1c2a44", near: "#0a1120", bark: "#8e9ab8", mark: "#121a2c", floor: "#0c1524", fog: "#5a719c", leaf: "#7f8fb8", leaf2: "#a8b4d8", light: "#c8d6ff" },
          { far: "#f6ecc8", near: "#e8cf86", bark: "#f7f4ec", mark: "#4a443c", floor: "#c08f3a", fog: "#fffaf0", leaf: "#e8b22a", leaf2: "#d9861e", light: "#fff6d0" }, 0.06);
        const { w, h, px } = s, ground = h * 0.8;
        const trunk = (c, x, W, col, shade, marks) => {
          const lean = rand(-0.02, 0.02) * h, g = c.createLinearGradient(x, 0, x + W, 0);
          g.addColorStop(0, mix(col, shade, 0.42)); g.addColorStop(0.35, col); g.addColorStop(1, mix(col, shade, 0.6)); c.fillStyle = g;
          c.beginPath(); c.moveTo(x + lean, 0); c.lineTo(x + W * 0.86 + lean, 0); c.lineTo(x + W * 1.12, h); c.lineTo(x - W * 0.12, h); c.closePath(); c.fill();
          c.fillStyle = shade;
          for (let i = 0; i < marks; i++) { const y = rand(0, h), l = rand(0.15, 0.6) * W, left = Math.random() < 0.5; c.globalAlpha = rand(0.4, 0.95); const X = x + lean * (1 - y / h) + (left ? 0 : W - l); c.beginPath(); c.ellipse(X + l / 2, y, l / 2, rand(0.8, 2.6) * px, rand(-0.12, 0.12), 0, TAU); c.fill(); }
          for (let i = 0; i < 2; i++) { const y = rand(0.05, 0.6) * h; c.globalAlpha = 0.9; c.beginPath(); c.moveTo(x + W * 0.5, y); c.lineTo(x + W * 0.36, y + W * 0.42); c.lineTo(x + W * 0.64, y + W * 0.42); c.fill(); }
          c.globalAlpha = 1;
        };
        s.back = still(s, (c) => {
          vertical(c, 0, 0, w, h, [[0, p.far], [0.75, mix(p.far, p.near, 0.45)], [1, p.near]]);
          glow(c, w * 0.66, h * 0.3, h * 0.75, p.light, s.dark ? 0.2 : 0.7);
          for (const [n, k, W, col] of [[40, 0.7, 9, 0.68], [22, 0.86, 17, 0.38]]) {
            for (let i = 0; i < n; i++) trunk(c, (i + rand(0.1, 0.9)) / n * w, rand(0.7, 1.3) * W * px, mix(p.bark, p.far, col), mix(p.mark, p.far, col + 0.12), 12);
            const f = curve(6, 1.4); c.fillStyle = mix(p.floor, p.far, 1.15 - k); c.beginPath(); c.moveTo(0, h); for (let x = 0; x <= w; x += 6 * px) c.lineTo(x, h * (k + 0.02 * f(x / w))); c.lineTo(w, h); c.fill();
            vertical(c, 0, h * (k - 0.35), w, h * 0.5, [[0, rgba(p.fog, 0)], [0.7, rgba(p.fog, s.dark ? 0.16 : 0.4)], [1, rgba(p.fog, 0)]]);
          }
        });
        s.front = still(s, (c) => {
          const n = Math.max(4, Math.round(w / (150 * px)));
          for (let i = 0; i < n; i++) trunk(c, (i + rand(0.15, 0.75)) / n * w, rand(26, 44) * px, p.bark, p.mark, 34);
          const f = curve(6, 1.4); c.fillStyle = p.floor; c.beginPath(); c.moveTo(0, h); for (let x = 0; x <= w; x += 6 * px) c.lineTo(x, h * (0.94 + 0.02 * f(x / w))); c.lineTo(w, h); c.fill();
          for (let i = 0; i < w / (3 * px); i++) { c.globalAlpha = rand(0.3, 0.9); c.fillStyle = Math.random() < 0.6 ? p.leaf : p.leaf2; c.beginPath(); c.ellipse(rand(0, w), h * rand(0.945, 1), rand(2, 5) * px, rand(1, 2.4) * px, rand(-0.6, 0.6), 0, TAU); c.fill(); }
        });
        s.fog = fogStrip(w, Math.round(h * 0.42), p.fog, s.dark ? 0.3 : 0.5);
        s.leaves = Array.from({ length: 34 }, () => ({ x: rand(0, w), y: rand(0, h), v: rand(14, 34), ph: rand(0, TAU), r: rand(2.6, 5) * px, c: Math.random() < 0.6 ? p.leaf : p.leaf2 }));
        s.ground = ground;
      },
      draw(ctx, s, t, dt) {
        const { w, h, px } = s;
        ctx.drawImage(s.back, 0, 0);
        tile(ctx, s.fog, t * 6 * px, h * 0.42);
        ctx.drawImage(s.front, 0, 0);
        for (const l of s.leaves) {
          l.y += l.v * dt * px; l.x += Math.sin(t * 0.9 + l.ph) * 16 * dt * px; if (l.y > h * 0.97) { l.y = -8 * px; l.x = rand(0, w); }
          ctx.save(); ctx.translate(l.x, l.y); ctx.rotate(Math.sin(t * 1.4 + l.ph) * 1.1); ctx.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(t * 1.8 + l.ph)));
          ctx.fillStyle = l.c; ctx.beginPath(); ctx.moveTo(-l.r * 1.3, 0); ctx.quadraticCurveTo(0, -l.r, l.r * 1.3, 0); ctx.quadraticCurveTo(0, l.r, -l.r * 1.3, 0); ctx.fill(); ctx.restore();
        }
      },
    },

    sunflowers: {
      lowRes: 1,
      init(s) {
        const p = s.p = palette(s, { top: "#141433", mid: "#4a2f5c", low: "#d77a52", sun: "#ffc27a", hill: "#241c34", leaf: "#1d2a22", leafFar: "#33303a", petal: "#c98a2a", petal2: "#94591c", seed: "#1c120e", seed2: "#3a2618", cloud: "#8a5a78" },
          { top: "#4d9be8", mid: "#a4d2f4", low: "#fdf0cf", sun: "#fffbe0", hill: "#7fa66a", leaf: "#4c7a2e", leafFar: "#8aa65a", petal: "#ffc928", petal2: "#f09a18", seed: "#4a2a14", seed2: "#7a4a22", cloud: "#ffffff" }, 0.05);
        const { w, h, px } = s, hz = (s.hz = h * 0.5);
        s.back = still(s, (c) => {
          vertical(c, 0, 0, w, hz + 2, [[0, p.top], [0.6, p.mid], [1, p.low]]);
          if (s.dark) dots(c, s, 90, hz * 0.45);
          glow(c, w * 0.7, hz * 0.8, h * 0.5, p.sun, 0.5); disc(c, w * 0.7, hz * 0.8, h * 0.045, p.sun);
          c.drawImage(ridge(w, Math.round(h * 0.12), mix(p.hill, p.low, 0.35), 5, 1.4), 0, hz - h * 0.09);
          vertical(c, 0, hz, w, h - hz, [[0, p.leafFar], [0.35, p.leaf], [1, mix(p.leaf, "#000000", 0.45)]]);
        });
        s.heads = [16, 34, 64].map((R, i) => sunflower(R * px, p, i > 0));
        s.rows = [];
        for (let r = 0; r < 13; r++) { // far rows first: small and close together
          const k = r / 12, z = k ** 1.8, R = (3 + z * 62) * px, y = hz + h * (0.012 + z * 0.5), gap = R * 2.1, list = [];
          for (let x = -gap * rand(0, 1); x < w + gap; x += gap * rand(0.85, 1.2)) list.push({ x, dy: rand(-0.35, 0.35) * R, ph: rand(0, TAU), tilt: rand(-0.25, 0.25) });
          s.rows.push({ k, R, y, list });
        }
        const far = s.rows.filter((r) => r.R < 11 * px); s.rows = s.rows.filter((r) => r.R >= 11 * px);
        const c = s.back.getContext("2d"); for (const row of far) this.row(c, s, row, 0);
        s.clouds = Array.from({ length: 6 }, () => ({ x: rand(0, w), y: hz * rand(0.12, 0.6), r: w * rand(0.05, 0.12), v: rand(3, 8) }));
      },
      draw(ctx, s, t, dt) {
        const { w, h, p, px } = s;
        ctx.drawImage(s.back, 0, 0);
        for (const c of s.clouds) { c.x += c.v * dt * px; if (c.x - c.r * 2 > w) c.x = -c.r * 2; glow(ctx, c.x, c.y, c.r, p.cloud, s.dark ? 0.35 : 0.85, 0.28); glow(ctx, c.x + c.r * 0.6, c.y + c.r * 0.05, c.r * 0.65, p.cloud, s.dark ? 0.3 : 0.75, 0.3); }
        for (const row of s.rows) this.row(ctx, s, row, t);
      },
      row(ctx, s, { R, y, k, list }, t) {
        const { w, p, px } = s, head = s.heads[R < 14 * px ? 0 : R < 36 * px ? 1 : 2], S = R * 2.4;
        ctx.fillStyle = ctx.strokeStyle = mix(p.leafFar, p.leaf, clamp(k * 1.5)); ctx.fillRect(0, y + R * 0.4, w, R * 1.6 + 2);
        for (const f of list) {
          const sway = Math.sin(t * 0.9 + f.x * 0.006 / px + f.ph * 0.25), x = f.x + sway * R * 0.14, Y = y + f.dy;
          if (R > 9 * px) {
            ctx.lineWidth = R * 0.13; ctx.beginPath(); ctx.moveTo(f.x, Y + R * 2.6); ctx.quadraticCurveTo(f.x, Y + R, x, Y); ctx.stroke();
            for (const d of [-1, 1]) { ctx.beginPath(); ctx.ellipse(f.x + d * R * 0.55, Y + R * (1.45 + d * 0.16), R * 0.52, R * 0.2, d * -0.5 + sway * 0.05, 0, TAU); ctx.fill(); }
          }
          const a = f.tilt + sway * 0.1, c = Math.cos(a), q = Math.sin(a), z = S / head.width;
          ctx.setTransform(c * z, q * z, -q * z * 0.94, c * z * 0.94, x, Y); ctx.drawImage(head, -head.width / 2, -head.width / 2); ctx.setTransform(1, 0, 0, 1, 0, 0);
        }
      },
    },

    savanna: {
      lowRes: 1,
      init(s) {
        const p = s.p = palette(s, { top: "#1a1030", mid: "#7a2a3a", low: "#f0813a", sun: "#ffd98a", far: "#5a2430", mid2: "#33151f", near: "#120810", dust: "#ff9a5a", bird: "#14080c" },
          { top: "#7cc0ea", mid: "#f9e2b0", low: "#ffd27a", sun: "#fffdf0", far: "#c79a5a", mid2: "#94692f", near: "#4e3a1c", dust: "#fff0c8", bird: "#4a3a28" }, 0.05);
        const { w, h, px } = s, hz = (s.hz = h * 0.68);
        s.back = still(s, (c) => {
          vertical(c, 0, 0, w, hz + 2, [[0, p.top], [0.5, p.mid], [1, p.low]]);
          const X = w * 0.6, Y = hz - h * 0.1, R = h * 0.15;
          glow(c, X, Y, h * 0.62, p.sun, 0.45); glow(c, X, Y, R * 1.5, p.sun, 0.6); disc(c, X, Y, R, p.sun);
          for (let i = 0; i < 5; i++) { c.fillStyle = rgba(p.low, 0.22); c.fillRect(X - R * 1.3, Y + R * (0.1 + i * 0.2), R * 2.6, R * 0.05 * (i + 1)); }
          c.drawImage(ridge(w, Math.round(h * 0.14), mix(p.far, p.low, 0.42), 4, 1.7), 0, hz - h * 0.12);
          vertical(c, 0, hz, w, h - hz, [[0, p.far], [0.35, p.mid2], [1, p.near]]);
          glow(c, X, hz + 2, w * 0.36, p.dust, 0.35, 0.08);
          for (let i = 0; i < 8; i++) acacia(c, rand(0, w), hz + h * rand(0.004, 0.02), h * rand(0.05, 0.09), mix(p.far, p.mid2, 0.6));
          acacia(c, w * 0.17, hz + h * 0.1, h * 0.4, p.near); acacia(c, w * 0.87, hz + h * 0.055, h * 0.25, mix(p.near, p.mid2, 0.35));
        });
        const f = curve(7, 1.3), blades = Array.from({ length: Math.ceil(w / (2.2 * px)) }, () => [rand(0, w), rand(8, 34) * px, rand(-10, 10) * px]);
        s.grass = offscreen(w, Math.round(h * 0.16), (c, W = w, H = Math.round(h * 0.16)) => {
          c.fillStyle = c.strokeStyle = p.near; c.lineWidth = 1.3 * px;
          c.beginPath(); c.moveTo(0, H); for (let x = 0; x <= W; x += 6) c.lineTo(x, H * (0.45 + 0.1 * f(x / W))); c.lineTo(W, H); c.fill();
          for (const [x, l, b] of blades) for (const dx of [-W, 0, W]) { const y = H * (0.47 + 0.1 * f(x / W)); c.beginPath(); c.moveTo(x + dx, y + 3); c.quadraticCurveTo(x + dx, y - l * 0.6, x + dx + b, y - l); c.stroke(); }
        });
        s.herd = [[0.4, 0.2, 1], [0.475, 0.155, -1], [0.72, 0.13, -1]].map(([x, k, d]) => ({ x: x * w, h: h * k, d, ph: rand(0, TAU), y: hz + h * (0.02 + k * 0.28) }));
        s.birds = Array.from({ length: 9 }, () => ({ x: rand(0, w), y: h * rand(0.12, 0.4), r: rand(4, 8) * px, v: rand(10, 18), ph: rand(0, TAU) }));
      },
      draw(ctx, s, t, dt) {
        const { w, h, p, px } = s;
        ctx.drawImage(s.back, 0, 0);
        for (const b of s.birds) { b.x += b.v * dt * px; if (b.x > w + 20 * px) b.x = -20 * px; fly(ctx, b.x, b.y + Math.sin(t + b.ph) * 4 * px, b.r, t * 5 + b.ph, p.bird); }
        for (const g of s.herd) giraffe(ctx, g.x + Math.sin(t * 0.05 + g.ph) * w * 0.012, g.y, g.h, g.d, mix(p.near, p.mid2, 0.25), Math.sin(t * 0.4 + g.ph));
        glow(ctx, w * (0.5 + 0.3 * Math.sin(t * 0.06)), s.hz + h * 0.05, w * 0.4, p.dust, 0.1, 0.12);
        // the grass leans with the wind: the strip is drawn as slanted slices
        ctx.setTransform(1, 0, -Math.sin(t * 0.8) * 0.1, 1, Math.sin(t * 0.8) * 0.1 * h, 0); ctx.drawImage(s.grass, -w, h - s.grass.height); ctx.drawImage(s.grass, 0, h - s.grass.height); ctx.drawImage(s.grass, w, h - s.grass.height); ctx.setTransform(1, 0, 0, 1, 0, 0);
      },
    },

    glacier: {
      lowRes: 1,
      init(s) {
        const p = s.p = palette(s, { top: "#050b1c", mid: "#10284a", low: "#3a6a90", peak: "#1c3654", snow: "#5a7ea4", ice: "#5f93b8", iceLit: "#a8d4ec", iceDark: "#24506f", deep: "#0a2238", sea: "#0c2a44", sea2: "#061424", glint: "#a8d8f0" },
          { top: "#7fb6e6", mid: "#bcdcf2", low: "#eef7fb", peak: "#8fa9c2", snow: "#ffffff", ice: "#cfe8f4", iceLit: "#ffffff", iceDark: "#86bcd6", deep: "#3f8fb4", sea: "#5fa8c8", sea2: "#2a7298", glint: "#ffffff" }, 0.05);
        const { w, h, px } = s, hz = (s.hz = Math.round(h * 0.55));
        s.top = offscreen(w, hz, (c) => {
          vertical(c, 0, 0, w, hz, [[0, p.top], [0.65, p.mid], [1, p.low]]);
          if (s.dark) dots(c, s, 150, hz * 0.6);
          for (const [H, col, snow, n] of [[0.34, mix(p.peak, p.low, 0.55), 0.45, 9], [0.24, p.peak, 0.8, 7]]) {
            const f = curve(n, 0.9), jag = curve(60, 0.4), Y = (x) => hz - h * H * (0.42 + 0.36 * f(x / w) + 0.06 * jag(x / w));
            c.fillStyle = col; c.beginPath(); c.moveTo(0, hz); for (let x = 0; x <= w; x += 2) c.lineTo(x, Y(x)); c.lineTo(w, hz); c.fill();
            const cap = curve(90, 0.5); c.fillStyle = rgba(p.snow, snow); c.beginPath(); for (let x = 0; x <= w; x += 2) c.lineTo(x, Y(x)); for (let x = w; x >= 0; x -= 2) c.lineTo(x, Y(x) + h * H * (0.2 + 0.13 * cap(x / w))); c.fill();
          }
          // the face of the glacier, where the ice breaks off
          const f = curve(22, 0.5); c.fillStyle = p.ice; c.beginPath(); c.moveTo(w * 0.42, hz); for (let x = w * 0.42; x <= w; x += 2) c.lineTo(x, hz - h * (0.075 + 0.014 * f(x / w)) * smooth(w * 0.42, w * 0.5, x)); c.lineTo(w, hz); c.fill();
          for (let x = w * 0.46; x < w; x += rand(5, 16) * px) { c.fillStyle = rgba(Math.random() < 0.5 ? p.iceDark : p.iceLit, rand(0.2, 0.6)); c.fillRect(x, hz - h * rand(0.03, 0.06), rand(1, 4) * px, h * 0.06); }
        });
        s.sea = still(s, (c) => vertical(c, 0, hz, w, h - hz, [[0, p.sea], [1, p.sea2]]));
        s.bergs = [[0.18, 0.1, 0.62], [0.56, 0.03, 0.34], [0.8, 0.15, 0.5], [0.36, 0.05, 0.3], [0.94, 0.05, 0.3], [0.06, 0.32, 0.5]].map(([x, z, k]) => { const W = Math.round(w * 0.36 * k), H = Math.round(W * rand(0.4, 0.62)); return { x: x * w, y: hz + (h - hz) * z, W, H, img: berg(W, H, p), ph: rand(0, TAU), v: rand(0.6, 1.6) }; }).sort((a, b) => a.y - b.y);
        s.bits = Array.from({ length: 60 }, () => ({ x: rand(0, w), z: rand(0.02, 1), r: rand(0.5, 1), ph: rand(0, TAU) }));
      },
      draw(ctx, s, t, dt) {
        const { w, h, p, hz, px } = s;
        ctx.drawImage(s.top, 0, 0); ctx.drawImage(s.sea, 0, 0);
        ctx.globalAlpha = 0.5; mirror(ctx, s.top, hz, h - hz, t, px, 0.8); ctx.globalAlpha = 1;
        ctx.globalAlpha = 0.45; ctx.drawImage(s.sea, 0, 0); ctx.globalAlpha = 1;
        for (const b of s.bergs) {
          b.x += b.v * dt * px; if (b.x > w + b.W) b.x = -b.W;
          const y = b.y + Math.sin(t * 0.5 + b.ph) * 2 * px, a = Math.sin(t * 0.35 + b.ph) * 0.008;
          ctx.save(); ctx.translate(b.x, y); ctx.globalAlpha = 0.3; ctx.scale(1, -0.6); ctx.drawImage(b.img, -b.W / 2, -b.H); ctx.restore();
          ctx.save(); ctx.translate(b.x, y); ctx.rotate(a); ctx.drawImage(b.img, -b.W / 2, -b.H); ctx.restore();
          ctx.fillStyle = rgba(p.glint, s.dark ? 0.3 : 0.7); ctx.beginPath(); ctx.ellipse(b.x, y, b.W * 0.52, 1.6 * px, 0, 0, TAU); ctx.fill();
        }
        for (const b of s.bits) { const y = hz + (h - hz) * b.z, W = (3 + b.z * 14) * b.r * px; ctx.fillStyle = rgba(p.iceLit, s.dark ? 0.35 : 0.85); ctx.beginPath(); ctx.ellipse(b.x + Math.sin(t * 0.2 + b.ph) * 5 * px, y, W, W * 0.28, 0, 0, TAU); ctx.fill(); }
        ctx.lineWidth = px;
        for (let i = 0; i < 26; i++) { const z = ((i * 0.618) % 1), y = hz + (h - hz) * z, x = ((i * 0.377 + t * 0.004) % 1) * w; ctx.strokeStyle = rgba(p.glint, (s.dark ? 0.16 : 0.5) * Math.max(0, Math.sin(t * 0.9 + i * 2))); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (20 + z * 70) * px, y); ctx.stroke(); }
      },
    },

    reef: {
      lowRes: 1,
      init(s) {
        const p = s.p = palette(s, { top: "#0f5a86", mid: "#08345c", low: "#041a34", ray: "#9fe0ff", sand: "#1c3a50", far: "#0c3a5a" }, { top: "#a8ecf4", mid: "#5cc6dc", low: "#2a8fb8", ray: "#ffffff", sand: "#efe0b8", far: "#4aa8c4" }, 0.05);
        const { w, h, px } = s, cols = s.dark ? ["#d8506a", "#e88a3a", "#b04ac0", "#e8c04a", "#3ab0a0", "#e06a9a", "#5a78e0"] : ["#ff6b7e", "#ff9f4a", "#c264d6", "#ffd24a", "#33c4ac", "#ff86b4", "#6a8cff"];
        const kinds = Object.keys(CORAL), far = curve(7, 1.3), near = curve(6, 1.2);
        const Yf = (x) => h * (0.8 + 0.05 * far(x / w)), Yn = (x) => h * (0.89 + 0.045 * near(x / w));
        s.back = still(s, (c) => {
          vertical(c, 0, 0, w, h, [[0, p.top], [0.5, p.mid], [1, p.low]]);
          glow(c, w * 0.42, -h * 0.05, h * 0.75, p.ray, s.dark ? 0.28 : 0.6);
          c.fillStyle = p.far; c.beginPath(); c.moveTo(0, h); for (let x = 0; x <= w; x += 5) c.lineTo(x, Yf(x)); c.lineTo(w, h); c.fill();
          for (let i = 0; i < 26; i++) { const x = rand(0, w); CORAL[pick(kinds)](c, x, Yf(x) + 4 * px, rand(30, 74) * px, mix(pick(cols), p.far, 0.68)); }
        });
        s.front = still(s, (c) => {
          const n = Math.round(w / (62 * px));
          for (let i = 0; i < n; i++) { const x = (i + rand(0.1, 0.9)) / n * w, edge = Math.abs(x / w - 0.5) * 2; CORAL[pick(kinds)](c, x, Yn(x) + rand(8, 16) * px, (50 + 95 * edge * rand(0.6, 1.1)) * px, pick(cols)); }
          c.fillStyle = p.sand; c.beginPath(); c.moveTo(0, h); for (let x = 0; x <= w; x += 5) c.lineTo(x, Yn(x)); c.lineTo(w, h); c.fill();
          for (let i = 0; i < 260; i++) { const x = rand(0, w); c.fillStyle = rgba(Math.random() < 0.5 ? "#000000" : "#ffffff", 0.1); c.beginPath(); c.ellipse(x, rand(Yn(x) + 4 * px, h), rand(1, 5) * px, rand(0.6, 1.6) * px, 0, 0, TAU); c.fill(); }
        });
        s.weeds = Array.from({ length: 16 }, () => { const x = rand(0, w); return { x, y: Yn(x) + 8 * px, h: h * rand(0.08, 0.2), ph: rand(0, TAU), w: rand(4, 8) * px }; });
        s.schools = Array.from({ length: 4 }, (_, k) => ({ x: rand(0, w), y: h * rand(0.2, 0.62), dir: k % 2 ? 1 : -1, v: rand(14, 30), c: cols[(k * 2 + 1) % cols.length], stripe: k % 2 ? "rgba(255,255,255,.75)" : null, L: rand(13, 24) * px, fish: Array.from({ length: 9 + k * 3 }, () => ({ dx: rand(-1, 1) * 95 * px, dy: rand(-1, 1) * 46 * px, ph: rand(0, TAU) })) }));
        s.bubbles = Array.from({ length: 26 }, () => ({ x: rand(0, w), y: rand(0, h), r: rand(1.4, 4.4) * px, v: rand(18, 40), ph: rand(0, TAU) }));
      },
      draw(ctx, s, t, dt) {
        const { w, h, p, px } = s;
        ctx.drawImage(s.back, 0, 0);
        ctx.globalCompositeOperation = "lighter";
        for (let i = 0; i < 7; i++) { // sunbeams from the surface
          const x = w * (0.06 + i * 0.14) + Math.sin(t * 0.14 + i) * 34 * px, wd = (34 + 20 * Math.sin(i * 3)) * px, a = (s.dark ? 0.1 : 0.17) * (0.55 + 0.45 * Math.sin(t * 0.45 + i * 1.8)), g = ctx.createLinearGradient(0, 0, 0, h * 0.85);
          g.addColorStop(0, rgba(p.ray, a)); g.addColorStop(1, rgba(p.ray, 0)); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + wd, 0); ctx.lineTo(x + wd * 2.8 - h * 0.12, h * 0.85); ctx.lineTo(x - h * 0.2, h * 0.85); ctx.fill();
        }
        ctx.globalCompositeOperation = "source-over";
        for (const q of s.schools) {
          q.x += q.dir * q.v * dt * px; const reach = 150 * px; if (q.dir > 0 && q.x > w + reach) q.x = -reach; if (q.dir < 0 && q.x < -reach) q.x = w + reach;
          for (const f of q.fish) fish(ctx, q.x + f.dx + Math.sin(t * 0.7 + f.ph) * 9 * px, q.y + f.dy + Math.sin(t * 0.9 + f.ph * 2) * 6 * px + Math.sin(t * 0.2 + q.v) * 14 * px, q.L, q.dir, q.c, q.stripe, Math.sin(t * 9 + f.ph));
        }
        ctx.lineCap = "round"; ctx.strokeStyle = s.dark ? "#1f6a50" : "#3aa06a";
        for (const k of s.weeds) { ctx.lineWidth = k.w; ctx.beginPath(); ctx.moveTo(k.x, k.y); for (let i = 1; i <= 8; i++) ctx.lineTo(k.x + Math.sin(t * 0.9 + k.ph + i * 0.55) * i * 2.3 * px, k.y - k.h * i / 8); ctx.stroke(); }
        ctx.drawImage(s.front, 0, 0);
        ctx.strokeStyle = rgba("#ffffff", s.dark ? 0.4 : 0.75); ctx.lineWidth = px;
        for (const b of s.bubbles) { b.y -= b.v * dt * px; if (b.y < -10 * px) { b.y = h; b.x = rand(0, w); } ctx.beginPath(); ctx.arc(b.x + Math.sin(t * 1.6 + b.ph) * 5 * px, b.y, b.r, 0, TAU); ctx.stroke(); }
      },
    },

    earth: {
      lowRes: 1,
      init(s) {
        const p = s.p = palette(s, { top: "#010208", low: "#04081a", air: "#4aa0ff", sea: "#071430", land: "#0f1c26", cloud: "#5f78a8", city: "#ffc46a" }, { top: "#dcecfa", low: "#a8d0f4", air: "#ffffff", sea: "#2f7fc4", land: "#7fae6a", cloud: "#ffffff", city: "#ffffff" }, 0.04);
        const { w, h } = s, R = (s.R = Math.max(w * 0.95, h * 1.2)); s.cx = w * 0.5; s.cy = h * 0.52 + R;
        s.sky = still(s, (c) => { vertical(c, 0, 0, w, h, [[0, p.top], [1, p.low]]); if (s.dark) dots(c, s, 420, h * 0.7); });
        // the globe as a disc that turns slowly around its middle; only its top is ever in view
        const D = 640, f = noise(), g = noise(), sea = rgbOf(p.sea), land = rgbOf(p.land), sand = rgbOf(mix(p.land, s.dark ? "#1c2630" : "#d8c48a", 0.7)), cloud = rgbOf(p.cloud), city = rgbOf(p.city), k = 13;
        s.disc = pixels(D, D, (x, y, o) => {
          const X = x / D, Y = y / D, r = Math.hypot(X - 0.5, Y - 0.5) * 2;
          if (r > 1 || r < 0.42) { o[3] = 0; return; }
          const e = f(X * k, Y * k, 5), dry = f(X * k + 40, Y * k, 3), L = smooth(0.52, 0.545, e), cl = smooth(0.52, 0.78, g(X * k * 1.3 + f(X * 20, Y * 20, 2) * 1.5, Y * k * 1.3, 5));
          for (let i = 0; i < 3; i++) { const ground = land[i] + (sand[i] - land[i]) * smooth(0.45, 0.65, dry); o[i] = sea[i] + (ground - sea[i]) * L; }
          if (s.dark && L > 0.6) { const town = smooth(0.56, 0.72, f(X * 60, Y * 60, 2)); if (Math.random() < town * 0.6) { const a = rand(0.25, 1); for (let i = 0; i < 3; i++) o[i] += (city[i] - o[i]) * a; } }
          const ca = cl * (s.dark ? 0.42 : 0.92); for (let i = 0; i < 3; i++) o[i] += (cloud[i] - o[i]) * ca;
          o[3] = 255;
        });
        s.shade = still(s, (c) => { // darker toward the bottom, brighter air along the edge
          const a = c.createRadialGradient(s.cx, s.cy, R * 0.86, s.cx, s.cy, R);
          a.addColorStop(0, rgba(p.air, 0)); a.addColorStop(0.8, rgba(p.air, s.dark ? 0.1 : 0.2)); a.addColorStop(1, rgba(p.air, s.dark ? 0.55 : 0.75));
          c.fillStyle = a; c.beginPath(); c.arc(s.cx, s.cy, R, 0, TAU); c.fill();
          const b = c.createRadialGradient(s.cx, s.cy, R, s.cx, s.cy, R * 1.075);
          b.addColorStop(0, rgba(p.air, s.dark ? 0.8 : 0.9)); b.addColorStop(0.12, rgba(p.air, s.dark ? 0.36 : 0.6)); b.addColorStop(1, rgba(p.air, 0));
          c.fillStyle = b; c.beginPath(); c.arc(s.cx, s.cy, R * 1.075, 0, TAU); c.arc(s.cx, s.cy, R, 0, TAU, true); c.fill();
        });
        s.stars = s.dark ? makeStars(s, 60, 0.45) : [];
      },
      draw(ctx, s, t) {
        const { w, h, p, R, cx, cy, px } = s;
        ctx.drawImage(s.sky, 0, 0); drawStars(ctx, s, t, s.stars);
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(-t * 0.006); ctx.drawImage(s.disc, -R, -R, R * 2, R * 2); ctx.restore();
        ctx.drawImage(s.shade, 0, 0);
        // a space station going by
        const u = ((t * 0.008 + 0.2) % 1.2) - 0.1, x = u * w, y = h * (0.3 - 0.09 * Math.sin(clamp(u) * Math.PI)), z = 11 * px;
        ctx.save(); ctx.translate(x, y); ctx.rotate(-0.12 + u * 0.24); ctx.fillStyle = s.dark ? "#c8d2e4" : "#5a6a80"; ctx.fillRect(-z * 0.5, -z * 0.14, z, z * 0.28); ctx.fillRect(-z * 1.9, -z * 0.03, z * 3.8, z * 0.07);
        ctx.fillStyle = s.dark ? "#4a6ab0" : "#3a5a9a"; for (const d of [-1.9, -1.35, 0.95, 1.5]) for (const v of [-0.62, 0.1]) ctx.fillRect(d * z, v * z, z * 0.4, z * 0.52); ctx.restore();
        if (s.dark) glow(ctx, x, y, 12 * px, "#ffffff", 0.35 * Math.max(0, Math.sin(t * 2)) ** 6);
      },
    },

    nebula: {
      lowRes: 1,
      init(s) {
        const { w, h } = s, W = 300, H = Math.max(2, Math.round(W * h / w)), dark = s.dark;
        const base = rgbOf(dark ? "#05040f" : "#f4f1fa"), cs = [s.colors[0], s.colors[1], s.colors[2], s.colors[4]].map((c) => rgbOf(mix(c, dark ? "#8a5ae0" : "#ffd8ec", 0.28)));
        const layer = (first) => { // the end of each strip fades into its start, so it can go round and round
          const f = noise(), g = noise(), one = [0, 0, 0, 0], two = [0, 0, 0, 0];
          const color = (x, y, o) => {
            const X = x / W * 4.2 + 9, Y = y / W * 4.2 + 9, q = f(X, Y, 4), r = f(X * 1.5 + q * 2.4, Y * 1.5 - q * 2.1, 5), dust = g(X * 2 + r * 1.6, Y * 2, 5);
            const d = smooth(0.38, 0.76, r) * (0.45 + 0.55 * Math.sin((y / H) * Math.PI)) * (1 - smooth(0.52, 0.72, dust) * 0.8), k = clamp(q * 2.6 - 0.8) * 2.999, i = Math.floor(k), m = k - i, A = cs[i % 4], B = cs[(i + 1) % 4], hot = d ** 3 * (dark ? 95 : 0);
            for (let j = 0; j < 3; j++) { const c = A[j] + (B[j] - A[j]) * m; o[j] = first ? base[j] + (c - base[j]) * d * (dark ? 0.85 : 0.8) + hot : c + hot; }
            o[3] = first ? 255 : 255 * d * 0.5;
          };
          return pixels(W, H, (x, y, o) => {
            const k = smooth(W * 0.7, W, x); if (!k) return color(x, y, o);
            color(x, y, one); color(x - W, y, two); for (let j = 0; j < 4; j++) o[j] = one[j] + (two[j] - one[j]) * k;
          });
        };
        s.far = layer(true); s.near = layer(false);
        s.dust = still(s, (c) => { if (dark) dots(c, s, 520, h); });
        s.stars = dark ? makeStars(s, 90, 1) : [];
        s.bright = Array.from({ length: 9 }, () => ({ x: rand(0, w), y: rand(0, h), r: rand(5, 13) * s.px, ph: rand(0, TAU) }));
      },
      draw(ctx, s, t) {
        const { w, h } = s;
        const band = (img, v, scale) => { const W = w * scale, H = h * scale, x = -((t * v * s.px) % W); for (let X = x; X < w; X += W) ctx.drawImage(img, X, (h - H) / 2, W + 1, H); };
        band(s.far, 3, 1.02); ctx.drawImage(s.dust, 0, 0); drawStars(ctx, s, t, s.stars); band(s.near, 8, 1.35);
        for (const b of s.bright) { // stars with a cross of light
          const a = (s.dark ? 0.85 : 0.9) * (0.65 + 0.35 * Math.sin(t * 0.8 + b.ph)); glow(ctx, b.x, b.y, b.r * 1.5, "#ffffff", a * 0.6); ctx.fillStyle = `rgba(255,255,255,${a})`;
          for (const [dx, dy] of [[1, 0], [0, 1]]) { ctx.beginPath(); ctx.moveTo(b.x - dx * b.r * 1.7, b.y - dy * b.r * 1.7); ctx.lineTo(b.x + dy * b.r * 0.09, b.y + dx * b.r * 0.09); ctx.lineTo(b.x + dx * b.r * 1.7, b.y + dy * b.r * 1.7); ctx.lineTo(b.x - dy * b.r * 0.09, b.y - dx * b.r * 0.09); ctx.fill(); }
        }
      },
    },

    canal: {
      lowRes: 1,
      init(s) {
        const p = s.p = palette(s, { top: "#080d22", mid: "#1c2850", low: "#4a4a78", trim: "#8a8ea8", glass: "#141a30", sea: "#0a1226", stone: "#23263c", rail: "#0b0e1c", lamp: "#ffcf87" }, { top: "#8cc4ee", mid: "#c4e0f4", low: "#fbeedd", trim: "#fdfaf2", glass: "#6d8fa8", sea: "#5f94a8", stone: "#a89a8a", rail: "#4a4a50", lamp: "#fff4cc" }, 0.04);
        p.walls = s.dark ? ["#3a2430", "#2c2a44", "#45303a", "#253048", "#40364a", "#352634"] : ["#b85c4a", "#d99a6a", "#7a9a9c", "#e8cf9a", "#a84a44", "#8aa88a", "#d8a8a0", "#6f7f9a"];
        p.doors = s.dark ? ["#1a2a4a", "#3a1a24", "#1a3a34"] : ["#1f5a4a", "#8a2a2a", "#23406a"]; p.lamps = ["#ffd48a", "#ffc06a", "#ffe6b4"]; p.lit = s.dark ? 0.62 : 0;
        const { w, h, px } = s, hz = (s.hz = Math.round(h * 0.66)); s.win = [];
        s.top = offscreen(w, hz, (c) => {
          vertical(c, 0, 0, w, hz, [[0, p.top], [0.6, p.mid], [1, p.low]]);
          if (s.dark) { dots(c, s, 130, hz * 0.5); glow(c, w * 0.8, h * 0.13, h * 0.2, "#f4ecd8", 0.3); disc(c, w * 0.8, h * 0.13, h * 0.03, "#f4ecd8"); }
          else for (let i = 0; i < 6; i++) { const x = rand(0, w), y = hz * rand(0.08, 0.32), r = w * rand(0.05, 0.1); glow(c, x, y, r, "#ffffff", 0.8, 0.26); glow(c, x + r * 0.6, y + r * 0.04, r * 0.7, "#ffffff", 0.7, 0.28); }
          canalRow(c, w, hz - h * 0.035, h * 0.52, p, px, s.win);
          c.fillStyle = p.stone; c.fillRect(0, hz - h * 0.036, w, h * 0.036); c.fillStyle = "rgba(0,0,0,.18)"; for (let x = 0; x < w; x += 26 * px) { c.fillRect(x, hz - h * 0.036, px, h * 0.018); c.fillRect(x + 13 * px, hz - h * 0.018, px, h * 0.018); }
        });
        s.posts = Array.from({ length: Math.ceil(w / (230 * px)) }, (_, i) => (i + 0.5) * 230 * px);
        s.view = offscreen(w, hz, () => {}); s.boat = { x: w * 0.2 };
        s.ripples = Array.from({ length: 34 }, () => ({ x: rand(0, 1), z: rand(0.03, 1), l: rand(20, 80), ph: rand(0, TAU) }));
      },
      draw(ctx, s, t, dt) {
        const { w, h, p, hz, px } = s, v = s.view.getContext("2d");
        v.drawImage(s.top, 0, 0);
        for (const q of s.win) { q.next -= dt; if (q.next < 0) { q.on = !q.on; q.next = rand(12, 70); } if (!q.on) continue; v.globalAlpha = 0.9; v.fillStyle = q.c; v.fillRect(q.x, q.y, q.w, q.h); v.fillStyle = p.trim; v.globalAlpha = 1; v.fillRect(q.x + q.w / 2 - 0.6 * px, q.y, 1.2 * px, q.h); v.fillRect(q.x, q.y + q.h * 0.42, q.w, 1.2 * px); }
        for (const x of s.posts) { // street lamps along the quay
          const y = hz - h * 0.036, H = h * 0.085; v.fillStyle = p.rail; v.fillRect(x - 1.2 * px, y - H, 2.4 * px, H); v.fillRect(x - 5 * px, y - H, 10 * px, 2 * px);
          if (s.dark) glow(v, x, y - H - 5 * px, h * 0.07, p.lamp, 0.5); v.fillStyle = s.dark ? p.lamp : "#f4f1e4"; v.beginPath(); v.roundRect(x - 3.4 * px, y - H - 9 * px, 6.8 * px, 9 * px, 2 * px); v.fill();
        }
        ctx.drawImage(s.view, 0, 0);
        ctx.fillStyle = p.sea; ctx.fillRect(0, hz, w, h - hz);
        ctx.globalAlpha = s.dark ? 0.62 : 0.55; mirror(ctx, s.view, hz, h - hz, t, px, 0.9); ctx.globalAlpha = 1;
        vertical(ctx, 0, hz, w, h - hz, [[0, rgba(p.sea, 0.1)], [1, rgba(p.sea, 0.72)]]);
        ctx.lineCap = "round"; ctx.lineWidth = 1.4 * px;
        for (const r of s.ripples) { const a = Math.max(0, Math.sin(t * 0.8 + r.ph)); ctx.strokeStyle = rgba(s.dark ? "#a8b8e0" : "#ffffff", a * (s.dark ? 0.16 : 0.5)); const x = ((r.x + t * 0.003) % 1) * w, y = hz + (h - hz) * r.z; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + r.l * (0.4 + r.z) * px, y); ctx.stroke(); }
        // a canal boat passing
        const b = s.boat, L = h * 0.24, y = hz + (h - hz) * 0.36 + Math.sin(t * 0.9) * 1.2 * px; b.x += 9 * dt * px; if (b.x > w + L) b.x = -L;
        ctx.fillStyle = "rgba(0,0,0,.25)"; ctx.beginPath(); ctx.ellipse(b.x, y + L * 0.03, L * 0.56, L * 0.035, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = s.dark ? "#10182c" : "#24406a"; ctx.beginPath(); ctx.moveTo(b.x - L * 0.5, y - L * 0.13); ctx.lineTo(b.x + L * 0.56, y - L * 0.13); ctx.quadraticCurveTo(b.x + L * 0.5, y + L * 0.03, b.x + L * 0.4, y + L * 0.03); ctx.lineTo(b.x - L * 0.45, y + L * 0.03); ctx.closePath(); ctx.fill();
        ctx.fillStyle = s.dark ? "#2a3048" : "#f6f1e4"; ctx.beginPath(); ctx.roundRect(b.x - L * 0.36, y - L * 0.27, L * 0.66, L * 0.14, 3 * px); ctx.fill();
        for (let i = 0; i < 6; i++) { ctx.fillStyle = s.dark ? p.lamp : "#6d8fa8"; ctx.fillRect(b.x - L * 0.32 + i * L * 0.103, y - L * 0.235, L * 0.075, L * 0.07); }
        if (s.dark) glow(ctx, b.x, y + L * 0.02, L * 0.5, p.lamp, 0.22, 0.25);
      },
    },

    ferris: {
      lowRes: 1,
      init(s) {
        const p = s.p = palette(s, { top: "#0a0820", mid: "#2c1850", low: "#a0466a", ground: "#0c0818", far: "#22153a", steel: "#b9b4dc", tent: "#3a1c40", sea: "#120c26" }, { top: "#86c6f2", mid: "#d6ecf8", low: "#ffe8dc", ground: "#7d9a6a", far: "#b4cbd6", steel: "#8792aa", tent: "#f4f0ea", sea: "#8ac0d8" }, 0.05);
        const { w, h, px } = s, gy = (s.gy = h * 0.88); s.lights = [...s.colors.slice(0, 5), "#ffd86a"];
        s.wheel = { x: w * 0.64, y: h * 0.46, r: h * 0.33 };
        const tent = (c, x, W, H, a, b) => { // striped tents
          const top = gy - H; for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? a : b; c.beginPath(); c.moveTo(x, top); c.lineTo(x - W / 2 + W * i / 8, gy - H * 0.52); c.lineTo(x - W / 2 + W * (i + 1) / 8, gy - H * 0.52); c.fill(); c.fillRect(x - W * 0.44 + W * 0.88 * i / 8, gy - H * 0.52, W * 0.88 / 8 + 1, H * 0.52); }
          c.fillStyle = b; for (let i = 0; i < 8; i++) { c.beginPath(); c.arc(x - W / 2 + W * (i + 0.5) / 8, gy - H * 0.52, W / 16, 0, Math.PI); c.fill(); } c.fillStyle = a; c.fillRect(x - px, top - H * 0.18, 2 * px, H * 0.18); c.beginPath(); c.moveTo(x, top - H * 0.18); c.lineTo(x + H * 0.16, top - H * 0.12); c.lineTo(x, top - H * 0.06); c.fill();
        };
        s.bulbs = [];
        s.back = still(s, (c) => {
          vertical(c, 0, 0, w, h, [[0, p.top], [0.55, p.mid], [0.92, p.low], [1, p.low]]);
          if (s.dark) dots(c, s, 180, h * 0.5); else for (let i = 0; i < 6; i++) { const x = rand(0, w), y = h * rand(0.08, 0.4), r = w * rand(0.05, 0.11); glow(c, x, y, r, "#ffffff", 0.85, 0.27); glow(c, x - r * 0.5, y + r * 0.04, r * 0.7, "#ffffff", 0.75, 0.3); }
          c.drawImage(ridge(w, Math.round(h * 0.14), p.far, 6, 1.2), 0, gy - h * 0.12);
          c.fillStyle = p.ground; c.fillRect(0, gy, w, h - gy);
          const W = s.wheel; c.strokeStyle = mix(p.steel, p.low, 0.25); c.lineWidth = 7 * px; c.lineCap = "round"; for (const d of [-1, 1]) { c.beginPath(); c.moveTo(W.x, W.y); c.lineTo(W.x + d * W.r * 0.5, gy); c.stroke(); }
          const red = s.dark ? "#8a2a48" : "#e8505a", white = p.tent, teal = s.dark ? "#1f4a6a" : "#3aa0b8", gold = s.dark ? "#8a6420" : "#f2b83a";
          tent(c, w * 0.12, h * 0.34, h * 0.24, red, white); tent(c, w * 0.3, h * 0.24, h * 0.17, teal, white); tent(c, w * 0.92, h * 0.3, h * 0.2, gold, white);
          for (const [a, b, ya] of [[0.12, 0.3, 0.66], [0.3, 0.52, 0.72], [0.8, 0.92, 0.7]]) { // strings of bulbs
            c.strokeStyle = rgba(s.dark ? "#000000" : "#50545c", 0.6); c.lineWidth = px; c.beginPath();
            for (let i = 0; i <= 22; i++) { const u = i / 22, x = w * (a + (b - a) * u), y = h * (ya + 0.05 * Math.sin(u * Math.PI)); c.lineTo(x, y); if (i % 2) s.bulbs.push([x, y + 3 * px, i]); } c.stroke();
          }
        });
        s.balloons = Array.from({ length: 5 }, (_, i) => ({ x: rand(0.05, 0.5) * w, y: rand(0, h), v: rand(9, 16), ph: rand(0, TAU), c: s.lights[i % s.lights.length] }));
      },
      draw(ctx, s, t, dt) {
        const { w, h, p, px, wheel: W, lights } = s, a0 = t * 0.09, N = 16;
        ctx.drawImage(s.back, 0, 0);
        for (const b of s.balloons) { b.y -= b.v * dt * px; if (b.y < -40 * px) { b.y = s.gy; b.x = rand(0.05, 0.5) * w; } const x = b.x + Math.sin(t * 0.6 + b.ph) * 10 * px, r = 7 * px; ctx.strokeStyle = rgba(s.fg, 0.35); ctx.lineWidth = 0.8 * px; ctx.beginPath(); ctx.moveTo(x, b.y + r); ctx.quadraticCurveTo(x + 4 * px, b.y + r * 2.6, x, b.y + r * 4); ctx.stroke(); ctx.fillStyle = b.c; ctx.beginPath(); ctx.ellipse(x, b.y, r, r * 1.2, 0, 0, TAU); ctx.fill(); }
        if (s.dark) glow(ctx, W.x, W.y, W.r * 1.5, lights[1], 0.2);
        ctx.strokeStyle = rgba(p.steel, 0.85); ctx.lineWidth = 1.2 * px; ctx.beginPath();
        for (let i = 0; i < N; i++) { const a = a0 + i / N * TAU; ctx.moveTo(W.x, W.y); ctx.lineTo(W.x + Math.cos(a) * W.r, W.y + Math.sin(a) * W.r); } ctx.stroke();
        for (const [k, lw] of [[1, 4], [0.9, 2], [0.45, 1.4]]) { ctx.lineWidth = lw * px; ctx.beginPath(); ctx.arc(W.x, W.y, W.r * k, 0, TAU); ctx.stroke(); }
        // lamps along the spokes chase outward
        for (let i = 0; i < N; i++) for (let j = 1; j <= 7; j++) {
          const a = a0 + i / N * TAU, r = W.r * j / 7.6, on = Math.max(0, Math.sin(t * 2.6 - j * 0.9 + (i % 2) * 1.5)), x = W.x + Math.cos(a) * r, y = W.y + Math.sin(a) * r, col = lights[(i + Math.floor(t / 7)) % lights.length];
          if (s.dark && on > 0.3) glow(ctx, x, y, 7 * px, col, on * 0.5); disc(ctx, x, y, (1.1 + on * 0.8) * px, rgba(s.dark ? mix(col, "#ffffff", 0.4) : col, 0.35 + on * 0.65));
        }
        for (let i = 0; i < N; i++) { // cabins hang straight down
          const a = a0 + i / N * TAU, x = W.x + Math.cos(a) * W.r, y = W.y + Math.sin(a) * W.r, z = W.r * 0.085, sw = Math.sin(t * 1.1 + i) * 0.05, col = lights[i % lights.length];
          ctx.save(); ctx.translate(x, y); ctx.rotate(sw); ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, z * 0.72, z * 0.72, Math.PI, TAU); ctx.fill(); ctx.fillStyle = s.dark ? "#ffe9b8" : "#e8f4fa"; ctx.fillRect(-z * 0.62, z * 0.72, z * 1.24, z * 0.42); ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(-z * 0.72, z * 1.1, z * 1.44, z * 0.6, [0, 0, z * 0.3, z * 0.3]); ctx.fill(); ctx.restore();
        }
        disc(ctx, W.x, W.y, W.r * 0.07, p.steel); disc(ctx, W.x, W.y, W.r * 0.04, lights[0]);
        for (const [x, y, i] of s.bulbs) { const b = 0.5 + 0.5 * Math.sin(t * 2 + i), c = lights[i % lights.length]; if (s.dark) glow(ctx, x, y, 9 * px, c, 0.25 + 0.4 * b); disc(ctx, x, y, 2 * px, s.dark ? mix(c, "#ffffff", 0.35 + 0.3 * b) : c); }
      },
    },

    fogbridge: {
      lowRes: 1,
      init(s) {
        const p = s.p = palette(s, { top: "#0a1026", mid: "#2a3560", low: "#a0708a", sun: "#ffd2b0", steel: "#8c3a34", steel2: "#5a2630", fog: "#7484ae", hill: "#1c2440", lamp: "#ffd8a0" }, { top: "#7ab4e4", mid: "#c4dff2", low: "#ffecd8", sun: "#fffdf2", steel: "#d2482e", steel2: "#a83a28", fog: "#ffffff", hill: "#7f98ac", lamp: "#fff8e0" }, 0.04);
        const { w, h, px } = s, deck = (s.deck = h * 0.6), T = (s.T = [w * 0.3, w * 0.78]), top = h * 0.16, sag = (x) => { // the main cable: from tower to tower, and down to the sides
          const [a, b] = T, span = b - a; let u = x < a ? (x - (a - span)) / span : x > b ? (x - b) / span : (x - a) / span; return deck - h * 0.02 - (deck - top - h * 0.04) * (2 * u - 1) ** 2;
        };
        s.sag = sag;
        s.back = still(s, (c) => {
          vertical(c, 0, 0, w, h, [[0, p.top], [0.45, p.mid], [0.75, p.low], [1, p.low]]);
          if (s.dark) dots(c, s, 170, h * 0.4);
          glow(c, w * 0.52, h * 0.56, h * 0.6, p.sun, s.dark ? 0.4 : 0.6); disc(c, w * 0.52, h * 0.5, h * 0.04, p.sun);
          c.drawImage(ridge(w, Math.round(h * 0.26), mix(p.hill, p.low, 0.45), 5, 1.4), 0, h * 0.5); c.drawImage(ridge(w, Math.round(h * 0.24), mix(p.hill, p.low, 0.15), 4, 1.5), 0, h * 0.62); c.fillStyle = mix(p.hill, p.low, 0.15); c.fillRect(0, h * 0.86 - 2, w, h * 0.14 + 2);
        });
        s.bridge = still(s, (c) => {
          c.strokeStyle = p.steel; c.lineWidth = Math.max(1, 0.9 * px); c.globalAlpha = 0.75; c.beginPath(); for (let x = 0; x < w; x += 13 * px) { c.moveTo(x, sag(x)); c.lineTo(x, deck); } c.stroke(); c.globalAlpha = 1;
          c.lineWidth = 4 * px; c.beginPath(); for (let x = 0; x <= w; x += 4) c.lineTo(x, sag(x)); c.stroke();
          c.fillStyle = p.steel2; c.fillRect(0, deck, w, h * 0.022); c.fillStyle = p.steel; c.fillRect(0, deck - 2 * px, w, 5 * px);
          c.strokeStyle = p.steel2; c.lineWidth = 1.6 * px; c.beginPath(); for (let x = 0; x < w; x += 26 * px) { c.moveTo(x, deck + h * 0.022); c.lineTo(x + 13 * px, deck + h * 0.042); c.lineTo(x + 26 * px, deck + h * 0.022); } c.moveTo(0, deck + h * 0.042); c.lineTo(w, deck + h * 0.042); c.stroke();
          for (const X of T) { const W = h * 0.022; for (const d of [-1, 1]) { const g = c.createLinearGradient(X + d * h * 0.028 - W / 2, 0, X + d * h * 0.028 + W / 2, 0); g.addColorStop(0, p.steel); g.addColorStop(1, p.steel2); c.fillStyle = g; c.fillRect(X + d * h * 0.028 - W / 2, top, W, h - top); } c.fillStyle = p.steel; for (const y of [0.17, 0.27, 0.37, 0.48, 0.66, 0.8]) c.fillRect(X - h * 0.028, h * y, h * 0.056, h * 0.026); }
        });
        s.fog = [[0.5, 0.5, 9], [0.62, 0.75, -6], [0.74, 1, 14]].map(([y, a, v]) => ({ y: h * y, v, img: fogStrip(w, Math.ceil(h * (1 - y)) + 2, mix(p.fog, p.low, s.dark ? 0.12 : 0), a * (s.dark ? 0.85 : 0.95)) }));
        s.cars = Array.from({ length: 24 }, (_, i) => ({ x: rand(0, w), d: i % 2 ? 1 : -1, v: rand(26, 44) }));
        s.birds = Array.from({ length: 6 }, () => ({ x: rand(0, w), y: h * rand(0.15, 0.42), v: rand(12, 22), r: rand(4, 7) * px, ph: rand(0, TAU) }));
      },
      draw(ctx, s, t, dt) {
        const { w, h, p, px, deck, T } = s;
        ctx.drawImage(s.back, 0, 0);
        for (const b of s.birds) { b.x += b.v * dt * px; if (b.x > w + 20 * px) b.x = -20 * px; fly(ctx, b.x, b.y + Math.sin(t * 0.7 + b.ph) * 6 * px, b.r, t * 6 + b.ph, s.dark ? "#1a1c30" : "#4a5a70"); }
        tile(ctx, s.fog[0].img, t * s.fog[0].v * px, s.fog[0].y);
        ctx.drawImage(s.bridge, 0, 0);
        for (const c of s.cars) { c.x += c.d * c.v * dt * px; if (c.x > w + 20) c.x = -20; if (c.x < -20) c.x = w + 20; const y = deck - 5 * px, col = c.d > 0 ? "#fff2cc" : "#ff5a4a"; if (s.dark) glow(ctx, c.x, y, 11 * px, col, 0.6); ctx.fillStyle = s.dark ? col : "#3c4654"; ctx.fillRect(c.x - 4 * px, y - 1.5 * px, 8 * px, 3 * px); }
        for (const X of T) { const a = s.dark ? 0.35 + 0.65 * Math.max(0, Math.sin(t * 1.4 + X)) : 0.4; glow(ctx, X, h * 0.15, 15 * px, "#ff4a3a", a); disc(ctx, X, h * 0.153, 2.4 * px, "#ff6a5a"); }
        for (const f of s.fog.slice(1)) tile(ctx, f.img, t * f.v * px + w * 3, f.y);
      },
    },

    /* ================= patterns ================= */
    ridgelines: {
      init(s) { s.n = noise(); s.rows = 34; },
      draw(ctx, s, t) {
        const { w, h, px, n } = s, step = Math.max(4, 8 * px);
        ctx.clearRect(0, 0, w, h); ctx.lineJoin = "round";
        for (let r = 0; r < s.rows; r++) {
          const k = r / (s.rows - 1), y = h * (0.2 + 0.72 * k), path = new Path2D(); let first = true;
          for (let x = 0; x <= w + step; x += step) {
            const u = x / w, env = Math.exp(-(((u - 0.5) / 0.2) ** 2)), v = n(u * 13 + r * 3.7, t * 0.16 + r * 0.31, 3), Y = y - (env * Math.max(0, v - 0.22) ** 1.3 * h * 0.34 + (v - 0.5) * 3 * px);
            if (first) path.moveTo(x, Y); else path.lineTo(x, Y); first = false;
          }
          const below = new Path2D(path); below.lineTo(w + step, y + h * 0.3); below.lineTo(0, y + h * 0.3); below.closePath();
          ctx.globalCompositeOperation = "destination-out"; ctx.fillStyle = "#000"; ctx.fill(below); ctx.globalCompositeOperation = "source-over"; // hide what is behind this ridge
          ctx.strokeStyle = rgba(mix(s.colors[0], s.colors[1], k), 0.45 + 0.5 * k); ctx.lineWidth = 1.6 * px; ctx.stroke(path);
        }
      },
    },

    cubes: {
      lowRes: 0.75,
      init(s) {
        const S = (s.S = 44 * s.px), [a, b] = s.colors, top = mix(a, "#ffffff", s.dark ? 0.05 : 0.6), H = (s.H = S * 1.8); s.shades = 10; s.own = Array.from({ length: 997 }, () => rand(-1, 1));
        // one block for each brightness, painted once
        s.block = Array.from({ length: s.shades }, (_, i) => offscreen(Math.ceil(S * 1.74) + 2, Math.ceil(S + H) + 2, (c) => {
          const k = i / (s.shades - 1), X = S * 0.866, col = mix(mix(s.dark ? "#10131c" : "#dfe4ee", top, 0.12 + 0.7 * k), b, 0.3 * k), face = (pts, f) => { c.fillStyle = f; c.beginPath(); pts.forEach(([x, y]) => c.lineTo(x + 1, y + 1)); c.closePath(); c.fill(); };
          face([[X, 0], [X * 2, S / 2], [X, S], [0, S / 2]], col); face([[0, S / 2], [X, S], [X, S + H], [0, S / 2 + H]], mix(col, "#000000", s.dark ? 0.45 : 0.16)); face([[X * 2, S / 2], [X, S], [X, S + H], [X * 2, S / 2 + H]], mix(col, "#000000", s.dark ? 0.68 : 0.32));
        }));
      },
      draw(ctx, s, t) {
        const { w, h, S, block } = s, X = S * 0.866, cols = Math.ceil(w / (X * 2)) + 1, rows = Math.ceil(h / (S / 2)) + 5;
        for (let j = -2; j < rows; j++) for (let i = -1; i <= cols; i++) {
          const x = i * X * 2 + (j & 1 ? X : 0), y = j * S / 2, u = x / S, v = y / S, q = s.own[(((i + 7) * 31 + (j + 7) * 57) % 997 + 997) % 997], z = Math.sin(u * 0.3 + v * 0.22 - t * 0.6 + q * 1.5) * 0.55 + Math.sin(u * 0.13 - v * 0.36 + t * 0.35 + q * 2) * 0.45, k = (z + 1) / 2;
          ctx.drawImage(block[Math.min(s.shades - 1, Math.floor(k * s.shades))], x - X - 1, y - S / 2 - (k - 0.3) * S * 1.5 - 1);
        }
      },
    },

    halftone: {
      draw(ctx, s, t) {
        const { w, h, px } = s, G = 17 * px, c = Math.cos(0.4), q = Math.sin(0.4), R = Math.hypot(w, h) / 2 + G, LV = 24, paths = Array.from({ length: LV }, () => new Path2D());
        ctx.clearRect(0, 0, w, h);
        for (let a = -R; a < R; a += G) for (let b = -R; b < R; b += G) {
          const x = w / 2 + a * c - b * q, y = h / 2 + a * q + b * c; if (x < -G || x > w + G || y < -G || y > h + G) continue;
          const u = x / h, v = y / h, k = clamp(0.5 + 0.28 * Math.sin(u * 3.1 + t * 0.35) + 0.26 * Math.sin(v * 4.3 - t * 0.27 + u * 1.6) + 0.22 * Math.sin((u - v) * 5 + t * 0.2)), r = G * 0.56 * k ** 1.2;
          if (r < 0.5) continue; const p = paths[Math.min(LV - 1, Math.floor(clamp(0.5 + 0.5 * Math.sin(u * 1.7 - v * 1.1 + t * 0.15)) * LV))]; p.moveTo(x + r, y); p.arc(x, y, r, 0, TAU);
        }
        paths.forEach((p, i) => { ctx.fillStyle = rgba(mix(s.colors[0], s.colors[1], i / (LV - 1)), s.dark ? 0.72 : 0.6); ctx.fill(p); });
      },
    },

    spirograph: {
      init(s) { s.k = -1; },
      draw(ctx, s, t) {
        const { w, h, px } = s, LEN = 26, T = t + 10, k = Math.floor(T / LEN), u = (T / LEN) % 1; // the first one is already under way
        if (s.k !== k) { // a new figure: how many teeth the ring and the wheel have, and where the pen sits
          s.k = k; const [R, r] = pick([[96, 60], [105, 64], [96, 42], [150, 84], [144, 63], [105, 45], [120, 65], [96, 75]]), gcd = (a, b) => (b ? gcd(b, a % b) : a);
          Object.assign(s, { R, r, turns: r / gcd(R, r), pens: [0.95, 0.72, 0.48].map((d) => d * r), cols: [0, 1, 2].map((i) => s.colors[(i + k) % 5]) });
        }
        ctx.clearRect(0, 0, w, h); ctx.lineJoin = "round";
        const scale = Math.min(w, h) * 0.46 / (s.R - s.r + s.pens[0]), end = s.turns * TAU * smooth(0, 0.72, u), fade = 1 - smooth(0.9, 1, u), cx = w / 2, cy = h / 2, q = (s.R - s.r) / s.r, turn = t * 0.02;
        s.pens.forEach((d, i) => {
          const at = (a) => { const x = (s.R - s.r) * Math.cos(a) + d * Math.cos(q * a), y = (s.R - s.r) * Math.sin(a) - d * Math.sin(q * a); return [cx + (x * Math.cos(turn) - y * Math.sin(turn)) * scale, cy + (x * Math.sin(turn) + y * Math.cos(turn)) * scale]; };
          ctx.beginPath(); for (let a = 0; a < end; a += 0.045) ctx.lineTo(...at(a)); ctx.lineTo(...at(end));
          ctx.strokeStyle = rgba(s.cols[i], 0.12 * fade); ctx.lineWidth = 6 * px; ctx.stroke(); ctx.strokeStyle = rgba(s.cols[i], 0.8 * fade); ctx.lineWidth = 1.4 * px; ctx.stroke();
          if (u < 0.72) { const [x, y] = at(end); glow(ctx, x, y, 14 * px, s.cols[i], 0.8); disc(ctx, x, y, 2.6 * px, s.dark ? "#ffffff" : s.cols[i]); }
        });
      },
    },

    cells: {
      lowRes: 0.24,
      init(s) {
        const n = Math.round(clamp((s.w * s.h) / 960, 18, 70)); s.seeds = Array.from({ length: n }, () => ({ x: rand(0, s.w), y: rand(0, s.h), a: rand(0, TAU), v: rand(0.8, 2), ph: rand(0, TAU), c: rgbOf(s.colors[Math.floor(rand(0, 5))]) }));
        s.img = new ImageData(s.w, s.h); s.G = 24;
      },
      draw(ctx, s, t, dt) {
        const { w, h, seeds, img, G } = s, d = img.data, dark = s.dark, cw = Math.ceil(w / G), ch = Math.ceil(h / G);
        for (const q of seeds) { q.a += Math.sin(t * 0.3 + q.ph) * 0.3 * dt; q.x += Math.cos(q.a) * q.v * dt; q.y += Math.sin(q.a) * q.v * dt; if (q.x < -12) q.x = w + 12; if (q.x > w + 12) q.x = -12; if (q.y < -12) q.y = h + 12; if (q.y > h + 12) q.y = -12; q.l = 0.5 + 0.5 * Math.sin(t * 0.5 + q.ph); }
        for (let by = 0; by < ch; by++) for (let bx = 0; bx < cw; bx++) {
          // only seeds that can be nearest or second nearest somewhere in this block
          const mx = (bx + 0.5) * G, my = (by + 0.5) * G, half = G * 0.7072, near = seeds.map((q) => [Math.hypot(q.x - mx, q.y - my), q]).sort((a, b) => a[0] - b[0]), lim = near[1][0] + 2 * half + 2, list = []; for (const [r, q] of near) { if (r > lim) break; list.push(q); }
          for (let y = by * G; y < Math.min(h, (by + 1) * G); y++) for (let x = bx * G; x < Math.min(w, (bx + 1) * G); x++) {
            let a = 1e9, b = 1e9, q = null, z = null; for (const k of list) { const e = (k.x - x) ** 2 + (k.y - y) ** 2; if (e < a) { b = a; z = q; a = e; q = k; } else if (e < b) { b = e; z = k; } }
            const edge = z ? (b - a) / (2 * Math.hypot(q.x - z.x, q.y - z.y)) : 9, line = clamp(1.35 - edge), core = Math.max(0, 1 - Math.sqrt(a) / 12), i = (y * w + x) * 4;
            d[i] = q.c[0]; d[i + 1] = q.c[1]; d[i + 2] = q.c[2]; d[i + 3] = 255 * clamp((dark ? 0.07 : 0.1) + 0.15 * q.l * core + clamp(edge / 7) * 0.1 * q.l + line * 0.7);
          }
        }
        ctx.putImageData(img, 0, 0);
      },
    },

    turing: {
      lowRes: 0.135,
      init(s) {
        const { w, h } = s, n = w * h; s.a = new Float32Array(n).fill(1); s.b = new Float32Array(n); s.a2 = new Float32Array(n); s.b2 = new Float32Array(n); s.img = new ImageData(w, h);
        for (let k = 0; k < n / 130; k++) this.drop(s, rand(0, w), rand(0, h), 3);
        s.next = 6; s.f = 0.037; s.kill = 0.06; this.step(s, 600);
      },
      drop(s, x, y, r) { const { w, h } = s; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r) { const q = ((Math.floor(y) + j + h) % h) * w + ((Math.floor(x) + i + w) % w); s.b[q] = 0.9; s.a[q] = 0.3; } },
      step(s, times) { // Gray-Scott: one chemical feeds the other, and both spread
        const { w, h, f } = s, kf = s.kill + f;
        for (let n = 0; n < times; n++) {
          const { a, b, a2, b2 } = s;
          for (let y = 0; y < h; y++) {
            const up = ((y + h - 1) % h) * w, dn = ((y + 1) % h) * w, row = y * w;
            for (let x = 0; x < w; x++) {
              const l = x ? x - 1 : w - 1, r = x < w - 1 ? x + 1 : 0, i = row + x, A = a[i], B = b[i], rr = A * B * B;
              a2[i] = A + (0.2 * (a[row + l] + a[row + r] + a[up + x] + a[dn + x]) + 0.05 * (a[up + l] + a[up + r] + a[dn + l] + a[dn + r]) - A) - rr + f * (1 - A);
              b2[i] = B + 0.5 * (0.2 * (b[row + l] + b[row + r] + b[up + x] + b[dn + x]) + 0.05 * (b[up + l] + b[up + r] + b[dn + l] + b[dn + r]) - B) + rr - kf * B;
            }
          }
          s.a = a2; s.b = b2; s.a2 = a; s.b2 = b;
        }
      },
      tap(s, x, y) { this.drop(s, x, y, 4); },
      draw(ctx, s, t, dt) {
        const { w, h, img } = s, d = img.data, A = rgbOf(s.colors[0]), B = rgbOf(s.colors[1]);
        if (dt > 0) {
          s.next -= dt; // now and then a patch is wiped clean, and the pattern grows back over it
          if (s.next < 0) { s.next = rand(5, 9); const cx = rand(0, w), cy = rand(0, h), r = rand(9, 20); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if ((x - cx) ** 2 + (y - cy) ** 2 < r * r) { s.a[y * w + x] = 1; s.b[y * w + x] = 0; } }
          this.step(s, Math.max(1, Math.min(10, Math.round(dt * 180))));
        }
        for (let i = 0, j = 0; i < s.b.length; i++, j += 4) { const k = smooth(0.12, 0.3, s.b[i]), m = (i % w) / w; d[j] = A[0] + (B[0] - A[0]) * m; d[j + 1] = A[1] + (B[1] - A[1]) * m; d[j + 2] = A[2] + (B[2] - A[2]) * m; d[j + 3] = 255 * k * (s.dark ? 0.75 : 0.6); }
        ctx.putImageData(img, 0, 0);
      },
    },

    maze: {
      lowRes: 1,
      init(s) { s.k = -1; },
      build(s) { // carve a maze, remembering the order, then find the way from corner to corner
        const S = (s.S = 30 * s.px), C = (s.C = Math.max(4, Math.floor(s.w / S))), R = (s.R = Math.max(4, Math.floor(s.h / S))), seen = new Uint8Array(C * R), links = Array.from({ length: C * R }, () => []), stack = [Math.floor(rand(0, C * R))];
        s.ox = (s.w - C * S) / 2; s.oy = (s.h - R * S) / 2; s.cuts = []; seen[stack[0]] = 1;
        while (stack.length) {
          const c = stack[stack.length - 1], x = c % C, y = (c / C) | 0, open = []; if (x) open.push(c - 1); if (x < C - 1) open.push(c + 1); if (y) open.push(c - C); if (y < R - 1) open.push(c + C);
          const free = open.filter((n) => !seen[n]); if (!free.length) { stack.pop(); continue; }
          const n = pick(free); seen[n] = 1; links[c].push(n); links[n].push(c); s.cuts.push([c, n]); stack.push(n);
        }
        const from = new Int32Array(C * R).fill(-1), queue = [0]; from[0] = 0; s.flood = [];
        for (let i = 0; i < queue.length; i++) { const c = queue[i]; s.flood.push(c); if (c === C * R - 1) break; for (const n of links[c]) if (from[n] < 0) { from[n] = c; queue.push(n); } }
        s.way = [C * R - 1]; while (s.way[s.way.length - 1]) s.way.push(from[s.way[s.way.length - 1]]); s.way.reverse();
      },
      draw(ctx, s, t) {
        const LEN = 44, k = Math.floor(t / LEN), u = t - k * LEN, { w, h, px } = s;
        if (s.k !== k) { s.k = k; this.build(s); }
        const { S, C, ox, oy, colors } = s, X = (c) => ox + (c % C + 0.5) * S, Y = (c) => oy + (((c / C) | 0) + 0.5) * S, fade = 1 - smooth(LEN - 2, LEN, u);
        ctx.clearRect(0, 0, w, h); ctx.lineCap = ctx.lineJoin = "round"; ctx.globalAlpha = fade;
        const cuts = Math.ceil(s.cuts.length * smooth(-9, 13, u)), path = new Path2D(); for (let i = 0; i < cuts; i++) { const [a, b] = s.cuts[i]; path.moveTo(X(a), Y(a)); path.lineTo(X(b), Y(b)); }
        ctx.strokeStyle = rgba(colors[0], s.dark ? 0.26 : 0.24); ctx.lineWidth = S * 0.52; ctx.stroke(path);
        if (cuts < s.cuts.length) { const c = s.cuts[Math.max(0, cuts - 1)][1]; glow(ctx, X(c), Y(c), S, colors[1], 0.8); disc(ctx, X(c), Y(c), S * 0.24, colors[1]); }
        const f = clamp((u - 14) / 13); if (f > 0) { ctx.fillStyle = rgba(colors[2], 0.16); for (let i = 0, n = Math.floor(s.flood.length * f); i < n; i++) { const c = s.flood[i]; ctx.fillRect(X(c) - S * 0.26, Y(c) - S * 0.26, S * 0.52, S * 0.52); } }
        const g = clamp((u - 27) / 9); if (g > 0) { const line = new Path2D(), n = Math.max(1, Math.floor(s.way.length * g)); for (let i = 0; i < n; i++) line.lineTo(X(s.way[i]), Y(s.way[i])); ctx.strokeStyle = rgba(colors[1], 0.25); ctx.lineWidth = S * 0.4; ctx.stroke(line); ctx.strokeStyle = colors[1]; ctx.lineWidth = S * 0.16; ctx.stroke(line); const c = s.way[n - 1]; glow(ctx, X(c), Y(c), S * 0.9, colors[1], 0.7); }
        for (const c of [0, C * s.R - 1]) disc(ctx, X(c), Y(c), S * 0.17, colors[3]);
        ctx.globalAlpha = 1;
      },
    },

    attractor: {
      lowRes: 0.5,
      init(s) {
        s.sum = new Float32Array(s.w * s.h); s.hue = new Float32Array(s.w * s.h); s.img = new ImageData(s.w, s.h); s.pt = [0.1, 0.1, 0];
        s.wait = 0; this.run(s, 8, 260000);
      },
      run(s, t, n) { // Clifford's formula, with its four numbers drifting slowly
        const { w, h, sum, hue } = s, a = -1.7 + 0.16 * Math.sin(t * 0.031), b = 1.8 + 0.18 * Math.sin(t * 0.043 + 1), c = -1.9 + 0.2 * Math.sin(t * 0.027 + 2), d = -0.7 + 0.4 * Math.sin(t * 0.036 + 4), S = Math.min(w / 5.6, h / 4.6); let [x, y, m] = s.pt;
        for (let i = 0; i < n; i++) {
          const X = Math.sin(a * y) + c * Math.cos(a * x), Y = Math.sin(b * x) + d * Math.cos(b * y), v = Math.hypot(X - x, Y - y); x = X; y = Y; m = v;
          const q = Math.round(h / 2 + y * S * 1.12) * w + Math.round(w / 2 + x * S); if (q >= 0 && q < sum.length) { sum[q] += 1; hue[q] += (v - hue[q]) * 0.2; }
        }
        s.pt = [x, y, m];
      },
      draw(ctx, s, t, dt) {
        const { sum, hue, img } = s, d = img.data, cs = [s.colors[0], s.colors[1], s.colors[2]].map(rgbOf), hot = s.dark ? 255 : 0;
        if (dt > 0) { const keep = Math.exp(-dt * 0.9); for (let i = 0; i < sum.length; i++) sum[i] *= keep; this.run(s, t, Math.round(260000 * (1 - keep))); }
        for (let i = 0, j = 0; i < sum.length; i++, j += 4) {
          const v = sum[i]; if (v < 0.05) { d[j + 3] = 0; continue; }
          const k = 1 - Math.exp(-v * 0.16), u = clamp(hue[i] / 3.4) * 1.999, A = cs[u | 0], B = cs[(u | 0) + 1], m = u % 1, z = k * k * 0.45;
          for (let c = 0; c < 3; c++) { const q = A[c] + (B[c] - A[c]) * m; d[j + c] = q + (hot - q) * z; } d[j + 3] = 255 * k;
        }
        ctx.putImageData(img, 0, 0);
      },
    },
  };
}

export const SCENES4 = [
  ["birch", "Birch wood"], ["sunflowers", "Sunflower field"], ["savanna", "Savanna"], ["glacier", "Glacier bay"], ["reef", "Coral reef"], ["earth", "Earth from orbit"], ["nebula", "Nebula"],
  ["canal", "Canal houses"], ["ferris", "Ferris wheel"], ["fogbridge", "Bridge in the fog"],
  ["ridgelines", "Ridgelines"], ["cubes", "Rising cubes"], ["halftone", "Halftone"], ["spirograph", "Spirograph"], ["cells", "Cells"], ["turing", "Turing pattern"], ["maze", "Maze"], ["attractor", "Strange attractor"],
];
