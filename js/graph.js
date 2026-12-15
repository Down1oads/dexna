/* A commit graph for the built-in source control: lanes for branches and merges, branch labels,
 * and a detail pane with the files each commit changed. */

/** Lay out commits (newest first). Returns rows of { c, col, before, after } where `before` and
 * `after` are the lanes (commit ids each lane waits for) just above and just below the row. */
export function layoutGraph(commits) {
  const ids = new Set(commits.map((c) => c.id));
  const lanes = [], rows = [];
  for (const c of commits) {
    let col = lanes.indexOf(c.id);
    if (col < 0) { col = lanes.indexOf(null); if (col < 0) col = lanes.length; lanes[col] = c.id; }
    const before = lanes.slice();
    for (let k = 0; k < lanes.length; k++) if (k !== col && lanes[k] === c.id) lanes[k] = null; // branches that end here
    lanes[col] = c.parent && ids.has(c.parent) ? c.parent : null;
    if (c.parent2 && ids.has(c.parent2) && !lanes.includes(c.parent2)) {
      let k = lanes.indexOf(null); if (k < 0) k = lanes.length;
      lanes[k] = c.parent2;
    }
    while (lanes.length && lanes[lanes.length - 1] == null) lanes.pop();
    rows.push({ c, col, before, after: lanes.slice() });
  }
  return rows;
}

/** SVG path data for the lines between rows, grouped by lane colour index. */
export function graphPaths(rows, { lane = 16, row = 30, pad = 12 } = {}) {
  const x = (k) => pad + k * lane, y = (r) => row / 2 + r * row;
  const segs = [];
  rows.forEach((r, i) => {
    const next = rows[i + 1];
    r.after.forEach((want, k) => {
      if (want == null) return;
      const passing = r.before[k] === want && want !== r.c.id;
      const x1 = passing ? x(k) : x(r.col), y1 = y(i);
      const ends = next && want === next.c.id;
      const x2 = ends ? x(next.col) : x(k), y2 = next ? y(i + 1) : y(i) + row / 2;
      const d = x1 === x2 ? `M${x1} ${y1}V${y2}` : `M${x1} ${y1}C${x1} ${(y1 + y2) / 2} ${x2} ${(y1 + y2) / 2} ${x2} ${y2}`;
      segs.push({ d, lane: k });
    });
  });
  return segs;
}

export function createGraph(A, scm) {
  const { h, toast, icon, esc } = A;
  const LANE = 16, ROW = 30;

  const statusName = { A: "added", M: "changed", D: "deleted" };
  function changesOf(c) {
    const prev = scm.byId(c.parent)?.files || {}, out = [];
    for (const [p, t] of Object.entries(c.files)) if (!(p in prev)) out.push({ path: p, status: "A" }); else if (prev[p] !== t) out.push({ path: p, status: "M" });
    for (const p of Object.keys(prev)) if (!(p in c.files)) out.push({ path: p, status: "D" });
    return out.sort((a, b) => a.path.localeCompare(b.path));
  }
  const lineCount = (s) => (s ? s.split("\n").length : 0);

  async function show() {
    if (!A.project) return;
    await scm.load?.();
    const commits = scm.commits.slice();
    if (!commits.length) return toast("No commits yet. Commit from the Source Control view first.", "info");
    const meta = scm.meta(), head = scm.head;
    const labels = new Map();
    for (const [b, id] of Object.entries(meta.branches || {})) { if (!labels.has(id)) labels.set(id, []); labels.get(id).push(b); }
    const rows = layoutGraph(commits);
    const width = 12 * 2 + Math.max(1, ...rows.map((r) => Math.max(r.before.length, r.after.length, r.col + 1))) * LANE - LANE + 4;
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("class", "cg-svg"); svg.setAttribute("width", width); svg.setAttribute("height", rows.length * ROW);
    for (const s of graphPaths(rows, { lane: LANE, row: ROW })) {
      const p = document.createElementNS(svgNS, "path");
      p.setAttribute("d", s.d); p.setAttribute("class", `cg-line cg-l${s.lane % 6}`);
      svg.append(p);
    }
    rows.forEach((r, i) => {
      const dot = document.createElementNS(svgNS, "circle");
      dot.setAttribute("cx", 12 + r.col * LANE); dot.setAttribute("cy", ROW / 2 + i * ROW); dot.setAttribute("r", r.c.parent2 ? 5.5 : 4.5);
      dot.setAttribute("class", `cg-dot cg-l${r.col % 6}${r.c === head ? " head" : ""}${r.c.parent2 ? " merge" : ""}`);
      svg.append(dot);
    });
    const detail = h("div", { class: "cg-detail" }, h("div", { class: "muted small pad" }, "Pick a commit to see what it changed."));
    const list = h("div", { class: "cg-rows" });
    let active = null;
    const select = (i) => {
      active = i;
      list.querySelectorAll(".cg-row").forEach((el, k) => el.classList.toggle("active", k === i));
      list.children[i]?.scrollIntoView({ block: "nearest" });
      showDetail(rows[i].c);
    };
    rows.forEach((r, i) => {
      const c = r.c;
      list.append(h("div", { class: "cg-row" + (c === head ? " head" : ""), style: { paddingLeft: width + 6 + "px" }, onclick: () => select(i), title: new Date(c.time).toLocaleString() },
        c === head ? h("span", { class: "cg-tag head" }, "HEAD") : null,
        ...(labels.get(c.id) || []).map((b) => h("span", { class: "cg-tag" + (b === meta.branch ? " current" : "") }, b)),
        h("span", { class: "cg-msg" }, c.message || "(no message)"),
        h("span", { class: "cg-stat" }, c.stats ? `+${c.stats.added} -${c.stats.removed}` : ""),
        h("span", { class: "cg-time" }, A.ago(c.time))));
    });
    function showDetail(c) {
      const files = changesOf(c), prev = scm.byId(c.parent)?.files || {};
      const parents = [c.parent, c.parent2].filter(Boolean).map((id) => scm.byId(id)).filter(Boolean);
      const onBranches = [...labels.entries()].filter(([id]) => id === c.id).flatMap(([, b]) => b);
      detail.replaceChildren(
        h("div", { class: "cg-d-msg" }, c.message || "(no message)"),
        h("div", { class: "cg-d-meta" },
          h("span", {}, new Date(c.time).toLocaleString()),
          h("code", { title: c.id }, String(c.id).slice(0, 8)),
          onBranches.length ? h("span", {}, "Tip of ", onBranches.join(", ")) : null),
        parents.length ? h("div", { class: "cg-d-meta" }, parents.length > 1 ? "Merges " : "After ",
          ...parents.flatMap((p, k) => [k ? " and " : "", h("button", { class: "link", onclick: () => select(rows.findIndex((r) => r.c === p)) }, p.message || String(p.id).slice(0, 8))])) : h("div", { class: "cg-d-meta" }, "First commit"),
        h("div", { class: "sub-title" }, "Files", h("span", { class: "badge" }, files.length || "")),
        files.length ? h("div", { class: "cg-files" }, files.map((f) => {
          const a = prev[f.path] ?? "", b = c.files[f.path] ?? "";
          return h("div", { class: "row", title: `Show the changes to ${f.path}`, onclick: () => { A.closeModal(); A.showDiff({ original: a, modified: b, path: f.path, title: `${f.path} in "${c.message}"`, originalLabel: "Before", modifiedLabel: c.message }); } },
            h("span", { class: "fi", html: A.fileIconSvg(f.path) }), h("span", { class: "name" }, f.path),
            h("span", { class: "cg-st " + f.status, title: statusName[f.status] }, f.status),
            h("span", { class: "meta" }, f.status === "M" ? "" : `${lineCount(f.status === "A" ? b : a)} lines`));
        })) : h("div", { class: "muted small pad" }, "No file changes."),
        h("div", { class: "cg-d-acts" },
          h("button", { class: "btn sm", onclick: () => {
            const now = A.currentFiles(), paths = [...new Set([...Object.keys(c.files), ...Object.keys(now)])].filter((p) => c.files[p] !== now[p]).sort();
            if (!paths.length) return toast("Your files are the same as this commit.", "ok");
            A.quickPick({ placeholder: `Files that differ from "${c.message}"`, source: (q) => paths.filter((p) => p.toLowerCase().includes(q.toLowerCase())).map((p) => ({ iconHtml: A.fileIconSvg(p), label: p, desc: !(p in c.files) ? "new since" : !(p in now) ? "deleted since" : "changed", run: () => A.showDiff({ original: c.files[p] ?? "", modified: now[p] ?? "", path: p, live: p in now, title: p, originalLabel: c.message, modifiedLabel: "Now" }) })) });
          } }, "Compare with now"),
          h("button", { class: "btn sm", onclick: () => { navigator.clipboard?.writeText(c.id).then(() => toast("Commit id copied", "ok")); } }, "Copy id")));
    }
    const graphBox = h("div", { class: "cg-graph" }, svg, list);
    const root = h("div", { class: "modal cg-modal" },
      h("div", { class: "modal-head" }, h("span", {}, "Commit graph"),
        h("span", { class: "muted small" }, `${commits.length} commit${commits.length === 1 ? "" : "s"} on ${Object.keys(meta.branches || {}).length || 1} branch${Object.keys(meta.branches || {}).length === 1 ? "" : "es"}, on ${meta.branch}`),
        h("button", { class: "btn icon sm cg-close", title: "Close (Esc)", onclick: () => A.closeModal() }, icon("close"))),
      h("div", { class: "cg-body" }, graphBox, detail));
    root.tabIndex = -1;
    root.addEventListener("keydown", (e) => {
      if (e.target.closest("input, textarea")) return;
      if (e.key === "ArrowDown" || e.key === "j") { e.preventDefault(); select(Math.min(rows.length - 1, (active ?? -1) + 1)); }
      if (e.key === "ArrowUp" || e.key === "k") { e.preventDefault(); select(Math.max(0, (active ?? 1) - 1)); }
    });
    A.openModal(root);
    const hi = rows.findIndex((r) => r.c === head);
    select(hi < 0 ? 0 : hi);
    root.focus();
  }

  return { commands: [{ id: "cg-show", label: "Git: Show Commit Graph", cat: "Git", run: show }] };
}
