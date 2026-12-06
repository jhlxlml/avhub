# AVHub 0.2.25

## 新功能

- **带缩略图的章节书签**：详情页「精彩片段 / 章节书签」升级为 16:9 可视化章节缩略图卡片网格，按需以只读方式调用 FFmpeg 截取对应时刻预览帧并写入应用自有缓存（绑定源文件指纹自动失效、删除书签同步清理、隐私模式自动保护），点击缩略图直接唤起独立 MPV 精准起播。
- **卡片悬停多帧预览**：媒体库网格视图中，鼠标悬停海报卡片 0.42 秒后自动轮播 5 张关键帧预览，顶部细条分段指示预览进度（基于有界应用自有缓存，不触碰原视频目录）；支持在「设置 → 外观与首页」开关控制，并自动尊重 JAV 隐私展示与减少动画设置。
- **标准 `.nfo` 批量导出**：在「设置 → 存储与备份」新增 Kodi / Jellyfin / Emby 兼容的标准 XML `.nfo` 批量导出，支持按「仅已匹配」或「全部媒体」打包为含 `manifest.json` 的 ZIP 归档并保留目录层级，全程不改动原媒体目录。
- **播放历史时间线页**：「最近播放」默认按播放时间倒序，并按 **今天 / 昨天 / 最近 7 天 / 年月 / 更早** 自动分组展示时间线轴与各组计数；支持单条移出播放历史以及顶部状态栏一键清空全部历史（带确认弹窗，不影响收藏、片单与本地文件）。
- **片单导出 / 导入（M3U8 / JSON）**：「我的片单」新增导出为标准 UTF-8 `.m3u8`（兼容 MPV / VLC / PotPlayer）与便携 `.json` 清单，并支持从 `.m3u8` / `.m3u` / `.json` 文件一键导入（按路径 / ID / 唯一文件名自动匹配本地在位媒体，同名片单自动去重并提示匹配统计）。

## 视觉与体验打磨

- **Cinema OS 全面视觉打磨**：统一 8 套深/浅主题下的表单输入与键盘焦点环（严格保持无边框控件规范与清晰 `outline`）、磨砂弹窗遮罩与浮层菜单、标签激活态、空状态区块、媒体卡片快捷操作与表格视图层次，以及管理页健康度/统计/刮削候选卡片微交互（全面兼容减少动画模式）。

## English

- **Thumbnail-backed Chapter Bookmarks**: upgraded Detail bookmarks to a 16:9 visual chapter card grid backed by an app-owned FFmpeg frame cache (source-fingerprint invalidation, automatic cleanup on delete, privacy-mode protection, and direct MPV start-time launch).
- **Hover Multi-Frame Card Preview**: hovering a Library card for 420ms cycles through 5 cached keyframe previews with a top segmented progress bar; configurable in Settings and automatically disabled under Privacy Mode or Reduced Motion.
- **Standard `.nfo` Batch Export**: export Kodi / Jellyfin / Emby-compatible XML `.nfo` archives (`only matched` or `all media`) with a `manifest.json` from Settings without touching original media folders.
- **Date-Grouped Watch History Timeline**: Watch History now groups playback records chronologically (Today, Yesterday, Last 7 Days, Month/Year, Earlier) with per-item removal and confirmed clear-all history.
- **Playlist Export & Import (M3U8 / JSON)**: export playlists to standard UTF-8 `.m3u8` (MPV/VLC/PotPlayer compatible) or portable `.json`, and import `.m3u8`/`.m3u`/`.json` playlists with automatic local library matching and duplicate-name handling.
- **Comprehensive Cinema OS UI Polish**: refined form inputs and keyboard focus rings, frosted modals and popovers, tabs, empty states, card quick tools, table view hierarchy, and Management/Scraper card micro-interactions across all 8 dark and light themes.
