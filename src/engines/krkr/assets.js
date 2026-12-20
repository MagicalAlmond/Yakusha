/**
 * Read-only inventory and manual replacement support for Kirikiri image
 * resources.  Image text cannot be translated safely from pixels without
 * human review, so Yakusha exposes candidates and accepts user-made
 * replacement images.  The replacement is copied into the normal Kirikiri
 * patch archive and the shipped XP3 archives remain untouched.
 *
 * @module engines/krkr/assets
 */

import fs from "node:fs";
import path from "node:path";

import { openXp3 } from "./xp3.js";
import { decodeKs } from "./ks.js";

const IMAGE = /\.(?:png|bmp|jpe?g|webp)$/i;
const JAPANESE = /[\u3040-\u30ff\u3400-\u9fff]/;
const OVERRIDES = path.join("yakusha", "image-overrides.json");

function basenameWithoutExtension(value) {
  return path.posix.basename(value).replace(/\.[^.]+$/, "");
}

function imageDimensions(data, name) {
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

/** @param {{root:string}} project */
export function imageOverridesPath(project) {
  return path.join(project.root, OVERRIDES);
}

/**
 * Load and validate manual image replacements. Invalid rows are returned as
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
    const replacement = path.isAbsolute(row.replacement) ? row.replacement : path.resolve(project.root, row.replacement);
    if (!fs.existsSync(replacement) || !fs.statSync(replacement).isFile()) {
      problems.push("replacement image not found: " + row.replacement);
      continue;
    }
    entries.push({ source, replacement, sourceKey });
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
  for (const archivePath of project.archives) {
    const archiveName = path.basename(archivePath);
    if (skipArchive && archiveName.toLowerCase() === String(skipArchive).toLowerCase()) continue;
    let archive; try { archive = openXp3(archivePath); } catch { continue; }
    for (const entry of archive.entries) if (IMAGE.test(entry.name)) available.set(imageKey(entry.name), entry.name);
  }
  const files = [];
  const problems = [...loaded.problems];
  for (const row of loaded.entries) {
    if (!available.has(row.sourceKey)) {
      problems.push("image override source is not present in the game: " + row.source);
      continue;
    }
    files.push({ name: available.get(row.sourceKey), data: fs.readFileSync(row.replacement) });
  }
  return { files, problems };
}

export { IMAGE, OVERRIDES };

export default { inspectKrkrImages, buildImageOverrides, loadImageOverrides, imageOverridesPath };
