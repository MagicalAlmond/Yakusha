// One local edit at a time, with a server-side preview that is revalidated on save.
window.termEditor = (() => {
  const dialog = $("terms-dialog");
  const label = (key, data) => t("terms." + key, data);
  const list = $("terms-list"), submit = $("terms-submit");
  let root, mode, candidates, hints = {}, cards = [], findings = [], preview, input, busy = false, page = 0;
  function marked(text, term) {
    const span = document.createElement("span");
    const parts = text.split(term);
    for (let i = 0; i < parts.length; ++i) {
      if (i) span.append(el("mark", term));
      span.append(document.createTextNode(parts[i]));
    }
    return span;
  }
  const selected = new Set();
  const size = 30;
  const el = (tag, text) => {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  };
  function announce(text, kind = "warning") {
    if (dialog.open) setText("terms-status", text);
    else showToast({title:label("open"), detail:text, kind, timeout:8000});
  }
  function ready() {
    if (!currentDir || window.playerView.busy() || busy) { announce(label("busy")); return false; }
    if (glossaryState.loadedFor === currentDir && glossaryState.baseline !== JSON.stringify(glossaryEntries())) {
      announce(label("draft")); return false;
    }
    const entry = dictionaryEntries().find(item => item.key === dictSelectedKey);
    if (entry && $("dict-text").value !== entry.text) { announce(t("player.unsavedEntry")); return false; }
    return true;
  }
  async function call(request) {
    if (busy || !root || root !== currentDir) return;
    busy = true;
    submit.disabled = true;
    try {
      const result = await window.yakusha.terminologyTools(root, request);
      if (root !== currentDir) return;
      if (result.ok) return result;
      announce(label(result.reason));
    } catch { announce(label("failed")); }
    finally { busy = false; submit.disabled = false; }
  }
  function changeMode(next) {
    mode = next;
    page = 0;
    setText("terms-status", "");
    setText("terms-title", label(mode === "browse" ? "open" : mode === "edit" ? "rename" : "preview"));
    setText("terms-info", mode === "browse" ? label("intro") : mode === "edit" ? label("help") :
      label("summary", {total:preview.rows.length, skipped:preview.skipped}));
    $("terms-filter").hidden = mode !== "browse";
    $("terms-fields").hidden = mode !== "edit";
    $("terms-back").hidden = mode === "browse";
    $("terms-select").hidden = mode !== "preview" || !preview.rows.length;
    submit.hidden = mode === "browse";
    list.hidden = mode === "edit" || (mode === "preview" && !preview.rows.length);
    if (!dialog.open) dialog.showModal();
    render();
  }
  function edit(entry) {
    $("terms-source").value = entry.source;
    $("terms-before").value = entry.target;
    $("terms-after").value = entry.target;
    $("terms-lock").checked = entry.locked ?? true;
    $("terms-owner").value = entry.owner || "";
    changeMode("edit");
    $("terms-after").focus();
    $("terms-after").select();
  }
  function selectionLabel() {
    setText("terms-submit", selected.size ? label("apply", {count:selected.size}) : label("only"));
    setText("terms-select", label(selected.size ? "clear" : "safe"));
  }
  function render() {
    list.replaceChildren();
    $("terms-pagination").hidden = true;
    if (mode === "edit") { submit.textContent = label("preview"); return; }
    const query = $("terms-query").value.trim().toLowerCase();
    const category = $("terms-category").value;
    const rows = mode === "preview" ? preview.rows : candidates.filter(e =>
      (!category || category === e.category) && (!query || e.source.toLowerCase().includes(query) || e.target.toLowerCase().includes(query)));
    setText("terms-count", label("count", {count:rows.length}));
    if (mode === "preview") selectionLabel();
    else if (!rows.length) list.append(el("p", label("empty")));
    for (const row of rows.slice(page * size, (page + 1) * size)) {
      if (mode === "browse") {
        const button = el("button", "");
        button.append(el("small", label(row.category) + " · " + row.count), el("strong", row.source),
          el("span", row.target || "—"), el("small", label(row.locked ? "locked" : row.saved ? "saved" : "edit")));
        const hint = hints[row.source];
        if (hint && (hint.related.length || hint.variants.length)) {
          button.append(el("small", label("relation") + " · " +
            [...hint.related.map(x => x.source + (x.target ? " → " + x.target : "")),
              ...hint.variants.map(x => x.word + " ×" + x.count)].join(" · ")));
        }
        button.onclick = () => edit(row);
        list.append(button);
      } else {
        const line = el("label", ""), box = document.createElement("input");
        box.type = "checkbox";
        box.checked = selected.has(row.key);
        box.onchange = () => {
          if (box.checked) selected.add(row.key);
          else selected.delete(row.key);
          selectionLabel();
        };
        const details = el("div", "");
        details.append(el("small", (row.reason ? label(row.reason) + " · " : "") + row.key),
          marked(row.text, input.before), marked(row.next, input.after));
        line.append(box, details);
        list.append(line);
      }
    }
    list.scrollTop = 0;
    $("terms-pagination").hidden = rows.length <= size;
    $("terms-prev").disabled = !page;
    $("terms-next").disabled = (page + 1) * size >= rows.length;
    setText("terms-page", label("pages", {page:page+1,total:Math.ceil(rows.length/size)}));
  }
  async function open(entry) {
    if (!ready()) return;
    root = currentDir;
    if (glossaryState.loadedFor !== root) await loadGlossaryFromProject();
    if (root !== currentDir || glossaryState.loadedFor !== root) { announce(label("failed")); return; }
    const result = await call({action:"scan"});
    if (!result) return;
    hints = result.hints || {};
    cards = result.cards || [];
    findings = result.findings || [];
    $("terms-undo").hidden = !result.undo;
    setText("terms-undo", label(result.automatic ? "undoAuto" : "undo"));
    const bySource = new Map(result.terms.map(e => [e.source, e]));
    for (const term of glossaryEntries()) {
      bySource.set(term.source, {category:"saved",count:0,...bySource.get(term.source),...term,saved:true});
    }
    candidates = [...bySource.values()];
    $("terms-query").value = "";
    const category = $("terms-category");
    category.replaceChildren(new Option(label("all"), ""));
    for (const name of new Set(candidates.map(e => e.category))) category.add(new Option(label(name), name));
    if (entry) edit(entry);
    else changeMode("browse");
  }
  function openQuality(kind) {
    if (!cards.length && !findings.length) {
      showToast({title:label("open"), detail:label("qualityEmpty"), kind:"warning", timeout:5000});
      return;
    }
    const dialog = $("quality-review-dialog"), list = $("quality-review-list");
    list.replaceChildren();
    setText("quality-review-title", kind === "cards" ? label("roleCards") : label("contextReview"));
    const rows = kind === "cards" ? cards : findings;
    setText("quality-review-info", kind === "cards" ? label("roleCardsInfo", {count:cards.length}) : label("contextReviewInfo", {count:findings.length}));
    if (!rows.length) list.append(el("p", label("qualityEmpty")));
    for (const row of rows) {
      const item = el("button", "");
      item.type = "button";
      item.className = kind === "cards" ? "quality-review-card" : "quality-review-finding";
      if (kind === "cards") {
        const aliases = (row.aliases || []).map(x => x.source + (x.target ? " → " + x.target : ""));
        const variants = (row.variants || []).map(x => x.word + " ×" + x.count);
        item.append(el("strong", row.source + (row.target ? " → " + row.target : "")),
          el("div", label("roleCardMeta", {count:row.count || 0, first:row.first || "—"})),
          el("div", label("roleCardRelations", {aliases:aliases.join(" · ") || "—", variants:variants.join(" · ") || "—"})));
        item.onclick = () => { dialog.close(); open({source:row.source,target:row.target,locked:true}); };
      } else {
        item.append(el("strong", label("finding." + row.kind)), el("div", row.kind === "sameName" ? row.source : row.key || row.source || ""),
          el("div", row.expected ? row.text + " → " + row.expected : row.text || ""));
        item.onclick = () => { dialog.close(); window.jumpToProblem?.({key:row.key || row.source,sceneLocation:row.sceneLocation}); };
      }
      list.append(item);
    }
    dialog.showModal();
  }
  function recommended() {
    selected.clear();
    for (const row of preview.rows) if (!row.reason) selected.add(row.key);
  }
  async function refresh(result, undo = false) {
    if (!result) return;
    dialog.close();
    await loadGlossaryFromProject();
    if (currentDir !== root) return;
    if (verifyState) setHidden("verify-stale", false);
    if (result.count) {
      invalidateVerification();
      if (dictState) await loadDictionary(dictSelectedKey);
    }
    $("terms-undo").hidden = undo;
    setText("terms-undo", label("undo"));
    const action = undo ? (result.automatic ? "restoredAuto" : "undone") : "done";
    const text = label(action, result) + (result.count && ui.installed ? " " + label("reapply") : "");
    setText("glossary-state", text);
    announce(text, "success");
    if (document.body.dataset.page === "overview") {
      showPage("settings");
      showSettingsTab("glossary");
    }
  }
  submit.onclick = async () => {
    if (mode === "edit") {
      input = {source:$("terms-source").value, before:$("terms-before").value.trim(),
        after:$("terms-after").value.trim(), owner:$("terms-owner").value.trim(), locked:$("terms-lock").checked};
      preview = await call({action:"preview", ...input});
      if (!preview || !dialog.open) return;
      recommended();
      changeMode("preview");
      if (!preview.rows.length) setText("terms-status", input.source + " → " + input.after);
    } else if (mode === "preview") {
      await refresh(await call({action:"apply", ...input, signature:preview.signature, keys:[...selected]}));
    }
  };
  $("terms-undo").onclick = async () => {
    if (!ready()) return;
    root = currentDir;
    await refresh(await call({action:"undo"}), true);
  };
  $("terms-back").onclick = () => { if (!busy) changeMode(mode === "preview" ? "edit" : "browse"); };
  $("terms-select").onclick = () => { if (selected.size) selected.clear(); else recommended(); render(); };
  $("terms-prev").onclick = () => { page--; render(); };
  $("terms-next").onclick = () => { page++; render(); };
  $("terms-query").oninput = $("terms-category").onchange = () => { page = 0; render(); };
  $("terms-close").onclick = () => { if (!busy) dialog.close(); };
  dialog.oncancel = event => { if (busy) event.preventDefault(); };
  $("play-terms").onclick = $("terms-scan").onclick = () => open();
  $("role-cards").onclick = async () => { await open(); $("terms-dialog").close(); if (cards.length) openQuality("cards"); };
  $("context-review").onclick = async () => { await open(); $("terms-dialog").close(); if (findings.length) openQuality("review"); };
  $("quality-review-close").onclick = () => $("quality-review-dialog").close();
  return { open, openQuality };
})();
