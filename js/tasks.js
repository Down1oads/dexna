// Task runner: define tasks in .vscode/tasks.json (or tasks.json) and run them
// from the command palette, the Shell, or on save. Commands go through the
// built-in Shell, so everything the Shell can do works in a task.

export const TASK_FILES = [".vscode/tasks.json", ".dexna/tasks.json", "tasks.json"];

// JSON with comments and trailing commas, which is how tasks.json is usually written
export function parseJsonc(text) {
  let out = "", i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
      out += text.slice(i, j + 1); i = j + 1;
    } else if (c === "/" && text[i + 1] === "/") { while (i < text.length && text[i] !== "\n") i++; }
    else if (c === "/" && text[i + 1] === "*") { const e = text.indexOf("*/", i + 2); i = e < 0 ? text.length : e + 2; }
    else { out += c; i++; }
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, "$1"));
}

export function normalizeTasks(doc) {
  const list = Array.isArray(doc) ? doc : doc?.tasks;
  if (!Array.isArray(list)) throw new Error('tasks.json needs a "tasks" list');
  const seen = new Set();
  return list.map((t, i) => {
    if (!t || typeof t !== "object") throw new Error(`Task ${i + 1} is not an object`);
    const label = String(t.label ?? t.taskName ?? "").trim();
    if (!label) throw new Error(`Task ${i + 1} has no "label"`);
    if (seen.has(label)) throw new Error(`Two tasks are called "${label}"`);
    seen.add(label);
    const g = typeof t.group === "string" ? { kind: t.group } : t.group || null;
    const cmd = [t.command, ...(Array.isArray(t.args) ? t.args : [])].filter((x) => x != null).map(String).join(" ").trim();
    const type = t.type === "run" || (t.type == null && t.file && !cmd) ? "run" : "shell";
    if (type === "shell" && !cmd && !t.dependsOn) throw new Error(`Task "${label}" has no "command"`);
    if (type === "run" && !t.file) throw new Error(`Task "${label}" is a run task and needs a "file"`);
    const dep = t.dependsOn == null ? [] : [].concat(t.dependsOn).map(String);
    const on = t.runOn === "save" ? { files: [].concat(t.watch ?? t.files ?? []).map(String) } : null;
    return { label, type, command: cmd, file: t.file ? String(t.file) : "", dependsOn: dep, group: g ? { kind: g.kind, isDefault: !!g.isDefault } : null, onSave: on, detail: t.detail ? String(t.detail) : "" };
  });
}

// ${file}, ${fileBasename} and friends, as in VS Code
export function substitute(text, ctx) {
  const file = ctx.file || "";
  const base = file.split("/").pop();
  const dot = base.lastIndexOf(".");
  const vars = {
    file, fileBasename: base, fileBasenameNoExtension: dot > 0 ? base.slice(0, dot) : base,
    fileExtname: dot > 0 ? base.slice(dot) : "", fileDirname: file.includes("/") ? file.slice(0, file.lastIndexOf("/")) : ".",
    relativeFile: file, workspaceFolder: ".", workspaceFolderBasename: ctx.project || "project",
    lineNumber: String(ctx.line || 1), selectedText: ctx.selected || "",
  };
  return text.replace(/\$\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
}

export function globToRe(g) {
  const s = g.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*\*\/?/g, "\u0000").replace(/\*/g, "[^/]*").replace(/\?/g, "[^/]").replace(/\u0000/g, "(?:.*/)?");
  return new RegExp("^" + (g.includes("/") ? "" : "(?:.*/)?") + s + "$");
}

// Orders a task and everything it depends on, dependencies first. Throws on cycles and unknown names.
export function plan(tasks, label) {
  const by = new Map(tasks.map((t) => [t.label, t])), done = new Set(), path = [], order = [];
  const visit = (name) => {
    const t = by.get(name);
    if (!t) throw new Error(`There is no task called "${name}"`);
    if (path.includes(name)) throw new Error(`Tasks depend on each other in a circle: ${[...path, name].join(" > ")}`);
    if (done.has(name)) return;
    path.push(name);
    for (const d of t.dependsOn) visit(d);
    path.pop(); done.add(name); order.push(t);
  };
  visit(label);
  return order;
}

export const TEMPLATE = `{
  // Tasks you can run from the command palette (Tasks: Run Task), the Shell (task <name>)
  // or on save. "command" is a Shell command line, and && chains commands.
  "version": "2.0.0",
  "tasks": [
    {
      "label": "Run this file",
      "type": "run",
      "file": "\${file}",
      "group": { "kind": "build", "isDefault": true }
    },
    {
      "label": "Count lines",
      "type": "shell",
      "command": "wc \${file}"
    },
    {
      "label": "Build and show",
      "dependsOn": ["Count lines"],
      "command": "echo done"
    }
  ]
}
`;

export function createTasks(A, plus) {
  const { toast } = A;
  let last = null, running = false;

  const taskPath = () => TASK_FILES.find((p) => p in A.currentFiles());
  function load() {
    const p = taskPath();
    if (!p) return { path: null, tasks: [], error: null };
    try { return { path: p, tasks: normalizeTasks(parseJsonc(A.textOf(p))), error: null }; }
    catch (e) { return { path: p, tasks: [], error: e.message }; }
  }
  const ctx = () => {
    const ed = A.editor, sel = ed?.getSelection?.();
    return { file: A.currentPath() || "", project: A.project?.name, line: ed?.getPosition?.()?.lineNumber, selected: sel && !sel.isEmpty() ? ed.getModel().getValueInRange(sel) : "" };
  };

  async function one(t, c) {
    const open = () => A.showPanel("shell");
    if (t.type === "run") {
      const f = substitute(t.file, c);
      if (!(f in A.currentFiles())) { plus.say(`  ${f}: no such file`, "sh-err"); return false; }
      if (!A.isRunnable(f)) { plus.say(`  Dexna cannot run ${f}`, "sh-err"); return false; }
      plus.say(`> Running ${f} (output in the Terminal tab)`);
      A.runFile(f); return true;
    }
    if (!t.command) return true;
    open();
    return plus.exec(substitute(t.command, c));
  }

  async function runTask(label, { auto = false } = {}) {
    const { tasks, error, path } = load();
    if (error) { toast(`${path}: ${error}`, "warn", 7000); return false; }
    if (running) { toast("A task is already running.", "info"); return false; }
    let order;
    try { order = plan(tasks, label); } catch (e) { toast(e.message, "warn", 6000); return false; }
    running = true; last = label;
    const c = ctx(); let ok = true;
    try {
      if (!auto) A.showPanel("shell");
      for (const t of order) {
        plus.say(`> Executing task: ${t.label}`, "sh-ok");
        const r = await one(t, c);
        if (!r) { plus.say(`> Task "${t.label}" failed${t === order.at(-1) ? "" : ", so the rest were skipped"}`, "sh-err"); ok = false; break; }
      }
      if (ok) plus.say(`> Task "${label}" finished`);
    } finally { running = false; }
    return ok;
  }

  function pick(placeholder, filter) {
    const { tasks, error, path } = load();
    if (error) return toast(`${path}: ${error}`, "warn", 7000);
    if (!path) return A.confirmDialog({ title: "No tasks yet", message: "Create a tasks.json with a few example tasks?", okLabel: "Create tasks.json" }).then((y) => y && configure());
    const list = tasks.filter(filter || (() => true));
    if (!list.length) return toast("No tasks match.", "info");
    A.quickPick({
      placeholder,
      source: (q) => list.filter((t) => !q || A.fuzzy(q, t.label)).map((t) => ({
        label: t.label,
        desc: t.detail || (t.type === "run" ? `run ${t.file}` : t.command || `runs ${t.dependsOn.join(", ")}`) + (t.group ? `  [${t.group.kind}]` : ""),
        run: () => runTask(t.label),
      })),
    });
  }

  async function group(kind) {
    const { tasks, error, path } = load();
    if (error) return toast(`${path}: ${error}`, "warn", 7000);
    if (!path) return pick();
    const of = tasks.filter((t) => t.group?.kind === kind);
    if (!of.length) return toast(`No task is in the ${kind} group. Add "group": "${kind}" to one in ${path}.`, "info", 6000);
    const def = of.find((t) => t.group.isDefault) || (of.length === 1 ? of[0] : null);
    if (def) return runTask(def.label);
    pick(`Which ${kind} task?`, (t) => t.group?.kind === kind);
  }

  async function configure() {
    const p = taskPath() || TASK_FILES[0];
    if (!(p in A.currentFiles())) A.writeFiles({ [p]: TEMPLATE });
    A.openFile(p);
  }

  // run on save, for tasks with "runOn": "save"
  function onSave() {
    const cur = A.currentPath(); if (!cur || running) return;
    const { tasks } = load();
    for (const t of tasks) {
      if (!t.onSave || cur === taskPath()) continue;
      if (t.onSave.files.length && !t.onSave.files.some((g) => globToRe(g).test(cur))) continue;
      runTask(t.label, { auto: true }); break;
    }
  }

  plus.addCommand("tasks", { usage: "tasks", desc: "List the tasks in tasks.json", run() {
    const { tasks, error, path } = load();
    if (error) return plus.say(`${path}: ${error}`, "sh-err");
    if (!path) return plus.say("No tasks.json yet. Run Tasks: Configure Tasks to create one.");
    tasks.forEach((t) => plus.say(`${t.label}${t.group ? `  [${t.group.kind}${t.group.isDefault ? ", default" : ""}]` : ""}`, "sh-cmd"));
    if (!tasks.length) plus.say("(no tasks)");
  } });
  plus.addCommand("task", { usage: "task <label>", desc: "Run a task from tasks.json", run(args) {
    if (!args.length) return plus.say("usage: task <label>", "sh-err");
    const label = args.join(" "); const { tasks } = load();
    if (!tasks.some((t) => t.label === label)) { return plus.say(`task: no task called "${label}". Type tasks to list them.`, "sh-err"); }
    runTask(label);
  } });

  const commands = [
    { id: "tasks-run", label: "Tasks: Run Task…", cat: "Tasks", run: () => pick("Run which task?") },
    { id: "tasks-build", label: "Tasks: Run Build Task", cat: "Tasks", run: () => group("build") },
    { id: "tasks-test", label: "Tasks: Run Test Task", cat: "Tasks", run: () => group("test") },
    { id: "tasks-last", label: "Tasks: Rerun Last Task", cat: "Tasks", run: () => (last ? runTask(last) : toast("No task has run yet.", "info")) },
    { id: "tasks-config", label: "Tasks: Configure Tasks", cat: "Tasks", run: configure },
  ];
  return { commands, onSave, load, runTask };
}
