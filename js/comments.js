// Review comments: leave a note on a line of code, answer it, resolve it. They are saved with the project, move
// with the code as you edit, show as a small marker in the gutter, and are shared live in a Live lobby. A list of
// all comments (open or resolved) can be copied as a Markdown review.

const MAX_TEXT = 4000;
const newId = () => "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const clean = (s) => String(s || "").trim().slice(0, MAX_TEXT);

/** Comments (a { id: comment } object) as a Markdown review, open ones first. Exported for tests. */
export function commentsToMarkdown(comments, files = {}, { resolved = true } = {}) {
  const list = Object.values(comments || {}).filter((c) => resolved || !c.resolved).sort((a, b) => (a.resolved - b.resolved) || a.path.localeCompare(b.path) || a.line - b.line);
  if (!list.length) return "No comments.\n";
  const out = ["# Review comments", ""];
  let last = null;
  for (const c of list) {
    const head = c.resolved ? "Resolved" : "Open";
    if (head !== last) { out.push(`## ${head}`, ""); last = head; }
    const code = (files[c.path] || "").split("\n")[c.line - 1];
    out.push(`### ${c.path}:${c.line}`);
    if (code != null && code.trim()) out.push("", "```", code.trim(), "```");
    out.push("", `**${c.author}**: ${c.text}`);
    for (const r of c.replies || []) out.push("", `> **${r.author}**: ${r.text.replace(/\n/g, "\n> ")}`);
    out.push("");
  }
  return out.join("\n");
}

/** Where a comment's line really is now: the saved line if it still holds the same code, else the nearest line that does. */
export function relocate(lines, c) {
  const want = (c.anchor || "").trim();
  if (!want) return Math.min(Math.max(1, c.line), Math.max(1, lines.length));
  const at = (i) => (lines[i - 1] || "").trim() === want;
  if (at(c.line)) return c.line;
  for (let d = 1; d <= 60; d++) { if (c.line - d >= 1 && at(c.line - d)) return c.line - d; if (c.line + d <= lines.length && at(c.line + d)) return c.line + d; }
  return Math.min(Math.max(1, c.line), Math.max(1, lines.length));
}

export function createComments(A) {
  const { h, toast } = A;
  const decos = new Map(); // path -> decoration ids, in the same order as the comments drawn
  const drawn = new Map(); // path -> [comment ids]
  const store = () => (A.project ? (A.project.comments ||= {}) : {});
  const author = () => A.LS.get("collabName", "") || A.settings.greetingName || "You";
  const M = () => A.monaco, ed = () => A.editor;
  let pop = null, popOff = null, timer = null;

  function persist() { A.persist(); }
  function emitChange() { A.refreshComments?.(); }

  /* ---------- the markers in the editor ---------- */
  function refresh(path) {
    const model = A.models.get(path); if (!model) return;
    const list = Object.values(store()).filter((c) => c.path === path);
    const lines = model.getValue().split("\n");
    const byLine = new Map();
    for (const c of list) { c.line = relocate(lines, c); (byLine.get(c.line) || byLine.set(c.line, []).get(c.line)).push(c); }
    const items = [], ids = [];
    for (const [line, cs] of [...byLine].sort((a, b) => a[0] - b[0])) {
      const open = cs.filter((c) => !c.resolved).length;
      const md = cs.map((c) => `**${c.author}**${c.resolved ? " (resolved)" : ""}: ${c.text.replace(/[<>]/g, "")}${(c.replies || []).map((r) => `\n\n> **${r.author}**: ${r.text.replace(/[<>]/g, "")}`).join("")}`).join("\n\n---\n\n");
      items.push({ range: new (M().Range)(line, 1, line, 1), options: { isWholeLine: true, className: open ? "dx-comment-line" : undefined, glyphMargin: { position: M().editor.GlyphMarginLane.Right }, glyphMarginClassName: "dx-comment-glyph" + (open ? "" : " resolved"), glyphMarginHoverMessage: { value: md + "\n\n*Click to reply or resolve*" } } });
      ids.push(cs.map((c) => c.id));
    }
    decos.set(path, model.deltaDecorations(decos.get(path) || [], items));
    drawn.set(path, ids);
  }
  const refreshAll = () => { for (const p of A.models.keys()) refresh(p); };
  /** After edits, the comments follow their lines. */
  function onContent(path) {
    if (!decos.get(path)?.length) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      const model = A.models.get(path); if (!model) return;
      const ids = decos.get(path) || [], groups = drawn.get(path) || [];
      ids.forEach((id, i) => { const r = model.getDecorationRange(id); if (!r) return; for (const cid of groups[i] || []) { const c = store()[cid]; if (c) { c.line = r.startLineNumber; c.anchor = model.getLineContent(r.startLineNumber).trim(); } } });
      persist();
    }, 150);
  }
  function lineText(path, line) { const m = A.models.get(path); return m && line <= m.getLineCount() ? m.getLineContent(line) : ""; }

  /* ---------- making and changing comments ---------- */
  function add(path, line, text) {
    text = clean(text); if (!text) return null;
    const c = { id: newId(), path, line, anchor: lineText(path, line).trim(), text, author: author(), at: Date.now(), resolved: false, replies: [] };
    store()[c.id] = c; persist(); refresh(path); emitChange();
    return c;
  }
  function reply(id, text) { const c = store()[id]; text = clean(text); if (!c || !text) return; (c.replies ||= []).push({ author: author(), text, at: Date.now() }); persist(); refresh(c.path); emitChange(); }
  function setResolved(id, v) { const c = store()[id]; if (!c) return; c.resolved = v; c.resolvedBy = v ? author() : undefined; persist(); refresh(c.path); emitChange(); }
  function remove(id) { const c = store()[id]; if (!c) return; delete store()[id]; persist(); refresh(c.path); emitChange(); }
  function onRename(a, b) { let any = false; for (const c of Object.values(store())) if (c.path === a || c.path.startsWith(a + "/")) { c.path = b + c.path.slice(a.length); any = true; } if (any) { persist(); emitChange(); } }
  /** Comments on files that no longer exist go away. */
  function onFilesChanged() {
    const files = A.currentFiles(); let any = false;
    for (const [id, c] of Object.entries(store())) if (files[c.path] == null) { delete store()[id]; any = true; }
    if (any) { for (const p of [...decos.keys()]) if (files[p] == null) { decos.delete(p); drawn.delete(p); } emitChange(); }
  }

  /* ---------- the little window at the line ---------- */
  function closePop() { pop?.remove(); pop = null; popOff?.(); popOff = null; }
  function place(el, x, y) {
    document.body.append(el);
    const w = el.offsetWidth, hh = el.offsetHeight;
    el.style.left = Math.max(8, Math.min(innerWidth - w - 8, x)) + "px";
    el.style.top = Math.max(8, Math.min(innerHeight - hh - 8, y)) + "px";
  }
  function open(el, x, y) {
    closePop(); pop = el; place(el, x, y);
    const away = (e) => { if (pop && !pop.contains(e.target) && !e.target.closest?.(".dx-comment-glyph")) closePop(); };
    const key = (e) => { if (e.key === "Escape") { e.stopPropagation(); closePop(); ed()?.focus(); } };
    setTimeout(() => document.addEventListener("mousedown", away, true), 0); document.addEventListener("keydown", key, true);
    popOff = () => { document.removeEventListener("mousedown", away, true); document.removeEventListener("keydown", key, true); };
    return el;
  }
  const box = (ph, onSend, label = "Send") => {
    const t = h("textarea", { class: "cm-text", rows: 3, placeholder: ph, spellcheck: "true", maxlength: MAX_TEXT });
    t.addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); onSend(t); } });
    return { t, row: h("div", { class: "cm-row" }, h("button", { class: "btn primary sm", onclick: () => onSend(t) }, label), h("span", { class: "muted small" }, "Ctrl+Enter")) };
  };
  /** A box to write a new comment on a line. */
  function compose(path, line, x, y) {
    const { t, row } = box("Write a comment on this line", (el) => { if (add(path, line, el.value)) { closePop(); ed()?.focus(); } }, "Comment");
    open(h("div", { class: "cm-pop" }, h("div", { class: "cm-head" }, `${path.split("/").pop()}:${line}`, h("button", { class: "cm-x", onclick: closePop, title: "Close" }, "×")), h("div", { class: "cm-code" }, lineText(path, line).trim().slice(0, 120) || " "), t, row), x, y);
    t.focus();
  }
  /** The thread(s) on a line: read, reply, resolve, delete. */
  function thread(path, line, x, y) {
    const cs = Object.values(store()).filter((c) => c.path === path && c.line === line).sort((a, b) => a.at - b.at);
    if (!cs.length) return compose(path, line, x, y);
    const draw = () => {
      const live = cs.map((c) => store()[c.id]).filter(Boolean);
      if (!live.length) return closePop();
      const el = h("div", { class: "cm-pop" }, h("div", { class: "cm-head" }, `${path.split("/").pop()}:${line}`, h("button", { class: "cm-x", onclick: closePop, title: "Close" }, "×")), h("div", { class: "cm-code" }, lineText(path, line).trim().slice(0, 120) || " "));
      for (const c of live) {
        const { t, row } = box("Reply", (el2) => { if (el2.value.trim()) { reply(c.id, el2.value); draw(); } }, "Reply");
        el.append(h("div", { class: "cm-thread" + (c.resolved ? " resolved" : "") },
          h("div", { class: "cm-msg" }, h("b", {}, c.author), h("span", { class: "muted small" }, " " + A.ago(c.at)), h("div", { class: "cm-body" }, c.text)),
          ...(c.replies || []).map((r) => h("div", { class: "cm-msg cm-reply" }, h("b", {}, r.author), h("span", { class: "muted small" }, " " + A.ago(r.at)), h("div", { class: "cm-body" }, r.text))),
          c.resolved ? h("div", { class: "muted small" }, `Resolved${c.resolvedBy ? " by " + c.resolvedBy : ""}`) : null,
          c.resolved ? null : h("div", { class: "cm-replybox" }, t, row),
          h("div", { class: "cm-row" }, h("button", { class: "btn sm", onclick: () => { setResolved(c.id, !c.resolved); draw(); } }, c.resolved ? "Reopen" : "Resolve"), h("button", { class: "btn sm", onclick: () => { remove(c.id); draw(); } }, "Delete"))));
      }
      el.append(h("button", { class: "btn sm cm-another", onclick: () => compose(path, line, parseFloat(pop.style.left), parseFloat(pop.style.top)) }, "Add another comment"));
      const l = pop ? parseFloat(pop.style.left) : x, tp = pop ? parseFloat(pop.style.top) : y;
      open(el, l, tp);
    };
    draw();
  }

  /* ---------- the list of all comments ---------- */
  function showList() {
    let filter = "open";
    const list = h("div", { class: "cm-list" }), tabs = h("div", { class: "de-tabs cm-tabs" });
    const all = () => Object.values(store()).sort((a, b) => (a.resolved - b.resolved) || a.path.localeCompare(b.path) || a.line - b.line);
    const render = () => {
      const cs = all(), shown = cs.filter((c) => filter === "all" || (filter === "open" ? !c.resolved : c.resolved));
      tabs.replaceChildren(...[["open", `Open (${cs.filter((c) => !c.resolved).length})`], ["resolved", `Resolved (${cs.filter((c) => c.resolved).length})`], ["all", "All"]].map(([k, l]) => h("button", { class: "de-tab" + (filter === k ? " active" : ""), onclick: () => { filter = k; render(); } }, l)));
      list.replaceChildren(...(shown.length ? shown.map((c) => h("button", { class: "cm-item" + (c.resolved ? " resolved" : ""), onclick: () => { A.closeModal(); A.openFile(c.path, { line: c.line }); setTimeout(() => { const e = ed(), v = e?.getScrolledVisiblePosition({ lineNumber: c.line, column: 1 }), r = e?.getContainerDomNode().getBoundingClientRect(); if (v) thread(c.path, c.line, r.left + v.left + 30, r.top + v.top + 22); }, 350); } },
        h("div", { class: "cm-item-h" }, h("span", { class: "cm-where" }, `${c.path}:${c.line}`), h("span", { class: "muted small" }, `${c.author}, ${A.ago(c.at)}${(c.replies || []).length ? `, ${c.replies.length} repl${c.replies.length === 1 ? "y" : "ies"}` : ""}`)),
        h("div", { class: "cm-item-t" }, c.text.length > 160 ? c.text.slice(0, 159) + "…" : c.text))) : [h("div", { class: "muted pad" }, filter === "open" ? "No open comments. Put the cursor on a line and use Comment on This Line (Ctrl+Alt+M) to leave one." : "Nothing here.")]));
    };
    A.openModal(h("div", { class: "modal cm-modal" }, h("div", { class: "modal-head" }, "Review comments"),
      h("div", { class: "modal-body" }, tabs, list),
      h("div", { class: "modal-foot" },
        h("button", { class: "btn", onclick: async (e) => { const t = commentsToMarkdown(store(), A.currentFiles()); try { await navigator.clipboard.writeText(t); } catch (_) {} e.currentTarget.textContent = "Copied"; } }, "Copy as Markdown"),
        h("button", { class: "btn", onclick: () => { const t = commentsToMarkdown(store(), A.currentFiles()); let n = "review.md", i = 2; while (A.currentFiles()[n] != null) n = `review-${i++}.md`; A.writeFiles({ [n]: t }); A.closeModal(); A.openFile(n); } }, "Save as review.md"),
        h("button", { class: "btn", onclick: () => { for (const c of all()) if (c.resolved) delete store()[c.id]; persist(); refreshAll(); emitChange(); render(); } }, "Delete resolved"),
        h("button", { class: "btn primary", onclick: () => A.closeModal() }, "Close"))));
    render();
  }

  function onEditorReady() {
    const e = ed();
    e.onMouseDown((ev) => {
      const el = ev.target.element;
      if (ev.target.type === M().editor.MouseTargetType.GUTTER_GLYPH_MARGIN && el?.classList?.contains("dx-comment-glyph") && ev.event.leftButton) {
        ev.event.preventDefault?.(); ev.event.stopPropagation?.();
        thread(A.currentPath(), ev.target.position.lineNumber, ev.event.posx + 14, ev.event.posy - 8);
      }
    });
    e.onDidScrollChange((ev) => { if (pop && (ev.scrollTopChanged || ev.scrollLeftChanged)) closePop(); }); // moving the text moves the line away from the box
  }
  function atCursor() {
    const e = ed(), p = A.currentPath(), pos = e?.getPosition(); if (!e || !p || !pos) return toast("Open a file first", "info");
    const sel = e.getSelection(), line = sel.startLineNumber, v = e.getScrolledVisiblePosition({ lineNumber: line, column: 1 }), r = e.getContainerDomNode().getBoundingClientRect();
    return { p, line, x: r.left + (v?.left || 60) + 40, y: r.top + (v?.top || 40) + 24 };
  }
  const commands = [
    { id: "comment-add", label: "Comment on This Line…", cat: "Review", kb: "ctrl+alt+m", run: () => { const c = atCursor(); if (!c || !c.p) return; const has = Object.values(store()).some((x) => x.path === c.p && x.line === c.line); has ? thread(c.p, c.line, c.x, c.y) : compose(c.p, c.line, c.x, c.y); } },
    { id: "comments-show", label: "Show All Review Comments", cat: "Review", run: showList },
    { id: "comments-copy", label: "Copy Review Comments as Markdown", cat: "Review", run: async () => { const t = commentsToMarkdown(store(), A.currentFiles()); try { await navigator.clipboard.writeText(t); toast("Copied the review comments as Markdown", "ok"); } catch (_) { toast("Could not copy", "warn"); } } },
  ];
  return { commands, onEditorReady, onModelCreated: (p) => refresh(p), onProjectLoaded: () => { decos.clear(); drawn.clear(); setTimeout(refreshAll, 0); }, onContent, onRename, onFilesChanged, refresh, refreshAll, add, reply, setResolved, remove, count: () => Object.values(store()).filter((c) => !c.resolved).length };
}
