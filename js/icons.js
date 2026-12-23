// Dexna's own icon set: small hand-drawn SVGs on a 16×16 grid, drawn with currentColor.
const P = {
  play: '<path d="M5 3.5v9l7-4.5z" fill="currentColor" stroke="none"/>',
  bug: '<rect x="5" y="5" width="6" height="8" rx="3"/><path d="M8 5V3.5M6 4l-1-1.5M10 4l1-1.5M5 8H2.5M11 8h2.5M5 11l-2 1.5M11 11l2 1.5M8 7v6"/>',
  stop: '<rect x="4" y="4" width="8" height="8" rx="1.5" fill="currentColor" stroke="none"/>',
  continue: '<path d="M4 3.5v9" /><path d="M7 3.5v9l6-4.5z" fill="currentColor" stroke="none"/>',
  stepOver: '<path d="M3 9a5 5 0 0 1 9.5-2"/><path d="M13 3.5V7H9.5"/><circle cx="8" cy="12.5" r="1.3" fill="currentColor" stroke="none"/>',
  stepInto: '<path d="M8 2.5v6.5"/><path d="M5 6.5L8 9.5l3-3"/><circle cx="8" cy="13" r="1.3" fill="currentColor" stroke="none"/>',
  stepOut: '<path d="M8 10V3.5"/><path d="M5 6.5L8 3.5l3 3"/><circle cx="8" cy="13" r="1.3" fill="currentColor" stroke="none"/>',
  plus: '<path d="M8 3v10M3 8h10"/>',
  split: '<rect x="2" y="2.5" width="12" height="11" rx="1.5"/><path d="M8 2.5v11"/>',
  swap: '<path d="M3 5.5h9.5M10 3l2.5 2.5L10 8M13 10.5H3.5M6 8l-2.5 2.5L6 13"/>',
  history: '<path d="M2.5 8a5.5 5.5 0 1 0 1.6-3.9M2.5 2.5v2.5H5"/><path d="M8 5v3.2l2 1.3"/>',
  clipboard: '<rect x="3.5" y="3" width="9" height="11" rx="1.2"/><path d="M6 3V2h4v1M6 7h4M6 9.5h4M6 12h2.5"/>',
  snippet: '<path d="M5.5 4 2 8l3.5 4M10.5 4 14 8l-3.5 4M9 3 7 13"/>',
  undo: '<path d="M5.5 3.5L2.5 6.5l3 3"/><path d="M2.5 6.5h7a3.5 3.5 0 0 1 0 7H7"/>',
  branch: '<circle cx="4.5" cy="3.5" r="1.5"/><circle cx="4.5" cy="12.5" r="1.5"/><circle cx="11.5" cy="5" r="1.5"/><path d="M4.5 5v6M11.5 6.5c0 3-7 2-7 4.5"/>',
  tools: '<path d="M9.5 2.5a3 3 0 0 0-2.8 4.1L2.8 10.5a1.4 1.4 0 0 0 2 2l3.9-3.9a3 3 0 0 0 4.1-2.8L11 7.5 9 7 8.5 5l1.7-1.8z"/>',
  bookmark: '<path d="M4.5 2.5h7v11L8 11l-3.5 2.5z"/>',
  todo: '<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M5 8l2 2 4-4"/>',
  zen: '<path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"/>',
  diff: '<path d="M5 2.5v7M1.5 6h7"/><path d="M8.5 12.5h6"/><path d="M11.5 2.5v4"/>',
  camera: '<path d="M2.5 5.5A1.5 1.5 0 0 1 4 4h1.5l1-1.5h3l1 1.5H12a1.5 1.5 0 0 1 1.5 1.5V12A1.5 1.5 0 0 1 12 13.5H4A1.5 1.5 0 0 1 2.5 12z"/><circle cx="8" cy="8.5" r="2.3"/>',
  pick: '<path d="M2.5 6V3a.5.5 0 0 1 .5-.5h3M10 2.5h3a.5.5 0 0 1 .5.5v3M2.5 10v3a.5.5 0 0 0 .5.5h3"/><path d="m8 8 5.8 2.1-2.5 1-1 2.5z"/>',
  eye: '<path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/>',
  terminal: '<rect x="1.5" y="2.5" width="13" height="11" rx="1.5"/><path d="M4.5 6.5 6.5 8.5l-2 2M8.5 10.5h3"/>',
  clock: '<circle cx="8" cy="8.5" r="5.5"/><path d="M8 5.5v3.2l2 1.3M6.5 1.5h3"/>',
  chart: '<path d="M2.5 13.5h11"/><path d="M4.5 11V8M7.5 11V4.5M10.5 11V6.5M13 11V9"/>',
  newFile: '<path d="M9 2H4.5A1.5 1.5 0 0 0 3 3.5v9A1.5 1.5 0 0 0 4.5 14H8"/><path d="M9 2l4 4v2"/><path d="M12 10v5M9.5 12.5h5"/>',
  newFolder: '<path d="M2 4.5A1.5 1.5 0 0 1 3.5 3H6l1.5 1.5h5A1.5 1.5 0 0 1 14 6v2"/><path d="M2 4.5v7A1.5 1.5 0 0 0 3.5 13H8"/><path d="M12 9.5v5M9.5 12h5"/>',
  more: '<circle cx="3.5" cy="8" r="1.1" fill="currentColor" stroke="none"/><circle cx="8" cy="8" r="1.1" fill="currentColor" stroke="none"/><circle cx="12.5" cy="8" r="1.1" fill="currentColor" stroke="none"/>',
  download: '<path d="M8 2.5v8M4.5 7L8 10.5 11.5 7M3 13.5h10"/>',
  upload: '<path d="M8 10.5v-8M4.5 6L8 2.5 11.5 6M3 13.5h10"/>',
  external: '<path d="M9.5 2.5h4v4"/><path d="M13.5 2.5L7.5 8.5"/><path d="M12 9.5V13a.5.5 0 0 1-.5.5H3a.5.5 0 0 1-.5-.5V4.5A.5.5 0 0 1 3 4h3.5"/>',
  chat: '<path d="M2.5 4a1.5 1.5 0 0 1 1.5-1.5h8A1.5 1.5 0 0 1 13.5 4v5.5A1.5 1.5 0 0 1 12 11H7l-3 2.5V11a1.5 1.5 0 0 1-1.5-1.5z"/>',
  send: '<path d="M2.5 8h9"/><path d="M8 4.5L11.5 8 8 11.5"/><path d="M13.5 3v10"/>',
  copy: '<rect x="5.5" y="5.5" width="8" height="8" rx="1.2"/><path d="M10.5 5.5V3.7a1.2 1.2 0 0 0-1.2-1.2H3.7a1.2 1.2 0 0 0-1.2 1.2v5.6a1.2 1.2 0 0 0 1.2 1.2h1.8"/>',
  insert: '<path d="M8 2.5v7"/><path d="M5 6.5l3 3 3-3"/><path d="M2.5 12.5h11"/>',
  trash: '<path d="M3 4.5h10"/><path d="M6.5 4.5V3h3v1.5"/><path d="M4.5 4.5l.6 8.3a1 1 0 0 0 1 .9h3.8a1 1 0 0 0 1-.9l.6-8.3"/>',
  refresh: '<path d="M13 8a5 5 0 1 1-1.5-3.5"/><path d="M13 2.5V5h-2.5"/>',
  clear: '<path d="M3 13h10"/><path d="M5.5 10.5l6-6.5 2 2-5 5.5"/><path d="M5.5 10.5L4 9l3-3.5"/>',
  maximize: '<path d="M9.5 2.5h4v4M6.5 13.5h-4v-4M13.5 2.5L9 7M2.5 13.5L7 9"/>',
  menu: '<path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11"/>',
  close: '<path d="M4 4l8 8M12 4l-8 8"/>',
  error: '<circle cx="8" cy="8" r="5.5"/><path d="M6 6l4 4M10 6l-4 4"/>',
  warning: '<path d="M8 2.5l6 10.5H2z"/><path d="M8 6.5v3"/><circle cx="8" cy="11.3" r=".6" fill="currentColor"/>',
  check: '<path d="M3 8.5l3 3 7-7"/>',
  code: '<path d="M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5"/>',
  palette: '<path d="M8 2a6 6 0 1 0 0 12c1 0 1.5-.7 1.5-1.4 0-.9-.8-1.2-.8-2 0-.7.6-1.1 1.4-1.1H12a2 2 0 0 0 2-2C14 4.5 11.3 2 8 2z"/><circle cx="5" cy="7" r=".8"/><circle cx="7.5" cy="4.8" r=".8"/><circle cx="10.5" cy="5.5" r=".8"/>',
  heart: '<path d="M8 13.5S2 10 2 6a3 3 0 0 1 6-1 3 3 0 0 1 6 1c0 4-6 7.5-6 7.5z"/>',
  user: '<circle cx="8" cy="5.5" r="2.8"/><path d="M2.8 14c.6-2.9 2.7-4.4 5.2-4.4s4.6 1.5 5.2 4.4"/>',
  chip: '<rect x="4" y="4" width="8" height="8" rx="1"/><path d="M6.5 1.5v2.5M9.5 1.5v2.5M6.5 12v2.5M9.5 12v2.5M1.5 6.5H4M1.5 9.5H4M12 6.5h2.5M12 9.5h2.5"/>',
  info: '<circle cx="8" cy="8" r="5.5"/><path d="M8 7.5v3.5"/><circle cx="8" cy="5.3" r=".6" fill="currentColor"/>',
  lock: '<rect x="3.5" y="7" width="9" height="6.5" rx="1.5"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/>',
  pin: '<path d="M6 2.5h4M7 2.5v4l-2.5 2.5h7L9 6.5v-4M8 9v4.5"/>',
  save: '<path d="M3 3.5A1 1 0 0 1 4 2.5h6.5l2.5 2.5v7.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="M5.5 2.5v3h4v-3M5 13.5V9.5h6v4"/>',
  package: '<path d="M8 2l5.5 3v6L8 14l-5.5-3V5z"/><path d="M2.5 5L8 8l5.5-3M8 8v6"/>',
  book: '<path d="M3 3.5A1.5 1.5 0 0 1 4.5 2H13v10H4.5A1.5 1.5 0 0 0 3 13.5zM3 13.5A1.5 1.5 0 0 0 4.5 15H13"/>',
  chevronRight: '<path d="M6 4l4 4-4 4"/>',
  chevronDown: '<path d="M4 6l4 4 4-4"/>',
  folder: '<path d="M2 4.5A1.5 1.5 0 0 1 3.5 3H6l1.5 1.5h5A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5z" fill="var(--folder)" stroke="var(--folder)"/>',
  folderOpen: '<path d="M2 4.5A1.5 1.5 0 0 1 3.5 3H6l1.5 1.5h5A1.5 1.5 0 0 1 14 6v.5H5L2 12z" fill="var(--folder)" stroke="var(--folder)"/><path d="M5 6.5h10l-3 6.5H2z" fill="var(--folder-light)" stroke="var(--folder-light)"/>',
  file: '<path d="M9 2H4.5A1.5 1.5 0 0 0 3 3.5v9A1.5 1.5 0 0 0 4.5 14h7a1.5 1.5 0 0 0 1.5-1.5V6z"/><path d="M9 2v4h4"/>',
  bolt: '<path d="M9 1.5L3.5 9H8l-1 5.5L12.5 7H8z" fill="currentColor" stroke="none"/>',
  circle: '<circle cx="8" cy="8" r="4.5"/>',
  dot: '<circle cx="8" cy="8" r="4" fill="currentColor" stroke="none"/>',
  arrow: '<path d="M2.5 8h9M8 4.5L11.5 8 8 11.5"/>',
  arrowLeft: '<path d="M13 8H3.5M7 4.5 3.5 8 7 11.5"/>',
  arrowRight: '<path d="M3 8h9.5M9 4.5l3.5 3.5L9 11.5"/>',
  search: '<circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5L14 14"/>',
  sun: '<circle cx="8" cy="8" r="2.8"/><path d="M8 1.6v1.7M8 12.7v1.7M1.6 8h1.7M12.7 8h1.7M3.5 3.5l1.2 1.2M11.3 11.3l1.2 1.2M3.5 12.5l1.2-1.2M11.3 4.7l1.2-1.2"/>',
  moon: '<path d="M13.4 9.6A5.6 5.6 0 0 1 6.4 2.6a5.6 5.6 0 1 0 7 7z"/>',
  settings: '<path d="M2.5 5h6M11.5 5h2M2.5 11h2M7.5 11h6"/><circle cx="10" cy="5" r="1.6"/><circle cx="6" cy="11" r="1.6"/>',
  home: '<path d="M2.5 7.5L8 3l5.5 4.5V13a.5.5 0 0 1-.5.5H9.5V10h-3v3.5H3a.5.5 0 0 1-.5-.5z"/>',
  star: '<path d="M8 2l1.8 3.9 4.2.5-3.1 2.9.8 4.2L8 11.4l-3.7 2.1.8-4.2L2 6.4l4.2-.5z"/>',
  image: '<rect x="2.5" y="3" width="11" height="10" rx="1.5"/><circle cx="6" cy="6.5" r="1.2"/><path d="M13.5 11L10 7.5 4 13"/>',
};

/** SVG markup for an icon. */
export function iconSvg(name, cls = "") {
  return `<svg class="icon ${cls}" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${P[name] || P.file}</svg>`;
}

/** Icon as a DOM element. */
export function icon(name, cls = "") {
  const t = document.createElement("template");
  t.innerHTML = iconSvg(name, cls);
  return t.content.firstChild;
}

// File-type badges: a page with a coloured tab carrying a short label.
const TYPES = {
  py: ["Py", "#3a7bd5"], pyi: ["Py", "#3a7bd5"], ipynb: ["Nb", "#e46e2e"], http: ["Ht", "#2f9e8f"], rest: ["Ht", "#2f9e8f"], md: ["M", "#6b7a99"], json: ["{}", "#c98a1b"], tour: ["To", "#2f8fd0"], tmj: ["Tm", "#4f9a2c"], tsj: ["Ts", "#4f9a2c"], csv: ["Cs", "#2f9e5b"],
  txt: ["Tx", "#7d8597"], toml: ["To", "#8a6d5a"], cfg: ["Cf", "#8a6d5a"], ini: ["In", "#8a6d5a"], html: ["<>", "#d1532c"],
  js: ["Js", "#c9a515"], ts: ["Ts", "#2f74c0"], css: ["#", "#3d6fd9"], yml: ["Y", "#b8424a"], yaml: ["Y", "#b8424a"],
  sql: ["Sq", "#4a7f9e"],
  cs: ["C#", "#68217a"], java: ["Jv", "#d9731a"], c: ["C", "#5c6bc0"], h: ["H", "#5c6bc0"], cpp: ["C+", "#00599c"], cc: ["C+", "#00599c"], hpp: ["H+", "#00599c"],
  go: ["Go", "#00a7c4"], rs: ["Rs", "#b7410e"], kt: ["Kt", "#7f52ff"], swift: ["Sw", "#f05138"], php: ["Ph", "#777bb3"], rb: ["Rb", "#cc342d"],
  pl: ["Pl", "#39457e"], dart: ["Da", "#0175c2"], scala: ["Sc", "#dc322f"], r: ["R", "#276dc3"], hs: ["Hs", "#5e5086"], ex: ["Ex", "#6e4a7e"], exs: ["Ex", "#6e4a7e"],
  pas: ["Pa", "#a0522d"], clj: ["Cj", "#5881d8"], groovy: ["Gv", "#4298b8"], ml: ["ML", "#ee6a1a"], fs: ["F#", "#378bba"], vb: ["VB", "#68217a"], erl: ["Er", "#a90533"],
  pro: ["Pr", "#e61b23"], cob: ["Cb", "#005ca5"], asm: ["As", "#6e4c13"], f95: ["Fo", "#734f96"], jl: ["Jl", "#9558b2"], zig: ["Zg", "#f7a41d"], nim: ["Nm", "#c9a227"],
  cr: ["Cr", "#2e2e2e"], adb: ["Ad", "#02a8ef"], odin: ["Od", "#3882d2"], raku: ["Rk", "#7b5ea7"], vala: ["Va", "#7239b3"], mojo: ["Mo", "#ff4c1f"], mod: ["M2", "#5a6e8c"],
  bas: ["Ba", "#2f6db5"], d: ["D", "#b03931"], lisp: ["Ls", "#3f6e9a"], f90: ["Fo", "#734f96"], m: ["M", "#438eff"], lua: ["Lu", "#3b4a9c"], mjs: ["Js", "#c9a515"], sh: ["$", "#4d8a4a"], xml: ["<>", "#8f5bb8"],
  // languages that run on the device
  bat: ["Bt", "#4b5a68"], cmd: ["Bt", "#4b5a68"], bf: ["Bf", "#2f2f2f"], ps1: ["PS", "#1f5fa8"], psm1: ["PS", "#1f5fa8"], scm: ["Sm", "#1e4aa0"], ss: ["Sm", "#1e4aa0"],
  fth: ["Fh", "#7a3e1d"], "4th": ["Fh", "#7a3e1d"], forth: ["Fh", "#7a3e1d"], prolog: ["Pr", "#e61b23"], logo: ["Lg", "#2f8f46"], lg: ["Lg", "#2f8f46"],
  awk: ["Aw", "#b0247f"], tcl: ["Tc", "#1d5a8a"], bc: ["bc", "#5b6f2e"], bf93: ["Be", "#7a3cd6"], b93: ["Be", "#7a3cd6"], befunge: ["Be", "#7a3cd6"], jq: ["jq", "#4b6a88"], ink: ["In", "#9a5a2b"], wat: ["Wa", "#654ff0"], wast: ["Wa", "#654ff0"], s65: ["65", "#3e7d3a"], a65: ["65", "#3e7d3a"], 6502: ["65", "#3e7d3a"],
  htm: ["<>", "#d1532c"], cxx: ["C+", "#00599c"], cjs: ["Js", "#c9a515"], cts: ["Ts", "#2f74c0"], mts: ["Ts", "#2f74c0"],
  // online
  carbon: ["Ca", "#3d3d3d"], hylo: ["Hy", "#0f6b8a"], hk: ["Hk", "#b5441a"], cu: ["Cu", "#5f9400"], cuh: ["Cu", "#5f9400"], cmake: ["Cm", "#064f8c"], ll: ["LL", "#2a6fa8"],
  // editing only
  jsx: ["Rx", "#1b93b5"], tsx: ["Rt", "#235a97"], vue: ["V", "#2f9e6e"], svelte: ["Sv", "#e0400a"], scss: ["Ss", "#c2537f"], sass: ["Ss", "#c2537f"], less: ["Le", "#1d365d"],
  graphql: ["Gq", "#d0008a"], gql: ["Gq", "#d0008a"], dockerfile: ["Dk", "#1d87d6"], mk: ["Mk", "#5f6f78"], proto: ["Pb", "#3b7dc4"], tf: ["Tf", "#7b42bc"], tfvars: ["Tf", "#7b42bc"], hcl: ["Tf", "#7b42bc"],
  sol: ["So", "#4a4a6a"], wgsl: ["Wg", "#005a9c"], dot: ["Gv", "#2e6f40"], gv: ["Gv", "#2e6f40"], glsl: ["Gl", "#4f7c99"], vert: ["Gl", "#4f7c99"], frag: ["Gl", "#4f7c99"], hlsl: ["Hl", "#5a4f99"], coffee: ["Co", "#6f4e37"],
  hbs: ["Hb", "#d66a20"], handlebars: ["Hb", "#d66a20"], twig: ["Tw", "#4f8f36"], pug: ["Pg", "#a86454"], liquid: ["Lq", "#3b7fc9"], mdx: ["Mx", "#c88400"], rst: ["Re", "#3a3a3a"],
  sv: ["Vl", "#5c62c5"], svh: ["Vl", "#5c62c5"], v: ["Vl", "#5c62c5"], qs: ["Q#", "#5c2d91"], bicep: ["Bi", "#3b86a8"], cypher: ["Cy", "#0079a8"], rq: ["Sp", "#0c4597"], sparql: ["Sp", "#0c4597"],
  cshtml: ["Rz", "#512bd4"], razor: ["Rz", "#512bd4"], gradle: ["Gr", "#02303a"], kts: ["Kt", "#7f52ff"], mips: ["Mi", "#8a5a2b"], s: ["Mi", "#8a5a2b"], rv: ["RV", "#283272"], fsm: ["Fa", "#5d7a1f"], chip: ["Ch", "#c2416b"], circ: ["Ci", "#1f7a6d"], tex: ["Te", "#3d6117"], nix: ["Nx", "#5277c3"],
  gitignore: ["Gi", "#d0482b"], env: ["En", "#7a7a2a"], editorconfig: ["Ec", "#6b6b6b"], lock: ["Lk", "#8a8a8a"], log: ["Lo", "#6a7888"],
};

// files that are known by their whole name: the "extension" their badge and language come from
export const NAME_EXT = { dockerfile: "dockerfile", containerfile: "dockerfile", makefile: "mk", gnumakefile: "mk", "cmakelists.txt": "cmake", ".gitignore": "gitignore", ".dockerignore": "gitignore", ".env": "env", ".editorconfig": "editorconfig", "package-lock.json": "lock", "yarn.lock": "lock", "cargo.lock": "lock" };

let fileIconStyle = "color"; // "color", "simple" (grey badges) or "none" (a plain page)
export function setFileIconStyle(style) { fileIconStyle = style; }
export function fileIconSvg(path) {
  const name = path.slice(path.lastIndexOf("/") + 1).toLowerCase();
  const ext = NAME_EXT[name] ?? name.split(".").pop();
  const t = TYPES[ext];
  if (!t || fileIconStyle === "none") return iconSvg("file", "ft");
  const label = t[0], color = fileIconStyle === "simple" ? "var(--fg-faint)" : t[1];
  const size = label.length > 1 ? 6.2 : 7.5;
  return `<svg class="icon ft" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M4.5 1.5h5L13 5v8.5A1 1 0 0 1 12 14.5H4.5a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1z" fill="var(--page)" stroke="var(--page-line)" stroke-width="1"/>
    <rect x="1.5" y="7.5" width="11" height="6.5" rx="1.3" fill="${color}"/>
    <text x="7" y="12.4" text-anchor="middle" font-family="ui-monospace,Menlo,Consolas,monospace" font-weight="700" font-size="${size}" fill="#fff">${label.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</text>
  </svg>`;
}

export function fileIcon(path) {
  const t = document.createElement("template");
  t.innerHTML = fileIconSvg(path).trim();
  return t.content.firstChild;
}
