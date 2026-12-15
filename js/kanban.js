/* A Kanban board kept in a Markdown file: each "## " heading is a column and each top-level list
 * item under it is a card. Moving, adding, editing or ticking a card writes the file back. */
import { renderMarkdown } from "./markdown.js";

const ITEM = /^([-*+])\s+(?:\[([ xX])\]\s+)?(.*)$/;

/** Parse a board. Text before the first column, and lines in a column that are not cards, are kept. */
export function parseBoard(text) {
  const lines = String(text ?? "").replace(/\r\n?/g, "\n").split("\n");
  const board = { pre: [], columns: [] };
  let col = null, card = null, fence = false;
  for (const l of lines) {
    if (/^\s{0,3}(`{3,}|~{3,})/.test(l)) fence = !fence;
    const head = !fence && l.match(/^##\s+(.*?)\s*#*\s*$/);
    if (head) { col = { title: head[1], extra: [], cards: [] }; board.columns.push(col); card = null; continue; }
    if (!col) { board.pre.push(l); continue; }
    const m = !fence && l.match(ITEM);
    if (m) { card = { text: m[3], done: m[2] ? m[2] !== " " : null, more: [] }; col.cards.push(card); continue; }
    if (card && /^\s+\S/.test(l)) { card.more.push(l.replace(/^ {2}/, "")); continue; }
    if (!l.trim()) { card = null; continue; }
    card = null;
    col.extra.push(l);
  }
  while (board.pre.length && !board.pre[board.pre.length - 1].trim()) board.pre.pop();
  return board;
}

/** Turn a board back into Markdown. */
export function boardToMarkdown(board) {
  const out = [];
  if (board.pre.length) out.push(...board.pre, "");
  for (const c of board.columns) {
    out.push(`## ${c.title}`, "");
    if (c.extra.length) out.push(...c.extra, "");
    for (const k of c.cards) {
      out.push(`- ${k.done == null ? "" : k.done ? "[x] " : "[ ] "}${k.text}`);
      for (const m of k.more) out.push(m.trim() ? "  " + m : m);
    }
    if (c.cards.length) out.push("");
  }
  while (out.length && !out[out.length - 1].trim()) out.pop();
  return out.join("\n") + "\n";
}

/** Does this text look like a board (at least one column heading)? */
export const looksLikeBoard = (text) => parseBoard(text).columns.length > 0;

/** Move a card. `to` is the index in the target column before the card is taken out. */
export function moveCard(board, from, ci, to, ti) {
  const src = board.columns[from], dst = board.columns[to];
  if (!src || !dst || !src.cards[ci]) return board;
  const [card] = src.cards.splice(ci, 1);
  if (src === dst && ti > ci) ti--;
  dst.cards.splice(Math.max(0, Math.min(ti, dst.cards.length)), 0, card);
  return board;
}

export function createKanban(A) {
  const { h, toast, icon } = A;
  let state = null; // { path, board }

  const inline = (s) => renderMarkdown(s).replace(/^\s*<p[^>]*>([\s\S]*)<\/p>\s*$/, "$1");
  function save() {
    if (!state) return;
    const text = boardToMarkdown(state.board);
    if (A.textOf(state.path) !== text) A.writeFiles({ [state.path]: text });
  }
  function change(fn) { fn(state.board); save(); render(); }

  function editCard(el, ci, k) {
    const card = state.board.columns[ci].cards[k];
    const ta = h("textarea", { class: "kb-edit", rows: Math.max(2, card.more.length + 1), spellcheck: "true" });
    ta.value = [card.text, ...card.more].join("\n");
    let done = false;
    const finish = (keep) => {
      if (done) return; done = true;
      const v = ta.value.replace(/\s+$/, "");
      if (keep && v.trim()) change((b) => { const [first, ...rest] = v.split("\n"); Object.assign(b.columns[ci].cards[k], { text: first.trim(), more: rest }); });
      else if (keep && !v.trim()) change((b) => b.columns[ci].cards.splice(k, 1));
      else render();
    };
    ta.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); finish(true); }
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finish(false); }
    });
    ta.addEventListener("blur", () => finish(true));
    el.replaceChildren(ta);
    ta.focus(); ta.select();
  }

  function render() {
    if (!state?.root?.isConnected) return;
    const { board } = state;
    const total = board.columns.reduce((n, c) => n + c.cards.length, 0);
    state.count.textContent = `${board.columns.length} column${board.columns.length === 1 ? "" : "s"}, ${total} card${total === 1 ? "" : "s"}`;
    const cols = board.columns.map((c, ci) => {
      const list = h("div", { class: "kb-cards" });
      c.cards.forEach((card, k) => {
        const body = h("div", { class: "kb-text", html: inline(card.text) });
        if (card.more.some((m) => m.trim())) body.append(h("div", { class: "kb-more", html: renderMarkdown(card.more.join("\n")) }));
        const el = h("div", { class: "kb-card" + (card.done ? " done" : ""), draggable: "true", title: "Drag to move, double-click to edit" },
          card.done != null ? h("input", { type: "checkbox", checked: card.done, title: "Done", onclick: (e) => { e.stopPropagation(); change((b) => { b.columns[ci].cards[k].done = !b.columns[ci].cards[k].done; }); } }) : null,
          body,
          h("button", { class: "kb-del", title: "Delete card", onclick: (e) => { e.stopPropagation(); change((b) => b.columns[ci].cards.splice(k, 1)); } }, icon("close")));
        el.addEventListener("dblclick", (e) => { if (!e.target.closest("a, input, button")) editCard(el, ci, k); });
        el.addEventListener("dragstart", (e) => { state.drag = { ci, k }; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", card.text); requestAnimationFrame(() => el.classList.add("dragging")); });
        el.addEventListener("dragend", () => { el.classList.remove("dragging"); state.drag = null; state.root.querySelectorAll(".kb-drop").forEach((x) => x.remove()); });
        list.append(el);
      });
      const indexAt = (y) => { const kids = [...list.querySelectorAll(".kb-card:not(.dragging)")]; const i = kids.findIndex((x) => { const r = x.getBoundingClientRect(); return y < r.top + r.height / 2; }); return i < 0 ? kids.length : i; };
      const realIndex = (i) => { // index among all cards, counting the one being dragged
        const kids = [...list.querySelectorAll(".kb-card")]; const visible = kids.filter((x) => !x.classList.contains("dragging"));
        return i >= visible.length ? kids.length : kids.indexOf(visible[i]);
      };
      const column = h("div", { class: "kb-col" },
        h("div", { class: "kb-col-head", title: "Double-click to rename" },
          h("span", { class: "kb-col-title" }, c.title), h("span", { class: "kb-col-count" }, String(c.cards.length)),
          h("button", { class: "btn icon sm kb-col-menu", title: "Column actions", onclick: (e) => { const r = e.currentTarget.getBoundingClientRect(); A.showMenu(r.left, r.bottom + 2, [
            { label: "Rename Column…", run: () => renameColumn(ci) },
            { label: "Move Column Left", disabled: ci === 0, run: () => change((b) => b.columns.splice(ci - 1, 0, ...b.columns.splice(ci, 1))) },
            { label: "Move Column Right", disabled: ci === board.columns.length - 1, run: () => change((b) => b.columns.splice(ci + 1, 0, ...b.columns.splice(ci, 1))) },
            { label: "Sort Cards A to Z", disabled: c.cards.length < 2, run: () => change((b) => b.columns[ci].cards.sort((x, y) => x.text.localeCompare(y.text))) },
            { label: "Delete Column…", run: () => deleteColumn(ci) },
          ]); } }, icon("more"))),
        list,
        h("button", { class: "kb-add", onclick: () => addCard(ci) }, icon("plus"), "Add card"));
      column.querySelector(".kb-col-head").addEventListener("dblclick", () => renameColumn(ci));
      column.addEventListener("dragover", (e) => {
        if (!state.drag) return;
        e.preventDefault(); e.dataTransfer.dropEffect = "move";
        const i = indexAt(e.clientY), kids = [...list.querySelectorAll(".kb-card:not(.dragging)")];
        let mark = state.root.querySelector(".kb-drop");
        if (!mark) mark = h("div", { class: "kb-drop" });
        if (kids[i]) list.insertBefore(mark, kids[i]); else list.append(mark);
      });
      column.addEventListener("drop", (e) => {
        if (!state.drag) return;
        e.preventDefault();
        const { ci: from, k } = state.drag, to = realIndex(indexAt(e.clientY));
        state.drag = null;
        change((b) => moveCard(b, from, k, ci, to));
      });
      return column;
    });
    state.cols.replaceChildren(...cols, h("button", { class: "kb-new-col", onclick: addColumn }, icon("plus"), "Add column"));
  }

  async function addCard(ci) {
    const list = state.root.querySelectorAll(".kb-col")[ci]?.querySelector(".kb-cards");
    if (!list) return;
    const ta = h("textarea", { class: "kb-edit", rows: 2, placeholder: "Card text. Enter to add, Shift+Enter for a new line." });
    const wrap = h("div", { class: "kb-card new" }, ta);
    list.append(wrap); ta.focus();
    let done = false;
    const finish = (keep) => {
      if (done) return; done = true;
      const v = ta.value.replace(/\s+$/, "");
      if (keep && v.trim()) {
        const [first, ...rest] = v.split("\n");
        const col = state.board.columns[ci];
        const box = col.cards.some((c) => c.done != null) || /done|todo|to do/i.test(col.title);
        change((b) => b.columns[ci].cards.push({ text: first.trim(), done: box ? /done/i.test(col.title) : null, more: rest }));
        if (keep === "again") addCard(ci);
      } else render();
    };
    ta.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); finish("again"); }
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finish(false); }
    });
    ta.addEventListener("blur", () => finish(true));
  }
  async function addColumn() {
    const path = state.path;
    const name = await A.promptDialog({ title: "Add column", message: "Column name", okLabel: "Add" });
    show(path);
    if (name) change((b) => b.columns.push({ title: name, extra: [], cards: [] }));
  }
  async function renameColumn(ci) {
    const c = state.board.columns[ci], path = state.path;
    const name = await A.promptDialog({ title: "Rename column", message: "Column name", value: c.title, okLabel: "Rename" });
    show(path);
    if (name && name !== c.title) change((b) => { b.columns[ci].title = name; });
  }
  async function deleteColumn(ci) {
    const c = state.board.columns[ci], path = state.path;
    const ok = !c.cards.length || await A.confirmDialog({ title: "Delete column", message: `Delete "${c.title}" and its ${c.cards.length} card${c.cards.length === 1 ? "" : "s"}?`, okLabel: "Delete", danger: true });
    if (c.cards.length) show(path);
    if (ok) change((b) => b.columns.splice(ci, 1));
  }

  function show(path) {
    const text = A.textOf(path);
    const board = parseBoard(text);
    const count = h("span", { class: "muted small" });
    const cols = h("div", { class: "kb-cols" });
    const root = h("div", { class: "modal kb-modal" },
      h("div", { class: "modal-head" }, h("span", {}, path.split("/").pop()), count,
        h("span", { class: "kb-head-acts" },
          h("button", { class: "btn sm", title: "Open the Markdown behind this board", onclick: () => { A.closeModal(); A.openFile(path); } }, "Edit as text"),
          h("button", { class: "btn icon sm", title: "Close (Esc)", onclick: () => A.closeModal() }, icon("close")))),
      cols);
    state = { path, board, root, cols, count, drag: null };
    A.openModal(root, () => { if (state?.root === root) state = null; });
    render();
  }

  async function open() {
    const cur = A.currentPath?.();
    if (cur && /\.(md|markdown)$/i.test(cur) && looksLikeBoard(A.textOf(cur))) return show(cur);
    const boards = Object.keys(A.currentFiles()).filter((p) => /\.(md|markdown)$/i.test(p) && /kanban|board|todo|tasks|roadmap/i.test(p) && looksLikeBoard(A.textOf(p)));
    if (cur && /\.(md|markdown)$/i.test(cur)) boards.unshift(cur);
    const uniq = [...new Set(boards)];
    if (!uniq.length) return newBoard();
    if (uniq.length === 1) return show(uniq[0]);
    A.quickPick({
      placeholder: "Open which board?",
      source: (q) => uniq.filter((p) => p.toLowerCase().includes(q.toLowerCase())).map((p) => ({ iconHtml: A.fileIconSvg(p), label: p, run: () => show(p) })),
    });
  }
  function newBoard() {
    let name = "kanban.md", i = 2;
    while (A.project.files[name] != null) name = `kanban-${i++}.md`;
    A.writeFiles({ [name]: "# Board\n\n## To do\n\n- [ ] Write the first card\n- [ ] Drag cards between columns\n\n## Doing\n\n- [ ] Double-click a card to edit it\n\n## Done\n\n- [x] Make a board\n" });
    show(name);
    toast(`Created ${name}. It is plain Markdown, so it works with Git and diffs too.`, "ok", 5000);
  }

  return {
    commands: [
      { id: "kb-open", label: "Open as Kanban Board", cat: "Markdown", run: open },
      { id: "kb-new", label: "New Kanban Board", cat: "File", run: newBoard },
    ],
  };
}
