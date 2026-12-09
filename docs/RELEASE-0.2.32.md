# AVHub 0.2.32

## 便携包全链路瘦身（零功能与性能折损）

- **Electron 语言包与 `app.asar` 精简**：
  - 仅打包 `zh-CN / zh-TW / en-US` 三份 Chromium 语言包，移除 51 份未使用的外语 `.pak` 文件。
  - 从正式便携包 `app.asar` 中排除仅用于浏览器预览测试的 4.18 MB PNG/SVG 场景图，以及 `node_modules` 内的 `*.map`、`*.d.ts`、文档与测试目录（完整保留许可证与运行时依赖）。
- **PyInstaller 后端瘦身与最高压缩**：
  - 保留 `httptools` 维持最高 HTTP/1.1 解析性能，精准排除后端零引用的 `watchfiles / websockets / yaml / dotenv / colorama` 及 `tkinter / unittest / pydoc / setuptools / pip / wheel` 等冗余标准库与构建模块。
  - 单文件便携版开启 `electron-builder` 最高压缩（`compression: "maximum"`），目录便携版 ZIP 压缩等级提升至 `9`，Electron 与刮削引擎编译开启去注释（`removeComments`）。

## 新功能与体验增强

- **MKV / MP4 内嵌章节自动读取与一键跳播**：详情页新增只读 `ffprobe` 章节解析（`GET /api/media/{id}/chapters`），在书签区自动展示视频内嵌章节胶囊，点击即可让 MPV 直接从对应章节起播（不改动原视频、零转码）。
- **片库统计「近 6 个月观影足迹」**：在媒体管理 → 片库统计中新增按月观影部数与观影时长可视化进度条卡片，直观呈现近期观影节奏。

## English

- **Portable Package Slimming (Zero Feature or Performance Loss)**: restricted Electron locales to `zh-CN`, `zh-TW`, and `en-US` (dropping 51 unused `.pak` packs), excluded 4.18 MB of preview-only artwork and `node_modules` docs/tests/maps/types from `app.asar`, excluded unused PyInstaller stdlib and extras (`watchfiles`, `websockets`, `yaml`, `dotenv`, `colorama`, `tkinter`, `unittest`, etc.) while keeping `httptools`, enabled `compression: "maximum"` and ZIP level 9, and stripped build comments in Electron/scraper JS outputs.
- **Embedded MKV/MP4 Chapter Jump**: added read-only `GET /api/media/{id}/chapters` powered by `ffprobe` and rendered clickable chapter chips inside Detail's Bookmarks card for direct MPV timestamp playback.
- **6-Month Watch Activity Stats**: added monthly watch counts and watched hours to `/api/library/stats` with a visual activity bar card in Management → Library Stats.
