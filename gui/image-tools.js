/** GUI-only local access for OCR review and Kirikiri image overrides. */
import fs from "node:fs";
import path from "node:path";

import { openKrkrProject } from "../src/engines/krkr/project.js";
import { imageOverridesPath, saveImageOverride } from "../src/engines/krkr/assets.js";
import { reviewOcrRecord } from "../src/engines/krkr/ocr.js";

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

export function readOcrReview(file) {
  const target = path.resolve(String(file || ""));
  if (!fs.existsSync(target)) fail("E_OCR_REVIEW", "OCR review file not found: " + target);
  let record;
  try { record = JSON.parse(fs.readFileSync(target, "utf8")); }
  catch { fail("E_OCR_REVIEW", "OCR review file is not valid JSON: " + target); }
  return { file: target, record };
}

export function writeOcrReview(file, corrections) {
  const loaded = readOcrReview(file);
  const record = reviewOcrRecord(loaded.record, Array.isArray(corrections) ? corrections : []);
  const temp = loaded.file + ".tmp-" + process.pid + "-" + Date.now();
  fs.writeFileSync(temp, JSON.stringify(record, null, 2) + "\n", "utf8");
  fs.renameSync(temp, loaded.file);
  return { file: loaded.file, record, approved: true };
}

export function writeImageOverride(projectRoot, source, replacement, expectedSourceSha256) {
  const project = openKrkrProject(path.resolve(String(projectRoot || "")));
  const result = saveImageOverride(project, source, replacement, { expectedSourceSha256 });
  return { ...result, overrideFile: imageOverridesPath(project) };
}
