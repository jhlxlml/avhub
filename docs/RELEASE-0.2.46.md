# AVHub 0.2.46

## 手机伴侣 3.0：局域网原片下载 & 远程直链影院同步

- **出门前 Wi-Fi 一键缓存原片**：新增 `/companion/api/download/:id` 原画零拷贝流式下载接口，手机伴侣作品详情抽屉新增「**下载原片（含体积提示）**」按钮，支持局域网满速下载原文件至手机离线观看。
- **手机端直连「远程直链影院」**：手机「片单」页升级为「**片单 / 书签 / 直链**」三切模式，同步展示已收藏的 M3U / Alist / WebDAV 远程流，支持一键**推播电脑 MPV 原画直播**或手机直开。

## 远程直链影院 2.0 & MPV 实时画质/夜间音效预设

- **M3U / M3U8 播单导入、外挂字幕挂载与断点续播**：远程直链影院新增 `.m3u/.m3u8` 播单批量导入（自动解析 `group-title` 分组与去重）、按名称/分组检索、独立 MPV `watch-later` 自动续播记忆以及一键选择挂载本地 `.srt/.ass/.vtt` 外挂字幕。
- **MPV 实时无损增强预设**：在「设置 → 播放」新增 5 档零重编码实时预设——**原画默认 / 夜间影院（动态压缩人声均衡，防半夜巨响）/ 清晰锐化 / 暗部提亮 / 护眼柔和**，持久化保存并在启动独立 MPV 时即时生效，绝不修改原视频文件。

## 顶栏减负、极速整理台与高清观影足迹海报

- **顶栏极简「影院工具箱」& UI 统一**：将「全库台词搜片 / 远程直链影院 / AI 策展师与月报 / 后台任务中心」收口为精致的顶栏工具箱浮层（有活跃任务时保留实时计数徽章），并统一设置页 WebDAV / Webhook / 外部记录导入卡片的深浅主题样式；移除冗余的「想看清单」入口。
- **智能命名一键清广告前缀 & 扫描新入库提示**：批量智能重命名新增「智能清除广告/网址前缀」开关与胶囊预设（含「仅清广告前缀」），自动剥离下载站广告域名与水印；目录扫描发现新片后自动提示前往整理。
- **详情页相邻预取 & 纯本地 PNG 观影海报**：详情页支持 `[` / `]` 相邻作品后台静默预取，大库翻阅更顺滑；「统计与观影足迹」新增纯前端 Canvas 一键导出 **1080×1360 高清影院风 PNG 观影报告海报**（零上传、完全本地生成）。

## English

- **LAN Companion 3.0**: Added zero-copy original-file mobile download (`/companion/api/download/:id`) with file-size display in the mobile detail sheet, and a new **Streams** sub-tab syncing M3U / Alist / WebDAV remote streams with one-tap casting to desktop MPV.
- **Remote Streams 2.0 & Real-Time MPV Presets**: Added `.m3u/.m3u8` playlist import (`POST /api/remote-streams/import-m3u`), MPV `watch-later` resume memory, local subtitle file attachment when launching remote streams, and 5 non-destructive real-time MPV enhancement presets (`none`, `night` dynamic audio normalization, `vivid`, `shadow`, `warm`).
- **Compact Topbar Toolbox, Ad-Prefix Rename Cleanup & Local PNG Insights Poster**: Consolidated secondary topbar tools into a clean dropdown toolbox popover, removed the redundant Wishlist feature, added automatic download-site ad/domain prefix stripping in batch rename, added adjacent-item background prefetch in Detail view, and added offline Canvas export of a 1080×1360 Cinema Insights PNG poster.
