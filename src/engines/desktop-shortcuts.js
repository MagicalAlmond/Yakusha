// Remember desktop shortcuts created by the local dual-entry GUI and remove
// only links that still match the recorded launcher, working directory and
// icon when the local install is uninstalled. Never follow links or scan the
// desktop for unrelated files.
import fs from "node:fs";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {writeFileAtomic} from "../core/atomic.js";
import {assertInsideRoot} from "../core/paths.js";

const LEDGER = "desktop-shortcuts.json";
const MAX_LEDGER_BYTES = 256 * 1024;
const MAX_ENTRIES = 512;
const runner = fileURLToPath(new URL("./portable-runner.exe", import.meta.url));

function fail(message) {
  throw Object.assign(new Error(message), {code: "E_IO"});
}

function ledgerPath(root) {
  return path.join(root, "yakusha", LEDGER);
}

function checkRoot(root) {
  if (typeof root !== "string" || !path.isAbsolute(root)) fail("项目目录无效。");
  let stat;
  try {
    stat = fs.lstatSync(root);
  } catch {
    fail("项目目录不存在。");
  }
  if (!stat.isDirectory() || stat.isSymbolicLink()) fail("项目目录不是普通目录。");
}

function checkHome(root, create = false) {
  checkRoot(root);
  const home = path.join(root, "yakusha");
  assertInsideRoot({root}, home);
  let stat = fs.lstatSync(home, {throwIfNoEntry: false});
  if (!stat && create) {
    try {
      fs.mkdirSync(home);
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
    stat = fs.lstatSync(home, {throwIfNoEntry: false});
  }
  if (!stat) return null;
  if (!stat.isDirectory() || stat.isSymbolicLink()) fail("yakusha 目录不是普通目录。");
  return home;
}

function normalizeEntry(entry) {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
  const {file, target, cwd, icon} = entry;
  if ([file, target, cwd, icon].some(value => typeof value !== "string" || !value ||
      value.trim() !== value || value.includes("\0"))) return null;
  if (!path.isAbsolute(file) || !/\.lnk$/i.test(file)) return null;
  if (!path.isAbsolute(target) || !path.isAbsolute(cwd)) return null;
  const match = /^(.+),(\d+)$/.exec(icon);
  if (!match || !path.isAbsolute(match[1])) return null;
  const traversal = /(?:^|[\\/])\.\.?(?:[\\/]|$)/;
  if ([file, target, cwd, match[1]].some(value => traversal.test(value))) return null;
  return {file, target, cwd, icon};
}

function sorted(entries) {
  return [...new Map(entries.map(entry => [entry.file.toLowerCase(), entry])).values()]
    .sort((a, b) => (a.file === b.file ? 0 : a.file < b.file ? -1 : 1));
}

function assertLedgerFile(file) {
  const stat = fs.lstatSync(file, {throwIfNoEntry: false});
  if (stat && (!stat.isFile() || stat.isSymbolicLink())) fail("快捷方式记录不是普通文件。");
  return stat;
}

export function readDesktopShortcuts(root) {
  try {
    checkRoot(root);
    if (!checkHome(root)) return [];
    const file = ledgerPath(root);
    assertInsideRoot({root}, file);
    const stat = assertLedgerFile(file);
    if (!stat) return [];
    if (stat.size > MAX_LEDGER_BYTES) return [];
    if (stat.nlink !== 1) return [];
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!data || typeof data !== "object" || data.schema !== 1 ||
        !Array.isArray(data.links) || data.links.length > MAX_ENTRIES) return [];
    return sorted(data.links.map(normalizeEntry).filter(Boolean));
  } catch {
    return [];
  }
}

function writeLedger(root, entries) {
  const file = ledgerPath(root);
  assertInsideRoot({root}, file);
  if (!entries.length) {
    const home = checkHome(root);
    if (!home) return;
    const stat = assertLedgerFile(file);
    if (!stat) return;
    fs.unlinkSync(file);
    return;
  }
  checkHome(root, true);
  const stat = assertLedgerFile(file);
  if (stat && stat.size > MAX_LEDGER_BYTES) fail("快捷方式记录过大。");
  const text = JSON.stringify({schema: 1, links: sorted(entries)}, null, 2) + "\n";
  if (Buffer.byteLength(text) > MAX_LEDGER_BYTES) fail("快捷方式记录过大。");
  writeFileAtomic(file, text);
}

export function rememberDesktopShortcut(root, entry) {
  if (process.platform !== "win32") return false;
  checkRoot(root);
  const normalized = normalizeEntry(entry);
  if (!normalized) fail("快捷方式记录无效。");
  checkHome(root, true);
  const file = ledgerPath(root);
  assertInsideRoot({root}, file);
  const existing = assertLedgerFile(file);
  if (existing && existing.size > MAX_LEDGER_BYTES) fail("快捷方式记录过大。");
  const links = readDesktopShortcuts(root)
    .filter(item => item.file.toLowerCase() !== normalized.file.toLowerCase());
  links.push(normalized);
  if (links.length > MAX_ENTRIES) fail("快捷方式记录过多。");
  writeLedger(root, links);
  return true;
}

// Test-only desktop injection. Production uninstall passes no override and
// the runner resolves the current user's Desktop Known Folder itself; neither
// ledger entries nor environment variables can set or bypass this root.
let testDesktopRoot = null;

export function setDesktopShortcutTestRoot(root) {
  if (root === null || root === undefined) {
    testDesktopRoot = null;
    return;
  }
  if (typeof root !== "string" || !path.isAbsolute(root)) fail("Invalid test desktop directory.");
  testDesktopRoot = root;
}

function desktopForTest(options) {
  if (options && Object.hasOwn(options, "testDesktop")) {
    const value = options.testDesktop;
    if (value === null || value === undefined) return testDesktopRoot;
    if (typeof value !== "string" || !path.isAbsolute(value)) fail("Invalid test desktop directory.");
    return value;
  }
  return testDesktopRoot;
}

export function cleanupDesktopShortcuts(project, options) {
  if (process.platform !== "win32" || !project || typeof project.root !== "string") {
    return {removed: 0, kept: 0};
  }
  const root = project.root;
  const entries = readDesktopShortcuts(root);
  if (!entries.length) return {removed: 0, kept: 0};
  const testDesktop = desktopForTest(options);
  const kept = [];
  let removed = 0;
  for (const entry of entries) {
    let stat;
    try {
      stat = fs.lstatSync(entry.file);
    } catch (error) {
      if (error && error.code === "ENOENT") continue;
      kept.push(entry);
      continue;
    }
    // Only a plain file shortcut is ours to inspect. Missing, directory,
    // symlink/junction and hard-linked entries are never deleted.
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) continue;
    const args = testDesktop
      ? ["--unlink-test", testDesktop, entry.file, entry.target, entry.cwd, entry.icon]
      : ["--unlink", entry.file, entry.target, entry.cwd, entry.icon];
    const result = spawnSync(runner, args, {
      windowsHide: true,
      timeout: 30000,
      encoding: "utf8",
    });
    if (result.status === 0) removed += 1;
    else if (result.status === 3) continue;
    else kept.push(entry);
  }
  try {
    writeLedger(root, kept);
  } catch {
    // Uninstall must not fail because shortcut cleanup metadata could not be
    // pruned. The successful uninstall is already committed.
  }
  return {removed, kept: kept.length};
}
