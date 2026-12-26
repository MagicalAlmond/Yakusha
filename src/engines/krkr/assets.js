/**
 * Inventory and replacement support for Kirikiri images. Automatic mappings
 * are bound to both files. A manual replacement always takes precedence.
 *
 * @module engines/krkr/assets
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { writeFileAtomic } from "../../core/atomic.js";

import { openXp3 } from "./xp3.js";
import { decodeKs } from "./ks.js";

const hash = data => crypto.createHash("sha256").update(data).digest("hex");
const IMAGE = /\.(?:png|bmp|jpe?g|webp)$/i;
const JAPANESE = /[\u3040-\u30ff\u3400-\u9fff]/;
const OVERRIDES = path.join("yakusha", "image-overrides.json");

function basenameWithoutExtension(value) {
  return path.posix.basename(value).replace(/\.[^.]+$/, "");
}

export function imageDimensions(data, name) {
  try {
    if (/\.png$/i.test(name) && data.length >= 24 && data.toString("latin1", 1, 4) === "PNG") {
      return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
    }
    if (/\.bmp$/i.test(name) && data.length >= 26 && data.toString("latin1", 0, 2) === "BM") {
      return { width: data.readInt32LE(18), height: Math.abs(data.readInt32LE(22)) };
    }
  } catch { /* malformed image dimensions are simply unknown */ }
  return { width: null, height: null };
}

function imageKey(value) {
  return String(value || "").replaceAll("\\", "/").replace(/^\/+/, "").toLowerCase();
}

function referencedStorage(text) {
  const out = [];
  for (const match of text.matchAll(/\[(?:image|button|imagebutton)\b[^\]]*\bstorage\s*=\s*["']([^"']+)["']/gi)) {
    out.push(match[1]);
  }
  return out;
}

function likelyMenu(name) {
  return /(menu|title|config|saveload|backlog|interface|system|button|bt_)/i.test(name);
}

function safeJson(file) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; }
}

function isChildPath(relative) {
  return relative !== "" && relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative);
}

/**
 * Resolve a replacement path strictly inside the game root. Validates the
 * lexical path, realpath of both root and target, every intermediate component
 * (no symlink/junction) and ordinary file status (no hard link or directory).
 * @param {{root:string}} project
 * @param {unknown} raw configured replacement path
 * @returns {{file:string, relative:string, problem?:string}}
 */
function resolveReplacement(project, raw) {
  if (typeof raw !== "string" || !raw.trim()) {
    return { file: "", relative: "", problem: "each image override needs source and replacement" };
  }
  const root = path.resolve(String(project.root || ""));
  const segments = raw.split(/[\\/]+/);
  if (segments.includes("..") || /^[A-Za-z]:(?![\\/])/.test(raw)) {
    return { file: "", relative: "", problem: "replacement path escapes the game directory: " + raw };
  }
  const resolved = path.isAbsolute(raw) ? path.resolve(raw) : path.resolve(root, raw);
  const lexicalRel = path.relative(root, resolved);
  if (!isChildPath(lexicalRel)) {
    return { file: "", relative: "", problem: "replacement path escapes the game directory: " + raw };
  }
  let realRoot, realFile;
  try { realRoot = fs.realpathSync(root); } catch {
    return { file: "", relative: "", problem: "game directory is not readable" };
  }
  try { realFile = fs.realpathSync(resolved); } catch {
    return { file: "", relative: "", problem: "replacement image not found: " + raw };
  }
  const realRel = path.relative(realRoot, realFile);
  if (!isChildPath(realRel)) {
    return { file: "", relative: "", problem: "replacement path escapes the game directory: " + raw };
  }
  let cursor = root;
  for (const part of lexicalRel.split(path.sep).filter(Boolean)) {
    cursor = path.join(cursor, part);
    let stat;
    try { stat = fs.lstatSync(cursor); } catch {
      return { file: "", relative: "", problem: "replacement image not found: " + raw };
    }
    if (stat.isSymbolicLink()) {
      return { file: "", relative: "", problem: "replacement path must not use a link: " + raw };
    }
  }
  let stat;
  try { stat = fs.lstatSync(realFile); } catch {
    return { file: "", relative: "", problem: "replacement image not found: " + raw };
  }
  if (!stat.isFile() || stat.nlink > 1) {
    return { file: "", relative: "", problem: "replacement must be a regular ordinary file: " + raw };
  }
  return { file: realFile, relative: lexicalRel.split(path.sep).join("/") };
}

/** @param {{root:string}} project */
export function imageOverridesPath(project) {
  return path.join(project.root, OVERRIDES);
}

/**
 * Load and validate image replacements. Invalid rows are returned as
 * diagnostics rather than making scan fail.
 * @param {{root:string}} project
 * @returns {{entries:Array<{source:string,replacement:string,sourceKey:string}>, problems:string[], file:string}}
 */
export function loadImageOverrides(project) {
  const file = imageOverridesPath(project);
  const raw = safeJson(file);
  const rows = Array.isArray(raw) ? raw : raw && Array.isArray(raw.entries) ? raw.entries : [];
  const entries = [];
  const problems = [];
  if (fs.existsSync(file) && !Array.isArray(raw) && !Array.isArray(raw?.entries)) problems.push("invalid image override configuration");
  const seen = new Set();
  for (const row of rows) {
    if (!row || typeof row.source !== "string" || typeof row.replacement !== "string") {
      problems.push("each image override needs source and replacement");
      continue;
    }
    const source = row.source.replaceAll("\\", "/").replace(/^\/+/, "");
    const sourceKey = imageKey(source);
    if (!IMAGE.test(source) || seen.has(sourceKey)) {
      problems.push("invalid or duplicate image override source: " + source);
      continue;
    }
    seen.add(sourceKey);
    const info = resolveReplacement(project, row.replacement);
    if (info.problem) {
      problems.push(info.problem);
      continue;
    }
    if (!IMAGE.test(info.relative)) {
      problems.push("replacement must be a PNG, BMP, JPEG or WebP image: " + row.replacement);
      continue;
    }
    const metadata = {};
    if (row.automatic === true) metadata.automatic = true;
    if (typeof row.sourceSha256 === "string" && row.sourceSha256) metadata.sourceSha256 = row.sourceSha256;
    if (typeof row.replacementSha256 === "string" && row.replacementSha256) metadata.replacementSha256 = row.replacementSha256;
    // Keep the project's spelling for revalidation and serialization when the root is a junction.
    const replacement = path.resolve(project.root, info.relative);
    entries.push({ source, replacement, sourceKey, ...metadata });
  }
  return { entries, problems, file };
}

/**
 * Inventory image assets and the script references that point at them.
 * @param {{root:string,archives:string[]}} project
 * @returns {{images:Array<object>, referenced:number, candidates:number, overrides:object}}
 */
export function inspectKrkrImages(project) {
  const manifest = safeJson(path.join(project.root, "yakusha", "krkr-patch.json"));
  const skip = manifest?.archive?.toLowerCase() || null;
  const images = new Map();
  const imageBasenames = new Map();
  const refs = new Map();
  for (const archivePath of project.archives) {
    const archiveName = path.basename(archivePath);
    if (skip && archiveName.toLowerCase() === skip) continue;
    let archive;
    try { archive = openXp3(archivePath); } catch { continue; }
    for (const entry of archive.entries) {
      if (IMAGE.test(entry.name)) {
        const key = imageKey(entry.name);
        const data = entry.read();
        const dimensions = imageDimensions(data, entry.name);
        images.set(key, { archive: archiveName, name: entry.name, ...dimensions });
        const base = imageKey(path.posix.basename(entry.name));
        const list = imageBasenames.get(base) || [];
        list.push(key);
        imageBasenames.set(base, list);
      }
      if (!/\.ks$/i.test(entry.name)) continue;
      let decoded;
      try { decoded = decodeKs(entry.read()); } catch { continue; }
      for (const storage of referencedStorage(decoded.text)) {
        const normalized = storage.replaceAll("\\", "/").replace(/^\/+/, "");
        const candidates = [normalized, normalized + ".png", normalized + ".bmp", normalized + ".jpg"];
        for (const candidate of candidates) {
          const key = imageKey(candidate);
          const keys = images.has(key) ? [key] : imageBasenames.get(imageKey(path.posix.basename(candidate))) || [];
          if (keys.length > 0) for (const matchKey of keys) {
            const list = refs.get(matchKey) || [];
            list.push(entry.name);
            refs.set(matchKey, list);
          }
          if (keys.length > 0) break;
        }
      }
    }
  }
  const rows = [...images.values()].map((image) => {
    const references = [...new Set(refs.get(imageKey(image.name)) || [])];
    const stem = basenameWithoutExtension(image.name);
    const japaneseName = JAPANESE.test(stem);
    const menuLike = likelyMenu(image.name);
    return {
      ...image,
      references,
      referenced: references.length > 0,
      // System menus often resolve storage names through TJS variables, so a
      // missing literal reference must not hide an obvious menu asset.
      candidate: japaneseName || menuLike,
      sourceText: japaneseName ? stem : null,
      review: japaneseName ? "filename" : menuLike ? "manual" : "none",
    };
  }).sort((a, b) => a.name.localeCompare(b.name, "ja"));
  const overrides = loadImageOverrides(project);
  return {
    images: rows,
    referenced: rows.filter((row) => row.referenced).length,
    candidates: rows.filter((row) => row.candidate).length,
    overrides: { file: overrides.file, configured: overrides.entries.length, problems: overrides.problems },
  };
}

/**
 * Resolve validated replacement files to XP3 entries.  The caller supplies
 * the archive image names so an override cannot silently create a new path.
 * @param {{root:string,archives:string[]}} project
 * @param {string|null} skipArchive
 * @returns {{files:Array<{name:string,data:Buffer}>, problems:string[]}}
 */
export function buildImageOverrides(project, skipArchive = null) {
  const loaded = loadImageOverrides(project);
  const available = new Map();
  const basenameCounts = new Map();
  const rootNames = new Set();
  for (const archivePath of project.archives) {
    const archiveName = path.basename(archivePath);
    if (skipArchive && archiveName.toLowerCase() === String(skipArchive).toLowerCase()) continue;
    let archive; try { archive = openXp3(archivePath); } catch { continue; }
    for (const entry of archive.entries) {
      if (!IMAGE.test(entry.name)) continue;
      const key = imageKey(entry.name);
      available.set(key, {entry, ambiguous:available.has(key)});
      const basename = path.posix.basename(entry.name).toLowerCase();
      basenameCounts.set(basename, (basenameCounts.get(basename) || 0) + 1);
      if (!entry.name.includes("/")) rootNames.add(basename);
    }
  }
  const files = [];
  const problems = [...loaded.problems];
  for (const row of loaded.entries) {
    if (!available.has(row.sourceKey)) {
      problems.push("image override source is not present in the game: " + row.source);
      continue;
    }
    const {entry, ambiguous} = available.get(row.sourceKey);
    const sourceName = entry.name;
    const info = resolveReplacement(project, row.replacement);
    if (info.problem) {
      problems.push(info.problem);
      continue;
    }
    const data = fs.readFileSync(info.file);
    const guarded = row.automatic === true || row.sourceSha256 || row.replacementSha256;
    const sourceChanged = row.sourceSha256 && hash(entry.read()) !== row.sourceSha256;
    const replacementChanged = row.replacementSha256 && hash(data) !== row.replacementSha256;
    if (guarded && (ambiguous || sourceChanged || replacementChanged)) {
      const label = row.automatic === true ? "automatic" : "reviewed";
      problems.push(sourceChanged
        ? (row.automatic === true ? "automatic replacement changed since OCR; run OCR again: " : "reviewed replacement source changed since OCR; run OCR again: ") + row.source
        : replacementChanged
          ? label + " replacement image changed since review; run OCR again: " + row.source
          : "ambiguous image override source: " + row.source);
      continue;
    }
    files.push({ name: sourceName, data });
    // KAG projects commonly register only the archive root as an auto path.
    // Keep the original path for engines that support full archive paths, and
    // add a root alias when the basename is unique. This makes a replacement
    // visible to games whose scripts request `button.png` without exposing a
    // guessed alias when two assets share the same basename.
    const basename = path.posix.basename(sourceName);
    if (basename && basename !== sourceName && basenameCounts.get(basename.toLowerCase()) === 1 && !rootNames.has(basename.toLowerCase())) {
      files.push({ name: basename, data });
    }
  }
  return { files, problems };
}

/**
 * Save one reviewed replacement mapping without touching the game's archives.
 * The source must exist in an original XP3 and the replacement must be an
 * image with matching dimensions when both formats expose dimensions.
 */
export function saveImageOverride(project, source, replacement, options = {}) {
  const sourceName = String(source || "").replaceAll("\\", "/").replace(/^\/+/, "");
  if (!IMAGE.test(sourceName)) throw codedAsset("E_IMAGE_SOURCE", "image override source must be a PNG, BMP, JPEG or WebP asset");
  const info = resolveReplacement(project, replacement);
  if (info.problem) throw codedAsset("E_IMAGE_REPLACEMENT", info.problem);
  if (!IMAGE.test(info.relative)) {
    throw codedAsset("E_IMAGE_REPLACEMENT", "replacement must be a PNG, BMP, JPEG or WebP image");
  }
  const replacementFile = info.file;
  const sourceKey = imageKey(sourceName);
  let sourceData = null;
  let sourceArchive = null;
  for (const archivePath of project.archives || []) {
    const archiveName = path.basename(archivePath);
    if (/^patch\d*\.xp3$/i.test(archiveName)) continue;
    let archive;
    try { archive = openXp3(archivePath); } catch { continue; }
    const entry = archive.entries.find((item) => imageKey(item.name) === sourceKey);
    if (!entry) continue;
    if (sourceData) throw codedAsset("E_IMAGE_SOURCE", "image asset is present in more than one original archive: " + sourceName);
    sourceData = entry.read();
    sourceArchive = archiveName;
  }
  if (!sourceData) throw codedAsset("E_IMAGE_SOURCE", "image asset was not found in the original XP3 archives: " + sourceName);
  if (options.expectedSourceSha256) {
    const actual = crypto.createHash("sha256").update(sourceData).digest("hex");
    if (actual !== String(options.expectedSourceSha256)) throw codedAsset("E_IMAGE_STALE", "the source image changed since OCR review; run OCR again");
  }
  const replacementData = fs.readFileSync(replacementFile);
  const sourceSize = imageDimensions(sourceData, sourceName);
  const replacementSize = imageDimensions(replacementData, replacementFile);
  if (sourceSize.width && sourceSize.height && replacementSize.width && replacementSize.height &&
      (sourceSize.width !== replacementSize.width || sourceSize.height !== replacementSize.height)) {
    throw codedAsset("E_IMAGE_DIMENSIONS", `replacement dimensions ${replacementSize.width}x${replacementSize.height} do not match source ${sourceSize.width}x${sourceSize.height}`);
  }
  const loaded = loadImageOverrides(project);
  if (loaded.problems.length > 0) throw codedAsset("E_IMAGE_CONFIG", loaded.problems[0]);
  const replacementValue = info.relative;
  const entries = loaded.entries.map(({sourceKey, ...row}) => ({
    ...row,
    replacement: path.relative(project.root, row.replacement).split(path.sep).join("/"),
  }));
  const existing = entries.findIndex(row => imageKey(row.source) === sourceKey);
  if (options.automatic && existing >= 0 && !entries[existing].automatic) {
    throw codedAsset("E_IMAGE_MANUAL", "cannot overwrite a manual image replacement");
  }
  const mapping = {
    source: sourceName,
    replacement: replacementValue,
    sourceSha256: hash(sourceData),
    replacementSha256: hash(replacementData),
  };
  if (options.automatic) mapping.automatic = true;
  if (existing >= 0) entries[existing] = mapping;
  else entries.push(mapping);
  const file = imageOverridesPath(project);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  writeFileAtomic(file, JSON.stringify({entries}, null, 2) + "\n");
  return { file, source: sourceName, replacement: replacementValue, archive: sourceArchive, sourceSize, replacementSize, entries: entries.length, changed: true };
}

function codedAsset(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

export { IMAGE, OVERRIDES };

export default { inspectKrkrImages, buildImageOverrides, loadImageOverrides, imageOverridesPath, saveImageOverride, imageDimensions };
