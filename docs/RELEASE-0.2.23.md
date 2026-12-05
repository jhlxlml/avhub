# AVHub 0.2.23

## 新特性与架构升级

- **全新 Cinema OS 桌面界面正式转正**：默认启用新一代桌面界面，提供 8 款深色影院与浅色美术馆主题、首页沉浸式精选轮播、全屏无边框灯箱（支持双击/滚轮缩放与拖拽平移）、侧栏折叠与快捷分组、`Ctrl+K` 全局搜索与指令面板、以及 `?` 全局快捷键速查。
- **精简独立 MPV 播放架构与安装包**：移除旧版内嵌渲染宿主与历史前端依赖，保留独立的原画无损 MPV 播放窗口与 Electron 桌面控制；支持播放关闭后自动回刷「继续观看」与详情页进度、目录/剧集连播及热切换优化。
- **内置独立刮削中心**：集成独立刮削引擎（支持 TMDB、DMM、JavDB、JavBus、MGStage、AVBase、FC2 与本地 NFO/图片），支持候选审阅、人工字段锁定、剧照缓存、代理配置、加密凭证存储与一键自动绑定回媒体库（含封面与演员头像同步）。
- **更顺手的媒体库管理与日常交互**：
  - 顶栏「刷新媒体库」按钮现直接触发目录增量扫描并在完成后自动刷新视图；设置中新增「启动时自动增量扫描」开关。
  - 详情页「更多操作」新增「顺时针旋转封面 90°」，仅处理应用自有封面缓存，不改动原视频文件。
  - 媒体库已激活筛选条件胶囊常驻可见并支持一键清除；悬浮翻页栏、主题偏好持久化与浅色模式对比度全面修复。
  - 修复 Windows 小写盘符路径启动导致的白屏拦截问题、全新数据库首次播放异常及跨进程 `safeStorage` 凭证解密兜底。

## 使用提示

- 便携版数据默认保存在可执行文件同级的 `AVHub-data` 目录，也可在「设置 → 存储与备份」中查看目录或导入/导出备份。
- 原视频目录默认只读；文件重命名与系统回收站功能需在「媒体管理」中按目录单独授权。
- 播放保持原画质量，不做静默有损转码。

## English

- **Cinema OS becomes the official desktop UI**: introduces 8 curated dark/light themes, an immersive Home Hero carousel, frameless zoom/pan image lightboxes, collapsible sidebar navigation, `Ctrl+K` command/search palette, and a `?` keyboard shortcuts modal.
- **Streamlined independent MPV playback & packaging**: retired legacy embedded rendering host and unused frontend packages, keeping lossless original-quality playback via independent MPV with automatic progress sync on close, queue navigation, and smaller Windows portable builds.
- **Built-in independent Scraper Workspace**: integrates TMDB, DMM, JavDB, JavBus, MGStage, AVBase, FC2, and local NFO/image workflows with candidate review, manual-edit preservation, proxy support, encrypted credentials, and one-click binding to the local library.
- **Library & desktop polish**: topbar refresh now triggers real directory scanning (plus an optional auto-scan-on-startup setting), added 90° clockwise cover rotation in Detail (cache-only, read-only originals), persistent active filter chips, persisted UI preferences across restarts, light-mode contrast refinements, and Windows lowercase drive-letter launch fix.
