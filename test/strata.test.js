import test from "node:test";
import assert from "node:assert/strict";
import { createProvider, listModels } from "../src/pipeline/provider.js";
import { resolveEffective, validateConfigValue } from "../src/cli/config.js";
import { createTrace } from "../src/pipeline/metrics.js";
import { translateDictionary } from "../src/pipeline/translate.js";
import { popupAction } from "../src/pipeline/popup-action.js";
import { validPopup } from "../src/core/popups.js";

const config = {apiFormat:"strata", model:"qwen4-35b-a3b-compact", baseUrl:"http://127.0.0.1:9876/v1"};
const provider = options => createProvider("compatible",{...config,...options});
const completion = text => Response.json({
  choices:[{finish_reason:"stop",message:{content:text,reasoning_content:"private reasoning"}}],
  usage:{prompt_tokens:100,completion_tokens:28,prompt_tokens_details:{cached_tokens:75},
    completion_tokens_details:{reasoning_tokens:0}},
});

test("Strata blocks nonlocal URLs and never inherits cloud credentials",async ()=>{
  assert.equal(validateConfigValue("apiFormat","Strata").value,"strata");
  assert.ok(validateConfigValue("fallbackService",JSON.stringify(config)).ok);
  const resolved = resolveEffective({config},{env:{YAKUSHA_API_KEY:"not-local"}});
  assert.equal(resolved.apiKey.set,false);
  for (const baseUrl of ["https://remote.example/v1","http://localhost.remote.test","http://user@localhost"]) {
    const bad = {...config,baseUrl};
    assert.equal(validateConfigValue("fallbackService",JSON.stringify(bad)).ok,false);
    assert.throws(()=>provider(bad),{code:"E_CONFIG"});
    await assert.rejects(listModels({...bad,fetchImpl:assert.fail}),{code:"E_CONFIG"});
  }
  const requests = [];
  const fetchImpl = async (url,req)=>{
    requests.push({url,req});
    return req.method==="GET" ? Response.json({data:[{id:config.model}]}) : completion("ok");
  };
  const opts = {...config,apiKey:"unused",fetchImpl};
  assert.deepEqual(await listModels(opts),[config.model]);
  for (const effort of ["default","none","low","medium","high"]) {
    const instance = provider({...opts,reasoningEffort:effort});
    assert.equal(await instance.complete({systemPrompt:"translate",userPrompt:"input"}),"ok");
    const body = JSON.parse(requests.at(-1).req.body);
    assert.equal(body.reasoning_effort,effort==="default" ? "none" : effort);
    assert.equal(instance.metrics.effort,body.reasoning_effort);
    assert.equal(body.response_format.type,"json_object");
    assert.equal(body.max_tokens,4096);
    assert.equal(body.messages[1].content,"input");
    assert.equal(requests.at(-1).url,config.baseUrl+"/chat/completions");
  }
  for (const {req} of requests) {
    assert.equal(req.redirect,"error");
    assert.equal(new Headers(req.headers).has("authorization"),false);
  }
});

test("Strata splits a failed local gateway batch once and keeps failures visible", async () => {
  for (const mode of ["recover", "offline", "filter", "remote"]) {
    const sizes = [];
    const instance = provider({
      ...(mode === "remote" ? {apiFormat:"chat-completions",apiKey:"test"} : {}),
      fetchImpl:async (_url, req) => {
        const items = JSON.parse(JSON.parse(req.body).messages[1].content).items;
        sizes.push(items.length);
        if (mode === "recover" && items.length <= 2) {
          return completion(JSON.stringify({translations:items.map(({i})=>({i,t:"你好"}))}));
        }
        return Response.json({error:{code:mode === "filter" ? "content_filter" : "gateway"}},{status:502});
      },
    });
    const entries = Object.fromEntries(["Hello","Morning","Welcome"].map(key=>[key,{text:"",contexts:[]}]));
    const result = await translateDictionary({entries},{sourceLanguage:"en",provider:instance});
    assert.deepEqual(sizes,["recover","offline"].includes(mode) ? [3,2,1] : [3]);
    assert.equal(result.translated,mode === "recover" ? 3 : 0);
    assert.equal(result.failed,["offline","remote"].includes(mode) ? 3 : 0);
    assert.equal(result.recovered,mode === "recover" ? 3 : 0);
    if (mode === "filter") assert.ok(Object.values(entries).every(e=>e.error==="E_CONTENT_FILTER"));
  }
});

test("Strata uses one slot and JSON batches with normal prompt, terms and usage",async ()=>{
  const events = [], requests = [];
  let active=0, peak=0;
  const instance = provider({fetchImpl:async (url,req)=>{
    const body=JSON.parse(req.body);
    const rows=JSON.parse(body.messages[1].content).items;
    requests.push({body,count:rows.length});
    peak=Math.max(peak,++active);
    await new Promise(resolve=>setImmediate(resolve));
    active--;
    return completion(JSON.stringify({translations:rows.map(({i})=>({i,t:"莉娜的家"}))}));
  }});
  const trace = createTrace(e=>events.push(e),"text",instance);
  const dict = {entries:Object.fromEntries(Array.from({length:33},(_,i)=>["リナの家"+i,{text:"",contexts:[]}]))};
  const result = await translateDictionary(dict,{trace,provider:instance,translationPrompt:"use glossary",glossary:{"リナ":"莉娜"}});
  trace.finish(result,dict);
  assert.equal(result.translated,33);
  assert.equal(peak,1);
  assert.deepEqual(requests.map(r=>r.count),[16,16,1]);
  assert.match(requests[0].body.messages[0].content,/use glossary/);
  assert.match(requests[0].body.messages[0].content,/莉娜/);
  assert.equal(events[0].service,"Strata");
  const row=events.find(e=>e.type==="end").row;
  assert.equal(row.cached,75);
  assert.equal(row.reasoning,0);
  assert.doesNotMatch(JSON.stringify(events),/莉娜|private reasoning|use glossary/);
});

const popup = (field,key)=>({key,contexts:["plugins.js:GetInformation:"+field]});
const examples = [
  popup("Get Item Text", "\\I[_icon]_nameを\\C[3]入手！\\n_desc1"),
  popup("Lost Item Text", "_nameを\\C[5]失った…"),
  popup("Get Item Text Num", "_nameを\\C[4]_num個\\C[1]獲得した！"),
  popup("Lost Item Text Num", "_nameを\\C[4]_num個\\C[2]失いました。"),
  popup("Get Gold Text", "_num\\Gを\\C[3]入手した"),
  popup("Lost Gold Text", "_num\\Gを\\C[2]失った"),
];

test("local popup action translation preserves variable order and rejects reversed actions",()=>{
  for(const [index,item] of examples.entries()){
    const plan=popupAction(item);
    assert.ok(plan);
    assert.doesNotMatch(plan.source,/[\\_]|を|個/);
    const correct=index%2 ? "失去了" : "获得了！";
    const restored=plan.restore(correct);
    assert.ok(validPopup(item.key,restored));
    assert.match(restored,index%2 ? /已失去/ : /已获得/);
    assert.doesNotMatch(restored,/を|個|个/);
    if (item.contexts[0].endsWith(" Num")) assert.match(restored,/× _num/);
    assert.equal(plan.restore(index%2 ? "获得" : "丢失"),"");
    assert.equal(plan.restore("山道"),"");
    assert.equal(plan.restore(correct+"\\C[0]"),"");
  }
});

test("local popup mapping is scoped to unambiguous supported templates",()=>{
  const item=examples[0];
  for(const entry of [{...item,contexts:[]},{...item,contexts:[...item.contexts,"dialogue"]},
    {...item,key:item.key+"追加の説明"},{...item,key:"_name"+item.key},
    {...item,key:item.key.replace("入手","失った")}]) assert.equal(popupAction(entry),null);
});

for(const mode of ["strata","sakura"]) test(mode+" reinserts popup actions without affecting ordinary dialogue",async ()=>{
  const item=examples[0], key=item.key, prompts=[];
  const dict={entries:{[key]:{text:"",contexts:item.contexts},"おはよう":{text:"",contexts:[]}}};
  const local={[mode]:true,complete:async ({userPrompt})=>{
    prompts.push(userPrompt);
    const lines=mode==="sakura"?userPrompt.split("\n").slice(1).map(x=>x.slice(4)):JSON.parse(userPrompt).items.map(v=>v.text);
    const texts=lines.map(line=>line==="おはよう"?"早上好":prompts.length===1?"失去了":"获得了");
    return mode==="sakura"?texts.map((t,i)=>"【0"+(i+1)+"】"+t).join("\n"):JSON.stringify({translations:texts.map((t,i)=>({i,t}))});
  }};
  const result=await translateDictionary(dict,{provider:local});
  assert.equal(result.translated,2);
  assert.equal(prompts.length,2);
  assert.doesNotMatch(prompts[0],/_icon|_name|_desc1/);
  assert.doesNotMatch(prompts[1],/おはよう/);
  assert.equal(dict.entries["おはよう"].text,"早上好");
  assert.match(dict.entries[key].text,/已获得/);
  assert.ok(validPopup(key,dict.entries[key].text));
});
