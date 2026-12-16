// Editor support for the languages Monaco does not cover well on its own: syntax colors, comment
// toggling (Ctrl+/), bracket matching, keyword completion and snippets.
//
// A language either gets a small generated tokenizer (`mode`) or borrows the tokenizer of a close
// relative that ships with Monaco (`borrow`, e.g. Crystal uses Ruby's). Languages Monaco already
// colors (Perl, Dart, Scala, ...) only get completion and snippets here.

const S = (label, detail, body) => ({ label, detail, body });
const words = (s) => (s || "").split(/\s+/).filter(Boolean);

/* ------------------------------------------------------------------ */
/* Language definitions                                                */
/* ------------------------------------------------------------------ */
export const MODES = {
  logo: {
    mode: { line: ";" },
    keywords: "to end repeat if ifelse for while until make local output op stop",
    builtins: "forward fd back bk left lt right rt penup pu pendown pd home clearscreen cs setpos setxy setheading setpencolor setpc setpensize setbg hideturtle showturtle label arc circle filled print show type sum difference product quotient remainder sqrt sin cos random item first butfirst last butlast count list fput lput word sentence foreach map filter repcount",
    snippets: [
      S("to", "procedure", "to ${1:name} ${2::size}\n  ${0}\nend"),
      S("repeat", "repeat", "repeat ${1:4} [${0}]"),
      S("square", "draw a square", "repeat 4 [fd ${1:100} rt 90]"),
      S("ifelse", "ifelse", "ifelse ${1::x > 0} [${2}] [${0}]"),
      S("for", "for", "for [${1:i} 1 ${2:10}] [${0}]"),
    ],
  },
  scheme: {
    mode: { line: ";", block: ["#|", "|#"], lisp: true },
    keywords: "define lambda let let* letrec letrec* if cond case else and or not when unless do begin set! quote quasiquote unquote delay force guard raise define-record-type define-syntax syntax-rules let-values receive cons-stream assert",
    builtins: "display newline write car cdr cons list append reverse length map for-each filter reduce fold-left fold-right apply assoc assq member memq list-ref list-tail iota sort vector make-vector vector-ref vector-set! vector-length string-append substring string-length string-upcase string->number number->string string->list list->string string->symbol symbol->string make-equal-hash-table hash-table-set! hash-table-ref/default hash-table-keys hash-table-count call/cc values call-with-values error read-line exit abs min max quotient remainder modulo expt sqrt floor round number? string? symbol? pair? null? list? zero? even? odd? eq? equal?",
    snippets: [
      S("define", "define a function", "(define (${1:name} ${2:args})\n  ${0})"),
      S("let", "let", "(let ((${1:x} ${2:0}))\n  ${0})"),
      S("loop", "named let loop", "(let loop ((${1:i} 0))\n  (when (< ${1:i} ${2:10})\n    ${0}\n    (loop (+ ${1:i} 1))))"),
      S("cond", "cond", "(cond ((${1:test}) ${2})\n      (else ${0}))"),
      S("record", "define-record-type", "(define-record-type ${1:point}\n  (make-${1:point} ${2:x} ${3:y})\n  ${1:point}?\n  (${2:x} ${1:point}-${2:x})\n  (${3:y} ${1:point}-${3:y}))"),
      S("macro", "syntax-rules macro", "(define-syntax ${1:name}\n  (syntax-rules ()\n    ((_ ${2:args} ...) ${0})))"),
    ],
  },
  awk: {
    mode: { line: "#", strings: ['"'] },
    keywords: "BEGIN END function if else while for do break continue next nextfile exit return delete in getline print printf",
    builtins: "length substr index split sub gsub gensub match sprintf sin cos atan2 exp log sqrt int rand srand tolower toupper close fflush systime strftime asort asorti NR NF FNR FS OFS ORS RS FILENAME SUBSEP RSTART RLENGTH ENVIRON ARGC ARGV CONVFMT OFMT",
    snippets: [
      S("BEGIN", "BEGIN block", "BEGIN {\n\t${0}\n}"),
      S("END", "END block", "END {\n\t${0}\n}"),
      S("for", "for loop", "for (${1:i} = 1; ${1:i} <= ${2:NF}; ${1:i}++) {\n\t${0}\n}"),
      S("forin", "for (key in array)", "for (${1:k} in ${2:arr}) {\n\t${0}\n}"),
      S("function", "function", "function ${1:name}(${2:args}) {\n\t${0}\n}"),
      S("printf", "printf", 'printf "${1:%s\\n}", ${0}'),
      S("input", "input files", "# input: ${0:data.txt}"),
    ],
  },
  fsm: {
    name: "Automaton",
    mode: { line: "//", hashLine: true, directives: /\s*(start|initial|accept|accepting|final|blank|type|test|alphabet)\b:?/, ident: /[A-Za-z_][\w']*/ },
    keywords: "start accept accepting final blank type test alphabet initial dfa nfa turing",
    builtins: "eps epsilon ε L R S _ accept reject",
    snippets: [
      S("dfa", "a DFA", "start: ${1:q0}\naccept: ${2:q1}\n\n${1:q0} ${3:0} -> ${2:q1}\n${0}"),
      S("turing", "a Turing machine", "start: ${1:q0}\naccept: ${2:done}\n\n${1:q0} ${3:1} -> ${1:q0} ${3:1} R\n${1:q0} _ -> ${2:done} _ S\n${0}"),
      S("rule", "a rule", "${1:q0} ${2:0} -> ${3:q1}"),
      S("tmrule", "a Turing machine rule", "${1:q0} ${2:0} -> ${3:q1} ${4:1} ${5:R}"),
      S("test", "a test", "test: ${1:0110} ${2:accept}"),
    ],
  },
  riscv: {
    name: "RISC-V Assembly",
    mode: { line: "#", labels: true, directives: /\s*\.\w+/, ident: /[A-Za-z_][\w.]*/, chars: true },
    keywords: "add sub sll slt sltu xor srl sra or and addi slti sltiu xori ori andi slli srli srai lb lh lw lbu lhu sb sh sw beq bne blt bge bltu bgeu bgt ble bgtu bleu beqz bnez blez bgez bltz bgtz jal jalr j jr call tail ret lui auipc li la mv not neg seqz snez sltz sgtz nop ecall ebreak fence mul mulh mulhsu mulhu div divu rem remu flw fsw fld fsd fadd.s fsub.s fmul.s fdiv.s fsqrt.s fmin.s fmax.s fmadd.s fmsub.s fsgnj.s fsgnjn.s fsgnjx.s feq.s flt.s fle.s fclass.s fcvt.w.s fcvt.wu.s fcvt.s.w fcvt.s.wu fmv.x.w fmv.w.x fmv.s fabs.s fneg.s fadd.d fsub.d fmul.d fdiv.d fsqrt.d fmin.d fmax.d feq.d flt.d fle.d fcvt.w.d fcvt.d.w fcvt.s.d fcvt.d.s fmv.d fabs.d fneg.d rdcycle rdtime rdinstret",
    builtins: "zero ra sp gp tp t0 t1 t2 t3 t4 t5 t6 s0 s1 s2 s3 s4 s5 s6 s7 s8 s9 s10 s11 a0 a1 a2 a3 a4 a5 a6 a7 fp ft0 ft1 ft2 ft3 ft4 ft5 ft6 ft7 ft8 ft9 ft10 ft11 fs0 fs1 fs2 fs3 fs4 fs5 fs6 fs7 fs8 fs9 fs10 fs11 fa0 fa1 fa2 fa3 fa4 fa5 fa6 fa7 rtz rne rdn rup rmm",
    snippets: [
      S("program", "a whole program", "        .data\nmsg:    .string \"${1:Hello}\\n\"\n\n        .text\nmain:   li   a7, 4\n        la   a0, msg\n        ecall\n        ${0}\n        li   a7, 10\n        ecall"),
      S("printint", "print an integer", "li   a7, 1\nmv   a0, ${1:t0}\necall"),
      S("printstr", "print a string", "li   a7, 4\nla   a0, ${1:msg}\necall"),
      S("readint", "read an integer into a0", "li   a7, 5\necall\nmv   ${1:t0}, a0"),
      S("exit", "end the program", "li   a7, 10\necall"),
      S("loop", "counting loop", "li   ${1:t0}, 0\n${2:loop}:\n        bge  ${1:t0}, ${3:t1}, ${4:end}\n        ${0}\n        addi ${1:t0}, ${1:t0}, 1\n        j    ${2:loop}\n${4:end}:"),
      S("func", "function with a stack frame", "${1:func}:\n        addi sp, sp, -16\n        sw   ra, 12(sp)\n        sw   s0, 8(sp)\n        ${0}\n        lw   s0, 8(sp)\n        lw   ra, 12(sp)\n        addi sp, sp, 16\n        ret"),
      S("macro", "a macro", ".macro ${1:print_int} (%${2:x})\n        li   a7, 1\n        mv   a0, %${2:x}\n        ecall\n.end_macro"),
    ],
  },
  mips: {
    name: "MIPS Assembly",
    keywords: "add addu addi addiu sub subu subi and andi or ori xor xori nor slt sltu slti sltiu sll srl sra sllv srlv srav mult multu div divu mfhi mflo mthi mtlo mul rem lui lw lh lhu lb lbu sw sh sb beq bne blez bgtz bltz bgez j jal jr jalr syscall nop break li la move not neg abs b beqz bnez blt bgt ble bge bltu bgtu seq sne sge sgt sle rol ror l.s s.s l.d s.d add.s sub.s mul.s div.s add.d sub.d mul.d div.d mov.s mov.d cvt.s.w cvt.w.s cvt.d.w c.eq.s c.lt.s c.le.s bc1t bc1f mtc1 mfc1 li.s li.d .data .text .globl .word .half .byte .float .double .ascii .asciiz .space .align .eqv .macro .end_macro .include",
    builtins: "$zero $at $v0 $v1 $a0 $a1 $a2 $a3 $t0 $t1 $t2 $t3 $t4 $t5 $t6 $t7 $t8 $t9 $s0 $s1 $s2 $s3 $s4 $s5 $s6 $s7 $k0 $k1 $gp $sp $fp $ra $f0 $f2 $f4 $f12",
    snippets: [
      S("program", "a whole program", "        .data\nmsg:    .asciiz \"${1:Hello}\\n\"\n\n        .text\n        .globl main\nmain:   li   \\$v0, 4\n        la   \\$a0, msg\n        syscall\n        ${0}\n        li   \\$v0, 10\n        syscall"),
      S("printint", "print an integer", "li   \\$v0, 1\nmove \\$a0, ${1:\\$t0}\nsyscall"),
      S("printstr", "print a string", "li   \\$v0, 4\nla   \\$a0, ${1:msg}\nsyscall"),
      S("readint", "read an integer into $v0", "li   \\$v0, 5\nsyscall\nmove ${1:\\$t0}, \\$v0"),
      S("exit", "end the program", "li   \\$v0, 10\nsyscall"),
      S("loop", "counting loop", "li   ${1:\\$t0}, 0\n${2:loop}:\n        bge  ${1:\\$t0}, ${3:10}, ${4:end}\n        ${0}\n        addi ${1:\\$t0}, ${1:\\$t0}, 1\n        j    ${2:loop}\n${4:end}:"),
      S("func", "function with a stack frame", "${1:func}:\n        addi \\$sp, \\$sp, -8\n        sw   \\$ra, 4(\\$sp)\n        sw   \\$s0, 0(\\$sp)\n        ${0}\n        lw   \\$s0, 0(\\$sp)\n        lw   \\$ra, 4(\\$sp)\n        addi \\$sp, \\$sp, 8\n        jr   \\$ra"),
      S("macro", "a macro", ".macro ${1:print_int} (%${2:x})\n        li   \\$v0, 1\n        move \\$a0, %${2:x}\n        syscall\n.end_macro"),
    ],
  },
  dot: {
    name: "Graphviz DOT",
    keywords: "strict graph digraph subgraph node edge",
    builtins: "label shape color fillcolor fontcolor fontname fontsize style rankdir rank splines nodesep ranksep dir arrowhead arrowtail penwidth width height bgcolor compound lhead ltail xlabel constraint weight layout overlap box ellipse circle record plaintext none diamond doublecircle point filled rounded dashed dotted bold invis LR TB same",
    snippets: [
      S("digraph", "directed graph", "digraph ${1:G} {\n    ${0:a -> b;}\n}"),
      S("graph", "undirected graph", "graph ${1:G} {\n    ${0:a -- b;}\n}"),
      S("cluster", "a box around nodes", "subgraph cluster_${1:name} {\n    label=\"${2:Group}\";\n    ${0}\n}"),
      S("node", "default node style", "node [shape=${1:box}, style=\"${2:rounded,filled}\", fillcolor=\"${3:#eef3fb}\"];"),
      S("rank", "nodes on the same row", "{ rank=same; ${0:a; b;} }"),
      S("record", "record node with fields", "${1:n} [shape=record, label=\"{${2:name}|${3:field one\\\\lfield two\\\\l}}\"];"),
      S("lr", "left to right layout", "rankdir=LR;"),
      S("engine", "pick a layout engine", "// engine: ${0:neato}"),
    ],
  },
  glsl: {
    name: "GLSL",
    keywords: "if else for while do break continue return discard struct const uniform in out inout precision highp mediump lowp void bool int float vec2 vec3 vec4 ivec2 ivec3 ivec4 mat2 mat3 mat4 sampler2D",
    builtins: "sin cos tan asin acos atan pow exp log sqrt abs sign floor ceil fract mod min max clamp mix step smoothstep length distance dot cross normalize reflect refract texture texture2D dFdx dFdy fwidth gl_FragCoord gl_FragColor iTime iTimeDelta iFrame iResolution iMouse iDate iChannel0 iChannel1 iChannel2 iChannel3 u_time u_resolution u_mouse",
    snippets: [
      S("mainImage", "Shadertoy entry point", "void mainImage(out vec4 fragColor, in vec2 fragCoord) {\n    vec2 uv = fragCoord / iResolution.xy;\n    ${0:vec3 col = vec3(uv, 0.5 + 0.5 * sin(iTime));}\n    fragColor = vec4(col, 1.0);\n}"),
      S("uv", "centered coordinates", "vec2 uv = (2.0 * fragCoord - iResolution.xy) / iResolution.y;"),
      S("sdcircle", "circle distance", "float sdCircle(vec2 p, float r) {\n    return length(p) - r;\n}"),
      S("sdbox", "box distance", "float sdBox(vec2 p, vec2 b) {\n    vec2 d = abs(p) - b;\n    return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);\n}"),
      S("rot", "2D rotation matrix", "mat2 rot(float a) {\n    float c = cos(a), s = sin(a);\n    return mat2(c, -s, s, c);\n}"),
      S("hash", "pseudo-random number", "float hash(vec2 p) {\n    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);\n}"),
      S("palette", "cosine color palette", "vec3 palette(float t) {\n    return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));\n}"),
      S("for", "for loop", "for (int ${1:i} = 0; ${1:i} < ${2:4}; ${1:i}++) {\n    ${0}\n}"),
    ],
  },
  wat: {
    name: "WebAssembly Text",
    keywords: "module func param result local global memory data import export type table elem start mut if then else block loop br br_if br_table return call call_indirect drop select unreachable nop",
    builtins: "i32 i64 f32 f64 local.get local.set local.tee global.get global.set i32.const i64.const f32.const f64.const i32.add i32.sub i32.mul i32.div_s i32.div_u i32.rem_s i32.rem_u i32.and i32.or i32.xor i32.shl i32.shr_s i32.shr_u i32.eq i32.eqz i32.ne i32.lt_s i32.lt_u i32.gt_s i32.gt_u i32.le_s i32.ge_s i32.load i32.store i32.load8_u i32.store8 i64.add i64.sub i64.mul i64.div_s i64.rem_s i64.eq i64.eqz i64.lt_s i64.gt_s i64.le_s i64.extend_i32_s i64.load i64.store f64.add f64.sub f64.mul f64.div f64.sqrt f64.floor f64.ceil f64.abs f64.neg f64.min f64.max f64.lt f64.gt f64.eq f64.convert_i32_s f64.load f64.store i32.trunc_f64_s memory.size memory.grow memory.copy memory.fill",
    snippets: [
      S("module", "module with main", "(module\n  (import \"env\" \"print_i32\" (func \\$print_i32 (param i32)))\n  (func (export \"main\")\n    ${0}\n  )\n)"),
      S("func", "function", "(func \\$${1:name} (param \\$${2:x} i32) (result i32)\n  ${0:(local.get \\$${2:x})}\n)"),
      S("loop", "counting loop", "(local.set \\$${1:i} (i32.const 0))\n(block \\$done\n  (loop \\$next\n    (br_if \\$done (i32.ge_s (local.get \\$${1:i}) (i32.const ${2:10})))\n    ${0}\n    (local.set \\$${1:i} (i32.add (local.get \\$${1:i}) (i32.const 1)))\n    (br \\$next)))"),
      S("if", "if / else", "(if (${1:i32.eqz (local.get \\$x)})\n  (then ${2})\n  (else ${0}))"),
      S("print", "print a string from memory", "(call \\$print (i32.const ${1:0}) (i32.const ${2:5}))"),
      S("data", "a string in memory", "(data (i32.const ${1:0}) \"${0:Hello}\")"),
    ],
  },
  ink: {
    name: "Ink",
    keywords: "VAR CONST INCLUDE EXTERNAL LIST function return temp not and or true false DONE END",
    builtins: "RANDOM SEED_RANDOM CHOICE_COUNT TURNS TURNS_SINCE LIST_COUNT LIST_MIN LIST_MAX LIST_ALL LIST_RANDOM INT FLOOR FLOAT POW",
    snippets: [
      S("knot", "knot", "=== ${1:name} ===\n${0}"),
      S("stitch", "stitch", "= ${1:name}\n${0}"),
      S("choice", "choice with a divert", "* [${1:Choice}] -> ${0:knot}"),
      S("sticky", "sticky choice (+)", "+ [${1:Choice}] -> ${0:knot}"),
      S("var", "global variable", "VAR ${1:name} = ${0:0}"),
      S("if", "conditional text", "{${1:condition}: ${2:text}|${0:otherwise}}"),
      S("cond", "multi-line condition", "{\n- ${1:condition}:\n\t${2}\n- else:\n\t${0}\n}"),
      S("function", "function", "=== function ${1:name}(${2:x}) ===\n~ return ${0:x}"),
    ],
  },
  asm6502: {
    name: "6502 Assembly",
    mode: { line: ";", strings: ['"'], labels: true, chars: true, ignoreCase: true, hexDollar: true, ident: /[A-Za-z_.@][\w.@]*/ },
    keywords: "ora and eor adc sta lda cmp sbc asl rol lsr ror bit bpl bmi bvc bvs bcc bcs bne beq brk jsr rti rts jmp cpx cpy dec inc ldx ldy stx sty clc sec cli sei clv cld sed dex dey inx iny nop pha php pla plp tax tay tsx txa txs tya",
    builtins: "define .org org .byte .db dcb db .word .dw dw .text .ascii .asciiz .str .fill .ds .res .align .equ equ .end a x y",
    snippets: [
      S("loop", "count down with X", "ldx #${1:10}\n${2:loop}:\n\t${0}\n\tdex\n\tbne ${2:loop}"),
      S("sub", "subroutine", "${1:name}:\n\t${0}\n\trts"),
      S("print", "print a string", "\tldx #0\n${1:print}:\tlda ${2:msg},x\n\tbeq ${3:printed}\n\tsta \\$F001\n\tinx\n\tbne ${1:print}\n${3:printed}:\n${0}"),
      S("pixel", "plot a pixel", "\tlda #${1:1}\n\tsta \\$${2:0200}${0}"),
      S("define", "define a name", "define ${1:name} \\$${0:10}"),
    ],
  },
  jq: {
    name: "jq",
    mode: { line: "#", strings: ['"'], at: true, dollar: true },
    keywords: "def if then elif else end as reduce foreach try catch label import include and or not null true false empty error break",
    builtins: "map select length keys keys_unsorted values has in inside contains to_entries from_entries with_entries add any all flatten range floor ceil round sqrt pow log tostring tonumber tojson fromjson type sort sort_by group_by unique unique_by min max min_by max_by reverse paths leaf_paths path getpath setpath delpaths del to_entries test match capture scan split splits join sub gsub ascii_downcase ascii_upcase ltrimstr rtrimstr startswith endswith explode implode recurse env input inputs debug limit first last nth until while repeat isempty walk transpose indices index rindex splits tostream fromstream truncate_stream now mktime gmtime strftime strptime todate fromdate dateadd datesub date combinations ascii abs trim ltrim rtrim pick have_literal_numbers getpath tojson numbers strings booleans nulls arrays objects iterables scalars halt halt_error input_line_number $ENV $__loc__ @base64 @base64d @csv @tsv @json @text @html @uri @sh",
    snippets: [
      S("def", "function", "def ${1:name}: ${0:.};"),
      S("reduce", "reduce", "reduce ${1:.[]} as \\$${2:x} (${3:0}; ${0:. + \\$x})"),
      S("foreach", "foreach", "foreach ${1:.[]} as \\$${2:x} (${3:0}; ${0:. + \\$x})"),
      S("if", "if / then / else", "if ${1:.} then ${2:.} else ${0:.} end"),
      S("try", "try / catch", "try ${1:.} catch ${0:.}"),
      S("select", "select", "select(${0:.})"),
      S("map", "map", "map(${0:.})"),
      S("input", "input files", "# input: ${0:data.json}"),
      S("options", "output options", "# options: ${0:-r}"),
    ],
  },
  bc: {
    mode: { line: "#", block: ["/*", "*/"], strings: ['"'] },
    keywords: "if else while for break continue return define auto quit halt print",
    builtins: "scale ibase obase last length sqrt s c a l e abs",
    snippets: [
      S("define", "function", "define ${1:name}(${2:n}) {\n\tauto ${3:i}\n\t${0}\n\treturn (${2:n})\n}"),
      S("for", "for loop", "for (${1:i} = 0; ${1:i} < ${2:10}; ${1:i}++) {\n\t${0}\n}"),
      S("scale", "digits after the point", "scale = ${0:20}"),
    ],
  },
  carbon: {
    mode: { line: "//", strings: ['"'], chars: true },
    keywords: "package library import api impl fn var let returned return if else while for in break continue match case default class base abstract virtual extend interface constraint choice adapt alias namespace where as and or not is self Self true false private protected friend template type auto",
    types: "i8 i16 i32 i64 i128 u8 u16 u32 u64 u128 f16 f32 f64 bool String Core",
    builtins: "Print PrintChar ReadChar Range",
    snippets: [
      S("fn", "function", "fn ${1:Name}(${2:x: i32}) -> ${3:i32} {\n\t${0}\n}"),
      S("Run", "entry point", "fn Run() {\n\t${0}\n}"),
      S("var", "variable", "var ${1:x}: ${2:i32} = ${0:0};"),
      S("while", "while", "while (${1:condition}) {\n\t${0}\n}"),
      S("class", "class", "class ${1:Name} {\n\t${0}\n}"),
    ],
  },
  hylo: {
    mode: { line: "//", block: ["/*", "*/"], nest: true, strings: ['"'] },
    keywords: "public fun let var inout sink set yield return if else while for in do break continue type trait conformance extension import subscript property init deinit static where any some true false nil match case",
    types: "Int Int8 Int16 Int32 Int64 UInt Double Float Bool String Void Never Array",
    builtins: "print precondition",
    snippets: [
      S("main", "main", "public fun main() {\n\t${0}\n}"),
      S("fun", "function", "fun ${1:name}(_ ${2:x}: ${3:Int}) -> ${4:Int} {\n\t${0}\n}"),
      S("while", "while", "while ${1:condition} {\n\t${0}\n}"),
    ],
  },
  hook: {
    mode: { line: "//", strings: ['"', "'"] },
    keywords: "fn let var mut if else while do for in loop break continue return match struct import from as true false nil and or not",
    builtins: "println print readln len type to_string to_int cap is_empty",
    snippets: [
      S("fn", "function", "fn ${1:name}(${2:x}) {\n\t${0}\n}"),
      S("for", "for loop", "for (var ${1:i} = 0; ${1:i} < ${2:10}; ${1:i}++) {\n\t${0}\n}"),
      S("println", "println", "println(${0});"),
    ],
  },
  llvm: {
    mode: { line: ";", strings: ['"'], hash: true },
    keywords: "define declare global constant private internal external linkonce weak common appending dllimport dllexport hidden protected default unnamed_addr local_unnamed_addr align section ret br switch indirectbr invoke resume unreachable add fadd sub fsub mul fmul udiv sdiv fdiv urem srem frem shl lshr ashr and or xor extractelement insertelement shufflevector extractvalue insertvalue alloca load store fence cmpxchg atomicrmw getelementptr inbounds trunc zext sext fptrunc fpext fptoui fptosi uitofp sitofp ptrtoint inttoptr bitcast addrspacecast icmp fcmp phi select call tail musttail eq ne ugt uge ult ule sgt sge slt sle oeq ogt oge olt ole one ord ueq une uno to label nsw nuw exact nounwind noinline readonly attributes target datalayout triple type zeroinitializer undef poison null true false",
    types: "i1 i8 i16 i32 i64 i128 half float double fp128 void ptr x86_fp80 opaque metadata",
    builtins: "printf puts putchar scanf getchar malloc free",
    snippets: [
      S("define", "function", "define ${1:i32} @${2:name}(${3:i32 %x}) {\nentry:\n\t${0}\n\tret ${1:i32} 0\n}"),
      S("printf", "call printf", 'call i32 (ptr, ...) @printf(ptr @${1:fmt}, ${0:i32 %x})'),
    ],
  },
  cmake: {
    mode: { line: "#", strings: ['"'], ignoreCase: true },
    keywords: "if elseif else endif foreach endforeach while endwhile function endfunction macro endmacro return break continue block endblock set unset option list string math message include project add_executable add_library target_link_libraries target_include_directories find_package cmake_minimum_required file get_filename_component RANGE IN LISTS ITEMS AND OR NOT EQUAL LESS GREATER STREQUAL MATCHES DEFINED EXISTS STATUS WARNING FATAL_ERROR EXPR APPEND LENGTH GET TOUPPER TOLOWER REPLACE",
    snippets: [
      S("foreach", "foreach", "foreach(${1:item} ${2:IN ITEMS a b c})\n\t${0}\nendforeach()"),
      S("if", "if", "if(${1:condition})\n\t${0}\nendif()"),
      S("function", "function", "function(${1:name} ${2:arg})\n\t${0}\nendfunction()"),
      S("message", "message", 'message("${0}")'),
    ],
  },
  makefile: {
    mode: { line: "#", strings: ['"', "'"] },
    keywords: "ifeq ifneq ifdef ifndef else endif include define endef export override .PHONY",
    builtins: "wildcard patsubst subst filter filter-out foreach shell notdir dir basename addprefix addsuffix sort word words",
    snippets: [S("target", "rule", "${1:target}: ${2:deps}\n\t${0}")],
  },
  forth: {
    mode: { line: "\\" },
    keywords: ": ; if else then do ?do loop +loop begin until while repeat again case of endof endcase leave exit recurse variable constant value to create allot does>",
    builtins: "dup drop swap over rot nip tuck 2dup 2drop 2swap pick roll depth . .s .r cr emit type space spaces + - * / mod /mod negate abs min max and or xor invert = <> < > <= >= 0= 0< 0> @ ! +! , here cells i j k ask execute char [char] bye",
    snippets: [
      S("def", "colon definition", ": ${1:name} ( ${2:n -- n} )\n  ${0} ;"),
      S("do", "counted loop", "${1:10} 0 do\n  i .\nloop"),
      S("if", "if / else", "${1:flag} if\n  ${2}\nelse\n  ${0}\nthen"),
      S("begin", "begin / until", "begin\n  ${1}\n  ${2:flag}\nuntil"),
      S("var", "variable", "variable ${1:name}\n${2:0} ${1:name} !"),
    ],
  },
  powershell: {
    keywords: "if elseif else switch while do until for foreach in function filter param begin process end return break continue throw try catch finally exit trap",
    builtins: "Write-Host Write-Output Write-Error Write-Warning Read-Host ForEach-Object Where-Object Select-Object Sort-Object Group-Object Measure-Object Format-Table Format-List Out-String Out-Null Get-Date Get-Random Get-Content Set-Content Add-Content Test-Path Get-ChildItem Remove-Item New-Item Copy-Item Move-Item ConvertTo-Json ConvertFrom-Json Start-Sleep Join-Path Split-Path Get-Variable Set-Variable Invoke-Expression",
    snippets: [
      S("foreach", "foreach loop", "foreach ($${1:item} in $${2:items}) {\n\t${0}\n}"),
      S("function", "function with params", "function ${1:Get-Thing} {\n\tparam(\n\t\t[string]$${2:Name}\n\t)\n\t${0}\n}"),
      S("if", "if / else", "if (${1:$x -gt 0}) {\n\t${2}\n} else {\n\t${0}\n}"),
      S("trycatch", "try / catch / finally", "try {\n\t${1}\n} catch {\n\tWrite-Host \"Error: $_\"\n} finally {\n\t${0}\n}"),
      S("pipe", "filter and transform", "$${1:items} | Where-Object { $_ ${2:-gt} ${3:0} } | ForEach-Object { ${0:$_} }"),
      S("obj", "custom object", "[PSCustomObject]@{\n\t${1:Name} = ${2:'value'}\n}"),
      S("switch", "switch", "switch ($${1:value}) {\n\t${2:'a'} { ${3} }\n\tdefault { ${0} }\n}"),
    ],
  },
  bat: {
    keywords: "echo set if else for in do goto call exit shift setlocal endlocal pause rem not exist defined errorlevel equ neq lss leq gtr geq enabledelayedexpansion choice timeout title color cls type copy del move ren dir cd md rd start find findstr sort more",
    builtins: "errorlevel random cd date time cmdcmdline",
    snippets: [
      S("echoff", "silence the script", "@echo off"),
      S("if", "if / else", "if ${1:\"%var%\"==\"value\"} (\n\t${2:echo yes}\n) else (\n\t${0:echo no}\n)"),
      S("for", "for each item", "for %%${1:i} in (${2:a b c}) do (\n\t${0:echo %%${1:i}}\n)"),
      S("forl", "for a range of numbers", "for /l %%${1:i} in (${2:1},${3:1},${4:10}) do (\n\t${0:echo %%${1:i}}\n)"),
      S("forf", "for each line of a file", "for /f \"tokens=1,2 delims=,\" %%${1:a} in (${2:file.csv}) do (\n\t${0:echo %%${1:a}}\n)"),
      S("sub", "subroutine", "call :${1:name} ${2:arg}\ngoto :eof\n\n:${1:name}\n\t${0:echo %~1}\n\texit /b 0"),
      S("setp", "ask the user", "set /p ${1:answer}=${2:Question? }"),
      S("loop", "loop with a counter", "set /a ${1:n}=0\n:${2:loop}\nset /a ${1:n}+=1\n${0:echo %${1:n}%}\nif %${1:n}% LSS ${3:10} goto ${2:loop}"),
    ],
  },
  haskell: {
    mode: { line: "--", block: ["{-", "-}"], upperIsType: true, chars: true },
    keywords: "case class data default deriving do else foreign if import in infix infixl infixr instance let module newtype of then type where qualified as hiding forall",
    types: "Int Integer Float Double Bool Char String IO Maybe Either Just Nothing Left Right True False",
    builtins: "putStrLn putStr print show read getLine getContents interact map filter foldr foldl sum product length head tail take drop zip reverse concat concatMap return mapM_ forM_ lines words unwords unlines elem maximum minimum fst snd replicate",
    snippets: [
      S("main", "main :: IO ()", "main :: IO ()\nmain = do\n\t${0}"),
      S("fn", "function with type", "${1:name} :: ${2:Int} -> ${3:Int}\n${1:name} ${4:x} = ${0:x}"),
      S("if", "if / then / else", "if ${1:condition}\n\tthen ${2}\n\telse ${0}"),
      S("case", "case expression", "case ${1:value} of\n\t${2:pattern} -> ${3}\n\t_ -> ${0}"),
      S("data", "data type", "data ${1:Name} = ${2:Con} ${3:Int}\n\tderiving (Show, Eq)"),
      S("where", "where clause", "where\n\t${1:name} = ${0}"),
      S("let", "let in do", "let ${1:name} = ${0}"),
      S("comp", "list comprehension", "[${1:x} | ${2:x} <- ${3:xs}${4:, ${5:condition}}]"),
    ],
  },
  fortran: {
    mode: { line: "!", ignoreCase: true, strings: ['"', "'"] },
    keywords: "program end module use implicit none integer real double precision complex logical character parameter dimension allocatable intent in out inout function subroutine call return if then else elseif endif do enddo while select case default exit cycle contains print write read open close format type interface stop allocate deallocate result recursive pure elemental only public private save data",
    builtins: "size sum product abs sqrt sin cos tan exp log mod max min len trim adjustl adjustr int nint real dble huge tiny maxval minval allocated present",
    snippets: [
      S("program", "program", "program ${1:main}\n\timplicit none\n\t${0}\nend program ${1:main}"),
      S("do", "do loop", "do ${1:i} = ${2:1}, ${3:n}\n\t${0}\nend do"),
      S("dowhile", "do while", "do while (${1:condition})\n\t${0}\nend do"),
      S("if", "if / then", "if (${1:condition}) then\n\t${0}\nend if"),
      S("ifelse", "if / else", "if (${1:condition}) then\n\t${2}\nelse\n\t${0}\nend if"),
      S("function", "function", "function ${1:name}(${2:x}) result(${3:r})\n\t${4:real}, intent(in) :: ${2:x}\n\t${4:real} :: ${3:r}\n\t${0}\nend function ${1:name}"),
      S("subroutine", "subroutine", "subroutine ${1:name}(${2:x})\n\t${0}\nend subroutine ${1:name}"),
      S("print", "print *", "print *, ${0}"),
    ],
  },
  groovy: {
    borrow: "java",
    keywords: "def class interface enum trait extends implements import package return if else for while switch case default break continue try catch finally throw new in as instanceof true false null static final private public protected void",
    builtins: "println print each eachWithIndex collect findAll find inject sum size times upto",
    snippets: [
      S("println", "println", "println ${0}"),
      S("def", "method", "def ${1:name}(${2:args}) {\n\t${0}\n}"),
      S("class", "class", "class ${1:Name} {\n\t${0}\n}"),
      S("each", "each closure", "${1:list}.each { ${2:it} ->\n\t${0}\n}"),
      S("for", "for in", "for (${1:item} in ${2:items}) {\n\t${0}\n}"),
      S("if", "if", "if (${1:condition}) {\n\t${0}\n}"),
    ],
  },
  ocaml: {
    mode: { block: ["(*", "*)"], nest: true, upperIsType: true },
    keywords: "let rec in and match with function fun if then else begin end type of module struct sig open include val mutable when as try raise exception external for to downto do done while assert lazy object method new class inherit",
    types: "int float string bool char unit list array option ref",
    builtins: "print_endline print_string print_int print_float print_newline printf read_line string_of_int int_of_string string_of_float float_of_int List Array String Printf",
    snippets: [
      S("let", "let binding", "let ${1:name} = ${0}"),
      S("fn", "function", "let ${1:name} ${2:x} =\n\t${0}"),
      S("rec", "recursive function", "let rec ${1:name} ${2:x} =\n\t${0}"),
      S("main", "let () =", "let () =\n\t${0}"),
      S("match", "match", "match ${1:value} with\n| ${2:pattern} -> ${3}\n| _ -> ${0}"),
      S("if", "if / then / else", "if ${1:condition} then ${2} else ${0}"),
      S("for", "for loop", "for ${1:i} = ${2:0} to ${3:n} do\n\t${0}\ndone"),
      S("printf", "Printf.printf", 'Printf.printf "${1:%d}\\n" ${0}'),
    ],
  },
  dlang: {
    mode: { line: "//", block: ["/*", "*/"], strings: ['"', "`"], chars: true },
    keywords: "abstract alias align asm assert auto break case cast catch class const continue debug default delegate deprecated do else enum export extern false final finally for foreach foreach_reverse function goto if immutable import in inout interface invariant is lazy mixin module new nothrow null out override package pragma private protected public pure ref return scope shared static struct super switch synchronized template this throw true try typeid typeof union unittest version while with",
    types: "bool byte ubyte short ushort int uint long ulong float double real char wchar dchar string void size_t",
    builtins: "writeln writefln write readln to format std stdio",
    snippets: [
      S("main", "main", "void main() {\n\t${0}\n}"),
      S("writeln", "writeln", "writeln(${0});"),
      S("foreach", "foreach", "foreach (${1:item}; ${2:items}) {\n\t${0}\n}"),
      S("for", "for loop", "for (int ${1:i} = 0; ${1:i} < ${2:n}; ${1:i}++) {\n\t${0}\n}"),
      S("if", "if", "if (${1:condition}) {\n\t${0}\n}"),
      S("struct", "struct", "struct ${1:Name} {\n\t${0}\n}"),
      S("class", "class", "class ${1:Name} {\n\t${0}\n}"),
    ],
  },
  erlang: {
    mode: { line: "%", upperIsVariable: true, atomQuote: true, directives: /-[a-z_]+/ },
    keywords: "after and andalso band begin bnot bor bsl bsr bxor case catch cond div end fun if let not of or orelse receive rem try when xor",
    builtins: "io format fwrite lists map filter foldl foldr seq length hd tl spawn self element setelement ok error true false",
    snippets: [
      S("module", "module header", "-module(${1:main}).\n-export([${2:main/1}]).\n${0}"),
      S("fn", "function", "${1:name}(${2:Args}) ->\n\t${0:ok}."),
      S("case", "case", "case ${1:Expr} of\n\t${2:Pattern} ->\n\t\t${3:ok};\n\t_ ->\n\t\t${0:ok}\nend"),
      S("if", "if", "if\n\t${1:Guard} ->\n\t\t${2:ok};\n\ttrue ->\n\t\t${0:ok}\nend"),
      S("receive", "receive", "receive\n\t${1:Msg} ->\n\t\t${0:ok}\nend"),
      S("fwrite", "io:fwrite", 'io:fwrite("${1:~p~n}", [${0}]),'),
    ],
  },
  commonlisp: {
    mode: { line: ";", block: ["#|", "|#"], lisp: true },
    keywords: "defun defvar defparameter defconstant defmacro let let* lambda if when unless cond case loop do dolist dotimes progn setf setq return return-from format defstruct defclass defmethod defgeneric quote function and or not t nil labels flet multiple-value-bind handler-case",
    builtins: "car cdr cons list append length reverse mapcar reduce remove-if remove-if-not member assoc nth first rest print princ terpri read-line parse-integer write-line concatenate string= equal eq eql",
    snippets: [
      S("defun", "defun", "(defun ${1:name} (${2:args})\n\t${0})"),
      S("let", "let", "(let ((${1:x} ${2:0}))\n\t${0})"),
      S("if", "if", "(if ${1:condition}\n\t${2:then}\n\t${0:else})"),
      S("cond", "cond", "(cond ((${1:test}) ${2})\n\t(t ${0}))"),
      S("dolist", "dolist", "(dolist (${1:x} ${2:list})\n\t${0})"),
      S("dotimes", "dotimes", "(dotimes (${1:i} ${2:10})\n\t${0})"),
      S("format", "format t", '(format t "${1:~a~%}" ${0})'),
    ],
  },
  prolog: {
    mode: { line: "%", block: ["/*", "*/"], upperIsVariable: true, strings: ['"'], atomQuote: true },
    keywords: "is mod rem not halt initialization dynamic discontiguous module use_module",
    builtins: "write writeln print nl read format atom number var nonvar findall bagof setof assert asserta assertz retract length append member reverse nth0 nth1 msort sort between succ plus atom_codes atom_length atom_chars number_codes",
    snippets: [
      S("main", "main with initialization", ":- initialization(main).\n\nmain :-\n\t${0},\n\thalt."),
      S("rule", "rule", "${1:head}(${2:X}) :-\n\t${0}."),
      S("fact", "fact", "${1:name}(${0:value})."),
      S("write", "write and newline", "write(${0}), nl"),
      S("format", "format", "format(\"${1:~w~n}\", [${0}])"),
    ],
  },
  cobol: {
    mode: { line: "*>", ignoreCase: true, strings: ['"', "'"], ident: /[A-Za-z][\w-]*/, fixedComment: true },
    keywords: "IDENTIFICATION ENVIRONMENT DATA PROCEDURE DIVISION SECTION PROGRAM-ID WORKING-STORAGE LOCAL-STORAGE FILE-CONTROL CONFIGURATION DISPLAY ACCEPT MOVE TO ADD SUBTRACT MULTIPLY DIVIDE COMPUTE GIVING IF ELSE END-IF PERFORM UNTIL VARYING FROM BY TIMES END-PERFORM STOP RUN PIC PICTURE VALUE EVALUATE WHEN OTHER END-EVALUATE STRING DELIMITED INTO END-STRING NOT AND OR GOBACK EXIT INITIALIZE OCCURS REDEFINES",
    snippets: [
      S("program", "program skeleton", "       IDENTIFICATION DIVISION.\n       PROGRAM-ID. ${1:HELLO}.\n       DATA DIVISION.\n       WORKING-STORAGE SECTION.\n       PROCEDURE DIVISION.\n           ${0}\n           STOP RUN."),
      S("display", "DISPLAY", 'DISPLAY "${0}"'),
      S("perform", "PERFORM VARYING", "PERFORM VARYING ${1:I} FROM 1 BY 1 UNTIL ${1:I} > ${2:10}\n    ${0}\nEND-PERFORM"),
      S("if", "IF", "IF ${1:condition}\n    ${0}\nEND-IF"),
      S("pic", "data item", "01 ${1:NAME} PIC ${2:9(4)} VALUE ${0:0}."),
    ],
  },
  nasm: {
    mode: { line: ";", ignoreCase: true, strings: ['"', "'", "`"], labels: true, ident: /[A-Za-z_.$][\w.$]*/ },
    keywords: "mov movzx movsx add sub mul imul div idiv inc dec neg push pop call ret jmp je jne jz jnz jg jge jl jle ja jae jb jbe cmp test and or xor not shl shr sar lea syscall int nop loop cqo cdq xchg",
    types: "section segment global extern db dw dd dq resb resw resd resq equ times bits default rel byte word dword qword",
    builtins: "rax rbx rcx rdx rsi rdi rbp rsp r8 r9 r10 r11 r12 r13 r14 r15 eax ebx ecx edx esi edi ebp esp ax bx cx dx al bl cl dl ah bh ch dh",
    snippets: [
      S("exit", "exit(code) syscall", "mov rax, 60\nmov rdi, ${1:0}\nsyscall"),
      S("write", "write(stdout) syscall", "mov rax, 1\nmov rdi, 1\nmov rsi, ${1:msg}\nmov rdx, ${2:len}\nsyscall"),
      S("data", "string constant", '${1:msg} db "${2:Hello}", 10\n${3:len} equ $ - ${1:msg}'),
      S("loop", "counted loop", "mov rcx, ${1:10}\n.${2:loop}:\n\t${0}\n\tloop .${2:loop}"),
    ],
  },
  zig: {
    mode: { line: "//", strings: ['"'], chars: true, at: true },
    keywords: "const var fn pub return if else while for switch break continue defer errdefer try catch orelse struct enum union error test comptime inline export extern packed align unreachable undefined null true false and or usingnamespace threadlocal noreturn anytype",
    types: "u8 u16 u32 u64 u128 usize i8 i16 i32 i64 i128 isize f16 f32 f64 bool void type anyerror comptime_int comptime_float",
    builtins: "std debug print io heap mem fmt ArrayList allocator",
    snippets: [
      S("main", "main", "pub fn main() !void {\n\t${0}\n}"),
      S("print", "std.debug.print", 'std.debug.print("${1:{}}\\n", .{${0}});'),
      S("fn", "function", "fn ${1:name}(${2:x}: ${3:i32}) ${4:i32} {\n\t${0}\n}"),
      S("for", "for loop", "for (${1:items}) |${2:item}| {\n\t${0}\n}"),
      S("while", "while loop", "while (${1:condition}) {\n\t${0}\n}"),
      S("if", "if", "if (${1:condition}) {\n\t${0}\n}"),
      S("struct", "struct", "const ${1:Name} = struct {\n\t${0}\n};"),
      S("test", "test block", 'test "${1:name}" {\n\t${0}\n}'),
    ],
  },
  nim: {
    mode: { line: "#", block: ["#[", "]#"], strings: ['"'], chars: true },
    keywords: "addr and as asm bind block break case cast concept const continue converter defer discard distinct div do elif else end enum except export finally for from func if import in include interface is isnot iterator let macro method mixin mod nil not notin object of or out proc ptr raise ref return shl shr static template try tuple type using var when while xor yield true false",
    types: "int int8 int16 int32 int64 uint float float32 float64 string bool char seq array set Table",
    builtins: "echo len add readLine stdin stdout write writeLine parseInt toUpperAscii split strip join items pairs high low inc dec",
    snippets: [
      S("proc", "procedure", "proc ${1:name}(${2:x}: ${3:int}): ${4:int} =\n\t${0}"),
      S("for", "for loop", "for ${1:i} in ${2:0 ..< 10}:\n\t${0}"),
      S("if", "if", "if ${1:condition}:\n\t${0}"),
      S("while", "while", "while ${1:condition}:\n\t${0}"),
      S("type", "object type", "type\n\t${1:Name} = object\n\t\t${0}"),
      S("echo", "echo", "echo ${0}"),
    ],
  },
  crystal: {
    borrow: "ruby",
    keywords: "def end class module struct if elsif else unless while until case when then do return yield begin rescue ensure raise require include extend property getter setter private protected abstract alias self nil true false",
    builtins: "puts print p gets each map select reduce times upto to_s to_i size",
    snippets: [
      S("def", "method", "def ${1:name}(${2:x})\n\t${0}\nend"),
      S("class", "class", "class ${1:Name}\n\tdef initialize(${2:@name : String})\n\tend\n\t${0}\nend"),
      S("each", "each block", "${1:items}.each do |${2:item}|\n\t${0}\nend"),
      S("if", "if", "if ${1:condition}\n\t${0}\nend"),
      S("puts", "puts", "puts ${0}"),
    ],
  },
  ada: {
    mode: { line: "--", ignoreCase: true, strings: ['"'] },
    keywords: "abort abs abstract accept access aliased all and array at begin body case constant declare delay delta digits do else elsif end entry exception exit for function generic goto if in interface is limited loop mod new not null of or others out overriding package pragma private procedure protected raise range record rem renames requeue return reverse select separate some subtype synchronized tagged task terminate then type until use when while with xor",
    types: "Integer Float Boolean Character String Natural Positive Long_Integer Duration",
    builtins: "Put_Line Put Get_Line Get New_Line Ada Text_IO Integer_Text_IO Float_Text_IO Image Value Length First Last",
    snippets: [
      S("procedure", "main procedure", "with Ada.Text_IO; use Ada.Text_IO;\n\nprocedure ${1:Main} is\nbegin\n\t${0}\nend ${1:Main};"),
      S("put", "Put_Line", 'Put_Line (${0:"text"});'),
      S("for", "for loop", "for ${1:I} in ${2:1} .. ${3:10} loop\n\t${0}\nend loop;"),
      S("while", "while loop", "while ${1:condition} loop\n\t${0}\nend loop;"),
      S("if", "if", "if ${1:condition} then\n\t${0}\nend if;"),
      S("function", "function", "function ${1:Name} (${2:X} : ${3:Integer}) return ${4:Integer} is\nbegin\n\treturn ${0:X};\nend ${1:Name};"),
      S("declare", "declare block", "declare\n\t${1:X} : ${2:Integer} := ${3:0};\nbegin\n\t${0}\nend;"),
    ],
  },
  odin: {
    mode: { line: "//", block: ["/*", "*/"], nest: true, strings: ['"', "`"], chars: true, hash: true },
    keywords: "package import proc struct enum union map dynamic distinct using if else when for in not_in switch case break continue fallthrough defer return or_return or_else nil true false cast transmute auto_cast context foreign bit_set matrix where",
    types: "int uint i8 i16 i32 i64 u8 u16 u32 u64 f16 f32 f64 bool b8 string cstring rune rawptr any typeid uintptr",
    builtins: "fmt println printf print len cap append make delete new free core os strings",
    snippets: [
      S("main", "main", "main :: proc() {\n\t${0}\n}"),
      S("proc", "procedure", "${1:name} :: proc(${2:x}: ${3:int}) -> ${4:int} {\n\t${0}\n}"),
      S("println", "fmt.println", "fmt.println(${0})"),
      S("for", "for range", "for ${1:i} in ${2:0..<10} {\n\t${0}\n}"),
      S("if", "if", "if ${1:condition} {\n\t${0}\n}"),
      S("struct", "struct", "${1:Name} :: struct {\n\t${0}\n}"),
    ],
  },
  raku: {
    borrow: "perl",
    keywords: "my our has sub method class role grammar token rule if elsif else unless for while until loop given when default return say print put die try CATCH use is does",
    builtins: "say print put prompt get lines words split join map grep sort elems push pop shift unshift",
    snippets: [
      S("sub", "sub", "sub ${1:name}(${2:\\$x}) {\n\t${0}\n}"),
      S("for", "for loop", "for ${1:@items} -> ${2:\\$item} {\n\t${0}\n}"),
      S("if", "if", "if ${1:condition} {\n\t${0}\n}"),
      S("class", "class", "class ${1:Name} {\n\thas ${2:\\$.name};\n\t${0}\n}"),
      S("say", "say", "say ${0};"),
    ],
  },
  vala: {
    borrow: "csharp",
    keywords: "using namespace class interface struct enum public private protected internal static abstract virtual override async yield new this base return if else for foreach while do switch case default break continue try catch finally throw var void owned unowned weak signal delegate construct get set null true false",
    types: "int uint long ulong double float bool char string unichar size_t",
    builtins: "print stdout stdin printf read_line GLib",
    snippets: [
      S("main", "main", "void main () {\n\t${0}\n}"),
      S("print", "print", 'print ("${1:%s}\\n", ${0});'),
      S("class", "class", "public class ${1:Name} : Object {\n\t${0}\n}"),
      S("foreach", "foreach", "foreach (${1:var} ${2:item} in ${3:items}) {\n\t${0}\n}"),
      S("if", "if", "if (${1:condition}) {\n\t${0}\n}"),
    ],
  },
  mojo: {
    borrow: "python",
    keywords: "def fn struct trait var let alias inout owned borrowed ref read mut out if elif else for while return raise try except finally with import from as in not and or pass break continue True False None",
    types: "Int Int8 Int16 Int32 Int64 UInt8 Float32 Float64 Bool String List Dict SIMD",
    builtins: "print len range input",
    snippets: [
      S("main", "main", "def main():\n\t${0}"),
      S("fn", "function", "fn ${1:name}(${2:x}: ${3:Int}) -> ${4:Int}:\n\t${0:return x}"),
      S("struct", "struct", "struct ${1:Name}:\n\tvar ${2:value}: ${3:Int}\n\n\tfn __init__(out self, ${2:value}: ${3:Int}):\n\t\tself.${2:value} = ${2:value}"),
      S("for", "for loop", "for ${1:i} in range(${2:10}):\n\t${0}"),
      S("if", "if", "if ${1:condition}:\n\t${0}"),
    ],
  },
  modula2: {
    borrow: "m3",
    keywords: "MODULE BEGIN END FROM IMPORT EXPORT VAR CONST TYPE PROCEDURE IF THEN ELSIF ELSE WHILE DO FOR TO BY REPEAT UNTIL LOOP EXIT RETURN CASE OF WITH RECORD ARRAY POINTER SET DEFINITION IMPLEMENTATION AND OR NOT DIV MOD",
    types: "INTEGER CARDINAL REAL LONGREAL BOOLEAN CHAR BITSET",
    builtins: "WriteString WriteLn WriteInt WriteCard ReadString ReadInt StrIO NumberIO InOut INC DEC ABS",
    snippets: [
      S("module", "program module", "MODULE ${1:Main};\n\nFROM StrIO IMPORT WriteString, WriteLn;\n\nBEGIN\n\t${0}\nEND ${1:Main}."),
      S("write", "WriteString and WriteLn", 'WriteString ("${0}"); WriteLn;'),
      S("for", "FOR loop", "FOR ${1:i} := ${2:1} TO ${3:10} DO\n\t${0}\nEND;"),
      S("while", "WHILE loop", "WHILE ${1:condition} DO\n\t${0}\nEND;"),
      S("if", "IF", "IF ${1:condition} THEN\n\t${0}\nEND;"),
      S("procedure", "PROCEDURE", "PROCEDURE ${1:Name} (${2:x}: INTEGER);\nBEGIN\n\t${0}\nEND ${1:Name};"),
    ],
  },
  freebasic: {
    borrow: "vb",
    keywords: "Dim As Integer Long Single Double String Boolean If Then ElseIf Else End For To Step Next Do Loop While Wend Until Select Case Function Sub Return Exit Print Input Sleep Const Type Shared Declare And Or Not Mod",
    builtins: "Print Input Len Str Val Mid Left Right UCase LCase Chr Asc Int Abs Sqr Rnd Randomize Timer Color Locate Cls",
    snippets: [
      S("print", "Print", 'Print "${0}"'),
      S("dim", "Dim variable", "Dim ${1:name} As ${2:Integer} = ${0:0}"),
      S("for", "For loop", "For ${1:i} As Integer = ${2:1} To ${3:10}\n\t${0}\nNext"),
      S("if", "If", "If ${1:condition} Then\n\t${0}\nEnd If"),
      S("while", "While loop", "While ${1:condition}\n\t${0}\nWend"),
      S("function", "Function", "Function ${1:Name}(ByVal ${2:x} As Integer) As Integer\n\tReturn ${0:x}\nEnd Function"),
      S("sub", "Sub", "Sub ${1:Name}()\n\t${0}\nEnd Sub"),
    ],
  },
  octave: {
    mode: { line: "%", line2: "#", block: ["%{", "%}"], strings: ['"', "'"] },
    keywords: "function end endfunction if elseif else endif for endfor while endwhile do until switch case otherwise endswitch return break continue try catch end_try_catch unwind_protect global persistent",
    builtins: "disp printf fprintf sprintf zeros ones eye rand size length numel sum prod mean max min abs sqrt floor ceil round mod plot input num2str str2num linspace find any all isempty strcat strsplit cellfun",
    snippets: [
      S("function", "function", "function ${1:result} = ${2:name}(${3:x})\n\t${0}\nend"),
      S("for", "for loop", "for ${1:i} = ${2:1}:${3:10}\n\t${0}\nend"),
      S("while", "while loop", "while ${1:condition}\n\t${0}\nend"),
      S("if", "if", "if ${1:condition}\n\t${0}\nend"),
      S("printf", "printf", 'printf("${1:%d}\\n", ${0});'),
      S("disp", "disp", "disp(${0})"),
    ],
  },
  // Monaco colors these already: completion and snippets only
  julia: {
    keywords: "function end if elseif else for while in return break continue let local global const struct mutable abstract type module using import export begin do try catch finally macro quote true false nothing",
    builtins: "println print readline parse length push! pop! map filter reduce sum collect range zeros ones string typeof",
    snippets: [
      S("function", "function", "function ${1:name}(${2:x})\n\t${0}\nend"),
      S("for", "for loop", "for ${1:i} in ${2:1:10}\n\t${0}\nend"),
      S("if", "if", "if ${1:condition}\n\t${0}\nend"),
      S("struct", "struct", "struct ${1:Name}\n\t${2:field}::${3:Int}\nend"),
      S("println", "println", "println(${0})"),
    ],
  },
  perl: {
    keywords: "my our local sub if elsif else unless while until for foreach last next redo return use require package print say die warn eval do",
    builtins: "print printf say chomp chop split join push pop shift unshift keys values each scalar length substr index sprintf sort reverse map grep open close",
    snippets: [
      S("sub", "sub", "sub ${1:name} {\n\tmy (${2:\\$arg}) = @_;\n\t${0}\n}"),
      S("foreach", "foreach", "foreach my ${1:\\$item} (${2:@items}) {\n\t${0}\n}"),
      S("if", "if", "if (${1:condition}) {\n\t${0}\n}"),
      S("print", "print with newline", 'print "${0}\\n";'),
    ],
  },
  dart: {
    keywords: "void var final const if else for while do switch case default break continue return class extends implements with abstract new this super import async await try catch finally throw null true false late required",
    builtins: "print stdin readLineSync List Map Set String int double bool",
    snippets: [
      S("main", "main", "void main() {\n\t${0}\n}"),
      S("print", "print", "print(${0});"),
      S("for", "for loop", "for (var ${1:i} = 0; ${1:i} < ${2:10}; ${1:i}++) {\n\t${0}\n}"),
      S("forin", "for in", "for (final ${1:item} in ${2:items}) {\n\t${0}\n}"),
      S("class", "class", "class ${1:Name} {\n\t${0}\n}"),
      S("fn", "function", "${1:void} ${2:name}(${3}) {\n\t${0}\n}"),
    ],
  },
  scala: {
    keywords: "object class trait case def val var if else match for while yield return import extends with new this null true false given using enum then do",
    builtins: "println print StdIn readLine List Map Set Seq Vector Option Some None",
    snippets: [
      S("main", "main object", "object ${1:Main} {\n\tdef main(args: Array[String]): Unit = {\n\t\t${0}\n\t}\n}"),
      S("def", "method", "def ${1:name}(${2:x}: ${3:Int}): ${4:Int} = ${0}"),
      S("println", "println", "println(${0})"),
      S("match", "match", "${1:value} match {\n\tcase ${2:x} => ${3}\n\tcase _ => ${0}\n}"),
      S("for", "for", "for (${1:i} <- ${2:0 until 10}) {\n\t${0}\n}"),
      S("case", "case class", "case class ${1:Name}(${2:value}: ${3:Int})"),
    ],
  },
  r: {
    keywords: "function if else for while repeat break next return in TRUE FALSE NULL NA library",
    builtins: "print cat paste paste0 c list vector data.frame length sum mean median sd max min seq rep apply sapply lapply readLines nchar toupper sprintf",
    snippets: [
      S("fn", "function", "${1:name} <- function(${2:x}) {\n\t${0}\n}"),
      S("for", "for loop", "for (${1:i} in ${2:1:10}) {\n\t${0}\n}"),
      S("if", "if", "if (${1:condition}) {\n\t${0}\n}"),
      S("cat", "cat with newline", 'cat(${0}, "\\n")'),
      S("df", "data.frame", "${1:df} <- data.frame(${2:x} = ${3:c(1, 2, 3)})"),
    ],
  },
  elixir: {
    keywords: "def defp defmodule do end if else unless case cond fn when with for receive try rescue after import alias require use true false nil",
    builtins: "IO puts inspect gets Enum map filter reduce each String List Map length",
    snippets: [
      S("defmodule", "module", "defmodule ${1:Name} do\n\t${0}\nend"),
      S("def", "function", "def ${1:name}(${2:x}) do\n\t${0}\nend"),
      S("puts", "IO.puts", "IO.puts(${0})"),
      S("case", "case", "case ${1:value} do\n\t${2:pattern} -> ${3}\n\t_ -> ${0}\nend"),
      S("pipe", "Enum pipeline", "${1:list}\n|> Enum.map(fn ${2:x} -> ${3:x} end)\n|> Enum.${0:sum}()"),
    ],
  },
  pascal: {
    keywords: "program begin end var const type procedure function if then else for to downto do while repeat until case of record array string integer real boolean char writeln write readln read uses and or not div mod",
    builtins: "writeln write readln read length copy pos inc dec ord chr trunc round abs sqrt",
    snippets: [
      S("program", "program", "program ${1:Main};\n\nbegin\n\t${0}\nend."),
      S("writeln", "writeln", "writeln(${0});"),
      S("for", "for loop", "for ${1:i} := ${2:1} to ${3:10} do\nbegin\n\t${0}\nend;"),
      S("if", "if", "if ${1:condition} then\nbegin\n\t${0}\nend;"),
      S("procedure", "procedure", "procedure ${1:Name}(${2:x}: Integer);\nbegin\n\t${0}\nend;"),
      S("function", "function", "function ${1:Name}(${2:x}: Integer): Integer;\nbegin\n\t${1:Name} := ${0:x};\nend;"),
    ],
  },
  clojure: {
    keywords: "def defn defn- let fn if when cond case do loop recur ns require import doseq for nil true false",
    builtins: "println print str map filter reduce first rest cons conj assoc get count range inc dec read-line",
    snippets: [
      S("defn", "defn", "(defn ${1:name} [${2:x}]\n\t${0})"),
      S("let", "let", "(let [${1:x} ${2:1}]\n\t${0})"),
      S("if", "if", "(if ${1:condition}\n\t${2}\n\t${0})"),
      S("println", "println", "(println ${0})"),
      S("doseq", "doseq", "(doseq [${1:x} ${2:xs}]\n\t${0})"),
    ],
  },
  fsharp: {
    keywords: "let mutable rec fun function match with if then elif else for in to do while type module open of member new return yield async true false",
    builtins: "printfn printf sprintf List Array Seq Map String stdin ReadLine",
    snippets: [
      S("let", "function", "let ${1:name} ${2:x} =\n\t${0}"),
      S("printfn", "printfn", 'printfn "${1:%A}" ${0}'),
      S("match", "match", "match ${1:value} with\n| ${2:pattern} -> ${3}\n| _ -> ${0}"),
      S("for", "for in", "for ${1:x} in ${2:xs} do\n\t${0}"),
      S("type", "record type", "type ${1:Name} = { ${2:Value}: ${3:int} }"),
    ],
  },
  vb: {
    keywords: "Module End Sub Function Dim As Integer String Boolean Double If Then ElseIf Else For To Step Next Each In While Do Loop Select Case Return Class Public Private Shared New Imports Nothing True False And Or Not",
    builtins: "Console WriteLine ReadLine Write Math CStr CInt",
    snippets: [
      S("sub", "Sub", "Sub ${1:Name}()\n\t${0}\nEnd Sub"),
      S("function", "Function", "Function ${1:Name}(${2:x} As Integer) As Integer\n\tReturn ${0:x}\nEnd Function"),
      S("cw", "Console.WriteLine", "Console.WriteLine(${0})"),
      S("for", "For loop", "For ${1:i} As Integer = ${2:0} To ${3:9}\n\t${0}\nNext"),
      S("if", "If", "If ${1:condition} Then\n\t${0}\nEnd If"),
      S("dim", "Dim", "Dim ${1:name} As ${2:Integer} = ${0:0}"),
    ],
  },
  "objective-c": {
    keywords: "@interface @implementation @end @property @autoreleasepool @selector @protocol self super nil YES NO if else for while return int void char float double BOOL id",
    builtins: "NSLog NSString NSArray NSMutableArray NSDictionary NSNumber printf alloc init",
    snippets: [
      S("main", "main", "int main(int argc, const char *argv[]) {\n\t@autoreleasepool {\n\t\t${0}\n\t}\n\treturn 0;\n}"),
      S("nslog", "NSLog", 'NSLog(@"${1:%@}", ${0});'),
      S("interface", "class interface", "@interface ${1:Name} : NSObject\n${0}\n@end"),
      S("impl", "class implementation", "@implementation ${1:Name}\n${0}\n@end"),
      S("for", "for loop", "for (int ${1:i} = 0; ${1:i} < ${2:n}; ${1:i}++) {\n\t${0}\n}"),
    ],
  },
  shell: {
    keywords: "if then else elif fi for in do done while until case esac function return local export read echo printf exit",
    builtins: "echo printf read cd ls cat grep sed awk wc sort head tail test",
    snippets: [
      S("if", "if", "if [[ ${1:condition} ]]; then\n\t${0}\nfi"),
      S("for", "for loop", "for ${1:i} in ${2:{1..10}}; do\n\t${0}\ndone"),
      S("while", "while read", "while read -r ${1:line}; do\n\t${0}\ndone"),
      S("fn", "function", "${1:name}() {\n\t${0}\n}"),
      S("case", "case", "case \"\\$${1:var}\" in\n\t${2:pattern})\n\t\t${0}\n\t\t;;\nesac"),
    ],
  },
  html: {
    snippets: [
      S("html:5", "HTML page (same as ! + Tab)", '<!DOCTYPE html>\n<html lang="en">\n<head>\n\t<meta charset="UTF-8">\n\t<meta name="viewport" content="width=device-width, initial-scale=1.0">\n\t<title>${1:Document}</title>\n</head>\n<body>\n\t${0}\n</body>\n</html>'),
      S("link:css", "style sheet link", '<link rel="stylesheet" href="${1:style.css}">'),
      S("script:src", "script file", '<script src="${1:script.js}"></script>'),
    ],
  },
  css: {
    snippets: [
      S("flexcenter", "center with flexbox", "display: flex;\njustify-content: center;\nalign-items: center;"),
      S("grid", "grid with columns", "display: grid;\ngrid-template-columns: repeat(${1:3}, 1fr);\ngap: ${2:16px};"),
      S("media", "media query", "@media (max-width: ${1:600px}) {\n\t${0}\n}"),
      S("keyframes", "animation", "@keyframes ${1:name} {\n\tfrom { ${2:opacity: 0;} }\n\tto { ${3:opacity: 1;} }\n}"),
      S("root", "CSS variables", ":root {\n\t--${1:accent}: ${2:#3b82f6};\n}"),
    ],
  },
};

/* ------------------------------------------------------------------ */
/* A small Monarch tokenizer from a few facts about the language        */
/* ------------------------------------------------------------------ */
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

function monarch(def) {
  const m = def.mode;
  const ident = m.ident || (m.lisp ? /[A-Za-z_*+!?<>=\/-][\w*+!?<>=\/-]*/ : /[A-Za-z_]\w*/);
  const cases = { "@keywords": "keyword", "@types": "type", "@builtins": "predefined", "@default": "identifier" };
  const root = [];
  if (m.fixedComment) root.push([/^.{6}\*.*$/, "comment"]);
  if (m.hashLine) root.push([/^\s*#.*$/, "comment"]); // # comments only at the start of a line
  if (m.directives) root.push([new RegExp("^" + m.directives.source), "keyword"]);
  if (m.labels) root.push([/^\s*[A-Za-z_.$][\w.$]*:/, "type.identifier"]);
  if (m.at) root.push([/@\w+/, "annotation"]);
  if (m.hash) root.push([/[#@]\w+/, "annotation"]);
  if (m.dollar) root.push([/\$[A-Za-z_]\w*/, "variable"]);
  if (m.hexDollar) root.push([/#/, "operator"], [/\$[0-9a-fA-F]+/, "number.hex"], [/%[01]+/, "number"]);
  root.push({ include: "@whitespace" });
  if (m.upperIsType) root.push([/[A-Z][\w']*/, { cases: { "@keywords": "keyword", "@builtins": "predefined", "@default": "type.identifier" } }]);
  if (m.upperIsVariable) root.push([/[A-Z_][\w]*/, "variable"]);
  root.push([ident, { cases }]);
  root.push([/0[xX][0-9a-fA-F_]+/, "number.hex"], [/\d[\d_]*(\.\d+)?([eE][+-]?\d+)?/, "number"]);
  root.push([/[{}()[\]]/, "@brackets"], [/[;,.]/, "delimiter"], [/[=<>!~?:&|+\-*/^%]+/, "operator"]);
  if (m.chars) root.push([/'(\\.|[^\\'])'/, "string"]);
  const strings = m.strings || ['"'];
  const tokenizer = { root, whitespace: [[/\s+/, "white"]] };
  const ws = tokenizer.whitespace;
  if (m.block) {
    const [open, close] = m.block;
    ws.push([new RegExp(esc(open)), "comment", "@comment"]);
    tokenizer.comment = [[new RegExp(esc(close)), "comment", "@pop"], ...(m.nest ? [[new RegExp(esc(open)), "comment", "@push"]] : []), [/./, "comment"]];
  }
  if (m.line) ws.push([new RegExp(esc(m.line) + ".*$"), "comment"]);
  if (m.line2) ws.push([new RegExp(esc(m.line2) + ".*$"), "comment"]);
  strings.forEach((q, i) => {
    root.push([new RegExp(esc(q)), "string", "@str" + i]);
    tokenizer["str" + i] = [[new RegExp(`[^\\\\${esc(q)}]+`), "string"], [/\\./, "string.escape"], [new RegExp(esc(q)), "string", "@pop"]];
  });
  if (m.atomQuote && !strings.includes("'")) root.push([/'[^']*'/, "string"]);
  return {
    ignoreCase: !!m.ignoreCase, defaultToken: "", keywords: words(def.keywords), types: words(def.types), builtins: words(def.builtins), tokenizer,
  };
}

function config(def) {
  const m = def.mode || {};
  const quotes = (m.strings || ['"']).map((q) => ({ open: q, close: q, notIn: ["string", "comment"] }));
  return {
    comments: { ...(m.line ? { lineComment: m.line } : {}), ...(m.block ? { blockComment: m.block } : {}) },
    brackets: [["{", "}"], ["[", "]"], ["(", ")"]],
    autoClosingPairs: [{ open: "{", close: "}" }, { open: "[", close: "]" }, { open: "(", close: ")" }, ...quotes],
    surroundingPairs: [{ open: "{", close: "}" }, { open: "[", close: "]" }, { open: "(", close: ")" }, ...quotes.map(({ open, close }) => ({ open, close }))],
    ...(m.lisp ? { wordPattern: /[A-Za-z_*+!?<>=\/-][\w*+!?<>=\/-]*/ } : m.ident ? { wordPattern: m.ident } : {}),
  };
}

/** Register colors, comment toggling, keyword completion and snippets for every language in MODES. */
export function registerLanguageModes(monaco) {
  const L = monaco.languages;
  // Brainfuck: the eight commands are colored, everything else is a comment
  if (!L.getLanguages().some((l) => l.id === "brainfuck")) L.register({ id: "brainfuck", extensions: [".bf"], aliases: ["Brainfuck"] });
  L.setMonarchTokensProvider("brainfuck", { tokenizer: { root: [[/[+-]+/, "number"], [/[<>]+/, "keyword"], [/[.,]/, "string"], [/[[\]]/, "delimiter.bracket"], [/[^+\-<>.,[\]]+/, "comment"]] } });
  L.setLanguageConfiguration("brainfuck", { brackets: [["[", "]"]], autoClosingPairs: [{ open: "[", close: "]" }] });
  // Logo has no built-in Monaco language: color comments, :variables, "words and numbers
  if (!L.getLanguages().some((l) => l.id === "logo")) L.register({ id: "logo", extensions: [".logo", ".lg"], aliases: ["Logo"] });
  L.setMonarchTokensProvider("logo", {
    ignoreCase: true,
    tokenizer: { root: [
      [/;.*$/, "comment"], [/:[A-Za-z_][\w.]*/, "variable"], [/"[^\s\[\]()]*/, "string"],
      [/\b(to|end|repeat|if|ifelse|for|while|until|make|local|output|op|stop|foreach|map|filter)\b/, "keyword"],
      [/\b\d+(\.\d+)?\b/, "number"], [/[\[\]]/, "delimiter.bracket"],
    ] },
  });
  L.setLanguageConfiguration("logo", { comments: { lineComment: ";" }, brackets: [["[", "]"], ["(", ")"]], autoClosingPairs: [{ open: "[", close: "]" }, { open: "(", close: ")" }] });
  // Befunge-93: a 2D grid of one-character instructions
  if (!L.getLanguages().some((l) => l.id === "befunge")) L.register({ id: "befunge", extensions: [".bf93", ".b93", ".befunge"], aliases: ["Befunge"] });
  L.setMonarchTokensProvider("befunge", { tokenizer: { root: [[/"[^"]*"?/, "string"], [/[<>^v?_|#]/, "keyword"], [/[0-9]/, "number"], [/[+\-*\/%!`:\\$]/, "operator"], [/[.,&~pg]/, "predefined"], [/@/, "type"]] } });
  // Forth: comments, strings, numbers, control words and defining words
  if (!L.getLanguages().some((l) => l.id === "forth")) L.register({ id: "forth", extensions: [".fth", ".4th", ".forth"], aliases: ["Forth"] });
  L.setMonarchTokensProvider("forth", {
    ignoreCase: true,
    tokenizer: { root: [
      [/\\.*$/, "comment"], [/\(\s[^)]*\)/, "comment"], [/\.\(\s[^)]*\)/, "comment"],
      [/(\.|s)"\s[^"]*"/, "string"],
      [/\b(if|else|then|do|\?do|loop|\+loop|begin|until|while|repeat|again|case|of|endof|endcase|leave|exit|recurse)(?=\s|$)/, "keyword"],
      [/(^|\s)(:|;)(?=\s|$)/, "keyword"],
      [/\b(variable|constant|value|to|create|allot)(?=\s|$)/, "type"],
      [/-?\b\d+\b/, "number"], [/\$[0-9a-f]+/, "number"],
    ] },
  });
  L.setLanguageConfiguration("forth", { comments: { lineComment: "\\" }, brackets: [["(", ")"]], autoClosingPairs: [{ open: "(", close: ")" }, { open: '"', close: '"' }] });
  // Graphviz DOT: graphs, attributes in brackets, quoted and HTML labels, comments
  if (!L.getLanguages().some((l) => l.id === "dot")) L.register({ id: "dot", extensions: [".dot", ".gv"], aliases: ["Graphviz DOT", "Graphviz"] });
  L.setMonarchTokensProvider("dot", {
    ignoreCase: true,
    keywords: ["strict", "graph", "digraph", "subgraph", "node", "edge"],
    attrs: ["label", "shape", "color", "fillcolor", "fontcolor", "fontname", "fontsize", "style", "rankdir", "rank", "rankdir", "splines", "nodesep", "ranksep", "dir", "arrowhead", "arrowtail", "arrowsize", "penwidth", "width", "height", "fixedsize", "bgcolor", "compound", "lhead", "ltail", "headlabel", "taillabel", "xlabel", "constraint", "weight", "group", "margin", "pad", "concentrate", "layout", "overlap", "sep", "size", "ratio", "labelloc", "labeljust", "peripheries", "sides", "skew", "distortion", "orientation", "regular", "tooltip", "URL", "href", "id", "class", "image", "imagescale", "newrank", "ordering", "minlen", "len", "pos", "K"],
    tokenizer: {
      root: [
        [/\/\/.*$/, "comment"], [/^\s*#.*$/, "comment"], [/\/\*/, "comment", "@comment"],
        [/"/, "string", "@string"],
        [/</, "string.html", "@html"],
        [/-[->]/, "operator"],
        [/[a-zA-Z_\u0080-\uffff][\w\u0080-\uffff]*(?=\s*=)/, { cases: { "@attrs": "attribute.name", "@default": "attribute.name" } }],
        [/[a-zA-Z_\u0080-\uffff][\w\u0080-\uffff]*/, { cases: { "@keywords": "keyword", "@default": "identifier" } }],
        [/-?(\.\d+|\d+(\.\d*)?)/, "number"],
        [/[{}[\]]/, "@brackets"], [/[=;,:]/, "delimiter"],
      ],
      comment: [[/\*\//, "comment", "@pop"], [/./, "comment"]],
      string: [[/[^"\\]+/, "string"], [/\\./, "string.escape"], [/"/, "string", "@pop"]],
      html: [[/</, "string.html", "@push"], [/>/, "string.html", "@pop"], [/[^<>]+/, "string.html"]],
    },
  });
  L.setLanguageConfiguration("dot", { comments: { lineComment: "//", blockComment: ["/*", "*/"] }, brackets: [["{", "}"], ["[", "]"]], autoClosingPairs: [{ open: "{", close: "}" }, { open: "[", close: "]" }, { open: '"', close: '"' }], surroundingPairs: [{ open: "{", close: "}" }, { open: "[", close: "]" }, { open: '"', close: '"' }] });
  // GLSL: C-like with vector and matrix types, qualifiers, built-in functions and variables
  if (!L.getLanguages().some((l) => l.id === "glsl")) L.register({ id: "glsl", extensions: [".glsl", ".frag", ".vert"], aliases: ["GLSL"] });
  L.setMonarchTokensProvider("glsl", {
    keywords: ["if", "else", "for", "while", "do", "break", "continue", "return", "discard", "switch", "case", "default", "struct", "const", "uniform", "in", "out", "inout", "attribute", "varying", "layout", "precision", "highp", "mediump", "lowp", "flat", "smooth", "invariant", "centroid", "true", "false"],
    types: ["void", "bool", "int", "uint", "float", "double", "vec2", "vec3", "vec4", "bvec2", "bvec3", "bvec4", "ivec2", "ivec3", "ivec4", "uvec2", "uvec3", "uvec4", "mat2", "mat3", "mat4", "mat2x2", "mat2x3", "mat2x4", "mat3x2", "mat3x3", "mat3x4", "mat4x2", "mat4x3", "mat4x4", "sampler2D", "sampler3D", "samplerCube", "sampler2DShadow", "isampler2D", "usampler2D", "sampler2DArray"],
    builtins: ["radians", "degrees", "sin", "cos", "tan", "asin", "acos", "atan", "sinh", "cosh", "tanh", "pow", "exp", "log", "exp2", "log2", "sqrt", "inversesqrt", "abs", "sign", "floor", "ceil", "trunc", "round", "fract", "mod", "modf", "min", "max", "clamp", "mix", "step", "smoothstep", "isnan", "isinf", "length", "distance", "dot", "cross", "normalize", "faceforward", "reflect", "refract", "matrixCompMult", "transpose", "inverse", "determinant", "outerProduct", "lessThan", "greaterThan", "equal", "notEqual", "any", "all", "not", "texture", "texture2D", "textureCube", "textureLod", "texelFetch", "textureSize", "dFdx", "dFdy", "fwidth", "floatBitsToInt", "intBitsToFloat", "mainImage", "main"],
    vars: ["gl_FragCoord", "gl_FragColor", "gl_Position", "gl_PointSize", "gl_FrontFacing", "gl_PointCoord", "gl_FragDepth", "gl_VertexID", "gl_InstanceID", "iTime", "iTimeDelta", "iFrame", "iResolution", "iMouse", "iDate", "iChannel0", "iChannel1", "iChannel2", "iChannel3", "iChannelResolution", "u_time", "u_resolution", "u_mouse"],
    tokenizer: {
      root: [
        [/^\s*#\s*\w+.*$/, "keyword.directive"],
        [/\/\/.*$/, "comment"], [/\/\*/, "comment", "@comment"],
        [/[a-zA-Z_]\w*/, { cases: { "@keywords": "keyword", "@types": "type", "@builtins": "predefined", "@vars": "variable.predefined", "@default": "identifier" } }],
        [/\d*\.\d+([eE][+-]?\d+)?[fF]?|\d+\.\d*([eE][+-]?\d+)?[fF]?|\d+[eE][+-]?\d+[fF]?/, "number.float"],
        [/0[xX][0-9a-fA-F]+[uU]?|\d+[uU]?/, "number"],
        [/[{}()[\]]/, "@brackets"],
        [/[=><!~?:&|+\-*/^%]+/, "operator"],
      ],
      comment: [[/\*\//, "comment", "@pop"], [/./, "comment"]],
    },
  });
  L.setLanguageConfiguration("glsl", { comments: { lineComment: "//", blockComment: ["/*", "*/"] }, brackets: [["{", "}"], ["[", "]"], ["(", ")"]], autoClosingPairs: [{ open: "{", close: "}" }, { open: "[", close: "]" }, { open: "(", close: ")" }], surroundingPairs: [{ open: "(", close: ")" }, { open: "[", close: "]" }, { open: "{", close: "}" }] });
  // WebAssembly text: s-expressions, instructions, $names, comments ;; and (; ;)
  if (!L.getLanguages().some((l) => l.id === "wat")) L.register({ id: "wat", extensions: [".wat", ".wast"], aliases: ["WebAssembly Text"] });
  L.setMonarchTokensProvider("wat", {
    keywords: ["module", "func", "param", "result", "local", "global", "memory", "data", "import", "export", "type", "table", "elem", "start", "mut", "offset", "item", "declare", "if", "then", "else", "end", "block", "loop", "try", "catch", "catch_all", "tag", "rec", "sub", "field", "struct", "array"],
    control: ["br", "br_if", "br_table", "return", "call", "call_indirect", "return_call", "drop", "select", "unreachable", "nop", "throw", "rethrow"],
    tokenizer: {
      root: [
        [/;;.*$/, "comment"], [/\(;/, "comment", "@comment"],
        [/"/, "string", "@string"],
        [/\$[\w.!#$%&'*+\-/:<=>?@\\^`|~]+/, "variable"],
        [/(i32|i64|f32|f64|v128|funcref|externref|anyref)(?=[\s()])/, "type"],
        [/(i32|i64|f32|f64|v128|i8x16|i16x8|i32x4|i64x2|f32x4|f64x2|memory|local|global|table|ref)\.[\w.]+/, "predefined"],
        [/[a-z_][\w.]*/, { cases: { "@keywords": "keyword", "@control": "keyword.control", "@default": "identifier" } }],
        [/[+-]?(0x[0-9a-fA-F_]+(\.[0-9a-fA-F_]*)?([pP][+-]?\d+)?|\d[\d_]*(\.[\d_]*)?([eE][+-]?\d+)?|inf|nan(:0x[0-9a-fA-F]+)?)/, "number"],
        [/(offset|align)=\d+/, "attribute.name"],
        [/[()]/, "@brackets"],
      ],
      comment: [[/;\)/, "comment", "@pop"], [/\(;/, "comment", "@push"], [/./, "comment"]],
      string: [[/[^"\\]+/, "string"], [/\\./, "string.escape"], [/"/, "string", "@pop"]],
    },
  });
  L.setLanguageConfiguration("wat", { comments: { lineComment: ";;", blockComment: ["(;", ";)"] }, brackets: [["(", ")"]], autoClosingPairs: [{ open: "(", close: ")" }, { open: '"', close: '"' }], wordPattern: /\$?[\w.]+/ });
  // Ink: knots, choices, gathers, diverts, logic in braces, tags and comments
  if (!L.getLanguages().some((l) => l.id === "ink")) L.register({ id: "ink", extensions: [".ink"], aliases: ["Ink"] });
  L.setMonarchTokensProvider("ink", {
    tokenizer: {
      root: [
        [/\/\/.*$/, "comment"], [/\/\*/, "comment", "@comment"],
        [/^\s*={1,}\s*(function\s+)?[\w]+.*$/, "type"],
        [/^\s*(VAR|CONST|INCLUDE|EXTERNAL|LIST)\b/, "keyword"],
        [/^\s*~/, "keyword"],
        [/^\s*([*+]\s*)+/, "keyword"],
        [/^\s*(-(?!>)\s*)+/, "keyword"],
        [/(->|<-)\s*[\w.]*/, "predefined"],
        [/#[^#\n]*/, "annotation"],
        [/[{}]/, "delimiter.bracket"], [/[[\]]/, "delimiter"], [/\|/, "operator"],
        [/"[^"]*"/, "string"], [/\b\d+(\.\d+)?\b/, "number"],
        [/\b(true|false|not|and|or|temp|return|else|mod)\b/, "keyword"],
        [/\b(RANDOM|SEED_RANDOM|CHOICE_COUNT|TURNS|TURNS_SINCE|LIST_COUNT|LIST_MIN|LIST_MAX|LIST_ALL|LIST_RANGE|LIST_INVERT|LIST_VALUE|LIST_RANDOM|INT|FLOOR|FLOAT|POW|DONE|END)\b/, "predefined"],
      ],
      comment: [[/\*\//, "comment", "@pop"], [/./, "comment"]],
    },
  });
  L.setLanguageConfiguration("ink", { comments: { lineComment: "//", blockComment: ["/*", "*/"] }, brackets: [["{", "}"], ["[", "]"], ["(", ")"]], autoClosingPairs: [{ open: "{", close: "}" }, { open: "[", close: "]" }, { open: "(", close: ")" }, { open: '"', close: '"' }] });
  const K = L.CompletionItemKind;
  const known = new Set(L.getLanguages().map((l) => l.id));
  for (const [id, def] of Object.entries(MODES)) {
    if (!known.has(id)) L.register({ id });
    if (def.mode) {
      L.setMonarchTokensProvider(id, monarch(def));
      L.setLanguageConfiguration(id, config(def));
    } else if (def.borrow) {
      window.require([`vs/basic-languages/${def.borrow}/${def.borrow}`], (mod) => {
        const base = mod.language; // the relative's tokenizer, knowing this language's keywords too
        const extra = words(def.keywords).filter((k) => !(base.keywords || []).includes(k));
        L.setMonarchTokensProvider(id, { ...base, keywords: [...(base.keywords || []), ...extra, ...(base.ignoreCase ? extra.map((k) => k.toLowerCase()) : [])] });
        L.setLanguageConfiguration(id, mod.conf);
      });
    }
    const kw = words(def.keywords), types = words(def.types), fns = words(def.builtins), snips = def.snippets || [];
    if (!kw.length && !snips.length) continue;
    L.registerCompletionItemProvider(id, {
      provideCompletionItems(model, position) {
        const w = model.getWordUntilPosition(position);
        const range = new monaco.Range(position.lineNumber, w.startColumn, position.lineNumber, w.endColumn);
        const before = model.getLineContent(position.lineNumber).slice(0, w.startColumn - 1)
          .replace(/"(\\.|[^"\\])*"/g, '""').replace(/'(\\.|[^'\\])*'/g, "''"); // a comment marker inside a string does not count
        const lc = def.mode?.line || (id === "perl" || id === "shell" || id === "r" || id === "julia" || id === "elixir" ? "#" : id === "vb" || id === "freebasic" ? "'" : id === "clojure" ? ";" : "//");
        if (before.includes(lc) || (def.mode?.line2 && before.includes(def.mode.line2))) return { suggestions: [] }; // inside a comment
        if (/[.:]\s*$/.test(before) && id !== "commonlisp") return { suggestions: [] }; // members: not ours to guess
        const seen = new Set(snips.map((x) => x.label)), out = []; // a snippet replaces the keyword it is named after, so Tab expands it
        const add = (label, kind, sort, extra = {}) => { if (seen.has(label)) return; seen.add(label); out.push({ label, kind, insertText: label, range, sortText: sort + label, ...extra }); };
        for (const s of snips) out.push({
          label: s.label, kind: K.Snippet, detail: s.detail, insertText: s.body, insertTextRules: L.CompletionItemInsertTextRule.InsertAsSnippet, range, sortText: "9" + s.label,
          documentation: { value: "```\n" + s.body.replace(/\$\{\d+:?([^}]*)\}/g, "$1").replace(/\$0/g, "").replace(/\\\$/g, "$") + "\n```" },
        });
        for (const k of kw) add(k, K.Keyword, "6");
        for (const t of types) add(t, K.Class, "4");
        for (const f of fns) add(f, K.Function, "5");
        return { suggestions: out };
      },
    });
  }
}

/** Emmet in HTML and CSS, like VS Code: "!" + Tab gives a page, "ul>li*3" + Tab expands. Loaded on first use. */
let emmetLoaded = null;
export function loadEmmet(monaco, url) {
  emmetLoaded ||= import(url)
    .then((m) => {
      // Emmet reads the tokenizer state of the line, which Monaco has not computed yet right after a file is
      // replaced: tokenize the line first, and never let a failure surface as an error
      const L = monaco.languages, register = L.registerCompletionItemProvider;
      L.registerCompletionItemProvider = (lang, provider) => register.call(L, lang, {
        ...provider,
        provideCompletionItems(model, position, ...rest) {
          try { model.tokenization?.forceTokenization?.(position.lineNumber); } catch (_) {}
          try { return provider.provideCompletionItems(model, position, ...rest); } catch (_) { return undefined; }
        },
      });
      try { m.emmetHTML(monaco, ["html"]); m.emmetCSS(monaco, ["css"]); } finally { L.registerCompletionItemProvider = register; }
      return true;
    })
    .catch(() => false);
  return emmetLoaded;
}
