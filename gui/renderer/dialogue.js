// Scene review is offline. Keep the whole occurrence index, but only mount one page.
(() => {
  const dialog = $("scene-dialog"), list = $("scene-list"), query = $("scene-search"), filter = $("scene-filter");
  const label = (key,data) => t("scene."+key,data);
  const size = 20;
  function sceneName(path) {
    const [file,ptr] = path.replaceAll("@","").split("#");
    const map = /^Map(\d+)\./.exec(file);
    const event = /^\/events\/(\d+)\/pages\/(\d+)\/list$/.exec(ptr);
    if (map && event) return label("map",{map:Number(map[1]),id:event[1],page:Number(event[2])+1});
    const other = /^\/(\d+)(?:\/pages\/(\d+))?\/list$/.exec(ptr);
    if (other && file.startsWith("CommonEvents.")) return label("commonEvent",{id:other[1]});
    if (other?.[2] && file.startsWith("Troops.")) return label("troop",{id:other[1],page:Number(other[2])+1});
    return path;
  }
  let root, rows, matches, page, focus, version, editing, saving;
  const node = (tag,text,cls) => {
    const el = document.createElement(tag);
    el.textContent = text;
    if (cls) el.className = cls;
    return el;
  };
  function button(key, action) {
    const el = node("button", label(key), "btn small ghost scene-"+key);
    el.type = "button";
    el.onclick = action;
    return el;
  }
  function lock(value) {
    editing = value;
    for (const el of [query,filter,$("scene-prev"),$("scene-next"),$("scene-close"),...list.querySelectorAll("button")]) {
      el.disabled = value;
    }
  }
  dialog.oncancel = event => { if (editing) event.preventDefault(); };
  function edit(row, card) {
    lock(true);
    const box = node("textarea",""); box.rows = 3; box.value = row.text;
    box.setAttribute("aria-label",label("edit"));
    async function submit(text) {
      if (saving || root !== currentDir) return;
      saving = true;
      card.querySelectorAll("button").forEach(b=>b.disabled=true);
      box.disabled = true;
      let result;
      try {
        result = await window.yakusha.terminologyTools(root,{action:"sceneText",key:row.key,loc:row.loc,text,version});
      } catch { result = null; }
      saving = false;
      if (!result?.ok) {
        controls.querySelectorAll("button").forEach(b=>b.disabled=false);
        box.disabled = false;
        setText("scene-status",result?.reason==="stale" ? t("terms.stale") : label(result?.reason==="invalid"?"invalid":"failed"));
        return;
      }
      invalidateVerification();
      if (dictState) await loadDictionary(dictSelectedKey);
      if (await read(row.loc)) setText("scene-status",label("saved"));
    }
    const controls = node("div","","scene-actions");
    controls.append(button("save",()=>box.value.trim() ? submit(box.value) : setText("scene-status",label("invalid"))));
    if (row.custom) controls.append(button("reset",()=>submit("")));
    controls.append(button("cancel",()=>{lock(false);render(row.loc);}));
    card.append(node("small",label("base",{text:row.base})),box,controls);
    box.focus();
    box.scrollIntoView({block:"nearest"});
  }
  function render(anchor) {
    const value = query.value.trim().toLowerCase();
    matches = rows.filter(r => {
      if (focus) return Math.abs(r.position-focus.position)<=3 && r.group===focus.group;
      const mode = filter.value;
      if (mode==="uses" && r.uses<2) return false;
      if (mode==="issues" && !r.issues.length && r.text) return false;
      if ((mode==="voice" || mode==="custom") && !r[mode]) return false;
      return !value || [r.key,r.text,r.speaker,r.scene,r.title].some(s=>s.toLowerCase().includes(value));
    });
    const pages = Math.max(1,Math.ceil(matches.length/size));
    page = Math.min(page,pages-1);
    setText("scene-status",rows.length ? label("count",{n:matches.length,page:page+1,pages}) : label("empty"));
    $("scene-prev").disabled = !page;
    $("scene-next").disabled = page+1>=pages;
    list.replaceChildren();
    if (focus) list.append(button("back",()=>{const old=focus;focus=null;page=old.page;render(old.loc);}));
    let group, active;
    for (const row of matches.slice(page*size,(page+1)*size)) {
      if (group !== row.group) {
        group = row.group;
        const heading = node("h3",label("group",{scene:row.title,n:group}));
        heading.title = row.scene;
        list.append(heading);
      }
      const card = node("article","","scene-row");
      if (row.loc===(anchor || focus?.loc)) { active=card; card.classList.add("is-current"); }
      const meta = ["#"+row.index,row.speaker,row.uses>1 && label("use",{n:row.uses}),row.custom && label("custom"),
        ...row.issues.map(k=>t("terms.finding."+k))].filter(Boolean);
      const pair = node("div","","scene-pair");
      pair.append(node("div",row.key),node("div",row.text || label("pending")));
      const actions = node("div","","scene-actions");
      if (!focus) actions.append(button("near",()=>{focus={...row,page};page=0;render();}));
      actions.append(button("common",async()=>{dialog.close();await loadDictionary(row.key);await jumpToProblem({key:row.key});}));
      if (row.editable) actions.append(button("edit",()=>edit(row,card)));
      card.append(node("strong",meta.join(" · ")),pair,actions);
      list.append(card);
    }
    list.scrollTop = 0;
    active?.scrollIntoView({block:"nearest"});
  }
  async function read(anchor, jump = false) {
    const project = root;
    const result = await window.yakusha.terminologyTools(project,{action:"dialogue"}).catch(()=>null);
    lock(false);
    if (currentDir!==project || root!==project) return;
    if (!result?.ok) {
      dialog.close();
      showToast({title:label("title"),kind:"warning",detail:label("failed")});
      return;
    }
    version = result.version;
    rows = result.rows;
    const titles = new Map();
    rows.forEach((row,i)=>{
      if (!titles.has(row.scene)) titles.set(row.scene,sceneName(row.scene));
      row.title = titles.get(row.scene);
      row.position = i;
    });
    if (jump && anchor) page = Math.max(0,Math.floor(rows.findIndex(r=>r.loc===anchor)/size));
    if (!dialog.open) dialog.showModal();
    render(anchor);
    return true;
  }
  window.openDialogue = async loc => {
    if (!currentDir) return setProjectLine(t("toast.pickFirst"));
    const current = dictionaryEntries().find(entry=>entry.key===dictSelectedKey);
    if (current && $("dict-text").value!==current.text) {
      showToast({title:t("toast.dictionary"),detail:t("player.unsavedEntry"),kind:"warning"});
      return;
    }
    root=currentDir; page=0; focus=null; query.value=""; filter.value="all";
    await read(loc,true);
  };
  $("dict-dialogue").onclick = ()=>window.openDialogue();
  $("scene-close").onclick = ()=>dialog.close();
  query.oninput = filter.onchange = ()=>{page=0;focus=null;render();};
  $("scene-prev").onclick = ()=>{page--;render();};
  $("scene-next").onclick = ()=>{page++;render();};
})();
