// A LÖVE-style game engine for Lua, running in the web page preview: love.load, love.update and love.draw over a canvas,
// with love.graphics, keyboard, mouse, timer, math, audio, window and filesystem. Lua runs in wasmoon (Lua 5.4) inside the page.
// lovePage() builds that page from the project; the engine itself is `host` (runs in the page) and LUA_PRELUDE (Lua side).

/** True for Lua code that uses the LÖVE callbacks or modules. */
export function isLoveSource(text) {
  return /\blove\s*\.\s*(load|update|draw|keypressed|keyreleased|mousepressed|graphics|keyboard|mouse|timer|window|audio)\b/.test(text || "");
}

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp|svg)$/i, AUDIO_EXT = /\.(mp3|ogg|wav|m4a|flac)$/i;
export const isLoveAsset = (p) => IMAGE_EXT.test(p) || AUDIO_EXT.test(p);

/** The page that runs a game. files: { path: text } for Lua and text data; assets: { path: dataUrl } for images and sounds. */
export function lovePage({ files, assets, entry, wasmoon }) {
  const data = JSON.stringify({ files, assets, entry, wasmoon, prelude: LUA_PRELUDE }).replace(/</g, "\\u003c").replace(/[\u2028\u2029]/g, " ");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>html,body{margin:0;height:100%;background:#000;color:#ddd;font-family:system-ui,sans-serif;overflow:hidden}
body{display:flex;align-items:center;justify-content:center}canvas{display:block;max-width:100%;max-height:100%;outline:none;image-rendering:auto}
#hint{position:fixed;left:0;right:0;bottom:8px;text-align:center;font-size:12px;opacity:.75;pointer-events:none}</style></head>
<body><canvas id="c" tabindex="0"></canvas><div id="hint">Loading...</div>
<script>(${host.toString()})(${data});</script></body></html>`;
}

/* ------------------------------------------------------------------ */
/* The engine, in the page                                             */
/* ------------------------------------------------------------------ */
async function host(D) {
  const post = (type, text) => { try { parent.postMessage({ __dexna: 1, type, text }, "*"); } catch (_) {} };
  const fmt = (v) => { if (typeof v === "string") return v; if (v instanceof Error) return v.message; try { const s = JSON.stringify(v); return s === undefined ? String(v) : s; } catch (_) { return String(v); } };
  addEventListener("error", (e) => post("error", e.message));
  addEventListener("unhandledrejection", (e) => post("error", "Unhandled promise rejection: " + fmt(e.reason)));
  const hint = document.getElementById("hint"), cv = document.getElementById("c"), ctx = cv.getContext("2d");
  const fail = (e) => {
    const msg = String((e && e.message) || e).replace(/^.*?\[string "[^"]*"\]:/, "");
    post("error", msg); stopped = true;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = "#1b3a8a"; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = "#fff"; ctx.font = "16px monospace"; ctx.textBaseline = "top";
    const lines = ["Error", "", ...msg.split("\n")]; let y = 24;
    for (const l of lines) for (let i = 0; i < Math.max(1, Math.ceil(l.length / 72)); i++) { ctx.fillText(l.slice(i * 72, i * 72 + 72), 24, y); y += 22; }
    hint.textContent = "The game stopped. Fix the error and press Run again.";
  };
  let stopped = false;
  try {
    // Lua (wasmoon): fetched as text and evaluated, the same way the runner does
    const code = await (await fetch(D.wasmoon + "index.js")).text();
    const mod = { exports: {} };
    new Function("module", "exports", code).call(mod.exports, mod, mod.exports);
    const factory = new mod.exports.LuaFactory(D.wasmoon + "glue.wasm");
    const lua = await factory.createEngine();

    /* ---- state ---- */
    let W = 800, H = 600, bg = [0, 0, 0, 1], col = [1, 1, 1, 1], lw = 1, ps = 1, fontId = 0, dt = 0, fps = 0, frames = 0, fpsT = 0;
    const t0 = performance.now(), down = new Set(), mouse = { x: 0, y: 0, b: {} }, stack = [];
    const fonts = [{ size: 12 }], images = [], sources = [];
    const setSize = (w, h) => { W = Math.max(1, w | 0); H = Math.max(1, h | 0); cv.width = W; cv.height = H; };
    const css = (c) => `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${c[3]})`;
    const fontCss = (f) => `${f.size}px system-ui, "Segoe UI", Helvetica, Arial, sans-serif`;
    const num = (v, d) => (typeof v === "number" && isFinite(v) ? v : d);
    const pts = (a, from) => { const out = []; for (let i = from; i + 1 < a.length; i += 2) out.push([a[i], a[i + 1]]); return out; };
    const transform = (x, y, r, sx, sy, ox, oy) => { ctx.translate(num(x, 0), num(y, 0)); if (r) ctx.rotate(r); sx = num(sx, 1); sy = num(sy, sx); ctx.scale(sx, sy); ctx.translate(-num(ox, 0), -num(oy, 0)); };
    const paint = (mode) => { if (mode === "fill") { ctx.fillStyle = css(col); ctx.fill(); } else { ctx.strokeStyle = css(col); ctx.lineWidth = lw; ctx.stroke(); } };
    setSize(800, 600);

    // images and sounds are loaded before the game starts, so love.graphics.newImage can answer at once
    const bitmaps = {}, sounds = {};
    await Promise.all(Object.entries(D.assets).map(async ([p, url]) => {
      if (/\.(mp3|ogg|wav|m4a|flac)$/i.test(p)) { sounds[p] = url; return; }
      await new Promise((ok) => { const im = new Image(); im.onload = () => { bitmaps[p] = im; ok(); }; im.onerror = ok; im.src = url; });
    }));
    const norm = (p) => String(p).replace(/\\/g, "/").replace(/^\.?\/+/, "");

    // 2D noise (simplex-like value noise, 0 to 1)
    const perm = Array.from({ length: 512 }, (_, i) => (i * 2654435761 >>> 7) & 255);
    const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10), lerp = (a, b, t) => a + (b - a) * t;
    const grad = (h, x, y, z) => { h &= 15; const u = h < 8 ? x : y, v = h < 4 ? y : h === 12 || h === 14 ? x : z; return ((h & 1) ? -u : u) + ((h & 2) ? -v : v); };
    const noise = (x, y = 0, z = 0) => {
      const X = Math.floor(x) & 255, Y = Math.floor(y) & 255, Z = Math.floor(z) & 255; x -= Math.floor(x); y -= Math.floor(y); z -= Math.floor(z);
      const u = fade(x), v = fade(y), w = fade(z), A = perm[X] + Y, AA = perm[A] + Z, AB = perm[A + 1] + Z, B = perm[X + 1] + Y, BA = perm[B] + Z, BB = perm[B + 1] + Z;
      return (lerp(lerp(lerp(grad(perm[AA], x, y, z), grad(perm[BA], x - 1, y, z), u), lerp(grad(perm[AB], x, y - 1, z), grad(perm[BB], x - 1, y - 1, z), u), v),
        lerp(lerp(grad(perm[AA + 1], x, y, z - 1), grad(perm[BA + 1], x - 1, y, z - 1), u), lerp(grad(perm[AB + 1], x, y - 1, z - 1), grad(perm[BB + 1], x - 1, y - 1, z - 1), u), v), w) + 1) / 2;
    };

    /* ---- what Lua can call ---- */
    const api = {
      log: (s) => post("log", String(s)),
      clear: (r, g, b, a) => { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = css([r ?? bg[0], g ?? bg[1], b ?? bg[2], a ?? 1]); ctx.fillRect(0, 0, W, H); ctx.restore(); },
      setbg: (r, g, b, a) => { bg = [r, g, b, a ?? 1]; },
      color: (r, g, b, a) => { col = [r, g, b, a ?? 1]; },
      linewidth: (w) => { lw = w; }, pointsize: (s) => { ps = s; },
      rect: (mode, x, y, w, h, rx, ry) => { ctx.beginPath(); if (rx && ctx.roundRect) ctx.roundRect(x, y, w, h, [rx]); else ctx.rect(x, y, w, h); paint(mode); },
      circle: (mode, x, y, r) => { ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2); paint(mode); },
      ellipse: (mode, x, y, rx, ry) => { ctx.beginPath(); ctx.ellipse(x, y, Math.abs(rx), Math.abs(ry ?? rx), 0, 0, Math.PI * 2); paint(mode); },
      arc: (mode, x, y, r, a1, a2) => { ctx.beginPath(); if (mode === "fill") ctx.moveTo(x, y); ctx.arc(x, y, r, a1, a2); if (mode === "fill") ctx.closePath(); paint(mode); },
      line: (...a) => { const p = pts(a, 0); if (p.length < 2) return; ctx.beginPath(); ctx.moveTo(...p[0]); for (const q of p.slice(1)) ctx.lineTo(...q); ctx.strokeStyle = css(col); ctx.lineWidth = lw; ctx.stroke(); },
      polygon: (mode, ...a) => { const p = pts(a, 0); if (p.length < 2) return; ctx.beginPath(); ctx.moveTo(...p[0]); for (const q of p.slice(1)) ctx.lineTo(...q); ctx.closePath(); paint(mode); },
      points: (...a) => { ctx.fillStyle = css(col); for (const [x, y] of pts(a, 0)) ctx.fillRect(x - ps / 2, y - ps / 2, ps, ps); },
      text: (s, x, y, r, sx, sy, ox, oy) => { ctx.save(); transform(x, y, r, sx, sy, ox, oy); ctx.font = fontCss(fonts[fontId]); ctx.textBaseline = "top"; ctx.fillStyle = css(col); ctx.fillText(String(s), 0, 0); ctx.restore(); },
      printf: (s, x, y, limit, align) => {
        ctx.save(); ctx.font = fontCss(fonts[fontId]); ctx.textBaseline = "top"; ctx.fillStyle = css(col);
        const lh = fonts[fontId].size * 1.2, lines = [];
        for (const para of String(s).split("\n")) { let cur = ""; for (const w of para.split(" ")) { const t = cur ? cur + " " + w : w; if (cur && ctx.measureText(t).width > limit) { lines.push(cur); cur = w; } else cur = t; } lines.push(cur); }
        lines.forEach((l, i) => { const w = ctx.measureText(l).width; const dx = align === "center" ? (limit - w) / 2 : align === "right" ? limit - w : 0; ctx.fillText(l, x + dx, y + i * lh); });
        ctx.restore();
      },
      newfont: (size) => fonts.push({ size: size || 12 }) - 1,
      setfont: (id) => { if (fonts[id]) fontId = id; }, getfont: () => fontId,
      fontw: (id, s) => { ctx.save(); ctx.font = fontCss(fonts[id] || fonts[0]); const w = ctx.measureText(String(s)).width; ctx.restore(); return w; },
      fonth: (id) => Math.round((fonts[id] || fonts[0]).size * 1.2),
      newimage: (path) => { const im = bitmaps[norm(path)]; if (!im) return -1; return images.push(im) - 1; },
      imgw: (id) => images[id].naturalWidth || images[id].width, imgh: (id) => images[id].naturalHeight || images[id].height,
      draw: (id, x, y, r, sx, sy, ox, oy, qx, qy, qw, qh) => {
        const im = images[id]; if (!im) return; ctx.save(); transform(x, y, r, sx, sy, ox, oy); ctx.globalAlpha = col[3];
        if (qw != null) ctx.drawImage(im, qx, qy, qw, qh, 0, 0, qw, qh); else ctx.drawImage(im, 0, 0);
        ctx.restore();
      },
      filter: (mode) => { ctx.imageSmoothingEnabled = mode !== "nearest"; },
      push: () => { ctx.save(); stack.push(1); }, pop: () => { if (stack.pop()) ctx.restore(); },
      translate: (x, y) => ctx.translate(x, y), rotate: (r) => ctx.rotate(r), scale: (sx, sy) => ctx.scale(sx, sy ?? sx),
      origin: () => ctx.setTransform(1, 0, 0, 1, 0, 0),
      winsize: (w, h) => setSize(w, h), width: () => W, height: () => H, title: (s) => post("title", String(s)),
      quit: () => { stopped = true; hint.textContent = "The game has quit. Press Run to play again."; },
      keydown: (k) => down.has(k), mousex: () => mouse.x, mousey: () => mouse.y, mousedown: (b) => !!mouse.b[b],
      time: () => (performance.now() - t0) / 1000, dt: () => dt, fps: () => fps,
      noise: (x, y, z) => noise(x, y, z),
      read: (p) => { const k = norm(p); return Object.prototype.hasOwnProperty.call(D.files, k) ? D.files[k] : null; },
      has: (p) => { const k = norm(p); return k in D.files || k in D.assets; },
      newsource: (p) => { const url = sounds[norm(p)]; if (!url) return -1; const a = new Audio(url); return sources.push(a) - 1; },
      audio: (id, cmd, v) => {
        const a = sources[id]; if (!a) return false;
        if (cmd === "play") { a.currentTime = 0; a.play().catch(() => {}); } else if (cmd === "stop") { a.pause(); a.currentTime = 0; } else if (cmd === "pause") a.pause();
        else if (cmd === "volume") a.volume = Math.max(0, Math.min(1, v)); else if (cmd === "loop") a.loop = !!v;
        else if (cmd === "playing") return !a.paused && !a.ended; else if (cmd === "getvolume") return a.volume;
        return true;
      },
    };
    for (const [k, fn] of Object.entries(api)) lua.global.set("__g_" + k, fn);
    lua.global.set("__g_files", Object.keys(D.files).join("\n"));

    await lua.doString(D.prelude);
    const call = lua.global.get("__dx_call");
    const safe = (name, ...a) => { if (stopped) return; try { call(name, ...a); } catch (e) { fail(e); } };

    // conf.lua first, as LÖVE does
    if (D.files["conf.lua"] != null) { try { await lua.doString('__dx_dofile("conf.lua")'); } catch (e) { return fail(e); } }
    try { await lua.doString("__dx_conf()"); } catch (e) { return fail(e); }
    const ww = lua.global.get("__dx_w"), hh = lua.global.get("__dx_h"), tt = lua.global.get("__dx_title");
    if (ww && hh) setSize(ww, hh);
    if (tt) post("title", String(tt));
    try { await lua.doString(`__dx_dofile(${JSON.stringify(D.entry)})`); } catch (e) { return fail(e); }
    safe("load");

    /* ---- input ---- */
    const KEYS = { " ": "space", ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", Enter: "return", Escape: "escape", Backspace: "backspace", Tab: "tab", Delete: "delete", Home: "home", End: "end", PageUp: "pageup", PageDown: "pagedown", Insert: "insert", CapsLock: "capslock" };
    const keyName = (e) => KEYS[e.key] || (e.key === "Shift" ? (e.code === "ShiftRight" ? "rshift" : "lshift") : e.key === "Control" ? (e.code === "ControlRight" ? "rctrl" : "lctrl") : e.key === "Alt" ? (e.code === "AltRight" ? "ralt" : "lalt") : e.key.toLowerCase());
    const scan = (e) => (e.code || "").replace(/^Key/, "").replace(/^Digit/, "").toLowerCase();
    addEventListener("keydown", (e) => {
      if (stopped) return; hint.style.display = "none";
      const k = keyName(e); if (["up", "down", "left", "right", "space", "tab", "backspace"].includes(k)) e.preventDefault();
      if (!e.repeat) down.add(k); safe("keypressed", k, scan(e), e.repeat);
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) safe("textinput", e.key);
    });
    addEventListener("keyup", (e) => { const k = keyName(e); down.delete(k); safe("keyreleased", k, scan(e)); });
    addEventListener("blur", () => down.clear());
    const pos = (e) => { const r = cv.getBoundingClientRect(); mouse.x = (e.clientX - r.left) * (W / r.width); mouse.y = (e.clientY - r.top) * (H / r.height); };
    cv.addEventListener("mousedown", (e) => { cv.focus(); hint.style.display = "none"; pos(e); const b = e.button === 0 ? 1 : e.button === 2 ? 2 : 3; mouse.b[b] = true; safe("mousepressed", mouse.x, mouse.y, b, false, 1); });
    addEventListener("mouseup", (e) => { pos(e); const b = e.button === 0 ? 1 : e.button === 2 ? 2 : 3; mouse.b[b] = false; safe("mousereleased", mouse.x, mouse.y, b, false, 1); });
    cv.addEventListener("mousemove", (e) => { const ox = mouse.x, oy = mouse.y; pos(e); safe("mousemoved", mouse.x, mouse.y, mouse.x - ox, mouse.y - oy, false); });
    cv.addEventListener("wheel", (e) => { e.preventDefault(); safe("wheelmoved", Math.sign(e.deltaX) * -1, Math.sign(e.deltaY) * -1); }, { passive: false });
    cv.addEventListener("contextmenu", (e) => e.preventDefault());
    cv.focus();
    hint.textContent = "Click the game to give it the keyboard";

    /* ---- the loop ---- */
    let last = performance.now();
    const frame = (now) => {
      if (stopped) return;
      dt = Math.min(0.1, (now - last) / 1000); last = now;
      frames++; fpsT += dt; if (fpsT >= 0.5) { fps = Math.round(frames / fpsT); frames = 0; fpsT = 0; }
      safe("update", dt);
      if (stopped) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0); stack.length = 0;
      api.clear(bg[0], bg[1], bg[2], 1);
      ctx.save(); safe("draw"); ctx.restore();
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  } catch (e) { fail(e); }
}

/* ------------------------------------------------------------------ */
/* The love table, in Lua, over the functions above                    */
/* ------------------------------------------------------------------ */
const LUA_PRELUDE = String.raw`
local floor = math.floor
love = { _version = "11.5", _web = true }
function __dx_call(name, ...)
  local f = love[name]
  if f then return f(...) end
end

-- the files of the project, for require and love.filesystem
local function read(path) return __g_read(path) end
function __dx_dofile(path)
  local src = read(path)
  if not src then error("Could not open " .. path, 0) end
  local f, e = load(src, "@" .. path)
  if not f then error(e, 0) end
  return f()
end
table.insert(package.searchers, 2, function(name)
  local p = name:gsub("%.", "/")
  for _, cand in ipairs({ p .. ".lua", p .. "/init.lua" }) do
    if read(cand) then return function() return __dx_dofile(cand) end, cand end
  end
  return "\n\tno file '" .. p .. ".lua' in the project"
end)

print = function(...)
  local t = {}
  for i = 1, select("#", ...) do t[i] = tostring((select(i, ...))) end
  __g_log(table.concat(t, "\t"))
end

-- conf.lua
function __dx_conf()
  local t = { title = "Untitled", window = { title = "Untitled", width = 800, height = 600 }, modules = {} }
  if love.conf then love.conf(t) end
  __dx_w, __dx_h = t.window.width or 800, t.window.height or 600
  __dx_title = t.window.title ~= "Untitled" and t.window.title or (t.title ~= "Untitled" and t.title or nil)
end

local function rgba(r, g, b, a)
  if type(r) == "table" then return r[1], r[2], r[3], r[4] or 1 end
  return r or 1, g or 1, b or 1, a or 1
end
local function flat(...)
  local first = ...
  if type(first) == "table" then return first end
  return { ... }
end
local function mklass()
  local c = {}
  c.__index = c
  return c
end

-- graphics
local g = {}
love.graphics = g
local Image, Font, Quad, Canvas = mklass(), mklass(), mklass(), mklass()
local curFont
function g.setColor(...) __g_color(rgba(...)) end
function g.setBackgroundColor(...) __g_setbg(rgba(...)) end
function g.clear(...) if select("#", ...) > 0 then local r, gg, b, a = rgba(...); __g_clear(r, gg, b, a) else __g_clear() end end
function g.setLineWidth(w) __g_linewidth(w) end
function g.setPointSize(s) __g_pointsize(s) end
function g.setLineStyle() end
function g.setBlendMode() end
function g.setScissor() end
function g.setDefaultFilter(m) __g_filter(m) end
function g.setCanvas() end
function g.getLineWidth() return 1 end
function g.rectangle(mode, x, y, w, h, rx, ry) __g_rect(mode, x, y, w, h, rx) end
function g.circle(mode, x, y, r) __g_circle(mode, x, y, r) end
function g.ellipse(mode, x, y, rx, ry) __g_ellipse(mode, x, y, rx, ry) end
function g.arc(mode, x, y, r, a1, a2) __g_arc(mode, x, y, r, a1, a2) end
function g.line(...) local t = flat(...); __g_line(table.unpack(t)) end
function g.polygon(mode, ...) local t = flat(...); __g_polygon(mode, table.unpack(t)) end
function g.points(...) local t = flat(...); __g_points(table.unpack(t)) end
local function plain(s)
  if type(s) == "table" then
    local out = {}
    for _, v in ipairs(s) do if type(v) == "string" then out[#out + 1] = v end end
    return table.concat(out)
  end
  return tostring(s)
end
function g.print(s, x, y, r, sx, sy, ox, oy) __g_text(plain(s), x or 0, y or 0, r or 0, sx or 1, sy or sx or 1, ox or 0, oy or 0) end
function g.printf(s, x, y, limit, align) __g_printf(plain(s), x or 0, y or 0, limit or 800, align or "left") end
function g.push() __g_push() end
function g.pop() __g_pop() end
function g.translate(x, y) __g_translate(x, y or 0) end
function g.rotate(r) __g_rotate(r) end
function g.scale(sx, sy) __g_scale(sx, sy) end
function g.origin() __g_origin() end
function g.getWidth() return __g_width() end
function g.getHeight() return __g_height() end
function g.getDimensions() return __g_width(), __g_height() end

curFont = setmetatable({ id = 0 }, Font)
function Font:getWidth(s) return __g_fontw(self.id, s) end
function Font:getHeight() return __g_fonth(self.id) end
function Font:getWrap(s, limit) return __g_fontw(self.id, s), { s } end
function g.newFont(a, b)
  local size = type(a) == "number" and a or b or 12
  return setmetatable({ id = __g_newfont(size) }, Font)
end
function g.setFont(f) curFont = f; __g_setfont(f.id) end
function g.getFont() return curFont end

function Image:getWidth() return self.w end
function Image:getHeight() return self.h end
function Image:getDimensions() return self.w, self.h end
function Image:setFilter() end
function g.newImage(path)
  local id = __g_newimage(path)
  if id < 0 then error("Could not open file " .. tostring(path) .. ". Add the image to the project.", 2) end
  return setmetatable({ id = id, w = __g_imgw(id), h = __g_imgh(id) }, Image)
end
function g.newQuad(x, y, w, h) return setmetatable({ x = x, y = y, w = w, h = h }, Quad) end
function Quad:getViewport() return self.x, self.y, self.w, self.h end
function g.draw(img, a, b, c, d, e, f, gg, h)
  if getmetatable(a) == Quad then
    __g_draw(img.id, b or 0, c or 0, d or 0, e or 1, f or e or 1, gg or 0, h or 0, a.x, a.y, a.w, a.h)
  else
    __g_draw(img.id, a or 0, b or 0, c or 0, d or 1, e or d or 1, f or 0, gg or 0)
  end
end

-- keyboard and mouse
love.keyboard = {
  isDown = function(...) for i = 1, select("#", ...) do if __g_keydown((select(i, ...))) then return true end end return false end,
  setKeyRepeat = function() end, setTextInput = function() end, isScancodeDown = function(k) return __g_keydown(k) end,
}
love.mouse = {
  getPosition = function() return __g_mousex(), __g_mousey() end,
  getX = function() return __g_mousex() end, getY = function() return __g_mousey() end,
  isDown = function(...) for i = 1, select("#", ...) do if __g_mousedown((select(i, ...))) then return true end end return false end,
  setVisible = function() end, setGrabbed = function() end,
}
love.touch = { getTouches = function() return {} end }

-- timer
love.timer = {
  getDelta = function() return __g_dt() end, getTime = function() return __g_time() end,
  getFPS = function() return __g_fps() end, sleep = function() end, step = function() return __g_dt() end,
}

-- math
love.math = {
  random = math.random, randomseed = math.randomseed,
  noise = function(x, y, z) return __g_noise(x, y or 0, z or 0) end,
  newRandomGenerator = function(seed)
    local s = (seed or 0) % 2147483647
    if s <= 0 then s = s + 2147483646 end
    local o = {}
    function o:random(a, b)
      s = (s * 16807) % 2147483647
      local r = (s - 1) / 2147483646
      if a == nil then return r elseif b == nil then return floor(r * a) + 1 else return floor(r * (b - a + 1)) + a end
    end
    function o:setSeed(n) s = (n % 2147483647); if s <= 0 then s = s + 2147483646 end end
    return o
  end,
  colorFromBytes = function(r, g, b, a) return r / 255, g / 255, b / 255, (a or 255) / 255 end,
  colorToBytes = function(r, g, b, a) return floor(r * 255 + .5), floor(g * 255 + .5), floor(b * 255 + .5), floor((a or 1) * 255 + .5) end,
}

-- window, event, system
love.window = {
  setTitle = function(s) __g_title(s) end, getTitle = function() return "" end,
  setMode = function(w, h) __g_winsize(w, h); return true end,
  getMode = function() return __g_width(), __g_height(), {} end,
  getDimensions = function() return __g_width(), __g_height() end,
  getWidth = function() return __g_width() end, getHeight = function() return __g_height() end,
  setFullscreen = function() return true end, getFullscreen = function() return false end, setIcon = function() return true end,
}
love.event = { quit = function() __g_quit() end, push = function() end }
love.system = { getOS = function() return "Web" end, openURL = function() end, getClipboardText = function() return "" end }

-- filesystem: the project's files; writes stay in memory
local written = {}
love.filesystem = {
  read = function(path) return written[path] or read(path) end,
  write = function(path, data) written[path] = tostring(data); return true end,
  exists = function(path) return written[path] ~= nil or __g_has(path) end,
  getInfo = function(path)
    local s = written[path] or read(path)
    if s then return { type = "file", size = #s } end
    return nil
  end,
  lines = function(path)
    local s = written[path] or read(path) or ""
    return s:gmatch("([^\n]*)\n?")
  end,
  load = function(path) return load(read(path), "@" .. path) end,
  getDirectoryItems = function() local t = {} for l in __g_files:gmatch("[^\n]+") do t[#t + 1] = l end return t end,
  setIdentity = function() end,
}

-- audio
local Source = mklass()
function Source:play() __g_audio(self.id, "play"); return true end
function Source:stop() __g_audio(self.id, "stop") end
function Source:pause() __g_audio(self.id, "pause") end
function Source:isPlaying() return __g_audio(self.id, "playing") end
function Source:setVolume(v) __g_audio(self.id, "volume", v) end
function Source:getVolume() return __g_audio(self.id, "getvolume") end
function Source:setLooping(v) __g_audio(self.id, "loop", v) end
function Source:clone() return self end
love.audio = {
  newSource = function(path)
    local id = __g_newsource(path)
    if id < 0 then error("Could not open sound " .. tostring(path) .. ". Add the file to the project.", 2) end
    return setmetatable({ id = id }, Source)
  end,
  play = function(s) s:play() end, stop = function(s) if s then s:stop() end end, setVolume = function() end,
}
`;
