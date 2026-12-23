window.memoryView = (() => {
  const label = (key,params) => t("memory."+key,params);
  const dialog = $("memory-dialog"), filter = $("memory-filter"), search = $("memory-search");
  const list = $("memory-list"), apply = $("memory-apply"), undo = $("memory-undo");
  const skipped = new Set(), size = 40;
  let root, source, plan, page, locked, confirmation;
  const node = (tag,text) => {
    const item = document.createElement(tag);
    item.textContent = text;
    return item;
  };
  const status = value => setText("memory-status",value);
  function controls() {
    apply.disabled = locked || !plan?.modified;
    undo.hidden = !plan?.undoId;
    undo.disabled = locked;
    $("memory-pick").disabled = $("memory-reset").disabled = $("memory-close").disabled = locked;
    $("memory-reset").hidden = !source;
    undo.textContent = label(confirmation?"confirmUndo":"undo");
  }
  function selected() {
    const c = plan.counts;
    $("memory-counts").lastElementChild.querySelector("b").textContent=c.pending+skipped.size;
    status(label("selection",{reused:c.reused-skipped.size,pending:c.pending+skipped.size,archived:c.archived}));
  }
  function render() {
    if (!plan) return;
    const query = search.value.toLowerCase().trim();
    const rows = plan.rows.filter(r=>(!filter.value || r.kind===filter.value) &&
      (!query || [r.key,r.before,r.text,r.previous,r.other].some(s=>s?.toLowerCase().includes(query))));
    const pages = Math.max(1,Math.ceil(rows.length/size));
    page = Math.min(pages-1,Math.max(0,page));
    setText("memory-page",(page+1)+" / "+pages);
    $("memory-prev").disabled = page===0;
    $("memory-next").disabled = page+1===pages;
    list.replaceChildren();
    if (!rows.length) list.append(node("p",label(plan.rows.length?"noMatch":"noRows")));
    for (const row of rows.slice(page*size,(page+1)*size)) {
      const line = document.createElement(row.kind==="reuse"?"label":"div");
      const kind = node("strong",label(row.kind));
      if (row.kind==="reuse") {
        const box = document.createElement("input");
        box.type="checkbox";
        box.checked=!skipped.has(row.key);
        box.onchange=()=>{
          if (box.checked) skipped.delete(row.key); else skipped.add(row.key);
          confirmation=false;
          controls();
          selected();
        };
        kind.prepend(box);
      }
      const detail = document.createElement("div");
      detail.append(node("b",row.key));
      if (row.before) detail.append(node("small",label("before")+row.before));
      if (row.text) detail.append(node("span",label("currentText")+row.text));
      if (row.previous) detail.append(node("span",label("prior")+row.previous));
      if (row.other) detail.append(node("span",label("prior")+row.other));
      if (row.reason) detail.append(node("em",label(row.reason)));
      line.append(kind,detail);
      list.append(line);
    }
    list.scrollTop=0;
  }
  async function perform(action) {
    if (locked || root!==currentDir) return;
    locked=true;
    controls();
    status(label("loading"));
    const request={action,source,signature:action==="undo"?plan.undoId:plan?.signature,skip:[...skipped]};
    try {
      const data=await window.yakusha.memory(root,request);
      if (root!==currentDir) { dialog.close(); return; }
      if (!data?.ok) {
        plan=null;
        list.replaceChildren();
        $("memory-counts").replaceChildren();
        status(label(data?.reason || "failed"));
        return;
      }
      if (action!=="preview") {
        const counts=data.counts || plan.counts;
        Object.assign(ui,{total:data.stats.total,translated:data.stats.translated>0,extracted:true});
        await loadDictionary(dictSelectedKey);
        invalidateVerification();
        window.playerView.memoryChanged(action==="undo",counts,data.stale);
        dialog.close();
        showToast({title:label("title"),detail:label(action==="undo"?"undone":"done",counts),kind:"success"});
        return;
      }
      plan=data;
      page=0;
      skipped.clear();
      search.value="";
      setText("memory-hint", (source?source.split(/[\\/]/).pop()+" · "+data.sourceId+" · ":"")+label("hint"));
      const counts=$("memory-counts");
      counts.replaceChildren();
      for (const key of ["kept","reused","changed","archived","conflicts","pending"]) {
        const card=node("div",label(key));
        card.append(node("b",data.counts[key]));
        counts.append(card);
      }
      filter.replaceChildren(new Option(label("all")+" · "+data.rows.length,""));
      for (const key of ["conflict","reuse","changed","added","pending","archive"]) {
        const count=data.rows.filter(r=>r.kind===key).length;
        if (count) filter.add(new Option(label(key)+" · "+count,key));
      }
      render();
      if (plan.modified) selected();
      else status(label("unchanged"));
    } catch {
      plan=null;
      status(label("failed"));
    } finally {
      locked=false;
      confirmation=false;
      controls();
    }
  }
  function open() {
    if (!currentDir || !ui.extracted || window.playerView.busy()) {
      showToast({title:label("title"),detail:label("first"),kind:"warning"});
      return;
    }
    const entry=dictionaryEntries().find(e=>e.key===dictSelectedKey);
    if (entry && $("dict-text").value!==entry.text) {
      showToast({title:label("title"),detail:t("player.unsavedEntry"),kind:"warning"});
      return;
    }
    root=currentDir;
    plan=source=null;
    list.replaceChildren();
    $("memory-counts").replaceChildren();
    setText("memory-hint",label("hint"));
    dialog.showModal();
    return perform("preview");
  }
  $("dict-memory").onclick=$("play-memory").onclick=open;
  $("memory-pick").onclick=async ()=>{
    const file=await window.yakusha.pickOpenFile(label("pick"),[{name:"dictionary.json",extensions:["json"]}]);
    if (file && dialog.open && root===currentDir) { source=file; await perform("preview"); }
  };
  $("memory-reset").onclick=()=>{source=null;return perform("preview");};
  dialog.oncancel=e=>{if (locked) e.preventDefault();};
  $("memory-close").onclick=()=>dialog.close();
  $("memory-prev").onclick=()=>{page--;render();};
  $("memory-next").onclick=()=>{page++;render();};
  filter.onchange=search.oninput=()=>{page=0;render();};
  apply.onclick=()=>perform("apply");
  undo.onclick=()=>{
    if (confirmation) return perform("undo");
    confirmation=true;
    controls();
    status(label("undoHint"));
  };
  return {open};
})();
