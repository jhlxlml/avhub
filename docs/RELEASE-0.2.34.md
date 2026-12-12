# AVHub 0.2.34

## 应用内直接下载更新与更新弹窗重构

- **应用内原生直接下载**：检查更新弹窗支持在应用内直接下载目录便携版（`.zip`）或单文件便携版（`.exe`），自动复用 Windows 系统代理，实时展示进度百分比、已下载/总大小与网速，支持随时取消并清理临时文件、SHA-256 完整性校验，完成后一键「打开所在文件夹」。
- **更新弹窗 UI 修复与静默提醒**：修复旧版弹窗右侧内容裁切问题，更新日志改为结构化 Markdown 排版；设置页新增默认关闭的「启动时静默检查更新」开关，开启后仅在侧栏显示温和红点与设置页横幅，不打扰观影。

## MPV 播放闭环与进度条可视化

- **进度条书签与章节刻度**：MPV 独立播放器进度条直接绘制内嵌章节刻度与已保存书签高亮标记，悬停进度条即展示书签备注或章节名；新增 `Ctrl+B`（上一个书签）、`Alt+←/→`（切换内嵌章节）与 `Home`（一键回到片头）热键。
- **画面轻量微调与预设**：MPV 设置面板新增亮度微调（−5 / +5 / 点击复位）与 4 套画面预设（原画标准 / 明亮通透 / 影院对比 / 柔和护眼），纯渲染参数零损原画，切集自动还原。
- **底部播放控制条与连播增强**：主界面底部播放悬浮条升级为双向控制（实时进度条拖动、暂停/继续、±10s 跳播、静音、切上下部）；跨片精彩书签画廊支持筛选后一键「连播书签 / 随机连播」；详情页支持行内重命名书签备注，系列剧集支持「跳过片头（带 MPV OSD 提示）」与「跳过片尾自动切下集」。

## 大媒体库组织、发现与安全迁移

- **资料完整度体检与单目录快速刷新**：管理中心「片库统计」新增资料完整度体检（待刮削 / 缺封面 / 缺简介 / 缺演员），每项支持一键送入批量刮削；媒体库工具栏选中具体目录后可直接点击「快速增量扫描当前目录」。
- **详情页多版本直达与加权推荐**：同一番号存在 4K / 1080P 等多文件时，详情页顶部直接提供「其他版本」切换；相关作品推荐升级为单次 SQLite 加权查询（同演员 → 同系列 → 同片商 → 同标签）。
- **今日精选、智能视图与演员库优化**：
  - 今日精选新增「排除 JAV 类型」开关（默认不排除，隐私模式自动排除），首屏不足 5 部时后台自动补拉候选池；
  - 自定义智能视图完整保存与恢复根目录/子目录及递归范围；
  - 演员库新增「有未看 / 最近更新」排序、卡片未看数展示与 **A–Z / `#` 拼音首字母快速索引条**。
- **批量重命名撤销与个人偏好配置迁移**：元数据批量重命名新增 `{maker}` `{series}` `{resolution}` 占位符、逐行勾选排除、Windows 保留名拦截与执行后一键「撤销本次重命名」；设置页支持一键导出/导入个人偏好配置包（`.json`，不含本地媒体路径）。

## English

- **In-App Direct Update Download & Modal Overhaul**: rebuilt the Update modal with proper width/wrapping and formatted Markdown release notes; added native Electron `net.fetch` direct downloads (system-proxy aware) with live progress, speed, cancel/cleanup, SHA-256 verification, one-click reveal in folder, and an opt-in silent startup update check indicator.
- **MPV Playback Loop & Timeline Visualization**: rendered embedded chapter ticks and saved bookmark markers directly on the MPV timeline with hover labels; added `Ctrl+B`, `Alt+←/→`, and `Home` hotkeys; added lossless render-time brightness & picture presets in MPV settings; upgraded the main-window Playback Dock with live scrubbing, pause/play, ±10s seek, and mute; added cross-movie bookmark compilation playback, inline bookmark renaming, intro-skip OSD notices, and series outro-skip auto-next.
- **Large Library Curation & Preferences Portability**: added library completeness health checks (unmatched / missing cover / overview / actors) with one-click send-to-batch-scrape, single-root quick incremental scan, multi-version quick switcher on Detail pages, single-query weighted SQLite related works, Today's Featured exclude-JAV toggle (off by default) with candidate backfill, directory-aware custom smart views, actor unwatched/recent sorting + A–Z pinyin index bar, batch rename undo toast, and personal preferences `.json` export/import.
