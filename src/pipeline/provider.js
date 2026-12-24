import { execFileSync } from "node:child_process";
import path from "node:path";
import { localFormat, localServiceUrl } from "./local-service.js";

/**
 * Translation providers.
 *
 * A provider is any async function that takes a batch of items and returns one
 * translated string per item. Everything else - batching, validation, retries,
 * glossary, progress - lives in the pipeline, so adding a backend is a small,
 * self contained file.
 *
 * Wire formats:
 *
 *   chat-completions   any OpenAI compatible /chat/completions endpoint
 *   responses          the OpenAI Responses API (/responses)
 *   strata             local Qwen4 JSON over chat completions
 *   sakura             local Sakura v1 numbered lines over chat completions
 *
 * The names openai and compatible both build the same provider; the configured
 * apiFormat chooses the endpoint shape. mock is deterministic and used by the
 * test suite and --dry-run.
 *
 * @module pipeline/provider
 */

/**
 * @typedef {object} ProviderContext
 * @property {string} systemPrompt
 * @property {string} userPrompt
 * @property {AbortSignal} [signal]
 */

/**
 * @typedef {object} Provider
 * @property {string} name
 * @property {(context: ProviderContext) => Promise<string>} complete
 */

/**
 * @typedef {object} ProviderOptions
 * @property {string} [baseUrl]
 * @property {string} [apiKey]
 * @property {string} [model]
 * @property {string} [apiFormat] "chat-completions", "responses", "strata" or "sakura"
 * @property {number} [temperature]
 * @property {number} [timeoutMs]
 * @property {number} [maxTokens]
 * @property {string} [reasoningEffort]
 * @property {Function} [fetchImpl] injectable fetch for tests and model listing
 */

const DEFAULT_BASE_URL = "https://api.openai.com/v1";
const API_FORMATS = new Set(["chat-completions", "responses", "sakura", "strata"]);
export const REASONING_EFFORTS = ["default", "none", "low", "medium", "high"];
export const DEFAULT_MAX_TOKENS = 4096;

/**
 * @param {string} message
 * @param {string} code
 */
function providerError(message, code = "E_PROVIDER") {
  const error = new Error(message);
  error.code = code;
  return error;
}

/**
 * An offline provider that "translates" by tagging the source.
 *
 * The default prefix is not empty on purpose: the pipeline rejects a Japanese
 * source that comes back unchanged, so a bare echo would never validate.
 *
 * @returns {Provider}
 */
export function mockProvider(options = {}) {
  const prefix = options.prefix === undefined ? "译:" : options.prefix;
  return {
    name: "mock",
    async complete(context) {
      const payload = JSON.parse(context.userPrompt);
      return JSON.stringify({
        translations: payload.items.map((item) => ({ i: item.i, t: prefix + item.text })),
      });
    },
  };
}

/**
 * @param {string} baseUrl
 * @param {string} apiFormat
 * @param {string} model
 * @param {string} systemPrompt
 * @param {string} userPrompt
 * @param {number} temperature
 * @param {number} maxTokens
 * @param {string} effort
 */
function requestBody(baseUrl, apiFormat, model, systemPrompt, userPrompt, temperature, maxTokens, effort) {
  if (apiFormat === "sakura") return {
    model, temperature, top_p:0.3, max_tokens:maxTokens, stream:false,
    messages:[{role:"system",content:systemPrompt},{role:"user",content:userPrompt}],
  };
  const explicit = effort !== "default";
  const deepSeek = isDeepSeekEndpoint(baseUrl);
  const official = /^https:\/\/api\.openai\.com\/v1$/i.test(baseUrl);
  const sampling = explicit && apiFormat !== "strata" ? {} : {temperature};
  if (apiFormat === "responses") {
    return {
      model,
      instructions: systemPrompt,
      input: userPrompt,
      ...sampling,
      ...(explicit ? {reasoning:{effort}} : {}),
      max_output_tokens: maxTokens,
      text: { format: { type: "json_object" } },
    };
  }
  return {
    model,
    ...sampling,
    ...(official && explicit ? {max_completion_tokens:maxTokens} : {max_tokens:maxTokens}),
    ...(deepSeek ? {thinking:{type:explicit && effort !== "none" ? "enabled" : "disabled"}} : {}),
    ...(explicit && !(deepSeek && effort === "none") ? {reasoning_effort:effort} : {}),
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
  };
}

// Never return the server's explanation: it can quote game text or credentials.
// Only a specific diagnostic or explicit usage evidence warrants extra requests.
function checkProviderResult(body, status, maxTokens) {
  const choice = body?.choices?.[0];
  const reasons = [choice?.finish_reason, body?.incomplete_details?.reason];
  const code = body?.error?.code;
  if (reasons.includes("content_filter") || code === "content_filter") {
    throw providerError("provider filtered this batch", "E_CONTENT_FILTER");
  }
  const limit = reasons.includes("length") || reasons.includes("max_output_tokens");
  const usage = body?.usage;
  const tokens = usage?.completion_tokens_details?.reasoning_tokens ?? usage?.output_tokens_details?.reasoning_tokens;
  const output = usage?.completion_tokens ?? usage?.output_tokens;
  const message = body?.error?.message ?? body?.message ?? body?.error;
  const gatewayLimit = status === 502 && typeof message === "string" &&
    /cut at its length, the whole output spent on reasoning/i.test(message);
  if (gatewayLimit || code === "reasoning_budget_exhausted" ||
      (Number.isInteger(tokens) && tokens > 0 && tokens === output && (limit || tokens >= maxTokens) &&
       !extractProviderText(body, choice ? "chat-completions" : "responses")?.trim())) {
    throw providerError("Reasoning exhausted the output budget. Increase max tokens or lower reasoning effort.", "E_REASONING_BUDGET");
  }
  if (limit) throw providerError("provider reached its output limit", "E_TRUNCATED");
}

/**
 * Pull the assistant text out of either a chat completion or a Responses API
 * body. The raw HTTP shape and the SDK convenience field are both accepted.
 *
 * @param {unknown} body
 * @param {string} apiFormat
 * @returns {string|null}
 */
export function extractProviderText(body, apiFormat = "chat-completions") {
  if (!body || typeof body !== "object") return null;
  if (apiFormat === "responses") {
    if (typeof body.output_text === "string" && body.output_text.length > 0) return body.output_text;
    if (Array.isArray(body.output)) {
      const parts = [];
      for (const item of body.output) {
        if (!item || typeof item !== "object" || !Array.isArray(item.content)) continue;
        for (const part of item.content) {
          if (part && typeof part === "object" && typeof part.text === "string") parts.push(part.text);
        }
      }
      if (parts.length > 0) return parts.join("");
    }
    return null;
  }
  const choice = body.choices && body.choices[0];
  if (!choice || !choice.message || typeof choice.message.content !== "string") return null;
  return choice.message.content;
}

/** A provider-specific environment key must never reach a custom endpoint. */
export function isDeepSeekEndpoint(url) {
  return typeof url === "string" && /^https:\/\/api\.deepseek\.com(?:\/v1)?\/?$/i.test(url);
}

function providerKey(options, baseUrl) {
  if (options.apiKey) return options.apiKey;
  if (!isDeepSeekEndpoint(baseUrl)) return process.env.YAKUSHA_API_KEY || process.env.OPENAI_API_KEY || "";
  return deepSeekKey();
}

export function deepSeekKey(env = process.env) {
  const key = env.DEEPSEEK_API_KEY?.trim();
  if (key || env !== process.env || process.platform !== "win32" || !process.env.SystemRoot) return key || "";
  // Query just this machine variable, without a shell or logging its value.
  try {
    const value = execFileSync(path.join(process.env.SystemRoot, "System32", "reg.exe"), [
      "query", "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment", "/v", "DEEPSEEK_API_KEY",
    ], { encoding:"utf8", windowsHide:true, stdio:["ignore","pipe","ignore"], timeout:2000 });
    return value.match(/^\s*DEEPSEEK_API_KEY\s+REG_(?:EXPAND_)?SZ\s+(.+)$/mi)?.[1].trim() || "";
  } catch { return ""; }
}

/**
 * Any OpenAI compatible chat completion or Responses endpoint.
 *
 * @param {ProviderOptions} [options]
 * @returns {Provider}
 */
export function openaiProvider(options = {}) {
  // 0.10 has no built-in model and no built-in key. A silent gpt-4o-mini
  // fallback made the tool look configured when it was not, and it could only
  // fail later at the endpoint (or, with a third-party base URL, at the wrong
  // endpoint). Both values must come from a flag, an environment variable or
  // the user config file, so a missing setup fails locally before any request.
  const baseUrl = (options.baseUrl || process.env.YAKUSHA_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, "");
  const model = options.model || process.env.YAKUSHA_MODEL;
  const apiFormat = String(options.apiFormat || "chat-completions").toLowerCase();
  const sakura = apiFormat === "sakura";
  const local = localFormat(apiFormat);
  if (local && !localServiceUrl(baseUrl)) throw providerError(apiFormat + " requires a loopback URL", "E_CONFIG");
  const apiKey = local ? null : providerKey(options, baseUrl);
  if (!model) {
    throw providerError("no model configured: pass --model or set YAKUSHA_MODEL", "E_CONFIG");
  }
  if (!local && !apiKey) {
    if (isDeepSeekEndpoint(baseUrl)) throw providerError("DEEPSEEK_API_KEY is not configured", "E_CONFIG");
    throw providerError("no API key configured: pass --api-key or set YAKUSHA_API_KEY or OPENAI_API_KEY", "E_CONFIG");
  }
  if (!API_FORMATS.has(apiFormat)) {
    throw providerError("apiFormat must be chat-completions or responses or sakura or strata", "E_CONFIG");
  }
  const temperature = options.temperature ?? (sakura ? 0.1 : 0.3);
  const timeoutMs = options.timeoutMs || 120000;
  const maxTokens = sakura ? Math.min(options.maxTokens ?? 512,512) : options.maxTokens ?? DEFAULT_MAX_TOKENS;
  const strata = apiFormat === "strata";
  const preferred = options.reasoningEffort ?? "default";
  const effort = sakura ? undefined : strata && preferred === "default" ? "none" : preferred;
  if (!Number.isSafeInteger(maxTokens) || maxTokens < 1 || (!sakura && !REASONING_EFFORTS.includes(effort))) {
    throw providerError("Invalid output limit or reasoning effort", "E_CONFIG");
  }
  const fetchImpl = options.fetchImpl || fetch;

  return {
    name: "openai:" + model + " (" + apiFormat + ")",
    sakura, strata,
    metrics: { model, apiFormat, maxTokens, effort, temperature:local || effort === "default" ? temperature : undefined,
      service:sakura ? "Sakura" : strata ? "Strata" : isDeepSeekEndpoint(baseUrl) ? "DeepSeek" : /^https:\/\/api\.openai\.com\//i.test(baseUrl) ? "OpenAI" :
        /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\]):3425(?:\/|$)/i.test(baseUrl) ? "Magpie" : "compatible" },
    async complete(context) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const abort = () => controller.abort();
      if (context.signal?.aborted) abort();
      else context.signal?.addEventListener("abort", abort, { once: true });
      try {
        const endpoint = apiFormat === "responses" ? "/responses" : "/chat/completions";
        const response = await fetchImpl(baseUrl + endpoint, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...(apiKey ? { authorization: "Bearer " + apiKey } : {}),
          },
          body: JSON.stringify(requestBody(baseUrl, apiFormat, model, context.systemPrompt, context.userPrompt, temperature, maxTokens, effort)),
          redirect:"error",
          signal: controller.signal,
        });
        context.onResponse?.(response.status);
        if (response.status === 402) {
          await response.body?.cancel().catch(() => {});
          throw providerError("Insufficient provider balance (HTTP 402)", "E_BALANCE");
        }
        const text = await response.text();
        let body;
        try {
          body = JSON.parse(text);
        } catch {
          if (response.ok) throw providerError("provider returned invalid JSON");
          body = {message:text};
        }
        context.onResponse?.(response.status, body);
        checkProviderResult(body, response.status, maxTokens);
        if (!response.ok) {
          const error = providerError("provider returned HTTP " + response.status);
          // Only local Strata's gateway failures support the small-batch
          // retry. Explicit filtering and token limits were classified above.
          if (strata && response.status === 502) error.localBatchFailure = true;
          throw error;
        }
        const content = extractProviderText(body, apiFormat);
        if (content === null) throw providerError("provider returned no message content");
        return content;
      } catch (error) {
        if (context.signal?.aborted || ["E_PROVIDER","E_REASONING_BUDGET","E_TRUNCATED","E_CONTENT_FILTER","E_BALANCE"].includes(error?.code)) throw error;
        throw providerError(controller.signal.aborted ? "provider request timed out" : "provider connection failed", "E_NETWORK");
      } finally {
        clearTimeout(timer);
        context.signal?.removeEventListener("abort", abort);
      }
    },
  };
}

/**
 * List models advertised by an OpenAI compatible /models endpoint.
 *
 * The result is sorted and de-duplicated so a picker can render it directly.
 * mock has one synthetic model and never touches the network.
 *
 * @param {ProviderOptions & {provider?: string}} [options]
 * @returns {Promise<string[]>}
 */
export async function listModels(options = {}) {
  const provider = String(options.provider || "openai").toLowerCase();
  if (provider === "mock") return ["mock"];
  if (provider !== "openai" && provider !== "compatible") {
    throw providerError("unknown provider: " + options.provider + " (expected openai, compatible or mock)");
  }
  const baseUrl = (options.baseUrl || process.env.YAKUSHA_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, "");
  if (provider === "compatible" && !options.baseUrl && !process.env.YAKUSHA_BASE_URL) {
    throw providerError("no base URL configured for provider compatible: pass --base-url or configure baseUrl", "E_CONFIG");
  }
  const apiFormat = String(options.apiFormat).toLowerCase();
  const local = localFormat(apiFormat);
  if (local && !localServiceUrl(baseUrl)) throw providerError(apiFormat + " requires a loopback URL", "E_CONFIG");
  const apiKey = local ? null : providerKey(options, baseUrl);
  if (!local && !apiKey) {
    if (isDeepSeekEndpoint(baseUrl)) throw providerError("DEEPSEEK_API_KEY is not configured", "E_CONFIG");
    throw providerError("no API key configured: pass --api-key or set YAKUSHA_API_KEY or OPENAI_API_KEY", "E_CONFIG");
  }
  const timeoutMs = options.timeoutMs || 30000;
  const fetchImpl = options.fetchImpl || fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(baseUrl + "/models", {
      redirect:"error",
      method: "GET",
      headers: apiKey ? { authorization: "Bearer " + apiKey } : {},
      signal: controller.signal,
    });
    const text = await response.text();
    if (!response.ok) throw providerError("provider returned HTTP " + response.status);
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      throw providerError("provider returned invalid JSON");
    }
    if (!body || !Array.isArray(body.data)) throw providerError("provider returned no model list");
    const models = [...new Set(body.data.map((item) => (item && typeof item.id === "string" ? item.id.trim() : "")).filter(Boolean))];
    models.sort((a, b) => a.localeCompare(b));
    return models;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * @param {string} name
 * @param {ProviderOptions} [options]
 * @returns {Provider}
 */
export function createProvider(name, options = {}) {
  const key = String(name || "openai").toLowerCase();
  if (key === "mock") return mockProvider(options);
  if (key === "openai" || key === "compatible") return openaiProvider(options);
  throw providerError("unknown provider: " + name + " (expected openai, compatible or mock)");
}
