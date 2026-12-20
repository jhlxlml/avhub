# AVHub 0.2.40

## 全链路离线 AI 字幕与翻译工作室

- **本地 Whisper 引擎复用 + 内置一键下载中心**：自动检测并复用本地 PotPlayer 等目录中已下载的 `whisper.cpp`（CUDA/Vulkan）/ `Faster-Whisper-XXL` 引擎与 GGML/CT2 模型；全新环境可直接在工作室弹窗内一键下载 `whisper.cpp`（NVIDIA CUDA 或通用 CPU 版）及常用 GGML 语音模型（支持 `hf-mirror` 国内镜像与 HuggingFace 官方源，带实时下载进度与取消，安装至应用私有目录 `DATA/whisper/`）。
- **极速提取音轨与真实实时进度**：采用 FFmpeg `-discard:v all` 解封装跳过视频流、轻量重采样与 `-progress pipe:1` 实时进度流，大体积 4K 视频提音轨大幅提速且进度平滑可见；识别阶段内置 `-mc 0` 防复读参数与多语种 Whisper 幻觉台词自动清洗；顶栏新增全局实时进度胶囊（支持多任务队列计数与跨页完成提醒）。
- **本地大模型（`llama.cpp` / OpenAI API）与 Google 翻译**：支持识别后自动翻译或直接翻译已有外挂字幕及 MKV 内嵌文本字幕（免重新识别）。自动注入片名、演员名单、术语提示词与前文 2 句上下文，关闭思考链并限制 `max_tokens` 防止超时，支持翻译中断保留原语字幕 + 分批断点续译与漏译条目自动补翻。
- **精排双语 `.ass` + 双语/单语 MPV 自由切换 + 字幕微调编辑器**：双语模式支持输出主译文大字高亮 + 原文小字淡色的精排 `.ass`，并同步生成纯译文单语 `.srt`；独立 MPV 启动/切集时全量挂载所有关联/AI 字幕轨，按 `Shift+V` 可在双语精排 / 纯译文单语 / AI 原语之间自由切换。详情页新增「预览/编辑」弹窗（搜索、点击时间点跳播、就地改字、时间轴平移、Shift 连选批量删除与撤销）及一键导出 `.srt`。
- **媒体库字幕状态筛选与一键批量补全**：媒体库筛选升级为「字幕状态」（`有字幕` / `无字幕` / `有中文字幕` / `仅外语字幕`），综合识别内嵌与 AI/私有字幕，筛选「无字幕」时支持一键「批量 AI 补全本页字幕」串行排队处理。

## 高光片段影院（Highlight Clip Cinema）

- **区间高光标记与标签**：书签升级支持结束时间点（区间片段）与自定义标签，MPV 播放窗口新增 `Alt + B` 一键标记起止高光区间并自动保存。
- **高光自动连播串烧与无损导出**：作品详情与全局精彩片段中心支持按标签筛选、自动跳播并到点切下一高光的无损串烧影院，并支持一键流拷贝无损导出精彩片段。

## 局域网手机遥控与无线投屏（LAN Companion）

- **动态 6 位 PIN 安全配对**：设置页一键开启局域网伴侣服务，同一 Wi-Fi 下手机扫码/打开地址输入动态 6 位 PIN（`HttpOnly` 会话 Cookie，支持随时轮换 PIN）即可无线遥控独立 MPV（播放/暂停、进度快进退、音量、切字幕/音轨、截图、高光打点、上下集切换）及浏览片库远程起播。

## 智能整理重命名引擎升级与交互增强

- **Emby / Jellyfin / JAV 专业模板与安全预检**：批量智能重命名新增 Emby/Jellyfin/JAV 常用预设、`{codec}/{hdr}/{orig}` 变量、批量文本查找替换/清理规则、Windows 245 字符路径长度预检与自动截断保护，以及 Dry-Run 预览状态分组标签。
- **MPV & Spotlight & 媒体库效率增强**：MPV 新增 `Shift + ↑ / ↓` 实时调节字幕垂直位置；全局 Spotlight（`Ctrl + K`）支持直达已保存智能视图；媒体库多选栏新增批量连播与批量清除播放历史。

## English

- **Offline AI Subtitle & Translation Studio**: Auto-detects and reuses existing PotPlayer / local `whisper.cpp` (CUDA/Vulkan) & `Faster-Whisper-XXL` engines and models, plus a built-in one-click downloader for `whisper.cpp` (CUDA/CPU) and GGML models (`hf-mirror` & HuggingFace) into `DATA/whisper/`. Features accelerated FFmpeg audio extraction (`-discard:v all` + real-time progress pipe), Whisper hallucination & repetition cleaning, context-aware `llama.cpp` / OpenAI API & Google translation with resumable batch checkpoints and missing-line auto-repair, direct MKV embedded text subtitle translation, styled bilingual `.ass` + mono `.srt` dual-track output with full MPV `Shift+V` track switching, an interactive subtitle preview/edit/multi-delete/time-shift modal, `.srt` export, and Library subtitle-status filtering (`any / none / zh / foreign`) with one-click batch AI fill.
- **Highlight Clip Cinema**: Extended bookmarks with end positions and tags, MPV `Alt + B` in-window clip range marking, auto-advancing highlight clip reels, and lossless stream-copy clip export.
- **LAN Companion & Wireless MPV Remote**: Local-network mobile remote & cast companion secured with a dynamic 6-digit PIN and `HttpOnly` session cookie (start/stop/rotate PIN in Settings).
- **Smart Organize Engine & Workflow Polish**: Added Emby/Jellyfin/JAV rename templates, `{codec}/{hdr}/{orig}` tokens, find/replace cleanup, Windows 245-char path-length preflight, MPV `Shift + ↑/↓` subtitle vertical position hotkeys, Spotlight smart view navigation, and Library bulk play / bulk clear-history actions.
