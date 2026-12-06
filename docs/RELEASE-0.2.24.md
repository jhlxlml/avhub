# AVHub 0.2.24

## 新功能

- **多时间点候选帧选封面**：详情页「更多操作 → 选帧设为封面」并行抽取视频 8 个时间点候选帧，并支持自定义时间点滑块精准截帧一键设为封面（严格只读原视频，仅写入应用自有封面缓存）。
- **详情页外挂与内嵌字幕管理**：在详情页「媒体文件」页签可视化展示同目录匹配的外挂字幕（`.srt / .ass / .vtt`）及内嵌字幕轨，支持一键设为默认字幕或默认关闭，启动独立 MPV 时自动加载。
- **重复与多版本视频发现**：在「媒体管理 → 重复与多版本」按相同番号、相同文件大小与时长、同名同片长三类规则只读检测重复/多清晰度视频，自动标出推荐保留的高画质版并估算可释放空间。
- **媒体库统计与观影足迹（Library Insights）**：在「媒体管理 → 片库统计」展示总片数、总片长、媒体总占用、观影完成率、画质分布占比条、热门标签与最多作品演员排行，点击任意标签或演员可直达对应筛选结果。
- **影片时间点书签 / 精彩片段（Moments）**：详情页支持为任意视频添加带时间点与备注的精彩片段书签（支持一键填入当前播放进度），点击书签直接让独立 MPV 从该精确秒数起播。
- **保存组合筛选为智能视图**：媒体库任意组合筛选与搜索条件可一键保存为持久化「智能视图」胶囊，点击即可还原完整分类、筛选与排序状态。
- **随机一部（手气不错 / Shuffle）**：媒体库工具栏支持按当前筛选条件跨分页真随机抽选一部影片，全局 `Ctrl+K` 指令面板亦新增「随机挑选一部影片」。
- **媒体库键盘流浏览 & 详情页本地剧照上传**：海报墙支持方向键 `↑↓←→` 跨行列移动焦点、`Enter` 打开详情、`Space` 直接播放；详情页「影像画廊」新增「添加本地剧照」批量上传。
- **刮削中心批量提速**：任务中心高置信度一键收录现覆盖电影/剧集/动漫；「独立目录」新增「一键绑定未关联资料」，按精确番号或精确标题自动批量关联媒体库并同步封面/剧照/演员头像。

## 改进与修复

- **媒体库单行紧凑工具栏**：将「筛选」「批量整理」优化为纯图标按钮（保留右侧 `8K 4K 2K FHD HD SD` 分辨率横条），合并状态统计与已选条件栏，统一浅色模式控件表面与边框层级。
- **检查更新修复与更新弹窗**：修复前端更新状态字段解析问题，检测到 GitHub 新版本时弹出包含安装包清单与更新日志的弹窗。
- **后端统计与重复检测 SQL 修复**：补齐 `media_catalog_meta` 关联查询并新增对应自动化单元测试。

## English

- **Multi-timestamp Cover Frame Picker**: extract 8 evenly spaced candidate frames plus custom timestamp seek capture in Detail to set covers cleanly without touching original video files.
- **Subtitle Track Viewer & Default Selector**: view matched external sidecar subtitles (`.srt/.ass/.vtt`) and embedded subtitle tracks in Detail and save per-video default subtitle preferences for independent MPV.
- **Duplicate & Multi-Version Detector**: read-only detection in Management grouped by normalized catalog number, identical size/duration, or matching title/duration, highlighting the highest-quality copy to keep.
- **Library Insights Dashboard**: view total videos, runtime, storage footprint, completion rate, resolution distribution bar, and clickable top tags/actors in Management.
- **Timestamped Video Bookmarks (Moments)**: save per-video timestamped bookmarks in SQLite and click any bookmark to launch independent MPV directly at that exact second.
- **Persistent Smart Filter Views & Shuffle**: save active Library filter combinations as reusable smart view pills, and pick a random matching video from the Library toolbar or `Ctrl+K` palette.
- **Keyboard Grid Navigation & Local Gallery Upload**: navigate Library posters with arrow keys (`Enter` to open, `Space` to play) and upload local gallery images directly in Detail.
- **Scraper Batch Speedups & UI/Update Polish**: expanded high-confidence matching to movies/series/anime, added one-click batch binding for unbound catalog records, compacted the Library toolbar into a single row, and fixed the release update checker modal.
