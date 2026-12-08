# AVHub 0.2.30

## 新功能与体验升级

- **MPV 独立播放器原生交互闭环（保持原画无损）**：
  - 新增 `B` 键一键保存当前时间点精彩书签、`Shift + B` 在当前影片书签间顺序跳转并弹出 OSD 提示。
  - 新增高频原生快捷键与清晰中文 OSD 反馈：`A` 循环切音轨、`Shift + V` 循环切字幕轨/关闭、`T` 窗口置顶（Always on Top）、`[` / `]` / `Backspace` 倍速步进与复位。
  - 系统设置新增持久化的「默认首选音轨语言」，未手动指定音轨的影片在启动 MPV 时自动匹配；切集与队列切换时弹出 MPV OSD 标题提示，音轨/字幕/延迟记忆恢复升级为有界轮询等待轨道就绪。
  - 底部播放状态栏支持显示队列进度（如 `2/12`）与一键「上一部 / 下一部」切换。
  - 详情页新增「关联本地字幕」，通过受信任桌面文件框将 `.srt / .ass / .ssa / .vtt` 安全复制到应用私有目录（原视频目录保持只读零改动）并自动记忆加载。
- **高效检索、随机抽片与跨片探索**：
  - 新增「今晚看什么 · 随机抽片」弹层（支持未看优先 / 全库 / 4K / 我的收藏筛选与一键换片）。
  - `Ctrl + K` 全局搜索与演员搜索接入零依赖中文拼音首字母检索，并在空输入时展示可一键清空的「最近搜索」历史胶囊。
  - 升级跨片书签为缩略图画廊，新增片商 / 系列 / 厂牌探索中心与未匹配页一键「批量刮削本页」，刮削队列新增「缺中文/简介」筛选。
- **快捷操作、智能视图与资产治理**：
  - 全站卡片右键菜单自动去重并补齐首页 / 详情相关 / 演员页完整操作；详情页新增 `F`（收藏）、`W`（已看）、`P`（片单）、`E`（编辑/绑定）、`Shift + Enter`（播放）快捷键并同步至 `?` 速查浮层。
  - 自定义智能视图支持重命名并在筛选抽屉中一键保存与切换；启动自动增量扫描无变动时保持静默，发现新增/更新时精确播报数量。
  - 管理中心重复检测新增单组「仅保留推荐版」与全库「一键回收全部低画质副本」（带显式二次确认，严格走系统回收站权限与恢复记录）；片库统计页新增一键「批量导出已匹配 .nfo」。

## 全站视觉统一与代码精简

- **全站设计语言统一打磨**：统一面板、弹窗、表单控件、标签栏、详情页概览/书签/字幕/画廊子页、管理中心与刮削工作台的无边框微抬升材质与明暗双主题层级；清理详情页无效空占位并修复书签时间输入框截断。
- **前端模块化与瘦身**：共享工具函数去重、清理冗余 CSS 规则，并将单文件 `styles.css` 按严格层叠顺序拆分为 `cinema-os/src/styles/` 下 7 个语义模块，保持打包产物零冗余。

## English

- **MPV Native Playback Loop (Lossless Original Quality)**: added `B` to save timestamp bookmarks, `Shift + B` to jump across bookmarks with OSD feedback, `A` (audio track), `Shift + V` (subtitle track), `T` (always on top), and `[` / `]` / `Backspace` (speed control); added persistent preferred audio language, OSD title banners on queue/episode switch, bounded track-list polling for reliable track restoration, queue controls in the playback dock, and read-only-safe local external subtitle attachment stored in app-owned data.
- **Discovery, Pinyin Search & Random Picker**: added a "What to Watch" random picker modal with scope filters, zero-dependency Chinese pinyin-initial matching for global & actor search, persistent recent search chips, thumbnail bookmark gallery, maker/series/label catalog hub, one-click page batch scrape on unmatched media, and a missing-localization filter in Scraper Workspace.
- **Shortcuts, Smart Views & Library Maintenance**: deduplicated and unified card context menus across Home/Detail/Actors, added Detail single-key shortcuts (`F`/`W`/`P`/`E`/`Shift+Enter`), added rename & filter-drawer saving for custom smart views, refined startup incremental scan summaries, added confirmed one-click batch recycle for non-recommended duplicate copies (strictly gated by directory recycle permissions), and added one-click matched `.nfo` batch export.
- **Global UI Unification & CSS Modularization**: unified borderless micro-elevation surfaces, tabs, modals, Detail sub-tabs, Management, and Scraper cards across Light & Dark themes; deduplicated shared helpers and split `styles.css` into 7 ordered semantic modules under `cinema-os/src/styles/`.
