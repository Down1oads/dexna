// The tabs of the bottom panel. Only the ones you keep there, and the ones that have something to show, are in the bar; the rest wait under "More".

const ABOUT = {
  terminal: "What your programs print", shell: "Commands for this project's files", console: "Try out Python line by line", problems: "Errors and warnings", variables: "The values after a run", plots: "Charts your programs draw",
  todos: "TODO and FIXME comments", bookmarks: "Lines you marked", tests: "Test results", profile: "Which functions take the time", response: "Answers to HTTP requests", notes: "Notes for this project",
};
const CLEARS = new Set(["terminal", "console", "plots", "shell"]), SAVES = new Set(["terminal", "console", "shell"]);

export function createPanels(A) {
  const { h, icon } = A;
  const tabs = document.querySelector(".panel-tabs"), $ = (s) => document.querySelector(s);
  const files = () => Object.keys(A.project?.files || {});
  const badge = (id) => !!tabs.querySelector(`[data-panel="${id}"] .badge`)?.textContent;
  /** Does this panel have something in it? */
  const HAS = {
    console: () => files().some((f) => /\.(py|ipynb)$/.test(f)), variables: () => !!$("#vars tr:not(.none)"), plots: () => !!$("#plots .plot"), problems: () => badge("problems"), todos: () => badge("todos"), bookmarks: () => badge("bookmarks"),
    tests: () => files().some((f) => /(^|\/)(test_[^/]*|[^/]*_test)\.py$/.test(f)), profile: () => !!$("#profile-view > :not(.es)"), response: () => !!$(".rs-view > :not(.es)"), notes: () => !!A.project?.notes?.trim(),
  };
  const kept = () => new Set(A.settings.panelTabs || []);
  const buttons = () => [...tabs.querySelectorAll("button[data-panel]")];
  const nameOf = (b) => b.firstChild.textContent.trim();

  function refresh() {
    const keep = kept(), now = A.layout.panel;
    for (const b of buttons()) { const id = b.dataset.panel; b.classList.toggle("off", !(id === now || keep.has(id) || HAS[id]?.())); if (!b.title) b.title = ABOUT[id] || ""; }
    $("#panel-clear").classList.toggle("hidden", !CLEARS.has(now)); $("#panel-save").classList.toggle("hidden", !SAVES.has(now));
  }
  function menu() {
    const keep = kept(), list = buttons();
    return [
      ...list.map((b) => ({ label: nameOf(b), title: ABOUT[b.dataset.panel], checked: b.dataset.panel === A.layout.panel, run: () => b.click() })), "-",
      { label: "Always in the Bar", items: () => list.map((b) => { const id = b.dataset.panel; return { label: nameOf(b), checked: keep.has(id), run: () => A.setSetting("panelTabs", list.map((x) => x.dataset.panel).filter((x) => (x === id ? !keep.has(id) : keep.has(x)))) }; }) },
    ];
  }
  const more = h("button", { class: "btn icon sm", id: "panel-more", title: "More panels", "aria-label": "More panels", "aria-haspopup": "menu" }, icon("chevronDown"));
  more.onclick = () => { const r = more.getBoundingClientRect(); A.showMenu(r.left, r.bottom + 4, menu()); };
  tabs.after(more);
  // badges and lists fill in from many places: watch them rather than ask each place to say so
  let due = 0;
  const soon = () => { due ||= setTimeout(() => { due = 0; refresh(); }, 60); };
  const watch = new MutationObserver(soon);
  watch.observe(tabs, { childList: true, characterData: true, subtree: true });
  for (const el of [$("#vars"), $("#plots"), $("#profile-view"), $(".rs-view")]) if (el) watch.observe(el, { childList: true });
  return { refresh, soon, items: () => buttons().map((b) => [b.dataset.panel, nameOf(b)]) };
}
