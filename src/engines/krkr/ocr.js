/**
 * Optional local OCR support for Kirikiri image assets.
 *
 * OCR is deliberately a candidate-generation step. It never edits an XP3 or
 * turns an uncertain recognition into a replacement image. Tesseract is
 * invoked as an external local executable so
 * Yakusha stays usable without shipping a large OCR model.
 *
 * @module engines/krkr/ocr
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

import { openXp3 } from "./xp3.js";
import { IMAGE } from "./assets.js";
import crypto from "node:crypto";

function coded(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function imageKey(value) {
  return String(value || "").replaceAll("\\", "/").replace(/^\/+/, "").toLowerCase();
}

function tsvCell(value) {
  return String(value || "").replaceAll("\\t", " ").trim();
}

/** Parse Tesseract TSV output into reviewable text segments. */
export function parseTesseractTsv(text) {
  const lines = String(text || "").split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];
  const header = lines[0].split("\t");
  const index = (name) => header.indexOf(name);
  const required = ["level", "left", "top", "width", "height", "conf", "text"];
  if (required.some((name) => index(name) < 0)) return [];
  const rows = [];
  for (const line of lines.slice(1)) {
    const cells = line.split("\t");
    if (Number(cells[index("level")]) !== 5) continue;
    const textValue = tsvCell(cells[index("text")]);
    if (!textValue) continue;
    const confidence = Number(cells[index("conf")]);
    rows.push({
      text: textValue,
      confidence: Number.isFinite(confidence) ? confidence : null,
      box: {
        left: Number(cells[index("left")]) || 0,
        top: Number(cells[index("top")]) || 0,
        width: Number(cells[index("width")]) || 0,
        height: Number(cells[index("height")]) || 0,
      },
    });
  }
  return rows;
}

/** Find a Tesseract executable without changing the user's environment. */
export function resolveOcrExecutable(explicit = "", env = process.env) {
  const requested = String(explicit || env.YAKUSHA_OCR_PATH || "").trim();
  if (requested) {
    if (fs.existsSync(requested) && fs.statSync(requested).isFile()) return requested;
    throw coded("E_OCR", "OCR executable was not found: " + requested);
  }
  const names = process.platform === "win32" ? ["tesseract.exe", "tesseract"] : ["tesseract"];
  for (const dir of String(env.PATH || "").split(path.delimiter).filter(Boolean)) {
    for (const name of names) {
      const candidate = path.join(dir, name);
      try { if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate; } catch { /* keep looking */ }
    }
  }
  throw coded("E_OCR", "Tesseract was not found. Install it or set YAKUSHA_OCR_PATH to tesseract.exe");
}

/** Read one image entry from the original Kirikiri archives. */
export function readKrkrImage(project, source) {
  const wanted = imageKey(source);
  if (!IMAGE.test(String(source || ""))) throw coded("E_OCR_IMAGE", "OCR source must be a PNG, BMP, JPEG or WebP asset");
  let found = null;
  for (const archivePath of project.archives || []) {
    const name = path.basename(archivePath);
    if (/^patch\d*\.xp3$/i.test(name)) continue;
    let archive;
    try { archive = openXp3(archivePath); } catch { continue; }
    const entry = archive.entries.find((item) => imageKey(item.name) === wanted);
    if (entry) {
      if (found) throw coded("E_OCR_IMAGE", "image asset is present in more than one archive: " + source);
      found = { archive: name, name: entry.name, data: entry.read() };
    }
  }
  if (!found) throw coded("E_OCR_IMAGE", "image asset was not found in the original XP3 archives: " + source);
  return found;
}

function extension(name) {
  const ext = path.extname(name).toLowerCase();
  return [".png", ".bmp", ".jpg", ".jpeg", ".webp"].includes(ext) ? ext : ".png";
}

function mimeType(name) {
  const ext = path.extname(name).toLowerCase();
  return ({ ".png": "image/png", ".bmp": "image/bmp", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" })[ext] || "application/octet-stream";
}

function remoteSegment(item) {
  if (!item || typeof item !== "object") return null;
  const text = typeof item.text === "string" ? item.text.trim() : typeof item.value === "string" ? item.value.trim() : "";
  if (!text) return null;
  const box = item.box && typeof item.box === "object" ? item.box : item;
  const number = (key) => Number.isFinite(Number(box[key])) ? Number(box[key]) : 0;
  const confidence = item.confidence === undefined ? item.conf : Number(item.confidence);
  return {
    text,
    confidence: Number.isFinite(Number(confidence)) ? Number(confidence) : null,
    box: { left: number("left"), top: number("top"), width: number("width"), height: number("height") },
  };
}

function remoteRecord(image, responseBody, url, language, psm) {
  const body = responseBody && typeof responseBody === "object" ? responseBody : {};
  const payload = body.result && typeof body.result === "object" ? body.result
    : body.data && typeof body.data === "object" && !Array.isArray(body.data) ? body.data : body;
  const rawSegments = Array.isArray(payload.segments) ? payload.segments : Array.isArray(body.data) ? body.data : [];
  let segments = rawSegments.map(remoteSegment).filter(Boolean);
  const text = typeof payload.text === "string" ? payload.text.trim() : "";
  if (segments.length === 0 && text) segments = [{ text, confidence: Number.isFinite(Number(payload.confidence)) ? Number(payload.confidence) : null, box: { left: 0, top: 0, width: 0, height: 0 } }];
  if (segments.length === 0) throw coded("E_OCR_REMOTE", "remote OCR returned no text segments");
  const confidence = segments.some((item) => Number.isFinite(item.confidence))
    ? segments.reduce((sum, item) => sum + (Number(item.confidence) || 0), 0) / segments.filter((item) => Number.isFinite(item.confidence)).length
    : null;
  return {
    ocrSchema: 1,
    source: image.name,
    archive: image.archive,
    sourceBytes: image.data.length,
    sourceSha256: crypto.createHash("sha256").update(image.data).digest("hex"),
    engine: "remote",
    providerUrl: url,
    language,
    psm,
    text: segments.map((item) => item.text).join(" "),
    confidence: confidence === null ? null : Math.round(confidence * 100) / 100,
    segments,
    review: "required",
    translated: false,
  };
}

/** Run a user-configured JSON OCR service. The key is read from the environment or flag only. */
export async function ocrRemoteKrkrImage(project, source, options = {}) {
  const image = readKrkrImage(project, source);
  const url = String(options.url || options.env?.YAKUSHA_OCR_URL || "").trim().replace(/\/+$/, "");
  if (!url) throw coded("E_OCR_REMOTE", "remote OCR URL is not configured; set ocrUrl or YAKUSHA_OCR_URL");
  let parsed;
  try { parsed = new URL(url); } catch { throw coded("E_OCR_REMOTE", "remote OCR URL must be an absolute http(s) URL"); }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw coded("E_OCR_REMOTE", "remote OCR URL must use http(s) without credentials, query strings or fragments");
  }
  const language = String(options.lang || "jpn").trim() || "jpn";
  const psm = String(options.psm || "6").trim() || "6";
  const apiKey = String(options.apiKey || options.env?.YAKUSHA_OCR_API_KEY || "").trim();
  const fetchImpl = options.fetchImpl || fetch;
  const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : 60000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let response;
    try {
      response = await fetchImpl(url, {
        method: "POST",
        redirect: "error",
        headers: { "content-type": "application/json", accept: "application/json", ...(apiKey ? { authorization: "Bearer " + apiKey } : {}) },
        body: JSON.stringify({
          source: image.name,
          language,
          psm,
          image: { filename: image.name, mimeType: mimeType(image.name), base64: image.data.toString("base64") },
        }),
        signal: controller.signal,
      });
    } catch (error) {
      if (error?.name === "AbortError") throw coded("E_OCR_REMOTE", "remote OCR request timed out");
      throw coded("E_OCR_REMOTE", "remote OCR request failed: " + String(error?.message || error).slice(0, 300));
    }
    const text = await response.text();
    if (!response.ok) throw coded("E_OCR_REMOTE", "remote OCR returned HTTP " + response.status);
    let body;
    try { body = JSON.parse(text); } catch { throw coded("E_OCR_REMOTE", "remote OCR returned invalid JSON"); }
    return remoteRecord(image, body, url, language, psm);
  } finally {
    clearTimeout(timer);
  }
}

/** Run local Tesseract and return an OCR review record. */
export function ocrKrkrImage(project, source, options = {}) {
  const image = readKrkrImage(project, source);
  const executable = resolveOcrExecutable(options.ocrPath, options.env || process.env);
  const lang = String(options.lang || "jpn").trim() || "jpn";
  const psm = String(options.psm || "6").trim() || "6";
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-ocr-"));
  const input = path.join(temp, "source" + extension(image.name));
  fs.writeFileSync(input, image.data);
  try {
    let tsv;
    try {
      const commandArgs = [input, "stdout", "--psm", psm, "-l", lang];
      if (options.tessdataDir) commandArgs.push("--tessdata-dir", String(options.tessdataDir));
      commandArgs.push("tsv");
      tsv = execFileSync(executable, commandArgs, {
        encoding: "utf8",
        windowsHide: true,
        shell: process.platform === "win32" && /\.cmd$/i.test(executable),
        maxBuffer: 4 * 1024 * 1024,
      });
    } catch (error) {
      const detail = String(error?.stderr || error?.message || error).trim().replace(/\s+/g, " ");
      throw coded("E_OCR", "Tesseract failed: " + detail.slice(0, 500));
    }
    const segments = parseTesseractTsv(tsv);
    const confidence = segments.length
      ? segments.reduce((sum, item) => sum + (Number(item.confidence) || 0), 0) / segments.length
      : null;
    return {
      ocrSchema: 1,
      source: image.name,
      archive: image.archive,
      sourceBytes: image.data.length,
      sourceSha256: crypto.createHash("sha256").update(image.data).digest("hex"),
      engine: "tesseract",
      language: lang,
      psm,
      text: segments.map((item) => item.text).join(" "),
      confidence: confidence === null ? null : Math.round(confidence * 100) / 100,
      segments,
      review: "required",
      translated: false,
    };
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

/** Apply human corrections to an OCR record without translating anything. */
export function reviewOcrRecord(record, corrections = []) {
  if (!record || record.ocrSchema !== 1 || !Array.isArray(record.segments)) throw coded("E_OCR_REVIEW", "invalid OCR review record");
  const segments = record.segments.flatMap((segment, index) => {
    const correction = Array.isArray(corrections) ? corrections.find((item) => Number(item?.index) === index) : null;
    const text = correction && typeof correction.text === "string" ? correction.text.trim() : String(segment.text || "").trim();
    // Blank corrections are an explicit way to discard a false-positive OCR
    // segment. This is important for decorative menu art where Tesseract may
    // invent punctuation or isolated glyphs between real words.
    if (correction && (correction.remove === true || text === "")) return [];
    if (!text) throw coded("E_OCR_REVIEW", "reviewed OCR segments cannot be empty");
    return [{ ...segment, text, reviewed: Boolean(correction) }];
  });
  if (segments.length === 0) throw coded("E_OCR_REVIEW", "reviewed OCR must keep at least one segment");
  return {
    ...record,
    text: segments.map((segment) => segment.text).join(" "),
    segments,
    review: "approved",
    reviewedAt: new Date().toISOString(),
    translated: false,
  };
}

export default { parseTesseractTsv, resolveOcrExecutable, readKrkrImage, ocrKrkrImage, ocrRemoteKrkrImage, reviewOcrRecord };
