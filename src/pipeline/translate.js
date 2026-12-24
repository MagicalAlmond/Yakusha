/**
 * The translation pipeline: turn a dictionary full of empty targets into a
 * dictionary full of translations.
 *
 * The pipeline never trusts the model. Every returned string is validated
 * against the source before it is written:
 *
 *   - escape codes must be byte identical (\\C[6], \\V[12], \\{ ...)
 *   - the number of line breaks must match, because MZ renders them literally
 *   - the length ratio must stay plausible, which catches truncation and
 *     "here is your translation:" small talk
 *
 * Anything that fails is retried once and then reported, never silently stored.
 *
 * @module pipeline/translate
 */

import { orderDialogue, promptItems } from "./dialogue.js";
import { addEntry } from "../core/dict.js";
import { controlCodes, visibleText } from "../core/textkey.js";
import { sourceProfile } from "../engines/language-pair.js";
import { categoryOf, plainName, databaseGlossary } from "./lexicon.js";
import { buildGlossaryIndex, matchGlossary } from "./glossary.js";
import { wrapText } from "./wrap.js";
import { isPopup, validPopup } from "../core/popups.js";
import { popupAction } from "./popup-action.js";
import { dynamicPlate, nameplate } from "../core/mv-nameplate.js";
import { sakuraHasText, sakuraPlan } from "./sakura.js";

const japaneseMenus = new Map(Object.entries({
  "スタート":"开始游戏", "ロード":"读取存档", "セーブ":"保存游戏", "ヘルプ":"帮助",
  "環境設定":"设置", "バージョン情報":"版本信息", "終了":"退出游戏", "戻る":"返回",
  "テキストスピード":"文字速度", "オート待ち時間":"自动播放等待时间", "トランジション":"转场效果",
  "フレームレート":"帧率", "マウス":"鼠标", "テスト":"测试", "スペース":"空格键", "エンター":"回车键",
}));

function japaneseMenuDefault(dict, item, options) {
  if (dict.renpySource !== "japanese" ||
      (options.targetLang && !["Simplified Chinese","zh","zh-CN"].includes(options.targetLang))) return;
  const contexts = dict.entries[item.key]?.contexts;
  if (contexts?.length && contexts.every(c => /^game\/tl\/japanese\/(?:common|screens)\.rpy:\d+$/.test(c))) {
    return japaneseMenus.get(item.key);
  }
}

// Popup layouts have their own line break syntax and dynamic field widths.
// Never insert a hard wrap inside a placeholder, even on a later re-wrap.
function fitTranslation(entry, text, options) {
  return isPopup(entry) || nameplate(text) ? text : wrapText(text, options.maxColumns, wrapOptions(options));
}

/**
 * Wrapping needs the engine's escape-code grammar: which \\C[6] runs count as
 * zero width atoms. Without a profile the wrap module's own RPG Maker default
 * is used.
 *
 * @param {{ profile?: import("../engines/profile.js").EngineProfile }} options
 * @returns {{ tokenize?: (line: string) => Array<{ t: string, v: string }> } | undefined}
 */
function wrapOptions(options) {
  const grammar = options && options.profile && options.profile.grammar;
  if (!grammar || typeof grammar.tokenize !== "function") return undefined;
  return { tokenize: grammar.tokenize };
}

/**
 * @typedef {object} PendingItem
 * @property {string} key source text
 * @property {string[]} contexts
 */

/**
 * @typedef {object} Rejection
 * @property {string} key
 * @property {string} reason
 * @property {boolean} [requestFailed] The provider request failed before a usable response.
 * @property {boolean} [network] Connection or timeout failure.
 * @property {string} [target]
 */

/**
 * @typedef {object} TranslateOptions
 * @property {import("./provider.js").Provider} provider
 * @property {string} [targetLang]
 * @property {string} [translationPrompt] User guidance, separate from the required response format.
 * @property {Set<string>} [selectedKeys] Only retry these explicitly selected untranslated rows.
 * @property {boolean} [prioritizeTerms]
 * @property {boolean} [recoverTruncated] Split unfinished batches after explicit output limits.
 * @property {boolean} [skipFiltered] Leave previously filtered rows for review on a guided resume.
 * @property {Record<string,string>} [glossary]
 * @property {number} [batchSize]
 * @property {number} [charBudget]
 * @property {number} [concurrency]
 * @property {number} [limit]
 * @property {string|string[]} [onlyContext] one context substring, or several
 * @property {number} [maxLengthRatio]
 * @property {number} [minLengthRatio]
 * @property {number} [maxColumns] wrap lines wider than this many display columns
 * @property {boolean} [rewrapExisting] re-wrap entries that are already translated
 * @property {boolean} [overwriteExisting] let --glossary replace entries that are already translated
 * @property {boolean} [requireLines]
 * @property {boolean} [strictCodes]
 * @property {number} [attempts]
 * @property {(progress: {done: number, total: number, translated: number, rejected: number}) => void} [onProgress]
 * @property {(message: string) => void} [log]
 * @property {AbortSignal} [signal]
 * @property {import("../engines/profile.js").EngineProfile} [profile] engine grammar, prompt and validation rules
 * @property {string} [sourceLanguage] language the source text is written in ("ja" by default)
 */

/**
 * Collect the entries that still need a translation.
 *
 * Longest first: a batch then has a similar cost per item and prompts stay
 * balanced, which keeps the model from rushing the tail of a request.
 *
 * @param {import("../core/dict.js").Dictionary} dict
 * @param {{ limit?: number, onlyContext?: string|string[], minLength?: number, skipFiltered?: boolean, selectedKeys?: Set<string> }} [options]
 * @returns {PendingItem[]}
 */
export function selectPending(dict, options = {}) {
  const out = [];
  // Several --context values are ORed: filtering to "Map" alone cannot express
  // "the dialogue windows and the item descriptions, but not the system terms".
  const raw = options.onlyContext;
  const only = (Array.isArray(raw) ? raw : [raw])
    .filter((value) => typeof value === "string" && value.length > 0);
  const minLength = options.minLength || 0;
  for (const key of Object.keys(dict.entries)) {
    const entry = dict.entries[key];
    if (entry.text) continue;
    if (options.selectedKeys && !options.selectedKeys.has(key)) continue;
    if (options.skipFiltered && entry.error === "E_CONTENT_FILTER") continue;
    if (key.length < minLength) continue;
    if (only.length > 0 && !entry.contexts.some((c) => only.some((part) => c.includes(part)))) continue;
    out.push({ key, contexts: entry.contexts });
  }
  out.sort((a, b) => b.key.length - a.key.length);
  const limit = options.limit === undefined || options.limit === null ? out.length : options.limit;
  return out.slice(0, limit);
}

/**
 * Split pending entries into request sized batches.
 *
 * @param {PendingItem[]} items
 * @param {{ batchSize?: number, charBudget?: number }} [options]
 * @returns {PendingItem[][]}
 */
export function buildBatches(items, options = {}) {
  const batchSize = options.batchSize || 40;
  const charBudget = options.charBudget || 6000;
  const batches = [];
  let current = [];
  let chars = 0;
  for (const item of items) {
    const size = item.key.length + 40;
    if (current.length > 0 && (current.length >= batchSize || chars + size > charBudget)) {
      batches.push(current);
      current = [];
      chars = 0;
    }
    current.push(item);
    chars += size;
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

/** Rendered with a runtime backslash so this file has no escape surgery. */
const ESCAPE_EXAMPLES = [
  "\\C[6]",
  "\\V[12]",
  "\\N[1]",
  "\\G",
  "\\{",
  "\\}",
  "\\>",
  "\\<",
  "\\^",
  "\\!",
  "\\|",
  "\\.",
  "\\$",
].join(", ");

/**
 * The instruction block sent with every request.
 *
 * An engine profile (options.profile) supplies the task line and the escape
 * examples; without one the RPG Maker defaults below are used, which keeps the
 * prompt byte identical for every existing caller.
 *
 * @param {{ targetLang?: string, translationPrompt?: string, glossary?: Record<string,string>, maxColumns?: number, profile?: import("../engines/profile.js").EngineProfile }} options
 * @returns {string}
 */
export function systemPrompt(options = {}) {
  const lang = options.targetLang || "Simplified Chinese";
  const maxColumns = Number(options.maxColumns);
  const prompt = (options.profile && options.profile.prompt) || null;
  const task =
    prompt && typeof prompt.task === "function"
      ? prompt.task(lang)
      : "You translate RPG Maker MZ game text from Japanese into " + lang + ".";
  const escapeExamples =
    prompt && typeof prompt.escapeExamples === "string" ? prompt.escapeExamples : ESCAPE_EXAMPLES;
  const lines = [
    "You are a professional game localiser.",
    task,
    options.translationPrompt?.trim() || null,
    "",
    "Rules:",
    "1. Reply with JSON only, no prose, no markdown fences.",
    "2. Translate every item independently; never merge or split items.",
    "3. Keep every escape code exactly as written, in the same order.",
    "   Escape codes look like " + escapeExamples + ".",
    "   Never translate or reorder them, and never add new ones.",
    "4. Preserve the number of line breaks of each item.",
    "4b. Keep %1, %2 ... placeholders exactly as written; they are filled in by the game.",
    "5. Keep speaker names, item names and skill names consistent.",
    "6. Keep translations compact: the game draws them in fixed size windows.",
    Number.isFinite(maxColumns) && maxColumns > 0
      ? "6b. Aim for lines of at most " +
        maxColumns +
        " columns (a full width character counts as 2). Keep the existing line breaks."
      : null,
    "7. If an item is already readable in the target language, repeat it unchanged.",
    "8. Never add notes, explanations or quotation marks that are not in the source.",
  ].filter((line) => line !== null);
  const glossaryKeys = Object.keys(options.glossary || {});
  if (glossaryKeys.length > 0) {
    lines.push("");
    lines.push("Use exactly these translations for the glossary:");
    for (const key of glossaryKeys) {
      lines.push("  " + JSON.stringify(key) + " -> " + JSON.stringify(options.glossary[key]));
    }
  }
  lines.push("");
  lines.push('Output shape: {"translations":[{"i":<index>,"t":"<translation>"}]}');
  return lines.join("\n");
}


/**
 * Keep only the glossary rows a request can possibly need.
 *
 * Every request carries the instruction block, and a term base is copied into
 * it verbatim. On a real game that is 952 requests paying for the same few
 * hundred rows even though a batch of 40 lines only mentions three or four of
 * them. Filtering by literal mention cuts the glossary share of the prompt by
 * more than 90% without changing what the model is told about the lines it is
 * looking at.
 *
 * A row that is not mentioned by the batch cannot affect it: the glossary only
 * fixes how a source string is rendered when that source string shows up.
 * Entries that match a whole source line never reach the model at all, because
 * the glossary fills those directly.
 *
 * @param {Record<string,string>} glossary
 * @param {PendingItem[]} items
 * @param {import("./glossary.js").GlossaryIndex} [index] prebuilt for this glossary
 * @param {string} [language] Source language for word boundaries
 * @returns {Record<string,string>}
 */
export function selectGlossary(glossary, items, index, language) {
  const source = glossary || {};
  return matchGlossary(index || buildGlossaryIndex(source), source, items, language);
}

/**
 * @param {PendingItem[]} batch
 * @returns {string}
 */
export function userPrompt(batch) {
  return JSON.stringify({
    items: promptItems(batch),
    ...(batch.some(item=>item.sequence) ? {context:"Same scene = consecutive dialogue in order. Keep each speaker’s voice, pronouns and forms of address consistent. Speaker IDs are anonymous. Translate each i separately; never merge lines or output IDs in the translation."} : {}),
  });
}

/** A markdown code fence, built at runtime to keep this file plain ASCII. */
const FENCE = String.fromCharCode(96, 96, 96);

/**
 * Parse a model reply into index -> translation.
 *
 * Models like to wrap JSON in a fence or add a sentence before it, so the
 * extraction is deliberately forgiving while the payload stays strict.
 *
 * @param {string} text
 * @returns {Record<number,string>}
 */
export function parseReply(text) {
  let body = String(text || "").trim();
  if (body.startsWith(FENCE)) {
    body = body.slice(FENCE.length);
    const close = body.lastIndexOf(FENCE);
    if (close >= 0) body = body.slice(0, close);
    body = body.trim();
  }
  // Accept both shapes: a bare array of items, or an object wrapping one.
  const arrayStart = body.indexOf("[");
  const objectStart = body.indexOf("{");
  const useArray = arrayStart >= 0 && (objectStart < 0 || arrayStart < objectStart);
  const start = useArray ? arrayStart : objectStart;
  const end = useArray ? body.lastIndexOf("]") : body.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("reply is not a JSON object");
  const parsed = parseJsonLoose(body.slice(start, end + 1));
  const list = Array.isArray(parsed) ? parsed : parsed.translations || parsed.items || parsed.results;
  if (!Array.isArray(list)) throw new Error("reply has no translations array");
  const out = {};
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const index = Number(item.i !== undefined ? item.i : item.index !== undefined ? item.index : item.id);
    const value = pickTranslation(item);
    if (Number.isInteger(index) && typeof value === "string") out[index] = value;
  }
  return out;
}

/** Valid JSON string escapes, used to repair model output. */
const JSON_ESCAPES = new Set(['"', String.fromCharCode(92), "/", "b", "f", "n", "r", "t", "u"]);

/**
 * Parse JSON that a model wrote by hand.
 *
 * RPG Maker text is full of escapes like \{ and \C[2]. A model echoing them
 * produces \{ inside a JSON string, which JSON.parse rejects as an invalid
 * escape and which would otherwise throw away an entire batch.
 *
 * @param {string} text
 * @returns {unknown}
 */
function parseJsonLoose(text) {
  try {
    return JSON.parse(text);
  } catch (error) {
    if (!/escaped character|Bad control character/i.test(String(error && error.message))) throw error;
  }
  let out = "";
  let inString = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const backslash = String.fromCharCode(92);
    if (!inString) {
      if (ch === '"') inString = true;
      out += ch;
      continue;
    }
    if (ch === backslash) {
      const next = text[i + 1];
      if (next !== undefined && JSON_ESCAPES.has(next)) {
        out += ch + next;
        i += 1;
      } else {
        out += backslash + backslash;
      }
      continue;
    }
    if (ch === '"') {
      inString = false;
      out += ch;
    } else if (ch === "\n") out += String.fromCharCode(92) + "n";
    else if (ch === "\r") out += String.fromCharCode(92) + "r";
    else if (ch === "\t") out += String.fromCharCode(92) + "t";
    else out += ch;
    continue;
  }
  return JSON.parse(out);
}

/** Field names a model may use for the translated string. */
const VALUE_KEYS = ["t", "translation", "zh", "target", "dst", "out", "result", "text", "src", "source"];

/**
 * Pull the translated string out of one reply item.
 *
 * Models routinely echo the request shape back with the translation in the
 * source field, so a single unambiguous string wins over the field name.
 *
 * @param {Record<string, unknown>} item
 * @returns {string | undefined}
 */
function pickTranslation(item) {
  for (const key of VALUE_KEYS) {
    if (typeof item[key] === "string") return item[key];
  }
  const strings = Object.keys(item)
    .filter((key) => key !== "i" && key !== "index" && key !== "id" && typeof item[key] === "string");
  return strings.length === 1 ? item[strings[0]] : undefined;
}

/**
 * Kana that the player actually sees.
 *
 * Some MV games inline the speaker with custom markup ("\N<ひなた>“好开心♡”")
 * which is not an RPG Maker escape code. Those tags still contain kana after a
 * perfect translation, so they are removed before judging a string as Japanese.
 * Backslash escape codes are removed too: \N[1] carries no language.
 *
 * @param {string} text
 * @returns {boolean}
 */
export function hasKanaOutsideMarkup(text) {
  return /[\u3040-\u30ff]/.test(visibleText(text));
}

/**
 * Decide whether a candidate translation may be stored.
 *
 * @param {string} source
 * @param {string} target
 * @param {{ strictCodes?: boolean, requireLines?: boolean, maxLengthRatio?: number, minLengthRatio?: number, profile?: import("../engines/profile.js").EngineProfile }} [options]
 * @param {{ contexts?: string[] }} [entry] Known plugin context, if any
 * @returns {{ ok: boolean, reason?: string }}
 */
export function validateTranslation(source, target, options = {}, entry) {
  const strictCodes = options.strictCodes !== false;
  const requireLines = options.requireLines !== false;
  const maxRatio = options.maxLengthRatio || 4;
  const minRatio = options.minLengthRatio || 0.12;
  // The echo test and the placeholder syntax are engine decisions; the RPG
  // Maker profile is also what every pre-profile caller gets by falling back.
  const judge = (options.profile && options.profile.validate) || null;
  const codesOf = options.profile && options.profile.grammar && options.profile.grammar.controlCodes
    ? options.profile.grammar.controlCodes
    : controlCodes;
  const slotsPattern = judge && judge.slots instanceof RegExp ? judge.slots : /%[0-9]+/g;

  if (typeof target !== "string" || target.trim().length === 0) return { ok: false, reason: "empty" };
  if (isPopup(entry) && !validPopup(source, target)) return {ok:false, reason:"popup placeholders differ"};

  // A Japanese source that comes back unchanged was not translated. Rejecting
  // it keeps the entry pending instead of shipping kana to the player.
  //
  // The test runs on the text with inline markup removed, because several MV
  // games write the speaker name inside the line ("\N<ひなた>“好开心♡”") and an
  // already localised line then still contains kana in the speaker tag. Only
  // kana that the player actually sees means "this was not translated".
  const untranslated = judge && typeof judge.isUntranslated === "function" ? judge.isUntranslated : hasKanaOutsideMarkup;
  if (target === source && untranslated(source)) {
    return { ok: false, reason: "identical to source (untranslated echo)" };
  }
  const grammar = options.profile?.grammar;
  if (grammar?.samePlate && options.profile.sourceLanguage === "en" &&
      /[a-z]{3}/i.test(grammar.visibleText(source)) && !/\p{L}/u.test(grammar.visibleText(target))) {
    return { ok:false, reason:"visible words lost in translation" };
  }

  if (strictCodes) {
    if (options.profile?.grammar?.samePlate && !options.profile.grammar.samePlate(source, target)) {
      return { ok:false, reason:"escape codes differ: name box, font or portrait parameters changed" };
    }
    const a = codesOf(source);
    const b = codesOf(target);
    if (a.length !== b.length || a.some((code, i) => code !== b[i])) {
      return { ok: false, reason: "escape codes differ: " + JSON.stringify(a) + " vs " + JSON.stringify(b) };
    }
  }

  // MZ expands %1 %2 in skill and state messages with the actor name, so a
  // translation that drops or renumbers them prints the wrong text.
  const sourceSlots = source.match(new RegExp(slotsPattern.source, slotsPattern.flags.includes("g") ? slotsPattern.flags : slotsPattern.flags + "g")) || [];
  const targetSlots = target.match(new RegExp(slotsPattern.source, slotsPattern.flags.includes("g") ? slotsPattern.flags : slotsPattern.flags + "g")) || [];
  if (sourceSlots.join(",") !== targetSlots.join(",")) {
    return { ok: false, reason: "placeholders differ: " + JSON.stringify(sourceSlots) + " vs " + JSON.stringify(targetSlots) };
  }

  if (requireLines) {
    const a = (source.match(/\n/g) || []).length;
    const b = (target.match(/\n/g) || []).length;
    if (a !== b) return { ok: false, reason: "line breaks differ: " + a + " vs " + b };
  }

  if (source.length > 0) {
    const ratio = target.length / source.length;
    if (ratio > maxRatio) return { ok: false, reason: "too long (" + ratio.toFixed(2) + "x)" };
    if (ratio < minRatio) return { ok: false, reason: "too short (" + ratio.toFixed(2) + "x)" };
  }
  if (target.includes("\ufffd")) return { ok: false, reason: "replacement character in translation" };

  return { ok: true };
}

// On a local retry replace formatting with numbered, immutable slots. Keep
// literal backslashes and existing placeholders out of this transformation.
function protectedMvLine(key, grammar) {
  if (/%\d+/.test(key) || nameplate(key)) return null;
  const parts = grammar.tokenize(key);
  if (parts.map(p => p.v).join("") !== key) return null;
  const values = [];
  const slot = text => "%" + values.push(text);
  const source = parts.map(p => p.t === "code" ? slot(p.v) :
    p.v.replace(/<br\s*\/?>|\r?\n/gi, slot)).join("");
  // A digit immediately following a token would make %1 look like %1140.
  const slots = source.match(/%\d+/g) || [];
  if (!values.length || slots.length !== values.length || slots.some((token,i)=>token !== "%" + (i+1))) return null;
  return {source, restore(text) {
    let index = 0;
    const received = text.match(/%\d+/g) || [];
    if (received.length !== slots.length || received.some((token,i)=>token !== slots[i])) return "";
    return text.replace(/%\d+/g, () => values[index++]);
  }};
}

/**
 * Run one batch through the provider and keep only validated results.
 *
 * Items the model skipped or mangled are sent once more; whatever still fails
 * is reported instead of guessed.
 *
 * @param {PendingItem[]} batch
 * @param {TranslateOptions} options
 * @param {import("./glossary.js").GlossaryIndex} glossaryIndex
 * @param {{ exhausted: boolean }} billing
 * @returns {Promise<{ accepted: Map<string,string>, rejected: Rejection[], failures: Rejection[], recoveryRequests: number, recovered: number, budgetHits:number }>}
 */
async function runBatch(batch, options, glossaryIndex, billing, queued) {
  const provider = options.provider;
  const accepted = new Map();
  /** @type {Map<string,Rejection>} only the last verdict per key is kept */
  const rejections = new Map();
  const maxAttempts = options.attempts || 2;

  const failures = [];
  let recoveryRequests = 0, recovered = 0, budgetHits = 0;
  // Breadth first so both halves get a turn before deeper splits. Validation
  // retries inside a split also spend the same per-original-batch budget.
  const group = options.trace?.batch();
  const queue = [{ pending: batch, attempt: 1, recovery: false, parent:null, queued }];
  while (queue.length && !billing.exhausted && !options.signal?.aborted) {
    const { pending, attempt, recovery, parent, queued:ready, section } = queue.shift();
    if (recovery && recoveryRequests >= 8) break;
    const terms = selectGlossary(options.glossary, pending, glossaryIndex, options.sourceLanguage);
    const localRetry = attempt > 1 && provider.strata && options.sourceLanguage === "en" && options.profile?.grammar?.samePlate;
    const actions = pending[0]?.plate ? pending.map(item => item.plate) :
      localRetry ? pending.map(item => protectedMvLine(item.key, options.profile.grammar)) :
      (provider.sakura || provider.strata) && (!options.sourceLanguage || options.sourceLanguage === "ja") &&
      (!options.targetLang || ["Simplified Chinese","zh","zh-CN"].includes(options.targetLang))
      ? pending.map(popupAction) : [];
    const inputs = actions.some(Boolean) ? pending.map((item,i) => actions[i] ? {...item,key:actions[i].source} : item) : pending;
    const plan = provider.sakura ? sakuraPlan(inputs, terms) : null;
    const request = plan ? {
      systemPrompt:plan.system, userPrompt:section ? section.parts[0].prompt : plan.prompt, signal:options.signal,
    } : {
      systemPrompt: systemPrompt({
        targetLang: options.targetLang,
        translationPrompt: options.translationPrompt,
        glossary: terms,
        maxColumns: options.maxColumns,
        profile: options.profile,
      }),
      userPrompt: userPrompt(inputs),
      signal: options.signal,
    };
    if (pending[0]?.plate) {
      request.systemPrompt += "\nThese items are names or short labels in speaker boxes. Translate or transliterate each name into Chinese. Return only the name for each item.";
    } else if (localRetry) {
      const codes = inputs.map(item => item.key.match(/%\d+/g) || []);
      request.systemPrompt += "\nTranslate even short labels, exclamations and sound effects into Chinese. Use Chinese transliterations for names. Required placeholders for each translation, indexed from 0: " +
        JSON.stringify(codes) + ". An empty list means no codes. Never move a code to another item.";
    }
    if (!plan && inputs.some((item,i) => !actions[i] && isPopup(item))) {
      request.systemPrompt += "\nFor plugin menus, quests and notifications, preserve line breaks and all template tokens in order, including \\I[_icon], _name, _num, _desc1, _desc2, \\G, \\n and colour codes. Translate only the surrounding words.";
    }
    const trace = options.trace?.attempt(group, parent, pending.length, ready);
    if (trace) request.onResponse = trace.response;
    const next = (items, n, split) => queue.push({ pending:items, attempt:n, recovery:split, parent:trace?.seq, queued:Date.now() });
    let reply;
    try {
      if (recovery) recoveryRequests += 1;
      reply = await provider.complete(request);
      trace?.received();
      if (section) {
        section.texts.push(...section.parts.shift().read(reply));
        if (section.parts.length) {
          trace?.end(0, null, false);
          queue.unshift({pending, attempt, recovery:true, parent:trace?.seq, queued:Date.now(), section});
          continue;
        }
        reply = plan.assemble(section.texts);
      } else if (plan) reply = plan.decode(reply);
    } catch (error) {
      trace?.end(0, error?.code || "E_PROVIDER", options.signal?.aborted);
      if (error?.code === "E_BALANCE") {
        billing.exhausted = true;
        break;
      }
      const code = error?.code;
      const outputLimit = code === "E_TRUNCATED" || code === "E_REASONING_BUDGET";
      if (code === "E_REASONING_BUDGET") budgetHits++;
      const alignment = code === "E_SAKURA_ALIGNMENT";
      if (alignment || outputLimit || code === "E_CONTENT_FILTER") {
        for (const { key } of pending) rejections.set(key, { key, reason: code });
        if ((alignment || (outputLimit && options.recoverTruncated === true)) && pending.length > 1) {
          const mid = Math.ceil(pending.length / 2);
          next(pending.slice(0, mid), 1, true);
          next(pending.slice(mid), 1, true);
        } else if (alignment && !section && plan?.count > 2 && pending.length === 1 && isPopup(pending[0])) {
          const parts = plan.sections(Math.min(3, Math.ceil(plan.count / 2)));
          if (parts.length + recoveryRequests <= 8) {
            queue.unshift({pending, attempt, recovery:true, parent:trace?.seq, queued:Date.now(), section:{parts,texts:[]}});
          }
        }
        continue;
      }
      if (options.signal?.aborted) break;
      if (provider.strata && error?.localBatchFailure && !recovery &&
          pending.length > 1 && recoveryRequests === 0) {
        // A failed local batch gets a single split. Keep every affected
        // entry pending until a smaller request passes normal validation.
        const mid = Math.ceil(pending.length / 2);
        next(pending.slice(0, mid), 1, true);
        next(pending.slice(mid), 1, true);
        continue;
      }
      const message = error?.message || String(error);
      for (const { key } of pending) {
        rejections.delete(key);
        failures.push({ key, reason: "request failed: " + message, requestFailed:true, network:code === "E_NETWORK" });
      }
      options.log?.("batch failed: " + message);
      continue;
    }
    let parsed;
    try {
      parsed = parseReply(reply);
    } catch {
      // Parsing exceptions may contain snippets of game text. Persist only
      // the classification. Do not treat malformed JSON as proof of truncation.
      trace?.end(0, "E_RESPONSE_FORMAT");
      for (const { key } of pending) rejections.set(key, {key, reason:"E_RESPONSE_FORMAT"});
      continue;
    }
    const stillPending = [];
    let codes = 0;
    for (let index = 0; index < pending.length; index += 1) {
      const item = pending[index];
      const raw = parsed[index];
      const candidate = actions[index] && typeof raw === "string" ? actions[index].restore(raw) : raw;
      if (candidate === undefined) {
        rejections.set(item.key, { key: item.key, reason: "missing from reply" });
        stillPending.push(item);
        continue;
      }
      const verdict = validateTranslation(item.key, candidate, options, item);
      if (verdict.ok) {
        // Wrapping happens only once the text is known to be faithful, so the
        // validator keeps comparing model output against the source verbatim.
        accepted.set(item.key, fitTranslation(item, candidate, options));
        if (recovery) recovered += 1;
        rejections.delete(item.key);
      } else {
        if (/escape codes|placeholders/.test(verdict.reason)) codes++;
        rejections.set(item.key, { key: item.key, target: candidate, reason: verdict.reason });
        stillPending.push(item);
      }
    }
    trace?.end(pending.length - stillPending.length, null, false, codes);
    if (stillPending.length && attempt < maxAttempts) {
      next(stillPending, attempt + 1, recovery);
    }
  }

  return { accepted, failures, recoveryRequests, recovered, budgetHits, rejected: [...rejections.values()] };
}

// Resume with a previous rendering only when every translated pose agrees.
// Keep ambiguous names for review and never feed broken boxes to the model.
function translatedPlates(entries) {
  const names = Object.create(null);
  for (const [key, entry] of Object.entries(entries)) {
    if (!entry.text || entry.error) continue;
    const src = nameplate(key), dst = src && nameplate(entry.text);
    if (!dst || src.prefix !== dst.prefix || src.suffix !== dst.suffix ||
        src.name.length < 3 || !plainName(src.name)) continue;
    const valid = plainName(dst.name) && /\p{Script=Han}/u.test(dst.name) && !/[a-z]{4}/i.test(dst.name);
    if (!valid || Object.hasOwn(names, src.name) && names[src.name] !== dst.name) names[src.name] = null;
    else names[src.name] = dst.name;
  }
  for (const key of Object.keys(names)) if (!names[key]) delete names[key];
  return names;
}

/**
 * Translate every pending entry of a dictionary, in place.
 *
 * @param {import("../core/dict.js").Dictionary} dict
 * @param {TranslateOptions} options
 * @returns {Promise<{ total: number, translated: number, rejected: Rejection[], failed: number, truncated: number, budgetHits:number, reasoningBudget:number, networkFailed:number, recoveryRequests: number, recovered: number, rewrapped: number, cancelled: boolean, stopReason?: string }>}
 */
export async function translateDictionary(dict, options) {
  const provider = options.provider;
  if (!provider || typeof provider.complete !== "function") throw new Error("no provider given");
  if (provider.strata) {
    // Strata's default launcher starts one slot. Avoid parallel long prompts
    // competing for its KV cache unless the user chose parallel serving.
    options = {...options, batchSize:options.batchSize || 16, concurrency:options.concurrency || 1};
  }
  if (provider.sakura) {
    if ((options.sourceLanguage && options.sourceLanguage !== "ja") ||
        (options.targetLang && !["Simplified Chinese","zh","zh-CN"].includes(options.targetLang))) {
      throw Object.assign(new Error("Sakura only supports Japanese to Simplified Chinese"), {code:"E_CONFIG"});
    }
    options = {...options, batchSize:Math.min(options.batchSize || 6,6),
      charBudget:Math.min(options.charBudget || 480,480), concurrency:Math.min(options.concurrency || 2,4),
      translationPrompt:"sakura-v1-numbered", strictCodes:true};
  }

  // The source language decides the prompt wording and what counts as an
  // untranslated echo, so it is resolved once, before anything reads the
  // profile. "ja" hands back the very same object, which keeps every existing
  // Japanese run byte identical.
  if (options.profile) {
    options = { ...options, profile: sourceProfile(options.profile, options.sourceLanguage) };
  }

  const glossary = options.glossary || {};

  // A dictionary translated before --max-length existed still holds over-wide
  // lines. Re-wrapping them is deterministic and needs no model call, so it runs
  // first and turns "add the flag" into something that fixes the files on disk.
  let rewrapped = 0;
  if (options.rewrapExisting && Number(options.maxColumns) > 0) {
    for (const key of Object.keys(dict.entries)) {
      const entry = dict.entries[key];
      if (!entry.text) continue;
      const fitted = fitTranslation(entry, entry.text, options);
      if (fitted !== entry.text) {
        entry.text = fitted;
        rewrapped += 1;
      }
    }
  }

  const items = selectPending(dict, {
    selectedKeys: options.selectedKeys,
    skipFiltered: options.skipFiltered,
    limit: options.limit,
    onlyContext: options.onlyContext,
    minLength: options.minLength,
  });

  // Glossary only mode: a human curated override file is applied and nothing is
  // sent to a model. This is how a translator can work offline, or how a small
  // hand written spot check gets installed on a real game.
  if (options.glossaryOnly) {
    let applied = 0;
    let overwritten = 0;
    const missed = [];
    for (const key of Object.keys(dict.entries)) {
      const entry = dict.entries[key];
      // A glossary built by "terms --drift-only" targets exactly the entries
      // that are already translated, so skipping those made a drift report
      // impossible to act on. Overwriting is opt-in: a plain glossary is still
      // a fill-the-gaps pass, never a silent rewrite of finished work.
      if (entry.text && !options.overwriteExisting) continue;
      const fixed = glossary[key];
      if (typeof fixed !== "string" || fixed.length === 0) continue;
      const verdict = validateTranslation(key, fixed, options, entry);
      if (!verdict.ok) {
        missed.push({ key, reason: verdict.reason });
        continue;
      }
      if (entry.text && entry.text !== fixed) overwritten += 1;
      entry.text = fitTranslation(entry, fixed, options);
      entry.origin = "glossary";
      delete entry.error;
      applied += 1;
    }
    // A glossary can also name text the extractor never saw: labels a game
    // script draws itself, which never appear in a data file. Seeding those is
    // what turns "translate this screen offline" into a dictionary edit instead
    // of a dead entry in the glossary file. Only glossary-only mode does this,
    // and only for keys the dictionary does not have yet.
    let added = 0;
    for (const key of Object.keys(glossary)) {
      if (Object.hasOwn(dict.entries, key)) continue;
      const fixed = glossary[key];
      if (typeof fixed !== "string" || fixed.length === 0) continue;
      const verdict = validateTranslation(key, fixed, options);
      if (!verdict.ok) {
        missed.push({ key, reason: verdict.reason });
        continue;
      }
      addEntry(dict, key, wrapText(fixed, options.maxColumns, wrapOptions(options)));
      added += 1;
    }
    return {
      total: Object.keys(glossary).length,
      translated: applied,
      added,
      overwritten,
      rejected: missed,
      failed: 0, truncated: 0, budgetHits:0, reasoningBudget:0, networkFailed:0, recoveryRequests: 0, recovered: 0,
      rewrapped,
      cancelled: false,
    };
  }

  // Glossary hits need no model call at all.
  const remaining = [];
  const plateFor = options.sourceLanguage === "en" && (!options.targetLang || ["Simplified Chinese","zh","zh-CN"].includes(options.targetLang))
    ? options.profile?.grammar?.plateAction : null;
  const knownNames = plateFor && options.prioritizeTerms ? translatedPlates(dict.entries) : {};
  let translated = 0;
  for (const item of items) {
    // Some RPG Maker messages use an ideographic space as a layout spacer.
    // Keep its exact bytes locally, even when retrying an old empty rejection.
    const box = plateFor && nameplate(item.key);
    const immutable = plateFor && (dynamicPlate.test(item.key) || box && /^[?？]+$/.test(box.name));
    if (item.key.length && (!item.key.trim() || provider.sakura && !sakuraHasText(item.key) || immutable)) {
      const entry = dict.entries[item.key];
      entry.text = item.key;
      delete entry.origin;
      delete entry.error;
      translated += 1;
      continue;
    }
    const plate = plateFor?.(item.key);
    const fixedName = plate && (glossary[plate.source] || knownNames[plate.source]);
    const fixed = glossary[item.key] || (typeof fixedName === "string" && plate.restore(fixedName)) ||
      japaneseMenuDefault(dict, item, options);
    if (typeof fixed === "string" && fixed.length > 0) {
      if (validateTranslation(item.key, fixed, options, item).ok) {
        dict.entries[item.key].text = fitTranslation(item, fixed, options);
        dict.entries[item.key].origin = "glossary";
        delete dict.entries[item.key].error;
        translated += 1;
        continue;
      }
    }
    remaining.push(item);
  }

  // Split only the already authorised selection. Never expand a limit or
  // retry names separately after a cancellation or a billing failure.
  const priority = [], body = [];
  const plates = new Map();
  for (const item of remaining) {
    // Group only authorised name boxes by exact spelling. Never make the
    // model reproduce portrait IDs or translate the same name per pose.
    const plate = plateFor?.(item.key);
    if (plate) {
      const group = plates.get(plate.source);
      if (group) group.copies.push({...item, plate});
      else plates.set(plate.source, {...item, plate, copies:[]});
      continue;
    }
    const first = options.prioritizeTerms && plainName(item.key) && categoryOf(dict.entries[item.key]);
    (first ? priority : body).push(item);
  }
  options.trace?.begin(items, translated, options);
  let glossaryIndex, batches, queued;
  const rejected = [];
  let failed = 0;
  let recoveryRequests = 0, recovered = 0, budgetHits = 0;
  // Layout and exact glossary hits are already complete before dispatch.
  let done = translated;
  const concurrency = Math.max(1, options.concurrency || 2);
  let cursor = 0;

  let preview;
  const report = () => {
    if (typeof options.onProgress === "function") {
      options.onProgress({ done, total: items.length, translated, rejected: rejected.length, ...(preview ? { preview } : {}) });
    }
  };
  report();

  const billing = { exhausted:false };
  const worker = async () => {
    while (!billing.exhausted && cursor < batches.length && !options.signal?.aborted) {
      const index = cursor;
      cursor += 1;
      const batch = batches[index];
      try {
        const result = await runBatch(batch, options, glossaryIndex, billing, queued);
        if (batch[0].plate) {
          for (const item of batch) {
            const target = nameplate(result.accepted.get(item.key));
            const failure = result.failures.find(row => row.key === item.key);
            const refusal = result.rejected.find(row => row.key === item.key);
            for (const copy of item.copies) {
              if (failure) result.failures.push({...failure, key:copy.key});
              else if (refusal) result.rejected.push({...refusal, key:copy.key});
              else if (target) {
                const value = copy.plate.restore(target.name);
                const verdict = validateTranslation(copy.key, value, options, copy);
                if (verdict.ok) result.accepted.set(copy.key, value);
                else result.rejected.push({key:copy.key, reason:verdict.reason});
              }
            }
          }
        }
        failed += result.failures.length;
        budgetHits += result.budgetHits;
        for (const {key, network} of result.failures) {
          // Never persist the provider's message. Keep earlier filter markers
          // so guided resume cannot resend them after a network failure.
          const entry = dict.entries[key];
          if (entry.error !== "E_CONTENT_FILTER") entry.error = network ? "E_NETWORK" : "E_REQUEST_FAILED";
        }
        rejected.push(...result.failures);
        recoveryRequests += result.recoveryRequests;
        recovered += result.recovered;
        for (const [key, value] of result.accepted) {
          const entry = dict.entries[key];
          if (entry) {
            entry.text = value;
            entry.origin = "model";
            preview = { source: key.slice(0, 140), target: value.slice(0, 140) };
            delete entry.error;
            translated += 1;
          }
        }
        for (const rejection of result.rejected) {
          rejected.push(rejection);
          const entry = dict.entries[rejection.key];
          // An unsuccessful manual retry must not opt a previously filtered
          // entry back into guided resume, even if the new failure differs.
          if (entry && entry.error !== "E_CONTENT_FILTER") entry.error = rejection.reason;
        }
      } catch (error) {
        const affected = batch.flatMap(item => [item, ...(item.copies || [])]);
        failed += affected.length;
        const message = error && error.message ? error.message : String(error);
        for (const item of affected) {
          rejected.push({ key: item.key, reason: "request failed: " + message, requestFailed:true });
          const entry = dict.entries[item.key];
          if (!entry.text && entry.error !== "E_CONTENT_FILTER") entry.error = "E_REQUEST_FAILED";
        }
        if (typeof options.log === "function") options.log("batch failed: " + message);
      }
      done += batch.reduce((n,item) => n + 1 + (item.copies?.length || 0), 0);
      report();
    }
  };

  const names = [...plates.values()];
  for (const phase of [priority, names, body]) {
    if (!phase.length || billing.exhausted || options.signal?.aborted) continue;
    if (options.prioritizeTerms) options = { ...options, glossary:databaseGlossary(dict.entries, glossary) };
    if (phase === body && plateFor && options.prioritizeTerms) {
      options.glossary = Object.assign(translatedPlates(dict.entries), options.glossary);
    }
    glossaryIndex = buildGlossaryIndex(options.glossary || {});
    batches = buildBatches(phase === body ? orderDialogue(phase, dict.entries) : phase, options);
    queued = Date.now();
    cursor = 0;
    await Promise.all(Array.from({ length: Math.min(concurrency, batches.length) }, () => worker()));
  }
  // Cancellation is cooperative: in-flight provider requests finish or fail on
  // their own (the openai provider aborts its fetch through the same signal),
  // no new batch is started, and the caller keeps whatever was translated.
  return {
    total: items.length,
    translated,
    rejected,
    failed,
    truncated: rejected.filter(row => row.reason === "E_TRUNCATED").length,
    budgetHits,
    reasoningBudget: rejected.filter(row => row.reason === "E_REASONING_BUDGET").length,
    networkFailed: rejected.filter(row => row.network).length,
    recoveryRequests,
    recovered,
    rewrapped,
    ...(billing.exhausted ? { stopReason:"E_BALANCE" } : {}),
    cancelled: options.signal?.aborted === true,
  };
}
