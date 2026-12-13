# AVHub 0.2.36

## 媒体扫描排障、自定义排除目录与自动增量扫描

- **扫描错误详情抽屉与一键处理**：扫描状态卡片中文化并高亮展示错误数，支持展开「查看错误详情」，按错误原因分类筛选、搜索、复制日志、在资源管理器定位问题路径，并提供「重试失败项」与「忽略并清除」操作。
- **系统目录自动过滤与自定义排除规则**：自动跳过 `$RECYCLE.BIN`、`System Volume Information` 等操作系统受保护目录，避免盘符根目录扫描误报；「媒体管理 → 目录与权限」新增自定义忽略子目录名（含 `Temp`/`Sample`/`@eaDir`/`Games` 等快捷预设）。
- **可选自动增量扫描**：新增「启动时静默增量扫描」与定时增量扫描（关闭 / 30 分钟 / 1 小时 / 2 小时 / 6 小时），仅在空闲且未播放时静默运行，发现新片后轻量提示。

## 字幕全链路、无损片段导出与 MPV 播控细化

- **片库字幕筛选与文件夹批量匹配**：媒体库筛选抽屉新增「有内封字幕 / 无内封字幕」筛选；媒体管理新增「批量匹配字幕」，选择本地字幕目录即可按文件名或番号自动关联 `.srt`/`.ass`/`.ssa`/`.vtt` 外挂字幕。
- **详情页书签无损片段导出（`-c copy`）**：精彩片段书签支持设置起止时间并用 FFmpeg 原画流拷贝导出独立视频片段，零重编码、不损画质、绝不修改原片。
- **MPV 独立播放器无损增强**：新增字幕快捷控制（`V` 显隐、`Z`/`X` 延迟 `±0.2s`、`G`/`Shift+G` 缩放 `±0.1x`）、`,` / `.` 逐帧步进（OSD 精确到 `0.01s`）、`H` 无损水平镜像翻转与 `Shift+S` 倍速快捷循环。

## 浏览、发现、隐私与片库维护升级

- **详情页时间轴预览帧（Storyboard）**：影像画廊新增 9 / 12 帧时间轴均匀抽帧并私有缓存（源文件变化自动失效），点击任意帧从该时间点起播 MPV，悬停可一键设为作品封面。
- **全局老板键（`Ctrl+Shift+H`）**：系统级热键一键联动停播并保存 MPV 进度、开启隐私模式并最小化主窗口；`Ctrl+K` Spotlight 2.0 支持跨作品/演员/片单/标签检索与更多 `>` 快捷指令。
- **观影习惯看板、预览缓存清理与极短片筛查**：片库统计新增近 30 天 / 近 12 个月原生 SVG 柱状图与常看演员/标签/厂牌 Top 榜；空间排行新增应用私有预览缓存占用统计与安全清理，以及 `≤ 60 秒` 疑似样本/极短片筛查。
- **离线 `.nfo` 一键重读、演员合作图谱、剧集专题页与片单升级**：支持单部/按目录/批量离线重读本地 `.nfo` 与封面；演员页新增高频合作演员、4K 筛选与「连播未看」；剧集专题页新增进度条、连播本季、跳过片头片尾配置与批量标为已看；片单新增总体积统计、观看状态筛选与「移出已看」；首页继续观看支持一键移出并新增「4K 未看精选」发现行。

## English

- **Scan Error Drawer, Custom Exclusions & Auto Incremental Scan**: Added an interactive scan error details drawer (grouped reason filters, search, copy log, reveal path, retry failed items, clear errors), automatic OS protected directory skipping (`$RECYCLE.BIN`, `System Volume Information`), custom ignored folder names, and optional quiet startup/periodic incremental scans.
- **Subtitle Workflow, Lossless Clip Export & MPV Controls**: Added embedded subtitle filtering (`has_subtitles`), batch folder subtitle auto-matching by filename/catalog number, lossless FFmpeg `-c copy` bookmark clip export, and MPV hotkeys for subtitles (`V`, `Z`/`X`, `G`/`Shift+G`), frame-stepping (`,`/`.`), lossless horizontal mirror (`H`), and quick speed cycling (`Shift+S`).
- **Storyboard, Boss Key, Spotlight 2.0 & Library Curation**: Added cached 9/12-frame Storyboard previews with click-to-play and set-as-cover, global Boss Key (`Ctrl+Shift+H`), cross-entity `Ctrl+K` Spotlight search (media/actors/playlists/tags + commands), 30-day/12-month SVG viewing habits dashboard, private preview cache cleanup, `≤60s` short-clip screening, offline `.nfo` re-ingest, actor co-stars, Series detail progress/skip header, Playlist watched filters, and Home Continue cleanup + 4K Unwatched row.
