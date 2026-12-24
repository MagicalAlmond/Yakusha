# JSON 输出契约

> **状态：0.10 冻结并实现，0.11 起只增不改地扩展。** 信封、退出码、错误码清单一个都没动；
> 0.11 起新增按引擎（RPG Maker MZ/MV、Ren'Py、RGSS、Kirikiri）的语义澄清，见 §7.1，
> 0.13 新增 `import` 命令（载荷见 §7）；0.15 给 `import` 加了 `jsonl` 输入与 `--create`；
> 0.16 给 `scan` 载荷追加了 `capabilities` 能力位对象（新增字段，脚本按 §1 忽略不认识的键）；
> 0.17 给字典条目加了可选的 `engine` / `locator`；0.18 给 RGSS 加了原生注入器交付
> （`install --native` / `uninstall` 的 `native` 子对象与 `runtime: "inject"`）；0.19 把
> `verify --kind` 的未知值从静默过滤改为 `E_USAGE`（输入校验，信封与载荷不变）；0.20 只修
> GUI 渲染层的扫描状态；0.21 让 `doctor`/`launch` 识别损坏的原生组件；0.22 让 `doctor` 报出安装后又被改过的原生字典；0.23 把同一检查推广到 Ren'Py 译文文件与 MZ/MV `--embed` 插件（都只是检查结论变化，载荷键与错误码不变）；0.24 只优化 translate 内部的术语表匹配，载荷键与错误码不变；0.25 修复字典被清空后 Ren'Py 译文文件未判过期（诊断结果变化，载荷键与错误码不变）；0.26 只加固字典键的读写（`__proto__` 等原型名按普通条目处理）；0.27 只加固 XP3 读取器对损坏归档的尺寸检查，载荷键与错误码不变；0.28 给 `doctor` 的 `checks` 增加可选的 `version` 项（版本矩阵异常时才出现），`checks` 的形状与所有载荷键不变；0.29 只优化 `data/` 的 XOR 探测，所有载荷键与错误码不变；0.30 只把字典与 GUI 凭据写盘改为同目录临时文件加 rename，所有载荷键与错误码不变；0.31 只给 RGSS 原生安装/卸载加路径包含检查与原子复制，所有载荷键与错误码不变；0.32 只把安装状态文件与 report/names/glossary 输出改为原子写，所有载荷键与错误码不变；0.33 给 `verify --write-report` 增加可选 `--report-format sarif` 与配套的 `reportFormat` 载荷键；0.34 给 `export` 增加 `jsonl` 输出格式（只是 `format` 的取值增加，载荷键与错误码不变）；0.35 给 `verify` 增加 `--fail-on error|warning`（只改 findings 的判定阈值，载荷键与错误码不变）；0.36 给 `verify` 增加 `--require-complete`（还有 pending 条目就 findings/1，载荷键与错误码不变）；0.37 只改 markdown 报告的表格转义（载荷与错误码不变）；0.38 给 `verify` 的 `problems[]` 追加可选的 `locator` 数组（仅当字典条目带 0.17 的 provenance 时出现，新增字段，旧消费者忽略）；0.39 只改 `import --dry-run --create` 的 CLI 行为（不再写字典文件），0.40 只给 `verify --write-report`、`speaker --write-names`、`terms --write` 加字典目标守卫（非法路径报 `E_EXISTS`/2），所有载荷键与错误码不变；0.41 只让 `terms` 把 RGSS 的 `.rvdata2` / `.rvdata` / `.rxdata` 名表条目计入 `nameEntries`（判定细节变化，载荷键与错误码不变）；0.42 只修 `install --dry-run` 的写盘行为（插件层与 Ren'Py 层不写盘，RGSS 的 `--native --dry-run` 不变），所有载荷键与错误码不变；0.43 只给 `uninstall` 增加 `--dry-run`（只改 CLI 行为，不删不写，所有载荷键与错误码不变）；0.44 只修 `launch` 对 MV `www/` 布局的启动目录（载荷键与错误码不变）；0.45 只修 `scan` 文本模式下列对齐（超过 24 字符的文件名后补一个空格），0.46 只修 RGSS `install --native --dry-run` 的 `state` 预测（首次安装报 `added`，重装报 `unchanged`），0.47 只修 Kirikiri `scan` 的 `undecodable` 归档级错误重复归档名（元素仍是字符串，载荷键与错误码不变），0.49 只让 `verify --kind width` 在没给 `--max-length` 时报 `E_USAGE`（输入校验，信封与载荷不变）；0.50 只让 `install --embed` 在非 RPG Maker 引擎上报 `E_USAGE`（输入校验，信封与载荷不变）；0.51 只把空字符串的选项值当缺值（`E_USAGE`，信封与载荷不变）；0.52 给 `extract` 增加 `--prune` 与载荷键 `stale` / `pruned`（不带 `--prune` 且 `stale` 为 0 时输出与 0.51 逐字节相同，见 §7）；0.53 只改 `import` 的输入校验：`engine` / `locator` / `contexts` 的类型错误从静默丢弃改为 `E_DICTIONARY` / 2（信封与载荷键不变）；0.54 只改 Kirikiri KS 抽取的过滤（`@` 单行标签按标签行处理、`[iscript]` 代码块跳过），所有载荷键与错误码不变；0.55 只改 Kirikiri KS 抽取的过滤（行首 `[` 的标签行里剥掉标签后的可见文本也进字典，行内标签扫描感知引号属性），所有载荷键与错误码不变；0.60 只把三个报告写路径（`verify --write-report` / `speaker --write-names` / `terms --write`）的 `-` 与目录目标改为显式报错（复用 `E_USAGE` / `E_IO`，载荷键不变）；0.61 只让 `translate --limit` 拒绝 0、负数与非整数（`E_USAGE`，载荷键不变）；0.62 把同一口径推广到 `--batch-size` / `--char-budget` / `--concurrency` / `--timeout` / `--max-tokens`（都是至少 1 的整数，`E_USAGE`）。
> 0.63 只改命令层的读取错误与提示：`translate --glossary` 与 `import --from` 指向目录时改报 `E_IO`，`translate --context` 零匹配时在 stderr 打警告（错误码清单、载荷键与退出码规则都不变）。0.71 只改 CLI 行为：RGSS 的普通 `install` 自动选择原生注入器，`--native` 变为兼容别名（载荷键、错误码与退出码规则都不变）。0.74 给 Kirikiri 补上 `patch.xp3` 交付层：`scan.capabilities.runtime` 多一个取值 `"patch"`，`install` / `uninstall` 各多一个可选的 `patch` 子对象（新增字段，旧消费者忽略）。
> 0.76 让 `scan` 也能报 findings：一个可读字符串都没抽到、且确实有归档或脚本被拒绝解码时，
> outcome 是 `findings`、退出 1；文本模式把每个 `undecodable` 元素打成一行 `UNDECODED :`，
> 再用一行 `WARNING   : nothing readable - N data files rejected` 收尾（Ren'Py 下是
> `N scripts rejected`）。载荷键一个没动，`uniqueStrings === 0` 且没有拒绝时仍是 `ok`。
> 这些都是只增不改：不新增保留键约束、不改字段类型、已有载荷键一个没动。
> 本文冻结的形状自 0.10 起不再变化，实际输出以 [commands.md](commands.md) 为准。

## 1. 目标与适用范围

`--json` 是给脚本、CI 和未来的 Electron GUI 用的：机器只读 stdout，不应需要分辨
“这个命令的 ok 在哪一层”。0.10 起，**所有命令**（包括新增的 `config` / `export` /
`launch`）都遵守同一套信封、同一套退出码、同一套错误码。

契约只约束**机器可读的形状**，不约束文案措辞；脚本不得依赖 `message` 的原文。

## 2. 信封

成功：

```json
{
  "schema": 1,
  "command": "scan",
  "ok": true,
  "outcome": "ok",
  "error": null,
  "root": "/games/MyGame",
  "engine": "mz",
  "engineVersion": "1.7.0",
  "uniqueStrings": 38044
}
```

检查命令发现了问题（仍然完成，退出码 1）：

```json
{
  "schema": 1,
  "command": "verify",
  "ok": false,
  "outcome": "findings",
  "error": null,
  "file": "/games/MyGame/yakusha/dictionary.json",
  "errors": 1,
  "warnings": 2,
  "problems": [
    {
      "kind": "echo",
      "severity": "error",
      "key": "勇者",
      "target": "勇者",
      "detail": "target is identical to a Japanese source"
    }
  ]
}
```

命令没有完成（退出码 2）：

```json
{
  "schema": 1,
  "command": "verify",
  "ok": false,
  "outcome": "error",
  "error": {
    "code": "E_NO_DICTIONARY",
    "message": "no dictionary yet: /games/MyGame/yakusha/dictionary.json"
  }
}
```

### 2.1 保留键

顶层只有五个键归信封所有，载荷**平铺**在它们旁边（不套 `data`）：

| 键 | 类型 | 说明 |
| --- | --- | --- |
| `schema` | 整数 | 信封版本，0.10 起为 `1`，0.11 未变；只有保留键或退出码语义破坏时才加 |
| `command` | 字符串或 `null` | 实际执行的命令名；未知命令回显原始 token；`config` 的子命令放载荷的 `action`；无命令为 `null` |
| `ok` | 布尔 | **严格等于** `outcome === "ok"` |
| `outcome` | 字符串 | `"ok"` / `"findings"` / `"error"` |
| `error` | 对象或 `null` | 仅 `outcome === "error"` 时非空 |

载荷字段不得使用这五个名字（例如 `scan` 载荷里原来的 `ok` 删除）。新增载荷字段属于
兼容变更；删除、改名或改变类型属于破坏变更。

### 2.2 为什么平铺

现有调用方读的是 `result.entries`、`summary.uniqueStrings`、`problems`。平铺让 0.9.0 的
读取代码在 0.10 只需删掉对载荷 `ok` 的判断，不要为了“信封好看”让所有脚本改一层。
这也和常见 REST 统一响应体（公共字段与业务字段同层）一致。

### 2.3 `ok` 与 `outcome` 的分工

- `ok` 只回答“命令是否成功”，便于 `if (!result.ok)` 这种旧写法继续工作。
- `outcome` 区分“成功”“检查发现问题”“命令失败”三态；只看 `ok` 的脚本会把
  `findings` 和 `error` 混在一起，新脚本应看 `outcome`。
- `findings` 时 `error` 为 `null`：检查确实跑完了，问题在数据里，不在命令执行上。
- `scan` 从 0.76 起也可能给出 `findings`：一个可读字符串都没抽到、却有归档或脚本被拒绝
  解码时，它表达的不是“扫描失败”，而是“这份数据读不出来”，所以 `error` 仍是 `null`。

## 3. 三种结局与退出码

| outcome | 含义 | 退出码 | 哪些命令会出现 |
| --- | --- | --- | --- |
| `ok` | 命令完成，没有需要阻断的问题 | 0 | 全部 |
| `findings` | 命令完成，但被检查的对象有缺陷 | 1 | 只有 `verify`（有达到 `--fail-on` 阈值的问题，默认 error 级）、`doctor`（verdict 为 `broken`）与 `scan`（0.76 起：`uniqueStrings === 0` 且 `undecodable` 非空） |
| `error` | 命令没完成：用法、环境、输入或内部错误 | 2 | 全部 |

规则：

1. **只有“检查类”命令用 `findings`。** `verify` 的职责就是判断译文能不能发布；
   `doctor` 的职责就是判断安装是否健康；`scan` 从 0.76 起也算：一条字符串都没抽到、
   却有归档或脚本被拒绝解码时退出 1，脚本不必再自己去数 `undecodable` 的长度。
2. **“修复类 / 转换类”命令不用 `findings`。** `translate` 有 `rejected > 0`、
   `speaker` 跑完仍有 `errorsAfter > 0`、`status` 有 `withError > 0` 时仍是 `ok`：
   这些命令的职责是产出或修复，不是判决。用 `verify` 做发布闸门，不要逼用户
   在 `translate && verify` 之间猜哪个退出码算失败。`scan` 同理只在“有东西被拒绝”时
   报 findings：0 字符串但 `undecodable` 为空仍是 `ok`（例如只有 `.tjs` 的归档）。
3. **error 优先于 findings。** 例如 `verify --write-report` 发现 1 条 error，但报告文件
   写不进去：outcome 是 `error`（`E_IO`），退出 2，不交付半份结果。
4. 退出码在文本模式下完全相同。

0.9.0 的现状对照：`verify` 有 error 时已退出 1；`doctor` broken 已退出 1；
`translate` / `speaker` / `status` 恒退出 0；未知命令退出 1、无命令退出 2。
0.10 把未知命令改成 2，其余对齐本表。

## 4. 错误对象

```json
{
  "code": "E_USAGE",
  "message": "unknown option: --jsno",
  "details": { "option": "--jsno" }
}
```

- `code` 是稳定标识，脚本按它分支。
- `message` 是给人看的一句话：单行、最多 500 字符、不含 stack trace、不含密钥。
- `details` 可选，只放该错误码声明过的字段；不接受任意对象透传。

### 4.1 错误码

| code | 何时 | 典型命令 |
| --- | --- | --- |
| `E_USAGE` | 未知命令 / 未知选项 / 缺参数 / 值非法 / 缺 `--out` / 拒绝 `config set apiKey` | 全部 |
| `E_NOT_PROJECT` | 路径不存在（`no such directory: <abs>`）或不是目录（`not a directory: <abs>`）；目录存在时，在它及其上下 3 层内找不到 MZ/MV、Ren'Py、RGSS 或 Kirikiri 项目；检测顺序是 MZ → MV → Ren'Py → RGSS → Kirikiri（`src/engines/registry.js:18`），空目录报的是 RPG Maker 措辞 | 除 `config` 外全部 |
| `E_MULTI_ROOT` | 同层有多个项目，必须让用户指定其中一个；文案按引擎不同（`found 2 RPG Maker projects under…` / `found 2 Ren'Py projects under…` / `found 2 RGSS projects under…` / `found 2 Kirikiri projects under…`），候选路径只拼进 `message`，CLI 不输出 `details` | 除 `config` 外全部 |
| `E_NO_DICTIONARY` | 命令需要字典，但 `yakusha/dictionary.json` 不存在（`doctor` 不报此码，它把缺字典记成 `dictionary: fail` / `verdict: broken` / 退出 1）；Ren'Py 的 `install` 另有「字典存在但一条都没译」的第二种情形；Kirikiri 的 `install` 需要字典（patch 归档在安装时就要写译文） | status/translate/verify/speaker/terms/export；`install` 只在带 `--embed`（读译文编译进插件）、Ren'Py（安装时就要写译文）、RGSS（安装原生层时要写 `dictionary.txt`）或 Kirikiri（安装 patch 归档时要写 `.ks`）时报，RPG Maker 的普通 `install` 不读字典、缺字典也能装成功；RGSS 与 Kirikiri 的 `uninstall` 不读字典 |
| `E_DICTIONARY` | 字典存在但无法解析（`message` 就是解析器原文），或 `format` 不是 `yakusha/1` | status/translate/verify/speaker/terms/export。`extract` 遇到坏字典会重建、`doctor` 记成 `dictionary: fail` 并走 findings/1；RPG Maker 的 `install` 不读字典；Ren'Py 的 `install` 要读，坏字典时退出 2，但 `code` 是 `E_INTERNAL`（解析器原文直接冒到捕获不到该码的地方），脚本不要指望这时拿到 `E_DICTIONARY` |
| `E_EXISTS` | `export` 目标已存在且没有 `--force`，或目标就是项目字典 | export |
| `E_EXE` | `launch` 在项目根找不到唯一的 `.exe`，或 `--exe` 不合法 | launch |
| `E_PROVIDER` | provider 名字不认识（`unknown provider: …`）。单条请求的失败（网络错误、非 2xx、响应无法解析）不进这个码：它们被 `translate` 记进载荷的 `rejected`，命令仍是 `ok` | translate |
| `E_CONFIG` | 配置文件损坏、目录不可写、`APPDATA` 缺失、RGSS native 组件的 `manifest.json` 缺失或不可读 | config、translate（读配置时）、RGSS `install` |
| `E_IO` | 读写文件失败、路径逃出项目根、权限不足 | 全部 |
| `E_NOT_IMPLEMENTED` | 能力已声明但没实现。0.10 引入时只有 `attach`（库调用，没有 CLI 入口）；0.74 起五个引擎都有交付层，CLI 上已没有触发路径，只剩库层 `attach` | 无（仅库调用） |
| `E_UNSUPPORTED_PLATFORM` | 该操作只支持 Windows，当前不是 Windows（目前只有 `launch`） | launch |
| `E_INTERNAL` | 未预期异常（bug） | 全部 |

错误码不区分“用户输入错”与“环境错”的退出码：都属于 `error`，一律退出 2。
这样 CI 只需要判 `0 = 通过`、`1 = 内容有问题`、`>=2 = 命令没跑成`。

### 4.2 错误与脱敏

统一在 `src/cli/envelope.js` 的 `sanitizeMessage()` 里处理，所有出口必须经过它：

- 去掉 ANSI/C0 控制字符（保留可读空格），换行折成空格，截断到 500 字符。
- 去掉 stack trace：`Error.stack` 永远不进 JSON；`YAKUSHA_DEBUG=1` 时只打印到 stderr。
- 密钥脱敏：`sk-[A-Za-z0-9_-]{8,}` → `sk-***`；`Bearer <token>` → `Bearer ***`。
- URL 里的 userinfo（`https://<user>:<password>@host` 这种形状）→ `https://***@host`。
- 把当前用户 home 目录替换成 `~`，避免报告被转发时带出用户名。
- provider 的响应体既不进 `message` 也不进 stderr：只保留状态码，例如
  `provider returned HTTP 401`。响应体可能回显 `Authorization`，从 0.10 起一律不打印，0.11 未变。
- 本地绝对路径可以保留（排查需要），但只能来自命令自己解析出的路径，不能回显任意输入。

## 5. stdout / stderr 分工

- **JSON 模式：stdout 只有一个 JSON 对象加一个换行。** 进度、警告、调试信息全部走 stderr；
  stderr 的警告以 `warning: ` 开头，不要求 JSON。
- **文本模式：** 结果摘要走 stdout，错误与警告走 stderr。
- **文本模式的 `scan`（0.76 起）：** 每个 `undecodable` 元素单独一行，第一行前缀
  `UNDECODED : `，后续行缩进 12 个空格对齐到值列；一个可读字符串都没抽到时再追加一行
  `WARNING   : nothing readable - N data files rejected`（Ren'Py 下是 `N scripts rejected`），
  并以 `findings` / 1 退出。部分可读时只打 `UNDECODED`，不打 `WARNING`。
- **`--help` / `-h`：** 永远向 stdout 打印文本帮助并退出 0，**即使同时传了 `--json`**。
  帮助不是命令结果，不套信封。
- **`--version`：** 永远向 stdout 打印 `yakusha <version>` 并退出 0，**优先于任何命令和其它选项**；
  不套信封。
- **无命令：** 文本模式下向 stderr 打印用法并退出 2；`--json` 模式下输出
  `{schema:1, command:null, ok:false, outcome:"error", error:{code:"E_USAGE", message:"no command"}}`，
  退出 2。
- **未知命令：** 文本模式 stderr 打 `error: unknown command: nope` 与
  `run 'yakusha --help' for usage`，退出 2；不再把整段 USAGE 塞进错误信息。

## 6. 参数解析

0.10 换成严格解析（`src/cli/args.js`），不再“看不懂就忽略”：

1. 支持 `--flag value` 与 `--flag=value`；布尔 flag 不接受 `=value`。
2. `--` 之后全部是位置参数；以 `-` 开头的路径必须用 `--` 隔开。
3. 全局选项：`--json`、`--help` / `-h`、`--version`；其余按命令白名单校验。
4. 未知选项、缺少值（含值为空字符串）、值不以 `--` 开头却被当成下一个选项、多余的位置参数 → `E_USAGE`。
5. 可重复选项只有 `--context`（OR 语义）；标量选项重复时**最后一个生效**，布尔重复幂等。
6. 只有 `-h` 一个短选项；`-j` 之类一律未知（避免 `-j` 被当成目录）。
7. 位置参数个数按命令校验：`config` 与 `import` 不接游戏目录（`import` 的对象是 `--from` 指定的文件）；其余命令恰好一个游戏目录
   （`launch` / `export` 也一样）。

解析必须在**任何副作用之前**完成：参数错误时不能已经创建目录或写文件。

## 7. 命令与载荷

所有命令都有 `schema` / `command` / `ok` / `outcome` / `error`，下表只列载荷字段。
“稳定”指 0.10 起冻结；新增字段仍可能出现，脚本应忽略不认识的键。

`translate` 的 `rejected` 按条目计数。兼容字段 `failedBatches` 统计请求失败的条目数，其中 `networkFailed` 为网络连接失败或超时的条目数（`E_NETWORK`）。可选的 `filtered`、`truncated`、`reasoningBudget` 和 `formatRejected` 分别统计服务过滤、仍被截断、推理耗尽输出额度、格式或文本校验未通过的条目。模型回复无法解析时只记录 `E_RESPONSE_FORMAT`，明确截断记录 `E_TRUNCATED`，推理耗尽记录 `E_REASONING_BUDGET`。若有历史过滤标记，失败的手动补译不覆盖它。

`budgetHits` 是推理耗尽的请求次数，包含后来已恢复的请求。`recoveryRequests` 是恢复请求次数，`recovered` 是补回的条目数。可选的 `corrections` 包含本轮离线校正条数 `count` 和候选范围内剩余的 `remainingTerms`、`remainingTraditional`，校正无法完成时返回 `failed: true`。完整性以 `progress.pending` 和 `verify --require-complete` 为准。

| 命令 | 默认 outcome | 载荷（稳定字段） | 备注 |
| --- | --- | --- | --- |
| `scan` | ok / findings | `root, engine, engineVersion, gameTitle, dataFiles, uniqueStrings, totalStrings, stringsWithControlCodes, encodings, undecodable, perFile, capabilities` | 原 `version` 改名 `engineVersion`，避免与工具版本混淆；Ren'Py 与 RGSS 下的取值差异见 §7.1。0.16 新增 `capabilities`（该引擎的能力位对象：`extract` / `export` / `runtime`（`"plugin"` / `"translation"` / `"inject"` / `"patch"`）/ `launch` / `debuggable` / `attach` / `liveReload`），GUI 据此禁用不支持的操作，脚本按 §7 开头的约定可忽略；0.76 起 `uniqueStrings === 0` 且 `undecodable` 非空时 → findings / 1，文本模式的逐行 `UNDECODED` 与 `WARNING` 见 §5 |
| `ocr` | ok | `ocrSchema, source, archive, engine, language, psm, text, confidence, segments, review, translated, out?` | Kirikiri 单张图片的本地 OCR 候选。`review` 恒为 `required`，不会自动翻译或生成替换图；缺少 Tesseract 时返回 `E_OCR` |
| `extract` | ok | `file, added, total, translated, pending, stale, pruned` | 默认只增不删；0.52 起 `stale` 计本次抽取不再产出的键，`prune` 时才删并计入 `pruned` |
| `status` | ok | `file, total, translated, pending, withError` | `withError > 0` 仍是 ok |
| `translate` | ok | `file, provider, elapsedMs, total, translated, seeded, overwritten, rejected, failedBatches, rewrapped, cancelled, progress` | `seeded`（0.69，只增）是 `--glossary-only` 从词表播种的新条目数。`rejected > 0` 仍是 ok。其中因服务过滤而未译的条目另计入可选的 `filtered`，词典标记 `E_CONTENT_FILTER`。`cancelled` 是协作式取消标记（CLI 恒 `false`，GUI 的取消按钮走同一接口，翻译中的请求自然结束、已翻条目保留）。`--dry-run` 时载荷为 `dryRun, provider, total, translated, seeded, rejected`，不写文件 |
| `verify` | ok / findings | `file, maxColumns, report, reportFormat, total, translated, pending, errors, warnings, counts, problems` | `errors > 0` → findings / 1；只有 warning → ok / 0；0.35 起 `--fail-on warning` 时 warning 也 → findings / 1；0.36 起 `--require-complete` 时 `pending > 0` 也 → findings / 1（此时 `problems` 可以是空数组）；`report` 与 `reportFormat` 仅在 `--write-report` 时出现（格式为 `markdown` 或 `sarif`） |
| `speaker` | ok | `file, includeDrift, dryRun, supplied, saved, entries, tags, names, namesFile, namesNeeded, errorsBefore, errorsAfter, warningsBefore, warningsAfter` | 修复类命令，残留 error 仍是 ok |
| `terms` | ok | `file, names, nameEntries, skipped, holdersMin, supportMin, mined, listed, drift, missing, glossary, written, terms` | `--write` 只是建议 |
| `install` | ok | `pluginPath, registered, backupPath, createdBackup, staleBackup, state`（RGSS 另有可选的 `native`，Kirikiri 另有可选的 `patch`） | 幂等；`--embed` 额外写插件内嵌字典；Ren'Py 下仍是这 6 键，含义见 §7.1；RGSS 的 `install` 在这 6 键之外多一个 `native` 子对象（`{dir, files, dictionaryEntries, dryRun}`），0.71 起普通 `install` 自动选择原生层；Kirikiri 多一个 `patch` 子对象（`{path, archive, entries, imageEntries, files, created, changed, skipped, dryRun?}`），`pluginPath` 是 patch 归档绝对路径，`imageEntries` 是人工图片替换数量；`state` 可为 `added` / `updated` / `unchanged` |
| `uninstall` | ok | `removed, restored, backupPath, drifted, keptBackup`（RGSS 另有 `native`，Kirikiri 另有 `patch`） | 漂移时不还原；Ren'Py 下 `restored` 恒 `false`、`backupPath` 与 `keptBackup` 恒 `null`；RGSS 卸载原生组件，载荷 5 键加 `native: {dir, removed}`；Kirikiri 卸载 patch 归档与清单，载荷 5 键加 `patch: {path, archive, entries}`，没装过时 `removed:false`、`patch.archive:null` |
| `doctor` | ok / findings | `verdict, checks, failure, game{title, engine, engineVersion, root, dataFiles}, dictionary, sync, install, runtime, verify` | `broken` → findings / 1；`game.version` 改名 `game.engineVersion`；Ren'Py 与 RGSS 下 `checks` 少 `plugins.js` 与 `backup` 两项，`install` / `runtime` 子对象见 §7.1 |
| `config` | ok | `action, ...` | 子命令字段见 [config.md](config.md) |
| `export` | ok | `out, format, flat, entries, bytes` | 0.13 起 `format` 可为 `json` / `tsv` / `csv`，0.34 起还可为 `jsonl`（载荷里是实际格式名）；字段见 [export-format.md](export-format.md) |
| `import` | ok | `file, format, strategy, dryRun, read, applied, skipped, entries`（0.59 起文件含冗余重复行时追加 `duplicates`） | 0.13 新增；0.15 起 `format` 还可以是 `jsonl`、并支持 `--create`（缺字典时先建空字典）；`entries` 是本次实际写入的对象；语义见 [commands.md](commands.md) 的 import 一节 |
| `launch` | ok | `root, exe, pid` | 只 spawn，不接管 |

注意：

- `translate` 的 `provider` 是实际使用的 provider 名（`openai` / `mock`），不回显密钥。
- `doctor` 的 `checks` 每项仍是 `{id, level, message, samples?}`；`level` 为
  `ok | info | warn | fail`。顶层不再有第二个 `ok`。
- `verify` 的 `problems` 结构不变（0.38 起仅当条目带 provenance 时多个可选 `locator` 数组）；`report` 只给路径，报告内容在文件里。
- `install` / `uninstall` 的路径字段必须是命令自己解析出的绝对路径。

### 7.1 按引擎的语义（0.11 起；0.18 更新 RGSS；0.74 更新 Kirikiri）

M8 的 Ren’Py 扩展有两个可选字段。未建立词典且存在独立日文包脚本时，`scan` 返回 `japanesePack: true`。选择日文包后，`extract`、后续 `scan` 和词典根对象包含 `renpySource: "japanese"`。此时统计只覆盖选中的日文静态脚本，安装结果的 `language` 表示叠加译文所需的日文显示模式。

0.11 支持 Ren'Py、0.12 支持 RGSS、0.13 支持 Kirikiri、0.18 给 RGSS 接上原生注入器、0.74 给 Kirikiri 接上 patch 交付层之后，同一批键名在四个引擎上含义略有不同。**没有新增或改名任何键**，
消费者按下面的表理解取值即可；需要区分引擎时读 `scan` 的 `engine`（`"mz"` / `"mv"` / `"renpy"` / `"rgss"` / `"krkr"`）
或 `doctor` 的 `game.engine`。RGSS 从 0.18 起有交付层，Kirikiri 从 0.74 起有 patch 交付层，见 §7.7、§7.8 与下表。

| 字段 | RPG Maker（MZ/MV） | Ren'Py | RGSS（XP/VX/VX Ace） | Kirikiri（KAG） |
| --- | --- | --- | --- | --- |
| `scan.dataFiles` | `data/` 下的 `.json` 数据文件数 | `game/` 下的脚本数（`.rpy` 或 `.rpyc`；同 stem 的 `.rpy` 优先） | 读过的 Marshal 文档数（`result.documents`）；打包版一块 `.rgss3a` 里读出多个文档，所以不等于磁盘文件数 | 打开的 `.xp3` 归档数（`result.documents`），不是磁盘文件数 |
| `scan.engineVersion` | MZ/MV 的引擎版本 | `game/options.rpy` 里 `define config.version` 的值，没有就是 `null` | 字符串 `"1"` / `"2"` / `"3"` 或 `null`，判定顺序见 [commands.md](commands.md) 的 scan 一节（`src/engines/rgss/project.js:309` 的 `detectVersion`） | 恒 `null`（不解析加密或可选的配置文件） |
| `scan.encodings` | `{"json": N}` | `{"rpy": N, "rpyc": N}`，脚本格式计数 | 磁盘版按扩展名 `{"rvdata2": N}`（`.rxdata` / `.rvdata` 各自计数）；打包版 `{"marshal": N}` | `{"xp3": N}`，0.13 只有这一个键 |
| `scan.undecodable` | 字符串数组，元素是文件名 | 字符串数组，元素是 `"<相对路径>: <解码错误>"` | 字符串数组，元素是 `"<文件名>: <解码错误>"`（`src/engines/rgss/adapter.js:120`） | 字符串数组，元素是 `"<归档名>:<文件名>: <错误>"`（`src/engines/krkr/adapter.js:114-118`）。0.76 起文本模式每个元素一行 `UNDECODED :`，元素本身形状不变 |
| `scan.perFile` / 字典 `contexts` | `Items.json:description` | `game/script.rpy:12`（`.rpyc` 无行号时只有路径） | `Map001.rvdata2:401`（事件指令号）、`Actors.rvdata2:name`、`System.rvdata2:terms.params` | `scene1.ks:2`（归档内路径加 1 起始行号） |
| 字典条目的 `engine` / `locator`（0.17） | `mz` / `mv`；`Items.json#/3/description`、`CommonEvents.json#/1/list/1/parameters/0` | `renpy`；`game/script.rpy:12`（与 context 同形） | `rgss`；`Map001.rvdata2#/@events/1/@pages/0/@list/1/@parameters/0`、`Actors.rvdata2#/1/@name` | `krkr`；`scene1.ks:2`（与 context 同形） |
| `install.pluginPath` | `js/plugins/YAKUSHA_Translator.js` 绝对路径 | `game/yakusha_translation.rpy` 绝对路径 | `<game>/yakusha/native` 绝对路径 | `data/patch.xp3`（或 `patchN.xp3`）绝对路径 |
| `install.registered` | 插件是否已写进 `js/plugins.js` | 恒 `true`（文件写成就等于注册） | 恒 `true`（组件写完即注册） | 恒 `true`（归档与清单写完即注册） |
| `install.backupPath` / `createdBackup` / `staleBackup` | 备份 `js/plugins.js`，可能为 `null` | 恒 `null` / `false` / `false`（没有要备份的原文件） | 恒 `null` / `false` / `false`（原生组件不覆盖游戏文件） | 恒 `null` / `false` / `false`（patch 归档不覆盖游戏归档） |
| `install.state` | `added` / `enabled` / `unchanged` | `added` / `unchanged` | `added` / `unchanged` | `added` / `updated` / `unchanged` |
| `uninstall.restored` / `backupPath` / `keptBackup` | 真值视备份情况而定 | 恒 `false` / `null` / `null` | 恒 `false` / `null` / `null`；另有 `native: {dir, removed}` | 恒 `false` / `null` / `null`；另有 `patch: {path, archive, entries}` |
| `doctor.game.dataFiles` | 数据文件数 | 脚本数 | Marshal 文档数 | 打开的 `.xp3` 归档数 |
| `doctor.install.pluginFile` | 插件绝对路径 | 翻译脚本绝对路径 | `<game>/yakusha/native` 绝对路径 | patch 归档绝对路径（未装时 `null`） |
| `doctor.install.pluginFilePresent` | 插件文件是否存在 | 翻译脚本是否存在 | `yakusha/native` 目录是否存在 | patch 归档与清单是否都在 |
| `doctor.install.entryPresent` | `js/plugins.js` 里是否有自己的条目 | 与 `pluginFilePresent` 同值 | 与 `pluginFilePresent` 同值 | 与 `pluginFilePresent` 同值 |
| `doctor.install.entryParameters` | `{dictionaryPath, strictCodes, debug}` | `{"language": "<lang>"}`，语言从生成的翻译脚本里读回 | 恒 `null` | 恒 `null` |
| `doctor.install.backup` | `{path, stale}` 或 `null` | 恒 `null` | 恒 `null` | 恒 `null` |
| `doctor.runtime` | `{embedded, entries, path, found}`，`path` 是 `yakusha/dictionary.json` | 同四键，`path` 是 `game/yakusha_translation.rpy`，`found` 是它的绝对路径 | `{embedded:false, entries:N, path:"yakusha/native", found:<abs>}`（未装时 `entries:0`、`found:null`） | `{embedded:false, entries:N, path:"data/patch.xp3", found:<abs>}`（未装时 `entries:0`、`path:null`、`found:null`） |

`engine` / `locator` 是 0.17 加进字典条目的可选字段：`engine` 是引擎 id，`locator` 是精确定位数组（`<文件>#<JSON Pointer>`，行式引擎为 `file:line`）。旧字典没有它们照常读；`export` / `import --format json` 会原样带上，TSV / CSV 表格不带。

Kirikiri 从 0.74 起走真实的 delivery 检查（patch 清单与归档）：
装前 `install` / `runtime` 都是 `info`、`verdict` 是 `not-installed`；装后两行都变 `ok`，没有其它 warning 时 `verdict` 是 `ready`；
清单在而归档缺失时 `install` / `runtime` 都是 `fail`、`verdict` 是 `broken`。RGSS 从 0.18 起同样走真实 delivery 检查。

**Ren'Py 的 `install` 不多带任何键。** 文本模式会打印 `strings    : 7 (schinese)`，那两段信息
来自 adapter 的返回值，CLI 只把上表那 6 个键放进信封——`--json` 实测没有 `entries`，
也没有 `language`。要拿语言名读 `doctor.install.entryParameters.language`。

**RGSS 的 `install` 是正常成功载荷。** 它在 6 个通用键之外多一个 `native` 子对象；`pluginPath` 与 `native.dir` 都是 `<game>/yakusha/native` 的绝对路径，`backupPath` / `createdBackup` / `staleBackup` 恒 `null` / `false` / `false`：

```json
{"schema":1,"command":"install","ok":true,"outcome":"ok","pluginPath":"<abs>/yakusha/native","registered":true,"backupPath":null,"createdBackup":false,"staleBackup":false,"state":"added","native":{"dir":"<abs>/yakusha/native","files":["yakusha_rgss_hook.dll","libunwind.dll","yakusha_injector.exe","bootstrap.rb"],"dictionaryEntries":29,"dryRun":false}}
```

`--dry-run` 时同形，`native.dryRun` 是 `true`；`state` 按真实安装预测（目录不存在时 `added`，已装过时 `unchanged`）。0.71 起 RGSS 的普通 `install` 自动装原生层，`--native` 只是兼容别名；`uninstall` 的载荷是 5 个通用键加 `native: {dir, removed}`。

**Kirikiri 的 `install` 是正常成功载荷。** 它在 6 个通用键之外多一个 `patch` 子对象；`pluginPath` 与 `patch.path` 都是 patch 归档的绝对路径，`backupPath` / `createdBackup` / `staleBackup` 恒 `null` / `false` / `false`：

```json
{"schema":1,"command":"install","ok":true,"outcome":"ok","pluginPath":"<abs>/data/patch.xp3","registered":true,"backupPath":null,"createdBackup":false,"staleBackup":false,"state":"added","patch":{"path":"<abs>/data/patch.xp3","archive":"patch.xp3","entries":1,"files":1,"created":true,"changed":true,"skipped":0}}
```

`--dry-run` 时同形，`patch.dryRun` 是 `true`，且不写任何文件；`state` 按真实安装预测（没有清单时 `added`，已有清单时按内容判断 `updated` / `unchanged`）。`uninstall` 的载荷是 5 个通用键加 `patch: {path, archive, entries}`。

## 8. 兼容性与 0.10 的破坏变更

`schema: 1` 内的兼容变更：新增命令、新增载荷字段、新增错误码、调整 `message` 文案。
以下为 0.10 的破坏变更，必须在 CHANGELOG 与版本号（0.10.0）里写清：

| 变更 | 0.9.0 | 0.10.0 | 迁移 |
| --- | --- | --- | --- |
| `error` 类型 | 字符串 | 对象 `{code, message, details?}` | 读 `error.code` / `error.message` |
| 载荷里的 `ok` | `scan/verify/translate/speaker/terms/install/uninstall/doctor` 各自带 | 删除，只保留信封的 `ok` | 读顶层 `ok` |
| `scan.version` | 引擎版本 | `engineVersion` | 改名 |
| `doctor.game.version` | 引擎版本 | `doctor.game.engineVersion` | 改名 |
| `translate` 的 `ok` | `rejected.length === 0`（但退出码是 0） | `rejected > 0` 也是 `outcome:"ok"` | 看 `rejected` 与 `verify` |
| 未知命令退出码 | 1 | 2 | 判 `>=2` 为命令失败 |
| 未知选项 | 静默忽略 | `E_USAGE` / 2 | 修脚本；这会把潜在 bug 暴露出来 |
| 错误里的 stack | 可能整段出现 | 永不出现 | 需要 stack 时设 `YAKUSHA_DEBUG=1` 看 stderr |
| 无命令 | USAGE 到 stdout，退出 2 | 文本：stderr；JSON：信封 | 按模式读 |

`schema` 只在破坏信封/退出码语义时递增；单个命令的载荷改名不单独升 `schema`，
但必须写进 CHANGELOG（0.10 的两次改名已列在上表）。

**0.11 没有破坏性变更。** `schema` 仍是 `1`；信封、退出码、13 个命令、13 个错误码都没有增删改；
§7 的载荷键名一个没动，Ren'Py 只补语义（§7.1），没有新增保留键。

**0.12 同样没有破坏性变更。** `schema` 仍是 `1`；13 个命令、13 个错误码一个没增没删；
§7 的载荷键名一个没动，RGSS 只是往 §7.1 的表里加一列。既有 MZ/MV 与 Ren'Py 项目的输出形状
没有变化。真正新增的只有两件事：`engine` 多了第四个取值 `"rgss"`，以及 RGSS 项目上
`install` / `uninstall` 会返回 `E_NOT_IMPLEMENTED` / 2——那是新引擎的能力边界，
不是既有引擎的行为变化。

MZ/MV 侧唯一可见的变化在文本模式：重复执行 `install`（备份已存在、这次没有新建备份）时，
第三行从打印旧的备份路径改成输出 `backup    : (none)`，与 JSON 里一直以来的
`backupPath: null` 对齐。JSON 输出不变，解析 JSON 的脚本不受影响。

Ren'Py 是新增的引擎支持，不属于 MZ/MV 的兼容性变更；它产生的新文案（例如
`found 2 Ren'Py projects under…`、`translation removed`）都在 `message` 与文本输出层面，
脚本不应依赖 `message` 原文。

RGSS 同理：`found 2 RGSS projects under…`、`install is not implemented for RGSS yet - see the
pending decisions in docs/dev/DEVLOG.md` 都是 0.12 新引擎带来的新文案，不影响既有引擎的输出
（0.18 起 RGSS 有原生注入器，0.71 起普通 `install` 自动选择，不再报 `E_NOT_IMPLEMENTED`）。

**0.13 同样没有破坏性变更。** `schema` 仍是 `1`；13 个错误码一个没增没删；§7 的既有载荷键名一个没动。
真正新增的只有三件事：命令清单多了 `import`（13 → 14 个）、`export` 的 `--format` 接受 `tsv` / `csv`
（载荷 `format` 字段随之可以是这两个值）、`engine` 多了第五个取值 `"krkr"`。Kirikiri 项目上
`install` / `uninstall` 返回 `E_NOT_IMPLEMENTED` / 2（RGSS 在 0.12 时也是这个边界，0.18 起已有 native 交付层；Kirikiri 在 0.74 起已有 patch 交付层）；
`found 2 Kirikiri projects under…` 与 `install is not implemented for Kirikiri yet - see the
pending decisions in docs/dev/DEVLOG.md` 都是新文案，脚本不应依赖 `message` 原文。

**0.18 没有破坏性变更。** `schema` 仍是 `1`；14 个命令、13 个错误码一个没增没删；§7 的既有载荷键名一个没动。
新增的只有 RGSS 的原生注入器交付：`install` 与 `uninstall` 的载荷各多一个 `native` 子对象
（只在新路径出现）、`scan.capabilities.runtime` 多一个取值 `"inject"`，以及原生安装专用的
`E_USAGE` / `E_NO_DICTIONARY` / `E_IO` / `E_CONFIG` 文案。MZ/MV、Ren'Py 与 Kirikiri 的输出形状不变。

**0.19 没有破坏性变更。** `schema` 仍是 `1`；14 个命令、13 个错误码一个没增没删；§7 的既有载荷键名一个没动。
变化只在输入校验：`verify --kind` 的未知值从静默过滤改为 `E_USAGE` / 退出 2，错误消息形如
`unknown verify kind: bogus (expected one of: kana, echo, codes, slots, lines, width, no-text, trad, speaker, rejected)`；
合法的 `--kind` 列表与空 `--kind` 的输出不变。

**0.20 没有契约变化。** 这一版只修 GUI 渲染层的扫描状态并补它的 stub-DOM 契约测试；信封、退出码、命令表、错误码与所有载荷键都不变。

**0.21 没有契约变化。** 这一版只让 `doctor` 把被删/被改的原生组件判成 `fail`（`verdict: broken`、退出 1），并让 `launch` 在启动前拒绝坏安装（`E_IO`）；信封、退出码、命令表、13 个错误码与所有载荷键都不变。`delivery` 是 adapter 内部给 `doctor` 的输入，不是 JSON 载荷。

**0.22 没有契约变化。** 这一版只让 `doctor` 把安装后又改过的原生字典判成 `warn`（`install` / `runtime` 两行，`verdict: usable`、退出 0），并提示重装（0.71 起文案统一为 `yakusha install <game>`）；信封、退出码、命令表、13 个错误码与所有载荷键都不变。新增的 `dictionaryStale` 只在 adapter 内部的 `delivery` 对象里。

**0.23 没有契约变化。** 这一版把快照检查推广到 Ren'Py 的 `game/yakusha_translation.rpy` 与 MZ/MV 的 `--embed` 插件：`doctor` 同样给 `install` / `runtime` 两行 `warn`、`verdict: usable`、退出 0，提示重跑对应的 `install`。`translation.dictionaryStale` 与 `delivery.dictionaryStale` 都只在 adapter 内部，不是 JSON 载荷键；信封、退出码、命令表、13 个错误码与所有载荷键都不变。

**0.24 没有契约变化。** 这一版只改 translate 内部的术语表匹配（Aho-Corasick 索引），命令、选项、载荷键、错误码与字典格式都没有动。

**0.25 没有契约变化。** 这一版只修 Ren'Py 译文文件在字典被清空后的过期判断（`doctor` 的 install / runtime 由 `ok` 变 `warn`、`verdict` 仍 `usable`）；信封、退出码、命令表、13 个错误码与所有载荷键都不变。

**0.26 没有契约变化。** 这一版只加固字典键的读写：`__proto__`、`constructor` 等原型名按普通条目存取，导入时不再丢失；`yakusha/1` 字典格式、信封、退出码、命令表与 13 个错误码都不变。

**0.27 没有契约变化。** 这一版只让 XP3 读取器拒绝尺寸不合法的索引与条目（`E_IO` / `E_UNSUPPORTED`，仍落在 `undecodable` 里）；信封、退出码、命令表、13 个错误码与所有载荷键都不变。

**0.28 没有契约变化。** 这一版只给 `doctor` 的 `checks` 增加可选的 `version` 项（引擎版本读不到、未实测或超出 adapter 的 `versions` 矩阵时才出现）；`checks` 仍是 `{id, level, message, samples?}`，信封、退出码、命令表、13 个错误码与所有载荷键都不变。

**0.29 没有契约变化。** 这一版只优化 `data/` 的 XOR 探测（候选 key 按首字节筛选），命令、选项、载荷键、错误码与字典格式都没有动。

**0.30 没有契约变化。** 这一版只把 `yakusha/dictionary.json` 与 GUI 的凭据信封改为同目录临时文件加 rename 的原子写；`yakusha/1` 字典格式、信封、退出码、命令表、13 个错误码与所有载荷键都不变。

**0.31 没有契约变化。** 这一版只给 RGSS 的原生安装/卸载加路径包含检查与原子复制（项目外的符号链接/junction 报 `E_IO`）；命令、选项、载荷键、错误码与字典格式都没有动。

**0.32 没有契约变化。** 这一版只把 `js/plugins.js` 及其备份、`verify --write-report`、`speaker --write-names`、`terms --write` 的输出改为同目录临时文件加 rename 的原子写；命令、选项、载荷键、错误码与字典格式都没有动。

**0.33 是只增不改的扩展。** `verify` 新增可选 `--report-format markdown|sarif`；`--write-report` 的载荷多一个 `reportFormat` 键（与 `report` 同时出现）。信封、退出码、命令表、13 个错误码、其余载荷键与 `yakusha/1` 字典格式都不变；不传 `--report-format` 时输出与 0.32 完全一致。

**0.35 没有破坏性变更。** `verify` 新增可选 `--fail-on error|warning`：默认 `error` 与 0.34 完全一致，`warning` 时把 warning 也算进 findings（退出 1），未知值报 `E_USAGE` / 退出 2。信封、命令表、13 个错误码、所有载荷键与 `yakusha/1` 字典格式都不变；SARIF 的 `invocations[0].executionSuccessful` 按同一阈值计算，`properties` 多一个 `failOn`。

**0.36 没有破坏性变更。** `verify` 新增可选 `--require-complete`：默认关闭时与 0.35 完全一致，打开后只要 `pending > 0` 就 `outcome: findings` / 退出 1（即使 `problems` 为空），`pending` 已经说明条数，所有载荷键与错误码不变。同名开关也写进 markdown 报告（`| require-complete | yes |` 与对应 verdict）和 SARIF（`properties.requireComplete`，`executionSuccessful` 一并要求 `pending === 0`）；markdown 报告的 verdict 从 0.36 起也正确反映 `--fail-on warning`。

**0.37 没有破坏性变更。** markdown verify 报告的字段值把 `|` 转义成 `\|`、换行写成 `<br>`，报告路径、章节、SARIF 与所有载荷键不变。

**0.38 只增不改；0.39 至 0.44 只改 CLI 行为。** `verify` 的每个 problem 在字典条目带 0.17 的 `locator` 时多一个同名字符串数组；报告（markdown 与 SARIF）也把它带出来。没有 provenance 的字典输出与 0.37 逐字节相同，信封、退出码、命令表、13 个错误码与 `yakusha/1` 字典格式都不变。0.41 只扩大 `terms` 的 name 条目识别范围（MZ/MV 的 `.json` 加上 RGSS 的 `.rxdata` / `.rvdata` / `.rvdata2`），`terms` 的载荷键与判定阈值不变；0.42 只让 `install --dry-run` 在插件层与 Ren'Py 层不写盘（RGSS 的 `--native --dry-run` 不变），所有载荷键与错误码不变；0.43 只让 `uninstall --dry-run` 在 MZ/MV、Ren'Py 与 RGSS 三个交付层上预览删除/还原而不写盘，`uninstall` 的 5 个通用载荷键与 `native` 子对象不变。

**0.45 至 0.47 只改文本或消息内容。**

**0.49 只改输入校验。** `verify --kind width` 没有同时给 `--max-length`（或显式给 0）时从「静默跳过宽度检查、返回空报告」改为 `E_USAGE` / 退出 2，错误消息形如 `verify --kind width needs --max-length <columns>: the width check has no limit to compare against`；给了正数上限后行为不变，`--kind` 不含 `width` 时也完全不变。 0.45 只在 `scan` 文本模式里给 24 字符及以上的文件名与计数之间补一个空格；0.46 只改 RGSS `install --native --dry-run` 的 `state` 预测（首次 `added`、重装 `unchanged`）；0.47 只改 Kirikiri `scan` 的 `undecodable` 归档级错误文案（去掉重复的归档名前缀）。信封、退出码、命令表、13 个错误码、所有载荷键与 `yakusha/1` 字典格式都不变。

**0.50 只改输入校验。** `install --embed` 在 Ren'Py 上报 `E_USAGE`（此前静默忽略），在 Kirikiri 与 RGSS 上不再先读字典再落到各自错误；信封、退出码、载荷键与 `yakusha/1` 字典格式不变。

**0.51 只改输入校验。** 选项的值为空字符串时（如 `--write-report ""`）从「被 `path.resolve` 当成当前目录、报 `E_IO`」改为 `E_USAGE` / 退出 2，消息形如 `option --write-report requires a value`，与既有的 `--flag=` 形式一致；不给该选项时行为完全不变。信封、退出码、载荷键与 `yakusha/1` 字典格式不变。

**0.52 是只增不改的扩展。** `extract` 新增可选 `--prune`：默认行为与 0.51 逐字节相同（`stale` 为 0 时连文本都不多一行）；游戏更新后字典里残留的键在载荷里计为 `stale`，文本模式多打一行 `stale     : N key(s) no longer in the game (pass --prune to drop them)`，`--prune` 才删除并计 `pruned`、文本多打 `pruned    : N key(s) dropped`。信封、退出码、命令表、13 个错误码与 `yakusha/1` 字典格式不变。

**0.48 只改 `launch` 的启动目录选择。** 项目根是 `data/www/` 且 `data/` 里有 `package.json` 加 nw.js 运行时文件（`nw.dll` / `node.dll` / `nw_100_percent.pak` 之一）时，`launch` 的 `exe` 与工作目录取 `data/` 里的那个 `.exe`，载荷 `root` 仍是项目根 `data/www`；没有这份清单的 `data/www` 浏览器构建维持 0.44 行为。所有载荷键与错误码不变。

**0.53 只改输入校验。** `import` 对 JSONL 与 rich JSON 里 provenance 的类型错误显式报 `E_DICTIONARY`：JSONL 的消息带 1 起的行号（`table line 1: engine must be a non-empty string`、`table line 1: locator must be a string or an array of strings`、`table line 1: locator entries must be non-empty strings`、`table line 1: contexts must be a string or an array of strings`、`table line 1: contexts entries must be non-empty strings`），JSON 的消息带条目名（`the export file entry "X": engine must be a non-empty string` 等）。JSONL 的单字符串 `contexts` / `locator` shorthand 与合法 provenance 行为不变；坏表在合并前整体拒绝，字典字节不变。0.15–0.52 会把这些值静默丢弃或悄悄包裹。信封、退出码、载荷键与 `yakusha/1` 字典格式不变。

**0.54 只改抽取过滤。** Kirikiri 的 KS 读取器把行首 `@` 的单行标签（`@wait`、`@macro name=...`）按标签行处理、`[iscript]`..`[endscript]` 之间的 TJS 代码整体跳过（未闭合就到文件尾）：这些行从不显示为台词，0.53 及之前会被当文本收进字典。载荷键、信封、退出码与错误码不变。

**0.55 只改抽取过滤。** Kirikiri 的 KS 读取器把行首 `[` 的标签行里剥掉标签后的可见文本也按文本行收进字典（宏引用对白 `[「]text」` 0.54 及之前会整行丢失），行内标签扫描感知引号属性（`left="&tf.X[0]"` 里的 `]` 不截断标签）。载荷键、信封、退出码与错误码不变。

**0.59 只增不改。** `import` 对同一 `source` 的重复行给出显式语义：目标译文相同的冗余重复行只应用第一次，其余计入新增的可选载荷键 `duplicates`（只在大于 0 时出现，文本输出多一行 `duplicates: N`）；目标译文不同的冲突行在解析阶段整体拒绝（`E_DICTIONARY`，TSV/CSV 消息形如 `table row 2: source "Hello." is defined twice with different targets: row 1 has "A", row 2 has "B"`，JSONL 换成 `table line ...`），字典字节不变。0.58 及之前重复行会全部应用（后行覆盖前行），`applied` 把重复也计入。其余载荷键、信封、退出码、错误码与 `yakusha/1` 字典格式不变。

**0.60 只改输入校验。** 三个报告写路径（`verify --write-report`、`speaker --write-names`、`terms --write`）把 `-` 视为非法路径（`E_USAGE`，如 `verify --write-report must be a file path, not -`），把已存在的目录目标从带出底层 `EPERM` 改为 `E_IO ... (is a directory)`。0.59 及之前 `-` 会退出 0 并写出一个名为 `-` 的文件；现在退出 2、不写任何文件。载荷键与错误码不变（`E_USAGE` / `E_IO` 都是既有码）。

**0.71 只改 CLI 行为，不改载荷。** RGSS 的普通 `install` 现在自动选择原生注入器（0.18–0.70 必须显式给 `--native`，否则报 `E_USAGE`）；`--native` 仍被接受为兼容别名，其他引擎上显式给仍是 `E_USAGE`；RGSS 上 `--embed` 的用法错误文案改为 `install --embed cannot be used with RGSS: the injector reads dictionary.txt at run time`。信封、退出码、命令表、13 个错误码与所有载荷键不变。

**0.74 给 Kirikiri 增加 patch 交付层，只增不改。** `scan.capabilities.runtime` 多一个取值 `"patch"`；`install` / `uninstall` 在既有 6 / 5 个通用键之外各多一个可选的 `patch` 子对象；`E_NOT_IMPLEMENTED` 在 CLI 上不再有触发路径。信封、退出码、命令表、13 个错误码与既有载荷键不变。

**0.73 只重构内部模块边界与 GUI 线程模型，不涉及命令层契约。**

**0.72 只改 GUI，不涉及命令层契约。** 界面重做与 toast/运行日志都发生在 Electron 外壳内：toast 只消费既有信封，JSONL 日志文件（`%APPDATA%\yakusha\logs\gui.log`）不是命令输出，也没有新增 CLI 旗标或载荷键。信封、退出码、命令表、13 个错误码与所有载荷键不变。

**0.61 只改输入校验。** `translate --limit` 现在要求至少 1 的整数：`0`（0.60 及之前退出 0、一条不翻）、负数（负的 `slice` 会静默从尾部丢条目）与非整数（`2.5` 被静默截断）都报 `E_USAGE` `translate --limit must be a whole number of entries (at least 1), not <value>`。`verify` / `speaker` / `terms` 的 `--limit` 是纯展示截断、载荷始终带全量，不受影响。载荷键、信封与错误码不变。

**0.63 只改读取错误与提示。** `translate --glossary` 指向目录时从 `E_USAGE`（消息里带裸 errno）改为 `E_IO` / `cannot read glossary: <abs> (is a directory)`，其它读取失败改为 `E_IO` / `cannot read glossary: <abs> (<code>)`；`import --from` 指向目录时从 `cannot read <abs>: EISDIR` 改为 `cannot read <abs>: is a directory`。`translate --context` 过滤掉全部待翻条目时在 stderr 打 `warning: no pending entries match --context <names>`，退出码仍是 0（信封与载荷键不变）。

**0.62 只改输入校验。** 0.61 的口径推广到 `translate` 的请求形状旗标：`--batch-size`、`--char-budget`、`--concurrency`、`--timeout` 与 `--max-tokens`（后者本就不在 help 里）给了不是至少 1 的整数时一律 `E_USAGE` / 退出 2（消息形如 `translate --batch-size must be a whole number of entries per request (at least 1), not -5`）。此前负的 `--batch-size` / `--char-budget` 把批量坍缩成每请求 1 条（真 provider 上请求量放大且无提示）、负 `--timeout` 让所有请求立刻中止、非有限值按 numberFlag 静默回退默认。`--temperature`（取值范围随 provider）与 `--save-every`（`0` 表示关闭，负数同义）不校验。载荷键、信封与错误码不变。

## 9. 实现落点

- 新增 `src/cli/envelope.js`：`emit(payload)`、`emitError(code, message, details)`、
  `sanitizeMessage()`、`EXIT` 常量。
- 新增 `src/cli/args.js`：全局/命令选项表、严格解析、`E_USAGE` 构造。
- `bin/yakusha.js` 只做：解析 → 选 adapter → 调 core → `emit()`。
- 0.10 起所有 JSON 出口都收敛到 `envelope.js`，`bin/yakusha.js` 不再自己拼信封。
  bin 里剩下的 `JSON.stringify`（`problem.key`、`name.source`、rejected 的 key、
  `check.samples`）只用于给文本模式加引号，以及写 `--write-names` / `terms --write`
  的落盘文件，都不产生信封。
- 新增 `test/json-contract.test.js`（平铺，不放 `test/contract/`）：
  - 每个命令成功时信封五键齐全、`ok === (outcome === "ok")`、
    `error === null`；
  - `verify` 有 error → findings/1，只有 warning → ok/0（0.35 起 `--fail-on warning` 时 findings/1；0.36 起 `--require-complete` 且 `pending > 0` 也 findings/1），缺字典 → E_NO_DICTIONARY/2；
  - `doctor` broken → findings/1；
  - 未知命令/未知选项/缺值 → E_USAGE/2，且 stdout 只有一个对象；
  - stack 与 `sk-` 不出现在 JSON 里；
  - `--help` / `--version` 不套信封。
- 测试辅助 `run()` 要显式清空 `YAKUSHA_*` 与 `OPENAI_API_KEY`，避免开发机环境影响断言
  （现有 `test/cli.test.js` 的 `run()` 继承 `process.env`，是已知的测试稳定性问题）。

## 10. 验收清单

0.10.0 交付时逐条核过，全部有测试兜底（落点见表后的括注）；0.11 至 0.18 只追加了引擎语义与新增字段，清单本身没有增删：

- [x] 13 个命令都在 JSON 模式下有测试；没有任何命令往 stdout 写第二个对象（`test/json-contract.test.js` 的 `envelope()` 断言 stdout 恰好一行并以换行结尾；`config` 在 `test/config.test.js`，`launch` 在 `test/launch.test.js`）。0.13 起是 14 个：`import` 的载荷与错误断言在 `test/export.test.js`。
- [x] `ok === (outcome === "ok")` 与 `error` 的非空条件在测试里逐条断言（`assertShape()`，每个用例都过一遍）。
- [x] 退出码只有 0/1/2；`verify` / `doctor` 的 findings 退出 1（`EXPECTED_CODE` 映射 + 两条 findings 用例 + doctor broken 用例）；0.76 起 `scan` 的 findings 也退出 1（`test/cli-scan.test.js`）。
- [x] 所有错误出口经过 `sanitizeMessage()`；错误里没有 stack、密钥、provider 响应体（`sk-`、`Bearer`、userinfo、home→`~`、500 字符截断都有用例；响应体从不打印，见 §4.2）。
- [x] `--help` 与 `--version` 的行为与本文一致，且有测试（`test/json-contract.test.js` 的 help 用例 + `test/version.test.js` 的 5 条）。
- [x] `scan.version` / `doctor.game.version` 不再出现；`engineVersion` 有测试（三条断言分别覆盖 `scan`、`doctor` 和 `scan` 的 `version` 缺席）。
- [x] 0.9.0 的既有断言按 §7 的改名表迁移，`npm test` 全绿（346 个用例）。
- [x] 0.18 的 RGSS native 交付走同一套信封，没有另开一套：`test/rgss-cli.test.js` 覆盖 `install` 的成功载荷（含 `native` 子对象）、`--dry-run`、`--embed` 冲突与缺字典，`uninstall` 的 `native: {dir, removed}`，以及 `doctor` 的 `not-installed` / `usable` / `broken`；`test/rgss-adapter.test.js` 覆盖 native 安装、篡改组件拦截、`uninstall` 的 manifest 保护与 `doctor`。整个 `test/rgss-*.test.js` 六个文件全部通过。
- [x] 0.13 的 Kirikiri 同样走同一套信封；0.74 起 `test/krkr-*.test.js` 覆盖 patch 交付层：`krkr-cli` 断言 `--json` 信封、`install` 的成功载荷（含 `patch` 子对象）、`--dry-run`、`--embed` 冲突、缺字典 `E_NO_DICTIONARY`、`uninstall` 的 `patch: {path, archive, entries}` 与 `doctor` 的 `not-installed` / `ready` / `broken`；`krkr-patch` 覆盖 dry-run、清单在而归档缺失、抽取跳过自身 patch 归档。TSV / CSV 导出与 `import` 在 `test/export.test.js`（23 个用例），含 BOM / CRLF / RFC 4180 引用、TSV 往返字节等价、坏表头与行格数的 `E_DICTIONARY`。
- [x] 0.76 的 `scan` findings 与文本告警有独立用例（`test/cli-scan.test.js` 6 条）：全部归档被拒 →
  findings / 1、每个 `undecodable` 元素一行 `UNDECODED`、拒绝时的载荷键与可读项目一致、
  0 字符串但没有拒绝仍是 ok / 0、至少一个归档可读时仍是 ok 且只打 `UNDECODED` 不打 `WARNING`、
  Ren'Py 的 `N scripts rejected` 措辞；既有用例一条都没有因此改动。
