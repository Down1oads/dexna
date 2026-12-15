/* Keyboard macros: record typing, editing keys and commands, then play them back once, many
 * times, or once on each selected line. Saved macros become commands you can give a shortcut. */

/** The editor command for a key press, or null when the key is not one a macro records.
 * `k` is { key, ctrl, shift, alt, meta } (key as in KeyboardEvent.key). */
export function editorStepFor(k) {
  const { key, shift } = k, ctrl = k.ctrl || k.meta, alt = k.alt && !ctrl;
  const sel = (id) => (shift ? id + "Select" : id);
  if (key.length === 1 && !(ctrl && !k.alt) && !k.meta) return { type: key }; // ctrl+alt is AltGr on many layouts: it types
  if (alt && !ctrl) {
    if (key === "ArrowUp") return { run: shift ? "editor.action.copyLinesUpAction" : "editor.action.moveLinesUpAction" };
    if (key === "ArrowDown") return { run: shift ? "editor.action.copyLinesDownAction" : "editor.action.moveLinesDownAction" };
    return null;
  }
  if (ctrl) {
    const map = {
      ArrowLeft: sel("cursorWordStartLeft"), ArrowRight: sel("cursorWordEndRight"), Home: sel("cursorTop"), End: sel("cursorBottom"),
      Backspace: "deleteWordLeft", Delete: "deleteWordRight", Enter: shift ? "editor.action.insertLineBefore" : "editor.action.insertLineAfter",
      d: "editor.action.addSelectionToNextFindMatch", "/": "editor.action.commentLine", "]": "editor.action.indentLines", "[": "editor.action.outdentLines",
      l: "expandLineSelection", a: "editor.action.selectAll", z: shift ? "redo" : "undo", y: "redo",
    };
    const name = key.length === 1 ? key.toLowerCase() : key;
    if (name === "k" && shift) return { run: "editor.action.deleteLines" };
    if (name === "c") return { op: "copy" };
    if (name === "x") return { op: "cut" };
    return map[name] ? { run: map[name] } : null;
  }
  const plain = {
    Enter: { type: "\n" }, Tab: { run: shift ? "outdent" : "tab" }, Backspace: { run: "deleteLeft" }, Delete: { run: "deleteRight" },
    ArrowLeft: { run: sel("cursorLeft") }, ArrowRight: { run: sel("cursorRight") }, ArrowUp: { run: sel("cursorUp") }, ArrowDown: { run: sel("cursorDown") },
    Home: { run: sel("cursorHome") }, End: { run: sel("cursorEnd") }, PageUp: { run: sel("cursorPageUp") }, PageDown: { run: sel("cursorPageDown") },
    Escape: { run: "removeSecondaryCursors" },
  };
  return plain[key] || null;
}

/** Join runs of typed characters so a macro reads and plays back as words, not letters. */
export function compactSteps(steps) {
  const out = [];
  for (const s of steps) {
    const last = out[out.length - 1];
    if (s.type != null && last?.type != null && s.type !== "\n" && !last.type.endsWith("\n")) last.type += s.type;
    else out.push({ ...s });
  }
  return out;
}

/** A short description of a macro, for lists. */
export function describeSteps(steps) {
  const parts = [];
  for (const s of steps) {
    if (s.type != null) parts.push(s.type === "\n" ? "Enter" : JSON.stringify(s.type));
    else if (s.run) parts.push(s.run.replace(/^editor\.action\./, "").replace(/Action$/, ""));
    else if (s.cmd) parts.push(s.label || s.cmd);
    else if (s.op === "paste") parts.push("paste");
    else if (s.op) parts.push(s.op);
  }
  const text = parts.join(", ");
  return text.length > 90 ? text.slice(0, 89) + "…" : text;
}

const SKIP = new Set(["palette", "quick-open", "mc-record", "mc-play", "mc-play-n", "mc-lines", "mc-save", "mc-saved", "mc-delete", "mc-show"]);

export function createMacros(A) {
  const { h, toast, LS } = A;
  let rec = null, last = LS.get("macro:last") || null, playing = false, register = null, statusEl = null;
  const saved = () => LS.get("macros:saved") || [];
  const setSaved = (list) => { LS.set("macros:saved", list); syncCommands(); };

  /* ---------- status bar ---------- */
  function status() {
    if (!statusEl) {
      const left = document.querySelector("#statusbar .left");
      if (!left) return;
      statusEl = h("span", { class: "sb-item clickable mc-rec hidden", title: "Recording a macro: click to stop", onclick: () => stop() });
      left.append(statusEl);
    }
    statusEl.classList.toggle("hidden", !rec);
    if (rec) statusEl.textContent = `REC ${rec.steps.length ? compactSteps(rec.steps).length : ""}`.trim();
  }

  /* ---------- recording ---------- */
  function start() {
    const e = A.editor;
    if (!e) return;
    if (A.settings.vimMode) toast("Vim keys are on. Vim has its own macros (q to record, @ to play); this one records the keys as plain editing.", "info", 6000);
    rec = { steps: [], skipped: 0, wrapped: [], subs: [] };
    rec.subs.push(e.onKeyDown((ev) => {
      if (playing || !rec) return;
      const b = ev.browserEvent;
      if (b.isComposing || b.key === "Dead" || ["Shift", "Control", "Alt", "Meta", "CapsLock", "AltGraph", "ContextMenu"].includes(b.key)) return;
      if ((b.ctrlKey || b.metaKey) && !b.altKey && b.key.toLowerCase() === "v") return; // the paste event records the text
      const step = editorStepFor({ key: b.key, ctrl: b.ctrlKey, shift: b.shiftKey, alt: b.altKey, meta: b.metaKey });
      if (step) rec.steps.push(step);
      else if (b.ctrlKey || b.metaKey || b.altKey || /^F\d+$/.test(b.key)) rec.skipped++;
      status();
    }));
    rec.subs.push(e.onDidPaste((ev) => { if (rec && !playing) { rec.steps.push({ op: "paste", text: e.getModel().getValueInRange(ev.range) }); status(); } }));
    // commands run while recording (shortcuts, the palette, menus)
    for (const c of A.commands()) {
      if (SKIP.has(c.id) || c.__macro) continue;
      const run = c.run;
      c.run = (...args) => { if (rec && !playing) { rec.steps.push({ cmd: c.id, label: A.cmdTitle(c) }); status(); } return run.apply(c, args); };
      rec.wrapped.push([c, run]);
    }
    status();
    toast("Recording a macro. Type and use commands, then press Ctrl+Shift+Alt+R again, or click REC in the status bar, to stop.", "info", 5000);
    e.focus();
  }
  function stop() {
    if (!rec) return;
    for (const [c, run] of rec.wrapped) c.run = run;
    rec.subs.forEach((s) => s.dispose());
    const steps = compactSteps(rec.steps), skipped = rec.skipped;
    rec = null;
    status();
    if (!steps.length) return toast("Nothing was recorded.", "info");
    last = steps; LS.set("macro:last", steps);
    toast(`Recorded ${steps.length} step${steps.length === 1 ? "" : "s"}.${skipped ? ` ${skipped} shortcut${skipped === 1 ? "" : "s"} could not be recorded.` : ""} Run "Macro: Play" to repeat it.`, "ok", 5000);
    A.editor?.focus();
  }
  const toggle = () => (rec ? stop() : start());
  /** Feed a Monaco action chosen in the command palette into the recording. */
  function noteAction(id, label) { if (rec && !playing) { rec.steps.push({ action: id, label }); status(); } }

  /* ---------- playback ---------- */
  const wait = (p, ms) => Promise.race([Promise.resolve(p), new Promise((r) => setTimeout(r, ms))]);
  async function playOnce(steps) {
    const e = A.editor;
    for (const s of steps) {
      const model = e.getModel();
      if (!model) break;
      if (s.type != null) e.trigger("macro", "type", { text: s.type });
      else if (s.run === "undo" || s.run === "redo") e.trigger("macro", s.run, null);
      else if (s.run) { const act = e.getAction(s.run); if (act) await wait(act.run(), 3000); else e.trigger("macro", s.run, null); }
      else if (s.action) await wait(e.getAction(s.action)?.run(), 5000);
      else if (s.op === "copy" || s.op === "cut") {
        const sels = e.getSelections();
        const ranges = sels.map((r) => (r.isEmpty() ? new A.monaco.Range(r.startLineNumber, 1, r.startLineNumber + 1, 1) : r));
        register = ranges.map((r) => model.getValueInRange(r)).join(model.getEOL());
        if (s.op === "cut") e.executeEdits("macro", ranges.map((r) => ({ range: r, text: "" })));
      } else if (s.op === "paste") e.trigger("macro", "paste", { text: register ?? s.text });
      else if (s.cmd) {
        const c = A.commands().find((x) => x.id === s.cmd);
        if (c) { await wait(c.run(), 10000); await new Promise((r) => setTimeout(r, 30)); }
        if (A.editor !== e || !document.contains(e.getDomNode())) break;
      }
    }
  }
  /** Turn everything a playback changed into one undo step: undo back to where it started, then
   * apply the difference as a single edit. */
  function squash(e, model, startVersion) {
    if (!model || model.isDisposed() || e.getModel() !== model) return;
    const after = model.getValue(), sels = e.getSelections();
    for (let i = 0; i < 20000 && model.getAlternativeVersionId() !== startVersion; i++) {
      const v = model.getAlternativeVersionId();
      e.trigger("macro", "undo", null);
      if (model.getAlternativeVersionId() === v) break;
    }
    const now = model.getValue();
    if (now === after) return e.setSelections(sels);
    let a = 0;
    while (a < now.length && a < after.length && now[a] === after[a]) a++;
    let b = 0;
    while (b < now.length - a && b < after.length - a && now[now.length - 1 - b] === after[after.length - 1 - b]) b++;
    const from = model.getPositionAt(a), to = model.getPositionAt(now.length - b);
    model.pushStackElement();
    model.pushEditOperations(e.getSelections(), [{ range: new A.monaco.Range(from.lineNumber, from.column, to.lineNumber, to.column), text: after.slice(a, after.length - b) }], () => sels);
    model.pushStackElement();
    e.setSelections(sels);
  }
  async function play(steps, times = 1) {
    if (!steps?.length) return toast("No macro yet. Run \"Macro: Start Recording\" first.", "info");
    if (rec) stop();
    if (playing) return;
    const e = A.editor;
    if (!e?.getModel()) return toast("Open a file first.", "info");
    playing = true; register = null;
    const model = e.getModel();
    model.pushStackElement();
    const startVersion = model.getAlternativeVersionId();
    try {
      for (let i = 0; i < times; i++) {
        const before = e.getModel()?.getAlternativeVersionId();
        await playOnce(steps);
        if (times > 1 && e.getModel()?.getAlternativeVersionId() === before && !steps.some((s) => s.cmd || s.run?.startsWith("cursor"))) break; // nothing changes: stop early
      }
    } catch (err) {
      toast("The macro stopped: " + (err?.message || err), "error");
    } finally {
      squash(e, model, startVersion);
      playing = false;
      e.focus();
    }
  }
  async function playTimes() {
    if (!last) return toast("No macro yet. Run \"Macro: Start Recording\" first.", "info");
    const n = await A.promptDialog({ title: "Play macro", message: "How many times?", value: "10", okLabel: "Play" });
    const times = parseInt(n, 10);
    if (!(times > 0)) return;
    await play(last, Math.min(times, 10000));
  }
  /** Play the macro once with the cursor at the start of each line in the selection. */
  async function playOnLines(steps = last) {
    if (!steps?.length) return toast("No macro yet. Run \"Macro: Start Recording\" first.", "info");
    const e = A.editor, model = e?.getModel();
    if (!model) return toast("Open a file first.", "info");
    const sel = e.getSelection();
    let from = sel.startLineNumber, to = sel.endLineNumber;
    if (sel.endColumn === 1 && to > from) to--;
    if (from === to) { from = 1; to = model.getLineCount(); }
    const ids = model.deltaDecorations([], Array.from({ length: to - from + 1 }, (_, i) => ({ range: new A.monaco.Range(from + i, 1, from + i, 1), options: { stickiness: A.monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges } })));
    playing = true; register = null;
    model.pushStackElement();
    const startVersion = model.getAlternativeVersionId();
    try {
      for (const id of ids) {
        const r = model.getDecorationRange(id);
        if (!r) continue;
        e.setSelection(new A.monaco.Selection(r.startLineNumber, 1, r.startLineNumber, 1));
        await playOnce(steps);
        if (e.getModel() !== model) break;
      }
    } finally {
      model.deltaDecorations(ids, []);
      squash(e, model, startVersion);
      playing = false;
      e.focus();
    }
    toast(`Played the macro on ${ids.length} line${ids.length === 1 ? "" : "s"}. Ctrl+Z undoes it all.`, "ok");
  }

  /* ---------- saved macros ---------- */
  async function saveLast() {
    if (!last) return toast("Record a macro first.", "info");
    const name = (await A.promptDialog({ title: "Save macro", message: "Name it. It becomes a command, so you can give it a shortcut.", placeholder: "Wrap line in quotes", okLabel: "Save" }))?.trim();
    if (!name) return;
    const list = saved().filter((m) => m.name !== name);
    list.push({ name, steps: last, created: Date.now() });
    setSaved(list.sort((a, b) => a.name.localeCompare(b.name)));
    toast(`Saved "${name}". It is in the command palette as "Macro: ${name}".`, "ok", 5000);
  }
  function pickSaved(placeholder, fn) {
    const list = saved();
    if (!list.length) return toast("No saved macros yet. Record one, then run \"Macro: Save Last Macro As…\".", "info");
    A.quickPick({ placeholder, source: (q) => list.filter((m) => m.name.toLowerCase().includes(q.toLowerCase())).map((m) => ({ label: m.name, desc: describeSteps(m.steps), run: () => fn(m) })) });
  }
  const runSaved = () => pickSaved("Run which macro?", (m) => { last = m.steps; LS.set("macro:last", m.steps); play(m.steps); });
  const deleteSaved = () => pickSaved("Delete which macro?", async (m) => {
    if (!(await A.confirmDialog({ title: "Delete macro", message: `Delete the macro "${m.name}"?`, okLabel: "Delete", danger: true }))) return;
    setSaved(saved().filter((x) => x.name !== m.name));
    toast(`Deleted "${m.name}"`, "ok");
  });
  function showLast() {
    if (!last) return toast("No macro yet.", "info");
    A.quickPick({ placeholder: `The last macro: ${last.length} step${last.length === 1 ? "" : "s"}`, source: () => last.map((s, i) => ({ label: `${i + 1}. ${describeSteps([s])}`, desc: s.cmd ? "command" : s.type != null ? "typing" : s.op || "editing", run: () => {} })) });
  }

  // each saved macro is a command, so it shows in the palette and can have a shortcut
  const own = [];
  function syncCommands() {
    const all = A.commands();
    for (const c of own.splice(0)) { const i = all.indexOf(c); if (i >= 0) all.splice(i, 1); }
    for (const m of saved()) {
      const c = { id: "macro:" + m.name, label: "Macro: " + m.name, cat: "Macro", __macro: true, run: () => play(m.steps) };
      own.push(c); all.push(c);
    }
  }

  return {
    noteAction, syncCommands, isRecording: () => !!rec, isPlaying: () => playing, play, start, stop, last: () => last,
    commands: [
      { id: "mc-record", label: "Macro: Start or Stop Recording", cat: "Macro", kb: "ctrl+shift+alt+r", run: toggle },
      { id: "mc-play", label: "Macro: Play", cat: "Macro", kb: "ctrl+shift+alt+p", run: () => play(last) },
      { id: "mc-play-n", label: "Macro: Play Several Times…", cat: "Macro", run: playTimes },
      { id: "mc-lines", label: "Macro: Play on Each Selected Line", cat: "Macro", run: () => playOnLines() },
      { id: "mc-save", label: "Macro: Save Last Macro As…", cat: "Macro", run: saveLast },
      { id: "mc-saved", label: "Macro: Run a Saved Macro…", cat: "Macro", run: runSaved },
      { id: "mc-delete", label: "Macro: Delete a Saved Macro…", cat: "Macro", run: deleteSaved },
      { id: "mc-show", label: "Macro: Show the Last Macro's Steps", cat: "Macro", run: showLast },
    ],
  };
}
