#!/usr/bin/env node
/**
 * Region-launch acceptance for an isolated real game copy.
 * It never calls a translation provider. By default it checks the installed
 * delivery layer and the actionable missing-Locale-Emulator path. Pass
 * --run to actually launch the selected executable through Locale Emulator.
 */
import { execFileSync, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { openKrkrProject } from "../src/engines/krkr/project.js";
import { loadImageOverrides } from "../src/engines/krkr/assets.js";
import { readKrkrImage } from "../src/engines/krkr/ocr.js";
import { comparePngImages } from "../src/engines/krkr/visual.js";

const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(?:[A-Za-z]:)/, "")));
const BIN = path.join(ROOT, "bin", "yakusha.js");
const args = process.argv.slice(2);
let dir = "";
let exe = "game.exe";
let localePath = "";
let run = false;
let rollback = false;
let visual = false;
let windowTimeout = 15000;
let settleMs = 3000;
let screenshot = "";
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === "--dir") dir = args[++i] || "";
  else if (args[i] === "--exe") exe = args[++i] || exe;
  else if (args[i] === "--locale-path") localePath = args[++i] || "";
  else if (args[i] === "--run") run = true;
  else if (args[i] === "--rollback") rollback = true;
  else if (args[i] === "--visual") visual = true;
  else if (args[i] === "--screenshot") screenshot = args[++i] || "";
  else if (args[i] === "--window-timeout") windowTimeout = Math.max(1000, Number(args[++i]) || windowTimeout);
  else if (args[i] === "--settle-ms") settleMs = Math.max(0, Number(args[++i]) || settleMs);
  else if (args[i] === "--help" || args[i] === "-h") {
    console.log("Usage: node tools/region-acceptance.mjs --dir <isolated-game-copy> [--exe game.exe] [--locale-path LEProc.exe] [--run] [--visual] [--screenshot file.png] [--window-timeout ms] [--settle-ms ms] [--rollback]");
    process.exit(0);
  } else throw new Error("unknown argument: " + args[i]);
}
if (!dir) throw new Error("--dir is required");
const env = { ...process.env };
delete env.YAKUSHA_API_KEY;
delete env.OPENAI_API_KEY;
function cli(extra, customEnv = env) {
  const result = spawnSync(process.execPath, [BIN, ...extra, "--json"], { encoding: "utf8", env: customEnv, windowsHide: true });
  const text = (result.stdout || "").trim().split(/\r?\n/).filter(Boolean).at(-1) || "{}";
  let body;
  try { body = JSON.parse(text); } catch { body = { ok: false, error: { code: "E_OUTPUT", message: text } }; }
  return { code: result.status ?? 1, body };
}
const root = path.resolve(dir);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function processRows(name) {
  if (process.platform !== "win32") return [];
  const safe = String(name).replace(/[^A-Za-z0-9_.-]/g, "");
  if (!safe) return [];
  const script = "$OutputEncoding=New-Object System.Text.UTF8Encoding; [Console]::OutputEncoding=New-Object System.Text.UTF8Encoding; $rows=@(Get-Process -Name '" + safe.replace(/'/g, "''") + "' -ErrorAction SilentlyContinue | ForEach-Object { [pscustomobject]@{ pid=$_.Id; title=$_.MainWindowTitle; handle=[Int64]$_.MainWindowHandle } }); $rows | ConvertTo-Json -Compress";
  try {
    const text = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { encoding: "utf8", windowsHide: true }).trim();
    if (!text) return [];
    const rows = JSON.parse(text);
    return Array.isArray(rows) ? rows : [rows];
  } catch { return []; }
}
async function waitForWindow(name, beforePids) {
  const deadline = Date.now() + windowTimeout;
  let last = [];
  while (Date.now() < deadline) {
    last = processRows(name).filter((row) => !beforePids.has(Number(row.pid)));
    const windowed = last.find((row) => Number(row.handle) > 0 || String(row.title || "").trim());
    if (windowed) return { processFound: true, windowFound: true, pid: Number(windowed.pid), title: String(windowed.title || ""), handle: Number(windowed.handle || 0), rows: last };
    if (last.length) return { processFound: true, windowFound: false, pid: Number(last[0].pid), title: "", handle: 0, rows: last };
    await wait(250);
  }
  return { processFound: false, windowFound: false, pid: null, title: "", handle: 0, rows: last };
}
function deliveryPaths(rootDir) {
  const out = [];
  const add = (file) => { if (fs.existsSync(file)) out.push(file); };
  add(path.join(rootDir, "js", "plugins", "YAKUSHA_Translator.js"));
  add(path.join(rootDir, "game", "yakusha_translation.rpy"));
  add(path.join(rootDir, "yakusha", "krkr-patch.json"));
  try { for (const name of fs.readdirSync(rootDir)) if (/^patch\d*\.xp3$/i.test(name)) add(path.join(rootDir, name)); } catch { /* optional */ }
  const data = path.join(rootDir, "data");
  try { for (const name of fs.readdirSync(data)) if (/^patch\d*\.xp3$/i.test(name)) add(path.join(data, name)); } catch { /* engine has no data directory */ }
  const native = path.join(rootDir, "yakusha", "native");
  if (fs.existsSync(native)) out.push(native);
  return out;
}
function originalPaths(rootDir) {
  const out = [];
  const add = (file) => { if (fs.existsSync(file) && fs.statSync(file).isFile()) out.push(file); };
  add(path.join(rootDir, "js", "plugins.js"));
  for (const base of [rootDir, path.join(rootDir, "data")]) {
    try { for (const name of fs.readdirSync(base)) if (/\.xp3$/i.test(name) && !/^patch\d*\.xp3$/i.test(name)) add(path.join(base, name)); } catch { /* optional */ }
  }
  return [...new Set(out)];
}
function digest(file) {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(file));
  return { file, bytes: fs.statSync(file).size, sha256: hash.digest("hex") };
}
function snapshotOriginals(rootDir) { return originalPaths(rootDir).map(digest); }
function originalsIntact(snapshot) {
  return snapshot.every((item) => fs.existsSync(item.file) && fs.statSync(item.file).size === item.bytes && digest(item.file).sha256 === item.sha256);
}
function inspectVisualOverrides(rootDir) {
  const project = openKrkrProject(rootDir);
  const loaded = loadImageOverrides(project);
  if (loaded.problems.length) throw new Error("image override configuration is invalid: " + loaded.problems[0]);
  if (!loaded.entries.length) throw new Error("--visual requires at least one configured image override");
  return loaded.entries.map((entry) => {
    const source = readKrkrImage(project, entry.source);
    const replacement = fs.readFileSync(entry.replacement);
    return { source: entry.source, replacementPath: entry.replacement, ...comparePngImages(source.data, replacement) };
  });
}
function terminateProcess(pid) {
  if (process.platform !== "win32" || !pid) return false;
  try { execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore", windowsHide: true }); return true; } catch { return false; }
}
function captureWindow(pid, target) {
  if (process.platform !== "win32") return { ok: false, error: "window capture is only supported on Windows" };
  const output = path.resolve(target);
  const helper = path.join(ROOT, "tools", "window-capture.ps1");
  const result = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", helper, "-TargetPid", String(pid), "-Out", output], { encoding: "utf8", windowsHide: true });
  const line = (result.stdout || "").trim().split(/\r?\n/).filter(Boolean).at(-1) || "";
  if (result.status !== 0) return { ok: false, error: (result.stderr || line || "window capture failed").trim() };
  try { return { ok: true, ...JSON.parse(line) }; }
  catch { return { ok: false, error: "window capture returned invalid metadata" }; }
}
const doctor = cli(["doctor", dir]);
if (!doctor.body.ok) throw new Error("doctor failed: " + JSON.stringify(doctor.body.error));
const missing = cli(["launch", dir, "--exe", exe, "--locale", "japanese"], { ...env, PATH: "" });
if (missing.body.ok || missing.body.error?.code !== "E_LOCALE") throw new Error("missing Locale Emulator path was not actionable: " + JSON.stringify(missing.body));
const report = { doctor: doctor.body.verdict, dictionary: doctor.body.dictionary?.translated, localeMissing: missing.body.error.code, ran: false, window: null, visual: visual ? inspectVisualOverrides(root) : null, rollback: null };
if (run) {
  const beforePids = new Set(processRows(path.basename(exe, path.extname(exe))).map((row) => Number(row.pid)));
  const launchArgs = ["launch", dir, "--exe", exe, "--locale", "japanese"];
  if (localePath) launchArgs.push("--locale-path", localePath);
  const launched = cli(launchArgs);
  if (!launched.body.ok) throw new Error("Japanese locale launch failed: " + JSON.stringify(launched.body.error));
  report.ran = true;
  report.pid = launched.body.pid;
  report.window = await waitForWindow(path.basename(exe, path.extname(exe)), beforePids);
  if (!report.window.processFound) throw new Error("Locale Emulator reported success, but the game process did not appear within " + windowTimeout + " ms");
  if (!report.window.windowFound) throw new Error("Game process appeared, but no visible game window was found within " + windowTimeout + " ms");
  if (settleMs) await wait(settleMs);
  if (screenshot) {
    const captured = captureWindow(report.window.pid || launched.body.pid, screenshot);
    if (!captured.ok) throw new Error("game window screenshot failed: " + captured.error);
    report.window.screenshot = captured;
    if (!captured.visualReady) throw new Error("game window screenshot is blank or not rendered yet: " + JSON.stringify(captured));
  }
  if (rollback) terminateProcess(report.window.pid || launched.body.pid);
}
if (rollback) {
  const originals = snapshotOriginals(root);
  const beforeDelivery = deliveryPaths(root);
  const removed = cli(["uninstall", root]);
  if (!removed.body.ok) throw new Error("uninstall failed during rollback: " + JSON.stringify(removed.body.error));
  const afterDoctor = cli(["doctor", root]);
  if (!afterDoctor.body.ok) throw new Error("doctor failed after rollback: " + JSON.stringify(afterDoctor.body.error));
  const remaining = deliveryPaths(root);
  report.rollback = {
    requested: true,
    removed: removed.body.removed === true,
    beforeDelivery: beforeDelivery.map((item) => path.relative(root, item)),
    remainingDelivery: remaining.map((item) => path.relative(root, item)),
    doctor: afterDoctor.body.verdict,
    originalsIntact: originalsIntact(originals),
  };
  if (remaining.length || !report.rollback.originalsIntact || afterDoctor.body.verdict === "ready") throw new Error("rollback verification failed: " + JSON.stringify(report.rollback));
}
console.log(JSON.stringify({ schema: 1, ok: true, command: "region-acceptance", root, localePath: localePath || null, ...report }));
