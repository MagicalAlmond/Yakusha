# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html). `1.0.0` is the first annotated release tag; earlier versions are recorded by the commit milestone that bumped `package.json`, newest first.

## [Unreleased]

- 修复 `translate --max-length` 换行后丢失 Ren’Py 的 `[[`、`{{`、`%%` 和 Kirikiri 的 `[[` 转义，导致可见文字被误读为插值或标签的问题。

- 修复 Ren’Py 译文校验和词典审计把 `[[戻る]` 中的可见文字误认成占位符的问题。嵌套插值按完整表达式比对。

- 修复 Ren’Py 明文界面把纯插值、标签或符号误收为翻译词条的问题。含可见文字的界面标签仍保留原文和行号。

- 修复 Ren’Py 编译界面漏提 `[[戻]`、`{{Start}` 等带转义括号的文字，同时排除只有嵌套插值的词条。

- 修复 Ren’Py 明文脚本把 `b`、`br`、`rb` 前缀的字节串误收为翻译词条的问题。同名角色与引号之间有空格时仍提取对白。

- 修复 Ren’Py 编译界面漏提固定文本的问题。现在可识别 `r`、`f`、`fr` 和 `rf` 前缀，原始字符串保留反斜杠，带花括号的格式化模板仍跳过。

- 修复 Ren’Py 明文脚本误收 Python 格式化模板的问题。提取对白、旁白、菜单、角色名、翻译标记和界面文字时，跳过带花括号的 f 字符串，保留普通字符串中的 Ren’Py 标签和插值。支持 `fr` 和 `rf` 组合前缀，固定文本保留原始反斜杠。

- 修复 Ren’Py 明文脚本与编译界面中 `_("出発",)` 这类单参数翻译标记的漏提。现在参数末尾的逗号不会导致原文丢失。

- 修复 Ren’Py 明文脚本的菜单漏译。选项的 `if` 条件中含有字符串时，提取器会保留玩家看到的选项文字，避免把条件值误收为选项。

- Kirikiri 图片替换路径边界收紧：`image-overrides.json` 的 `replacement` 仅限游戏根目录内的普通图片文件（相对或绝对路径均可），按 realpath 复核并拒绝 `..` 逃逸、目录、符号链接/junction 与硬链接；登记、加载与安装均拦截越界路径且不读取或写入项目外内容。保留双哈希、尺寸、审核流程与旧无哈希配置兼容。见[限制说明](docs/limitations.md)。

- Kirikiri 已审核图片替换登记一致性：GUI 审核与自动 OCR 登记统一写入 `sourceSha256` / `replacementSha256`，安装时对带哈希的条目同时复核原图、替换图与归档路径歧义，源图因游戏更新变化或替换图被直接改动会停止并提示重新审核；旧的手写 `image-overrides.json` 无哈希条目保持兼容。见[限制说明](docs/limitations.md)与[命令说明](docs/commands.md)。

- MV/MZ `status` 与 `doctor` 的插件批准清单诊断统一：已安装运行时缺少 `RULES.pluginFields`（旧运行时）而词典已有已批准候选时，`status` 现在也给出 `needsReinstall: true` 与 `install again` 提示，不再与 `doctor` 的 `plugin-fields` 警告矛盾。见[命令说明](docs/commands.md)。

- Kirikiri 已审核图片替换的安装可追溯性：`yakusha/krkr-patch.json` 新增 `imageHash`（已交付替换图的路径与 SHA-256 摘要），`doctor`/`patchStatus` 在只改动已审核替换图、字典文本未变时也能报 `imagesStale` 并提示重装；旧清单无该字段时保持原文本过期逻辑。见[限制说明](docs/limitations.md)与[命令说明](docs/commands.md)。

- MV/MZ 第三方插件参数候选可发现性收口：`status`（含 GUI 状态摘要）输出 `plugins.js:<插件>:<字段>` 候选总数、已译/待译/已批准状态与重装提示；`doctor` 新增 `plugin-fields` 检查并强化 `popup-order`，诊断过期批准清单与旧运行时；`popupIndex` 覆盖保守候选以保证运行时先于目标插件加载。补强重复原文跨上下文、插件禁用/改名、字段重命名、双语输入与嵌套 JSON 排除测试。见[限制说明](docs/limitations.md)与[命令说明](docs/commands.md)。

- MV/MZ 已启用第三方插件参数的可见文本候选：按 `plugins.js:<插件>:<字段>` 提取保守筛选的日文/汉字单行纯文本，排除禁用插件、既有白名单重复、路径/URL、JSON/数组、控制符、占位符、数字/布尔/开关、内部字段及超限内容；安装时从已翻译词典条目生成显式 `plugin+field` 批准清单，运行时仅精确替换批准字段并复用 token 顺序校验，保留其他参数原值。嵌套 JSON 参数字符串除既有 QuestListMenu_v9 专用逻辑外仍明确排除。翻译新候选后需重新安装才能生效。见[限制说明](docs/limitations.md)。

- 产品范围收口（2026-12-26）：默认桌面首页与主流程只保留翻译主线（扫描、提取、翻译、校验、安装/卸载、本地双入口与原版共用存档、目录搬迁、更新、启动与快捷方式），撤下独立中文版、双向存档迁移、外部存档目录添加/管理/清除、手动备份/打开备份入口，仅保留只读的共用存档与首次安全备份说明。冻结的兼容能力（旧 schema 1/2 读取、既有备份格式、旧 GUI IPC/CLI 与引擎层显式接口）继续保留但默认界面不暴露；默认安装/重装/启动/快捷方式/更新/卸载不再读取或依赖 `yakusha/save-paths.json`，旧配置缺失、损坏或指向不存在目录时仍按游戏自身存档路径完成，且不删除、迁移或改写旧配置、备份与存档。见[存档兼容与默认界面](docs/gui.md#存档兼容与默认界面2026-12-26-范围校正)。

- 外部存档目录管理支持逐项上移、下移、移除和添加：已配置多个目录时首页显示「管理外部存档目录…」，每次操作立即校验并保存，失败时保留原列表与配置；目录选择取消保持静默，目录选择器失败时保留列表、解锁控件并在行内状态与提示条显示错误；关闭对话框后刷新首页状态，单目录/多目录 schema 兼容保持不变。见[外部存档目录说明](docs/gui.md#独立中文版与双向存档迁移)。（2026-12-26 已冻结为兼容维护，默认界面不再暴露）

- 五引擎外部存档目录扩展为每个游戏最多 8 个有序目录：首页可逐个添加并清除全部，备份按 `external/1/`、`external/2/` 等序号保存，迁移按添加顺序配对并支持多目录冲突覆盖与失败回滚。拒绝重复、相互包含、链接/硬链接和越界目录，单目录旧配置保持兼容。见[外部存档目录说明](docs/gui.md#独立中文版与双向存档迁移)。

- 桌面快捷方式卸载清理进一步收窄边界：默认只删除当前用户 Windows Desktop Known Folder 直接子层中的受管普通 `.lnk`，按最终目录路径处理重定向/OneDrive、中文与空格、长路径/8.3 短路径及大小写。清单中的桌面路径或环境变量不能改写默认桌面；桌面外、相邻前缀目录、子目录、junction/symlink、硬链接、路径遍历及字段不匹配项保留文件并按原规则更新清单。见[创建快捷方式说明](docs/gui.md#差分更新与桌面快捷方式)。

- 五引擎可在首页为单个游戏设置游戏目录外的外部存档目录，并纳入双入口备份、手动备份和双向存档迁移。只扫描该目录第一层的普通存档文件，拒绝链接、硬链接和目录包含；迁移要求两边配置一致，写入失败回滚。见[外部存档目录说明](docs/gui.md#独立中文版与双向存档迁移)。

- RGSS、Kirikiri 和 Ren’Py 的离线完整 ZIP 现可导出并离线应用差分更新包 `YakushaUpdate`。先校验旧载荷、游戏与数据版本，再更新补丁载荷与清单；本地双入口、旧载荷被改动、写入失败或路径异常时停止并回滚。见[差分更新说明](docs/gui.md#差分更新与桌面快捷方式)。

- RGSS、Kirikiri 和 Ren’Py 的离线完整 ZIP 也提供「创建桌面快捷方式.exe」。沿用 MV/MZ 约定，先校验游戏程序、补丁文件和中文启动器，再在桌面创建带游戏图标、空参数的中文入口；保留同名文件与目录，异常或版本不符时停止。见[快捷方式说明](docs/gui.md#差分更新与桌面快捷方式)。

- RGSS、Kirikiri、Ren’Py 支持识别游戏目录内的存档、首次设置双入口前自动备份和首页手动备份。VX 默认姓名按角色和原名匹配显示，保留存档原值与自定义名字。见[跨语言存档实测](docs/games.md#三引擎跨语言存档验收)。

- Windows RGSS、Kirikiri 和 Ren’Py 新增本地双入口及独立完整 ZIP。按引擎检查游戏和补丁版本，临时文件按记录和内容校验后清理。见[三引擎实测](docs/games.md#三引擎双入口验收)。

- Windows MV/MZ 支持从上一版完整补丁导出差分更新 ZIP，核对已安装版本后离线应用。支持在玩家首页、完整补丁及更新包中主动创建中文版桌面快捷方式。见[更新说明](docs/gui.md#差分更新与桌面快捷方式)。

- Windows MV/MZ 可从首页或 `export --format patch` 导出独立汉化 ZIP。玩家可离线启动中文版、共享原版存档、更新译文和卸载。支持校验游戏版本、备份已有存档和保护外部修改。见[操作说明](docs/gui.md#独立汉化补丁)。

- Windows MV/MZ 支持在当前游戏目录生成「启动中文版.exe」。原版与中文版共用存档，首次设置前备份已有本地存档，之后可在首页手动备份。支持单脚本 MV 和命令行 `install --dual`。
- 双入口下，旧存档中与数据库默认值一致的角色姓名、昵称和简介按当前语言显示。保留底层原值和不同于默认值的自定义姓名。

- 支持一类使用 `js/game.js` 和压缩数据库的 MV 1.6.1 游戏。增加英文识别、静态菜单提取、贴图标题命令的文字绘制和可回滚的 HTML 入口安装。实机复验见 [MV-I](docs/games.md#mv-i-单脚本封装)。
- 改进单脚本 MV 英文姓名框的同名合并和断点续译，保护字号、立绘编号和动态姓名。拒绝把英文对白缩减成纯标点。本地 Strata 遇到 502 时可拆小批次恢复，格式重试时用编号保护控制符。
- 英文翻译提示词、监控统计和词典校验按单词边界匹配术语，减少短人名命中其他英文单词的误报。

- MV、MZ 新增指定插件菜单和任务详情的提取与运行时替换。MZ 可翻译已识别的任务窗口标题。Sakura 单条多行插件文本错位时会在原重试上限内分段恢复。
- Ren’Py 新词典可选择日文语言包，支持静态对白和菜单。安装后仅在日文模式叠加译文。详见 [M8 预览版验收记录](docs/release-m8.md)。

- Kirikiri OCR 增加全部候选、仅菜单和仅审核三个范围。支持的日文三态 PNG 按钮可自动纠错、修复底图并生成中文替换图。保留人工结果，安装时复核原图与替换图。新增五种窗口截图的离线比对工具。

- 词典增加「场景对白」。按事件顺序对照前后句，筛选重复原文、称谓、自称和质量提示。MV、MZ 支持只修改一个对白位置、恢复通用译文和校验单处译文。RGSS 可以查看上下文和编辑通用译文。
- 翻译时在选定范围内按连续对白排序，结构化请求使用批内匿名说话人和场景编号。不同人名共用译名及可能省略的称谓仅提示复核。

- 首页首次翻译可在一次确认中选择旧版词典、检查复用数量和待译范围，并按需勾选校验后安装。补丁授权只对本次任务有效。结束后汇总术语、复用、恢复、校正和待处理项。
- 日文 RGSS VX 首译自动补入缺失的三个标准标题菜单标签，保留手动修改和已有术语。自动安装前重新检查游戏文本、词典和术语表，文件变化时停止安装。

- 增加离线翻译记忆和版本更新预览。可选择旧版词典，逐条排除匹配项，归档移除的文本，按版本变化筛选待译项。支持会话内撤销、词条来源和独立复用统计。
- 新增本机 Strata · Qwen4 预设，可用于主服务和备用补译。支持结构化输出、推理强度、缓存与推理 Token 统计。获取模型时提示常见的 Sakura/Strata 端口混用。
- Sakura 和 Strata 翻译已识别的 MV 道具与金钱提示时，在本地保留模板和数量字段，拒收方向相反或含义不明的动作。
- 新增本机 Sakura v1 日译中预设，可用于首次翻译、单条试译和备用补译。保留控制符与换行，遇到行号不匹配时拆批恢复，并在翻译监控中单列原因。
- 新增桌面翻译监控，支持按游戏和模型查看进度、用量、缓存覆盖率、异常、拆批恢复、质量与估算费用，比较同一基线任务并导出脱敏报告。
- 正文翻译完成后先保存词典，再扫描 OCR 图片，两个阶段独立计时。

- 主服务和备用服务可独立设置输出上限与推理强度。连接测试、单条试译和批量翻译使用对应参数。词典新增推理耗尽与网络异常筛选。
- 桌面端收到明确的推理预算耗尽诊断后自动缩小未完成的批次。命令行可添加 `--recover-truncated` 启用。普通 502、服务过滤、网络异常和余额不足均不会触发自动拆分。

- 词典补译会单独显示本次过滤、请求失败、截断和校验失败数量。可筛选上次请求失败的条目，确认后缩小批次重试。保留历史过滤标记，避免首页续译误发。

- RPG Maker MV 支持 `GetInformation` 的 6 项道具和金钱提示。翻译、保存和校验时检查变量及控制符，游戏启动时在内存中替换模板。旧项目请检查新增文本并重新安装补丁。
- 「词典 → 未译」支持按原因筛选、搜索和按范围补译。可在「设置 → 备用服务」中单独配置兼容服务，确认后再发送。备用密钥只在当前窗口使用，补译不触发图片 OCR。
- 新增「设置 → 翻译提示词」。支持编辑、保存和恢复默认的游戏本地化说明，普通文本、单条试译和 OCR 文字翻译共用。桌面日志隐藏提示词正文。
- 桌面端区分输出截断、服务过滤、请求失败和译文校验失败。明确截断时仅拆分未完成的文本，每个原始批次最多追加 8 次请求。
- 简体中文新译文可在本地校正繁简差异、单个说话人姓名框和能唯一对应的旧角色名。设置中的术语表支持撤销最近一次自动校正，保留本轮模型译文。
- 桌面校验与上下文审查同步检查自动提取的数据库译名，人工术语优先。服务明确过滤的批次单独计数，首页续译会跳过受影响的条目，支持直接查看未译文本并手动补译。
- Kirikiri 图片资源增加可选本地 Tesseract OCR 入口。识别结果只生成带坐标和置信度的待审查 JSON，不自动生成替换图，也不调用翻译 API。
- OCR 审核界面支持逐段离线修正，留空可移除装饰性误识别段，并记录 `approved` 状态。配置替换图时会复核 OCR 记录中的源文件 SHA-256 和图片尺寸，源资源变化或尺寸不匹配会阻止写入。
- OCR 翻译模式支持可配置的远端 JSON OCR 服务。设置页可填写服务地址，命令行支持 `--ocr-provider remote` 和 `--ocr-url`，密钥仅来自 `YAKUSHA_OCR_API_KEY` 或 `--ocr-api-key`，不会写入配置文件。远端结果仍保持人工审核状态，不会直接修改 XP3。
- 远端 OCR 连接检查会发送一次临时 1×1 PNG。网络超时和 408、425、429、500、502、503、504 会有限重试，结果记录 `attempts`，而图片替换验收会回读 `patch.xp3`、卸载并校验原始 XP3 哈希未变化。
- 远端 OCR 结果支持按图片逐条审核。审核通过并保留译文后，GUI 可用 Canvas 自动生成同尺寸 PNG，经过源哈希、尺寸和像素变化检查后写入图片替换配置，安装进入 `patch.xp3`，失败不会留下半成品。

- Kirikiri 新增离线图片资源清单与人工替换图交付。`images` 命令识别疑似菜单资产、尺寸和脚本引用，`yakusha/image-overrides.json` 中的审核后 PNG/BMP/JPEG/WebP 会随 `patch.xp3` 安全覆盖，原始 XP3 保持不变。
- Locale Emulator 可在设置中通过文件选择器配置 `LEProc.exe` 绝对路径。日语区域启动会优先使用该路径，并提供不启动游戏的可用性检查。
- `launch` 新增 `--locale-path`，真实区域验收工具支持 `--locale-path ... --run`，仍不修改系统区域设置。
- 区域验收工具现在会轮询真实游戏进程和可见窗口标题，并支持 `--rollback` 校验交付层移除、`doctor` 状态和原始 XP3/插件文件 SHA-256。
- 区域验收工具新增 `--visual`，对已配置 PNG 替换图执行无外部依赖的逐像素资产检查，报告尺寸、非透明覆盖率、变化比例和变化区域。窗口句柄检查与像素资产检查分开呈现，不把窗口出现误报为图片已显示。
- Kirikiri 真实窗口验收新增稳定渲染等待和 `PrintWindow` 截图。截图报告客户区非白像素比例与 `visualReady`，白屏会使验收失败，慢启动游戏可用 `--settle-ms` 调整等待时间。唯一的图片 basename 会同时写入 XP3 根目录别名，使只注册补丁根路径的 KAG 游戏也能看到替换图，同名冲突时安全跳过别名。
- OCR 审核窗口新增实时同尺寸替换预览，译文输入变化会重绘 Canvas，自动生成按钮保存的 PNG 与预览使用同一套绘制逻辑。新增 `tools/krkr-flow-acceptance.mjs`，使用 mock 翻译把扫描、提取、校验、安装、区域启动、窗口截图和回滚串成完整 Kirikiri 玩家流程验收。

- 安装前预览现在显示本地词典的交付统计、待翻译数量和术语变更提示。预览只读取本地词典与术语表，不调用翻译接口。
- 新增 `tools/region-acceptance.mjs`，可在真实隔离游戏副本上检查 `doctor`、已安装交付层和缺少 Locale Emulator 时的 `E_LOCALE` 路径，并可在明确传入 `--run` 时通过已安装的日语区域工具启动。

- Add offline P1 role cards and context review. Players can inspect canonical names, aliases, variants, first locations and grouped residual-language or glossary-drift findings, then jump to the affected dictionary entry without spending API credits.

- Fix the terminology scan dialog when a project contains source-name candidates. Alias and name candidates now render reliably before offline rename and undo workflows.

- Detect character aliases, honorific forms and repeated alternate Chinese spellings locally. Let players assign an alias to one canonical character and keep conflicting ownership explicit.

- Scan untranslated source lines for names, locations, database terms and frequent katakana. Use saved glossary entries in desktop translation and verification. Prioritize structured names within each approved translation run.
- Preview offline name changes against the original and translated lines, select individual updates, protect glossary terms and undo the latest change in the current session.
- Preserve literal Kirikiri speaker metadata from both name_set name and name_set text. Add the term verification warning and CLI verify --glossary support.

- Stop dispatching translation batches on HTTP 402, save partial results and explain how to resume after topping up or changing providers.

- Wait for startup configuration before accepting game scans. Reduce batch size on player-confirmed translation retries and preserve layout-only whitespace locally.
- Add editable Japanese VX title menu suggestions. Preserve glossary-only script labels through dictionary pruning and mark installed translations for reapplication after edits.
- Resolve KAG scenario overrides for registered search paths with unique script filenames. See the four real-game checks in [games.md](docs/games.md).

- Choose and remember the executable for games with multiple launchers. Improve launch feedback, prevent rapid duplicate starts and keep the primary action legible on hover.
- Strip the DeepSeek API key from the child environment when launching games.
- Exercise the installed MZ plugin in a disposable Windows test host, including first launch and replay from the library.

- Simplify DeepSeek setup and show unsaved changes and connection results beside the controls.
- Compare saved translations from My games with keyboard navigation and jump to the matching dictionary entry without overwriting a draft.

- Keep the top navigation stationary when switching pages or folding the sidebar. Restore scroll positions and support arrow keys, Home and End.
- Add a DeepSeek preset with endpoint-specific environment credentials. Distinguish saved settings from a successful probe and prevent duplicate connection tests.

- Start from My games with searchable favorites, local covers, theme switching and a guided path from game selection to play. Advanced commands and dictionary editing remain available.
- Review the destination and estimated translation size, limit the run by entry count, pause and resume, preview results and check the completed dictionary. Restore original game components while retaining translations.
- Recheck installation state for all five supported engines on reopen. A single AI suggestion now stays in the dictionary editor until saved.

- Browse every dictionary entry and verification finding with page controls. Filter findings by severity and type and jump directly to the affected entry.
- Mark entries for follow-up or approve a saved translation. Editing the translation invalidates approval.
- Select only the current page and confirm the number of translations to clear. A changed translation aborts the batch.
- Copy saved terms from recent projects or import JSON, CSV and TSV glossaries. Keep local terms by default or opt into replacing conflicts.

## [1.6.0] - 2026-11-30

### Added

- A translation quality workbench in the desktop window. Dictionary now shows All / Needs review / Translated / Flagged counts and filters, renders every entry for editing (source, target and context), supports row selection and a batch clear of selected translations, and marks entries that failed verify.
- A Verify problems panel on the Dictionary page: errors and warnings are summarized, problems are ordered error-first, and clicking one selects its dictionary entry. Starting a new scan clears the previous project's problem marks.
- A real Settings Glossary page backed by the project file `yakusha/glossary.json` (format `yakusha/glossary/1`): reload, save, import and export through native file dialogs, mine terms from the dictionary, and apply exact matches with `translate --glossary --glossary-only` (optionally overwriting existing translations).
- Test connection now performs one tiny generation request through the new `gui:test-provider` channel and shows the model reply and round trip; Fetch models remains the read-only `/models` listing.
- Native open/save dialogs (`gui:pick-file` → `pickOpenFile` / `pickSaveFile`), so Export and Import work without the unavailable `window.prompt` path. Import strategy is chosen in-page (only empty entries or overwrite).

### Changed

- The preload surface now exposes 25 APIs and the main process registers 19 IPC channels; the command table itself is unchanged.

### Fixed

- Dictionary entries now read `entry.text` and `entry.contexts`, so the target column and editor are no longer blank; every entry can be edited and saved, not only pending ones.
- The Glossary page shows the project-relative `yakusha/glossary.json` path instead of an absolute folder; a mock provider correctly reports Ready in the service status card.

### Unchanged

- The JSON envelope, exit codes, command table, error codes and every existing payload key are untouched. No new dependency. 1022 pass.

## [1.5.0] - 2026-11-29

### Added

- The desktop window now follows the COMPASS layout: a 72px top bar with Workspace / Dictionary / Settings destinations, a 248px contextual rail that changes with each page, and a 76px collapsed icon rail. Workspace is a single-step task card with a progress ring, a Route ahead card, and Project Compass / Last run / Why this step / Need a hand on the right.
- Dictionary is now a working table workspace: four statistic cards, term search, All terms / Needs review filters, a 40px table with source / target / context / status columns, and a right-hand detail panel. The existing dict-key / dict-text / dict-save editor remains as the pending-entry path.
- Settings is a dedicated page with the Service form on the left and a live Service status card on the right. Provider, API format, Base URL and Model feed the status card; Test connection performs one real read-only gui:list-models request and reports Provider, Endpoint, Last checked and Round trip.
- The page switch now resets the workspace scroll position, so opening Dictionary or Settings always starts at the page heading. tools/gui-acceptance.mjs captures every page and reports the page shots alongside the existing chain evidence.

### Changed

- Navigation moved from a four-item rail to the top bar (Workspace / Dictionary / Settings). Workflow remains the full Prepare, Translate, Deliver command page, reached from Route ahead and View all steps; the old #nav-workflow route stays available for the renderer contract.

### Unchanged

- The JSON envelope, exit codes, command table, error codes and every existing payload key are untouched. No new dependency. 1004 pass.

## [1.4.1] - 2026-11-19

### Fixed

- The collapsed icon rail now exposes accessible names for all four workspace buttons, the collapse toggle reports its expanded state, and keyboard focus is clearly visible on the dark rail.
- The Settings tabs now use tab semantics with arrow-key navigation, and the log panel is a proper modal dialog: it traps focus, closes on Escape or a backdrop click, and returns focus to the button that opened it.
- The stage band now reflects real progress: Prepare stays current until both scan and extract are done, Translate becomes current after extract and is only done after verify, and Deliver becomes current after verify and is only done after install.
- Overview now has a single primary action; the top-bar folder button becomes quiet when the task card already offers the same action, and the project path is shown once in the project card instead of being repeated in the top bar.
- The Settings service form is wider, the save/clear footer stays visible above the fold, and the model status is shown inline with the actions instead of as a floating line.
- The log moved from a floating dock that covered the workflow into a full-height right-hand drawer with a backdrop; the page behind it is dimmed and its scroll is locked while open.
- Muted text and focus colors were raised to meet contrast, the rail width now matches the documented 224px token, and long project paths truncate instead of breaking mid-character.

### Unchanged

- The JSON envelope, exit codes, command table, error codes and every existing payload key are untouched. No new dependency. 1004 pass.

## [1.4.0] - 2026-11-17

### Added

- The GUI is now available in English and Chinese. A language picker in the Settings header switches every static label and the dynamic project, task, stage, service, model, log and delivery text immediately, without restarting the app; the first launch follows the system language (Chinese on a Chinese system). The choice is stored in `localStorage` and restored on the next launch; the document language follows the selection.
- The translation dictionary (`gui/renderer/i18n.js`) is a plain classic script with matching English and Chinese key sets. Missing keys fall back to English and then to the key name, and a test checks that every static `data-i18n` attribute in `gui/renderer/index.html` has both translations.

### Unchanged

- The JSON envelope, exit codes, command table, error codes and every existing payload key are untouched. No new dependency. 1004 pass.

## [1.3.1] - 2026-11-17

### Fixed

- Dragging a game folder or game executable onto the window now drops reliably. The drop overlay is visual-only (`pointer-events: none`), nested dragenter / dragleave events are counted so the overlay cannot flicker, and the drop handler falls back to the `text/uri-list` path when `webUtils.getPathForFile` cannot resolve the File. A drop that carries no path now shows an explicit message instead of doing nothing. A native OLE drag from a helper window into the packaged 1.3.1 build imported both a game folder and a game executable.
- The drop overlay copy now says "Drop a game folder or game exe", matching the behaviour added in 1.1.0.

### Unchanged

- The JSON envelope, exit codes, command table, error codes and every existing payload key are untouched. No new dependency. 998 pass.

## [1.3.0] - 2026-11-16

### Added

- The GUI is now a four-page workbench: Overview / Workflow / Dictionary / Settings live behind a two-layer rail (Workspace and Recent games) that collapses to a 76px icon strip and remembers the choice across restarts.
- Settings is split into Service / Credentials / Translation / Glossary tabs. The Service form drives provider / API format / base URL / model through `config list/get/set/unset`, with `Load current`, `Save service` and `Clear service`; `Fetch models` is a read-only `gui:list-models` channel that queries `GET <baseUrl>/models` and fills the model field.
- `config` now accepts `apiFormat` (`chat-completions` by default, or `responses`); `translate` accepts `--api-format` and `YAKUSHA_API_FORMAT`. The provider sends and parses the matching wire format: `choices[0].message.content` for chat completions, `output_text` (falling back to `output[].content[].text`) for responses.
- The GUI has a bottom Log dock backed by `gui:log-tail` (last 200 lines / 256 KiB) with Refresh / Open file… / Close.
- RGSS project cards offer `Launch original` and `Launch translated`; translated launch is enabled when the injector is installed and the dictionary has translations.
- `tools/gui-acceptance.mjs` checks the rail collapse, four pages, Settings tabs and Log dock in a real Electron window.

### Unchanged

- The JSON envelope, exit codes, command table, error codes and every existing payload key are untouched. No new dependency. 996 pass.

## [1.2.0] - 2026-11-16

### Added

- The GUI now uses a Calm Workbench layout: a 224px dark navigation rail, project card, Prepare → Translate → Deliver stage band, Current task, Last run and Project health. The stage band reports Done / Now / Later and the primary action advances pick → scan → extract → translate → verify → install → launch from the same UI state.
- Settings can now configure the translation service without editing a file: provider / model / base URL are read with `config list`, saved with `config set` (empty fields are skipped), and cleared with `config unset`. When no provider is configured, Translate and Verify surface the existing `E_CONFIG` service banner and focus the form.
- `tools/gui-acceptance.mjs` now checks the initial and post-scan stage band and exercises the Settings form in the real Electron window; its overview and settings screenshots are saved with the acceptance summary.

### Unchanged

- The JSON envelope, exit codes, command table, error codes and every payload key are untouched. No new dependency. 972 pass.

## [1.1.0] - 2026-11-15

### Added

- The GUI project card now separates the path the user chose from the project root that `scan` resolved. A new `gui:resolve-input` IPC channel stats the input without reading it: a file resolves to its containing folder, a directory stays as-is, and a missing path is reported as such. The first line shows `Selected file:` / `Selected folder:` / `Selected path:`; the second shows `Project root: …`. Recent projects remember both the original input and the path to re-scan.
- Dropping a game executable onto the window now scans its folder automatically instead of failing with `E_NOT_PROJECT`; the drop overlay says `Drop a game folder or game exe`. Folder drops and the folder picker keep the same behaviour.

### Unchanged

- The JSON envelope, exit codes, command table, error codes and every payload key are untouched. No new dependency. 967 pass.

## [1.0.1] - 2026-11-15

### Fixed

- Double-clicking `Yakusha.exe` on Windows 11 builds where the Chromium sandbox dies at startup (`0x80000003` / `STATUS_BREAKPOINT`) now opens the GUI. `Yakusha.exe` is a small native launcher: it first starts the unchanged Electron runtime with the normal sandbox, and only retries `yakusha-runtime.exe --no-sandbox` when the child exits with `0x80000003` or `0xC0000005`. The portable layout is now `Yakusha.exe` + `yakusha-runtime.exe`; `build-info.json` records `executable` / `runtime` / `launcher`, and `--verify` checks both PE Subsystem=2. No new dependency. 964 pass.

## [1.0.0] - 2026-11-15

First stable release.

### Added

- Stable Windows x64 portable build: `Yakusha.exe` plus `resources/app`, `build-info.json` and a per-file `SHA256SUMS`, assembled by `node tools/portable.mjs` and re-checked by `--verify`. The build is unsigned and distributed through GitHub Releases as `yakusha-1.0.0-win-x64.zip` with a separate `SHA256SUMS`.
- Five engines are covered end to end: RPG Maker MZ / MV (plugin), Ren'Py (translation file), RPG Maker XP / VX / VX Ace (native injector) and Kirikiri (patch archive). Each engine has L4 runtime evidence in `docs/evidence.md`; `docs/engines.json` is the single source of truth for the capability matrix.
- `docs/manual-acceptance.md` records the remaining human checks and the 2026-11-15 release decisions: five engines only, GitHub Releases, unsigned.

### Unchanged

- The JSON envelope, exit codes, command table, error codes and every payload key are untouched since 0.10. No new dependency. 963 pass.

## [0.84.0] - 2026-11-15

### Added

- Ren'Py screen text: `src/engines/renpy/rpyc.js` now walks the compiled screen AST (`node.node`, `node.screen`, `node.children`, `node.entries`) and collects the first literal of `text` / `textbutton` / `label`, plus explicitly marked `_()` literals inside plugin-defined displayables. `src/engines/renpy/pickle.js` keeps `NEWOBJ` / `NEWOBJ_EX` constructor arguments and `PyExpr.value`, which is what made screen strings reachable.
- The commercial RPA-3.0 sample's quick menu (Back / Auto / Skip / Hide / Menu) now enters the dictionary; the 2026-11-15 runtime capture shows the mock `译:` prefix on those labels.
- `docs/manual-acceptance.md` records the 2026-11-15 release decisions: 1.0 ships the five current engines and uses GitHub Releases, still unsigned; `docs/release.md` §5 defines the archive name and `SHA256SUMS` placement.

### Fixed

- `uninstall` now removes both `game/yakusha_translation.rpy` and the compiled twin `game/yakusha_translation.rpyc` that Ren'Py writes after a run; `extract` skips both generated files so a previous install is never scanned back as game text.

### Unchanged

- The JSON envelope, exit codes, command table, error codes and every payload key are untouched. No new dependency. 963 pass.

## [0.83.0] - 2026-11-15

### Added

- Ren'Py packaged games: `src/engines/renpy/rpa.js` reads RPA-3.x / 4.x archives (zlib pickle index, 3.x offset / length XOR key, multi-segment entries with inline prefixes) without unpacking to disk. `detect`, `scan` and `extract` now accept `.rpa` and decode archived `.rpyc` files through the existing compiled-script path; a loose `.rpy` still wins over an archived copy with the same stem.
- One commercial Ren'Py game packaged as RPA-3.0 (245 `.rpyc`, 43,860 unique strings) completed the L4 walkthrough: `scan` → `extract` → `translate` (`mock`) → `verify --source-lang en` → `install` → `launch` with the mock `译:` prefix visible in a dialogue box → `uninstall`, leaving the original `.rpa` byte-identical. `docs/evidence.md`, `docs/games.md`, `docs/engines.json`, `docs/engines.md` and `docs/manual-acceptance.md` record the result.

### Unchanged

- The JSON envelope, exit codes, command table, error codes and every payload key are untouched. No new dependency. 958 pass.

## [0.82.0] - 2026-11-15

### Added

- RGSS XP (RGSS1) and VX (RGSS2) now have real-game L4 baselines alongside VX Ace: one commercial game each completed `scan` → `extract` → `translate` (`mock`) → `verify` → `install` → `launch`. XP and VX both show the mock `译:` prefix in their message windows; VX's hook log records `drawn: 译` and `drawn: :`, and a 2026-11-15 runtime capture confirms the same prefix. `docs/evidence.md`, `docs/games.md`, `docs/engines.json`, `docs/limitations.md` and `docs/manual-acceptance.md` record the new coverage; adapter `versions.tested` is now `["1","2","3"]`.

### Fixed

- `Game.ini` decoding now classifies bytes as strict UTF-8 first, then Shift_JIS when the text contains kana or names an `rgssNNNj.dll` runtime, then GBK; a Japanese title without kana is no longer mis-decoded as GBK.
- RGSS1 message windows no longer collapse on translated text: `bootstrap.rb` switches a common Gothic / Arial default font to `Microsoft YaHei UI` when a dictionary is present and adds a `Bitmap#text_size` fallback for zero-width rects, avoiding `Bitmap.new(0,16)` and `Window_Message` `TypeError`.

### Unchanged

- The JSON envelope, exit codes, command table, error codes and every payload key are untouched. No new dependency. 953 pass.

## [0.81.0] - 2026-11-13

### Added

- `docs/manual-acceptance.md` lists the release gates that cannot be automated in this repository: a real Ren'Py commercial-game L4 walkthrough, RGSS XP/VX real-game baselines, the code-signing and hosting decision, and the final 1.0 engine list. `README.md` and `docs/evidence.md` link to it.
- The GUI and README now disclose that portable builds are unsigned: the sidebar and Settings explain the SmartScreen warning, tell users to verify `SHA256SUMS` first, and state that a checksum proves integrity but not publisher identity.
- `test/rgss-extract.test.js` covers RGSS XP (`rxdata`) and VX (`rvdata`) projects against the same string baseline as VX Ace.

### Changed

- `docs/games.md:92` corrects "ten verification kinds" to "eleven"; `docs/games.md:226-230` replaces the old "headless cannot open a window" conclusion with the 0.77 real-machine result. `docs/evidence.md` narrows the RGSS gap to "real games are VX Ace only; XP/VX have synthetic fixtures only".
- `docs/gui.md` records the 24 renderer tests and the unsigned-build disclosure.

### Unchanged

- The JSON envelope, exit codes, command table and every payload key are untouched. No new dependency. 951 pass.

## [0.80.0] - 2026-11-13

### Added

- The GUI now remembers recent projects: a successful scan stores up to five roots (deduplicated by path, newest first) in `localStorage` and shows them as one-click chips under the current project; a failed scan never writes one.
- The window and taskbar now use `gui/assets/app-icon.ico` (a 256x256 PNG inside an ICO container generated from the same orange "Y" mark as the renderer).
- Window size, position and maximized state persist in `window-state.json` inside the Electron profile folder; a corrupt or unwritable file falls back to the default 1180x820 window instead of blocking startup.
- Portable builds now check the PE optional-header Subsystem of `Yakusha.exe`: build refuses an Electron distribution whose executable would open a console window, `--verify` repeats the check, and `build-info.json` records `subsystem: "windows-gui"`.

### Changed

- `docs/gui.md` records the 0.80 desktop acceptance items and the updated renderer/main test counts; `docs/release.md` documents the PE subsystem check.

### Unchanged

- The JSON envelope, exit codes, command table and every payload key are untouched. No new dependency. 949 pass.

## [0.79.0] - 2026-11-13

### Added

- A portable Windows x64 bundle is now a first-class build artefact. `tools/portable.mjs` (with `tools/portable-lib.mjs`) assembles `dist/yakusha-<version>-win-x64/` from the local Electron distribution and `native/prebuilt`: `Yakusha.exe`, `resources/app/`, `build-info.json`, `SHA256SUMS`, README and LICENSE. It refuses a non-empty output directory unless `--force` proves the directory belongs to this tool, and it never modifies the inputs.
- `tools/portable.mjs --verify <dir>` re-hashes every file and rejects a missing, extra or modified file, a changed `resources/app/package.json`, or a malformed `SHA256SUMS`; `--json` exposes the same result to scripts.
- `tools/gui-acceptance.mjs --exe <Yakusha.exe>` runs the same five real-window chains (MZ, MV, Ren'Py, RGSS, Kirikiri) against a portable bundle, so the "double-click the exe" acceptance is repeatable rather than manual guesswork. The 0.79 build (163 files / 307,921,513 bytes, unsigned) passed all five chains on 2026-11-12.
- `docs/release.md` documents the build, layout, verification, acceptance, signing stance (`signed: false`, per the 2026-11-07 decision), manual-update policy and troubleshooting. `dist/` is gitignored.

### Changed

- The GUI packaging section now states the measured unpacked size (about 308 MB) instead of the earlier 120–180 MB estimate, and links the portable build and acceptance instructions.
- The 1.0 release gate is split into a checked portable-build item and an open hosting decision; the signing decision is recorded as "not signed".

### Unchanged

- The JSON envelope, exit codes and every payload key are untouched. No new dependency. 941 pass.

## [0.78.0] - 2026-11-13

### Added

- The GUI now shows the delivery layer for the scanned engine as a card: `L4-plugin` (plugin), `L4-resource` (translation resource), `L4-inject` (native components), `L4-patch` (overlay archive) or `L3-only` (no delivery layer). The copy lives in `gui/renderer/delivery.js` and is driven by `capabilities.runtime`; each tier states what install writes, what uninstall does, and the remaining risk (for example backup drift or unsigned components).
- `tools/gui-acceptance.mjs` drives the actual Electron window through CDP for a real-click walkthrough: scan → extract → translate → verify → install → uninstall → doctor across MZ, MV, Ren'Py, RGSS and Kirikiri. It asserts the delivery card, the install artefacts, and byte-for-byte restoration of `js/plugins.js` (plugin) and the original `data.xp3` (patch), and writes screenshots under `.dsh-scratch/`.

### Fixed

- The GUI design document's delivery table now includes the `L4-patch` row, and the three open 0.14 acceptance items are recorded as verified through the real-window walkthrough.

### Unchanged

- The JSON envelope, exit codes and every payload key are untouched. No new dependency. 934 pass.

## [0.77.0] - 2026-11-13

### Added

- `docs/evidence.md` adds a delivery-layer evidence ledger for all five engines across the seven capabilities (`extract`, `export`, `runtime`, `launch`, `debuggable`, `attach`, `liveReload`) plus an end-to-end row per engine. Every cell records one of four evidence levels — L1 detect, L2 read, L3 static delivery, L4 runtime — with a repository pointer or an anonymized external acceptance date, and the remaining gap.
- `docs/engines.json` is the single source of truth for engine capabilities and the documentation matrix; `test/engines-json.test.js` cross-checks its schema, registry order, capability set and every cell in `docs/games.md`.

### Fixed

- KiriKiri runtime acceptance now covers a real commercial game end to end: `install` writes `patch2.xp3` alongside an existing `patch.xp3`, the game shows translated dialogue at startup, and `uninstall` removes only that archive while the original archives and executable keep their bytes.
- `docs/games.md` and `docs/limitations.md` are aligned with the 0.77 runtime findings; the earlier "headless cannot open a window" conclusion is explicitly marked as superseded.

### Unchanged

- The JSON envelope, exit codes and every payload key are untouched. No new dependency. 932 pass.

## [0.76.0] - 2026-11-12

### Added

- `tools/corpus.mjs` is a batch regression harness driven by an external JSON manifest (the manifest stays outside the repository). It scans real game directories read-only by default; `--deep` builds a thin hard-link mirror so `extract`, `translate`, `verify` and `install` never touch the real game directory.
- `docs/games.md` documents a compatibility matrix for the five engines across seven capabilities — detect, scan / extract, translate, verify, install delivery, launch and doctor — plus a batch-regression section describing how to run the corpus.

### Fixed

- MZ/MV project-root discovery now walks junction and symbolic-link directories; 7 of the 22 corpus games were previously unreadable through links.
- `scan` now ends with outcome `findings` and exit 1 when every data file was rejected, instead of silently exiting 0.
- The encrypted XP3 index diagnostic now names the detected scheme (for example `Hxv4`).

### Unchanged

- The JSON envelope, exit codes and every payload key are untouched. No new dependency. 927 pass.

## [0.75.0] - 2026-11-12

### Added

- **English source text is a first-class language pair.** `--source-lang en` on `translate`, `verify`, `speaker` and `doctor` switches the prompt's source-language name and the validator/verifier to the English-to-Chinese pair: leftover Latin words are reported as kind `source` ("English text left in the translation") and an echoed target as "target is identical to an English source". `ja` stays the default and its profile object is returned unchanged, so the Japanese path is byte-identical to 0.74.
- `src/languages/index.js` is the source-language registry (`ja`, `en`), `src/languages/traditional.js` holds the traditional-Chinese audit set both pairs share, and `src/engines/language-pair.js` composes a profile with a source language through `sourceProfile()`.
- The GUI Settings panel gained a source-language selector (Japanese / English). Translate and Verify always send `--source-lang` explicitly, defaulting to `ja`; every other command ignores the selector.

### Changed

- **Engine profiles no longer assume a Japanese source.** Each profile declares its `slots` and `prompt.task(targetLang, sourceName)`, and the language pair supplies `validate` and `verify`. The pipeline gained no source-language branch: `verifyDictionary` and `translateDictionary` resolve `sourceProfile(profile, sourceLanguage)` once at their entry point.
- `--source-lang` rejects anything but `ja` / `en` with `E_USAGE` (`--source-lang must be one of: ja, en, not <value>`, exit 2); the other commands report it as an unknown option.
- The `doctor` line "some lines will stay Japanese" follows the source language and reads "some lines will stay English" for `en`.
- English residue is a `source` warning, so it does not fail the default `--fail-on error` gate; use `--fail-on warning` to gate on it.

### Fixed

- `verify` resolves the residual pattern through `residual`, then `checks.kana`, then the built-in kana table, so a profile that only declares `verify.kana` keeps its behaviour.

### Unchanged

- Envelope, exit codes, the 14 commands, all 13 error codes and every payload key are untouched: `--source-lang` is an option, not a payload field. No new dependency. 884 pass.
## [0.74.0] - 2026-11-12

### Added

- **Kirikiri games get a delivery layer.** `install` now writes a `data/patch.xp3` override archive plus a `yakusha/krkr-patch.json` manifest; `uninstall` removes exactly those two files. KiriKiri loads `data.xp3`, then `patch.xp3`, then `patch2.xp3`, with later archives overriding files of the same name, so the game's own archive is never modified. The archive contains only `.ks` files that have translated lines; each rewritten line is matched through the `archive.xp3:path/file.ks:line` locator recorded at extraction time and its source text is verified before writing.
- `scan` reports `capabilities.runtime: "patch"` for Kirikiri, so capability-aware clients enable install and uninstall for the engine.
- `install` payload gains an optional `patch` object: `{path, archive, entries, files, created, changed, skipped, dryRun?}`. `uninstall` gains `{path, archive, entries, dryRun?}`. Both are additive keys.
- Verified the writer on a copy of a real commercial XP3 archive: the generated patch archive passes adler-32, the rewritten line reads back, the source `data.xp3` SHA-256 is unchanged before and after install, and uninstall restores the original file set.

### Changed

- `install` on Kirikiri requires a dictionary with translated entries and reports `E_NO_DICTIONARY` otherwise. `install --embed` is a usage error on this engine because the patch archive already contains the translations.
- `doctor` now checks the patch layer through `patchStatus()`: `install` / `runtime` report `info` before install, `ok` after install, `warn` when the dictionary changed since install, and `fail` when the manifest exists but the archive is missing. KRKR diagnostics use the adapter-supplied `xp3 archives` label instead of `data/`.
- `extract` skips the patch archive that Yakusha itself installed, so a later extraction does not pick up its own translated output.

### Fixed

- The uninstalled patch runtime line no longer reads `the game loads null at startup once installed`.

### Unchanged

- Envelope, exit codes, the 14 commands, all 13 error codes and the dictionary format (`yakusha/1`) are untouched. `E_NOT_IMPLEMENTED` now has no CLI trigger path; only the library-level `attach` still returns it. No new dependency. 865 pass.
## [0.73.0] - 2026-11-09

### Changed

- **Engine adapters now have a pure contract and engine-specific implementations.** `src/engines/contract.js` holds the shared capability, detect and not-implemented helpers without importing an engine; RPG Maker detection, scan, extraction, install and diagnostics moved to `src/engines/rm/base.js` and `src/engines/rm/diagnostics.js`. MZ/MV and the Ren'Py/RGSS/Kirikiri adapters no longer import a module that also carries another engine's filesystem logic. `src/engines/adapter.js` stays as a compatibility re-export for deep imports.
- **`doctor` is engine-neutral.** The generic checks live in `src/services/doctor.js`, and each adapter supplies its own diagnostics facts. `src/core/doctor.js` remains a facade for the old import path and injects RPG Maker diagnostics when called directly, so existing callers keep their behaviour.
- **Profiles are composed from an engine grammar and a language pair.** `src/languages/ja.js` owns Japanese-source detection, the traditional-Chinese audit set and the `japaneseToChinese` validator/verifier composition; `src/languages/en.js` owns English-source detection. The four engine profiles now only declare their grammar and prompt; the duplicated kana and traditional tables are gone.
- **Every GUI command runs on a worker thread.** `gui/worker-host.js` starts `gui/worker.js` for each command and relays progress, warnings, results and cancellation; `gui/main.js` keeps the window and IPC only. The command whitelist moved to `gui/commands.js`. All commands now share the single-flight guard (one at a time), not just translate; the envelope and renderer contract are unchanged.
- **The native prebuilt package is verified before packing.** `native/verify.mjs` checks `manifest.json` (`schema: 1`), the exact file set, SHA-256 digests and path safety; `prepack` runs it, and the native CI job also asserts `npm pack --dry-run` contains `native/prebuilt/*` and `gui/main.js`.

### Added

- `test/native-package.test.js` (13 cases) and `test/gui-worker.test.js` (4 cases).

### Unchanged

- No CLI or contract change: envelope, exit codes, the 14 commands, all 13 error codes, the dictionary format (`yakusha/1`) and every payload key are untouched. No new dependency. 856 pass.

## [0.72.0] - 2026-11-08

### Added

- **Every action in the window now reports itself with a toast.** Clicking Scan, Extract, Translate, Install or any other command shows a busy toast immediately, then replaces it with one line of result: a green success with the engine and the key number (for a scan, the file and string counts), an amber warning when the command finished with findings, or a red error with the sanitized message. Up to four toasts stack in the bottom-right corner; successes fade after 4.2 seconds, failures stay 8 seconds and can be dismissed. The page no longer makes the user scroll to the bottom to find out whether a button did anything.
- **The detailed run log moved to a JSONL file.** Every command appends `run.start` (command, arguments, flags with `api-key` / `token` / `secret` / `authorization` redacted), each `run.warning` and the final `run.result` with its duration and complete envelope to `%APPDATA%\\yakusha\\logs\\gui.log` (or `<YAKUSHA_CONFIG_DIR>\\logs\\gui.log`). Logging is best effort: a missing profile folder or a full disk never turns a command result into a GUI failure. An `Open log file…` button in Settings opens the file, creating it if the session has not logged anything yet.
- GUI contract tests: `test/gui-main.test.js` grew to 20 cases (secret redaction, `gui:log-path`, `gui:open-log`) and `test/gui-renderer.test.js` to 17 (busy / success / warning / error toasts, one toast per command, dismissal).

### Changed

- **The GUI was rebuilt around the actual workflow instead of a wall of buttons.** A dark sidebar anchors five sections (Overview, Workflow, Dictionary, Settings, Log); the main column shows the current project, then three numbered stages — Prepare (Scan, Extract, Status), Translate (Translate, Verify) and Deliver (Install, Launch, Uninstall) — with Doctor, Speaker fix, Mine terms and Export JSON in an inspector strip. Every existing element id and all twelve `data-cmd` buttons are unchanged, so the handler seam, capability gating and keyboard behaviour keep working; the window opens at 1180×820 with a 980×700 minimum.
- The old Activity and Raw response panels are gone from the window; their content now lives in the log file rather than in a scrolling pane.

### Unchanged

- No CLI or core change: envelope, exit codes, the 14 commands, all 13 error codes, the dictionary format (`yakusha/1`) and every payload key are untouched. No new dependency; the GUI still runs only as an Electron dev shell. 839 pass.

## [0.71.0] - 2026-11-07

### Changed

- **`install` now picks the delivery layer from the engine instead of asking for a flag.** Every engine has exactly one way to deliver translations, yet RGSS alone required `install --native`; a plain `install` was a usage error. The CLI now passes `native: true` to the RGSS adapter automatically, so `yakusha install <game>` installs the injector components, `dictionary.txt` and `manifest.json` like `install --native` always did. `--native` stays accepted as a compatibility alias for scripts written between 0.18 and 0.70; on any other engine it is still `E_USAGE`, and RGSS now rejects `--embed` with `install --embed cannot be used with RGSS: the injector reads dictionary.txt at run time`.
- The GUI no longer appends `--native` for `capabilities.runtime === "inject"`: its install and uninstall buttons run the same command as every other engine.
- Reinstall hints are engine-neutral: `doctor` and the native component checks now say `yakusha install <game>` instead of `yakusha install --native "<game>"`.

### Unchanged

- No breaking changes: envelope, exit codes, command table, all 13 error codes, the dictionary format (`yakusha/1`) and the install payload keys are untouched (the optional `native` object is still there). 844 pass.

## [0.70.0] - 2026-11-07

### Added

- **`YAKUSHA_DRAW_TRACE=1` shows which strings actually reach the draw hook.** The 0.69 hook can only translate what the engine hands to `Bitmap#draw_text`; a game that paints text through its own bitmap font never calls it, and until now that looked exactly like a hook that failed to install. Set the variable before `yakusha launch` and the bootstrap writes the first 50 distinct strings it sees to `rgss-hook.log` as `drawn: ...` lines. Off by default; when unset the hook does no extra work and the log is unchanged.
- `test/rgss-native-source.test.js`: a seventh assertion — the trace is opt-in (`ENV["YAKUSHA_DRAW_TRACE"] == "1"`), capped at 50 distinct strings, and called before the dictionary lookup so untranslated strings are visible too.

### Changed

- A second real VX Ace sample (`RGSS301.dll`, 2.0 GB `Game.rgss3a`, 320 data files) ran the full path: `bootstrap ready`, `dictionary loaded`, `draw_text hook installed`, `vocab patched: 3 constants`, `System.rvdata2 +9`, `Skills.rvdata2 +1`, and the archive hash unchanged. Its title screen and menus are painted with a bitmap font, so the hook sees only `00:00` and `e` there; that boundary is now written down in `docs/engines.md` §7.7 and `docs/limitations.md`.

### Unchanged

- No breaking changes: envelope, exit codes, all 13 error codes, the dictionary format (`yakusha/1`) and the CLI surface are untouched. 844 pass.

## [0.69.0] - 2026-11-07

### Added

- **Text a script draws at runtime is translated.** Some labels never reach the dictionary through `extract`: they are assembled while the window is drawn, out of constants that live in `Data/Scripts.rvdata2` — a file the extractor deliberately does not read, because rewriting script source breaks the code. `bootstrap.rb` now aliases `Bitmap#draw_text` and runs every string through the dictionary before the original method draws it. A miss falls back to exactly one shape, `prefix + spaces + digits` (`/\A(.*?)([ ]*)([0-9]+)\z/`), so one `ファイル → 存档` row renders `存档 1` through `存档 30`; the first translated string is logged once so a run can be told apart from a silent no-op.
- **`translate --glossary-only` seeds entries the dictionary does not have yet.** The glossary was only ever applied to keys that `extract` had already produced, so a key no data file contains — precisely the script-drawn labels above — could never be translated at all. It now creates those entries (counted as `seeded` in the payload and shown as `seeded    : N new entries the extractor never saw, taken from --glossary`), after the same validators: a translation that breaks control codes or slots is reported in `rejected` and never written. `addEntry()` in `src/core/dict.js` is the shared writer, and it defines keys with `Object.defineProperty` so a key like `__proto__` cannot reach the prototype.
- `test/rgss-native-source.test.js`: a sixth assertion over the bootstrap — the draw hook is installed before `bootstrap ready`, it uses `alias_method`, and the numeric-suffix rule stays in place.

### Unchanged

- No breaking changes: envelope, exit codes, all 13 error codes, the dictionary format (`yakusha/1`) and the CLI surface are untouched. `seeded` is a new payload key, ignored by older consumers. 843 pass.

## [0.68.0] - 2026-11-07

### Fixed

- **`launch` failed with `the native injector failed: the hook DLL could not be loaded into the game`** with every component installed and intact. Windows resolves a DLL's own imports through the *application* directory (the game folder), not through the folder of the DLL being loaded, so `libunwind.dll` sitting next to `yakusha_rgss_hook.dll` was never found and `LoadLibraryW` returned `ERROR_MOD_NOT_FOUND`. The injector now calls `SetDllDirectoryW` with the hook folder inside the game process before loading the DLL, and the error message names the file that has to sit next to it.
- A failed injection left the game running suspended: `Game.exe` is created with `CREATE_SUSPENDED`, and the injector exited on the first error without terminating it. Every failure after the process exists now terminates it first.
- **The runtime bootstrap never ran.** `RGSSEval` hands the source over as `ASCII-8BIT`, so the injected root path was `ASCII-8BIT` as well, and `File.exist?` / `File.open` on a path containing Japanese characters raised `Encoding::UndefinedConversionError` — Ruby converts the path to UTF-8 and those bytes are not ASCII. The bootstrap now re-tags the path as UTF-8 before its first `File` call. The same file also used method-level `rescue`, which is Ruby 2.5+ syntax: the embedded interpreters are Ruby 1.8 (XP, VX) and 1.9.2 (VX Ace), so the whole file was a syntax error that `RGSSEval` reports only as `0`.
- Menu labels stored as `Vocab` constants (the VX Ace shape) are translated too; until now only zero-argument `Vocab` methods (the VX / XP shape) were rewritten.

### Added

- `test/rgss-native-source.test.js`: five assertions over the two native sources — the UTF-8 re-tag comes before any `File` call, `bootstrap.rb` stays inside Ruby 1.8 / 1.9 syntax, `bootstrap ready` is the last statement, `SetDllDirectoryW` runs before `LoadLibraryW`, and a failed injection terminates the game. Both files run where nothing can report a mistake, so the rules are asserted instead of only documented.

### Unchanged

- No breaking changes: envelope, exit codes, payload keys, all 13 error codes, the dictionary format (`yakusha/1`) and the CLI surface are untouched. 840 pass.

## [0.67.0] - 2026-11-07

### Fixed

- The GUI could not start at all where the machine confines a program to the folder its image lives in (an application sandbox, or a security product that contains programs living in a data folder). Electron keeps its Chromium profile — and the single-instance lock inside it — under `%APPDATA%\<name>`, and that write is refused there, so `requestSingleInstanceLock()` returned false and no window appeared. `--user-data-dir` did not help: the confinement follows the executable's path, not the folder the profile was pointed at. `gui/main.js` now probes the profile folder before taking the lock and falls back to `.yakusha-gui-profile` next to the app, so the window opens with only the flags that environment requires for Chromium's own sandbox (`--no-sandbox` in the case measured).

### Added

- `gui/profile.js`: `canWriteDir(dir)` (create + write probe + delete) and `resolveProfileDir({requested, userData, appDir, env, probe})`, which picks the first writable folder in the order `--user-data-dir` → Electron's default → a folder next to the app, and reports `{dir, source, fellBack, tried}`. It imports nothing from Electron, so the choice is unit-testable.
- `YAKUSHA_GUI_PROFILE` overrides where the fallback profile folder goes.
- `docs/gui.md` §10 gained the failure shape where the program itself is confined to the folder it lives in, with the two ways out (run Electron from outside the project folder, or point `YAKUSHA_GUI_PROFILE` at a writable folder).

### Unchanged

- No breaking changes: the envelope, exit codes, command table, all 13 error codes, the dictionary format (`yakusha/1`) and every CLI command are untouched. The GUI profile folder is not part of any contract.

## [0.66.0] - 2026-11-07

### Fixed

- The lock-failure message named `app.getPath("userData")` even when the user had passed `--user-data-dir`. That switch moves the Chromium profile but leaves `app.getPath("userData")` untouched, so the box could point at a folder that was not the one that failed. The message now prefers the switch value and falls back to `userData`.

### Added

- `docs/gui.md` §10 has a fifth failure shape: the shell prints nothing at all and the terminal returns to the prompt. That is Chromium failing to initialise its sandbox before any application code runs; `npm start; $LASTEXITCODE` shows `-2147483645` (0x80000003), and `npm start -- --no-sandbox` is the check.

### Unchanged

- No breaking changes: envelope, exit codes, payload keys, error codes, dictionary format and CLI behavior untouched. 818 pass.

## [0.65.1] - 2026-11-07

### Fixed

- Documentation only. The 0.65.0 notes and `docs/gui.md` §10 named `%APPDATA%\yakusha` as the Electron profile folder. That is Yakusha's own config directory; the Electron profile is `%APPDATA%\Electron` because `gui/main.js` never sets an application name and Electron falls back to its own. The troubleshooting text now says both, and points at the error box, which prints the folder it actually failed to write.

### Unchanged

- No code change: envelope, exit codes, payload keys, error codes, dictionary format and command behavior are untouched.

## [0.65.0] - 2026-11-07

### Fixed

- The GUI no longer exits silently when Electron cannot take its single-instance lock. `app.requestSingleInstanceLock()` returns `false` both when another window already holds the lock and when the lock file cannot be created at all — a read-only, sandboxed or otherwise unwritable profile folder — and `gui/main.js` treated both as "quit without a word", which looks exactly like a GUI that refuses to start. It now prints one `[yakusha]` line on stderr, shows the same text in an error box, and names the profile folder plus `--user-data-dir=<writable folder>` as the way out.

### Added

- `npm start` runs the Electron shell (`electron gui/main.js`); `npx electron gui/main.js` still works.
- `docs/gui.md` §10 records how to start the shell, what the lock error means, and the `--user-data-dir` workaround.

### Unchanged

- No breaking changes: envelope, exit codes, payload keys, the 13 error codes, the dictionary format and every documented command behavior are untouched. GUI-only change; the CLI does not import `electron`.

## [0.64.0] - 2026-11-07

### Fixed

- A path that does not exist is now reported as `E_NOT_PROJECT` (`no such directory: <abs>`) instead of being resolved against a parent directory. Every adapter also searches upward — naming a subfolder of a game is a normal way to point at one — so a mistyped path silently landed on whatever project sat above it, and a writing command such as `extract` created its dictionary there. A file path now gets `not a directory: <abs>`.

### Unchanged

- No breaking changes: envelope, exit codes, payload keys, the 13 error codes, the dictionary format and every documented message stay as they were; only the answer for an absent or non-directory path changed.

## [0.63.0] - 2026-11-01

### Fixed

- `translate --glossary` on a directory reported a usage error carrying the raw errno (`E_USAGE` / `cannot read glossary: EISDIR: illegal operation on a directory, read`). Reading failures are now `E_IO` with the path spelled out: `cannot read glossary: <abs> (is a directory)`, and any other read error reports its code (`cannot read glossary: <abs> (<code>)`). A file that exists but is not valid JSON still reports `E_USAGE`.
- `import --from` on a directory printed the bare errno (`cannot read <abs>: EISDIR`). It now says `cannot read <abs>: is a directory`, matching the wording the report writers use.

### Added

- `translate --context` now warns when the filter hides every pending entry: `warning: no pending entries match --context <names>` on stderr, exit stays 0. A run that translates 0 of 0 no longer reads like a finished dictionary when the real reason is a typo in the context name.

### Unchanged

- No breaking changes: envelope, exit codes, payload keys, the 13 error codes, the dictionary format and every documented command behavior are untouched.

## [0.62.0] - 2026-11-01

### Fixed

- `translate` now rejects run-shape numbers below one instead of silently misbehaving. `--batch-size -5` used to collapse every request into a single entry (32 entries became 32 provider requests), `--char-budget -100` did the same, `--timeout -1` aborted every request the moment it was scheduled, and non-numeric values like `abc` silently fell back to the defaults. `--batch-size`, `--char-budget`, `--concurrency`, `--timeout` and `--max-tokens` now require a whole number of at least 1 (`E_USAGE`/exit 2). The 0.61 wording for `--limit` is unchanged; `--temperature` keeps following the provider's own range and `--save-every 0` still disables snapshots.

### Unchanged

- No breaking changes: envelope, exit codes, payload keys, the 13 error codes, the dictionary format and every documented command behavior are untouched.

## [0.61.0] - 2026-11-01

### Fixed

- `translate --limit` now requires a whole number of at least 1. `--limit 0` used to exit 0 without translating anything, a negative value silently dropped entries from the end of the pending list (`slice(0, -n)` semantics), and non-integers were truncated. All of them are a usage error now: `translate --limit must be a whole number of entries (at least 1), not <value>` (exit 2, `E_USAGE`).

### Unchanged

- No breaking change: the envelope, exit codes, command table, the 13 error codes and the `yakusha/1` dictionary format are identical to 0.60.

## [0.60.0] - 2026-11-01

### Fixed

- The three report writers now reject the dash path like `export --out` and `import --from` already did. `verify --write-report -`, `speaker --write-names -` and `terms --write -` used to create a file literally named `-`; they now exit 2 with `E_USAGE` (`verify --write-report must be a file path, not -`, and the matching message for the other two) and write nothing.
- Pointing a report output at an existing directory now fails with a plain reason: `E_IO cannot write <report file|names file|glossary file>: <abs> (is a directory)` instead of surfacing the bare `EPERM` from the write itself.

### Unchanged

- No breaking change: the envelope, exit codes, command table, the 13 error codes and the `yakusha/1` dictionary format are identical to 0.59.

## [0.59.0] - 2026-11-01

### Fixed

- `import` no longer lets duplicate rows silently overwrite each other. A table that repeats the same source with the same target now applies only the first row; the redundant repeats are counted in a new optional payload key `duplicates` (with a `duplicates: N` output line, both present only when N > 0). Repeating a source with a *different* target is rejected outright (`E_DICTIONARY`, exit 2, message names both rows: `table row 2: source "Hello." is defined twice with different targets: row 1 has "A", row 2 has "B"` for TSV/CSV and `table line ...` for JSONL) before anything is merged or written - through 0.58 every duplicate applied and the last row won, with `applied` counting repeats. Empty-target rows never conflict; rich JSON follows plain JSON semantics (duplicate keys collapse at parse time).

### Unchanged

- No breaking change: the envelope, exit codes, command table, the 13 error codes and the `yakusha/1` dictionary format are identical to 0.58.0; the payload grows an optional key and CLI input validation only.

## [0.58.0] - 2026-11-01

### Added

- `test/gui-preload.test.js`, a stub-Electron contract test for the preload bridge (11 cases): the exposed `window.yakusha` surface, agreement between the bridge's command list, the handlers allowlist and the buttons in `gui/renderer/index.html`, the exact IPC channel and request shape behind every method, and the cancellable progress subscriptions. The preload script was the last GUI glue layer without a contract test.

### Unchanged

- No breaking change: the envelope, exit codes, command table, the 13 error codes and the `yakusha/1` dictionary format are identical to 0.57.0; this release adds tests and two JSDoc lines only.

## [0.57.0] - 2026-11-01

### Fixed

- The GUI cancel button cancels for real. Since 0.14 the main process created an `AbortController` for every translate run and kept it for `gui:cancel` and window close, but the signal was never handed to the runner - both paths aborted a controller nobody listened to. `runInWindow` now forwards the signal, and the new main-process contract test pins "cancel reaches the runner".
- Remembering the API key no longer crashes the shell. The `useStoredKey` branch rebound a `const` (`Assignment to constant variable`), so the first run with the remembered key always failed with an internal error instead of injecting the stored key; the binding is now `let`.

### Added

- `test/gui-main.test.js`, a stub-Electron contract test for the main-process glue (16 cases): the single-instance lock, the eight-channel IPC allowlist, hardened window options, navigation denial, request normalization, cancel reaching the runner, progress/warning/result forwarding, the credentials, dictionary and directory-picker channels, and the window-close abort.

### Unchanged

- No breaking change: the envelope, exit codes, command table, the 13 error codes and the `yakusha/1` dictionary format are identical to 0.56.0; both fixes change GUI behavior only.

## [0.56.0] - 2026-10-27

### Added

- The renderer contract tests now cover the drag & drop path, the directory picker, cancel forwarding and the progress/warning wiring (seven new cases in `test/gui-renderer.test.js`, on the stub DOM, no Electron window). Dropping a folder scans it through `pathForFile`, a drop without files is ignored, a canceled picker scans nothing, and progress from a stale run id cannot overwrite the live bar.

### Unchanged

- No product code changed: the renderer, the preload bridge, the handler seam and every envelope stay identical.

## [0.55.0] - 2026-10-27

### Fixed

- Kirikiri extraction recovers the visible text on tag-led lines. Localization groups commonly quote dialogue through a custom macro spelled `[「]line」`; the old rule "a line starting with `[` is a tag line" dropped the whole line, and the real sample lost 4,710 distinct lines of visible dialogue across 4,839 lines. After stripping the tags, any remaining visible text is collected as usual (whatever the engine renders is what gets extracted). Inline tag scanning is now quote-aware, so a `]` inside a quoted attribute such as `left="&tf.X[0]"` no longer cuts the tag short.

### Unchanged

- No breaking change: the envelope, exit codes, command table, the 13 error codes and the `yakusha/1` dictionary format are identical to 0.54.0; this is an extraction-quality fix, the adapter contract is untouched.

## [0.54.0] - 2026-10-27

### Fixed

- Kirikiri extraction no longer collects TJS code and KAG tag lines as dialogue. A line starting with `@` (the one-line tag spelling, `@wait`, `@macro name=...`) is now classified as a tag line, and the TJS code between `[iscript]` and `[endscript]` (either bracket or `@` spelling; an unterminated block runs to the end of the file) is skipped entirely: those lines execute as code and never render as dialogue. On a real game whose dialogue is already localized the unique string count drops from 5,686 to 5,231 - all 455 removed keys are code or tag lines, nothing else changes - and `verify` over an echo dictionary goes from 115 kana warnings plus 115 echo errors to a clean pass.

### Unchanged

- Envelope, exit codes, payload keys, the 13 error codes and the `yakusha/1` dictionary format are untouched.

## [0.53.0] - 2026-10-27

### Fixed

- `import` no longer silently drops provenance whose type is wrong. A JSONL line with an `engine` that is not a non-empty string, a `locator` that is neither a string (the single-context shorthand) nor an array of non-empty strings, or a `contexts` value outside those shapes is now rejected with `E_DICTIONARY` and the 1-based line number (`table line 1: engine must be a non-empty string`); the rich JSON path reports the entry name instead (`the export file entry "X": engine must be a non-empty string`). The dictionary on disk is untouched, and valid provenance plus the JSONL single-string `contexts` / `locator` shorthand behave exactly as before. 0.15-0.52 silently dropped these values or wrapped them.

### Unchanged

- Envelope, exit codes, payload keys, the 13 error codes and the `yakusha/1` dictionary format are untouched.

## [0.52.0] - 2026-10-27

### Added

- `extract --prune` drops dictionary keys the game no longer contains. Extraction used to be strictly additive: after a game update, entries whose source text disappeared stayed in the dictionary forever, `doctor` kept warning about `N dictionary keys no longer in the game`, `status` overcounted pending work and `verify --require-complete` could never pass. The new flag deletes those keys together with their translations; without it, `extract` behaves exactly as before but the payload grows two counters — `stale` (keys no longer present in the game) and `pruned` (keys actually dropped, always 0 without the flag). The text output prints `stale     : N key(s) no longer in the game (pass --prune to drop them)` when it finds stale keys, and `pruned    : N key(s) dropped` after a prune. `doctor`'s sync advice now points at `extract --prune` when only stale keys remain. All four engines share the new merge: existing entries keep their translations and only gain contexts, the `yakusha/1` format is unchanged.

### Unchanged

- No breaking change: the envelope, exit codes, command table, the 13 error codes and the `yakusha/1` dictionary format are identical to 0.51.0.

## [0.51.0] - 2026-10-27

### Fixed

- An option value that arrives as an empty string is now a usage error. `verify --write-report ""`, `speaker --write-names ""` and `terms --write ""` used to resolve the empty path to the current directory and fail with `E_IO` (`cannot write report file: <cwd> (EPERM)`), which reported a filesystem problem for what was really a missing argument; `export --out ""` and `import --from ""` already answered `E_USAGE`. All value options now raise `E_USAGE` (`option --<name> requires a value`, exit 2), matching the long-standing behaviour of the inline `--flag=` form. Leaving an option out entirely is unchanged.

### Unchanged

- No breaking change: the envelope, exit codes, command table, the 13 error codes and the `yakusha/1` dictionary format are identical to 0.50.0.

## [0.50.0] - 2026-10-27

### Fixed

- `install --embed` is now a usage error on engines whose delivery is not the RPG Maker plugin. On Ren'Py it used to be silently ignored: the flag changed neither the output nor the generated `game/yakusha_translation.rpy`, because that script always contains its translations inline. It now reports `E_USAGE` (`install --embed applies to RPG Maker games only: the Ren'Py translation script already contains the translations`), exits 2 and writes nothing; a plain `install` keeps working. On Kirikiri the dictionary precheck that `--embed` performed before the engine check is gone as well, so `install --embed` reports `E_NOT_IMPLEMENTED` whether or not a dictionary exists, instead of hiding the missing delivery layer behind `E_NO_DICTIONARY`. On RGSS, `install --embed` without `--native` now answers with the existing delivery hint straight away, again without reading a dictionary. The flag only reads the dictionary where it is used: the RPG Maker plugin tier.

### Unchanged

- No breaking change: the envelope, exit codes, command table, the 13 error codes and the `yakusha/1` dictionary format are identical to 0.49.0.

## [0.49.0] - 2026-10-27

### Fixed

- `verify --kind width` without `--max-length` is now a usage error (`E_USAGE`, exit 2, message `verify --kind width needs --max-length <columns>: the width check has no limit to compare against`). Without a limit the width check never runs, so the command could only ever answer `problems: none` — the same silent-empty-report trap 0.19 removed for unknown `--kind` values. Mixed kind lists such as `--kind kana,width` are covered too, and an explicit `--max-length 0` counts as off. Plain `verify` without `--kind` keeps the width check disabled and behaves exactly as before.

### Unchanged

- No breaking change: the envelope, exit codes, command table and the 13 error codes are identical to 0.48.0.

## [0.48.0] - 2026-10-27

### Fixed

- `launch` starts nw.js games that ship the runtime in `data/` with the assets in `data/www/`. The project root stays `data/www`, but the launcher and the working directory become the nw.js host directory in `data/` (detected by its `package.json` plus an nw.js runtime file, such as `nw.dll`); a browser build under `data/www/` without such a manifest still reports `E_EXE` from the asset root, as in 0.44. Payload keys are unchanged.

### Unchanged

- No breaking change: the envelope, exit codes, command table and the 13 error codes are identical to 0.47.0.

## [0.47.0] - 2026-10-27

### Fixed

- `scan` on Kirikiri games no longer repeats the archive name in archive-level `undecodable` entries. A broken or transformed index used to read `data.xp3: data.xp3: the XP3 index ...`; it now reads `data.xp3: the XP3 index ...`. File-level entries keep the `<archive>:<file>: <reason>` form, and the payload keys are unchanged.

### Unchanged

- No contract change: the scan payload keys, the envelope, exit codes, the command table, the 13 error codes and the `yakusha/1` dictionary format stay the same.

## [0.46.0] - 2026-10-27

### Fixed

- `install --native --dry-run` now predicts the same `state` as a real install. With no `yakusha/native/` directory it reports `state: "added"` (it used to say `unchanged` while writing nothing), and after an install it still reports `unchanged`. The `native.dryRun` flag and the rest of the payload are unchanged.

### Unchanged

- No contract change: the install payload keys, the envelope, exit codes, the command table, the 13 error codes and the `yakusha/1` dictionary format stay the same.

## [0.45.0] - 2026-10-27

### Fixed

- `scan` text output now keeps a space between a long per-file name and its string count. Names of 24 characters or more used to run into the number (`game/very_long_script.rpy1`); short names are unchanged.

### Unchanged

- No contract change: the scan payload keys, the envelope, exit codes, the command table, the 13 error codes and the `yakusha/1` dictionary format stay the same.

## [0.44.0] - 2026-10-27

### Fixed

- `launch` now starts RPG Maker MV games exported with a `www/` wrapper. The project root stays the asset folder (`.../www`), so plugin installs and dictionary lookups are unchanged, but the launcher and the working directory are taken from the parent folder that holds `Game.exe`. A browser build under `data/www/` keeps the old behaviour and reports `E_EXE` from the asset root.

### Unchanged

- No contract change: the launch payload keys, the envelope, exit codes, the command table, the 13 error codes and the `yakusha/1` dictionary format stay the same.

## [0.43.0] - 2026-10-27

### Added

- `uninstall --dry-run` previews the removal on every delivery tier: RPG Maker MZ/MV report the plugin and the `js/plugins.js` restore that would happen, Ren'Py reports the translation file, and RGSS `--native` reports the native directory. Nothing is deleted, written or restored, and the output ends with `dry run   : nothing written`.

### Unchanged

- No contract change: every uninstall payload key, the envelope, exit codes, the command table, the 13 error codes and the `yakusha/1` dictionary format stay the same.

## [0.42.0] - 2026-10-27

### Fixed

- `install --dry-run` now leaves every game untouched on all three delivery tiers. RPG Maker MZ/MV used to write the plugin, rewrite `js/plugins.js` and create the backup even with `--dry-run`; Ren'Py used to write `game/yakusha_translation.rpy`. Both now report the plan (`dry run   : nothing written`) without creating files, while RGSS `--native --dry-run` keeps its existing behaviour.

### Unchanged

- No contract change: every payload key, the envelope, exit codes, the command table, the 13 error codes and the `yakusha/1` dictionary format stay the same.

## [0.41.0] - 2026-10-27

### Added

- `terms` now recognises RGSS database name tables: the name-field detector accepts `Actors.rvdata2:name` (and the XP/VX `.rxdata` / `.rvdata` variants) in addition to the MZ/MV `Actors.json:name`. A 2,085-entry VX Ace dictionary reports 35 database name entries instead of 0, so drift and missing terms can be mined from RGSS games too.

### Unchanged

- No contract change: every payload key, the envelope, exit codes, the command table, the 13 error codes and the `yakusha/1` dictionary format stay the same. Ren'Py and Kirikiri contexts still never match the database-name pattern.

## [0.40.0] - 2026-10-27

### Fixed

- The three report-like outputs now refuse to overwrite the project dictionary: `verify --write-report`, `speaker --write-names` and `terms --write` reject a target that resolves to `yakusha/dictionary.json` with `E_EXISTS` and exit code `2`, before anything is written. `export` already had this guard; the error message now names the reason (`a verify report is not a dictionary`, and so on) for all four commands.

### Unchanged

- No contract change: the guard is a CLI behaviour fix, and every payload key, the envelope, exit codes, the command table, the 13 error codes and the `yakusha/1` dictionary format stay the same.

## [0.39.0] - 2026-10-27

### Fixed

- `import --dry-run --create` no longer writes a dictionary: when the project has no dictionary the dry run builds the empty dictionary in memory and reports `dry run: would create an empty dictionary: <file>` on stderr, leaving no `yakusha/dictionary.json` behind. The `applied` count and the rest of the payload are unchanged.

### Unchanged

- No contract change: every payload key, the envelope, exit codes, the command table, the 13 error codes and the `yakusha/1` dictionary format stay the same.

## [0.38.0] - 2026-10-27

### Added

- Verify findings carry the dictionary entry's optional provenance positions: every problem gets a `locator` array when the entry has one (dictionary v2, 0.17), the Markdown report prints each position as `at <locator>` under the finding, and the SARIF result adds the same array under `properties.locator`. Entries without provenance produce exactly the old output.

### Unchanged

- No contract change: `locator` is an optional addition to the existing `problems[]` objects, and the envelope, exit codes, command table, 13 error codes and the `yakusha/1` dictionary format stay the same.

## [0.37.0] - 2026-10-27

### Fixed

- Markdown verify reports escape a pipe in a field value as `\|` and a newline as `<br>`, so a game title or dictionary path containing either no longer splits the summary table into extra columns.

### Unchanged

- No contract change: the report is still Markdown at the same path with the same sections; SARIF, every payload key, the envelope, exit codes, the command table, the 13 error codes and the `yakusha/1` dictionary format stay the same.

## [0.36.0] - 2026-10-27

### Added

- `verify --require-complete` treats untranslated dictionary entries as blocking: when `pending > 0` the run reports `findings` and exits `1`, even if `problems` is empty. The option combines with `--fail-on warning`, adds no payload key, and `doctor` ignores it.
- Markdown reports recompute their verdict from the same gates: `--fail-on warning` now shows a failed verdict when only warnings remain, and `--require-complete` shows the pending-entry failure. The report table records the non-default flags (`| fail-on | warning |`, `| require-complete | yes |`).

### Fixed

- The Markdown verdict used to claim a release could pass under `--fail-on warning` while the command itself had already failed. The verdict and the SARIF `executionSuccessful` now follow the same thresholds as the exit code.

### Unchanged

- No breaking contract change: `--require-complete` is a new option, every payload key, the envelope, exit codes, the command table, the 13 error codes and the `yakusha/1` dictionary format stay the same.

## [0.35.0] - 2026-10-27

### Added

- `verify --fail-on error|warning` makes the release gate explicit: the default `error` keeps the old behaviour (only blocking findings exit 1), while `warning` also fails a run whose only findings are warnings. Unknown levels are a usage error (`E_USAGE`, exit 2).
- SARIF reports follow the same threshold: `invocations[0].executionSuccessful` is false under `--fail-on warning` when warnings remain, and `invocations[0].properties.failOn` records the level.

### Unchanged

- No breaking contract change: the option only moves the `findings` threshold, so every payload key, the envelope, exit codes, the command table, the 13 error codes and the `yakusha/1` dictionary format stay the same. `doctor` ignores the option.

## [0.34.0] - 2026-10-27

### Added

- `export --format jsonl` writes the translations as JSON Lines: one JSON object per line (`source`, `target`, `contexts`, and the optional `engine` / `locator` provenance), UTF-8 without a BOM, LF endings, in UTF-16 key order. It is the counterpart of the 0.15 JSONL import.
- JSONL import now accepts the 0.17 provenance fields: `engine` (string) and `locator` (array of strings) are written to a dictionary entry that has none. A single-string `locator` keeps its 0.15 meaning (one context).

### Unchanged

- No breaking contract change: `format` gains one value, every payload key, the envelope, exit codes, the command table, the 13 error codes and the `yakusha/1` dictionary format stay the same. TSV / CSV exports remain three columns without provenance.

## [0.33.0] - 2026-10-27

### Added

- `verify --write-report <file> --report-format sarif` writes a SARIF 2.1.0 document for CI code scanning. Each finding becomes a result with a stable `yakusha/verify/<kind>` rule id, the dictionary file as its artifact, the source text as a logical location, and a `yakusha/v1` fingerprint so repeated runs can be matched as the same finding. Markdown remains the default report format.

### Unchanged

- No breaking contract change: `--report-format` is a new option, `reportFormat` appears only next to `report` when `--write-report` is used, and the envelope, exit codes, command table, the 13 error codes and the `yakusha/1` dictionary format stay the same.

## [0.32.0] - 2026-10-27

### Changed

- Every remaining file the tool writes while running a command now uses the same atomic write: the plugin install state (`js/plugins.js` and its backup), `verify --write-report`, `speaker --write-names` and `terms --write` write a same-directory temporary file and rename it into place, and the RGSS archive writer uses the new binary variant. A crash or a failed write leaves the previous file intact, and an unusable output path now fails with `E_IO` such as `cannot write report file: <file>` instead of an internal error.

### Unchanged

- No contract change: the envelope, exit codes, command table, the 13 error codes, every payload key and the `yakusha/1` dictionary format stay the same.

## [0.31.0] - 2026-10-27

### Fixed

- `install --native` and `uninstall` now keep every native path inside the game root. If `<game>/yakusha/native` or any component target is a symbolic link or junction that resolves elsewhere, the command fails with `E_IO` (`refusing to write outside the project root: <target>`) and writes or deletes nothing. Components are copied through a same-directory temporary file and renamed into place, and `dictionary.txt` / `manifest.json` use the same atomic write, so a pre-existing hard link or symbolic link at the destination cannot be used to overwrite another file.

### Changed

- The path containment check is now one shared helper, `src/core/paths.js`, used by plugin install, Ren'Py translation-file install and the RGSS native layer instead of three separate copies.

### Unchanged

- No contract change: the envelope, exit codes, command table, the 13 error codes, every payload key and the `yakusha/1` dictionary format stay the same.

## [0.30.0] - 2026-10-27

### Changed

- `yakusha/dictionary.json` and the GUI credential envelope are now written to a same-directory temporary file and renamed into place, so an interrupted save leaves the previous file intact instead of a half-written one. This is the same guarantee the config and export writers already had.

### Unchanged

- No contract change: the envelope, exit codes, command table, the 13 error codes, every payload key and the `yakusha/1` dictionary format stay the same.

## [0.29.0] - 2026-10-27

### Changed

- A corrupt or hostile `data/*.json` file no longer makes `scan` / `extract` try all 256 single-byte XOR keys: candidate keys are now filtered by the first decoded byte, so only the handful of keys that can actually produce a JSON document are tried. A 20 MB unreadable data file drops from about 15.7 s to about 0.65 s; valid plain and XOR-encoded files decode exactly as before, and the `undecodable` report is unchanged.

### Unchanged

- No contract change: the envelope, exit codes, command table, the 13 error codes and every payload key stay the same; the dictionary format (`yakusha/1`) is unchanged.

## [0.28.0] - 2026-10-27

### Added

- `doctor` now compares the engine version it detected with the matrix each adapter declares under `versions`: a version outside the supported range is a `warn`, an unreadable version is an `info`, and a supported but untested RGSS family is an `info`. A version inside the matrix adds no line, so ordinary runs keep their existing output. The matrix lives on the adapter and is documented in `docs/engines.md` section 5.1.

### Unchanged

- No contract change: `checks` keeps its `{id, level, message, samples?}` shape and the new `version` id is additive; the envelope, exit codes, command table, the 13 error codes and every payload key stay the same.

## [0.27.0] - 2026-10-27

### Fixed

- A corrupt or hostile XP3 archive can no longer ask the Kirikiri reader for an unbounded allocation: an index stream that claims more bytes than the archive holds, an index or entry that would decompress past 64 MiB, and a segment that points outside the file are now reported as `E_IO` / `E_UNSUPPORTED` and land in `undecodable`, instead of throwing a `RangeError` or exhausting memory.

### Added

- Three regression tests for those malformed-archive paths (`test/krkr-xp3.test.js`), built from synthetic bytes only.

### Unchanged

- No contract change: the envelope, exit codes, command table, the 13 error codes and every payload key stay the same; a normal archive reads exactly as before.

## [0.26.0] - 2026-10-27

### Fixed

- A dictionary key that names an object prototype method (`__proto__`, `constructor` and the like) is stored as an ordinary entry again: loading, writing and importing a dictionary no longer treats such a key as a prototype setter, so it survives a round trip and no longer changes every object in the process.
- Importing a table or JSON file whose source text is one of those names no longer drops the row.

### Unchanged

- No breaking changes: the envelope, exit codes, command table, the 13 error codes and the `yakusha/1` dictionary format are unchanged; a dictionary written before this fix loads exactly as before.

## [0.25.0] - 2026-10-27

### Fixed

- Ren'Py snapshot checks now notice a dictionary whose targets were all cleared after install: the regenerated translation file carries no entries, so `doctor` reports the installed `game/yakusha_translation.rpy` as out of date and asks for a reinstall instead of silently keeping the old translations.

### Unchanged

- No breaking changes: the envelope, exit codes, command table, all 13 error codes, the dictionary format (`yakusha/1`) and every JSON payload key are unchanged.

## [0.24.0] - 2026-10-27

### Changed

- Faster glossary filtering: the translate pipeline now builds an Aho-Corasick index once per run and reuses it for every request instead of scanning every glossary key against every batch. A 10,000-term glossary with a 40-line batch drops from about 7.0 ms to 0.10 ms per request after a one-time build of about 2.1 ms; the selected rows and their order are unchanged. The new `src/pipeline/glossary.js` module is internal and adds no command, option or payload key.

### Unchanged

- No breaking changes: the envelope, exit codes, command table, all 13 error codes, the dictionary format (`yakusha/1`) and every JSON payload key are unchanged.

## [0.23.0] - 2026-10-27

### Added

- Added stale-snapshot detection to the other delivery modes: `doctor` now compares the Ren'Py `game/yakusha_translation.rpy` file and the MZ/MV plugin `EMBEDDED` block against the current project dictionary. A dictionary edited after install is reported as `install: warn` and `runtime: warn` with `verdict: usable` (exit 0), the message points at `install` / `install --embed`, and reinstalling refreshes the snapshot. The new `dictionaryStale` flag stays inside the adapter `delivery` object and is not a JSON payload key.

### Unchanged

- No breaking changes: the envelope, exit codes, command table, all 13 error codes and the dictionary format (`yakusha/1`) are unchanged. Only `doctor` gains warnings for already-installed snapshots.

## [0.22.0] - 2026-10-27

### Added

- Added stale-dictionary detection for an installed RGSS native layer: `nativeStatus()` now rebuilds `dictionary.txt` from the current project dictionary and compares it with the copy written by `install --native`. `doctor` reports a dictionary edited after install as `install: warn` and `runtime: warn` with `verdict: usable` (exit 0), explains that the injector keeps using the install-time snapshot, and running `install --native` again refreshes it.

### Unchanged

- No breaking changes: the envelope, exit codes, command table, all 13 error codes and the dictionary format (`yakusha/1`) are unchanged. `dictionaryStale` is an internal `delivery` field for `doctor`, not a JSON payload key.

## [0.21.0] - 2026-10-27

### Added

- Added an integrity check for an installed RGSS native layer: `nativeStatus()` now re-reads `manifest.json` and verifies the four component files plus the generated `dictionary.txt`. `doctor` reports a deleted or modified component as `install: fail` and `runtime: fail` with `verdict: broken` (exit 1), and `launch` refuses to start a damaged install with `E_IO` instead of falling back to an untranslated game. Running `install --native` again repairs the directory.

### Unchanged

- No breaking changes: the envelope, exit codes, command table, all 13 error codes and the dictionary format (`yakusha/1`) are unchanged. The check only changes what `doctor` and `launch` conclude about an already-damaged native directory.

## [0.20.0] - 2026-10-27

### Added

- Added a dependency-free contract test for the GUI renderer (`test/gui-renderer.test.js`): it loads `gui/renderer/renderer.js` into a stub DOM and covers the successful scan view, capability-driven button state, the multi-root hint, the stale-state reset, the dictionary editor and the key input clearing.

### Fixed

- The GUI now resets the previous engine's capability state when a new scan starts. Before this fix, a successful RGSS scan followed by a failed scan left install/uninstall/launch enabled with the old engine's flags, and a later install could pass `--native` to an engine that does not support it. The renderer resets `lastEngine`, hides the engine badge and disables those three buttons at scan start; the runner and CLI were unaffected.

### Unchanged

- No breaking changes: the envelope, exit codes, command table, all 13 error codes and the dictionary format (`yakusha/1`) are unchanged. The fix is renderer-only.

## [0.19.0] - 2026-10-27

### Fixed

- `verify --kind` now rejects a misspelt problem kind with `E_USAGE` and exit code 2 instead of silently filtering the report to `counts: {}` / `outcome: ok`. The accepted names are `kana`, `echo`, `codes`, `slots`, `lines`, `width`, `no-text`, `trad`, `speaker` and `rejected`; the message names the unknown values and lists the accepted set. Valid `--kind` lists and an empty `--kind` behave as before.

### Unchanged

- No breaking changes to valid invocations: the envelope, exit codes, command table, all 13 error codes and the dictionary format (`yakusha/1`) are unchanged. Only an invalid `--kind` value changes behaviour.

## [0.18.0] - 2026-10-27

### Added

- Added native injector delivery for RGSS: `yakusha install <game> --native` writes `<game>/yakusha/native/` with `yakusha_rgss_hook.dll`, `libunwind.dll`, `yakusha_injector.exe`, `bootstrap.rb`, a generated `dictionary.txt` and a `manifest.json`. The injector starts the game suspended, loads the hook into the 32-bit process and lets `bootstrap.rb` translate every string reachable through `Kernel#load_data`; no existing game file is modified. `--native` is required on RGSS, refused on every other engine with `E_USAGE` and cannot be combined with `--embed`, all before anything is touched.
- Added `install --native --dry-run`: it validates the components and the dictionary, reports the native directory, the four components and the dictionary entry count, and writes nothing.
- Added SHA-256 integrity checks for the native components: `manifest.json` records `{ "schema": 1, "files": { <name>: <sha256> } }` for the four component files, and install refuses a missing file or a hash mismatch with `E_IO` (a missing, unreadable or invalid manifest is `E_CONFIG`) before copying anything.
- Added `uninstall` for the native layer: it removes `<game>/yakusha/native/` recursively, but only when the directory carries a valid Yakusha `manifest.json`; any other directory is refused with `E_CONFIG` instead of deleted.
- Added `launch` support for RGSS: when the native layer is installed the game starts through `yakusha_injector.exe`, with the same `launched` / `pid` output and `{root, exe, pid}` payload as before; without it the previous executable launch is unchanged.
- Added a real `doctor` delivery check for RGSS: before install it reports `not-installed`; after install it reports the installed directory and the number of dictionary strings, and a clean install reaches `ready` (it used to report that the engine had no delivery layer).
- Added GUI wiring for the native delivery: the install and uninstall buttons pass `--native` when the last scan identified an RGSS project.

### Changed

- The npm package now ships the GUI: `gui/` was added to the `files` allowlist in `package.json` (README and LICENSE were already included). `docs/` stays out of the tarball.
- The `scan` capabilities now report `runtime: "inject"` for RGSS (previously null), so capability-aware clients enable the install and uninstall actions for that engine.
- The npm package now publishes the prebuilt native components: `native/prebuilt/` was added to the `files` allowlist in `package.json`. The binaries are built on CI for the 32-bit `i686-pc-windows-gnullvm` target, ship inside the npm package (nothing is downloaded at install time), and `native/prebuilt/` stays out of git.

### Unchanged

- No breaking changes: the envelope, exit codes, command table, all 13 error codes and the dictionary format (`yakusha/1`) are unchanged. The `native` payload key is additive and only appears for RGSS installs.

## [0.17.0] - 2026-10-27

### Added

- Dictionary entries can now carry two optional provenance fields. `engine` records which engine the entry came from (`mz`, `mv`, `renpy`, `rgss`, `krkr`), and `locator` holds the exact position of the source text in the game data: `<file>#<JSON Pointer>` for table-shaped data and `file:line` for line-based engines. Extraction writes both; `export` and `import --format json` copy them through. Old dictionaries without the fields keep working, the format string stays `yakusha/1`, and the TSV / CSV tables remain three columns without provenance.

## [0.16.0] - 2026-10-27

### Added

- The `scan` payload carries the engine's capability flags (`capabilities`: `extract` / `export` / `runtime` / `launch` / `debuggable` / `attach` / `liveReload`). The GUI uses them to disable buttons for operations the engine cannot perform (no delivery layer → install/uninstall disabled with the reason shown). Additive: scripts that ignore unknown keys keep working.
- GUI buttons now follow the capability rules from docs/gui.md §3: unsupported capabilities are grayed out with the reason, instead of failing after a click.

### Fixed

- The Kirikiri XP3 reader now reads real commercial archives: the index container header has two layouts (a 9-byte fixture form and a 17-byte real-world form with an extra uncompressed-size field), and the reader auto-detects them by the zlib header signature; the index entry origin handles both the shared-magic and duplicated-magic shapes. A transformed container header now reports `E_UNSUPPORTED` instead of crashing with a raw `RangeError`.
- `.ks` scenario files with a UTF-16 BOM (common in localized releases) decode via UTF-16LE/BE instead of being reported as `undecodable`.

### Unchanged

- No breaking changes: the envelope, exit codes, command set, and error codes are untouched; adapter-level scan payloads keep their eleven documented keys (the capability object is added by the shared runner).

## [0.15.0] - 2026-10-27

### Added

- Added JSONL input for `import` (generic content import v1): one JSON object per line with `source|key`, `target|text` and `contexts|locator`; external tools can now feed arbitrary text into a Yakusha dictionary without a Yakusha extract. The merge rules, skip rules and payload keys are the same as the other import formats.
- Added `--create` for `import`: when the project has no dictionary yet, the command starts one (`emptyDictionary(gameTitle)`), prints a stderr note and merges into it. A damaged table never leaves a half-made dictionary behind because parsing happens first.
- Added `test/export.test.js` cases for JSONL field aliases, bad lines (E_DICTIONARY with the line number), `--create`, and the preserved E_NO_DICTIONARY without the flag (650 passing in total).

### Changed

- `import --format` now accepts `jsonl` and guesses it from the `.jsonl` extension; the usage text documents the new flag.
- No breaking changes: the envelope, exit codes, the command table and all 13 error codes are unchanged, and the dictionary format stays `yakusha/1` with no new fields (dictionary v2 fields remain a pending decision).


## [0.14.0] - 2026-10-27

### Added

- Added a shared command runner (`src/cli/runner.js`): every command implementation moved out of `bin/yakusha.js` into one seam that builds the payload and the human summary separately. The CLI is now a thin shell over it, and the GUI's main process calls the same `runCommand` in-process, so the two front ends cannot drift. The `--json` envelope, exit codes and every text output are unchanged (byte-for-byte compared against the old CLI on 48 cases).
- Added the first Electron shell (`gui/`): `main.js` owns the window and the IPC allowlist, `handlers.js` wraps `runCommand` and resolves every call to the exact `--json` envelope the CLI prints, `preload.js` exposes only an allowlisted bridge (`run`/`cancel`/`pickDirectory`/`onProgress`/`onWarning`/`onResult`/`pathForFile`), and a minimal renderer maps buttons 1:1 to documented commands (scan/extract/status/translate/verify/install/uninstall/doctor plus export, speaker, terms, `config list` and `launch`, with a native directory picker). `launch` goes through the same runner seam, so the child keeps the secret-free environment and the same `--exe` contract; ambiguous choices surface the CLI's `E_EXE` candidates. No remote content is loaded and the renderer has no Node access.
- Added opt-in credential memory to the shell: the API key is encrypted with Electron `safeStorage` (DPAPI on Windows) into a `credentials` envelope next to the config file, injected as `--api-key` only when "use stored key" is checked, never written as plaintext, and never read by the CLI.
- Added cooperative cancellation for long translates: `translate` accepts an `AbortSignal`, stops claiming new batches once aborted, keeps whatever was already translated, and reports `cancelled: true` in the payload. The CLI never cancels on its own, so the new payload key is always `false` on the command line; the GUI's cancel button drives the same signal.
- Added real progress for the GUI: the runner's `onProgress` hook (one callback per finished batch with `done`, `total`, `translated`, `rejected`) is forwarded over IPC, so the window draws only genuinely reported progress — no interpolation, no fake percent bars.
- Added a minimal dictionary editor to the shell: `gui/dictionary.js` reuses the core dictionary reader and writer, the shell lists pending entries and writes one entry per save, and the two IPC channels stay outside the command allowlist because they are not CLI commands.
- Added `test/runner.test.js` (15 cases), `test/cancel.test.js` (5 cases), `test/gui-handlers.test.js` (11 cases) and `test/gui-dictionary.test.js` (6 cases); the GUI tests compare every envelope key-for-key against the CLI run on the same state. `runGuiCommand` envelopes against the child-process CLI on identical state.

### Changed

- `bin/yakusha.js` shrank from ~1,245 to ~310 lines: it now parses argv, prints the envelope and maps exit codes, nothing more. Command behaviour is unchanged.
- `electron` (37.2.3) entered `devDependencies` with a committed `pnpm-lock.yaml` and `pnpm-workspace.yaml`; runtime dependencies remain zero and the CLI still runs on a bare Node 22+.
- The GUI design draft (`docs/gui.md`) moved from "unimplemented" to "minimal shell delivered": the long-task interface the draft required before any GUI work (progress events + cancellation) shipped in this release, and the draft's black-box progress rules were replaced by the real event contract.

### Unchanged

- No breaking changes: the envelope, exit codes, command table and all 13 error codes are the same as 0.13.0. The only payload addition is `cancelled` on `translate` (always `false` in CLI output). `launch` remains CLI-only in this release: the window does not yet drive it.

## [0.13.0] - 2026-10-27

### Added

- Added Kirikiri (KAG scenario scripts) as a fifth engine: the adapter opens the `.xp3` archives found in the game root or its `data/` directory, reads the standard index format, and pulls the text lines out of `.ks` scenario scripts, with UTF-8 tried first and Shift_JIS as the fallback encoding.
- Added a pure-JavaScript XP3 reader (`src/engines/krkr/xp3.js`): the 40-byte header, the zlib-compressed index, the `info`, `segm` and `adlr` sub-blocks, multi-segment files, and an adler-32 check of every reassembled file. Modified index variants are reported as unsupported instead of guessed at, and nothing is written back.
- Added KS line extraction (`src/engines/krkr/ks.js`): comment (`; `), label (`*`) and tag lines are skipped, `[r]` is treated as an inline tag, `[name_set name='...']` tracks the current speaker, and a trailing `[p2]` closes a message; inline tags are stripped from the stored text. `.tjs` files are counted but not read, because translating program strings without understanding the code is unsafe.
- Added the `import` command: it fills a dictionary from a previously exported file with `--from <file>`, takes the format from `--format` or the file extension (`.tsv`, `.csv`, `.json`), and offers the `only-empty` (default) and `overwrite` strategies. Empty targets are skipped, identical values are not counted as applied, and the dictionary's own contexts win over row contexts for entries that already have them; `--dry-run` computes the result and writes nothing. The payload reports `file`, `format`, `strategy`, `dryRun`, `read`, `applied`, `skipped` and `entries`.
- Added table export: `export --format` now accepts `json` (default), `tsv` and `csv`. The table formats write a `source`, `target`, `contexts` header row, a UTF-8 BOM and CRLF line endings, quote a cell that contains the separator, a quote, a line break or leading or trailing spaces, double quotes inside quoted cells, and join multiple contexts into one cell. A failing table write still never leaves a partial file behind, and the existing refusals around `--out`, `--force` and targets inside the game carry over.
- Added Kirikiri to `getAdapters()` as the fifth adapter, so the detection order (MZ, MV, Ren'Py, RGSS, Kirikiri) is part of the public contract and the "nothing here" message gained a fourth prefix.
- Added the Kirikiri entry points to the library facade (`src/index.js`): `openKrkrProject`, `findKrkrRoot`, `findKrkrRoots` and `extractKrkrProject`.
- Added Kirikiri at the detect, scan and extract tiers, so `status`, `translate`, `verify`, `speaker`, `terms` and `export` all work on a Kirikiri game through the shared pipeline without a single engine special case, and `launch` reuses the existing Windows launcher.

### Changed

- The `export` command accepts more than JSON: `--format json` keeps the snapshot format, while `tsv` and `csv` write the new table formats. Asking for another format now answers `E_USAGE` with the accepted list, and `--flat` still applies to `--format json` only.
- Kirikiri ships without runtime delivery in this release: `install` and `uninstall` fail with `E_NOT_IMPLEMENTED` and exit code `2` and write no file, because the engine has no directory it reads translations from on its own - delivery would mean rewriting the game's `.xp3` archives, which is recorded as a pending decision. `doctor` therefore reports the `install` check as a warning that says there is no delivery layer yet and the `runtime` check as info, with the verdict `usable` once a dictionary exists and `broken` (exit code `1`) when none does.
- No breaking changes: the JSON envelope, the exit codes and the 13 error codes stay as they were in 0.12.0, and `import` only extends the command list.

## [0.12.0] - 2026-10-27

### Added

- Added RGSS as a fourth engine, covering RPG Maker XP, VX and VX Ace: a project is found through `Game.ini`, an `.rgssad`, `.rgss2a` or `.rgss3a` archive, or a `Data/` directory holding `.rxdata`, `.rvdata` or `.rvdata2` documents, and the engine version is taken from the archive extension, the `Library=` entry, the `Scripts=` extension or the data documents, in that order.
- Added a pure-JavaScript Ruby Marshal 4.8 reader and writer (`src/engines/rgss/marshal.js`): it accepts major version 4 only, never evaluates Ruby, keeps a class or module as its name and a `T_DATA` payload as raw bytes, and can write the same stream back.
- Added decryption for the three RGSS archive generations (`src/engines/rgss/archive.js`): `.rgssad` and `.rgss2a` share one rolling key seeded with `0xDEADCAFE` that steps before every field, while `.rgss3a` derives one constant key from the header seed for the directory, carries a separate key per file and steps it once per four-byte block; names are normalised to forward slashes, and the directory is parsed from a bounded header window instead of reading the whole archive into memory.
- Added multi-encoding decoding of `Game.ini`: valid UTF-8 first, then Shift_JIS when the decoding carries kana, then GBK, and Latin-1 as the last resort.
- Added extraction of the text a player actually reads: the event commands `101` (speaker name), `102` (choice labels), `320` (actor rename), `401` (dialogue) and `405` (scrolling-text continuation), the field table for `Actors`, `Classes`, `Skills`, `Items`, `Weapons`, `Armors`, `Enemies`, `States`, `Tilesets` and `CommonEvents`, and the name fields of `MapInfos`; choice branch markers (`402`, whose text is the `102` labels again) and editor comments (`108`, `408`), Ruby script lines (`355`, `655`), resource file names and every `@note` are deliberately left out.
- Added the `System` terms: `@game_title`, `@currency_unit` and the four tables under `@terms` (`@basic`, `@params`, `@etypes`, `@commands`).
- Added RGSS to `getAdapters()` as the fourth adapter, so the detection order (MZ, MV, Ren'Py, RGSS) is part of the public contract and the "nothing here" message gained a third prefix.
- Added the RGSS entry points to the library facade (`src/index.js`): `openRgssProject`, `findRgssRoot`, `findRgssRoots` and `extractRgssProject`.
- Added a pending-delivery branch to `doctor`: an adapter can now mark its delivery descriptor as pending and hand over its own reason, and `doctor` answers that instead of running the plugin checks, which would have looked for a plugin directory and a `js/plugins.js` registry this engine does not have.
- Added RGSS at the detect, scan and extract tiers, so `status`, `translate`, `verify`, `speaker`, `terms` and `export` all work on an RGSS game through the shared pipeline without a single engine special case, and `launch` reuses the existing Windows launcher.

### Changed

- `doctor` now tells the truth about an engine that has no delivery layer: the `install` check is a warning carrying the engine's own explanation, and the `runtime` check is an info line saying nothing is loaded at run time, so the game keeps showing the original text. It no longer reports such an engine as not installed, which would have pointed the user at a command that refuses to run.
- `capabilities.runtime` may now be `null` for an engine that reads and translates text but cannot write it back, so the contract pins three states next to each other: a plugin, a translation file, and no delivery layer at all.
- RGSS ships without runtime delivery in this release: `install` and `uninstall` fail with `E_NOT_IMPLEMENTED` and exit code `2` and write no file, so a translation run stops at the dictionary and the game keeps showing its original text. Rewriting the archive in pure JavaScript and injecting a native helper into the running game are both still open decisions, and this release deliberately ships neither.
- No breaking changes: the JSON envelope, the exit codes, the command list and the 13 error codes stay as they were in 0.11.0.

## [0.11.0] - 2026-10-27

### Added

- Added Ren'Py as a third engine: the adapter reads `.rpy` sources and `.rpyc` compiled scripts, so a developer copy and a build that ships only compiled scripts are both readable.
- Added a pure-JavaScript Python pickle reader (`src/engines/renpy/pickle.js`) for the syntax tree inside a `.rpyc`: pickle protocols 0 to 5, no `eval`, and the Python-2-only construction opcodes are reported as undecodable instead of guessed at.
- Added translation-file delivery: `install` writes `game/yakusha_translation.rpy` with one `translate <language> strings:` block (default language `schinese`) and an `init python:` guard that only sets `config.default_language` while it is still `None`; no game script is edited, and `uninstall` deletes that one file.
- Added Ren'Py to `getAdapters()` as the third adapter, so the detection order (MZ first, MV second, Ren'Py third) is now part of the public contract.
- Added the Ren'Py entry points to the library facade (`src/index.js`): `openRenpyProject`, `findRenpyRoot`, `findRenpyRoots`, `extractRenpyProject`, `collectRenpyUnits`, `installTranslation`, `uninstallTranslation` and `translationStatus`, plus the modules behind them through the `./src/*` subpath export.
- Made `doctor` engine-neutral: an adapter hands over its own extractor, script count, source label and delivery state through `adapter.diagnostics()`, and for Ren'Py the `install` and `runtime` checks describe the generated translation file instead of a plugin entry and a backup.

### Changed

- `install` in text mode prints `backup    : (none)` instead of `backup    : null` when the run did not create a backup.
- On Ren'Py, `install` and `uninstall` print the translation file they wrote or removed (path, entry count, language) instead of the plugin, registry and backup lines.
- The file count now carries the engine's own word: `scan` prints `scripts` for Ren'Py where RPG Maker prints `data files`, and the `doctor` header uses the same word.
- Moved the engine-specific rules behind an adapter profile (`src/engines/profile.js`) so a new engine can be added without touching the shared pipeline (internal refactor, no behaviour change).
- No breaking changes: the JSON envelope, the exit codes, the command list and the 13 error codes stay as they were in 0.10.0.

### Fixed

- Extraction counts a script once when a game ships both `script.rpy` and `script.rpyc`: the source wins, so no line is reported twice.
- Extraction skips `game/tl/`, which holds delivered translations rather than game text.
- Extraction skips the `game/yakusha_translation.rpy` file yakusha itself writes, so the script count does not move after every `install` or `uninstall`.
- When a say statement writes the speaker as a quoted literal, only the dialogue after it is collected, never the name.

## [0.10.0] - 2026-10-26

### Added

- Added a `--json` envelope to every command: the reserved keys `schema`, `command`, `ok`, `outcome` and `error` in a fixed order, with the payload flattened next to them; progress, warnings and debug output stay on stderr.
- Added exit codes `0` for `ok`, `1` for `findings` and `2` for `error`, matching the `outcome` field and identical in text and JSON mode.
- Added strict argument parsing: an unknown option, a missing value, a value on a boolean flag or an extra positional argument is `E_USAGE` reported before any disk access.
- Added 13 stable error codes (`E_USAGE`, `E_NOT_PROJECT`, `E_MULTI_ROOT`, `E_NO_DICTIONARY`, `E_DICTIONARY`, `E_EXISTS`, `E_EXE`, `E_PROVIDER`, `E_CONFIG`, `E_IO`, `E_NOT_IMPLEMENTED`, `E_UNSUPPORTED_PLATFORM`, `E_INTERNAL`) with single-line, sanitized messages.
- Added `config`, a user-level command that lists, reads, sets and unsets the provider, the model and the base URL; the API key is never stored or echoed.
- Added `export`, which writes a dictionary to a JSON snapshot with stable key order, atomic writes and overwrite protection.
- Added `launch`, which starts the game executable on Windows and strips the model key variables from the child environment.
- Added per-engine adapters for MZ and MV plus a library facade at `src/index.js`, so the CLI and external callers share one interface.
- Added a single source of truth for the version: `src/version.js` reads `package.json`, and the runtime plugin version is rendered at install time.

### Changed

- Breaking: `translate` now needs an explicit provider, model and API key from a flag, an environment variable or the config file, and fails with `E_CONFIG` before any request is sent.
- Breaking: an unknown command or an unknown option now exits with `2` instead of `1`.
- Breaking: the engine version in the `scan` payload is now `engineVersion` instead of `version`.
- Breaking: the engine version in the `doctor` payload is now `game.engineVersion` instead of `game.version`.
- `--help` and `--version` always print plain text on stdout with exit code `0`, even when `--json` is passed.
- `install` and `uninstall` refuse paths that resolve outside the project root.
- Continuous integration runs the test suite on Windows only, on Node 22 and Node 24.

### Removed

- Removed the built-in default model and the implicit default provider; there is no fallback model any more.

## [0.9.0] - 2026-10-25

### Changed

- Renamed the project to `yakusha`: the package, the CLI binary, the runtime plugin file, the environment variables and the backup suffix all carry the new name, and the runtime plugin version now follows the package version.
- Turned the README into a one-page quickstart; the command reference, design notes, support matrix and known limitations moved into `docs/`.

### Removed

- Removed game-derived material from the repository (captured game images and example dictionaries of real games); documentation and test fixtures now use anonymized, self-written samples.

## [0.8.0] - 2026-10-25

### Added

- Added `doctor`, a read-only post-install health check that separates the three reasons the translations can go missing after a game update (a lost plugin entry, a deleted plugin file, a dictionary that no longer matches `data/`), plus the runtime lookup and the last `verify` result.
- `doctor` ends with one of four verdicts (`broken`, `not-installed`, `usable`, `ready`); only `broken` exits with `1`.

### Fixed

- `doctor` reports a hand-broken `plugins.js` as a failed check instead of throwing a stack trace.

## [0.7.1] - 2026-10-25

### Fixed

- `uninstall` no longer restores a stale `plugins.js` backup over edits made after installation; when the file has changed it removes only its own entry, keeps the backup and says so.
- `install` reports the same mismatch up front instead of writing an entry next to a drifted file.

## [0.7.0] - 2026-10-25

### Added

- Added `verify --write-report <file>`, a self-contained Markdown report of every finding, grouped by kind with the error-level problems first.
- Added `speaker --write-names <file>`, a JSON template listing the speaker names a game never had translated.

### Fixed

- `verify` now exits with `1` when it finds error-level problems, so `verify && install` works as a release gate; before, it always exited with `0`.

## [0.6.0] - 2026-10-25

### Added

- Added `speaker`, which repairs untranslated speaker names from the renderings the game itself already uses, without calling a model.
- `--names` supplies the names a game never had translated anywhere, `--include-drift` also unifies alternative spellings of the same name, and a real translation wins over a copied source name.

## [0.5.2] - 2026-10-25

### Added

- Added two `verify` checks: `trad` flags Traditional Chinese characters the source did not contain, and `speaker` flags speaker names left in Japanese, left untranslated, or written in more than one way.

## [0.5.1] - 2026-10-25

### Changed

- `--context` can be repeated, and an entry is selected when it matches any of the given values.

## [0.5.0] - 2026-10-25

### Added

- Added `terms`, which mines the dominant rendering of each name from the dictionary itself and reports `ok`, `drift` or `missing` per name; `--write` emits a glossary that `translate --glossary` accepts.
- Added `translate --glossary-only --overwrite` so a glossary drift fix can rewrite an entry that already has a translation.

### Changed

- `translate` now sends only the glossary rows a request actually mentions instead of the whole glossary with every request.

## [0.4.0] - 2026-10-25

### Added

- Added `verify <game>`, a read-only audit of a finished dictionary that reports eight kinds of problem split into errors which fail the run and warnings which only inform.
- Errors are an echoed source text, broken escape codes and lost `%N` placeholders; warnings are leftover kana, an extra or missing line break, an over-wide line, a translation with no Han characters and an entry the translator already rejected.

## [0.3.0] - 2026-10-25

### Added

- Added `--max-length <n>` to wrap long translations by display width, breaking at punctuation and never splitting an escape code; `--no-rewrap` leaves already translated entries alone.
- Running a command on a parent folder now finds a game up to three levels below it, and refuses to guess when two games sit at the same depth.

### Changed

- `plugins.js` is rewritten with the layout of the original file: the trailing comma and the line ending style (LF or CRLF) are preserved.

### Fixed

- Zero-byte data files are reported as `empty` instead of `undecodable`.

## [0.2.0] - 2026-10-25

### Added

- First release: `scan`, `extract`, `status`, `translate`, `install` and `uninstall` for RPG Maker MZ and MV games.
- Runtime translation through a plugin that hooks the data load path: `DataManager.onXhrLoad` on MZ, and `loadDataFile` plus `onLoad` on MV, where the loaded object is matched by identity because MV requests run concurrently.
- A data file decoder for plain JSON and for single-byte XOR obfuscation, reporting the files it cannot decode instead of skipping them silently.
- A dictionary keyed by source text, storing the translation, the places it occurs and the rejection reason per entry.
- Validation before writing: escape codes, `%N` placeholders, line-break count, length ratio and `U+FFFD` are checked against the source; a failing translation is retried once and then left untranslated with its reason, never written as a fake translation.
- An OpenAI-compatible provider (the default at the time) and a mock provider, with `--dry-run` and `--glossary-only` working without any network access.
- Batch, concurrency and save controls (`--batch-size`, `--char-budget`, `--concurrency`, `--save-every`) so a long run can be stopped and resumed.
- Machine-readable output through `--json`, and `install --embed` to write the translations into the plugin file for offline distribution.

[Unreleased]: https://github.com/MagicalAlmond/Yakusha/compare/v1.6.0...HEAD
[1.6.0]: https://github.com/MagicalAlmond/Yakusha/compare/v1.5.0...v1.6.0
[1.5.0]: https://github.com/MagicalAlmond/Yakusha/compare/v1.4.1...v1.5.0
[1.4.1]: https://github.com/MagicalAlmond/Yakusha/compare/v1.4.0...v1.4.1
[1.4.0]: https://github.com/MagicalAlmond/Yakusha/compare/v1.3.1...v1.4.0
[1.3.1]: https://github.com/MagicalAlmond/Yakusha/compare/v1.3.0...v1.3.1
[1.3.0]: https://github.com/MagicalAlmond/Yakusha/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/MagicalAlmond/Yakusha/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/MagicalAlmond/Yakusha/compare/v1.0.1...v1.1.0
[1.0.1]: https://github.com/MagicalAlmond/Yakusha/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.84.0...v1.0.0
[0.84.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.83.0...v0.84.0
[0.83.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.82.0...v0.83.0
[0.82.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.81.0...v0.82.0
[0.81.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.80.0...v0.81.0
[0.80.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.79.0...v0.80.0
[0.79.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.78.0...v0.79.0
[0.78.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.77.0...v0.78.0
[0.77.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.76.0...v0.77.0
[0.75.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.74.0...v0.75.0
[0.74.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.73.0...v0.74.0
[0.73.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.72.0...v0.73.0
[0.72.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.71.0...v0.72.0
[0.71.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.70.0...v0.71.0
[0.70.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.69.0...v0.70.0
[0.69.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.68.0...v0.69.0
[0.68.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.67.0...v0.68.0
[0.67.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.66.0...v0.67.0
[0.66.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.65.1...v0.66.0
[0.65.1]: https://github.com/MagicalAlmond/Yakusha/compare/v0.65.0...v0.65.1
[0.65.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.64.0...v0.65.0
[0.64.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.63.0...v0.64.0
[0.63.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.62.0...v0.63.0
[0.62.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.61.0...v0.62.0
[0.61.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.60.0...v0.61.0
[0.60.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.59.0...v0.60.0
[0.59.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.58.0...v0.59.0
[0.58.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.57.0...v0.58.0
[0.57.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.56.0...v0.57.0
[0.56.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.55.0...v0.56.0
[0.55.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.54.0...v0.55.0
[0.54.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.53.0...v0.54.0
[0.53.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.52.0...v0.53.0
[0.52.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.51.0...v0.52.0
[0.51.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.50.0...v0.51.0
[0.50.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.49.0...v0.50.0
[0.49.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.48.0...v0.49.0
[0.48.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.47.0...v0.48.0
[0.47.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.46.0...v0.47.0
[0.46.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.45.0...v0.46.0
[0.45.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.44.0...v0.45.0
[0.44.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.43.0...v0.44.0
[0.43.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.42.0...v0.43.0
[0.42.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.41.0...v0.42.0
[0.41.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.40.0...v0.41.0
[0.40.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.39.0...v0.40.0
[0.39.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.38.0...v0.39.0
[0.38.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.37.0...v0.38.0
[0.37.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.36.0...v0.37.0
[0.36.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.35.0...v0.36.0
[0.35.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.34.0...v0.35.0
[0.34.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.33.0...v0.34.0
[0.33.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.32.0...v0.33.0
[0.32.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.31.0...v0.32.0
[0.31.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.30.0...v0.31.0
[0.30.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.29.0...v0.30.0
[0.29.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.28.0...v0.29.0
[0.28.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.27.0...v0.28.0
[0.27.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.26.0...v0.27.0
[0.26.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.25.0...v0.26.0
[0.25.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.24.0...v0.25.0
[0.24.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.23.0...v0.24.0
[0.23.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.22.0...v0.23.0
[0.22.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.21.0...v0.22.0
[0.21.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.20.0...v0.21.0
[0.20.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.19.0...v0.20.0
[0.19.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.18.0...v0.19.0
[0.18.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.17.0...v0.18.0
[0.17.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.16.0...v0.17.0
[0.16.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.15.0...v0.16.0
[0.15.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.14.0...v0.15.0
[0.14.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.13.0...v0.14.0
[0.13.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.12.0...v0.13.0
[0.12.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.11.0...v0.12.0
[0.11.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.10.0...v0.11.0
[0.10.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.7.1...v0.8.0
[0.7.1]: https://github.com/MagicalAlmond/Yakusha/compare/v0.7.0...v0.7.1
[0.7.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.5.2...v0.6.0
[0.5.2]: https://github.com/MagicalAlmond/Yakusha/compare/v0.5.1...v0.5.2
[0.5.1]: https://github.com/MagicalAlmond/Yakusha/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/MagicalAlmond/Yakusha/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/MagicalAlmond/Yakusha/releases/tag/v0.2.0

- P2 区域启动体验：支持为游戏选择原生或日语区域启动。日语模式通过 PATH 中的 Locale Emulator LEProc.exe 启动，不修改 Windows 系统区域。缺少外部工具时返回明确提示，Kirikiri 中文 Windows 的 ANSI 启动边界已在隔离副本记录。
- 翻译模式增加“简单翻译”和“OCR 翻译”。简单模式保持原有纯文本流程，OCR 模式在 Kirikiri 文本翻译完成后调用本地 Tesseract，并用当前翻译 provider 自动翻译识别段落，结果保存到 `yakusha/ocr-results.json`。GUI 设置页支持模式、Tesseract 路径、语言、PSM 和 tessdata 目录配置，配置文件不保存密钥。
