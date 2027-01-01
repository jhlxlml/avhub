param([switch]$SkipDependencyInstall, [string]$CandidateDirectory)
$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $projectRoot
$artifactDirectory = Join-Path $projectRoot 'dist\electron'
if ($CandidateDirectory) {
    $artifactDirectory = [System.IO.Path]::GetFullPath((Join-Path $projectRoot $CandidateDirectory))
    $candidateRoot = (Join-Path $projectRoot 'build') + [System.IO.Path]::DirectorySeparatorChar
    if (-not $artifactDirectory.StartsWith($candidateRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw 'Local candidates must use a new directory inside the project build folder.'
    }
    if (Test-Path -LiteralPath $artifactDirectory) {
        throw 'Candidate directory already exists. Choose a new directory; existing artifacts are preserved.'
    }
}

if ($env:OS -ne 'Windows_NT') { throw 'This portable application must be built on Windows.' }
$releaseInputsFile = if ($env:AVHUB_DESKTOP_RELEASE_INPUTS) { $env:AVHUB_DESKTOP_RELEASE_INPUTS } else { 'build/desktop-release-inputs.json' }
if (Test-Path -LiteralPath $releaseInputsFile) {
    $env:AVHUB_BUILD_TIMESTAMP = node -p "JSON.parse(require('fs').readFileSync(process.argv[1], 'utf8')).application.builtAt" $releaseInputsFile
    if ($LASTEXITCODE -ne 0) { throw 'Cannot read the verified frozen build timestamp.' }
}
if (-not (Test-Path 'bin\ffmpeg.exe') -or -not (Test-Path 'bin\ffprobe.exe')) {
    throw 'Missing bin\ffmpeg.exe or bin\ffprobe.exe. Provide Windows binaries first.'
}
& (Join-Path $projectRoot 'bin\ffmpeg.exe') -version *> $null
if ($LASTEXITCODE -ne 0) { throw 'bin\ffmpeg.exe cannot run or is not a valid Windows executable.' }
& (Join-Path $projectRoot 'bin\ffprobe.exe') -version *> $null
if ($LASTEXITCODE -ne 0) { throw 'bin\ffprobe.exe cannot run or is not a valid Windows executable.' }
if (-not (Test-Path 'bin\mpv\mpv.exe') -or -not (Test-Path 'bin\mpv\LICENSE.GPL')) {
    throw 'Missing bin\mpv\mpv.exe or bin\mpv\LICENSE.GPL. Run npm run prepare:mpv first.'
}
if (-not (Test-Path 'package-lock.json')) { throw 'package-lock.json is required for reproducible installation.' }
python scripts/prepare-sqlite.py
if ($LASTEXITCODE -ne 0) { throw 'Pinned SQLite preparation failed.' }
python scripts/python-runtime.py --check
if ($LASTEXITCODE -ne 0) { throw 'Pinned SQLite runtime verification failed.' }
$sqliteManifest = Get-Content -LiteralPath 'app/sqlite-runtime.json' -Raw | ConvertFrom-Json
$sqliteBinary = Join-Path $projectRoot ('bin\sqlite\' + $sqliteManifest.version + '\sqlite3.dll')

if (-not $SkipDependencyInstall) {
    python -m pip install --disable-pip-version-check -r requirements.txt -r requirements-build.txt
    if ($LASTEXITCODE -ne 0) { throw 'Python dependency installation failed.' }
    npm ci
    if ($LASTEXITCODE -ne 0) { throw 'Frontend and Electron dependency installation failed.' }
}

node node_modules/electron/install.js
if ($LASTEXITCODE -ne 0) { throw 'Electron runtime installation failed.' }
npm audit --audit-level=moderate
if ($LASTEXITCODE -ne 0) { throw 'Dependency security audit failed; refusing packaging.' }
npm run build
if ($LASTEXITCODE -ne 0) { throw 'Cinema OS and scraper engine build failed.' }
npm run build:electron
if ($LASTEXITCODE -ne 0) { throw 'Electron compilation failed.' }

$backendDist = Join-Path $projectRoot 'build\backend-dist'
$backendWork = Join-Path $projectRoot 'build\pyinstaller'
$backendSpec = Join-Path $projectRoot 'build\spec'
$pyiExcludes = @(
  'tkinter', '_tkinter', 'turtle', 'turtledemo', 'idlelib',
  'pydoc', 'pydoc_data', 'doctest', 'unittest', 'test',
  'lib2to3', 'distutils', 'setuptools', 'pkg_resources', 'pip', 'wheel', 'pytest', 'ensurepip', 'venv',
  'xmlrpc', 'ftplib', 'imaplib', 'poplib', 'smtplib', 'telnetlib', 'nntplib',
  'curses', 'pdb', 'bdb', 'cProfile', 'profile', 'pstats', 'webbrowser',
  'watchfiles', 'websockets', 'yaml', 'dotenv', 'colorama'
) | ForEach-Object { '--exclude-module', $_ }
python scripts/python-runtime.py -m PyInstaller --noconfirm --clean --onedir --console --name AVHubServer `
  --distpath $backendDist --workpath $backendWork --specpath $backendSpec `
  @pyiExcludes `
  --add-data "$projectRoot\cinema-os\public\avhub.svg;cinema-os\public" `
  --add-data "$projectRoot\app\build-info.json;app" `
  --add-data "$projectRoot\app\sqlite-runtime.json;app" `
  --add-data "$projectRoot\bin\SQLite-LICENSE.txt;licenses" `
  --add-data "$projectRoot\bin\SQLite-BUILD-INFO.txt;licenses" `
  --add-binary "$sqliteBinary;." `
  --runtime-hook "$projectRoot\scripts\pyi-sqlite-runtime.py" `
  --add-data "$projectRoot\bin\FFmpeg-LICENSE.txt;licenses" `
  --add-data "$projectRoot\bin\FFmpeg-BUILD-INFO.txt;licenses" `
  --add-binary "$projectRoot\bin\ffmpeg.exe;bin" `
  --add-binary "$projectRoot\bin\ffprobe.exe;bin" `
  --collect-all fastapi --collect-all starlette --collect-all uvicorn --collect-all pydantic `
  run.py
if ($LASTEXITCODE -ne 0) { throw 'FastAPI backend packaging failed.' }
python scripts/verify-bundled-sqlite.py
if ($LASTEXITCODE -ne 0) { throw 'Bundled SQLite verification failed; refusing to package desktop assets.' }
python scripts/python-runtime.py scripts/prepare-backend-notices.py --install
if ($LASTEXITCODE -ne 0) { throw 'Backend dependency notice collection failed; refusing to package desktop assets.' }

New-Item -ItemType Directory -Path $artifactDirectory -Force | Out-Null
if ($CandidateDirectory) {
    npm run package:windows -- "--config.directories.output=$artifactDirectory"
} else {
    npm run package:windows
}
if ($LASTEXITCODE -ne 0) { throw 'Electron Windows NSIS installer packaging failed.' }
python scripts/folder-portable.py --directory $artifactDirectory
if ($LASTEXITCODE -ne 0) { throw 'Folder portable ZIP creation failed.' }

$artifact = Get-ChildItem -LiteralPath $artifactDirectory -Filter 'AVHub-Setup-*.exe' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $artifact) { throw 'Portable EXE was not found after the build.' }
Write-Host "AVHub portable build: $($artifact.FullName)"
Write-Host 'Data defaults to AVHub-data beside the EXE; custom locations are supported in Settings.'
