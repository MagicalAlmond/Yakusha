import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const RENDERER = path.join(ROOT, "gui", "renderer", "renderer.js");
const DELIVERY = path.join(ROOT, "gui", "renderer", "delivery.js");
const RECENT = path.join(ROOT, "gui", "renderer", "recent.js");
const I18N = path.join(ROOT, "gui", "renderer", "i18n.js");

const IDS = [
  "glossary-project", "glossary-recent", "glossary-copy", "verify-stale",
  "dict-filter-marked", "dict-count-marked", "dict-filter-approved", "dict-count-approved", "dict-pager",
  "dict-prev", "dict-page", "dict-pages", "dict-next", "dict-confirm",
  "dict-confirm-message", "dict-cancel", "dict-confirm-clear", "dict-mark", "dict-approve",
  "dict-key-field", "verify-severity", "verify-kind", "verify-pager", "verify-prev",
  "verify-page", "verify-pages", "verify-next", "glossary-replace",
  "project-line", "project-input", "engine-badge", "pick", "launch-run", "launch-original",
  "launch-translated", "cancel", "progress", "bar-fill", "progress-bar", "progress-text",
  "dict-load", "dict-summary", "dict-key", "dict-text", "dict-save", "import-run",
  "config-summary", "key-input", "key-save", "key-clear", "key-use", "key-state",
  "source-lang", "toasts", "log-summary", "log-open", "delivery", "delivery-tier",
  "delivery-title", "delivery-copy", "delivery-caution", "recent", "recent-list",
  "project-title", "project-state", "sidebar-project-name", "stage-prepare",
  "stage-translate", "stage-deliver", "stage-prepare-status", "stage-translate-status",
  "stage-deliver-status", "task-title", "task-copy", "task-state", "primary-action",
  "task-secondary", "task-stats", "stat-translated", "stat-pending", "stat-total",
  "last-run", "last-run-title", "last-run-detail", "last-run-time", "health-engine",
  "health-strings", "health-translated", "health-delivery", "service-banner",
  "service-config", "config-load", "config-provider", "config-api-format", "config-model",
  "config-base-url", "config-save", "config-clear", "config-state", "config-query-models",
  "config-model-list", "config-model-status", "brand-home", "nav-overview", "nav-workflow",
  "translation-mode", "ocr-provider", "ocr-url", "ocr-url-field", "ocr-path", "ocr-path-field",
  "ocr-language", "ocr-psm", "ocr-tessdata", "ocr-tessdata-field", "ocr-config-save", "ocr-config-test",
  "ocr-config-state",
  "nav-dictionary", "nav-settings", "page-overview", "page-workflow", "page-dictionary",
  "page-settings", "overview-heading", "workflow-heading", "dictionary-heading",
  "settings-heading", "project-card-title", "project-card-line", "project-card-engine",
  "workflow-launch", "tab-service", "tab-credentials", "tab-translation", "tab-glossary",
  "settings-service", "settings-credentials", "settings-translation", "settings-glossary",
  "rail-toggle", "rail-toggle-icon", "ui-language",
  "rail-project-state", "rail-progress-fill", "route-prepare", "route-translate", "route-deliver",
  "route-prepare-status", "route-translate-status", "route-deliver-status",
  "dict-stat-total", "dict-stat-pending", "dict-stat-translated", "dict-stat-flagged",
  "dict-search", "dict-filter-all", "dict-filter-pending", "dict-filter-all-2", "dict-filter-pending-2",
  "dict-filter-translated", "dict-filter-translated-2", "dict-filter-flagged", "dict-filter-flagged-2",
  "dict-table-body", "dict-empty", "dict-count", "dict-detail", "dict-selected-source",
  "dict-selected-target", "dict-selected-meta", "dict-count-all", "dict-count-pending",
  "dict-count-translated", "dict-count-flagged", "dict-select-all", "dict-bulk-state",
  "dict-bulk-clear", "dict-clear", "verify-panel", "verify-summary", "verify-problems",
  "verify-empty", "import-strategy", "settings-status-reply", "glossary-count", "glossary-file",
  "glossary-search", "glossary-reload", "glossary-generate", "glossary-import", "glossary-export",
  "glossary-source", "glossary-target", "glossary-add", "glossary-table-body", "glossary-empty",
  "glossary-save", "glossary-apply", "glossary-overwrite", "glossary-state",
  "settings-status-dot", "settings-status", "settings-status-copy", "settings-status-provider",
  "settings-status-endpoint", "settings-status-checked", "settings-status-roundtrip",
  "config-test", "settings-test",
  "log-toggle", "log-dock", "log-backdrop", "log-refresh", "log-close", "log-lines", "log-count",
  "workspace",
  "image-review-dialog", "image-review-info", "image-review-hint", "image-review-preview", "image-review-list", "image-replacement-path",
  "image-review-close", "image-review-save", "image-review-apply", "image-review-auto", "image-review-prev", "image-review-next", "ocr-review-run",
];
const COMMANDS = ["scan", "extract", "status", "translate", "verify", "install",
  "uninstall", "export", "speaker", "terms", "doctor", "config"];

class FakeElement {
  constructor(id = "") {
    this.id = id;
    this.dataset = {};
    this.textContent = "";
    this.value = "";
    this.checked = false;
    this.disabled = false;
    this.hidden = false;
    this.title = "";
    this.placeholder = "";
    this.attributes = {};
    this.style = {};
    this.children = [];
    this.listeners = new Map();
    this.classList = {
      _set: new Set(),
      add(name) { this._set.add(name); },
      remove(name) { this._set.delete(name); },
      toggle(name, force) {
        const next = force === undefined ? !this._set.has(name) : Boolean(force);
        if (next) this._set.add(name); else this._set.delete(name);
        return next;
      },
      contains(name) { return this._set.has(name); },
      has(name) { return this._set.has(name); },
    };
    this._innerHTML = "";
  }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
  async dispatch(type, event = {}) {
    const handlers = this.listeners.get(type) || [];
    await Promise.all(handlers.map((fn) => fn(event)));
  }
  click() { return this.dispatch("click"); }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return this.attributes[name]; }
  appendChild(child) { child.parent = this; this.children.push(child); }
  remove() {
    this.removed = true;
    this.hidden = true;
    if (this.parent) {
      const at = this.parent.children.indexOf(this);
      if (at >= 0) this.parent.children.splice(at, 1);
    }
  }
  set innerHTML(value) { this._innerHTML = value; if (value === "") this.children = []; }
  get innerHTML() { return this._innerHTML; }
}

function makeStorage() {
  const values = new Map();
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
    clear() { values.clear(); },
  };
}

function makeDom(options = {}) {
  const storage = options.storage || makeStorage();
  const elements = new Map();
  for (const id of IDS) elements.set(id, new FakeElement(id));
  const actions = COMMANDS.map((cmd) => {
    const button = new FakeElement("");
    button.dataset.cmd = cmd;
    return button;
  });
  const translatable = [{ dataset: { i18n: "nav.overview" }, textContent: "" }];
  const document = {
    body: new FakeElement("body"),
    documentElement: { lang: "" },
    getElementById(id) { return elements.get(id) || null; },
    querySelectorAll(selector) {
      if (selector === "button[data-cmd]") return actions;
      if (selector === "[data-i18n]") return translatable;
      if (selector.startsWith("[data-i18n")) return [];
      throw new Error("unsupported selector: " + selector);
    },
    querySelector(selector) {
      const match = /^button\[data-cmd="([^"]+)"\]$/.exec(selector);
      if (match) return actions.find((button) => button.dataset.cmd === match[1]) || null;
      throw new Error("unsupported selector: " + selector);
    },
    createElement(tag) { return new FakeElement(tag); },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
  };
  const docListeners = new Map();
  const progressFns = [];
  const warningFns = [];
  const runCalls = [];
  const envelopes = [];
  const window = {
    prompt: () => null,
    localStorage: storage,
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    yakusha: {
      run: async (...args) => {
        runCalls.push(args);
        return envelopes.length > 0 ? envelopes.shift() : { ok: true, outcome: "ok" };
      },
      hasApiKey: async () => false,
      cancel: () => {},
      onProgress: (fn) => { progressFns.push(fn); },
      onWarning: (fn) => { warningFns.push(fn); },
      saveApiKey: async () => ({ saved: true }),
      clearApiKey: async () => ({}),
      loadDictionary: async () => ({ ok: true, entries: [], translated: 0, pendingCount: 0 }),
      saveEntry: async () => ({ ok: true, translated: 0, pendingCount: 0 }),
      saveEntries: async () => ({ ok: true, translated: 0, pendingCount: 0 }),
      pickOpenFile: async () => null,
      pickSaveFile: async () => null,
      testProvider: async () => ({ ok: true, latencyMs: 1, reply: "OK" }),
      testRemoteOcr: async () => ({ ok: true, attempts: 1, confidence: 90, segments: 1 }),
      loadGlossary: async () => ({ ok: true, exists: false, file: "C:/games/alpha/yakusha/glossary.json", entries: [] }),
      saveGlossary: async () => ({ ok: true, exists: true, file: "C:/games/alpha/yakusha/glossary.json", entries: [] }),
      pickDirectory: async () => null,
      pathForFile: () => "",
      resolveInput: async (value) => ({ input: value, path: value, kind: "directory" }),
      logPath: async () => "C:/logs/yakusha/gui.log",
      openLog: async () => ({ ok: true, path: "C:/logs/yakusha/gui.log" }),
      logTail: async () => ({ ok: true, path: "C:/logs/yakusha/gui.log", lines: [] }),
      listModels: async () => ({ ok: true, models: [] }),
      projectState: async () => ({ ok: true, dictionary: { translated: 0, pending: 0, total: 0 }, native: { installed: false, intact: true } }),
    },
  };
  const context = vm.createContext({
    window, document, console, JSON, Math, Object, Array, String, Promise, Date,
    Number, Boolean, Error, RegExp, URL, setTimeout, clearTimeout, localStorage: storage,
  });
  vm.runInContext(fs.readFileSync(I18N, "utf8"), context, { filename: "i18n.js" });
  vm.runInContext(fs.readFileSync(DELIVERY, "utf8"), context, { filename: "delivery.js" });
  vm.runInContext(fs.readFileSync(RECENT, "utf8"), context, { filename: "recent.js" });
  vm.runInContext(fs.readFileSync(RENDERER, "utf8"), context, { filename: "renderer.js" });
  return { context, elements, actions, runCalls, envelopes, document, window, storage, docListeners, progressFns, warningFns, translatable };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

function action(dom, command) {
  const button = dom.actions.find((item) => item.dataset.cmd === command);
  assert.ok(button, "missing action button: " + command);
  return button;
}

async function scan(dom, envelope) {
  dom.envelopes.push(envelope);
  await action(dom, "scan").click();
  await flush();
}

test("scan success shows the engine and enables the install path", async () => {
  const dom = makeDom();
  await scan(dom, {
    ok: true, outcome: "ok", engine: "rgss", engineVersion: "3",
    root: "C:/games/alpha", gameTitle: "Alpha",
    capabilities: { runtime: "inject", launch: true },
  });
  assert.equal(dom.elements.get("engine-badge").hidden, false);
  assert.equal(dom.elements.get("engine-badge").textContent, "rgss 3");
  assert.equal(dom.elements.get("project-line").textContent, "Ready to work");
  assert.equal(dom.elements.get("project-card-line").textContent, "C:/games/alpha");
  const install = action(dom, "install");
  assert.equal(install.disabled, false);
  assert.equal(install.title, "");
  await install.click();
  const call = dom.runCalls.at(-1);
  assert.equal(call[0], "install");
  assert.deepEqual({ ...call[2] }, {});
});

test("successful scans fill the recent row and a chip scans that folder again", async () => {
  const storage = makeStorage();
  const dom = makeDom({ storage });
  await scan(dom, {
    ok: true, outcome: "ok", engine: "mz", root: "C:/games/alpha", gameTitle: "Alpha",
    capabilities: { runtime: "plugin", launch: true },
  });
  const row = dom.elements.get("recent");
  const list = dom.elements.get("recent-list");
  assert.equal(row.hidden, false);
  assert.equal(list.children.length, 1);
  assert.equal(list.children[0].children[0].textContent, "Alpha");
  assert.equal(list.children[0].children[1].textContent, "mz");

  await scan(dom, {
    ok: true, outcome: "ok", engine: "mv", root: "C:/games/beta", gameTitle: "Beta",
    capabilities: { runtime: "plugin", launch: true },
  });
  assert.equal(list.children.length, 2);
  assert.equal(list.children[0].children[0].textContent, "Beta");

  dom.envelopes.push({
    ok: true, outcome: "ok", engine: "mz", root: "C:/games/alpha", gameTitle: "Alpha",
    capabilities: { runtime: "plugin", launch: true },
  });
  await list.children[1].click();
  await flush();
  assert.equal(dom.runCalls.at(-1)[0], "scan");
  assert.deepEqual([...dom.runCalls.at(-1)[1]], ["C:/games/alpha"]);
  assert.equal(dom.elements.get("project-line").textContent, "Ready to work");
  assert.equal(dom.elements.get("project-card-line").textContent, "C:/games/alpha");
});

test("a failed scan never enters the recent row", async () => {
  const storage = makeStorage();
  const dom = makeDom({ storage });
  await scan(dom, { ok: false, outcome: "error", error: { code: "E_NOT_PROJECT", message: "no game" } });
  assert.equal(dom.elements.get("recent").hidden, true);
  assert.equal(dom.elements.get("recent-list").children.length, 0);
});

test("scan success follows capability flags for install and launch", async () => {
  const dom = makeDom();
  await scan(dom, {
    ok: true, outcome: "ok", engine: "krkr", root: "C:/games/beta", gameTitle: "Beta",
    capabilities: { runtime: null, launch: false },
  });
  const install = action(dom, "install");
  const uninstall = action(dom, "uninstall");
  const launch = dom.elements.get("launch-run");
  assert.equal(install.disabled, true);
  assert.match(install.title, /no delivery layer yet/);
  assert.equal(uninstall.disabled, true);
  assert.match(uninstall.title, /no delivery layer yet/);
  assert.equal(launch.disabled, true);
  assert.equal(launch.title, "this engine cannot be launched from yakusha");
});

test("scan explains the delivery layer for every runtime value", async () => {
  const cases = [
    { runtime: "plugin", tier: "L4-plugin", title: "Plugin layer", caution: true },
    { runtime: "translation", tier: "L4-resource", title: "Translation resource", caution: false },
    { runtime: "inject", tier: "L4-inject", title: "Native components", caution: true },
    { runtime: "patch", tier: "L4-patch", title: "Overlay archive", caution: false },
    { runtime: null, tier: "L3-only", title: "No delivery layer", caution: false },
  ];
  for (const item of cases) {
    const dom = makeDom();
    await scan(dom, {
      ok: true, outcome: "ok", engine: "probe", root: "C:/games/delivery", gameTitle: "Delivery",
      capabilities: { runtime: item.runtime, launch: true },
    });
    const card = dom.elements.get("delivery");
    assert.equal(card.hidden, false, item.tier + " card should be visible");
    assert.equal(dom.elements.get("delivery-tier").textContent, item.tier);
    assert.equal(dom.elements.get("delivery-title").textContent, item.title);
    assert.ok(dom.elements.get("delivery-copy").textContent.length > 0);
    assert.equal(dom.elements.get("delivery-caution").hidden, !item.caution, item.tier + " caution visibility");
  }
});

test("scan without capabilities falls back to L3-only and a failed scan keeps the last project", async () => {
  const dom = makeDom();
  await scan(dom, { ok: true, outcome: "ok", engine: "unknown", root: "C:/games/unknown", gameTitle: "Unknown" });
  assert.equal(dom.elements.get("delivery").hidden, false);
  assert.equal(dom.elements.get("delivery-tier").textContent, "L3-only");
  await scan(dom, { ok: false, outcome: "error", error: { code: "E_NOT_PROJECT", message: "no game" } });
  assert.equal(dom.elements.get("delivery").hidden, false, "a failed scan must not erase the visible project");
  assert.equal(dom.elements.get("project-line").textContent, "Ready to work");
  assert.equal(dom.elements.get("project-card-line").textContent, "C:/games/unknown");
  assert.equal(dom.elements.get("project-state").textContent, "Scan failed — previous project kept");
});

test("scan E_MULTI_ROOT explains where to pick the project", async () => {
  const dom = makeDom();
  await scan(dom, {
    ok: false, outcome: "error",
    error: { code: "E_MULTI_ROOT", message: "found 2 projects", details: { candidates: ["a", "b"] } },
  });
  assert.equal(
    dom.elements.get("project-line").textContent,
    "multiple projects found — see details.candidates in the output",
  );
});

test("a failed scan keeps the previous project and its capability bits", async () => {
  const dom = makeDom();
  await scan(dom, {
    ok: true, outcome: "ok", engine: "rgss", root: "C:/games/alpha", gameTitle: "Alpha",
    capabilities: { runtime: "inject", launch: true },
  });
  assert.equal(action(dom, "install").disabled, false);

  // A failed scan is an event, not a project replacement: the user keeps the
  // working project and can still install or launch it.
  await scan(dom, { ok: false, outcome: "error", error: { code: "E_NOT_PROJECT", message: "no game" } });
  assert.equal(action(dom, "install").disabled, false);
  assert.equal(dom.elements.get("engine-badge").hidden, false);
  assert.equal(dom.elements.get("engine-badge").textContent, "rgss");
  await action(dom, "install").click();
  const call = dom.runCalls.at(-1);
  assert.deepEqual({ ...call[2] }, {});
});

test("the dictionary editor lists every key and opens the editor", async () => {
  const dom = makeDom();
  dom.window.yakusha.pickDirectory = async () => "C:/games/alpha";
  dom.envelopes.push({
    ok: true, outcome: "ok", engine: "mz", root: "C:/games/alpha", gameTitle: "Alpha",
    capabilities: { runtime: "plugin", launch: true },
  });
  await dom.elements.get("pick").click();
  await flush();
  dom.window.yakusha.loadDictionary = async () => ({
    ok: true, translated: 1, pendingCount: 2,
    entries: [
      { key: "Second line", pending: true },
      { key: "Third line", pending: true },
      { key: "Done", pending: false },
    ],
  });
  await dom.elements.get("dict-load").click();
  await flush();
  assert.equal(
    dom.elements.get("dict-summary").textContent,
    "1 translated, 2 pending (3 keys)",
  );
  // The hidden select carries only the selected key; the table carries the rest.
  const select = dom.elements.get("dict-key");
  assert.equal(select.children.length, 1);
  assert.equal(select.children[0].value, "Second line");
  // The legacy select stays in the DOM for the keyboard path but the visible
  // editor is the table plus the detail textarea.
  assert.equal(select.hidden, true);
  assert.equal(dom.elements.get("dict-text").hidden, false);
  assert.equal(dom.elements.get("dict-save").hidden, false);
});

test("remembering a key sends it once and clears the input", async () => {
  const dom = makeDom();
  let saved = null;
  dom.window.yakusha.saveApiKey = async (key) => { saved = key; return { saved: true }; };
  dom.elements.get("key-input").value = "sk-example";
  await dom.elements.get("key-save").click();
  assert.equal(saved, "sk-example");
  assert.equal(dom.elements.get("key-input").value, "");
  assert.equal(dom.elements.get("key-state").textContent, "key stored (encrypted)");
});

test("the stage band follows the same state as the current task", async () => {
  const dom = makeDom();
  assert.equal(dom.elements.get("stage-prepare-status").textContent, "Now");
  assert.equal(dom.elements.get("stage-translate-status").textContent, "Later");
  assert.equal(dom.elements.get("stage-deliver-status").textContent, "Later");
  await scan(dom, {
    ok: true, outcome: "ok", engine: "mz", root: "C:/games/alpha", gameTitle: "Alpha",
    capabilities: { runtime: "plugin", launch: true },
  });
  assert.equal(dom.elements.get("stage-prepare-status").textContent, "Now");
  assert.equal(dom.elements.get("stage-translate-status").textContent, "Later");
  assert.equal(dom.elements.get("stage-deliver-status").textContent, "Later");
  dom.envelopes.push({ ok: true, outcome: "ok", total: 12 });
  await action(dom, "extract").click();
  await flush();
  assert.equal(dom.elements.get("stage-prepare-status").textContent, "Done");
  assert.equal(dom.elements.get("stage-translate-status").textContent, "Now");
  assert.equal(dom.elements.get("stage-deliver-status").textContent, "Later");
});

test("config load fills the provider form and hides the setup banner", async () => {
  const dom = makeDom();
  dom.envelopes.push({
    ok: true, outcome: "ok", action: "list", file: "C:/cfg/config.json", exists: true,
    values: {
      provider: { value: "openai", source: "file" },
      model: { value: "gpt-4.1-mini", source: "file" },
      baseUrl: { value: "https://api.example.test/v1", source: "file" },
    },
    apiKey: { set: false, source: null },
  });
  await action(dom, "config").click();
  await flush();
  assert.equal(dom.elements.get("config-provider").value, "openai");
  assert.equal(dom.elements.get("config-model").value, "gpt-4.1-mini");
  assert.equal(dom.elements.get("config-base-url").value, "https://api.example.test/v1");
  assert.equal(dom.elements.get("service-banner").hidden, true);
  assert.match(dom.elements.get("config-summary").textContent, /Provider: openai · Format: \(not set\)/);
});

test("OCR settings switch between local and remote controls", async () => {
  const dom = makeDom();
  const provider = dom.elements.get("ocr-provider");
  await provider.dispatch("change");
  assert.equal(dom.elements.get("ocr-url-field").hidden, true);
  assert.equal(dom.elements.get("ocr-path-field").hidden, false);
  assert.equal(dom.elements.get("ocr-tessdata-field").hidden, false);
  provider.value = "remote";
  await provider.dispatch("change");
  assert.equal(dom.elements.get("ocr-url-field").hidden, false);
  assert.equal(dom.elements.get("ocr-path-field").hidden, true);
  assert.equal(dom.elements.get("ocr-tessdata-field").hidden, true);
  assert.equal(dom.elements.get("ocr-config-test").textContent, "Validate remote OCR URL");
  dom.elements.get("ocr-url").value = "http://127.0.0.1:8080/ocr";
  await dom.elements.get("ocr-config-test").click();
  assert.match(dom.elements.get("ocr-config-state").textContent, /Remote OCR connected/);
});

test("saving the service writes provider, model and base URL, then reloads", async () => {
  const dom = makeDom();
  dom.elements.get("config-provider").value = "compatible";
  dom.elements.get("config-model").value = "local-model";
  dom.elements.get("config-base-url").value = "http://127.0.0.1:8080/v1";
  dom.envelopes.push(
    { ok: true, outcome: "ok", action: "set", key: "provider", value: "compatible" },
    { ok: true, outcome: "ok", action: "set", key: "apiFormat", value: "chat-completions" },
    { ok: true, outcome: "ok", action: "set", key: "baseUrl", value: "http://127.0.0.1:8080/v1" },
    { ok: true, outcome: "ok", action: "set", key: "model", value: "local-model" },
    { ok: true, outcome: "ok", action: "list", values: {
      provider: { value: "compatible", source: "file" },
      apiFormat: { value: "chat-completions", source: "default" },
      model: { value: "local-model", source: "file" },
      baseUrl: { value: "http://127.0.0.1:8080/v1", source: "file" },
    }, apiKey: { set: true, source: "file" } },
  );
  await dom.elements.get("config-save").click();
  await flush();
  const calls = dom.runCalls.filter((call) => call[0] === "config");
  assert.deepEqual(calls.map((call) => [...call[1]]), [
    ["set", "provider", "compatible"],
    ["set", "apiFormat", "chat-completions"],
    ["set", "baseUrl", "http://127.0.0.1:8080/v1"],
    ["set", "model", "local-model"],
    ["list"],
  ]);
  assert.equal(dom.elements.get("config-state").textContent, "Service saved");
  assert.equal(dom.elements.get("service-banner").hidden, true);
});

test("clearing the service unsets every service field and restores the banner", async () => {
  const dom = makeDom();
  dom.elements.get("config-provider").value = "openai";
  dom.elements.get("config-model").value = "gpt-4.1-mini";
  dom.elements.get("config-base-url").value = "https://api.example.test/v1";
  dom.envelopes.push(
    { ok: true, outcome: "ok", action: "unset", key: "provider" },
    { ok: true, outcome: "ok", action: "unset", key: "model" },
    { ok: true, outcome: "ok", action: "unset", key: "baseUrl" },
    { ok: true, outcome: "ok", action: "unset", key: "apiFormat" },
  );
  await dom.elements.get("config-clear").click();
  await flush();
  const calls = dom.runCalls.filter((call) => call[0] === "config");
  assert.deepEqual(calls.map((call) => [...call[1]]), [
    ["unset", "provider"],
    ["unset", "model"],
    ["unset", "baseUrl"],
    ["unset", "apiFormat"],
  ]);
  assert.equal(dom.elements.get("config-provider").value, "");
  assert.equal(dom.elements.get("config-model").value, "");
  assert.equal(dom.elements.get("config-base-url").value, "");
  assert.equal(dom.elements.get("config-state").textContent, "Service cleared");
  assert.equal(dom.elements.get("service-banner").hidden, false);
  assert.match(dom.elements.get("config-summary").textContent, /^No service configured/);
});

test("a missing configuration opens the setup banner instead of failing silently", async () => {
  const dom = makeDom();
  dom.envelopes.push({
    ok: false, outcome: "error", error: { code: "E_CONFIG", message: "provider is not configured" },
  });
  await action(dom, "translate").click();
  await flush();
  assert.equal(dom.elements.get("service-banner").hidden, false);
  const toast = dom.elements.get("toasts").children.at(-1);
  assert.match(toast.textContent, /E_CONFIG/);
});

test("every id the renderer looks up exists in the page", () => {
  const html = fs.readFileSync(path.join(ROOT, "gui", "renderer", "index.html"), "utf8");
  const source = fs.readFileSync(RENDERER, "utf8");
  const ids = new Set([...source.matchAll(/\$\("([^"]+)"\)/g)].map((match) => match[1]));
  assert.ok(ids.size > 0);
  for (const id of ids) {
    assert.match(html, new RegExp('id="' + id + '"'), "index.html is missing #" + id);
  }
  const player = fs.readFileSync(path.join(ROOT, "gui", "renderer", "player.js"), "utf8");
  const playerIds = new Set([...player.matchAll(/\$\("([^"]+)"\)/g)].map((match) => match[1]));
  assert.ok(playerIds.size > 0);
  for (const id of playerIds) {
    assert.match(html, new RegExp('id="' + id + '"'), "index.html is missing #" + id);
  }
});

test("the workspace includes translation monitoring, settings tabs and no SmartScreen note", () => {
  assert.match(fs.readFileSync(path.join(ROOT, "gui", "renderer", "index.html"), "utf8"), /id="page-monitor"/);
  const html = fs.readFileSync(path.join(ROOT, "gui", "renderer", "index.html"), "utf8");
  assert.match(html, /id="nav-overview"/);
  assert.match(html, /id="page-workflow"/);
  assert.match(html, /id="tab-glossary"/);
  assert.match(html, /id="log-toggle"/);
  assert.doesNotMatch(html, /SmartScreen|SHA256SUMS/);
});

test("the imported project card owns both launch actions", () => {
  const html = fs.readFileSync(path.join(ROOT, "gui", "renderer", "index.html"), "utf8");
  const start = html.indexOf('id="project"');
  const end = html.indexOf('id="actions"');
  assert.ok(start > 0 && end > start);
  const card = html.slice(start, end);
  assert.match(card, /id="launch-original"/);
  assert.match(card, /id="launch-translated"/);
});

test("the workspace rail collapses, swaps its glyph and remembers the choice", async () => {
  const storage = makeStorage();
  const dom = makeDom({ storage });
  const toggle = dom.elements.get("rail-toggle");
  assert.equal(dom.document.body.classList.contains("rail-collapsed"), false);
  assert.equal(dom.elements.get("rail-toggle-icon").textContent, "«");
  await toggle.click();
  assert.equal(dom.document.body.classList.contains("rail-collapsed"), true);
  assert.equal(dom.elements.get("rail-toggle-icon").textContent, "»");
  assert.equal(storage.getItem("yakusha.rail.collapsed"), "1");

  const restored = makeDom({ storage });
  assert.equal(restored.document.body.classList.contains("rail-collapsed"), true);
  assert.equal(restored.elements.get("rail-toggle-icon").textContent, "»");
  await restored.elements.get("rail-toggle").click();
  assert.equal(restored.document.body.classList.contains("rail-collapsed"), false);
  assert.equal(storage.getItem("yakusha.rail.collapsed"), "0");
});

test("a folder dropped on the window scans it through pathForFile", async () => {
  const dom = makeDom();
  const dropped = { name: "game" };
  const seen = [];
  dom.window.yakusha.pathForFile = (file) => { seen.push(file); return "D:/games/dropped"; };
  dom.window.yakusha.resolveInput = async (value) => ({ input: value, path: value, kind: "directory" });
  dom.envelopes.push({
    ok: true, outcome: "ok", engine: "mv", root: "D:/games/dropped", gameTitle: "Dropped",
    capabilities: { runtime: "plugin", launch: true },
  });
  for (const fn of dom.docListeners.get("drop") || []) {
    await fn({ preventDefault() {}, dataTransfer: { files: [dropped] } });
  }
  await flush();
  assert.deepEqual(seen, [dropped]);
  const call = dom.runCalls.at(-1);
  assert.equal(call[0], "scan");
  assert.deepEqual([...call[1]], ["D:/games/dropped"]);
  assert.equal(dom.elements.get("project-input").hidden, true);
  assert.equal(dom.elements.get("project-line").textContent, "Ready to work");
  assert.equal(dom.elements.get("project-card-line").textContent, "D:/games/dropped");
});

test("a game exe dropped on the window scans its containing folder", async () => {
  const dom = makeDom();
  const dropped = { name: "Game.exe" };
  const seen = [];
  dom.window.yakusha.pathForFile = (file) => { seen.push(file); return "D:/games/picked/Game.exe"; };
  dom.window.yakusha.resolveInput = async (value) => ({
    input: value, path: "D:/games/picked", kind: "file",
  });
  dom.envelopes.push({
    ok: true, outcome: "ok", engine: "mv", root: "D:/games/picked/www", gameTitle: "Picked",
    capabilities: { runtime: "plugin", launch: true },
  });
  for (const fn of dom.docListeners.get("drop") || []) {
    await fn({ preventDefault() {}, dataTransfer: { files: [dropped] } });
  }
  await flush();
  assert.deepEqual(seen, [dropped]);
  const call = dom.runCalls.at(-1);
  assert.equal(call[0], "scan");
  assert.deepEqual([...call[1]], ["D:/games/picked"]);
  assert.equal(dom.elements.get("project-input").textContent, "Selected file: D:/games/picked/Game.exe");
  assert.equal(dom.elements.get("project-line").textContent, "Ready to work");
  assert.equal(dom.elements.get("project-card-line").textContent, "D:/games/picked/www");

  // The recent chip must remember both paths: the file the user chose and the
  // folder the scan actually reads.
  dom.envelopes.push({
    ok: true, outcome: "ok", engine: "mv", root: "D:/games/picked/www", gameTitle: "Picked",
    capabilities: { runtime: "plugin", launch: true },
  });
  await dom.elements.get("recent-list").children[0].click();
  await flush();
  assert.deepEqual([...dom.runCalls.at(-1)[1]], ["D:/games/picked"]);
  assert.equal(dom.elements.get("project-input").textContent, "Selected file: D:/games/picked/Game.exe");

  // A bare Scan button rescans the project root but must not replace the
  // file the user originally dropped in the Selected line.
  dom.envelopes.push({
    ok: true, outcome: "ok", engine: "mv", root: "D:/games/picked/www", gameTitle: "Picked",
    capabilities: { runtime: "plugin", launch: true },
  });
  await action(dom, "scan").click();
  await flush();
  assert.deepEqual([...dom.runCalls.at(-1)[1]], ["D:/games/picked/www"]);
  assert.equal(dom.elements.get("project-input").textContent, "Selected file: D:/games/picked/Game.exe");
});

test("a drop without files is ignored", async () => {
  const dom = makeDom();
  for (const fn of dom.docListeners.get("drop") || []) {
    await fn({ preventDefault() {}, dataTransfer: { files: [] } });
    await fn({ preventDefault() {} });
  }
  await flush();
  assert.equal(dom.runCalls.length, 0);
  assert.equal(dom.document.body.classList.has("dragging"), false);
});

test("dragover and dragleave toggle the dragging hint", async () => {
  const dom = makeDom();
  for (const fn of dom.docListeners.get("dragover") || []) await fn({ preventDefault() {} });
  assert.equal(dom.document.body.classList.has("dragging"), true);
  for (const fn of dom.docListeners.get("dragleave") || []) await fn({ preventDefault() {} });
  assert.equal(dom.document.body.classList.has("dragging"), false);
});

test("nested dragenter events keep the drop hint until the pointer leaves", async () => {
  const dom = makeDom();
  const fire = async (type) => {
    for (const fn of dom.docListeners.get(type) || []) await fn({ preventDefault() {} });
  };
  await fire("dragenter");
  await fire("dragenter");
  await fire("dragleave");
  assert.equal(dom.document.body.classList.has("dragging"), true);
  await fire("dragleave");
  assert.equal(dom.document.body.classList.has("dragging"), false);
});

test("a drop without a File falls back to its file URI", async () => {
  const dom = makeDom();
  const seen = [];
  dom.window.yakusha.pathForFile = () => "";
  dom.window.yakusha.resolveInput = async (value) => {
    seen.push(value);
    return { input: value, path: value, kind: "file" };
  };
  dom.envelopes.push({
    ok: true, outcome: "ok", engine: "mv", root: "C:/games/Alpha Game", gameTitle: "Alpha",
    capabilities: { runtime: "plugin", launch: true },
  });
  const transfer = {
    files: [],
    getData(type) {
      return type === "text/uri-list" ? "file:///C:/games/Alpha%20Game/Game.exe" : "";
    },
  };
  for (const fn of dom.docListeners.get("drop") || []) await fn({ preventDefault() {}, dataTransfer: transfer });
  await flush();
  assert.deepEqual(seen, ["C:\\games\\Alpha Game\\Game.exe"]);
  assert.deepEqual([...dom.runCalls.at(-1)[1]], ["C:\\games\\Alpha Game\\Game.exe"]);
});

test("the picker scans the chosen directory and a canceled picker does nothing", async () => {
  const dom = makeDom();
  dom.window.yakusha.pickDirectory = async () => "C:/games/picked";
  dom.envelopes.push({
    ok: true, outcome: "ok", engine: "mz", root: "C:/games/picked", gameTitle: "Picked",
    capabilities: { runtime: "plugin", launch: true },
  });
  await dom.elements.get("pick").click();
  await flush();
  assert.deepEqual([...dom.runCalls.at(-1)[1]], ["C:/games/picked"]);
  assert.equal(dom.elements.get("project-input").hidden, true);
  assert.equal(dom.elements.get("project-line").textContent, "Ready to work");
  assert.equal(dom.elements.get("project-card-line").textContent, "C:/games/picked");
  dom.window.yakusha.pickDirectory = async () => null;
  await dom.elements.get("pick").click();
  await flush();
  assert.equal(dom.runCalls.length, 1);
});

test("the cancel button forwards to the host", async () => {
  const dom = makeDom();
  let canceled = 0;
  dom.window.yakusha.cancel = () => { canceled += 1; };
  await dom.elements.get("cancel").click();
  assert.equal(canceled, 1);
});

test("progress updates the bar and stale run ids are ignored", async () => {
  const dom = makeDom();
  await scan(dom, {
    ok: true, outcome: "ok", engine: "mz", root: "C:/games/alpha", gameTitle: "Alpha",
    capabilities: { runtime: "plugin", launch: true },
  });
  assert.equal(dom.progressFns.length, 1);
  const progress = dom.elements.get("progress");
  const fire = (event) => dom.progressFns[0](event);
  await fire({ runId: 1, progress: { done: 5, total: 10, translated: 4 } });
  assert.equal(progress.hidden, false);
  assert.equal(dom.elements.get("bar-fill").style.width, "50%");
  assert.equal(dom.elements.get("progress-text").textContent, "5/10 entries, 4 translated");
  await fire({ runId: 99, progress: { done: 9, total: 10, translated: 9 } });
  assert.equal(dom.elements.get("bar-fill").style.width, "50%");
  // A new run invalidates the old id; the new id is accepted again.
  await scan(dom, {
    ok: true, outcome: "ok", engine: "mv", root: "C:/games/beta", gameTitle: "Beta",
    capabilities: { runtime: "plugin", launch: true },
  });
  assert.equal(progress.hidden, true);
  await fire({ runId: 1, progress: { done: 9, total: 10, translated: 9 } });
  assert.equal(progress.hidden, true);
  await fire({ runId: 2, progress: { done: 3, total: 6, translated: 2 } });
  assert.equal(dom.elements.get("bar-fill").style.width, "50%");
  assert.equal(dom.elements.get("progress-text").textContent, "3/6 entries, 2 translated");
});

test("warning lines become warning toasts", async () => {
  const dom = makeDom();
  await scan(dom, {
    ok: true, outcome: "ok", engine: "mz", root: "C:/games/alpha", gameTitle: "Alpha",
    capabilities: { runtime: "plugin", launch: true },
  });
  assert.equal(dom.warningFns.length, 1);
  const stack = dom.elements.get("toasts");
  const before = stack.children.length;
  dom.warningFns[0]({ line: "warn: glossary miss" });
  assert.equal(stack.children.length, before + 1);
  const toast = stack.children.at(-1);
  assert.match(toast.className, /toast-warning/);
  assert.match(toast.textContent, /^Warning — warn: glossary miss/);
});

test("a command shows its result as one short toast instead of the raw envelope", async () => {
  const dom = makeDom();
  dom.envelopes.push({
    ok: true, outcome: "ok", translated: 10, total: 20, pending: 10,
  });
  await action(dom, "translate").click();
  await flush();
  const stack = dom.elements.get("toasts");
  assert.equal(stack.children.length, 1);
  const toast = stack.children[0];
  assert.match(toast.className, /toast-success/);
  assert.equal(toast.textContent, "Translate — 10/20 translated · 10 pending");
  assert.equal(dom.elements.has("payload"), false);
});

test("a failed command turns the toast into the error code and message", async () => {
  const dom = makeDom();
  dom.envelopes.push({
    ok: false, outcome: "error",
    error: { code: "E_EXTRACT", message: "the data folder is missing" },
  });
  await action(dom, "extract").click();
  await flush();
  const toast = dom.elements.get("toasts").children.at(-1);
  assert.match(toast.className, /toast-error/);
  assert.equal(toast.textContent, "Extract — E_EXTRACT · the data folder is missing");
});

test("the log panel shows the host log path and opens it", async () => {
  const dom = makeDom();
  await flush();
  assert.equal(dom.elements.get("log-summary").textContent, "Detailed output: C:/logs/yakusha/gui.log");
  let opened = 0;
  dom.window.yakusha.openLog = async () => { opened += 1; return { ok: true, path: "C:/logs/yakusha/gui.log" }; };
  await dom.elements.get("log-open").click();
  assert.equal(opened, 1);
});

test("translate and verify send the source language explicitly, ja by default", async () => {
  const dom = makeDom();
  assert.equal(dom.elements.get("source-lang").value, "");
  dom.envelopes.push({ ok: true, outcome: "ok", translated: 2, total: 4, pending: 2 });
  await action(dom, "translate").click();
  await flush();
  let call = dom.runCalls.at(-1);
  assert.equal(call[0], "translate");
  assert.deepEqual({ ...call[2] }, { "source-lang": "ja" });
  dom.envelopes.push({ ok: true, outcome: "ok" });
  await action(dom, "verify").click();
  await flush();
  call = dom.runCalls.at(-1);
  assert.equal(call[0], "verify");
  assert.deepEqual({ ...call[2] }, { "source-lang": "ja" });
});

test("switching the source language to English reaches translate and verify only", async () => {
  const dom = makeDom();
  dom.elements.get("source-lang").value = "en";
  dom.envelopes.push({ ok: true, outcome: "ok", translated: 0, total: 0, pending: 0 });
  await action(dom, "translate").click();
  await flush();
  assert.deepEqual({ ...dom.runCalls.at(-1)[2] }, { "source-lang": "en" });
  dom.envelopes.push({ ok: true, outcome: "ok" });
  await action(dom, "verify").click();
  await flush();
  assert.deepEqual({ ...dom.runCalls.at(-1)[2] }, { "source-lang": "en" });
  // Commands without a source language keep an empty flag set.
  await scan(dom, {
    ok: true, outcome: "ok", engine: "mz", root: "C:/games/alpha", gameTitle: "Alpha",
    capabilities: { runtime: "plugin", launch: true },
  });
  assert.deepEqual({ ...dom.runCalls.at(-1)[2] }, {});
});

test("the rail switches between independent pages and settings tabs", async () => {
  const dom = makeDom();
  assert.equal(dom.elements.get("page-overview").hidden, false);
  assert.equal(dom.elements.get("page-settings").hidden, true);
  await dom.elements.get("nav-workflow").click();
  assert.equal(dom.elements.get("page-workflow").hidden, false);
  assert.equal(dom.elements.get("page-overview").hidden, true);
  assert.equal(dom.elements.get("nav-workflow").classList.has("is-active"), true);
  await dom.elements.get("nav-settings").click();
  assert.equal(dom.elements.get("page-settings").hidden, false);
  assert.equal(dom.elements.get("settings-service").hidden, false);
  assert.equal(dom.elements.get("settings-glossary").hidden, true);
  await dom.elements.get("tab-glossary").click();
  assert.equal(dom.elements.get("settings-glossary").hidden, false);
  assert.equal(dom.elements.get("settings-service").hidden, true);
  assert.equal(dom.elements.get("tab-glossary").classList.has("is-active"), true);
});

test("local model discovery warns when the other launcher occupies the same port", async () => {
  for (const [format,model] of [["strata","sakura-14b"],["sakura","qwen4-35b-a3b-compact"]]) {
    const dom = makeDom();
    const el = id => dom.elements.get(id);
    el("config-provider").value = "compatible";
    el("config-api-format").value = format;
    el("config-base-url").value = "http://127.0.0.1:8080/v1";
    el("key-use").checked = true;
    dom.window.yakusha.listModels = async request => {
      dom.request = request;
      return {ok:true, models:[model]};
    };
    await el("config-query-models").click();
    await flush();
    assert.equal(dom.request.apiFormat,format);
    assert.equal(dom.request.useStoredKey,false);
    assert.equal(el("config-model").value,"");
    assert.match(el("config-model-status").textContent,/different model/);
  }
});

test("fetch models lists clickable models and fills the model field", async () => {
  const dom = makeDom();
  dom.elements.get("config-provider").value = "compatible";
  dom.elements.get("config-base-url").value = "http://127.0.0.1:8080/v1";
  dom.window.yakusha.listModels = async (request) => {
    dom.modelRequest = request;
    return { ok: true, models: ["model-a", "model-b"] };
  };
  await dom.elements.get("config-query-models").click();
  await flush();
  assert.deepEqual({ ...dom.modelRequest }, { provider: "compatible", baseUrl: "http://127.0.0.1:8080/v1", useStoredKey: false });
  const list = dom.elements.get("config-model-list");
  assert.equal(list.hidden, false);
  assert.equal(list.children.length, 2);
  assert.equal(list.children[0].textContent, "model-a");
  assert.match(dom.elements.get("config-model-status").textContent, /2 models available/);
  await list.children[1].click();
  assert.equal(dom.elements.get("config-model").value, "model-b");
  assert.equal(list.children[1].classList.has("is-selected"), true);
  assert.equal(dom.elements.get("config-model-status").textContent, "Selected model-b");
});

test("Magpie leaves manual entry available on gateway failure and empty lists", async () => {
  const dom = makeDom();
  const el = id => dom.elements.get(id);
  vm.runInContext('servicePreset = "magpie"', dom.context);
  el("config-provider").value = "compatible";
  el("config-base-url").value = "http://127.0.0.1:3425/v1";
  el("config-model").value = "group/test";
  dom.window.yakusha.listModels = async () => ({ok:false, error:{code:"E_PROVIDER"}});
  await el("config-query-models").click();
  assert.match(el("config-model-status").textContent, /Magpie is running/);
  dom.window.yakusha.listModels = async () => ({ok:true, models:[]});
  await el("config-query-models").click();
  assert.match(el("config-model-status").textContent, /no models/);
  assert.equal(el("config-model").value, "group/test");
  assert.equal(el("config-model").hidden, false);
});

test("a late Magpie response cannot replace another service's models", async () => {
  const dom = makeDom();
  const el = id => dom.elements.get(id);
  vm.runInContext('servicePreset = "magpie"', dom.context);
  el("config-provider").value = "compatible";
  el("config-base-url").value = "http://127.0.0.1:3425/v1";
  let finish;
  dom.window.yakusha.listModels = () => new Promise(resolve => { finish = resolve; });
  const pending = el("config-query-models").click();
  vm.runInContext('servicePreset = "cloud"; clearModelChoices()', dom.context);
  dom.window.yakusha.listModels = async () => ({ok:true, models:["current"]});
  await el("config-query-models").click();
  finish({ok:true, models:["stale"]});
  await pending;
  assert.equal(el("config-model-list").children[0].textContent, "current");
  assert.match(el("config-model-status").textContent, /1 model available/);
});

test("mock model listing works without a base URL", async () => {
  const dom = makeDom();
  dom.elements.get("config-provider").value = "mock";
  dom.window.yakusha.listModels = async () => ({ ok: true, models: ["mock"] });
  await dom.elements.get("config-query-models").click();
  await flush();
  assert.equal(dom.elements.get("config-model-list").children.length, 1);
  assert.equal(dom.elements.get("config-model-list").children[0].textContent, "mock");
});

test("RGSS shows original and translated launch buttons and gates the translated one", async () => {
  const dom = makeDom();
  dom.window.yakusha.projectState = async () => ({
    ok: true, dictionary: { translated: 0, pending: 3, total: 3 }, native: { installed: false, intact: true },
  });
  await scan(dom, {
    ok: true, outcome: "ok", engine: "rgss", engineVersion: "3",
    root: "C:/games/alpha", gameTitle: "Alpha",
    capabilities: { runtime: "inject", launch: true },
  });
  assert.equal(dom.elements.get("launch-run").hidden, true);
  assert.equal(dom.elements.get("launch-original").hidden, false);
  assert.equal(dom.elements.get("launch-translated").hidden, false);
  assert.equal(dom.elements.get("launch-original").disabled, false);
  assert.equal(dom.elements.get("launch-translated").disabled, true);
  assert.equal(dom.elements.get("launch-translated").title, "The game has not been translated yet");

  dom.window.yakusha.projectState = async () => ({
    ok: true, dictionary: { translated: 2, pending: 1, total: 3 }, native: { installed: true, intact: true },
  });
  await scan(dom, {
    ok: true, outcome: "ok", engine: "rgss", engineVersion: "3",
    root: "C:/games/alpha", gameTitle: "Alpha",
    capabilities: { runtime: "inject", launch: true },
  });
  assert.equal(dom.elements.get("launch-translated").disabled, false);
  assert.equal(dom.elements.get("launch-translated").title, "");
  await dom.elements.get("launch-original").click();
  await flush();
  assert.deepEqual({ ...dom.runCalls.at(-1)[2] }, { original: true });
  await dom.elements.get("launch-translated").click();
  await flush();
  assert.deepEqual({ ...dom.runCalls.at(-1)[2] }, {});
});

test("a non-RGSS engine keeps a single launch button", async () => {
  const dom = makeDom();
  await scan(dom, {
    ok: true, outcome: "ok", engine: "mz", root: "C:/games/alpha", gameTitle: "Alpha",
    capabilities: { runtime: "plugin", launch: true },
  });
  assert.equal(dom.elements.get("launch-run").hidden, false);
  assert.equal(dom.elements.get("launch-original").hidden, true);
  assert.equal(dom.elements.get("launch-translated").hidden, true);
  assert.equal(dom.elements.get("launch-run").disabled, false);
});

test("verify findings do not mark the project ready to install", async () => {
  const dom = makeDom();
  await scan(dom, {
    ok: true, outcome: "ok", engine: "mz", root: "C:/games/alpha", gameTitle: "Alpha",
    capabilities: { runtime: "plugin", launch: true },
  });
  dom.envelopes.push({
    ok: true, outcome: "findings", translated: 2, total: 4, pending: 2, errors: 2, warnings: 0,
    counts: { codes: 2 }, problems: [],
  });
  await action(dom, "verify").click();
  await flush();
  assert.equal(dom.elements.get("primary-action").dataset.action, "extract");
  assert.match(dom.elements.get("task-state").textContent, /In progress/);
});

test("the bottom log toggle fetches and renders log lines", async () => {
  const dom = makeDom();
  dom.window.yakusha.logTail = async (request) => {
    assert.deepEqual({ ...request }, { limit: 200 });
    return { ok: true, path: "C:/logs/yakusha/gui.log", lines: ["one", { time: "2026-11-16T10:00:00.000Z", event: "run.start", command: "scan" }, JSON.stringify({ time: "2026-11-16T10:00:01.000Z", event: "run.result", command: "scan", outcome: "ok" })] };
  };
  await dom.elements.get("log-toggle").click();
  await flush();
  assert.equal(dom.elements.get("log-dock").hidden, false);
  assert.equal(dom.elements.get("log-lines").children.length, 3);
  assert.equal(dom.elements.get("log-lines").children[0].textContent, "one");
  assert.match(dom.elements.get("log-lines").children[1].textContent, /10:00:00 · run.start · scan/);
  assert.match(dom.elements.get("log-lines").children[2].textContent, /10:00:01 · run.result · scan · ok/);
  assert.equal(dom.elements.get("log-lines").children[2].dataset.event, "run.result");
  assert.equal(dom.elements.get("log-count").textContent, "3");
  await dom.elements.get("log-close").click();
  assert.equal(dom.elements.get("log-dock").hidden, true);
});
test("the language selector switches static and dynamic text and remembers the choice", async () => {
  const dom = makeDom();
  await scan(dom, {
    ok: true, outcome: "ok", engine: "mz", root: "C:/games/alpha", gameTitle: "Alpha",
    capabilities: { runtime: "plugin", launch: true },
  });
  assert.equal(dom.elements.get("ui-language").value, "en");
  assert.equal(dom.translatable[0].textContent, "Overview");
  assert.equal(dom.elements.get("task-state").textContent, "In progress");

  dom.elements.get("ui-language").value = "zh";
  await dom.elements.get("ui-language").dispatch("change");

  assert.equal(dom.translatable[0].textContent, "总览");
  assert.equal(dom.elements.get("project-line").textContent, "可以开始");
  assert.equal(dom.elements.get("task-state").textContent, "进行中");
  assert.equal(dom.document.documentElement.lang, "zh");
  assert.equal(dom.storage.getItem("yakusha.lang"), "zh");
});

test("the quality table renders translations, contexts and the flagged filter", async () => {
  const dom = makeDom();
  await scan(dom, {
    ok: true, outcome: "ok", engine: "mz", root: "C:/games/alpha", gameTitle: "Alpha",
    capabilities: { runtime: "plugin", launch: true },
  });
  dom.window.yakusha.loadDictionary = async () => ({
    ok: true, translated: 1, pendingCount: 2,
    entries: [
      { key: "Alpha", text: "阿尔法", contexts: ["scene one"], pending: false },
      { key: "Beta", text: "", contexts: [], pending: true },
      { key: "Gamma", text: "", contexts: [], pending: true, error: { code: "E_X", message: "bad" } },
    ],
  });
  let saved = null;
  dom.window.yakusha.saveEntry = async (root, key, text) => {
    saved = { root, key, text };
    return { ok: true, translated: 1, pendingCount: 2 };
  };
  await dom.elements.get("dict-load").click();
  await flush();
  assert.equal(dom.elements.get("dict-stat-total").textContent, "3");
  assert.equal(dom.elements.get("dict-stat-pending").textContent, "2");
  assert.equal(dom.elements.get("dict-stat-translated").textContent, "1");
  assert.equal(dom.elements.get("dict-stat-flagged").textContent, "1");
  assert.equal(dom.elements.get("dict-count-flagged").textContent, "1");
  const body = dom.elements.get("dict-table-body");
  assert.equal(body.children.length, 3);
  assert.equal(body.children[0].children[2].textContent, "阿尔法");
  assert.equal(body.children[0].children[3].textContent, "scene one");
  await dom.elements.get("dict-filter-flagged").click();
  assert.equal(body.children.length, 1);
  assert.equal(body.children[0].children[1].textContent, "Gamma");
  await body.children[0].click();
  assert.equal(dom.elements.get("dict-selected-source").textContent, "Gamma");
  dom.elements.get("dict-text").value = "伽马";
  await dom.elements.get("dict-save").click();
  await flush();
  assert.deepEqual(saved, { root: "C:/games/alpha", key: "Gamma", text: "伽马" });
});

test("the verify panel lists problems and jumps to the dictionary entry", async () => {
  const dom = makeDom();
  await scan(dom, {
    ok: true, outcome: "ok", engine: "mz", root: "C:/games/alpha", gameTitle: "Alpha",
    capabilities: { runtime: "plugin", launch: true },
  });
  dom.window.yakusha.loadDictionary = async () => ({
    ok: true, translated: 1, pendingCount: 1,
    entries: [
      { key: "Alpha", text: "阿尔法", contexts: [], pending: false },
      { key: "Beta", text: "", contexts: [], pending: true },
    ],
  });
  await dom.elements.get("dict-load").click();
  await flush();
  dom.envelopes.push({
    ok: true, outcome: "findings", errors: 1, warnings: 1,
    problems: [
      { kind: "kana", severity: "warn", key: "Beta", detail: "kana left" },
      { kind: "echo", severity: "error", key: "Alpha", detail: "echo of source" },
    ],
  });
  await action(dom, "verify").click();
  await flush();
  assert.equal(dom.elements.get("verify-panel").hidden, false);
  assert.equal(dom.elements.get("verify-summary").textContent, "1 errors · 1 warnings");
  const list = dom.elements.get("verify-problems");
  assert.equal(list.children.length, 2);
  assert.match(list.children[0].className, /is-error/);
  await list.children[0].click();
  assert.equal(dom.elements.get("page-dictionary").hidden, false);
  assert.equal(dom.elements.get("dict-selected-source").textContent, "Alpha");
});

test("the glossary loads, adds, saves, mines and applies terms", async () => {
  const dom = makeDom();
  await scan(dom, {
    ok: true, outcome: "ok", engine: "mz", root: "C:/games/alpha", gameTitle: "Alpha",
    capabilities: { runtime: "plugin", launch: true },
  });
  const file = "C:/games/alpha/yakusha/glossary.json";
  dom.window.yakusha.loadGlossary = async () => ({ file, exists: true, entries: [{ source: "HP", target: "生命" }] });
  let saved = null;
  dom.window.yakusha.saveGlossary = async (root, entries, out) => {
    saved = { root, entries, out: out || file };
    return { file: out || file, exists: true, entries };
  };
  await dom.elements.get("nav-settings").click();
  await flush();
  assert.equal(dom.elements.get("page-settings").hidden, false);
  assert.equal(dom.elements.get("glossary-count").textContent, "1 terms");
  assert.equal(dom.elements.get("glossary-file").textContent, "yakusha/glossary.json");
  assert.equal(dom.elements.get("glossary-table-body").children.length, 1);
  dom.elements.get("glossary-source").value = "MP";
  dom.elements.get("glossary-target").value = "魔力";
  await dom.elements.get("glossary-add").click();
  assert.equal(dom.elements.get("glossary-count").textContent, "2 terms");
  await dom.elements.get("glossary-save").click();
  await flush();
  assert.equal(saved.entries.length, 2);
  dom.envelopes.push({ ok: true, outcome: "ok", terms: [{ name: "ATK", suggested: "攻击", status: "ok" }] });
  await dom.elements.get("glossary-generate").click();
  await flush();
  assert.equal(dom.elements.get("glossary-count").textContent, "3 terms");
  dom.envelopes.push({ ok: true, outcome: "ok", translated: 3, pending: 0 });
  await dom.elements.get("glossary-apply").click();
  await flush(); await flush();
  const call = dom.runCalls.at(-1);
  assert.equal(call[0], "translate");
  assert.equal(call[2].glossary, file);
  assert.equal(call[2]["glossary-only"], true);
});

test("the connection test reports the provider reply and round trip", async () => {
  const dom = makeDom();
  dom.elements.get("config-provider").value = "openai";
  dom.elements.get("config-model").value = "test-model";
  dom.window.yakusha.testProvider = async () => ({ ok: true, latencyMs: 42, reply: "OK" });
  await dom.elements.get("config-test").click();
  await flush();
  assert.equal(dom.elements.get("settings-status-reply").textContent, "OK");
  assert.equal(dom.elements.get("settings-status-roundtrip").textContent, "42 ms");
  assert.match(dom.elements.get("toasts").children.at(-1).textContent, /Service replied: OK/);
});

async function qualityDom(size) {
  const dom = makeDom();
  await scan(dom, { ok: true, outcome: "ok", engine: "mz", root: "C:/games/alpha", gameTitle: "Alpha",
    capabilities: { runtime: "plugin", launch: true } });
  const entries = Array.from({ length: size }, (_, i) => ({ key: "item" + i, text: "target" + i, pending: false }));
  dom.window.yakusha.loadDictionary = async () => ({ entries, translated: size, pendingCount: 0 });
  await dom.elements.get("dict-load").click();
  return { dom, entries, el: (id) => dom.elements.get(id) };
}

test("40k terms: page-local selection, cancellation and explicit bulk confirmation", async () => {
  const { dom, el } = await qualityDom(40002);
  let updates = null;
  dom.window.yakusha.saveEntries = async (_, rows) => { updates = rows; return { ok: true }; };
  const all = el("dict-select-all");
  const body = el("dict-table-body");
  assert.equal(body.children.length, 100);
  all.checked = true;
  await all.dispatch("change");
  await el("dict-bulk-clear").click();
  assert.match(el("dict-confirm-message").textContent, /100/);
  await el("dict-cancel").click();
  assert.equal(updates, null);
  el("dict-page").value = "401";
  await el("dict-page").dispatch("change");
  assert.equal(all.checked, false);
  assert.equal(body.children.length, 2);
  all.checked = true;
  await all.dispatch("change");
  await el("dict-bulk-clear").click();
  assert.equal(updates, null);
  await el("dict-confirm-clear").click();
  assert.equal(updates.length, 2);
  assert.equal(updates[1].key, "item40001");
  assert.equal(updates[1].expectedText, "target40001");
  assert.equal(updates[1].text, "");
  await el("dict-prev").click();
  assert.equal(body.children[0].children[1].textContent, "item39900");
  el("dict-search").value = "item40001";
  await el("dict-search").dispatch("input");
  assert.equal(body.children.length, 1);
  assert.equal(el("dict-pager").hidden, true);
});

test("problem paging and severity/type filters jump past the first 300 terms", async () => {
  const { dom, el } = await qualityDom(502);
  const problems = Array.from({ length: 101 }, (_, i) => ({
    severity: i ? "warn" : "error", key: "item" + (400 + i), kind: i ? "kana" : "echo",
  }));
  dom.envelopes.push({ ok: true, outcome: "findings", errors: 1, warnings: 100, problems });
  await action(dom, "verify").click();
  await flush();
  const list = el("verify-problems");
  assert.equal(list.children.length, 50);
  await el("verify-next").click();
  await el("verify-next").click();
  assert.equal(list.children.length, 1);
  await el("dict-filter-pending").click();
  await list.children[0].click();
  assert.equal(el("dict-page").value, "6");
  assert.equal(el("dict-selected-source").textContent, "item500");
  el("verify-severity").value = "warning";
  await el("verify-severity").dispatch("change");
  assert.equal(el("verify-page").value, "1");
  el("verify-kind").value = "echo";
  await el("verify-kind").dispatch("change");
  assert.equal(list.children.length, 0);
  el("verify-severity").value = "error";
  await el("verify-severity").dispatch("change");
  assert.equal(list.children.length, 1);
});

test("review actions use saved text and remain separate from automatic findings", async () => {
  const { dom, entries, el } = await qualityDom(2);
  dom.window.yakusha.saveEntries = async (_, [update]) => {
    assert.equal(update.expectedText, entries[0].text);
    entries[0].review = update.review;
    return { ok: true };
  };
  await el("dict-mark").click();
  assert.equal(el("dict-count-marked").textContent, "1");
  assert.equal(el("dict-count-flagged").textContent, "0");
  await el("dict-filter-marked").click();
  assert.equal(el("dict-table-body").children.length, 1);
  el("dict-text").value = "draft";
  await el("dict-approve").click();
  assert.equal(entries[0].review, "marked");
  el("dict-text").value = entries[0].text;
  await el("dict-approve").click();
  assert.equal(el("dict-count-approved").textContent, "1");
  assert.equal(el("dict-table-body").children.length, 0);
});

test("shared glossary merge keeps existing terms by default and never saves to the source", async () => {
  const { dom, el } = await qualityDom(1);
  const api = dom.window.yakusha;
  api.pickOpenFile = async () => "C:/shared.csv";
  api.loadGlossary = async (_, from) => ({ exists: true, file: from || "C:/games/alpha/yakusha/glossary.json",
    entries: [{ source: "HP", target: from ? "new" : "existing" }] });
  let saved;
  api.saveGlossary = async (...args) => { saved = args; return { ok: true }; };
  await el("glossary-reload").click();
  await el("glossary-import").click();
  await el("glossary-save").click();
  assert.equal(saved[1][0].target, "existing");
  assert.equal(saved.length, 2);
  el("glossary-replace").checked = true;
  await el("glossary-import").click();
  await el("glossary-save").click();
  assert.equal(saved[1][0].target, "new");
});

test("recent project glossary copy is read-only for the source and saved to the active project", async () => {
  const { dom, el } = await qualityDom(1);
  const api = dom.window.yakusha;
  await scan(dom, { ok: true, outcome: "ok", engine: "mv", root: "C:/games/beta", gameTitle: "Beta",
    capabilities: { runtime: "plugin", launch: true } });
  assert.equal(el("glossary-recent").hidden, false);
  assert.equal(el("glossary-project").children.length, 1);
  const project = el("glossary-project").children[0].value;
  assert.equal(project, "C:/games/alpha");
  el("glossary-project").value = project;
  api.loadGlossary = async (root) => {
    assert.equal(root, project);
    return { exists: true, entries: [{ source: "HP", target: "生命" }] };
  };
  let destination;
  api.saveGlossary = async (root, entries) => {
    destination = root;
    assert.equal(entries[0].target, "生命");
    return { ok: true };
  };
  await el("glossary-copy").click();
  assert.equal(destination, undefined);
  await el("glossary-save").click();
  assert.equal(destination, "C:/games/beta");
});

test("connection test ignores repeated clicks and stale results after a model change", async () => {
  const dom = makeDom();
  const el = id => dom.elements.get(id);
  el("config-provider").value = "openai";
  el("config-model").value = "first";
  let finish;
  let calls = 0;
  dom.window.yakusha.testProvider = () => {
    calls++;
    return new Promise(resolve => { finish = resolve; });
  };
  const request = el("config-test").click();
  assert.equal(el("settings-test").disabled, true);
  await el("settings-test").click();
  assert.equal(calls, 1);
  el("config-model").value = "second";
  await el("config-model").dispatch("input");
  finish({ok:true, reply:"obsolete"});
  await request;
  assert.equal(el("config-test").disabled, false);
  assert.notEqual(el("settings-status-reply").textContent, "obsolete");
});

test("VX menu suggestions preserve existing choices until the player applies them", async () => {
  const dom = makeDom();
  const ctx = dom.context;
  vm.runInContext('glossaryState.entries = [{source:"ニューゲーム",target:"启程"}]; addVxMenuTerms(); addVxMenuTerms()', ctx);
  assert.equal(vm.runInContext("glossaryEntries().length", ctx), 3);
  assert.equal(vm.runInContext("glossaryEntries()[0].target", ctx), "启程");
  assert.equal(dom.elements.get("glossary-overwrite").checked, false);
});

test("locked glossary terms survive explicit import replacement and mining", async () => {
  const {dom,el}=await qualityDom(1);
  const api=dom.window.yakusha;
  api.pickOpenFile=async () => "C:/shared.csv";
  api.loadGlossary=async (_,from) => ({exists:true, entries:[{source:"HP",target:from ? "new" : "existing",locked:!from}]});
  let saved;
  api.saveGlossary=async (_,entries) => {saved=entries; return {ok:true};};
  await el("glossary-reload").click();
  el("glossary-replace").checked=true;
  await el("glossary-import").click();
  api.run=async () => ({ok:true,terms:[{name:"HP",suggested:"mined",status:"drift"}]});
  await el("glossary-generate").click();
  await el("glossary-save").click();
  assert.equal(saved[0].locked,true);
  assert.equal(saved[0].target,"existing");
});
