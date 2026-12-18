# 架构说明：CLI 内核 + Electron 外壳 + 多引擎适配器

> 这份文档回答"以后要支持多引擎汉化工具那样的多引擎（包括进程注入）时，现在的架构怎么不返工"。
> 项目名 **Yakusha**，文中也称"本项目"。

## 1. 三条约束先摆出来

1. **core 零第三方依赖**：`bin/yakusha.js` 和 `src/` 只用 Node 标准库，Node >= 22 直接能跑。
   Electron 只进 devDependencies，打包成 exe 时是外壳，不是 core 的依赖。
2. **交付按引擎分档，每档写清卸载后的状态**：MZ/MV 走插件（插件档：删掉插件与 `plugins.js` 那一行即还原）；
   Ren'Py 走翻译脚本（translation 档：删掉 `game/yakusha_translation.rpy` 即还原）；
   RGSS（XP / VX / VX Ace）0.12 接入、0.18 补上注入档（原生注入器 + hook DLL：装进
   `<游戏>/yakusha/native/`，不改游戏文件，卸载删目录）；Kirikiri 0.13 接入、0.74 补上
   patch 档（写一个 `data/patch.xp3` 覆盖归档，引擎按自己的加载顺序用它盖住 `data.xp3`
   的同名脚本，卸载只删归档与清单）；Unity / Wolf 都还没接。五个引擎至此都有交付层。
   没有"全局可逆"这个产品承诺，只有每一档对玩家可验证的实际影响，见
   [dev/ENGINE-STRATEGY.md](dev/ENGINE-STRATEGY.md) §5.5。
3. **模型不可信**：译文先过校验再写字典；任何新引擎的接入都不能绕过这条流水线。

GUI 的定位是**壳**：玩家拖游戏进来、点按钮、看进度；汉化者仍然可以用 CLI 和脚本。
两者调同一份 core，不互相复制逻辑。

## 2. 分层

```
┌──────────────────────────────────────────────┐
│ gui/  (Electron)                             │  窗口、拖拽、设置、进度、对比编辑
│   main.js ── preload.js ── renderer/         │  main 直接 import core，不走子进程
└───────────────────┬──────────────────────────┘
                    │ 进程内调用 + IPC 事件（进度/日志）
┌───────────────────▼──────────────────────────┐
│ src/pipeline/  (引擎无关)                     │  provider、translate、wrap、verify、
│   dictionary / glossary / report / config     │  terms、speaker、report
└───────────────────┬──────────────────────────┘
                    │ EngineAdapter 契约（见 §3）
┌───────────────────▼──────────────────────────┐
│ src/engines/                                 │  mz、mv、renpy、rgss、krkr；未来 unity/godot/wolf…
│   detect / scan / extract / install / launch │  每种引擎一个目录 + 一个 adapter
└───────────────────┬──────────────────────────┘
                    │ 仅 capabilities.runtime = "inject" 时需要
┌───────────────────▼──────────────────────────┐
│ native/  (0.18)                               │  RGSS 注入器、hook DLL、清单
└──────────────────────────────────────────────┘
```

关键点：**"注入"是运行时模式之一，不是架构的前提。** MZ/MV、Ren'Py、RGSS 与 Kirikiri 的接入都不需要
原生代码：0.12 接进 RGSS 走的是纯 JS 路线（自己读 Ruby Marshal、自己解三种归档），0.13 接进
Kirikiri 同样纯 JS（自己解 XP3 归档、自己解析 KAG 脚本），一行 C 都没写。
只有到了"把译文真正送进运行时"这一步，才需要在写回数据文档、重写归档与 `inject` 之间选一条路。
RGSS 0.18 选了 `inject`，原生组件只存在于 `native/` 这一层，pipeline、字典、GUI 全程不动；
Kirikiri 与 Unity / Wolf 仍停在等这一步。

## 3. EngineAdapter 契约

每个引擎导出同一个形状（`src/engines/contract.js` 只放纯契约与辅助函数，
`src/engines/rm/base.js` 放 RPG Maker 的共享实现，具体实现放 `src/engines/<id>/adapter.js`；
`src/engines/adapter.js` 是给旧深路径的兼容 re-export）：

```js
export default {
  id: "mz",
  name: "RPG Maker MZ",

  // 只读探测，返回判别式：成功 {ok:true, project}，
  // 失败 {ok:false, code, message, candidates?}。
  // 预期失败不抛异常、不写盘、不联网；完整契约见 engines.md §4。
  detect(dir) { ... },

  // 声明能力，GUI 用它决定按钮可不可点，而不是点了才报错。
  capabilities: {
    extract: true,
    export: true,
    runtime: "plugin",      // plugin（MZ/MV）| translation（Ren'Py）| inject（RGSS）| patch（KRKR）| debug
                            // 0.74 起五个引擎都有档位，没有 null，见 §4
    launch: true,
    debuggable: false,      // 引擎本身是否支持 CDP（MZ true，MV false）
    attach: false,          // 工具是否实现 attach；到 0.18 全为 false
    liveReload: false,      // 运行中改字典能否立即生效；契约位存在，实现前恒为 false
  },

  scan(project) { ... },               // 文本量统计
  extract(project) { ... },            // 生成字典条目（带 context）

  // 装插件 / 写翻译脚本 / 装注入器 / 写覆盖归档；CLI 上已没有 E_NOT_IMPLEMENTED 路径
  installRuntime(project, opts) { ... },
  uninstallRuntime(project) { ... },       // 卸载后必须回到原版可运行状态（四档见战略稿 §5.5）

  launch(project, opts) { ... },           // spawn 游戏进程，返回 {pid, exe}
  attach(project) { ... },                 // 仅 debug / inject 模式：返回会话

  // 引擎专属的译文校验规则（MZ 的 \{ \} \V[n]、RGSS 的 \i[n] \c[n]、Ren'Py 的 {b} 与 [var]、Kirikiri 的 [r] 与 %N 都挂在这里）
  rules: { controlCodes: true, maxColumns: 0 },
}
```

契约测试平铺在 `test/engine-contract.test.js`（`npm test` 只收 `test/*.test.js`，
放子目录会静默不执行）：每个 adapter 都要过同一套用例——错误目录返回判别式而不抛、
detect 幂等、install 后状态可读回、uninstall 后回到安装前（RPG Maker 逐字节还原，Ren'Py 删掉
自己写的那一个文件）、launch 只 spawn 不接管、attach 到 0.18 仍明确报 not-implemented。
测试里有一张 `RUNTIME_TIERS` 表逐引擎断言 `capabilities.runtime`（`rgss` 是 `inject`、`krkr` 是
`patch`），所以"某个引擎其实有交付层"这种事不会悄悄发生。
用例清单见 [engines.md](engines.md) §12；Ren'Py、RGSS 与 Kirikiri 各有自己的用例文件
（`test/renpy-adapter.test.js`、`test/rgss-adapter.test.js`、`test/krkr-*.test.js`）；
RGSS 的注入器有独立夹具 `test/rgss-native-fixture.js`（真 SHA-256 造四组件），GUI 链路有
`test/gui-e2e.test.js` 走 `install`（RGSS 自动选原生层）。

## 4. 运行时模式：五档（其中 `debug` 仍是预留）

| 模式 | 适用 | 机制 | 卸载后 | 现状 |
| --- | --- | --- | --- | --- |
| `plugin` | MZ / MV | 装一个 JS 插件，包装 `DataManager.onXhrLoad`（MZ）或 `onLoad`（MV） | 逐字节还原 | **已实现**，4 款游戏验收 |
| `translation` | Ren'Py | 在 `game/` 下写一个 `yakusha_translation.rpy`，里面是 `translate <lang> strings:` 块 | 删掉这一个文件即恢复 | **已实现**（0.11），Ren'Py SDK 自带的两个示例游戏跑通五步（见 [games.md](games.md)） |
| `inject` | RGSS（XP / VX / VX Ace）；Unity / Godot / Wolf 等仍只预留契约 | 原生注入器 + 引擎钩子 DLL：装进 `yakusha/native/`，挂起启动游戏后载入 hook | 删 `yakusha/native/`，游戏文件从未改 | **已实现**（0.18；0.82 起 XP / VX / VX Ace 各一款真机验收，VX 也有产品化截图） |
| `patch` | Kirikiri | 写一个 `data/patch.xp3` 覆盖归档（只含已译 `.ks`）与清单 `yakusha/krkr-patch.json`；引擎按 `data.xp3` → `patch.xp3` 的顺序加载 | 删归档与清单，游戏自己的归档从未改 | **已实现**（0.74）：合成夹具覆盖 install/uninstall/doctor，另在真实商业归档副本上验过写入/回读与可逆性 |
| `debug` | NW.js / Electron / Chromium 系（含某些多引擎工具自带的运行时、部分 Unity WebGL 壳） | 启动参数 `--remote-debugging-port`，用 CDP `Runtime.evaluate` 注入钩子 | 结束即恢复 | **机制已实机验证**：MZ 加参数后可读 `SceneManager`、可改写 `startMessage`；但 `attach` 命令仍未实现（能力表 `attach:false`），MV 旧版不吃该参数 |

注意 `debug` 这一档很值钱：它证明"注入类目标"里有一整类可以**不写一行 C** 就拿下来。
未来排引擎优先级时，先做能用 `translation` / `debug` 吃掉的，再动 `inject`。

`translation` 档是 0.11 加的：Ren'Py 自己就有 `translate <lang> strings:` 这个机制，
所以不必写注入器，也不必改游戏脚本——生成一个只含 `old` / `new` 对的文件放在 `game/` 下，
引擎启动时自己就会读它。它比 `plugin` 档更"干净"（只有加法、没有修改），但也更弱：
只能做**整串替换**，一句台词里改一半做不到。

`patch` 档是 0.74 加的，专门解决"没有插件目录、也没有翻译资源目录"的引擎：Kirikiri
的文本在 XP3 归档内的 KAG 脚本里，引擎会按 `data.xp3` → `patch.xp3` → `patch2.xp3` 的顺序
加载、后加载的同名文件覆盖前面的。Yakusha 因此不需要解密或重写 `data.xp3`，只写一个
新的覆盖归档，里面是重写过的、有译文的 `.ks` 文件；`install` 同时写清单记录归档名、
条目数、字典哈希与归档哈希，`uninstall` 只删这两个文件。行匹配靠抽取时记录的
`archive.xp3:path/file.ks:line` locator，改写前校验源文本，所以游戏更新后旧字典不会
静默覆盖错行。krkr2 / krkrz 的加密归档变体读不出来，仍不在范围内
（`src/engines/krkr/patch.js` 与 [engines.md](engines.md) §7.8）。

RGSS 在 0.18 补上了"送进去"这一半，选的是 `inject`：`install` 把四个原生组件
（注入器、hook DLL、`libunwind.dll`、`bootstrap.rb`）、按当前字典生成的 `dictionary.txt`
和一份 SHA-256 `manifest.json` 写进 `<游戏>/yakusha/native/`，游戏文件一个字节都不改；
`uninstall` 只删这个目录。注入器以挂起方式创建 `Game.exe`，把 hook DLL 载入游戏进程；
hook 改的是 `kernel32!GetProcAddress` 的 IAT 槽，借此在 `RGSSGameMain` 解析出来时包住它，
用引擎自己的 `RGSSEval` 先跑 `bootstrap.rb`：后者把 `dictionary.txt` 读成 Ruby 哈希，
包一层 `load_data`，把数据文档返回的 Ruby 对象里可达的字符串（深度 64）替换成译文，
`Vocab` 兜底；日志写在 `yakusha/native/rgss-hook.log`。原生源码在 `native/rgss-hook/`
（Rust cdylib）与 `native/injector/`（Rust bin），`native/build.mjs` 构建，`native/prebuilt/`
随 npm 包分发。0.21 起 `doctor` 与 `launch` 会按 `manifest.json` 复核这六个文件：组件被删或
被改时 `doctor` 报 `broken`、`launch` 在启动前报 `E_IO`，不会把坏安装当成没装。0.22 起
`doctor` 还会比较当前项目字典与安装时生成的 `dictionary.txt`：安装后改过字典时 `install` 与
`runtime` 记 `warn` 并提示重装，`verdict` 仍是 `usable`，不会悄悄沿用旧快照。0.23 把同一个
「安装时快照」检查推广到 Ren'Py 的 `game/yakusha_translation.rpy` 与 MZ/MV 的
`--embed` 插件：字典在装后被改过时，`doctor` 的 `install` / `runtime` 都记 `warn`，
提示重跑对应的 `install`。

## 5. 文本通道：各档投递吃同一份数据

运行时消费的统一载荷，就是 `yakusha/dictionary.json` 的形状：

```json
{
  "format": "yakusha/1",
  "game": "游戏标题",
  "updatedAt": "2026-10-25T00:00:00.000Z",
  "entries": {
    "原文": { "text": "译文", "contexts": ["Map001.json:401"], "engine": "mz", "locator": ["Map001.json#/events/1/pages/0/list/2/parameters/0"] }
  }
}
```

手写的字典可以用扁平形式 `"原文": "译文"`（工具会当成没有 `contexts`），但工具写出的永远是上一种。
`engine` / `locator` 是 0.17 新增的可选溯源字段（`FORMAT` 仍是 `yakusha/1`）：前者记条目来自哪个引擎，
后者记原文在数据文件里的精确位置；0.17 之前写出的字典没有它们，照常读。
可选字段 `review` 记录人工审校。值 `marked` 表示待查，`approved:<sha256>` 中的摘要按已审校译文的 UTF-8 字节计算。核心读写字典时忽略或移除无效及过期的审校状态。它不参与运行时翻译查找，不改变 `yakusha/1` 的必填字段，旧版本重写字典时可能丢弃该字段。

0.30 起，工具写 `yakusha/dictionary.json` 时先写同目录的临时文件再 rename 覆盖目标，进程中断最多留下一个可删的临时文件，原字典仍是完整的上一版。0.31 起同一套原子写也用于 GUI 凭据、原生组件复制与 `dictionary.txt` / `manifest.json`；0.32 起 `js/plugins.js` 及其备份、报告/名字模板/术语表输出也走同一套原语。

三种投递方式，按引擎能力选：

| 通道 | 谁用 | 特点 |
| --- | --- | --- |
| 静态文件 | MZ/MV 插件、Ren'Py 翻译脚本、RGSS 的 `dictionary.txt`、Kirikiri 的 `patch.xp3` | 现在就是这样；`install --embed` 可把译文嵌进 MZ/MV 插件；RGSS 0.18 起由注入器读 `yakusha/native/dictionary.txt`；KRKR 0.74 起把已译 `.ks` 打成引擎会加载的覆盖归档 |
| 本地 HTTP | 注入钩子 / 调试会话 | GUI 改一条、游戏里立刻变；支持热重载 |
| 共享内存 / IPC | 原生 hook | 最低延迟，实现最重 |

**载荷形状就是字典文件本身**（`format` + `entries`）：`rules`（转义码、行宽、说话人判定）由插件/引擎适配器持有，**不进 payload**。以后加投递通道不用改游戏侧钩子。

三种通道都是"运行时"通道，前提是引擎里有一层能被我们喂数据的代码。RGSS 0.18 起有了这一层
（注入器 + hook，走静态文件）；Kirikiri 0.74 起也有——它不喂字典，而是把译文**编译回
引擎会加载的资源**：`install` 把已译 `.ks` 写进 `data/patch.xp3`，引擎按归档覆盖顺序
自然读到。形态上它仍算静态文件（卸载删文件即还原），但内容不是字典而是完整的脚本；
这也是它没有 `dictionary.txt` 可热重载的原因。

## 6. GUI 与 core 的边界

- `gui/main.js` 不 `spawn` CLI：命令层 `gui/handlers.js` 包住 `src/cli/runner.js` 的
  `runCommand`（CLI 同一个缝），并把每个结果归一成与 `--json` 逐键一致的信封。
  0.73 起 `gui/worker-host.js` 把每条命令交给 `gui/worker.js` 的 worker 线程执行，
  主进程只保留窗口、IPC、单飞与取消转发；worker 仍 import 同一份 core。
  这满足"CLI 为主、GUI 隐藏控制台"。
- 渲染进程不开 `nodeIntegration`；`contextIsolation: true`，preload 只暴露白名单方法
  （`run`/`cancel`/`pickDirectory`/`resolveInput`/`saveApiKey`/`hasApiKey`/`clearApiKey`/
  `onProgress`/`onWarning`/`onResult`/`pathForFile` + 命令清单）。
- 长任务（翻译等所有命令）跑在 `worker_threads` 里，进度与警告经 `gui/worker-host.js`
  转给主进程，再由 `webContents.send` 推给渲染进程；取消是 main→worker 的一条
  `{type:"cancel"}` 消息，最终仍落到 runner 的 `AbortSignal`。接口与 0.72 相同。
- 拖拽取真实路径用 Electron 的 `webUtils.getPathForFile`（浏览器拿不到绝对路径，
  这也是选 Electron 而不是本地网页版的根本原因）。主进程的 `gui:resolve-input`
  只看 `stat` 元数据：拖入文件（例如游戏 exe）时把它所在目录交给 `scan`，拖入
  目录时原样扫描；界面分别显示「Selected …」和 `scan` 解析出的「Project root …」。
- 字典编辑器走两条专用通道 `gui:dict-load` / `gui:dict-save`（不是 CLI 命令，不在命令白名单）：
  `gui/dictionary.js` 复用 `src/core/dict.js` 的加载/校验/保存，每次只写一条。
- `launch` 也在白名单里（14 个命令全量开放）：主进程不做自己的进程管理，
  spawn 的环境清洗与 `--exe` 契约都留在 `src/engines/launch.js`，GUI 与 CLI 同一条路。
  GUI 的 install/uninstall 与 CLI 同一条路：0.71 起 `install` 按引擎自动选择交付方式，GUI 不再特判。
- 不加载任何远程内容；游戏目录一律当不可信输入校验。

## 7. 目标目录结构

```
bin/yakusha.js            CLI 薄壳（core 零第三方依赖；GUI 阶段才引入 Electron）
src/core/                引擎无关：dict、datafile、textkey、pluginsfile、config…
src/engines/
  adapter.js             契约与辅助（detect 结果形状、capability 常量）
  registry.js            按顺序探测：mz → mv → renpy → rgss → krkr（顺序是公开契约，见 registry.js）
  mz/adapter.js          mzproject、extract、install、plugin 模板
  mv/adapter.js
  renpy/                 project（game/ 发现）、extract、rpyscript/rpyc 解析、runtime、profile
  rgss/                  project（Game.ini 与三种归档发现）、archive（RGSSAD 家族解密）、
                         marshal（Ruby Marshal 4.8 读写）、extract、profile、
                         native（原生组件安装、dictionary.txt、注入器启动）
  krkr/                  project（XP3 归档发现）、xp3（归档解包）、ks（KAG 脚本行解析）、extract、profile
src/pipeline/            provider、translate、glossary、verify、wrap、terms、speaker、report
gui/
  commands.js            IPC 命令白名单（14 项，不 import runner）
  handlers.js            命令层：runCommand 包装 + CLI 一致信封
dictionary.js          字典编辑器数据层：core/dict 的读/写一条，CLI 同一套校验
  worker.js              worker 线程入口：执行一条命令并回传 progress/warning/result
  worker-host.js         主进程侧 worker 宿主：单飞、取消、错误信封与消息转发
  credentials.js         safeStorage 凭据信封（读/存/清，config.md §8 契约）
  main.js preload.js renderer/
native/                  rgss-hook/（Rust cdylib）、injector/（Rust bin）、build.mjs；prebuilt/ 随 npm 包分发（gitignore，CI 构建）
test/engine-contract.test.js  适配器契约测试（平铺，npm test 只收 test/*.test.js）
test/fixtures/           各引擎最小夹具（mini-mz、mini-mv、renpy-*、rgss 与 krkr 夹具分别由 test/rgss-fixture.js、test/krkr-fixture.js 现场生成）
```

## 8. 为未来注入预留的五个点

1. **能力矩阵驱动 UI**：GUI 的按钮由 `adapter.capabilities` 决定，
   没实现的能力显示为灰色 + 原因，而不是点击后抛异常。
2. **native helper 清单**：0.18 已落地为 `native/prebuilt/manifest.json`（`schema: 1` +
   `files: {文件名: sha256}`，只列四个组件），安装时逐文件校验；文件缺失或哈希不符时报
   `E_IO` 并拒绝安装。
3. **会话生命周期**：`attach()` 返回 `{status, detach(), on('exit')}`；
   注入失败必须能回退到原版启动并告诉玩家原因，不能把游戏弄成打不开。
4. **权限与误报**：注入在用户权限下运行（非管理员优先）；杀软误报写进 FAQ。
   代码签名已决定 0.10/0.11 不做（纯 JS，用户跑的是自己签名的 node.exe）。
   0.18 触发了"有原生组件就要重新评估签名"这个前提：RGSS 注入器与 hook DLL 已经随包分发，
   但这一版仍不签名，完整性靠 SHA-256 `manifest.json`；未签名组件可能被杀软误报，
   Authenticode 是后续步骤，不签名的四道拦截见战略稿 §9.4。
5. **引擎专属规则挂在 adapter 上**：MZ 的转义码、行宽、说话人判定，Ren'Py 的
   `{b}` 标签与 `[var]` 插值，RGSS 的 `\i[n]` / `\c[n]` / `\!<>.` 一族
   （与 MZ 同源，0.12 实测 23 种码全部落在 `src/core/textkey.js` 现有规则里，
   所以 `rgssProfile` 直接复用通用 tokenizer），Kirikiri 的方括号标签语法（`[r]` 换行、
   `%N` 占位、`[[` 转义字面 `[`，`krkrProfile` 自带 tokenizer，不复用 MZ 的反斜杠规则），
   都不能硬编码进 pipeline；新引擎只实现自己的 `profile` 与 `validate(entry)`。

## 9. 分批计划

> 本节排期已按 2026-10-25 的决定更新，权威版本见 [dev/ENGINE-STRATEGY.md](dev/ENGINE-STRATEGY.md) §6.3。
> 本文件冻结的是**接口契约**（信封、错误码、adapter 形状），不是版本排期；排期变动不改契约。

| 版本 | 内容 | 验收 |
| --- | --- | --- |
| 0.10.0 | core 适配器化：`engines/registry` + mz/mv adapter 包住现有逻辑；新增 `export`、`launch`、`config`；全部命令 `--json` 稳定；契约先冻结（见下文五篇设计稿） | 既有测试全绿不降，新增适配器契约测试 |
| 0.10.x | ~~引擎拆缝 refactor~~（**已完成**，`refactor/engine-seams`）：引擎事实集中到 `src/engines/profile.js` 与 `rmFilePlan`，pipeline 从 `options.profile` 读、缺省回退原实现 | 354 pass（346 原有断言未改 + 8 条 profile 等价性新测试） |
| 0.11.0 | **已交付**：Ren'Py 接入——`.rpy` 解析器 + `.rpyc`（RENPY RPC2 头）解码、`game/` 项目发现（最多 3 层）、`translate <lang> strings:` 投递、Ren'Py 专属 profile 与 doctor 检查。战略稿 §6.3 排在 0.11 的"通用内容导入 v1"没有随这一版交付：源码里没有导入入口，命令仍是 13 个 | 459 pass / 0 fail；Ren'Py 8.5.3 SDK 自带的两个示例游戏走通 scan → extract → translate → install → uninstall，见 [games.md](games.md) |
| 0.12.0 | **已交付**：RGSS（XP / VX / VX Ace）接入，纯 JS——Ruby Marshal 4.8 读写、三种 RGSSAD 归档解密、`Game.ini` 与 `Data/` 项目发现、按事件指令与数据库字段抽取。**没有交付层**：`runtime` 是 `null`，`install` / `uninstall` 报 `E_NOT_IMPLEMENTED`；战略稿 §6.3 原本排在这一版的"inject + 原生 helper"没有做；路线已于 2026-10-27 拍板为原生注入器 + hook DLL（工具链已就绪），实现待后续工作包 | 548 pass / 0 fail（新增 89 条）；一款 RGSS3 商业游戏走通 scan → extract，31,730 条唯一串、0 条 `undecodable`，见 [games.md](games.md) |
| 0.13.0 | **已交付**：表格导出 v1——`export` 支持 `--format json / tsv / csv`，新增 `import` 命令回灌（round-trip 字节相同）；Kirikiri 接入，纯 JS（XP3 解包 + KAG 脚本解析），**没有交付层**：`runtime` 是 `null`，`install` / `uninstall` 报 `E_NOT_IMPLEMENTED` | 603 pass / 0 fail；export → import → export 的 round-trip 有测试钉死字节相同；Kirikiri 覆盖为合成夹具级（0.16 补做了真实归档复核，见 0.16 行） |
| 0.14.0 | **已交付**：GUI 最小外壳（Electron）——runner 抽缝（`src/cli/runner.js`，CLI 输出逐字节不变）、同进程调 core、进度事件 + 协作式取消、safeStorage 记住密钥、launch 接入外壳、最小字典编辑器；原计划随版的 NScripter 没有做（本机无验收样本） | 645 pass / 0 fail；`gui/handlers.js` 信封与 CLI 逐键对拍；真机窗口走查顺延（headless 环境无法开窗） |
| 0.15.0 | **已交付**：通用内容导入——`import` 加 `jsonl` 输入与 `--create`（无字典时直接建库），覆盖外部表格/JSONL 内容；原计划的 KRKR 注入没有做（交付层路线未拍板，见 DEVLOG §8.1 第 10 行） | 650 pass / 0 fail；JSONL 与 --create 有独立测试 |
| 0.16.0 | **已交付**：GUI 按引擎能力位灰显按钮——`scan` 载荷带 `capabilities`（只增不改），没有交付层的引擎（RGSS、Kirikiri）install/uninstall 置灰并写明原因；GUI handler 缝的 E2E 测试把三条交付档链路各走通 | 652 → 655 pass / 0 fail（0.16 内的 Kirikiri 真机修正后全量 657）；无窗口环境可验项全验，真机窗口走查顺延 |
| 0.17.0 | **已交付**：字典溯源字段——条目可选 `engine`（来源引擎）与 `locator`（精确位置，`<file>#<JSON Pointer>`）；`FORMAT` 仍 `yakusha/1`，旧字典照读；rich JSON 导出/导入携带，TSV/CSV 仍三列 | 670 pass / 0 fail（新增 13 条） |
| 0.18.0 | **已交付**：RGSS 原生注入器交付层——`install --native` 把四个原生组件、`dictionary.txt` 与 SHA-256 `manifest.json` 装进 `yakusha/native/`，`launch` 经 `yakusha_injector.exe` 启动，`uninstall` 删目录；游戏文件不改 | 677 pass / 0 fail（新增 7 条）；一款 VX Ace 商业游戏真机验收；无签名 |
| 0.19.0 | **已交付**：`verify --kind` 严格校验——未知 kind 报 `E_USAGE` / 退出 2，合法值单一真源为 `src/pipeline/verify.js` 的 `VERIFY_KINDS`；合法列表与空 `--kind` 行为不变 | 678 pass / 0 fail（新增 1 条 CLI 用例） |
| 0.20.0 | **已交付**：GUI 渲染层契约测试与扫描状态重置——`test/gui-renderer.test.js` 用 stub DOM 覆盖扫描成功/能力灰显/多项目提示/字典编辑/密钥输入 7 条；新扫描开始时清空上一引擎的能力位，失败扫描后不会再带 `--native` | 685 pass / 0 fail（51 个测试文件） |
| 0.21.0 | **已交付**：RGSS 原生组件完整性检查——`nativeStatus()` 按 `manifest.json` 复核四个组件与 `dictionary.txt`；`doctor` 对损坏安装记 `install fail` / `runtime fail`、`verdict: broken`，`launch` 启动前报 `E_IO`，重装可修复 | 688 pass / 0 fail（新增 3 条 adapter 用例） |
| 0.22.0 | **已交付**：RGSS 原生字典过期检测——`nativeStatus()` 比较当前项目字典与安装时生成的 `dictionary.txt`，`doctor` 对过期安装记 `install warn` / `runtime warn`、`verdict: usable`，重装可更新 | 689 pass / 0 fail（新增 1 条 adapter 用例） |
| 0.23.0 | **已交付**：所有快照式交付的字典过期检测——Ren'Py 的 `game/yakusha_translation.rpy` 与 MZ/MV 的 `--embed` 插件同样与当前字典比较，`doctor` 记 `install warn` / `runtime warn`、`verdict: usable`，重装可更新 | 691 pass / 0 fail（新增 2 条：Ren'Py adapter 1 条、doctor 1 条） |
| 0.24.0 | **已交付**：术语表匹配性能——`src/pipeline/glossary.js` 的 Aho-Corasick 索引每次运行建一次、每个请求复用；10,000 条词表 × 40 行 batch 从约 7.0 ms/请求降到约 0.10 ms/请求（构建约 2.1 ms），选中行与顺序不变 | 692 pass / 0 fail（新增 1 条 glossary 索引用例） |
| 0.25.0 | **已交付**：Ren'Py 译文文件快照检查的边界修复——装后把字典所有译文清空（重新生成的文件不带任何条目）原先不会触发过期判断，现在 `translation.dictionaryStale` 为真、`doctor` 的 install / runtime 记 `warn`、`verdict: usable` | 693 pass / 0 fail（新增 1 条 adapter 用例） |
| 0.26.0 | **已交付**：字典键安全加固——`__proto__`、`constructor` 等原型名按普通条目读写（`Object.defineProperty` + `Object.hasOwn` 守卫），加载、写入与导入都不再把它当成原型设置器 | 697 pass / 0 fail（新增 4 条：dict 3 条、export 1 条） |
| 0.27.0 | **已交付**：XP3 读取器加固——索引流与单条目读取设 64 MiB 上限、索引/段尺寸必须落在归档文件内，损坏或恶意归档报 `E_IO` / `E_UNSUPPORTED` 并进 `undecodable`，不再抛出 `RangeError` 或耗尽内存 | 700 pass / 0 fail（新增 3 条 malformed-archive 用例） |
| 0.28.0 | **已交付**：引擎版本矩阵——五个 adapter 声明 `versions`，`doctor` 对读不到、未实测或超出区间的版本追加一条 `version` 检查（`info` / `warn`），覆盖范围内的版本不额外占一行 | 709 pass / 0 fail（新增 9 条：versions 8 条、doctor 1 条） |
| 0.29.0 | **已交付**：`data/` 的 XOR 探测按首字节筛选候选 key（不再盲试 256 个）；20 MB 损坏数据文件的 `scan` 从约 15.7 s 降到约 0.65 s | 712 pass / 0 fail（新增 3 条 XOR 候选用例） |
| 0.30.0 | **已交付**：`yakusha/dictionary.json` 与 GUI 凭据信封改为同目录临时文件加 rename 的原子写，进程中断不会再留下半个文件 | 716 pass / 0 fail（新增 4 条：atomic 3、dictionary 1） |
| 0.31.0 | **已交付**：RGSS 原生安装/卸载的路径包含检查 + 原子的组件复制；`src/core/paths.js` 成为插件、Ren'Py 与 RGSS 共用的 containment helper | 722 pass / 0 fail（新增 6 条：paths 3、atomic 1、rgss adapter 2） |
| 0.32.0 | **已交付**：安装状态文件（`js/plugins.js` 与备份）以及 `verify --write-report` / `speaker --write-names` / `terms --write` 的输出文件改用同一套原子写；`writeBytesAtomic` 也用于 RGSS 归档写入，输出路径不可用时统一报 `E_IO` | 724 pass / 0 fail（新增 2 条：atomic 1、cli 1） |
| 0.33.0 | **已交付**：`verify --write-report` 增加 `--report-format sarif`，写出 SARIF 2.1.0（规则 id、逻辑位置、稳定指纹），供 CI code scanning 消费；默认仍是 markdown | 729 pass / 0 fail（新增 5 条：report 2、cli 3） |
| 0.34.0 | **已交付**：`export --format jsonl` 输出 JSON Lines（一行一个对象、无 BOM、LF），并带回 0.17 的 `engine` / `locator` provenance；JSONL 导入接受这两个字段，导出再导入可完整往返 | 730 pass / 0 fail（新增 1 条 export jsonl） |
| 0.35.0 | **已交付**：`verify --fail-on error\|warning` 把发布闸门的判定阈值显式化；默认 `error` 保持原行为，`warning` 时警告也退出 1，SARIF 的 `executionSuccessful` 同步 | 733 pass / 0 fail（新增 3 条：cli 2、report 1） |
| 0.36.0 | **已交付**：`verify --require-complete` 把「还有未译条目」变成发布条件（`pending > 0` 即 findings / 1，即使 `problems` 为空）；markdown 报告与 SARIF 也按 `--fail-on` 与 `--require-complete` 复算 verdict / `executionSuccessful` | 738 pass / 0 fail（新增 5 条：cli 2、report 3） |
| 0.37.0 | **已交付**：markdown verify 报告的字段表转义 `\|` 与换行，游戏标题或字典路径带竖线时不再把表格拆成两列 | 739 pass / 0 fail（新增 1 条：report 1） |
| 0.38.0 | **已交付**：verify 的 findings 带出字典 v2 的 `locator` 位置（problem 上的 `locator` 数组、markdown 的 `at <位置>` 行、SARIF 的 `properties.locator`），报告能指到条目出处；无 provenance 的字典输出不变 | 741 pass / 0 fail（新增 2 条：verify 1、report 1） |
| 0.39.0 | **已交付**：`import --dry-run --create` 不再写盘——项目还没有字典时只在内存里建空字典并在 stderr 提示 `dry run: would create an empty dictionary`，不再留下 `yakusha/dictionary.json`；载荷与退出码不变 | 742 pass / 0 fail（新增 1 条：export） |
| 0.40.0 | **已交付**：`verify --write-report`、`speaker --write-names`、`terms --write` 拒绝把输出写到项目字典（`E_EXISTS`、退出 2、不写文件）；`export` 的既有守卫消息统一带原因 | 743 pass / 0 fail（新增 1 条：cli） |
| 0.41.0 | **已交付**：`terms` 识别 RGSS 数据库名表（`.rvdata2` / `.rvdata` / `.rxdata` 的 `Actors…:name`），VX Ace 样本 2,085 条字典的数据库名表条目从 0 变 35；Ren'Py/Kirikiri 的 context 仍不匹配 | 744 pass / 0 fail（新增 1 条：terms） |
| 0.42.0 | **已交付**：`install --dry-run` 在 RPG Maker 插件层与 Ren'Py 译文文件层也完全不写盘（不再创建插件/备份/译文文件），RGSS 的 `--native --dry-run` 保持原行为；文本统一多一行 `dry run   : nothing written` | 747 pass / 0 fail（新增 3 条：install 1、renpy-runtime 1、cli 1） |
| 0.43.0 | **已交付**：`uninstall --dry-run` 在 MZ/MV、Ren'Py 与 RGSS 三个交付层上只报告将要删除或还原的内容（打印同样的结论并加 `dry run   : nothing written`），不删文件、不改写或恢复 `plugins.js`、不碰 `yakusha/native/` | 751 pass / 0 fail（新增 4 条：install 1、renpy-runtime 1、rgss-adapter 1、cli 1） |
| 0.44.0 | **已交付**：`launch` 识别 MV 的 `www/` 资产根布局——项目根仍是 `www/`，启动器与工作目录取放着 `Game.exe` 的上一层；`data/www` 的浏览器构建不受影响 | 753 pass / 0 fail（新增 2 条 launch） |
| 0.45.0 | **已交付**：`scan` 文本模式的长文件名（≥24 字符）与计数之间保留一个空格，短文件名输出不变 | 754 pass / 0 fail（新增 1 条 cli） |
| 0.46.0 | **已交付**：RGSS `install --native --dry-run` 的 `state` 按真实安装预测（首次 `added`、已装 `unchanged`），仍不写盘 | 755 pass / 0 fail（新增 1 条 rgss-adapter） |
| 0.47.0 | **已交付**：Kirikiri `scan` 的 `undecodable` 归档级错误不再重复归档名（`data.xp3: data.xp3: …` → `data.xp3: …`），文件级错误格式不变 | 755 pass / 0 fail（强化 1 条 krkr-adapter 断言，无新增用例） |
| 0.48.0 | **已交付**：`launch` 识别 `data/` 里的 nw.js 宿主（`package.json` + nw.js 运行时文件）——项目根仍是 `data/www/`，启动器与工作目录取 `data/` 里的 `.exe`；无清单的浏览器构建不变 | 756 pass / 0 fail（新增 1 条 launch） |
| 0.49.0 | **已交付**：`verify --kind width` 没给 `--max-length` 时报 `E_USAGE`（与 0.19 的未知 kind 同口径），不再静默返回空报告 | 757 pass / 0 fail（新增 1 条 cli） |
| 0.50.0 | **已交付**：`install --embed` 在非 RPG Maker 引擎上报 `E_USAGE`（Ren'Py 此前静默忽略、Kirikiri 被字典检查盖住、RGSS 直接给交付层提示）；`--embed` 只在插件层读字典 | 759 pass / 0 fail（新增 2 条 cli） |
| 0.51.0 | **已交付**：空字符串的选项值算缺值——`verify --write-report ""`、`speaker --write-names ""`、`terms --write ""` 从「被当成当前目录去写、报 `E_IO`」改为 `E_USAGE`，与既有的 `--flag=` 形式一致，所有取值选项统一 | 760 pass / 0 fail（新增 1 条 cli） |
| 0.52.0 | **已交付**：`extract --prune` 删掉游戏更新后字典里已不含的键（默认仍只增不删，`stale` 计数报告、`--prune` 才删）；`doctor` 的 sync advice 指向 `--prune` | 764 pass / 0 fail（dict +2、cli +1、renpy-adapter +1） |
| 0.53.0 | **已交付**：`import` 对 `engine` / `locator` / `contexts` 的类型错误显式报 `E_DICTIONARY`（此前静默丢弃或悄悄包裹），JSONL 与 rich JSON 两条导入路径一致，坏表不落盘 | 766 pass / 0 fail（export +2） |
| 0.54.0 | **已交付**：Kirikiri KS 抽取跳过 `[iscript]` 代码块、行首 `@` 的单行标签按标签行处理（真实样本唯一串 5,686→5,231，echo 字典的 verify 从 115+115 问题到 0） | 769 pass / 0 fail（krkr-ks +2、krkr-extract +1） |
| 0.55.0 | **已交付**：Kirikiri KS 抽取恢复前置标签行的可见文本（宏引用对白 `[「]text」`），行内标签扫描感知引号属性（真实样本唯一串 5,231→9,941） | 771 pass / 0 fail（krkr-ks +1、krkr-extract +1） |
| 0.56.0 | **已交付**：渲染层契约测试补齐拖放（`pathForFile`）、目录选择、取消转发与进度/警告接线（stub DOM，无窗口）；无产品代码改动 | 778 pass / 0 fail（gui-renderer +7） |
| 0.57.0 | **已交付**：GUI 主进程两条接缝缺陷修复——取消信号从未传进 runner（`gui:cancel`/窗口关闭空转）、「记住密钥」撞 `const flags` 崩溃；新增 `test/gui-main.test.js` 主进程 stub-Electron 契约测试（16 条） | 794 pass / 0 fail（gui-main +16） |
| 0.58.0 | **已交付**：preload 桥契约测试（`test/gui-preload.test.js` 11 条：暴露面、命令表与 handlers 白名单及 index.html 按钮三方一致、逐方法 IPC 通道与请求形状、可取消订阅）；无产品代码改动 | 805 pass / 0 fail（gui-preload +11） |
| 0.59.0 | **已交付**：`import` 同源重复行显式语义——同译文只应用第一次、冗余计入新的可选载荷键 `duplicates`；冲突译文整体拒绝（`E_DICTIONARY`，TSV/CSV 带 `table row N`、JSONL 带 `table line N` 行号），字典字节不变 | 808 pass / 0 fail（export +3） |
| 0.60.0 | **已交付**：三个报告写路径（`verify --write-report` / `speaker --write-names` / `terms --write`）拒绝 `-` 与目录目标——此前 `-` 会静默创建名为 `-` 的文件、目录目标把底层 `EPERM` 原样带出；现在分别是 `E_USAGE ... must be a file path, not -` 与 `E_IO ... (is a directory)` | 810 pass / 0 fail（cli +2） |
| 0.61.0 | **已交付**：`translate --limit` 拒绝 0 / 负数 / 非整数（`E_USAGE`）——此前 `0` 退出 0 一条不翻、负数静默从尾部丢条目 | 811 pass / 0 fail（cli +1） |
| 0.62.0 | **已交付**：`translate` 的请求形状旗标（`--batch-size` / `--char-budget` / `--concurrency` / `--timeout` / `--max-tokens`）拒绝 <1 的整数（`E_USAGE`）——此前负批量把每请求 1 条且无提示 | 812 pass / 0 fail（cli +1） |
| 0.63.0 | **已交付**：`translate --glossary` 与 `import --from` 的目录目标改报 `E_IO`（此前分别是 `E_USAGE` + 裸 errno 与裸 `EISDIR`）；`translate --context` 零匹配时打 `warning: no pending entries match --context ...`（退出码仍 0） | 815 pass / 0 fail（cli +3） |
| 0.64.0 | **已交付**：路径不存在 / 不是目录在引擎探测之前就报 `E_NOT_PROJECT`（`no such directory: <abs>` / `not a directory: <abs>`），不再被「向上找项目」带到父目录 | 817 pass / 0 fail（cli +2） |
| 0.65.0 | **已交付**：GUI 单实例锁拿不到时不再静默退出（stderr 一行 + 错误框，点名 profile 目录与 `--user-data-dir` 出路）；`npm start`；`docs/gui.md` 新增 §10 启动与排障 | gui-main 16 条（817 pass） |
| 0.65.1 | 文档更正：Electron profile 是 `%APPDATA%\Electron`，`%APPDATA%\yakusha` 是 Yakusha 自己的配置目录 | 无代码改动 |
| 0.66.0 | **已交付**：锁失败提示改报真正生效的 profile 目录（`--user-data-dir` 优先）；§10 补「什么都没打印」= Chromium 沙箱崩溃（`0x80000003`） | 818 pass / 0 fail（gui-main +1） |
| 0.67.0 | **已交付**：`gui/profile.js` 在拿锁之前探测 profile 目录，默认目录写不进去就回退到应用目录旁的 `.yakusha-gui-profile`（或 `YAKUSHA_GUI_PROFILE`），受限环境里也能开窗 | 835 pass / 0 fail（gui-profile +6、gui-main +1） |
| 0.68.0 | **已交付**：RGSS 原生交付层两处真 bug——注入器先 `SetDllDirectoryW` 再 `LoadLibraryW`（DLL 依赖按应用程序目录解析）、失败必 `TerminateProcess`；`bootstrap.rb` 把注入路径按 UTF-8 重新打标签、只用 Ruby 1.8 / 1.9 语法、`Vocab` 常量也翻译 | 840 pass / 0 fail（rgss-native-source +5） |
| 0.69.0 | **已交付**：脚本绘制时才拼出来的界面文本——`bootstrap.rb` 给 `Bitmap#draw_text` 挂别名钩子（精确匹配 + 「前缀 + 数字」重建），`translate --glossary-only` 把词表里字典没有的键播种成新条目（载荷 `seeded`），补上抽取器故意不读 `Scripts.rvdata2` 留下的空白 | 843 pass / 0 fail（translate +2、rgss-native-source +1） |
| 0.70.0 | **已交付**：`YAKUSHA_DRAW_TRACE=1` 把实际经过 `Bitmap#draw_text` 的前 50 个字符串写进日志，用来区分「钩子没生效」与「游戏自绘位图字体」；第二款真机样本（`RGSS301.dll` + 2.0 GB 归档）全链路跑通 | 844 pass / 0 fail（rgss-native-source +1） |
| 0.71.0 | **已交付**：`install` 按引擎自动选择唯一交付方式（RGSS 普通 `install` 直接装原生注入器），`--native` 保留为兼容别名；GUI 不再对 RGSS 特判；doctor 与各引擎的「重装」提示统一为 `yakusha install <game>` | 844 pass / 0 fail（行为变、用例数不变） |
| 0.72.0 | **已交付**：GUI 重做为侧栏 + 三阶段工作台；命令反馈改为右下角 toast 摘要（busy / success / warning / error），完整请求、警告与结果写入 `%APPDATA%\yakusha\logs\gui.log`（JSONL，密钥类旗标脱敏），界面提供 `Open log file…`；元素 id、`data-cmd` 按钮与命令行契约不变 | 839 pass / 0 fail（gui-main 20、gui-renderer 17；共 48 条 GUI 用例） |
| 0.73.0 | **已交付**：引擎适配器拆成纯契约（`src/engines/contract.js`）+ RPG Maker 实现（`src/engines/rm/`）；`doctor` 移入 `src/services/doctor.js` 并由 adapter 供诊断事实；profile 拆成引擎语法 × 语言对（`src/languages/ja.js` / `en.js`）；GUI 所有命令移入 worker 线程；native 预编译包增加 `prepack` 校验与 CI 打包断言 | 856 pass / 0 fail（native-package +13、gui-worker +4） |
| 0.74.0 | **已交付**：Kirikiri patch 覆盖归档交付层——`capabilities.runtime` 增加 `"patch"`，`install` 写 `data/patch.xp3` 与 `yakusha/krkr-patch.json`，`uninstall` 只删这两个文件，`extract` 跳过自身归档，doctor 改用 `patchStatus()`；`install --embed` 在 patch 档报 `E_USAGE`，缺字典报 `E_NO_DICTIONARY`；五引擎至此都有交付层 | 865 pass / 0 fail（krkr-patch 新增 3 条，adapter/CLI 改写旧 pending 用例） |
| 0.75.0 | **已交付**：源语言也走同一条接缝——`src/languages/index.js` 注册 `ja` / `en` 并把繁体表抽到 `traditional.js`，`src/engines/language-pair.js` 的 `sourceProfile(profile, sourceLang)` 在 pipeline 入口只解析一次（`ja` 直接返回原 profile 对象，日文路径逐字节不变）；四个 profile 声明 `slots` 与 `prompt.task(targetLang, sourceName)`；CLI `--source-lang ja|en`（默认 `ja`，只挂 translate / verify / speaker / doctor，非法值 `E_USAGE` 退出 2）；`verify` 新增 kind `"source"` 只 warn；GUI Settings 源语言选择器；信封、退出码、命令表、错误码与载荷键全不变 | 905 pass / 0 fail（languages 11、cli-source-lang 6、en-engines 21、gui-renderer +2） |
| 0.76.0 | **已交付**：真实游戏语料批量回归——新增 `tools/corpus.mjs`（外部 JSON 清单驱动，默认只读 `scan`；`--deep` 建薄硬链接镜像，extract / translate / verify / install 不写真实游戏目录）与 `docs/games.md` 五引擎 × 七能力兼容性矩阵；MZ/MV 项目根发现跟随 junction / symbolic link，`scan` 全部数据文件被拒时记 findings / exit 1，加密 XP3 索引诊断带出 scheme（如 `Hxv4`） | 22 款语料：18 ok / 4 findings（详见 docs/games.md） |
| 0.77.0 | **已交付**：交付层 L4 证据——`docs/evidence.md` 用四级口径（L1 识别 / L2 读取 / L3 静态交付 / L4 运行时）记录五引擎 × 七能力与端到端证据，`docs/engines.json` 成为能力值与文档矩阵的单一事实源并由 `test/engines-json.test.js` 逐格互校；Kirikiri 在一款真实商业游戏上完成 install → 启动见译文 → uninstall 的运行时验收 | 932 pass / 0 fail（engines-json +5） |
| 0.78.0 | **已交付**：GUI 交付分档展示与真机验收——`gui/renderer/delivery.js` 用五档文案（L4-plugin / L4-resource / L4-inject / L4-patch / L3-only）说明 install/uninstall 的实际影响，`#delivery` 卡由 `capabilities.runtime` 驱动；`tools/gui-acceptance.mjs` 在 Electron 真窗经 CDP 点击跑通 MZ / MV / Ren'Py / RGSS / Kirikiri 五引擎的 scan → extract → translate → verify → install → uninstall → doctor，并逐字节校验 plugin 档 `js/plugins.js` 与 patch 档原 `data.xp3` | 934 pass / 0 fail（gui-renderer +2；gui-acceptance 为真机工具，不进 npm test） |
| 0.79.0 | **已交付**：便携 exe 发布工程——`tools/portable-lib.mjs` / `tools/portable.mjs` 从本地 Electron 37 与 `native/prebuilt` 组装 `dist/yakusha-<version>-win-x64`（`Yakusha.exe` + `resources/app` + `build-info.json` + `SHA256SUMS`），非空目录无 `--force` 即拒绝且只替换本工具生成的目录；`--verify` 逐文件重算哈希并拒绝缺失/多余/篡改；`tools/gui-acceptance.mjs --exe` 用便携包跑通五引擎真窗链路；`docs/release.md` 记录构建、校验、签名（不签）与托管边界 | 941 pass / 0 fail（portable +7）；0.79 构建 163 文件 / 307,921,513 字节，五链真机通过 |
| 0.80.0 | **已交付**：桌面收尾——GUI 最近项目（localStorage 最多 5 个，按路径去重）、窗口/任务栏 `app-icon.ico`、窗口大小/位置/最大化状态持久化（profile 的 `window-state.json`），便携包构建与 `--verify` 双重校验 `Yakusha.exe` 的 PE Subsystem=2（拒绝控制台子系统） | 949 pass / 0 fail（gui-renderer 23、gui-main 21、window-state +4、portable +1；MZ/MV/Ren'Py/RGSS/Kirikiri 五链真窗通过） |
| 0.81.0 | **已交付**：1.0 发布前置——README 与 GUI 显式披露未签名构建与 SmartScreen 处理，`docs/manual-acceptance.md` 把剩余人工验收整理成可执行清单（Ren'Py 真实游戏 L4、RGSS XP/VX 真机基线、签名与托管、1.0 引擎名单）；RGSS XP/VX 补合成提取测试，`docs/games.md` / `docs/evidence.md` 旧口径修正 | 951 pass / 0 fail（rgss-extract +1、gui-renderer +1） |
| 0.82.0 | **已交付**：RGSS XP / VX 真机基线——`Game.ini` 按字节判编码（Shift_JIS / GBK），RGSS1 消息窗口切换 `Microsoft YaHei UI` 并给 `Bitmap#text_size` 加兜底；XP（5,316 串）与 VX（733 串）各一款走完 translate（mock）→ verify → install → launch，XP 与 VX 均有产品化截图（VX 于 2026-11-15 重截）；`docs/evidence.md` / `docs/games.md` / `docs/engines.json` / adapter `tested` 同步 | 953 pass / 0 fail（rgss-project 4 断言、rgss-native-source +1） |
| 0.83.0 | **已交付**：Ren'Py RPA 归档读取 + 商业游戏 L4——`src/engines/renpy/rpa.js` 读 RPA-3.x / 4.x 索引与条目（3.x 的 offset / length 与 header key 异或、多段与 inline prefix、只读不解包），`detect` / `scan` / `extract` 直接读 `.rpa` 内的 `.rpyc`；一款商业 RPA-3.0 游戏（245 个 `.rpyc`）完成 scan 43,860 串 → translate（mock）→ verify → install → launch 见 `译:` → uninstall，原 `.rpa` 字节不变 | 958 pass / 0 fail（renpy-rpa +5） |
| 0.84.0 | **已交付**：Ren'Py screen 文本与生成译文清理——`src/engines/renpy/rpyc.js` 遍历 `.rpyc` AST 的 screen 节点（`text` / `textbutton` / `label`）并读取插件自定义 displayable 的显式 `_()`；`src/engines/renpy/pickle.js` 保留 `NEWOBJ` 构造参数与 `PyExpr.value`；`uninstall` 同时删除 Ren'Py 自动编译的 `yakusha_translation.rpyc`，`extract` 跳过生成译文；1.0 拍板五引擎 + GitHub Releases + 不签名 | 963 pass / 0 fail（Ren'Py 三个测试文件 73 pass） |
| 1.0.0 | **已交付**：五个引擎（MZ / MV / Ren'Py / RGSS / Kirikiri）+ 能力矩阵 + 便携 exe + GitHub Releases（不签名）——首个 annotated tag，发布包为 `yakusha-1.0.0-win-x64.zip` 与 `SHA256SUMS`（167 个 payload 文件 / 307,967,151 字节） | 963 pass / 0 fail；便携包五链真机通过 |
| 1.0.1 | **已交付**：双击启动修复——`Yakusha.exe` 改为原生启动器，先以默认 Chromium 沙箱启动 `yakusha-runtime.exe`，仅在子进程以 `0x80000003` / `0xC0000005` 崩溃时回退 `--no-sandbox`；便携包、`build-info.json` 与 `--verify` 同步记录并校验 `executable` / `runtime` / `launcher` | 964 pass / 0 fail（portable +1；真机双击复验） |
| 1.1.0 | **已交付**：GUI 项目路径区分与 exe 拖入——项目卡分两行显示 `Selected file/folder:`（用户拖入或选择的原始路径）与 `Project root:`（scan 解析出的资源根）；新增 `gui:resolve-input` IPC（只读 stat，文件取父目录、目录原样、缺失如实报告），拖入游戏 exe 自动 scan 其所在目录；最近项目同时保存 `input` 与 `scan` | 967 pass / 0 fail（gui-renderer +1、gui-main +1、gui-preload +1；便携包 MZ 链复跑通过，`window.yakusha.resolveInput` 对真实 exe 返回父目录） |
| 1.2.0 | **已交付**：GUI Calm Workbench 与 Settings 服务配置——224px 深色导航 + 项目卡 + Prepare / Translate / Deliver 三阶段带（Done / Now / Later）+ Current task + Project health；Settings 的 provider / model / base URL 表单经 `config list/set/unset` 读写，保存后回填并隐藏 service banner，清除后恢复未配置提示；`tools/gui-acceptance.mjs` 增加阶段带与 Settings 表单真窗检查 | 972 pass / 0 fail（gui-renderer +5；gui-acceptance 为真机工具，不进 npm test） |
| 1.3.0 | **已交付**：GUI 四页工作台与 Service 配置补全——Overview / Workflow / Dictionary / Settings 四页 + Workspace / Recent games 两层左栏（可收 76px）；Settings 四标签页，Service 表单接 `config list/get/set/unset`，API 格式 `chat-completions` / `responses` 与 `gui:list-models` 模型查询；底部 Log 抽屉；RGSS 项目卡 `Launch original` / `Launch translated` 双启动；`config` 增加 `apiFormat`，`translate` 增加 `--api-format` | 996 pass / 0 fail（gui-renderer 39、provider-api 8；gui-main / gui-preload 新增 config 与 log 用例；gui-acceptance 为真机工具，不进 npm test） |
| 1.3.1 | **已交付**：GUI 拖放修复——drop overlay 改为视觉层（`pointer-events: none`），dragenter / dragleave 深度计数避免闪烁，`webUtils.getPathForFile` 失败时回退 `text/uri-list` 路径，无路径时给出明确提示；overlay 文案补上 game exe | 998 pass / 0 fail（gui-renderer 41 条，新增嵌套 dragenter 与 URI fallback 两条；CDP 合成拖拽修复前无 drop、修复后 drop 并 scan；便携包上原生 OLE 拖拽目录与 exe 均导入） |
| 1.4.0 | **已交付**：GUI 中英双语——设置页头的语言选择器即时切换全部静态与动态文案，选择写入 `localStorage["yakusha.lang"]` 并随下次启动恢复；`gui/renderer/i18n.js` 的 en / zh 词典键集合一致，缺失键回退英文再回退键名；`<html lang>` 同步更新 | 1004 pass / 0 fail（gui-renderer 42 条、gui-i18n 5 条；`docs/gui.md` §9 新增 1.4.0 验收条目） |
| 1.4.1 | **已交付**：首轮 GUI 评审 Blockers 修复——折叠 rail 可访问名称与焦点、Settings tab 语义与方向键、日志全高 dialog（焦点陷阱 / Escape / 背景关闭 / 还原焦点）、阶段带按 scan+extract / verify / install 真实推进、Overview 单一主 CTA 与项目路径去重、Settings 960px + 保存栏吸底 | 1004 pass / 0 fail（gui-renderer 47 条；真机 MZ 链 `tools/gui-acceptance.mjs` 通过） |
| 1.5.0 | **已交付**：GUI COMPASS 布局——顶部 Workspace / Dictionary / Settings 三页导航、随页 248px 左栏、Workspace 单步任务卡 + Route ahead + Project Compass、Dictionary 统计/搜索/筛选/表格/详情、Settings 左表单右 Service status 与 Test connection；页面切换重置工作区滚动 | 1004 pass / 0 fail（gui-renderer 42 条、gui-i18n 5 条；真机 MZ 全链与逐页截图通过） |
| 1.6.0 | **已交付**：翻译质量工作台——Dictionary 全部条目编辑 / 四筛选 / 行多选与批量清空 / Flagged、Verify 问题面板与跳转、Settings Glossary 项目词表（读写 / 导入导出 / terms 挖掘 / glossary-only 应用）、Test connection 生成探测、原生 pickOpenFile / pickSaveFile | 1022 pass / 0 fail（gui-renderer 46 条、gui-main 29 条、gui-preload 14 条、gui-glossary 6 条；真机 MZ 链 + quality 检查通过） |

## 10. 风险

- **多引擎成本是乘法**：每个新引擎都是一次独立逆向，不是一个配置项。
  Ren'Py 是五个里最容易的——文本在 `.rpy`/`.rpyc`，引擎自带 `translate` 机制，
  所以 0.11 一个版本就拿下了；但它的代价是**只能整串替换**，做不到改半句。
  RGSS 排第二：解析器与归档算法都有公开格式可循（0.12 纯 JS 拿下 L1–L3），
  "送进去"在 0.18 选了原生注入器（写回二进制文档保留为备选），是唯一需要原生组件的引擎，
  验收覆盖 XP / VX / VX Ace 各一款商业游戏，运行时画面均有产品化截图。
  Kirikiri 的提取同样走公开格式（XP3 归档 + KAG 脚本，0.13 纯 JS 拿下 L1–L3，
  覆盖来自合成夹具，0.16 起补过真实归档读取复核）；0.74 的交付层不重写 `data.xp3`，而是写一个
  引擎会按加载顺序覆盖上去的 `patch.xp3`，并在一个真实商业归档副本上验过写入/回读与可逆性，
  krkr2 / krkrz 的加密变体仍刻意不碰。
  Unity 要面对 Mono/IL2CPP 两条路线；Wolf 有成熟 hook 可参考。
- **Electron 体积与杀软**：便携包解包后约 308 MB，首次运行可能被 Defender 拦一下；
  这是壳的成本，不影响 CLI 用户。
- **版本碎片**：MZ 已锁定 1.3.2–1.9.0；RGSS 分 XP / VX / VX Ace 三代，数据扩展名、归档格式、
  `Game.ini` 里的运行时库名都不一样，0.82 起三版各有一款全量实测，XP / VX 另有合成夹具覆盖，
  但每版需要几款样本仍未定。未来每加一个引擎都要维护版本区间与 fixture。
- **注入的失败风险**：注入类引擎必须能在崩溃后自恢复、能 detach 干净，否则玩家会丢存档进度——
  上线前的验收标准是"失败时游戏不坏、用户看得懂、能卸载干净"。RGSS 0.82 在三版各一款
  商业游戏上验过；杀软误报与可执行保护器加壳的样本仍是暴露面。

## 11. 与现有文档的关系

- JSON 信封、错误码、退出码（0.10 冻结；后续版本只加字段与命令，信封不变） → [json-contract.md](json-contract.md)
- 引擎 adapter / 能力矩阵 / 安装与启动契约 → [engines.md](engines.md)
- 用户级配置与密钥优先级 → [config.md](config.md)
- 导出格式（JSON 快照；0.13 起另有 TSV / CSV 表格与 import 回灌） → [export-format.md](export-format.md)
- 平台支持矩阵与决策记录 → [platforms.md](platforms.md)
- 为什么选运行时钩子、文本面覆盖、转义码判据 → [design.md](design.md)
- 命令选项与 verify/terms/speaker 判据 → [commands.md](commands.md)
- 实测游戏（RPG Maker 15 款、Ren'Py SDK 自带项目与一款商业 RPA-3.0 游戏、三款 RGSS 商业游戏——XP / VX / VX Ace 各一款）与支持边界 → [games.md](games.md)
- 已知限制全表 → [limitations.md](limitations.md)
