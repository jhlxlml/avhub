# AVHub 0.2.47

## 高清剧照故事板总览图、高光书签墙与台词搜片升级

- **高清「剧照故事板总览图（Contact Sheet）」生成器**：在作品详情页「影像画廊」新增离线 Canvas 故事板生成器，支持 **3×3（9 帧） / 4×4（16 帧）** 真实解码抽帧排版，顶部自动附带片名、规格、时长与文件体积，每格左下角标注精准时间戳；支持一键**导出高清 PNG**、**直接存入作品画廊**、**点击任意帧空降 MPV 播放**与**设为作品封面**。
- **桌面端「高光书签墙（Highlights Wall）」& 跨片无损串烧**：顶部「影院工具箱」与 `Ctrl+K` 新增统一深浅主题的跨片高光书签墙，支持按片名 / 备注 / 标签检索、展示真实抽帧缩略图、单点 MPV 空降该秒，以及**勾选多个跨片书签一键无损串烧连播**。
- **「全库台词搜片」一键存书签 & 键盘直跳**：命中对白后可直接点「**★ 存书签**」自动保存秒数与台词文本，新增本地持久化最近搜索胶囊，支持 `↑ / ↓ / Enter` 键盘极速空降播放。

## 手机伴侣 3.5 & 播放条悬停帧预览

- **沙发打字控大屏 + 手机随手写观影笔记**：手机伴侣「客厅大屏遥控」面板新增关键词输入框与「🔍 搜片」按钮，可直接推送关键词唤醒并驱动电脑端客厅大屏搜片；手机作品详情抽屉新增「**📝 随手写观影笔记**」编辑与保存功能，实时同步写入电脑端数据库。
- **底部播放条悬停真实帧预览 & 番剧 90s 预设**：鼠标悬停底部 `playback-dock` 进度条即可实时预览该时间点真实解码缩略图与时间刻度；剧集片头/片尾跳过设置新增一键「**90s 标准**」预设。

## 批量离线 AI 字幕入队、双语 ASS 样式同步与空间治理闭环

- **片库多选「批量离线 AI 字幕」可视化配置弹窗**：在片库浮动批量操作栏新增「**AI 字幕**」直达入口并接管无字幕页一键补全；入队前可直观确认/调整源语言、本地 Whisper 模型、自动翻译引擎（本地 llama.cpp / Google）、目标语言与双语 ASS 样式，实时展示入队进度并一键跳转「后台任务中心」。
- **双语 ASS 样式实时同步 & 缺外挂字幕直达过滤**：双语 `.ass` 字幕生成自动同步设置中的字幕颜色与字号偏好；「资料完整度体检」新增「**缺外挂字幕**」统计，点击直接套用无字幕智能视图跳转片库。
- **已看大文件瘦身视图 & 缓存治理扩展**：空间占用排行新增一键「**已看·未收藏 ≥4GB**」瘦身快筛并统计可释放空间（移入 Windows 系统回收站严格遵循目录权限）；预览缓存治理扩展统计导出临时文件与托管字幕占用，同时加固 Electron 启动/退出冒烟测试竞态。

## English

- **HD Contact Sheet Generator, Highlights Wall & Subtitle Search Enhancements**: Added a local Canvas 3×3 / 4×4 Contact Sheet generator in Detail Gallery (with PNG export, save-to-gallery, click-to-jump MPV playback, and set-as-cover); added a unified desktop **Highlights Wall** in the Topbar Toolbox with real bookmark thumbnails and multi-film lossless reel playback; enhanced Subtitle Search with one-click **Save as Bookmark**, recent search chips, and `↑ / ↓ / Enter` keyboard navigation.
- **LAN Companion 3.5 & Playback Dock Frame Preview**: Added remote TV search text push (`POST /companion/api/tv-remote` with `action: "search"`) and inline mobile viewing-note editing (`POST /companion/api/media/:id/note`); added real decoded-frame hover preview on the bottom playback dock scrubber and a 90s anime intro/outro skip preset.
- **Batch AI Subtitle Queue Modal, Bilingual ASS Style Sync & Space Governance**: Added a configurable `BatchAiSubtitleModal` directly in the Library bulk bar (filtering offline files and exposing language/model/translation/ASS options); synced `subtitleAppearance` into bilingual ASS rendering; added a **Watched · Unfavorited ≥ 4 GB** slim-down filter in Space Governance, direct no-subtitle library jump from Library Insights, extended preview cache accounting, and hardened Electron smoke test exit timing.
