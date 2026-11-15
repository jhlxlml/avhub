# MDCz 来源解析复用

2026-11-15，用户明确要求优先复用 MDCz，避免重复实现。JavBus / JavDB 详情字段解析、标签查找、日期和文本辅助、JavBus 验证页识别已从 [ShotHeadman/mdcz 固定提交 e869dc74](https://github.com/ShotHeadman/mdcz/tree/e869dc74e44d7e21d5ad5ed33ad9e40e5abed9be) 提取并适配到 `engine/mdcz-pages.mts`。这是真实代码复用，取代此前仅参考契约的状态。

## 来源与许可

- 上游 LICENSE 为 GPLv3，副本保留在 `vendor/mdcz/LICENSE`；AVHub 根 LICENSE 同为 GPLv3。复用文件顶部保留来源、提交和 SPDX 标记，不作为 AVHub 独立原创实现。
- 六份逐文件审查原文的 SHA-256 见 `vendor/mdcz/manifest.json`，精确提交可取回对应源码。借用范围为两站 `parseDetailPage`、JavBus `buildPosterUrl` / 页面分类、标签父节点提取、URL/文本/日期辅助；没有导入整个 MDCz 项目。
- 上游 README 另有研究交流、传播及商业化使用说明，仍保留该事实；本次是本地开发与验证，未对额外声明作法律效力判断，也未打包或发布。正式分发时需保留上游许可、修改说明、对应源码及依赖许可。
- 新增固定依赖 Cheerio 1.2.0（MIT），仅在主进程解析 HTML，不执行页面脚本或加载其中资源。锁文件内运行依赖的许可标识为 MIT、BSD-2-Clause 或 ISC。没有引入 MDCz 的数据库、Sharp、Impit 或文件整理模块。

## 有意保留的接入边界与修改

1. 从类的 protected 方法提取为普通函数，移除 MDCz 路径别名、上下文和枚举依赖；原解析布局及选择器保留，便于逐次对照升级。
2. 搜索和任务调度由 AVHub 的 `jav-web.mts` / `ScraperEngine` 承接。上游按番号匹配并选择单作品；本应用展示最多 12 个独立页面候选供人工审阅，同号多作品不自动合并，搜索命中不代表身份核对通过。
3. JavBus 缺失发行商时不再用片商猜测；JavDB 保留演员栏全部演职员，避免上游优先女演员策略丢失其他演员。无资料不制造简介、时长、别名或译名；评分未确认量表时保留 null。
4. 原始解析结果保存在来源 raw；推导出的 poster URL 不进入可下载资产。只采用页面明确给出的完整 cover 和最多 12 张 gallery；不裁切封面，不自动下载预告片或视频。
5. 所有页面和详情地址限定为 `www.javbus.com` / `javdb.com` HTTPS。响应上限 4 MiB、超时 20 秒；不自动跟随跳转。JavBus 验证页、JavDB 登录/地区/IP 限制、通用挑战及 429 会明确失败，不自动重试或绕过。没有新增 Cookie 导入或登录窗口。
6. 图片限定既有 DMM 主机以及 `c0.jdbstatic.com`、`pics.javbus.com`、`www.javbus.com`，复用现有受管缓存。JavBus 官方图片附来源 Referer；未识别主机不下载，不扩展任意远程 URL 权限。
7. 本轮优先普通 JAV，FC2 仍明确阻止在线请求；DMM 内容 ID 不误发到这两个站点。未移植上游自动编号合并或源文件重命名/整理逻辑。

## 当前验收

20 项引擎测试通过，新增的四项覆盖两站解析、同号歧义、完整演员保留、缺省字段、访问验证、结构变化、错误路由和地址边界。全部页面样本为虚构协议数据。真实 Electron 验证 JavDB 默认来源、搜索、详情加载及人工确认门槛，站点响应使用显式虚构 fixture，不冒充线上数据。

同日对实际公开页面做只读探测：JavBus 返回验证跳转，适配器明确报告受限；JavDB 返回 2 个搜索候选，第一候选详情解析到标题、编号、演员、日期、片商、厂牌和评分，并取得 13 项图片 URL 清单。探测使用合成编号，**未验证该候选与查询的身份一致**，不收录资料，也没有下载任何图片/视频。报告在 `build/cinema-os/jav-source-probe/adapter-report.json`，摘要同步到 C6 验收记录。

因此 JavDB 已有当前环境下的真实页面解析证据；JavBus 只有结构样本和限制反馈证据。两者都不能宣称所有作品、地区、账号及图片下载已验证。后续优先基于 MDCz 更新补齐来源能力，再对用户实际作品逐项核对，不重复编写已可复用的解析器。
