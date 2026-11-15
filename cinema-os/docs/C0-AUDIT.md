# Cinema OS 2.0 · C0 基线审查

2026-11-14。基线 `e0fc500`，主工作区 `git status --short` 为空。新分支 `codex/cinema-os-v2-rebuild`。

## 隔离与旧工程

旧分支 `codex/cinema-os-2` 位于 `D:/AI/codex/Worktrees/cinema-os-2/avhub`，HEAD `2a883de`。只读检查其 status 为空。通过 git 树清点到 `frontend/src/cinema/`、`frontend/cinema/`、`tests/cinema/`、独立 Vite 配置及 CINEMA 系列文档。保留原工作树和分支作为可恢复快照；没有复制其组件、CSS、素材或导航。

新工程全部位于 `cinema-os/`；根 package 仅增加独立命令。独立构建输出 `cinema-os/dist/`，测试输出 `build/cinema-os/`；Electron 使用独立 profile。正式 frontend、electron、app、app/static、冻结 archive 均不改动，不启动 FastAPI，不读取 AVHub-data，不访问个人媒体目录。

## 已阅读基线

AGENTS、README、package、Vite/TS 配置，frontend main/API/Player/preload 契约，independentPlayer/renderPlayer，app main/library_metadata/library_backup/media_identity，以及 RECYCLE-RECOVERY、MEDIA-IDENTITY-BASELINE、现有 Playwright/Electron smoke 测试。

## 功能 → 新界面 → 未来边界

| AVHub 现有能力 | Cinema OS 入口 | 未来适配契约（本轮不接线） |
| --- | --- | --- |
| 根目录、增量扫描、中断恢复、离线与重新定位 | 媒体管理 / 目录与扫描 | Root id、availability、scan checkpoint；原生目录选择由受信主进程完成 |
| 网格、列表、文件夹、筛选、分页 | 全媒体库 / 视图、筛选、分页 | Catalog 查询；真实 id 不以文件名或相近标题合并 |
| 电影、剧集分组、季集 | 电影详情、剧集详情 | 媒体 id 与 series id 独立；特别篇为 season 0 |
| 收藏、继续观看、历史、已看状态 | 首页、导航、详情 | 原媒体 id 上保存个人状态；替换文件不得自动继承 |
| 片单、顺序、随机、循环、待播队列 | 我的片单、播放器侧栏 | Playlist id/revision、current id；按服务端队列快照推进 |
| 封面、缩略图、预览、任务 | 海报墙、图片管理、扫描面板 | 只用应用缓存；受容量、取消、源变化、活跃读取保护 |
| 元数据、标签、评分、批量编辑 | 详情编辑、批量工具栏 | 人工覆盖与来源原始记录分离，保留字段来源 |
| 单文件重命名 | 媒体管理 / 文件 | 默认只读、逐目录授权、扩展名锁定、忙碌拒绝、保留 id；当前后端不提供重命名撤销，UI 不承诺已支持 |
| 系统回收、批量预检 | 媒体管理 / 文件确认 | 独立确认、最多 500、身份快照、逐项检查；不永久删除兜底，不创建视频副本 |
| 回收记录、恢复、永久删除、核对 | 媒体管理 / 回收记录 | 精确记录 id；永久删除单独默认禁用；冲突/离线/身份不明拒绝；中断仅核对、不重放 |
| 缺失、来源变化 | 媒体管理 / 文件状态 | 保留原信息或新 id 显式选择；普通缺失仅移除索引，不触碰磁盘 |
| 备份、恢复、迁移、目录权限 | 媒体管理 / 数据备份 | 备份不是视频备份；恢复后撤销整理权限；正式数据库只能由服务处理 |
| MPV 独立窗口、D3D11 surface、Chromium | 模拟播放器 / 呈现模式 | 独立原生窗口不假设 DOM 覆盖；嵌入 surface 需会话代际、attach/detach 与颜色保真 |
| 进度、音轨、字幕、章节、截图、画面 | 模拟播放器 / 控制台 | Engine ports、轨道身份、字幕关联、可信截图导出；不改变原画质 |
| 全屏、置顶、窗口、比例、纯净模式 | 模拟播放器 + 独立 Electron | 未来主进程窗口契约；预览仅使用 Web 标准全屏 |
| 播放偏好、字幕、快捷键、隐私、外观 | 设置中心 | 预览偏好独立存储；不写正式 preferences |
| 缓存、诊断、日志、版本、帮助 | 媒体管理、设置 | 正式诊断由受信服务提供；预览不声称真实磁盘/解码指标 |
| 在线刮削（正式 AVHub 尚无） | 独立 JAV、刮削中心、演员 | 新的 Catalog metadata 适配边界，C6/C7 需授权 |

## 设计决策

采用石墨灰 / 暖琥珀色，编辑式分区与原创抽象海报；不新增依赖，复用现有 React/TypeScript/Vite/Electron/Lucide/Playwright。CSS 变量集中管理主题与动效。浏览器仅作明确测试 harness，最终桌面结果另行记录。所有元数据、演员、评分、文件及任务均明确为合成演示，不请求外部图片。
