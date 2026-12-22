# 支持的游戏与实测

哪些游戏跑通过、文本量多大、游戏目录怎么找、官中游戏怎么处理。

本页的实测游戏只记录匿名编号（MZ-A … MV-H）、匿名描述（RGSS 那三款、Kirikiri 那一批）
和汇总数字，**不记录游戏标题、截图或任何游戏文本**；唯一的例外是 Ren'Py 的两个官方
示例游戏，它们是 SDK 自带的公开样例，直接写名字。
运行时确认都是本机临时注入、验完即删，仓库里不存游戏内容。

## Magpie 从空词典翻译（2026-12-21）

两款隔离副本均先直接启动确认日文，再从空词典、无项目术语表开始，通过桌面端命令入口执行简单翻译。共 121 个翻译请求，响应均报告 Magpie 的 `group/workbuddy` 路由，其中 105 个请求带有匹配的术语。没有回放历史译文，也未启用 OCR。路由名无法证明每批的具体上游模型。

| 样本 | 原文条目 | 模型产出 | 本地保留 | 另补脚本菜单 | 未译 | 已译人名引用匹配 | 安装检查 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| RGSS VX-A | 733 | 727 | 0 | 3 | 6 | 27 / 27 | usable |
| MV-G | 4,388 | 4,018 | 1 条排版空白 | 0 | 369 | 425 / 425 | usable |

- VX-A 首轮完成 693 条。使用既有的 16、6 条两档重试后又完成 34 条，另用内置术语补入 3 条脚本菜单。MV-G 首轮完成 3,972 条，8 个请求被过滤，另有 47 条因输出截断未保存。首轮运行期间才加入过滤标记，验收时按原始词典还原批次，以请求序号、条数和字符数逐批核对后标记。仅续译截断的 47 条，全部成功。两款剩余未译都来自被过滤的批次，无法推断具体触发过滤的行。
- VX-A 和 MV-G 分别提取 253、263 个候选，动态参考 243、231 个数据库名称，各有 8 个人名。按不同「原文条目、数据库人名」组合计数，排除姓名词条本身。VX-A 仅有 1 个角色被其他条目直接提及，另有 1 处引用未译。MV-G 的 425 处匹配分布在 404 条已译文本中，另有 49 处引用未译。此检查不覆盖省略、代词或全部昵称。两款分别试改 28、111 条关联译文，撤销后词典和术语表恢复原状。
- MV-G 模型原始输出有 26 条繁体提示，其中 2 条状态名同时触发术语不一致。用离线术语工具修正这 2 条，并在验收副本上使用项目的单字对照表核对和修正其余 24 条。保留 1 条语气符号中的假名待核对。这是验收时的离线修订，软件尚未自动执行这一步。
- 实机确认 VX-A 的中文标题菜单与连续角色对白。MV-G 首次启动发现菜单繁简混用，修订后重新启动确认简体菜单和中文开场旁白。道具获得提示仍夹有日文，来自未提取的第三方插件参数。两款均无结构错误，修订后无术语告警，均未通过 `verify --require-complete`。仅抽查开场。卸载后核对了两款启动程序、VX 归档、MV 的 41 个数据文件和插件清单，与测试前一致。

## MV 道具和金钱提示（2026-12-22）

MV-G 在新的隔离副本中载入上次提示词复测的词典。重新提取后增加 6 个 `GetInformation` 模板，总数从 4,388 增至 4,394。用本地术语表填入 6 条测试译文，已译 4,211 条，仍有 183 条历史过滤项和 1 条假名提示，结构错误为 0。本次没有调用模型。

- 通过标题菜单进入新游戏，窗口截图确认开场旁白和自然触发的道具获得提示显示中文，图标、颜色可见。
- 另一次启动在副本中临时加入测试脚本，调用游戏原有弹窗绘制函数，分别模拟获得及失去单件道具、多件道具和金钱。6 项均检查了绘制参数，窗口可见数量、颜色、描述和货币单位。连续触发时提示与对白框存在重叠，沿用游戏原有布局。只有开场获得道具属于实际剧情触发。
- 恢复入口页面并卸载后，启动程序、插件清单、第三方插件脚本和 41 个数据文件共 44 个文件的 SHA-256 与测试前一致。入口页面另外逐字节核对通过。

仅解析启用的 `GetInformation` 的指定纯文本参数。忽略其他插件、空值、关闭标记、音效指令前缀和结构化配置。安装时将翻译插件排在该插件之前，其他插件的相对顺序保持不变。运行时只使用精确匹配且变量顺序正确的译文，第三方脚本和磁盘中的原始模板保持不变。

## 未译分类回放（2026-12-21）

前次 Magpie 提示词复测从 375 条未译中补回 186 条。本轮只读加载该次复测的词典，使用桌面端分类逻辑统计。MV-G 已译 4,205 条，未译 183 条。VX-A 已译 730 条，未译 6 条。剩余 189 条均带有批次过滤标记。此次未向备用服务提交真实游戏内容，未重新安装或进入游戏。补译交互使用合成词典和本地模拟服务单独验收。

## 截断恢复与自动校正回放（2026-12-21）

在独立测试目录，用本机模拟服务回放上次 Magpie 的模型输出。重现 MV-G 的一次截断和 8 批过滤，VX-A 预先标记 6 条已知过滤项。此次没有调用线上服务、重新安装补丁或进入游戏。

| 样本 | 已完成 | 未译 | 截断补回 | 自动校正 | 结构错误 |
| --- | ---: | ---: | ---: | ---: | ---: |
| MV-G | 4,019（含 1 条空白） | 369 | 47 | 26 | 0 |
| VX-A | 727 | 6 | 0 | 0 | 0 |

MV-G 追加 2 次请求补回 47 条。校正后 26 条繁体提示和其中 2 处术语不一致均消除，仍有 1 条假名提示。两款导出文本逐条对比均与上轮离线修订结果一致。撤销 MV-G 的校正后也与原始模型译文逐条一致。过滤造成的未译仍在，两款均未通过完整性检查。

## 纯文本和术语回归（2026-12-21）

在四款独立副本上重新提取，保留了全部 68,781 条已有译文。将三份历史术语表导入各自的项目目录后，通过桌面端使用的命令入口运行简单翻译。本地模拟服务按原文回放既有译文，验证名称优先、术语传递和写回。回放结果与原译文逐条一致，未调用付费接口。该测试无法衡量模型重新翻译时遵守术语的概率。

| 样本 | 词条 | 已导入术语 | 疑似人名变体 | 重新安装后的实机抽查 |
| --- | ---: | ---: | ---: | --- |
| MZ-B | 58,256 | 154 | 21 | 中文菜单、说话人和对白 |
| MV-G | 4,388 | 2 | 2 | 中文菜单和开场旁白 |
| RGSS VX-A | 736 | 3 | 0 | 中文菜单和角色对白 |
| Kirikiri 日文样本 | 5,401 | 无历史术语表 | 0 | 日语区域启动后开场旁白为中文，未启用图片替换 |

四款的未译、拒收和结构错误均为 0，安装后均为 `ready`。上下文审查与校验共用可见文本和复合术语规则，消除了 642 条标点等引起的误报。MZ-B 剩下两条有意保留的假名提示，以及两条来自同一历史术语的提醒。其中一条称呼确有差异，另一条受术语所含引号影响。人名变体中既有实际译名差异，也有分词误报，不能直接批量合并。

在 MZ-B 和 MV-G 分别试改 12 条和 2 条匹配的译文。MV-G 新增指定译名后，重新校验还发现另一条未使用该译名的对白。两次撤销都将词典和术语表逐字节恢复。此次只抽查开场，未全程游玩。

## 日文原版到中文实机复测（2026-12-19）

先在独立副本直接启动，确认日文画面。使用 DeepSeek 的 `deepseek-flash` 完成批量翻译，对失败条目缩小批次重试，复核后安装并进入游戏。以下数字是最后一次 `verify` 和 `doctor` 的结果。测试范围为菜单和开场游玩，没有通关。完整词典与游戏内容留在仓库外。

| 样本 | 已完成词条 | 未译 | 错误 | 提示 | 实机发现 |
| --- | ---: | ---: | ---: | ---: | --- |
| MZ-B | 58,256 | 0 | 0 | 2 | 标题菜单、说话人和连续对白已中文。修正人名等，保留两句讨论假名的台词。 |
| MV-G | 4,388 | 0 | 0 | 0 | 菜单、地图开场和角色对话已中文。全角空格在本地保留，另校正两条拟声词。 |
| RGSS VX-A | 736 | 0 | 0 | 0 | 正文已中文。抽取 733 条，另补入三个脚本绘制的菜单标签，重装后确认标题菜单中文。 |
| Kirikiri 日文样本 | 5,401 | 0 | 0 | 0 | 日语区域配置下验证连续中文对白；图片菜单通过人工替换图写入 patch 并完成窗口启动验收。 |

四款复查均为 `ready`。本次 Ren’Py 商业样本启动菜单为英文，抽取串无假名，未送译。VX Ace-A 直接启动是中文，未送译。RGSS 按引擎家族选用 VX-A。历史批次的结果保留如下。

Kirikiri 的普通归档路径在部分 KAG 游戏上不能覆盖正文。现在对 `Initialize.tjs` 中明确向 `Storages.addAutoPath` 注册的 `scenario/` 和 `scenario/adv/` 路径，在保留原路径的同时为唯一文件名添加 UTF-16LE 根目录副本。重名、系统目录和不能完整读取的归档不采用此补充规则。只读检查路径声明，不执行初始化脚本。部分老游戏依赖日语系统区域，补丁不能解决原版本身的启动编码问题。 本轮实机验收确认：中文 Windows 下直接原生启动可能报 ANSI 编码错误，使用已安装的 Locale Emulator 日语配置启动后，标题和连续对白可正常显示中文。该外部依赖为可选项，未安装时软件只提示，不修改系统设置。

可对仓库外的隔离副本运行 `node tools/region-acceptance.mjs --dir <副本> --exe game.exe`，它会检查 `doctor`、已安装补丁和缺少 Locale Emulator 时的 `E_LOCALE` 提示，不调用翻译接口。确认本机已配置 `LEProc.exe` 后可用 `--locale-path <LEProc.exe> --run` 指定路径真实启动游戏，工具会等待游戏进程和可见窗口标题出现。追加 `--screenshot <文件.png>` 时，工具会在默认 3 秒渲染稳定期后调用 Win32 `PrintWindow`，记录窗口标题、尺寸、客户区非白像素比例和 `visualReady`，白屏或尚未渲染的窗口会让验收失败；加载较慢的游戏可用 `--settle-ms` 调整等待时间。对已配置的 PNG 替换图追加 `--visual`，会逐像素检查尺寸、非透明覆盖率和实际变化比例。`--rollback` 会先记录原始 XP3/插件文件的 SHA-256，再执行 `uninstall`，确认交付文件全部移除、`doctor` 回到 `not-installed` 且原始文件未改变。标题和对白仍需在游戏窗口中人工核对，截图只作为真实窗口出现和图片是否渲染的自动化证据，不代替玩家对译文自然度的检查。

要把完整玩家流程一次性复查，可使用 `node tools/krkr-flow-acceptance.mjs --dir <隔离副本> --exe game.exe --locale-path <LEProc.exe>`。该工具使用 mock 翻译服务，要求 `yakusha/ocr-results.json` 中至少有一条 `approved` 且 `translated` 的 OCR 记录，并要求已有替换图配置。它会完成安装、真实窗口截图和回滚，输出每个阶段的布尔结果，不会把付费 API 密钥传给游戏或 Locale Emulator。

## 支持的游戏

已实测：

| 游戏 | 引擎 | 唯一串 | 备注 |
| --- | --- | --- | --- |
| MZ-A | MZ 1.7.0 | 38,044 | 端到端验收用 |
| MZ-B | MZ 1.3.2 | 58,256 | |
| MZ-C | MZ 1.7.0 | 24,757 | **全量翻译 + 运行时验收**；133 个插件共存 |
| MZ-D | MZ 1.9.0 | 8,752 | |
| MZ-E | MZ 1.9.0 | 4,018 | |
| MZ-F | MZ 1.5.0 | 2,295 | **`data/` 单字节 XOR 混淆**；插件在 XOR 游戏上实测可运行 |
| MZ-G | MZ 1.8.0 | 6,797 | **游戏在改名子目录里**（真正的游戏目录套在一层自定名字下） |
| MV-A | MV 1.6.1 | 10,356 | `www/` 子目录 |
| MV-B | MV 1.6.1 | 14,945 | |
| MV-C | MV 1.6.1 | 159 | |
| MV-D | MV 1.6.2 | 19,890 | |
| MV-E | MV 1.6.2 | 36,203 | **`data/` 下的 nw.js 宿主**（`data/www/` 是资产根，0.48 起 `launch` 从 `data/` 的 `.exe` 启动） |
| MV-F | MV 1.6.2 | 26,240 | 453 个 data 文件 |
| MV-G | MV 1.6.2 | 4,388 | **MV 端到端验收用**（全量翻译 + 运行时确认） |
| MV-H | MV 1.6.2 | 4,065 | 正文已中文、说话人标记是日文 |

上表 15 款是本机 RPG Maker 引擎的全量普查结果（0.16 复查：全机可识别 22 款，当时
其余是 RGSS 1 款与 Kirikiri 6 款，见下文两节）：MZ 跨 1.3.2–1.9.0、MV 跨 1.6.1–1.6.2，单款 data 文件
从 27 个到 453 个，合计 259,165 条唯一串 / 475,001 次出现，`undecodable` 全程为 0。
`install`/`uninstall` 在其中 7 款上做过往返验证，`plugins.js` 均逐字节还原。

其中 **4 款跑完过一次全量翻译**（合计 71,254 条唯一串），并在真实游戏里确认中文
出现在对话框里：

| 游戏 | 引擎 | 唯一串 | 译完 | `verify` 的 error |
| --- | --- | --- | --- | --- |
| MZ-A | MZ 1.7.0 | 38,044 | 38,042 | 0 |
| MZ-C | MZ 1.7.0 | 24,757 | 24,735 | 0 |
| MV-G | MV 1.6.2 | 4,388 | 4,387 | 0 |
| MV-H | MV 1.6.2 | 4,065 | 4,064 | 0 |

剩下的 2 / 22 / 1 / 1 条是校验主动拒收的（全角空格、纯拟声词里保留的「ッ」、
`\N<名字>` 这种只有假名人名的行），运行时插件对它们回退显示原文——宁可留一句日文，
也不留一句可能错位的译文。

**游戏根目录不必正好指对。** 分发出来的游戏布局五花八门：有的外面套一层 `www/`
（MV 常见），有的把真正的游戏放进一个改名子目录，有的把 `data/www/` 包进一个
nw.js 宿主目录（0.48 起 `launch` 认得出），还有的额外带一份 `data/www/` 浏览器构建。`findProjectRoot` 会从你给的目录往下**有界搜索**（最多 3 层，跳过
`node_modules`、`img`、`audio` 这类资源目录），找到最浅的那一个；如果同一层有两个
游戏，它会报错并列出候选，而不是随便挑一个。

Ren'Py 侧对应的是 `findRenpyRoot`，认的目录形状是 `game/` 里放着 `.rpy` 或 `.rpyc`：同样
往下最多 3 层有界搜索，最浅那一层出现两个项目就报 `E_MULTI_ROOT` 并列出候选；`detect` 还会
先从你给的目录往上找最多 3 层，所以指到启动器目录或 `game/` 本身都能命中。

**已经是目标语言的游戏不必全量翻。** 官方中文版里绝大多数条目本来就该原样留着，
送进模型既费 token 又可能被改写（本机两款官中游戏 MZ-G / MV-H 里不含假名的条目
分别是 6,788/6,797 与 3,994/4,018，抽样看过去基本都是现成的中文）。本项目**不做自动
语言检测**——实测"没有假名"这一条判不出来：日文原版 MZ-A 里 437 条无假名条目就有
「武闘家」「騎士」「鎧系」「盾系」这类纯汉字日文，用日文特有汉字集合加严后仍会误跳过
64% 的日文条目。误跳过意味着玩家直接看到日文，代价远高于多花的那点 token。所以流程是：
全量跑，模型对已经是中文的句子会原样回显，随后的"原样回显"闸门把它拒收（记 `error`、
保持未翻译），不会写进错误译文；想省钱就先用 `--limit` 抽样，看 `status` 的拒绝率
再决定。

抽样判断的具体做法（以官方中文游戏为例）：

```bash
node bin/yakusha.js extract "/games/SomeGame"
node bin/yakusha.js translate "/games/SomeGame" --limit 200     # 只翻 200 条
node bin/yakusha.js status "/games/SomeGame"
```

`status` 里的 `withError` 绝大多数就是"原样回显被拒"的条目。**拒绝率高说明这款游戏
本来就是中文**——全量跑只会白花 token 并把每一条都记成 `error`，此时直接
`install` 装插件即可（插件对没翻的条目回退原文，玩家看到的就是官中原文）。
拒绝率低则说明是日文原版，再跑全量。Ren'Py 下对应的是 `install` 写
`game/yakusha_translation.rpy`：只有字典里已翻译的条目会进这个文件，没翻的条目引擎照读原文，
玩家看到的同样是官中原文。

## 兼容性矩阵（0.76 起；0.77 起由 docs/engines.json 互校）

下表把五个引擎从识别到交付各走一遍。✅ 是 0.76–0.77 上有实测或测试覆盖，⚠️ 是能力在、但有范围限制或未测项，❌ 是没做。每个 ⚠️ 都能在 [limitations.md](limitations.md) 的对应小节里找到同一句话——这条不是口头约定：同一份状态也写在 [engines.json](engines.json) 里，`test/engines-json.test.js` 会逐格比对这张表、代码里每个 adapter 的 `capabilities` 与 limitations.md，⚠️ 的说明句必须逐字出现在 limitations.md 里，三者不一致就红。

| 引擎 | 识别 | scan / extract | translate | verify | install 交付 | launch | doctor |
| --- | --- | --- | --- | --- | --- | --- | --- |
| RPG Maker MZ | ✅ `game.rmmzproject`，或 `data/*.json` | ✅ 明文或单字节 XOR 的 JSON | ✅ 任意 OpenAI 兼容端点或 `mock` | ✅ 十一条判据 | ✅ 插件档：一个插件文件，加 `js/plugins.js` 里一行 | ✅ 根目录的 `Game.exe` | ✅ 版本区间 1.3.2–1.9.0，区间外只 `warn` |
| RPG Maker MV | ✅ 同上，`www/` 布局也认 | ✅ 同上 | ✅ | ✅ | ✅ 插件档：改写 `loadDataFile`，在 `onLoad` 里回填 | ✅ `www/` 布局下从上一层启动 `Game.exe`（0.44） | ✅ 版本区间 1.6.1–1.6.2 |
| Ren'Py | ✅ `game/` 目录加 `.rpy` / `.rpyc` / `.rpa` | ⚠️ 一款商业 RPA-3.0 游戏已验收（43,860 串）；图片文字不处理；插件自定义容器只读字面量或显式 `_()`，运行时拼接/自绘看不到 | ✅ | ✅ | ✅ translation 档：`game/yakusha_translation.rpy` | ✅ 发行版根目录的启动器；2026-11-15 真机启动见译文 | ⚠️ `versions: none`，`config.version` 是游戏版本，没有可比矩阵 |
| RGSS（XP / VX / VX Ace） | ✅ `.rvproj2` / `.rvproj`，或 `RGSSAD` 家族归档 | ✅ `Data/` 下的 `.rxdata` / `.rvdata` / `.rvdata2` | ✅ | ✅ | ⚠️ inject 档，只有 32 位 Windows 组件；XP / VX / VX Ace 各一款真机走查 | ✅ 经 `yakusha_injector.exe` 启动 | ✅ `versions` 1 / 2 / 3，实测 1 / 2 / 3 |
| Kirikiri | ✅ `data/` 或根目录下的 `.xp3` | ⚠️ 只读标准未加密 XP3；加密变体进 `undecodable`，改版索引（Hxv4 形态）报 `E_UNSUPPORTED`；`.tjs` 只计数不读内容 | ✅ | ✅ | ✅ patch 档：只写 `data/patch.xp3`（已存在时自动顺延到 `patch2.xp3`，只含已译 `.ks`）与清单；0.77 起在一款商业游戏上做过运行时全量翻译实测——启动后对白显示译文，`uninstall` 只回收该归档 | ✅ 根目录的 `Game.exe` | ⚠️ 标题与版本读不出时显示 `(untitled)`，`versions: none` |

还有三件事不分引擎：`attach`（接管运行中的进程）五个引擎都是 ❌，从 0.10 起就是桩，没有 CLI 入口；MV 不能挂 `--remote-debugging-port`（`debuggable: false`），MZ 可以，这是引擎本身的差别；只在 Windows 10/11 x64 上支持与验收，Linux、macOS、WSL、Wine、Proton 都不在范围内。

### 批量回归怎么跑

0.76 的回归清单和结果都在仓库外，仓库里只留这份匿名汇总：

- 清单是一份外部 JSON，逐条给路径与引擎。仓库里不写真实路径、游戏名和游戏文本。
- 每款先只跑 `scan`，只读，不写游戏目录；记下 `ok` / `outcome` / `undecodable` 三项。
- 要读归档或脚本原文时，在同一个卷上做一份硬链接薄镜像再读。硬链接与源文件是同一份字节，不额外占空间，也不需要管理员权限；不用 junction（要权限，部分工具还不认），也不用整份复制（几十 GB 的归档不现实）。镜像跑完即删。
- `translate` 一律用 `mock` provider。它验证的是 `scan` → `extract` → `translate` → `verify` → `install` 这条链在真实数据上能不能走通，不是译文质量；译文质量只能人工看。
- 全程不写游戏目录，`install` 只在镜像里做，做完连镜像一起删。

## 0.76 批量回归结果

口径：一款游戏跑一次 `scan`，`ok` 记成功，`findings` 记整款一条可读串都没读到（见 [limitations.md](limitations.md) 的 Kirikiri 一节），`error` 记进程报错。读得出的 18 款接着在同一卷的硬链接镜像里跑 `extract` → `translate`（`mock`）→ `verify`，四步都过才记进下表；`findings` 的 4 款在 `scan` 之后就停，不建字典。

| 引擎 | 款数 | scan ok | findings | error | 备注 |
| --- | --- | --- | --- | --- | --- |
| RPG Maker MZ | 7 | 7 | 0 | 0 | 唯一串 58,256 到 2,295 |
| RPG Maker MV | 8 | 8 | 0 | 0 | 唯一串 36,203 到 159；0.76 之前其中 7 款因根搜索不认目录链接而整款读不出 |
| Ren'Py | 0 | 0 | 0 | 0 | 0.76 批量回归未含 Ren'Py；0.83 另做一款商业游戏 L4，见下一节 |
| RGSS | 1 | 1 | 0 | 0 | VX Ace，唯一串 31,730 |
| Kirikiri | 6 | 2 | 4 | 0 | 4 款整款读不出：索引加密（Hxv4 形态），见 [limitations.md](limitations.md) |
| 合计 | 22 | 18 | 4 | 0 | 18 款走完 `scan` → `extract` → `translate`（`mock`）→ `verify` |

## Ren'Py

本机有一款真实商业 Ren'Py 游戏可用于验收：RPA-3.0 打包，`game/script.rpa` 内含 245 个
`.rpyc`，外层另有 47 个明文 `.rpy`。按匿名口径记作 Ren'Py-A。0.83 在它上面走完
`scan` → `extract` → `translate`（`mock`）→ `verify` → `install` → `launch` → `uninstall`：

| 项目 | 结果 |
| --- | --- |
| 数据文件 / 脚本 | 292 个数据文件（47 `.rpy` + 245 `.rpyc`），`undecodable` 0 |
| 唯一串 / 出现次数 | 43,860 / 54,617 |
| extract | added 43,860 |
| translate（mock） | total 43,860，failedBatches 0 |
| verify `--source-lang en` | 2,974 条 source warning，0 errors，0 rejected |
| install | `game/yakusha_translation.rpy`，5,301,453 字节 / 131,591 行 |
| launch / L4 | 启动后对话框显示 mock `译:` 前缀；0.84 起底部 quick menu 的 Back / Auto / Skip / Hide / Menu 也显示 mock `译:`（2026-11-15 截图）；截图归档在仓库外 |
| uninstall | `removed:true`、`drifted:false`；`.rpy` 与 Ren'Py 自动编译的 `.rpyc` 都消失，原 `.rpa` 字节不变 |

RPA 读取见 `src/engines/renpy/rpa.js` 与 `test/renpy-rpa.test.js`：支持 RPA-3.x / 4.x；
3.x 的索引是 `offset ^ key`、`length ^ key`，4.x 的索引不加密。归档里的 `.rpyc` 以
`game/<archive>!<entry>` 的虚拟路径进入同一条 `.rpyc` 解码链，不落盘解包。

Ren'Py 8.5.3 SDK 自带的两个官方示例游戏（`the_question`、`tutorial`）仍作为明文
`.rpy` 的回归样本：

| 示例游戏 | 脚本数 | 唯一串 | 出现次数 | `undecodable` |
| --- | --- | --- | --- | --- |
| `the_question` | 5 | 202 | 229 | 0 |
| `tutorial` | 24 | 1,101 | 1,217 | 0 |

两个示例的 `.rpy` 与 `.rpyc` 是一一对应的（各 52 对、236 对），工具按源码读、同名的编译
文件跳过，所以 `scripts` 里 `rpyc` 是 0；`.rpyc` 单独存在的那条路只有测试夹具覆盖（见
`test/fixtures/renpy-rpyc/`）。`game/tl/` 下还各有 47 / 212 个 `.rpy`，分在 12 / 10 个语言目录里
（随 SDK 附带的示例译文：两种文件——`common.rpy`、`screens.rpy`、`options.rpy`
翻的是引擎 UI 字符串，`script.rpy`、`indepth_*.rpy`、`tutorial_*.rpy` 等翻的是游戏自己的台词），
扫描时整个 `tl/` 目录跳过。

商业 Ren'Py 游戏通常把脚本打进 `.rpa`，0.83 之前这类游戏会在 `detect` 阶段报
`E_NOT_PROJECT`；现在 `.rpa` 也是识别依据，`scan` / `extract` 直接读归档内的 `.rpyc`。
图片里的文字不在文本面内（需要 OCR，零依赖范围不做）。插件自定义的说话人容器只读字面量或显式 `_()` 标记，运行时拼接或自绘的文本看不到；Ren'Py 自己的 screen 文本（含 quick menu 的 Back / Auto / Skip / Hide / Menu）从 0.84 起会进入字典。

Ren'Py 的安装产物是一个文件：`install` 写 `game/yakusha_translation.rpy`，`uninstall`
同时删掉它和 Ren'Py 运行后自动编译的 `game/yakusha_translation.rpyc`；原脚本一个字节
都不动，删文件即恢复。

## RGSS（XP / VX / VX Ace）

本机实测三款 RGSS 商业游戏，按 XP（RGSS1）、VX（RGSS2）、VX Ace（RGSS3）各一款计，分别记作
XP-A、VX-A、VX Ace-A。三款都是日文原版，玩家侧流传的中文补丁来自第三方，所以那批中文既不是
本项目的译文，也不能拿来当校对参考。仓库里不存它们的任何文本，也不存归档副本——下面的数字
全部来自本机临时解包。

| 项目 | XP-A（RGSS1） | VX-A（RGSS2） | VX Ace-A（RGSS3） |
| --- | --- | --- | --- |
| 数据布局 | `Data/` 下的 `.rxdata` | `Data/` 下的 `.rvdata` | `Game.rgss3a` 归档（644,284,359 字节） |
| 数据文档 | 73 个 | 23 个 | 394 个（`Data/` 399 个条目：398 个 `.rvdata2` + 1 个非数据 zip） |
| 唯一串 / 出现次数 | 5,316 / 9,195 | 733 / 7,456 | 31,730 / 49,732 |
| `undecodable` | 0 | 0 | 0 |
| 安装条目 | 5,316 | 733 | 31,730（0.18 实测） |
| 运行时证据 | 产品化截图（仓库外） | 产品化截图（仓库外，2026-11-15） | 早期真机验收 |

XP-A 与 VX-A 是 0.82 补的基线：两者都走完 `scan` → `extract` → `translate`（`mock`）→
`verify` → `install` → `launch`。XP-A 启动后进入对话框，画面里出现 mock 的「译:」前缀；
VX-A 的 hook 日志记录 `drawn: 译` 与 `drawn: :`，2026-11-15 亮屏后重截的产品化截图可见
「译:観衆」与「译:「姫様～～～！！」」，与日志一致。

VX Ace-A 是打包发行（只有 `.rgss3a`，没有 `Data/` 目录），所以它验的是两条读取路径里的归档
那条：`.rxdata` / `.rvdata` / `.rvdata2` 都在归档里，工具先按 `RGSSAD` 头解出目录，再逐个文档
解 Ruby Marshal（`src/engines/rgss/archive.js:343`、`src/engines/rgss/marshal.js:91`）。抽取按
文档名排序后再遍历，所以同一款游戏解包成 `Data/` 目录时给出的是同样的顺序与计数，磁盘版和
打包版不会产生两份不同的字典。

抽取只收玩家真正读得到的位置：事件指令 `401`（台词）、`405`（滚动文字续行）、`102`（选项
标签）、`101`（说话人名）、`320`（改角色名），加上数据库文档的 name / description 一类字段，
以及 `System` 里的游戏标题、货币单位与四张术语表（`src/engines/rgss/extract.js:339`）。为什么不收
`402`、编辑器注释和 `@note`，见 [design.md](design.md) 的「文本面覆盖」。

**0.18 起有运行时交付（原生注入器）。** `capabilities.runtime` 现在是 `"inject"`：
`install` 往 `<game>/yakusha/native/` 放 4 个组件（0.71 起自动选择原生层；`--native` 是兼容别名）（`yakusha_rgss_hook.dll`、
`libunwind.dll`、`yakusha_injector.exe`、`bootstrap.rb`）加上按字典生成的 `dictionary.txt`
与记录组件 SHA-256 的 `manifest.json`，游戏自身文件一个字节不改；装了以后 `launch` 通过
`yakusha_injector.exe` 启动 `Game.exe`，`uninstall` 删掉这个目录即还原；`doctor` 的
`install` / `runtime` 检查都转为 `ok`。机制与覆盖边界见 [design.md](design.md) 的
「RGSS 为什么用原生注入器」。所以上表证明的是三版各一款的"读得到、翻得了、校验得了"；
运行时效果也只在这三款样本上验证过——**不是**对整个 RGSS 家族的验收。

文本里的控制码仍是反斜杠一族（`\i[n]` 图标、`\c[n]` 换色、`\v[n]` 变量、`\!` 停顿……VX Ace-A
实测共 23 种；XP-A / VX-A 未单独统计），所以 tokenize、校验、运行时查表直接复用 MZ/MV 那套
`src/core/textkey.js`，没有为 RGSS 另写一套（见 [design.md](design.md) 的「RGSS 控制码」）。这也让 `scan` 打印的是
`data files:` 而不是 `scripts   :`——RGSS 数的是数据文档（`bin/yakusha.js:137`）。

RGSS 的根目录形状是 `Game.ini` + `Data/`，或者启动器 `.exe` + 一个
`.rgssad` / `.rgss2a` / `.rgss3a` 归档；`findRgssRoot` 往下最多 3 层找这个形状
（`src/engines/rgss/project.js:282`），`detect` 还会先从你给的目录往上找最多 3 层，所以指到启动器
目录、`Data/` 或游戏的子目录都能命中。引擎版本不是读版本号，而是按归档扩展名 → `Game.ini` 的
`Library=` → `Scripts=` 的扩展名 → `Data/` 里的文件扩展名依次推断
（`src/engines/rgss/project.js:309`）。`Game.ini` 按字节判编码：严格 UTF-8 优先，含假名或
`Library=...rgssNNNj.dll` 时按 Shift_JIS，否则 GBK（0.82 修复：无假名的日文标题不再被 GBK
误解，例如 `Synthetic Quest体験版` 仍能得到正确标题）。

**这不等于对 RGSS 全家族的运行时验收**：三版各只有一款样本，三个版本的验收基线仍未定；
带可执行文件保护壳的样本没有尝试注入。XP / VX 的读取与交付由真实样本和合成夹具共同覆盖，
运行时画面都已有产品化截图（仓库外，2026-11-15）。

## Kirikiri（KAG）

本机实测的是若干款 Kirikiri / KAG 游戏的 `.xp3` 归档，只按「一批」计：仓库里不存它们的
文本，也不存归档副本——下面的结论来自本机临时解包，游戏名一律不记录。仓库内的
Kirikiri 测试夹具全部是手写的合成数据（见 `test/krkr-fixture.js`），真实归档只在仓库外完成验证。

抽取面（`src/engines/krkr/extract.js:57`）：每个 `.xp3` 归档都读（`src/engines/krkr/xp3.js:248`），
归档里的 `.ks` 脚本按行抽文本，`.tjs` 脚本只计数不读内容——TJS 是编程语言，不理解代码就
翻译其中的字符串不安全（`src/engines/krkr/extract.js:1-19`）。`.ks` 的编码先按 BOM 识别 UTF-16LE / UTF-16BE（本地化组的场景文件常见），否则先按
UTF-8 严格解码、失败再按 Shift_JIS 兜底，仍解不开的字节记 `undecodable`，损坏的脚本
不影响其余文件（`src/engines/krkr/ks.js:13-44`）。

XP3 索引只读标准格式：索引体以 `File` 开头的是标准索引；本地化发行版里见到的修改版
索引（`Hxv4`）明确不支持，报 `E_UNSUPPORTED` 而不是猜（`src/engines/krkr/xp3.js:76-84`）。
加密变体（krkr2 的逐文件密钥、krkrz 的 cxdec）同样不碰，见 [design.md](design.md) 的
「Kirikiri 的 patch 覆盖归档」。

`.ks` 的文本面规则见 [design.md](design.md) 的「文本面覆盖」；行内控制码是方括号 KAG
标签（`[r]`、`[er]`、`[emb exp=...]`），转义是 `[[`，与 MZ/MV 的反斜杠一族完全不同，
所以 Kirikiri 带了自己的 tokenizer（见 [design.md](design.md) 的「Kirikiri 控制码」）。

**Kirikiri 0.74 起有 patch 覆盖归档交付层。** `capabilities.runtime` 是 `"patch"`；
`install` 写 `data/patch.xp3` 与 `yakusha/krkr-patch.json`，`uninstall` 只删这两个文件；
`doctor` 装前 `install info` / verdict `not-installed`，装后 `install ok` / `runtime ok` / verdict `ready`。
游戏自己的 `data.xp3` 从不修改。

图片菜单验收补充：`yakusha images` 在真实隔离副本中识别出标题界面资源，并报告尺寸与可解析脚本引用。使用本地 Tesseract 对标题按钮生成待审核 JSON，实测平均置信度只有 18.49%，人工修正了可见日文并删除一个装饰性误识别段，结果标记为 `approved`。人工制作的中文 `title_bt_newgame.png` 通过 `yakusha/image-overrides.json` 安装进同一个 patch 归档，`install` 返回 `imageEntries: 1`，回读的 XP3 条目与替换图字节一致。审核记录中的原图 SHA-256 与归档再次校验，尺寸不一致或源图变化都会拒绝登记。随后使用 Locale Emulator 启动，进程和可见窗口标题检查通过；`uninstall` 后 `doctor` 回到 `not-installed`，原始 XP3 SHA-256 不变。OCR 只生成待审核记录，图片文字仍需要人工制作或确认，工具不会调用模型或自动猜测覆盖位置。

根目录形状是目录里（或其 `data/` 子目录里）放着 `.xp3` 归档；`findKrkrRoot` 往下最多 3 层
找这个形状，同层出现多个项目报 `E_MULTI_ROOT` 并列出候选（`src/engines/krkr/project.js:99-114`），
`detect` 同样先往上找最多 3 层。游戏标题与引擎版本 0.13 都不解析——它们在被加密或可选的
配置文件里（`src/engines/krkr/project.js:116-145`），`scan` 的表头里只有条目数。

**抽取验收与交付验收要分开看**：抽取用的是真实归档；交付层的 install/uninstall/doctor 在合成夹具之外，
0.74 还在一个真实商业归档的副本上做了写入/回读验收——`install` 生成的 `patch.xp3` 只有一个改写过的
`.ks`，条目 adler-32 校验通过、改写后的标记文本能读回，游戏自己的 `data.xp3` SHA-256 前后不变，
`uninstall` 后归档与清单消失、doctor 回到 `not-installed`。0.74 当时还缺启动游戏看画面的运行时验收
（当时的 headless 环境无法开窗）；这项后来在 0.77 补上：在同一款商业游戏上 install 后启动，对白两处出现
mock 的「译:」前缀，`uninstall` 只回收 `patch2.xp3`，原 `data.xp3`、`patch.xp3` 与 exe 字节不变
（见 [evidence.md](evidence.md)）。

0.16 复查时用真实商业归档复核了读取器：修复了索引容器头与条目起点的两处
0.13 误读（读取器现按 zlib 头特征自动判位 9 / 17 字节两种布局），并给 `.ks` 解码补上
UTF-16 BOM 识别；修复后两款真实归档的每个条目 adler-32 与长度全部校验通过，此前
被记成 `undecodable` 的 UTF-16 场景文件现在正常解码。改版索引（`Hxv4`）与变换头
归档维持 `E_UNSUPPORTED` 干净报错（见 DEVLOG §6 的 0.16 段）。

## 不支持的引擎

Unity/Godot 等其它引擎。
