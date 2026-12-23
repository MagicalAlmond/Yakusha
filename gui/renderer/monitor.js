window.monitorView = (() => {
  const api = window.yakusha;
  const tr = (zh, en) => uiLanguage === "zh" ? zh : en;
  const names = {
    memory:["翻译记忆","Translation memory"],
    alignment:["行号不匹配","Line mismatch"],
    text:["正文","Text"], retry:["补译","Retry"], trial:["单条试译","Suggestion"], connection:["连接测试","Connection test"], ocr:["图片文字","OCR"],
    partial:["部分完成","Partial"], done:["完成","Complete"], running:["进行中","Running"], error:["中断","Interrupted"],
    ok:["通过","Passed"], limited:["限流","Rate limit"], balance:["余额不足","Insufficient balance"], cancelled:["已取消","Cancelled"],
    overview:["概览","Overview"], trend:["运行趋势","Trends"], requests:["请求明细","Requests"], compare:["模型对比","Compare"],
    game:["游戏","Game"], service:["服务","Service"], requested:["请求模型","Requested"], actual:["响应模型","Reported"], phase:["阶段","Stage"], days:["时间","Time"],
  };
  const name = key => names[key] ? tr(...names[key]) : t("retry." + key);
  const na = () => tr("暂无数据","No data");
  const n = (value, suffix = "") => value == null ? na() : value.toLocaleString(uiLanguage,{maximumFractionDigits:2}) + suffix;
  const pct = value => value == null ? na() : n(value*100,"%");
  const ms = value => n(value," ms");
  const money = value => value == null ? na() : value.toLocaleString(uiLanguage,{maximumSignificantDigits:5});
  const seconds = value => value == null ? na() : n(value/1000," s");
  const date = value => new Date(value).toLocaleString(uiLanguage,{month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hour12:false});
  function el(tag, text, cls) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }
  function button(text, click, cls = "btn") {
    const b = el("button", text, cls);
    b.onclick = click;
    return b;
  }
  const body = $("mon-body"), picker = $("mon-task"), filters = {}, tabs = ["overview","trend","requests","compare"];
  let all = [], current, taskId, tab = "overview", page = 0, ticket = 0, timer, onlyCurrent = false;
  const visible = () => document.body.dataset.page === "monitor";
  const selected = () => all.find(task => task.id === taskId);
  let games = new Map();
  const gameLabel = key => !key ? tr("无项目","No game") : key === current ? tr("当前游戏","Current game") : games.get(key) || "#" + key.slice(0,7);
  const serviceLabel = task => task.service + (task.fallback ? " · " + t("retry.backup") : "");
  function populate() {
    const filtered = all.filter(task => Object.entries(filters).every(([key, input]) => {
      const v = input.value;
      if (!v) return true;
      if (key === "days") return Date.now() - task.started < Number(v)*86400000;
      if (key === "actual") return task.actual.includes(v);
      return task[key] === v;
    }));
    picker.replaceChildren(...filtered.map(task => new Option(
      [date(task.started),name(task.phase),task.requested || task.service,name(task.state)].join(" · "), task.id)));
    if (filtered.some(task => task.id === taskId)) picker.value = taskId;
    taskId = picker.value;
    $("mon-toolbar").hidden = !taskId;
    $("mon-export").disabled = !taskId;
    $("mon-clear").disabled = !all.some(task => task.ended);
  }
  function buildFilters() {
    const group = $("mon-filters");
    group.replaceChildren();
    for (const key of ["game","days","phase","service","requested","actual"]) {
      const input = el("select");
      input.id = "mon-" + key;
      input.setAttribute("aria-label",name(key));
      input.add(new Option(name(key) + " · " + tr("全部","All"), ""));
      const values = key === "days" ? ["1","7","30"] : [...new Set(all.flatMap(row => row[key]).filter(Boolean))];
      if (key === "game" && current && !values.includes(current)) values.unshift(current);
      for (const value of values) {
        const label = key === "game" ? gameLabel(value) : key === "phase" ? name(value) :
          key === "days" ? value + tr(" 天内"," days") : value;
        input.add(new Option(label, value));
      }
      const previous = key === "game" && onlyCurrent ? current : filters[key]?.value;
      if (previous && values.includes(previous)) input.value = previous;
      input.onchange = () => { page = 0; taskId = ""; populate(); draw(); };
      filters[key] = input;
      group.append(input);
    }
    onlyCurrent = false;
    picker.setAttribute("aria-label",tr("选择任务","Select task"));
    $("mon-tabs").replaceChildren(...tabs.map(key => button(name(key), () => {
      tab = key; page = 0; draw();
    }, "mon-tab")));
    populate();
  }
  function panel(title, items) {
    const box = el("section", null, "mon-panel");
    box.append(el("h2", title));
    const list = el("dl");
    for (const [key,value] of items) list.append(el("dt",key),el("dd",value));
    box.append(list);
    return box;
  }
  async function pending(reason) {
    if (!currentDir || (!dictState && !(await loadDictionary()))) return;
    dictQuery = $("dict-search").value = "";
    showPage("dictionary");
    setDictionaryFilter("pending");
    const select = $("pending-reason");
    select.value = ({limited:"request", balance:"untouched", alignment:"invalid"})[reason] || reason;
    select.dispatchEvent(new Event("change"));
  }
  function overview(task) {
    if (task.memory) {
      const m = task.memory, grid = el("div",null,"mon-grid");
      grid.append(panel(tr("离线复用","Offline reuse"),[
        [tr("复用率","Reuse rate"),pct(task.completion)],
        [tr("已复用 / 原空缺","Reused / originally empty"),n(m.reused)+" / "+n(m.eligible)],
        [tr("保留译文","Kept"),n(m.kept)],
        [tr("其中人工编辑","Manually edited"),n(m.manual)],
        [tr("待译","Pending"),n(m.pending)],
      ]),panel(tr("版本变化","Version changes"),[
        [tr("同位置原文变化","Changed at same location"),n(m.changed)],
        [tr("已归档","Archived"),n(m.archived)],
        [tr("跳过冲突","Skipped conflicts"),n(m.conflicts)],
        [tr("模型请求","Model requests"),"0"],
        [tr("应用耗时","Apply time"),ms(task.duration)],
      ]));
      body.append(grid,el("p",tr("按应用时的空缺计算复用率。此记录保留当次结果，不随撤销或后续翻译改变。","Reuse is measured against empty entries at apply time. Undo and later translations do not change this record.")));
      return;
    }
    const cards = el("div", null, "mon-cards");
    const finished = task.ended || ["trial","connection"].includes(task.phase);
    const stats = [
      [finished ? tr("完成条目","Completed") : tr("已通过校验","Validated"),n(task.done)+" / "+n(task.total),tr("剩余 ","Remaining ")+n(task.pending)+" · "+pct(task.completion)],
      [tr("翻译请求成功率","Request success"),pct(task.success),"HTTP "+pct(task.httpRate)+" · "+n(task.requests)+tr(" 次"," requests")],
      [tr("总 Token 用量","Total tokens"),n(task.tokens),tr("用量覆盖率 ","Usage coverage ")+pct(task.coverage)],
      [tr("缓存命中率","Cache hit rate"),pct(task.hitRate),tr("缓存覆盖率 ","Cache coverage ")+pct(task.cacheCoverage)],
    ];
    for (const [key,value,hint] of stats) {
      const card = el("div",null,"mon-stat");
      card.append(el("span",key),el("strong",value),el("small",hint));
      cards.append(card);
    }
    body.append(cards);
    const failures = Object.entries(task.failures);
    if (failures.length) {
      const box = el("div",null,"mon-failures");
      box.append(el("b",tr("异常请求","Exceptions")));
      const jump = current && task.game === current && ["text","retry"].includes(task.phase) && task.ended;
      for (const [reason,count] of failures) {
        const label = name(reason)+" × "+count;
        box.append(jump && reason !== "cancelled" ? button(label+" ↗", () => pending(reason)) : el("span",label));
      }
      if (jump) box.append(el("small",tr("打开当前词典对应的未译分类，已补回的条目不会显示。","Open this category in the current dictionary. Recovered entries are excluded.")));
      body.append(box);
    }
    const grid = el("div",null,"mon-grid");
    grid.append(panel(tr("翻译进度","Translation"),[
      [tr("首次通过率","First pass"),pct(task.firstRate)],
      [tr("最终完成率","Final completion"),task.ended ? pct(task.completion) : na()],
      [tr("本地匹配及排版","Local fills"),n(task.local)],
      [tr("追加请求","Extra attempts"),n(task.extra)],
      [tr("重试补回","Recovered"),n(task.recovered)],
      [tr("追加 Token","Extra tokens"),n(task.extraTokens)],
    ]),panel(tr("Token 分布","Token usage"),[
      [tr("输入","Input"),n(task.input)], [tr("输出","Output"),n(task.output)], [tr("其中推理","Reasoning"),n(task.reasoning)],
      [tr("缓存读取","Cache read"),n(task.cached)], [tr("缓存写入","Cache write"),n(task.write)],
      [tr("请求缓存命中率","Requests with hits"),pct(task.hitRequests)],
    ]),panel(tr("速度与延迟","Performance"),[
      [tr("已用时间","Elapsed"),seconds(task.duration)], [tr("预计剩余","ETA"),seconds(task.eta)],
      [tr("每分钟完成","Entries/min"),n(task.perMinute)], ["Token/s",n(task.tps)],
      [tr("平均延迟","Mean latency"),ms(task.average)], ["P50 / P95",task.p50 == null ? na() : n(task.p50)+" / "+ms(task.p95)],
    ]),panel(tr("质量检查","Quality"),[
      [tr("术语匹配率","Term match"),pct(task.termRate)],
      [tr("自动校正","Auto-corrected"),n(task.audit?.corrected)],
      [tr("残留假名","Residual kana"),n(task.audit?.kana)],
      [tr("控制符拒收次数","Code rejections"),n(task.codes)],
      [tr("待复核条目","Review"),n(task.audit?.review)],
    ]),panel(tr("请求参数","Parameters"),[
      [tr("接口格式","API"),task.format || na()],[tr("批量 / 并发","Batch / concurrency"),task.batchSize+" / "+task.concurrency],
      [tr("推理强度","Reasoning"),task.effort || na()],[tr("输出上限","Output limit"),n(task.maxTokens)],
      [tr("温度","Temperature"),n(task.temperature)],
    ]),panel(tr("费用与其他指标","Cost and availability"),[
      [tr("自填单价 / 百万 Token","Rate / 1M"),money(task.price)],
      [tr("估算总费用","Est. total"),money(task.cost)],
      [tr("每千条成本","Cost / 1k"),money(task.perThousand)],
      [tr("首 Token 延迟","First token"),na()],
      [tr("取消请求","Cancelled"),n(task.cancelled)],
    ]));
    body.append(grid, el("p",tr("用量来自服务，仅汇总已报告的字段。推理和缓存不重复累加。同步请求无首字延迟，未配置价格时不估算费用。","Usage sums reported fields only. Reasoning and cache are not counted twice. Synchronous requests lack first-token timing. No cost estimate without pricing."),"page-note"));
  }
  function table(labels, rows) {
    const wrap = el("div",null,"mon-table");
    const table = el("table");
    for (const [index,row] of [labels,...rows].entries()) {
      const line = el("tr");
      for (const value of row) line.append(el(index ? "td":"th",value));
      table.append(line);
    }
    wrap.append(table);
    body.append(wrap);
  }
  function requests(rows) {
    const per = 40;
    const sorted = [...rows].sort((a,b) => a.group - b.group || a.seq - b.seq);
    const prev = button("‹",()=>{page--;draw();}), next = button("›",()=>{page++;draw();});
    prev.disabled = page === 0;
    next.disabled = (page+1)*per >= sorted.length;
    const bar = el("div",null,"mon-pager");
    bar.append(el("span",tr("按原批次排列，箭头指向追加请求","Grouped by batch. Arrows lead to retries.")),prev,el("span",(page+1)+" / "+Math.max(1,Math.ceil(rows.length/per))),next);
    body.append(bar);
    table([tr("批次","Batch"),tr("请求","Attempt"),"HTTP",tr("状态","Result"),tr("通过","Passed"),tr("请求耗时","Latency"),tr("排队","Queue"),tr("校验","Check"),tr("输入 / 输出","In / out"),tr("缓存","Cached"),tr("推理","Reasoning"),name("actual"),tr("结束原因","Finish")],
      sorted.slice(page*per,(page+1)*per).map(r => [r.group,(r.parent ? "#"+r.parent+" → ":"")+"#"+r.seq,r.http || "—",name(r.status || "running"),
        (r.accepted ?? "–")+" / "+r.size,ms(r.ms),ms(r.queueMs),ms(r.checkMs),n(r.input)+" / "+n(r.output),n(r.cached),n(r.reasoning),r.actual || na(),r.finish || "—"]));
  }
  function trend(task,rows) {
    const width = Math.max(1000, Math.ceil(task.duration / 24));
    const buckets = Array.from({length:Math.max(1, Math.ceil(task.duration/width))}, (_,i) => ({time:seconds(i*width), peak:0, rows:[]}));
    const events = [];
    const index = time => Math.min(buckets.length-1,Math.max(0,Math.floor((time-task.started)/width)));
    for (const r of rows) {
      events.push([r.start,1]);
      if (r.end) events.push([r.start+r.ms,-1]);
      if (r.end) buckets[index(r.end)].rows.push(r);
    }
    let active = 0, cursor = 0;
    for (const [time,delta] of events.sort((a,b)=>a[0]-b[0])) {
      const i = index(time);
      while (cursor<i) buckets[++cursor].peak = active;
      active += delta;
      buckets[i].peak = Math.max(buckets[i].peak,active);
    }
    while (cursor<buckets.length-1) buckets[++cursor].peak = active;
    const graph = el("div",null,"mon-graph");
    const rates = buckets.map(({rows},i) => rows.reduce((s,r)=>s+r.accepted,0)*1000 /
      Math.max(1, Math.min(width, task.duration - i*width)));
    const max = Math.max(1,...rates);
    for (const [i,rate] of rates.entries()) {
      const bar = el("div");
      const label = buckets[i].time+" · "+n(rate)+tr(" 条/秒"," entries/s");
      const meter = el("progress");
      meter.max = max;
      meter.value = rate;
      meter.setAttribute("aria-label",label);
      bar.title = label;
      bar.append(meter,el("small",buckets[i].time));
      graph.append(bar);
    }
    body.append(el("p",tr("通过校验的条目 / 秒，按请求结束时间统计。悬停查看数值。","Validated entries/s by request end time. Hover for values."),"mon-pager"),graph);
    table([tr("开始","Start"),tr("峰值并发","Peak concurrency"),tr("通过条目","Passed"),tr("平均延迟","Avg latency"),"Token",tr("异常","Exceptions")],
      buckets.map(({time,peak,rows}) => [time,peak,rows.reduce((s,r)=>s+r.accepted,0),
        rows.length ? ms(rows.reduce((s,r)=>s+r.ms,0)/rows.length) : na(),
        rows.length && rows.every(r=>r.input!=null && r.output!=null) ? n(rows.reduce((s,r)=>s+r.input+r.output,0)) : na(),
        Object.entries(rows.reduce((acc,r)=>{
          if (r.status!=="ok") acc[r.status] = (acc[r.status] || 0)+1;
          return acc;
        },{})).map(([key,count])=>name(key)+" × "+count).join(" · ") || "—"]));
  }
  function compare(task) {
    const matches = all.filter(r=>r.phase===task.phase && r.baseline===task.baseline);
    body.append(el("p",tr("比较阶段、文本、提示词和术语基线相同的任务，包含其他副本。无法判断模型是否预热。","Same stage, input, prompt and glossary, including other copies. Model warm-up unknown."),"mon-pager"));
    table([name("days"),name("game"),name("service"),name("requested"),name("actual"),tr("批量 / 并发","Batch / concurrency"),tr("完成率","Complete"),tr("条 / 分","Entries/min"),"Token",tr("缓存","Cache"),tr("术语匹配","Terms"),tr("待复核","Review")],
      matches.map(r=>[date(r.started),gameLabel(r.game),serviceLabel(r),r.requested || na(), r.actual.join(", ") || na(),r.batchSize+" / "+r.concurrency,pct(r.completion),n(r.perMinute),n(r.tokens),pct(r.hitRate),pct(r.termRate),n(r.audit?.review)]));
  }
  async function draw() {
    const revision = ++ticket;
    const task = selected();
    $("mon-tabs").hidden = Boolean(task?.memory);
    for (const [i,b] of [...$("mon-tabs").children].entries()) b.setAttribute("aria-pressed",String(tab===tabs[i]));
    if (!task) {
      body.replaceChildren(el("p",all.length ? tr("没有符合条件的任务，请调整筛选。","No matches. Try other filters.") :
        tr("尚无任务。完成一次翻译或测试连接后，指标会显示在这里。","Run a translation or connection test to see metrics here."),"mon-empty"));
      return;
    }
    const report = !task.memory && ["trend","requests"].includes(tab) ? await api.monitorReport(task.id) : null;
    if (revision !== ticket || !visible()) return;
    const info = el("div",null,"mon-meta");
    const details = task.memory ? [gameLabel(task.game),name("memory")] :
      [gameLabel(task.game),serviceLabel(task),name("requested")+" "+(task.requested || na()),name("actual")+" "+(task.actual.join(", ") || na())];
    info.append(el("b", name(task.state)), el("span",details.join("  ·  ")));
    body.replaceChildren(info);
    if (task.memory) return overview(task);
    if (tab==="overview") overview(task);
    if (tab==="requests" && report) requests(report.rows);
    if (tab==="trend" && report) trend(report.summary,report.rows);
    if (tab==="compare") compare(task);
  }
  async function refresh(live = false) {
    if (!visible()) return;
    clearTimeout(timer);
    const library = window.playerView.monitorGames();
    const state = await api.monitorList(currentDir, library.map(item=>item.root));
    if (!visible()) return;
    games = new Map(state.games.map((id,i)=>[id,library[i].title]));
    all = state.tasks;
    current = state.current;
    $("mon-note").textContent = state.storageError ? tr("本地历史读写失败，请检查配置目录。","Local history unavailable. Check your config directory.") :
      tr("本机保留最近 60 个任务，不记录游戏文本、提示词和密钥。","Last 60 tasks on this device. No game text, prompts or keys stored.");
    $("mon-clear").textContent = $("mon-confirm").textContent = tr("清除历史","Clear history");
    $("mon-export").textContent = tr("导出脱敏报告","Export report");
    if (!live || !all.some(r=>!r.ended)) buildFilters();
    else if (![picker,...Object.values(filters)].includes(document.activeElement)) populate();
    await draw();
    if (visible() && (window.playerView.busy() || all.some(r=>!r.ended))) timer = setTimeout(()=>refresh(true),1000);
  }
  picker.onchange = () => {taskId = picker.value; page = 0; draw();};
  $("mon-clear").onclick = () => {
    $("mon-warning").textContent = tr("清除所有游戏的监控历史？已保存的译文和运行中的任务不受影响。","Clear monitor history for all games? Saved translations and running jobs will stay intact.");
    $("mon-dialog").returnValue = "";
    $("mon-dialog").showModal();
  };
  $("mon-dialog").onclose = async () => {
    if ($("mon-dialog").returnValue === "clear") { await api.monitorClear(); refresh(); }
  };
  $("mon-export").onclick = async () => {
    const result = await api.monitorExport(taskId);
    if (result !== null) showToast({title:t("nav.monitor"),detail:result ? tr("已导出报告","Report exported") : tr("导出失败","Export failed"),kind:result?"success":"error",timeout:3500});
  };
  $("play-monitor").onclick = () => {
    onlyCurrent = true;
    for (const input of Object.values(filters)) input.value = "";
    showPage("monitor");
  };
  return {refresh, open(target) {
    clearTimeout(timer);
    if (target !== "monitor") return;
    taskId = ""; page = 0; tab = "overview";
    refresh();
  }};
})();
