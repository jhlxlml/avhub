# AVHub 0.2.39

## JavBus 刮削稳定性修复

- **JavBus 年龄验证与重定向修复**：放开 JavBus 站点重定向与镜像域名白名单，优先直连 `/{番号}` 详情页，自动合并内置浏览器已通过年龄/人机验证的会话 Cookie 与导航请求头，并优先基于实际影片内容判定页面有效性，彻底解决检查连接正常却误报「重定向被取消」或「要求年龄验证」的问题。

## 详情页与媒体库效率升级

- **详情页拖拽挂载外挂字幕**：在作品详情页直接拖入 `.srt` / `.ass` / `.ssa` / `.vtt` 文件即可自动上传到私有字幕目录并设为默认字幕，无需改动原视频文件。
- **选帧器秒级步进 & 同目录相关推荐兜底**：选帧设为封面弹窗新增 `-5s / -1s / +1s / +5s` 按钮及键盘 `← / →`（`Shift` 为 ±5 秒）微调；详情页底部「更多相关作品」扩展至 8 部，并为未刮削的本地视频补充同目录兜底召回。
- **文件体积区间 & HDR 筛选**：媒体库筛选抽屉新增「文件体积」（`< 1 GB` / `1–4 GB` / `4–10 GB` / `≥ 10 GB`）与「色彩动态范围（仅 HDR）」筛选，无需重扫即可直接使用，并支持保存为智能视图。
- **智能视图侧栏固定 & 内置高频预设**：已保存的智能视图支持一键固定到左侧导航栏「智能视图」分组，任意页面点击直达；筛选抽屉新增 `4K HDR`、`5 星精选`、`大片 4–10GB` 内置快捷预设。

## MPV 独立播放器实时操控升级

- **章节与书签可视化速跳清单（`Shift + M`）**：播放窗口内按下 `Shift + M` 呼出合并的内嵌章节与书签清单，自动按时间轴排序、高亮当前播放片段，单击任意条目即可精确跳转并支持分页浏览。
- **画面对比度 / 亮度 / 饱和度实时微调（`1–6`）**：新增无损渲染快捷键 `1/2`（对比度）、`3/4`（亮度）、`5/6`（饱和度），带实时 OSD 数值提示，并可随时通过 `Ctrl + 0` 一键还原全部画面参数。

## English

- **JavBus Scraper Fix**: Fixed JavBus redirect handling, direct `/{CODE}` detail lookup, content-first page classification, and merged verified in-app session cookies & navigation headers in Electron's network bridge, resolving false "Redirect was cancelled" and "Age Verification" errors.
- **Detail & Library Workflow Upgrades**: Added drag-and-drop `.srt/.ass/.ssa/.vtt` subtitle attachment on Detail pages (auto-set as default without modifying source videos), second-level stepping (`±1s / ±5s` & arrow keys) in the cover frame picker, same-directory fallback for the 8-item "More Related Works" section, Library file-size band (`<1GB / 1–4GB / 4–10GB / ≥10GB`) and HDR-only filters, and sidebar-pinnable Smart Views with new built-in presets (`4K HDR`, `5-Star`, `Large 4–10GB`).
- **MPV Chapters/Bookmarks Overlay & Picture EQ Hotkeys**: Added `Shift + M` interactive chapters & bookmarks jump list overlay (merged timeline, active highlight, click-to-seek, pagination) and lossless render-time picture adjustment hotkeys (`1/2` contrast, `3/4` brightness, `5/6` saturation, reset via `Ctrl + 0`).
