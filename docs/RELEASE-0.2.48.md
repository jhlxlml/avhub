# AVHub 0.2.48

## 原生 MPV 画中画小窗 & 实时无损放映控制台

- **纯粹独立的原生 MPV 画中画小窗（PiP）**：最小化 MPV 窗口或点击小窗按钮即可一键切换为无边框置顶原画小窗（100% 原画无损硬解、零重编码），支持鼠标按住自由拖动、**双击画面直接还原大窗**、**`Alt + 1 / 2 / 3`** 快捷切换三档尺寸（迷你 `320×180` / 标准 `432×243` / 舒适 `560×315`）与四角停靠记忆；小窗期间自动收起主界面右下角网页控制条并在顶栏显示轻巧的「小窗播放中 · 还原」胶囊，同时在「设置 → 播放」支持切换最小化行为（自动画中画 / 仅收进悬浮栏）。
- **MPV 实时无损放映控制台 & 极简悬浮底栏**：重构底部 `playback-dock` 为清爽双行布局，并将快退/快进、截图、A-B 循环、倍速、睡眠定时以及**亮度 / 对比度 / 饱和度 / 伽马实时微调、字幕时间轴偏移、声画同步延迟、小窗尺寸/停靠角与带备注/标签的快捷书签**统一收口至「MPV 实时无损控制台」浮层，支持一键归零恢复原画默认。
- **「接下来播放（Up Next）」智能队列 & 播完即停定时**：队列面板支持单部播放时从「猜你想看」一键追加影片组成连播队列、队列内条目上下调序与另存为片单；睡眠定时新增「**播完当前片后自动保存进度并关闭播放器**」模式。

## 交互式观影日记、演员合作星图与片库健康体检

- **交互式「观影日记 & 热力图日期下钻（Cinema Journal）」**：新增 `/api/library/journal?date=YYYY-MM-DD` 接口，在「统计与观影足迹」点击 364 天观影热力日历中的任意活跃日期，即可展开当日观影日记（观看时间、片名、规格、评分与观影笔记）并一键跳转详情重温。
- **演员宇宙「交互式合作关系星图（Co-star Graph）」**：演员详情页新增纯 SVG 径向合作关系图谱（支持与胶囊列表切换），中心展示当前演员、外圈按合作次数排布高频搭档；**单击节点/连线**筛选「两人同框合作作品」，**双击节点**直接漫游进入对方演员宇宙。
- **「片库健康度综合体检」**：在「媒体管理 → 统计与观影足迹」汇总封面覆盖、元数据匹配、简介/演员完整度、外挂字幕覆盖与文件状态计算 0–100 健康分，一站式直达重复文件排查、空间瘦身、文件异常与批量刮削/补字幕。

## English

- **Standalone Native MPV Picture-in-Picture (PiP) & Real-Time Console**: Minimizing MPV or toggling PiP smoothly switches to a draggable, borderless, lossless native PiP window with double-click restore, persisted size presets (`320×180`, `432×243`, `560×315`, `Alt+1/2/3`) and corner docking; hides the bottom HTML dock during PiP with a lightweight topbar restore pill, and adds a Settings toggle for minimize behavior.
- **Minimalist Playback Dock, Up Next Queue & EOF Sleep Timer**: Streamlined `playback-dock` into a clean two-row layout with an expandable `MpvConsolePopover` for real-time lossless brightness/contrast/saturation/gamma, subtitle/audio delay, and labeled bookmarking; upgraded the Up Next queue with reordering and one-click recommended additions, plus an end-of-file sleep timer.
- **Cinema Journal Heatmap Drill-Down, Actor Co-star Graph & Library Health Score**: Added `GET /api/library/journal` for clickable daily watch logs on the 364-day heatmap; added an interactive SVG `ActorCostarGraph` to filter shared films or jump between actor universes; added a 0–100 Library Health Checkup card in Management Insights.
