# AVHub 0.2.35

## MPV 进度条实时画面预览与自定义步长

- **进度条悬停实时缩略图预览**：鼠标悬停 MPV 独立播放器进度条时，主进程按需单飞抽取 `224px` 宽 BGRA 预览帧并通过 MPV 原生 `overlay-add` 叠加在进度条上方；预览帧仅驻留会话自有临时目录（上限 32 张），切集与关闭播放自动清理，原视频保持只读且不影响解码性能。
- **自定义键盘快进/快退步长**：设置页「播放器控制」新增 `←/→`（1–60 秒）与 `J/L`（5–120 秒）自定义步长配置，满足不同片长用户的跳播习惯。

## 播放队列控场与片单智能重排

- **实时播放队列抽屉**：点击底部播放控制条的「队列 X/Y」按钮可展开当前连播队列（支持普通连播与跨片书签合集），支持点击任意条目直接切播、移除单条、打乱剩余队列以及一键另存为永久片单。
- **片单智能重排**：片单工具栏新增一键重排（未看优先 / 按分辨率降序 / 按时长降序 / 按名称 A→Z / 随机打乱）并立即持久化保存。

## 大媒体库管理、标签治理与刮削容错

- **全库标签管理中心 & 规格自动补标**：媒体管理新增「标签管理」页，支持全库标签统计、一键重命名或合并同义标签（自动去重）、批量删除冗余标签，以及按 4K/8K 与内嵌中文字幕自动补标（纯元数据操作，不改动原文件）。
- **媒体库空间占用排行（Top 50 大文件）**：媒体管理新增「空间排行」页，直观列出最占磁盘空间的影片（体积、分辨率、封装、估算码率），支持按观看状态（全部/已看/未看）与目录筛选，并可一键跳转详情、定位文件或经目录授权安全移入系统回收站。
- **刮削中心失败项换源重搜与任务摘要**：任务页新增批量命中率摘要条与「换源重搜失败项」一键切换来源重搜；单条失败任务支持同时改词与切换刮削源。
- **详情页效率与结构优化**：详情页更多操作新增「复制作品信息卡片」（番号 + 标题 + 演员 + 时长 + 规格），并将书签与内嵌章节模块独立拆分，提升长期可维护性。

## English

- **MPV Timeline Hover Thumbnails & Custom Seek Steps**: added on-demand single-flight FFmpeg BGRA frame previews rendered via MPV `overlay-add` when hovering the timeline (bounded 32-frame session cache, auto-cleaned on switch/close, read-only original media); added configurable `←/→` (1–60s) and `J/L` (5–120s) keyboard seek steps in Settings.
- **Live Playback Queue Drawer & Playlist Smart Sort**: added an interactive queue modal from the Playback Dock (jump to any entry, remove item, shuffle remaining, or save as a permanent playlist) and one-click playlist reordering (unwatched first, resolution, duration, title, shuffle).
- **Tag Management Center, Largest Files Ranking & Scraper Retry**: added Tag Management (`rename/merge`, `delete`, and `auto-specs` tagging for 4K/8K/Chinese subtitles), Top 50 Largest Files storage ranking with watched/root filters and permission-gated recycle, scraper batch hit-rate summary and one-click alternate-source retry for failed tasks, one-click info card copy on Detail pages, and modularized `DetailBookmarksSection`.
