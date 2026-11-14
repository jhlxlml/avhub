# AVHub v0.2.17：Codex 可执行架构优化与质量收口任务书

> 审计参照：2026-10-30，`https://github.com/jhlxlml/avhub`，`main` = `9e734f3a7a228e9af1516fdcbeb14174d5ea29ac`。Codex 开始时必须重新核对本地 HEAD，不得假定它未发生变化。  
> 依据：此前《AVHub 播放架构改造实施规范 v1.0》（M0–M5）以及本次 GitHub 源码、npm 锁文件、CI 日志审计。  
> 任务目标：**修复 CI 安全失败、降低播放器控制耦合、补齐回退与会话状态验收、验证打包可复现性，不改变现有 UI，不整合 Cinema OS。**

## 0. 给 Codex 的执行总指令

你是 AVHub 项目维护工程师与 Windows Electron 原生播放器架构审计员。本任务不只是生成方案：在当前仓库**实际修改源码、运行可执行测试、记录失败并交付变更**。按 P0 → P1 → P2 顺序分小批实施；每一阶段先写一份简短计划，再执行，最后写测试证据。若项目实际代码/测试与本文不一致，以当下仓库和实际运行输出为准并解释差异。**不得把未运行测试、跳过项、旧版本记录和以前的成功报告标为当前版本 PASS。**

### 严格禁止

1. 不引入/不整合 Cinema OS；不重做 UI、主题、导航布局；仅允许现有设置和诊断区域所需的最小功能修改。
2. 不推倒 React + Electron + FastAPI + FFmpeg；不删 Chromium HTML5/Hls.js、MPV 独立窗口、已有 HWND 内嵌（若仍在）、或 D3D11 Render API 内嵌。
3. 不降低画质、位深、分辨率或改变 HDR 元数据，不静默转码，不以未经验证的纹理/像素格式退化来“修复”播放。
4. 不删除/覆盖用户媒体文件、缓存以外的数据、观看进度、媒体库/播放列表、用户配置；不改写现有偏好语义。所有媒体文件只读。
5. 不使用 `git reset --hard`、`git clean -fdx`、覆盖未提交修改；不擅自新建 tag、提交/推送、上传或覆盖 GitHub Release，不擅自提升版本号。
6. 不关闭/弱化 `npm audit`、GitHub Actions 检查、Electron sandbox/contextIsolation、原生依赖 SHA-256 校验和许可材料验证；不使用 `npm audit fix --force` 作为自动修复。
7. 不拿 HTML5 单测替代真实 Electron、Windows D3D11、打包可执行文件验收；不拿旧的 v0.2.16 本地验收推断 v0.2.17 当前发布包通过。

### 本次确认的仓库现状（必须重新核实）

- `package.json` 为 `0.2.17`；最新 GitHub Actions 两次失败于 `npm audit --audit-level=moderate`。
- 锁文件锁定 `fast-uri@3.1.8`、`undici@7.29.1`、`node-gyp/node_modules/undici@6.28.1`，日志报 1 moderate / 1 high；必须依据当前 `npm audit` 实际输出重新确认修复版本和依赖路径，不凭过时建议固定版本。
- `frontend/src/playback/` 包含 `PlaybackController.ts`、`Html5Engine.ts`、`MpvEngine.ts`、`EngineSelector.ts`、`renderDesktop.ts`，但 `frontend/src/Player.tsx` 顶层仍选择 `ChromiumPlayerWithMemory` vs `NativePlayerLaunch`；后者与 Render API 有单独控制逻辑。
- `EngineSelector.ts` 的 `auto` 类型尚不代表自动 MPV 策略已正式实现；当前仅支持显式局部试验条件。
- `electron/src/renderPlayer.ts`、`electron/native/render/*.cs`、`electron/src/preload.ts`、`electron/src/main.ts` 已实现原生宿主、受限 IPC 和 WebGPU 画面桥。
- `app/indexed_remux.py`、`app/remux_scheduler.py`、`app/playback.py` 已有按需 Remux 与缓存，不要重建同一套系统。
- `electron/desktop-release.builder.cjs` 和 `scripts/prepare-desktop-release-inputs.py` 使用哈希绑定的本地构建输入；干净克隆 `npm ci` 并不能独立完整构建双 MPV 正式包。

## P0 — 阶段 A：修复安全依赖与 Windows CI（最高优先级，须先通过）

**目标：**不绕过检查、不引入不兼容依赖升级的前提下，消除导致当前提交 CI 失败的已知可修复依赖告警；得到可重复的 Windows 构建/回归结论。

### A1. 取证与最小依赖修复

在仓库根目录 PowerShell 运行并保存原始退出码：

```powershell
git status --short
git log -1 --format="%H %ci %s"
node --version
npm --version
New-Item -ItemType Directory -Force build\codex-optimization | Out-Null
npm ci
npm audit --json | Out-File -Encoding utf8 build\codex-optimization\npm-audit-before.json
npm explain fast-uri
npm explain undici
```

注意 `npm audit --json` 出现漏洞时返回非零；记录该退出码而不是把它当作 PowerShell 失败就停止取证。先诊断直接与传递依赖；优先最小安全兼容升级并更新 `package-lock.json`。如有条件且解析结果可控，可先试 `npm audit fix`，但必须审查 diff，排除无关升级。如果需要 `overrides`，逐项注明上游依赖约束、运行时风险和退出条件。**不要盲目升级 Electron、React、Node 或大量 `latest` 依赖。**

### A2. 修复后验证

```powershell
npm ci
npm audit --audit-level=moderate
npm run build
npm run build:electron
node --test electron/test/playback-engine.test.mjs
node --test electron/test/mpv-engine.test.mjs
node --test electron/test/native-recovery.test.mjs
npm run test:backend
```

随后根据 `.github/workflows/windows.yml` 执行其关联完整回归，确认最新 GitHub Actions 由红变绿；必要时提供让用户自行触发 workflow 的操作说明，但未经批准不能推送或主动触发发布。额外分析 `fast-uri`、`undici` 是否实际运行于产品进程，将“依赖漏洞”与“可利用路径”分别记录。若本地环境无 Windows 图形/FFmpeg/原生依赖，应以 `SKIP` 标识相应项并提交补测指令，不得写 PASS。

**退出条件 A：** `npm ci` 与 `npm audit --audit-level=moderate` 退出码为 0；前端/Electron 构建和可运行的相关测试通过；Windows CI 也应完成全流程绿灯后才能宣布“发布门禁已恢复”。若受阻，不得推进发布准备。

## P1 — 阶段 B：播放会话统一协调层（先抽象、后迁移）

**目标：**减少引擎切换/退出/进度恢复多处重复，但保留三种体验和旧代码可回滚。此阶段不得为了“统一”而影响现有 MPV 画面叠层、原生控制栏或生命周期。

### B1. 先画出真实流程图并写迁移报告

审查这些真实文件（路径若变动则以最新路径为准）：

- `frontend/src/Player.tsx`
- `frontend/src/NativePlayerLaunch.tsx`
- `frontend/src/playback/PlaybackController.ts`
- `frontend/src/playback/Html5Engine.ts`
- `frontend/src/playback/MpvEngine.ts`
- `frontend/src/playback/EngineSelector.ts`
- `frontend/src/playback/renderDesktop.ts`
- `frontend/src/playback/nativeRecovery.ts`
- `electron/src/renderPlayer.ts`, `electron/src/nativePlayer.ts`, `electron/src/preload.ts`, `electron/src/main.ts`
- `app/media_playback_state.py`、`app/native_playback.py` 与现有前端进度/字幕记忆文件。

标明至少 3 条路径：Chromium/Hls.js、MPV 独立窗口、libmpv/D3D11 Render API 内嵌；区分“控制器”与“主进程拥有的原生资源”；生成 `docs/playback-refactor/69-architecture-optimization-baseline.md`。

### B2. 增量增加 `PlaybackSessionCoordinator`

建议新建 `frontend/src/playback/PlaybackSessionCoordinator.ts`（允许根据实际架构改名），只承担上层的**跨引擎编排**：

- 一次只能有一个当前媒体会话：`sessionId + generation + mediaId + engineKind`。
- 统一不可变快照：位置（秒）、暂停/播放意图、音量、静音、倍速、字幕/音轨源身份、字幕延迟、错误类型及来源。
- `switchEngine(target)` / `recover(failure)` / `close()` 返回可等待 Promise；保留旧状态直到新会话真实准备成功，或安全恢复原会话。
- `load/seek/switch/close` 并发严格有序；新一代媒体禁止旧请求、旧进度回包、旧字幕状态和旧事件覆盖。
- 原生宿主、Render API 纹理/句柄、文件只读租约的所有权**仍在 Electron 主进程**；前端只能通过白名单 IPC 调用，不能跨层传入任意系统路径。
- 播放控制 ACK 不等于目标视频帧已显示；复用现有 `MpvEngine` 呈现确认契约。
- 取消、停止和退出需要等实际原生资源回收；不能靠忽略异常让界面假装已关闭。
- 引擎切换时最多执行一次符合条件的自动回退。明确只有运行库缺失、可信初始化失败、已确认为可恢复的不兼容路径可以回退；媒体授权/损坏/进度保存失败/原生清理失败必须直观报错并保留安全状态。
- 不新增全局定时轮询；位置刷新可节流，立即同步 seek 完成、错误、轨道变更。

先只接入一次可控的会话切换路径作为 PoC，在现有设置下通过开关激活，默认关闭；成功后再把 Chromium 与内嵌路径的协调逻辑逐步上移。独立 MPV 先保留兼容适配器，不急于将其内部完全改造成 `MpvEngine`，直到生命周期测试达标。老代码不得在未迁移测试前删除。

### B3. 行为兼容边界

- 当前 `playerEngine='chromium'|'mpv'`、`mpvWindowMode`、`nativeRenderEnabled`、`playbackControllerEnabled` 的语义不改变；新增偏好若必要必须默认关闭、有迁移和回滚路径。
- 保留同一媒体源身份绑定的音轨/字幕轨记忆，外部字幕和延迟按已有机制恢复。
- 保留用户“手动使用 MPV 原画播放”的功能与旧播放器回切入口。
- 保留独立窗口的 Lua 控件、置顶、快捷键、截图、队列与精确跳播。
- 不让 React 直接触及原生路径/任意 URL；内嵌播放及截图必须继续授权主进程调用。

### B4. 必须新增的测试

建议 `electron/test/playback-session-coordinator.test.mjs`，如项目 harness 约定更合适可拆分：

1. load→seek→load 新媒体，旧 seek 的响应与旧字幕事件不得污染新会话。
2. 30 次快速切片/引擎切换与关闭交错，没有悬挂 Promise、重复关闭、资源租约泄漏。
3. 自动回退次数最多 1；保存失败/无权限/源损坏不触发自动无声回退。
4. MPV Render Host 在 `open` 期间被取消，必须在真实会话返回后执行一次关闭。
5. 独立窗口→Render API→Chromium→独立窗口，恢复位置与暂停意图；偏好不被临时切换改写。
6. 退出发生在 save/close 同时进行时只能串行 flush/close，不丢进度，失败可重试。
7. 缺 DLL、设备丢失、媒体离线、网络/后端中止处理有可操作错误提示。

**退出条件 B：**与旧路径的 UI/E2E 比较一致、无额外长时间主窗口卡死、旧控制路径可用旗标关闭恢复，原生进程/纹理/租约释放有日志证据。若影响原生功能则停止扩围。

## P1 — 阶段 C：引擎选择策略与回退规则收口

**目标：**消除“类型声明支持 auto、实际实现不支持”的认知偏差，建立可测的引擎能力与决策矩阵；不改默认行为。

- 将 `EngineSelector.ts` 改成清晰的 `EngineSelectionDecision {selected, reason, eligible, recoveryClass}`（字段可与现有风格适配），由当前已注册/实际检测的引擎能力、用户偏好、源是否本地、兼容性事实驱动。
- 保留 `chromium` 默认；显式选择 MPV 按现有行为执行。`auto` 保持非默认、实验开关后方可使用；未测性能不能“按 .mkv 后缀自动选 MPV”。
- 不在 `EngineSelector` 推断 HDR 已认证；实际 MPV 可播放与 HDR 物理显示准确是不同指标。
- 启动失败/切换失败/回退错误必须可观测、可测；不要无限循环、不要隐式降低画质。
- `EngineSelector.ts` 原来的 `nativeScope:'sdr-trial'` 是历史实验命名，与当前可尝试 HDR 的政策存在解释冲突。逐项核对所有调用方、测试和注释；仅在不改变行为的前提下更新命名或文档，避免无意绕过硬件/会话授权校验。

**退出条件 C：**对所有已支持的显式/默认/实验偏好、引擎不可用、失去授权、HDR 未认证等条件有表驱动单测；设置迁移与手动回退正确；默认选择完全不变。

## P2 — 阶段 D：FFmpeg/Remux/Seek 只做有证据优化

审核 `app/indexed_remux.py`、`app/remux_scheduler.py`、`app/playback.py`、`frontend/src/playback/Html5Delivery.ts` 与已有性能脚本，基于相同文件和源身份在同环境做对照：

- direct Range 与 indexed-ts 是回归底线，不允许因“统一”造成处理层绕路。
- indexed-remux 重复片段必须确认 dedup、取消、等待队列、LRU 容量上限、源文件变更后失效；同一 seek 被后一个目标抢占时，不允许旧 FFmpeg 长时间占资源。
- 同时测冷/热缓存、随机 seek 20 次以上的 p50/p95、首帧、真实目标画面、CPU/GPU/内存、后台进程数和源 SHA/mtime。
- 同样测大体积 HEVC MKV、AV1 MKV、TS、ASS、4K 10-bit、缺色彩元数据、损坏文件，至少覆盖代表性的实体文件与自建样本；无法获取的类别标记 SKIP。
- 若无可复现提升，不要强行改默认缓存/预取/画质或篡改基准；无改善亦可说明。

**退出条件 D：**性能报告包含旧/新实现、20 次以上每样本测试、测试方法、p50/p95、完整来源和失败限制。旧 `rawRangePassed=false` 诊断不得因采用新指标被改写为 PASS。

## P2 — 阶段 E：Windows 发行与供应链验证

阅读 `electron/desktop-release.builder.cjs`、`electron/desktop-render.builder.cjs`、`scripts/prepare-desktop-release-inputs.py`、`scripts/stage-m5-source-delivery.py`、`scripts/build-windows.ps1`、`scripts/folder-portable.py`、`.github/workflows/windows.yml` 和 M5 文档。实现/补充：

1. **分离验证：**源代码 CI（`npm ci`、audit、build、后端/Node/Playwright 回归）与原生发行验收（哈希固定输入、Windows 真机、MPV 双运行库）清楚区分；云端缺少原生构建材料不能记为全链路通过。
2. 受控原生依赖的来源与完整性验证：清单、许可证、NOTICE、源码包、编译配方、SHA-256；不得为了方便从不可信源直接下载二进制，不得关闭严格检查。
3. 可复现操作手册：说明干净源码/隔离工作目录如何获取已批准固定材料或按已锁定源码构建、怎样验证运行库和生成便携 ZIP/EXE、怎样验证对应源码材料包。
4. 将 Release 资产 `app SHA/commit`、`package version`、原生宿主/MPV/FFmpeg SHA、源码 ZIP、测试报告 SHA 明确关联。旧 v0.2.16 M5 测试不能直接替代 v0.2.17 及优化后的新版本验收。
5. 发布门槛：必须先完成当前提交的安全 audit 与 Windows CI（包括显示未测原生硬件项）；不允许通过注释步骤/`continue-on-error` 给出假绿灯。仅准备 **release candidate** 与验证说明，不创建/覆盖线上 Release。
6. 必测设备环境：未装开发工具的干净 Windows；至少一台第二设备；1080p/4K、本地硬件加速、缺失原生库/文件、全屏、DPI 125%/150%、混合 DPI 多屏（未测则标记未认证）。HDR 物理输出精度、Dolby Vision、动态元数据独立列为未认证项目，不作为播放白名单。

**退出条件 E：**标准 CI 与本地原生发行验收分别有可核查的 PASS/FAIL/SKIP；新产物/源码/许可/哈希关系可审核；未经用户批准不发布。

## 统一验收命令（Windows PowerShell，按环境及耗时分层）

```powershell
# 基础门禁
npm ci
npm audit --audit-level=moderate
npm run build
npm run build:electron

# 重点接口、资源与回退测试
node --test electron/test/playback-engine.test.mjs
node --test electron/test/mpv-engine.test.mjs
node --test electron/test/native-recovery.test.mjs
node --test electron/test/render-host-termination.test.mjs
node --test electron/test/render-runtime-layout.test.mjs
node --test electron/test/playback-clock.test.mjs

# 完整测试（耗时较长，应按阶段报告）
npm run test:backend
npx playwright test tests/ui/playback-engine.spec.ts tests/ui/playback-lifecycle.spec.ts tests/ui/playback-upgrade.spec.ts tests/ui/seek-feedback.spec.ts tests/ui/media-playback-memory.spec.ts --workers=1
npm run test:electron
npm run check:mpv
```

注意：某些图形/MPV 测试需要已准备的 Windows 运行库与实机环境。先检查真实存在的脚本路径和前置条件，命令缺失应更新任务报告，不能假造通过。完整 CI 命令和当前 Workflow 有差异时，**以当前工作流实际行为为准**。

## 最终交付清单与记录格式

生成 `docs/playback-refactor/70-architecture-optimization-acceptance.md`，其中逐阶段写出：

- `Baseline HEAD / branch / dirty files`（含输入改变及用户原有文件保护情况）；
- 修改文件与为什么修改；新/旧代码边界和可回滚开关；
- 旧/新播放路径状态机与会话所有权示意；
- 执行命令、退出码、测试环境，PASS/FAIL/SKIP（注明真实原因），当前 GitHub Actions URL；
- 安全审计结果与漏洞修复链；
- 各引擎的可用性矩阵、真实视频 20 次以上随机 seek p50/p95、长测资源与前后基准；
- 原生组件与源码材料 hashes、打包产物核验以及 Release 门禁状态；
- 风险、已知限制、待测矩阵、回滚步骤、下一轮工作。

全部工作完成时给出：**A–E 各阶段结论（PASS/FAIL/BLOCKED）、改动路径、测试执行结果、未解决问题及下一步建议**。不要声称“全面符合”或“发布可用”，除非对应验证实际通过。

## 参考路径

- `https://github.com/jhlxlml/avhub/tree/main/docs/playback-refactor/`
- `https://github.com/jhlxlml/avhub/actions/runs/41013201534`
- `https://github.com/jhlxlml/avhub/actions/runs/41013196480`
- `https://github.com/jhlxlml/avhub/releases/tag/v0.2.17`

**优先执行 A，A 完成后再进入 B；当前没有要求立即启用 auto MPV，也没有要求新增 Cinema OS。**
