/**
 * Kirikiri patch delivery (src/engines/krkr/patch.js).
 *
 * The fixtures are generated archives with real XP3 headers, so the patch
 * writer is exercised against the same container shape a retail game uses.
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { installPatch, manifestPath, patchStatus, uninstallPatch } from "../src/engines/krkr/patch.js";
import { extractKrkrProject } from "../src/engines/krkr/extract.js";
import { saveImageOverride, loadImageOverrides, buildImageOverrides, imageOverridesPath } from "../src/engines/krkr/assets.js";
import { emptyDictionary, mergeExtracted, saveDictionary } from "../src/core/dict.js";
import { krkrProfile } from "../src/engines/krkr/profile.js";
import { translateDictionary, validateTranslation } from "../src/pipeline/translate.js";
import { runCommand } from "../src/cli/runner.js";
import { buildXp3 } from "../src/engines/krkr/xp3writer.js";
import { decodeKs } from "../src/engines/krkr/ks.js";
import { openXp3 } from "../src/engines/krkr/xp3.js";

const created = [];
function tempDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-krkr-patch-"));
  created.push(dir);
  return dir;
}
test.after(() => {
  for (const dir of created) fs.rmSync(dir, { recursive: true, force: true });
});

function writeProject(parent, archives) {
  const root = path.join(parent, "game");
  const dataDir = path.join(root, "data");
  fs.mkdirSync(dataDir, { recursive: true });
  for (const archive of archives) {
    fs.writeFileSync(path.join(dataDir, archive.name), buildXp3(archive.files));
  }
  return { root, dataDir, archives: archives.map((archive) => path.join(dataDir, archive.name)) };
}

function source(text) {
  return Buffer.from(text, "utf8");
}

test("installPatch writes a patch archive that overrides one .ks file", () => {
  const { root, dataDir, archives } = writeProject(tempDir(), [
    {
      name: "data.xp3",
      files: [{ name: "scenario/s1.ks", data: source("[name_set name='Aoi']\nこんにちは\n[p]\n"), mode: 1 }],
    },
  ]);
  const project = { root, dataDir, archives };
  const dict = {
    entries: {
      "こんにちは": { text: "你好", contexts: ["scenario/s1.ks:2"], locator: ["data.xp3:scenario/s1.ks:2"] },
    },
  };
  const result = installPatch(project, dict);
  assert.equal(result.archive, "patch.xp3");
  assert.equal(result.entries, 1);
  assert.equal(result.files, 1);
  assert.ok(fs.existsSync(path.join(dataDir, "patch.xp3")));
  const archive = openXp3(result.path);
  const entry = archive.entry("scenario/s1.ks");
  assert.ok(entry, "the patch keeps the original relative path");
  const decoded = decodeKs(entry.read());
  assert.equal(decoded.undecodable, false);
  const lines = decoded.text.split(/\r?\n/);
  assert.equal(lines[0], "[name_set name='Aoi']");
  assert.equal(lines[1], "你好");
  assert.match(fs.readFileSync(manifestPath(project), "utf8"), /"archive": "patch\.xp3"/);
});

test("installPatch never overwrites a patch the game already ships", () => {
  const parent = tempDir();
  const { root, dataDir, archives } = writeProject(parent, [
    { name: "data.xp3", files: [{ name: "s.ks", data: source("こんにちは\n"), mode: 1 }] },
    { name: "patch.xp3", files: [{ name: "s.ks", data: source("既存のパッチ\n"), mode: 1 }] },
  ]);
  const project = { root, dataDir, archives };
  const before = fs.readFileSync(path.join(dataDir, "patch.xp3"));
  const result = installPatch(project, {
    entries: {
      "こんにちは": { text: "你好", contexts: ["s.ks:1"], locator: ["data.xp3:s.ks:1"] },
      "既存のパッチ": { text: "现有补丁", contexts: ["s.ks:1"], locator: ["patch.xp3:s.ks:1"] },
    },
  });
  assert.equal(result.archive, "patch2.xp3");
  assert.deepEqual(fs.readFileSync(path.join(dataDir, "patch.xp3")), before);
  assert.ok(fs.existsSync(path.join(dataDir, "patch2.xp3")));
});

test("installPatch keeps inline tags and clears later visible runs", () => {
  const { root, dataDir, archives } = writeProject(tempDir(), [
    { name: "data.xp3", files: [{ name: "s.ks", data: source("[b]こんにちは[/b] 世界\n"), mode: 1 }] },
  ]);
  const project = { root, dataDir, archives };
  const result = installPatch(project, {
    entries: { "こんにちは 世界": { text: "你好", contexts: ["s.ks:1"], locator: ["data.xp3:s.ks:1"] } },
  });
  assert.equal(result.entries, 1);
  const entry = openXp3(result.path).entry("s.ks");
  const decoded = decodeKs(entry.read());
  assert.equal(decoded.text.split(/\r?\n/)[0], "[b]你好[/b] ");
});

test("installPatch translates escaped KAG labels while preserving surrounding tags", () => {
  const script = '[name_set left="&tf.X[0]" name="葵"][[戻る][p]\n選択：[[確認][l]\n';
  const project = writeProject(tempDir(), [
    { name: "data.xp3", files: [{ name: "s.ks", data: source(script), mode: 1 }] },
  ]);
  const { entries } = extractKrkrProject(project.root);
  assert.deepEqual([...entries.keys()], ["[[戻る]", "選択：[[確認]"]);
  const result = installPatch(project, { entries: {
    "[[戻る]": { text: "[[返回]", locator: [...entries.get("[[戻る]").locators] },
    "選択：[[確認]": { text: "选择：[[确认]", engine: "krkr" },
  } });
  assert.equal(result.entries, 2);
  const patched = decodeKs(openXp3(result.path).entry("s.ks").read());
  assert.equal(patched.text, '[name_set left="&tf.X[0]" name="葵"][[返回][p]\n选择：[[确认][l]\n');
});

test("installPatch preserves backtick-escaped KAG quotes and brackets through glossary translation", async () => {
  const leading = '[emb exp="`"[]x`""]';
  const trailing = "[emb exp='`'[`]y`'']";
  const script = leading + "[[戻る][p]\n次へ" + trailing + "[l]\n";
  const project = writeProject(tempDir(), [
    { name: "data.xp3", files: [{ name: "scenario/s.ks", data: source(script), mode: 1 }] },
  ]);
  const original = fs.readFileSync(project.archives[0]);
  const { entries } = extractKrkrProject(project.root);
  assert.deepEqual([...entries.keys()], ["[[戻る]", "次へ"]);
  const dict = emptyDictionary();
  mergeExtracted(dict.entries, entries.values(), "krkr");
  assert.deepEqual(dict.entries["[[戻る]"].locator, ["data.xp3:scenario/s.ks:1"]);
  assert.deepEqual(dict.entries["次へ"].locator, ["data.xp3:scenario/s.ks:2"]);

  const translated = await translateDictionary(dict, {
    provider: { complete: () => assert.fail("unexpected model request") },
    profile: krkrProfile,
    glossaryOnly: true,
    glossary: { "[[戻る]": "[[返回]", "次へ": "下一步" },
  });
  assert.equal(translated.translated, 2);
  const result = installPatch(project, dict);
  assert.equal(result.entries, 2);
  const patched = decodeKs(openXp3(result.path).entry("scenario/s.ks").read());
  assert.equal(patched.text, leading + "[[返回][p]\n下一步" + trailing + "[l]\n");
  assert.equal(validateTranslation(script, patched.text, { profile: krkrProfile }).ok, true);
  assert.equal(validateTranslation(script, patched.text.replace("]x", "]z"), { profile: krkrProfile }).ok, false);
  assert.deepEqual(fs.readFileSync(project.archives[0]), original);
});

test("installPatch renders wrapped KAG text with native breaks and keeps escaped brackets", async () => {
  const font = "[font color=0xffffff hint=test`]ok]";
  const script = `${font}[[戻る]次の頁[resetfont][r]\r\n` + '[emb exp="`"[]x`""]次へ[p]\r\n';
  const project = writeProject(tempDir(), [
    { name: "data.xp3", files: [{ name: "s.ks", data: source(script) }] },
  ]);
  const { entries } = extractKrkrProject(project.root);
  const dict = emptyDictionary();
  mergeExtracted(dict.entries, entries.values(), "krkr");
  await translateDictionary(dict, {
    provider: { complete: () => assert.fail("unexpected model request") },
    profile: krkrProfile,
    glossaryOnly: true,
    glossary: { "[[戻る]次の頁": "[[返回]下一页" },
    maxColumns: 6,
  });
  const result = installPatch(project, dict);
  const patched = decodeKs(openXp3(result.path).entry("s.ks").read());
  assert.equal(patched.text, script.replace("[[戻る]次の頁", "[[返回][r]下一页"));
  const stored = dict.entries["[[戻る]次の頁"].text;
  assert.equal(stored, "[[返回]\n下一页");
  const options = { profile: krkrProfile, requireLines: false };
  assert.equal(validateTranslation("[[戻る]次の頁", stored, options).ok, true);
  assert.equal(validateTranslation("[[戻る]次の頁", "[[返回][r]下一页", options).ok, false);
  assert.equal(installPatch(project, dict).changed, false);
});

test("installPatch converts each target line ending and preserves literal KAG text", () => {
  const project = writeProject(tempDir(), [
    { name: "data.xp3", files: [{ name: "s.ks", data: source("案内[p]\n@wait time=10\n") }] },
  ]);
  const result = installPatch(project, { entries: {
    "案内": { engine: "krkr", text: "[[r]\r\n甲\r乙\n\n丙\\n" },
  } });
  const patched = decodeKs(openXp3(result.path).entry("s.ks").read());
  assert.equal(patched.text, "[[r][r]甲[r]乙[r][r]丙\\n[p]\n@wait time=10\n");
});

test("installPatch preserves an escaped bracket in an unquoted KAG link target", () => {
  const tag = "[link target=*a`]b]";
  const script = tag + "戻る[endlink]\n";
  const project = writeProject(tempDir(), [
    { name: "data.xp3", files: [{ name: "scenario/s.ks", data: source(script), mode: 1 }] },
  ]);
  const { entries } = extractKrkrProject(project.root);
  assert.deepEqual([...entries.keys()], ["戻る"]);
  const result = installPatch(project, { entries: {
    "戻る": { text: "返回", locator: [...entries.get("戻る").locators] },
  } });
  const patched = decodeKs(openXp3(result.path).entry("scenario/s.ks").read());
  assert.equal(patched.text, tag + "返回[endlink]\n");
  assert.equal(validateTranslation(script, patched.text, { profile: krkrProfile }).ok, true);
  assert.equal(validateTranslation(script, patched.text.replace("]b", "]z"), { profile: krkrProfile }).ok, false);
});

test("uninstallPatch removes only Yakusha's archive and manifest", () => {
  const parent = tempDir();
  const { root, dataDir, archives } = writeProject(parent, [
    { name: "data.xp3", files: [{ name: "s.ks", data: source("こんにちは\n"), mode: 1 }] },
  ]);
  const project = { root, dataDir, archives };
  const result = installPatch(project, {
    entries: { "こんにちは": { text: "你好", contexts: ["s.ks:1"], locator: ["data.xp3:s.ks:1"] } },
  });
  const first = uninstallPatch(project, {});
  assert.equal(first.removed, true);
  assert.equal(fs.existsSync(result.path), false);
  assert.equal(fs.existsSync(manifestPath(project)), false);
  const second = uninstallPatch(project, {});
  assert.equal(second.removed, false);
});


test("installPatch --dry-run reports the plan and writes nothing", () => {
  const { root, dataDir, archives } = writeProject(tempDir(), [
    { name: "data.xp3", files: [{ name: "s.ks", data: source("こんにちは\n"), mode: 1 }] },
  ]);
  const project = { root, dataDir, archives };
  const result = installPatch(project, {
    entries: { "こんにちは": { text: "你好", contexts: ["s.ks:1"], locator: ["data.xp3:s.ks:1"] } },
  }, { dryRun: true });
  assert.equal(result.dryRun, true);
  assert.equal(result.entries, 1);
  assert.equal(result.files, 1);
  assert.equal(fs.existsSync(path.join(dataDir, "patch.xp3")), false);
  assert.equal(fs.existsSync(manifestPath(project)), false);
});

test("patchStatus reports a manifest whose archive was deleted as damaged", () => {
  const { root, dataDir, archives } = writeProject(tempDir(), [
    { name: "data.xp3", files: [{ name: "s.ks", data: source("こんにちは\n"), mode: 1 }] },
  ]);
  const project = { root, dataDir, archives };
  const result = installPatch(project, {
    entries: { "こんにちは": { text: "你好", contexts: ["s.ks:1"], locator: ["data.xp3:s.ks:1"] } },
  });
  fs.rmSync(result.path);
  const status = patchStatus(project);
  assert.equal(status.exists, false);
  assert.equal(status.intact, false);
  assert.deepEqual(status.problems, ["the patch archive is missing"]);
});

test("extract skips the archive Yakusha installed", () => {
  const { root, dataDir, archives } = writeProject(tempDir(), [
    { name: "data.xp3", files: [{ name: "s.ks", data: source("こんにちは\n"), mode: 1 }] },
  ]);
  const project = { root, dataDir, archives };
  installPatch(project, {
    entries: { "こんにちは": { text: "你好", contexts: ["s.ks:1"], locator: ["data.xp3:s.ks:1"] } },
  });
  const extracted = extractKrkrProject(root);
  assert.equal(extracted.documents, 1);
  assert.deepEqual([...extracted.entries.keys()], ["こんにちは"]);
  assert.equal(extracted.entries.has("你好"), false);
});
test("patchStatus reports a missing patch and an installed one", () => {
  const { root, dataDir, archives } = writeProject(tempDir(), [
    { name: "data.xp3", files: [{ name: "s.ks", data: source("こんにちは\n"), mode: 1 }] },
  ]);
  const project = { root, dataDir, archives };
  assert.equal(patchStatus(project).exists, false);
  installPatch(project, {
    entries: { "こんにちは": { text: "你好", contexts: ["s.ks:1"], locator: ["data.xp3:s.ks:1"] } },
  });
  const status = patchStatus(project);
  assert.equal(status.exists, true);
  assert.equal(status.entries, 1);
  assert.equal(status.intact, true);
  assert.equal(status.dictionaryStale, false);
});

test("literal KAG search paths also deliver unambiguous scenario names at the archive root", () => {
  const names = ["script/scenario/adv/story.ks","script/scenario/adv/shared.ks","script/system/ui.ks"];
  const project = writeProject(tempDir(), [{ name:"data.xp3", files:[
    {name:"script/system/Initialize.tjs", data:source('Storages.addAutoPath("script/scenario/adv/");\nStorages.addAutoPath("script/system/");')},
    ...names.map(name => ({name,data:source("こんにちは\n")})),
    {name:"other/SHARED.ks", data:source("別の話\n")},
  ] }]);
  const dict = {entries:{"こんにちは":{text:"你好",locator:names.map(name => "data.xp3:"+name+":1")}}};
  const result = installPatch(project,dict);
  const patch = openXp3(result.path);
  assert.equal(result.entries,3);
  assert.equal(result.files,4);
  const alias = decodeKs(patch.entry("story.ks").read());
  assert.equal(alias.encoding,"utf-16le");
  assert.equal(alias.text,"你好\n");
  assert.ok(patch.entry(names[0]));
  assert.ok(!patch.entry("shared.ks"));
  assert.ok(!patch.entry("ui.ks"));
  assert.equal(installPatch(project,dict).changed,false);
});

test("reviewed image replacement changes are tracked in the manifest and doctor",async () => {
  const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=","base64");
  const image="graphic/title_bt_newgame.png";
  const {root,dataDir,archives}=writeProject(tempDir(),[
    {name:"data.xp3",files:[
      {name:image,data:png,mode:1},
      {name:"s.ks",data:source("こんにちは\n"),mode:1},
    ]},
  ]);
  const project={root,dataDir,archives};
  const replacement=path.join(root,"translated-button.png");
  fs.writeFileSync(replacement,Buffer.concat([png,Buffer.from("v1","utf8")]));
  saveImageOverride(project,image,replacement);
  const dict={entries:{"こんにちは":{text:"你好",contexts:["s.ks:1"],locator:["data.xp3:s.ks:1"]}}};
  saveDictionary(path.join(root,"yakusha","dictionary.json"),{game:"fixture",entries:dict.entries});
  const first=installPatch(project,dict);
  const manifest=JSON.parse(fs.readFileSync(manifestPath(project),"utf8"));
  assert.equal(typeof manifest.imageHash,"string");
  assert.equal(first.imageHash,manifest.imageHash);
  assert.equal(patchStatus(project).imagesStale,false);
  assert.equal(patchStatus(project).dictionaryStale,false);
  fs.writeFileSync(replacement,Buffer.concat([png,Buffer.from("v2","utf8")]));
  const status=patchStatus(project);
  assert.equal(status.dictionaryStale,false);
  assert.equal(status.imagesStale,true);
  const report=await runCommand("doctor",[root]);
  const install=report.payload.checks.find(check=>check.id==="install");
  assert.equal(install.level,"warn");
  assert.match(install.message,/reviewed image replacements have changed/);
  assert.throws(()=>installPatch(project,dict),{code:"E_IMAGE_CONFIG"});
  saveImageOverride(project,image,replacement);
  const second=installPatch(project,dict);
  assert.equal(second.changed,true);
  assert.notEqual(second.imageHash,first.imageHash);
  assert.equal(patchStatus(project).imagesStale,false);
  assert.equal(patchStatus(project).dictionaryStale,false);
});

test("reviewed and automatic overrides refuse stale source or replacement images",() => {
  const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=","base64");
  const image="graphic/title_bt_newgame.png";
  const {root,dataDir,archives}=writeProject(tempDir(),[
    {name:"data.xp3",files:[
      {name:image,data:png,mode:1},
      {name:"s.ks",data:source("こんにちは\n"),mode:1},
    ]},
  ]);
  const project={root,dataDir,archives};
  const replacement=path.join(root,"translated-button.png");
  fs.writeFileSync(replacement,Buffer.concat([png,Buffer.from("v1","utf8")]));
  const saved=saveImageOverride(project,image,replacement);
  const row=JSON.parse(fs.readFileSync(saved.file,"utf8")).entries[0];
  assert.equal(row.automatic,undefined);
  assert.equal(row.sourceSha256.length,64);
  assert.equal(row.replacementSha256.length,64);
  fs.writeFileSync(replacement,Buffer.concat([png,Buffer.from("v2","utf8")]));
  let problems=loadImageOverrides(project).problems.concat(buildImageOverrides(project).problems);
  assert.ok(problems.some(p=>p.includes("replacement image changed since review")));
  assert.throws(()=>installPatch(project,{entries:{"こんにちは":{text:"你好",contexts:["s.ks:1"]}}}),{code:"E_IMAGE_CONFIG"});
  fs.writeFileSync(replacement,Buffer.concat([png,Buffer.from("v1","utf8")]));
  // A game update that changes the source image must also stop the reviewed override.
  fs.writeFileSync(archives[0],buildXp3([
    {name:image,data:Buffer.concat([png,Buffer.from("updated","utf8")]),mode:1},
    {name:"s.ks",data:source("こんにちは\n"),mode:1},
  ]));
  problems=loadImageOverrides(project).problems.concat(buildImageOverrides(project).problems);
  assert.ok(problems.some(p=>p.includes("source changed since OCR")));
  assert.equal(loadImageOverrides(project).entries.length,1,"the config row stays intact for re-review");
});

test("installPatch refuses hand-edited image-overrides.json escaping the project root",() => {
  const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=","base64");
  const image="graphic/title_bt_newgame.png";
  const parent=tempDir();
  const {root,dataDir,archives}=writeProject(parent,[
    {name:"data.xp3",files:[
      {name:image,data:png,mode:1},
      {name:"s.ks",data:source("こんにちは\n"),mode:1},
    ]},
  ]);
  const project={root,dataDir,archives};
  const outside=path.join(parent,"outside.png");
  fs.writeFileSync(outside,Buffer.concat([png,Buffer.from("outside","utf8")]));
  const inside=path.join(root,"translated-button.png");
  fs.writeFileSync(inside,Buffer.concat([png,Buffer.from("inside","utf8")]));
  const dict={entries:{"こんにちは":{text:"你好",contexts:["s.ks:1"],locator:["data.xp3:s.ks:1"]}}};
  const config=imageOverridesPath(project);
  for (const bad of [outside,"../outside.png"]) {
    fs.mkdirSync(path.dirname(config),{recursive:true});
    fs.writeFileSync(config,JSON.stringify({entries:[{source:image,replacement:bad}]}));
    assert.ok(loadImageOverrides(project).problems.some(p=>p.includes("escapes the game directory")),String(bad));
    assert.deepEqual(buildImageOverrides(project).files,[]);
    assert.throws(()=>installPatch(project,dict),{code:"E_IMAGE_CONFIG"});
    assert.equal(fs.existsSync(path.join(dataDir,"patch.xp3")),false);
  }
  fs.writeFileSync(config,JSON.stringify({entries:[]}));
  saveImageOverride(project,image,inside);
  const result=installPatch(project,dict);
  assert.equal(result.imageEntries,2);
  assert.deepEqual(openXp3(result.path).entry(image).read(),fs.readFileSync(inside));
});
