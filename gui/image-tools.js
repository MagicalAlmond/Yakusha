/** GUI-only local access for OCR review and Kirikiri image overrides. */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

import { openKrkrProject } from "../src/engines/krkr/project.js";
import { imageOverridesPath, saveImageOverride } from "../src/engines/krkr/assets.js";
import { readKrkrImage, reviewOcrRecord } from "../src/engines/krkr/ocr.js";
import { comparePngImages } from "../src/engines/krkr/visual.js";
import { analyseStrip, renderStrip } from "../src/engines/krkr/buttons.js";

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

export function readOcrReview(file, index = 0) {
  const target = path.resolve(String(file || ""));
  if (!fs.existsSync(target)) fail("E_OCR_REVIEW", "OCR review file not found: " + target);
  let record;
  try { record = JSON.parse(fs.readFileSync(target, "utf8")); }
  catch { fail("E_OCR_REVIEW", "OCR review file is not valid JSON: " + target); }
  if (Array.isArray(record)) {
    const position = Number.isInteger(Number(index)) ? Number(index) : 0;
    if (position < 0 || position >= record.length || !record[position]) fail("E_OCR_REVIEW", "OCR review index is out of range: " + position);
    return { file: target, record: record[position], index: position, total: record.length, collection: true };
  }
  return { file: target, record, index: 0, total: 1, collection: false };
}

export function writeOcrReview(file, corrections, index = 0) {
  const loaded = readOcrReview(file, index);
  const record = reviewOcrRecord(loaded.record, Array.isArray(corrections) ? corrections : []);
  let output = record;
  if (loaded.collection) {
    const rows = JSON.parse(fs.readFileSync(loaded.file, "utf8"));
    rows[loaded.index] = record;
    output = rows;
  }
  const temp = loaded.file + ".tmp-" + process.pid + "-" + Date.now();
  fs.writeFileSync(temp, JSON.stringify(output, null, 2) + "\n", "utf8");
  fs.renameSync(temp, loaded.file);
  return { file: loaded.file, record, index: loaded.index, total: loaded.total, approved: true };
}

export function writeImageOverride(projectRoot, source, replacement, expectedSourceSha256) {
  const project = openKrkrProject(path.resolve(String(projectRoot || "")));
  const result = saveImageOverride(project, source, replacement, { expectedSourceSha256 });
  return { ...result, overrideFile: imageOverridesPath(project) };
}

function approvedRecord(file, index, requireTranslations = false) {
  const loaded = readOcrReview(file, index);
  if (loaded.record.review !== "approved") fail("E_OCR_REVIEW", "review and save this OCR record before applying an image replacement");
  const segments = Array.isArray(loaded.record.segments) ? loaded.record.segments : [];
  if (requireTranslations && (segments.length === 0 || segments.some((segment) => typeof segment?.translation !== "string" || !segment.translation.trim()))) {
    fail("E_OCR_REVIEW", "every approved OCR segment needs a non-empty translation before automatic replacement");
  }
  return loaded;
}

/** Apply a user-provided replacement only after the selected OCR record is approved. */
export function writeReviewedImageOverride(projectRoot, recordFile, replacement, index = 0, options = {}) {
  const loaded = approvedRecord(recordFile, index, options.requireTranslations === true);
  let visual = null;
  if (options.visualCheck === true && /\.png$/i.test(loaded.record.source) && /\.png$/i.test(String(replacement))) {
    const project = openKrkrProject(path.resolve(String(projectRoot || "")));
    const source = readKrkrImage(project, loaded.record.source).data;
    const replacementPath = path.isAbsolute(String(replacement)) ? String(replacement) : path.resolve(path.resolve(String(projectRoot || "")), String(replacement));
    visual = comparePngImages(source, fs.readFileSync(replacementPath));
  }
  const result = writeImageOverride(projectRoot, loaded.record.source, replacement, loaded.record.sourceSha256);
  if (visual) result.visual = visual;
  return { ...result, recordFile: path.resolve(String(recordFile || "")), recordIndex: loaded.index, recordTotal: loaded.total };
}

/** Generate and apply a reviewed PNG produced by the renderer's canvas. */
export function writeGeneratedImageOverride(projectRoot, recordFile, dataUrl, index = 0) {
  const loaded = approvedRecord(recordFile, index);
  const match = /^data:image\/png;base64,([A-Za-z0-9+/=\s]+)$/i.exec(String(dataUrl || "").trim());
  if (!match) fail("E_IMAGE_REPLACEMENT", "generated replacement must be a PNG data URL");
  const data = Buffer.from(match[1].replace(/\s+/g, ""), "base64");
  if (data.length < 33 || data.length > 64 * 1024 * 1024) fail("E_IMAGE_REPLACEMENT", "generated replacement PNG is invalid or too large");
  const root = path.resolve(String(projectRoot || ""));
  const outputDir = path.join(root, "yakusha", "ocr-replacements");
  fs.mkdirSync(outputDir, { recursive: true });
  const name = crypto.createHash("sha256").update(data).digest("hex").slice(0, 24) + ".png";
  const file = path.join(outputDir, name);
  const temp = file + ".tmp-" + process.pid + "-" + Date.now();
  fs.writeFileSync(temp, data);
  fs.renameSync(temp, file);
  try {
    const result = writeReviewedImageOverride(root, recordFile, file, loaded.index, { visualCheck: true, requireTranslations: true });
    return { ...result, generated: file };
  } catch (error) {
    fs.rmSync(file, { force: true });
    throw error;
  }
}

/** Return original image bytes as a data URL for the renderer canvas. */
export function readOcrImage(projectRoot, source, label) {
  const project = openKrkrProject(path.resolve(String(projectRoot || "")));
  const image = readKrkrImage(project, source);
  if (label !== undefined) {
    const strip = analyseStrip(image.data);
    if (!strip) fail("E_IMAGE_VISUAL", "unsupported button layout");
    try { image.data = renderStrip(image.data, strip, label); }
    catch { fail("E_IMAGE_VISUAL", "cannot fit the translated label on all button states"); }
  }
  const ext = path.extname(image.name).toLowerCase();
  const mime = ({ ".png": "image/png", ".bmp": "image/bmp", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" })[ext] || "application/octet-stream";
  return { source: image.name, dataUrl: "data:" + mime + ";base64," + image.data.toString("base64"), bytes: image.data.length };
}
