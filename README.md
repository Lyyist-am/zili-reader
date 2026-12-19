# 字里 Zili

> **把语境还给词语。** 一款不遮挡原文的跨平台划词词典：选词即看**语境释义**、**多语言翻译**和**领域速览**，词库还会自动跟上网络新词。

[![CI](https://github.com/Lyyist-am/zili-reader/actions/workflows/ci.yml/badge.svg)](https://github.com/Lyyist-am/zili-reader/actions/workflows/ci.yml)
[![Release builds](https://github.com/Lyyist-am/zili-reader/actions/workflows/release.yml/badge.svg)](https://github.com/Lyyist-am/zili-reader/actions/workflows/release.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-2c7178.svg)](LICENSE)

![字里 Zili 阅读主界面](docs/screenshots/home.png)

| 桌面端选中即查 | 桌面端置顶划词浮窗 |
| :-: | :-: |
| ![桌面端选中 agent 后右侧显示语境释义与翻译](docs/screenshots/selection.png) | ![置顶浮窗显示 agent 的释义与翻译](docs/screenshots/overlay.png) |
| **窄屏：结果插入段落下方，不覆盖正文** | **可生长、可订阅的语境词库** |
| ![390px 窄屏下在正文段落之后内联显示 prompt 的结果](docs/screenshots/narrow.png) | ![词库管理页展示版本、热词数与远程订阅](docs/screenshots/lexicon.png) |

## 为什么是「字里」

传统词典告诉你一个词「通常」是什么意思；字里更关心它**此刻在这句话里**是什么意思。`agent` 在 AI 文章里是「智能体」，在律所里是「代理人」，在化学实验室里则可能是「试剂」——字里会把不同领域的义项按语境排序，并在同一页里给出简洁概述与目标语言翻译。

应用采用 **React + TypeScript + Vite** 编写界面，**Electron** 提供 Windows / Linux 桌面端，**Capacitor** 将同一套 Web 界面装入 Android 与 iOS 工程；词库与核心查询逻辑全部开源，可脱离应用单独测试与复用。

## 功能

- **选中即查，结果不挡原文**
  - 桌面端在主界面选中单词、短语或句子，结果出现在正文右侧的固定「查询台」；E2E 校验了结果左边界位于段落右边界之外。
  - 窄屏（如 390px 手机）自动隐藏侧栏，把结果插入所选段落**正下方**的文档流中，不会盖住正文。
  - 结果面板使用黑体字体栈（Heiti SC / Microsoft YaHei / PingFang SC / Noto Sans SC 等），标题与正文根据容器宽度 `clamp()` 自适应。
- **多国语言翻译**
  - 内置 **19 种目标语言**：简体中文、繁體中文、English、日本語、한국어、Français、Deutsch、Español、Português、Русский、العربية、Italiano、Tiếng Việt、ไทย、Bahasa Indonesia、Türkçe、Nederlands、Polski、हिन्दी。
  - 可在阅读页工具栏或设置中随时切换目标语言；支持自动检测源语言，也可手动指定。设置与查询缓存均持久化。
- **联网释义与语境速览**
  - 查询链路将本地语境词库、在线词典释义、在线百科式摘要与多语言翻译合并，按语境挑选最相关的专业义项，生成「语境速览」。
  - 在线能力不可用或超时会自动降级到本地词典或旧缓存，并在结果中标注来源；不会因为断网让面板空白。
  - 可选接入自己的 **OpenAI 兼容接口**（默认指向 DeepSeek 地址，可替换为任意兼容服务或本机模型）进一步润色语境摘要与翻译；默认关闭，不配置也能完整使用。
- **专业词汇与网络热词，按语境区分**
  - 内置 83 个高频/网络词条、124 个领域义项、37 个热词，覆盖 AI、互联网、金融、法律、医学、游戏、学术与日常语境。
  - 一个词条可携带多个领域义项、关键词、易错点与例句；查询时计算语境相关度，把最贴切义项置顶，其余义项可展开对照。
- **自动更新词库**
  - 启动时检查、运行中每 6 小时检查一次，也可在「词库」页手动触发；订阅地址与开关均可配置。
  - 新词包下载后校验 schema、版本、字段与词条合法性，再与本地内置词库原子合并；重复更新幂等，损坏或过旧的远程包会被拒绝且保留现有词库。
  - 开源词库位于 [`lexicon/lexicon.json`](lexicon/lexicon.json)，默认订阅地址就是本仓库 `main` 分支上的该文件；合并词库更新后，已安装客户端即可自动收到新词。
- **跨应用划词**
  - 桌面端支持系统级快捷键 **`Ctrl+Shift+D`**（macOS 为 `⌘+Shift+D`）：先在其他应用里选中文字再按快捷键，字里会捕获选区并在光标旁的空白处打开置顶浮窗。捕获完成后会恢复原剪贴板内容。
  - Windows 安装包内置原生选区复制小助手；Linux 依次尝试 `xdotool`（X11）与 `wtype`（Wayland）；若目标应用不支持模拟复制，则回退到当前剪贴板文字。浮窗可拖动、可按 `Esc` 或失焦收起。
- **移动端**
  - Android 安装后可在本应用内长按选词；选中文字后通过系统文本菜单可「字里划词」或分享到字里查询。还提供可选的无障碍服务，在**其他应用**中选中并长按文字时直接触发查询；也可通过 `zili://lookup?text=...` 深度链接打开结果。
  - iOS 支持应用内长按选区查询与 `zili://lookup?text=...` 链接（可由快捷指令调用）。**受 iOS 系统限制，普通应用无法在后台读取其他 App 的文本选区**，因此没有 Android 那样跨应用的无障碍监听。

## 平台与产物

| 平台 | 状态 | 产物 / 入口 |
| --- | --- | --- |
| Windows 10/11 x64 | ✅ 已打包并实机验证 | [GitHub Releases](https://github.com/Lyyist-am/zili-reader/releases/latest) 中的 NSIS 安装包；未做代码签名，首次运行可能被 SmartScreen 提示 |
| Linux x64 | ✅ GitHub Actions 已构建 AppImage 与 deb；未在 Linux 实机运行 | [GitHub Releases](https://github.com/Lyyist-am/zili-reader/releases/latest) 中的 `Zili-0.1.0-linux-x86_64.AppImage` 与 `Zili-0.1.0-linux-amd64.deb`；本地可运行 `npm run package:linux` |
| Android | ✅ GitHub Actions 已构建可安装 Debug APK；未在真机/模拟器运行 | [GitHub Releases](https://github.com/Lyyist-am/zili-reader/releases/latest) 中的 `app-debug.apk` 或 Actions 的 `android-debug-apk` artifact |
| iOS | ✅ GitHub Actions 已在 macOS 上编译 iOS Simulator 产物；未在真机运行 | [GitHub Releases](https://github.com/Lyyist-am/zili-reader/releases/latest) 中的 `Zili-ios-simulator.zip`；也可在 macOS 上 `npm run ios:sync` 后用 Xcode 打开 `ios/App/App.xcworkspace`，真机分发需要自己的 Apple 开发者签名 |

> 各平台的构建流水线定义在 [`.github/workflows/release.yml`](.github/workflows/release.yml)。[`v0.1.0`](https://github.com/Lyyist-am/zili-reader/releases/tag/v0.1.0) 的四端构建及 Release 发布已在 GitHub Actions 全部通过；CI 在 Ubuntu 与 Windows 上均通过类型检查、31 个单元测试、词库校验和构建。桌面 Windows 版另外通过了打包后的 Playwright Electron 冒烟测试（9 项检查，详见 [`docs/e2e-report.json`](docs/e2e-report.json)）。Android APK 为 debug 签名；iOS 模拟器产物不能直接安装到真机。提交 PR 或发版前建议按下方命令在目标平台再跑一遍。

## 下载与安装

前往 **[GitHub Releases](https://github.com/Lyyist-am/zili-reader/releases/latest)** 下载最新版本：

- **Windows**：`Zili-0.1.0-win-x64.exe`。按向导安装，可选择目录。首次启动会创建桌面与开始菜单快捷方式。
- **Linux**：`Zili-0.1.0-linux-x86_64.AppImage`（`chmod +x` 后运行）或 `.deb`。AppImage 运行需要 FUSE，若系统没有可加 `--appimage-extract-and-run`。
- **Android**：`app-debug.apk`。允许「安装未知来源应用」后安装；这只是测试签名的 Debug 构建，不要用于正式分发。若安装了旧版本后签名一致即可覆盖安装；不同签名的测试包需先卸载再装。
- **iOS 模拟器**：`Zili-ios-simulator.zip`。解压后得到模拟器用 `.app`，不能直接装到 iPhone/iPad；真机需在 Xcode 配置 Team 后编译。

没有安装包时，也可以从源码运行（需要 Node.js ≥ 22）：

```bash
npm ci
npm start            # 构建并启动 Electron 桌面端
npm run dev:web      # 可选：在浏览器中预览 Web 界面（http://127.0.0.1:5173）
```

## 使用方法

1. **在本页划词**：用鼠标拖选任意单词、短语或句子，或双击单词。桌面端右侧会立即出现查询台，窄屏则展开在段落下方。结果卡片支持朗读、复制、重新查询、切换义项与展开词典释义。
2. **用翻译目标语言**：在首页工具栏的「翻译为」下拉框中选择目标语言，或到「设置 → 翻译」修改源语言与目标语言。选择会立即影响下一次查询。
3. **跨应用划词（桌面端）**：在浏览器、PDF 阅读器或任意应用中选中文字，按 `Ctrl+Shift+D`（macOS 为 `⌘+Shift+D`）。浮窗会出现在光标旁，拖动顶部栏可挪动；`Esc` 收起。若快捷键冲突或想换一个，可在设置里修改并查看注册是否成功。
4. **管理词库**：打开「词库」页可查看版本、词条数、覆盖领域与热词，按关键词搜索词条；点击「立即检查更新」手动拉取订阅源；在「订阅设置」里可修改 HTTPS 地址或关闭自动更新。
5. **可选 AI 增强**：在「设置 → AI 语境增强」中打开开关并填写接口地址、模型名与 API Key。关闭时应用只使用本地词库与公共词库/翻译接口。API Key 仅保存在本机应用数据中，不会写入仓库或上传到字里的服务器。
6. **移动端**：在 Android/iOS 本应用内长按并拖动手柄选择文字即可查询。Android 还可以在系统选中文字菜单中点击「字里划词」；若启用了无障碍服务，在其他应用中选中文字并长按会出现悬浮释义窗。

## 构建与测试

环境要求：Node.js 22+、npm；打包 Android 还需 JDK 21 与 Android SDK（设置 `ANDROID_HOME`）；iOS 需要 macOS + Xcode + CocoaPods。

```bash
npm ci
npm run typecheck          # TypeScript 严格检查
npm test                   # 31 个单元测试
npm run validate:lexicon   # 校验内置词库与发布包
npm run build              # 构建 Web 资源与 Electron 主进程
npm run test:e2e           # 启动真实 Electron，运行 9 项端到端检查

# 桌面端打包
npm run package:win        # Windows NSIS 安装包 → release/
npm run package:linux      # Linux AppImage + deb → release/

# 移动端同步 / 构建
npm run android:sync       # 构建 Web 并 cap sync（android + ios）
npm run android:build      # 需要 JDK 21 + Android SDK → android/app/build/outputs/apk/debug/app-debug.apk
npm run ios:sync
npm run ios:open           # 在 Xcode 中打开
```

`npm run test:e2e` 会启动本机 Electron，拦截在线接口并使用隔离的临时用户目录与本地词库订阅服务器，验证：

- 首页与内置词库加载；
- 桌面划词后得到语境释义与翻译，结果面板不遮挡原段落且使用黑体；
- 切换目标语言后查询结果变化（简中 → 日语 → 简中）；
- 设置可保存，订阅源中的新版本词库自动合并并可在词库页搜索，重复检查幂等；
- 置顶浮窗展示结果并可隐藏；
- 390px 窄屏将结果内联在段落下方；
- 重启后设置、词库版本与下载的词库仍然存在。

最近一次打包版运行结果：**9/9 通过，0 个渲染器错误**。详见 [`docs/e2e-report.json`](docs/e2e-report.json) 与 [`docs/screenshots/`](docs/screenshots/)。

### 关于真实联网

单元测试与 E2E 使用本地固定数据，不依赖外网。应用实际查询会请求第三方公共服务（如有道词典、Free Dictionary、MyMemory 等），可用性、配额与响应格式可能变化，应用会按来源降级并在界面标注。可选 AI 增强会把你选择的文字发送到你自己填写的 API 地址；启用前请确认该服务的隐私政策。

## 自动更新词库

### 词包结构

[`lexicon/lexicon.json`](lexicon/lexicon.json) 同时是内置数据源和默认的远程订阅源：

```json
{
  "schemaVersion": 1,
  "version": "2026.12.1",
  "updatedAt": "2026-12-19",
  "entries": [
    {
      "term": "agent",
      "aliases": ["AI agent", "real estate agent"],
      "language": "en",
      "brief": "可指 AI 智能体、法律与房产经纪人，也可指化学作用剂、特工或动因。",
      "tags": ["AI", "法律", "化学", "多义词"],
      "senses": [
        {
          "domain": "ai",
          "label": "智能体",
          "meaning": "在人工智能语境中，指能够感知环境、调用工具并自主规划与执行步骤以完成目标的系统或程序。",
          "keywords": ["智能体", "大模型", "工具调用", "agent", "自主规划"],
          "note": "强调自主规划与行动，不等同于普通聊天机器人。",
          "example": "The agent can browse the web, call tools and summarize the results."
        }
      ]
    }
  ]
}
```

完整文件还包含 `trending` 等可选字段，以当前数据和校验脚本为准。`domain` 可取 `ai`、`tech`、`medicine`、`law`、`finance`、`internet`、`gaming`、`academic`、`everyday`。

### 如何让词库跟上网络潮流

1. 编辑 [`lexicon/lexicon.json`](lexicon/lexicon.json)：为新词添加词条，**提升顶层的 `version`**（例如 `2026.12.2`）。一个词有多个领域的含义时，请拆成多个 `senses`，每个义项写清楚 `domain`、`label`、`meaning`、`keywords`、`note` 与 `example`。
2. 运行 `npm run lexicon:sync`，脚本会把发布词库复制到内置数据 [`src/data/lexicon.json`](src/data/lexicon.json)，并自动更新 [`lexicon/manifest.json`](lexicon/manifest.json) 的 `version`、`count`、`updatedAt` 与 `sha256`。
3. 运行 `npm run validate:lexicon` 与 `npm test`，提交 PR。PR 合并到 `main` 后，已安装客户端会在下次定时检查（最长约 6 小时）或启动时拉取新版本；分享新词不必发布新的安装包。

也可以搭建自己的 HTTPS 词库源，在「词库 → 订阅设置」里填入指向同样 JSON 的地址。客户端会拒绝低于当前版本、超过大小限制或字段不合法的词包，下载失败不影响已有词库。

## 项目结构

```text
src/
  core/           词库加载/合并、语境义项排序、在线查询、翻译与缓存
  components/     阅读器、结果面板、词库页、设置页
  platform/       浏览器 / Capacitor / Electron 适配层
  data/           构建内置词库与示例文章
electron/         Electron 主进程、预加载桥、置顶浮窗入口
native/windows/   Windows 选区复制小助手（C#，构建为 exe）
android/          Capacitor Android 工程（含可选无障碍服务）
ios/              Capacitor iOS 工程（含选区浮窗插件）
lexicon/          开源词库与清单（默认远程订阅源）
scripts/          构建、词库校验、打包辅助脚本
tests/            单元测试与桌面端 E2E
docs/             截图、E2E 报告
.github/workflows/ CI 与四端发布构建
```

## 隐私与数据

- 字里没有账号系统、广告或遥测；词库、设置与缓存都存储在设备本机。
- 查询时，所选文字会发送到在线词典/翻译服务（以及你主动启用的 AI 接口）以获取结果。如果不希望联网，断网时仍可使用内置词库与已缓存的结果。
- API Key 保存在本机应用数据中（Electron 为用户数据目录的 JSON，移动端/浏览器为 WebView 的本地存储），未额外加密。请勿在公共设备上保存密钥，也不要将密钥提交到本仓库。
- 安装包内置的 Windows 选区复制小助手仅在按下全局快捷键时模拟一次 `Ctrl+C`，用于读取当前选区，随后恢复剪贴板。它不会记录或上传剪贴板。
- Android 无障碍服务为**可选**，默认关闭；只读取用户主动选中文字后的文本，用于打开划词结果，不采集其他界面内容。

## 参与贡献

欢迎提交新词条、领域义项、新语言、UI 改进与平台适配：

1. Fork 本仓库并新建分支；
2. 代码改动请保持 `npm run typecheck`、`npm test` 通过；涉及查询链路的改动请补单元测试；
3. 词库改动请只改 [`lexicon/lexicon.json`](lexicon/lexicon.json) 后运行 `npm run lexicon:sync` 同步内置文件、清单计数与 SHA-256，再运行校验；
4. 在 Pull Request 中说明改动目的、验证方式；平台相关改动请附上截图或测试输出。

提交贡献即表示同意以 [MIT License](LICENSE) 发布。

## 致谢与许可

- 代码以 [MIT License](LICENSE) 开源，欢迎学习、修改与商用，但请保留版权与许可声明。
- 在线查询使用了第三方公开接口，其内容与可用性由各服务方负责；本项目与这些服务没有隶属关系。
- 图标、界面与示例文章为本项目原创；内置词库由项目维护者与贡献者共同编写，欢迎持续补充更准确、更贴近当下语境的义项。

如果字里对你有帮助，欢迎 Star、提交新词条或分享给同样爱阅读的人。
