// Line History: how the selected lines came to be, like `git log -L` but from your Local History, checkpoints
// and what you have now. Each entry says when the lines changed and what they were before.
import { diffLines } from "./diff.js";
import { historyStore } from "./power.js";
import { store as checkpointStore } from "./checkpoints.js";

/**
 * Follows lines [from, to) (0-based, in the newest version) back through versions (oldest first).
 * Returns the changes that touched them, newest first: { time, label, before: [lines], after: [lines], newer, older }.
 * Exported for tests.
 */
export function traceLines(versions, from, to) {
  let s = from, e = Math.max(to, from + 1);
  const out = [];
  for (let k = versions.length - 1; k > 0; k--) {
    const newer = versions[k], older = versions[k - 1], a = older.text.split("\n"), b = newer.text.split("\n"), hunks = diffLines(a, b);
    const touched = hunks.some((h) => (h.bLen ? h.bStart < e && h.bStart + h.bLen > s : h.bStart > s && h.bStart < e));
    // where the range sits in the older version
    let os, oe;
    const inside = hunks.find((h) => h.bLen && h.bStart <= s && s < h.bStart + h.bLen);
    os = inside ? inside.aStart : s + hunks.filter((h) => h.bStart + h.bLen <= s).reduce((d, h) => d + h.aLen - h.bLen, 0);
    const endIn = hunks.find((h) => h.bLen && h.bStart < e && e <= h.bStart + h.bLen);
    oe = endIn ? endIn.aStart + endIn.aLen : e + hunks.filter((h) => h.bStart + h.bLen <= e).reduce((d, h) => d + h.aLen - h.bLen, 0);
    if (touched) out.push({ time: newer.time, label: newer.label, before: a.slice(os, Math.max(os, oe)), after: b.slice(s, e), olderText: older.text, newerText: newer.text });
    s = os; e = oe;
    if (e <= s) break; // the lines did not exist before
  }
  return out;
}

/** The versions of a file to trace through, oldest first, without repeats. */
export function mergeVersions(list, current) {
  const all = [...list, current].sort((a, b) => a.time - b.time), out = [];
  for (const v of all) if (!out.length || out[out.length - 1].text !== v.text) out.push(v);
  return out;
}

export function createLineHistory(A) {
  const { h, toast } = A;
  async function show() {
    const e = A.editor, m = e?.getModel(), path = A.currentPath();
    if (!m || !path || !A.project) return toast("Open a file first", "info");
    const sel = e.getSelection();
    let from = sel.startLineNumber - 1, to = sel.endLineNumber; if (to > from + 1 && sel.endColumn === 1) to--;
    const snaps = (await historyStore.list(A.project.id)).filter((s) => s.path === path).map((s) => ({ text: s.text, time: s.time, label: s.reason || "Saved" }));
    const cps = (await checkpointStore.list(A.project.id)).filter((c) => c.files[path] != null).map((c) => ({ text: c.files[path], time: c.time, label: `Checkpoint "${c.name}"` }));
    const versions = mergeVersions([...snaps, ...cps], { text: m.getValue(), time: Date.now(), label: "Now" });
    if (versions.length < 2) return toast("There is only one version of this file so far. Local History saves one when you start editing and every few minutes while you type, and Checkpoints add more.", "info", 7000);
    const entries = traceLines(versions, from, to).slice(0, 60);
    const lines = m.getValue().split("\n"), now = lines.slice(from, to);
    const row = (cls, sign, l) => h("div", { class: "lh-line " + cls }, h("span", { class: "lh-sign" }, sign), h("span", { class: "lh-text" }, l || " "));
    A.openModal(h("div", { class: "modal lh-modal" },
      h("div", { class: "modal-head" }, `History of ${to - from === 1 ? "line " + (from + 1) : `lines ${from + 1} to ${to}`} in ${path.split("/").pop()}`, h("span", { class: "muted small" }, `  ${versions.length} versions looked at`)),
      h("div", { class: "modal-body lh-body" },
        h("div", { class: "lh-now" }, h("div", { class: "lv-sec" }, "Now"), ...now.map((l) => row("same", " ", l))),
        entries.length ? entries.map((en, i) => h("div", { class: "lh-entry" },
          h("div", { class: "lh-head" }, h("b", {}, i === 0 && en.label === "Now" ? "Changed since the last saved version" : en.label), h("span", { class: "muted small" }, `  ${A.ago(en.time)}, ${new Date(en.time).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}`)),
          ...en.before.map((l) => row("del", "-", l)), ...(en.before.length ? [] : [h("div", { class: "lh-added muted small" }, "These lines were added here")]), ...en.after.map((l) => row("add", "+", l)),
          h("div", { class: "cm-row" },
            h("button", { class: "btn sm", onclick: () => A.showDiff({ original: en.olderText, modified: en.newerText, language: A.langOf(path), path, title: `${path} at this change`, originalLabel: "Before", modifiedLabel: en.label }) }, "Whole file diff"),
            en.before.length ? h("button", { class: "btn sm", onclick: async (ev) => { try { await navigator.clipboard.writeText(en.before.join("\n")); ev.currentTarget.textContent = "Copied"; } catch (_) {} } }, "Copy the old lines") : null))) : [h("div", { class: "muted pad" }, "These lines have not changed in any saved version.")]),
      h("div", { class: "modal-foot" }, h("button", { class: "btn primary", onclick: () => A.closeModal() }, "Close"))));
  }
  const commands = [{ id: "line-history", label: "Show History of the Selected Lines", cat: "File", run: show }];
  function onEditorReady() { A.editor.addAction({ id: "dx.lineHistory", label: "Show History of These Lines", contextMenuGroupId: "navigation", contextMenuOrder: 9, run: () => show() }); }
  return { commands, onEditorReady, show };
}
