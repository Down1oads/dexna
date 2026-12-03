// Web tools: check an HTML page for accessibility and SEO problems, bundle a page with its styles, scripts and
// images into one HTML file you can send to anyone, and find CSS classes nothing uses. The analysis is plain
// functions on text (exported for tests).

const VOID = new Set("area base br col embed hr img input link meta param source track wbr".split(" "));
const lineStarts = (t) => { const a = [0]; for (let i = 0; i < t.length; i++) if (t[i] === "\n") a.push(i + 1); return a; };
const lineAt = (starts, idx) => { let lo = 0, hi = starts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= idx) lo = mid; else hi = mid - 1; } return lo + 1; };
const attrs = (s) => { const o = {}; for (const m of s.matchAll(/([^\s=/>"']+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s>]+))?/g)) o[m[1].toLowerCase()] = m[2] == null ? "" : m[2].replace(/^["']|["']$/g, ""); return o; };

/** Problems in an HTML page: [{ line, severity: "error"|"warning"|"info", rule, message }], in order. Exported for tests. */
export function checkHtml(text) {
  const starts = lineStarts(text), out = [], add = (idx, severity, rule, message) => out.push({ line: lineAt(starts, idx), severity, rule, message });
  const re = /<!--[\s\S]*?-->|<(\/?)([A-Za-z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;
  const ids = new Map(), labelFor = new Set(), anchors = [], controls = [], headings = [];
  let m, lastLevel = 0, h1 = 0, labelDepth = 0, html = null, head = false, title = null, viewport = false, desc = false, charset = false, tables = [];
  while ((m = re.exec(text))) {
    if (!m[2]) continue;
    const close = !!m[1], tag = m[2].toLowerCase(), at = attrs(m[3] || "");
    if (close) { if (tag === "label") labelDepth = Math.max(0, labelDepth - 1); continue; }
    if (tag === "script" || tag === "style") { const e = text.toLowerCase().indexOf("</" + tag, re.lastIndex); if (e > 0) re.lastIndex = e; if (tag === "script") continue; else continue; }
    if (at.id != null && at.id !== "") { if (ids.has(at.id)) add(m.index, "error", "duplicate-id", `The id "${at.id}" is already used on line ${ids.get(at.id)}, and ids must be unique`); else ids.set(at.id, lineAt(starts, m.index)); }
    if (at.tabindex && +at.tabindex > 0) add(m.index, "warning", "tabindex", "A tabindex above 0 changes the keyboard order in a way that is hard to follow. Use 0 or -1");
    switch (tag) {
      case "html": html = m.index; if (!at.lang) add(m.index, "warning", "html-lang", "The page has no language. Add lang=\"en\" (or yours) to <html> so screen readers pronounce it right"); break;
      case "head": head = true; break;
      case "title": { const e = text.indexOf("</", re.lastIndex); title = text.slice(re.lastIndex, e < 0 ? undefined : e).trim(); if (!title) add(m.index, "warning", "title", "The <title> is empty"); break; }
      case "meta": if ((at.name || "").toLowerCase() === "viewport") viewport = true; if ((at.name || "").toLowerCase() === "description" && at.content) desc = true; if (at.charset || /charset/i.test(at["http-equiv"] || "")) charset = true; break;
      case "img": if (at.alt == null && at.role !== "presentation") add(m.index, "error", "img-alt", "This image has no alt text. Describe it, or use alt=\"\" if it is only decoration"); break;
      case "a": {
        const e = text.toLowerCase().indexOf("</a", re.lastIndex), inner = text.slice(re.lastIndex, e < 0 ? re.lastIndex : e);
        if (at.href == null && !at.name && !at.id) add(m.index, "warning", "a-href", "This <a> has no href, so it is not a link and cannot be reached with the keyboard"); 
        const hasText = inner.replace(/<img[^>]*\balt\s*=\s*["']([^"']+)["'][^>]*>/gi, "$1").replace(/<[^>]*>/g, "").trim();
        if (at.href != null && !hasText && !at["aria-label"] && !at["aria-labelledby"] && !at.title) add(m.index, "error", "link-text", "This link has no text, so a screen reader cannot say where it goes");
        if (/^#./.test(at.href || "")) anchors.push([at.href.slice(1), m.index]);
        if ((at.target || "").toLowerCase() === "_blank" && !/noopener|noreferrer/i.test(at.rel || "")) add(m.index, "warning", "blank-noopener", "A link that opens a new tab should have rel=\"noopener\" so that page cannot control this one");
        break;
      }
      case "button": { const e = text.toLowerCase().indexOf("</button", re.lastIndex), inner = text.slice(re.lastIndex, e < 0 ? re.lastIndex : e).replace(/<[^>]*>/g, "").trim(); if (!inner && !at["aria-label"] && !at["aria-labelledby"] && !at.title && !at.value) add(m.index, "error", "button-text", "This button has no text, so a screen reader cannot say what it does"); break; }
      case "label": if (at.for) labelFor.add(at.for); if (!m[3].trim().endsWith("/")) labelDepth++; break;
      case "input": case "select": case "textarea": {
        const type = (at.type || "text").toLowerCase();
        if (tag === "input" && ["hidden", "submit", "button", "reset", "image"].includes(type)) break;
        controls.push({ idx: m.index, at, wrapped: labelDepth > 0, tag }); break;
      }
      case "iframe": if (!at.title && !at["aria-label"]) add(m.index, "warning", "iframe-title", "An <iframe> needs a title that says what it contains"); break;
      case "table": tables.push({ idx: m.index, th: false }); break;
      case "th": if (tables.length) tables[tables.length - 1].th = true; break;
      default: if (/^h[1-6]$/.test(tag)) {
        const lv = +tag[1]; headings.push(lv);
        if (lv === 1) { h1++; if (h1 === 2) add(m.index, "warning", "multiple-h1", "There is more than one <h1>. A page usually has one main heading"); }
        if (lastLevel && lv > lastLevel + 1) add(m.index, "warning", "heading-skip", `The heading level jumps from h${lastLevel} to h${lv}. Do not skip levels`);
        lastLevel = lv;
      }
    }
  }
  for (const c of controls) {
    const ok = c.at["aria-label"] || c.at["aria-labelledby"] || c.at.title || c.wrapped || (c.at.id && labelFor.has(c.at.id));
    if (!ok) add(c.idx, "error", "label", `This ${c.tag} has no label. Add a <label for="${c.at.id || "id"}"> or an aria-label`);
  }
  for (const [id, idx] of anchors) if (!ids.has(id)) add(idx, "warning", "anchor-missing", `This link goes to #${id}, but nothing on the page has that id`);
  for (const t of tables) if (!t.th) add(t.idx, "info", "table-th", "This table has no header cells. Use <th> so each value is read with its column");
  if (html != null || head) {
    if (title == null) add(Math.max(0, html ?? 0), "warning", "title", "The page has no <title>, which is what browser tabs and search results show");
    if (!viewport) add(html ?? 0, "warning", "viewport", "No viewport meta tag, so the page will not fit a phone. Add <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">");
    if (!desc) add(html ?? 0, "info", "description", "No meta description, which search engines show under the title");
    if (!charset) add(html ?? 0, "info", "charset", "No <meta charset=\"utf-8\">, so some characters may show wrongly");
    if (!h1 && headings.length) add(html ?? 0, "info", "no-h1", "The page has headings but no <h1>");
  }
  return out.sort((a, b) => a.line - b.line);
}

/** Classes and ids of style sheets that no other file mentions: [{ path, line, name, kind }]. Exported for tests. */
export function findUnusedCss(files) {
  const used = new Set(); const word = /[A-Za-z_][\w-]*/g;
  for (const [p, t] of Object.entries(files)) if (!/\.(css|scss|less)$/i.test(p) && /\.(html?|m?jsx?|tsx?|vue|svelte|php|md|py)$/i.test(p)) for (const m of t.matchAll(word)) used.add(m[0]);
  for (const [p, t] of Object.entries(files)) if (/\.html?$/i.test(p)) for (const m of t.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)) { void m; }
  const out = [];
  for (const [path, text] of Object.entries(files)) {
    if (!/\.(css|scss|less)$/i.test(path)) continue;
    const clean = text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " ")).replace(/("[^"\n]*"|'[^'\n]*')/g, (c) => " ".repeat(c.length));
    const starts = lineStarts(text); let depth = 0, prelude = "", pStart = 0; const seen = new Set();
    for (let i = 0; i < clean.length; i++) {
      const c = clean[i];
      if (c === "{") { const sel = prelude.trim(); if (sel && !sel.startsWith("@")) for (const m of prelude.matchAll(/([.#])(-?[A-Za-z_][\w-]*)/g)) { const key = m[1] + m[2]; if (!used.has(m[2]) && !seen.has(key) && !/^\d/.test(m[2]) && !/[\d.]$/.test(prelude.slice(0, m.index).slice(-1) + "") ) { seen.add(key); out.push({ path, line: lineAt(starts, pStart + m.index), name: key, kind: m[1] === "." ? "class" : "id" }); } } depth++; prelude = ""; pStart = i + 1; }
      else if (c === "}") { depth--; prelude = ""; pStart = i + 1; }
      else if (c === ";" && depth >= 0) { if (prelude.trim().startsWith("@")) { prelude = ""; pStart = i + 1; } else prelude += c; }
      else prelude += c;
    }
  }
  return out;
}

const MIME = { svg: "image/svg+xml", txt: "text/plain", json: "application/json", html: "text/html", htm: "text/html", css: "text/css", js: "text/javascript", xml: "application/xml", ico: "image/x-icon", woff2: "font/woff2", woff: "font/woff", ttf: "font/ttf" };
const isLocal = (r) => r && !/^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(r.trim());
const b64 = (s) => btoa(unescape(encodeURIComponent(s)));

/** A page with its style sheets, scripts and images inlined: { html, inlined, warnings }. */
export function bundleHtml(A, entry) {
  const files = A.currentFiles(), warnings = [], seen = new Set(); let inlined = 0;
  const dataUrl = (from, ref) => {
    const p = A.resolveRef(from, ref);
    const asset = A.assetDataUrl?.(p); if (asset) { inlined++; return asset; }
    if (files[p] != null) { inlined++; return `data:${MIME[p.split(".").pop().toLowerCase()] || "text/plain"};base64,${b64(files[p])}`; }
    warnings.push(`${ref} (used by ${from}) is not in the project`); return null;
  };
  const cssUrls = (css, from, depth = 0) => css
    .replace(/@import\s+(?:url\()?["']?([^"')\s;]+)["']?\)?[^;]*;/g, (all, ref) => { if (!isLocal(ref) || depth > 5) return all; const p = A.resolveRef(from, ref); if (files[p] == null) { warnings.push(`${ref} (imported by ${from}) is not in the project`); return all; } inlined++; return cssUrls(files[p], p, depth + 1); })
    .replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/g, (all, q, ref) => { if (!isLocal(ref)) return all; const d = dataUrl(from, ref); return d ? `url("${d}")` : all; });
  const doc = new DOMParser().parseFromString(A.textOf(entry) || "", "text/html");
  for (const l of [...doc.querySelectorAll('link[rel~="stylesheet"][href]')]) {
    const ref = l.getAttribute("href"); if (!isLocal(ref)) continue; const p = A.resolveRef(entry, ref);
    if (files[p] == null) { warnings.push(`${ref} is not in the project`); continue; }
    const st = doc.createElement("style"); st.textContent = cssUrls(files[p], p); l.replaceWith(st); inlined++;
  }
  for (const st of doc.querySelectorAll("style")) if (/url\(/.test(st.textContent)) st.textContent = cssUrls(st.textContent, entry);
  for (const el of doc.querySelectorAll("[style*='url(']")) el.setAttribute("style", cssUrls(el.getAttribute("style"), entry));
  for (const s of [...doc.querySelectorAll("script[src]")]) {
    const ref = s.getAttribute("src"); if (!isLocal(ref)) continue; const p = A.resolveRef(entry, ref);
    if (files[p] == null) { warnings.push(`${ref} is not in the project`); continue; }
    if (s.type === "module" && /^\s*(import|export)\b/m.test(files[p])) { warnings.push(`${ref} is a module that imports other files, so it was left as a link`); continue; }
    s.removeAttribute("src"); s.textContent = files[p].replace(/<\/script/gi, "<\\/script"); inlined++;
  }
  for (const [sel, attr] of [["img[src]", "src"], ["source[src]", "src"], ["audio[src]", "src"], ["video[src]", "src"], ["video[poster]", "poster"], ['link[rel~="icon"][href]', "href"], ["input[type=image][src]", "src"], ["embed[src]", "src"]]) {
    for (const el of doc.querySelectorAll(sel)) { const ref = el.getAttribute(attr); if (!isLocal(ref)) continue; const d = dataUrl(entry, ref); if (d) el.setAttribute(attr, d); }
  }
  for (const el of doc.querySelectorAll("[srcset]")) { el.setAttribute("srcset", el.getAttribute("srcset").split(",").map((part) => { const [ref, ...rest] = part.trim().split(/\s+/); if (!isLocal(ref)) return part.trim(); const d = dataUrl(entry, ref); return [d || ref, ...rest].join(" "); }).join(", ")); }
  void seen;
  return { html: "<!DOCTYPE html>\n" + doc.documentElement.outerHTML + "\n", inlined, warnings: [...new Set(warnings)] };
}

export function createWebTools(A) {
  const { h, toast } = A;
  const M = () => A.monaco;
  const sevOrder = { error: 0, warning: 1, info: 2 }, mark = { error: 8, warning: 4, info: 2 };
  function pagesToCheck() { const cur = A.currentPath(); return cur && /\.html?$/i.test(cur) ? [cur] : Object.keys(A.currentFiles()).filter((p) => /\.html?$/i.test(p)); }
  function showCheck() {
    const pages = pagesToCheck(); if (!pages.length) return toast("This project has no HTML page to check", "info");
    const all = pages.flatMap((p) => checkHtml(A.textOf(p)).map((x) => ({ ...x, path: p })));
    for (const p of Object.keys(A.currentFiles())) { const m = A.models.get(p); if (m) M().editor.setModelMarkers(m, "dexna-html", []); }
    for (const p of pages) { const m = A.models.get(p); if (m) M().editor.setModelMarkers(m, "dexna-html", all.filter((x) => x.path === p).map((x) => ({ startLineNumber: x.line, endLineNumber: x.line, startColumn: 1, endColumn: m.getLineMaxColumn(Math.min(x.line, m.getLineCount())), message: x.message, severity: mark[x.severity], source: `html/${x.rule}` }))); }
    const by = { error: all.filter((x) => x.severity === "error"), warning: all.filter((x) => x.severity === "warning"), info: all.filter((x) => x.severity === "info") };
    A.openModal(h("div", { class: "modal hc-modal" }, h("div", { class: "modal-head" }, "HTML check", h("span", { class: "muted small" }, `  ${pages.length === 1 ? pages[0] : pages.length + " pages"}: ${by.error.length} errors, ${by.warning.length} warnings, ${by.info.length} notes`)),
      h("div", { class: "modal-body hc-body" }, all.length ? [...all].sort((a, b) => sevOrder[a.severity] - sevOrder[b.severity] || a.path.localeCompare(b.path) || a.line - b.line).map((x) => h("button", { class: "hc-item", onclick: () => { A.closeModal(); A.openFile(x.path, { line: x.line }); } }, h("span", { class: "hc-sev " + x.severity }, x.severity), h("span", { class: "hc-msg" }, x.message), h("span", { class: "muted small hc-where" }, `${x.path}:${x.line}`))) : [h("div", { class: "muted pad" }, "No accessibility or SEO problems found.")],
        h("p", { class: "muted small" }, "These are marked in the editor too (the Problems list). It checks the common things: image text, form labels, link and button text, headings, ids, the page title and language, and the viewport. It does not replace testing with a screen reader.")),
      h("div", { class: "modal-foot" }, h("button", { class: "btn primary", onclick: () => A.closeModal() }, "Close"))));
  }
  function exportSingle() {
    const cur = A.currentPath(), pages = Object.keys(A.currentFiles()).filter((p) => /\.html?$/i.test(p));
    const entry = cur && /\.html?$/i.test(cur) ? cur : pages.find((p) => /(^|\/)index\.html?$/i.test(p)) || pages[0];
    if (!entry) return toast("This project has no HTML page to export", "info");
    const r = bundleHtml(A, entry), name = entry.split("/").pop().replace(/\.html?$/i, "") + "-standalone.html";
    A.downloadBlob(new Blob([r.html], { type: "text/html" }), name);
    const kb = Math.round(r.html.length / 1024);
    if (!r.warnings.length) return toast(`Saved ${name} (${kb.toLocaleString()} KB), with ${r.inlined} file${r.inlined === 1 ? "" : "s"} inside it. It works on its own, anywhere.`, "ok", 6000);
    A.openModal(h("div", { class: "modal" }, h("div", { class: "modal-head" }, `Saved ${name}`),
      h("div", { class: "modal-body" }, h("p", {}, `${kb.toLocaleString()} KB, with ${r.inlined} file${r.inlined === 1 ? "" : "s"} inside it. Some things could not be put inside:`), h("ul", {}, ...r.warnings.map((w) => h("li", {}, w)))),
      h("div", { class: "modal-foot" }, h("button", { class: "btn primary", onclick: () => A.closeModal() }, "Close"))));
  }
  function showUnusedCss() {
    const list = findUnusedCss(A.currentFiles());
    A.openModal(h("div", { class: "modal hc-modal" }, h("div", { class: "modal-head" }, "Unused CSS", h("span", { class: "muted small" }, `  ${list.length} class${list.length === 1 ? "" : "es and ids"} no other file mentions`)),
      h("div", { class: "modal-body hc-body" }, list.length ? list.map((x) => h("button", { class: "hc-item", onclick: () => { A.closeModal(); A.openFile(x.path, { line: x.line }); } }, h("span", { class: "hc-sev info" }, x.kind), h("span", { class: "hc-msg ch-fn" }, x.name), h("span", { class: "muted small hc-where" }, `${x.path}:${x.line}`))) : [h("div", { class: "muted pad" }, "Every class and id in your style sheets is used somewhere.")],
        h("p", { class: "muted small" }, "A name counts as used if it appears anywhere in a page or script. Names built from pieces of text in code cannot be seen, so check before deleting.")),
      h("div", { class: "modal-foot" }, h("button", { class: "btn primary", onclick: () => A.closeModal() }, "Close"))));
  }
  const commands = [
    { id: "check-html", label: "Check HTML for Accessibility and SEO Problems", cat: "Web", run: showCheck },
    { id: "export-single-html", label: "Export Web Page as a Single HTML File", cat: "Web", run: exportSingle },
    { id: "unused-css", label: "Find Unused CSS Classes and Ids", cat: "Web", run: showUnusedCss },
  ];
  return { commands };
}
