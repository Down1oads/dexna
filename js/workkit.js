// Workspace commands: moving between and arranging editor tabs, closing groups of tabs, unsaved changes, file actions
// for the active file, project-wide tidying (trailing spaces, final newlines, tabs, line endings), finding duplicate,
// empty and over-long files and lines, renaming files by pattern, a README and .editorconfig made from the project,
// the file tree as text, the project as one Markdown document, and quick toggles for editor and layout settings.
// The pure functions are exported for tests.

/* ---------- pure helpers ---------- */
const coll = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
/** The project as an indented tree drawn with ├── and └──, folders first. */
export function treeText(paths, root = ".", dirs = []) {
  const tree = {};
  const put = (p, isDir) => { let node = tree; const parts = p.split("/").filter(Boolean); parts.forEach((part, i) => { const last = i === parts.length - 1; node[part] ||= last && !isDir ? null : {}; if (node[part]) node = node[part]; }); };
  paths.forEach((p) => put(p, false)); dirs.forEach((d) => put(d, true));
  const out = [root];
  const walk = (node, pre) => {
    const keys = Object.keys(node).sort((a, b) => (node[a] === null) - (node[b] === null) || coll.compare(a, b));
    keys.forEach((k, i) => {
      const last = i === keys.length - 1;
      out.push(pre + (last ? "└── " : "├── ") + k + (node[k] ? "/" : ""));
      if (node[k]) walk(node[k], pre + (last ? "    " : "│   "));
    });
  };
  walk(tree, "");
  return out.join("\n");
}
export const trimTrailing = (t) => t.replace(/[ \t]+(?=\r?$)/gm, "");
export const ensureFinalNewline = (t) => (t === "" || t.endsWith("\n") ? t : t + "\n");
export const toLF = (t) => t.replace(/\r\n?/g, "\n");
/** Leading tabs to spaces (tabs later on a line are left alone, they are often in strings). */
export const tabsToSpaces = (t, n = 4) => t.replace(/^\t+/gm, (m) => " ".repeat(m.length * n));
const needsTabs = (p) => /(^|\/)(gnu)?makefile$|\.mk$|\.tsv$|\.go$/i.test(p);
/** Rename plan for files whose name matches the pattern (only the last part of each path changes). */
export function planRenames(paths, find, replace) {
  let re;
  try { re = new RegExp(find, "g"); } catch (_) { re = new RegExp(find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"); }
  const taken = new Set(paths), plan = [];
  for (const p of paths) {
    const slash = p.lastIndexOf("/"), dir = p.slice(0, slash + 1), base = p.slice(slash + 1);
    re.lastIndex = 0;
    if (!re.test(base)) continue;
    re.lastIndex = 0;
    const nb = base.replace(re, replace);
    if (!nb || nb === base) continue;
    const to = dir + nb;
    plan.push({ from: p, to, clash: nb.includes("/") || (taken.has(to) && !plan.some((x) => x.from === to)) || plan.some((x) => x.to === to) });
  }
  return plan;
}
const FENCE = { py: "python", js: "javascript", mjs: "javascript", ts: "typescript", jsx: "jsx", tsx: "tsx", html: "html", css: "css", md: "markdown", json: "json", lua: "lua", sql: "sql", sh: "bash", yml: "yaml", yaml: "yaml", toml: "toml", rs: "rust", go: "go", java: "java", c: "c", h: "c", cpp: "cpp", cs: "csharp", rb: "ruby", php: "php", kt: "kotlin", swift: "swift", r: "r", txt: "text", csv: "csv", xml: "xml", svg: "xml" };
export function projectMarkdown(name, files) {
  const parts = [`# ${name}`, "", "```text", treeText(Object.keys(files), name), "```", ""];
  for (const [p, text] of Object.entries(files).sort((a, b) => coll.compare(a[0], b[0]))) {
    const ext = p.includes(".") ? p.slice(p.lastIndexOf(".") + 1).toLowerCase() : "";
    const fence = text.includes("```") ? "````" : "```";
    parts.push(`## ${p}`, "", fence + (FENCE[ext] || ext), text.replace(/\n$/, ""), fence, "");
  }
  return parts.join("\n");
}
const RUN_HINT = { py: "python {f}", js: "node {f}", mjs: "node {f}", ts: "npx tsx {f}", lua: "lua {f}", rb: "ruby {f}", go: "go run {f}", rs: "rustc {f} && ./{b}", c: "cc {f} -o {b} && ./{b}", cpp: "c++ {f} -o {b} && ./{b}", java: "java {f}", sh: "bash {f}", php: "php {f}", r: "Rscript {f}", sql: "sqlite3 < {f}" };
export function readmeFor({ name, files, entry }) {
  const paths = Object.keys(files).filter((p) => !/^\.|\/\./.test(p) && p.toLowerCase() !== "readme.md").sort(coll.compare);
  const main = entry || paths.find((p) => /^(main|index|app)\.\w+$/.test(p)) || paths[0];
  const ext = main?.includes(".") ? main.slice(main.lastIndexOf(".") + 1) : "";
  const lines = [`# ${name}`, "", "A short description of what this project does.", ""];
  if (main) {
    lines.push("## Running it", "", `Open \`${main}\` in Dexna and press F5.`);
    if (ext === "html") lines.push("", `Or open \`${main}\` in a web browser.`);
    else if (RUN_HINT[ext]) lines.push("", "On your own computer:", "", "```sh", RUN_HINT[ext].replace(/\{f\}/g, main).replace(/\{b\}/g, main.replace(/\.\w+$/, "").split("/").pop()), "```");
    lines.push("");
  }
  if (files["requirements.txt"]) lines.push("## Requirements", "", "```sh", "pip install -r requirements.txt", "```", "");
  if (paths.length) {
    lines.push("## Files", "");
    for (const p of paths.slice(0, 40)) lines.push(`- \`${p}\``);
    if (paths.length > 40) lines.push(`- and ${paths.length - 40} more`);
    lines.push("");
  }
  return lines.join("\n");
}
export function editorConfigFor(s) {
  const out = ["root = true", "", "[*]", "charset = utf-8", "end_of_line = lf", `indent_style = ${s.useTabs ? "tab" : "space"}`, `indent_size = ${s.tabSize || 4}`,
    `insert_final_newline = ${s.finalNewline ? "true" : "false"}`, `trim_trailing_whitespace = ${s.trimOnSave ? "true" : "false"}`];
  const per = s.langTabSize || {};
  for (const [lang, size] of Object.entries(per)) {
    const exts = { python: "py", javascript: "{js,mjs,cjs}", typescript: "{ts,tsx}", html: "html", css: "css", json: "json", lua: "lua", yaml: "{yml,yaml}", markdown: "md", go: "go", rust: "rs", java: "java", c: "{c,h}", cpp: "{cpp,hpp,cc}" }[lang];
    if (exts) out.push("", `[*.${exts}]`, `indent_size = ${size}`);
  }
  out.push("", "[{Makefile,*.mk,*.go}]", "indent_style = tab", "", "[*.md]", "trim_trailing_whitespace = false", "");
  return out.join("\n");
}
export function duplicateGroups(entries) {
  const by = new Map();
  for (const [p, key] of entries) { if (key == null) continue; (by.get(key) || by.set(key, []).get(key)).push(p); }
  return [...by.values()].filter((g) => g.length > 1).map((g) => g.sort(coll.compare));
}
const fnv = (bytes) => { let h = 2166136261; for (let i = 0; i < bytes.length; i++) { h ^= bytes[i]; h = Math.imul(h, 16777619); } return (h >>> 0).toString(16) + ":" + bytes.length; };

/* =====================================================================
 * Commands
 * ===================================================================== */
export function createWorkKit(A) {
  const { h, toast } = A;
  const W = () => A.ws;
  const active = () => A.project?.active;
  const needFile = () => { const p = active(); if (!p || p.startsWith("ext:")) { toast("Open a project file first.", "warn"); return null; } return p; };
  const base = (p) => p.slice(p.lastIndexOf("/") + 1);
  const textFiles = () => Object.entries(A.project.files).filter(([p, t]) => typeof t === "string" && !A.project.assets?.[p]);
  const copy = async (text, what) => {
    try { await navigator.clipboard.writeText(text); A.setStatusFlash(`Copied ${what}`); return true; }
    catch (_) { toast("The browser did not allow copying to the clipboard.", "warn"); return false; }
  };
  const openAt = (path, line) => { A.openFile(path, { line }); };

  /* ---------- tabs ---------- */
  function cycleTab(step) {
    const tabs = W().allTabs();
    if (tabs.length < 2) return toast("There is only one tab open.", "info");
    const i = tabs.indexOf(active());
    A.openFile(tabs[(i + step + tabs.length) % tabs.length]);
  }
  function moveTab(step) {
    const p = active(), open = A.project.open, i = open.indexOf(p);
    if (i < 0) return;
    const j = i + step;
    if (j < 0 || j >= open.length || W().isPinned(open[j]) !== W().isPinned(p)) return A.setStatusFlash("The tab is already at the end");
    [open[i], open[j]] = [open[j], open[i]];
    A.persist(); W().renderTabs();
  }
  function closeWhere(test, what) {
    const keys = W().allTabs().filter((k) => !W().isPinned(k) && test(k));
    if (!keys.length) return A.setStatusFlash(`No ${what} to close`);
    keys.forEach((k) => W().closeTab(k, { silent: true }));
    A.setStatusFlash(`Closed ${keys.length} tab${keys.length > 1 ? "s" : ""}`);
  }

  /* ---------- project-wide tidying ---------- */
  async function tidyAll(fn, title, skip = () => false) {
    const changes = {};
    for (const [p, t] of textFiles()) { if (skip(p) || A.project.locked?.includes(p)) continue; const n = fn(t); if (n !== t) changes[p] = n; }
    const n = Object.keys(changes).length;
    if (!n) return toast(`Nothing to change: every file is already fine.`, "info");
    const list = Object.keys(changes).slice(0, 12).join(", ") + (n > 12 ? `, and ${n - 12} more` : "");
    if (!(await A.confirmDialog({ title, message: `This changes ${n} file${n > 1 ? "s" : ""}: ${list}. Each change can be undone in its editor with Ctrl+Z, and Local History keeps the old versions.`, okLabel: "Change" }))) return;
    A.writeFiles(changes);
    if (fn === toLF) for (const p of Object.keys(changes)) A.models.get(p)?.pushEOL(A.monaco.editor.EndOfLineSequence.LF); // a model keeps its own line ending
    toast(`Updated ${n} file${n > 1 ? "s" : ""}`, "ok");
  }
  function resultsPick(placeholder, items, empty) {
    if (!items.length) return toast(empty, "info");
    A.quickPick({ placeholder, source: (q) => items.filter((it) => !q || (it.label + " " + (it.detail || "")).toLowerCase().includes(q.toLowerCase())) });
  }
  function infoModal(title, rows) {
    const node = h("div", { class: "modal ek-info" },
      h("div", { class: "modal-head" }, title),
      h("div", { class: "modal-body" }, h("table", { class: "ek-table" }, ...rows.map(([k, v]) => h("tr", {}, h("td", { class: "muted" }, k), h("td", {}, String(v)))))),
      h("div", { class: "modal-foot" }, h("button", { class: "btn primary", onclick: () => A.closeModal() }, "Close")));
    A.openModal(node); node.querySelector(".btn.primary").focus();
  }
  async function addProjectFile(path, content, what) {
    if (A.project.files[path] != null) {
      const ok = await A.confirmDialog({ title: `${path} exists`, message: `Replace it with a new ${what}? Local History keeps the current version.`, okLabel: "Replace" });
      if (!ok) { A.openFile(path); return; }
      A.writeFiles({ [path]: content }); A.openFile(path);
    } else W().createFile(path, content);
    toast(`Added ${path}`, "ok");
  }

  /* ---------- setting toggles ---------- */
  const flip = (key, label, on, off, fmt) => ({
    run: () => {
      const cur = A.settings[key], next = cur === on ? off() : on;
      if (cur !== on && off !== null) A.LS.set("wkPrev." + key, cur);
      A.setSetting(key, next);
      A.setStatusFlash(`${label}: ${fmt ? fmt(next) : next === on ? "on" : "off"}`);
    },
  });
  const prev = (key, dflt) => () => A.LS.get("wkPrev." + key, dflt);
  const bool = (key, label) => ({ run: () => { const next = !A.settings[key]; A.setSetting(key, next); A.setStatusFlash(`${label}: ${next ? "on" : "off"}`); } });
  const CURSORS = ["line", "block", "underline", "line-thin", "block-outline"];

  const commands = [
    { id: "wk-tab-next", label: "Next Editor Tab", cat: "View", kb: "ctrl+alt+pagedown", run: () => cycleTab(1) },
    { id: "wk-tab-prev", label: "Previous Editor Tab", cat: "View", kb: "ctrl+alt+pageup", run: () => cycleTab(-1) },
    { id: "wk-tab-left", label: "Move Tab Left", cat: "View", run: () => moveTab(-1) },
    { id: "wk-tab-right", label: "Move Tab Right", cat: "View", run: () => moveTab(1) },
    { id: "wk-close-others", label: "Close Other Editors", cat: "View", run: () => closeWhere((k) => k !== active(), "other tabs") },
    { id: "wk-close-all", label: "Close All Editors", cat: "View", run: () => closeWhere(() => true, "tabs") },
    { id: "wk-close-right", label: "Close Editors to the Right", cat: "View", run: () => { const t = W().allTabs(), i = t.indexOf(active()); closeWhere((k) => t.indexOf(k) > i, "tabs to the right"); } },
    { id: "wk-close-saved", label: "Close Saved Editors (keep the ones with unsaved edits)", cat: "View", run: () => closeWhere((k) => !W().dirty.has(k), "saved tabs") },
    { id: "wk-pin", label: "Pin or Unpin This Tab", cat: "View", run: () => { const p = needFile(); if (p) { W().togglePin(p); A.setStatusFlash(W().isPinned(p) ? "Pinned" : "Unpinned"); } } },
    { id: "wk-tab-sort", label: "Sort Tabs by Name", cat: "View", run: () => {
      const open = A.project.open, pinned = open.filter((k) => W().isPinned(k)), rest = open.filter((k) => !W().isPinned(k)).sort((a, b) => coll.compare(base(a), base(b)) || coll.compare(a, b));
      A.project.open = [...pinned, ...rest]; A.persist(); W().renderTabs(); A.setStatusFlash("Sorted the tabs");
    } },
    { id: "wk-revert", label: "Revert File (throw away unsaved edits)", cat: "File", run: async () => {
      const p = needFile(); if (!p) return;
      if (!W().dirty.has(p)) return toast(A.settings.autoSave === "off" ? "This file has no unsaved edits." : "This file has no unsaved edits: auto save keeps saving as you type. File > Local History has older versions.", "info");
      if (!(await A.confirmDialog({ title: "Revert file", message: `Throw away the unsaved edits to ${p}? Ctrl+Z still brings them back while the file is open.`, okLabel: "Revert" }))) return;
      const m = A.modelFor(p), saved = W().dirty.get(p);
      m.pushEditOperations([], [{ range: m.getFullModelRange(), text: saved }], () => null);
      W().dirty.delete(p); A.project.files[p] = saved; W().renderTabs(); A.persist();
      toast(`Reverted ${base(p)}`, "ok");
    } },
    { id: "wk-unsaved-diff", label: "Show Unsaved Changes in This File", cat: "File", run: () => {
      const p = needFile(); if (!p) return;
      if (!W().dirty.has(p)) return toast("This file has no unsaved edits.", "info");
      A.showDiff({ original: W().dirty.get(p), modified: A.modelFor(p).getValue(), path: p, title: `Unsaved changes in ${base(p)}`, originalLabel: "Saved", modifiedLabel: "Now" });
    } },
    { id: "wk-copy-path", label: "Copy Path of Active File", cat: "File", run: () => { const p = needFile(); if (p) copy(p, p); } },
    { id: "wk-copy-name", label: "Copy File Name of Active File", cat: "File", run: () => { const p = needFile(); if (p) copy(base(p), base(p)); } },
    { id: "wk-reveal", label: "Reveal Active File in Explorer", cat: "File", run: () => { const p = needFile(); if (!p) return; W().expandTo(p); W().renderTree(); A.setView("explorer"); W().selectTreeRow(p); } },
    { id: "wk-collapse", label: "Collapse All Folders in Explorer", cat: "File", run: () => { A.project.expanded = []; A.persist(); W().renderTree(); A.setStatusFlash("Collapsed all folders"); } },
    { id: "wk-rename", label: "Rename Active File…", cat: "File", run: () => { const p = needFile(); if (p) W().renameDialog(p); } },
    { id: "wk-dup", label: "Duplicate Active File", cat: "File", run: () => { const p = needFile(); if (p) W().duplicateFile(p); } },
    { id: "wk-delete", label: "Delete Active File…", cat: "File", run: () => { const p = needFile(); if (p) W().deletePath(p); } },
    { id: "wk-new-sibling", label: "New File in This File's Folder…", cat: "File", run: () => { const p = active(); W().newFileDialog(p && !p.startsWith("ext:") && p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : ""); } },
    { id: "wk-info", label: "File Info (size, lines, indentation, line endings)", cat: "File", run: () => {
      const p = needFile(); if (!p) return;
      const m = A.modelFor(p), t = m.getValue(), lines = t.split("\n"), o = m.getOptions();
      const tabsLead = lines.filter((l) => /^\t/.test(l)).length, spacesLead = lines.filter((l) => /^ {2,}/.test(l)).length;
      infoModal(p, [["Language", A.langName(m.getLanguageId())], ["Size", `${new TextEncoder().encode(t).length.toLocaleString()} bytes`], ["Lines", lines.length.toLocaleString()],
        ["Words", (t.match(/\S+/g) || []).length.toLocaleString()], ["Characters", [...t].length.toLocaleString()], ["Longest line", `${Math.max(...lines.map((l) => l.length))} characters`],
        ["Indentation", `${o.insertSpaces ? `${o.tabSize} spaces` : "tabs"} (lines starting with tabs: ${tabsLead}, with spaces: ${spacesLead})`],
        ["Line endings", m.getEOL() === "\r\n" ? "CRLF (Windows)" : "LF"], ["Ends with a newline", t.endsWith("\n") ? "yes" : "no"],
        ["Lines with trailing spaces", lines.filter((l) => /[ \t]$/.test(l)).length], ["Non-ASCII characters", [...t].filter((c) => c.codePointAt(0) > 127).length],
        ["Unsaved edits", W().dirty.has(p) ? "yes" : "no"], ["Pinned", W().isPinned(p) ? "yes" : "no"], ["Locked", A.project.locked?.includes(p) ? "yes" : "no"]]);
    } },
    { id: "wk-tree", label: "Copy File Tree as Text", cat: "File", run: () => {
      const paths = [...Object.keys(A.project.files), ...Object.keys(A.project.assets || {})];
      copy(treeText(paths, A.project.name, A.project.dirs || []), "the file tree");
    } },
    { id: "wk-proj-md", label: "Copy Project as One Markdown Document", cat: "File", run: async () => {
      const files = Object.fromEntries(textFiles().filter(([p, t]) => t.length < 200000 && !/\.(min\.js|lock)$|package-lock\.json$/.test(p)));
      const md = projectMarkdown(A.project.name, files);
      if (!(await copy(md, `${Object.keys(files).length} files as Markdown (${Math.round(md.length / 1024)} KB)`))) A.downloadBlob(new Blob([md], { type: "text/markdown" }), "project.md");
    } },
    { id: "wk-dupes", label: "Find Duplicate Files (same content)", cat: "File", run: () => {
      const entries = [...textFiles().filter(([, t]) => t.trim()).map(([p, t]) => [p, "t:" + t]), ...Object.entries(A.assetFiles?.() || {}).map(([p, b]) => [p, "b:" + fnv(b)])];
      const groups = duplicateGroups(entries);
      resultsPick(`${groups.length} group${groups.length === 1 ? "" : "s"} of identical files. Pick one to open it.`,
        groups.flatMap((g, gi) => g.map((p, i) => ({ iconHtml: A.fileIconSvg(p), label: p, detail: i ? `same as ${g[0]}` : `${g.length} identical files`, desc: `group ${gi + 1}`, run: () => A.openFile(p) }))),
        "No duplicate files: every file is different.");
    } },
    { id: "wk-long", label: "Find Long Lines…", cat: "File", run: async () => {
      const v = await A.promptDialog({ title: "Find long lines", message: "Lines longer than this many characters, in every file.", value: String(A.settings.lineLength || 100), okLabel: "Find" });
      const n = parseInt(v, 10); if (!n) return;
      const items = [];
      for (const [p, t] of textFiles()) t.split("\n").forEach((l, i) => { if (l.length > n && items.length < 2000) items.push({ iconHtml: A.fileIconSvg(p), label: `${p}:${i + 1}`, detail: l.trim().slice(0, 80), desc: `${l.length} chars`, run: () => openAt(p, i + 1) }); });
      resultsPick(`${items.length} line${items.length === 1 ? "" : "s"} over ${n} characters`, items.sort((a, b) => parseInt(b.desc, 10) - parseInt(a.desc, 10)), `No lines over ${n} characters.`);
    } },
    { id: "wk-empty", label: "Find Empty Files", cat: "File", run: () => {
      const empty = textFiles().filter(([, t]) => !t.trim()).map(([p]) => p);
      resultsPick(`${empty.length} empty file${empty.length === 1 ? "" : "s"}`, [
        ...(empty.length > 1 ? [{ label: `Delete all ${empty.length} empty files`, detail: "Local History can bring them back", run: async () => { if (await A.confirmDialog({ title: "Delete empty files", message: empty.join(", "), okLabel: "Delete" })) { A.removeFiles(empty); toast(`Deleted ${empty.length} empty files`, "ok"); } } }] : []),
        ...empty.map((p) => ({ iconHtml: A.fileIconSvg(p), label: p, run: () => A.openFile(p) }))], "No empty files.");
    } },
    { id: "wk-trim-all", label: "Trim Trailing Whitespace in All Files", cat: "File", run: () => tidyAll(trimTrailing, "Trim trailing whitespace", (p) => /\.md$/i.test(p)) },
    { id: "wk-newline-all", label: "Add Missing Final Newlines in All Files", cat: "File", run: () => tidyAll(ensureFinalNewline, "Add final newlines") },
    { id: "wk-tabs-all", label: "Convert Tab Indentation to Spaces in All Files", cat: "File", run: () => tidyAll((t) => tabsToSpaces(t, A.settings.tabSize || 4), "Tabs to spaces", needsTabs) },
    { id: "wk-lf-all", label: "Convert All Files to LF Line Endings", cat: "File", run: () => tidyAll(toLF, "LF line endings", (p) => /\.(bat|cmd)$/i.test(p)) },
    { id: "wk-bulk-rename", label: "Rename Files with a Pattern…", cat: "File", run: async () => {
      const find = await A.promptDialog({ title: "Rename files: find", message: "Text or a regular expression matched against file names (not folders). Example: \\.jsx$ or ^test_", value: "", okLabel: "Next" });
      if (!find) return;
      const replace = await A.promptDialog({ title: "Rename files: replace with", message: `What to put in place of "${find}". $1, $2 refer to groups in ( ).`, value: "", okLabel: "Preview" });
      if (replace == null) return;
      const plan = planRenames([...Object.keys(A.project.files), ...Object.keys(A.project.assets || {})].sort(coll.compare), find, replace);
      if (!plan.length) return toast("No file names match.", "info");
      const bad = plan.filter((x) => x.clash);
      if (bad.length) return toast(`Not renamed: ${bad.map((x) => x.to).slice(0, 4).join(", ")} would clash with another file.`, "error", 6000);
      const ok = await A.confirmDialog({ title: `Rename ${plan.length} file${plan.length > 1 ? "s" : ""}`, message: plan.slice(0, 15).map((x) => `${x.from} → ${x.to}`).join("\n") + (plan.length > 15 ? `\n…and ${plan.length - 15} more` : ""), okLabel: "Rename" });
      if (!ok) return;
      for (const x of plan) A.movePath(x.from, x.to);
      toast(`Renamed ${plan.length} file${plan.length > 1 ? "s" : ""}`, "ok");
    } },
    { id: "wk-readme", label: "Add README.md (made from this project)", cat: "File", run: () => addProjectFile("README.md", readmeFor({ name: A.project.name, files: A.project.files, entry: A.project.entry }), "README") },
    { id: "wk-editorconfig", label: "Add .editorconfig (from your settings)", cat: "File", run: () => addProjectFile(".editorconfig", editorConfigFor(A.settings), ".editorconfig") },

    { id: "wk-ln", label: "Toggle Line Numbers", cat: "View", ...flip("lineNumbers", "Line numbers", "off", prev("lineNumbers", "on"), (v) => (v === "off" ? "off" : "on")) },
    { id: "wk-ln-rel", label: "Toggle Relative Line Numbers", cat: "View", ...flip("lineNumbers", "Relative line numbers", "relative", () => "on") },
    { id: "wk-ws", label: "Toggle Render Whitespace", cat: "View", ...flip("renderWhitespace", "Whitespace dots", "all", prev("renderWhitespace", "selection"), (v) => (v === "all" ? "always" : "only in selections")) },
    { id: "wk-sticky", label: "Toggle Sticky Scroll", cat: "View", ...bool("stickyScroll", "Sticky scroll") },
    { id: "wk-crumbs", label: "Toggle Breadcrumbs", cat: "View", ...bool("showBreadcrumbs", "Breadcrumbs") },
    { id: "wk-tabsbar", label: "Toggle Editor Tab Bar", cat: "View", ...bool("showTabs", "Tab bar") },
    { id: "wk-centered", label: "Toggle Centered Layout", cat: "View", ...bool("centered", "Centered editor") },
    { id: "wk-panel-max", label: "Toggle Maximized Panel", cat: "View", run: () => { const app = document.getElementById("app"); if (app.classList.contains("no-panel")) A.showPanel(); app.classList.toggle("panel-max"); A.setStatusFlash(app.classList.contains("panel-max") ? "Panel maximized" : "Panel restored"); } },
    { id: "wk-brackets", label: "Toggle Bracket Pair Colors", cat: "View", ...bool("bracketColors", "Bracket pair colors") },
    { id: "wk-guides", label: "Toggle Indentation Guides", cat: "View", ...flip("guides", "Guides", "none", prev("guides", "both"), (v) => (v === "none" ? "off" : "on")) },
    { id: "wk-folding", label: "Toggle Code Folding Arrows", cat: "View", ...bool("folding", "Code folding") },
    { id: "wk-ligatures", label: "Toggle Font Ligatures", cat: "View", ...bool("fontLigatures", "Font ligatures") },
    { id: "wk-cursor-style", label: "Next Cursor Style (line, block, underline…)", cat: "View", run: () => { const i = CURSORS.indexOf(A.settings.cursorStyle); const next = CURSORS[(i + 1) % CURSORS.length]; A.setSetting("cursorStyle", next); A.setStatusFlash(`Cursor: ${next.replace("-", " ")}`); } },
    { id: "wk-fos", label: "Toggle Format on Save", cat: "Preferences", ...bool("formatOnSave", "Format on save") },
    { id: "wk-autosave", label: "Toggle Auto Save", cat: "Preferences", ...flip("autoSave", "Auto save", "off", prev("autoSave", "delay"), (v) => (v === "off" ? "off, save with Ctrl+S" : "on")) },
    { id: "wk-suggest", label: "Toggle Suggestions While Typing", cat: "Preferences", ...bool("suggestWhileTyping", "Suggestions while typing") },
    { id: "wk-autoclose", label: "Toggle Auto Closing Brackets and Quotes", cat: "Preferences", ...flip("autoClose", "Auto closing brackets", "never", prev("autoClose", "languageDefined"), (v) => (v === "never" ? "off" : "on")) },
    { id: "wk-inlay", label: "Toggle Inlay Hints (JavaScript and TypeScript)", cat: "Preferences", ...flip("inlayHints", "Inlay hints", "on", () => "off") },
  ];
  return { commands };
}
