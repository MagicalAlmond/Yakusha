// The fallback is used only by an explicit dictionary retry. Never switch a
// normal translation, service test or single-line suggestion behind the scenes.
window.retryView = (() => {
  const label = (key, params) => t("retry." + key, params);
  const url = $("fallback-url"), model = $("fallback-model"), format = $("fallback-format");
  const key = $("fallback-key"), reason = $("pending-reason"), service = $("retry-service");
  const form = () => ({baseUrl:url.value.trim().replace(/\/+$/, ""), model:model.value.trim(), apiFormat:format.value, ...outputOptions("fallback")});
  const inputs = [url, model, format, key, $("fallback-magpie"), $("fallback-sakura"), $("fallback-strata"), $("fallback-max-tokens"), $("fallback-reasoning")];
  const local = address => {
    try { return ["127.0.0.1","localhost","[::1]"].includes(new URL(address).hostname); }
    catch { return false; }
  };
  let profile = null, dirty = false, saving = false, sending = false, revision = 0;
  let lastRetry;
  const failedLastTime = source => lastRetry?.requestKeys.has(source) || false;
  function describeRetry() {
    if (!lastRetry) return "";
    const {done, total, pending, causes, stop} = lastRetry;
    const detail = Object.entries(causes).filter(([,count]) => count)
      .map(([type,count]) => label(type) + " " + count);
    return [label("result", {done,total,pending}), ...detail, stop && t(stop)].filter(Boolean).join(" · ");
  }
  function reset() {
    service.value = "primary";
    reason.value = "";
    lastRetry = null;
  }
  const status = message => setText("fallback-state", message);
  const notify = detail => showToast({title:label("title"), detail, kind:"warning", timeout:7000});
  function load(entry) {
    if (dirty || saving) return;
    const saved = entry?.value ? JSON.parse(entry.value) : null;
    if (url.value !== (saved?.baseUrl || "")) key.value = "";
    profile = saved && {...saved, maxTokens:saved.maxTokens || "4096", reasoningEffort:saved.reasoningEffort || "default"};
    setValue("fallback-max-tokens", saved?.maxTokens || "");
    setValue("fallback-reasoning", saved?.reasoningEffort || "default");
    url.value = profile?.baseUrl || "";
    model.value = profile?.model || "";
    format.value = profile?.apiFormat || "chat-completions";
    refresh();
  }
  function setup() {
    showPage("settings");
    showSettingsTab("fallback");
    (profile && !key.value && !local(url.value) ? key : url).focus();
  }
  function destination() {
    if (dirty || !profile || !key.value.trim() && !local(profile.baseUrl)) {
      setup();
      status(label(dirty || !profile ? "needSave" : "needKey"));
      return null;
    }
    return {...profile, provider:"compatible", apiKey:key.value.trim()};
  }
  function refresh() {
    const sakura = format.value === "sakura";
    $("fallback-sakura-tip").hidden = !sakura;
    $("fallback-strata-tip").hidden = format.value !== "strata";
    $("fallback-key-tip").hidden = key.closest("label").hidden = localFormat(format.value);
    $("fallback-options").hidden = sakura;
    if (localFormat(format.value)) key.value = "";
    setText("fallback-status", t(dirty ? "prompt.draft" : profile ? "service.state.configured" : "settings.status.notConfigured"));
    $("fallback-back").hidden = !currentDir;
    $("fallback-clear").disabled = saving || (!profile && !dirty && !key.value);
    $("fallback-save").disabled = saving;
    $("pending-tools").hidden = dictFilter !== "pending";
    setText("dict-empty-copy", t(dictState && dictFilter === "pending" ? "retry.empty" : "dictionary.empty.copy"));
    if (dictFilter !== "pending") return;
    const counts = new Map();
    const matches = visibleDictionaryEntries(true);
    for (const entry of matches) {
      const type = pendingReason(entry);
      counts.set(type, (counts.get(type) || 0) + 1);
      if (entry.incremental) counts.set("incremental",(counts.get("incremental") || 0)+1);
      if (failedLastTime(entry.key)) counts.set("lastRequest", (counts.get("lastRequest") || 0) + 1);
    }
    const selected = reason.value;
    reason.replaceChildren();
    const types = ["", "untouched","filtered","budget","truncated","network","request","invalid"];
    if (counts.has("incremental") || selected === "incremental") types.splice(1,0,"incremental");
    // Keep an emptied result selected so a second click cannot send every row.
    if (lastRetry?.requestKeys.size || selected === "lastRequest") types.push("lastRequest");
    for (const type of types) {
      const count = type ? counts.get(type) || 0 : matches.length;
      reason.add(new Option(label(type || "all") + " (" + count + ")", type));
    }
    reason.value = selected;
    const count = dictSelection.size || (selected ? counts.get(selected) || 0 : matches.length);
    setText("retry-run", label(dictSelection.size ? "selected" : "matches", {count}));
    $("retry-run").disabled = sending || !count;
    const fallback = service.value === "fallback";
    const info = fallback ? (profile && !dirty ? profile.model + " · " + profile.baseUrl : label("needSave")) : "";
    setText("retry-info", [describeRetry(), info, selected === "filtered" && label("filterHint")].filter(Boolean).join(" · "));
  }
  function edit(endpointChanged) {
    if (endpointChanged) {
      key.value = "";
      $("fallback-models").replaceChildren();
    }
    revision++;
    dirty = JSON.stringify(form()) !== JSON.stringify(profile);
    status("");
    refresh();
  }
  url.oninput = () => edit(true);
  model.oninput = () => edit(false);
  format.onchange = () => edit(true);
  $("fallback-max-tokens").oninput = $("fallback-reasoning").onchange = () => edit(false);
  key.oninput = () => { revision++; status(""); refresh(); };
  $("fallback-magpie").onclick = () => {
    url.value = "http://127.0.0.1:3425/v1";
    format.value = "chat-completions";
    model.value = "";
    edit(true);
    model.focus();
  };
  for (const name of ["sakura","strata"]) $("fallback-"+name).onclick = () => {
    url.value = LOCAL_MODEL_URL;
    format.value = name;
    if (name === "strata") $("fallback-reasoning").value = "default";
    model.value = "";
    edit(true);
    url.focus();
  };
  async function persist(clear) {
    if (saving) return;
    if (!clear && !validOutputOptions("fallback")) return;
    const value = form();
    if (!clear && !validLocalModel({...value,provider:"compatible"})) return status(t("service.localUrl"));
    if (!clear && (!value.model || !value.baseUrl)) return status(label("needSave"));
    saving = true;
    revision++;
    for (const input of inputs) input.disabled = true;
    refresh();
    try {
      const args = clear ? ["unset","fallbackService"] : ["set","fallbackService",JSON.stringify(value)];
      const result = await window.yakusha.run("config", args, {}, 0, false);
      if (!result?.ok) throw new Error(result?.error?.message || t("settings.status.failed"));
      dirty = false;
      saving = false;
      if (clear) { key.value = ""; $("fallback-models").replaceChildren(); }
      load(clear ? null : result);
      status(t(clear ? "service.state.cleared" : "service.state.saved"));
    } catch (error) { status(brief(error.message)); }
    finally {
      saving = false;
      for (const input of inputs) input.disabled = false;
      refresh();
    }
  }
  async function probe(list) {
    if (!list && !validOutputOptions("fallback")) return;
    const value = form();
    if (!validLocalModel({...value,provider:"compatible"})) return status(t("service.localUrl"));
    if (!value.baseUrl || !list && !value.model) return status(label("needSave"));
    if (!local(value.baseUrl) && !key.value.trim()) return status(label("needKey"));
    const seq = ++revision;
    const request = {...value, provider:"compatible", useFallback:true, apiKey:key.value.trim()};
    status(t(list ? "service.fetching" : "settings.status.testing"));
    const button = $(list ? "fallback-list" : "fallback-test");
    button.disabled = true;
    try {
      const result = await (list ? window.yakusha.listModels(request) : window.yakusha.testProvider(request));
      if (seq !== revision) return;
      if (!result?.ok) return status(providerFailure(result?.error));
      if (list) {
        const options = $("fallback-models");
        options.replaceChildren();
        if (result.models.length === 1 && mismatchedLocalModel(value.apiFormat,result.models[0])) {
          return status(t("service.localMismatch"));
        }
        for (const name of result.models) options.appendChild(new Option(name, name));
        if (localFormat(value.apiFormat) && result.models.length === 1 && !model.value) {
          model.value = result.models[0];
          edit(false);
        }
        model.focus();
        status(label("models", {count:result.models.length}));
      } else status(t("settings.status.connected") + " · " + result.latencyMs + " ms");
    } catch (error) { if (seq === revision) status(brief(error.message)); }
    finally { button.disabled = false; }
  }
  $("fallback-save").onclick = () => persist(false);
  $("fallback-clear").onclick = () => persist(true);
  $("fallback-list").onclick = () => probe(true);
  $("fallback-test").onclick = () => probe(false);
  $("retry-settings").onclick = () => { service.value = "fallback"; setup(); refresh(); };
  $("fallback-back").onclick = async () => {
    showPage("dictionary");
    if (!dictState && !await loadDictionary()) return;
    if (dictFilter !== "pending") setDictionaryFilter("pending");
    service.value = "fallback";
    refresh();
  };
  reason.onchange = () => { dictPager.page = 1; changeDictionaryPage(); };
  service.onchange = refresh;
  $("retry-run").onclick = async () => {
    if (!currentDir || dictFilter !== "pending" || sending || window.playerView.busy()) return;
    const current = dictionaryEntries().find(e => e.key === dictSelectedKey);
    if (current && $("dict-text").value !== current.text) return notify(t("player.unsavedEntry"));
    const keys = visibleDictionaryEntries().filter(e => !dictSelection.size || dictSelection.has(e.key)).map(e => e.key);
    if (!keys.length) return;
    const root = currentDir;
    sending = true;
    refresh();
    try {
      const failedOnly = reason.value === "lastRequest";
      const batchSize = failedOnly ? (lastRetry?.batchSize ? 6 : 16) : undefined;
      const result = await run("translate", [root], {
        retryKeys:keys, useFallback:service.value === "fallback",
        ...(failedOnly ? {"batch-size":batchSize} : {}),
      });
      if (root === currentDir && Number.isInteger(result?.translated)) {
        lastRetry = {
          batchSize, total:keys.length, done:result.translated, pending:keys.length - result.translated,
          causes:{filtered:result.filtered, budget:result.reasoningBudget, network:result.networkFailed,
            request:result.failedBatches - (result.networkFailed || 0), truncated:result.truncated, invalid:result.formatRejected},
          requestKeys:new Set((result.retryRequestIndices || []).map(i => keys[i])),
          stop:result.stopReason === "E_BALANCE" ? "player.balanceSaved" : result.cancelled ? "player.paused" : "",
        };
        if (dictFilter === "pending" && reason.value === "lastRequest") changeDictionaryPage();
      }
      if (result?.error?.code === "E_DICTIONARY") notify(label("stale"));
    } catch (error) {
      notify(brief(error.message));
    } finally {
      sending = false;
      refresh();
    }
  };
  refresh();
  return {load, refresh, destination, reset, failedLastTime};
})();
