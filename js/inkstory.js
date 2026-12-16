// Ink interactive stories: a page that compiles the project's .ink files with inkjs and plays the
// story with choices, Back and Restart. Compile errors go back to Dexna with their file and line.

/** Errors from the ink compiler as { file, line, message, warning }. */
export function parseInkErrors(list, entry) {
  return list.map((raw) => {
    const m = /^(ERROR|WARNING|TODO|RUNTIME ERROR|RUNTIME WARNING):\s*(?:'([^']+)'\s+)?(?:line\s+(\d+):\s*)?([\s\S]*)$/.exec(raw);
    if (!m) return { file: entry, line: 0, message: raw, warning: false };
    return { file: m[2] || entry, line: m[3] ? +m[3] : 0, message: m[4], warning: /WARNING|TODO/.test(m[1]) };
  });
}

export function inkPage({ files, entry, inkjs, title = "Story" }) {
  const data = JSON.stringify({ files, entry }).replace(/</g, "\\u003c").replace(/[\u2028\u2029]/g, (c) => "\\u" + c.charCodeAt(0).toString(16));
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title.replace(/[<&]/g, "")}</title>
<style>
:root{color-scheme:light dark;--bg:#faf8f4;--fg:#26231f;--muted:#7b746a;--line:#e4ded3;--accent:#8a4b1f;--choice:#fff}
@media (prefers-color-scheme:dark){:root{--bg:#1b1a18;--fg:#e9e4da;--muted:#9c958a;--line:#36332e;--accent:#e0a36f;--choice:#24221f}}
html,body{margin:0;background:var(--bg);color:var(--fg)}
body{font:17px/1.65 Georgia,"Iowan Old Style","Palatino Linotype",serif}
header{position:sticky;top:0;display:flex;gap:8px;align-items:center;padding:8px 16px;background:var(--bg);border-bottom:1px solid var(--line);font:13px system-ui,sans-serif;z-index:1}
header .sp{flex:1;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
header button{font:inherit;padding:3px 10px;border-radius:5px;border:1px solid var(--line);background:var(--choice);color:var(--fg);cursor:pointer}
header button:disabled{opacity:.45;cursor:default}
main{max-width:36em;margin:0 auto;padding:20px 20px 60px}
p{margin:0 0 .9em;animation:in .35s ease both}
@keyframes in{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){p,.choices{animation:none}}
.tags{display:block;font:12px system-ui,sans-serif;color:var(--muted);margin-top:-.6em;margin-bottom:.9em}
.choices{display:flex;flex-direction:column;gap:8px;margin:1.2em 0;animation:in .35s ease both}
.choices button{font:inherit;text-align:left;padding:9px 14px;border-radius:8px;border:1px solid var(--line);background:var(--choice);color:var(--fg);cursor:pointer}
.choices button:hover,.choices button:focus-visible{border-color:var(--accent);outline:none}
.picked{color:var(--muted);font-style:italic}
.end{font:13px system-ui,sans-serif;color:var(--muted);text-align:center;margin-top:2em}
.err{font:13px/1.5 ui-monospace,Menlo,Consolas,monospace;color:#c0392b;white-space:pre-wrap;background:rgba(192,57,43,.08);border-radius:6px;padding:10px 12px}
details{font:13px system-ui,sans-serif;color:var(--muted);margin-top:2em}
details table{border-collapse:collapse;margin-top:6px}
details td{padding:2px 12px 2px 0;font-family:ui-monospace,Menlo,Consolas,monospace}
</style></head><body>
<header><button id="back" disabled title="Undo the last choice">Back</button><button id="restart">Restart</button><span class="sp" id="where"></span></header>
<main id="story"><p class="picked">Loading the ink compiler…</p></main>
<script src="${inkjs}"></script>
<script>
const D = ${data};
const send = (m) => parent.postMessage(Object.assign({ __dexna: 1 }, m), "*");
const main = document.getElementById("story");
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
let story = null, history = [];
function compile() {
  if (!window.inkjs) { main.innerHTML = ""; main.append(el("div", "err", "The ink compiler could not be loaded. Check the internet connection and run the story again.")); send({ type: "error", text: "Could not load inkjs" }); return; }
  const errors = [];
  const fh = { ResolveInkFilename: (f) => f, LoadInkFileContents: (f) => { if (f in D.files) return D.files[f]; throw new Error("INCLUDE " + f + ": there is no such file in the project"); } };
  try {
    const c = new inkjs.Compiler(D.files[D.entry], new inkjs.CompilerOptions(D.entry, [], false, (m) => errors.push(m), fh));
    story = c.Compile();
  } catch (e) { if (!errors.length) errors.push("ERROR: " + e.message); }
  send({ type: "ink-problems", errors });
  const hard = errors.filter((e) => !/^(WARNING|TODO)/.test(e));
  if (hard.length || !story) { main.innerHTML = ""; main.append(el("div", "err", hard.join("\\n"))); return; }
  story.onError = (msg) => { main.append(el("div", "err", msg)); send({ type: "error", text: msg }); };
  history = [];
  main.innerHTML = "";
  play();
}
function vars() {
  const d = el("details"), s = el("summary", null, "Variables"), t = el("table");
  d.append(s, t);
  let names = [];
  try { names = [...story.variablesState._globalVariables.keys()]; } catch (_) { return null; }
  for (const name of names) {
    const v = story.variablesState[name], tr = el("tr");
    tr.append(el("td", null, name), el("td", null, typeof v === "string" ? JSON.stringify(v) : String(v)));
    t.append(tr);
  }
  return t.children.length ? d : null;
}
function play() {
  for (const old of main.querySelectorAll(".choices, details, .end")) old.remove();
  let first = null;
  while (story.canContinue) {
    const text = story.Continue();
    if (story.currentErrors?.length) break;
    if (text.trim()) { const p = el("p", null, text.trim()); main.append(p); first ||= p; }
    if (story.currentTags.length) main.append(el("span", "tags", "# " + story.currentTags.join("  # ")));
  }
  const path = story.state.currentPathString || "";
  document.getElementById("where").textContent = path ? "at " + path.split(".")[0] : "";
  if (story.currentChoices.length) {
    const box = el("div", "choices");
    story.currentChoices.forEach((c, i) => {
      const b = el("button", null, c.text);
      b.onclick = () => {
        history.push({ state: story.state.toJson(), html: main.innerHTML });
        box.replaceWith(el("p", "picked", c.text));
        story.ChooseChoiceIndex(i);
        document.getElementById("back").disabled = false;
        play();
      };
      box.append(b);
    });
    main.append(box);
  } else main.append(el("div", "end", "The end. Restart to play again."));
  const v = vars(); if (v) main.append(v);
  (first || main.lastElementChild)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
}
document.getElementById("restart").onclick = () => { if (!story) return compile(); story.ResetState(); history = []; main.innerHTML = ""; document.getElementById("back").disabled = true; play(); };
document.getElementById("back").onclick = () => {
  const h = history.pop(); if (!h) return;
  story.state.LoadJson(h.state); main.innerHTML = h.html;
  document.getElementById("back").disabled = !history.length;
  play();
};
compile();
<\/script></body></html>`;
}
