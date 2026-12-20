#!/usr/bin/env node
/**
 * End-to-end remote OCR acceptance with a local mock service.
 *
 * The fixture is disposable and contains one Kirikiri archive, one script
 * string and one image candidate. The mock service sees the image request and
 * returns deterministic OCR text. The normal mock translation provider then
 * translates both the script and OCR text without using a paid API.
 */

import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import { buildXp3 } from "../src/engines/krkr/xp3writer.js";
import { openXp3 } from "../src/engines/krkr/xp3.js";
import { openKrkrProject } from "../src/engines/krkr/project.js";
import { installPatch, uninstallPatch } from "../src/engines/krkr/patch.js";
import { writeGeneratedImageOverride, writeOcrReview } from "../gui/image-tools.js";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const BIN = path.join(ROOT, "bin", "yakusha.js");
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");

function runCli(args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [BIN, ...args], { cwd: ROOT, env, windowsHide: true });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

function envelope(result) {
  const text = result.stdout.trim();
  if (!text) throw new Error("CLI returned no JSON: " + result.stderr.trim());
  return JSON.parse(text);
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-remote-ocr-acceptance-"));
const archiveDir = path.join(root, "data");
fs.mkdirSync(archiveDir, { recursive: true });
const originalArchive = path.join(archiveDir, "data.xp3");
fs.writeFileSync(originalArchive, buildXp3([
  { name: "graphic/frame/interface/title/title_bt_newgame.png", data: PNG },
  { name: "scenario/title.ks", data: Buffer.from('[image storage="title_bt_newgame"]\nこんにちは\n', "utf8") },
]));

let calls = 0;
let authorized = false;
let requestValid = false;
const server = http.createServer((request, response) => {
  const chunks = [];
  authorized = request.headers.authorization === "Bearer acceptance-key";
  request.on("data", (chunk) => chunks.push(chunk));
  request.on("end", () => {
    try {
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      requestValid = body.image && typeof body.image.base64 === "string" &&
        body.image.mimeType === "image/png" && body.language === "jpn";
    } catch {
      requestValid = false;
    }
    calls += 1;
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ text: "新しいゲーム", confidence: 91 }));
  });
});

try {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const env = { ...process.env, YAKUSHA_OCR_API_KEY: "acceptance-key" };
  const extracted = envelope(await runCli(["extract", root, "--json"], env));
  if (extracted.ok !== true) throw new Error("extract failed");
  const translated = envelope(await runCli([
    "translate", root, "--provider", "mock", "--translation-mode", "ocr",
    "--ocr-provider", "remote", "--ocr-url", "http://127.0.0.1:" + address.port + "/ocr", "--json",
  ], env));
  const sidecarPath = path.join(root, "yakusha", "ocr-results.json");
  const sidecar = JSON.parse(fs.readFileSync(sidecarPath, "utf8"));
  const dictionary = JSON.parse(fs.readFileSync(path.join(root, "yakusha", "dictionary.json"), "utf8"));
  const ocr = translated.ocr || translated.payload?.ocr || {};
  const originalHash = (await import("node:crypto")).createHash("sha256").update(fs.readFileSync(originalArchive)).digest("hex");
  // Simulate the player correcting and approving the remote OCR result, then
  // use the same renderer-produced PNG path as the GUI automatic replacement.
  writeOcrReview(sidecarPath, [{ index: 0, text: "新しいゲーム" }], 0);
  const generatedPng = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4////fwAJ+wP9KobjigAAAABJRU5ErkJggg==";
  const override = writeGeneratedImageOverride(root, sidecarPath, "data:image/png;base64," + generatedPng, 0);
  const replacement = override.generated;
  const project = openKrkrProject(root);
  const installed = installPatch(project, dictionary);
  const patchArchive = openXp3(installed.path);
  const imageMatches = patchArchive.entry("graphic/frame/interface/title/title_bt_newgame.png").read().equals(fs.readFileSync(replacement)) &&
    patchArchive.entry("title_bt_newgame.png").read().equals(fs.readFileSync(replacement));
  const rollback = uninstallPatch(project);
  const restoredHash = (await import("node:crypto")).createHash("sha256").update(fs.readFileSync(originalArchive)).digest("hex");
  const ok = translated.ok === true && calls === 1 && authorized && requestValid &&
    ocr.scanned === 1 && ocr.recognized === 1 && ocr.failed === 0 && ocr.translated === 1 &&
    sidecar.length === 1 && JSON.parse(fs.readFileSync(sidecarPath, "utf8"))[0].review === "approved" &&
    JSON.parse(fs.readFileSync(sidecarPath, "utf8"))[0].segments?.[0]?.translation === "译:新しいゲーム" &&
    dictionary.entries?.["こんにちは"]?.text === "译:こんにちは" &&
    override.entries === 1 && installed.imageEntries === 2 && imageMatches &&
    rollback.removed === true && originalHash === restoredHash;
  const summary = {
    schema: 1,
    ok,
    fixture: "Kirikiri disposable archive",
    calls,
    authorized,
    requestValid,
    plainTextTranslated: dictionary.entries?.["こんにちは"]?.text || null,
    ocr: { scanned: ocr.scanned || 0, recognized: ocr.recognized || 0, translated: ocr.translated || 0 },
    imageReplacement: { configured: override.entries, installed: installed.imageEntries, matches: imageMatches, rootAlias: true, rolledBack: rollback.removed, originalUnchanged: originalHash === restoredHash },
    sidecar: "yakusha/ocr-results.json",
  };
  process.stdout.write(JSON.stringify(summary, null, 2) + "\n");
  if (!ok) process.exitCode = 1;
} finally {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(root, { recursive: true, force: true });
}
