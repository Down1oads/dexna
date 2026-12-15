/* Find API keys, tokens, private keys and passwords in the project before they get shared:
 * a project scan, warnings in the editor, and a check before pushing, publishing or sharing. */

export const SECRET_RULES = [
  { kind: "Private key", re: /-----BEGIN (?:(?:RSA|EC|DSA|OPENSSH|PGP|ENCRYPTED) )?PRIVATE KEY(?: BLOCK)?-----/g },
  { kind: "AWS access key", re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { kind: "AWS secret key", re: /aws_?secret_?access_?key["']?\s*[=:]\s*["']?([A-Za-z0-9/+=]{40})(?![A-Za-z0-9/+=])/gi, group: 1 },
  { kind: "GitHub token", re: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})\b/g },
  { kind: "Anthropic API key", re: /\bsk-ant-[A-Za-z0-9_-]{20,}/g },
  { kind: "OpenAI API key", re: /\bsk-(?!ant-)(?:proj-|svcacct-)?[A-Za-z0-9_-]{32,}/g },
  { kind: "Stripe secret key", re: /\b[rs]k_live_[0-9A-Za-z]{20,}\b/g },
  { kind: "Slack token", re: /\bxox[abposr]-[A-Za-z0-9-]{10,}/g },
  { kind: "Slack webhook", re: /https:\/\/hooks\.slack\.com\/services\/T[A-Za-z0-9_]+\/B[A-Za-z0-9_]+\/[A-Za-z0-9_]+/g },
  { kind: "Discord webhook", re: /https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_-]{20,}/g },
  { kind: "Google API key", re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { kind: "npm token", re: /\bnpm_[A-Za-z0-9]{36}\b/g },
  { kind: "SendGrid key", re: /\bSG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}\b/g },
  { kind: "JSON Web Token", re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g },
  { kind: "Password in a URL", re: /\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@'"`]+:([^\s@'"`/]{3,})@[^\s'"`]+/gi, group: 1, loose: true },
  { kind: "Hard-coded secret", re: /\b[A-Za-z0-9_]*(?:password|passwd|pwd|secret|api_?key|apikey|access_?token|auth_?token|client_?secret|private_?key)[A-Za-z0-9_]*["']?\s*[:=]\s*["'`]([^"'`\s]{8,})["'`]/gi, group: 1, loose: true },
  { kind: "Secret in an env file", re: /^\s*(?:export\s+)?[A-Z0-9_]*(?:PASSWORD|PASSWD|SECRET|TOKEN|API_KEY|APIKEY|PRIVATE_KEY|ACCESS_KEY)[A-Z0-9_]*\s*=\s*["']?([^\s"'#]{8,})/gm, group: 1, loose: true, envOnly: true },
];

const PLACEHOLDER = /^(?:x+|\*+|\.+|-+|0+|changeme|change_me|change-me|password\d*|secret|pass|passwd|admin|root|test|dummy|sample|example|placeholder|redacted|todo|null|none|undefined|true|false)$|^(?:your|my|insert|enter|replace|example|sample|dummy|test|fake|placeholder)[_-]|[<>{}$%]|^process\.env|^os\.environ|^env\(|\.\.\.|^\w+\(|^[A-Z_]+$/i;
const IGNORE = /secret-scan:\s*ignore/i;
const SKIP_FILE = /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|poetry\.lock|Cargo\.lock|composer\.lock)$|\.min\.(js|css)$|\.(svg|map)$/i;

/** Is this value plausibly a real secret (not a placeholder or a variable reference)? */
export function looksReal(v) {
  if (!v || PLACEHOLDER.test(v)) return false;
  if (/^(.)\1+$/.test(v)) return false;
  if (/^\d+$/.test(v) && v.length < 12) return false;
  return new Set(v).size >= 4;
}
const isEnvFile = (path) => /(^|\/)\.env(\.[\w-]+)?$|\.env$/i.test(path || "") && !/\.(example|sample|template|dist)$/i.test(path || "");

/** Find secrets in one text. Each hit is { line, col, end, kind, value } with 1-based line and columns. */
export function scanText(text, path = "") {
  const out = [];
  if (!text || SKIP_FILE.test(path) || /(^|\/)\.env\.(example|sample|template|dist)$/i.test(path)) return out;
  const lines = text.split("\n");
  const starts = [0];
  for (const l of lines) starts.push(starts[starts.length - 1] + l.length + 1);
  const lineAt = (i) => { let lo = 0, hi = lines.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= i) lo = mid; else hi = mid - 1; } return lo; };
  const taken = [];
  for (const rule of SECRET_RULES) {
    if (rule.envOnly && !isEnvFile(path)) continue;
    rule.re.lastIndex = 0;
    let m;
    while ((m = rule.re.exec(text))) {
      if (m[0] === "") { rule.re.lastIndex++; continue; }
      const value = rule.group ? m[rule.group] : m[0];
      const at = rule.group ? m.index + m[0].lastIndexOf(value) : m.index;
      if (rule.loose && !looksReal(value)) continue;
      if (taken.some(([a, b]) => at < b && at + value.length > a)) continue;
      const ln = lineAt(at);
      if (IGNORE.test(lines[ln])) continue;
      taken.push([at, at + value.length]);
      out.push({ line: ln + 1, col: at - starts[ln] + 1, end: at - starts[ln] + 1 + Math.min(value.length, lines[ln].length - (at - starts[ln])), kind: rule.kind, value });
    }
  }
  return out.sort((a, b) => a.line - b.line || a.col - b.col);
}

/** Show a secret without giving it away. */
export const maskSecret = (v) => (v.length <= 8 ? "•".repeat(v.length) : v.slice(0, 4) + "•".repeat(Math.min(12, v.length - 6)) + v.slice(-2));

/** Scan a map of path to text. */
export function scanFiles(files) {
  const out = [];
  for (const [path, text] of Object.entries(files)) {
    if (typeof text !== "string" || text.length > 2_000_000) continue;
    for (const hit of scanText(text, path)) out.push({ path, ...hit });
  }
  return out;
}

export function createSecrets(A) {
  const { h, toast } = A;
  const OWNER = "dexna-secrets";
  const enabled = () => A.settings.secretWarnings !== false;

  const advice = (kind) => `This looks like a ${kind.toLowerCase()}. Anyone who sees this file can use it. Move it to an environment variable or a file you do not share, and if it was ever pushed, revoke it. Add "secret-scan: ignore" to the line if it is not a real secret.`;
  function markModel(model) {
    if (!model || model.isDisposed?.()) return;
    const p = A.pathOfModel?.(model) || ""; // the path decides the env-file rules
    const hits = enabled() ? scanText(model.getValue(), p) : [];
    A.monaco.editor.setModelMarkers(model, OWNER, hits.map((x) => ({
      severity: A.monaco.MarkerSeverity.Warning, startLineNumber: x.line, startColumn: x.col, endLineNumber: x.line, endColumn: x.end,
      message: advice(x.kind), source: "Secrets",
    })));
  }
  const refresh = A.debounce(() => markModel(A.editor?.getModel()), 400);

  function pickResults(hits, title) {
    A.quickPick({
      placeholder: title || `${hits.length} possible secret${hits.length === 1 ? "" : "s"}: pick one to go to it`,
      source: (q) => hits.filter((x) => `${x.path} ${x.kind}`.toLowerCase().includes(q.toLowerCase())).map((x) => ({
        iconHtml: A.fileIconSvg(x.path), label: `${x.kind}: ${maskSecret(x.value)}`, desc: `${x.path}:${x.line}`,
        run: () => A.openFile(x.path, { line: x.line }),
      })),
    });
  }
  function scanProject() {
    const hits = scanFiles(A.currentFiles());
    if (!hits.length) return toast("No secrets found in this project's files.", "ok");
    pickResults(hits);
  }
  /** Before something shares the project: warn about secrets and let the person stop. */
  function confirmShare(what, files = A.currentFiles()) {
    const hits = scanFiles(files);
    if (!hits.length) return Promise.resolve(true);
    return new Promise((resolve) => {
      let done = false;
      const finish = (v) => { if (done) return; done = true; A.closeModal(); resolve(v === true); if (v === "review") pickResults(hits); };
      const files = [...new Set(hits.map((x) => x.path))];
      const go = h("button", { class: "btn", style: { color: "var(--stop)" }, onclick: () => finish(true) }, `${what} anyway`);
      const review = h("button", { class: "btn primary", onclick: () => finish("review") }, "Review them");
      A.openModal(h("div", { class: "modal sec-modal" },
        h("div", { class: "modal-head" }, `Possible secret${hits.length === 1 ? "" : "s"} in your files`),
        h("div", { class: "modal-body" },
          h("p", {}, `Found ${hits.length} thing${hits.length === 1 ? "" : "s"} that look${hits.length === 1 ? "s" : ""} like ${hits.length === 1 ? "a key or password" : "keys or passwords"} in ${files.length} file${files.length === 1 ? "" : "s"}. If you go on, other people will be able to see ${hits.length === 1 ? "it" : "them"}.`),
          h("div", { class: "sec-list" }, hits.slice(0, 8).map((x) => h("div", { class: "sec-hit" },
            h("span", { class: "fi", html: A.fileIconSvg(x.path) }), h("span", { class: "sec-path" }, `${x.path}:${x.line}`),
            h("span", { class: "sec-kind" }, x.kind), h("code", {}, maskSecret(x.value)))),
            hits.length > 8 ? h("div", { class: "muted small" }, `and ${hits.length - 8} more`) : null)),
        h("div", { class: "modal-foot" }, h("button", { class: "btn", onclick: () => finish(false) }, "Cancel"), go, review)), () => finish(false));
      review.focus();
    });
  }
  function onEditorReady() {
    const e = A.editor;
    e.onDidChangeModel(() => refresh());
    e.onDidChangeModelContent(() => refresh());
    refresh();
  }
  return {
    confirmShare, onEditorReady, refresh: () => markModel(A.editor?.getModel()),
    commands: [
      { id: "sec-scan", label: "Scan Project for Secrets", cat: "Tools", run: scanProject },
      { id: "sec-toggle", label: "Toggle Secret Warnings in the Editor", cat: "Preferences", run: () => { A.setSetting("secretWarnings", !enabled()); markModel(A.editor?.getModel()); toast(enabled() ? "Secret warnings on" : "Secret warnings off", "info"); } },
    ],
  };
}
