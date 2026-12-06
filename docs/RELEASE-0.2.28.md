# AVHub 0.2.28

## 问题修复

- **便携包刮削中心 `cheerio` 模块加载修复**：
  - 修复打包后的 Windows 便携版打开刮削中心时报错 `ERR_MODULE_NOT_FOUND: Cannot find package 'cheerio'` 的问题。刮削引擎在打包态下自动从 `app.asar` 解析 `cheerio`，并在真实打包态 `AVHub.exe` 中验证通过。
- **媒体库与演员页排序 / 视图偏好持久化**：
  - 修复关闭重开后媒体库排序重置的问题，现按分类持久保存排序字段、排序方向、海报/列表布局、封面大小、封面/剧照切换及是否包含子目录。
  - 同步持久化演员列表排序与演员详情作品排序，切换查看不同演员时不再强行重置排序方式。

## 发布流程改进

- **GitHub Actions 自动打包发布**：稳定版 `v*` 标签在通过全部 Windows 回归测试后，将自动完成便携版 ZIP/EXE 打包、`SHA256SUMS.txt` 校验与 GitHub Release 上传。

## English

- **Fixed Packaged Scraper `cheerio` Resolution**: resolved `ERR_MODULE_NOT_FOUND: Cannot find package 'cheerio'` in Windows portable builds by loading `cheerio` via `createRequire` with `app.asar` fallback in packaged mode.
- **Persistent Library & Actor Preferences**: persisted per-category Library sort field, direction, layout, cover size, artwork mode, and recursive folder preference across restarts, as well as Actors list and actor works sort preferences.
- **Automated Tag-Push Releases**: stable `v*` tags now automatically build, verify, and publish Windows portable packages via GitHub Actions after all regression checks pass.
