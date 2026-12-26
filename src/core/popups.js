import fs from "node:fs";
import path from "node:path";
import { assertInsideRoot } from "./paths.js";

/** Only player-visible fields read by the supported versions at script load. */
export const POPUP = {
  menus: {
    mv: {autobattle:["Auto Attack Text Party"], AlchemySystem:["TargetItemText"]},
    mz: {
      MNKR_SupponShopStockMZ:["Label of sold out"],
      CreateShop:["MenuCommand","BuyName","SellName","CancelName"],
      MasterVolumeOption:["itemName"],
      QuestListMenu_v9:["MenuCommandName"],
    },
  },
  questFields:["QuestName","QuestLocation","QuestDetail"],
  plugin: "GetInformation",
  fields: ["Get Gold Text", "Lost Gold Text", "Get Item Text", "Lost Item Text",
    "Get Item Text Num", "Lost Item Text Num"],
  // Compare a single ordered sequence. Moving _num across a colour change
  // changes the rendering, even if all the individual tokens still exist.
  tokens: /\\I\[_icon\]|\\[a-zA-Z]+(?:\[\d+\])?|\\.|_[a-zA-Z]+\d*|%\d+|\r?\n/g.source,
  skip: /^\s*(?:$|null\s*$|_se\[|[\[{])/i.source,
  // Conservative boundary for third-party enabled plugin parameter candidates.
  // Known whitelisted plugins above keep their curated extraction instead.
  candidate: {
    prefix: "plugins.js:",
    maxPlugins: 40,
    maxFieldsPerPlugin: 20,
    maxEntries: 200,
    maxChars: 120,
  },
};
const skip = new RegExp(POPUP.skip, "i");
const tokens = new RegExp(POPUP.tokens, "g");
const pairTokens = new RegExp(POPUP.tokens);
const INTERNAL_WORDS = new Set([
  "switch", "switches", "variable", "variables", "selfswitch", "file", "files",
  "path", "dir", "folder", "font", "color", "size", "volume", "pitch", "pan",
  "speed", "index", "icon", "picture", "image", "se", "bgm", "bgs", "me",
  "script", "code", "flag", "enabled", "disabled", "visible", "opacity",
  "duration", "wait", "frame", "type", "mode", "key", "num", "count", "max",
  "min", "rate", "offset", "padding", "align", "position", "priority", "layer",
  "width", "height", "radius", "scale", "zoom", "blend", "tone", "step", "turn",
  "range", "id", "uuid", "href", "url", "class", "style", "event", "operator",
  "condition", "branch", "page", "order", "sort", "target", "source",
]);
POPUP.candidate.internalWords = [...INTERNAL_WORDS];
const CANDIDATE_CONTROL = /[\u0000-\u001f\u007f]/;
const CANDIDATE_CODE = /[\\/{}<>$&|`^%@_]/;
const CANDIDATE_PATH = /(?:^|[\s"'(])(?:[A-Za-z]:[\\/]|(?:\.{1,2}[\\/])|https?:\/\/|file:\/\/)/i;
const CANDIDATE_EXT = /\.(?:png|jpe?g|gif|bmp|webp|svg|ogg|mp3|wav|midi?|ttf|otf|woff2?|js|mjs|json|txt|xml|html?|css|exe|dll|zip|rpgsave|rmmzsave|rxdata|rvdata2?|xp3|rpa|rpyc?)$/i;
const CANDIDATE_NUMERIC = /^[\s\d.,:;+\-=*()[\]{}<>%#]+$/;
const CANDIDATE_VISIBLE = /[ぁ-ヿ一-鿿]{2,}/;

export function isPopup(entry) {
  return Array.isArray(entry?.contexts) && entry.contexts.some(context =>
    typeof context === "string" && context.startsWith(POPUP.candidate.prefix));
}

/**
 * Conservative check for a single third-party plugin parameter value that can
 * be shown to a player and safely translated by exact source→target lookup.
 * Excludes structured config, paths, code, control codes and untranslated
 * switches; nested JSON strings are deliberately excluded (see limitations).
 * @param {unknown} value
 */
export function isSafePluginParamValue(value) {
  if (typeof value !== "string") return false;
  const text = value.trim();
  if (text.length < 2 || text.length > POPUP.candidate.maxChars || text !== value) return false;
  if (CANDIDATE_CONTROL.test(value) || skip.test(text) || pairTokens.test(text)) return false;
  if (CANDIDATE_CODE.test(text) || CANDIDATE_PATH.test(text) || CANDIDATE_EXT.test(text)) return false;
  if (CANDIDATE_NUMERIC.test(text) || !CANDIDATE_VISIBLE.test(text)) return false;
  return true;
}

export function isInternalPluginField(field) {
  if (typeof field !== "string" || !field) return true;
  return field.split(/[^A-Za-z0-9]+/).filter(Boolean)
    .some(word => INTERNAL_WORDS.has(word.toLowerCase()));
}

function curatedPluginNames(engine) {
  return new Set([POPUP.plugin, ...Object.keys(POPUP.menus[engine] || {})]);
}

function isGenericPlugin(entry, engine, curated) {
  return Boolean(entry && entry.status === true && typeof entry.name === "string" &&
    entry.name && !entry.name.includes(":") &&
    !/^YAKUSHA_(?:Translator|Portable)$/.test(entry.name) &&
    !curated.has(entry.name));
}

function pointerSegment(value) {
  return String(value).replace(/~/g, "~0").replace(/\//g, "~1");
}

/**
 * Extract a bounded set of visible text candidates from enabled third-party
 * plugin parameters. Known curated plugins are skipped here so existing
 * GetInformation / QuestListMenu_v9 / menu rules are never duplicated.
 * @param {Array<Record<string, unknown>>} plugins
 * @param {(text: string, context: string, locator?: string) => void} add
 * @param {"mv"|"mz"} engine
 */
export function collectPluginParamCandidates(plugins, add, engine = "mv") {
  const curated = curatedPluginNames(engine);
  const limit = POPUP.candidate;
  let scanned = 0, emitted = 0;
  for (const [index, entry] of plugins.entries()) {
    if (!isGenericPlugin(entry, engine, curated)) continue;
    if (scanned >= limit.maxPlugins || emitted >= limit.maxEntries) break;
    scanned += 1;
    const params = entry.parameters;
    if (!params || typeof params !== "object" || Array.isArray(params)) continue;
    let fields = 0;
    for (const field of Object.keys(params).sort()) {
      if (fields >= limit.maxFieldsPerPlugin || emitted >= limit.maxEntries) break;
      if (isInternalPluginField(field)) continue;
      const value = params[field];
      if (!isSafePluginParamValue(value)) continue;
      const context = limit.prefix + entry.name + ":" + field;
      const locator = "plugins.js#/" + index + "/parameters/" + pointerSegment(field);
      add(value, context, locator);
      fields += 1;
      emitted += 1;
    }
  }
}

/**
 * Derive the explicit plugin+field approval list from translated dictionary
 * entries. Only entries with a valid target and a generic candidate context
 * for a currently enabled plugin/field are approved; install embeds this list
 * so the runtime never touches unknown or internal parameters.
 * @param {Array<Record<string, unknown>>} plugins
 * @param {{entries?: Record<string, any>}} dictionary
 * @param {"mv"|"mz"} engine
 * @returns {Array<{plugin: string, field: string}>}
 */
export function approvedPluginFields(plugins, dictionary, engine = "mv") {
  const curated = curatedPluginNames(engine);
  const enabled = new Map();
  for (const entry of plugins) {
    if (isGenericPlugin(entry, engine, curated) && entry.parameters && typeof entry.parameters === "object") {
      enabled.set(entry.name, new Set(Object.keys(entry.parameters)));
    }
  }
  const entries = dictionary && typeof dictionary.entries === "object" && dictionary.entries || {};
  const seen = new Map();
  for (const key of Object.keys(entries).sort()) {
    const entry = entries[key];
    if (!entry || typeof entry.text !== "string" || !entry.text.trim()) continue;
    if (!isSafePluginParamValue(key) || !isSafePluginParamValue(entry.text) || !validPopup(key, entry.text)) continue;
    for (const context of Array.isArray(entry.contexts) ? entry.contexts : []) {
      if (typeof context !== "string" || !context.startsWith(POPUP.candidate.prefix)) continue;
      const rest = context.slice(POPUP.candidate.prefix.length);
      const colon = rest.indexOf(":");
      if (colon <= 0) continue;
      const plugin = rest.slice(0, colon), field = rest.slice(colon + 1);
      const fields = enabled.get(plugin);
      if (!fields || !fields.has(field) || isInternalPluginField(field)) continue;
      seen.set(plugin + "\0" + field, {plugin, field});
      if (seen.size >= POPUP.candidate.maxEntries) break;
    }
    if (seen.size >= POPUP.candidate.maxEntries) break;
  }
  return [...seen.values()].sort((a, b) =>
    a.plugin < b.plugin ? -1 : a.plugin > b.plugin ? 1 : a.field < b.field ? -1 : a.field > b.field ? 1 : 0);
}

/**
 * Read-only discoverability view of third-party plugin parameter candidates:
 * each candidate field with its translated/pending state and whether it is in
 * the explicit approval list derived from the current dictionary.
 * @param {Array<Record<string, unknown>>} plugins
 * @param {{entries?: Record<string, any>}} dictionary
 * @param {"mv"|"mz"} engine
 * @returns {{total: number, translated: number, pending: number, approved: number,
 *   fields: Array<{plugin: string, field: string, text: string, status: "translated"|"pending", approved: boolean}>}}
 */
export function pluginCandidateSummary(plugins, dictionary, engine = "mv") {
  const candidates = new Map();
  collectPluginParamCandidates(plugins, (text, context) => {
    let contexts = candidates.get(text);
    if (!contexts) candidates.set(text, contexts = new Set());
    contexts.add(context);
  }, engine);
  const approved = new Set(approvedPluginFields(plugins, dictionary, engine)
    .map(row => row.plugin + "\0" + row.field));
  const entries = dictionary && typeof dictionary.entries === "object" && dictionary.entries || {};
  const fields = [];
  for (const [text, contexts] of candidates) {
    const entry = entries[text];
    const translated = Boolean(entry && typeof entry.text === "string" &&
      isSafePluginParamValue(entry.text) && validPopup(text, entry.text));
    for (const context of contexts) {
      const rest = context.slice(POPUP.candidate.prefix.length);
      const colon = rest.indexOf(":");
      if (colon <= 0) continue;
      const plugin = rest.slice(0, colon), field = rest.slice(colon + 1);
      fields.push({
        plugin, field, text,
        status: translated ? "translated" : "pending",
        approved: approved.has(plugin + "\0" + field),
      });
    }
  }
  fields.sort((a, b) =>
    a.plugin < b.plugin ? -1 : a.plugin > b.plugin ? 1 :
      a.field < b.field ? -1 : a.field > b.field ? 1 :
        a.text < b.text ? -1 : a.text > b.text ? 1 : 0);
  return {
    total: fields.length,
    translated: fields.filter(row => row.status === "translated").length,
    pending: fields.filter(row => row.status === "pending").length,
    approved: fields.filter(row => row.approved).length,
    fields,
  };
}

export function validPopup(source, target) {
  if (skip.test(target)) return false;
  const a = source.match(tokens) || [];
  const b = target.match(tokens) || [];
  return a.length === b.length && a.every((token, i) => token === b[i]);
}

function fieldsFor(name,engine) {
  if (engine === "mv" && name === POPUP.plugin) return POPUP.fields;
  const menus = POPUP.menus[engine];
  return menus && Object.hasOwn(menus,name) ? menus[name] : [];
}

export function popupIndex(plugins,engine="mv") {
  return plugins.findIndex(p => p?.status === true &&
    ((engine === "mz" && p.name === "QuestListMenu_v9") ||
      fieldsFor(p.name,engine).some(field => typeof p.parameters?.[field] === "string" && !skip.test(p.parameters[field])) ||
      (!curatedPluginNames(engine).has(p.name) && !/^YAKUSHA_(?:Translator|Portable)$/.test(p.name) &&
        p.parameters && typeof p.parameters === "object" &&
        Object.entries(p.parameters).some(([field,value]) =>
          !isInternalPluginField(field) && isSafePluginParamValue(value)))));
}

// The quest window draws an empty-list message and two constant prefixes.
// Read only these literal calls in its class, without evaluating any script.
export function questHeaders(root,plugins) {
  if (!root || !plugins.some(p=>p?.status===true && p.name==="QuestListMenu_v9")) return [];
  const file=path.join(root,"js","plugins","QuestListMenu_v9.js");
  let lines;
  try {
    assertInsideRoot({root}, file);
    lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
  } catch { return []; }
  const headers=[];
  let indent, inComment = false;
  for (const [i,line] of lines.entries()) {
    if (inComment || line.trimStart().startsWith("/*")) {
      inComment = !line.includes("*/");
      continue;
    }
    if (indent===undefined) {
      const start=/^(\s*)class Window_QuestDetail extends Window_Base\s*\{\s*$/.exec(line);
      if (start) indent=start[1];
      continue;
    }
    if (line.trim()==="}" && line.indexOf("}")===indent.length) break;
    const call=/^\s*this\.drawText\("([^"\\]{1,80})"\s*(?:\+\s*(name|location))?\s*,\s*0,\s*(?:0|y),\s*this\.contents\.width\);\s*$/.exec(line);
    if (call && /[ぁ-ヿ一-龥]/.test(call[1])) headers.push({text:call[1],field:call[2]||"empty",line:i+1});
  }
  return headers;
}

export function collectPopups(plugins, add, engine="mv", root) {
  for (const [index,p] of plugins.entries()) {
    if (p?.status!==true) continue;
    const prefix="plugins.js:"+p.name+":";
    const base="plugins.js#/"+index+"/parameters/";
    function put(text,field,locator=base+field) {
      if (typeof text==="string" && !skip.test(text)) add(text,prefix+field,locator);
    }
    for (const field of fieldsFor(p.name,engine)) put(p.parameters?.[field],field);
    if (engine!=="mz" || p.name!=="QuestListMenu_v9") continue;
    for (const header of questHeaders(root,plugins)) {
      put(header.text,"draw."+header.field,"js/plugins/QuestListMenu_v9.js:"+header.line);
    }
    let rows;
    try { rows=JSON.parse(p.parameters?.QuestList); } catch { continue; }
    if (!Array.isArray(rows)) continue;
    for (const [i,row] of rows.entries()) {
      let quest;
      try { quest=JSON.parse(row); } catch { continue; }
      for (const field of POPUP.questFields) {
        let value=quest?.[field];
        if (field==="QuestDetail" && typeof value==="string" && value.startsWith('"')) {
          try { value=JSON.parse(value); } catch { continue; }
        }
        put(value,field,base+"QuestList/"+i+"/"+field);
      }
    }
  }
  collectPluginParamCandidates(plugins, add, engine);
}
