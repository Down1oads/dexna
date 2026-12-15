/* Compare this project with another one in the browser: which files were added, removed or
 * changed, a diff for each, and copying files across. */

/** Differences between two file maps, as [{ path, status, added, removed }] sorted by path.
 * status is "changed", "only-here" (in `mine` only) or "only-there". */
export function compareFiles(mine, theirs) {
  const out = [];
  const lines = (s) => (s ? s.replace(/\n$/, "").split("\n") : []);
  for (const p of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
    const a = theirs[p], b = mine[p];
    if (a === b) continue;
    if (a == null) { out.push({ path: p, status: "only-here", added: lines(b).length, removed: 0 }); continue; }
    if (b == null) { out.push({ path: p, status: "only-there", added: 0, removed: lines(a).length }); continue; }
    // a rough line count of the change: lines in one side but not the other
    const count = (x, y) => { const m = new Map(); for (const l of y) m.set(l, (m.get(l) || 0) + 1); let n = 0; for (const l of x) { const k = m.get(l); if (k) m.set(l, k - 1); else n++; } return n; };
    const la = lines(a), lb = lines(b);
    out.push({ path: p, status: "changed", added: count(lb, la), removed: count(la, lb) });
  }
  return out.sort((x, y) => x.path.localeCompare(y.path));
}

export function createCompare(A) {
  const { h, toast, LS } = A;
  const others = () => (LS.get("projects") || []).filter((p) => p.id !== A.project?.id);
  const filesOf = (id) => LS.get("project:" + id)?.files || {};
  const desc = { changed: "changed", "only-here": "only in this project", "only-there": "only in the other project" };

  function pickProject(placeholder, then) {
    const list = others();
    if (!list.length) return toast("You have no other projects to compare with.", "info");
    A.quickPick({
      placeholder,
      source: (q) => list.filter((p) => (p.name || "").toLowerCase().includes(q.toLowerCase())).sort((a, b) => (b.updated || 0) - (a.updated || 0)).map((p) => ({ label: p.name || "Untitled", desc: p.updated ? A.ago(p.updated) : "", run: () => then(p) })),
    });
  }

  function compareWith(other) {
    const theirs = filesOf(other.id), mine = A.currentFiles();
    const diffs = compareFiles(mine, theirs);
    if (!diffs.length) return toast(`This project has the same files as "${other.name}".`, "ok");
    const counts = diffs.reduce((m, d) => ((m[d.status] = (m[d.status] || 0) + 1), m), {});
    const summary = [counts.changed && `${counts.changed} changed`, counts["only-here"] && `${counts["only-here"]} only here`, counts["only-there"] && `${counts["only-there"]} only there`].filter(Boolean).join(", ");
    const body = h("div", { class: "cmp-list" });
    let filter = "all";
    const render = () => {
      body.replaceChildren(...diffs.filter((d) => filter === "all" || d.status === filter).map((d) => h("div", { class: "row cmp-row", title: `Show ${d.path}`, onclick: () => open(d) },
        h("span", { class: "fi", html: A.fileIconSvg(d.path) }), h("span", { class: "name" }, d.path),
        h("span", { class: "cmp-st " + d.status }, desc[d.status]),
        h("span", { class: "meta" }, d.status === "changed" ? `+${d.added} -${d.removed}` : `${d.added || d.removed} lines`),
        d.status !== "only-here" ? h("button", { class: "btn sm cmp-take", title: `Use the other project's version of ${d.path} here`, onclick: (e) => { e.stopPropagation(); take(d.path); } }, d.status === "changed" ? "Take theirs" : "Copy here") : null)));
    };
    const take = async (path) => {
      const exists = mine[path] != null;
      if (exists) {
        const ok = await A.confirmDialog({ title: "Replace file", message: `Replace ${path} here with the version from "${other.name}"? You can undo with Ctrl+Z in the file, or from local history.`, okLabel: "Replace" });
        if (!ok) return compareWith(other);
      }
      A.writeFiles({ [path]: theirs[path] });
      toast(`${exists ? "Replaced" : "Copied"} ${path}`, "ok");
      compareWith(other);
    };
    const open = (d) => {
      A.closeModal();
      A.showDiff({ original: theirs[d.path] ?? "", modified: mine[d.path] ?? "", path: d.path, live: mine[d.path] != null, title: d.path, originalLabel: other.name, modifiedLabel: "This project" });
    };
    const tabs = ["all", "changed", "only-here", "only-there"].filter((s) => s === "all" || counts[s]).map((s) => h("button", { class: "btn sm cmp-filter" + (s === filter ? " on" : ""), onclick: (e) => { filter = s; e.currentTarget.parentNode.querySelectorAll(".cmp-filter").forEach((b) => b.classList.toggle("on", b === e.currentTarget)); render(); } }, s === "all" ? `All ${diffs.length}` : `${desc[s][0].toUpperCase() + desc[s].slice(1)} ${counts[s]}`));
    A.openModal(h("div", { class: "modal wide cmp-modal" },
      h("div", { class: "modal-head" }, `Compared with "${other.name}"`, h("span", { class: "muted small" }, summary)),
      h("div", { class: "cmp-tabs" }, tabs),
      h("div", { class: "modal-body" }, body),
      h("div", { class: "modal-foot" }, h("button", { class: "btn", onclick: () => A.closeModal() }, "Close"))));
    render();
  }

  function copyFrom(other) {
    const theirs = filesOf(other.id), paths = Object.keys(theirs).sort();
    if (!paths.length) return toast(`"${other.name}" has no text files.`, "info");
    A.quickPick({
      placeholder: `Copy a file from "${other.name}"`,
      source: (q) => paths.filter((p) => p.toLowerCase().includes(q.toLowerCase())).map((p) => ({
        iconHtml: A.fileIconSvg(p), label: p, desc: A.currentFiles()[p] == null ? "new here" : A.currentFiles()[p] === theirs[p] ? "same here" : "different here",
        run: async () => {
          let dest = p;
          if (A.currentFiles()[p] != null) {
            dest = await A.promptDialog({ title: "Copy file", message: `${p} already exists here. Save the copy as:`, value: p.replace(/(\.[^./]+)?$/, (x) => "-copy" + x), okLabel: "Copy" });
            if (!dest) return;
          }
          A.writeFiles({ [dest]: theirs[p] });
          A.openFile(dest);
          toast(`Copied ${p} from "${other.name}"`, "ok");
        },
      })),
    });
  }

  return {
    compareFiles,
    commands: [
      { id: "cmp-project", label: "Compare with Another Project…", cat: "File", run: () => pickProject("Compare this project with…", compareWith) },
      { id: "cmp-copy", label: "Copy File from Another Project…", cat: "File", run: () => pickProject("Copy a file from which project?", copyFrom) },
    ],
  };
}
