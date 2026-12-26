// Renderer: no Node, no imports. Every capability goes through
// window.yakusha (gui/preload.js); buttons map 1:1 to documented commands
// (docs/gui.md §3), failures branch on envelope.outcome + error.code only —
// never on the message text.

const $ = (id) => document.getElementById(id);
let currentDir = null;
let currentTitle = "";
let selectedInput = null;
let selectedKind = "";
let scanRoot = null;
let runSeq = 0;
let dictState = null;
let dictFilter = "all";
let dictQuery = "";
let dictSelectedKey = "";
let dictSelection = new Set();
let dictProblemKeys = new Set();
let verifyState = null;
let dictRows = [];
let dictRequest = 0;
const dictPager = { id: "dict", size: 100, page: 1 };
const verifyPager = { id: "verify", size: 50, page: 1 };
const dictFilters = ["all", "pending", "translated", "flagged", "marked", "approved"];
let glossaryState = { file: "", entries: [], exists: false, query: "" };
let settingsStatusState = null;

const ui = {
  scanned: false,
  extracted: false,
  translated: false,
  verified: false,
  installed: false,
  engine: "",
  engineVersion: "",
  capabilities: null,
  total: null,
  translatedCount: null,
  pending: null,
  delivery: null,
};

const PAGES = ["overview", "workflow", "dictionary", "monitor", "settings"];
const SETTINGS_TABS = ["service", "fallback", "credentials", "translation", "prompt", "glossary"];
let savedPrompt = "", defaultPrompt = "", savingPrompt = false;
const UI_LANG_KEY = "yakusha.lang";
const LOCALE_PATH_KEY = ["yakusha", "locale-emulator-path"].join(".");
let uiLanguage = "en";

function t(key, params) {
  return typeof YAKUSHA_I18N !== "undefined" ? YAKUSHA_I18N.t(key, params) : key;
}

function commandLabel(command) {
  const key = "cmd." + command;
  const label = t(key);
  return label === key ? command : label;
}

let keyState = null;
let logSummaryState = null;
let modelStatusState = null;
let servicePreset = "";
let modelRequest = 0;
let configValues = null;
let configEmpty = false;
let configStateKey = null;

function setKeyState(key, params) {
  keyState = { key, params };
  setText("key-state", t(key, params));
}

function setLogSummary(key, params) {
  logSummaryState = { key, params };
  setText("log-summary", t(key, params));
}

function setModelStatus(key, params) {
  modelStatusState = { key, params };
  setText("config-model-status", t(key, params));
}

function renderConfigSummary() {
  if (configEmpty) { setText("config-summary", t("config.summary.empty")); return; }
  if (!configValues) { setText("config-summary", t("config.summary.loading")); return; }
  const label = (entry) => entry && entry.value ? entry.value : t("config.notSet");
  setText("config-summary", t("config.summary", {
    provider: label(configValues.provider),
    apiFormat: label(configValues.apiFormat),
    model: label(configValues.model),
    baseUrl: label(configValues.baseUrl),
  }));
}

function setConfigState(key) {
  configStateKey = key;
  setHidden("config-summary", key === "settings.status.draft");
  setText("config-state", key ? t(key) : "");
}

function setSettingsStatus(kind, extra) {
  const previous = settingsStatusState || {};
  settingsStatusState = {
    kind: kind || "notConfigured",
    checked: extra && extra.checked !== undefined ? extra.checked : previous.checked || "",
    roundTrip: extra && extra.roundTrip !== undefined ? extra.roundTrip : previous.roundTrip || "",
    reply: extra && extra.reply !== undefined ? extra.reply : previous.reply || "",
    error: extra?.error || "",
  };
  renderSettingsStatus();
}

function renderSettingsStatus() {
  const values = readConfigForm();
  const deepseek = values.provider === "compatible" && /^https:\/\/api\.deepseek\.com(?:\/v1)?\/?$/i.test(values.baseUrl);
  setText("settings-status-provider", values.apiFormat === "strata" ? "Strata" : values.apiFormat === "sakura" ? "Sakura" : deepseek ? "DeepSeek" : servicePreset === "magpie" ? "Magpie" : values.provider || "—");
  setText("settings-status-endpoint", values.provider === "mock" ? "—" : values.baseUrl || "—");
  const fallback = values.provider && values.model ? "ready" : "notConfigured";
  const state = settingsStatusState || { kind: fallback, checked: "", roundTrip: "" };
  const kind = state.kind === "ready"
    ? values.provider === "mock" ? "demo" : state.checked ? "ready" : "configured"
    : state.kind || fallback;
  setText("settings-status", t("settings.status." + kind));
  setText("settings-status-copy", kind === "checking" ? t("settings.status.testing") : t("settings.status.copy." + kind));
  setText("settings-status-checked", state.checked || t("settings.status.untested"));
  setText("settings-status-roundtrip", state.roundTrip || "—");
  setText("settings-status-reply", state.reply || t("settings.status.replyMissing"));
  const feedback = $("probe-feedback");
  if (feedback) {
    feedback.hidden = !["checking","ready","error"].includes(kind);
    feedback.dataset.kind = kind;
    feedback.textContent = kind === "checking" ? t("settings.status.testing")
      : kind === "error" ? state.error || t("settings.status.copy.error")
      : [t("settings.status.connected"), state.roundTrip, state.reply].filter(Boolean).join(" · ");
  }
  const dot = $("settings-status-dot");
  if (dot && dot.classList) {
    dot.classList.remove("is-ready", "is-busy", "is-error");
    if (kind === "ready") dot.classList.add("is-ready");
    else if (kind === "checking") dot.classList.add("is-busy");
    else if (kind === "error") dot.classList.add("is-error");
  }
}

function resetProbe() {
  setConfigState("settings.status.draft");
  setHidden("setup-back", true);
  setSettingsStatus("draft", { checked:"", roundTrip:"", reply:"" });
}

const LOCAL_MODEL_URL = "http://127.0.0.1:8080/v1";
const localFormat = format => format === "sakura" || format === "strata";
// Both launchers default to port 8080. Don't silently pair a well-known
// model with the other protocol. Custom aliases can still be entered.
function mismatchedLocalModel(format, model) {
  return format === "sakura" && /^qwen4[-_.]/i.test(model) ||
    format === "strata" && /^sakura[-_.]/i.test(model);
}
function validLocalModel(values) {
  if (!localFormat(values.apiFormat)) return true;
  try {
    const url = new URL(values.baseUrl);
    return values.provider === "compatible" && ["http:", "https:"].includes(url.protocol) &&
      ["localhost","127.0.0.1","[::1]"].includes(url.hostname) &&
      !url.username && !url.password && !url.search && !url.hash;
  } catch { return false; }
}
function outputOptions(prefix) {
  if ($(prefix === "config" ? "config-api-format" : "fallback-format")?.value === "sakura") {
    return {maxTokens:"512",reasoningEffort:"default"};
  }
  const limit = $(prefix + "-max-tokens");
  const effort = $(prefix + "-reasoning");
  if (!limit || !effort) return {};
  return {maxTokens:limit.value.trim() || "4096", reasoningEffort:effort.value || "default"};
}

function validOutputOptions(prefix) {
  if ($(prefix + "-options")?.hidden) return true;
  const input = $(prefix + "-max-tokens");
  if (!input || (!input.validity?.badInput && (!input.value ||
      (/^[1-9]\d*$/.test(input.value) && Number.isSafeInteger(Number(input.value)))))) return true;
  $(prefix + "-options").open = true;
  input.focus();
  showToast({title:t("service.maxTokens"), detail:t("service.invalidLimit"), kind:"warning"});
  return false;
}

function providerFailure(error) {
  if (/requires? a loopback/i.test(error?.message)) return t("service.localUrl");
  if (error?.message?.includes("Sakura only supports")) return t("service.sakuraLang");
  const key = {E_BALANCE:"player.balance", E_REASONING_BUDGET:"service.budgetHint",
    E_NETWORK:"service.networkHint", E_CONTENT_FILTER:"retry.filtered", E_TRUNCATED:"retry.truncated"}[error?.code];
  return key ? t(key) : brief(error?.message || t("settings.status.failed"));
}

async function testConnection() {
  if ($("config-test")?.disabled) return;
  if (!validOutputOptions("config")) return;
  const values = readConfigForm();
  if (!values.provider) {
    setSettingsStatus("notConfigured");
    showToast({ title: t("toast.settings"), detail: t("settings.status.noProvider"), kind: "warning", timeout: 6000 });
    return;
  }
  if (values.provider === "compatible" && !values.baseUrl) {
    setSettingsStatus("error");
    showToast({ title: t("toast.settings"), detail: t("settings.status.needBaseUrl"), kind: "warning", timeout: 6000 });
    return;
  }
  const started = Date.now();
  setSettingsStatus("checking", { checked: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }), roundTrip: "", reply: "" });
  const pending = settingsStatusState;
  const buttons = [$("config-test"), $("settings-test")].filter(Boolean);
  for (const button of buttons) button.disabled = true;
  try {
    const result = await window.yakusha.testProvider({ ...values, useStoredKey: !localFormat(values.apiFormat) && $("key-use").checked });
    if (pending !== settingsStatusState) return;
    const ms = result && result.latencyMs !== undefined ? result.latencyMs : Date.now() - started;
    if (!result || result.ok === false) {
      const error = result && result.error;
      const localHint = localFormat(values.apiFormat) && !["E_REASONING_BUDGET","E_TRUNCATED","E_CONTENT_FILTER"].includes(error?.code);
      const detail = localHint ? t(validLocalModel(values) ? "service."+values.apiFormat+"Error" : "service.localUrl") : providerFailure(error);
      setSettingsStatus("error", { roundTrip: ms + " ms", reply: "", error:detail });
      showToast({ title: t("toast.settings"), detail, kind: "error", timeout: 8000 });
      return;
    }
    if (Array.isArray(result.models)) renderModelList(result.models);
    const reply = values.provider === "mock" ? t("player.demo") : result.reply ? brief(result.reply, 80) : "";
    setSettingsStatus("ready", { roundTrip: ms + " ms", reply });
    showToast({
      title: t("toast.settings"),
      detail: reply ? t("settings.status.replyToast", { reply }) : t("settings.status.connected"),
      kind: "success",
      timeout: 6000,
    });
  } catch (error) {
    if (pending !== settingsStatusState) return;
    setSettingsStatus("error", { roundTrip: "—", reply: "" });
    showToast({ title: t("toast.settings"), detail: brief(error && error.message ? error.message : error), kind: "error", timeout: 8000 });
  } finally {
    for (const button of buttons) button.disabled = false;
  }
}

function refreshDictionarySummary() {
  if (!dictState) { setText("dict-summary", t("dictionary.summary")); return; }
  let text = t("dict.summary", { translated: dictState.translated, pending: dictState.pendingCount, keys: dictState.entries.length });
  if (dictState.pendingCount === 0) text += t("dict.nothing");
  setText("dict-summary", text);
}

function dictionaryEntries() {
  return dictState && Array.isArray(dictState.entries) ? dictState.entries : [];
}

function dictionaryValue(entry) {
  if (!entry) return "";
  return typeof entry.text === "string" ? entry.text : "";
}

function dictionaryContext(entry) {
  if (!entry) return "";
  if (Array.isArray(entry.contexts) && entry.contexts.length > 0) return entry.contexts.join(" · ");
  if (typeof entry.contexts === "string" && entry.contexts) return entry.contexts;
  return "";
}

function dictionaryFlagged(entry) {
  return Boolean(entry && (entry.error || dictProblemKeys.has(entry.key)));
}

function pendingReason(entry) {
  if (!entry.error) return "untouched";
  if (entry.error === "E_CONTENT_FILTER") return "filtered";
  if (entry.error === "E_TRUNCATED") return "truncated";
  if (entry.error === "E_REASONING_BUDGET") return "budget";
  if (entry.error === "E_NETWORK") return "network";
  if (entry.error === "E_REQUEST_FAILED") return "request";
  return "invalid";
}

function visibleDictionaryEntries(ignoreReason = false) {
  const query = dictQuery.trim().toLowerCase();
  const reason = !ignoreReason && dictFilter === "pending" && $("pending-reason")?.value;
  return dictionaryEntries().filter((entry) => {
    if (dictFilter === "pending" && !entry.pending) return false;
    if (reason === "incremental") {
      if (!entry.incremental) return false;
    } else if (reason === "lastRequest") {
      if (!window.retryView?.failedLastTime(entry.key)) return false;
    } else if (reason && pendingReason(entry) !== reason) return false;
    if (dictFilter === "translated" && entry.pending) return false;
    if (dictFilter === "flagged" && !dictionaryFlagged(entry)) return false;
    if (["marked", "approved"].includes(dictFilter) && entry.review !== dictFilter) return false;
    if (!query) return true;
    const haystack = [entry.key, dictionaryValue(entry), dictionaryContext(entry)].join(" ").toLowerCase();
    return haystack.includes(query);
  });
}

function refreshDictionaryStats() {
  const entries = dictionaryEntries();
  const pending = entries.filter((entry) => entry.pending).length;
  for (const status of ["marked", "approved"]) {
    setText("dict-count-" + status, dictState ? String(entries.filter((e) => e.review === status).length) : "—");
  }
  const flagged = entries.filter((entry) => dictionaryFlagged(entry)).length;
  const total = dictState ? (Number(dictState.entries ? dictState.entries.length : 0) || 0) : 0;
  const translated = dictState && dictState.translated !== undefined ? dictState.translated : Math.max(0, total - pending);
  setText("dict-stat-total", dictState ? String(total) : "—");
  setText("dict-stat-pending", dictState ? String(dictState.pendingCount !== undefined ? dictState.pendingCount : pending) : "—");
  setText("dict-stat-translated", dictState ? String(translated) : "—");
  setText("dict-stat-flagged", dictState ? String(flagged) : "—");
  setText("dict-count-all", dictState ? String(total) : "—");
  setText("dict-count-pending", dictState ? String(dictState.pendingCount !== undefined ? dictState.pendingCount : pending) : "—");
  setText("dict-count-translated", dictState ? String(translated) : "—");
  setText("dict-count-flagged", dictState ? String(flagged) : "—");
}

function refreshDictionarySelection() {
  window.retryView?.refresh();
  setHidden("dict-confirm", true);
  const count = selectedTranslations().length;
  setText("dict-bulk-state", dictSelection.size ? t("quality.selected", { count: dictSelection.size }) : t("dictionary.bulk.none"));
  const button = $("dict-bulk-clear");
  if (button) button.disabled = count === 0;
  const all = $("dict-select-all");
  if (all) {
    const visible = dictRows;
    const selectedVisible = visible.filter((entry) => dictSelection.has(entry.key)).length;
    all.checked = visible.length > 0 && selectedVisible === visible.length;
    all.indeterminate = selectedVisible > 0 && selectedVisible < visible.length;
  }
}

function refreshReview(entry) {
  const status = entry ? (dictionaryFlagged(entry) ? "flagged" : entry.pending ? "pending" : "translated") : "";
  const label = entry?.pending ? t("retry." + pendingReason(entry)) : status ? t("dictionary.status." + status) : "";
  const [origin,source] = entry?.origin?.split(":") || [];
  setText("dict-selected-meta", [label,entry?.review && t("quality."+entry.review),
    origin && t("memory.origin."+origin,{source})].filter(Boolean).join(" · "));
  for (const [id, value, action] of [["dict-mark", "marked", "mark"], ["dict-approve", "approved", "approve"]]) {
    const button = $(id);
    const active = entry?.review === value;
    button.disabled = !entry || (value === "approved" && !entry.text);
    button.setAttribute("aria-pressed", String(active));
    button.textContent = t("quality." + (active ? "reset" : action));
  }
}

function selectDictionaryEntry(entry) {
  dictSelectedKey = entry ? entry.key : "";
  setText("dict-selected-source", entry ? entry.key : "—");
  setText("dict-selected-target", entry && dictionaryValue(entry) ? dictionaryValue(entry) : "—");
  refreshReview(entry);
  if ($("suggest")) $("suggest").disabled = !entry;
  if ($("to-terms")) $("to-terms").disabled = !entry?.text;
  const keySelect = $("dict-key");
  if (keySelect) {
    // The hidden select is only a keyboard fallback now; keep one option for
    // the selected key instead of materializing a row per dictionary entry.
    keySelect.innerHTML = "";
    if (entry) {
      const option = document.createElement("option");
      option.value = entry.key;
      option.textContent = entry.key;
      keySelect.appendChild(option);
      keySelect.value = entry.key;
    }
  }
  const text = $("dict-text");
  if (text) { text.hidden = false; text.value = entry ? dictionaryValue(entry) : ""; }
  const save = $("dict-save");
  if (save) save.hidden = !entry;
  const clear = $("dict-clear");
  if (clear) clear.disabled = !entry || !dictionaryValue(entry);
}

function pageRows(pager, entries) {
  const pages = Math.max(1, Math.ceil(entries.length / pager.size));
  pager.page = Math.max(1, Math.min(pages, pager.page));
  const start = (pager.page - 1) * pager.size;
  setHidden(pager.id + "-pager", pages === 1);
  const input = $(pager.id + "-page");
  input.value = String(pager.page);
  input.max = String(pages);
  setText(pager.id + "-pages", "/ " + pages);
  $(pager.id + "-prev").disabled = pager.page === 1;
  $(pager.id + "-next").disabled = pager.page === pages;
  return entries.slice(start, start + pager.size);
}

function bindPager(pager, render) {
  const move = (page) => {
    pager.page = Number.isInteger(page) ? page : pager.page;
    render();
  };
  $(pager.id + "-prev").addEventListener("click", () => move(pager.page - 1));
  $(pager.id + "-next").addEventListener("click", () => move(pager.page + 1));
  const input = $(pager.id + "-page");
  input.addEventListener("change", () => move(Number(input.value)));
  input.addEventListener("keydown", (event) => { if (event.key === "Enter") input.blur(); });
}

function changeDictionaryPage() {
  dictSelection.clear();
  const entries = visibleDictionaryEntries();
  const rows = pageRows(dictPager, entries);
  const selected = dictionaryEntries().find((entry) => entry.key === dictSelectedKey);
  // Keep an unsaved draft in the detail panel when searching or paging.
  if (!rows.includes(selected) && (!selected || $("dict-text").value === selected.text)) {
    selectDictionaryEntry(rows[0] || null);
  }
  refreshDictionaryTable(entries, rows);
  $("dict-table-body").scrollTop = 0;
}

function refreshDictionaryTable(entries = visibleDictionaryEntries(), rows = pageRows(dictPager, entries)) {
  const body = $("dict-table-body");
  if (!body) return;
  dictRows = rows;
  const keys = new Set(rows.map((entry) => entry.key));
  for (const key of dictSelection) if (!keys.has(key)) dictSelection.delete(key);
  body.innerHTML = "";
  for (const entry of rows) {
    const row = document.createElement("div");
    row.className = "table-row";
    row.tabIndex = 0;
    if (entry.key === dictSelectedKey) row.classList.add("is-selected");
    const check = document.createElement("input");
    check.type = "checkbox";
    check.className = "row-check";
    check.checked = dictSelection.has(entry.key);
    check.setAttribute("aria-label", entry.key);
    check.addEventListener("click", (event) => {
      if (event && event.stopPropagation) event.stopPropagation();
      if (check.checked) dictSelection.add(entry.key); else dictSelection.delete(entry.key);
      refreshDictionarySelection();
    });
    const source = document.createElement("span");
    source.className = "cell-source";
    source.textContent = entry.key;
    const target = document.createElement("span");
    target.className = "cell-target";
    target.textContent = dictionaryValue(entry) || "—";
    const context = document.createElement("span");
    context.className = "cell-context";
    context.textContent = dictionaryContext(entry) || t("dictionary.context.none");
    const status = document.createElement("span");
    const kind = dictionaryFlagged(entry) ? "review" : entry.pending ? "pending" : "done";
    status.className = "cell-status status-pill " + kind;
    status.textContent = dictionaryFlagged(entry) ? t("dictionary.status.flagged") : entry.pending ? t("dictionary.status.pending") : t("dictionary.status.translated");
    if (entry.pending) status.textContent = t("retry." + pendingReason(entry));
    if (entry.review) {
      const review = t("quality." + entry.review);
      status.title = status.textContent + " · " + review;
      if (!dictionaryFlagged(entry)) status.textContent = review;
    }
    row.appendChild(check);
    row.appendChild(source);
    row.appendChild(target);
    row.appendChild(context);
    row.appendChild(status);
    const choose = () => {
      selectDictionaryEntry(entry);
      for (const child of body.children) if (child.classList) child.classList.remove("is-selected");
      row.classList.add("is-selected");
    };
    row.addEventListener("click", choose);
    row.addEventListener("keydown", (event) => {
      if (event && event.target !== check && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); choose(); }
    });
    body.appendChild(row);
  }
  setHidden("dict-empty", rows.length > 0);
  const total = dictionaryEntries().length;
  setText("dict-count", entries.length === total ? t("dictionary.count", { count: total }) : t("dictionary.countFiltered", { shown: entries.length, total }));
  refreshDictionarySelection();
}

function setDictionaryFilter(filter, page = 1) {
  if ($("pending-reason")) $("pending-reason").value = "";
  dictPager.page = page;
  dictFilter = dictFilters.includes(filter) ? filter : "all";
  for (const name of dictFilters) {
    for (const id of ["dict-filter-" + name, "dict-filter-" + name + "-2"]) {
      $(id)?.classList.toggle("is-active", dictFilter === name);
    }
  }
  changeDictionaryPage();
}

async function jumpToProblem(problem) {
  if (problem.sceneLocation && window.openDialogue) return window.openDialogue(problem.sceneLocation);
  if (!dictState && !(await loadDictionary())) return;
  const entries = dictionaryEntries();
  const index = entries.findIndex((entry) => entry.key === problem.key);
  if (index < 0) {
    showToast({ title: t("toast.verify"), detail: t("quality.missing"), kind: "warning", timeout: 5000 });
    return;
  }
  dictQuery = $("dict-search").value = "";
  selectDictionaryEntry(entries[index]);
  showPage("dictionary");
  setDictionaryFilter("all", Math.floor(index / dictPager.size) + 1);
  const row = $("dict-table-body").children[index % dictPager.size];
  row?.scrollIntoView?.({ block: "nearest" });
  row?.focus?.({ preventScroll: true });
}

function invalidateVerification() {
  ui.verified = false;
  if (verifyState) setHidden("verify-stale", false);
  window.playerView?.edited();
  updateTask();
}

function renderVerifyProblems(envelope) {
  setHidden("verify-stale", true);
  verifyPager.page = 1;
  $("verify-severity").value = "";
  const problems = Array.isArray(envelope.problems) ? envelope.problems : [];
  // Sort once per verification, even when paging through thousands of findings.
  const ordered = problems.slice().sort((a, b) =>
    Number(b.severity === "error") - Number(a.severity === "error") || String(a.kind).localeCompare(String(b.kind)));
  verifyState = { ...envelope, problems: ordered };
  dictProblemKeys = new Set(problems.map((problem) => problem.key).filter(Boolean));
  const kind = $("verify-kind");
  kind.innerHTML = "";
  for (const value of ["", ...Array.from(new Set(problems.map((p) => p.kind).filter(Boolean))).sort()]) {
    const option = document.createElement("option");
    option.value = value;
    const label = t("problem." + value);
    option.textContent = value ? label.startsWith("problem.") ? value : label : t("quality.kind");
    kind.appendChild(option);
  }
  kind.value = "";
  renderProblemPage();
  refreshDictionaryStats();
  refreshDictionaryTable();
}

function renderProblemPage() {
  const envelope = verifyState;
  if (!envelope) return;
  const severity = $("verify-severity").value;
  const kind = $("verify-kind");
  kind.children[0].textContent = t("quality.kind");
  const problems = (envelope.problems || []).filter((problem) =>
    (!severity || (problem.severity === "error" ? "error" : "warning") === severity) &&
    (!kind.value || problem.kind === kind.value));
  const panel = $("verify-panel");
  if (panel) panel.hidden = false;
  setText("verify-summary", t("dictionary.problems.summary", { errors: (envelope && envelope.errors) || 0, warnings: (envelope && envelope.warnings) || 0 }));
  const list = $("verify-problems");
  if (list) {
    list.innerHTML = "";
    list.scrollTop = 0;
    for (const problem of pageRows(verifyPager, problems)) {
      const item = document.createElement("button");
      item.type = "button";
      item.className = "problem-row " + (problem.severity === "error" ? "is-error" : "is-warning");
      const badge = document.createElement("span");
      badge.className = "problem-kind";
      const problemLabel = t("problem." + problem.kind);
      badge.textContent = problemLabel.startsWith("problem.") ? problem.kind || "?" : problemLabel;
      const copy = document.createElement("span");
      copy.className = "problem-copy";
      copy.textContent = brief(problem.detail || problem.target || problem.key || "", 140);
      const jump = document.createElement("span");
      jump.className = "problem-jump";
      jump.textContent = t("dictionary.problems.jump");
      item.appendChild(badge);
      item.appendChild(copy);
      item.appendChild(jump);
      item.title = [problem.key, problem.detail].filter(Boolean).join(" · ");
      item.addEventListener("click", () => jumpToProblem(problem));
      list.appendChild(item);
    }
  }
  setHidden("verify-empty", problems.length > 0);
  setText("verify-empty", t(severity || kind.value ? "quality.noMatches" : "dictionary.problems.empty"));
}

/** Short, one-line summaries for the toast; full envelopes go to the log file. */
function brief(value, max = 120) {
  const text = String(value === undefined || value === null ? "" : value).replace(/\s+/g, " ").trim();
  return text.length > max ? text.slice(0, max - 1) + "…" : text;
}

function baseName(value) {
  const text = String(value || "").replace(/[\\/]+$/, "");
  const parts = text.split(/[\\/]/);
  return parts[parts.length - 1] || text;
}

function setText(id, text, title) {
  const node = $(id);
  if (!node) return;
  node.textContent = text === undefined || text === null ? "" : String(text);
  if (title !== undefined) node.title = title;
}

function setHidden(id, hidden) {
  const node = $(id);
  if (node) node.hidden = hidden;
}

function setValue(id, value) {
  const node = $(id);
  if (node) node.value = value === undefined || value === null ? "" : String(value);
}

function setStatusChip(id, text, kind) {
  const node = $(id);
  if (!node) return;
  node.textContent = text;
  if (!node.classList) return;
  node.classList.remove("is-active", "is-done");
  if (kind === "active") node.classList.add("is-active");
  if (kind === "done") node.classList.add("is-done");
}

function setStage(id, state) {
  const node = $(id);
  if (!node || !node.classList) return;
  node.classList.remove("is-current", "is-done");
  if (state === "current") node.classList.add("is-current");
  if (state === "done") node.classList.add("is-done");
}

function configEntry(entry) {
  if (!entry || entry.value === undefined || entry.value === null) return "";
  return String(entry.value);
}

function summaryFor(command, envelope) {
  if (envelope?.stopReason === "E_BALANCE") return t("player.balanceSaved");
  if (!envelope || (!envelope.ok && envelope.outcome === "error")) {
    const error = envelope && envelope.error;
    if (command === "launch" && error?.code === "E_EXE") {
      return t(error.details?.candidates?.length === 0 ? "player.noExe" : "player.launchFailed");
    }
    if (command === "launch" && error?.code === "E_LOCALE") return t("player.localeMissing");
    return error ? error.code + " · " + brief(error.message) : t("summary.failed");
  }
  const e = envelope;
  if (command === "scan") {
    const bits = [];
    if (e.engine) bits.push(e.engine + (e.engineVersion ? " " + e.engineVersion : ""));
    if (e.gameTitle) bits.push(brief(e.gameTitle, 60));
    if (e.dataFiles !== undefined) bits.push(t("summary.dataFiles", { count: e.dataFiles }));
    if (e.uniqueStrings !== undefined) bits.push(t("summary.strings", { count: e.uniqueStrings }));
    return bits.join(" · ") || t("summary.projectDetected");
  }
  if (command === "extract") {
    return (e.added !== undefined ? t("summary.added", { added: e.added }) : t("summary.dictionaryUpdated")) +
      (e.total !== undefined ? t("summary.total", { total: e.total }) : "");
  }
  if (command === "status" || command === "translate") {
    const head = e.translated !== undefined && e.total !== undefined
      ? t("summary.translatedRatio", { translated: e.translated, total: e.total })
      : t("summary.translationUpdated");
    const tail = e.pending !== undefined ? t("summary.pending", { pending: e.pending }) : "";
    const details = [];
    if (e.recoveryRequests) details.push(t("player.recovered", {count:e.recovered, requests:e.recoveryRequests}));
    if (e.filtered) details.push(t("retry.filtered") + " " + e.filtered);
    if (e.truncated) details.push(t("player.truncated", {count:e.truncated}));
    if (e.budgetHits) details.push(t(e.reasoningBudget ? "player.budget" : "player.budgetRecovered", {hits:e.budgetHits, count:e.reasoningBudget}));
    if (e.ocr?.scope) details.push(t("ocr.outcome",e.ocr));
    if (e.ocr?.budgetHits) details.push("OCR · " + t(e.ocr.reasoningBudget ? "player.budget" : "player.budgetRecovered",
      {hits:e.ocr.budgetHits, count:e.ocr.reasoningBudget}));
    if (e.networkFailed) details.push(t("player.network", {count:e.networkFailed}));
    if (e.formatRejected) details.push(t("player.formatRejected", {count:e.formatRejected}));
    const otherFailures = e.failedBatches - (e.networkFailed || 0);
    if (otherFailures > 0) details.push(t("player.requestFailed", {count:otherFailures}));
    if (e.corrections?.failed) details.push(t("terms.autoFailed"));
    if (e.corrections?.count) details.push(t("terms.auto", e.corrections));
    if (e.corrections?.remainingTerms || e.corrections?.remainingTraditional) {
      details.push(t("terms.autoReview", {terms:e.corrections.remainingTerms, trad:e.corrections.remainingTraditional}));
    }
    if (e.pluginCandidates?.total) {
      details.push(t("summary.pluginCandidates", {
        total:e.pluginCandidates.total, translated:e.pluginCandidates.translated, pending:e.pluginCandidates.pending,
      }));
      if (e.pluginCandidates.needsReinstall) details.push(t("summary.pluginParamsStale"));
    }
    return [head + tail, ...details].join(" · ");
  }
  if (command === "verify") {
    return (e.translated !== undefined ? t("summary.translatedRatio", { translated: e.translated, total: e.total }) : t("summary.verificationComplete")) +
      (e.rejected ? t("summary.rejected", { rejected: e.rejected }) : "") +
      (envelope.outcome === "findings" ? t("summary.findings") : "");
  }
  if (command === "install") {
    if (e.native) {
      const files = e.native.files ? e.native.files.length : 0;
      return t("summary.nativeLayer", { files }) +
        (e.native.dictionaryEntries !== undefined ? t("summary.nativeStrings", { entries: e.native.dictionaryEntries }) : "");
    }
    if (e.patch) return t("summary.patchLayer", { entries: e.patch.entries || 0, files: e.patch.files || 0 });
    return t("summary.installed");
  }
  if (command === "uninstall") return e.restored ? t("summary.uninstalledRestored") : t("summary.uninstalled");
  if (command === "export" && e.format === "patch") return t("player.patchSaved",{count:e.entries,path:e.out});
  if (command === "export" && e.format === "delta") return t("player.deltaSaved",{path:e.out,size:Math.ceil(e.bytes/1024)});
  if (command === "export") return (e.entries !== undefined ? t("summary.entries", { entries: e.entries }) : t("summary.exported")) + (e.format ? " · " + e.format : "");
  if (command === "import") {
    return (e.read !== undefined ? t("summary.read", { read: e.read }) : t("summary.imported")) +
      (e.applied !== undefined ? t("summary.applied", { applied: e.applied }) : "") +
      (e.skipped !== undefined ? t("summary.skipped", { skipped: e.skipped }) : "");
  }
  if (command === "launch") return e.pid ? t("summary.gameStartedPid", { pid: e.pid }) : t("summary.gameStarted");
  if (command === "doctor") return e.verdict ? t("summary.verdict", { verdict: e.verdict }) : t("summary.checkComplete");
  if (command === "speaker") return e.entries !== undefined ? t("summary.namesAcross", { names: e.names || 0, entries: e.entries }) : t("summary.speakerUpdated");
  if (command === "terms") return e.names !== undefined ? t("summary.namesMined", { names: e.names }) : t("summary.termsMined");
  if (command === "images") return t("summary.images", { candidates: e.candidates || 0, overrides: e.overrides?.configured || 0 });
  if (command === "ocr") {
    const confidence = e.confidence === null || e.confidence === undefined ? "" : " · " + e.confidence + "%";
    return t("summary.ocr", { segments: e.segments?.length || 0, confidence });
  }
  if (command === "config") {
    if (e.values) return t("summary.configLoaded");
    if (e.action === "set") return t("summary.configSaved", { key: e.key });
    if (e.action === "unset") return t("summary.configCleared", { key: e.key });
    return t("summary.configuration");
  }
  return t("summary.completed");
}

let toastNodes = [];

function dismissToast(node) {
  if (!node) return;
  if (node._toastTimer) { clearTimeout(node._toastTimer); node._toastTimer = null; }
  if (typeof node.remove === "function") node.remove(); else node.hidden = true;
  const index = toastNodes.indexOf(node);
  if (index >= 0) toastNodes.splice(index, 1);
}

function scheduleToastDismiss(node, timeout) {
  if (!timeout) return;
  if (node._toastTimer) clearTimeout(node._toastTimer);
  node._toastTimer = setTimeout(() => dismissToast(node), timeout);
  if (node._toastTimer && typeof node._toastTimer.unref === "function") node._toastTimer.unref();
}

function showToast({ title, detail, kind = "info", timeout = 4200 }) {
  const node = document.createElement("div");
  node.className = "toast toast-" + kind;
  node.textContent = detail ? title + " — " + detail : title;
  node.title = detail || title;
  node.dataset.kind = kind;
  node.addEventListener("click", () => dismissToast(node));
  node.addEventListener("keydown", (event) => {
    if (event && (event.key === "Enter" || event.key === " ")) dismissToast(node);
  });
  const stack = $("toasts");
  if (stack) stack.appendChild(node);
  toastNodes.push(node);
  while (toastNodes.length > 4) dismissToast(toastNodes[0]);
  scheduleToastDismiss(node, timeout);
  return { node };
}

function updateToast(handle, { title, detail, kind = "success", timeout = 4200 }) {
  if (!handle || !handle.node) return showToast({ title, detail, kind, timeout });
  const node = handle.node;
  node.className = "toast toast-" + kind;
  node.textContent = detail ? title + " — " + detail : title;
  node.title = detail || title;
  node.dataset.kind = kind;
  scheduleToastDismiss(node, timeout);
  return handle;
}

function updateInputLine() {
  const line = $("project-input");
  if (!line) return;
  const distinct = selectedInput && selectedInput !== scanRoot;
  if (!selectedInput || (selectedKind !== "file" && !distinct)) {
    line.hidden = true; line.textContent = ""; line.title = ""; return;
  }
  const label = selectedKind === "file" ? t("input.file") : selectedKind === "directory" ? t("input.folder") : t("input.path");
  line.hidden = false;
  line.textContent = t("input.selected", { label, path: selectedInput });
  line.title = selectedInput;
}

function setProjectLine(text) {
  setText("project-line", text, text);
}

function setProjectTitle(title) {
  const resolved = title || t("project.none");
  setText("project-title", resolved, resolved);
  setText("sidebar-project-name", resolved, resolved);
}

const pageOffsets = new Map();

/** Show page navigation without rebuilding any panel (running jobs keep their state). */
function showPage(name) {
  const page = PAGES.includes(name) ? name : "overview";
  const previous = document.body.dataset.page;
  const workspace = $("workspace");
  if (workspace && previous !== page) pageOffsets.set(previous, workspace.scrollTop);
  document.body.dataset.page = page;
  window.monitorView?.open(page);
  for (const id of PAGES) {
    setHidden("page-" + id, id !== page);
    const nav = $("nav-" + id);
    if (!nav || !nav.classList) continue;
    nav.classList.remove("is-active");
    if (id === page) nav.classList.add("is-active");
    if (typeof nav.setAttribute === "function") nav.setAttribute("aria-current", id === page ? "page" : "false");
  }
  if (workspace && previous !== page) {
    const top = pageOffsets.get(page) || 0;
    if (workspace.scrollTo) workspace.scrollTo({ top, behavior:"instant" });
    else workspace.scrollTop = top;
  }
  if (page === "settings" && currentDir && glossaryState.loadedFor !== currentDir) loadGlossaryFromProject();
}

function showSettingsTab(name) {
  const tab = SETTINGS_TABS.includes(name) ? name : "service";
  if (document.body.dataset.page === "settings") $("workspace")?.scrollTo?.({top:0, behavior:"instant"});
  for (const id of SETTINGS_TABS) {
    setHidden("settings-" + id, id !== tab);
    const button = $("tab-" + id);
    if (!button || !button.classList) continue;
    button.classList.remove("is-active");
    if (id === tab) button.classList.add("is-active");
    if (typeof button.setAttribute === "function") {
      button.setAttribute("aria-selected", id === tab ? "true" : "false");
      button.setAttribute("tabindex", id === tab ? "0" : "-1");
    }
  }
}

/** Remember what the user chose and what the next scan should receive. */
function setProjectInput(input, kind, target) {
  selectedInput = input || null;
  selectedKind = kind || "";
  scanRoot = target || input || null;
  updateInputLine();
  if (!currentDir) {
    setProjectTitle(scanRoot ? t("project.selecting", { name: baseName(scanRoot) }) : t("project.none"));
    setProjectLine(scanRoot ? t("project.state.scanning") : t("project.dropHint"));
  }
}

/** Show the canonical root the scan resolved, which commands then operate on. */
function showProjectRoot(root, title) {
  if (currentDir !== root) window.retryView?.reset();
  currentDir = root || null;
  currentTitle = title || "";
  const label = currentTitle || (root ? baseName(root) : "");
  if (root) {
    setProjectTitle(currentTitle || baseName(root));
    setProjectLine(t("project.state.ready"));
    setText("project-card-title", label);
    setText("project-card-line", root, root);
    setText("project-state", t("project.state.ready"));
    if (!selectedInput) { selectedInput = root; selectedKind = "directory"; scanRoot = root; updateInputLine(); }
  } else {
    setProjectTitle(t("project.none"));
    setProjectLine(t("project.dropHint"));
    setText("project-card-title", t("project.card.none"));
    setText("project-card-line", t("project.card.hint"));
    setText("project-state", t("project.state.waiting"));
  }
}

/** Show what the next Install will actually write, in the exact terms of docs/gui.md §6. */
function showDelivery(caps, bundled = false) {
  const card = $("delivery");
  if (!card) return;
  const tiers = typeof YAKUSHA_DELIVERY_TIERS !== "undefined" ? YAKUSHA_DELIVERY_TIERS : null;
  const runtime = caps ? caps.runtime : null;
  const tier = tiers ? tiers[runtime === null || runtime === undefined ? "none" : runtime] : null;
  if (!tier) { card.hidden = true; ui.delivery = null; return; }
  card.hidden = false;
  ui.delivery = tier.key;
  const title = tier.titleKey ? t(tier.titleKey) : tier.title;
  const entry = text => bundled ? text.replace("js/plugins.js", "index.html") : text;
  const summary = entry(tier.summaryKey ? t(tier.summaryKey) : tier.summary);
  const cautionText = entry(tier.cautionKey ? t(tier.cautionKey) : tier.caution || "");
  setText("delivery-tier", tier.key);
  setText("delivery-title", title);
  setText("delivery-copy", summary);
  const caution = $("delivery-caution");
  if (caution) { caution.textContent = cautionText; caution.hidden = !cautionText; }
  setText("health-delivery", tier.key);
}

function hideDelivery() {
  setHidden("delivery", true);
  ui.delivery = null;
}

/** localStorage can throw when the profile is read-only; recent projects are best effort. */
function recentStorage() {
  try { return window.localStorage || null; } catch { return null; }
}

/** Render successfully scanned games in the rail, below the workspace pages. */
function renderRecent() {
  const row = $("recent");
  const list = $("recent-list");
  if (!row || !list) return;
  const items = typeof YAKUSHA_RECENT !== "undefined" ? YAKUSHA_RECENT.read(recentStorage()) : [];
  const projects = $("glossary-project");
  projects.innerHTML = "";
  for (const item of items) {
    if (item.root === currentDir) continue;
    const option = document.createElement("option");
    option.value = item.root;
    option.title = item.root;
    option.textContent = (item.title || baseName(item.root)) + " · " + item.engine;
    projects.appendChild(option);
  }
  setHidden("glossary-recent", !currentDir || !projects.children.length);
  list.innerHTML = "";
  if (items.length === 0) { row.hidden = true; return; }
  for (const entry of items) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "recent-chip";
    chip.title = entry.root;
    const name = document.createElement("span");
    name.className = "recent-name";
    name.textContent = entry.title || baseName(entry.root) || entry.root;
    const engine = document.createElement("span");
    engine.className = "recent-engine";
    engine.textContent = entry.engine || "";
    chip.appendChild(name);
    chip.appendChild(engine);
    chip.addEventListener("click", () => {
      if (window.playerView?.busy()) return;
      const input = entry.input || entry.root;
      const target = entry.scan || entry.root;
      currentDir = null;
      currentTitle = "";
      setProjectInput(input, input === target ? "directory" : "file", target);
      showPage("overview");
      run("scan", [target]);
    });
    list.appendChild(chip);
  }
  row.hidden = false;
}

/** Remember a successful scan; a failed scan never enters the recent list. */
function rememberProject(envelope) {
  if (!envelope || !envelope.root || typeof YAKUSHA_RECENT === "undefined") return;
  try {
    YAKUSHA_RECENT.add(recentStorage(), {
      root: envelope.root,
      input: selectedInput || envelope.root,
      scan: scanRoot || envelope.root,
      engine: envelope.engine || "",
      title: envelope.gameTitle || "",
    });
  } catch { /* best effort */ }
  renderRecent();
}

function updateStages() {
  const prepareState = ui.scanned && ui.extracted ? "done" : "current";
  const translateState = ui.verified ? "done" : ui.extracted ? "current" : "next";
  const deliverState = ui.installed ? "done" : ui.verified ? "current" : "next";
  setStage("stage-prepare", prepareState);
  setStage("stage-translate", translateState);
  setStage("stage-deliver", deliverState);
  setStage("route-prepare", prepareState);
  setStage("route-translate", translateState);
  setStage("route-deliver", deliverState);
  const statusLabel = (state) => state === "done" ? t("stage.status.done") : state === "current" ? t("stage.status.now") : t("stage.status.later");
  setText("stage-prepare-status", statusLabel(prepareState));
  setText("stage-translate-status", statusLabel(translateState));
  setText("stage-deliver-status", statusLabel(deliverState));
  setText("route-prepare-status", statusLabel(prepareState));
  setText("route-translate-status", statusLabel(translateState));
  setText("route-deliver-status", statusLabel(deliverState));
  const chip = ui.installed ? t("task.installed") : ui.verified ? t("task.readyInstall") : ui.scanned ? t("task.inProgress") : t("task.ready");
  setStatusChip("task-state", chip, ui.installed ? "done" : ui.scanned ? "active" : "");
  const progress = ui.installed ? 100 : ui.verified ? 80 : ui.translated ? 60 : ui.extracted ? 40 : ui.scanned ? 20 : 0;
  const fill = $("rail-progress-fill");
  if (fill && fill.style) fill.style.width = progress + "%";
  const railState = !currentDir ? t("project.state.waiting") : ui.installed ? t("task.installed") : ui.verified ? t("task.readyInstall") : ui.scanned ? t("task.inProgress") : t("project.state.ready");
  setText("rail-project-state", railState);
}

function updateTask() {
  let key = "pick";
  let action = "pick";
  if (ui.installed) {
    key = "installed";
    action = "launch";
  } else if (ui.verified) {
    key = "verified";
    action = "install";
  } else if (ui.translated) {
    key = "translated";
    action = "verify";
  } else if (ui.extracted) {
    key = "extracted";
    action = "translate";
  } else if (ui.scanned) {
    key = "scanned";
    action = "extract";
  }
  setText("task-title", t("task." + key + ".title"));
  setText("task-copy", t("task." + key + ".copy"));
  const primary = $("primary-action");
  if (primary) { primary.textContent = t("task." + key + ".button"); primary.dataset.action = action; }
  setHidden("task-stats", !(ui.scanned || ui.extracted || ui.translated));
  if (ui.total !== null) setText("stat-total", ui.total);
  if (ui.translatedCount !== null) setText("stat-translated", ui.translatedCount);
  if (ui.pending !== null) setText("stat-pending", ui.pending);
  setHidden("task-secondary", !ui.extracted);
  updateStages();
  updateLaunchButtons();
}

function updateHealth() {
  setText("health-engine", ui.engine ? ui.engine + (ui.engineVersion ? " " + ui.engineVersion : "") : "—");
  setText("health-strings", ui.total === null ? "—" : String(ui.total));
  setText("health-translated", ui.translatedCount === null ? "—" : String(ui.translatedCount));
  setText("health-delivery", ui.delivery || "—");
}

function setLastRunBusy(command, target) {
  setText("last-run-title", t("toast.running", { command: commandLabel(command) }));
  setText("last-run-detail", target ? t("toast.workingOn", { target }) : t("toast.working"));
  setText("last-run-time", t("toast.now"));
  const card = $("last-run");
  if (card && card.classList) { card.classList.remove("is-error", "is-success"); }
}

function setLastRunResult(command, envelope) {
  const summary = summaryFor(command, envelope);
  setText("last-run-title", t(envelope.ok ? "toast.complete" : "toast.failed", { command: commandLabel(command) }));
  setText("last-run-detail", summary);
  const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  setText("last-run-time", time);
  const card = $("last-run");
  if (card && card.classList) {
    card.classList.remove("is-error", "is-success");
    card.classList.add(envelope.ok ? "is-success" : "is-error");
  }
}

function updateLaunchButtons() {
  const dual = ui.engine === "rgss" || Boolean(ui.shared?.target);
  const launchable = ui.capabilities ? ui.capabilities.launch === true : false;
  setHidden("launch-run", dual);
  setHidden("launch-original", !dual);
  setHidden("launch-translated", !dual);
  const single = $("launch-run");
  if (single) { single.disabled = !launchable; single.title = launchable ? "" : t("launch.unavailable"); }
  const original = $("launch-original");
  if (original) { original.disabled = !launchable; original.title = launchable ? "" : t("launch.unavailable"); }
  const translated = $("launch-translated");
  if (translated) {
    const hasText = ui.translatedCount !== null ? Number(ui.translatedCount) > 0 : ui.translated;
    const ready = launchable && ui.installed && hasText;
    translated.disabled = !ready;
    translated.title = !hasText ? t("launch.notTranslated") : !ui.installed ? t("launch.installFirst") : launchable ? "" : t("launch.unavailable");
  }
  const workflow = $("workflow-launch");
  if (workflow) { workflow.disabled = !launchable; workflow.title = launchable ? "" : t("launch.scanFirst"); }
}

function setUiLanguage(lang, persist) {
  if (typeof YAKUSHA_I18N === "undefined") return;
  uiLanguage = YAKUSHA_I18N.setLanguage(lang);
  YAKUSHA_I18N.apply(document);
  if (document.documentElement) document.documentElement.lang = uiLanguage;
  setValue("ui-language", uiLanguage);
  if (persist) { try { localStorage.setItem(UI_LANG_KEY, uiLanguage); } catch { /* storage is optional */ } }
  refreshLanguageDependentUi();
  window.monitorView?.refresh();
  window.playerView?.render();
}

function refreshLanguageDependentUi() {
  renderPrompt();
  updateInputLine();
  if (currentDir) showProjectRoot(currentDir, currentTitle);
  else if (scanRoot) {
    setProjectTitle(t("project.selecting", { name: baseName(scanRoot) }));
    setProjectLine(t("project.scanning", { root: scanRoot }));
  } else {
    setProjectTitle(t("project.none"));
    setProjectLine(t("project.dropHint"));
  }
  updateTask();
  updateHealth();
  updateStages();
  updateLaunchButtons();
  renderRecent();
  renderConfigSummary();
  if (configStateKey) setText("config-state", t(configStateKey));
  if (keyState) setText("key-state", t(keyState.key, keyState.params));
  if (logSummaryState) setText("log-summary", t(logSummaryState.key, logSummaryState.params));
  if (modelStatusState) setText("config-model-status", t(modelStatusState.key, modelStatusState.params));
  renderSettingsStatus();
  renderLocaleLauncher();
  refreshDictionarySummary();
  refreshDictionaryStats();
  refreshDictionaryTable();
  renderProblemPage();
  refreshReview(dictionaryEntries().find((e) => e.key === dictSelectedKey));
  setRailCollapsed(document.body.classList.contains("rail-collapsed"));
}

function localeLauncherPath() {
  try { return String(localStorage.getItem(LOCALE_PATH_KEY) || ""); } catch { return ""; }
}

function renderLocaleLauncher(state) {
  const input = $("locale-path-input");
  const status = $("locale-path-state");
  if (!input || !status) return;
  const configured = localeLauncherPath();
  input.value = configured;
  setText("locale-path-state", state || (configured ? t("locale.configured") : t("locale.notConfigured")));
}

function saveLocaleLauncherPath(value) {
  const next = String(value || "").trim();
  try {
    if (next) localStorage.setItem(LOCALE_PATH_KEY, next);
    else localStorage.removeItem(LOCALE_PATH_KEY);
  } catch { /* local preferences are optional */ }
  renderLocaleLauncher();
  return next;
}

async function refreshProjectState(root, engine) {
  if (!root || typeof window.yakusha.projectState !== "function") return;
  try {
    const state = await window.yakusha.projectState(root, engine);
    if (root !== currentDir || !state || state.ok === false) return;
    ui.readable = true;
    ui.icon = state.icon || "";
    ui.launchers = state.launchers || [];
    ui.shared = state.shared;
    ui.saves = state.saves;
    const dictionary = state.dictionary || {};
    if (dictionary.translated !== undefined) ui.translatedCount = dictionary.translated;
    if (dictionary.exists && dictionary.total !== undefined) ui.total = dictionary.total;
    if (dictionary.pending !== undefined) ui.pending = dictionary.pending;
    ui.filtered = dictionary.filtered || 0;
    ui.translated = Number(dictionary.translated || 0) > 0;
    ui.extracted = Boolean(dictionary.exists);
    ui.installed = state.installed ?? Boolean(state.native?.installed);
    ui.repair = Boolean(state.needsRepair);
    updateTask();
    updateHealth();
  } catch { /* project state is convenience, not a gate */ }
}

function renderPrompt(message = "") {
  const field = $("translation-prompt");
  if (!field || !defaultPrompt) return;
  const value = field.value.trim();
  const changed = value !== savedPrompt;
  field.disabled = savingPrompt;
  $("prompt-save").disabled = savingPrompt || !changed || !value || value.length > field.maxLength;
  $("prompt-reset").disabled = savingPrompt || field.value === defaultPrompt;
  setText("prompt-count", field.value.length + " / " + field.maxLength);
  setText("prompt-status", t(changed ? "prompt.draft" : value === defaultPrompt ? "prompt.default" : "prompt.custom"));
  setText("prompt-state", message || (!value ? t("prompt.empty") : ""));
}

function loadPrompt(entry) {
  const field = $("translation-prompt");
  if (!entry?.defaultValue || !field || savingPrompt) return;
  // Saving a service or OCR setting also reloads configuration. Keep drafts.
  const dirty = savedPrompt && field.value.trim() !== savedPrompt;
  defaultPrompt = entry.defaultValue;
  savedPrompt = entry.value;
  if (!dirty) field.value = savedPrompt;
  renderPrompt();
}

async function savePrompt() {
  const field = $("translation-prompt");
  const value = field.value.trim();
  if (!value || !defaultPrompt || savingPrompt || value === savedPrompt) return;
  savingPrompt = true;
  renderPrompt();
  let message;
  try {
    const args = value === defaultPrompt ? ["unset", "translationPrompt"] : ["set", "translationPrompt", value];
    const result = await window.yakusha.run("config", args, {}, 0, false);
    if (!result?.ok) throw new Error(result?.error?.message || t("settings.status.failed"));
    savedPrompt = result.value ?? defaultPrompt;
    field.value = savedPrompt;
    message = t("prompt.saved");
  } catch (error) {
    message = brief(error?.message || error);
    showToast({ title:t("tab.prompt"), detail:message, kind:"error", timeout:8000 });
  } finally {
    savingPrompt = false;
    renderPrompt(message);
  }
}

function applyConfig(envelope, savedPreset) {

  const values = envelope && envelope.values ? envelope.values : null;
  if (!values) return;
  loadPrompt(values.translationPrompt);
  window.retryView?.load(values.fallbackService);
  const provider = configEntry(values.provider);
  const model = configEntry(values.model);
  const baseUrl = configEntry(values.baseUrl);
  const apiFormat = configEntry(values.apiFormat) || "chat-completions";
  const previous = readConfigForm();
  if (previous.provider !== provider || previous.baseUrl !== baseUrl || previous.model !== model) {
    clearModelChoices();
    $("key-use").checked = false;
  }
  const select = $("config-provider");
  if (select) select.value = provider;
  setValue("config-api-format", apiFormat);
  setValue("config-max-tokens", values.maxTokens?.source === "default" ? "" : configEntry(values.maxTokens));
  setValue("config-reasoning", configEntry(values.reasoningEffort) || "default");
  setValue("config-model", model);
  setValue("config-base-url", baseUrl);
  setValue("translation-mode", configEntry(values.translationMode) || "simple");
  setValue("ocr-provider", configEntry(values.ocrProvider) || "local");
  setValue("ocr-scope", configEntry(values.ocrScope) || "all");
  setValue("ocr-url", configEntry(values.ocrUrl));
  setValue("ocr-path", configEntry(values.ocrPath));
  setValue("ocr-language", configEntry(values.ocrLanguage) || "jpn");
  setValue("ocr-psm", configEntry(values.ocrPsm) || "6");
  setValue("ocr-tessdata", configEntry(values.tessdataDir));
  updateOcrProviderFields();
  configValues = values;
  window.playerView?.setService(envelope, true, savedPreset);
  configEmpty = false;
  renderConfigSummary();
  setHidden("service-banner", Boolean(provider));
  if (provider) setConfigState("service.state.configured");
  setSettingsStatus(provider && (model || provider === "mock") ? "ready" : "notConfigured", { checked: "", roundTrip: "", reply:"" });
}

function readConfigForm() {
  const provider = $("config-provider") ? $("config-provider").value.trim() : "";
  const apiFormat = $("config-api-format") ? $("config-api-format").value.trim() : "chat-completions";
  const model = $("config-model") ? $("config-model").value.trim() : "";
  const baseUrl = $("config-base-url") ? $("config-base-url").value.trim() : "";
  return { provider, apiFormat, model, baseUrl, ...outputOptions("config") };
}

async function saveConfigForm() {
  if (!validOutputOptions("config")) return;
  if (window.playerView?.ready) await window.playerView.ready;
  const values = readConfigForm();
  const preset = servicePreset;
  if (!validLocalModel(values)) {
    showToast({title:t("toast.settings"),detail:t("service.localUrl"),kind:"warning"});
    return;
  }
  if (!values.provider) { showToast({ title: t("toast.settings"), detail: t("service.chooseProvider"), kind: "warning", timeout: 6000 }); return; }
  if ((values.provider === "openai" || values.provider === "compatible") && !values.model) {
    showToast({ title: t("toast.settings"), detail: t("service.modelRequired"), kind: "warning", timeout: 6000 }); return;
  }
  if (values.provider === "compatible" && !values.baseUrl) {
    showToast({ title: t("toast.settings"), detail: t("service.baseUrlRequired"), kind: "warning", timeout: 6000 }); return;
  }
  const jobs = [["provider", values.provider], ["apiFormat", values.apiFormat || "chat-completions"]];
  if (values.baseUrl) jobs.push(["baseUrl", values.baseUrl]);
  else if (values.provider === "openai") jobs.push(["baseUrl", "https://api.openai.com/v1"]);
  if (values.model) jobs.push(["model", values.model]);
  // Sakura has a separate fixed budget. Preserve the user's normal model settings.
  if (values.apiFormat !== "sakura" && values.maxTokens) jobs.push(["maxTokens", values.maxTokens], ["reasoningEffort", values.reasoningEffort]);
  try {
    for (const [key, value] of jobs) {
      const envelope = await window.yakusha.run("config", ["set", key, value], {}, 0, false);
      if (!envelope || envelope.ok === false) {
        showToast({ title: t("toast.settings"), detail: summaryFor("config", envelope), kind: "error", timeout: 8000 });
        return;
      }
    }
    const current = await window.yakusha.run("config", ["list"], {}, 0, false);
    if (!current?.ok) throw new Error(current?.error?.message || t("settings.status.failed"));
    const tested = settingsStatusState;
    applyConfig(current, preset);
    if (tested?.checked && tested.kind === "ready" && JSON.stringify(values) === JSON.stringify(readConfigForm())) {
      setSettingsStatus("ready", tested);
    }
    setConfigState("service.state.saved");
    window.playerView?.saved();
    showToast({ title: t("toast.settings"), detail: t("service.savedToast"), kind: "success", timeout: 6000 });
  } catch (error) {
    showToast({ title: t("toast.settings"), detail: brief(error && error.message ? error.message : error), kind: "error", timeout: 8000 });
  }
}

async function clearConfigForm() {
  if (window.playerView?.ready) await window.playerView.ready;
  try {
    const clearKeys = ["provider", "model", "baseUrl", "apiFormat"];
    if ($("config-max-tokens")) clearKeys.push("maxTokens", "reasoningEffort");
    for (const key of ["translationMode", "ocrScope", "ocrProvider", "ocrUrl", "ocrPath", "ocrLanguage", "ocrPsm", "tessdataDir"]) {
      if (configValues && Object.hasOwn(configValues, key)) clearKeys.push(key);
    }
    for (const key of clearKeys) {
      const envelope = await window.yakusha.run("config", ["unset", key], {}, 0, false);
      if (!envelope || envelope.ok === false) {
        showToast({ title: t("toast.settings"), detail: summaryFor("config", envelope), kind: "error", timeout: 8000 });
        return;
      }
    }
    const select = $("config-provider"); if (select) select.value = "";
    setValue("config-api-format", "chat-completions");
    setValue("config-max-tokens", "");
    setValue("config-reasoning", "default");
    setValue("config-model", "");
    setValue("config-base-url", "");
    setValue("ocr-scope", "all");
    setValue("translation-mode", "simple"); setValue("ocr-provider", "local"); setValue("ocr-url", ""); setValue("ocr-path", ""); setValue("ocr-language", "jpn"); setValue("ocr-psm", "6"); setValue("ocr-tessdata", "");
    updateOcrProviderFields();
    clearModelChoices();
    configValues = null;
    configEmpty = true;
    renderConfigSummary();
    window.playerView?.setService({ values: {} });
    setConfigState("service.state.cleared");
    setSettingsStatus("notConfigured", { checked: "", roundTrip: "", reply:"" });
    setHidden("service-banner", false);
    showToast({ title: t("toast.settings"), detail: t("service.clearedToast"), kind: "success", timeout: 6000 });
  } catch (error) {
    showToast({ title: t("toast.settings"), detail: brief(error && error.message ? error.message : error), kind: "error", timeout: 8000 });
  }
}

async function saveOcrConfig() {
  const jobs = [
    ["translationMode", $("translation-mode")?.value || "simple"],
    ["ocrProvider", $("ocr-provider")?.value || "local"],
    ["ocrScope", $("ocr-scope")?.value || "all"],
    ["ocrLanguage", $("ocr-language")?.value.trim() || "jpn"],
    ["ocrPsm", $("ocr-psm")?.value.trim() || "6"],
  ];
  const pathValue = $("ocr-path")?.value.trim() || "";
  const urlValue = $("ocr-url")?.value.trim() || "";
  const tessdata = $("ocr-tessdata")?.value.trim() || "";
  if (pathValue) jobs.push(["ocrPath", pathValue]);
  else jobs.push(["ocrPath", ""]);
  if (tessdata) jobs.push(["tessdataDir", tessdata]);
  else jobs.push(["tessdataDir", ""]);
  if (urlValue) jobs.push(["ocrUrl", urlValue]);
  else jobs.push(["ocrUrl", ""]);
  try {
    for (const [key, value] of jobs) {
      const envelope = await window.yakusha.run("config", value ? ["set", key, value] : ["unset", key], {}, 0, false);
      if (!envelope?.ok) throw new Error(envelope?.error?.message || t("settings.status.failed"));
    }
    const current = await window.yakusha.run("config", ["list"], {}, 0, false);
    applyConfig(current);
    setText("ocr-config-state", t("ocr.saved"));
    showToast({ title: t("toast.settings"), detail: t("ocr.saved"), kind: "success", timeout: 5000 });
  } catch (error) {
    setText("ocr-config-state", brief(error?.message || error));
    showToast({ title: t("toast.settings"), detail: brief(error?.message || error), kind: "error", timeout: 8000 });
  }
}

function updateOcrProviderFields() {
  const remote = $("ocr-provider")?.value === "remote";
  setHidden("ocr-url-field", !remote);
  setHidden("ocr-path-field", remote);
  setHidden("ocr-tessdata-field", remote);
  const testButton = $("ocr-config-test");
  if (testButton) testButton.textContent = t(remote ? "ocr.testRemote" : "ocr.testLocal");
}

async function testOcrConfig() {
  const provider = $("ocr-provider")?.value || "local";
  if (provider === "remote") {
    const url = $("ocr-url")?.value.trim() || "";
    try {
      const parsed = new URL(url);
      if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password || parsed.search || parsed.hash) throw new Error("invalid URL");
      if (typeof window.yakusha.testRemoteOcr === "function") {
        setText("ocr-config-state", t("ocr.remoteChecking"));
        const result = await window.yakusha.testRemoteOcr({
          url,
          language: $("ocr-language")?.value.trim() || "jpn",
          psm: $("ocr-psm")?.value.trim() || "6",
        });
        setText("ocr-config-state", result?.ok
          ? t("ocr.remoteReady", { url, attempts: result.attempts || 1 })
          : (result?.error?.message || t("ocr.remoteInvalid")));
      } else {
        setText("ocr-config-state", t("ocr.remoteReady", { url, attempts: 0 }));
      }
    } catch {
      setText("ocr-config-state", t("ocr.remoteInvalid"));
    }
    return;
  }
  const file = $("ocr-path")?.value.trim() || "";
  const result = await window.yakusha.checkOcr(file);
  setText("ocr-config-state", result?.ok ? t("ocr.ready", { path: result.path }) : (result?.error?.message || t("ocr.pathMissing")));
}

function clearModelChoices() {
  ++modelRequest;
  renderModelList([]);
  modelStatusState = null;
  setText("config-model-status", "");
}

function showModelInput() {
  setHidden("magpie-model", true);
  setHidden("config-model", false);
}

$("magpie-model")?.addEventListener("change", () => {
  const model = $("magpie-model").value;
  setValue("config-model", model);
  resetProbe();
  if (model) setModelStatus("service.modelSelected", { model });
  else {
    showModelInput();
    $("config-model").focus();
    modelStatusState = null;
    setText("config-model-status", "");
  }
});

function renderModelList(models) {
  const list = $("config-model-list");
  if (!list) return;
  list.innerHTML = "";
  list.hidden = true;
  const picker = $("magpie-model");
  const input = $("config-model");
  if (!models?.length) {
    if (picker) picker.replaceChildren();
    showModelInput();
    return;
  }
  if (["magpie","sakura","strata"].includes(servicePreset) && picker) {
    const focused = document.activeElement === input || document.activeElement === picker;
    const choose = new Option(t("service.magpieChoose"), "");
    choose.dataset.i18n = "service.magpieChoose";
    choose.disabled = true;
    const manual = new Option(t("service.magpieManual"), "");
    manual.dataset.i18n = "service.magpieManual";
    // Keep any ID the player entered before the gateway responded.
    if (document.activeElement === input && input.value && !models.includes(input.value)) return;
    const choices = input.value && !models.includes(input.value) ? [input.value, ...models] : models;
    picker.replaceChildren(choose, ...choices.map(id => new Option(id, id)), manual);
    picker.selectedIndex = choices.indexOf(input.value) + 1;
    input.hidden = true;
    picker.hidden = false;
    if (focused) picker.focus();
    return;
  }
  showModelInput();
  for (const model of models) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "model-option";
    button.dataset.model = model;
    button.textContent = model;
    button.title = t("service.useModel", { model });
    button.addEventListener("click", () => {
      setValue("config-model", model);
      resetProbe();
      for (const child of list.children) if (child.classList) child.classList.remove("is-selected");
      button.classList.add("is-selected");
      setModelStatus("service.modelSelected", { model });
    });
    list.appendChild(button);
  }
  list.hidden = false;
}

async function queryModels() {
  const values = readConfigForm();
  if (!values.provider) { showToast({ title: t("toast.models"), detail: t("service.chooseProvider"), kind: "warning", timeout: 6000 }); return; }
  if (values.provider === "compatible" && !values.baseUrl) { showToast({ title: t("toast.models"), detail: t("service.setBaseUrl"), kind: "warning", timeout: 6000 }); return; }
  const request = ++modelRequest;
  const magpie = servicePreset === "magpie";
  setModelStatus("service.fetching");
  if (typeof window.yakusha.listModels !== "function") { setModelStatus("service.fetchUnavailable"); return; }
  try {
    const local = localFormat(values.apiFormat);
    const result = await window.yakusha.listModels({
      provider:values.provider, baseUrl:values.baseUrl, useStoredKey:!local && $("key-use").checked,
      ...(local ? {apiFormat:values.apiFormat} : {}),
    });
    if (request !== modelRequest) return;
    if (!result || result.ok === false) {
      if (local) { clearModelChoices(); setModelStatus(validLocalModel(values) ? "service."+values.apiFormat+"Error" : "service.localUrl"); return; }
      if (magpie) { clearModelChoices(); setModelStatus("service.magpieFailed"); return; }
      const error = result && result.error;
      modelStatusState = null; setText("config-model-status", error ? error.code + " · " + brief(error.message) : t("service.fetchFailed"));
      return;
    }
    const models = Array.isArray(result.models) ? result.models : [];
    if (models.length === 1 && mismatchedLocalModel(values.apiFormat,models[0])) {
      clearModelChoices();
      setModelStatus("service.localMismatch");
      return;
    }
    if (local && models.length === 1 && !$("config-model").value) {
      setValue("config-model",models[0]);
      resetProbe();
    }
    renderModelList(models);
    if (magpie) { setModelStatus(models.length ? "service.magpieCount" : "service.magpieEmpty", {count:models.length}); return; }
    setModelStatus("service.modelsAvailable", { count: models.length, noun: models.length === 1 ? "model" : "models" });
  } catch (error) {
    if (request !== modelRequest) return;
    if (magpie) { clearModelChoices(); setModelStatus("service.magpieFailed"); return; }
    modelStatusState = null;
    setText("config-model-status", brief(error && error.message ? error.message : error));
  }
}

async function run(command, args, flags) {
  if (window.playerView?.ready) await window.playerView.ready;
  if (window.playerView?.busy()) return { ok: false, error: { code: "E_BUSY" } };
  if (command === "translate" || command === "install") flags = { ...flags };
  if (window.playerView && !(await window.playerView.confirm(command, flags))) return { ok: false, cancelled: true };
  const firstPass = flags?.firstPass;
  if (firstPass) {
    delete flags.firstPass;
    if (firstPass.root !== currentDir) return {ok:false,cancelled:true};
    if (!firstPass.counts.pending && flags["translation-mode"] === "simple") flags.memoryOnly = true;
  }
  if (window.playerView?.busy()) return { ok: false, error: { code: "E_BUSY" } };
  window.playerView?.start(command);
  let result;
  try {
    result = await executeCommand(command, args, flags);
    return result;
  } finally {
    await window.playerView?.finish(command, result, firstPass);
  }
}

async function executeCommand(command, args, flags) {
  const runId = ++runSeq;
  const requestArgs = args || (currentDir ? [currentDir] : []);
  if (command === "scan") {
    setText("project-state", t("project.state.scanning"));
    if (!args && requestArgs[0]) {
      scanRoot = requestArgs[0];
      if (!selectedInput) { selectedInput = requestArgs[0]; selectedKind = "directory"; updateInputLine(); }
    }
  }
  const cancel = $("cancel"); if (cancel) cancel.disabled = false;
  const useStoredKey = command === "translate" && !localFormat(flags?.["api-format"]) && !flags?.useFallback && !flags?.memoryOnly && !flags?.["glossary-only"] && $("key-use") && $("key-use").checked;
  const target = requestArgs[0] ? baseName(requestArgs[0]) : "";
  setLastRunBusy(command, target);
  const pending = showToast({ title: commandLabel(command), detail: target ? t("toast.workingOn", { target }) : t("toast.working"), kind: "busy", timeout: 0 });
  let envelope;
  try {
    envelope = await window.yakusha.run(command, requestArgs, flags, runId, useStoredKey);
  } catch (error) {
    updateToast(pending, { title: commandLabel(command), detail: brief(error && error.message ? error.message : error), kind: "error", timeout: 8000 });
    setLastRunResult(command, { ok: false, outcome: "error", error: { code: "E_INTERNAL", message: error && error.message ? error.message : error } });
    throw error;
  }
  if (cancel) cancel.disabled = true;
  setHidden("progress", true);
  const incomplete = command === "translate" && (envelope.rejected > 0 || envelope.ocr?.translationRejected > 0);
  const toastKind = envelope.cancelled || incomplete ? "warning" : envelope.ok ? "success" : envelope.outcome === "findings" ? "warning" : "error";
  updateToast(pending, { title: commandLabel(command), detail: envelope.cancelled ? t("player.paused") : summaryFor(command, envelope), kind: toastKind, timeout: envelope.ok ? 4200 : 8000 });
  setLastRunResult(command, envelope);
  if (envelope.error && envelope.error.code === "E_CONFIG") setHidden("service-banner", false);
  if (command === "config" && envelope.ok && envelope.values) applyConfig(envelope);
  if (command === "scan" && envelope.ok) {
    const e = envelope;
    const badge = $("engine-badge");
    if (badge) { badge.hidden = false; badge.textContent = (e.engine || "?") + (e.engineVersion ? " " + e.engineVersion : ""); }
    const cardBadge = $("project-card-engine");
    if (cardBadge) { cardBadge.hidden = false; cardBadge.textContent = (e.engine || "?") + (e.engineVersion ? " " + e.engineVersion : ""); }
    showProjectRoot(e.root, e.gameTitle || t("project.untitled"));
    rememberProject(e);
    const caps = e.capabilities || null;
    showDelivery(caps, e.bundled);
    pageOffsets.clear();
    $("workspace")?.scrollTo?.({top:0,behavior:"instant"});
    ui.launchers = []; ui.shared = null; ui.saves = null; ui.icon = ""; ui.readable = false; ui.repair = false;
    ui.scanned = true; ui.extracted = false; ui.translated = false; ui.verified = false; ui.installed = false;
    ui.engine = e.engine || ""; ui.engineVersion = e.engineVersion || ""; ui.capabilities = caps;
    ui.total = e.uniqueStrings !== undefined ? e.uniqueStrings : (e.totalStrings !== undefined ? e.totalStrings : null);
    ui.translatedCount = 0; ui.pending = null; ui.filtered = 0;
    ui.termCount = 0; setHidden("terms-undo", true);
    glossaryState.entries = []; glossaryState.file = ""; glossaryState.exists = false; glossaryState.loadedFor = "";
    $("glossary-replace").checked = false;
    $("glossary-overwrite").checked = false;
    glossaryState.query = $("glossary-search").value = "";
    $("glossary-source").value = $("glossary-target").value = "";
    renderGlossary();
    verifyState = null; dictProblemKeys = new Set();
    dictRequest++;
    dictState = null;
    dictQuery = $("dict-search").value = "";
    selectDictionaryEntry(null);
    setDictionaryFilter("all");
    refreshDictionarySummary();
    refreshDictionaryStats();
    const problems = $("verify-panel"); if (problems) problems.hidden = true;
    const noDelivery = !caps || caps.runtime === null || caps.runtime === undefined;
    for (const id of ["install", "uninstall"]) {
      const btn = document.querySelector('button[data-cmd="' + id + '"]');
      if (btn) { btn.disabled = noDelivery; btn.title = noDelivery ? t("install.noDelivery") : ""; }
    }
    updateHealth(); updateTask();
    await refreshProjectState(e.root, e.engine || "");
  }
  if (command === "scan" && !envelope.ok) {
    if (envelope.error && envelope.error.code === "E_MULTI_ROOT") setProjectLine(t("project.multiRoot"));
    else if (!currentDir) setProjectLine(t("project.notFound", { path: scanRoot || requestArgs[0] || t("project.chooseFolder") }));
    setText("project-state", currentDir ? t("project.state.scanFailed") : t("project.state.needsAttention"));
    if (!currentDir) setProjectTitle(t("project.none"));
    updateTask();
  }
  const saved = envelope.ok || envelope.stopReason === "E_BALANCE";
  if (saved && ["extract", "translate", "import"].includes(command)) {
    invalidateVerification();
    if (dictState) await loadDictionary(dictSelectedKey);
  }
  if (command === "extract" && envelope.ok) { ui.extracted = true; if (envelope.total !== undefined) ui.total = envelope.total; updateTask(); updateHealth(); }
  if (command === "translate" && envelope.corrections?.count) {
    setText("terms-undo", t("terms.undoAuto"));
    setHidden("terms-undo", false);
    setText("glossary-state", t("terms.auto", envelope.corrections));
  }
  if ((command === "status" || command === "translate") && saved) {
    if (command === "translate") ui.translated = envelope.stopReason ? envelope.progress.translated > 0 : !envelope.cancelled;
    if (envelope.progress) {
      ui.pending = envelope.progress.pending;
      ui.translatedCount = envelope.progress.translated;
      ui.total = envelope.progress.total;
    }
    if (!envelope.progress && envelope.translated !== undefined) ui.translatedCount = envelope.translated;
    if (!envelope.progress && envelope.total !== undefined) ui.total = envelope.total;
    if (envelope.pending !== undefined) ui.pending = envelope.pending;
    updateTask(); updateHealth();
  }
  if (command === "verify" && (envelope.ok || envelope.outcome === "findings")) {
    ui.verified = envelope.outcome !== "findings";
    if (envelope.translated !== undefined) ui.translatedCount = envelope.translated;
    if (envelope.pending !== undefined) ui.pending = envelope.pending;
    renderVerifyProblems(envelope);
    updateTask(); updateHealth();
    if (!ui.verified) {
      showToast({ title: t("toast.verify"), detail: t("toast.verifyErrors", { errors: envelope.errors || 0 }), kind: "warning", timeout: 9000 });
      if (Array.isArray(envelope.problems) && envelope.problems.length > 0) {
        showPage("dictionary");
        if (!dictState && window.playerView) await loadDictionary();
      }
    }
  }
  if (command === "install" && envelope.ok) { ui.installed = true; ui.verified = true; updateTask(); }
  if (command === "uninstall" && envelope.ok) { ui.installed = false; ui.verified = false; updateTask(); }
  if ((ui.shared || envelope.shared?.external) && envelope.ok && (command === "install" || command === "uninstall")) {
    await refreshProjectState(currentDir,ui.engine);
  }
  return envelope;
}

/** Source language for translate/verify. */
function sourceLang() {
  const select = $("source-lang");
  const value = select ? select.value : "";
  return value === "en" ? "en" : "ja";
}

async function launchCurrent(original) {
  if (!currentDir) { setProjectLine(t("toast.pickFirst")); return; }
  let exe = "";
  if (window.playerView?.chooseLauncher) {
    exe = await window.playerView.chooseLauncher();
    if (exe === null) return;
  } else if (typeof window.yakusha.pickExecutable === "function") {
    exe = await window.yakusha.pickExecutable(currentDir);
    if (exe === null) return;
  }
  const localeEl = $("launch-locale");
  const locale = localeEl?.value === "japanese" ? "japanese" : "native";
  const flags = {};
  if (locale === "japanese") {
    flags.locale = locale;
    const configured = localeLauncherPath();
    if (configured) flags["locale-path"] = configured;
  }
  if (exe && String(exe).trim()) flags.exe = String(exe).trim();
  if (original) flags.original = true;
  const envelope = await run("launch", [currentDir], flags);
  if (!envelope.ok && envelope.error && envelope.error.code === "E_EXE" && envelope.error.details && Array.isArray(envelope.error.details.candidates)) setProjectLine(t("launch.pickOne", { candidates: envelope.error.details.candidates.join(", ") }));
}

for (const button of document.querySelectorAll("button[data-cmd]")) {
  if (button.dataset.cmd === "export") button.addEventListener("click", doExport);
  else if (button.dataset.cmd === "ocr") button.addEventListener("click", runImageOcr);
  else if (button.dataset.cmd === "config") button.addEventListener("click", () => run("config", ["list"]));
  else if (button.dataset.cmd === "install" || button.dataset.cmd === "uninstall") button.addEventListener("click", () => run(button.dataset.cmd));
  else if (button.dataset.cmd === "translate" || button.dataset.cmd === "verify") button.addEventListener("click", () => run(button.dataset.cmd, undefined, { "source-lang": sourceLang() }));
  else button.addEventListener("click", () => run(button.dataset.cmd));
}

const primary = $("primary-action");
if (primary) {
  primary.addEventListener("click", () => {
    const action = primary.dataset.action || "pick";
    if (action === "pick") $("pick").click();
    else if (action === "launch") launchCurrent(false);
    else if (action === "translate" || action === "verify") run(action, undefined, { "source-lang": sourceLang() });
    else run(action);
  });
}
const secondary = $("task-secondary");
if (secondary) secondary.addEventListener("click", () => { showPage("dictionary"); const load = $("dict-load"); if (load) load.click(); });
const serviceConfig = $("service-config");
if (serviceConfig) serviceConfig.addEventListener("click", () => { showPage("settings"); showSettingsTab("service"); if ($("config-provider")) $("config-provider").focus(); });

for (const id of PAGES) {
  const nav = $("nav-" + id);
  if (nav) {
    nav.addEventListener("click", () => showPage(id));
    nav.addEventListener("keydown", (event) => {
      const index = PAGES.indexOf(id);
      const target = { ArrowRight:(index + 1) % PAGES.length, ArrowLeft:(index + PAGES.length - 1) % PAGES.length,
        Home:0, End:PAGES.length - 1 }[event.key];
      if (target === undefined) return;
      event.preventDefault();
      const next = $("nav-" + PAGES[target]);
      next.focus();
      next.click();
    });
  }
}
const RAIL_KEY = "yakusha.rail.collapsed";
function setRailCollapsed(collapsed) {
  document.body.classList.toggle("rail-collapsed", collapsed);
  setText("rail-toggle-icon", collapsed ? "»" : "«");
  const toggle = $("rail-toggle");
  if (toggle) {
    toggle.title = collapsed ? t("rail.expand") : t("rail.collapse");
    toggle.dataset.collapsed = collapsed ? "true" : "false";
    if (typeof toggle.setAttribute === "function") {
      toggle.setAttribute("aria-expanded", String(!collapsed));
      toggle.setAttribute("aria-label", collapsed ? t("rail.expand") : t("rail.collapse"));
    }
  }
}
const railToggle = $("rail-toggle");
if (railToggle) railToggle.addEventListener("click", () => {
  const collapsed = !document.body.classList.contains("rail-collapsed");
  setRailCollapsed(collapsed);
  try { localStorage.setItem(RAIL_KEY, collapsed ? "1" : "0"); } catch { /* storage is optional */ }
});
try { setRailCollapsed(localStorage.getItem(RAIL_KEY) === "1"); } catch { setRailCollapsed(false); }

const brandHome = $("brand-home");
if (brandHome) brandHome.addEventListener("click", (event) => { if (event && event.preventDefault) event.preventDefault(); showPage("overview"); });
for (const id of SETTINGS_TABS) {
  const tab = $("tab-" + id);
  if (tab) tab.addEventListener("click", () => showSettingsTab(id));
}
document.addEventListener("keydown", (event) => {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  const active = document.activeElement;
  const index = SETTINGS_TABS.findIndex((id) => $("tab-" + id) === active);
  if (index < 0) return;
  event.preventDefault();
  const step = event.key === "ArrowRight" ? 1 : -1;
  const next = SETTINGS_TABS[(index + step + SETTINGS_TABS.length) % SETTINGS_TABS.length];
  showSettingsTab(next);
  const button = $("tab-" + next);
  if (button && typeof button.focus === "function") button.focus();
});

// Credentials: the key is typed once, sent to the main process for DPAPI
// storage (or clearing), and the input is emptied immediately.
const keySave = $("key-save");
if (keySave) keySave.addEventListener("click", async () => {
  const key = $("key-input").value;
  if (!key) return;
  const result = await window.yakusha.saveApiKey(key);
  $("key-input").value = "";
  if (result.saved) $("key-use").disabled = false;
  if (result.saved) setKeyState("credentials.keyStored"); else setKeyState("credentials.notStored", { reason: result.reason || "?" });
});
const keyClear = $("key-clear");
if (keyClear) keyClear.addEventListener("click", async () => {
  await window.yakusha.clearApiKey();
  setKeyState("credentials.removed");
  $("key-use").checked = false;
  $("key-use").disabled = true;
});
if (window.yakusha.hasApiKey) window.yakusha.hasApiKey().then((has) => {
  $("key-use").disabled = !has;
  setKeyState(has ? "credentials.stored" : "credentials.none");
});
$("config-model")?.addEventListener("input", resetProbe);
$("config-max-tokens")?.addEventListener("input", resetProbe);
$("config-reasoning")?.addEventListener("change", resetProbe);
const keyUse = $("key-use");
if (keyUse) keyUse.addEventListener("change", () => {
  setSettingsStatus(configStateKey === "settings.status.draft" ? "draft" : "notConfigured", {checked:"", roundTrip:"", reply:""});
  if (!keyUse.checked) return;
  window.yakusha.hasApiKey().then((has) => {
    if (!has) { keyUse.checked = false; setKeyState("credentials.enterFirst"); }
  });
});

// Export asks for a destination file (native dialog in main; prompt fallback for older preloads).
async function doExport() {
  if (!currentDir) { setProjectLine(t("toast.pickFirst")); return; }
  const suggested = currentDir.replace(/[\\/]+$/, "") + "-export.json";
  let out = null;
  if (typeof window.yakusha.pickSaveFile === "function") out = await window.yakusha.pickSaveFile(suggested, "JSON file", ["json"]);
  else out = window.prompt(t("export.prompt"), suggested);
  if (!out) return;
  await run("export", [currentDir], { out: String(out).trim(), format: "json", force: true });
}

const importRun = $("import-run");
if (importRun) importRun.addEventListener("click", async () => {
  if (!currentDir) { setProjectLine(t("toast.pickFirst")); return; }
  let from = null;
  if (typeof window.yakusha.pickOpenFile === "function") from = await window.yakusha.pickOpenFile("Import table", ["tsv", "csv", "json", "jsonl"]);
  else from = window.prompt(t("import.prompt"));
  if (!from) return;
  const strategySelect = $("import-strategy");
  const strategy = strategySelect && strategySelect.value === "overwrite" ? "overwrite" : "only-empty";
  await run("import", [currentDir], { from: String(from).trim(), strategy });
});

async function runImageOcr() {
  if (!currentDir) { setProjectLine(t("toast.pickFirst")); return; }
  const inventory = await run("images", [currentDir], {});
  if (!inventory?.ok) return;
  const candidates = (inventory.images || []).filter((item) => item && item.candidate).map((item) => item.name);
  if (!candidates.length) { showToast({ title: t("cmd.ocr"), detail: t("ocr.noCandidates"), kind: "warning" }); return; }
  const hint = candidates.slice(0, 12).join("\n");
  const source = window.prompt(t("ocr.pick", { candidates: hint }), candidates[0]);
  if (!source || !source.trim()) return;
  const out = String(currentDir).replace(/[\\/]$/, "") + "\\yakusha\\image-ocr.json";
  const result = await run("ocr", [currentDir], { image: source.trim(), out });
  if (result?.ok && result.out) openImageReview(result.out);
}

function openOcrResults() {
  if (!currentDir) { setProjectLine(t("toast.pickFirst")); return; }
  const file = String(currentDir).replace(/[\\/]$/, "") + "\\yakusha\\ocr-results.json";
  openImageReview(file, 0);
}

let imageReviewState = null;
let labelTimer;
async function refreshImageReplacementPreview() {
  if (!imageReviewState || typeof window.yakusha.loadOcrImage !== "function" || typeof Image !== "function") return;
  const canvas = $("image-review-preview");
  if (!canvas || typeof canvas.getContext !== "function") return;
  try {
    const state = imageReviewState;
    const label = state.record.button && imageReviewCorrections()[0]?.translation.trim();
    const loaded = label ? await window.yakusha.loadOcrImage(currentDir, state.record.source, label)
      : imageReviewState.sourceDataUrl
      ? { ok: true, dataUrl: imageReviewState.sourceDataUrl }
      : await window.yakusha.loadOcrImage(currentDir, imageReviewState.record.source);
    if (state !== imageReviewState) return;
    if (!loaded?.ok || !loaded.dataUrl) {
      if (label) { canvas.width = 0; setText("image-review-hint",t("ocr.autoUnavailable")); }
      return;
    }
    if (!label) state.sourceDataUrl = loaded.dataUrl;
    const image = (!label && state.previewImage) || await new Promise((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("cannot decode source image"));
      element.src = loaded.dataUrl;
    });
    if (state !== imageReviewState) return;
    if (!label) state.previewImage = image;
    canvas.width = image.naturalWidth || image.width;
    canvas.height = image.naturalHeight || image.height;
    const context = canvas.getContext("2d");
    if (!context || !canvas.width || !canvas.height) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    if (label) { setText("image-review-hint", t("ocr.automatic")); return; }
    const rows = imageReviewCorrections();
    for (const correction of rows) {
      const segment = imageReviewState.record.segments?.[correction.index];
      if (!segment || !correction.translation.trim()) continue;
      const box = segment.box || {};
      const width = Math.max(1, Math.min(canvas.width, Number(box.width) || Math.floor(canvas.width * 0.8)));
      const height = Math.max(1, Math.min(canvas.height, Number(box.height) || Math.max(24, Math.floor(canvas.height * 0.12))));
      const left = Math.max(0, Math.min(canvas.width - width, Number(box.left) || Math.floor((canvas.width - width) / 2)));
      const top = Math.max(0, Math.min(canvas.height - height, Number(box.top) || canvas.height - height));
      context.fillStyle = "rgba(255,255,255,0.94)";
      context.fillRect(left, top, width, height);
      const text = String(correction.translation).trim();
      let size = Math.max(12, Math.min(Math.floor(height * 0.72), Math.floor(width / Math.max(1, text.length) * 1.7)));
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillStyle = "#111827";
      do {
        context.font = size + "px sans-serif";
        size -= 1;
      } while (size > 12 && typeof context.measureText === "function" && context.measureText(text).width > width - 8);
      context.font = Math.max(12, size + 1) + "px sans-serif";
      context.fillText(text, left + width / 2, top + height / 2, Math.max(1, width - 8));
    }
  } catch (error) {
    setText("image-review-hint", error?.message || t("ocr.autoUnavailable"));
  }
}
function openImageReview(file, index = 0) {
  const dialog = $("image-review-dialog");
  if (!dialog || typeof window.yakusha.loadOcr !== "function") return;
  window.yakusha.loadOcr(file, index).then((answer) => {
    if (!answer?.ok || !answer.record) {
      showToast({ title: t("cmd.ocr"), detail: answer?.error?.message || t("player.failed"), kind: "error" });
      return;
    }
    imageReviewState = { file, index: Number(answer.index) || 0, total: Number(answer.total) || 1, record: answer.record, replacement: "", sourceDataUrl: "", previewImage: null };
    setValue("image-replacement-path", "");
    const confidence = answer.record.confidence === null || answer.record.confidence === undefined ? "—" : String(answer.record.confidence);
    setText("image-review-info", answer.record.source + " · " + (imageReviewState.total > 1 ? (imageReviewState.index + 1) + "/" + imageReviewState.total + " · " : "") + t("ocr.confidence", { confidence }) + (Number(answer.record.confidence) < 70 ? " · " + t("ocr.lowConfidence") : ""));
    setText("image-review-hint", t("ocr.removeHint"));
    const list = $("image-review-list");
    list.replaceChildren();
    for (const [index, segment] of answer.record.segments.entries()) {
      const row = document.createElement("label");
      row.className = "image-review-row";
      const caption = document.createElement("span");
      caption.textContent = "#" + (index + 1) + " · " + (segment.confidence ?? "—") + "%";
      const sourceInput = document.createElement("input");
      sourceInput.type = "text";
      sourceInput.value = segment.text || "";
      sourceInput.dataset.index = String(index);
      sourceInput.dataset.field = "source";
      sourceInput.title = t("ocr.source");
      const translationInput = document.createElement("input");
      translationInput.type = "text";
      translationInput.value = segment.translation || "";
      translationInput.dataset.index = String(index);
      translationInput.dataset.field = "translation";
      translationInput.title = t("ocr.translation");
      row.append(caption, sourceInput, translationInput);
      list.appendChild(row);
    }
    const hasTranslation = (answer.record.segments || []).every((segment) => typeof segment.translation === "string" && segment.translation.trim());
    setHidden("image-review-auto", !hasTranslation);
    setHidden("image-review-prev", imageReviewState.total <= 1 || imageReviewState.index <= 0);
    setHidden("image-review-next", imageReviewState.total <= 1 || imageReviewState.index >= imageReviewState.total - 1);
    dialog.showModal();
    refreshImageReplacementPreview();
  });
}
function imageReviewCorrections() {
  const rows = [...$("image-review-list").querySelectorAll(".image-review-row")];
  return rows.map((row) => {
    const source = row.querySelector('input[data-field="source"]');
    const translation = row.querySelector('input[data-field="translation"]');
    return { index: Number(source?.dataset.index || 0), text: source?.value || "", translation: translation?.value || "" };
  });
}
async function saveImageReview(withReplacement) {
  if (!imageReviewState || typeof window.yakusha.saveOcrReview !== "function") return;
  const reviewed = await window.yakusha.saveOcrReview(imageReviewState.file, imageReviewCorrections(), imageReviewState.index);
  if (!reviewed?.ok) {
    showToast({ title: t("cmd.ocr"), detail: reviewed?.error?.message || t("player.failed"), kind: "error" });
    return;
  }
  imageReviewState.record = reviewed.record || imageReviewState.record;
  if (!withReplacement) {
    showToast({ title: t("cmd.ocr"), detail: t("ocr.reviewSaved"), kind: "success" });
    return;
  }
  const picked = await window.yakusha.pickOpenFile(t("ocr.chooseReplacement"), ["png", "bmp", "jpg", "jpeg", "webp"]);
  if (!picked) return;
  const saved = typeof window.yakusha.saveReviewedImageOverride === "function"
    ? await window.yakusha.saveReviewedImageOverride(currentDir, imageReviewState.file, picked, imageReviewState.index, false)
    : await window.yakusha.saveImageOverride(currentDir, imageReviewState.record.source, picked, imageReviewState.record.sourceSha256);
  if (!saved?.ok) {
    const detail = saved?.error?.code === "E_IMAGE_DIMENSIONS" ? t("ocr.dimensionMismatch") : saved?.error?.code === "E_IMAGE_STALE" ? t("ocr.stale") : saved?.error?.message || t("player.failed");
    showToast({ title: t("cmd.ocr"), detail, kind: "error" });
    return;
  }
  imageReviewState.replacement = picked;
  window.playerView?.edited();
  setValue("image-replacement-path", picked);
  showToast({ title: t("cmd.ocr"), detail: t("ocr.overrideSaved"), kind: "success" });
  setText("image-review-hint", t("ocr.overrideSaved"));
  $("image-review-dialog")?.close();
}
async function generateImageReview() {
  if (!imageReviewState || typeof window.yakusha.loadOcrImage !== "function" || typeof window.yakusha.saveGeneratedImageOverride !== "function") return;
  const reviewed = await window.yakusha.saveOcrReview(imageReviewState.file, imageReviewCorrections(), imageReviewState.index);
  if (!reviewed?.ok) {
    showToast({ title: t("cmd.ocr"), detail: reviewed?.error?.message || t("player.failed"), kind: "error" });
    return;
  }
  imageReviewState.record = reviewed.record || imageReviewState.record;
  const record = imageReviewState.record;
  const source = await window.yakusha.loadOcrImage(currentDir, record.source, record.button ? record.segments[0]?.translation : undefined);
  if (!source?.ok || !source.dataUrl) {
    showToast({ title: t("cmd.ocr"), detail: source?.error?.message || t("player.failed"), kind: "error" });
    return;
  }
  if (typeof Image !== "function" || typeof document.createElement !== "function") {
    showToast({ title: t("cmd.ocr"), detail: t("ocr.autoUnavailable"), kind: "error" });
    return;
  }
  try {
    const image = await new Promise((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("cannot decode source image"));
      element.src = source.dataUrl;
    });
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth || image.width;
    canvas.height = image.naturalHeight || image.height;
    const context = canvas.getContext("2d");
    if (!context || !canvas.width || !canvas.height) throw new Error("canvas is unavailable");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const segments = record.button ? [] : (record.segments || []).filter((segment) => segment.translation && segment.translation.trim());
    for (let i = 0; i < segments.length; i += 1) {
      const segment = segments[i];
      const box = segment.box || {};
      const width = Math.max(1, Number(box.width) || Math.floor(canvas.width * 0.8));
      const height = Math.max(1, Number(box.height) || Math.max(24, Math.floor(canvas.height * 0.12)));
      const left = Math.max(0, Math.min(canvas.width - width, Number(box.left) || Math.floor((canvas.width - width) / 2)));
      const top = Math.max(0, Math.min(canvas.height - height, Number(box.top) || canvas.height - height * (segments.length - i)));
      context.fillStyle = "rgba(255,255,255,0.94)";
      context.fillRect(left, top, width, height);
      const size = Math.max(12, Math.min(Math.floor(height * 0.72), Math.floor(width / Math.max(1, String(segment.translation).length) * 1.7)));
      context.fillStyle = "#111827";
      context.font = size + "px sans-serif";
      context.textBaseline = "middle";
      context.fillText(String(segment.translation), left + Math.max(3, size * 0.2), top + height / 2, Math.max(1, width - size * 0.4));
    }
    const dataUrl = canvas.toDataURL("image/png");
    const saved = await window.yakusha.saveGeneratedImageOverride(currentDir, imageReviewState.file, dataUrl, imageReviewState.index);
    if (!saved?.ok) throw Object.assign(new Error(saved?.error?.message || t("player.failed")), { code: saved?.error?.code });
    imageReviewState.replacement = saved.generated || "";
    window.playerView?.edited();
    setValue("image-replacement-path", imageReviewState.replacement);
    showToast({ title: t("cmd.ocr"), detail: t("ocr.autoSaved"), kind: "success" });
    setText("image-review-hint", t("ocr.autoSaved"));
    $("image-review-dialog")?.close();
  } catch (error) {
    showToast({ title: t("cmd.ocr"), detail: error?.message || t("ocr.autoUnavailable"), kind: "error" });
  }
}
$("image-review-close")?.addEventListener("click", () => $("image-review-dialog")?.close());
$("image-review-save")?.addEventListener("click", () => saveImageReview(false));
$("image-review-apply")?.addEventListener("click", () => saveImageReview(true));
$("image-review-auto")?.addEventListener("click", generateImageReview);
$("image-review-prev")?.addEventListener("click", () => imageReviewState && openImageReview(imageReviewState.file, imageReviewState.index - 1));
$("image-review-next")?.addEventListener("click", () => imageReviewState && openImageReview(imageReviewState.file, imageReviewState.index + 1));
$("image-review-list")?.addEventListener("input", (event) => {
  if (event.target?.dataset?.field === "translation") {
    clearTimeout(labelTimer);
    if (imageReviewState?.record.button) labelTimer = setTimeout(refreshImageReplacementPreview, 450);
    else refreshImageReplacementPreview();
  }
});
$("ocr-review-run")?.addEventListener("click", openOcrResults);

const launchRun = $("launch-run");
if (launchRun) launchRun.addEventListener("click", () => launchCurrent(false));
const launchOriginal = $("launch-original");
if (launchOriginal) launchOriginal.addEventListener("click", () => launchCurrent(true));
const launchTranslated = $("launch-translated");
if (launchTranslated) launchTranslated.addEventListener("click", () => launchCurrent(false));
const workflowLaunch = $("workflow-launch");
if (workflowLaunch) workflowLaunch.addEventListener("click", () => launchCurrent(false));

// Dictionary editor: every entry is editable; pending, translated and flagged views share the table.
async function loadDictionary(selectKey) {
  if (!currentDir) { setProjectLine(t("toast.pickFirst")); return null; }
  const root = currentDir;
  const request = ++dictRequest;
  const result = await window.yakusha.loadDictionary(root);
  if (currentDir !== root || request !== dictRequest) return null;
  if (!result || result.ok === false) {
    $("dict-summary").textContent = (result && result.error ? result.error.code + ": " : "") + (result && result.error ? result.error.message : t("dict.cannotRead"));
    return null;
  }
  dictState = result;
  ui.translatedCount = result.translated;
  ui.pending = result.pendingCount;
  ui.filtered = result.entries.filter(row => row.pending && row.error === "E_CONTENT_FILTER").length;
  updateHealth();
  window.playerView?.render();
  dictSelection.clear();
  refreshDictionarySummary();
  refreshDictionaryStats();
  const select = $("dict-key");
  if (select) { select.innerHTML = ""; select.hidden = true; }
  const text = $("dict-text"); if (text) text.hidden = false;
  const save = $("dict-save"); if (save) save.hidden = false;
  const visible = visibleDictionaryEntries();
  const index = selectKey ? visible.findIndex((entry) => entry.key === selectKey) : -1;
  if (index >= 0) dictPager.page = Math.floor(index / dictPager.size) + 1;
  const rows = pageRows(dictPager, visible);
  selectDictionaryEntry(index >= 0 ? visible[index] : rows[0] || null);
  refreshDictionaryTable(visible, rows);
  return result;
}

const dictLoad = $("dict-load");
if (dictLoad) dictLoad.addEventListener("click", () => loadDictionary(dictSelectedKey));

async function saveDictionaryEntry(key, value) {
  if (!dictState || !key) return;
  const root = currentDir;
  if (!root) return false;
  if (window.playerView?.busy()) return false;
  const result = await window.yakusha.saveEntry(root, key, value);
  if (root !== currentDir) return false;
  if (["E_POPUP_TOKENS","E_NAMEPLATE"].includes(result?.error?.code)) {
    const hint = result.error.code === "E_NAMEPLATE" ? "dict.nameplate" : "dict.popupTokens";
    showToast({title:t("dict.cannotSave"), detail:t(hint), kind:"warning", timeout:8000});
    return false;
  }
  if (!result || result.ok === false) {
    $("dict-summary").textContent = (result && result.error ? result.error.code + ": " : "") + (result && result.error ? result.error.message : t("dict.cannotSave"));
    return;
  }
  invalidateVerification();
  return Boolean(await loadDictionary(key));
}

const dictSave = $("dict-save");
if (dictSave) dictSave.addEventListener("click", () => {
  const select = $("dict-key");
  const key = dictSelectedKey || (select ? select.value : "");
  const text = $("dict-text");
  return saveDictionaryEntry(key, text ? text.value : "");
});

const dictClear = $("dict-clear");
if (dictClear) dictClear.addEventListener("click", async () => {
  if (!dictSelectedKey) return;
  if (!(await saveDictionaryEntry(dictSelectedKey, ""))) return;
  showToast({ title: t("toast.dictionary"), detail: t("dictionary.clearDone"), kind: "success", timeout: 4200 });
});

async function commitDictionaryUpdates(updates, selectKey) {
  const root = currentDir;
  if (!root || !updates.length) return false;
  if (window.playerView?.busy()) return false;
  const result = await window.yakusha.saveEntries(root, updates);
  if (currentDir !== root) return false;
  if (!result || result.ok === false) {
    showToast({ title: t("toast.dictionary"), detail: result?.error ? result.error.code + " · " + brief(result.error.message) : t("dict.cannotSave"), kind: "error", timeout: 8000 });
    return false;
  }
  if (updates.some((update) => "text" in update)) invalidateVerification();
  return Boolean(await loadDictionary(selectKey));
}

async function reviewEntry(status) {
  const entry = dictionaryEntries().find((e) => e.key === dictSelectedKey);
  if (!entry) return;
  if ($("dict-text").value !== entry.text) {
    showToast({ title: t("toast.dictionary"), detail: t("quality.unsaved"), kind: "warning", timeout: 5000 });
    return;
  }
  const review = entry.review === status ? "" : status;
  await commitDictionaryUpdates([{ key: entry.key, expectedText: entry.text, review }], entry.key);
}

$("dict-mark").addEventListener("click", () => reviewEntry("marked"));
$("dict-approve").addEventListener("click", () => reviewEntry("approved"));

function selectedTranslations() {
  return dictRows.filter((entry) => entry.text && dictSelection.has(entry.key));
}

$("dict-bulk-clear").addEventListener("click", () => {
  const count = selectedTranslations().length;
  if (!currentDir || !count) return;
  setText("dict-confirm-message", t("quality.question", { count }));
  setHidden("dict-confirm", false);
  $("dict-cancel").focus?.();
});
$("dict-cancel").addEventListener("click", () => {
  setHidden("dict-confirm", true);
  $("dict-bulk-clear").focus?.();
});
$("dict-confirm-clear").addEventListener("click", async () => {
  if ($("dict-confirm").hidden) return;
  setHidden("dict-confirm", true);
  const updates = selectedTranslations().map(({ key, text }) => ({ key, expectedText: text, text: "" }));
  if (await commitDictionaryUpdates(updates)) {
    showToast({ title: t("toast.dictionary"), detail: t("dictionary.bulk.done", { count: updates.length }), kind: "success", timeout: 5000 });
  }
});

const dictSelectAll = $("dict-select-all");
if (dictSelectAll) dictSelectAll.addEventListener("change", () => {
  for (const [index, entry] of dictRows.entries()) {
    if (dictSelectAll.checked) dictSelection.add(entry.key);
    else dictSelection.delete(entry.key);
    $("dict-table-body").children[index].children[0].checked = dictSelectAll.checked;
  }
  refreshDictionarySelection();
});

// Glossary: project-scoped terms, import/export, mining and exact-match application.
function glossaryEntries() { return Array.isArray(glossaryState.entries) ? glossaryState.entries : []; }

function setGlossaryState(key, params) {
  setText("glossary-state", key ? t(key, params) : "");
}

/** The project-relative glossary path keeps absolute folders out of the UI. */
function glossaryDisplayFile() {
  const file = glossaryState.file || "yakusha/glossary.json";
  if (currentDir && file.startsWith(currentDir)) return file.slice(currentDir.length).replace(/^[\\/]+/, "").replace(/\\/g, "/");
  return file;
}

function renderGlossary() {
  const query = glossaryState.query.trim().toLowerCase();
  const entries = glossaryEntries().filter((entry) => !query || entry.source.toLowerCase().includes(query) || entry.target.toLowerCase().includes(query));
  setText("glossary-count", t("glossary.count", { count: glossaryEntries().length }));
  setText("glossary-file", glossaryDisplayFile());
  const body = $("glossary-table-body");
  if (body) {
    body.innerHTML = "";
    for (const entry of entries) {
      const row = document.createElement("div");
      row.className = "glossary-row";
      const source = document.createElement("span");
      source.textContent = entry.source;
      const target = document.createElement("span");
      target.textContent = entry.target;
      if (entry.locked) source.textContent += " · " + t("terms.locked");
      const actions = document.createElement("div");
      const change = document.createElement("button");
      change.className = "btn small ghost";
      change.type = "button";
      change.textContent = t("terms.edit");
      change.addEventListener("click", () => window.termEditor.open(entry));
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "link-row glossary-remove";
      remove.textContent = t("glossary.remove");
      remove.addEventListener("click", () => {
        glossaryState.entries = glossaryEntries().filter((candidate) => candidate.source !== entry.source);
        renderGlossary();
      });
      row.appendChild(source);
      row.appendChild(target);
      actions.appendChild(change);
      actions.appendChild(remove);
      row.appendChild(actions);
      body.appendChild(row);
    }
  }
  setHidden("glossary-empty", entries.length > 0);
}

async function loadGlossaryFromProject() {
  if (!currentDir || typeof window.yakusha.loadGlossary !== "function") return;
  try {
    const root = currentDir;
    const result = await window.yakusha.loadGlossary(root);
    if (root !== currentDir) return;
    if (!result || result.ok === false) {
      setGlossaryState(result?.error ? result.error.code + " · " + brief(result.error.message) : "glossary.state.missing");
      return;
    }
    glossaryState.entries = Array.isArray(result.entries) ? result.entries : [];
    glossaryState.file = result.file || "";
    glossaryState.exists = Boolean(result.exists);
    glossaryState.loadedFor = currentDir;
    glossaryState.baseline = JSON.stringify(glossaryEntries());
    setGlossaryState(result.exists ? "glossary.state.loaded" : "glossary.state.missing");
    renderGlossary();
  } catch (error) {
    setGlossaryState("glossary.state.missing");
  }
}

async function saveGlossaryToDisk() {
  if (!currentDir) { setProjectLine(t("toast.pickFirst")); return false; }
  if (typeof window.yakusha.saveGlossary !== "function") return false;
  const root = currentDir;
  const result = await window.yakusha.saveGlossary(root, glossaryEntries());
  if (root !== currentDir) return false;
  if (!result || result.ok === false) {
    setGlossaryState(result && result.error ? result.error.code + " · " + brief(result.error.message) : "glossary.state.missing");
    return false;
  }
  glossaryState.file = result.file || glossaryState.file;
  glossaryState.exists = true;
  if (verifyState) setHidden("verify-stale", false);
  glossaryState.baseline = JSON.stringify(glossaryEntries());
  setGlossaryState("glossary.state.saved");
  showToast({ title: t("toast.glossary"), detail: t("glossary.state.saved"), kind: "success", timeout: 4200 });
  return true;
}

function addGlossaryTerm() {
  const sourceInput = $("glossary-source");
  const targetInput = $("glossary-target");
  const source = sourceInput ? sourceInput.value.trim() : "";
  const target = targetInput ? targetInput.value.trim() : "";
  if (!source || !target) { setGlossaryState("glossary.state.needPair"); return; }
  if (glossaryEntries().some((entry) => entry.source === source)) { setGlossaryState("glossary.state.duplicate"); return; }
  glossaryState.entries = glossaryEntries().concat([{ source, target }]).sort((a, b) => a.source.localeCompare(b.source));
  if (sourceInput) sourceInput.value = "";
  if (targetInput) targetInput.value = "";
  setGlossaryState("glossary.state.added");
  renderGlossary();
}

async function importGlossaryFile() {
  if (!currentDir) { setProjectLine(t("toast.pickFirst")); return; }
  if (typeof window.yakusha.pickOpenFile !== "function" || typeof window.yakusha.loadGlossary !== "function") return;
  const root = currentDir;
  const from = await window.yakusha.pickOpenFile(t("glossary.import"), ["json", "csv", "tsv"]);
  if (!from || root !== currentDir) return;
  await mergeGlossary(root, String(from).trim());
}

$("glossary-copy").addEventListener("click", async () => {
  const project = $("glossary-project").value;
  if (currentDir && project && project !== currentDir) await mergeGlossary(project);
});

async function mergeGlossary(sourceProject, file) {
  const root = currentDir;
  const result = await window.yakusha.loadGlossary(sourceProject, file);
  if (root !== currentDir) return;
  if (!result || result.ok === false) {
    setGlossaryState(result && result.error ? result.error.code + " · " + brief(result.error.message) : "glossary.state.missing");
    return;
  }
  const merged = new Map(glossaryEntries().map((entry) => [entry.source, entry]));
  const replace = $("glossary-replace").checked;
  $("glossary-replace").checked = false;
  if (!result.entries?.length) { setGlossaryState("quality.noTerms"); return; }
  let added = 0, changed = 0, kept = 0;
  for (const entry of result.entries) {
    if (!entry.target.trim()) continue;
    const existing = merged.get(entry.source);
    if (!existing) added++;
    else if (replace && !existing.locked && existing.target !== entry.target) changed++;
    else { kept++; continue; }
    merged.set(entry.source, entry);
  }
  glossaryState.entries = Array.from(merged.values()).sort((a, b) => a.source.localeCompare(b.source));
  setGlossaryState("quality.merge", { added, changed, kept });
  renderGlossary();
}

async function exportGlossaryFile() {
  if (!currentDir || glossaryEntries().length === 0) { setGlossaryState("glossary.state.none"); return; }
  if (typeof window.yakusha.pickSaveFile !== "function" || typeof window.yakusha.saveGlossary !== "function") return;
  const suggested = currentDir.replace(/[\\/]+$/, "") + "-glossary.json";
  const out = await window.yakusha.pickSaveFile(suggested, "Glossary file", ["json"]);
  if (!out) return;
  const result = await window.yakusha.saveGlossary(currentDir, glossaryEntries(), String(out).trim());
  if (!result || result.ok === false) {
    setGlossaryState(result && result.error ? result.error.code + " · " + brief(result.error.message) : "glossary.state.none");
    return;
  }
  setGlossaryState("glossary.state.exported", { count: glossaryEntries().length });
}

async function generateGlossaryTerms() {
  if (!currentDir) { setProjectLine(t("toast.pickFirst")); return; }
  const envelope = await run("terms", [currentDir], {});
  if (!envelope || !envelope.ok) return;
  const terms = Array.isArray(envelope.terms) ? envelope.terms : [];
  const merged = new Map(glossaryEntries().map((entry) => [entry.source, entry]));
  let added = 0;
  for (const term of terms) {
    const source = term && term.name ? String(term.name) : "";
    const target = term && term.suggested ? String(term.suggested) : "";
    if (!source || !target || term.status === "missing") continue;
    if (merged.has(source)) continue;
    added += 1;
    merged.set(source, { source, target });
  }
  glossaryState.entries = Array.from(merged.values()).sort((a, b) => a.source.localeCompare(b.source));
  setGlossaryState(added > 0 ? "glossary.state.mined" : "glossary.state.none", { count: added });
  renderGlossary();
}

// The stock VX title commands are script literals, absent from Data/*.rvdata.
function addVxMenuTerms() {
  const entries = glossaryEntries();
  for (const [source, target] of [["ニューゲーム","新游戏"], ["コンティニュー","继续游戏"], ["シャットダウン","退出游戏"]]) {
    if (!entries.some(entry => entry.source === source)) entries.push({source,target});
  }
  glossaryState.entries = entries;
  glossaryState.query = $("glossary-search").value = "";
  $("glossary-overwrite").checked = false;
  renderGlossary();
  setGlossaryState("player.vxHelp");
}

async function applyGlossary() {
  if (!currentDir) { setProjectLine(t("toast.pickFirst")); return; }
  if (glossaryEntries().length === 0) { setGlossaryState("glossary.state.none"); return; }
  const saved = await saveGlossaryToDisk();
  if (!saved) return;
  const overwrite = $("glossary-overwrite") ? $("glossary-overwrite").checked : false;
  const envelope = await run("translate", [currentDir], {
    glossary: glossaryState.file,
    "glossary-only": true,
    overwrite,
    "source-lang": sourceLang(),
  });
  if (envelope && envelope.ok) {
    setGlossaryState("glossary.state.applied", { translated: (envelope.translated || 0) + (envelope.seeded || 0), pending: envelope.progress?.pending ?? envelope.pending ?? 0 });
    if (!dictState) await loadDictionary();
  }
}

const pick = $("pick");
if (pick) pick.addEventListener("click", async () => {
  if (window.playerView?.busy()) return;
  const picked = await window.yakusha.pickDirectory();
  if (picked) { currentDir = null; currentTitle = ""; setProjectInput(picked, "directory", picked); showPage("overview"); run("scan", [picked]); }
});

const cancel = $("cancel");
if (cancel) cancel.addEventListener("click", () => window.yakusha.cancel());

window.yakusha.onProgress(({ runId, progress }) => {
  if (runId !== runSeq) return;
  setHidden("progress", false);
  window.playerView?.progress(progress);
  const pct = progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;
  $("bar-fill").style.width = pct + "%";
  const bar = $("progress-bar"); if (bar && bar.setAttribute) bar.setAttribute("aria-valuenow", String(pct));
  $("progress-text").textContent = t("progress.text", { done: progress.done, total: progress.total, translated: progress.translated });
});

window.yakusha.onWarning(({ line }) => showToast({ title: t("toast.warning"), detail: brief(line, 180), kind: "warning", timeout: 6000 }));

async function initLogSummary() {
  if (typeof window.yakusha.logPath !== "function") return;
  try { const file = await window.yakusha.logPath(); if (file) setLogSummary("log.detailed", { path: file }); } catch { /* convenience */ }
}
initLogSummary();
setUiLanguage(typeof YAKUSHA_I18N !== "undefined" ? YAKUSHA_I18N.detect(recentStorage()) : "en", false);
showPage("overview");
showSettingsTab("service");

// Bottom log dock: one small toggle, fetched on demand from the JSONL log.
function parseLogEntry(entry) {
  if (typeof entry !== "string") return entry;
  try { return JSON.parse(entry); } catch { return entry; }
}
function logLineText(entry) {
  const value = parseLogEntry(entry);
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object") return String(value);
  const time = value.time ? String(value.time).slice(11, 19) : "";
  const bits = [time, value.event, value.command, value.outcome, value.code, value.message].filter(Boolean);
  return bits.join(" · ");
}
function renderLogLines(lines) {
  const box = $("log-lines");
  if (!box) return;
  box.innerHTML = "";
  for (const entry of lines) {
    const parsed = parseLogEntry(entry);
    const line = document.createElement("div");
    line.className = "log-line";
    if (parsed && typeof parsed === "object" && parsed.event) line.dataset.event = String(parsed.event);
    line.textContent = logLineText(entry);
    box.appendChild(line);
  }
  setText("log-count", lines.length ? String(lines.length) : "");
}
async function refreshLog() {
  if (typeof window.yakusha.logTail !== "function") { setLogSummary("log.unavailable"); return; }
  try {
    const result = await window.yakusha.logTail({ limit: 200 });
    if (!result || result.ok === false) { setLogSummary("log.readError"); return; }
    const lines = Array.isArray(result.lines) ? result.lines : [];
    if (result.path) setLogSummary("log.detailed", { path: result.path });
    renderLogLines(lines);
  } catch (error) { setText("log-summary", brief(error && error.message ? error.message : error)); }
}
let lastLogFocus = null;
function logFocusables() {
  return ["log-close", "log-refresh", "log-open", "log-lines"].map((id) => $(id)).filter((node) => node && !node.disabled);
}
function setLogVisible(visible) {
  const dock = $("log-dock");
  const backdrop = $("log-backdrop");
  const toggle = $("log-toggle");
  if (visible) lastLogFocus = document.activeElement || toggle;
  if (dock) dock.hidden = !visible;
  if (backdrop) backdrop.hidden = !visible;
  if (document.body && document.body.classList) document.body.classList.toggle("log-open", visible);
  if (toggle && typeof toggle.setAttribute === "function") toggle.setAttribute("aria-expanded", visible ? "true" : "false");
  if (visible) {
    refreshLog();
    const close = $("log-close");
    if (close && typeof close.focus === "function") close.focus();
  } else if (lastLogFocus && typeof lastLogFocus.focus === "function") {
    lastLogFocus.focus();
  }
}
const logToggle = $("log-toggle");
if (logToggle) logToggle.addEventListener("click", () => setLogVisible(Boolean($("log-dock") && $("log-dock").hidden)));
const logClose = $("log-close");
if (logClose) logClose.addEventListener("click", () => setLogVisible(false));
const logBackdrop = $("log-backdrop");
if (logBackdrop) logBackdrop.addEventListener("click", () => setLogVisible(false));
document.addEventListener("keydown", (event) => {
  const dock = $("log-dock");
  if (!dock || dock.hidden) return;
  if (event.key === "Escape") { event.preventDefault(); setLogVisible(false); return; }
  if (event.key !== "Tab") return;
  const items = logFocusables();
  if (!items.length) return;
  const first = items[0];
  const last = items[items.length - 1];
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
});
const logRefresh = $("log-refresh");
if (logRefresh) logRefresh.addEventListener("click", () => refreshLog());
setLogVisible(false);
const logOpen = $("log-open");
if (logOpen) logOpen.addEventListener("click", async () => {
  if (typeof window.yakusha.openLog !== "function") return;
  const result = await window.yakusha.openLog();
  if (!result || result.ok === false) showToast({ title: t("toast.log"), detail: result && result.error ? result.error : t("log.openError"), kind: "error", timeout: 8000 });
});

// Dictionary toolbar and detail selection.
const dictSearch = $("dict-search");
dictSearch.addEventListener("input", () => {
  dictQuery = dictSearch.value || "";
  dictPager.page = 1;
  changeDictionaryPage();
});
for (const filter of dictFilters) {
  for (const suffix of ["", "-2"]) {
    $("dict-filter-" + filter + suffix)?.addEventListener("click", () => setDictionaryFilter(filter));
  }
}
bindPager(dictPager, changeDictionaryPage);
bindPager(verifyPager, renderProblemPage);
for (const id of ["verify-kind", "verify-severity"]) {
  $(id).addEventListener("change", () => { verifyPager.page = 1; renderProblemPage(); });
}
const glossarySearch = $("glossary-search");
if (glossarySearch) glossarySearch.addEventListener("input", () => { glossaryState.query = glossarySearch.value || ""; renderGlossary(); });
const glossaryReload = $("glossary-reload");
if (glossaryReload) glossaryReload.addEventListener("click", () => loadGlossaryFromProject());
const glossarySave = $("glossary-save");
if (glossarySave) glossarySave.addEventListener("click", () => saveGlossaryToDisk());
const glossaryAdd = $("glossary-add");
if (glossaryAdd) glossaryAdd.addEventListener("click", addGlossaryTerm);
const glossaryImport = $("glossary-import");
if (glossaryImport) glossaryImport.addEventListener("click", importGlossaryFile);
const glossaryExport = $("glossary-export");
if (glossaryExport) glossaryExport.addEventListener("click", exportGlossaryFile);
const glossaryGenerate = $("glossary-generate");
if (glossaryGenerate) glossaryGenerate.addEventListener("click", generateGlossaryTerms);
const glossaryApply = $("glossary-apply");
if (glossaryApply) glossaryApply.addEventListener("click", applyGlossary);
const dictKeySelect = $("dict-key");
if (dictKeySelect) dictKeySelect.addEventListener("change", () => {
  const entry = dictionaryEntries().find((item) => item.key === dictKeySelect.value);
  if (entry) selectDictionaryEntry(entry);
});

// Settings form.
const uiLanguageSelect = $("ui-language");
if (uiLanguageSelect) uiLanguageSelect.addEventListener("change", () => setUiLanguage(uiLanguageSelect.value, true));
const localePick = $("locale-path-pick");
if (localePick) localePick.addEventListener("click", async () => {
  if (typeof window.yakusha.pickOpenFile !== "function") return;
  const selected = await window.yakusha.pickOpenFile(t("locale.chooseTitle"), ["exe"]);
  if (!selected) return;
  if (!/[\\/]LEProc\.exe$/i.test(String(selected))) {
    renderLocaleLauncher(t("locale.invalid"));
    return;
  }
  saveLocaleLauncherPath(selected);
});
const localeClear = $("locale-path-clear");
if (localeClear) localeClear.addEventListener("click", () => saveLocaleLauncherPath(""));
const localeTest = $("locale-path-test");
if (localeTest) localeTest.addEventListener("click", async () => {
  const configured = localeLauncherPath();
  if (typeof window.yakusha.checkLocaleLauncher !== "function") {
    renderLocaleLauncher(configured ? t("locale.configured") : t("locale.notConfigured"));
    return;
  }
  const result = await window.yakusha.checkLocaleLauncher(configured);
  renderLocaleLauncher(result?.ok ? t("locale.available", { path: result.path }) : t("locale.unavailable"));
});
const configSave = $("config-save");
if (configSave) configSave.addEventListener("click", saveConfigForm);
const configClear = $("config-clear");
if (configClear) configClear.addEventListener("click", clearConfigForm);
const queryModelsButton = $("config-query-models");
if (queryModelsButton) queryModelsButton.addEventListener("click", queryModels);
const configTest = $("config-test");
if (configTest) configTest.addEventListener("click", testConnection);
$("ocr-config-save")?.addEventListener("click", saveOcrConfig);
$("translation-prompt")?.addEventListener("input", () => renderPrompt());
$("prompt-save")?.addEventListener("click", savePrompt);
$("prompt-reset")?.addEventListener("click", () => {
  setValue("translation-prompt", defaultPrompt);
  renderPrompt(savedPrompt !== defaultPrompt ? t("prompt.resetHint") : "");
});
$("ocr-config-test")?.addEventListener("click", testOcrConfig);
$("ocr-provider")?.addEventListener("change", updateOcrProviderFields);
updateOcrProviderFields();
$("ocr-path-pick")?.addEventListener("click", async () => {
  const file = await window.yakusha.pickOpenFile(t("ocr.chooseTitle"), [{ name: "Tesseract", extensions: ["exe", "cmd", "bat"] }]);
  if (file) setValue("ocr-path", file);
});
const settingsTest = $("settings-test");
if (settingsTest) settingsTest.addEventListener("click", testConnection);

// Drag & drop: the File object must go through webUtils in preload.
// A drag enters and leaves every child element on the way to the drop target,
// so a single dragleave must not hide the overlay. Count the nested enters and
// only clear the state once the pointer has actually left the window.
let dragDepth = 0;
function showDropTarget() { dragDepth += 1; document.body.classList.add("dragging"); }
function hideDropTarget() { dragDepth = Math.max(0, dragDepth - 1); if (dragDepth === 0) document.body.classList.remove("dragging"); }
function clearDropTarget() { dragDepth = 0; document.body.classList.remove("dragging"); }

// The overlay is visual only. It must never become the element under the
// pointer, otherwise showing it steals the drag target and the browser can
// stop delivering dragover/drop to the page.
function droppedUriPath(dataTransfer) {
  if (!dataTransfer || typeof dataTransfer.getData !== "function") return "";
  const list = dataTransfer.getData("text/uri-list") || dataTransfer.getData("text/plain") || "";
  for (const line of list.split(/\r?\n/)) {
    const value = line.trim();
    if (!value || value.startsWith("#") || !value.startsWith("file://")) continue;
    try {
      const url = new URL(value);
      let pathname = decodeURIComponent(url.pathname);
      if (/^\/[A-Za-z]:/.test(pathname)) pathname = pathname.slice(1);
      if (url.hostname) pathname = "//" + url.hostname + pathname;
      return pathname.replace(/\//g, "\\");
    } catch { /* try the next URI */ }
  }
  return "";
}

window.addEventListener("dragenter", (e) => { e.preventDefault(); showDropTarget(); }, true);
window.addEventListener("dragover", (e) => {
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
  document.body.classList.add("dragging");
}, true);
window.addEventListener("dragleave", (e) => { e.preventDefault(); hideDropTarget(); }, true);
window.addEventListener("drop", async (e) => {
  e.preventDefault();
  clearDropTarget();
  const transfer = e.dataTransfer;
  const file = transfer && transfer.files && transfer.files[0];
  let dropped = "";
  if (file) {
    try { dropped = window.yakusha.pathForFile(file) || ""; }
    catch (error) { dropped = ""; }
  }
  if (!dropped) dropped = droppedUriPath(transfer);
  if (!dropped) {
    showToast({ title: t("toast.drop"), detail: t("toast.dropNoPath"), kind: "error", timeout: 8000 });
    return;
  }
  let resolved = { input: dropped, path: dropped, kind: "directory" };
  if (typeof window.yakusha.resolveInput === "function") { const answer = await window.yakusha.resolveInput(dropped); if (answer && answer.path) resolved = answer; }
  if (window.playerView?.busy()) return;
  currentDir = null; currentTitle = ""; setProjectInput(resolved.input || dropped, resolved.kind, resolved.path || dropped); showPage("overview"); run("scan", [resolved.path || dropped]);
}, true);
