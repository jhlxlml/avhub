# AVHub

English · [简体中文](README.md)

Downloads and version-specific release notes are available on [GitHub Releases](https://github.com/jhlxlml/avhub/releases).

AVHub is an offline local video library and original-quality desktop player for Windows (**Cinema OS** UI). It aggregates multiple local video folders into a cinema-style desktop workspace with a featured home screen, cover-wall/list/folder browsing, rich detail pages, playlists, an optional isolated metadata scraper workspace, and **independent MPV native playback**.

---

## Core Principles & Safety Boundaries

- **Electron Desktop Only**: React + TypeScript (`cinema-os/`), FastAPI, and localhost media delivery are internal desktop architecture, not a standalone browser product.
- **Read-Only Media by Default**: Scanning, browsing, thumbnail generation, and playback never modify source videos. Single-file rename and Windows Recycle Bin moves are disabled by default and require explicit per-directory authorization under Settings → Media directories (batch recycle caps at 500 items with preflight verification, never falls back to permanent deletion, and stores no app-owned video trash copies). Permanent deletion is a separately authorized, separately confirmed action inside Recycle records targeting uniquely matched AVHub records only.
- **Original Quality Preserved**: Playback uses an independent MPV window decoding original files directly without silent transcoding, downscaling, bit-depth reduction, or forced HDR-to-SDR tone mapping.
- **Offline Everyday Use**: Once dependencies are installed or a portable build is ready, scanning and playback require no internet access. Online metadata scraping lives in an isolated opt-in workspace requiring manual candidate identity confirmation and never modifies source videos.
- **Historical Archives**:
  - Historical browser snapshot: [archive/web-legacy-2026-10-05](archive/web-legacy-2026-10-05/ARCHIVE.md) (frozen).
  - Retired legacy frontend and embedded MPV render host: [archive/legacy-embedded-and-ui-2026-12-04](archive/legacy-embedded-and-ui-2026-12-04/ARCHIVE.md).
  - Archived sources are reference-only and excluded from active builds and packages.

**The application UI is currently Chinese.** This English README does not imply English UI localization. The repository stores source code only and does not include FFmpeg/MPV binaries, personal media libraries, or portable EXEs.

---

## Features

### Library & Cinema OS Interface

- **Featured Home & Rotation**: Daily diverse featured hero banner with pinning, configurable auto-rotation, hover pause, and adaptive landscape/portrait artwork presentation.
- **Multi-Directory Indexing & Local NFO Backfill**: Native Electron folder picker, per-directory scans, optional startup incremental scan, interrupted-scan recovery, and unavailable-directory relocation; read-only automatic backfill of same-directory Kodi/Emby `.nfo` metadata and sidecar JPEG posters without mutating source directories or overwriting matched/manual edits.
- **Filtering, Smart Views & Fast Discovery**: `Ctrl + K` global search and actor search with Chinese pinyin-initial matching and recent search history, "What to Watch" random picker, and Maker/Series/Label catalog hub; custom saved smart views (create/rename/delete), multi-facet filtering, cover-grid/list/folder views, and unified card context menus.
- **Detail View, Chapters & Subtitle Management**: Adaptive hero layout and frameless fullscreen lightbox; automatic MKV/MP4 embedded chapter jump and timestamp bookmarks (with cross-media bookmark gallery); per-series intro-skip seconds, read-only-safe local external subtitle attachment stored in app-owned data, subtitle delay reset, and Detail hotkeys (`F / W / P / E / Shift+Enter`, press `?` for cheat sheet).
- **Playlists**: Create, rename, drag-and-drop reorder, batch add/remove (with undo), `.m3u8` / `.json` import & export, watched progress counts, and sequential / shuffled / unwatched-only queue playback.
- **Batch Curation, Duplicate Cleanup & Stats**: Batch edit category, maker, label, year, tags, and ratings; rule-based batch rename with preview; duplicate quality comparison with confirmed one-click recycle of non-recommended copies (strictly gated by directory permissions with Recycle records recovery); Library Stats with resolution breakdown, top tags/actors, 6-month watch activity, and one-click matched `.nfo` export.
- **Themes & Privacy Mode**: 8 built-in dark/light themes with quick topbar skin picker; one-click privacy toggle to mask sensitive artwork and titles.

### Independent MPV Original-Quality Playback

- **Single Native Engine**: Launches an independent MPV window directly against original files, preserving resolution, bit depth, and color metadata without cross-process HWND compositing or mixed-DPI calibration overhead.
- **Custom Borderless OSD & Preferred Tracks**: Top control bar supports dragging, always-on-top, and window controls; clickable time pill toggles **Total Duration / Remaining Time**; persistent preferred subtitle & audio language auto-selection and OSD title banners on queue/episode switch.
- **Resume, Autoplay, Bookmarks & Screenshots**: Automatic progress persistence, series/folder/playlist autoplay, live bottom playback dock with queue progress & prev/next controls, and `C`-key original-resolution PNG screenshots mirrored into Detail's Gallery.
- **Shortcuts**: `Space` / `K` play/pause, `←` / `→` seek ±5s, `J` / `L` seek ±10s, `↑` / `↓` or wheel volume, `B` / `Shift+B` save & jump bookmarks, `Shift+L` A-B loop, `A` / `Shift+V` cycle audio/subtitle tracks, `[` / `]` / `Backspace` speed control, `T` always-on-top, `F` fullscreen, `C` screenshot, `PageUp` / `PageDown` prev/next item, `Q` close and save progress. See [independent window notes](docs/MPV-INDEPENDENT-ACCEPTANCE.md).

### Isolated Scraper Workspace (Optional)

- Search external providers (TMDB, DMM, JavDB, JavBus, AVBase, AirAV, MGStage, FC2) or import local `.nfo` / `.json` files into an isolated catalog after manual identity/field review, with smart JAV suffix cleaning (preserving leading zeros), batch "skip already complete" filtering, and inline edit & re-search for failed tasks.
- Tracks per-field provenance, protects manual edits from overwrite, supports missing-localization filtering, batch actor portrait fetching and duplicate actor merge, local image caching with frameless lightbox preview, and one-click binding to library entries.
- Encrypts saved provider credentials via Windows `safeStorage` and supports direct, system, or custom proxy routing.

### Data, Backups & Migration

- Pinned private SQLite stores indexes, favorites, tags, playlists, playback progress, and preferences under `AVHub-data/` beside the app (`AVHUB_DATA_DIR` takes precedence).
- Supports selecting an empty target folder under Settings → Data management for safe next-launch migration (up to 2 GB, keeping the source folder intact and leaving source videos untouched), plus database and full-library backups.

---

## Using a Portable Build

Releases provide a folder ZIP (recommended: extract completely to a writable directory and run `AVHub.exe` alongside its runtime files) and a single-file portable EXE.

Portable builds bundle all required runtimes; no separate Python, Node.js, FFmpeg, or MPV installation is needed. Library data defaults to `AVHub-data/` next to the executable.

---

## Run from Source

Run the following commands in PowerShell from the repository root. Initial dependency installation requires internet access; everyday use works offline.

### 1. Prerequisites

| Dependency | Requirement |
| --- | --- |
| OS | Windows x64 |
| Python | 3.10+ (validated on 3.13) |
| Node.js | 22.12+ (validated on 24) |
| FFmpeg / FFprobe | Windows binaries in `bin/` or on PATH (`bin/` required for packaging) |
| Independent MPV | Prepared into `bin/mpv/` via `npm run prepare:mpv` |
| Microsoft Edge | Required only for Playwright UI regression tests |

### 2. Install Dependencies & Runtimes

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
npm ci
node node_modules/electron/install.js
npm run prepare:sqlite
npm run prepare:mpv
```

If PowerShell blocks virtual environment activation, run `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass` for the current shell first.

### 3. Start Desktop Mode

```powershell
npm run dev
```

`npm run dev` (alias of `npm run electron:dev`) builds the Cinema OS UI, scraper engine, and Electron main process, verifies the independent MPV runtime, and launches the desktop window. FastAPI is managed internally by Electron. You can also launch via [启动AVHub.bat](启动AVHub.bat).

Custom Python or data directory example:

```powershell
$env:AVHUB_PYTHON = (Resolve-Path .\.venv\Scripts\python.exe).Path
$env:AVHUB_DATA_DIR = 'D:\AVHubData'
npm run dev
```

---

## Development, Testing & Packaging

### Common Verification Commands

```powershell
npm run build                         # Build Cinema OS UI + scraper engine and update build-info.json
npm run build:electron                # Compile Electron TypeScript main process
npm run test:backend                  # Python backend regression suite
npm run cinema:test                   # Cinema OS Playwright UI regression suite
npm run test:electron                 # Real Electron startup/exit smoke test
npm run test:electron:icon            # Canonical desktop icon and default startup test
npm run cinema:test:live              # Real Electron Cinema OS live library test
npm run test:electron:mpv:independent # Independent MPV coordination and recovery tests
```

See [package.json](package.json) for additional test scripts. GitHub Actions ([.github/workflows/windows.yml](.github/workflows/windows.yml)) runs regression checks on `main` pushes and PRs without packaging or publishing.

### Packaging Windows Portable Build

Ensure `bin/ffmpeg.exe`, `bin/ffprobe.exe`, `bin/mpv/mpv.exe`, and their license files are in place, then run:

```powershell
npm run build
npm run build:electron
npm run package:windows
```

For full backend + portable packaging automation (PowerShell 7 required), see [scripts/build-windows.ps1](scripts/build-windows.ps1). Output is written to `dist/electron/`.

---

## Project Structure

```text
avhub/
├─ cinema-os/             Cinema OS UI (React + TypeScript), isolated scraper engine, and tests
├─ electron/
│  ├─ src/                Electron main process, independent MPV controller, bridges, and file ops
│  └─ assets/             Application icons (ICO / PNG) and integrity manifest
├─ app/                   FastAPI local service, SQLite indexing, scanning, thumbnails, and file ops
├─ bin/                   FFmpeg / FFprobe and independent MPV runtime (not tracked in Git)
├─ scripts/               Build, runtime preparation, build-info, and verification scripts
├─ tests/                 Python backend regression tests
├─ archive/               Frozen historical snapshots (excluded from builds and packages)
├─ docs/                  Architecture, acceptance, and investigation records
├─ run.py                 Internal Electron backend and data migration entry point
└─ package.json           Build, test, and Windows packaging configuration
```

---

## License

Licensed under [GNU GPL v3](LICENSE). Third-party components such as FFmpeg and MPV remain subject to their respective licenses; ensure matching build info and license texts are included when distributing portable builds.
