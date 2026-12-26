// Contract tests for the Electron main-process shell (gui/main.js).
//
// main.js is the only GUI layer without a real electron runtime in CI, so
// these tests load it through a module hook that redirects the bare
// "electron" specifier (and its handlers import) to controllable stubs and
// pin down the rules docs/architecture.md §6 and docs/gui.md promise: the
// closed IPC allowlist, the window security settings, the single-instance
// quit, credentials/dictionary/directory channels, and -- since 0.57 --
// that cancel actually reaches the running command.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { register } from "node:module";
import { nativeAssets } from "./rgss-native-fixture.js";

// RGSS installs verify the packaged native manifest before copying. CI has no
// untracked native/prebuilt directory, so this process uses the test fixture.
process.env.YAKUSHA_NATIVE_ASSETS = nativeAssets().dir;

const HERE = new URL("./", import.meta.url);
await register(new URL("./helpers/electron-hook.mjs", HERE));

const stub = await import("./helpers/electron-stub.mjs");
const handlersStub = await import("./helpers/gui-handlers-stub.mjs");

// Keep every GUI log line in one scratch folder: the main process writes the
// real log file on each run, and a contract test must not touch the user's
// configuration directory.
const TEST_CONFIG = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-gui-log-"));
process.env.YAKUSHA_CONFIG_DIR = TEST_CONFIG;
const LOG_FILE = path.join(TEST_CONFIG, "logs", "gui.log");

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
const okEnvelope = (command) => ({ schema: 1, command, ok: true, outcome: "ok" });

const IPC_CHANNELS = [
  "gui:cancel",
  "gui:clear-key",
  "gui:dict-load",
  "gui:dict-save",
  "gui:dict-save-many",
  "gui:term-tools",
  "gui:memory",
  "gui:glossary-load",
  "gui:glossary-save",
  "gui:has-key",
  "gui:image-override",
  "gui:image-override-generated",
  "gui:image-override-reviewed",
  "gui:list-models",
  "gui:log-path",
  "gui:log-tail",
  "gui:monitor-list",
  "gui:monitor-report",
  "gui:monitor-export",
  "gui:monitor-clear",
  "gui:ocr-check",
  "gui:ocr-remote-test",
  "gui:ocr-load",
  "gui:ocr-image-load",
  "gui:ocr-review",
  "gui:locale-check",
  "gui:open-folder",
  "gui:backup-saves",
  "gui:external-saves",
  "gui:migration",
  "gui:desktop-shortcut",
  "gui:open-log",
  "gui:pick-directory",
  "gui:pick-file",
  "gui:project-state",
  "gui:resolve-input",
  "gui:run",
  "gui:save-key",
  "gui:test-provider",
].sort();

test("gui-main: a denied single-instance lock explains itself and quits", async () => {
  stub.__reset({ lock: false });
  const errors = [];
  const original = console.error;
  console.error = (...args) => errors.push(args.join(" "));
  try {
    await import("../gui/main.js?singleton=off");
  } finally {
    console.error = original;
  }
  const state = stub.__state();
  assert.equal(state.quitCalls, 1);
  assert.equal(state.ipc.size, 0);
  assert.equal(state.windows.length, 0);
  // 0.65: a denied lock used to be a silent exit, which is indistinguishable
  // from "the GUI does not start". Both the dialog and stderr must name the
  // profile folder and the way out.
  assert.equal(state.errorBoxes.length, 1);
  assert.equal(state.errorBoxes[0].title, "Yakusha");
  assert.match(state.errorBoxes[0].content, /--user-data-dir/);
  // The folder named is Electron's own profile folder, not Yakusha's config
  // directory: the stub hands out a real temp folder, and it must appear.
  assert.ok(state.errorBoxes[0].content.includes(state.userDataPath));
  assert.equal(errors.length, 1);
  assert.match(errors[0], /^\[yakusha\] .*--user-data-dir/);
});

test("gui-main: a denied lock names the --user-data-dir folder when one was passed", async () => {
  // A writable folder, so the profile resolver keeps the switch instead of
  // falling back — the point here is which folder the message names.
  const requested = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-gui-switch-"));
  stub.__reset({ lock: false, switches: { "user-data-dir": requested } });
  const errors = [];
  const original = console.error;
  console.error = (...args) => errors.push(args.join(" "));
  try {
    await import("../gui/main.js?singleton=off-switch");
  } finally {
    console.error = original;
  }
  const state = stub.__state();
  assert.equal(state.quitCalls, 1);
  // --user-data-dir moves the Chromium profile without moving
  // app.getPath("userData"), so pointing at the latter would name a folder
  // the user never asked about.
  assert.ok(state.errorBoxes[0].content.includes(requested));
  // The default profile folder must not be named: the user never asked for it.
  assert.equal(state.errorBoxes[0].content.includes(state.userDataPath), false);
});

test("gui-main: an unwritable profile falls back to a folder next to the app", async () => {
  // A path under a regular file can never be created, on any platform, so the
  // default profile is unwritable no matter who runs the test.
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-gui-blocked-"));
  const blocker = path.join(scratch, "blocker");
  fs.writeFileSync(blocker, "");
  const fallback = path.join(scratch, "fallback-profile");
  const previous = process.env.YAKUSHA_GUI_PROFILE;
  process.env.YAKUSHA_GUI_PROFILE = fallback;
  stub.__reset({ lock: false, userDataPath: path.join(blocker, "profile") });
  const errors = [];
  const original = console.error;
  console.error = (...args) => errors.push(args.join(" "));
  try {
    await import("../gui/main.js?singleton=off-fallback");
  } finally {
    console.error = original;
    if (previous === undefined) delete process.env.YAKUSHA_GUI_PROFILE;
    else process.env.YAKUSHA_GUI_PROFILE = previous;
  }
  const state = stub.__state();
  assert.deepEqual(state.setPathCalls, [["userData", fallback]]);
  assert.equal(state.quitCalls, 1);
  // The warning says what happened; the lock message then names the folder
  // actually in play, not the one that could not be written.
  assert.match(errors[0], /^\[yakusha\] the default profile folder is not writable; using /);
  assert.ok(errors[0].includes(fallback));
  assert.ok(state.errorBoxes[0].content.includes(fallback));
  fs.rmSync(scratch, { recursive: true, force: true });
});

test("gui-main: app start registers exactly the documented IPC allowlist", async () => {
  stub.__reset({ lock: true });
  await import("../gui/main.js?core");
  stub.app.__resolveReady();
  await settle();
  const state = stub.__state();
  assert.deepEqual([...state.ipc.keys()].sort(), IPC_CHANNELS);
});

test("gui-main: only the save action backs up a Ren'Py game, and only from its detected root",async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"yakusha-save-ipc-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const game=path.join(root,"game");
  fs.mkdirSync(path.join(game,"saves"),{recursive:true});
  fs.writeFileSync(path.join(game,"script.rpy"),'label start:\n    "Hello"\n    return\n');
  fs.writeFileSync(path.join(game,"saves","1-1.save"),"progress");
  const invoke=(name,dir)=>stub.ipcMain.__invoke("gui:"+name,null,dir);
  assert.equal((await invoke("desktop-shortcut",root)).ok,false);
  assert.equal((await invoke("backup-saves",game)).ok,false);
  assert.equal(fs.existsSync(path.join(root,"yakusha","save-backups")),false);
  const result=await invoke("backup-saves",root);
  assert.equal(result.ok,true,result.message);
  assert.equal(result.backup.slots,1);
  assert.equal(fs.readFileSync(path.join(result.backup.folder,"game/saves/1-1.save"),"utf8"),"progress");
});

test("gui-main: external save folder is configured per game and included in backup",async t=>{
  const base=fs.mkdtempSync(path.join(os.tmpdir(),"yakusha-external-save-ipc-"));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const root=path.join(base,"Game");
  const game=path.join(root,"game");
  const external=path.join(base,"external");
  fs.mkdirSync(path.join(game,"saves"),{recursive:true});
  fs.mkdirSync(external);
  fs.writeFileSync(path.join(game,"script.rpy"),'label start:\n    "Hello"\n    return\n');
  fs.writeFileSync(path.join(game,"saves","1-1.save"),"local");
  fs.writeFileSync(path.join(external,"2-2.save"),"external");
  const call=(name,request)=>stub.ipcMain.__invoke("gui:"+name,null,request);
  assert.equal((await call("external-saves",{root,dir:undefined})).ok,false);
  assert.equal((await call("external-saves",{root:game,dir:external})).ok,false);
  const set=await call("external-saves",{root,dir:external});
  assert.equal(set.ok,true,set.message);
  assert.equal(set.external,path.resolve(external));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root,"yakusha","save-paths.json"),"utf8")),
    {schema:1,external:path.resolve(external)});
  const backup=await call("backup-saves",root);
  assert.equal(backup.ok,true,backup.message);
  assert.equal(backup.backup.slots,2);
  assert.equal(backup.backup.files,2);
  assert.equal(fs.readFileSync(path.join(backup.backup.folder,"game/saves/1-1.save"),"utf8"),"local");
  assert.equal(fs.readFileSync(path.join(backup.backup.folder,"external/2-2.save"),"utf8"),"external");
  const second=path.join(base,"external-two");
  fs.mkdirSync(second);
  fs.writeFileSync(path.join(second,"3-3.save"),"external two");
  const multi=await call("external-saves",{root,dir:[external,second]});
  assert.equal(multi.ok,true,multi.message);
  assert.deepEqual(multi.externals,[path.resolve(external),path.resolve(second)]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root,"yakusha","save-paths.json"),"utf8")),
    {schema:2,external:[path.resolve(external),path.resolve(second)]});
  const multiBackup=await call("backup-saves",root);
  assert.equal(multiBackup.ok,true,multiBackup.message);
  assert.equal(multiBackup.backup.slots,3);
  assert.equal(multiBackup.backup.files,3);
  assert.equal(fs.readFileSync(path.join(multiBackup.backup.folder,"external/1/2-2.save"),"utf8"),"external");
  assert.equal(fs.readFileSync(path.join(multiBackup.backup.folder,"external/2/3-3.save"),"utf8"),"external two");
  const reordered=await call("external-saves",{root,dir:[second,external]});
  assert.equal(reordered.ok,true,reordered.message);
  assert.deepEqual(reordered.externals,[path.resolve(second),path.resolve(external)]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root,"yakusha","save-paths.json"),"utf8")),
    {schema:2,external:[path.resolve(second),path.resolve(external)]});
  const removed=await call("external-saves",{root,dir:[second]});
  assert.equal(removed.ok,true,removed.message);
  assert.deepEqual(removed.externals,[path.resolve(second)]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root,"yakusha","save-paths.json"),"utf8")),
    {schema:1,external:path.resolve(second)});
  for (const bad of [
    [second,path.join(base,"missing")],
    [second,second],
    [second,game],
    Array.from({length:9},()=>second),
  ]) {
    const failed=await call("external-saves",{root,dir:bad});
    assert.equal(failed.ok,false);
    assert.ok(failed.message);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root,"yakusha","save-paths.json"),"utf8")),
      {schema:1,external:path.resolve(second)});
  }
  const cleared=await call("external-saves",{root,dir:null});
  assert.equal(cleared.ok,true,cleared.message);
  assert.equal(cleared.external,"");
  assert.deepEqual(cleared.externals,[]);
  assert.equal(fs.existsSync(path.join(root,"yakusha","save-paths.json")),false);
});

for (const engine of ["mz","rgss","krkr","renpy"]) test("gui-main: "+engine+" desktop shortcut requires an intact dual install and preserves unrelated links",
  {skip:process.platform !== "win32"},async t=>{
  const {detectProject} = await import("../src/engines/registry.js");
  const {installShared} = await import("../src/engines/rm/shared.js");
  const {installPlugin} = await import("../src/core/install.js");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),"yakusha-link-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const root = path.join(dir,"Game");
  if (engine==="mz") fs.cpSync(new URL("./fixtures/mini-mz",import.meta.url),root,{recursive:true});
  if (engine==="renpy") {
    fs.mkdirSync(path.join(root,"game"),{recursive:true});
    fs.writeFileSync(path.join(root,"game","script.rpy"),'label start:\n    "Hello"\n');
  }
  if (engine==="rgss") {
    fs.mkdirSync(root);
    (await import("./rgss-fixture.js")).writeRgssProject(root);
  }
  if (engine==="krkr") (await import("./krkr-fixture.js")).writeKrkrProject(dir,{name:"Game",archives:[{
    archiveName:"data.xp3",files:[{name:"scenario/story.ks",data:Buffer.from("こんにちは\n[p]\n"),mode:1}],
  }]});
  fs.writeFileSync(path.join(root,"Game.exe"),"game");
  const get = stub.app.getPath;
  t.after(()=>{stub.app.getPath=get;delete stub.shell.writeShortcutLink;delete stub.shell.readShortcutLink;});
  stub.app.getPath = key=>key==="desktop" ? dir : get(key);
  const writes = [];
  stub.shell.writeShortcutLink = (file,op,details)=>{
    writes.push({file,op,details});
    fs.writeFileSync(file,JSON.stringify(details),{flag:"wx"});
    return true;
  };
  stub.shell.readShortcutLink = file=>JSON.parse(fs.readFileSync(file));
  const unrelated = path.join(dir,"Game - 中文版.lnk");
  fs.writeFileSync(unrelated,"other");
  const run = ()=>stub.ipcMain.__invoke("gui:desktop-shortcut",null,root);
  assert.equal((await run()).ok,false);
  const {project} = detectProject(root);
  assert.equal(project.engine,engine);
  if (engine==="mz") {
    installShared(project,{dual:true},options=>installPlugin(project,options));
    const {setExternalSaveDirs} = await import("../src/engines/save-files.js");
    const external=path.join(dir,"external-saves");
    fs.mkdirSync(external);
    fs.writeFileSync(path.join(external,"file1.rmmzsave"),"external");
    setExternalSaveDirs(project,[external]);
  } else {
    const {runGuiCommand} = await import("../gui/handlers.js");
    for (const [command,flags] of [["extract",{}],["translate",{provider:"mock","source-lang":engine==="renpy"?"en":"ja"}],["install",{dual:true}]]) {
      const result = await runGuiCommand(command,[root],{flags});
      assert.ok(result.ok,result.error?.message);
    }
  }
  // Old external-directory configuration may be corrupt or stale; shortcut
  // creation must still resolve and preserve it byte for byte.
  const saveConfig=path.join(root,"yakusha","save-paths.json");
  fs.mkdirSync(path.dirname(saveConfig),{recursive:true});
  fs.writeFileSync(saveConfig,"{broken external save config");
  const beforeSaveConfig=fs.readFileSync(saveConfig);
  const result = await run();
  assert.ok(result.ok,result.message);
  assert.deepEqual(fs.readFileSync(saveConfig),beforeSaveConfig);
  assert.equal(result.file,path.join(dir,"Game - 中文版 (2).lnk"));
  assert.equal((await run()).file,result.file);
  assert.equal(writes.length,1);
  const folder = engine==="mz" ? root : path.join(root,"YakushaPatch");
  const ledgerPath = path.join(root,"yakusha","desktop-shortcuts.json");
  const ledger = {schema:1,links:[{file:result.file,target:path.join(folder,"启动中文版.exe"),cwd:root,icon:path.join(root,"Game.exe")+",0"}]};
  assert.deepEqual(JSON.parse(fs.readFileSync(ledgerPath,"utf8")),ledger);
  fs.rmSync(ledgerPath);
  const reused = await run();
  assert.equal(reused.file,result.file);
  assert.deepEqual(JSON.parse(fs.readFileSync(ledgerPath,"utf8")),ledger);
  assert.equal(writes.length,1);
  assert.equal(writes[0].details.target,path.join(folder,"启动中文版.exe"));
  assert.equal(writes[0].details.cwd,root);
  assert.equal(writes[0].details.icon,path.join(root,"Game.exe"));
  assert.equal(fs.readFileSync(unrelated,"utf8"),"other");
  fs.unlinkSync(path.join(root,"Game.exe"));
  assert.equal((await run()).ok,false);
  fs.writeFileSync(path.join(root,"Game.exe"),"game");
  fs.appendFileSync(writes[0].details.target,"modified");
  assert.equal((await run()).ok,false);
  if (engine==="mz") return;
  const receipt = path.join(folder,".yakusha-local.json");
  const record = JSON.parse(fs.readFileSync(receipt));
  const {createHash} = await import("node:crypto");
  record.files["启动中文版.exe"]=createHash("sha256").update(fs.readFileSync(writes[0].details.target)).digest("hex");
  fs.writeFileSync(receipt,JSON.stringify(record));
  assert.equal((await run()).ok,false);
});

test("gui-main: gui:resolve-input maps a dropped file to its folder", async () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-gui-input-"));
  const folder = path.join(scratch, "game");
  fs.mkdirSync(folder);
  const file = path.join(folder, "Game.exe");
  fs.writeFileSync(file, "");
  assert.deepEqual(await stub.ipcMain.__invoke("gui:resolve-input", null, file), {
    input: file,
    path: folder,
    kind: "file",
  });
  assert.deepEqual(await stub.ipcMain.__invoke("gui:resolve-input", null, folder), {
    input: folder,
    path: folder,
    kind: "directory",
  });
  const missing = path.join(scratch, "not-there");
  assert.deepEqual(await stub.ipcMain.__invoke("gui:resolve-input", null, missing), {
    input: missing,
    path: missing,
    kind: "missing",
  });
  fs.rmSync(scratch, { recursive: true, force: true });
});

test("gui-main: gui:pick-file wraps both native dialogs and normalizes filters", async () => {
  const state = stub.__state();
  state.dialogResult = { canceled: false, filePaths: ["C:/games/alpha/yakusha/dictionary.json"] };
  const opened = await stub.ipcMain.__invoke("gui:pick-file", null, {
    mode: "open", title: "Import glossary", filters: ["json", ".tsv", "bad/name"],
  });
  assert.equal(opened, "C:/games/alpha/yakusha/dictionary.json");
  assert.equal(state.dialogCalls.at(-1).title, "Import glossary");
  assert.deepEqual(state.dialogCalls.at(-1).properties, ["openFile"]);
  assert.deepEqual(state.dialogCalls.at(-1).filters, [{ name: "Supported files", extensions: ["json", "tsv"] }]);
  state.dialogResult = { canceled: true, filePaths: [] };
  assert.equal(await stub.ipcMain.__invoke("gui:pick-file", null, { mode: "open" }), null);
  state.dialogSaveResult = { canceled: false, filePath: "C:/games/alpha/glossary.json" };
  const saved = await stub.ipcMain.__invoke("gui:pick-file", null, {
    mode: "save", defaultPath: "C:/games/alpha/suggested.json", filters: ["json"],
  });
  assert.equal(saved, "C:/games/alpha/glossary.json");
  assert.equal(state.dialogSaveCalls.at(-1).defaultPath, "C:/games/alpha/suggested.json");
  state.dialogSaveResult = { canceled: true, filePath: "" };
  assert.equal(await stub.ipcMain.__invoke("gui:pick-file", null, { mode: "save" }), null);
});

test("gui-main: gui:locale-check validates a configured Locale Emulator without launching", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-locale-check-"));
  const file = path.join(dir, "LEProc.exe");
  fs.writeFileSync(file, "stub");
  assert.deepEqual(await stub.ipcMain.__invoke("gui:locale-check", null, file), { ok: true, path: file, configured: true });
  const missing = await stub.ipcMain.__invoke("gui:locale-check", null, path.join(dir, "missing.exe"));
  assert.equal(missing.ok, false);
  assert.equal(missing.error.code, "E_LOCALE");
});

test("gui-main: gui:ocr-remote-test performs a real mock request", async () => {
  const server = http.createServer((_request, response) => {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ text: "测试", confidence: 90 }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    const result = await stub.ipcMain.__invoke("gui:ocr-remote-test", null, {
      url: "http://127.0.0.1:" + address.port + "/ocr",
      language: "jpn",
      psm: "6",
    });
    assert.equal(result.ok, true);
    assert.equal(result.attempts, 1);
    assert.equal(result.segments, 1);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("gui-main: gui:glossary-load and gui:glossary-save round-trip a project glossary", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-gui-glossary-"));
  const empty = await stub.ipcMain.__invoke("gui:glossary-load", null, root);
  assert.equal(empty.exists, false);
  assert.deepEqual(empty.entries, []);
  const saved = await stub.ipcMain.__invoke("gui:glossary-save", null, root, [
    { source: "HP", target: "生命" },
    { source: "MP", target: "魔力" },
  ]);
  assert.equal(saved.exists, true);
  assert.equal(saved.count, 2);
  const loaded = await stub.ipcMain.__invoke("gui:glossary-load", null, root);
  assert.deepEqual(loaded.entries, saved.entries);
  const onDisk = JSON.parse(fs.readFileSync(path.join(root, "yakusha", "glossary.json"), "utf8"));
  assert.equal(onDisk.format, "yakusha/glossary/1");
  const failed = await stub.ipcMain.__invoke("gui:glossary-save", null, root, [{ source: "HP", target: 1 }]);
  assert.equal(failed.ok, false);
  assert.equal(failed.error.code, "E_USAGE");
  fs.rmSync(root, { recursive: true, force: true });
});

test("gui-main: gui:dict-save-many writes a validated batch", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-gui-batch-"));
  fs.mkdirSync(path.join(root, "yakusha"), { recursive: true });
  fs.writeFileSync(path.join(root, "yakusha", "dictionary.json"), JSON.stringify({
    format: "yakusha/1",
    entries: { Alpha: { text: "" }, Beta: { text: "" } },
  }));
  const result = await stub.ipcMain.__invoke("gui:dict-save-many", null, root, [
    { key: "Alpha", text: "阿尔法" },
    { key: "Beta", text: "贝塔" },
  ]);
  assert.equal(result.keys.length, 2);
  assert.equal(result.pendingCount, 0);
  const onDisk = JSON.parse(fs.readFileSync(path.join(root, "yakusha", "dictionary.json"), "utf8"));
  assert.equal(onDisk.entries.Alpha.text, "阿尔法");
  const failed = await stub.ipcMain.__invoke("gui:dict-save-many", null, root, [{ key: "missing", text: "x" }]);
  assert.equal(failed.ok, false);
  assert.equal(failed.error.code, "E_USAGE");
  fs.rmSync(root, { recursive: true, force: true });
});

test("gui-main: gui:test-provider runs a tiny completion through the mock provider", async () => {
  const result = await stub.ipcMain.__invoke("gui:test-provider", null, { provider: "mock" });
  assert.equal(result.ok, true);
  assert.equal(result.provider, "mock");
  assert.match(result.reply, /translations/);
  assert.equal(typeof result.latencyMs, "number");
  const missing = await stub.ipcMain.__invoke("gui:test-provider", null, { provider: "openai" });
  assert.equal(missing.ok, false);
  assert.equal(missing.error.code, "E_CONFIG");
});

test("gui-main: connection metrics export uses the chosen file and excludes raw replies", async () => {
  const invoke = (key, ...args) => stub.ipcMain.__invoke("gui:monitor-" + key, null, ...args);
  await stub.ipcMain.__invoke("gui:test-provider", null, {provider:"mock"});
  const state = stub.__state();
  const {tasks:[task]} = await invoke("list");
  assert.equal(task.phase,"connection");
  assert.equal(task.success,1);
  assert.equal(await invoke("export",task.id),null);
  const filePath = path.join(TEST_CONFIG,"exported.json");
  state.dialogSaveResult = {canceled:false,filePath};
  try {
    assert.equal(await invoke("export",task.id),true);
    const json = fs.readFileSync(filePath,"utf8");
    assert.doesNotMatch(json,/ping|translations|userPrompt/);
    assert.equal(JSON.parse(json).rows.length,1);
    assert.equal(await invoke("clear"),true);
    assert.equal(await invoke("report",task.id),null);
  } finally { state.dialogSaveResult = {canceled:true,filePath:""}; }
});

test("gui-main: the window is created with the hardened security settings", () => {
  const state = stub.__state();
  assert.equal(state.windows.length, 1);
  const win = state.windows[0];
  const prefs = win.opts.webPreferences;
  assert.equal(prefs.contextIsolation, true);
  assert.equal(prefs.nodeIntegration, false);
  assert.match(prefs.preload, /gui[\\/]preload\.js$/);
  assert.match(win.loadedFile, /gui[\\/]renderer[\\/]index\.html$/);
  assert.match(win.opts.icon, /gui[\\/]assets[\\/]app-icon\.ico$/);
});

test("gui-main: the window refuses navigation and window.open", () => {
  const win = stub.__state().windows[0];
  const event = { prevented: false, preventDefault() { this.prevented = true; } };
  win.emit("will-navigate", event);
  assert.equal(event.prevented, true);
  assert.equal(win.webContents.openHandler({ url: "https://example.invalid" }).action, "deny");
});

test("gui-main: gui:run rejects a command outside the allowlist", async () => {
  const envelope = await stub.ipcMain.__invoke("gui:run", null, { command: "format-c" });
  assert.equal(envelope.ok, false);
  assert.equal(envelope.outcome, "error");
  assert.equal(envelope.error.code, "E_USAGE");
  assert.match(envelope.error.message, /unknown command/);
});

test("gui-main: gui:run normalises malformed requests", async () => {
  const captured = [];
  handlersStub.__setImpl((command, args, opts) => {
    captured.push({ command, args, opts });
    return Promise.resolve(okEnvelope(command));
  });
  const envelope = await stub.ipcMain.__invoke("gui:run", null, {
    command: "scan",
    args: "not-an-array",
    flags: null,
    runId: "zero",
  });
  assert.equal(envelope.ok, true);
  assert.equal(captured[0].args.length, 0);
  const result = stub.__state().windows[0].webContents.sent.find(([channel]) => channel === "gui:result");
  assert.equal(result[1].runId, 0);
  handlersStub.__setImpl(null);
});

test("gui-main: a non-translate run passes no cancellation signal", async () => {
  const captured = [];
  handlersStub.__setImpl((command, args, opts) => {
    captured.push(opts);
    return Promise.resolve(okEnvelope(command));
  });
  await stub.ipcMain.__invoke("gui:run", null, { command: "scan", args: ["G"], flags: {}, runId: 5 });
  assert.equal(captured[0].signal, null);
  handlersStub.__setImpl(null);
});

test("gui-main: cancel aborts the signal the translate run received", async () => {
  const captured = [];
  let release;
  handlersStub.__setImpl((command, args, opts) => {
    captured.push(opts);
    return new Promise((resolve) => { release = () => resolve(okEnvelope(command)); });
  });
  const run = stub.ipcMain.__invoke("gui:run", null, { command: "translate", args: ["G"], flags: {}, runId: 1 });
  await settle();
  assert.ok(captured[0].signal instanceof AbortSignal);
  assert.equal(captured[0].signal.aborted, false);
  const second = await stub.ipcMain.__invoke("gui:run", null, { command: "translate", args: ["G"], flags: {}, runId: 2 });
  assert.equal(second.error.code, "E_USAGE");
  assert.match(second.error.message, /a translate run is already in progress/);
  assert.equal(await stub.ipcMain.__invoke("gui:cancel"), true);
  assert.equal(captured[0].signal.aborted, true);
  release();
  const envelope = await run;
  assert.equal(envelope.ok, true);
  // the single-flight slot is free again after the run settles
  handlersStub.__setImpl((command) => Promise.resolve(okEnvelope(command)));
  const again = await stub.ipcMain.__invoke("gui:run", null, { command: "translate", args: ["G"], flags: {}, runId: 3 });
  assert.equal(again.ok, true);
  handlersStub.__setImpl(null);
});

test("gui-main: progress, warnings and the result reach the window", async () => {
  handlersStub.__setImpl((command, args, opts) => {
    opts.onProgress({ done: 1, total: 4, translated: 1, rejected: 0 });
    opts.onWarning("slow provider");
    return Promise.resolve(okEnvelope(command));
  });
  const envelope = await stub.ipcMain.__invoke("gui:run", null, { command: "translate", args: ["G"], flags: {}, runId: 9 });
  assert.equal(envelope.ok, true);
  const sent = stub.__state().windows[0].webContents.sent;
  const progress = sent.find(([channel]) => channel === "gui:progress");
  assert.deepEqual(progress[1], { runId: 9, command: "translate", progress: { done: 1, total: 4, translated: 1, rejected: 0 } });
  const warning = sent.find(([channel]) => channel === "gui:warning");
  assert.deepEqual(warning[1], { runId: 9, command: "translate", line: "slow provider" });
  const result = sent.filter(([channel]) => channel === "gui:result").pop();
  assert.equal(result[1].runId, 9);
  assert.equal(result[1].envelope.ok, true);
  handlersStub.__setImpl(null);
});

test("gui-main: the log file keeps the redacted request and the full result", async () => {
  fs.rmSync(LOG_FILE, { force: true });
  handlersStub.__setImpl((command) => Promise.resolve(okEnvelope(command)));
  const envelope = await stub.ipcMain.__invoke("gui:run", null, {
    command: "translate",
    args: ["D:/games/logged"],
    flags: { "api-key": "sk-secret", provider: "openai" },
    runId: 31,
  });
  assert.equal(envelope.ok, true);
  handlersStub.__setImpl(null);
  const entries = fs.readFileSync(LOG_FILE, "utf8").trim().split("\n").map((line) => JSON.parse(line));
  const start = entries.find((entry) => entry.event === "run.start" && entry.runId === 31);
  assert.ok(start, "run.start is in the log");
  assert.equal(start.command, "translate");
  assert.deepEqual(start.flags, { "api-key": "[redacted]", provider: "openai" });
  const result = entries.find((entry) => entry.event === "run.result" && entry.runId === 31);
  assert.ok(result, "run.result is in the log");
  assert.equal(result.envelope.ok, true);
  assert.ok(Number.isInteger(result.durationMs));
});

test("gui-main: fallback never borrows primary credentials or logs selected text", async t => {
  t.after(() => handlersStub.__setImpl(null));
  const seen = [];
  handlersStub.__setImpl((command, args, opts) => {
    seen.push(opts.flags["api-key"]);
    return Promise.resolve(okEnvelope(command));
  });
  const phrase = "not-for-the-log";
  const local = "http://127.0.0.1:3425/v1";
  const remote = "https://other.example/v1";
  const retry = (url, useStoredKey, key) => stub.ipcMain.__invoke("gui:run", null, {
    command:"translate", args:["G"], runId:38, useStoredKey,
    flags:{useFallback:true, provider:"compatible", retryKeys:[phrase], "base-url":url, "api-key":key},
  });
  assert.equal((await retry(local,true)).error.code, "E_CONFIG");
  assert.equal((await retry(remote,false)).error.code, "E_CONFIG");
  for (const channel of ["gui:test-provider","gui:list-models"]) {
    const denied = await stub.ipcMain.__invoke(channel, null, {
      useFallback:true, provider:"compatible", useStoredKey:true, baseUrl:local, model:"m",
    });
    assert.equal(denied.error.code, "E_CONFIG");
  }
  assert.equal((await retry(local,false)).ok, true);
  assert.equal((await retry(remote,false,"separate-mock-value")).ok, true);
  assert.deepEqual(seen, ["local","separate-mock-value"]);
  const log = fs.readFileSync(LOG_FILE,"utf8");
  assert.equal(log.includes(phrase) || log.includes("separate-mock-value"), false);
  assert.match(log, /"retryKeys":1/);
});

test("gui-main: custom prompt stays out of logs for set, get and list", async t => {
  const value = "private text for translator";
  const key = "translationPrompt";
  t.after(() => handlersStub.__setImpl(null));
  for (const args of [["set",key,value], ["get",key], ["list"]]) {
    const result = args[0] === "list" ? {values:{[key]:{value}}} : {key,value};
    handlersStub.__setImpl(command => Promise.resolve({...okEnvelope(command), ...result}));
    const data = await stub.ipcMain.__invoke("gui:run", null, {command:"config", args, flags:{}, runId:37});
    assert.equal(data.value ?? data.values[key].value, value);
  }
  assert.equal(fs.readFileSync(LOG_FILE, "utf8").includes(value), false);
});

test("gui-main: gui:log-path names the file and gui:open-log reveals it", async () => {
  const file = await stub.ipcMain.__invoke("gui:log-path");
  assert.equal(file, LOG_FILE);
  const result = await stub.ipcMain.__invoke("gui:open-log");
  assert.equal(result.ok, true);
  assert.equal(result.path, LOG_FILE);
  assert.ok(fs.existsSync(LOG_FILE));
  assert.deepEqual(stub.__state().openPathCalls.at(-1), LOG_FILE);
});

test("gui-main: gui:log-tail returns the recent lines of the same log file", async () => {
  const result = await stub.ipcMain.__invoke("gui:log-tail");
  assert.equal(result.ok, true);
  assert.equal(result.path, LOG_FILE);
  assert.ok(Array.isArray(result.lines));
  assert.ok(result.lines.length > 0, "earlier runs wrote log lines");
});

test("gui-main: gui:list-models asks the provider for ids and maps failures", async () => {
  assert.deepEqual(await stub.ipcMain.__invoke("gui:list-models", null, { provider: "mock" }), {
    ok: true, models: ["mock"],
  });
  const bad = await stub.ipcMain.__invoke("gui:list-models", null, { provider: "nope" });
  assert.equal(bad.ok, false);
  assert.equal(bad.error.code, "E_PROVIDER");
});

test("gui-main: gui:project-state reads the dictionary and native state", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-gui-state-"));
  try {
    fs.mkdirSync(path.join(tmp, "yakusha"), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, "yakusha", "dictionary.json"),
      JSON.stringify({ format: "yakusha/1", entries: { k1: { text: "v1" }, k2: { text: "" } } }, null, 2) + "\n",
    );
    fs.writeFileSync(path.join(tmp, "Settings.exe"), "");
    fs.writeFileSync(path.join(tmp, "Game.exe"), "");
    fs.mkdirSync(path.join(tmp, "Folder.exe"));
    fs.mkdirSync(path.join(tmp, "save"), { recursive: true });
    fs.writeFileSync(path.join(tmp, "save", "file0.rmmzsave"), "progress");
    const config = path.join(tmp, "yakusha", "save-paths.json");
    fs.writeFileSync(config, "{broken external save config");
    const beforeConfig = fs.readFileSync(config);
    const state = await stub.ipcMain.__invoke("gui:project-state", null, tmp, "mz");
    assert.deepEqual(state.launchers, ["Game.exe", "Settings.exe"]);
    assert.equal(state.ok, true);
    assert.equal(state.dictionary.total, 2);
    assert.equal(state.dictionary.translated, 1);
    assert.equal(state.native.installed, false);
    assert.deepEqual(fs.readFileSync(config), beforeConfig);
    if (process.platform === "win32") {
      assert.equal(state.shared.unavailable, undefined);
      assert.equal(state.shared.slots, 1);
      assert.equal(state.shared.externals, undefined);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("gui-main: a thrown handler error still answers with one E_INTERNAL envelope", async () => {
  handlersStub.__setImpl(() => Promise.reject(new Error("boom")));
  const envelope = await stub.ipcMain.__invoke("gui:run", null, { command: "scan", args: ["G"], flags: {}, runId: 6 });
  assert.equal(envelope.ok, false);
  assert.equal(envelope.outcome, "error");
  assert.equal(envelope.error.code, "E_INTERNAL");
  assert.match(envelope.error.message, /boom/);
  const result = stub.__state().windows[0].webContents.sent.filter(([channel]) => channel === "gui:result").pop();
  assert.equal(result[1].envelope.error.code, "E_INTERNAL");
  handlersStub.__setImpl(null);
});

test("gui-main: credentials channels round-trip a stored key", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-gui-main-"));
  const previous = process.env.YAKUSHA_CONFIG_DIR;
  process.env.YAKUSHA_CONFIG_DIR = tmp;
  try {
    assert.deepEqual(await stub.ipcMain.__invoke("gui:save-key", null, ""), {
      saved: false,
      reason: "no key or no configuration directory",
    });
    assert.deepEqual(await stub.ipcMain.__invoke("gui:save-key", null, "sk-test"), { saved: true });
    assert.equal(await stub.ipcMain.__invoke("gui:has-key"), true);

    // useStoredKey injects the stored key into the translate flags
    const captured = [];
    let release;
    handlersStub.__setImpl((command, args, opts) => {
      captured.push(opts);
      return new Promise((resolve) => { release = () => resolve(okEnvelope(command)); });
    });
    const run = stub.ipcMain.__invoke("gui:run", null, {
      command: "translate", args: ["G"], flags: {}, runId: 11, useStoredKey: true,
    });
    await settle();
    assert.equal(captured[0].flags["api-key"], "sk-test");
    release();
    await run;
    handlersStub.__setImpl(null);

    assert.deepEqual(await stub.ipcMain.__invoke("gui:clear-key"), { cleared: true });
    assert.equal(await stub.ipcMain.__invoke("gui:has-key"), false);
    const missing = await stub.ipcMain.__invoke("gui:run", null, {
      command: "translate", args: ["G"], flags: {}, runId: 12, useStoredKey: true,
    });
    assert.equal(missing.error.code, "E_CONFIG");
    assert.match(missing.error.message, /cannot be read/);
  } finally {
    if (previous === undefined) delete process.env.YAKUSHA_CONFIG_DIR;
    else process.env.YAKUSHA_CONFIG_DIR = previous;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("gui-main: useStoredKey without a configuration directory is E_CONFIG", async () => {
  const previousDir = process.env.YAKUSHA_CONFIG_DIR;
  const previousAppData = process.env.APPDATA;
  delete process.env.YAKUSHA_CONFIG_DIR;
  delete process.env.APPDATA;
  try {
    const envelope = await stub.ipcMain.__invoke("gui:run", null, {
      command: "translate", args: ["G"], flags: {}, runId: 13, useStoredKey: true,
    });
    assert.equal(envelope.error.code, "E_CONFIG");
    assert.match(envelope.error.message, /no configuration directory is available/);
  } finally {
    if (previousDir !== undefined) process.env.YAKUSHA_CONFIG_DIR = previousDir;
    if (previousAppData !== undefined) process.env.APPDATA = previousAppData;
  }
});

test("gui-main: dictionary channels read and write one entry", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-gui-main-"));
  try {
    const missing = await stub.ipcMain.__invoke("gui:dict-load", null, tmp);
    assert.equal(missing.ok, false);
    assert.equal(missing.error.code, "E_NO_DICTIONARY");

    fs.mkdirSync(path.join(tmp, "yakusha"), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, "yakusha", "dictionary.json"),
      JSON.stringify({ format: "yakusha/1", entries: { k1: { text: "v1", contexts: ["c1"] } } }, null, 2) + "\n",
    );
    const loaded = await stub.ipcMain.__invoke("gui:dict-load", null, tmp);
    assert.equal(loaded.entries.length, 1);
    assert.equal(loaded.entries[0].key, "k1");
    assert.equal(loaded.entries[0].text, "v1");

    const saved = await stub.ipcMain.__invoke("gui:dict-save", null, tmp, "k1", "v2");
    assert.equal(saved.key, "k1");
    assert.equal(saved.translated, 1);
    const reloaded = await stub.ipcMain.__invoke("gui:dict-load", null, tmp);
    assert.equal(reloaded.entries[0].text, "v2");
    assert.equal(reloaded.entries[0].pending, false);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("gui-main: the directory picker remembers the last folder", async () => {
  const state = stub.__state();
  state.dialogResult = { canceled: false, filePaths: ["D:/games/demo"] };
  assert.equal(await stub.ipcMain.__invoke("gui:pick-directory"), "D:/games/demo");
  state.dialogResult = { canceled: false, filePaths: ["D:/games/other"] };
  await stub.ipcMain.__invoke("gui:pick-directory");
  assert.equal(state.dialogCalls.at(-1).defaultPath, "D:/games/demo");
  state.dialogResult = { canceled: true, filePaths: [] };
  assert.equal(await stub.ipcMain.__invoke("gui:pick-directory"), null);
});

test("gui-main: a second instance focuses the existing window", () => {
  const win = stub.__state().windows[0];
  stub.app.__emit("second-instance");
  assert.equal(win.focusCalls, 1);
  win.minimized = true;
  stub.app.__emit("second-instance");
  assert.equal(win.restoreCalls, 1);
  assert.ok(win.focusCalls >= 2);
});

test("gui-main: closing the window cancels a translate run in flight", async () => {
  const captured = [];
  let release;
  handlersStub.__setImpl((command, args, opts) => {
    captured.push(opts);
    return new Promise((resolve) => { release = () => resolve(okEnvelope(command)); });
  });
  const run = stub.ipcMain.__invoke("gui:run", null, { command: "translate", args: ["G"], flags: {}, runId: 21 });
  await settle();
  const quitsBefore = stub.__state().quitCalls;
  stub.app.__emit("window-all-closed");
  assert.equal(captured[0].signal.aborted, true);
  assert.ok(stub.__state().quitCalls > quitsBefore);
  release();
  await run;
  handlersStub.__setImpl(null);
});

test("gui-main: the window reopens at its saved size and writes it back on close", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-gui-window-"));
  const stateFile = path.join(tmp, "window-state.json");
  fs.writeFileSync(stateFile, JSON.stringify({ width: 1400, height: 900, x: 12, y: 24, maximized: true }) + "\n");
  stub.__reset({ lock: true, userDataPath: tmp });
  await import("../gui/main.js?window-state");
  stub.app.__resolveReady();
  await settle();
  const win = stub.__state().windows[0];
  assert.equal(win.opts.width, 1400);
  assert.equal(win.opts.height, 900);
  assert.equal(win.opts.x, 12);
  assert.equal(win.opts.y, 24);
  win.emit("ready-to-show");
  assert.equal(win.maximizeCalls, 1);
  assert.equal(win.showCalls, 1);

  win.bounds = { x: 30, y: 40, width: 1100, height: 760 };
  win.maximized = false;
  win.emit("close");
  assert.deepEqual(JSON.parse(fs.readFileSync(stateFile, "utf8")), {
    width: 1100,
    height: 760,
    x: 30,
    y: 40,
    maximized: false,
  });
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("gui-main: the player can reveal directories but cannot launch files with open-folder", async () => {
  const file = import.meta.filename;
  assert.equal(await stub.ipcMain.__invoke("gui:open-folder", null, file), false);
  assert.equal(await stub.ipcMain.__invoke("gui:open-folder", null, path.dirname(file)), true);
});

test("gui-main: a single translation draft uses the selected engine without a project write", async () => {
  const result = await stub.ipcMain.__invoke("gui:test-provider", null, {
    provider:"mock", entry:{key:"村人"}, engine:"mz", lang:"ja",
  });
  assert.equal(result.reply, "译:村人");
});

test("single draft honors a manual term without reusing the discarded database translation", async () => {
  const root = fs.mkdtempSync(path.join(TEST_CONFIG, "draft-"));
  const dir = path.join(root, "yakusha");
  fs.mkdirSync(dir);
  const file = path.join(dir, "dictionary.json");
  const original = JSON.stringify({format:"yakusha/1", entries:{
    "古都":{text:"旧都", contexts:["MapInfos.json:name"]},
    "港町":{text:"港口", contexts:["MapInfos.json:name"]},
  }});
  fs.writeFileSync(file, original);
  fs.writeFileSync(path.join(dir, "glossary.json"), JSON.stringify({entries:{"港町":"港城"}, locked:["港町"]}));
  const suggest = key => stub.ipcMain.__invoke("gui:test-provider", null, {
    provider:"mock", entry:{key, root}, engine:"mz", lang:"ja",
  });
  assert.equal((await suggest("港町")).reply, "港城");
  assert.equal((await suggest("古都")).reply, "译:古都");
  assert.equal(fs.readFileSync(file, "utf8"), original);
});
