# 已知限制

这份清单是工具的诚实边界：哪些能做、哪些不能做、哪些刻意不做。它随版本更新，
每一条都对应实测或明确的决策记录。已知限制不是免责声明——写着做不到的就做不到。

## 文本面

- 只处理游戏自己的文本资源：MZ/MV 是 `data/` 里的 JSON，Ren'Py 是 `game/` 下
  `.rpy` / `.rpyc` 里的对话、选项、`_()` 字符串与 screen 文本，RGSS 是数据文档里
  事件指令与数据库字段的文本，Kirikiri 是 XP3 归档内 `.ks` 脚本里的对话文本。
  MV、MZ 还支持既有白名单插件参数、部分任务窗口固定文字，以及已启用第三方插件参数中保守筛选的可见文本候选。Kirikiri 有可选的图片翻译流程。
  其他自绘脚本、图片和插件不保证覆盖，具体见 [M8 支持范围](release-m8.md)。

- RPG Maker 的自定义 `data/SystemTexts.json` 只处理选项帮助栏的 12 个顶层字符串。字段名保留游戏原有的 `OptioonsHelp_` 拼写，后缀限于 `gameSpeed`、`Autotextwait`、`dash`、`touchUI`、`Heffect`、`EvSkip`、`bgm`、`bgs`、`me`、`se`、`gamepad`、`keyconfig`。其他字段、嵌套对象和数组均跳过。已有项目需重新提取、翻译并安装插件。游戏须通过引擎的数据加载流程读取该文件，自行解析 JSON 的脚本不在覆盖范围内。

- 第三方插件参数候选（2026-12-26）：仅扫描 `status === true` 且不在既有硬编码白名单内的 MV/MZ 插件，按 `plugins.js:<插件>:<字段>` 记录上下文与精确字段位置。候选必须是 2–120 字符、无首尾空白、含至少两个日文/汉字字符的单行纯文本；排除路径、URL、扩展名、JSON/数组、控制符、占位符、变量/脚本片段、数字/布尔/颜色/字体/开关及内部字段名（字段白名单）。通用扫描**不解析嵌套 JSON 参数字符串**（如插件以 JSON 存 quest/popup 文本），仅既有 `QuestListMenu_v9` 保留专用 JSON 层处理。单插件最多 20 个字段、总量最多 200 条；超出或无法确定安全性的参数不进入候选。
  运行时只替换安装时写入的显式 `plugin+field+source` 批准清单，且要求源值与译文均通过同样的纯文本/控制符校验与 token 顺序校验；`PluginManager.setParameters` 仅改批准字段并保留其他字段原值。只有当前原文对应的词典条目包含该插件和字段的精确上下文，且译文有效时，安装才会批准该字段。安装后原文变化会跳过替换，即使其他位置存在同文译文。旧版仅记录插件和字段的清单需要重新安装才能获得此保护。`status`（含 GUI 工作流的状态按钮）会列出 `plugins.js:<插件>:<字段>` 候选总数、已译/待译/已批准状态及是否需要重装；`doctor` 的 `popup-order` 与 `plugin-fields` 检查诊断安装顺序、旧运行时和过期批准清单，仍按 `extract` → `translate` → `install` 刷新。此能力不覆盖任意第三方插件、全部参数、英文单词标签或图片/自绘文字，仍需人工确认上下文与译后检查。

## 引擎覆盖

- MV 单脚本适配要求 UTF-8 的 `index.html` 只同步加载一次 `js/game.js`，脚本中可识别 MV 版本和数据加载接口。仅将 10 类已知 `.fishwife` 数据库按 LZ-String Base64 解压，跳过自定义配置。异常数据库列入无法解码清单。扫描不会执行游戏脚本。
- 合并脚本中只提取命令构建器里可静态匹配的文字和命令标识。特定贴图标题窗口可以按原按钮位置绘制译文。动态拼接、其他图片菜单和任意第三方脚本仍可能显示原文。未翻译的命令沿用游戏自带绘制。
- 单脚本 MV 英译中只对完整的 `\nc<姓名>` 行按姓名合并，保留已识别的字号和立绘参数。动态姓名由游戏填入。不同拼写或同名不同人物仍需结合场景复核。仅本地 Strata 的一般 HTTP 502 批次可自动拆半一次，服务明确过滤、余额不足或取消时不触发此恢复。

- 多引擎只接了 MZ / MV / Ren'Py / RGSS / Kirikiri 五个适配器；Unity、Godot、Wolf
  不在当前版本内。0.12 注册的 RGSS 在 0.18 补上了注入交付层（`install` 自动选择原生注入器；`--native` 是兼容别名），
  0.13 注册的 Kirikiri 在 0.74 补上了 patch 覆盖归档交付层（`runtime: "patch"`），
  五个引擎至此都有交付层。

## 交付快照

- MZ/MV 的 `--embed` 插件、Ren'Py 的 `game/yakusha_translation.rpy` 与 RGSS 的
  `yakusha/native/dictionary.txt` 都是安装时的快照：之后 `translate`、`import` 或
  手工改字典都不会自动更新它们。0.23 起 `doctor` 会把这种不一致报成 `warn`
  （`install` / `runtime` 两行），但不会自动修复；改完字典要重跑对应的
  `install`（MZ/MV 用 `install --embed`，Ren'Py 用 `install`，RGSS 也用
  `install`）才会生效。

- `translate --max-length` 换行时，Ren’Py 的 `[[`、`{{`、`%%` 和 Kirikiri 的 `[[` 各占一列，写回时保留双写。旧译文中已经丢失的转义无法靠重新换行恢复，需对照原文修正后重新安装。

## Ren'Py

- 校验和词典审计允许翻译转义方括号中的可见文字，例如 `[[戻る]` 可译为 `[[返回]`。真实插值（含 `[items[index].name]` 等嵌套形式）必须按原顺序完整保留。
- 明文和编译脚本的界面标签只提取含可见字母或数字的文字，包括界面指令首参数中的 `_()` 标记。双写的 `[[`、`{{` 表示可见的左括号，词典键保留双写形式。只有标签、插值或符号的内容会跳过。
- 明文脚本中紧邻引号的 `b`、`br`、`rb`（不区分大小写）按字节串前缀处理，整段字节串跳过。若这些名称用作说话人，请在名称与引号之间留空格。
- 编译脚本（`.rpyc`）的界面提取只读取可识别的固定文本。支持 `r`、`f`、`fr`、`rf` 前缀及其大小写组合，原始字符串保留反斜杠。带花括号的格式化字符串（包括双花括号）、字节串和动态表达式仍跳过。
- 提取明文脚本时不执行 Python 表达式。对白、旁白、菜单、角色名、`_()` 标记和界面文字中的 `f`、`fr` 或 `rf` 前缀字符串（不区分大小写）含花括号时会跳过，包括只用了双花括号转义的情况。无花括号的固定文本照常提取，`fr` 和 `rf` 保留原始反斜杠，普通字符串中的 `[name]` 和 `{b}` 等仍按原文保留。
- 默认使用 `schinese` 字符串表，跳过游戏自带的语言包。已有同名语言的游戏可能出现冲突。
- `extract --renpy-source japanese` 可选用独立日文包的静态文本，在日文显示阶段叠加译文。无法覆盖所有插值、标签、动态内容或仅以编译形式提供的语言包。
- 图片文字不处理（需要 OCR，不在零依赖范围内）；插件自定义的说话人容器只读字面量或显式 `_()` 标记，运行时拼接或自绘的文本看不到。

## RGSS（XP / VX / VX Ace）

- 0.18 起有交付层：`install` 把原生注入器与 hook DLL 装进 `<游戏>/yakusha/native/`，
  游戏文件一个字节都不改；`uninstall` 递归删掉这个目录（旁边的 `yakusha/dictionary.json` 不删，卸载后仍保留）。`--dry-run` 只校验不写盘。
  注入器以挂起方式启动 `Game.exe` 后载入 hook DLL，hook 在 `RGSSGameMain` 之前用
  `RGSSEval` 跑 `bootstrap.rb`，由它包一层 `load_data` 替换数据文档返回的对象里的字符串。
  运行日志写在 `yakusha/native/rgss-hook.log`；第一行 `bootstrap ready` 是 Ruby 侧真的跑起来的
  标志，只有 `DLL attached` 而没有它，说明 bootstrap 没执行（`RGSSEval` 对语法/编码错误只返回 0）。
- 交付层是 32 位 Windows 的原生组件；XP / VX / VX Ace 各一款真机走查，运行时画面都有产品化截图（仓库外）。
  早期两款 VX Ace 样本是 `RGSS300.dll` 与 `RGSS301.dll` + 2.0 GB 归档；0.82 又补了 XP（RGSS1）
  与 VX（RGSS2）各一款。`bootstrap.rb` 只用 Ruby 1.8 / 1.9 都有的语法，但 1.8 的路径编码
  没有实机验证：读不到字典时只是不翻译。
- RGSS1 的消息窗口在译文字符上可能拿到 0 宽 `Rect`，进而触发 `Bitmap.new(0,16)` 或
  `Window_Message` 的 `TypeError`。0.82 起 `bootstrap.rb` 在字典非空且当前默认字体是常见
  Gothic / Arial 系时切到 `Microsoft YaHei UI`，并给 `Bitmap#text_size` 加兜底（宽度 <= 0
  时按字符数估算）；只对走 `draw_text` 的文本生效，自绘位图字体仍不受影响。
- 注入是进程内 IAT patch：未签名的注入器与 DLL 可能被杀软误报；0.18 的完整性机制是
  SHA-256 `manifest.json`，Authenticode 签名是后续步骤。已被可执行保护器加壳的游戏
  不在范围内（没有尝试注入）。
- 译文覆盖 `load_data` 返回的 Ruby 对象可达的字符串、`Vocab` 的常量与方法，以及
  `Bitmap#draw_text` 收到的绘制字符串（0.69 的运行时钩子）。脚本里写死、既不进 `Vocab`
  也不经 `draw_text` 的文本仍然不翻译；绘制钩子只做精确匹配加「前缀 + 数字」这一种拼接，
  不做分词或模板匹配，所以存档界面这类标签要先用 `translate --glossary-only --glossary`
  把词播种进字典（词表里有、字典里没有的键会成为新条目，载荷里计作 `seeded`）。
  自绘位图字体的游戏（字形是图片、不经 `Bitmap#draw_text`）拿不到绘制字符串，只有 `Vocab`
  与 `load_data` 两条路可翻；`YAKUSHA_DRAW_TRACE=1` 可以把实际经过钩子的字符串打进日志，
  用来区分「钩子没生效」与「这个游戏不走这条路」。
  64 位 RGSS 不存在，工具链只构建 32 位。
- 原生组件随 npm 包分发（`native/prebuilt/`），不从网络下载；`uninstall` 只删带我们
  `manifest.json` 的目录，其它内容一律不动。0.21 起 `doctor` 与 `launch` 会按 `manifest.json`
  复核组件是否被删或被改（坏安装报 `broken` / `E_IO`），但**不会自动修复**——修复手段仍是
  再跑一次 `install`。`dictionary.txt` 是安装时的快照：0.22 起 `doctor` 会把安装后
  又改过的字典报成 `warn`（`install` / `runtime` 两行），但同样不会自动更新，改完字典必须
  重跑 `install` 才会生效。
- 0.31 起安装/卸载先检查 `yakusha/native` 与每个目标文件的 realpath，指向项目外的符号链接/junction 直接 `E_IO` 拒绝；组件复制与 `dictionary.txt` / `manifest.json` 写入走临时文件 + rename，不会穿透已有硬链接/符号链接写外部文件。
- 只提取玩家可读的位置：事件指令 401 / 405 / 102 / 101 与数据库字段 320。
  Ruby 脚本（codeobj）不碰。
- 归档（`.rgssad` / `.rgss2a` / `.rgss3a`）与散装 `Data/` 目录只读一边，不合并。
- Ruby Marshal 只认 4.x 版本。
- 一款 RGSS3 / VX Ace 商业游戏实测：644MB 归档、394 个数据文档、31,730 条唯一串、
  0 条解不开、约 380ms。

## Kirikiri（KRKR）

- 0.74 起有 patch 覆盖归档交付层：`install` 写 `data/patch.xp3`（只含已译 `.ks`）与
  `yakusha/krkr-patch.json`，`uninstall` 只删这两个文件，游戏自己的 `data.xp3` 一个字节都不改；
  既有 `patch.xp3` 时自动顺延到 `patch2.xp3`。引擎按 `data.xp3` → `patch.xp3` → `patch2.xp3`
  的顺序加载，后加载的同名文件覆盖前面的。只支持标准未加密 XP3；krkr2 / krkrz 的加密变体
  读不出来，也不在交付范围内。
- 2026-12-26 起 `yakusha/krkr-patch.json` 同时记录 `imageHash`（已审核图片替换项的稳定路径与内容摘要）；`doctor` / `patchStatus` 在已审核替换图增删或改动后给出 `imagesStale` 警告并提示重装，旧清单无该字段时保持原文本过期逻辑。GUI 审核登记与自动 OCR 替换写入 `sourceSha256` / `replacementSha256`，安装时对带哈希的条目同时复核原图与替换图，源图因游戏更新变化、替换图被直接改动或归档内路径歧义都会拒绝交付并要求重新审核；旧的手写 `image-overrides.json` 条目无哈希时仍按原规则兼容。`image-overrides.json` 的 `replacement` 必须是游戏根目录内的普通图片文件（相对或绝对路径均可），按 realpath 复核并拒绝 `..` 逃逸、目录、符号链接/junction 与硬链接；越界旧配置在加载或安装时给出明确错误且不会读取或写入项目外内容。仍需人工确认模糊候选。
- 0.77 起一款商业游戏上做过运行时全量翻译实测：`install` 落 `patch2.xp3`（10125 条目 / 44 个
  `.ks`），启动后对白显示译文，`uninstall` 返回 `removed: true`、只回收该归档，原归档字节不变。
- 只读标准 XP3 索引；被外部工具改过索引的归档（Hxv4 形态）报
  `E_UNSUPPORTED`，不猜测、不重建索引。
- 0.76 起，整款游戏一条可读串都读不出时（索引全部加密、条目全部越界等），`scan` 以
  findings 结束：信封 `ok: false`、退出码 1，文本模式逐条打 `UNDECODED` 行，再加一行
  `WARNING` 汇总。0.76 之前这种情况会静默成功（退出码 0），看起来像「没有文本可翻」。
  部分归档读不出、但仍有可读文本时结果照旧（`ok: true`、退出码 0），只多打提示。
- 损坏或恶意归档有尺寸上限：索引流与单个条目最多解到 64 MiB，索引或段的位置必须
  落在归档文件内；越界的归档记进 `undecodable`，不会为它分配无界内存。
- 加密变体（krkr2 per-file keys、krkrz cxdec）不解析，条目直接进 `undecodable`。
- `.tjs` 脚本只计数不读内容，可翻译文本只收 `.ks`。
- 编码按 BOM 识别 UTF-16LE/BE，再按 UTF-8 严格解码、Shift_JIS 兜底；解不出的行记进 `undecodable` 继续，不中断。
- 游戏标题与引擎版本藏在加密或可选配置里，0.13 不解析；`scan` / `doctor`
  显示 `(untitled)`。
- 读取器覆盖是合成夹具级测试（条目解包、adler-32 校验、行分类、标签剥离）加上
  0.16 的真实归档复核（两款商业归档全条目 adler-32 与长度校验通过、六款游戏 scan
  实测；改版索引与变换头归档只验证到干净报错）。运行时全量翻译这一档由 0.77 的
  真机验收补上（见上）。

## 通用边界

- 桌面快捷方式卸载清理默认只删除当前用户 Windows Desktop Known Folder 直接子层中的受管普通 `.lnk`，按最终目录路径核对桌面重定向/OneDrive、中文与空格、长名称/8.3 短路径及大小写；不信任清单中的桌面路径或环境变量，不扫描未记录文件，不删除子目录、相邻前缀目录、junction/symlink 或硬链接项。测试专用桌面注入只用于隔离验收，生产默认路径不读取清单或普通环境变量中的桌面目录。
- 存档能力（2026-12-26 范围校正）：默认界面、安装、重装、启动、创建快捷方式、更新和卸载只使用游戏自身已知存档路径；首次双入口设置会在内部校验本地存档并保留一份安全备份，安装/更新/卸载不修改原存档。独立中文版、双向存档迁移、外部存档目录和手动备份已冻结为兼容维护，默认界面不暴露，也不作为路线图扩展方向。旧 `yakusha/save-paths.json`（schema 1/2）、既有 `external/`/`external/N/` 备份格式、旧 GUI IPC/CLI 与引擎层显式接口保持兼容；旧配置缺失、损坏或指向不存在目录时默认流程不会读取它、不会因此失败，也不会删除、迁移或改写旧配置、备份和存档。

- 模型译文是机器产出，发布前必须人工校对；`verify` 十一条判据只能拦截常见模式
  （回声译、转义码、占位符、槽位、行数、行宽、假名残留、英文源残留、繁简混排、说话人、
  被拒条目），不能替代校对。
- config / export / launch 已实现，attach（接管运行中的进程）仍是桩，
  能力表里 `attach: false`，没有 CLI 入口（GUI 也没有）。
- 发布渠道只有 `--json` 与文本两种输出：`--json` 是扁平单行 JSON，退出码 0 / 1 / 2，
  错误码 13 个，冻结于 0.10（详见 `docs/json-contract.md`）；其余 14 条命令
  走同一信封，没有第二种机器可读出口。
- 0.13 起有译文导入：`import` 配合 `export --format tsv / csv` 做表格往返
  （表头 `source` / `target` / `contexts`，UTF-8 BOM + CRLF，round-trip 字节相同）；
  0.15 起还接受 JSONL 与 `--create`，0.17 起条目可带 `engine` / `locator` 溯源字段，
  0.34 起 `export --format jsonl` 也能写出这两个字段（`FORMAT` 仍是 `yakusha/1`）。
  字典 v2 的其余字段仍未拍板，见 `docs/dev/DEVLOG.md`。
- GUI 最小外壳 0.14 已交付（Electron，safeStorage 存 key，能力位驱动按钮灰显）；
  完整字典编辑界面等仍未做，见 `docs/gui.md`。
- MZ / MV 的项目根搜索会跟随目录链接（Windows junction、符号链接）：指向游戏的链接
  也算命中，命令按链接路径报告；搜索时用 `realpath` 去重并防环，链接指回上层目录
  不会无限递归，层数上限仍是 3 层。链接指到别的卷或游戏目录之外时，按真实路径照常
  读取。
- 只在 Windows 10/11 x64 上支持与验收；Linux、macOS、WSL、Wine、Proton 不作为
  受支持环境。
