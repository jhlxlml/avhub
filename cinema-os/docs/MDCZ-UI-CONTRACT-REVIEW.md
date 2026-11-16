# MDCz 固定参考与 Cinema OS UI 契约

> 本文保留 C5 固定参考研究；后续真实复用与逐源状态见 [复用说明](MDCZ-REUSE.md) 和 [当前交付状态](STATUS.md)。

后续 C6 已获授权并复用选定站点代码，见 [MDCZ-REUSE.md](MDCZ-REUSE.md)；以下为此前 C5 的只读契约研究记录。

本次只读审查固定提交 [`e869dc74e44d7e21d5ad5ed33ad9e40e5abed9be`](https://github.com/ShotHeadman/mdcz/tree/e869dc74e44d7e21d5ad5ed33ad9e40e5abed9be)。选定文件的内容哈希见 [MDCZ-REFERENCE.json](MDCZ-REFERENCE.json)。参考文本保存在被忽略的 `build/cinema-os/mdcz-reference-e869dc74/`，没有导入、执行或分发上游实现，没有增加依赖。

这是任务书 P5 的 UI 字段和未来接口研究，不能视为供应商联网验收、整个依赖树审计或代码移植批准。

| 固定提交中的证据 | 对新 UI / 未来适配器的结论 |
| --- | --- |
| [crawler/CrawlerProvider.ts](https://github.com/ShotHeadman/mdcz/blob/e869dc74e44d7e21d5ad5ed33ad9e40e5abed9be/packages/runtime/src/crawler/CrawlerProvider.ts) | 来源注册、网络身份和来源健康状态是不同维度。来源排序不等于站点可用，Cinema OS 当前供应商继续标记“规划”。 |
| [crawler/base/types.ts](https://github.com/ShotHeadman/mdcz/blob/e869dc74e44d7e21d5ad5ed33ad9e40e5abed9be/packages/runtime/src/crawler/base/types.ts) | 请求带番号、站点、选项和取消信号；失败可携带原因、HTTP 状态、重试等待和歧义候选。未来搜索结果应表达失败与歧义，不能按标题近似自动合并。 |
| [packages/shared/types.ts](https://github.com/ShotHeadman/mdcz/blob/e869dc74e44d7e21d5ad5ed33ad9e40e5abed9be/packages/shared/types.ts) | 爬虫字段区分原名、中文译名、演员/别名与人物资料、发行信息、来源图片与成品资源、分段；时长采用秒。Cinema OS 保留相应专属字段，未来在边界转换显示单位，未知资料保持空缺。 |
| [download/DownloadManager.ts](https://github.com/ShotHeadman/mdcz/blob/e869dc74e44d7e21d5ad5ed33ad9e40e5abed9be/packages/runtime/src/scrape/download/DownloadManager.ts)、[assets/types.ts](https://github.com/ShotHeadman/mdcz/blob/e869dc74e44d7e21d5ad5ed33ad9e40e5abed9be/packages/runtime/src/scrape/download/assets/types.ts) | 封面、海报、背景、剧照及预告片有各自的资产处理，下载计划、进度与取消独立。UI 的资源角色不合并为单一 poster；未来下载在受管缓存服务中完成，不放 renderer。 |
| [scrape/nfo.ts](https://github.com/ShotHeadman/mdcz/blob/e869dc74e44d7e21d5ad5ed33ad9e40e5abed9be/packages/runtime/src/scrape/nfo.ts) | NFO 处理包含已有字段、演员和图片表达；Cinema OS 的只读快照保留未知原始资料。未来写出应另定归属、冲突、撤销和确认语义，不能在 UI 匹配确认时顺便覆写原 NFO。 |
| [scrapeService.ts](https://github.com/ShotHeadman/mdcz/blob/e869dc74e44d7e21d5ad5ed33ad9e40e5abed9be/apps/server/src/services/scrapeService.ts) | 运行、历史、暂停、继续与重试有独立服务职责。当前显式 Mock 状态不代表真实队列进度；将来由引擎快照驱动同一 UI。 |
| [packages/shared/index.ts](https://github.com/ShotHeadman/mdcz/blob/e869dc74e44d7e21d5ad5ed33ad9e40e5abed9be/packages/shared/index.ts) | 共享契约有独立导出边界。只参考职责和字段，不把整个 shared 包当作前端必要依赖。 |

## Cinema OS 已有的窄接口

`src/types/catalog.ts` 的 Catalog / Media / Candidate / PreviewTask / MetadataPatch 与 `PreviewCatalog.ts` 覆盖列表、详情、候选、来源、任务 UI、更新预览和人工覆盖。原始来源、采用字段与用户覆盖分开存储，媒体身份与供应商身份分开；JAV 保留自己的联合类型，系列和分集不以单纯标签代替。

未来异步适配需增加取消及错误结果，而不是新增一批当前无人使用的空 HTTP 服务。候选确认后产生元数据变更，不改变库内身份、收藏或播放进度；人工锁定即使是空字符串，也优先保留。图片清单必须保留角色、来源与可用状态，不能将用户原封面上传公共服务。

## 许可证边界

固定提交的 [LICENSE](https://github.com/ShotHeadman/mdcz/blob/e869dc74e44d7e21d5ad5ed33ad9e40e5abed9be/LICENSE) 为 GPLv3 文本；[README](https://github.com/ShotHeadman/mdcz/blob/e869dc74e44d7e21d5ad5ed33ad9e40e5abed9be/README.md) 另有研究交流、公共传播和商业化方面的说明。此处记录这两类材料，不对额外声明与许可证的法律关系作兼容性结论。由于没有移植实现，不存在本次新增上游运行依赖；C6 前仍需审查拟复用文件、具体依赖、署名与对应源码义务，并逐一验证供应商可用性。
