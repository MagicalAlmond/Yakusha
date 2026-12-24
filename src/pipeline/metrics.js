/** Only allowlisted counters and identifiers may cross the worker boundary. */
import { createHash, randomUUID } from "node:crypto";
import { verifyDictionary } from "./verify.js";
import { buildGlossaryIndex, mentionedKeys } from "./glossary.js";

export const fingerprint = value => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16);
const count = n => Number.isSafeInteger(n) && n >= 0 ? n : null;
const modelId = s => typeof s === "string" && /^[\w.:/-]{1,100}$/.test(s) && !/(?:^|\/)(?:sk-|bearer|api[-_]?key)/i.test(s) ? s : null;

export function readUsage(u) {
  if (!u || u.unknown === true || u.usage_unknown === true || u.known === false) return {};
  const input = count(u.prompt_tokens ?? u.input_tokens);
  const output = count(u.completion_tokens ?? u.output_tokens);
  const cached = count(u.prompt_tokens_details?.cached_tokens ?? u.input_tokens_details?.cached_tokens ?? u.prompt_cache_hit_tokens);
  const write = count(u.prompt_tokens_details?.cache_write_tokens ?? u.input_tokens_details?.cache_write_tokens ?? u.cache_creation_input_tokens);
  const reasoning = count(u.completion_tokens_details?.reasoning_tokens ?? u.output_tokens_details?.reasoning_tokens);
  return {input, output, cached:input != null && cached > input ? null : cached, write, reasoning};
}

const reasons = {
  E_TRUNCATED:"truncated", E_REASONING_BUDGET:"budget", E_CONTENT_FILTER:"filtered",
  E_BALANCE:"balance", E_NETWORK:"network", E_RESPONSE_FORMAT:"invalid", E_SAKURA_ALIGNMENT:"alignment",
};

function quality(entries, options, corrected) {
  const glossary = options.glossary || {};
  const index = buildGlossaryIndex(glossary);
  let terms = 0, matched = 0;
  for (const [key, entry] of Object.entries(entries)) {
    const hits = [...mentionedKeys(index, key, options.sourceLanguage)];
    for (const name of hits) {
      if (!glossary[name] || hits.some(other => other !== name && other.includes(name) && !key.replaceAll(other, "").includes(name))) continue;
      terms++;
      if (entry.text.includes(glossary[name])) matched++;
    }
  }
  const {problems, counts} = verifyDictionary({entries}, {
    glossary, profile:options.profile, sourceLanguage:options.sourceLanguage,
  });
  return { terms, matched, corrected, review:new Set(problems.map(p => p.key)).size,
    kana:counts.kana || 0, codes:(counts.codes || 0) + (counts.slots || 0) };
}

export function createTrace(emit, phase, provider, fallback = false) {
  if (!emit) return null;
  const id = randomUUID();
  const send = event => emit({id, ...event});
  const meta = provider.metrics || {};
  let batch = 0, serial = 0, keys, options;
  return {
    begin(items, local, settings) {
      options = settings;
      keys = items.map(item => item.key);
      const glossary = Object.entries(settings.glossary || {}).sort(([a],[b]) => a.localeCompare(b));
      send({type:"begin", phase, started:Date.now(), total:keys.length, local,
        service:meta.service || "mock", fallback, requested:modelId(meta.model) || (provider.name === "mock" ? "mock" : null),
        format:meta.apiFormat, maxTokens:meta.maxTokens, effort:meta.effort, temperature:meta.temperature,
        batchSize:settings.batchSize || 40, concurrency:settings.concurrency || 2,
        baseline:fingerprint([keys, glossary, settings.translationPrompt, settings.sourceLanguage, settings.targetLang, settings.profile?.id])});
    },
    batch() { return ++batch; },
    attempt(group, parent, size, queued) {
      const start = Date.now();
      const row = {seq:++serial, group, parent, size, start, queueMs:Math.max(0, start - queued)};
      send({type:"start", row:{...row}});
      let received;
      return {
        seq:row.seq,
        response(status, body) {
          row.http = count(status);
          if (!body) return;
          row.actual = modelId(body.model);
          const finish = body.choices?.[0]?.finish_reason ?? body.incomplete_details?.reason ?? body.status;
          if (["stop","length","content_filter","max_output_tokens","completed","incomplete","failed","tool_calls"].includes(finish)) row.finish = finish;
          if (!body.usage_unknown && !body.usage?.is_unknown) Object.assign(row, readUsage(body.usage));
        },
        received() { received = Date.now(); },
        end(accepted, code, cancelled = false, codes = 0) {
          const end = Date.now();
          const status = cancelled ? "cancelled" : code ? reasons[code] || (row.http === 429 ? "limited" : "request")
            : accepted === size ? "ok" : "invalid";
          send({type:"end", row:{...row, accepted, codes, status, end, ms:(received ?? end) - start, checkMs:received == null ? 0 : end - received}});
        },
      };
    },
    finish(result, dict, corrected = 0) {
      let audit;
      if (dict && result.translated) {
        try {
          const entries = Object.fromEntries(keys.filter(k => dict.entries[k]?.text).map(k => [k, dict.entries[k]]));
          audit = quality(entries, options, corrected);
        } catch { /* A diagnostic must never invalidate a saved translation. */ }
      }
      send({type:"finish", ended:Date.now(), completed:result.translated, audit,
        state:result.cancelled ? "cancelled" : result.stopReason ? "balance" :
          result.translated < result.total ? "partial" : "done"});
    },
  };
}
