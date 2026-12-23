// The search box (Ctrl+P, Ctrl+Shift+P and the Search button): files, commands and settings in one list.
import { HINTS, toggles } from "./menus.js";

// Other words people type for a command: id -> words
const WORDS = {
  run: "start play execute launch", stop: "cancel kill end", debug: "breakpoint step", "new-file": "create add", "new-project": "create language start python javascript java", "new-folder": "create directory",
  upload: "open import add image picture from computer", "import-zip": "open upload unzip", download: "export save backup zip", "download-file": "export save", share: "link send url friend", "collab-start": "multiplayer pair friend together share", "delete-project": "remove",
  "rename-project": "change name", "duplicate-project": "copy", "theme-pick": "colors dark light skin mode", theme: "dark light mode night", "bg-pick": "wallpaper animation live", "look-pick": "wallpaper theme style", "zoom-in": "bigger larger text zoom font size", "zoom-out": "smaller text zoom font size",
  settings: "options preferences config", shortcuts: "hotkeys keybindings keys", "keys-change": "hotkey rebind keybinding", format: "beautify prettier black tidy indent clean", "format-all": "beautify prettier tidy", comment: "uncomment disable line", "find-files": "search everywhere all files text", find: "search text", replace: "change find",
  "rename-symbol": "variable refactor change name", wrap: "long lines break", minimap: "overview", packages: "install pip npm library module", console: "repl interactive", terminal: "output", shell: "command line bash", "clear-term": "empty output cls", restart: "reset kernel stuck",
  "scm-commit": "save version git", "scm-view": "git changes", "gh-publish": "upload repository push", "gh-open": "clone repository", "lh-timeline": "undo history previous version restore recover", "lh-deleted": "recover restore undelete trash", "cp-save": "backup checkpoint", "cp-show": "restore backup",
  "lines-sort": "order alphabetical", "lines-unique": "duplicates dedupe", fullscreen: "maximize window", zen: "distraction free focus", split: "side by side two files", "md-preview": "show rendered page image", home: "start welcome", examples: "samples demo games templates", "tests-run-all": "unit check pytest",
  "run-settings": "arguments argv environment stdin", assistant: "ai chat help", focus: "pomodoro timer", activity: "stats time", stats: "lines count", about: "version", "code-image": "screenshot picture", "ambient-pick": "music rain noise", outline: "functions structure", problems: "errors warnings", snippets: "templates",
};
// Shown before you have used anything
const FIRST = ["run", "new-file", "new-project", "examples", "theme-pick", "bg-pick", "shortcuts"];
const MODES = [["", "Everything"], [">", "Commands"], ["@", "This file"], ["#", "Whole project"], [":", "Line"]];

export function createPalette(A, S) {
  const { h, icon, fuzzy, highlight, fileIconSvg, kbLabel } = A;
  const on = toggles(A);

  /* ---------------- commands ---------------- */
  const recentIds = () => A.LS.get("recentCommands", []);
  const used = (key, run) => () => { A.LS.set("recentCommands", [key, ...recentIds().filter((x) => x !== key)].slice(0, 8)); run(); };
  function everyCommand() {
    const own = A.commands().filter((c) => !c.hidden).map((c) => ({ key: c.id, old: A.cmdTitle(c), label: c.label, cat: c.cat || "", kb: c.kb || HINTS[c.id], state: on[c.id], run: c.run }));
    const seen = new Set(own.map((o) => o.label.toLowerCase()));
    return [...own, ...S.editorActions().filter((a) => !seen.has(a.label.toLowerCase())).map((a) => ({ key: a.label, old: a.label, label: a.label, cat: "Editor", run: a.run }))];
  }
  const item = (c, idx) => ({ label: c.label, labelHtml: idx?.length ? highlight(c.label, idx) : null, detail: c.state ? (c.state() ? "On" : "Off") : "", desc: c.label.startsWith(c.cat + ":") ? "" : c.cat, kb: kbLabel(c.kb), run: used(c.key, c.run) });
  /** How well a command fits: the text as typed, then every word somewhere in it, then the other words for it, and last the letters in order. */
  function score(c, t, words, loose) {
    const l = c.label.toLowerCase(), at = l.indexOf(t);
    if (at >= 0) return [3000 - (at ? (/[\s:(]/.test(l[at - 1]) ? 100 : 400) : 0) - l.length, Array.from(t, (_, i) => at + i)];
    const all = `${l} ${c.cat.toLowerCase()}`;
    if (words.every((w) => all.includes(w))) return [2000 - l.length, words.flatMap((w) => { const i = l.indexOf(w); return i < 0 ? [] : Array.from(w, (_, k) => i + k); }).sort((a, b) => a - b)];
    const more = `${all} ${WORDS[c.key] || ""}`;
    if (words.every((w) => more.includes(" " + w) || all.includes(w))) return [1500 - l.length, []];
    if (!loose) return null;
    const m = fuzzy(t, c.label);
    return m && [m.score, m.idx];
  }
  function findCommands(text, loose = true) {
    const t = text.trim().toLowerCase(), words = t.split(/\s+/), recent = recentIds();
    return everyCommand().map((c) => { const s = score(c, t, words, loose); return s && { c, s: s[0] + (recent.includes(c.key) || recent.includes(c.old) ? 60 : 0), idx: s[1] }; })
      .filter(Boolean).sort((a, b) => b.s - a.s).map(({ c, idx }) => item(c, idx));
  }
  function recentCommands(all, n) {
    const by = new Map(all.flatMap((c) => [[c.key, c], [c.old, c]])); // names from before commands were kept by id still count
    return [...new Set(recentIds().map((k) => by.get(k)).filter(Boolean))].slice(0, n);
  }
  function commandList(text) {
    if (text.trim()) return findCommands(text);
    const all = everyCommand(), recent = recentCommands(all, 6), out = [];
    if (recent.length) out.push({ heading: "Used recently" }, ...recent.map((c) => item(c)));
    const groups = new Map();
    for (const c of all) { const g = c.cat || "Other"; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(c); }
    for (const [g, list] of groups) out.push({ heading: g }, ...list.map((c) => ({ ...item(c), desc: "" })));
    return out;
  }

  /* ---------------- files ---------------- */
  const base = (p) => p.slice(p.lastIndexOf("/") + 1), dir = (p) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
  const files = () => { const hidden = S.isExcluded(); return Object.keys(A.project.files).filter((f) => !hidden(f)); };
  const fileItem = (f, idx) => ({ iconHtml: fileIconSvg(f), label: idx ? f : base(f), labelHtml: idx ? highlight(f, idx) : null, detail: idx ? "" : dir(f), desc: A.project.open.includes(f) ? "open" : "", run: () => A.openFile(f) });
  function findFiles(q) {
    const t = q.toLowerCase();
    return files().map((f) => ({ f, m: fuzzy(q, f) })).filter((x) => x.m)
      .map((x) => ({ ...x, s: x.m.score + (base(x.f).toLowerCase().startsWith(t) ? 500 : 0) })).sort((a, b) => b.s - a.s);
  }

  /* ---------------- everything ---------------- */
  function everything(q) {
    const t = q.trim();
    if (!t) {
      const mine = files(), recent = [...new Set([...[...A.project.open].reverse(), ...(A.project.recent || []), ...mine])].filter((f) => mine.includes(f)), all = everyCommand();
      const cmds = [...new Set([...recentCommands(all, 5), ...FIRST.map((id) => all.find((c) => c.key === id)).filter(Boolean)])].slice(0, 7);
      return [...(recent.length ? [{ heading: "Files" }, ...recent.slice(0, 60).map((f) => fileItem(f))] : []), { heading: recentIds().length ? "Commands you used, and a few others" : "Commands to start with" }, ...cmds.map((c) => item(c))];
    }
    const f = findFiles(t), strong = f.some((x) => x.s >= 900), cmds = t.length > 1 ? findCommands(t, false) : [], sets = t.length > 1 ? S.findSettings(t).slice(0, 5) : [];
    const parts = [
      f.length ? [{ heading: "Files" }, ...f.slice(0, strong || !cmds.length ? 40 : 5).map((x) => fileItem(x.f, x.m.idx))] : [],
      cmds.length ? [{ heading: "Commands" }, ...cmds.slice(0, 8), ...(cmds.length > 8 ? [{ label: `All ${cmds.length} matching commands…`, run: () => open(">" + t) }] : [])] : [],
      sets.length ? [{ heading: "Settings" }, ...sets.map((s) => ({ label: s.label, detail: s.page, run: () => S.openSetting(s.key) }))] : []];
    if (!strong && cmds.length) [parts[0], parts[1]] = [parts[1], parts[0]]; // letters that only happen to be in a file's path come second
    const out = parts.flat();
    if (t.length > 1) {
      out.push({ heading: out.length ? "Or" : "No match" });
      if (/^[\w./ -]+\.\w{1,12}$/.test(t) && A.project.files[t] == null) out.push({ iconHtml: fileIconSvg(t), label: `Create ${t}`, run: () => S.createFile(t) });
      out.push({ label: `Search every file for "${t}"`, run: () => S.searchText(t) });
    }
    return out;
  }

  function source(q) {
    if (q.startsWith(">")) return commandList(q.slice(1));
    if (q.startsWith("=")) return S.calcItems(q.slice(1));
    if (q.startsWith("#")) return S.symbolItems(q.slice(1).trim());
    if (q.startsWith("?")) return S.helpItems((p) => open(p));
    if (q.startsWith(":")) return S.lineItems(q.slice(1));
    if (q.startsWith("@")) return S.fileSymbols(q.slice(1));
    return everything(q);
  }

  /** Open the search box; `prefix` picks the kind: ">" commands, "@" and "#" functions and classes, ":" a line, "=" calculator. */
  function open(prefix = "") {
    const modes = h("div", { class: "qp-modes chips", role: "group", "aria-label": "What to search" });
    const box = A.quickPick({ placeholder: "Search files, commands and settings", value: prefix, bar: modes, source: (q) => { mark(q); return source(q); } });
    function mark(q) { const now = MODES.find(([p]) => p && q.startsWith(p))?.[0] ?? (/^[=?]/.test(q) ? null : ""); for (const b of modes.children) { b.classList.toggle("on", b.dataset.id === now); b.setAttribute("aria-pressed", String(b.dataset.id === now)); } }
    for (const [p, name] of MODES) modes.append(h("button", { class: "chip", "data-id": p, title: p ? `Or type ${p} first` : null, onclick: () => box.set(p + box.value.replace(/^[>@#:=?]/, "")) }, name));
    mark(prefix);
    return box;
  }
  return { open, findCommands };
}

/** Command ids mentioned here, for the tests. */
export const PALETTE_IDS = [...Object.keys(WORDS), ...FIRST];
