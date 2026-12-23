import fs from "node:fs";
import {randomUUID} from "node:crypto";
import path from "node:path";
import { fingerprint } from "../src/pipeline/metrics.js";

const gameId = root => root ? fingerprint(path.resolve(root).toLowerCase()) : null;
const ratio = (a, b) => b ? a / b : null;
const sum = (rows, key) => rows.reduce((s, row) => s + (row[key] ?? 0), 0);
const available = (rows, key) => rows.some(r => r[key] != null) ? sum(rows, key) : null;

export function summarize(task, now = Date.now()) {
  const {rows, ...header} = task;
  const ended = rows.filter(r => r.status);
  const requests = ended.filter(r => r.status !== "cancelled");
  const first = ended.filter(r => !r.parent);
  const retries = ended.filter(r => r.parent);
  const latency = requests.map(r => r.ms).sort((a,b) => a-b);
  const percentile = p => latency[Math.ceil(p * latency.length) - 1] ?? null;
  const duration = Math.max(0, (task.ended ?? now) - task.started);
  const cache = ended.filter(r => r.input > 0 && r.cached != null);
  const usage = ended.filter(r => r.input != null && r.output != null);
  const failures = {};
  for (const row of ended) if (row.status !== "ok") failures[row.status] = (failures[row.status] || 0) + 1;
  const accepted = sum(ended, "accepted");
  const done = task.completed ?? (accepted + task.local);
  const pending = task.total - done;
  const full = usage.length > 0 && usage.length === ended.length;
  const tokens = full ? sum(usage,"input") + sum(usage,"output") : null;
  const cost = full && task.price ? tokens * task.price / 1e6 : null;
  return {...header, done, pending, duration, requests:requests.length, cancelled:ended.length - requests.length,
    active:rows.length - ended.length, failures, actual:[...new Set(ended.map(r => r.actual).filter(Boolean))],
    httpRate:ratio(requests.filter(r => r.http >= 200 && r.http < 300).length, requests.filter(r => r.http || task.service !== "mock").length),
    success:ratio(requests.filter(r => r.status === "ok").length, requests.length),
    firstRate:ratio(sum(first,"accepted"),sum(first,"size")), completion:ratio(done,task.total),
    extra:retries.length, recovered:sum(retries,"accepted"), codes:sum(ended,"codes"),
    extraTokens:retries.every(r => r.input != null && r.output != null) ? sum(retries,"input") + sum(retries,"output") : null,
    input:available(ended,"input"), output:available(ended,"output"), reasoning:available(ended,"reasoning"),
    cached:available(ended,"cached"), write:available(ended,"write"), coverage:ratio(usage.length,ended.length),
    tokens, cost, perThousand:cost == null ? null : ratio(cost * 1000,done),
    hitRate:ratio(sum(cache,"cached"),sum(cache,"input")), hitRequests:ratio(cache.filter(r => r.cached > 0).length,cache.length),
    cacheCoverage:ratio(cache.length, ended.length),
    p50:percentile(0.50), p95:percentile(0.95), average:ratio(sum(requests,"ms"),requests.length),
    perMinute:ratio(done * 60000,duration), tps:full ? ratio(sum(usage,"output") * 1000,duration) : null,
    eta:!task.ended && first.length >= 3 && accepted && pending ? duration * pending / accepted : null,
    termRate:ratio(task.audit?.matched,task.audit?.terms)};
}

// The history is separate from the diagnostic log. Keep only summaries in memory
// after finishing. A bad file or unwritable profile must never stop a game job.
export function monitorHistory(dir, limit = 60) {
  const live = new Map(), saved = new Map();
  const file = id => path.join(dir, id + ".json");
  let storageError = false;
  function read(id) {
    try { return JSON.parse(fs.readFileSync(file(id), "utf8")); }
    catch { return null; }
  }
  function trim() {
    const sorted = [...saved.values()].sort((a,b) => b.started - a.started);
    for (const task of sorted.slice(limit)) {
      try { fs.unlinkSync(file(task.id)); saved.delete(task.id); }
      catch { storageError = true; }
    }
  }
  if (dir && fs.existsSync(dir)) {
    try {
      for (const name of fs.readdirSync(dir)) {
        if (!/^[a-f0-9-]{36}\.json$/.test(name)) continue;
        const id = name.slice(0,-5), task = read(id);
        if (task?.id === id && Array.isArray(task.rows)) saved.set(id, summarize(task));
      }
      trim();
    } catch { storageError = true; }
  }
  function session(root, price) {
    const ids = new Set();
    function emit(event) {
      const {id, type, row, ...data} = event;
      if (type === "begin") {
        ids.add(id);
        live.set(id, {id, game:gameId(root), price:Number.isFinite(price) && price > 0 ? price : null,
          state:"running", ...data, rows:[]});
        return;
      }
      const task = live.get(id);
      if (!task || !ids.has(id)) return;
      if (type === "start" || type === "end") task.rows[row.seq - 1] = row;
      if (type !== "finish") return;
      Object.assign(task, data);
      ids.delete(id);
      live.delete(id);
      saved.set(id, summarize(task));
      try {
        fs.mkdirSync(dir, {recursive:true});
        fs.writeFileSync(file(id), JSON.stringify(task), {mode:0o600});
        trim();
      } catch { storageError = true; saved.delete(id); }
    }
    function close() {
      for (const id of ids) emit({type:"finish", id, state:"error", completed:0, ended:Date.now()});
    }
    return {emit,close};
  }
  return {
    session,
    recordMemory(root, counts, started) {
      const {emit} = session(root);
      const id = randomUUID();
      emit({id,type:"begin",phase:"memory",service:"Offline",started,total:counts.eligible,local:counts.reused});
      emit({id,type:"finish",ended:Date.now(),completed:counts.reused,state:"done",memory:counts});
    },
    list(root, roots = []) {
      return {current:gameId(root), games:roots.map(gameId), storageError, tasks:[...Array.from(live.values(), task => summarize(task)), ...saved.values()]
        .sort((a,b) => b.started - a.started)};
    },
    report(id) {
      const task = live.get(id) || (saved.has(id) && read(id));
      return task ? {summary:summarize(task), rows:task.rows} : null;
    },
    clear() {
      storageError = false;
      for (const id of saved.keys()) {
        try { fs.rmSync(file(id), {force:true}); saved.delete(id); }
        catch { storageError = true; }
      }
      return !storageError;
    },
  };
}
