# AVHub 0.2.43

## 本地 AI 影库策展助手（单部 + 批量）

- **作品详情页一键 AI 整理**：直接复用已配置的本地 `llama.cpp` / OpenAI 兼容接口，在作品详情页支持一键「**AI 中译润色**」简介（自动保存）、一键「**AI 推荐标签**」（点击建议芯片即时添加或全部添加）以及结合本地字幕节选的「**AI 生成看点摘要**」（直接输出纯净文本写入观影笔记）。
- **媒体库批量 AI 策展**：在媒体库多选菜单新增「**批量 AI 中译润色简介**」与「**批量 AI 补全标签**」，后台串行执行，底部浮动进度条实时汇报成功/跳过/失败数并支持随时停止。

## MPV 看片闭环升级

- **播放中一键设封面与书签速记**：在独立 MPV 播放窗口新增 **`Shift + C` / 面板「设封面」**（抓取当前帧为高画质 JPEG 直接设为作品封面）与 **`N` / 面板「记笔记」**（在当前时间点打书签并自动追加 `- [MM:SS] 精彩瞬间` 到作品观影笔记）。
- **详情页实时无感同步**：MPV 内截帧入画廊、设封面、打书签与记笔记后自动同步刷新详情页封面与画廊缓存。

## 画廊墙、年度观影热力图、猜你想看与深度浏览

- **纯画面沉浸画廊墙**：媒体库新增「**画廊墙**」视图，无边框大圆角封面紧凑排布，悬停平滑浮现暗色渐变标题/规格浮层并将快捷操作移至右上角，零遮挡。
- **364 天观影热力图 & 首页「猜你想看」**：管理面板片库统计新增 52 周 × 7 天 GitHub 风格年度观影热力图；首页新增纯本地离线「**猜你想看**」推荐栏，按高分/收藏/已看演员与题材偏好智能推荐未看作品。
- **演员页与剧集页增强**：演员详情页新增「已看进度 / 均分徽标」、跨年份作品「按发行年份筛选」条与「一键生成演员片单」；剧集分组详情页新增自动缺集检测提醒。

## 多版本画质对比、冷备盘标注与界面精修

- **重复与多版本规格深度对比**：多版本检测补充视频编码、音频编码、估算码率（Mbps）与已关联字幕数，综合画质与字幕完备度智能推荐保留版本。
- **应用自有缓存可视化治理**：空间排行页顶部可视化展示 5 类应用自有缓存占用，支持一键清理可再生预览与临时抓帧，绝不触碰原视频、自定义封面与字幕。
- **冷备归档盘标注**：媒体目录支持填写硬盘备注与「冷备归档盘」标记，拔盘离线后平和展示「冷备离线 · 资料可浏览」并禁用误触扫描。
- **观影笔记与媒体管理 UI 精修**：观影笔记升级为阅读/编辑分离手账卡片（支持轻量化标题/加粗/要点排版、自动增高编辑器与 `Ctrl + Enter` 快捷保存）；媒体管理页扫描完成后自动收束为可关闭的单行状态条，并统一对齐所有目录卡片高度与间距。

## English

- **Local `llama.cpp` AI Library Curator (Single & Batch)**: Added one-click AI overview translation/polishing, clickable AI tag suggestions, and subtitle-aware note summaries on the Detail page, plus background batch overview translation and tag completion with live progress and cancellation from the Library multi-select menu.
- **MPV Capture, Cover & Note Loop**: Added `Shift + C` / panel "Set Cover" (captures the current frame directly as the custom cover) and `N` / panel "Bookmark + Note" (saves a bookmark and appends a timestamped entry to viewing notes), with live sync back to the Detail page.
- **Gallery Wall, 364-Day Viewing Heatmap & Local Recommendations**: Added a frameless Gallery Wall view mode in Library, a 52-week GitHub-style viewing activity heatmap in Stats, a local offline "Recommended for You" Home shelf, actor watched/rating/year insights with one-click actor playlists, and missing-episode detection in Series view.
- **Multi-Version Quality Compare, Cache Governance & UI Polish**: Enriched duplicate/multi-version comparison with video/audio codecs, bitrate (Mbps), and subtitle counts; added a 5-bucket application cache governance bar with safe cleanup; added cold-archive disk labels; redesigned Viewing Notes into a reading/editing card; and refined Management scan status banners and directory card alignment.
