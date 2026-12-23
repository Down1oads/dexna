// Three things people miss from VS Code and its extensions:
//  - Merge conflicts: colored blocks and "Accept Current / Incoming / Both / Compare" buttons above each conflict.
//  - Inline blame (like GitLens): who/when/what last changed the line you are on, taken from Local History and Checkpoints.
//  - Hex viewer: any file or image as offsets, bytes and text, with go-to-offset and search.
import { traceLines, mergeVersions } from "./linehistory.js";
import { historyStore } from "./power.js";
import { store as checkpointStore } from "./checkpoints.js";

/* ------------------------------------------------------------------ merge conflicts */
/** Finds conflict blocks. Each: { start, base, mid, end (0-based line numbers), cur, inc (labels) }. Handles diff3 (|||||||) too. */
export function findConflicts(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    if (!/^<{7}(?: |$)/.test(lines[i])) continue;
    let base = -1, mid = -1, end = -1;
    for (let j = i + 1; j < lines.length; j++) {
      const l = lines[j];
      if (/^<{7}(?: |$)/.test(l)) break; // a new one starts: this one is broken
      if (base < 0 && mid < 0 && /^\|{7}(?: |$)/.test(l)) base = j;
      else if (mid < 0 && /^={7}$/.test(l)) mid = j;
      else if (mid >= 0 && /^>{7}(?: |$)/.test(l)) { end = j; break; }
    }
    if (mid >= 0 && end >= 0) { out.push({ start: i, base, mid, end, cur: lines[i].slice(8).trim(), inc: lines[end].slice(8).trim() }); i = end; }
  }
  return out;
}
const sliceOf = (lines, c, which) => (which === "current" ? lines.slice(c.start + 1, c.base >= 0 ? c.base : c.mid) : which === "incoming" ? lines.slice(c.mid + 1, c.end) : lines.slice(c.base + 1, c.mid));
/** The lines with one conflict resolved: choice is "current", "incoming", "both" (current then incoming) or "base". */
export function resolveConflict(lines, c, choice) {
  const keep = choice === "both" ? [...sliceOf(lines, c, "current"), ...sliceOf(lines, c, "incoming")] : choice === "base" && c.base >= 0 ? sliceOf(lines, c, "base") : sliceOf(lines, c, choice === "incoming" ? "incoming" : "current");
  return [...lines.slice(0, c.start), ...keep, ...lines.slice(c.end + 1)];
}
export function resolveAll(lines, choice) {
  let cs = findConflicts(lines), guard = 0;
  while (cs.length && guard++ < 5000) lines = resolveConflict(lines, cs[cs.length - 1], choice), cs = findConflicts(lines);
  return lines;
}

/* ------------------------------------------------------------------ hex view */
export function hexRows(bytes, from, count) {
  const rows = [];
  for (let off = from; off < Math.min(bytes.length, from + count); off += 16) {
    const chunk = bytes.subarray(off, Math.min(bytes.length, off + 16));
    rows.push({ off, hex: [...chunk].map((b) => b.toString(16).padStart(2, "0")), text: [...chunk].map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : ".")).join("") });
  }
  return rows;
}
/** Finds a pattern given as text ("hello") or hex bytes ("de ad be ef", "0xff00"). Returns the byte offset or -1. */
export function findBytes(bytes, query, from = 0) {
  let pat;
  const q = query.trim();
  if (/^(0x)?([0-9a-f]{2}[\s,]*)+$/i.test(q) && /[\s,]|^0x/i.test(q)) pat = Uint8Array.from((q.replace(/0x|[\s,]/gi, "").match(/../g) || []).map((x) => parseInt(x, 16)));
  else pat = new TextEncoder().encode(q);
  if (!pat.length) return -1;
  outer: for (let i = from; i + pat.length <= bytes.length; i++) { for (let j = 0; j < pat.length; j++) if (bytes[i + j] !== pat[j]) continue outer; return i; }
  return -1;
}

export function createEditorX(A) {
  const { h, toast } = A;
  const ed = () => A.editor;
  let applying = false;

  /* ---------------- merge conflicts ---------------- */
  let conflictDecos = null, lensCmd = null, conflictKey = null;
  function mergeText(model, lines) { applying = true; ed().pushUndoStop(); ed().executeEdits("conflict", [{ range: model.getFullModelRange(), text: lines.join(model.getEOL()) }]); ed().pushUndoStop(); applying = false; }
  function resolveAt(model, startLine, choice) {
    const lines = model.getLinesContent(), c = findConflicts(lines).find((x) => x.start === startLine - 1);
    if (!c) return;
    // edit only the block so the cursor and undo history stay sensible
    const keep = choice === "both" ? [...sliceOf(lines, c, "current"), ...sliceOf(lines, c, "incoming")] : choice === "base" ? sliceOf(lines, c, "base") : sliceOf(lines, c, choice);
    const range = new A.monaco.Range(c.start + 1, 1, c.end + 1, model.getLineMaxColumn(c.end + 1));
    ed().pushUndoStop(); ed().executeEdits("conflict", [{ range, text: keep.join(model.getEOL()) }]); ed().pushUndoStop();
  }
  function compareAt(model, startLine) {
    const lines = model.getLinesContent(), c = findConflicts(lines).find((x) => x.start === startLine - 1);
    if (!c) return;
    A.showDiff({ original: sliceOf(lines, c, "current").join("\n"), modified: sliceOf(lines, c, "incoming").join("\n"), language: A.langOf(A.currentPath()), path: A.currentPath(), title: "Current change and incoming change", originalLabel: "Current" + (c.cur ? " (" + c.cur + ")" : ""), modifiedLabel: "Incoming" + (c.inc ? " (" + c.inc + ")" : "") });
  }
  function decorateConflicts() {
    const e = ed(), model = e?.getModel(); if (!model) return;
    conflictDecos ||= e.createDecorationsCollection();
    const m = A.monaco, d = [];
    if (model.getLineCount() < 40000) for (const c of findConflicts(model.getLinesContent())) {
      const line = (a, b, cls, extra = {}) => { if (b >= a) d.push({ range: new m.Range(a, 1, b, 1), options: { isWholeLine: true, className: cls, overviewRuler: extra.ruler ? { color: extra.ruler, position: m.editor.OverviewRulerLane.Full } : undefined, ...extra.opts } }); };
      line(c.start + 1, c.start + 1, "cf-marker cf-marker-cur"); line(c.start + 2, (c.base >= 0 ? c.base : c.mid), "cf-current", { ruler: "#40a96880" });
      if (c.base >= 0) { line(c.base + 1, c.base + 1, "cf-marker"); line(c.base + 2, c.mid, "cf-base"); }
      line(c.mid + 1, c.mid + 1, "cf-marker"); line(c.mid + 2, c.end, "cf-incoming", { ruler: "#3b82f680" }); line(c.end + 1, c.end + 1, "cf-marker cf-marker-inc");
    }
    conflictDecos.set(d);
    (conflictKey ||= e.createContextKey("dexnaConflicts", false)).set(d.length > 0);
  }
  const refreshConflicts = A.debounce(decorateConflicts, 150);
  const countConflicts = () => { const m = ed()?.getModel(); return m ? findConflicts(m.getLinesContent()).length : 0; };
  function goConflict(dir) {
    const e = ed(), m = e?.getModel(); if (!m) return;
    const cs = findConflicts(m.getLinesContent()); if (!cs.length) return toast("There are no merge conflicts in this file", "info");
    const line = e.getPosition().lineNumber - 1;
    const next = dir > 0 ? cs.find((c) => c.start > line) || cs[0] : [...cs].reverse().find((c) => c.start < line) || cs[cs.length - 1];
    e.setPosition({ lineNumber: next.start + 1, column: 1 }); e.revealLineInCenter(next.start + 1); e.focus();
  }
  function acceptAll(choice) {
    const m = ed()?.getModel(); if (!m) return;
    const n = countConflicts(); if (!n) return toast("There are no merge conflicts in this file", "info");
    mergeText(m, resolveAll(m.getLinesContent(), choice)); decorateConflicts();
    toast(`Resolved ${n} conflict${n === 1 ? "" : "s"} with ${choice === "both" ? "both changes" : "the " + choice + " change"}`, "ok", 3000);
  }

  /* ---------------- inline blame ---------------- */
  let blameOn = !!A.LS.get("inlineBlame", false), blameDecos = null, versionsCache = { path: null, at: 0, versions: null }, blameSeq = 0;
  async function versionsFor(path, model) {
    const now = Date.now();
    if (versionsCache.path !== path || versionsCache.vid !== model.getVersionId() || now - versionsCache.at > 3000) {
      const snaps = (await historyStore.list(A.project.id)).filter((s) => s.path === path).map((s) => ({ text: s.text, time: s.time, label: s.reason || "Saved" }));
      const cps = (await checkpointStore.list(A.project.id)).filter((c) => c.files[path] != null).map((c) => ({ text: c.files[path], time: c.time, label: `Checkpoint "${c.name}"` }));
      versionsCache = { path, at: now, vid: model.getVersionId(), saved: [...snaps, ...cps] };
    }
    return mergeVersions(versionsCache.saved, { text: model.getValue(), time: now, label: "Now" }).slice(-40);
  }
  async function showBlame() {
    const e = ed(), model = e?.getModel(), path = A.currentPath();
    blameDecos ||= e?.createDecorationsCollection();
    if (!blameOn || !model || !path || !A.project) { blameDecos?.set([]); return; }
    const seq = ++blameSeq, line = e.getPosition().lineNumber;
    let text = "";
    try {
      const versions = await versionsFor(path, model);
      if (seq !== blameSeq) return;
      if (versions.length < 2) text = "Only one version so far";
      else {
        const hit = traceLines(versions, line - 1, line)[0];
        text = !hit ? "Same since the first saved version" : hit.label === "Now" ? "Changed since the last saved version" : `${A.ago(hit.time)}, ${hit.label}`;
      }
    } catch (_) { return; }
    if (seq !== blameSeq) return;
    blameDecos.set([{ range: new A.monaco.Range(line, model.getLineMaxColumn(line), line, model.getLineMaxColumn(line)), options: { after: { content: "    " + text, inlineClassName: "blame-ghost" }, showIfCollapsed: true } }]);
  }
  const refreshBlame = A.debounce(showBlame, 300);
  function toggleBlame() { blameOn = !blameOn; A.LS.set("inlineBlame", blameOn); if (blameOn) showBlame(); else blameDecos?.set([]); toast(blameOn ? "Inline blame on: the line you are on says when it last changed (from Local History and Checkpoints)" : "Inline blame off", "ok", 3500); }

  /* ---------------- hex view ---------------- */
  function bytesOf(path) {
    const asset = A.assetFiles?.()[path]; if (asset) return asset instanceof Uint8Array ? asset : new Uint8Array(asset);
    const t = A.textOf(path); return t == null ? null : new TextEncoder().encode(t);
  }
  function openHex(path = A.currentPath()) {
    const pick = () => {
      const all = [...Object.keys(A.currentFiles()), ...Object.keys(A.assetFiles?.() || {})];
      A.quickPick({ placeholder: "Open which file as hex?", source: (q) => all.filter((f) => !q || A.fuzzy(q, f)).slice(0, 80).map((f) => ({ label: f, run: () => openHex(f) })) });
    };
    if (!path) return pick();
    const bytes = bytesOf(path); if (!bytes) return pick();
    const PAGE = 4096; let from = 0, mark = null;
    const body = h("div", { class: "hx-body" }), info = h("span", { class: "muted small" });
    const goIn = h("input", { class: "hx-in", placeholder: "Go to offset (0x1f4 or 500)", spellcheck: "false" });
    const findIn = h("input", { class: "hx-in", placeholder: "Find text or bytes (de ad be ef)", spellcheck: "false" });
    const total = bytes.length;
    const draw = () => {
      const rows = hexRows(bytes, from, PAGE);
      body.replaceChildren(h("div", { class: "hx-row hx-head" }, h("span", { class: "hx-off" }, "Offset"), h("span", { class: "hx-hex" }, Array.from({ length: 16 }, (_, i) => i.toString(16).toUpperCase().padStart(2, "0")).join(" ")), h("span", { class: "hx-txt" }, "Text")),
        ...rows.map((r) => {
          const cells = r.hex.map((x, i) => h("span", { class: "hx-b" + (mark && r.off + i >= mark.from && r.off + i < mark.to ? " hit" : "") }, x));
          const txt = [...r.text].map((ch, i) => h("span", { class: mark && r.off + i >= mark.from && r.off + i < mark.to ? "hit" : "" }, ch));
          return h("div", { class: "hx-row" }, h("span", { class: "hx-off" }, r.off.toString(16).padStart(8, "0")), h("span", { class: "hx-hex" }, ...cells), h("span", { class: "hx-txt" }, ...txt));
        }));
      info.textContent = total ? `${from.toString(16)} to ${Math.min(total, from + PAGE).toString(16)} of ${total.toString(16)} (${total.toLocaleString()} bytes)` : "This file is empty";
    };
    const jump = (off) => { from = Math.max(0, Math.min(Math.max(0, total - 1), off)) & ~15; draw(); };
    goIn.addEventListener("keydown", (e) => { if (e.key !== "Enter") return; const v = goIn.value.trim(), n = /^0x/i.test(v) ? parseInt(v, 16) : /^[0-9a-f]+$/i.test(v) && /[a-f]/i.test(v) ? parseInt(v, 16) : parseInt(v, 10); if (Number.isNaN(n)) return toast("Type an offset like 0x1f4 or 500", "info"); mark = null; jump(n); });
    let lastFind = -1;
    findIn.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      const q = findIn.value; if (!q.trim()) return;
      let idx = findBytes(bytes, q, lastFind + 1); if (idx < 0 && lastFind >= 0) idx = findBytes(bytes, q, 0);
      if (idx < 0) { lastFind = -1; mark = null; draw(); return toast("Not found", "info", 1800); }
      lastFind = idx; const len = /^(0x)?([0-9a-f]{2}[\s,]*)+$/i.test(q.trim()) && /[\s,]|^0x/i.test(q.trim()) ? q.replace(/0x|[\s,]/gi, "").length / 2 : new TextEncoder().encode(q.trim()).length;
      mark = { from: idx, to: idx + len }; jump(idx); toast(`Found at offset ${idx.toString(16)} (${idx})`, "ok", 1800);
    });
    A.openModal(h("div", { class: "modal hx-modal" },
      h("div", { class: "modal-head" }, `Hex: ${path}`, h("span", { class: "muted small" }, "  ", info)),
      h("div", { class: "modal-body" }, h("div", { class: "hx-bar" }, goIn, findIn), body),
      h("div", { class: "modal-foot" }, h("button", { class: "btn", onclick: () => { mark = null; jump(from - PAGE); } }, "Previous page"), h("button", { class: "btn", onclick: () => { mark = null; jump(from + PAGE); } }, "Next page"), h("button", { class: "btn primary", onclick: () => A.closeModal() }, "Close"))));
    draw();
  }

  /* ---------------- wiring ---------------- */
  function onEditorReady() {
    const e = ed(), m = A.monaco;
    lensCmd = {
      current: e.addCommand(0, (_, model, line) => resolveAt(e.getModel(), line, "current")),
      incoming: e.addCommand(0, (_, model, line) => resolveAt(e.getModel(), line, "incoming")),
      both: e.addCommand(0, (_, model, line) => resolveAt(e.getModel(), line, "both")),
      base: e.addCommand(0, (_, model, line) => resolveAt(e.getModel(), line, "base")),
      compare: e.addCommand(0, (_, model, line) => compareAt(e.getModel(), line)),
    };
    m.languages.registerCodeLensProvider("*", {
      provideCodeLenses(model) {
        if (model.getLineCount() > 40000) return { lenses: [], dispose() {} };
        const lenses = [];
        for (const c of findConflicts(model.getLinesContent())) {
          const r = new m.Range(c.start + 1, 1, c.start + 1, 1), L = c.start + 1;
          const add = (id, title) => lenses.push({ range: r, command: { id, title, arguments: [model, L] } });
          add(lensCmd.current, "Accept Current Change"); add(lensCmd.incoming, "Accept Incoming Change"); add(lensCmd.both, "Accept Both Changes");
          if (c.base >= 0) add(lensCmd.base, "Accept Base"); add(lensCmd.compare, "Compare Changes");
        }
        return { lenses, dispose() {} };
      },
    });
    let warned = new Set();
    const onModel = () => {
      decorateConflicts(); blameDecos?.set([]); showBlame();
      const p = A.currentPath(), n = countConflicts();
      if (n && p && !warned.has(p)) { warned.add(p); toast(`${p} has ${n} merge conflict${n === 1 ? "" : "s"}. Use the buttons above each one, or run "Merge Conflict: Accept All Current".`, "warn", 7000); }
    };
    e.onDidChangeModel(onModel);
    e.onDidChangeModelContent(() => { if (!applying) refreshConflicts(); if (blameOn) refreshBlame(); });
    e.onDidChangeCursorPosition(() => { if (blameOn) refreshBlame(); });
    onModel();
    e.addAction({ id: "dx.nextConflict", label: "Go to Next Merge Conflict", contextMenuGroupId: "navigation", contextMenuOrder: 10, precondition: "dexnaConflicts", run: () => goConflict(1) });
  }

  const commands = [
    { id: "cf-next", label: "Merge Conflict: Go to Next", cat: "Git", run: () => goConflict(1) },
    { id: "cf-prev", label: "Merge Conflict: Go to Previous", cat: "Git", run: () => goConflict(-1) },
    { id: "cf-cur", label: "Merge Conflict: Accept All Current", cat: "Git", run: () => acceptAll("current") },
    { id: "cf-inc", label: "Merge Conflict: Accept All Incoming", cat: "Git", run: () => acceptAll("incoming") },
    { id: "cf-both", label: "Merge Conflict: Accept All Both", cat: "Git", run: () => acceptAll("both") },
    { id: "blame", label: "Toggle Inline Blame (When a Line Last Changed)", cat: "Git", run: toggleBlame },
    { id: "hex", label: "Open as Hex…", cat: "View", run: () => openHex() },
  ];
  return { commands, onEditorReady, openHex, findConflicts };
}
