// More backgrounds. Landscapes: lavender fields, a rainforest, a moonlit sea, the Milky Way, a red rock
// canyon, rice terraces, a starling murmuration and low-poly mountains. Patterns: the Game of Life,
// stained glass, Truchet tiles and a kaleidoscope.
// Like scenes.js: day versions for light themes and night versions for dark ones, nudged toward the
// theme's accent. Parts that never move are painted once, so a frame is an image copy plus the moving bits.
import { rand, TAU, mix, rgba, curve, offscreen, tile, skyFill, glow, makeStars, drawStars, palette, bird, ridgeStrip } from "./scenes.js";

const still = (s, paint) => offscreen(s.w, s.h, (c) => paint(c, s));
const disc = (c, x, y, r, color) => { c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rgbOf = (hex) => { const n = parseInt(hex.replace("#", "").slice(0, 6), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const gauss = () => (rand(-1, 1) + rand(-1, 1) + rand(-1, 1)) / 3;
/** Draw something at x, x - W and x + W, so a strip W wide repeats without a seam. */
const wrap = (W, x, reach, fn) => { for (const dx of [-W, 0, W]) if (x + dx > -reach && x + dx < W + reach) fn(x + dx); };

/** A soft cloud: a few overlapping glows, flattened. */
function cloud(ctx, x, y, r, color, a) {
  glow(ctx, x, y, r, color, a, 0.26);
  glow(ctx, x - r * 0.45, y + r * 0.04, r * 0.6, color, a * 0.8, 0.3);
  glow(ctx, x + r * 0.4, y + r * 0.03, r * 0.55, color, a * 0.8, 0.3);
}
function moveClouds(s, dt, list) { for (const c of list) { c.x += c.v * dt * s.px; if (c.x - c.r > s.w) c.x = -c.r; } }
function makeFlies(s, n, top) { return Array.from({ length: n }, () => ({ x: rand(0, s.w), y: rand(top, s.h), ph: rand(0, TAU), v: rand(0.2, 0.6) })); }
function drawFlies(ctx, s, t, flies, color = "#e6ff8c") {
  for (const f of flies) {
    const x = f.x + Math.sin(t * f.v + f.ph) * 30 * s.px, y = f.y + Math.cos(t * f.v * 1.3 + f.ph) * 18 * s.px;
    glow(ctx, x, y, 7 * s.px, color, 0.6 * (0.5 + 0.5 * Math.sin(t * 2 * f.v + f.ph)));
  }
}

/* ---------- strips ---------- */
/** Rainforest trees: trunks, round crowns, hanging vines and undergrowth, repeating every W. */
function canopyStrip(W, H, color, count, px) {
  const trees = Array.from({ length: count }, () => {
    const r = H * rand(0.07, 0.14), x = rand(0, W), top = Math.max(r * 1.4, H * rand(0.04, 0.45)); // crowns stay inside the strip
    return { x, top, r, blobs: Array.from({ length: 10 }, () => [rand(-1.5, 1.5) * r, rand(-0.45, 0.5) * r, r * rand(0.45, 0.8)]),
      vines: Array.from({ length: 3 }, () => [rand(-1.1, 1.1) * r, rand(-8, 8) * px, rand(0.25, 0.6)]) };
  });
  const bush = Array.from({ length: Math.ceil(W / (16 * px)) }, () => [rand(0, W), rand(14, 36) * px, rand(0, 0.6)]);
  return offscreen(W, H, (c) => {
    c.fillStyle = color; c.strokeStyle = color; c.lineWidth = Math.max(1, 1.2 * px);
    for (const q of trees) wrap(W, q.x, q.r * 3, (X) => {
      c.fillRect(X - q.r * 0.07, q.top, q.r * 0.14, H - q.top);
      for (const [dx, dy, rr] of q.blobs) disc(c, X + dx, q.top + dy, rr, color);
      for (const [dx, bend, len] of q.vines) {
        const vx = X + dx, y0 = q.top + q.r * 0.3, y1 = y0 + (H - y0) * len;
        c.beginPath(); c.moveTo(vx, y0); c.quadraticCurveTo(vx + bend, (y0 + y1) / 2, vx + bend * 0.3, y1); c.stroke();
      }
    });
    for (const [x, r, k] of bush) wrap(W, x, r, (X) => disc(c, X, H - r * k, r, color));
  });
}
/** Flat-topped mesas with layered rock, repeating every W. */
function mesaStrip(W, H, color, shade, steps, px, haze, hazeA) {
  const f = curve(16, 1.3);
  const prof = (u) => { const v = ((f(u) + 1) / 2) * steps, k = Math.floor(v), fr = v - k, e = fr < 0.8 ? 0 : (fr - 0.8) / 0.2; return (k + e * e * (3 - 2 * e)) / steps; };
  return offscreen(W, H, (c) => {
    const path = new Path2D(); path.moveTo(0, H);
    for (let x = 0; x <= W; x++) path.lineTo(x, H * (0.06 + 0.88 * (1 - prof(x / W))));
    path.lineTo(W, H); path.closePath();
    c.fillStyle = color; c.fill(path);
    c.save(); c.clip(path);
    // rock layers: thin light and dark bands all the way across
    for (let y = 0; y < H; y += rand(3, 10) * px) { c.fillStyle = rgba(Math.random() < 0.5 ? "#000000" : "#ffffff", rand(0.02, 0.07)); c.fillRect(0, y, W, rand(1, 4) * px); }
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, rgba(shade, 0)); g.addColorStop(1, rgba(shade, 0.45));
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    if (hazeA > 0) { const hg = c.createLinearGradient(0, 0, 0, H); hg.addColorStop(0, rgba(haze, hazeA)); hg.addColorStop(1, rgba(haze, 0)); c.fillStyle = hg; c.fillRect(0, 0, W, H); }
    c.restore();
    // a bright rim along the tops
    c.strokeStyle = rgba("#ffffff", 0.08); c.lineWidth = 1.5 * px; c.stroke(path);
  });
}
/** A low island: a hump from x to x + wd, rising hgt above the water line y. */
function island(c, x, y, wd, hgt, color) {
  const f = curve(5, 1.5);
  c.fillStyle = color; c.beginPath(); c.moveTo(x, y);
  for (let i = 0; i <= 60; i++) { const u = i / 60; c.lineTo(x + u * wd, y - hgt * Math.pow(Math.sin(Math.PI * u), 0.6) * (1 + 0.18 * f(u))); }
  c.closePath(); c.fill();
}
/** A fern frond growing from (x, y) toward angle ang, drooping by droop. */
function frond(c, x, y, len, ang, droop, color, px) {
  const ex = x + Math.cos(ang) * len, ey = y + Math.sin(ang) * len + droop * len, cx = x + Math.cos(ang) * len * 0.55, cy = y + Math.sin(ang) * len * 0.55 - droop * len * 0.2;
  c.strokeStyle = color; c.fillStyle = color; c.lineWidth = 3 * px;
  c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(cx, cy, ex, ey); c.stroke();
  const n = 16;
  for (let k = 1; k < n; k++) {
    const u = k / n, a = (1 - u) * (1 - u), b = 2 * (1 - u) * u, d = u * u;
    const px0 = a * x + b * cx + d * ex, py0 = a * y + b * cy + d * ey;
    const tx = 2 * (1 - u) * (cx - x) + 2 * u * (ex - cx), ty = 2 * (1 - u) * (cy - y) + 2 * u * (ey - cy), ta = Math.atan2(ty, tx);
    const L = len * 0.3 * Math.sin(Math.PI * Math.min(1, 0.15 + u * 0.95));
    for (const side of [-1, 1]) {
      const la = ta + side * 1.05;
      c.beginPath(); c.ellipse(px0 + Math.cos(la) * L * 0.5, py0 + Math.sin(la) * L * 0.5, L * 0.5, L * 0.11, la, 0, TAU); c.fill();
    }
  }
}

/* ---------- the Game of Life ---------- */
const PATTERNS = [
  [[1, 0], [2, 1], [0, 2], [1, 2], [2, 2]], // glider
  [[1, 0], [2, 0], [0, 1], [1, 1], [1, 2]], // R-pentomino
  [[1, 0], [3, 1], [0, 2], [1, 2], [4, 2], [5, 2], [6, 2]], // acorn
  [[1, 0], [4, 0], [0, 1], [0, 2], [4, 2], [0, 3], [1, 3], [2, 3], [3, 3]], // lightweight spaceship
];
function lifeDrop(s) {
  const pat = PATTERNS[(Math.random() * PATTERNS.length) | 0], fx = Math.random() < 0.5 ? -1 : 1, fy = Math.random() < 0.5 ? -1 : 1;
  const x0 = (Math.random() * s.cols) | 0, y0 = (Math.random() * s.rows) | 0;
  for (const [x, y] of pat) { const i = ((y0 + y * fy + s.rows) % s.rows) * s.cols + ((x0 + x * fx + s.cols) % s.cols); s.a[i] = 1; s.age[i] = 1; }
}
function lifeStep(s) {
  const { cols, rows, a, b, age } = s;
  let pop = 0;
  for (let y = 0; y < rows; y++) {
    const up = ((y + rows - 1) % rows) * cols, mid = y * cols, dn = ((y + 1) % rows) * cols;
    for (let x = 0; x < cols; x++) {
      const l = (x + cols - 1) % cols, r = (x + 1) % cols;
      const n = a[up + l] + a[up + x] + a[up + r] + a[mid + l] + a[mid + r] + a[dn + l] + a[dn + x] + a[dn + r];
      const i = mid + x, live = a[i] ? n === 2 || n === 3 : n === 3;
      b[i] = live ? 1 : 0;
      if (live) { age[i] = a[i] ? Math.min(age[i] + 1, 999) : 1; pop++; }
    }
  }
  s.a = b; s.b = a;
  // keep it going: drop in a new pattern now and then, and more often when things have settled down
  s.gen++; s.pops.push(pop); if (s.pops.length > 24) s.pops.shift();
  const settled = s.pops.length >= 24 && Math.max(...s.pops) - Math.min(...s.pops) <= 3;
  if (s.gen % 30 === 0 || settled || pop < cols * rows * 0.03) lifeDrop(s);
}

export function makeScenes3() {
  return {
    /* ---------------------------------------------------------- lavender fields */
    lavender: {
      lowRes: 1,
      init(s) {
        const p = s.p = palette(s,
          { top: "#0a0f2c", mid: "#2a2b5c", low: "#8a6a9a", hill: "#232445", trees: "#0e0f22", field: "#141c26", row: "#3f3170", lit: "#8c6fd0", sun: "#f3f0ff", cloud: "#5a5a8a" },
          { top: "#78aee6", mid: "#bcd6f0", low: "#ffe0c4", hill: "#8fa79a", trees: "#3c5246", field: "#4f6a34", row: "#6f4fb0", lit: "#b49ae6", sun: "#fff4cc", cloud: "#ffffff" }, 0.06);
        const { w, h } = s, hz = (s.hz = h * 0.5);
        const sun = { x: w * 0.7, y: h * (s.dark ? 0.22 : 0.28), r: h * 0.045 };
        s.back = still(s, (c) => {
          let g = c.createLinearGradient(0, 0, 0, hz); g.addColorStop(0, p.top); g.addColorStop(0.55, p.mid); g.addColorStop(1, p.low);
          c.fillStyle = g; c.fillRect(0, 0, w, hz + 2);
          glow(c, sun.x, sun.y, h * 0.34, p.sun, s.dark ? 0.2 : 0.5);
          disc(c, sun.x, sun.y, sun.r, rgba(p.sun, 0.95));
          island(c, -w * 0.1, hz + 2, w * 0.75, h * 0.1, mix(p.hill, p.low, 0.45));
          island(c, w * 0.45, hz + 2, w * 0.7, h * 0.08, mix(p.hill, p.low, 0.3));
          island(c, w * 0.1, hz + 2, w * 0.5, h * 0.045, p.hill);
          // cypress trees and a farmhouse on the far hill
          c.fillStyle = p.trees;
          for (let i = 0; i < 9; i++) { const x = w * (0.08 + i * 0.035 + rand(-0.008, 0.008)), th = h * rand(0.035, 0.07); c.beginPath(); c.ellipse(x, hz + 2 - th / 2, th * 0.15, th / 2, 0, 0, TAU); c.fill(); }
          const fx = w * 0.4, fy = hz + 2, fw = h * 0.05, fh = h * 0.022;
          c.fillStyle = mix(p.trees, p.low, 0.25); c.fillRect(fx, fy - fh, fw, fh);
          c.fillStyle = mix(p.trees, "#6a2a20", 0.4); c.beginPath(); c.moveTo(fx - fw * 0.08, fy - fh); c.lineTo(fx + fw * 0.5, fy - fh * 1.7); c.lineTo(fx + fw * 1.08, fy - fh); c.closePath(); c.fill();
          if (s.dark) { c.fillStyle = "#ffcf7a"; c.fillRect(fx + fw * 0.2, fy - fh * 0.65, fw * 0.12, fh * 0.3); c.fillRect(fx + fw * 0.65, fy - fh * 0.65, fw * 0.12, fh * 0.3); glow(c, fx + fw * 0.5, fy - fh * 0.5, fw, "#ffcf7a", 0.25); }
          // the field: rows of lavender running to the horizon
          g = c.createLinearGradient(0, hz, 0, h); g.addColorStop(0, mix(p.field, p.low, 0.5)); g.addColorStop(0.3, p.field); g.addColorStop(1, mix(p.field, "#000000", 0.25));
          c.fillStyle = g; c.fillRect(0, hz, w, h - hz);
          const vx = w * 0.42, vy = hz - h * 0.03, sp = w * 0.085, N = Math.ceil((3 * w) / sp);
          const X = (xb, y) => vx + ((xb - vx) * (y - vy)) / (h - vy);
          const rg = c.createLinearGradient(0, hz, 0, h); rg.addColorStop(0, mix(p.lit, p.low, 0.55)); rg.addColorStop(0.35, p.lit); rg.addColorStop(1, p.row);
          c.fillStyle = rg;
          for (let i = -N; i <= N; i++) {
            const xb = vx + i * sp, half = sp * 0.33;
            c.beginPath(); c.moveTo(X(xb - half, hz), hz); c.lineTo(X(xb + half, hz), hz); c.lineTo(xb + half, h); c.lineTo(xb - half, h); c.closePath(); c.fill();
          }
          // flower spikes, bigger closer to us
          for (let i = -N; i <= N; i++) {
            const xb = vx + i * sp;
            for (let y = hz + (h - hz) * 0.12; y < h + 8;) {
              const f = (y - vy) / (h - vy), half = sp * 0.33 * f, x0 = X(xb, y);
              if (x0 + half > -10 && x0 - half < w + 10) {
                const n = Math.max(1, Math.round(f * 6));
                for (let k = 0; k < n; k++) {
                  const x = x0 + rand(-half, half), len = f * h * rand(0.012, 0.03);
                  c.fillStyle = rgba(Math.random() < 0.5 ? p.lit : mix(p.lit, "#ffffff", 0.25), rand(0.3, 0.7));
                  c.fillRect(x, y - len, Math.max(1, f * 3), len);
                }
              }
              y += 3 + f * 12;
            }
          }
          g = c.createLinearGradient(0, hz, 0, hz + (h - hz) * 0.3); g.addColorStop(0, rgba(p.low, 0.55)); g.addColorStop(1, rgba(p.low, 0));
          c.fillStyle = g; c.fillRect(0, hz, w, (h - hz) * 0.3);
        });
        s.stars = s.dark ? makeStars(s, 110, 0.36) : [];
        s.clouds = Array.from({ length: 5 }, () => ({ x: rand(0, s.w), y: h * rand(0.08, 0.3), r: w * rand(0.08, 0.16), v: rand(3, 8) }));
        s.flies = s.dark ? makeFlies(s, 30, hz + (h - hz) * 0.2) : [];
        s.wings = s.dark ? [] : Array.from({ length: 8 }, () => ({ x: rand(0, w), y: rand(hz + (h - hz) * 0.3, h * 0.95), ph: rand(0, TAU), v: rand(-14, 14), c: ["#ffffff", "#f7d86a", "#f4f0ff"][(Math.random() * 3) | 0] }));
      },
      draw(ctx, s, t, dt) {
        const { w, h, p, hz } = s;
        ctx.drawImage(s.back, 0, 0);
        drawStars(ctx, s, t, s.stars);
        moveClouds(s, dt, s.clouds);
        for (const c of s.clouds) cloud(ctx, c.x, c.y, c.r, p.cloud, s.dark ? 0.16 : 0.55);
        // a gust of wind passing over the field
        const bx = (((t * 0.035) % 1.5) - 0.25) * w, wg = ctx.createLinearGradient(bx - w * 0.25, 0, bx + w * 0.25, 0);
        wg.addColorStop(0, rgba(p.lit, 0)); wg.addColorStop(0.5, rgba(s.dark ? p.lit : "#ffffff", s.dark ? 0.08 : 0.14)); wg.addColorStop(1, rgba(p.lit, 0));
        ctx.fillStyle = wg; ctx.fillRect(bx - w * 0.25, hz, w * 0.5, h - hz);
        drawFlies(ctx, s, t, s.flies);
        for (const b of s.wings) {
          b.x += (b.v + Math.sin(t * 0.7 + b.ph) * 12) * dt * s.px; if (b.x > w + 20) b.x = -20; if (b.x < -20) b.x = w + 20;
          const y = b.y + Math.sin(t * 1.3 + b.ph) * 18 * s.px, f = (y - hz) / (h - hz), sz = (2 + f * 5) * s.px, open = 0.25 + 0.75 * Math.abs(Math.sin(t * 9 + b.ph));
          ctx.fillStyle = rgba(b.c, 0.9);
          ctx.beginPath(); ctx.ellipse(b.x - sz * open * 0.6, y, sz * open * 0.6, sz, -0.3, 0, TAU); ctx.ellipse(b.x + sz * open * 0.6, y, sz * open * 0.6, sz, 0.3, 0, TAU); ctx.fill();
        }
      },
    },

    /* ---------------------------------------------------------- rainforest */
    rainforest: {
      lowRes: 1,
      init(s) {
        const p = s.p = palette(s,
          { top: "#06141a", mid: "#0c2a2a", low: "#174038", far: "#1d4640", near: "#020c09", mist: "#5f8f88", ray: "#bfe8d0", rain: "#9fc8c0" },
          { top: "#d6ece0", mid: "#a6d2b8", low: "#74b08c", far: "#86bc9e", near: "#0e3420", mist: "#f4fff8", ray: "#fffbe0", rain: "#ffffff" }, 0.08);
        const { w, h } = s, k = w / 1400;
        s.layers = [0.85, 0.68, 0.52, 0.34].map((H, i) => ({ d: i / 3, img: canopyStrip(w, h * H, mix(p.far, p.near, (i / 3) ** 0.8), Math.round([16, 12, 9, 5][i] * Math.max(0.6, k)), s.px) }));
        s.rays = Array.from({ length: 5 }, () => ({ x: rand(-0.1, 0.8) * w, wd: rand(0.03, 0.08) * w, ph: rand(0, TAU) }));
        s.drops = Array.from({ length: Math.round(140 * Math.max(0.6, k)) }, () => ({ x: rand(0, w), y: rand(0, h), v: rand(500, 800), l: rand(8, 18) }));
        s.flies = s.dark ? makeFlies(s, 22, h * 0.55) : [];
        const near = mix(p.near, "#000000", 0.2);
        s.fronds = [[-w * 0.02, h * 1.02, h * 0.5, -1.0, 0.35, 1], [w * 0.06, h * 1.04, h * 0.42, -0.55, 0.45, 1.3], [w * 1.02, h * 1.03, h * 0.48, -Math.PI + 1.0, 0.35, -1], [w * 0.95, h * 1.05, h * 0.36, -Math.PI + 0.5, 0.5, -1.2]]
          .map(([x, y, len, ang, droop, k]) => {
            // only as big as the frond: its stem's bounds plus the leaves on either side
            const ex = Math.cos(ang) * len, ey = Math.sin(ang) * len + droop * len, cx = Math.cos(ang) * len * 0.55, cy = Math.sin(ang) * len * 0.55 - droop * len * 0.2, m = len * 0.32;
            const x0 = Math.min(0, ex, cx) - m, y0 = Math.min(0, ey, cy) - m, x1 = Math.max(0, ex, cx) + m, y1 = Math.max(0, ey, cy) + m;
            return { x, y, k, ox: x0, oy: y0, img: offscreen(x1 - x0, y1 - y0, (c) => frond(c, -x0, -y0, len, ang, droop, near, s.px)) };
          });
      },
      draw(ctx, s, t, dt) {
        const { w, h, p } = s;
        skyFill(ctx, s, [[0, p.top], [0.5, p.mid], [1, p.low]]);
        s.layers.forEach((L, i) => {
          tile(ctx, L.img, t * (1 + L.d * 7) * s.px, h - L.img.height);
          if (i === 0) { // shafts of light through the canopy
            ctx.globalCompositeOperation = s.dark ? "lighter" : "source-over";
            for (const r of s.rays) {
              const a = (s.dark ? 0.07 : 0.16) * (0.55 + 0.45 * Math.sin(t * 0.15 + r.ph)), g = ctx.createLinearGradient(0, 0, 0, h * 0.9);
              g.addColorStop(0, rgba(p.ray, a)); g.addColorStop(1, rgba(p.ray, 0));
              ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(r.x, 0); ctx.lineTo(r.x + r.wd, 0); ctx.lineTo(r.x + r.wd * 2.4 + h * 0.35, h); ctx.lineTo(r.x + h * 0.35, h); ctx.closePath(); ctx.fill();
            }
            ctx.globalCompositeOperation = "source-over";
          }
          if (i < 3) { // mist between the layers
            const my = h - L.img.height * 0.3, g = ctx.createLinearGradient(0, my - h * 0.09, 0, my + h * 0.07), a = (s.dark ? 0.13 : 0.32) * (0.75 + 0.25 * Math.sin(t * 0.2 + i));
            g.addColorStop(0, rgba(p.mist, 0)); g.addColorStop(0.5, rgba(p.mist, a)); g.addColorStop(1, rgba(p.mist, 0));
            ctx.fillStyle = g; ctx.fillRect(0, my - h * 0.09, w, h * 0.16);
          }
        });
        drawFlies(ctx, s, t, s.flies);
        // a light drizzle
        ctx.strokeStyle = rgba(p.rain, s.dark ? 0.16 : 0.35); ctx.lineWidth = 1 * s.px; ctx.beginPath();
        for (const d of s.drops) {
          d.y += d.v * dt * s.px; if (d.y > h) { d.y = -d.l; d.x = rand(0, w); }
          ctx.moveTo(d.x, d.y); ctx.lineTo(d.x - d.l * 0.12 * s.px, d.y + d.l * s.px);
        }
        ctx.stroke();
        // big fronds in the corners, swaying
        const sway = Math.sin(t * 0.5) * 0.04;
        for (const f of s.fronds) { ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(sway * f.k); ctx.drawImage(f.img, f.ox, f.oy); ctx.restore(); }
      },
    },

    /* ---------------------------------------------------------- moonlit sea */
    moonsea: {
      lowRes: 1,
      init(s) {
        const p = s.p = palette(s,
          { top: "#030716", mid: "#0c1a3a", low: "#2c4470", sea: "#050d1e", seaLit: "#1c3456", moon: "#f2efe4", isle: "#02050c", cloud: "#3a4f78", sail: "#02050c", hull: "#02050c" },
          { top: "#3f86d6", mid: "#8fc0ec", low: "#e6f1f8", sea: "#1f5a86", seaLit: "#5e98c4", moon: "#fffbe6", isle: "#4a6878", cloud: "#ffffff", sail: "#f6f4ee", hull: "#2a2e3a" }, 0.08);
        const { w, h } = s, hz = (s.hz = h * 0.56);
        const m = (s.m = { x: w * 0.62, y: h * (s.dark ? 0.24 : 0.18), r: h * (s.dark ? 0.06 : 0.045) });
        s.back = still(s, (c) => {
          let g = c.createLinearGradient(0, 0, 0, hz); g.addColorStop(0, p.top); g.addColorStop(0.6, p.mid); g.addColorStop(1, p.low);
          c.fillStyle = g; c.fillRect(0, 0, w, hz + 1);
          if (s.dark) for (let i = 0; i < 220; i++) { c.globalAlpha = rand(0.15, 0.55); c.fillStyle = "#ffffff"; const r = rand(0.5, 1.2) * s.px; c.fillRect(rand(0, w), rand(0, hz * 0.85), r, r); }
          c.globalAlpha = 1;
          glow(c, m.x, m.y, h * 0.42, p.moon, s.dark ? 0.16 : 0.4);
          glow(c, m.x, m.y, m.r * 3, p.moon, s.dark ? 0.35 : 0.5);
          disc(c, m.x, m.y, m.r, p.moon);
          if (s.dark) for (const [dx, dy, rr] of [[-0.3, -0.2, 0.32], [0.25, 0.1, 0.25], [-0.05, 0.38, 0.2], [0.38, -0.35, 0.14], [-0.42, 0.25, 0.12]]) disc(c, m.x + dx * m.r, m.y + dy * m.r, rr * m.r, rgba("#8a90a8", 0.2));
          g = c.createLinearGradient(0, hz, 0, h); g.addColorStop(0, p.seaLit); g.addColorStop(0.25, p.sea); g.addColorStop(1, mix(p.sea, "#000000", s.dark ? 0.4 : 0.2));
          c.fillStyle = g; c.fillRect(0, hz, w, h - hz);
          glow(c, m.x, hz + (h - hz) * 0.5, w * 0.09, p.moon, s.dark ? 0.12 : 0.2, ((h - hz) / (w * 0.09)) * 0.55);
          island(c, -w * 0.05, hz + 1, w * 0.3, h * 0.05, p.isle);
          island(c, w * 0.2, hz + 1, w * 0.12, h * 0.018, mix(p.isle, p.low, 0.25));
          island(c, w * 0.82, hz + 1, w * 0.14, h * 0.022, mix(p.isle, p.low, 0.15));
        });
        s.stars = s.dark ? makeStars(s, 70, 0.45) : [];
        s.glints = Array.from({ length: 380 }, () => ({ y: rand(0, 1) ** 1.7, x: gauss(), ph: rand(0, TAU), sp: rand(0.8, 2), l: rand(0.4, 1) }));
        s.clouds = Array.from({ length: 5 }, () => ({ x: rand(0, w), y: h * rand(0.08, 0.42), r: w * rand(0.1, 0.2), v: rand(3, 7) }));
        s.boat = { x: rand(0.15, 0.4) * w, v: 5 };
      },
      draw(ctx, s, t, dt) {
        const { w, h, p, hz, m } = s;
        ctx.drawImage(s.back, 0, 0);
        drawStars(ctx, s, t, s.stars);
        moveClouds(s, dt, s.clouds);
        for (const c of s.clouds) glow(ctx, c.x, c.y, c.r, p.cloud, s.dark ? 0.22 : 0.5, 0.12);
        // moonlight on the water: glints that come and go, spreading wider toward us
        for (const g of s.glints) {
          const y = hz + 2 + g.y * (h - hz - 2), spread = m.r * (0.7 + g.y * 5), x = m.x + g.x * spread * 1.6 + Math.sin(t * 0.6 + g.ph) * 4 * s.px;
          const a = Math.max(0, Math.sin(t * g.sp + g.ph)) ** 2 * (1 - g.y * 0.5);
          if (a < 0.02) continue;
          ctx.fillStyle = rgba(p.moon, a * 0.85); ctx.fillRect(x, y, g.l * m.r * (0.25 + g.y * 1.2), Math.max(1, (1 + g.y * 2) * s.px));
        }
        ctx.strokeStyle = rgba("#ffffff", s.dark ? 0.05 : 0.12); ctx.lineWidth = 1 * s.px;
        for (let i = 0; i < 9; i++) {
          const y = hz + (h - hz) * ((i + ((t * 0.04) % 1)) / 9) ** 1.5;
          ctx.beginPath(); for (let x = 0; x <= w; x += 20 * s.px) ctx.lineTo(x, y + Math.sin(x * 0.01 + t + i) * 2 * s.px); ctx.stroke();
        }
        // a sailboat crossing slowly, and its reflection
        const b = s.boat, sz = h * 0.035, by = hz + (h - hz) * 0.12 + Math.sin(t * 0.8) * 1.5 * s.px;
        b.x += b.v * dt * s.px; if (b.x > w + sz * 2) b.x = -sz * 2;
        for (const [dir, a] of [[1, 1], [-1, 0.22]]) {
          ctx.globalAlpha = a;
          ctx.fillStyle = p.hull; ctx.beginPath(); ctx.moveTo(b.x - sz * 0.7, by); ctx.lineTo(b.x + sz * 0.7, by); ctx.lineTo(b.x + sz * 0.5, by + dir * sz * 0.16); ctx.lineTo(b.x - sz * 0.5, by + dir * sz * 0.16); ctx.closePath(); ctx.fill();
          ctx.fillStyle = p.sail; ctx.beginPath(); ctx.moveTo(b.x, by - dir * sz * 0.05); ctx.lineTo(b.x, by - dir * sz * 1.3); ctx.lineTo(b.x + sz * 0.55, by - dir * sz * 0.1); ctx.closePath(); ctx.fill();
          ctx.beginPath(); ctx.moveTo(b.x - sz * 0.06, by - dir * sz * 0.1); ctx.lineTo(b.x - sz * 0.06, by - dir * sz * 1.05); ctx.lineTo(b.x - sz * 0.5, by - dir * sz * 0.1); ctx.closePath(); ctx.fill();
        }
        ctx.globalAlpha = 1;
      },
    },

    /* ---------------------------------------------------------- the Milky Way */
    milkyway: {
      lowRes: 1,
      init(s) {
        const p = s.p = palette(s,
          { top: "#01020a", mid: "#070b22", low: "#1c1e3e", horizon: "#3a2a4a", ridge: "#010104", tent: "#ffb35a" },
          { top: "#06102c", mid: "#14214e", low: "#4a3e72", horizon: "#c07a8a", ridge: "#050814", tent: "#ffc070" }, 0.06);
        const { w, h } = s, L = Math.hypot(w, h) * 1.05, B = Math.min(w, h) * 0.6;
        s.band = offscreen(L, B, (c, W, H) => {
          const cy = H / 2, wob = curve(5, 1.4), mid = (u) => cy + wob(u) * H * 0.08;
          for (let i = 0; i < 80; i++) {
            const u = rand(0, 1), core = Math.exp(-((u - 0.55) ** 2) / 0.03), pick = Math.random();
            const col = core > 0.4 && pick < 0.55 ? "#f0c49a" : pick < 0.6 ? "#b8a4e8" : "#8fb0ff";
            glow(c, u * W, mid(u) + rand(-1, 1) * H * 0.08, H * rand(0.16, 0.3), col, 0.05 + core * 0.08, 0.55);
          }
          for (let i = 0; i < 7000; i++) {
            const u = rand(0, 1), g = gauss(), r = Math.random() < 0.03 ? 1.9 : rand(0.6, 1.2), pick = Math.random();
            c.globalAlpha = rand(0.2, 0.9) * (1 - Math.abs(g) * 0.7);
            c.fillStyle = pick < 0.1 ? "#ffd9b0" : pick < 0.2 ? "#b8ccff" : "#ffffff";
            c.fillRect(u * W, mid(u) + g * H * 0.42, r, r);
          }
          c.globalAlpha = 1;
          // dark dust lanes along the middle
          c.globalCompositeOperation = "destination-out";
          for (let i = 0; i < 110; i++) { const u = rand(0.03, 0.97); glow(c, u * W, mid(u) + Math.sin(u * 9) * H * 0.035 + rand(-1, 1) * H * 0.02, H * rand(0.035, 0.08), "#000000", rand(0.25, 0.55), 0.6); }
          c.globalCompositeOperation = "source-over";
        });
        const f = curve(14, 1.25), g = curve(50, 1, 10), RH = h * 0.3, ridgeY = (u) => RH * (0.45 + 0.3 * f(u) + 0.04 * g(u));
        s.ridge = offscreen(w, RH, (c, W, H) => {
          c.fillStyle = p.ridge; c.beginPath(); c.moveTo(0, H);
          for (let x = 0; x <= W; x += 2) c.lineTo(x, ridgeY(x / W));
          c.lineTo(W, H); c.closePath(); c.fill();
          // a lone tree
          const tx = W * 0.2, ty = ridgeY(0.2) + 2, th = h * 0.11;
          c.fillRect(tx - th * 0.025, ty - th * 0.6, th * 0.05, th * 0.6);
          for (let k = 0; k < 14; k++) disc(c, tx + rand(-0.22, 0.22) * th, ty - th * rand(0.5, 0.95), th * rand(0.07, 0.15), p.ridge);
        });
        s.tent = { x: w * 0.72, y: h - RH + ridgeY(0.72) + h * 0.006, sz: h * 0.035 };
        s.stars = makeStars(s, 170, 0.8);
        s.shoot = null; s.next = rand(3, 8);
      },
      draw(ctx, s, t, dt) {
        const { w, h, p } = s;
        skyFill(ctx, s, [[0, p.top], [0.45, p.mid], [0.78, p.low], [1, p.horizon]]);
        ctx.save(); ctx.translate(w * 0.5, h * 0.5); ctx.rotate(-0.62 + Math.sin(t * 0.012) * 0.07);
        ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = s.dark ? 0.95 : 0.85;
        ctx.drawImage(s.band, -s.band.width / 2, -s.band.height / 2);
        ctx.restore();
        drawStars(ctx, s, t, s.stars);
        s.next -= dt;
        if (!s.shoot && s.next <= 0 && dt > 0) { s.shoot = { x: rand(0.2, 0.9) * w, y: rand(0.05, 0.35) * h, life: 1 }; s.next = rand(5, 12); }
        if (s.shoot) {
          const q = s.shoot, len = 160 * s.px, x = q.x - (1 - q.life) * 260 * s.px, y = q.y + (1 - q.life) * 110 * s.px;
          const g = ctx.createLinearGradient(x, y, x + len, y - len * 0.42); g.addColorStop(0, rgba("#ffffff", 0.9 * q.life)); g.addColorStop(1, rgba("#ffffff", 0));
          ctx.strokeStyle = g; ctx.lineWidth = 1.5 * s.px; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + len, y - len * 0.42); ctx.stroke();
          q.life -= dt * 1.4; if (q.life <= 0) s.shoot = null;
        }
        const hg = ctx.createLinearGradient(0, h * 0.62, 0, h); hg.addColorStop(0, rgba(p.horizon, 0)); hg.addColorStop(1, rgba(p.horizon, s.dark ? 0.35 : 0.5));
        ctx.fillStyle = hg; ctx.fillRect(0, h * 0.62, w, h * 0.38);
        ctx.drawImage(s.ridge, 0, h - s.ridge.height);
        // a tent with a lamp inside, flickering a little
        const T = s.tent, fl = 0.85 + 0.15 * Math.sin(t * 7) * Math.sin(t * 3.1);
        glow(ctx, T.x, T.y - T.sz * 0.3, T.sz * 3.2, p.tent, 0.3 * fl);
        const tg = ctx.createLinearGradient(0, T.y - T.sz, 0, T.y); tg.addColorStop(0, mix(p.tent, "#000000", 0.35)); tg.addColorStop(1, p.tent);
        ctx.globalAlpha = 0.75 + 0.25 * fl; ctx.fillStyle = tg;
        ctx.beginPath(); ctx.moveTo(T.x - T.sz * 0.75, T.y); ctx.lineTo(T.x, T.y - T.sz); ctx.lineTo(T.x + T.sz * 0.75, T.y); ctx.closePath(); ctx.fill();
        ctx.globalAlpha = 1;
      },
    },

    /* ---------------------------------------------------------- red rock canyon */
    canyon: {
      lowRes: 1,
      init(s) {
        const p = s.p = palette(s,
          { top: "#0c0a24", mid: "#3a2450", low: "#d0705a", far: "#6a4660", near: "#1e0c10", shade: "#0a0408", sun: "#f6efe0" },
          { top: "#3f7fd0", mid: "#9cc8ec", low: "#f8dcc0", far: "#d8a89a", near: "#9a3e1e", shade: "#3a1408", sun: "#fff6d8" }, 0.05);
        const { w, h } = s;
        s.layers = [0, 1, 2, 3].map((i) => { const d = i / 3, top = h * (0.34 + d * 0.13); return { d, top, img: mesaStrip(w, h - top, mix(p.far, p.near, d ** 0.85), p.shade, 4 + i, s.px, p.low, (s.dark ? 0.12 : 0.3) * (1 - d)) }; });
        s.stars = s.dark ? makeStars(s, 90, 0.4) : [];
        s.clouds = Array.from({ length: 4 }, () => ({ x: rand(0, w), y: h * rand(0.06, 0.25), r: w * rand(0.08, 0.15), v: rand(3, 7) }));
      },
      draw(ctx, s, t, dt) {
        const { w, h, p } = s;
        skyFill(ctx, s, [[0, p.top], [0.32, p.mid], [0.55, p.low], [1, p.low]]);
        drawStars(ctx, s, t, s.stars);
        const sx = w * 0.22, sy = h * (s.dark ? 0.2 : 0.14);
        glow(ctx, sx, sy, h * 0.3, p.sun, s.dark ? 0.15 : 0.5);
        disc(ctx, sx, sy, h * 0.035, rgba(p.sun, 0.95));
        if (s.dark) disc(ctx, sx + h * 0.014, sy - h * 0.008, h * 0.032, mix(p.top, p.mid, Math.min(1, sy / h / 0.32))); // a crescent moon
        moveClouds(s, dt, s.clouds);
        for (const c of s.clouds) cloud(ctx, c.x, c.y, c.r, s.dark ? "#d08a7a" : "#ffffff", s.dark ? 0.14 : 0.5);
        for (const L of s.layers) tile(ctx, L.img, t * (1.5 + L.d * 10) * s.px, L.top);
        // a hawk circling on the warm air
        const a = t * 0.22, hx = w * 0.62 + Math.cos(a) * w * 0.07, hy = h * 0.28 + Math.sin(a) * h * 0.03;
        ctx.strokeStyle = rgba(s.dark ? "#120808" : "#3a2418", 0.85); ctx.lineWidth = 2 * s.px;
        bird(ctx, hx, hy, 11 * s.px, 0.6 + Math.sin(t * 1.5) * 0.25);
      },
    },

    /* ---------------------------------------------------------- rice terraces */
    terraces: {
      lowRes: 1,
      init(s) {
        const p = s.p = palette(s,
          { top: "#070c1e", mid: "#182a48", low: "#4a5a7a", far: "#22304a", farther: "#2e3e5c", rice: "#14301c", riceLit: "#2a5230", wall: "#060c08", bund: "#3a5a44", water: "#22345a", waterLit: "#5a6e98", mist: "#8090b0", sun: "#f2f2ff", tree: "#04080a" },
          { top: "#86b8e6", mid: "#c6def0", low: "#eef0e0", far: "#86a8a0", farther: "#a8c4c4", rice: "#5a9a30", riceLit: "#a8d45a", wall: "#4a5a2a", bund: "#cfe49a", water: "#a8cce4", waterLit: "#e8f4fa", mist: "#ffffff", sun: "#fff8dc", tree: "#2a4a2a" }, 0.05);
        const { w, h } = s, top = h * 0.36, n = 15;
        const g = curve(6, 1.6), bump = (u) => -0.9 * Math.exp(-(((u - 0.42) / 0.28) ** 2)) + 0.35 * g(u);
        const Ys = Array.from({ length: n + 6 }, (_, k) => top + (h * 1.08 - top) * (k / n) ** 1.35);
        const line = (k, x) => Ys[k] + 0.18 * (Ys[k] - top + h * 0.08) * bump(x / w);
        s.water = new Path2D(); s.top = top;
        s.back = still(s, (c) => {
          let gr = c.createLinearGradient(0, 0, 0, top); gr.addColorStop(0, p.top); gr.addColorStop(0.6, p.mid); gr.addColorStop(1, p.low);
          c.fillStyle = gr; c.fillRect(0, 0, w, top + h * 0.05);
          if (s.dark) for (let i = 0; i < 120; i++) { c.globalAlpha = rand(0.2, 0.7); c.fillStyle = "#ffffff"; const r = rand(0.5, 1.3) * s.px; c.fillRect(rand(0, w), rand(0, top * 0.7), r, r); }
          c.globalAlpha = 1;
          const sx = w * 0.78, sy = h * 0.14;
          glow(c, sx, sy, h * 0.28, p.sun, s.dark ? 0.16 : 0.45); disc(c, sx, sy, h * 0.035, rgba(p.sun, 0.95));
          const r1 = ridgeStrip(w, 0, h * 0.2, p.farther, 1.2, 20, true), r2 = ridgeStrip(w, 0, h * 0.13, p.far, 1.3, 16, true);
          c.drawImage(r1, 0, top - r1.height + h * 0.04); c.drawImage(r2, 0, top - r2.height + h * 0.05);
          gr = c.createLinearGradient(0, top - h * 0.12, 0, top + h * 0.05); gr.addColorStop(0, rgba(p.mist, 0)); gr.addColorStop(1, rgba(p.mist, s.dark ? 0.25 : 0.6));
          c.fillStyle = gr; c.fillRect(0, top - h * 0.12, w, h * 0.17);
          // the fields, from the top of the hill down toward us; some flooded, mirroring the sky
          let wetRun = 0;
          for (let k = 0; k <= n + 4; k++) { // a few extra fields below the bottom edge, so the curves never leave a gap
            const path = new Path2D(); path.moveTo(0, line(k, 0));
            for (let x = 0; x <= w + 4; x += 4) path.lineTo(x, line(k, x));
            for (let x = Math.ceil(w / 4) * 4 + 4; x >= -4; x -= 4) path.lineTo(x, line(k + 1, x));
            path.closePath();
            const wet = k > 0 && wetRun < 2 && Math.random() < 0.4, d = Math.min(1, k / n);
            wetRun = wet ? wetRun + 1 : 0;
            if (wet) {
              const y0 = Ys[k], y1 = Ys[k + 1], wg = c.createLinearGradient(0, y0 - h * 0.03, 0, y1 + h * 0.03);
              wg.addColorStop(0, p.waterLit); wg.addColorStop(1, p.water);
              c.fillStyle = wg; c.fill(path); s.water.addPath(path);
            } else {
              c.fillStyle = mix(mix(p.riceLit, p.rice, d), rand(0, 1) < 0.5 ? "#000000" : "#ffffff", rand(0, 0.06)); c.fill(path);
              if (k > 2) { // rows of young rice
                c.save(); c.clip(path); c.fillStyle = rgba(s.dark ? p.riceLit : "#d8f08a", 0.25 + d * 0.2);
                const step = 3 + d * 7, len = (Ys[k + 1] - Ys[k]) * 0.12;
                for (let row = 0.25; row < 1; row += 0.22) for (let x = rand(0, step); x < w; x += step * rand(0.8, 1.2)) {
                  const y = line(k, x) + (line(k + 1, x) - line(k, x)) * row;
                  c.fillRect(x, y - len, Math.max(1, d * 2.2 * s.px), len);
                }
                c.restore();
              }
            }
          }
          // the low wall at the top of each field and the path along its edge
          for (let k = 1; k <= n + 4; k++) {
            const wh = (Ys[k] - Ys[k - 1]) * 0.2;
            c.fillStyle = rgba(p.wall, 0.75); c.beginPath(); c.moveTo(0, line(k, 0));
            for (let x = 0; x <= w + 4; x += 4) c.lineTo(x, line(k, x));
            for (let x = Math.ceil(w / 4) * 4 + 4; x >= -4; x -= 4) c.lineTo(x, line(k, x) + wh);
            c.closePath(); c.fill();
            c.strokeStyle = rgba(p.bund, 0.55); c.lineWidth = Math.max(1, Math.min(1, k / n) * 2.5 * s.px); c.beginPath();
            for (let x = 0; x <= w + 4; x += 4) c.lineTo(x, line(k, x)); c.stroke();
            if (k > 2 && k < n && Math.random() < 0.45) { // a few trees along the paths
              const x = rand(0.05, 0.95) * w, y = line(k, x), sz = (Ys[k] - Ys[k - 1]) * rand(0.9, 1.6);
              c.fillStyle = p.tree; c.fillRect(x - sz * 0.04, y - sz * 0.6, sz * 0.08, sz * 0.6);
              for (let b = 0; b < 6; b++) disc(c, x + rand(-0.3, 0.3) * sz, y - sz * rand(0.6, 1), sz * rand(0.18, 0.3), p.tree);
            }
          }
        });
        s.mist = Array.from({ length: 6 }, () => ({ x: rand(0, w), y: top + h * rand(-0.02, 0.18), r: w * rand(0.12, 0.25), v: rand(4, 9) }));
        s.birds = s.dark ? [] : Array.from({ length: 4 }, () => ({ x: rand(0, w), y: h * rand(0.2, 0.45), v: rand(14, 22), ph: rand(0, TAU) }));
        s.flies = s.dark ? makeFlies(s, 26, h * 0.5) : [];
      },
      draw(ctx, s, t, dt) {
        const { w, h, p } = s;
        ctx.drawImage(s.back, 0, 0);
        // light sliding across the flooded fields
        ctx.save(); ctx.clip(s.water);
        const bx = (((t * 0.03) % 1.6) - 0.3) * w, g = ctx.createLinearGradient(bx - w * 0.2, 0, bx + w * 0.2, 0);
        g.addColorStop(0, rgba(p.waterLit, 0)); g.addColorStop(0.5, rgba("#ffffff", s.dark ? 0.1 : 0.35)); g.addColorStop(1, rgba(p.waterLit, 0));
        ctx.fillStyle = g; ctx.fillRect(bx - w * 0.2, 0, w * 0.4, h);
        ctx.restore();
        moveClouds(s, dt, s.mist);
        for (const m of s.mist) glow(ctx, m.x, m.y, m.r, p.mist, s.dark ? 0.12 : 0.35, 0.22);
        ctx.strokeStyle = rgba("#ffffff", 0.9); ctx.lineWidth = 1.6 * s.px;
        for (const b of s.birds) {
          b.x += b.v * dt * s.px; if (b.x > w + 30) { b.x = -30; b.y = h * rand(0.2, 0.45); }
          bird(ctx, b.x, b.y + Math.sin(t * 0.5 + b.ph) * 5 * s.px, 7 * s.px, t * 4 + b.ph);
        }
        drawFlies(ctx, s, t, s.flies);
      },
    },

    /* ---------------------------------------------------------- starling murmuration */
    murmuration: {
      lowRes: 1,
      init(s) {
        const p = s.p = palette(s,
          { top: "#141a3a", mid: "#4a3a6a", low: "#e08a5a", sun: "#ffcf8a", land: "#0a0a12", tree: "#050509", bird: "#06060c", pond: "#3a3050" },
          { top: "#8ab4e0", mid: "#e8c8c0", low: "#ffd8a8", sun: "#fff0c8", land: "#3a4a34", tree: "#1e2a22", bird: "#1a1a24", pond: "#e8c8b0" }, 0.05);
        const { w, h } = s, hz = (s.hz = h * 0.82);
        s.back = still(s, (c) => {
          let g = c.createLinearGradient(0, 0, 0, hz); g.addColorStop(0, p.top); g.addColorStop(0.55, p.mid); g.addColorStop(1, p.low);
          c.fillStyle = g; c.fillRect(0, 0, w, hz + 1);
          glow(c, w * 0.3, hz, h * 0.6, p.sun, s.dark ? 0.35 : 0.55);
          disc(c, w * 0.3, hz + h * 0.01, h * 0.05, rgba(p.sun, 0.95));
          g = c.createLinearGradient(0, hz, 0, h); g.addColorStop(0, mix(p.land, p.low, 0.25)); g.addColorStop(1, p.land);
          c.fillStyle = g; c.fillRect(0, hz, w, h - hz);
          // a pond holding the sky's colors
          c.fillStyle = rgba(p.pond, 0.75); c.beginPath(); c.ellipse(w * 0.62, hz + (h - hz) * 0.45, w * 0.16, (h - hz) * 0.12, 0, 0, TAU); c.fill();
          // a line of trees and hedges along the horizon
          c.fillStyle = p.tree;
          for (let x = 0; x < w;) {
            const gap = Math.random() < 0.2;
            if (!gap) { const th = h * rand(0.02, 0.07), r = th * rand(0.35, 0.55); c.fillRect(x - r * 0.08, hz - th * 0.5, r * 0.16, th * 0.5 + 2); for (let k = 0; k < 6; k++) disc(c, x + rand(-0.7, 0.7) * r, hz - th + rand(0, 0.6) * th, r * rand(0.5, 0.85), p.tree); }
            c.fillRect(x, hz - h * 0.008, w * 0.05, h * 0.01);
            x += w * rand(0.015, 0.05) * (gap ? 3 : 1);
          }
          c.fillRect(0, hz - 1, w, 3);
          // reeds in front
          c.strokeStyle = p.tree; c.lineWidth = Math.max(1, s.px);
          for (let i = 0; i < w / 6; i++) { const x = rand(0, w), y = h + 2, len = rand(0.03, 0.09) * h; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + rand(-4, 4), y - len * 0.6, x + rand(-10, 10), y - len); c.stroke(); }
        });
        const n = Math.round(clamp((w * h) / (380 * s.px * s.px), 1200, 3000));
        s.bx = new Float32Array(n); s.by = new Float32Array(n); s.vx = new Float32Array(n); s.vy = new Float32Array(n);
        s.ou = new Float32Array(n); s.ov = new Float32Array(n); s.jit = new Float32Array(n);
        for (let i = 0; i < n; i++) {
          const r = Math.sqrt(Math.random()) ** 0.8, a = rand(0, TAU); // denser toward the middle
          s.ou[i] = Math.cos(a) * r; s.ov[i] = Math.sin(a) * r; s.jit[i] = rand(0, TAU);
        }
        s.simT = -4;
        for (let i = 0; i < n; i++) { const [x, y] = this.place(s, i, s.simT); s.bx[i] = x; s.by[i] = y; }
        for (let k = 0; k < 120; k++) this.step(s, (s.simT += 1 / 30), 1 / 30);
      },
      /** Where bird i wants to be at time t: its spot in a flock that drifts, stretches, folds and turns. */
      place(s, i, t) {
        const { w, h } = s, R = Math.min(w, h) * 0.13;
        const cx = w * (0.52 + 0.22 * Math.sin(t * 0.07) + 0.06 * Math.sin(t * 0.19)), cy = h * (0.36 + 0.1 * Math.sin(t * 0.11 + 1) + 0.04 * Math.cos(t * 0.27));
        const sx = 1.5 + 0.7 * Math.sin(t * 0.13), sy = 0.5 + 0.25 * Math.sin(t * 0.17 + 2), rot = 0.6 * Math.sin(t * 0.05) + 0.25 * Math.sin(t * 0.21);
        let u = s.ou[i], v = s.ov[i];
        u += 0.22 * Math.sin(v * 3 + t * 0.6); v += 0.22 * Math.sin(u * 2.5 - t * 0.45); // churn inside the flock
        u += 0.12 * Math.sin(u * 6 - t * 1.3); // waves of density passing through it
        const X = u * sx, Y = v * sy + 0.55 * Math.sin(u * 1.7 + t * 0.35) * (0.6 + 0.4 * Math.sin(t * 0.09)); // the fold
        const c = Math.cos(rot), sn = Math.sin(rot);
        return [cx + R * (X * c - Y * sn), cy + R * (X * sn + Y * c)];
      },
      step(s, t, dt) {
        const { bx, by, vx, vy, jit } = s, n = bx.length, m = s.mouse, k = 5, damp = Math.exp(-2.4 * dt), rr = 120 * s.px;
        for (let i = 0; i < n; i++) {
          const [tx, ty] = this.place(s, i, t);
          let ax = (tx - bx[i]) * k + Math.sin(t * 2.1 + jit[i]) * 30 * s.px, ay = (ty - by[i]) * k + Math.cos(t * 1.7 + jit[i] * 1.3) * 30 * s.px;
          if (m) { const mx = bx[i] - m.x, my = by[i] - m.y, dm = Math.hypot(mx, my) + 1e-3; if (dm < rr) { const f = (1 - dm / rr) * 3200 * s.px; ax += (mx / dm) * f; ay += (my / dm) * f; } }
          vx[i] = (vx[i] + ax * dt) * damp; vy[i] = (vy[i] + ay * dt) * damp;
          bx[i] += vx[i] * dt; by[i] += vy[i] * dt;
        }
      },
      draw(ctx, s, t, dt) {
        ctx.drawImage(s.back, 0, 0);
        if (dt > 0) { const k = Math.ceil(dt / 0.04); for (let i = 0; i < k; i++) this.step(s, t - dt + (dt * (i + 1)) / k, dt / k); }
        const { bx, by, vx, vy } = s, n = bx.length, sz = 1.7 * s.px;
        ctx.fillStyle = rgba(s.p.bird, 0.85);
        for (let i = 0; i < n; i++) { const flat = Math.abs(vx[i]) > Math.abs(vy[i]); ctx.fillRect(bx[i], by[i], flat ? sz * 1.6 : sz, flat ? sz : sz * 1.4); }
      },
    },

    /* ---------------------------------------------------------- low-poly mountains */
    lowpoly: {
      lowRes: 1,
      init(s) {
        const p = s.p = palette(s,
          { top: "#0a1028", mid: "#22305a", low: "#6a5a8a", sun: "#ffe2b0", l0: "#56649a", l1: "#36426e", l2: "#1e284a", l3: "#0c1228", snow: "#c8d2f0", cloud: "#4a5480" },
          { top: "#5a9ae0", mid: "#a8ccf0", low: "#fbe6d0", sun: "#fff6d8", l0: "#a6bad8", l1: "#7290bc", l2: "#4c6c8c", l3: "#2c4c48", snow: "#ffffff", cloud: "#ffffff" }, 0.1);
        const { w, h } = s, layers = [p.l0, p.l1, p.l2, p.l3];
        s.tris = [];
        layers.forEach((col, L) => {
          const d = L / 3, base = h * (0.42 + d * 0.16), amp = h * (0.24 - d * 0.07), f = curve(7, 1.25);
          const ridge = (x) => base - amp * (f(x / w) + 1) / 2;
          const cols = Math.round((10 + L * 3) * Math.max(0.7, w / 1400)), rows = 4 + L, cw = (w + 40) / cols;
          const pts = [];
          for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
            let x = -20 + i * cw + (i > 0 && i < cols ? rand(-0.32, 0.32) * cw : 0); x = clamp(x, -20, w + 20);
            const r = ridge(x), v = j / rows, y = j === 0 ? r : r + (h + 10 - r) * v ** 1.15 + (j < rows ? rand(-0.25, 0.25) * ((h - r) / rows) : 0);
            pts.push([x, y, rand(-1, 1) * cw * 0.32 + (1 - v) * cw * 0.2]);
          }
          const at = (i, j) => pts[j * (cols + 1) + i];
          const rgb = rgbOf(col), snow = rgbOf(p.snow);
          for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
            const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), e = at(i + 1, j + 1);
            const pair = (i + j) % 2 ? [[a, b, e], [a, e, c]] : [[a, b, c], [b, e, c]];
            for (const tri of pair) {
              const cx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3, cy = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
              const ux = tri[1][0] - tri[0][0], uy = tri[1][1] - tri[0][1], uz = tri[1][2] - tri[0][2], vx = tri[2][0] - tri[0][0], vy = tri[2][1] - tri[0][1], vz = tri[2][2] - tri[0][2];
              let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
              if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
              const nl = Math.hypot(nx, ny, nz) || 1;
              const capped = L < 2 && cy < ridge(cx) + amp * (L ? 0.12 : 0.22);
              s.tris.push({ pts: tri.map(([x, y]) => [x, y]), n: [nx / nl, ny / nl, nz / nl], rgb: capped ? snow : rgb, L });
            }
          }
        });
        s.clouds = Array.from({ length: 5 }, () => ({ x: rand(0, w), y: h * rand(0.08, 0.3), r: w * rand(0.05, 0.1), v: rand(2, 5), sides: 6 + ((Math.random() * 3) | 0) }));
        s.cache = null; s.last = -1;
      },
      draw(ctx, s, t, dt) {
        const { w, h, p } = s;
        moveClouds(s, dt, s.clouds);
        if (!s.cache || s.cache.width !== w || s.cache.height !== h) { s.cache = offscreen(w, h, () => {}); s.last = -1; }
        if (s.last < 0 || Math.abs(t - s.last) >= 0.25) {
          s.last = t;
          const c = s.cache.getContext("2d");
          let g = c.createLinearGradient(0, 0, 0, h * 0.6); g.addColorStop(0, p.top); g.addColorStop(0.6, p.mid); g.addColorStop(1, p.low);
          c.fillStyle = g; c.fillRect(0, 0, w, h);
          // a faceted sun
          const sx = w * 0.7, sy = h * 0.2, sr = h * 0.06;
          glow(c, sx, sy, h * 0.3, p.sun, s.dark ? 0.18 : 0.45);
          c.fillStyle = rgba(p.sun, 0.95); c.beginPath(); for (let k = 0; k < 10; k++) { const a = (k / 10) * TAU; c.lineTo(sx + Math.cos(a) * sr, sy + Math.sin(a) * sr); } c.closePath(); c.fill();
          for (const cl of s.clouds) {
            c.fillStyle = rgba(p.cloud, s.dark ? 0.25 : 0.75); c.beginPath();
            for (let k = 0; k < cl.sides; k++) { const a = (k / cl.sides) * TAU; c.lineTo(cl.x + Math.cos(a) * cl.r, cl.y + Math.sin(a) * cl.r * 0.32); }
            c.closePath(); c.fill();
          }
          // light from a slowly swinging sun
          const la = 0.9 + Math.sin(t * 0.03) * 0.6, lx = Math.cos(la) * 0.75, ly = -0.45, lz = 0.55, ll = Math.hypot(lx, ly, lz);
          let lastL = 0;
          for (const q of s.tris) {
            if (q.L !== lastL) { // mist between the layers
              lastL = q.L; const my = h * (0.42 + (q.L / 3) * 0.16), mg = c.createLinearGradient(0, my - h * 0.12, 0, my + h * 0.08);
              mg.addColorStop(0, rgba(p.low, 0)); mg.addColorStop(1, rgba(p.low, s.dark ? 0.18 : 0.35)); c.fillStyle = mg; c.fillRect(0, my - h * 0.12, w, h * 0.2);
            }
            const lit = Math.max(0, (q.n[0] * lx + q.n[1] * ly + q.n[2] * lz) / ll), k = 0.62 + 0.5 * lit;
            const col = `rgb(${Math.min(255, q.rgb[0] * k) | 0}, ${Math.min(255, q.rgb[1] * k) | 0}, ${Math.min(255, q.rgb[2] * k) | 0})`;
            c.fillStyle = col; c.strokeStyle = col; c.lineWidth = 1;
            c.beginPath(); c.moveTo(q.pts[0][0], q.pts[0][1]); c.lineTo(q.pts[1][0], q.pts[1][1]); c.lineTo(q.pts[2][0], q.pts[2][1]); c.closePath(); c.fill(); c.stroke();
          }
        }
        ctx.drawImage(s.cache, 0, 0);
      },
    },

    /* ---------------------------------------------------------- the Game of Life */
    life: {
      lowRes: 1,
      init(s) {
        const cell = (s.cell = Math.max(6, Math.round(16 * s.px))), cols = (s.cols = Math.ceil(s.w / cell)), rows = (s.rows = Math.ceil(s.h / cell));
        s.a = new Uint8Array(cols * rows); s.b = new Uint8Array(cols * rows); s.age = new Uint16Array(cols * rows); s.lum = new Float32Array(cols * rows);
        for (let i = 0; i < s.a.length; i++) if (Math.random() < 0.2) { s.a[i] = 1; s.age[i] = 1; }
        s.gen = 0; s.pops = []; s.acc = 0;
        for (let g = 0; g < 40; g++) lifeStep(s);
        for (let i = 0; i < s.a.length; i++) s.lum[i] = s.a[i];
      },
      draw(ctx, s, t, dt) {
        s.acc += dt;
        while (s.acc >= 0.3) { s.acc -= 0.3; lifeStep(s); }
        const { cell, cols, a, lum, age } = s, k = dt > 0 ? Math.min(1, dt * 6) : 1, sz = cell - Math.max(2, Math.round(cell * 0.16)), off = (cell - sz) / 2;
        const base = s.dark ? 0.55 : 0.42, cs = [s.colors[0], s.colors[1] || s.colors[0]];
        ctx.clearRect(0, 0, s.w, s.h);
        for (let i = 0; i < a.length; i++) lum[i] += (a[i] - lum[i]) * k;
        // young cells in the accent color, ones that have lasted a while in the second color
        for (let pass = 0; pass < 2; pass++) {
          ctx.fillStyle = cs[pass];
          for (let i = 0; i < a.length; i++) {
            const L = lum[i];
            if (L < 0.02 || (age[i] > 12 ? 1 : 0) !== pass) continue;
            ctx.globalAlpha = L * base;
            ctx.fillRect((i % cols) * cell + off, ((i / cols) | 0) * cell + off, sz, sz);
          }
        }
        ctx.globalAlpha = 1;
      },
    },

    /* ---------------------------------------------------------- stained glass */
    stainedglass: {
      lowRes: 0.4,
      init(s) {
        const { w, h } = s, area = (w * h) / (s.px * s.px), n = Math.round(clamp(area / 52000, 20, 60));
        const gc = Math.max(2, Math.round(Math.sqrt((n * w) / h))), gr = Math.max(2, Math.round(n / gc)), sx = [], sy = [];
        for (let j = 0; j < gr; j++) for (let i = 0; i < gc; i++) { sx.push(((i + 0.5 + rand(-0.4, 0.4)) / gc) * w); sy.push(((j + 0.5 + rand(-0.4, 0.4)) / gr) * h); }
        const JEWEL = ["#b8323a", "#2d5fb8", "#d8a62a", "#2a8a5a", "#7a3aa8", "#d86a2a", "#1a8a8a", "#c84a7a", "#3a4ab8"];
        s.cellRgb = sx.map((_, k) => { const c = mix(JEWEL[(Math.random() * JEWEL.length) | 0], s.colors[k % 4] || "#4c8dff", 0.3); return rgbOf(s.dark ? c : mix(c, "#ffffff", 0.2)); });
        s.cellPh = sx.map(() => [rand(0, TAU), rand(0.15, 0.4)]);
        const N = w * h, lw = 5 * s.px, aa = 1.4;
        s.id = new Uint16Array(N); s.shade = new Float32Array(N); s.lead = new Float32Array(N);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          let d1 = Infinity, d2 = Infinity, i1 = 0;
          for (let k = 0; k < sx.length; k++) { const dx = x - sx[k], dy = y - sy[k], d = dx * dx + dy * dy; if (d < d1) { d2 = d1; d1 = d; i1 = k; } else if (d < d2) d2 = d; }
          const e = Math.sqrt(d2) - Math.sqrt(d1), i = y * w + x, m = clamp((e - lw) / aa, 0, 1);
          s.id[i] = i1; s.lead[i] = 1 - m;
          // a little bevel toward the lead, and a faint glass grain
          s.shade[i] = m * (1 - clamp(1 - (e - lw) / (9 * s.px), 0, 1) * 0.3) * (0.9 + Math.random() * 0.14);
        }
        s.leadRgb = rgbOf(s.dark ? "#0a0a10" : "#3a3a46");
        s.cache = null; s.last = -1;
      },
      draw(ctx, s, t) {
        const { w, h } = s;
        if (!s.cache || s.cache.width !== w || s.cache.height !== h) { s.cache = offscreen(w, h, () => {}); s.img = null; s.last = -1; }
        if (s.last < 0 || Math.abs(t - s.last) >= 0.2) {
          s.last = t;
          const c = s.cache.getContext("2d");
          if (!s.img) { s.img = c.createImageData(w, h); s.buf = s.img.data; }
          const glowK = s.cellPh.map(([ph, sp]) => 0.78 + 0.22 * Math.sin(t * sp + ph)), { id, shade, lead, cellRgb, leadRgb, buf } = s, A = s.dark ? 240 : 215;
          for (let i = 0, j = 0; i < id.length; i++, j += 4) {
            const rgb = cellRgb[id[i]], k = shade[i] * glowK[id[i]], L = lead[i];
            buf[j] = rgb[0] * k + leadRgb[0] * L; buf[j + 1] = rgb[1] * k + leadRgb[1] * L; buf[j + 2] = rgb[2] * k + leadRgb[2] * L; buf[j + 3] = A;
          }
          c.putImageData(s.img, 0, 0);
        }
        ctx.drawImage(s.cache, 0, 0);
        // sunlight moving slowly across the window
        const lx = w * (0.5 + 0.4 * Math.sin(t * 0.05)), ly = h * (0.35 + 0.25 * Math.cos(t * 0.037)), R = Math.max(w, h) * 0.55;
        const g = ctx.createRadialGradient(lx, ly, 0, lx, ly, R);
        g.addColorStop(0, rgba("#fff6e0", s.dark ? 0.22 : 0.3)); g.addColorStop(1, rgba("#fff6e0", 0));
        ctx.globalCompositeOperation = s.dark ? "lighter" : "source-over"; ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); ctx.globalCompositeOperation = "source-over";
      },
    },

    /* ---------------------------------------------------------- Truchet tiles */
    truchet: {
      lowRes: 1,
      init(s) {
        const S = (s.S = Math.max(24, Math.round(64 * s.px))), cols = (s.cols = Math.ceil(s.w / S) + 1), rows = (s.rows = Math.ceil(s.h / S) + 1);
        s.o = new Uint8Array(cols * rows); for (let i = 0; i < s.o.length; i++) s.o[i] = Math.random() < 0.5 ? 1 : 0;
        s.turn = new Map(); s.next = 0; s.base = null;
      },
      draw(ctx, s, t, dt) {
        const { S, cols, rows, o, w, h } = s, r = S / 2, PI = Math.PI;
        s.next -= dt;
        if (dt > 0 && s.next <= 0) { s.next = rand(0.06, 0.2); const i = (Math.random() * o.length) | 0; if (!s.turn.has(i)) s.turn.set(i, 0); }
        let changed = !s.base || s.base.width !== w || s.base.height !== h;
        if (dt > 0 && s.next <= 0) changed = true;
        for (const [i, q] of s.turn) { const nq = q + dt * 1.2; if (nq >= 1) { s.turn.delete(i); o[i] ^= 1; changed = true; } else s.turn.set(i, nq); }
        ctx.clearRect(0, 0, w, h);
        ctx.lineCap = "round";
        const arcs = (path, X, Y, ori) => {
          if (ori) { path.moveTo(X + S, Y + r); path.arc(X + S, Y, r, PI / 2, PI); path.moveTo(X, Y + S - r); path.arc(X, Y + S, r, -PI / 2, 0); }
          else { path.moveTo(X + r, Y); path.arc(X, Y, r, 0, PI / 2); path.moveTo(X + S, Y + S - r); path.arc(X + S, Y + S, r, -PI / 2, -PI, true); }
        };
        // a dim pass over every tile, then waves of brighter color rolling across the pattern
        const LV = 6, base = changed ? new Path2D() : null, lit = Array.from({ length: LV }, () => new Path2D()), c0 = s.colors[0], c1 = s.colors[1] || c0;
        for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
          const k = j * cols + i; if (s.turn.has(k)) continue;
          const X = i * S, Y = j * S; if (base) arcs(base, X, Y, o[k]);
          const wv = Math.sin(i * 0.35 + j * 0.22 - t * 0.6) * 0.6 + Math.sin(i * 0.11 - j * 0.31 + t * 0.4) * 0.4, hl = Math.max(0, wv) ** 3;
          if (hl > 0.05) arcs(lit[Math.min(LV - 1, Math.floor(hl * LV))], X, Y, o[k]);
        }
        if (base) {
          if (!s.base || s.base.width !== w || s.base.height !== h) s.base = offscreen(w, h, () => {});
          const bc = s.base.getContext("2d"); bc.clearRect(0, 0, w, h); bc.lineCap = "round";
          bc.lineWidth = 2 * s.px; bc.strokeStyle = rgba(c0, s.dark ? 0.32 : 0.3); bc.stroke(base);
        }
        ctx.drawImage(s.base, 0, 0);
        lit.forEach((path, L) => {
          const a = (L + 1) / LV;
          ctx.lineWidth = 8 * s.px; ctx.strokeStyle = rgba(c1, a * (s.dark ? 0.12 : 0.08)); ctx.stroke(path);
          ctx.lineWidth = 2.4 * s.px; ctx.strokeStyle = rgba(c1, a * (s.dark ? 0.85 : 0.7)); ctx.stroke(path);
        });
        // tiles in the middle of turning
        ctx.strokeStyle = rgba(c0, s.dark ? 0.5 : 0.45); ctx.lineWidth = 2 * s.px;
        for (const [k, q] of s.turn) {
          const X = (k % cols) * S, Y = ((k / cols) | 0) * S, e = q * q * (3 - 2 * q), a = e * (PI / 2);
          ctx.setTransform(Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), X + r, Y + r);
          const path = new Path2D(); arcs(path, -r, -r, o[k]); ctx.stroke(path);
        }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      },
    },

    /* ---------------------------------------------------------- kaleidoscope */
    // The shapes are drawn into one 30-degree wedge; every pixel of the screen then looks up its spot in
    // that wedge, folded the way a kaleidoscope's mirrors fold it, so there are no seams between copies.
    kaleido: {
      lowRes: 0.5,
      init(s) {
        const { w, h } = s, A = Math.PI / 6, R = (s.R = Math.hypot(w, h) / 2 + 2), ww = Math.ceil(R) + 2, wh = Math.ceil(R * Math.sin(A)) + 2;
        s.wedge = offscreen(ww, wh, () => {});
        s.map = new Int32Array(w * h);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const dx = x + 0.5 - w / 2, dy = y + 0.5 - h / 2, r = Math.hypot(dx, dy);
          let a = Math.atan2(dy, dx) % (2 * A); if (a < 0) a += 2 * A; if (a > A) a = 2 * A - a;
          const wx = Math.min(ww - 1, Math.round(r * Math.cos(a))), wy = Math.min(wh - 1, Math.round(r * Math.sin(a)));
          s.map[y * w + x] = wy * ww + wx;
        }
        s.ground = s.dark ? mix("#0a0a14", s.colors[0] || "#4c8dff", 0.08) : mix("#f6f4fa", s.colors[0] || "#4c8dff", 0.06);
        s.shapes = Array.from({ length: 13 }, (_, i) => ({ r0: rand(0.04, 0.95), ra: rand(0.04, 0.14), sp: rand(0.05, 0.15), ph: rand(0, TAU), size: rand(0.04, 0.13), kind: i % 3, c: s.colors[i % 5] || s.colors[0], spin: rand(-0.4, 0.4) }));
        s.img = null;
      },
      draw(ctx, s, t) {
        const { w, h, R } = s, wc = s.wedge.getContext("2d", { willReadFrequently: true }), A = Math.PI / 6, ww = s.wedge.width, wh = s.wedge.height;
        wc.globalCompositeOperation = "source-over"; wc.fillStyle = s.ground; wc.fillRect(0, 0, ww, wh);
        wc.globalCompositeOperation = s.dark ? "lighter" : "multiply";
        for (const q of s.shapes) {
          const rr = (q.r0 + Math.sin(t * q.sp + q.ph) * q.ra) * R, aa = (0.5 + 0.5 * Math.sin(t * q.sp * 0.7 + q.ph * 2)) * A, x = Math.cos(aa) * rr, y = Math.sin(aa) * rr, sz = q.size * R;
          if (q.kind === 0) { glow(wc, x, y, sz * 1.6, q.c, s.dark ? 0.6 : 0.5); continue; }
          const n = q.kind === 1 ? 3 : 4, rot = t * q.spin + q.ph;
          wc.fillStyle = rgba(q.c, s.dark ? 0.35 : 0.3); wc.strokeStyle = rgba(q.c, s.dark ? 0.7 : 0.55); wc.lineWidth = 1.5;
          wc.beginPath(); for (let k = 0; k < n; k++) { const a = rot + (k / n) * TAU; wc.lineTo(x + Math.cos(a) * sz, y + Math.sin(a) * sz * (n === 4 ? 0.6 : 1)); } wc.closePath(); wc.fill(); wc.stroke();
        }
        wc.globalCompositeOperation = "source-over";
        const src = new Uint32Array(wc.getImageData(0, 0, ww, wh).data.buffer);
        if (!s.img || s.img.width !== w || s.img.height !== h) { s.img = ctx.createImageData(w, h); s.out = new Uint32Array(s.img.data.buffer); }
        const { map, out } = s;
        for (let i = 0; i < map.length; i++) out[i] = src[map[i]];
        ctx.putImageData(s.img, 0, 0);
      },
    },
  };
}

export const SCENES3 = [
  ["lavender", "Lavender fields"], ["rainforest", "Rainforest"], ["moonsea", "Moonlit sea"], ["milkyway", "Milky Way"], ["canyon", "Red rock canyon"],
  ["terraces", "Rice terraces"], ["murmuration", "Starling murmuration"], ["lowpoly", "Low-poly mountains"],
  ["life", "Game of Life"], ["stainedglass", "Stained glass"], ["truchet", "Truchet tiles"], ["kaleido", "Kaleidoscope"],
];
