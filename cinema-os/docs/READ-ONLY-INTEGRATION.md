# Cinema OS 正式索引只读接入

2026-11-15：在独立 UI 预览上增加真实读取入口。没有发布、打包或修改版本。

## 使用

仓库根目录执行：

```powershell
npm run cinema:library
```

该命令构建 Cinema OS、原前端的匹配构建元数据及 Electron，然后启动原 AVHub 主进程，打开 Cinema OS 只读窗口。默认沿用原 AVHub 的数据目录选择；`AVHUB_DATA_DIR` 环境变量仍可指定独立索引。关闭窗口结束进程。不要同时启动两个使用同一数据目录的 AVHub；原单实例锁仍然生效。

`npm run cinema:desktop` 仍然是原有的独立合成预览，含首页、JAV、管理和播放器演示。快照在自己的会话内展示，不混入正式目录，不获得正式媒体 ID。正式入口当前从“全部媒体”开始；首页候选与真实原生播放留待下一阶段。

## 实现与边界

- 复用 `electron/src/main.ts` 的后端启动、随机会话、动态回环端口、单实例与退出清理。不启动第二套业务后端，不改写播放器。
- `electron/src/cinemaReadOnly.ts` 建立独立 sandbox/contextIsolation 窗口，仅加载 Cinema OS 构建资源；网络读取在主进程完成，renderer 没有令牌或服务端口，也没有完整 `avhubDesktop` 能力。
- `cinemaPreload.ts` 只暴露读取与取消。主进程验证发送窗口、主框架与精确入口，固定 GET、拒绝重定向、限制响应大小与时间，并按接口与参数白名单校验。任意源文件路径、播放和写入接口不在能力范围。
- 服务 health 的 API 协议和 build ID 必须与宿主构建一致。来源、CORS、CSP 和 Electron 安全开关未放宽。
- 白名单：health、roots、root folders、分页 media、单 media、分页 series、分页 series episodes，以及 indexed ID 的 `/thumbs`。没有读取原视频的请求。
- 取消会转发 AbortController，过期请求不提交 UI；筛选变化清空旧结果，避免在新条件下显示上一页。图片失败使用缺图占位，不生成替代背景。
- 原 `/api/media` 新增可选 `kind=video|movie|episode`，默认行为不变；用于集合内组合类型筛选，全程在服务端执行。

“只读”是 Cinema OS 的业务能力限制，并不把原服务改造成磁盘级只读进程。原服务启动会执行已有的索引初始化、恢复、缩略图及缓存维护；原 `/api/series` 还可能为旧索引回填未分组的剧集。没有新增数据库迁移，也不复制正式索引。只读入口遇到已排定的数据位置迁移会拒绝启动；遇到旧数据目录则直接使用旧目录，避免为此新建迁移计划。个人文件的修改能力没有开放。

## 数据契约

正式媒体身份是 `live:media:<数字ID>`；系列组保持独立数字 ID，进入后请求实际分集文件，每一集打开自己的 media ID。快照 UUID 和 `preview-*` 不会被映射为正式 ID。

`nativeData` 保留原始秒数、进度秒数、系列 ID、季集号和 0–5 用户评分。UI 显示分钟和百分比，来源评分保持 null；不会将用户评分乘二或伪装为外部评分。缺年份、背景、简介、演员和字段来源时保持空缺。源 `episode` 显示为“单集”，不冒充系列容器；没有显式元数据的 `video` 不猜测 JAV/动漫/纪录片。

服务端每页 48 条；所有列表请求带 page，不走旧的最多 1000 条数组接口。支持服务端已有的七类排序及升降序，分辨率、观看状态、格式、时长、根目录/子目录/递归范围和集合内类型；剧集组沿用服务按剧名排序，分集按季/集排列，不提供虚假的全库评分/年份排序。

根目录展示可访问/不可访问/未知；索引中的文件可用标记不等于已经验证播放成功。文件缺失、404、服务故障、协议不匹配、请求取消与空结果分别展示。JAV 在正式入口保留能力未接入的导航提示，专用页面仍在独立预览中；不根据文件名生成 JAV 分类。

## 验证

```powershell
node --test cinema-os/tests/live-contract.test.mjs
npm run cinema:test:live
npm run cinema:test
npm run cinema:test:desktop
```

`live-contract.test.mjs` 检查秒/分钟、进度、身份、评分量表、图片地址和排序映射。

`live-desktop.mjs` 使用真实 Electron、原主进程和真实 FastAPI。测试 fixture 在 `build/cinema-os/live-desktop-*` 自行创建 125 条索引、目录和极小 JPEG，没有真实视频，不读取个人目录，不复制媒体。验证三页列表、集合内类型、目录递归、季/未知季、单集身份、缩略图、空结果、快速搜索、错误重试、取消与构建不匹配；检查 bridge 拒绝写接口、外网与非分页接口，检查窗口交互产生的业务读取请求均为回环 GET，退出后比较媒体业务字段不变。产物索引为 `build/cinema-os/latest-live.json`。

本次验收结果：

| 检查 | 结果 |
| --- | --- |
| 契约测试 | 4 项通过 |
| 浏览器 UI harness | 34 项通过，0 失败/跳过/flaky |
| 原预览真实 Electron | 通过，68 张截图，6 种窗口尺寸，0 renderer 错误/外部请求 |
| 只读入口真实 Electron + FastAPI | 通过，125 条隔离索引、4 张截图、42 次记录到的回环 GET、6 类请求拒绝 |
| 媒体业务字段对比 | 与 fixture 初始记录一致 |

本次只读报告：`build/cinema-os/live-desktop-unJ9Sd/report.json`；原预览报告：`build/cinema-os/desktop-2026-11-15T06-47-26-895Z/report.json`。构建与上述验收均已在本轮执行，测试过程中遇到的桌面进程启动限制已通过允许的本机运行方式完成验证。

这些是正式服务与索引的接入验证，不是用户全库或真实播放验收。下一步应先复用原生播放器，使用实际分集 ID 和原轨道/窗口生命周期，再开放个人状态及片单写入；文件变更继续留在可信服务与隔离样本验收之后。
