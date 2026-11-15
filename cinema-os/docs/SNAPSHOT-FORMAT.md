# 只读快照预览

在侧栏打开“只读快照”，同时选择元数据文件与对应图片，核对条目及提示后点击“开始只读预览”。资料集与合成主库分离，只保留于当前窗口内存；刷新或关闭窗口后清除。重新选择的批次只有确认后才替换旧资料，解析失败会保留原预览。

支持 UTF-8 的 NFO（movie、tvshow、episodedetails）和 JSON。JSON 可为单条对象、数组，或以下版本化清单。未知字段完整保留在原始来源记录中；不会信任外部媒体 id 或合并到正式库。

```json
{
  "schemaVersion": 1,
  "items": [{
    "mediaType": "jav",
    "title": "我的资料样本",
    "number": "TEST-001",
    "year": 2025,
    "durationMinutes": 120,
    "poster": "cover.jpg",
    "backdrop": "fanart.jpg",
    "gallery": ["still-01.jpg"],
    "genres": ["示例标签"],
    "cast": [{"name": "示例人物", "aliases": ["别名"], "portrait": "person.jpg"}],
    "maker": "示例片商",
    "label": "示例厂牌",
    "seriesName": "示例系列",
    "releaseDate": "2025-01-01",
    "subtitleInfo": ["中文字幕"],
    "parts": [{"label": "Part 1", "filename": "sample-1.mkv"}]
  }]
}
```

`mediaType` 支持 movie、series、anime、documentary、jav、other。评分为 0–10，时长单位为分钟；缺失年份、时长和评分显示为未提供，不生成推测值。演员可提供 aliases、biography。剧集可提供 `seasons: [{number: 0, episodes: [{number: 1, title: "特别篇", still: "episode.jpg"}]}]`。更多标准字段见 `src/services/snapshots.ts` 的单一输入边界。

排序可选字段 `fileModifiedAt` 为源视频修改时间的 Unix 毫秒数，`fileSizeBytes` 为源视频字节数，均须由 JSON 明确提供；不会用所选 JSON / NFO 文件的时间和大小代替视频属性。分辨率读取 `technical.resolution`，如 `1920 × 1080` 或 `1080x1920`，按短边分为 8K / 4K / 2K / FHD / HD / SD；缺项归入“未知”。文件大小也可读取 `technical.size` 中的 B、KB、MB、GB、TB 或对应二进制单位。各字段缺失时在升降序中均排在末尾，不从视频解码或源目录补读。

图片只接受一起选择的 PNG / JPEG / WebP，以文件名不区分大小写匹配；不会扫描相邻目录、加载网络网址或打开 NFO 引用的路径。重复图片名不自动选取，并提示重新选择。截图或封面应由你自行选择具有使用权的资料。不会读取 `parts.filename` 指向的视频。

每批最多 100 个文件、500 条媒体、64 MB。单个 JSON 最大 5 MB、NFO 最大 1 MB、图片最大 12 MB；不支持 XML DTD / 实体、SVG、数据库、视频、压缩包或整个目录。

预览可搜索、分类、筛选、查看演员、季集、JAV 字段和来源。没有播放、编辑、刮削、文件操作或正式库写入入口。尚未提供跨运行保存、导出、真实视频关联与远程图片下载。
