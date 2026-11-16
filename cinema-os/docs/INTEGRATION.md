# 元数据与未来集成契约

> 本文是 C5 时期接口研究与未来接线设计，不是当前能力清单。C6 已获授权并实现独立引擎，当前逐源状态见 [当前交付状态](STATUS.md)；下文“本轮未复制/未实现”保留其历史语境。C7 尚未获完整整合授权。

后续 C6 已获授权，选定的 MDCz JavBus / JavDB 解析代码已复用，详见 [MDCZ-REUSE.md](MDCZ-REUSE.md)；本文及 [MDCz UI 契约核查](MDCZ-UI-CONTRACT-REVIEW.md) 保留为 C5 历史研究记录，不代表当前来源实现状态。

## 本轮实际实现

`Catalog` 是 renderer 内部的窄数据边界，当前由 `createPreviewCatalog` 提供：列表、按稳定 ID 查询详情、预设候选搜索、规划来源列表、更新预览、应用、人工编辑，以及预览用的缺失索引移除、新身份和快照恢复。没有创建空 HTTP API、后端服务或直接读取正式数据库。

`Media` 通过 `mediaType` 区分 JAV、剧集 / 动漫、电影 / 纪录片 / 其他。JAV 专用字段没有塞入通用电影的自由标签；剧集拥有独立的季 / 单集。预览 id 为合成字符串，不与 AVHub 的整数媒体 ID 混用。真正适配时必须建立明确的身份映射，不能通过标题相近、番号相同或文件名相同擅自合并原媒体 ID。

`sourceRecords.raw` 保存来源原始值，`sourceRecords.fields` 保存该来源的标准字段，`manualEdits` 保存人工值，`fieldSources` 保存最终字段来源。来源候选的 `externalId` / `identity` 与库内 `mediaId` 分离。应用合成刮削时跳过人工覆盖字段，保持收藏、进度与媒体 ID 不变。多来源差异没有被隐藏成一个“自动正确”结果。

## 研究来源与限制

2026-11-14 通过公开网页只读查看，不下载或移植 MDCz：

- [MDCz README](https://github.com/ShotHeadman/mdcz)：功能边界、数据源、演员别名、分段文件与额外使用声明。
- [crawler 目录](https://github.com/ShotHeadman/mdcz/tree/main/packages/runtime/src/crawler)：provider / registry / connectivity 等模块边界。
- [scrape 目录](https://github.com/ShotHeadman/mdcz/tree/main/packages/runtime/src/scrape)：下载、人物图片、pipeline、翻译与输出职责。
- [nfo.ts](https://github.com/ShotHeadman/mdcz/blob/main/packages/runtime/src/scrape/nfo.ts)：独立 NFO 字段及来源图片、场景图片保留。其 NFO 生成与磁盘写入不能放入 UI renderer。
- [scrapeService.ts](https://github.com/ShotHeadman/mdcz/blob/main/apps/server/src/services/scrapeService.ts)：任务运行 / 历史、暂停 / 继续 / 重试和发布结果边界。
- [shared](https://github.com/ShotHeadman/mdcz/tree/main/packages/shared)、[download](https://github.com/ShotHeadman/mdcz/tree/main/packages/runtime/src/scrape/download)：网页未稳定返回完整内容；尚未完成固定提交的逐文件审计，不声称完整源码或站点兼容性审查已通过。

这些网页可能来自不同抓取时间，没有作为固定版本移植依据。后续 C6 必须选定提交，审查实际代码、站点可用性、字段和错误语义。

## 用户明确选择的只读资料

独立 UI 已实现 NFO / JSON / 图片文件选择和内存资料预览，见 [快照格式](SNAPSHOT-FORMAT.md)。这不读取正式库、不扫描目录、不调用刮削引擎，也不承担未来写出或正式身份映射职责。

## C6：需后续授权的独立刮削

1. 在独立应用拥有的数据目录中建立来源适配器，逐一验证 DMM、FC2、JavBus、JavDB、MGStage、AVBase 等站点和 TMDB，不将本轮的规划徽标改写为已接入。
2. 检索输入需要媒体类型、番号 / 外部 ID 和来源；候选保留来源 ID、匹配理由、完整字段、图片清单和检索错误。搜索结果不得自动合并库内身份。
3. 将每字段选择和人工覆盖锁定形成更新预览。确认时复核当前目录版本与候选身份，再生成独立的元数据 revision；原始来源记录始终保留。
4. 任务状态及错误需要有类型的快照：taskId、itemId、state、progress、reason、可重试性、取消状态、有限日志。UI 当前只模拟这些状态；真实任务推进必须由引擎报告。
5. 图片必须进入拥有归属标记的缓存，校验源变更、容量 / 剩余空间、取消与活跃读取。翻译与 NFO 写出单独授权，默认不写源目录。
6. 用户选择的 NFO / JSON 导入只读读取已选择文件，验证大小和 schema，禁用 XML 外部实体，保留未知来源字段，不扫描父目录、不读取正式 DB。

上述是接口与交互设计，没有额外实现空网络端点。

## C7：需再次授权的正式 AVHub 整合

- 通过受信桌面桥接与后端适配 Catalog，不让 UI 读取 SQLite。先做只读适配与媒体身份映射，再逐项接线个人状态、片单、目录、扫描、封面与备份。
- 保留现有预检 token、权限撤销、busy 状态、源文件身份、回收记录精确匹配及恢复冲突语义。不将“确认来源未变”与“新视频身份”混为一谈。
- 播放器以现有会话 / 引擎契约连接。MPV 独立 HWND 的控制台留在 React，不能假设 DOM 可以覆盖其原生画面；D3D11 surface 需要显式 attach / detach、generation、退出与色彩保真验证。
- 不允许自动有损兼容。视频与音频原质量、位深、色域和 HDR 保持现有政策；兼容转换必须单独说明损失并明确确认。
- 正式整合前提出数据库迁移 / 回滚与逐功能桌面回归方案，不能在本轮预览中提前迁移。

## 许可证与依赖

AVHub 根 LICENSE 为 GPLv3；MDCz 公共页面标为 GPLv3，README 另有研究 / 交流、传播及商业化方面的使用声明。尚未作法律兼容性结论，不把额外声明视为已解决问题。本轮未复制 MDCz 实现或资源。

没有添加第三方依赖或改变包管理方案；使用根 lock 已有的 React、ReactDOM、TypeScript、Vite、Electron、Lucide 和 Playwright。预览代码和原创 SVG 随仓库许可证；所用依赖仍保留各自许可。任何未来复用都需记录具体提交、文件、修改、署名、对应源码、依赖许可证和分发义务；真实代码移植前完成审查。
