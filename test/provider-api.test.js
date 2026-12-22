/**
 * Wire-format tests for the translation provider (0.13+).
 *
 * openai and compatible both speak two shapes: the classic Chat Completions
 * endpoint and the newer Responses API. These tests pin the request body and
 * the reply extraction for both so a future refactor cannot silently change
 * the wire contract of a configured endpoint.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { createProvider, extractProviderText, listModels } from "../src/pipeline/provider.js";

/** @returns {{ ok: boolean, status: number, text: () => Promise<string> }} */
function reply(body, { ok = true, status = 200, raw } = {}) {
  return { ok, status, text: async () => (raw === undefined ? JSON.stringify(body) : raw) };
}

test("provider: chat completions posts messages and reads choices[0].message.content", async () => {
  const calls = [];
  const provider = createProvider("openai", {
    apiKey: "test-key", model: "demo", apiFormat: "chat-completions",
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return reply({ choices: [{ message: { content: "{\"translations\":[]}" } }] });
    },
  });
  const text = await provider.complete({ systemPrompt: "system", userPrompt: "{\"items\":[]}" });
  assert.equal(text, "{\"translations\":[]}");
  assert.equal(calls[0].url, "https://api.openai.com/v1/chat/completions");
  const body = JSON.parse(calls[0].init.body);
  assert.equal(body.model, "demo");
  assert.equal(body.max_tokens, 4096);
  assert.deepEqual(body.response_format, { type: "json_object" });
  assert.deepEqual(body.messages, [
    { role: "system", content: "system" },
    { role: "user", content: "{\"items\":[]}" },
  ]);
  assert.equal(calls[0].init.headers.authorization, "Bearer test-key");
});

test("provider: HTTP 200 content filtering is not a successful translation", async () => {
  for (const [apiFormat, body] of [
    ["chat-completions", {choices:[{finish_reason:"content_filter", message:{content:"untrusted refusal"}}]}],
    ["responses", {status:"incomplete", incomplete_details:{reason:"content_filter"}, output_text:"partial"}],
  ]) {
    const provider = createProvider("compatible", {
      apiKey:"local", model:"group/test", baseUrl:"http://127.0.0.1:3425/v1", apiFormat,
      fetchImpl: async () => reply(body),
    });
    await assert.rejects(provider.complete({systemPrompt:"demo", userPrompt:"test"}),
      error => error.code === "E_CONTENT_FILTER" && !/untrusted|partial/.test(error.message));
  }
});

test("provider: responses posts instructions/input and reads output_text", async () => {
  const calls = [];
  const provider = createProvider("compatible", {
    apiKey: "test-key", model: "demo", baseUrl: "http://127.0.0.1:8080/v1", apiFormat: "responses",
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return reply({ output_text: "{\"translations\":[]}" });
    },
  });
  const text = await provider.complete({ systemPrompt: "system", userPrompt: "input" });
  assert.equal(text, "{\"translations\":[]}");
  assert.equal(calls[0].url, "http://127.0.0.1:8080/v1/responses");
  const body = JSON.parse(calls[0].init.body);
  assert.equal(body.instructions, "system");
  assert.equal(body.input, "input");
  assert.equal(body.max_output_tokens, 4096);
  assert.deepEqual(body.text, { format: { type: "json_object" } });
  assert.equal(Object.hasOwn(body, "messages"), false);
});

test("provider: responses can read the raw output array when output_text is absent", () => {
  assert.equal(extractProviderText({ output: [{ content: [{ text: "a" }, { text: "b" }] }] }, "responses"), "ab");
  assert.equal(extractProviderText({ output: [] }, "responses"), null);
});

test("provider: an unknown api format is E_CONFIG before any request", () => {
  assert.throws(
    () => createProvider("openai", { apiKey: "k", model: "m", apiFormat: "xml" }),
    (error) => error.code === "E_CONFIG" && /apiFormat/.test(error.message),
  );
});

test("output budget and optional reasoning map to each service without conflicting defaults", async () => {
  for (const [baseUrl,apiFormat,effort,limitKey,thinking] of [
    ["https://api.openai.com/v1","chat-completions","medium","max_completion_tokens"],
    ["https://api.deepseek.com","chat-completions","low","max_tokens","enabled"],
    ["https://api.deepseek.com","chat-completions","none","max_tokens","disabled"],
    ["http://localhost:3425/v1","chat-completions","high","max_tokens"],
    ["http://localhost:3425/v1","responses","low","max_output_tokens"],
  ]) {
    let sent;
    const provider = createProvider("compatible",{baseUrl,apiFormat,apiKey:"test",model:"demo",
      maxTokens:8192, reasoningEffort:effort, fetchImpl:async (_,init) => {
        sent = JSON.parse(init.body);
        return reply({choices:[{message:{content:"ok"}}],output_text:"ok"});
      }});
    await provider.complete({systemPrompt:"s",userPrompt:"u"});
    assert.equal(sent[limitKey],8192);
    assert.equal(Object.keys(sent).filter(k=>k.startsWith("max_")).length,1);
    assert.equal(sent.temperature,undefined);
    assert.equal(sent.thinking?.type,thinking);
    assert.equal(sent.reasoning_effort,apiFormat==="responses" || thinking==="disabled" ? undefined : effort);
    assert.equal(sent.reasoning?.effort,apiFormat==="responses" ? effort : undefined);
  }
});

test("budget diagnostics require evidence and never echo provider content", async () => {
  const gateway = "WorkBuddy: empty reply, cut at its length, the whole output spent on reasoning";
  for (const [status,body,expected] of [
    [502,{error:{message:gateway}},"E_REASONING_BUDGET"],
    [502,{error:{message:"empty reply"}},"E_PROVIDER"],
    [502,{error:{message:"max_tokens not supported"}},"E_PROVIDER"],
    [402,{error:{message:gateway}},"E_BALANCE"],
    [400,{error:{code:"content_filter"}},"E_CONTENT_FILTER"],
    [200,{choices:[{finish_reason:"length"}], usage:{completion_tokens:123,completion_tokens_details:{reasoning_tokens:123}}},"E_REASONING_BUDGET"],
    [200,{choices:[{finish_reason:"length"}], usage:{completion_tokens:123,completion_tokens_details:{reasoning_tokens:120}}},"E_TRUNCATED"],
    [200,{incomplete_details:{reason:"max_output_tokens"}, usage:{output_tokens:4096,output_tokens_details:{reasoning_tokens:4096}}},"E_REASONING_BUDGET"],
    [200,{incomplete_details:{reason:"content_filter"}, usage:{output_tokens:4096,output_tokens_details:{reasoning_tokens:4096}}},"E_CONTENT_FILTER"],
  ]) {
    const provider = createProvider("openai",{apiKey:"test",model:"demo",
      fetchImpl:async () => reply({...body,private:"sensitive"},{status,ok:status===200})});
    await assert.rejects(provider.complete({systemPrompt:"s",userPrompt:"u"}),
      error => error.code === expected && !/sensitive|WorkBuddy/.test(error.message));
  }
  const offline = createProvider("openai",{apiKey:"test",model:"demo",
    fetchImpl:async () => {throw new TypeError("sensitive network details");}});
  await assert.rejects(offline.complete({systemPrompt:"s",userPrompt:"u"}),
    error => error.code === "E_NETWORK" && !error.message.includes("sensitive"));
});

test("provider: listModels sorts and de-duplicates ids", async () => {
  let request;
  const models = await listModels({
    provider: "openai", apiKey: "test-key",
    fetchImpl: async (url, init) => {
      request = { url, init };
      return reply({ data: [{ id: "b" }, { id: "a" }, { id: "b" }, {}] });
    },
  });
  assert.deepEqual(models, ["a", "b"]);
  assert.equal(request.url, "https://api.openai.com/v1/models");
  assert.equal(request.init.method, "GET");
  assert.equal(request.init.headers.authorization, "Bearer test-key");
});

test("provider: listModels mock is offline", async () => {
  assert.deepEqual(await listModels({ provider: "mock" }), ["mock"]);
});

test("provider: listModels needs a key for a real endpoint", async () => {
  await assert.rejects(
    () => listModels({ provider: "compatible", baseUrl: "http://127.0.0.1:8080/v1" }),
    (error) => error.code === "E_CONFIG" && /API key/.test(error.message),
  );
});

test("provider: createProvider names the format so the progress line is honest", () => {
  const provider = createProvider("openai", { apiKey: "k", model: "m", apiFormat: "responses" });
  assert.equal(provider.name, "openai:m (responses)");
});

test("DeepSeek environment credentials only reach the official HTTPS endpoint", async (t) => {
  const previous = process.env;
  process.env = { ...previous, DEEPSEEK_API_KEY:["synthetic","deepseek"].join("-"), YAKUSHA_API_KEY:["synthetic","other"].join("-") };
  t.after(() => { process.env = previous; });
  const fetchImpl = async (url, options) => {
    const official = url.startsWith("https://api.deepseek.com/");
    assert.equal(options.headers.authorization, "Bearer synthetic-" + (official ? "deepseek" : "other"));
    assert.equal(options.redirect, "error");
    if (options.method === "GET") return reply({data:[{id:"sample"}]});
    assert.equal(JSON.parse(options.body).thinking?.type, official ? "disabled" : undefined);
    return reply({choices:[{message:{content:"ok"}}]});
  };
  for (const baseUrl of ["https://api.deepseek.com", "https://api.deepseek.com/v1/",
    "http://api.deepseek.com", "https://api.deepseek.com.example.org", "https://api.deepseek.com@example.org"]) {
    const options = {provider:"compatible", baseUrl, model:"sample", fetchImpl};
    await listModels(options);
    await createProvider("compatible", options).complete({systemPrompt:"test", userPrompt:"test"});
  }
});

test("explicit output limits take precedence over missing or plausible content", async () => {
  for (const [apiFormat, body] of [
    ["chat-completions", { choices: [{ finish_reason: "length", message: { content: "[]" } }] }],
    ["responses", { status: "incomplete", incomplete_details: { reason: "max_output_tokens" } }],
  ]) {
    const provider = createProvider("openai", { apiKey: "test", model: "demo", apiFormat,
      fetchImpl: async () => reply(body) });
    await assert.rejects(provider.complete({ systemPrompt: "", userPrompt: "" }), { code: "E_TRUNCATED" });
  }
});
