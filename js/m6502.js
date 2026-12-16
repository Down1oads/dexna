// 6502 assembly: a two-pass assembler and an emulated machine that runs in the preview.
//
// The machine: 64 KB of memory, programs load at $0600 (or the first .org), a 32×32 screen of
// 16 colors at $0200-$05FF (one byte per pixel, row by row), $FE gives a new random byte on every
// read, $FF holds the code of the last key pressed, and a byte written to $F001 is printed as a
// character. BRK stops the program.

/* ---------------- the instruction set ---------------- */
const ALU = { imm: 8, zp: 4, zpx: 0x14, abs: 0x0c, absx: 0x1c, absy: 0x18, indx: 0, indy: 0x10 };
const alu = (base, skip = []) => Object.fromEntries(Object.entries(ALU).filter(([m]) => !skip.includes(m)).map(([m, o]) => [m, base + o]));
const shift = (base) => ({ acc: base + 0x0a, zp: base + 0x06, zpx: base + 0x16, abs: base + 0x0e, absx: base + 0x1e });
export const OPCODES = {
  ORA: alu(0x01), AND: alu(0x21), EOR: alu(0x41), ADC: alu(0x61), STA: alu(0x81, ["imm"]), LDA: alu(0xa1), CMP: alu(0xc1), SBC: alu(0xe1),
  ASL: shift(0x00), ROL: shift(0x20), LSR: shift(0x40), ROR: shift(0x60),
  BIT: { zp: 0x24, abs: 0x2c },
  BPL: { rel: 0x10 }, BMI: { rel: 0x30 }, BVC: { rel: 0x50 }, BVS: { rel: 0x70 }, BCC: { rel: 0x90 }, BCS: { rel: 0xb0 }, BNE: { rel: 0xd0 }, BEQ: { rel: 0xf0 },
  BRK: { imp: 0x00 }, JSR: { abs: 0x20 }, RTI: { imp: 0x40 }, RTS: { imp: 0x60 }, JMP: { abs: 0x4c, ind: 0x6c },
  CPX: { imm: 0xe0, zp: 0xe4, abs: 0xec }, CPY: { imm: 0xc0, zp: 0xc4, abs: 0xcc },
  DEC: { zp: 0xc6, zpx: 0xd6, abs: 0xce, absx: 0xde }, INC: { zp: 0xe6, zpx: 0xf6, abs: 0xee, absx: 0xfe },
  LDX: { imm: 0xa2, zp: 0xa6, zpy: 0xb6, abs: 0xae, absy: 0xbe }, LDY: { imm: 0xa0, zp: 0xa4, zpx: 0xb4, abs: 0xac, absx: 0xbc },
  STX: { zp: 0x86, zpy: 0x96, abs: 0x8e }, STY: { zp: 0x84, zpx: 0x94, abs: 0x8c },
  CLC: { imp: 0x18 }, SEC: { imp: 0x38 }, CLI: { imp: 0x58 }, SEI: { imp: 0x78 }, CLV: { imp: 0xb8 }, CLD: { imp: 0xd8 }, SED: { imp: 0xf8 },
  DEX: { imp: 0xca }, DEY: { imp: 0x88 }, INX: { imp: 0xe8 }, INY: { imp: 0xc8 }, NOP: { imp: 0xea },
  PHA: { imp: 0x48 }, PHP: { imp: 0x08 }, PLA: { imp: 0x68 }, PLP: { imp: 0x28 },
  TAX: { imp: 0xaa }, TAY: { imp: 0xa8 }, TSX: { imp: 0xba }, TXA: { imp: 0x8a }, TXS: { imp: 0x9a }, TYA: { imp: 0x98 },
};
/** opcode byte -> [mnemonic, mode] */
export const OPTABLE = (() => {
  const t = new Array(256).fill(null);
  for (const [mn, modes] of Object.entries(OPCODES)) for (const [mode, op] of Object.entries(modes)) t[op] = [mn, mode];
  return t;
})();
const SIZE = { imp: 1, acc: 1, imm: 2, zp: 2, zpx: 2, zpy: 2, rel: 2, abs: 3, absx: 3, absy: 3, ind: 3, indx: 2, indy: 2 };
const ZP_OF = { abs: "zp", absx: "zpx", absy: "zpy" };

/* ---------------- the CPU (self-contained, so the preview page can carry its source) ---------------- */
export class CPU6502 {
  constructor(mem, table, io) { this.m = mem; this.t = table; this.io = io || {}; this.reset(0x0600); }
  reset(pc) { this.a = 0; this.x = 0; this.y = 0; this.sp = 0xff; this.p = 0x30; this.pc = pc & 0xffff; this.count = 0; this.halted = false; this.error = null; }
  rd(a) { a &= 0xffff; const r = this.io.read && this.io.read(a); return r === undefined ? this.m[a] : r; }
  wr(a, v) { a &= 0xffff; v &= 0xff; this.m[a] = v; if (this.io.write) this.io.write(a, v); }
  push(v) { this.m[0x100 | this.sp] = v & 0xff; this.sp = (this.sp - 1) & 0xff; }
  pull() { this.sp = (this.sp + 1) & 0xff; return this.m[0x100 | this.sp]; }
  nz(v) { v &= 0xff; this.p = (this.p & 0x7d) | (v & 0x80) | (v ? 0 : 2); return v; }
  flag(bit, on) { this.p = on ? this.p | bit : this.p & ~bit; }
  step() {
    if (this.halted) return false;
    const at = this.pc, op = this.rd(at), d = this.t[op];
    if (!d) { this.halted = true; this.error = "Unknown instruction $" + op.toString(16).padStart(2, "0").toUpperCase() + " at $" + at.toString(16).padStart(4, "0").toUpperCase(); return false; }
    const mn = d[0], mode = d[1];
    let pc = (at + 1) & 0xffff, addr = 0;
    const w = (a) => this.rd(a) | (this.rd((a + 1) & 0xffff) << 8);
    switch (mode) {
      case "imm": addr = pc; pc++; break;
      case "zp": addr = this.rd(pc++); break;
      case "zpx": addr = (this.rd(pc++) + this.x) & 0xff; break;
      case "zpy": addr = (this.rd(pc++) + this.y) & 0xff; break;
      case "abs": addr = w(pc); pc += 2; break;
      case "absx": addr = (w(pc) + this.x) & 0xffff; pc += 2; break;
      case "absy": addr = (w(pc) + this.y) & 0xffff; pc += 2; break;
      case "ind": { const ptr = w(pc); pc += 2; addr = this.rd(ptr) | (this.rd((ptr & 0xff00) | ((ptr + 1) & 0xff)) << 8); break; }
      case "indx": { const z = (this.rd(pc++) + this.x) & 0xff; addr = this.rd(z) | (this.rd((z + 1) & 0xff) << 8); break; }
      case "indy": { const z = this.rd(pc++); addr = ((this.rd(z) | (this.rd((z + 1) & 0xff) << 8)) + this.y) & 0xffff; break; }
      case "rel": { let o = this.rd(pc++); if (o & 0x80) o -= 256; addr = (pc + o) & 0xffff; break; }
    }
    this.pc = pc & 0xffff;
    this.count++;
    const C = this.p & 1;
    const val = () => this.rd(addr);
    const rmw = (f) => { if (mode === "acc") this.a = this.nz(f(this.a)); else this.wr(addr, this.nz(f(this.rd(addr)))); };
    const branch = (c) => { if (c) this.pc = addr; };
    const cmp = (r) => { const m = val(); this.flag(1, r >= m); this.nz(r - m); };
    const adc = (m) => {
      const a = this.a;
      if (this.p & 8) {
        let lo = (a & 15) + (m & 15) + C, hi = (a >> 4) + (m >> 4);
        if (lo > 9) { lo += 6; }
        if (lo > 15) hi++;
        this.flag(2, ((a + m + C) & 0xff) === 0);
        this.flag(0x80, hi & 8); this.flag(0x40, (~(a ^ m) & (a ^ (hi << 4)) & 0x80));
        if (hi > 9) hi += 6;
        this.flag(1, hi > 15);
        this.a = ((hi << 4) | (lo & 15)) & 0xff;
        return;
      }
      const s = a + m + C;
      this.flag(0x40, ~(a ^ m) & (a ^ s) & 0x80);
      this.flag(1, s > 0xff);
      this.a = this.nz(s);
    };
    const sbc = (m) => {
      if (this.p & 8) {
        const a = this.a, s = a - m - (1 - C);
        let lo = (a & 15) - (m & 15) - (1 - C), hi = (a >> 4) - (m >> 4);
        if (lo < 0) { lo -= 6; hi--; }
        if (hi < 0) hi -= 6;
        this.flag(1, s >= 0); this.flag(0x40, (a ^ m) & (a ^ s) & 0x80); this.nz(s);
        this.a = ((hi << 4) | (lo & 15)) & 0xff;
        return;
      }
      adc(m ^ 0xff);
    };
    switch (mn) {
      case "LDA": this.a = this.nz(val()); break;
      case "LDX": this.x = this.nz(val()); break;
      case "LDY": this.y = this.nz(val()); break;
      case "STA": this.wr(addr, this.a); break;
      case "STX": this.wr(addr, this.x); break;
      case "STY": this.wr(addr, this.y); break;
      case "ADC": adc(val()); break;
      case "SBC": sbc(val()); break;
      case "AND": this.a = this.nz(this.a & val()); break;
      case "ORA": this.a = this.nz(this.a | val()); break;
      case "EOR": this.a = this.nz(this.a ^ val()); break;
      case "CMP": cmp(this.a); break;
      case "CPX": cmp(this.x); break;
      case "CPY": cmp(this.y); break;
      case "BIT": { const m = val(); this.flag(2, !(this.a & m)); this.p = (this.p & 0x3f) | (m & 0xc0); break; }
      case "ASL": rmw((v) => { this.flag(1, v & 0x80); return v << 1; }); break;
      case "LSR": rmw((v) => { this.flag(1, v & 1); return v >> 1; }); break;
      case "ROL": rmw((v) => { this.flag(1, v & 0x80); return (v << 1) | C; }); break;
      case "ROR": rmw((v) => { this.flag(1, v & 1); return (v >> 1) | (C << 7); }); break;
      case "INC": this.wr(addr, this.nz(val() + 1)); break;
      case "DEC": this.wr(addr, this.nz(val() - 1)); break;
      case "INX": this.x = this.nz(this.x + 1); break;
      case "INY": this.y = this.nz(this.y + 1); break;
      case "DEX": this.x = this.nz(this.x - 1); break;
      case "DEY": this.y = this.nz(this.y - 1); break;
      case "TAX": this.x = this.nz(this.a); break;
      case "TAY": this.y = this.nz(this.a); break;
      case "TXA": this.a = this.nz(this.x); break;
      case "TYA": this.a = this.nz(this.y); break;
      case "TSX": this.x = this.nz(this.sp); break;
      case "TXS": this.sp = this.x; break;
      case "PHA": this.push(this.a); break;
      case "PHP": this.push(this.p | 0x30); break;
      case "PLA": this.a = this.nz(this.pull()); break;
      case "PLP": this.p = (this.pull() & 0xef) | 0x20; break;
      case "BPL": branch(!(this.p & 0x80)); break;
      case "BMI": branch(this.p & 0x80); break;
      case "BVC": branch(!(this.p & 0x40)); break;
      case "BVS": branch(this.p & 0x40); break;
      case "BCC": branch(!C); break;
      case "BCS": branch(C); break;
      case "BNE": branch(!(this.p & 2)); break;
      case "BEQ": branch(this.p & 2); break;
      case "JMP": this.pc = addr; break;
      case "JSR": { const r = (this.pc - 1) & 0xffff; this.push(r >> 8); this.push(r); this.pc = addr; break; }
      case "RTS": { const lo = this.pull(); this.pc = (((this.pull() << 8) | lo) + 1) & 0xffff; break; }
      case "RTI": { this.p = (this.pull() & 0xef) | 0x20; const lo = this.pull(); this.pc = (this.pull() << 8) | lo; break; }
      case "BRK":
        if (this.io.brkInterrupt) { const r = (at + 2) & 0xffff; this.push(r >> 8); this.push(r); this.push(this.p | 0x30); this.p |= 4; this.pc = w(0xfffe); break; }
        this.halted = true; this.pc = (at + 1) & 0xffff; return false;
      case "CLC": this.p &= ~1; break;
      case "SEC": this.p |= 1; break;
      case "CLI": this.p &= ~4; break;
      case "SEI": this.p |= 4; break;
      case "CLV": this.p &= ~0x40; break;
      case "CLD": this.p &= ~8; break;
      case "SED": this.p |= 8; break;
      case "NOP": break;
    }
    return true;
  }
}

/* ---------------- the assembler ---------------- */
const hex = (n, w = 2) => "$" + n.toString(16).toUpperCase().padStart(w, "0");

/** Evaluate an expression. Unknown symbols give undefined (a forward reference in pass 1). */
function evalExpr(src, sym, pc) {
  const toks = [];
  const re = /\s*(\$[0-9a-fA-F]+|%[01]+|0x[0-9a-fA-F]+|\d+|'(?:\\.|[^'])'?|[A-Za-z_.@][\w.@]*|<<|>>|[-+*/&|^~<>()!])/y;
  let i = 0;
  src = src.trim();
  while (i < src.length) {
    re.lastIndex = i;
    const m = re.exec(src);
    if (!m) throw new Error(`I can't read "${src.slice(i)}"`);
    toks.push(m[1]); i = re.lastIndex;
    while (src[i] === " " || src[i] === "\t") i++;
  }
  let k = 0, unknown = false;
  const peek = () => toks[k];
  const prec = { "|": 1, "^": 2, "&": 3, "<<": 4, ">>": 4, "+": 5, "-": 5, "*": 6, "/": 6 };
  function primary() {
    const t = toks[k++];
    if (t === undefined) throw new Error("A value is missing");
    if (t === "(") { const v = expr(0); if (toks[k++] !== ")") throw new Error("A ) is missing"); return v; }
    if (t === "-") return -primary();
    if (t === "~") return ~primary() & 0xffff;
    if (t === "!") return primary() ? 0 : 1;
    if (t === "<") return primary() & 0xff;
    if (t === ">") return (primary() >> 8) & 0xff;
    if (t === "*") return pc;
    if (t[0] === "$") return parseInt(t.slice(1), 16);
    if (t.startsWith("0x")) return parseInt(t.slice(2), 16);
    if (t[0] === "%") return parseInt(t.slice(1), 2);
    if (/^\d/.test(t)) return parseInt(t, 10);
    if (t[0] === "'") { const c = t.slice(1).replace(/'$/, ""); return (c[0] === "\\" ? { n: 10, r: 13, t: 9, 0: 0 }[c[1]] ?? c.charCodeAt(1) : c.charCodeAt(0)) & 0xff; }
    const key = t.toUpperCase();
    if (sym.has(key)) return sym.get(key);
    unknown = true;
    return 0;
  }
  function expr(min) {
    let v = primary();
    for (;;) {
      const op = peek();
      const p = prec[op];
      if (!p || p < min) return v;
      k++;
      const r = expr(p + 1);
      switch (op) {
        case "+": v = v + r; break; case "-": v = v - r; break; case "*": v = v * r; break;
        case "/": if (!r && !unknown) throw new Error("Division by zero"); v = r ? Math.trunc(v / r) : 0; break;
        case "&": v &= r; break; case "|": v |= r; break; case "^": v ^= r; break;
        case "<<": v <<= r; break; case ">>": v >>= r; break;
      }
    }
  }
  const v = expr(0);
  if (k < toks.length) throw new Error(`Unexpected "${toks[k]}"`);
  return unknown ? undefined : v;
}

/** Split an operand list at commas that are outside quotes and parentheses. */
function splitArgs(s) {
  const out = []; let cur = "", q = null, depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { cur += c; if (c === "\\") cur += s[++i] ?? ""; else if (c === q) q = null; continue; }
    if (c === '"' || (c === "'" && s[i + 2] === "'")) { q = c; cur += c; continue; }
    if (c === "(") depth++; else if (c === ")") depth--;
    if (c === "," && !depth) { out.push(cur.trim()); cur = ""; continue; }
    cur += c;
  }
  if (cur.trim() || out.length) out.push(cur.trim());
  return out;
}
function stripComment(line) {
  let q = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === "\\") i++; else if (c === q) q = null; continue; }
    if (c === '"') q = c;
    else if (c === "'" && line[i + 2] === "'") { i += 2; }
    else if (c === ";") return line.slice(0, i);
  }
  return line;
}
const unquote = (s) => s.slice(1, -1).replace(/\\(.)/g, (_, c) => ({ n: "\n", r: "\r", t: "\t", 0: "\0" }[c] ?? c));

/** Classify an operand: [mode candidates, expression]. */
function operandMode(mn, arg) {
  if (!arg) return OPCODES[mn].acc !== undefined && OPCODES[mn].imp === undefined ? ["acc", null] : ["imp", null];
  if (/^a$/i.test(arg) && OPCODES[mn].acc !== undefined) return ["acc", null];
  if (arg[0] === "#") return ["imm", arg.slice(1)];
  let m;
  if ((m = /^\((.+),\s*x\s*\)$/i.exec(arg))) return ["indx", m[1]];
  if ((m = /^\((.+)\)\s*,\s*y$/i.exec(arg))) return ["indy", m[1]];
  if (mn === "JMP" && (m = /^\((.+)\)$/.exec(arg))) return ["ind", m[1]];
  if ((m = /^(.+),\s*x$/i.exec(arg))) return ["absx", m[1]];
  if ((m = /^(.+),\s*y$/i.exec(arg))) return ["absy", m[1]];
  if (OPCODES[mn].rel !== undefined) return ["rel", arg];
  return ["abs", arg];
}

/**
 * Assemble a program. Returns { mem (64 KB), start, size, lines: Map(addr -> source line),
 * symbols: {name: value}, listing: [{line, addr, bytes}], errors: [{line, message}] }.
 */
export function assemble(src) {
  const lines = src.replace(/\r/g, "").split("\n");
  const sym = new Map();
  const sizes = new Map(); // line index -> byte count decided in pass 1
  const modes = new Map(); // line index -> addressing mode decided in pass 1
  let errors = [], mem, listing, lineAt, start, used;
  for (let pass = 1; pass <= 2; pass++) {
    errors = []; listing = []; lineAt = new Map(); start = null; used = 0;
    mem = new Uint8Array(65536);
    let pc = 0x0600;
    const emit = (bytes, ln) => {
      if (start === null) start = pc;
      for (const b of bytes) { if (pass === 2) mem[pc & 0xffff] = b & 0xff; pc = (pc + 1) & 0xffff; }
      used += bytes.length;
      if (pass === 2 && bytes.length) listing.push({ line: ln + 1, addr: (pc - bytes.length) & 0xffff, bytes: bytes.map((b) => b & 0xff) });
    };
    const value = (expr, ln, { must = pass === 2 } = {}) => {
      const v = evalExpr(expr, sym, pc);
      if (v === undefined && must) throw new Error(`"${expr.trim()}" uses a name that is not defined`);
      return v;
    };
    for (let ln = 0; ln < lines.length; ln++) {
      let text = stripComment(lines[ln]).trim();
      if (!text) continue;
      try {
        // labels
        let m;
        while ((m = /^([A-Za-z_.@][\w.@]*):\s*/.exec(text))) {
          const name = m[1].toUpperCase();
          if (pass === 1 && sym.has(name) && OPCODES[name] === undefined) throw new Error(`The label ${m[1]} is defined twice`);
          sym.set(name, pc);
          text = text.slice(m[0].length);
        }
        if (!text) continue;
        // constants: NAME = value, define NAME value, NAME .equ value
        if ((m = /^define\s+([A-Za-z_][\w]*)\s+(.+)$/i.exec(text)) || (m = /^([A-Za-z_][\w]*)\s*(?:=|\.equ\b|\bequ\b)\s*(.+)$/i.exec(text))) {
          const v = value(m[2], ln, { must: false });
          if (v !== undefined) sym.set(m[1].toUpperCase(), v);
          else if (pass === 2) throw new Error(`"${m[2].trim()}" uses a name that is not defined`);
          continue;
        }
        if ((m = /^(?:\*\s*=|\.org\b|org\b)\s*(.+)$/i.exec(text))) { const v = value(m[1], ln, { must: true }); if (v === undefined) throw new Error(".org needs a value that is known at this point"); pc = v & 0xffff; continue; }
        const [, word, rest = ""] = /^(\S+)\s*(.*)$/.exec(text);
        const w = word.toLowerCase();
        if ([".byte", ".db", "dcb", ".byt", "db", ".text", ".ascii", ".asciiz", ".str"].includes(w)) {
          const bytes = [];
          for (const a of splitArgs(rest)) {
            if (a[0] === '"') bytes.push(...[...unquote(a)].map((c) => c.charCodeAt(0)));
            else { const v = value(a, ln); bytes.push(v ?? 0); if (pass === 2 && (v < -128 || v > 255)) throw new Error(`${a} does not fit in a byte`); }
          }
          if (w === ".asciiz") bytes.push(0);
          emit(bytes, ln); continue;
        }
        if ([".word", ".dw", "dw", ".addr"].includes(w)) {
          const bytes = [];
          for (const a of splitArgs(rest)) { const v = value(a, ln) ?? 0; bytes.push(v & 0xff, (v >> 8) & 0xff); }
          emit(bytes, ln); continue;
        }
        if ([".fill", ".ds", ".res", "ds"].includes(w)) {
          const [n, fill = "0"] = splitArgs(rest);
          const count = value(n, ln, { must: true });
          if (count === undefined || count < 0) throw new Error(`${word} needs a count that is known at this point`);
          emit(new Array(count).fill(value(fill, ln) ?? 0), ln); continue;
        }
        if (w === ".align") { const n = value(rest, ln, { must: true }); while (pc % n) emit([0], ln); continue; }
        if (w === ".end") break;
        const mn = word.toUpperCase();
        if (!OPCODES[mn]) throw new Error(`Unknown instruction ${word}`);
        let [mode, expr] = operandMode(mn, rest.trim());
        const ops = OPCODES[mn];
        let v = expr == null ? 0 : value(expr, ln);
        if (mode === "rel") {
          const target = v ?? pc;
          const off = target - (pc + 2);
          if (pass === 2 && (off < -128 || off > 127)) throw new Error(`The branch to ${expr} is too far (${off} bytes; a branch reaches -128 to 127). Jump with JMP instead.`);
          emit([ops.rel, off & 0xff], ln); lineAt.set(pc - 2 & 0xffff, ln + 1); continue;
        }
        if (pass === 1) {
          if (ZP_OF[mode] && ops[ZP_OF[mode]] !== undefined && v !== undefined && v >= 0 && v < 256) mode = ZP_OF[mode];
          if (ops[mode] === undefined && ZP_OF[mode] && ops[ZP_OF[mode]] !== undefined) mode = ZP_OF[mode];
          modes.set(ln, mode);
        } else mode = modes.get(ln) ?? mode;
        if (ops[mode] === undefined) throw new Error(`${mn} can't be used ${{ imm: "with #immediate values", acc: "on the accumulator", imp: "without an operand", absx: "with ,X", absy: "with ,Y", zpx: "with ,X", zpy: "with ,Y", indx: "with (zp,X)", indy: "with (zp),Y", ind: "with (indirect)", abs: "with an address", zp: "with a zero-page address" }[mode] || "this way"}`);
        const size = SIZE[mode];
        const val = v ?? 0;
        if (pass === 2) {
          if (size === 2 && mode !== "imm" && (val < 0 || val > 255)) throw new Error(`${expr} is not a zero-page address ($00-$FF)`);
          if (mode === "imm" && (val < -128 || val > 255)) throw new Error(`#${expr} does not fit in a byte`);
          if (size === 3 && (val < 0 || val > 0xffff)) throw new Error(`${expr} is outside memory`);
        }
        const at = pc;
        emit(size === 1 ? [ops[mode]] : size === 2 ? [ops[mode], val] : [ops[mode], val & 0xff, (val >> 8) & 0xff], ln);
        lineAt.set(at, ln + 1);
        sizes.set(ln, size);
      } catch (e) {
        errors.push({ line: ln + 1, message: e.message });
      }
    }
    if (pass === 1 && errors.length) break;
  }
  const symbols = {};
  for (const [k, v] of sym) symbols[k] = v;
  return { mem, start: start ?? 0x0600, size: used, lines: lineAt, symbols, listing, errors };
}

/** A disassembly of one instruction: { text, size }. */
export function disassemble(mem, addr) {
  const op = mem[addr & 0xffff], d = OPTABLE[op];
  if (!d) return { text: `.byte ${hex(op)}`, size: 1 };
  const [mn, mode] = d, b1 = mem[(addr + 1) & 0xffff], w = b1 | (mem[(addr + 2) & 0xffff] << 8);
  const arg = {
    imp: "", acc: "A", imm: `#${hex(b1)}`, zp: hex(b1), zpx: `${hex(b1)},X`, zpy: `${hex(b1)},Y`, abs: hex(w, 4), absx: `${hex(w, 4)},X`, absy: `${hex(w, 4)},Y`,
    ind: `(${hex(w, 4)})`, indx: `(${hex(b1)},X)`, indy: `(${hex(b1)}),Y`, rel: hex((addr + 2 + (b1 & 0x80 ? b1 - 256 : b1)) & 0xffff, 4),
  }[mode];
  return { text: arg ? `${mn} ${arg}` : mn, size: SIZE[mode] };
}

/* ---------------- the preview page ---------------- */
const PALETTE = ["#000000", "#ffffff", "#880000", "#aaffee", "#cc44cc", "#00cc55", "#0000aa", "#eeee77", "#dd8855", "#664400", "#ff7777", "#333333", "#777777", "#aaff66", "#0088ff", "#bbbbbb"];

/** The page that runs an assembled program: screen, registers, controls and a text console. */
export function machinePage({ result, source, title = "6502" }) {
  const used = [];
  for (const l of result.listing) used.push([l.addr, l.bytes]);
  const lines = {};
  for (const [a, l] of result.lines) lines[a] = l;
  const srcLines = source.replace(/\r/g, "").split("\n").map((s) => s.slice(0, 80));
  const data = JSON.stringify({ used, start: result.start, lines, src: srcLines, palette: PALETTE, table: OPTABLE }).replace(/</g, "\\u003c").replace(/[\u2028\u2029]/g, (c) => "\\u" + c.charCodeAt(0).toString(16));
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title.replace(/[<&]/g, "")}</title>
<style>
:root{color-scheme:light dark;--bg:#f4f4f6;--fg:#1d1d22;--muted:#6b6b76;--panel:#fff;--line:#dcdce2;--accent:#2a62d4}
@media (prefers-color-scheme:dark){:root{--bg:#18181c;--fg:#e6e6ea;--muted:#9a9aa6;--panel:#222228;--line:#34343c;--accent:#6c9cff}}
html,body{margin:0;background:var(--bg);color:var(--fg);font:13px/1.4 system-ui,sans-serif}
main{display:flex;flex-wrap:wrap;gap:14px;padding:14px;align-items:flex-start}
#screen{width:min(320px,90vw);aspect-ratio:1;image-rendering:pixelated;background:#000;border-radius:6px;display:block;outline:none;box-shadow:0 0 0 1px var(--line)}
#screen:focus{box-shadow:0 0 0 2px var(--accent)}
.side{display:flex;flex-direction:column;gap:10px;min-width:240px;flex:1}
.box{background:var(--panel);border:1px solid var(--line);border-radius:6px;padding:8px 10px}
.row{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
button{font:inherit;padding:4px 10px;border-radius:5px;border:1px solid var(--line);background:var(--panel);color:var(--fg);cursor:pointer}
button:hover{border-color:var(--accent)}
button.primary{background:var(--accent);border-color:var(--accent);color:#fff}
.mono{font:12px/1.5 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
#regs span{display:inline-block;min-width:58px}
#flags b{display:inline-block;width:14px;text-align:center;color:var(--muted);font-weight:400}
#flags b.on{color:var(--accent);font-weight:700}
#cur{white-space:pre;overflow:hidden;text-overflow:ellipsis;color:var(--muted)}
#out{white-space:pre-wrap;min-height:2.6em;max-height:140px;overflow:auto;margin:0}
#mem{white-space:pre;margin:0;overflow:auto}
label{color:var(--muted)}
input[type=text]{font:inherit;width:56px;padding:2px 4px;border:1px solid var(--line);border-radius:4px;background:var(--bg);color:var(--fg)}
#status{color:var(--muted)}
</style></head><body><main>
<div><canvas id="screen" width="32" height="32" tabindex="0" title="Click here, then type: the key code goes to $FF"></canvas>
<div class="row" style="margin-top:8px"><button id="run" class="primary">Run</button><button id="step">Step</button><button id="reset">Reset</button>
<label>Speed <select id="speed"><option value="50">slow</option><option value="1000" selected>normal</option><option value="20000">fast</option><option value="200000">max</option></select></label></div>
<div id="status" style="margin-top:6px"></div></div>
<div class="side">
<div class="box mono"><div id="regs"></div><div id="flags"></div><div id="cur"></div></div>
<div class="box"><div class="row" style="justify-content:space-between"><span>Output ($F001)</span><button id="clear">Clear</button></div><pre id="out" class="mono"></pre></div>
<div class="box"><div class="row"><label>Memory at $<input id="addr" type="text" value="0000" spellcheck="false"></label><button id="zp">$00</button><button id="scr">$0200</button><button id="prg">Program</button></div><pre id="mem" class="mono"></pre></div>
</div></main>
<script>
const D = ${data};
const OPTABLE = D.table;
${CPU6502.toString()}
const mem = new Uint8Array(65536);
const cv = document.getElementById("screen"), cx = cv.getContext("2d"), img = cx.createImageData(32, 32);
const pal = D.palette.map((h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
let dirty = true, outLine = "", running = false, raf = 0, memAddr = 0;
const send = (type, text) => parent.postMessage({ __dexna: 1, type, text }, "*");
const out = document.getElementById("out");
const cpu = new CPU6502(mem, OPTABLE, {
  read(a) { if (a === 0xfe) return (Math.random() * 256) | 0; },
  write(a, v) {
    if (a >= 0x200 && a < 0x600) dirty = true;
    else if (a === 0xf001) { const ch = String.fromCharCode(v); out.textContent += ch; out.scrollTop = out.scrollHeight; if (ch === "\\n") { send("log", outLine); outLine = ""; } else outLine += ch; }
  },
});
const h2 = (n) => n.toString(16).toUpperCase().padStart(2, "0"), h4 = (n) => n.toString(16).toUpperCase().padStart(4, "0");
function load() { mem.fill(0); for (const [a, bytes] of D.used) bytes.forEach((b, i) => (mem[(a + i) & 0xffff] = b)); cpu.reset(D.start); dirty = true; }
function draw() {
  if (dirty) { for (let i = 0; i < 1024; i++) { const c = pal[mem[0x200 + i] & 15], o = i * 4; img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255; } cx.putImageData(img, 0, 0); dirty = false; }
  document.getElementById("regs").innerHTML = "<span>A=$" + h2(cpu.a) + "</span><span>X=$" + h2(cpu.x) + "</span><span>Y=$" + h2(cpu.y) + "</span><span>SP=$" + h2(cpu.sp) + "</span><span>PC=$" + h4(cpu.pc) + "</span>";
  document.getElementById("flags").innerHTML = "NV-BDIZC".split("").map((f, i) => "<b class='" + (cpu.p & (0x80 >> i) ? "on" : "") + "'>" + f + "</b>").join("");
  const ln = D.lines[cpu.pc];
  document.getElementById("cur").textContent = ln ? "line " + ln + ":  " + D.src[ln - 1].trim() : "";
  document.getElementById("status").textContent = (cpu.error ? cpu.error : cpu.halted ? "Stopped (BRK)" : running ? "Running" : "Paused") + " · " + cpu.count.toLocaleString() + " instructions";
  document.getElementById("run").textContent = running ? "Pause" : "Run";
  showMem();
}
function showMem() {
  let s = "";
  for (let r = 0; r < 8; r++) { const a = (memAddr + r * 8) & 0xffff; s += h4(a) + "  "; for (let i = 0; i < 8; i++) s += h2(mem[(a + i) & 0xffff]) + " "; s += "\\n"; }
  document.getElementById("mem").textContent = s;
}
function finish() {
  running = false;
  if (outLine) { send("log", outLine); outLine = ""; }
  if (cpu.error) send("error", cpu.error);
  else send("log", "[6502] Stopped at BRK after " + cpu.count.toLocaleString() + " instructions");
}
function frame() {
  if (!running) return;
  const n = +document.getElementById("speed").value;
  for (let i = 0; i < n; i++) if (!cpu.step()) { finish(); break; }
  draw();
  if (running) raf = requestAnimationFrame(frame);
}
function setRunning(on) { running = on && !cpu.halted; cancelAnimationFrame(raf); if (running) { cv.focus(); raf = requestAnimationFrame(frame); } draw(); }
document.getElementById("run").onclick = () => setRunning(!running);
document.getElementById("step").onclick = () => { setRunning(false); if (!cpu.step() && (cpu.halted)) finish(); draw(); };
document.getElementById("reset").onclick = () => { setRunning(false); load(); out.textContent = ""; outLine = ""; draw(); };
document.getElementById("clear").onclick = () => { out.textContent = ""; };
const setAddr = (a) => { memAddr = a & 0xfff8; document.getElementById("addr").value = h4(memAddr); showMem(); };
document.getElementById("addr").onchange = (e) => setAddr(parseInt(e.target.value, 16) || 0);
document.getElementById("zp").onclick = () => setAddr(0);
document.getElementById("scr").onclick = () => setAddr(0x200);
document.getElementById("prg").onclick = () => setAddr(D.start);
cv.addEventListener("keydown", (e) => {
  const map = { ArrowUp: 0x80, ArrowDown: 0x81, ArrowLeft: 0x82, ArrowRight: 0x83, Enter: 13, Backspace: 8, Escape: 27, Tab: 9 };
  const code = e.key.length === 1 ? e.key.charCodeAt(0) & 0xff : map[e.key];
  if (code !== undefined) { mem[0xff] = code; e.preventDefault(); }
});
cv.addEventListener("click", () => cv.focus());
load(); setAddr(D.start); setRunning(true);
<\/script></body></html>`;
}
