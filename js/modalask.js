// A small question box shown inside a window (the app's own dialogs would replace that window).
// Uses the .spr-ask styles. Resolves with the typed text (when there is an input) or the chosen button's value,
// or null when cancelled.

export function askIn(root, h, { title, message, value, buttons }) {
  return new Promise((resolve) => {
    const input = value != null ? h("input", { value, spellcheck: "false" }) : null;
    let done = false;
    const finish = (v) => { if (done) return; done = true; box.remove(); root.focus(); resolve(v); };
    const primary = buttons.find((b) => b.primary) || buttons[buttons.length - 1];
    const pick = (b) => finish(input && b === primary ? input.value.trim() : b.value ?? null);
    const box = h("div", { class: "spr-ask" },
      h("div", { class: "spr-ask-box", role: "dialog" },
        h("div", { class: "spr-ask-title" }, title),
        message ? h("p", {}, message) : null, input,
        h("div", { class: "spr-ask-foot" }, ...buttons.map((b) => h("button", { class: "btn sm" + (b.primary ? " primary" : ""), onclick: () => pick(b) }, b.label)))));
    box.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finish(null); }
      else if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); pick(primary); }
      else e.stopPropagation();
    });
    box.addEventListener("mousedown", (e) => { if (e.target === box) finish(null); });
    root.append(box);
    (input || box.querySelector(".primary") || box.querySelector("button")).focus();
    input?.select();
  });
}
