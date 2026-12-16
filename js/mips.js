// MIPS assembly on your device: an assembler and simulator in the style of MARS and SPIM (the tools most
// courses use). Registers by name or number, .data and .text, the usual directives, pseudo-instructions,
// floating point (coprocessor 1), .eqv, .include, macros, and the MARS/SPIM system calls.
// Memory is little-endian; branches have no delay slot (MARS's default).

export const TEXT_BASE = 0x00400000, DATA_BASE = 0x10010000, HEAP_BASE = 0x10040000, GP_INIT = 0x10008000, SP_INIT = 0x7fffeffc;
const DATA_SEG = [0x10000000, 0x400000], STACK_SEG = [0x7ff00000, 0x100000];
const EXIT_ADDR = 0x003ffffc; // $ra starts here, so `jr $ra` at the end of main ends the program

export const REG_NAMES = ["zero", "at", "v0", "v1", "a0", "a1", "a2", "a3", "t0", "t1", "t2", "t3", "t4", "t5", "t6", "t7",
  "s0", "s1", "s2", "s3", "s4", "s5", "s6", "s7", "t8", "t9", "k0", "k1", "gp", "sp", "fp", "ra"];
const REG = Object.fromEntries(REG_NAMES.map((n, i) => [n, i]));
REG.s8 = 30;
export function regNum(tok) {
  const m = /^\$(\w+)$/.exec(String(tok).trim());
  if (!m) return -1;
  if (/^\d+$/.test(m[1])) return +m[1] < 32 ? +m[1] : -1;
  return REG[m[1]] ?? (/^r(\d+)$/.test(m[1]) && +m[1].slice(1) < 32 ? +m[1].slice(1) : -1);
}
export function fregNum(tok) { const m = /^\$f(\d+)$/.exec(String(tok).trim()); return m && +m[1] < 32 ? +m[1] : -1; }

export class AsmError extends Error { constructor(msg, loc) { super(msg); this.loc = loc; } }

/* ---------------- source: includes, .eqv, macros ---------------- */
function splitLines(text, file) { return String(text).replace(/\r\n?/g, "\n").split("\n").map((t, i) => ({ text: t, file, line: i + 1 })); }
/** Remove a # comment (outside quotes and character literals). */
export function stripComment(s) {
  let q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === "\\") i++; else if (c === q) q = null; }
    else if (c === '"' || c === "'") q = c;
    else if (c === "#") return s.slice(0, i);
  }
  return s;
}
export function expandSource(files, entry, errors) {
  const seen = new Set();
  const load = (file, depth, from) => {
    if (files[file] == null) { errors.push({ file: from?.file || entry, line: from?.line || 1, message: `Can't find the file ${file} to include` }); return []; }
    if (depth > 8 || seen.has(file + "@" + depth)) return [];
    const out = [];
    for (const l of splitLines(files[file], file)) {
      const m = /^\s*\.include\s+"([^"]+)"/.exec(l.text);
      if (m) {
        const dir = file.includes("/") ? file.slice(0, file.lastIndexOf("/") + 1) : "";
        const target = files[dir + m[1]] != null ? dir + m[1] : m[1];
        out.push(...load(target, depth + 1, l));
      } else out.push(l);
    }
    return out;
  };
  let lines = load(entry, 0, null);
  // .eqv NAME value: replace the name in later lines
  const eqv = [];
  lines = lines.flatMap((l) => {
    let t = stripComment(l.text);
    const m = /^\s*\.eqv\s+([A-Za-z_]\w*)\s*,?\s*(.+?)\s*$/.exec(t);
    if (m) { eqv.push([new RegExp(`(?<![\\w$%.])${m[1]}(?![\\w])`, "g"), m[2]]); return []; }
    for (const [re, v] of eqv) t = t.replace(re, v);
    return [{ ...l, text: t }];
  });
  // macros: .macro name (%a, %b) ... .end_macro
  const macros = new Map();
  const body = [];
  for (let i = 0; i < lines.length; i++) {
    const m = /^\s*\.macro\s+([A-Za-z_][\w.]*)\s*\(?([^)]*)\)?\s*$/.exec(lines[i].text);
    if (!m) { body.push(lines[i]); continue; }
    const params = m[2].split(/[\s,]+/).filter(Boolean);
    const def = { name: m[1], params, lines: [], at: lines[i] };
    for (i++; i < lines.length && !/^\s*\.end_macro\b/.test(lines[i].text); i++) def.lines.push(lines[i]);
    if (i >= lines.length) errors.push({ file: def.at.file, line: def.at.line, message: `.macro ${def.name} has no .end_macro` });
    macros.set(def.name + "/" + params.length, def);
  }
  if (!macros.size) return body;
  let uniq = 0;
  const expand = (ls, depth) => ls.flatMap((l) => {
    const m = /^(\s*(?:[A-Za-z_.][\w.]*\s*:\s*)*)([A-Za-z_][\w.]*)\s*(?:\((.*)\)|\s+(.*))?\s*$/.exec(l.text);
    if (!m) return [l];
    const args = splitOperands((m[3] ?? m[4] ?? "").trim());
    const def = macros.get(m[2] + "/" + args.length);
    if (!def) return [l];
    if (depth > 20) { errors.push({ file: l.file, line: l.line, message: `Macro ${m[2]} calls itself too deeply` }); return []; }
    const id = ++uniq;
    const labels = new Set(def.lines.flatMap((d) => [...stripComment(d.text).matchAll(/([A-Za-z_][\w.]*)\s*:/g)].map((x) => x[1])));
    const out = m[1].trim() ? [{ ...l, text: m[1] }] : [];
    for (const d of def.lines) {
      let t = stripComment(d.text);
      def.params.forEach((p, k) => { t = t.split(p).join(args[k]); });
      for (const lb of labels) t = t.replace(new RegExp(`(?<![\\w$.])${lb.replace(/\./g, "\\.")}(?![\\w.])`, "g"), `${lb}_M${id}`);
      out.push({ ...l, text: t, macro: def.name });
    }
    return expand(out, depth + 1);
  });
  return expand(body, 0);
}

/** Split operands on commas (and spaces when there are no commas), keeping quotes and parentheses whole. */
export function splitOperands(s) {
  const out = []; let cur = "", q = null, depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { cur += c; if (c === "\\") cur += s[++i] ?? ""; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; cur += c; continue; }
    if (c === "(") depth++; else if (c === ")") depth--;
    if (c === "," && depth === 0) { out.push(cur.trim()); cur = ""; continue; }
    cur += c;
  }
  if (cur.trim() || out.length) out.push(cur.trim());
  if (out.length === 1 && !/["']/.test(out[0])) {
    // "add $t0 $t1 $t2" (MARS allows spaces between operands)
    const parts = out[0].split(/\s+(?![^(]*\))/).filter(Boolean);
    if (parts.length > 1 && parts.every((p) => /^[$\-\w'(]/.test(p))) return parts;
  }
  return out.filter((x, i) => x !== "" || i < out.length - 1);
}
export function unescape(s, loc) {
  return s.replace(/\\(x[0-9a-fA-F]{2}|[0-7]{1,3}|.)/g, (_, e) => {
    if (e[0] === "x") return String.fromCharCode(parseInt(e.slice(1), 16));
    if (/^[0-7]+$/.test(e)) return String.fromCharCode(parseInt(e, 8));
    const map = { n: "\n", t: "\t", r: "\r", 0: "\0", '"': '"', "'": "'", "\\": "\\", b: "\b", f: "\f", v: "\v", a: "\x07" };
    if (map[e] == null) throw new AsmError(`Unknown escape \\${e}`, loc);
    return map[e];
  });
}

/* ---------------- instruction table ---------------- */
// operand shapes: d s t = integer registers, D S T = float registers, i = immediate, a = shift amount,
// m = memory, l = label (address), x = register or immediate
const SHAPES = {
  add: ["d,s,x"], addu: ["d,s,x"], sub: ["d,s,x"], subu: ["d,s,x"], and: ["d,s,x"], or: ["d,s,x"], xor: ["d,s,x"], nor: ["d,s,x"],
  slt: ["d,s,x"], sltu: ["d,s,x"], mul: ["d,s,x"], mulu: ["d,s,x"], mulo: ["d,s,x"], movn: ["d,s,t"], movz: ["d,s,t"],
  sllv: ["d,t,s"], srlv: ["d,t,s"], srav: ["d,t,s"], sll: ["d,t,i"], srl: ["d,t,i"], sra: ["d,t,i"], rol: ["d,s,x"], ror: ["d,s,x"],
  mult: ["s,t"], multu: ["s,t"], madd: ["s,t"], maddu: ["s,t"], msub: ["s,t"], div: ["s,t", "d,s,x"], divu: ["s,t", "d,s,x"], rem: ["d,s,x"], remu: ["d,s,x"],
  mfhi: ["d"], mflo: ["d"], mthi: ["s"], mtlo: ["s"], jr: ["s"], jalr: ["s", "d,s"], clz: ["d,s"], clo: ["d,s"],
  addi: ["t,s,i"], addiu: ["t,s,i"], subi: ["t,s,i"], subiu: ["t,s,i"], andi: ["t,s,i"], ori: ["t,s,i"], xori: ["t,s,i"], slti: ["t,s,i"], sltiu: ["t,s,i"], lui: ["t,i"],
  lw: ["t,m"], lh: ["t,m"], lhu: ["t,m"], lb: ["t,m"], lbu: ["t,m"], sw: ["t,m"], sh: ["t,m"], sb: ["t,m"], ll: ["t,m"], sc: ["t,m"],
  "l.s": ["T,m"], "s.s": ["T,m"], "l.d": ["T,m"], "s.d": ["T,m"], lwc1: ["T,m"], swc1: ["T,m"], ldc1: ["T,m"], sdc1: ["T,m"],
  beq: ["s,x,l"], bne: ["s,x,l"], blt: ["s,x,l"], bgt: ["s,x,l"], ble: ["s,x,l"], bge: ["s,x,l"], bltu: ["s,x,l"], bgtu: ["s,x,l"], bleu: ["s,x,l"], bgeu: ["s,x,l"],
  blez: ["s,l"], bgtz: ["s,l"], bltz: ["s,l"], bgez: ["s,l"], bltzal: ["s,l"], bgezal: ["s,l"], beqz: ["s,l"], bnez: ["s,l"], b: ["l"], bal: ["l"],
  j: ["l"], jal: ["l"], li: ["t,i"], la: ["t,m"], move: ["d,s"], not: ["d,s"], neg: ["d,s"], negu: ["d,s"], abs: ["d,s"],
  seq: ["d,s,x"], sne: ["d,s,x"], sge: ["d,s,x"], sgt: ["d,s,x"], sle: ["d,s,x"], sgeu: ["d,s,x"], sgtu: ["d,s,x"], sleu: ["d,s,x"],
  syscall: [""], nop: [""], break: ["", "i"], teq: ["s,t"], tne: ["s,t"],
  mtc1: ["t,S"], mfc1: ["t,S"], "mov.s": ["D,S"], "mov.d": ["D,S"], "li.s": ["D,f"], "li.d": ["D,f"],
  bc1t: ["l", "i,l"], bc1f: ["l", "i,l"],
};
for (const p of ["s", "d"]) {
  for (const o of ["add", "sub", "mul", "div"]) SHAPES[`${o}.${p}`] = ["D,S,T"];
  for (const o of ["abs", "neg", "sqrt"]) SHAPES[`${o}.${p}`] = ["D,S"];
  for (const o of ["eq", "lt", "le"]) SHAPES[`c.${o}.${p}`] = ["S,T", "i,S,T"];
  for (const o of ["trunc", "round", "floor", "ceil"]) SHAPES[`${o}.w.${p}`] = ["D,S"];
}
for (const c of ["cvt.s.w", "cvt.w.s", "cvt.d.s", "cvt.s.d", "cvt.d.w", "cvt.w.d"]) SHAPES[c] = ["D,S"];
SHAPES["movt.s"] = SHAPES["movf.s"] = ["D,S"];
export const INSTRUCTIONS = Object.keys(SHAPES);
const OPS = Object.fromEntries(INSTRUCTIONS.map((n, i) => [n, i]));

/* ---------------- assembler ---------------- */
export function parseNumber(t) {
  t = t.trim();
  let m;
  if ((m = /^'(\\.|[^\\'])'$/.exec(t))) return unescape(m[1]).charCodeAt(0);
  if (/^[+-]?0[xX][0-9a-fA-F]+$/.test(t)) { const v = parseInt(t, 16); return v; }
  if (/^[+-]?0[bB][01]+$/.test(t)) return parseInt(t.replace(/0[bB]/, ""), 2) * (t[0] === "-" ? -1 : 1);
  if (/^[+-]?\d+$/.test(t)) return parseInt(t, 10);
  return null;
}
/** A value: a number, a label, or label±number, or a simple sum of those. */
export function evalExpr(t, labels, loc, { allowLabels = true } = {}) {
  if (/^\s*'(\\.|[^\\'])'\s*$/.test(t)) return { v: parseNumber(t), usedLabel: false }; // ' ' keeps its space
  const parts = t.replace(/\s+/g, "").match(/[+-]?[^+-]+/g);
  if (!parts) throw new AsmError(`Expected a value, got "${t}"`, loc);
  let v = 0, usedLabel = false;
  for (let p of parts) {
    let sign = 1;
    if (p[0] === "+" || p[0] === "-") { if (p[0] === "-") sign = -1; p = p.slice(1); }
    const n = parseNumber(p);
    if (n != null) { v += sign * n; continue; }
    if (allowLabels && /^[A-Za-z_.][\w.]*$/.test(p)) {
      if (labels.has(p)) { v += sign * labels.get(p); usedLabel = true; continue; }
      throw new AsmError(`Unknown label "${p}"`, loc);
    }
    throw new AsmError(`"${t}" is not a number${allowLabels ? " or label" : ""}`, loc);
  }
  return { v, usedLabel };
}
function parseMem(t, labels, loc) {
  t = t.trim();
  const m = /^(.*?)\(\s*(\$\w+)\s*\)$/.exec(t);
  if (m) {
    const base = regNum(m[2]);
    if (base < 0) throw new AsmError(`"${m[2]}" is not a register`, loc);
    return { base, off: m[1].trim() ? evalExpr(m[1], labels, loc).v | 0 : 0 };
  }
  if (regNum(t) >= 0) return { base: regNum(t), off: 0 };
  return { base: 0, off: evalExpr(t, labels, loc).v | 0 };
}

/** Assemble MIPS source. Returns { code: [instr], data: Uint8Array image from DATA_SEG base, labels, errors, entry }. */
export function assemble(files, entry) { return assembleWith(files, entry, { shapes: SHAPES, encode, name: "main.s" }); }
/** The two-pass assembler, shared with RISC-V: arch gives the instruction table and how to read operands. */
export function assembleWith(files, entry, arch) {
  if (typeof files === "string") { files = { [arch.name]: files }; entry = arch.name; }
  const errors = [];
  const lines = expandSource(files, entry, errors);
  const labels = new Map();
  const data = new Uint8Array(DATA_SEG[1]);
  const dv = new DataView(data.buffer);
  const pending = [], code = [];
  let seg = "text", dataAddr = DATA_BASE, textAddr = TEXT_BASE, maxData = DATA_BASE;
  const fail = (e, l) => errors.push({ file: l.file, line: l.line, message: e.message, macro: l.macro });
  const fresh = []; // labels not yet followed by data: they move with an alignment (MARS does the same)
  const align = (n) => { dataAddr = Math.ceil(dataAddr / n) * n; for (const k of fresh) labels.set(k, dataAddr); };
  // pass 1: labels, sizes and the instructions' places
  for (const l of lines) {
    try {
      let t = stripComment(l.text).trim();
      let m;
      while ((m = /^([A-Za-z_.$][\w.$]*)\s*:/.exec(t))) {
        const name = m[1];
        if (labels.has(name)) throw new AsmError(`The label "${name}" is defined twice`, l);
        labels.set(name, seg === "text" ? textAddr : dataAddr);
        if (seg === "data") fresh.push(name);
        t = t.slice(m[0].length).trim();
      }
      if (!t) continue;
      const sp = /^(\S+)\s*(.*)$/.exec(t), word = sp[1].toLowerCase(), rest = sp[2];
      if (word[0] === ".") {
        const dir = word;
        if (dir === ".text" || dir === ".ktext") { seg = "text"; continue; }
        if (dir === ".data" || dir === ".kdata" || dir === ".rdata" || dir === ".sdata") { seg = "data"; if (rest.trim()) dataAddr = evalExpr(rest, labels, l, { allowLabels: false }).v >>> 0; continue; }
        if (dir === ".section" && /^\.?(text|data|rodata|bss|sdata)\b/.test(rest.trim())) { seg = /text/.test(rest) ? "text" : "data"; continue; }
        if ([".globl", ".global", ".extern", ".ent", ".end", ".set", ".type", ".size", ".section", ".option", ".file", ".attribute", ".p2align", ".balign", ".ident"].includes(dir)) continue;
        if (dir === ".bss" || dir === ".rodata") { seg = "data"; continue; }
        if (seg === "text") throw new AsmError(`${dir} belongs in the .data section`, l);
        const sizes = { ".word": 4, ".half": 2, ".byte": 1, ".float": 4, ".double": 8, ".dword": 8, ".short": 2, ".long": 4 };
        if (sizes[dir]) {
          const n = sizes[dir]; align(n);
          const items = splitOperands(rest);
          if (!items.length || items[0] === "") throw new AsmError(`${dir} needs at least one value`, l);
          for (const it of items) {
            const rep = /^(.+?)\s*:\s*(\d+)$/.exec(it);
            const count = rep ? +rep[2] : 1, val = rep ? rep[1] : it;
            for (let k = 0; k < count; k++) { pending.push({ dir, addr: dataAddr, val, l }); dataAddr += n; }
          }
        } else if (dir === ".ascii" || dir === ".asciiz" || dir === ".asciz" || dir === ".string") {
          for (const s of splitOperands(rest)) {
            const sm = /^"((?:\\.|[^"\\])*)"$/.exec(s);
            if (!sm) throw new AsmError(`${dir} needs a string in double quotes`, l);
            const str = unescape(sm[1], l);
            const bytes = new TextEncoder().encode(str);
            pending.push({ dir: ".bytes", addr: dataAddr, bytes });
            dataAddr += bytes.length;
            if (dir !== ".ascii") { pending.push({ dir: ".bytes", addr: dataAddr, bytes: new Uint8Array(1) }); dataAddr += 1; }
          }
        } else if (dir === ".space" || dir === ".zero") { dataAddr += Math.max(0, evalExpr(rest, labels, l, { allowLabels: false }).v); }
        else if (dir === ".align") { align(2 ** Math.max(0, Math.min(8, evalExpr(rest, labels, l, { allowLabels: false }).v))); }
        else throw new AsmError(`Unknown directive ${dir}`, l);
        fresh.length = 0;
        maxData = Math.max(maxData, dataAddr);
        if (dataAddr - DATA_SEG[0] > DATA_SEG[1]) throw new AsmError("The data section is too big (4 MB at most)", l);
        continue;
      }
      if (seg !== "text") throw new AsmError(`"${word}" is an instruction; put it after .text`, l);
      if (!arch.shapes[word]) throw new AsmError(`Unknown instruction "${word}"`, l);
      code.push({ name: word, rest, l, addr: textAddr });
      textAddr += 4;
    } catch (e) { if (e instanceof AsmError) fail(e, l); else throw e; }
  }
  // pass 2: data values and operands
  for (const p of pending) {
    try {
      const o = p.addr - DATA_SEG[0];
      if (p.dir === ".bytes") { data.set(p.bytes, o); continue; }
      if (p.dir === ".float" || p.dir === ".double") {
        const v = Number(p.val);
        if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(p.val.trim()) && !/^[+-]?(inf|infinity|nan)$/i.test(p.val.trim())) throw new AsmError(`"${p.val}" is not a number`, p.l);
        const fv = /inf/i.test(p.val) ? (p.val.trim()[0] === "-" ? -Infinity : Infinity) : /nan/i.test(p.val) ? NaN : v;
        if (p.dir === ".float") dv.setFloat32(o, fv, true); else dv.setFloat64(o, fv, true);
        continue;
      }
      const v = evalExpr(p.val, labels, p.l).v;
      if (p.dir === ".word" || p.dir === ".long") dv.setInt32(o, v | 0, true);
      else if (p.dir === ".dword") dv.setBigInt64(o, BigInt(Math.trunc(v)), true);
      else if (p.dir === ".half" || p.dir === ".short") dv.setInt16(o, v, true);
      else dv.setInt8(o, (v << 24) >> 24);
    } catch (e) { if (e instanceof AsmError) fail(e, p.l); else throw e; }
  }
  const out = [];
  for (const c of code) {
    try { out.push(arch.encode(c, labels)); }
    catch (e) { if (e instanceof AsmError) { fail(e, c.l); out.push({ op: 0, name: "nop", l: c.l, addr: c.addr }); } else throw e; }
  }
  const start = labels.has("main") ? labels.get("main") : TEXT_BASE;
  if (labels.has("main") && (start < TEXT_BASE || start >= textAddr)) errors.push({ file: entry, line: 1, message: "main is not a label in .text" });
  return { code: out, data, dataEnd: maxData, labels, errors, start };
}

function encode(c, labels) {
  const shapes = SHAPES[c.name];
  const ops = c.rest.trim() ? splitOperands(c.rest) : [];
  const L = c.l;
  let shape = shapes.find((s) => (s ? s.split(",").length : 0) === ops.length);
  if (shape == null) {
    const want = shapes.map((s) => (s ? `${c.name} ${s.split(",").map(describe).join(", ")}` : c.name)).join(" or ");
    throw new AsmError(`${c.name} takes ${shapes.map((s) => (s ? s.split(",").length : 0)).join(" or ")} operand${shapes[0].split(",").length === 1 ? "" : "s"}: ${want}`, L);
  }
  const ins = { op: OPS[c.name], name: c.name, l: L, addr: c.addr, d: 0, s: 0, t: 0, imm: 0, useImm: false };
  const parts = shape ? shape.split(",") : [];
  parts.forEach((k, i) => {
    const o = ops[i];
    const reg = () => { const r = regNum(o); if (r < 0) throw new AsmError(`"${o}" is not a register${fregNum(o) >= 0 ? " (it is a floating-point register)" : ""}`, L); return r; };
    const freg = () => { const r = fregNum(o); if (r < 0) throw new AsmError(`"${o}" is not a floating-point register ($f0 to $f31)`, L); return r; };
    if (k === "d") ins.d = reg();
    else if (k === "s") ins.s = reg();
    else if (k === "t") ins.t = reg();
    else if (k === "D") ins.d = freg();
    else if (k === "S") ins.s = freg();
    else if (k === "T") ins.t = freg();
    else if (k === "i") { ins.imm = evalExpr(o, labels, L).v; ins.useImm = true; }
    else if (k === "f") { const v = Number(o); if (!isFinite(v) && !/inf/i.test(o)) throw new AsmError(`"${o}" is not a number`, L); ins.fimm = v; }
    else if (k === "x") {
      const r = regNum(o);
      if (r >= 0) ins.t = r;
      else { ins.imm = evalExpr(o, labels, L).v; ins.useImm = true; }
    } else if (k === "m") { const mm = parseMem(o, labels, L); ins.s = mm.base; ins.imm = mm.off; }
    else if (k === "l") {
      if (regNum(o) >= 0) throw new AsmError(`${c.name} needs a label, not a register${c.name === "j" || c.name === "jal" ? ` (use ${c.name === "j" ? "jr" : "jalr"} for a register)` : ""}`, L);
      const v = evalExpr(o, labels, L).v >>> 0;
      ins.target = v;
    }
  });
  if (["sll", "srl", "sra"].includes(c.name) && (ins.imm < 0 || ins.imm > 31)) throw new AsmError("A shift amount is 0 to 31", L);
  ins.three = ops.length === 3;
  return ins;
}
const describe = (k) => ({ d: "$rd", s: "$rs", t: "$rt", D: "$fd", S: "$fs", T: "$ft", i: "imm", a: "shamt", m: "offset($rs)", l: "label", x: "$rt or imm", f: "number" }[k] || k);

/* ---------------- simulator ---------------- */
export class MipsError extends Error { constructor(msg, ins) { super(msg); this.ins = ins; } }

export function javaFloat(v, single) {
  if (Number.isNaN(v)) return "NaN";
  if (v === Infinity) return "Infinity";
  if (v === -Infinity) return "-Infinity";
  if (v === 0) return Object.is(v, -0) ? "-0.0" : "0.0";
  let s;
  if (single) { for (let k = 1; k <= 9; k++) { s = v.toPrecision(k); if (Math.fround(+s) === v) break; } }
  else s = String(v);
  const a = Math.abs(v);
  let n = +s;
  if (a >= 1e-3 && a < 1e7) {
    let t = String(n);
    if (/e/i.test(t)) t = n.toFixed(20).replace(/0+$/, "");
    if (!t.includes(".")) t += ".0";
    if (t.endsWith(".")) t += "0";
    return t;
  }
  // scientific like Java: 1.0E10, 1.5E-5
  let [mant, exp] = n.toExponential().split("e");
  if (!mant.includes(".")) mant += ".0";
  return mant + "E" + (+exp);
}

export class Machine {
  constructor(asm, io) {
    this.asm = asm; this.io = io;
    this.R = new Int32Array(32);
    this.fbuf = new ArrayBuffer(128); this.F32 = new Float32Array(this.fbuf); this.F64 = new Float64Array(this.fbuf); this.FI = new Int32Array(this.fbuf);
    this.hi = 0; this.lo = 0; this.cc = new Uint8Array(8);
    this.data = new Uint8Array(DATA_SEG[1]); this.data.set(asm.data);
    this.stack = new Uint8Array(STACK_SEG[1]);
    this.dv = new DataView(this.data.buffer); this.sv = new DataView(this.stack.buffer);
    this.R[28] = GP_INIT; this.R[29] = SP_INIT; this.R[31] = EXIT_ADDR;
    this.pc = asm.start; this.heap = HEAP_BASE; this.steps = 0; this.outBuf = ""; this.exitCode = 0; this.done = false;
    this.seed = 0x2545F491;
  }
  view(addr, n, ins) {
    addr >>>= 0;
    if (addr >= DATA_SEG[0] && addr + n <= DATA_SEG[0] + DATA_SEG[1]) return [this.dv, addr - DATA_SEG[0]];
    if (addr >= STACK_SEG[0] && addr + n <= STACK_SEG[0] + STACK_SEG[1]) return [this.sv, addr - STACK_SEG[0]];
    throw new MipsError(`address out of range 0x${addr.toString(16).padStart(8, "0")}${addr < 0x1000 ? " (a null or uninitialized pointer?)" : ""}`, ins);
  }
  aligned(addr, n, ins, what) { if ((addr >>> 0) % n) throw new MipsError(`${what} address not aligned on ${n === 4 ? "word" : n === 2 ? "halfword" : "doubleword"} boundary 0x${(addr >>> 0).toString(16).padStart(8, "0")}`, ins); }
  lw(a, ins) { this.aligned(a, 4, ins, "fetch"); const [v, o] = this.view(a, 4, ins); return v.getInt32(o, true); }
  sw(a, x, ins) { this.aligned(a, 4, ins, "store"); const [v, o] = this.view(a, 4, ins); v.setInt32(o, x, true); }
  lb(a, ins) { const [v, o] = this.view(a, 1, ins); return v.getInt8(o); }
  sb(a, x, ins) { const [v, o] = this.view(a, 1, ins); v.setInt8(o, (x << 24) >> 24); }
  str(a, ins, max = 1 << 20) { const bytes = []; for (let i = 0; i < max; i++) { const b = this.lb(a + i, ins) & 255; if (!b) break; bytes.push(b); } return new TextDecoder().decode(new Uint8Array(bytes)); }
  out(s) { this.outBuf += s; if (this.outBuf.length > 8192) this.flush(); }
  flush() { if (this.outBuf) { this.io.out(this.outBuf); this.outBuf = ""; } }
  rand() { let x = this.seed; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; this.seed = x >>> 0; return this.seed / 4294967296; }

  /** Run until the program ends or needs input. Returns "done", or { input: kind } to be answered with answer(). */
  run(limit = 2e6) {
    const R = this.R, code = this.asm.code, F32 = this.F32, F64 = this.F64;
    for (let n = 0; n < limit; n++) {
      const idx = (this.pc - TEXT_BASE) >>> 2;
      if (this.pc === EXIT_ADDR) { this.done = true; return "done"; }
      if (idx >= code.length || this.pc < TEXT_BASE || this.pc & 3) {
        if (idx === code.length && this.pc >= TEXT_BASE) { this.flush(); this.dropped = true; this.done = true; return "done"; }
        throw new MipsError(`invalid program counter 0x${(this.pc >>> 0).toString(16).padStart(8, "0")} (a jump to a place with no instruction)`, this.last);
      }
      const ins = code[idx];
      this.last = ins; this.steps++;
      let next = this.pc + 4;
      const s = R[ins.s], t = ins.useImm ? ins.imm | 0 : R[ins.t];
      switch (ins.name) {
        case "add": case "addi": { const v = s + (ins.name === "addi" ? ins.imm | 0 : t); if (v > 2147483647 || v < -2147483648) throw new MipsError("arithmetic overflow", ins); set(ins.name === "addi" ? ins.t : ins.d, v); break; }
        case "addu": case "addiu": set(ins.name === "addiu" ? ins.t : ins.d, (s + (ins.name === "addiu" ? ins.imm | 0 : t)) | 0); break;
        case "sub": { const v = s - t; if (v > 2147483647 || v < -2147483648) throw new MipsError("arithmetic overflow", ins); set(ins.d, v); break; }
        case "subu": set(ins.d, (s - t) | 0); break;
        case "subi": { const v = s - (ins.imm | 0); if (v > 2147483647 || v < -2147483648) throw new MipsError("arithmetic overflow", ins); set(ins.t, v); break; }
        case "subiu": set(ins.t, (s - (ins.imm | 0)) | 0); break;
        case "and": set(ins.d, s & t); break; case "andi": set(ins.t, s & imm16(ins.imm)); break;
        case "or": set(ins.d, s | t); break; case "ori": set(ins.t, s | imm16(ins.imm)); break;
        case "xor": set(ins.d, s ^ t); break; case "xori": set(ins.t, s ^ imm16(ins.imm)); break;
        case "nor": set(ins.d, ~(s | t)); break;
        case "slt": set(ins.d, s < t ? 1 : 0); break; case "slti": set(ins.t, s < (ins.imm | 0) ? 1 : 0); break;
        case "sltu": set(ins.d, (s >>> 0) < (t >>> 0) ? 1 : 0); break; case "sltiu": set(ins.t, (s >>> 0) < ((ins.imm | 0) >>> 0) ? 1 : 0); break;
        case "lui": set(ins.t, (ins.imm & 0xffff) << 16); break;
        case "sll": set(ins.d, R[ins.t] << (ins.imm & 31)); break;
        case "srl": set(ins.d, R[ins.t] >>> (ins.imm & 31)); break;
        case "sra": set(ins.d, R[ins.t] >> (ins.imm & 31)); break;
        case "sllv": set(ins.d, R[ins.t] << (s & 31)); break;
        case "srlv": set(ins.d, R[ins.t] >>> (s & 31)); break;
        case "srav": set(ins.d, R[ins.t] >> (s & 31)); break;
        case "rol": { const k = t & 31; set(ins.d, k ? (s << k) | (s >>> (32 - k)) : s); break; }
        case "ror": { const k = t & 31; set(ins.d, k ? (s >>> k) | (s << (32 - k)) : s); break; }
        case "mult": { const p = BigInt(s) * BigInt(R[ins.t]); this.lo = Number(BigInt.asIntN(32, p)); this.hi = Number(BigInt.asIntN(32, p >> 32n)); break; }
        case "multu": { const p = BigInt(s >>> 0) * BigInt(R[ins.t] >>> 0); this.lo = Number(BigInt.asIntN(32, p)); this.hi = Number(BigInt.asIntN(32, p >> 32n)); break; }
        case "madd": case "maddu": case "msub": {
          const u = ins.name === "maddu", acc = (BigInt(this.hi) << 32n) | BigInt(this.lo >>> 0);
          const p = u ? BigInt(s >>> 0) * BigInt(R[ins.t] >>> 0) : BigInt(s) * BigInt(R[ins.t]);
          const r = ins.name === "msub" ? acc - p : acc + p;
          this.lo = Number(BigInt.asIntN(32, r)); this.hi = Number(BigInt.asIntN(32, r >> 32n)); break;
        }
        case "mul": { const v = Math.imul(s, t); const p = BigInt(s) * BigInt(t); this.lo = v; this.hi = Number(BigInt.asIntN(32, p >> 32n)); set(ins.d, v); break; }
        case "mulu": set(ins.d, Math.imul(s, t)); break;
        case "mulo": { const p = s * t; if (p > 2147483647 || p < -2147483648) throw new MipsError("arithmetic overflow", ins); set(ins.d, p); break; }
        case "div": case "divu": {
          const three = ins.three, a = s, b = t;
          if (b === 0) throw new MipsError("division by zero", ins);
          if (ins.name === "div") { this.lo = (a / b) | 0; this.hi = a % b | 0; }
          else { this.lo = ((a >>> 0) / (b >>> 0)) | 0; this.hi = ((a >>> 0) % (b >>> 0)) | 0; }
          if (three) set(ins.d, this.lo);
          break;
        }
        case "rem": if (t === 0) throw new MipsError("division by zero", ins); set(ins.d, s % t | 0); break;
        case "remu": if (t === 0) throw new MipsError("division by zero", ins); set(ins.d, ((s >>> 0) % (t >>> 0)) | 0); break;
        case "mfhi": set(ins.d, this.hi); break; case "mflo": set(ins.d, this.lo); break;
        case "mthi": this.hi = s; break; case "mtlo": this.lo = s; break;
        case "movn": if (R[ins.t] !== 0) set(ins.d, s); break;
        case "movz": if (R[ins.t] === 0) set(ins.d, s); break;
        case "clz": set(ins.d, Math.clz32(s)); break; case "clo": set(ins.d, Math.clz32(~s)); break;
        case "jr": next = s >>> 0; break;
        case "jalr": { const to = s >>> 0; set(ins.d || 31, this.pc + 4); next = to; break; }
        case "j": case "b": next = ins.target; break;
        case "jal": case "bal": R[31] = this.pc + 4; next = ins.target; break;
        case "beq": if (s === t) next = ins.target; break;
        case "bne": if (s !== t) next = ins.target; break;
        case "blt": if (s < t) next = ins.target; break;
        case "bgt": if (s > t) next = ins.target; break;
        case "ble": if (s <= t) next = ins.target; break;
        case "bge": if (s >= t) next = ins.target; break;
        case "bltu": if ((s >>> 0) < (t >>> 0)) next = ins.target; break;
        case "bgtu": if ((s >>> 0) > (t >>> 0)) next = ins.target; break;
        case "bleu": if ((s >>> 0) <= (t >>> 0)) next = ins.target; break;
        case "bgeu": if ((s >>> 0) >= (t >>> 0)) next = ins.target; break;
        case "blez": if (s <= 0) next = ins.target; break;
        case "bgtz": if (s > 0) next = ins.target; break;
        case "bltz": if (s < 0) next = ins.target; break;
        case "bgez": if (s >= 0) next = ins.target; break;
        case "bltzal": if (s < 0) { R[31] = this.pc + 4; next = ins.target; } break;
        case "bgezal": if (s >= 0) { R[31] = this.pc + 4; next = ins.target; } break;
        case "beqz": if (s === 0) next = ins.target; break;
        case "bnez": if (s !== 0) next = ins.target; break;
        case "lw": case "ll": set(ins.t, this.lw(s + ins.imm, ins)); break;
        case "lh": this.aligned(s + ins.imm, 2, ins, "fetch"); { const [v, o] = this.view(s + ins.imm, 2, ins); set(ins.t, v.getInt16(o, true)); } break;
        case "lhu": this.aligned(s + ins.imm, 2, ins, "fetch"); { const [v, o] = this.view(s + ins.imm, 2, ins); set(ins.t, v.getUint16(o, true)); } break;
        case "lb": set(ins.t, this.lb(s + ins.imm, ins)); break;
        case "lbu": set(ins.t, this.lb(s + ins.imm, ins) & 255); break;
        case "sw": this.sw(s + ins.imm, R[ins.t], ins); break;
        case "sc": this.sw(s + ins.imm, R[ins.t], ins); set(ins.t, 1); break;
        case "sh": this.aligned(s + ins.imm, 2, ins, "store"); { const [v, o] = this.view(s + ins.imm, 2, ins); v.setInt16(o, R[ins.t], true); } break;
        case "sb": this.sb(s + ins.imm, R[ins.t], ins); break;
        case "li": set(ins.t, ins.imm | 0); break;
        case "la": set(ins.t, (s + ins.imm) | 0); break;
        case "move": set(ins.d, s); break;
        case "not": set(ins.d, ~s); break;
        case "neg": if (s === -2147483648) throw new MipsError("arithmetic overflow", ins); set(ins.d, -s); break;
        case "negu": set(ins.d, -s | 0); break;
        case "abs": set(ins.d, s < 0 ? -s | 0 : s); break;
        case "seq": set(ins.d, s === t ? 1 : 0); break; case "sne": set(ins.d, s !== t ? 1 : 0); break;
        case "sge": set(ins.d, s >= t ? 1 : 0); break; case "sgt": set(ins.d, s > t ? 1 : 0); break; case "sle": set(ins.d, s <= t ? 1 : 0); break;
        case "sgeu": set(ins.d, (s >>> 0) >= (t >>> 0) ? 1 : 0); break; case "sgtu": set(ins.d, (s >>> 0) > (t >>> 0) ? 1 : 0); break; case "sleu": set(ins.d, (s >>> 0) <= (t >>> 0) ? 1 : 0); break;
        case "nop": break;
        case "break": throw new MipsError(`break instruction executed${ins.useImm ? " (code " + ins.imm + ")" : ""}`, ins);
        case "teq": if (s === R[ins.t]) throw new MipsError("trap", ins); break;
        case "tne": if (s !== R[ins.t]) throw new MipsError("trap", ins); break;
        case "syscall": { const r = this.syscall(ins); if (r) { this.pc = next; return r; } if (this.done) return "done"; break; }
        // coprocessor 1
        case "mtc1": this.FI[ins.s] = R[ins.t]; break;
        case "mfc1": set(ins.t, this.FI[ins.s]); break;
        case "l.s": case "lwc1": this.FI[ins.t] = this.lw(s + ins.imm, ins); break;
        case "s.s": case "swc1": this.sw(s + ins.imm, this.FI[ins.t], ins); break;
        case "l.d": case "ldc1": { this.even(ins.t, ins); this.aligned(s + ins.imm, 8, ins, "fetch"); const [v, o] = this.view(s + ins.imm, 8, ins); F64[ins.t >> 1] = v.getFloat64(o, true); break; }
        case "s.d": case "sdc1": { this.even(ins.t, ins); this.aligned(s + ins.imm, 8, ins, "store"); const [v, o] = this.view(s + ins.imm, 8, ins); v.setFloat64(o, F64[ins.t >> 1], true); break; }
        case "li.s": F32[ins.d] = ins.fimm; break;
        case "li.d": this.even(ins.d, ins); F64[ins.d >> 1] = ins.fimm; break;
        case "mov.s": F32[ins.d] = F32[ins.s]; break;
        case "mov.d": this.even(ins.d, ins); F64[ins.d >> 1] = F64[ins.s >> 1]; break;
        case "add.s": F32[ins.d] = F32[ins.s] + F32[ins.t]; break;
        case "sub.s": F32[ins.d] = F32[ins.s] - F32[ins.t]; break;
        case "mul.s": F32[ins.d] = F32[ins.s] * F32[ins.t]; break;
        case "div.s": F32[ins.d] = F32[ins.s] / F32[ins.t]; break;
        case "abs.s": F32[ins.d] = Math.abs(F32[ins.s]); break;
        case "neg.s": F32[ins.d] = -F32[ins.s]; break;
        case "sqrt.s": F32[ins.d] = Math.sqrt(F32[ins.s]); break;
        case "add.d": this.even3(ins); F64[ins.d >> 1] = F64[ins.s >> 1] + F64[ins.t >> 1]; break;
        case "sub.d": this.even3(ins); F64[ins.d >> 1] = F64[ins.s >> 1] - F64[ins.t >> 1]; break;
        case "mul.d": this.even3(ins); F64[ins.d >> 1] = F64[ins.s >> 1] * F64[ins.t >> 1]; break;
        case "div.d": this.even3(ins); F64[ins.d >> 1] = F64[ins.s >> 1] / F64[ins.t >> 1]; break;
        case "abs.d": this.even3(ins); F64[ins.d >> 1] = Math.abs(F64[ins.s >> 1]); break;
        case "neg.d": this.even3(ins); F64[ins.d >> 1] = -F64[ins.s >> 1]; break;
        case "sqrt.d": this.even3(ins); F64[ins.d >> 1] = Math.sqrt(F64[ins.s >> 1]); break;
        case "cvt.s.w": F32[ins.d] = this.FI[ins.s]; break;
        case "cvt.w.s": this.FI[ins.d] = toWord(Math.round(F32[ins.s])); break;
        case "cvt.d.w": this.even(ins.d, ins); F64[ins.d >> 1] = this.FI[ins.s]; break;
        case "cvt.w.d": this.even(ins.s, ins); this.FI[ins.d] = toWord(Math.round(F64[ins.s >> 1])); break;
        case "cvt.d.s": this.even(ins.d, ins); F64[ins.d >> 1] = F32[ins.s]; break;
        case "cvt.s.d": this.even(ins.s, ins); F32[ins.d] = F64[ins.s >> 1]; break;
        case "trunc.w.s": this.FI[ins.d] = toWord(Math.trunc(F32[ins.s])); break;
        case "round.w.s": this.FI[ins.d] = toWord(roundEven(F32[ins.s])); break;
        case "floor.w.s": this.FI[ins.d] = toWord(Math.floor(F32[ins.s])); break;
        case "ceil.w.s": this.FI[ins.d] = toWord(Math.ceil(F32[ins.s])); break;
        case "trunc.w.d": this.FI[ins.d] = toWord(Math.trunc(F64[ins.s >> 1])); break;
        case "round.w.d": this.FI[ins.d] = toWord(roundEven(F64[ins.s >> 1])); break;
        case "floor.w.d": this.FI[ins.d] = toWord(Math.floor(F64[ins.s >> 1])); break;
        case "ceil.w.d": this.FI[ins.d] = toWord(Math.ceil(F64[ins.s >> 1])); break;
        case "c.eq.s": this.cc[ins.useImm ? ins.imm & 7 : 0] = F32[ins.s] === F32[ins.t] ? 1 : 0; break;
        case "c.lt.s": this.cc[ins.useImm ? ins.imm & 7 : 0] = F32[ins.s] < F32[ins.t] ? 1 : 0; break;
        case "c.le.s": this.cc[ins.useImm ? ins.imm & 7 : 0] = F32[ins.s] <= F32[ins.t] ? 1 : 0; break;
        case "c.eq.d": this.cc[ins.useImm ? ins.imm & 7 : 0] = F64[ins.s >> 1] === F64[ins.t >> 1] ? 1 : 0; break;
        case "c.lt.d": this.cc[ins.useImm ? ins.imm & 7 : 0] = F64[ins.s >> 1] < F64[ins.t >> 1] ? 1 : 0; break;
        case "c.le.d": this.cc[ins.useImm ? ins.imm & 7 : 0] = F64[ins.s >> 1] <= F64[ins.t >> 1] ? 1 : 0; break;
        case "bc1t": if (this.cc[ins.useImm ? ins.imm & 7 : 0]) next = ins.target; break;
        case "bc1f": if (!this.cc[ins.useImm ? ins.imm & 7 : 0]) next = ins.target; break;
        case "movt.s": if (this.cc[0]) F32[ins.d] = F32[ins.s]; break;
        case "movf.s": if (!this.cc[0]) F32[ins.d] = F32[ins.s]; break;
        default: throw new MipsError(`${ins.name} is not supported yet`, ins);
      }
      this.pc = next;
    }
    return "more";
    function set(r, v) { if (r) R[r] = v; }
  }
  even(r, ins) { if (r & 1) throw new MipsError(`$f${r} is odd: double precision values use an even register ($f0, $f2, ...)`, ins); }
  even3(ins) { this.even(ins.d, ins); this.even(ins.s, ins); if (ins.t) this.even(ins.t, ins); }

  syscall(ins) {
    const R = this.R, v0 = R[2], a0 = R[4], a1 = R[5];
    switch (v0) {
      case 1: this.out(String(a0)); return;
      case 2: this.out(javaFloat(this.F32[12], true)); return;
      case 3: this.out(javaFloat(this.F64[6], false)); return;
      case 4: this.out(this.str(a0, ins)); return;
      case 5: case 6: case 7: case 8: case 12: this.flush(); return { input: v0, ins };
      case 9: { const n = a0; R[2] = this.heap; this.heap = (this.heap + n + 3) & ~3; if (this.heap - DATA_SEG[0] > DATA_SEG[1]) throw new MipsError("out of memory (sbrk asked for too much)", ins); return; }
      case 10: this.flush(); this.done = true; return;
      case 11: this.out(String.fromCharCode(a0 & 255)); return;
      case 17: this.flush(); this.exitCode = a0; this.done = true; return;
      case 30: { const t = Date.now(); R[4] = t % 4294967296 | 0; R[5] = Math.floor(t / 4294967296) | 0; return; }
      case 31: case 33: return; // MIDI out: no sound here
      case 32: return; // sleep: ignored
      case 34: this.out("0x" + (a0 >>> 0).toString(16).padStart(8, "0")); return;
      case 35: this.out((a0 >>> 0).toString(2).padStart(32, "0")); return;
      case 36: this.out(String(a0 >>> 0)); return;
      case 40: this.seed = (a1 >>> 0) || 1; return;
      case 41: R[4] = (this.rand() * 4294967296) | 0; return;
      case 42: if (a1 <= 0) throw new MipsError("upper bound of range cannot be negative or zero (syscall 42)", ins); R[4] = Math.floor(this.rand() * a1); return;
      case 43: this.F32[0] = this.rand(); return;
      case 44: this.F64[0] = this.rand(); return;
      default: throw new MipsError(`unknown system call ${v0} ($v0). Common ones: 1 print int, 4 print string, 5 read int, 8 read string, 10 exit, 11 print char`, ins);
    }
  }
  /** Give the answer to an input request (a line of text, or null at the end of input). */
  answer(kind, line, ins) {
    const R = this.R;
    if (line == null) line = "";
    const s = String(line).replace(/\r?\n$/, "");
    if (kind === 5) { const t = s.trim(); if (!/^[+-]?\d+$/.test(t) && !/^[+-]?0x[0-9a-f]+$/i.test(t)) throw new MipsError(`invalid integer input "${t}" (syscall 5)`, ins); R[2] = Number(t) | 0; }
    else if (kind === 6) { const v = Number(s.trim()); if (s.trim() === "" || Number.isNaN(v)) throw new MipsError(`invalid float input "${s.trim()}" (syscall 6)`, ins); this.F32[0] = v; }
    else if (kind === 7) { const v = Number(s.trim()); if (s.trim() === "" || Number.isNaN(v)) throw new MipsError(`invalid double input "${s.trim()}" (syscall 7)`, ins); this.F64[0] = v; }
    else if (kind === 12) R[2] = (s + "\n").charCodeAt(0);
    else if (kind === 8) {
      const buf = R[4], max = R[5];
      if (max < 1) return;
      const bytes = new TextEncoder().encode(s + "\n").slice(0, max - 1);
      bytes.forEach((b, i) => this.sb(buf + i, b, ins));
      this.sb(buf + bytes.length, 0, ins);
    }
  }
  registers() {
    const out = [];
    for (let i = 1; i < 32; i++) if (this.R[i] !== 0 && ![28, 29, 31].includes(i) || (i === 29 && this.R[29] !== SP_INIT) || (i === 31 && this.R[31] !== EXIT_ADDR) || (i === 28 && this.R[28] !== GP_INIT)) out.push(`$${REG_NAMES[i]} = ${this.R[i]}${Math.abs(this.R[i]) > 9 ? ` (0x${(this.R[i] >>> 0).toString(16)})` : ""}`);
    if (this.hi) out.push(`hi = ${this.hi}`);
    if (this.lo) out.push(`lo = ${this.lo}`);
    for (let i = 0; i < 32; i++) if (this.FI[i] !== 0) out.push(`$f${i} = ${javaFloat(this.F32[i], true)}`);
    return out;
  }
}
const imm16 = (v) => ((v >>> 0) > 0xffff ? v | 0 : v & 0xffff); // andi/ori/xori zero-extend; bigger values act like the pseudo-instruction
const toWord = (v) => (Number.isFinite(v) && v <= 2147483647 && v >= -2147483648 ? v | 0 : 2147483647);
const roundEven = (v) => { const r = Math.round(v); return Math.abs(v % 1) === 0.5 && r % 2 ? r - 1 : r; };

const where = (ins) => (ins?.l ? `${ins.l.file}:${ins.l.line}` : "");

/** Assemble and run a program with the runner's io ({ out, err, input }). Returns an exit code. */
export async function runMips({ files, entry, io }) {
  const asm = assemble(files, entry);
  if (asm.errors.length) {
    for (const e of asm.errors.slice(0, 30)) io.err(`${e.file}:${e.line}: error: ${e.message}${e.macro ? ` (in macro ${e.macro})` : ""}\n`);
    if (asm.errors.length > 30) io.err(`... and ${asm.errors.length - 30} more\n`);
    io.err(`${asm.errors.length} error${asm.errors.length === 1 ? "" : "s"}: nothing was run.\n`);
    return 1;
  }
  const m = new Machine(asm, io);
  let printed = false;
  const out0 = io.out;
  m.io = { ...io, out: (s) => { printed = true; out0(s); } };
  try {
    for (;;) {
      const r = m.run();
      if (r === "done") break;
      if (r === "more") { await null; continue; }
      const prompts = { 5: "", 6: "", 7: "", 8: "", 12: "" };
      const line = await io.input(prompts[r.input]);
      m.answer(r.input, line, r.ins);
    }
    m.flush();
    if (m.dropped) io.out(`${printed ? "\n" : ""}-- program is finished running (dropped off bottom) --\n`);
    if (!printed && !m.dropped) {
      const regs = m.registers();
      if (regs.length) io.out(`The program printed nothing. Registers that changed:\n  ${regs.join("\n  ")}\n`);
    } else if (!printed && m.dropped) {
      const regs = m.registers();
      if (regs.length) io.out(`Registers that changed:\n  ${regs.join("\n  ")}\n`);
    }
    return m.exitCode;
  } catch (e) {
    m.flush();
    if (!(e instanceof MipsError)) throw e;
    const ins = e.ins || m.last;
    io.err(`${printed ? "\n" : ""}${where(ins)}: Runtime exception at 0x${(ins?.addr >>> 0).toString(16).padStart(8, "0")}: ${e.message}\n`);
    const regs = m.registers();
    if (regs.length) io.err(`Registers: ${regs.slice(0, 24).join(", ")}\n`);
    return 1;
  }
}
