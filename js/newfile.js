// The "New file" dialog: a name, the kind of file as buttons, and a small example to start from if you like.

const COMMON = [["py", "Python"], ["js", "JavaScript"], ["html", "HTML"], ["css", "CSS"], ["ts", "TypeScript"], ["json", "JSON"], ["md", "Markdown"], ["txt", "Text"]];

/** `S`: ext (what this project mostly uses), prefix (the folder, with its slash), taken(path), languages() with { id, name, ext }, starter(id). Resolves to { path, text } or null. */
export function askNewFile(A, S) {
  const { h, fileIconSvg } = A;
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (done) return; done = true; A.closeModal(); resolve(v); };
    const all = S.languages(), main = all.find((l) => l.ext === S.ext);
    const kinds = [...(COMMON.some(([e]) => e === S.ext) ? [] : [[S.ext, main?.name || "." + S.ext]]), ...COMMON].slice(0, 8);
    const others = all.filter((l) => !kinds.some(([e]) => e === l.ext)).sort((a, b) => a.name.localeCompare(b.name));
    const input = h("input", { value: `${S.prefix}untitled.${S.ext}`, spellcheck: "false", "aria-label": "File name" });
    const note = h("p", { class: "nf-note" });
    const extOf = (v) => (/\.([^./\\]+)$/.exec(v)?.[1] || "").toLowerCase();
    const language = (e) => all.find((l) => l.ext === e);
    const setExt = (e) => { const v = input.value.trim() || S.prefix + "untitled", cut = v.lastIndexOf("/") + 1, base = v.slice(cut).replace(/\.[^.]*$/, "") || "untitled"; input.value = v.slice(0, cut) + base + "." + e; input.focus(); input.setSelectionRange(cut, cut + base.length); update(); };
    const chips = kinds.map(([e, name]) => h("button", { class: "chip nf-kind", type: "button", "data-ext": e, onclick: () => setExt(e) }, h("span", { class: "fi", html: fileIconSvg("x." + e) }), name));
    const more = h("select", { class: "nf-more", "aria-label": "Other kinds of file", onchange: () => { if (more.value) setExt(more.value); } }, h("option", { value: "" }, "Other…"), others.map((l) => h("option", { value: l.ext }, l.name)));
    const sample = h("input", { type: "checkbox", checked: !!A.LS.get("newFileExample", false), onchange: () => A.LS.set("newFileExample", sample.checked) });
    const sampleRow = h("label", { class: "nf-sample" }, sample, "Start with a small example");
    const ok = h("button", { class: "btn primary", onclick: () => go() }, "Create");
    const path = () => { const v = input.value.trim(); return !v || v.includes(".") || v.endsWith("/") ? v : `${v}.${S.ext}`; };
    function update() {
      const p = path(), e = extOf(p), clash = p && S.taken(p.replace(/^\/+/, ""));
      for (const c of chips) c.classList.toggle("on", c.dataset.ext === e);
      more.value = others.some((l) => l.ext === e) ? e : "";
      const has = !!language(e) && !!S.starter(language(e).id);
      sampleRow.classList.toggle("dim", !has); sample.disabled = !has;
      note.textContent = clash ? `${p} already exists. Pick another name.` : "Use slashes to put it in a folder, like utils/helpers." + (e || S.ext);
      note.classList.toggle("err", !!clash); ok.disabled = !p || clash;
    }
    function go() {
      update();
      if (ok.disabled) return;
      const p = path(), l = language(extOf(p));
      finish({ path: p, starter: sample.checked && !sample.disabled && l ? S.starter(l.id) : null });
    }
    input.addEventListener("input", update);
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); go(); } });
    A.openModal(h("div", { class: "modal nf-modal" }, h("div", { class: "modal-head" }, "New file"),
      h("div", { class: "modal-body" }, input, note, h("div", { class: "chips" }, chips, others.length ? more : null), sampleRow),
      h("div", { class: "modal-foot" }, h("button", { class: "btn", onclick: () => finish(null) }, "Cancel"), ok)), () => finish(null));
    update(); input.focus(); input.setSelectionRange(S.prefix.length, S.prefix.length + 8);
  });
}
