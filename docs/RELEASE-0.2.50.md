# AVHub 0.2.50

## 手机伴侣 5.0 全面重构与控制修复

- **修复手机伴侣核心控制链路与同步问题**：修复移动端脚本模板字符串引号转义导致整页按钮与状态轮询失效的问题；修复手机触屏拖动进度条触发 `pointercancel` / `touchend` 时卡死的问题（新增多事件释放与自动解锁兜底）；新增 0–150% 音量直拖控制、`show` 恢复大窗、字幕延迟一键归零以及 `pip` / `subDelay` 状态实时同步。
- **影院级移动端 UI 焕新**：重构手机伴侣为深邃黑曜石玻璃 + 影院暖金配色与精致线性 SVG 图标；重做「正在播放」模糊剧照主控卡、5 键圆形播控排、高频快捷栏、专业控制折叠抽屉以及 Apple TV 风格圆形大屏方向盘。
- **躺床观影闭环（待播队列 + 睡眠定时 + 高光打点 + 评分 + 本机手势）**：手机端新增「待播队列（Up Next）」查看/切播/移除/清空与详情页「加入待播」；新增远程「睡眠定时」（播完本片 / 15 / 30 / 60 分钟）；新增 5 星评分同步；新增带预设标签（`高光 / 名场面 / 台词 / 片尾`）与可选备注的快速书签打点；手机本机原画播放新增触控手势（双击左右 ±15s、双击中央播放/暂停、长按 2.0× 倍速并带 OSD 提示）。
- **桌面端快捷扫码与客厅大屏双向回显**：顶栏新增「手机伴侣」快捷扫码浮窗（一键启停、动态 PIN 重置、离线 SVG 二维码、多网卡切换与一键复制），「后台任务中心」同步补齐扫码二维码与复制按钮；手机「客厅大屏遥控」实时回显电脑大屏当前焦点影片的封面、频道、分辨率与时长。

## 详情页剧照时间轴、多画质版本识别与智能专题归档

- **作品详情「时间轴剧照速览带（Storyboard Filmstrip）」& 硬件规格强化**：概览页自动复用本地预览抽帧缓存展示 16:9 时间轴剧照带，点击任意帧直接从该秒起播 MPV；顶部规格条新增 **HDR** 与实时平均码率（**Mbps**）徽章。
- **同片多画质版本智能检测升级**：升级 `/api/library/duplicates` 聚类逻辑，新增剥离分辨率/编码/压制词（如 `4K / 1080p / HDR / HEVC / BluRay / REMUX`）+ 相近片长（±5s）的多画质版本识别，自动标记 `同片多画质版本` 并联动并排画质对比。
- **智能专题合集一键归档**：新增只读接口 `/api/library/smart-collections`，在「媒体管理 → 片库统计」自动发现片库中高频系列、厂牌与主题标签（≥ 3 部作品），支持一键归档为专属播放片单。
- **快捷键速查完善**：在「影院工具箱」新增快捷键速查入口，并在速查浮层补齐客厅大屏模式全部快捷键。

## English

- **LAN Companion 5.0 Overhaul & Control Fixes**: Fixed a JS quote-escaping bug in the mobile PWA script that broke remote controls, fixed touch scrubber lockups on `pointercancel`/`touchend`, added direct 0–150% volume slider, restore-window (`show`), subtitle delay reset, and live `pip`/`subDelay` sync. Redesigned the mobile UI with obsidian glass + cinema gold styling and crisp SVG icons. Added Up Next queue management, remote sleep timer (`eof`/15/30/60m), 5-star rating sync, tagged/annotated quick bookmarking, mobile native playback gestures (double-tap ±15s, press-and-hold 2× speed with OSD), live TV Theater focus echo, plus a desktop TopBar QR popover and Background Task Center QR/copy card.
- **Detail Storyboard Filmstrip & Spec Badges**: Added a clickable 16:9 Storyboard Filmstrip in Detail Overview (reusing cached preview frames to jump-play MPV at any timestamp) and enhanced the technical spec strip with HDR and bitrate (Mbps) pills.
- **Multi-Quality Duplicate Detection & Smart Collections Archive**: Upgraded `/api/library/duplicates` with a quality/codec-stripped base-title + duration pass to catch multi-quality versions (`1080P` vs `4K`), added `/api/library/smart-collections` for one-click playlist archiving of frequent series/makers/tags, and added TV Theater shortcuts plus a Toolbox entry for the `?` cheatsheet.
