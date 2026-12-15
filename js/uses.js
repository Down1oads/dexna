/* "N uses" above top-level functions and classes: how often the name appears in the project's
 * other text, as a whole word. Click it to list the places. */

const W = "[A-Za-z_$][\\w$]*";
export const DEFINITIONS = {
  javascript: [new RegExp(`^(?:export\\s+)?(?:default\\s+)?(?:async\\s+)?function\\*?\\s+(${W})`), new RegExp(`^(?:export\\s+)?(?:default\\s+)?(?:abstract\\s+)?class\\s+(${W})`), new RegExp(`^(?:export\\s+)?(?:const|let|var)\\s+(${W})\\s*=\\s*(?:async\\s+)?(?:function\\b|\\([^)]*\\)\\s*=>|${W}\\s*=>)`)],
  python: [/^(?:async\s+)?def\s+([A-Za-z_]\w*)/, /^class\s+([A-Za-z_]\w*)/],
  lua: [/^(?:local\s+)?function\s+(?:[\w.]+[.:])?([A-Za-z_]\w*)/, /^(?:local\s+)?([A-Za-z_]\w*)\s*=\s*function\b/],
  go: [/^func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)/, /^type\s+([A-Za-z_]\w*)\s+(?:struct|interface)\b/],
  rust: [/^(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?(?:const\s+)?(?:unsafe\s+)?fn\s+([A-Za-z_]\w*)/, /^(?:pub(?:\([^)]*\))?\s+)?(?:struct|enum|trait)\s+([A-Za-z_]\w*)/],
  ruby: [/^\s{0,2}def\s+(?:self\.)?([A-Za-z_]\w*[?!]?)/, /^(?:class|module)\s+([A-Z]\w*)/],
  php: [/^\s*(?:(?:public|private|protected|static|final|abstract)\s+)*function\s+([A-Za-z_]\w*)/, /^(?:final\s+|abstract\s+)?(?:class|interface|trait)\s+([A-Za-z_]\w*)/],
  kotlin: [/^(?:(?:private|public|internal|suspend|inline)\s+)*fun\s+(?:<[^>]*>\s*)?(?:[\w.]+\.)?([A-Za-z_]\w*)/, /^(?:(?:data|sealed|open|abstract|private|public|internal)\s+)*(?:class|object|interface)\s+([A-Za-z_]\w*)/],
  swift: [/^(?:(?:public|private|internal|static|final)\s+)*func\s+([A-Za-z_]\w*)/, /^(?:(?:public|private|internal|final)\s+)*(?:class|struct|enum|protocol)\s+([A-Za-z_]\w*)/],
  dart: [/^(?:abstract\s+)?class\s+([A-Za-z_]\w*)/],
  elixir: [/^\s{0,2}defp?\s+([a-z_]\w*[?!]?)/, /^defmodule\s+([\w.]+)/],
  shell: [/^(?:function\s+)?([A-Za-z_][\w-]*)\s*\(\s*\)\s*\{?/, /^function\s+([A-Za-z_][\w-]*)/],
  r: [/^([A-Za-z_.][\w.]*)\s*<-\s*function\b/],
  julia: [/^function\s+([A-Za-z_]\w*!?)/, /^(?:mutable\s+)?struct\s+([A-Za-z_]\w*)/],
};
DEFINITIONS.typescript = [...DEFINITIONS.javascript, /^(?:export\s+)?(?:interface|type|enum)\s+([A-Za-z_$][\w$]*)/];
DEFINITIONS.javascriptreact = DEFINITIONS.javascript;
DEFINITIONS.typescriptreact = DEFINITIONS.typescript;

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Top-level definitions in a text for a language: [{ name, line }] with 1-based lines. */
export function definitionsIn(text, lang) {
  const rules = DEFINITIONS[lang];
  if (!rules) return [];
  const out = [], seen = new Set();
  String(text).split("\n").forEach((l, i) => {
    for (const re of rules) {
      const m = l.match(re);
      if (m && m[1] && !seen.has(m[1] + ":" + i) && m[1].length > 1) { out.push({ name: m[1], line: i + 1 }); seen.add(m[1] + ":" + i); break; }
    }
  });
  return out;
}

/** Whole-word places where `name` appears: [{ line, col, text }]. Text in a line comment after
 * the name still counts; this is a quick word count, not a parser. */
export function occurrences(text, name) {
  const re = new RegExp(`(?<![\\w$])${esc(name)}(?![\\w$])`, "g"), out = [];
  if (!text || !text.includes(name)) return out;
  const lines = text.split("\n");
  lines.forEach((l, i) => { if (!l.includes(name)) return; re.lastIndex = 0; let m; while ((m = re.exec(l))) out.push({ line: i + 1, col: m.index + 1, text: l }); });
  return out;
}

/** Count uses of each name across files, leaving out the definition line itself. */
export function countUses(files, defs, defPath) {
  const counts = new Map(defs.map((d) => [d.name, 0]));
  for (const [p, text] of Object.entries(files)) {
    if (typeof text !== "string" || text.length > 1_000_000) continue;
    for (const d of defs) {
      for (const o of occurrences(text, d.name)) if (!(p === defPath && o.line === d.line)) counts.set(d.name, counts.get(d.name) + 1);
    }
  }
  return counts;
}

const TEXTISH = /\.(m?[jt]sx?|cjs|py|pyw|lua|go|rs|rb|php|kt|kts|swift|dart|ex|exs|sh|bash|zsh|r|jl|html?|vue|svelte|astro|json|ya?ml|toml|md|txt|css|scss)$/i;

export function createUses(A) {
  const { toast } = A;
  let lensCmd = null, emitter = null;
  const enabled = () => A.settings.usesLens !== false;
  const projectText = () => Object.fromEntries(Object.entries(A.currentFiles()).filter(([p, t]) => typeof t === "string" && TEXTISH.test(p)));

  function list(name, defPath, defLine) {
    const hits = [];
    for (const [p, text] of Object.entries(projectText())) for (const o of occurrences(text, name)) if (!(p === defPath && o.line === defLine)) hits.push({ path: p, ...o });
    if (!hits.length) return toast(`${name} is not used anywhere else in this project.`, "info");
    A.quickPick({
      placeholder: `${hits.length} use${hits.length === 1 ? "" : "s"} of ${name}`,
      source: (q) => hits.filter((x) => `${x.path} ${x.text}`.toLowerCase().includes(q.toLowerCase())).map((x) => ({
        iconHtml: A.fileIconSvg(x.path), label: x.text.trim().slice(0, 120) || name, desc: `${x.path}:${x.line}`,
        run: () => A.openFile(x.path, { line: x.line }),
      })),
    });
  }

  function onEditorReady() {
    const m = A.monaco, e = A.editor;
    lensCmd = e.addCommand(0, (_, name, path, line) => list(name, path, line));
    emitter = new m.Emitter();
    const langs = Object.keys(DEFINITIONS);
    for (const lang of langs) {
      m.languages.registerCodeLensProvider(lang, {
        onDidChange: emitter.event,
        provideCodeLenses(model) {
          if (!enabled() || model.getLineCount() > 20000) return { lenses: [], dispose() {} };
          const path = A.pathOfModel?.(model);
          if (!path) return { lenses: [], dispose() {} };
          const defs = definitionsIn(model.getValue(), model.getLanguageId());
          if (!defs.length) return { lenses: [], dispose() {} };
          const files = projectText();
          files[path] = model.getValue();
          const counts = countUses(files, defs, path);
          return {
            lenses: defs.map((d) => {
              const n = counts.get(d.name) || 0;
              return { range: new m.Range(d.line, 1, d.line, 1), command: { id: lensCmd, title: n ? `${n} use${n === 1 ? "" : "s"}` : "no uses", tooltip: `Where ${d.name} appears in this project`, arguments: [d.name, path, d.line] } };
            }),
            dispose() {},
          };
        },
      });
    }
    // other files change the counts: ask Monaco to ask again when a different file is opened
    e.onDidChangeModel(() => emitter.fire());
  }

  return {
    onEditorReady, refresh: () => emitter?.fire(),
    commands: [
      { id: "uses-toggle", label: "Toggle Use Counts above Functions", cat: "View", run: () => { A.setSetting("usesLens", !enabled()); emitter?.fire(); toast(enabled() ? "Use counts on" : "Use counts off", "info"); } },
    ],
  };
}
