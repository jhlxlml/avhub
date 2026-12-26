# AVHub 0.2.44

## 沉浸式「客厅大屏模式（10-Foot TV Mode）」

- **纯底部单行焦点大海报流**：顶栏新增电视入口（同时支持 `Ctrl + K` 进入与原生 Electron 真全屏 `F11`），100% 满宽清晰背景大图搭配统一透明玻璃控件，4 秒静置自动隐身 HUD，支持「横版剧照 / 竖版海报」一键切换与悬停 1.2 秒自动轮播动态预览帧。
- **大屏全库直搜与多频道浏览**：内置「**全部片库**」分页筛选/排序、实时搜片（`S` / `/`）、「**我的片单**」（支持大屏一键连播/随机连播）与「**演员**」圆形头像流频道。
- **快捷抽屉与键鼠/游戏手柄全闭环**：支持方向键、`Shift + ←/→` / `PageUp·PageDown` 快进 5 部、`R` 随机挑片及游戏手柄（Gamepad API）盲操；按 `B` 呼出右侧透明玻璃抽屉，无需退出大屏即可空降精彩书签、选集或切换版本，并配有大屏专属 OSD 轻提示。

## 局域网「随身影院 Web App」

- **4 页签移动端影院**：局域网伴侣升级为「**遥控 / 片库 / 演员 / 片单**」完整移动端 Web App，手机或平板扫码配对后可分页逛片库、按演员头像筛选、浏览片单与打开作品详情抽屉（含简介、观影笔记与收藏双向同步）。
- **双模式播放**：支持一键「**推播到电脑 MPV 播放**」，或通过新增 HTTP `Range (206)` 接口在手机/平板浏览器「**本机原画直连播放**」（零重编码）。

## 同片多版本「逐帧卷帘画质对比台」

- **真实解码帧卷帘对比**：在「媒体管理 → 重复与多版本」和「作品详情 → 其他版本」均支持打开逐帧画质对比台，抽取同一时间点的真实解码帧并支持左右拖动卷帘 `⇄`、拖动时间轴或一键跳 `10% / 25% / 50% / 75%` 对比细节；下方并排对照分辨率、编解码、码率、字幕数与体积，可一键将低画质副本送入系统回收站。

## 字幕联动、AI 语义找片、自动归类与大库体检

- **台词速览空降 & AI 译名锁定表**：作品详情页新增可折叠「台词速览与空降」面板，搜词后点击任意一句直接拉起 MPV 空降那一秒；AI 离线字幕翻译新增全局「专有名词 / 人名译名锁定表」（最多 30 条，提示词上限提升至 1500 字），分批翻译长片保持译名统一；全局高光书签画廊新增一键无损剪辑（`ffmpeg -c copy`）。
- **本地 AI 语义找片 & 扫描后自动归类**：`Ctrl + K` 新增「**AI 语义找片**」（由本地 `llama.cpp` 解析自然语言为结构化智能视图筛选，全程离线）；标签管理支持保存多条自定义关键词归类规则，并可开启「每次扫描完成后自动运行」。
- **`.nfo` 导出增强 & 媒体健康巡检**：标准 `.nfo` 导出补充观影笔记（`<outline>` / `<avhub_note>`）、已看状态与多音轨流信息；媒体管理页新增「媒体健康巡检」，自动检出 0 字节/缺轨/无时长异常媒体与失败缩略图并支持一键批量重抽。

## English

- **10-Foot TV Theater Mode**: Added a full-screen living-room theater UI (native Electron fullscreen, full-bleed backdrop with optional hover-preview frame cycling, 4s auto-hide HUD, unified translucent glass controls, single-row focused poster ribbon with landscape/portrait toggle, full-library search/filter/pagination, Playlists & circular Actor avatar channels, quick glass drawer for bookmarks/episodes/versions, keyboard + Gamepad API navigation, and in-TV OSD toast).
- **LAN Mobile Cinema Web App**: Upgraded the LAN Companion into a 4-tab mobile web app (`Remote / Library / Actors / Playlists`) with media detail sheets, favorite sync, PC MPV casting, and direct original-quality HTTP `Range (206)` mobile streaming.
- **Split-Curtain Multi-Version Quality Comparator**: Added an interactive side-by-side frame comparator (accessible from both Duplicates and Detail versions) extracting real decoded frames at matching timestamps with draggable split curtain, spec table, and one-click recycle.
- **Subtitle Jump-to-Line, AI Glossary Lock, AI Semantic Search, Auto-Tag Rules & Health Check**: Added Detail transcript jump-to-second, global 30-term AI subtitle glossary lock, global bookmark lossless clip export, local `llama.cpp` natural-language search parsing in Spotlight (`Ctrl + K`), persistent post-scan auto-tag rules, enhanced Kodi/Emby/Jellyfin `.nfo` export (notes, watched state, audio streams), and a Media Health Check panel for anomalous files and failed thumbnails.
