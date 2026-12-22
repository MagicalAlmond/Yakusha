import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { monitorHistory, summarize } from "../gui/monitor.js";
import { createTrace, readUsage } from "../src/pipeline/metrics.js";
import { openaiProvider } from "../src/pipeline/provider.js";
import { translateDictionary } from "../src/pipeline/translate.js";

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-stats-"));
  t.after(() => fs.rmSync(dir,{recursive:true,force:true}));
  const store = monitorHistory(dir);
  const controller = new AbortController();
  const run = async (size, respond, options = {}) => {
    const provider = openaiProvider({
      model:"requested-model", apiKey:"private-key", baseUrl:"http://localhost:3425/v1",
      fetchImpl:async (_,request) => {
        const {items} = JSON.parse(JSON.parse(request.body).messages[1].content);
        const [status, body] = respond(items);
        return new Response(JSON.stringify(body),{status});
      },
    });
    const session = store.session("private-game", 2);
    const trace = createTrace(session.emit, "text", provider);
    const dict = {entries:Object.fromEntries(Array.from({length:size},(_,i)=>["秘密"+i,{text:"",contexts:[]}]))};
    const result = await translateDictionary(dict, {provider,trace, concurrency:1,signal:controller.signal,
      translationPrompt:"private-guidance",recoverTruncated:true,...options});
    trace.finish(result,dict);
    session.close();
    const task = store.list("private-game").tasks[0];
    return store.report(task.id);
  };
  return {run, store, dir, controller};
}
function good(items, usage) {
  return [200,{model:"reported/one", usage, choices:[{finish_reason:"stop",
    message:{content:JSON.stringify({translations:items.map(({i})=>({i,t:"译文"+i}))})}}]}];
}

test("monitor separates 4 HTTP successes from 126 filtered entries and persists no content", async t => {
  const {run,dir} = fixture(t);
  const {summary:s,rows} = await run(126,()=>[200,{choices:[{finish_reason:"content_filter",message:{content:"private-body"}}],
    usage_unknown:true,usage:{prompt_tokens:0,completion_tokens:0}}]);
  assert.equal(rows.length,4);
  assert.equal(s.httpRate,1);
  assert.equal(s.success,0);
  assert.equal(s.firstRate,0);
  assert.equal(s.completion,0);
  assert.equal(s.pending,126);
  assert.deepEqual(s.failures,{filtered:4});
  assert.equal(s.hitRate,null);
  assert.equal(s.cost,null);
  assert.equal(s.tokens,null);
  const reopened = monitorHistory(dir);
  assert.equal(reopened.list("private-game").current,s.game);
  assert.equal(reopened.report(s.id).summary.pending,126);
  assert.doesNotMatch(fs.readFileSync(path.join(dir,s.id+".json"),"utf8"), /private-|秘密|localhost|apiKey|Bearer/);
  assert.equal(reopened.report("../bad"),null);
  assert.equal(reopened.clear(),true);
  assert.deepEqual(monitorHistory(dir).list().tasks,[]);
});

test("cache ratios are token-weighted with paired denominators and explicit coverage", async t => {
  const {run} = fixture(t);
  const usage = [
    {input_tokens:100, output_tokens:10,input_tokens_details:{cached_tokens:80},output_tokens_details:{reasoning_tokens:4}},
    {prompt_tokens:900,completion_tokens:12,prompt_cache_hit_tokens:180},
    {input_tokens:500,output_tokens:10},
  ];
  const {summary:s} = await run(3,items=>good(items,usage.shift()),{batchSize:1});
  assert.equal(s.hitRate,0.26);
  assert.equal(s.hitRequests,1);
  assert.equal(s.cacheCoverage,2/3);
  assert.equal(s.tokens,1532);
  assert.equal(s.reasoning,4);
  assert.equal(s.cost,1532*2/1e6);
  assert.equal(s.perThousand,s.cost*1000/3);
  assert.deepEqual(s.actual,["reported/one"]);
  assert.equal(s.requested,"requested-model");
  assert.equal(s.audit.review,0);
  assert.equal(readUsage({input_tokens:33,input_tokens_details:{cached_tokens:0}}).cached,0);
  assert.equal(readUsage({prompt_tokens:1,prompt_cache_hit_tokens:2}).cached,null);
  assert.deepEqual(readUsage({unknown:true, input_tokens:0}),{});
});

test("reasoning splits have parents, additional tokens and unique completion counts", async t => {
  const {run} = fixture(t);
  const {rows,summary:s} = await run(4,items=>items.length>2 ?
    [200,{choices:[{finish_reason:"length"}],usage:{prompt_tokens:15,completion_tokens:20,completion_tokens_details:{reasoning_tokens:20}}}] :
    good(items,{input_tokens:10,output_tokens:3}));
  assert.deepEqual(rows.map(r=>[r.parent,r.group]),[[null,1],[1,1],[1,1]]);
  assert.equal(s.firstRate,0);
  assert.equal(s.completion,1);
  assert.equal(s.extra,2);
  assert.equal(s.recovered,4);
  assert.equal(s.tokens,61);
  assert.equal(s.extraTokens,26);
  assert.equal(s.failures.budget,1);
  assert.equal(s.success,2/3);
});

test("partial validation, exact local hits and quality are independent of HTTP success", async t => {
  const {run} = fixture(t);
  let calls = 0;
  const {summary:s} = await run(3,items=>good(++calls===1 ? items.slice(0,1) : items),{glossary:{"秘密0":"固定","秘密":"名称"}});
  assert.equal(s.local,1);
  assert.equal(s.firstRate,0.5);
  assert.equal(s.completion,1);
  assert.equal(s.recovered,1);
  assert.equal(s.success,0.5);
  assert.equal(s.audit.matched,1);
  assert.equal(s.audit.terms,3);
  assert.equal(s.audit.review,2);
});

test("balance, gateway, rate limiting and cancellation are distinct and history survives clearing while live", async t => {
  const {run,controller,store} = fixture(t);
  const statuses = [502,429,402];
  const {summary:s} = await run(4,()=>[statuses.shift(),{}],{batchSize:1});
  assert.deepEqual(s.failures,{request:1,limited:1,balance:1});
  assert.equal(s.requests,3);
  assert.equal(s.state,"balance");
  assert.equal(s.httpRate,0);
  const {summary:cancelled} = await run(3,()=>{
    store.clear();
    assert.equal(store.list().tasks[0].active,1);
    controller.abort();
    throw new Error("private reason");
  });
  assert.equal(cancelled.cancelled,1);
  assert.equal(cancelled.success,null);
  assert.equal(cancelled.state,"cancelled");
  assert.equal(cancelled.pending,3);
  assert.equal(store.list().tasks.length,1);
});

test("nearest-rank latency and incomplete token coverage do not infer missing usage", () => {
  const rows = Array.from({length:20},(_,i)=>({ms:i+1,size:1,accepted:1,status:"ok",http:200,
    ...(i ? {input:1,output:2} : {})}));
  const s = summarize({rows,started:100,ended:1100,total:20,completed:20,price:1});
  assert.equal(s.p50,10);
  assert.equal(s.p95,19);
  assert.equal(s.coverage,0.95);
  assert.equal(s.tokens,null);
  assert.equal(s.cost,null);
  assert.equal(s.perMinute,1200);
  assert.equal(s.tps,null);
});
