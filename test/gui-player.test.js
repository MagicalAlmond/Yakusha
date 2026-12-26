// Loads the real i18n, renderer and player scripts in a Node vm with a small
// fake DOM. This exercises player.js's actual external-save dialog handlers and
// state transitions instead of reimplementing them in the test.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import {fileURLToPath} from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const RENDERER = path.join(ROOT, "gui", "renderer");
const HTML = fs.readFileSync(path.join(RENDERER, "index.html"), "utf8");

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
    this.open = false;
    this.inert = false;
    this.scrollTop = 0;
    this.maxLength = 524288;
    this.files = [];
    this.parent = null;
    this._parentElement = null;
    this._query = null;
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
  }
  get parentElement() {
    if (!this._parentElement) this._parentElement = new FakeElement("parent");
    return this._parentElement;
  }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
  async dispatch(type, event = {}) {
    const ev = {target: this, preventDefault() { this.defaultPrevented = true; }, ...event};
    const handlers = [...(this.listeners.get(type) || [])];
    const property = this["on" + type];
    if (typeof property === "function") handlers.push(property);
    await Promise.all(handlers.map((fn) => fn(ev)));
    return ev;
  }
  click() { return this.dispatch("click"); }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return this.attributes[name]; }
  append(...nodes) {
    for (const node of nodes) {
      if (node && typeof node === "object") node.parent = this;
      this.children.push(node);
    }
  }
  appendChild(node) {
    this.append(node);
    return node;
  }
  replaceChildren(...nodes) {
    this.children = [];
    this.append(...nodes);
  }
  remove() {
    this.removed = true;
    this.hidden = true;
    if (this.parent) {
      const index = this.parent.children.indexOf(this);
      if (index >= 0) this.parent.children.splice(index, 1);
    }
  }
  querySelector(selector) {
    if (selector === "small") {
      if (!this._query) this._query = new FakeElement("small");
      return this._query;
    }
    if (!this._query) this._query = new FakeElement("query");
    return this._query;
  }
  querySelectorAll() { return []; }
  closest(selector) {
    if (!this._query) this._query = new FakeElement("closest");
    return this._query;
  }
  focus() {}
  showModal() { this.open = true; }
  close() {
    this.open = false;
    this.dispatch("close");
  }
  set innerHTML(value) {
    this._innerHTML = value;
    if (value === "") this.children = [];
  }
  get innerHTML() { return this._innerHTML || ""; }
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

function makePlayerDom() {
  const elements = new Map();
  for (const match of HTML.matchAll(/\bid="([^"]+)"/g)) {
    if (!elements.has(match[1])) elements.set(match[1], new FakeElement(match[1]));
  }
  const commandNames = [...new Set([...HTML.matchAll(/data-cmd="([^"]+)"/g)].map((match) => match[1]))];
  const actions = commandNames.map((cmd) => {
    const button = new FakeElement("");
    button.dataset.cmd = cmd;
    return button;
  });
  const storage = makeStorage();
  const externalCalls = [];
  let externalHandler = async (_root, dirs) => ({ok: true, external: dirs[0] || "", externals: [...dirs]});
  let pickHandler = async () => null;
  const document = {
    body: new FakeElement("body"),
    documentElement: {lang: ""},
    activeElement: null,
    getElementById(id) { return elements.get(id) || null; },
    querySelector(selector) {
      const match = /^button\[data-cmd="([^"]+)"\]$/.exec(selector);
      if (match) return actions.find((button) => button.dataset.cmd === match[1]) || null;
      return null;
    },
    querySelectorAll(selector) {
      if (selector === "button[data-cmd]") return actions;
      return [];
    },
    createElement(tag) { return new FakeElement(tag); },
    addEventListener() {},
  };
  const window = {
    prompt: () => null,
    localStorage: storage,
    addEventListener() {},
    yakusha: {
      run: async () => ({ok: true, outcome: "ok"}),
      hasApiKey: async () => false,
      cancel: () => {},
      onProgress: () => {},
      onWarning: () => {},
      saveApiKey: async () => ({saved: true}),
      clearApiKey: async () => ({}),
      loadDictionary: async () => ({ok: true, entries: [], translated: 0, pendingCount: 0}),
      saveEntry: async () => ({ok: true, translated: 0, pendingCount: 0}),
      saveEntries: async () => ({ok: true, translated: 0, pendingCount: 0}),
      pickOpenFile: async () => null,
      pickSaveFile: async () => null,
      testProvider: async () => ({ok: true, latencyMs: 1, reply: "OK"}),
      testRemoteOcr: async () => ({ok: true, attempts: 1, confidence: 90, segments: 1}),
      loadGlossary: async () => ({ok: true, exists: false, file: "C:/games/alpha/yakusha/glossary.json", entries: []}),
      saveGlossary: async () => ({ok: true, exists: true, file: "C:/games/alpha/yakusha/glossary.json", entries: []}),
      pickDirectory: async () => pickHandler(),
      pathForFile: () => "",
      resolveInput: async (value) => ({input: value, path: value, kind: "directory"}),
      logPath: async () => "C:/logs/yakusha/gui.log",
      openLog: async () => ({ok: true, path: "C:/logs/yakusha/gui.log"}),
      logTail: async () => ({ok: true, path: "C:/logs/yakusha/gui.log", lines: []}),
      listModels: async () => ({ok: true, models: []}),
      projectState: async () => ({ok: true, dictionary: {translated: 0, pending: 0, total: 0}, native: {installed: false, intact: true}}),
      externalSaves: async (root, dirs) => {
        externalCalls.push([root, dirs]);
        return externalHandler(root, dirs);
      },
      backupSaves: async () => ({ok: true, backup: {files: 0, folder: "C:/games/alpha/yakusha/save-backups/x"}}),
      openFolder: async () => true,
      migration: async () => ({ok: false, message: "not used"}),
      desktopShortcut: async () => ({ok: false}),
      memory: async () => ({ok: false}),
    },
  };
  const context = vm.createContext({
    window, document, console, JSON, Math, Object, Array, String, Promise, Date,
    Number, Boolean, Error, RegExp, URL, setTimeout, clearTimeout, setInterval, clearInterval,
    localStorage: storage, matchMedia: () => ({matches: false, addEventListener() {}}),
  });
  for (const file of ["i18n.js", "delivery.js", "recent.js", "renderer.js", "player.js"]) {
    vm.runInContext(fs.readFileSync(path.join(RENDERER, file), "utf8"), context, {filename: file});
  }
  const player = window.playerView;
  assert.ok(player, "playerView should be exposed");
  return {
    context, document, window, elements, storage, player, externalCalls,
    setExternalHandler(handler) { externalHandler = handler; },
    setPickHandler(handler) { pickHandler = handler; },
    setProject({root = "C:/games/alpha", engine = "mv", saves, shared} = {}) {
      const assign = (name, value) => `ui.${name} = ${value === undefined ? "undefined" : JSON.stringify(value)};`;
      vm.runInContext(
        `currentDir = ${JSON.stringify(root)}; ui.engine = ${JSON.stringify(engine)}; ui.readable = true; ` +
        assign("saves", saves) + assign("shared", shared),
        context
      );
    },
  };
}

const flush = async () => {
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
};
const plain = (value) => JSON.parse(JSON.stringify(value));

function rows(dom) {
  return dom.elements.get("external-saves-list").children;
}

function rowButtons(row) {
  return row.children[1].children;
}

function rowPaths(dom) {
  return rows(dom).map((row) => row.children[0].textContent);
}

async function openManager(dom) {
  await dom.player.render();
  await dom.elements.get("manage-external-saves").click();
  assert.equal(dom.elements.get("external-saves-dialog").open, true);
  return rows(dom);
}

async function initialize() {
  const dom = makePlayerDom();
  await dom.player.ready;
  await flush();
  return dom;
}

test("player external manager: move up and move down send ordered arrays and update rows", async () => {
  const dom = await initialize();
  dom.setProject({saves: {dir: "C:/games/alpha/save", files: 3, slots: 3, externals: ["A", "B", "C"]}});
  await openManager(dom);
  assert.deepEqual(rowPaths(dom), ["A", "B", "C"]);
  dom.setExternalHandler(async (_root, dirs) => ({ok: true, external: dirs[0] || "", externals: [...dirs]}));

  await rowButtons(rows(dom)[1])[0].click();
  await flush();
  assert.deepEqual(plain(dom.externalCalls.at(-1)), ["C:/games/alpha", ["B", "A", "C"]]);
  assert.deepEqual(rowPaths(dom), ["B", "A", "C"]);

  // B is now first; its second button moves it down.
  await rowButtons(rows(dom)[0])[1].click();
  await flush();
  assert.deepEqual(plain(dom.externalCalls.at(-1)), ["C:/games/alpha", ["A", "B", "C"]]);
  assert.deepEqual(rowPaths(dom), ["A", "B", "C"]);
  assert.equal(rows(dom)[0].children[0].textContent, "A");
});

test("player external manager: removing one row keeps backend normalized results", async () => {
  const dom = await initialize();
  dom.setProject({saves: {dir: "C:/games/alpha/save", files: 3, slots: 3, externals: ["A", "B", "C"]}});
  await openManager(dom);
  dom.setExternalHandler(async (_root, dirs) => ({
    ok: true,
    external: "A",
    externals: ["A", "/normalized/C", ...dirs.slice(2)],
  }));
  await rowButtons(rows(dom)[1])[2].click();
  await flush();
  assert.deepEqual(plain(dom.externalCalls.at(-1)), ["C:/games/alpha", ["A", "C"]]);
  assert.deepEqual(rowPaths(dom), ["A", "/normalized/C"]);
  assert.match(dom.elements.get("external-saves-status").textContent, /Removed external save folder: B/);
});

test("player external manager: adding a folder appends it and locks controls while IPC is pending", async () => {
  const dom = await initialize();
  dom.setProject({saves: {dir: "C:/games/alpha/save", files: 1, slots: 1, externals: ["A"]}});
  await openManager(dom);
  let resolveAdd;
  const addGate = new Promise((resolve) => { resolveAdd = resolve; });
  let addArgs;
  dom.setPickHandler(async () => "D");
  dom.setExternalHandler(async (root, dirs) => {
    addArgs = [root, dirs];
    await addGate;
    return {ok: true, external: "A", externals: [...dirs]};
  });
  const pending = dom.elements.get("external-saves-add").click();
  await flush();
  assert.equal(dom.elements.get("external-saves-add").disabled, true);
  assert.equal(dom.elements.get("external-saves-done").disabled, true);
  for (const button of rowButtons(rows(dom)[0])) assert.equal(button.disabled, true);
  await dom.elements.get("external-saves-done").click();
  assert.equal(dom.elements.get("external-saves-dialog").open, true);
  let prevented = false;
  await dom.elements.get("external-saves-dialog").dispatch("cancel", {preventDefault() { prevented = true; }});
  assert.equal(prevented, true);
  resolveAdd();
  await pending;
  await flush();
  assert.deepEqual(plain(addArgs), ["C:/games/alpha", ["A", "D"]]);
  assert.deepEqual(rowPaths(dom), ["A", "D"]);
  assert.equal(dom.elements.get("external-saves-add").disabled, false);
  assert.equal(dom.elements.get("external-saves-done").disabled, false);
  assert.equal(rowButtons(rows(dom)[0])[0].disabled, true);
  assert.equal(rowButtons(rows(dom)[0])[1].disabled, false);
  assert.equal(rowButtons(rows(dom)[0])[2].disabled, false);
});

test("player external manager: pending pickDirectory locks controls and blocks cancel", async () => {
  const dom = await initialize();
  dom.setProject({saves: {dir: "C:/games/alpha/save", files: 2, slots: 2, externals: ["A", "B"]}});
  await openManager(dom);
  const toastCount = dom.elements.get("toasts").children.length;
  let resolvePick;
  dom.setPickHandler(() => new Promise((resolve) => { resolvePick = resolve; }));
  const pending = dom.elements.get("external-saves-add").click();
  await flush();
  assert.equal(dom.elements.get("external-saves-add").disabled, true);
  assert.equal(dom.elements.get("external-saves-done").disabled, true);
  for (const row of rows(dom)) {
    for (const button of rowButtons(row)) assert.equal(button.disabled, true);
  }
  let prevented = false;
  await dom.elements.get("external-saves-dialog").dispatch("cancel", {preventDefault() { prevented = true; }});
  assert.equal(prevented, true);
  resolvePick(null);
  await pending;
  await flush();
  assert.equal(dom.elements.get("external-saves-add").disabled, false);
  assert.equal(dom.elements.get("external-saves-done").disabled, false);
  assert.equal(rowButtons(rows(dom)[0])[1].disabled, false);
  assert.equal(rowButtons(rows(dom)[0])[2].disabled, false);
  assert.equal(rowButtons(rows(dom)[1])[0].disabled, false);
  assert.deepEqual(rowPaths(dom), ["A", "B"]);
  assert.equal(dom.elements.get("external-saves-status").textContent, "");
  assert.equal(dom.elements.get("toasts").children.length, toastCount);
});

test("player external manager: pickDirectory rejection is handled, shows error, keeps rows and unlocks controls", async () => {
  const dom = await initialize();
  dom.setProject({saves: {dir: "C:/games/alpha/save", files: 2, slots: 2, externals: ["A", "B"]}});
  await openManager(dom);
  const callsBefore = dom.externalCalls.length;
  const toastsBefore = dom.elements.get("toasts").children.length;
  const unhandled = [];
  const onUnhandled = (reason) => { unhandled.push(reason); };
  process.on("unhandledRejection", onUnhandled);
  let pending;
  try {
    dom.setPickHandler(async () => { throw new Error("picker unavailable"); });
    // Like a browser event handler, ignore the click promise to expose any leak.
    pending = dom.elements.get("external-saves-add").click();
    await flush();
    await flush();
    assert.deepEqual(unhandled, [], "pickDirectory rejection should be handled");
    await pending;
  } finally {
    process.off("unhandledRejection", onUnhandled);
    if (pending) await pending.catch(() => {});
  }
  await flush();
  assert.deepEqual(rowPaths(dom), ["A", "B"]);
  assert.equal(dom.externalCalls.length, callsBefore);
  assert.equal(dom.elements.get("external-saves-status").textContent, "picker unavailable");
  assert.equal(dom.elements.get("toasts").children.length, toastsBefore + 1);
  const toast = dom.elements.get("toasts").children.at(-1);
  assert.equal(toast.dataset.kind, "error");
  assert.match(toast.textContent, /picker unavailable/);
  assert.equal(dom.elements.get("external-saves-add").disabled, false);
  assert.equal(dom.elements.get("external-saves-done").disabled, false);
  assert.equal(rowButtons(rows(dom)[0])[0].disabled, true);
  assert.equal(rowButtons(rows(dom)[0])[1].disabled, false);
  assert.equal(rowButtons(rows(dom)[0])[2].disabled, false);

  // The same controls remain usable after recovering from the rejection.
  dom.setPickHandler(async () => "C");
  await dom.elements.get("external-saves-add").click();
  await flush();
  assert.deepEqual(rowPaths(dom), ["A", "B", "C"]);
  assert.deepEqual(plain(dom.externalCalls.at(-1)), ["C:/games/alpha", ["A", "B", "C"]]);
  assert.equal(dom.elements.get("external-saves-status").textContent, "External save folder added: C");
  assert.equal(dom.elements.get("external-saves-add").disabled, false);
  assert.equal(dom.elements.get("external-saves-done").disabled, false);
});

test("player external manager: pickDirectory rejection without a message uses the localized fallback", async () => {
  const dom = await initialize();
  dom.setProject({saves: {dir: "C:/games/alpha/save", files: 1, slots: 1, externals: ["A"]}});
  await openManager(dom);
  dom.setPickHandler(async () => { throw ""; });
  await dom.elements.get("external-saves-add").click();
  await flush();
  assert.deepEqual(rowPaths(dom), ["A"]);
  assert.equal(dom.elements.get("external-saves-status").textContent,
    "Could not choose an external save folder. Check permissions and try again.");
  assert.match(dom.elements.get("toasts").children.at(-1).textContent, /Could not choose an external save folder/);
  assert.equal(dom.elements.get("external-saves-add").disabled, false);
  assert.equal(dom.elements.get("external-saves-done").disabled, false);
});

test("player external manager: IPC failures and throw keep rows and unlock controls", async () => {
  const dom = await initialize();
  dom.setProject({saves: {dir: "C:/games/alpha/save", files: 2, slots: 2, externals: ["A", "B"]}});
  await openManager(dom);
  dom.setExternalHandler(async () => ({ok: false, message: "duplicate folder"}));
  await rowButtons(rows(dom)[0])[1].click();
  await flush();
  assert.deepEqual(rowPaths(dom), ["A", "B"]);
  assert.equal(dom.elements.get("external-saves-status").textContent, "duplicate folder");
  assert.match(dom.elements.get("toasts").children.at(-1).textContent, /duplicate folder/);
  assert.equal(dom.elements.get("external-saves-done").disabled, false);

  dom.setExternalHandler(async () => { throw new Error("disk busy"); });
  await rowButtons(rows(dom)[1])[2].click();
  await flush();
  assert.deepEqual(rowPaths(dom), ["A", "B"]);
  assert.equal(dom.elements.get("external-saves-status").textContent, "disk busy");
  assert.match(dom.elements.get("toasts").children.at(-1).textContent, /disk busy/);
  assert.equal(dom.elements.get("external-saves-done").disabled, false);
  assert.deepEqual(plain(dom.externalCalls.map(([, dirs]) => dirs)), [["B", "A"], ["A"]]);
});

test("player external manager: closing refreshes state, clears manager and reopening reads latest list", async () => {
  const dom = await initialize();
  dom.setProject({saves: {dir: "C:/games/alpha/save", files: 2, slots: 2, externals: ["A", "B"]}, engine: "mv"});
  await openManager(dom);
  const refreshCalls = [];
  const original = dom.context.refreshProjectState;
  dom.context.refreshProjectState = async (root, engine) => {
    refreshCalls.push([root, engine]);
    return original(root, engine);
  };
  dom.window.yakusha.projectState = async () => ({
    ok: true,
    dictionary: {translated: 0, pending: 0, total: 0, exists: false},
    native: {installed: false, intact: true},
    saves: {dir: "C:/games/alpha/save", files: 3, slots: 3, externals: ["A", "B", "C"]},
  });
  await dom.elements.get("external-saves-done").click();
  await flush();
  assert.equal(dom.elements.get("external-saves-dialog").open, false);
  assert.deepEqual(refreshCalls, [["C:/games/alpha", "mv"]]);
  assert.deepEqual(rowPaths(dom), ["A", "B"]);
  assert.match(dom.elements.get("save-path").textContent, /A/);
  assert.match(dom.elements.get("save-path").textContent, /C/);
  await openManager(dom);
  assert.deepEqual(rowPaths(dom), ["A", "B", "C"]);
});

test("player external manager: currentExternals supports saves.externals, legacy saves.external and shared.externals", async () => {
  const dom = await initialize();
  // Modern external-engine shape.
  dom.setProject({saves: {dir: "C:/games/alpha/game/saves", files: 2, slots: 2, externals: ["S1", "S2"]}});
  await openManager(dom);
  assert.deepEqual(rowPaths(dom), ["S1", "S2"]);
  await dom.elements.get("external-saves-done").click();
  await flush();

  // Legacy single string from older save-paths schema.
  dom.setProject({saves: {dir: "C:/games/alpha/game/saves", files: 1, slots: 1, external: "Legacy"}});
  await openManager(dom);
  assert.deepEqual(rowPaths(dom), ["Legacy"]);
  await dom.elements.get("external-saves-done").click();
  await flush();

  // MV/MZ shared state with externals, and no ui.saves.
  dom.setProject({engine: "mz", shared: {launcher: "www/启动中文版.exe", target: "Game.exe", slots: 2, externals: ["Shared1", "Shared2"]}});
  await openManager(dom);
  assert.deepEqual(rowPaths(dom), ["Shared1", "Shared2"]);
});
