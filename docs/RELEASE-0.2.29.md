# AVHub 0.2.29

## 新功能与效率升级

- **刮削与演员批量管理提效**：
  - 演员批量补全头像取消 30 人上限，新增实时进度条、命中/跳过计数、各来源命中统计（`Gfriends / AVBase / JavBus / TMDB`）及随时停止按钮（已保存头像即时保留）。
  - 刮削中心任务页新增失败任务一键「重试失败 (N)」快捷按钮。
  - 演员详情页新增「合并重复演员」，支持将重复演员的全部作品、别名与缺失头像/简介在单事务内安全合并。
- **观影队列、智能视图与跨片书签**：
  - 媒体库结果栏新增「连播本页」与「随机连播」，可将任意筛选结果或智能视图一键作为队列播放；播放历史页新增「全部 / 今天 / 近 7 天 / 未看完」快捷过滤。
  - 筛选抽屉顶部内置「4K 未看」「长片未看」「待刮削」快捷智能视图，保持主工具栏紧凑不占额外空间。
  - `Ctrl + K` 命令面板新增「跨片精彩书签汇总」，集中检索所有影片时间点书签并一键从对应秒数启动 MPV 跳播。
- **外挂/内嵌字幕语言识别与自动首选**：
  - 自动识别外挂与内嵌字幕语言标签（双语 / 简中 / 繁中 / 日语 / 英语）；系统设置「字幕」新增持久化的「默认首选字幕语言」，未手动指定字幕的影片在启动 MPV 时自动匹配并加载首选语言。
- **媒体库安全整理增强**：
  - 批量选择菜单新增「按规则批量重命名…」，内置多种元数据模板与自定义变量，提供新旧文件名可视化预览并自动拦截非法字符与同目录重名冲突（严格受目录「允许重命名」权限保护）。
  - 「重复与多版本」页对非推荐项新增带二次确认的安全「移入回收站」入口；增量扫描完成时自动弹出温和汇总通知。

## 界面与工程加固

- **媒体库工具栏视觉统一**：将左侧目录、排序与整理控件收拢为与右侧分辨率胶囊对称的无边框一体胶囊，大幅减少视觉噪点与垂直占位。
- **打包态冒烟回归入 CI**：在 GitHub Actions 自动发版阶段新增真实打包态 `AVHub.exe` 启动与刮削引擎初始化校验（`scripts/verify-packaged-smoke.mjs`），严防便携包运行时缺依赖流出。

## English

- **Batch Scraping & Actor Deduplication**: removed the 30-actor cap for batch portrait fetching with a live progress panel, per-source hit counts, and cancel button; added a one-click Retry Failed button in Scraper Tasks; added transactional actor merge (`POST /api/catalog/actors/{id}/merge`) to combine duplicate actors, works, and aliases.
- **Queue Playback, Smart Views & Global Bookmarks**: added sequential/shuffle queue playback for current library results, quick history filters, built-in smart views inside the filter drawer, and a global cross-media bookmarks drawer (`GET /api/bookmarks`) accessible via `Ctrl + K` for direct timestamp jump playback.
- **Subtitle Language Detection & Auto-Selection**: detected bilingual/Chinese/Japanese/English subtitle tracks and added a persistent preferred subtitle language setting that auto-selects matching tracks on MPV launch without overriding manual per-video choices.
- **Safe Batch Rename & Duplicate Cleanup**: added a rule-based batch rename preview modal with conflict detection gated by directory rename permissions, safe recycle confirmation for non-recommended duplicate files, scan completion summaries, unified compact library toolbar pills, and a packaged `AVHub.exe` smoke check in CI releases.
