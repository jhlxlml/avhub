# C6 独立真实刮削 · 首批实现

用户已明确选择进入 C6。当前交付一个可独立运行的真实处理引擎与桌面入口；完整 C6 仍在推进，不将协议样本测试等同于各供应商联网验收。没有执行 C7 的正式媒体库写入或播放器接线。

## 运行和配置

```powershell
npm run cinema:scraper
```

该命令构建独立前端和 TypeScript 引擎，启动专用 Electron 窗口；不启动原 FastAPI、MPV 或扫描器。原 `cinema:desktop` 合成预览、`cinema:library` 已授权只读入口继续保留。

默认 profile 为 `%APPDATA%/AVHub-Cinema-Scraper`，其下 `scrape-data` 保存资料、任务、图片与导出。不会读取或迁移 AVHub-data。开发验收可通过 `CINEMA_SCRAPER_HOME` 指向新的空目录；已有非本应用目录、链接目录和包含 library.db 的目录会被拒绝。Chrome profile 与独立资料目录各有归属标记。

先打开“来源与配置”：

- TMDB：填入 **API Read Access Token**，不是账户密码。来源说明按钮打开 [官方认证说明](https://developer.themoviedb.org/docs/authentication-application)。支持电影、剧集、动漫和纪录片的所选类型；直接 ID 可输入 `tmdb:movie:11` 或 `tmdb:tv:ID`。
- DMM/FANZA：填入 API ID 和 Affiliate ID。账号与 API 注册条件见 [DMM 官方帮助](https://support.dmm.com/affiliate/article/44077)，申请入口为 [DMM Web Service](https://affiliate.dmm.com/api/)。支持关键词或 `cid:内容ID`，不根据标题相近自动判断身份。
- JavDB / JavBus / AVBase / MGStage：选择 JAV 后默认 JavDB，可切换来源；复用 MDCz 页面解析，无需 API 凭证。登录、年龄/地区验证和站点限制仍可能阻止请求，不自动绕过；普通编号及片名会产生待人工审阅的候选。AVBase 从结构化页面补充简介、时长及演职员，按片商前缀与作品 ID 分开同号作品，完整商品版本保留在来源历史。MGStage 支持三位数字前缀与 S-CUTE 形式番号，评分保留原值；不自动发送年龄确认 Cookie。
- 无凭证也可明确选择 NFO / JSON，真实保存到独立资料目录；文件只读，不枚举相邻目录或读取视频。导入的演员别名、JAV 字段、分段、剧集数据及未知原始记录均保留。

凭证在应用内填写即可，不需要发到聊天或写进仓库。记住凭证时使用 Electron safeStorage 的 Windows 加密；不记住时仅在主进程内存中使用。Renderer 不会读回保存值，密码框提交后清空。可分别清除保存的 TMDB / DMM 凭证；环境变量 `CINEMA_TMDB_TOKEN`、`CINEMA_DMM_API_ID`、`CINEMA_DMM_AFFILIATE_ID` 的值不会被 UI 清除。

## 哪些是真实功能

| 范围 | 当前状态与边界 |
| --- | --- |
| 本地资料导入 | 已实现真实选择、解析、持久化、重启恢复及独立身份；没有自动扫描 |
| TMDB 搜索与详情 | 已实现官方 API 适配及协议样本验证，包含标题/原名、简介、发行、评分量表、演员、导演、图片、外部 ID、预告片和季信息；**待有效凭证下的成功联网验收** |
| DMM/FANZA | 已实现官方 ItemList 适配及协议样本验证，包含内容 ID、来源番号、片商/厂牌/系列、演员、时长、评分和完整封面/剧照；**待有效凭证下的成功联网验收** |
| JavDB | 已复用 MDCz 解析并接入搜索、详情、候选审阅；当前环境已验证按详情番号重新搜索后，同一来源页面的查询/列表/详情番号一致；尚未人工核对作品身份或下载实际图片；不代表所有作品可用 |
| JavBus | 已复用 MDCz 解析，结构样本与限制反馈通过；当前环境实际请求跳转验证，尚无可访问详情的正向验收 |
| AVBase | 已复用 MDCz 结构化页面解析，搜索/详情/审阅/商品来源导出与恢复通过样本及 Electron 验收；实际联网遭遇连接重置，尚无成功页面解析证据 |
| MGStage | 已复用 MDCz 页面解析，搜索/详情/审阅、原始评分及中性图片缓存重启通过样本与 Electron 验收；当前公开搜索请求返回 HTTP 403，尚无成功在线解析证据 |
| FC2 | **尚未实现和验证适配器**，界面明确显示尚未接入，不以测试数据冒充真实结果 |
| 候选与字段审阅 | 已实现真实候选身份、详情加载、字段选择、图片清单选择和明确确认；JavBus/JavDB 展示查询、列表、详情番号对照，差异需要另行明确确认，证据保存到来源历史；新建不自动去重，应用到已有记录需版本一致 |
| 查询识别与路由 | 支持本项目定义的普通番号、FC2、显式 DMM / TMDB ID、CD / PART 分段和全角输入；保留前导零。FC2 在线源未接入时禁止误发到 DMM / TMDB；无效来源 ID 与文件路径不发往供应商 |
| 批量检索 | 每行一个请求，最多预览 100 行；本地预览标记有效、重复及跳过原因，明确确认后创建有效任务。只去重检索请求，不合并资料、文件或作品身份；容量不足整批拒绝 |
| 人工编辑 | 常用字段表单；演员/分段等高级结构可编辑 JSON。只锁定改变的字段，空字符串也保留；源记录与人工覆盖分离 |
| 来源历史 | 每次应用保留原始来源与采用字段；不静默截掉旧来源。达到存储上限时拒绝新写入，用户可先导出再明确删除独立资料 |
| 任务 | 真实请求与下载推进；排队、暂停/继续、取消、失败/重试、日志和历史；退出及中断的进行中任务恢复为暂停，不伪装完成 |
| 图片 | 独立缓存、内容/哈希校验、TTL/ETag、容量与空间限制、取消和活跃读取保护；不下载视频、不重编码图片。DMM 大图作为完整 cover，未伪造成裁切竖版海报 |
| NFO / JSON 导出 | 实际写到应用拥有的 exports；JSON 保存完整独立记录、来源和人工值，NFO 写已知字段并转义 XML。不会覆盖原始 NFO；定位操作仅接受本应用生成的导出 ID |
| 删除资料 | 明确确认和版本校验，只删除独立资料及来源；不删除原视频、原 NFO、导出文件或图片缓存 |
| 凭证与独立桌面 | 已通过真实 Electron、重启恢复和 Windows 加密验收；不暴露正式文件操作或播放 bridge |
| 在线翻译、完整演员画像聚合、供应商自动回退 | 尚未实现；不会猜测演员别名、中文译名或站点可用性 |
| 完整剧集逐季补充 | TMDB 当前保留季摘要，不宣称已抓取每季每集的全部详情 |

网络来源返回的未知资料保持缺省。TMDB 评分量表为 10，DMM 来源评分量表为 5，独立记录保存量表与来源；本地资料未知量表保持 null，不改写成用户个人评分。时长内部使用秒，编辑表单显示分钟。

## 使用工作流

1. 选择媒体类型和已配置来源，输入片名、番号或直接来源 ID。
   输入下方显示识别结果。普通格式如 `DEMO-00123-CD02` 按 `DEMO-00123` 关键词检索、提示 Part 2，不猜测 DMM 内容 ID；`cid:h_001example00123` 保留明确的内容 ID。`FC2-PPV-1234567` 会提示在线源未接入，不回退到其他来源。识别规则不是完整番号数据库，不认识的特殊编号保持关键词，候选始终需要人工核对。
2. 批量时切换“批量检索”，每行输入一个查询，先预览并核对有效请求，再勾选确认并创建。可用名额为 50 减未结束任务数，包含已暂停及待确认任务；已结束历史必要时会被清理腾位。单批超过可用名额时整批不创建。输入或来源改变后需重新预览。
   在任务中心等待真实请求完成；凭证错误、访问限制、超时、限流、无候选分别反馈，不自动无限重试。“更多”提供暂停进行中、继续已暂停、重试失败任务、取消未结束；操作作用于全部符合状态的任务，不受搜索或状态筛选限制。
3. 选择候选，加载完整详情，核对来源身份；选择需要的字段与图片清单，确认新建独立资料或更新已有版本。
   JavBus / JavDB 显示三方番号对照，不去除前导零。只在当前识别规则支持的番号间比较；片名/未知格式显示未核实。同号不自动合并。若查询或列表与详情存在番号差异，勾选身份确认后还必须单独确认差异，主进程同样验证，来源历史保留对照与差异确认记录。
4. 重新刮削保留人工锁定；版本变化会拒绝旧审阅结果，要求刷新。不同候选不会自动合并内部 ID。
5. 图片下载是收录后的独立动作，按实际图片数推进；仅处理去重 URL。中断后继续会复用已校验缓存。达到容量限制可淘汰旧缓存，任务会报告当前保留数，不保证所有历史图片同时驻留。
6. 原始来源可展开查看；可导出独立 NFO / JSON，再按需要管理独立记录。

## 技术与安全边界

- `engine/*.mts` 是独立 Node 引擎，通过 Electron 主进程运行；四站解析复用固定版本 MDCz，使用 Cheerio 1.2.0。来源、许可、修改和依赖边界见 [MDCZ-REUSE.md](MDCZ-REUSE.md)。`contracts.mts` 为 UI 提供纯类型契约。
- `ScraperWorkspace` 通过窄 IPC 命令访问引擎。主进程验证固定窗口、主框架和精确入口；没有任意 URL、路径、命令或 SQL 接口。
- Renderer 启用 sandbox、contextIsolation、webSecurity，关闭 nodeIntegration；只加载本地构建与 data/blob 图片。全部外部 API 和下载在主进程进行，HTTPS 主机固定，不跟随任意重定向，不处理 CAPTCHA 绕过。
- API / HTML 请求限时 20 秒、最大 4 MiB；图片最大 12 MiB并检查 PNG/JPEG/WebP 内容。图片主机仅 image.tmdb.org、pics.dmm.co.jp、cc3001.dmm.co.jp、sampleimg.dmm.co.jp、c0.jdbstatic.com、pics.javbus.com、www.javbus.com、image.mgstage.com。
- 独立目录最多 500 条资料、50 个任务、每任务最近 20 条日志；不会为腾位而丢弃未结束或待确认任务。已结束任务历史有界，已收录来源独立保留。
- 资料状态采用临时文件后原子替换，最大 32 MiB；剩余空间预留 256 MiB。写入失败不把新记录当作持久化成功，存储异常会显示并停止排队，避免重复提交。
- 图片缓存容量 512 MiB、7 日新鲜期，源 URL 改变使用新条目；刷新后清理已失效的独占旧缓存，重启清理本应用生成的孤立文件名。清理不处理链接和任意用户文件；图片任务进行中需先暂停再清理。
- 保存的 DMM 数据仅保留商品条目，不保存可能回显凭证的请求 envelope；错误日志不记录请求 URL 或 token。原始个人资料和图片不上传 Git。

## 证据

`npm run cinema:test:scraper`：引擎类型检查、32 项查询/批量/协议/页面解析/番号差异确认/持久化/取消/版本/缓存/导出/任务上限测试通过；真实 Electron 离线桌面验收通过，包含 MGStage 原始评分与无 Cookie 请求、AVBase 多片商候选与简介/时长审阅、JavDB 来源与详情审阅、差异单独确认、中性 PNG 样本缓存及重启后零联网解码、批次预览与确认、批量重试菜单、全角番号、分段提示、FC2 路由拦截、本地 NFO、人工表单、导出、Windows 加密、重启与 608×400 布局。批量测试验证预览零请求、容量拒绝无部分写入、暂停中止请求和控制后 ID 不变。测试 source payload 为虚构协议样本，不是线上供应商数据；测试时主进程真实远程请求被禁止。

原 40 项 UI harness 回归在 C6 首批实现时通过；本次只改动 C6 来源链路，保留该回归基线。当前桌面报告由 `build/cinema-os/latest-scraper.json` 指向，11 张截图与报告位于同一 run 目录。最新结果和代码哈希见 [C6-VERIFICATION.json](C6-VERIFICATION.json)。

另做了不带凭证、不带影片查询的真实网络探测：TMDB configuration 返回 HTTP 401；DMM ItemList 返回 HTTP 400。记录在 `build/cinema-os/c6-live-probe.json`。这只证明当前环境收到了 API 响应，不是认证、候选、演员或图片成功抓取的证据。

另提供可选联网元数据探测：先运行 `npm run cinema:build:scraper`，再运行 `node cinema-os/tests/scraper-public-metadata.mjs`。可通过 `CINEMA_JAV_QUERY` 指定查询、`CINEMA_JAV_PROVIDER` 选择 javdb、avbase 或 mgstage；AVBase 未指定查询时仅在探测脚本中从 JavDB 公开元数据取得一个番号作为样本，产品不会自动切源。默认以合成编号发现一个公开页面，再按其详情编号重新检索同一页面。探测不下载图片/视频、不登录、不收录资料，不记录标题或演员。报告写入隔离的 `build/cinema-os/jav-metadata-probe-*`。本次实际请求观察到初次候选番号不同，按其详情编号再查后查询/列表/详情番号一致；这是编号与页面 ID 一致性证据，不是人工确认同一作品。

AVBase 当前真实网络探测失败，底层只读检查对 www.avbase.net 和 avbase.net 均返回 ECONNRESET；没有关闭 TLS 校验或自动尝试镜像。记录见 C6 验收 JSON 的 `avbaseMetadataProbe`，不能以样本解析通过替代线上成功。

MGStage 当前真实公开搜索响应为 HTTP 403，适配器报告来源拒绝访问；未发送年龄确认 Cookie、未登录，也未绕过年龄/地区或其他验证。摘要见 C6 验收 JSON 的 `mgstageMetadataProbe`。

## 来源与署名

TMDB 协议依据官方 [认证](https://developer.themoviedb.org/docs/authentication-application)、[搜索](https://developer.themoviedb.org/reference/search-movie)、[电影详情](https://developer.themoviedb.org/reference/movie-details)、[剧集详情](https://developer.themoviedb.org/reference/tv-series-details)、[图片](https://developer.themoviedb.org/docs/image-basics) 文档。Credits 显示未修改的官方 Logo 和官方声明；资源来源见 `public/art/TMDB-ATTRIBUTION.md`。TMDB 的使用条件和商用要求需遵守其 [官方 FAQ](https://developer.themoviedb.org/docs/faq)，不是将其品牌或元数据重新许可为 GPL。

DMM 文档访问有地区限制，使用其官方 API 仍需注册账号/API/affiliate 权限；代码中不规避地区或访问控制。其正向字段映射目前只有协议样本验收，需要配置真实凭证后核对实际响应。

## 下一步

继续复用 MDCz 完善 FC2 来源；MGStage 本地接入通过，当前 HTTP 403，正向联网验收待完成；AVBase 已完成结构样本与桌面接入，当前网络连接重置，正向联网验收待完成。JavBus 验证受限时明确反馈；JavDB 实际作品的人工身份核对与线上图片仍未验收。TMDB / DMM 成功联网仍需有效凭证。随后补完整剧集/演员画像及翻译。以上继续保持独立目录，不进入 C7 正式库写入。当前不宣称完整 C6 或全部供应商已经完成。
