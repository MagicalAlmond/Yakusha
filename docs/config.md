# 配置与密钥（0.10 已实现；1.3 起支持 API 格式）

> **状态：0.10 已实现（WP3）。** `yakusha config list|get|set|unset` 与 `translate` 的
> 配置读取规则按本文执行；provider / model / 密钥都没有默认值，真实调用前必须显式配置。
> 平台范围见 [platforms.md](platforms.md)：0.10 只支持 Windows 10/11 x64。

## 1. 三个先定死的决定

1. **0.10 不做项目级配置。** 配置只有用户级一份，放在 `%APPDATA%\yakusha\config.json`。
   游戏目录里的任何文件都不能改变 provider、baseUrl 或密钥。
2. **0.10 不把密钥写到磁盘。** 密钥只来自 `--api-key` 或环境变量。`config` 文件里
   没有 `apiKey` 这个键；出现也忽略并警告。
3. **0.10 不声称“文件权限能保护密钥”。** Windows 上 `chmod 0600` 实测无效
   （`mode & 0o777` 仍是 `0o666`），所以不设计“写一个 0600 文件存 key”的方案。
   GUI 的“记住密钥”留到 GUI 版本，用 Electron `safeStorage`（Windows 上是 DPAPI）单独存。

这三条一起消掉了评审里的两个阻断项：项目配置把密钥重定向到攻击者端点、
Windows 上无法满足 0600。0.10 的配置里没有秘密，分享游戏目录也不会带出秘密。

## 2. 文件位置与格式

- 默认：`%APPDATA%\yakusha\config.json`（即 `C:\Users\<name>\AppData\Roaming\yakusha\config.json`）。
- 测试/高级用户：`YAKUSHA_CONFIG_DIR` 指定**目录**（不是文件），必须是绝对路径；
  文件固定叫 `config.json`。不做 `~` 展开，不读 XDG / `Application Support`。
- 目录不存在时，读取按“没有配置”处理；写入时创建目录（含父目录）。
- `APPDATA` 缺失且没有 `YAKUSHA_CONFIG_DIR` → `E_CONFIG`，消息说明缺哪个变量。

格式：

```json
{
  "schema": 1,
  "provider": "openai",
  "model": "gpt-4o-mini",
  "baseUrl": "https://api.openai.com/v1",
  "apiFormat": "chat-completions",
  "translationMode": "simple",
  "ocrProvider": "local",
  "ocrUrl": "http://127.0.0.1:8080/ocr",
  "ocrPath": "C:\\Program Files\\Tesseract-OCR\\tesseract.exe",
  "ocrLanguage": "jpn",
  "ocrPsm": "6"
}
```

- `schema` 缺省按 `1` 处理（方便手写）；写入时总是写 `"schema": 1`。
- 未知键**保留**：`config set` / `unset` 只改目标键，不丢别人的字段。读取时忽略未知键。
- 文件里出现 `apiKey` / `key` / `token` / `authorization` 时：**忽略并 warn**，
  绝不使用、绝不在 `config list` 里回显值。
- 文本编码 UTF-8；写入用 2 空格缩进、LF、末尾一个换行，便于 diff。

## 3. 键与校验

| 键 | 类型 | 默认 | 校验 |
| --- | --- | --- | --- |
| `provider` | 字符串 | 无（必填） | `openai` / `compatible` / `mock`；`compatible` 是 OpenAI 兼容端点的别名 |
| `model` | 字符串 | 无（必填） | 非空、≤200 字符、不含控制字符 |
| `baseUrl` | 字符串 | `https://api.openai.com/v1`（仅 `provider=openai`）；`compatible` 必填 | 绝对 `http(s)` URL；不含 userinfo、query、fragment；≤2000 字符；去掉结尾 `/` |
| `apiFormat` | 字符串 | `chat-completions` | `chat-completions` / `responses` / `sakura` / `strata`，写盘前规范成小写 |
| `maxTokens` | 正整数 | `4096` | 每次请求可用的输出 Token 上限，含推理消耗。服务可能另有限制 |
| `reasoningEffort` | 字符串 | `default` | `default`、`none`、`low`、`medium`、`high`，支持范围取决于模型和网关 |
| `fallbackService` | JSON 字符串 | 未设置 | 必填 `baseUrl`、`model`、`apiFormat`。可选 `maxTokens` 和 `reasoningEffort`，缺省时使用软件默认值，独立于主服务 |
| `translationMode` | 字符串 | `simple` | `simple` 只翻译可导出的文本；`ocr` 在文本翻译完成后启用图片 OCR |
| `translationPrompt` | 字符串 | 内置游戏本地化说明 | 支持换行，去除首尾空白后限 1 至 4,000 个字符。保存在用户配置中，所有游戏共用 |
| `ocrProvider` | 字符串 | `local` | `local` 使用外部 Tesseract，`remote` 调用用户配置的 JSON OCR 服务 |
| `ocrScope` | 字符串 | `all` | `all` 全部候选并生成支持的菜单，`menu` 仅菜单并使用词表，`review` 仅翻译供审核 |
| `ocrUrl` | 字符串 | 无 | `remote` 必填，绝对 `http(s)` 地址，不含凭据、查询参数或片段 |
| `ocrPath` | 字符串 | 自动搜索 PATH | Tesseract 可执行文件的绝对路径 |
| `ocrLanguage` | 字符串 | `jpn` | Tesseract 语言模型代码 |
| `ocrPsm` | 字符串 | `6` | Tesseract 页面分割模式，0 到 13 |
| `tessdataDir` | 字符串 | 自动 | 可选的 Tesseract tessdata 目录 |

在「设置 → 备用服务」中保存一个 OpenAI 兼容服务，供[手动补译](gui.md#处理未译文本)使用。独立密钥只保留在当前窗口，修改地址、清除配置或关闭窗口都会清空。备用请求不会读取主服务的已保存密钥或环境变量密钥。回环地址允许留空，此时使用本机占位凭据。使用 `yakusha config unset fallbackService` 可清除保存的备用配置。

批量翻译可通过 `--max-tokens 8192 --reasoning-effort low` 临时覆盖主服务配置。命令行添加 `--recover-truncated` 才允许在触及输出上限时自动缩小批次，桌面端默认启用。每个原始批次最多追加 8 次恢复请求，可能产生额外费用。

通用服务默认不发送推理强度，显式选择推理强度后省略温度参数。下文的 Strata 和 Sakura 预设分别使用本地服务专用参数。Chat Completions 使用 `reasoning_effort`，兼容服务使用 `max_tokens`，OpenAI 官方端点显式指定强度时改用 `max_completion_tokens`。Responses 使用 `reasoning.effort` 和 `max_output_tokens`。DeepSeek 官方 Chat 端点默认关闭思考，选择 `none` 也会关闭，选择其他具体强度则启用。服务可能拒绝、忽略或映射不支持的档位，建议先试译。参见 [OpenAI 推理说明](https://developers.openai.com/api/docs/guides/reasoning)和 [DeepSeek 思考模式](https://api-docs.deepseek.com/guides/thinking_mode/)。

使用 `yakusha config get translationPrompt` 查看当前提示词，用 `yakusha config set translationPrompt "忠实翻译原文，菜单简短，保留角色语气。"` 自定义，用 `yakusha config unset translationPrompt` 恢复默认。自定义内容替换内置本地化说明，程序仍会提供引擎、源语言、目标语言、术语和输出规则。提示词以明文保存在本机，随每批文本发送给翻译模型，请勿写入凭据。桌面运行日志会隐藏提示词正文，命令行查看配置和导出 JSON 时可见。

没有内置模型：不配置 `model` 时不会替你假设 `gpt-4o-mini`，而是直接 `E_CONFIG`。
除本机 Sakura 和 Strata 外，真实调用（`openai` / `compatible`）必须同时具备 provider、model 和密钥。缺任何一项都在
发请求前失败，不会带着默认值去试。`mock`、`--dry-run`、`--glossary-only` 不需要这三项。

`chat-completions`（默认）向 `<baseUrl>/chat/completions` POST `messages`，读回 `choices[0].message.content`。`responses` 向 `<baseUrl>/responses` POST `instructions` + `input`，读回 `output_text`（缺失时回退拼接 `output[].content[].text`）。`mock` 忽略该键。GUI 的 `Fetch models` 走 `GET <baseUrl>/models`。

### 本机 Strata · Qwen4

使用本机无鉴权的 Strata 服务。与 Sakura 相同，只允许 HTTP(S) 回环地址，不跟随重定向，不使用环境变量或保存的 API 密钥。以实际 `GET /v1/models` 上报的模型名和启动时指定的端口为准。

```sh
node bin/yakusha.js translate "<游戏目录>" --provider compatible --api-format strata --base-url http://127.0.0.1:8080/v1 --model qwen4-35b-a3b-compact --source-lang ja
```

采用非流式 Chat Completions，发送 `response_format.type=json_object`、`max_tokens` 和温度参数。Strata 将默认推理强度映射为 `reasoning_effort=none`，可显式指定强度。实测 `none` 与 `low` 的推理用量不同。默认每批 16 条、并发 1，可用 `--batch-size` 和 `--concurrency` 调整。Strata 支持流式返回，本版翻译仍等待完整 JSON 后再校验写入。

### 本机 Sakura v1

选择 `compatible` 和 `sakura`，地址预填 `http://127.0.0.1:8080/v1`，按自己的监听端口修改。只允许 HTTP(S) 回环地址，禁止重定向、URL 凭据、查询和片段。获取模型和翻译均不发送 API 密钥。CLI 示例中请替换游戏目录和模型名。

```sh
node bin/yakusha.js translate "<游戏目录>" --provider compatible --api-format sakura --base-url http://127.0.0.1:8080/v1 --model "<模型名>" --source-lang ja
```

此格式只支持日文到简体中文，使用 Sakura v1 专用术语和逐行提示词，忽略通用翻译提示词。调用 Chat Completions，关闭流式，不发 JSON 格式或推理参数。默认温度 0.1，top_p 为 0.3，输出最多 512 Token。每批最多 6 条，合批预算 480 字符（含每条 40 字符开销，超长单条单独发送），默认并发 2，最多 4。模型上下文不足时可减小批量与并发。

本机保留 RPG Maker 控制符、变量、换行与边缘空白。可翻译片段使用连续编号。丢号、重复、乱序或空行会拒收整次回包，多条时自动拆分，每个原始批次最多追加 8 次请求。单条仍不匹配时保留为未译。服务未提供的缓存、推理 Token 不填零。

### OCR 翻译模式

使用 `translate <game> --translation-mode ocr --ocr-scope menu` 可单独处理日文菜单按钮。若正文已译完，本地 Tesseract 模式无需翻译服务。默认 `all` 会继续将其他图片的识别文字发给翻译服务。可用 `--ocr-scope review` 禁用新图片生成。三个范围均保留已批准记录和人工登记的替换图。

三态自动处理限 Windows、简体中文目标、日语模型和横排三帧 PNG。识别程序对透明色带按钮提取单帧字形，本地以单行模式识别，远端复用已有响应。文件用途与常用菜单词表须相符，不能有接近的竞争词。优先使用匹配的项目术语。绘制依赖 Windows PowerShell、System.Drawing 和 Microsoft YaHei。原始读数保存在 `button.raw`，置信度不因纠错上调。生成结果写入 `yakusha/ocr-replacements/`，登记到 `image-overrides.json`，安装时核对两个文件的 SHA-256。

默认 `translationMode=simple`，完全跳过图片扫描和 OCR。设置为 `ocr` 或在 GUI 中选择“OCR 翻译”后，Kirikiri 文本翻译完成会扫描疑似菜单图片。`ocrProvider=local` 调用本地 Tesseract，`ocrProvider=remote` 向 `ocrUrl` 发送 JSON 请求。请求体包含 `source`、`language`、`psm` 和 `image:{filename,mimeType,base64}`，服务可返回 `{text,confidence}` 或 `{segments:[{text,confidence,box}]}`，结果保存到游戏目录的 `yakusha/ocr-results.json`。远端密钥只从 `YAKUSHA_OCR_API_KEY` 或 `--ocr-api-key` 读取，不写入配置文件。OCR 失败不会回滚已经完成的纯文本翻译。图片替换仍需后续视觉细化，原始 XP3 不会被修改。

无效值分两种处理：

- **读取时**：warn 并忽略该键，回退到下一优先级。配置文件坏掉不应该让翻译完全跑不了。
- **`config set` 时**：`E_USAGE`，不写盘。用户明确要设一个值，就不该悄悄存进去。

`config set apiKey ...` 一律 `E_USAGE`，消息直接说“密钥不落盘，请用
`YAKUSHA_API_KEY` 或 `--api-key`”。

## 4. 优先级

| 值 | 从高到低 |
| --- | --- |
| provider | `--provider` → 配置文件 → 无（缺则 `E_CONFIG`） |
| model | `--model` → `YAKUSHA_MODEL` → 配置文件 → 无（缺则 `E_CONFIG`） |
| baseUrl | `--base-url` → `YAKUSHA_BASE_URL` → 配置文件 → `provider=openai` 时默认 `https://api.openai.com/v1`；`compatible` 无默认（缺则 `E_CONFIG`） |
| apiFormat | `--api-format` → `YAKUSHA_API_FORMAT` → 配置文件 → 默认 `chat-completions` |
| apiKey | `--api-key` → `YAKUSHA_API_KEY` → `OPENAI_API_KEY` → 空（真实调用缺则 `E_CONFIG`） |

- 环境变量高于配置文件：CI 和临时切换端点不需要改用户的文件。
- 程序不预置 provider / model / 密钥：没有配置就调用真实模型会在本地失败（`E_CONFIG`），
  不会带着默认值发出请求；错误发生在花钱之前，也发生在把 key 发到错误端点之前。
- `--dry-run` 强制 `mock`，**不读配置文件**，所以配置文件坏了也能离线跑。
- `--glossary-only` 不调用模型；配置文件坏了只 warn，不阻断（它不需要 key）。
- `--provider mock` 显式指定时不读 key；`baseUrl` 也不参与。

## 5. `config` 命令

```
yakusha config list
yakusha config get <key>
yakusha config set <key> <value>
yakusha config unset <key>
```

所有子命令都支持 `--json`；信封与退出码遵循 [json-contract.md](json-contract.md)，
`command` 是 `"config"`，载荷里的 `action` 是 `"list" | "get" | "set" | "unset"`。
`config` 不接游戏目录，也不读项目。

### 5.1 `list`

载荷：

```json
{
  "action": "list",
  "file": "C:\\Users\\me\\AppData\\Roaming\\yakusha\\config.json",
  "exists": true,
  "values": {
    "provider": { "value": null, "source": "none" },
    "model": { "value": null, "source": "none" },
    "baseUrl": { "value": "https://api.openai.com/v1", "source": "default" },
    "apiFormat": { "value": "chat-completions", "source": "default" }
  },
  "apiKey": { "set": true, "source": "YAKUSHA_API_KEY" }
}
```

- `source`：`file` / `env` / `default` / `none`。`env` 只可能出现在 `model` 与 `baseUrl`。
  `none` 表示没有配置，真实调用会 `E_CONFIG`；`baseUrl` 在 `provider=openai` 时仍有默认值，
  `compatible` 时也可以是 `none`。
- `apiKey` 只报“有没有、来自哪个变量”，永不回显值。
- `baseUrl` 不是默认值时，文本模式额外打一行 warning，提示请求会发往该地址；
  JSON 模式该 warning 走 stderr，不污染 stdout。
- 文件损坏 / `schema` 不支持：`E_CONFIG`。用户来查配置，就应该看到“文件坏了”，
  而不是一份看似正常的默认值。

### 5.2 `get`

```json
{
  "action": "get",
  "key": "model",
  "value": "gpt-4o-mini",
  "source": "file"
}
```

`key` 接受上表中的翻译和 OCR 配置键；`apiKey` → `E_USAGE`。

### 5.3 `set` / `unset`

```json
{
  "action": "set",
  "key": "model",
  "value": "deepseek-chat",
  "file": "C:\\Users\\me\\AppData\\Roaming\\yakusha\\config.json",
  "changed": true
}
```

- 文件不存在时创建；父目录不存在时创建。
- 值相同 → `changed: false`，仍然 `ok`。
- `unset` 一个不存在的键 → `changed: false`，`ok`（幂等）。
- 写入是“同目录临时文件 + rename 覆盖”；失败时原文件保持不动，临时文件清理，
  返回 `E_IO`（目录不可写也是它）。
- 写之前重新读一遍文件并保留未知键；不要用“内存里的默认值”整体覆盖用户文件。
- 文件损坏时**拒绝写**：`E_CONFIG`，提示先修好或删除。这样不会把用户手写的内容冲掉。

## 6. 读取与损坏处理

`loadConfig()` 的规则：

1. 没有文件 → 返回空配置（`provider` / `model` 未设置，`baseUrl` 取默认），`exists:false`，不 warn。
2. 读失败（权限等）→ `E_IO`；这是环境问题，不该假装没配置。
3. JSON 解析失败 → warn 一行（含文件路径与“using defaults”），返回空配置，`broken:true`。
4. `schema` 不是 `1` → warn（`unsupported config schema N; ignoring`），返回空配置。
5. 已知键值非法 → 每个键 warn 一行，忽略该键。
6. 未知键忽略；敏感键名忽略并 warn。
7. 顶层不是对象（数组、字符串、`null`）→ 按损坏处理。

翻译命令在 `broken:true` 时继续（除非用户显式跑 `config` 子命令），因为“配置坏了”
不应该让一个已经能跑的离线流程停摆。但`config list/get/set/unset` 遇到同样的文件
必须报 `E_CONFIG`，让问题可见。

## 7. 威胁模型

| 场景 | 0.10 的处理 |
| --- | --- |
| 恶意游戏目录想偷 key | 没有项目级配置；工具不执行游戏代码；游戏文件只被当作数据读取。 |
| 恶意游戏目录想改 baseUrl | 同上，游戏目录无法写用户配置。 |
| 用户配置文件里的 baseUrl 被改 | 这是用户目录被改，已在同一权限边界内；`config list` 显示实际地址并 warn 非默认值。 |
| `--api-key` 出现在进程命令行 | 同机同用户的进程可能看到；文档建议用环境变量。 |
| 密钥泄露进日志 / JSON / 报告 | 错误统一脱敏（`sk-` / `Bearer` / userinfo），provider 响应体不进 `message`。 |
| 启动游戏时把 key 传给子进程 | `launch` 复制环境变量后删除 `YAKUSHA_API_KEY` 与 `OPENAI_API_KEY` 再 spawn。 |
| 分享游戏目录 / 字典 / 导出文件 | 它们不含配置；配置在 `%APPDATA%`，不会被装进游戏目录。 |
| 备份/同步 `%APPDATA%` | 文件里没有 key，风险低于“把 key 写进文件”。 |
| 符号链接攻击配置文件 | 本地同用户场景，不把配置文件当安全边界；写入用临时文件 + rename。 |

明确不做的：不实现“配置加密”、不实现“便携模式把配置放游戏目录”、不实现
“按项目覆盖 provider/baseUrl”。加密一个不含密钥的文件没有意义；后两者都会把
配置变成可随游戏分发的攻击面。

## 8. 与后续版本（GUI / 项目级配置）的边界

本节冻结的是**边界与禁止项**；版本排期以 [dev/ENGINE-STRATEGY.md](dev/ENGINE-STRATEGY.md) §6.3 为准。

- **GUI（现排期 0.14）**：主进程用 Electron `safeStorage.encryptString()` 存 key（Windows 走 DPAPI），
  存在 `%APPDATA%\yakusha\credentials`（`YAKUSHA_CONFIG_DIR` 覆盖时随配置目录走，0.14 已交付：
  信封 `{schema:1, cipher:"safeStorage", data:<base64>}`，见 `gui/credentials.js`），只有用户勾选“记住密钥”才写；读不出来时提示重输，
  不回退到明文。CLI 仍不读这个文件，避免两套密钥来源打架。
- **项目级配置（未排期）**：只在有明确需求时做，且必须是字段白名单（例如 `maxLength`、
  术语表路径），**永远不允许** `apiKey` / `baseUrl` / `provider`。
- **不做**：`YAKUSHA_CONFIG` 指向任意文件、环境变量里放整份 JSON、注册表配置。
  这些都会扩大解析面，收益不足。

## 9. 验收清单

0.10.0 交付时逐条核过（`test/config.test.js` 15 条 + `test/provider-config.test.js` 9 条）；1.3.0 的 API 格式另由 `test/provider-api.test.js` 的 wire-format 用例、`test/config.test.js` 的 apiFormat 校验与 `test/gui-renderer.test.js` 的 Settings 用例覆盖：

- [x] `config set/get/list/unset` 在临时 `YAKUSHA_CONFIG_DIR` 下全绿；文件内容是 `schema` 在前的 2 空格缩进 LF。
- [x] `config set apiKey` 返回 `E_USAGE`，且临时目录里没有出现密钥字符串。
- [x] 真实调用缺 provider / model / key，或 `provider=compatible` 缺 `baseUrl` 时都是
      `E_CONFIG`（退出码 2），且没有发出网络请求；`--dry-run` / `--provider mock` /
      `--glossary-only` 在空配置下照常工作。
- [x] 文件损坏时：翻译仍能跑（warn）；`config list` 返回 `E_CONFIG`；`config set` 不覆盖。
- [x] 未知键在 `set` / `unset` 后仍保留。
- [x] 优先级测试：flag > env > file > default；`--dry-run` 不读配置。
- [x] `config list` 不回显 key，只报 `set` 与来源。
- [x] `launch` 的 child env 里没有 `YAKUSHA_API_KEY` / `OPENAI_API_KEY`（`test/launch.test.js` 用注入的 spawn 断言，含大小写变体）。
- [x] Windows CI（`windows-latest`，Node 22 / 24）通过；测试与实现里都没有 `chmod` 代码或断言。

可以使用 `node tools/remote-ocr-acceptance.mjs` 执行完整的离线验收。脚本会创建一次性 Kirikiri 归档，启动本机 mock OCR 服务，运行真实 `extract` 和 `translate --provider mock --translation-mode ocr`，然后检查普通文本字典、OCR sidecar、认证头、base64 图片请求、替换图安装回读、卸载回滚和原始 XP3 哈希不变。设置页的“检查连接”会发送一次一次性 1×1 PNG 请求，因此只应对可信的服务地址使用该操作。

远端 OCR 对网络超时和 HTTP 408、425、429、500、502、503、504 进行有限重试，默认最多 3 次，单次请求返回的 `attempts` 会写入 OCR 结果。服务返回 `Retry-After` 时会遵循该等待时间并设置上限。达到上限或遇到其他 HTTP 状态后，当前图片标记为失败，已经完成的纯文本翻译不会回滚。

OCR 结果数组区分 `review=automatic`（三态自动生成）、`required`（待审）和 `approved`（人工确认）。手动生成或选择图片仍须先确认所选记录。自动生成时检查图片尺寸、可见像素变化和三帧文字，不修改原始 XP3。
