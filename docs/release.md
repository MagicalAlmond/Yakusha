# 便携包构建与验收

本文记录 1.0 发布前最后一个工程件：把仓库与 Electron 运行时组装成可双击运行的
Windows x64 目录。它不是安装器，不写注册表，不需要管理员权限，也不包含游戏内容或译文。

## 1. 前置条件

- Windows 10/11 x64；Node.js >= 22。
- 仓库根执行过 `pnpm install`：Electron 只在 devDependencies 里，用来提供便携包的
  运行时；产物运行时不依赖 Node、pnpm 或仓库。
- `native/prebuilt/manifest.json` 与清单里的四个原生组件存在（仓库不追踪该目录，
  由 `node native/build.mjs --llvm-mingw <path>` 生成，见 [native/README.md](../native/README.md)）。
- 原生启动器 `tools/launcher/prebuilt/yakusha-launcher.exe` 存在（仓库追踪该二进制，
  由 `node tools/build-launcher.mjs --llvm-mingw <path>` 从 `tools/launcher/launcher.c` 编译）。
- 构建输入只读：`node_modules/electron/dist`、`native/prebuilt` 与启动器都不会被修改。

## 2. 构建

```bash
node tools/portable.mjs
```

默认输出 `dist/yakusha-<version>-win-x64/`，版本取自 `package.json`。常用参数：

| 参数 | 作用 |
| --- | --- |
| `--out <dir>` | 指定输出目录；默认 `dist/yakusha-<version>-win-x64` |
| `--electron-dir <dir>` | 指定解包后的 Electron 目录；默认 `node_modules/electron/dist` |
| `--native-dir <dir>` | 指定原生组件目录；默认 `native/prebuilt` |
| `--launcher <exe>` | 指定原生启动器；默认 `tools/launcher/prebuilt/yakusha-launcher.exe` |
| `--force` | 只替换本工具生成过的输出目录；用户自己的非空目录仍拒绝 |
| `--verify <dir>` | 只校验已有产物，不构建 |
| `--json` | 输出单个 JSON 文档，便于脚本消费 |
| `--help` | 打印用法 |

输出目录的布局：

```text
yakusha-<version>-win-x64/
  Yakusha.exe                 # 原生启动器，双击即启动 GUI（PE Subsystem=2）
  yakusha-runtime.exe         # 由 electron.exe 改名，真正的 Electron 运行时（PE Subsystem=2）
  build-info.json             # 版本、Electron 版本、构建时间、原生组件清单、subsystem:windows-gui、signed:false
  SHA256SUMS                  # 除自身外每个文件的 SHA-256，排序、两空格分隔
  README.md
  docs/                       # 随包提供的 Markdown 文档，含 release-m8.md 与各引擎已知限制
  LICENSE
  resources/
    app/
      package.json            # main: gui/main.js，type: module
      bin/  src/  gui/
      native/prebuilt/        # 与根目录 native/prebuilt 同内容
    resources.pak
    locales/ ...
```

`resources/default_app.asar` 与 Electron 自带的默认应用会被删除；应用只加载
`resources/app`。GUI 的 profile 仍按 [gui.md](gui.md) §10 的规则解析：优先
`--user-data-dir`，其次应用数据目录，最后应用旁边的 `.yakusha-gui-profile`。

启动器先不带参数启动 `yakusha-runtime.exe`，保持 Chromium 默认沙箱。只有在子进程以
`0x80000003`（`STATUS_BREAKPOINT`）或 `0xC0000005`（访问冲突）退出时，才重试一次
`yakusha-runtime.exe --no-sandbox`；普通退出、应用错误和用户手动退出都不会触发降级。
这条回退用于部分 Windows 11 构建上 Electron 沙箱子进程启动即崩溃的情况（本机
2026-11-15 实测 Electron 37.2.3 唯一可用的绕过方式）；`--no-sandbox` 会降低渲染进程
隔离，只应作为兼容回退，不是默认运行方式。

## 3. 校验

```bash
node tools/portable.mjs --verify dist/yakusha-<version>-win-x64
```

校验会重新计算每个文件的哈希，并检查：

- `build-info.json` 的 schema、工具名与版本，以及 `executable` / `runtime` / `launcher` 字段；
- `Yakusha.exe` 与 `yakusha-runtime.exe` 的 PE optional header Subsystem 都必须是 2（Windows GUI）；控制台子系统（3）在构建和校验两处都会被拒绝，双击不会出现黑框；
- `Yakusha.exe`、`resources/app/package.json` 的 `main` / `type` / 版本；
- `SHA256SUMS` 不含绝对路径、重复项、缺失项，也不漏掉产物里的任何文件；
- 每个文件的 SHA-256 与清单一致。

任何一项不符都以 `E_VERIFY` 退出 1，不会给出"部分可用"的结论。

## 4. 真机验收

构建后用 GUI 验收工具直接运行便携包（而不是仓库里的 Electron）：

```bash
node tools/gui-acceptance.mjs --exe dist/yakusha-<version>-win-x64/Yakusha.exe
```

工具会为 MZ / MV / Ren'Py / RGSS / Kirikiri 五条链准备临时游戏，在真实窗口里点击
scan → extract → translate → verify → install → uninstall → doctor，并把截图与
`summary.json` 写到 `.dsh-scratch/gui-acceptance-*`。2026-11-15 的 1.0.1 构建实测：
168 个 payload 文件 / 308,035,528 字节，五链全部通过（`summary.json` 与截图归档在仓库外
验收目录）；同一构建目录下无参数启动 `Yakusha.exe` 也在默认沙箱启动失败后回退并打开 GUI。
同日 1.1.0 构建为 168 个 payload 文件 / 308,039,846 字节，`--verify` 通过，便携包 MZ 链与
真实游戏 exe 的 `resolveInput` 复验通过（1.1.0 只改 GUI 输入路径选择，未重跑五链）。

## 5. 签名、分发与更新

- **不签名**：Windows 代码签名在 2026-11-07 拍板暂不做（见 [DEVLOG](dev/DEVLOG.md)）。
  首次运行可能出现 SmartScreen 提示；这是未签名可执行文件的预期行为，不是缺陷。
- 原生组件本身带 SHA-256 `manifest.json`，安装前逐文件校验；这只保证组件与清单一致，
  不构成对构建者或下载渠道的信任。
- **不做自动更新**：更新渠道、增量与校验未设计；用户从发布页手动下载新目录替换旧目录。
- **托管：GitHub Releases**（2026-11-15 拍板，1.0 生效）：便携包以
  `yakusha-<version>-win-x64.zip` 上传到 GitHub Releases，页面同时附 `SHA256SUMS`；
  发布者固定为仓库维护者，压缩包解包后目录名保持 `yakusha-<version>-win-x64`。
- 产物目录默认在 `.gitignore` 的 `dist/` 下，不提交仓库；发布用的压缩包也在 `dist/`
  生成并随发布页上传，仓库不保存二进制。
- 签名与托管的最终决定见 [evidence.md](evidence.md) 的 1.0 门禁；本工具只负责
  让"双击 Yakusha.exe 可用"这件事可复现、可校验。

## 6. 常见错误

| 错误码 | 含义 | 处理 |
| --- | --- | --- |
| `E_USAGE` | 参数缺失或未知 | 看 `--help`；退出码 2 |
| `E_IO` | Electron 目录、原生组件或启动器缺失 | 先 `pnpm install`，再确认 `native/prebuilt/manifest.json` 与 `tools/launcher/prebuilt/yakusha-launcher.exe` |
| `E_EXISTS` | 输出目录非空且不是本工具生成的 | 换 `--out`；确认后手动清理，或只对自有目录加 `--force` |
| `E_VERIFY` | 产物被改动、缺文件或多文件 | 重新构建；不要手工编辑 `SHA256SUMS` |

## 7. 与发布流程的关系

版本号只改 `package.json`；`CHANGELOG.md`、`docs/architecture.md` 的路线表和
`docs/dev/DEVLOG.md` 同步记录。发布验收的顺序是：`npm test` 全绿 → 构建 →
`--verify` → 用 `--exe` 跑五链 GUI 验收 → 归档 `summary.json` 与截图。0.x 开发期
不创建 tag、不推送 release；1.0 起按 §5 的 GitHub Releases 方式由维护者手动创建发布页。
