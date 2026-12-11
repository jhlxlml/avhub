# AVHub

[English](README.en.md) · 简体中文

版本下载与更新说明请查看 [GitHub Releases](https://github.com/jhlxlml/avhub/releases)。

AVHub 是面向 Windows 的本地离线视频库与原画桌面播放器（**Cinema OS** 界面）：将多个本地视频目录汇总到一个影院式桌面空间，支持首页精选、封面墙/列表/文件夹浏览、作品详情、片单管理、可选独立刮削中心与 **独立 MPV 原画播放**。

---

## 核心原则与安全边界

- **仅支持 Electron 桌面版**：React + TypeScript（`cinema-os/`）、FastAPI 和 localhost 媒体服务均为桌面内部架构，不是独立网页产品。
- **原文件默认只读**：扫描、浏览、封面生成与播放均不修改原视频。仅在“设置 → 媒体目录”逐目录授权后，才允许单文件重命名或移入 Windows 系统回收站（批量回收上限 500 项，先预检再串行执行，不降级为永久删除，不创建视频回收副本）。永久删除需在“回收记录”中单独授权并再次确认，且仅针对精确匹配的 AVHub 回收项。
- **保留原始画质**：播放直接由独立 MPV 解码原文件，不静默转码、降分辨率、降位深或强制将 HDR 映射到 SDR。
- **日常完全离线**：依赖安装完成或使用便携包后，日常扫描、索引与播放无需联网。在线元数据刮削为独立可选工作区，仅在用户主动触发搜索/导入并人工核对候选身份后写入独立目录。
- **历史归档**：
  - 历史网页版源码冻结于 [archive/web-legacy-2026-10-05](archive/web-legacy-2026-10-05/ARCHIVE.md)。
  - 早期旧前端及内嵌 MPV 渲染宿主归档于 [archive/legacy-embedded-and-ui-2026-12-04](archive/legacy-embedded-and-ui-2026-12-04/ARCHIVE.md)。
  - 归档目录仅作参考，不参与当前构建与打包。

当前应用界面为中文；英文 README 不代表已提供英文界面。仓库主要保存源码，不包含 FFmpeg/MPV 可执行文件、个人媒体库或便携 EXE。

---

## 功能概览

### 媒体库与界面（Cinema OS）

- **首页精选与轮播**：按日生成多样化精选横幅，支持固定我的精选、自动轮播与悬停暂停、横向/竖向封面自适应融合展示。
- **多目录索引与本地 NFO 回填**：支持原生文件夹选择器添加多个目录、单目录扫描、启动可选增量扫描、中断恢复与失效目录重定位；扫描时自动只读回填同目录 Kodi/Emby `.nfo` 与海报/剧照（不改动原目录、不覆盖已有匹配与人工编辑）。
- **筛选、智能视图与高效检索**：`Ctrl + K` 全局搜索与演员搜索支持中文拼音首字母检索与最近搜索历史，内置「今晚看什么」随机抽片器与片商/系列/厂牌探索中心；支持自定义智能视图（保存/重命名/删除）、按目录/格式/时长/分辨率/观看状态筛选、封面墙/列表/文件夹树视图与右键快捷菜单。
- **作品详情、内嵌章节与字幕管理**：横竖向封面自适应布局与无外框全屏灯箱；自动读取 MKV/MP4 内嵌章节与精彩时间点书签（支持跨片书签画廊跳播）；支持同系列剧集「跳过片头（秒）」记忆、安全关联本地外挂字幕至应用私有目录与字幕偏移复位；支持 `F / W / P / E / Shift+Enter` 快捷键（按 `?` 查看全部速查）。
- **片单管理**：支持创建、重命名、拖拽排序、批量加入与跨页移除（可撤销）、导入导出（`.m3u8` / `.json`）、已看进度统计及顺序 / 随机 / 仅未看连播。
- **批量整理、重复检测与片库统计**：支持批量修改分类归属/片商/厂牌/年份/标签/评分与按规则批量重命名；支持重复与多版本画质对比及一键安全回收低画质副本（严格受目录权限保护，支持回收记录恢复）；片库统计提供画质分布、热门标签/演员、近 6 个月观影足迹与一键导出已匹配 `.nfo`。
- **主题与隐私模式**：内置 8 套深/浅色主题与顶栏快捷皮肤切换；顶栏隐私开关可即时隐藏敏感封面与标题。

### 独立 MPV 原画播放

- **单一原生引擎**：直接使用独立 MPV 窗口解码原文件，保留原始分辨率、位深与色彩信息，免去跨进程画面嵌合与混合 DPI 几何校准问题。
- **自定义无边框 OSD 与首选轨道**：顶部控制栏支持鼠标拖动、置顶与窗口控制；时间胶囊可点击切换**总时长 / 剩余时间**；支持持久化首选字幕语言与首选音轨语言自动匹配，切集/队列切换弹出 OSD 标题提示。
- **进度、连播、书签与截图**：自动保存与续播进度，支持同剧集/同目录/片单自动连播，主窗口底部悬浮播放条支持队列进度显示与上/下一部切换；按 **C** 键保存原分辨率 PNG 截图并自动同步至详情页影像画廊。
- **快捷键**：`Space` / `K` 播放暂停，`←` / `→` 快退快进 5 秒，`J` / `L` 快退快进 10 秒，`↑` / `↓` 或滚轮音量，`B` / `Shift+B` 保存与跳转书签，`Shift+L` A-B 片段循环，`A` / `Shift+V` 切音轨与字幕轨，`[` / `]` / `Backspace` 调节与复位倍速，`T` 窗口置顶，`F` 全屏，`C` 原分辨率截图，`PageUp` / `PageDown` 切集，`Q` 关闭并保存进度。详见 [独立窗口验证与性能边界](docs/MPV-INDEPENDENT-ACCEPTANCE.md)。

### 独立刮削中心（可选）

- 支持按番号/标题搜索外部来源（TMDB、DMM、JavDB、JavBus、AVBase、AirAV、MGStage、FC2）或导入本地 `.nfo` / `.json`，自动清洗常见中字/画质/分段后缀并保留前导零；批量检索支持「跳过已有完整资料」与失败任务行内「改词重搜」。
- 支持字段来源追踪、人工覆盖锁定（重新刮削不覆盖手动值）、缺中文/简介筛选、演员头像批量补全与重复演员合并、独立图片缓存与无外框灯箱浏览，以及一键绑定封面与元数据到媒体库。
- 来源凭证与站点会话使用 Windows `safeStorage` 加密保存，支持直连 / 系统代理 / 自定义代理配置。

### 数据、备份与迁移

- SQLite（项目内校验的固定版本）持久化媒体索引、收藏、标签、片单、观看进度与偏好；默认数据目录位于应用旁的 `AVHub-data/`（环境变量 `AVHUB_DATA_DIR` 优先级最高）。
- 支持在“设置 → 数据管理”更换空数据目录并在下次启动时安全迁移（迁移上限 2 GB，保留旧目录，不搬动原视频）；支持数据库备份与含封面的媒体库备份/恢复。

---

## 使用已有便携包

Releases 提供便携包格式：推荐下载文件夹 ZIP，完整解压到可写目录后运行 `AVHub.exe`（请保留同级运行依赖，不要在压缩包内直接启动）；也提供单文件便携 EXE。

便携包已内置所需运行时，无需另装 Python、Node.js、FFmpeg 或 MPV。媒体库默认保存在 `AVHub-data/`，移动便携版时请完全退出应用后将程序与 `AVHub-data/` 一并移动。

---

## 从源码运行

以下命令在项目根目录的 PowerShell 中执行。首次安装依赖需联网，完成后日常浏览与播放可完全离线。

### 1. 环境要求

| 依赖 | 要求 |
| --- | --- |
| 系统 | Windows x64 |
| Python | 3.10+（当前验证环境为 3.13） |
| Node.js | 22.12+（当前验证环境为 24） |
| FFmpeg / FFprobe | Windows 可执行文件，置于 `bin/` 或加入 PATH（打包时必须位于 `bin/`） |
| 独立 MPV | 通过 `npm run prepare:mpv` 准备至 `bin/mpv/` |
| Microsoft Edge | 仅运行 Playwright UI 自动化测试时需要 |

### 2. 安装依赖与准备运行时

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
npm ci
node node_modules/electron/install.js
npm run prepare:sqlite
npm run prepare:mpv
```

如果终端提示 PowerShell 执行策略阻止激活虚拟环境，可先执行 `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass`。

### 3. 启动桌面端

```powershell
npm run dev
```

`npm run dev`（与 `npm run electron:dev` 等价）会构建 Cinema OS 前端、刮削引擎与 Electron 主进程，校验独立 MPV 运行库并启动桌面应用；本地 FastAPI 服务由 Electron 自动管理端口与生命周期，无需手动运行 `run.py`。也可双击 [启动AVHub.bat](启动AVHub.bat) 启动。

如需指定 Python 路径或独立数据目录：

```powershell
$env:AVHUB_PYTHON = (Resolve-Path .\.venv\Scripts\python.exe).Path
$env:AVHUB_DATA_DIR = 'D:\AVHubData'
npm run dev
```

---

## 开发、测试与打包

### 常用验证命令

```powershell
npm run build                    # 构建 Cinema OS 前端与刮削引擎并更新 build-info.json
npm run build:electron           # 编译 Electron 主进程 TypeScript
npm run test:backend             # Python 后端回归测试
npm run cinema:test              # Cinema OS Playwright UI 回归测试
npm run test:electron            # 真实 Electron 启动/退出冒烟测试
npm run test:electron:icon       # 应用图标与默认桌面启动测试
npm run cinema:test:live         # Cinema OS 真实本地媒体库桌面测试
npm run test:electron:mpv:independent # 独立 MPV 协调与恢复测试
```

更多测试入口见 [package.json](package.json)。GitHub Actions（[.github/workflows/windows.yml](.github/workflows/windows.yml)）在每次推送 `main` / PR 时运行回归验证，不自动打包发布。

### 打包 Windows 便携版

日常迭代无需打包。需要生成分发包时，确保 `bin/ffmpeg.exe`、`bin/ffprobe.exe`、`bin/mpv/mpv.exe` 及对应许可文件已就绪，然后执行：

```powershell
npm run build
npm run build:electron
npm run package:windows
```

完整一键构建后端与便携包脚本见 [scripts/build-windows.ps1](scripts/build-windows.ps1)（需 PowerShell 7）。输出位于 `dist/electron/`。

---

## 项目结构

```text
avhub/
├─ cinema-os/             Cinema OS 前端界面（React + TypeScript）、独立刮削引擎与测试
├─ electron/
│  ├─ src/                Electron 主进程、独立 MPV 控制、安全桥接与原生文件操作
│  └─ assets/             应用图标（ICO / PNG）与校验清单
├─ app/                   FastAPI 本地服务、SQLite 索引、扫描、缩略图与文件操作
├─ bin/                   FFmpeg / FFprobe 与独立 MPV 运行时（不纳入 Git）
├─ scripts/               构建、运行时准备、版本信息与验证脚本
├─ tests/                 Python 后端回归测试
├─ archive/               冻结的历史源码归档（不参与构建与打包）
├─ docs/                  设计、验收与专项记录
├─ run.py                 Electron 内部后端与数据迁移入口
└─ package.json           构建、测试与 Windows 打包配置
```

---

## 许可证

项目采用 [GNU GPL v3](LICENSE)。FFmpeg、MPV 等第三方组件遵循各自许可证，分发便携包时请确保附带对应构建说明与许可文件。
