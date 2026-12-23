// The Home page: the few things you do first, your projects, and one gallery to start something new from.

// Which languages are shown together. A language can be in more than one group; every one is also under All.
export const GROUPS = [
  ["popular", "Popular", ["python", "javascript", "web", "typescript", "java", "cpp", "csharp", "c", "sql", "go", "rust", "php"]],
  ["web", "Web", ["web", "javascript", "typescript", "php", "coffee", "ruby", "dart", "elixir", "wat"]],
  ["script", "Scripting", ["python", "lua", "ruby", "perl", "bash", "powershell", "batch", "raku", "groovy", "tcl", "awk", "jq", "cmake"]],
  ["apps", "Apps and systems", ["java", "csharp", "cpp", "c", "go", "rust", "kotlin", "swift", "scala", "dart", "objc", "vb", "d", "zig", "nim", "crystal", "odin", "vala", "ada", "mojo", "carbon", "hylo", "hook", "cuda"]],
  ["visual", "Games and drawing", ["love", "logo", "glsl", "ink", "graphviz", "web", "asm6502"]],
  ["math", "Math and data", ["python", "sql", "r", "julia", "octave", "fortran", "jq", "awk", "bc"]],
  ["logic", "Functional and logic", ["haskell", "ocaml", "fsharp", "scheme", "lisp", "clojure", "erlang", "elixir", "prolog"]],
  ["machine", "Close to the machine", ["asm", "riscv", "mips", "asm6502", "wat", "llvm", "forth", "automata", "c"]],
  ["classic", "Old and odd", ["gwbasic", "basic", "pascal", "cobol", "fortran", "modula2", "forth", "logo", "befunge", "brainfuck"]],
];
// Things to make that are not a program: command, icon, name, words
const MAKE = [
  ["nb-new", "book", "Jupyter notebook", "Python in cells, with charts and notes between them."],
  ["sl-new", "maximize", "Slide deck", "Write Markdown, present it full screen."],
  ["kb-new", "check", "Kanban board", "Cards in columns to plan a project."],
  ["spr-new", "image", "Pixel art", "Draw a sprite, with layers and animation frames."],
  ["tm-new", "pick", "Tile map", "Lay out a level for a game."],
  ["mus-new", "chart", "Song", "A chiptune maker with four channels."],
  ["sfx-open", "bolt", "Sound effect", "Jumps, coins and explosions for your game."],
  ["circ-new", "tools", "Logic circuit", "Wire up gates and switch them on."],
  ["http-new", "send", "HTTP requests", "Try out a web API from a text file."],
];

/** `S` reaches into app.js: languages(), moreLanguages(), examples, games, projects(), currentId(), openers and the greeting. */
export function createHome(A, S) {
  const { h, icon, fileIconSvg } = A;
  const saved = A.LS.get("home", {});
  const st = { mode: "languages", kind: "popular", query: "", ...saved, query: "" };
  const remember = () => A.LS.set("home", { mode: st.mode, kind: st.kind });
  const root = () => document.getElementById("home");

  const languages = () => [...S.languages(), ...S.moreLanguages().map((o) => ({ id: o.id, name: o.name, ext: o.ext[0], online: true, desc: "Runs online, with a starter to change." }))];
  const seg = (options, cur, pick, label) => h("div", { class: "seg2", role: "group", "aria-label": label }, options.map(([v, l]) => h("button", { class: cur === v ? "on" : "", "aria-pressed": String(cur === v), "data-id": v, onclick: () => pick(v) }, l)));

  /* ---------------- the gallery ---------------- */
  const card = ({ pic, name, desc, tag, run, cls = "" }) => h("button", { class: "hc lang-row " + cls, onclick: run },
    h("span", { class: "lc-icon", html: typeof pic === "string" ? pic : null }, typeof pic === "string" ? null : pic), h("span", { class: "hc-text" }, h("span", { class: "ln" }, name), h("span", { class: "ld" }, desc)), tag ? h("span", { class: "hc-tag" }, tag) : null);
  const mainFile = (files, entry) => entry || Object.keys(files).find((f) => S.isRunnable(f)) || Object.keys(files)[0] || "x.txt";
  function cards() {
    const words = st.query.trim().toLowerCase().split(/\s+/).filter(Boolean), hit = (...text) => words.every((w) => text.join(" ").toLowerCase().includes(w));
    if (st.mode === "languages") {
      const all = languages(), group = GROUPS.find(([k]) => k === st.kind);
      const list = words.length ? all.filter((l) => hit(l.name, l.desc, "." + l.ext, l.online ? "online" : "on your device")) : group ? group[2].map((id) => all.find((l) => l.id === id)).filter(Boolean) : [...all].sort((a, b) => a.name.localeCompare(b.name));
      return list.map((l) => card({ pic: fileIconSvg("x." + l.ext), name: l.name, desc: l.desc, tag: l.online ? "online" : null, run: () => S.startLanguage(l) }));
    }
    if (st.mode === "make") return MAKE.filter(([, , n, d]) => hit(n, d)).map(([id, ic, name, desc]) => card({ pic: icon(ic), name, desc, cls: "make", run: () => A.runCommand(id) }));
    if (st.mode === "templates") return S.templates().filter((t) => hit(t.name)).map((t) => { const n = Object.keys(t.files).length; return card({ pic: fileIconSvg(mainFile(t.files, t.entry)), name: t.name, desc: `${n} file${n === 1 ? "" : "s"}`, cls: "tpl-row", run: () => S.fromTemplate(t) }); });
    const games = st.mode === "games";
    return (games ? S.games : S.examples).filter((x) => hit(x.name, x.desc)).map((x) => card({ pic: fileIconSvg(mainFile(x.files, x.entry)), name: x.name.replace(/ \(online\)$/, ""), desc: x.desc, tag: / \(online\)$/.test(x.name) ? "online" : null, cls: "ex-row", run: () => S.openExample(x, games) }));
  }
  function gallery() {
    const n = languages().length, tpl = S.templates().length;
    const modes = [["languages", "Languages"], ["games", "Games"], ["examples", "Examples"], ["make", "Other things"], ...(tpl ? [["templates", "Your templates"]] : [])];
    if (!modes.some(([m]) => m === st.mode)) st.mode = "languages";
    const holder = h("div", { class: "hm-grid" });
    const fill = () => { const list = cards(); holder.replaceChildren(...(list.length ? list : [h("div", { class: "empty" }, "Nothing matches. Try another word.")])); kinds.classList.toggle("hidden", st.mode !== "languages" || !!st.query.trim()); };
    const find = h("input", { class: "pick-search", type: "search", spellcheck: "false", value: st.query, "aria-label": "Search", placeholder: { languages: `Search ${n} languages`, games: "Search games", examples: "Search examples", make: "Search", templates: "Search your templates" }[st.mode] });
    find.addEventListener("input", () => { st.query = find.value; fill(); });
    find.addEventListener("keydown", (e) => { if (e.key === "Enter" && st.query.trim()) { e.preventDefault(); holder.querySelector("button")?.click(); } else if (e.key === "Escape" && find.value) { e.stopPropagation(); find.value = st.query = ""; fill(); } });
    const kinds = h("div", { class: "chips", role: "group", "aria-label": "Kind of language" }, [...GROUPS, ["all", `All ${n}`]].map(([k, name]) => h("button", { class: "chip" + (st.kind === k ? " on" : ""), "aria-pressed": String(st.kind === k), "data-id": k, onclick: () => { st.kind = k; remember(); redraw(); } }, name)));
    fill();
    const about = { languages: "Each one starts with a small program that runs right away.", games: "Small finished games to play, read and change.", examples: "Short projects that show how something works.", make: "These have an editor of their own.", templates: "Projects you saved to start from again." }[st.mode];
    return h("section", { class: "hm-sec", id: "home-new" }, h("h2", {}, "Start something new"),
      h("div", { class: "pick-bar" }, seg(modes, st.mode, (m) => { st.mode = m; st.query = ""; remember(); redraw(); }, "What to start from"), find),
      h("p", { class: "home-aside" }, about), kinds, holder);
  }
  /** Draw only the gallery again, keeping the place on the page and the focus. */
  function redraw() {
    const old = root().querySelector("#home-new"), act = old?.contains(document.activeElement) ? document.activeElement : null, id = act?.dataset.id, search = act?.classList.contains("pick-search");
    if (!old) return draw();
    const next = gallery();
    old.replaceWith(next);
    (search ? next.querySelector(".pick-search") : id && next.querySelector(`[data-id="${id}"]`))?.focus({ preventScroll: true });
  }

  /* ---------------- your projects ---------------- */
  function projects() {
    return [...S.projects()].sort((a, b) => (b.updated || 0) - (a.updated || 0)).map((p) => {
      let files = {}, entry = null;
      if (p.id === S.currentId()) { files = A.project.files; entry = A.project.entry; } else try { const d = JSON.parse(localStorage.getItem("dexna:project:" + p.id)); files = d.files || {}; entry = d.entry; } catch (_) {}
      return { ...p, n: Object.keys(files).length, main: mainFile(files, files[entry] != null ? entry : null) };
    }).filter((p) => p.n);
  }
  const about = (p) => `${p.n} file${p.n === 1 ? "" : "s"}${p.updated ? ", " + A.ago(p.updated) : ""}`;
  function pickProject() {
    const list = projects();
    A.quickPick({ placeholder: "Open a project", source: (q) => list.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase())).map((p) => ({ iconHtml: fileIconSvg(p.main), label: p.name, detail: p.id === S.currentId() ? "open now" : "", desc: about(p), run: () => S.openProject(p.id) })) });
  }
  function recent(list) {
    if (!list.length) return null;
    const few = list.slice(0, 6);
    return h("section", { class: "hm-sec" }, h("div", { class: "qs-head" }, h("h2", {}, "Your projects"), list.length > few.length ? h("button", { class: "qs-all", onclick: pickProject }, `All ${list.length}`, icon("chevronRight")) : null),
      h("div", { class: "hm-grid" }, few.map((p) => h("button", { class: "hc recent-item", title: p.name, onclick: () => S.openProject(p.id) },
        h("span", { class: "lc-icon", html: fileIconSvg(p.main) }), h("span", { class: "hc-text" }, h("span", { class: "rn" }, p.name), h("span", { class: "rm" }, about(p))), p.id === S.currentId() ? h("span", { class: "hc-tag" }, "open") : null))));
  }

  /* ---------------- the page ---------------- */
  function draw() {
    const home = root(), mine = projects(), name = A.settings.greetingName?.trim(), top = home.scrollTop;
    const act = (ic, title, desc, run, menu) => h("button", { class: "hm-act", onclick: run, "aria-haspopup": menu ? "menu" : null }, h("span", { class: "hm-ic" }, icon(ic)), h("span", { class: "hc-text" }, h("b", {}, title), h("span", {}, desc)));
    const link = (label, run) => h("button", { class: "link", onclick: run }, label), cmd = (id) => () => A.runCommand(id);
    home.replaceChildren(h("div", { class: "home-inner" },
      h("div", { class: "home-head" }, h("h1", {}, name ? S.greeting() : "Dexna"),
        h("p", { class: "home-sub" }, mine.length ? "Code editor and runner for the browser" : "Write code and run it, right here in the browser. Pick a language below, then press Run: the output shows under the code.")),
      h("div", { class: "hm-acts" },
        act("newFile", "New file", "In this project", () => S.newFile()),
        act("folderOpen", "Open", "A file or a project", (e) => { const r = e.currentTarget.getBoundingClientRect(); A.showMenu(r.left, r.bottom + 4, S.openMenu(), e.currentTarget); }, true),
        act("search", "Search", "Files and commands", () => A.quickOpen("")),
        act("user", "Code together", "Live, with a link", () => A.setView("live"))),
      recent(mine), gallery(),
      h("div", { class: "hm-links" }, link("Settings", cmd("settings")), link("Keyboard shortcuts", cmd("shortcuts")), link("Languages and snippets", cmd("language-guide")), link("Toolbox", cmd("tools-view")), link("Your coding activity", cmd("activity"))),
      h("p", { class: "home-note" }, "Languages marked online send the file you run to a public compiler, and Dexna asks you before the first time. Everything else runs on your device, and your code stays in this browser.")));
    home.scrollTop = top;
  }
  /** Open the gallery on one part: { mode, kind, query }. */
  function show(to = {}) { Object.assign(st, { query: "" }, to); if (root().querySelector("#home-new")) redraw(); else draw(); }
  return { draw, show, pickProject, languages, state: st, make: MAKE.map(([id]) => id) };
}
