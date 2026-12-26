// The player view coordinates existing commands. The library stores display
// metadata only. Re-scan a selected game before trusting cached state.
window.playerView = (() => {
  const label = (key, params) => t("player." + key, params);
  const store = recentStorage();
  const system = matchMedia("(prefers-color-scheme: dark)");
  const key = "yakusha.library.v1";
  function read(name, fallback) {
    try { return JSON.parse(store.getItem(name)) ?? fallback; } catch { return fallback; }
  }
  function write(name, value) {
    try { store.setItem(name, JSON.stringify(value)); return true; } catch { return false; }
  }
  const library = new Map();
  const stored = read(key, []);
  if (Array.isArray(stored)) for (const item of stored) {
    if (Array.isArray(item) && typeof item[0] === "string" && item[1]) library.set(item[0], item[1]);
  }
  const record = (root = currentDir) => library.get(root?.toLowerCase()) || {};
  function patch(changes, root = currentDir) {
    if (!root) return;
    library.set(root.toLowerCase(), { ...record(root), ...changes });
    write(key, [...library]);
  }
  let mode = read("yakusha.theme", "auto");
  let active = "", started = 0, note = "", choosing = false, guided = false;
  let service = {}, coverRoot, stars = false, pricePerMillion = 0, plannedTokens = 0;
  let externalManager = null;
  const busy = () => Boolean(active || choosing);
  const configured = () => service.model && ["openai", "compatible"].includes(service.provider);
  const serviceName = () => service.provider === "mock" ? label("demo") : configured() ? service.model : label("need");
  const details = $("service-details");
  const presets = {
    deepseek: { provider:"compatible", baseUrl:"https://api.deepseek.com", model:"deepseek-flash" },
    cloud: { provider:"openai", baseUrl:"https://api.openai.com/v1" },
    magpie: { provider:"compatible", baseUrl:"http://127.0.0.1:3425/v1" },
    sakura: { provider:"compatible", baseUrl:LOCAL_MODEL_URL, apiFormat:"sakura" },
    strata: { provider:"compatible", baseUrl:LOCAL_MODEL_URL, apiFormat:"strata" },
    local: { provider:"compatible", baseUrl:"http://127.0.0.1:11434/v1" },
    custom: { provider:"compatible", baseUrl:"" },
  };
  function presetFor(values) {
    if (localFormat(values.apiFormat)) return values.apiFormat;
    if (values.provider === "compatible" && values.baseUrl && values.baseUrl === read("yakusha.magpieEndpoint", "")) return "magpie";
    return Object.keys(presets).find(id => !localFormat(id) && presets[id].provider === values.provider && presets[id].baseUrl === values.baseUrl) || "";
  }
  function expandService(expanded) {
    $("service-technical").hidden = !expanded;
    details.setAttribute("aria-expanded", String(expanded));
  }
  details.onclick = () => expandService($("service-technical").hidden);
  function serviceTip(reset = false) {
    const deepseek = /^https:\/\/api\.deepseek\.com(?:\/v1)?\/?$/i.test($("config-base-url").value.trim());
    const simple = deepseek && $("config-provider").value === "compatible" &&
      $("config-api-format").value === "chat-completions";
    const defaults = presets[servicePreset];
    for (const id of Object.keys(presets)) {
      $(id + "-preset").setAttribute("aria-pressed", String(simple ? id === "deepseek" : id === servicePreset));
    }
    for (const [id, value] of [["provider", defaults?.provider], ["api-format", defaults?.apiFormat || "chat-completions"],
      ["base-url", defaults?.baseUrl], ["model", defaults?.model]]) {
      const field = $("config-" + id);
      field.classList.toggle("is-prefilled", Boolean(defaults && value && field.value === value));
    }
    details.hidden = !simple;
    if (reset || !simple) expandService(!simple);
    const format = $("config-api-format").value;
    const local = localFormat(format);
    $("config-options").hidden = format === "sakura";
    $("play-key").hidden = local;
    $("manage-key").closest("section").hidden = local;
    $("config-api-format").parentElement.querySelector("small").hidden = local;
    setText("setup-tip", label(local ? format : deepseek ? "deepseek" : servicePreset === "magpie" ? "magpie" : "setup"));
  }
  function setService(envelope, reset = true, savedPreset) {
    const values = envelope.values || {};
    service = Object.fromEntries(["provider", "baseUrl", "model", "apiFormat", "maxTokens", "reasoningEffort", "translationMode", "ocrScope", "ocrProvider"].map(k => [k, configEntry(values[k])]));
    if (savedPreset === "magpie" && service.provider === "compatible") write("yakusha.magpieEndpoint", service.baseUrl);
    if (reset) servicePreset = presetFor(service);
    serviceTip(reset);
    render();
  }

  function theme() {
    document.body.dataset.theme = mode === "auto" ? (system.matches ? "dark" : "light") : mode;
    setText("theme", label(mode));
  }
  system.addEventListener("change", theme);
  $("theme").onclick = () => {
    mode = mode === "auto" ? "dark" : mode === "dark" ? "light" : "auto";
    write("yakusha.theme", mode);
    theme();
  };

  function ask(title, message, action, lengths, plan, deltaMessage) {
    const dialog = $("player-confirm");
    setHidden("delta-row",!deltaMessage);
    if (deltaMessage) {
      const toggle = $("delta-mode");
      toggle.checked = false;
      toggle.onchange = () => {
        setText("confirm-info",toggle.checked ? deltaMessage : message);
        setText("confirm-yes",toggle.checked ? label("pickBase") : action);
      };
    }
    setText("confirm-title", title);
    setText("confirm-info", message);
    setText("confirm-yes", action);
    $("price-row").hidden = $("price").disabled = !lengths || localFormat(service.apiFormat);
    $("confirm-key-row").hidden = !lengths || $("key-use").disabled || localFormat(service.apiFormat);
    $("confirm-key").checked = !$("key-use").disabled && $("key-use").checked;
    const limit = $("entry-limit");
    $("limit-row").hidden = limit.disabled = !lengths;
    limit.value = "";
    limit.max = String(lengths?.length || 1);
    limit.placeholder = String(lengths?.length || 1);
    const price = $("price");
    price.value = "";
    const update = () => {
      const tokens = lengths ? Math.ceil(lengths.slice(0, Number(limit.value) || lengths.length).reduce((a, b) => a+b, 0)) : 0;
      if (lengths) plannedTokens = tokens;
      const cost = price.value ? (Number(price.value) * tokens / 1e6).toFixed(3) : label("unknown");
      setText("estimate", tokens && !localFormat(service.apiFormat) ? label("cost", { tokens: tokens.toLocaleString(), cost }) : "");
    };
    limit.oninput = price.oninput = update;
    $("pass-options").hidden = !plan;
    $("confirm-yes").disabled = false;
    $("pass-install").checked = false;
    $("pass-delivery").hidden = true;
    if (plan) {
      $("pass-install-row").hidden = !plan.canInstall;
      $("pass-install").onchange = () => { $("pass-delivery").hidden = !$("pass-install").checked; };
      setText("pass-delivery",plan.delivery);
      let closed = false;
      dialog.addEventListener("close",()=>{ closed = true; },{once:true});
      $("pass-pick").disabled = $("pass-clear").disabled = false;
      const show = (source,preview) => {
        plan.source = source;
        plan.signature = preview.signature;
        setText("pass-name",source ? baseName(source)+" · "+preview.sourceId : label("passOptional"));
        $("pass-name").title = source;
        $("pass-clear").hidden = !source;
        setText("pass-counts",label("passCounts",{...preview.counts,count:preview.lengths.length}));
        lengths = plan.lengths(preview);
        limit.max = limit.placeholder = String(lengths.length || 1);
        if (limit.value && lengths.length && Number(limit.value)>lengths.length) limit.value = String(lengths.length);
        $("limit-row").hidden = limit.disabled = !lengths.length;
        const offline = !preview.counts.pending && plan.simple;
        $("price-row").hidden = price.disabled = offline || localFormat(service.apiFormat);
        $("confirm-key-row").hidden = offline || $("key-use").disabled || localFormat(service.apiFormat);
        setText("confirm-info",offline ? label("passOffline") : plan.message(lengths.length));
        update();
      };
      const select = async source => {
        for (const id of ["confirm-yes","pass-pick","pass-clear"]) $(id).disabled = true;
        try {
          const preview = await window.yakusha.memory(plan.root,{action:"preview",source,guided:true});
          if (closed || !dialog.open || plan.root !== currentDir) return;
          if (preview.ok) show(source,preview);
          else setText("pass-counts",t("memory."+preview.reason));
          plan.invalid = !preview.ok;
          $("pass-clear").hidden = !source && !plan.invalid;
        } catch {
          if (closed) return;
          plan.invalid = true;
          setText("pass-counts",t("memory.failed"));
          $("pass-clear").hidden = false;
        } finally {
          if (!closed) {
            $("confirm-yes").disabled = Boolean(plan.invalid);
            $("pass-pick").disabled = $("pass-clear").disabled = false;
          }
        }
      };
      const file = $("pass-file");
      file.value = "";
      file.onchange = () => {
        if (file.files[0]) select(window.yakusha.pathForFile(file.files[0]));
        file.value = "";
      };
      $("pass-pick").onclick = () => file.click();
      $("pass-clear").onclick = () => select("");
      show("",plan.preview);
    }
    update();
    dialog.returnValue = "";
    dialog.showModal();
    dialog.scrollTop = 0;
    return new Promise(resolve => {
      dialog.onclose = () => {
        $("pass-file").onchange = $("pass-pick").onclick = $("pass-clear").onclick = null;
        resolve(dialog.returnValue === "yes" && !$("confirm-yes").disabled);
      };
    });
  }

  function externalPair() {
    return ["rgss","krkr","renpy"].includes(ui.engine);
  }
  function currentExternals() {
    const saves = ui.saves || ui.shared;
    return saves?.externals || (saves?.external ? [saves.external] : []);
  }
  function dualSetup(requested=false) {
    if ((!ui.shared && !(requested && externalPair())) || !ui.launchers?.length) return {};
    if (externalPair() && !ui.shared) {
      if (ui.saves?.unavailable) return {blocked:true};
      const exe=preferredLauncher() || ui.launchers.find(n=>/^game\.exe$/i.test(n));
      return exe ? {dual:true,exe} : {choose:true};
    }
    if (ui.shared.conflict || ui.shared.unavailable) return {blocked:true};
    const names = ui.launchers;
    const previous = record().launcher || ui.shared.target;
    const exe = previous ? names.find(name => name === previous) :
      names.find(name => /^game\.exe$/i.test(name)) ||
      (names.length === 1 && !/^(?:unins|setup|install|settings|config|notification_helper)/i.test(names[0]) ? names[0] : "");
    return exe ? {dual:true,exe} : {choose:true};
  }

  async function confirm(command, flags) {
    if (command === "extract" && currentDir && !ui.readable) {
      showToast({ title:label("failed"), detail:label("damaged"), kind:"error" });
      return false;
    }
    if (!currentDir || !["translate", "install", "uninstall"].includes(command) || flags?.["glossary-only"]) return true;
    let delivery = dualSetup(flags?.dual);
    if (command === "install") {
      if (delivery.blocked) {
        showToast({title:label("apply"),detail:label(externalPair() ? "unsafeSaves" : "conflict"),kind:"error"});
        return false;
      }
      if (delivery.choose) {
        const chosen=await chooseLauncher(true);
        if (!chosen) return false;
        delivery = {dual:true,exe:chosen};
      }
      Object.assign(flags,delivery);
    }
    choosing = true;
    try {
      const shared = command !== "uninstall" && delivery.dual && !externalPair() && label("shared",{exe:delivery.exe,count:ui.shared.slots});
      const info = externalPair() && (delivery.dual || ui.shared?.external)
        ? label(command==="uninstall" ? "archivePair" : "externalPair",{exe:delivery.exe || ui.shared?.target,count:ui.saves?.slots || 0})
        : [shared,$("delivery-copy").textContent, $("delivery-caution").textContent].filter(Boolean).join("\n");
      if (command === "uninstall") return await ask(label("restore"), label("remove") + "\n" + info, label("restore"));
      if (command === "install") {
        let dict;
        try {
          dict = await window.yakusha.loadDictionary(currentDir);
        } catch (error) {
          showToast({ title: label("prepare"), detail: error?.message || label("failed"), kind: "error" });
          return false;
        }
        if (!dict?.ok && dict?.error) {
          showToast({ title: label("prepare"), detail: dict.error.message || label("failed"), kind: "error" });
          return false;
        }
        const entries = dict?.entries ? Object.values(dict.entries) : [];
        const translated = entries.filter(entry => entry && !entry.pending && String(entry.text || "").length > 0).length;
        const pending = entries.filter(entry => entry && entry.pending).length;
        let glossaryChanges = 0;
        try {
          const glossary = glossaryState.loadedFor === currentDir
            ? { entries: glossaryEntries() }
            : await window.yakusha.loadGlossary(currentDir);
          const terms = Array.isArray(glossary?.entries) ? glossary.entries : [];
          for (const entry of entries) {
            if (!entry || !entry.text) continue;
            if (terms.some(term => term && term.source && term.target &&
              String(entry.key || "").includes(term.source) && !String(entry.text).includes(term.target))) glossaryChanges++;
          }
        } catch { /* Preview remains useful when no glossary exists or it cannot be read. */ }
        const reapply = ui.installed && (record().dirty || glossaryChanges > 0);
        const preview = label("installPreview", {
          translated,
          pending,
          changes: glossaryChanges,
          reapply: reapply ? label("installReapply") : "",
          delivery: ui.delivery ? " (" + ui.delivery + ")" : "",
        });
        return await ask(label("apply"), currentTitle + "\n" + preview + "\n" + info, label("apply"));
      }
      if (flags.retryKeys) {
        if (!flags.useFallback && !configured()) { setup(); return false; }
        const destination = flags.useFallback ? window.retryView.destination() : service;
        if (!destination) return false;
        if (destination.apiFormat === "sakura" && sourceLang() !== "ja") {
          showToast({title:"Sakura",detail:t("service.sakuraLang"),kind:"warning"});
          return false;
        }
        const keys = new Set(flags.retryKeys);
        const root = currentDir;
        const dict = await window.yakusha.loadDictionary(root);
        if (root !== currentDir) return false;
        const pending = dict?.entries?.filter(e => keys.has(e.key) && e.pending) || [];
        if (!pending.length || pending.length !== keys.size) {
          showToast({title:t("retry.title"), detail:t("retry.stale"), kind:"warning"});
          return false;
        }
        Object.assign(flags, {
          provider:destination.provider, model:destination.model, "api-format":destination.apiFormat,
          "base-url":destination.baseUrl, "source-lang":sourceLang(), "save-every":1,
          ...(flags.useFallback ? {"api-key":destination.apiKey} : {}),
        });
        const filtered = pending.filter(e => e.error === "E_CONTENT_FILTER").length;
        const detail = [
          t(flags.useFallback ? "retry.backup" : "retry.primary") + " · " +
            t(dictSelection.size ? "retry.selected" : "retry.matches", {count:keys.size}),
          label(localFormat(destination.apiFormat) ? destination.apiFormat+"Send" : "send", {count:keys.size, endpoint:destination.baseUrl, model:destination.model}),
          destination.apiFormat !== "sakura" && flags["batch-size"] && label("smallRetry", {count:flags["batch-size"]}),
          filtered && t("retry.filteredNotice", {count:filtered}),
          !localFormat(destination.apiFormat) && !flags.useFallback && $("key-use").checked && label("credential"),
        ].filter(Boolean).join("\n");
        return await ask(t("retry.title"), detail, label("start"));
      }
      if (!configured()) {
        if (service.provider === "mock" && document.body.dataset.page === "workflow") {
          return await ask(label("demo"), label("demoHelp"), t("service.provider.mock"));
        }
        setup();
        return false;
      }
      if (service.apiFormat === "sakura" && sourceLang() !== "ja") {
        showToast({title:"Sakura",detail:t("service.sakuraLang"),kind:"warning"});
        return false;
      }
      Object.assign(flags, {
        provider: service.provider, model: service.model, "api-format": service.apiFormat || "chat-completions",
        "base-url": service.baseUrl || "https://api.openai.com/v1",
      });
      const retrySize = record().retrySize;
      if (record().retry && [16, 6].includes(retrySize) && document.body.dataset.page === "overview") {
        flags["batch-size"] = retrySize;
      }
      const root = currentDir;
      // The pipeline processes the longest entries first, including when limited.
      const ratio = sourceLang() === "ja" ? 2 : 0.85;
      const lengths = preview => preview.lengths.map(n => n * ratio).sort((a,b) => b-a);
      const sakura = service.apiFormat === "sakura";
      const message = count => label(localFormat(service.apiFormat) ? service.apiFormat+"Send" : "send", {
        count, endpoint: flags["base-url"], model: flags.model,
      }) + (!sakura && flags["batch-size"] ? "\n" + label("smallRetry", {count:flags["batch-size"]}) : "") + (!localFormat(service.apiFormat) && $("key-use").checked ? "\n" + label("credential") : "")
        + (ui.engine === "krkr" && service.translationMode === "ocr" ? "\nOCR · " + t("ocr."+(service.ocrScope || "all")) + " · " + t(service.ocrProvider === "remote" ? "ocr.remote" : "ocr.local") : "");
      let plan, preview;
      if (document.body.dataset.page === "overview") {
        flags.skipFiltered = true;
        setText("play-action",label("working"));
        $("play-action").disabled = true;
        preview = await window.yakusha.memory(root,{action:"preview",guided:true});
        if (!preview.ok) {
          showToast({title:label("prepare"),detail:t("memory."+preview.reason),kind:"warning"});
          return false;
        }
        plan = {root,preview,lengths,message,delivery:info,launch:delivery,
          canInstall:Boolean(ui.capabilities?.runtime && !ui.repair && !delivery.blocked && !delivery.choose),
          simple:service.translationMode !== "ocr"};
      } else {
        const dict = await window.yakusha.loadDictionary(root);
        if (!dict?.entries) {
          showToast({title:label("prepare"),detail:dict?.error?.message || label("failed"),kind:"warning"});
          return false;
        }
        preview = {lengths:dict.entries.filter(e=>e.pending).map(e=>e.key.length)};
      }
      if (root !== currentDir) return false;
      const approved = await ask(label("confirm"),message(preview.lengths.length),label("start"),lengths(preview),plan);
      if (approved) {
        if (root !== currentDir) return false;
        if (plan) {
          const memory = await window.yakusha.memory(root,{action:"apply",guided:true,source:plan.source,signature:plan.signature});
          if (!memory.ok || root !== currentDir) {
            showToast({title:label("prepare"),detail:t("memory."+(memory.reason || "stale")),kind:"warning"});
            return false;
          }
          flags.passVersion = memory.passVersion;
          flags.firstPass = {root,counts:memory.counts,launch:plan.launch,install:plan.canInstall && $("pass-install").checked,
            sourceVersion:memory.sourceVersion,lang:flags["source-lang"]};
          flags["translation-mode"] = plan.simple ? "simple" : "ocr";
          if (memory.counts.reused) {
            invalidateVerification();
            if (ui.installed) patch({dirty:true});
            await refreshProjectState(root,ui.engine);
          }
        }
        $("key-use").checked = $("confirm-key").checked;
        if (!$("entry-limit").disabled && $("entry-limit").value) flags.limit = Number($("entry-limit").value);
        pricePerMillion = $("price").disabled ? 0 : Number($("price").value);
        if (pricePerMillion > 0) flags.monitorPrice = pricePerMillion;
      }
      return approved;
    } finally {
      choosing = false;
      if (flags?.skipFiltered) render();
    }
  }

  function chooseGame(entry) {
    if (busy()) return;
    const input = entry.input || entry.root;
    const target = entry.scan || entry.root;
    currentDir = null;
    currentTitle = "";
    setProjectInput(input, input === target ? "directory" : "file", target);
    showPage("overview");
    run("scan", [target]);
  }

  function button(name, action) {
    const el = document.createElement("button");
    el.type = "button";
    el.textContent = name;
    el.onclick = action;
    el.disabled = busy();
    return el;
  }

  let lastLaunch = null;
  function preferredLauncher() {
    const name = record().launcher;
    return ui.launchers?.includes(name) ? name : "";
  }
  async function chooseLauncher(force = false) {
    if (busy()) return null;
    const names = ui.launchers || [];
    if (!force && lastLaunch?.root === currentDir && Date.now() - lastLaunch.time < 1500) return null;
    if (!names.length) return "";
    // A removed preferred executable can leave just an installer or a settings tool.
    if (names.length === 1 && !record().launcher && !/^(?:unins|uninstall|setup|install|settings|config)/i.test(names[0])) return names[0];
    if (!force && ui.shared?.external) return ui.shared.target;
    if (!force && preferredLauncher()) return preferredLauncher();
    const dialog = $("launch-choice");
    const list = $("launch-options");
    list.replaceChildren();
    let selected = null;
    for (const name of names) {
      const option = button(name, () => { selected = name; dialog.close(); });
      option.className = name === preferredLauncher() ? "btn primary" : "btn";
      list.appendChild(option);
    }
    choosing = true;
    try {
      await new Promise(resolve => {
        dialog.onclose = resolve;
        dialog.showModal();
      });
      if (selected) {
        patch({launcher:selected});
        note = "";
      }
      return selected;
    } finally {
      choosing = false;
      render();
    }
  }
  $("launch-cancel").onclick = () => $("launch-choice").close();
  $("choose-launcher").onclick = () => chooseLauncher(true);

  function tile(entry) {
    const state = record(entry.root);
    const article = document.createElement("article");
    article.className = "game-tile";
    const open = button("", () => chooseGame(entry));
    open.className = "game-open";
    open.title = entry.root;
    const art = document.createElement("span");
    art.className = "game-cover";
    const cover = read("cover:" + entry.root, null);
    const name = entry.title && entry.title !== "(untitled)" ? entry.title : baseName(entry.root);
    if (cover || state.icon) {
      const img = document.createElement("img");
      img.src = cover || state.icon;
      if (!cover) img.className = "game-icon";
      img.alt = "";
      art.append(img);
    } else {
      art.style.filter = "hue-rotate(" + (entry.root.length * 29 % 285) + "deg)";
      art.textContent = name.slice(0, 2);
    }
    const title = document.createElement("b");
    title.textContent = name;
    const meta = document.createElement("span");
    meta.className = "shelf-meta";
    const status = state.installed && !state.dirty ? label("ready") : state.total ? state.done + " / " + state.total : "";
    meta.textContent = [entry.engine.toUpperCase(), status, state.played && label("last", { date: new Date(state.played).toLocaleDateString() })].filter(Boolean).join(" · ");
    open.append(art, title, meta);
    const footer = document.createElement("div");
    footer.className = "game-footer";
    const star = button(state.star ? "★" : "☆", () => { patch({ star: !state.star }, entry.root); shelf(); });
    star.setAttribute("aria-label", label(state.star ? "unstar" : "star"));
    footer.append(star, button(label("cover"), () => {
      coverRoot = entry.root;
      $("cover-file").click();
    }), button(label("forget"), async () => {
      if (!await ask(label("forget"), name + "\n" + label("forgetNote"), label("forget"))) return;
      const rest = YAKUSHA_RECENT.read(store).filter(e => e.root !== entry.root);
      if (!write(YAKUSHA_RECENT.KEY, rest)) return;
      library.delete(entry.root.toLowerCase());
      write(key, [...library]);
      store.removeItem("cover:" + entry.root);
      if (entry.root === currentDir) {
        showProjectRoot(null, "");
        currentDir = null;
        dictState = null;
        dictSelection.clear();
        selectDictionaryEntry(null);
        refreshDictionaryTable();
        refreshDictionaryStats();
        setHidden("verify-panel", true);
        glossaryState.entries = [];
        glossaryState.loadedFor = "";
        renderGlossary();
        Object.assign(ui, { scanned:false, extracted:false, translated:false, verified:false, installed:false, capabilities:null });
        updateTask();
      }
      renderRecent();
      render();
    }));
    article.append(open, footer);
    return article;
  }

  $("cover-file").onchange = async event => {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    const root = coverRoot;
    try {
      const image = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      canvas.width = 480;
      canvas.height = 220;
      const scale = Math.max(480 / image.width, 220 / image.height);
      const w = image.width * scale, h = image.height * scale;
      canvas.getContext("2d").drawImage(image, (480-w)/2, (220-h)/2, w, h);
      image.close();
      if (!write("cover:" + root, canvas.toDataURL("image/webp", .8))) throw new Error();
      shelf();
    } catch { showToast({ title:label("cover"), detail:label("coverFail"), kind:"warning" }); }
  };

  function shelf() {
    const items = YAKUSHA_RECENT.read(store);
    const query = $("find-game").value.trim().toLowerCase();
    const matches = items.filter(e => (!stars || record(e.root).star) &&
      [e.title, e.root, e.engine].join(" ").toLowerCase().includes(query));
    $("game-list").hidden = !items.length;
    $("welcome").hidden = Boolean(items.length || currentDir);
    $("hero").hidden = Boolean(items.length && !currentDir && !note && !active);
    $("no-games").hidden = Boolean(matches.length);
    $("games").replaceChildren(...matches.map(tile));
  }
  $("find-game").oninput = shelf;
  $("only-stars").onclick = () => {
    stars = !stars;
    $("only-stars").setAttribute("aria-pressed", String(stars));
    shelf();
  };

  const setup = () => {
    $("setup-choice").showModal();
  };
  $("setup-choice").onclose = () => {
    const pick = $("setup-choice").returnValue;
    $("setup-choice").returnValue = "";
    if (pick === "import") { $("import-run").click(); return; }
    if (pick !== "settings" && !Object.hasOwn(presets, pick)) return;
    showPage("settings");
    showSettingsTab("service");
    if (pick !== "settings") $(pick + "-preset").click();
  };
  function saved() {
    $("setup-back").hidden = !currentDir;
  }
  $("setup-back").onclick = () => showPage("overview");
  const edit = () => { showPage("dictionary"); loadDictionary(); };
  const reviewPending = () => {
    dictQuery = $("dict-search").value = "";
    setDictionaryFilter("pending");
    edit();
  };
  const verify = () => run("verify", undefined, { "source-lang": sourceLang() });
  const translate = () => run("translate", undefined, { "source-lang": sourceLang(), "save-every": 50 });
  let packChoiceRoot;
  async function prepare() {
    if (packChoiceRoot !== currentDir || !currentDir || ui.extracted) return run("extract");
    const root = currentDir, dialog = $("renpy-source");
    dialog.returnValue = "cancel";
    const choice = await new Promise(resolve => {
      dialog.addEventListener("close", () => resolve(dialog.returnValue), {once:true});
      dialog.showModal();
    });
    if (currentDir !== root || !["default","japanese"].includes(choice)) return;
    if (choice === "default") return run("extract");
    return run("extract", [root], {"renpy-source":"japanese"});
  }
  let outdated = false;
  function nextAction() {
    if (!currentDir) return ["choose", () => $("pick").click()];
    if (!ui.readable) return ["details", () => showPage("workflow")];
    if (outdated) return ["update", () => window.memoryView.open()];
    if (ui.installed && ui.translatedCount > 0 && !ui.pending && !record().dirty && !ui.repair && ui.capabilities?.launch) return ["play", () => launchCurrent(false)];
    if (!ui.extracted || !ui.total) return ["prepare", prepare];
    if (ui.pending > 0 && ui.filtered === ui.pending) return ["reviewPending", reviewPending];
    if (ui.pending > 0 && record().retry && configured()) return ["retry", translate];
    if (ui.pending > 0) return !configured() ? ["need", setup] : [ui.translatedCount ? "continue" : "start", translate];
    if (!ui.verified) return ["verify", verify];
    return ["apply", () => run("install")];
  }

  function render() {
    theme();
    const has = Boolean(currentDir);
    const [action, handler] = nextAction();
    const title = currentTitle && currentTitle !== "(untitled)" ? currentTitle : baseName(currentDir || "");
    const ready = action === "play";
    $("play-action").dataset.action = action;
    $("player").classList.toggle("game-selected", has);
    $("setup-back").hidden = !has || !configured() || configStateKey === "settings.status.draft";
    const issues = (verifyState?.errors || verifyState?.warnings) && $("verify-stale").hidden ? label("issues", {
      errors: verifyState.errors || 0, warnings: verifyState.warnings || 0,
    }) : "";
    const progress = label("pending", { done:ui.translatedCount || 0, total:ui.total || 0, left:ui.pending ?? ui.total ?? 0 });
    setText("player-title", has ? title : label("title"));
    setText("project-state", active ? commandLabel(active) : has ? [ui.engine.toUpperCase(), ready ? label("ready") : progress].join("  ·  ") : label("empty"));
    const hint = !ui.readable ? label("damaged") : ui.repair ? label("repair") : ui.verified ? label("ok") : verifyState?.errors ? label("blocked") : progress;
    const filteredHint = has && ui.filtered ? label("contentFiltered", {count:ui.filtered, pending:ui.pending}) : "";
    setText("player-hint", note || filteredHint || (!has ? label("drop") : ready ? progress : [issues, hint === progress ? serviceName() : hint].filter(Boolean).join(" · ")));
    $("play-action").disabled = busy() || (ready && lastLaunch?.root === currentDir && Date.now() - lastLaunch.time < 1500);
    $("play-action").onclick = handler;
    setText("play-action", active === "launch" ? label("launching") : active ? label("working") : label(action));
    $("choose-launcher").hidden = !ui.capabilities?.launch || !ui.launchers?.length ||
      (ui.launchers.length === 1 && !record().launcher);
    setText("choose-launcher", preferredLauncher() ? label("exeName", {name:preferredLauncher()}) : label("setExe"));
    const localeWrap = $("launch-locale-wrap");
    if (localeWrap) localeWrap.hidden = !ui.capabilities?.launch;
    const more = $("play-more");
    more.hidden = !has;
    const original = ui.engine === "rgss" && !ui.shared?.external && ui.installed && ui.capabilities?.launch;
    more.textContent = label(original ? "original" : verifyState?.errors ? "fix" : "edit");
    more.onclick = original ? () => launchCurrent(true) : edit;
    more.disabled = busy();
    $("pick").hidden = !has && !YAKUSHA_RECENT.read(store).length;
    $("pick").disabled = busy();
    $("expert").hidden = $("game-controls").hidden = !has;
    $("play-terms").hidden = !ui.readable || !ui.extracted;
    $("play-memory").hidden = !ui.readable || !ui.extracted;
    setText("play-terms", ui.termCount ? t("terms.total", {count:ui.termCount}) : t("terms.open"));
    $("play-compare").hidden = !ui.readable || !(ui.translatedCount > 0);
    const canPackage = (ui.shared || externalPair()) && ui.readable && ui.launchers?.length && ui.translatedCount > 0;
    setHidden("export-patch", !canPackage);
    setHidden("create-copy", !canPackage);
    setHidden("migrate-saves", !ui.readable || !(ui.shared || externalPair()));
    setHidden("desktop-shortcut", !ui.shared?.target || !ui.installed);
    $("play-restore").hidden = !ui.installed && !ui.repair;
    setHidden("play-original", !ui.shared?.target || !ui.installed);
    if ($("play-original")) $("play-original").disabled = $("play-action").disabled;
    setText("play-restore",label(ui.shared?.target ? "uninstall" : "restore"));
    setHidden("play-dual", externalPair() && !ui.shared ? (!canPackage || ui.installed || ui.repair) :
      !ui.shared || !ui.installed || !ui.launchers?.length ||
      Boolean(ui.shared.target && (!preferredLauncher() || preferredLauncher() === ui.shared.target)));
    const saves = ui.saves || ui.shared;
    const externals = currentExternals();
    setHidden("save-controls", !has || (!ui.readable && !saves?.unavailable));
    setText("save-path", saves?.unavailable ? label("unsafeSaves") :
      [saves?.dir && (saves.files || saves.backups) && !externals.includes(saves.dir) ? saves.dir : "",
        ...externals.map(value => label("externalLabel", {path:value}))].filter(Boolean).join(" · "));
    setHidden("open-saves", !saves?.files);
    setText("open-saves",label("saves",{count:saves?.slots || 0}));
    if ($("open-saves")) $("open-saves").title = saves?.dir || "";
    setHidden("backup-saves", !saves?.files);
    setHidden("open-backups", !saves?.backups);
    setHidden("external-saves", !ui.readable);
    setText("external-saves", label("externalSaves"));
    setHidden("manage-external-saves", !ui.readable || !externals.length);
    setText("manage-external-saves", label("manageExternalSaves"));
    setHidden("clear-external-saves", !externals.length);
    for (const el of $("game-controls").querySelectorAll("button, select")) el.disabled = busy();
    $("vx-menu").hidden = !(ui.engine === "rgss" && String(ui.engineVersion) === "2" && sourceLang() === "ja" && ui.extracted);
    setText("play-service", serviceName());
    serviceTip();
    setText("cancel", label("pause"));
    shelf();
  }

  function start(command) {
    if (["scan","extract","translate","import","install","uninstall"].includes(command)) setHidden("pass-report",true);
    active = command;
    guided = document.body.dataset.page === "overview";
    started = Date.now();
    note = "";
    if (command === "translate") {
      $("progress").classList.remove("compact");
      setText("background", label("background"));
      setText("live-time", "");
      $("live-example").hidden = true;
      setText("live-source", "");
      setText("live-target", "");
      setText("progress-text", "");
      $("bar-fill").style.width = "0%";
      $("progress").hidden = false;
    }
    render();
  }
  function progress(value) {
    const seconds = Math.max(.1, (Date.now() - started) / 1000);
    if (value.done) setText("live-time", label("eta", {
      speed:(value.done / seconds).toFixed(1), minutes:Math.ceil((value.total-value.done)*seconds/value.done/60), failed:value.rejected || 0,
    }));
    if (pricePerMillion && value.total) {
      $("live-time").textContent += " · " + label("runningCost", {
        cost:(plannedTokens * value.done / value.total * pricePerMillion / 1e6).toFixed(3),
      });
    }
    if (value.preview) {
      setText("live-source", value.preview.source);
      setText("live-target", value.preview.target);
      $("live-example").hidden = false;
    }
  }

  const compare = $("compare");
  let samples = [], sampleIndex = 0;
  function showSample(index) {
    if (!samples[index]) return;
    sampleIndex = index;
    setText("compare-source", samples[index].key);
    setText("compare-target", samples[index].text);
    setText("compare-count", (index + 1) + " / " + samples.length);
    $("compare-prev").disabled = index === 0;
    $("compare-next").disabled = index === samples.length - 1;
    compare.querySelector("section").scrollTop = 0;
  }
  $("play-compare").onclick = async () => {
    const root = currentDir;
    if (!root || busy()) return;
    $("play-compare").disabled = true;
    try {
      // Read the saved text separately so browsing never resets a dictionary draft.
      const result = await window.yakusha.loadDictionary(root);
      if (root !== currentDir || busy() || document.body.dataset.page !== "overview") return;
      if (!result || result.ok === false) throw new Error(result?.error?.message || t("dict.cannotRead"));
      samples = result.entries.filter(entry => dictionaryValue(entry).trim());
      if (!samples.length) throw new Error(label("noSamples"));
      showSample(0);
      compare.showModal();
      $("compare-next").focus();
    } catch (error) {
      showToast({ title:label("compare"), detail:brief(error.message), kind:"warning" });
    } finally { $("play-compare").disabled = busy(); }
  };
  compare.onclose = () => { samples = []; };
  $("compare-close").onclick = () => compare.close();
  $("compare-prev").onclick = () => showSample(sampleIndex - 1);
  $("compare-next").onclick = () => showSample(sampleIndex + 1);
  compare.onkeydown = event => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    showSample(sampleIndex + (event.key === "ArrowRight" ? 1 : -1));
  };
  $("compare-edit").onclick = async () => {
    const entry = samples[sampleIndex];
    compare.close();
    const selected = dictionaryEntries().find(item => item.key === dictSelectedKey);
    if (selected && $("dict-text").value !== selected.text) {
      showPage("dictionary");
      $("dict-text").focus();
      showToast({ title:t("toast.dictionary"), detail:label("unsavedEntry"), kind:"warning" });
      return;
    }
    if (entry) await jumpToProblem(entry);
  };

  function failureNote(result) {
    if (result?.error?.code === "E_PASS_STALE") return t("memory.stale");
    if (result?.error?.code === "E_IO" && /\b(?:EPERM|EACCES)\b/.test(result.error.message)) return label("passAccess");
    return result?.error?.message || label("failed");
  }

  // Keep the player busy across the entire approved chain. Do not recurse
  // through run(), which would open a second modal or change the target.
  async function completePass(plan,result,state) {
    const {root,counts,install,lang} = plan;
    if (root !== currentDir) return;
    const summary = [label("passResult",{
      ...counts,translated:result.translated || 0,terms:result.preparedTerms || 0,
      menu:result.menuTerms || 0,recovered:result.recovered || 0,
      corrected:result.corrections?.count || 0,pending:ui.pending,
    })];
    let installed = false;
    try {
      if (!state.ok || !result.ok || result.stopReason || result.cancelled || !result.passVersion ||
          result.rejected || result.progress?.pending !== 0 || ui.pending || !ui.translated) return;
      active = "verify";
      render();
      const passVersion = result.passVersion;
      const check = await executeCommand("verify",[root],{"source-lang":lang,"require-complete":true,passVersion});
      if (check.ok || check.outcome === "findings") summary.push(label("issues",check));
      else { note = failureNote(check); return; }
      if (!install || !check.ok || check.errors !== 0 || check.pending !== 0 ||
          check.translated !== ui.total || root !== currentDir || ui.repair ||
          result.corrections?.failed || result.ocr?.failed || result.ocr?.translationRejected) return;
      active = "install";
      render();
      const delivery = await executeCommand("install",[root],{...plan.launch,passVersion,sourceVersion:plan.sourceVersion});
      if (!delivery.ok) { note = failureNote(delivery); return; }
      installed = true;
      patch({dirty:false});
    } catch (error) {
      note = error.message || label("failed");
    } finally {
      if (result.corrections?.failed) summary.push(label("passCorrectionFailed"));
      if (result.ocr?.scope) summary.push(t("ocr.outcome",result.ocr));
      if (result.ocr?.failed || result.ocr?.translationRejected) summary.push(label("passOcrFailed"));
      if (install) summary.push(label(installed ? "passInstalled" : "passStopped"));
      setText("pass-report",summary.join("\n"));
      setHidden("pass-report",false);
    }
  }

  async function finish(command, result, firstPass) {
    const home = guided;
    let next;
    try {
      if (!result?.ok && result?.stopReason !== "E_BALANCE" && !(command === "verify" && result?.outcome === "findings")) {
        if (command === "launch") {
          const names = result?.error?.details?.candidates;
          if (Array.isArray(names)) ui.launchers = names;
          note = result?.error?.code === "E_LOCALE"
            ? label("localeMissing")
            : label(Array.isArray(names) && !names.length ? "noExe" : "launchFailed");
        } else note = failureNote(result);
        if (firstPass) {
          setText("pass-report",label("passInterrupted",firstPass.counts));
          setHidden("pass-report",false);
        }
        return;
      }
      if (command === "scan") {
        packChoiceRoot = result.japanesePack ? currentDir : null;
        outdated = false;
        $("find-game").value = "";
        $("play-lang").value = $("source-lang").value = record().lang || result.sourceLanguage || sourceLang();
        const locale = $("launch-locale"); if (locale) locale.value = record().locale === "japanese" ? "japanese" : "native";
        $("expert").open = false;
        patch({ icon: ui.icon || "" });
        if (home && ui.readable) next = prepare;
      }
      if (["extract","import","translate"].includes(command)) {
        if (result.renpySource === "japanese") {
          $("play-lang").value = $("source-lang").value = "ja";
          patch({lang:"ja"});
        }
        const state = await window.yakusha.projectState(currentDir, ui.engine);
        if (state.ok) {
          ui.total = state.dictionary.total;
          ui.pending = state.dictionary.pending;
          ui.filtered = state.dictionary.filtered || 0;
          ui.translatedCount = state.dictionary.translated;
          ui.extracted = state.dictionary.exists;
          ui.translated = ui.translatedCount > 0;
          updateTask();
          updateHealth();
        }
        if (command === "import" && ui.installed) patch({ dirty:true });
        if (command === "extract") ui.termCount = result.termCount;
        if (command === "extract") outdated = result.stale > 0;
        if (command === "extract" && !ui.total) note = label("noText");
        if (command === "extract" && result.added) {
          note = label("added", {count:result.added});
          if (ui.installed) patch({ dirty:true });
        }
        if (command === "translate") {
          const retry = !result.stopReason && !result.cancelled && ui.pending && (result.rejected > (result.filtered || 0) || result.failedBatches);
          const retrySize = retry ? (record().retrySize ? 6 : 16) : 0;
          patch({ retry: Boolean(retry), retrySize });
          if (ui.installed && (result.translated || result.seeded || result.overwritten || result.ocr?.generated)) patch({ dirty:true });
          if (retry) {
            note = [
              ui.filtered && label("contentFiltered", {count:ui.filtered, pending:ui.pending}),
              result.truncated && label("truncated", {count:result.truncated}),
              result.reasoningBudget && label("budget", {hits:result.budgetHits, count:result.reasoningBudget}),
              result.networkFailed && label("network", {count:result.networkFailed}),
              result.formatRejected && label("formatRejected", {count:result.formatRejected}),
              result.failedBatches > (result.networkFailed || 0) && label("requestFailed", {count:result.failedBatches - (result.networkFailed || 0)}),
            ].filter(Boolean).join(" ") || label("failedCount", {count:result.rejected || ui.pending});
          }
          if (result.stopReason === "E_BALANCE") note = label("balanceSaved");
          else if (result.cancelled) note = label("paused");
        }
        if (firstPass) await completePass(firstPass,result,state);
        else if (home && ui.translated && !result.stopReason && !result.cancelled && !ui.pending && (!ui.installed || record().dirty)) next = verify;
      }
      if (command === "launch") {
        lastLaunch = {root:currentDir, time:Date.now()};
        patch({ played: lastLaunch.time, locale: result.locale === "japanese" ? "japanese" : "native" });
        note = label("launched", {name:baseName(result.exe || currentDir)});
        const launched = lastLaunch;
        setTimeout(() => {
          if (lastLaunch === launched && currentDir === launched.root && !busy()) {
            $("play-action").disabled = false;
            $("play-original").disabled = false;
          }
        }, 1500);
      }
      if (command === "translate") pricePerMillion = 0;
      if (command === "install" || command === "uninstall") {
        ui.repair = false;
        patch({ dirty:false });
      }
      if (currentDir) patch({ installed:ui.installed, done:ui.translatedCount, total:ui.total });
    } finally {
      active = "";
      render();
    }
    if (next) await next();
  }

  $("background").onclick = () => {
    const compact = $("progress").classList.toggle("compact");
    setText("background", label(compact ? "expand" : "background"));
  };
  $("open-folder").onclick = async () => {
    if (currentDir && !await window.yakusha.openFolder(currentDir)) {
      showToast({ title:label("folder"), detail:label("failed"), kind:"error" });
    }
  };
  $("dict-text").addEventListener("input", () => { $("to-terms").disabled = !$("dict-text").value; });
  $("manage-key").onclick = () => showSettingsTab("credentials");
  $("suggest").onclick = async () => {
    const source = dictSelectedKey, root = currentDir, draft = $("dict-text").value;
    if (!source || !root || busy()) return;
    if (!configured()) { setup(); return; }
    const sakura = service.apiFormat === "sakura";
    if (sakura && sourceLang() !== "ja") {
      showToast({title:"Sakura",detail:t("service.sakuraLang"),kind:"warning"});
      return;
    }
    if (!await ask(label("suggest"), label(localFormat(service.apiFormat) ? "localSingle" : "single", { model:service.model, endpoint:service.baseUrl || "https://api.openai.com/v1" }), label("suggest"))) return;
    $("suggest").disabled = true;
    try {
      const reply = await window.yakusha.testProvider({
        ...service, ...(sakura ? {maxTokens:"512"} : {}), useStoredKey:!localFormat(service.apiFormat) && $("key-use").checked,
        engine:ui.engine, lang:sourceLang(), entry:{key:source, root},
      });
      if (source !== dictSelectedKey || currentDir !== root || draft !== $("dict-text").value) return;
      if (!reply.ok) throw new Error(providerFailure(reply.error));
      $("dict-text").value = reply.reply;
      $("dict-text").focus();
    } catch (error) {
      showToast({ title:label("suggest"), detail:brief(error.message), kind:"error" });
    } finally { $("suggest").disabled = false; }
  };
  $("to-terms").onclick = async () => {
    const source = dictSelectedKey, target = $("dict-text").value;
    if (!currentDir || !source || !target || busy()) return;
    if (glossaryState.loadedFor !== currentDir) await loadGlossaryFromProject();
    showPage("settings");
    showSettingsTab("glossary");
    $("glossary-source").value = source;
    $("glossary-target").value = target;
    $("glossary-add").focus();
  };
  $("vx-menu").onclick = async () => {
    const root = currentDir;
    if (!root || busy()) return;
    if (glossaryState.loadedFor !== root) await loadGlossaryFromProject();
    if (root !== currentDir || busy() || glossaryState.loadedFor !== root) return;
    showPage("settings");
    showSettingsTab("glossary");
    addVxMenuTerms();
    $("glossary-apply").focus();
  };
  $("play-service").onclick = setup;
  $("play-check").onclick = prepare;
  $("play-restore").onclick = () => run("uninstall");
  $("play-original").onclick = () => launchCurrent(true);
  $("play-dual").onclick = () => run("install",undefined,{dual:true});
  function migrationRows(rows, selected, update) {
    const list = $("migration-rows");
    for (const kind of ["slot","thumbnail","global","system","unknown"]) {
      const group = rows.filter(row => row.kind === kind);
      if (!group.length) continue;
      const heading = document.createElement("h3");
      heading.textContent = label("kind." + kind);
      list.appendChild(heading);
      if (kind === "global" || kind === "system") {
        const warning = document.createElement("p");
        warning.className = "migration-warning";
        warning.textContent = label(kind + "Warning");
        list.appendChild(warning);
      }
      for (const {path,status} of group) {
        const line = document.createElement("label");
        const check = document.createElement("input");
        check.type = "checkbox";
        check.disabled = kind === "unknown" || !["source-only","conflict"].includes(status);
        check.onchange = () => {
          if (check.checked) selected.set(path,{kind,status});
          else selected.delete(path);
          update();
        };
        const file = document.createElement("span");
        file.textContent = path;
        const state = document.createElement("strong");
        state.textContent = label("status." + status);
        if (status === "conflict") state.className = "migration-warning";
        line.append(check,file,state);
        list.appendChild(line);
      }
    }
  }

  async function migrate(create) {
    const root = currentDir;
    if (!root || busy()) return;
    const exe = create && (dualSetup(true).exe || await chooseLauncher(true));
    if ((create && !exe) || root !== currentDir) return;
    choosing = true;
    const dialog = $("migration"), list = $("migration-rows"), apply = $("migration-apply");
    const reverse = $("migration-reverse"), refresh = $("migration-refresh"), close = $("migration-close");
    let source = root, target, token, pending = false, external = {source:"", target:"", sources:[], targets:[]};
    const selected = new Map();
    const route = () => {
      const lines = external.sources?.length
        ? external.sources.map((path,index) => label("externalRoute", {source:path, target:external.targets?.[index] || "—"}))
        : external.source || external.target ? [label("externalRoute", {source:external.source || "—", target:external.target || "—"})] : [];
      return label("route",{source,target}) + (lines.length ? "\n" + lines.join("\n") : "");
    };
    const summary = () => label("selection",{
      count:selected.size, conflicts:[...selected.values()].filter(row => row.status === "conflict").length,
    });
    function lock(value) {
      pending = value;
      close.disabled = reverse.disabled = refresh.disabled = value;
      list.inert = value;
      apply.disabled = value || !selected.size;
    }
    async function request(action) {
      lock(true);
      setText("migration-route",route());
      setText("migration-status",label("working." + action));
      const paths = [...selected.keys()];
      selected.clear();
      list.replaceChildren();
      list.scrollTop = 0;
      try {
        const result = await window.yakusha.migration({action,source,target,exe,token,paths});
        if (!result.ok) throw new Error(result.message || label("failed"));
        if (action === "create") {
          target = result.root;
          setText("migration-route",route());
          setText("migration-status",label("copyReady",{target}));
        } else if (action === "preview") {
          token = result.token;
          external = result.external || {source:"", target:"", sources:[], targets:[]};
          setText("migration-route",route());
          migrationRows(result.rows,selected,() => {
            apply.disabled = !selected.size;
            setText("migration-status",summary());
          });
          setText("migration-status",result.rows.length ? summary() : label("noFiles"));
        } else {
          setText("migration-status",label("migrated",{count:result.files,backup:result.backup}));
          if (target === currentDir) await refreshProjectState(root,ui.engine);
        }
      } catch (error) {
        setText("migration-status",error.message);
        if (action === "create") reverse.hidden = refresh.hidden = true;
      } finally {
        lock(false);
      }
    }
    try {
      target = create ? await window.yakusha.pickSaveFile("Yakusha-CN",label("copyDestination"),[]) :
        await window.yakusha.pickDirectory();
      if (!target || root !== currentDir) return;
      if (create && !await ask(label("createCopy"),label("copyHelp",{exe}) + "\n" + route(),label("createCopy"))) return;
      if (root !== currentDir) return;
      reverse.hidden = refresh.hidden = false;
      reverse.onclick = () => {
        [source,target] = [target,source];
        external = {
          source:external.target || "", target:external.source || "",
          sources:external.targets || [], targets:external.sources || [],
        };
        request("preview");
      };
      refresh.onclick = () => request("preview");
      close.onclick = () => dialog.close();
      dialog.oncancel = event => { if (pending) event.preventDefault(); };
      apply.onclick = async () => {
        const warning = [...selected.values()].some(row => row.kind === "global") ? "\n" + label("globalWarning") : "";
        if (await ask(label("applyMigration"),[route(),summary(),label("overwrite") + warning].join("\n"),
          label("applyMigration")) && root === currentDir) await request("apply");
      };
      dialog.showModal();
      dialog.scrollTop = 0;
      const closed = new Promise(resolve => { dialog.onclose = resolve; });
      await request(create ? "create" : "preview");
      await closed;
    } catch (error) {
      showToast({title:label("migrate"),detail:error.message,kind:"error"});
    } finally {
      list.replaceChildren();
      reverse.onclick = refresh.onclick = close.onclick = apply.onclick = dialog.onclose = dialog.oncancel = null;
      choosing = false;
      render();
    }
  }
  $("create-copy").onclick = () => migrate(true);
  $("migrate-saves").onclick = () => migrate(false);
  $("desktop-shortcut").onclick = async () => {
    const root = currentDir;
    if (!root || busy()) return;
    $("desktop-shortcut").disabled = true;
    try {
      const result = await window.yakusha.desktopShortcut(root);
      if (currentDir !== root) return;
      showToast({title:label("shortcut"),kind:result.ok ? "success" : "error",
        detail:result.ok ? label("shortcutReady",{file:result.file}) : result.message || label("shortcutFailed")});
    } finally { render(); }
  };
  $("export-patch").onclick = async () => {
    const root = currentDir;
    if (!root || busy()) return;
    const entry = dictionaryEntries().find(e => e.key === dictSelectedKey);
    if (entry && $("dict-text").value !== entry.text) {
      showToast({title:label("exportPatch"),detail:t("quality.unsaved"),kind:"warning"});
      return;
    }
    const exe = dualSetup(true).exe || await chooseLauncher(true);
    if (!exe || currentDir !== root) return;
    choosing = true;
    let out,base;
    try {
      const message = label(externalPair() ? "externalPatch" : "patchInfo",{exe,count:ui.translatedCount,pending:ui.pending});
      const deltaInfo = label("deltaInfo",{exe,count:ui.translatedCount,pending:ui.pending});
      if (!await ask(label("exportPatch"),message,label("savePatch"),null,null,deltaInfo)) return;
      if (deltaInfo && $("delta-mode").checked) {
        base = await window.yakusha.pickOpenFile(label("pickBase"),["zip"]);
        if (!base || currentDir !== root) return;
      }
      out = await window.yakusha.pickSaveFile(base ? "YakushaUpdate.zip" : "YakushaPatch.zip",label("exportPatch"),["zip"]);
    } finally { choosing = false; }
    if (out && currentDir === root) await run("export",[root],{
      ...(base ? {format:"delta",base} : {format:"patch"}),exe,out,force:true,"source-lang":sourceLang(),
    });
  };
  $("open-saves").onclick = () => window.yakusha.openFolder((ui.saves || ui.shared).dir);
  $("open-backups").onclick = () => window.yakusha.openFolder((ui.saves || ui.shared).backups);
  $("backup-saves").onclick = async () => {
    const root = currentDir;
    $("backup-saves").disabled = true;
    try {
      const result = await window.yakusha.backupSaves(root);
      if (root !== currentDir) return;
      if (!result.backup) throw new Error(result.message || label("failed"));
      showToast({title:label("backup"),kind:"success",detail:label("backed",{count:result.backup.files,path:result.backup.folder})});
      await refreshProjectState(root,ui.engine);
    } catch (error) {
      showToast({title:label("backup"),kind:"error",detail:error.message});
    } finally { render(); }
  };
  async function updateExternalSaves(root,dirs,added) {
    const result = await window.yakusha.externalSaves(root,dirs);
    if (root !== currentDir) return;
    if (!result?.ok) throw new Error(result?.message || label("failed"));
    const cleared = dirs === null || (Array.isArray(dirs) && !dirs.length);
    showToast({title:label("externalSaves"),kind:"success",
      detail:cleared ? label("externalCleared") : label("externalSaved",{path:added || result.external || ""})});
    await refreshProjectState(root,ui.engine);
  }
  $("external-saves").onclick = async () => {
    const root = currentDir;
    if (!root || busy()) return;
    const dir = await window.yakusha.pickDirectory();
    if (!dir || root !== currentDir) return;
    try { await updateExternalSaves(root,[...currentExternals(),dir],dir); }
    catch (error) { showToast({title:label("externalSaves"),kind:"error",detail:error.message}); }
    finally { render(); }
  };
  $("clear-external-saves").onclick = async () => {
    const root = currentDir;
    const paths = currentExternals();
    if (!root || !paths.length || busy()) return;
    if (!await ask(label("clearExternalSaves"),label("clearExternalHelp",{paths:paths.join("\n")}),label("clearExternalSaves"))) return;
    if (root !== currentDir) return;
    try { await updateExternalSaves(root,null); }
    catch (error) { showToast({title:label("clearExternalSaves"),kind:"error",detail:error.message}); }
    finally { render(); }
  };
  const externalDialog = $("external-saves-dialog");
  function renderExternalManager() {
    const list = $("external-saves-list");
    list.replaceChildren();
    const manager = externalManager;
    if (!manager) return;
    const locked = Boolean(manager.busy || manager.picking);
    if (!manager.dirs.length) {
      const empty = document.createElement("p");
      empty.textContent = label("externalEmpty");
      list.append(empty);
    }
    manager.dirs.forEach((dir,index) => {
      const row = document.createElement("div");
      row.className = "external-save-row";
      const path = document.createElement("span");
      path.className = "external-save-path";
      path.dir = "auto";
      path.textContent = dir;
      path.title = dir;
      const actions = document.createElement("div");
      actions.className = "external-save-actions";
      const addButton = (key, disabled, handler) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "btn small";
        button.textContent = label(key);
        button.disabled = Boolean(disabled || locked);
        button.onclick = handler;
        actions.append(button);
      };
      addButton("externalMoveUp", index === 0, () => reorderExternal(index, index - 1));
      addButton("externalMoveDown", index === manager.dirs.length - 1, () => reorderExternal(index, index + 1));
      addButton("externalRemove", false, () => applyExternalManager(manager.dirs.filter((_, position) => position !== index), "removed", dir));
      row.append(path, actions);
      list.append(row);
    });
    $("external-saves-add").disabled = locked;
    $("external-saves-done").disabled = locked;
    $("external-saves-add").textContent = label("externalAdd");
    $("external-saves-done").textContent = label("externalDone");
  }
  function reorderExternal(from, to) {
    const manager = externalManager;
    if (!manager || manager.busy || manager.picking || to < 0 || to >= manager.dirs.length || from === to) return;
    const next = [...manager.dirs];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    applyExternalManager(next, "reordered");
  }
  async function applyExternalManager(nextDirs, outcome, path) {
    const manager = externalManager;
    if (!manager || manager.busy || manager.picking) return;
    const root = manager.root;
    manager.busy = true;
    setText("external-saves-status", label("externalWorking"));
    renderExternalManager();
    try {
      const result = await window.yakusha.externalSaves(root, nextDirs);
      if (manager !== externalManager || root !== currentDir) return;
      if (!result?.ok) throw new Error(result?.message || label("failed"));
      manager.dirs = result.externals || [];
      setText("external-saves-status", outcome === "removed" ? label("externalRemoved", {path}) :
        outcome === "reordered" ? label("externalReordered") :
        label("externalSaved", {path:path || result.external || ""}));
    } catch (error) {
      if (manager !== externalManager) return;
      setText("external-saves-status", error.message);
      showToast({title:label("externalSaves"),kind:"error",detail:error.message});
    } finally {
      if (manager === externalManager) {
        manager.busy = false;
        renderExternalManager();
      }
    }
  }
  $("manage-external-saves").onclick = () => {
    const root = currentDir;
    if (!root || busy()) return;
    externalManager = {root, dirs:[...currentExternals()], busy:false, picking:false};
    setText("external-saves-status", "");
    renderExternalManager();
    externalDialog.showModal();
  };
  $("external-saves-add").onclick = async () => {
    const manager = externalManager;
    if (!manager || manager.busy || manager.picking) return;
    manager.picking = true;
    renderExternalManager();
    let dir;
    try { dir = await window.yakusha.pickDirectory(); }
    catch (error) {
      if (manager === externalManager) {
        const message = error?.message || label("externalPickFailed");
        setText("external-saves-status", message);
        showToast({title:label("externalSaves"),kind:"error",detail:message});
      }
      return;
    }
    finally {
      manager.picking = false;
      if (manager === externalManager) renderExternalManager();
    }
    if (!dir || manager !== externalManager || manager.root !== currentDir) return;
    await applyExternalManager([...manager.dirs, dir], "added", dir);
  };
  $("external-saves-done").onclick = () => {
    if (externalManager?.busy || externalManager?.picking) return;
    externalDialog.close();
  };
  externalDialog.addEventListener("cancel", event => {
    if (externalManager?.busy || externalManager?.picking) event.preventDefault();
  });
  externalDialog.addEventListener("close", async () => {
    const root = externalManager?.root;
    externalManager = null;
    setText("external-saves-status", "");
    if (root && root === currentDir) await refreshProjectState(root, ui.engine);
    render();
  });
  $("play-import").onclick = () => $("import-run").click();
  $("play-lang").onchange = () => {
    $("source-lang").value = $("play-lang").value;
    patch({lang:sourceLang()});
    ui.verified = false;
    setHidden("verify-stale",false);
    render();
  };
  $("source-lang").addEventListener("change", () => {
    $("play-lang").value = sourceLang();
    patch({lang:sourceLang()});
    ui.verified = false;
    setHidden("verify-stale",false);
    render();
  });
  $("play-key").onclick = () => showSettingsTab("credentials");
  $("nav-dictionary").addEventListener("click", () => {
    if (currentDir && !dictState && !busy()) loadDictionary();
  });
  for (const [id, {provider, baseUrl:url, model, apiFormat}] of Object.entries(presets)) {
    $(id + "-preset").onclick = () => {
      servicePreset = id;
      $("config-provider").value = provider;
      $("config-api-format").value = apiFormat || "chat-completions";
      if (id === "strata") $("config-reasoning").value = "default";
      $("config-base-url").value = url;
      $("config-model").value = model || "";
      $("key-use").checked = false;
      serviceTip(true);
      resetProbe();
      clearModelChoices();
      $(url ? "config-model" : "config-base-url").focus();
      if (id === "magpie") queryModels();
    };
  }
  function edited() {
    if (ui.installed && active !== "extract") patch({ dirty:true });
    if (!active) render();
  }

  for (const id of ["config-base-url", "config-provider", "config-api-format"]) {
    $(id).addEventListener("input", () => {
      $("key-use").checked = false;
      if (id !== "config-api-format" || localFormat(servicePreset) || localFormat($("config-api-format").value)) clearModelChoices();
      const detected = presetFor(readConfigForm());
      if (id === "config-provider" || servicePreset !== "magpie" || ["deepseek","sakura","strata"].includes(detected)) servicePreset = detected;
      serviceTip();
      resetProbe();
    });
  }
  $("config-model").addEventListener("input", () => serviceTip());
  render();
  const ready = window.yakusha.run("config", ["list"], {}, 0, false).then(result => {
    if (!result?.ok || !result.values) return;
    if (configStateKey === "settings.status.draft") {
      loadPrompt(result.values.translationPrompt);
      window.retryView?.load(result.values.fallbackService);
      setService(result, false);
    }
    else applyConfig(result);
  }).catch(() => {});
  const monitorGames = () => [...library.values()].filter(item => item.root).map(({root,title}) => ({root,title:title || baseName(root)}));
  function memoryChanged(undo, counts, stale) {
    outdated = undo && Boolean(stale);
    patch({done:ui.translatedCount,total:ui.total});
    note = t(undo ? "memory.undone" : "memory.done",counts);
    render();
  }
  return { ready, render, busy, start, finish, progress, confirm, setService, edited, saved, chooseLauncher, monitorGames, memoryChanged };
})();
