# 沉浸式 UI 重构 · 2026-11-15

本轮针对整体 UI / UX 重构，只读参考用户指定的 `D:/AI/codex/Worktrees/cinema-os-2`；未修改参考工作树，未接入正式 AVHub。

## 统一设计

- 从带框面板转为开放布局：按钮、选项、筛选、输入、标签、视图切换、弹窗均去掉描边；用留白、表面明度、文字和悬停区分层级。保留键盘 focus-visible 轮廓，滑块采用一致的无框轨道。
- 深石墨背景与克制的雾松色强调，统一 Lucide 线宽 1.65。主导航十二个功能采用不同图形；同一功能在不同位置沿用同一语义。评分、关闭、人物跳转和已看状态不再混用 Unicode 符号。
- 首页以铺满内容区的原创影院背景作为主视觉。片名、播放与详情为主操作；继续观看与收藏等模块保留，减少标语、徽标和重复说明。
- 详情以宽幅画面、海报和核心资料组织第一屏；元数据、文件、来源差异继续保留在下方标签页。播放器维持大画面、下方传输控制与侧边队列，不与正式引擎连接。
- 侧栏只保留首页、全库、JAV、电影、剧集、收藏与工作空间；动漫、纪录片、其他、最近添加、未匹配移到媒体库分类栏。设置固定在底部，导航区独立滚动。
- JAV 保留专属入口、番号体系、完整字段和隐私模式；增加简洁的全部 / 未刮削 / 来源冲突 / 失败状态入口，复杂筛选默认收起，让作品先出现。
- 演员图像改为原创中性人物占位，不再用风景冒充演员头像。管理、刮削和设置统一采用开放行与少量平面表面。

## 一页一处搜索

| 场景 | 唯一可见入口与行为 |
| --- | --- |
| 各媒体库 | 顶栏实际输入框，实时过滤当前分类；页面工具栏不再重复搜索 |
| 演员 | 顶栏姓名 / 别名搜索；从人物详情输入时返回匹配的演员墙 |
| 刮削任务 / 历史 | 任务工具栏搜索；顶栏不显示另一个全局搜索入口 |
| 管理文件 | 文件工具栏搜索；顶栏不显示另一个全局搜索入口 |
| 首页 / 详情 / 片单 | 顶栏全局搜索按钮，打开一个原生 dialog |
| 设置 / 播放器 | 不放无关的常驻搜索框 |
| 候选匹配弹窗 | 候选表单是唯一前景搜索；顶栏搜索隐藏 |

Ctrl + K 在已有当前页搜索时聚焦该输入框，其他场景才打开全局搜索。原有收藏、片单、字段选择、人工覆盖、文件权限等交互没有改为静态展示。

## 原创资源与生成记录

通过内置 **imagegen** 工具生成，复制原始输出进入工程；未使用 CLI / API key，没有下载私人海报或复制参考项目资源：

- `cinema-os/public/art/cinema-coast.png`：原创虚构海岸影院背景，用于首页及合成媒体。1536×1024。
- `cinema-os/public/art/cinema-night.png`：原创虚构雨夜电影海报，用于合成媒体。1024×1536。
- `scene-2.svg` 到 `scene-7.svg`：重新绘制的宇宙、森林、海面、沙丘、城市、雪山示例。
- `portrait-0.svg` 到 `portrait-5.svg`：原创中性人物示意，不对应真实演员。

海岸图最终提示词（内置工具）：

> Use case: photorealistic-natural / cinematic production art. Create one original ultrawide cinematic background artwork for a premium offline desktop cinema library interface. NOT a UI mockup. Aspect 3:2 or wide landscape, high resolution. An immense quiet misty coastline at blue hour, weathered towering cliffs emerging from sea fog at the right two thirds, a small lone lighthouse on a distant ridge with a single warm ivory light, rolling dark teal ocean in the foreground, dramatic soft cloud formations with a pale amber horizon on the far right. Realistic photographic cinema still, shot on large format, fine film grain, restrained cool graphite, sea green and desaturated gold palette. Subtle light shafts in mist, sophisticated natural tonal depth, subtle atmospheric perspective, genuine photographic textures, no vector shapes. Leftmost third should be dark calm sky and sea with minimal detail to support a future title overlay. A sense of scale and solitude. No people visible, no actors, no logos, no watermarks, absolutely no text or lettering, no frames, no UI. This is an original fictional cinematic landscape for project-owned demo media. Save generated output normally; final asset will be used in AVHub Cinema OS repository.

雨夜图最终提示词（内置工具）：

> Create an original cinematic photographic scene for a fictional movie poster in a premium private cinema UI, vertical portrait 2:3 format. Rain-soaked metropolitan night, a narrow street between tall buildings, anonymous lone figure seen from behind holding a plain umbrella far in the lower center, warm amber lights glowing through mist and cool midnight teal shadows, reflections across wet asphalt, no readable signs, no visible faces. Sophisticated photographic cinematography, long lens, dramatic depth, subtle grain, natural materials, realistic rain and atmospheric fog, subdued color grading, rich image with clear silhouette. Main subject in lower half, dark negative space in upper third for title overlay rendered later in code. No letters, no typography, no logos, no watermark, no frame or UI. Entirely invented film scene, no existing movie characters or identifiable real people. Asset for AVHub Cinema OS original preview artwork.

## 验证

TypeScript / Vite 构建、14 项目录与 UI 测试、真实 Electron 页面和六种窗口尺寸回归。新增验证每页单一搜索、导航图形唯一、无边框按钮 / 输入 / 选项以及保留的键盘焦点。真实窗口可见性亦纳入检查。

截图、环境、精确采样条件和结果以本轮 `build/cinema-os/latest-desktop.json` 指向的 `report.json` 为准。截图使用减少动画模式避免捕捉图片淡入中间帧，展示的是实际 Electron 合成目录，不是概念效果图。`node cinema-os/tests/gallery.mjs` 生成最新截图索引。

性能仍只针对合成目录 UI；没有将 requestAnimationFrame 当作视频解码帧，没有宣称真实播放 / 扫描 / I/O 改善。其他业务未接入项见 [完整状态清单](../README.md)。

本轮结果：14 / 14 目录与交互测试通过；独立构建通过；真实 Electron 通过 6 种内容区尺寸及深浅色检查，产出 40 张截图。窗口可见，renderer 错误为 0，外部 HTTP 请求为 0，测试进程正常退出。测试中的减少动画只用于稳定截图，日常预览仍尊重系统与用户偏好。

- [最终 Electron 报告](../../build/cinema-os/desktop-2026-11-15T00-38-59-683Z/report.json)
- [最终截图集](../../build/cinema-os/desktop-2026-11-15T00-38-59-683Z/gallery.html)
- [浏览器测试结果](../../build/cinema-os/browser-report.json)

## 预览

在仓库根目录运行 `npm run cinema:desktop`。已开着开发预览时可刷新窗口获取新界面；这是独立预览，不读取或改动用户媒体。
