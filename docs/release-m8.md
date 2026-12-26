# M8 Windows 便携预览版

版本为 1.6.0 开发预览，面向 Windows x64。包未签名，尚未公开发布。解压完整目录后启动 Yakusha.exe，保留同目录的资源、许可证和校验清单。更新时请解压到新目录。游戏词典仍在各自游戏的 yakusha 目录。

## 支持范围

| 引擎 | 已覆盖 | 仍有限制 |
| --- | --- | --- |
| RPG Maker MV | 数据库、事件、按位置修订、GetInformation 奖励模板，autobattle 与 AlchemySystem 的指定菜单字段，以及已启用第三方插件参数的保守可见文本候选 | 任意插件参数、动态脚本与贴图文字未普遍覆盖；嵌套 JSON、路径、开关、控制符及内部字段按 [限制说明](limitations.md) 排除 |
| RPG Maker MZ | 数据库、事件、按位置修订，MNKR_SupponShopStockMZ、CreateShop、MasterVolumeOption、QuestListMenu_v9 指定字段，以及已启用第三方插件参数的保守可见文本候选 | 自绘仅支持已匹配的任务详情窗口、空列表和两种前缀，脚本结构改变可能使匹配失效；任意第三方插件参数与嵌套 JSON 未普遍覆盖，见 [限制说明](limitations.md) |
| RGSS | XP、VX、VX Ace 的受支持数据与 Windows 32 位注入，VX 已做游戏实测 | 自定义 Ruby 绘制、特殊封包和其他位数的运行时需逐个确认 |
| Kirikiri | 支持的 XP3 与脚本、可选日语区域启动，已验收部分三态 PNG 标题按钮 | 加密归档与复杂背景不保证处理，低置信度图片留待审核 |
| Ren’Py | 常规脚本、支持的编译脚本和归档，另可从独立日文包翻译静态对白与菜单 | 日文包模式只读 game/tl/japanese 下的 .rpy。跳过动态插值、标签、Python 代码与仅编译的语言包。原生日文商业样本待补 |

## 已有游戏怎样升级

- MV、MZ 重新提取，翻译新增项后重新安装插件。安装会更新加载顺序及已匹配的任务窗口前缀。保留原始备份，不修改任务开关与第三方插件脚本。
- Ren’Py 新词典可选日文包。默认来源仍为游戏本体。已选日文包的游戏从 Yakusha 启动时使用日语，在显示阶段精确替换。未匹配的文本沿用游戏显示内容。相同的日文显示片段共享译文，字体覆盖范围取决于游戏。
- 卸载前先退出游戏。保留游戏目录中的词典便于后续复用。需要恢复原版时使用「还原」并再次启动核对。

## 验收口径

[三款隔离样本记录](games.md#m8-插件与日文包复验)区分本轮实机和既往覆盖。M8 的五引擎桌面回归使用合成样本。RGSS 和 Kirikiri 的真实游戏结果沿用既往记录。本轮已知的新增质量提示为 MZ 任务标题与详情中的 4 条术语差异，保留供人工复核。

在仓库根目录复验构建和桌面流程。输出目录须为空，桌面命令可分别追加 --quality-only、--player-only、--navigation 或 --playthrough。

```powershell
node --test "test/*.test.js"
node native/verify.mjs
node tools/portable.mjs --out dist/yakusha-m8-preview
node tools/portable.mjs --verify dist/yakusha-m8-preview
node tools/gui-acceptance.mjs --exe dist/yakusha-m8-preview/Yakusha.exe --timeout 24000
```

ZIP 旁的 .sha256 文件用于下载后核对压缩包。可以用 PowerShell 的 Get-FileHash 计算 SHA-256。解压后再执行 portable.mjs 的 --verify，检查包内文件。哈希用于完整性检查，不能证明发布者身份。
