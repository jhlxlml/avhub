# AVHub 0.2.38

## 个人观影笔记、自定义启动页与刮削效率升级

- **个人观影笔记全链路**：作品详情页新增「我的观影笔记」（独立保存，重新刮削或重读 `.nfo` 不会覆盖）；支持全局与媒体库搜索、筛选抽屉「仅有笔记」过滤、智能视图保存，以及片库 `.csv` 清单导出附带「观影笔记」列。
- **自定义默认启动页面与历史「本月」筛选**：设置页「外观与浏览」新增默认启动页（首页 / 上次浏览页 / 全部媒体 / JAV 影像库 / 最近播放），自动记忆上次浏览的顶级页面；播放历史快捷筛选新增「本月（近 30 天）」。
- **刮削中心批量粘贴与智能清洗**：批量检索页新增「从剪贴板粘贴」与「清洗去重」，自动剥离扩展名、清晰度/字幕后缀与空行去重。

## MPV 独立播放器体验增强

- **原画参数实时浮窗（`I` 键）与 A-B 区间高亮**：按下 `I` 键呼出左上角毛玻璃技术参数浮窗（分辨率、帧率、HDR/SDR、视频编码、硬解后端、音频参数、倍速与音量）；进度条新增 A-B 循环区间琥珀色高亮带与端点刻度。
- **睡眠定时（`Ctrl + T`）与单影片旋转记忆**：独立窗口支持 `15 / 30 / 60 分钟 / 播完本片` 睡眠定时；旋转角度按单部影片记忆（`0° / 90° / 180° / 270°`），下次打开自动恢复。
- **MPV OSC 视觉统一**：默认配色与圆角浮窗与 Cinema OS 主界面保持一致。

## 全站无框沉浸式 UI 焕新与画廊修复

- **全站纯色阶无框风（深/浅色全套皮肤）**：全面移除卡片与输入框的硬灰外框线，改为柔和色阶分层与凹陷输入框（聚焦亮起主题色环），并校准全部深/浅色皮肤对比度与极细隐形滚动条、统一主题色滑块。
- **影院氛围光与液态磨砂浮岛**：首页与详情页统一播放锚点与底部自然溶入渐变；演员详情与片单摘要卡新增封面模糊氛围光；底部播放栏、浮动分页条、批量浮条、Spotlight 指令面板（`Ctrl + K`）与右键/更多菜单统一为液态磨砂材质。
- **无框瀑布流影像画廊与问题修复**：影像画廊重构为自适应多列无框瀑布流（横竖图按原比例自然排版、零黑边裁切），Storyboard 与书签卡片同步去框化；修复画廊图片「设为作品封面」被刮削缓存图覆盖的问题、修复画廊计数偏差与灯箱左右切图按钮悬停跳动，以及片单页卡片对齐与工具栏排版。

## English

- **Personal Viewing Notes, Custom Startup Page & Batch Scraper Cleanup**: Added persistent per-media viewing notes (`user_note`, preserved across re-scrapes and `.nfo` re-ingest) with search, Library `has_note` filtering, and CSV export column; added configurable default startup page (`Home` / `Last Visited` / `All Media` / `JAV` / `History`) and a "This Month" history filter; added one-click clipboard paste & dedup cleaning in batch scraping.
- **MPV Info OSD, A-B Loop Highlight, Sleep Timer & Rotation Memory**: Added `I`-key glass technical info OSD, amber A-B loop range highlight on the timeline, `Ctrl + T` sleep timer (`15/30/60m/EOF`), per-media rotation memory, and aligned MPV OSC styling with Cinema OS.
- **Borderless Tonal UI Overhaul & Gallery Fixes**: Unified the entire app onto borderless tonal surfaces with recessed inputs, liquid-glass floating chrome (Playback Dock, Pagination, Spotlight, Context Menus), ambient glow headers (Detail, Actors, Playlists), slim scrollbars, and a frameless masonry gallery; fixed gallery "Set as Cover" override precedence, gallery badge count accuracy, lightbox nav button hover stability, and Playlists layout alignment.
