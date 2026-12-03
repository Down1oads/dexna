// Database: open a SQLite file (.db, .sqlite, .sqlite3) from your project as tables to browse with the Data
// Explorer, see the structure of, and query with SQL (changes can be saved back into the file). Any CSV or JSON
// table can also be turned into a database to ask questions of with SQL.
import { createExplorer, loadTable, toNumber, toCsv } from "./dataexplorer.js";

const MAX_ROWS = 200000;
export const DB_RE = /\.(db|sqlite|sqlite3|db3)$/i;
const q = (n) => `"${String(n).replace(/"/g, '""')}"`;
const cell = (v) => (v == null ? "" : v instanceof Uint8Array ? `<blob ${v.length} bytes>` : String(v));

let libp = null;
async function lib(A) {
  return (libp ||= (async () => {
    const base = A.cfg.libs.sqlite, { default: init } = await import(base + "sqlite3.mjs");
    return init({ print: () => {}, printErr: () => {}, locateFile: (f) => base + f });
  })().catch((e) => { libp = null; throw e; }));
}

/** Opens database bytes in memory. */
export function openBytes(sqlite3, bytes) {
  const head = new TextDecoder().decode(bytes.subarray(0, 15));
  if (bytes.length && head !== "SQLite format 3") throw new Error("That file is not a SQLite database");
  const db = new sqlite3.oo1.DB(":memory:", "c");
  if (bytes.length) {
    const p = sqlite3.wasm.allocFromTypedArray(bytes);
    const rc = sqlite3.capi.sqlite3_deserialize(db.pointer, "main", p, bytes.length, bytes.length, sqlite3.capi.SQLITE_DESERIALIZE_FREEONCLOSE | sqlite3.capi.SQLITE_DESERIALIZE_RESIZEABLE);
    db.checkRc(rc);
  }
  return db;
}
/** Statements of a script, split the way the sqlite3 command line tool does. */
export function statements(sqlite3, sql) {
  const out = []; let buf = "";
  for (const line of sql.split("\n")) { buf += line + "\n"; if (sqlite3.capi.sqlite3_complete(buf) && buf.trim()) { out.push(buf.trim()); buf = ""; } }
  if (buf.trim()) out.push(buf.trim());
  return out;
}
/** Runs a script. The last statement that returns rows gives the result. */
export function runSql(sqlite3, db, sql) {
  const t0 = performance.now(); let result = null, changed = 0, capped = false;
  for (const st of statements(sqlite3, sql)) {
    const names = [], rows = [], before = db.selectValue("SELECT total_changes()");
    db.exec({ sql: st, rowMode: "array", columnNames: names, callback: (r) => { if (rows.length >= MAX_ROWS) { capped = true; return false; } rows.push(r.map(cell)); } });
    if (names.length) result = { columns: [...names], rows };
    changed += Number(db.selectValue("SELECT total_changes()")) - Number(before);
  }
  return { result, changed, capped, ms: performance.now() - t0 };
}
/** The tables and views, with their columns and (for tables) row counts. */
export function describeDb(db) {
  const items = [];
  db.exec({ sql: "SELECT type, name, sql FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY type, name", rowMode: "object", callback: (r) => items.push({ ...r }) });
  for (const t of items) {
    t.cols = []; db.exec({ sql: `PRAGMA table_info(${q(t.name)})`, rowMode: "object", callback: (r) => t.cols.push({ ...r }) });
    try { t.count = Number(db.selectValue(`SELECT COUNT(*) FROM ${q(t.name)}`)); } catch (_) { t.count = null; }
  }
  return items;
}
/** A new database holding one table made from rows of text: numbers become INTEGER or REAL columns. */
export function dbFromTable(sqlite3, name, columns, rows) {
  const db = new sqlite3.oo1.DB(":memory:", "c");
  const kinds = columns.map((_, j) => {
    let n = 0, ints = true, any = 0;
    for (let i = 0; i < Math.min(rows.length, 5000); i++) { const s = rows[i][j]; if (s === "" || s == null) continue; any++; const x = toNumber(s); if (!Number.isNaN(x)) { n++; if (!Number.isInteger(x)) ints = false; } }
    return any && n / any >= 0.95 ? (ints ? "INTEGER" : "REAL") : "TEXT";
  });
  const seen = new Set(), names = columns.map((c, j) => { let n = String(c).trim() || `column_${j + 1}`, k = 2; const base = n; while (seen.has(n.toLowerCase())) n = `${base}_${k++}`; seen.add(n.toLowerCase()); return n; });
  db.exec(`CREATE TABLE ${q(name)} (${names.map((n, j) => `${q(n)} ${kinds[j]}`).join(", ")})`);
  db.exec("BEGIN");
  const st = db.prepare(`INSERT INTO ${q(name)} VALUES (${names.map(() => "?").join(",")})`);
  try { for (const r of rows) { st.bind(r.map((v, j) => (v === "" || v == null ? null : kinds[j] === "TEXT" ? String(v) : toNumber(v)))); st.step(); st.reset(); } } finally { st.finalize(); }
  db.exec("COMMIT");
  return db;
}

export async function showDatabase(A, path, { fromDb = null, tab = "data", sql = "", title } = {}) {
  const { h, toast } = A;
  let bytes = null;
  if (!fromDb) {
    bytes = A.assetFiles?.()[path];
    if (!bytes) return toast("That file is still loading. Try again in a moment.", "info");
  }
  let sqlite3, db;
  try { sqlite3 = await lib(A); db = fromDb ? fromDb(sqlite3) : openBytes(sqlite3, bytes); }
  catch (e) { return toast(`Could not open the database: ${e.message}`, "warn", 7000); }
  let items;
  try { items = describeDb(db); } catch (e) { try { db.close(); } catch (_) {} return toast(`Could not read the database: ${e.message}`, "warn", 7000); }
  const state = { table: items[0]?.name || null, tab, changed: false, sql: sql || (items[0] ? `SELECT * FROM ${q(items[0].name)} LIMIT 100;` : "") };
  const base = path.split("/").pop();
  const main = h("div", { class: "db-main" }), list = h("div", { class: "db-list" }), status = h("span", { class: "muted small db-status" });
  const tabs = h("div", { class: "de-tabs db-tabs" });
  const saveBtn = h("button", { class: "btn primary hidden", onclick: () => save() }, "Save changes to the file");
  let explorer = null;

  const loadItems = () => { items = describeDb(db); if (!items.find((t) => t.name === state.table)) state.table = items[0]?.name || null; };
  const renderList = () => {
    list.replaceChildren(...["table", "view"].flatMap((kind) => {
      const sel = items.filter((t) => t.type === kind); if (!sel.length) return [];
      return [h("div", { class: "lv-sec" }, kind === "table" ? "Tables" : "Views"), ...sel.map((t) => h("button", { class: "db-item" + (t.name === state.table ? " active" : ""), onclick: () => { state.table = t.name; if (state.tab === "query") state.sql = `SELECT * FROM ${q(t.name)} LIMIT 100;`; render(); } },
        h("span", {}, t.name), h("span", { class: "muted small" }, t.count == null ? "" : t.count.toLocaleString())))];
    }));
    if (!items.length) list.append(h("div", { class: "muted small pad" }, "This database has no tables yet. Use the Query tab to create one."));
  };
  const renderTabs = () => {
    tabs.replaceChildren(...[["data", "Data"], ["structure", "Structure"], ["query", "Query"]].map(([k, l]) => h("button", { class: "de-tab" + (state.tab === k ? " active" : ""), onclick: () => { state.tab = k; render(); } }, l)));
  };
  const withExplorer = (columns, rows, name, capped = false) => {
    explorer = createExplorer(A, { columns, rows, name, capped });
    return explorer.el;
  };
  function dataView() {
    const t = items.find((x) => x.name === state.table);
    if (!t) return h("div", { class: "muted pad" }, "Pick a table on the left.");
    let r; try { r = runSql(sqlite3, db, `SELECT * FROM ${q(t.name)} LIMIT ${MAX_ROWS};`); } catch (e) { return h("div", { class: "lv-err pad" }, e.message); }
    if (!r.result) return h("div", { class: "muted pad" }, "Nothing to show.");
    status.textContent = `${t.type} ${t.name}${r.capped ? `, the first ${MAX_ROWS.toLocaleString()} rows` : ""}`;
    return withExplorer(r.result.columns, r.result.rows, `${base.replace(/\.[^.]+$/, "")}-${t.name}`, r.capped);
  }
  function structureView() {
    const t = items.find((x) => x.name === state.table);
    if (!t) return h("div", { class: "muted pad" }, "Pick a table on the left.");
    const idx = [], fks = [];
    try { db.exec({ sql: `PRAGMA index_list(${q(t.name)})`, rowMode: "object", callback: (r) => idx.push({ ...r }) }); db.exec({ sql: `PRAGMA foreign_key_list(${q(t.name)})`, rowMode: "object", callback: (r) => fks.push({ ...r }) }); } catch (_) {}
    const row = (cells, head) => h("tr", {}, ...cells.map((c) => h(head ? "th" : "td", {}, c)));
    return h("div", { class: "db-structure" },
      h("div", { class: "de-sub" }, `${t.name}, ${t.cols.length} columns${t.count != null ? `, ${t.count.toLocaleString()} rows` : ""}`),
      h("table", { class: "db-table" }, row(["Column", "Type", "Not null", "Default", "Key"], true), ...t.cols.map((c) => row([c.name, c.type || "", c.notnull ? "yes" : "", c.dflt_value ?? "", c.pk ? `primary ${c.pk}` : ""]))),
      fks.length ? h("div", {}, h("div", { class: "de-sub" }, "Links to other tables"), h("table", { class: "db-table" }, row(["Column", "Points to"], true), ...fks.map((f) => row([f.from, `${f.table}.${f.to || ""}`])))) : null,
      idx.length ? h("div", {}, h("div", { class: "de-sub" }, "Indexes"), h("table", { class: "db-table" }, row(["Name", "Unique"], true), ...idx.map((i) => row([i.name, i.unique ? "yes" : ""])))) : null,
      h("div", { class: "de-sub" }, "How it was made"), h("pre", { class: "db-sql" }, t.sql || ""));
  }
  function queryView() {
    const box = h("textarea", { class: "db-sqlbox", spellcheck: "false", rows: 5, placeholder: "SELECT * FROM table LIMIT 100;" }); box.value = state.sql;
    const out = h("div", { class: "db-result" }), msg = h("span", { class: "small db-msg" });
    const saveCsv = h("button", { class: "btn sm hidden", title: "Save the result as a CSV file in your project", onclick: () => { const cols = explorer?.columns, rows = explorer?.view(); if (!cols) return; const p = `${base.replace(/\.[^.]+$/, "")}-query.csv`; let n = 2, name = p; while (A.currentFiles()[name] != null) name = p.replace(/\.csv$/, `-${n++}.csv`); A.writeFiles({ [name]: toCsv(cols, rows) }); toast(`Saved ${name} in your project`, "ok"); } }, "Save result as CSV");
    const go = () => {
      state.sql = box.value; msg.className = "small db-msg"; msg.textContent = "Running…";
      try {
        const r = runSql(sqlite3, db, box.value);
        if (r.changed) { state.changed = true; loadItems(); renderList(); }
        saveBtn.classList.toggle("hidden", !state.changed);
        if (r.result) { out.replaceChildren(withExplorer(r.result.columns, r.result.rows, `${base}-query`, r.capped)); saveCsv.classList.remove("hidden"); msg.textContent = `${r.result.rows.length.toLocaleString()} row${r.result.rows.length === 1 ? "" : "s"} in ${r.ms < 10 ? r.ms.toFixed(1) : Math.round(r.ms)} ms${r.changed ? `, ${r.changed} changed` : ""}`; }
        else { out.replaceChildren(h("div", { class: "muted pad" }, r.changed ? `Done. ${r.changed} row${r.changed === 1 ? "" : "s"} changed. Press Save changes to keep it in the file.` : "Done, with no rows to show.")); saveCsv.classList.add("hidden"); explorer = null; msg.textContent = `${Math.round(r.ms)} ms`; }
      } catch (e) { msg.className = "small db-msg lv-err"; msg.textContent = String(e.message).replace(/^SQLITE_\w+: sqlite3 result code \d+: /, ""); }
    };
    box.addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); go(); } else if (e.key === "Tab" && !e.shiftKey) { e.preventDefault(); const s = box.selectionStart; box.setRangeText("  ", s, box.selectionEnd, "end"); } });
    setTimeout(() => { if (state.autorun) { state.autorun = false; go(); } }, 0);
    return h("div", { class: "db-query" }, box, h("div", { class: "db-qbar" }, h("button", { class: "btn primary sm", onclick: go }, "Run (Ctrl+Enter)"), saveCsv, msg), out);
  }
  function render() {
    explorer = null; renderList(); renderTabs(); status.textContent = "";
    main.replaceChildren(state.tab === "data" ? dataView() : state.tab === "structure" ? structureView() : queryView());
  }
  async function save() {
    if (fromDb) { // a database made from a table: it becomes a file in the project
      let p = path, n = 2; while (A.assetFiles()[p]) p = path.replace(/(\.[^.]+)$/, `-${n++}$1`);
      path = p;
    }
    const out = sqlite3.capi.sqlite3_js_db_export(db.pointer);
    await A.addAssets({ [path]: out });
    state.changed = false; saveBtn.classList.add("hidden"); toast(`Saved ${path}`, "ok");
  }

  const body = h("div", { class: "db-body" }, h("div", { class: "db-side" }, list), h("div", { class: "db-right" }, tabs, main));
  A.openModal(h("div", { class: "modal db-modal" },
    h("div", { class: "modal-head" }, title || `Database: ${path}`, h("span", { class: "muted small" }, `  ${items.filter((i) => i.type === "table").length} tables`)),
    h("div", { class: "modal-body db-bodywrap" }, body),
    h("div", { class: "modal-foot" }, status, saveBtn,
      h("button", { class: "btn", onclick: () => { const out = sqlite3.capi.sqlite3_js_db_export(db.pointer); A.downloadBlob(new Blob([out], { type: "application/vnd.sqlite3" }), base); } }, "Download"),
      h("button", { class: "btn primary", onclick: () => A.closeModal() }, "Close"))),
  () => { try { db.close(); } catch (_) {} });
  if (fromDb) { state.changed = true; saveBtn.classList.remove("hidden"); saveBtn.textContent = "Save as a database file in the project"; }
  if (tab === "query" && sql) state.autorun = true;
  render();
}

/** Turns a CSV, TSV, JSON or JSON Lines file of the project into a database you can query with SQL. */
export async function queryTable(A, path = A.currentPath()) {
  const { toast } = A;
  if (!path || !/\.(csv|tsv|json|jsonl|ndjson|geojson)$/i.test(path)) return toast("Open a CSV, TSV, JSON or JSON Lines file first", "info");
  const loaded = loadTable(A.textOf(path) || "", path);
  if (loaded.error) return toast(loaded.error, "warn", 6000);
  let rows = loaded.rows; if (rows.length > MAX_ROWS) rows = rows.slice(0, MAX_ROWS);
  const stem = path.split("/").pop().replace(/\.[^.]+$/, ""), table = stem.replace(/[^A-Za-z0-9_]+/g, "_").replace(/^(\d)/, "t$1") || "data";
  const dir = path.includes("/") ? path.slice(0, path.lastIndexOf("/") + 1) : "";
  return showDatabase(A, `${dir}${stem}.db`, {
    fromDb: (sqlite3) => dbFromTable(sqlite3, table, loaded.columns, rows),
    tab: "query", sql: `SELECT * FROM ${q(table)} LIMIT 100;`, title: `Query ${path.split("/").pop()} with SQL`,
  });
}
