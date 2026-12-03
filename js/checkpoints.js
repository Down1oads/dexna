// Checkpoints: save the whole project under a name ("before the refactor"), see exactly what has changed since,
// look at the difference in any file, and put back one file or everything. Restoring always saves a safety
// checkpoint first, so it can be undone. Checkpoints are kept in this browser, apart from the project itself.

const DB = "dexna-checkpoints", STORE = "cp", KEEP = 40;
let dbp = null;
const open = () => (dbp ||= new Promise((resolve, reject) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => { const s = r.result.createObjectStore(STORE, { keyPath: "id" }); s.createIndex("project", "project"); };
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
}));
const memory = new Map(); // when IndexedDB is not available
async function tx(mode, fn) {
  try {
    const d = await open();
    return await new Promise((resolve, reject) => { const t = d.transaction(STORE, mode), out = fn(t.objectStore(STORE)); t.oncomplete = () => resolve(out?.result); t.onerror = () => reject(t.error); });
  } catch (_) { return undefined; }
}
export const store = {
  async list(project) { const r = await tx("readonly", (s) => s.index("project").getAll(project)); return (r ?? [...memory.values()].filter((c) => c.project === project)).sort((a, b) => b.time - a.time); },
  async put(c) { memory.set(c.id, c); await tx("readwrite", (s) => s.put(c)); },
  async del(id) { memory.delete(id); await tx("readwrite", (s) => s.delete(id)); },
};

/** What differs between a saved set of files and the current ones: { changed, added (new since), deleted (gone since) }. Exported for tests. */
export function compareFiles(then, now) {
  const changed = [], added = [], deleted = [];
  for (const [p, t] of Object.entries(then)) { if (now[p] == null) deleted.push(p); else if (now[p] !== t) changed.push(p); }
  for (const p of Object.keys(now)) if (then[p] == null) added.push(p);
  return { changed: changed.sort(), added: added.sort(), deleted: deleted.sort() };
}

export function createCheckpoints(A) {
  const { h, toast } = A;
  let lastAuto = Date.now(), dirtySince = false;
  const newId = () => "cp" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const stamp = () => new Date().toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

  async function save(name, { auto = false, silent = false } = {}) {
    if (!A.project) return null;
    A.commitDirty?.();
    const c = { id: newId(), project: A.project.id, name: (name || "").trim() || `Checkpoint ${stamp()}`, time: Date.now(), auto, files: { ...A.currentFiles() } };
    await store.put(c);
    const all = await store.list(c.project);
    const autos = all.filter((x) => x.auto);
    for (const x of autos.slice(10)) await store.del(x.id); // automatic ones: the latest ten
    for (const x of all.filter((y) => !y.auto).slice(KEEP)) await store.del(x.id);
    if (!silent) toast(`Saved checkpoint "${c.name}" (${Object.keys(c.files).length} files)`, "ok");
    dirtySince = false; lastAuto = Date.now();
    return c;
  }
  /** Puts files back. paths: the files to restore; null means the whole project, which also removes files made since. */
  async function restore(c, paths) {
    const now = A.currentFiles(), diff = compareFiles(c.files, now);
    const todo = paths || [...diff.changed, ...diff.deleted];
    await save(`Before restoring "${c.name}"`, { auto: true, silent: true });
    const write = {}, remove = [];
    for (const p of todo) { if (c.files[p] != null) write[p] = c.files[p]; else if (now[p] != null) remove.push(p); }
    if (!paths) for (const p of diff.added) remove.push(p);
    if (Object.keys(write).length) A.writeFiles(write);
    if (remove.length) A.removeFiles(remove);
    toast(`Restored ${Object.keys(write).length + remove.length} file${Object.keys(write).length + remove.length === 1 ? "" : "s"} from "${c.name}". The state before is saved as a checkpoint too.`, "ok", 6000);
  }

  async function show() {
    if (!A.project) return;
    A.commitDirty?.();
    let list = await store.list(A.project.id), sel = list[0]?.id || null;
    const left = h("div", { class: "cp-list" }), right = h("div", { class: "cp-detail" });
    const draw = () => {
      left.replaceChildren(...(list.length ? list.map((c) => {
        const d = compareFiles(c.files, A.currentFiles()), n = d.changed.length + d.added.length + d.deleted.length;
        return h("button", { class: "cp-item" + (c.id === sel ? " active" : ""), onclick: () => { sel = c.id; draw(); } },
          h("div", { class: "cp-name" }, c.name, c.auto ? h("span", { class: "lv-tag" }, "auto") : null),
          h("div", { class: "muted small" }, `${new Date(c.time).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })} · ${n ? `${n} change${n === 1 ? "" : "s"} since` : "same as now"}`));
      }) : [h("div", { class: "muted small pad" }, "No checkpoints yet. Save one before a big change: Checkpoint: Save Project Snapshot.")]));
      const c = list.find((x) => x.id === sel);
      if (!c) { right.replaceChildren(h("div", { class: "muted pad" }, "Pick a checkpoint on the left to see what has changed since.")); return; }
      const now = A.currentFiles(), d = compareFiles(c.files, now);
      const row = (p, kind, label) => h("div", { class: "cp-file" },
        h("span", { class: "cp-mark " + kind }, label), h("span", { class: "cp-path", title: p }, p),
        kind === "changed" ? h("button", { class: "btn sm", title: "See what changed", onclick: () => A.showDiff({ original: c.files[p], modified: now[p], language: A.langOf(p), path: p, title: `${p}: checkpoint "${c.name}" ↔ now`, originalLabel: `Checkpoint ${c.name}`, modifiedLabel: "Now" }) }, "Diff") : null,
        h("button", { class: "btn sm", title: kind === "added" ? "Delete this file, as it was not in the checkpoint" : "Put this file back as it was", onclick: async () => { await restore(c, [p]); list = await store.list(A.project.id); draw(); } }, kind === "added" ? "Delete" : "Restore"));
      const total = d.changed.length + d.added.length + d.deleted.length;
      right.replaceChildren(
        h("div", { class: "cp-title" }, c.name, h("span", { class: "muted small" }, `  ${Object.keys(c.files).length} files, saved ${A.ago(c.time)}`)),
        total ? null : h("div", { class: "muted pad" }, "Nothing has changed since this checkpoint."),
        ...d.changed.map((p) => row(p, "changed", "M")), ...d.added.map((p) => row(p, "added", "A")), ...d.deleted.map((p) => row(p, "deleted", "D")),
        total ? h("div", { class: "muted small cp-key" }, "M changed since, A new since (not in the checkpoint), D deleted since") : null,
        h("div", { class: "cp-acts" },
          h("button", { class: "btn primary", disabled: !total, onclick: async () => { if (!(await A.confirmDialog({ title: "Restore the whole project", message: `Put the project back as it was at "${c.name}"? That changes ${d.changed.length} file${d.changed.length === 1 ? "" : "s"}, brings back ${d.deleted.length} and deletes ${d.added.length} that came after. The current state is saved as a checkpoint first.`, okLabel: "Restore" }))) { show(); return; } await restore(c, null); show(); } }, "Restore everything"),
          h("button", { class: "btn", onclick: async () => { const n = await A.promptDialog({ title: "Rename checkpoint", value: c.name, okLabel: "Rename" }); if (n?.trim()) { c.name = n.trim(); await store.put(c); } show(); } }, "Rename"),
          h("button", { class: "btn", onclick: async () => { await store.del(c.id); list = await store.list(A.project.id); sel = list[0]?.id || null; draw(); } }, "Delete")));
    };
    A.openModal(h("div", { class: "modal cp-modal" }, h("div", { class: "modal-head" }, "Checkpoints"),
      h("div", { class: "modal-body cp-body" }, left, right),
      h("div", { class: "modal-foot" }, h("button", { class: "btn", onclick: async () => { const n = await A.promptDialog({ title: "Save a checkpoint", message: "A name that says what state this is, like \"before the refactor\".", placeholder: "Checkpoint name", okLabel: "Save" }); if (n !== undefined && n !== null) await save(n); show(); } }, "Save a checkpoint now"), h("button", { class: "btn primary", onclick: () => A.closeModal() }, "Close"))));
    draw();
  }

  /** With the setting on, a checkpoint is saved after half an hour of editing. */
  function onFilesChanged() {
    dirtySince = true;
    if (!A.settings.autoCheckpoint || Date.now() - lastAuto < 30 * 60 * 1000) return;
    lastAuto = Date.now(); save(`Automatic, ${stamp()}`, { auto: true, silent: true });
  }
  const commands = [
    { id: "cp-save", label: "Checkpoint: Save Project Snapshot…", cat: "Checkpoint", run: async () => { const n = await A.promptDialog({ title: "Save a checkpoint", message: "A name that says what state this is, like \"before the refactor\". Everything in the project is saved, and you can compare with it or restore it later.", placeholder: "Checkpoint name", okLabel: "Save" }); if (n !== undefined && n !== null) save(n); } },
    { id: "cp-show", label: "Checkpoint: Show, Compare and Restore…", cat: "Checkpoint", run: show },
  ];
  return { commands, onFilesChanged, save, restore, show };
}
