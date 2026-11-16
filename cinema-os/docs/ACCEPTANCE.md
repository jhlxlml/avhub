# 阶段交付与验收 · 2026-11-14

> 历史验收记录；当前阶段与来源验收状态见 [当前交付状态](STATUS.md)，C6 收敛复验见 [收敛记录](C6-CLOSEOUT-2026-11-16.md)。

此页保留初次交付的历史记录；当前阶段见 [STATUS](STATUS.md)，C0–C5 基线见 [C5 完成交付](C5-COMPLETION-2026-11-15.md)。历史测试数量和已知限制不代表当前状态。

当前分支 `codex/cinema-os-v2-rebuild`，以 `e0fc500` 为基线。独立 UI 已交付至 C5 评审点；业务尚未连接，后续 C6 / C7 等待授权。逐项状态见 [完整清单](../README.md)。

## 阶段与修改范围

| 阶段 | 文件与成果 | 累计验证 |
| --- | --- | --- |
| C0 | `docs/C0-AUDIT.md`：干净基线、旧工作树只读清点、安全隔离、现有功能映射；建立独立分支 | 两个工作树 status；旧分支 Git 文件清单，原成果保留 |
| C1 | `index.html`、Vite / TS 配置、`src/tokens.css`、全新 `styles.css`、`components/ui.tsx`、`dev-electron/`、根 npm 命令 | 独立类型检查与构建，安全 Electron 启动 |
| C2 | `main.tsx` 首页 / 导航 / 片单、`pages/Library.tsx`、`pages/Detail.tsx`、`data/preview.ts`、`types/catalog.ts`、`services/PreviewCatalog.ts` | 导航、详情返回、收藏、片单、分页、5000 项目录、剧集桌面检查 |
| C3 | JAV 专用库 / 详情、演员与别名、`pages/Metadata.tsx`、人工字段和来源契约 | JAV 筛选、分段、隐私、身份确认、人工保护、任务暂停 / 失败 / 重试 / 取消 |
| C4 | `pages/Player.tsx`、`pages/Management.tsx`、`pages/Settings.tsx`、预览偏好 | 模拟进度、原生模式控制台、只读权限门禁、回收恢复、来源新身份、内存快照、主题 |
| C5 | `tests/`、`playwright.config.ts`、交付说明与截图索引 | 下述自动化、真实 Electron 和视觉检查；没有发布或正式整合 |

唯一被修改的既有跟踪文件是根 `package.json`，仅增加五个 Cinema OS 命令。没有新增第三方包，没有更新 lock 或版本号。其余源码均为新 `cinema-os/` 文件；Vite 缓存、构建、profile 和截图已忽略。

## 自动化结果

| 检查 | 结果 |
| --- | --- |
| `npm run cinema:build` | 通过：严格 TypeScript + Vite；JS 301.98 kB / gzip 93.69 kB，CSS 39.91 kB / gzip 9.14 kB |
| `npm run cinema:test` | 12 / 12 通过，约 13.9 秒；4 个目录 / 数据契约用例 + 8 个 React 界面交互 / 浏览器 harness 用例 |
| `npm run cinema:test:desktop` | 通过：真实 Electron 44.9.3 / Chromium 152，独立合成目录与独立 profile |
| `npm run cinema:desktop` 开发入口 | 已实际启动；另用独立 Electron profile 检查 `http://127.0.0.1:5192/` 首页标题可见，通过 |
| 既有 `tsc -b`、Electron `tsc --noEmit` | 通过，没有改变正式 TS 配置 |
| 既有 Vite 构建，显式 `--outDir ../build/cinema-os/avhub-regression` | 通过，没有覆盖 `app/static`；保留既有大 chunk 提示 |
| 既有 stylesheet-ownership、frontend-notices、theme-palette、playback-session-coordinator | 28 / 28 通过 |
| `git diff --check` | 通过 |

浏览器 harness 使用 Edge，无正式后端、用户媒体和真实解码。没有把它当作桌面验收。既有原生视频播放、真实媒体、文件系统变更、CI 全套和发行打包未在本轮重跑，因为未改动对应链路。

本次不生成视频测试文件，媒体池规则不涉及新的媒体样本；原创 SVG 是 UI 资源，不是声称可播放的视频。

原始结果：

- [浏览器测试 JSON](../../build/cinema-os/browser-report.json)
- [最终 Electron JSON](../../build/cinema-os/desktop-2026-11-14T13-06-43-328Z/report.json)
- [38 张截图索引](../../build/cinema-os/desktop-2026-11-14T13-06-43-328Z/gallery.html)
- 后续复测的最新目录指针：`build/cinema-os/latest-desktop.json`；运行 `node cinema-os/tests/gallery.mjs` 可重新生成最新截图索引。

## 桌面、视觉与采样条件

真实 Windows Electron，系统缩放 125%（DPR 1.25）。验收窗口内容区尺寸：1920×1080、1440×900、1280×720、1024×768、800×600、608×400。首页与 JAV 库覆盖全部尺寸；常规页与紧凑版覆盖电影 / 剧集 / JAV 详情、播放器、搜索与候选、批量任务、演员、设置、媒体管理。

自动检查页面无横向溢出，对话框在窗口内、Tab 焦点留在 dialog、Escape 关闭；确认 contextIsolation=true、nodeIntegration=false、sandbox=true，profile 位于独立 run 目录、弹出外链拒绝、无 HTTP 外部请求、无 renderer pageerror，测试结束 Electron 进程正常退出。截图由 Electron `capturePage` 在字体、可见图片解码与两次动画帧后采集，避免窗口缩放过程中的空白合成帧。

已实际查看首页、电影 / JAV 详情，以及紧凑版电影、播放器、刮削搜索、设置等代表性截图。小窗口允许纵向滚动，导航自动收缩；不是将桌面内容压缩到一屏。菜单与文本可键盘访问，原生 dialog 负责焦点循环与退出后焦点恢复。

本机单次最终采样：

| 项目 | 结果与边界 |
| --- | --- |
| Electron 启动到可见首页标题 DOM | 293 ms，包含自动化启动开销；不是冷启动最终画面完成时间 |
| 生成 5000 条合成资料并导航至库 | 74 ms，包含 Playwright 控件调用 / DOM 等待；不是真实扫描时间或 GPU 绘制耗时 |
| 大库 DOM | 48 张卡片 / 47 张图片（包含一个缺封面例），没有渲染 5000 张海报 |
| JS heap 快照 | 约 20.5 MB；不是整个 Electron / GPU 进程内存，也不是长时间驻留结论 |
| UI 滚动 60 个 requestAnimationFrame 间隔 | 中位 16.7 ms，P95 16.9 ms，最大 19.1 ms；仅合成目录 UI 的帧回调采样 |

没有测量或宣称真实解码帧、播放 seek、I/O 吞吐、真实封面解码或相对旧 UI 的性能提升。没有实施降画质优化。

## 已知限制与未实现内容

- 所有影片 / 演员 / 评分 / 文件 / 任务都是明确标识的合成演示。来源管理中的真实站点全部仍是规划，不会访问它们。
- 可选的用户选择 NFO / JSON / 私人图片快照导入尚未实现。MDCz 全文件与固定提交许可证审计尚未完成，未移植其源码。
- 播放器没有视频引擎：音量、倍速、轨道、字幕、比例、旋转等改变前端模拟状态；截图仅记录模拟事件；画中画是布局模拟。剧集点击进入作品级模拟器，尚未维护独立单集播放会话。
- 播放器的下一部、随机和单曲循环通过显式控件演示；未实现真正的引擎 EOF 自动连播。预告片没有假地址，明确未提供。
- 目录重新定位目前改变模拟目录标签并撤销权限；未模拟完整扫描后重新归属。任务是有限日志 / 数量的显式状态机，不是真实后台任务。
- 备份恢复针对内存合成目录，真实还原该目录的元数据、收藏和进度并撤权；不包含片单、正式 DB 或视频，不生成磁盘备份文件。退出后会话状态重置。
- UI 偏好中的主题、隐私、减少动画、侧栏折叠跨运行保存；其他演示状态仅在当前会话保留。分类切换重置专属筛选，详情返回保留当前库的筛选 / 页码 / 滚动。
- 没有运行数小时驻留 / 多屏切换 / 多种物理 DPI / 4K 显示器实机验收，没有做屏幕阅读器全套人工审计。125% 系统缩放和上述内容区尺寸是实际测得条件。
- 当前文件操作是同步内存状态模拟，未重建真实服务的并发、预检租约、busy reader、系统权限、磁盘冲突和断电核对。未来必须沿用已映射的受信服务语义，不能据此跳过正式安全回归。

上述限制没有通过静态按钮冒充已接入；README 中对真实 UI、Mock、接口设计、未接入与未实现逐项区分。

## 评审入口

执行 `npm run cinema:desktop` 打开独立桌面预览。建议依次检查：主页 → 全库 / 片单 → JAV / 详情 / 演员 → 刮削搜索 / 字段差异 / 任务 → 模拟播放器两种模式 → 媒体管理权限 / 回收 → 设置与紧凑窗口。

本轮在这里停止。真实刮削和正式 AVHub 整合未执行，需要后续明确授权。
