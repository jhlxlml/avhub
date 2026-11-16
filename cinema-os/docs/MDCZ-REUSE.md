# MDCz 来源解析复用

2026-11-15，用户明确要求优先复用 MDCz，避免重复实现。JavBus / JavDB 详情字段解析、标签查找、日期和文本辅助、JavBus 验证页识别，AVBase 结构化作品/商品解析及 MGStage 页面解析，已从 [ShotHeadman/mdcz 固定提交 e869dc74](https://github.com/ShotHeadman/mdcz/tree/e869dc74e44d7e21d5ad5ed33ad9e40e5abed9be) 提取并适配到 `engine/mdcz-pages.mts` / `engine/mdcz-avbase.mts` / `engine/mdcz-mgstage.mts`。这是真实代码复用，取代此前仅参考契约的状态。

## 来源与许可

- 上游 LICENSE 为 GPLv3，副本保留在 `vendor/mdcz/LICENSE`；AVHub 根 LICENSE 同为 GPLv3。复用文件顶部保留来源、提交和 SPDX 标记，不作为 AVHub 独立原创实现。
- 十二份逐文件审查原文的 SHA-256 见 `vendor/mdcz/manifest.json`，精确提交可取回对应源码。借用范围为四站详情与 AVBase 商品解析、JavBus `buildPosterUrl` / 页面分类、标签字段提取、URL/文本/日期辅助及 `titleRepair.ts` 的尾部演员名清理函数；没有导入整个 MDCz 项目或其词语修复规则。
- 上游 README 另有研究交流、传播及商业化使用说明，仍保留该事实；本次是本地开发与验证，未对额外声明作法律效力判断，也未打包或发布。正式分发时需保留上游许可、修改说明、对应源码及依赖许可。
- 新增固定依赖 Cheerio 1.2.0（MIT），仅在主进程解析 HTML，不执行页面脚本或加载其中资源。锁文件内运行依赖的许可标识为 MIT、BSD-2-Clause 或 ISC。没有引入 MDCz 的数据库、Sharp、Impit 或文件整理模块。

## 有意保留的接入边界与修改

1. 从类的 protected 方法提取为普通函数，移除 MDCz 路径别名、上下文和枚举依赖；原解析布局及选择器保留，便于逐次对照升级。
2. 搜索和任务调度由 AVHub 的 `jav-web.mts` / `ScraperEngine` 承接。上游按番号匹配并选择单作品；本应用展示最多 12 个独立页面候选供人工审阅，同号多作品不自动合并，搜索命中不代表身份核对通过。
3. JavBus 缺失发行商时不再用片商猜测；JavDB 保留演员栏全部演职员，避免上游优先女演员策略丢失其他演员。无资料不制造简介、时长、别名或译名；评分未确认量表时保留 null。
4. 原始解析结果保存在来源 raw；推导出的 poster URL 不进入可下载资产。只采用页面明确给出的完整 cover 和最多 12 张 gallery；不裁切封面，不自动下载预告片或视频。
5. 所有页面和详情地址限定为 `www.javbus.com` / `javdb.com` HTTPS。响应上限 4 MiB、超时 20 秒；不自动跟随跳转。JavBus 验证页、JavDB 登录/地区/IP 限制、通用挑战及 429 会明确失败，不自动重试或绕过。没有新增 Cookie 导入或登录窗口。
6. 图片限定既有 DMM 主机以及 `c0.jdbstatic.com`、`pics.javbus.com`、`www.javbus.com`，复用现有受管缓存。JavBus 官方图片附来源 Referer；未识别主机不下载，不扩展任意远程 URL 权限。
7. FC2 已按独立来源接入，不回退到普通 JAV 来源；DMM 内容 ID 不误发到这些页面来源。未移植上游自动编号合并或源文件重命名/整理逻辑。

## 当前验收

47 项引擎测试通过，覆盖四站解析、同号歧义、完整演员保留、缺省字段、访问验证、结构变化、错误路由和地址边界；同时验证前导零、列表/详情差异、单独确认及来源历史持久化、中性图片字节缓存和重启后零请求读取。AVBase 四项专门测试覆盖多片商候选、商品原始记录保留、结构变化、不明确时长、身份变化拒绝、字段收录/导出/重启。MGStage 五项新增测试覆盖数字前缀、S-CUTE、去重候选、原始评分、未知量表、无 Cookie 请求、访问限制与中性图片缓存重启。全部页面样本为虚构协议数据。真实 Electron 验证 MGStage 评分与候选审阅、AVBase 多候选与结构化字段，以及 JavDB 默认来源、搜索、详情加载、差异单独确认、收录、缓存及重启后的 PNG 解码，站点和图片响应使用显式虚构 fixture，不冒充线上数据。

同日对实际公开页面做只读探测：JavBus 返回验证跳转，适配器明确报告受限；JavDB 返回 2 个搜索候选，第一候选详情解析到标题、编号、演员、日期、片商、厂牌和评分，并取得 13 项图片 URL 清单。探测使用合成编号，**未验证该候选与查询的身份一致**，不收录资料，也没有下载任何图片/视频。报告在 `build/cinema-os/jav-source-probe/adapter-report.json`，摘要同步到 C6 验收记录。

因此 JavDB 已有当前环境下的真实页面解析证据；JavBus 只有结构样本和限制反馈证据。两者都不能宣称所有作品、地区、账号及图片下载已验证。后续优先基于 MDCz 更新补齐来源能力，再对用户实际作品逐项核对，不重复编写已可复用的解析器。

后续公开元数据探测进一步验证：初次合成查询命中的候选与查询番号不同；按该候选实际详情番号重新搜索后，可找回相同来源页面，查询、列表和详情番号一致。报告摘要见 C6 验收 JSON 的 `liveNumberConsistencyProbe`。没有人工确认作品身份、下载线上图片或写入资料库，不能将此结果扩展为完整刮削验收。

## AVBase 复用范围与修改

已复用同一固定提交的 [avbase.ts](https://github.com/ShotHeadman/mdcz/blob/e869dc74e44d7e21d5ad5ed33ad9e40e5abed9be/packages/runtime/src/crawler/sites/avbase.ts)。其实现从页面 `__NEXT_DATA__` 提取作品/商品结构，含简介、时长、演职员和不同商品资料。

- 保留作品/商品映射、演员 DOM/结构数据回退、商品元数据与剧照选择、日期及尾部演员名/BOD/DOD 后缀处理；没有导入上游 BaseCrawler、网络网关或文件整理逻辑。常规商品文本来自上游的首个非空选择，剧照来自剧照最多的商品，因此可能跨商品版本聚合，界面明确提示。
- 搜索按 maker prefix + work ID 分组为来源身份；同一来源身份的搜索商品记录完整保留，同号不同片商独立审阅，不采用上游单个最佳匹配。详情 ID/片商前缀不一致或无法验证时拒绝收录，不能自动改成另一作品。
- 搜索结构缺失、无效或超过 100 条会失败，明确空 works 数组才视为空结果。最多显示 12 个候选。错误文本本地化，底层边界沿用 4 MiB / 20 秒上限。
- 时长只接受明确的分钟数字及支持的分钟单位，未知写法保持缺省，原文保留；避免上游提取第一段数字而误解复合时长。字段内部仍为秒。
- `rawWork` 保留完整商品数组和未知源字段，`search` 保留搜索商品版本及查询；JSON 导出与重启均保留这些数据。只从允许的图片主机接纳明确 cover、poster、gallery，不扩展任意主机，也不下载视频。

真实探测报告 `build/cinema-os/jav-metadata-probe-8oQYP5/report.json` 显示 AVBase 连接失败；额外对 www.avbase.net 与 avbase.net 的只读检查均出现 ECONNRESET。未关闭证书校验或规避访问限制。当前仅声明结构样本和桌面接入通过，不声明 AVBase 在此网络成功可用。

## MGStage 复用范围与修改

已从同一固定提交的 [mgstage.ts](https://github.com/ShotHeadman/mdcz/blob/e869dc74e44d7e21d5ad5ed33ad9e40e5abed9be/packages/runtime/src/crawler/sites/mgstage.ts) 提取详情解析到 `engine/mdcz-mgstage.mts`，并复用 helpers.ts 的标签选择函数。

- 保留标题、品番、发行、演员、分类、系列、简介、封面与剧照提取。厂牌缺失时不再拿片商补填；缺少标题或品番时拒绝收录，不以普通网页标题替代完整身份。
- 保留网页评分原值，移除上游乘二换算；仅在网页明确写出 `/ 5` 时记录量表 5，否则保持 null，同时保留评分原文本。不猜测时长、译名或演员别名。
- 保留多个独立详情候选，仅合并完全相同的规范详情路径；不会采用上游零填充/近似号码的自动首个匹配。查询识别增加三位数字前缀与 S-CUTE，保留所有前导零。URL 的 product ID 作为来源身份，详情品番差异仍需单独确认。
- **未移植上游自动发送的 `adc=1` Cookie**。请求不登录、不带年龄确认标记，也不自动跟随跳转；403、年龄验证、挑战页及结构变化明确报错。固定页面源为 www.mgstage.com，新增仅 image.mgstage.com 的图片主机权限，其他下载和缓存边界不变。
- 真实公开搜索检查返回 HTTP 403，报告为 `build/cinema-os/mgstage-probe/transport.json`；适配器探测报告为 `build/cinema-os/jav-metadata-probe-R2t8F9/report.json`。均未发送 Cookie 或下载媒体。当前不能声明 MGStage 在此网络已成功可用。FC2 已完成适配，仍保留各来源的真实访问限制。

## FC2 与翻译复用补充

同一固定提交的 sites/fc2.ts、sites/BaseFc2Crawler.ts 与 scrape/translate/engines/GoogleTranslator.ts 已提取到 mdcz-fc2.mts / mdcz-google.mts。manifest 共记录 12 份实际上游复用来源及 5 个输出模块；identity.ts / translate/shared.ts 只用于阅读理解，未复制实现。

FC2 保留详情选择器、日期、封面与剧照逻辑，保留所有分类标签；不凭空添加“FC2系列”、不把片商推断成发行商，不制造演员。输出规范 FC2-PPV 编号，保留前导零；详情编号不一致拒绝。封面保持 cover，不伪造竖版 poster。没有移植上游登录、Cookie 或文件操作。

Google 翻译保留公共客户端请求方案和分段结果拼接，Zod 数组检查改为原生 Array.isArray，没有新增依赖。固定 translate.googleapis.com HTTPS 请求，单字段 2000 字、响应 512 KiB、20 秒、无跳转；只接受明确同意的标题/简介，原文、译文与翻译来源分开。它不是 Google Cloud API，无服务可用性保证。实际中性短句翻译成功，真实作品文本未用于此次联网验收。

完整工程验收与联网限制以 [C6 交付清单](C6-COMPLETION.md) 为准；样本通过不等同于所有来源在线成功。

2026-11-16 FC2 实测补充：上游 main thumbnail 是小图，页面另提供 og:image；保留上游缩略图和新增页面明确原图，分别标记版本。原图仅接受严格 FC2 数字存储主机，不推导更大图片 URL，不将剧照改作封面；网络不可达时由用户明确选择缩略图预览，不把该结果当原图成功。详情、缩略图收录及离线重启已通过真实 Electron 验收，原图直连/系统模式超时仍保留。
