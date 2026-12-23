// The Settings page: one short page at a time, with a "Common" page first and a search over everything.
// What each setting is (its label, type and choices) lives in SETTINGS_SCHEMA in app.js; where it goes is decided here.
import { KINDS } from "./bgpreview.js";

// [heading, pages]; a page has groups of setting keys, in the order they are shown. A setting that depends on another comes right after it.
export const NAV = [
  [null, [
    { id: "common", name: "Common", icon: "star", desc: "What most people change. Everything else is on the other pages.", groups: [
      ["Look", ["fontSize", "editorFont", "uiFontSize", "density"]],
      ["Writing code", ["tabSize", "wordWrap", "lineNumbers", "minimap", "suggestWhileTyping"]],
      ["Saving and running", ["autoSave", "autoSaveDelay", "formatOnSave", "runOnSave", "clearOnRun"]]] },
  ]],
  ["Look", [
    { id: "theme", name: "Theme and colors", icon: "palette", desc: "Colors for the editor and the whole app.", groups: [
      ["Theme", ["theme"]],
      ["Accent color", ["accentColor", "chroma", "chromaSeconds"]],
      ["Day and night", ["timeTheme", "dayStarts", "nightStarts"]],
      ["Your own", ["pictureTheme"]]] },
    { id: "background", name: "Background", icon: "image", desc: "What moves behind the editor and panels. It pauses when the tab is hidden, and stays still if your system asks for reduced motion.", groups: [
      ["Adjust", ["bgIntensity", "bgSpeed", "glass", "bgImageBlur", "glassBlur"]],
      ["Pick one", ["bgEffect"]]], inside: { bgSolid: "solid", bgImage: "own" } }, // these two are tabs of the picker
    { id: "effects", name: "Effects and sound", icon: "bolt", desc: "Small extras. All of them are off until you turn them on.", groups: [
      ["Effects", ["cursorEffect", "cursorTrail", "codeGlow", "screenFilter", "filterStrength", "celebrate", "reduceMotion"]],
      ["Sound", ["eventSounds", "typingSound", "typingVolume", "ambient", "ambientVolume"]]] },
    { id: "text", name: "Text and fonts", icon: "book", desc: "Fonts and text sizes.", groups: [
      ["Code", ["fontSize", "editorFont", "fontWeight", "lineHeight", "letterSpacing", "fontLigatures"]],
      ["Menus and panels", ["uiFont", "uiFontSize", "terminalFontSize"]]] },
    { id: "layout", name: "Layout", icon: "split", desc: "Where things are, and which of them show.", groups: [
      ["Arrangement", ["sidebarSide", "panelSide", "density", "corners"]],
      ["Tabs", ["showTabs", "tabStyle", "tabClose", "tabIcons", "tabWrap"]],
      ["Bars and icons", ["showBreadcrumbs", "runButtons", "fileIcons", "showActivityBar", "activityNames", "activityHidden", "panelTabs", "showStatusBar", "clock", "statusHidden"]],
      ["Home page", ["greetingName"]]] },
  ]],
  ["Code", [
    { id: "editor", name: "Editor", icon: "code", desc: "How code looks and behaves while you edit it.", groups: [
      ["Indentation and long lines", ["tabSize", "useTabs", "langTabSize", "wordWrap", "rulers"]],
      ["Around the code", ["lineNumbers", "minimap", "minimapSide", "folding", "stickyScroll", "changeMarkers", "scrollbarSize"]],
      ["In the code", ["bracketColors", "guides", "indentRainbow", "renderWhitespace", "colorSwatches", "lineHighlight"]],
      ["Cursor and selection", ["cursorStyle", "cursorWidth", "cursorBlinking", "smoothCaret", "cursorColor", "selectionColor", "multiCursorKey"]],
      ["Focus", ["focusMode", "typewriter", "centered", "centeredWidth", "zenFullscreen"]],
      ["Keyboard", ["vimMode"]]] },
    { id: "hints", name: "Suggestions and hints", icon: "info", desc: "Help that shows up while you type.", groups: [
      ["While you type", ["suggestWhileTyping", "acceptOnEnter", "autoClose"]],
      ["Problems", ["errorLens", "autoLint", "secretWarnings"]],
      ["Hints", ["hoverDelay", "numberHover", "usesLens", "inlayHints", "inlayParams", "inlayTypes", "docstringStyle"]]] },
    { id: "files", name: "Files and saving", icon: "save", desc: "Saving, earlier versions, and the Explorer.", groups: [
      ["Saving", ["autoSave", "autoSaveDelay", "formatOnSave", "trimOnSave", "finalNewline"]],
      ["Earlier versions", ["localHistory", "autoCheckpoint", "clipboardHistory"]],
      ["Explorer", ["explorerSort", "confirmDelete", "updateRefs", "filesExclude", "fileAssociations"]],
      ["Browser tab", ["confirmClose", "fullscreenCtrlW", "toggleFullscreen"]]] },
    { id: "run", name: "Running code", icon: "play", desc: "What happens when you run a program.", groups: [
      ["Running", ["runOnSave", "testsOnSave", "clearOnRun"]],
      ["Python", ["autoInstall", "inlineplots", "lineLength"]],
      ["Languages that run online", ["onlineRunners"]]] },
  ]],
  ["More", [
    { id: "data", name: "Backup and data", icon: "download", desc: "Take your settings with you, or start over.", groups: [] },
    { id: "advanced", name: "Advanced", icon: "tools", desc: "For when you want to set things up by hand.", groups: [
      ["Your own CSS", ["customCss"]],
      ["Live lobbies on difficult networks", ["collabRelay", "collabMailbox", "collabTurn"]]] },
  ]],
];
const PAGES = NAV.flatMap(([, pages]) => pages);

// A setting that does nothing until another one is on is left out of its page: key -> [the other setting, when it counts]
const NEEDS = {
  chromaSeconds: ["chroma", (v) => v], dayStarts: ["timeTheme", (v) => v], nightStarts: ["timeTheme", (v) => v],
  bgIntensity: ["bgEffect", (v) => v !== "none"], glass: ["bgEffect", (v) => v !== "none"], glassBlur: ["bgEffect", (v) => v !== "none"],
  bgSpeed: ["bgEffect", (v) => !["none", "solid", "image"].includes(v)], bgImageBlur: ["bgEffect", (v) => v === "image" || v === "video"],
  filterStrength: ["screenFilter", (v) => v !== "none"], typingVolume: ["typingSound", (v) => v !== "off"], ambientVolume: ["ambient", (v) => v !== "off"],
  tabStyle: ["showTabs", (v) => v], tabClose: ["showTabs", (v) => v], tabIcons: ["showTabs", (v) => v], tabWrap: ["showTabs", (v) => v],
  activityHidden: ["showActivityBar", (v) => v], activityNames: ["showActivityBar", (v) => v], clock: ["showStatusBar", (v) => v], statusHidden: ["showStatusBar", (v) => v],
  minimapSide: ["minimap", (v) => v], cursorWidth: ["cursorStyle", (v) => v === "line"], centeredWidth: ["centered", (v) => v],
  inlayParams: ["inlayHints", (v) => v !== "off"], inlayTypes: ["inlayHints", (v) => v !== "off"], autoSaveDelay: ["autoSave", (v) => v === "delay"],
};
// other words people search for
const WORDS = {
  theme: "dark mode light mode colour scheme skin night", accentColor: "highlight button colour", fontSize: "text size zoom bigger smaller letters", uiFontSize: "zoom bigger smaller menu text", editorFont: "typeface",
  bgEffect: "wallpaper animation animated scene looks live", bgImage: "wallpaper photo picture video", bgSolid: "plain colour", bgIntensity: "opacity brightness", glass: "transparent transparency opacity see-through",
  wordWrap: "line break long lines", tabSize: "spaces indentation", autoSave: "autosave", formatOnSave: "prettier black beautify", minimap: "code overview", suggestWhileTyping: "autocomplete intellisense completion",
  reduceMotion: "animations off accessibility", ambient: "music noise", typingSound: "keyboard click", confirmClose: "ctrl+w leave site", onlineRunners: "online compiler c++ java rust go", vimMode: "vi modal",
  customCss: "stylesheet style", panelTabs: "terminal variables plots tests hide", activityNames: "labels side bar text", activityHidden: "side bar hide", sidebarSide: "explorer left right", density: "compact padding", runOnSave: "auto run", stickyScroll: "pinned header", errorLens: "inline errors", autoLint: "lint problems underline python",
};
const POPULAR_THEMES = ["dexna-dark", "dexna-light", "auto", "tokyo-night", "github-light", "dracula", "catppuccin-mocha", "one-dark", "nord", "solarized-light"];
const POPULAR_BACKGROUNDS = ["none", "mountains", "aurora", "rainwindow", "milkyway", "pixelcity", "forest", "gradient", "lavender", "stars"];
const WIDE = new Set(["theme", "backgrounds", "langmap", "css", "assoc", "checks", "swatches", "image"]); // these need the full width, under their description

/**
 * `S` reaches into app.js: settings, defaults, schema, overridden() (settings this project decides), set, setLive, themes(), look, dataRows(), openers for the settings files.
 */
export function createSettings(A, S) {
  const { h, icon, toast } = A;
  const schema = new Map(S.schema.map((sd) => [sd.key, sd]));
  // a new setting nobody placed still has to be reachable
  const keysOf = (p) => [...p.groups.flatMap(([, keys]) => keys), ...Object.keys(p.inside || {})];
  const placed = new Set(PAGES.flatMap(keysOf));
  const stray = S.schema.filter((sd) => !placed.has(sd.key)).map((sd) => sd.key);
  if (stray.length) PAGES.find((p) => p.id === "advanced").groups.push(["Other", stray]);
  const homePage = (key) => PAGES.find((p) => p.id !== "common" && keysOf(p).includes(key));

  const ui = { page: "common", query: "", themes: { kind: "all", all: false }, art: { mode: "backgrounds", kind: "all", query: "" }, jump: null };
  const scrolls = {}; // where you were on each page
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b); // lists and maps compare by content
  const modified = (key) => key in S.defaults && !same(S.settings[key], S.defaults[key]);
  const changedKeys = () => S.schema.map((sd) => sd.key).filter(modified);
  const works = (key) => { const n = NEEDS[key]; return !n || !!n[1](S.settings[n[0]]); };

  /* ---------------- controls ---------------- */
  const button = (label, onclick, cls = "btn", title = null) => h("button", { class: cls, onclick, title }, label);

  function themeTiles() {
    const all = S.themes(), cur = S.settings.theme, st = ui.themes;
    const tile = (t) => {
      const el = h("button", { class: "theme-tile" + (cur === t.id ? " on" : ""), title: t.custom ? `${t.name}. Double-click to edit` : t.name, "data-id": t.id, onclick: () => S.set("theme", t.id) },
        h("span", { class: "tt-prev", style: { background: t.c.bg, color: t.c.fg } }, [["keyword", 34], ["string", 52], ["func", 26], ["number", 14]].map(([k, w]) => h("i", { style: { background: t.c[k], width: w + "%" } }))),
        h("span", { class: "tt-name" }, t.name));
      if (t.custom) el.ondblclick = () => S.editTheme(t);
      return el;
    };
    const auto = () => h("button", { class: "theme-tile" + (cur === "auto" ? " on" : ""), "data-id": "auto", onclick: () => S.set("theme", "auto"), title: "Follow your system's light or dark setting" },
      h("span", { class: "tt-prev auto" }, h("b", {}, "Aa"), h("b", { class: "l" }, "Aa")), h("span", { class: "tt-name" }, "Follow system"));
    return { all, tile, auto, byId: (id) => (id === "auto" ? auto() : (all.find((t) => t.id === id) ? tile(all.find((t) => t.id === id)) : null)), st };
  }
  function chips(list, cur, pick, label) {
    return h("div", { class: "chips", role: "group", "aria-label": label }, list.map(([id, name]) => h("button", { class: "chip" + (cur === id ? " on" : ""), "aria-pressed": String(cur === id), "data-id": id, onclick: () => pick(id) }, name)));
  }
  function themePicker() {
    const { all, tile, auto, st } = themeTiles();
    const mine = all.filter((t) => t.custom);
    let list = st.kind === "all" ? all : st.kind === "mine" ? mine : all.filter((t) => t.type === st.kind);
    const total = list.length, few = 11;
    if (!st.all && total > few + 4) { const on = list.findIndex((t) => t.id === S.settings.theme); if (on >= few) list = [list[on], ...list.filter((_, i) => i !== on)]; list = list.slice(0, few); }
    return h("div", { class: "picker" },
      chips([["all", "All"], ["dark", "Dark"], ["light", "Light"], ["mine", "Yours"]], st.kind, (k) => { st.kind = k; draw(); }, "Kind of theme"),
      h("div", { class: "theme-grid" }, st.kind === "all" ? auto() : null, list.map(tile),
        st.kind === "mine" || st.all ? h("button", { class: "theme-tile new", title: "Make your own theme, starting from the current one", onclick: () => A.runCommand("theme-new") }, h("span", { class: "tt-prev new" }, icon("plus")), h("span", { class: "tt-name" }, "New theme")) : null),
      total > list.length ? button(`Show all ${total} themes`, () => { st.all = true; draw(); }, "btn sm more") : st.all && total > few + 4 ? button("Show fewer", () => { st.all = false; draw(); }, "btn sm more") : null);
  }

  // The gallery is kept between redraws (it holds a lot of pictures) and only its marks are updated.
  let gallery = null;
  const kindOf = (id) => KINDS.filter(([, , ids]) => ids.includes(id)).map(([k]) => k);
  const pickable = ([id]) => !["solid", "image", "video"].includes(id);
  function galleryGrid() {
    const g = ui.art, looks = g.mode === "looks", q = g.query.trim().toLowerCase();
    const key = [g.mode, g.kind, q, A.currentThemeId(), looks || S.settings.accentColor, looks || S.settings.bgSolid].join("|");
    const current = looks ? A.LS.get("look", "") : S.settings.bgEffect;
    if (gallery?.key !== key) {
      const fits = (id, text) => (g.kind === "all" || kindOf(id).includes(g.kind)) && (!q || q.split(/\s+/).every((w) => text.toLowerCase().includes(w)));
      const cards = looks ? S.look.LOOKS.filter((l) => fits(l.set.bgEffect, `${l.name} ${l.desc}`)).map((l) => S.look.lookCard(l))
        : S.effects.filter((e) => pickable(e) && fits(e[0], e[1])).map((e) => S.look.backgroundCard(e));
      gallery = { key, el: h("div", { class: "look-grid" }, cards.length ? cards : h("div", { class: "empty" }, "Nothing matches. Try another word or group.")) };
    }
    for (const c of gallery.el.querySelectorAll(".look-card")) c.classList.toggle("on", c.dataset.id === current);
    return gallery.el;
  }
  function backgroundPicker() {
    const g = ui.art, looks = g.mode === "looks";
    const tabs = seg([["backgrounds", "Backgrounds"], ["looks", "Looks"], ["solid", "Solid color"], ["own", "Your own"]], g.mode, (v) => { g.mode = v; draw(); }, "What to pick");
    if (g.mode === "solid" || g.mode === "own") {
      const key = g.mode === "solid" ? "bgSolid" : "bgImage", sd = schema.get(key);
      return h("div", { class: "picker" }, h("div", { class: "pick-bar" }, tabs), h("div", { class: "si-desc" }, sd.desc), CONTROLS[sd.type](sd));
    }
    const n = looks ? S.look.LOOKS.length : S.effects.filter(pickable).length;
    const find = h("input", { class: "pick-search", type: "search", placeholder: looks ? `Search ${n} looks` : `Search ${n} backgrounds`, spellcheck: "false", value: g.query, "data-f": "gallery" });
    const holder = h("div", {}, galleryGrid());
    find.addEventListener("input", () => { g.query = find.value; holder.replaceChildren(galleryGrid()); });
    return h("div", { class: "picker" },
      h("div", { class: "pick-bar" }, tabs, find, button([icon("refresh"), "Surprise me"], () => S.look.surprise(), "btn", "Switch to another background at random")),
      h("div", { class: "si-desc" }, looks ? "A look changes the theme, the background and a few effects together." : "Changes only the background. Your theme stays as it is."),
      chips([["all", "All"], ...KINDS.map(([k, name]) => [k, name])], g.kind, (k) => { g.kind = k; draw(); }, "Kind of background"),
      holder);
  }

  function seg(options, cur, pick, label) {
    return h("div", { class: "seg2", role: "group", "aria-label": label }, options.map(([v, l]) => h("button", { class: cur == v ? "on" : "", "aria-pressed": String(cur == v), "data-id": v, onclick: () => pick(v) }, l)));
  }

  const CONTROLS = {
    theme: () => themePicker(),
    backgrounds: () => backgroundPicker(),
    bool: (sd, id) => h("input", { type: "checkbox", role: "switch", class: "sw", id, checked: S.settings[sd.key], onchange: (e) => S.set(sd.key, e.target.checked) }),
    select(sd, id) {
      const options = typeof sd.options === "function" ? sd.options() : sd.options, cur = S.settings[sd.key];
      const pick = (v) => S.set(sd.key, v);
      // a few short choices are quicker as buttons than as a menu
      if (options.length <= 4 && options.reduce((n, [, l]) => n + l.length + 3, 0) <= 36) return seg(options, cur, pick, sd.label);
      const known = options.some(([v]) => v == cur);
      return h("select", { id, onchange: (e) => pick(options[e.target.selectedIndex - (known ? 0 : 1)]?.[0] ?? cur) },
        known ? null : h("option", { selected: true }, String(cur)), options.map(([v, l]) => h("option", { value: v, selected: cur == v }, l)));
    },
    number(sd, id) {
      const put = (v) => S.set(sd.key, Math.max(sd.min, Math.min(sd.max, Number.isFinite(v) && v ? v : S.defaults[sd.key])));
      return h("div", { class: "stepper" }, button("\u2212", () => put(S.settings[sd.key] - 1), "", "Less"),
        h("input", { type: "number", id, min: sd.min, max: sd.max, value: S.settings[sd.key], onchange: (e) => put(+e.target.value) }), button("+", () => put(S.settings[sd.key] + 1), "", "More"));
    },
    range(sd, id) {
      const out = h("span", { class: "si-range-val" }, S.settings[sd.key] + (sd.unit ?? ""));
      const input = h("input", { type: "range", id, min: sd.min, max: sd.max, step: sd.step || 1, value: S.settings[sd.key], oninput: (e) => { out.textContent = e.target.value + (sd.unit ?? ""); S.setLive(sd.key, +e.target.value); },
        onchange: () => markChanged(sd.key) }); // no redraw, so the slider keeps focus
      return h("div", { class: "si-range" }, input, out);
    },
    color(sd, id) {
      const own = S.settings[sd.key], v = own || (sd.fallback ? sd.fallback() : A.effectiveTheme().c.accent);
      return h("div", { class: "si-color" }, h("span", { class: "muted small" }, own || "From the theme"), h("input", { type: "color", id, value: v, onchange: (e) => S.set(sd.key, e.target.value) }));
    },
    swatches(sd) {
      const cur = S.settings.bgEffect === "solid" ? (S.settings.bgSolid || "").toLowerCase() : null;
      const pick = (c) => { if (S.settings.bgEffect !== "solid") S.settings.bgIntensity = 100; S.settings.bgSolid = c; S.set("bgEffect", "solid"); };
      return h("div", { class: "si-swatches" }, sd.swatches.map(([c, name]) => h("button", { class: "si-swatch" + (cur === c ? " on" : ""), title: name, "aria-label": name, "data-id": c, style: { background: c }, onclick: () => pick(c) })),
        h("label", { class: "si-swatch si-swatch-any" + (cur && !sd.swatches.some(([c]) => c === cur) ? " on" : ""), title: "Any color" }, h("input", { type: "color", "aria-label": "Any color", value: S.settings.bgSolid || "#1e4fd8", onchange: (e) => pick(e.target.value.toLowerCase()) })));
    },
    image() {
      const { look } = S, thumb = h("span", { class: "si-thumb" });
      look.imageThumb().then((u) => { if (u) thumb.style.backgroundImage = `url("${u}")`; else thumb.classList.add("empty"); });
      const fx = S.settings.bgEffect;
      return h("div", { class: "si-image" }, thumb, button("Choose a picture...", () => look.chooseImage()), button("Choose a video...", () => look.chooseVideo(), "btn", "A short video that loops (MP4 or WebM), played muted"),
        fx === "image" ? button("Remove picture", () => look.removeImage()) : fx === "video" ? button("Remove video", () => look.removeVideo()) : null);
    },
    checks(sd) {
      const cur = S.settings[sd.key] || [], items = sd.items ? sd.items() : [...document.querySelectorAll("#activitybar [data-view]")].map((b) => [b.dataset.view, b.title.replace(/:.*/, "") || b.dataset.view]);
      return h("div", { class: "si-checks" }, items.map(([id, label]) => h("label", { class: "si-check" },
        h("input", { type: "checkbox", "data-id": id, checked: cur.includes(id) === !!sd.picks, onchange: (e) => S.set(sd.key, e.target.checked !== !!sd.picks ? cur.filter((x) => x !== id) : [...cur, id]) }), h("span", {}, label.replace(/ \(.*\)$/, "")))));
    },
    assoc(sd) {
      const cur = Object.entries(S.settings[sd.key] || {});
      const langs = A.monaco ? A.monaco.languages.getLanguages().filter((l) => l.aliases?.length).map((l) => [l.id, l.aliases[0]]).sort((a, b) => a[1].localeCompare(b[1])) : [];
      const write = (rows) => S.set(sd.key, Object.fromEntries(rows.filter(([g, l]) => g.trim() && l)));
      const choose = (cur, onchange) => h("select", { onchange }, langs.map(([id, name]) => h("option", { value: id, selected: id === cur }, name)));
      const pat = h("input", { placeholder: "*.mdx", spellcheck: "false" }), lang = choose("markdown");
      return h("div", { class: "si-assoc" }, cur.map(([g, l], i) => h("div", { class: "si-assoc-row" },
        h("input", { value: g, spellcheck: "false", placeholder: "*.ext", onchange: (e) => { const r = [...cur]; r[i] = [e.target.value.trim(), l]; write(r); } }), h("span", { class: "muted" }, "opens as"),
        choose(l, (e) => { const r = [...cur]; r[i] = [g, e.target.value]; write(r); }),
        h("button", { class: "btn icon sm", title: "Remove", onclick: () => write(cur.filter((_, j) => j !== i)) }, icon("close")))),
      h("div", { class: "si-assoc-row" }, pat, h("span", { class: "muted" }, "opens as"), lang, button("Add", () => { if (pat.value.trim()) write([...cur, [pat.value.trim(), lang.value]]); }, "btn sm")));
    },
    langmap(sd) {
      const LANGS = [["python", "Python"], ["javascript", "JavaScript"], ["typescript", "TypeScript"], ["html", "HTML"], ["css", "CSS"], ["json", "JSON"], ["markdown", "Markdown"], ["lua", "Lua"], ["sql", "SQL"], ["csharp", "C#"], ["java", "Java"], ["cpp", "C and C++"], ["go", "Go"], ["rust", "Rust"], ["yaml", "YAML"]];
      const cur = S.settings[sd.key] || {};
      const write = (id, n) => { const next = { ...cur }; for (const k of id === "cpp" ? ["cpp", "c"] : [id]) if (n) next[k] = n; else delete next[k]; S.set(sd.key, next); };
      return h("div", { class: "si-langmap" }, LANGS.map(([id, label]) => h("label", {}, h("span", {}, label),
        h("select", { "data-id": id, onchange: (e) => write(id, +e.target.value) }, [[0, "Default"], [2, "2"], [4, "4"], [8, "8"]].map(([v, l]) => h("option", { value: v, selected: (cur[id] || 0) == v }, l))))));
    },
    css(sd, id) {
      const ta = h("textarea", { class: "si-css", id, spellcheck: "false", rows: 6, placeholder: sd.placeholder || "" });
      ta.value = S.settings[sd.key] || "";
      ta.addEventListener("input", A.debounce(() => { S.setLive(sd.key, ta.value); markChanged(sd.key); }, 300));
      return ta;
    },
    text: (sd, id) => h("input", { class: "si-text", id, value: S.settings[sd.key] || "", placeholder: sd.placeholder || "", maxlength: sd.max || 40, spellcheck: "false", onchange: (e) => S.set(sd.key, e.target.value.trim()) }),
    action: (sd) => button(sd.btn, sd.run),
  };

  /* ---------------- one setting ---------------- */
  const resetButton = (key) => h("button", { class: "si-reset", title: "Put this back to its default", onclick: () => { S.set(key, S.defaults[key]); } }, "Reset");
  function row(key, { where = false } = {}) {
    const sd = schema.get(key), id = "set-" + key, type = CONTROLS[sd.type] ? sd.type : "text", wide = WIDE.has(type), need = NEEDS[key];
    const project = S.overridden();
    const page = where && homePage(key);
    return h("div", { class: "si" + (wide ? " wide" : "") + (modified(key) ? " modified" : ""), id: "si-" + key, "data-key": key },
      h("div", { class: "si-text-col" },
        h("div", { class: "si-title" }, h("label", { for: id }, sd.label), page ? h("button", { class: "si-where", title: `Open ${page.name}`, onclick: () => open({ page: page.id, key }) }, page.name) : null, modified(key) ? resetButton(key) : null),
        h("div", { class: "si-desc" }, sd.desc),
        where && !works(key) ? h("div", { class: "si-note" }, icon("info"), "Does nothing until you set ", h("button", { class: "link", onclick: () => open({ key: need[0] }) }, schema.get(need[0]).label), ".") : null,
        key in project ? h("div", { class: "si-note" }, icon("info"), "This project sets it to ", h("code", {}, JSON.stringify(S.settings[key])), ". Your own value applies in other projects. ", h("button", { class: "link", onclick: () => S.openProjectJson() }, "Project settings")) : null),
      h("div", { class: "si-control" }, CONTROLS[type](sd, id)));
  }
  /** After a slider moves: show or hide the Reset button of its row, without redrawing the page. */
  function markChanged(key) {
    const el = root().querySelector("#si-" + key);
    if (!el) return;
    el.classList.toggle("modified", modified(key));
    const old = el.querySelector(".si-reset");
    if (modified(key) && !old) el.querySelector(".si-title").append(resetButton(key));
    else if (!modified(key)) old?.remove();
    drawNav();
  }
  const actionRow = (r) => h("div", { class: "si" }, h("div", { class: "si-text-col" }, h("div", { class: "si-title" }, r.title), h("div", { class: "si-desc" }, r.desc)),
    h("div", { class: "si-control" }, button(r.btn, r.run, "btn" + (r.danger ? " danger-text" : ""))));
  const group = (title, rows, cls = "") => h("section", { class: "sp-group " + cls }, title ? h("h3", {}, title) : null, h("div", { class: "sp-card" }, rows));

  /* ---------------- pages ---------------- */
  const FILE_ROWS = [
    { title: "Edit settings as JSON", desc: "Every setting in one file, with suggestions and checks as you type.", btn: "Open settings.json", run: () => S.openUserJson() },
    { title: "Settings for this project only", desc: "They travel with the project and win over your own.", btn: "Open project settings", run: () => S.openProjectJson() },
    { title: "Profiles", desc: "Keep more than one set of settings and switch between them, for example one for school and one for home.", btn: "Profiles...", run: () => S.pickProfile() },
  ];
  function quickStart() {
    const { byId } = themeTiles(), cur = S.settings.theme, bg = S.settings.bgEffect;
    const themes = [...new Set([cur, ...POPULAR_THEMES])].map(byId).filter(Boolean).slice(0, 5);
    const names = new Map(S.effects);
    const mine = !pickable([bg]); // a colour, picture or video of your own is on
    const arts = [...new Set([mine ? "none" : bg, ...POPULAR_BACKGROUNDS])].slice(0, 5).map((id) => S.look.backgroundCard([id, names.get(id)]));
    const head = (title, n, page) => h("div", { class: "qs-head" }, h("h3", {}, title), button([`All ${n}`, icon("chevronRight")], () => open({ page }), "qs-all"));
    return [h("section", { class: "sp-group qs" }, head("Theme", S.themes().length, "theme"), h("div", { class: "theme-grid" }, themes)),
      h("section", { class: "sp-group qs" }, head("Background", S.effects.filter(pickable).length, "background"), h("div", { class: "look-grid" }, arts))];
  }
  function pageBody(page) {
    if (page === "changed") {
      const keys = changedKeys();
      const by = PAGES.filter((p) => p.id !== "common").map((p) => [p, keysOf(p).filter((k) => keys.includes(k))]).filter(([, ks]) => ks.length);
      return [heading("Changed by you", keys.length ? "Everything that is not at its default. Reset puts one back." : "Nothing yet: every setting is at its default."), by.map(([p, ks]) => group(p.name, ks.map((k) => line(k))))];
    }
    const p = PAGES.find((x) => x.id === page) || PAGES[0];
    const out = [heading(p.name, p.desc)];
    if (p.id === "common") out.push(quickStart());
    if (p.id === "advanced") out.push(group("Settings files", FILE_ROWS.map(actionRow)));
    for (const [title, keys] of p.groups) {
      const shown = keys.filter(works);
      if (shown.length) out.push(group(title, shown.map((k) => row(k)), ["theme", "bgEffect"].includes(shown[0]) ? "bare" : shown[0] === "bgIntensity" ? "tight" : ""));
    }
    if (p.id === "data") out.push(S.dataRows().map(([title, rows]) => group(title, rows.map(actionRow))));
    return out;
  }
  /** A setting as one line in a list. The pickers are pages of their own, so they get a button that goes there. */
  function line(key, opts) {
    const sd = schema.get(key), names = { theme: () => S.themes().find((t) => t.id === S.settings.theme)?.name || "Follow system", bgEffect: () => S.effects.find(([v]) => v === S.settings.bgEffect)?.[1] };
    if (!names[key]) return row(key, opts);
    return h("div", { class: "si" + (modified(key) ? " modified" : ""), id: "si-" + key, "data-key": key },
      h("div", { class: "si-text-col" }, h("div", { class: "si-title" }, sd.label, modified(key) ? resetButton(key) : null), h("div", { class: "si-desc" }, `Now: ${names[key]()}`)),
      h("div", { class: "si-control" }, button("Choose...", () => open({ page: homePage(key).id }))));
  }
  const heading = (title, desc) => h("div", { class: "sp-title" }, h("h2", {}, title), h("p", {}, desc));

  /* ---------------- search ---------------- */
  function search(q) {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const rank = (label, more) => { // 0: every word is in the name, 1: every word is somewhere
      const l = label.toLowerCase(), all = `${l} ${more}`.toLowerCase();
      return words.every((w) => l.includes(w)) ? 0 : words.every((w) => all.includes(w)) ? 1 : -1;
    };
    const found = [];
    for (const sd of S.schema) {
      const r = rank(sd.label, `${sd.desc} ${sd.key} ${WORDS[sd.key] || ""}`);
      if (r >= 0) found.push([r, sd.key]);
    }
    found.sort((a, b) => a[0] - b[0]);
    const actions = [...S.dataRows().flatMap(([, rows]) => rows), ...FILE_ROWS].filter((r) => rank(r.title, r.desc) >= 0);
    const { byId } = themeTiles();
    const themes = S.themes().filter((t) => rank(t.name, "") === 0).slice(0, 10), arts = S.effects.filter((e) => pickable(e) && e[0] !== "none" && rank(e[1], "") === 0);
    const n = found.length + actions.length + themes.length + arts.length;
    return [h("div", { class: "sp-title" }, h("h2", {}, n ? `${n} result${n === 1 ? "" : "s"}` : "Nothing found"), h("p", {}, n ? `For "${q.trim()}", on every page.` : "Try another word, like font, save, dark or sound.")),
      found.length ? group("Settings", found.map(([, key]) => line(key, { where: true }))) : null,
      themes.length ? h("section", { class: "sp-group" }, h("h3", {}, "Themes"), h("div", { class: "theme-grid" }, themes.map((t) => byId(t.id)))) : null,
      arts.length ? h("section", { class: "sp-group" }, h("h3", {}, "Backgrounds"), h("div", { class: "look-grid" }, arts.slice(0, 12).map((e) => S.look.backgroundCard(e)))) : null,
      actions.length ? group("Actions", actions.map(actionRow)) : null];
  }

  /** The settings that fit some words, for the search box: [{ key, label, page }]. */
  function find(q) {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean), out = [];
    for (const sd of S.schema) {
      const l = sd.label.toLowerCase(), more = ` ${l} ${(WORDS[sd.key] || "").toLowerCase()}`;
      if (words.every((w) => more.includes(" " + w))) out.push([words.every((w) => l.includes(w)) ? 0 : 1, { key: sd.key, label: sd.label, page: homePage(sd.key)?.name || "" }]);
    }
    return out.sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  }

  /* ---------------- the page itself ---------------- */
  const root = () => document.getElementById("settings-page");
  function build() {
    const input = h("input", { class: "sp-search", type: "search", placeholder: "Search settings", "aria-label": "Search settings", spellcheck: "false" });
    input.addEventListener("input", () => { ui.query = input.value; draw({ top: true }); });
    input.addEventListener("keydown", (e) => { if (e.key === "Escape" && input.value) { e.stopPropagation(); input.value = ui.query = ""; draw(); } });
    const main = h("div", { class: "sp-main", tabindex: "-1" }, h("div", { class: "sp-inner" }));
    main.addEventListener("scroll", () => { if (!ui.query) scrolls[ui.page] = main.scrollTop; }, { passive: true });
    root().append(h("div", { class: "sp-frame" }, h("div", { class: "sp-side" }, h("div", { class: "sp-find" }, icon("search"), input), h("nav", { class: "sp-nav", "aria-label": "Settings pages" })), main));
  }
  function drawNav() {
    const nav = root().querySelector(".sp-nav"), n = changedKeys().length, searching = !!ui.query.trim();
    const item = (p, extra) => h("button", { class: !searching && ui.page === p.id ? "active" : "", "aria-current": !searching && ui.page === p.id ? "page" : null, "data-page": p.id, onclick: () => open({ page: p.id }) }, icon(p.icon), h("span", {}, p.name), extra);
    nav.replaceChildren(...NAV.flatMap(([title, pages]) => [title ? h("div", { class: "sp-nav-h" }, title) : null, ...pages.map((p) => item(p))].filter(Boolean)),
      item({ id: "changed", name: "Changed by you", icon: "pin" }, n ? h("span", { class: "n" }, n) : null));
    // on a narrow screen the pages are a strip that scrolls sideways: keep the current one in view
    const on = nav.querySelector(".active");
    if (on && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = on.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2;
  }
  /** Draw the current page again, keeping your place, and the focus on the control you just used. */
  function draw({ top = false } = {}) {
    if (!root().firstChild) build();
    const main = root().querySelector(".sp-main"), inner = main.firstChild, input = root().querySelector(".sp-search");
    if (input.value !== ui.query) input.value = ui.query;
    const act = inner.contains(document.activeElement) ? document.activeElement : null;
    const mark = act && { key: act.closest("[data-key]")?.dataset.key, id: act.id, d: act.dataset.id, f: act.dataset.f, n: act.closest("[data-key]") ? [...act.closest("[data-key]").querySelectorAll("button, input, select, textarea")].indexOf(act) : -1, sel: act.dataset.f ? act.selectionStart : null };
    const q = ui.query.trim(), keep = main.scrollTop;
    const name = q ? "?" : ui.page, moved = draw.last !== name;
    draw.last = name;
    inner.classList.toggle("enter", moved);
    inner.replaceChildren(...[q ? search(q) : pageBody(ui.page)].flat(3).filter(Boolean));
    drawNav();
    main.scrollTo({ top: top ? 0 : moved ? scrolls[ui.page] || 0 : keep, behavior: "instant" });
    if (mark) {
      const box = mark.key && inner.querySelector(`[data-key="${mark.key}"]`);
      const el = (mark.id && inner.querySelector("#" + CSS.escape(mark.id))) || (mark.f && inner.querySelector(`[data-f="${mark.f}"]`)) || (mark.d != null && (box || inner).querySelector(`[data-id="${CSS.escape(mark.d)}"]`))
        || (box && mark.n >= 0 && box.querySelectorAll("button, input, select, textarea")[mark.n]);
      el?.focus({ preventScroll: true });
      if (mark.sel != null) el?.setSelectionRange?.(mark.sel, mark.sel);
    }
    if (ui.jump) {
      const el = inner.querySelector("#si-" + ui.jump);
      ui.jump = null;
      if (el) { el.scrollIntoView({ block: "center", behavior: "instant" }); el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 1600); }
    }
  }

  /** Choose what the page shows: a page, one setting (on its own page, marked), or a search. */
  function aim({ page, key, query } = {}) {
    if (query != null) { ui.query = query; return; }
    if (key && schema.has(key)) {
      page ||= homePage(key)?.id;
      if (!works(key)) key = NEEDS[key][0];
      const tab = homePage(key).inside?.[key];
      if (tab) ui.art.mode = tab;
      ui.jump = tab ? "bgEffect" : key;
    }
    if (page) { ui.page = page; ui.query = ""; if (!key) scrolls[page] = 0; }
  }
  const open = (to) => { aim(to); draw(); };
  const focusSearch = () => { if (!matchMedia("(pointer: coarse)").matches) root().querySelector(".sp-search")?.focus({ preventScroll: true }); };

  const commands = PAGES.filter((p) => p.id !== "common").map((p) => ({ id: "settings-" + p.id, label: `Settings: ${p.name}`, cat: "Preferences", run: () => S.show({ page: p.id }) }))
    .concat({ id: "settings-changed", label: "Settings: Changed by You", cat: "Preferences", run: () => S.show({ page: "changed" }) });
  return { draw, aim, open, focusSearch, find, commands, ui, pages: PAGES, works };
}
