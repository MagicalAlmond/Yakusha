# 开发交接文档（DEVLOG）

## 2026-12-28 · RPG Maker 自定义选项帮助文本

- 基线 `f6c20b9`。MZ 1.7 隔离实测中，“始终冲刺”和“触控界面”已显示中文，底部帮助仍是日文。游戏把帮助保存在 `data/SystemTexts.json` 的顶层对象中，原有数组数据库规则提取了 0 项。
- 提取器与安装生成的运行时共用 12 个完整字段名，保留 `OptioonsHelp_` 的原始拼写。只读取这些字段的字符串值，运行时跳过只读属性和访问器。旧项目需重新提取、翻译、校验并安装。
- 三项合成回归在基线上失败。修复后 Node 24.24.0 的九份相关测试共 165 项通过，覆盖位置记录、同文非目标字段、离线翻译、控制符校验和安装后的引擎加载。

## 2026-12-26 · Ren’Py 和 Kirikiri 译文换行保留双写转义

- 基线 `b836e76`。离线术语译文 `[[返回]` 所在行超过列宽时，换行器把已解码的 `[返回]` 写入词典。Ren’Py 安装脚本因此多出插值，Kirikiri 也会多出一个标签。Ren’Py 的 `{{` 和 `%%` 同样丢失双写。
- 两个引擎的分词结果为每个双写字符保留原串。换行时按可见字符计宽，整对写回。旧词典中已受影响的译文需手动核对。
- 两项新增测试在基线上均失败，修复后 Node 24.24.0 的换行、翻译、审计、引擎配置及 Ren’Py 脚本与运行时测试共 188 项通过。合成项目从明文提取到安装均保留转义及 `[name]`，未启动游戏或 GUI。

## 2026-12-26 · Ren’Py 校验区分转义方括号和真实插值

- 基线 `293d30d`。词法分析已把 `[[戻る]` 识别为可见文字，写入校验和词典审计却用正则把第二个左括号当作插值开头，拒绝 `[[返回]` 并报 `slots` 错误。同一正则对 `[items[index].name]` 只匹配 `[index]`，关闭严格控制符检查时会漏掉外层变量改名。
- 译文校验与词典审计优先使用引擎语法提供的占位符读取函数。Ren’Py 从现有分词结果中读取完整插值，标签参数中的简单占位符仍沿用原规则。其他引擎继续使用原正则。此前被误拒的词条可重新翻译并校验。
- 两项新增回归测试在基线上均失败，修复后 Node 24.24.0 的引擎配置、翻译、审计和语言测试共 104 项通过。另用英文源核对了转义括号、真实变量和 RPG Maker 的 `%1`。未启动游戏或 GUI。

## 2026-12-26 · Ren’Py 明文界面排除纯占位符和符号

- 基线 `b80925a`。仓库内同一组合成快捷菜单在明文中提取了 10 项，编译版为 8 项。明文额外收录了 `[message!tq]` 和 `▸`，项目汇总会直接把它们写入词典。
- 明文和编译界面共用 `hasVisibleScreenText`。明文仅对界面文字和界面指令首参数中的 `_()` 标记检查可见字母或数字，保留转义括号、混合文本和原始行号。对白、菜单、条件和 Python 代码里的翻译标记沿用原规则。
- 两项新增回归测试在固定基线上均失败。修复后两种格式的 8 项内容和顺序一致，Node 24.24.0 的三份提取测试共 80 项通过。未启动游戏或 GUI。

## 2026-12-26 · Ren’Py 编译界面识别转义括号内的文字

- 基线 `0b2a1f2`。合成界面中的 `_("[[戻]")` 和 `"{{Start}"` 在明文中均能提取，编译夹具却返回空列表。原先的正则把转义括号内的文字当成插值或标签，还在嵌套插值 `[a[b].c]` 的第一个右括号处提前结束，误收了整条插值。
- `hasVisibleText` 改用 Ren’Py 已有的 `plainText` 判断是否含可见字母或数字。词典键仍保留原始双括号，纯标签、符号和插值跳过。受影响项目可重新执行 `extract` 补提。
- 两项新增测试在修复前均失败，修复后 Node 24.24.0 的三份 Ren’Py 提取测试共 78 项通过。编译夹具只在内存中替换等长表达式，未启动游戏或 GUI。

## 2026-12-26 · Ren’Py 明文提取排除字节串

- 基线 `173d311`。同一组合成界面表达式 `_(B"Bytes")` 和 `b"BadData"` 在编译夹具中均跳过，明文却提取了两个词条。扫描器丢失了 `b` 前缀信息，还会把菜单里的 `rb"Packet":` 当成说话人和对白。
- 扫描时标记紧邻引号的 `b`、`br`、`rb` 前缀，不区分大小写。各类文本在解码前统一跳过字节串。用空格分隔的同名说话人、普通文本、标签和插值仍保留。
- 新增两项测试在修复前均失败，修复后 Node 24.24.0 的三份 Ren’Py 提取测试共 76 项通过。合成项目的词典键从六个减至 `Visible` 和 `Hello` 两个，未启动游戏或 GUI。

## 2026-12-26 · Ren’Py 编译界面补提带前缀的固定文本

- 基线 `8a74424`。同一组合成界面表达式 `_(rf"A\nB")` 和 `Fr"画面"` 在明文脚本中能提取两项，编译夹具中却返回空列表。`screenStringLiteral` 只允许无前缀或 `u` / `U` 前缀。
- 编译界面允许 `r`、`f`、`fr`、`rf` 前缀及大小写组合。原始字符串保留反斜杠，其他字符串沿用已有转义解析。带花括号的格式化模板与字节串仍跳过。受影响项目可重新执行 `extract` 补提。
- 回归测试仅在内存中对合成编译夹具替换等长表达式，核对插件标记和普通界面文本。修复前明文与编译结果对照失败，修复后 Node 24.24.0 的三份 Ren’Py 提取测试共 74 项通过。未启动游戏或 GUI。

## 2026-12-26 · Ren’Py 明文提取识别 fr 和 rf 组合前缀

- 基线 `31d2705`。扫描器只识别单字母前缀，合成脚本中的 `e fr"第{number}章"` 和 `RF"選択{number}":` 被误收为对白，`_(rf"固定\n文")` 则漏提。
- 仅当 `fr` 或 `rf` 紧邻引号时按组合前缀处理，不区分大小写。沿用花括号过滤规则，固定文本保留反斜杠。前缀与引号之间有空格时仍可作为说话人名称。
- 两项新测试在修复前均失败，修复后 Node 24.24.0 的三份 Ren’Py 提取测试共 72 项通过。合成项目确认动态模板不入词典、固定选项归入菜单，未启动游戏或 GUI。

## 2026-12-26 · Ren’Py 对白和菜单也跳过格式化模板

- 基线 `71bef0e`。复核发现 `pushUnits` 只对 `string` 和 `screen` 检查模板，仍将 `e f"第{number}章"` 和菜单 `f"選択{number}":` 的模板原样收进词典。
- 移除提取类型限制，所有明文入口共用相同检查。新增对白与菜单回归测试，修复前两项均失败，覆盖具名对白、旁白、字面量说话人、固定 f 字符串、普通标签与插值及其行号。

## 2026-12-26 · Ren’Py 明文提取跳过带花括号的 Python 格式化模板

- 基线 `d45708c`。合成脚本设置 `number = 3` 后，`_(F"第{number}章",)` 的参数值为「第3章」，提取器却把「第{number}章」当成词典键。角色名和界面文字也会误收同类模板。
- 词法扫描保留 `f` / `F` 前缀信息。角色名、翻译标记及界面文字含此前缀和花括号时跳过，不求值。无花括号的固定名称、普通字符串中的标签和插值照常提取。对白和菜单规则不变。
- 新增回归用例修复前多提取四个模板。修复后 Node 24.24.0 的三份 Ren’Py 提取测试共 68 项通过，合成项目词典保留了普通插值与标签。未启动游戏或 GUI。

## 2026-12-26 · Ren’Py 翻译标记带尾逗号时漏提原文

- 基线 `536ff1b`。提取器漏掉了合成明文脚本 `Character(_("案内人",))` 中的「案内人」和合成编译界面 `_("Start",)` 中的「Start」。明文解析器要求字面量后紧跟右括号，编译界面解析器把尾逗号送入字面量解析器。
- 明文与编译界面沿用各自的翻译标记识别规则，在单个字面量后允许一个尾逗号。多参数、拼接表达式和缺失右括号的调用仍跳过。受影响项目可重新执行 `extract` 补提。
- 两条新增回归测试在修复前均失败，修复后 Node 24.24.0 的三份 Ren’Py 提取测试共 67 项通过。编译夹具只在内存中替换等长表达式，未启动游戏或 GUI。

## 2026-12-26 · Ren’Py 条件菜单提取选项原文

- 基线 `83ccb27`。合成项目中的 `"森へ行く" if route == "forest":` 曾把 `forest` 写入提取结果，漏掉「森へ行く」。`spokenString` 查找字面量说话人之后的对白时越过了菜单条件。
- 仅在菜单中遇到顶层 `if` 关键字时停止查找。保留条件之前的选项、行号和原有的字面量说话人处理。受影响项目可重新执行 `extract` 补提选项。
- 比较和成员判断均有合成回归用例，项目夹具同时覆盖提取单元与词典键。修复前 3 项失败，修复后 Node 24.24.0 下两份提取测试共 44 项通过。未启动游戏或 GUI。

## 2026-12-26 · MV/MZ 第三方插件参数按原文批准

- 基线 `58ca497`。合成 MZ 项目复现了误译。安装后将 `SafeMenu.Caption` 从「メニュー」改成「新規開始」，旧规则会直接使用其他上下文的「开始游戏」。
- 安装只从当前候选中选取原文、插件字段上下文和有效译文都匹配的条目。`RULES.pluginFields` 记录原文，运行时发现字段值改变会保留原文。`status` 和 `doctor` 共同核对原文，旧版仅有插件名及字段名的清单会提示重装。
- 新增 MZ 原文变化、重新提取与重装测试，以及 MV 旧版清单升级测试。用 Node/vm 检查实际生成的运行时，未启动游戏或 GUI。

## 2026-12-26 · Kirikiri 图片替换路径边界收紧（Yakusha开发 群）

**基线**　`5a36302e72994e0260325c714af27bfc1c79358b`（固定 `origin/main`）；本地分支 `feat/krkr-replacement-boundary`，从该 SHA 新建，只追加本地提交，未推送、未开 PR、未改写历史。工作树从固定基线新建，不修改主目录旧稿或其它 worktree，严格限定翻译主线，未触碰存档管理入口、`save-paths.json`、独立中文版、迁移、外部目录、手动备份、C# 或 `.exe`。

- **选择理由**　`src/engines/krkr/assets.js` 的 `loadImageOverrides` 仅把相对 `replacement` 相对项目根解析，`saveImageOverride` 允许任意绝对路径或 `..` 越界路径，`buildImageOverrides` 直接 `fs.readFileSync(row.replacement)` 并把字节写入交付 patch；旧配置也可能留在项目外。这是确定性的项目外文件读取与交付风险，可用合成项目完全复现。
- **实现边界**　新增 `resolveReplacement(project, raw)` 统一三处入口：先拒绝 `..` 与盘符相对路径，再按词法路径与 `realpath` 双重复核目标位于项目根内；逐段 `lstatSync` 拒绝符号链接/junction，目标必须为普通文件且 `nlink === 1`；图片扩展名仍需匹配。`loadImageOverrides` 把越界、缺失、链接、目录、硬链接或非法配置转成 `problems` 并跳过该行；`saveImageOverride` 以 `E_IMAGE_REPLACEMENT` 拒绝并保留原配置；`buildImageOverrides` 在读取前再校验一次，防止加载后篡改。合法的项目内相对路径与绝对路径均通过，写入配置时统一规范化为项目内相对路径。保留双哈希、尺寸核对、手动优先、自动 OCR、重复/歧义源校验与旧无哈希配置兼容。
- **测试**　`test/krkr-assets.test.js` 与 `test/krkr-patch.test.js` 共新增 2 条合成测试：登记时拒绝项目外绝对/相对路径、junction、硬链接、目录与 JSON 配置自身；项目内合法相对与绝对路径仍通过并写入正确补丁字节；手工改成越界路径的旧 `image-overrides.json` 在 `loadImageOverrides`/`buildImageOverrides`/`installPatch` 均被拒绝（`E_IMAGE_CONFIG`）且不生成 patch。总计 1336/1336（较基线 +2）。
- **文档**　更新 `docs/limitations.md`、`docs/commands.md`、`docs/gui.md`、`CHANGELOG.md` 与本节。
- **门禁与结果**　工作树 `git diff --check` 无问题；从提交后的固定 SHA 在干净 `%TEMP%` 用 `git archive` 导出无 `.git`、`node_modules`、`native/prebuilt` 的目录，顺序以 Node 24.24.0 与 Node 22.24.0 完整运行 `node --test --test-reporter=spec "test/*.test.js"` 均为 **1336/1336** 通过（清除 `NODE_USE_ENV_PROXY`，`TEMP`/`TMP` 指向工作区内干净目录）；提交内容扫描无禁用商业汉化工具专名及禁用缩写。工作树 clean。
- **未验项**　未启动真实 Kirikiri 游戏或 Electron GUI，未做真实文件选择器点击或实机画面验收；路径边界由合成 XP3/PNG、临时目录链接/硬链接与 `installPatch` 验证。

## 2026-12-26 · MV/MZ 插件参数命令层 translate 闭环测试（Yakusha开发 群）

**基线**　`90318c3de3634c2d0a33fe744a79cd90038e72e5`（固定 `origin/main`）；本地分支 `feat/plugin-command-loop-test`，从该 SHA 新建，只追加本地提交，未推送、未开 PR、未改写历史。工作树从固定基线新建，不修改主目录旧稿或其它 worktree，未触碰存档管理入口、`save-paths.json`、独立中文版、迁移、外部目录、手动备份、C# 或 `.exe`。

- **选择理由**　`90318c3` 的端到端测试虽覆盖 `extract → translate → install → runtime`，但翻译步骤直接调用 `translateDictionary(glossaryOnly:true)`，绕过了 `src/cli/runner.js` 的 `commandTranslate`。本轮只补真实命令层覆盖，不扩大功能范围。
- **实现与结论**　`test/mv-popups.test.js` 新增 1 条常驻测试：合成 MZ 项目与 `SafeMenu:Caption` 候选，执行 `runCommand("extract")` → `runCommand("translate", ..., {flags:{provider:"mock",context:"plugins.js:"}})`（由 `createProvider("mock")` 注入离线 mock provider，不联网）→ `runCommand("install")` → 生成插件在 Node/vm 中读取磁盘词典。断言候选写入词典 `plugins.js:SafeMenu:Caption` 且译文为 `译:メニュー`，安装生成 `RULES.pluginFields: [{plugin:"SafeMenu",field:"Caption"}]`，运行时 `PluginManager.setParameters` 精确替换 `Caption`。**未发现产品缺陷**，因此不改产品代码、不改 C#/exe、不扩大提取范围。
- **门禁与结果**　工作树 `git diff --check` 无问题；从提交后的固定 SHA 在干净 `%TEMP%` 用 `git archive` 导出无 `.git`、`node_modules`、`native/prebuilt` 的目录，顺序以 Node 24.24.0 与 Node 22.24.0 完整运行 `node --test --test-reporter=spec "test/*.test.js"` 均为 **1334/1334** 通过（清除 `NODE_USE_ENV_PROXY`，`TEMP`/`TMP` 指向工作区内干净目录）；提交内容扫描无禁用商业汉化工具专名及禁用缩写。工作树 clean。
- **未验项**　未启动真实游戏或 Electron GUI，未做真实模型服务翻译或实机画面验收；命令层路径以离线 mock provider 与合成项目验证。

## 2026-12-26 · 提取到安装闭环审计与 Kirikiri 审核替换图哈希守卫（Yakusha开发 群）

**基线**　`f5169d6a2b6ca68c0e90b8834bc1560566259a24`（固定 `origin/main`）；本地分支 `feat/translation-audit-pass2`，从该 SHA 新建，只追加本地提交，未推送、未开 PR、未改写历史。工作树从固定基线新建，不修改主目录旧稿或其它 worktree，未触碰存档管理入口、`save-paths.json`、独立中文版、迁移、外部目录、手动备份、C# 或 `.exe`。

- **短只读审计与选择理由**　按交接清单逐项核对并做合成探针：
  1. **MV/MZ 第三方插件参数提取 → 翻译 → 安装闭环**：代码证据与合成探针均确认已闭环，`collectPluginParamCandidates` 随 `extract` 写入 `plugins.js:<插件>:<字段>` 上下文，`translate` 不按上下文排除，`install` 从已译词典生成 `RULES.pluginFields`，运行时精确替换。本轮补一条常驻端到端测试固化该闭环，不改动其提取范围。
  2. **Kirikiri patch 清单与审核/OCR 登记一致性（选中）**：`e1d96b6` 已给 `krkr-patch.json` 加 `imageHash` 并让 `doctor` 报 `imagesStale`，但 `src/engines/krkr/assets.js` 存在字段不对称：`saveImageOverride` 只对 `options.automatic === true` 写 `sourceSha256`/`replacementSha256`，而 GUI 审核登记（`gui/image-tools.js` 的 `writeReviewedImageOverride`）与自动 OCR 登记都经过 `saveImageOverride`；`buildImageOverrides` 也只校验自动条目的哈希。结果是**已审核的手动替换图在源图因游戏更新变化、或替换 PNG 被直接改动后，仍会被静默装进 patch**。该缺陷由合成 XP3+PNG 确定复现，修复不扩大提取范围、不改 C#/exe、不涉及真实游戏猜测。
  3. **RGSS 词表播种/doctor 边界**：`glossaryOnly` 经 `validateTranslation` 后用 `dict.addEntry` 标 `seeded`，`doctor` 的 `sync` 与 `dict.prune` 均排除 `seeded`，未发现可合成复现缺陷；绘制钩子属 C#/exe，不改。
  4. **Ren'Py 命名字符显示名**：`define e = Character("...")` 未加 `_()` 时是否经现有 `translate schinese strings:` 生效，无真实引擎证据，跳过猜测式覆盖。
- **实现边界**　`saveImageOverride` 对所有新登记条目写 `sourceSha256` 与 `replacementSha256`，仅自动 OCR 条目另带 `automatic: true`；`loadImageOverrides` 读取两类条目的哈希；`buildImageOverrides` 对任何带哈希的条目复核原图、替换图与归档内路径歧义，源图变化或替换图被直接改动时记入 `problems` 且不交付该图，`installPatch` 因而以 `E_IMAGE_CONFIG` 停止并提示重新审核。`patchStatus` 的 `imageHash`/`imagesStale` 与 `doctor` 诊断沿用 `e1d96b6`，自动反映这类拒绝后的过期状态。旧的手写 `image-overrides.json` 条目不含哈希时继续按原规则兼容，不改写用户既有配置。
- **测试**　`test/krkr-patch.test.js` 更新图片过期测试并新增 1 条守卫测试：合成 1×1 PNG 与 `.ks` 的 XP3，审核替换图登记后断言配置含双哈希且无 `automatic` 标记；直接改替换 PNG 或更新原 XP3 中的源图时，`buildImageOverrides` 报审核过期、`installPatch` 拒绝 `E_IMAGE_CONFIG`、配置行保留供重审；重新登记后交付恢复。`test/mv-popups.test.js` 新增 1 条闭环测试：`extract` → `translateDictionary(glossaryOnly)` → `install` → 生成插件在 Node/vm 中读取磁盘词典并完成 `Caption` 精确替换。总计 1333/1333（较基线 +2）。
- **文档**　更新 `docs/limitations.md`、`docs/commands.md`（`images` 与 `doctor` 段）、`CHANGELOG.md` 与本节。
- **门禁与结果**　工作树 `git diff --check` 无问题；从提交后的固定 SHA 在干净 `%TEMP%` 用 `git archive` 导出无 `.git`、`node_modules`、`native/prebuilt` 的目录，顺序以 Node 24.24.0 与 Node 22.24.0 完整运行 `node --test --test-reporter=spec "test/*.test.js"` 均为 **1333/1333** 通过（本机 Windows 验证将 `TEMP`/`TMP` 指向工作区内干净目录，并清除 `NODE_USE_ENV_PROXY` 以避免 Node 22 的代理实验警告污染测试 stderr）；提交内容扫描无禁用商业汉化工具专名及禁用缩写。工作树 clean。
- **未验项**　未启动真实 Kirikiri 游戏或 Electron GUI，未做实机标题按钮画面验收；审核替换图哈希守卫由合成 XP3/PNG、`buildImageOverrides`、`installPatch` 与 `doctor` 验证，MV/MZ 闭环由合成项目与 Node/vm 运行时验证。RGSS 与 Ren'Py 本轮未扩张覆盖范围。

## 2026-12-26 · 第二轮缺口审计：MV/MZ `status` 与 `doctor` 批准清单诊断一致性（Yakusha开发 群）

**基线**　`e1d96b6bf3270e943899ed08ebbf56b3c689c680`（固定 `origin/main`）；本地分支 `feat/translation-audit-pass2`，从该 SHA 新建，只追加本地提交，未推送、未开 PR、未改写历史。工作树从固定基线新建，不修改主目录旧稿或其它 worktree，未触碰存档管理入口、`save-paths.json`、独立中文版、迁移、外部目录、手动备份、C# 或 `.exe`。

- **短只读审计与选择理由**　复核四个建议方向后只选一个确定性缺陷：
  - **Kirikiri 补丁/图片替换过期诊断**已在 `e1d96b6` 用 `imageHash` 收口，`patchStatus` 与 `doctor` 一致，无新缺口。
  - **RGSS 词表播种/doctor 边界**：`translate.js` 的 `glossaryOnly` 通过 `validateTranslation` 后用 `dict.addEntry` 标 `seeded`，`doctor` 的 `sync` 与 `dict.prune` 都排除 `seeded`，未发现可合成复现的确定性缺陷；原生绘制钩子属 C#/exe，本轮不改。
  - **Ren'Py 命名字符显示名**：`define e = Character("...")` 未加 `_()` 时是否经现有 `translate schinese strings:` 生效，需要真实引擎行为证据，本轮跳过猜测式覆盖。
  - **MV/MZ 一致性有明确代码证据**：`commandStatus` 只在 `installedFields !== null` 时计算 `needsReinstall`，而 `rmDiagnostics` 在 `installedFields === null && currentApproved.length > 0` 时已报 `plugin-fields` 警告。已安装旧运行时缺少 `RULES.pluginFields` 且词典已有已批准候选时，`status` 误报无需重装，与 `doctor` 直接矛盾。该缺陷可由合成项目复现，修复侵入小、无新增提取或执行风险。
- **实现**　`src/cli/runner.js` 的 `commandStatus` 复用 `approvedPluginFields` 与 `rmDiagnostics` 相同判定：旧运行时无批准清单且当前词典有批准项时，`needsReinstall: true` 并打印 `installed runtime approval list is stale - run install again`；批准清单非空但内容不同（或旧清单有残留）时保持原有提示。不改运行时插件、候选过滤、批准清单生成或安装/卸载文件所有权。
- **测试**　`test/mv-popups.test.js` 新增 1 条：合成 MZ 项目安装当前运行时后 `status.needsReinstall=false`；剥掉已安装插件的 `RULES.pluginFields` 模拟旧运行时，断言 `status.needsReinstall=true`、`approvedInRuntime=0`、提示行出现且 `doctor` 报 `plugin-fields` 警告；重装后两者同时恢复干净。总计 1331/1331（较基线 +1）。
- **文档**　更新 `docs/commands.md`（`status` 段）、`CHANGELOG.md` 与本节。
- **门禁与结果**　工作树 `git diff --check` 无问题；从提交后的固定 SHA 在干净 `%TEMP%` 用 `git archive` 导出无 `.git`、`node_modules`、`native/prebuilt` 的目录，顺序以 Node 24.24.0 与 Node 22.24.0 完整运行 `node --test --test-reporter=spec "test/*.test.js"` 均为 **1331/1331** 通过（本机 Windows 验证将 `TEMP`/`TMP` 指向工作区内干净目录，并清除 `NODE_USE_ENV_PROXY` 以避免 Node 22 的代理实验警告污染测试 stderr）；提交内容扫描无禁用商业汉化工具专名及禁用缩写。工作树 clean。
- **未验项**　未启动真实游戏或 Electron GUI，未做真实旧用户安装与词典升级演练；一致性由合成项目、`status` 命令输出、`rmDiagnostics` 与 CLI 测试验证。RGSS 与 Ren'Py 本轮未扩张覆盖范围。

## 2026-12-26 · 翻译主线缺口审计与 Kirikiri 已审核图片替换过期诊断（Yakusha开发 群）

**基线**　`d6a5708513f59b17fe2ebdc3df7d1ee145043854`（固定 `origin/main`）；本地分支 `feat/translation-gap-audit`，从该 SHA 新建，只追加本地提交，未推送、未开 PR、未改写历史。工作树从固定基线新建，不修改主目录旧稿或其它 worktree，未触碰存档管理/外部目录/手动备份。

- **短只读审计与选择理由**　按 `docs/dev/DEVLOG.md` 顶部、`docs/roadmap.md`、`docs/limitations.md` 与 `docs/games.md` 的 M8 记录，核对四个优先方向后选择 Kirikiri 已审核图片替换的安装可追溯性：
  - MV/MZ 运行时参数刷新与诊断已在 `2c33e2a` 与 `d6a5708` 收口，`status`/`doctor` 与安装批准清单一致，本轮不重复扩张。
  - RGSS 词表播种边界（`translate.js` 的 `glossaryOnly`、`dict.addEntry` 的 `seeded` 标记与 `doctor` 的 `sync` 排除）未发现可合成复现的确定性缺陷；原生绘制钩子匹配逻辑属 C#/exe，本轮不改。
  - Ren'Py 命名字符显示名（`define e = Character("...")`）是否在未加 `_()` 时经 `translate schinese strings:` 在真实引擎中生效，无法在无实机条件下确定，拒绝猜测式覆盖。
  - **Kirikiri 有明确代码证据缺口**：`src/engines/krkr/patch.js` 的 `dictionaryHash()` 只哈希 `krkrPairs()` 文本对，不包含 `buildImageOverrides()` 的已审核替换图；`patchStatus()` 与 `doctor` 因此无法发现「只改了已审核替换图、未改字典文本」的过期安装，玩家审批新图后不知道必须重装 patch。该缺口用户价值明确、可用合成 XP3+PNG 完整验收、不扩大提取/执行/安全风险，也不改 C#/exe。
- **实现**　`buildPatchFiles` 计算 `imageHash`（按路径排序的替换图 `{name, sha256}` 稳定摘要），`installPatch` 写入 `yakusha/krkr-patch.json` 的 `imageHash` 并在 `changed` 判定中加入对比；`patchStatus` 独立复核当前 `buildImageOverrides` 的 `imageHash`，返回 `imagesStale`；`src/services/doctor.js` 对 `imagesStale` 给出 `install` / `runtime` 的 `warn`，文案区分「字典已改」「已审核图片替换已改」「两者都改」，旧清单无 `imageHash` 时按原文本过期逻辑兼容。未新增 GUI 入口，未改安装/卸载文件所有权，默认安装/卸载仍只动受管文件。
- **测试**　`test/krkr-patch.test.js` 新增 1 条：合成 1×1 PNG 与 `.ks` 的 XP3，审核替换图后安装，断言清单 `imageHash` 与 `patchStatus` 干净；只改替换图片节、不改字典文本，断言 `dictionaryStale:false`、`imagesStale:true`、`doctor` 报 `reviewed image replacements have changed` 警告；重装后 `changed:true`、`imageHash` 变化且过期标记清零。总计 1330/1330（较基线 +1）。
- **文档**　更新 `docs/limitations.md`、`docs/commands.md`（doctor 段）、`CHANGELOG.md` 与本节。
- **门禁与结果**　工作树 `git diff --check` 无问题；从提交后的固定 SHA 在干净 `%TEMP%` 用 `git archive` 导出无 `.git`、`node_modules`、`native/prebuilt` 的目录，顺序以 Node 24.24.0 与 Node 22.24.0 完整运行 `node --test --test-reporter=spec "test/*.test.js"` 均为 **1330/1330** 通过（本机 Windows 验证将 `TEMP`/`TMP` 指向工作区内干净目录，并清除 `NODE_USE_ENV_PROXY` 以避免 Node 22 的代理实验警告污染测试 stderr）；提交内容扫描无禁用商业汉化工具专名及禁用缩写。工作树 clean。
- **未验项**　未启动真实 Kirikiri 游戏或 Electron GUI，未做实机标题按钮画面验收；已审核替换图的过期提示由合成 XP3/PNG、`patchStatus` 与 `doctor` 命令验证，自动 OCR 替换的 `sourceSha256`/`replacementSha256` 与尺寸守卫沿用既有测试。

## 2026-12-26 · MV/MZ 第三方插件参数候选可发现性与批准清单刷新诊断（Yakusha开发 群）

**基线**　`2c33e2ad163f8945a7526cf858aa416e9ba3b1e0`（固定 `origin/main`）；本地分支 `feat/plugin-candidate-discoverability`，从该 SHA 新建，只追加本地提交，未推送、未开 PR、未改写历史。工作树从固定基线新建，不修改主目录旧稿或其它 worktree。本轮严格限定在翻译主线，未新增存档管理、外部目录或手动备份入口。

- **选择理由**　上一轮合入的 `plugins.js:<插件>:<字段>` 候选与 `RULES.pluginFields` 批准清单只在字典/install 时可见：玩家 translation 后仍看不到哪些候选已译/待译，也不知道批准清单是否过期；`popupIndex` 仍只识别硬编码菜单插件，导致通用候选插件可能排在运行时之后；`doctor` 只查 `--embed` 字典快照，不查非 embed 批准清单。按交接建议做保守可验证的收口，不扩张提取范围，也不改 C#/exe。
- **实现取舍**　沿用现有 `status` 与 `doctor` 输出，不新增 GUI 入口或词典字段。
  1. **可发现且可复核**：`src/core/popups.js` 新增 `pluginCandidateSummary`，按候选上下文逐项给出 `{plugin, field, text, status:"translated"|"pending", approved}` 及总数；`src/cli/runner.js` 的 `commandStatus` 在 MV/MZ 下打印 `plugin params: ...` 并在载荷中返回 `pluginCandidates`（含 `approvedInRuntime` 与 `needsReinstall`）；`gui/renderer/renderer.js` 的状态摘要与中英文 `i18n.js` 同步展示候选数和重装提示。GUI 现有的「状态」按钮即可看到，无需查字典。
  2. **依赖顺序与刷新提示一致**：`popupIndex` 扩大到识别通用安全候选，安装时继续把运行时排在目标插件之前；`rmDiagnostics` 的 `popup-order` 额外要求 `translateApprovedParams`，新增 `plugin-fields` 检查逐项比较已安装 `RULES.pluginFields` 与当前词典派生的 `approvedPluginFields`，在翻译新候选、插件禁用/改名、字段重命名或旧运行时缺少批准支持时记 `warn` 并提示重新 `extract` → `translate` → `install`。`installPayload.pluginFields` 暴露已安装清单。
  3. **边界保持**：候选过滤、批准清单生成、运行时精确替换、token 顺序校验与 `PluginManager.setParameters` 仅改批准字段均不变；默认安装/卸载仍只动受管文件，不触碰存档。
- **测试**　`test/mv-popups.test.js` 新增 4 条：`status` 候选摘要与输出行、`doctor` 过期批准清单（翻译新候选/字段重命名/禁用插件）与旧运行时诊断、重复原文跨上下文只批准选定字段、双语输入与嵌套 JSON 排除。总计 1329/1329（较基线 +4）。
- **文档**　更新 `docs/limitations.md`、`docs/commands.md`（`status` 与 `doctor` 段）、`CHANGELOG.md` 与本节。
- **门禁与结果**　工作树 `git diff --check` 无问题；从提交后的固定 SHA 在干净 `%TEMP%` 用 `git archive` 导出无 `.git`、`node_modules`、`native/prebuilt` 的目录，顺序以 Node 24.24.0 与 Node 22.24.0 完整运行 `node --test --test-reporter=spec "test/*.test.js"` 均为 **1329/1329** 通过（本机 Windows 验证将 `TEMP`/`TMP` 指向工作区内目录，并清除 `NODE_USE_ENV_PROXY` 以避免 Node 22 的代理实验警告污染测试 stderr）；提交内容扫描无禁用商业汉化工具专名及禁用缩写。工作树 clean。
- **未验项**　未启动真实游戏或 Electron GUI，未做真实窗口点击、真实第三方插件参数实机显示或旧用户词典升级演练；候选发现性与刷新提示由 CLI/runner、诊断与 Node/vm 运行时合成项目验证。

## 2026-12-26 · MV/MZ 已启用第三方插件参数文本的保守候选与显式批准翻译（Yakusha开发 群）

**基线**　`3e01bb046a4cb81ae926d4f683a816552d67cd63`（固定 `origin/main`）；本地分支 `feat/plugin-param-translation`，从该 SHA 新建，只追加本地提交，未推送、未开 PR、未改写历史。工作树从固定基线新建，不修改主目录旧稿或其它 worktree。本轮严格限定在翻译主线，没有重新引入任何存档管理或外部目录开发。

- **选择理由**　`docs/games.md` 记录 MV-G 的道具获得提示仍夹有日文，来自未提取的第三方插件参数；`src/core/popups.js` 与 `src/plugin/YAKUSHA_Translator.js` 的 `translatePopups` 原先仅覆盖 `GetInformation`、`QuestListMenu_v9` 和少量菜单插件。按上一轮审计结论，这是不依赖罕见商业样本、可合成验收且用户价值最高的翻译缺口。
- **设计决策（验收依据）**　沿用 `pluginsfile.js`/`install.js` 的解析、安装顺序与精确匹配校验，不执行任何插件脚本。
  1. **候选提取**：`src/core/popups.js` 的 `collectPluginParamCandidates` 只扫描 `status === true`、不在既有白名单内且非 Yakusha 自身的插件；按 `plugins.js:<插件>:<字段>` 和 `plugins.js#/<索引>/parameters/<字段>` 记录上下文与精确位置。值必须是 2–120 字符、无首尾空白、含至少两个日文/汉字字符的单行纯文本；排除路径、URL、扩展名、JSON/数组、控制符、占位符、变量/脚本片段、数字/布尔/颜色/字体/开关及内部字段名。单插件最多 20 字段、总量最多 200 条。既有 `GetInformation`/`QuestListMenu_v9`/菜单插件完全保持原行为，零重复上下文。
  2. **为何不会改坏内部开关**：候选从源头就排除内部字段与开关/路径/结构化值；安装时 `approvedPluginFields` 再从已翻译词典条目生成显式 `plugin+field` 清单，并写入插件 `RULES.pluginFields`。运行时 `translateApprovedParams` 只遍历这份清单，先检查 `$plugins` 中该插件 `status === true`，再以 `safePluginParam` 复核当前源值与译文，且复用 `validPluginPopup` 的 token 顺序校验；`PluginManager.setParameters` 只改批准字段并保留其他字段原值。即使某字段后续被改成开关/路径，或有人手工塞入内部字段名，运行时也会跳过。不扩大词典契约，不新增 GUI 入口；翻译新候选后需重新安装插件/补丁以刷新批准清单。
  3. **嵌套 JSON**：通用扫描明确排除 JSON/结构化参数字符串；仅既有 `QuestListMenu_v9` 保留专用 JSON 层处理，避免重建序列化改变插件字段顺序或转义，已在 `docs/limitations.md` 写明。
- **实现与测试**　改动集中在 `src/core/popups.js`、`src/core/fields.js`（`buildRules` 可选 `pluginFields`）、`src/core/install.js`（安装时从词典生成并注入批准清单）、`src/plugin/YAKUSHA_Translator.js`（`safePluginParam`/`internalPluginField`/`validPluginPopup`/`translateApprovedParams`）。`test/mv-popups.test.js` 新增 5 条、扩展 `test/plugin-runtime.test.js` 与 `test/rules-sync.test.js` 各 1 条：覆盖正反例、禁用插件、既有白名单不重复、数量上限、精确上下文、批准清单生成、多插件共存、运行时精确替换、未批准/内部字段/禁用插件/token 不匹配/无效译文/缺词典跳过以及安装顺序与卸载逐字节恢复。
- **文档**　更新 `docs/limitations.md`（提取边界、排除规则、需人工确认与重新安装、嵌套 JSON 排除）、`docs/release-m8.md`、`docs/engines.md`、`CHANGELOG.md` 与本节。
- **门禁与结果**　工作树 `git diff --check` 无问题；从提交后的固定 SHA 用 `git archive` 导出到无 `.git`、`node_modules`、`native/prebuilt` 的干净目录，按顺序以 Node 24.24.0 与 Node 22.24.0 完整运行 `node --test --test-reporter=spec "test/*.test.js"` 均为 **1325/1325** 通过（本机 Windows 验证将 `TEMP`/`TMP` 指向工作区内目录，并清除 `NODE_USE_ENV_PROXY` 以避免 Node 22 的代理实验警告污染测试 stderr）；提交内容扫描无禁用商业汉化工具专名及禁用缩写。工作树 clean。
- **未验项**　未在真实 RPG Maker MV/MZ 游戏或 Electron GUI 中启动验收；未证明任意第三方插件参数可译，英文单词标签、单行控制符、嵌套 JSON 与图片/自绘文字仍按限制说明排除；批准清单来自当前词典快照，翻译新候选后未重新安装前不会生效。

## 2026-12-26 · 翻译主线范围收口：默认 GUI 撤下存档管理，失效外部配置不再阻断翻译流程（Yakusha开发 群）

**基线**　`721996acc198f8b07ffcb568ba8f770b3a566fef`（固定 `origin/main`）；本地分支 `feat/translation-scope-focus`，从该 SHA 新建，只追加本地提交，未推送、未开 PR、未改写历史。工作树从固定基线新建，不修改主目录旧稿或其它 worktree。

- **选择理由**　owner 明确产品聚焦游戏翻译与尽可能直接加载原存档。此前沿 M9 扩展的独立中文版、双向迁移、最多 8 个外部存档目录、逐项管理和手动备份让存档管理喧宾夺主；同时默认安装路径在 `installShared`/`installPortable` 与 GUI `projectState` 中会读取 `yakusha/save-paths.json`，旧配置损坏、缺失或指向不存在目录时会让扫描抛错并以 `unavailable` 阻断双入口安装。本轮先收口默认界面与主流程，再在保证旧数据兼容的前提下切断这条阻断。
- **默认界面与主流程**　`gui/renderer/index.html` 与 `player.js` 撤下创建独立中文版、迁移存档、打开存档、备份存档、打开备份、外部存档目录添加/管理/清除按钮及迁移/外部目录对话框；首页存档区只保留只读的共用存档说明 `player.saveFact` 和本地路径/槽位数 `save-path`。`player.css` 删除对应弹窗样式。扫描、提取、翻译、校验、安装/卸载、本地双入口、原版启动、导出补丁、更新和快捷方式入口不变。中英文 `player.externalPair`、`player.unsafeSaves`、`player.externalPatch` 文案同步说明只备份/使用游戏自身存档，不再提已配置外部目录。
- **后端边界与兼容**　`src/engines/save-files.js` 的 `inspectSaves`/`localSaveState`/`backupLocalSaves` 增加 `{external:false}` 选项；默认 GUI、`projectState`（经 `gui:project-state` 与 `gui:desktop-shortcut` 传入）、`installShared` 和 `installPortable` 全部显式走本地游戏存档路径，完全不读取 `save-paths.json`，因此旧配置缺失、损坏、指向不存在目录或链接时不会阻断安装/重装/启动状态/快捷方式/更新/卸载，也不会删除、迁移或改写旧配置、备份与存档。首次双入口的内部只读校验与安全备份保留。旧 schema 1/2 读取、`external/` 备份格式、`gui:external-saves`/`gui:backup-saves`/`gui:migration`/preload 入口、迁移与外部目录引擎函数继续保留；`src/engines/save-files.js`、`src/engines/migration.js`、`gui/main.js`、`gui/preload.js` 均加注释标明这是冻结兼容面，不得再接回默认流程或继续扩展。`projectState(root, engine)` 与 `sharedState(root)` 省略选项时保留旧外部行为供兼容调用与既有测试使用，默认 IPC 传入 `{external:false}`。
- **测试**　重写 `test/gui-player.test.js`（3 条）以真实 `player.js` 假 DOM 证明默认页不存在上述入口、旧外部状态只显示本地只读状态且不触发存档 IPC、正常启动/快捷方式/安装确认只调用翻译主线命令；扩展 `test/external-saves.test.js`（损坏 JSON、缺失目录 schema 2、相对路径 schema 1 下本地扫描/备份跳过外部配置且保留配置字节，同时默认兼容 API 仍严格报错）；扩展 `test/shared-launch.test.js`（MV/MZ 旧配置损坏时 dry-run、首次双入口、更新、假 spawn 启动路径、卸载均成功并逐字节保留存档与配置）；扩展 `test/portable-engines.test.js`（RGSS/Kirikiri/Ren’Py 同样覆盖 dry-run、安装、更新、状态与卸载并保留配置与存档）；扩展 `test/gui-main.test.js`（MZ 与 RGSS/Kirikiri/Ren’Py 快捷方式路径及 `gui:project-state` 在损坏配置下成功且不改写配置）。`tools/gui-acceptance.mjs` 同步改为断言冻结控件不存在、不再点击手动备份/迁移，仅核对首次内部备份。
- **文档**　更新 `docs/gui.md`（新增存档兼容与默认界面说明，历史迁移/外部目录章节标注冻结兼容）、`docs/roadmap.md`（M9 状态与范围校正，明确存档能力仅服务直接加载原存档、安装更新卸载不碰进度与最小安全备份；独立版、迁移、外部目录和手动备份冻结）、`docs/limitations.md`、`docs/games.md`、`CHANGELOG.md` 与本节。
- **门禁与结果**　工作树 `git diff --check` 无问题；从提交后的固定 SHA 用 `git archive` 导出到无 `.git`、`node_modules`、`native/prebuilt` 的干净目录，按顺序以 Node 24.24.0 与 Node 22.24.0 完整运行 `node --test --test-reporter=spec "test/*.test.js"` 均为 **1318/1318** 通过（本机 Windows 验证将 `TEMP`/`TMP` 指向工作区内目录，并清除 `NODE_USE_ENV_PROXY` 以避免 Node 22 的代理实验警告污染测试 stderr）；提交内容扫描无禁用商业汉化工具专名及禁用缩写。工作树 clean。
- **未验项**　未启动真实游戏或 Electron GUI；未做真实窗口点击验收（改用真实 `player.js` 在 Node/vm 假 DOM 中的行为测试与 IPC/IPC 状态测试）；启动路径验证为 MV/MZ 假 spawn 与三引擎启动前置状态/快捷方式，三引擎未实际运行 `启动中文版.exe` 预检；旧迁移/外部目录兼容入口仅以既有单元测试覆盖，未做真实旧用户配置升级演练。

## 2026-12-26 · 外部存档管理选择目录失败处理（Yakusha开发 群）

**基线**　`c8159e25f29b84d1708d239c7f0a1e76c6d5afab`（当前 `origin/main`）；本地分支 `fix/external-save-pick-error`，只追加本地提交，未推送、未开 PR、未改写历史。工作树从固定基线新建，不修改主目录旧稿或其它 worktree。

- **选择理由**　PR 评审在刚推送的 `c8159e2` 发现，外部存档管理对话框的添加流程只对 `window.yakusha.pickDirectory()` 使用 `finally` 解锁，若目录选择直接 reject 没有捕获，会留下未处理拒绝且用户看不到失败原因。该缺陷范围小、可稳定复现，适合先补齐失败语义。
- **修复与语义**　`gui/renderer/player.js` 的「添加目录…」处理现在捕获 `pickDirectory` reject：显示 `error.message`，无消息时回退到新增中英文文案 `player.externalPickFailed`，同时更新管理对话框行内状态并弹出错误 toast；`finally` 仍解除 `picking` 锁定并重绘控件，原目录列表和配置保持不变，取消选择返回 `null` 仍保持静默。移动、移除等既有 IPC 失败语义未改。
- **测试**　扩展 `test/gui-player.test.js`（7 → 9 条）：新增「reject 被处理、显示错误、保留列表并解锁后可继续添加」及「无消息 reject 使用本地化回退」两条，并在既有取消用例补充静默断言（无行内错误、无新增 toast）。修复前新用例稳定失败（忽略点击 promise 时触发未处理拒绝，`await click()` 直接抛出 `picker unavailable` / 空拒绝值）；修复后该文件 9/9 通过。
- **门禁与文档**　从新提交固定 SHA 用 `git archive` 导出到无 `.git`、`node_modules`、`native/prebuilt` 的干净目录，按顺序运行 Node 24.24.0 与 Node 22.24.0 的完整 `node --test --test-reporter=spec "test/*.test.js"` 均为 **1318/1318** 通过；`git diff --check` 无问题，提交内容扫描无禁用商业工具名或相关禁用缩写，工作树 clean。同步更新 `docs/gui.md` 与 `CHANGELOG.md` 的行为说明。
- **未验项**　未在真实 Electron 窗口点击验收目录选择器失败路径（以 Node/vm 假 DOM 直接执行 `player.js` 覆盖）；未修改 C#、`.exe` 或原生组件；未推送或创建 PR。

## 2026-12-26 · 有序外部存档目录的逐项管理（Yakusha开发 群）

**基线**　`7b9c7253d2b108b29f50565e81ebc7c6dbc52c59`（当前 `origin/main`）；本地分支 `feat/external-save-manager`，只追加本地提交，未推送、未开 PR、未改写历史。工作树从固定基线新建，不修改主目录旧稿或其它 worktree。

- **选择理由**　上一轮交付了最多 8 个有序外部存档目录，但首页只能追加和“清除全部”，无法逐项移除或调整顺序；而迁移按添加顺序配对，调整顺序只能清空后重新添加，容易误操作。补齐逐项管理是当前最合理、边界最清晰且无需真实游戏样本的确定性缺口；自动发现 AppData/云端、商业 Ren’Py/第三方插件、原生 MZ 宿主和日志窗口文字仍缺少可复现样本或会扩大自动扫描风险，继续留作未验项。
- **UI 与失败语义**　首页在有外部目录时显示「管理外部存档目录…」对话框：逐项列出路径，提供上移、下移、移除和添加目录，最多仍受后端 8 个目录/重复/包含/链接校验约束。每次操作立即通过既有 `gui:external-saves` 数组 IPC 写回；请求期间锁定按钮并显示进行中文案，成功后用返回的 `externals` 刷新列表，失败时保留当前列表、保留旧配置并同时显示行内错误与 toast；关闭对话框时刷新首页状态。原有快速添加、清除全部、旧字符串/`null` IPC 和 schema 1/2 配置保持兼容。
- **测试与文档**　扩展 `test/external-saves.test.js` 验证引擎层重排、移除与 schema 1/2 切换，扩展 `test/gui-main.test.js` 验证数组 IPC 重排、移除以及重复/缺失/游戏目录内/超上限失败时原配置不变，`test/gui-renderer.test.js` 增加 `player.js` 引用 ID 的页面存在性检查。新增 `test/gui-player.test.js`（7 条）以 Node/vm 假 DOM 直接执行 `player.js`，覆盖上移/下移有序发送与行更新、逐项移除保留后端规范化结果、添加追加与 IPC/目录选择异步锁定、取消阻止、失败保留列表与错误提示、关闭刷新并清空状态后重开读取最新列表，以及 `ui.saves.externals`、旧 `ui.saves.external` 字符串和 MV/MZ `shared.externals` 三种数据源；测试暴露并修复了关闭管理对话框后仅刷新状态、未重绘首页路径的问题（关闭回调现调用 `render()`）。全量 `node --test --test-reporter=spec "test/*.test.js"` 在本地 Node 24.14.0 为 **1316/1316** 通过（本地 Windows 验证将 `TEMP`/`TMP` 指向工作区内目录以避开沙箱临时目录删除限制）。同步更新 `docs/gui.md`、`docs/limitations.md`、`docs/games.md`、`docs/roadmap.md` 与 `CHANGELOG.md`。
- **未验项**　未做真实 GUI 窗口点击验收（已用 Node/vm 假 DOM 直接执行 `player.js` 覆盖管理对话框行为，另有页面 ID 静态检查、i18n 与 IPC/引擎测试）；未自动发现 AppData/文档/云端或第三方插件路径，未在真实第三方插件或商业 Ren’Py 样本上验证布局，未合并索引，未启动真实游戏；本轮未修改 C# 或 `.exe`。

## 2026-12-26 · 最多 8 个有序外部存档目录（Yakusha开发 群）

**基线**　`e6ec9ac53fa1f3f4e76e8c5ff34201daf23fa25c`（当前 `origin/main`）；本地分支 `feat/multiple-external-saves`，只追加本地提交，未推送、未开 PR、未改写历史。工作树从固定基线新建，不修改主目录旧稿或其它 worktree。

- **选择理由**　路线图 M9 的“外部存档目录”仍明确列着“多个/自动发现”。多目录是用户可显式选择、可严格校验、可完整合成验收的边界清晰能力；自动发现 AppData/云端、商业 Ren’Py/第三方插件布局和原生 MZ 宿主都需要未持有的真实样本或会扩大自动读取宿主目录的风险，日志窗口文字也缺少可复现样本。因此先补齐多目录，并把自动发现继续留在未覆盖项。
- **配置与安全**　`src/engines/save-files.js` 支持 `yakusha/save-paths.json` 的 schema 1 单目录兼容与 schema 2 有序列表（最多 8 个）。每项仍要求游戏目录外、无链接的绝对普通目录；新增拒绝重复、大小写/别名重复、相互包含或超过 8 个目录；配置仍原子写入并限制 16 KiB。扫描/备份按目录顺序使用 `external/<name>`（单目录兼容旧布局）或 `external/<序号>/<name>`（多目录），每个外部文件携带自身根目录做链接/硬链接/变更复核。
- **迁移**　`src/engines/migration.js` 两边必须配置相同数量的外部目录并按添加顺序配对，数量不一致时拒绝预览；预览令牌包含目录数组，顺序变化使旧令牌失效；`external/<序号>/...` 行支持冲突覆盖、目标备份、失败回滚和伪造路径拒绝；创建独立中文版仍不继承外部目录配置。
- **共享状态与 GUI**　修复 `sharedState`/`portable.js` 把外部存档路径与“外部引擎”布尔标志都叫 `external` 的混淆：MV/MZ 与便携安装改用 `externals` 列表，保留外部引擎 `shared.external: true` 语义，并新增回归覆盖 MZ 配置外部目录后创建快捷方式。首页按钮改为逐个添加外部目录、清除全部并显示所有路径；迁移对话框逐行显示外部目录配对；IPC 兼容旧字符串/`null`，并支持目录数组；中英文文案同步。
- **测试与文档**　`test/external-saves.test.js` 新增多目录 schema/边界/五引擎备份/迁移配对/顺序变化/回滚用例，`test/gui-main.test.js` 与 `test/gui-preload.test.js` 覆盖数组 IPC 与 MZ 快捷方式回归；全量 `node --test --test-reporter=spec "test/*.test.js"` **1309/1309** 通过（本地 Node 24.14.0；本地 Windows 验证将 `TEMP`/`TMP` 指向工作区内目录以避开沙箱临时目录删除限制）。同步更新 `docs/gui.md`、`docs/limitations.md`、`docs/games.md`、`docs/roadmap.md` 与 `CHANGELOG.md`。
- **未验项**　未自动发现 AppData/文档/云端或第三方插件存档路径，未在真实第三方插件或商业 Ren’Py 发行包上验证具体目录布局，未合并索引，未启动真实游戏或运行 GUI 窗口；验证均为合成目录、单元与集成测试。

## 2026-12-26 · 桌面快捷方式卸载清理的 Known Folder 纵深边界（Yakusha开发 群）

**基线**　`7834a9d2e697e5f9d86c08c63dff7ff3173d9dd8`（当前 `origin/main`）；本地分支 `feat/desktop-shortcut-boundary`，只追加本地提交，未推送、未开 PR、未改写历史。工作树从固定基线新建，不修改主目录旧稿或其它 worktree。

- **Known Folder 默认边界**　`tools/launcher/portable.cs` 的 `--unlink` 现在自行调用 `SHGetKnownFolderPath(FOLDERID_Desktop)` 解析当前用户的 Windows Desktop Known Folder，不读取清单中的桌面字段或普通环境变量。通过 `CreateFileW` + `GetFinalPathNameByHandleW` 比对 `.lnk` 父目录与 Desktop 的最终目录路径，兼容桌面重定向/OneDrive、中文与空格、大小写、长路径名称与 8.3 短别名；子目录和经 junction 进入的项解析到别的目录而失败。`IsPlainSingleLinkFile` 用 `GetFileInformationByHandle` 拒绝 ReparsePoint、目录和硬链接（链接数不为 1）。`--shortcut` 双击默认桌面也改用同一 Known Folder，显式 `--shortcut <桌面目录>` 保持原语义。
- **测试注入与 Node 纵深**　`portable.cs` 增加独立 `--unlink-test <隔离桌面> ...` 动作，仅由测试专用 `cleanupDesktopShortcuts(project, {testDesktop})` 或 `setDesktopShortcutTestRoot` 注入；生产卸载始终调用不带注入的 `--unlink`，清单中的 `desktop`/`testDesktop` 字段和环境变量不能改写默认桌面。既有 `--unlink` 参数/错误码与 `--unlink-test` 非法参数 2、缺失/不匹配/损坏 3、写入失败 1 语义保持。`src/engines/desktop-shortcuts.js` 在读取清单时剔除含 `.`/`..` 路径段的条目，并保留缺失/不匹配/非普通项从清单清除、删除失败保留供重试的既有清单行为。
- **测试与二进制**　新增/更新真实 Windows `.lnk` 隔离测试：完全匹配项在注入桌面中可清理；桌面外、相邻前缀目录、子目录、junction/symlink、硬链接、篡改清单、路径遍历、错误目标/工作目录/图标/非空参数、缺失项与只读删除失败全部保留并核对清单行为；覆盖中文空格、重定向桌面、长名称/8.3 短路径和大小写，以及 MV/MZ/三引擎卸载与重复卸载、dry-run。全量 `node --test --test-reporter=spec "test/*.test.js"` 在 Node 24.14.0 与 Node 22.24.0 均为 **1301/1301** 通过（本地 Windows 验证将 `TEMP`/`TMP` 指向工作区内目录以避开 Orca 沙箱对 workspace 外临时文件删除的环境限制；Node 22 另清除宿主机 `NODE_USE_ENV_PROXY` 警告）。`portable-runner.exe` 由 Framework64 v4.0.30319 `csc /nologo /codepage:65001 /target:winexe /optimize+` 重建：**27,136 字节**，SHA-256 `360394cd7e3b6af4cfe57c48422e7edd4868b7d5c214214b6677fdc60c2d2737`；源码 `portable.cs` SHA-256 `5446ecf682ce15890c3dd89295bd27d5c2d8921687d4c05a4f6363b5edf36145`。
- **文档与未验项**　同步更新 `docs/gui.md`、`docs/limitations.md`、`docs/games.md`、`docs/roadmap.md`、`CHANGELOG.md` 与本节。未触碰真实用户桌面，重定向/OneDrive 路径以隔离目录联接模拟；未验证超过 Windows MAX_PATH 的超长路径（本次覆盖长名称与 8.3 短别名）；未启动真实游戏或运行 GUI。

## 2026-12-26 · 五引擎外部存档目录备份与迁移（Yakusha开发 群）

**基线**　`edbb9596c9cb520b8ea4de0fea17ae365f46a9ea`（当前 `origin/main`）；本地分支 `feat/external-save-directory`，只追加本地提交，未推送、未开 PR、未改写历史。工作树从固定基线新建，不修改主目录旧稿或其它 worktree。

- **配置与安全边界**　`src/engines/save-files.js` 新增每游戏可选的 `yakusha/save-paths.json`（schema 1，单目录），保存游戏目录外、无链接的绝对普通目录；拒绝相对路径、缺失路径、文件、驱动器根、游戏目录及其内部、包含游戏目录的父目录、符号链接/目录联接和配置硬链接/损坏 JSON，配置写入使用同目录临时文件加 rename。扫描只读取该目录第一层符合当前引擎存档命名的普通文件，拒绝硬链接和非普通项，不自动发现文档、AppData 或云端。
- **备份与共享入口**　MV/MZ/RGSS/Kirikiri/Ren’Py 的首次设置备份、首页手动备份和状态槽位统计均纳入已配置外部目录，备份文件保存在快照的 `external/` 子目录；`src/engines/rm/shared.js` 改为复用同一扫描/备份实现，同时拒绝 `yakusha/save-backups` 目录联接写入。
- **双向迁移**　`src/engines/migration.js` 的预览、应用、备份与回滚支持 `external/...` 行；迁移要求两边都配置或都清除外部存档目录，外部路径计入预览令牌，单边配置、预览后改路径、伪造路径、硬链接和非普通项均被拒绝，外部目标文件覆盖失败时回滚。创建独立中文版不继承外部目录配置。
- **GUI**　`gui/main.js` 新增 `gui:external-saves` 通道，`gui/preload.js` 暴露 `externalSaves`，首页存档区提供设置/更换/清除外部存档目录按钮，迁移对话框显示外部路径；中英文文案同步。
- **测试与文档**　新增 `test/external-saves.test.js` 13 条（配置边界、五引擎备份、链接/硬链接拒绝、MV/MZ 共享备份、迁移/回滚/令牌/伪造路径、独立副本不继承配置）；`test/gui-main.test.js` 与 `test/gui-preload.test.js` 各增 1 条。全量 `node --test --test-reporter=spec "test/*.test.js"` 在 Node 24.14.0 与 Node 22.24.0 均为 **1297/1297** 通过（本地 Windows 验证将 `TEMP`/`TMP` 指向工作区内目录以避开沙箱对临时目录的删除限制；Node 22 另清除宿主机 `NODE_USE_ENV_PROXY` 的启动警告）。同步更新 `docs/gui.md`、`docs/limitations.md`、`docs/games.md`、`docs/roadmap.md` 与 `CHANGELOG.md`。
- **未验项**　未在真实第三方存档插件、商业 Ren’Py 发行包、AppData/文档/云端实际路径或原生 MZ 宿主上验收；不自动发现外部路径、不合并索引，也不覆盖多个外部目录或具体插件的存档布局。未启动真实游戏；验证使用合成目录、单元与集成测试。

## 2026-12-25 · 受管桌面快捷方式记录与卸载清理（Yakusha开发 群）

**基线**　`Orca/yakusha-shortcut-cleanup`，起点 `6940b54c8325f2e6bc06452687750a8ecb0b6cc5`；只追加本地提交，不改写既有历史。

- **受管清单**　`gui/main.js` 在首页创建或复用本地双入口快捷方式时，把完整 `file/target/cwd/icon` 写入游戏目录 `yakusha/desktop-shortcuts.json`。`src/engines/desktop-shortcuts.js` 对清单和 `yakusha` 目录做根目录约束、拒绝符号链接与非普通文件、限制 256 KiB / 512 条并对 JSON 原子写入。
- **卸载核对**　`src/cli/runner.js` 仅在非 `--dry-run` 且确实移除了当前安装（三引擎便携层或 MV/MZ 等本地层）后触发清理；`portable.cs` 的 `--unlink` 用现有 Unicode `IShellLinkW`/`IPersistFile` 读取链接，要求普通 `.lnk`、参数为空，且目标、工作目录、图标路径/索引在短长 8.3 路径规范化后全部匹配才删除。手工改过、损坏、目录、重解析点/硬链接项与未记录桌面文件保留；缺失或不匹配记录从清单清除，删除失败保留记录供重试，清理失败不撤销已完成的文件卸载。
- **测试与文档**　新增受管清单、混合 8.3 路径、删除失败重试、三引擎便携和 MV/MZ 本地卸载用例；测试通过 `Shell.Application` 的 Unicode `GetLink` 创建/读取链接，不依赖 WScript.Shell 或 ANSI 代码页。同步更新 `docs/gui.md`、`docs/roadmap.md` 与旧日志中的手动清理描述。

## 2026-12-25 · M9 五引擎离线差分更新（Yakusha开发 群）

**基线**　`main` `b74a483a8049e1e96cf98b9f49a5c854dfb31a16`（冻结基线，不改写；本轮只做本地提交，未推送、未开 PR）。保留原有未提交 `docs/dev/DEVLOG.md` 摘要和 `.tmp/`。

- **导出**　`export --format delta --base <上一版完整 ZIP>` 与首页「仅导出差分更新包」现已覆盖 RGSS、Kirikiri、Ren’Py。`src/engines/portable.js` 只读解析基准 ZIP 的清单与固定载荷，校验基准与当前游戏/引擎/资源身份，按固定顺序序列化载荷并用 `encodeDelta` 生成 `YakushaUpdate`（含「更新汉化.exe」、新清单、`payload.delta` 与说明，不含启动器）。载荷流上限 128 MiB、差分包上限 160 MiB。
- **更新器**　`tools/launcher/portable.cs` 新增「更新汉化.exe」/`--update`（重建 `src/engines/portable-runner.exe`）：校验已安装 `YakushaPatch` 清单、载荷、游戏程序与数据指纹、租约和冲突文件；拒绝本地双入口记录 `.yakusha-local.json`；逐字节校验旧载荷与差值，按新增文件原子替换载荷与清单，任一替换失败时逆序回滚；已应用同一更新时幂等返回成功。差分包不升级原启动器，也不修改游戏数据、存档、工作词典或说明。
- **测试与校验**　完整 `node --test --test-reporter=spec "test/*.test.js"` **1268/1268** 通过（新增三引擎各 1 项差分包导出/异常/回滚/幂等用例）。`node native/verify.mjs` 4 项通过。便携版 `dist/yakusha-m9-delta` 232 个文件 / 295.2 MiB，`--verify` 通过。GUI 验收以 `--exe dist/yakusha-m9-delta/Yakusha.exe` 跑默认、`--playthrough`、`--player-only`、`--quality-only`、`--navigation` 五组均 `ok=true`（`--mute-audio`；外部引擎链也验证了差分选项和预览）。
- **真实 Windows 验收**　合成项目覆盖三引擎差分包基准校验、损坏/缺失差值、游戏漂移、本地双入口拒绝、只读清单回滚、成功更新与重复幂等。另用 VX-A 隔离副本：以前轮 451,524 字节完整 ZIP 为基准，词典 736→737 条，导出 13,503 字节更新包（`payload.delta` 200 字节）；更新退出 0，729 个游戏目录文件哈希不变，旧启动器与说明保持原字节，载荷解码含新增条目；启动前确认 336 个 WAV 零 PCM、无 RTP，留存 `mute.jsonl`/`mute-launch.json`，经隔离桌面旧快捷方式双击后 `readback2.txt=2,12,9,2,1,1,3,2,2,2,2,1,1`，`rgss-hook.log` 含 `bootstrap ready` 与 `dictionary loaded: 737 entries`，入口/游戏进程退出、租约与临时组件清理。证据留在 `.dsh-scratch/zip-delta-vx-20261225/`、测试日志和 `m9-delta-gui-*.log`，不提交。
- **未验项**　真实双击仅覆盖 VX-A 差分包更新后的启动、读档与词典加载，未点界面或通关；Kirikiri、Ren’Py 差分包只做合成验收，未真实双击；本地双入口不接收独立差分包；差分包不跨游戏数据版本、不升级启动器；其他 RGSS 版本、商业 Ren’Py、外部存档和第三方插件仍未覆盖。

## 2026-12-25 · M9 三引擎离线 ZIP 快捷方式（Yakusha开发 群）

**基线**　`main` `ef49f86d5558335e706b57944d4e8d1339082b0d`（已合入既定代号改名）。本轮只做本地提交，未推送、未合并；下方保留既有历史与未提交交接文字，以本节为准。

- **离线完整包**　RGSS、Kirikiri、Ren’Py 的 `exportPortable` 现同时写入「创建桌面快捷方式.exe」和说明末行；本地安装目录不包含该工具，仍走首页按钮。沿用 MV/MZ 约定：目标为 `YakushaPatch/启动中文版.exe`，工作目录为游戏根目录，图标为游戏程序第 0 项，参数为空。
- **启动器校验与快捷方式**　`portable.cs` 支持双击和 `--shortcut <桌面目录>`。创建前验证清单、补丁载荷、版本指纹、游戏程序及中文启动器摘要；拒绝缺失或异常桌面、非法参数和非约定程序名。只复用目标/工作目录/图标/参数均匹配的已有链接，同名文件与目录保留并建编号链接，临时 GUID `.lnk` 清理；另修复 .NET Framework 对大小写重复环境变量（如 `NO_PROXY`/`no_proxy`）导致 `ProcessStartInfo.EnvironmentVariables` 抛异常的启动问题。
- **旧本地双入口兼容**　`verifiedPortableLauncher` 继续接受旧启动器 SHA-256 `a8b86e…`，实测上一轮本地双入口目录的 `启动中文版.exe` 和 `启动原版.exe` 均可解析。
- **测试与校验**　完整 `node --test --test-reporter=spec "test/*.test.js"` **1265/1265** 通过（新增三引擎各 2 项离线 ZIP 快捷方式正常/异常用例）。`node native/verify.mjs` 4 项通过。便携版 `dist/yakusha-m9-zip-shortcut` 为 232 个文件 / 295.2 MiB，`--verify` 通过。GUI 验收以 `--exe dist/yakusha-m9-zip-shortcut/Yakusha.exe` 跑默认、`--playthrough`、`--player-only`、`--quality-only`、`--navigation` 五组均 `ok=true`（Electron 以 `--mute-audio` 启动）。
- **真实 Windows 隔离桌面**　合成项目覆盖三引擎正常/异常快捷方式并回读 `.lnk`。另用前轮无声 RGSS VX-A 副本：336 个 WAV 逐样本零 PCM、无 RTP，已留存 `mute.jsonl`/`mute-launch.json`；导出 451,524 字节 ZIP，在隔离桌面创建链接并经 ShellExecute 双击，中文入口写回 `readback2.txt` 为 `2,12,9,2,1,1,3,2,2,2,2,1,1`，hook 日志含 `bootstrap ready` / `dictionary loaded: 736 entries`，入口与游戏进程均退出，临时组件和租约清理，游戏程序与数据哈希未变。证据留在本机 `.dsh-scratch/zip-shortcut-vx-20261225/`、`zip-shortcut-tests.log` 和 `zip-shortcut-gui-*.log`，不提交。
- **未验项**　真实双击只做 RGSS VX-A 的启动、读档与词典加载，未点击界面或通关；Kirikiri、Ren’Py 离线 ZIP 快捷方式只做合成项目，未真实双击；其他 RGSS 版本、商业 Ren’Py、外部存档及三引擎差分更新未覆盖。该轮尚未实现受管快捷方式清单；后续首页卸载已改为核对清单后清理匹配链接。

## 2026-12-25 · M9 本地双入口桌面快捷方式（Yakusha开发 群）

`main` 基线 `c300515` 已完成 M9 P2 独立中文版和五引擎本地存档双向迁移验收。下方如有 P2 尚未开始的旧摘要，以[路线图](../roadmap.md)和[迁移验收](../games.md#独立中文版存档迁移验收)为准。

- 本轮补齐 RGSS、Kirikiri、Ren’Py 的 Windows 首页快捷方式。要求本地双入口安装记录完整、游戏程序存在且中文启动器与内置版本一致。卸载后隐藏按钮；该轮未记录链接，后续已增加 `desktop-shortcuts.json` 受管清单与核对清理。
- 全量 Node 测试 1259/1259，原生资源 4 项、未签名便携版 232 个文件校验通过。源码 Electron 五引擎合成流程通过。另用临时探针把 Electron 桌面路径指向隔离目录，经 preload 和主进程为三引擎各创建两次，Windows 回读共 3 个 .lnk，目标、工作目录、图标路径和空参数均符合预期。
- 两次 Electron 验收均带 `--mute-audio`，探针另断言开关生效。未启动真实游戏，未验证双击进入游戏或图标渲染。后续可补三引擎离线 ZIP 快捷方式工具及差分更新。

> 这份文档记录**阶段目标、已完成项、决策理由和下一步**，随开发进程更新。
> 最新工作（2026-12-18，未发布）见下方「玩家版界面预览」及「P0 翻译质量工作台」。当前版本仍为 1.6.0。
>
> 上次版本更新：2026-11-30（1.6.0 翻译质量工作台：Dictionary 全部条目编辑、四筛选、行多选与批量清空、Verify 问题面板、Settings Glossary 项目词表、Test connection 生成探测、原生文件选择器；1022 条全绿）；2026-11-29（1.5.0 GUI COMPASS 布局：顶部 Workspace / Dictionary / Settings 三页导航、随页 248px 左栏、Workspace 单步任务卡 + Route ahead + Project Compass、Dictionary 统计/搜索/筛选/表格/详情、Settings 左表单右 Service status 与 Test connection；1004 条全绿；2026-11-19（1.4.1 GUI 评审 Blockers：折叠 rail 可访问名称与焦点、Settings tab 语义、日志 dialog 焦点管理、阶段带真实推进、Overview 单一 CTA、Settings 保存栏吸底；1004 条全绿；1.4.0 GUI 中英双语：Settings 页头语言选择器即时切换全部静态与动态文案、选择写入 localStorage 并随下次启动恢复、en/zh 词典 319 键对齐；1004 条全绿；1.3.1 GUI 拖放修复：drop overlay 改视觉层、dragenter/dragleave 深度计数、pathForFile 失败回退 text/uri-list、无路径明确提示；998 条全绿；1.3.0 GUI 四页工作台与 Service 配置补全：四页、两层 rail 可收 76px、Settings 标签页、Log 抽屉、模型查询、RGSS 双启动；996 条全绿；1.2.0 GUI Calm Workbench 与 Settings 配置表单：224px 深色导航 + 项目卡 + 三阶段带 + Current task + Project health，provider / model / base URL 经 `config list/set/unset` 读写；972 条全绿；1.1.0 GUI 项目路径区分与 exe 拖入：项目卡分 `Selected …` / `Project root …` 两行，新增 `gui:resolve-input` 只读 stat，拖入游戏 exe 自动取所在目录再 scan，967 条全绿；1.0.1 双击启动修复：`Yakusha.exe` 改为原生启动器，默认沙箱优先、仅在 `0x80000003` / `0xC0000005` 时回退 `--no-sandbox`；便携包 168 个 payload 文件 / 308,035,528 字节，964 条全绿；1.0.0 稳定版：版本与文档收口、便携包构建与 --verify、五引擎 GUI 真机验收、zip + SHA256SUMS、GitHub Releases；963 条全绿；0.84.0 Ren'Py screen 文本与 quick menu：`.rpyc` AST 读出 text / textbutton / label 与插件显式 `_()`，quick menu 显示 mock 译:，uninstall 同删自动编译的 .rpyc；1.0 拍板五引擎 + GitHub Releases + 不签名；963 条全绿；0.83.0 Ren'Py RPA 归档 + 商业游戏 L4：新增 src/engines/renpy/rpa.js 读 RPA-3.x / 4.x 索引与条目，detect / scan / extract 直接读 .rpa 内的 .rpyc；一款商业 RPA-3.0 游戏 43,860 串走完 scan → translate（mock）→ verify → install → launch 见 mock 译: → uninstall，原 .rpa 字节不变；958 条全绿；0.82.0 RGSS XP / VX 真机 L4：Game.ini 按字节判编码（Shift_JIS / GBK），RGSS1 消息窗口切换 Microsoft YaHei UI 并给 Bitmap#text_size 加兜底；XP 5,316 串、VX 733 串各一款全链见 mock 译:，VX 也有产品化截图（2026-11-15 重截）；953 条全绿；2026-11-13（0.81.0 发布前置：未签名构建在 README 与 GUI 显式披露，新增 docs/manual-acceptance.md 整理剩余人工验收，RGSS XP/VX 补合成提取测试；951 条全绿；0.80.0 桌面收尾：最近项目 chip、窗口/任务栏图标、窗口大小与位置持久化、便携包 PE Subsystem=GUI 双重校验；949 条全绿；0.79.0 便携 exe 发布工程：tools/portable-lib.mjs / tools/portable.mjs 从本地 Electron 37 与 native/prebuilt 组装可双击目录（Yakusha.exe + resources/app + build-info.json + SHA256SUMS），--verify 全量重算哈希并拒绝缺失/多余/篡改，tools/gui-acceptance.mjs --exe 在便携包上跑通 MZ/MV/Ren'Py/RGSS/Kirikiri 五链；0.79 构建 163 文件 / 307,921,513 字节，941 条全绿；0.78.0 GUI 交付分档展示与真机验收：交付卡按 capabilities.runtime 显示 L4-plugin / L4-resource / L4-inject / L4-patch / L3-only，tools/gui-acceptance.mjs 在 Electron 真窗跑通五引擎 scan → extract → translate → verify → install → uninstall → doctor，并逐字节校验 plugin 档 js/plugins.js 与 patch 档原 data.xp3；934 条全绿；0.77.0 交付层 L4 证据：docs/evidence.md 五引擎 × 七能力台账（L1 识别 / L2 读取 / L3 静态交付 / L4 运行时），docs/engines.json 成为能力与矩阵的单一事实源并由 test/engines-json.test.js 逐格互校；Kirikiri 在真实商业游戏上完成 install → patch2.xp3 → 启动见译文 → uninstall 的运行时验收；932 条全绿，在 feat/0.77-l4-evidence；2026-11-12（0.75.0 源语言解耦、en→zh 端到端：引擎语法与语言对彻底分开——`src/languages/` 注册 `ja` / `en` 两个源语言，`src/engines/language-pair.js` 的 `sourceProfile(profile, sourceLang)` 在 pipeline 入口只解析一次（`ja` 直接返回原 profile 对象，日文路径逐字节不变），四个 profile 声明 `slots` 与 `prompt.task(targetLang, sourceName)`；CLI 新增 `--source-lang ja|en`（默认 `ja`，只有 translate/verify/speaker/doctor 接受，非法值 `E_USAGE` 退出 2）；`verify` 对英文源用 `kind: "source"` 判残留（只 warn，要拦需 `--fail-on warning`）；GUI Settings 加源语言选择器，只对 Translate/Verify 下发；`doctor` 文案随源语言；信封、退出码、命令表、13 个错误码与载荷键全不变（`--source-lang` 是选项不是载荷字段）；905 条全绿，在 feat/0.75-en-source；0.74.0 KRKR patch 覆盖归档交付层：`capabilities.runtime` 增加 `"patch"`，`install` 写 `data/patch.xp3` 与 `yakusha/krkr-patch.json`、`uninstall` 只删这两个文件、`extract` 跳过自身归档、doctor 改用 `patchStatus()`；信封、退出码、命令表、13 个错误码全不变，install/uninstall 只多一个可选 `patch` 子对象；865 条全绿，在 feat/0.74-krkr-delivery；0.73.0 架构拆分：引擎纯契约 + RPG Maker 实现、engine-neutral doctor 服务、引擎语法 × 语言对 profile、GUI 全命令 worker 线程、native prepack 校验；856 条全绿，在 feat/0.73-architecture；0.72.0 GUI 重做：左侧导航 + 三阶段工作台；命令反馈改成右下角 toast 摘要，完整请求/警告/结果追加到 JSONL 运行日志（%APPDATA%\yakusha\logs\gui.log，密钥类旗标脱敏，界面提供 Open log file…）；信封、退出码、命令表、13 个错误码与载荷键全不变，839 条全绿，在 feat/0.72-gui-redesign；0.71.0 `install` 按引擎自动选择唯一交付方式：RGSS 的普通 `install` 直接装原生注入器（0.18–0.70 必须显式 `--native`，否则 `E_USAGE`），`--native` 保留为兼容别名；GUI 去掉 RGSS 特判；`doctor` 与各引擎的重装提示统一为 `yakusha install <game>`；信封、退出码、命令表、13 个错误码与 install 载荷键全不变，844 条全绿，在 `feat/0.71-install-auto`；0.70.0 给绘制钩子加观测开关 `YAKUSHA_DRAW_TRACE=1`：前 50 个不同绘制字符串写进 `rgss-hook.log`，用来区分「钩子没生效」与「游戏自绘位图字体、根本不走 `Bitmap#draw_text`」；第二款真机样本（`RGSS301.dll` + 2.0 GB 归档 / 320 个数据文件）注入全绿（`bootstrap ready` / `dictionary loaded` / `draw_text hook installed` / `vocab patched: 3 constants`，`System.rvdata2 +9`、`Skills.rvdata2 +1`），但标题菜单是自绘的、只能看到 `drawn: 00:00` 与 `drawn: e`，边界已写进 `engines.md` §7.7 与 `limitations.md`；844 条全绿，在 `feat/0.70-draw-trace`；0.69.0 脚本绘制的界面文本：`bootstrap.rb` 给 `Bitmap#draw_text` 挂别名钩子，绘制字符串先过字典，未命中按「前缀 + 数字」重建（一条 `ファイル → 存档` 覆盖 `存档 1…30`）；`translate --glossary-only` 把词表里字典没有的键**播种**成新条目（载荷 `seeded`），因为存档界面那些串住在 `Scripts.rvdata2` 里、抽取器故意不读脚本源码；843 条全绿，在 `feat/0.69-script-text`；0.68.0 RGSS 注入器两处真 bug：①Windows 解析 DLL 自己的导入表走**应用程序目录**（不是被加载 DLL 的目录），`libunwind.dll` 就在 hook 旁边也找不到 → 注入器先 `SetDllDirectoryW`；②`RGSSEval` 交过去的源码是 ASCII-8BIT，含日文的路径 `File.exist?` 抛 `Encoding::UndefinedConversionError`，旧 bootstrap 还用了 Ruby 2.5+ 的 method-level `rescue` → 整文件语法错误、`RGSSEval` 只返回 0；两处修完后真机日志出现 `bootstrap ready` / `dictionary loaded: 10 entries` / `System.rvdata2 +9`，840 条全绿，在 `feat/0.68-rgss-injector`；0.67.0 GUI 在拿单实例锁**之前**先探测 profile 目录，默认目录写不进去就回退到应用目录旁的 `.yakusha-gui-profile`（或 `YAKUSHA_GUI_PROFILE`），受限环境里仓库内的 Electron 也能开窗，835 条全绿，在 `feat/0.67-gui-profile`；0.66.0 锁失败提示改报真正生效的 profile 目录（`--user-data-dir` 优先），§10 补「什么都没打印」= Chromium 沙箱崩溃；0.65.1 更正 0.65.0 文档里写错的 profile 目录：`%APPDATA%\Electron` 才是 Electron profile，`%APPDATA%\yakusha` 是 Yakusha 配置；0.65.0 GUI 单实例锁拿不到时不再静默退出：stderr 一行 + 错误框，点名 profile 目录与 `--user-data-dir` 出路，16 条主进程契约测试全绿，在 feat/0.65-gui-lock；0.64.0 把「路径不存在 / 不是目录」移到引擎探测之前，报 `E_NOT_PROJECT` 而不是被向上解析到父目录（817 条全绿）在 feat/0.64-missing-path；0.63.0 `translate --glossary` / `import --from` 的目录目标改报 `E_IO`、`--context` 零匹配打警告（815 条全绿）在 feat/0.63-reader-guards；0.62.0 translate 请求形状旗标校验（batch-size / char-budget / concurrency / timeout / max-tokens 必须 ≥1 整数，812 条全绿）在 feat/0.62-batch-guards；0.61.0 `translate --limit` 拒绝 0 / 负数 / 非整数（`E_USAGE`，811 条全绿）在 `feat/0.61-translate-limit`；0.60.0 三个报告写路径的 `-` 与目录目标守卫（`E_USAGE must be a file path, not -` / `E_IO ... (is a directory)`，810 条全绿）在 `feat/0.60-report-paths`；0.59.0 `import` 同源重复行显式语义（同译文只应用第一次、计入新的 `duplicates` 键；冲突译文整体拒绝，字典字节不变，808 条全绿）在 `feat/0.59-import-duplicates`；0.58.0 preload 桥契约测试 11 条（三方一致 + 逐方法通道/请求形状 + 可取消订阅，805 条全绿）在 `feat/0.58-preload-contract`；0.57.0 GUI 主进程两条接缝缺陷修复（取消信号从未传进 runner、「记住密钥」撞 `const flags` 崩溃）+ 主进程 stub-Electron 契约测试 16 条（794 条全绿）在 `feat/0.57-gui-cancel`；0.56.0 渲染层契约测试补齐拖放/目录选择/取消/进度接线（778 条全绿）在 `feat/0.56-renderer-wiring`；0.55.0 Kirikiri KS 抽取恢复前置标签行的可见文本（宏引用对白 `[「]text」`）并让行内标签扫描感知引号属性（真实样本唯一串 5,231→9,941）在 `feat/0.55-ks-leading-text`；0.54.0 Kirikiri KS 抽取跳过 `[iscript]` 代码块并把 `@` 单行标签当标签行（真实样本唯一串 5,686→5,231）在 `feat/0.54-krkr-iscript`；0.53.0 `import` 对 provenance 类型错误显式报 `E_DICTIONARY`（此前静默丢弃）在 `feat/0.53-import-provenance`；0.52.0 `extract --prune` 删掉游戏更新后字典里已不含的键（默认只报告、`--prune` 才删）在 `feat/0.52-extract-prune`；0.51.0 把空字符串的选项值也当缺值（`--write-report ""` 报 `E_USAGE`，不再被当成当前目录去写）在 `feat/0.51-empty-values`；0.50.0 `install --embed` 在非 RPG Maker 引擎上报 `E_USAGE`、`--embed` 只在插件层读字典在 `feat/0.50-embed-guard`；0.49.0 `verify --kind width` 缺 `--max-length` 时改报 `E_USAGE` 在 `feat/0.49-verify-width-guard`；0.48.0 `launch` 识别 `data/` 里的 nw.js 宿主在 `feat/0.48-nwjs-launch`；0.47.0 Kirikiri `scan` 的 `undecodable` 归档级错误不再重复归档名在 `feat/0.47-krkr-undecodable`；0.46.0 RGSS `install --native --dry-run` 的 `state` 预测在 `feat/0.46-native-dry-run-state`；0.45.0 `scan` 文本模式的长文件名与计数之间保留一个空格在 `feat/0.45-scan-padding`；0.44.0 `launch` 在 MV 的 `www/` 布局下取上一层启动器在 `feat/0.44-www-launch`；0.43.0 `uninstall --dry-run` 在四个引擎上只预览不写盘在 `feat/0.43-uninstall-dry-run`；0.42.0 `install --dry-run` 在插件层与 Ren'Py 层不写盘在 `feat/0.42-install-dry-run`；0.41.0 `terms` 识别 RGSS 数据库名表在 `feat/0.41-terms-rgss`；0.40.0 三个报告类输出拒绝覆盖字典在 `feat/0.40-output-guards`；0.39.0 `import --dry-run --create` 不写盘在 `feat/0.39-import-dry-run`；0.38.0 verify 报告带出字典 `locator` 在 `feat/0.38-report-locators`；0.37.0 markdown 报告表格转义在 `feat/0.37-report-escapes`；0.36.0 `verify --require-complete` 在 `feat/0.36-verify-complete`；0.35.0 `verify --fail-on` 在 `feat/0.35-verify-fail-on`；0.34.0 JSONL 导出在 `feat/0.34-jsonl-export`；0.33.0 SARIF 报告在 `feat/0.33-sarif-report`；0.32.0 原子输出在 `feat/0.32-atomic-outputs`；0.31.0 原生路径安全在 `feat/0.31-native-path-safety`；0.30.0 原子写盘在 `feat/0.30-atomic-writes`；0.29.0 XOR 探测加固在 `feat/0.29-xor-probe`；0.28.0 引擎版本矩阵在 `feat/0.28-version-matrix`；0.27.0 XP3 读取器加固在 `feat/0.27-xp3-hardening`；0.26.0 字典键安全在 `feat/0.26-dictionary-keys`；0.25.0 Ren'Py 清空字典快照修复在 `feat/0.25-renpy-empty-stale`；0.24.0 术语表 Aho-Corasick 索引在 `feat/0.24-glossary-index`；0.23.0 所有快照式交付的字典过期检测在 `feat/0.23-delivery-staleness`；0.22.0 RGSS 原生字典过期检测在 `feat/0.22-native-stale`；0.21.0 RGSS 原生组件完整性检查在 `feat/0.21-native-integrity`；0.20.0 GUI 渲染层契约测试与扫描状态重置；0.19.0 `verify --kind` 严格校验：未知 kind 报 `E_USAGE`；0.18.0 RGSS 原生注入器交付层在 `feat/0.18-rgss-native`；0.17 字典溯源字段在 `feat/0.17-dictionary-provenance`；0.15 通用内容导入 v1 在 `feat/0.15-generic-import`；0.14.0 GUI 在 `feat/0.14-gui`；均未合入 `main`、未打 tag）。2026-11-07 同日记录四项拍板：不签名、原生组件随 npm 包分发、支持 en→zh（测试矩阵 jp/en）、面向玩家且 GUI 优先、非商用开源（详见 §8.1）。
> 0.9.0 项目改名 **Yakusha**，字典目录、插件文件、环境变量与备份后缀全部随之改名；
> 仓库已发布到 https://github.com/MagicalAlmond/Yakusha（`main` 分支）。
> 0.8.0 的 `doctor`、0.7.1 的 `uninstall` 漂移保护、0.7.0 的报告/模板见下）。
> 0.10 的五篇契约已冻结（`json-contract` / `config` / `engines` / `export-format` /
> `platforms`），实现按 WP1–WP6 推进：**六包全部完成**，0.10.0 在 `feat/0.10-docs` 分支上做完、待合入 `main`（未打 tag）。分支模型是
> **trunk-based**（只有 `main` 一条长期分支，规则见 §9）。
>
> **内部日志**：这份文档记录开发过程与决策，主要读者是维护者；面向使用者的命令说明
> 在 `../commands.md`。仓库只保留工具代码与自写夹具，**不收录任何游戏标题、截图或
> 原文/译文**；实测数据一律用匿名编号（MZ-A…MV-H），运行时确认只在本地做、验完即删。
> README 是一页 quickstart；判据、实测与限制在 `../design.md`、`../commands.md`、
> `../games.md`、`../limitations.md`。

> **仓库内容边界（2026-10-25 清理）**：删除了 `docs/screenshots/`、真实游戏样例与
> 含真实术语的词表夹具；`docs/games.md` 改为匿名编号；仓库内示例全部换成自写的通用
> 日文/中文。公开仓库不收录游戏标题、截图、原文或译文。

## 1. 项目目标

起点是一次明确的取舍：**放弃给某个多引擎汉化工具打强制更新补丁**，把精力全部转到
自研的通用化工具上，自主完成功能开发、测试与验收。据此定下两件事、放弃第三件：

1. **A 阶段** —— 通用化 MVP：任意 RPG Maker MZ / MV 游戏，能扫描、抽文本、装插件、运行时显示中文。
2. **B 阶段** —— LLM 翻译流水线：可配置端点、术语表、批量、并发、校验、断点续跑。
3. **给多引擎汉化工具打强制更新补丁** —— 明确放弃，不再投入。

项目定位来自更早的判断（m04886）：**单人 + AI 开发，规模不大，个人使用为主，
顶多按 GPL 公开**。所以一切设计都优先"能跑、能验证、改动可回退"，
而不是"支持十几个引擎族"。

## 2. 当前状态

| 项 | 状态 |
| --- | --- |
| 版本 | **0.75.0**（`package.json` 单一真源，`src/version.js` 读取它；插件模板的 `VERSION` 由安装器替换） |
| 契约 | 0.10 的五篇设计稿（json-contract / config / engines / export-format / platforms）已冻结并全部实现；0.11 只有 `engines.md` 真正扩了内容（三个引擎、新增 §13.2 Ren'Py），`json-contract.md` 与 `platforms.md` 补了「0.11 复查后不变」的复核标注。0.12 继续扩 `engines.md`（四个引擎、新增 §13.3 RGSS 与 §7.7 的 pending 交付），`json-contract.md` 补 RGSS 的语义澄清（`E_NOT_IMPLEMENTED` 有了 CLI 入口、`install`/`uninstall`/`doctor` 的按引擎差异）；信封与字段类型仍未动，`platforms.md` / `config.md` / `export-format.md` 未动。0.13 扩 `engines.md`（五个引擎、新增 §13.4 Kirikiri），`export-format.md` 补 TSV/CSV 表格与 `import` 命令；JSON 信封（flat one-line object、退出码 0/1/2、13 个错误码）未动。0.17 给字典条目加可选 `engine` / `locator` 溯源字段（`FORMAT` 仍是 `yakusha/1`），rich JSON 导出与导入带、表格不带，信封与错误码未动。0.18 给 RGSS 增加原生注入器交付层（`install --native` / `uninstall` / `doctor` 的 delivery 检查 / `scan` 的 `runtime: "inject"`），文档侧 `engines.md`、`commands.md` 按 0.18 补契约；信封、退出码与 13 个错误码未动；0.19 把 `verify --kind` 的未知值从静默过滤改为 `E_USAGE`（合法命令与信封不变）；0.20 只修 GUI 渲染层状态；0.21 让 `doctor`/`launch` 识别损坏的原生组件；0.22 让 `doctor` 报出安装后又被改过的字典；0.23 把同一检查推广到 Ren'Py 译文文件与 MZ/MV 的 `--embed` 插件（都只是检查结论变化，契约未变）；0.24 只优化 translate 内部的术语表匹配（Aho-Corasick 索引），契约未变；0.25 修复字典被清空后 Ren'Py 译文文件未判过期（诊断结果变化，契约未变）；0.26 只加固字典键的读写（`__proto__` 等原型名按普通条目处理）；0.27 只加固 Kirikiri XP3 读取器对损坏归档的尺寸检查，契约未变；0.28 给每个 adapter 加 `versions` 版本矩阵，`doctor` 只在版本读不到、未实测或超出区间时多一条 `version` 检查（载荷键与错误码不变）；0.29 只优化 `data/` 的 XOR 探测（候选 key 按首字节筛选），契约不变；0.30 只把字典与 GUI 凭据写盘改为同目录临时文件加 rename，契约不变；0.31 给原生安装/卸载加路径包含检查与原子复制（`src/core/paths.js` 共享），契约不变；0.32 把安装状态文件与 report/names/glossary 输出改为原子写，契约不变；0.33 给 `verify --write-report` 增加可选的 SARIF 2.1.0 格式（`--report-format sarif`）与 `reportFormat` 载荷键；0.34 给 `export` 增加 JSONL；0.35 给 `verify` 增加 `--fail-on`；0.36 给 `verify` 增加 `--require-complete`；0.37 只修 markdown 报告表格转义；0.38 让 verify 的 problem 带出字典 v2 的 `locator`（新增可选字段，载荷键与错误码不变）；0.39 只修 `import --dry-run --create` 的写盘行为；0.40 只给 `verify --write-report`、`speaker --write-names`、`terms --write` 加字典目标守卫（CLI 行为变化，载荷键与错误码不变）；0.41 只让 `terms` 识别 RGSS 的 `.rvdata2` / `.rvdata` / `.rxdata` 名表条目（载荷键与错误码不变）；0.42 只修 `install --dry-run` 的写盘行为（插件层与 Ren'Py 层不写任何文件，RGSS 的 `--native --dry-run` 不变；载荷键与错误码不变）；0.43 只给 `uninstall` 增加 `--dry-run`（四个引擎只预览删除/还原，不写盘；载荷键与错误码不变）；0.44 只修 `launch` 在 MV 的 `www/` 布局下从上一层启动 `Game.exe`（载荷键与错误码不变）；0.45 只修 `scan` 文本模式的长文件名对齐；0.46 只修 RGSS `install --native --dry-run` 的 `state` 预测；0.47 只修 Kirikiri `scan` 的 `undecodable` 归档级错误重复归档名（载荷键与错误码不变）；0.48 只改 `launch` 对 `data/` 里 nw.js 宿主的启动目录选择（载荷键与错误码不变）；0.49 只让 `verify --kind width` 缺 `--max-length` 时报 `E_USAGE`；0.50 只让 `install --embed` 在非 RPG Maker 引擎上报 `E_USAGE`，并把 `--embed` 的字典前置检查收回到插件层（载荷键与错误码不变）；0.51 只把空字符串的选项值当缺值（命令层校验，载荷键与错误码不变）；0.54 只改 Kirikiri KS 抽取的过滤（`@` 单行标签、`[iscript]` 代码块）；0.55 把行首 `[` 的标签行里剥掉标签后的可见文本也收进字典、行内标签扫描感知引号属性，契约不变；0.74 给 KRKR 增加 patch 覆盖归档交付层（`scan.capabilities.runtime` 多 `"patch"`，install/uninstall 各多一个可选 `patch` 子对象；`E_NOT_IMPLEMENTED` 在 CLI 上已无触发路径，只剩库层 `attach`） |
| 测试 | **905 个，全绿**（`npm test`，64 个测试文件；0.75 新增 40 条（languages 11、cli-source-lang 6、en-engines 21、gui-renderer +2）；0.74 新增 3 条（krkr-patch：dry-run、清单缺归档、抽取跳过自身归档），并改写 11 条旧的 pending 断言；0.73 新增 17 条（native-package 13、gui-worker 4）；0.72 新增 5 条（gui-main +2：日志脱敏与打开通道；gui-renderer +3：toast 摘要与失败提示）；0.64 新增 2 条（cli：不存在的路径、文件路径）；0.63 新增 3 条（cli：glossary 目录、import 目录、--context 零匹配警告）；0.62 新增 1 条（cli：translate 请求形状旗标 7 组坏值拒绝 + 一组合法值跑通）；0.61 新增 1 条（cli：`translate --limit` 的 0 / 负数 / 非整数拒绝）；0.60 新增 2 条（cli：报告写路径的 `-` 拒绝与目录目标）；0.59 新增 3 条（export：import 重复行的拒绝/计数/空译文行）；0.58 新增 11 条（gui-preload：preload 桥契约测试）；0.57 新增 16 条（gui-main：主进程 stub-Electron 契约测试）；0.56 新增 7 条（gui-renderer：拖放/目录选择/取消/进度接线）；0.55 新增 2 条（krkr-ks +1、krkr-extract +1）；0.54 新增 3 条（krkr-ks +2、krkr-extract +1）；0.53 新增 2 条（export：JSONL 与 rich JSON 的 provenance 类型错误）；0.52 新增 4 条（dict +2、cli +1、renpy-adapter +1）；0.51 新增 1 条（cli：空字符串的选项值算缺值）；0.50 新增 2 条（cli：Ren'Py 用法错误 + RGSS 交付层提示）；0.49 新增 1 条（cli）；0.48 新增 1 条（launch）；0.46 新增 1 条（rgss-adapter）；0.47 无新增（强化 1 条 krkr-adapter 断言）；0.45 新增 1 条（cli）；0.44 新增 2 条（launch）；0.43 新增 4 条（install 1、renpy-runtime 1、rgss-adapter 1、cli 1）；0.42 新增 3 条（install 1、renpy-runtime 1、cli 1）；0.41 新增 1 条（terms）；0.40 新增 1 条（cli）；0.39 新增 1 条（export）；0.38 新增 2 条（verify 1、report 1）；0.37 新增 1 条（report 1）；0.36 新增 5 条（cli 2、report 3）；0.35 新增 3 条（cli 2、report 1）；0.34 新增 1 条（export jsonl）；0.33 新增 5 条（report 2、cli 3）；0.32 新增 2 条（atomic 1、cli 1）；0.31 新增 6 条（paths 3、atomic 1、rgss adapter 2）；0.30 新增 4 条（atomic 3、dictionary 1）；0.29 新增 3 条 XOR 候选用例；0.28 新增 9 条（versions 8、doctor 1）；0.27 新增 3 条 XP3 损坏归档用例；0.26 新增 4 条字典键安全用例；0.25 新增 1 条 Ren'Py 清空字典过期用例；0.24 新增 1 条 glossary 索引用例；0.23 新增 2 条快照过期用例；0.22 新增 1 条字典过期用例；0.21 新增 3 条原生组件完整性用例；0.20 新增 7 条 GUI 渲染层 stub-DOM 契约测试；0.19 新增 1 条 `verify --kind` 未知值用例；0.18 新增/改写 RGSS native 与 doctor 用例，净增 7 条——旧的 pending 交付测试被替换；0.14–0.17 的累计增量见历史） |
| 持续集成 | GitHub Actions：`npm test` 在 Node 22 / 24（**windows-latest**，WP1 已从 ubuntu 切换） |
| 平台 | Windows 10/11 x64 为唯一支持与验收环境（0.10 明确，见 [platforms.md](../platforms.md)） |
| 支持引擎 | RPG Maker **MZ 1.3.2–1.9.0**、**MV 1.6.1–1.6.2**；**Ren'Py 8.x 脚本**（`.rpy` 明文 + `.rpyc` 编译）；**RGSS（XP / VX / VX Ace）**从 0.18 起有 **inject 交付层**（0.71 起普通 `install` 自动选择，原生注入器，不改游戏文件）；**Kirikiri（KAG / XP3）** 从 0.74 起有 **patch 交付层**（写 `data/patch.xp3` 覆盖归档 + 清单，不改游戏自己的归档；§6） |
| 实测游戏 | 22 款可识别（0.16 全量普查：mz 7 / mv 8 / rgss 1 / krkr 6），其中 **4 款**全量翻译 + 运行时验收；Ren'Py 侧用一套 8.5.3 SDK 的两个示例游戏做抽文本与覆盖率验收（§6）；RGSS 侧用一款 RGSS3 / VX Ace 商业游戏做抽取实测、并在它上面验收 0.18 的注入器（安装 / 启动 / 卸载，§6）；Kirikiri 侧用两款 XP3 商业归档（含一款语音归档）做抽取实测（§6，外部样本，不是仓库夹具） |
| 磁盘改动 | MZ/MV 走插件档：只加 1 个插件文件 + `plugins.js` 里 1 条注册，卸载还原到安装前；Ren'Py 走 translation 档：只在 `game/` 下新建 1 个 `yakusha_translation.rpy`，卸载删它；**RGSS 从 0.18 起走注入器档**：只在 `<game>/yakusha/native/` 下写 6 个文件（四组件 + 生成的 `dictionary.txt` + `manifest.json`），游戏文件一个字节不动，卸载递归删这个目录（没有 `manifest.json` 的目录拒删）；**Kirikiri 从 0.74 起走 patch 档**：只在 `data/` 下写 `patch.xp3`（或第一个空闲的 `patchN.xp3`）、在 `yakusha/` 下写 `krkr-patch.json`，游戏自己的 `data.xp3` 一个字节不动，卸载只删这两个文件（五档交付见 [ENGINE-STRATEGY.md](ENGINE-STRATEGY.md) §5.5） |
| 运行时依赖 | 无第三方依赖（Node >= 22） |
| 产品形态 | CLI 为内核；Electron 最小外壳已随 **0.14** 交付（`gui/`，同一 runner 缝；`launch`、目录选择、记住密钥、最小字典编辑器已进外壳） |
| 许可 | GPL-3.0-or-later |
| 仓库 | https://github.com/MagicalAlmond/Yakusha（`main`） |

## 3. 阶段目标与完成情况

### A 阶段（已完成）

- [x] 项目发现：从任意上级目录向下有界搜索（3 层），支持 `www/`、改名子目录、
      `data/www/` 三种真实布局；同层两套游戏报错而不是随便挑。
- [x] 数据解码：明文 JSON / 单字节 XOR 穷举 256 键 / 0 字节空白占位（`empty` 不算 `undecodable`）。
- [x] 文本抽取：字段表 + 指令表（`src/core/fields.js` 是唯一真源）。
- [x] 字典格式 `yakusha/1`：key = 原文，value = `{text, contexts, error?}`。
- [x] 运行时插件：MZ 挂 `DataManager.onXhrLoad`；MV 挂 `loadDataFile` + `onLoad`
      并**按对象身份认领**（MV 的 XHR 是并发的，不能按到达顺序配对）。
- [x] 安装 / 卸载：备份 `plugins.js`，重写时保留原文件的**尾逗号**与**换行风格**（LF/CRLF）。
- [x] 真机验收：MZ-A、MV-G 均确认中文出现在对话/选项里（截图只在本地，未入库）。
- [x] 卸载的安全边界：装好之后 `plugins.js` 又被改过（游戏更新、另装插件、RPG Maker 编辑器里
      存过档）时不再用旧备份覆盖，只摘掉 `YAKUSHA_Translator` 那一条、把备份留在原地；
      `install` 也会先指出「备份已经对不上这份文件」。判断依据是整个 `$plugins` 除自己那条
      以外是否仍与备份一致（按 name/status/description/parameters 比对，键序与排版不算改动）。

### B 阶段（已完成）

- [x] OpenAI 兼容 provider（DeepSeek 实测）+ mock provider（`--dry-run` 离线）。
- [x] 批处理（`--batch-size` / `--char-budget`）+ 并发（`--concurrency`）+ 每 N 条落盘。
- [x] 术语表（`--glossary` / `--glossary-only`），命中不发请求。
- [x] 六道校验闸门（`validateTranslation`）：空串、原样回显、转义码、`%N` 占位符、
      换行数、长度比、`U+FFFD`。**不合格绝不写伪造译文**，只记 `entry.error`。
- [x] 折行（`--max-length`）：按显示列宽（全角 2 列），标点断行 + 禁则处理（`！？` 不落到行首），
      转义码宽度算 0 且不拆开；对已翻完的字典可重复执行回填（`--no-rewrap` 关闭）。
- [x] 发布前自检（`verify`）：把人工审计脚本产品化，只读不写，10 类问题分 error/warn 两档。
- [x] 0.5.2 补上两类「玩家能直接看到」的检查：`trad`（译文里混进原文没有的繁体字）
      与 `speaker`（MV 的 `\N<名字>` 标记没翻，或同一角色有多种写法）。
      实测三款跑完的游戏上 error 全为 0，见第 6 节。
- [x] 位置过滤（`--context`）可重复传多个值，任一命中即选（OR 语义）。
- [x] 说话人名修复（`speaker`）：把 `verify --kind speaker` 报出的问题按本作**自己已经在用**
      的写法机械修好（假名残留 → 已译写法；全汉字照抄名 → 中文写法），并能用 `--names`
      补一款游戏从头到尾没翻过的名字。全程不调用模型。实测 MV-H 411 → 0 error。
- [x] 一致性（`terms`）：从字典自身挖出名字/术语在正文里的**主流译法**，与名字条目比对报
      `drift`/`missing`，可导出成术语表回灌（配 `translate --glossary-only --overwrite`）。
      这一步解决的是`verify` 查不到的那类问题：`アリア` 的名字表现写「艾莉亚」，
      而正文 3,653 行里 96% 写「阿莉亚」。`verify` 看到这条只会说「没有结构性问题」。
- [x] 0.7.0 补上发布流程的两块拼图：`verify --write-report <file>` 把 10 类问题
      连同「为什么重要」写成一份自包含的 markdown（终端里看 192 条警告不现实，
      报告能直接贴 issue）；`speaker --write-names <file>` 把「本作一次都没翻过、
      机械修复帮不上」的名字直接列成待填的 JSON 模板。同一轮修掉 `verify` 报 error
      时退出码仍为 0 的契约 bug（README 与本文第 5 节都承诺过它会失败），
      现在 `verify && install` 可以当发布闸门用。
- [x] 0.8.0 新增 `doctor`：把「游戏更新后中文没了」拆成三条可判定的问题——字典是否还对得上
      这版 `data/`（逐 key 回查）、插件条目是否还在 `$plugins` 里、运行时能否在根目录或
      `www/` 找到字典。结果分 `broken` / `not installed` / `usable` / `ready` 四态，
      只在 `broken` 时退出 1。`plugins.js` 被手写坏时也照常出报告（初版会抛栈）。

### C 阶段（0.10.0，已完成）

- [x] WP1 基础设施：`--json` 信封（`schema/command/ok/outcome/error` 五个保留键 + 扁平 payload）、
      13 个错误码与 `sanitizeMessage`（ANSI / 换行 / `sk-` / `Bearer` / URL userinfo / 家目录 /
      500 字截断）、退出码 0/1/2 与 `outcome` 一一对应；`bin/yakusha.js` 改为薄壳
      （解析 → 命令 → emit），12 处直接 `JSON.stringify` 全部收敛到 `src/cli/envelope.js` 的 `emit()`。
- [x] WP1 严格参数解析（`src/cli/args.js`）：未知选项、缺值、给布尔选项 `--flag=value`、
      多余位置参数一律 `E_USAGE`/2，且发生在任何磁盘操作之前；解析失败时错误信封仍带上
      正在解析的命令名，测试直接断言了这个字段。
- [x] WP1 版本单一真源：新增 `src/version.js` 读 `package.json`，`--version` 输出
      `yakusha <version>` 且优先于任何命令/选项（不套信封）；`package.json` 补 `main`/`exports`。
- [x] WP1 契约测试：新增 `test/json-contract.test.js`（17 条）与 `test/version.test.js`（4 条）；
      CLI 测试统一清空 `YAKUSHA_*` / `OPENAI_API_KEY`，不再继承开发机环境。
- [x] WP1 配置前置（用户要求）：去掉内置模型 `gpt-4o-mini` 与隐式 `openai` provider。
      真实调用必须显式配置 provider、model、密钥（`--flag` / 环境变量 / 0.10 配置文件）；
      缺任何一项都在发请求前 `E_CONFIG`/2。`--dry-run` 固定 mock（忽略并警告其他
      `--provider`）、`--provider mock`、`--glossary-only` 不需要配置；
      `provider=compatible` 没有 `--base-url`/`YAKUSHA_BASE_URL` 也拒绝，避免把 key
      发到 `api.openai.com`。新增 `test/provider-config.test.js`。
- [x] WP2 引擎适配器 / registry / detect / facade：新增 `src/engines/{adapter,registry}.js`、
      `src/engines/{mz,mv}/adapter.js` 与库门面 `src/index.js`；detect 返回判别式、预期失败不抛，
      CLI 只经 `detectProject` 找项目，scan / extract / install / uninstall 全部走 adapter；
      `install` / `uninstall` 增加 realpath 越界守卫（项目外路径 `E_IO`），插件里的
      `VERSION` 改由 `installPlugin` 从 `src/version.js` 渲染；新增
      `test/engine-contract.test.js`（18 条）与 `test/fixtures/mini-mv`。
- [x] WP3 config：新增 `src/cli/config.js` 与 `config` 命令（用户级唯一一份，
      `%APPDATA%\yakusha\config.json`，`YAKUSHA_CONFIG_DIR` 可注入目录）。只存
      provider / model / baseUrl，密钥永不落盘、永不回显；写入用同目录临时文件 + rename，
      保留未知键，`schema` 固定首位。`translate` 改为从 flag → 环境变量 → 文件 → 默认
      逐级取值；坏文件对 `translate` 只 warn，对 `config` 子命令 `E_CONFIG`；`--dry-run`
      完全不读配置。`config` 不接游戏目录，只允许全局 `--json`。新增 `test/config.test.js`
      （15 条）并把 CLI/契约/配置前置测试的 `YAKUSHA_CONFIG_DIR` 隔离到临时目录。
- [x] WP4 export：新增 `src/cli/export.js` 与 `export` 命令（`--out` 必填、只做 JSON）。
      只导出非空 `text`，`error` 不出现；`game` / `updatedAt` 原样复制；`--flat` 去掉
      `contexts`。entries 键按 UTF-16 码元排序（默认 `sort`，不用 `localeCompare`），
      同一字典重复导出字节一致。写入用同目录临时文件 + rename；目标存在无 `--force`
      `E_EXISTS`，目标是字典本身即使 `--force` 也拒绝，目标是目录 `E_IO`，父目录自动创建。
      新增 `test/export.test.js`（14 条），并在契约测试的“每个命令 payload 扁平”清单里
      加入 export。
- [x] WP5 launch / attach 桩：新增 `src/engines/launch.js` 与 `launch` 命令。仅 Windows
      （其他平台 `E_UNSUPPORTED_PLATFORM`）；只认项目根直接子普通 `.exe`（0 个/多个
      `E_EXE` 且 `details.candidates` 最多 20 个）；`--exe` 只收裸文件名、大小写不敏感
      匹配磁盘真实名；spawn 无参数、`detached`、`stdio:"ignore"`、`shell:false`，子进程
      env 删除 `YAKUSHA_API_KEY` / `OPENAI_API_KEY` 及大小写变体；不等待、不 kill。
      `attach` 在两个适配器仍是 `E_NOT_IMPLEMENTED` 桩，`capabilities.attach:false`。
      新增 `test/launch.test.js`（15 条，注入假 spawn，从不真启动 exe）；`failureFor`
      保留 `error.details`，`E_EXE` 的 candidates 才能进信封。
- [x] WP6 文档与 0.10.0：`package.json` 升 0.10.0（`test/plugin-runtime.test.js` 里硬编码的
      `0.9.0` 改为断言 `src/version.js` 的 `VERSION`，否则升版即挂）；`docs/commands.md`
      按 13 条命令的最终行为整篇重写（新增「全局约定」与「config」两节，删掉"WP1–WP5 已实现、
      其余待重写"的横幅）；`docs/architecture.md` 把"默认路线可逆 / uninstall 逐字节还原 /
      必须可逆 / 可逆列 / 注入的不可逆风险"改为按四档交付描述实际影响，§9 分批计划表按
      [ENGINE-STRATEGY.md](ENGINE-STRATEGY.md) §6.3 重排（0.10.x 拆缝 → 0.11 Ren'Py →
      0.12 RGSS 注入 → 0.13 字典导出 → 0.14 GUI → 0.15 KRKR → 1.0），并注明"本文件冻结的是
      接口契约、不是排期"；`docs/limitations.md` 补 0.10 最终口径（`--json` 信封、退出码
      0/1/2、严格参数解析、GUI 排到 0.14、TSV/CSV 排到 0.13 而非"0.12 计划里"）；
      `README.md` 去掉"逐字节还原 / 无第三方运行时依赖 / 完全还原"这类全局卖点措辞，
      改为按档说明实际影响，并新增「给脚本用：--json 与退出码」一节与环境变量
      `YAKUSHA_CONFIG_DIR` / `YAKUSHA_DEBUG`。测试数不变（**346 个，全绿**）。

### D 阶段（0.11.0，已完成）

- [x] Ren'Py 接入：新增 `src/engines/renpy/` 8 个模块——`pickle.js`（Python pickle
      虚拟机，protocol 0–5，纯 JS 不 eval）、`rpyc.js`（`.rpyc` 容器解析 + AST 字符串
      收集）、`rpyscript.js`（`.rpy` 明文抽取）、`project.js`（`game/` 定位、脚本遍历、
      身份读取）、`extract.js`（两种源合成一份单元表）、`profile.js`（Ren'Py 的
      tokenize / validate / verify）、`runtime.js`（translation 档投递）、`adapter.js`
      （能力位与 CLI 入口）。`src/pipeline/` 与 `src/core/` 主循环一行未动。
- [x] 注册表与注入点：`src/engines/registry.js` 从「MZ→MV」改成三引擎，并把「不是本项目」
      的判定集中成 `NOT_PROJECT_PREFIXES`——两个引擎的 not-a-project 前缀都算「继续试
      下一个」，诊断型失败（如 `E_MULTI_ROOT`）仍然立即返回；`src/core/doctor.js` 改成
      注入式（`extract` / `dataFiles` / `sourceLabel` / `delivery` 四个注入口 +
      `diagnostics()`），MZ/MV 的默认值保持不变；`bin/yakusha.js` 按 `adapter.dataUnit`
      与 `capabilities.runtime` 分支打印。
- [x] 真实 SDK 样本驱动的四项抽取精度修复：同 stem 只读 `.rpy`、跳过 `game/tl/`、跳过
      自己生成的 translation 文件、字面量说话人只取台词。每项为什么错见 §6。
- [x] 测试：新增 `test/renpy-{adapter,extract,rpyc,rpyscript,runtime}.test.js` 共 104 条，
      `engine-contract` 与 `profile-seams` 改成按引擎断言，合计 **459 个，全绿**。

### E 阶段（0.12.0，已完成）

- [x] RGSS 接入：新增 `src/engines/rgss/` 6 个模块——`marshal.js`（Ruby Marshal 4.8
      读写，纯 JS、不 eval、不执行反序列化出的对象）、`archive.js`（`.rgssad` /
      `.rgss2a` / `.rgss3a` 三种归档的读与写）、`project.js`（`Game.ini` 与
      `Data/` 定位、版本判定、`Game.ini` 的多编码兜底）、`extract.js`（事件指令 +
      数据库字段 + System / MapInfos 的抽取）、`profile.js`（RGSS 的 tokenize /
      validate / verify，grammar 复用 `core/textkey.js`）、`adapter.js`（能力位、scan、
      diagnostics 与两条 pending 入口）。`src/pipeline/` 与 `src/core/` 的主循环同样
      一行未动，为 RGSS 新增的特判只有两处：`src/core/doctor.js` 的 pending-delivery
      分支与 `bin/yakusha.js` 的 `delivery` 取值。
- [x] 注册表：`ADAPTERS` 从三个变四个，`NOT_PROJECT_PREFIXES` 加第三条
      `"not an RGSS project"`；探测顺序 **MZ → MV → Ren'Py → RGSS** 写进
      `src/engines/registry.js` 的模块注释，作为公开契约（`test/engine-contract.test.js`
      对顺序与四个能力位逐个断言）。
- [x] 能力位与 doctor：RGSS 的 `capabilities.runtime` 是 `null`——XP / VX / VX Ace
      没有插件系统，文本烤在数据文档里，交付层（写回数据文档 vs 原生注入器）两条路线
      都还没拍板（§8.1）。`doctor` 因此新增 `delivery.pending` 分支：`install` 检查
      报 warn 并原样打印引擎给的解释，`runtime` 检查报 info，不报「未安装」也不判
      `broken`。
- [x] 测试：新增 `test/rgss-{marshal,archive,project,extract,adapter,cli}.test.js` 与
      `test/rgss-fixture.js`（夹具全部由 `marshal.js` 的 writer + `archive.js` 的 writer
      现场生成，仓库里没有一个二进制夹具），合计 **548 个，全绿**。
- [x] 明确不做：本版**没有交付层**。`install` / `uninstall` 抛 `E_NOT_IMPLEMENTED`
      （退出码 2）且一个字节都不写，留给 §8.1 的两条路线决定（§6）。

### F 阶段（0.13.0，已完成）

- [x] Kirikiri 接入：新增 `src/engines/krkr/` 6 个模块——`xp3.js`（XP3 归档只读解析，
      索引 zlib 解压、`info` / `segm` / `adlr` 子块、adler-32 手写实现）、`ks.js`
      （KAG 脚本解码与字符串收集，UTF-8 strict 先、Shift_JIS 兜底）、`project.js`
      （根或 `data/` 有 `.xp3` 即项目，向下 BFS 3 层，多根 `E_MULTI_ROOT`）、
      `extract.js`（读每个归档收 KS 字符串，`.tjs` 只计数不读）、`profile.js`
      （KAG 的 prompt / grammar / validate / verify，`[r]` 等行内标签按零宽码处理）、
      `adapter.js`（能力位、scan、diagnostics 与两条 pending 入口）。`src/pipeline/`
      与 `src/core/` 的主循环仍然一行未动。
- [x] 表格导出/导入：`export` 新增 `--format tsv` / `csv`（RFC4180 风格 quoting、
      UTF-8 BOM、CRLF，见 `src/cli/table.js`），新增 `import` 命令（`--from` /
      `--format` / `--strategy only-empty|overwrite` / `--dry-run`，载荷仍是 flat
      信封）。`src/cli/args.js` 加 `from` / `strategy` 两个取值选项与 `import` 命令行。
- [x] 注册表：`ADAPTERS` 从四个变五个，`NOT_PROJECT_PREFIXES` 加第四条
      `not a Kirikiri project`；探测顺序 **MZ → MV → Ren'Py → RGSS → Kirikiri**
      写进 `src/engines/registry.js` 的模块注释（`test/engine-contract.test.js` 对
      顺序与能力位逐个断言，`RUNTIME_TIERS` 表加 `krkr: null`）。
- [x] doctor：Kirikiri 走 0.12 引入的 `delivery.pending` 分支——`install` 检查报
      warn（`no delivery layer yet`），`runtime` 检查报 info，有字典 `verdict`
      仍是 `usable`、无字典 `broken`。`bin/yakusha.js` 的 `delivery` 取值不用再改
      （0.12 已写成 `own.delivery || own.translation || null`）。
- [x] 测试：新增 `test/krkr-{xp3,ks,project,extract,adapter,cli}.test.js` 与
      `test/krkr-fixture.js`（合成 XP3 writer + 合成 KS，仓库里没有真实归档），
      `export.test.js` 的 TSV/CSV 用例重写（14 → 23 条），合计 **603 个，全绿**。
- [x] 明确不做：与 RGSS 一样**没有交付层**，`install` / `uninstall` 抛
      `E_NOT_IMPLEMENTED`（退出码 2）且不写文件；Hxv4 改版索引明确报
      `E_UNSUPPORTED` 不解析；字典 v2 字段（`engine` / `locator`）当时仍留在 §8.1 #5（0.17 已补上）。

### G 阶段（0.14.0，已完成）

- [x] **runner 抽缝**：`bin/yakusha.js` 的 14 个命令实现整体搬到 `src/cli/runner.js`
      （payload 构建与人类打印分离，sink 注入；CLI 在 `--json` 下用 nullSink，
      文本模式下字节级对拍 48 例确认输出不变）。`bin/yakusha.js` 从 ~1,245 行瘦到 ~310 行。
- [x] **translate 取消**：`AbortSignal` 全链（runner → pipeline；worker 循环每批检查，
      in-flight 请求自然结束），payload 新增 `cancelled` 键（CLI 恒 false）。
- [x] **GUI 最小外壳**：`gui/handlers.js`（runCommand 包装 + CLI 一致信封 + 命令白名单）、
      `gui/main.js`（窗口、IPC 白名单、长任务在主进程、`webContents.send` 推进度、
      AbortController 归主进程所有、原生目录选择 `gui:pick-directory`）、`gui/preload.js`
      （contextBridge 白名单 + `webUtils.getPathForFile` + `pickDirectory`）、
      `gui/renderer/`（按钮 1:1 映射命令、真实进度条、export/speaker/terms/config list、
      「记住密钥」勾选）。不加载远程内容、渲染进程无 Node、CSP `default-src 'none'`。
- [x] **electron devDependency**（37.2.3，npmmirror 镜像安装；`pnpm-lock.yaml` +
      `pnpm-workspace.yaml` 入库），运行时依赖仍为零。
- [x] **测试**：runner 15 例（双前端信封逐键对拍）、cancel 5 例（pipeline 中止 + runner 透传）、
      GUI handlers 8 例（`runGuiCommand` 对拍子进程 CLI）；全量 **639 pass**。
- [x] **外壳补齐（0.14 后续轮次）**：export/speaker/terms/config 按钮与原生目录选择、
      safeStorage「记住密钥」（`gui/credentials.js` + 四个 IPC 通道 + 5 例测试）、
      `launch` 进外壳（白名单 14 命令、E_EXE 候选展示，+3 例对拍测试）、
      最小字典编辑器（`gui/dictionary.js` 复用 core/dict 读写、`gui:dict-load`/`gui:dict-save`
      两条专用通道、+6 例测试）；全量 **645 pass**。
- [ ] 暂缓：无（0.14 的 gui.md 范围全部落地；批量编辑仍走 export/import）。

### H 阶段（0.15.0）：通用内容导入 v1

- **动机**：ENGINE-STRATEGY §6.2 用户拍板"通用内容导入/导出（做）"（2026-10-25），
  0.11 时顺延；0.13 的 `import` 只吃自己导出的三种文件且要求字典已存在，
  外部内容没有入口。
- **范围**：`import` 增加 JSONL 输入（每行 `{source|key, target|text, contexts|locator}`，
  空行跳过、BOM/CRLF 容忍、坏行报带行号的 `E_DICTIONARY`）与 `--create`
  （缺字典时先 `emptyDictionary(gameTitle)` 建一个再合并；解析先于建字典，
  坏表不留半成品）。**不在范围**：字典 v2 的 provenance 字段（§8.1 #5 未拍板，
  导入条目与本地抽取条目在格式上不可区分）、en→zh（§8.1 #6）。
- **实现**：`parseJsonl` 在 `src/cli/table.js`（与表格解析同模块、复用 TableRow）；
  `commandImport` 先读后建；`args.js` 的 BOOLEAN 加 `create`、import 白名单加
  `create`；USAGE 补两行。
- **测试**：`test/export.test.js` 23→28（JSONL 别名、坏行行号、--create、
  无 --create 保持 E_NO_DICTIONARY、坏表不留字典）；全量 **650 pass / 0 fail**。

### I 阶段（0.16.0，已完成）

- [x] GUI 能力灰显：`scan` 载荷新增 `capabilities`（shared runner 在 `src/cli/runner.js` 的
      `commandScan` 里并入 `adapter.capabilities`，adapter 层的 11 键载荷不变——
      `test/renpy-adapter.test.js` / `rgss` / `krkr` 的 eleven-key 断言原样通过）。
      合成信号：RGSS / Kirikiri 的 `runtime` 是 `null`，GUI 据此把 install/uninstall
      置灰并写明「this engine has no delivery layer yet」（点击报 `E_NOT_IMPLEMENTED`
      属设计缺陷，见 `docs/gui.md` §3 与验收第 3 条）。
- [x] 渲染层：`gui/renderer/renderer.js` 在 scan 成功后按能力位禁用
      install / uninstall（`runtime: null`）与 launch（`launch: false`），原因写在
      `title` 上；能力事实与 CLI `--json` 完全同源。
- [x] 测试：`test/engine-contract.test.js` 加五引擎能力位冻结断言（MZ 是唯一
      `debuggable: true`）；`test/gui-handlers.test.js` 加 scan 信封携带能力位用例。
      合计 **652 个，全绿**。
- [x] 0.16 补记：`test/gui-e2e.test.js`（3 用例）按 GUI 的调用缝 `runGuiCommand`
      把三条交付档的完整命令序列各走一遍——MZ plugin 档 install/uninstall 往返、
      Ren'Py translation 档真译后 install 落盘 `game/yakusha_translation.rpy`、
      RGSS runtime null 的 install 报 `E_NOT_IMPLEMENTED`（与灰显规则互证）。
      Ren'Py 的 install 只装已翻条目，所以该走查用真跑的 mock translate，不是
      --dry-run。全量 **655 个，全绿**；`docs/gui.md` §9 第 3 条的未验范围
      随之收窄到 Electron 窗口交互本身。
- [x] 版内修正：Kirikiri XP3 读取器适配真机归档（索引容器头 9/17 字节双布局自动判位、
      条目起点两种形状、变换头报 `E_UNSUPPORTED` 而非裸 RangeError）、`decodeKs` 补
      UTF-16 BOM——两款真实商业归档全条目 adler-32 校验通过、六款游戏 scan 实测，
      全量 657 绿（详见 §6 的 0.16 段）。
- [x] 文档：`docs/json-contract.md` §7 scan 行、`docs/commands.md` scan 节、
      `docs/gui.md` 状态行与 §3 注记、`CHANGELOG.md` 0.16.0 段（含上述修正的 Fixed 两条），
      以及 0.16 复核后的全仓一致性巡检（games/limitations/README/commands/engines/
- [x] 0.16 文档巡检补一篇 file:line 全扫与 CI 事实核对：docs/ 全部 `path.js:N` 引用逐条核对（修复 export-format.md 的 import --from 锚点 810→853，0.14 runner 拆分遗留）；`.github/workflows/test.yml` 没有 install 步骤是有意为之——零运行时依赖、测试不 import electron 包，`npm test` 直接可跑；devDependencies 的 electron 只服务本地 GUI 开发。
      json-contract/platforms/architecture/ENGINE-STRATEGY 的陈旧声明逐一改真）。
- [x] 明确不做：能力位矩阵不新增字段（`attach` / `liveReload` 仍是两处 `false`），
      GUI 不因能力位新增任何私有 API。
- [x] 2026-10-27 用户拍板三项（0.17 前置）：①授权安装 C/C++/Rust 工具链以评估原生注入器路线（§8.1 #10 路线选择仍待评估后拍板）；
  ②字典 v2 `engine`/`locator` 两字段用途已答复（溯源元数据，可选、不破坏现有读写），是否加仍待拍板；
  ③npm 打包范围定为**包含 GUI**——`package.json` 的 `files` 加 `gui`，`pnpm pack` 实测见 §6 0.17 段。
- [x] 窗口走查边界实测（0.16 复查，0.65 更正）：在自动化会话里把 Electron 37.2.3 真跑——
      `gui/main.js` 可加载、隐藏 `BrowserWindow` 冒烟 exit 0；Chromium 单实例锁创建失败
      （`process_singleton_win.cc:454` error 5）的原因是浏览器进程写不了默认 profile
      目录 `%APPDATA%\yakusha`，不是进程令牌的宿命：0.65 实测把 `--user-data-dir` 指到
      **可写**目录后应用能正常起窗（窗口句柄非 0），指到不可写目录才复现 error 5。
      「换 user-data-dir 无效」的旧结论只在当时试过的不可写路径上成立，已在 §BF 与
      `docs/gui.md` §9/§10 更正。剩余三条验收仍需要一次真机点击走查。
- [x] 原生注入器路线探针闭环（0.17 前置，仓库外）：Rust cdylib DLL（P/Invoke 调用通过）、
      零依赖 Rust 注入器（裸 kernel32 FFI，CreateRemoteThread(LoadLibraryW) 返回模块句柄）、
      32 位半边（rustup i686-pc-windows-gnullvm + llvm-mingw，PE32 三件套注入成功；RGSS 是 32 位
      进程，这一步是路线硬前提）。工具链全局就位：Rust 1.99.1 stable-gnu + llvm-mingw
      （clang 23.1.4，便携、注册用户 PATH）。教训：PS 探针（Start-Process 一族）会在 cwd 留下
      `%SystemDrive%/ProgramData` 缓存库并被 `git add -A` 收进提交（9af59ed，179e114 已删）——
      探针后除 `git status` 外还要 `git ls-files` 核对。

### J 阶段（0.17.0，已完成）

- [x] 字典条目加可选溯源字段：`engine`（`mz` / `mv` / `renpy` / `rgss` / `krkr`）与 `locator`（字符串数组，`<文件>#<JSON Pointer>`；行式引擎为 `file:line`）。`FORMAT` 仍是 `yakusha/1`，旧字典照读；`loadDictionary` 丢弃非法的引擎/定位值而不是让整份字典失败。
- [x] 抽取器写 provenance：`src/core/fields.js` 的 `collectAtPaths` / `walkCommands(pointer)` / `pickParamsWithSlots` 给出精确路径；四个 adapter 统一走 `src/core/dict.js` 的 `recordExtracted()`（MZ/MV、RGSS、Ren'Py、Kirikiri 各传自己的 engine id）。重新 `extract` 会用新 locator 整体替换陈旧值，但不动已有译文。
- [x] 导出/导入：rich JSON 原样带上 `engine` / `locator`，`--flat` 不带；`import --format json` 回填缺失的 provenance。TSV / CSV 仍是三列，不带。
- [x] 测试：新增 `test/dict.test.js`（7 条，含 malformed provenance 丢弃与 `recordExtracted` 合并语义），`extract` / `rgss-extract` / `export` / `krkr-adapter` / `renpy-extract` 各补 locator 断言。合计 **670 个，全绿**。
- [x] 2026-10-27 用户拍板 RGSS 交付层路线后，把用户文档（README / engines / commands / design / architecture / limitations / gui / ENGINE-STRATEGY）从「两条路线未拍板」同步为「已拍板：原生注入器 + hook DLL，工具链就绪，实现待后续工作包」（0.18 已交付，见 K 阶段）；Kirikiri 仍按未拍板写。

### K 阶段（0.18.0，已完成）

- [x] 交付层：新增 `src/engines/rgss/native.js`（338 行）——原生组件校验（SHA-256 manifest）、`install --native` / `uninstall` / `launch` 的注入器路径、`dictionary.txt` 生成；RGSS 的 `capabilities.runtime` 从 `null` 改为 `inject`（全仓唯一 inject 档）。
- [x] CLI：`install` 的选项白名单加 `native` 与 `dry-run`；非 RGSS 传 `--native` 报 `E_USAGE`（`install --native applies to RGSS games only`）；RGSS 不带 `--native` 报 `E_USAGE` 并给出完整命令；文本输出五行、payload 六键 + `native`。`uninstall` 删 `<game>/yakusha/native` 并回 `native{dir,removed}`。
- [x] `doctor`：`delivery` 不再是 pending 桩，改成统一的 `{path, exists, language:null, entries}`；装前 `install info` / verdict `not-installed`，装后 `install ok` / `runtime ok`，无 warning 时 verdict `ready`（有 warning 时 `usable`）。
- [x] 原生组件：`native/rgss-hook`（cdylib）+ `native/injector`（bin）两个零依赖 Rust crate；`native/build.mjs` 用 `i686-pc-windows-gnullvm` 构建并写 `native/prebuilt/manifest.json`；`native/prebuilt/` gitignore、随 npm 包发布。
- [x] GUI：渲染层记住 scan 的 `lastEngine`，RGSS 的 install / uninstall 按钮自动带 `--native`。
- [x] 版内修复：`gui/renderer/renderer.js` 的 capabilities 代码块从 0.16 起误放在 scan 成功分支的闭括号之外（引用块内 `const e`，扫描成功会 `ReferenceError`）；已移回分支内，按钮灰显逻辑不变，未加渲染器单测（只有 `node --check` 与 stub DOM 冒烟）。
- [x] 测试：`rgss-adapter` 17→21、`rgss-cli` 13→16、`gui-e2e` 的 RGSS 走查重写、`engine-contract` 冻结 `runtime: "inject"`；合计 **677 个，全绿**（50 个文件，约 12s）。
- [x] 明确不做：XP/VX（RGSS1/RGSS2）未测；注入器与 DLL 不签名；脚本字面量不翻；不改游戏文件、不写注册表、不装服务。

### L 阶段（0.19.0，已完成）

- [x] 修掉一个静默错误：`verify --kind` 之前把未知 kind 当作过滤条件，拼错一个名字会得到 `counts: {}` / `problems: []` / `outcome: ok`（`docs/commands.md` 曾如实写明这一行为）。现在 `commandVerify` 在调用 `verifyDictionary` 前用 `VERIFY_KINDS` 白名单校验，未知值报 `E_USAGE`、退出 2，消息列出未知值与全部合法值。
- [x] 单一真源：合法 kind 列表从 `src/pipeline/verify.js` 的 `VERIFY_KINDS` 导出（`kana` / `echo` / `codes` / `slots` / `lines` / `width` / `no-text` / `trad` / `speaker` / `rejected`），`commandVerify` 只引用这一份；`--help` 与 `docs/commands.md` 同步注明未知名字会被拒绝。
- [x] 测试：`test/cli.test.js` 新增一条（`verify --kind bogus` 的 JSON 信封 `E_USAGE` / 退出 2 / 消息断言）；合法 `--kind kana`、`--kind=echo` 与空 `--kind` 的既有行为不变。合计 **678 个，全绿**（50 个文件，约 10s）。
- [x] 明确不做：不改变 `verifyDictionary` 库 API 的过滤语义（库调用者传未知 kind 仍只是过滤），本次只把 CLI 输入校验放在命令层。

### M 阶段（0.20.0，已完成）

- [x] 渲染层第一次有测试：`test/gui-renderer.test.js` 用 `node:vm` + 手写 FakeElement 载入 `gui/renderer/renderer.js`（无 Electron、无第三方依赖），覆盖扫描成功视图、能力位灰显、`E_MULTI_ROOT` 提示、扫描状态重置、字典编辑器和密钥输入清空，共 7 条。
- [x] 修掉 0.16 遗留的渲染层状态残留：新扫描开始时清空 `lastEngine`、隐藏引擎徽章并禁用 install/uninstall/launch。它保证失败扫描不会沿用上一个项目的能力位，也不会把 `--native` 传给别的引擎。
- [x] 测试：合计 **685 个，全绿**（51 个测试文件，约 10s）。
- [x] 明确不做：不引入 jsdom/Electron 测试依赖；真机窗口交互仍按 `docs/gui.md` §9 在正常桌面会话走查。

### N 阶段（0.21.0，已完成）

- [x] 原生层不再“只看 manifest 在不在”：`nativeStatus()` 按 `manifest.json` 逐项复核四个组件与 `dictionary.txt`，缺文件进 `missing`、哈希不符进 `mismatched`、manifest 读不了进 `manifestError`；`intact` 三项都为干净时为真。`installed` 只表示我们装过（manifest 在），便于把“没装”和“装坏了”分开报。
- [x] `doctor`：`delivery.exists` 与 `delivery.intact` 分开看。`exists` 为真但 `intact` 为假时 `install` 记 `fail`（消息带问题列表与 `- run: yakusha install --native "<game>"`），`runtime` 记 `fail`，verdict 变 `broken`、退出 1；装好且完整时仍是 `ready`。
- [x] `launch`：坏安装不再静默按“未安装”直接起 `Game.exe`——`launchNative()` 在选 exe、spawn 注入器之前就报 `E_IO` `the native components are damaged: ... - run: yakusha install --native "<abs>"`。
- [x] 测试：`test/rgss-adapter.test.js` 新增 3 条（缺组件可见、篡改组件 doctor broken 且重装修复、坏安装 launch 拒绝）；合计 **688 个，全绿**（51 个测试文件，约 10s）。
- [x] 明确不做：不自动修复（`doctor` 只诊断，修复仍由 `install --native` 完成）；不校验 `dictionary.txt` 的哈希（它按字典生成、不列入 manifest，只检查存在性）；不引入签名。

### O 阶段（0.22.0，已完成）

- [x] 原生层的字典快照不再静默过期：`nativeStatus()` 比较当前项目字典重建出来的 `dictionary.txt` 与安装时那份，返回新的 `dictionaryStale`（字典文件不存在时为 `false`，`buildDictionaryText` 仍是唯一生成器）。
- [x] `doctor` 对过期安装记 `install warn`（`yakusha/native is out of date: the project dictionary has changed since install - run: yakusha install --native "<game>"`）与 `runtime warn`（注入器继续用安装时那份字典），没有别的警告时 payload 的 `verdict` 是 `usable`（文本模式打印 `usable with 2 warning(s)`）、退出 0；再跑一次 `install --native` 后恢复 `ready`。
- [x] 测试：`test/rgss-adapter.test.js` 新增 1 条（装后改字典 → stale 为真、doctor warn；重装 → stale 为假、doctor ready）；合计 **689 个，全绿**（51 个测试文件，约 10s）。

### P 阶段（0.23.0，已完成）

- [x] Ren'Py 译文文件也按快照检查：`translationStatus(project, { pairs })` 在传入当前已译条目时多返回一个 `dictionaryStale`，用与 `installTranslation` 相同的 `build()` 重新生成内容与磁盘上的 `game/yakusha_translation.rpy` 比较；`adapter.diagnostics()` 从字典读已译条目传进去。
- [x] MZ/MV 的 `--embed` 插件同样检查：`doctor` 从插件源码读 `EMBEDDED` 对象（`readEmbeddedTranslations`），与当前字典的已译条目逐对比较（`sameTranslations`）；不一致时 `install` 与 `runtime` 都记 `warn`，消息分别提示重跑 `install --embed` 与说明插件继续用安装时的译文。
- [x] 通用 delivery 分支的 stale 文案按交付方式选重装命令（`install --native` / `install`），runtime 文案按 `delivery.mode === "inject"` 区分注入器与译文文件两种快照。
- [x] 测试：`test/renpy-adapter.test.js` 新增 1 条（装后改字典 → `dictionaryStale` 为真、doctor 两行 warn、重装 ready）；`test/doctor.test.js` 新增 1 条（`--embed` 装后改字典 → doctor 两行 warn、重装 ok）；合计 **691 个，全绿**（51 个测试文件，约 11s）。

### Q 阶段（0.24.0，已完成）

- [x] 术语表匹配不再逐条扫描：新增 `src/pipeline/glossary.js`，`buildGlossaryIndex()` 建 Aho-Corasick 自动机（`{nodes, keys, hasEmpty}`，节点含 `next`/`fail`/`out`/`outLink`），`matchGlossary()` 单次扫描 batch 文本后按 glossary 原始 key 顺序返回命中行；空 key 单独走 `hasEmpty`，保持 `haystack.includes("")` 的语义。
- [x] `translateDictionary()` 每次运行只建一次索引，`runBatch(batch, options, glossaryIndex)` 把同一个索引传给每个请求；`selectGlossary(glossary, items, index)` 保留无索引调用方式（现场建临时索引），所以既有调用与测试不用改。
- [x] 实测（Node v24.14.0，10,000 条词表 / 40 行 batch，多轮取中位数）：旧逐条 `includes` 约 **7.04 ms/请求**，预建索引约 **0.098 ms/请求**，索引构建约 **2.1 ms/次**；同一批 111 条命中、顺序与旧实现逐字节一致。
- [x] 测试：`test/translate.test.js` 新增 1 条（预建索引与无索引结果对拍，覆盖重叠 key、空 key、emoji 与复用索引）；合计 **692 个，全绿**（51 个测试文件，约 11s）。

### R 阶段（0.25.0，已完成）

- [x] 修复 Ren'Py 快照检查的边界：`src/engines/renpy/adapter.js` 的 `diagnostics()` 原先只在 `translatedOnly()` 非空时才把 pairs 交给 `translationStatus()`；装后把字典所有 `text` 清空时 pairs 变成空数组，检查被跳过，旧译文文件仍被当成正常。现在字典存在就传 `Object.entries(translatedOnly(...))`（允许空数组），空快照也会与磁盘文件比较并判过期。
- [x] 测试：`test/renpy-adapter.test.js` 新增 1 条 `doctor: a dictionary emptied after install still makes the translation file stale`（装后清空全部译文 → `dictionaryStale: true`、doctor install/runtime 均 warn、verdict usable）；该文件 15→16 条，全套 **693 个，全绿**（51 个测试文件，约 11s）。

### S 阶段（0.26.0，已完成）

- [x] `src/core/dict.js` 新增内部 `defineEntry(map, key, value)`，用 `Object.defineProperty`（enumerable / writable / configurable）写入条目；`loadDictionary`、`note`、`recordExtracted`、`translatedOnly` 全部改走它，查找已有条目改用 `Object.hasOwn(...)`。字典键叫 `__proto__`、`constructor` 时不再触发原型设置器，普通 own 条目可正常读写。
- [x] `src/cli/runner.js` 的 `commandImport`：写 `entries[row.source]` 与 `dictionary.entries[source]` 时改用 `Object.defineProperty`，导入表里源文为 `__proto__` 的行不会被静默吞掉。
- [x] 测试：`test/dict.test.js` 新增 3 条（加载 `__proto__` / `constructor` 后仍是 own 属性且 `Object.prototype` 未被污染；`note` 与 `translatedOnly` 正常存取；`recordExtracted` 创建 own entry），`test/export.test.js` 新增 1 条（import `__proto__` 的 JSON 往返）；合计 **697 个，全绿**（51 个测试文件，约 11s）。
- [x] 判定：这是质量门禁第 6 条（字典键安全）的落地，不改变 `yakusha/1` 格式与任何载荷键；旧字典照常加载。

### T 阶段（0.27.0，已完成）

- [x] `src/engines/krkr/xp3.js` 的尺寸检查：索引容器先核对 `compSize` 是安全整数、大于 0 且不超过归档剩余字节；索引与单条目解压都设 64 MiB 上限（`MAX_INDEX_BYTES` / `MAX_ENTRY_BYTES`，`inflateSync` 的 `maxOutputLength`），段的位置与长度必须是安全整数、非负且落在归档文件内。
- [x] 失败一律收敛成带错误码的异常（`E_IO` 损坏 / `E_UNSUPPORTED` 合法但过大），Kirikiri 抽取把它们记进 `undecodable` 继续，不再出现 `RangeError` 或为恶意长度分配无界内存。
- [x] 测试：`test/krkr-xp3.test.js` 新增 3 条（索引流声称超过归档大小、索引解压超过 64 MiB、段指向归档外），全部用合成字节；该文件 7→10 条，全套 **700 个，全绿**（51 个测试文件，约 11s）。
- [x] 判定：这是质量门禁第 6 条（恶意归档 / 超大文件）的落地；正常归档的读取结果不变，adapter 与 JSON 契约不动。

### U 阶段（0.28.0，已完成）

- [x] 新增 `src/core/versions.js`：`parseVersion` / `compareVersions` / `describeVersionSpec` / `checkVersion`；版本按数字逐段比较，`kind:"range"` 判区间、`kind:"values"` 判列表、`kind:"none"` 跳过，读不到或不认识一律 `info`，不猜。
- [x] 五个 adapter 声明 `versions`：MZ `range 1.3.2–1.9.0`、MV `range 1.6.1–1.6.2`、RGSS `values 1/2/3，tested 3`、Ren'Py 与 Kirikiri 为 `none`（项目里没有引擎运行时版本可读）。`versions` 是 adapter 的只读数据，不进 `capabilities` 或 `scan` 载荷。
- [x] `src/core/doctor.js` 在 `engine` 检查之后按 `options.versions` 追加一条 `version` 检查（只有异常才出现），`src/cli/runner.js` 的 `commandDoctor` 传 `adapter.versions || null`；`checks` 形状与所有载荷键不变。
- [x] 测试：新增 `test/versions.test.js` 8 条（解析/比较/区间边界/values 矩阵/none/描述文本/五 adapter 的 kind），`test/doctor.test.js` 新增 1 条（9.9.9 → warn、null → info）；全套 **709 个，全绿**（52 个测试文件，约 11s）。

### V 阶段（0.29.0，已完成）

- [x] `src/core/datafile.js` 的 XOR 探测不再盲试 256 个单字节 key：新增 `xorKeyCandidates`，按首字节筛出最多 8 个可能产生 `[` / `{` / 空白 / BOM 开头的 key；`attemptXor` 只对候选 key 做整缓冲解码。
- [x] 等价性：`attemptPlain` 本来就会拒绝其他首字节的缓冲；合法明文、XOR、BOM、空白开头的文件解码结果不变，`undecodable` 报告不变。
- [x] 性能：20 MB 不可解码 `data/*.json` 的 `scan --json` 从约 15.7 s 降到约 0.65 s（本机 Node 24.14.0，单次实跑）；50,129 条文本的合成 MZ 项目（100 张地图 × 500 行，106 个 data 文件）`scan --json` 约 353 ms、`extract --json` 约 393 ms。
- [x] 测试：`test/datafile.test.js` 新增 3 条（候选 key 的合法首字节与数量上限、XOR+前导空白、XOR+BOM），全套 **712 个，全绿**（52 个测试文件，约 12s）。

### W 阶段（0.30.0，已完成）

- [x] `src/core/atomic.js`：新增 `writeFileAtomic(file, text)`——先在同目录写一个独占创建的临时文件，再 `rename` 覆盖目标；失败时删临时文件、原目标保持不动。
- [x] `src/core/dict.js` 的 `saveDictionary` 改用 `writeFileAtomic`；GUI 的 `gui/credentials.js` 也用同一函数写 safeStorage 信封，两条写盘路径不再直接 `writeFileSync` 到目标。
- [x] 与既有实现对齐：`src/cli/config.js` 与 `src/cli/export.js` 早就是同目录临时文件 + rename 的写法，这次只是把字典与凭据补齐；没有新增命令、选项或错误码。
- [x] 测试：新增 `test/atomic.test.js` 3 条（创建父目录、覆盖旧文件且不留临时文件、目标不可用时原文件不变），`test/dict.test.js` 新增 1 条（save 后目录里只有 dictionary.json）；全套 **716 个，全绿**（53 个测试文件，约 12s）。

### X 阶段（0.31.0，已完成）

- [x] 新增 `src/core/paths.js` 的 `assertInsideRoot(project, target)`：对项目根与目标最近的现存祖先做 realpath，再拼回缺失段，`path.relative` 判出 `..` 或绝对路径就报 `E_IO` `refusing to write outside the project root: <target>`。
- [x] `src/core/install.js` 与 `src/engines/renpy/runtime.js` 删掉各自的本地 containment 检查，改共用 `src/core/paths.js`，行为与错误文案不变。
- [x] `src/core/atomic.js` 增加 `temporaryPath(file)` 与 `copyFileAtomic(source, file)`（`COPYFILE_EXCL` + rename）；`src/engines/rgss/native.js` 在 `nativeStatus` / `installNative` / `uninstallNative` 先断言 `yakusha/native`、`dictionary.txt`、`manifest.json` 与每个组件路径都在项目内，组件复制与字典/manifest 写入改走原子函数。
- [x] 测试：新增 `test/paths.test.js` 3 条（根内缺失路径、根外拒绝、junction 拒绝）、`test/atomic.test.js` 1 条（硬链接不被穿透）、`test/rgss-adapter.test.js` 2 条（安装/卸载拒绝指向项目外的 junction）；全套 **722 个，全绿**（54 个测试文件，约 12s）。

### Y 阶段（0.32.0，已完成）

- [x] `src/core/atomic.js` 增加 `writeBytesAtomic(file, bytes)`，与文本版一样先写同目录临时文件再 rename。
- [x] `src/core/install.js` 的备份创建、`plugins.js` 写入、插件文件写入与卸载还原改走 `copyFileAtomic` / `writeFileAtomic`；`src/cli/runner.js` 的 `verify --write-report`、`speaker --write-names`、`terms --write` 统一经本地 `writeOutputFile()`（失败报 `E_IO`，如 `cannot write report file: <file>`）；`src/engines/rgss/archive.js` 的 `writeArchive` 改用 `writeBytesAtomic`。
- [x] 测试：`test/atomic.test.js` 新增 1 条二进制写入，`test/cli.test.js` 新增 1 条 `--write-report` 不可用路径报 `E_IO`；全套 **724 个，全绿**（54 个测试文件，约 12s）。
- [x] 设计：0.30 的文本原子写与 0.31 的路径检查继续共用 `atomic.js` / `paths.js`；没有新增错误码，输出路径不可用统一归 `E_IO`。
### Z 阶段（0.33.0，已完成）

- [x] `src/pipeline/report.js` 新增 `buildSarif(result, options)`：输出 SARIF 2.1.0 文档，`runs[0].tool.driver` 带 `name: "yakusha"`、`version`（读 `src/version.js`）与按 kind 生成的 `rules[]`，`results[]` 每个 finding 带 `ruleId` / `level` / `message.text` / `partialFingerprints["yakusha/v1"]`（`kind + NUL + key` 的 SHA-256 前 32 位）/ `properties`；有字典路径时 `locations[0]` 带 `file:///` 形式的 `artifactLocation.uri` 与原文键的 `logicalLocations[0]`。
- [x] `src/cli/runner.js` 的 `commandVerify` 新增 `--report-format markdown|sarif`：默认 `markdown`；格式不合法或没和 `--write-report` 一起用都报 `E_USAGE`、退出 2；`--write-report` 的载荷增加 `reportFormat`，文本模式 SARIF 时打印 `report    : <abs> (sarif)`。
- [x] `bin/yakusha.js` 的 verify usage 增加 `--report-format` 行；`src/cli/args.js` 的 `VALUE` 与 `verify` 选项表加入 `report-format`。
- [x] 测试：`test/report.test.js` 新增 2 条（SARIF 规则/结果结构、空结果仍合法），`test/cli.test.js` 新增 3 条（SARIF 落盘与 `reportFormat`、未知格式 `E_USAGE`、缺 `--write-report` 的 `E_USAGE`）；全套 **729 个，全绿**（54 个测试文件，约 12s）。
- [x] 设计：SARIF 与 markdown 共用同一份 `VerifyResult`，不重新计算；规则顺序与 markdown 的 kind 排序一致（阻断级在前），`partialFingerprints` 不依赖 `target`，改译文不会把同一条 finding 判成新问题。

### AA 阶段（0.34.0，已完成）

- [x] `src/cli/table.js` 新增 `buildJsonlRows(dictionary)` 与 `serialiseJsonl(rows)`：一行一个对象、UTF-8 无 BOM、LF 行尾、键序 `source` / `target` / `contexts`，有 provenance 时追加 `engine` / `locator`；`parseJsonl` 接受 `engine` 与数组 `locator`，单字符串 `locator` 保留 0.15 的 contexts 旧语义。
- [x] `src/cli/runner.js` 的 `commandExport` 接受 `--format jsonl`（`--flat` 仍只对 json 有效）；`bin/yakusha.js` 的 usage 与错误文案同步。
- [x] 测试：`test/export.test.js` 新增 1 条 JSONL 导出 + provenance 往返；`--format jsonl --flat` 进 `E_USAGE` 用例；全套 **730 个，全绿**（54 个测试文件，约 12s）。
- [x] 文档：`docs/export-format.md` §9 改为「JSONL：导入与导出（0.15 / 0.34）」并新增 §9.3，修掉 §9 开头「provenance 要等字典 v2 拍板」的陈旧句；`docs/commands.md` / `docs/json-contract.md` 同步。
- [x] 设计：JSONL 是 `export` 的第四种格式，不新增命令；TSV / CSV 保持三列，provenance 只进 rich JSON 与 JSONL。
- [x] 版内修正：把 `docs/export-format.md` 里 17 处随代码插入而偏移的 file:line 重锚（runner/table 两文件），并把 `docs/commands.md` 的版本戳与命令表补到 0.34、`docs/limitations.md` 的导入段落补上 JSONL 导出。

### AB 阶段（0.35.0，已完成）

- [x] `verify` 新增 `--fail-on error|warning`：默认 `error` 保持原行为（只有 error 让 `outcome` 变 `findings`、退出 1）；`warning` 时 `errors + warnings > 0` 即失败；未知值报 `E_USAGE`、退出 2，消息 `verify --fail-on must be error or warning, not <x>`。
- [x] `src/cli/args.js` 的 `VALUE` 与 `COMMAND_OPTIONS.verify` 加 `fail-on`；`bin/yakusha.js` 的 verify usage 加一行。
- [x] `src/pipeline/report.js` 的 `buildSarif` 接受 `options.failOn`：`invocations[0].executionSuccessful` 按同一阈值计算，`properties` 多一个 `failOn`；默认仍是 `errors === 0`。
- [x] 测试：`test/cli.test.js` 新增 warning-only 用例（默认 0、`--fail-on warning` 退出 1、文本末行 `FAILED, N warning(s) (--fail-on warning)`）与未知值 `E_USAGE` 用例；`test/report.test.js` 新增 SARIF `executionSuccessful` 随阈值变化的用例；全套 **733 个，全绿**。
- [x] 设计：阈值只影响 `outcome`、退出码与 SARIF 的 `executionSuccessful`，不新增载荷键、不改变 `problems` 内容；`doctor` 不读这个选项。

### AC 阶段（0.36.0，已完成）

- [x] `verify` 新增 `--require-complete`：字典里还有未译条目（`pending > 0`）时 `outcome` 变 `findings`、退出 1；`problems` 可以是空数组；不新增载荷键，`--fail-on warning` 可同时用。
- [x] `src/cli/args.js` 的 `BOOLEAN` 与 `COMMAND_OPTIONS.verify` 加 `require-complete`；`bin/yakusha.js` 的 verify usage 加一行。
- [x] `src/cli/runner.js` 的 `commandVerify` 计算 `requireComplete` / `incomplete`，clean-run 早退只在 `!incomplete` 时生效，失败原因用 reasons 数组组 `result` 行与 `outcome`；`src/pipeline/report.js` 的 `buildSarif` / `buildReport` 同步 `requireComplete`（SARIF `executionSuccessful` 还要求 `pending===0`，properties 加 `requireComplete`；markdown 表加 `| require-complete | yes |`，verdict 复算 `--fail-on warning` 与未译条目）。
- [x] 测试：`test/report.test.js` 新增 3 条（markdown verdict 随 `--fail-on`、`--require-complete` 的未完成判定、SARIF 未完成记录），`test/cli.test.js` 新增 2 条（`--require-complete` 的 JSON 与文本行为、`--fail-on warning` 写失败报告）；全套 **738 个，全绿**（54 个测试文件）。
- [x] 设计：`--require-complete` 只改 findings 判定与报告文字，不改 `problems`、载荷键、错误码；`doctor` 不读这个选项。

### AD 阶段（0.37.0，已完成）

- [x] markdown verify 报告的字段表对 `|` 与换行做转义：新增 `tableCell()`（`|` → `\|`、换行 → `<br>`），`game` / `dictionary` / `generated` 三个字段取值都经它。
- [x] `test/report.test.js` 新增 1 条表格转义用例；全套 **739 个，全绿**（54 个测试文件）。
- [x] 设计：只改 markdown 渲染，报告路径、章节、SARIF 与所有载荷键不变。

### AE 阶段（0.38.0，已完成）

- [x] `src/pipeline/verify.js` 的 problem 对象在字典条目带 `locator` 数组时复制一份同名字段（`currentEntry` 跟踪当前条目，所有 10 类判据共用）；没有 provenance 的条目 problem 形状不变。
- [x] `src/pipeline/report.js`：markdown 报告在每条 finding 的 detail 下逐行输出 `at <locator>`（前面缩进三格）；`buildSarif` 的 `results[].properties` 在有条目位置时带 `locator` 数组。
- [x] 测试：`test/verify.test.js` 新增 1 条（codes finding 带 locator）、`test/report.test.js` 新增 1 条（markdown `at` 行与 SARIF `properties.locator`）；全套 **741 个，全绿**（54 个测试文件）。
- [x] 设计：`locator` 是可选新增字段，不改变 problem 的必选五键；报告按条目原样展示，不做路径解析（不同引擎的 locator 形状本来就不同：JSON Pointer、`file:line`、归档条目）。
- [x] 文档：commands 的 verify 载荷与报告示例、json-contract 的 0.38 说明、engines/architecture/DEVLOG/ENGINE-STRATEGY 版本串同步。

### AF 阶段（0.39.0，已完成）

- [x] `src/cli/runner.js` 的 `commandImport`：项目没有字典且带 `--create` 时，`--dry-run` 只在内存里构造 `emptyDictionary`，stderr 提示 `dry run: would create an empty dictionary: <abs>`，不调用 `saveDictionary`；非 dry-run 仍先建空字典再合并。
- [x] 测试：`test/export.test.js` 新增 1 条（`--dry-run --create` 后 `yakusha/dictionary.json` 不存在、`applied` 仍为 1、stderr 有 dry-run 提示）；全套 **742 个，全绿**（54 个测试文件）。
- [x] 设计：只修 dry-run 的写盘路径，`--create` 的既有行为、载荷 8 键、退出码与错误码都不变；文档补上 dry-run 与 `--create` 组合的语义。

### AG 阶段（0.40.0，已完成）

- [x] `src/cli/export.js` 的 `assertNotDictionaryTarget` 增加可选 `reason` 参数，错误消息改为 `refusing to overwrite the project dictionary at <file> (<reason>)`；`export` 的旧调用不传 reason，仍用原句「export is a projection, not a backup」。
- [x] `src/cli/runner.js` 三处写前守卫：`commandVerify` 的 `--write-report`、`commandSpeaker` 的 `--write-names`、`commandTerms` 的 `--write` 在解析出目标路径后立即调用 `assertNotDictionaryTarget`，指向项目字典时报 `E_EXISTS`、退出 2、不写任何文件。
- [x] 测试：`test/cli.test.js` 新增 1 条，对三个命令分别断言退出 2、`E_EXISTS`、消息含 `project dictionary`、字典文件字节不变；全套 **743 个，全绿**（54 个测试文件）。
- [x] 设计：复用 `export` 的既有覆盖守卫，不新增错误码；守卫在打开报告/模板/词表之前执行，所以不会留下半截文件。

### AH 阶段（0.41.0，已完成）

- [x] `src/pipeline/terms.js` 的 `NAME_CONTEXT` 从只认 `.json:name` 扩成 `.json|rxdata|rvdata|rvdata2:name`；RGSS 的 `Actors.rvdata2:name`（XP/VX 为 `.rxdata` / `.rvdata`）现在与 MZ/MV 一样算数据库名表。
- [x] 测试：`test/terms.test.js` 的 `mentions()` 加可选 `nameContext`，新增 1 条循环三种 RGSS 扩展名的用例；全套 **744 个，全绿**（54 个测试文件）。
- [x] 真机核对：VX Ace 样本的 2,085 条字典里，`nameEntries` 从 0 变 35（数据库名表条目；`MapInfos.rvdata2:name` 的 68 条地图名不计入）；该副本译文被注入探针改成 `T:` 前缀，所以只看名表计数，不引用 mined 结果。
- [x] 设计：只扩正则，不改 `terms` 的载荷、阈值或 `toGlossary` 格式；Ren'Py 的 `game/script.rpy:12` 与 Kirikiri 的 `scene1.ks:2` 仍不匹配。

### AI 阶段（0.42.0，已完成）

- [x] 发现：`install --dry-run` 在 MZ/MV 上会创建 `js/plugins/YAKUSHA_Translator.js` 与 `js/plugins.js.yakusha-backup`，在 Ren'Py 上会写 `game/yakusha_translation.rpy`，与 `--dry-run` 的帮助文案（"report what would change without writing"）矛盾；RGSS 的 `--native --dry-run` 0.18 起已正确。
- [x] `src/core/install.js` 的 `installPlugin` 先算 `createdBackup` 与 `state`，`options.dryRun === true` 时直接返回带 `dryRun: true` 的结果，所有复制/写入移到分支之后；`src/engines/renpy/runtime.js` 的 `installTranslation` 在写 `writeAtomic` 之前返回同样带 `dryRun: true` 的计划。
- [x] `src/cli/runner.js` 的 `commandInstall` 在非 native 的 dry run 末尾打印 `dry run   : nothing written`；payload 不新增键。
- [x] 测试：`test/install.test.js`、`test/renpy-runtime.test.js`、`test/cli.test.js` 各新增 1 条，断言文件/备份/plugins.js 均未变化；全套 **747 个，全绿**（54 个测试文件）。

### AJ 阶段（0.43.0，已完成）

- [x] 发现：`install --dry-run` 在 0.42 已能完全不写盘，但破坏性的 `uninstall` 没有任何预览手段，脚本或 GUI 无法在删除插件、译文文件或原生目录之前确认影响。
- [x] `src/core/install.js` 的 `uninstallPlugin` 先算 `removed` / `restored` / `drifted` / `keptBackup`，`options.dryRun === true` 时跳过 `fs.rmSync`、`writeFileAtomic`、`copyFileAtomic` 与备份删除，只返回带 `dryRun: true` 的预测；`src/engines/renpy/runtime.js` 的 `uninstallTranslation` 与 `src/engines/rgss/native.js` 的 `uninstallNative` 同样在删文件/删目录前返回预测。
- [x] `src/cli/runner.js` 的 `commandUninstall` 接收 flags 并把 `{dryRun}` 透传给 adapter；文本末尾加 `dry run   : nothing written`；payload 仍是原来的 5 键（RGSS 另带 `native`），不新增键。
- [x] 测试：`test/install.test.js`、`test/renpy-runtime.test.js`、`test/rgss-adapter.test.js`、`test/cli.test.js` 各新增 1 条，断言 dry run 后插件/备份/译文文件/原生目录原样保留且随后的真实卸载仍然生效；全套 **751 个，全绿**（54 个测试文件）。

### AK 阶段（0.44.0，已完成）

- [x] 发现：MV 游戏常把整棵资产树放在 `www/` 下、`Game.exe` 留在上一层；`scan` 等项目命令把 `www/` 当项目根是对的，但 `launch` 只在这个根里找 exe，于是报 `E_EXE`。
- [x] `src/engines/launch.js` 新增 `launchDirectory(project)`：根目录名为 `www` 且上一层有普通 `.exe` 时用上一层作为启动目录（`data/www` 的浏览器构建除外）；`launchProject` 的 exe 选择与 `cwd` 都改用它，返回的 `root` 仍是项目根。
- [x] 测试：`test/launch.test.js` 新增 2 条（`www/` 布局用上一层、`data/www` 保持原根），全套 **753 个，全绿**（54 个测试文件）。

### AL 阶段（0.45.0，已完成）

- [x] 发现：`scan` 文本模式的 perFile 行用 `file.padEnd(24) + count`，文件名达到 24 字符时计数会直接贴上去（Ren'Py 的 `game/very_long_script_name_that_exceeds_24.rpy1`）。
- [x] `src/cli/runner.js` 的 perFile 输出在文件名长度 ≥24 时补一个空格；短文件名输出逐字节不变。
- [x] 测试：`test/cli.test.js` 新增 1 条（Ren'Py 长脚本名），全套 **754 个，全绿**（54 个测试文件）。

### AM 阶段（0.46.0，已完成）

- [x] 发现：RGSS 的 `install --native --dry-run` 在目录还不存在时把 `state` 报成 `unchanged`（`installNative` 的 dry-run 分支把 `created` 写死为 `false`），与真实安装会得到的 `added` 不一致；JSON 消费者据此会误判为“已经装过”。
- [x] `src/engines/rgss/native.js` 的 dry-run 分支改为 `created: !existed`，与真实安装的 `created` 口径一致；不写盘、`native.dryRun` 与其余载荷不变。
- [x] 测试：`test/rgss-adapter.test.js` 的 dry-run 用例补 `state === "added"`，并新增“已安装后 dry-run 仍报 `unchanged`”1 条；`test/rgss-cli.test.js` 的 JSON 用例补 `state === "added"`。全套 **755 个，全绿**（54 个测试文件）。

### AN 阶段（0.47.0，已完成）

- [x] 发现：Kirikiri `scan` 的归档级 `undecodable` 文案把归档名重复了两遍（实测 `data.xp3: data.xp3: the XP3 index uses an unsupported format ...`），因为 `src/engines/krkr/xp3.js` 的错误消息已经以 `<archive>: ` 开头，`src/engines/krkr/adapter.js` 的 `scanKrkr` 又无条件拼了一次 `item.file + ": "`；文件级错误（`<archive>:<file>: <reason>`）没有这个问题。
- [x] `scanKrkr` 改为仅在错误消息不以 `item.file + ": "` 开头时补前缀；归档级输出变成 `data.xp3: the XP3 index ...`，文件级格式不变，载荷键与错误码不变。
- [x] 测试：`test/krkr-adapter.test.js` 的 `scan: undecodable items are strings the CLI can join` 断言改为 `^broken\.xp3: not an XP3 archive` 并显式排除 `^broken\.xp3: broken\.xp3:`；全套 **755 个，全绿**（54 个测试文件，无新增用例）。
### AO 阶段（0.48.0，已完成）

- [x] 发现：MV 的 `www/` 资产树嵌在 `data/` 下、`data/` 本身是 nw.js 应用目录（`package.json` 的 `main` 指向 `www/`，旁边有 `nw.dll` / `node.dll` 与 `.pak`）时，`launch` 报 `E_EXE`（0.44 的规则把「父目录叫 `data`」一律当浏览器构建，留在资产根找 exe）。实测样本 `D:/H/Games/一次性交易大师`：项目根 `data/www`、真正的 nw.js 启动器是 `data/YM.exe`。
- [x] `src/engines/launch.js` 新增 `isNwjsHost(dir)`（`package.json` + `nw.dll` / `node.dll` / `nw_100_percent.pak` 之一）；`launchDirectory()` 在父目录是 `data` 且是 nw.js 宿主、且有 `.exe` 时取父目录，否则维持 0.44 行为。项目根、载荷 `root` 与错误码不变。
- [x] 测试：`test/launch.test.js` 新增 `launch: an nw.js host under data launches its own runtime`（launch 17→18 条，全套 **756 个，全绿**）；`test/launch.test.js` 原有的 `data/www` 浏览器构建用例保持不变（无清单仍报 `E_EXE`）。真实样本只读核对：`launchDirectory` → `data`、`selectExecutable` → `data/YM.exe`。
### AP 阶段（0.49.0，已完成）

- [x] 发现：`verify --kind width` 不带 `--max-length` 时宽度检查整个被跳过（`src/pipeline/verify.js` 的 `if (maxColumns > 0)`），结果永远是 `problems: none`、退出 0——和 0.19 修掉的「未知 kind 静默过滤」是同一类陷阱：点名要一个检查，却拿回一份必然为空的报告。
- [x] `src/cli/runner.js` 的 `commandVerify` 在 kind 校验后加组合校验：`kinds` 含 `width` 且 `maxColumns <= 0` 时抛 `E_USAGE` `verify --kind width needs --max-length <columns>: the width check has no limit to compare against`；混合列表（`--kind kana,width`）同样受约束，显式 `--max-length 0` 也算没给。不带 `--kind` 的常规 `verify`（宽度默认关）行为不变。
- [x] 测试：`test/cli.test.js` 新增 `cli: verify --kind width without --max-length is a usage error`（bare / 混合列表 / 显式 0 都报 `E_USAGE`，`--max-length 5` 干净跑过），全套 **757 个，全绿**。`bin/yakusha.js` 的 USAGE `--kind` 行补「`--kind width` 也需要 `--max-length`」。
### AQ 阶段（0.50.0，已完成）

- [x] 发现：`install --embed` 在 Ren'Py 上被静默忽略——`commandInstall` 先按 `flags.embed` 读字典，再把 `embed` 传给 adapter，而 `src/engines/renpy/adapter.js` 的 `installRuntime` 只取 `options.language` / `options.dryRun`，`embed` 被丢掉：带不带 `--embed` 都生成同样三行输出、同样一个 `game/yakusha_translation.rpy`，退出 0。Ren'Py 的译文脚本本来就把 old/new 对写在文件里，没有「编译进插件」这一档可切换，所以这是个没有任何作用的标志，与 0.18 的 `install --native` 只在 RGSS 有效同构。
- [x] 同一条路径上还有两处连带问题：①Kirikiri 上 `--embed` 的字典前置检查排在引擎检查之前，缺字典时报 `E_NO_DICTIONARY`，把「这个引擎没有交付层」的事实盖住（`docs/commands.md` 0.49 版把它当成实测行为写进了文档）；②RGSS 上单给 `--embed`（不带 `--native`）同样先读字典，缺字典时给出的是字典错误而不是 `pass --native` 提示。
- [x] `src/cli/runner.js` 的 `commandInstall` 改为按交付档位处理 `--embed`：`adapter.capabilities.runtime === "translation"`（Ren'Py）→ `E_USAGE` `install --embed applies to RPG Maker games only: the Ren'Py translation script already contains the translations`；`runtime === "plugin"`（MZ/MV）→ 保留原来的两道 `E_NO_DICTIONARY` 检查；`runtime === "inject"`（RGSS）与 `runtime === null`（Kirikiri）→ 不读字典，直接落到 adapter 自己的错误（`pass --native` 提示 / `E_NOT_IMPLEMENTED`）。`bin/yakusha.js` 的 USAGE `--embed` 行加 `(RPG Maker only)`。
- [x] 测试：`test/cli.test.js` 新增 `cli: install --embed on Ren'Py is a usage error, not a silent no-op`（`E_USAGE`、退出 2、不生成译文文件、随后普通 `install` 仍然成功）；`test/rgss-cli.test.js` 新增 `cli: install --embed without --native keeps the native hint`（无字典也给出 `pass --native` 提示，不再报 `E_NO_DICTIONARY`）。全套 **759 个，全绿**。

### AR 阶段（0.51.0，已完成）

- [x] 发现：取值选项的空字符串能通过解析——`--write-report ""` 里的 `""` 被当成合法值，`path.resolve("")` 变成当前目录，于是三条写路径（`verify --write-report` / `speaker --write-names` / `terms --write`）报的是 `E_IO cannot write report file: <cwd> (EPERM)`，把「少给了参数」伪装成文件系统错误；同一时刻 `--write-report=`（inline 形式）早已报 `E_USAGE`，`export --out ""` 与 `import --from ""` 也报 `E_USAGE`，只有「空字符串作为独立 token」这条路径漏了。
- [x] 修法：`src/cli/args.js` 的 `parseArgs` 把空字符串与 `--` 一起当缺值（`if (next === undefined || next === "" || next === "--" || next.startsWith("--"))`，见 `src/cli/args.js:207-209`），所有取值选项统一报 `option --<name> requires a value`；完全不给该选项的行为不变（§3 里「空 `--kind` 行为不变」说的是没给这个选项）。
- [x] 测试：`test/cli.test.js` 新增 `cli: an empty option value is a usage error, not a path into the cwd`（`--write-report ""` 与 `--write-report=` 都断言 `E_USAGE` / 退出 2），全套 **760 个，全绿**。
- [x] 顺带核实（未改）：`doctor` 的 `("  " + check.id).padEnd(14)` 与 `config get` 的 `key.padEnd(9)` 没有同类对齐问题；`--max-length` / `--limit` / `--save-every` 给非有限值静默回退默认值是**文档化行为**（commands.md 明写），不属同类缺陷。

### AS 阶段（0.52.0，已完成）

- [x] 发现：`extract` 永不删除游戏已不含的键。实测 mini-mz 副本：extract → 手改一条译文 → 改写 Items.json 里一处台词 → 再 `extract`，`added` 只算新键，旧键原样保留；`doctor sync` 记 `warn`、`status` 的 pending 永远虚高、`verify --require-complete` 永远过不了，而没有任何命令能清掉这些键——工作流在这里断头。
- [x] 修法：`src/core/dict.js` 新增 `mergeExtracted(entries, extracted, engine, options)`（在 `recordExtracted` 与 `translatedOnly` 之间）：先照旧合并（既有键保译文、只加 contexts），再算 `stale = keys(entries) - keys(found)`；`options.prune` 为真才 `delete`，返回 `{added, stale, pruned}`。四个引擎的 `extractIntoDictionary(project, options)` 都改走它并透传到 `adapter.extract(project, options)`（mz / mv / renpy / rgss / krkr 五个 adapter），字典格式与信封不变。
- [x] CLI：`extract --prune`（`src/cli/args.js` BOOLEAN + COMMAND_OPTIONS.extract、runner 的 `commandExtract(dir, flags, sink)`）。默认行为与 0.51 逐字节相同；`stale > 0` 且未 prune 时文本多打 `stale     : N key(s) no longer in the game (pass --prune to drop them)`，prune 后多打 `pruned    : N key(s) dropped`。`bin/yakusha.js` USAGE 加 `extract options:` 块。
- [x] doctor：sync 的 advice 三分支——fresh 与 stale 并存 `run extract; extract --prune drops the stale keys`；只有 fresh `run extract`；只有 stale `the game probably updated - run: yakusha extract --prune <game>`。
- [x] 测试：`test/dict.test.js` +2（合并/报告与 prune 删除含译文键）、`test/cli.test.js` +1（extract → 改数据 → 报 stale → --prune 清键 → 再跑归零的全流程）、`test/renpy-adapter.test.js` +1（`extractIntoDictionary(project, { prune: true })` 线程化，mixed 夹具换掉全部脚本后 prune 只剩新键）。
- [x] 教训：RM 数据数组 1 起（index 0 是 null），测试重写 Items.json 时丢掉这个形状会让抽取器跳过整个文件；Ren'Py 的 .rpyc 是压缩容器，字节扫描 grep 不到其中的字符串，但抽取器能解出——换脚本时要连 .rpyc 一起删。
### AT 阶段（0.53.0，已完成）

- [x] 发现：`import` 对 provenance 的类型错误静默丢弃（0.19 / 0.49 / 0.51 同类问题）。实测：JSONL `engine:123` / `engine:""` 静默丢、`locator:["ok",42]` 静默过滤元素、`locator:123` 静默丢、`contexts:"notarray"` 被悄悄包裹成单元素数组（文档没写）；rich JSON（`--format json`，`parseExportEntries`）同样静默过滤。`loadDictionary` 本身的宽松（`engine` 非空串即收、`locator` 过滤非串）按 0.17 的前向兼容设计保留不改。
- [x] 修法：`src/cli/table.js` 的 `parseJsonl` 与 `src/cli/export.js` 的 `parseExportEntries` 在解析阶段校验——`engine` 出现时必须是非空字符串；`locator` 必须是字符串（0.15 单 context shorthand）或非空字符串数组；`contexts` 必须是字符串数组（JSONL 额外收单串并文档化）；`null` 等其它类型一律 `E_DICTIONARY`。不做五引擎白名单（规格只说「引擎 id」，白名单会破坏外部工具扩展）。
- [x] 测试：`test/export.test.js` +2（JSONL 五种坏形逐个断言行号消息与字典字节不变；rich JSON 六种坏形断言条目名消息）。全量 766 pass / 0 fail。
- [x] 教训：`tempGame()` 只复制 fixture，测试里读字典前必须先 `writeDictionary`；「单串 shorthand」只存在于 JSONL，rich JSON 的 `contexts` / `locator` 一直是数组，两条路径的容错面要分开设计。

### AU 阶段（0.54.0，已完成）

- [x] 发现：真机样本 echo 字典上 `verify` 报 115 条 kana 警告 + 115 条 echo 错误，逐条看全落在 `.ks` 的 `[iscript]`..`[endscript]` 块内——`var mouseDown; // マウスダウン中なら…`、`tf.CommandLabelName = 'どうする？';` 这类 TJS 代码/注释行被当成台词收进字典（5,686 条里 455 条是代码与标签行）；`@` 单行标签（`@macro name=...`、`@wait mode=...`）同样被收。该样本对话已被就地汉化，唯一残留日文恰是这些代码注释。
- [x] 修法：`src/engines/krkr/ks.js` —— `classifyLine` 把行首 `@` 归入标签行；新增私有 `tagName()`（剥 `[`/`@` 后取首个标识符，小写）；`collectKsStrings` 加 `inScript` 状态机（`[iscript]`/`@iscript` 开块、整行 `[endscript]`/`@endscript` 收块、未闭合跳到文件尾）；`nameSetValue` 的取体统一支持两种拼写，`@name_set` 也记说话人；说话人跨脚本块保留。
- [x] 测试：`test/krkr-ks.test.js` +2（@ 标签行分类；iscript 跳过与未闭合 + @name_set 说话人）、`test/krkr-extract.test.js` +1（iscript 与 @ 行不进字典）。全量 **769 pass / 0 fail**。
- [x] 真机复核：同一归档 fresh extract 5,686 → **5,231** 唯一串（减掉的 455 全是代码/标签行，其余零变化）；echo 字典 `verify` 从 115 kana + 115 echo 到 **0/0**。
- [x] 教训：抽取噪声的判据是「这一行引擎会不会显示」，不是「有没有日文」——已经汉化的游戏里唯一残留的日文恰是代码注释；iscript 跳过以后真实样本的 verify 完全干净。

### AV 阶段（0.55.0，已完成）

- [x] 真机缺陷：汉化组常用自定义宏把对白写成 `[「]台词」` 形式（宏「 引用台词），0.54 的「行首 `[` 是标签行」把整行丢掉——Summer Days 副本一口气丢了 4,839 行 / 4,710 条不同可见中文（引号感知扫描实测）。

- [x] 修法：`collectKsStrings` 的标签行分支在 `nameSetValue` 之后若行首是 `[` 就再跑 `stripInlineTags`，可见文本非空则照常收集（引擎显示什么收什么，`[背景 file=庭 trans=false]]` 收出 `]` 也照收）；`stripInlineTags` 扫描 `]` 时跳过引号 span，属性值里的 `]` 不再提前截断标签；`@` 行整行是标签、从不收集；iscript 检查仍在收集之前。

- [x] 测试 +2（krkr-ks +1：bracket-led 行收集与说话人、引号断言；krkr-extract +1：宏引用对白进字典），全量 771；真机 fresh：scan 5,231→9,941 唯一串、extract 9,941 added、echo 字典 verify 0 errors / 0 warnings。

- [x] 教训：把「行首 `[` 就整行跳过」把标签与台词耦合进同一条判定，宏引用对白一行里两者并存时必须分离——判据是「这一行引擎会不会显示」，不是「行首是什么字符」。

### AW 阶段（0.56.0，已完成）

- [x] 覆盖缺口：0.20 的渲染层契约测试只覆盖扫描/能力灰显/字典编辑/密钥输入，拖放（`pathForFile` 委派）、目录选择（`pickDirectory`）、取消转发（`yakusha.cancel`）与进度/警告接线（`onProgress`/`onWarning`、stale `runId` 守卫）没有测试。

- [x] 补齐：`makeDom` 记录 document 级监听器（drop/dragover/dragleave）与 `onProgress`/`onWarning` 回调、`classList` 可观察；新增 7 条用例——拖放走 `pathForFile` 后扫描、无文件的 drop 被忽略、dragging 提示切换、选择器扫描/取消不扫描、cancel 转发、进度条更新且 stale `runId` 不覆盖、警告行前插。无产品代码改动（renderer/preload/handlers 逐字节不变）。

- [x] 教训：①vm 跨 realm 的数组 `deepStrictEqual` 会因原型不同而假失败，先 `[...arr]` 拷回测试 realm 再断言；②批量编辑脚本若所有 edit 基于同一份旧快照，后写会覆盖先写——每处编辑必须现读现写。

### AX 阶段（0.57.0，已完成）

- [x] 缺口：`gui/main.js` 是唯一没有任何契约测试的胶水层——handlers/renderer/credentials/dictionary 各层测试全绿，但「主进程把它们接起来」没人测。0.18 的渲染层块错位与本次两条缺陷同型。
- [x] 缺陷 1（取消断链）：`gui:run` 的 translate 分支创建 AbortController 存进 activeRun，但 `runInWindow` 调 `runGuiCommand` 时没传 signal——`gui:cancel` 与 `window-all-closed` 自 0.14 起一直 abort 无人监听的 controller。修复：`runInWindow` 加 signal 参数并透传（`signal: signal || null`）。
- [x] 缺陷 2（记住密钥崩溃）：useStoredKey 分支 `flags = { ...flags, "api-key": stored.key }` 撞 `const flags` 声明抛 TypeError——「记住密钥」自 0.14 起一用就崩、从未成功注入。修复：改 `let`。
- [x] 测试设施：`test/helpers/electron-hook.mjs`（node:module.register 钩子，stub 与测试进程共享模块实例；main.js 用 ?query 导入拿新实例）+ `electron-stub.mjs` + `gui-handlers-stub.mjs`（重导出真 GUI_COMMANDS 白名单）+ `test/gui-main.test.js` 16 条（单实例锁、IPC 白名单 8 通道、窗口安全参数、导航拒绝、畸形请求归一、取消真达 runner、进度/警告/结果转发、E_INTERNAL 兜底、凭据 round-trip、无配置目录 E_CONFIG、字典通道、目录选择器、second-instance、window-all-closed）。全量 794 pass / 55 文件。
- [x] 教训：stub 的 API 语义要逐个对齐真实实现——`safeStorage.decryptString` 真返回 string，stub 返回 Buffer 让凭据用例失败，且断言抛出使 `release()` 未执行、activeRun 卡死，后两条失败全是它的级联。

### AY 阶段（0.58.0，已完成）

- [x] 缺口：preload 桥是最后一个没有测试的 GUI 胶水层——它是沙箱渲染器唯一能调的东西，契约是三方的（暴露面 / handlers 白名单 / index.html 按钮），任何一侧单独改名都会静默断链。
- [x] 测试：`test/gui-preload.test.js` 11 条；stub 补 `contextBridge` / `ipcRenderer` / `webUtils` 三件（捕获 exposeInMainWorld、记录 invoke/on/removeListener、可配置 getPathForFile 返回值）。断言：暴露 world `yakusha` 与 13 键面；`commands` 与 GUI_COMMANDS 集合相等且无重复；index.html 12 个 data-cmd 按钮全部在桥的命令表里；`run` 请求形状与缺省值（flags→{}、runId→0、useStoredKey 只认严格 true）；四个无参方法裸通道；凭据/字典通道逐参透传；progress/warning/result 三通道订阅 body 透传；退订函数精确移除监听（单独与并存两种）；pathForFile 委托 webUtils。
- [x] 无产品代码改动（preload.js 只补 useStoredKey 的 JSDoc 行）；全量 805 pass / 56 文件。

### AZ 阶段（0.59.0，已完成）

- [x] 缺口：`import` 对同一 source 的重复行所有行都应用、后行覆盖前行，`applied` 把重复计入（3 行读入、2 个唯一条目、applied=3）；rich JSON 因 `JSON.parse` 键去重看不到重复。手工合并表格时静默丢译文。
- [x] 修法：`src/cli/table.js` 的 `parseTable` / `parseJsonl` 加 `seenSources` 查重——同源同译文放行（交给 runner 计数），同源不同译文抛 `E_DICTIONARY`（TSV/CSV 用 `table row N: source X is defined twice with different targets: ...`，JSONL 用 `table line N`）；`briefValue()` 把超长值截到 60 字符内。冲突拒绝在解析阶段，先于 `--create` 写盘，字典字节不变。`runner.js` 的 `commandImport` 预扫描后跳过冗余重复行，文本加 `duplicates: N` 行、载荷加可选第 9 键 `duplicates`（只在 >0 时出现）。
- [x] 测试：`test/export.test.js` +3（冲突拒绝含 JSONL 行号版与字典字节不变；同译文只应用一次并计数；空译文行不参与冲突判定）。全量 808 pass / 56 文件。
- [x] 教训：`run_code` 里解构 `const { read } = tools` 后裸调 `read()` 未定义，部分批次编辑失败需先探测已落项再重试；`commands.md` 引言的版本链停在 0.55（0.56–0.58 是纯测试轮没更），一并补齐。

### BA 阶段（0.60.0，已完成）

- [x] 缺口：`export --out -` 与 `import --from -` 都被显式拒绝（`must be a file path, not -`），但 `verify --write-report -`、`speaker --write-names -`、`terms --write -` 会静默创建一个名为 `-` 的文件；目录目标把底层 `EPERM` 原样带出（`cannot write glossary file: <abs> (EPERM)`），读起来像系统故障。
- [x] 修法：`src/cli/runner.js` 的 `writeOutputFile` 写前 `statSync`（try/catch 包住），是目录抛 `E_IO cannot write <what>: <file> (is a directory)`；三个命令在 `path.resolve` 之前加 `-` 守卫（`E_USAGE`，消息分别为 `verify --write-report must be a file path, not -` / `speaker --write-names ...` / `terms --write ...`）。
- [x] 测试：`test/cli.test.js` +2（三命令 dash 逐字消息、`E_USAGE`/2、目录里不落 `-` 文件；目录目标 `E_IO` 且消息以 ` (is a directory)` 结尾）。全量 810 pass / 56 文件。
- [x] 教训：`sanitizeMessage` 一直把用户主目录缩写成 `~`（`src/cli/envelope.js:78`，防 bug 报告泄露用户名）——断言含临时目录路径的消息时按前后缀断言，别比较完整路径；edit 工具的参数是 JSON 解码后原样落盘，往文件里写 `\(` 字面量要在参数里发 `\\(`。

> 0.60 的 `-` 守卫之后又过了一遍全部数值旗标：`numberFlag` 只验有限、负数小数直通；管道里的 `batchSize`/`charBudget`/`concurrency`/`terms --max-terms` 都有 `> 0` 或 clamp 守卫，负值最多退回默认或「不限」，没有静默错域。唯一真缺陷是 `translate --limit`：`src/pipeline/translate.js` 用 `out.slice(0, limit)` 取前 N 条 pending——`--limit 0` 退出 0 一条不翻（silent no-op）、`--limit -3` 的负 `slice` 从尾部丢 3 条、`--limit 2.5` 被静默截断。`verify` / `speaker` / `terms` 的 `--limit` 是纯展示截断（载荷恒带全量），不受影响。

### BB 阶段（0.61.0，已完成）

- [x] 缺口：`translate --limit 0` 退出 0、一条不翻（用户以为翻译过）；`--limit -3` 从尾部静默丢条目；`--limit 2.5` 被静默截断——与 0.19（未知 `--kind`）、0.49（width 无 max-length）、0.51（空字符串路径值）同一类「静默吞输入」缺陷。
- [x] 修法：`src/cli/runner.js` 的 `commandTranslate` 顶部（在任何项目/字典读取之前）校验 `flags.limit`：不是至少 1 的整数就抛 `E_USAGE` `translate --limit must be a whole number of entries (at least 1), not <value>`；USAGE 行补 `(at least 1)`。
- [x] 测试：`test/cli.test.js` +1（`0` / `-3` / `2.5` / `abc` 各断言 rc=2、`E_USAGE`、逐字消息；`--limit 1` 退出 0 且 `translated === 1`）。全量 811 pass / 56 文件。
- [x] 教训：负数是 `slice` 语义的隐雷——`slice(0, -3)` 是合法的「去掉尾部 3 个」，静默改变运行范围；数值旗标的守卫必须放在「把值交给管道」之前，而不是依赖管道里的默认值兜底（`|| 40` 只能兜 0，兜不住负数语义）。

> 0.61 收尾后又把 translate 剩下的数值旗标过了一遍：`--batch-size` / `--char-budget` 为负时 `buildBatches` 每条自成一批（32 条 → 32 批，实测确认）——mock provider 下毫无感觉，真 provider 上请求量放大且没有任何提示；`--timeout` 为负时 `provider.js` 的 `setTimeout(…, 负数)` 立即 abort，所有批次全灭；`--concurrency` 有 clamp、`--save-every` 负数等于 0 的「关闭」（无害）、`--temperature` 取值范围随 provider，都不动。

### BC 阶段（0.62.0，已完成）

- [x] 缺口：`translate --batch-size -5`（或 `--char-budget -100`）把批量静默坍缩成每请求 1 条——mock 下 rc 0，真 provider 上请求量放大几十倍且零反馈；`--timeout -1` 让所有请求立刻中止；非有限值（`abc`）按 `numberFlag` 静默回退默认。与 0.61 的 `--limit` 同一类「静默吞输入」。
- [x] 修法：`src/cli/runner.js` 新增 `requirePositiveIntFlag(flags, name, unit)`，`commandTranslate` 顶部对 `limit` / `batch-size` / `char-budget` / `concurrency` / `timeout` / `max-tokens` 统一校验（不是 ≥1 整数就 `E_USAGE`，消息带旗标名与原值；0.61 的 `--limit` 消息逐字不变）；`--temperature` 与 `--save-every` 有意不校验（前者范围随 provider，后者 `0`/负数都表示关闭）。bin USAGE 的 batch-size / char-budget / concurrency 三行补 `(at least 1)`。
- [x] 测试：`test/cli.test.js` +1（`0` / `-5` / `abc` / `-100` / `0` / `-1` / `-100` 七组坏值逐字消息 + 一组合法值 `--batch-size 2 --char-budget 100 --concurrency 1 --timeout 5000 --max-tokens 512` 跑通 32 条）。全量 812 pass / 56 文件。
- [x] 教训：`||` 默认值只能兜 0（falsy），兜不住负数——负数是 truthy，会一路穿进批量/超时逻辑；凡是「形状」类数值旗标（决定请求怎么发）都要在命令层验 ≥1，「开关」类（save-every）负数退化到关闭反而无害，可以放行。

### BD 阶段（0.63.0，已完成）

- [x] 缺口（两处读取错误 + 一处静默空跑）：`translate --glossary <dir>` 报 `E_USAGE` 且消息里带裸 errno（`cannot read glossary: EISDIR: illegal operation on a directory, read`）——读盘失败是 I/O 问题，不是用法问题，裸 errno 也不该出现在用户消息里；`import --from <dir>` 同样把裸 `EISDIR` 带出来；`translate --context <typo>` 把待翻条目全挡掉后打印 `translated: 0/0 this run` 并退出 0，和「字典已翻完」长得一样。
- [x] 修法：`src/cli/runner.js` 的 glossary 读取拆成「读」（`EISDIR` → `E_IO cannot read glossary: <abs> (is a directory)`；其它 → `E_IO cannot read glossary: <abs> (<code>)`）与「解析」（保持 `E_USAGE`）两段；`import` 的读取失败按 `ENOENT` / `EISDIR` / 其它码分三句；`normalizeContexts` 的结果提前到 `const contextFilter`，运行后若 `contextFilter` 存在、`result.total === 0` 且字典里还有 pending，就 `sink.warn("warning: no pending entries match --context ...")`（多值时逗号连接，退出码仍 0）。
- [x] 测试：`test/cli.test.js` +3（glossary 目录 → `E_IO`；import 目录 → `E_IO`；`--context` 零匹配的单值/多值与命中对照，用 `spawnSync` 才看得到成功退出时的 stderr）。全量 815 pass / 56 文件。
- [x] 教训：①「文件读不出来」属于 I/O，不要落进 `E_USAGE`——用法错误是「参数形状不对」，不是「这台机器上读不到」；②`execFileSync` 在子进程成功退出时丢掉 stderr，凡断言警告通道的用例必须用 `spawnSync`；③信封的 `sanitizeMessage` 会把 home 目录改写成 `~`，断言含临时路径的消息只能比形状（startsWith / endsWith）。

### BE 阶段（0.64.0，已完成）

- [x] 缺口（一个会把文件写到错地方的坑）：CLI 把参数原样交给 `detectProject`，而五个 adapter 都会向上找项目（「指到游戏的子目录」是正常用法）。于是**拼错的路径不会报错**，而是落到父目录里第一个像项目的地方。实测：在 PowerShell 7 里用 cmd 语法 `set G=...` + `"%G%"`，`%G%` 成了字面量路径，Kirikiri adapter 沿父目录找到工作区（那里有一个 `rokan_patch.xp3`），`extract` 就在工作区的 `yakusha\dictionary.json` 写了一份空字典；`install --native` 报「applies to RGSS games only」、`launch` 报「no .exe found in 工作区」——三条错误都和用户给的路径无关。
- [x] 修法：`src/cli/runner.js` 的 `requireProject` 在探测前先 `statSync(path.resolve(dir))`：不存在 → `E_NOT_PROJECT` / `no such directory: <abs>`；存在但不是目录 → `E_NOT_PROJECT` / `not a directory: <abs>`。CLI 与 GUI 共用这一个入口，所以两边同时生效；库调用方（`detectProject` / `openProject`）保持原样，向上找的语义不变。
- [x] 测试：`test/cli.test.js` +2 —— 父目录放一个 `.xp3` 的「像 Kirikiri 项目」场景下，不存在的子路径必须报 `no such directory`（复现的就是上面的事故形状）；文件路径必须报 `not a directory`。全量 817 pass / 56 文件。
- [x] 教训：①「向上找项目」和「路径写错」是同一段逻辑里的两个意图，必须在入口用一次 `stat` 分开；②信封的 `sanitizeMessage` 会把 home 目录改写成 `~`，断言临时路径只能比尾部，不能 `includes` 全路径。

### BF 阶段（0.65.0，已完成）

- [x] 缺口（一条把真问题藏起来的静默退出）：用户报「`npx electron gui/main.js` 没有 GUI 出现」。实测根因是 `app.requestSingleInstanceLock()` 返回 `false`——浏览器进程写不了默认 profile 目录（`%APPDATA%\Electron`（未设应用名时的兜底名），stderr 只有 `process_singleton_win.cc:454 Lock file can not be created! Error code: 5`），而 `gui/main.js` 顶层 `if (!gotLock) { app.quit(); }` 直接退出、退出码 0、无任何提示，和「程序根本没跑」无法区分。
- [x] 定位过程（仓库外探针）：`--user-data-dir` 指到**可写**目录（工作区内）后应用正常起窗（窗口句柄非 0）；指到不可写目录（`%APPDATA%\yakusha`、工作区外的临时目录）仍报同一个 error 5。0.16 记的「换 user-data-dir 无效」只在当时试过的不可写路径上成立，结论已更正（docs/gui.md §9 第 3 条、§10）。
- [x] 修法：`gui/main.js` 锁失败分支改成「打一行 `[yakusha]` stderr + `dialog.showErrorBox` 说明 + 退出」，消息里点名 profile 目录与 `--user-data-dir=<writable folder>` 出路；`dialog` 抛错（无窗口站/headless）时只留 stderr。
- [x] 测试：`test/helpers/electron-stub.mjs` 补 `app.getPath` / `dialog.showErrorBox` / `state.errorBoxes` / `state.userDataPath`；`test/gui-main.test.js` 首条从「锁失败即静默退出」改为「锁失败必须解释自己并退出」（断言 quit 1 次、无 IPC、无窗口、错误框 1 个且含 `--user-data-dir` 与 profile 路径、stderr 1 行）。`test/gui-main.test.js` 16 条全绿。
- [x] 顺手：`package.json` 加 `"start": "electron gui/main.js"`（`npm start`）；CHANGELOG 0.65.0；docs/gui.md 新增 §10「启动与排障」（静默退出 / error 5 / `ELECTRON_RUN_AS_NODE` / 0x80000003 四条）。
- [x] 教训：①「锁拿不到」在 Electron 里是两种完全不同的故障（真的开了第二个窗口 / profile 写不进去），必须给出可区分的说明，否则用户只能看到「没反应」；②排查 GUI 启动要先分清「进程没起来」「起来了但没窗口」「窗口起来了但空白」三层，退出码 + 窗口句柄 + stderr 三件套足够定位前两层；③自动化会话里的路径写权限与用户桌面会话不同，同一故障要用 `--user-data-dir` 交叉验证才能判断是环境还是代码。

### BG 阶段（0.66.0，已完成）

- [x] 缺口（报错框指错目录）：0.65.0 的锁失败提示用 `app.getPath("userData")` 拼目录，但用户传 `--user-data-dir` 时 Chromium 的 profile 已经换到别处，`getPath("userData")` 不变——提示框会点名一个根本没参与失败的目录。
- [x] 修法：`gui/main.js` 先读 `app.commandLine.getSwitchValue("user-data-dir")`，没有才退回 `app.getPath("userData")`。
- [x] 测试：`test/helpers/electron-stub.mjs` 的 `app` 加 `commandLine.getSwitchValue`（读 `state.switches`）；`test/gui-main.test.js` +1 条（传了 `--user-data-dir` 时提示框必须点名该目录、且不得再出现 `AppData/Roaming/yakusha`），17 条全绿。
- [x] 文档：`docs/gui.md` §10 补第五种故障形态——「什么都没打印、终端立刻回到提示符」= Chromium 沙箱在应用代码之前就崩了，`npm start; $LASTEXITCODE` 得 `-2147483645`（0x80000003），`npm start -- --no-sandbox` 可验证；并把第 1 条（静默退出）与它区分开。
- [x] 教训：①Electron 的「profile 目录」有两个来源（`--user-data-dir` 开关、`app.getPath("userData")`），提示用户去修哪个之前必须确认是哪一个真的失败了；②「什么都没打印」和「打印了锁错误」是两层完全不同的故障——前者进程没活到应用代码，任何 JS 层的提示都不可能打出来，只能在文档里教用户看退出码。

### BH 阶段（0.67.0，已完成）

- [x] 缺口（GUI 在受限环境里根本起不来）：用户三种启动命令都报同一个锁错误（`--user-data-dir` 指到工作区内的 profile 目录时连错误框都没有，只是静默回到提示符）。逐层实测的结论是**限制不在目录、在可执行文件的位置**：本机对「映像位于项目内」的进程只允许写项目内的路径，写 `%TEMP%`、`%APPDATA%`、工作区一律 EPERM。于是 Chromium 既建不出 `%APPDATA%\Electron` 里的 profile/锁文件（error 5），沙箱初始化也失败（0x80000003，死在任何应用代码之前）；`--user-data-dir` 挪不动这条限制，所以指到哪个可写目录都一样失败、且那些目录事后根本没被创建。
- [x] 证据（5 组，全部本机）：①最小 Electron 探针在项目内 → `workspace=ok`、其余全 EPERM，同一个探针用 `node.exe` 跑全 ok；②把 `electron/dist` 复制到项目外 → 同一探针全 ok；③项目外的 `electron.exe` 跑真 GUI，无任何参数即开窗（hwnd 非 0、stderr 空、`%APPDATA%\Electron` 建出完整 profile）；④计划任务（脱离会话进程树）跑项目内的 electron 仍全 EPERM ⇒ 按映像路径生效，对用户自己的终端同样成立；⑤clang 编的无签名 hello.exe 放项目外可写、复制进项目内即全部 FAIL ⇒ 与签名无关。
- [x] 修法：新增 `gui/profile.js`（`canWriteDir` = mkdir + 写探针 + 删；`resolveProfileDir` 按 `--user-data-dir` → `app.getPath("userData")` → 应用目录旁的 `.yakusha-gui-profile`（或 `YAKUSHA_GUI_PROFILE`）挑第一个可写目录，返回 `{dir, source, fellBack, tried}`，不 import electron 所以可单测）。`gui/main.js` 在 `app.requestSingleInstanceLock()` **之前**调用它，`fellBack` 时 `app.setPath("userData", dir)` + stderr 一行说明；锁失败分支改报「真正生效的目录」，并在文案里补一句「若程序被限制在它所在的目录里，可写目录不够，要把 Electron 放到项目外运行」。
- [x] 测试：新增 `test/gui-profile.test.js` 6 条（switch 优先 / userData 次之 / 回退目录 / `YAKUSHA_GUI_PROFILE` 覆盖 / 全不可写时报告试过的目录 / `canWriteDir` 真写盘且不残留探针文件）；`test/helpers/electron-stub.mjs` 加 `app.setPath`（记 `state.setPathCalls`/`state.paths`）、默认 `userDataPath` 换成真实临时目录（否则每条用例都会走进回退分支）；`test/gui-main.test.js` 的「错误框点名目录」改为断言包含 `state.userDataPath`、`--user-data-dir` 那条改用真实可写临时目录、+1 条「默认目录不可写 → 回退到应用目录旁并警告」（用「路径在一个普通文件下面」构造任何平台都建不出来的目录）。835 条全绿。
- [x] 验证（真机，本机受限环境）：`node_modules/electron/dist/electron.exe gui/main.js --no-sandbox` → stderr 一行 `the default profile folder is not writable; using <repo>\.yakusha-gui-profile`、窗口句柄 8786364、标题 `yakusha`、回退目录建出完整 profile（Cache/Code Cache/Network/Local Storage…）。即受限环境里只剩 Chromium 自己的沙箱参数需要给。
- [x] 文档：`docs/gui.md` §10 第 1/2 条补自动回退与 stderr 那行的读法，新增第 7 条「`--user-data-dir` 指到哪都报 error 5、目录还没被创建」= 限制跟着映像路径走，解法是把 Electron 放到项目外；§9 第 3 条验收补 0.67 记录。
- [x] 教训：①Electron 的两类启动故障（沙箱崩溃、锁失败）在受限环境里是**同一条限制**的两个表现，先查「这个 exe 能写哪里」比查 ACL、杀软、IFEO 都快；②`--user-data-dir` 只换 profile 路径，不改变进程能写什么，把它当成万能解会浪费一整轮排查；③测试里任何「探测目录是否可写」的代码都不该拿假路径当默认值——假路径会把正常路径的用例全带进回退分支。

### BI 阶段（0.68.0，已完成）

- [x] 缺口（用户真机验收第一步就卡住）：`yakusha launch <game>` 报 `error: the native injector failed: error: the hook DLL could not be loaded into the game`（`native/injector/src/main.rs` 里远程线程的 `LoadLibraryW` 返回 0，`src/engines/rgss/native.js` 包成 `E_EXE`）。四个组件齐全、`manifest.json` 校验通过，所以不是安装或完整性问题。
- [x] 证据 1（依赖目录）：`llvm-objdump -p native/prebuilt/yakusha_rgss_hook.dll` 的导入表里有 `libunwind.dll`（gnullvm 目标动态链接 Rust unwinder）。Windows 解析 DLL 自己的导入表走**应用程序目录**（`Game.exe` 所在目录），不是被加载 DLL 的目录，所以 `yakusha\native\libunwind.dll` 永远找不到。把 `yakusha\native` 临时加进 `PATH` 再 launch → 成功（pid 50256、窗口标题正常），机制确证。
- [x] 证据 2（bootstrap 没执行）：注入成功后 `yakusha/native/rgss-hook.log` 停在 `bootstrap N chars -> 0`，没有 `bootstrap ready`。`RGSSEval` 对失败只返回 0，所以「注入成功」与「译文生效」是两件事。
- [x] 证据 3（编码）：在 bootstrap 前置探针打印到日志——`YAKUSHA_ROOT.encoding` = `ASCII-8BIT`、`Encoding.find("filesystem")` = `ASCII-8BIT`、`File.exist?(File.join(YAKUSHA_ROOT, "Game.exe"))` 抛 `Encoding::UndefinedConversionError: "\xE3" from ASCII-8BIT to UTF-8`；`YAKUSHA_ROOT.dup.force_encoding("UTF-8")` 之后 `File.exist?` → true、`dictionary.txt` 可读。
- [x] 证据 4（语法）：旧 bootstrap 每个方法用 method-level `rescue`（`def self.log(message) ... rescue Exception ... end`），这是 Ruby 2.5+ 语法；RGSS3 内嵌 Ruby 1.9.2（XP / VX 是 1.8），整文件语法错误 → `RGSSEval` 静默返回 0。
- [x] 修法：注入器在 `LoadLibraryW` 之前先 `SetDllDirectoryW(hook 目录)`，两个函数都用 `GetProcAddress` 解析；新增 `absolute` / `write_remote` / `remote_call` / `fail_process`，进程创建后的任何失败都 `TerminateProcess` 再退出（旧版会留下挂起的 `Game.exe`，实测两个僵尸进程 21824 / 49628）。bootstrap 顶部 `YAKUSHA_PATH = YAKUSHA_ROOT.dup` + `force_encoding("UTF-8")`（`respond_to?` 守卫兼容 1.8），全部改 `begin/end` rescue，`Vocab` 补丁同时处理常量（VX Ace）与无参方法（XP / VX，用 `class << Vocab` 而不是 1.8 没有的 `define_singleton_method`），`load_data` 里 translate / install_hooks 各自 rescue，Ruby 侧异常绝不崩游戏。
- [x] 验证（真机）：`node native/build.mjs` → `install --native` → **干净 PATH** 下 `launch` 成功；`Get-Process -Module` 看到 hook 与 `libunwind.dll` 都从 `yakusha\native\` 加载；日志 `bootstrap ready` → `dictionary loaded: 10 entries` → `System.rvdata2 +9`、`Items.rvdata2 +1`（正好对应词表 10 条），`vocab patched: 0 constants, 0 methods`（该样本标题命令本来就是简体中文，菜单词走 `System` 的用語）。标题界面截图正常。
- [x] 测试：新增 `test/rgss-native-source.test.js` 5 条（UTF-8 重新打标签在任何 `File` 调用之前 / 不含 Ruby 2.x 语法 / `bootstrap ready` 是最后一句 / `SetDllDirectoryW` 在 `LoadLibraryW` 之前 / 失败必须 `TerminateProcess`）。840 条全绿。
- [x] 文档：`docs/engines.md` §7.7 原理补 `SetDllDirectoryW`、UTF-8 重新打标签、`Vocab` 常量与「`bootstrap ready` 是健康标志」；已知限制补「只用 1.8 / 1.9 语法，1.8 的路径编码未实机验证」；`docs/limitations.md` 同步。
- [x] 教训：①「注入成功」≠「译文生效」——hook 日志必须有 `bootstrap ready` 才算 Ruby 侧起来了；②Windows 加载 DLL 的依赖看的是**进程的应用程序目录**，不是 DLL 自己的目录，带附带 DLL 的注入组件必须 `SetDllDirectoryW`；③宿主内嵌的 Ruby 版本决定了可用语法，method-level `rescue` 这类新语法失败时是静默的；④`RGSSEval` 传进来的字符串一律按 ASCII-8BIT 处理，路径先 `force_encoding("UTF-8")`。

### BJ 阶段（0.69.0，已完成）

- [x] 缺口（用户真机验收第二轮）：存档 / 读档界面仍是日文——「どのファイルをロードしますか？」「ファイル 1」…「ファイル 30」「ロードする / しない」。用户要求「改 glossary 把图里的日文翻掉」，照着加词表后才发现**加了也无效**。
- [x] 原因 1（抽取器看不到）：这些串住在 `Data/Scripts.rvdata2` 的脚本常量里（`Vocab::LoadMessage` / `Vocab::File`，以及存档脚本 `39780959` 的 `ZiifSaveLayoutA::V_LConfirmation*` / `V_None`），而 `src/engines/rgss/extract.js:15-20` 明确跳过 355/655（脚本指令）、231/322（文件名）、108/408（注释）——翻译脚本源码会把代码改坏。整个 `src/engines/rgss/` 里没有任何 zlib 处理，`Scripts.rvdata2` 从未被读过。
- [x] 原因 2（词表只填空）：`src/pipeline/translate.js` 的 glossaryOnly 分支只遍历 `dict.entries` 现有键，词表里多出来的键直接丢掉，所以「词表里有、字典里没有」的文本永远翻不到。
- [x] 勘察（仓库外脚本 `dump-scripts.mjs` / `dump-all-scripts.mjs`）：`unmarshal(Scripts.rvdata2)` 的数组在 `.value`（不是返回值本身）；141 条脚本，每条 `[id, nameNode, codeNode]`，`codeNode.bytes` 是 zlib deflate 的 UTF-8，`inflateSync` 141/141 成功；141 个 `.rb` 导出到仓库外可 grep。
- [x] 绘制路径：存档列表是 `draw_text(x, y, w, h, Vocab::File + " #{index + 1}", align)`（一个拼好的字符串，所以要「前缀 + 数字」规则）；命令与帮助行走 `add_command` / `Window_Help#set_text`，最终都落到 `Bitmap#draw_text`。
- [x] 修法 1（`native/rgss-hook/bootstrap.rb`）：`Bitmap.class_eval` 里 `alias_method :yakusha_original_draw_text, :draw_text`，重定义 `draw_text(*args)` 把参数里第一个 String 交给 `Yakusha.translate_drawn`；精确命中直接换，未命中按 `/\A(.*?)([ ]*)([0-9]+)\z/` 拆成「前缀 + 空格 + 数字」，前缀命中就重建；`install_hooks` 开头与 `bootstrap ready` 之前各调一次 `install_draw_hook`（`defined?(Bitmap)` 守卫、`@draw_hooked` 幂等），首次命中写一行日志。
- [x] 修法 2（词表播种）：`src/core/dict.js` 新增 `addEntry(dict, key, text)`（走 `Object.defineProperty`，`__proto__` 这类键不污染原型）；`src/pipeline/translate.js` 的 glossaryOnly 分支对字典里没有的词表键先 `validateTranslation`，通过才 `addEntry` 并计 `added`；`src/cli/runner.js` 打 `seeded    : N new entries the extractor never saw, taken from --glossary`，载荷加 `seeded`（普通与 `--dry-run` 两条路径都加）。
- [x] 测试：`test/translate.test.js` +2（播种成功 / 坏译文不播种）、`test/rgss-native-source.test.js` +1（钩子在 `bootstrap ready` 之前、用 `alias_method`、数字规则还在）。全量 843 条全绿。
- [x] 验证（本机真机）：`node native/build.mjs` 重建 `native/prebuilt`（bootstrap sha256 `5bd2442c…`）；词表扩到 19 条，`translate --glossary-only` 输出 `seeded    : 9`、`progress  : 19/2093`；`install --native` 时游戏进程还开着（DLL 被锁）报 `EPERM: ... rename`，必须先关游戏再装。
- [x] 教训：①「词表覆盖不到」先分清是**匹配不到**还是**根本没有这个键**——后者要补的是抽取面，不是词表；②脚本里的界面文本不要试图翻译源码（会改坏代码），运行时绘制钩子 + 精确匹配是安全的那一侧；③`draw_text` 拿到的往往是拼好的整串，只做精确匹配会漏掉所有带序号的标签，必须给一种可解释的拼接规则，并把它写进日志与文档。

### BK 阶段（0.70.0，已完成）

- [x] 缺口：0.69 的绘制钩子只在「引擎把字符串交给 `Bitmap#draw_text`」时才生效。第二款真机样本（VX Ace / `RGSS301.dll` / 2.0 GB 归档 / 320 个数据文件）注入全绿（`bootstrap ready`、`dictionary loaded: 22 entries`、`draw_text hook installed`、`vocab patched: 3 constants, 0 methods`、`System.rvdata2 +9`、`Skills.rvdata2 +1`），标题菜单却一个字都没变。
- [x] 诊断：`bootstrap.rb` 新增 `Yakusha.trace_drawn`（`translate_drawn` 的第一句），`ENV["YAKUSHA_DRAW_TRACE"] == "1"` 时把前 50 个不同的绘制字符串写成 `drawn: ...`。实测该样本标题界面只画出 `drawn: 00:00` 与 `drawn: e` —— 它的标题菜单是自绘位图字体，不经过 `Bitmap#draw_text`；钩子没有失效，是这条路不存在。
- [x] 测试：`test/rgss-native-source.test.js` +1（trace 必须受 `ENV["YAKUSHA_DRAW_TRACE"]` 控制、上限 50 条、且在字典查询之前调用）。全量 844 条全绿。
- [x] 文档：`docs/engines.md` §7.7 原理段补 `YAKUSHA_DRAW_TRACE=1` 的用法与「只有零星几条 = 自绘」的判读；已知限制首条改为两款真机样本（`RGSS300.dll` / `RGSS301.dll` + 2.0 GB），新增「自绘文字不进钩子」一条；`docs/limitations.md` 同步。
- [x] 教训：①「没有效果」要能区分三种情况——钩子没装上、钩子装上了但游戏不走这条路、走了这条路但字典里没有；②给运行时钩子配一个开关式的观测点，比反复猜测便宜得多；③真机样本越多，越要把「覆盖三处」写成具体条件，而不是「支持 RGSS」。

### BL 阶段（0.71.0，已完成）

- [x] 缺口（用户 2026-11-07）：五个引擎里每种只有一种交付方式，但 RGSS 必须显式写 `install --native`，其他引擎又不接受这个旗标——一个旗标只为一个引擎存在，用户问「能不能让 install 按引擎自动选择」。
- [x] 修法（`src/cli/runner.js`）：`nativeRequested` 仅用于拒绝「非 RGSS 却显式给 --native」；实际 `native = adapter.id === "rgss"`，普通 `install` 自动传 `native: true`。adapter 的 API 不改：直接调 `installRuntime` 不带 `native: true` 仍抛 `E_USAGE`（库层契约与 CLI 分离）。
- [x] 互斥：RGSS 上 `--embed`（带不带 `--native`）报 `install --embed cannot be used with RGSS: the injector reads dictionary.txt at run time`；其他引擎显式给 `--native` 仍 `E_USAGE`；`--native` 在 RGSS 上继续可用，是 0.18–0.70 脚本的兼容别名。
- [x] 同步：`bin/yakusha.js` 的 help、`src/core/doctor.js` 的重装提示、`src/engines/rgss/native.js` 的缺字典/未安装/损坏三条消息全部改为 `yakusha install <game>`；`gui/renderer/renderer.js` 删除 `lastEngine` 与自动补 `--native` 的逻辑，install/uninstall 按钮只发命令名。
- [x] 测试：`test/rgss-cli.test.js` 的 install 主用例改为普通 `install` 成功、`--native` 作为兼容别名保留、RGSS `--embed` 新文案、缺字典新文案；`test/rgss-adapter.test.js` 的 doctor 文案；`test/gui-renderer.test.js` 的 flags 断言从 `{native:true}` 改为 `{}`；`test/gui-e2e.test.js` RGSS 链路改普通 install。全量 844 条全绿。
- [x] 文档：commands / README / engines / json-contract / gui / limitations / design / architecture / games / native README / ENGINE-STRATEGY 的当前说明统一为「install 按引擎自动选择，--native 是兼容别名」；历史版本行保留当时的 `--native` 写法并加注。
- [x] 教训：①一个旗标只在某一个引擎上有意义，说明这个选择应该属于 adapter，而不是 CLI 的公开开关；②兼容别名比删旗标便宜——0.18–0.70 的脚本、文档和肌肉记忆都不用改；③错误消息是契约的一部分，改提示时要逐个 adapter 的测试一起过。

### BM 阶段（0.72.0，已完成）

- [x] 缺口（用户 2026-11-08）：GUI 仍是按钮平铺，命令结果只出现在页面底部的 Activity 里；点击按钮后没有即时反馈，必须滚到底才知道成功还是失败。
- [x] 界面：`gui/renderer/index.html` 与 `style.css` 重做成「深色侧栏（Overview / Workflow / Dictionary / Settings / Log）+ 右侧三阶段工作台（Prepare / Translate / Deliver）+ Inspector」；所有既有元素 id 与 12 个 `data-cmd` 按钮原样保留，能力灰显、键盘与 IPC 接缝不变；窗口 1180×820、最小 980×700、背景 #f5f1e9。
- [x] 反馈：`gui/renderer/renderer.js` 的 `showToast` 在命令开始前发 busy toast，结束后按 `ok` / `outcome` 变 success / warning / error；正文是一行摘要（scan 报引擎与文件/字符串数，translate 报进度，doctor 报 verdict），最多 4 条，成功 4.2 s、失败 8 s、可点击关闭；页面底部的 Activity / Raw response 面板移除。
- [x] 日志：新增 `gui/log.js`（无 Electron 依赖，可单测）——`guiLogPath()` 解析 `YAKUSHA_CONFIG_DIR` 或 `%APPDATA%\yakusha` 下的 `logs/gui.log`，`sanitizeFlags()` 把 `api-key` / `token` / `secret` / `authorization` 写成 `[redacted]`，`appendGuiLog()` 以 JSONL 追加且失败不影响命令；`gui/main.js` 写 `run.start` / `run.warning` / `run.result`，并新增 `gui:log-path` 与 `gui:open-log` 两个通道；Settings 的 `Open log file…` 调用系统默认程序打开（必要时先创建空文件）。
- [x] 测试：`test/gui-main.test.js` 20 条（脱敏、路径、打开通道、写入失败仍返回命令结果），`test/gui-renderer.test.js` 17 条（busy / success / warning / error、每条命令只显示一条、点击关闭）；三个 GUI 文件共 48 条；全量 839 条全绿。
- [x] 真机：仓库外 Electron 37.2.3 打开真实窗口，CDP 调 `window.yakusha.run('scan', ['D:/H/Games/桜御前'], {}, 7, false)` 返回 `ok`，日志文件按 `run.start` → `run.result` 顺序落盘（`durationMs: 298`，完整 envelope）；截图确认成功 toast 与日志路径。
- [x] 文档：`docs/gui.md` §3 操作反馈、§5 运行日志、§9 验收条目、§10 排障（日志文件位置）同步；README 的 GUI 一节补 toast / 日志文件；CHANGELOG 0.72.0；DEVLOG 版本表与阶段记录。
- [x] 教训：①「日志」有两种用途——给用户看的是结论（toast 一行），给排查看的是证据（JSONL 全量），混在一个 Activity 面板里两头都不好用；②toast 是瞬时状态，不是历史记录，必须有落盘日志兜底；③界面重做只动 DOM 与样式，不动元素 id 与 data-cmd，是让 900 行外壳不返工的关键。

### BN 阶段（0.73.0，已完成）

- [x] P0-1：新增 `src/engines/contract.js`（`CAPABILITY_KEYS` / `capabilities` / `detectOk` / `detectFail` / `notImplemented`），RPG Maker 的 `detectFor` / `scanProject` / `extractIntoDictionary` / `installRuntime` / `uninstallRuntime` 搬到 `src/engines/rm/base.js`；`src/engines/adapter.js` 变成兼容 re-export，MZ/MV 与 Ren'Py/RGSS/Kirikiri 的 import 路径不再带另一引擎的文件系统逻辑。
- [x] P0-2：新增 `src/services/doctor.js` 收纳 engine-neutral `diagnose`、`DEFAULT_DICT_PATH` 与通用 runtime 文案；新增 `src/engines/rm/diagnostics.js` 收纳 RM 安装/备份/嵌入译文/运行时查找；`src/core/doctor.js` 变兼容 facade（旧深路径与直接调用行为不变），MZ/MV adapter 增加 `diagnostics()`，runner 只传函数给服务。
- [x] P0-3：新增 `src/languages/ja.js`（`TRADITIONAL` / `VERIFY_KANA` / `isUntranslated` / `japaneseToChinese`）与 `src/languages/en.js`；`src/engines/profile.js`、renpy/rgss/krkr 的 profile 只保留各自 grammar 与 prompt，重复的假名表与繁简表清零。
- [x] P1-5：新增 `native/verify.mjs`（manifest schema=1、四项固定文件、SHA-256、路径穿越/符号链接/额外文件全拒绝），`package.json` 加 `prepack`，`native.yml` 在构建后跑 `node native/verify.mjs` 并断言 `npm pack --dry-run` 含 `native/prebuilt/*` 与 `gui/main.js`；新增 `test/native-package.test.js` 13 条。
- [x] P1-4：新增 `gui/commands.js` 白名单、`gui/worker.js` 入口与 `gui/worker-host.js` 宿主；`gui/main.js` 不再 import handlers，所有命令走 worker，单飞从仅 translate 扩到全部命令，取消经 postMessage 落到 AbortSignal；新增 `test/gui-worker.test.js` 4 条（scan 信封对拍、translate 进度跨线程、E_NOT_PROJECT、未知命令）。
- [x] 测试：`npm test` 856 pass / 0 fail（839 + 13 + 4），60 个测试文件；全部新增 JS 通过 `node --check`。
- [x] 文档：architecture 的 GUI 边界/文件地图/版本表、gui 的状态行与 worker 说明、commands 版本戳、README、CHANGELOG 0.73.0、ENGINE-STRATEGY 版本表、DEVLOG 版本表与本节。
- [x] 教训：①「适配器」若同时携带契约和某个引擎的 detect/extract，第三个引擎加入时就会被迫 import 无关代码——先拆纯契约再谈复用；②`doctor` 的通用检查与引擎诊断要分家，否则 `core` 永远知道 RPG Maker 的备份文件；③profile 的「语法」与「语言对」是两个变化轴，拆开后新增 en→zh 只需加一个语言模块；④GUI 的 worker 必须保留同一个 runner 缝，测试要对拍 worker 与 handler 的信封；⑤打包校验要放在 `prepack` 而不是发布脚本，`npm pack` 本身就会跑。
## 4. 文件地图

```
bin/yakusha.js             CLI 薄壳（解析参数 → runCommand → emit；0.14 起不再实现命令）
src/cli/runner.js          0.14 共享命令缝：14 个命令实现，payload 构建与人类打印分离，
                           sink / onProgress / signal 注入（CLI 与 GUI 的共同调用点）；
                           0.16 起 scan 载荷并入 adapter.capabilities
src/cli/envelope.js        0.10 信封、错误对象、sanitizeMessage、EXIT 码
src/cli/args.js            0.10 严格参数解析（未知选项 / 缺值 / 多余参数即 E_USAGE）
src/cli/config.js          用户级配置读写（provider / model / baseUrl，密钥不落盘）
src/cli/export.js          字典 → JSON 快照（UTF-16 键序、原子写、覆盖保护）
src/cli/table.js           TSV / CSV 表格序列化与解析（RFC4180 quoting、BOM、CRLF）；0.15 起
                           另含 parseJsonl（通用内容导入的 JSONL 读取）；0.34 起含
                           buildJsonlRows / serialiseJsonl（JSONL 导出与 provenance）
src/version.js             版本单一真源（读 package.json）
gui/commands.js            0.73 IPC 命令白名单（14 项，不 import runner）
gui/handlers.js            0.14 命令层：runCommand 包装、CLI 一致信封
gui/worker.js              0.73 worker 线程入口：执行命令并回传 progress/warning/result
gui/worker-host.js         0.73 主进程侧 worker 宿主：单飞、取消、错误信封、消息转发
gui/main.js                0.14 Electron 主进程：窗口、IPC 白名单、单飞与取消转发
gui/preload.js             0.14 contextBridge 白名单（run/cancel/事件/pathForFile）
gui/profile.js             0.67 拿单实例锁前的 profile 目录探测与回退（canWriteDir /
                           resolveProfileDir，不 import electron 以便单测）
gui/renderer/              0.14 渲染层（index.html + style.css + renderer.js，无 Node）；
                           0.20 起 test/gui-renderer.test.js 用 stub DOM 覆盖
src/engines/contract.js    0.73 纯引擎契约：能力位、detect 结果、notImplemented
src/engines/adapter.js     兼容 re-export（contract + rm/base），保留旧深路径
src/engines/rm/base.js     0.73 RPG Maker 共享实现（detect / scan / extract / 安装）
src/engines/rm/diagnostics.js 0.73 RPG Maker 的 doctor 诊断事实（安装/备份/运行时查找）
src/engines/registry.js    MZ→MV→Ren'Py→RGSS→Kirikiri 注册表与 detectProject（判别式，不抛）
src/engines/mz/adapter.js  MZ 能力位与薄包装
src/engines/mv/adapter.js  MV 能力位与薄包装
src/engines/renpy/adapter.js Ren'Py 能力位、scan/install 入口与 diagnostics
src/engines/renpy/pickle.js Python pickle 虚拟机（protocol 0–5，纯 JS 不 eval）
src/engines/renpy/rpyc.js  .rpyc 容器解析与 AST 字符串收集
src/engines/renpy/rpyscript.js .rpy 明文抽取（字面量求值、转义、说话人）
src/engines/renpy/project.js game/ 定位、脚本遍历（跳过 tl/）与身份读取
src/engines/renpy/extract.js 两种源合成单元表，逐条标不可解码
src/engines/renpy/profile.js Ren'Py 的 prompt / grammar / validate / verify
src/engines/renpy/runtime.js translation 档投递（生成 / 删除 yakusha_translation.rpy）
src/engines/rgss/adapter.js RGSS 能力位、scan/detect 入口、diagnostics 与 install/uninstall/launch 的注入器入口
src/engines/rgss/project.js Game.ini 多编码解码、Data/ 与归档定位、XP/VX/VX Ace 版本判定
src/engines/rgss/archive.js .rgssad / .rgss2a / .rgss3a 三种归档的读与写（目录只读头部窗口）
src/engines/rgss/marshal.js Ruby Marshal 4.8 读与写（纯 JS，不 eval，class/module 只记名字）
src/engines/rgss/extract.js 事件指令 + 数据库字段 + System/MapInfos 的文本抽取
src/engines/rgss/profile.js RGSS 的 prompt / grammar / validate / verify（复用 textkey 分词）
src/engines/rgss/native.js 原生交付层：组件 manifest 校验、安装/卸载、dictionary.txt 生成、注入器启动、安装后完整性检查（nativeStatus）
src/engines/krkr/adapter.js Kirikiri 能力位、scan/detect 入口、diagnostics 与两条 pending 入口
src/engines/krkr/xp3.js    XP3 归档只读解析（索引 zlib、info/segm/adlr、手写 adler-32）
src/engines/krkr/ks.js     KAG 脚本解码与字符串收集（UTF-8 strict 先、Shift_JIS 兜底）
src/engines/krkr/project.js 根或 data/ 有 .xp3 即项目（向下 3 层）、归档列表
src/engines/krkr/extract.js 逐归档收 KS 字符串（.tjs 只计数），标不可解码
src/engines/krkr/profile.js Kirikiri 的 prompt / grammar / validate / verify
src/engines/launch.js      Windows exe 发现、子进程环境清理与 spawn
src/index.js               库门面（openProject / detectProject / … / VERSION）
src/core/fields.js        字段表与指令表（纯数据，会嵌进插件）
src/core/mzproject.js     项目发现（向下 3 层）、System.json 读取
src/core/datafile.js      数据文件解码（明文 / 单字节 XOR / 空白占位）
src/core/atomic.js        原子写盘（writeFileAtomic / writeBytesAtomic / copyFileAtomic；字典、GUI 凭据、原生组件、安装状态与报告输出）
src/core/paths.js         项目根包含检查（assertInsideRoot；插件安装、Ren'Py 译文与原生层共用）
src/core/extract.js       遍历 data/ 抽出所有可译文本
src/core/textkey.js       转义码分词 / 归一化 / 校验
src/core/dict.js          字典读写（0.30 起走 atomic.js 原子写盘）
src/core/pluginsfile.js   js/plugins.js 解析与重写（保留尾逗号与换行风格）
src/core/install.js       安装 / 卸载（含 installedEntry / backupStatus 两个只读探针）
src/core/doctor.js        兼容 facade：旧路径 re-export，直接调用时注入 RM diagnostics
src/services/doctor.js    0.73 engine-neutral 体检（安装 / 备份 / 字典同步 / 运行时）
src/core/versions.js      引擎版本矩阵（parseVersion / compareVersions / checkVersion）
src/languages/ja.js       0.73 日语源判定、繁简审计表、日→中 validate/verify 组合
src/languages/en.js       0.73 英语源判定（en→zh 预留）
src/pipeline/provider.js  OpenAI 兼容 + mock provider
src/pipeline/translate.js 批处理、校验、重试、术语表
src/pipeline/glossary.js 术语表 Aho-Corasick 索引（每次运行建一次、每批复用）
src/pipeline/wrap.js      按显示宽度折行（MZ/MV 不会横向自动换行）
src/pipeline/verify.js    译文体检（残留假名 / 原样回显 / 转义码 / 占位符 / 超宽行 / 繁体 / 说话人）
src/data/traditional.js   繁体专用字表（OpenCC TSCharacters，只留一繁对一简）
src/pipeline/terms.js     名字/术语的主流译法挖掘与漂移检测
src/pipeline/speaker.js   说话人标记的识别、房规统计与按房规修复
src/pipeline/report.js    verify 结果的 markdown 报告（只格式化，不重算）
src/plugin/YAKUSHA_Translator.js  运行时插件模板（install 时注入规则表）
native/build.mjs          原生组件构建（i686-pc-windows-gnullvm → native/prebuilt/manifest.json）
native/rgss-hook/         Rust cdylib：IAT 补 GetProcAddress、包装 RGSSGameMain、执行 bootstrap.rb
native/injector/          Rust bin：CreateProcessW(CREATE_SUSPENDED) → SetDllDirectoryW(hook 目录)
                          → CreateRemoteThread(LoadLibraryW)；0.68 起失败必 TerminateProcess
native/prebuilt/          预编译四件套（gitignore，CI/本地构建；随 npm 包发布）
test/                     724 个测试（含 CLI 端到端、0.10 信封契约、配置/前置、引擎/启动契约、
                          五个引擎的适配器契约、Ren'Py 的 .rpy/.rpyc 抽取、RGSS 的
                          Marshal / 归档 / 数据文档抽取与 native 交付层、Kirikiri 的 XP3 / KS 抽取）
docs/design.md            为什么走运行时钩子、文本面覆盖、转义码、设计约束、作为库用
docs/commands.md          所有命令的完整选项与 verify / terms / speaker 判据
docs/games.md             15 款实测游戏、全量翻译记录、官中游戏的处理
docs/limitations.md       已知限制全表
docs/architecture.md      分层、引擎适配器契约、plugin/translation/debug/inject 四种运行时模式、
                          GUI 与 core 边界
docs/json-contract.md     0.10 契约（已实现）：--json 信封、错误码、退出码、严格参数解析
docs/engines.md           引擎契约（0.12，0.13 扩五个引擎 + §13.4 Kirikiri）：adapter、能力矩阵、
                          安装/卸载、launch、attach 桩，§13.2 是 Ren'Py、§13.3 是 RGSS、
                          §13.4 是 Kirikiri 的抽取契约，§7.7 记 pending 交付
docs/config.md            0.10 实现：用户级配置、密钥优先级、威胁模型（密钥不落盘）
docs/export-format.md     0.10 实现：JSON 导出格式、排序、原子写与覆盖规则；0.13 扩 §8 TSV/CSV 表格与 import
docs/platforms.md         平台支持矩阵与决策记录（Windows-only 的原因与重评条件）
```

## 5. 关键决策与理由（改代码前请先读这一节）

| 决策 | 理由 |
| --- | --- |
| **运行时钩子，不改 `data/*.json`** | 改磁盘会破坏原游戏、更新即失效、无法回退；钩子只在内存里替换。 |
| **GUI 是 Electron 薄壳，core 保持零依赖** | 玩家要拖拽启动，浏览器拿不到被拖入文件夹的绝对路径，所以选 Electron；但汉化者仍需要 CLI 与脚本。两者都只是 core 的调用方，逻辑不复制。 |
| **改名为 Yakusha（訳者），字典目录与产品同名** | 旧缩写既像「机器翻译」，又和那个多引擎汉化工具撞脸，当窗口标题、exe 名、CLI 命令都不合适。`yakusha` 是「译者」，与游戏文化同源，短、好念、好打；目录跟着产品走，`<游戏>/yakusha/` 一眼知道是谁放的。 |
| **改名不保留旧路径兼容分支** | 兼容别名会把旧名写回代码与文档，等于规则白立；旧目录只用一次性迁移脚本处理（脚本在仓库外），代码里只有 `yakusha` 一个名字。 |
| **`--json` 用固定信封，三件事分开** | `schema` / `command` / `ok` / `outcome` / `error` 是保留键，其余载荷平铺；`ok` 只表示“命令成功”，`outcome` 才区分 ok / findings / error；退出码 0 / 1 / 2。修复类命令（translate/speaker/status）有问题仍是 ok，发布闸门交给 `verify`。理由：机器消费者要能区分“发现缺陷”和“命令失败”，而现有 `ok` 一字段两义（[json-contract.md](../json-contract.md)）。 |
| **0.10 不做项目级配置，密钥不落盘** | 项目里的一份 `config.json` 能把用户环境变量里的 key 重定向到任意 `baseUrl`；Windows 上 `chmod 0600` 实测仍是 0666（`mode & 0o777 === 0o666`）。所以 0.10 只做用户级非敏感配置，key 只走 `--api-key` / 环境变量；持久化留到 GUI 版本的 `safeStorage`（现排期 0.14，[config.md](../config.md)）。 |
| **没有默认 provider / model / 密钥，真实调用前必须配置** | 内置 `gpt-4o-mini` 会让一次没配置好的运行看起来是“能跑”，实际只会在端点上报错；如果同时换了 `baseUrl` 却没配 key，还可能把请求发到错误的地址。缺 provider / model / key，或 `compatible` 缺 `baseUrl`，一律在任何请求前 `E_CONFIG`（退出码 2）；`mock` / `--dry-run` / `--glossary-only` 不读这些配置。理由：错误应在本地、在花钱之前暴露，而不是让用户猜为什么 401。 |
| **launch 只认项目根的直接子 `.exe`** | exe 不得来自配置、字典或游戏内任意路径；`--exe` 只接受裸文件名；spawn 用 `shell:false` + `detached` + `stdio:ignore`，并从子进程 env 删除 `YAKUSHA_API_KEY` / `OPENAI_API_KEY`。理由：分享的游戏目录本身就是不可信输入（[engines.md](../engines.md) §8）。 |
| **trunk-based：一条 `main` + 短分支 + self-PR squash** | 单人开发没有并行评审需求，`develop`/`release` 这类长期分支只会制造同步债；短分支让 CI 在合并前跑一遍，squash 保持 `main` 线性、可读、可回滚。发布用 `vX.Y.Z` tag；只有旧版本确实有人在用时，才从 tag 切维护分支（规则见 §9）。 |
| **Windows-only，Linux/macOS 不做也不测** | 单人开发，需求证据与验收机器都没有；macOS 还要签名/公证，且在 macOS 上注入类引擎一个都跑不了。写成决策记录，避免以后“顺手加一个平台”把测试面乘二（[platforms.md](../platforms.md)）。 |
| **detect 返回判别式，openProject 继续抛** | 库调用方已经依赖 `openProject` 抛错；CLI 不应靠解析异常文本决定错误码。`adapter.detect` 把预期失败变成 `{ok:false,code,message,candidates?}`；registry 按 MZ→MV 顺序（0.11 起加上 Ren'Py 排第三），`E_MULTI_ROOT` 立即返回，缺 `data/`、缺 `plugins.js` 的具体文案优先于另一个引擎的通用失败。适配器只薄包装 core，不搬文件。 |
| **引擎适配器 + 四种运行时模式，注入不是前提** | 长期要像成熟的多引擎汉化工具一样支持多引擎，但 MZ/MV 用插件就够；CDP（`--remote-debugging-port`）还能覆盖一整类 Chromium 壳。把 `inject` 留在契约里，pipeline 与 GUI 不因新引擎返工。0.11 加进第四种 `translation`（Ren'Py，见 §6）：它证明不写原生代码也不改游戏脚本就能覆盖一整个家族；`debug` / `inject` 长期只有契约位，`debug` 的机制已在 MZ 上实机验证、`attach` 命令未实现，`inject` 到 0.18 才在 RGSS 上落地（`install --native`，见 §6 的 0.18 段）。 |
| **运行时载荷形状先定死（`format` + `rules` + `entries`）** | 插件、调试注入、原生 hook 吃同一份数据；以后加投递通道不用改游戏侧钩子。 |
| **字典 key = 原文** | 不用 hash/自增 id：译文要能人工校对，key 必须是玩家能看懂的原文。 |
| **校验在写之前** | 宁可留日文，也不留一条会显示成乱码或吞掉转义码的译文。 |
| **`fields.js` 单一真源** | 插件的 `RULES` 由 `install` 生成，`test/rules-sync.test.js` 守着漂移。 |
| **不做自动语言检测（不做 `--skip-lang`）** | 实测判不出来：日文原版那款有 437 条"无假名"条目，多数是纯汉字日文（武闘家/騎士/鎧系）；用日文特有汉字集合加严后仍会**误跳过 64%** 的日文条目。误跳过 = 玩家直接看到日文（不可接受），误翻译 = 多花 token（可接受）。正确做法是全量跑，模型对已是中文的句子原样回显，被"原样回显"闸门拒收。 |
| **折行放在校验之后** | 模型输出仍逐字比对；折行是本地排版，不该被拉进校验闸门。 |
| **`--max-length` 默认 0，不按窗口自动推断** | 先量后定：真机测得全角字宽 = `fontSize`、半角 = 其一半，四款跑完全量翻译的游戏**最长行都没超预算**（MZ-C 84 < 104、MZ-A 54 < 82、两款 MV 52 < 82）。自动推断只会在 MZ 上把本来放得下的行折掉（MZ-C会折 1,700 行），在 MV 上因 `System.json` 没有 `advanced` 字段直接算出 `NaN`。折行是排版动作，该由人决定要不要。 |
| **换行数闸门不放宽** | 曾为兼容折行试过 `b < a`，最后回退成严格相等——闸门一旦被扭曲，后面所有校验都不可信。 |
| **重写 `plugins.js` 保留原形状** | 有的游戏带尾逗号、有的不带，有的 CRLF。整文件重排会让一次安装变成全文件 diff。 |
| **`verify` 区分 error / warn，只有 error 让命令失败** | 发布前需要一条能过的判定线。原样回显、转义码损坏、占位符丢失会让玩家看到错内容，必须拦；残留 `ッ`、多一个换行、超宽行是风格问题，拦下来只会让人关掉检查。 |
| **`terms` 从正文反推名字表，而不是拿名字表去校验正文** | 实测反向走不通：名字表里 `アリア→艾莉亚` 与另一个名字的条目本身就是错的（后者正文 0% 支撑），拿它去校验正文等于用错的标准判对的文章。反过来从 3,653 行正文里统计，`阿莉亚` 占 96%；另一个名字的主流写法占 76%，这才是玩家实际读到的名字。 |
| **`terms` 在 90% 内取最长，而不是取最高频** | 纯频次会切碎片：`哥布林` 的每个子串出现次数都一样多，最高频会选中 `哥布`；实测 `ゴブリン` 因此变成「哥布」、`ベヒモス` 变成「希摩」。加「取最长」后一起变对。 |
| **`terms` 的候选首字排除虚词，但保留 `向`** | `丰满的胸部` 会切出 `的胸部` 这种假漂移，所以首字是「的/了/在/把」的候选直接丢。`向` 虽是助词，但也是真名字首字（向阳处），漏掉真名字比留下一个切口更糟——实测把它加进黑名单后，`向阳处` 被切成 `阳处`。 |
| **`--glossary-only` 默认只补空缺，覆盖要显式 `--overwrite`** | `terms` 报的漂移恰恰在「已翻译」的条目上，而词表应用原本跳过已翻译条目 → 挖出来的修复永远应用不上（第一版 CLI 测试就是这么挂的：`艾莉亚` 没被改成 `阿莉亚`）。但覆盖是危险动作，所以做成 opt-in：普通词表仍是「补空缺」，不静默重写别人的译文。 |
| **术语表按请求过滤，不整张塞进 system prompt** | 实测 MZ-A 952 个请求，每个请求的 40 行平均只提到 **3.3** 个术语（最多 14 个），却要为整张表的 693 字付费；过滤后每请求 47 字，省 93%。过滤是纯字面包含（跨条目用 `\u0000` 拼接，避免把上一行的结尾和下一行的开头拼出一个不存在的词）。代价是`名称一致`只对本次请求里真的出现的名字起作用，这是可接受的：词表本来就是「这个词固定这么翻」，不是「这一段要用这些词」。 |
| **不做跨游戏翻译记忆库（TM）** | 量过：15 款游戏并集 256,272 条、各游戏之和 259,165 → 跨游戏共享仅 **1.1%**；用其余 14 款已翻游戏去覆盖最大的那款（58,256 条）只命中 **0.87%**。省不到 1% 的 token，不值得引入一套 TM 存储与匹配。同游戏内的重复（名字一致性）才是真问题面，占 4%–39%。 |
| **`--context` 可重复，语义是「任一命中」（OR）而非「全部命中」（AND）** | 用这个过滤的真实目的几乎总是「只翻对话和道具说明，别碰系统术语」，那是并集。AND 在这类语料上恒为空集（一条文本不可能同时出自 `Map001.json` 和 `Items.json`）。实现上 `setFlag` 只给 `REPEATABLE` 里的名字做数组累积，其他开关重复传仍是「后者覆盖」的旧行为。 |
| **`verify` 的假名判据排除 `・` 和 `ー`** | U+30FB / U+30FC 在中译文里是正常标点，早期审计脚本把 `睡眠・沈黙` 判成未翻译，一款误报 22 条、最大的那款误报 135 条（真值 106）。这类阈值一旦定错，整个命令就没人信了。 |
| **`trad` 只报「原文里没有的」繁体字，不报译文里所有繁体字** | 日文原文本来就大量使用繁体形汉字（`愛`、`動`、`書`、`員`、`婦`），naive 判据在四款游戏上分别是 34/67/1/12 行；比对源文本后只剩 30/64/1/**0**，MV-H 那款直接从 12 归零——它的 12 行全是「日文说话人名原样保留」，而名字里的繁体字原文本来就有。曾试过按 CJK 段切、段内有假名就跳过的守卫，但那样会把同一行里别的真泄漏一起放过。 |
| **繁体字表只收「一繁对一简且不同」的行，多目标字必须丢** | OpenCC 的 TSCharacters 里 `乾→干,乾`、`藉→藉,借`、`於→于,於`、`瞭→瞭,了` 在简体里也是合法写法，收进来就是纯假阳性。第一版手写 286 字表因为没排这些，只报了 44 条（漏报）；用 2,898 对正式表 + 源文本守卫后是 118 条。 |
| **`speaker` 的「名字留日文」是 error，不是 warn** | 标记内容会被插件原样渲染进姓名窗，玩家看到的是同一个角色身上混着中文名和日文名。这和残留 `ッ` 那种风格问题不是一个性质。但只报「本游戏别处翻过这个名字」的（实测 411 条），全程刻意保留日文名的作品不报——否则会给每个日式名字刷警告。 |
| **房规（house rendering）优先「真正的译文」而非「原样照抄的源名」** | 初版纯按票数取房规，结果 `先生→老师 x1 / 先生 x2`、`主婦→主妇 x1 / 主婦 x3`、`鉄棒少女→单杠少女 x1 / 鉄棒少女 x1` 这类「既是日语称谓、又是真名字」的词会让「留日文」以票数取胜，然后反过来把**正确的中文译文**报成漂移、并建议改回日文。规则改成：非假名且与源名不同的写法优先，同层再比次数，平票取非假名。 |
| **`speaker` 默认只修「没翻的」，两种中文写法要显式 `--include-drift`** | 「这一行还是日文、别处翻过」有唯一正确答案（抄别处那个），可以机械执行；「沙耶香 vs 沙耶加」「疲惫的女性 vs 看起来疲惫的女性」是风格取舍，两个都是合理中文，自动统一等于替人做美学决定。所以后者做成 opt-in，跑之前先看 `--dry-run`。 |
| **`speaker` 是纯本地改写，不调模型** | 正确的译法就在同一个字典里（用了 490 次的某个写法），再问模型一次既贵又可能发明第三种写法。`repairSpeakerNames` 只做「按位置换掉标记内容」，转义码与正文一个字节都不动，跑两次幂等。 |
| **`speaker` 的标记识别用白名单正则，不用 `<[^>]*>`** | MZ-C 的 84 行 `<...>` 全是代码表达式（`<50*\v[65]>`、`<\s[25] ? " OFF ":" ON " >`），天真匹配会把它们当人名。只接受「纯中文/假名/空白、长度 ≤ 40」的内容后，那款游戏 0 命中，真正有 `\N<名字>` 插件的那款 1,151 行正常命中。 |
| **`verify` 有 error 时用 `process.exitCode = 1` 失败，不用 `process.exit(1)`** | 契约上要让 `verify && install` 能拦住有问题的字典；实现上必须让 `--json` 的 stdout 冲刷完再退。`process.exit` 会截断管道里的 JSON，脚本解析直接炸。这个 bug 实测存在过（打印 FAILED 但退出码 0），修复时把退出码本身写进了测试。 |
| **报告只格式化，不重算** | `buildReport` 吃的是 `verifyDictionary` 已经算好的 `result`，不重新跑一遍检查。重算会让报告和终端输出的数字有机会不一致（比如中途有人改了字典），而报告的价值就在「它和刚才那次运行是同一份事实」。失败时也照写——最需要贴出去的正是失败的那次。 |
| **`uninstall` 只在「除自己那条以外没变」时用备份整体还原** | 备份只是文件在某个时刻的一张照片，不是「撤销」的凭据。装好之后游戏更新、你另装了一个插件、或者在 RPG Maker 编辑器里存过档，`plugins.js` 就已经不是那张照片了；无条件还原会把别人的改动一起删掉，而且是静默的。所以先比 `$plugins`（name/status/description/parameters，键序与排版不算改动）：一致才逐字节还原，不一致就只摘掉自己那一条、备份留原地并明确打印出来。`install` 也会在发现备份对不上时先说明，避免用户以为「反正能一键还原」。 |
| **`doctor` 只在 `broken` 时退出 1，`warn` 不算失败** | 诊断命令的职责是报告，不是闸门：还有 2 条没翻、192 条风格警告都是正常状态，让它们退出 1 只会让脚本里到处加 `|| true`，闸门形同虚设。真正的发布闸门是 `verify`（error 才失败），`doctor` 回答的是「这台机器上现在是什么形状」。 |
| **README 只留能照着做的步骤，判据与实测拆到 `docs/`** | README 一度 650 行，安装步骤、十类判据、15 款游戏普查、19 条限制全堆在一起，想照着做的人要翻过一半文档才找得到命令。现在 README 只回答「怎么装、怎么跑、出问题看哪」；为什么这样实现（design）、完整选项与判据（commands）、跑过哪些游戏（games）、边界（limitations）各归一处。`docs/dev/DEVLOG.md` 仍是内部开发日志，不面向使用者。 |
| **损坏的 `plugins.js` 要报出来，不能让 doctor 崩栈** | 手改坏或写了一半的文件，正是最需要诊断的时候。初版 `backupStatus` 直接 `parsePluginsJs` 抛异常，doctor 打出一段 stack trace 而不是「哪里坏了」；现在解析失败记成 `plugins.js fail`，并跳过依赖它的 `install` / `backup` 两项检查，其余照常输出。 |
| **pickle 只解码数据，不执行** | `.rpyc` 是游戏分发的字节，里面的 `GLOBAL` / `STACK_GLOBAL` / `REDUCE` 本来就够拼出任意调用。实现成「记录点分类名 + 合并参数」的纯数据栈机，不 import、不 eval、不构造真对象：读者拿得到需要的 AST 字段，而恶意构造的 `.rpyc` 最坏只是解出一个形状古怪的对象。 |
| **`.rpyc` 尾部的 MD5 不校验** | 那 16 字节是编译期一致性戳，只有 Ren'Py 自己读它。校验它不会让任何一句译文变好，却会让「玩家本来能跑、只是 md5 对不上」的游戏被工具拒收——工具的价值在游戏能跑时的文本，不在替引擎做完整性检查。 |
| **Ren'Py 走 translation 档，只新增一个文件** | 有 `translate <lang> strings:` 这条官方扩展点，就没有理由去改别人的 `.rpy` 或 `options.rpy`：多改一个文件就多一份「游戏更新后对不上」的风险，卸载也不再是一句话（删一个文件即可）。代价是只能投 `schinese` 一种语言，且依赖游戏自身的翻译机制（§7）。 |
| **py2 的 `.rpyc` 明确报 undecodable，不做兼容猜测** | Ren'Py 7.x 的游戏用 Python 2.7 编译，pickle 里的构造与 8.x 不同。猜着解会得到「看起来成功、字段却是错的」的树，而这种错会一路静默流进译文；宁可让这个文件计进 `undecodable` 并在 `scan` 里显示出来，也不要给出一个不可信的文本表。 |
| **Ruby Marshal 只解码，不执行，也不构造真对象** | `.rvdata2` / `.rxdata` 是游戏分发的二进制，Marshal 流里能出现任意类名。实现成「类名 + 实例变量」的纯数据记录（`{ __type: "object", className, ivars }`），`T_DATA` 只留原始字节，字符串留字节不解码，整数超 `Number.MAX_SAFE_INTEGER` 转 `BigInt`——`marshal.js` 里没有 `eval`，也没有 Ruby 解释器。读得回来、写得回去，就够了。 |
| **归档目录只读头部窗口，上限 64 MiB，不把整包读进内存** | 实测那份 `.rgss3a` 是 644,284,359 字节，而目录（全部条目名 + 偏移 + 长度）在文件最前面，几 KB 就够。`archive.js` 用一个可增长的头部窗口按需重读（`MAX_DIRECTORY = 64 << 20`，超了明确报错），单个文件的数据按需读、不缓存整包。理由：玩家机器上内存是稀缺资源，而工具只需要目录 + 当前要读的那一个文件。 |
| **抽取只收 101 / 102 / 320 / 401 / 405，402 故意跳过** | 这五个码是玩家真的会读到的文本（说话人名、选项、改角色名、台词、滚动续行）。`402`（每个选项分支的标记）里的文本与配对的 `102` 是同一串，收它只会多一个 context、不多一条可译文本；`108`/`408` 是注释、`355`/`655` 是 Ruby 脚本行、`231`/`322` 是图片文件名，都不是文本面。判据写在 `src/engines/rgss/extract.js` 文件头。 |
| **`@note` 与所有 `@*_name` 资源名一律不抽** | `@note` 是作者写给脚本的元数据通道（插件配置常塞在里），翻它等于改配置；`@*_name`（`@face_name`、`@battleback_name`、`@tileset_name` 等）是资源文件名，翻了游戏就找不到素材。只收玩家读得到的字段——这条与 Ren'Py 跳过 `tl/` 是同一个原则：**能翻不等于该翻**。 |
| **仓库夹具只用合成 XP3 / KS，不放真实归档** | 真实 `.xp3` 带着游戏版权与玩家数据；合成 writer（`test/krkr-fixture.js`）能构造出与真实格式逐字节同构的索引，足以覆盖全部代码路径，还让测试不依赖任何外部文件。RGSS / Ren'Py 的夹具同此规矩。 |
| **Hxv4 改版索引报 `E_UNSUPPORTED`，绝不猜** | 某些本地化发行版的 XP3 用 `Hxv4` 索引替代标准索引；猜解析等于对未定义格式下赌注，错了会把玩家文件读坏。明确报「只读标准 XP3 索引」让上游工具先转换。 |
| **TSV / CSV 走 RFC4180 风格 quoting** | 分隔符 / 引号 / CR / LF / 首尾空格五类字符一律加引号、引号翻倍，是表格往返（export → import 字节相同）的唯一可靠判据；「看起来不含分隔符就不用引号」会在某一天遇到带制表符的台词时静默坏表。 |
| **import 的 contexts：字典自身优先于行** | 同一 textkey 的行 contexts 只是导出时刻的快照，而字典 contexts 是后续人工维护的最新意图；合并时字典赢、行只补空，避免旧快照覆盖人工修正。 |
| **RGSS 交付只走 `--native`，不给默认档** | RGSS 没有插件目录，「装上了但没生效」是最坏的结果：用户以为翻译已启用，启动后还是日文。做成显式开关，不带就 `E_USAGE` 并给出完整命令，把「要改启动链」这件事摆到台面上；`--dry-run` 再把验证和写入分开一次。 |
| **原生组件用 SHA-256 manifest 校验，先校验后写入** | 「我装的四个文件是不是我构建的那四个」不需要签名也能逐字节回答；签名解决的是分发信誉（§8.1 #1，仍未定）。校验在任何写入之前，缺文件报 `native component is missing`、被改过报 `failed its integrity check`，两条分开说，失败一个字节都不写。 |
| **`dictionary.txt` 用 `base64(source)\tbase64(target)` 纯文本** | bootstrap.rb 跑在游戏进程内的 Ruby VM 里，不能依赖 Node 或 JSON；base64 让任何 Unicode、制表符、换行都能安全过行协议，按 source 排序又保证同一份字典两次安装字节相同（可复现、可 diff）。 |
| **卸载只认自己写的 `manifest.json`** | `<game>/yakusha/native` 可能是用户手建的目录；没有 manifest 就拒绝递归删除（`E_CONFIG`），宁可留下垃圾也不误删别人的文件。「自己的目录」由自己写的凭证证明，不由路径猜测。 |
| **只翻 `load_data` 返回对象可达的字符串 + Vocab 兜底** | 脚本里的字面量在 Ruby 对象树里不可达，注入器无法可靠区分「UI 文案」与「代码」；宁可漏翻也不猜。代价写进 §7：脚本硬编码的字面量不翻。 |

## 6. 实测数据（可复现的基准）

### 15 款游戏普查（本机全量，`undecodable` 全程 0）

| 引擎/版本 | data 文件 | unique | total | 游戏 |
| --- | --- | --- | --- | --- |
| mv 1.6.1 | 119 | 10,356 | 20,771 | MV-A |
| mv 1.6.1 | 64 | 14,945 | 25,605 | MV-B |
| mv 1.6.2 | 31 | 19,890 | 28,400 | MV-D |
| mz 1.7.0 | 51 | 38,044 | 80,502 | MZ-A |
| mz 1.9.0 | 82 | 4,018 | 7,110 | MZ-E |
| mz 1.5.0 | 28 | 2,295 | 4,638 | MZ-F（XOR 混淆） |
| mz 1.8.0 | 27 | 6,797 | 10,366 | MZ-G（改名子目录） |
| mz 1.3.2 | 276 | 58,256 | 113,050 | MZ-B |
| mv 1.6.2 | 268 | 36,203 | 41,136 | MV-E（data/www） |
| mv 1.6.2 | 41 | 4,388 | 7,161 | MV-G |
| mv 1.6.1 | 63 | 159 | 184 | MV-C |
| mz 1.7.0 | 265 | 24,757 | 31,575 | MZ-C |
| mz 1.9.0 | 30 | 8,752 | 14,634 | MZ-D |
| mv 1.6.2 | 46 | 4,065 | 8,852 | MV-H |
| mv 1.6.2 | 453 | 26,240 | 81,017 | MV-F |

合计 **259,165 unique / 475,001 total**。

### 0.29 的 XOR 探测与 5 万条性能基线

- 20 MB 不可解码 `data/*.json`（首字节不是 JSON 开头）：0.29 之前 `scan --json` 要盲试 256 个 XOR key，约 **15.7 s**；按首字节筛选后约 **0.65 s**，`undecodable` 仍是同一个文件名。
- 合成 MZ 项目（100 张地图 × 500 行、106 个 data 文件、50,129 条文本）：`scan --json` 约 **353 ms**、`extract --json` 约 **393 ms**（Node 24.14.0，本机单次实跑；生成脚本只在仓库外临时使用）。
- 结论：质量门禁第 7 条（5 万条文本的 scan/extract 性能预算）在本机通过；这两个数字是单机基线，不是跨机器承诺。

### 全量翻译完成度

| 游戏 | total | translated | pending | 残留原因 |
| --- | --- | --- | --- | --- |
| MZ-A | 38,044 | 38,042 | 2 | 一条是纯全角空格（`empty`）；一条转义码 7 vs 6（`\\.` 序列不可译） |
| MZ-C | 24,757 | 24,735 | 22 | 校验拒收：纯拟声词、专有名词未译 |
| MV-G | 4,388 | 4,387 | 1 | `\N<ひなた>` 标记剥掉后仍有假名 |
| MV-H | 4,065 | 4,064 | 1 | 同上 |

残留全部是**校验闸门正确拒收**，不是 bug。

MZ-C那 22 条只有 0.09%（24,757 条里），且都是"译了反而更容易出错"的短拟声词，
运行时插件回退原文，玩家看到的是日文感叹词而不是错位文本。

### 两款新游戏的验收（0.5.0/0.5.1，都是此前没跑过的游戏）

| 游戏 | 引擎 | 关键事实 |
| --- | --- | --- |
| MZ-C | MZ 1.7.0 | 265 个 data 文件 / 24,757 条；**133 个插件共存无冲突**（含消息、换行、战斗 UI、画廊等类别）；1280×720；`__YAKUSHA.stats()` 实测 `lookups 2,789 / translated 2,020 / rejected 0` |
| MZ-F | MZ 1.5.0 | **28 个 data 文件全部单字节 XOR**，`extract` 解出 2,295 条、`undecodable` 0；装插件后 `__YAKUSHA.stats()` `lookups 3,046 / translated 0`（官方中文，字典为空 → 全部 miss，属预期）；`install`→`uninstall` md5 逐字节还原 |

两款都做过运行时确认（本地临时注入、验完即删，不随仓库分发）；XOR 那款证明
**插件在 XOR 数据上照样能挂上**（钩子在 JSON 解析之后，与数据是否加密无关）。

### 单行宽度实测（决定 `--max-length` 要不要设默认值，结论：不设）

真机测（MZ-C CDP）：`Window_Message.contents.measureTextWidth()`
`あ`=20px、`中文字`=60px、`A`=10px → **全角字宽 = fontSize 实际渲染值，半角 = 其一半**，
与 `displayColumns` 的"全角 2 列 / 半角 1 列"在 10px 一列基准下完全一致。
`contentsWidth()` = 1248 = `boxWidth 1272 - 2×padding 12`。

用 `列预算 = 2 × floor((screenWidth - 32) / fontSize)` 算真实容量：

| 游戏 | screenWidth | fontSize | 列预算 | 实测最长行 | 超限 |
| --- | --- | --- | --- | --- | --- |
| MZ-C (MZ) | 1280 | 24 | 104 | 84 | **0** |
| MZ-A (MZ) | 1110 | 26 | 82 | 54 | **0** |
| MV-G (MV) | — | 28 | — | 52 | **0** |
| MV-H (MV) | — | 28 | — | 52 | **0** |

四款跑完全量翻译的游戏**没有一行超宽**。原因：中文比日文短约 28%（p50 长度比 0.71），
system prompt 里还有"保持紧凑"的约束。所以 `--max-length` 保持默认 0，
只在需要硬保证时手动加。

若将来真要设默认，按行长分布（每行显示列宽）：
MZ-C `over40 2,557 / over44 1,700 / over48 1,076 / over56 364`（maxLine 84）、
MZ-A `over40 3,226 / over44 1,300 / over48 388 / over56 0`（maxLine 54）、
MV-G `over40 79 / over44 19 / over48 3`（maxLine 52）。

**MV 上算不出这个预算**：MV 的 `System.json` 没有 `advanced` 字段（`advanced.screenWidth`
是 MZ 才有的），任何"从 System.json 自动推列宽"的实现在 MV 上会得到 `NaN`，
这也是不做自动推断的理由之一。

### verify 在三款已翻译游戏上的实测（0.4.0）

| 游戏 | translated | error | warn | warn 构成 |
| --- | --- | --- | --- | --- |
| MZ-A (MZ) | 38,042 | **0** | 169 | kana 106（拟声词里的 `ッ`）、lines 61（中文比日文短，模型主动断行）、rejected 2 |
| MV-G (MV) | 4,387 | **0** | 1 | rejected 1 |
| MV-H (MV) | 4,064 | **0** | 1 | rejected 1 |

加 `--max-length 48` 后再跑：MZ-A 多出 width 388（这些条目当初没带 `--max-length` 翻译，
重跑一次 `translate --max-length 48` 就能回填折行），另两款分别只多 3 / 5 条。

MZ-A 那 61 条 lines 全部是 `0 -> 1`（原文一行，模型为了可读性断成两行），不是文字损坏；
`--max-length` 的折行本来就会改写换行，所以这条判定只能是 warn。

### `trad` / `speaker` 在五款已翻译游戏上的实测（0.5.2）

| 游戏 | error | warn | trad | speaker | 说明 |
| --- | --- | --- | --- | --- | --- |
| MZ-A (MZ) | 0 | 192 | 23 | 0 | 没有 `\N<名字>` 插件 |
| MZ-C (MZ) | 0 | 195 | 56 | 0 | 84 行尖括号全是代码表达式，被白名单排除 |
| MV-G (MV) | 0 | 1 | 0 | 0 | 干净 |
| MV-H (MV) | **411** | 59 | 0 | 469 | 某姓名窗插件的名字窗 |
| MZ-G (MZ) | 0 | 1 | 0 | 0 | 官方中文，正文本来就是中文 |

`trad` 的命中最多的两款分别 23 / 56 条（0.06% / 0.23%），全部是模型偶发切到繁体的
长句（多为对话密集的段落）。

MV-H 是 `speaker` 唯一的 error 来源：1,151 行带名字标记，32 个不同名字里
**25 个有多种写法**。最典型的是一个名字：主流写法用了 490 次，另一种写法 38 次，但仍有
**301 行原样留着日文名**；另一个名字主流写法 103 次、留日文 54 次。
这类残留和「拟声词里的 `ッ`」不同——玩家会看到同一个角色的名字两种语言混排，
所以判 error。

另一个真发现：5 个纯汉字的职业/身份名
共 12 行完全没翻。纯汉字所以逃过了假名检测，但它们含繁体专用字（員/婦/員/運/師），
在简体中文里一定写作 员/妇/员/运/师——加这条规则后 error 从 399 升到 411。

### `speaker` 修复在 MV-H 上的实测（0.6.0）

```bash
node bin/yakusha.js speaker "<game>"                      # 第一轮：只修没翻的
node bin/yakusha.js speaker "<game>" --names names.json   # 补本作从没翻过的名字
node bin/yakusha.js speaker "<game>" --include-drift      # 第三轮：统一中文写法
```

| 轮次 | 改动 | error | 说明 |
| --- | --- | --- | --- |
| 修复前 | — | 411 | 一个名字留日文 301、另一个 54、纯汉字名 12 |
| 第一轮 `speaker` | 23 个名字 / 414 条 | 411 → 3 | 只改「这一行还是日文、别处翻过」的两类 |
| `--names` | 1 个名字 / 3 条 | 3 → 0 | 只剩 1 个全作没翻过的名字（没有可抄的写法） |
| `--include-drift` | 8 个名字 / 51 条 | 0 → 0（warn 51 → 0） | 写法 A→B x38、写法 C x4、写法 D→E x3 等 |

三轮结束后 `verify` 只剩 1 条 warn（一行名字标记被「原样回显」闸门正确拒收），
`status` 仍是 4,064/4,065。**全程没有调用模型**，跑两次 `speaker` 幂等（第二次 `entries: 0`）。

### terms 在四款已翻译游戏上的实测（0.5.0）

| 游戏 | 名字条目 | 挖出术语 | drift | missing | 耗时 |
| --- | --- | --- | --- | --- | --- |
| MZ-A (MZ) | 510 / 612 | 52 | **5** | 0 | 714ms |
| MV-G (MV) | 156 / 215 | 20 | **2** | 0 | 39ms |
| MV-H (MV) | 145 / 148 | 6 | 0 | 0 | 29ms |
| MZ-G (MZ) | 45 / 45 | 3 | 0 | **3** | 12ms |

分母是全部命中 `NAME_CONTEXT` 的条目数（含因太短 / 像散文而被跳过的）。
真实挖出的漂移：
`アリア 艾莉亚(4%)→阿莉亚(96%) n=3653`、另一个名字 0%→76%、
以及 5 条语义变化（同一原文在不同上下文被译成两种都讲得通的近义词，主流占比 55%–100%）。

判对没误报的：`リンカ 琳卡`、`ルビー 露比`、`ホーク 霍克(99%)`、`ゾーイ 佐伊(100%)`、
`ゴブリン 哥布林(100%)`、`ベヒモス 贝希摩斯(92%)`、`オーク 兽人(97%)`。

MZ-G 那 3 条 missing（均为角色名）是**真结论**：官方中文游戏，名字字段的
target 是空的，但正文里译名早就统一了 → 正好用 `terms --write` 反过来补名字表。

### 术语表按请求过滤的效果（0.5.0）

| 游戏 | 请求数 | 每请求条目数 | 术语表条数 | 每请求相关术语 | 整表字数 | 过滤后字数 | 省 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| MZ-A | 952 | 40 | 52 | 3.3（最多 14） | 693 | 47 | **93%** |
| MV-G | 110 | 40 | 20 | 3.0（最多 11） | 272 | 46 | **83%** |

把 `minHolders` 从 5 降到 1，术语表从 52 涨到 117 条（1,791 字），
但每请求过滤后仍只有 49 字 —— 词表变大几乎不影响开销，这才是敢把阈值调低的原因。

### 名字在正文里的覆盖比例（决定要不要做一致性检查）

| 游戏 | 名字数 | 含名字的 key | 占比 |
| --- | --- | --- | --- |
| MZ-A | 1,474 | 6,931 | **18.2%** |
| MV-E | 1,022 | 14,216 | **39.3%** |
| MZ-C | 1,473 | 3,465 | 14.0% |
| MV-G | 291 | 767 | 17.5% |
| MZ-B | 1,152 | 3,766 | 6.5% |
| MV-H | 186 | 182 | 4.5% |

### 其它基准

- 术语表 127 条只占唯一数 0.3%，但覆盖 **18.4%** 的出现次数；要覆盖 42% 得进前 5000 条 → 长尾极重，机器翻译必须跑全量。
- 译文长度比：p50 **0.71×**（中文普遍比日文短），只有 0.9% 比原文长；`--max-length 54` 对 3.8 万条只改动 61 条，且**控制码 0 丢失、可见字符 0 丢失**。
- 7 款游戏做过 `install` → `uninstall` 往返，`plugins.js` 全部逐字节还原（md5 一致）；
  XOR 那款是 `7c5df17309bb01551d0ba6de2d79ca31` → 装后 `6b55d468fd539ad7cff2782f9a4712f3` → 卸载后回到原 md5。
- 运行时命中：MZ 那款 `lookups 60,781 / translated 60,779 / misses 2 / rejected 0`。

### 0.7.0 报告与退出码实测

- MZ-A（38,044 条）：0 error / **192 warning**（kana 106、lines 61、trad 23、rejected 2），
  `verify --write-report` 生成 **38,502 B** 报告，耗时 0.34s，退出码 0。
- MZ-C（24,757 条）：0 error / **195 warning**（kana 117、trad 56、rejected 22），
  报告 35,425 B，退出码 0。
- 报告不是一坨文本：按 kind 分节、error 类排在最前、每节带一句「为什么重要/怎么修」，
  单条是「severity: 原文 -> 译文」（原文和译文各自用反引号包住）再加一行缩进 detail；
  多行原文显示成 `⏎`，文本里含反引号时自动换更长的 fence。
  这两份报告就是「终端里看不过来」的实证。
- 退出码契约：构造一条原样回显 → 打印 `result : FAILED, 1 error(s)` 且退出码 **1**；
  只有 warning 时退出码 0。两条都有 CLI 测试守着（0.7.0 之前前者是 0，测试也只断言了 stdout）。

### 0.7.1 卸载漂移实测（MZ-A，plugins.js 6.6 MB / 46 条）

用这款游戏**装之前的那份** `plugins.js` 做基线（6,649,576 B；装完后是 6,649,775 B，多出来的
199 B 就是我们那一条）：

- 干净安装 → 卸载：`createdBackup:true`，卸载 `restored:true / drifted:false`，
  `plugins.js` 的 md5 与装前**逐字节一致**，`.yakusha-backup` 被删除。
- 装后往 `$plugins` 里插一条 `OtherMod` 再卸载：`drifted:true / restored:false`，
  `keptBackup` 指向备份；`OtherMod` 还在、`YAKUSHA_Translator` 已摘掉、插件文件已删、
  备份留原地。人读输出是 `plugins.js changed after install: removed only the yakusha entry` +
  `backup kept : <path>`。
- 被改过之后再 `install`：`staleBackup:true`，打印两行 warning（
  `plugins.js changed after the backup was taken;` / `uninstall will keep those edits and only remove the yakusha entry`）。
- 边界（有测试）：如果备份本身是在「已经装过、但当时没留备份」的状态下拍的，备份里就有自己那条；
  卸载判为 drifted、保留备份、**不还原**——否则刚摘掉的条目会被备份又写回去。

### 0.8.0 `doctor` 实测（MZ-A / MZ-C / 四种故障）

健康状态（MZ-A，已装，字典 38,044 条）10 项检查全 ok，只有 `progress` / `rejected` 两条
warn（还有 2 条没翻、2 条被校验拒收），结尾 `verdict : usable with 2 warning(s)`、EXIT=0，
耗时约 4.0s（大头是 `verify` 遍历 38k 条；MZ-C 24,757 条同样 verdict，约 0.8s）。

故障复现（每条都先用 `install` 造出健康状态，再只破坏一处）：

| 破坏方式 | doctor 的结论 | 退出码 |
| --- | --- | --- |
| 从 `$plugins` 删掉我们那条（模拟游戏更新覆盖） | `install fail the plugin file is there but its $plugins entry is gone (game update?) - run install again`，verdict broken | 1 |
| 把 `plugins.js` 写成半截 `var $plugins = [{"name":` | `plugins.js fail js/plugins.js is not readable (plugins.js: unterminated array literal) - restore it from the backup or reinstall the game`，其余检查照常输出 | 1 |
| `install --embed`（离线分发形态） | `runtime ok translations compiled into the plugin (38042 entries)` | 0 |
| 删掉 `yakusha/dictionary.json` | `dictionary fail` + `runtime fail` | 1 |

「把文件写坏」这一行是实测踩出来的：初版 `backupStatus` 直接 `parsePluginsJs`，doctor 会在
最需要它的场景下打出一段 stack trace，而不是一句「哪里坏了」。

### 0.10.0 WP1 契约与耗时

`npm test`：253 → **283 个**，耗时 5.9s → 约 6–7s（新增 17 条信封契约 + 4 条版本 + 9 条配置前置）。
契约测试直接跑 `bin/yakusha.js`（`spawnSync` + 清空环境变量），逐条验证：每个命令的
stdout 恰好一行、五个保留键在最前、`ok === (outcome === "ok")`、payload 没有 `data` 包装、
`outcome` 与退出码一致；`verify` 有 error / `doctor` broken 为 `findings`/1，
只有警告是 `ok`/0，写报告失败是 `E_IO`/2（error 压过 findings）；未知命令/选项退出 2 且
错误消息不带 usage 全文；`--version` 在 `scan --bogus --version` 下仍只打印版本行。

用户随后要求“没有配置好 API 和 provider 就不许访问 LLM”：`openaiProvider` 不再回退
`gpt-4o-mini`，`translate` 缺少显式 provider / model / key 时在构造 provider 时直接
`E_CONFIG`（还没有发请求）；`--dry-run` 固定 mock（若同时给了别的 `--provider` 打一行
warning），`--provider mock` 与 `--glossary-only` 不读配置。新增 9 条测试覆盖缺 provider /
缺 model / 缺 key / `compatible` 缺 baseUrl / mock 与 dry-run 可跑 / 环境变量不能代替
provider / 未知 provider 仍是 `E_PROVIDER`。

### 0.10.0 WP2 适配器与门面

`npm test`：283 → **302 个**，耗时约 7.5s（新增 18 条引擎契约 + 1 条插件版本渲染）。
契约测试覆盖：registry 的 MZ→MV 顺序与完整能力位（MZ `debuggable:true` / MV `false`）、
空目录 `E_NOT_PROJECT`、两个同层项目 `E_MULTI_ROOT` + candidates、跨引擎拒绝、
detect 幂等且零写入（文件快照）、scan 字段（没有旧 `version` 键）、extract 二次
`added:0`、安装/卸载逐字节还原、CRLF 保持、漂移保留备份、项目外路径 `E_IO`、
attach 桩，以及包自引用 `import("yakusha")` 与深路径导入。

实测踩到：`renderPlugin` 原来用 `versioned === template` 判断模板缺 `VERSION`，
而当前 package version 恰好等于模板占位 0.9.0——替换后字符串不变，被误判成「缺常量」，
所有插件渲染测试一起挂；改成先 `test()` 再 `replace()`。另一处：`assertInsideRoot`
必须同时守住 install 与 uninstall，且要在删除插件文件之前执行，否则越界路径会先删后报。

### 0.10.0 WP3 用户级配置

`npm test`：302 → **317 个**，耗时约 7.9s（新增 15 条配置命令测试）。测试覆盖：空目录
`list` 返回默认值且不创建文件；`set` 后 `schema` 首位、2 空格、LF、末尾换行、磁盘无
`apiKey`；`get` 的 `file` / `env` / `default` / `none` 来源；未知键与敏感键在 `set`/`unset`
后保留；非法 provider / model / baseUrl（相对路径、ftp、query、fragment、userinfo）
`E_USAGE` 且文件不变；损坏 JSON 与 `schema:2` 对 `config` 子命令 `E_CONFIG` 且不覆盖、
对 `translate --provider mock` 只 warn；`--dry-run` 连坏配置都不读；非默认 `baseUrl`
在 JSON 模式只进 stderr；相对 `YAKUSHA_CONFIG_DIR`、缺 `APPDATA` 均 `E_CONFIG`；
`config` 缺子命令 / 未知 action / 多余位置参数 `E_USAGE`。

测试隔离是这一包最容易漏的事：三份既有 CLI 测试清掉 `YAKUSHA_*` 后，`config` 会去读
开发机真实的 `%APPDATA%\yakusha\config.json`，`provider-config` 的「缺 provider」断言
会随本机配置时绿时红。现在每个 spawn 都注入一个 `mkdtemp` 出来的空
`YAKUSHA_CONFIG_DIR`，测试不再依赖开发机状态。

### 0.10.0 WP4 JSON 导出

`npm test`：317 → **331 个**，耗时约 8–9s（新增 14 条导出测试；契约测试的“每个命令
payload 扁平”清单也加入了 `export`）。测试覆盖：rich / flat 两种输出可解析且字段一致；
contexts 顺序与重复保留、空 `text` 与 `error` 不导出；entries 键按 UTF-16 排序
（含 `"10"` / `"2"` 与代理对 `𠮷`），同一字典重复导出字节一致；空字典 `entries:0`
且为 `{}`；无 `--force` 时 `E_EXISTS` 且目标字节不变，`--force` 可覆盖；目标是字典
本身即使带 `--force` 也 `E_EXISTS`；目录目标 `E_IO`；父目录自动创建；父路径是普通文件
时 `E_IO` 且无半份文件；缺 `--out`、`--out -`、`--format tsv/csv`、多余位置参数、
未知选项、布尔选项带值全部 `E_USAGE`/2；payload 的 `out/format/flat/entries/bytes` 与
文本模式的单复数行；目标在游戏内但不在 `yakusha/` 下时 warning 只进 stderr；无 `game`
的字典导出空字符串。

序列化是手写的，不是 `JSON.stringify(obj, null, 2)`：JavaScript 会把整数样式的键
（`"2"`）排到 `"10"` 前面，即使插入顺序相反；契约要求所有键按 UTF-16 码元排序，
先排序普通对象再交给 `JSON.stringify` 会在数字键上静默违规。手写只负责顶层与 entries
的键序和缩进，值仍走 `JSON.stringify(value, null, 2)`，转义与缩进保持一致。

### 0.10.0 WP5 启动与 attach 桩

`npm test`：331 → **346 个**，耗时约 7.4s（新增 15 条启动测试）。测试覆盖：裸 exe
名校验；只收项目根直接子普通 `.exe`（目录叫 `folder.exe`、`nested/Deep.exe` 都不算）；
0 个与多个 `E_EXE`、候选排序且最多 20 个；`--exe` 大小写不敏感并返回磁盘真实名；
同步 throw 与异步 `error` 事件都映射 `E_IO`；假 spawn 断言 args 为空、完整 options
与 env 已删密钥；MZ/MV 适配器在非 Windows 报 `E_UNSUPPORTED_PLATFORM`；CLI 的
`E_EXE` / `E_USAGE` 与 `details.candidates` 信封。

发现与启动是纯函数（`listExecutables` / `selectExecutable` / `childEnvironment` /
`launchProject`），测试注入假 `spawn` 和假 platform，**从不真正启动游戏 exe**。
`launch` 只负责把进程拉起来：不等待、不读输出、不 kill；`pid` 只放进 payload。

### 0.10.0 WP6 文档与版本收尾

`npm test`：**346 个，全绿**，耗时约 7.4–8.3s（本包不动逻辑，只改版本号与文档）。
唯一一处代码改动是 `test/plugin-runtime.test.js` 里硬编码的 `"0.9.0"`：
改成从 `src/version.js` 导入 `VERSION` 后断言，否则升到 0.10.0 当天这条就挂。
插件模板 `src/plugin/YAKUSHA_Translator.js` 的 `const VERSION = "0.9.0"` 是占位符，
由 `renderPlugin()` 的正则替换，**不要手改**（`test/version.test.js` 守着三者一致）。

文档这一包的实际改动量：`docs/commands.md` 整篇重写（按 13 条命令的最终行为，
新增「全局约定」与「config」两节）；`docs/architecture.md` 改 5 处旧措辞
（"默认路线可逆 / uninstall 逐字节还原 / 必须可逆 / 可逆列 / 注入的不可逆风险"）
+ §9 排期表按 [ENGINE-STRATEGY.md](ENGINE-STRATEGY.md) §6.3 重排；
`docs/limitations.md` 补 0.10 口径并把"TSV/CSV 在 0.12 计划里"改成"排在 0.13、不在 0.10"；
`README.md` 去掉全局卖点措辞、新增 `--json` 与退出码一节、环境变量补
`YAKUSHA_CONFIG_DIR` / `YAKUSHA_DEBUG`；`docs/config.md` / `docs/export-format.md` /
`docs/design.md` / `docs/platforms.md` 里的旧排期版本号（GUI=0.11、TSV/CSV=0.12）
统一改成"以战略稿 §6.3 为准"的写法，避免同一件事在三篇文档里挂三个版本号。
本包还把 `docs/engine-strategy` 分支合了进来（`docs/dev/ENGINE-STRATEGY.md` 711 行），
否则上面这些 `§5.5` / `§6.3` / `§9.4` 引用在 `main` 上全是死链。

重写完做了一轮**只读对照审计**：拿三份主文档逐条重放命令、比对源码，找出 10 处「文档说的」与「代码做的」不一致，全部按代码改文档（不改行为）。最值得记的一条是
**provider 响应体从来不打印**：`docs/commands.md`、`README.md`、`docs/json-contract.md` 三处都写着
「`YAKUSHA_DEBUG=1` 时把响应体前 300 字符打到 stderr」，而 `grep` 证明 `YAKUSHA_DEBUG` 全仓库只有
`bin/yakusha.js` 的 `reportFailure` 一个使用点（只打 stack），`src/pipeline/provider.js` 连一句
`process.stderr.write` 都没有。处理方式是**删掉承诺而不是补实现**：响应体可能回显
`Authorization`（`provider.js:121-123` 的注释就写着这点），把它打到 stderr 是凭空开一个泄密面；
而且补实现要让 pipeline 反向 import `src/cli/envelope.js` 的 `sanitizeMessage()`，破坏目前
`src/pipeline/` 与 `src/engines/` 对 `src/cli/` 零依赖的方向。顺手把 `provider.js:123` 那句
"shows the body on stderr elsewhere" 的假注释改成如实描述。

其余 9 处都是小口径：`doctor` 其实有 `--max-length`、`verify` 的列表是**按字典键顺序**而非按 kind 分组、
`launch` 的 `details.candidates` 封顶 20、`terms` 也要字典、配置文件顶层 `schema` 认 1 不认其它、
`trad` 命中率是 0.06%–0.23% 而不是 0.02%–0.28%、README 的「400 条 / 19 秒」在仓库里找不到出处
（改成不承诺吞吐，指向本节实测）、禁则处理「上一行排满时提不动」、`contexts` 的数组字段带 `[]`。
两份验收清单（`json-contract.md` §10 七条、`config.md` §9 九条）从 `[ ]` 改 `[x]`，每条都注明
守它的测试文件——清单存在的意义是能被重放，不是走个仪式。

写这一包时确认的两条判断：一是**文档里不要写"整个产品可逆"**——四档交付里只有
plugin 档是"删文件即还原"，inject 档是"文件不改、退出即恢复"，L3-only 什么也不保证；
把三种说成一句就是在承诺做不到的事。二是**路线排期不该写在冻结的接口文档里**——
`architecture.md` 冻结的是信封、错误码、adapter 形状，排期改到战略稿并留一行指针，
否则每次调整路线都要动"契约文档"
### 0.10.x 引擎拆缝（refactor/engine-seams）

目标来自 §8 backlog 第 5 项：把 MZ 假设从 core/pipeline 挪到 adapter 后面，**行为不变、既有测试不改断言仍绿**。全部改动如下：

- 新增 `src/engines/profile.js`：`rmProfile`（id `rpg-maker`）承载四类引擎事实——`prompt.task(lang)` 与 13 个转义码示例、`grammar`（tokenize/controlCodes/plainText/visibleText，转发 `src/core/textkey.js`）、`validate.isUntranslated` 与 `slots` 正则、`verify.kana/han/traditional/slots`。pipeline 一律从 `options.profile` 读，缺省回退到与原实现逐字节相同的常量。
- `src/core/extract.js`：新增 `rmFilePlan`（`dataDir: "data"` + 4 条规则 + DB_FIELDS 兜底），原五路 if/else 分支逐行搬进 `collect` 闭包；`extractProject(projectRoot, plan?)` 改为规则表分派。单参调用签名不变。
- `src/pipeline/wrap.js`：`displayColumns/atomsOf/wrapLine/kinsoku/rebalance/wrapText` 全链增加 `tokenize` 注入参数，缺省仍是模块导入的 RM 分词器。
- `src/pipeline/translate.js`：`systemPrompt` 的引擎句与转义示例、`validateTranslation` 的回显判据/转义码函数/占位符正则、`runBatch` 的 prompt 构造与 4 处 `wrapText` 调用全部读 `options.profile`。
- `src/pipeline/verify.js`：kana/Han/繁体/占位符判据与 textkey 三函数改为 profile 派生（`options.profile?.verify` / `?.grammar`），`problems` 顺序与 kind 名未动。
- `src/core/doctor.js`：`diagnose` 新增 `engineLabel`（engine 检查行）与 `profile`（透传给 verifyDictionary）。
- `src/engines/adapter.js`：`scanProject/extractIntoDictionary` 显式传 `rmFilePlan`；mz/mv 两个 adapter 增加 `profile: rmProfile` 字段——契约测试锁死的 `rules: {controlCodes, maxColumns}` 三键原样保留。
- `bin/yakusha.js`：`cmdVerify/cmdSpeaker/cmdTranslate/cmdDoctor` 从 `requireProject` 拿 adapter 并传 `profile`；doctor 文本首行改用 `adapter.name`（"RPG Maker MZ/MV" 输出不变）。
- 新增 `test/profile-seams.test.js`（8 条）：双 adapter 的 `profile === rmProfile` 且 rules 三键不变；带/不带 profile 的 systemPrompt 字节相等、validateTranslation/verifyDictionary/wrapText/extractProject 结果相等；自定义 profile 冒烟（改 prompt 措辞、关闭 kana 审计、自定义 extract plan）。

结果：**354 pass / 0 fail**（原 346 + 新 8），`node bin/yakusha.js --version` 仍为 `yakusha 0.10.0`，禁用词 0 命中。判断：拆缝的实质是把「引擎专属」从「写在哪个文件」变成「谁有权改这份数据」——现在 pipeline 只认识 profile 接口，0.11 Ren'Py 只需新增一个 profile + plan，不必再动 verify/translate 的主循环。

### 0.11 Ren'Py（feat/0.11-renpy）

当初的目标写在 [ENGINE-STRATEGY.md](ENGINE-STRATEGY.md) §6.3，口径是「0.11 必须先做 Ren'Py」，否则 0.12 的 RGSS 会变成「在 RM 假设上再焊一层」，第二家族的抽象永远没被验证过（那句现在已改成回顾）。所以这一版的验收不是"多支持一个引擎"，而是**上一版拆出来的缝在非 RPG Maker 的引擎上够不够用**。结论是够用：`src/pipeline/` 与 `src/core/` 的主循环一行未改（`doctor.js` 只是长出了注入口，见下），新增代码全在 `src/engines/renpy/` 里。

- 新增 `src/engines/renpy/pickle.js`（1,077 行）：Python pickle 虚拟机，protocol 0–5，纯 JS、同步、无 `eval`。Python 对象一律降级成**带 `__class` 的纯数据**（点分名来自 `GLOBAL` / `STACK_GLOBAL`，只记录不执行），dict 用 `Object.create(null)` 建（否则 `__proto__` 会撞上 `Object.prototype`），超出 `Number.MAX_SAFE_INTEGER` 的整数保留 `BigInt`。Python 2 专有构造不猜，直接报 undecodable——理由写在文件头：树里一个猜错的字段会静默污染下游每一句台词，不如整条拒收。
- 新增 `src/engines/renpy/rpyc.js`（365 行）：`.rpyc` 容器解析 + AST 字符串收集。容器是 10 字节 `RENPY RPC2` + 每 12 字节一组 `uint32 LE (slot, start, length)` 到 `slot === 0` 为止，数据区是 zlib；无头的 v1 格式（整文件一个 zlib 流）也认。**尾部 16 字节 MD5 不校验**：它只是编译期一致性戳，校验它只会让工具拒收玩家本来能跑的游戏。`walkNode` 只跟随 `block` / `items` / `after` 三个结构字段，并用 `Set` 做环守卫。
- 新增 `src/engines/renpy/rpyscript.js`（667 行）：`.rpy` 明文抽取，重新实现 Ren'Py 对字面量的求值（转义、三重引号 monologue、`{b}` 与 `[name]` 原样保留、`\[` → `[[`）。产出四类 kind：`say` / `menu` / `string` / `screen`。
- 新增 `src/engines/renpy/project.js`（266 行）、`extract.js`（229 行）、`profile.js`（207 行）、`runtime.js`（446 行）、`adapter.js`（320 行）：分别是项目定位（`game/`、向下 3 层、`SKIP_DIRS` 含 `tl`）、两种源合成一份单元表、Ren'Py 的 prompt / grammar / validate / verify、translation 档投递、能力位与 CLI 入口。
- `src/engines/registry.js`：`ADAPTERS` 变三个，并把「不是本项目」的判定抽成 `NOT_PROJECT_PREFIXES`（`"not an RPG Maker project"` / `"not a Ren'Py project"`）。两种前缀都算「继续试下一个引擎」；`E_MULTI_ROOT` 与其它诊断型失败立即返回，不会被后面的引擎吞掉。
- `src/core/doctor.js`：`diagnose(project, options)` 新增四个注入口 `extract` / `dataFiles` / `sourceLabel` / `delivery`，外加从 adapter 取的 `diagnostics()`。MZ/MV 不传时走默认值，行为与 0.10 一致；Ren'Py 传进来的是 `sourceLabel: "game/"` 与一份 `delivery`（单文件投递，只有 1 个文件可查，没有备份可比对）。`pluginsFile` 为 null 的引擎跳过 plugins.js 检查而不是判失败。
- `bin/yakusha.js`：`scan` 与 `doctor` 的表头按 `adapter.dataUnit` 在 `data files` 与 `scripts` 之间选词，`install` / `uninstall` 在 `capabilities.runtime === "translation"` 时多打一行 `translation: …`。
- 新增 5 个测试文件：`test/renpy-adapter.test.js`（14）、`renpy-extract`（14）、`renpy-rpyc`（19）、`renpy-rpyscript`（24）、`renpy-runtime`（33）；`engine-contract` 改成对三个引擎统一断言 + 按引擎分表断言文案，`profile-seams` 加一条「Ren'Py 用自己的 profile」（8 → 9）。

**四项抽取精度修复**：都是拿 SDK 8.5.3 自带的两个示例游戏（`the_question`、`tutorial`，都带完整 `.rpy` 源码）跑真数据时暴露的，改动前每项都先复现出错现象：

1. **同 stem 只读 `.rpy`**：`the_question` 只读 `.rpy` 是 229 条出现 / 202 条唯一，只读 `.rpyc` 是 74 条；两边都读就变成 303 条出现，而唯一串仍是 202——**出现次数虚增 32%，唯一串不变**。更糟的是 kind 分布变了：`.rpy` 侧 `{string:130, screen:24, say:70, menu:5}`，`.rpyc` 侧只剩 `{say:69, menu:5}`，屏幕语言与 `_` 包装的字符串在编译形态的 AST 上取不到。所以规则是「有 `.rpy` 就跳过同名 `.rpyc`」，编译文件只当开发版缺失时的退路。
2. **跳过 `game/tl/`**：那是游戏**已有的**译文目录（`the_question` 47 个 `.rpy` 脚本，分在 12 个语言目录；`tutorial` 212 个，分在 10 个——两边另有一个非语言的 `tl/None/`，只放 `common.rpym`）。不跳过的后果不是计数错，而是**把别人翻好的中文当源文本再翻一遍**——语义错误，比数字错更难发现。实测这些脚本经 `collectScriptStrings` 取到 **0 条**字符串（47 + 212 个文件全为 0）——它们整个文件都在 `translate <lang> strings:` / `translate <lang> <label>:` 块里，抽取器在 `translate` 栈内不收集任何文本，所以跳过它们也不损失任何源文本。
3. **跳过自己写的 `game/yakusha_translation.rpy`**：`walkScripts` 会列出它（装完后 11 个条目里就有它）。去掉这条跳过规则，`scripts` 会从 `{rpy:5, rpyc:0}` 变成 `{rpy:6, rpyc:0}`——**install 前后计数漂移**，同一个游戏装一次就"多一个脚本"。文本数不受影响（生成的文件是 `translate … strings:` 形态，抽到 0 条），但计数漂移会让 `scan` / `doctor` 的输出失去可比性。往返实测：install → `{path, language:"schinese", entries:3}`、uninstall → `{removed:true}`，前后 `totalStrings` 229 → 229 → 229、`scripts` 不变。
4. **字面量说话人只取台词**：Ren'Py 允许把角色名写成字符串字面量放在台词前面（一个语句里两个串，第一个是说话人、第二个才是玩家读到的台词）。按字符串字面量顺序收会把角色名也收成一条可译文本，译出来角色名就跟着变了。规则改成只取第二个串，与编译形态（`Say.who` 是 `PyExpr`、`Say.what` 是台词的字符串常量）保持一致。

**.rpyc 覆盖率实测**（一套 Ren'Py 8.5.3 SDK 里的全部 585 个 `.rpyc`）：585 个全部解码成功、**0 失败**，共 **81,041 条字符串**（`string` 71,407 / `say` 9,588 / `menu` 46）、**70,728 个 AST 节点**；读出的脚本格式版本**一律 5003000**（585/585）。对照 `.rpy` 源码：SDK 里 `.rpy` 587 个、`.rpyc` 585 个，**581 个 stem 两种形态并存**（4 个 `.rpyc` 没有同名 `.rpy`），其中 **517 个**的 `.rpyc` 覆盖该 `.rpy` 的全部字符串，**64 个有缺失共 1,562 条**（按出现次数；去重后是 1,387 条唯一串）。缺失不是解码失败——原句在 slot 1 的 zlib 解压结果里明确存在——而是**走不到**：一类是屏幕语言（`screen` 语句编译成 `renpy.sl2.slast` 树 + `renpy.astsupport.PyExpr`，解码后只剩 `{__class, value, args}`，表达式文本 `_("History")` 作为字节留着但没有 AST 路径能取），另一类是 `example:` 演示块里的台词，挂在 `renpy.ast.UserStatement.code_block` 下，而 `walkNode` 只跟 `block` / `items` / `after`。这两类都记在 [limitations.md](../limitations.md) 里；它们不影响"有 `.rpy` 源码时以源码为准"的路径，只影响**只有编译文件**的游戏。

结果：**459 pass / 0 fail**（原 354 + 新 105：五个 renpy 测试文件 14+14+19+24+33 = 104，`profile-seams` 8 → 9 一条；`engine-contract` 是原地改写、条数不变），`node bin/yakusha.js --version` 为 `yakusha 0.11.0`，`npm test` 约 9–10s，禁用词 0 命中。判断：拆缝这一版押的注押对了——`profile` 接口原样能吃下第二家族，唯一需要新长出来的东西是 `doctor` 的注入口与 `bin` 的两处措辞分支；真正花时间的是引擎侧的**数据格式**（pickle 栈机 + 容器格式），不是架构。

**0.11 明确没做的事**（都是有意的取舍）：

- **语言只能投 `schinese`**：Ren'Py 的语言名必须是 Python 标识符，CLI 没有 `--language`，`installRuntime` 不传就恒取 `DEFAULT_LANGUAGE`。库调用方可以传别的（要过 `/^[A-Za-z_][A-Za-z0-9_]*$/` 且不是 `None` / `True` / `False`），CLI 不给这个口子。
- **不改原脚本，也不改 `options.rpy`**：投递只有一个新文件 `game/yakusha_translation.rpy`，里面是 `init python:`（仅在 `config.default_language is None` 时设语言，玩家在设置里选的必须赢）+ 一个 `translate <lang> strings:` 块。卸载只删这一个文件。同一个语言里出现重复的 `old` 是引擎启动期的硬报错（不是警告），所以写文件前按源文本去重并稳定排序——这条是踩出来的，不是预防性设计。
- **通用内容导入 v1 顺延**：战略稿 §6.3 把它排在 0.11 的"附带"列，这一版没有交付——源码里没有导入入口，命令表也没变。0.11 只做了 Ren'Py 本身。
- **`attach` 仍是桩**，而且 `notImplemented()` 里那句 `"is not implemented in 0.10"` **故意没改**：字符串写在 `src/engines/contract.js:67-69`，被 `test/engine-contract.test.js:409` 与 `test/renpy-adapter.test.js:326` 各断言一次，`docs/engines.md` §9 还专门写了一段"这是历史措辞，不要改"。三个引擎共用同一个桩，所以要改就三处一起改，留到真正实现 attach 的那次，不单独为改一句文案开一次 PR。

### 0.12 RGSS（feat/0.12-rgss）

0.11 验证了「非 RPG Maker 的第二家族」能不能塞进同一套 seam，0.12 换了个更难的问题：**非 JSON、二进制、还带归档的第三家族**。RGSS（XP / VX / VX Ace）的文本不在任何 JSON 里，而在 Ruby Marshal 流中；正式发行的游戏还把这些流打进一个 `.rgss3a` 归档。所以这一版要证明的是：adapter / profile 这两个缝在「数据格式完全陌生 + 数据源有两种形态」时依然够用，而不是要看它能不能再包一个引擎。

- 新增 `src/engines/rgss/marshal.js`（709 行）：Ruby Marshal 4.8 的**读写器**，纯 JS、同步、无 `eval`。值模型是一套平铺的纯数据记录（见文件头注释），类只记名字、`T_DATA` 只留字节、字符串留原始字节不解码（`Scripts.rvdata2` 里的脚本正文是 deflate 流，必须逐字节回写）、超大整数用 `BigInt`。写回能力是**为了将来的交付层准备**，本版没有用它投递任何译文（§6 末尾）。
- 新增 `src/engines/rgss/archive.js`（565 行）：`.rgssad` / `.rgss2a` / `.rgss3a` 三种格式共用一个 `openArchive()`。v1/v2 用固定种子 `0xDEADCAFE`、每读一个字段前 `key = key * 7 + 3`；v3 的种子在文件头第 8 字节，目录键只算一次、每个文件有独立 `fileKey`、每 4 字节滚动。名字里的 `\\` 统一成 `/`。目录只读头部窗口（上限 64 MiB，见 §5），单个文件按需解，不整包读入。
- 新增 `src/engines/rgss/project.js`（429 行）：项目判定看三件事——根有 `Game.ini`（大小写不敏感）、或有三种归档之一、或 `Data/` 下有三种数据后缀之一；向上 3 层、向下 3 层 BFS，多根取最浅那层、多个报 `E_MULTI_ROOT`。版本判定有确定的优先级（归档扩展名 → `Game.ini` 的 `Library=` → `Scripts=` 扩展名 → `Data/` 文件扩展名 → `null`）。`Game.ini` 按 UTF-8（fatal）→ Shift_JIS（含假名才采信）→ GBK → Latin-1 的顺序试解码。
- 新增 `src/engines/rgss/extract.js`（421 行）：事件指令按码表取槽位（`COMMAND_TEXT`，见 §5），数据库文档按 base name 匹配字段表（`RGSS_DB_FIELDS`：Actors 的 name/description/nickname、Skills 的 message1/message2 等），`System.rvdata2` 只取 `@game_title` / `@currency_unit` 与 `@terms` 四张表，`MapInfos` 只取 `@name`，`Troops` 与 `Map*` 只走指令。文档按名字排序后再抽，所以磁盘版与打包版逐条一致。返回形状与 MZ/MV 的 `extractProject` 相同，另多一个 `documents`（真正读过的数据文档数，给 `scan` / `doctor` 的 `dataFiles` 用）。
- 新增 `src/engines/rgss/profile.js`（97 行）：RGSS 的 prompt / grammar / validate / verify。grammar 直接复用 `src/core/textkey.js` 的通用分词器（RGSS 的转义码是 `\i[n]` 这种反斜杠写法，与 MZ/MV 的 `\\` 家族同构，见下），`validate` / `verify` 复用 `rmProfile` 的 `isUntranslated` / `VERIFY_KANA` / `TRADITIONAL`——这三样在 0.12 只是从 `src/engines/profile.js` 改成具名导出，行为一个字节没动。
- 新增 `src/engines/rgss/adapter.js`（321 行）：能力位 `{extract:true, export:true, runtime:null, launch:true, debuggable:false, attach:false, liveReload:false}`、11 键的 `scanRgss`、`diagnostics()`，以及两条 pending 入口 `install` / `uninstall`。`rules: {controlCodes:true, maxColumns:0}`——RGSS 的窗口会自己折行，不需要 MZ/MV 那套按宽度插图。
- `src/engines/registry.js`：`ADAPTERS` 变四个，`NOT_PROJECT_PREFIXES` 加 `"not an RGSS project"`。三条前缀都算「继续试下一个引擎」，诊断型失败仍立即返回。
- `src/core/doctor.js`：新增 `delivery.pending` 分支。为什么必须有这一支——RGSS 的 `pluginsFile` 是 `null`，走原来的 RM 分支会 `TypeError`；而报「未安装」又是在说谎，会让用户去跑一个注定拒绝执行的命令。所以 `install` 检查报 **warn** 并原样打印引擎给的解释，`runtime` 检查报 **info**，`install` 载荷五个子键全部 `false` / `null`，`verdict` 仍是 `usable`。
- `bin/yakusha.js`：`cmdDoctor` 的 `delivery` 改成 `own.delivery || own.translation || null`——RGSS 走的是 `delivery`，Ren'Py 走 `translation`，MZ/MV 两个都是 `undefined` 落回 `null`。
- 新增 7 个测试文件：`test/rgss-marshal.test.js`（19）、`rgss-archive`（13）、`rgss-project`（16）、`rgss-extract`（11）、`rgss-adapter`（17）、`rgss-cli`（13），外加 `test/rgss-fixture.js`（269 行夹具工厂）。夹具里的每一个字节都是 `marshal.js` 的 writer + `archive.js` 的 writer 现场生成的，仓库里**没有一个二进制夹具**，也没有任何一行来自发行游戏。`engine-contract` 的 `ALL_ENGINES` 变四个元素并加 `RUNTIME_TIERS` 表，`renpy-adapter` 的顺序断言从三元素改四元素。

**四项「为什么只能这么写」的取舍**（实现时都先在真实样本上复现过错的那一版）：

1. **必须读整份数据文档才能取全文本，不能只扫指令**：数据库里真有人读的文本（角色名、道具说明、技能描述）与事件指令里的台词在同一个 Marshal 流里，只扫 `COMMAND_TEXT` 会漏掉整个数据库面；只扫数据库字段又会漏掉 98% 的对话。所以 `extract.js` 两条路都走，且都由同一份 `RGSS_DB_FIELDS` / `COMMAND_TEXT` 表驱动，加字段不用改代码。
2. **文档按名字排序后再抽**：归档里的条目顺序是打包时的顺序，磁盘版的 `readdir` 顺序取决于文件系统。不排序的话「同一款游戏，打包版和拆包版」的 `perFile` 行顺序与 `undecodable` 行顺序会不一致，doctor 的输出就没法在两次运行之间比较。排序后实测两种形态逐条一致。
3. **失败不中断**：单个文档解不出来（版本不对、流被截断、字段结构意外）时记一条 `undecodable` 继续下一个，而不是整包失败。理由与 MZ/MV 一致：玩家装的是游戏，不是一份完全干净的输入。`undecodable` 在 `scan` 里是字符串数组（`"<file>: <error>"`），因为要进表格列，所以 `errorLine()` 只留错误信息的第一行。
4. **`Game.ini` 的编码要试四种**：XP 时代的日文游戏几乎都是 Shift_JIS，中文民间汉化常改存成 GBK，而新版工具会写 UTF-8。只认 UTF-8 会让一票老游戏的 `gameTitle` 变成乱码。顺序是 UTF-8（fatal）→ Shift_JIS（解出的串里含假名才采信，否则多半是误解）→ GBK → Latin-1 兜底。

**真实样本实测**（一款 RGSS3 / VX Ace 商业游戏的正式发行版，外部样本，不是仓库夹具）：归档 `Game.rgss3a` **644,284,359 字节**，5,138 个条目（`Data/` 399 条 = 398 个 `.rvdata2` + 1 个非数据 zip；`Graphics/` 4,739 条）。398 个 `.rvdata2` **全部解析成功、`consumed === total`**，且 398/398 个文档 `unmarshal` → `marshal` → `unmarshal` 值深相等。抽取结果：**394 个文档、31,730 条唯一串、49,732 次出现、0 undecodable、282 个文件有文本、约 380 ms**。地图侧 381 张、其中 364 张有事件、共 5,300 个事件。转义码共 **2,063 条、23 种**（`\i[n]` 2,252、`\c[n]` 557、`\v[n]` 517、`\!` 313、`\>` 272、`\A[n]` 204、`\W[n]` 179、`\n[n]` 89、`\V[n]` 76、`\T[n]` 73、`\t[n]` 72、`\C[n]` 51、`\a[n]` 46、`\N[n]` 43、`\s[n]` 33、`\w[n]` 30、`\S[n]` 10、`\{` 7、`\I[n]` 6、`\}` 5、`\.` 4、`\F[n]` 2、`\^` 1），**全部 23 种都被 `src/core/textkey.js` 的通用分词器覆盖**，`profile.js` 没有为 RGSS 新写一套 tokenizer。

结果：**548 pass / 0 fail**（原 459 + 新 89：六个 rgss 测试文件 19+13+16+11+17+13 = 89；`engine-contract` 与 `renpy-adapter` 是原地改写、条数不变），`node bin/yakusha.js --version` 为 `yakusha 0.12.0`，`npm test` 约 11s，禁用词 0 命中。一句话总结：0.12 是**把一个非 JSON、二进制、还带归档的引擎接进同一套抽象**的一版。判断：**0.11 拆出的 adapter / profile 缝在第三家族上依然够用**——`src/pipeline/` 与 `src/core/` 的主循环没为 RGSS 加过一行特判，全部必要改动是：`doctor` 的 pending-delivery 分支（`runtime: null` 是第一次出现）、`src/engines/profile.js` 的三处具名导出（`TRADITIONAL` / `VERIFY_KANA` / `isUntranslated`，行为不变）、`bin` 的 `delivery` 取值；真正花时间的还是数据格式（Marshal 读写 + 三种归档），和 0.11 的 pickle 是同一类活。

**0.12 明确没做的事**（都是有意的取舍）：

- **没有交付层，一个字都不写回游戏**：`capabilities.runtime` 是 `null`，`install` / `uninstall` 抛 `E_NOT_IMPLEMENTED`（退出码 2），测试用目录快照对比证明「前后一个字节都没变」。`marshal.js` 与 `archive.js` 的 writer 是给将来那两条路线用的（§8.1），本版只读不写。所以**不要把这个版本说成「RGSS 已支持运行时翻译」——它只到 L1–L3**（detect / scan / extract + 既有 pipeline 的 translate / verify / export）。
- **没有原生 helper，本机也没有能编它的工具链**：两条候选路线里，原生注入器需要 C/C++/Rust 编译器与 `ruby`，这台机器上都没有（实测 `cl` / `gcc` / `rustc` / `ruby` 一个都不在 `PATH` 里）。这不是排期问题，是 0.12 的交付层验收在当前机器上**没法做**，已记进 §8.1。
- **官方 RGSS 的归档优先顺序未验证**：同一款游戏同时有 `.rgss3a` 和 `Data/` 时，官方引擎先读哪一个没有实测过。`openDataSource()`（`src/engines/rgss/project.js:392-429`）当前的选择是**归档优先**，这是实现的选择、不是对官方行为的断言。mkxp 这类兼容层是归档优先，但 mkxp 不是官方 RGSS。
- **没有真机验证「写回后游戏能跑」**：writer 只做了 round-trip 相等（398/398），从没把改过的数据文档塞回游戏启动过。这条与「没有交付层」是同一件事的两面，等 §8.1 定下路线才能验。

### 0.13 Kirikiri + 表格导出/导入（feat/0.13-table-export）

0.13 做两件事：**把 Kirikiri（KAG / XP3）接成第五个引擎**，以及**给字典加表格载体**（TSV / CSV 导出 + `import` 命令）。动机与 0.12 相同——验证 0.10.x 拆出的缝能不能容纳第四个运行时家族；这次连 `src/pipeline/` 与 `src/core/` 都没加一行特判，新代码全部在 `src/engines/krkr/`（6 个模块，共 1,128 行：`xp3` 236 / `ks` 139 / `project` 145 / `extract` 126 / `profile` 155 / `adapter` 307）与 `src/cli/table.js`（277 行）里。

**Kirikiri 数据格式**：XP3 归档头 40 字节（magic `XP3\r\n \n\x1a`、版本标记 `0x0117678b`、两个标志位、索引容器偏移），索引容器头有两种布局：合成夹具写 9 字节（1 字节压缩模式 + 8 字节压缩后大小），真实商业归档实测是 17 字节（中间多一个 8 字节未压缩大小字段），读取器按 zlib 头特征自动判位（0.16 修正，见 §6 的 0.16 段）；解压后索引以 4 字节 magic 开头——`File` 是标准索引，`Hxv4` 是某些本地化发行版用的改版索引，**明确报 `E_UNSUPPORTED` 不猜**。条目是 `File` 块套 `info`（文件名 UTF-16LE、原始/压缩大小、protect 位）、`segm`（无前导计数的 N 段描述，`mode` 0=raw 1=zlib，start 是绝对偏移）、`adlr`（adler-32，重组时校验）三类子块的列表。adler-32 是手写的（Node 只在 zlib 流内部暴露它）；开发期用两款真实商业归档（含一款语音归档，数百个条目）把**每个条目的 adler-32 与大小全部验证通过**，但仓库与文档不引游戏名、不放数字。

**KAG 脚本层**：文本行 = 非注释（`;` / `/*`）非标签行；`[r]` 是行内换行标签、从存储串剥离；`[name_set name='...']` 跟踪当前说话人，成为该行单元的 speaker；行尾 `[p2]` 标记消息结束。编码 UTF-8 strict 先行、失败落 Shift_JIS 兜底，兜底还解不了的计 `undecodable`；同一文件里解不开的字节不吞掉已解码的行——**undecodable 是按文件记的补充信息，不是丢弃整个文件**。补丁目录的同名 `.xp3` 不遮蔽基础归档：两个都读（`openKrkrProject` 列出全部归档，`extract` 逐个都抽），与 Ren'Py 跳过 `tl/` 相反——那边的优先级是「原文优先」，这边的现实是「补丁条目与基础条目并存、都要看」。

**表格导出/导入**：`export --format tsv|csv` 与 `export --format json` 走同一条 `--out` 文件通道（不写 stdout）；TSV / CSV 以 UTF-8 BOM 开头、CRLF 行尾、表头 `source` / `target` / `contexts`，quoting 判据见 §5。`import --from <file>` 读回：`--strategy only-empty`（默认，只填空译文）或 `overwrite`；空 target 行跳过、同值跳过不算 applied、字典自身 contexts 赢于行 contexts、`--dry-run` 全算不写；载荷是 8 键的 flat 信封（`file` / `format` / `strategy` / `dryRun` / `read` / `applied` / `skipped` / `entries`）。**export → import → 再 export 字节相同**有测试钉住（含含制表符、引号、换行的单元格）。

**探测与接线**：`registry.js` 的 `ADAPTERS` 变五元素，`NOT_PROJECT_PREFIXES` 加第四条；判据是根目录或 `data/` 下有 `.xp3`（向下 BFS 3 层，多根 `E_MULTI_ROOT` 列出候选）。doctor 走 0.12 引入的 `delivery.pending` 分支：`install` 检查 warn（"no delivery layer yet"）、`runtime` 检查 info、有字典 `usable` / 无字典 `broken`。scan 载荷仍是 11 键契约，`dataFiles` 计打开的归档数、`encodings` 只有一个 `xp3` 键。

测试：新增 `krkr-{xp3,ks,project,extract,adapter,cli}` 5+6+6+5+11+13 = 46 条，`export.test.js` 的 TSV/CSV 用例重写（14 → 23 条，旧 E_USAGE 断言替换为新的表格断言），全套 **603 pass / 0 fail**（对账：548 − 14 + 23 + 46 = 603）。结果行：`node bin/yakusha.js --version` 为 `yakusha 0.13.0`，`npm test` 约 10–12s，禁用词 0 命中。一句话总结：**0.10.x 的缝在第四个家族上第三次得到验证**——这次连 pipeline 都没碰，真正花时间的仍是数据格式（XP3 索引 + KAG 行语义），外加一个与引擎无关的通用能力（表格载体）。

**0.13 明确没做的事**（都是有意的取舍）：

- **Kirikiri 没有交付层**：与 RGSS 同一条欠账（§8.1 #10），`install` / `uninstall` 抛 `E_NOT_IMPLEMENTED`（退出码 2）且不写文件；`capabilities.runtime` 为 `null`，doctor 如实报 warn。**不要把这个版本说成「Kirikiri 已支持运行时翻译」——它只到 L1–L3**。
- **Hxv4 只报错不解析**：改版索引明确 `E_UNSUPPORTED`（"the XP3 index uses an unsupported format - yakusha only reads standard XP3 indexes"）；等遇到真需求再决定是加解析还是提示转换。
- **字典 v2 字段没加**：`engine` / `locator` 两个待定字段留在 §8.1 #5；0.13 的表格载体不改字典结构，export / import 的键与 0.10 JSON 完全同构。
- **没有 en→zh，也没有捆绑词典**：0.13 当时的 §8.1 #6 决策不变（2026-11-07 已拍板未来支持 en→zh，见 §8.1 #6）。

### 0.16 Kirikiri 真机修正（feat/0.16-gui-capabilities 分支内）

0.16 做能力灰显时顺手复核了 Kirikiri 的真机行为，发现 0.13 交付的 XP3 读取器
**读不了任何真实商业归档**——本机 30 个 XP3 全部报 "the XP3 index stream does not
decompress (incorrect header check)"，只有合成夹具能过。两个根因：

- **索引容器头**：0.13 的笔记把索引容器头定成 9 字节（模式 + 压缩大小），代码照写；
  真实归档实测是 17 字节——压缩大小后面还有一个 8 字节未压缩大小字段，zlib 流从
  偏移 17 开始。9 字节读法把流头 2 字节吃掉，inflate 必然失败。
- **索引条目起点**：解析器在 4 字节 "File" 索引 magic 之后从偏移 4 找条目，而真实
  归档的第一个条目的 "File" 标签就落在 magic 的位置上（magic 与首条目标签共用 4
  字节），条目大小在偏移 4；合成夹具则真的写了两个连续 magic。读取器现在按
  偏移 4 处是不是 "File" 自动判别两种形状。

修正后的真机矩阵（scan --json，全部本机游戏）：

- Summer Days（data + patch 两档案）：**352 + 3803 个条目 adler-32 全过**，提取
  5,686 unique / 6,409 total，0 undecodable。
- 和芽衣（data + voice）：**1033 + 1345 个条目 adler-32 全过**，提取 19,913 /
  42,284，0 undecodable。
- 0.13 曾记录这两个游戏 adler 100% 通过——当时的验证脚本用的是 17 字节头，与
  交付的读取器不一致。教训：**验证脚本和交付代码必须共用同一条解析路径**。
- 其余四款（Sickly Days、无法忍耐、痴情哥哥、妖夢員）的归档是改版索引或改写过
  的容器头（Hxv4 / 版本标记与索引偏移被整体变换），维持既定行为：逐档案报干净的
  `E_UNSUPPORTED` 语义错误，不硬啃。

顺手修的第三件事：本地化组的 `.ks` 场景文件有相当一部分带 UTF-16LE BOM，
`decodeKs` 原来只认 UTF-8 / Shift_JIS，把这些文件全记成 undecodable；现在按 BOM
识别 utf-16le / utf-16be。新增 2 个负面测试（变换头 → `E_UNSUPPORTED` 而不是裸
RangeError），全量 657 绿。

### 0.17 字典溯源字段实测（feat/0.17-dictionary-provenance）

- mini-mz 夹具 `extract` 后：`レベル` 的条目是 `{"text":"","contexts":["System.json:terms.basic[]"],"engine":"mz","locator":["System.json#/terms/basic/0"]}`；`お金が足りない！` 的 locator 是 `CommonEvents.json#/1/list/1/parameters/0`。
- 参数列表（`"0[]"` 形状）曾经少一层路径（只到 `parameters` 就停），已修成 `parameters/<i>/<slot>`；选项标签的 locator 现在是 `.../parameters/0/0`。
- `pnpm pack --dry-run`：0.17 tarball 64 个文件（`bin/` 1 个 + `src/` 52 个 + `gui/` 8 个 + 根三件）。

### 0.18 RGSS 原生注入器交付（0.18.0，工作树）

- 0.18 交付 RGSS 的 L4 交付层，也是目前唯一 `capabilities.runtime: "inject"` 的引擎：`install --native` 把四个预编译组件复制到 `<game>/yakusha/native/`，`launch` 改为拉起 `yakusha_injector.exe`，`uninstall` 递归删这个目录；MZ/MV 仍是 `plugin`、Ren'Py 仍是 `translation`、Kirikiri 仍是 `null`（`test/engine-contract.test.js` 的 runtime tier 矩阵冻结为 `plugin, plugin, translation, inject, null`）。
- 安装布局（`install --native` 成功后目录恰好 6 个文件）：`yakusha_rgss_hook.dll`、`libunwind.dll`、`yakusha_injector.exe`、`bootstrap.rb`、`dictionary.txt`、`manifest.json`。`manifest.json` 是 `{"schema":1,"files":{"<name>":"<sha256 hex>"}}`，只列四个组件——`dictionary.txt` 是每游戏生成、不进 manifest；`dictionary.txt` 每行 `base64(source)\tbase64(target)`，按 source 排序、空译文跳过。没有字典时 `install --native` 报 `E_NO_DICTIONARY`，先跑一次 `extract`。
- 机制（installer → hook → bootstrap 三段，全程不改游戏文件）：`yakusha_injector.exe` 用 `CreateProcessW` + `CREATE_SUSPENDED` 启动游戏，把 hook DLL 路径写进目标进程，`CreateRemoteThread(LoadLibraryW)` 加载后 resume；`yakusha_rgss_hook.dll` 只补 IAT 的 `kernel32!GetProcAddress` 槽，借游戏自己解析 `RGSSEval` / `RGSSGameMain` 的时机拿到两个入口，给 `RGSSGameMain` 返回 wrapper；wrapper 先用真 `RGSSEval` 跑 `bootstrap.rb`（这时 Ruby VM 已初始化），再调真 `RGSSGameMain`。`bootstrap.rb` 把字典读成 Ruby Hash，包 `Kernel#load_data`：对返回对象递归（String / Array / Hash / 实例变量，深度 64）替换完全匹配的字符串——Map events、CommonEvents、数据库 terms 等可达字符串都能翻；另有 `Vocab` 零参方法兜底。日志写 `<game>/yakusha/native/rgss-hook.log`，记 patched slot、resolved exports、字典大小和每次 `load_data` 的名字与替换数。
- CLI 行为：`install --native --dry-run` 只做验证与打印（`native    : <abs>` / `components: 4 files` / `dictionary: <n> strings` / `dry run   : nothing written` / `uninstall : yakusha uninstall "<abs>"`），一个字节不写；`install --native --json` 的 `pluginPath` 指向 `<game>/yakusha/native`，`backupPath` / `createdBackup` / `staleBackup` 恒为 `null` / `false` / `false`，`state` 首次 `added`、重装 `unchanged`，并多一个 `native: {dir, files, dictionaryEntries, dryRun}`。`uninstall` 输出 `native components removed` / `the native components are not installed`，payload 是五键 + `native: {dir, removed}`。
- `doctor`：`delivery` 从 pending 桩改为 `{path, exists, mode:"inject", language:null, entries}`；装前 `install info  not installed - run: yakusha install --native "<game>"`、verdict `not installed yet`，装后 `install ok` / `runtime ok  yakusha/native (<n> strings)`、无 warning 时 verdict `ready`。`scan --json` 的 RGSS `capabilities.runtime` 为 `"inject"`（其余能力位不变）。
- 实测验收（本机一款 RGSS3 / VX Ace 商业游戏，RGSS300.dll，32 位进程）：`install --native` 后目录是上述 6 个文件，`launch` 走注入器拉起游戏，`uninstall` 后目录整体消失；游戏自己的文件没有任何改写。XP / VX（RGSS1 / RGSS2）未测，RGSS301 只是同族已知。
- 仓库测试：`rgss-native-fixture.js` 用真 SHA-256 伪造四组件；`rgss-adapter` 17→21 条、`rgss-cli` 13→16 条、`gui-e2e` 的 RGSS 走查从 `E_NOT_IMPLEMENTED` 改为 `runtime: "inject"` → plain install 报 `E_USAGE` → `install --native` 成功 → doctor 可用的完整链路。全套 **677 pass / 0 fail / 0 skipped**（50 个测试文件，约 12s）；`node bin/yakusha.js --version` 为 `yakusha 0.18.0`。

### BP 阶段（0.74.0，已完成）

- **动机**：KRKR 从 0.13 起只到 L1–L3，`install` / `uninstall` 报 `E_NOT_IMPLEMENTED`。0.74 把「送进去」补上，但不走重写归档，也不引原生注入器：利用 KiriKiri 自己的归档覆盖顺序（`data.xp3` → `patch.xp3` → `patch2.xp3`，后加载的同名文件覆盖前面的）。
- [x] `src/engines/krkr/patch.js`：`installPatch` 读字典，只挑有译文且 locator 对得上的 `.ks` 行，重写整份 `.ks`，打包成覆盖归档（默认 `data/patch.xp3`；已有清单则复用其 archive，否则找第一个空闲的 `patchN.xp3`），同时写 `yakusha/krkr-patch.json`（`schema/engine/archive/entries/files/dictionaryHash/archiveHash`）；`uninstallPatch` 只删归档与清单；`patchStatus` 返回 `{path,exists,entries,files,mode:"patch",intact,problems,dictionaryStale,archive?}`，清单在而归档缺失时 `intact:false` 且 `problems:["the patch archive is missing"]`。locator 形如 `data.xp3:scenario/s1.ks:2`，改写前校验源文本。
- [x] adapter：`capabilities.runtime` 从 `null` 改为 `"patch"`；`installRuntime` 无字典报 `E_NO_DICTIONARY`，返回 6 通用键 + `state`（added/updated/unchanged）+ `patch:{path,archive,entries,files,created,changed,skipped,dryRun?}`；`uninstallRuntime` 返回 5 通用键 + `patch`；`diagnostics().delivery` 改为 `patchStatus(project)`。
- [x] extract：locator 带归档名（`data.xp3:scenario/s1.ks:2`），context 仍是 `name:line`；扫描前读清单，跳过自身 patch 归档。
- [x] CLI：`install` 在 patch 档打印 `patch      : <abs>` / `strings    : N in M files` / `uninstall  : ...`，payload 加可选 `patch`；`uninstall` 打印 `patch removed` / `patch was not installed`；`--embed` 在 patch 档报 `E_USAGE`（"the KRKR patch archive already contains the translations"）。
- [x] doctor：修两个既有 bug——`sourceLabel` 被 `options.sourceLabel` 盖住（KRKR 的 `xp3 archives` 被吞成 `data/`）、未安装时 patch runtime 文案拼出 `null`（改为固定 "the game loads the patch archive at startup once installed"）；stale/damaged 文案按 patch 档给出。
- [x] 测试：`test/krkr-patch.test.js` 新增 dry-run、清单缺归档、抽取跳过自身归档 3 条；`krkr-adapter` 与 `krkr-cli` 的旧 pending 用例改写成真实 install/uninstall/doctor 三态；全量 **865 pass / 0 fail**（60 个测试文件），`node bin/yakusha.js --version` 为 `yakusha 0.74.0`。
- [x] 文档：`commands.md`、`json-contract.md`、`engines.md`、`design.md`、`architecture.md`、`limitations.md`、`games.md`、`gui.md`、`README.md`、`CHANGELOG.md`、`ENGINE-STRATEGY.md` 与本文件同步；`docs/engines.md` 标题改 0.74 契约，§7.8 整节重写为 patch 交付层。
- **限制**：只支持标准未加密 XP3；只写 `.ks`（`.tjs` 只计数）；krkr2 / krkrz 的加密变体不碰；依赖引擎的归档覆盖顺序；交付层除合成夹具外，已在一个真实商业归档的副本上做写入/回读验收（`patch.xp3` 条目 adler-32 通过、`data.xp3` SHA-256 不变、`uninstall` 后复原）；尚未做启动游戏看画面的运行时验收。
- **教训**：①「交付」不等于「改游戏文件」——引擎已有的覆盖加载顺序就是一条正规交付通道；②locator 必须在写回前校验源文本，否则游戏更新后会静默覆盖错行；③doctor 的引擎专属文案（`sourceLabel`）必须由 adapter 提供，不能在 core 里写死。

### BQ 阶段（0.75.0，已完成）

- **动机**：0.73 把 profile 拆成「引擎语法 × 语言对」，但语言对只有一个方向（日→中）——`verify` 的残留判据、prompt 的任务句、`doctor` 的提示文案都写死「日文」，换个源语言就得改四处。0.75 把「源语言」也变成一条接缝：引擎只声明语法，语言对声明判据与文案，两者在 pipeline 入口组合一次。
- [x] `src/languages/`：`index.js` 注册 `ja` / `en`（`SOURCE_LANGUAGES`、`DEFAULT_SOURCE_LANGUAGE = "ja"`、`sourceLanguage(id)` 非法抛 `RangeError`、`pairFor(id)`）；`ja.js` 保留假名判据，`en.js` 用拉丁词判据（`LATIN_WORD = /[A-Za-z]{4,}/`），`traditional.js` 把繁体表从 `ja.js` 抽出来共用。
- [x] `src/engines/language-pair.js`：`sourceProfile(profile, sourceLang = "ja")` 在 `ja` 时直接 `return profile`（**同一个对象**，日文路径逐字节不变），否则换掉 `prompt.task` 的源语言名并套上该语言的 `validate` / `verify`。
- [x] 四个 profile（`rm` / `krkr` / `renpy` / `rgss`）补顶层 `slots` 与 `prompt.task(targetLang, sourceName = "Japanese")`；pipeline 在 `translateDictionary` / `verifyDictionary` / `doctor` 入口各解析一次，下游全用 effective profile。
- [x] `verify`：`VERIFY_KINDS` 追加 `"source"`（只能追加在末尾，`test/cli.test.js` 锁着 `--kind` 报错文案的连续前缀）；残留判据回退链 `residual → checks.kana → 内置 KANA`；`source` 不在 `BLOCKING` 里，只 warn，要拦得加 `--fail-on warning`。
- [x] CLI：`--source-lang ja|en`（默认 `ja`）只挂 `translate` / `verify` / `speaker` / `doctor`；非法值报 `E_USAGE`（`--source-lang must be one of: ja, en, not <value>`）退出 2；`scan` / `extract` 不接受（`unknown option`）——源语言只影响翻译与校验，不影响抽取。
- [x] GUI：Settings 面板加源语言选择器，只对 Translate / Verify 显式下发 `{"source-lang": …}`；`gui/handlers.js` 本来就透传 flags，未改。
- [x] 测试：`languages` 11 条（注册表 / 非法语言 / en 与 ja 判定 / `pairFor` / `sourceProfile` 身份与不污染 base）、`cli-source-lang` 6 条（translate / verify / 非法值 / scan 拒绝）、`en-engines` 21 条（5 个引擎 × detect+scan / extract 幂等且不误收脚本代码 / en 翻译 / en verify 报 `source` 且 `counts.kana === 0`）、`gui-renderer` +2；全量 **905 pass / 0 fail / 0 skipped**（64 个测试文件，约 24s），`node bin/yakusha.js --version` 为 `yakusha 0.75.0`。
- [x] 夹具：`test/fixtures/mini-mz-en`、`mini-mv-en`、`renpy-en`（必须带 `options.rpy` 的 `config.name`，否则 gameTitle 为 `null`）与 `test/en-fixtures.js` 的英文 KRKR 场景，全部合成、ASCII/SJIS 安全，未复制任何真实游戏资源。
- [x] 文档：`commands.md`（内部选项白名单加 `--source-lang`，verify / speaker / doctor 三段）、`engines.md`（§2 目录树、§14 源语言接缝、§15 分档修正）、`design.md`、`architecture.md`、`gui.md` §9、`CHANGELOG.md`、`ENGINE-STRATEGY.md` 与本文件同步。
- **限制**：只注册 `ja` 与 `en` 两个源语言；en 的残留判据是「4 个以上拉丁字母的连续词」，对短标签（`OK`、`HP`）不敏感；`source` 只 warn 不阻断，英文残留要显式 `--fail-on warning` 才会让 `verify` 退出 1；目标语言仍固定简体中文。
- **教训**：①「默认值不变」要靠返回同一个对象来证明，而不是靠逐字段相等——`sourceProfile(profile, "ja") === profile` 让日文路径在结构上不可能被改动；②枚举型 CLI 值的新成员要追加在末尾，因为测试锁的是报错文案的连续子串；③判据的「单位」决定夹具怎么写——en 用拉丁词、ja 用假名，mock provider 加「译:」前缀时只能用「无假名」断言，不能用「无拉丁」。

### BR 阶段（0.76.0，已完成）

- **动机**：0.75 之后原计划直接进入 RGSS XP/VX、NScripter、Wolf、SRPG 四个新引擎，但这台机器上没有这四个引擎的真实游戏可做验收——合成夹具只能证明适配器形状，证明不了「识别 → 抽取 → 翻译 → 校验 → 交付」在真实目录上成立。0.76 因此改为真实游戏语料批量回归：把已支持的五个引擎在 22 款真实游戏上跑一遍，修掉真实目录结构暴露的问题，并把五引擎 × 七能力兼容性矩阵写进 `docs/games.md`；四个新引擎顺延到后续里程碑。
- [x] `tools/corpus.mjs`：外部 JSON manifest 驱动（manifest 不进仓库）；默认只对真实游戏目录跑只读 `scan`，`--deep` 用「真实目录 + 硬链接」搭薄镜像，让 `extract` / `translate` / `verify` / `install` 全在镜像里执行，绝不写真实游戏目录；退出码 0 全 match、1 有 mismatch、2 用法或 manifest 错误。
- [x] 22 款真实游戏批量回归：18 款走完 `scan` → `extract` → `translate`（`mock`）→ `verify`，4 款 Kirikiri 因索引加密记 findings；经 junction / symbolic link 的 7 款 MZ/MV 在修好根发现后转为通过；未改动任何真实游戏文件。
- [x] `src/core/mzproject.js`：新增 `isDirectoryThroughLink()`（`fs.statSync` 判断链接目标是目录）与 `claimRealDirectory()`（`fs.realpathSync` 去重），`findProjectRoots()` 跟随 junction / symbolic link 且每个真实目录只走一次——修复经链接目录不可读的 MZ/MV 游戏。
- [x] `src/cli/runner.js`：`scan` 在全部 data 文件被拒（`uniqueStrings === 0 && rejected.length > 0`）时逐条打印 `UNDECODED`，再打印 `WARNING   : nothing readable - N data files rejected`，以 outcome `findings` / 退出码 1 结束，不再静默报成功。
- [x] `src/engines/krkr/xp3.js`：加密索引错误带出 scheme 标记（如 `Hxv4`），说明这份归档读不了且不会改动游戏文件。
- [x] `docs/games.md`：新增五引擎 × 七能力兼容性矩阵与批量回归运行说明；`CHANGELOG.md`、`docs/architecture.md`、`docs/engines.md` 与 `docs/dev/ENGINE-STRATEGY.md` 同步更新。
- **限制**：manifest 指向运行者本机的真实游戏目录，不能进仓库，回归结果依赖自备语料；薄镜像只覆盖文本类资源，不验证启动画面与运行时渲染；22 款样本不代表全量兼容性。
- **教训**：①真实目录里的 junction / symlink 不是边缘情况，项目根发现必须同时处理链接并去重；②「所有文件都读不了」不能算成功，scan 的退出码要对「零可读文本」负责；③加密归档的报错必须带 scheme 名称，否则用户无法判断是哪个变体。

### BS 阶段（0.77.0，已完成）

- **动机**：0.76 的兼容性矩阵回答了「哪些能力有」，但没有回答「这些能力被什么级别的证据支持」——仓库内测试只能证明夹具上的形状，真实游戏上的识别、抽取、交付与运行时需要一份可审计的台账。0.77 把证据本身当作交付物：为五个引擎逐项标注 L1–L4，把能力值收进单一事实源，并补上 Kirikiri 缺失的运行时验收。
- [x] `docs/evidence.md`：新增五引擎 × 七能力证据台账，四级口径为 L1 detect（识别）/ L2 read（读取）/ L3 static（静态交付）/ L4 runtime（运行时见译文）；每格记录证据指针与缺口，仓库外真机验收只写匿名事实与日期；`docs/games.md:226-230` 的旧「headless 无法开窗」结论标注为已被 0.77 推翻。
- [x] `docs/engines.json`：能力值与文档矩阵的单一事实源（schema 1，五引擎 capabilities / versions / matrix），`test/engines-json.test.js` 用 5 条用例、30 条断言守 schema、注册顺序与 `docs/games.md` 的逐格一致。
- [x] Kirikiri 运行时验收：一款真实商业游戏（1280×960 KAG）在已有 `patch.xp3` 的情况下 install 自动落 `patch2.xp3`（10,125 条目 / 44 个 `.ks`）；启动后对话框出现 mock `译:` 前缀两处；uninstall 返回 `removed:true` / `drifted:false`，只回收 `patch2.xp3`，原 `data.xp3` / `patch.xp3` / exe 字节不变。
- [x] 文档同步：`docs/games.md` 与 `docs/limitations.md` 更新 0.77 真机口径；`docs/architecture.md` 与 `docs/dev/ENGINE-STRATEGY.md` 路线表补 0.77 行；`CHANGELOG.md` 与 `package.json` 升到 0.77.0。
- **限制**：L4 只在 Kirikiri 一款商业游戏与 RPG Maker 的四款全量样本上成立；Ren'Py 仍只有 SDK 示例（L3）；RGSS 仅 VX Ace、XP/VX 未测；`attach` 五个引擎仍是 `false` 的桩。
- **教训**：①「仓库内测试全绿」与「真机交付」是两层证明，证据台账必须把不可复核的验收限制为匿名事实与日期；②KiriKiri 的截图与合成点击不可靠——`CopyFromScreen` 会拿到冻结帧，`PostMessage` 合成的点击不被游戏认，必须用 DPI-aware + 前台焦点 + `mouse_event` 的真实输入链；③`.ks` 里声明的按钮坐标与画面实际命中矩形可能不一致，坐标不能靠读脚本猜，要靠图像模板或实际命中验证。

### BT 阶段（0.78.0，已完成）

- **动机**：0.77 的 `docs/evidence.md` 把 GUI 真机走查列为 1.0 门禁，`docs/gui.md` 的三条 0.14 验收仍空；同时 GUI 只展示安装/卸载按钮，用户看不到某个引擎用的是哪一档交付、卸载会删什么。0.78 把「交付分档」做成界面事实，并把真窗点击走查自动化成可复跑的工具。
- [x] `gui/renderer/delivery.js`：五档文案（L4-plugin / L4-resource / L4-inject / L4-patch / L3-only），说明 install 写什么、uninstall 恢复什么、剩余风险（备份漂移、未签名组件）。
- [x] `gui/renderer/index.html` / `style.css` / `renderer.js`：`#delivery` 卡按 `capabilities.runtime` 显示；扫描开始时隐藏，成功后显示；`null` 回退 `L3-only`。`test/gui-renderer.test.js` 补 2 条五档参数化与回退测试（共 21 条）。
- [x] `tools/gui-acceptance.mjs`：Electron + CDP 真窗点击，五引擎 scan → extract → translate → verify → install → uninstall → doctor；断言交付卡档位、安装产物、plugin 档 `js/plugins.js` 与 patch 档原 `data.xp3` 逐字节不变；截图与 JSON 摘要落 `.dsh-scratch/`。
- [x] 文档：`docs/gui.md` §6 补 `L4-patch` 行并勾三条 0.14 验收；`docs/evidence.md` 勾 GUI 真机门禁；CHANGELOG / architecture / ENGINE-STRATEGY / package.json 升 0.78.0。
- **限制**：GUI 走查使用合成夹具与 mock provider，不替代真实商业游戏翻译质量；Kirikiri 的启动画面点击仍是 0.77 的手工 L4 证据；Electron 进程在无显示环境无法运行，工具不纳入 `npm test`。
- **教训**：①「能力有」与「用户看得见」是两层交付——界面不说明档位，用户会把 patch 当成 plugin 式完全可逆；②真窗验收要断言文件字节，不只看信封 `ok:true`；③CDP 点击要 `scrollIntoView` 后按 rect 中心发鼠标事件，DOM `.click()` 会绕过真实命中区域。

### BU 阶段（0.79.0，已完成）

- **动机**：1.0 的门禁里还缺「双击 exe 可用」这一条。0.78 的 GUI 验收跑的是仓库里的 `electron.exe`，不是用户会拿到的产物；发布工程若只靠手工复制，版本、原生组件、SHA-256 与目录布局都没有可复核的契约。0.79 把便携包做成仓库内的构建与校验工具，并让同一套五链验收能直接跑在产物上。
- [x] `tools/portable-lib.mjs` / `tools/portable.mjs`：从 `node_modules/electron/dist`（devDependency）与 `native/prebuilt` 组装 `dist/yakusha-<version>-win-x64/`——`Yakusha.exe`、`resources/app/`（bin/src/gui + 应用 `package.json` + native/prebuilt）、`build-info.json`、`SHA256SUMS`、README、LICENSE；删除 Electron 默认应用与 `resources/default_app.asar`；默认拒绝非空输出，`--force` 只替换带本工具指纹的目录。
- [x] `--verify`：逐文件重算 SHA-256，拒绝缺失、多余、篡改、路径逃逸、重复项与 `resources/app/package.json` 的 `main`/`type`/版本不符；`--json` 暴露同一结果。0.79 实测 163 文件 / 307,921,513 字节。
- [x] `tools/gui-acceptance.mjs --exe dist/yakusha-0.79.0-win-x64/Yakusha.exe`：便携包不经过 `npm` / 仓库 Electron，直接真实开窗跑 MZ/MV/Ren'Py/RGSS/Kirikiri 五条链；0.79 构建五链全通过，截图与 `summary.json` 落 `.dsh-scratch/`。
- [x] `docs/release.md`：构建参数、目录布局、校验语义、`--exe` 验收、签名（`signed:false`，2026-11-07 决定暂不签）、手动更新与托管边界；`README` 文档表与 `docs/gui.md` §7/§10 同步；`.gitignore` 加 `dist/`。
- [x] 发布信息：`package.json` 升 0.79.0；`CHANGELOG.md`、`docs/architecture.md` 路线表、`docs/dev/ENGINE-STRATEGY.md` 路线表补 0.79 行；1.0 发布门禁拆成「便携 exe 已勾」与「托管方式未定」。
- **限制**：产物约 308 MB（Electron 运行时占大头），不签名、无自动更新；托管方式（下载页 / 压缩包 / 校验公告）仍未定；`--exe` 验收用合成夹具与 mock provider，不替代商业游戏的翻译质量抽读。
- **教训**：①发布物必须在构建时就把 native manifest 与每个文件哈希绑进 `build-info.json` / `SHA256SUMS`，不能靠「复制完再说」；②`--force` 只能删自己带指纹的目录，否则一个路径参数就能变成用户数据清理器；③真机验收要跑产物而不是开发树——0.79 的同一套五链在便携包上通过，才真正证明 `resources/app` 的相对路径与 native 回退都成立。

### BV 阶段（0.80.0，已完成）

- **动机**：`docs/architecture.md` 的 1.0 行还写着「图标、无控制台、最近游戏」，这三项不实现，1.0 的便携包就只是「能跑」而不是「能当桌面软件用」；0.79 的便携校验也只证明文件哈希一致，没有证明双击的 exe 是 GUI 子系统、不会弹出黑框。0.80 把这三个桌面项和 PE 子系统检查一起补齐。
- [x] 最近项目：`gui/renderer/recent.js` 用 `localStorage` 保存最多 5 个成功 scan 的目录（按路径去重、新在前），项目卡下显示一键重扫 chip；失败 scan 不写入；`tools/gui-acceptance.mjs` 在 MZ 真窗断言 chip 出现。
- [x] 窗口身份：`gui/assets/app-icon.png` / `app-icon.ico`（256x256，橙红圆角 Y 标），`gui/main.js` 的 `BrowserWindow` 使用该 ico；`test/gui-main.test.js` 的窗口参数断言覆盖。
- [x] 窗口状态：`gui/window-state.js` 读写 profile 里的 `window-state.json`（宽高下限 980×700，位置允许负值以适配多显示器，最大化单独记）；坏文件/只读目录回退默认 1180×820，绝不阻止启动；`test/window-state.test.js` 4 条 + `test/gui-main.test.js` 的窗口恢复/关闭回写断言。
- [x] 无控制台：`tools/portable-lib.mjs` 新增 `readPeSubsystem()`，构建时拒绝非 GUI 子系统的 Electron 可执行文件，`--verify` 重查，`build-info.json` 记录 `subsystem: "windows-gui"`；`test/portable.test.js` 覆盖控制台子系统被拒。
- [x] 发布信息：`package.json` 升 0.80.0；`CHANGELOG.md`、`docs/architecture.md` 路线表、`docs/dev/ENGINE-STRATEGY.md` 路线表补 0.80 行；`docs/gui.md` 与 `docs/release.md` 同步验收口径；全量 949 条测试全绿。
- **限制**：最近项目只存在本机 Chromium profile（换 profile / 清缓存即丢），路径失效时点击会得到 scan 错误而不是自动清理；窗口位置只在单显示器坐标空间校验，换显示器后可能落到屏幕外，需要用户手动移回；图标是提交进仓库的静态资源，没有从 SVG 自动生成的构建步骤。
- **教训**：①桌面偏好文件必须「读失败等于没有」，不能让一个损坏的 `window-state.json` 把窗口挡在启动之前；②「无控制台」不能靠「Electron 默认就是 GUI」的口头保证，PE optional header 的 Subsystem 字段是可以在构建与验货时复核的事实；③最近项目必须只记录成功 scan，失败路径留在列表里会教用户点击一个永远失败的项目。

### BW 阶段（0.81.0，已完成）

- **动机**：0.80 之后，仓库内能自动完成的 1.0 门禁已经做完，剩下的是必须由用户提供真实样本或拍板才能推进的四项。发布工程虽然已经能构建可双击的 exe，但产物未签名，用户第一次运行可能看到 SmartScreen；如果 README 与 GUI 不把这件事说清楚，「测试全绿」就会被误读成「可以直接发布」。0.81 因此只做发布前的诚实披露与人工验收清单。
- [x] `README.md:459` 与 GUI：便携包未签名，首次运行可能触发 SmartScreen；先核对 `SHA256SUMS`，确认来源可信后再选「更多信息 → 仍要运行」，校验和只证明完整性、不构成发布者身份。侧栏与 Settings 同步显示同一提示。
- [x] `docs/manual-acceptance.md`：四节可执行清单——Ren'Py 真实游戏 L4、RGSS XP/VX 真机基线、代码签名与托管方式、1.0 引擎名单；另列「不需要手动验收的项」，避免重复劳动。
- [x] `test/rgss-extract.test.js`：新增 XP / VX 合成项目与 VX Ace 同串基线测试；`docs/games.md` 的「十条判据」改为「十一条」，旧「headless 无法开窗」结论改为 0.77 真机结果；`docs/evidence.md` 的 RGSS 缺口收窄为「真实游戏只有 VX Ace，XP/VX 仅合成夹具」。
- [x] 发布信息：`package.json` 升 0.81.0；`CHANGELOG.md`、`docs/architecture.md` 路线表、`docs/dev/ENGINE-STRATEGY.md` 路线表补 0.81 行；全量 951 条测试全绿。
- **限制**：未签名披露是文字与静态断言，没有在真实 SmartScreen 弹窗上截图验收；`docs/manual-acceptance.md` 只是清单，不能替代用户手里的商业游戏样本与签名/托管决定；Ren'Py 仍只有 SDK 示例，RGSS XP/VX 仍只有合成夹具。
- **教训**：①「测试全绿」不是「可发布」——发布前必须把未签名、样本缺口和人工决策单独列出来；②安全提示要放在用户第一眼能看到的位置（README 下载段与 GUI 侧栏），不能只藏在文档深处；③同一结论写进多份文档就会漂移，0.81 把旧口径逐处改成引用或同一事实。

### BU 阶段（0.82.0，已完成）

- **动机**：0.81 把 RGSS XP / VX 的真机基线留成人工验收项；用户提供了两款真实游戏副本后，必须先确认 `Game.ini` 的 Shift_JIS 标题不会被误判成 GBK，再验证 RGSS1 的消息窗口能否在译文上活下来，最后才谈 L4。0.82 用 XP（RGSS1）与 VX（RGSS2）各一款补上全链，并把证据写回台账与能力矩阵。
- [x] `src/engines/rgss/project.js`：`decodeIni` 先按严格 UTF-8；含假名或 `Library=...rgssNNNj.dll` 时按 Shift_JIS；否则 GBK；GBK 失败回 Shift_JIS。`test/rgss-project.test.js` 覆盖 UTF-8 / GBK / Shift_JIS / 无假名日文标题四种样本。
- [x] `native/rgss-hook/bootstrap.rb`：字典非空且默认字体是常见 Gothic / Arial 系时切 `Microsoft YaHei UI`；给 `Bitmap#text_size` 加兜底，宽度 <= 0 时按字符数估算，避免 `Bitmap.new(0,16)` 与 `Window_Message` 的 `TypeError`。`test/rgss-native-source.test.js` 断言两段安装逻辑与 `rect.nil?` 判定。
- [x] XP L4：scan 5,316 唯一串 / 9,195 次、extract 5,316、translate mock 5,316、install 5,316；启动后对话框见「译:モ、モンスターが来ます！！」，产品化截图归档仓库外。
- [x] VX L4：scan 733 唯一串 / 7,456 次、extract 733、translate mock 733、install 733；hook 日志见 `drawn: 译` / `drawn: :`；2026-11-15 亮屏后 WGC 重截到产品化截图，对话框见「译:観衆」与「译:「姫様～～～！！」」。
- [x] 文档与版本：`docs/evidence.md`、`docs/games.md`、`docs/engines.json`、`docs/limitations.md`、`docs/manual-acceptance.md`、`docs/engines.md`、`docs/commands.md`、`docs/design.md`、`docs/architecture.md` 同步；`package.json` 升 0.82.0；全量 953 条测试全绿。
- **限制**：三版各只有一款样本，验收基线仍未定；自绘位图字体与图片文字仍不在钩子覆盖内；注入器与 DLL 未签名。
- **教训**：①`Game.ini` 不能只看「有没有日文」——日文标题可能全是汉字，必须结合 `Library=` 的运行时库名判 Shift_JIS；②RGSS1 的 `Rect#==` 对 `nil` 会抛 `TypeError`，兼容判断要用 `rect.nil?`；③真机截图会受桌面会话状态影响，锁屏时先以 hook 日志记录，亮屏后补产品化截图，不把黑帧当证据；④VX 的标题画面已经创建 `$game_map`，验收脚本判断场景要看 `$scene`。

### BX 阶段（0.83.0，已完成）

- **动机**：0.82 之后五个引擎里只有 Ren'Py 停在 L3，而真实商业 Ren'Py 发行版通常把脚本打进 `.rpa`；旧 adapter 只认 loose `.rpy` / `.rpyc`，这类游戏在 detect 阶段就报 `E_NOT_PROJECT`。0.83 同时补 RPA 读取与一款商业游戏的运行时验收，避免把「支持 Ren'Py」说成「支持 Ren'Py 的 SDK 示例」。
- [x] `src/engines/renpy/rpa.js`：RPA-3.x / 4.x header + zlib pickle 索引；3.x 的 offset / length 与 header key 异或，4.x 直接使用；支持多段与 inline prefix；只读索引与条目，不解包到磁盘。`test/renpy-rpa.test.js` 覆盖 RPA-3.0 索引与前缀、RPA-4.0 无 key 索引、打包游戏识别与抽取、loose 同 stem 优先、坏归档不拖垮好归档。
- [x] `src/engines/renpy/project.js` / `extract.js`：`.rpa` 进入 detect；归档内的 `.rpyc` 以 `game/<archive>!<entry>` 虚拟路径进入同一条解码链；同 stem 的 loose `.rpy` 优先，归档内 `.rpy` 优先于 `.rpyc`；`tl/` 与自己生成的译文仍跳过。
- [x] 真实游戏 L4：一款商业 RPA-3.0 游戏（245 个 `.rpyc`）scan 292 个数据文件、43,860 唯一串 / 54,617 次、undecodable 0；extract 43,860；translate mock 43,860；verify `--source-lang en` 2,974 条 source warning、0 errors；install 写 5,301,453 字节 `game/yakusha_translation.rpy`；启动后对话框见 mock `译:马上就要到了...`；uninstall `removed:true` / `drifted:false`，原 `.rpa` 字节不变。截图归档仓库外（2026-11-15）。
- [x] 文档与版本：`docs/evidence.md`、`docs/games.md`、`docs/engines.json`、`docs/engines.md`、`docs/manual-acceptance.md`、`docs/architecture.md`、`docs/dev/ENGINE-STRATEGY.md` 同步；`package.json` 升 0.83.0；全量 958 条测试全绿。
- **限制**：只有一款商业样本；RPA 只读不改，交付仍是 `game/yakusha_translation.rpy`；图片文字与插件自定义说话人容器仍看不到；`verify --source-lang en` 的 source warning 只 warn，不阻断。
- **教训**：①「支持某引擎」的证据必须包含该引擎最常见的分发形态——Ren'Py 的 `.rpa` 与 `.rpy` 不是可选项；②归档读取只解索引、按需读条目，不要在 scan 阶段解包整包；③同 stem 规则要跨磁盘与归档统一，否则同一条台词会在 `totalStrings` 里翻倍。

### BY 阶段（0.84.0，已完成）

- **动机**：0.83 的 Ren'Py L4 只确认了对话框；quick menu 属于 screen 语言，旧解析器没有遍历 `.rpyc` AST 的 screen 节点；同时 `uninstall` 只删 `yakusha_translation.rpy`，Ren'Py 自动编译出的 `.rpyc` 会被下次 `scan` / `extract` 当成游戏文本。0.84 把 screen 文本、插件自定义容器与生成译文清理一起补上，并把发布前的两个决策落定。
- [x] `src/engines/renpy/rpyc.js`：`collectStrings` 遍历 `node.node`（Init→Screen）、`node.screen`（Screen→SLScreen）、`node.children`、`node.entries`；`SCREEN_TEXT_DISPLAYABLES = text / textbutton / label`；插件自定义 displayable 只取显式 `_()` 标记的字面量。
- [x] `src/engines/renpy/pickle.js`：`NEWOBJ` / `NEWOBJ_EX` 保留构造参数，`PyExpr` 的 `value` 不再丢失（screen AST 读不出文本的根因）。
- [x] `src/engines/renpy/runtime.js`：`uninstallTranslation` 同时删除 Ren'Py 自动编译的 `yakusha_translation.rpyc`；`src/engines/renpy/extract.js` 跳过这两个生成文件。
- [x] 测试：新增 `test/fixtures/renpy-rpyc-screen/` 与 `test/fixtures/renpy-rpyc-plugin/` 合成夹具，`renpy-rpyc` / `renpy-extract` / `renpy-runtime` 三个文件 73 pass。
- [x] 真机：同一款商业 Ren'Py 游戏的 quick menu 显示 mock `译:Back` / `译:Auto` / `译:Skip` / `译:Hide` / `译:Menu`（2026-11-15 截图）。
- [x] 1.0 决策：五个引擎（MZ / MV / Ren'Py / RGSS / Kirikiri）+ GitHub Releases + 不签名；`docs/manual-acceptance.md` §3/§4 标 `[x]`，`docs/release.md` §5 记录发布方式。全量 963 条测试全绿。
- **限制**：图片文字不处理（需要 OCR，零依赖范围外）；插件自定义容器只读字面量或显式 `_()`，运行时拼接或自绘的文本看不到。
- **教训**：①AST 节点要按真实结构遍历（`node.node` / `node.screen` / `node.children` / `node.entries`），只看顶层 statements 会漏 screen；②Ren'Py 自动编译的 `.rpyc` 是安装产物，`uninstall` 必须和 `.rpy` 一起清；③发布决策要同时写进路线表和门禁清单，否则文档会互相矛盾。

### BX 阶段（1.0.0，已完成）

- **动机**：0.84 把最后一个功能缺口（Ren'Py screen 文本）补齐，五个引擎都有 L4 证据；1.0 不再加功能，而是把版本、文档、便携包与发布页收口成可下载的稳定版。
- [x] 版本与文档：`package.json` 升 1.0.0；`CHANGELOG.md` 记录首个 annotated tag；`docs/architecture.md` / `docs/dev/ENGINE-STRATEGY.md` 的 1.0 行标为已交付；`README.md` / `docs/manual-acceptance.md` 关闭 Kirikiri 启动画面手工验收项。
- [x] 全量测试：`npm test` 963 pass / 0 fail。
- [x] 便携包：`node tools/portable.mjs` 构建 `dist/yakusha-1.0.0-win-x64`（167 个 payload 文件 / 307,967,151 字节），`--verify` 通过；`tools/gui-acceptance.mjs --exe` 五链真机通过。
- [x] 发布：`yakusha-1.0.0-win-x64.zip` + `SHA256SUMS`，tag `v1.0.0`，GitHub Releases（不签名）。
- **限制**：首次运行可能触发 SmartScreen；便携包约 300 MB；发布包不包含游戏或译文。
- **教训**：①1.0 的“完成”是证据台账、便携包、发布页三者同时闭环，不能只看 `npm test`；②发布脚本要先把版本号单点改好，再构建，避免 `build-info.json` 与包内 `package.json` 版本不一致；③发布说明必须把未签名与 SHA-256 校验边界写在下载入口同一页。

### CA 阶段（1.0.1，已完成）

- **动机**：1.0.0 发布后，用户双击 `Yakusha.exe`，SmartScreen 确认后 GUI 没有启动。本机复现为 Electron 37.2.3 立即退出，退出码 `0x80000003`（`STATUS_BREAKPOINT`）；`--no-sandbox` 可正常打开 GUI，`--disable-gpu`、`--disable-gpu-sandbox`、`--in-process-gpu`、`--use-angle=swiftshader` 等都没有效果。不是 yakusha 业务代码的问题，但用户看到的是「双击没反应」。
- [x] `tools/launcher/launcher.c`：原生 Win32 GUI 启动器，无控制台、无运行时依赖；清除继承的 `ELECTRON_RUN_AS_NODE`；先以默认沙箱启动同目录 `yakusha-runtime.exe`，等可见主窗口或进程退出（15 秒超时），只在退出码为 `0x80000003` / `0xC0000005` 时重试一次 `--no-sandbox`；普通退出和应用错误不降级；透传命令行参数。
- [x] `tools/build-launcher.mjs`：用 llvm-mingw 的 `x86_64-w64-mingw32-clang.exe -O2 -mwindows` 编译，校验输出 PE Subsystem=2；产物 `tools/launcher/prebuilt/yakusha-launcher.exe` 68,096 字节，sha256 `f3c3b5d2e7eadf139582ea4e7e28f166c49d2d9017e4bde4f658cc47a692a84a`。
- [x] `tools/portable-lib.mjs` / `tools/portable.mjs`：便携包布局改为 `Yakusha.exe`（launcher）+ `yakusha-runtime.exe`（electron.exe 改名）；新增 `--launcher <exe>`；`build-info.json` 记 `executable` / `runtime` / `launcher`；`--verify` 同时校验两者 PE Subsystem=2 与全量 SHA-256。
- [x] 测试：`test/portable.test.js` 9 tests / 9 pass（含拒绝 console-subsystem launcher）；全量 `npm test` 964 pass / 0 fail。
- [x] 构建与验收：`dist/yakusha-1.0.1-win-x64` 168 个 payload 文件 / 308,035,528 字节，`--verify` 通过；`tools/gui-acceptance.mjs --exe` 五链全部通过；另在构建目录无参数启动 `Yakusha.exe`，launcher 退出码 0、`yakusha-runtime` 主窗口标题为 `yakusha`。
- **限制**：回退只覆盖已知的两个 Chromium 沙箱启动崩溃码；`--no-sandbox` 会降低进程隔离，只作为兼容回退；便携包仍是目录而非单文件自解压 exe，约 294 MiB；仍未签名，首次运行仍可能有 SmartScreen 提示。
- **教训**：①Electron 沙箱启动失败可能没有任何 stderr，只留下 `0x80000003` 退出码，必须有 native launcher 做进程级判断；②启动器要先保留默认沙箱，不能为了省事默认加 `--no-sandbox`；③便携包文件名从 Electron 改成 runtime 后，`build-info` 与 `--verify` 必须同步记录两个 PE，否则「双击可用」无法复现。

### CB 阶段（1.1.0，已完成）

- **动机**：用户拖入 NW.js 封装的游戏时只会拖到 `Game.exe`，旧 GUI 直接把文件路径当项目目录交给 scan，报 `E_NOT_PROJECT`；同时项目卡只显示 scan 规范化的 `www` 资源根，用户看不出自己选的到底是哪个目录。1.1.0 把「用户选了什么」与「项目根是什么」分开，并让 exe 拖入自动落到所在目录。
- [x] `gui/main.js` 新增 `gui:resolve-input` IPC：`fs.statSync` 只读元数据；普通文件返回 `path.dirname(input)`、目录原样返回、缺失路径显式标 `missing`；`gui/preload.js` 暴露 `resolveInput`。
- [x] `gui/renderer/`：项目卡新增 `#project-input` 行（`Selected file/folder/path:`）与 `Project root:` 行；`recent.js` 同时保存 `input` 与 `scan`，点回最近项目仍按原始输入重扫；拖放与目录选择共用 `setProjectInput` / `showProjectRoot`，拖入 exe 自动 scan 其父目录。
- [x] 测试：`test/gui-renderer.test.js` 25 条（新增 exe 拖入 + 最近项目重扫）、`test/gui-main.test.js` 22 条（`gui:resolve-input` 文件/目录/缺失）、`test/gui-preload.test.js` 12 条（通道转发）；全量 `npm test` 967 pass / 0 fail。
- [x] 真机：`tools/gui-acceptance.mjs --only mz` 在 Electron 真窗跑通 scan → extract → translate → verify → install → uninstall → doctor，项目卡显示 `Selected folder:` / `Project root:` 两行（2026-11-15 截图）；真实 `Game.exe` 经 `window.yakusha.resolveInput` 返回其父目录。
- **限制**：`Selected …` 行仍按单行省略显示，超长路径靠悬停 title 看全；exe 只取所在目录，不解析 exe 命令行参数或启动器特殊布局。
- **教训**：①「项目根」是 scan 的规范化结果，不能拿来代替用户的输入；两者都存进 recent，重扫才不会丢上下文；②拖放 API 给的是文件而不是目录时，先 stat 再决定 scan 目标，不要把修复藏在渲染层的字符串判断里；③界面新增一行会改变底部固定按钮的点击坐标，真机 CDP 走查必须重跑而不是只信 stub-DOM。

### CC 阶段（1.2.0，已完成）

- **动机**：用户指出 GUI 目前无法配置 provider / model / baseUrl；0.72 的侧栏 + 三阶段工作台在真实窗口里仍是一组纵向卡片，配置入口也不存在。1.2 把界面收成 Calm Workbench（224px 深色导航 + 项目卡 + Prepare / Translate / Deliver 三阶段带 + Current task + Project health），并把 provider / model / base URL 表单直接接到既有 `config` 命令。
- [x] `gui/renderer/index.html` / `style.css`：Calm Workbench 骨架与设计 token；侧栏固定 224px，主区按项目卡、阶段带、Current task、Last run / Project health、Dictionary / Import / Settings / Run log 排列；1080px / 900px / 640px 三档响应式与 focus-visible 3px 保留。
- [x] `gui/renderer/renderer.js`：阶段带按 `ui.scanned` / `ui.verified` / `ui.installed` 显示 Done / Now / Later，主按钮随状态推进；Settings 的 `config-load` / `config-save` / `config-clear` 走 `config list/set/unset`，保存后回填并隐藏 service banner，清除后恢复未配置提示；Translate / Verify 的 `E_CONFIG` 仍打开 service banner。
- [x] `test/gui-renderer.test.js`：30 条（新增阶段带 2 条、config 保存/清除/加载/E_CONFIG 4 条）；`node --test test/gui-renderer.test.js` 30/30 pass，全量 `npm test` 972 pass / 0 fail。
- [x] 真机：`node tools/gui-acceptance.mjs --only mz --timeout 60000` 通过——scan 32 / extract 32 / translate 32 / verify 0 errors、20 warnings / install / uninstall removed+restored / doctor not-installed；阶段带初始 `Now/Later/Later`、扫描后 `Done/Now/Later`；Settings 保存 `demo-model` / `http://127.0.0.1:9/v1`、清除、恢复 mock 均通过。截图保存在 `.dsh-scratch/gui-acceptance-*/screenshots/`（overview.png、settings-saved.png、mz-scan.png）。
- **限制**：Settings 表单只处理 provider / model / base URL；API key 仍走「记住密钥」的 safeStorage 路径。`Clear service` 后 `config list` 的 baseUrl 可能显示内置默认值，但表单与摘要按未配置状态显示，符合现有 `config` 语义。
- **教训**：① GUI 的配置问题不能只补一个 select，必须把 `config list/set/unset` 的逐项状态、空值语义和 `E_CONFIG` 提示一起接到界面上；② 真窗走查的 `scrollIntoView` 会被 CSS `scroll-behavior: smooth` 拖慢，点击前必须用 instant 滚动并断言目标矩形，否则会点空。③ 阶段带和主按钮必须由同一份 ui 状态驱动，避免「Prepare 显示 NEXT、Translate 显示 NOW」这类自相矛盾。

### CD 阶段（1.3.0，已完成）

- **动机**：用户在 1.2 的真机界面之后继续要求：① provider / API 格式 / model 可配置并能查询模型列表；② 左侧一级导航分成 Overview / Workflow / Dictionary / Settings 四个页面；③ 左栏分成 Workspace 与 Recent games 两层并可收起；④ 底部日志区显示当前程序日志；⑤ Settings 分成 Service / Credentials / Translation / Glossary 标签页；⑥ RGSS 项目卡提供 `Launch original` / `Launch translated` 双启动。1.2 的 Settings 表单只有 provider / model / baseUrl，所有功能仍堆在一个滚动页面里。
- [x] `gui/renderer/index.html` / `style.css` / `renderer.js`：四页工作台骨架；`.rail` 分 Workspace 与 Recent games，`rail-toggle` 收成 76px 并把状态写入 `localStorage`（`yakusha.rail.collapsed`）；Settings 四个标签页；底部 Log 抽屉；项目卡 `.project-aside` 放引擎徽标与 `launch-run` / `launch-original` / `launch-translated` 三个按钮。
- [x] `config` / provider：`config` 增加 `apiFormat`（`chat-completions` 默认 / `responses`），`translate` 增加 `--api-format` 与 `YAKUSHA_API_FORMAT`；`src/pipeline/provider.js` 支持 Responses API 与 `listModels()`；`gui/main.js` 新增 `gui:list-models`（复用 safeStorage 密钥），`gui/preload.js` 暴露 `listModels`。
- [x] 测试：`test/gui-renderer.test.js` 39 条（新增 rail、双启动、tabs、config、log）；`test/provider-api.test.js` 8 条 wire-format；`test/config.test.js` 覆盖 apiFormat；全量 `npm test` **996 pass / 0 fail**。
- [x] 真机：`node tools/gui-acceptance.mjs --only mz --timeout 90000` 通过（scan 32 / extract 32 / translate 32 / verify 0 errors 20 warnings / install / uninstall removed+restored / doctor not-installed）；`summary.rail = {width:"76px 1091px", icon:"»"}`；截图 `rail-collapsed.png`、`mz-project.png`、`settings-saved.png`、`log-dock.png` 保存在 `.dsh-scratch/gui-acceptance-*/screenshots/`。
- **限制**：`Fetch models` 的真实端点需要已存密钥；mock 只返回 `[mock]`；`apiFormat` 只支持 chat-completions / responses；`Launch translated` 目前只对 RGSS 注入器有意义。
- **教训**：① Settings 表单必须区分「未配置」与「内置默认」，否则 `Clear service` 后会把默认 baseUrl 当成用户配置；② 侧栏收起状态要写 localStorage，否则每次刷新都会弹回 224px；③ 真机走查要同时断言布局（rail 宽度）与交互（按钮/标签页），只看 DOM id 不能证明界面可用。

### CE 阶段（1.3.1，已完成）

- **动机**：1.3.0 交付后用户报告拖入目录或游戏 exe 时中间提示一直闪烁，松开鼠标无法 drop。检查发现 drop overlay 覆盖整个窗口且没有 `pointer-events: none`，拖拽过程中 overlay 自己成为指针下的目标，`dragleave` 又把 `body.dragging` 移除，形成 enter/leave 循环，最终 `drop` 不送达页面。
- [x] `gui/renderer/style.css`：`.drop-overlay` 加 `pointer-events: none`，遮罩只负责视觉。
- [x] `gui/renderer/renderer.js`：`dragDepth` 计数嵌套 dragenter/dragleave；dragover 设 `dropEffect = "copy"`；drop 内 `pathForFile` 包 try/catch，失败回退 `text/uri-list` / `text/plain` 的 `file://` 路径；无路径时 toast 明确提示。
- [x] `gui/renderer/index.html`：遮罩文案改为 `Drop a game folder or game exe`，与 1.1.0 行为一致。
- [x] 测试：`test/gui-renderer.test.js` 新增嵌套 dragenter 与 URI fallback 两条，41 条全绿；全量 `npm test` **998 pass / 0 fail**。
- [x] 复现：CDP `Input.dispatchDragEvent` 修复前只触发 dragenter/dragover、无 drop；修复后 drop 触发，`dataTransfer.files[0]` 经 `pathForFile` 得到路径并完成 scan。
- [x] 原生 OLE 验证：用 WinForms `DoDragDrop` 辅助窗口（`CF_HDROP`）对便携包做真实 OLE 拖拽，目录与 game exe 各一次，均返回 `effect=Copy` 并导入项目、完成 scan；该探针不是 CDP 合成事件。
- **限制**：原生 OLE 探针已覆盖目录与 exe 两条路径，仍建议在用户自己的 Explorer 里抽验一次。
- **教训**：① 全屏遮罩必须默认 `pointer-events: none`，否则它会抢走 drop 目标；② dragenter/dragleave 在子元素间成对出现，不能用一个 dragleave 直接清状态；③ `webUtils.getPathForFile` 正常时也要留 URI 回退，失败不能静默。

### CF 阶段（1.4.0，已完成）

- **动机**：用户要求「给GUI添加i18n，基础先提供英文和中文」。1.3.1 的界面文案全部硬编码英文，中文用户无法切换；需要在不改 CLI 输出、字典内容与游戏文件的前提下，让界面具备可扩展的语言层。
- [x] `gui/renderer/i18n.js`：classic script 暴露 `YAKUSHA_I18N`，en / zh 各 319 个键且键集合一致；`normalize` 识别 zh 前缀，`detect` 先读 `localStorage["yakusha.lang"]`、再读 `navigator.language`、默认 en；`t()` 支持 `{name}` 插值与 en→key 回退；`apply()` 处理 `data-i18n` / `data-i18n-title` / `data-i18n-aria-label` / `data-i18n-placeholder`；`setLanguage` 通知监听者，`onChange` 供渲染层刷新。
- [x] `gui/renderer/index.html` / `style.css`：全部静态文案加 data-i18n；Settings 页头加 `#ui-language`（English / 中文）；脚本顺序改为 `i18n.js → delivery.js → recent.js → renderer.js`；`.settings-tools` 与 `.language-picker` 样式适配桌面与窄屏。
- [x] `gui/renderer/renderer.js`：删除 `COMMAND_LABELS`，改用 `commandLabel()` 与 `t()` 覆盖 toast、项目路径、任务卡、阶段带、服务摘要、模型状态、日志摘要、交付卡、拖放提示等全部动态文案；`setUiLanguage()` 负责切换、`apply(document)`、更新 `<html lang>`、写 `localStorage` 并调用 `refreshLanguageDependentUi()` 重绘依赖状态；`delivery.js` 五档交付文案增加 `titleKey` / `summaryKey` / `cautionKey`。
- [x] 测试：`test/gui-i18n.test.js` 5 条（en/zh 键一致且非空、HTML 静态 data-i18n 全覆盖、t 插值与回退、detect 优先级、apply 四类属性）；`test/gui-renderer.test.js` 增加语言切换用例后共 42 条。全量 `npm test` **1004 pass / 0 fail**。
- [x] 真机：`node tools/gui-acceptance.mjs --only mz --timeout 120000` 通过；`detectedLanguage: "zh"`（本机中文系统默认），切到中文后导航显示「总览」、阶段带显示「完成|当前|稍后」，截图 `language-zh.png`；其余 scan 32 / extract 32 / translate 32 / verify 0 errors 20 warnings / install / uninstall removed+restored / doctor not-installed 全通过。
- **限制**：只提供 en / zh 两种语言；日志抽屉里的原始 JSONL 事件与字典条目内容不翻译（它们是数据不是界面文案）；没有 RTL 语言支持。
- **教训**：① 默认语言必须由 detect 明确决定（本机中文 Windows 首次启动就是中文），测试 harness 没有 `navigator`，必须显式回退 en，否则旧英文断言会随机失败；② 真机验收必须先固定语言再读期望文案，否则同一份脚本在不同系统语言下结论不同；③ en / zh 键集合一致性与 HTML 静态键覆盖要各有一条测试，否则新增界面文案很容易只写一种语言。

### CG 阶段（1.4.1，已完成）

- **动机**：用户「先修复Blockers，然后ABC三套方案是否可以给出渲染图？」。桌面应用体验评审给出 P0/P1 Blockers：折叠 rail 图标没有可访问名称、阶段带把 scan 当成 Prepare 完成、Overview 有两个主 CTA、Settings 保存按钮首屏被截断、Log 浮层遮挡 Workflow、深色 rail 焦点对比不足。先把这些无障碍与状态真实性问题修掉，三套视觉方案才有可靠基线。
- [x] 无障碍：四个 rail 导航按钮补 `aria-label` 与 `data-i18n-aria-label`；`#rail-toggle` 动态维护 `aria-label` / `aria-expanded`；Settings tabs 改为 `role=tablist/tab/tabpanel` + `aria-selected` + `aria-controls` + `tabindex`，左右方向键切换；日志 `#log-dock` 改为 `role=dialog aria-modal=true`，新增 `#log-backdrop`，打开焦点到 `#log-close`、Tab 焦点循环、Escape/背景关闭并还原焦点，`body.log-open` 锁定页面滚动。
- [x] 阶段真实推进：`prepareState = ui.scanned && ui.extracted ? "done" : "current"`，`translateState = ui.verified ? "done" : ui.extracted ? "current" : "next"`，`deliverState = ui.installed ? "done" : ui.verified ? "current" : "next"`。scan 后 `Now|Later|Later`，extract 后 `Done|Now|Later`；真机验收工具同步改断言并新增 extract 后断言。
- [x] 路径与 CTA 去重：`#project-line` 只显示状态（`project.state.scanning` / `project.state.ready` / dropHint），项目根只在 `#project-card-line` 用 ellipsis + title 显示；`#project-input` 仅在拖入 file 或选择路径与 scanRoot 不同时显示；Overview 的 topbar pick 按钮改为 quiet，仅 task-card 保留一个主 CTA。
- [x] 布局与视觉：`--faint` 从 #8b7f6d 提到 #756a59；rail 232→224px、1180 断点 212→204，与文档 token 一致；topbar 间距收到 16/32/14；`.project-line` 单行 ellipsis；`.settings-panel` 760→960；`.config-actions` 吸底 footer；日志从居中浮层改为右侧全高 560px 抽屉；rail focus 改 #9cc3ea；新增 `prefers-reduced-motion`。`renderConfigSummary` 去掉 `(source)` 调试串，英文摘要改为 `Provider: … · Format: … · Model: … · Base URL: …`。
- [x] 测试：`test/gui-renderer.test.js` IDS 增加 `log-backdrop`，project-line 断言改 `Ready to work` / `可以开始`，新增 project-card-line 路径断言、stage 两个阶段断言、config summary 断言；与 `gui-i18n` 合跑 47 条。全量 `npm test` **1004 pass / 0 fail**。
- [x] 真机：`node tools/gui-acceptance.mjs --only mz --timeout 120000` 通过；scan 32 / extract 32 / translate 32 / verify 0 errors 20 warnings / install / uninstall / doctor 全通过；stageBand scan `Now|Later|Later`、extract `Done|Now|Later`；Settings 保存栏完整可见；日志抽屉 46 行且不再遮挡工作流。
- **限制**：本轮只修 Blockers，不改信息架构、不改视觉方向；A/B/C 三套方案仍是静态渲染稿，尚未落代码；无新依赖、无 CLI/契约变化。
- **教训**：① 阶段状态必须按「用户可观察的产物」判定，不能拿上一个命令当完成条件；② 可访问名称、焦点环、dialog 焦点管理要在最便宜的骨架层做，越晚补越容易和布局改动互相牵制；③ 真机验收工具的断言也是产品语义的一部分，阶段语义一改就要同步更新，否则会出现「代码对了但验收红」。

### CH 阶段（1.5.0，已完成）

- **动机**：用户选定 COMPASS 视觉方案并要求「按这个方案进行开发」。1.4.1 的四页 rail 信息密度高，用户需要先看到「当前该做什么」，再按需进入完整 Workflow；因此把界面收成顶部三页导航 + 随页左栏 + 单步任务卡，同时保留 1.3/1.4 的所有命令、配置与双语通道。
- [x] `gui/renderer/index.html`：整页重写为 COMPASS 结构——72px 顶栏（brand、Workspace / Dictionary / Settings、项目 chip、Local、Log）、248px 随页左栏（项目卡 / Route ahead / Collections / Settings 分区）、Workspace 单步任务卡 + Route ahead 三卡 + Project Compass / Last run / Why this step / Need a hand、完整 Workflow 命令页、Dictionary 统计/搜索/筛选/表格/详情、Settings 左表单右状态卡；旧 `config-*` / `key-*` / `dict-*` / `stage-*` / `log-*` ID 全部保留。
- [x] `gui/renderer/style.css`：按 COMPASS token 重写（暖灰绿背景、teal 深栏、clay 主 CTA、18px 卡片、40px 表格行）；顶栏 248px / 1fr / auto，随页左栏 248px，折叠 76px；1280 / 1080 / 900 三档响应式；日志抽屉、toast、drop overlay 保留。
- [x] `gui/renderer/i18n.js`：新增 COMPASS 顶栏、Route ahead、Dictionary 统计/表格/详情、Settings 状态卡与帮助卡共 58 个键；en / zh 各 377 键且键集合一致。
- [x] `gui/renderer/renderer.js`：`showPage` 同步顶部导航 active 与随页左栏；`updateStages` 同步 route 卡与 rail 进度；Dictionary 增加 `dictionaryEntries` / 搜索 / 全部-待检查筛选 / 表格行 / 详情选择，保留旧 `dict-key` + `dict-text` + `dict-save` 待检查路径与 `dict-summary` 文案；Settings 增加 `setSettingsStatus` / `renderSettingsStatus` / `testConnection`，`config-test` / `settings-test` 用 `window.yakusha.listModels` 做真实只读探测并显示 Last checked / Round trip；`showPage` 结束时重置 `#workspace` 滚动。
- [x] 测试：`test/gui-renderer.test.js` IDS 增加 COMPASS 新元素与 `workspace`，42 条全绿；`test/gui-i18n.test.js` 5 条全绿；全量 `npm test` **1004 pass / 0 fail**。
- [x] 真机：`node tools/gui-acceptance.mjs --only mz --timeout 120000` 通过；scan 32 / extract 32 / translate 32 / verify 0 errors 20 warnings / install / uninstall removed+restored / doctor not-installed；四页切换、rail 折叠 76px、Settings 保存/清除/恢复、日志 46 行、语言切中文（工作区）全部通过；`summary.pageShots` 生成 overview / workflow / dictionary / settings 四张逐页截图。
- **限制**：顶部导航只有三页，Workflow 仍从 Workspace 的 Route ahead 进入；Dictionary 的批量导入/导出继续走既有 `export` / `import` 命令；Test connection 只做 `/models` 只读探测，不验证生成能力；无新依赖、无 CLI/契约变化。
- **教训**：① 顶部导航和侧栏上下文必须由同一个 `showPage` 驱动，否则隐藏页的旧 active 状态会残留；② 页面滚动容器是 `.workspace` 而不是 `.pages`，切换页面必须显式归零；③ 真机验收脚本点击隐藏元素会静默落空，必须先点可见的顶栏入口再点页内路由；④ 静态 HTML 一改，i18n 键集合和 ID 白名单必须同步，否则测试会在最便宜的地方红。

### CI 阶段（1.6.0，已完成）

- **动机**：用户选定「翻译质量工作台」并继续推进。1.5 的 Dictionary 只能查看、不能逐条审校，Glossary 仍是占位页，Test connection 只列模型；质量闭环缺少「看问题 → 改译文 → 应用术语」的入口。
- [x] Dictionary：统计改为 All / Needs review / Translated / Flagged 四格，支持全条目搜索与四个筛选；表格显示 source / target / context / status，行可选中并批量清空译文；verify 的 problems 会标到对应条目上，新 scan 清除上一项目的标记。
- [x] Verify 问题面板：Dictionary 页汇总 errors / warnings，问题行按 error 优先排序，点击一行选中对应词条；warnings-only 也可从 Workflow 手动进入 Dictionary 查看。
- [x] Glossary 真页：读写项目文件 `yakusha/glossary.json`（格式 `yakusha/glossary/1`），支持重新加载、保存、导入、导出（走原生文件对话框）、从词典挖词，以及按 `translate --glossary --glossary-only` 应用精确匹配（可选覆盖已有译文）。
- [x] Settings：Test connection 通过 `gui:test-provider` 发一次极小的生成请求并显示模型回复与 round trip，Fetch models 仍是只读的 `/models` 列表；新增 `gui:pick-file`（pickOpenFile / pickSaveFile），导入策略在页内选择（仅空条目 / 覆盖）。
- [x] 接口与测试：preload 25 个 API、主进程 19 个 IPC channel；`test/gui-preload.test.js` 14 条、`test/gui-renderer.test.js` 46 条、`test/gui-main.test.js` 29 条、`test/gui-glossary.test.js` 6 条；全量 `npm test` **1022 pass / 0 fail**。
- [x] 真机：`node tools/gui-acceptance.mjs --only mz --timeout 120000` 通过；MZ 链 scan 32 / extract 32 / translate 32 / verify 0 errors 20 warnings / install / uninstall removed+restored / doctor；quality 检查读到 Dictionary 32 条、详情可编辑、Verify 20 个问题可跳转、Glossary 1 terms 保存成功、Test connection 有回复。
- **限制**：Glossary 只支持单项目文件与精确匹配，不做跨项目共享；Dictionary 的 Flagged 由 verify 结果驱动，不是人工标记；导入只支持 JSON 词表，不支持表格文件；无新依赖、无 CLI/契约变化。
- **教训**：① 质量闭环要按「问题 → 词条 → 编辑 → 术语」的真实路径验收，单看页面截图不够；② 坐标点击在 toast/滚动后会静默落空，验收脚本对页内控件改用 `element.click()`，只对需要真实鼠标路径的入口保留坐标点击；③ 路径、空状态和 mock 状态卡都要在真机上核对，绝对路径与 Not configured 都是最容易漏的收尾问题。

### P0 翻译质量工作台（2026-12-18，未发布）

- 字典每页 100 条，校验结果每页 50 条。按级别和类型筛选后可跨页定位。编辑后保留上次结果，提示重新校验。
- 全选限定本页。清空需二次确认，提交前核对目标译文，发现变化则整批拒绝。人工标记与通过审校复用批量保存通道，核心字典支持可选 review 字段，见 [architecture](../architecture.md)。
- 最近项目复制、JSON / CSV / TSV 导入共用合并规则。默认保留本项目已有译法，保存或应用才写入本项目。使用说明见 [gui](../gui.md)。
- 验证通过：全量 1,029 项测试，Electron 五引擎样例与 mock 翻译链路，另跑 `node tools/gui-acceptance.mjs --quality-only` 验证 40,002 条字典共 401 页，最后一页清空两条并核对其余译文。修正原五引擎脚本在英文界面断言 RGSS 中文提示的问题。
- 边界：分页限制 DOM 数量，字典仍整份读写。批量清空没有撤销历史，跨项目复制不自动同步。未打包发布。

### 玩家版界面预览（2026-12-18，未发布）

- `gui/renderer/player.js` 在既有命令之上组织首页、游戏库、服务选择、确认与任务展示。样式和原创风景插画分别在 `player.css` 与 `valley.svg`。操作说明见 [GUI](../gui.md)。
- `gui/project-state.js` 按引擎查询安装状态，玩家入口自动提取前检查字典可读性。单条试译使用临时字典和现有翻译管线。手动操作页和 P0 词典继续可用。
- 全量 1,031 项通过。桌面验收脚本增加 `--player-only`，使用回环模拟服务和隔离样例。使用 `--quality-only` 测四万条字典，不带这两个参数时走五引擎安装和移除。验收不包含商业游戏实际启动、外部收费模型和真实账单。
- 限制：费用为启发式估算，条数上限独立生效。暂停为协作取消和增量继续。主题、收藏、封面和最近游玩记录仅在当前用户配置中，封面受浏览器存储容量限制。

## 7. 已知限制

1. 只处理 `data/` 里的文本；插件 `js/plugins/*.js` 里硬编码的 UI 文案不动。
2. 图片里的文字不处理。
3. MV 的 `.rpgmvp` 加密图不影响文本，但 MV 若用了别的数据混淆方案可能解不出（会报 `undecodable`）。
4. **MZ/MV 不会横向自动换行**：`Window_Base.flushTextState` 把整行一次性 `drawText`，
   超宽即裁，只有纵向 `needsNewPage` 分页。默认靠 prompt 约束，硬保证加 `--max-length`。
5. 老 MV（2019/2020 的 nw.js）不吃 `--remote-debugging-port`，MV 的运行时取证不能靠 CDP。
6. 有些 MV 游戏把说话人写成 `\N<名字>`（插件自定义标记，非 RPG Maker 转义码），译文必须原样保留。
7. 不支持 Unity / Godot 等其它引擎。**XP / VX / VX Ace（RGSS）从 0.12 起支持，0.18 起有
   inject 交付层**：`install --native` 只写 `<game>/yakusha/native/`，不改游戏文件；不带
   `--native` 报 `E_USAGE` 并给出完整命令。**Kirikiri（KAG / XP3）从 0.13 起支持，0.74 起有
   patch 交付层**：`capabilities.runtime` 是 `"patch"`，`install` 写 `data/patch.xp3`
   与 `yakusha/krkr-patch.json`，`uninstall` 只删这两个文件；游戏自己的 `data.xp3` 不改。
   只支持标准未加密 XP3，只写 `.ks`，krkr2 / krkrz 的加密变体不碰（§6 的 0.74 段、§8.1 #10）。Ren'Py 从 0.11 起支持 `game/` 里的脚本文本
   （`.rpy` / `.rpyc`）：0.84 起 `.rpyc` 的 screen AST 会读 `text` / `textbutton` / `label` 与插件
   显式 `_()` 文本；`example:` 演示块里的台词、运行时拼接或自绘的文本仍取不到，`.rpyc` 里
   结构上不可达的字符串不计入。图片文字需要 OCR，不在文本面内。
8. `verify` 只看字典里的结构性问题（回显 / 转义码 / 占位符 / 换行 / 宽度 / 假名残留 /
   繁体字混入 / 说话人名漏译），看不出风格、语义是否贴切；那部分仍需人工抽读。
9. `verify` 的 width 档只在显式传 `--max-length` 时才有意义——不传就不知道窗口宽度该是多少。
   实测 4 款跑完全量翻译的游戏**没有一行超宽**（第 6 节），所以这条**故意不自动推断**：
   MV 的 `System.json` 没有 `advanced` 字段，自动推断会得到 `NaN`；而 MZ 上按
   `screenWidth` 推出的预算会把本来放得下的行也折掉（MZ-C会折 1,700 行）。
10. `terms` 只挖「名字字段里有的东西」。纯 UI 词（攻击/防御/回合）、技能描述里的
    术语、正文里的地名，只要没进过数据库 name 字段就不会被挖出来。这是有意的：
    没有名字字段当锚点，任意中文串的统计没有可判定的正确答案。
11. `terms` 的判定是「正文主流译法」，不是「正确译法」。实测报出的 7 条里，有几条属于
    **语义变化**而不是算法碎片（同一原文在不同上下文被译成两种都讲得通的近义词，
    主流占比 55%–100%）。这类条目要不要采纳得人看，
    所以 `terms --write` 只是**建议**，真正落盘需要人再跑一次 `--glossary-only --overwrite`。
12. `translate` 按**请求内字面出现**过滤术语表（实测每请求只剩 3–4 条、693 字降到 47 字），
    所以词表变大几乎不增加单请求开销。代价是**上下文相关的术语**（只在某个场景出现的词）
    不会出现在别的场景的请求里——词表表达的是"这个词固定这么翻"，这通常是想表达的语义。
    0.24 起术语表匹配改走 Aho-Corasick 索引（每次运行建一次、各请求复用），上万条词表的过滤本身不再是瓶颈，所以没有加条数上限。
13. `terms` 的 `--drift-only` + `--overwrite` 会**重写已有译文**。这是唯一一处
    工具会主动改动已经翻好的内容，务必先看一眼 `--dry-run` 的输出。
14. `verify` 的 `trad` 只做**单字符**层面的判断，不判断词组用法（`干`/`乾` 这类两语
    都合法的多目标字已在字表里排除）。它抓的是"模型偶发切到繁体"的那几十行，
    不是繁简风格的统一性；如果哪天要保证全篇都是简体，得另做一套字频/词表判定。
15. `verify` 的 `speaker` 只认 `\N<名字>` 这一种形态（MV 某姓名窗插件的写法），且要求该游戏**至少把这个名字翻过一次**才会报「留日文」。
    全程刻意保留日文名的作品不会被报——这是有意的取舍，否则每个日式名字都会刷警告。
    名字放在别处（独立窗口参数、JSON 配置、插件参数里的 UI 词典）的插件，整套工具都看不到。
16. `speaker` 的房规**来自这份字典自己的统计**，它只会把写法统一到本作已经在用的那一种，
    不判断哪个译名更好。所以「全作只用了一种错误译名」的情况它改不出来——那需要人改一条
    字典条目（或 `--names` 给一份映射），再跑一次就能把其余统一过去。
17. `speaker --include-drift` 会**重写已有的中文译文**（实测把 38 条「写法 A」改成「写法 B」）。
    这是除 `terms --drift-only --overwrite` 之外第二处会主动改动已翻内容的入口，
    跑之前先看 `--dry-run` 的输出。
18. `verify --write-report` 写的是**生成那一刻的快照**，之后改字典不会自动更新，
    要重新跑一次；`speaker --write-names` 只列 `verify` 报 error 的那些名字
    （本作别处翻过、能机械修的不在里面），所以模板是空的**不代表名字全都对**，
    只代表没有会被拦下的问题。
19. 装后被改过时，卸载会**保留** `js/plugins.js.yakusha-backup`（它仍是装之前的那份原文）。
    工具不会自动删它：确认改动都没问题后，你可以手动删掉，或者留着当对照。
    如果这份文件以后又被改回「除自己那条以外与备份一致」，下次卸载会照常逐字节还原。
    另外，如果备份是在「已经装过、当时却没有备份」的状态下拍的（备份里含自己那一条），
    卸载同样只摘条目、不还原，避免把条目写回去；这种备份得手动删。
20. `doctor` 只诊断不修：不改字典、不重装插件、不碰游戏文件。`sync` 能发现「字典里的 key 在
    新 `data/` 里不存在」，但发现不了「游戏新增了台词」——后者要看 `extract` 报的 new 计数，
    而 `doctor` 本身不抽文本。
21. **RGSS 注入器只在 32 位 Windows 上工作**：RGSS 运行时没有 64 位版本，注入器与两个 DLL 都按 `i686-pc-windows-gnullvm` 构建；`libunwind.dll` 是 gnullvm 动态链接的附带依赖，必须和 hook DLL 放在同一目录。
22. **注入器与 DLL 未签名**：Windows 可能弹 SmartScreen / 杀软误报，尤其是 `CreateRemoteThread` 这一段行为。0.18 的完整性机制是 SHA-256 manifest（安装前逐文件校验），不解决代码签名与分发信誉（§8.1 #1）。
23. **RGSS 注入只在单款 VX Ace 游戏（RGSS300.dll）上验收过**：XP / VX（RGSS1 / RGSS2）未测，RGSS301 只是同族已知；遇到老版本先 `scan` 确认再 `install --native`。
24. **只翻 `load_data` 返回对象可达的字符串**：脚本里硬编码的字面量（直接写在 `.rb` 里的字符串）不翻；`Vocab` 兜底也只是常见 UI 词。
25. **已被可执行保护壳/加壳的游戏不在支持范围**：本机 Enigma 样本未尝试注入；这类游戏可能让 `CreateProcessW(CREATE_SUSPENDED)` 或 `LoadLibraryW` 失败并报 `E_EXE`。

## 8. 下一步（backlog，按优先级）

1. ~~push 到 GitHub~~ —— **0.9.0 已完成**：仓库已发布，CI 在 Node 22 / 24 上全绿。
2. ~~0.10.0 契约设计~~ —— **已完成（只有文档）**：五篇设计稿已冻结并互相链接
   （[json-contract](../json-contract.md) / [engines](../engines.md) / [config](../config.md) /
   [export-format](../export-format.md) / [platforms](../platforms.md)）。
   关键取舍：扁平信封 + `outcome` + 退出码 0/1/2；`detect` 改判别式；
   不做项目级配置、密钥不落盘；launch 只认根目录唯一 `.exe`；Windows-only；
   契约测试平铺（`npm test` 不收子目录）。
3. ~~**0.10.0 实现**~~ —— **已完成**：WP1（信封、严格参数、版本单一真源、CI）、
   WP2（适配器、registry、detect、门面）、WP3（用户级 config）、WP4（JSON export）、
   WP5（launch、attach 桩）与 WP6（文档与 0.10.0）全部落地，`npm test` 346 条全绿。
4. ~~**0.10.0 平台与 CI**~~ —— **已完成**：workflow 改 `windows-latest`（Node 22/24，删 ubuntu）；
   加 `.gitattributes`（`* text=auto eol=lf`）；版本号升 0.10.0 时同步了插件模板与测试。
5. ~~**0.10.x 引擎拆缝（refactor/engine-seams）**~~ —— **已完成**：新增 `src/engines/profile.js`
   （`rmProfile`：prompt / grammar / validate / verify 四组引擎事实）与 `src/core/extract.js` 的
   `rmFilePlan`；translate / verify / wrap / doctor 全部改为从 `options.profile` 读引擎判据，
   缺省回退与原实现逐字节一致；mz/mv adapter 挂 `profile` 字段，`rules` 三键契约未动。
   实测见 §6；这是 0.11 Ren'Py 的前置——接新引擎只需新 profile + plan，不再动 pipeline 主循环。
   0.11 的实践印证了这一条：`src/pipeline/` 与 `src/core/` 的主循环一行未改。0.12 在第三个
   家族（二进制 + 归档）上再次印证：主循环仍一行未改，唯一新长出来的是 `doctor` 的
   pending-delivery 分支（因为 `runtime: null` 是第一次出现）。
6. ~~**0.11.0 Ren'Py 前**：`docs/gui.md` 用户指南、`CHANGELOG.md`~~ —— **已完成**：0.11.0
   交付 Ren'Py（translation 档），`CHANGELOG.md` 与 `docs/gui.md` 已补，`docs/limitations.md`
   补了 `.rpyc` 反编译边界与 translation-file 投递的卸载语义，`docs/engines.md` 扩成三引擎
   契约（新增 §13.2 Ren'Py）。实测见 §6。
7. ~~可选：给 `translate` 的 glossary 加条数上限~~ —— **0.24.0 以索引解决，未加上限**：
   术语表匹配改成 Aho-Corasick 索引（`src/pipeline/glossary.js`），10,000 条词表配 40 行 batch
   从约 7.0 ms/请求降到约 0.10 ms/请求（构建约 2.1 ms），不再需要按条数截断。
8. ~~可选（0.10.x）：`verify --kind` 不校验取值~~ —— **0.19.0 已完成**：未知 kind 报 `E_USAGE` / 退出 2，
   白名单单一真源是 `src/pipeline/verify.js` 的 `VERIFY_KINDS`；合法列表与空 `--kind` 行为不变。
9. ~~给 `verify` 加 `--write-report <file>`，并把 `speaker` 的 `--names` 模板一起生成~~
   —— **0.7.0 已完成**（`--write-report` / `--write-names`，见第 3 节与第 6 节）。
10. 可选：把运行时取证脚本（CDP 解冻 / readPixels 回读 / 冻结后原子渲染）整理成
   `tools/` 下的取证工具，便于以后验收新游戏时复用。**注意：这类脚本会碰游戏进程，
   不建议随工具分发，只作开发期验证用。**
11. 可选：MV 老 nw 的运行时取证目前靠临时注入脚本，如果能找到不注入的办法（例如日志钩子）更好。
12. 可选：`terms` 目前只认数据库 name 字段；若以后要挖地名/技能术语，需要另找锚点
    （例如 `System.json` 的 `terms` 分组），且必须先解决「没有正确答案」的判定问题。
13. **RGSS / Kirikiri 交付层**（0.12 的欠账，0.13 把 Kirikiri 并了进来）：**RGSS 已于 0.18 交付**
    （原生注入器 + hook DLL，`install --native`，见 §3 K 阶段与 §6 的 0.18 段），不再停在 L1–L3。
    **Kirikiri 侧仍未定**：XP3 写回等路线定了再排——XP3 索引可重建但条目重组要重算
    adler-32。代价与「卸载要还原什么」见 §8.1 与 [engines.md](../engines.md) §7.7。

### 8.1 待用户拍板清单（先记下，不阻塞开发）

用户 2026-10-25 明确"先搁置、之后再讨论"的事项，遇到时不要自行决定：

| # | 事项 | 现在的默认做法（未拍板就一直这样） |
| --- | --- | --- |
| 1 | Windows 代码签名 | **0.10/0.11/0.12 都不做**（纯 JS，用户跑自己签名的 `node.exe`）。0.12 实际**也没有**交付原生组件（RGSS 交付层没做，§6 末尾）；**0.18 已交付未签名的注入器与两个 DLL**（完整性靠 SHA-256 manifest，见 §6 的 0.18 段），面向公开分发前仍需解决签名。不签名的四道拦截见 [ENGINE-STRATEGY.md](ENGINE-STRATEGY.md) §9.4。**2026-11-07 用户拍板：不签（暂不做 Windows 代码签名）。** |
| 2 | 原生组件托管渠道 | 暂按 GitHub Release + 仓库内 manifest（二进制不进仓库）。CDN 方案未定。**0.18 把预编译组件直接放进 npm 包**（`native/prebuilt/`，见 `package.json` 的 `files`）；GitHub Release / CDN 渠道仍未定，仓库内仍不放二进制（该目录已 gitignore，由 CI/本地构建）。**2026-11-07 用户拍板：原生组件随 npm 包分发，不走 GitHub Release / CDN。** |
| 3 | 原生组件安装命令名 | 暂记 `yakusha native install <engine>`，**属于新命令、要过契约评审**，不是既定事实。**0.18 实际用的是 `install --native`**（挂在现有 `install` 上，不新增命令）；这条算按「不新增命令」落地，但正式命名仍未拍板。2026-11-07 用户询问 `install` 与 `install --native` 的区别，命名仍未拍板；当前实现保持 `install --native`。 |
| 4 | RGSS 三版本验收基线 | 需要几款真实游戏才能算 L4 通过，未定。0.12 连交付层都还没有（`runtime: null`）；第 10 行的交付层路线已在 2026-10-27 拍板为原生注入器，**0.18 只在单款 VX Ace（RGSS300.dll）上验过**，XP / VX（RGSS1 / RGSS2）未测；验收基线仍未定。2026-11-07 已整理 DLsite 上 14 款已核实 XP/VX 候选（XP 6 款 / VX 8 款，均有体验版；推荐先各买 1 款），清单在仓库外验收目录，待用户选定购买后实测。 |
| 5 | 字典 v2 字段（`engine` / `locator`） | **已拍板并交付（0.17.0）**。2026-10-27 用户拍板「可以，现在就能加这两个字段」：`engine` 记条目来自哪个引擎（多游戏共用一份字典 / 导出后溯源时用），`locator` 记条目在游戏数据里的精确位置（事件 ID / 脚本行 / 归档条目，写回交付层按它定位）；两字段都是可选溯源元数据，`FORMAT` 仍是 `yakusha/1`，旧字典照读，不影响现有键值读写。实现见 §3 J 阶段。 |
| 6 | 非 ja→zh 语言 | **2026-11-07 用户拍板：要支持 en→zh；最终目标是源语言与目标语言都可选；测试矩阵只围绕 jp、en 两种源语言。** 具体版本未定；en→ja 仍不做。 |
| 7 | 目标用户与商业目标 | **2026-11-07 用户拍板：面向玩家（尤其中文玩家），预计使用面不大、主要是 agent 会用而不是开发者；优先 GUI，CLI 也要有基本支持；不考虑商用，在 GitHub 开源。** |
| 8 | README / architecture 旧卖点措辞 | 已在 WP6 按"四档交付说明实际影响"改掉；若用户希望保留更强的表述，回退点是本包 commit。 |
| 9 | `CHANGELOG.md` | **已补**（0.11.0 起有面向使用者的变更记录）。 |
| 10 | RGSS / Kirikiri 交付层：纯 JS 写回 vs 原生注入器 | **2026-10-27 用户授权安装 C/C++/Rust 工具链以解锁原生注入器路线的可行性评估**（此前 `cl`/`gcc`/`clang`/`rustc`/`cargo`/`ruby` 实测全不在 PATH，该路线连编译都做不了）。**2026-10-27 工具链已装**：Rust 1.99.1 stable-gnu 全局安装（`%USERPROFILE%\.cargo\bin`，已入用户 PATH；cargo build --release 实跑通过；GNU 自含 MinGW 只服务 Rust 自举，不能编任意 C；C/C++ 已由 llvm-mingw（msvcrt 变体 20261020，clang 23.1.4，便携 zip 免管理员，装在仓库外工具目录并已注册用户 PATH）补齐。**64 位与 32 位（RGSS 硬前提）的编译/注入探针均已实证，见下方探针段**）。路线最终选择 2026-10-27 拍板为原生注入器；**0.18 已交付 RGSS 交付层**（`install --native`），Kirikiri 当时仍停在 L1–L3、`install` / `uninstall` 报 `E_NOT_IMPLEMENTED`（0.74 已由 patch 覆盖归档补上，见本行末尾）。**2026-10-27 用户就第 10 行表态：确认该交付层面向 RGSS；RGSS 可以采用原生注入器路线**——RGSS 交付层据此按原生注入器推进（纯 JS 写回不再作为主路线，保留为历史备选记录）；Kirikiri 侧当时单列未跟进，**2026-11-12 已在 0.74 解决**——不重写 `data.xp3`，写引擎会按加载顺序覆盖上去的 `data/patch.xp3` + `yakusha/krkr-patch.json` 清单，`install` / `uninstall` / doctor 全部接通（见 §6 的 0.74 段）。**0.18 已交付 RGSS 注入器（`install --native`）。** |
| 11 | npm 打包范围（`package.json` 的 `files` 字段） | **2026-10-27 拍板：打包要包含 GUI**。`files` 已加 `gui`（README/LICENSE/package.json 本来就在）；`docs/` 用户未提及，按惯例不进 tarball（README 已把文档仓库链接作为入口）。变更见下一条目。原 0.16 实测：tarball 52 个文件、全部在 `bin/`+`src/`+根三件（package.json/README.md/LICENSE），**不含 `gui/` 也不含 `docs/`**；装出来的包能跑 CLI，但 `npx electron gui/main.js`（README:283）在 tarball 内容里不存在——维持现状则 npm 包是纯 CLI 包，带 GUI 需把 `gui/` 加进 `files`（决策仍归用户）。 |

**第 10 行的两条路线**（2026-10-27 已拍板走原生注入器；0.18 已按此落地，实现见 `src/engines/rgss/native.js` 与 `native/`；以下保留为决策时的代价对比）：

- **纯 JS 写回数据文档**：把译文塞回 Ruby Marshal 流，重写 `Data/*.rvdata2` 或整个 `.rgss3a`。读写器已经在仓库里（`marshal.js` 的 `marshal()`、`archive.js` 的 `writeArchive()`），**不需要任何原生组件**，也就绕开了代码签名、托管渠道、安装命令名这三条待定项。代价是**改盘**：安装要先备份被改的文档、卸载要逐字节还原（与 MZ/MV 的插件档同一类风险，但文件大得多，一份归档 644 MB）；而且改过的归档与「游戏未来更新」必然冲突。
- **原生注入器 + hook DLL**：运行时把译文喂给游戏进程，不改盘、卸载只需删注入器。代价是这条路线同时踩上 §8.1 的第 1/2/3 行（签名、托管、命令名），还要做崩溃隔离与版本矩阵；**Rust 工具链已于 2026-10-27 全局安装（1.99.1 stable-gnu，`%USERPROFILE%\.cargo\bin`，cargo build 实跑通过）**，这条路在当前机器上已具备编译条件；`cl` / `gcc` / `ruby` 仍不在 `PATH`；C/C++ 已由 llvm-mingw（clang 23.1.4）补齐，且探针证明注入器连第三方 crate 都不需要（裸 `extern "system"` FFI 即可）——Rust 与 C/C++ 写 hook DLL/注入器两条子路都可用。

  **注入器路线可行性探针（2026-10-27，仓库外完成，产物不进仓库）**：Rust `cdylib`
  （`crate-type = ["cdylib"]`、`#[no_mangle] pub extern "system"` 导出函数）
  在本机 cargo build --release 一次通过，产出 1.2 MB 的 `.dll`，导出符号存在，
  并被 PowerShell `Add-Type` + `DllImport` 成功调用（返回探针字符串）。即
  「Rust 产出可被宿主进程加载的 hook DLL」与「外部注入器进程」两半的编译前提都已实测成立；
  剩下的是工程量（windows-rs 的 OpenProcess/WriteProcessMemory/CreateRemoteThread、
  崩溃隔离、签名分发，见第 1/2/3 行）而不是能力缺口。
  **注入器半边探针（同日，仓库外完成）**：零依赖 Rust 注入器（裸 `extern "system"` 声明
  kernel32，不用任何 crates.io 依赖）对本会话自建的测试进程完整走通
  OpenProcess → VirtualAllocEx → WriteProcessMemory（DLL 路径）→ CreateRemoteThread(LoadLibraryW)
  → 远端线程返回模块句柄（DLL 确已加载）。至此原生注入器路线的**两半编译与运行前提都实测成立**：
  Rust 产 hook DLL（上一条）+ Rust 产注入器（本条）。该探针只针对自建测试进程与自家 DLL，
  产物不进仓库；真实游戏注入要处理的注入时机/反作弊/多版本矩阵属工程量，且第 1/2/3 行
  （签名、托管、命令名）在路线拍板前保持未定。
  **32 位半边探针（同日，仓库外完成）**：RGSS 游戏是 32 位进程，注入器路线必须能产出 32 位
  DLL 与 32 位注入器。`rustup target add i686-pc-windows-gnullvm` + llvm-mingw（msvcrt 变体
  20261020，clang 23.1.4，便携 zip 解压即用、免管理员，装在仓库外工具目录并已注册用户 PATH）
  一次链接通过；普通 `i686-pc-windows-gnu` 目标不可用——rustup 自带 self-contained 只有
  crt2.o/dllcrt2.o，缺整套 MinGW 导入库，`i686-w64-mingw32-gcc` 找不到。32 位三件套
  （cdylib DLL + sleeper + 注入器）全部 PE32（machine=0x14c），注入全链
  CreateRemoteThread(LoadLibraryW) 返回模块句柄 → **32 位半边实证成立**。打包注意：gnullvm
  产物动态依赖 `libunwind.dll`（llvm-mingw 自带，需随工具分发）；`-C link-arg=-static` 实测
  去不掉该依赖（Rust 自身 `-lunwind` 的解析顺序），彻底静态要换 GCC 系 i686 工具链，留待真开工再调。
  C/C++ 半边：clang 对 hello.c 的 32/64 位编译运行都通过（第 1 项授权的 C/C++ 工具链落地；
  cl/gcc/ruby 仍缺，不影响本路线）。

  **本机 RGSS 样本的事实（2026-10-27 实测，供注入器设计参考）**：唯一 RGSS 样本是 VX Ace——`Game.ini` 的
  `Library=System\RGSS300.dll`（另带 `RGSS301.dll`），两个 DLL 都是 32 位 PE（machine=0x14c），各导出 27 个
  `RGSS*` C API，其中含 `RGSSEval`（可在游戏自己的 Ruby VM 里求值）与 `RGSSGameMain` / `RGSSInitialize`；
  没有导出任何 `rb_*` Ruby 符号。含义：注入后不必逆 Ruby 符号表，**用 `RGSSEval` 在 VM 就绪后装入
  Ruby 侧的文本钩子**是一条可行子路线（时机=等 VM 起来后调，具体入口待设计）。样本归档 `Game.rgss3a` 644 MB，
  `Game.exe` 402 MB 且旁边有 `.enigma1` 保护文件——疑似加壳，**外部注入在这个样本上可能受限**，
  注入验收要准备干净样本或先验证壳的影响。

Kirikiri 的 XP3 写回两条路线都适用（改盘：重建索引重算 adler-32；注入：KAG 变量层），
但读写器只有读的一半（`xp3.js` 是只读的），等路线定了再排。0.13 没有为写回做任何铺垫。

**Unity 勘察补记（2026-10-27，只记事实，不开工）**：本机 61 款游戏里
27 款是 Unity（18 Mono / 9 IL2CPP；另有 1 款嵌套在子目录下，含嵌套口径 28），
0 款 NScripter。Mono ADV 普遍把整张对话表以
TextAsset 形式嵌在 `resources.assets` / `sharedassetsN.assets` 里，UTF-8 明文，但**每款
游戏的 schema 都不同**（说话人列的 CSV、`key=value` 的 UI 表、命令行混合表）；部分游戏
（`data.unity3d`）还要先过 UnityFS 包（LZ4/LZMA 解压）才能到 serialized-file 层。提取
（L1–L3）对 Mono + TextAsset 子集可行、纯 JS；**交付（L4）要写回 serialized 文件，与
本表第 10 行同属交付层路线问题（RGSS 已拍板走原生注入器，Unity 仍未定）**，且 Unity 的
每游戏 schema 差异远大于前四个引擎。
在路线拍板前不开 Unity 引擎工作包；字形表（font glyph atlas）在逐字节扫描时是高频误报，
真做时必须按对象表定位 TextAsset，不能裸扫字节。

**剩余 34 目录的引擎普查（同日补记，只记事实）**：除 RGSS 1、Kirikiri 6 外，其余
27 个目录没有已支持引擎的形状——nw.js 系 16（根级 `Game.exe`+`nw.dll` 6、项目体在
`www/` 下 9、整体嵌在 `data/` 子目录 1），RPG Developer Bakin 2（`GamePackages`+
`GameConfig.sbcf` / `data.rbpack`+`bakinengine.dll`），Tyrano 1（`*_tyrano_*.sav`），
自研封包 2（`.vfs`、`.fpk`），Unity 嵌套 1（`Game/` 子目录里 `HolyKnightRicca_Data`，
IL2CPP——顶层 `_Data` 扫描漏掉的一档，故 Unity 总数按含嵌套口径是 28），无引擎形状
的杂项 6（一个移植工作区、一个 Steam 壳、一个 `.pac` 封包根目录、其余 3 个无法从根
目录判型）。nw.js 系游戏里多款带 `ManualTransFile.json` / `Dictionaries` 等机翻残留，
说明「文本在根目录一个 JSON」的形状在本机相当常见；但它们内核是 nw.js（Chromium）
而非 RPG Maker，能否走 MZ/MV 的 `data/` 通道要真开工作包再验证。这只是普查记录，
不构成任何新引擎的开工承诺。

**勘误（同日晚，0.56 复查；本段把「启动器形状」误当成了「引擎形状」）**：用 `scan --json` 对全库 61 个目录重新实测对账：22 款可识别（mz 7 / mv 8 / rgss 1 / krkr 6）全部 scan 成功，其中 **mz 7 里的 6 款正是本段的「根级 `Game.exe`+`nw.dll`」**（`js/rmmz_core.js` 在根级），**mv 8 全部是「项目体在 `www/` 下」的形状**（`js/rpg_core.js` 在 `www/` 里，其中 1 款嵌在 `data/www/`）——也就是说上面「nw.js 系 16」里的 15 个本来就是已支持引擎（RPG Maker MZ/MV 本身就是 nw.js 应用），真正非 RM 的 nw.js 自研游戏只有 1 个（自定义 `www/js/game.js` 入口）。「能否走 MZ/MV 的 `data/` 通道要真开工作包再验证」的疑问就此关闭：它们本来就在这条通道上，不需要任何新工作包。教训：判型必须看引擎核心文件（`rpg_core.js` / `rmmz_core.js` / `data/` 形状），`nw.dll` 只证明启动器；形状粗分之后必须用 scan 实测对账才能下结论。krkr 三款 Hxv4 变换头维持干净报错不变（与 0.16 复核一致）。

## 9. 继续工作的方法

```bash
# 全部测试
npm test

# 看一款游戏有多少可译文本
node bin/yakusha.js scan "D:/H/Games/<game>"

# 建字典
node bin/yakusha.js extract "D:/H/Games/<game>"

# 翻译（需要 key，可用环境变量 YAKUSHA_API_KEY / YAKUSHA_MODEL / YAKUSHA_BASE_URL）
node bin/yakusha.js translate "D:/H/Games/<game>" --concurrency 4 --batch-size 40 --char-budget 6000

# 离线全套验证（不联网）
node bin/yakusha.js translate "D:/H/Games/<game>" --dry-run --limit 50
node bin/yakusha.js translate "D:/H/Games/<game>" --glossary-only

# 说话人名（先看再改）
node bin/yakusha.js verify  "D:/H/Games/<game>" --kind speaker
node bin/yakusha.js speaker "D:/H/Games/<game>" --dry-run
node bin/yakusha.js speaker "D:/H/Games/<game>"                    # 按本作自己的写法修
node bin/yakusha.js speaker "D:/H/Games/<game>" --names yakusha/names.json
node bin/yakusha.js speaker "D:/H/Games/<game>" --include-drift     # 连中文写法也统一

# 名字/术语一致性（先看再改）
node bin/yakusha.js terms "D:/H/Games/<game>" --status drift
node bin/yakusha.js terms "D:/H/Games/<game>" --drift-only --write yakusha/terms.json --dry-run
node bin/yakusha.js translate "D:/H/Games/<game>" --glossary yakusha/terms.json --glossary-only --overwrite

# 发布前自检（只读）
node bin/yakusha.js verify "D:/H/Games/<game>" --max-length 48
node bin/yakusha.js verify "D:/H/Games/<game>" --kind echo,codes,slots --json
node bin/yakusha.js verify "D:/H/Games/<game>" --kind trad,speaker   # 繁简混入 / 说话人名漏译
node bin/yakusha.js verify "D:/H/Games/<game>" --write-report yakusha/verify.md   # 全部问题落成 markdown

# 说话人名字模板（只列 verify 报 error、机械修复帮不上的）
node bin/yakusha.js speaker "D:/H/Games/<game>" --write-names yakusha/names.json
# 填好 value 后：
node bin/yakusha.js speaker "D:/H/Games/<game>" --names yakusha/names.json

# 装 / 卸
node bin/yakusha.js install   "D:/H/Games/<game>"
node bin/yakusha.js uninstall "D:/H/Games/<game>"

# 装完之后：游戏更新了、中文没了，先看它
node bin/yakusha.js doctor "D:/H/Games/<game>"
node bin/yakusha.js doctor "D:/H/Games/<game>" --json
```

### 分支与发布（trunk-based）

只有 `main` 一条长期分支，不建 `develop`，也不预先建 `release`。规则：

1. **`main` 常绿**：合并前 `npm test` 必须全绿；红了先修，不在红树上继续叠改动。
2. **工作分支当天合回**，命名 `feat/` / `fix/` / `docs/` / `chore/` + 主题
   （如 `feat/0.10-envelope`）。文档、注释这类零风险改动可以直接推 `main`。
3. **每个工作包开 self-PR**：CI 在 `push main` 与 `pull_request` 上都会跑；
   分支保护只要求 **status check 通过**，不要求人工 approve（单人无法 approve 自己的 PR）。
   合并方式固定 **squash**，保持 `main` 一条线。
4. **发布打 annotated tag**：`vX.Y.Z` 指向 `main` 上的提交；`CHANGELOG.md` 从 0.11.0 起要先写好再打 tag。
5. **紧急修复从 tag 切**：`fix/0.10.1` 修完合回 `main` 并打新 tag；只有 `main` 已经跑远、
   旧版本仍有人在用时，才建长期的 `0.10.x` 维护分支。
6. **并行 agent 用 `git worktree`**：同一个工作目录不能同时切两个分支，否则两边互相踩。

```bash
git switch -c feat/0.10-envelope
npm test
git push -u origin HEAD          # 开 PR，CI 绿后 squash merge
git switch main && git pull --ff-only
git tag -a v0.10.0 -m "0.10.0"
git push origin v0.10.0
```

仓库侧的手动设置（GitHub，不在代码里）：Settings → Branches → 保护 `main`，
勾选 *Require status checks to pass before merging*；不勾 *Require approvals*（单人）；
*Require linear history* 可选（squash 合并已经保证线性）。

0.12 的验证方式（RGSS 没有交付层，验收都是只读的）：

```bash
# 引擎识别与盘点（打包版走归档，磁盘版走 Data/；两者都用同一套代码）
node bin/yakusha.js scan "<game>" --json
node bin/yakusha.js scan "<game>"            # 文本输出：engine rgss 3、data files、strings

# 全量抽取 + 离线管道（extract / status / translate / verify / terms / speaker / export）
node bin/yakusha.js extract "<game>"

# 交付层未做，这两条必须失败且不写文件（E_NOT_IMPLEMENTED，退出码 2）
node bin/yakusha.js install "<game>"
node bin/yakusha.js uninstall "<game>"

# doctor 要说真话：install 检查是 warn（RGSS has no delivery layer yet…），verdict 仍是 usable
node bin/yakusha.js doctor "<game>"
```

所有命令照常接受 `--json`；`scan` 的载荷仍是 0.10 的 11 键契约，RGSS 只是让
`engine` 多了一个取值、`encodings` 按 `{"marshal":N}`（打包版）或 `{"rvdata2":N}`（磁盘版）
计数。

0.13 的验证方式（Kirikiri 没有交付层，验收都是只读的；表格走 export / import 往返）：

```bash
# 引擎识别与盘点（.xp3 都从根或 data/ 找，补丁归档与基础归档都读）
node bin/yakusha.js scan "<game>" --json

# 全量抽取（KS 字符串逐条带 context，.tjs 只计数）+ 既有离线管道
node bin/yakusha.js extract "<game>"

# 交付层未做，这两条必须失败且不写文件（E_NOT_IMPLEMENTED，退出码 2）
node bin/yakusha.js install "<game>"
node bin/yakusha.js uninstall "<game>"

# doctor：install 检查是 warn（Kirikiri has no delivery layer yet…），verdict 仍是 usable
node bin/yakusha.js doctor "<game>"

# 表格往返：导出 → 清空字典 → 导回 → 再导出，字节必须相同
node bin/yakusha.js export "<game>" --format tsv --out dict.tsv --json
node bin/yakusha.js import "<game>" --from dict.tsv --json
```

所有命令照常接受 `--json`；`scan` 的载荷仍是 0.10 的 11 键契约，Kirikiri 只是让
`engine` 多了一个取值、`encodings` 按 `{"xp3":N}` 计数；`import` 的载荷是
8 键 flat 信封（`file` / `format` / `strategy` / `dryRun` / `read` / `applied` / `skipped` /
`entries`），坏表（表头不匹配、列数不是 3）报 `E_DICTIONARY`，缺文件报 `E_IO`。

0.18 的验证方式（RGSS 有交付层了；合成分发目录与真实游戏都能照着走）：

```bash
# 不带 --native：必须报 E_USAGE，并给出完整命令（不会静默降级）
node bin/yakusha.js install "<game>"

# 干跑：先验证四组件与字典，再打印计划，一个字节不写
node bin/yakusha.js install "<game>" --native --dry-run

# 真装：写 <game>/yakusha/native/ 的 6 个文件（四组件 + dictionary.txt + manifest.json）
node bin/yakusha.js install "<game>" --native
node bin/yakusha.js install "<game>" --native --json    # native: {dir, files, dictionaryEntries, dryRun}

# 装后检查：scan 的 capabilities.runtime 是 "inject"；doctor 的 install / runtime 都是 ok
node bin/yakusha.js scan   "<game>" --json
node bin/yakusha.js doctor "<game>"

# 启动走注入器（没装 native 时回落到普通 Game.exe）
node bin/yakusha.js launch "<game>"

# 卸载：递归删 <game>/yakusha/native；再卸一次要说 the native components are not installed
node bin/yakusha.js uninstall "<game>"
node bin/yakusha.js uninstall "<game>" --json          # native: {dir, removed}

# 非 RGSS 误传 --native：E_USAGE "install --native applies to RGSS games only"（退出码 2）
node bin/yakusha.js install "<mz-game>" --native
```

`install --json` 的 `native.files` 是四个组件名（`dictionary.txt` 与 `manifest.json` 不在里面）；`doctor --json` 的 `install` / `runtime` 两段沿用既有形状（`pluginFile` / `pluginFilePresent` / `entryPresent` / `entryParameters` / `backup`，以及 `embedded` / `entries` / `path` / `found`），0.18 只是让 RGSS 第一次有值。`manifest.json` 只有 `{"schema":1,"files":{...}}` 一层，四个组件各一条 SHA-256；`dictionary.txt` 是 `base64(source)\tbase64(target)` 一行一条、按 source 排序。

## 10. 工程教训（踩过的坑，别再踩）

- **命令行输出里的 `return` 会吞掉后半段**：`terms` 在 terms 为空时 `return`，把后面的 glossary 行
  （以及 --status 过滤时的提示）一起跳过了。凡是「先判断再打印剩余段落」的 CLI，都要么改成
  if/else、要么最后统一收尾。已加回归测试守着。
- **CLI 的过滤参数要同时说明「列出多少」和「挖出多少」**：只打 `4 drift` 会让人以为总共就 4 条，
  实际是 52 条里筛出 4 条。现在打 `4 of 52 mined (4 drift, 0 missing)`。
- **给"建议型"命令加 `--dry-run` 时，语义要写清楚**：`terms --dry-run` 不是"不干活"，
  而是"只报会写什么"——它本来就不碰字典。别照抄 `translate --dry-run`（那个是真不调模型）。
- **新增检查项之前先量假阳性率，别凭直觉定档位**：`trad` 第一版直接扫译文里的繁体字，
  四款游戏命中 34/67/1/12；改成"只报原文没有的字"后变成 30/64/1/**0**——最后这款的
  12 条全是日文说话人名，属于合理保留。差一步就会给用户刷 12 条无用警告。
- **一个检查的判据要能在真实数据上被推翻至少一次**：`speaker` 的"平票"处理是被
  「疲れてそうな女性」这种 1:1 的名字逼出来的——第一版按插入顺序决胜，warn 落在了
  中文那行上，方向完全反了。修复后补了专门的平票测试。
- **「只报不修」的检查要配一个能修的入口**：`verify` 的 speaker 报了 411 条，用户下一步
  要么手改 411 行、要么放弃。这类"正确答案就在同一份数据里"的问题（用 490 次的那个写法），
  应该直接给出机械修复，并让 `--dry-run` 能先看。真正的判断类问题（两种中文哪个更好）
  才留给人和显式开关。
- **白名单正则比黑名单稳**：判断"尖括号里是不是人名"时，先试了排除含 `\` `$` `[` 的内容，
  漏了 `<s[25] ? " OFF ":" ON " >` 这类带空格的；改成"内容必须是纯 CJK/假名/空白且
  长度 ≤ 40"后一次通过。
- **文档里写下的承诺，必须有测试守着**：README 和第 5 节都写着「`verify` 的 error 会让命令
  失败」，实际退出码一直是 0，因为测试只断言了 stdout 里的 `result : FAILED`。
  凡是文档里写出「会失败 / 会写盘 / 会退出」的句子，都该有一条断言；`verify --write-report` 的
  「失败时也写」同理，是专门为它加的一条 CLI 测试。
- **静默过滤的参数会把拼写错误变成空报告**：`verify --kind bogus` 曾经返回 `counts: {}` / `outcome: ok`，发布脚本会把它当成「没有质量问题」；0.19 改成白名单校验（`E_USAGE` / 退出 2）。凡是「过滤」型选项，先问一句：值域写错时应该报错还是静默？涉及门禁的命令，默认应该是报错。
- **备份 ≠ 撤销**：回滚一个文件前，先验证「除了我改的那部分，它还是当时的样子」。`uninstall` 的
  第一版无条件用备份覆盖，等于把「装好之后所有别的改动」当作不存在——这类 bug 在测试里
  看不出来，因为测试只走「装完立刻卸」这一条最干净的路。补的测试专门在中间插一次
  「别人也改了文件」，这才是真实世界里会发生的事。
- **诊断工具遇到损坏的输入要报出来，而不是抛栈**：`doctor` 是「坏了才跑」的命令，初版
  `backupStatus` 直接解析 `plugins.js`，遇到写了一半的文件就打出一段 stack trace——
  在最需要答案的时刻给出了最没用的输出。现在解析失败变成一条 `plugins.js fail`，依赖它的
  `install` / `backup` 两项跳过，其余照常输出。凡是「输入可能已经坏掉」的入口，先想清楚
  坏了时该打印什么。

- **Windows 上 ESM 不能直接 import 绝对路径**（`ERR_UNSUPPORTED_ESM_URL_SCHEME: d:`），
  必须 `pathToFileURL(p).href`；验证脚本一律写成 `.cjs` 再 `node` 跑，别塞进仓库。
- **`node --test test/` 在 Windows/Node 24 上会报 Cannot find module**，
  `scripts.test` 必须写 glob 形式 `node --test "test/*.test.js"`。
- `plugins.js` 有尾逗号（合法 JS、非法 JSON）→ 必须先 `stripTrailingCommas` 再 `JSON.parse`。
- `--save-every` 的 `lastSaved` 必须从 0 起（`progress.translated` 是本次运行增量，混基准会永不落盘）。
- `parseReply` 要能吃两种回显：模型把 `src` 字段回显、以及模型写出非法转义 `\{`
  （`parseJsonLoose` 逐字符修复）。
- DeepSeek 用 `response_format:{type:"json_object"}` 时，prompt 里必须出现 "json" 字样，否则 400。
- 长跑不要加 `--json`（否则没有进度输出，看起来像卡死）。
- 包装 LLM 调用的脚本要放在**仓库外**（临时目录里的一个 `.mjs` 即可），
  放仓库里会在清理临时文件时被误删，后台长任务整个白跑。
- **严格解析要在任何副作用之前，并且解析失败也要知道「正在解析哪个命令」**：0.9 的
  `parseArgs` 会静默忽略未知选项，等于带着一个打错字的 `--limit` 跑一小时付费请求。
  0.10 的 `E_USAGE` 在抛错时带上 `positional[0]`，`scan --limit` 的信封才不会
  `command: null`。
- **provider 的非 2xx 只报状态码**：旧消息把响应体前 300 字拼进 message，而有些兼容网关
  会把请求头（含 `Authorization`）回显在错误体里，等于把 key 写进日志和 `--json`。
  现在 message 永远是 `provider returned HTTP 401`，body 只在 `YAKUSHA_DEBUG=1` 时进 stderr。
- **测试里不要写字面量密码 / URL userinfo**：本机工具链会把 `user:pass@host` 脱敏成占位符，
  fixture 与断言会悄悄对不上；改成拼接构造（`"https://user:" + password + "@host"`），
  断言脱敏后的 `https://***@host`。
- **默认值会把「没配置」变成延迟失败**：内置 `gpt-4o-mini` 让一次没配置 provider/key 的运行
  看起来能跑，实际在端点上才失败；换了第三方 `baseUrl` 后甚至可能把请求发到默认 OpenAI
  地址。把必填项前移成发请求前的 `E_CONFIG`，错误才出现在用户能修、也免费的地方。
- **用「替换后是否相等」判断占位符命中会误报**：插件模板里的 `VERSION` 占位恰好等于当前
  package version 时，`replace` 结果与原文相同，旧实现据此认为「模板缺常量」并把所有插件
  测试打挂。判断占位符是否存在要用 `regex.test(source)`，不是比较替换前后的字符串。
- **越界守卫要覆盖所有写/删动作，并且在动手之前跑**：路径 containment 只加在 install、
  或加在删文件之后，都等于没有；`assertInsideRoot` 对 plugins.js、备份、插件文件逐个检查，
  install 与 uninstall 共用。
- **不是每个命令都接一个游戏目录**：`main` 原来把所有命令都按「恰好一个 game-dir」校验，
  加 `config` 时如果不特判，`config list` 会被当成「缺游戏目录」。位置参数形状属于命令契约，
  要跟 payload 一样在分派处显式写明，不能假设所有命令同构。
- **`--dry-run` 不能偷偷读取外部状态**：`translate --dry-run` 连配置文件都不读，否则一个
  损坏的 `%APPDATA%\yakusha\config.json` 会把离线预览也挡住；同理，坏配置对 `translate`
  只 warn、对 `config` 子命令才是 `E_CONFIG`——「读配置是为了用」和「读配置是为了改」
  失败策略不同。
- **用户级配置必须给测试一个可注入的目录**：清空 `YAKUSHA_*` 只能保证不继承环境变量，
  不能阻止代码去读开发机真实的 `%APPDATA%`；CLI 测试要显式设 `YAKUSHA_CONFIG_DIR`
  指向 `mkdtemp` 的空目录，否则断言的绿红取决于本机有没有配置文件。
- **整数样式的键会无视插入顺序**：导出契约要求 entries 按 UTF-16 排序，但普通对象交给
  `JSON.stringify` 会把 `"2"` 排在 `"10"` 前面（JS 对象自身的枚举规则），先 `sort`
  再 stringify 也会被重新排列。顶层与 entries 的键序只能手写，值仍用 `JSON.stringify`
  保持转义一致；测试用 `"10"` / `"2"` / 代理对 `𠮷` 直接断言字节位置和重复导出。
- **拒绝写一个文件，要同时看路径和文件身份**：export 的 `--out` 可能通过相对路径、大小写、
  符号链接或目录联接指向字典本身；只比较字符串不够。用 realpath 比较目标（不存在时解析父
  目录），并且 `--force` 不能绕过这条保护——否则一次“导出”就能把唯一一份译文覆盖掉。
- **临时文件必须与目标同目录**：跨盘 / 跨卷 rename 会 `EXDEV`；同目录临时文件 + `wx`
  + rename 才能保证失败时原文件一个字节不动，并在 catch 里清理临时文件。
- **测试不能真的启动游戏 exe**：`launch` 的发现逻辑是纯函数，`spawn` 由参数注入；
  测试用假 `ChildProcess` + `queueMicrotask` 发 `spawn` / `error` 事件，断言 args、
  `cwd`、`detached`、`stdio` 和 env，既不弹游戏窗口也不依赖本机装没装游戏。非法
  `--exe` 是 `E_EXE`（exe 选择失败），不是参数语法错误 `E_USAGE`——两者都退出 2，
  但错误码是契约。
- **信封要保留错误的结构化 `details`**：`E_EXE` 的候选列表原本在 `failureFor` 里被
  丢掉，只剩一句 “found N .exe files”；CLI 错误转换必须复制 `error.details`，否则
  调用方拿不到 `candidates`，JSON 契约里写的字段就只是摆设。
- **pickle 的空容器是独立 opcode，不是 MARK 的重载**：写栈机时想当然地按「有 MARK 就
  收集、没有就返回空」处理 `DICT` / `LIST` / `TUPLE`，结果 `EMPTY_DICT`（0x7d）、
  `EMPTY_LIST`（0x5d）、`EMPTY_TUPLE`（0x29）是各自的 opcode，与 `DICT`（0x64）、
  `LIST`（0x6c）、`TUPLE`（0x74）不是同一个值。凭记忆写 opcode 表一定会错，
  表要从 `pickle.py` / `pickletools` 的常量逐条抄，并用真实样本的第一段字节验一遍。
- **覆盖率要分清「解码失败」和「解码成功但取不到」**：`.rpyc` 全集跑出 0 失败很容易
  让人得出「全覆盖」，但把 `.rpy` 与 `.rpyc` 的字符串集合逐个 stem 对齐后才发现，
  屏幕语言与 `example:` 块里的文本在 AST 上根本没有路径可达（字节在、句柄不在）。
  两个指标回答两个问题：解码率说明「格式支持做完了没有」，覆盖对照说明「文本面做完
  了没有」。只看前者会把能力边界写成 100%。
- **两种数据源并存时，优先级要写进代码而不是留在注释里**：同一 stem 的 `.rpy` 与
  `.rpyc` 都读，出现次数虚增 32% 而唯一串不变——这种错不会被唯一串的断言抓到。
  规则必须是显式的一条（有 `.rpy` 就跳过同名 `.rpyc`），并且要有测试直接钉住
  `scripts` 的计数，否则下次谁加一个循环就会把它破坏掉。
- **「只解码」要连对象构造一起拒绝，不只是不 eval**：Marshal 流里能出现任意类名，
  如果按类名去构造"真对象"，一个恶意类名就能砸进原型链。所以 `marshal.js` 的对象是
  `{ __type: "object", className, ivars }` 这样的纯数据记录，`T_DATA` 只留字节，
  字符串留原始字节不解码——`Scripts.rvdata2` 里的 deflate 脚本正文必须逐字节回写，
  这条约束反过来帮了 round-trip（398/398 深相等）。
- **大文件只读需要的部分，架构先行**：644 MB 的 `.rgss3a` 从来没有被整包读进内存过——
  目录是一个可增长的头部窗口（上限 `MAX_DIRECTORY = 64 << 20`，超限明确报错而不是
  OOM），单个文件按需解。这个决定要做成结构（`HeadWindow` 类），不能靠调用方自觉。
- **同源的文本不要抽两遍**：`402`（选项分支标记）里的字符串与配对的 `102` 是同一串，
  收它只会多一个 context、不多一条译文——引入它的冲动来自「多收总比漏收好」，但
  重复条目会进字典、进导出、进 verify 的计数。类似地，`@note` 与 `@*_name` 是配置
  和资源名，翻了就破坏游戏。**能翻不等于该翻**，判据要写成表（`COMMAND_TEXT` /
  `SYSTEM_TEXT_FIELDS`）并让「为什么排除」留在注释里。
- **writer 有了不等于交付了**：`marshal()` 与 `writeArchive()` 在 0.12 就能写回三格式，
  但「能写」与「敢写进玩家的游戏」之间隔着备份策略、更新冲突与真机验证。把 writer
  合入只读版本没有坏处（round-trip 测试反而更硬），但交付层必须单独立项，
  不能因为"写回能力已经有了"就顺手打开 `install`。
- **格式魔数不一致就报 unsupported，不要猜**：XP3 的索引有标准（`File`）与改版
  （`Hxv4`）两种 magic，后者是某些本地化发行版私改的。对私改格式的每一个字节
  下假设，错了就是读坏玩家的文件；明确报 `E_UNSUPPORTED` 把决定权交回上游
  （先转换或换工具），是唯一站得住的选择。判据要写在错误信息里——「只读标准 XP3 索引」。
- **表格 quoting 的判据是「能不能无损往返」，不是「看起来需不需要」**：TSV / CSV 单元格
  只要含分隔符 / 引号 / CR / LF / 首尾空格之一就必须加引号——台词里出现制表符或换行的
  概率不为零，而静默坏表要到 import 那一步才炸。写完判据就配一个「含全部危险字符的
  单元格往返」测试（`export.test.js` 有）。
- **同一引擎的多归档目录，补丁与基础都要读**：Kirikiri 的补丁目录与基础目录是两个
  `.xp3` 并存，同名条目在两边都有——按「后读的遮蔽先读的」处理会丢一边的文本。
  与 Ren'Py 跳过 `tl/` 相反（那边是「原文优先」，译文目录整个排除），这边的正确做法
  是**两个都读、逐条都收**。「数据源并存的优先级」没有普适答案，每个引擎要单独想清楚
  并写进代码。
- **「能解码」和「能交付」之间隔着进程边界**：0.18 真正的新东西不是 Rust，而是必须在别人的进程里跑代码。安装/卸载的边界（只碰自己的目录）、失败即不写、manifest 就是所有权凭证，这三条比任何解析都重要。
- **IAT 上的一个槽比逆整个 Ruby 符号表便宜**：RGSS DLL 不导出任何 `rb_*`，但游戏自己要解析 `RGSSEval` / `RGSSGameMain`；补 `GetProcAddress` 一个槽就同时拿到「VM 就绪后执行 Ruby」和「接管主循环」两个入口。先找宿主已有的调用点，再考虑逆符号。
- **帮助文本会落后于行为**：`--native` 在参数解析和实现里先能用了，`install --help` 却还只列 `--embed`（0.18 收尾时已补上）；`doctor` 的 `not installed` 提示仍写着不带 `--native` 的 `yakusha install <game>`——RGSS 上照抄会直接 `E_USAGE`。参数白名单、USAGE 文案、doctor 建议语是三处，改一处要同时检查另外两处，最好让测试读 help / doctor 文本。
- **完整性校验要在任何写入之前，失败也要说清是缺文件还是文件被动过**：`E_IO` 的两条消息分开（`native component is missing` / `native component failed its integrity check`），用户才知道是「没构建」还是「被改动」。先验证后复制，失败时目标目录一个字节都不写。
- **每层有测试 ≠ 链路成立**：0.57 的两条 GUI 缺陷（取消信号从未传进 runner、「记住密钥」撞 `const flags` 崩溃）都活在唯一没有契约测试的胶水层 `gui/main.js` 里——handlers/renderer/credentials/dictionary 各层测试全绿，接缝照样断。给最后一层配 stub 契约测试（`test/gui-main.test.js`）；stub 的 API 语义还要逐个对齐真实实现（`safeStorage.decryptString` 返回 string，stub 返回 Buffer 就造出假失败并级联卡死后续用例）。
