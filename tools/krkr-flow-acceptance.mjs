#!/usr/bin/env node
/**
 * Complete player-flow acceptance for an isolated Kirikiri copy.
 *
 * This deliberately uses the mock translation provider. OCR and image review
 * are expected to have produced an approved record and image-overrides.json
 * before this script is run. The script never touches an original game copy.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(?:[A-Za-z]:)/, "")));
const BIN = path.join(ROOT, "bin", "yakusha.js");
const REGION = path.join(ROOT, "tools", "region-acceptance.mjs");
const args = process.argv.slice(2);
let dir = "";
let exe = "game.exe";
let localePath = "";
let screenshot = path.join(".tmp", "krkr-flow.png");
let settleMs = 5000;
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === "--dir") dir = args[++i] || "";
  else if (args[i] === "--exe") exe = args[++i] || exe;
  else if (args[i] === "--locale-path") localePath = args[++i] || "";
  else if (args[i] === "--screenshot") screenshot = args[++i] || screenshot;
  else if (args[i] === "--settle-ms") settleMs = Math.max(0, Number(args[++i]) || settleMs);
  else if (args[i] === "--help" || args[i] === "-h") {
    console.log("Usage: node tools/krkr-flow-acceptance.mjs --dir <isolated-copy> [--exe game.exe] [--locale-path LEProc.exe] [--screenshot file.png] [--settle-ms ms]");
    process.exit(0);
  } else throw new Error("unknown argument: " + args[i]);
}
if (!dir) throw new Error("--dir is required");
const root = path.resolve(dir);
const env = { ...process.env };
delete env.YAKUSHA_API_KEY;
delete env.OPENAI_API_KEY;
function invoke(command, extra = []) {
  const result = spawnSync(process.execPath, [BIN, command, root, ...extra, "--json"], { encoding: "utf8", env, windowsHide: true });
  const line = (result.stdout || "").trim().split(/\r?\n/).filter(Boolean).at(-1) || "{}";
  let body;
  try { body = JSON.parse(line); } catch { body = { ok: false, error: { code: "E_OUTPUT", message: line } }; }
  if (result.status !== 0 || body.ok !== true) throw new Error(command + " failed: " + JSON.stringify(body.error || body));
  return body;
}
function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return fallback; }
}
function requireFile(file, message) {
  if (!fs.existsSync(file)) throw new Error(message + ": " + file);
}

const scan = invoke("scan");
const extracted = invoke("extract");
const translated = invoke("translate", ["--provider", "mock", "--translation-mode", "simple"]);
const verified = invoke("verify");
const images = invoke("images");
const installed = invoke("install");
const dictionary = readJson(path.join(root, "yakusha", "dictionary.json"), {});
const ocrResults = readJson(path.join(root, "yakusha", "ocr-results.json"), []);
const overrides = readJson(path.join(root, "yakusha", "image-overrides.json"), { entries: [] });
requireFile(path.join(root, "yakusha", "dictionary.json"), "dictionary was not created");
requireFile(path.join(root, "yakusha", "image-overrides.json"), "reviewed image replacement is missing");
if (!Array.isArray(overrides.entries) || overrides.entries.length === 0) throw new Error("image-overrides.json has no approved replacement");
const approvedOcr = Array.isArray(ocrResults) ? ocrResults.filter((row) => row?.review === "approved" && row.translated === true) : [];
const replacementFiles = overrides.entries.map((row) => path.isAbsolute(row.replacement) ? row.replacement : path.join(root, row.replacement));
if (replacementFiles.some((file) => !fs.existsSync(file))) throw new Error("configured replacement image is missing");

const regionArgs = [REGION, "--dir", root, "--exe", exe, "--run", "--visual", "--rollback", "--screenshot", screenshot, "--settle-ms", String(settleMs)];
if (localePath) regionArgs.push("--locale-path", localePath);
const region = spawnSync(process.execPath, regionArgs, { encoding: "utf8", env, windowsHide: true });
const regionLine = (region.stdout || "").trim().split(/\r?\n/).filter(Boolean).at(-1) || "{}";
let launch;
try { launch = JSON.parse(regionLine); } catch { launch = { ok: false, error: { code: "E_OUTPUT", message: regionLine } }; }
if (region.status !== 0 || launch.ok !== true) throw new Error("region launch acceptance failed: " + JSON.stringify(launch.error || launch));
const screenshotInfo = launch.window?.screenshot || {};
const rollback = launch.rollback || {};
const summary = {
  schema: 1,
  ok: true,
  command: "krkr-flow-acceptance",
  stages: {
    scan: scan.ok === true,
    extract: extracted.ok === true,
    translate: translated.ok === true,
    verify: verified.ok === true,
    images: images.ok === true,
    install: installed.ok === true,
    reviewedOcr: Array.isArray(ocrResults) ? ocrResults.filter((row) => row?.review === "approved").length : 0,
    reviewedTranslatedOcr: approvedOcr.length,
    replacements: overrides.entries.length,
    installedAndCaptured: installed.ok === true && screenshotInfo.visualReady === true,
    rolledBack: rollback.removed === true && rollback.doctor === "not-installed" && rollback.originalsIntact === true,
  },
  dictionary: {
    total: dictionary.stats?.total ?? (dictionary.entries ? Object.keys(dictionary.entries).length : 0),
    translated: dictionary.stats?.translated ?? null,
  },
  window: {
    title: launch.window?.title || "",
    width: screenshotInfo.width || 0,
    height: screenshotInfo.height || 0,
    contentRatio: screenshotInfo.contentRatio ?? null,
    visualReady: screenshotInfo.visualReady === true,
    screenshot: screenshotInfo.path || null,
  },
  rollback: launch.rollback,
};
if (!summary.stages.installedAndCaptured || !summary.stages.rolledBack) throw new Error("flow acceptance did not prove rendered startup and rollback");
console.log(JSON.stringify(summary, null, 2));
