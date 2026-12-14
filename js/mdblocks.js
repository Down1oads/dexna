// Run code blocks in Markdown files: a "Run" button above each fenced block whose language Dexna
// can run. The block is saved as a file under snippets/ (named after the Markdown file and the
// block's line) and run like any other file, so it can be opened and edited afterwards.

/** Fenced code blocks: [{ line (1-based, the ``` line), fence, code }] */
export function findBlocks(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const m = /^(\s{0,3})(`{3,}|~{3,})\s*([\w#+.-]*)/.exec(lines[i]);
    if (!m) continue;
    const marker = m[2], indent = m[1].length, start = i;
    const body = [];
    let j = i + 1;
    for (; j < lines.length; j++) {
      const c = new RegExp(`^\\s{0,3}${marker[0] === "`" ? "`" : "~"}{${marker.length},}\\s*$`).exec(lines[j]);
      if (c) break;
      body.push(indent ? lines[j].replace(new RegExp(`^ {0,${indent}}`), "") : lines[j]);
    }
    out.push({ line: start + 1, fence: m[3].toLowerCase(), code: body.join("\n") + "\n", closed: j < lines.length });
    i = j;
  }
  return out;
}

export function snippetPath(mdPath, line, ext) {
  const base = mdPath.slice(mdPath.lastIndexOf("/") + 1).replace(/\.(md|markdown|mdx)$/i, "").replace(/[^\w.-]+/g, "-") || "notes";
  return `snippets/${base}-line${line}.${ext}`;
}

export function createMdBlocks(A, { extForFence, nameOf }) {
  let cmdRun = null, cmdOpen = null;
  const write = (model, line) => {
    const b = findBlocks(model.getLinesContent()).find((x) => x.line === line);
    if (!b) return null;
    const ext = extForFence(b.fence);
    if (!ext) return null;
    const path = snippetPath(A.currentPath() || "notes.md", b.line, ext);
    A.writeFiles({ [path]: b.code });
    return path;
  };
  function onEditorReady() {
    const e = A.editor, m = A.monaco;
    cmdRun = e.addCommand(0, (_, model, line) => { const p = write(model, line); if (p) setTimeout(() => A.runFile(p), 50); });
    cmdOpen = e.addCommand(0, (_, model, line) => { const p = write(model, line); if (p) A.openFile(p); });
    for (const lang of ["markdown", "mdx"]) {
      m.languages.registerCodeLensProvider(lang, {
        provideCodeLenses(model) {
          const lenses = [];
          if (model.getLineCount() > 20000) return { lenses, dispose() {} };
          for (const b of findBlocks(model.getLinesContent())) {
            const ext = b.closed && b.code.trim() && extForFence(b.fence);
            if (!ext) continue;
            const r = new m.Range(b.line, 1, b.line, 1);
            lenses.push({ range: r, command: { id: cmdRun, title: `Run ${nameOf(ext)}`, arguments: [model, b.line] } });
            lenses.push({ range: r, command: { id: cmdOpen, title: "Open as File", arguments: [model, b.line] } });
          }
          return { lenses, dispose() {} };
        },
      });
    }
  }
  async function runAtCursor() {
    const model = A.editor?.getModel(), pos = A.editor?.getPosition();
    if (!model || !/\.(md|markdown|mdx)$/i.test(A.currentPath() || "")) return A.toast("Open a Markdown file and put the cursor in a code block.", "info");
    const lines = model.getLinesContent();
    const b = findBlocks(lines).find((x) => pos.lineNumber >= x.line && pos.lineNumber <= x.line + x.code.split("\n").length);
    if (!b) return A.toast("The cursor is not in a code block.", "info");
    if (!extForFence(b.fence)) return A.toast(b.fence ? `Dexna can't run ${b.fence} blocks.` : "Add a language after the ``` (for example ```python) to run this block.", "info", 5000);
    const p = write(model, b.line);
    if (p) A.runFile(p);
  }
  const commands = [{ id: "md-run-block", label: "Markdown: Run Code Block at Cursor", cat: "Run", run: runAtCursor }];
  return { commands, onEditorReady };
}
