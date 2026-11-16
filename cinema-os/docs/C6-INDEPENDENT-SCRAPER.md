# C6 独立真实刮削

阶段/来源分类见 [当前交付状态](STATUS.md)，全局回归见 [收敛验收](C6-CLOSEOUT-2026-11-16.md)。

C6 工程及本地验收完成，第三方成功联网限制见 [交付与验收](C6-COMPLETION.md)。TMDB/DMM 因用户暂时没有凭证，保留联网验收待完成。没有进入 C7。

## 启动与隔离

在仓库根目录运行：

```powershell
npm run cinema:scraper
```

命令构建前端与独立 TypeScript 引擎并启动真实 Electron，不启动原 FastAPI、MPV 或扫描器。默认 profile 为 `%APPDATA%/AVHub-Cinema-Scraper`，资料、任务、图片与导出存于其自有 scrape-data。不会读取或迁移 AVHub-data。开发验收使用 `CINEMA_SCRAPER_HOME` 指向新的隔离目录；非本应用目录、链接目录或包含 library.db 的目录会被拒绝。原合成预览和已授权只读入口继续保留。

## 来源与配置

- TMDB：填写 API Read Access Token。可检索电影、剧集、动漫、纪录片，或输入 `tmdb:movie:11` / `tmdb:tv:ID`。候选审阅内可按需加载已有演员 ID 的画像/别名及已知季的逐集资料。
- DMM/FANZA：填写 API ID 和 Affiliate ID。支持关键词或 `cid:内容ID`；不从普通番号猜内容 ID。
- JavDB、JavBus、AVBase、MGStage：复用 MDCz 页面解析，无 API 凭证要求，但实际登录、地区及站点验证仍可能阻止访问。
- FC2：选择 FC2 或自动来源，输入 `FC2-PPV-1234567`。仅向 FC2 路由，不发送到普通 JAV 来源。
- 自动来源：设置 JAV 来源启用与顺序，选择遇到候选即停止或汇总多个来源；任务保留各来源结果和失败原因，不自动合并作品。
- 网络：直连为默认；可选系统代理或不含账号密码的 HTTP/SOCKS5 代理。配置仅作用于独立刮削主进程。固定来源连通测试不发送凭证或作品查询，不能代替认证/详情验收。

凭证只在应用内填写，不发到聊天。保存时使用 Windows safeStorage 加密，不保存时仅驻留主进程内存；renderer 不读回值。环境变量 `CINEMA_TMDB_TOKEN`、`CINEMA_DMM_API_ID`、`CINEMA_DMM_AFFILIATE_ID` 可作为回退，UI 清除不会修改环境变量。

## 工作流

1. 选择媒体类型、来源，输入片名、番号或明确来源 ID。识别保留前导零，CD/PART 只提示分段；不枚举原文件。批量每行一个请求，最多预览 100 行，确认后创建；只去重请求，不合并资料身份。最多 50 个任务，容量不足整批拒绝。
2. 在任务中心等待真实请求结果。支持暂停、继续、取消、失败重试和批量操作；中断的活动任务重启恢复为暂停。日志包含各来源的实际尝试，不以假进度代替完成。
3. 选择候选并加载详情。可主动预览封面；FC2 有原图与缩略图时明确选择版本，缩略图不会冒充原图成功；核对来源 ID、查询/列表/详情番号，差异需单独确认。选择采用字段与图片清单，并明确确认作品身份后才收录。候选不自动去重或合并。
4. 按需展开演员/季集/翻译。翻译复用 MDCz 的 Google 公共客户端，逐次同意后仅发送所选标题/简介，原文保留；译文仍需在字段列表中选择采用。单字段最多 2000 字，支持简/繁中文，服务可用性不保证。
5. 重新刮削保留人工锁定字段，空字符串也保留；同一 TMDB 作品的画像/季集补充保留。版本变化拒绝旧结果。独立资料的“审阅与翻译”允许不重新联网检索而审阅当前资料。
6. 收录后点击“下载来源图片”，先选择图片范围。默认只选封面和海报；有原图时不默认选同一来源的缩略图。可按类别或逐张勾选，窗口显示已选张数及去重地址数，每页 24 张；清空选择不能创建任务。本地手选图片无需联网，不列入此清单。确认创建后固定范围，资料版本改变需重新选择。图片任务：单项失败继续处理，任务显示成功/失败/待处理明细；部分成功可重试全部失败项，也可展开图片结果单独重试一项，成功项不重发。暂停/取消中止当前请求并保留待处理项；重启后保留逐项结果。进度表示已处理比例，全部处理不代表全部成功。缓存清理/淘汰后若需补回成功项，应重新建立图片任务。也可明确选择本地 PNG/JPEG/WebP 作为封面、海报、背景、剧照。保留原字节，不裁切、不重编码、不改原文件；人工图片刷新后保留。
7. “演员资料”按同一来源的明确演员 ID 关联作品，允许人工维护单作品别名；没有 ID 时不按姓名跨作品猜身份。来源资料缺失就保持缺省。
8. 导出 NFO/JSON，或在目录工具栏备份/恢复。恢复先预览，需明确确认，相同 ID 冲突整体拒绝，不覆盖。删除仅影响独立记录，不删除视频、原 NFO、导出或原图片。

## 数据与技术边界

- 自有资料使用 scrape:UUID 身份，与正式 AVHub ID 不互换。来源原文、采用字段、译文来源、番号证据及人工覆盖独立保存。
- NFO 写已知兼容字段并转义 XML，不覆盖原始 NFO；JSON 保存完整资料。备份仅含资料和来源顺序，不含凭证、网络配置、任务、视频或图片字节。新 profile 恢复/清缓存后，本地图片需重新选择；NFO 不写不可移植的 local-image 引用。
- 引擎通过窄 IPC 在主进程运行；固定窗口/主框架校验，renderer sandbox/contextIsolation 开启，nodeIntegration 关闭；renderer 仅本地资源和 data/blob 图片，不直接访问供应商。
- 固定 HTTPS 来源/图片主机，不开放任意 URL/文件路径，不跟随重定向，不绕过验证码/访问限制，不自动发送年龄确认 Cookie。图片额外允许 FC2 的两个固定缩略图主机及严格匹配 storage + 5–6 位数字 + .contents.fc2.com 的图片主机，renderer 不获得这些主机访问权限。
- API/HTML 20 秒、4 MiB；翻译 20 秒、512 KiB；图片 12 MiB 并校验格式。独立资料最多 500 条、状态 32 MiB、任务 50 个、每任务 20 条日志，预留 256 MiB 空间。写入原子替换，失败不假装持久化。
- 图片缓存 512 MiB、7 日新鲜期，校验哈希/内容、TTL/ETag、容量、源变更和活动读取；只清理自有缓存。图片任务中需先暂停再清理。缓存不是永久图片备份。
- 不调用正式文件操作或播放 bridge；不读取、整理、重命名或删除原媒体，不转码视频，不进入 C7 正式写库。

## 验证与署名

51 项引擎测试、三套真实 Electron 验收（23 张截图）及 40 项明确标记的浏览器 UI harness 回归通过。虚构协议样本与实际网络探测严格分开，完整记录见 [交付清单](C6-COMPLETION.md) 和 [验证 JSON](C6-VERIFICATION.json)。

`npm run cinema:test:scraper` 运行类型检查、引擎测试、构建及两套 Electron 离线验收。可选 `npm run cinema:test:scraper:record-live` 通过真实 Electron 验证 JavDB 的来源页面/标题/番号一致、单张实际封面缓存与解码、独立收录及离线重启。仅写新的隔离测试 profile，不匹配用户视频；默认从合成查询发现候选，再按观察到的实际番号重查，不把发现阶段候选直接收录。报告只保存核对结果、图片哈希/尺寸，不打印标题、演员或来源图片地址。PowerShell 中可设置 `CINEMA_JAV_PROVIDER=fc2` 选择 FC2；未给 `CINEMA_JAV_QUERY` 时，Node harness 仅从公开首页发现一个详情链接，再由 Electron 验证。`CINEMA_SCRAPER_IMAGE=thumbnail` 是明确选择缩略图，默认请求原图；`CINEMA_SCRAPER_DOWNLOAD_ALL=1` 额外处理图片清单并验证逐项结果重启恢复；`CINEMA_SCRAPER_NETWORK=system` 可复验系统网络模式。不绕过验证，原图访问失败与缩略图成功分别报告。

可选 `npm run cinema:test:scraper:proxy` 验证真实 Electron 自定义 HTTP CONNECT 与 SOCKS5 转发，不解密 TLS，仅访问无凭证 TMDB configuration。可选 `node cinema-os/tests/scraper-c6-live.mjs` 做固定来源 HEAD 与中性翻译检查，不代表作品刮削成功。公开番号一致性探测说明仍见测试脚本 `scraper-public-metadata.mjs`。

MDCz 固定提交、12 份复用来源的哈希、GPLv3 副本及修改说明见 [MDCZ-REUSE.md](MDCZ-REUSE.md)。没有导入其数据库或文件整理系统。

TMDB 依据官方 [认证](https://developer.themoviedb.org/docs/authentication-application)、[人物详情](https://developer.themoviedb.org/reference/person-details)、[季详情](https://developer.themoviedb.org/reference/tv-season-details) 文档；Credits 保留官方 Logo 与声明，资源署名见 public/art/TMDB-ATTRIBUTION.md。使用条件见 [官方 FAQ](https://developer.themoviedb.org/docs/faq)。DMM 仍需合法有效的 API/affiliate 权限；[官方 API 入口](https://affiliate.dmm.com/api/)。供应商元数据不因应用 GPL 许可而被重新许可。
