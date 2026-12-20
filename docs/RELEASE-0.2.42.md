# AVHub 0.2.42

## 全库字幕全文检索与 `Ctrl + K` 空降播放

- **本地增量字幕全文检索**：为应用私有目录 `DATA/subtitles/` 下的所有 AI 与关联字幕（`.srt` / `.ass` / `.ssa` / `.vtt`）建立轻量增量索引，支持中日韩与英文子串检索并自动合并同片 2 秒内的双语/单语重复命中。
- **全局搜索搜台词直达画面**：在 Spotlight 全局搜索（`Ctrl + K`）输入任意台词关键词即可命中具体影片与时间点，回车或点击直接拉起 MPV 精准空降那一秒播放（隐私模式下自动隐藏敏感文本）。

## 多机工作流配置一键迁移

- **前后端配置统一导出与导入（`avhub-preferences-v2`）**：在「设置 → 存储与备份 → 多机工作流配置迁移」中，一键同时导出智能视图、AI 字幕/翻译设置（自动剔除 `llamaApiKey` 保障安全）、重命名模板、片头/片尾跳过、主题，以及后端字幕外观、MPV 跳播策略、步进与扫描排除目录等配置；在新电脑导入后立即生效并同步刷新侧栏智能视图。

## MPV 播放栏字幕实时调节与剧集跳过打点

- **播放设置面板新增字幕字号与位置调节**：独立 MPV 窗口设置面板直接支持实时调节「字幕字号」（`−` / 复位 / `+`）与「字幕位置」（`↑` / 复位 / `↓`），所见即所得并带 OSD 提示。
- **剧集片头/片尾一键打点**：面板新增「`设片头`」与「`设片尾`」快捷按钮，播放到片头结束或片尾开始时一键记录，后续同系列剧集自动跳过片头、到点自动切下一集。

## 离线 AI 字幕引擎修复

- **自动忽略新版 `whisper.cpp` 废弃的 `main.exe` 占位程序**：解压与扫描内置引擎目录时，若同目录存在 `whisper-cli.exe`，自动跳过并忽略已废弃的 `main.exe`（同时继续兼容 PotPlayer 仅含 `main.exe` 的目录），彻底修复新安装电脑报错 `The binary 'main.exe' is deprecated` 的问题。

## English

- **Full-Library Subtitle Search (`Ctrl + K` Jump-to-Moment)**: Added an incremental local subtitle index over `DATA/subtitles/` with 2-second bilingual/mono deduplication and CJK/Latin substring matching; searching in Spotlight (`Ctrl + K`) surfaces matching dialogue lines with timestamps that launch MPV directly at that second.
- **Multi-PC Workflow Profile Migration (`avhub-preferences-v2`)**: Upgraded Settings preference export/import to bundle both frontend workflow preferences (Smart Views, AI subtitle/translation settings with `llamaApiKey` automatically stripped, rename templates, intro/outro skips, theme) and portable backend preferences (subtitle appearance, MPV seek policy, step durations, scan ignore dirs).
- **MPV Live Subtitle Controls & Series Intro/Outro Quick-Mark**: Added interactive subtitle scale (`− / reset / +`), subtitle vertical position (`↑ / reset / ↓`), and one-click `Set Intro` / `Set Outro` skip markers directly inside the standalone MPV settings panel.
- **Fix Deprecated `main.exe` Stub in Newer `whisper.cpp` Builds**: Skip extracting and ignore deprecated `main.exe` stubs whenever `whisper-cli.exe` is present in the same directory while preserving PotPlayer compatibility.
