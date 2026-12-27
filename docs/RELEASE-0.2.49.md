# AVHub 0.2.49

## 观影笔记簿、影评分享卡与片单海报

- **全库「观影笔记簿（Notes Hub）」& Markdown 归档**：顶部「影院工具箱」与 `Ctrl+K` 新增统一 `.hub-modal` 视觉的观影笔记簿，支持全库笔记检索、就地编辑保存、一键跳转详情/开播，并支持纯本地导出 `AVHub-观影笔记-YYYY-MM-DD.md` 归档。
- **作品详情「电影级影评分享卡（Film Card）」**：纯前端 Canvas 本地生成 `900×1360` 竖版杂志风影评海报（零上传），支持「暗夜胶片 / 温暖纸感」双风格、自定义摘录短评、一键导出 PNG 或直接存入作品画廊。
- **片单进度条、剩余片长与片单分享海报**：片单摘要卡片新增整体观影完成度进度条与剩余片长统计，并支持纯本地导出带四宫格拼贴封面与精选片单目录的 `900×1280` 高清 PNG 分享海报。

## 多维相似推荐、画质同步放大对比与字幕/伴侣进阶

- **多维智能相似推荐与匹配理由**：升级 `/api/media/{id}/related` 综合共同演员、同系列、同片商、同厂牌与共同标签重合度排序，并在详情页底部相似推荐卡片展示直观推荐理由。
- **多版本画质对比台升级**：新增「分屏拉杆 / 并排双图」切换、一键交换 A/B、体积差提示与 **1× / 2× / 3× 同步细节放大镜**（支持同步拖动平移局部画质细节）。
- **字幕编辑器离线繁简转换 & 台词纯剧本复制**：字幕编辑器新增毫秒级纯本地「**繁 → 简**」转换（支持撤销）；详情页台词速览支持「**复制纯台词**」、单句带时间戳金句引用复制与一键「★ 书签」。
- **手机伴侣 4.0 & MPV 交互偏好扩展**：手机伴侣 MPV 遥控面板新增「📺 画中画」与「💬 字幕 −0.5s / +0.5s」实时微调；「设置 → 播放」新增 **MPV 鼠标滚轮功能（调音量 / 快进快退）** 与 **MPV 默认启动窗口模式（普通 / 自动全屏 / 启动即置顶）**。

## UI 统一、客厅大屏与高频浏览体验打磨

- **片库右键提效 & 标签规则快捷模板**：片库卡片右键菜单新增「快捷评 5 星 / 4 星」与「快速加入最近片单」；标签自动打标新增 `HDR / 60fps / Remux / IMAX / 中字 / 无码` 快捷模板与已存规则单击预览。
- **客厅大屏模式扩展**：新增「**猜你想看**」频道，焦点影片规格条补充 **HDR / 有字幕 / 有笔记** 徽章。
- **全局视觉与流畅度精修**：统一「片商/系列/厂牌探索」与「今晚看什么随机抽片」弹窗视觉（支持 `Space / R` 换一部、`Enter` 播放）；新增深滚自动浮现且智能避让播放条的「回顶部」玻璃胶囊、详情切集自动回顶、弹窗轻量微动效与浅色主题卡片文字对比度精修。

## English

- **Notes Hub (Markdown Export), Film Review Card & Playlist Poster**: Added a unified desktop Notes Hub (`/api/media?has_note=yes`) with inline editing and local Markdown export; added an offline Canvas 900×1360 Film Review Card generator (Dark Film / Warm Paper) in Detail Gallery; added playlist completion progress bars, remaining runtime, and 900×1280 collage PNG poster export.
- **Multi-Factor Similar Recommendations, Synced Zoom Version Compare & Subtitle/Companion Upgrades**: Enhanced `/api/media/{id}/related` with weighted multi-factor scoring and match reasons; upgraded `VersionCompareModal` with side-by-side mode, A/B swap, and 1×/2×/3× synced zoom/pan; added offline Traditional-to-Simplified subtitle conversion, plain-script transcript copy & quote bookmarking; added PiP toggle and ±0.5s subtitle delay controls to LAN Companion 4.0, plus MPV wheel action (`volume`/`seek`) and default start window (`normal`/`fullscreen`/`ontop`) preferences.
- **UI Unification, TV Mode & Ergonomics Polish**: Added quick 5★/4★ rating and quick-add-to-recent-playlist in Library context menus, auto-tag rule templates, TV Mode recommendations & HDR/subtitle/note badges, unified remaining modals with keyboard shortcuts, a dock-aware floating back-to-top pill, detail auto-scroll-to-top, and improved light-theme card contrast.
