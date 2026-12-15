/* Present a Markdown file as slides: split on "---" lines (or on headings when there are none),
 * show them full screen with keyboard navigation and an overview grid, and export a stand-alone deck. */

/** Split Markdown into slides, as { text, from, to } with 0-based line numbers of the original text.
 * Rules on their own line ("---", "***", "___") with a blank line (or the start) above them separate
 * slides; without any, each # or ## heading starts a slide. Front matter at the top is dropped, and
 * rules inside code fences do not count. */
export function slideRanges(text) {
  const lines = String(text ?? "").replace(/\r\n?/g, "\n").split("\n");
  let first = 0;
  if (lines[0] === "---") { // front matter
    const end = lines.indexOf("---", 1);
    if (end > 0 && lines.slice(1, end).every((l) => !l.trim() || /^[\w-]+\s*:/.test(l) || /^\s/.test(l))) first = end + 1;
  }
  const inFence = [];
  let fence = null;
  for (const l of lines) {
    const m = l.match(/^\s{0,3}(`{3,}|~{3,})/);
    inFence.push(!!fence || !!m);
    if (m) { if (!fence) fence = m[1]; else if (m[1][0] === fence[0] && m[1].length >= fence.length && !l.trim().slice(m[1].length).trim()) fence = null; }
  }
  const idx = lines.map((_, i) => i).filter((i) => i >= first);
  const isRule = (i) => !inFence[i] && /^\s{0,3}(-{3,}|\*{3,}|_{3,})\s*$/.test(lines[i]) && (i === first || !lines[i - 1].trim());
  const cuts = idx.filter(isRule);
  const parts = [];
  if (cuts.length) {
    let from = first;
    for (const c of [...cuts, lines.length]) { parts.push([from, c - 1]); from = c + 1; }
  } else {
    let from = first;
    for (const i of idx) if (i > from && !inFence[i] && /^#{1,2}\s/.test(lines[i]) && lines.slice(from, i).some((x) => x.trim())) { parts.push([from, i - 1]); from = i; }
    parts.push([from, lines.length - 1]);
  }
  return parts.map(([from, to]) => ({ from, to, text: lines.slice(from, to + 1).join("\n").replace(/^\n+|\s+$/g, "") })).filter((s) => s.text.trim());
}
export const splitSlides = (text) => slideRanges(text).map((s) => s.text);

/** Which slide holds `line` (1-based) of the original text. */
export function slideAtLine(text, line) {
  const r = slideRanges(text), i = r.findIndex((s) => line - 1 <= s.to);
  return i < 0 ? Math.max(0, r.length - 1) : i;
}

export function createSlides(A, extras) {
  const { h, toast } = A;
  const mdPath = () => { const p = A.currentPath?.(); return p && extras.isMarkdown(p) ? p : null; };
  const deckTitle = (text, p) => text.match(/^#\s+(.+)$/m)?.[1]?.trim() || p.split("/").pop().replace(/\.[^.]+$/, "");
  let open = null;

  async function present() {
    const p = mdPath();
    if (!p) return toast("Open a Markdown file to present it as slides.", "info");
    const text = A.textOf(p), slides = splitSlides(text);
    if (!slides.length) return toast("This file is empty.", "info");
    const line = A.editor?.getPosition()?.lineNumber || 1;
    const start = Math.min(slideAtLine(text, line), slides.length - 1);
    const html = await extras.markdownDeck(slides, p, { start, title: deckTitle(text, p), inApp: true });
    close();
    const frame = h("iframe", { class: "sl-frame", sandbox: "allow-scripts allow-popups", allow: "fullscreen", title: "Slides", srcdoc: html });
    const shut = h("button", { class: "btn icon sl-close", title: "Close slides (Esc)", onclick: () => close() }, A.icon("close"));
    const wrap = h("div", { class: "sl-wrap" }, frame, shut);
    document.body.append(wrap);
    const onMsg = (e) => {
      if (e.source !== frame.contentWindow || !e.data?.dxDeck) return;
      if (e.data.dxDeck === "close") close();
      if (e.data.dxDeck === "at") open && (open.at = e.data.i);
    };
    const onKey = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } };
    addEventListener("message", onMsg);
    addEventListener("keydown", onKey, true);
    open = { wrap, onMsg, onKey, at: start, slides: slides.length };
    frame.addEventListener("load", () => frame.contentWindow?.focus());
    wrap.requestFullscreen?.().catch(() => {});
  }
  function close() {
    if (!open) return;
    removeEventListener("message", open.onMsg);
    removeEventListener("keydown", open.onKey, true);
    if (document.fullscreenElement === open.wrap) document.exitFullscreen?.().catch(() => {});
    open.wrap.remove();
    open = null;
    A.editor?.focus();
  }
  async function exportDeck() {
    const p = mdPath();
    if (!p) return toast("Open a Markdown file first.", "info");
    const text = A.textOf(p), slides = splitSlides(text);
    if (!slides.length) return toast("This file is empty.", "info");
    const html = await extras.markdownDeck(slides, p, { light: true, title: deckTitle(text, p) });
    A.downloadBlob(new Blob([html], { type: "text/html" }), p.split("/").pop().replace(/\.[^.]+$/, "") + "-slides.html");
    toast(`Exported ${slides.length} slide${slides.length === 1 ? "" : "s"} as one web page. Open it in a browser and press F for full screen.`, "ok", 6000);
  }
  function insertBreak() {
    const e = A.editor, p = mdPath();
    if (!e || !p) return toast("Open a Markdown file first.", "info");
    const pos = e.getPosition(), model = e.getModel(), ln = pos.lineNumber, cur = model.getLineContent(ln);
    const blank = !cur.trim(), col = blank ? 1 : model.getLineMaxColumn(ln);
    e.executeEdits("slides", [{ range: new A.monaco.Range(ln, col, ln, col), text: blank ? "\n---\n" : "\n\n---\n" }]);
    e.setPosition({ lineNumber: ln + (blank ? 2 : 3), column: 1 });
    e.focus();
  }
  function newDeck() {
    const base = "slides";
    let name = base + ".md", i = 2;
    while (A.project.files[name] != null) name = `${base}-${i++}.md`;
    A.writeFiles({ [name]: `# ${A.project.name || "My talk"}\n\nA subtitle or your name\n\n---\n\n## The problem\n\n- One point per line\n- Keep slides short\n\n---\n\n## Some code\n\n\`\`\`js\nconst greet = (name) => \`Hello, \${name}!\`;\nconsole.log(greet("world"));\n\`\`\`\n\n---\n\n## Thank you\n\nQuestions?\n` });
    A.openFile(name);
    toast(`Created ${name}. Run "Markdown: Present as Slides" to show it.`, "ok", 5000);
  }

  return {
    splitSlides, close, isOpen: () => !!open, at: () => open?.at ?? null,
    commands: [
      { id: "sl-present", label: "Markdown: Present as Slides", cat: "Markdown", run: present },
      { id: "sl-export", label: "Markdown: Export Slides as Web Page", cat: "Markdown", run: exportDeck },
      { id: "sl-break", label: "Markdown: Insert Slide Break", cat: "Markdown", run: insertBreak },
      { id: "sl-new", label: "New Slide Deck", cat: "File", run: newDeck },
    ],
  };
}
