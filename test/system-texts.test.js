import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { extractProject } from "../src/core/extract.js";
import { loadDictionary, saveDictionary } from "../src/core/dict.js";
import { installPlugin, renderPlugin } from "../src/core/install.js";
import { openProject } from "../src/core/mzproject.js";
import { extractIntoDictionary } from "../src/engines/rm/base.js";
import { translateDictionary } from "../src/pipeline/translate.js";
import { verifyDictionary } from "../src/pipeline/verify.js";

const keys = ["gameSpeed", "Autotextwait", "dash", "touchUI", "Heffect", "EvSkip",
  "bgm", "bgs", "me", "se", "gamepad", "keyconfig"].map(name => "OptioonsHelp_" + name);
const file = "SystemTexts.json";
const source = Object.fromEntries(keys.map((key, i) => [key, "設定の説明" + i + "\\V[1]"]));
const glossary = Object.fromEntries(Object.values(source).map((text, i) => [text, "选项说明" + i + "\\V[1]"]));

function project(t, data) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-help-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.cpSync(fileURLToPath(new URL("./fixtures/mini-mz", import.meta.url)), root, { recursive: true });
  fs.writeFileSync(path.join(root, "data", file), "\uFEFF" + JSON.stringify(data));
  fs.writeFileSync(path.join(root, "data", "Other.json"), JSON.stringify(source));
  return openProject(root);
}

function runtime(plugin) {
  const context = { window: {}, DataManager: { onXhrLoad() {} } };
  vm.runInNewContext(plugin, context);
  return (data, name = file) => {
    context.window.$dataSystemTexts = data;
    context.DataManager.onXhrLoad({}, "$dataSystemTexts", name);
    return data;
  };
}

test("SystemTexts help survives extraction, translation, verification and installed MZ loading", async t => {
  // Identical source strings in unapproved fields must not be substituted at runtime.
  const extra = { switchId: source[keys[0]], OptioonsHelp_unknown: source[keys[1]],
    OptionsHelp_dash: "内部設定", nested: source, script: "実行命令" };
  const input = { ...source, ...extra };
  const game = project(t, input);
  const { file: dictionary } = extractIntoDictionary(game);
  const dict = loadDictionary(dictionary);
  for (const key of keys) {
    const entry = dict.entries[source[key]];
    assert.deepEqual(entry?.contexts, [file + ":" + key]);
    assert.deepEqual(entry.locator, [file + "#/" + key]);
  }
  assert.equal(dict.entries["内部設定"], undefined);
  assert.equal(dict.entries["実行命令"], undefined);
  const result = await translateDictionary(dict, { provider: { complete: assert.fail }, glossaryOnly: true, glossary });
  assert.equal(result.translated, 12);
  assert.equal(verifyDictionary(dict).errors, 0);
  saveDictionary(dictionary, dict);
  const embed = Object.fromEntries(Object.keys(glossary).map(s => [s, dict.entries[s].text]));
  const { pluginPath } = installPlugin(game, { embed });
  const load = runtime(fs.readFileSync(pluginPath, "utf8"));
  const translated = Object.fromEntries(keys.map(k => [k, glossary[source[k]]]));
  assert.deepEqual(load(structuredClone(input)), { ...translated, ...extra });
  assert.deepEqual(load(structuredClone(input), "Other.json"), input);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(game.root, "data", file), "utf8").trimStart()), input);
});

test("SystemTexts skips null and primitive roots through both the runtime API and MZ hook", () => {
  const warnings = [];
  const context = { window: {}, DataManager: { onXhrLoad() {} }, console: { warn: message => warnings.push(message) } };
  vm.runInNewContext(renderPlugin({ embed: glossary }), context);
  const api = context.window.__YAKUSHA;
  const before = api.stats();
  assert.equal(before.hookInstalled, true);
  for (const root of [null, undefined, false, true, 0, 42, "", source[keys[0]]]) {
    assert.doesNotThrow(() => api.translateDocument(file, root));
    context.window.$dataSystemTexts = root;
    assert.doesNotThrow(() => context.DataManager.onXhrLoad({}, "$dataSystemTexts", file));
    assert.equal(context.window.$dataSystemTexts, root);
  }
  assert.deepEqual(warnings, []);
  assert.deepEqual(api.stats(), before);
});

test("SystemTexts ignores non-string help, nested values and array documents", t => {
  const text = source[keys[0]];
  const data = { [keys[0]]: [text], [keys[1]]: { name: text }, [keys[2]]: null,
    [keys[3]]: 42, [keys[4]]: false, [keys[5]]: "", [keys[6]]: text, [keys[7]]: text };
  const game = project(t, data);
  const result = extractProject(game.root);
  assert.equal(result.perFile[file], 2);
  assert.deepEqual([...result.entries.get(text).locators].sort(), [file + "#/" + keys[6], file + "#/" + keys[7]]);
  fs.writeFileSync(path.join(game.root, "data", file), JSON.stringify([source]));
  assert.equal(extractProject(game.root).entries.has(text), false);
  const load = runtime(renderPlugin({ embed: glossary }));
  assert.deepEqual(load([structuredClone(source)]), [source]);
  const obj = structuredClone(data);
  Object.defineProperty(obj, keys[6], { writable: false });
  Object.defineProperty(obj, keys[5], { get: assert.fail, enumerable: false });
  load(obj);
  assert.equal(obj[keys[6]], text);
  assert.equal(obj[keys[7]], glossary[text]);
  assert.deepEqual(obj[keys[0]], [text]);
  assert.deepEqual(obj[keys[1]], { name: text });
});

test("SystemTexts uses the usual escape checks for glossary, imported and runtime translations", async t => {
  const game = project(t, source);
  const dict = loadDictionary(extractIntoDictionary(game).file);
  const text = source[keys[0]];
  const bad = { [text]: "遗漏变量" };
  const result = await translateDictionary(dict, { provider: { complete: assert.fail }, glossaryOnly: true, glossary: bad });
  assert.equal(result.translated, 0);
  dict.entries[text].text = bad[text];
  assert.equal(verifyDictionary(dict).errors, 1);
  const load = runtime(renderPlugin({ embed: bad }));
  assert.equal(load({ [keys[0]]: text })[keys[0]], text);
});
