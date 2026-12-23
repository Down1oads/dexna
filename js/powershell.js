// PowerShell on your device: a parser and interpreter for the part of the language scripts use every day.
// Variables, strings with interpolation, arrays, hashtables, [PSCustomObject], pipelines, functions, param blocks,
// if/switch/loops, try/catch/finally, the comparison and string operators, and the common cmdlets (Write-Host,
// ForEach-Object, Where-Object, Select-Object, Sort-Object, Group-Object, Measure-Object, Format-Table, ConvertTo-Json,
// Get-Content and friends over your project's files). It runs through `runPowerShell({ files, entry, io })`.

class PSThrow { constructor(value, line) { this.value = value; this.line = line; } }
class BreakEx {} class ContinueEx {}
class ReturnEx { constructor(v) { this.v = v; } }
class ExitEx { constructor(code) { this.code = code; } }
class PSHash { constructor() { this.m = new Map(); } set(k, v) { this.m.set(String(k).toLowerCase(), [k, v]); } get(k) { return this.m.get(String(k).toLowerCase())?.[1]; } has(k) { return this.m.has(String(k).toLowerCase()); } delete(k) { return this.m.delete(String(k).toLowerCase()); } keys() { return [...this.m.values()].map((x) => x[0]); } values() { return [...this.m.values()].map((x) => x[1]); } get size() { return this.m.size; } }
class PSObj extends PSHash {}
class ScriptBlock { constructor(body, scope, text) { this.body = body; this.scope = scope; this.text = text; } }
const err = (msg) => new PSThrow(msg);
const isNum = (v) => typeof v === "number";
const lc = (s) => String(s).toLowerCase();

/* ------------------------------------------------------------------ */
/* Parser                                                              */
/* ------------------------------------------------------------------ */
const KEYWORDS = new Set(["if", "elseif", "else", "while", "do", "for", "foreach", "switch", "function", "filter", "try", "catch", "finally", "return", "break", "continue", "throw", "param", "exit", "until"]);
const BIN_LEVELS = [
  ["-or", "-xor"], ["-and"], ["-band", "-bor", "-bxor", "-shl", "-shr"],
  ["-eq", "-ne", "-gt", "-ge", "-lt", "-le", "-like", "-notlike", "-match", "-notmatch", "-contains", "-notcontains", "-in", "-notin", "-is", "-isnot", "-as", "-replace", "-split", "-join", "-ceq", "-cne", "-clike", "-cmatch", "-ieq", "-ine", "-creplace", "-isplit"],
  ["+", "-"], ["*", "/", "%"], ["-f"], [".."],
];

class Parser {
  constructor(src) { this.s = src; this.i = 0; this.paren = 0; this.noComma = 0; }
  line(i = this.i) { let n = 1; for (let k = 0; k < i && k < this.s.length; k++) if (this.s[k] === "\n") n++; return n; }
  fail(msg) { throw new PSThrow(`${msg} (line ${this.line()})`, this.line()); }
  peek(n = 0) { return this.s[this.i + n]; }
  starts(t) { return this.s.startsWith(t, this.i); }
  startsCI(t) { return this.s.substr(this.i, t.length).toLowerCase() === t; }
  /** Skips spaces and comments; newlines too when `nl` (inside brackets, or between statements). */
  skip(nl = this.paren > 0) {
    for (;;) {
      const c = this.s[this.i];
      if (c === " " || c === "\t" || c === "\r") this.i++;
      else if (c === "`" && (this.s[this.i + 1] === "\n" || (this.s[this.i + 1] === "\r" && this.s[this.i + 2] === "\n"))) this.i += this.s[this.i + 1] === "\n" ? 2 : 3;
      else if (c === "\n" && nl) this.i++;
      else if (c === "#") { while (this.i < this.s.length && this.s[this.i] !== "\n") this.i++; }
      else if (c === "<" && this.s[this.i + 1] === "#") { const e = this.s.indexOf("#>", this.i + 2); this.i = e < 0 ? this.s.length : e + 2; }
      else break;
    }
  }
  end() { this.skip(false); return this.i >= this.s.length; }
  program() { const body = this.statements(null); if (this.i < this.s.length) this.fail(`Unexpected token '${this.peek()}'`); return body; }
  statements(close) {
    const out = [];
    for (;;) {
      this.skip(true); while (this.peek() === ";") { this.i++; this.skip(true); }
      if (this.i >= this.s.length) { if (close) this.fail(`Missing closing '${close}'`); break; }
      if (close && this.peek() === close) break;
      if (this.peek() === "}" || this.peek() === ")") this.fail(`Unexpected token '${this.peek()}'`);
      out.push(this.statement());
    }
    return out;
  }
  block() { this.skip(true); if (this.peek() !== "{") this.fail("Missing statement block"); this.i++; const sp = this.paren, sn = this.noComma; this.paren = 0; this.noComma = 0; const b = this.statements("}"); this.paren = sp; this.noComma = sn; this.i++; return b; }
  word() { const m = /^[A-Za-z_][\w-]*/.exec(this.s.slice(this.i, this.i + 40)); return m ? m[0] : ""; }
  kw(name) { return this.startsCI(name) && !/[\w-]/.test(this.s[this.i + name.length] || "") && !/^\s*=(?!=)/.test(this.s.slice(this.i + name.length, this.i + name.length + 3)) ? (this.i += name.length, true) : false; }
  /** An `else`, `catch` or `finally` may start on the next line. */
  ahead(name) { const save = this.i; this.skip(true); if (this.kw(name)) return true; this.i = save; return false; }
  condition() { this.skip(true); if (this.peek() !== "(") this.fail("Missing '(' after keyword"); this.i++; this.paren++; const e = this.pipelineExpr(); this.skip(true); if (this.peek() !== ")") this.fail("Missing ')'"); this.i++; this.paren--; return e; }
  statement() {
    const line = this.line(), save = this.i, w = lc(this.word());
    const mk = (n) => ({ ...n, line });
    if (KEYWORDS.has(w) && !/^\s*(\+|-)?=|^\s*\(\)/.test(this.s.slice(this.i + w.length, this.i + w.length + 4)) && !(w === "param" && false)) {
      if (w === "if") { this.i += 2; const arms = [{ cond: this.condition(), body: this.block() }]; let other = null; for (;;) { if (this.ahead("elseif")) arms.push({ cond: this.condition(), body: this.block() }); else if (this.ahead("else")) { other = this.block(); break; } else break; } return mk({ t: "if", arms, other }); }
      if (w === "while") { this.i += 5; const cond = this.condition(); return mk({ t: "while", cond, body: this.block() }); }
      if (w === "do") { this.i += 2; const body = this.block(); this.skip(true); const until = this.kw("until"); if (!until && !this.kw("while")) this.fail("Missing while or until"); return mk({ t: "do", until, body, cond: this.condition() }); }
      if (w === "for") { this.i += 3; this.skip(true); this.i++; this.paren++; const part = (end) => { this.skip(true); if (this.peek() === end) return null; const e = this.pipelineExpr(); this.skip(true); return e; }; const init = part(";"); if (this.peek() === ";") this.i++; const cond = part(";"); if (this.peek() === ";") this.i++; const step = part(")"); if (this.peek() !== ")") this.fail("Missing ')'"); this.i++; this.paren--; return mk({ t: "for", init, cond, step, body: this.block() }); }
      if (w === "foreach" && /^foreach\s*\(/i.test(this.s.slice(this.i, this.i + 20))) { this.i += 7; this.skip(true); this.i++; this.paren++; this.skip(true); if (this.peek() !== "$") this.fail("Missing variable in foreach"); const v = this.varName(); this.skip(true); if (!this.kw("in")) this.fail("Missing 'in' in foreach"); const list = this.pipelineExpr(); this.skip(true); if (this.peek() !== ")") this.fail("Missing ')'"); this.i++; this.paren--; return mk({ t: "foreach", v, list, body: this.block() }); }
      if (w === "switch") return this.switchStmt(mk);
      if (w === "function" || w === "filter") { this.i += w.length; this.skip(false); const m = /^[\w:.-]+/.exec(this.s.slice(this.i)); if (!m) this.fail("Missing function name"); this.i += m[0].length; this.skip(true); let params = null; if (this.peek() === "(") params = this.paramList(); const body = this.block(); return mk({ t: "func", name: m[0], params, body }); }
      if (w === "try") { this.i += 3; const body = this.block(); const catches = []; let fin = null; for (;;) { if (this.ahead("catch")) { const types = []; this.skip(false); while (this.peek() === "[") { const e = this.s.indexOf("]", this.i); types.push(this.s.slice(this.i + 1, e)); this.i = e + 1; this.skip(false); if (this.peek() === ",") { this.i++; this.skip(false); } } catches.push({ types, body: this.block() }); } else if (this.ahead("finally")) { fin = this.block(); } else break; } return mk({ t: "try", body, catches, fin }); }
      if (w === "return" || w === "throw") { this.i += w.length; this.skip(false); const c = this.peek(); const e = c === undefined || c === "\n" || c === ";" || c === "}" || c === "\r" ? null : this.pipelineExpr(); return mk({ t: w, e }); }
      if (w === "break" || w === "continue") { this.i += w.length; return mk({ t: w }); }
      if (w === "exit") { this.i += 4; this.skip(false); const c = this.peek(); const e = c === undefined || c === "\n" || c === ";" || c === "}" ? null : this.pipelineExpr(); return mk({ t: "exit", e }); }
      if (w === "param") { this.i += 5; this.skip(true); const params = this.paramList(); return mk({ t: "param", params }); }
    }
    this.i = save;
    const e = this.pipelineExpr();
    const end = this.peek();
    this.skip(false);
    const c = this.peek();
    if (c !== undefined && c !== "\n" && c !== ";" && c !== "}" && c !== ")" && c !== "\r") this.fail(`Unexpected token '${this.s.slice(this.i).split(/\s/)[0]}' in expression or statement`);
    void end;
    return mk({ t: "expr", e });
  }
  switchStmt(mk) {
    this.i += 6; this.skip(false); let regex = false, wild = false, casesens = false;
    while (this.peek() === "-") { const m = /^-(\w+)/.exec(this.s.slice(this.i)); const o = lc(m[1]); if (o === "regex") regex = true; else if (o === "wildcard") wild = true; else if (o === "casesensitive") casesens = true; this.i += m[0].length; this.skip(false); }
    const subject = this.condition(); this.skip(true); if (this.peek() !== "{") this.fail("Missing '{' in switch"); this.i++;
    const sp = this.paren; this.paren = 0; const cases = []; let dflt = null;
    for (;;) {
      this.skip(true); while (this.peek() === ";") { this.i++; this.skip(true); }
      if (this.peek() === "}") { this.i++; break; }
      if (this.i >= this.s.length) this.fail("Missing '}' in switch");
      if (this.startsCI("default") && /^default\s*\{/i.test(this.s.slice(this.i, this.i + 12))) { this.i += 7; dflt = this.block(); continue; }
      const test = this.primaryArg(); cases.push({ test, body: this.block() });
    }
    this.paren = sp;
    return mk({ t: "switch", subject, cases, dflt, regex, wild, casesens });
  }
  paramList() {
    this.skip(true); if (this.peek() !== "(") this.fail("Missing '(' in parameter list"); this.i++; this.paren++;
    const params = [];
    for (;;) {
      this.skip(true);
      if (this.peek() === ")") { this.i++; break; }
      let type = null, sw = false;
      while (this.peek() === "[") { const e = this.s.indexOf("]", this.i); const inner = this.s.slice(this.i + 1, e); if (/^switch$/i.test(inner)) sw = true; else if (!/^(Parameter|Alias|Validate|Allow)/i.test(inner)) type = inner; if (/^\w+\(/.test(inner)) { /* attribute with arguments */ let d = 0, k = this.i; for (; k < this.s.length; k++) { if (this.s[k] === "[") d++; else if (this.s[k] === "]" && --d === 0) break; } this.i = k + 1; } else this.i = e + 1; this.skip(true); }
      if (this.peek() !== "$") this.fail("Missing parameter name");
      const name = this.varName(); this.skip(true); let def = null;
      if (this.peek() === "=") { this.i++; this.skip(true); this.noComma++; def = this.expr(); this.noComma--; }
      params.push({ name, type, sw, def }); this.skip(true); if (this.peek() === ",") this.i++;
    }
    this.paren--; return params;
  }
  varName() {
    this.i++; // $
    if (this.peek() === "{") { const e = this.s.indexOf("}", this.i); const n = this.s.slice(this.i + 1, e); this.i = e + 1; return n; }
    const m = /^(\?|\$|\^|_|(?:\w+:)?\w+)/.exec(this.s.slice(this.i, this.i + 80));
    if (!m) this.fail("Variable reference is not valid");
    this.i += m[0].length; return m[0];
  }
  /** pipeline: element | element ..., with assignment */
  pipelineExpr() {
    const first = this.assignment();
    if (first.t === "assign") return first;
    const stages = [first];
    for (;;) {
      this.skip(this.paren > 0);
      if (this.peek() === "|" && this.peek(1) !== "|") { this.i++; this.skip(true); stages.push(this.element(false)); } else break;
    }
    return stages.length === 1 ? stages[0] : { t: "pipe", stages };
  }
  assignment() {
    const e = this.element(true);
    this.skip(false);
    const m = /^(\+|-|\*|\/|%)?=(?!=)/.exec(this.s.slice(this.i, this.i + 3));
    if (m && (e.t === "var" || e.t === "member" || e.t === "index")) { this.i += m[0].length; this.skip(true); const value = this.pipelineExpr(); return { t: "assign", target: e, op: m[1] || "=", value, line: this.line() }; }
    return e;
  }
  /** A command or an expression. */
  element(first) {
    this.skip(false);
    const c = this.peek();
    if (c === "&" || (c === "." && /^\.\s+[\w$"'(]/.test(this.s.slice(this.i, this.i + 3)))) { this.i++; this.skip(false); const target = this.primaryArg(); return { t: "call", target, args: this.cmdArgs(), line: this.line() }; }
    if (!first && (c === "%" || c === "?") && /\s/.test(this.peek(1) || " ")) return this.command();
    if (/[A-Za-z_\\.\/~]/.test(c || "") && !(first && this.exprWord())) return this.command();
    return this.expr();
  }
  /** Words at the start of an element that are expressions: true, false, null are variables so they begin with $; nothing here. */
  exprWord() { return false; }
  command() {
    const line = this.line(), m = /^[^\s;|(){}"'`,]+/.exec(this.s.slice(this.i));
    if (!m) this.fail("Unexpected token");
    let name = m[0]; this.i += name.length;
    return { t: "cmd", name, args: this.cmdArgs(), line };
  }
  cmdArgs() {
    const args = [];
    for (;;) {
      this.skip(false);
      const c = this.peek();
      if (c === undefined || c === "\n" || c === ";" || c === "|" || c === ")" || c === "}") break;
      if (c === ">" || (c === "2" && this.peek(1) === ">")) { // redirection
        const m = /^(\d?>>?(?:&\d)?)\s*(\$null|\S+)?/.exec(this.s.slice(this.i)); this.i += m[0].length; args.push({ redirect: m[1], to: m[2] }); continue;
      }
      if (c === "-" && /^-[A-Za-z]/.test(this.s.slice(this.i, this.i + 2))) {
        const m = /^-([A-Za-z][\w-]*)(:?)/.exec(this.s.slice(this.i)); this.i += m[0].length;
        if (m[2]) { this.skip(false); args.push({ param: m[1], value: this.argValue() }); } else args.push({ param: m[1] });
        continue;
      }
      args.push({ value: this.argValue() });
    }
    return args;
  }
  argValue() {
    const first = this.primaryArg();
    this.skip(false);
    if (this.peek() === ",") { const items = [first]; while (this.peek() === ",") { this.i++; this.skip(true); items.push(this.primaryArg()); this.skip(false); } return { t: "array", items }; }
    return first;
  }
  /** One argument: a bareword is a string; everything else is an expression. */
  primaryArg() {
    this.skip(false);
    const c = this.peek();
    if (c === "$" || c === "(" || c === '"' || c === "'" || c === "{" || c === "[" || c === "@" || /\d/.test(c || "") || (c === "-" && /[\d$(.]/.test(this.peek(1) || "") ) || c === "!") {
      const sn = this.noComma; this.noComma++; const e = this.postfix(this.unary()); this.noComma = sn;
      if (e.t === "num" && /^[\w.\\/:*?-]/.test(this.peek() || "") && !/[\s;|)}]/.test(this.peek() || " ")) return { t: "str", v: this.s.slice(this.i - String(e.src).length, this.i) + this.bare() };
      if (c === "$" && /^[A-Za-z_]/.test(this.peek() || "") ) { /* $a.b */ }
      return e;
    }
    return { t: "str", v: this.bare() };
  }
  bare() { const m = /^[^\s;|(){}"',]+/.exec(this.s.slice(this.i)); if (!m) this.fail(`Unexpected token '${this.peek()}'`); this.i += m[0].length; return m[0]; }

  /* ---- expressions ---- */
  expr() { return this.binary(0); }
  binary(level) {
    if (level >= BIN_LEVELS.length) return this.commaList();
    let left = this.binary(level + 1);
    for (;;) {
      this.skip(this.paren > 0);
      const op = this.matchOp(BIN_LEVELS[level]);
      if (!op) return left;
      this.skip(true);
      const right = this.binary(level + 1);
      left = { t: "bin", op, left, right, line: this.line() };
    }
  }
  matchOp(ops) {
    const rest = this.s.slice(this.i, this.i + 14).toLowerCase();
    for (const op of ops) {
      if (!rest.startsWith(op)) continue;
      const after = rest[op.length] || " ";
      if (op[0] === "-" && op.length > 1) { if (/[\w]/.test(after)) continue; this.i += op.length; return op; }
      if (op === "+" || op === "-" || op === "*" || op === "/" || op === "%") { if (after === "=" && !/^[=]=/.test(rest.slice(op.length))) continue; if (op === "-" && (after === "-" || /[A-Za-z]/.test(after))) continue; if (op === "+" && after === "+") continue; this.i += 1; return op; }
      if (op === "..") { this.i += 2; return op; }
    }
    return null;
  }
  commaList() {
    const first = this.unary();
    if (this.noComma) return this.postfix(first);
    const p = this.postfix(first);
    this.skip(this.paren > 0);
    if (this.peek() !== ",") return p;
    const items = [p];
    while (this.peek() === ",") { this.i++; this.skip(true); items.push(this.postfix(this.unary())); this.skip(this.paren > 0); }
    return { t: "array", items };
  }
  unary() {
    this.skip(this.paren > 0);
    const c = this.peek(), line = this.line();
    if (c === "!") { this.i++; return { t: "not", e: this.unary(), line }; }
    if (this.startsCI("-not") && !/\w/.test(this.s[this.i + 4] || "")) { this.i += 4; return { t: "not", e: this.unary(), line }; }
    if (this.startsCI("-join") && /\s/.test(this.s[this.i + 5] || "")) { this.i += 5; this.skip(false); return { t: "bin", op: "-join", left: this.postfix(this.unary()), right: { t: "str", v: "" }, line }; }
    if (this.startsCI("-bnot")) { this.i += 5; return { t: "bnot", e: this.unary(), line }; }
    if (c === "-" && this.peek(1) === "-") { this.i += 2; const e = this.postfix(this.primary()); return { t: "incr", target: e, d: -1, pre: true, line }; }
    if (c === "+" && this.peek(1) === "+") { this.i += 2; const e = this.postfix(this.primary()); return { t: "incr", target: e, d: 1, pre: true, line }; }
    if ((c === "-" || c === "+") && !/[A-Za-z]/.test(this.peek(1) || "")) { this.i++; const e = this.unary(); return { t: "neg", e, sign: c, line }; }
    if (c === "," ) { this.i++; return { t: "array", items: [this.unary()] }; }
    return this.primary();
  }
  postfix(e) {
    for (;;) {
      const c = this.peek();
      if (c === ".") {
        if (this.peek(1) === ".") return e;
        this.i++; this.skip(false);
        let name;
        if (this.peek() === "$") name = { t: "var", name: this.varName() };
        else if (this.peek() === '"' || this.peek() === "'") name = this.primary();
        else { const m = /^[A-Za-z_]\w*/.exec(this.s.slice(this.i)); if (!m) this.fail("Missing property name after reference operator"); this.i += m[0].length; name = { t: "str", v: m[0] }; }
        if (this.peek() === "(") { this.i++; this.paren++; const sn = this.noComma; this.noComma = 1; const args = this.argList(")"); this.noComma = sn; this.paren--; e = { t: "method", obj: e, name, args, line: this.line() }; }
        else e = { t: "member", obj: e, name, line: this.line() };
      } else if (c === ":" && this.peek(1) === ":") {
        this.i += 2; const m = /^[A-Za-z_]\w*/.exec(this.s.slice(this.i)); this.i += m[0].length;
        if (this.peek() === "(") { this.i++; this.paren++; const sn = this.noComma; this.noComma = 1; const args = this.argList(")"); this.noComma = sn; this.paren--; e = { t: "static", type: e.type, name: m[0], args, line: this.line() }; }
        else e = { t: "static", type: e.type, name: m[0], args: null, line: this.line() };
      } else if (c === "[" ) {
        this.i++; this.paren++; const sn = this.noComma; this.noComma = 0; this.skip(true); const idx = this.expr(); this.skip(true); this.noComma = sn;
        if (this.peek() !== "]") this.fail("Missing ']' in index"); this.i++; this.paren--; e = { t: "index", obj: e, idx, line: this.line() };
      } else if ((c === "+" && this.peek(1) === "+") || (c === "-" && this.peek(1) === "-")) {
        if (e.t !== "var" && e.t !== "member" && e.t !== "index") return e;
        this.i += 2; e = { t: "incr", target: e, d: c === "+" ? 1 : -1, pre: false, line: this.line() };
      } else return e;
    }
  }
  argList(close) {
    const args = [];
    for (;;) { this.skip(true); if (this.peek() === close) { this.i++; break; } args.push(this.expr()); this.skip(true); if (this.peek() === ",") this.i++; else if (this.peek() !== close) this.fail(`Missing '${close}'`); }
    return args;
  }
  primary() {
    this.skip(this.paren > 0);
    const c = this.peek(), line = this.line();
    if (c === undefined) this.fail("Unexpected end of script");
    if (c === "$") {
      if (this.peek(1) === "(") { this.i += 2; const sp = this.paren; this.paren = 0; const sn = this.noComma; this.noComma = 0; const body = this.statements(")"); this.i++; this.paren = sp; this.noComma = sn; return { t: "sub", body }; }
      return { t: "var", name: this.varName(), line };
    }
    if (c === "(") { this.i++; this.paren++; const sn = this.noComma; this.noComma = 0; const body = this.statementsIn(")"); this.noComma = sn; this.paren--; return { t: "sub", body, paren: true }; }
    if (c === "@") {
      if (this.peek(1) === "(") { this.i += 2; const sp = this.paren; this.paren = 0; const sn = this.noComma; this.noComma = 0; const body = this.statements(")"); this.i++; this.paren = sp; this.noComma = sn; return { t: "arr", body }; }
      if (this.peek(1) === "{") return this.hashLiteral();
      const hs = /^@(["'])\s*\n/.exec(this.s.slice(this.i, this.i + 8));
      if (hs) { const q = hs[1]; const start = this.i + hs[0].length; const end = this.s.indexOf("\n" + q + "@", start - 1); if (end < 0) this.fail("Missing here-string terminator"); const text = this.s.slice(start, end); this.i = end + 3; return q === "'" ? { t: "str", v: text.replace(/\r/g, "") } : this.interp(text.replace(/\r/g, ""), true); }
      this.fail("Unexpected '@'");
    }
    if (c === '"') return this.dq();
    if (c === "'") { let v = "", i = this.i + 1; for (;; i++) { if (i >= this.s.length) this.fail("The string is missing the terminator: '"); if (this.s[i] === "'") { if (this.s[i + 1] === "'") { v += "'"; i++; } else break; } else v += this.s[i]; } this.i = i + 1; return { t: "str", v }; }
    if (c === "{") { const s0 = this.i; const body = this.block(); return { t: "block", body, text: this.s.slice(s0 + 1, this.i - 1).trim() }; }
    if (c === "[") {
      const e = this.s.indexOf("]", this.i);
      const inner = this.s.slice(this.i + 1, e);
      if (/^[A-Za-z_][\w.]*(\[\])?$/.test(inner)) {
        this.i = e + 1;
        if (this.peek() === ":" && this.peek(1) === ":") return { t: "typelit", type: inner };
        this.skip(false); const operand = this.unaryAfterCast(); return { t: "cast", type: inner, e: operand, line };
      }
      // an array index with nothing before it is not valid; fall through to an error
      this.fail("Unexpected '['");
    }
    const num = /^(0x[0-9a-f]+|\d+\.?\d*(?:e[+-]?\d+)?|\.\d+)(kb|mb|gb|tb)?/i.exec(this.s.slice(this.i));
    if (num && !/^\d+\.\./.test(this.s.slice(this.i))) { this.i += num[0].length; const mult = { kb: 1024, mb: 1048576, gb: 1073741824, tb: 1099511627776 }[lc(num[2] || "")] || 1; const v = /^0x/i.test(num[1]) ? parseInt(num[1], 16) : parseFloat(num[1]); return { t: "num", v: v * mult, src: num[0] }; }
    const rng = /^\d+/.exec(this.s.slice(this.i)); if (rng) { this.i += rng[0].length; return { t: "num", v: +rng[0], src: rng[0] }; }
    // a bare word inside an expression is a command (inside parentheses and $())
    if (/[A-Za-z_]/.test(c)) return this.command();
    this.fail(`Unexpected token '${c}' in expression or statement`);
  }
  unaryAfterCast() { return this.postfix(this.unary()); }
  statementsIn(close) { const body = this.statements(close); this.i++; return body; }
  hashLiteral() {
    this.i += 2; const sp = this.paren; this.paren = 1; const sn = this.noComma; this.noComma = 0; const pairs = [];
    for (;;) {
      this.skip(true); while (this.peek() === ";") { this.i++; this.skip(true); }
      if (this.peek() === "}") { this.i++; break; }
      if (this.i >= this.s.length) this.fail("Missing '}' in hash literal");
      let key;
      if (this.peek() === '"' || this.peek() === "'") key = this.primary();
      else if (this.peek() === "$") key = { t: "var", name: this.varName() };
      else { const m = /^[^\s=;}]+/.exec(this.s.slice(this.i)); if (!m) this.fail("Missing key in hash literal"); this.i += m[0].length; key = { t: "str", v: m[0] }; }
      this.skip(true); if (this.peek() !== "=") this.fail("Missing '=' operator after key in hash literal"); this.i++; this.skip(true);
      pairs.push([key, this.pipelineExpr()]);
    }
    this.paren = sp; this.noComma = sn; return { t: "hash", pairs };
  }
  dq() {
    let i = this.i + 1, raw = "";
    for (;; i++) {
      if (i >= this.s.length) this.fail('The string is missing the terminator: ".');
      const ch = this.s[i];
      if (ch === "`") { raw += ch + (this.s[i + 1] ?? ""); i++; continue; }
      if (ch === "$" && this.s[i + 1] === "(") { // copy a whole $( ... ), which may hold quotes
        let d = 0, k = i + 1; for (; k < this.s.length; k++) { if (this.s[k] === "(") d++; else if (this.s[k] === ")" && --d === 0) break; }
        raw += this.s.slice(i, k + 1); i = k; continue;
      }
      if (ch === '"') { if (this.s[i + 1] === '"') { raw += '`"'; i++; continue; } break; }
      raw += ch;
    }
    this.i = i + 1;
    return this.interp(raw, false);
  }
  /** Splits a double-quoted string into text and variable or $( ) parts. */
  interp(raw, here) {
    const parts = []; let lit = "";
    const flush = () => { if (lit) { parts.push(lit); lit = ""; } };
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i];
      if (ch === "`") { const n = raw[++i]; lit += { n: "\n", t: "\t", r: "\r", "0": "\0", a: "\x07", b: "\b", f: "\f", v: "\v" }[n] ?? (n ?? ""); continue; }
      if (ch === "$") {
        if (raw[i + 1] === "(") { let d = 0, k = i + 1; for (; k < raw.length; k++) { if (raw[k] === "(") d++; else if (raw[k] === ")" && --d === 0) break; } flush(); const p = new Parser(raw.slice(i + 2, k)); parts.push({ t: "sub", body: p.statements(null) }); i = k; continue; }
        const m = /^\$(\{[^}]*\}|\?|\$|_(?![\w])|(?:env:|global:|script:|local:)?[A-Za-z_]\w*)/.exec(raw.slice(i));
        if (m) { flush(); let name = m[1]; if (name[0] === "{") name = name.slice(1, -1); parts.push({ t: "var", name }); i += m[0].length - 1; continue; }
      }
      lit += ch;
    }
    flush();
    if (parts.length === 0) return { t: "str", v: "" };
    if (parts.length === 1 && typeof parts[0] === "string") return { t: "str", v: parts[0] };
    return { t: "interp", parts };
  }
}

/* ------------------------------------------------------------------ */
/* Values                                                              */
/* ------------------------------------------------------------------ */
const fmtNum = (n) => { if (Number.isInteger(n)) return String(n); if (!isFinite(n)) return n > 0 ? "Infinity" : n < 0 ? "-Infinity" : "NaN"; const s = String(+n.toPrecision(15)); return s.replace(/e\+?(-?)(\d+)/, (_, sg, d) => "E" + (sg || "+") + d.padStart(2, "0")); };
const pad2 = (n) => String(n).padStart(2, "0");
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export function formatDate(d, f) {
  if (!f) f = "G";
  const h12 = d.getHours() % 12 || 12;
  const std = { d: `${pad2(d.getMonth() + 1)}/${pad2(d.getDate())}/${d.getFullYear()}`, D: `${DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`, t: `${h12}:${pad2(d.getMinutes())} ${d.getHours() < 12 ? "AM" : "PM"}`, T: `${h12}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())} ${d.getHours() < 12 ? "AM" : "PM"}`, s: `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}` };
  std.G = `${std.d} ${std.T}`; std.g = `${std.d} ${std.t}`; std.f = `${std.D} ${std.t}`; std.F = `${std.D} ${std.T}`; std.o = d.toISOString(); std.u = std.s.replace("T", " ") + "Z";
  if (f.length === 1 && std[f]) return std[f];
  return f.replace(/yyyy|yy|MMMM|MMM|MM|M|dddd|ddd|dd|d|HH|H|hh|h|mm|m|ss|s|fff|tt|t|'[^']*'/g, (t) => ({ yyyy: d.getFullYear(), yy: pad2(d.getFullYear() % 100), MMMM: MONTHS[d.getMonth()], MMM: MONTHS[d.getMonth()].slice(0, 3), MM: pad2(d.getMonth() + 1), M: d.getMonth() + 1, dddd: DAYS[d.getDay()], ddd: DAYS[d.getDay()].slice(0, 3), dd: pad2(d.getDate()), d: d.getDate(), HH: pad2(d.getHours()), H: d.getHours(), hh: pad2(h12), h: h12, mm: pad2(d.getMinutes()), m: d.getMinutes(), ss: pad2(d.getSeconds()), s: d.getSeconds(), fff: String(d.getMilliseconds()).padStart(3, "0"), tt: d.getHours() < 12 ? "AM" : "PM", t: d.getHours() < 12 ? "A" : "P" }[t] ?? t.slice(1, -1)));
}
function toStr(v) {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v;
  if (typeof v === "boolean") return v ? "True" : "False";
  if (isNum(v)) return fmtNum(v);
  if (v instanceof Date) return formatDate(v, "G");
  if (Array.isArray(v)) return v.map(toStr).join(" ");
  if (v instanceof ScriptBlock) return v.text;
  if (v instanceof PSObj && v.__toString !== undefined) return v.__toString;
  if (v instanceof PSObj) return "@{" + v.keys().map((k) => `${k}=${toStr(v.get(k))}`).join("; ") + "}";
  if (v instanceof PSHash) return "System.Collections.Hashtable";
  return String(v);
}
const truthy = (v) => (Array.isArray(v) ? v.length > 1 || (v.length === 1 && truthy(v[0])) : typeof v === "string" ? v.length > 0 : isNum(v) ? v !== 0 : v === null || v === undefined ? false : v instanceof PSHash ? true : !!v);
function toNumber(v, what = "System.Int32") {
  if (isNum(v)) return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (v === null || v === undefined) return 0;
  if (typeof v === "string") { const t = v.trim(); if (t === "") return 0; if (/^0x[0-9a-f]+$/i.test(t)) return parseInt(t, 16); if (/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t)) return parseFloat(t); }
  if (Array.isArray(v) && v.length === 1) return toNumber(v[0], what);
  throw err(`Cannot convert value "${toStr(v)}" to type "${what}". Error: "The input string '${toStr(v)}' was not in a correct format."`);
}
const bankers = (n) => { const r = Math.round(n); return Math.abs(n % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r; };
const enumerate = (v) => (v === null || v === undefined ? [] : Array.isArray(v) ? v : v instanceof PSHash && !(v instanceof PSObj) && false ? [v] : [v]);
const typeOf = (v) => (v === null || v === undefined ? "null" : typeof v === "string" ? "string" : typeof v === "boolean" ? "bool" : isNum(v) ? (Number.isInteger(v) ? "int" : "double") : Array.isArray(v) ? "array" : v instanceof PSObj ? "pscustomobject" : v instanceof PSHash ? "hashtable" : v instanceof Date ? "datetime" : v instanceof ScriptBlock ? "scriptblock" : "object");
function psEquals(a, b, cs) {
  if (a === null || a === undefined) return b === null || b === undefined;
  if (b === null || b === undefined) return false;
  if (typeof a === "string") { const bs = toStr(b); return cs ? a === bs : a.toLowerCase() === bs.toLowerCase(); }
  if (isNum(a)) return a === toNumber(b);
  if (typeof a === "boolean") return a === truthy(b);
  if (a instanceof Date) return b instanceof Date && a.getTime() === b.getTime();
  return a === b;
}
function psCompare(a, b) {
  if (isNum(a)) return a - toNumber(b);
  if (typeof a === "string") { const x = a.toLowerCase(), y = toStr(b).toLowerCase(); return x < y ? -1 : x > y ? 1 : 0; }
  if (a instanceof Date) return a - b;
  return 0;
}
const wildRe = (p, cs) => new RegExp("^" + p.replace(/[.+^${}()|\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$", cs ? "" : "i");
export function dotnetFormat(fmt, args) {
  return fmt.replace(/\{\{|\}\}|\{(\d+)(?:,(-?\d+))?(?::([^}]*))?\}/g, (m, i, al, spec) => {
    if (m === "{{") return "{"; if (m === "}}") return "}";
    let v = args[+i]; if (v === undefined) throw err("Index (zero based) must be greater than or equal to zero and less than the size of the argument list.");
    let s;
    if (spec && (isNum(v) || /^[+-]?\d/.test(String(v)) && !(v instanceof Date))) {
      const n = toNumber(v), k = /^([A-Za-z])(\d*)$/.exec(spec);
      if (k) { const p = k[2] === "" ? null : +k[2]; const t = k[1].toUpperCase(); if (t === "N") s = n.toLocaleString("en-US", { minimumFractionDigits: p ?? 2, maximumFractionDigits: p ?? 2 }); else if (t === "F") s = n.toFixed(p ?? 2); else if (t === "D") s = String(Math.trunc(n)).padStart(p ?? 0, "0"); else if (t === "X") s = Math.trunc(n).toString(16)[k[1] === "x" ? "toLowerCase" : "toUpperCase"]().padStart(p ?? 0, "0"); else if (t === "P") s = (n * 100).toFixed(p ?? 2) + " %"; else if (t === "C") s = "$" + n.toLocaleString("en-US", { minimumFractionDigits: p ?? 2, maximumFractionDigits: p ?? 2 }); else if (t === "E") s = n.toExponential(p ?? 6).replace(/e([+-])(\d)$/, "E$10$2").replace(/e([+-])(\d+)$/, "E$1$2"); else s = toStr(v); }
      else { const [intPart, fracPart = ""] = spec.split("."); const dec = fracPart.replace(/[^0#]/g, "").length; const grouped = intPart.includes(","); let t = Math.abs(n).toFixed(dec); let [ip, fp = ""] = t.split("."); const minInt = (intPart.match(/0/g) || []).length; ip = ip.padStart(minInt, "0"); if (grouped) ip = ip.replace(/\B(?=(\d{3})+(?!\d))/g, ","); const opt = (fracPart.match(/#/g) || []).length; if (opt) fp = fp.replace(new RegExp(`0{1,${opt}}$`), ""); s = (n < 0 ? "-" : "") + ip + (fp ? "." + fp : ""); }
    } else if (spec && v instanceof Date) s = formatDate(v, spec);
    else s = toStr(v);
    if (al) { const w = Math.abs(+al); s = +al < 0 ? s.padEnd(w) : s.padStart(w); }
    return s;
  });
}

/* ------------------------------------------------------------------ */
/* Output formatting                                                   */
/* ------------------------------------------------------------------ */
const cellText = (v) => (v === null || v === undefined ? "" : Array.isArray(v) ? v.map(toStr).join(" ") : toStr(v));
export function formatTable(rows, cols) {
  if (!rows.length) return "";
  cols ||= [...new Set(rows.flatMap((r) => (r instanceof PSHash ? r.keys() : Object.keys(r))))];
  const get = (r, c) => (r instanceof PSHash ? r.get(c) : r[c]);
  const cells = rows.map((r) => cols.map((c) => cellText(get(r, c))));
  const num = cols.map((c, j) => rows.every((r) => { const v = get(r, c); return v === null || v === undefined || isNum(v); }));
  const w = cols.map((c, j) => Math.max(c.length, ...cells.map((r) => r[j].length)));
  const line = (arr) => arr.map((s, j) => (num[j] ? s.padStart(w[j]) : s.padEnd(w[j]))).join(" ").trimEnd();
  return ["", line(cols), line(w.map((n) => "-".repeat(n))), ...cells.map(line), "", ""].join("\n");
}
export function formatList(rows) {
  return rows.map((r) => { const keys = r instanceof PSHash ? r.keys() : Object.keys(r); const w = Math.max(...keys.map((k) => k.length)); return keys.map((k) => `${k.padEnd(w)} : ${cellText(r instanceof PSHash ? r.get(k) : r[k])}`).join("\n"); }).join("\n\n") + "\n\n";
}
/** What the host prints for a list of output values (strings as they are, objects as tables). */
export function renderOutput(items) {
  let out = "", i = 0;
  while (i < items.length) {
    const v = items[i];
    if (v === null || v === undefined) { i++; continue; }
    if (v instanceof PSObj) {
      const group = [v]; while (items[i + 1] instanceof PSObj) group.push(items[++i]); i++;
      const cols = [...new Set(group.flatMap((g) => g.keys()))];
      out += cols.length <= 4 ? formatTable(group.map((g) => g), cols) : formatList(group); continue;
    }
    if (v instanceof PSHash) { out += formatTable(v.keys().map((k) => ({ Name: k, Value: v.get(k) })), ["Name", "Value"]); i++; continue; }
    if (v && typeof v === "object" && "Name" in v && v.__file) { const grp = [v]; while (items[i + 1] && items[i + 1].__file) grp.push(items[++i]); i++; out += formatTable(grp, ["Mode", "LastWriteTime", "Length", "Name"]); continue; }
    if (Array.isArray(v)) { out += renderOutput(v); i++; continue; }
    out += toStr(v) + "\n"; i++;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Interpreter                                                         */
/* ------------------------------------------------------------------ */
const ANSI = { black: 30, darkred: 31, darkgreen: 32, darkyellow: 33, darkblue: 34, darkmagenta: 35, darkcyan: 36, gray: 37, darkgray: 90, red: 91, green: 92, yellow: 93, blue: 94, magenta: 95, cyan: 96, white: 97 };
const ALIASES = { "%": "foreach-object", foreach: "foreach-object", "?": "where-object", where: "where-object", echo: "write-output", write: "write-output", cat: "get-content", type: "get-content", gc: "get-content", ls: "get-childitem", dir: "get-childitem", gci: "get-childitem", sleep: "start-sleep", cls: "clear-host", clear: "clear-host", sort: "sort-object", select: "select-object", group: "group-object", measure: "measure-object", ft: "format-table", fl: "format-list", rm: "remove-item", del: "remove-item", ri: "remove-item", cp: "copy-item", copy: "copy-item", mv: "move-item", move: "move-item", sc: "set-content", ac: "add-content", pwd: "get-location", gl: "get-location", cd: "set-location", sl: "set-location", gv: "get-variable", sv: "set-variable", iex: "invoke-expression", ni: "new-item", gm: "get-member", fw: "format-wide", oh: "out-host", ogv: "out-null", ni_: "new-item", tee: "tee-object", ConvertTo: "convertto-json", "write-host": "write-host" };

export async function runPowerShell({ files, entry, io, args = [] }) {
  const fs = new Map();
  const norm = (p) => String(p).replace(/\\/g, "/").replace(/^[A-Za-z]:/, "").replace(/^\.?\/+/, "").replace(/\/+$/, "");
  for (const [p, t] of Object.entries(files)) fs.set(norm(p).toLowerCase(), { path: norm(p), text: t });
  const dirs = new Set([""]);
  for (const { path } of fs.values()) { const parts = path.split("/"); for (let i = 1; i < parts.length; i++) dirs.add(parts.slice(0, i).join("/").toLowerCase()); }
  let cwd = norm(entry).includes("/") ? norm(entry).replace(/\/[^/]*$/, "") : "";
  const resolve = (p) => { const s = String(p).replace(/\\/g, "/").replace(/^[A-Za-z]:/, ""); const parts = s.startsWith("/") ? [] : cwd ? cwd.split("/") : []; for (const seg of s.split("/")) { if (seg === "..") parts.pop(); else if (seg && seg !== ".") parts.push(seg); } return parts.join("/"); };
  const getFile = (p) => fs.get(resolve(p).toLowerCase());
  const writeFile = (p, text, append) => { const r = resolve(p), k = r.toLowerCase(), old = fs.get(k); fs.set(k, { path: r, text: (append && old ? old.text : "") + text }); };
  const winPath = (rel) => "C:\\" + (rel ? rel.replace(/\//g, "\\") : "");
  let steps = 0, lastOk = true, lastExit = 0;
  const functions = new Map();
  const env = new PSHash();
  for (const [k, v] of Object.entries({ USERNAME: "user", COMPUTERNAME: "DEXNA", OS: "Windows_NT", USERPROFILE: "C:\\Users\\user", HOMEPATH: "\\Users\\user", TEMP: "C:\\Users\\user\\AppData\\Local\\Temp", PATH: "C:\\Windows\\system32;C:\\Windows", SystemRoot: "C:\\Windows", NUMBER_OF_PROCESSORS: "4" })) env.set(k, v);

  /* ---- scopes ---- */
  class Scope { constructor(parent) { this.vars = new Map(); this.parent = parent; } find(n) { for (let s = this; s; s = s.parent) if (s.vars.has(n)) return s; return null; } }
  const globalScope = new Scope(null);
  const PSV = new PSHash(); PSV.set("PSVersion", "7.4.0"); PSV.set("PSEdition", "Core"); PSV.set("Platform", "Win32NT");
  for (const [k, v] of Object.entries({ true: true, false: false, null: null, args, pwd: winPath(cwd), home: "C:\\Users\\user", pid: 4242, host: "Dexna", psversiontable: PSV, psscriptroot: winPath(cwd), pscommandpath: winPath(norm(entry)), error: [], ofs: " ", verbosepreference: "SilentlyContinue", erroractionpreference: "Continue" })) globalScope.vars.set(k, v);
  const lookupVar = (name, scope) => {
    const n = lc(name);
    if (n.startsWith("env:")) return env.get(name.slice(4));
    const key = n.replace(/^(global|script|local|private):/, "");
    if (key === "?") return lastOk; if (key === "lastexitcode") return lastExit; if (key === "psitem") return lookupVar("_", scope);
    const s = scope.find(key); return s ? s.vars.get(key) : null;
  };
  const setVar = (name, v, scope) => {
    const n = lc(name);
    if (n.startsWith("env:")) { env.set(name.slice(4), toStr(v)); return; }
    const m = /^(global|script):/.exec(n), key = n.replace(/^(global|script|local|private):/, "");
    if (m) { globalScope.vars.set(key, v); return; }
    const s = scope.find(key); (s || scope).vars.set(key, v);
  };

  /* ---- evaluation: every node pushes its output into `out` (an array) ---- */
  const emit = (out, v) => { if (Array.isArray(v)) for (const x of v) out.push(x); else if (v !== undefined) out.push(v); };
  const collapse = (arr) => (arr.length === 1 ? arr[0] : arr.length === 0 ? null : arr);
  const tick = async () => { if (++steps % 2000 === 0) await new Promise((r) => setTimeout(r, 0)); };
  const asArray = (v) => (v === null || v === undefined ? [] : Array.isArray(v) ? v : [v]);

  async function execBlock(body, scope, out) { for (const st of body) await execStmt(st, scope, out); }
  async function valueOf(body, scope) { const out = []; await execBlock(body, scope, out); return collapse(out); }

  async function execStmt(st, scope, out) {
    await tick();
    switch (st.t) {
      case "expr": { const r = await evalNode(st.e, scope, out); if (st.e.t !== "pipe" && st.e.t !== "cmd" && st.e.t !== "call" && st.e.t !== "assign" && st.e.t !== "incr") emit(out, r); else if (st.e.t === "pipe" || st.e.t === "cmd" || st.e.t === "call") emit(out, r); return; }
      case "if": { for (const a of st.arms) if (truthy(await evalNode(a.cond, scope))) return execBlock(a.body, new Scope(scope), out).catch((e) => { throw e; }); if (st.other) return execBlock(st.other, scope, out); return; }
      case "while": { const sc = scope; while (truthy(await evalNode(st.cond, sc))) { try { await execBlock(st.body, sc, out); } catch (e) { if (e instanceof BreakEx) break; if (e instanceof ContinueEx) continue; throw e; } await tick(); } return; }
      case "do": { do { try { await execBlock(st.body, scope, out); } catch (e) { if (e instanceof BreakEx) break; if (e instanceof ContinueEx) { /* test below */ } else throw e; } await tick(); } while (st.until ? !truthy(await evalNode(st.cond, scope)) : truthy(await evalNode(st.cond, scope))); return; }
      case "for": { if (st.init) await evalNode(st.init, scope, out); while (!st.cond || truthy(await evalNode(st.cond, scope))) { try { await execBlock(st.body, scope, out); } catch (e) { if (e instanceof BreakEx) break; if (!(e instanceof ContinueEx)) throw e; } if (st.step) await evalNode(st.step, scope, out); await tick(); } return; }
      case "foreach": { const items = asArray(await evalNode(st.list, scope)); for (const it of items) { setVar(st.v, it, scope); try { await execBlock(st.body, scope, out); } catch (e) { if (e instanceof BreakEx) break; if (e instanceof ContinueEx) continue; throw e; } await tick(); } return; }
      case "switch": {
        const subj = asArray(await evalNode(st.subject, scope));
        for (const item of subj) {
          let matched = false; const sc = new Scope(scope); sc.vars.set("_", item);
          try {
            for (const c of st.cases) {
              const t = await evalNode(c.test, sc); let hit;
              if (t instanceof ScriptBlock) hit = truthy(await invokeBlock(t, [], item, null));
              else if (st.regex) hit = new RegExp(toStr(t), st.casesens ? "" : "i").test(toStr(item));
              else if (st.wild) hit = wildRe(toStr(t), st.casesens).test(toStr(item));
              else hit = psEquals(item, t, st.casesens);
              if (hit) { matched = true; await execBlock(c.body, sc, out); }
            }
            if (!matched && st.dflt) await execBlock(st.dflt, sc, out);
          } catch (e) { if (e instanceof BreakEx) break; if (!(e instanceof ContinueEx)) throw e; }
        }
        return;
      }
      case "func": functions.set(lc(st.name), { params: st.params, body: st.body, scope }); return;
      case "try": {
        try { await execBlock(st.body, new Scope(scope), out); }
        catch (e) {
          if (!(e instanceof PSThrow) && !(e instanceof RangeError)) throw e;
          const val = e instanceof PSThrow ? e.value : "Maximum call depth exceeded";
          const rec = errRecord(val, e.line);
          const catchB = st.catches.find((c) => !c.types.length || c.types.some((t) => /^(system\.)?exception$/i.test(t) || typeMatches(val, t)));
          if (!catchB) throw e;
          const sc = new Scope(scope); sc.vars.set("_", rec); sc.vars.set("psitem", rec);
          const list = globalScope.vars.get("error"); list.unshift(rec);
          await execBlock(catchB.body, sc, out);
        } finally { if (st.fin) await execBlock(st.fin, new Scope(scope), out); }
        return;
      }
      case "return": throw new ReturnEx(st.e ? await evalNode(st.e, scope) : undefined);
      case "throw": { const v = st.e ? await evalNode(st.e, scope) : "ScriptHalted"; throw new PSThrow(v instanceof PSObj && v.has("Exception") ? v.get("Exception").get("Message") : v, st.line); }
      case "break": throw new BreakEx();
      case "continue": throw new ContinueEx();
      case "exit": throw new ExitEx(st.e ? toNumber(await evalNode(st.e, scope)) : 0);
      case "param": { const given = scope.vars.get("args") || []; let k = 0; for (const p of st.params) { let v = k < given.length ? given[k++] : p.def ? await evalNode(p.def, scope) : p.sw ? false : null; if (p.type && v !== null) v = castTo(p.type, v); scope.vars.set(lc(p.name), v); } return; }
    }
  }
  const typeMatches = (val, t) => { const n = lc(t).replace(/^system\./, ""); const m = String(val?.__kind || ""); return !!m && lc(m).includes(n.replace(/exception$/, "")); };
  function errRecord(val, line) {
    const msg = val instanceof PSHash ? toStr(val) : toStr(val);
    const ex = new PSObj(); ex.set("Message", msg); ex.set("GetType", null);
    const rec = new PSObj(); rec.set("Exception", ex); rec.set("Message", msg); rec.set("TargetObject", val instanceof PSObj ? val : null); rec.set("CategoryInfo", ""); rec.set("FullyQualifiedErrorId", "RuntimeException"); rec.set("InvocationInfo", (() => { const o = new PSObj(); o.set("ScriptLineNumber", line || 0); o.set("Line", ""); return o; })());
    rec.__toString = msg; return rec;
  }

  async function invokeBlock(sb, args, underscore, input, outArr) {
    const sc = new Scope(sb.scope);
    if (underscore !== undefined) { sc.vars.set("_", underscore); sc.vars.set("psitem", underscore); }
    sc.vars.set("args", args);
    if (input) sc.vars.set("input", input);
    const out = outArr || [];
    try { await execBlock(sb.body, sc, out); } catch (e) { if (e instanceof ReturnEx) emit(out, e.v); else throw e; }
    return outArr ? undefined : collapse(out);
  }

  async function callFunction(fn, argTokens, input, scope, out) {
    const sc = new Scope(fn.scope || globalScope);
    const params = fn.params || (fn.body[0]?.t === "param" ? fn.body[0].params : []);
    const named = new Map(), pos = [];
    for (let i = 0; i < argTokens.length; i++) {
      const a = argTokens[i];
      if (a.param !== undefined) {
        const cand = params.filter((p) => lc(p.name).startsWith(lc(a.param)));
        const p = params.find((x) => lc(x.name) === lc(a.param)) || (cand.length === 1 ? cand[0] : null);
        if (!p) { if (a.value !== undefined) continue; throw err(`A parameter cannot be found that matches parameter name '${a.param}'.`); }
        if (p.sw) named.set(lc(p.name), a.value !== undefined ? truthy(await evalNode(a.value, scope)) : true);
        else { const nxt = a.value !== undefined ? a.value : argTokens[++i]?.value; if (nxt === undefined) throw err(`Missing an argument for parameter '${p.name}'.`); named.set(lc(p.name), await evalNode(nxt, scope)); }
      } else if (a.value !== undefined) pos.push(await evalNode(a.value, scope));
    }
    let k = 0;
    for (const p of params) {
      let v;
      if (named.has(lc(p.name))) v = named.get(lc(p.name));
      else if (p.sw) v = false;
      else if (k < pos.length) v = pos[k++];
      else v = p.def ? await evalNode(p.def, sc) : null;
      if (p.type && v !== null) v = castTo(p.type, v);
      sc.vars.set(lc(p.name), v);
    }
    sc.vars.set("args", pos.slice(k));
    sc.vars.set("input", input || []);
    const res = [];
    try { await execBlock(fn.body.filter((s) => s.t !== "param"), sc, res); } catch (e) { if (e instanceof ReturnEx) emit(res, e.v); else throw e; }
    return res;
  }

  /* ---- casts and types ---- */
  function castTo(type, v) {
    const t = lc(type).replace(/^system\./, "");
    switch (t) {
      case "int": case "int32": case "long": case "int64": case "int16": case "byte": case "uint32": { if (typeof v === "string" || isNum(v) || typeof v === "boolean" || v === null) return bankers(toNumber(v, "System.Int32")); return toNumber(v); }
      case "double": case "float": case "single": case "decimal": return toNumber(v, "System.Double");
      case "string": return Array.isArray(v) ? v.map(toStr).join(" ") : toStr(v);
      case "bool": case "boolean": return truthy(v);
      case "char": return typeof v === "number" ? String.fromCharCode(v) : toStr(v)[0];
      case "array": case "object[]": return asArray(v);
      case "string[]": return asArray(v).map(toStr);
      case "int[]": return asArray(v).map((x) => bankers(toNumber(x)));
      case "datetime": return v instanceof Date ? v : new Date(toStr(v));
      case "regex": return new RegExp(toStr(v));
      case "pscustomobject": { if (v instanceof PSHash) { const o = new PSObj(); for (const k of v.keys()) o.set(k, v.get(k)); return o; } return v; }
      case "ordered": case "hashtable": case "hash": return v;
      case "scriptblock": return v;
      case "xml": return v;
      default: return v;
    }
  }
  const statics = {
    math: { pi: Math.PI, e: Math.E, abs: Math.abs, sqrt: Math.sqrt, pow: Math.pow, floor: Math.floor, ceiling: Math.ceil, round: (x, d) => (d ? +bankers(x * 10 ** d) / 10 ** d : bankers(x)), truncate: Math.trunc, max: Math.max, min: Math.min, sin: Math.sin, cos: Math.cos, tan: Math.tan, atan: Math.atan, atan2: Math.atan2, log: Math.log, log10: Math.log10, exp: Math.exp, sign: Math.sign },
    string: { join: (sep, ...rest) => (rest.length === 1 && Array.isArray(rest[0]) ? rest[0] : rest).map(toStr).join(toStr(sep)), isnullorempty: (s) => s === null || s === undefined || s === "", isnullorwhitespace: (s) => s === null || s === undefined || String(s).trim() === "", format: (f, ...a) => dotnetFormat(toStr(f), a.length === 1 && Array.isArray(a[0]) ? a[0] : a), concat: (...a) => a.map(toStr).join(""), empty: "" },
    int: { parse: (s) => toNumber(s), maxvalue: 2147483647, minvalue: -2147483648, tryparse: () => false }, int32: { parse: (s) => toNumber(s), maxvalue: 2147483647, minvalue: -2147483648 },
    double: { parse: (s) => toNumber(s, "System.Double"), pi: Math.PI, maxvalue: Number.MAX_VALUE, nan: NaN, positiveinfinity: Infinity },
    convert: { toint32: (x) => bankers(toNumber(x)), todouble: (x) => toNumber(x), tostring: (x, base) => (base ? Math.trunc(toNumber(x)).toString(base) : toStr(x)), toboolean: truthy, tochar: (x) => String.fromCharCode(toNumber(x)), tobase64string: (a) => btoa(String.fromCharCode(...asArray(a))) },
    datetime: { now: () => new Date(), today: () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }, utcnow: () => new Date(), parse: (s) => new Date(toStr(s)) },
    environment: { newline: "\n", machinename: "DEXNA", username: "user", currentdirectory: () => winPath(cwd) },
    guid: { newguid: () => crypto.randomUUID() }, array: { reverse: (a) => { a.reverse(); }, sort: (a) => { a.sort((x, y) => psCompare(x, y)); } },
    regex: { escape: (s) => toStr(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), ismatch: (s, p) => new RegExp(toStr(p), "i").test(toStr(s)), replace: (s, p, r) => toStr(s).replace(new RegExp(toStr(p), "gi"), toStr(r)) },
    char: { isdigit: (c) => /\d/.test(c), isletter: (c) => /[A-Za-z]/.test(c), toupper: (c) => c.toUpperCase(), tolower: (c) => c.toLowerCase() },
    path: { combine: (...p) => p.join("\\"), getfilename: (p) => String(p).split(/[\\/]/).pop(), getextension: (p) => (/\.[^.\\/]*$/.exec(p) || [""])[0], getfilenamewithoutextension: (p) => String(p).split(/[\\/]/).pop().replace(/\.[^.]*$/, "") },
    file: { readalltext: (p) => { const f = getFile(p); if (!f) throw err(`Could not find file '${winPath(resolve(p))}'.`); return f.text; }, writealltext: (p, t) => { writeFile(p, toStr(t), false); }, exists: (p) => !!getFile(p) },
    console: { writeline: (s) => io.out(toStr(s ?? "") + "\n"), write: (s) => io.out(toStr(s)), readline: () => io.input("") },
    random: {}, bitconverter: {}, timespan: {}, system: {},
  };
  const typeAliases = { "system.math": "math", "system.string": "string", "system.int32": "int32", "system.double": "double", "system.convert": "convert", "system.datetime": "datetime", "system.environment": "environment", "system.guid": "guid", "system.array": "array", "system.text.regularexpressions.regex": "regex", "system.char": "char", "system.io.path": "path", "system.io.file": "file", "system.console": "console", "int64": "int32", "long": "int32", "float": "double" };

  /* ---- operators ---- */
  const binop = async (op, l, r) => {
    switch (op) {
      case "+": if (isNum(l) && (isNum(r) || typeof r === "string")) return l + toNumber(r); if (typeof l === "string") return l + toStr(r); if (Array.isArray(l)) return [...l, ...asArray(r)]; if (l instanceof PSHash && r instanceof PSHash) { const h = new PSHash(); for (const k of l.keys()) h.set(k, l.get(k)); for (const k of r.keys()) h.set(k, r.get(k)); return h; } if (l === null || l === undefined) return r; if (l instanceof Date) return new Date(l.getTime() + toNumber(r)); throw err(`Method invocation failed because [${typeOf(l)}] does not contain a method named 'op_Addition'.`);
      case "-": if (l instanceof Date && r instanceof Date) { const ms = l - r, o = new PSObj(); o.set("Days", Math.trunc(ms / 864e5)); o.set("Hours", Math.trunc(ms / 36e5) % 24); o.set("Minutes", Math.trunc(ms / 6e4) % 60); o.set("Seconds", Math.trunc(ms / 1e3) % 60); o.set("TotalDays", ms / 864e5); o.set("TotalHours", ms / 36e5); o.set("TotalMinutes", ms / 6e4); o.set("TotalSeconds", ms / 1e3); o.set("TotalMilliseconds", ms); return o; } return toNumber(l) - toNumber(r);
      case "*": if (typeof l === "string") return l.repeat(Math.max(0, toNumber(r))); if (Array.isArray(l)) { let o = []; for (let i = 0; i < toNumber(r); i++) o = o.concat(l); return o; } return toNumber(l) * toNumber(r);
      case "/": { const d = toNumber(r); if (d === 0) throw Object.assign(err("Attempted to divide by zero."), { value: Object.assign(new String("Attempted to divide by zero."), {}) , }); return toNumber(l) / d; }
      case "%": { const d = toNumber(r); if (d === 0) throw err("Attempted to divide by zero."); return toNumber(l) % d; }
      case "-band": return toNumber(l) & toNumber(r); case "-bor": return toNumber(l) | toNumber(r); case "-bxor": return toNumber(l) ^ toNumber(r); case "-shl": return toNumber(l) << toNumber(r); case "-shr": return toNumber(l) >> toNumber(r);
      case "-eq": case "-ceq": case "-ieq": if (Array.isArray(l)) return l.filter((x) => psEquals(x, r, op === "-ceq")); return psEquals(l, r, op === "-ceq");
      case "-ne": case "-cne": case "-ine": if (Array.isArray(l)) return l.filter((x) => !psEquals(x, r, op === "-cne")); return !psEquals(l, r, op === "-cne");
      case "-gt": if (Array.isArray(l)) return l.filter((x) => psCompare(x, r) > 0); return psCompare(l, r) > 0;
      case "-ge": if (Array.isArray(l)) return l.filter((x) => psCompare(x, r) >= 0); return psCompare(l, r) >= 0;
      case "-lt": if (Array.isArray(l)) return l.filter((x) => psCompare(x, r) < 0); return psCompare(l, r) < 0;
      case "-le": if (Array.isArray(l)) return l.filter((x) => psCompare(x, r) <= 0); return psCompare(l, r) <= 0;
      case "-like": case "-clike": case "-notlike": { const re = wildRe(toStr(r), op === "-clike"); const f = (x) => re.test(toStr(x)); const neg = op === "-notlike"; if (Array.isArray(l)) return l.filter((x) => f(x) !== neg); return f(l) !== neg; }
      case "-match": case "-cmatch": case "-notmatch": {
        const re = new RegExp(toStr(r), op === "-cmatch" ? "" : "i"), neg = op === "-notmatch";
        if (Array.isArray(l)) return l.filter((x) => re.test(toStr(x)) !== neg);
        const m = re.exec(toStr(l)); if (m && !neg) { const h = new PSHash(); m.forEach((g, i) => h.set(i, g)); if (m.groups) for (const [k, v] of Object.entries(m.groups)) h.set(k, v); globalScope.vars.set("matches", h); } return !!m !== neg;
      }
      case "-contains": case "-notcontains": return asArray(l).some((x) => psEquals(x, r)) !== (op === "-notcontains");
      case "-in": case "-notin": return asArray(r).some((x) => psEquals(x, l)) !== (op === "-notin");
      case "-replace": case "-creplace": { const [pat, rep = ""] = asArray(r); const re = new RegExp(toStr(pat), op === "-creplace" ? "g" : "gi"); const f = (x) => toStr(x).replace(re, toStr(rep).replace(/\$\{(\w+)\}/g, "$<$1>")); return Array.isArray(l) ? l.map(f) : f(l); }
      case "-split": case "-isplit": { const f = (x) => toStr(x).split(new RegExp(toStr(Array.isArray(r) ? r[0] : r), "i")); return Array.isArray(l) ? l.flatMap(f) : f(l); }
      case "-join": return asArray(l).map(toStr).join(r === undefined ? "" : toStr(r));
      case "-f": return dotnetFormat(toStr(l), asArray(r));
      case "-is": case "-isnot": { const t = typeAliases[lc(r.type || r)] || lc(r.type || r).replace(/^system\./, ""); const ty = typeOf(l); const hit = t === ty || (t === "int32" && ty === "int") || (t === "double" && isNum(l)) || (t === "object") || (t === "hashtable" && l instanceof PSHash && !(l instanceof PSObj)) || (t === "array" && Array.isArray(l)); return hit !== (op === "-isnot"); }
      case "-as": return castTo(r.type || r, l);
      case "..": { const a = Math.trunc(toNumber(l)), b = Math.trunc(toNumber(r)), o = []; if (a <= b) for (let i = a; i <= b; i++) o.push(i); else for (let i = a; i >= b; i--) o.push(i); return o; }
    }
    throw err(`The operator '${op}' is not supported.`);
  };

  /* ---- member access ---- */
  function getMember(obj, name, line) {
    const n = lc(name);
    if (obj === null || obj === undefined) return null;
    if (obj instanceof PSHash) {
      if (obj.has(name)) return obj.get(name);
      if (n === "count") return obj.size; if (n === "keys") return obj.keys(); if (n === "values") return obj.values();
      return null;
    }
    if (Array.isArray(obj)) {
      if (n === "count" || n === "length") return obj.length;
      if (obj.length && n === "rank") return 1;
      return obj.map((x) => getMember(x, name)).filter((x) => x !== undefined);
    }
    if (typeof obj === "string") { if (n === "length") return obj.length; if (n === "chars") return null; return null; }
    if (obj instanceof Date) { const d = obj; return ({ year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(), hour: d.getHours(), minute: d.getMinutes(), second: d.getSeconds(), millisecond: d.getMilliseconds(), dayofweek: DAYS[d.getDay()], dayofyear: Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 864e5), date: new Date(d.getFullYear(), d.getMonth(), d.getDate()), ticks: d.getTime() * 1e4 })[n] ?? null; }
    if (isNum(obj)) return null;
    if (obj && typeof obj === "object" && !(obj instanceof ScriptBlock)) { for (const k of Object.keys(obj)) if (lc(k) === n) return obj[k]; }
    return null;
  }
  async function callMethod(obj, name, args, scope) {
    const n = lc(name);
    if (obj instanceof ScriptBlock) { if (n === "invoke") return invokeBlock(obj, args, undefined); if (n === "invokereturnasis") return invokeBlock(obj, args, undefined); }
    if (typeof obj === "string") {
      const s = obj;
      const m = { toupper: () => s.toUpperCase(), tolower: () => s.toLowerCase(), trim: () => (args.length ? s.replace(new RegExp(`^[${args.join("").replace(/[\]\\^-]/g, "\\$&")}]+|[${args.join("").replace(/[\]\\^-]/g, "\\$&")}]+$`, "g"), "") : s.trim()), trimstart: () => s.trimStart(), trimend: () => s.trimEnd(), substring: () => s.substr(args[0], args[1] ?? s.length), replace: () => s.split(toStr(args[0])).join(toStr(args[1] ?? "")), split: () => (args[0] instanceof RegExp ? s.split(args[0]) : asArray(args[0]).flatMap((x) => [x]).reduce((acc, sep) => acc.flatMap((p) => p.split(toStr(sep))), [s]).filter((x, _, a) => (args[1] === "RemoveEmptyEntries" ? x !== "" : true))), contains: () => s.toLowerCase().includes(toStr(args[0]).toLowerCase()) && (s.includes(toStr(args[0])) || true), startswith: () => s.toLowerCase().startsWith(toStr(args[0]).toLowerCase()), endswith: () => s.toLowerCase().endsWith(toStr(args[0]).toLowerCase()), indexof: () => s.indexOf(toStr(args[0])), lastindexof: () => s.lastIndexOf(toStr(args[0])), padleft: () => s.padStart(args[0], args[1] ?? " "), padright: () => s.padEnd(args[0], args[1] ?? " "), tostring: () => s, tochararray: () => [...s], insert: () => s.slice(0, args[0]) + toStr(args[1]) + s.slice(args[0]), remove: () => s.slice(0, args[0]) + (args[1] === undefined ? "" : s.slice(args[0] + args[1])), equals: () => s === toStr(args[0]) || s.toLowerCase() === toStr(args[0]).toLowerCase(), compareto: () => psCompare(s, args[0]), normalize: () => s, gettype: () => "String", isnullorempty: () => s === "" };
      if (m[n]) return m[n]();
    }
    if (isNum(obj)) { if (n === "tostring") return args.length ? dotnetFormat("{0:" + args[0] + "}", [obj]) : toStr(obj); if (n === "equals") return obj === toNumber(args[0]); if (n === "compareto") return obj - toNumber(args[0]); if (n === "gettype") return Number.isInteger(obj) ? "Int32" : "Double"; }
    if (Array.isArray(obj)) {
      const m = { contains: () => obj.some((x) => psEquals(x, args[0])), indexof: () => obj.findIndex((x) => psEquals(x, args[0])), add: () => { obj.push(args[0]); return obj.length - 1; }, remove: () => { const i = obj.findIndex((x) => psEquals(x, args[0])); if (i >= 0) obj.splice(i, 1); }, removeat: () => { obj.splice(args[0], 1); }, clear: () => { obj.length = 0; }, reverse: () => obj.reverse(), insert: () => { obj.splice(args[0], 0, args[1]); }, tostring: () => toStr(obj), clone: () => [...obj], gettype: () => "Object[]", foreach: async () => { const o = []; for (const it of obj) emit(o, await invokeBlock(args[0], [], it)); return o; }, where: async () => { const o = []; for (const it of obj) if (truthy(await invokeBlock(args[0], [], it))) o.push(it); return o; }, addrange: () => { obj.push(...asArray(args[0])); }, sort: () => obj.sort(psCompare), join: () => obj.map(toStr).join(toStr(args[0])), getenumerator: () => obj };
      if (m[n]) return m[n]();
    }
    if (obj instanceof PSHash) {
      const m = { containskey: () => obj.has(args[0]), add: () => { obj.set(args[0], args[1]); }, remove: () => { obj.delete(args[0]); }, clear: () => { obj.m.clear(); }, containsvalue: () => obj.values().some((v) => psEquals(v, args[0])), tostring: () => toStr(obj), gettype: () => "Hashtable", getenumerator: () => obj.keys().map((k) => { const o = new PSObj(); o.set("Key", k); o.set("Value", obj.get(k)); return o; }) };
      if (m[n]) return m[n]();
      if (obj.has(name) && obj.get(name) instanceof ScriptBlock) return invokeBlock(obj.get(name), args, undefined);
    }
    if (obj instanceof Date) {
      const d = new Date(obj);
      const m = { tostring: () => formatDate(obj, args[0]), adddays: () => { d.setDate(d.getDate() + args[0]); return d; }, addhours: () => { d.setHours(d.getHours() + args[0]); return d; }, addminutes: () => { d.setMinutes(d.getMinutes() + args[0]); return d; }, addseconds: () => { d.setSeconds(d.getSeconds() + args[0]); return d; }, addmonths: () => { d.setMonth(d.getMonth() + args[0]); return d; }, addyears: () => { d.setFullYear(d.getFullYear() + args[0]); return d; }, toshortdatestring: () => formatDate(obj, "d"), tolongdatestring: () => formatDate(obj, "D"), toshorttimestring: () => formatDate(obj, "t"), tolongtimestring: () => formatDate(obj, "T"), toiso: () => obj.toISOString() };
      if (m[n]) return m[n]();
    }
    if (obj instanceof RegExp) { if (n === "ismatch") return obj.test(toStr(args[0])); if (n === "replace") return toStr(args[0]).replace(new RegExp(obj.source, "gi"), toStr(args[1])); }
    if (n === "tostring") return toStr(obj);
    if (n === "gettype") { const o = new PSObj(); o.set("Name", typeOf(obj)); o.set("FullName", "System." + typeOf(obj)); return o; }
    throw err(`Method invocation failed because [${typeOf(obj)}] does not contain a method named '${name}'.`);
  }

  /* ---- assignment ---- */
  async function assign(node, scope) {
    let value = await evalNode(node.value, scope);
    const t = node.target;
    const apply = async (cur) => (node.op === "=" ? value : await binop(node.op, cur, value));
    if (t.t === "var") { const cur = node.op === "=" ? null : lookupVar(t.name, scope); const nv = await apply(cur); setVar(t.name, nv, scope); return nv; }
    if (t.t === "member") { const obj = await evalNode(t.obj, scope), key = toStr(await evalNode(t.name, scope)); if (!(obj instanceof PSHash)) throw err(`The property '${key}' cannot be found on this object.`); obj.set(key, await apply(obj.get(key))); return obj.get(key); }
    if (t.t === "index") { const obj = await evalNode(t.obj, scope), idx = await evalNode(t.idx, scope); if (obj instanceof PSHash) { obj.set(idx, await apply(obj.get(idx))); return obj.get(idx); } if (Array.isArray(obj)) { const i = idx < 0 ? obj.length + idx : idx; if (i >= obj.length) throw err("Index was outside the bounds of the array."); obj[i] = await apply(obj[i]); return obj[i]; } throw err("Unable to index into this object."); }
    return null;
  }

  async function evalNode(n, scope, out) {
    switch (n.t) {
      case "num": return n.v;
      case "str": return n.v;
      case "interp": { let s = ""; for (const p of n.parts) s += typeof p === "string" ? p : toStr(p.t === "var" ? lookupVar(p.name, scope) : await evalNode(p, scope)); return s; }
      case "var": return lookupVar(n.name, scope);
      case "sub": { const o = []; const sc = n.paren ? scope : scope; await execBlock(n.body, sc, o); return collapse(o); }
      case "arr": { const o = []; await execBlock(n.body, scope, o); return o; }
      case "array": { const o = []; for (const it of n.items) { const v = await evalNode(it, scope); if (n.items.length === 1) o.push(v); else o.push(v); } return o; }
      case "hash": { const h = new PSHash(); for (const [k, v] of n.pairs) h.set(await evalNode(k, scope), await evalNode(v, scope)); return h; }
      case "block": return new ScriptBlock(n.body, scope, n.text);
      case "not": return !truthy(await evalNode(n.e, scope));
      case "bnot": return ~toNumber(await evalNode(n.e, scope));
      case "neg": { const v = await evalNode(n.e, scope); return n.sign === "-" ? -toNumber(v) : toNumber(v); }
      case "cast": { const v = await evalNode(n.e, scope); if (lc(n.type) === "ordered") return v; return castTo(n.type, v); }
      case "typelit": return { type: n.type };
      case "bin": {
        if (n.op === "-and") { const l = await evalNode(n.left, scope); return truthy(l) ? truthy(await evalNode(n.right, scope)) : false; }
        if (n.op === "-or") { const l = await evalNode(n.left, scope); return truthy(l) ? true : truthy(await evalNode(n.right, scope)); }
        if (n.op === "-xor") return truthy(await evalNode(n.left, scope)) !== truthy(await evalNode(n.right, scope));
        const l = await evalNode(n.left, scope), r = await evalNode(n.right, scope);
        try { return await binop(n.op, l, r); } catch (e) { if (e instanceof PSThrow && e.line === undefined) e.line = n.line; throw e; }
      }
      case "assign": return assign(n, scope);
      case "incr": { const cur = toNumber(await evalNode(n.target, scope)); const nv = cur + n.d; await assign({ target: n.target, op: "=", value: { t: "num", v: nv } }, scope); return n.pre ? nv : cur; }
      case "index": {
        const obj = await evalNode(n.obj, scope), idx = await evalNode(n.idx, scope);
        if (obj === null || obj === undefined) return null;
        if (Array.isArray(obj)) { if (Array.isArray(idx)) return idx.map((i) => obj[i < 0 ? obj.length + i : i]); const i = idx < 0 ? obj.length + idx : idx; return obj[i] === undefined ? null : obj[i]; }
        if (obj instanceof PSHash) return obj.get(idx) ?? null;
        if (typeof obj === "string") { const i = toNumber(idx); return obj[i < 0 ? obj.length + i : i] ?? null; }
        throw err("Cannot index into an object of this type.");
      }
      case "member": { const obj = await evalNode(n.obj, scope); const name = n.name.t === "str" ? n.name.v : toStr(await evalNode(n.name, scope)); return getMember(obj, name, n.line); }
      case "method": { const obj = await evalNode(n.obj, scope); const name = n.name.t === "str" ? n.name.v : toStr(await evalNode(n.name, scope)); const args = []; for (const a of n.args) args.push(await evalNode(a, scope)); try { return await callMethod(obj, name, args, scope); } catch (e) { if (e instanceof PSThrow && e.line === undefined) e.line = n.line; throw e; } }
      case "static": {
        const key = typeAliases[lc(n.type)] || lc(n.type).replace(/^system\./, ""), tbl = statics[key];
        if (!tbl) throw err(`Unable to find type [${n.type}].`);
        const m = tbl[lc(n.name)]; if (m === undefined) throw err(`Static member '${n.name}' not found on type [${n.type}].`);
        if (n.args === null) return typeof m === "function" && key !== "math" ? m() : m;
        const args = []; for (const a of n.args) args.push(await evalNode(a, scope)); return m(...args);
      }
      case "pipe": return runPipeline(n.stages, scope);
      case "cmd": return runCommand(n, [], scope, false);
      case "call": { const t = await evalNode(n.target, scope); if (t instanceof ScriptBlock) return callFunction({ params: null, body: t.body, scope: t.scope }, n.args, undefined, scope); return runCommand({ name: toStr(t), args: n.args, line: n.line }, [], scope, false); }
    }
    throw err(`Unsupported syntax: ${n.t}`);
  }

  async function runPipeline(stages, scope) {
    let items = [];
    for (let i = 0; i < stages.length; i++) {
      const st = stages[i];
      if (st.t === "cmd") items = asArray(await runCommand(st, items, scope, i > 0, true));
      else if (i === 0) items = asArray(await evalNode(st, scope));
      else { const v = await evalNode(st, scope); items = asArray(v); }
    }
    return items;
  }

  /* ---- commands ---- */
  const BUILTIN = {};
  const defCmd = (name, spec, fn) => { BUILTIN[name] = { switches: new Set((spec.sw || []).map(lc)), params: (spec.p || []).map(lc), fn }; };
  async function bind(def, argTokens, scope) {
    const named = {}, pos = [];
    for (let i = 0; i < argTokens.length; i++) {
      const a = argTokens[i];
      if (a.redirect) continue;
      if (a.param !== undefined) {
        const p = lc(a.param), all = [...def.switches, ...def.params];
        const full = all.includes(p) ? p : all.filter((x) => x.startsWith(p)).sort((x, y) => x.length - y.length)[0];
        if (!full) throw err(`A parameter cannot be found that matches parameter name '${a.param}'.`);
        if (def.switches.has(full)) named[full] = a.value !== undefined ? truthy(await evalNode(a.value, scope)) : true;
        else { const nxt = a.value !== undefined ? a.value : argTokens[++i]?.value; if (nxt === undefined) throw err(`Missing an argument for parameter '${a.param}'.`); named[full] = await evalNode(nxt, scope); }
      } else pos.push(await evalNode(a.value, scope));
    }
    return { named, pos };
  }
  async function runCommand(node, input, scope, piped, inPipeline) {
    const name = node.name, key = lc(name), ln = node.line;
    const redirs = node.args.filter((a) => a.redirect);
    let result;
    try {
      const fn = functions.get(key);
      if (fn) result = await callFunction(fn, node.args.filter((a) => !a.redirect), piped ? input : undefined, scope);
      else {
        const real = ALIASES[key] || key, b = BUILTIN[real];
        if (b) { const { named, pos } = await bind(b, node.args, scope); result = await b.fn({ named, pos, input: piped ? input : null, piped, scope }); }
        else if (/\.ps1$/i.test(name) && getFile(name)) { result = await runScriptFile(getFile(name), node.args, scope); }
        else throw err(`The term '${name}' is not recognized as a name of a cmdlet, function, script file, or executable program.\nCheck the spelling of the name, or if a path was included, verify that the path is correct and try again.`);
      }
    } catch (e) { if (e instanceof PSThrow && e.line === undefined) e.line = ln; throw e; }
    for (const r of redirs) { if (/^2>/.test(r.redirect) || /&/.test(r.redirect)) continue; if (r.to && lc(r.to) !== "$null") { writeFile(r.to, renderOutput(asArray(result)), />>/.test(r.redirect)); result = []; } else if (lc(r.to) === "$null") result = []; }
    return result === undefined ? [] : result;
  }
  async function runScriptFile(file, argTokens, scope) {
    const vals = []; for (const a of argTokens) if (a.value !== undefined) vals.push(await evalNode(a.value, scope));
    const prog = new Parser(file.text).program(); const sc = new Scope(globalScope); sc.vars.set("args", vals); const out = [];
    try { await execBlock(prog, sc, out); } catch (e) { if (!(e instanceof ReturnEx)) throw e; emit(out, e.v); }
    return out;
  }

  /* ---- cmdlets ---- */
  const hostWrite = (s) => io.out(s);
  const prop = (v, name) => getMember(v, name);
  const sel = async (it, p) => (p instanceof ScriptBlock ? invokeBlock(p, [], it) : prop(it, toStr(p)));
  defCmd("write-host", { sw: ["NoNewline"], p: ["ForegroundColor", "BackgroundColor", "Separator", "Object"] }, async ({ named, pos }) => {
    const text = pos.length ? pos.flatMap((p) => (Array.isArray(p) ? p.map(toStr) : [toStr(p)])).join(toStr(named.separator ?? " ")) : named.object !== undefined ? toStr(named.object) : "";
    const fg = ANSI[lc(named.foregroundcolor || "")], bg = ANSI[lc(named.backgroundcolor || "")];
    hostWrite((fg || bg ? `\x1b[${[fg, bg ? bg + 10 : null].filter(Boolean).join(";")}m${text}\x1b[0m` : text) + (named.nonewline ? "" : "\n")); return [];
  });
  defCmd("write-output", { p: ["InputObject"], sw: ["NoEnumerate"] }, async ({ named, pos, input }) => (pos.length ? pos.flatMap((p) => asArray(p)) : named.inputobject !== undefined ? asArray(named.inputobject) : input || []));
  defCmd("write-error", { p: ["Message", "Category", "ErrorId"], sw: [] }, async ({ named, pos }) => { io.err(toStr(pos[0] ?? named.message) + "\n"); lastOk = false; return []; });
  defCmd("write-warning", { p: ["Message"] }, async ({ named, pos }) => { hostWrite(`\x1b[93mWARNING: ${toStr(pos[0] ?? named.message)}\x1b[0m\n`); return []; });
  for (const n of ["write-verbose", "write-debug", "write-information", "write-progress"]) defCmd(n, { p: ["Message", "Activity", "Status", "PercentComplete"] }, async () => []);
  defCmd("read-host", { p: ["Prompt"], sw: ["AsSecureString"] }, async ({ named, pos }) => { const v = await io.input(toStr(pos[0] ?? named.prompt ?? "")); return v == null ? "" : v; });
  defCmd("out-null", {}, async () => []);
  defCmd("out-host", { p: ["InputObject"] }, async ({ input }) => { hostWrite(renderOutput(input || [])); return []; });
  defCmd("out-string", { sw: ["Stream"], p: ["Width"] }, async ({ input }) => renderOutput(input || []).replace(/\n$/, ""));
  defCmd("clear-host", {}, async () => { hostWrite("\x1b[2J\x1b[3J\x1b[H"); return []; });
  defCmd("start-sleep", { p: ["Seconds", "Milliseconds"] }, async ({ named, pos }) => { const ms = named.milliseconds !== undefined ? toNumber(named.milliseconds) : toNumber(pos[0] ?? named.seconds ?? 0) * 1000; await new Promise((r) => setTimeout(r, Math.min(Math.max(ms, 0), 3000))); return []; });
  defCmd("foreach-object", { p: ["Process", "Begin", "End", "MemberName"], sw: [] }, async ({ named, pos, input }) => {
    const out = [], blocks = pos.filter((p) => p instanceof ScriptBlock), proc = named.process || blocks[blocks.length > 1 ? 1 : 0];
    if (named.begin) await invokeBlock(named.begin, [], undefined, null, out);
    if (typeof pos[0] === "string" && !(pos[0] instanceof ScriptBlock) && !proc) { for (const it of input || []) emit(out, getMember(it, pos[0])); return out; }
    if (named.membername) { for (const it of input || []) emit(out, getMember(it, toStr(named.membername))); return out; }
    for (const it of input || []) { try { await invokeBlock(proc, [], it, null, out); } catch (e) { if (e instanceof ContinueEx) continue; if (e instanceof BreakEx) break; throw e; } }
    if (named.end) await invokeBlock(named.end, [], undefined, null, out);
    return out;
  });
  defCmd("where-object", { p: ["Property", "Value", "FilterScript"], sw: ["EQ", "NE", "GT", "LT", "GE", "LE", "Like", "Match", "Contains", "In", "Not"] }, async ({ named, pos, input }) => {
    const out = [], block = pos.find((p) => p instanceof ScriptBlock) || named.filterscript;
    for (const it of input || []) {
      let keep;
      if (block) keep = truthy(await invokeBlock(block, [], it));
      else { const l = prop(it, toStr(pos[0] ?? named.property)), r = named.value ?? pos[1]; const op = ["eq", "ne", "gt", "lt", "ge", "le", "like", "match", "contains", "in"].find((o) => named[o]); keep = op ? truthy(await binop("-" + op, l, r ?? named[op] !== true ? (r ?? named[op]) : r)) : truthy(l); }
      if (keep) out.push(it);
    }
    return out;
  });
  defCmd("select-object", { p: ["Property", "First", "Last", "Skip", "ExpandProperty"], sw: ["Unique"] }, async ({ named, pos, input }) => {
    let items = [...(input || [])];
    if (named.unique) { const seen = new Set(); items = items.filter((x) => { const k = JSON.stringify(x instanceof PSHash ? x.keys().map((kk) => x.get(kk)) : x); if (seen.has(k)) return false; seen.add(k); return true; }); }
    if (named.skip !== undefined) items = items.slice(toNumber(named.skip));
    if (named.first !== undefined) items = items.slice(0, toNumber(named.first));
    if (named.last !== undefined) items = items.slice(-toNumber(named.last));
    const props = named.property !== undefined ? asArray(named.property) : pos.flatMap((p) => asArray(p));
    if (named.expandproperty !== undefined) return items.flatMap((it) => asArray(getMember(it, toStr(named.expandproperty))));
    if (!props.length) return items;
    const out = [];
    for (const it of items) {
      const o = new PSObj();
      for (const p of props) {
        if (p instanceof PSHash) { const name = p.get("n") ?? p.get("name") ?? p.get("label"), ex = p.get("e") ?? p.get("expression"); o.set(toStr(name), ex instanceof ScriptBlock ? await invokeBlock(ex, [], it) : prop(it, toStr(ex))); }
        else if (toStr(p).includes("*")) { const re = wildRe(toStr(p)); for (const k of it instanceof PSHash ? it.keys() : []) if (re.test(k)) o.set(k, it.get(k)); }
        else o.set(toStr(p), prop(it, toStr(p)));
      }
      out.push(o);
    }
    return out;
  });
  defCmd("sort-object", { p: ["Property"], sw: ["Descending", "Unique", "CaseSensitive"] }, async ({ named, pos, input }) => {
    const props = asArray(named.property !== undefined ? named.property : pos[0]);
    const keyed = []; for (const it of input || []) { const ks = []; for (const p of props.length ? props : [null]) ks.push(p === null ? it : p instanceof PSHash ? await sel(it, p.get("e") ?? p.get("expression")) : await sel(it, p)); keyed.push([ks, it]); }
    keyed.sort((a, b) => { for (let i = 0; i < a[0].length; i++) { let c = isNum(a[0][i]) && isNum(b[0][i]) ? a[0][i] - b[0][i] : psCompare(a[0][i], b[0][i]); if (c) return named.descending ? -c : c; } return 0; });
    let r = keyed.map((k) => k[1]); if (named.unique) r = r.filter((x, i) => i === 0 || !psEquals(x, r[i - 1])); return r;
  });
  defCmd("group-object", { p: ["Property"], sw: ["NoElement", "AsHashTable"] }, async ({ named, pos, input }) => {
    const groups = new Map(); const p = named.property !== undefined ? named.property : pos[0];
    for (const it of input || []) { const k = p === undefined ? toStr(it) : toStr(await sel(it, p)); const kk = k.toLowerCase(); if (!groups.has(kk)) groups.set(kk, { name: k, items: [] }); groups.get(kk).items.push(it); }
    return [...groups.values()].map((g) => { const o = new PSObj(); o.set("Count", g.items.length); o.set("Name", g.name); o.set("Group", g.items); return o; });
  });
  defCmd("measure-object", { p: ["Property"], sw: ["Sum", "Average", "Maximum", "Minimum", "Line", "Word", "Character"] }, async ({ named, pos, input }) => {
    const p = named.property !== undefined ? named.property : pos[0]; const vals = []; for (const it of input || []) vals.push(p === undefined ? it : await sel(it, p));
    const nums = named.sum || named.average || named.maximum || named.minimum ? vals.filter((v) => v !== null && v !== undefined).map((v) => toNumber(v)) : []; const o = new PSObj(); o.set("Count", vals.length);
    if (named.average) o.set("Average", nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null);
    if (named.sum) o.set("Sum", nums.reduce((a, b) => a + b, 0));
    if (named.maximum) o.set("Maximum", nums.length ? Math.max(...nums) : null);
    if (named.minimum) o.set("Minimum", nums.length ? Math.min(...nums) : null);
    if (named.property !== undefined || pos[0] !== undefined) o.set("Property", toStr(p));
    return o;
  });
  defCmd("format-table", { p: ["Property"], sw: ["AutoSize", "Wrap", "HideTableHeaders"] }, async ({ named, pos, input }) => { const items = input || []; if (!items.length) return []; const cols = asArray(named.property ?? pos[0] ?? null).filter((c) => c !== null).map(toStr); hostWrite(formatTable(items.map((i) => (i instanceof PSHash ? i : typeof i === "object" ? i : { Value: i })), cols.length ? cols : undefined)); return []; });
  defCmd("format-list", { p: ["Property"] }, async ({ input }) => { hostWrite(formatList(input || [])); return []; });
  defCmd("get-date", { p: ["Format", "Date", "UFormat"], sw: [] }, async ({ named, pos }) => { const d = pos[0] instanceof Date ? pos[0] : pos[0] !== undefined ? new Date(toStr(pos[0])) : named.date ? new Date(toStr(named.date)) : new Date(); return named.format ? formatDate(d, toStr(named.format)) : d; });
  defCmd("get-random", { p: ["Minimum", "Maximum", "InputObject", "Count"] }, async ({ named, pos, input }) => {
    const pool = input && input.length ? input : named.inputobject !== undefined ? asArray(named.inputobject) : null;
    if (pool) { const c = named.count !== undefined ? toNumber(named.count) : 1; const a = [...pool], o = []; for (let i = 0; i < c && a.length; i++) o.push(a.splice(Math.floor(Math.random() * a.length), 1)[0]); return c === 1 ? o[0] : o; }
    const lo = named.minimum !== undefined ? toNumber(named.minimum) : 0, hi = named.maximum !== undefined ? toNumber(named.maximum) : pos[0] !== undefined ? toNumber(pos[0]) : 2147483647; return lo + Math.floor(Math.random() * (hi - lo));
  });
  defCmd("get-content", { p: ["Path", "TotalCount", "Tail", "Head"], sw: ["Raw"] }, async ({ named, pos }) => { const p = toStr(pos[0] ?? named.path); const f = getFile(p); if (!f) throw err(`Cannot find path '${winPath(resolve(p))}' because it does not exist.`); if (named.raw) return f.text; let l = f.text.replace(/\r/g, "").split("\n"); if (l[l.length - 1] === "") l.pop(); if (named.totalcount !== undefined || named.head !== undefined) l = l.slice(0, toNumber(named.totalcount ?? named.head)); if (named.tail !== undefined) l = l.slice(-toNumber(named.tail)); return l; });
  const contentText = (v) => asArray(v).map(toStr).join("\n") + "\n";
  defCmd("set-content", { p: ["Path", "Value"], sw: ["NoNewline"] }, async ({ named, pos, input }) => { writeFile(toStr(pos[0] ?? named.path), contentText(named.value ?? pos[1] ?? input), false); return []; });
  defCmd("add-content", { p: ["Path", "Value"], sw: [] }, async ({ named, pos, input }) => { writeFile(toStr(pos[0] ?? named.path), contentText(named.value ?? pos[1] ?? input), true); return []; });
  defCmd("out-file", { p: ["FilePath", "Encoding"], sw: ["Append", "NoNewline"] }, async ({ named, pos, input }) => { writeFile(toStr(pos[0] ?? named.filepath), renderOutput(input || []), !!named.append); return []; });
  defCmd("test-path", { p: ["Path"], sw: ["PathType"] }, async ({ named, pos }) => { const p = toStr(pos[0] ?? named.path); return !!getFile(p) || dirs.has(resolve(p).toLowerCase()); });
  defCmd("remove-item", { p: ["Path"], sw: ["Recurse", "Force"] }, async ({ named, pos }) => { const p = resolve(toStr(pos[0] ?? named.path)); if (!fs.delete(p.toLowerCase()) && !dirs.has(p.toLowerCase())) throw err(`Cannot find path '${winPath(p)}' because it does not exist.`); dirs.delete(p.toLowerCase()); for (const k of [...fs.keys()]) if (k.startsWith(p.toLowerCase() + "/")) fs.delete(k); return []; });
  defCmd("new-item", { p: ["Path", "ItemType", "Value", "Name"], sw: ["Force"] }, async ({ named, pos }) => { const p = toStr(pos[0] ?? named.path) + (named.name ? "/" + named.name : ""); if (/dir/i.test(toStr(named.itemtype))) { const r = resolve(p).split("/"); for (let i = 1; i <= r.length; i++) dirs.add(r.slice(0, i).join("/").toLowerCase()); } else writeFile(p, named.value !== undefined ? toStr(named.value) : "", false); return []; });
  defCmd("copy-item", { p: ["Path", "Destination"], sw: [] }, async ({ named, pos }) => { const f = getFile(toStr(pos[0] ?? named.path)); if (!f) throw err("Cannot find the source path."); writeFile(toStr(pos[1] ?? named.destination), f.text, false); return []; });
  defCmd("move-item", { p: ["Path", "Destination"], sw: [] }, async ({ named, pos }) => { const src = toStr(pos[0] ?? named.path), f = getFile(src); if (!f) throw err("Cannot find the source path."); writeFile(toStr(pos[1] ?? named.destination), f.text, false); fs.delete(resolve(src).toLowerCase()); return []; });
  defCmd("get-childitem", { p: ["Path", "Filter"], sw: ["Recurse", "Name", "File", "Directory"] }, async ({ named, pos }) => {
    let target = toStr(pos[0] ?? named.path ?? "."), pat = named.filter ? toStr(named.filter) : null;
    if (/[*?]/.test(target)) { const k = Math.max(target.lastIndexOf("\\"), target.lastIndexOf("/")); pat = target.slice(k + 1); target = k < 0 ? "." : target.slice(0, k); }
    const dir = resolve(target), pre = dir ? dir.toLowerCase() + "/" : "", out = [], re = pat ? wildRe(pat) : null;
    const items = []; for (const [k, f] of fs) if (k.startsWith(pre)) { const rest = f.path.slice(pre.length); if (named.recurse || !rest.includes("/")) items.push({ name: named.recurse ? rest : rest, f }); }
    for (const it of items.sort((a, b) => a.name.localeCompare(b.name))) { const nm = it.name.split("/").pop(); if (re && !re.test(nm)) continue; out.push(named.name ? it.name : { __file: true, Mode: "-a----", LastWriteTime: "", Length: it.f.text.length, Name: nm, FullName: winPath(it.f.path) }); }
    return out;
  });
  defCmd("get-location", {}, async () => winPath(cwd));
  defCmd("set-location", { p: ["Path"] }, async ({ named, pos }) => { const r = resolve(toStr(pos[0] ?? named.path)); if (r && !dirs.has(r.toLowerCase())) throw err(`Cannot find path '${winPath(r)}' because it does not exist.`); cwd = r; return []; });
  defCmd("join-path", { p: ["Path", "ChildPath"] }, async ({ named, pos }) => toStr(pos[0] ?? named.path).replace(/[\\/]+$/, "") + "\\" + toStr(pos[1] ?? named.childpath));
  defCmd("split-path", { p: ["Path"], sw: ["Leaf", "Parent"] }, async ({ named, pos }) => { const p = toStr(pos[0] ?? named.path), i = Math.max(p.lastIndexOf("\\"), p.lastIndexOf("/")); return named.leaf ? p.slice(i + 1) : p.slice(0, Math.max(i, 0)); });
  defCmd("get-variable", { p: ["Name"], sw: ["ValueOnly"] }, async ({ named, pos, scope }) => lookupVar(toStr(pos[0] ?? named.name), scope));
  defCmd("set-variable", { p: ["Name", "Value"] }, async ({ named, pos, scope }) => { setVar(toStr(pos[0] ?? named.name), pos[1] ?? named.value, scope); return []; });
  defCmd("get-member", {}, async ({ input }) => { const v = (input || [])[0]; return v instanceof PSHash ? v.keys() : []; });
  defCmd("invoke-expression", { p: ["Command"] }, async ({ named, pos, scope }) => { const prog = new Parser(toStr(pos[0] ?? named.command)).program(); const o = []; await execBlock(prog, scope, o); return o; });
  defCmd("tee-object", { p: ["FilePath", "Variable"] }, async ({ named, pos, input, scope }) => { if (named.variable) setVar(toStr(named.variable), collapse(input || []), scope); if (named.filepath || pos[0]) writeFile(toStr(pos[0] ?? named.filepath), renderOutput(input || []), false); return input || []; });
  defCmd("convertto-json", { p: ["Depth", "InputObject"], sw: ["Compress"] }, async ({ named, pos, input }) => {
    const val = input && input.length ? collapse(input) : pos[0] ?? named.inputobject;
    const conv = (v) => (v instanceof PSHash ? Object.fromEntries(v.keys().map((k) => [k, conv(v.get(k))])) : Array.isArray(v) ? v.map(conv) : v instanceof Date ? v.toISOString() : v instanceof ScriptBlock ? v.text : v);
    return named.compress ? JSON.stringify(conv(val)) : JSON.stringify(conv(val), null, 4).replace(/^( +)"([^"]+)":/gm, "$1\"$2\":");
  });
  defCmd("convertfrom-json", { p: ["InputObject"] }, async ({ named, pos, input }) => {
    const conv = (v) => (Array.isArray(v) ? v.map(conv) : v && typeof v === "object" ? (() => { const o = new PSObj(); for (const [k, x] of Object.entries(v)) o.set(k, conv(x)); return o; })() : v);
    try { return conv(JSON.parse((input && input.length ? input.map(toStr).join("\n") : toStr(pos[0] ?? named.inputobject)))); } catch (e) { throw err("Conversion from JSON failed with error: " + e.message); }
  });
  defCmd("convertto-csv", { sw: ["NoTypeInformation"] }, async ({ input }) => { const rows = input || []; if (!rows.length) return []; const cols = rows[0] instanceof PSHash ? rows[0].keys() : Object.keys(rows[0]); const q = (x) => `"${toStr(x).replace(/"/g, '""')}"`; return [cols.map(q).join(","), ...rows.map((r) => cols.map((c) => q(r instanceof PSHash ? r.get(c) : r[c])).join(","))]; });
  defCmd("new-object", { p: ["TypeName", "ArgumentList"] }, async ({ named, pos }) => { const t = lc(toStr(pos[0] ?? named.typename)); if (/arraylist|list/.test(t)) return []; if (/hashtable/.test(t)) return new PSHash(); if (/pscustomobject/.test(t)) return new PSObj(); if (/stringbuilder/.test(t)) return []; throw err(`Cannot find type [${pos[0]}]: verify that the assembly containing this type is loaded.`); });
  defCmd("get-process", {}, async () => []);
  defCmd("get-help", {}, async () => { hostWrite("Get-Help is not available here. Dexna's PowerShell runs scripts: see Help > Languages and Snippets.\n"); return []; });
  defCmd("get-command", { p: ["Name"] }, async ({ named, pos }) => { const n = lc(toStr(pos[0] ?? named.name ?? "")); if (functions.has(n) || BUILTIN[ALIASES[n] || n]) return n; throw err(`The term '${n}' is not recognized as a name of a cmdlet, function, script file, or executable program.`); });
  defCmd("test-connection", {}, async () => true);
  defCmd("exit", {}, async () => { throw new ExitEx(0); });

  /* ---- run ---- */
  const main = getFile(entry) || { path: norm(entry), text: files[entry] ?? "" };
  let code = 0;
  const flush = (items) => { const t = renderOutput(items); if (t) io.out(t); };
  try {
    const prog = new Parser(main.text).program();
    const sc = new Scope(globalScope); sc.vars.set("args", args);
    // top-level output is printed as it is produced, statement by statement
    for (const st of prog) {
      const out = [];
      try { await execStmt(st, sc, out); flush(out); lastOk = true; }
      catch (e) {
        flush(out);
        if (e instanceof ExitEx) throw e;
        if (e instanceof PSThrow) {
          const msg = e.value instanceof PSHash ? toStr(e.value) : toStr(e.value);
          io.err(`${msg}\nAt ${main.path.split("/").pop()}:${e.line || st.line}\n`); lastOk = false; throw new ExitEx(1);
        } else if (e instanceof BreakEx || e instanceof ContinueEx) { /* outside a loop */ }
        else if (e instanceof ReturnEx) { flush(asArray(e.v)); break; }
        else throw e;
      }
    }
  } catch (e) {
    if (e instanceof ExitEx) return e.code;
    if (e instanceof PSThrow) { io.err(`${toStr(e.value)}\n`); return 1; }
    throw e;
  }
  return code;
}

export { Parser as PSParser };
