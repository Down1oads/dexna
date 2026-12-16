// GLSL shader playground: a fragment shader runs full size in the preview and updates as you type.
// Two styles work: Shadertoy's `void mainImage(out vec4 fragColor, in vec2 fragCoord)` with iTime,
// iResolution, iMouse, iFrame, iDate and iChannel0-3, or a whole shader with its own `void main()`
// (The Book of Shaders style, with u_time, u_resolution and u_mouse).

const HEADER_TOY = [
  "#version 300 es",
  "precision highp float;",
  "precision highp int;",
  "uniform vec3 iResolution;",
  "uniform float iTime;",
  "uniform float iTimeDelta;",
  "uniform int iFrame;",
  "uniform vec4 iMouse;",
  "uniform vec4 iDate;",
  "uniform sampler2D iChannel0;",
  "uniform sampler2D iChannel1;",
  "uniform sampler2D iChannel2;",
  "uniform sampler2D iChannel3;",
  "uniform vec3 iChannelResolution[4];",
  "out vec4 dexna_FragColor;",
];
const FOOTER_TOY = "\nvoid main() { vec4 c = vec4(0.0, 0.0, 0.0, 1.0); mainImage(c, gl_FragCoord.xy); dexna_FragColor = vec4(c.rgb, 1.0); }\n";

/** Strip comments (keeping line breaks) so detection is not fooled by commented-out code. */
function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " ")).replace(/\/\/[^\n]*/g, "");
}

/**
 * Turn the file into a complete fragment shader. Returns { frag, offset, style, version }, where
 * `offset` is how many lines were added before the user's first line (to map error lines back).
 */
export function prepareShader(src) {
  const code = stripComments(src);
  if (/\bmainImage\s*\(/.test(code) && !/\bvoid\s+main\s*\(\s*(void)?\s*\)/.test(code)) {
    return { frag: HEADER_TOY.join("\n") + "\n" + src + FOOTER_TOY, offset: HEADER_TOY.length, style: "toy", version: 300 };
  }
  if (/^\s*#version\s+300\s+es/m.test(code)) return { frag: src, offset: 0, style: "main", version: 300 };
  // GLSL ES 1.0 (gl_FragColor): add a default precision when there is none
  const head = /\bprecision\s+(lowp|mediump|highp)\s+float\s*;/.test(code) ? [] : ["precision highp float;"];
  return { frag: head.join("\n") + (head.length ? "\n" : "") + src, offset: head.length, style: "main", version: 100 };
}

/** Parse a GLSL compiler log ("ERROR: 0:12: 'x' : undeclared identifier") into { line, message }, lines in the user's file. */
export function parseGlslLog(log, offset = 0, maxLine = Infinity) {
  const out = [];
  for (const raw of String(log || "").split("\n")) {
    const l = raw.trim().replace(/\0/g, "");
    if (!l) continue;
    const m = /^(ERROR|WARNING):\s*\d+:(\d+):\s*(.*)$/.exec(l);
    if (m) {
      let line = +m[2] - offset;
      if (line < 1 || line > maxLine) line = Math.min(Math.max(1, line), Number.isFinite(maxLine) ? maxLine : line); // errors in the added lines point at the nearest real line
      out.push({ line, message: m[3].trim(), warning: m[1] === "WARNING" });
    } else if (!/^\d+ compilation errors?/i.test(l)) out.push({ line: 0, message: l, warning: false });
  }
  return out;
}

/** Texture inputs named in comments: `// iChannel0: images/noise.png`. */
export function channelsOf(src) {
  const out = {};
  for (const m of String(src).matchAll(/^[ \t]*\/\/\s*iChannel([0-3])\s*[:=]\s*(\S+)/gm)) out[m[1]] = m[2];
  return out;
}

/** The preview page. `textures` maps a channel number to a data URL. */
export function shaderPage({ src, path, textures = {} }) {
  const prep = prepareShader(src);
  const data = JSON.stringify({ frag: prep.frag, offset: prep.offset, lines: src.split("\n").length, path, textures }).replace(/</g, "\\u003c");
  return `<!doctype html><html><head><meta charset="utf-8"><title>${path.replace(/[<&]/g, "")}</title><style>
html,body{margin:0;height:100%;background:#000;overflow:hidden;font:12px system-ui,sans-serif;color:#ddd}
canvas{display:block;width:100%;height:100%;cursor:crosshair}
#bar{position:fixed;left:8px;bottom:8px;display:flex;gap:6px;align-items:center;padding:4px 6px;border-radius:7px;background:rgba(0,0,0,.55);backdrop-filter:blur(6px);opacity:.25;transition:opacity .15s}
body:hover #bar{opacity:1}
#bar button{font:inherit;color:#eee;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.18);border-radius:5px;padding:3px 8px;cursor:pointer}
#bar button:hover{background:rgba(255,255,255,.2)}
#info{font-variant-numeric:tabular-nums;min-width:120px}
#err{position:fixed;left:0;right:0;top:0;margin:0;padding:8px 10px;background:rgba(120,20,30,.88);color:#fff;font:12px ui-monospace,monospace;white-space:pre-wrap;display:none;max-height:40%;overflow:auto}
</style></head><body><canvas id="c"></canvas><pre id="err"></pre>
<div id="bar"><button id="pause" title="Pause or play (Space)">Pause</button><button id="restart" title="Start the clock from 0">Restart</button><button id="shot" title="Save this frame as a PNG in the project">Save PNG</button><span id="info"></span></div>
<script>
const D = ${data};
const post = (m) => parent.postMessage(Object.assign({ __dexna: 1 }, m), "*");
const cv = document.getElementById("c"), errBox = document.getElementById("err"), info = document.getElementById("info");
const gl = cv.getContext("webgl2", { preserveDrawingBuffer: true }) || cv.getContext("webgl", { preserveDrawingBuffer: true });
if (!gl) { errBox.style.display = "block"; errBox.textContent = "This browser has no WebGL, so shaders can't run here."; post({ type: "shader-problems", errors: [{ line: 0, message: "WebGL is not available in this browser" }], announce: true }); throw new Error("no WebGL"); }
const VS2 = "#version 300 es\\nin vec2 p;\\nvoid main(){gl_Position=vec4(p,0.,1.);}", VS1 = "attribute vec2 p;\\nvoid main(){gl_Position=vec4(p,0.,1.);}";
const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,3,-1,-1,3]), gl.STATIC_DRAW);
${parseGlslLog.toString()}
function compile(frag, offset, lines) {
  const v2 = /^\\s*#version\\s+300\\s+es/.test(frag);
  const mk = (type, s) => { const sh = gl.createShader(type); gl.shaderSource(sh, s); gl.compileShader(sh); return sh; };
  const fs = mk(gl.FRAGMENT_SHADER, frag);
  if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) { const log = gl.getShaderInfoLog(fs); gl.deleteShader(fs); return { errors: parseGlslLog(log, offset, lines) }; }
  const vs = mk(gl.VERTEX_SHADER, v2 ? VS2 : VS1);
  const pr = gl.createProgram(); gl.attachShader(pr, vs); gl.attachShader(pr, fs); gl.bindAttribLocation(pr, 0, "p"); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return { errors: [{ line: 0, message: "Link error: " + gl.getProgramInfoLog(pr) }] };
  const U = {}; for (const n of ["iResolution","iTime","iTimeDelta","iFrame","iMouse","iDate","iChannelResolution","u_time","u_resolution","u_mouse","time","resolution","mouse"]) U[n] = gl.getUniformLocation(pr, n);
  U.ch = [0,1,2,3].map((i) => gl.getUniformLocation(pr, "iChannel" + i));
  return { prog: pr, U, errors: parseGlslLog(gl.getShaderInfoLog(fs), offset, lines).filter((e) => e.warning) };
}
let P = null;
function load(frag, offset, lines, announce) {
  const r = compile(frag, offset, lines);
  if (r.prog) { if (P) gl.deleteProgram(P.prog); P = r; errBox.style.display = "none"; }
  else { errBox.style.display = "block"; errBox.textContent = r.errors.map((e) => (e.line ? "line " + e.line + ": " : "") + e.message).join("\\n") + (P ? "\\n(still showing the last version that compiled)" : ""); }
  post({ type: "shader-problems", errors: r.errors, announce, ok: !!r.prog });
}
// textures
const tex = [0,1,2,3].map(() => null), texSize = [0,1,2,3].map(() => [0, 0, 1]);
function blank(i) { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0,0,0,255])); tex[i] = t; }
for (let i = 0; i < 4; i++) blank(i);
for (const [k, url] of Object.entries(D.textures || {})) {
  const img = new Image();
  img.onload = () => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    const pow2 = (n) => (n & (n - 1)) === 0;
    if (gl instanceof WebGL2RenderingContext || (pow2(img.width) && pow2(img.height))) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT); }
    else { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); }
    tex[k] = t; texSize[k] = [img.width, img.height, 1];
  };
  img.src = url;
}
// clock and input
let t0 = performance.now(), paused = false, pauseAt = 0, frame = 0, last = 0, fpsT = 0, fpsN = 0, fps = 0;
const mouse = [0, 0, 0, 0];
const at = (e) => { const r = cv.getBoundingClientRect(), s = cv.width / r.width; return [(e.clientX - r.left) * s, (r.bottom - e.clientY) * s]; };
cv.addEventListener("pointerdown", (e) => { cv.setPointerCapture(e.pointerId); const [x, y] = at(e); mouse[0] = x; mouse[1] = y; mouse[2] = x; mouse[3] = y; });
cv.addEventListener("pointermove", (e) => { if (e.buttons) { const [x, y] = at(e); mouse[0] = x; mouse[1] = y; } });
const up = () => { mouse[2] = -Math.abs(mouse[2]); mouse[3] = -Math.abs(mouse[3]); };
cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
const now = () => ((paused ? pauseAt : performance.now()) - t0) / 1000;
function togglePause() { if (paused) { t0 += performance.now() - pauseAt; paused = false; } else { pauseAt = performance.now(); paused = true; } document.getElementById("pause").textContent = paused ? "Play" : "Pause"; }
document.getElementById("pause").onclick = togglePause;
document.getElementById("restart").onclick = () => { t0 = paused ? pauseAt : performance.now(); frame = 0; };
document.getElementById("shot").onclick = () => { draw(); post({ type: "shader-shot", data: cv.toDataURL("image/png") }); };
addEventListener("keydown", (e) => { if (e.key === " ") { e.preventDefault(); togglePause(); } });
addEventListener("message", (e) => { const m = e.data; if (m && m.dexnaShader) load(m.frag, m.offset, m.lines, false); });
function draw() {
  const dpr = Math.min(devicePixelRatio || 1, 2), w = Math.max(1, Math.round(cv.clientWidth * dpr)), h = Math.max(1, Math.round(cv.clientHeight * dpr));
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  gl.viewport(0, 0, w, h);
  if (!P) { gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); return; }
  const t = now(), U = P.U, d = new Date();
  gl.useProgram(P.prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  if (U.iResolution) gl.uniform3f(U.iResolution, w, h, 1);
  if (U.iTime) gl.uniform1f(U.iTime, t);
  if (U.iTimeDelta) gl.uniform1f(U.iTimeDelta, Math.max(0, t - last));
  if (U.iFrame) gl.uniform1i(U.iFrame, frame);
  if (U.iMouse) gl.uniform4f(U.iMouse, mouse[0], mouse[1], mouse[2], mouse[3]);
  if (U.iDate) gl.uniform4f(U.iDate, d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds() + d.getMilliseconds() / 1000);
  if (U.iChannelResolution) gl.uniform3fv(U.iChannelResolution, new Float32Array(texSize.flat()));
  for (const n of ["u_time", "time"]) if (U[n]) gl.uniform1f(U[n], t);
  for (const n of ["u_resolution", "resolution"]) if (U[n]) gl.uniform2f(U[n], w, h);
  for (const n of ["u_mouse", "mouse"]) if (U[n]) gl.uniform2f(U[n], mouse[0], mouse[1]);
  for (let i = 0; i < 4; i++) if (U.ch[i]) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex[i]); gl.uniform1i(U.ch[i], i); }
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  last = t;
}
function loop(ts) {
  if (!paused || frame === 0) { draw(); if (!paused) frame++; }
  fpsN++; if (ts - fpsT > 500) { fps = Math.round(fpsN * 1000 / (ts - fpsT)); fpsT = ts; fpsN = 0; }
  info.textContent = now().toFixed(2) + " s  " + (paused ? "paused" : fps + " fps") + "  " + cv.width + "×" + cv.height;
  requestAnimationFrame(loop);
}
load(D.frag, D.offset, D.lines, true);
requestAnimationFrame(loop);
</script></body></html>`;
}
