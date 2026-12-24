import test from "node:test";
import assert from "node:assert/strict";
import { resolveEffective, validateConfigValue } from "../src/cli/config.js";
import { createProvider, listModels } from "../src/pipeline/provider.js";
import { sakuraHasText, sakuraPlan } from "../src/pipeline/sakura.js";
import { translateDictionary } from "../src/pipeline/translate.js";
import { localServiceUrl } from "../src/pipeline/local-service.js";
import { createTrace } from "../src/pipeline/metrics.js";

const config = {apiFormat:"sakura", baseUrl:"http://127.0.0.1:9876/v1", model:"sakura-v1"};
const dictionary = keys => ({entries:Object.fromEntries(keys.map(key=>[key,{text:"",contexts:[]}]))});
const local = complete => ({sakura:true, complete});

test("Sakura accepts loopback only, including model discovery and stored fallback", async () => {
  for (const host of ["localhost","127.0.0.1","[::1]"]) {
    assert.ok(localServiceUrl("http://" + host + ":8080/v1"));
  }
  assert.ok(validateConfigValue("fallbackService",JSON.stringify(config)).ok);
  const effective = resolveEffective({config},{env:{YAKUSHA_API_KEY:"unused"},flags:{"api-key":"ignored"}});
  assert.deepEqual(effective.apiKey,{set:false,source:null});
  for (const baseUrl of ["https://example.org/v1","http://localhost.example.org","file:///localhost",
    "http://user@localhost","http://127.0.0.1/?x=1","https://localhost/#test"]) {
    const bad = {...config,baseUrl};
    assert.equal(validateConfigValue("fallbackService",JSON.stringify(bad)).ok,false);
    assert.throws(()=>createProvider("compatible",bad), {code:"E_CONFIG"});
    await assert.rejects(listModels({...bad,provider:"compatible",fetchImpl:assert.fail}),{code:"E_CONFIG"});
  }
});

test("Sakura sends its own prompt and no key, reasoning settings or JSON schema", async () => {
  const calls = [];
  const options = {...config,apiKey:"private",maxTokens:8192,reasoningEffort:"high",fetchImpl:async (url,req)=>{
    calls.push({url,req});
    return Response.json(req.method === "GET" ? {data:[{id:config.model}]} :
      {choices:[{message:{content:"【01】莉娜，早上好！"}}]});
  }};
  assert.deepEqual(await listModels({...options,provider:"compatible"}),[config.model]);
  const provider = createProvider("compatible",options);
  const key = "リナ、おはよう！", dict = dictionary([key]);
  const result = await translateDictionary(dict,{provider,glossary:{"リナ":"莉娜"},translationPrompt:"private custom prompt"});
  assert.equal(result.translated,1);
  assert.equal(dict.entries[key].text,"莉娜，早上好！");
  assert.equal(provider.metrics.service,"Sakura");
  assert.equal(provider.metrics.effort,undefined);
  assert.deepEqual(calls.map(c=>c.url),[config.baseUrl+"/models",config.baseUrl+"/chat/completions"]);
  for (const {req} of calls) {
    assert.equal(new Headers(req.headers).has("authorization"),false);
    assert.equal(req.redirect,"error");
  }
  const body = JSON.parse(calls[1].req.body);
  assert.equal(body.max_tokens,512);
  assert.equal(body.temperature,0.1);
  assert.equal(body.stream,false);
  assert.equal(body.reasoning_effort,undefined);
  assert.equal(body.response_format,undefined);
  assert.match(body.messages[1].content,/リナ->莉娜/);
  assert.doesNotMatch(calls[1].req.body,/private/);
});

test("Sakura preserves code-only rows, literal labels, CRLF, indentation and popup slots",async ()=>{
  const key = "　【12】\\C[6]おはよう\\C[0] \r\n%1個\\I[_icon]_name";
  const code = "\\V[1]　%1";
  assert.ok(!sakuraHasText(code));
  assert.ok(sakuraHasText("_Alice"));
  const dict = dictionary([key,code]);
  const prompts = [];
  const provider = local(({userPrompt})=>{
    prompts.push(userPrompt);
    return "【01】早上好\n【02】个";
  });
  await translateDictionary(dict,{provider});
  assert.equal(prompts.length,1);
  assert.doesNotMatch(prompts[0],/\\C|%1|_icon|_name|【12】/);
  assert.equal(dict.entries[code].text,code);
  assert.equal(dict.entries[key].text,"　【12】\\C[6]早上好\\C[0] \r\n%1个\\I[_icon]_name");
});

test("Sakura refuses missing, reordered, duplicate, empty or extra lines before writing",()=>{
  const plan = sakuraPlan([{key:"朝です"},{key:"夜です"}]);
  for (const reply of ["【01】早上","【02】晚上\n【01】早上","【01】早上\n【01】晚上",
    "【01】\n【02】晚上","【01】早上【02】晚上\n【02】晚上","【01】早上\n【02】晚上\n备注"]) {
    assert.throws(()=>plan.decode(reply),{code:"E_SAKURA_ALIGNMENT"});
  }
});

test("Sakura recovers by splitting and reports alignment separately without raw text",async ()=>{
  const dict = dictionary(["朝です","夜です"]);
  const provider = local(({userPrompt})=>userPrompt.includes("【02】") ? "【02】错位\n【01】错位" :
    userPrompt.includes("朝") ? "【01】早上" : "【01】晚上");
  const events = [], trace = createTrace(e=>events.push(e),"text",provider,true);
  const result = await translateDictionary(dict,{provider,trace});
  trace.finish(result,dict);
  assert.equal(result.recovered,2);
  assert.equal(result.recoveryRequests,2);
  assert.deepEqual(Object.values(dict.entries).map(e=>e.text),["早上","晚上"]);
  assert.deepEqual(events.filter(e=>e.type==="end").map(e=>e.row.status),["alignment","ok","ok"]);
  assert.doesNotMatch(JSON.stringify(events),/错位|早上|朝です/);
});

test("Sakura never saves unresolved single-line errors or injected codes",async ()=>{
  for (const response of ["早上","【01】\\C[2]早上"]) {
    const dict = dictionary(["朝です"]);
    const result = await translateDictionary(dict,{provider:local(()=>response),strictCodes:false});
    assert.equal(result.translated,0);
    assert.equal(dict.entries["朝です"].text,"");
    assert.ok(dict.entries["朝です"].error);
  }
});

test("Sakura bounds batches and concurrency, and skips translated rows on resume",async ()=>{
  const keys = Array.from({length:47},(_,i)=>"村"+i+"へ");
  const dict = dictionary(keys);
  const sizes = [];
  let active=0, max=0;
  const provider = local(async ({userPrompt})=>{
    const lines = userPrompt.split("\n").filter(line=>line.startsWith("【"));
    sizes.push(lines.length);
    max=Math.max(max,++active);
    await new Promise(resolve=>setImmediate(resolve));
    active--;
    return lines.map(line=>line.replace("へ","方向")).join("\n");
  });
  const ctl = new AbortController();
  const part = await translateDictionary(dict,{provider,signal:ctl.signal,concurrency:1,
    onProgress:({translated})=>{ if (translated) ctl.abort(); }});
  assert.ok(part.cancelled);
  assert.equal(part.translated,6);
  const resume = await translateDictionary(dict,{provider,batchSize:40,concurrency:12});
  assert.equal(resume.translated,41);
  assert.equal(sizes.reduce((a,b)=>a+b,0),47);
  assert.ok(Math.max(...sizes)<=6 && max<=4);
});

test("Sakura reassembles multi-line quest descriptions atomically after lost numbering",async ()=>{
  for (const broken of [false,true]) {
    const key = "森へ\n\n 山へ\r\n川へ\n海へ";
    const dict = dictionary([key]);
    dict.entries[key].contexts = ["plugins.js:QuestListMenu_v9:QuestDetail"];
    const replies = ["错位","【01】去森林\n【02】上山",broken ? "【02】错位" : "【01】去河边\n【02】去海边"];
    const result = await translateDictionary(dict,{provider:local(()=>replies.shift())});
    assert.equal(result.recoveryRequests,2);
    assert.equal(result.translated,broken ? 0 : 1);
    assert.equal(dict.entries[key].text,broken ? "" : "去森林\n\n 上山\r\n去河边\n去海边");
  }
});

test("Sakura rejects unsupported languages without making a request",async ()=>{
  for (const overrides of [{sourceLanguage:"en"},{targetLang:"French"}]) {
    await assert.rejects(translateDictionary(dictionary(["朝です"]),{provider:local(assert.fail),...overrides}),{code:"E_CONFIG"});
  }
});
