// Branches, merging and stashes for the local Source Control. A branch is a name pointing at a commit; switching
// makes the files match that commit, and merging combines two branches line by line (like git's three-way merge).
// When both sides changed the same lines the file gets conflict markers, which the Merge Conflict buttons resolve.
import { diffLines } from "./diff.js";

/** Three-way merge of text. Returns { text, conflicts } where conflicts is how many blocks need a decision. */
export function merge3(base, ours, theirs, labels = { ours: "HEAD", theirs: "incoming" }) {
  if (ours === theirs) return { text: ours, conflicts: 0 };
  if (ours === base) return { text: theirs, conflicts: 0 };
  if (theirs === base) return { text: ours, conflicts: 0 };
  const B = base.split("\n"), O = ours.split("\n"), T = theirs.split("\n");
  const ha = diffLines(B, O), hb = diffLines(B, T);
  const out = []; let pos = 0, i = 0, j = 0, conflicts = 0;
  const end = (h) => h.aStart + h.aLen;
  const apply = (hunks, side, from, to) => { const r = []; let p = from; for (const h of hunks) { r.push(...B.slice(p, h.aStart), ...side.slice(h.bStart, h.bStart + h.bLen)); p = end(h); } r.push(...B.slice(p, to)); return r; };
  while (i < ha.length || j < hb.length) {
    const a = ha[i], b = hb[j];
    const overlap = a && b && a.aStart <= end(b) && b.aStart <= end(a);
    if (!overlap) {
      const takeA = a && (!b || end(a) < b.aStart || (a.aStart < b.aStart && end(a) <= b.aStart));
      const h = takeA ? a : b, side = takeA ? O : T;
      out.push(...B.slice(pos, h.aStart), ...side.slice(h.bStart, h.bStart + h.bLen)); pos = end(h);
      if (takeA) i++; else j++;
      continue;
    }
    // grow the region while hunks from either side touch it
    let start = Math.min(a.aStart, b.aStart), stop = Math.max(end(a), end(b)), i2 = i + 1, j2 = j + 1;
    for (let grew = true; grew;) {
      grew = false;
      while (i2 < ha.length && ha[i2].aStart <= stop) { stop = Math.max(stop, end(ha[i2])); i2++; grew = true; }
      while (j2 < hb.length && hb[j2].aStart <= stop) { stop = Math.max(stop, end(hb[j2])); j2++; grew = true; }
    }
    const mine = apply(ha.slice(i, i2), O, start, stop), theirsPart = apply(hb.slice(j, j2), T, start, stop);
    out.push(...B.slice(pos, start));
    if (mine.join("\n") === theirsPart.join("\n")) out.push(...mine);
    else { conflicts++; out.push(`<<<<<<< ${labels.ours}`, ...mine, "=======", ...theirsPart, `>>>>>>> ${labels.theirs}`); }
    pos = stop; i = i2; j = j2;
  }
  out.push(...B.slice(pos));
  return { text: out.join("\n"), conflicts };
}

/** Everything reachable from commit id through parents (and merge parents), as a Set of ids. */
export function ancestors(byId, id) {
  const seen = new Set(), todo = [id];
  while (todo.length) { const x = todo.pop(); if (!x || seen.has(x)) continue; seen.add(x); const c = byId(x); if (c) todo.push(c.parent, c.parent2); }
  return seen;
}
/** The newest commit both a and b come from, or null when their histories never met. */
export function mergeBase(byId, a, b) {
  const mine = ancestors(byId, a); let best = null;
  for (const id of ancestors(byId, b)) if (mine.has(id)) { const c = byId(id); if (c && (!best || c.time > best.time)) best = c; }
  return best;
}
/** Merge file sets. Returns { files, conflicted: [paths], deleted: [paths with delete/modify trouble] }. */
export function mergeFiles(base, ours, theirs, labels) {
  const files = {}, conflicted = [], deletedConflict = [];
  for (const p of new Set([...Object.keys(base), ...Object.keys(ours), ...Object.keys(theirs)])) {
    const b = base[p], o = ours[p], t = theirs[p];
    if (o === t) { if (o !== undefined) files[p] = o; continue; }
    if (o === b) { if (t !== undefined) files[p] = t; continue; }
    if (t === b) { if (o !== undefined) files[p] = o; continue; }
    if (o === undefined || t === undefined) { files[p] = o ?? t; deletedConflict.push(p); continue; }
    const r = merge3(b ?? "", o, t, labels);
    files[p] = r.text; if (r.conflicts) conflicted.push(p);
  }
  return { files, conflicted, deletedConflict };
}

export function createBranches(A, scm) {
  const { toast } = A;
  const cur = () => scm.meta().branch;
  const tips = () => Object.entries(scm.meta().branches);
  const dirty = () => scm.changes();
  const when = (id) => { const c = scm.byId(id); return c ? `${A.ago(c.time)}: ${c.message}` : ""; };

  async function stashNow(name) {
    const ch = dirty(); if (!ch.length) return null;
    const now = A.currentFiles(), files = {};
    for (const c of ch) files[c.path] = c.status === "D" ? null : now[c.path];
    const m = scm.meta(), entry = { id: Date.now().toString(36), name: name || `On ${cur()}`, time: Date.now(), branch: cur(), files };
    m.stashes.unshift(entry);
    await scm.discard(ch.map((c) => c.path), { ask: false });
    A.persist?.();
    return entry;
  }
  async function ensureClean(why) {
    if (!dirty().length) return true;
    const ok = await A.confirmDialog({ title: "You have changes", message: `${why} needs a clean project. Put your ${dirty().length} change${dirty().length === 1 ? "" : "s"} in a stash first? You can bring them back with Git: Apply Stash.`, okLabel: "Stash and continue" });
    if (!ok) return false;
    await stashNow(`Before ${why.toLowerCase()}`); return true;
  }

  async function create() {
    if (!scm.head) return toast("Make a first commit before creating a branch.", "info");
    const name = (await A.promptDialog({ title: "Create a branch", message: `Starts from where ${cur()} is now, and switches to it.`, placeholder: "feature-name", okLabel: "Create branch" }))?.trim();
    if (!name) return;
    if (!/^[\w./-]+$/.test(name)) return toast("Use letters, numbers, - _ . and / in a branch name.", "warn");
    if (scm.meta().branches[name]) return toast(`There is already a branch called ${name}.`, "warn");
    const m = scm.meta(); m.branch = name; scm.setBranch(name, scm.head.id);
    toast(`Switched to a new branch ${name}`, "ok");
  }
  async function switchTo(name) {
    if (name === cur()) return;
    if (!(await ensureClean("Switching branches"))) return;
    const c = scm.byId(scm.meta().branches[name]); if (!c) return toast("That branch has no commits.", "warn");
    scm.checkout(c, name); toast(`Switched to ${name}`, "ok");
  }
  function pickBranch(placeholder, filter, run) {
    const list = tips().filter(([n]) => filter(n));
    if (!list.length) return toast("There is no other branch to choose. Create one with Git: Create Branch.", "info");
    A.quickPick({ placeholder, source: (q) => list.filter(([n]) => !q || A.fuzzy(q, n)).map(([n, id]) => ({ label: n, desc: when(id), run: () => run(n) })) });
  }
  async function merge(name) {
    const m = scm.meta(); if (m.merging) return toast("A merge is already in progress. Resolve the conflicts and commit first.", "warn");
    const ours = scm.head, theirs = scm.byId(m.branches[name]);
    if (!ours || !theirs) return toast("Both branches need a commit.", "warn");
    if (ours.id === theirs.id || ancestors(scm.byId, ours.id).has(theirs.id)) return toast(`${cur()} already has everything from ${name}.`, "info");
    if (!(await ensureClean("Merging"))) return;
    if (ancestors(scm.byId, theirs.id).has(ours.id)) { scm.checkout(theirs, cur()); scm.setBranch(cur(), theirs.id); return toast(`Fast-forwarded ${cur()} to ${name}`, "ok"); }
    const base = mergeBase(scm.byId, ours.id, theirs.id);
    const r = mergeFiles(base?.files || {}, ours.files, theirs.files, { ours: cur(), theirs: name });
    const now = A.currentFiles(), write = {};
    for (const [p, t] of Object.entries(r.files)) if (now[p] !== t) write[p] = t;
    if (Object.keys(write).length) A.writeFiles(write);
    const gone = Object.keys(now).filter((p) => !(p in r.files)); if (gone.length) A.removeFiles(gone);
    m.merging = theirs.id; A.persist?.();
    const trouble = [...r.conflicted, ...r.deletedConflict];
    if (trouble.length) {
      scm.render();
      toast(`Merging ${name} into ${cur()}: ${r.conflicted.length ? `${r.conflicted.length} file${r.conflicted.length === 1 ? " has" : "s have"} conflicts` : ""}${r.deletedConflict.length ? `${r.conflicted.length ? " and " : ""}${r.deletedConflict.length} deleted on one side (kept)` : ""}. Fix them (the buttons above each conflict help), then commit.`, "warn", 9000);
      if (r.conflicted[0]) A.openFile(r.conflicted[0]);
      return;
    }
    if (!dirty().length) { m.merging = null; scm.setBranch(cur(), theirs.id); return toast(`Merged ${name}: nothing to change in the files`, "ok"); }
    scm.setMessage(`Merge branch '${name}' into ${cur()}`); await scm.commit();
  }
  async function del(name) {
    if (name === cur()) return;
    const m = scm.meta(), tip = m.branches[name], merged = ancestors(scm.byId, scm.head?.id).has(tip);
    if (!merged && !(await A.confirmDialog({ title: `Delete ${name}?`, message: `${name} has commits that are not in ${cur()}. They stay in History, but the branch name goes.`, okLabel: "Delete branch" }))) return;
    delete m.branches[name]; A.persist?.(); toast(`Deleted branch ${name}`, "ok");
  }
  async function stash() {
    if (!dirty().length) return toast("There are no changes to stash.", "info");
    const name = await A.promptDialog({ title: "Stash changes", message: "Sets your uncommitted changes aside and gives you back the last commit.", placeholder: `On ${cur()}`, okLabel: "Stash" });
    if (name === null || name === undefined) return;
    const e = await stashNow(name.trim() || undefined); if (e) toast(`Stashed ${Object.keys(e.files).length} file${Object.keys(e.files).length === 1 ? "" : "s"}`, "ok");
  }
  function pickStash(placeholder, run) {
    const list = scm.meta().stashes; if (!list.length) return toast("There are no stashes.", "info");
    A.quickPick({ placeholder, source: (q) => list.filter((s) => !q || A.fuzzy(q, s.name)).map((s) => ({ label: s.name, desc: `${A.ago(s.time)}, ${Object.keys(s.files).length} file${Object.keys(s.files).length === 1 ? "" : "s"}, from ${s.branch}`, run: () => run(s) })) });
  }
  function apply(s, drop) {
    const now = A.currentFiles(), clash = Object.keys(s.files).filter((p) => now[p] !== undefined && s.files[p] !== null && now[p] !== s.files[p] && scm.changes().some((c) => c.path === p));
    const write = {}, remove = [];
    for (const [p, t] of Object.entries(s.files)) { if (t === null) remove.push(p); else write[p] = t; }
    A.writeFiles(write); if (remove.length) A.removeFiles(remove);
    if (drop) { const m = scm.meta(); m.stashes = m.stashes.filter((x) => x !== s); A.persist?.(); }
    scm.render();
    toast(`${drop ? "Applied and removed" : "Applied"} stash "${s.name}"${clash.length ? `. ${clash.length} file${clash.length === 1 ? " was" : "s were"} overwritten` : ""}`, "ok", 4000);
  }
  async function dropStash(s) { const m = scm.meta(); m.stashes = m.stashes.filter((x) => x !== s); A.persist?.(); toast("Stash dropped", "ok"); }
  function showCurrent() {
    const m = scm.meta(), names = Object.keys(m.branches);
    toast(`On ${m.branch}${m.merging ? " (merging, commit when the conflicts are fixed)" : ""}. Branches: ${names.join(", ") || "none yet"}. Stashes: ${m.stashes.length}.`, "info", 6000);
  }
  async function abortMerge() {
    const m = scm.meta(); if (!m.merging) return toast("There is no merge in progress.", "info");
    if (!(await A.confirmDialog({ title: "Abort the merge", message: "Go back to the last commit and throw away the merge result?", okLabel: "Abort merge" }))) return;
    await scm.discard(scm.changes().map((c) => c.path), { ask: false }); m.merging = null; A.persist?.(); scm.render(); toast("Merge aborted", "ok");
  }
  const commands = [
    { id: "br-create", label: "Git: Create Branch…", cat: "Git", run: create },
    { id: "br-switch", label: "Git: Switch Branch…", cat: "Git", run: () => pickBranch("Switch to which branch?", (n) => n !== cur(), switchTo) },
    { id: "br-merge", label: "Git: Merge a Branch into This One…", cat: "Git", run: () => pickBranch(`Merge which branch into ${cur()}?`, (n) => n !== cur(), merge) },
    { id: "br-abort", label: "Git: Abort the Merge", cat: "Git", run: abortMerge },
    { id: "br-delete", label: "Git: Delete Branch…", cat: "Git", run: () => pickBranch("Delete which branch?", (n) => n !== cur(), del) },
    { id: "br-show", label: "Git: Show Current Branch", cat: "Git", run: showCurrent },
    { id: "st-stash", label: "Git: Stash Changes…", cat: "Git", run: stash },
    { id: "st-pop", label: "Git: Pop Stash…", cat: "Git", run: () => pickStash("Apply and remove which stash?", (s) => apply(s, true)) },
    { id: "st-apply", label: "Git: Apply Stash…", cat: "Git", run: () => pickStash("Apply which stash (it stays in the list)?", (s) => apply(s, false)) },
    { id: "st-drop", label: "Git: Drop Stash…", cat: "Git", run: () => pickStash("Delete which stash?", dropStash) },
  ];
  return { commands, create, switchTo, merge, stash };
}
