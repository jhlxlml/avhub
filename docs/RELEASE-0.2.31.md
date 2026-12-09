# AVHub 0.2.31

## 新功能与体验升级

- **本地 `.nfo` 与封面只读自动回填 + 番号解析增强**：
  - 扫描本地媒体目录时自动识别同目录 Kodi/Emby 标准 `.nfo`（防 XXE、绝不覆盖已有匹配与人工编辑）与同目录 JPEG 海报/剧照（安全复制至应用自有 `DATA/covers/`，原视频目录完全只读），老片库导入免重复刮削。
  - 番号识别器支持自动清洗 `-C / -CH / -UC / -U / -4K / -60FPS / -LEAK / -DISC` 及紧贴数字的中字后缀（如 `ABP-456UC`、`MIDE-009C`），同时严格保留前导零。
- **MPV 观影细节闭环（保持无损原画）**：
  - 新增 `Shift + L` A-B 片段循环（首次设起点、再按设终点、三按取消）与清晰中文 OSD 反馈，并同步至 `?` 快捷键速查浮层。
  - 同系列剧集详情页新增「跳过片头（秒）」持久化设置，新集起播时按原生 MPV `start` 偏移直达正片（零转码、无损原画）。
  - MPV 按 `C` 保存的原分辨率截图自动同步进该影片详情页「影像画廊」，支持灯箱放大查看与一键设为封面。
- **字幕管理、片单与刮削提效**：
  - 详情页「字幕轨道与默认字幕」支持移除已关联的私有字幕副本，并在存在字幕偏移时提供一键「复位字幕偏移」按钮。
  - 片单侧栏展示「已看 / 总数」进度，并新增一键「连播未看 (N)」按钮。
  - 刮削中心任务页对失败/取消的搜索任务新增行内「改词重搜」功能，原地修改关键词即可立即重新检索。

## 性能与质量加固

- **SQLite 复合索引与冷启动优化**：新增 6 条局部复合索引覆盖已看/未看、继续观看、文件大小、时长、同系列剧集及 `media_catalog_meta(media_type, metadata_status, media_id)` 高频查询；首屏启动预取由 120 条收窄至 48 条并在首帧就绪后让位加载次级数据。
- **专项回归测试**：新增 `tests/test_local_sidecar_and_subtitles.py`、MPV 新快捷键与安全屏蔽契约断言，以及番号后缀清洗与中文拼音首字母匹配单元测试（Playwright 41/41 + Electron 真实桌面端验收全绿）。

## English

- **Read-Only Local NFO/Cover Backfill & JAV Suffix Cleaning**: scanning now automatically backfills same-directory Kodi/Emby `.nfo` metadata (XXE-safe, never overwriting matched or manual edits) and copies sidecar JPEG posters into app-owned `DATA/covers/` while keeping original directories strictly read-only; enhanced JAV query recognition to strip `-C/-CH/-UC/-U/-4K/-60FPS/-LEAK/-DISC` and attached subtitle suffixes while preserving leading zeros.
- **MPV Playback Polish (Lossless Original Quality)**: added `Shift + L` A-B loop with OSD feedback, per-series intro-skip seconds applied via native MPV `start` seek, and automatic mirroring of `C`-key native screenshots into Detail's Gallery tab.
- **Subtitles, Playlists & Scraper Workflow**: added private attached subtitle deletion and one-click subtitle delay reset in Detail, watched progress + "Play Unwatched" queue in Playlists, and inline query edit & re-search for failed/cancelled tasks in Scraper Workspace.
- **Performance & Regression Suite**: added 6 targeted SQLite partial composite indexes, trimmed initial cold-start bootstrap fetch from 120 to 48 items with frame-yielded secondary loading, and added dedicated Python/Node/Playwright regression tests covering local sidecars, attached subtitles, MPV hotkeys, JAV parsing, and pinyin matching.
