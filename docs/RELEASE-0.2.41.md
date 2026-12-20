# AVHub 0.2.41

## 离线 AI 字幕内置引擎下载修复

- **修复 `whisper.cpp` 预编译引擎一键下载失败**：`ggml-org/whisper.cpp` 最新源码标签（如 `v1.9.6`）未附带二进制资产，改为扫描最近发布的 Releases 自动定位含 Windows x64 预编译 zip 的构建版本（如 `b5907`），并兼容新版 `whisper-bin-win-cuda-12.4.0-x64.zip` 命名规则，确保全新电脑可正常一键下载 NVIDIA CUDA 或通用 CPU 引擎。

## English

- **Fix Built-in `whisper.cpp` Engine Download**: Scan recent `ggml-org/whisper.cpp` GitHub Releases instead of only `/releases/latest` (which may point to a source-only tag with 0 binary assets), and match the updated `whisper-bin-win-cuda-12.x-x64.zip` asset naming while excluding ARM64 builds so one-click CUDA and CPU engine installation works reliably on fresh machines.
