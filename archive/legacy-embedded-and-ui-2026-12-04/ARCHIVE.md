# Legacy Embedded Render & Pre-Cinema-OS UI Archive (2026-12-04)

This directory archives components retired after **AVHub · Cinema OS** became the official desktop UI with **independent MPV** as the sole native playback engine:

- **Embedded MPV Render Host (`electron/native/render/`, `electron/src/render*.ts`, `electron/*render*.cjs`, `electron/desktop-release.builder.cjs`, `electron/test/render-api/`, `scripts/*render*`)**: C# D3D11 surface host, libmpv Render API bindings, and dual-MPV packaging verification scripts.
- **Legacy Pre-Cinema-OS Frontend (`frontend/`, `tests/ui/`, `electron/src/preload.ts`, legacy root Vite/TS/Playwright configs)**: Replaced by `cinema-os/`.

Kept as historical reference only; do not package or import from the active application.
