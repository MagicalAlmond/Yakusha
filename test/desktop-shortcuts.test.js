import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {runGuiCommand} from "../gui/handlers.js";
import {
  cleanupDesktopShortcuts,
  readDesktopShortcuts,
  rememberDesktopShortcut,
  setDesktopShortcutTestRoot,
} from "../src/engines/desktop-shortcuts.js";
import {readShortcut, shortPath, writeShortcut} from "./helpers/shortcut-links.js";

const runner = fileURLToPath(new URL("../src/engines/portable-runner.exe", import.meta.url));
const ledgerOf = root => path.join(root, "yakusha", "desktop-shortcuts.json");

function tempBase(t, prefix = "yakusha-shortcuts-") {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  return base;
}

function projectLinks(base, name = "游戏 副本") {
  const root = path.join(base, name);
  const dir = path.join(root, "YakushaPatch");
  const desktop = path.join(base, "桌面 目录");
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(desktop);
  const game = path.join(root, "Game.exe");
  const launcher = path.join(dir, "启动中文版.exe");
  fs.writeFileSync(game, "game-stub");
  fs.writeFileSync(launcher, "launcher-stub");
  return {root, desktop, game, launcher, entryFor: file => ({file, target: launcher, cwd: root, icon: game + ",0"})};
}

function withTestDesktop(t, desktop) {
  setDesktopShortcutTestRoot(desktop);
  t.after(() => setDesktopShortcutTestRoot(null));
}

test("desktop shortcuts: ledger rejects unsafe metadata and writes atomically", {skip: process.platform !== "win32"}, t => {
  const base = tempBase(t);
  const root = path.join(base, "Game");
  const desktop = path.join(base, "Desktop");
  fs.mkdirSync(root);
  fs.mkdirSync(desktop);
  const entry = {
    file: path.join(desktop, "Game - 中文版.lnk"),
    target: path.join(root, "YakushaPatch", "启动中文版.exe"),
    cwd: root,
    icon: path.join(root, "Game.exe") + ",0",
  };
  assert.equal(rememberDesktopShortcut(root, entry), true);
  assert.deepEqual(readDesktopShortcuts(root), [entry]);
  assert.deepEqual(fs.readdirSync(path.join(root, "yakusha")), ["desktop-shortcuts.json"]);
  assert.deepEqual(JSON.parse(fs.readFileSync(ledgerOf(root), "utf8")), {schema: 1, links: [entry]});
  for (const invalid of [
    null,
    {...entry, file: "relative.lnk"},
    {...entry, file: path.join(desktop, "Game.txt")},
    {...entry, file: desktop + path.sep + ".." + path.sep + "outside.lnk"},
    {...entry, file: desktop + path.sep + "." + path.sep + "Game.lnk"},
    {...entry, target: "relative.exe"},
    {...entry, target: root + path.sep + ".." + path.sep + "x.exe"},
    {...entry, cwd: "relative"},
    {...entry, icon: path.join(root, "Game.exe")},
    {...entry, icon: path.join(root, "Game.exe") + ",x"},
    {...entry, file: " " + entry.file},
  ]) {
    assert.throws(() => rememberDesktopShortcut(root, invalid), {code: "E_IO"});
  }
  const file = ledgerOf(root);
  fs.writeFileSync(file, "x".repeat(256 * 1024 + 1));
  assert.deepEqual(readDesktopShortcuts(root), []);
  assert.throws(() => rememberDesktopShortcut(root, entry), {code: "E_IO"});
  fs.writeFileSync(file, "{");
  assert.deepEqual(readDesktopShortcuts(root), []);
  assert.equal(rememberDesktopShortcut(root, entry), true);
  assert.deepEqual(readDesktopShortcuts(root), [entry]);
  fs.unlinkSync(file);
  fs.mkdirSync(file);
  assert.deepEqual(readDesktopShortcuts(root), []);
  assert.throws(() => rememberDesktopShortcut(root, entry), {code: "E_IO"});
  assert.equal(fs.statSync(file).isDirectory(), true);
  fs.rmdirSync(file);
  const outside = path.join(base, "outside");
  const linkedRoot = path.join(base, "LinkedGame");
  fs.mkdirSync(outside);
  fs.mkdirSync(linkedRoot);
  fs.symlinkSync(outside, path.join(linkedRoot, "yakusha"), "junction");
  assert.deepEqual(readDesktopShortcuts(linkedRoot), []);
  assert.throws(() => rememberDesktopShortcut(linkedRoot, {...entry, cwd: linkedRoot}), {code: "E_IO"});
  assert.deepEqual(fs.readdirSync(outside), []);
  assert.equal(rememberDesktopShortcut(root, {...entry, file: path.join(desktop, "Second.lnk")}), true);
  assert.equal(readDesktopShortcuts(root).length, 1);
  assert.equal(fs.readdirSync(path.join(root, "yakusha")).some(name => name.endsWith(".tmp")), false);
  assert.throws(() => rememberDesktopShortcut("relative", entry), {code: "E_IO"});
});

test("desktop shortcuts: cleanup removes only matching regular links and prunes stale rows", {skip: process.platform !== "win32"}, t => {
  const base = tempBase(t);
  const {root, desktop, game, launcher, entryFor} = projectLinks(base);
  const outside = path.join(base, "outside-dir");
  const other = path.join(root, "Other.exe");
  fs.mkdirSync(outside);
  fs.writeFileSync(other, "other");
  const ours = path.join(desktop, "游戏 副本 - 中文版.lnk");
  const target = path.join(desktop, "Target.lnk");
  const changed = path.join(desktop, "Args.lnk");
  const wrongCwd = path.join(desktop, "Cwd.lnk");
  const wrongIcon = path.join(desktop, "Icon.lnk");
  const wrongIconIndex = path.join(desktop, "IconIndex.lnk");
  const corrupt = path.join(desktop, "Corrupt.lnk");
  const directory = path.join(desktop, "Directory.lnk");
  const junction = path.join(desktop, "Junction.lnk");
  const missing = path.join(desktop, "Missing.lnk");
  const unrelated = path.join(desktop, "Unrelated.lnk");
  const hardSource = path.join(desktop, "HardSource.lnk");
  const hard = path.join(desktop, "HardLink.lnk");
  writeShortcut(ours, {target: launcher, cwd: root, iconPath: game});
  writeShortcut(target, {target: game, cwd: root, iconPath: game});
  writeShortcut(changed, {target: launcher, cwd: root, iconPath: game, args: "--keep"});
  writeShortcut(wrongCwd, {target: launcher, cwd: desktop, iconPath: game});
  writeShortcut(wrongIcon, {target: launcher, cwd: root, iconPath: other});
  writeShortcut(wrongIconIndex, {target: launcher, cwd: root, iconPath: game, iconIndex: 1});
  writeShortcut(unrelated, {target: launcher, cwd: root, iconPath: game});
  writeShortcut(hardSource, {target: launcher, cwd: root, iconPath: game});
  fs.linkSync(hardSource, hard);
  fs.writeFileSync(corrupt, "not a shortcut");
  fs.mkdirSync(directory);
  fs.symlinkSync(outside, junction, "junction");
  const files = [target, changed, wrongCwd, wrongIcon, wrongIconIndex, corrupt, unrelated, hardSource, hard];
  const before = new Map(files.map(file => [file, fs.readFileSync(file)]));
  for (const file of [ours, target, changed, wrongCwd, wrongIcon, wrongIconIndex, corrupt, directory, junction, missing, hard]) {
    rememberDesktopShortcut(root, entryFor(file));
  }
  assert.equal(readDesktopShortcuts(root).length, 11);
  assert.deepEqual(cleanupDesktopShortcuts({root}, {testDesktop: desktop}), {removed: 1, kept: 0});
  assert.equal(fs.existsSync(ours), false);
  for (const file of files) assert.ok(fs.readFileSync(file).equals(before.get(file)), file);
  assert.equal(fs.statSync(directory).isDirectory(), true);
  assert.equal(fs.lstatSync(junction).isSymbolicLink(), true);
  assert.equal(fs.readdirSync(outside).length, 0);
  assert.equal(fs.existsSync(ledgerOf(root)), false);
  assert.deepEqual(cleanupDesktopShortcuts({root}, {testDesktop: desktop}), {removed: 0, kept: 0});
});

test("desktop shortcuts: failed removal keeps its ledger row for a retry", {skip: process.platform !== "win32"}, t => {
  const base = tempBase(t);
  const {root, desktop, game, launcher, entryFor} = projectLinks(base);
  const link = path.join(desktop, "游戏 副本 - 中文版.lnk");
  writeShortcut(link, {target: launcher, cwd: root, iconPath: game});
  rememberDesktopShortcut(root, entryFor(link));
  fs.chmodSync(link, 0o444);
  assert.deepEqual(cleanupDesktopShortcuts({root}, {testDesktop: desktop}), {removed: 0, kept: 1});
  assert.equal(fs.existsSync(link), true);
  assert.equal(readDesktopShortcuts(root).length, 1);
  fs.chmodSync(link, 0o666);
  assert.deepEqual(cleanupDesktopShortcuts({root}, {testDesktop: desktop}), {removed: 1, kept: 0});
  assert.equal(fs.existsSync(link), false);
  assert.equal(readDesktopShortcuts(root).length, 0);
});

test("desktop shortcuts: cleanup equals mixed 8.3 short and long paths", {skip: process.platform !== "win32"}, t => {
  const base = tempBase(t, "yakusha-shortcuts83-");
  const longRoot = path.join(base, "yakusha-long-shortcut-project-segment", "移动 后");
  const dir = path.join(longRoot, "YakushaPatch");
  const desktop = path.join(base, "桌面 目录");
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(desktop);
  const game = path.join(longRoot, "Game.exe");
  const launcher = path.join(dir, "启动中文版.exe");
  fs.writeFileSync(game, "game-stub");
  fs.writeFileSync(launcher, "launcher-stub");
  const shortRoot = shortPath(longRoot);
  if (shortRoot.toLowerCase() === longRoot.toLowerCase()) {
    t.skip("8.3 short path aliases are disabled on this volume");
    return;
  }
  const shortGame = path.join(shortRoot, "Game.exe");
  const shortLauncher = path.join(shortRoot, "YakushaPatch", "启动中文版.exe");
  const first = path.join(desktop, "Long record - 中文版.lnk");
  const second = path.join(desktop, "Short record - 中文版.lnk");
  writeShortcut(first, {target: shortLauncher, cwd: shortRoot, iconPath: shortGame});
  writeShortcut(second, {target: launcher, cwd: longRoot, iconPath: game});
  rememberDesktopShortcut(longRoot, {file: first, target: launcher, cwd: longRoot, icon: game + ",0"});
  rememberDesktopShortcut(longRoot, {file: second, target: shortLauncher, cwd: shortRoot, icon: shortGame + ",0"});
  fs.unlinkSync(launcher);
  assert.deepEqual(cleanupDesktopShortcuts({root: longRoot}, {testDesktop: desktop}), {removed: 2, kept: 0});
  assert.equal(fs.existsSync(first), false);
  assert.equal(fs.existsSync(second), false);
  assert.equal(fs.existsSync(ledgerOf(longRoot)), false);
});

test("desktop shortcuts: portable runner --unlink enforces real desktop and --unlink-test injects one", {skip: process.platform !== "win32"}, t => {
  const base = tempBase(t, "yakusha-shortcuts-args-");
  const {root, desktop, game, launcher, entryFor} = projectLinks(base);
  const fake = path.join(desktop, "fake.lnk");
  fs.writeFileSync(fake, "not a shortcut");
  const unlink = args => spawnSync(runner, args, {windowsHide: true, timeout: 15000, encoding: "utf8"});
  assert.equal(unlink(["--unlink"]).status, 2);
  assert.equal(unlink(["--unlink", "relative.lnk", launcher, root, game + ",0"]).status, 2);
  assert.equal(unlink(["--unlink", path.join(desktop, "not-lnk.txt"), launcher, root, game + ",0"]).status, 2);
  assert.equal(unlink(["--unlink", fake, launcher, root, game + ",0"]).status, 3);
  assert.equal(fs.readFileSync(fake, "utf8"), "not a shortcut");
  assert.equal(unlink(["--unlink", fake, launcher, root, "bad-icon"]).status, 2);
  assert.equal(unlink(["--unlink", path.join(desktop, "missing.lnk"), launcher, root, game + ",0"]).status, 3);
  assert.equal(unlink(["--unlink-test"]).status, 2);
  assert.equal(unlink(["--unlink-test", "relative", fake, launcher, root, game + ",0"]).status, 2);
  assert.equal(unlink(["--unlink-test", desktop, path.join(desktop, "not-lnk.txt"), launcher, root, game + ",0"]).status, 2);
  assert.equal(unlink(["--unlink-test", desktop, fake, launcher, root, "bad-icon"]).status, 2);
  assert.equal(unlink(["--unlink-test", desktop, fake, launcher, root, game + ",0"]).status, 3);
  assert.equal(fs.readFileSync(fake, "utf8"), "not a shortcut");
  const matching = path.join(desktop, "matching.lnk");
  const mismatch = path.join(desktop, "mismatch.lnk");
  const missing = path.join(desktop, "missing.lnk");
  writeShortcut(matching, {target: launcher, cwd: root, iconPath: game});
  writeShortcut(mismatch, {target: launcher, cwd: root, iconPath: game, args: "--keep"});
  // Production --unlink does not trust a temporary desktop as the Known Folder.
  assert.equal(unlink(["--unlink", matching, launcher, root, game + ",0"]).status, 3);
  assert.equal(fs.existsSync(matching), true);
  assert.equal(unlink(["--unlink-test", desktop, matching, launcher, root, game + ",0"]).status, 0);
  assert.equal(fs.existsSync(matching), false);
  assert.equal(unlink(["--unlink-test", desktop, mismatch, launcher, root, game + ",0"]).status, 3);
  assert.equal(fs.existsSync(mismatch), true);
  assert.equal(readShortcut(mismatch).arguments, "--keep");
  assert.equal(unlink(["--unlink-test", desktop, missing, launcher, root, game + ",0"]).status, 3);
  const hardSource = path.join(desktop, "hard-source.lnk");
  const hard = path.join(desktop, "hard.lnk");
  writeShortcut(hardSource, {target: launcher, cwd: root, iconPath: game});
  fs.linkSync(hardSource, hard);
  assert.equal(unlink(["--unlink-test", desktop, hard, launcher, root, game + ",0"]).status, 3);
  assert.equal(fs.existsSync(hard), true);
  assert.equal(fs.existsSync(hardSource), true);
  const junctionTarget = path.join(base, "junction-target");
  fs.mkdirSync(junctionTarget);
  const junctionLink = path.join(desktop, "junction.lnk");
  fs.symlinkSync(junctionTarget, junctionLink, "junction");
  assert.equal(unlink(["--unlink-test", desktop, junctionLink, launcher, root, game + ",0"]).status, 3);
  assert.equal(fs.lstatSync(junctionLink).isSymbolicLink(), true);
  const nestedDir = path.join(desktop, "nested");
  fs.mkdirSync(nestedDir);
  const nested = path.join(nestedDir, "nested.lnk");
  writeShortcut(nested, {target: launcher, cwd: root, iconPath: game});
  assert.equal(unlink(["--unlink-test", desktop, nested, launcher, root, game + ",0"]).status, 3);
  assert.equal(fs.existsSync(nested), true);
  rememberDesktopShortcut(root, entryFor(fake));
});

test("desktop shortcuts: default cleanup ignores ledger and environment desktop overrides", {skip: process.platform !== "win32"}, t => {
  const base = tempBase(t, "yakusha-shortcuts-default-");
  const {root, desktop, game, launcher, entryFor} = projectLinks(base);
  const link = path.join(desktop, "Outside.lnk");
  writeShortcut(link, {target: launcher, cwd: root, iconPath: game});
  const ledger = {schema: 1, desktop, testDesktop: desktop, links: [{...entryFor(link), desktop, testDesktop: desktop}]};
  fs.mkdirSync(path.join(root, "yakusha"), {recursive: true});
  fs.writeFileSync(ledgerOf(root), JSON.stringify(ledger));
  const previous = {};
  for (const name of ["YAKUSHA_DESKTOP", "YAKUSHA_DESKTOP_DIR"]) {
    previous[name] = process.env[name];
    process.env[name] = desktop;
  }
  t.after(() => {
    setDesktopShortcutTestRoot(null);
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
  setDesktopShortcutTestRoot(null);
  assert.deepEqual(cleanupDesktopShortcuts({root}), {removed: 0, kept: 0});
  assert.equal(fs.existsSync(link), true);
  assert.equal(fs.existsSync(ledgerOf(root)), false);
  assert.deepEqual(readDesktopShortcuts(root), []);
});

test("desktop shortcuts: injected desktop only removes direct children and preserves other paths", {skip: process.platform !== "win32"}, t => {
  const base = tempBase(t, "yakusha-shortcuts-boundary-");
  const {root, desktop, game, launcher, entryFor} = projectLinks(base);
  const outside = path.join(base, "outside");
  const adjacent = path.join(base, "桌面 目录-other");
  const adjacent2 = path.join(base, "桌面 目录2");
  const nested = path.join(desktop, "nested");
  const junctionTarget = path.join(base, "junction-target");
  for (const dir of [outside, adjacent, adjacent2, nested, junctionTarget]) fs.mkdirSync(dir);
  const linkedDir = path.join(desktop, "linked-dir");
  fs.symlinkSync(junctionTarget, linkedDir, "junction");
  const direct = path.join(desktop, "Direct.lnk");
  const outsideLink = path.join(outside, "Outside.lnk");
  const adjacentLink = path.join(adjacent, "Adjacent.lnk");
  const adjacentLink2 = path.join(adjacent2, "Adjacent2.lnk");
  const nestedLink = path.join(nested, "Nested.lnk");
  const linkedTargetLink = path.join(junctionTarget, "Linked.lnk");
  const linkedPath = path.join(linkedDir, "Linked.lnk");
  const hardSource = path.join(desktop, "HardSource.lnk");
  const hardLink = path.join(desktop, "HardLink.lnk");
  for (const file of [direct, outsideLink, adjacentLink, adjacentLink2, nestedLink, linkedTargetLink]) {
    writeShortcut(file, {target: launcher, cwd: root, iconPath: game});
  }
  writeShortcut(hardSource, {target: launcher, cwd: root, iconPath: game});
  fs.linkSync(hardSource, hardLink);
  for (const file of [direct, outsideLink, adjacentLink, adjacentLink2, nestedLink, linkedPath, hardLink]) {
    rememberDesktopShortcut(root, entryFor(file));
  }
  assert.deepEqual(cleanupDesktopShortcuts({root}, {testDesktop: desktop}), {removed: 1, kept: 0});
  assert.equal(fs.existsSync(direct), false);
  for (const file of [outsideLink, adjacentLink, adjacentLink2, nestedLink, linkedTargetLink, linkedPath, hardSource, hardLink]) {
    assert.equal(fs.existsSync(file), true, file);
  }
  assert.equal(readDesktopShortcuts(root).length, 0);
  assert.equal(fs.existsSync(ledgerOf(root)), false);
});

test("desktop shortcuts: tampered ledger traversal entries cannot delete outside files", {skip: process.platform !== "win32"}, t => {
  const base = tempBase(t, "yakusha-shortcuts-traversal-");
  const {root, desktop, game, launcher, entryFor} = projectLinks(base);
  const outside = path.join(base, "outside");
  fs.mkdirSync(outside);
  const direct = path.join(desktop, "Direct.lnk");
  const outsideLink = path.join(outside, "Outside.lnk");
  writeShortcut(direct, {target: launcher, cwd: root, iconPath: game});
  writeShortcut(outsideLink, {target: launcher, cwd: root, iconPath: game});
  fs.mkdirSync(path.join(root, "yakusha"), {recursive: true});
  const traversal = desktop + path.sep + ".." + path.sep + "outside" + path.sep + "Outside.lnk";
  const ledger = {
    schema: 1,
    desktop,
    testDesktop: desktop,
    links: [
      {...entryFor(direct), desktop, testDesktop: desktop},
      {...entryFor(outsideLink), file: traversal, desktop, testDesktop: desktop},
    ],
  };
  fs.writeFileSync(ledgerOf(root), JSON.stringify(ledger));
  assert.deepEqual(readDesktopShortcuts(root).map(entry => entry.file), [direct]);
  assert.deepEqual(cleanupDesktopShortcuts({root}, {testDesktop: desktop}), {removed: 1, kept: 0});
  assert.equal(fs.existsSync(direct), false);
  assert.equal(fs.existsSync(outsideLink), true);
  assert.equal(fs.existsSync(ledgerOf(root)), false);
});

test("desktop shortcuts: redirected desktop, long names, case and 8.3 aliases resolve to one desktop", {skip: process.platform !== "win32"}, t => {
  const base = tempBase(t, "yakusha-shortcuts-redirect-");
  const root = path.join(base, "Game");
  const dir = path.join(root, "YakushaPatch");
  const actualDesktop = path.join(base, "用户 desktop long-folder-name-for-short-alias 中文 空格");
  const redirected = path.join(base, "Redirected Desktop");
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(actualDesktop);
  fs.symlinkSync(actualDesktop, redirected, "junction");
  const game = path.join(root, "Game.exe");
  const launcher = path.join(dir, "启动中文版.exe");
  fs.writeFileSync(game, "game-stub");
  fs.writeFileSync(launcher, "launcher-stub");
  const entryFor = file => ({file, target: launcher, cwd: root, icon: game + ",0"});

  const redirectedLink = path.join(actualDesktop, "Redirected 中文.lnk");
  writeShortcut(redirectedLink, {target: launcher, cwd: root, iconPath: game});
  rememberDesktopShortcut(root, entryFor(path.join(redirected, "Redirected 中文.lnk")));
  assert.deepEqual(cleanupDesktopShortcuts({root}, {testDesktop: redirected}), {removed: 1, kept: 0});
  assert.equal(fs.existsSync(redirectedLink), false);

  const longLink = path.join(actualDesktop, "Long Case.lnk");
  writeShortcut(longLink, {target: launcher, cwd: root, iconPath: game});
  rememberDesktopShortcut(root, entryFor(longLink));
  const upperDesktop = actualDesktop.toUpperCase();
  assert.deepEqual(cleanupDesktopShortcuts({root}, {testDesktop: upperDesktop}), {removed: 1, kept: 0});
  assert.equal(fs.existsSync(longLink), false);

  const shortDesktop = shortPath(actualDesktop);
  if (shortDesktop.toLowerCase() !== actualDesktop.toLowerCase()) {
    const aliasLink = path.join(actualDesktop, "Alias Case.lnk");
    writeShortcut(aliasLink, {target: launcher, cwd: root, iconPath: game});
    rememberDesktopShortcut(root, entryFor(path.join(shortDesktop, "ALIAS CASE.LNK")));
    assert.deepEqual(cleanupDesktopShortcuts({root}, {testDesktop: shortDesktop}), {removed: 1, kept: 0});
    assert.equal(fs.existsSync(aliasLink), false);
  }
});

for (const engine of ["mv", "mz"]) {
  test("desktop shortcuts: " + engine + " local dual uninstall cleans verified links after dry-run", {skip: process.platform !== "win32"}, async t => {
    const base = tempBase(t, "yakusha-shortcuts-" + engine + "-");
    const root = path.join(base, "游戏 副本");
    fs.cpSync(fileURLToPath(new URL("./fixtures/mini-" + engine, import.meta.url)), root, {recursive: true, filter: () => true});
    fs.writeFileSync(path.join(root, "Game.exe"), "game-stub");
    const cmd = (name, flags = {}) => runGuiCommand(name, [root], {flags});
    assert.ok((await cmd("extract")).ok);
    assert.ok((await cmd("translate", {provider: "mock"})).ok);
    const installed = await cmd("install", {dual: true});
    assert.ok(installed.ok, installed.error?.message);
    const desktop = path.join(base, "桌面 目录");
    fs.mkdirSync(desktop);
    withTestDesktop(t, desktop);
    const launcher = path.join(root, "启动中文版.exe");
    const game = path.join(root, "Game.exe");
    const ours = path.join(desktop, "游戏 副本 - 中文版.lnk");
    const changed = path.join(desktop, "Changed.lnk");
    writeShortcut(ours, {target: launcher, cwd: root, iconPath: game});
    writeShortcut(changed, {target: launcher, cwd: root, iconPath: game, args: "--keep"});
    rememberDesktopShortcut(root, {file: ours, target: launcher, cwd: root, icon: game + ",0"});
    rememberDesktopShortcut(root, {file: changed, target: launcher, cwd: root, icon: game + ",0"});
    const dry = await cmd("uninstall", {"dry-run": true});
    assert.ok(dry.ok, dry.error?.message);
    assert.equal(fs.existsSync(ours), true);
    assert.equal(fs.existsSync(launcher), true);
    assert.equal(readDesktopShortcuts(root).length, 2);
    const result = await cmd("uninstall");
    assert.ok(result.ok, result.error?.message);
    assert.equal(result.removed, true);
    assert.equal(fs.existsSync(ours), false);
    assert.equal(fs.existsSync(changed), true);
    assert.equal(fs.existsSync(launcher), false);
    assert.equal(fs.existsSync(ledgerOf(root)), false);
    const again = await cmd("uninstall");
    assert.ok(again.ok, again.error?.message);
    assert.equal(fs.existsSync(changed), true);
    assert.equal(fs.existsSync(ledgerOf(root)), false);
  });
}

test("desktop shortcuts: MZ uninstall succeeds when shortcut cleanup fails and retries", {skip: process.platform !== "win32"}, async t => {
  const base = tempBase(t, "yakusha-shortcuts-fail-");
  const root = path.join(base, "游戏 副本");
  fs.cpSync(fileURLToPath(new URL("./fixtures/mini-mz", import.meta.url)), root, {recursive: true, filter: () => true});
  fs.writeFileSync(path.join(root, "Game.exe"), "game-stub");
  const cmd = (name, flags = {}) => runGuiCommand(name, [root], {flags});
  assert.ok((await cmd("extract")).ok);
  assert.ok((await cmd("translate", {provider: "mock"})).ok);
  assert.ok((await cmd("install", {dual: true})).ok);
  const desktop = path.join(base, "桌面 目录");
  fs.mkdirSync(desktop);
  withTestDesktop(t, desktop);
  const launcher = path.join(root, "启动中文版.exe");
  const game = path.join(root, "Game.exe");
  const link = path.join(desktop, "游戏 副本 - 中文版.lnk");
  writeShortcut(link, {target: launcher, cwd: root, iconPath: game});
  rememberDesktopShortcut(root, {file: link, target: launcher, cwd: root, icon: game + ",0"});
  fs.chmodSync(link, 0o444);
  const out = await cmd("uninstall");
  assert.ok(out.ok, out.error?.message);
  assert.equal(out.removed, true);
  assert.equal(fs.existsSync(launcher), false);
  assert.equal(fs.existsSync(link), true);
  assert.equal(readDesktopShortcuts(root).length, 1);
  fs.chmodSync(link, 0o666);
  assert.deepEqual(cleanupDesktopShortcuts({root}), {removed: 1, kept: 0});
  assert.equal(fs.existsSync(link), false);
  assert.equal(fs.existsSync(ledgerOf(root)), false);
});
