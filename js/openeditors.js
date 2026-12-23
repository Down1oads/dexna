/* "Open Editors" at the top of the Explorer: the open tabs as a list, with unsaved dots,
 * close buttons, and Save All / Close All. */

export function createOpenEditors(A) {
  const { h, icon, LS } = A;
  const ws = A.ws;
  let asked = false; // shown on request, whatever the number of files
  let el = null, list = null, count = null, acts = null;
  const collapsed = () => !!LS.get("openEditors:collapsed");
  const hidden = () => !!LS.get("openEditors:hidden");

  function mount() {
    if (el) return el;
    const view = document.querySelector('.view[data-view="explorer"]');
    const before = view?.querySelector(".tree-filter-wrap");
    if (!view || !before) return null;
    count = h("span", { class: "oe-count" });
    acts = h("span", { class: "oe-acts" },
      h("button", { class: "btn icon sm", title: "Save All", onclick: (e) => { e.stopPropagation(); ws.commitDirty(); A.toast("Saved all files", "ok"); render(); } }, icon("save")),
      h("button", { class: "btn icon sm", title: "Close All", onclick: (e) => { e.stopPropagation(); ws.allTabs().filter((k) => !ws.isPinned(k)).forEach((k) => ws.closeTab(k, { silent: true })); } }, icon("close")));
    const head = h("div", { class: "oe-head", role: "button", tabindex: "0", title: "Show or hide the open editors" },
      h("span", { class: "oe-twisty" }), h("span", { class: "oe-title" }, "Open Editors"), count, acts);
    const toggle = () => { LS.set("openEditors:collapsed", !collapsed()); render(); };
    head.addEventListener("click", toggle);
    head.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });
    list = h("div", { class: "oe-list tree small" });
    el = h("div", { class: "open-editors" }, head, list);
    view.insertBefore(el, before);
    return el;
  }

  function render() {
    if (!A.project || !mount()) return;
    el.classList.toggle("collapsed", collapsed());
    const tabs = ws.allTabs(), active = A.project.active;
    el.classList.toggle("hidden", hidden() || (tabs.length < 2 && !asked)); // one file is already marked in the tree below
    const unsaved = tabs.filter((k) => ws.dirty.has(k)).length;
    count.textContent = tabs.length ? String(tabs.length) : "";
    count.title = unsaved ? `${tabs.length} open, ${unsaved} unsaved` : `${tabs.length} open`;
    count.classList.toggle("dirty", unsaved > 0);
    acts.firstChild.disabled = !unsaved;
    acts.lastChild.disabled = !tabs.length;
    if (collapsed()) { list.textContent = ""; return; }
    const names = tabs.map((k) => k.replace(/^ext:/, "").split("/").pop());
    list.replaceChildren(...tabs.map((key, i) => {
      const ext = key.startsWith("ext:"), p = ext ? key.slice(4) : key, name = names[i];
      const dir = p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "";
      const isDirty = ws.dirty.has(key), pinned = ws.isPinned(key);
      const row = h("div", { class: "row oe-row" + (key === active ? " selected" : "") + (isDirty ? " dirty" : ""), title: p, "data-path": key },
        h("button", { class: "oe-close", title: pinned ? "Pinned: click to unpin" : isDirty ? "Unsaved changes. Close" : "Close", onclick: (e) => { e.stopPropagation(); pinned ? ws.togglePin(key) : ws.closeTab(key); } }, pinned ? icon("pin") : icon("close")),
        h("span", { class: "fi", html: A.fileIconSvg(p) }),
        h("span", { class: "name" }, name),
        dir || ext ? h("span", { class: "oe-dir" }, ext ? "read-only" : dir) : null,
        isDirty ? h("span", { class: "oe-dot", title: "Unsaved changes" }) : null);
      row.addEventListener("click", () => A.openFile(key));
      row.addEventListener("mousedown", (e) => { if (e.button === 1 && !pinned) { e.preventDefault(); ws.closeTab(key); } });
      return row;
    }));
    if (!tabs.length) list.append(h("div", { class: "oe-empty" }, "No files open."));
  }

  return {
    render,
    commands: [
      { id: "oe-toggle", label: "Toggle Open Editors in the Explorer", cat: "View", run: () => { LS.set("openEditors:hidden", !hidden()); render(); A.toast(hidden() ? "Open Editors hidden" : "Open Editors shown", "info"); } },
      { id: "oe-focus", label: "Focus Open Editors", cat: "View", run: () => { asked = true; LS.set("openEditors:hidden", false); LS.set("openEditors:collapsed", false); A.setView("explorer"); render(); el?.querySelector(".oe-row.selected, .oe-row")?.scrollIntoView({ block: "nearest" }); } },
    ],
  };
}
