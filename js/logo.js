// Logo with turtle graphics (.logo, .lg files), UCB-Logo flavoured.
// runLogo(src, { print(text) }) interprets the program and returns { ops, bg, error } where ops are the drawing
// steps; logoPage({ ops, bg }) is the HTML page that draws them (animated) in the preview.

class LogoError extends Error {}
class StopEx {} class OutputEx { constructor(v) { this.v = v; } }
const STEP_LIMIT = 6e6, OP_LIMIT = 300000;

const COLORS = ["black", "blue", "lime", "cyan", "red", "magenta", "yellow", "white", "brown", "tan", "green", "aquamarine", "salmon", "purple", "orange", "gray"];
const COLOR_HEX = { black: "#000", blue: "#00f", lime: "#0f0", cyan: "#0ff", red: "#f00", magenta: "#f0f", yellow: "#ff0", white: "#fff", brown: "#9b6b3d", tan: "#d2b48c", green: "#080", aquamarine: "#7fffd4", salmon: "#fa8072", purple: "#a020f0", orange: "#ffa500", gray: "#808080", grey: "#808080", pink: "#ffc0cb" };

// name -> [min, default, max] argument counts (negative max: takes the rest in parentheses)
const ARITY = {
  forward: 1, fd: 1, back: 1, bk: 1, backward: 1, left: 1, lt: 1, right: 1, rt: 1, penup: 0, pu: 0, pendown: 0, pd: 0, home: 0, clearscreen: 0, cs: 0, clean: 0,
  setpos: 1, setxy: 2, setx: 1, sety: 1, setheading: 1, seth: 1, setpencolor: 1, setpc: 1, setcolor: 1, setpensize: 1, setwidth: 1, setbackground: 1, setbg: 1, setscreencolor: 1,
  hideturtle: 0, ht: 0, showturtle: 0, st: 0, dot: 1, label: 1, arc: 2, circle: 1, wait: 1, fill: 0, filled: 2,
  repeat: 2, if: 2, ifelse: 3, make: 2, local: 1, print: 1, pr: 1, show: 1, type: 1, output: 1, op: 1, stop: 0, for: 2, while: 2, until: 2, run: 1, do: 2, dowhile: 2,
  sum: 2, difference: 2, product: 2, quotient: 2, remainder: 2, modulo: 2, minus: 1, power: 2, sqrt: 1, sin: 1, cos: 1, tan: 1, arctan: 1, int: 1, round: 1, abs: 1, random: 1, pi: 0, exp: 1, ln: 1, log10: 1,
  item: 2, first: 1, last: 1, butfirst: 1, bf: 1, butlast: 1, bl: 1, count: 1, list: 2, fput: 2, lput: 2, word: 2, sentence: 2, se: 2, thing: 1, emptyp: 1, listp: 1, wordp: 1, numberp: 1, memberp: 2,
  equalp: 2, lessp: 2, greaterp: 2, notequalp: 2, and: 2, or: 2, not: 1, pos: 0, xcor: 0, ycor: 0, heading: 0, towards: 1, foreach: 2, map: 2, filter: 2, reverse: 1, ascii: 1, char: 1, uppercase: 1, lowercase: 1,
  pencolor: 0, pensize: 0, pendownp: 0, shownp: 0, tostring: 1, readword: 0, readlist: 0, test: 1, iftrue: 1, iffalse: 1, ift: 1, iff: 1, bye: 0, repcount: 0, "#": 0, name: 2, ignore: 1, array: 1, setitem: 3, remainder_: 2,
};
const ALIAS = { forward: "fd", backward: "bk", back: "bk", left: "lt", right: "rt", penup: "pu", pendown: "pd", clearscreen: "cs", setheading: "seth", setpencolor: "setpc", setcolor: "setpc", setwidth: "setpensize", setbackground: "setbg", setscreencolor: "setbg", hideturtle: "ht", showturtle: "st", pr: "print", op: "output", bf: "butfirst", bl: "butlast", se: "sentence", modulo: "remainder", ift: "iftrue", iff: "iffalse", equalp: "equalp" };

/* ---- reading source into token lists ---- */
function tokenize(src) {
  const toks = []; let i = 0;
  const stack = [toks];
  const cur = () => stack[stack.length - 1];
  while (i < src.length) {
    const c = src[i];
    if (c === ";") { while (i < src.length && src[i] !== "\n") i++; continue; }
    if (c === "\n") { cur().push("\n"); i++; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (c === "[") { const l = []; cur().push(l); stack.push(l); i++; continue; }
    if (c === "]") { if (stack.length === 1) throw new LogoError("Unmatched ]"); stack.pop(); i++; continue; }
    if (c === "(" || c === ")") { cur().push(c); i++; continue; }
    if ("+-*/=<>".includes(c)) { const two = src.slice(i, i + 2); if (["<=", ">=", "<>"].includes(two)) { cur().push(two); i += 2; } else { cur().push(c); i++; } continue; }
    let j = i + 1;
    const stops = c === '"' ? /[\s\[\]]/ : /[\s\[\]()+\-*\/=<>]/;
    while (j < src.length && !stops.test(src[j])) j++;
    cur().push(src.slice(i, j)); i = j;
  }
  if (stack.length > 1) throw new LogoError("Missing ]");
  return toks;
}
const isNum = (t) => typeof t === "string" && /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t);
const wordsOf = (v) => (Array.isArray(v) ? v.map(show).join(" ") : String(v));
function show(v) { if (Array.isArray(v)) return "[" + v.filter((x) => x !== "\n").map(show).join(" ") + "]"; if (typeof v === "number") return Number.isInteger(v) ? String(v) : String(Number(v.toFixed(6))); return String(v); }
function showTop(v) { return Array.isArray(v) ? v.filter((x) => x !== "\n").map(show).join(" ") : show(v); }

export function runLogo(src, { print } = {}) {
  const ops = []; let bg = "#fff";
  const procs = new Map();
  const frames = [new Map()]; // dynamic scope
  let x = 0, y = 0, heading = 0, pen = true, color = "#000", size = 2, shown = true, steps = 0, repcount = [], lastTest = null;
  let recording = null; // for FILLED: collects the path
  const push = (o) => { if (ops.length > OP_LIMIT) throw new LogoError("The drawing is too big (over 300000 steps)"); ops.push(o); };
  const out = (t) => { if (print) print(t); };
  const rad = (d) => (d * Math.PI) / 180;
  const move = (nx, ny) => {
    if (pen && (nx !== x || ny !== y)) push({ t: "l", x1: x, y1: y, x2: nx, y2: ny, c: color, w: size });
    if (recording) recording.push([nx, ny]);
    x = nx; y = ny;
    push({ t: "turtle", x, y, h: heading, show: shown });
  };
  const toNum = (v, who) => { const n = typeof v === "number" ? v : isNum(v) ? Number(v) : NaN; if (Number.isNaN(n)) throw new LogoError(`${who} doesn't like ${show(v)} as input`); return n; };
  const toColor = (v) => {
    if (Array.isArray(v)) { const [r, g, b] = v.map((n) => Math.round(Math.min(100, Math.max(0, toNum(n, "setpc"))) * 2.55)); return `rgb(${r},${g},${b})`; }
    if (typeof v === "number" || isNum(v)) return COLOR_HEX[COLORS[Math.trunc(Number(v)) % 16]] || "#000";
    const s = String(v).toLowerCase(); if (COLOR_HEX[s]) return COLOR_HEX[s]; if (/^#[0-9a-f]{3,6}$/i.test(s)) return s;
    throw new LogoError(`I don't know the color ${v}`);
  };
  const getVar = (n) => { for (let k = frames.length - 1; k >= 0; k--) if (frames[k].has(n)) return frames[k].get(n); throw new LogoError(`${n} has no value`); };
  const setVar = (n, v) => { for (let k = frames.length - 1; k >= 0; k--) if (frames[k].has(n)) { frames[k].set(n, v); return; } frames[0].set(n, v); };
  const truthy = (v) => { if (v === "true" || v === true) return true; if (v === "false" || v === false) return false; throw new LogoError(`Expected true or false, got ${show(v)}`); };
  const eq = (a, b) => (Array.isArray(a) || Array.isArray(b) ? JSON.stringify(a) === JSON.stringify(b) : isNum(String(a)) && isNum(String(b)) ? Number(a) === Number(b) : String(a).toLowerCase() === String(b).toLowerCase());
  const bool = (b) => (b ? "true" : "false");

  // evaluate one expression at toks[p.i]; returns a value (or undefined for commands)
  const stepCheck = () => { if (++steps > STEP_LIMIT) throw new LogoError("This program ran for too long and was stopped"); };
  function expr(toks, p) { return cmp(toks, p); }
  function cmp(toks, p) {
    let l = add(toks, p);
    for (;;) { const t = toks[p.i]; if (t === "=" || t === "<" || t === ">" || t === "<=" || t === ">=" || t === "<>") { p.i++; const r = add(toks, p); l = t === "=" ? bool(eq(l, r)) : t === "<>" ? bool(!eq(l, r)) : t === "<" ? bool(toNum(l, "<") < toNum(r, "<")) : t === ">" ? bool(toNum(l, ">") > toNum(r, ">")) : t === "<=" ? bool(toNum(l, "<=") <= toNum(r, "<=")) : bool(toNum(l, ">=") >= toNum(r, ">=")); } else return l; }
  }
  function add(toks, p) {
    let l = mul(toks, p);
    for (;;) { const t = toks[p.i]; if (t === "+" || t === "-") { p.i++; const r = mul(toks, p); l = t === "+" ? toNum(l, "+") + toNum(r, "+") : toNum(l, "-") - toNum(r, "-"); } else return l; }
  }
  function mul(toks, p) {
    let l = un(toks, p);
    for (;;) { const t = toks[p.i]; if (t === "*" || t === "/") { p.i++; const r = un(toks, p); if (t === "/" && toNum(r, "/") === 0) throw new LogoError("/ doesn't like 0 as input"); l = t === "*" ? toNum(l, "*") * toNum(r, "*") : toNum(l, "/") / toNum(r, "/"); } else return l; }
  }
  function un(toks, p) { if (toks[p.i] === "-") { p.i++; return -toNum(un(toks, p), "-"); } return primary(toks, p); }
  function primary(toks, p) {
    const t = toks[p.i++];
    if (t === undefined || t === "\n") throw new LogoError("Not enough inputs");
    if (Array.isArray(t)) return t;
    if (t === "(") {
      const nm = toks[p.i];
      if (typeof nm === "string" && !isNum(nm) && (procs.has(nm.toLowerCase()) || ARITY[nm.toLowerCase()] !== undefined) && !"+-*/=<>".includes(nm)) {
        p.i++; const args = [];
        while (toks[p.i] !== ")" && toks[p.i] !== undefined) { if (toks[p.i] === "\n") { p.i++; continue; } args.push(expr(toks, p)); }
        if (toks[p.i] !== ")") throw new LogoError("Missing )"); p.i++;
        return call(nm.toLowerCase(), args);
      }
      const v = expr(toks, p); if (toks[p.i] !== ")") throw new LogoError("Missing )"); p.i++; return v;
    }
    if (typeof t === "string") {
      if (t[0] === '"') return t.slice(1);
      if (t[0] === ":") return getVar(t.slice(1).toLowerCase());
      if (t === "?") return getVar("?");
      if (isNum(t)) return Number(t);
      const name = t.toLowerCase();
      if (name === "true" || name === "false") return name;
      const n = procs.has(name) ? procs.get(name).params.length : ARITY[name];
      if (n === undefined) throw new LogoError(`I don't know how to ${t}`);
      const args = []; for (let k = 0; k < n; k++) { if (toks[p.i] === undefined || toks[p.i] === "\n" || toks[p.i] === ")") throw new LogoError(`Not enough inputs to ${t}`); args.push(expr(toks, p)); }
      return call(name, args);
    }
    throw new LogoError("Unexpected " + show(t));
  }

  function runList(list, { loop = false } = {}) { const toks = Array.isArray(list) ? list : tokenize(String(list)); return execToks(toks); }
  function execToks(toks) {
    const p = { i: 0 };
    while (p.i < toks.length) {
      if (toks[p.i] === "\n") { p.i++; continue; }
      stepCheck();
      const v = expr(toks, p);
      if (v !== undefined) throw new LogoError(`You don't say what to do with ${showTop(v)}`);
    }
  }
  function callProc(pr, args) {
    if (frames.length > 400) throw new LogoError("Too many nested procedure calls (recursion went too deep)");
    const f = new Map(); pr.params.forEach((n, k) => f.set(n, args[k]));
    frames.push(f);
    try { execToks(pr.body); } catch (e) { if (e instanceof OutputEx) return e.v; if (e instanceof StopEx) return undefined; throw e; } finally { frames.pop(); }
    return undefined;
  }
  const fl = (v) => (Array.isArray(v) ? v : [...String(v)]);
  const L = (fn) => fn;
  const B = {
    fd: (d) => { const n = toNum(d, "fd"); move(x + n * Math.sin(rad(heading)), y + n * Math.cos(rad(heading))); },
    bk: (d) => { const n = toNum(d, "bk"); move(x - n * Math.sin(rad(heading)), y - n * Math.cos(rad(heading))); },
    lt: (d) => { heading = (((heading - toNum(d, "lt")) % 360) + 360) % 360; push({ t: "turtle", x, y, h: heading, show: shown }); },
    rt: (d) => { heading = (((heading + toNum(d, "rt")) % 360) + 360) % 360; push({ t: "turtle", x, y, h: heading, show: shown }); },
    pu: () => { pen = false; }, pd: () => { pen = true; },
    home: () => { move(0, 0); heading = 0; push({ t: "turtle", x, y, h: heading, show: shown }); },
    cs: () => { ops.length = 0; x = 0; y = 0; heading = 0; push({ t: "clear" }); push({ t: "turtle", x, y, h: 0, show: shown }); }, clean: () => { push({ t: "clear" }); },
    setpos: (l) => { if (!Array.isArray(l) || l.length < 2) throw new LogoError("setpos needs a list like [10 20]"); move(toNum(l[0], "setpos"), toNum(l[1], "setpos")); },
    setxy: (a, b) => move(toNum(a, "setxy"), toNum(b, "setxy")), setx: (a) => move(toNum(a, "setx"), y), sety: (b) => move(x, toNum(b, "sety")),
    seth: (d) => { heading = (((toNum(d, "seth")) % 360) + 360) % 360; push({ t: "turtle", x, y, h: heading, show: shown }); },
    setpc: (c) => { color = toColor(c); }, setpensize: (s) => { size = Array.isArray(s) ? toNum(s[0], "setpensize") : toNum(s, "setpensize"); }, setbg: (c) => { bg = toColor(c); push({ t: "bg", c: bg }); },
    ht: () => { shown = false; push({ t: "turtle", x, y, h: heading, show: false }); }, st: () => { shown = true; push({ t: "turtle", x, y, h: heading, show: true }); },
    dot: (l) => { push({ t: "dot", x, y, c: color, w: size }); },
    label: (t) => push({ t: "text", x, y, s: showTop(t), c: color }),
    arc: (angle, r) => { const a = toNum(angle, "arc"), rr = toNum(r, "arc"); const n = Math.max(2, Math.ceil(Math.abs(a) / 6)); const start = rad(heading); const cx = x, cy = y; const pts = []; for (let k = 0; k <= n; k++) { const th = start + rad((a * k) / n); pts.push([cx + rr * Math.sin(th), cy + rr * Math.cos(th)]); } const save = [x, y]; if (pen) for (let k = 1; k < pts.length; k++) push({ t: "l", x1: pts[k - 1][0], y1: pts[k - 1][1], x2: pts[k][0], y2: pts[k][1], c: color, w: size }); if (recording) pts.forEach((q) => recording.push(q)); void save; },
    circle: (r) => { const rr = toNum(r, "circle"); B.arc(360, rr); },
    wait: () => {}, fill: () => {},
    filled: (c, list) => { const col = toColor(c); const path = [[x, y]]; const was = recording; recording = path; const wasPen = pen; try { runList(list); } finally { recording = was; } void wasPen; push({ t: "poly", pts: path, c: col }); },
    repeat: (n, list) => { const k = Math.trunc(toNum(n, "repeat")); for (let i = 1; i <= k; i++) { repcount.push(i); try { runList(list); } finally { repcount.pop(); } } },
    if: (c, list) => { if (truthy(c)) return runListValue(list); },
    ifelse: (c, a, b) => runListValue(truthy(c) ? a : b),
    test: (c) => { lastTest = truthy(c); }, iftrue: (l) => { if (lastTest === true) runList(l); }, iffalse: (l) => { if (lastTest === false) runList(l); },
    make: (n, v) => setVar(String(n).toLowerCase(), v), name: (v, n) => setVar(String(n).toLowerCase(), v), local: (n) => { for (const nm of fl(n)) frames[frames.length - 1].set(String(nm).toLowerCase(), 0); },
    thing: (n) => getVar(String(n).toLowerCase()),
    print: (v) => out(showTop(v) + "\n"), show: (v) => out(show(v) + "\n"), type: (v) => out(showTop(v)),
    output: (v) => { throw new OutputEx(v); }, stop: () => { throw new StopEx(); }, bye: () => { throw new StopEx(); },
    for: (spec, list) => {
      if (!Array.isArray(spec) || spec.length < 3) throw new LogoError("for needs a list like [i 1 10]");
      const name = String(spec[0]).toLowerCase(); const sub = (v) => (Array.isArray(v) ? v : expr([v], { i: 0 }));
      const from = toNum(evalWord(spec[1]), "for"), to = toNum(evalWord(spec[2]), "for"), step = spec[3] !== undefined ? toNum(evalWord(spec[3]), "for") : from <= to ? 1 : -1;
      if (!step) throw new LogoError("for: the step cannot be 0"); void sub;
      const f = new Map(); frames.push(f);
      try { for (let v = from; step > 0 ? v <= to : v >= to; v += step) { f.set(name, v); runList(list); } } finally { frames.pop(); }
    },
    while: (c, list) => { for (;;) { const v = Array.isArray(c) ? runListValue(c) : c; if (!truthy(v)) break; stepCheck(); runList(list); if (!Array.isArray(c)) throw new LogoError("while needs a list for its test, like: while [:i < 5] [...]"); } },
    until: (c, list) => { if (!Array.isArray(c)) throw new LogoError("until needs a list for its test"); for (;;) { if (truthy(runListValue(c))) break; stepCheck(); runList(list); } },
    run: (l) => runListValue(l), do: (n, l) => { for (let i = 0; i < toNum(n, "do"); i++) runList(l); }, dowhile: () => {},
    foreach: (l, body) => { for (const v of fl(l)) { const f = new Map([["?", v]]); frames.push(f); try { runList(body); } finally { frames.pop(); } } },
    map: (body, l) => fl(l).map((v) => { frames.push(new Map([["?", v]])); try { return runListValue(body); } finally { frames.pop(); } }),
    filter: (body, l) => fl(l).filter((v) => { frames.push(new Map([["?", v]])); try { return truthy(runListValue(body)); } finally { frames.pop(); } }),
    sum: (...a) => a.reduce((t, v) => t + toNum(v, "sum"), 0), difference: (a, b) => toNum(a, "difference") - toNum(b, "difference"), product: (...a) => a.reduce((t, v) => t * toNum(v, "product"), 1),
    quotient: (a, b) => { if (toNum(b, "quotient") === 0) throw new LogoError("quotient doesn't like 0 as input"); return toNum(a, "quotient") / toNum(b, "quotient"); },
    remainder: (a, b) => { if (toNum(b, "remainder") === 0) throw new LogoError("remainder doesn't like 0 as input"); return toNum(a, "remainder") % toNum(b, "remainder"); },
    minus: (a) => -toNum(a, "minus"), power: (a, b) => Math.pow(toNum(a, "power"), toNum(b, "power")), sqrt: (a) => { if (toNum(a, "sqrt") < 0) throw new LogoError("sqrt doesn't like a negative number"); return Math.sqrt(a); },
    sin: (a) => Math.sin(rad(toNum(a, "sin"))), cos: (a) => Math.cos(rad(toNum(a, "cos"))), tan: (a) => Math.tan(rad(toNum(a, "tan"))), arctan: (a) => (Math.atan(toNum(a, "arctan")) * 180) / Math.PI,
    int: (a) => Math.trunc(toNum(a, "int")), round: (a) => Math.round(toNum(a, "round")), abs: (a) => Math.abs(toNum(a, "abs")), exp: (a) => Math.exp(toNum(a, "exp")), ln: (a) => Math.log(toNum(a, "ln")), log10: (a) => Math.log10(toNum(a, "log10")),
    random: (a) => Math.floor(Math.random() * toNum(a, "random")), pi: () => Math.PI,
    item: (n, l) => { const a = fl(l); const k = toNum(n, "item"); if (k < 1 || k > a.length) throw new LogoError(`item: ${k} is outside the list`); return a[k - 1]; },
    first: (l) => { const a = fl(l); if (!a.length) throw new LogoError("first doesn't like an empty input"); return a[0]; }, last: (l) => { const a = fl(l); if (!a.length) throw new LogoError("last doesn't like an empty input"); return a[a.length - 1]; },
    butfirst: (l) => { const a = fl(l); if (!a.length) throw new LogoError("butfirst doesn't like an empty input"); return Array.isArray(l) ? a.slice(1) : a.slice(1).join(""); },
    butlast: (l) => { const a = fl(l); if (!a.length) throw new LogoError("butlast doesn't like an empty input"); return Array.isArray(l) ? a.slice(0, -1) : a.slice(0, -1).join(""); },
    count: (l) => fl(l).filter((v) => v !== "\n").length, list: (...a) => a, fput: (v, l) => [v, ...fl(l)], lput: (v, l) => [...fl(l), v], word: (...a) => a.map(wordsOf).join(""),
    sentence: (...a) => a.flatMap((v) => (Array.isArray(v) ? v : [v])), reverse: (l) => (Array.isArray(l) ? [...l].reverse() : [...String(l)].reverse().join("")),
    emptyp: (v) => bool(Array.isArray(v) ? v.length === 0 : String(v) === ""), listp: (v) => bool(Array.isArray(v)), wordp: (v) => bool(!Array.isArray(v)), numberp: (v) => bool(typeof v === "number" || isNum(String(v))),
    memberp: (v, l) => bool(fl(l).some((x) => eq(x, v))), equalp: (a, b) => bool(eq(a, b)), notequalp: (a, b) => bool(!eq(a, b)), lessp: (a, b) => bool(toNum(a, "lessp") < toNum(b, "lessp")), greaterp: (a, b) => bool(toNum(a, "greaterp") > toNum(b, "greaterp")),
    and: (a, b) => bool(truthy(a) && truthy(b)), or: (a, b) => bool(truthy(a) || truthy(b)), not: (a) => bool(!truthy(a)),
    pos: () => [x, y], xcor: () => x, ycor: () => y, heading: () => heading, towards: (l) => { const dx = toNum(l[0], "towards") - x, dy = toNum(l[1], "towards") - y; return (((Math.atan2(dx, dy) * 180) / Math.PI) + 360) % 360; },
    ascii: (c) => String(c).codePointAt(0), char: (n) => String.fromCodePoint(toNum(n, "char")), uppercase: (s) => String(s).toUpperCase(), lowercase: (s) => String(s).toLowerCase(),
    pencolor: () => color, pensize: () => size, pendownp: () => bool(pen), shownp: () => bool(shown), tostring: (v) => showTop(v),
    readword: () => "", readlist: () => [], repcount: () => (repcount.length ? repcount[repcount.length - 1] : -1), "#": () => repcount[repcount.length - 1], ignore: () => {},
    array: (n) => new Array(Math.trunc(toNum(n, "array"))).fill(0), setitem: (n, a, v) => { a[toNum(n, "setitem") - 1] = v; },
  };
  function evalWord(w) { if (Array.isArray(w)) return w; return expr([w], { i: 0 }); }
  function runListValue(l) {
    const toks = Array.isArray(l) ? l : tokenize(String(l)); const p = { i: 0 }; let last;
    while (p.i < toks.length) { if (toks[p.i] === "\n") { p.i++; continue; } stepCheck(); last = expr(toks, p); }
    return last;
  }
  function call(name, args) {
    stepCheck();
    const pr = procs.get(name);
    if (pr) { if (args.length !== pr.params.length) throw new LogoError(`${name} needs ${pr.params.length} input${pr.params.length === 1 ? "" : "s"}, got ${args.length}`); return callProc(pr, args); }
    const key = ALIAS[name] || name;
    // the question mark in map/foreach lists
    const fn = B[key]; if (!fn) throw new LogoError(`I don't know how to ${name}`);
    return fn(...args);
  }
  // "?" reads the current element in foreach/map/filter bodies
  const origGetVar = getVar;
  void origGetVar;

  try {
    const toks = tokenize(src);
    // pull out "to ... end" definitions first
    const top = []; let i = 0;
    while (i < toks.length) {
      const t = toks[i];
      if (typeof t === "string" && t.toLowerCase() === "to") {
        const name = toks[i + 1]; if (typeof name !== "string") throw new LogoError("to needs a procedure name");
        const params = []; let j = i + 2;
        while (typeof toks[j] === "string" && toks[j][0] === ":") params.push(toks[j++].slice(1).toLowerCase());
        const body = [];
        while (j < toks.length && !(typeof toks[j] === "string" && toks[j].toLowerCase() === "end")) body.push(toks[j++]);
        if (j >= toks.length) throw new LogoError(`The procedure ${name} is missing end`);
        procs.set(name.toLowerCase(), { params, body }); i = j + 1; continue;
      }
      top.push(t); i++;
    }
    push({ t: "turtle", x: 0, y: 0, h: 0, show: true });
    execToks(top);
    return { ops, bg, error: null };
  } catch (e) {
    if (e instanceof StopEx) return { ops, bg, error: null };
    if (e instanceof OutputEx) return { ops, bg, error: "output used outside a procedure" };
    if (e instanceof LogoError) return { ops, bg, error: e.message };
    if (e instanceof RangeError) return { ops, bg, error: "recursion went too deep" };
    throw e;
  }
}

/* ---- the page that draws the result ---- */
export function logoPage({ ops, bg, title = "Logo" }) {
  const data = JSON.stringify({ ops, bg }).replace(/</g, "\\u003c").replace(/[\u2028\u2029]/g, (c) => "\\u" + c.charCodeAt(0).toString(16));
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title.replace(/[<&]/g, "")}</title>
<style>html,body{margin:0;height:100%;background:#fff}body{display:flex;flex-direction:column}canvas{flex:1;min-height:0;width:100%;display:block}
#bar{font:12px system-ui,sans-serif;padding:4px 8px;background:#f3f3f3;color:#333;display:flex;gap:8px;align-items:center;border-top:1px solid #ddd}
button{font:inherit;padding:2px 8px}</style></head><body><canvas id="c"></canvas><div id="bar"><button id="replay">Replay</button><button id="skip">Skip</button><span id="info"></span></div>
<script>
const D = ${data};
const cv = document.getElementById("c"), cx = cv.getContext("2d");
let W = 0, H = 0, bgc = D.bg, ti = 0, done = 0, raf = 0;
const pts = (x, y) => [W / 2 + x, H / 2 - y];
function fit() { const r = devicePixelRatio || 1; const b = cv.getBoundingClientRect(); W = b.width; H = b.height; cv.width = Math.max(1, b.width * r); cv.height = Math.max(1, b.height * r); cx.setTransform(r, 0, 0, r, 0, 0); redraw(done); }
function applyOp(o) {
  if (o.t === "l") { cx.strokeStyle = o.c; cx.lineWidth = o.w; cx.lineCap = "round"; cx.beginPath(); cx.moveTo(...pts(o.x1, o.y1)); cx.lineTo(...pts(o.x2, o.y2)); cx.stroke(); }
  else if (o.t === "dot") { cx.fillStyle = o.c; cx.beginPath(); cx.arc(...pts(o.x, o.y), Math.max(1, o.w), 0, 7); cx.fill(); }
  else if (o.t === "text") { cx.fillStyle = o.c; cx.font = "14px system-ui, sans-serif"; cx.fillText(o.s, ...pts(o.x, o.y)); }
  else if (o.t === "poly") { cx.fillStyle = o.c; cx.beginPath(); o.pts.forEach((p, k) => (k ? cx.lineTo(...pts(p[0], p[1])) : cx.moveTo(...pts(p[0], p[1])))); cx.closePath(); cx.fill(); }
  else if (o.t === "bg") { bgc = o.c; }
}
function clearAll() { cx.save(); cx.setTransform(1, 0, 0, 1, 0, 0); cx.fillStyle = bgc; cx.fillRect(0, 0, cv.width, cv.height); cx.restore(); }
let turtle = { x: 0, y: 0, h: 0, show: true };
function drawTurtle() {
  if (!turtle.show) return; const [px, py] = pts(turtle.x, turtle.y); const a = turtle.h * Math.PI / 180;
  cx.save(); cx.translate(px, py); cx.rotate(a); cx.fillStyle = "rgba(20,140,60,.85)"; cx.strokeStyle = "#064"; cx.lineWidth = 1;
  cx.beginPath(); cx.moveTo(0, -10); cx.lineTo(7, 8); cx.lineTo(-7, 8); cx.closePath(); cx.fill(); cx.stroke(); cx.restore();
}
let snap = null;
function redraw(n) {
  bgc = D.bg; for (let i = 0; i < n; i++) if (D.ops[i].t === "bg") { bgc = D.ops[i].c; }
  let start = 0; for (let i = 0; i < n; i++) if (D.ops[i].t === "clear") start = i;
  clearAll(); turtle = { x: 0, y: 0, h: 0, show: true };
  for (let i = 0; i < n; i++) { const o = D.ops[i]; if (o.t === "turtle") turtle = o; else if (i >= start && o.t !== "clear") applyOp(o); }
  done = n; drawTurtle();
}
function play() {
  cancelAnimationFrame(raf); done = 0; const total = D.ops.length; const per = Math.max(1, Math.ceil(total / 240));
  const tick = () => { const n = Math.min(total, done + per); if (n === done && done >= total) return; redraw(n); document.getElementById("info").textContent = n + " / " + total + " steps"; if (n < total) raf = requestAnimationFrame(tick); else document.getElementById("info").textContent = total + " steps"; };
  tick();
}
document.getElementById("replay").onclick = play;
document.getElementById("skip").onclick = () => { cancelAnimationFrame(raf); redraw(D.ops.length); document.getElementById("info").textContent = D.ops.length + " steps"; };
addEventListener("resize", fit); fit(); play();
<\/script></body></html>`;
}
