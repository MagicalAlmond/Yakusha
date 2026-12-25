import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import path from "node:path";
import {writeBytesAtomic} from "../../core/atomic.js";
import {saveImageOverride} from "./assets.js";
import {readKrkrImage, resolveOcrExecutable, parseTesseractTsv} from "./ocr.js";
import {analyseStrip, glyphSample, renderStrip, resolveLabel} from "./buttons.js";

const hash = bytes => createHash("sha256").update(bytes).digest("hex");

// Remote OCR is already paid for. Require a single consistent reading across
// the returned states, never request another image or discard disagreements.
export function remoteLabel(record, glossary) {
  const texts = record.segments.map(s => s.text);
  const whole = resolveLabel(record.source, texts.join(""), glossary);
  if (whole) return whole;
  const matches = texts.map(text => resolveLabel(record.source, text, glossary));
  return matches.length === 3 && matches.every(m => m && m.source === matches[0].source &&
    m.translation === matches[0].translation) ? matches[0] : null;
}

function localReading(image, strip, options, glossary) {
  const exe = resolveOcrExecutable(options.ocrPath);
  const args = ["stdin", "stdout", "--psm", "7", "-l", options.lang];
  if (options.tessdataDir) args.push("--tessdata-dir", options.tessdataDir);
  args.push("tsv");
  let record;
  for (const threshold of [1, 2]) {
    const {SystemRoot, PATH, TEMP, TMP, TESSDATA_PREFIX} = process.env;
    const tsv = execFileSync(exe, args, {
      input:glyphSample(strip, threshold), encoding:"utf8", windowsHide:true, timeout:20000,
      env:{SystemRoot, PATH, TEMP, TMP, TESSDATA_PREFIX}, stdio:["pipe","pipe","pipe"],
    });
    const segments = parseTesseractTsv(tsv);
    const text = segments.map(s => s.text).join("");
    const confidence = segments.length ?
      Math.round(100 * segments.reduce((sum,s) => sum + (s.confidence || 0), 0) / segments.length) / 100 : null;
    record = {ocrSchema:1, source:image.name, archive:image.archive, sourceBytes:image.data.length,
      sourceSha256:hash(image.data), engine:"tesseract", language:options.lang, psm:"7",
      text, confidence, segments:[{text,confidence,box:strip.box}], review:"required", translated:false};
    const label = resolveLabel(image.name, text, glossary);
    if (label) return {record,label};
  }
  return {record};
}

// Return null to fall back to the usual whole-image OCR for unknown layouts.
export function processMenuButton(project, source, options, glossary, remote = null) {
  const image = readKrkrImage(project, source);
  let strip;
  try { strip = analyseStrip(image.data); } catch { return null; }
  if (!strip) return null;
  const {record, label} = remote ? {record:remote, label:remoteLabel(remote,glossary)}
    : localReading(image,strip,options,glossary);
  if (!label) return record;
  record.button = {frames:3, raw:record.text, edits:label.edits};
  record.text = label.source;
  record.translated = true;
  record.segments = [{text:label.source, translation:label.translation, box:strip.box, confidence:record.confidence}];
  let png;
  try { png = renderStrip(image.data,strip,label.translation,options.fonts ? {fonts:options.fonts} : {}); }
  catch (error) {
    record.button.renderFailed = true;
    if (error && error.code === "E_MENU_FONT") record.button.fontUnavailable = true;
    return record;
  }
  const file = path.join(project.root,"yakusha","ocr-replacements",hash(png)+".png");
  writeBytesAtomic(file,png);
  const saved = saveImageOverride(project,source,file,{automatic:true,expectedSourceSha256:record.sourceSha256});
  record.button.replacement = saved.replacement;
  record.review = "automatic";
  return record;
}
