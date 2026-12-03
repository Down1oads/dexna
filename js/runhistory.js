// Run History: every run's output is kept (the latest 60 per project) with how it ended and how long it took,
// so you can look back at it, run it again, and compare the output of two runs to see what changed.

const DB = "dexna-runs", STORE = "runs", KEEP = 60, MAX_OUT = 60000;
let dbp = null;
const open = () => (dbp ||= new Promise((resolve, reject) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => { const s = r.result.createObjectStore(STORE, { keyPath: "id" }); s.createIndex("project", "project"); };
  r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error);
}));
const memory = new Map();
async function tx(mode, fn) {
  try { const d = await open(); return await new Promise((resolve, reject) => { const t = d.transaction(STORE, mode), out = fn(t.objectStore(STORE)); t.oncomplete = () => resolve(out?.result); t.onerror = () => reject(t.error); }); }
  catch (_) { return undefined; }
}
export const store = {
  async list(project) { const r = await tx("readonly", (s) => s.index("project").getAll(project)); return (r ?? [...memory.values()].filter((x) => x.project === project)).sort((a, b) => b.start - a.start); },
  async put(x) { memory.set(x.id, x); await tx("readwrite", (s) => s.put(x)); },
  async del(id) { memory.delete(id); await tx("readwrite", (s) => s.delete(id)); },
};
const ansi = (s) => s.replace(/\x1b\[[0-9;?]*[A-Za-z]|\x1bc/g, "");
/** What a run separator line says: { what, path } or null when the line is not the start of a run. Exported for tests. */
export function parseStart(text) {
  const label = text.trim().replace(/ at [\d:., APMapm]+$/, "").trim();
  const m = /^(Running tests|Running with coverage|Running|Debugging|Recording|Profiling|Previewing)\s*(.*?)(?: \([^)]*\))?$/i.exec(label);
  if (!m) return null;
  return { what: m[1], path: /^tests?$/i.test(m[1].split(" ")[1] || "") ? "" : (m[2] || "").split(/\s+/)[0] || "", label };
}

export function createRunHistory(A) {
  const { h, toast } = A;
  let cur = null, unlisten = null;
  const newId = () => "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

  async function finish(status, secs) {
    if (!cur) return; const r = cur; cur = null;
    r.status = status; r.secs = secs ?? (Date.now() - r.start) / 1000;
    if (r.out.length > MAX_OUT) r.out = r.out.slice(0, MAX_OUT) + "\n… (the output was longer, only the start is kept)";
    await store.put(r);
    const all = await store.list(r.project); for (const x of all.slice(KEEP)) await store.del(x.id);
  }
  function listen(kind, text, cls) {
    if (!A.project) return;
    if (kind === "sep") {
      const s = parseStart(text); if (!s) return;
      if (cur) finish("stopped");
      cur = { id: newId(), project: A.project.id, path: s.path, label: s.label, what: s.what, start: Date.now(), out: "" };
    } else if (kind === "out" && cur) { if (cur.out.length < MAX_OUT + 2000) cur.out += ansi(String(text)); }
    else if (kind === "sys" && cur) {
      const t = String(text), secs = (/in ([\d.]+)s/.exec(t) || /after ([\d.]+)s/.exec(t) || [])[1];
      if (/^Process finished/.test(t)) finish("ok", secs ? +secs : undefined);
      else if (/^Process exited with an error/.test(t)) finish("failed", secs ? +secs : undefined);
      else if (/^Stopped/.test(t)) finish("stopped");
      else cur.out += ansi(t) + "\n";
    }
  }
  function onEditorReady() { unlisten?.(); unlisten = A.terminal?.listen?.(listen); }

  async function show(onlyPath = null) {
    if (!A.project) return;
    let runs = await store.list(A.project.id), sel = runs[0]?.id || null, mark = null, filter = onlyPath;
    const left = h("div", { class: "rh-list" }), right = h("div", { class: "rh-detail" });
    const secsLabel = (r) => (r.secs == null ? "" : r.secs < 10 ? r.secs.toFixed(2) + " s" : Math.round(r.secs) + " s");
    const draw = () => {
      const shown = runs.filter((r) => !filter || r.path === filter);
      const files = [...new Set(runs.map((r) => r.path).filter(Boolean))];
      left.replaceChildren(
        h("select", { class: "rh-filter", onchange: (e) => { filter = e.target.value || null; draw(); } }, h("option", { value: "" }, "All files"), ...files.map((p) => h("option", { value: p, selected: p === filter }, p))),
        ...(shown.length ? shown.map((r) => h("button", { class: "rh-item" + (r.id === sel ? " active" : ""), onclick: () => { sel = r.id; draw(); } },
          h("span", { class: "rh-dot " + (r.status || "stopped") }), h("div", { class: "rh-item-t" }, h("div", { class: "rh-item-n" }, r.label || r.path || r.what, mark === r.id ? h("span", { class: "lv-tag" }, "marked") : null), h("div", { class: "muted small" }, `${A.ago(r.start)} · ${secsLabel(r)}${r.status === "failed" ? " · failed" : ""}`)))) : [h("div", { class: "muted small pad" }, "No runs yet. Run a file and it shows up here.")]));
      const r = runs.find((x) => x.id === sel);
      if (!r) { right.replaceChildren(h("div", { class: "muted pad" }, "Pick a run on the left.")); return; }
      const prev = runs.filter((x) => x.path === r.path && x.start < r.start)[0];
      const diff = (a, b) => A.showDiff({ original: a.out, modified: b.out, language: "plaintext", title: `Output of ${b.path || b.label}: ${new Date(a.start).toLocaleTimeString()} ↔ ${new Date(b.start).toLocaleTimeString()}`, originalLabel: `Run at ${new Date(a.start).toLocaleTimeString()}${a.status === "failed" ? " (failed)" : ""}`, modifiedLabel: `Run at ${new Date(b.start).toLocaleTimeString()}${b.status === "failed" ? " (failed)" : ""}` });
      const marked = mark && mark !== r.id ? runs.find((x) => x.id === mark) : null;
      right.replaceChildren(
        h("div", { class: "rh-title" }, r.label || r.path, h("span", { class: "muted small" }, `  ${new Date(r.start).toLocaleString()}, ${secsLabel(r)}, ${r.status === "ok" ? "finished" : r.status === "failed" ? "failed" : "stopped"}`)),
        h("pre", { class: "rh-out" }, r.out || "(no output)"),
        h("div", { class: "rh-acts" },
          r.path && A.currentFiles()[r.path] != null ? h("button", { class: "btn primary", onclick: () => { A.closeModal(); A.runFile(r.path); } }, "Run again") : null,
          prev ? h("button", { class: "btn", title: "What the output looks like now compared with the run before it", onclick: () => diff(prev, r) }, "Compare with the run before") : null,
          marked ? h("button", { class: "btn", onclick: () => (marked.start < r.start ? diff(marked, r) : diff(r, marked)) }, `Compare with the marked run`) : h("button", { class: "btn", title: "Mark this run, then pick another and compare the two", onclick: () => { mark = mark === r.id ? null : r.id; draw(); } }, mark === r.id ? "Unmark" : "Mark to compare"),
          h("button", { class: "btn", onclick: async (e) => { try { await navigator.clipboard.writeText(r.out); e.currentTarget.textContent = "Copied"; } catch (_) {} } }, "Copy output"),
          h("button", { class: "btn", onclick: async () => { await store.del(r.id); runs = await store.list(A.project.id); sel = runs[0]?.id || null; draw(); } }, "Delete")));
    };
    A.openModal(h("div", { class: "modal rh-modal" }, h("div", { class: "modal-head" }, "Run history"),
      h("div", { class: "modal-body rh-body" }, left, right),
      h("div", { class: "modal-foot" }, h("button", { class: "btn", onclick: async () => { for (const r of runs) await store.del(r.id); runs = []; sel = null; draw(); } }, "Clear history"), h("button", { class: "btn primary", onclick: () => A.closeModal() }, "Close"))));
    draw();
  }
  const commands = [
    { id: "run-history", label: "Run History: Show Past Runs and Compare Output", cat: "Run", run: () => show() },
    { id: "run-history-file", label: "Run History: Runs of This File", cat: "Run", run: () => show(A.currentPath()) },
  ];
  return { commands, onEditorReady, show, flush: () => finish("stopped") };
}
