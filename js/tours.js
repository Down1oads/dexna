// Code tours: a guided walk through a project, one step at a time, each step a note pinned to a line of code.
// Tours use the CodeTour format (.tours/*.tour, also .vscode/tours/*.tour), so tours made in VS Code play here
// and tours made here play in VS Code.

import { renderMarkdown } from "./markdown.js";

const SCHEMA = "https://aka.ms/codetour-schema";
export const isTourPath = (p) => /^(\.tours|\.vscode\/tours|\.github\/tours)\/.+\.tour$/i.test(p) || /\.tour$/i.test(p);

/** Parse a .tour file. Returns { title, description, steps: [{ file, line, pattern, title, description, selection }] } or throws. */
export function parseTour(text) {
  const t = JSON.parse(text);
  if (!t || typeof t !== "object" || !Array.isArray(t.steps)) throw new Error("A tour needs a \"steps\" list");
  return {
    ...t,
    title: String(t.title || "Untitled tour"),
    steps: t.steps.filter((s) => s && typeof s === "object").map((s) => ({ ...s, description: String(s.description ?? ""), file: s.file ? String(s.file).replace(/^\.?\//, "") : null })),
  };
}
/** The JSON text of a tour, in the shape CodeTour writes. */
export function tourText(t) {
  const { $schema, title, description, steps, ...rest } = t;
  return JSON.stringify({ $schema: $schema || SCHEMA, title, ...(description ? { description } : {}), ...rest, steps: steps.map(cleanStep) }, null, 2) + "\n";
}
function cleanStep(s) {
  const o = {};
  if (s.title) o.title = s.title;
  if (s.file) o.file = s.file;
  if (s.directory) o.directory = s.directory;
  if (s.line) o.line = s.line;
  if (s.pattern) o.pattern = s.pattern;
  if (s.selection) o.selection = s.selection;
  o.description = s.description || "";
  for (const [k, v] of Object.entries(s)) if (!(k in o) && !["file", "line"].includes(k)) o[k] = v;
  return o;
}
/** The 1-based line a step points at in `text`: its line, else the first line matching its pattern, else 1. */
export function stepLine(step, text) {
  const lines = String(text ?? "").split("\n");
  if (step.pattern) {
    try { const re = new RegExp(step.pattern); const i = lines.findIndex((l) => re.test(l)); if (i >= 0) return i + 1; } catch (_) {}
  }
  if (step.selection?.start?.line) return Math.min(step.selection.start.line, lines.length);
  if (step.line) return Math.min(Math.max(1, step.line), lines.length);
  return 1;
}
/** A file name for a new tour. */
export function tourPathFor(title, exists = () => false) {
  const slug = String(title).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "tour";
  let p = `.tours/${slug}.tour`;
  for (let i = 2; exists(p); i++) p = `.tours/${slug}-${i}.tour`;
  return p;
}

export function createTours(A) {
  const { h, toast } = A;
  let T = null; // { path, tour, i }
  let ui = null; // { zoneId, widget, node, decos, path }

  const tours = () => Object.keys(A.currentFiles()).filter((p) => isTourPath(p)).sort();
  function load(path) {
    try { return parseTour(A.textOf(path) ?? A.currentFiles()[path]); }
    catch (e) { toast(`${path}: ${e.message}`, "error"); return null; }
  }

  /* ---------- the card ---------- */
  function clearUi() {
    const ed = A.editor;
    if (!ui) return;
    if (ui.zoneId != null) ed?.changeViewZones((acc) => acc.removeZone(ui.zoneId));
    if (ui.widget) ed?.removeOverlayWidget(ui.widget);
    ui.decos?.clear();
    ui.floating?.remove();
    ui.sub?.dispose();
    ui = null;
  }
  function linkClick(e) {
    const a = e.target.closest("a"); if (!a) return;
    const href = a.getAttribute("href") || "";
    e.preventDefault();
    const m = /^(?:\.\/|\/)?([^#?]+?)(?:#L?(\d+))?$/.exec(decodeURI(href));
    if (!/^[a-z]+:/i.test(href) && m && A.currentFiles()[m[1]] != null) { A.openFile(m[1], { line: m[2] ? +m[2] : undefined }); return; }
    if (/^https?:/i.test(href)) window.open(href, "_blank", "noopener");
  }
  function card(step) {
    const { tour, i } = T, n = tour.steps.length;
    const body = h("div", { class: "tour-md" });
    body.innerHTML = renderMarkdown(step.description || "*No description.*");
    body.addEventListener("click", linkClick);
    return h("div", { class: "tour-card" },
      h("div", { class: "tour-head" },
        h("span", { class: "tour-name", title: T.path }, tour.title),
        h("span", { class: "muted small" }, `Step ${i + 1} of ${n}`),
        h("span", { class: "tour-acts" },
          h("button", { class: "btn sm", disabled: i === 0, onclick: () => go(i - 1) }, "Back"),
          i < n - 1 ? h("button", { class: "btn sm primary", onclick: () => go(i + 1) }, "Next") : h("button", { class: "btn sm primary", onclick: () => end(true) }, "Finish"),
          h("button", { class: "btn icon sm", title: "End the tour", onclick: () => end() }, A.icon("close")))),
      step.title ? h("div", { class: "tour-step-title" }, step.title) : null,
      body);
  }
  function show() {
    clearUi();
    if (!T) return;
    const step = T.tour.steps[T.i], ed = A.editor, M = A.monaco;
    const file = step.file;
    if (!file || A.currentFiles()[file] == null || !ed) {
      // a step with no file (or a file that is gone): a card over the editor
      const note = file && A.currentFiles()[file] == null ? h("p", { class: "tour-missing" }, `${file} is not in this project.`) : null;
      const node = h("div", { class: "tour-floating" }, card(step));
      if (note) node.querySelector(".tour-card").append(note);
      (document.querySelector("#editor-wrap") || document.body).append(node);
      ui = { floating: node };
      return;
    }
    if (A.currentPath() !== file) { opening = true; try { A.openFile(file, { focus: false }); } finally { opening = false; } }
    const model = ed.getModel(), line = stepLine(step, model.getValue());
    const sel = step.selection;
    const range = sel?.start && sel?.end ? new M.Range(sel.start.line, sel.start.character || 1, sel.end.line, sel.end.character || 1) : new M.Range(line, 1, line, 1);
    const decos = ed.createDecorationsCollection([
      { range: new M.Range(line, 1, sel?.end?.line || line, 1), options: { isWholeLine: true, className: "tour-line", linesDecorationsClassName: "tour-gutter" } },
      ...(sel?.start && sel?.end ? [{ range, options: { inlineClassName: "tour-sel" } }] : []),
    ]);
    const node = h("div", { class: "tour-zone" }, card(step));
    const widget = { getId: () => "dexna.tour", getDomNode: () => node, getPosition: () => null };
    ed.addOverlayWidget(widget);
    const place = () => { const li = ed.getLayoutInfo(); node.style.left = li.contentLeft + "px"; node.style.width = Math.max(240, li.contentWidth - li.verticalScrollbarWidth - 16) + "px"; };
    place();
    const zone = { afterLineNumber: sel?.end?.line || line, heightInPx: node.offsetHeight + 8, domNode: h("div"), onDomNodeTop: (top) => { node.style.top = top + 4 + "px"; node.style.visibility = "visible"; } };
    node.style.visibility = "hidden";
    let zoneId;
    ed.changeViewZones((acc) => { zoneId = acc.addZone(zone); });
    const sub = ed.onDidLayoutChange(() => { place(); relayout(); });
    const ro = new ResizeObserver(() => relayout());
    ro.observe(node);
    ui = { zoneId, widget, node, decos, sub: { dispose: () => { sub.dispose(); ro.disconnect(); } }, path: file, zone };
    relayout();
    ed.revealLinesInCenterIfOutsideViewport(line, Math.min(model.getLineCount(), line + Math.ceil((node.offsetHeight + 8) / ed.getOption(M.editor.EditorOption.lineHeight))));
    ed.setPosition({ lineNumber: line, column: model.getLineFirstNonWhitespaceColumn(line) || 1 });
  }
  function relayout() {
    if (!ui?.zone) return;
    const hgt = ui.node.offsetHeight + 8;
    if (hgt === ui.zone.heightInPx) return;
    ui.zone.heightInPx = hgt;
    A.editor.changeViewZones((acc) => acc.layoutZone(ui.zoneId));
  }

  function go(i) {
    if (!T) return;
    if (i < 0 || i >= T.tour.steps.length) return;
    T.i = i;
    show();
  }
  function end(finished) {
    if (!T) return;
    if (finished) toast(`Finished "${T.tour.title}"`, "ok");
    T = null; clearUi();
  }
  function start(path, at = 0) {
    const tour = load(path); if (!tour) return;
    if (!tour.steps.length) { toast(`"${tour.title}" has no steps yet. Open a file, put the cursor on a line and run Code Tour: Add Step Here.`, "info", 7000); T = { path, tour, i: -1 }; return; }
    T = { path, tour, i: Math.min(at, tour.steps.length - 1) };
    show();
  }
  function pickTour(then, { create } = {}) {
    const list = tours();
    if (!list.length && !create) return toast("This project has no tours yet. Run Code Tour: New Tour to make one.", "info", 6000);
    const items = list.map((p) => { const t = (() => { try { return parseTour(A.currentFiles()[p]); } catch (_) { return null; } })(); return { label: t ? t.title : p, detail: t ? `${p}, ${t.steps.length} step${t.steps.length === 1 ? "" : "s"}` : `${p} (not valid JSON)`, run: () => then(p) }; });
    if (create) items.push({ label: "New tour…", detail: "Start a new tour", run: newTour });
    if (items.length === 1 && !create) return items[0].run();
    A.quickPick({ placeholder: "Which tour?", source: () => items });
  }

  /* ---------- writing tours ---------- */
  function write(path, tour) {
    A.writeFiles({ [path]: tourText(tour) });
  }
  async function newTour() {
    const title = await A.promptDialog({ title: "New code tour", message: "A title for the tour. It is saved in .tours/, in the CodeTour format VS Code also reads.", placeholder: "Getting started", okLabel: "Create" });
    if (!title) return;
    const path = tourPathFor(title, (p) => A.currentFiles()[p] != null);
    write(path, { $schema: SCHEMA, title, steps: [] });
    T = { path, tour: load(path), i: -1 };
    clearUi();
    toast(`Made ${path}. Put the cursor on a line and run Code Tour: Add Step Here for each stop.`, "ok", 7000);
  }
  async function addStep() {
    const file = A.currentPath(), ed = A.editor;
    if (!file || file.startsWith("ext:") || !ed?.getModel()) return toast("Open a file and put the cursor on the line the step is about", "info");
    if (!T) return pickTour((p) => { T = { path: p, tour: load(p), i: (load(p)?.steps.length ?? 0) - 1 }; clearUi(); addStep(); }, { create: true });
    const pos = ed.getPosition(), sel = ed.getSelection();
    const description = await A.promptDialog({ title: `Add step to "${T.tour.title}"`, message: `${file}, line ${pos.lineNumber}. What should the reader notice here? (Markdown works; edit the .tour file for longer text.)`, okLabel: "Add Step", raw: true });
    if (description == null || !T) return;
    const tour = load(T.path); if (!tour) return;
    const step = { file, line: pos.lineNumber, description: description.trim() };
    if (sel && !sel.isEmpty() && sel.startLineNumber !== sel.endLineNumber) step.selection = { start: { line: sel.startLineNumber, character: sel.startColumn }, end: { line: sel.endLineNumber, character: sel.endColumn } };
    const at = T.i + 1;
    tour.steps.splice(at, 0, step);
    write(T.path, tour);
    T = { path: T.path, tour, i: at };
    show();
  }
  async function editStep() {
    if (!T || T.i < 0) return toast("Start a tour first", "info");
    const tour = load(T.path); if (!tour) return;
    const s = tour.steps[T.i];
    const v = await A.promptDialog({ title: `Step ${T.i + 1}`, message: "The step's text (Markdown). Edit the .tour file for several lines.", value: s.description, okLabel: "Save", raw: true });
    if (v == null || !T) return;
    s.description = v.trim();
    write(T.path, tour); T.tour = tour; show();
  }
  async function moveStepHere() {
    if (!T || T.i < 0) return toast("Start a tour first", "info");
    const file = A.currentPath(), pos = A.editor?.getPosition();
    if (!file || !pos) return;
    const tour = load(T.path); if (!tour) return;
    const s = tour.steps[T.i];
    Object.assign(s, { file, line: pos.lineNumber }); delete s.pattern; delete s.selection;
    write(T.path, tour); T.tour = tour; show();
  }
  async function deleteStep() {
    if (!T || T.i < 0) return toast("Start a tour first", "info");
    const tour = load(T.path); if (!tour) return;
    const ok = await A.confirmDialog({ title: "Delete step", message: `Delete step ${T.i + 1} of "${tour.title}"?`, okLabel: "Delete", danger: true });
    if (!ok || !T) return;
    tour.steps.splice(T.i, 1);
    write(T.path, tour);
    if (!tour.steps.length) { T = { path: T.path, tour, i: -1 }; clearUi(); return toast("The tour has no steps left", "info"); }
    T = { path: T.path, tour, i: Math.min(T.i, tour.steps.length - 1) };
    show();
  }

  // Keep the card on the right file: hide it when another file is opened, bring it back on the step's file.
  let watching = false, opening = false;
  function watch() {
    if (watching || !A.editor) return;
    watching = true;
    A.editor.onDidChangeModel(() => {
      if (!T || T.i < 0 || opening) return;
      const file = T.tour.steps[T.i]?.file;
      if (ui?.path && A.currentPath() !== ui.path) clearUi();
      else if (!ui && file && A.currentPath() === file) setTimeout(show, 0);
    });
  }
  const need = (f) => () => { watch(); return f(); };

  return {
    isTour: isTourPath,
    start: (p) => { watch(); start(p); },
    active: () => !!T,
    commands: [
      { id: "tour-start", label: "Code Tour: Start Tour…", cat: "Help", run: need(() => pickTour((p) => start(p))) },
      { id: "tour-next", label: "Code Tour: Next Step", cat: "Help", run: () => (T ? go(T.i + 1) : toast("No tour is running", "info")) },
      { id: "tour-prev", label: "Code Tour: Previous Step", cat: "Help", run: () => (T ? go(T.i - 1) : toast("No tour is running", "info")) },
      { id: "tour-end", label: "Code Tour: End Tour", cat: "Help", run: () => end() },
      { id: "tour-new", label: "Code Tour: New Tour…", cat: "Help", run: need(newTour) },
      { id: "tour-add", label: "Code Tour: Add Step Here…", cat: "Help", run: need(addStep) },
      { id: "tour-edit", label: "Code Tour: Edit This Step…", cat: "Help", run: editStep },
      { id: "tour-move", label: "Code Tour: Move This Step to the Cursor", cat: "Help", run: moveStepHere },
      { id: "tour-delete", label: "Code Tour: Delete This Step", cat: "Help", run: deleteStep },
    ],
  };
}
