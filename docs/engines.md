# 引擎适配器契约（0.74 契约）

> **状态：0.47 覆盖五个引擎——RPG Maker MZ、RPG Maker MV、Ren'Py、RGSS（XP / VX / VX Ace）、Kirikiri。**
> 0.14 交付 GUI 外壳，0.15 加 JSONL 导入，0.16 起 `scan` 载荷带引擎能力位（GUI 据此灰显按钮），
> 0.17 给字典条目加可选的引擎与位置溯源（`engine` / `locator`，`FORMAT` 不变），
> 0.18 给 RGSS 接上原生注入器交付层（`runtime: "inject"`）：`install --native` 把四个
> 原生组件与 `dictionary.txt` 写进 `yakusha/native/`，`launch` 经 `yakusha_injector.exe`
> 启动游戏；0.19 把 `verify --kind` 的未知值从静默过滤改为 `E_USAGE`（命令层校验，adapter 契约不变）；0.49 把同一校验口径推广到 `--kind width` 与 `--max-length` 的组合（adapter 契约不变）；0.50 只让 `install --embed` 在非 RPG Maker 引擎上报 `E_USAGE`（adapter 契约不变）；0.20 只有 GUI 渲染层契约测试与扫描状态重置，adapter 契约不变；0.21 让 `doctor` 与 `launch` 识别被删除或被改动的原生组件；0.22 让 `doctor` 报出安装之后又被修改过的字典；0.23 把这个检查推广到所有快照式交付（Ren'Py 的译文文件与 MZ/MV 的 `--embed` 插件），adapter 契约不变；0.24 只优化 translate 内部的术语表匹配（Aho-Corasick 索引），0.25 修 Ren'Py 译文文件在字典被清空后的过期判断，0.26 只加固字典键的读写（`__proto__` 等原型名按普通条目处理），0.27 只加固 Kirikiri XP3 读取器对损坏/恶意归档的尺寸检查（adapter 契约不变），0.28 给每个 adapter 加 `versions` 版本矩阵，`doctor` 只在版本读不到、未实测或超出区间时多一条 `version` 检查（adapter 契约不变）；0.29 只优化 `data/` 的 XOR 解码探测（按首字节筛选候选 key，20 MB 损坏文件从约 15.7 s 降到约 0.65 s，adapter 契约不变）；0.30 只把字典与 GUI 凭据的写盘改为同目录临时文件加 rename，adapter 契约不变；0.31 给原生安装/卸载加路径包含检查与原子复制，adapter 契约不变；0.32 把安装状态文件与 report/names/glossary 输出也改为原子写，adapter 契约不变；0.33 只给 `verify` 增加 SARIF 报告格式；0.34 只给 `export` 增加 JSONL 输出；0.35 只给 `verify` 增加 `--fail-on` 阈值，0.36 只给 `verify` 增加 `--require-complete`，0.37 只修 markdown 报告表格的 `|` 转义，0.38 只让 verify 的 problem 带出字典条目的 `locator`，0.39 只修 `import --dry-run --create` 的写盘行为，0.40 只给三个报告类输出加字典目标守卫（都不改 adapter 契约）；0.41 只让 `terms` 识别 RGSS 的数据库名表（`.rvdata2` / `.rvdata` / `.rxdata`）；0.42 只修 `install --dry-run` 的写盘行为（插件层与 Ren'Py 层不再写任何文件，RGSS 的 `--native --dry-run` 不变），adapter 契约不变；0.43 只给 `uninstall` 增加 `--dry-run`（各引擎的 `uninstallRuntime` 接受可选的 `{dryRun}`，只影响行为与文本，返回形状不变），adapter 契约不变；0.44 只修 `launch` 对 `www/` 布局的启动目录（项目根仍是 `www/`，启动器与工作目录取上一层，adapter 契约不变）；0.45 只修 `scan` 文本输出里超过 24 字符的文件名与计数之间的空格，0.46 只修 RGSS `install --native --dry-run` 的 `state` 预测（首次安装报 `added`，重装报 `unchanged`；载荷、错误码与 adapter 契约不变）；0.47 只修 Kirikiri `scan` 的 `undecodable` 归档级错误重复归档名（形如 `data.xp3: data.xp3: ...` 改为 `data.xp3: ...`，adapter 契约不变）；0.48 只修 `launch` 对 nw.js 宿主的识别——项目根是 `data/www/` 且 `data/` 里有 `package.json` 加 nw.js 运行时文件时，启动器与 cwd 取 `data/` 里的 `.exe`（项目根、载荷与 adapter 契约不变）；0.51 只把空字符串的选项值当缺值（命令层校验，adapter 契约不变）；0.52 给 `extract` 加 `--prune`（`extractIntoDictionary` 接受可选 `{prune}`，四个引擎的抽取器共用 `mergeExtracted`：先合并、再报告游戏已不含的键，prune 时连同译文删除；返回多 `stale` / `pruned` 两键，adapter 契约不变）；0.53 只让 `import` 对 provenance（`engine` / `locator` / `contexts`）的类型错误显式报 `E_DICTIONARY`（命令层输入校验，adapter 契约不变）；0.54 只精炼 Kirikiri 的 KS 抽取（行首 `@` 的单行标签按标签行处理、`[iscript]`..`[endscript]` 代码块整体跳过，抽取质量修正，adapter 契约不变）；0.55 把行首 `[` 的标签行里剥掉标签后的可见文本也收进字典（宏引用对白 `[「]text」` 不再整行丢失）并让行内标签扫描感知引号属性，抽取质量修正，adapter 契约不变；0.59 只改 `import` 对同源重复行的处理：同译文只应用第一次、计入新的 `duplicates` 键，冲突译文整体拒绝（命令层输入校验，adapter 契约不变）；0.60 只把三个报告写路径的 `-` 与目录目标改为显式报错（adapter 契约不变）；0.61 只让 `translate --limit` 拒绝 0、负数与非整数（命令层校验，adapter 契约不变）；0.62 把同一口径推广到 `--batch-size` / `--char-budget` / `--concurrency` / `--timeout` / `--max-tokens`（命令层校验，adapter 契约不变）；Kirikiri 的交付层仍未拍板（见 §7.8）。
> 0.64 只在命令入口加一条路径检查（不存在 / 不是目录 → `E_NOT_PROJECT`），adapter 契约不变；
> 0.63 只改命令层的读取错误与提示：`translate --glossary` 与 `import --from` 指向目录时改报 `E_IO`（此前分别是 `E_USAGE` + 裸 errno 与裸 `EISDIR`），`translate --context` 零匹配时打 stderr 警告（退出码不变，adapter 契约不变）。
> 0.10 把 MZ 与 MV 包进统一的 adapter，**不搬文件、不重写算法**；0.11 用同一套
> contract 接入 Ren'Py，作为第三个 adapter 挂在 registry 末位；0.12 接入 RGSS，排在
> 第四位，只做到 L1–L3（detect / scan / extract），交付层到 0.18 才补上；0.13 接入
> Kirikiri，排在第五位，同样先只做到 L1–L3；0.74 给它接上 patch 归档交付层
> （`runtime: "patch"`），五引擎至此都有交付层。本文冻结 adapter 的形状、
> 能力矩阵、安装/启动契约与契约测试的落点；引擎之间真正的差异（文本形态、投递方式、
> 控制码语法）下沉到 adapter 与 profile 数据里，不进 `src/pipeline`。

## 1. 目标与非目标

目标：

- CLI 与未来的 GUI 只依赖 `detect()` + adapter 方法，不再在 `bin/yakusha.js` 里
  写 `if (engine === "mz")`。
- 新引擎的接入点固定：一个 `src/engines/<id>/adapter.js` + 一份 fixture + 契约测试。
- 把“引擎能不能做某事”变成数据（`capabilities`），让 GUI 在点击前就能置灰。

非目标：

- 五个引擎从 0.74 起都有交付层：MZ / MV 是插件档，Ren'Py 是翻译资源档，RGSS 是原生
  注入档（`runtime: "inject"`，见 §7.7），Kirikiri 是覆盖归档档（`runtime: "patch"`，见 §7.8）。
  没有 `runtime: null` 的引擎，也没有 CLI 可达的 `E_NOT_IMPLEMENTED`。本版不实现
  Unity / Wolf；原生注入只做了 RGSS 这一个引擎。
  Ren'Py 走引擎自带的 translation 资源档，不是注入档，理由见 [design.md](design.md)。
- 不搬 `src/core` 的文件。RPG Maker 的 adapter 是薄包装，`core` 仍可被库用户直接使用。
- 不实现 `attach`（CDP 调试注入），只登记能力与接口；五个引擎的 `attach` 都是 `false`。

## 2. 目录与注册表

```
src/engines/
  adapter.js        契约常量、能力默认值、detect 结果形状的辅助函数（无引擎逻辑）
  registry.js       按顺序探测；把 engine id 映射到 adapter
  launch.js         exe 发现与 spawn（五引擎共用，见 §8）
  profile.js        RPG Maker 的 profile 数据（prompt / grammar / slots / validate / verify）
  language-pair.js  把 profile 与源语言合成一份 sourceProfile（0.75 起，见 §14）
  mz/adapter.js     包装 mzproject / extract / install / plugin 模板
  mv/adapter.js     同上，差异只在 detect 的 core 文件与 runtime 能力
  renpy/
    adapter.js      Ren'Py adapter：detect / scan / extract / install / uninstall
    project.js      定位 game/、读 config.name 与 config.version、遍历脚本
    extract.js      脚本 → 字典条目；跳过 tl/ 与自己生成的翻译文件
    rpyscript.js    .rpy 词法：哪些字面量算可翻译文本
    rpyc.js         .rpyc 容器：RPC2 槽表 + slot 1 的 pickle
    pickle.js       纯 JS pickle 读取（无依赖、不 eval）
    rpa.js          RPA-3.x / 4.x 归档索引与条目读取（0.83 起）
    runtime.js      生成 / 删除 / 读取 game/yakusha_translation.rpy
    profile.js      Ren'Py 的 profile 数据（{tag} 与 [var] 语法）
  rgss/
    adapter.js      RGSS adapter：detect / scan / extract / install / uninstall（原生注入器，见 §7.7）
    native.js       原生注入器交付层：组件校验、dictionary.txt、安装 / 卸载 / 启动
    project.js      定位 Game.ini / 归档 / Data/，判定 XP / VX / VX Ace 与版本号
    archive.js      RGSSAD / RGSS2A / RGSS3A 三种归档的读（与写，本版未用于交付）
    marshal.js      纯 JS Ruby Marshal 4.8 读写（无 eval、不执行任何对象）
    extract.js      数据文档 → 字典条目；只收玩家能读到的位置（见 §13.3）
    profile.js      RGSS 的 profile 数据（反斜杠转义码语法）
  krkr/
    adapter.js      Kirikiri adapter：detect / scan / extract；install / uninstall 抛桩
    project.js      定位 data/（或根目录本身）下的 .xp3 归档，向上/向下最多 3 层
    xp3.js          纯 JS XP3 容器读：头部、File 索引、info / segm / adlr 子块
    ks.js           .ks 词法：行分类、行内标签剥离、[name_set] 说话人跟踪、[iscript] 代码块跳过、前置标签行的可见文本
    extract.js      归档里的 .ks 脚本 → 字典条目；.tjs 只计数不解析（见 §13.4）
    profile.js      Kirikiri 的 profile 数据（KAG 标签语法）
src/languages/
  index.js          源语言注册表（ja / en）、默认源语言与 pairFor()
  ja.js             日语源：假名判定、日→中 validate / verify 组合
  en.js             英语源：拉丁词判定、英→中 validate / verify 组合
  traditional.js    繁简审计共用的繁体字表（两种源语言都用）
src/index.js        公共门面（见 §10）
```

`registry.js` 导出：

- `getAdapters()`：按 `mz → mv → renpy → rgss → krkr` 顺序返回 adapter 数组。
- `detectProject(startDir)`：返回与 `adapter.detect` 相同的判别式结果，外加 `adapter`。
- `getAdapter(engine)`：按 id 取；未知 id 返回 `null`（不抛）。

探测顺序固定：**MZ → MV → Ren'Py → RGSS → Kirikiri**，这是公开契约
（`src/engines/registry.js:18` 的 `ADAPTERS` 数组顺序，模块头注释也这么写）。一个目录同时有 `js/rmmz_core.js` 与
`js/rpg_core.js` 时按 MZ 处理（与现有 `openProject` 的
`fs.existsSync(MZ_CORE) ? "mz" : "mv"` 一致）。Ren'Py 按 `game/` 下的 `.rpy` / `.rpyc` / `.rpa`
识别、RGSS 按 `Game.ini` / `RGSSAD` 家族归档 / `Data/` 识别、Kirikiri 按
`data/`（或根目录本身）下的 `.xp3` 归档识别，都与 RPG Maker 的 core 文件不重叠；
顺序只影响“五个都不像”时报哪一句。

`detectProject` 遇到 `E_MULTI_ROOT` 立即返回，不再尝试下一个 adapter：多根意味着
用户给的是一个装了多款游戏的目录，换引擎试没有意义。Ren'Py、RGSS 与 Kirikiri 的
`E_MULTI_ROOT` 只出现在各自的搜索里，候选集不会与 RPG Maker 混在一起。

registry 不再用错误文案猜语义：`detectFail` 返回带 `reason` 的类型化结果，
`reason: "not-project"` 表示“这个引擎不匹配，继续试下一个”；
`reason: "incomplete-project"`（缺 `data/`、缺 `js/plugins.js`）立即返回——
那说明引擎已经认出来、只是项目不完整，不该再拿别的引擎去猜。四个通用前缀
（`src/engines/registry.js:27-32` 的 `NOT_PROJECT_PREFIXES`）只保留给没有 `reason` 的
第三方 adapter 做兼容回退。五个都不匹配时返回第一句通用文案，也就是 RPG Maker 那句（见 §4.2）。

RGSS 的 detect 先向上找（`src/engines/rgss/adapter.js:65-74` 的 `containingRoot`，
最多 3 层），再向下 BFS；用户点的是“装了游戏的文件夹”还是“游戏里的 `Data/`”，
都能落到同一个 root。Kirikiri 的 detect 同样先向上找（`src/engines/krkr/adapter.js:60-69`
的 `containingRoot`，最多 3 层），再向下 BFS；`data/` 目录本身也算一个项目根——
用户把目录指到 `data/` 上时，root 就是 `data/` 自己。

## 3. Adapter 形状

```js
export default {
  id: "mz",
  name: "RPG Maker MZ",

  capabilities: {
    extract: true,        // 能抽文本
    export: true,         // 能导出（0.10 起只有 JSON）
    runtime: "plugin",    // 已实现的运行时投递方式：plugin | translation | null
    launch: true,         // 能发现并启动游戏 exe
    debuggable: true,     // 引擎本身支持 CDP 调试（不等于工具已实现 attach）
    attach: false,        // 工具是否实现 attach；0.10 起全为 false
    liveReload: false,    // 改字典后是否自动生效；至今只能手动 reload
  },

  // 只读探测：不抛预期错误、不写盘、不联网。
  // 成功 {ok:true, project}；失败 {ok:false, code, message, candidates?}
  detect(startDir) { ... },

  scan(project) { ... },                 // 文本量统计（CLI scan 的载荷）
  extract(project) { ... },              // 写字典（CLI extract 的载荷）
  installRuntime(project, options) { ... },
  uninstallRuntime(project, options) { ... }, // options.dryRun 只预览，不删/不写
  launch(project, options) { ... },      // {pid, exe, root}
  attach(project, options) { ... },      // 0.10 起只抛出 E_NOT_IMPLEMENTED

  // 引擎版本矩阵；doctor 只报异常（读不到 / 未实测 / 超出区间），
  // 覆盖范围内的版本不额外占一行。kind 为 "range" 或 "values"，
  // 没有版本概念的引擎写 "none" 并给出 reason。
  versions: { kind: "range", min: "1.3.2", max: "1.9.0", tested: ["1.3.2", "1.9.0"] },

  // 引擎专属规则；pipeline 不硬编码 MZ 的转义码
  rules: { controlCodes: true, maxColumns: 0 },
};
```

方法可以返回 Promise；本文不规定同步/异步，调用方一律 `await`。

`project` 就是现有 `openProject()` 的返回对象：

```js
{
  root, engine, pluginDir, dataDir, pluginsFile, indexPath,
  gameTitle,   // System.json 的 gameTitle，可能为 null
  version,     // 引擎版本，例如 "1.7.0"，可能为 null
}
```

adapter 不得改写这个对象；需要派生值时返回新对象。

Ren'Py 的 adapter 用同一个形状，但多两个字段、少一半 project 字段：

```js
{
  id: "renpy",
  name: "Ren'Py",
  capabilities: { extract: true, export: true, runtime: "translation", launch: true,
                  debuggable: false },   // attach / liveReload 为 false
  dataUnit: "scripts",   // doctor 与 scan 的行标：scripts 而不是 data files
  diagnostics(project) { return { extract, dataFiles, translation, sourceLabel: "game/" }; },
  profile: renpyProfile, // {tag} / [var] 语法与判据，见 §14 末尾的 profile 说明
  rules: { controlCodes: true, maxColumns: 0 },
}
```

- `runtime: "translation"`：投递方式是**生成引擎自带的翻译资源**，不是装插件。
  Ren'Py 没有插件系统，也没有可挂的加载回调。
- `pluginDir` / `pluginsFile` / `indexPath` 全为 `null`：目录不存在就不指向一个
  不存在的路径，下游靠 `null` 判断而不是靠 `engine === "renpy"`。
- `dataDir` 是相对 root 的 `"game"`（脚本所在目录），`gameDir` 是它的绝对路径；
  `gameTitle` / `version` 来自 `game/options.rpy` 里的 `define config.name` 与
  `define config.version`，静态读取、不执行脚本，读不到就是 `null`。`gameTitle`
  为 `null` 时回落到项目目录名。
- `dataUnit` 与 `diagnostics` 只有 Ren'Py 与 RGSS 有；CLI 用
  `adapter.dataUnit === "scripts"` 决定打印 `scripts` 还是 `data files`，用
  `diagnostics` 把引擎自己的抽取器与交付状态交给 `doctor`。MZ / MV 不带这两个字段，
  走原有分支。

RGSS 同样用这个形状，带着 `dataUnit: "data files"` 与一个 `diagnostics()`
（`src/engines/rgss/adapter.js:311-343`）：

```js
{
  id: "rgss",
  name: "RGSS",
  capabilities: { extract: true, export: true, runtime: "inject", launch: true,
                  debuggable: false },   // attach / liveReload 为 false
  dataUnit: "data files",              // 不是 scripts
  profile: rgssProfile,                // 反斜杠转义码语法，见 §13.3
  rules: { controlCodes: true, maxColumns: 0 },
}
```

- `runtime: "inject"` 是 0.18 的**诚实取值**：XP / VX / VX Ace 没有插件系统，也没有
  可加载的官方扩展，翻译只能靠向运行中的游戏注入原生 hook 交付（见 §7.7 与
  `src/engines/rgss/native.js`）。能力默认值仍是 `runtime: null`
  （`src/engines/contract.js:31-42`），RGSS 现在显式覆盖成 `"inject"`。
- `diagnostics()` 返回 `{extract, dataFiles, delivery, sourceLabel}`，其中
  `sourceLabel` 是 `"Data/"`，`delivery` 是
  `{path, exists, mode: "inject", language: null, entries, intact, problems, dictionaryStale}`：
  `path` 是 `<game>/yakusha/native`，`exists` 只看 `manifest.json` 在不在（它是我方安装过的凭证；
  组件齐全与否由 `intact` 回答），`intact` 表示 manifest 可读、四个组件与 `dictionary.txt` 都在且
  哈希与 manifest 一致，`problems` 是给人看的问题列表（`<name> is missing` / `<name> has changed` /
  manifest 错误原文），`entries` 是 `dictionary.txt` 的行数，`language` 对 RGSS 恒为 `null`，`dictionaryStale` 表示安装之后项目字典又被改过（当前字典重建出来的 `dictionary.txt` 与安装时那份不一致；字典不存在时为 `false`）。
  `doctor` 直接用它报 `install` / `runtime` 两行（见 §7.7 末段）：`exists` 为真但 `intact` 为假时
  报 `fail` 并给出修复命令。
- `pluginDir` / `pluginsFile` / `indexPath` 全为 `null`，`version` 是字符串
  `"1"` / `"2"` / `"3"`（不是 MZ 那样的 `"1.7.0"`），读不到就是 `null`。

Kirikiri（0.13 接入，0.74 补交付层，第五位）也用这个形状，带着
`dataUnit: "data files"` 与一个 `diagnostics()`（`src/engines/krkr/adapter.js:304-317`）：

```js
{
  id: "krkr",
  name: "Kirikiri",
  capabilities: { extract: true, export: true, runtime: "patch", launch: true,
                  debuggable: false },   // attach / liveReload 为 false
  dataUnit: "data files",              // scan 的行标仍是 data files（数的是归档）
  profile: krkrProfile,                // KAG 标签语法，见 §13.4
  rules: { controlCodes: true, maxColumns: 0 },
}
```

- `runtime: "patch"` 是 0.74 的**诚实取值**：Kirikiri 启动时按
  `data.xp3` → `patch.xp3` → `patch2.xp3` 的顺序加载同名覆盖文件，所以交付不需要
  改游戏自己的归档，只要写一个新的覆盖归档（`src/engines/krkr/patch.js`）。
- `diagnostics()` 的 `sourceLabel` 是 `"xp3 archives"`，`delivery` 是
  `patchStatus()` 的返回值
  `{path, exists, entries, files, mode: "patch", intact, problems, dictionaryStale, archive?}`：
  `path` 是清单 `yakusha/krkr-patch.json` 的绝对路径（未安装时 `null`），`exists`
  只看清单在不在，`intact` 表示清单可读且它指向的归档也在，`problems` 是给人看的
  问题列表（如 `the patch archive is missing`），`entries` / `files` 是安装时的
  字符串数与文件数，`dictionaryStale` 表示安装之后项目字典又被改过。
- `gameTitle` / `version` 恒为 `null`：标题与版本住在加密或可选的配置文件里，
  0.13 不解析（`src/engines/krkr/project.js:117-145` 的注释）；scan 因此显示
  `(untitled)`，engine 行没有版本后缀。

## 4. `detect` 契约

### 4.1 结果

成功：

```js
{ ok: true, project: { root, engine: "mz", ... } }
```

失败：

```js
{ ok: false, code: "E_NOT_PROJECT", message: "..." }
{ ok: false, code: "E_MULTI_ROOT", message: "...", candidates: ["...", "..."] }
```

规则：

1. **预期失败不抛异常。** 找不到项目、同层多项目、缺 `data/`、缺 `plugins.js` 都走
   `{ok:false}`；只有真正的 I/O 异常（EACCES 等）可以抛，CLI 映射成 `E_IO`。
2. **不写盘、不联网、不改全局状态。** RPG Maker 只读 core 文件、`data/`、`js/plugins.js`；
   Ren'Py 只读 `game/` 下脚本的文件名与 `game/options.rpy` 里的两行 `define`；
   RGSS 只读 `Game.ini`、`Data/` 的文件名与归档的目录区
   （`src/engines/rgss/archive.js:343` 的 `openArchive` 只加载头部窗口，最大 64 MiB）；
   Kirikiri 只读目录布局与 `.xp3` 文件名（判断归档是否存在），归档本身的解析留给
   extract，不参与 detect。
3. **幂等。** 同一目录连续调用两次，结果一致（除了文件系统在这期间被改）。
4. **有界搜索。** 从 `startDir` 开始，向上找自身，向下最多 `MAX_SEARCH_DEPTH = 3` 层，
   跳过隐藏目录与 `SKIP_DIRS`；与现有 `findProjectRoot` 完全一致。
5. **顺序稳定。** 多根时 `candidates` 按深度优先排列。第二关键字两组不同（都是既有
   实现，不是新约定）：RPG Maker 用 `localeCompare`（`src/core/mzproject.js:97`），
   Ren'Py、RGSS 与 Kirikiri 用代码元顺序的字符串比较（`src/engines/renpy/project.js:125`、
   `src/engines/rgss/project.js:272`、`src/engines/krkr/project.js:105`）。`candidates` 只列最浅那一层的根——更深的根算是
   “某个候选项目内部的东西”。

### 4.2 错误文案

0.10 沿用现有文案，避免 CLI 测试与用户习惯同时断掉；Ren'Py 的两句是 0.11 新增，
RGSS 的两句是 0.12 新增，Kirikiri 的两句是 0.13 新增：

- `E_NOT_PROJECT`（RPG Maker）：
  `not an RPG Maker project (no js/rmmz_core.js or js/rpg_core.js found in <dir> or up to 3 levels below it)`
- `E_MULTI_ROOT`（RPG Maker）：
  `found N RPG Maker projects under <dir>, pass one of them instead: <roots>`
- 找到根但缺目录：
  - `missing data/ directory in <root>`
  - `missing js/plugins.js in <root>`
- `E_NOT_PROJECT`（Ren'Py）：
  `not a Ren'Py project (no game/ directory with .rpy, .rpyc or .rpa scripts found in <dir> or up to 3 levels below it)`
- `E_MULTI_ROOT`（Ren'Py）：
  `found N Ren'Py projects under <dir>, pass one of them instead: <roots>`
- `E_NOT_PROJECT`（RGSS，`src/engines/rgss/adapter.js:44-52`）：
  `not an RGSS project (no Game.ini, no .rgssad/.rgss2a/.rgss3a archive and no Data/ directory with .rxdata, .rvdata or .rvdata2 files in <dir> or up to 3 levels below it)`
- `E_MULTI_ROOT`（RGSS，`src/engines/rgss/project.js:291-293`）：
  `found N RGSS projects under <dir>, pass one of them instead: <roots>`
- `E_MULTI_ROOT`（RGSS）的候选只列**最浅那一层**的根
  （`src/engines/rgss/adapter.js:82-89` 的 `shallowestRoots`），与其他引擎一致。
- `E_NOT_PROJECT`（Kirikiri，`src/engines/krkr/adapter.js:39-45`）：
  `not a Kirikiri project (no .xp3 archive in <dir> or up to 3 levels below it)`
- `E_MULTI_ROOT`（Kirikiri，`src/engines/krkr/project.js:99-114`）：
  `found N Kirikiri projects under <dir>, pass one of them instead: <roots>`
- `E_MULTI_ROOT`（Kirikiri）的候选同样只列**最浅那一层**的根
  （`src/engines/krkr/adapter.js:77-84` 的 `shallowestRoots`），排序是代码元顺序
  （`src/engines/krkr/project.js:105`）。

哪一句会被看到，由 §2 的注册表规则决定：`detectProject` 只在收到本引擎的通用文案时
继续试下一个 adapter，所以**空目录下用户看到的是 RPG Maker 那句**——它来自第一个
adapter，与“这个目录是什么游戏”无关。同理，随便指一个五个引擎都不像的目录给
`scan`，报的也是 RPG Maker 那句，而不是 RGSS 那句。

adapter 只负责给 `code` + `message`；CLI 负责把它塞进错误信封（`error.code` / `error.message`）。
消息里的路径必须是 adapter 自己解析出的绝对路径。

### 4.3 `openProject` 与 `detect` 的关系

- `src/core/mzproject.js` 的 `openProject()` **保持抛异常**：它是现有库 API，
  已有调用方与测试依赖 `throw`。
- `adapter.detect()` 是它的非抛包装：`try { openProject(dir) } catch (e) { 分类 }`。
- 公共门面同时导出两者：`openProject`（抛）与 `detectProject`（判别式）。
  文档示例优先用 `detectProject`，但 0.10 不删旧 API。
- CLI **只**用 `detectProject`；这样“用户拖错目录”不会变成 stack trace。

## 5. 能力矩阵

| 能力 | MZ | MV | Ren'Py | RGSS | Kirikiri | 含义 |
| --- | --- | --- | --- | --- | --- | --- |
| `extract` | true | true | true | true | true | RM：`data/*.json`，明文或单字节 XOR；Ren'Py：`game/` 下的 `.rpy` / `.rpyc` / `.rpa`；RGSS：`Data/*.rxdata` / `.rvdata` / `.rvdata2` 或 `RGSSAD` 家族归档里的同一批文档；Kirikiri：`data/`（或根目录本身）下 `.xp3` 归档里的 `.ks` 脚本 |
| `export` | true | true | true | true | true | 0.10 起只有 JSON 导出 |
| `runtime` | `plugin` | `plugin` | `translation` | **`inject`** | **`patch`** | RM 装 JS 插件（MZ 包 `onXhrLoad`，MV 包 `loadDataFile` + `onLoad`）；Ren'Py 生成一个翻译脚本；RGSS 注入原生 hook（`install` 自动选择）；Kirikiri 写一个 `patch.xp3` 覆盖归档 |
| `launch` | true | true | true | true | true | 项目根唯一 `.exe`（Ren'Py 发行版的根目录通常就是启动器所在处） |
| `debuggable` | true | **false** | false | false | false | MZ 可被 `--remote-debugging-port` + CDP 驱动；MV 的旧 nw.js 不吃这个参数；Ren'Py 是 Python 引擎，没有 CDP；RGSS 是闭源 C++ 运行时；Kirikiri 的 exe 同样没有 CDP |
| `attach` | false | false | false | false | false | 从 0.10 起就没有实现 |
| `liveReload` | false | false | false | false | false | RM 插件有 `window.__YAKUSHA.reload()`，但没有文件监听；Ren'Py 每次启动重读翻译文件；RGSS 只在启动时读一次 `dictionary.txt`；Kirikiri 没有可重读的文件 |

RGSS 与 Kirikiri 两列的值由 `src/engines/rgss/adapter.js:180-190` 与
`src/engines/krkr/adapter.js:176-183` 固定，并在
`test/engine-contract.test.js:71-94` 里对五个引擎逐个断言
（`ALL_ENGINES = ["mz","mv","renpy","rgss","krkr"]`、
`RUNTIME_TIERS = { mz:"plugin", mv:"plugin", renpy:"translation", rgss:"inject", krkr:"patch" }`）。

三个概念必须分开，否则 GUI 会显示一个点了就报错的按钮：

- `runtime`：**已经实现**的投递方式，0.74 起四档全部落地，没有 `null`：
  - `plugin`（MZ、MV）——装一个 JS 插件，运行时由插件读字典替换显示文本；删掉插件
    条目即还原。
  - `translation`（Ren'Py）——生成引擎自带的翻译资源
    `game/yakusha_translation.rpy`，由引擎自己的 `translate <lang> strings:` 机制
    查表替换；删掉这一个文件即还原。
  - `inject`（RGSS，0.18 起）——`install` 把四个原生组件与 `dictionary.txt`
    写进 `game/yakusha/native/`，`launch` 用 `yakusha_injector.exe` 把 hook DLL 注入游戏进程；
    删掉 `yakusha/native/` 即还原，游戏自己的文件一个都不改（见 §7.7）。
  - `patch`（Kirikiri，0.74 起）——`install` 写一个只含已译 `.ks` 的覆盖归档
    （默认 `data/patch.xp3`）与清单 `yakusha/krkr-patch.json`；引擎按归档顺序加载，
    后加载的同名文件覆盖 `data.xp3` 里的原件。删掉这两个文件即还原，游戏自己的归档
    一个都不改（见 §7.8）。
  - 四档的共同点都是“加文件 / 加目录、删掉即还原”，区别在谁执行替换：`plugin` 是
    yakusha 的插件，`translation` 是引擎本身，`inject` 是注入进进程的 native hook，
    `patch` 是引擎自己的归档覆盖顺序。
    `debug` 仍是预留枚举。
- `debuggable`：**引擎本身**是否支持 CDP。MZ 为 true，是实测结论；不代表工具能用。
- `attach`：**工具是否实现** attach。从 0.10 起所有引擎都为 false，RGSS 与 Kirikiri 也一样
  （`src/engines/rgss/adapter.js:283-285`、`src/engines/krkr/adapter.js:259-261` 都抛共享的
  `notImplemented("attach")`）；GUI 只有它为 true 才显示“调试注入”。

MV 的 `debuggable:false` 有实测依据：2019/2020 年的 nw.js 版本传
`--remote-debugging-port` 不监听；MZ 1.7.0 可以监听并执行 `Runtime.evaluate`。
未来若发现某个 MV 版本可调试，应改成“按版本判断”，而不是全局 true。

### 5.1 引擎版本矩阵与 `doctor`

每个 adapter 用 `versions` 声明自己认识的版本；`doctor` 把检测到的 `project.version` 与它比较，只在异常时追加一条 `version` 检查（正常版本不占一行）：

| 引擎 | `versions` | 判定 |
| --- | --- | --- |
| RPG Maker MZ | `{kind:"range", min:"1.3.2", max:"1.9.0"}` | 区间外 `warn`；读不到或不认识 `info` |
| RPG Maker MV | `{kind:"range", min:"1.6.1", max:"1.6.2"}` | 同上 |
| Ren'Py | `{kind:"none"}` | 项目里的 `config.version` 是游戏自己的版本，不是 Ren'Py 运行时版本，没有可比较的矩阵 |
| RGSS（XP/VX/VX Ace） | `{kind:"values", values:["1","2","3"], tested:["1","2","3"]}` | 值不在列表 `warn`；三版均已实测，不再追加 `info` |
| Kirikiri | `{kind:"none"}` | XP3 归档不记录引擎版本，没有可比较的矩阵 |

`versions` 是 adapter 的只读数据字段，不是 `capabilities` 的一部分，也不进 `scan` 载荷；GUI 和文档只把它当说明性元数据。版本比较是数字逐段比较（`1.7` 等于 `1.7.0`），`v1.7.0` 这类带前缀的字符串按“不认识”处理并记 `info`，不猜。

## 6. MZ / MV 的差异

| 项 | MZ | MV |
| --- | --- | --- |
| core 文件 | `js/rmmz_core.js` | `js/rpg_core.js` |
| 引擎版本 | core 里 `vX.Y.Z` | 同上 |
| 实测区间 | 1.3.2–1.9.0 | 1.6.1–1.6.2 |
| 数据目录 | `data/` | `data/` |
| 明文 | 是 | 通常是；也可能单字节 XOR |
| 插件钩子 | `DataManager.onXhrLoad` | `DataManager.loadDataFile` + `onLoad`（按对象身份认领） |
| CDP | 可用 | 旧版本不可用 |

MV 的插件路径不是“计划”：`src/plugin/YAKUSHA_Translator.js` 已经有
`installMvHook`（包 `loadDataFile` 记录 `(name, src)`，再包 `onLoad` 用
`window[entry.name] === object` 认领），并已在 4 款 MV 游戏上跑通。
adapter 只是把“装哪个插件、怎么探测”变成统一接口，不改变运行时行为。

### 6.1 Ren'Py 与两者的差异

| 项 | MZ / MV | Ren'Py |
| --- | --- | --- |
| 数据形态 | `data/*.json`，明文或单字节 XOR | `game/` 下的 `.rpy` 明文与 `.rpyc` 编译文件 |
| 识别依据 | `js/rmmz_core.js` / `js/rpg_core.js` | `game/` 直接下层存在 `.rpy` 或 `.rpyc` |
| 引擎版本来源 | core 文件里的 `vX.Y.Z` | `game/options.rpy` 的 `define config.version`；没有就是 `null` |
| 投递 | 装插件，运行时读字典 | 生成 `game/yakusha_translation.rpy`，引擎自己查表 |
| 卸载 | 删插件文件 + 摘 `$plugins` 条目 + 从备份还原 `plugins.js` | 只删那一个翻译文件 |
| 备份 | `js/plugins.js.yakusha-backup` | 不需要（不改任何原有文件） |
| 计数单位 | data files（`data/` 下的文件数） | scripts（实际解码成功的脚本数） |
| 控制码 | `\\C[6]`、`\\N[1]` 这类转义码 | `{b}` / `{color=#ff0000}` 文本标签与 `[player_name]` 插值 |
| 占位符校验 | `%1` 形式的数字槽 | `[...]` 形式的插值 |
| 只读来源 | 不读 `js/plugins/*.js` | 跳过 `game/tl/`（引擎自己的翻译目录）与自己生成的翻译文件 |

控制码与占位符的语法差异由 profile 数据承担（`src/engines/profile.js`、
`src/engines/renpy/profile.js`、`src/engines/rgss/profile.js` 与
`src/engines/krkr/profile.js`），`rules` 仍是
`{controlCodes:true, maxColumns:0}` 三键不变，pipeline 里没有引擎特判。

### 6.2 RGSS 与前三个的差异

| 项 | MZ / MV / Ren'Py | RGSS（XP / VX / VX Ace） |
| --- | --- | --- |
| 数据形态 | `data/*.json` 明文或单字节 XOR；Ren'Py 是 `.rpy` / `.rpyc` | Ruby Marshal 二进制：`Data/*.rxdata`（XP）、`*.rvdata`（VX）、`*.rvdata2`（VX Ace）；打包版把这批文档放进 `Game.rgssad` / `.rgss2a` / `.rgss3a` 归档 |
| 识别依据 | `js/rmmz_core.js` / `js/rpg_core.js`；Ren'Py 是 `game/` 直接下层的 `.rpy` / `.rpyc` | `Game.ini`（大小写不敏感）、`Game.rgss{ad,2a,3a}` 归档，或 `Data/` 下有 `.rxdata` / `.rvdata` / `.rvdata2`（`src/engines/rgss/project.js:214-236`） |
| 引擎版本来源 | core 文件里的 `vX.Y.Z`；Ren'Py 是 `options.rpy` 的 `define config.version` | 归档扩展名 → `Game.ini` 的 `Library=`（`RGSS300`/`301`→3、`RGSS200`-`202`→2、`RGSS100`-`104`→1）→ `Scripts=` 的扩展名 → `Data/` 里的文件扩展名 → `null`；值域是字符串 `"1"` / `"2"` / `"3"`（`src/engines/rgss/project.js:309-326`） |
| 投递 | 装插件 / 生成翻译资源 | **注入原生 hook**（`install` 写 `yakusha/native/`，见 §7.7） |
| 卸载 | 删插件文件 + 摘 `$plugins` 条目 + 还原备份；Ren'Py 删那一个翻译文件 | **删 `yakusha/native/` 目录**（不改游戏文件，见 §7.7） |
| 备份 | `js/plugins.js.yakusha-backup`；Ren'Py 不需要 | **无**（不改任何原有文件；原生层自己的目录由 `manifest.json` 认领） |
| 计数单位 | data files（`data/` 下的文件数）；Ren'Py 是 scripts | data files，但含义是**实际解码成功的文档数**——打包版磁盘上没有文件可数，只能数归档里读到的文档（`src/engines/rgss/extract.js:421-423`） |
| 控制码 | 反斜杠转义（如 `\C[6]`、`\N[1]`）；Ren'Py 是 `{b}` / `[var]` | `\C[n]`、`\V[n]`、`\N[n]`、`\i[n]`、`\!` 等，**同样是反斜杠转义，与 MZ / MV 同族**，所以直接复用 `src/core/textkey.js` 的 tokenizer（`src/engines/rgss/profile.js:22`） |
| 只读来源 | 不读 `js/plugins/*.js`；Ren'Py 跳过 `game/tl/` 与自己生成的翻译文件 | 跳过 `@note` 与所有资源名字段；不含玩家文本的文档根本不打开（见 §13.3） |

### 6.3 Kirikiri 与前四个的差异

| 项 | MZ / MV / Ren'Py / RGSS | Kirikiri |
| --- | --- | --- |
| 数据形态 | `data/*.json` 明文或单字节 XOR；Ren'Py 是 `.rpy` / `.rpyc`；RGSS 是 Ruby Marshal 文档与 `RGSSAD` 家族归档 | XP3 容器归档（`data/` 直接下层，或根目录本身），里面的 `.ks` 脚本承载文本 |
| 识别依据 | core 文件 / `game/` 下脚本 / `Game.ini` 与 RGSSAD 家族 / `Data/` | `data/`（或根目录本身）直接下层存在 `.xp3`（`src/engines/krkr/project.js:49-51`） |
| 引擎版本来源 | core 文件 / `options.rpy` / `Game.ini` 的 `Library=` | **恒为 `null`**：版本住在加密或可选的配置文件里，0.13 不解析 |
| 投递 | 装插件 / 生成翻译资源 / 注入原生 hook | **写 `patch.xp3` 覆盖归档**（只含已译 `.ks`，外加清单 `yakusha/krkr-patch.json`，见 §7.8） |
| 卸载 | 删文件还原 / Ren'Py 删一个文件 / 删 `yakusha/native/` | **删归档与清单**（游戏自己的归档不动） |
| 备份 | `js/plugins.js.yakusha-backup` / 不需要 / 无（清单认领） | **无**（不改任何原有文件；清单认领自己写的归档） |
| 计数单位 | data files / scripts / data files（RGSS 是解码成功的文档数） | data files，含义是**成功打开的 XP3 归档数**（`src/engines/krkr/extract.js:94-104`；自身 patch 归档被跳过） |
| 控制码 | 反斜杠转义 / `{b}` 文本标签 / 反斜杠转义 | `[r]`、`[er]`、`[emb exp=...]` 等 KAG 方括号标签；`[[` 转义出字面 `[`（`src/engines/krkr/profile.js:31-64`） |
| 占位符校验 | `%1` / `[...]` / 反斜杠槽位 | `%N` 形式的数字槽（`src/engines/krkr/profile.js:100`）；方括号标签已按控制码比较，不重复报 |
| 说话人 | 不追踪（speaker 命令靠字典键形态） | `.ks` 里 `[name_set name=...]` 被逐行跟踪（`src/engines/krkr/ks.js:121-134`，含 `@name_set` 单行形式），但 0.13 的字典不存说话人 |
| 只读来源 | 不读插件 / 跳过 `game/tl/` / 跳过 `@note` 与资源字段 | `.tjs` 脚本**只计数不解析**——TJS 是编程语言，不懂代码就翻字符串不安全（`src/engines/krkr/extract.js:98-102`） |

## 7. 安装 / 卸载契约

安装的产物按 `capabilities.runtime` 分档，载荷键名相同（6 个 / 5 个），只是 Ren'Py
与 RGSS 下部分键恒为 `null` / `false`。下面 7.1–7.4 是插件档（MZ / MV），7.5–7.6 是
translation 档（Ren'Py），7.7 是 inject 档（RGSS，原生注入器），7.8 是 patch 档
（Kirikiri，覆盖归档）。四个能装的档位都接受 `--dry-run`，也都不写游戏自己的文件。

### 7.1 写哪些文件（插件档）

- 插件：`<root>/js/plugins/YAKUSHA_Translator.js`
- 注册：`<root>/js/plugins.js` 的 `$plugins` 数组里一条
- 备份：`<root>/js/plugins.js.yakusha-backup`（只在首次安装时创建）

除此之外不写任何游戏文件。不写 `data/`，不改 exe，不写注册表。

### 7.2 安装

1. 读 `plugins.js`；解析失败 → `E_IO`（消息指出行/原因，不带 stack）。
2. 没有备份时复制一份；已有备份时比对“当前 `plugins.js` 去掉自己那条”与备份，
   不一致则返回 `staleBackup: true` 并 warn（不覆盖备份）。
3. 用 `src/core/fields.js` 重新生成 `RULES`，把插件模板写到 `js/plugins/`。
4. 把 `$plugins` 里的条目 upsert（同名替换，不重复添加），保留原文件的尾逗号与
   LF/CRLF 风格。
5. 返回 `{pluginPath, registered:true, backupPath, createdBackup, staleBackup, state}`。
6. **幂等**：连续安装两次，文件内容一致（除了新生成的 `RULES` 与版本号本来就相同），
   `$plugins` 里不会出现两条。

`--embed`：把字典条目编译进插件（`EMBEDDED` 块），适合离线分发；需要字典存在，
否则 `E_NO_DICTIONARY`。这个标志只对 RPG Maker 插件层有意义：0.50 起在 Ren'Py 上是
`E_USAGE`（§7.6），在 RGSS / Kirikiri 上直接落到各自的交付层错误，不再先读字典（§7.7、§7.8）。卸载仍然只删插件文件、摘注册条目，不留内嵌数据在别处。
内嵌内容是安装时的快照：0.23 起 `doctor` 会比较当前字典与插件里的 `EMBEDDED` 块，
不一致时把 `install` 与 `runtime` 都记成 `warn`，提示重跑 `install --embed`；
`verdict` 仍是 `usable`、退出 0，不会自动更新插件。

### 7.3 卸载

1. 删插件文件。
2. 从 `$plugins` 摘掉自己那条。
3. 有备份时比对“当前 `plugins.js`”与备份：
   - 一致（只差自己那条）→ 用备份逐字节还原，删备份，`restored:true`；
   - 不一致（游戏更新 / 用户装了别的插件）→ 不还原，保留备份，`drifted:true`，
     `keptBackup` 指向它。
4. 返回 `{removed, restored, backupPath, drifted, keptBackup}`。
5. **幂等**：没装时卸载返回 `removed:false`，不报错。

### 7.4 路径 containment

所有写入/删除前：

- 对 `project.root` 与目标路径做 `realpath`（目标不存在时对父目录做）。
- 目标必须仍在 root 内（Windows 大小写不敏感比较）；否则 `E_IO`，
  消息说明“refusing to write outside the project root”。
- 拒绝把 `plugins.js` 的备份写到项目外；拒绝跟随指向项目外的符号链接。
- 不把 containment 当“防恶意游戏”的完整沙箱：游戏文件仍是不可信输入，
  但本版只读 JSON / JS / `.rpy` 文本 / `.rpyc` 容器 / Ruby Marshal 字节，不执行它们，
  也没有一条路径会把游戏代码跑起来。

### 7.5 写哪些文件（translation 档，Ren'Py）

只有一个文件：`<root>/game/yakusha_translation.rpy`。

- 直接放在 `game/` 下，**不**放 `game/tl/`。`tl/` 是 Ren'Py 自己的翻译目录，
  yakusha 既不写它、扫描时也跳过它（见 §13.2）。
- 不改 `options.rpy`、不改任何原有脚本、不建备份。卸载就是删这一个文件，
  其他字节一个不动。

文件内容三段：

```renpy
# Generated by yakusha. Do not edit by hand.
# （若干行注释：这是 yakusha 生成的一次性文件，删掉即卸载）

init python:
    if config.default_language is None:
        config.default_language = "schinese"

translate schinese strings:

    old "原文"
    new "译文"
```

- 第二段只在 `config.default_language` 仍是 `None` 时设置语言：玩家自己在设置里
  选过的语言存在 `_preferences.language` 里，不能被覆盖。
- 第三段的 `old` / `new` 对来自字典里**已翻译**的条目：按原文排序、按原文去重
  （同一个 `old` 出现两次会让 Ren'Py 启动即报错），跳过空串与空白串。
- 字符串按 `renpy.translation.quote_unicode` 的规则转义：反斜杠加倍、双引号转义、
  七个控制字符写成 `\a \b \f \n \r \t \v`；`{tag}` 与 `[var]` 原样通过。
- 一条译文都没有时 `install` **不写空文件**，而是报 `E_NO_DICTIONARY`（§7.6）：
  空文件在运行时什么也不做，静默失败比报错更难查。库层的 `installTranslation`
  拿到空列表时只写文件头，不报错——那是库调用方的责任。

### 7.6 安装与卸载（translation 档）

安装的前置条件与 7.2 的 `--embed` 类似（`--embed` 本身在 Ren'Py 上是用法错误，见本节末），
但这里是硬性的两条 `E_NO_DICTIONARY`：

- 没有字典 → `no dictionary yet: <file> - run: yakusha extract <game>`
- 有字典但一条都没译 → `the dictionary has no translated entries yet - run: yakusha translate <game>`

语言名必须是 Python 标识符（`^[A-Za-z_][A-Za-z0-9_]*$`，且不能是 `None` /
`True` / `False`），否则 `E_USAGE`：
`invalid Ren'Py language name: "<value>" (expected a Python identifier such as "schinese")`。
0.11 起命令行就没有选语言的入口，固定写 `schinese`；只有库调用能传别的语言名。

- **幂等**：重写内容一致时不改文件时间戳，`state` 停在 `unchanged`，
  `created` / `changed` 均为 `false`。
- **译文文件是快照**：0.23 起 `doctor` 会用当前字典重新生成一遍内容并与
  `game/yakusha_translation.rpy` 比较；安装后改过字典（`translate` / `import` /
  手工编辑）时 `install` 与 `runtime` 都记 `warn`，提示重跑 `install`，
  `verdict` 仍是 `usable`、退出 0。0.25 起即使字典里的译文被全部清空（重新生成
  的译文文件不带任何 `old`/`new` 条目），也会判成过期。`dictionaryStale` 只在
  adapter 的 `translation` 状态里，不是 JSON 载荷键。
- **载荷仍是那 6 个键**：`pluginPath`（生成的 `.rpy` 绝对路径）、
  `registered`（恒 `true`，文件存在即注册）、`state`（`added` / `unchanged`），
  `backupPath` / `createdBackup` / `staleBackup` 恒为 `null` / `false`。
  adapter 还返回 `entries` 与 `language`，但**不进 JSON 信封**——它们只用于文本模式
  的 `strings    : N (schinese)` 那一行。
- **`--embed` 是用法错误（0.50 起）**：翻译文件本身就是投递物，old/new 对已经写在
  文件里，没有“嵌进插件”这一档可切换。`install --embed` 在 Ren'Py 上报 `E_USAGE`、
  退出 2，消息 `install --embed applies to RPG Maker games only: the Ren'Py
  translation script already contains the translations`，一个文件都不写
  （`src/cli/runner.js:886-891`）；去掉标志的普通 `install` 照常工作。
  0.11–0.49 这个标志是语法合法的空操作：产物与不带它时逐字节相同，只在零已译
  条目时先撞上 `E_NO_DICTIONARY` 的字典前置检查——静默忽略一个用户明确要求的
  动作，与 0.18 把 `--native` 限制在 RGSS 上的口径相反，故改报错。
- **卸载**：只删 `game/yakusha_translation.rpy`。`removed` 为 `false` 表示它本来
  就不在（不报错）；`restored` 恒 `false`，`backupPath` 与 `keptBackup` 恒 `null`，
  `drifted` 恒 `false`。没有“漂移”概念：没有第三方会改这个文件。
- **containment**：写之前对最近的存在祖先做 `realpath`，目标逃出项目根就
  `E_IO` `refusing to write outside the project root: <target>`。

### 7.7 RGSS：原生注入器（`inject`，0.18 起）

RGSS 的 `capabilities.runtime` 是 `"inject"`。交付方式是把一组原生组件装到游戏目录下，
启动时由注入器把 hook DLL 注入游戏进程，再由 `bootstrap.rb` 在游戏的 Ruby VM 里把
`dictionary.txt` 接到 `load_data` 上。**游戏自己的文件一个都不改**，所有产物都在
`<game>/yakusha/native/`，`uninstall` 删掉这个目录即还原。

命令：

```
yakusha install <game-dir> [--native] [--dry-run] [--json]
yakusha uninstall <game-dir>
```

- 0.71 起 CLI 的普通 `install` 对 RGSS 自动选择原生注入器；`--native` 仍被接受，只是
  0.18–0.70 脚本的兼容别名。
- 其他引擎上显式给 `--native` 仍是 `E_USAGE`、退出 2，消息
  `install --native applies to RGSS games only`。
- RGSS 上给 `--embed`（无论有没有 `--native`）是 `E_USAGE`、退出 2，消息
  `install --embed cannot be used with RGSS: the injector reads dictionary.txt at run time`。
  `--embed` 只在 MZ/MV 的插件层有意义；`--embed` 的字典检查只在 `runtime === "plugin"` 时执行。

**写哪些文件。** `<game>/yakusha/native/` 下恰好六个文件：

| 文件 | 作用 |
| --- | --- |
| `yakusha_rgss_hook.dll` | 进程内 hook：替换 `GetProcAddress` 的 IAT 槽，包装 `RGSSGameMain` |
| `libunwind.dll` | `gnullvm` 目标动态链接的运行时，随包附带 |
| `yakusha_injector.exe` | 启动器：挂起启动游戏、加载 hook DLL、恢复主线程 |
| `bootstrap.rb` | 在游戏 Ruby VM 里执行的引导脚本：读字典、包 `load_data`、补 `Vocab`、挂 `Bitmap#draw_text` |
| `dictionary.txt` | 本游戏的译文表，安装时从 `yakusha/dictionary.json` 生成 |
| `manifest.json` | 四个**组件**的 SHA-256 清单（`dictionary.txt` 不列入，它是按游戏生成的） |

`manifest.json` 的形状是 `{"schema": 1, "files": {"<name>": "<sha256 hex>"}}`，只列四个
组件文件。安装前 CLI 逐个比对存在性与 SHA-256 哈希；对不上就在写盘前失败（见下面的错误表）。

`dictionary.txt` 一行一条译文：`base64(source)\tbase64(target)`，按 source 排序，空译文
不写；base64 是标准字母表、带 padding，UTF-8 编码。行数就是 payload 里的
`native.dictionaryEntries`。

组件从两个 Rust crate 构建：`native/rgss-hook`（cdylib）与 `native/injector`（bin），
`native/build.mjs` 针对 `i686-pc-windows-gnullvm` 产出 `native/prebuilt/manifest.json`。
预构建二进制随 npm 包发布；`native/prebuilt/` 不进 git（CI 构建）。

**安装输出与载荷。** 文本模式四行（`--dry-run` 多一行）：

```
$ yakusha install <game-dir>
native    : <abs>/yakusha/native
components: 4 files
dictionary: 29 strings
uninstall : yakusha uninstall "<abs>"

$ yakusha install <game-dir> --dry-run
native    : <abs>/yakusha/native
components: 4 files
dictionary: 29 strings
dry run   : nothing written
uninstall : yakusha uninstall "<abs>"
```

`--json` 仍是六个通用键加一个可选的 `native` 对象：

```json
{"schema":1,"command":"install","ok":true,"outcome":"ok","error":null,
 "pluginPath":"<abs>/yakusha/native","registered":true,"backupPath":null,
 "createdBackup":false,"staleBackup":false,"state":"added",
 "native":{"dir":"<abs>/yakusha/native","files":["yakusha_rgss_hook.dll","libunwind.dll","yakusha_injector.exe","bootstrap.rb"],"dictionaryEntries":29,"dryRun":false}}
```

- `pluginPath` 就是 `<game>/yakusha/native`（注入层没有“插件文件”，这里指安装目录）。
- `backupPath` / `createdBackup` / `staleBackup` 恒为 `null` / `false` / `false`：
  原生层不改任何原有文件，没有可备份的东西。
- `state` 首次安装是 `"added"`，重复安装是 `"unchanged"`；`--dry-run` 按真实安装会得到的结果预测
  （目录不存在时报 `"added"`，已装过时报 `"unchanged"`），并且 `native.dryRun` 是 `true`——**校验照做，一个字节都不写**。

**错误。** 全部是退出码 2；失败时不会留下半套 `yakusha/native/`（组件校验在写盘之前）：

| 情况 | 码 | 消息 |
| --- | --- | --- |
| 没有字典 | `E_NO_DICTIONARY` | `install needs a dictionary, run: yakusha extract "<abs>"` |
| 字典不是合法 JSON | `E_DICTIONARY` | `the dictionary is not valid JSON: <file>` |
| 组件缺失 | `E_IO` | `native component is missing: <names> (<dir>)` |
| 组件哈希不符 | `E_IO` | `native component failed its integrity check: <names> (<dir>)` |

`<dir>` 是组件来源目录（默认是包里的 `native/prebuilt/`，可用 `YAKUSHA_NATIVE_ASSETS`
指向别处——这正是测试用的方式）。

**路径安全（0.31）。** 安装和卸载在写盘或删除之前，先对 `<game>/yakusha/native` 与每一个目标组件做一次 realpath 包含检查：只要其中任何一个通过符号链接/junction 解析到项目根之外，命令就以 `E_IO` 失败并给出 `refusing to write outside the project root: <target>`，既不写也不删。组件复制与 `dictionary.txt` / `manifest.json` 的写入都使用同目录临时文件 + rename，因此目标位置预先存在的硬链接或符号链接也不会被用来覆盖项目外的文件。

**卸载。** `yakusha uninstall <game-dir>` 递归删除 `<game>/yakusha/native/`，文本模式打
`native components removed`（不存在时打 `the native components are not installed`，
退出 0，幂等）。`--json` 是五个通用键加 `native: {dir, removed}`：
`{removed, restored:false, backupPath:null, drifted:false, keptBackup:null}`。
这个目录里只有原生层；`yakusha/dictionary.json` 在它旁边，卸载不删它——重装时原样复用。
如果那个目录存在但里面没有我们的 `manifest.json`，**拒绝删除**，报 `E_CONFIG`
`native component manifest is missing or unreadable: <file>`——宁可报错，也不删别人的目录。

**launch。** 装好原生层后，`yakusha launch <game-dir>` 走 `launchNative()`：用
`yakusha_injector.exe --game <Game.exe> --dll <hook.dll>` 启动，工作目录是项目根，
注入器把游戏挂起启动、加载 hook 后退出，游戏继续运行。输出与普通 launch 完全一样
（`launched  : <exe>` 两行、payload `{root, exe, pid}`），`--exe` 的发现规则也不变。
没装原生层时，launch 仍按 §8 的普通路径直接起 `Game.exe`——注入只在装过之后发生。
`launchNative` 自己还会检查平台与安装状态（`E_UNSUPPORTED_PLATFORM` / `E_EXE`
`the native components are not installed - run: yakusha install "<abs>"`），
但 CLI 正常路径在 `adapter.launch` 里已经先判断过安装状态。

**doctor。** 装之前 `install` 是 info、`runtime` 是 info，结论 `not-installed`：
`not installed - run: yakusha install <game>` 与
`the injector loads yakusha/native when the game starts`（退出 0）。
装之后 `install` 是 ok（`yakusha/native (written by install)`）、`runtime` 是 ok
（`yakusha/native (<n> strings)`），没有别的警告时结论 `ready`。JSON 里
`delivery` 就是 §3 那个 `{path, exists, mode: "inject", language: null, entries, intact, problems, dictionaryStale}`。

**字典在装后被改过。** 0.22 起 `doctor` 还会比较当前项目字典与安装时生成的 `dictionary.txt`：`delivery.dictionaryStale` 为真时 `install` 记 `warn`，消息形如 `yakusha/native is out of date: the project dictionary has changed since install - run: yakusha install "<game>"`，`runtime` 同时记 `warn`（注入器会继续用安装时那份字典，直到重装），没有别的警告时 `verdict` 是 `usable`（文本模式打印 `usable with 2 warning(s)`）、退出 0；再跑一次 `install` 后恢复 `ready`。

**组件被删或被改。** `doctor` 不再把 `manifest.json` 的存在当成“装好了”：它按 manifest 重新校验
四个组件与 `dictionary.txt`。缺文件或哈希不符时 `install` 检查是 `fail`，消息形如
`yakusha/native is damaged: libunwind.dll is missing - run: yakusha install "<game>"`，
`runtime` 同时记 `fail`，`verdict` 是 `broken`、退出 1。`launch` 也在启动前做同一检查，
坏安装报 `E_IO` `the native components are damaged: ... - run: yakusha install "<abs>"`，
**不会静默按未安装处理**去启动一个没有译文、甚至可能在加载 hook 时崩溃的游戏。

**原理。** 只有 32 位 Windows。`yakusha_injector.exe` 用 `CreateProcessW` 的
`CREATE_SUSPENDED` 启动 `Game.exe`，在目标进程里分配内存、写入 hook DLL 路径，先用 `SetDllDirectoryW` 把 hook 目录加进该进程的
DLL 搜索路径（Windows 解析 DLL 自己的导入表时走的是**应用程序目录**，不是被加载 DLL 的目录，
`libunwind.dll` 明明躺在 hook 旁边也找不到），再 `CreateRemoteThread(LoadLibraryW)` 加载 hook，
等它返回后恢复主线程；注入器自己退出，
游戏继续运行，工作目录与命令行保持游戏原来的。hook DLL 在主模块的导入表里替换
`kernel32!GetProcAddress` 这一个槽，观察游戏解析 `RGSSEval` / `RGSSGameMain` 的过程：
拿到真正的 `RGSSEval` 后，把 `RGSSGameMain` 换成自己的 wrapper；wrapper 先用真正的
`RGSSEval` 在此时已初始化好的 Ruby VM 里执行 `bootstrap.rb`，再调用真正的
`RGSSGameMain`。`bootstrap.rb` 把 `dictionary.txt` 读成 Ruby Hash（`RGSSEval` 交过去的源码是 ASCII-8BIT，
含非 ASCII 字符的游戏路径要先按 UTF-8 重新打标签，否则 `File.exist?` 会抛
`Encoding::UndefinedConversionError`），包住 `Kernel#load_data`：每个加载出来的数据库 /
地图对象递归遍历（String、Array、Hash、实例变量，深度上限 64），命中的字符串就地替换；
另外给 `Vocab` 的字符串常量（VX Ace）与无参字符串方法（XP / VX）打补丁（“New Game”
这类菜单文本住在脚本里，不在 `Data/`）。脚本里**绘制时**才拼出来的标签走第四条路（0.69）：
`bootstrap.rb` 用 `alias_method` 给 `Bitmap#draw_text` 挂钩子，每个要画的字符串先过一遍字典，
精确命中就换掉；未命中时按「前缀 + 空格 + 数字」拆开（`/\A(.*?)([ ]*)([0-9]+)\z/`），
前缀命中就重建，所以一条 `ファイル → 存档` 能覆盖 `存档 1` 到 `存档 30`。哪些字符串真的会经过这个钩子是能查的：启动前设 `YAKUSHA_DRAW_TRACE=1`，钩子会把前 50 个不同的绘制字符串写进 `rgss-hook.log`（`drawn: ...` 行，0.70 起，默认关闭）。日志里只有零星几条，说明这个游戏的文字是自绘位图字体、根本不走 `Bitmap#draw_text`。
`<game>/yakusha/native/rgss-hook.log`
记录补丁的槽位、解析到的导出、字典条数、每次 `load_data` 的名字与替换数；
**第一行 `bootstrap ready` 是 Ruby 侧真的跑起来的标志**，只有 `DLL attached` 说明 bootstrap
没执行（`RGSSEval` 对语法错误只返回 0，不会报错）。

**已知限制。** 这些都是 0.18 / 0.82 的真实边界，不要写得比实现更满：

- XP / VX 各一款、VX Ace 两款真实游戏上实测过：XP（RGSS1）、VX（RGSS2），VX Ace 是
  `RGSS300.dll`（0.18 / 0.69）与 `RGSS301.dll` + 2.0 GB 归档（0.70）两款。VX 也有
  产品化截图（仓库外 2026-11-15），与 hook 日志一致。
- RGSS1 的消息窗口在译文字符上可能拿到 0 宽 `Rect`，触发 `Bitmap.new(0,16)` 或
  `Window_Message` 的 `TypeError`。0.82 起 `bootstrap.rb` 在字典非空且默认字体是常见
  Gothic / Arial 系时切到 `Microsoft YaHei UI`，并给 `Bitmap#text_size` 加兜底（宽度 <= 0
  时按字符数估算）；只影响走 `draw_text` 的文本。
- **自绘文字不进钩子**：把字形当图片贴的位图字体渲染（不少 VX Ace 商业游戏用它画标题与
  菜单）不会调用 `Bitmap#draw_text`，绘制钩子拿不到任何字符串；用 `YAKUSHA_DRAW_TRACE=1`
  能看到实际经过钩子的只有零星几条（第二款实测样本的标题界面只有 `00:00` 与 `e`），
  这类游戏只有 `Vocab` 与 `load_data` 两条路可翻。
- `bootstrap.rb` 只用 Ruby 1.8 与 1.9 都有的语法：引擎内嵌的是 1.8（XP / VX）与 1.9.2
  （VX Ace），2.x 才有的写法（例如 method-level `rescue`）会让整个文件变成语法错误，而
  `RGSSEval` 只返回 0。1.8 的路径编码（UTF-8 字节 vs 系统 ANSI 代码页）没有实机验证过——
  读不到字典时只是不翻译，不会崩游戏。
- DLL hook 是进程内 IAT 补丁：未签名的注入器或 DLL 可能被杀毒软件拦。后续工作包做
  Authenticode 签名；0.18 的完整性机制是 `manifest.json` 里的 SHA-256。
- 已经被可执行文件保护壳打包过的游戏不在范围内，不尝试注入。
- 译文覆盖三处：从 `load_data` 返回的 Ruby 对象里能到达的字符串、`Vocab` 的常量与方法、
  以及 `Bitmap#draw_text` 收到的绘制字符串（0.69）。脚本里写死、既不进 `Vocab` 也不经
  `draw_text` 的字符串仍然不会被翻译；绘制钩子只做**精确匹配**加「前缀 + 数字」这一种拼接，
  不做分词或模板匹配，这些词要先由 `translate --glossary-only` 播种进字典
  （见 [commands.md](commands.md) 的术语表一节）。
- 64 位 RGSS 游戏不存在；工具链只构建 32 位。
- `libunwind.dll` 随包附带，因为 `gnullvm` 目标动态链接它。

交付层路线在 2026-10-27 拍板为原生注入器（[dev/DEVLOG.md](dev/DEVLOG.md) §8.1 第 10 条）；
纯 JS 写回保留为历史备选，`marshal.js` / `archive.js` 的写能力仍在，但 0.18 的交付不走那条路。

### 7.8 Kirikiri：patch 归档交付层（0.74 起）

Kirikiri 的引擎启动时按 `data.xp3` → `patch.xp3` → `patch2.xp3` 的顺序加载，
后加载归档里的同名文件覆盖前面的。Yakusha 用这个既有机制交付译文，**不改游戏自己的
任何归档**：

- `install` 读项目字典，只挑出「有译文且 locator 能对上」的 `.ks` 行，重写整份 `.ks`
  文件，打包成一个新的覆盖归档（默认 `<dataDir>/patch.xp3`），再写清单
  `<root>/yakusha/krkr-patch.json`（`src/engines/krkr/patch.js:473-542`）。
- 归档名由 `chooseArchive()` 决定（`src/engines/krkr/patch.js:312-333`）：已有清单就复用它
  记录的 `archive`；否则从 `patch.xp3`、`patch2.xp3`……里取第一个不存在的名字
  （`PATCH_NAME = /^patch(\d*)\.xp3$/i`）。游戏自带的 `data.xp3` 永远不会被当作目标。
- 清单记录 `schema`、`engine: "krkr"`、`archive`、`entries`、`files`（完整文件名数组）、
  `dictionaryHash`、`archiveHash`。`patchStatus()` 用这两个哈希回答「装完之后字典/归档
  有没有被改过」（`src/engines/krkr/patch.js:581-629`）。
- **行匹配靠 locator**：抽取时记录的 `archive.xp3:path/file.ks:line` 指明行在哪份归档、
  哪个文件、第几行；改写前会校验该行的源文本仍等于字典键，游戏更新后旧字典不会
  静默覆盖错行（`src/engines/krkr/patch.js:98-156`）。
- `install` 载荷是 6 个通用键加一个 `patch` 子对象
  `{path, archive, entries, files, created, changed, skipped, dryRun?}`；
  `pluginPath` 是覆盖归档的绝对路径，`registered` 恒为 `true`，`backupPath` 恒为 `null`；
  `state` 是 `added`（首次写入）/ `updated`（归档或字典变了）/ `unchanged`
  （`src/engines/krkr/adapter.js:226-250`）。
- 没有字典时 `install` 报 `E_NO_DICTIONARY`：
  `no dictionary yet: <file> - run: yakusha extract <game>`；`uninstall` 不读字典
  （`src/engines/krkr/adapter.js:227-230`）。
- `install --embed` 在 patch 档报 `E_USAGE`：
  `install --embed applies to RPG Maker games only: the Kirikiri patch archive already contains the translations`
  （`src/cli/runner.js:916-920`）——patch 归档本身已经装的是译文，没有「把字典嵌进插件」
  这回事。
- `uninstall` 只删清单与它记录的归档（`src/engines/krkr/patch.js:544-575`），返回
  `{removed, restored: false, backupPath: null, drifted: false, keptBackup: null, patch:{path, archive, entries, dryRun?}}`；
  没装过时 `removed: false`、`patch.archive: null`。游戏自己的文件一个都不动。
- `doctor` 的 `install` / `runtime` 两行由 `patchStatus()` 驱动：未装时都是 `info`
  （`not installed - run: yakusha install <game>` /
  `the game loads the patch archive at startup once installed`），装好后是 `ok`
  （`data/patch.xp3 (written by install)` / `data/patch.xp3 (N strings)`）；字典变了是
  `warn`（`... is out of date ... - run: yakusha install <game>`），清单在而归档缺失或
  哈希不符是 `fail`（`the patch layer cannot load until the archive and manifest are repaired`）。
- 限制：只支持标准未加密 XP3；只写 `.ks`（`.tjs` 只计数不解析）；krkr2 / krkrz 的
  加密归档变体不在范围内；交付依赖引擎的归档覆盖顺序，若游戏自己也有 `patch.xp3`，
  `chooseArchive()` 会避开它，但用户之后自行新增同名归档仍可能盖住译文。
- 测试钉住：`test/krkr-adapter.test.js`（install/uninstall 真链路、二次 install
  `unchanged`、doctor 三种状态）、`test/krkr-cli.test.js`（成功载荷、缺字典、
  `--embed` 冲突、uninstall 未安装）、`test/krkr-patch.test.js`（dry-run 不写盘、
  清单在而归档缺失、抽取跳过自身归档）。

## 8. 启动契约（`launch`，0.10 已实现，0.11–0.18 不变）

### 8.1 命令

```
yakusha launch <game-dir> [--exe <name>] [--json]
```

0.10 只支持 Windows；非 Windows → `E_UNSUPPORTED_PLATFORM`。

### 8.2 发现 exe

1. 只看 `project.root` **直接子项**，不递归。
2. 收集 `lstat` 为普通文件、名字以 `.exe` 结尾（大小写不敏感）的项。
   符号链接不算（避免指到项目外）；目录不算。
3. 恰好一个 → 用它。
4. 0 个或多个 → `E_EXE`，`details.candidates` 列出最多 20 个文件名，消息提示用 `--exe`。
5. `--exe <name>`：
   - 必须是**裸文件名**：不含 `/`、`\`、`..`，不是绝对路径；
   - 必须以 `.exe` 结尾；
   - 必须在 root 直接子项中存在且是普通文件；
   - 大小写不敏感匹配（Windows 语义），但最终用磁盘上的真实文件名。
   任一不满足 → `E_EXE`，不尝试“修正”用户输入。

### 8.3 spawn

```js
const child = spawn(exeAbs, [], {
  cwd: project.root,
  detached: true,
  stdio: "ignore",
  shell: false,
  windowsHide: false,
  env: childEnv,
});
child.unref();
```

- **无参数**：不传任何启动器参数，也不支持“启动器参数”。需要参数的玩家自己启动
  游戏，工具只负责投递翻译。五个引擎同一套规则。
- **`shell:false`**：exe 路径即使含空格也不经过 cmd.exe；避免命令注入。
- **`detached:true` + `stdio:"ignore"` + `unref()`**：CLI 退出后游戏继续跑；
  不接管 stdout/stderr，不等待退出，不 kill。
- **cwd = 项目根**：RPG Maker 游戏按相对路径找 `www/` / `data/`；Ren'Py 的启动器
  也按自己所在目录找 `game/`；RGSS 的 exe 与 `Data/`、归档都在根下；Kirikiri 的
  exe 与 `data/` 同样在根下，都以项目根为工作目录。五引擎一致。MV 的 `www/` 布局
  是一个例外：项目根仍是资产树 `www/`，但启动器与 cwd 取放着 `Game.exe` 的上一层
  （0.44 起）；`data/www` 的浏览器构建不适用这条（0.44 起）；`data/` 本身是 nw.js
  应用目录（有 `package.json` 与 `nw.dll` 等运行时文件）时，`data/www` 的启动器与
  cwd 取 `data/` 里的 `.exe`，项目根与载荷 `root` 不变（0.48 起）。
- **env** 复制 `process.env`，移除 `YAKUSHA_API_KEY`、`OPENAI_API_KEY`、`DEEPSEEK_API_KEY`、`YAKUSHA_OCR_API_KEY` 和继承的 `YAKUSHA_GAME_LANGUAGE`，忽略键名大小写。MV/MZ 根据本次启动选择重新设置语言。
- 失败（`error` 事件 / 立即非零退出）→ `E_IO`，消息含 exe 与错误码；
  不做“重试另一个 exe”。
- 成功返回 `{pid, exe, root}`；`pid` 只用于展示，不用于后续 kill（工具不管理游戏生命周期）。

RGSS 装了原生层（§7.7）时走 `launchNative()`：spawn 的是
`yakusha_injector.exe --game <exe> --dll <hook>`，cwd 仍是项目根，注入器加载完 hook
就退出、游戏继续跑；输出与返回值跟普通 launch 相同（`{root, exe, pid}`）。没装原生层
时仍按本节规则直接起 exe。其余四引擎不受影响。

### 8.4 安全边界

- exe 只能来自项目根的直接子项；**不能**来自配置文件、字典、`package.json` 或
  游戏内的任意路径。`--exe` 也只接受裸文件名。
- 不读 `package.json` 的 `main` 来决定启动什么；RPG Maker 的 exe 与网页入口是两回事。
- 不实现“以管理员身份启动”“兼容模式”“Winlator/Proton 包装”。

### 8.5 Windows MV/MZ 双入口

`install --dual` 先预检插件安装与存档目录，再备份已有存档。启动器模板位于 `src/engines/rm/game-launcher.exe`，源码及重建命令见 `tools/launcher/game.c`。安装时只填入同目录下已经确认的程序文件名，使用 UTF-16 固定长度字段。更新与卸载会从目标文件提取该字段并重新生成整个文件，只有逐字节一致时才允许覆盖或删除。替换模板版本前应保留旧版本的识别能力。

启动器使用自身路径找到同目录的程序，拒绝目录和重解析点。通过 `CreateProcessW` 启动，不转发命令行参数。双入口模式仅当子进程环境中的 `YAKUSHA_GAME_LANGUAGE` 为 `zh` 时启用翻译插件。直接运行游戏默认使用原文，不改系统变量。插件不重定向存档目录。第三方插件若直接读角色的私有字段，可能仍显示存档原文。

## 9. attach 契约（0.10 起是桩，0.11–0.18 不变）

```js
attach(project, options) {
  const err = new Error("attach is not implemented in 0.10");
  err.code = "E_NOT_IMPLEMENTED";
  throw err;
}
```

- **没有** `yakusha attach` 命令；GUI 也不会显示入口（`capabilities.attach:false`）。
  五个引擎共用这一个桩：Ren'Py 也没有调试注入，`debuggable` 同样是 `false`；RGSS 与
  Kirikiri 的 `attach` 调的是同一个 `notImplemented("attach")`
  （`src/engines/rgss/adapter.js:283-285`、`src/engines/krkr/adapter.js:259-261`）。
- 未来实现时，返回值固定为 `{status, detach(), on("exit", cb)}`；
  失败必须能回退到“不带注入启动”，不能把游戏弄成打不开。
- MZ 的 `debuggable:true` 是为未来留的证据，不是“现在能用”的承诺：
  实测要点是 `--remote-debugging-port` 能监听、`Runtime.evaluate` 能读写；
  `Page.captureScreenshot` 不稳定；窗口在后台时渲染循环会停，必须先前台化。
  这些写进未来的 attach 设计，不写进用户文档。
- 那句 `"attach is not implemented in 0.10"` 是**历史措辞，不要改**：契约测试断言的就是
  这一行字符串（`test/engine-contract.test.js`、`test/renpy-adapter.test.js`、
  `test/rgss-adapter.test.js` 与 `test/krkr-adapter.test.js` 各一条），用户文档也不引用它。
  改文案要同时改这几处测试。

## 10. 公共门面与打包

新增 `src/index.js`，至少导出：

```js
export { openProject, findProjectRoot, findProjectRoots } from "./core/mzproject.js";
export { detectProject, getAdapter, getAdapters } from "./engines/registry.js";
export { extractProject } from "./core/extract.js";
export { openRenpyProject, findRenpyRoot, findRenpyRoots } from "./engines/renpy/project.js";
export { extractRenpyProject, collectRenpyUnits } from "./engines/renpy/extract.js";
export { installTranslation, uninstallTranslation, translationStatus } from "./engines/renpy/runtime.js";
export { openRgssProject, findRgssRoot, findRgssRoots } from "./engines/rgss/project.js";
export { extractRgssProject } from "./engines/rgss/extract.js";
export { openKrkrProject, findKrkrRoot, findKrkrRoots } from "./engines/krkr/project.js";
export { extractKrkrProject } from "./engines/krkr/extract.js";
export { loadDictionary, saveDictionary, dictionaryPath } from "./core/dict.js";
export { translateDictionary } from "./pipeline/translate.js";
export { verifyDictionary } from "./pipeline/verify.js";
export { installPlugin, uninstallPlugin, isInstalled } from "./core/install.js";
export { diagnose } from "./core/doctor.js";
export { buildRules } from "./core/fields.js";
export { VERSION } from "./version.js";
```

（`src/version.js` 从 `package.json` 读版本，避免第三处手写。）

`package.json` 加：

```json
{
  "main": "./src/index.js",
  "exports": {
    ".": "./src/index.js",
    "./src/*": "./src/*",
    "./package.json": "./package.json"
  }
}
```

- 只加 `"."` 会斩断现有深路径（`import "yakusha/src/core/dict.js"`）；`./src/*`
  保住它们。
- 自引用测试：在仓库根用 `node --input-type=module -e "import('yakusha')"` 能拿到门面。
- `files` 已包含 `src`，不需要改。
- `bin` 仍是 `./bin/yakusha.js`；bin 只做解析/分派/输出，不塞业务逻辑——0.11 接
  Ren'Py 时 bin 只多了一个 `adapter.dataUnit === "scripts"` 的分支（`scan` 与 `doctor`
  的行标）和一个 `runtime === "translation"` 的分支（`install` 的三行文本），
  没有出现 `if (engine === "renpy")`。0.12 接 RGSS 时只多了 `doctor` 的一个分支：
  把 `own.delivery || own.translation || null` 交给诊断器（`src/cli/runner.js:1233`），
  让各引擎自己的交付状态走 `src/services/doctor.js` 的同一套分支（RGSS 装没装、
  Kirikiri 的 `pending` 都从这条路过）；同样没有出现 `if (engine === "rgss")`。0.13 接 Kirikiri 时 bin **什么都没加**：
  `dataUnit` 是 `data files`、`diagnostics.delivery` 走同一个分支，全库搜不到
  `engine === "krkr"`。0.18 接 RGSS 原生注入器时，`bin/yakusha.js` 只多了 usage 里的
  一行 `--native`；命令实现在 `src/cli/runner.js` 的 `commandInstall`——多了一个
  `result.native` 的文本分支与 `--native` / `--embed` 的互斥校验，也没有
  `if (engine === "rgss")`（只支持 RGSS 这条判断用的是 `adapter.id !== "rgss"`）。

## 11. 版本单一真源

现状有三处版本：`package.json`、插件里的 `VERSION`、测试断言。0.10 起如此，0.11 到
0.18 不变。RGSS 的原生注入器写 `dictionary.txt` 与 `manifest.json`，但两者都不带版本号，
所以它也不参与这条链（Kirikiri 不写任何文件，同样不参与）：

- `package.json` 是唯一真源。
- 插件的 `VERSION` 由 `installPlugin` 在渲染模板时替换成 `package.json` 的值；
  模板里的常量只是占位，测试不得断言具体版本号。
- `--version` 输出 `yakusha <package.json version>`。
- `test/version.test.js` 断言：门面 `VERSION`、`--version`、插件模板渲染结果三者一致。
- Ren'Py 的翻译文件**不参与**这条链：`installTranslation` 支持一个可选的
  `pluginVersion` 只用来装饰文件头（`# Generated by yakusha <version>.`），但 CLI 的
  `install` 从不传它，所以实际落盘的头部是第一行 `# Generated by yakusha. Do not edit by hand.`，
  不带版本号。文件内容与时间戳都不参与版本比对。
- 发布时只改 `package.json` 一处。

## 12. 契约测试

### 12.1 位置

`test/engine-contract.test.js`、`test/renpy-adapter.test.js`、`test/rgss-adapter.test.js`
与 `test/krkr-adapter.test.js`（外加 CLI 侧的 `test/rgss-cli.test.js` 与
`test/krkr-cli.test.js`），**都平铺在 `test/` 下**。

原因：`package.json` 的 `npm test` 是 `node --test "test/*.test.js"`，不收子目录；
放 `test/contract/` 会静默不执行。不要为了一个测试去赌 Node 22 的 globstar。

Ren'Py 与 RGSS 的契约用例各占一个文件，原因写在 `engine-contract.test.js` 的文件头：
它们共用 adapter 形状，但不共用 fixture 布局、插件注册表和安装语义，硬塞进同一个文件
只会让每个用例都长出一堆 `if (engine === "renpy")`。`test/engine-contract.test.js:61-64`
的注释就是这么写的（RGSS 也从这份文件里分出去）。

### 12.2 fixtures

- `test/fixtures/mini-mz`：已有，保持。
- `test/fixtures/mini-mv`：已有。最小形状：
  `js/rpg_core.js`（含 `v1.6.2` 注释）、`js/plugins.js`（`var $plugins = [];`）、
  `data/System.json`（含 `gameTitle`）、`data/Map001.json`（一条 401 文本）、
  `index.html`。不需要 exe，也不需要可运行。
- Ren'Py（0.11 新增）：
  - `test/fixtures/renpy-extract/{rpy,mixed,rpyc,broken,lineless}/game/`：
    只给 `.rpy`、两种格式并存、只给 `.rpyc`、故意损坏的 `.rpyc`、没有行号的条目。
  - `test/fixtures/renpy-rpyc/`：同一份脚本的 `.rpy` 与 `.rpyc` 并排放，用来断言
    “同 stem 只读 `.rpy`”。
  - `test/fixtures/renpy-rpy/*.rpy`：词法覆盖——对话、screen、标记、未闭合引号、
    Python 块、应当被跳过的构造。
  - `test/fixtures/renpy-extract/README.md` 与 `test/fixtures/renpy-rpyc/README.md`
    说明这两组夹具各覆盖什么；每个子目录不单独再来一份。
- RGSS（0.12 新增）：**`test/fixtures/` 下没有 rgss 目录**，夹具由 `test/rgss-fixture.js`
  在 `os.tmpdir()` 里现生成（`writeRgssProject` / `writePackedProject`，见 §12.3 末尾）。
- RGSS 原生层（0.18 新增）：`test/rgss-native-fixture.js` 的 `nativeAssets()` 在
  `os.tmpdir()` 里生成四个组件的假文件（内容 `fake <name>`）和一份带真 SHA-256 的
  `manifest.json`，测试通过 `YAKUSHA_NATIVE_ASSETS` 指过去；假组件只用来校验拷贝与
  哈希，从不执行。
- Kirikiri（0.13 新增）：**`test/fixtures/` 下没有 krkr 目录**，夹具由 `test/krkr-fixture.js`
  现生成：`buildXp3(files, { indexMagic })` 合成 XP3 字节（raw / zlib 分段、标准
  `File` 索引；换 4 字节 magic 就能伪造 `Hxv4` 索引做反向用例），`writeKrkrProject`
  组装 `data/*.xp3` 项目。生成内容全是合成的，没有真实游戏文本。
- 测试不得改 fixture 本体；每个用例复制到 `os.tmpdir()` 下的新目录
  （`engine-contract.test.js` 的 `copyGame()`、`renpy-adapter.test.js` 与
  `rgss-adapter.test.js` 的 `sandbox()`）。

### 12.3 每个 adapter 必过的用例

五引擎共用（`engine-contract.test.js` 的 `getAdapters()` 循环 + 各引擎自己的同名用例）：

- capabilities：七个键齐全、类型正确；`rules` 恒为 `{controlCodes:true, maxColumns:0}`；
  方法都是函数；`getAdapter("nope") === null`；`getAdapters()` 返回副本。
- detect：空目录 → 本引擎的 `E_NOT_PROJECT`；子目录/上级目录 → 找到同一个 root；
  幂等；不写盘。
- scan：载荷字段与 [json-contract.md](json-contract.md) §7 一致（Ren'Py、RGSS 与 Kirikiri
  是同一组 11 个键）。
- extract：生成字典；再跑一次 `added: 0`。
- attach：抛 `E_NOT_IMPLEMENTED`，且 `capabilities.attach === false`。
  `capabilities.runtime` 为 `plugin`（MZ / MV）、`translation`（Ren'Py）、
  `inject`（RGSS）或 `null`（Kirikiri）。

RPG Maker 专属（`engine-contract.test.js`，因为依赖 `data/` 与 `js/plugins.js`）：

- detect：同层两个项目 → `E_MULTI_ROOT` + 排序后的候选；缺 `data/` 或 `plugins.js`
  仍报原有文案；一个 adapter 拒绝另一个引擎的 fixture。
- install：`isInstalled()` 为真；`$plugins` 只有一条；两次安装不重复；
  CRLF 的 `plugins.js` 仍保持 CRLF；插件路径逃出 root 被拒。
- uninstall：干净安装后逐字节还原；装后改过别的条目 → `drifted:true`、备份保留；
  卸载路径逃出 root 被拒。
- launch：发现规则用纯函数测（0 个 / 1 个 / 多个 / `--exe` 非法 / 项目外路径）；
  spawn 用注入的假实现断言参数与 env，**不真的启动游戏**（`test/launch.test.js`）。
  MV 的 `www/` 布局用上一层的 `Game.exe` 与工作目录，`data/www` 浏览器构建保留原根
  （0.44 起，2 条用例）；`data/` 是 nw.js 宿主（`package.json` + `nw.dll`）时用 `data/`
  里的 `.exe` 与工作目录（0.48 起，1 条用例，launch 测试共 18 条）。

Ren'Py 专属（`test/renpy-adapter.test.js`，16 条）：

- 在 registry 里排第三、带自己的 profile、`runtime` 为 `translation`、
  `dataUnit` 为 `scripts`、有 `diagnostics`（`test/renpy-adapter.test.js:81` 的
  `the registry ships Ren'Py third, with its own profile and runtime tier`）。
- 从 root、`game/`、以及上一级目录都能找到同一个项目；从 `game/` 找到时 `root`
  仍是项目根而不是 `game/`。
- 错误目录报 Ren'Py 那句 `E_NOT_PROJECT`；两个同级项目报 `E_MULTI_ROOT` 且候选排序。
- scan 保留那 11 个键；解码失败的脚本按“一条脚本一行”进 `undecodable`。
- install 交付一个翻译脚本；缺字典或零已译条目分别报两次 `E_NO_DICTIONARY`；
  生成的 `game/yakusha_translation.rpy` **不会**被下一次 extract 当成源脚本。
- uninstall 只删那一个文件；install + uninstall 前后游戏脚本逐字节不变。
- doctor 把交付的文件当成 install 与 runtime 两项来检查。
- 0.23：装后改字典 → `translation.dictionaryStale` 为真、doctor 的 install 与 runtime
  都记 `warn`、`verdict` 为 `usable`；重装后恢复 `ready`
  （`doctor: a dictionary edited after install makes the translation file stale`）。
- 0.25：装后把字典所有 `text` 清空 → 生成内容与磁盘不一致，`dictionaryStale` 仍为真、
  doctor 的 install 与 runtime 都记 `warn`、`verdict` 为 `usable`
  （`doctor: a dictionary emptied after install still makes the translation file stale`）。

RGSS 专属（`test/rgss-adapter.test.js` 28 条 + `test/rgss-cli.test.js` 17 条；其中原生注入器
相关的是 adapter 侧 11 条、doctor 3 条、CLI 侧 6 条）：

- registry 里排第四、带自己的 profile、`runtime` 为 `inject`、`dataUnit` 为 `data files`、
  有 `diagnostics`（`test/rgss-adapter.test.js:67` 的 `the registry ships RGSS fourth, with its
  own profile and the inject runtime tier`）。同一断言在 `test/engine-contract.test.js:71-94` 与
  `test/renpy-adapter.test.js:81-85` 各有一份：`getAdapters()` 的 id 序列是五元素
  `["mz","mv","renpy","rgss","krkr"]`，`RUNTIME_TIERS` 里 `rgss: "inject"`、`krkr: null`。
- 从 root、`Data/`、以及上一级目录都能找到同一个项目；**打包版没有 `Data/` 也能识别**
  （`detect: a packed game is found without a Data folder`）；空目录报 RGSS 那句
  `E_NOT_PROJECT`，两个同级游戏报 `E_MULTI_ROOT` 且候选只列最浅一层。
- scan 保留那 11 个键；打包版与磁盘版数字相同、只有 `encodings` 的键不同；
  一个解不开的文档只记一行，其余文档照常扫描
  （`scan: a document the reader rejects is one line, and the rest still scans`）。
- extract：第一次建字典，第二次 `added: 0`；已翻译的条目不覆盖；字典损坏时重建而不中断。
- install（adapter 直调）：不带 `native: true` 时抛 `E_USAGE`，什么都不写
  （`install: without --native the adapter refuses with usage, not a fake install`）；
  CLI 从 0.71 起会自动传它。传了 `native: true` 就拷四个组件、写 `dictionary.txt` 与
  `manifest.json`，payload 的 `state` 第一次是 `added`、再装一次 `unchanged`
  （`install: --native copies the components and builds the runtime dictionary`）。
- install：`--native --dry-run` 只报计划不写盘（`install: --native --dry-run reports
  the plan and writes nothing`）；组件被改过时在写任何东西之前报 `E_IO`
  （`install: a tampered component stops the install before anything is written`）。
- uninstall：只删带自己 `manifest.json` 的 `yakusha/native/`，目录不存在时
  `removed: false`（`uninstall: removes the native directory only when the manifest is ours`）；
  `--native --dry-run` 只报计划、目录与组件原样保留
  （`uninstall: --native --dry-run reports the removal without deleting`）。
- attach：走共享的 `notImplemented()`，消息是 `attach is not implemented in 0.10`。
- doctor：装之前 install 记 info、runtime 记 info，verdict 是 `not-installed`；
  装之后 install 记 ok、runtime 记 ok 且 `entries` 是字典行数，verdict 是 `ready`
  （`doctor: before install the native layer reads as not installed` /
  `doctor: after install the native layer is the delivery the game uses`）；
  删掉一个组件后 `delivery.exists` 仍为真、`intact` 为假且 `problems` 点名缺失文件；
  改掉 hook DLL 后 doctor 是 `broken`、install 记 `fail`，再装一次可修复
  （`native status: a deleted component is visible before the game is launched` /
  `doctor: a tampered native component is broken, and install repairs it`）；
  坏安装下 `launch` 抛 `E_IO` 而不是启动游戏
  （`launch: a damaged native layer refuses to start instead of running untranslated`）；
  `diagnostics.dataFiles` 必须等于 scan 数出来的文档数
  （`doctor: diagnostics counts the documents the scan counts`）。
- profile：`\C[n]` / `\N[n]` 这类转义码被 `grammar.controlCodes` 认出来，译文里的
  同类码也要被保留（`profile: RGSS keeps the escape codes the generator renders`）。

Kirikiri 专属（`test/krkr-adapter.test.js` 11 条 + `test/krkr-cli.test.js` 14 条 +
`test/krkr-patch.test.js` 8 条）：

- registry 里排第五、带自己的 profile、`runtime` 为 `"patch"`、`dataUnit` 为
  `data files`、有 `diagnostics`（`test/krkr-adapter.test.js:45` 的
  `the registry ships Kirikiri fifth, with its own profile and the patch runtime tier`）。
- detect：从 root 与 `data/` 都能找到项目（指到 `data/` 本身时 root 就是它）；
  空目录报 Kirikiri 那句 `E_NOT_PROJECT`（:76）；两个同级项目报 `E_MULTI_ROOT`
  且候选排序（:85）。
- scan：载荷保持那 11 个键（:98）；解不开的归档按“一行一条”进 `undecodable`（:116）。
- extract：写出的字典译文为空、同名文本合并 contexts、locator 带归档名
  （`data.xp3:scenario/s1.ks:2`，:128）；已翻译的条目不覆盖（:143）。
- install / uninstall：没有字典报 `E_NO_DICTIONARY`（:156 起的真链路）；写一条译文后
  install 生成覆盖归档与清单，二次 install 报 `unchanged`，uninstall 只删这两个文件，
  再 uninstall 报 `removed:false`。
- attach：走共享的 `notImplemented()`（:200）。
- doctor：`delivery` 是 `patchStatus()` 形状（未装 `exists:false`、`intact:true`；
  装后 `exists:true`、`entries/files` 与清单一致）；`diagnostics.dataFiles` 是成功打开的
  归档数（:212）。
- profile：`[r]` / `[emb exp=...]` 这类 KAG 标签被 `grammar.controlCodes` 认出来；
  `[[` 转义出字面 `[`。

CLI 侧（`test/krkr-cli.test.js`，14 条）走真实的 `bin/yakusha.js`：scan 文本模式打
`data files:` 与 `encodings : xp3 N`（engine 行没有版本后缀，game 行显示 `(untitled)`）；
extract 写出字典且 context 指回 `.ks` 行（如 `scenario/first.ks:2`）；install 无字典报
`E_NO_DICTIONARY`，有译文时写 `data/patch.xp3` 与清单并回报 `patch` 载荷，二次 install
`unchanged`，`--embed` 报 `E_USAGE`；uninstall 删文件并回报 `patch`，没装过时退出 0 且
`removed:false`；doctor 装前 `not-installed`、装后 `ready`、无字典 `broken` 且退出码 1；
verify / speaker / terms / export 在同一套 pipeline 上跑通；非游戏目录报 RPG Maker 那句
（registry 第一个 adapter 的文案，Kirikiri 自己的措辞由 adapter 测试覆盖）。

CLI 侧（`test/rgss-cli.test.js`，17 条）走真实的 `bin/yakusha.js`：scan 文本模式打
`data files:`、`rgss 3`；extract 写出字典且 context 指回 `Map001.rvdata2:101`；
普通 `install` 自动装原生层并回报 `native` 载荷（`dictionaryEntries` 是行数）；
`--native` 兼容别名仍可用，`--dry-run` 只报计划；RGSS 上 `--embed` 是 `E_USAGE`
（`install --embed cannot be used with RGSS`），其他引擎上显式 `--native` 也是
`E_USAGE`；无字典时 `install` 先要求 extract；uninstall 删目录且第二次调用幂等；doctor 装前
`not-installed`、装后 `ready`；verify / speaker / terms / export 在同一套 pipeline
上跑通；非游戏目录报 RPG Maker 那句（registry 第一个 adapter 的文案）。

夹具：RGSS 没有 `test/fixtures/` 下的目录，用的是 `test/rgss-fixture.js` 在 `os.tmpdir()`
里现生成的合成游戏——`writeRgssProject(root, {version})` 造磁盘版（`Game.ini` + 7 个
`Data/` 文档），`writePackedProject(root)` 造打包版（同一批文档塞进 `Game.rgss3a`）。
三个版本共用一组文档，只换扩展名与 `Game.ini` 里的 `Library=`，所以 XP / VX / VX Ace
走的是同一条抽取路径。**这份夹具是合成的，不含任何真实游戏内容**；真实样本的实测数字
见 §13.3 末尾，两者不要混为一谈。Kirikiri 同理：`test/krkr-fixture.js` 的 `buildXp3` /
`writeKrkrProject` 现生成合成 XP3 与 `.ks`，也不含任何真实游戏内容。原生层用
`test/rgss-native-fixture.js` 的 `nativeAssets()`：四个假组件加真 SHA-256 的
`manifest.json`，测的是校验、拷贝与清单，不会执行任何二进制。

### 12.4 运行环境

- 测试显式清空 `YAKUSHA_*` / `OPENAI_API_KEY`，避免开发机环境让断言飘。
- 只用 `os.tmpdir()` 下的临时目录；测试结束清理，失败也清理（`after` 钩子）。
- CI 在 `windows-latest` 上跑 Node 22 / 24；不写 POSIX-only 断言。
- RGSS 的归档与 Marshal 测试都自己造字节（`test/rgss-archive.test.js` 里有一组按版本
  循环的写回—读回用例）；Kirikiri 的 XP3 / KS 测试同理（`test/krkr-xp3.test.js` /
  `test/krkr-ks.test.js` 合成字节与文本），不依赖外部游戏，也不需要网络。
- RGSS 原生层测试把 `YAKUSHA_NATIVE_ASSETS` 指到 `nativeAssets()` 生成的临时目录，
  从不碰 `native/prebuilt/` 的真二进制，也不启动注入器。

## 13. 文本抽取契约

0.17 起每条抽取结果还带 `locators`（`<文件>#<JSON Pointer>`，行式引擎为 `file:line`）；写字典时由 `src/core/dict.js` 的 `recordExtracted()` 统一落成条目的 `engine` 与 `locator` 字段。各引擎的 locator 形状见本节各小节与 [json-contract.md](json-contract.md) §7.1。

### 13.1 RPG Maker（MZ / MV）

- 数据源除 `data/*.json` 外，还按 `src/core/extract.js` 读取 `js/plugins.js` 的既有白名单插件参数与已启用第三方插件的保守可见文本候选（`src/core/popups.js`），以及单脚本 MV 的静态命令串。不读 `js/plugins/*.js`、不读图片、不读 `www/data`（除非它就是项目的 `data/`）。
- 第三方插件参数候选以 `plugins.js:<插件>:<字段>` 为 context、`plugins.js#/<索引>/parameters/<字段>` 为 locator，上限与排除规则见 [limitations.md](limitations.md) §文本面；运行时只替换安装时按已翻译词典生成的显式批准清单，不执行任何插件脚本。
- 明文直接 `JSON.parse`；失败时按单字节 XOR 试候选 key（先按首字节筛出最多 8 个可能产生 `[` / `{` / 空白 / BOM 的 key，不再盲试 256 个）；0 字节 / 空白占位算
  `empty`，不算 `undecodable`。
- 字段表与指令表来自 `src/core/fields.js`（唯一真源）；adapter 不得复制一份。
- context 形如 `<文件名>:<code>` 或 `<文件名>:<字段>`，与现有 `extract.js` 一致。
- locator 形如 `Map002.json#/events/12/pages/0/list/5/parameters/0`（事件指令）或 `Actors.json#/3/name`（字段）；`pickParamsWithSlots` 对列表参数再退一格（`parameters/0/0`）。
- `engineVersion` 来自 core 文件的 `vX.Y.Z`；读不到就是 `null`，不猜。
- `scan` 不需要字典；`extract` 会写 `yakusha/dictionary.json`，已存在时只增不删。

### 13.2 Ren'Py

与 13.1 共享的是**策略**（只增不删、context 指回原位置、`scan` 不需要字典、
解码失败的来源只记录不中断），不同之处如下。

**三种源。** `game/` 下的 `.rpy` 是明文，`.rpyc` 是编译产物，`.rpa` 是商业发行版常用的归档。三者都读：

- `.rpy` 走 `rpyscript.js`，按 Ren'Py 自己的词法规则决定一个引号字面量在运行时
  求值成什么（转义、三引号分段、`[` / `{` / `%` 的加倍）。
- `.rpyc` 走 `rpyc.js`：`RENPY RPC2` 容器 → slot 1 的 `(header, statements)` →
  纯 JS 的 pickle 读取（`pickle.js`，无依赖、不 `eval`）。Ren'Py 7.x 里只有
  Python 2 才认识的 opcode 直接报 `undecodable`，不猜。
- `.rpa` 走 `rpa.js`：header 之后是 zlib 压缩的 pickle 索引；RPA-3.x 的 offset / length
  先与 header 里的 key 异或，RPA-4.x 直接使用。一个逻辑条目可以拆成多段，每段可带一个
  inline `prefix`；读条目时按索引顺序拼接。只读索引与条目，不解包到磁盘。
- `.rpyc` 末尾 16 字节的 MD5 **不校验**：用它判断“这个文件是不是被改过”只会把
  本来能读的游戏拒掉，收益为零。

**同 stem 只读 `.rpy`。** 同一个名字的 `.rpy` 与 `.rpyc` 同时存在时只读 `.rpy`。
理由很实际：两者内容相同，都读会让每条文本在`totalStrings`里出现两次，
唯一串数不变而出现次数翻倍，`scan` 的“strings: X unique / Y total”就没意义了。
这条规则同时跨磁盘与归档：`game/script.rpy` 存在时，`script.rpa` 里的 `script.rpyc`
跳过；归档里同时有 `script.rpy` 与 `script.rpyc` 时只读前者。纯 `.rpyc` 分发的
商业游戏仍然能抽，只是条目拿不到行号（见下面的 context）。

**跳过两类文件。** `game/tl/**`（Ren'Py 自己的翻译目录，里面是别人已有的译文，
不是原文）和 yakusha 自己生成的 `game/yakusha_translation.rpy` 及其编译孪生
`game/yakusha_translation.rpyc`（否则装完再抽会把自己的译文当成原文再翻一遍；
Ren'Py 运行一次就可能自动生成这个 `.rpyc`）。`tl/` 在任何层级出现都跳过。

**四类文本。** `kind` 有四种，与 [design.md](design.md) 的分类一致：

| kind | 来源 |
| --- | --- |
| `say` | 对话与裸旁白；带说话人时只取引号里的台词（`"Lucy" "Better watch out."` 取第二句） |
| `menu` | `menu:` 的标题**与选项标签**（`menu:` 块的第一层字面量整体算 `menu`） |
| `string` | 被 `_()` 包起来的字符串，出现在哪里都算 |
| `screen` | `screen` 里 `text` / `textbutton` / `label` / `tooltip` / `notify` 的第一个字面量；插件自定义 displayable / 容器里显式写成 `_("...")` 的文本（0.84 起） |

刻意不抽：注释、Python 代码块与 `$` 行里的字符串、`define` / `default` 右值
（除非被 `_()` 包住）、`old` / `new` 语句、整个 `translate` 块、图片/音乐/字体路径、
`style` 属性值与 ATL 块。它们要么不是给玩家看的，要么改了会坏。

**context 与行号。** `<相对项目根的 posix 路径>:<行号>`，例如
`game/script.rpy:12`。从 `.rpyc` 抽出的条目没有行号，context 退化成只有路径
（`game/script.rpyc`）；归档里的条目把归档路径与条目名用 `!` 连起来，例如
`game/script.rpa!script.rpyc`。路径分隔符统一用 `/`，不随平台变。

**失败不中断。** 一个打不开或解不出的脚本进 `undecodable`（`<file>: <error>`），
遍历继续；`scripts` 与 `encodings` 的计数只在成功解码后加一，所以
“scripts 显示的数”与“doctor 首行括号里的数”永远是同一个数。

**`engineVersion`。** 来自 `game/options.rpy` 的 `define config.version`，静态读取、
不执行脚本；没有就是 `null`，`scan` 的 `engine    : renpy` 后面就不带版本号。

**实测规模（外部样本，非仓库可复现）。** 在一套 Ren'Py 8.5.3 SDK 的全部 585 个
`.rpyc` 上跑解码：585 个全部成功、0 个失败，共 81,041 条字符串、70,728 个 AST 节点，
脚本格式版本一律 5003000。全 SDK 有 581 个 stem 同时带 `.rpy` 与 `.rpyc`；只看两个
官方示例游戏里那 29 个同 stem 脚本（不含 `tl/`），`.rpy` 读出 1,446 条、逐脚本去重后
相加 1,319 条，`.rpyc` 读出 854 条、同法 852 条：`.rpyc` 独有而 `.rpy` 缺的为 **0**，
同一口径下 `.rpyc` 少 467 条——所以「同 stem 只读 `.rpy`」不会丢文本。两个官方
示例游戏的扫描结果见 [games.md](games.md)。

0.83 起另有一款商业 Ren'Py 游戏（RPA-3.0，245 个 `.rpyc`）完成真机验收：`scan` 读出
43,860 唯一串 / 54,617 次，`undecodable` 0；`extract`、`translate`（`mock`）、`verify`
与 `install` 全链路走通，启动后对话框显示 mock 的 `译:` 前缀，`uninstall` 后原 `.rpa`
字节不变。0.84 起 `.rpyc` 的 screen AST 会读出 `text` / `textbutton` / `label` 的第一个
字面量，以及插件自定义 displayable 里显式 `_()` 标记的文本；同一款游戏的 quick menu
（Back / Auto / Skip / Hide / Menu）在 2026-11-15 的真机截图里显示为 mock `译:` 前缀。
匿名结果见 [games.md](games.md) 的 Ren'Py 一节。

### 13.3 RGSS（XP / VX / VX Ace）

与 13.1 共享的是**策略**（只增不删、context 指回原位置、`scan` 不需要字典、解码失败只
记录不中断），数据来源与字段表完全不同：

- 源是 Ruby Marshal 二进制。磁盘版读 `Data/*.rxdata` / `*.rvdata` / `*.rvdata2`；
  打包版从 `Game.rgssad` / `.rgss2a` / `.rgss3a` 归档里读 `Data/` 前缀下的同一批文档
  （`src/engines/rgss/project.js:392-429` 的 `openDataSource`）。
- Marshal 读取是纯 JS（`src/engines/rgss/marshal.js:91` 的 `unmarshal`）：只接受主版本 4，
  只记 class / module 的名字，`T_DATA` 只保留原始字节，**任何对象都不执行**。
- 文档按名字排序后再抽（`src/engines/rgss/extract.js:372`），所以磁盘版与打包版抽出的
  顺序、条数、context 逐条一致；归档目录与目录列表本来都是无序的，排序是唯一能让两边
  对上的办法。

另一件**尚未验证**的事：官方 RGSS 读数据时是归档优先还是 `Data/` 目录优先，本版没有
结论（mkxp 的行为是归档优先，但官方 RGSS 不是 mkxp）。本版的 `openDataSource()`
（`src/engines/rgss/project.js:392-429`）在两者都在时选归档，这是**当前实现的选择**，
不是对官方行为的断言。

**事件指令：只收五种码。** 表在 `src/engines/rgss/extract.js:79-85` 的 `COMMAND_TEXT`：

| 码 | 指令 | 取哪个参数 |
| --- | --- | --- |
| 101 | Show Text 的头部 | `parameters[0]`，说话人名，空串不收 |
| 102 | Show Choices | `parameters[0]` 数组的每个元素（选项标签） |
| 320 | Change Actor Name | `parameters[1]` |
| 401 | Show Text 的一行台词 | `parameters[0]` |
| 405 | Scroll Text 的续行 | `parameters[0]` |

刻意不进的码，理由分别是：

- **402**（选项分支标记）：文本与配对的 102 同源，收了只会多一条 context，不会多一条
  可翻译文本（`src/engines/rgss/extract.js:73-76` 的注释就是这么写的）。
- **108 / 408**：编辑器注释，玩家看不到。
- **355 / 655**：Ruby 脚本行，是代码不是台词。
- **231 / 322**：图片文件名，改了游戏会找不到图。
- **111 / 118 / 119 / 122 / 123 / 283 / 284**：脚本、资源与数值操作数，同上。

**数据库文档的字段表**（`src/engines/rgss/extract.js:41-52` 的 `RGSS_DB_FIELDS`）。
扩展名随版本变，所以按 **base name** 匹配：

| 文档 | 收的字段 |
| --- | --- |
| `Actors` | `name`、`description`、`nickname` |
| `Classes` | `name`、`description` |
| `Skills` | `name`、`description`、`message1`、`message2` |
| `Items` / `Weapons` / `Armors` / `Enemies` | `name`、`description` |
| `States` | `name`、`message1`–`message4` |
| `Tilesets` | `name` |
| `CommonEvents` | `name`，加上它的事件指令 |

**`System`** 只收两处纯文本与四张术语表（`src/engines/rgss/extract.js:58-61`、`:260-287`）：

- `@game_title`（游戏标题）与 `@currency_unit`（货币单位），context 分别是
  `System.rvdata2:game_title` / `System.rvdata2:currency_unit`。
- `@terms` 下的 `@basic`、`@params`、`@etypes`、`@commands` 四张表，数组的每个元素都收，
  context 形如 `System.rvdata2:terms.params`。菜单上印的“等级”“攻击”“新游戏”就是这四张表。
- 其它 `@*_name` 字段（`@title1_name`、`@battleback_name` 之类）全是资源名，一个都不收。

**`MapInfos`** 只收 `@name`（地图名），context 是 `MapInfos.rvdata2:name`。
**`Troops` 与 `Map*`** 只收事件指令，没有字段表。其它文档（`Scripts`、`Animations`
这类）根本不打开——不在 `RGSS_DB_FIELDS` 里、也不是刚才那几类的文档直接跳过。

**`@note` 一律不收。** 它是 RPG Maker 的脚本元数据通道（自定义图标标签之类），玩家读
不到，翻译它只会破坏插件的数据。这条与“资源名不收”一起写在
`src/engines/rgss/extract.js:35-37` 的注释里。

**context 格式**：`<文档名>:<401 这类指令码>` 或 `<文档名>:<字段名>`，指令码不带方括号，
例如 `Map001.rvdata2:401`、`Actors.rvdata2:name`、`System.rvdata2:terms.params`、
`MapInfos.rvdata2:name`。打包版与磁盘版用同一个文档名，所以 context 不随分发形式变。

**失败不中断。** 一个解不开的文档进 `undecodable`（`<文档名>: <error>`，单行），遍历
继续；`documents` 与 `encodings` 只在成功解码后加一（`src/engines/rgss/extract.js:421-423`），
所以 `scan` 的 `data files` 与 `doctor` 首行括号里的数是同一个数。

**`encodings` 的语义按来源变**：打包版一律记 `marshal`（所有文档都来自同一份 Marshal
字节流），磁盘版记文件扩展名（`rvdata2` / `rvdata` / `rxdata`）——
`src/engines/rgss/extract.js:422-423`。

**`engineVersion`** 是字符串 `"1"` / `"2"` / `"3"`（对应 XP / VX / VX Ace），
来路见 §6.2 的版本来源一行；一个都读不到就是 `null`，`scan` 的 `engine    : rgss`
后面就不带版本号。

**实测规模（外部样本，非仓库可复现）。** 一款 RGSS3（VX Ace）商业游戏，日文原版加中文
补丁：`Game.rgss3a` 644,284,359 字节，归档里 5,138 个条目，其中 `Data/` 399 个
（398 个 `.rvdata2` 加 1 个非数据的 zip 包）、`Graphics/` 4,739 个。381 张地图，364 张
带事件，共 5,300 个事件。抽取结果：394 个文档、31,730 条唯一串 / 49,732 条出现次数、
0 条 `undecodable`、282 个文件有文本，耗时约 380 ms。

这套样本里含反斜杠转义码的条目 2,063 条，共 23 种码：`\i[n]` 2,252、`\c[n]` 557、
`\v[n]` 517、`\!` 313、`\>` 272、`\A[n]` 204、`\W[n]` 179、`\n[n]` 89、`\V[n]` 76、
`\T[n]` 73、`\t[n]` 72、`\C[n]` 51、`\a[n]` 46、`\N[n]` 43、`\s[n]` 33、`\w[n]` 30、
`\S[n]` 10、`\{` 7、`\I[n]` 6、`\}` 5、`\.` 4、`\F[n]` 2、`\^` 1。它们全部落在
`src/core/textkey.js` 的通用 tokenizer 覆盖范围内，所以 RGSS 不需要自己的一套控制码
解析器，只在自己的 profile 里声明用的是这一套（`src/engines/rgss/profile.js:22`）。

版本判定的旁证（离线核过，不是工具行为）：该游戏的 `Data/Scripts.rvdata2` 里有 234 个
脚本条目，`codeobj` 是 deflate 压缩的 Ruby 源码（解压后是 `# ■ Main` 这类 RGSS 脚本）。
本版**既不抽也不读** `Scripts`：它不在 `RGSS_DB_FIELDS` 里，也不是 `System` /
`MapInfos` / `Map*` / `Troops`，所以 `src/engines/rgss/extract.js:413` 的 `continue`
直接跳过，连 `readDocument` 都不会调。这份样本不是仓库里的夹具，也不构成对商业 RGSS
游戏的验收。

### 13.4 Kirikiri（KAG）

与前三节共享的是**策略**（只增不删、context 指回原位置、`scan` 不需要字典、
解码失败的来源只记录不中断），不同之处如下。

**XP3 容器。** `data/` 直接下层（或根目录本身，见 §6.3）的每个 `.xp3` 都是归档：

- 头部 40 字节，magic 是 8 字节 `XP3\r\n \n\x1a`（`src/engines/krkr/xp3.js:29`）；
  头里还带一个版本标记与索引区的 64 位偏移，读取器只校验 magic，其余按偏移走。
- 索引容器头是 `{u8 模式, u64 压缩长度}`，模式 0 原样、1 zlib；真实归档在压缩长度后面还有一个 8 字节未压缩长度字段（头共 17 字节），合成夹具则没有——读取器按 zlib 头特征自动判位。解开后前 4 字节
  必须是 `File`（标准索引）。改过的索引（`Hxv4`，部分汉化发行版在用）**报
  `E_UNSUPPORTED`，绝不猜**：
  `<archive>: the XP3 index uses an unsupported format ("Hxv4") - yakusha only reads standard XP3 indexes`
  （`src/engines/krkr/xp3.js:77-80`）。
- 文件条目由 `info`（原始名，UTF-16LE）、`segm`（每段 28 字节：模式 / 绝对起点 /
  原始长 / 压缩长，多段文件存在）与 `adlr`（重组后字节的 adler32）三个子块组成；
  读取器逐条重组并校验 adler32 与长度。开发期读过的样本归档，**所有条目都校验通过**。
  条目上限 100,000（`src/engines/krkr/xp3.js:32`），防的是构造出来的恶意归档。

**KS 脚本。** 归档里扩展名为 `.ks` 的条目按行处理（`src/engines/krkr/ks.js`）：

- 编码先按 BOM 识别 UTF-16LE / UTF-16BE（本地化组常见），否则先按 UTF-8 严格解码、失败退回 Shift_JIS；Shift_JIS 下出现替换字符就把整份脚本
  记一行 `undecodable`（`N undecodable byte(s) under Shift_JIS`），**已解出的行仍然收**。
- 行分五类：空行、注释（`;` 开头）、标签（`*` 开头）、纯标签行（行首 `[` 或 `@`）、文本行；文本行进字典。0.55 起，行首 `[` 的行剥掉标签后若还有可见文本，剩余文本也按文本行收进字典（宏引用对白 `[「]text」` 由此不再整行丢失）；行首 `@` 的行整行都是标签，从不进字典。
- `[iscript]` 开启的 TJS 代码块到 `[endscript]` 为止整行跳过（两种拼写都认，未闭合就跳到文件尾，0.54 起）：那些行是引擎执行的代码，从来不会当台词显示；说话人跨脚本块保留。
- 行内标签（`[r]`、`[er]`、`[emb exp=...]`……）从存下的字符串里剥掉；`[[` 转义出
  字面 `[`（`src/engines/krkr/ks.js:72-120`；引号属性值里的 `]` 不截断标签，0.55 起；`[[` 的加倍规则在
  `src/engines/krkr/profile.js:31-64`）。
- `[name_set name=...]` 逐行跟踪说话人（`src/engines/krkr/ks.js:121-134`，含 `@name_set` 单行形式，测试
  `test/krkr-ks.test.js:69-80` 与 :104-135）；**0.13 的字典不存说话人**，speaker / terms 命令照旧
  靠共享 pipeline 在字典键上工作。
- 上下文是 `<归档内条目名>:<行号>`，例如 `scenario/first.ks:2`；行号从 1 起。

**`.tjs` 只计数不解析。** TJS 是编程语言，不懂代码就翻它的字符串不安全；`scan` 里
它们只体现在计数上（`src/engines/krkr/extract.js:98-101` 的注释）。其余扩展名静默计入
`encodings` 的总数，不逐个列出。

**失败不中断。** 一个打不开的归档进 `undecodable`（`<归档名>: <error>`，单行；
0.47 起归档级错误不再重复归档名，此前会输出 `data.xp3: data.xp3: ...`），
遍历继续；`documents` 与 `encodings.xp3` 只在归档成功打开后加一
（`src/engines/krkr/extract.js:96`），所以 `scan` 的 `data files` 与 `doctor`
首行括号里的数是同一个数。`encodings` 一律记 `xp3`。

**`engineVersion` / `gameTitle` 恒为 `null`**：标题与版本住在加密或可选的配置文件里，
0.13 不解析（`src/engines/krkr/project.js:117-145` 的注释）；`scan` 因此显示
`(untitled)`，engine 行不带版本后缀。

**同名文本合并。** 不同位置出现同一字符串时，字典里只有一条，`count` 累加、
contexts 合并（`src/engines/krkr/extract.js:74`）。

**实测规模（外部样本，非仓库可复现）。** 开发期读过两款真实 Kirikiri 游戏的归档
（含一份语音归档），所有条目的 adler32 与长度都校验通过；具体数字不写进文档——
它们随游戏而变，也不构成对商业 Kirikiri 游戏的验收。

## 14. 引擎覆盖与未来引擎

已经接入的：

| 引擎 | 文本形态 | 运行时档 | 状态 |
| --- | --- | --- | --- |
| RPG Maker MZ | `data/*.json` | `plugin`（L4-plugin） | 0.10 已实现 |
| RPG Maker MV | `data/*.json` | `plugin`（L4-plugin） | 0.10 已实现 |
| Ren'Py | `.rpy` 明文 / `.rpyc` 编译 / `.rpa` 归档 | `translation`（L4-resource） | 0.11 实现 L2–L4；0.83 补 RPA 与商业游戏 L4；0.84 补 screen AST 文本（含 quick menu）与生成译文清理 |
| RGSS (XP/VX/VX Ace) | Ruby Marshal：`Data/*.rxdata` / `.rvdata` / `.rvdata2`，或 `RGSSAD` 家族归档 | `inject`（L4-inject，原生注入器） | 0.12 接 L1–L3；0.18 补上 L4 注入器，0.71 起普通 `install` 自动选择 |
| Kirikiri | XP3 归档里的 `.ks` 脚本（KAG 标签） | `patch`（L4-patch，覆盖归档） | 0.13 接 L1–L3；0.74 补上 L4：写 `patch.xp3` 覆盖归档 |

RGSS 的 L1–L4 是这么算的：L1 是识别（`Game.ini` / 归档 / `Data/`，版本 `"1"`–`"3"` 判得出来），
L2 是真实游戏提取（§13.3 末尾那款商业样本 394 个文档、31,730 条唯一串、0 条解码失败），
L3 是翻译与校验（`translate` / `verify` / `speaker` / `terms` / `export` 都跑同一套
pipeline，profile 里带反斜杠转义码的 grammar 与判据）。L4 是 0.18 的原生注入器交付：
`install` 把四个组件与 `dictionary.txt` 写进 `yakusha/native/`，`launch` 经
`yakusha_injector.exe` 注入 hook（§7.7）。L5（卸载验证）由契约测试的“install →
uninstall 前后目录还原”覆盖。它不是“完全支持 RGSS”：注入只覆盖 `load_data` 可达的
字符串（§7.7 已知限制）。

Kirikiri 的 L1–L3 同理：L1 是识别（`data/` 或根下的 `.xp3`，BFS 最多 3 层），
L2 是真实归档提取（§13.4 末尾：开发期样本全部条目校验通过），L3 是翻译与校验
（`translate` / `verify` / `speaker` / `terms` / `export` 跑同一套 pipeline，profile
带 KAG 方括号标签的 grammar 与判据）。L4 是 0.74 的覆盖归档交付：`install` 写
`data/patch.xp3` 与 `yakusha/krkr-patch.json`，引擎按自己的归档顺序加载后覆盖
`data.xp3` 的同名脚本（§7.8）；L5 同样由“install → uninstall 前后游戏归档不变”覆盖。

还没做的（只记边界，不排期）：

| 引擎 | 文本形态 | 可能的运行时 | 状态 |
| --- | --- | --- | --- |
| Unity | 资源包 / Mono / IL2CPP | `inject` 或运行时补丁 | 不做 |
| Wolf | 自有归档 | `inject` | 不做 |

L4-plugin / L4-resource / L4-inject / L4-patch 是
[dev/ENGINE-STRATEGY.md](dev/ENGINE-STRATEGY.md) §5.5 的四档交付术语：plugin 是
“加插件、删文件即还原”，resource 是“生成引擎自带的资源、删文件即还原”，inject 是
“注入原生 hook、删掉注入目录即还原”（RGSS 走这一档），patch 是“写一个引擎会加载的
覆盖归档、删掉即还原”（Kirikiri 走这一档，不改游戏自己的归档）。
Ren'Py 做到了 L2（真实游戏提取，含 `.rpa` 内的 `.rpyc`）、L3（翻译与校验）、L4（运行时交付），
**L5（卸载验证）由契约测试里的“install + uninstall 前后脚本逐字节不变”覆盖**。
不要说“完全支持 Ren'Py”：三档里每一档的实际含义都以战略稿的定义为准。

新引擎必须自带：adapter、capabilities、fixture、契约测试、启动规则（如果有 exe）、
自己的 profile。不允许把引擎特判写进 `src/pipeline`；引擎专属校验规则挂在 adapter 上——
0.10.x 起是一份 `profile` 数据（`src/engines/profile.js`、
`src/engines/renpy/profile.js`、`src/engines/rgss/profile.js` 与
`src/engines/krkr/profile.js`，含 prompt / grammar / slots / validate / verify），
`rules` 三键保持不变。

源语言也走同一条接缝（0.75 起）：profile 不再假定“原文是日文”。引擎 profile 只声明
grammar / slots / validate / verify，源语言由 `src/languages/` 提供——`ja.js` 是假名
判定与日→中判据，`en.js` 是拉丁词判定与英→中判据，`traditional.js` 是两种源语言共用
的繁体字表。`src/engines/language-pair.js` 的 `sourceProfile(profile, sourceLang)`
把两者合成一份新 profile：`ja` 直接返回原对象（默认路径逐字节不变），其它源语言才替换
`prompt.task` 的源语言名，并换上该语言的 `validate` / `verify`（残留判据与
`residualKind`）。所以新引擎只需要写一份“日语源”的 profile，多语言支持由语言层补，
不用在 `src/pipeline` 里加分支。CLI 的 `--source-lang` 只影响提示词与校验，
不影响 `scan` / `extract`（提取层不按语言过滤文本）；GUI 在 Settings 里选。

RGSS 接入时这三样都按这个模式落：adapter（`src/engines/rgss/adapter.js`）、fixture
（`test/rgss-fixture.js` 在 `os.tmpdir()` 里合成，不在 `test/fixtures/` 下）、契约测试
（`test/rgss-adapter.test.js` + `test/rgss-cli.test.js`）；`src/pipeline` 一行没改。
Kirikiri 照抄了这个模式：`src/engines/krkr/` 五个模块、`test/krkr-fixture.js`、
`test/krkr-adapter.test.js` + `test/krkr-cli.test.js`，`src/pipeline` 同样一行没改。

## 15. 验收清单

- [x] `detectProject` 对错误目录/多根返回判别式，不抛、不写盘。
- [x] registry 按 `mz → mv → renpy → rgss → krkr` 顺序；同目录双 core 取 MZ。
- [x] MZ / MV 两个 fixture 都过同一套契约测试；MV 的 CDP 能力为 false。
- [x] 五个 adapter 的 capabilities 七键齐全，`runtime` 分档为 `plugin` / `plugin` /
  `translation` / `inject` / `patch`，`rules` 三键不变（`test/engine-contract.test.js` 逐个断言）。
- [x] 安装幂等、卸载逐字节还原、漂移时不还原；路径逃逸被拒。
- [x] launch 发现规则全测；spawn 参数与 env 用假实现断言；非 Windows 报平台错误。
- [x] `attach` 桩返回 `E_NOT_IMPLEMENTED`，能力为 false；五个引擎共用同一个桩。
- [x] `import "yakusha"` 自引用可用；旧深路径仍可用。
- [x] 版本三处一致；`--version` 有测试。
- [x] Ren'Py：`.rpy` 与 `.rpyc` 都能抽，同 stem 只读 `.rpy`，`tl/` 与自己生成的
  翻译文件被跳过，解码失败只记一行不中断。
- [x] Ren'Py：`install` 只生成 `game/yakusha_translation.rpy`，`uninstall` 只删它；
  前后游戏脚本逐字节不变；零已译条目报 `E_NO_DICTIONARY` 而不是写空文件。
- [x] Ren'Py：doctor 把翻译文件当 install 与 runtime 两项检查，首行按 `scripts` 计数。
- [x] RGSS：`Game.ini` / 归档 / `Data/` 三种依据都能识别，版本 `"1"`–`"3"` 判得出来；
  打包版没有 `Data/` 也认；空目录报 RGSS 那句，同级两款游戏报 `E_MULTI_ROOT`。
- [x] RGSS：磁盘版与打包版抽出同一批串、同一批 context；`@note` 与资源名不收；
  一个文档解不开只记一行，其余照常抽（`test/rgss-extract.test.js`）。
- [x] RGSS：普通 `install` 自动选择原生注入器，拷四个组件 + `dictionary.txt` + `manifest.json`，`--dry-run` 只报计划；组件哈希不对时在写盘前失败；`--native` 仍作为兼容别名可用。
- [x] RGSS：`uninstall` 只删带自己 `manifest.json` 的 `yakusha/native/`，重复调用幂等；
  `launch` 装了原生层时经 `yakusha_injector.exe` 启动，没装时仍直接起 exe。
- [x] RGSS：`doctor` 装前 `not-installed`、装后 `ready`（install 与 runtime 两项都 ok；
  `runtime.entries` 等于字典行数）。
- [x] RGSS：`runtime` 为 `inject` 在契约测试里被断言（`RUNTIME_TIERS.rgss`）——其余引擎
  的档位不允许靠猜填。
- [x] Kirikiri：`data/`（或根目录本身）下的 `.xp3` 都能识别，空目录报 Kirikiri 那句，
  同级两款游戏报 `E_MULTI_ROOT`；`.tjs` 只计数不解析；`Hxv4` 索引报
  `E_UNSUPPORTED` 不猜（`test/krkr-project.test.js` / `test/krkr-xp3.test.js`）。
- [x] Kirikiri：`.ks` 按 UTF-8 严格解码、Shift_JIS 兜底；文本行收进字典、行内标签剥掉、
  `[name_set]` 逐行跟踪说话人但不进字典（`test/krkr-ks.test.js` / `test/krkr-extract.test.js`）；`[iscript]` 代码块与 `@` 标签行不进字典（0.54 起）；0.55 起行首 `[` 的标签行里剥掉标签后的可见文本进字典，行内标签扫描感知引号属性（`[「]text」` 这类宏引用对白不再整行丢失）。
- [x] Kirikiri：`install` 写 `data/patch.xp3` 与 `yakusha/krkr-patch.json`，只含已译
  `.ks`；二次 install 报 `unchanged`；`uninstall` 只删这两个文件，重复调用幂等；
  `--dry-run` 不写盘；无字典报 `E_NO_DICTIONARY`；`--embed` 报 `E_USAGE`。
- [x] Kirikiri：`doctor` 装前 `not-installed`、装后 `ready`；清单在而归档缺失时
  `broken`；`runtime` 为 `"patch"` 在契约测试里被断言，排第五由 adapter 测试钉住。
- [x] 源语言只走一条接缝：`--source-lang ja|en`（默认 `ja`）只影响提示词与校验，不影响
  `scan` / `extract`；`ja` 路径的 profile 对象与旧行为逐字节一致（`test/languages.test.js`）。
- [x] 四个引擎的英文源夹具各跑一遍 scan → extract → translate（mock）→ verify →
  install / uninstall；`verify` 把拉丁词残留记成 `source` 且只 warn，不阻断（`test/en-engines.test.js`）。
- [x] `--source-lang` 非法值报 `E_USAGE`，`doctor` 的「有些行会留原文」文案随源语言
  变成 English（`test/cli-source-lang.test.js`）。
- [x] GUI 的源语言选择器只在 Translate 与 Verify 生效，两者都显式下发 `--source-lang`
  （`test/gui-renderer.test.js`）。
- [ ] 用一款真实英文游戏跑通 en → zh 的 scan → extract → translate → verify → install / uninstall，全程不改动游戏文件；`verify` 的拉丁词残留只记 `source` 并 warn。
- [ ] `npm test` 在 `windows-latest` Node 22/24 全绿（推送后由 CI 验证）。
