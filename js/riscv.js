// RISC-V assembly on your device: an assembler and simulator in the style of RARS (the RISC-V version of
// MARS that courses use). RV32I with the M (multiply and divide), F and D (floating point) extensions, the
// usual pseudo-instructions, %hi/%lo, .eqv, .include, macros, and the RARS system calls (number in a7).
// It shares the source and data handling with the MIPS assembler; memory is laid out the same way.

import { TEXT_BASE, HEAP_BASE, GP_INIT, SP_INIT, AsmError, assembleWith, splitOperands, evalExpr, javaFloat } from "./mips.js";

const DATA_SEG = [0x10000000, 0x400000], STACK_SEG = [0x7ff00000, 0x100000];
const EXIT_ADDR = 0x003ffffc; // ra starts here, so `ret` at the end of main ends the program

export const REG_NAMES = ["zero", "ra", "sp", "gp", "tp", "t0", "t1", "t2", "s0", "s1", "a0", "a1", "a2", "a3", "a4", "a5", "a6", "a7",
  "s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9", "s10", "s11", "t3", "t4", "t5", "t6"];
export const FREG_NAMES = ["ft0", "ft1", "ft2", "ft3", "ft4", "ft5", "ft6", "ft7", "fs0", "fs1", "fa0", "fa1", "fa2", "fa3", "fa4", "fa5", "fa6", "fa7",
  "fs2", "fs3", "fs4", "fs5", "fs6", "fs7", "fs8", "fs9", "fs10", "fs11", "ft8", "ft9", "ft10", "ft11"];
const REG = Object.fromEntries(REG_NAMES.map((n, i) => [n, i])); REG.fp = 8;
const FREG = Object.fromEntries(FREG_NAMES.map((n, i) => [n, i]));
export function regNum(tok) { const t = String(tok).trim(); const m = /^x(\d+)$/.exec(t); if (m) return +m[1] < 32 ? +m[1] : -1; return REG[t] ?? -1; }
export function fregNum(tok) { const t = String(tok).trim(); const m = /^f(\d+)$/.exec(t); if (m) return +m[1] < 32 ? +m[1] : -1; return FREG[t] ?? -1; }
const ROUNDING = { rne: 0, rtz: 1, rdn: 2, rup: 3, rmm: 4, dyn: 7 };

/** Which assembly a .s or .asm file is written in: "riscv", "mips" or null (something else, such as x86). */
export function asmFlavor(src) {
  const s = String(src || "").replace(/#.*$/gm, "");
  if (/\$(?:zero|at|v[01]|a[0-3]|t\d|s[0-8]|k[01]|gp|sp|fp|ra|\d{1,2})\b/.test(s)) return "mips";
  if (/\becall\b/.test(s)) return "riscv";
  if (/^\s*(?:[\w.]+:\s*)*(?:li|mv|addi|add|lw|sw|la|jal|beq|bne|ret|call)\s+(?:zero|ra|sp|x\d{1,2}|a[0-7]|t[0-6]|s(?:1[01]|\d))\b/m.test(s)) return "riscv";
  if (/\bsyscall\b/.test(s) && /\.(?:asciiz|text)\b/.test(s)) return "mips";
  return null;
}

/* ---------------- instruction table ---------------- */
// operand shapes: d s t = integer registers (rd, rs1, rs2), D S T U = float registers, i = immediate,
// m = memory: offset(reg) or a label, l = label, r = rounding mode (optional), _ = a scratch register RARS takes
const SHAPES = {};
const def = (names, shapes) => { for (const n of names.split(" ")) SHAPES[n] = shapes; };
def("add sub sll slt sltu xor srl sra or and mul mulh mulhsu mulhu div divu rem remu sgt sgtu", ["d,s,t"]);
def("addi slti sltiu xori ori andi slli srli srai", ["d,s,i"]);
def("lb lh lw lbu lhu", ["d,m", "d,m,_"]);
def("sb sh sw", ["t,m", "t,m,_"]);
def("beq bne blt bge bltu bgeu bgt ble bgtu bleu", ["s,t,l"]);
def("beqz bnez blez bgez bltz bgtz", ["s,l"]);
def("lui auipc li", ["d,i"]);
def("la", ["d,i"]);
def("mv not neg seqz snez sltz sgtz", ["d,s"]);
def("j b call tail", ["l"]);
def("jal", ["l", "d,l"]);
def("jalr", ["s", "d,s", "d,s,i", "d,m"]);
def("jr", ["s", "s,i"]);
def("ecall ebreak ret nop fence.i uret", [""]);
def("fence", ["", "a,a"]);
def("rdcycle rdtime rdinstret rdcycleh rdtimeh rdinstreth", ["d"]);
def("csrr", ["d,a"]);
for (const p of ["s", "d"]) {
  def(`fadd.${p} fsub.${p} fmul.${p} fdiv.${p}`, ["D,S,T", "D,S,T,r"]);
  def(`fsqrt.${p}`, ["D,S", "D,S,r"]);
  def(`fmin.${p} fmax.${p} fsgnj.${p} fsgnjn.${p} fsgnjx.${p}`, ["D,S,T"]);
  def(`fmadd.${p} fmsub.${p} fnmadd.${p} fnmsub.${p}`, ["D,S,T,U", "D,S,T,U,r"]);
  def(`feq.${p} flt.${p} fle.${p} fgt.${p} fge.${p}`, ["d,S,T"]);
  def(`fclass.${p}`, ["d,S"]);
  def(`fcvt.w.${p} fcvt.wu.${p}`, ["d,S", "d,S,r"]);
  def(`fcvt.${p}.w fcvt.${p}.wu`, ["D,s", "D,s,r"]);
  def(`fmv.${p} fabs.${p} fneg.${p}`, ["D,S"]);
}
def("flw fld", ["D,m", "D,m,_"]);
def("fsw fsd", ["T,m", "T,m,_"]);
def("fcvt.s.d", ["D,S", "D,S,r"]);
def("fcvt.d.s", ["D,S", "D,S,r"]);
def("fmv.x.w fmv.x.s", ["d,S"]);
def("fmv.w.x fmv.s.x", ["D,s"]);
export const INSTRUCTIONS = Object.keys(SHAPES);

const describe = (k) => ({ d: "rd", s: "rs1", t: "rs2", D: "fd", S: "fs1", T: "fs2", U: "fs3", i: "imm", m: "offset(rs1)", l: "label", r: "rounding mode", _: "scratch register", a: "operand" }[k] || k);
const RANGE12 = new Set(["addi", "slti", "sltiu", "xori", "ori", "andi", "jalr"]);

/** A value with %hi(x) / %lo(x) understood (GNU style, for lui/addi pairs). */
function evalImm(o, labels, L) {
  const m = /^%(hi|lo)\((.+)\)$/.exec(o.trim());
  if (!m) return evalExpr(o, labels, L).v;
  const v = evalExpr(m[2], labels, L).v | 0;
  return m[1] === "hi" ? ((v + 0x800) >>> 12) & 0xfffff : (v << 20) >> 20;
}
function parseMem(o, labels, L) {
  const t = o.trim();
  const m = /^(.*?)\(\s*(\w+)\s*\)$/.exec(t);
  if (m && regNum(m[2]) >= 0) return { base: regNum(m[2]), off: m[1].trim() ? evalImm(m[1], labels, L) | 0 : 0, label: false };
  if (regNum(t) >= 0) throw new AsmError(`"${t}" needs parentheses here: 0(${t})`, L);
  return { base: 0, off: evalImm(t, labels, L) | 0, label: true };
}

function encodeShape(c, shape, ops, labels) {
  const L = c.l;
  const ins = { name: c.name, l: L, addr: c.addr, d: 0, s: 0, t: 0, u: 0, imm: 0, rm: 7 };
  const parts = shape ? shape.split(",") : [];
  parts.forEach((k, i) => {
    const o = ops[i];
    const reg = () => { const r = regNum(o); if (r < 0) throw new AsmError(`"${o}" is not a register${fregNum(o) >= 0 ? " (it is a floating-point register)" : /^\$/.test(o) ? " (RISC-V registers have no $: write t0, a0, x5...)" : ""}`, L); return r; };
    const freg = () => { const r = fregNum(o); if (r < 0) throw new AsmError(`"${o}" is not a floating-point register (f0 to f31, ft0, fa0, fs0...)`, L); return r; };
    if (k === "d") ins.d = reg();
    else if (k === "s") ins.s = reg();
    else if (k === "t") ins.t = reg();
    else if (k === "_") reg();
    else if (k === "D") ins.d = freg();
    else if (k === "S") ins.s = freg();
    else if (k === "T") ins.t = freg();
    else if (k === "U") ins.u = freg();
    else if (k === "r") { if (!(o.toLowerCase() in ROUNDING)) throw new AsmError(`"${o}" is not a rounding mode (rne, rtz, rdn, rup, rmm or dyn)`, L); ins.rm = ROUNDING[o.toLowerCase()]; }
    else if (k === "a") ins.csr = o.toLowerCase();
    else if (k === "i") {
      if (regNum(o) >= 0) throw new AsmError(`${c.name} needs a number here, not the register ${o}${["addi", "andi", "ori", "xori", "slti", "sltiu", "slli", "srli", "srai"].includes(c.name) ? ` (use ${c.name.slice(0, -1)} for a register)` : ""}`, L);
      ins.imm = evalImm(o, labels, L);
    } else if (k === "m") { const mm = parseMem(o, labels, L); ins.s = mm.base; ins.imm = mm.off; }
    else if (k === "l") {
      if (regNum(o) >= 0) throw new AsmError(`${c.name} needs a label, not a register${c.name === "j" || c.name === "jal" ? ` (use ${c.name === "j" ? "jr" : "jalr"} for a register)` : ""}`, L);
      ins.target = evalExpr(o, labels, L).v >>> 0;
    }
  });
  const n = c.name;
  if (RANGE12.has(n) && shape === "d,s,i" && (ins.imm < -2048 || ins.imm > 2047)) throw new AsmError(`${ins.imm} does not fit in ${n} (-2048 to 2047); load it with li first`, L);
  if (["slli", "srli", "srai"].includes(n) && (ins.imm < 0 || ins.imm > 31)) throw new AsmError("A shift amount is 0 to 31", L);
  if ((n === "lui" || n === "auipc") && (ins.imm < -524288 || ins.imm > 0xfffff)) throw new AsmError(`${n} takes a 20-bit value (0 to 1048575); use li for a whole number`, L);
  if (n === "jal" && !shape.startsWith("d")) ins.d = 1;
  if (n === "jalr" && shape === "s") { ins.d = 1; }
  if (n === "jr") ins.d = 0;
  return ins;
}
function encode(c, labels) {
  const shapes = SHAPES[c.name];
  const ops = c.rest.trim() ? splitOperands(c.rest) : [];
  const cands = shapes.filter((s) => (s ? s.split(",").length : 0) === ops.length);
  if (!cands.length) {
    const want = shapes.map((s) => (s ? `${c.name} ${s.split(",").map(describe).join(", ")}` : c.name)).join(" or ");
    throw new AsmError(`${c.name} takes ${[...new Set(shapes.map((s) => (s ? s.split(",").length : 0)))].join(" or ")} operand${shapes.length === 1 && shapes[0].split(",").length === 1 ? "" : "s"}: ${want}`, c.l);
  }
  let first;
  for (const s of cands) {
    try { return encodeShape(c, s, ops, labels); } catch (e) { if (!(e instanceof AsmError)) throw e; first ||= e; }
  }
  // add t0, t1, 5: say which instruction takes a number
  const imm = { add: "addi", and: "andi", or: "ori", xor: "xori", slt: "slti", sltu: "sltiu", sll: "slli", srl: "srli", sra: "srai" }[c.name];
  if (imm && ops.length === 3 && regNum(ops[2]) < 0 && fregNum(ops[2]) < 0) throw new AsmError(`${c.name} adds up registers; for a number write ${imm} ${ops.join(", ")}`, c.l);
  if (c.name === "sub" && ops.length === 3 && regNum(ops[2]) < 0) throw new AsmError(`sub takes registers; for a number write addi ${ops[0]}, ${ops[1]}, -${ops[2]}`, c.l);
  throw first;
}

/** Assemble RISC-V source. Returns { code, data, labels, errors, start } like the MIPS assembler. */
export function assemble(files, entry) { return assembleWith(files, entry, { shapes: SHAPES, encode, name: "main.s" }); }

/* ---------------- simulator ---------------- */
export class RiscvError extends Error { constructor(msg, ins) { super(msg); this.ins = ins; } }
const scratch = new DataView(new ArrayBuffer(8));
const f32bits = (v) => { scratch.setFloat32(0, v, true); return scratch.getInt32(0, true); };
const bitsf32 = (b) => { scratch.setInt32(0, b, true); return scratch.getFloat32(0, true); };
function roundMode(v, rm) {
  if (rm === 1) return Math.trunc(v);
  if (rm === 2) return Math.floor(v);
  if (rm === 3) return Math.ceil(v);
  if (rm === 4) return v < 0 ? -Math.round(-v) : Math.round(v); // to nearest, ties away from zero
  const r = Math.round(v); return Math.abs(v % 1) === 0.5 && r % 2 ? r - 1 : r; // to nearest, ties to even
}
const toInt = (v, rm) => (Number.isNaN(v) ? 2147483647 : (v = roundMode(v, rm)) >= 2147483647 ? 2147483647 : v <= -2147483648 ? -2147483648 : v | 0);
const toUint = (v, rm) => (Number.isNaN(v) ? -1 : (v = roundMode(v, rm)) >= 4294967295 ? -1 : v <= 0 ? 0 : v >>> 0 | 0);
function fclass(v, single) {
  if (Number.isNaN(v)) return 1 << 9; // quiet NaN
  const min = single ? 1.1754943508222875e-38 : 2.2250738585072014e-308, neg = v < 0 || Object.is(v, -0);
  if (v === -Infinity) return 1; if (v === Infinity) return 1 << 7;
  if (v === 0) return neg ? 1 << 3 : 1 << 4;
  const sub = Math.abs(v) < min;
  return neg ? (sub ? 1 << 2 : 1 << 1) : (sub ? 1 << 5 : 1 << 6);
}
const signOf = (v) => v < 0 || Object.is(v, -0);
const fmin = (a, b) => (Number.isNaN(a) ? b : Number.isNaN(b) ? a : a === b ? (signOf(a) ? a : b) : Math.min(a, b));
const fmax = (a, b) => (Number.isNaN(a) ? b : Number.isNaN(b) ? a : a === b ? (signOf(a) ? b : a) : Math.max(a, b));
const withSign = (mag, neg) => (Number.isNaN(mag) ? mag : neg ? -Math.abs(mag) : Math.abs(mag));

export class Machine {
  constructor(asm, io) {
    this.asm = asm; this.io = io;
    this.R = new Int32Array(32); this.F = new Float64Array(32);
    this.data = new Uint8Array(DATA_SEG[1]); this.data.set(asm.data);
    this.stack = new Uint8Array(STACK_SEG[1]);
    this.dv = new DataView(this.data.buffer); this.sv = new DataView(this.stack.buffer);
    this.R[2] = SP_INIT; this.R[3] = GP_INIT; this.R[1] = EXIT_ADDR;
    this.pc = asm.start; this.heap = HEAP_BASE; this.steps = 0; this.outBuf = ""; this.exitCode = 0; this.done = false;
    this.seed = 0x2545F491; this.t0 = Date.now();
  }
  view(addr, n, ins) {
    addr >>>= 0;
    if (addr >= DATA_SEG[0] && addr + n <= DATA_SEG[0] + DATA_SEG[1]) return [this.dv, addr - DATA_SEG[0]];
    if (addr >= STACK_SEG[0] && addr + n <= STACK_SEG[0] + STACK_SEG[1]) return [this.sv, addr - STACK_SEG[0]];
    throw new RiscvError(`address out of range 0x${addr.toString(16).padStart(8, "0")}${addr < 0x1000 ? " (a null or uninitialized pointer?)" : ""}`, ins);
  }
  aligned(addr, n, ins, what) { if ((addr >>> 0) % n) throw new RiscvError(`${what} address misaligned 0x${(addr >>> 0).toString(16).padStart(8, "0")} (a ${n === 4 ? "word" : n === 2 ? "halfword" : "doubleword"} must start at a multiple of ${n})`, ins); }
  lw(a, ins) { this.aligned(a, 4, ins, "Load"); const [v, o] = this.view(a, 4, ins); return v.getInt32(o, true); }
  sw(a, x, ins) { this.aligned(a, 4, ins, "Store"); const [v, o] = this.view(a, 4, ins); v.setInt32(o, x, true); }
  lb(a, ins) { const [v, o] = this.view(a, 1, ins); return v.getInt8(o); }
  sb(a, x, ins) { const [v, o] = this.view(a, 1, ins); v.setInt8(o, (x << 24) >> 24); }
  str(a, ins, max = 1 << 20) { const bytes = []; for (let i = 0; i < max; i++) { const b = this.lb(a + i, ins) & 255; if (!b) break; bytes.push(b); } return new TextDecoder().decode(new Uint8Array(bytes)); }
  out(s) { this.outBuf += s; if (this.outBuf.length > 8192) this.flush(); }
  flush() { if (this.outBuf) { this.io.out(this.outBuf); this.outBuf = ""; } }
  rand() { let x = this.seed; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; this.seed = x >>> 0; return this.seed / 4294967296; }

  /** Run until the program ends or needs input. Returns "done", "more", or { input: kind }. */
  run(limit = 2e6) {
    const R = this.R, F = this.F, code = this.asm.code, fr = Math.fround;
    for (let n = 0; n < limit; n++) {
      if (this.pc === EXIT_ADDR) { this.done = true; return "done"; }
      const idx = (this.pc - TEXT_BASE) >>> 2;
      if (idx >= code.length || this.pc < TEXT_BASE || this.pc & 3) {
        if (idx === code.length && this.pc >= TEXT_BASE) { this.flush(); this.dropped = true; this.done = true; return "done"; }
        throw new RiscvError(`invalid program counter 0x${(this.pc >>> 0).toString(16).padStart(8, "0")} (a jump to a place with no instruction)`, this.last);
      }
      const ins = code[idx];
      this.last = ins; this.steps++;
      let next = this.pc + 4;
      const s = R[ins.s], t = R[ins.t], d = ins.d;
      switch (ins.name) {
        case "add": set(d, (s + t) | 0); break;
        case "sub": set(d, (s - t) | 0); break;
        case "addi": set(d, (s + ins.imm) | 0); break;
        case "and": set(d, s & t); break; case "andi": set(d, s & ins.imm); break;
        case "or": set(d, s | t); break; case "ori": set(d, s | ins.imm); break;
        case "xor": set(d, s ^ t); break; case "xori": set(d, s ^ ins.imm); break;
        case "slt": set(d, s < t ? 1 : 0); break; case "slti": set(d, s < ins.imm ? 1 : 0); break;
        case "sltu": set(d, (s >>> 0) < (t >>> 0) ? 1 : 0); break; case "sltiu": set(d, (s >>> 0) < ((ins.imm | 0) >>> 0) ? 1 : 0); break;
        case "sgt": set(d, s > t ? 1 : 0); break; case "sgtu": set(d, (s >>> 0) > (t >>> 0) ? 1 : 0); break;
        case "sll": set(d, s << (t & 31)); break; case "slli": set(d, s << ins.imm); break;
        case "srl": set(d, s >>> (t & 31)); break; case "srli": set(d, s >>> ins.imm); break;
        case "sra": set(d, s >> (t & 31)); break; case "srai": set(d, s >> ins.imm); break;
        case "lui": set(d, (ins.imm & 0xfffff) << 12); break;
        case "auipc": set(d, (this.pc + ((ins.imm & 0xfffff) << 12)) | 0); break;
        case "mul": set(d, Math.imul(s, t)); break;
        case "mulh": set(d, Number(BigInt.asIntN(32, (BigInt(s) * BigInt(t)) >> 32n))); break;
        case "mulhu": set(d, Number(BigInt.asIntN(32, (BigInt(s >>> 0) * BigInt(t >>> 0)) >> 32n))); break;
        case "mulhsu": set(d, Number(BigInt.asIntN(32, (BigInt(s) * BigInt(t >>> 0)) >> 32n))); break;
        // division never traps on RISC-V: x/0 is -1 and x%0 is x
        case "div": set(d, t === 0 ? -1 : s === -2147483648 && t === -1 ? s : (s / t) | 0); break;
        case "divu": set(d, t === 0 ? -1 : ((s >>> 0) / (t >>> 0)) | 0); break;
        case "rem": set(d, t === 0 ? s : s === -2147483648 && t === -1 ? 0 : s % t | 0); break;
        case "remu": set(d, t === 0 ? s : ((s >>> 0) % (t >>> 0)) | 0); break;
        case "lw": set(d, this.lw(s + ins.imm, ins)); break;
        case "lh": this.aligned(s + ins.imm, 2, ins, "Load"); { const [v, o] = this.view(s + ins.imm, 2, ins); set(d, v.getInt16(o, true)); } break;
        case "lhu": this.aligned(s + ins.imm, 2, ins, "Load"); { const [v, o] = this.view(s + ins.imm, 2, ins); set(d, v.getUint16(o, true)); } break;
        case "lb": set(d, this.lb(s + ins.imm, ins)); break;
        case "lbu": set(d, this.lb(s + ins.imm, ins) & 255); break;
        case "sw": this.sw(s + ins.imm, t, ins); break;
        case "sh": this.aligned(s + ins.imm, 2, ins, "Store"); { const [v, o] = this.view(s + ins.imm, 2, ins); v.setInt16(o, t, true); } break;
        case "sb": this.sb(s + ins.imm, t, ins); break;
        case "beq": if (s === t) next = ins.target; break;
        case "bne": if (s !== t) next = ins.target; break;
        case "blt": if (s < t) next = ins.target; break;
        case "bge": if (s >= t) next = ins.target; break;
        case "bltu": if ((s >>> 0) < (t >>> 0)) next = ins.target; break;
        case "bgeu": if ((s >>> 0) >= (t >>> 0)) next = ins.target; break;
        case "bgt": if (s > t) next = ins.target; break;
        case "ble": if (s <= t) next = ins.target; break;
        case "bgtu": if ((s >>> 0) > (t >>> 0)) next = ins.target; break;
        case "bleu": if ((s >>> 0) <= (t >>> 0)) next = ins.target; break;
        case "beqz": if (s === 0) next = ins.target; break;
        case "bnez": if (s !== 0) next = ins.target; break;
        case "blez": if (s <= 0) next = ins.target; break;
        case "bgez": if (s >= 0) next = ins.target; break;
        case "bltz": if (s < 0) next = ins.target; break;
        case "bgtz": if (s > 0) next = ins.target; break;
        case "j": case "b": case "tail": next = ins.target; break;
        case "jal": set(d, this.pc + 4); next = ins.target; break;
        case "call": R[1] = this.pc + 4; next = ins.target; break;
        case "jalr": { const to = ((s + ins.imm) & ~1) >>> 0; set(d, this.pc + 4); next = to; break; }
        case "jr": next = ((s + ins.imm) & ~1) >>> 0; break;
        case "ret": next = R[1] >>> 0; break;
        case "li": set(d, ins.imm | 0); break;
        case "la": set(d, ins.imm | 0); break;
        case "mv": set(d, s); break;
        case "not": set(d, ~s); break;
        case "neg": set(d, -s | 0); break;
        case "seqz": set(d, s === 0 ? 1 : 0); break; case "snez": set(d, s !== 0 ? 1 : 0); break;
        case "sltz": set(d, s < 0 ? 1 : 0); break; case "sgtz": set(d, s > 0 ? 1 : 0); break;
        case "nop": case "fence": case "fence.i": break;
        case "rdcycle": case "rdinstret": set(d, this.steps - 1); break;
        case "rdtime": set(d, (Date.now() - this.t0) | 0); break;
        case "rdcycleh": case "rdinstreth": case "rdtimeh": set(d, 0); break;
        case "csrr": set(d, ins.csr === "cycle" || ins.csr === "instret" ? this.steps - 1 : ins.csr === "time" ? (Date.now() - this.t0) | 0 : 0); break;
        case "ebreak": throw new RiscvError("ebreak: the program stopped at a breakpoint instruction", ins);
        case "uret": throw new RiscvError("uret outside of an exception handler", ins);
        case "ecall": { const r = this.ecall(ins); if (r) { this.pc = next; return r; } if (this.done) return "done"; break; }
        // floating point: singles are kept rounded to float precision
        case "flw": F[d] = bitsf32(this.lw(s + ins.imm, ins)); break;
        case "fsw": this.sw(s + ins.imm, f32bits(F[ins.t]), ins); break;
        case "fld": { this.aligned(s + ins.imm, 4, ins, "Load"); const [v, o] = this.view(s + ins.imm, 8, ins); F[d] = v.getFloat64(o, true); break; }
        case "fsd": { this.aligned(s + ins.imm, 4, ins, "Store"); const [v, o] = this.view(s + ins.imm, 8, ins); v.setFloat64(o, F[ins.t], true); break; }
        case "fadd.s": F[d] = fr(F[ins.s] + F[ins.t]); break; case "fadd.d": F[d] = F[ins.s] + F[ins.t]; break;
        case "fsub.s": F[d] = fr(F[ins.s] - F[ins.t]); break; case "fsub.d": F[d] = F[ins.s] - F[ins.t]; break;
        case "fmul.s": F[d] = fr(F[ins.s] * F[ins.t]); break; case "fmul.d": F[d] = F[ins.s] * F[ins.t]; break;
        case "fdiv.s": F[d] = fr(F[ins.s] / F[ins.t]); break; case "fdiv.d": F[d] = F[ins.s] / F[ins.t]; break;
        case "fsqrt.s": F[d] = fr(Math.sqrt(F[ins.s])); break; case "fsqrt.d": F[d] = Math.sqrt(F[ins.s]); break;
        case "fmin.s": F[d] = fr(fmin(F[ins.s], F[ins.t])); break; case "fmin.d": F[d] = fmin(F[ins.s], F[ins.t]); break;
        case "fmax.s": F[d] = fr(fmax(F[ins.s], F[ins.t])); break; case "fmax.d": F[d] = fmax(F[ins.s], F[ins.t]); break;
        case "fmadd.s": F[d] = fr(F[ins.s] * F[ins.t] + F[ins.u]); break; case "fmadd.d": F[d] = F[ins.s] * F[ins.t] + F[ins.u]; break;
        case "fmsub.s": F[d] = fr(F[ins.s] * F[ins.t] - F[ins.u]); break; case "fmsub.d": F[d] = F[ins.s] * F[ins.t] - F[ins.u]; break;
        case "fnmadd.s": F[d] = fr(-(F[ins.s] * F[ins.t]) - F[ins.u]); break; case "fnmadd.d": F[d] = -(F[ins.s] * F[ins.t]) - F[ins.u]; break;
        case "fnmsub.s": F[d] = fr(-(F[ins.s] * F[ins.t]) + F[ins.u]); break; case "fnmsub.d": F[d] = -(F[ins.s] * F[ins.t]) + F[ins.u]; break;
        case "fsgnj.s": case "fsgnj.d": F[d] = withSign(F[ins.s], signOf(F[ins.t])); break;
        case "fsgnjn.s": case "fsgnjn.d": F[d] = withSign(F[ins.s], !signOf(F[ins.t])); break;
        case "fsgnjx.s": case "fsgnjx.d": F[d] = withSign(F[ins.s], signOf(F[ins.s]) !== signOf(F[ins.t])); break;
        case "fmv.s": case "fmv.d": F[d] = F[ins.s]; break;
        case "fabs.s": case "fabs.d": F[d] = Math.abs(F[ins.s]); break;
        case "fneg.s": case "fneg.d": F[d] = -F[ins.s]; break;
        case "feq.s": case "feq.d": set(d, F[ins.s] === F[ins.t] ? 1 : 0); break;
        case "flt.s": case "flt.d": set(d, F[ins.s] < F[ins.t] ? 1 : 0); break;
        case "fle.s": case "fle.d": set(d, F[ins.s] <= F[ins.t] ? 1 : 0); break;
        case "fgt.s": case "fgt.d": set(d, F[ins.s] > F[ins.t] ? 1 : 0); break;
        case "fge.s": case "fge.d": set(d, F[ins.s] >= F[ins.t] ? 1 : 0); break;
        case "fclass.s": set(d, fclass(F[ins.s], true)); break; case "fclass.d": set(d, fclass(F[ins.s], false)); break;
        case "fcvt.w.s": case "fcvt.w.d": set(d, toInt(F[ins.s], ins.rm === 7 ? 0 : ins.rm)); break;
        case "fcvt.wu.s": case "fcvt.wu.d": set(d, toUint(F[ins.s], ins.rm === 7 ? 0 : ins.rm)); break;
        case "fcvt.s.w": F[d] = fr(s); break; case "fcvt.d.w": F[d] = s; break;
        case "fcvt.s.wu": F[d] = fr(s >>> 0); break; case "fcvt.d.wu": F[d] = s >>> 0; break;
        case "fcvt.s.d": F[d] = fr(F[ins.s]); break; case "fcvt.d.s": F[d] = F[ins.s]; break;
        case "fmv.x.w": case "fmv.x.s": set(d, f32bits(F[ins.s])); break;
        case "fmv.w.x": case "fmv.s.x": F[d] = bitsf32(s); break;
        default: throw new RiscvError(`${ins.name} is not supported yet`, ins);
      }
      this.pc = next;
    }
    return "more";
    function set(r, v) { if (r) R[r] = v; }
  }

  ecall(ins) {
    const R = this.R, F = this.F, a7 = R[17], a0 = R[10], a1 = R[11];
    switch (a7) {
      case 1: this.out(String(a0)); return;
      case 2: this.out(javaFloat(Math.fround(F[10]), true)); return;
      case 3: this.out(javaFloat(F[10], false)); return;
      case 4: this.out(this.str(a0, ins)); return;
      case 5: case 6: case 7: case 8: case 12: this.flush(); return { input: a7, ins };
      case 9: { const n = a0; R[10] = this.heap; this.heap = (this.heap + n + 3) & ~3; if (this.heap - DATA_SEG[0] > DATA_SEG[1]) throw new RiscvError("out of memory (sbrk asked for too much)", ins); return; }
      case 10: this.flush(); this.done = true; return;
      case 11: this.out(String.fromCharCode(a0 & 255)); return;
      case 93: this.flush(); this.exitCode = a0; this.done = true; return;
      case 30: { const t = Date.now(); R[10] = t % 4294967296 | 0; R[11] = Math.floor(t / 4294967296) | 0; return; }
      case 31: case 33: case 32: return; // MIDI and sleep: nothing to do here
      case 34: this.out("0x" + (a0 >>> 0).toString(16).padStart(8, "0")); return;
      case 35: this.out("0b" + (a0 >>> 0).toString(2).padStart(32, "0")); return;
      case 36: this.out(String(a0 >>> 0)); return;
      case 40: this.seed = (a1 >>> 0) || 1; return;
      case 41: R[10] = (this.rand() * 4294967296) | 0; return;
      case 42: if (a1 <= 0) throw new RiscvError("upper bound of range cannot be negative or zero (ecall 42)", ins); R[10] = Math.floor(this.rand() * a1); return;
      case 43: F[10] = Math.fround(this.rand()); return;
      case 44: F[10] = this.rand(); return;
      default: throw new RiscvError(`unknown system call ${a7} (a7). Common ones: 1 print int, 4 print string, 5 read int, 8 read string, 10 exit, 11 print char, 93 exit with code`, ins);
    }
  }
  /** Give the answer to an input request (a line of text, or null at the end of input). */
  answer(kind, line, ins) {
    const R = this.R;
    const s = String(line ?? "").replace(/\r?\n$/, "");
    if (kind === 5) { const t = s.trim(); if (!/^[+-]?\d+$/.test(t) && !/^[+-]?0x[0-9a-f]+$/i.test(t)) throw new RiscvError(`invalid integer input "${t}" (ecall 5)`, ins); R[10] = Number(t) | 0; }
    else if (kind === 6 || kind === 7) { const v = Number(s.trim()); if (s.trim() === "" || Number.isNaN(v)) throw new RiscvError(`invalid ${kind === 6 ? "float" : "double"} input "${s.trim()}" (ecall ${kind})`, ins); this.F[10] = kind === 6 ? Math.fround(v) : v; }
    else if (kind === 12) R[10] = (s + "\n").charCodeAt(0);
    else if (kind === 8) {
      const buf = R[10], max = R[11];
      if (max < 1) return;
      const bytes = new TextEncoder().encode(s + "\n").slice(0, max - 1);
      bytes.forEach((b, i) => this.sb(buf + i, b, ins));
      this.sb(buf + bytes.length, 0, ins);
    }
  }
  registers() {
    const out = [], R = this.R;
    for (let i = 1; i < 32; i++) {
      const changed = i === 2 ? R[2] !== SP_INIT : i === 3 ? R[3] !== GP_INIT : i === 1 ? R[1] !== EXIT_ADDR : R[i] !== 0;
      if (changed) out.push(`${REG_NAMES[i]} = ${R[i]}${Math.abs(R[i]) > 9 ? ` (0x${(R[i] >>> 0).toString(16)})` : ""}`);
    }
    for (let i = 0; i < 32; i++) if (this.F[i] !== 0 || Object.is(this.F[i], -0)) out.push(`${FREG_NAMES[i]} = ${javaFloat(this.F[i], Math.fround(this.F[i]) === this.F[i])}`);
    return out;
  }
}

const where = (ins) => (ins?.l ? `${ins.l.file}:${ins.l.line}` : "");

/** Assemble and run a program with the runner's io ({ out, err, input }). Returns an exit code. */
export async function runRiscv({ files, entry, io }) {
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
      const line = await io.input("");
      m.answer(r.input, line, r.ins);
    }
    m.flush();
    if (m.dropped) io.out(`${printed ? "\n" : ""}-- program is finished running (dropped off bottom) --\n`);
    if (!printed) {
      const regs = m.registers();
      if (regs.length) io.out(`${m.dropped ? "" : "The program printed nothing. "}Registers that changed:\n  ${regs.join("\n  ")}\n`);
    }
    return m.exitCode;
  } catch (e) {
    m.flush();
    if (!(e instanceof RiscvError)) throw e;
    const ins = e.ins || m.last;
    io.err(`${printed ? "\n" : ""}${where(ins)}: Runtime exception at 0x${(ins?.addr >>> 0).toString(16).padStart(8, "0")}: ${e.message}\n`);
    const regs = m.registers();
    if (regs.length) io.err(`Registers: ${regs.slice(0, 24).join(", ")}\n`);
    return 1;
  }
}
