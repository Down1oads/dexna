// Menus: the menu bar (short menus with submenus), right-click menus, and the Menu button on narrow screens.

/* An entry is a command id, "id|Other label", "-" for a line, or { name, items } for a submenu.
 * Everything that is not here is still in the search (Ctrl+Shift+P). */
export const MENUS = [
  { name: "File", items: [
    "new-file",
    { name: "New", items: ["new-folder|Folder…", "new-project|Project (choose a language)…", "tpl-new|Project from a Template…", "new-from-clip|File from the Clipboard…", "-",
      "nb-new|Jupyter Notebook", "sl-new|Slide Deck", "kb-new|Kanban Board", "http-new|HTTP Requests", "-",
      "spr-new|Pixel Art…", "tm-new|Tile Map…", "mus-new|Song", "sfx-open|Sound Effect…", "circ-new|Logic Circuit…"] },
    { name: "Open", items: ["quick-open|File in This Project…", "recent-files|Recent File…", "-", "upload|Files from This Device…", "import-zip|Project from a ZIP…", "import-url|File from a Web Address…", "-",
      "gh-open|GitHub Repository…", "gh-gist-open|GitHub Gist…", "-", "examples|Example…", "tm-open|Tile Map…", "mus-open|Song…", "circ-open|Circuit…", "spr-edit|Image in the Pixel Editor…", "kb-open|This File as a Kanban Board"] },
    "-", "save",
    { name: "Earlier Versions", items: ["lh-timeline|Versions of This File", "history-replay|Replay How This File Was Written…", "lh-deleted|Bring Back a Deleted File…", "wk-revert|Undo Unsaved Edits in This File", "-", "cp-save|Save a Snapshot of the Project…", "cp-show|Project Snapshots…"] },
    { name: "Share", items: ["share|Link to This Project…", "collab-start|Code Together Live…", "collab-join|Join a Live Lobby…", "-", "code-image|Picture of the Code…", "gh-gist|GitHub Gist…", "gh-pages|Website on GitHub Pages…"] },
    { name: "Download", items: ["download|Project as a ZIP", "download-file|This File", "export-single-html|Web Page as One HTML File", "wk-proj-md|Copy the Project as One Document"] },
    { name: "Project", items: ["rename-project|Rename…", "duplicate-project|Duplicate…", "tpl-save|Save as a Template…", "stats|Statistics", "-",
      "wk-readme|Add a README", "add-license|Add a License…", "add-gitignore|Add .gitignore…", "wk-editorconfig|Add .editorconfig", "-", "cmp-project|Compare with Another Project…", "cmp-copy|Copy a File from Another Project…", "-", "delete-project|Delete…"] },
    { name: "Clean Up Files", items: ["wk-bulk-rename|Rename Many Files…", "format-all|Format All Files", "wk-trim-all|Remove Trailing Spaces Everywhere", "wk-lf-all|Use LF Line Endings Everywhere", "wk-dupes|Find Duplicate Files", "wk-empty|Find Empty Files"] },
    "-", "close-tab|Close Tab", "tab-reopen|Reopen Closed Tab"] },

  { name: "Edit", items: [
    "undo", "redo", "-", "cut", "copy", "paste", "-", "find", "replace", "find-files", "-", "comment|Comment or Uncomment", "format", "rename-symbol|Rename Everywhere",
    "-",
    { name: "Lines", items: ["lines-sort|Sort (A to Z, numbers in order)", "lines-sort-desc|Sort (Z to A)", "lines-sort-len|Sort by Length", "ek-sort-col|Sort by Column…", "lines-reverse|Reverse", "-", "lines-unique|Remove Duplicates", "lines-empty|Remove Empty Lines", "lines-trim|Remove Trailing Spaces", "ek-keep|Keep Only Lines Matching…", "ek-drop|Remove Lines Matching…", "-",
      "ek-prefix|Add Text Before Each Line…", "ek-suffix|Add Text After Each Line…", "lines-number|Number the Lines", "align|Line Up on a Character…", "ek-texttable|Format as a Table"] },
    { name: "Change Text", items: ["case-camel|camelCase", "case-snake|snake_case", "case-pascal|PascalCase", "case-kebab|kebab-case", "case-constant|CONSTANT_CASE", "case-title|Title Case", "case-upper|UPPER CASE", "case-lower|lower case", "-",
      "enc-b64|To Base64", "dec-b64|From Base64", "enc-url|To URL Encoding", "dec-url|From URL Encoding", "calc-sel|Work Out the Math", "surround|Surround With…", "transform|More…"] },
    { name: "Insert", items: ["snippet-insert|Snippet…", "ek-symbol|Symbol…", "ek-color|Color…", "ek-seq|Numbers at the Cursors…", "ins-date|Date and Time", "ins-uuid|UUID", "dk-sample|Sample Data…", "ek-ins-path|Path to a Project File…", "comment-add|Review Comment on This Line…"] },
    { name: "Improve Code", items: ["extract-variable|Extract Variable…", "extract-variable-all|Extract Variable Everywhere…", "extract-function|Extract Function (Python)…", "ek-extract-file|Move to a New File…", "organize|Organize Imports (Python)", "docstring|Write a Docstring (Python)", "generate-tests|Write Tests for This Function (Python)", "ek-log|Print the Selected Value"] },
    { name: "Many Cursors and Macros", items: ["ek-select-re|Select Everything Matching…", "-", "mc-record|Start or Stop Recording a Macro", "mc-play|Play the Macro", "mc-play-n|Play It Several Times…", "mc-lines|Play It on Each Selected Line", "mc-save|Save the Macro…", "mc-saved|Saved Macros…"] },
    { name: "Clipboard and Snippets", items: ["clip-paste|Clipboard History…", "compare-clip|Compare This File with the Clipboard", "-", "snippet-save|Save Selection as a Snippet", "snippets|Your Snippets…"] },
    { name: "Markdown and JSON", items: ["md-table|Tidy Up Table", "ek-md-table|Insert Table…", "md-toc|Table of Contents", "ek-md-image|Insert Image…", "ek-md-link|Insert Link…", "md-export-html|Export as a Web Page", "md-print|Print or Save as PDF", "-", "sl-present|Present as Slides", "sl-export|Export Slides", "-", "json-sort|Sort JSON Keys"] }] },

  { name: "View", items: [
    "quick-open|Search Everything…", "palette|All Commands…", "-",
    { name: "Side Bar", items: ["sidebar|Show the Side Bar", "-", "explorer|Files", "find-files|Search", "scm-view|Source Control", "outline|Outline", "debug-view|Run and Debug", "packages|Packages", "tools-view|Toolbox", "assistant|Assistant"] },
    { name: "Bottom Panel", items: ["panel|Show the Panel", "wk-panel-max|Maximize", "-", "terminal|Terminal", "shell|Shell", "console|Python Console", "problems|Problems", "variables|Variables", "plots|Plots", "todos|To-dos", "bm-list|Bookmarks", "tests-show|Tests", "notes|Notes"] },
    { name: "Look", items: ["theme|Switch Light or Dark", "theme-pick|Color Theme…", "bg-pick|Background…", "bg-surprise|Surprise Me with a Background", "look-pick|Theme and Background Together…", "ambient-pick|Ambient Sound…", "-", "zoom-in|Bigger Text", "zoom-out|Smaller Text", "-", "theme-new|Make a Theme…", "theme-picture|Theme from a Picture…", "theme-import|Import a Theme…"] },
    { name: "Layout", items: ["layout-sidebar-side|Side Bar on the Right", "layout-panel-side|Panel on the Right", "layout-activitybar|Icons on the Side", "layout-statusbar|Status Bar", "wk-tabsbar|Tab Bar", "wk-crumbs|Path above the Code", "oe-toggle|Open Files in the Explorer", "wk-centered|Centered Column"] },
    { name: "In the Editor", items: ["wrap|Wrap Long Lines", "minimap|Minimap", "wk-ln|Line Numbers", "wk-ws|Spaces and Tabs", "wk-sticky|Sticky Scroll", "uses-toggle|Use Counts", "error-lens|Problems at the End of the Line", "blame|Who Changed This Line"] },
    "-", "md-preview|Preview", "split|Split Editor", "-", "zen|Zen Mode", "focus-mode|Focus Mode", "typewriter|Typewriter Scrolling", "presentation|Presentation Mode", "fullscreen|Full Screen"] },

  { name: "Go", items: [
    "nav-back|Back", "nav-forward|Forward", "nav-last-edit|Last Edit", "-", "quick-open|File…", "goto-line|Line…", "goto-symbol|Function or Class in This File…", "project-symbols|Function or Class in the Project…", "goto-def|Definition", "-",
    "bm-toggle|Bookmark This Line", "bm-next|Next Bookmark", "bm-prev|Previous Bookmark", "bm-list|All Bookmarks", "-", "comments-show|Review Comments", "tour-start|Take a Code Tour…",
    { name: "Make a Code Tour", items: ["tour-new|New Tour…", "tour-add|Add a Step Here…"] }] },

  { name: "Run", items: [
    "run|Run", "debug|Debug", "stop|Stop", "run-sel|Run the Selection", "run-on-save|Run on Save", "-",
    { name: "Run With", items: ["run-values|Values Shown in the Code", "run-trace|Time Travel (record and replay)", "run-coverage|Coverage", "run-profile|Profiler", "-", "values-clear|Clear Values", "coverage-clear|Clear Coverage"] },
    { name: "Debug", items: ["bp|Breakpoint on This Line", "bp-cond|Breakpoint with a Condition…", "bp-log|Breakpoint That Prints…", "clear-bps|Remove All Breakpoints", "-", "debug-entry|Debug from the First Line", "run-to-cursor|Run to the Cursor"] },
    { name: "Tests", items: ["tests-run-all|Run All", "tests-run-file|Run the Ones in This File", "tests-show|Results"] },
    { name: "Earlier Runs", items: ["run-history|All Runs…", "run-history-file|Runs of This File…"] },
    { name: "Tasks", items: ["tasks-run|Run a Task…", "tasks-last|Run the Last One Again", "tasks-config|Set Up Tasks"] },
    "http-send|Send HTTP Request", "-", "run-settings|Arguments and Input…", "-", "clear-term|Clear Terminal", "dk-term-copy|Copy Terminal Output", "save-output|Save Terminal Output…", "restart|Restart Python"] },

  { name: "Tools", items: [
    "tools-view|Toolbox", "calc|Calculator", "regex-tester|Regex Tester…", "-",
    { name: "Git and GitHub", items: ["scm-commit|Commit All Changes", "scm-diff|Compare with the Last Commit", "scm-history|History of This File", "line-history|History of the Selected Lines", "cg-show|Commit Graph", "-", "br-switch|Switch Branch…", "br-create|New Branch…", "br-merge|Merge a Branch…", "st-stash|Put Changes Aside (Stash)…", "st-pop|Bring Them Back…", "-",
      "gh-publish|Publish to GitHub…", "gh-pull|Pull", "gh-push|Commit and Push…", "gh-branch|GitHub Branch…", "gh-pr|Pull Request…", "gh-issues|Issues…", "-", "patch-make|Create a Patch…", "patch-apply|Apply a Patch…"] },
    { name: "Understand the Code", items: ["project-map|Project Map", "ek-stats|Words, Characters and Reading Time", "diagram-classes|Class Diagram (Python)", "diagram-calls|Call Graph (Python)", "find-cycles|Circular Imports and Links", "code-health|Complex and Repeated Code", "find-unused|Unused Code and Files", "sec-scan|Look for Leaked Secrets", "-", "compare-file|Compare with Another File…"] },
    { name: "Data", items: ["data-explorer|Data Explorer (CSV, JSON)", "table-edit|Edit as a Table…", "query-table|Ask with SQL", "db-open|Open a Database (SQLite)…", "-", "json-query|JSON Query…", "json-types|JSON to Types…"] },
    { name: "Web Pages", items: ["check-html|Accessibility and SEO Check", "unused-css|Unused CSS", "preview-size|Preview as Phone or Tablet…", "preview-pick|Pick an Element in the Preview", "qr-code|QR Code…"] },
    { name: "Look Things Up", items: ["ek-docs|This Word in the Docs", "dk-http|HTTP Status Codes…", "dk-ascii|ASCII Table…", "dk-cron|Explain a Cron Schedule…", "dk-regex-lib|Common Regular Expressions…"] },
    "-", "focus|Focus Timer…", "activity|Your Coding Activity", "-", "settings|Settings"] },

  { name: "Help", items: [
    "home|Home", "examples|Examples…", "language-guide|Languages and Snippets", "shortcuts|Keyboard Shortcuts", "keys-change|Change a Shortcut…", "-",
    { name: "Settings Files", items: ["settings-json|Settings as JSON", "project-settings|Settings for This Project", "profile-switch|Switch Profile…"] },
    { name: "Use Offline", items: ["app-install|Install Dexna as an App", "offline-info|What Is Saved Offline", "offline-clear|Clear Offline Files"] }, "-", "about|About Dexna"] },
];

/** Keys the editor or the browser handles itself; menus and the search show them. */
export const HINTS = { undo: "ctrl+z", redo: "ctrl+y", cut: "ctrl+x", copy: "ctrl+c", paste: "ctrl+v", find: "ctrl+f", replace: "ctrl+h", comment: "ctrl+/", "rename-symbol": "f2", "goto-def": "f12" };

/* Entries that switch something on and off show a check mark. */
export const toggles = (A) => {
  const s = (key, off = false) => () => !(A.settings[key] === off || A.settings[key] === "off" || A.settings[key] === "none");
  return {
    wrap: s("wordWrap"), minimap: s("minimap"), "wk-ln": s("lineNumbers"), "wk-ws": () => A.settings.renderWhitespace === "all", "wk-sticky": s("stickyScroll"), "wk-crumbs": s("showBreadcrumbs"), "wk-tabsbar": s("showTabs"), "wk-centered": s("centered"),
    "uses-toggle": s("usesLens"), "error-lens": s("errorLens"), "focus-mode": s("focusMode"), typewriter: s("typewriter"), "run-on-save": s("runOnSave"), blame: () => !!A.LS.get("inlineBlame", false), "oe-toggle": () => !A.LS.get("openEditors:hidden"),
    "layout-activitybar": s("showActivityBar"), "layout-statusbar": s("showStatusBar"), "layout-sidebar-side": () => A.settings.sidebarSide === "right", "layout-panel-side": () => A.settings.panelSide === "right",
    sidebar: () => !!A.layout.sidebar, panel: () => A.panelShown(), fullscreen: () => !!document.fullscreenElement,
  };
};
/* Entries that would only say "this does not work here" are left out until they do. */
const SHOW = (A) => {
  const linked = () => !!A.project?.github, open = () => !!A.project?.active;
  return { "gh-pull": linked, "gh-push": linked, "gh-branch": linked, "gh-pr": linked, "gh-issues": linked, "gh-publish": () => !linked(), "download-file": open };
};

/* ---------------- popups ---------------- */
export function createPopup({ h, icon, kbLabel, root }) {
  let levels = [], anchor = null, before = null, nav = null, timer = 0, onHide = null;
  const narrow = () => innerWidth <= 640;
  root.setAttribute("role", "menu");

  const rows = (el) => [...el.querySelectorAll(":scope > button:not(:disabled)")];
  const mark = (el, row) => { for (const b of el.children) b.classList?.toggle("on", b === row); };
  const focusRow = (el, row) => { if (!row) return; mark(el, row); row.focus({ preventScroll: true }); row.scrollIntoView({ block: "nearest" }); };

  function closeFrom(level) {
    clearTimeout(timer);
    for (const l of levels.splice(level)) { l.owner?.setAttribute("aria-expanded", "false"); if (l.el === root) { root.classList.add("hidden"); root.textContent = ""; } else l.el.remove(); }
  }
  function hide() {
    if (!levels.length) return;
    const inside = levels.some((l) => l.el.contains(document.activeElement)), back = before;
    closeFrom(0);
    document.removeEventListener("mousedown", outside, true); removeEventListener("keydown", onKey, true); removeEventListener("resize", hide);
    const done = onHide; anchor = before = nav = onHide = null;
    if (inside && back?.isConnected) back.focus?.({ preventScroll: true });
    done?.();
  }
  const outside = (e) => { if (!levels.some((l) => l.el.contains(e.target)) && !anchor?.contains?.(e.target)) hide(); };

  function fill(el, items, level) {
    el.textContent = "";
    const list = typeof items === "function" ? items() : items;
    const clean = list.filter((it, i) => it !== "-" || (i && list[i - 1] !== "-" && i < list.length - 1)); // no lines at the ends or twice in a row
    const slot = clean.some((it) => it.checked !== undefined || it.icon);
    for (const it of clean) {
      if (it === "-") { el.append(h("hr")); continue; }
      const sub = !!it.items;
      const row = h("button", { role: it.checked !== undefined ? "menuitemcheckbox" : "menuitem", disabled: it.disabled, class: it.danger ? "danger" : null, tabindex: "-1" },
        slot ? h("span", { class: "mi" }, it.checked ? icon("check") : it.icon ? icon(it.icon) : null) : null,
        h("span", { class: "ml" }, it.label), sub ? h("span", { class: "ms" }, icon("chevronRight")) : h("span", { class: "kb" }, it.kb ? kbLabel(it.kb) : ""));
      if (it.checked !== undefined) row.setAttribute("aria-checked", String(!!it.checked));
      if (sub) { row.setAttribute("aria-haspopup", "menu"); row.setAttribute("aria-expanded", "false"); }
      if (it.title) row.title = it.title;
      row.open = sub ? () => openSub(level, row, it) : null;
      row.onclick = () => { if (sub) return row.open(); hide(); it.run(); };
      row.onpointerenter = (e) => {
        if (e.pointerType !== "mouse") return;
        mark(el, row); clearTimeout(timer);
        if (levels[level + 1]?.owner === row) return;
        timer = setTimeout(() => (sub ? row.open() : closeFrom(level + 1)), sub ? 110 : 220); // a moment, so the pointer can cut the corner on its way to the submenu
      };
      el.append(row);
    }
  }
  function openSub(level, owner, it) {
    if (levels[level + 1]?.owner === owner) return;
    closeFrom(level + 1);
    if (narrow()) { // no room beside it: the submenu takes this one's place, with a row on top that leads back
      const top = levels[level], prev = { items: top.items, up: top.up, name: top.name };
      const draw = (st) => {
        Object.assign(top, st);
        fill(top.el, st.items, level);
        if (st.up) top.el.prepend(h("button", { class: "mb", tabindex: "-1", onclick: st.up }, h("span", { class: "mi" }, icon("arrowLeft")), h("span", { class: "ml" }, st.name)), h("hr"));
        place(top.el); top.el.scrollTop = 0;
      };
      return draw({ items: it.items, name: it.label, up: () => { draw(prev); focusRow(top.el, rows(top.el).find((r) => r.querySelector(".ml").textContent === it.label && !r.classList.contains("mb"))); } });
    }
    const el = h("div", { class: "menu sub", role: "menu" }); el.onmousedown = (e) => e.preventDefault();
    fill(el, it.items, level + 1);
    document.body.append(el); levels.push({ el, items: it.items, owner });
    owner.setAttribute("aria-expanded", "true"); mark(levels[level].el, owner);
    const r = owner.getBoundingClientRect(), w = el.offsetWidth, tall = el.offsetHeight;
    const right = r.right + 3 + w <= innerWidth - 4;
    el.style.left = Math.max(4, right ? r.right + 3 : r.left - w - 3) + "px"; el.style.transformOrigin = right ? "top left" : "top right";
    el.style.top = Math.max(4, Math.min(r.top - 6, innerHeight - tall - 4)) + "px";
  }
  let spot = [0, 0];
  function place(el) {
    const [x, y] = spot;
    el.style.maxHeight = "";
    el.style.left = Math.max(4, Math.min(x, innerWidth - el.offsetWidth - 4)) + "px";
    if (anchor) { el.style.top = y + "px"; el.style.maxHeight = Math.max(160, innerHeight - y - 6) + "px"; if (y + 160 > innerHeight) el.style.top = Math.max(4, innerHeight - el.offsetHeight - 4) + "px"; } // never over the button it came from
    else el.style.top = Math.max(4, Math.min(y, innerHeight - el.offsetHeight - 4)) + "px";
  }

  /** Open a menu. `from` is the button it belongs to; `opts.nav(step)` is called for the left and right arrows at the top level; `opts.focus` picks the first entry (opened by keyboard). */
  function show(x, y, items, from = null, opts = {}) {
    hide();
    if (!items.length) return;
    before = document.activeElement; anchor = from; nav = opts.nav || null; onHide = opts.onHide || null; spot = [x, y];
    levels = [{ el: root, items, owner: null }];
    fill(root, items, 0);
    root.classList.remove("hidden"); root.scrollTop = 0;
    place(root);
    setTimeout(() => { if (levels.length) document.addEventListener("mousedown", outside, true); }, 0);
    addEventListener("keydown", onKey, true); addEventListener("resize", hide);
    if (opts.focus) focusRow(root, rows(root)[0]);
  }

  function onKey(e) {
    if (!levels.length) return;
    if (document.querySelector("#overlay:not(.hidden)")) return;
    const top = levels.at(-1), list = rows(top.el), at = list.findIndex((r) => r.classList.contains("on")), k = e.key;
    const take = () => { e.preventDefault(); e.stopImmediatePropagation(); clearTimeout(timer); };
    if (k === "Escape") { take(); if (top.up) top.up(); else if (levels.length > 1) { const o = top.owner; closeFrom(levels.length - 1); focusRow(levels.at(-1).el, o); } else hide(); }
    else if (k === "ArrowDown") { take(); focusRow(top.el, list[(at + 1) % list.length]); }
    else if (k === "ArrowUp") { take(); focusRow(top.el, list[(at <= 0 ? list.length : at) - 1]); }
    else if (k === "Home" || k === "End") { take(); focusRow(top.el, list.at(k === "Home" ? 0 : -1)); }
    else if (k === "ArrowRight") { take(); if (list[at]?.open) { list[at].open(); const el = levels.at(-1).el; focusRow(el, rows(el)[0]); } else nav?.(1); }
    else if (k === "ArrowLeft") { take(); if (top.up) top.up(); else if (levels.length > 1) { const o = top.owner; closeFrom(levels.length - 1); focusRow(levels.at(-1).el, o); } else nav?.(-1); }
    else if (k === "Enter" || k === " ") { take(); if (list[at]?.open) { list[at].open(); const el = levels.at(-1).el; focusRow(el, rows(el)[0]); } else list[at]?.click(); }
    else if (k === "Tab") { take(); hide(); }
    else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { // a letter goes to the next entry that starts with it
      take();
      const c = k.toLowerCase(), n = list.length, hit = Array.from({ length: n }, (_, i) => list[(at + 1 + i + n) % n]).find((r) => r.querySelector(".ml").textContent.toLowerCase().startsWith(c));
      focusRow(top.el, hit);
    }
  }
  root.onmousedown = (e) => e.preventDefault(); // the editor keeps its focus and its selection
  return { show, hide, get open() { return levels.length > 0; } };
}

/* ---------------- the menu bar ---------------- */
/** Turn the MENUS notation into popup entries. */
export function menuItems(A, list) {
  const on = toggles(A), show = SHOW(A), byId = new Map(A.commands().map((c) => [c.id, c]));
  const make = (it) => {
    if (it === "-") return "-";
    if (it.items) { const items = () => it.items.map(make).filter(Boolean); return { label: it.name, items }; }
    const [id, label] = it.split("|"), c = byId.get(id);
    if (!c || (show[id] && !show[id]())) return null;
    return { label: label || c.label, title: label && label !== c.label ? c.label : null, kb: c.kb || HINTS[id], checked: on[id] ? on[id]() : undefined, disabled: id === "stop" ? !A.running() : false, danger: /^delete-/.test(id), run: () => c.run() };
  };
  return list.map(make).filter(Boolean);
}

export function createMenuBar(A, popup) {
  const { h, icon } = A;
  const bar = document.getElementById("menus"), buttons = [];
  bar.setAttribute("role", "menubar");
  function open(i, focus = false) {
    const btn = buttons[(i + buttons.length) % buttons.length], r = btn.getBoundingClientRect(), at = buttons.indexOf(btn);
    popup.show(r.left, r.bottom + 2, menuItems(A, MENUS[at].items), btn, { focus, nav: (step) => open(at + step, true), onHide: () => { btn.classList.remove("open"); btn.setAttribute("aria-expanded", "false"); } });
    btn.classList.add("open"); btn.setAttribute("aria-expanded", "true");
  }
  MENUS.forEach((m, i) => {
    const btn = h("button", { role: "menuitem", "aria-haspopup": "menu", "aria-expanded": "false" }, m.name);
    btn.onmousedown = (e) => e.preventDefault(); // keeps the editor's focus
    btn.onclick = (e) => (btn.classList.contains("open") ? popup.hide() : open(i, e.detail === 0)); // detail 0: pressed with the keyboard
    btn.onpointerenter = (e) => { if (e.pointerType === "mouse" && bar.querySelector("button.open") && !btn.classList.contains("open")) open(i); };
    btn.onkeydown = (e) => { const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (step && !popup.open) { e.preventDefault(); buttons[(i + step + buttons.length) % buttons.length].focus(); } else if (e.key === "ArrowDown" && !popup.open) { e.preventDefault(); open(i, true); } };
    buttons.push(btn); bar.append(btn);
  });
  // narrow screens have no room for the bar: one button with the same menus inside
  const all = h("button", { class: "btn icon", id: "btn-menu", title: "Menu", "aria-label": "Menu", "aria-haspopup": "menu" }, icon("menu"));
  all.onmousedown = (e) => e.preventDefault();
  all.onclick = () => {
    if (all.classList.contains("open")) return popup.hide();
    const r = all.getBoundingClientRect();
    popup.show(r.left, r.bottom + 4, MENUS.map((m) => ({ label: m.name, items: () => menuItems(A, m.items) })), all, { onHide: () => all.classList.remove("open") });
    all.classList.add("open");
  };
  bar.before(all);
  return { open: (name) => open(MENUS.findIndex((m) => m.name === name)) };
}
