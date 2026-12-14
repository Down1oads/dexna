// Edit as Table: open a CSV or TSV file as a grid you can type into. Add, delete, duplicate and move rows and
// columns, sort by a column, filter rows, paste a block copied from a spreadsheet, undo and redo, and save the
// result back into the file with the right quoting. (The Data Explorer is for looking at data; this is for changing it.)
import { parseCsv } from "./plus.js";

const MAX_CELLS = 120000;

/** Text to rows. Picks the separator from the file name, or by counting in the first line. */
export function readTable(text, path) {
  const ext = (path.split(".").pop() || "").toLowerCase();
  const first = text.split(/\r?\n/, 1)[0] || "";
  const sep = ext === "tsv" || ext === "tab" ? "\t" : [",", ";", "\t"].map((s) => [s, first.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = parseCsv(text, sep);
  const width = Math.max(1, ...rows.map((r) => r.length));
  return { rows: rows.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? "")), sep, eol: /\r\n/.test(text) ? "\r\n" : "\n", finalNewline: /\n$/.test(text) };
}
/** Rows back to text. Cells are quoted only when they have to be. */
export function writeTable(rows, { sep = ",", eol = "\n", finalNewline = true } = {}) {
  const cell = (c) => (c.includes(sep) || /["\n\r]/.test(c) || /^\s|\s$/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c);
  // drop empty trailing columns only if every row has them empty? No: keep the shape the user sees.
  return rows.map((r) => r.map(cell).join(sep)).join(eol) + (finalNewline ? eol : "");
}
const isNum = (s) => s.trim() !== "" && Number.isFinite(Number(s.replace(/,/g, "")));
/** Sort rows by a column: numbers by value when the column is numeric, else text in natural order. */
export function sortRows(rows, col, dir = 1) {
  const numeric = rows.every((r) => r[col].trim() === "" || isNum(r[col]));
  const coll = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
  return [...rows].sort((a, b) => {
    const x = a[col], y = b[col];
    if (x.trim() === "" && y.trim() !== "") return 1; if (y.trim() === "" && x.trim() !== "") return -1;
    return dir * (numeric ? Number(x.replace(/,/g, "")) - Number(y.replace(/,/g, "")) : coll.compare(x, y));
  });
}
/** Turn text copied from a spreadsheet (tabs and newlines) into a block of cells. */
export const blockOf = (text) => text.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n").map((l) => l.split("\t"));
export function colName(i) { let n = i + 1, s = ""; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; }

export function createTableEdit(A) {
  const { h, toast } = A;
  function open(path = A.currentPath()) {
    if (!path || !/\.(csv|tsv|tab)$/i.test(path)) return toast("Open a CSV or TSV file first", "info");
    const src = readTable(A.textOf(path) || "", path);
    if (!src.rows.length) src.rows = [[""]];
    if (src.rows.length * src.rows[0].length > MAX_CELLS) return toast("That table is too big to edit as a grid. Use Open in Data Explorer to look at it, or edit the text.", "warn", 7000);
    let rows = src.rows, header = true, filter = "", cur = { r: 0, c: 0 }, dirty = false;
    const undo = [], redo = [];
    const snap = () => rows.map((r) => [...r]);
    const remember = () => { undo.push(snap()); if (undo.length > 100) undo.shift(); redo.length = 0; dirty = true; };
    const status = h("span", { class: "muted small te-status" });
    const touch = () => { status.title = dirty ? "Unsaved changes" : ""; };
    const filterIn = h("input", { class: "te-filter", placeholder: "Filter rows…", spellcheck: "false", oninput: () => { filter = filterIn.value.toLowerCase(); draw(); } });
    const headerCb = h("input", { type: "checkbox", checked: true, onchange: () => { header = headerCb.checked; draw(); } });
    const table = h("table", { class: "te-table" }), wrap = h("div", { class: "te-wrap" }, table);
    const cells = new Map();

    const nCols = () => rows[0].length;
    const clampCur = () => { cur.r = Math.max(0, Math.min(rows.length - 1, cur.r)); cur.c = Math.max(0, Math.min(nCols() - 1, cur.c)); };
    const focusCell = (r, c) => { cur = { r, c }; clampCur(); const el = cells.get(cur.r + ":" + cur.c); if (el) { el.focus(); el.select?.(); } else draw(true); };

    function stats() {
      const col = rows.slice(header ? 1 : 0).map((r) => r[cur.c]).filter((x) => x.trim() !== "");
      const nums = col.filter(isNum).map((x) => Number(x.replace(/,/g, "")));
      const sum = nums.reduce((a, b) => a + b, 0);
      status.textContent = (dirty ? "Unsaved. " : "") + `${rows.length - (header ? 1 : 0)} rows, ${nCols()} columns` + (nums.length ? ` | column ${colName(cur.c)}: sum ${+sum.toFixed(6)}, average ${+(sum / nums.length).toFixed(6)}, min ${Math.min(...nums)}, max ${Math.max(...nums)}` : "");
    }
    function draw(refocus = false) {
      cells.clear();
      const head = h("tr", {}, h("th", { class: "te-corner" }, ""), ...Array.from({ length: nCols() }, (_, c) => h("th", { class: "te-colh" + (c === cur.c ? " on" : ""), title: "Click to select this column", onclick: () => { cur.c = c; draw(); } }, colName(c))));
      const body = [];
      rows.forEach((row, r) => {
        if (filter && !(header && r === 0) && !row.some((x) => x.toLowerCase().includes(filter))) return;
        const tds = row.map((val, c) => {
          const inp = h("input", { class: "te-cell" + (header && r === 0 ? " te-head" : ""), value: val, spellcheck: "false",
            onfocus: () => { cur = { r, c }; markCurrent(); stats(); },
            oninput: () => { if (!inp._saved) { remember(); inp._saved = true; } rows[r][c] = inp.value; },
            onchange: () => { inp._saved = false; },
            onkeydown: (e) => keys(e, r, c, inp),
            onpaste: (e) => paste(e, r, c) });
          cells.set(r + ":" + c, inp);
          return h("td", { class: r === cur.r && c === cur.c ? "cur" : "" }, inp);
        });
        body.push(h("tr", { class: r === cur.r ? "cur" : "" }, h("th", { class: "te-rowh" + (r === cur.r ? " on" : ""), title: "Click to select this row", onclick: () => { cur.r = r; draw(); } }, header && r === 0 ? "H" : String(r + (header ? 0 : 1))), ...tds));
      });
      table.replaceChildren(h("thead", {}, head), h("tbody", {}, ...body));
      stats();
      if (refocus) cells.get(cur.r + ":" + cur.c)?.focus();
    }
    function markCurrent() {
      for (const el of table.querySelectorAll("td.cur, tr.cur, .te-colh.on, .te-rowh.on")) el.classList.remove("cur", "on");
      const el = cells.get(cur.r + ":" + cur.c); if (!el) return;
      el.parentElement.classList.add("cur"); el.closest("tr").classList.add("cur");
      const cols = table.querySelectorAll(".te-colh"); cols[cur.c]?.classList.add("on");
      el.closest("tr").querySelector(".te-rowh")?.classList.add("on");
    }
    function keys(e, r, c, inp) {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? doRedo() : doUndo(); return; }
      if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); doRedo(); return; }
      if (mod && e.key.toLowerCase() === "s") { e.preventDefault(); save(); return; }
      if (e.key === "Enter") { e.preventDefault(); if (r + 1 >= rows.length && !e.shiftKey) { addRow(1); return; } focusCell(r + (e.shiftKey ? -1 : 1), c); return; }
      if (e.key === "ArrowDown" || (e.key === "ArrowUp")) { e.preventDefault(); focusCell(r + (e.key === "ArrowDown" ? 1 : -1), c); return; }
      if (e.key === "ArrowRight" && inp.selectionStart === inp.value.length && inp.selectionEnd === inp.value.length) { e.preventDefault(); focusCell(r, c + 1); return; }
      if (e.key === "ArrowLeft" && inp.selectionStart === 0 && inp.selectionEnd === 0) { e.preventDefault(); focusCell(r, c - 1); return; }
      if (e.key === "Tab" && !e.shiftKey && c === nCols() - 1 && r === rows.length - 1) { e.preventDefault(); addRow(1); focusCell(rows.length - 1, 0); return; }
    }
    function paste(e, r, c) {
      const t = e.clipboardData?.getData("text") || "";
      if (!/[\t\n]/.test(t.replace(/\n$/, ""))) return;
      e.preventDefault(); remember();
      const block = blockOf(t);
      for (let i = 0; i < block.length; i++) {
        if (r + i >= rows.length) rows.push(Array.from({ length: nCols() }, () => ""));
        for (let j = 0; j < block[i].length; j++) { if (c + j >= nCols()) for (const row of rows) row.push(""); rows[r + i][c + j] = block[i][j]; }
      }
      draw(true); toast(`Pasted ${block.length} row${block.length === 1 ? "" : "s"}`, "ok", 1800);
    }
    const doUndo = () => { if (!undo.length) return; redo.push(snap()); rows = undo.pop(); clampCur(); draw(true); };
    const doRedo = () => { if (!redo.length) return; undo.push(snap()); rows = redo.pop(); clampCur(); draw(true); };
    const blank = () => Array.from({ length: nCols() }, () => "");
    function addRow(delta) { remember(); let at = delta > 0 ? cur.r + 1 : cur.r; if (header && at < 1) at = 1; rows.splice(at, 0, blank()); cur.r = at; draw(true); }
    const delRow = () => { if (rows.length <= 1) return toast("A table needs at least one row", "info"); remember(); rows.splice(cur.r, 1); clampCur(); draw(true); };
    const dupRow = () => { remember(); rows.splice(cur.r + 1, 0, [...rows[cur.r]]); cur.r++; draw(true); };
    const moveRow = (d) => { const to = cur.r + d; if (to < 0 || to >= rows.length) return; remember(); [rows[cur.r], rows[to]] = [rows[to], rows[cur.r]]; cur.r = to; draw(true); };
    const addCol = (d) => { remember(); const at = d > 0 ? cur.c + 1 : cur.c; rows.forEach((row, i) => row.splice(at, 0, header && i === 0 ? `Column ${nCols() + 1}` : "")); cur.c = at; draw(true); };
    const delCol = () => { if (nCols() <= 1) return toast("A table needs at least one column", "info"); remember(); rows.forEach((row) => row.splice(cur.c, 1)); clampCur(); draw(true); };
    const moveCol = (d) => { const to = cur.c + d; if (to < 0 || to >= nCols()) return; remember(); rows.forEach((row) => { [row[cur.c], row[to]] = [row[to], row[cur.c]]; }); cur.c = to; draw(true); };
    const sortBy = (dir) => { remember(); const head = header ? [rows[0]] : [], body = header ? rows.slice(1) : rows; rows = [...head, ...sortRows(body, cur.c, dir)]; draw(true); };
    const dedupe = () => { remember(); const seen = new Set(); const before = rows.length; rows = rows.filter((r, i) => { if (header && i === 0) return true; const k = JSON.stringify(r); if (seen.has(k)) return false; seen.add(k); return true; }); clampCur(); draw(true); toast(before === rows.length ? "No duplicate rows" : `Removed ${before - rows.length} duplicate row${before - rows.length === 1 ? "" : "s"}`, "ok", 2200); };
    const trimAll = () => { remember(); rows = rows.map((r) => r.map((x) => x.trim())); draw(true); };
    const transpose = () => { remember(); rows = rows[0].map((_, c) => rows.map((r) => r[c])); clampCur(); draw(true); };
    async function save() {
      const text = writeTable(rows, src);
      await A.writeFiles({ [path]: text }); dirty = false;
      toast(`Saved ${path}`, "ok", 1800);
    }
    const btn = (label, title, fn) => h("button", { class: "btn sm", title, onclick: fn }, label);
    const tools = h("div", { class: "te-tools" },
      btn("Row above", "Insert an empty row above the current one", () => addRow(-1)), btn("Row below", "Insert an empty row below (Enter in the last row does this too)", () => addRow(1)), btn("Duplicate row", "Copy the current row just below it", dupRow), btn("Delete row", "Remove the current row", delRow),
      btn("Up", "Move the current row up", () => moveRow(-1)), btn("Down", "Move the current row down", () => moveRow(1)), h("span", { class: "te-sep" }),
      btn("Column left", "Insert an empty column to the left", () => addCol(-1)), btn("Column right", "Insert an empty column to the right", () => addCol(1)), btn("Delete column", "Remove the current column", delCol),
      btn("<", "Move the current column left", () => moveCol(-1)), btn(">", "Move the current column right", () => moveCol(1)), h("span", { class: "te-sep" }),
      btn("Sort A-Z", "Sort the rows by the current column (numbers by value)", () => sortBy(1)), btn("Sort Z-A", "Sort the rows by the current column, largest or last first", () => sortBy(-1)), btn("Remove duplicates", "Delete rows that are exact copies of an earlier row", dedupe), btn("Trim spaces", "Remove spaces at the start and end of every cell", trimAll), btn("Transpose", "Swap rows and columns", transpose), h("span", { class: "te-sep" }),
      btn("Undo", "Ctrl+Z", doUndo), btn("Redo", "Ctrl+Shift+Z", doRedo));
    const close = () => { if (dirty && !confirm("Close without saving your changes to the table?")) return; A.closeModal(); };
    A.openModal(h("div", { class: "modal te-modal" },
      h("div", { class: "modal-head" }, `Edit as table: ${path}`),
      h("div", { class: "modal-body te-body" }, tools, h("div", { class: "te-row" }, h("label", { class: "te-hl" }, headerCb, " First row is a header"), filterIn, status), wrap),
      h("div", { class: "modal-foot" }, h("span", { class: "muted small rp-hint" }, "Enter moves down, Tab moves right, arrow keys move between cells, and you can paste a block from a spreadsheet. Ctrl+S saves."),
        h("button", { class: "btn", onclick: close }, "Close"), h("button", { class: "btn primary", onclick: async () => { await save(); A.closeModal(); } }, "Save and close"), h("button", { class: "btn", onclick: save }, "Save"))));
    draw(); focusCell(header && rows.length > 1 ? 1 : 0, 0);
  }
  return { open, commands: [{ id: "table-edit", label: "Edit as Table (CSV, TSV)…", cat: "View", run: () => open() }] };
}
