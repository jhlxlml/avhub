# AVHub 0.2.27

## 刮削源与演员头像体系增强

- **多源演员头像与本地头像库**：
  - 接入 **Gfriends** 头像索引（24 小时本地缓存 `Filetree.json`）与 **AVBase** 演员库，`auto` 模式下按 `gfriends → avbase → javbus → tmdb` 自动优选抓图。
  - 新增默认演员头像刮削源偏好设置、演员页一键在线抓图，以及本地头像库目录批量导入。
- **AirAV 中文元数据与多源字段补全**：
  - 接入 **AirAV**（`https://airav.io`）中文元数据，并在详情合并时自动补全缺失的中文标题、简介等字段，不覆盖主源已有数据与人工编辑。
- **站点认证、镜像域名与连通性修复**：
  - 新增加密站点 Cookie 注入（`onBeforeSendHeaders`）、JavDB / JavBus 自定义镜像域名、应用内可见站点登录/验证窗口（共享刮削器会话）以及可选自定义 User-Agent。
  - 统一 `network-test`、AirAV、Gfriends、图片缓存与演员抓图的 allowlist 重定向策略，自动携带已配置的 TMDB / DMM 凭证并展示语义化连通状态与逐源错误码；允许自定义镜像域名图片加载。

## Cinema OS 界面统一打磨

- **演员体系（演员页 / 演员详情 / 首页热门演员 / 刮削中心演员资料）**：
  - 全面统一圆形人像（`object-position: center 20%` 智能裁切）、统一卡片尺寸与作品数胶囊，重构演员详情沉浸式头图与内联别名管理。
- **我的片单**：
  - 合并顶部切换与新建/导入为单行布局，左侧封面升级为 4 宫格拼接封面 + 2×2 等宽操作区；右侧列表隐藏与标题重复的文件名（自动回退演员预览），增加进度细条与悬停播放体验。
- **刮削中心、详情页、媒体库列表、媒体管理与系统设置**：
  - 重排刮削中心双栏配置与语义状态卡；详情页演员卡升级为圆形人像微浮雕卡片；媒体库列表视图升级为 `84×48` 缩略图（含时长、进度条、规格与演员副信息）；媒体管理健康概览卡、目录权限卡及系统设置导航与分组卡片统一为无边框微浮雕视觉规范。

## English

- **Expanded Actor Portraits & AirAV Chinese Metadata**: integrated Gfriends (`Filetree.json` cached for 24h) and AVBase talents into the actor portrait pipeline (`gfriends → avbase → javbus → tmdb`), added default portrait source preference, direct online fetch, local portrait library import, AirAV (`https://airav.io`) Chinese metadata, and non-destructive multi-source field supplementation.
- **Scraper Connectivity, Auth & Mirrors**: added encrypted site Cookie injection via `onBeforeSendHeaders`, custom JavDB/JavBus mirror domains, an in-app visible site verification/login window sharing the scraper session, optional custom User-Agent, unified allowlisted redirect handling, and credential-aware semantic status reporting in network tests.
- **Unified Cinema OS UI Polish**: standardized circular portrait framing (`center 20%`) across Actors, Actor Profile, Home popular actors, Detail cast, and Scraper Actors; overhauled Playlists with a single-row header, 2×2 collage cover, and cleaner video rows; and unified borderless elevated card styling across Scraper Workspace, Library list view, Management health/root panels, and Settings.
