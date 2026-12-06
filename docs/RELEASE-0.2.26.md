# AVHub 0.2.26

## 交互与功能增强

- **批量整理底部固定悬浮 Dock 与拖拽框选**：
  - 修复批量整理操作栏在向下滚动后滚出视口的问题，升级为底部固定磨砂悬浮 Dock（随侧栏宽度动态居中，底部自动留白不遮挡卡片），新增「反选」「`Esc` 退出」「批量设为 5/4/3 星 / 清除评分」及「导出所选 `.nfo` (.zip)」。
  - 海报墙模式支持**全画布边缘起拖框选**（从左右留白、卡片间隙与底部空白均可起拖）、**边缘持续自动滚动**，以及**重复框选取消选择**（反选切换模式）。
- **演员页资料增强与头像同步**：
  - 演员详情页新增**作品数 / 总时长 / 已收藏数**统计徽章、在线**编辑演员简介**、可随时移除的**别名胶囊标签**，以及关联作品的**筛选（全部 / 已收藏 / 未看）**与**排序（最近添加 / 名称 / 时长 / 评分）**。
  - 演员列表页「仅看缺头像」显示缺头像人数，并新增一键**「同步刮削头像」**按钮从已收录资料批量补全缺失头像。
- **详情页智能关联推荐**：详情页底部关联作品升级为多信号级联推荐（同演员 → 同片商 → 同标签 → 同分类），动态展示推荐理由标题。

## 刮削与视觉修复

- **AVBase / JavBus 网络连通性修复**：
  - 刮削直连请求统一改走 Electron Chromium `networkSession.fetch` 并补齐标准 `Accept` / `Accept-Language` 请求头，修复裸 Node `fetch` 导致 AVBase 返回 403 拒访的问题。
  - 刮削默认网络模式调整为**跟随系统代理（`system`）**（未配置系统代理时自动直连，开启系统代理时与浏览器一致自动生效），解决 JavBus / AVBase 超时或拒访问题。
  - 扩充 AVBase / DMM 演员头像域名白名单（`media/image/images/static.avbase.net`、`img.dmm.co.jp`）。
- **全站空状态视觉居中**：统一优化媒体库、演员、片单、详情子页签、媒体管理、刮削中心与搜索弹窗的空状态排版与光学居中，媒体库筛选无结果时提供直接「清除全部筛选」按钮。

## English

- **Fixed Floating Bulk Organize Dock & Marquee Selection**: pinned the bulk action bar as a frosted bottom floating dock centered over the main viewport with Invert, `Esc` exit, batch star rating, and export selected `.nfo` (`.zip`). Added full-canvas edge-drag rubber-band marquee selection with smooth edge auto-scroll and repeat-drag toggle-to-deselect.
- **Actor Profile Enhancements & Portrait Sync**: added actor stats badges, inline biography editing, removable alias chips, works filter/sort controls, missing-portrait count badge, and one-click scraped portrait sync.
- **Smart Detail Recommendations**: upgraded Detail related works to prioritize same actor, same studio/maker, and same genre with contextual section titles.
- **Scraper Connectivity & Empty-State Polish**: routed direct scraper requests through Chromium `networkSession.fetch` with standard headers, changed default scraper network mode to `system` proxy, expanded AVBase/DMM actor portrait image hosts, and optically centered empty states across all workspaces.
