#!/usr/bin/env node
/**
 * Region-launch acceptance for an isolated real game copy.
 * It never calls a translation provider. By default it checks the installed
 * delivery layer and the actionable missing-Locale-Emulator path. Pass
 * --run to actually launch the selected executable through Locale Emulator.
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import process from "node:process";

const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(?:[A-Za-z]:)/, "")));
const BIN = path.join(ROOT, "bin", "yakusha.js");
const args = process.argv.slice(2);
let dir = "";
let exe = "game.exe";
let localePath = "";
let run = false;
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === "--dir") dir = args[++i] || "";
  else if (args[i] === "--exe") exe = args[++i] || exe;
  else if (args[i] === "--locale-path") localePath = args[++i] || "";
  else if (args[i] === "--run") run = true;
  else if (args[i] === "--help" || args[i] === "-h") {
    console.log("Usage: node tools/region-acceptance.mjs --dir <isolated-game-copy> [--exe game.exe] [--locale-path LEProc.exe] [--run]");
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
const doctor = cli(["doctor", dir]);
if (!doctor.body.ok) throw new Error("doctor failed: " + JSON.stringify(doctor.body.error));
const missing = cli(["launch", dir, "--exe", exe, "--locale", "japanese"], { ...env, PATH: "" });
if (missing.body.ok || missing.body.error?.code !== "E_LOCALE") throw new Error("missing Locale Emulator path was not actionable: " + JSON.stringify(missing.body));
const report = { doctor: doctor.body.verdict, dictionary: doctor.body.dictionary?.translated, localeMissing: missing.body.error.code, ran: false };
if (run) {
  const launchArgs = ["launch", dir, "--exe", exe, "--locale", "japanese"];
  if (localePath) launchArgs.push("--locale-path", localePath);
  const launched = cli(launchArgs);
  if (!launched.body.ok) throw new Error("Japanese locale launch failed: " + JSON.stringify(launched.body.error));
  report.ran = true;
  report.pid = launched.body.pid;
}
console.log(JSON.stringify({ schema: 1, ok: true, command: "region-acceptance", root: path.resolve(dir), localePath: localePath || null, ...report }));
