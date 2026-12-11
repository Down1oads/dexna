// Photo backgrounds: a hand-picked set of calm landscape photos from Wikimedia Commons, all under free licences.
// Nothing is bundled: the photos are fetched from Commons when you pick one, then kept in this browser like any
// background image you choose yourself, so it keeps working offline. The photographer and licence are remembered
// so they can be shown (and are required by most of these licences).
import { PHOTOS, PHOTO_GROUPS } from "./photodata.js";

const BASE = "https://upload.wikimedia.org/wikipedia/commons/thumb/";
const url = (p, w) => `${BASE}${p.d}/${p.f}/${w}px-${p.f}`;
const pageOf = (p) => "https://commons.wikimedia.org/wiki/File:" + p.f;
const niceTitle = (p) => p.t;

export function createPhotos(A, look) {
  const h = A.h;
  let shown = "all", busy = false, modalRoot = null;

  const credit = () => { try { return JSON.parse(A.LS.get("bgPhotoCredit", "null")); } catch (_) { return null; } };
  const setCredit = (p) => A.LS.set("bgPhotoCredit", p ? JSON.stringify({ t: p.t, a: p.a, l: p.l, page: pageOf(p) }) : "null");

  /** Download one photo at screen-friendly size and use it as the background. */
  async function use(p, btn) {
    if (busy) return; busy = true;
    const label = btn?.querySelector(".ph-state");
    try {
      if (label) label.textContent = "Loading…";
      const w = Math.max(innerWidth, innerHeight) * (devicePixelRatio > 1 ? 1.3 : 1) > 1500 ? 1920 : 1280;
      const res = await fetch(url(p, w), { mode: "cors" });
      if (!res.ok) throw new Error(`the server answered ${res.status}`);
      const blob = await res.blob();
      if (!blob.type.startsWith("image/")) throw new Error("that was not a picture");
      await look.setImage(blob);
      setCredit(p);
      A.rerenderSettings?.();
      A.toast(`${niceTitle(p)} is your background. Soften it with Image blur or the effect strength in Settings.`, "ok", 5000);
      A.closeModal?.();
    } catch (e) {
      A.toast(`Could not get that photo (${e.message}). Check your connection and try again.`, "error", 6000);
      if (label) label.textContent = "";
    } finally { busy = false; }
  }

  function grid(list) {
    return list.map((p) => {
      const b = h("button", { class: "ph-card", title: `${p.t}\n${p.a}, ${p.l}`, onclick: () => use(p, b) },
        h("img", { src: url(p, 330), loading: "lazy", alt: p.t, decoding: "async", onerror: (e) => e.target.closest(".ph-card")?.classList.add("broken") }),
        h("span", { class: "ph-cap" }, p.t), h("span", { class: "ph-state" }));
      return b;
    });
  }
  function render() {
    if (!modalRoot) return;
    const list = shown === "all" ? PHOTOS : PHOTOS.filter((p) => p.g === shown);
    modalRoot.chips.replaceChildren(...[["all", "All"], ...PHOTO_GROUPS].map(([id, name]) => h("button", { class: "ph-chip" + (id === shown ? " on" : ""), onclick: () => { shown = id; render(); } }, name)));
    modalRoot.grid.replaceChildren(...grid(list));
    modalRoot.count.textContent = `${list.length} photo${list.length === 1 ? "" : "s"}`;
  }
  function open() {
    const chips = h("div", { class: "ph-chips" }), gridEl = h("div", { class: "ph-grid" }), count = h("span", { class: "muted small" });
    modalRoot = { chips, grid: gridEl, count };
    const random = h("button", { class: "btn", title: "Pick one for me", onclick: () => use(PHOTOS[Math.floor(Math.random() * PHOTOS.length)]) }, "Surprise me");
    A.openModal(h("div", { class: "modal ph-modal" },
      h("div", { class: "modal-head" }, "Background photos"),
      h("div", { class: "modal-body" },
        h("div", { class: "muted small ph-intro" }, "Calm landscape photos from Wikimedia Commons, all free to use. The one you pick is saved in this browser; the photographer is credited in Settings."),
        chips, gridEl),
      h("div", { class: "modal-foot" }, count, random, h("button", { class: "btn primary", onclick: () => A.closeModal?.() }, "Close"))));
    render();
  }
  /** The photographer line for the current photo background, for Settings. */
  function creditLine() {
    const c = credit(); if (!c || A.settings.bgEffect !== "image") return null;
    return h("div", { class: "ph-credit muted small" }, "Photo: ", h("a", { href: c.page, target: "_blank", rel: "noopener" }, c.t), ` by ${c.a}, ${c.l}, via Wikimedia Commons`);
  }
  const commands = [
    { id: "bg-photos", label: "Background: Browse Photos...", cat: "Preferences", run: open },
    { id: "bg-photo-random", label: "Background: Random Calm Photo", cat: "Preferences", run: () => use(PHOTOS[Math.floor(Math.random() * PHOTOS.length)]) },
  ];
  return { open, commands, creditLine, credit, count: PHOTOS.length };
}
