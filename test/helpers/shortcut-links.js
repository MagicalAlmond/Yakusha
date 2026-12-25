// Test helper for creating and reading real Windows .lnk files through the
// Unicode Shell.Application GetLink interface. A small valid shortcut is
// generated once by the shipped launcher, then ShellLink fields are edited and
// saved through COM so tests never depend on the active ANSI code page.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {createHash,randomBytes} from "node:crypto";
import {fileURLToPath} from "node:url";

const runner = fileURLToPath(new URL("../../src/engines/portable-runner.exe", import.meta.url));

const SET_LINK_SCRIPT = String.raw`
$ErrorActionPreference='Stop'
$fields=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($env:LINK_FIELDS)) | ConvertFrom-Json
$shell=New-Object -ComObject Shell.Application
$path=$env:LINK_FILE
$folder=$shell.NameSpace([IO.Path]::GetDirectoryName($path))
$link=$folder.ParseName([IO.Path]::GetFileName($path)).GetLink
if ($null -eq $link) { throw 'shortcut template was not readable' }
$link.Path=[string]$fields.target
$link.WorkingDirectory=[string]$fields.cwd
$link.Arguments=[string]$fields.args
$link.Description=[string]$fields.description
$link.SetIconLocation([string]$fields.iconPath,[int]$fields.iconIndex)
$link.Save()
`;
const READ_LINK_SCRIPT = String.raw`
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.Encoding]::UTF8
$shell=New-Object -ComObject Shell.Application
$path=$env:LINK_FILE
$folder=$shell.NameSpace([IO.Path]::GetDirectoryName($path))
$link=$folder.ParseName([IO.Path]::GetFileName($path)).GetLink
if ($null -eq $link) { throw 'shortcut was not readable' }
$icon=''
$iconIndex=$link.GetIconLocation([ref]$icon)
[pscustomobject]@{target=$link.Path;workingDirectory=$link.WorkingDirectory;arguments=$link.Arguments;iconPath=$icon;iconIndex=$iconIndex} | ConvertTo-Json -Compress
`;
const SHORT_PATH_SCRIPT = String.raw`
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.Encoding]::UTF8
$fso=New-Object -ComObject Scripting.FileSystemObject
$fso.GetFolder($env:LINK_PATH).ShortPath
`;

let template = null;

function sha256(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

function asciiRoot() {
  const candidates = [os.tmpdir(), process.env.SystemRoot ? path.join(process.env.SystemRoot, "Temp") : ""];
  const dir = candidates.find(value => value && /^[\x20-\x7e]+$/.test(value));
  assert.ok(dir, "a pure ASCII scratch directory is required for Shell.Application probes");
  return dir;
}

function runPowerShell(source, env) {
  const encoded = Buffer.from(source, "utf16le").toString("base64");
  return spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", encoded], {
    env: {...process.env, ...env},
    windowsHide: true,
    timeout: 30000,
    encoding: "utf8",
  });
}

function shortcutTemplate() {
  if (template) return template;
  const base = fs.mkdtempSync(path.join(asciiRoot(), "yakusha-link-template-"));
  try {
    const root = path.join(base, "移动 后");
    const pkg = path.join(root, "YakushaPatch");
    const desktop = path.join(base, "Desktop");
    fs.mkdirSync(pkg, {recursive: true});
    fs.mkdirSync(path.join(root, "game"), {recursive: true});
    fs.mkdirSync(desktop);
    const bytes = fs.readFileSync(runner);
    fs.writeFileSync(path.join(pkg, "创建桌面快捷方式.exe"), bytes);
    fs.writeFileSync(path.join(pkg, "启动中文版.exe"), bytes);
    fs.writeFileSync(path.join(pkg, "yakusha_portable.rpy"), "");
    fs.writeFileSync(path.join(root, "Game.exe"), "game-stub");
    const empty = sha256(Buffer.from(""));
    fs.writeFileSync(path.join(pkg, "manifest.json"), JSON.stringify({
      schema: 2, engine: "renpy", exe: "Game.exe", executable: sha256(Buffer.from("game-stub")),
      data: empty, sub: "game", language: "yakusha_chinese", archive: "", hashes: [empty],
    }, null, 2));
    const created = spawnSync(path.join(pkg, "创建桌面快捷方式.exe"), ["--shortcut", desktop], {
      windowsHide: true, timeout: 15000, encoding: "utf8",
    });
    assert.equal(created.status, 0, created.error?.message || created.stderr);
    const link = path.join(desktop, "移动 后 - 中文版.lnk");
    assert.ok(fs.existsSync(link));
    template = fs.readFileSync(link);
    return template;
  } finally {
    fs.rmSync(base, {recursive: true, force: true});
  }
}

export function writeShortcut(file, fields) {
  assert.equal(process.platform, "win32", "Windows shortcuts require win32");
  const request = {
    target: String(fields.target),
    cwd: String(fields.cwd),
    iconPath: String(fields.iconPath || fields.icon),
    iconIndex: Number(fields.iconIndex ?? 0),
    args: String(fields.args ?? ""),
    description: String(fields.description ?? ""),
  };
  const scratch = fs.mkdtempSync(path.join(asciiRoot(), "yakusha-link-edit-"));
  const probe = path.join(scratch, "edit-" + randomBytes(8).toString("hex") + ".lnk");
  try {
    fs.writeFileSync(probe, shortcutTemplate());
    const result = runPowerShell(SET_LINK_SCRIPT, {
      LINK_FILE: probe,
      LINK_FIELDS: Buffer.from(JSON.stringify(request)).toString("base64"),
    });
    assert.equal(result.status, 0, result.error?.message || result.stderr);
    const saved = fs.readFileSync(probe);
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, saved);
  } finally {
    fs.rmSync(scratch, {recursive: true, force: true});
  }
}

export function readShortcut(file) {
  assert.equal(process.platform, "win32", "Windows shortcuts require win32");
  const scratch = fs.mkdtempSync(path.join(asciiRoot(), "yakusha-link-read-"));
  const probe = path.join(scratch, "read-" + randomBytes(8).toString("hex") + ".lnk");
  try {
    fs.copyFileSync(file, probe);
    const result = runPowerShell(READ_LINK_SCRIPT, {LINK_FILE: probe});
    assert.equal(result.status, 0, result.error?.message || result.stderr);
    return JSON.parse(result.stdout.trim());
  } finally {
    fs.rmSync(scratch, {recursive: true, force: true});
  }
}

export function shortPath(dir) {
  assert.equal(process.platform, "win32", "8.3 short paths require win32");
  const result = runPowerShell(SHORT_PATH_SCRIPT, {LINK_PATH: dir});
  assert.equal(result.status, 0, result.error?.message || result.stderr);
  return result.stdout.trim();
}
