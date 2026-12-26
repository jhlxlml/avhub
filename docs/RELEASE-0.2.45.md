# AVHub 0.2.45

## 联网生态：想看清单雷达、WebDAV 多设备云同步、在线字幕与双模 AI

- **联网「想看清单」& 演员新作雷达**：顶栏、`Ctrl + K` 及演员详情页新增「联网查新作 / 想看清单」中心。支持直接通过多源刮削器联网搜索未入库作品或演员最新作品，自动对比本地片库高亮「库中已有 / 未入库」，缺片一键加入想看清单；本地下载入库后自动核销并直跳播放。
- **WebDAV 多设备云同步**：在「设置 → 数据」新增 WebDAV 双向增量同步（支持坚果云、群晖 NAS、Alist、Nextcloud），按番号/文件名跨盘符精准对齐，秒级同步观看进度、已看状态、收藏、评分、观影笔记、精彩书签、片单与想看清单（不上传大体积视频原文件）。
- **在线字幕雷达（一键托管挂载）**：作品详情页新增「联网搜字幕」，内置免 Key 公共字幕源（SubtitleCat）并支持可选 OpenSubtitles 官方 API Key；下载的字幕（含 `.zip` 自动解包）统一存入 AVHub 托管目录并自动设为默认字幕，绝不改动原视频文件夹。
- **云端 + 本地双模 AI 预设 & Webhook 手机推送**：AI 字幕翻译与策展新增 **本地 llama.cpp / DeepSeek / OpenAI / Gemini / 硅基流动 / OpenRouter** 一键预设；支持配置 **Bark / 飞书 / 企业微信 / 自定义 JSON Webhook**，在离线 AI 字幕完成/中断或想看清单入库核销时自动推送手机提醒。
- **远程媒体源 & 直链影院（MPV 原画流式直播）**：新增远程直链影院，支持添加 HTTP(S) / M3U8 / Alist / WebDAV 视频直链及逐层浏览 WebDAV/Alist 远程目录，免下载直接拉起独立 MPV 原画流式播放。
- **自动化守护、AI 主题片单月报 & 豆瓣/Trakt 导入**：支持开启 WebDAV 启动自动拉取与每 30 分钟后台自动双向同步；新增「AI 策展师」一句话生成主题片单与私人观影月报；支持一键导入豆瓣 CSV / Trakt JSON 观影记录并自动将未入库影片转入想看清单；全套新建功能弹窗均已统一深色/浅色双主题设计规范。

## 手机伴侣 2.5（PWA + 字幕同步 + 客厅无线遥控）

- **离线扫码直连 & PWA 原生体验**：设置页新增纯离线标准 SVG 二维码（支持多网卡地址切换），手机扫码即自动带 6 位动态配对码登录；内置 `manifest.webmanifest` 与矢量图标，添加到手机主屏幕后以全屏 App 形态启动。
- **手机端外挂字幕直挂 & 跨端进度同步**：手机本机原画播放支持自动挂载本地及离线 AI 字幕（SRT 自动转 WebVTT），支持 `±15s` 快进退与 `0.75× ~ 2.0×` 倍速，播放进度定时回写桌面端实现无缝续播。
- **手机无线遥控客厅大屏 & 精彩书签空降**：手机「遥控」页支持切换 **MPV 播控 / 客厅大屏遥控**（十字方向盘 + 确认播放 + 开关大屏/全屏/随机选片），并补齐 A-B 循环、逐帧步进与倍速调节；「片单」页新增「精彩书签」缩略图墙，支持一键推播 PC MPV 或本机空降该秒。

## 书签无损合集、全库台词搜片与桌面播放 Dock 2.0

- **多书签一键无损合集拼接**：详情页书签区支持勾选 2 个以上名场面书签，采用 FFmpeg `-c copy` 分片与 `concat` 纯流拷贝无损拼接为精彩合集视频（零重编码、原画质直出、不修改原文件）；全局高光书签画廊新增多选串烧连播、批量清理及普通时间点一键「截 20s」无损剪辑。
- **全库台词搜片弹窗 & 字幕智能净化**：顶栏与 `Ctrl + K` 新增「全库台词搜片」专属弹窗，跨全库检索外挂与 AI 字幕并高亮命中对白，点击一键 MPV 空降到该秒；字幕编辑器新增自定义秒数时间轴偏移输入、一键智能净化（清理空白与异常连续重复行）及全文查找替换。
- **桌面播放 Dock 2.0 & 睡眠定时器**：主界面底部播放 Dock 补齐一键存书签、原画截图、A-B 循环、倍速切换及 **15 / 30 / 60 分钟睡眠定时器**，倒计时结束自动保存进度并关闭 MPV 窗口。

## 统一后台任务中心、动态智能片单与影迷画像

- **统一后台任务中心**：顶栏新增后台任务中心入口，集中监控与操控媒体库扫描、局域网伴侣快速启停及离线 AI 字幕/翻译队列（支持取消与断点续译）。
- **动态智能片单大屏化 & 重复片源择优**：自定义动态智能片单直通客厅大屏「智能片单」频道与片单页顶栏；重复影片检测新增「可释放 ≥ 1 GB / 相同番号 / 完全同大小」筛选与择优依据标注。
- **24 小时观影画像 & 演员年份时间线**：媒体库统计新增 24 小时观影黄金时段 SVG 柱状图、影迷人设徽章及高分收藏殿堂（支持一键生成纪念片单）；演员详情页新增按年份分组的「年份时间线」视图。

## English

- **Connected Ecosystem (Wishlist Radar, WebDAV Sync, Online Subtitles, Cloud AI & Webhooks)**:
  - Added Wishlist & New Release Radar (`GET/POST/PATCH/DELETE /api/wishlist` + `WishlistModal` + Actor "Check New Releases"), automatically reconciling wanted titles against local library acquisitions.
  - Added zero-dependency WebDAV two-way incremental sync (`app/cloud_sync.py`) matching across devices by code/filename/title for progress, favorites, ratings, notes, bookmarks, playlists, and wishlist.
  - Added Online Subtitle Radar (`app/online_subtitles.py` + `OnlineSubtitleModal`) supporting SubtitleCat and optional OpenSubtitles API Key with managed attachment into `DATA/subtitles/<id>`.
  - Added one-click Cloud/Local AI endpoint presets (llama.cpp, DeepSeek, OpenAI, Gemini, SiliconFlow, OpenRouter) and Webhook push notifications (Bark, Feishu, WeCom, generic JSON).
  - Added Remote Streams & WebDAV/Alist directory browser with direct independent MPV streaming playback, automatic WebDAV background sync & wishlist acquisition webhook alerts, AI Theme Playlist Generator & Viewing Report, Douban CSV / Trakt JSON history importer, and a unified dark/light modal design system across all new hub dialogs.
- **LAN Companion 2.5**: Added offline SVG QR code pairing, PWA manifest/icon for full-screen mobile install, WebVTT subtitle attachment + cross-device progress sync, mobile `±15s` & speed controls, Living-Room TV D-pad remote mode, MPV A-B loop / frame-step / speed controls, and a mobile Bookmarks gallery with jump-to-second cast & direct playback.
- **Lossless Multi-Bookmark Reel Export & Subtitle Tools**: Added FFmpeg `-c copy` multi-segment highlight reel export (`/api/media/{id}/export-reel`), multi-select global bookmark reels, full-library Quote Search modal (`SubtitleSearchModal`) with jump-to-second playback, and custom shift / noise cleanup / find-and-replace in `SubtitleEditorModal`.
- **Unified Task Center, Smart Playlists on TV, Dock 2.0 & Cinema Insights**: Added topbar `BackgroundTaskCenterModal`, dynamic Smart Playlists channel in `TvTheaterMode` and `Playlists`, Desktop Playback Dock 2.0 (bookmark, screenshot, A-B loop, speed, 15/30/60m sleep timer), 24-hour viewing persona chart & Top Rated Hall of Fame playlist generator, and Actor yearly timeline view.
