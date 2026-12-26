// Loads the real i18n, delivery, renderer and player scripts in a Node vm with
// a small fake DOM. This exercises the default player page itself: save
// management entries must be absent, the page exposes only read-only shared-save
// status, and ordinary translation/delivery actions never invoke the frozen
// save-management IPC channels.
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
  close(returnValue) {
    if (returnValue !== undefined) this.returnValue = returnValue;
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
  const calls = [];
  const record = (name, fn) => async (...args) => {
    calls.push({name, args});
    return fn(...args);
  };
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
      run: record("run", async () => ({ok: true, outcome: "ok"})),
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
      pickDirectory: record("pickDirectory", async () => null),
      testProvider: async () => ({ok: true, latencyMs: 1, reply: "OK"}),
      testRemoteOcr: async () => ({ok: true, attempts: 1, confidence: 90, segments: 1}),
      loadGlossary: async () => ({ok: true, exists: false, file: "C:/games/alpha/yakusha/glossary.json", entries: []}),
      saveGlossary: async () => ({ok: true, exists: true, file: "C:/games/alpha/yakusha/glossary.json", entries: []}),
      pathForFile: () => "",
      resolveInput: async (value) => ({input: value, path: value, kind: "directory"}),
      logPath: async () => "C:/logs/yakusha/gui.log",
      openLog: async () => ({ok: true, path: "C:/logs/yakusha/gui.log"}),
      logTail: async () => ({ok: true, path: "C:/logs/yakusha/gui.log", lines: []}),
      listModels: async () => ({ok: true, models: []}),
      projectState: async () => ({ok: true, dictionary: {translated: 0, pending: 0, total: 0}, native: {installed: false, intact: true}}),
      externalSaves: record("externalSaves", async () => ({ok: true, externals: []})),
      backupSaves: record("backupSaves", async () => ({ok: true, backup: {files: 0, folder: "C:/games/alpha/yakusha/save-backups/x"}})),
      openFolder: record("openFolder", async () => true),
      migration: record("migration", async () => ({ok: false, message: "not used"})),
      desktopShortcut: record("desktopShortcut", async () => ({ok: true, file: "C:/Desktop/Game - 中文版.lnk"})),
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
    context, document, window, elements, storage, player, calls,
    setProject({root = "C:/games/alpha", engine = "mv", saves, shared} = {}) {
      const assign = (name, value) => `ui.${name} = ${value === undefined ? "undefined" : JSON.stringify(value)};`;
      vm.runInContext(
        `currentDir = ${JSON.stringify(root)}; ui.engine = ${JSON.stringify(engine)}; ui.readable = true; ` +
        assign("saves", saves) + assign("shared", shared),
        context
      );
    },
    setUi(fields) {
      for (const [name, value] of Object.entries(fields)) {
        vm.runInContext(`ui.${name} = ${value === undefined ? "undefined" : JSON.stringify(value)};`, context);
      }
    },
    saveCalls() {
      return calls.filter(({name}) => ["externalSaves", "migration", "backupSaves", "openFolder", "pickDirectory"].includes(name));
    },
  };
}

const flush = async () => {
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
};

async function initialize() {
  const dom = makePlayerDom();
  await dom.player.ready;
  await flush();
  return dom;
}

const REMOVED_IDS = [
  "create-copy", "migrate-saves", "open-saves", "backup-saves", "open-backups",
  "external-saves", "manage-external-saves", "clear-external-saves",
  "migration", "external-saves-dialog",
];

test("default player page has no save-management entries and only read-only shared-save status", () => {
  for (const id of REMOVED_IDS) {
    assert.doesNotMatch(HTML, new RegExp('\\bid="' + id + '"'), "default page still exposes #" + id);
  }
  assert.match(HTML, /id="save-controls"/);
  assert.match(HTML, /id="save-fact"[^>]*data-i18n="player\.saveFact"/);
  assert.match(HTML, /id="save-path"/);
  const controls = HTML.slice(HTML.indexOf('id="save-controls"'), HTML.indexOf('id="game-list"'));
  assert.doesNotMatch(controls, /<button\b/, "save controls must not contain management buttons");
  const i18nContext = {navigator: {language: "en"}};
  vm.runInNewContext(fs.readFileSync(path.join(RENDERER, "i18n.js"), "utf8"), i18nContext);
  const i18n = i18nContext.YAKUSHA_I18N;
  assert.match(i18n.STRINGS.en["player.saveFact"], /save files/i);
  assert.match(i18n.STRINGS.zh["player.saveFact"], /共用游戏自身存档/);
});

test("legacy external-save state is rendered as read-only local status without invoking save IPC", async () => {
  const dom = await initialize();
  dom.setProject({
    saves: {
      dir: "C:/games/alpha/save",
      files: 2,
      slots: 2,
      backups: "C:/games/alpha/yakusha/save-backups",
      externals: ["D:/legacy-external-save"],
    },
  });
  await dom.player.render();
  assert.equal(dom.elements.get("save-controls").hidden, false);
  assert.match(dom.elements.get("save-path").textContent, /C:\/games\/alpha\/save/);
  assert.match(dom.elements.get("save-path").textContent, /Saves · 2 slots/);
  assert.doesNotMatch(dom.elements.get("save-path").textContent, /legacy-external-save/);
  for (const id of REMOVED_IDS) assert.equal(dom.document.getElementById(id), null);
  assert.deepEqual(dom.saveCalls(), []);
});

test("normal launch, shortcut and install-confirm actions never call frozen save-management IPC", async () => {
  const dom = await initialize();
  dom.setProject({
    root: "C:/games/alpha",
    engine: "mv",
    saves: {dir: "C:/games/alpha/save", files: 2, slots: 2, backups: "C:/games/alpha/yakusha/save-backups"},
    shared: {launcher: "C:/games/alpha/启动中文版.exe", target: "Game.exe", slots: 2},
  });
  dom.setUi({
    launchers: ["Game.exe"],
    installed: true,
    extracted: true,
    pending: 0,
    total: 10,
    translatedCount: 10,
    verified: true,
    repair: false,
    capabilities: {launch: true, runtime: "plugin"},
  });
  await dom.player.render();
  assert.equal(dom.elements.get("play-original").hidden, false);
  assert.equal(dom.elements.get("desktop-shortcut").hidden, false);
  assert.equal(dom.elements.get("export-patch").hidden, false);

  await dom.elements.get("desktop-shortcut").click();
  await flush();
  assert.ok(dom.calls.some(({name}) => name === "desktopShortcut"));

  await dom.elements.get("play-original").click();
  await flush();
  const launch = dom.calls.find(({name, args}) => name === "run" && args[0] === "launch");
  assert.ok(launch, "launching the original entry must use the normal launch command");

  // Installing an update (dual-entry install) asks for confirmation, then runs
  // only the translation install command.
  dom.setUi({verified: true, pending: 0});
  const installing = dom.elements.get("play-dual").click();
  await flush();
  assert.equal(dom.elements.get("player-confirm").open, true);
  dom.elements.get("player-confirm").close("yes");
  await installing;
  await flush();
  assert.ok(dom.calls.some(({name, args}) => name === "run" && args[0] === "install"));
  assert.ok(dom.calls.some(({name, args}) => name === "run" && args[0] === "launch"));
  assert.deepEqual(dom.saveCalls(), []);
});
