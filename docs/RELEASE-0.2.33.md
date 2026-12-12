# AVHub 0.2.33

## MPV 播放稳定性与架构修复

- **稀疏关键帧片源防大段乱跳（保持原画无损）**：
  - 当快速关键帧跳播落点偏离用户目标超过 `25` 秒（例如部分 MP4 关键帧间隔长达十几分钟）时，自动回退 `absolute+exact` 精确落到目标秒数，并在本片后续所有前进/后退与进度条点击中自动使用精确跳播；切到下一部正常片源后自动恢复极速关键帧跳播。
  - 修复 Lua 控制栏脚本 `show_toast` 声明顺序问题，避免稀疏关键帧首次降级提示时触发 Lua 错误导致进度条与控制栏消失；新增真实 MPV 运行时冒烟测试（`electron/test/independent-lua-smoke.mjs`）并纳入 CI 自动校验。
- **同窗口切片与 OSD 体验统一**：
  - 同影片在 MPV 已打开时从详情页点击书签或章节改为原位直接 `seek`，不再 `stop` 后重载文件。
  - 切换下一部视频（`switchMedia`）时自动重置上一部视频的 A-B 循环（`ab-loop-a/b`）、画面旋转/缩放/平移与字幕偏移，并重置 `MpvSeekEvidence` 与稀疏关键帧标记，杜绝跨片状态泄漏。
  - 统一通过自绘主题胶囊 Toast（`avhub_ui`）呈现切集、书签、切轨、置顶、A-B 循环与倍速提示，不再遮挡左上角标题栏；MPV 设置面板内切换跳播模式同步持久化保存。

## 批量整理与刮削提效

- **批量编辑能力扩展**：批量整理弹窗新增「分类归属（电影/剧集/动漫/纪录片/JAV/其他）、片商、厂牌、发行年份」批量更新，并修复仅修改上述字段时触发 422 校验拦截的问题。
- **刮削多源互补合并**：批量检索新增默认开启的「跳过已有完整资料」开关；候选审阅弹窗新增一键「仅勾选缺失字段 / 全选可用字段」，独立资料详情页缺中文/简介时提供一键「补全中文/简介」。
- **文档与测试同步**：更新中英文 README 当前特性与快捷键说明，补齐批量归类、章节接口与真实 MPV Lua 冒烟回归测试。

## English

- **MPV Seek Stability & Architecture Fixes (Lossless Original Quality)**: added automatic `absolute+exact` fallback when keyframe seek drifts > 25s on ultra-sparse-keyframe videos (resetting per file); fixed Lua `show_toast` declaration order that could hide OSD controls after sparse-keyframe fallback; added a real MPV runtime Lua smoke test (`electron/test/independent-lua-smoke.mjs`) to CI; added in-place seek for same-media bookmark/chapter jumps; reset `ab-loop`, rotation/zoom/pan, `sub-delay`, and `MpvSeekEvidence` on `switchMedia`; unified themed OSD toasts and persisted in-player `mpvSeekPolicy` toggles.
- **Batch Curation & Multi-Source Scraping**: added bulk editing for category, maker, label, and year (fixing catalog-only batch 422 validation), added "skip already complete" filtering to batch scrape, added one-click "Select Missing Fields" and "Fill Chinese/Overview" helpers in Scraper Workspace, and synced bilingual READMEs.
