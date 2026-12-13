# AVHub 0.2.37

## 鼠标侧键全链路与单手快捷浏览流

- **主界面鼠标侧键前进/后退与灯箱切图**：Electron 桌面窗口原生接管 Windows 鼠标侧键（`XBUTTON1` / `XBUTTON2`）并补齐应用内前进/后退历史栈（同步支持 `Alt + ←/→`）；侧键后退优先关闭弹窗/抽屉或退出演员详情，在详情页全屏灯箱中侧键直接切换上一张 / 下一张图片。
- **MPV 独立播放器侧键自定义**：设置页「播放器控制」新增「MPV 鼠标侧键功能」5 种预设（快退/快进、上一/下集、上一/下章节、上一/下书签、调倍速），按住 `Ctrl + 侧键` 自动执行辅助切集或快进。
- **详情页上下文切页与卡片中键直播**：进入详情页自动记住来源列表，顶栏提供「上一部 / 下一部」快捷切换（支持 `[` / `]`）；在首页、片库、演员页与片单卡片上点击**鼠标中键**直接启动 MPV 播放。

## MPV 音画微调、无损画面比例与连播片尾预告

- **150% 软件音量增益与音频延迟微调**：独立播放器支持无损渲染层音量放大至 `150%`（音量条标注 `100%` 基准刻度），并新增 `Ctrl + Z` / `Ctrl + X` 音频延迟 `±0.1s` 微调与 OSD 提示。
- **无损画面比例循环与一键全还原**：新增 `Shift + A` 循环切换画面比例（原比例 / 16:9 / 4:3 / 2.35:1 / 铺满去黑边）与 `Ctrl + 0` 一键还原缩放、平移、旋转、水平镜像、画面比例与色彩预设。
- **队列连播片尾预告 OSD & 截图目录直达**：队列与书签合集连播临近片尾最后 15 秒时，MPV 自动弹出「即将播放下一部 · XXX」OSD 提示；详情页影像画廊新增「打开截图目录」快捷入口。

## 片库筛选、自定义自动打标、目录导航与性能瘦身

- **我的评分筛选与排除标签反选**：媒体库筛选抽屉与智能视图新增「我的评分」（5 星 / ≥4 星 / 已评分 / 未评分）及「排除标签」反选条件。
- **自定义关键词自动打标（先预览后应用）**：标签管理中心新增自定义规则自动打标，按文件名/路径/标题关键词先预览命中作品与样例，确认后批量补标且自动去重，绝不修改原文件。
- **目录面包屑导航、片库 CSV 导出与分包瘦身**：媒体库目录浏览新增多级面包屑与「连播此目录」；片库统计新增 Excel 兼容（UTF-8 BOM）片库清单 `.csv` 导出；Vite 分包拆分 `react-vendor` 与 `icons-vendor`，主入口包从 `501 kB` 降至 `352 kB`。

## English

- **Full Mouse Side-Button Adaptation & One-Handed Browsing**: Native Windows mouse side-button (`Back`/`Forward`) navigation with full in-app history stack (`Alt + ←/→`), lightbox image flipping, Detail page contextual Prev/Next (`[`/`]`), middle-click card-to-play, and 5 configurable MPV side-button presets (`seek`, `playlist`, `chapter`, `bookmark`, `speed`) plus `Ctrl + side-button` secondary combo.
- **MPV Lossless Audio/Video Controls & Up-Next OSD**: Added 150% software volume boost, `Ctrl + Z/X` audio delay (`±0.1s`), `Shift + A` lossless aspect ratio cycling, `Ctrl + 0` full picture reset, end-to-end `up-next` OSD countdown notice during queue playback, and an Open Screenshots Folder shortcut in Detail Gallery.
- **Rating/Exclude-Tag Filters, Custom Auto-Tag Rules, CSV Export & Bundle Split**: Added `rating_filter` and `exclude_genre` filters to Library and Smart Views, preview-before-apply custom keyword auto-tag rules in Tag Management, multi-level folder breadcrumbs with Play Folder, UTF-8 BOM Library CSV inventory export, and Vite vendor chunk splitting reducing the main bundle from 501 kB to 352 kB.
