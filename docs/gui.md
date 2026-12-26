# GUI 设计与用户流程（Electron 外壳，0.14 起；0.72 重做界面；1.2 起 Calm Workbench；1.3 起四页工作台；1.4 起中英双语；1.5 起 COMPASS；1.6 起翻译质量工作台）

## 玩家版预览（未发布）

### 存档兼容与默认界面（2026-12-26 范围校正）

默认「我的游戏」首页只保留翻译主线和只读状态：扫描、提取、翻译、校验、安装/卸载、本地双入口与原版共用同一份存档、目录搬迁、更新、启动和桌面快捷方式。存档区域仅显示「原版与中文入口直接共用游戏自身存档；首次设置双入口会保留安全备份」这一只读事实，不提供手动备份、打开备份、外部存档目录管理、独立中文版或存档迁移操作；安装首次设置仍会在内部校验本地存档并创建安全备份。旧 `yakusha/save-paths.json` 缺失、损坏或指向失效目录时，默认安装、重装、启动、创建快捷方式、更新和卸载均按游戏自身存档路径完成，不删除、迁移或改写旧配置、备份与存档。

独立中文版、双向存档迁移、外部存档目录与手动备份已于 2026-12-26 冻结为兼容维护，不属于默认产品与后续开发方向。下面保留历史操作说明与实测事实；旧 schema 1/2、既有备份格式、旧 GUI IPC/CLI 与引擎层显式接口仍兼容，但默认界面不再提供入口。

### 独立中文版与双向存档迁移

> 冻结兼容说明：默认界面已撤下本节的创建副本、迁移存档及外部目录入口；以下保留历史行为与旧副本兼容说明。旧副本、备份和配置不会被自动迁移、删除或重写。

日常切换语言建议继续用同一目录的双入口。旧版本中想分开保留两份进度时，可在 Windows 版「我的游戏」里使用以下兼容操作；默认界面已撤下入口，以下仅保留历史与兼容说明。支持 MV、MZ、RGSS、Kirikiri 和 Ren’Py 的已知本地存档布局。**先关闭两边的游戏，另行备份重要进度。**

1. **创建副本（可选）**　打开已有保存译文的游戏，点「创建独立中文版」，核对游戏程序。在保存对话框中选游戏目录以外的位置，输入尚不存在的新文件夹名，无需先建目录。请预留整份游戏的磁盘空间。副本使用已保存的译文生成中文入口，跳过工作目录和已识别的存档位置。完成后点「重新预览」比较存档。
2. **已有副本**　点「迁移存档」，选择另一份同版本游戏的目录。默认从当前游戏复制到所选目录。要把中文版进度带回原版，核对两行路径，必要时点「交换来源和目标」。交换或重新预览会清空勾选。预览不写入存档。
3. **逐项选择**　只可勾选「仅来源有」和「冲突」的文件，初始全部未选。冲突表示同路径内容不同，请自行判断需要哪份进度。仅目标有、内容相同和无法判断的文件均保留。缩略图需单独勾选。部分 Kirikiri 游戏将进度附在 BMP 末尾，检测到这类附加数据时会将整个 BMP 列为槽位，请同时核对配套系统文件。系统数据可能包含偏好设置或跨槽进度。
4. **确认复制**　点「复制所选文件」，再次核对方向和覆盖数。写入前会复查预览并在目标资产目录的 `yakusha/save-backups/migration-*/` 备份已识别的本地文件。文件变化后请重新预览。写入失败时会尝试回滚，若提示回滚不完整，请按提示路径取回备份，按相对路径恢复。

**全局索引不能合并。** MV/MZ 的全局索引控制读档列表。复制整份索引可能让目标独有的槽位不再显示，跳过也可能使新槽位不可见。请保留备份，核对索引和对应存档后再操作。工具不会自动发现文档、AppData、云端或第三方插件配置的存档路径。旧版本可在首页为每个游戏添加最多 8 个外部存档目录（添加顺序用于迁移配对）：只扫描每个目录第一层中符合当前引擎存档命名的普通文件，拒绝链接、硬链接、游戏目录本身、重复目录和相互包含的目录。单个外部目录的条目在预览中显示为 `external/...`，多个目录按顺序显示为 `external/1/...`、`external/2/...`，备份保存在快照的对应 `external/` 子目录。旧版本已配置多个目录时可点「管理外部存档目录…」逐项上移、下移、移除或继续添加；默认界面不再显示这些操作。迁移外部存档时两边必须配置相同数量的外部目录并按顺序配对；创建独立中文版不会继承原版的外部目录配置。迁移不会持续同步、转换格式或合并云端进度。

### RGSS、Kirikiri 和 Ren’Py 双入口

在 Windows 版首页选择已保存译文的游戏。若已安装旧式翻译，先关闭游戏并还原。两个入口沿用游戏自己的存档机制。第一次切换语言时，建议先读旧档，再另存到空槽，确认两个入口都能正常读取后再继续游玩。

首页只读显示游戏目录内已识别的存档路径和槽位数；首次设置双入口会在内部自动创建安全备份，默认界面不提供手动备份、打开备份、外部目录或迁移操作。每次备份在 `yakusha/save-backups/` 下新建目录，保留相对路径；旧版本产生的 `external/`、`external/N/` 等历史备份格式保持可读，默认流程不会读取或依赖旧的 `yakusha/save-paths.json`。恢复前先关闭游戏，再按原相对路径手动复制回游戏目录。

| 引擎 | 游戏目录内的备份范围 |
| --- | --- |
| RGSS | 根目录及 `Save/` 下的编号存档，支持 rxdata、rvdata、rvdata2 |
| Kirikiri | `savedata/` 下编号 BMP、常见 KAG 数据和记录文件。部分游戏把存档写进缩略图，请保留 BMP |
| Ren’Py | `game/saves/` 下的存档及 persistent。自动和快速存档一并备份，槽位数只统计普通存档 |

**备份范围有限（历史兼容说明）。** 未识别到本地槽位时，游戏可能把进度保存在用户文档、AppData、云端或自定义目录。默认界面不提供外部存档目录管理；旧版本最多 8 个外部存档目录的配置（`yakusha/save-paths.json` schema 1/2）及其 `external/` 备份仅作为冻结兼容能力保留，默认安装、启动和快捷方式不读取或依赖它，也不会修改旧配置、备份或存档。请另行备份未配置的云端或其他自定义位置，工具不转换存档。单独解压的便携补丁没有自动备份步骤，导出 ZIP 不含本地存档、外部存档或备份。

- **本机使用**　点「设置双启动入口」，选择游戏程序并确认。程序旁的 `YakushaPatch` 文件夹中会出现「启动中文版.exe」和「启动原版.exe」。首页也可以分别启动。常规安装仍可用。若已启用双入口，再次应用会沿用双入口模式。
- **离线分享**　点「导出汉化补丁」，核对程序、译文数和未译数，保存完整 ZIP。接收方需要 Windows、.NET Framework 4.x 和匹配版本的可写游戏目录。将整个 `YakushaPatch` 解压到游戏程序旁，两个入口都能独立使用。无需工作词典、Yakusha 主程序、模型或账户。
- **切换与更新**　先关闭游戏，等当前入口退出。若上次异常退出，用同一版「清理临时补丁.exe」清理。文件内容不匹配时会停止，保留文件供核对。自行解压的包应整目录移走后再换新版，避免混入旧缓存。应用安装的版本请用首页卸载，旧包会保存在 `yakusha/previous-launchers-*/`。应用不会接管同名外部目录。

| 引擎 | 中文入口 | 使用限制 |
| --- | --- | --- |
| RGSS | 临时放置随包校验的原生组件与运行词典，游戏退出后移除，保留诊断日志 | 受系统运行环境和游戏版本影响。目前实测 VX |
| Kirikiri | 运行期间使用空闲的 XP3 补丁名加载剧本与已配置的图片，退出后清理 | 如需日语区域，应用内配置 Locale Emulator。离线使用时在包内 `locale.txt` 写入本机 `LEProc.exe` 的绝对路径 |
| Ren’Py | 仅对中文进程设置脚本搜索路径和语言。日语语言包会在日语显示层加载中文 | 需要引擎支持 `RENPY_SEARCHPATH`，原版语言由游戏偏好决定。游戏可能在包内生成编译缓存 |

补丁未签名。程序和资源摘要用于发现版本差异，不能证明来源可信。包内可能含原文、译文、脚本、图片和原生组件，请仅分发有权分享的内容。不要在中文进程运行时绕过启动器直接打开另一个游戏实例。三引擎目前仅支持完整包更新。

### 独立汉化补丁

Windows MV/MZ（含支持的单脚本 MV）有已保存的译文和本地游戏程序时，在首页点「导出汉化补丁」。确认游戏程序、译文数和未译数，保存 ZIP。可导出部分译文，缺译内容保留原文。若校验报错，请先在词典中修复。

补丁含离线运行组件、版本信息、匹配所需的原文、译文及场景译法。游戏本体、作者的存档、工作词典文件和服务配置不会打包。请仅分享有权分发的内容。程序未签名，请确认来源可信。文件校验用于发现内容变化，不能证明发布者身份。

1. 玩家需要 Windows、.NET Framework 4.x 和同版本原版游戏。先关闭游戏，若已有 Yakusha 本地安装请先还原。解压后让 `YakushaPatch` 文件夹和游戏程序同级。
2. 双击文件夹中的「启动中文版.exe」。首次安装会核对游戏程序、核心脚本、数据文件、入口和补丁运行文件，并将标准 `save` 下已有的存档和常见缩略图备份到资产目录的 `yakusha/save-backups/`。游戏目录需可写。无需安装 Yakusha、连接模型或配置密钥。
3. 直接打开游戏原程序可游玩原版，两个入口共用存档。更新译文时先关闭游戏，用同一游戏版本的新包替换 `YakushaPatch` 文件夹，再启动中文版。版本不符请先找回匹配的包，勿强行覆盖。
4. 移除时先运行「卸载补丁.exe」，确认成功后再删除 `YakushaPatch` 文件夹。卸载会还原入口并保留存档和备份。若有人改过入口或已安装的翻译脚本，程序会停止以保护现有文件。

### 差分更新与桌面快捷方式

**制作更新包**　在首页点「导出汉化补丁」，勾选「仅导出差分更新包」，选择上次导出的完整 ZIP，另存为 `YakushaUpdate.zip`。Windows 五引擎均支持；同时保留这一版的新完整 ZIP，后续还要用它作为基准。请勿重新压缩基准包。不同游戏版本、引擎、译文或补丁载荷没有变化时不会导出。差分按运行载荷的字节生成，可能包含变更附近的原文和译文，请仅分发有权分享的内容。单份载荷超过 128 MiB 或差分包超过 160 MiB 时请使用完整包。

**玩家更新**　先关闭游戏。将更新包里的 `YakushaUpdate` 文件夹解压到原有 `YakushaPatch` 旁边，运行「更新汉化.exe」。更新器要求 `YakushaPatch` 已安装对应旧版完整包、游戏程序与数据版本匹配、旧载荷未被修改，且不是由 Yakusha 首页管理的本地双入口（本地双入口请在首页更新或使用完整包）。校验通过后离线更新补丁载荷与清单，成功后仍从原快捷方式或「启动中文版.exe」进入。可移除 `YakushaUpdate`。若此前未安装、跨过多个版本、缺少匹配基准、旧载荷损坏或路径异常，请使用相同游戏版本的最新完整补丁。差分包不会升级旧启动器本身，也不会改动游戏程序、数据、存档或已有说明。

**创建快捷方式**　Windows 五引擎通过 Yakusha 设置本地双入口后，在游戏首页点「创建桌面快捷方式」。RGSS、Kirikiri 和 Ren’Py 的链接指向游戏目录内的 `YakushaPatch/启动中文版.exe`，需要保留整个补丁目录。仅解压 ZIP 的玩家没有本地安装记录，五引擎的完整包均提供「创建桌面快捷方式.exe」，MV/MZ 的更新包也提供；RGSS、Kirikiri 和 Ren’Py 的更新包不含该工具，可继续使用已有链接或完整包。双击后先校验游戏程序、补丁运行文件和中文启动器；缺失、被改动或路径异常时停止并保留原文件。快捷方式指向中文启动器，使用游戏图标，参数为空。重复创建会复用已有链接；同名其他文件或指向不同目标的链接会保留并另建编号链接。移动目录后请重新创建快捷方式。Yakusha 首页创建或复用的快捷方式记录在游戏目录的 `yakusha/desktop-shortcuts.json` 中；通过首页卸载（含 MV/MZ 本地双入口与 RGSS、Kirikiri、Ren’Py 便携安装）时，只有实际移除当前安装且不是 `--dry-run` 才清理，并重新读取每条仍存在的普通 `.lnk`。默认清理由 `portable-runner.exe --unlink` 核实链接直接位于当前用户的 Windows Desktop Known Folder（支持桌面重定向/OneDrive、中文与空格、长路径与 8.3 短路径及大小写）内，再核对目标、工作目录、图标路径与索引及空参数全部匹配后删除；清单中的路径或普通环境变量不能改写默认桌面目录。桌面之外、相邻前缀目录、子目录、经 junction/symlink 到达的项、硬链接、路径遍历、手工改过、参数非空、损坏、目录或链接项以及未记录的桌面文件都会保留；缺失或不匹配的记录从清单清除，删除失败的记录保留供重试，且不会撤销已完成的文件卸载。仅解压 ZIP 创建的链接没有本地安装记录，仍由玩家自行移除。

### 双入口和存档

Windows MV/MZ 玩家可直接添加平时游玩的游戏目录，关掉游戏再安装翻译。桌面版在检测到本地游戏程序时默认设置双入口。旧版已安装的游戏可点「设置双启动入口」。安装预览显示目标程序和存档数。有多个程序且无法确定目标时，先选择启动程序，再安装。更换目标后重新设置双入口。

- 原游戏程序保留原语言，同目录下的 `启动中文版.exe` 打开中文。两者共用同一个游戏程序和进度，退出游戏再切换语言。游玩时无需打开 Yakusha，也无需模型服务。搬迁时请移动整个游戏文件夹。
- 首页只读列出标准 `save` 目录的槽位和路径，并说明与原版共用存档。首次设置双入口前，仍会将已有的 MV/MZ 存档、全局索引、配置、常见缩略图及备份文件复制到资产目录下的 `yakusha/save-backups/` 作为内部安全备份。默认界面不提供手动备份、打开备份、外部存档目录或迁移操作；旧的外部目录配置与备份格式仅作冻结兼容保留。
- 「卸载翻译」保留词典、存档及备份。同名启动器来自其他程序或被改动时不会覆盖或自动删除。若已有独立副本，两个目录的进度不会自动合并。

命令行可用 `yakusha install <游戏目录> --dual --exe Game.exe`，加 `--dry-run` 预览。单一程序可省略 `--exe`。首次不传 `--dual` 仍沿用旧式插件安装，已有双入口的游戏再次安装时保留双入口。用 `yakusha launch <游戏目录> --original` 启动原版。

### MV 单脚本封装

把含启动程序的文件夹拖到主页即可。首次识别到英文区域设置时，原文语言预选英语。手动切换后，重新打开游戏会沿用已保存的选择。英译中可选本机 Strata，Sakura 预设只用于日译中。

安装确认会提示备份 `index.html`。请先关掉游戏，再安装并重新启动。若安装后自行编辑过入口，卸载只移除工具添加的脚本标签，保留修改和原备份。若标签本身被改动，需先核对入口和备份，工具会拒绝覆盖冲突文件。

### Ren’Py 日文语言包

在「我的游戏」首次添加带有独立日文脚本的游戏时，可以选择「游戏原始脚本」或「日文语言包」。取消后可点「准备游戏文本」再次选择。选日文包会自动将游戏原文设为日语，之后扫描和增量更新沿用该来源。已有词典不会被自动切换，试用另一种来源请使用独立副本。

安装后，从 Yakusha 启动会为该进程选择日文。直接启动时请在游戏内选日语。运行时只对已匹配的日文显示文本应用译文。支持范围见 [M8 说明](release-m8.md)。

### 场景对白

在「词典 → 场景对白」按事件顺序查看原文和译文。旧版词典建议先重新提取，补齐消息框位置。可以搜索场景、说话人或任一语言的文本，悬停在场景标题上可查看文件位置。每页显示 20 处，点击「查看前后句」可在同一段内各看最多三句。

- 「重复原文」列出一句话出现的各个位置。「编辑通用译文」会影响所有使用通用译文的位置。
- 已翻译的 MV、MZ 普通事件对白可以选择「只改此处」。保存时检查控制符、占位符、换行及词典版本。选择「恢复通用译文」可移除单处修改。首次使用这一功能后请重新安装插件并重启游戏，嵌入模式每次修改后都要重新安装。
- 「称谓与自称」按日文关键词筛选。「质量提示」列出可能省略的称呼、自称、残留假名、术语偏差等。自然省略也可能触发提示，工具不会据此强制改写。游戏内没有明确姓名栏时，说话人来自标签或消息框首行的有限证据。
- 单处译文只保存在本项目词典内，按原文和事件位置精确匹配。增量更新时位置变化需重新检查，导入其他项目的翻译记忆不会带入单处译文。RGSS 运行时只使用通用译文。Kirikiri 和 Ren’Py 暂无此场景视图。

### 本机 Strata · Qwen4

在 Strata 中启动 Qwen4，等模型加载完毕。打开「设置 → 服务」或「设置 → 备用服务」，选择 Strata，核对地址后点击「获取模型」。确认模型名，测试连接并保存。Sakura 和 Strata 的常用端口都是 8080。若模型列表只返回另一套服务的常见模型名，界面会提示检查端口，不会自动填入。

主服务和备用服务均可调整输出上限与推理强度。选择预设后默认关闭推理，使用常规翻译提示词和项目术语表。建议先用默认值试译，在「翻译监控」检查请求成功率、缓存与推理用量。多槽服务可在命令行指定并发数。

桌面端集成验收使用 `node tools/gui-acceptance.mjs --strata-test http://127.0.0.1:8080/v1 --timeout 90000`，按实际端口修改。该命令要求服务已在本机运行，只发送合成样例。

### 本机 Sakura

1. 启动自己的 Sakura v1 服务，在首译向导或「设置 → 服务」选择 Sakura。核对地址和端口后点击「获取模型」。只有一个模型时自动选中。
2. 点击「测试连接」，查看实际日语短句的中文试译，再保存。Sakura 使用专用日译中模板，不使用通用提示词、密钥和推理设置。保存时保留其他模型的输出预算。
3. 要保留现有主服务，可在「设置 → 备用服务」单独配置 Sakura。在「词典 → 未译」选择范围和备用服务，确认后才会发送。行号不匹配会显示在「翻译监控 → 请求明细」，拆批后仍无法对应的条目留在未译列表。

开发验收时显式指定本机地址，例如 `node tools/gui-acceptance.mjs --sakura-test http://127.0.0.1:8080/v1 --timeout 90000`。脚本使用临时配置和合成日文，覆盖首译向导、两种服务设置、真实试译、批量翻译、监控、控制符和已过滤条目的手动补译。

### 翻译监控

从顶部「翻译监控」查看本机历史，或从「我的游戏」点「翻译监控」只看当前游戏。翻译期间可切换页面，不会中止任务。可按游戏、最近 1/7/30 天、阶段、服务、请求模型和响应模型筛选。正文、词典补译、OCR 文字、单条试译和连接测试分别记账。试译只统计建议是否通过，不代表已写回词典。

- **概览**显示翻译进度、Token、速度、质量和费用。HTTP 2xx 与整次请求的译文全部通过校验分别计数。已取消请求单列。首次通过率按首次送译条目计算，最终完成率包括术语精确匹配和本地排版。已保存任务的异常标签可打开当前游戏对应的未译分类。分类反映当前词典状态，已补回条目不会再出现。
- **运行趋势**按时间显示校验通过的条目速度、峰值并发、延迟、Token 和异常分布。每秒 Token 按任务经过时间计算，包含等待。同步接口无法计算首 Token 延迟。
- **请求明细**按原始批次排列，箭头连接拆分或重试前后的请求编号。可检查每次的 HTTP 状态、校验通过数、排队时间、请求耗时、校验耗时、用量、模型和结束原因。
- **模型对比**按翻译阶段和文本、提示词、术语等基线指纹匹配历史任务，支持比较独立副本。显示的是接口上报的模型名。此页不会读取路由日志或发送测试请求。

缓存命中率只取同时报告缓存读取量和正输入量的请求，以读取总量除以输入总量。例子中两次输入 100 和 900，读取 80 和 180，命中率为 26%。若第三次未报缓存，则覆盖率为 2/3。总 Token 只加输入和输出，推理与缓存不重复计费。分项合计仅含已上报数值，任一次缺少完整用量时不计算总量与费用。费用采用确认翻译时填写的每百万 Token 综合单价，单位与所填价格一致。

监控历史保存在本机配置目录的 `logs/monitor`，最多保留 60 个已结束任务。只在界面中关联游戏库显示名称。导出的 JSON 包含时间、模型、参数、统计值、匿名指纹和请求编号，不包含原文、译文、请求头、提示词、密钥或游戏路径。清除历史会移除所有游戏的监控记录，保留当前运行的任务、词典和此前单独导出的文件。命令行任务不会自动写入桌面历史。

### 更新 MV 游戏的道具和金钱提示

对于使用 `GetInformation` 的 RPG Maker MV 游戏，在「我的游戏」打开游戏并点「检查新增文本」。已有译文会保留。打开「词典 → 未译」，搜索 `GetInformation` 可只补译这些提示。完成后重新安装补丁，关闭并重新启动游戏。

编辑时保留图标、颜色、换行、名称、数量、描述和货币单位的原有顺序。模板会在游戏启动时读取，修改后需要重启才能看到变化。遇到缺少变量的译文，游戏会保留该提示的原文。

### 调整输出上限与推理强度

在「设置 → 服务」或「设置 → 备用服务」展开「输出上限与推理强度」。初次使用可保留默认值。出现「推理耗尽」时，如果服务支持，可先将推理强度设为低，或将输出上限从 4096 调到 8192，测试连接后再保存。提高上限可能增加费用。连接测试使用当前表单，正式翻译使用已保存的参数。两套服务分别保存。

### 首次翻译自动化

1. 在「我的游戏」添加游戏，软件自动提取文本。首次使用时先配置主服务并选好语言，然后点击「开始翻译」。如果出现读写权限提示，请检查游戏目录是否可写。
2. 有同一游戏、同一目标语言的旧版 `yakusha/dictionary.json` 时，可在确认框选择。复用数量、冲突、待译范围和文本用量估计随之更新。仅匹配原文及上下文并通过检查的译文可复用。复用冲突不会覆盖现有译文，仍为空的普通条目会进入待译范围。希望逐条挑选时请先用「翻译记忆」。取消确认不会应用复用结果。
3. 确认主服务、模型和条数上限。上限只限制复用后剩下的待译文本。简单翻译中所有文本都能复用时不请求模型。勾选「全部文本译完并通过校验后自动安装」可展开安装影响说明。默认不安装，每次续译均重新选择。
4. 点击一次「开始翻译」后，程序应用复用结果，优先处理数据库名称，把名称和已保存术语用于正文，按已有策略拆批恢复，校正新译文并校验完整性。日文 RGSS VX 会补上缺失的三个标准标题菜单标签。自动推断的名称用于本次翻译，不覆盖手工术语表。
5. 首页汇总复用、冲突、参考术语、补充菜单、本次翻译、恢复、校正、剩余未译和校验结果。恢复数已包含在本次翻译数中。校验建议留到译后检查，校验错误阻止安装。预选安装后会再核对游戏可提取文本和词典、术语表版本。发现文件变化请重新检查文本。

暂停、余额不足、未译、校正失败或 OCR 失败均不会触发自动安装。可从首页继续，服务过滤的文本需在词典中主动选择补译。程序不会自动切换备用服务。OCR 模式的图片识别与图片替换仍按已有流程处理，文本校验不代表已完成图片视觉审核。

### 翻译记忆与版本更新

更新游戏后，在「我的游戏」重新检查文本。如果游戏不再使用部分词条，主按钮会提示「检查版本更新」。也可以从游戏页或词典页打开「翻译记忆」。把新版本放在另一目录时，先添加并提取新版本，再选择旧版本的 `yakusha/dictionary.json`。建议选择同一游戏、相同目标语言的历史词典，旧格式没有可靠的目标语言标识。

1. 预览在本机重新提取当前游戏的文本，显示保留、可复用、疑似改写、将归档、跳过冲突和待译数量。预览不修改文件，也不访问翻译服务。
2. 仅复用原文完全相同且通过控制符、格式与锁定术语校验的译文。有记录的引擎和说话人必须匹配，有上下文记录时要求至少一处重合。未保存上下文的旧词典需自行核对。当前已有译文、人工清空、已标记待审、存在不同历史译法等情况会跳过。可取消勾选任意匹配项。搜索和类别筛选只改变显示范围。
3. 点击「应用更新」，所有页的勾选项一起生效。旧版移除的原文和译文保存在同一词典的 `retired` 字段，不进入待译、校验或补丁。重新出现的原文可在下次预览复用。通过术语表添加的脚本标签继续保留。不要先执行 `extract --prune`，该命令会直接删除失效条目。
4. 有唯一位置指向不同原文时，界面显示「疑似改写」及旧译对照。位置本身不能证明含义相同，不会将旧译写给改写后的原文。只处理本次版本变化时，打开「词典 → 未译」，选择「版本新增或改写」再确认补译。首页继续翻译会处理全部符合条件的待译项。翻译后重新校验并更新已安装的补丁。
5. 应用后可重新打开翻译记忆，确认「撤销上次更新」。每款游戏在当前会话中仅保留最近一次更新的快照。词典或术语表已改动时拒绝撤销，避免丢失后续工作。撤销只恢复词典，不恢复游戏版本、补丁或外部词典。

词条详情显示新写入的模型、人工、术语或历史词典来源。历史来源使用词典内容哈希的前 12 位，旧词条无来源时不推断。翻译监控按应用时的空缺数计算离线复用率，单列冲突和归档，不计入模型请求或提示缓存。历史任务不因后续撤销而消失。

### 处理未译文本

1. 打开「词典 → 未译」。可按「服务过滤」「推理耗尽」「输出截断」「网络异常」「请求失败」「校验失败」「无错误记录」查看数量，搜索会同步缩小统计和补译范围。服务可能过滤整批请求，不能据此认定每一行都有问题。
2. 选中一行可以手动编辑并保存译文。要交给模型补译，请勾选本页的目标行。没有勾选时，按钮会显示全部筛选结果的数量，包含其他页。翻页、修改筛选或重新加载词典会清空勾选。
3. 默认使用主服务。也可以打开「设置备用服务」，选择 Magpie 或填写兼容服务的地址、API 格式和模型。远端服务需要单独填写本次会话使用的密钥。本机服务可留空。获取模型只查询列表，试译检查会发送示例句，可能产生费用。
4. 保存后返回未译列表，核对补译按钮的范围，再在确认框中检查地址、模型、条数和费用提示。补译沿用当前提示词、相关术语和文本校验规则，只处理纯文本。已译条目不会被覆盖。若选中的条目已被其他人翻译，请重新加载词典。
5. 查看补译完成数、剩余数以及本次服务过滤、请求失败、输出截断和校验失败的条数。表格保留历史过滤标记，首页续译会继续跳过这些条目。
6. 若出现请求失败，在「未译原因」选择「上次补译请求失败」，仅查看上次请求出错且仍未译的条目。这个筛选只在当前游戏会话内保留，下一次补译会更新范围。再次确认后每批最多 16 条，若继续用这个筛选重试则每批最多 6 条。小批次可能增加请求次数和费用。成功后筛选结果可以为空，不会自动切换到全部未译。
7. 游戏已安装补丁时，请在译文更新后重新应用。

备用服务只在手动选择并确认补译时接收游戏文本。配置备用服务不会切换主服务，也不会在主服务失败时自动转发。

### 使用 Magpie

在首次翻译弹窗或「设置 → 服务」中选择 Magpie，从下拉列表选择模型或路由组，再点「保存服务」。灰色预填项可直接修改，默认使用兼容端点、Chat Completions 和 `http://127.0.0.1:3425/v1`。选择预设会取消勾选已保存的密钥，只查询本机网关的模型列表。若网关使用其他端口，请修改地址后点「获取模型」。列表为空或网关未启动时也可以手动输入模型 ID。

模型列表可用只代表网关已响应。点击「测试连接」会发起试译，Magpie 可按路由将文本转发至在线服务并使用相应额度。运行 `node tools/gui-acceptance.mjs --magpie-test` 可在独立配置中验证本机模型列表、预填、选中、保存和重新加载，不调用翻译接口。

### 翻译提示词

在「设置 → 翻译提示词」中编辑给模型的说明，点「保存提示词」后从下次翻译开始生效。要恢复内置说明，点「恢复默认」再保存。设置对所有游戏生效，适用于普通文本、词典单条试译和 OCR 识别后的文字翻译。图片识别服务和连接测试不使用这段说明。

默认提示词要求模型结合语境忠实翻译原文，遇到敏感或成人向用语时避免仅凭个别词拒译整段。服务仍可能过滤请求。修改提示词不会覆盖已译文本，也不会自动重发此前被过滤的批次。可从「查看未译文本」选中具体条目，确认后单条试译，核对草稿再保存。

### 人名与术语

角色候选会额外显示本地推断的关联名称和疑似译名变体。关联名称来自数据库姓名/昵称字段，以及对白中紧跟角色原文的敬称。译名变体需要在至少两条相关译文中出现，并且在同一角色的上下文中占主要比例才会展示。它们只是提示，不会自动合并。点击角色后可在「所属角色原文」填写唯一的规范角色，保存后导入和改名操作都会拒绝把同一个别名指向两个角色。一个昵称可以保留自己的译法，避免把「小爱」强制改成正式姓名。

添加游戏完成提取后，点首页「人名与术语」，也可从「设置 → 术语表 → 扫描原文」打开。在没有译文时也能查看角色、地点、装备道具等候选，按分类筛选、搜索并指定首选译名。次数按不同的原文条目统计，同一条里重复提及只计一次。角色来源包括 RPG Maker 数据库、MZ 对话框姓名、部分文字标签和 Kirikiri 的字面量说话人声明。旧版 Kirikiri 词典需要先重新提取。高频片假名至少出现于五条不同原文，仅作为候选。地图名可能是开发者内部标识。

桌面版翻译会读取游戏目录下已保存的 `yakusha/glossary.json`。精确匹配并通过校验的词条在本地填入。对本次已确认范围内的其他条目，先翻译数据库等结构化名称，后续批次按原文匹配相关译名。自动参考的数据库名至少两个字符，手动指定的译名优先。候选列表随词典生成，不会自动改写人工术语表。勾选锁定可防止导入时覆盖，挖掘操作仅添加新词。原有「从词典挖掘」用于从已有译文推测译名。

### 翻译后改名

1. 从首页点选候选，或在已保存的术语表中点「修改」。先保存其他编辑草稿。
2. 核对原文和旧称，填写新译名，点击「预览修改」。旧称可手动指定，留空只保存术语。
3. 对照每条原文、现有译文和修改结果。仅当原文包含该术语且译文包含旧称时才列入替换。短词、部分重名、出现次数不一致和已审阅条目需要另行核对。变量和受保护标签中的命中会被跳过。勾选按条目生效，同一条内的旧称会一起替换。
4. 确认后更新项目词典和首选译名，全程离线。已安装的游戏需回首页检查并重新应用。可在设置的术语表页撤销本次应用会话中该项目最近一次改名，关闭应用或再次修改词典、术语表后不可撤销。预览之后文件发生变化时请重新加载并预览。
5. 桌面版校验和上下文审查都会检查翻译时参考的数据库名称和已保存术语，手工指定的译名优先。原文命中术语、译文缺少首选译名时会标记「术语不一致」。简称、省略和意译也可能触发提示。其他旧译名可逐一指定为旧称进行预览。脚本变量、图片文字、外部姓名框和存档内容不会被批量改写。

### 游戏库与导航

首页「我的游戏」接受整个游戏目录或游戏 exe。首次使用选择游戏，已有记录时可搜索、收藏、更换封面或移出游戏库。游戏库在本机保存最近 500 个项目和上次启动记录，封面会缩为 480 × 220 的预览图。移出游戏库只移除快捷记录和封面。顶栏主题按钮循环切换系统、深色、浅色。

顶栏支持方向键切页，Home 和 End 分别跳到首页与设置。切回某页会恢复上次滚动位置。更换游戏后清空这些位置。

选择 DeepSeek 后默认收起接口详细设置，点击「接口详细设置」可以展开。切换服务时会提示尚未保存，测试结果直接显示在按钮下方。选择 DeepSeek 会填入官方地址 `https://api.deepseek.com`、模型 `deepseek-flash` 和 Chat Completions 格式。默认读取 `DEEPSEEK_API_KEY`，在 Windows 当前进程未继承变量时尝试读取系统级变量。此变量仅用于官方 HTTPS 地址及其 `/v1` 路径，密钥不会写入配置文件。手动勾选已保存密钥时优先使用所选密钥。「服务已配置」只说明设置已保存，点击「测试连接」成功后可查看试译结果与耗时。

如果有批次失败，首页「重试未翻译条目」首次将每次请求上限缩小到 16 条，再次失败后缩小到 6 条。每次重试仍需确认，可能增加请求费用。仅含空白的排版条目按原样保留，不发给模型。

服务明确报告输出达到上限或推理用尽输出额度时，桌面版保留已接受的译文，把未完成的部分对半拆分。每个原始批次最多追加 8 次恢复请求，包含拆分后的校验重试，可能产生额外费用。单条仍超限时保留为未译。命令行默认不自动拆分。连接异常、普通 502、余额不足和服务过滤都不会触发拆分。若网关只在内部日志中说明原因，软件无法从普通 502 判断是否耗尽推理预算。

如果服务明确返回 `content_filter`，首页会单独列出受影响的条数。过滤发生在整个请求，无法据此判断哪一行触发了过滤。已完成的译文会保留，首页继续翻译时会跳过这些未译条目。只剩这类条目时点「查看未译文本」进入词典，可以逐条补译。高级工具中的显式翻译和命令行仍可选取所有未译条目。

桌面版会先保存模型译文，再离线检查本轮新译的简体中文。校正范围包括明确的繁简差异、RPG Maker 和 RGSS 的单个姓名框，以及原文、旧译名和首选译名能唯一对应的角色名。已有译文、人工精确词条、数据库名称本身、已审阅和已标记条目不参与自动校正。含控制符的行保守处理。昵称、近似读音和含义不明的译名仍需复核。

如需恢复模型原译，选择「设置 → 术语表 → 撤销自动校正」。每个游戏在本次应用会话中只保留最近一次改名或自动校正的撤销记录。关闭程序或再次修改词典、术语表后不能撤销。撤销自动校正不改术语表。

日语 RPG Maker VX 游戏的标题菜单可能来自脚本。点「补译 VX 标题菜单」会把三条常用菜单词条加入术语表草稿，保留已填写的翻译。确认后点「应用到词典」，回到「我的游戏」检查并重新应用翻译。通过术语表新增的脚本词条记为 `seeded`，在提取器实际发现它们之前，检查和清理旧词条时会保留。

1. 在首页打开游戏会扫描并将新文本合并到游戏目录的 `yakusha/dictionary.json`。已有译文保留。字典无法读取时停止自动提取。游戏更新后可以点击「检查新增文本」。
2. 确认原文是日语还是英语。点「设置翻译服务」可选 DeepSeek、OpenAI、Magpie、本机兼容服务、自定义接口或导入翻译表。演示服务只适合测试。配置模型后保存，按需在「凭据」保存密钥并明确授权使用。测试连接会发出一条日文试译，可能产生费用。
3. 确认所选服务地址和待翻译条数。未授权存储密钥时，本机回环兼容服务使用占位值 `local`，其他请求依然可能使用已配置的环境变量。云端服务会收到请求文本和所用凭据。确认框可填写每百万 Token 综合单价。日文按每字符 2 Token、英文按每字符 0.85 Token 粗估输入和输出总量，不计提示、重试、缓存和阶梯定价。条数限制按最长原文优先执行，不保证账单上限。
4. 进度区显示速度、剩余时间、最近一条原文、对应译文和失败数。可收起进度继续在窗口中查看其他页面，暂停后从已保存的结果继续。未翻译条目可以重试，关闭程序不会在后台继续。
5. 有已保存译文后，可以在首页打开「原译文对照」，用左右方向键浏览，点击「在词典中编辑」定位到当前条目。如果词典中已有未保存的草稿，会先返回草稿。全部译完后自动检查。必须修复的问题可在词典定位。单条 AI 重译只替换编辑框中的草稿，保存后才写入词典。「加入术语表」将原文和草稿带入术语表，需要确认添加和保存。
6. 确认要应用的变更，再启动游戏。再次从游戏库打开时会检查本地安装状态。需要移除时选择「恢复原版」，保留译文字典。具体变更、卸载条件和引擎限制见 [limitations](limitations.md)。
7. 点击「启动中文版」。如果有多个启动文件，选择平时用来打开游戏的程序。选择会保存在本机的游戏库，可通过「启动程序」按钮更改。需要日语区域的旧游戏时，在启动区域选择「日语区域」，Yakusha 会调用 PATH 中的 Locale Emulator `LEProc.exe`。也可以在设置的「日语区域启动器」中选择本机的 `LEProc.exe`，该路径只保存在当前桌面配置中。取消选择不会启动游戏。启动提示表示系统已接受启动请求，实际显示语言请在游戏中核对。若未找到程序或区域工具，请确认添加了包含启动文件的完整游戏目录，并按提示安装外部区域工具。

保留「高级工具」用于手动操作。原有版本记录见下。预览版新增 `openFolder`（`gui:open-folder`，仅接受绝对目录路径），共 26 个 preload API 和 20 个 IPC 通道。可用 `node tools/gui-acceptance.mjs --player-only` 在独立配置和测试游戏上运行本机 HTTP 模拟服务，验证限量、暂停、继续、应用、重载窗口及恢复原版。



> 状态：0.14 已交付最小外壳（`gui/main.js` + `preload.js` + `renderer/`，含原生目录选择、export/import/speaker/terms/config/launch 按钮、「记住密钥」（safeStorage，见 §5）、最小字典编辑器（见 §3 字典编辑分区）），长任务接口（进度事件 + 取消）随 0.14 的 runner seam 落地；0.16 起按钮可用性按 §3 的规则由 `capabilities` 驱动（`scan` 载荷新增 `capabilities`，不支持交付层的引擎灰掉 install/uninstall 并写明原因；0.18 起 RGSS 的注入交付层落地（0.71 起普通 `install` 自动选择原生注入器，不再需要 `--native`），install/uninstall 不再灰）；本文其余部分仍是演进的设计稿（完整字典编辑界面未做——已交付的是 §3 描述的最小逐条编辑器）。0.20 起渲染层另有 `test/gui-renderer.test.js` 的 stub-DOM 契约测试（0.75 起 19 条，1.1.0 起 25 条，1.2.0 起 30 条，1.3.0 起 39 条、1.3.1 起 41 条、1.4.0 起 42 条、1.6.0 起 46 条（另 gui-i18n 5 条、gui-glossary 6 条）），并在每次扫描开始时清空上一个引擎的能力位；0.57 起主进程另有 `test/gui-main.test.js` 的 stub-Electron 契约测试（0.72 起 20 条，1.1.0 起 22 条，1.3.0 起 25 条、1.6.0 起 29 条），该轮修复两条主进程接缝缺陷（取消信号从未传进 runner、「记住密钥」撞 `const` 崩溃，见 §6/§9）；0.58 起 preload 桥也有 `test/gui-preload.test.js`（11 条，1.1.0 起 12 条，1.3.0 起 13 条、1.6.0 起 14 条），钉死三方一致（桥 ↔ handlers 白名单 ↔ index.html 按钮）。0.65 起单实例锁拿不到不再静默退出：打 stderr、弹错误框并指明 profile 目录与 `--user-data-dir` 出路（见 §10 启动与排障）。0.72 重做界面（左侧导航 + 三阶段工作台），并把运行日志改成右下角 toast 摘要：详细请求、警告与结果写入 JSONL 日志文件，界面只显示一行结论和日志路径（见 §3/§5/§10）。0.73 起每条命令都跑在 `gui/worker.js` 的 worker 线程里，主进程只保留窗口、IPC、单飞与取消转发；信封、界面与按钮契约不变，另加 `test/gui-worker.test.js` 4 条跨线程契约测试。0.78 起交付卡按 `capabilities.runtime` 显示五档交付说明（L4-plugin / L4-resource / L4-inject / L4-patch / L3-only），并新增 `tools/gui-acceptance.mjs` 真机窗口走查（五引擎 install → uninstall → doctor）。1.2.0 起界面改为 Calm Workbench（左侧导航 + 项目卡 + 三阶段带 + Current task），Settings 增加 provider / model / base URL 表单与 load/save/clear 流程（`config set/unset/list`）。1.3.0 起界面收成四页工作台（Overview / Workflow / Dictionary / Settings），左栏分成 Workspace 与 Recent games 两层并可收成 76px 图标条，Settings 分 Service / Credentials / Translation / Glossary 四个标签页，底部 Log 抽屉显示日志尾部；Service 表单增加 API 格式（Chat Completions / Responses）与模型列表查询，RGSS 项目卡提供 Launch original / Launch translated 双启动。1.4.0 起界面支持 English / 中文切换：Settings 页头的语言选择器立即重绘静态与动态文案，默认跟随系统语言（中文系统首次启动显示中文），选择写入 `localStorage`，下次启动沿用；词典文案与交付卡说明也随语言切换。1.4.1 起修复首轮 GUI 评审的 Blockers：折叠图标导航补齐可访问名称与焦点样式，Settings 标签页使用 tab 语义并支持方向键，日志改为右滑全高 dialog（焦点陷阱 / Escape / 背景关闭 / 还原焦点），阶段带按 scan+extract / verify / install 真实推进，Overview 收敛为单一主 CTA 并去重项目路径，Settings 表单加宽且保存栏吸底，日志不再遮挡工作流。1.5.0 起按 COMPASS 方案重做：顶部三页导航（Workspace / Dictionary / Settings）配随页左栏，Workspace 改为单步任务卡 + Route ahead + Project Compass / Last run / Why this step，Dictionary 增加统计卡、搜索、全部/待检查筛选、表格与右侧详情，Settings 改为左表单右状态卡（Ready / Not configured / Test connection），保留 config / key / source-lang 全部既有通道。

> 1.6.0 起界面增加翻译质量工作台：Dictionary 支持全部条目编辑、All / Needs review / Translated / Flagged 四筛选、批量选择与批量清空、问题标记；Dictionary 右栏新增 Verify 问题面板（errors / warnings 汇总、按 severity 排序、点一条跳到对应条目）；Settings 的 Glossary 从占位变成项目级词表页（读取 / 保存 / 导入 / 导出 `yakusha/glossary/1`、从字典挖掘、`translate --glossary --glossary-only` 应用并可选覆盖）；Test connection 改为真实生成探测（`gui:test-provider` + 极小 prompt，显示回复与往返毫秒）；新增原生文件选择器 `pickOpenFile` / `pickSaveFile`，修复 Export / Import 原先依赖 `window.prompt` 的不可用路径；导入策略改为页面内 only-empty / overwrite 选择。preload 暴露面 25 个 API、主进程 19 个 IPC 通道。

## 翻译质量工作台（未发布）

- **浏览与筛选**。在「词典」中加载字典，每页 100 条。可输入页码，按 Enter 跳转。搜索覆盖全部原文、译文和语境。切换筛选或搜索会回到第一页。
- **人工审校**。选中一行，保存译文后点「通过审校」。空译文只能「标记待查」。两种人工状态互斥，可再次点击取消。左栏可分别筛选「人工标记」「已审校」。更改译文会撤销已审校状态，待查标记保留到人工取消或通过。自动校验问题独立显示。
- **批量清空**。表头复选框只选择本页。换页、改筛选、重新加载都会清空勾选。确认框只统计非空译文，确认后无法撤销。如果磁盘上的任一目标译文已变化，整批停止，请重新加载并核对。
- **校验问题**。每页 50 条，错误优先，可按级别和类型叠加筛选。点击问题会清空词典筛选和搜索、跳到对应页并选中词条。修改译文后，问题列表仍显示上次结果，需重新运行「校验」。
- **跨项目复用**。在「设置 → 术语表」从最近项目复制已保存的术语，也可以导入另一项目的 `yakusha/glossary.json`、UTF-8 CSV 或 TSV（允许 BOM）。表头为 `source,target` 或 `source,target,contexts`，TSV 用制表符分隔。忽略语境列和空译文，同一文件里同原文出现不同非空译法时拒绝整份导入。
- **冲突与保存**。默认保留本项目的同名术语。「导入时覆盖同名术语」只对本次合并生效。合并后核对新增、覆盖和保留数量，点击保存写入当前项目。应用到词典会先保存术语表，再按精确匹配填入译文。「覆盖已有译文」单独控制这一步。源项目不会被改动。

可运行 `node tools/gui-acceptance.mjs --quality-only`，在隔离的 MZ 样例中用 40,002 条合成数据检查分页、审校、校验跳转、取消和确认清空，并核对写回内容。

## 1. 定位与边界

GUI 是 core 之上的玩家向外壳：拖入游戏目录 → 识别引擎 → 扫描/提取 → 翻译 → 校验 → 安装 → 启动，
把 CLI 的完整链路包装成不需要记命令的流程。它不新增能力，不复制逻辑：
[architecture.md](architecture.md) §2 已定下分层——`gui/` 主进程直接 import `src/`，与 CLI 调同一份 core。

一句话边界：**GUI 是库的客户端；每个按钮都必须对应一条已写入文档的库调用或 CLI 命令。**
做不到这条映射的按钮不进界面。GUI 明确不做：

- 云账号、遥测、崩溃上报、任何形式的统计数据收集；
- 内置任何 provider 的密钥或代理服务；
- CLI/库做不到的引擎工作（GUI 出现新能力之前，必须先在库层落地）；
- 自动改写超出库层契约的文件（不绕过 install/uninstall 的备份与还原规则）。

## 2. 前置条件（为什么排在 0.14）

GUI 排在 0.14 不是资源问题，是依赖顺序（ENGINE-STRATEGY §6.3）：

| 版本 | 先决条件 | 对 GUI 的意义 |
| --- | --- | --- |
| 0.10.x | 引擎拆缝：profile + rmFilePlan，pipeline 从 `options.profile` 读引擎事实 | GUI 才能不写引擎特判地驱动多引擎 |
| 0.11 | Ren'Py（`.rpy` + `.rpyc`、translation-file 交付） | 第二个家族验证抽象是否通用，GUI 不能只包 MZ/MV |
| 0.12 | RGSS inject + 原生 helper、组件分发/签名/manifest | GUI 需要的"原生组件安装向导"才有真实对象 |
| 0.13 | 表格导出与回灌（TSV/CSV + `import`） | 字典编辑/导入导出界面才有可用的格式契约 |

> 0.12 注记：0.12 实际只交付 RGSS 的 L1–L3（识别 / 盘点 / 提取 / 翻译 / 校验）。交付层在 0.18
> 以原生注入器 + hook DLL 落地（`install` 自动选择，组件随 npm 包分发、SHA-256 manifest、
> 不改游戏文件），[DEVLOG](dev/DEVLOG.md) §8.1 第 10 行记录的路线已执行；上表按 2026-10-25
> 的拍板路线保留。

在 0.13 之前动工，GUI 只能做成一个 MZ/MV 专用壳，0.11–0.13 的每一版都要回头改 UI；
在 0.12 之前动工，原生组件的分发/校验/缺组件提示没有契约可依。
GUI 版本只做壳与它需要的接口（能力矩阵、原生组件向导、进度/错误展示），不夹带新引擎。

## 3. 界面分区与主流程

COMPASS（1.5 起）把界面收成一条航线和三页工作台：顶部 72px 栏固定 Workspace / Dictionary / Settings 三个目的地，左侧 248px 深色栏随页切换——Workspace 显示项目卡、Route ahead 与最近项目，Dictionary 显示 Collections 与导入/导出，Settings 显示 Service / Credentials / Translation / Glossary 四个分区；底部 Collapse sidebar 把栏收成 76px 图标条，刷新后仍保持选择。Workspace 主体是单步任务卡（环形进度与可执行主 CTA）、Route ahead 三张阶段卡和 Project Compass / Last run / Why this step / Need a hand 右栏；Workflow 仍保留完整 Prepare → Translate → Deliver 三阶段带与命令组，从 Route ahead 的 View all steps 进入；Dictionary 是统计卡 + 搜索 + 全部/待检查筛选 + 表格 + 右侧详情；Settings 是左表单右 Service status 卡。底部 Log 按钮打开日志抽屉，显示当前程序日志尾部。原来的八个功能分区不再按页面纵向堆叠，而是收进这套骨架。每区列出驱动的 CLI 命令、消费的 JSON 载荷、失败时用户看到什么：
（退出码与错误码遵循 [json-contract.md](json-contract.md)，GUI 按 `outcome` + `error.code` 分支，
不解析 `message` 文案）。按钮可不可点由 adapter 的 `capabilities` 决定，未实现能力灰掉并写明原因（0.16 起能力位随 `scan` 载荷下发，当时 `runtime: null` 的引擎灰掉 install/uninstall、`launch: false` 灰掉启动；0.74 起五个引擎都有 runtime 档位，没有 `null` 引擎，KRKR 的 `runtime: "patch"` 也启用 install/uninstall；RGSS 从 0.18 起有注入档，0.71 起普通 `install` 自动选择）。

| 分区 | 驱动的命令 / 库调用 | 消费的载荷 | 失败时用户看到 |
| --- | --- | --- | --- |
| 项目选择 | `detect`（库）/ `scan --json` | `root, engine, engineVersion, gameTitle, dataFiles, uniqueStrings, totalStrings, undecodable` | `E_NOT_PROJECT` / `E_MULTI_ROOT`（退出 2）：列出候选与证据，不猜测 |
| 扫描与统计 | `scan` / `status` | scan 载荷 + `file, translated, pending, withError` | `E_NOT_PROJECT`（退出 2）；`undecodable` 非空时展示文件清单 |
| 字典编辑 | `extract` / `export --json --out <f>`（原设计；0.14 另有下面的最小逐条编辑器） | `file, added, total, translated, pending`；export 的 `out, entries, bytes` | `E_NO_DICTIONARY`（退出 2，提示先提取）；`E_EXISTS` / `E_IO` |
| 翻译执行 | `translate`（`--limit`/`--context`/`--glossary`/`--save-every`） | `provider, translated, rejected, failedBatches, progress{total,translated,pending}` | `E_CONFIG`（缺 provider/model/key，退出 2）；`E_PROVIDER`；`rejected > 0` 仍是 `ok`，按 pending 数字提示跑 verify |
| 校验 | `verify`（`--kind`/`--limit`/`--write-report`） | `errors, warnings, counts, problems[{kind,severity,key,target,detail}]` | findings（退出 1）不是命令失败：按 kind 分组展示，error 拦安装按钮 |
| 安装与卸载 | `install` / `uninstall` / `launch` | `pluginPath, state, backupPath`（RGSS 另带 `native{dir, files, dictionaryEntries, dryRun}`）；`removed, restored, drifted, keptBackup`（RGSS 另带 `native{dir, removed}`）；`root, exe, pid` | `E_EXE`（launch 多/无 .exe，列 details.candidates）；`E_UNSUPPORTED_PLATFORM`；`drifted: true` 时明确"只摘了自己那条，备份保留"；RGSS 没有字典时 `E_NO_DICTIONARY` |
| 设置 | `config list/get/set/unset` | `values{provider,model,baseUrl,apiFormat}, apiKey{set,source}` | `E_CONFIG`（文件损坏，不覆盖）；`E_USAGE`（非法值，退出 2） |
| 诊断 | `doctor`（`--max-length`） | `verdict, checks[{id,level,message}]` | broken → findings（退出 1）：逐项列出 fail/warn 与建议动作 |

**项目卡与阶段带（1.1.0 / 1.2）**：拖入目录或游戏 exe 时先经 `gui:resolve-input` 判类型；文件取所在目录、目录原样返回，再对结果执行 `scan`。项目卡第一行 `Selected file/folder/path:` 显示用户实际拖入或选择的路径，第二行 `Project root:` 显示 scan 解析出的资源根（NW.js 壳可能落在 `www` 等子目录）；最近项目同时保存 `input` 与 `scan`，点回时仍按原输入重扫。阶段带按 `ui.scanned` / `ui.verified` / `ui.installed` 显示 Done / Now / Later，Current task 的标题、说明与主按钮随阶段推进（pick → scan → extract → translate → verify → install → launch）。`gui:resolve-input` 只读 `stat` 元数据，不读取文件内容。项目卡右侧同时显示引擎徽标与启动按钮：普通引擎一个 `Launch game`；RGSS 项目在已安装注入器且字典里有译文时，`Launch translated` 可用，`Launch original` 始终可用来跑未打补丁的原版。

**Settings（1.2 起，1.3 起标签页）**：Settings 分 Service / Credentials / Translation / Glossary 四个标签页。Service 的 provider / API 格式 / base URL / model 表单直接驱动 `config list/get/set/unset`，`Load current` 读取现有值并回填；`Save service` 依次执行 `config set provider`、`config set apiFormat`、`config set model`、`config set baseUrl`（空值不写），然后重新 `config list`；`Clear service` 依次 `unset` 四项并恢复未配置提示。`Fetch models` 是 GUI 专用只读通道 `gui:list-models`（`GET <baseUrl>/models`），列出后点一行即回填 model；它不写配置、不需要先 Save，但真实端点需要已存的密钥。Credentials 标签页保留「记住密钥」的 safeStorage 路径，Translation 放源语言选择器，Glossary 为后续共享术语预留。缺 provider 时，Translate / Verify 的 `E_CONFIG` 会打开顶部 service banner；点 `Configure service` 切到 Service 表单。API key 仍不进入 config 文件。Settings 页头的 `#ui-language` 选择器（English / 中文）只影响界面文案：首次启动按 `navigator.language` 选择中文或英文，切换时立即重绘静态标签与当前项目、任务、阶段、诊断和日志摘要，并把选择写入 `localStorage["yakusha.lang"]`；它不改游戏文件、字典内容或 CLI 输出。1.5.0 起 Settings 变成顶部导航下的独立页面：Service 表单右侧常驻 Service status 卡（Provider / Endpoint / Last checked / Round trip），`Test connection` 经 `gui:list-models` 发一次真实只读请求并显示耗时与结果；Provider / API format / Base URL / Model 四个字段同时驱动表单与状态卡，未配置时显示 Not configured 而不是空白。

**翻译质量工作台（1.6.0）**：Dictionary 页把「审校」做成主流程——统计卡显示 All / Needs review / Translated / Flagged，左栏 Collections 与工具栏筛选同步；表格行可多选，`Clear selected` 一次清空所选译文（`gui:dict-save-many`），详情面板对任何条目都可编辑并保存，`Clear translation` 只清当前条；`error` 或本次 verify 命中的条目显示 Flagged。Verify 跑完后右栏 `Verify problems` 卡列出 `errors / warnings` 与逐条问题（error 先），点一行选中对应字典条目；重新 scan 会清空上一项目的问题标记。Settings 的 Glossary 页管理项目文件 `<项目>/yakusha/glossary.json`：`Reload` 读、`Save glossary` 写、`Import glossary` / `Export glossary` 走原生文件选择器、`Mine from dictionary` 调 `terms` 把候选并入内存、`Apply to dictionary` 以 `translate --glossary <file> --glossary-only` 把精确匹配写进字典（`Overwrite existing translations` 决定是否覆盖）。路径在界面上显示为项目相对路径。Service 的 `Test connection` 现在发一次极小生成请求（`gui:test-provider`），成功显示模型回复与往返耗时；`Fetch models` 仍只做 `/models` 列表查询。

术语/说话人整理（`terms`、`speaker`）挂在字典编辑与校验之间，作为可选步骤展示：
两者都只动字典、不调模型，`--dry-run` 结果先展示再应用。

**操作反馈（0.72，1.3 起日志抽屉）**：每个命令点击后立即在右下角出现 toast（busy → success / warning / error），正文只有一行摘要（例如 `scan` 报引擎与字符串数、`install` 报组件与字典条目数），失败带错误码与消息。完整请求、警告和结果信封按 JSONL 追加到日志文件。1.3 起右下角 `Log` 按钮打开底部抽屉，经 `gui:log-tail` 读取最后 200 行（最多 256 KiB）并显示，`Refresh` 重读、`Open file…` 打开完整 JSONL、`Close` 收起；界面不再在页面底部堆一份 Activity 文本。toast 最多同时 4 个，成功 4.2 秒、失败 8 秒自动消失，也可点击关闭。

**0.14 已交付最小编辑器**：`Edit dictionary…` 按钮经 `gui:dict-load` 读字典
（`gui/dictionary.js` 复用 `src/core/dict.js` 的加载与校验，坏文件报与 CLI 相同的
`E_DICTIONARY` 文案），显示 translated/pending 计数，并列出前 200 条 pending 供
逐条编辑；保存经 `gui:dict-save` 每次写一条（`writeEntry` 校验 key 与文本类型，
未知 key 报 `E_USAGE`，写盘失败报 `E_IO`）。这两个通道不是 CLI 命令，不在
`GUI_COMMANDS` 里，与 run/cancel 一样是显式白名单。大批量编辑仍推荐
export/import（§3 字典编辑分区的驱动命令不变）。

## 4. 长任务与进度

`translate` 是唯一的长任务：数万条、批请求、可能跑整晚。GUI 需要的是**事件流**：
进度（第几批 / 每秒条数）、暂停/取消、可恢复的中间态。

**0.14 已补上接口**：runner seam 提供 `onProgress`（每批完成一次回调，
`{done,total,translated,rejected}`）与协作式取消（`AbortSignal`，翻译中的请求
自然结束、已翻条目保留，载荷里 `cancelled: true` 标记）。GUI 的进度条与
取消按钮都建立在这两个接口上，不再有黑盒模式；恢复机制仍是
`--save-every` 周期落盘（默认 200），中断后重跑同一命令即可续跑。（0.57 修复：0.14–0.56 的外壳里，取消按钮 abort 的控制器从未传进 runner，`gui:cancel` 与窗口关闭一直空转；`test/gui-main.test.js` 已把「取消必须到达 runner」钉住。）

**当前 core 没有事件流。** CLI 靠 `--save-every <n>`（默认 200）把字典周期性落盘，
中断后重跑同一命令即可续跑——这是今天唯一存在的"恢复机制"，没有进度事件、没有取消信号、
没有跨进程的状态查询。GUI 不能伪造进度：0.14 之前 core 必须补上长任务接口
（进度事件 + 取消 + 状态查询），这是 GUI 前置的接口工作，不是壳内能绕过的缺口。

进度条只画 runner 真实回报的 `done/total`，不插值、不轮询；没有回调就不画条。
（架构上长任务跑在 `worker_threads` 里，经 `gui/worker-host.js` 转 IPC 再推给渲染进程，见 architecture.md §6；
渲染进程不碰文件系统与密钥。）

## 5. 凭据与隐私

- CLI 的规则不变：`config` 文件永远没有 `apiKey`，密钥只来自 `--api-key` 或环境变量
  （[config.md](config.md) §1/§4）。GUI 不改变这条规则。
- GUI 的"记住密钥"用系统凭据存储：Electron `safeStorage`（Windows 上是 DPAPI），
  只在用户显式勾选时写入；读不出来时提示重输，不回退明文（[config.md](config.md) §8）。
  CLI 永远不读 GUI 存的凭据，两套来源不打架。**0.14 已交付**：
  `gui/credentials.js`（信封 `{schema:1, cipher:"safeStorage", data:<base64>}`，
  写在配置文件同目录的 `credentials`），勾选"use stored key"时主进程把密钥
  作为 `--api-key` 注入 translate，渲染进程不落盘、不回显。
- 日志与展示沿用现有脱敏（[json-contract.md](json-contract.md) §4.2）：`sk-***`、`Bearer ***`、
  userinfo 打码、home 目录折叠成 `~`、provider 响应体不进日志。0.72 起 GUI 另有一份
  运行日志：每次命令把 `run.start`（命令、参数、脱敏后的 flags，`api-key`/`token`/
  `secret`/`authorization` 写成 `[redacted]`）、`run.warning` 与 `run.result`（耗时 +
  完整信封）以 JSONL 追加到 `%APPDATA%\yakusha\logs\gui.log`（配置目录被
  `YAKUSHA_CONFIG_DIR` 覆盖时跟着走）。渲染层只显示短 toast，不展示原始载荷。
- `YAKUSHA_DEBUG=1` 仍是排查开关，堆栈只进 stderr；GUI 的运行日志文件与它不冲突，
  诊断结论仍以 doctor / verify 的载荷为准，日志不外传、不做统计。
- `launch` 启动游戏前删掉子进程环境里的 `YAKUSHA_API_KEY` / `OPENAI_API_KEY`；GUI 启动游戏必须走同一条路，不得旁路。
  **0.14 已交付**：外壳的 launch 按钮经 `runGuiCommand("launch", …)` 走与 CLI 相同的
  `runCommand` → `launchProject`（同一处环境清洗、同一个 `--exe` 契约），
  主进程不做任何自己的进程管理。

## 6. 失败与回滚

GUI 的安装/卸载界面必须如实呈现四档交付（ENGINE-STRATEGY §5.5）与 L3-only 状态，
**禁止出现"完全可逆""一键还原"类承诺**：

| 档 | 界面如实写 | 卸载后的真实状态 |
| --- | --- | --- |
| L4-plugin（MZ/MV） | 安装即备份 `js/plugins.js`，卸载时逐字节还原 | `uninstall` 的 `restored: true`；检测到漂移（`drifted: true`）时只摘自己那条、保留备份 |
| L4-resource（Ren'Py） | 生成/替换引擎自带翻译资源，删资源即恢复 | 游戏文件按引擎机制恢复 |
| L4-inject（RGSS，0.18 起） | 原生组件随 npm 包分发（SHA-256 `manifest.json` 校验），装进 `yakusha/native/`；不改游戏文件，卸载后游戏照常运行 | 删 `yakusha/native/` 即恢复；`inject` 失败必须能回退原版启动；未签名组件可能被杀软误报 |
| L4-patch（Kirikiri，0.74 起） | 写一个引擎会加载的覆盖归档（`data/patch.xp3` + `yakusha/krkr-patch.json` 清单），删归档即恢复；原归档不改 | 删覆盖归档与清单即恢复；原 `data.xp3` / `patch.xp3` 字节不变 |
| L3-only | 界面明说"只能提取/翻译/校验，交付需要你自行部署" | 不适用 |

降级必须显式确认：插件失败不能静默改 patch（ENGINE-STRATEGY §8）。
install 的 `staleBackup: true` 与 uninstall 的 `drifted: true` 都要停下来让用户看清楚，
不提供"忽略并继续"的一键跳过。

## 7. 打包与分发

- Electron 只进 devDependencies，core 保持零第三方依赖（architecture.md §1）；
  便携包解包后约 308 MB（Electron 37 运行时占大头；压缩后的分发体积取决于打包方式），首次运行可能被 Defender 拦一次——这是壳的成本，写进文档，不掩盖。构建、校验与发布说明见 [release.md](release.md)。
- Windows 代码签名：0.10/0.11 不做（纯 JS）；0.18 起已有原生组件（RGSS 注入器与 hook DLL），
  2026-11-07 拍板暂不签名，1.0 按未签名发布，完整性靠 SHA-256 manifest；证书路线、成本与
  SmartScreen 四道拦截见 ENGINE-STRATEGY §9.3/§9.4。GUI 与 [release.md](release.md) 都
  如实说明未签名与首次运行可能被拦。
- **首个 GUI 版本不做自动更新**：更新渠道、增量与校验未设计；用户从发布页手动更新。
  这不是省事，是避免在签名问题解决前引入一个未被审计的下载通道。

## 8. 非目标清单

GUI 永远不做以下事情（与 [limitations.md](limitations.md) 的工具边界一致）：

- 游戏内悬浮窗 / 运行中改字典热生效（`liveReload` 契约位存在、始终为 false，无排期）；
- 字体替换或字体补丁；
- 补丁广场 / 汉化分享社区 / 云端字典同步；
- 多用户、多角色权限、远程协作；
- 遥测、崩溃上报、匿名统计；
- 绕过 CLI/库直接操作游戏文件（GUI 没有自己的写文件通道）。

## 9. 验收标准

0.14 的 GUI 算做完，当且仅当以下全部成立：

- [x] 每个界面分区都对应本文第 3 节的表格：有命名的库调用或 CLI 命令，没有私有 API。（0.14–0.16：14 命令白名单 + 两条字典专用通道，test/gui-handlers.test.js 盯着）
- [x] 每个按钮点击产生的行为都能在 CLI 里找到等价命令，输出一致（同一 core）。（信封逐键对拍）
- [x] 按钮可用性由 `capabilities` 驱动：不支持的能力显示灰色 + 原因，点击后报错视为设计缺陷。（0.16 交付）
- [x] 长任务有真实的进度事件与取消，结束后载荷与 CLI 的 `--json` 一致；没有假进度条。（0.14 runner seam + AbortSignal；0.57 修复主进程漏传 signal 的接缝缺陷）
- [x] 翻译中断后能从落盘的字典继续（`--save-every` 语义或其后续接口），不需要用户重头跑。（已翻译条目不重翻，取消后已翻的保留）
- [x] 安装/卸载界面对四档交付的描述与 ENGINE-STRATEGY §5.5 逐字对齐，无"完全可逆"承诺。（0.78：`gui/renderer/delivery.js` 的五档文案与 §5.5 对齐，`#delivery` 卡由 `capabilities.runtime` 驱动；`tools/gui-acceptance.mjs` 在 Electron 真窗逐档核对）
- [x] 在四档测试矩阵上，从 GUI 卸载后游戏回到可运行状态（plugin 档逐字节还原）。（0.78：`tools/gui-acceptance.mjs` 在真窗跑通 MZ/MV（plugin）、Ren'Py（translation）、RGSS（inject）、Kirikiri（patch）的 install → uninstall → doctor；plugin 档 `js/plugins.js` 与 patch 档原 `data.xp3` 均逐字节校验）
- [x] 密钥只存在于系统凭据存储或内存；`config` 文件、游戏目录、日志与导出文件里都没有。（test/gui-credentials.test.js：文件里只有密文信封）
- [x] 拖入非项目目录、多项目目录、损坏字典时，错误提示与 CLI 的错误码一一对应。（gui-handlers 对拍）
- [x] MZ/MV + Ren'Py + RGSS 三条链路都能从 GUI 一键跑通（ENGINE-STRATEGY §6.3 的 0.14 验收）。（`test/gui-e2e.test.js` 已按 GUI 的调用缝 `runGuiCommand` 把三条链路的完整命令序列各走通一遍（RGSS 走普通 `install` 自动选择）；剩下的未验部分只有 Electron 窗口本身的点击与渲染。0.16 复查：`gui/main.js` 能被 Electron 37.2.3 加载、`BrowserWindow` 能创建（隐藏窗口冒烟 exit 0）。0.65 更正：单实例锁创建失败不是进程令牌的宿命，而是浏览器进程写不了默认 profile 目录（未设应用名时为 `%APPDATA%\Electron`，错误框里打印的就是实际目录）（`process_singleton_win.cc:454 Lock file can not be created! Error code: 5`）；把 `--user-data-dir` 指到可写目录后应用能正常起窗（实测窗口句柄非 0），指到不可写目录仍报同一个 error 5。0.65 起锁失败会打 stderr 并弹错误框，指明目录与 `--user-data-dir`，不再静默退出（§10）。0.67 补充：起不来的最后一段也修好了——profile 目录在拿锁前先探测，默认目录写不进去就自动回退到应用目录旁的 `.yakusha-gui-profile`（或 `YAKUSHA_GUI_PROFILE`），仓库内的 Electron 因此能靠回退目录开窗（实测窗口句柄非 0）；剩下未验的仍是真机点击。0.78 用 `tools/gui-acceptance.mjs` 在 Electron 真窗逐链点击跑通五引擎（MZ/MV/Ren'Py/RGSS/Kirikiri）并校验 install/uninstall 产物；0.79 起该工具支持 `--exe dist/yakusha-<version>-win-x64/Yakusha.exe`，同一套五链可直接在便携包上复跑。）
- [x] 每次命令点击后都有即时 toast 反馈：busy 起始、结束按 `ok`/`outcome` 变 success/warning/error，正文是一行摘要；详细请求与结果只进日志文件，界面提供 `Open log file…`。（0.72：`test/gui-renderer.test.js` 的 toast 三条 + `test/gui-main.test.js` 的日志脱敏与打开通道）
- [x] 渲染层的扫描状态、能力灰显、字典编辑与密钥输入有 stub-DOM 契约测试（0.20 起 `test/gui-renderer.test.js`；0.56 起补齐拖放（`pathForFile`）、目录选择、取消转发与进度/警告接线；0.72 起 toast 摘要、失败提示与日志面板，0.75 起源语言选择器随 translate/verify 下发的 flags，0.78 起交付卡五档文案与回退，0.80 起最近项目与窗口图标，0.81 起未签名提示，1.1.0 起项目路径区分，1.2.0 起 Calm Workbench 阶段带、Settings 表单与清除流程，1.3.0 起四页切换、左栏收起、Settings 标签页、日志抽屉、模型查询与双启动，1.3.1 起拖放遮罩与 URI 回退，1.4.0 起中英界面切换与持久化，共 46 条；真机窗口交互见上一行）。
- [x] 主进程（`gui/main.js`）有 stub-Electron 契约测试（0.57 起 `test/gui-main.test.js`，0.72 起 20 条、0.80 起 21 条、1.1.0 起 22 条、1.3.0 起 25 条：单实例锁、IPC 白名单、窗口安全参数、取消真达 runner、凭据/字典/目录选择通道、运行日志脱敏与 `gui:log-path`/`gui:open-log`、窗口状态持久化）——随测试修复取消断链与「记住密钥」撞 `const` 崩溃两条接缝缺陷。0.73 起 `test/gui-worker.test.js` 另有 4 条跨线程用例（scan 信封对拍、translate 的进度跨线程、项目错误、未知命令），并验证所有命令共享单飞闸门。
- [x] preload 桥有 stub-Electron 契约测试（0.58 起 `test/gui-preload.test.js`，11 条、1.1.0 起 12 条、1.3.0 起 13 条：暴露面、命令表与 handlers 白名单及 index.html 按钮三方一致、逐方法的 IPC 通道与请求形状、可取消的进度订阅）。
- [x] Settings 的「源语言」选择器（Japanese / English，默认 Japanese）只在 Translate 与 Verify 时生效：两者都显式下发 `--source-lang`（默认值也下发，便于对拍），scan/extract/status/install 等其余命令不带该 flag。（0.75 交付，`test/gui-renderer.test.js` 断言默认值与切换后的 flags）
- [x] 最近项目与窗口身份（0.80）：成功 scan 的目录写入 `localStorage`（最多 5 个，按路径去重），项目卡下方显示一键重扫的 chip；失败 scan 不写入；窗口与任务栏使用 `gui/assets/app-icon.ico`；窗口大小、位置与最大化状态存进 profile 的 `window-state.json`，下次启动原样恢复。`test/gui-renderer.test.js` 的最近项目两条、`test/window-state.test.js` 的四条、`test/gui-main.test.js` 的窗口 icon 与窗口状态断言、`tools/gui-acceptance.mjs` 的 recent 检查共同覆盖。
- [x] 未签名构建披露（0.81）：侧栏常驻 `Unsigned builds may trigger SmartScreen on first run.`，Settings 里说明先核对 `SHA256SUMS` 再选择 More info → Run anyway；`test/gui-renderer.test.js` 静态断言两段文案。README 同步写明便携包未签名、SmartScreen 与 SHA-256 的信任边界。
- [x] 项目路径区分与 exe 拖入（1.1.0）：项目卡第一行显示 `Selected file/folder:`（拖入或选择的原始路径），第二行显示 `Project root:`（scan 解析出的资源根）；拖入游戏 exe 经 `gui:resolve-input` 取其所在目录再 scan，最近项目保存原始输入与重扫路径。`test/gui-renderer.test.js` 的 drop/pick/recent 用例、`test/gui-main.test.js` 的 `gui:resolve-input` 文件/目录/缺失三断言、`test/gui-preload.test.js` 的通道转发断言共同覆盖；真机窗口用 CDP 调 `window.yakusha.resolveInput` 复核。
- [x] Calm Workbench 与 Settings 配置表单（1.2.0）：左侧 224px 深色导航、项目卡、Prepare / Translate / Deliver 三阶段带、Current task 与 Project health 组成固定工作台；阶段状态在初始/扫描后分别显示 Now → Done / Later → Now，主按钮随 ui 状态推进。Settings 的 provider / model / base URL 表单经 `config list/set/unset` 读写，保存后回填并隐藏 service banner，清除后恢复未配置提示；Translate 的 `E_CONFIG` 会打开顶部 banner。`test/gui-renderer.test.js` 的 stage/config 用例与 `tools/gui-acceptance.mjs` 真窗复核共同覆盖。
- [x] 四页工作台与可收起左栏（1.3.0）：Overview / Workflow / Dictionary / Settings 四页由 `#nav-*` 切换，同一时刻只有一个 `.page.is-active`；左栏分 Workspace 与 Recent games 两层，`Collapse sidebar` 把栏收成 76px 图标条、glyph 由 « 变 »、选择写入 `localStorage` 并在下次启动恢复。`test/gui-renderer.test.js` 的 page/rail 用例与 `tools/gui-acceptance.mjs` 的 `summary.pages` / `summary.rail` 真窗断言覆盖。
- [x] Settings 标签页与模型查询（1.3.0）：Service / Credentials / Translation / Glossary 四个标签页互斥显示；Service 表单含 provider、API 格式（chat-completions / responses）、base URL、model，`Load current` / `Save service` / `Clear service` 走 `config` 四键；`Fetch models` 经 `gui:list-models` 调用 `listModels()`，结果排序去重并可点选回填，mock 离线只返回一个模型。`test/gui-renderer.test.js` 的 config/tab 用例与 `test/provider-api.test.js` 的 wire-format 用例覆盖。
- [x] 底部日志抽屉（1.3.0）：`Log` 按钮展开 `#log-dock`，经 `gui:log-tail` 显示日志末尾 200 行（最多 256 KiB），`Refresh` 重读、`Open file…` 打开 JSONL、`Close` 收起；日志路径仍由 `gui:log-path` 提供。`test/gui-renderer.test.js` 的 log 用例与 `test/gui-main.test.js` 的 `gui:log-tail` 断言覆盖。
- [x] 项目卡双启动（1.3.0）：RGSS 项目显示 `Launch original` 与 `Launch translated` 两个按钮；`Launch translated` 只在已安装注入器且字典有译文时可用，`Launch original` 始终可用来跑未打补丁的原版；其他引擎继续显示单个 `Launch game`。`test/gui-renderer.test.js` 的 launch 用例与 `tools/gui-acceptance.mjs` 的 RGSS 链覆盖。
- [x] 拖放回归修复（1.3.1）：拖入目录或 exe 时 drop overlay 只负责视觉（`pointer-events: none`），不再抢走指针下的 drop 目标；`dragenter` / `dragleave` 用深度计数，子元素之间移动不会让提示闪烁；`webUtils.getPathForFile` 失败时回退 `text/uri-list` / `text/plain` 的 `file://` 路径，仍取不到路径则弹出明确提示。`test/gui-renderer.test.js` 新增嵌套 dragenter 与 URI fallback 两条，共 41 条；CDP 合成拖拽在修复前无 drop、修复后 drop 并 scan；便携包上另用原生 OLE 拖拽探针验证目录与 exe 均能导入并 scan。
- [x] 中英双语界面（1.4.0）：Settings 页头的 `#ui-language` 在 English / 中文之间切换，`YAKUSHA_I18N.apply()` 立即重绘全部静态 `data-i18n` 文案，项目、任务、阶段、配置摘要、模型状态、日志摘要与交付卡说明等动态文案同步切换；选择写入 `localStorage["yakusha.lang"]`，再次启动沿用，`<html lang>` 随之更新。首次启动按 `navigator.language` 选择中文或英文；词典的 en/zh 键集合一致且无空值，缺失键回退英文再回退键名。`test/gui-i18n.test.js` 五条（键一致性、静态键覆盖、插值与回退、语言探测、apply 四类属性）与 `test/gui-renderer.test.js` 的语言切换用例共同覆盖。
- [x] 评审 Blockers 修复（1.4.1）：折叠 rail 的四个导航按钮有可访问名称，`#rail-toggle` 同步 `aria-expanded`，深色 rail 的焦点环达到可见对比；Settings 标签页使用 `role=tablist/tab/tabpanel` 与 `aria-selected`，左右方向键可切换；日志 `#log-dock` 改为右侧全高 `role=dialog aria-modal=true`，打开时焦点进入 `#log-close`、Tab 在面板内循环，Escape 或 `#log-backdrop` 关闭并还原焦点，页面滚动在打开期间锁定。阶段带改为真实推进：scan 后仍为 `Now|Later|Later`，extract 后 `Done|Now|Later`，verify 后 Translate 才 Done，install 后 Deliver 才 Done；Overview 只保留 task-card 一个主 CTA，项目路径只出现在 `#project-card-line`；Settings 面板 960px、保存栏吸底，日志不再遮挡工作流。`test/gui-renderer.test.js` 的 stage/path/config/log 用例与 `tools/gui-acceptance.mjs` 的 `stageBand` 断言覆盖；真机 MZ 链通过（32 串全链、日志 46 行、配置保存/清除）。
- [x] COMPASS 布局与三页导航（1.5.0）：顶部 Workspace / Dictionary / Settings 常驻，`#nav-*` 同时驱动页面、左栏上下文与 active 下划线；Workspace 使用单步任务卡、Route ahead 三卡和 Project Compass 右栏，Dictionary 使用四张统计卡、搜索、全部/待检查筛选、表格与详情面板，Settings 使用左表单右 Service status 卡。`#rail-toggle` 仍把左栏收成 76px；页面切换时工作区滚动回到顶部。`test/gui-renderer.test.js` 42 条与 `test/gui-i18n.test.js` 5 条覆盖 ID、导航、配置、词典与语言；`tools/gui-acceptance.mjs` 的 `pageShots` 逐页截图、`summary.rail` 76px 与配置保存/清除在 MZ 真机链通过（32 串全链、日志 46 行）。
- [x] 翻译质量工作台（1.6.0）：Dictionary 全部条目可编辑（`dictionaryValue` 读 `entry.text`、`dictionaryContext` 读 `contexts`），All / Needs review / Translated / Flagged 四筛选与计数、行多选与批量清空、Flagged 由 `entry.error` 或本次 verify 的 problem key 驱动；表格只渲染前 300 行并显示 `{shown} of {total}`，避免大字典卡死。Verify 成功后 Dictionary 右栏渲染 `errors / warnings` 与问题列表（error 优先，最多 80 条），点问题跳到对应条目；scan 新项目时清空 verify 状态。Settings Glossary 读写 `<root>/yakusha/glossary.json`（格式 `yakusha/glossary/1`），支持 Reload / Save / Import / Export / Mine from dictionary / Apply to dictionary（`translate --glossary --glossary-only` + 可选 overwrite）。Test connection 经 `gui:test-provider` 做一次极小生成并显示 reply 与 round trip。新增 `gui:pick-file`、`gui:test-provider`、`gui:glossary-load`、`gui:glossary-save`、`gui:dict-save-many` 五个 IPC 与 `pickOpenFile` / `pickSaveFile` / `testProvider` / `loadGlossary` / `saveGlossary` / `saveEntries` 六个 preload API；preload 共 25 个 API、主进程 19 个 IPC。`test/gui-glossary.test.js` 6 条、`test/gui-dictionary.test.js` 的 `writeEntries` 3 条、`test/gui-renderer.test.js` 新增质量表/Verify/Glossary/连接探测 4 条、`test/gui-main.test.js` 新增 4 条、`test/gui-preload.test.js` 新增 1 条；全量 1022 pass / 0 fail。`tools/gui-acceptance.mjs` 的 `summary.quality` 在 MZ 真机链复核：统计 32、详情可编辑、Verify 0 errors / 20 warnings 并跳转、Glossary 保存 `1 terms`、Test connection 有回复与往返耗时。

## 10. 启动与排障

```bash
pnpm install            # 开发依赖含 electron；运行时仍是零依赖
npm start               # 等价于 npx electron gui/main.js
```

便携包不经过 npm：双击 `dist/yakusha-<version>-win-x64/Yakusha.exe` 即可；构建、`--verify` 与 `--exe` 验收见 [release.md](release.md)。

窗口不出现时按这个顺序看：

1. **没有任何反应、退出码 0**：Electron 的单实例锁没拿到（注意与第 6 条区分：那条是连进程都没活到应用代码）。0.65 起会打一行 `[yakusha] ...` 并弹错误框；错误框里的目录就是写不进去的 profile 目录（本构建默认 `%APPDATA%\Electron`——`gui/main.js` 没有设置应用名，Electron 用兜底名 `Electron`；注意这不是 Yakusha 的配置目录 `%APPDATA%\yakusha`）。0.67 起在拿锁**之前**先探测这个目录：写不进去就自动回退到应用目录旁的 `.yakusha-gui-profile`（或用 `YAKUSHA_GUI_PROFILE` 指定的目录），并在 stderr 打一行 `the default profile folder is not writable; using <dir>`；只有三个候选目录都写不进去才会走到这个错误框。
2. **`Lock file can not be created! Error code: 5`**：浏览器进程对该目录没有写权限（只读 profile，或被沙箱/安全软件限制的目录）。换一个可写目录即可：

   ```bash
   npx electron gui/main.js --user-data-dir=D:\path\to\writable\folder
   ```

   0.65 实测：`--user-data-dir` 指到可写目录后窗口正常创建；指到不可写目录仍报同一个 error 5。0.67 起这条错误前面通常还有一行自动回退提示——有那行说明回退已经生效、窗口应该已经起来了；错误框仍然出现则说明回退目录也写不进去。
3. **`Cannot read properties of undefined (reading 'exports')`**：`ELECTRON_RUN_AS_NODE=1` 被继承进了终端，Electron 变成纯 Node 跑。清掉再启动：`Remove-Item Env:ELECTRON_RUN_AS_NODE`。
4. **`EXCEPTION_BREAKPOINT` / 0x80000003 崩溃**：Chromium 沙箱初始化失败，加 `--no-sandbox` 再试（只改本机渲染进程隔离，不改代码）。
5. **两件事同时发生**：先 `-2147483645` 静默退出、加 `--no-sandbox` 后才看到锁错误框——说明沙箱崩溃与 profile 不可写是两层独立故障，两个参数都要给：

   ```bash
   npm start -- --no-sandbox --user-data-dir=D:\yakusha-gui-profile
   ```
6. **什么都没打印、终端立刻回到提示符**（`npm start` 只留两行 banner）：进程在 `gui/main.js` 执行之前就死了，最常见的是上一条的沙箱初始化崩溃——崩溃发生在 Chromium 内部，应用代码没有机会打任何字。用退出码确认：`npm start; $LASTEXITCODE` 得到 `-2147483645`（0x80000003）即是。此时先试 `npm start -- --no-sandbox`（npm 会把 `--` 之后的参数透传给 `electron`），窗口能起来就说明是沙箱问题。
7. **`--user-data-dir` 指到任何可写目录都仍报 error 5，而且那个目录事后根本没被创建**：说明限制不在目录，而在**可执行文件的位置**——某些环境（应用沙箱、把数据目录里的程序关起来的终端防护）只允许映像在项目内的进程写项目内的路径，`--user-data-dir` 挪不动这条限制。此时把 Electron 放到项目外运行（全局安装，或把 `node_modules/electron/dist` 复制到别处再用那里的 `electron.exe`），项目外的同一份程序不受此限。0.67 实测：仓库内的 `electron.exe` 带 `--no-sandbox` 也能靠回退目录开窗，但写入范围仍只在项目内；仓库外的副本连 `--no-sandbox` 都不需要。

`--user-data-dir` 只挪 Electron 的 profile（缓存、Local Storage、单实例锁），**不挪** Yakusha 自己的配置与凭据——那些在 `%APPDATA%\yakusha`（或 `YAKUSHA_CONFIG_DIR` 指定的目录），见 [config.md](config.md) §8。两个目录同名不同物：`%APPDATA%\yakusha` 是 Yakusha 的配置文件，`%APPDATA%\Electron` 是 Electron 的 profile。

运行日志是第三样东西：`%APPDATA%\yakusha\logs\gui.log`（`YAKUSHA_CONFIG_DIR` 覆盖时是 `<配置目录>\logs\gui.log`）。它是 JSONL，一行一个事件（`run.start` / `run.warning` / `run.result`），只在本机追加，不轮转、不上传；界面右下角 toast 只是它的摘要。要看完整输出时点日志面板里的 `Open log file…`，或用编辑器直接打开。

## 相关文档

- [architecture.md](architecture.md)：分层、EngineAdapter 契约、GUI 与 core 的边界
- [commands.md](commands.md)：14 个命令的选项、载荷与实测输出
- [json-contract.md](json-contract.md)：信封、退出码、错误码——GUI 分支处理的唯一依据
- [config.md](config.md)：配置、密钥不落盘、GUI 凭据存储的既定边界
- [engines.md](engines.md)：能力矩阵、launch 契约、attach 桩
- [limitations.md](limitations.md)：工具边界（GUI 非目标的来源）
- [export-format.md](export-format.md)：导出格式（字典编辑分区的输入/输出）
- [dev/ENGINE-STRATEGY.md](dev/ENGINE-STRATEGY.md)：§5.5 四档交付与 L3-only 状态、§6.3 版本排期、§9 签名决策
- [../README.md](../README.md)：安装与快速上手


### 交互回归与可选联网测试

`node tools/gui-acceptance.mjs --navigation` 检查中英文、三种宽度、侧栏折叠、键盘导航和滚动位置。`node tools/gui-acceptance.mjs --deepseek-test --timeout 45000` 仅在显式指定时调用真实服务，查询模型、试译一句并翻译两条人工日文样例，可能产生费用。验收使用独立配置和临时游戏副本。

在 Windows 开发环境运行 `node tools/gui-acceptance.mjs --playthrough` 可以从拖入目录开始验收。需要开发依赖中的 Electron 和 .NET Framework 4 的 csc.exe。脚本在独立目录生成最小测试宿主和本机翻译服务，通过真实安装的插件读取 MZ 角色和地图数据，验证启动、取消、重新打开、记忆选择和窗口中的中文。测试宿主只模拟 MZ 数据加载接口，不包含完整 RPG Maker 引擎。窗口截图和校验结果位于对应验收目录中。
### OCR 翻译设置

进入「设置 → 翻译」，选择「OCR 翻译」并设置图片处理范围，然后保存 OCR 设置。默认简单模式跳过所有图片。

- **全部候选图片**会用菜单词表处理支持的按钮，其他识别文字进入已配置的翻译服务，可能产生额外费用。
- **仅菜单按钮**只扫描可辨认用途的按钮文件名，使用本地常用菜单词表，不把识别文字发送给翻译模型。选择远端 OCR 时仍要上传候选图片。
- **只翻译供审核**不新增自动替换图，保留已有覆盖配置。

在 Windows 上，日文三态按钮通过校验后会自动排成中文。三帧保留各自的字色和背景。结果报告列出生成数、状态数、待审数、保留数与失败数。首次翻译无需中途审核。安装补丁后生效，已经安装的游戏需更新补丁。

在高级工具中打开 OCR 结果可以预览并修改三态按钮。仅保存审核结果会保留现有图片，点生成替换图才能更新图片。布局复杂、图文用途冲突、缺少字体或不能安全排版时，请在译后复核或选择等尺寸的自制图片。

设置页的 OCR provider 可选本地 Tesseract 或远端 JSON OCR 服务。远端模式需要填写服务地址，API 密钥通过 `YAKUSHA_OCR_API_KEY` 提供，界面和配置文件都不保存密钥。点击“检查连接”会发送一次临时 1×1 PNG 请求并显示服务响应，失败时不会修改游戏文件。远端服务返回 `text` 或 `segments` 后，结果保存到 `yakusha/ocr-results.json`，高级工具中的“审核 OCR 翻译结果”可以逐张浏览、修正并保存数组中的每条记录。远端 OCR 会对可恢复的状态码有限重试，结果中的 `attempts` 记录实际请求次数。

审核通过且每段都有自动译文时，界面可以使用浏览器 Canvas 生成同尺寸 PNG。生成结果会先进行源图哈希、尺寸、非空像素和可见变化检查，再写入 `yakusha/image-overrides.json`，安装时进入 `patch.xp3`。生成失败或质量检查不通过不会留下替换配置。用户提供的替换图片仍可通过“审核并配置替换图”应用，但必须选游戏目录内的普通图片文件，不接受项目外路径或链接；卸载补丁会移除交付层并保留原始 XP3。
