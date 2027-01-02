from __future__ import annotations

import asyncio
from . import startup_trace
from . import catalog_schema
from .ai_curator import curate_media_with_llama, parse_natural_query_with_llama
from .subtitle_search import search_subtitles as search_indexed_subtitles
from .ai_subtitles import (
    AiSubtitleManager,
    parse_subtitle_file,
    parse_timecode_bounds,
    render_srt,
    set_bilingual_ass_style,
    shift_srt_timecode,
    test_translation_provider,
)
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
import hashlib
import hmac
import json
import math
import os
import re
import random
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time
import uuid
from contextlib import contextmanager, asynccontextmanager, suppress, nullcontext, closing, ExitStack
from datetime import datetime
from pathlib import Path
from typing import Any, Literal, Annotated

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.responses import FileResponse, JSONResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.background import BackgroundTask
from .playback import PlaybackManager
from .media_delivery import original_file_response, PreparedFragmentResponse
from .scanning import ScanManager
from .path_index import RootPathIndex
from .folders import relative_folder, directory_prefix, like_literal, directory_clause
from .playlist_pages import summary as playlist_summary, page_query as playlist_page_query
from .playlist_mutations import PlaylistBatchInput,PlaylistRestoreInput,PlaylistCreateInput,batch as playlist_batch,restore as playlist_restore,create as playlist_create
from .subtitle_conversion import convert_ass, decode_text, MAX_SUBTITLE_BYTES
from .video_color import color_metadata
from .preferences import GLOBAL_KEYS, validate as validate_preference
from . import media_playback_state
from . import media_order
from . import media_search
from .local_security import local_request_error, SECURITY_HEADERS
from .build_info import BUILD
from .diagnostics import report as diagnostics_report
from . import series_library
from .playback_queue import selection as playback_selection
from .library_metadata import MetadataInput, BulkInput, edit as edit_metadata
from . import covers
from .scan_jobs import install as install_scan_jobs, ThumbnailJobs, ThumbnailService, CommittedThumbnail
from .db_timing import timing as database_timing, ReadGate
from .db_lifecycle import WalAnchor
from .db_write_gate import SavePriorityLock
from .scan_readiness import ScanReadiness
from .service_lifecycle import ServiceLifecycle
from .process_owner import own_encoder
from .packet_probe import stream_packets
from .remux_window import run_remux_window
from .native_prepare import NativePrepare,PinnedPreparedResponse
from .runtime_evidence import RuntimeEvidence
from . import library_backup
from . import storage_management
from . import missing_artwork,artwork_readers
from .data_jobs import DataJobs, summary as backup_summary
from . import screenshots
from . import file_operations
from . import media_identity
from .read_budget import ReadBudget,ReadCancelled
from starlette.concurrency import run_in_threadpool

FROZEN = bool(getattr(sys, "frozen", False))
ROOT = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent.parent))
APP_HOME = Path(sys.executable).resolve().parent if FROZEN else ROOT


def data_directory() -> Path:
    override = os.environ.get("AVHUB_DATA_DIR")
    if override:
        return Path(override).expanduser().resolve()
    from .data_migration import configured_directory
    home=APP_HOME if FROZEN else ROOT
    try:return configured_directory(home,home/'data')
    except PermissionError:
        if not FROZEN or any((home/name).exists() for name in ('avhub-data-location.json','data/library.db','AVHub-data/library.db')):raise
        local=Path(os.environ.get('LOCALAPPDATA',Path.home()/'AppData'/'Local'))
        return configured_directory(local/'AVHub',local/'AVHub'/'data')


DATA = data_directory()
THUMBS = DATA / "thumbnails"
HLS = DATA / "hls"
DB = DATA / "library.db"
DB_LOCK = SavePriorityLock()
db_anchor = WalAnchor()
service_lifecycle = ServiceLifecycle()
DB_READ_GATE = ReadGate()  # Restore exclusion, not the indexing write lock.
background_reads = ReadBudget()
screenshot_store = screenshots.ScreenshotStore()
VIDEO_EXTENSIONS = {".mp4", ".mkv", ".avi", ".mov", ".m4v", ".webm", ".wmv", ".flv", ".ts", ".mts", ".m2ts"}
SUB_EXTENSIONS = {".srt", ".ass", ".ssa", ".vtt"}
DIRECT_EXTENSIONS = {".mp4", ".webm", ".m4v"}

for folder in (DATA, THUMBS, HLS):
    folder.mkdir(parents=True, exist_ok=True)


def executable(name: str) -> str:
    local = ROOT / "bin" / (name + ".exe")
    if FROZEN:
        local = ROOT / "bin" / (name + ".exe")
        if local.exists(): return str(local)
        local = APP_HOME / "bin" / (name + ".exe")
    return str(local) if local.exists() else (shutil.which(name) or name)


class ScanCancelled(Exception):
    pass


# Detailed scan profiling is opt-in, not an always-on product workload.
scan_readiness = ScanReadiness(ScanCancelled,enabled=os.environ.get('AVHUB_PROFILE_SCAN_READY')=='1')

@contextmanager
def background_read(path,cancelled=None):
    try:
        with background_reads.slot(path,cancelled):yield
    except ReadCancelled:raise ScanCancelled()


def stop_scan_process(process, force=False):
    # Pipe readers may outlive an exited Windows process. Never use an
    # unbounded communicate() in cancellation, timeout or ownership failure.
    with suppress(OSError):
        if force:process.kill()
        else:process.terminate()
    try:process.communicate(timeout=2)
    except subprocess.TimeoutExpired:
        with suppress(OSError):process.kill()
        with suppress(subprocess.TimeoutExpired):process.communicate(timeout=1)


def scan_process(command: list[str], timeout: float, cancelled=None):
    # Indexing is background work: yield CPU to active playback on Windows.
    flags = (getattr(subprocess, "CREATE_NO_WINDOW", 0) |
             getattr(subprocess, "BELOW_NORMAL_PRIORITY_CLASS", 0))
    process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                               creationflags=flags)
    owner=None
    try:
        try:owner=own_encoder(process)
        except BaseException:
            stop_scan_process(process,force=True)
            raise
        deadline = time.monotonic() + timeout
        while True:
            if cancelled and cancelled.is_set():
                stop_scan_process(process)
                raise ScanCancelled()
            try:
                output, error = process.communicate(timeout=min(getattr(cancelled,'poll_interval',.4), max(.01, deadline-time.monotonic())))
                return process.returncode, output, error
            except subprocess.TimeoutExpired:
                if time.monotonic() >= deadline:
                    stop_scan_process(process,force=True)
                    raise TimeoutError(f"媒体分析超过 {int(timeout)} 秒")
    finally:
        if owner:owner.close()


@contextmanager
def connection():
    started=time.perf_counter()
    ticket=database_timing.begin_serialized()
    gate=DB_LOCK.save() if ticket['operation']=='progress-save' else DB_LOCK
    with gate,database_timing.writer(ticket):
        acquired=time.perf_counter()
        db_anchor.ensure(DB)
        db = sqlite3.connect(DB)
        db.row_factory = sqlite3.Row
        connected=time.perf_counter();body_end=connected;committed=connected;committing=False;outcome='failed'
        changed_rows=0;transaction_open=False
        try:
            yield db
            changed_rows=db.total_changes;transaction_open=db.in_transaction
            body_end=time.perf_counter();committing=True
            db.commit()
            committed=time.perf_counter();outcome='committed'
        except BaseException:
            if committing:committed=time.perf_counter()
            else:body_end=committed=time.perf_counter()
            raise
        finally:
            db.close()
            ended=time.perf_counter()
            database_timing.record('serialized',{'lock_wait':acquired-started,'connect':connected-acquired,
                'transaction':body_end-connected,'commit':committed-body_end,'close':ended-committed,'total':ended-started},
                {**ticket,'transaction_outcome':outcome,'changed_rows':changed_rows,
                    'transaction_open_at_commit':transaction_open,'commit_attempted':committing,
                    'queued_at_monotonic_ms':round(started*1000,3),
                    'commit_started_at_monotonic_ms':round(body_end*1000,3) if committing else None,
                    'commit_finished_at_monotonic_ms':round(committed*1000,3) if committing else None})


@contextmanager
def read_connection():
    """WAL snapshot reads cannot write or wait for the scanner's Python mutex.

    Count + page are still one transaction. Restore holds the separate gate.
    Cache publication, edits and legacy migrations retain connection()/DB_LOCK.
    """
    started=time.perf_counter()
    with DB_READ_GATE.read():
        acquired=time.perf_counter()
        db=sqlite3.connect(DB.absolute().as_uri()+'?mode=ro',uri=True)
        db.row_factory=sqlite3.Row;db.execute('PRAGMA query_only=ON')
        connected=time.perf_counter();body_end=connected
        try:yield db
        finally:
            body_end=time.perf_counter();db.close();ended=time.perf_counter()
            database_timing.record('read',{'lock_wait':acquired-started,'connect':connected-acquired,
                'transaction':body_end-connected,'commit':0,'close':ended-body_end,'total':ended-started})


def bootstrap() -> None:
    startup_trace.mark('schema-start')
    with database_timing.scope('schema-bootstrap'),connection() as db:
        with closing(db.execute('PRAGMA journal_mode=WAL')) as cursor:cursor.fetchone()
        # Python 3.13's explicit transaction mode keeps nested executescript()
        # calls in one atomic upgrade instead of implicitly committing earlier
        # DDL and forcing a durability sync for each subsequent schema change.
        if sys.version_info>=(3,12):db.autocommit=False
        db.executescript("""
        CREATE TABLE IF NOT EXISTS roots (id INTEGER PRIMARY KEY, path TEXT UNIQUE NOT NULL, added_at REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS media (
          id INTEGER PRIMARY KEY, path TEXT UNIQUE NOT NULL, root_id INTEGER, name TEXT NOT NULL,
          title TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'video', season INTEGER, episode INTEGER,
          ext TEXT, size INTEGER, modified REAL, duration REAL, width INTEGER, height INTEGER,
          video_codec TEXT, audio_tracks TEXT DEFAULT '[]', subtitles TEXT DEFAULT '[]',
          thumbnail TEXT, favorite INTEGER NOT NULL DEFAULT 0, rating INTEGER, tags TEXT DEFAULT '[]',
          progress REAL NOT NULL DEFAULT 0, watched INTEGER NOT NULL DEFAULT 0, last_played REAL,
          created_at REAL NOT NULL, updated_at REAL NOT NULL, missing INTEGER NOT NULL DEFAULT 0,
          FOREIGN KEY(root_id) REFERENCES roots(id));
        CREATE TABLE IF NOT EXISTS playlists (id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, created_at REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS playlist_items (playlist_id INTEGER NOT NULL, media_id INTEGER NOT NULL, position INTEGER NOT NULL, PRIMARY KEY(playlist_id, media_id));
        CREATE TABLE IF NOT EXISTS scan_checkpoint (id INTEGER PRIMARY KEY CHECK(id=1), root_id INTEGER, updated_at REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS preferences (key TEXT PRIMARY KEY,value TEXT NOT NULL,updated_at REAL NOT NULL DEFAULT 0);
        """)
        columns = {row[1] for row in db.execute("PRAGMA table_info(media)")}
        if "progress_updated_at" not in columns:
            db.execute("ALTER TABLE media ADD COLUMN progress_updated_at REAL NOT NULL DEFAULT 0")
        if 'video_color' not in columns:
            db.execute("ALTER TABLE media ADD COLUMN video_color TEXT NOT NULL DEFAULT '{}'")
        if 'manual_watched' not in columns:
            db.execute('ALTER TABLE media ADD COLUMN manual_watched INTEGER')
        if 'user_note' not in columns:
            db.execute("ALTER TABLE media ADD COLUMN user_note TEXT NOT NULL DEFAULT ''")
        media_order.install(db)
        series_library.install(db)
        file_operations.install(db)
        media_identity.install(db)
        install_scan_jobs(db)
        catalog_schema.install(db, DATA)
        playlist_columns = {row[1] for row in db.execute('PRAGMA table_info(playlists)')}
        if 'revision' not in playlist_columns:
            db.execute('ALTER TABLE playlists ADD COLUMN revision INTEGER NOT NULL DEFAULT 0')
        db.executescript('''
          CREATE TABLE IF NOT EXISTS media_bookmarks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            media_id INTEGER NOT NULL REFERENCES media(id) ON DELETE CASCADE,
            position REAL NOT NULL,
            label TEXT NOT NULL DEFAULT '',
            created_at REAL NOT NULL
          );
          CREATE TABLE IF NOT EXISTS remote_streams (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            url TEXT NOT NULL,
            source_type TEXT NOT NULL DEFAULT 'direct',
            username TEXT NOT NULL DEFAULT '',
            password TEXT NOT NULL DEFAULT '',
            note TEXT NOT NULL DEFAULT '',
            favorite INTEGER NOT NULL DEFAULT 0,
            last_played REAL,
            created_at REAL NOT NULL,
            updated_at REAL NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_remote_streams_updated ON remote_streams(favorite DESC, COALESCE(last_played, 0) DESC, created_at DESC);
          CREATE INDEX IF NOT EXISTS idx_media_bookmarks_media ON media_bookmarks(media_id,position);
          CREATE INDEX IF NOT EXISTS idx_media_bookmarks_created ON media_bookmarks(created_at DESC,id DESC);
          CREATE INDEX IF NOT EXISTS media_root_missing ON media(root_id,missing);
          CREATE INDEX IF NOT EXISTS media_root_path ON media(root_id,missing,path COLLATE NOCASE);
          CREATE INDEX IF NOT EXISTS media_recent ON media(missing,last_played DESC,id);
          CREATE INDEX IF NOT EXISTS media_added ON media(missing,created_at DESC,id);
          CREATE INDEX IF NOT EXISTS media_title ON media(missing,title COLLATE NOCASE,id);
          CREATE INDEX IF NOT EXISTS playlist_order ON playlist_items(playlist_id,position,media_id);
          CREATE INDEX IF NOT EXISTS media_recent_order ON media(missing,COALESCE(last_played,0) DESC,created_at DESC,id DESC);
          CREATE INDEX IF NOT EXISTS media_favorite_order ON media(COALESCE(last_played,0) DESC,created_at DESC,id DESC) WHERE missing=0 AND favorite=1;
          CREATE INDEX IF NOT EXISTS media_episode_order ON media(COALESCE(last_played,0) DESC,created_at DESC,id DESC) WHERE missing=0 AND kind='episode';
          CREATE INDEX IF NOT EXISTS media_watched_added ON media(watched,created_at DESC,id DESC) WHERE missing=0;
          CREATE INDEX IF NOT EXISTS media_continue_order ON media(last_played DESC,id DESC) WHERE missing=0 AND progress>0 AND watched=0;
          CREATE INDEX IF NOT EXISTS media_size_added ON media(size DESC,id DESC) WHERE missing=0;
          CREATE INDEX IF NOT EXISTS media_duration_added ON media(duration DESC,id DESC) WHERE missing=0;
          CREATE INDEX IF NOT EXISTS media_series_order ON media(series_id,season,episode,id) WHERE missing=0 AND series_id IS NOT NULL;
          CREATE INDEX IF NOT EXISTS media_modified_order ON media(missing,modified DESC,id DESC);
          CREATE INDEX IF NOT EXISTS media_rating_order ON media(missing,rating DESC,created_at DESC,id DESC);
          CREATE INDEX IF NOT EXISTS media_ext_added ON media(missing,ext,created_at DESC,id DESC);
          CREATE INDEX IF NOT EXISTS media_resolution_added ON media(missing,height DESC,width DESC,id DESC);
          CREATE INDEX IF NOT EXISTS idx_catalog_meta_type_status ON media_catalog_meta(media_type,metadata_status,media_id);
          CREATE INDEX IF NOT EXISTS idx_catalog_meta_release_date ON media_catalog_meta(media_type,release_date DESC,media_id);
          CREATE INDEX IF NOT EXISTS idx_catalog_meta_year ON media_catalog_meta(year DESC,media_id);
        ''')
        bm_columns = {row[1] for row in db.execute('PRAGMA table_info(media_bookmarks)')}
        if 'end_position' not in bm_columns:
            db.execute('ALTER TABLE media_bookmarks ADD COLUMN end_position REAL')
        if 'tag' not in bm_columns:
            db.execute("ALTER TABLE media_bookmarks ADD COLUMN tag TEXT NOT NULL DEFAULT ''")
    startup_trace.mark('schema-ready')


def parse_title(path: Path) -> tuple[str, str, int | None, int | None]:
    stem = re.sub(r"[._]+", " ", path.stem).strip()
    match = re.search(r"(?:S(\d{1,2})\s*E(\d{1,3})|第\s*(\d+)\s*季\s*第\s*(\d+)\s*集)", stem, re.I)
    if match:
        season = int(match.group(1) or match.group(3))
        episode = int(match.group(2) or match.group(4))
        title = stem[:match.start()].strip(" -") or path.parent.name
        return title, "episode", season, episode
    if re.search(r"(?:第\s*\d+\s*集|\bEP?\s*\d+\b)", stem, re.I):
        number = re.search(r"(?:第\s*(\d+)\s*集|\bEP?\s*(\d+)\b)", stem, re.I)
        return path.parent.name, "episode", 1, int(number.group(1) or number.group(2)) if number else None
    return stem, "movie", None, None


def probe(path: Path, cancelled=None) -> dict[str, Any]:
    try:
        _, stdout, _ = scan_process([executable("ffprobe"), "-v", "error", "-show_entries", "format=duration:stream=index,codec_type,codec_name,width,height,pix_fmt,bits_per_raw_sample,color_range,color_space,color_transfer,color_primaries:stream_side_data:stream_tags=language,title", "-of", "json", str(path)], 30, cancelled)
        info = json.loads(stdout.decode("utf-8", errors="replace") or "{}")
        streams = info.get("streams", [])
        video = next((x for x in streams if x.get("codec_type") == "video"), {})
        tracks = [{"index": x.get("index"), "codec": x.get("codec_name"), "language": x.get("tags", {}).get("language", "und"), "title": x.get("tags", {}).get("title", "")} for x in streams if x.get("codec_type") == "audio"]
        subs = [{"index": x.get("index"), "codec": x.get("codec_name"), "language": x.get("tags", {}).get("language", "und"), "title": x.get("tags", {}).get("title", "")} for x in streams if x.get("codec_type") == "subtitle"]
        return {"duration": float(info.get("format", {}).get("duration") or 0), "width": video.get("width"), "height": video.get("height"), "video_codec": video.get("codec_name"), "audio_tracks": tracks, "subtitles": subs, 'video_color':color_metadata(video)}
    except ScanCancelled:
        raise
    except Exception:
        return {"duration": 0, "width": None, "height": None, "video_codec": None, "audio_tracks": [], "subtitles": []}


def valid_thumbnail(path: Path) -> bool:
    """Cheap local-cache check, without probing or decoding the original video."""
    try:
        with path.open('rb') as image:
            if image.read(2) != b'\xff\xd8': return False
            image.seek(-2, os.SEEK_END)
            return image.read(2) == b'\xff\xd9'
    except (OSError, ValueError):
        return False


def thumbnail(path: Path, media_id: int, duration: float, force: bool = False, cancelled=None, publish_if=None,
              frame_time=None, errors=None, publish_gate=None) -> str | None:
    target = THUMBS / f"{media_id}.jpg"
    if valid_thumbnail(target) and not force: return str(target.relative_to(DATA)).replace("\\", "/")
    # Publish only complete JPEGs. A browser must never see a half-written cover,
    # and a cancelled/failed refresh must not overwrite a usable old image.
    try:
        handle, name = tempfile.mkstemp(prefix=f'{media_id}-', suffix='.jpg', dir=THUMBS)
    except OSError as exc:
        if errors is not None:errors.append(f'缓存写入失败：{exc}')
        return None
    os.close(handle)
    temporary = Path(name)
    try:
        point = frame_time if frame_time is not None else max(0, min(duration * .12, 60, max(0, duration - .05))) if duration > 0 else 0
        for seek in dict.fromkeys([point] if frame_time is not None else [point, 0]):
            try:
                command=[executable("ffmpeg"), "-v", "error", "-nostdin", "-y", "-ss", str(seek), "-i", str(path), "-frames:v", "1", "-vf", "scale=480:-2", "-q:v", "4", str(temporary)]
                with background_read(path,cancelled):code,_,error=scan_process(command, 20, cancelled)
                if not valid_thumbnail(temporary) and b'csp:bt709 prim:reserved trc:reserved' in error and b'Unsupported input' in error:
                    # Invalid SDR tags, not a decode failure. Repair tags only
                    # in this temporary JPEG pipeline; never alter source or
                    # force BT.709 on valid HDR / wide-gamut playback.
                    command[command.index('-vf')+1]='setparams=color_primaries=bt709:color_trc=bt709,scale=480:-2'
                    with background_read(path,cancelled):code,_,error=scan_process(command,20,cancelled)
                if valid_thumbnail(temporary):
                    with publish_gate or suppress():
                        if cancelled and cancelled.is_set():raise ScanCancelled()
                        if publish_if is not None and not publish_if():return None
                        temporary.replace(target)
                    return str(target.relative_to(DATA)).replace("\\", "/")
                if errors is not None:
                    reason=error.decode('utf-8',errors='replace').replace(str(path),'[视频]').replace(str(temporary),'[缓存]')
                    errors.append(f'{seek:g} 秒：'+(reason[-1200:].strip() or f'未输出有效 JPEG（退出码 {code}）'))
            except ScanCancelled:
                raise
            except Exception as exc:
                if errors is not None:errors.append(f'{seek:g} 秒：{exc}')
        return None
    finally:
        with suppress(OSError): temporary.unlink(missing_ok=True)


def sidecar_subtitles(path: Path) -> list[dict[str, str]]:
    supported = SUB_EXTENSIONS
    prefix = (path.stem + ".").casefold()
    matches: list[tuple[str, str]] = []
    try:
        with os.scandir(path.parent) as entries:
            for entry in entries:
                name = entry.name
                if name.casefold().startswith(prefix) and os.path.splitext(name)[1].lower() in supported:
                    try:
                        if entry.is_file():
                            matches.append((name, entry.path))
                    except OSError:
                        continue
    except OSError:
        return []
    matches.sort(key=lambda item: item[0].casefold())
    return [{"name": name, "path": full} for name, full in matches]


def next_media_id(db):
    return db.execute('SELECT MAX(COALESCE((SELECT MAX(id) FROM media),0),COALESCE((SELECT MAX(media_id) FROM file_operations),0),COALESCE((SELECT MAX(media_id) FROM source_changes),0),COALESCE((SELECT MAX(new_media_id) FROM source_changes),0))+1').fetchone()[0]


def commit_source_decision(db,row,root_id,path,stat,metadata,decision):
    media_id=row['media_id'];now=time.time()
    if not metadata.get('video_codec'):raise HTTPException(409,'无法探测新来源，未保存决定')
    color=metadata.get('video_color') or {};color.update(source_modified=stat.st_mtime,source_size=stat.st_size)
    if decision=='reset':
        new_id=next_media_id(db);title,kind,season,episode=parse_title(path)
        db.execute('UPDATE playlists SET revision=revision+1 WHERE id IN (SELECT playlist_id FROM playlist_items WHERE media_id=?)',(media_id,))
        for table in ('playlist_items','media_subtitle_links','thumbnail_jobs'):db.execute(f'DELETE FROM {table} WHERE media_id=?',(media_id,))
        db.execute('DELETE FROM media WHERE id=?',(media_id,))
        db.execute('''INSERT INTO media(id,path,root_id,name,title,kind,season,episode,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)''',
            (new_id,str(path),root_id,path.name,title,kind,season,episode,now,now));media_id=new_id
    db.execute('''UPDATE media SET root_id=?,name=?,ext=?,size=?,modified=?,duration=?,width=?,height=?,video_codec=?,audio_tracks=?,subtitles=?,video_color=?,
        missing=0,file_state='normal',source_identity=?,thumbnail=NULL,updated_at=? WHERE id=?''',
        (root_id,path.name,path.suffix.lower(),stat.st_size,stat.st_mtime,metadata['duration'],metadata['width'],metadata['height'],metadata['video_codec'],json.dumps(metadata['audio_tracks']),json.dumps(metadata['subtitles']),json.dumps(color),media_identity.encoded(stat),now,media_id))
    series_library.assign(db,media_id);return media_id


def _parse_local_nfo(nfo_path: Path) -> dict | None:
    import xml.etree.ElementTree as ET
    try:
        if nfo_path.is_symlink() or not nfo_path.is_file():
            return None
        if nfo_path.stat().st_size > 512 * 1024:
            return None
        raw = nfo_path.read_text(encoding='utf-8', errors='replace').strip()
        if not raw or '<!DOCTYPE' in raw.upper() or '<!ENTITY' in raw.upper():
            return None
        root = ET.fromstring(raw)
    except Exception:
        return None
    tag_name = (root.tag or '').lower()
    if tag_name not in {'movie', 'episodedetails', 'tvshow', 'musicvideo'}:
        return None

    def first_text(*names: str) -> str:
        for name in names:
            el = root.find(name)
            if el is not None and el.text and el.text.strip():
                return el.text.strip()
        return ''

    title = first_text('title')
    original_title = first_text('originaltitle', 'sorttitle')
    overview = first_text('plot', 'outline')
    release_date = first_text('premiered', 'releasedate', 'aired')
    year_str = first_text('year')
    year: int | None = None
    if year_str.isdigit() and 1900 <= int(year_str) <= 2100:
        year = int(year_str)
    elif len(release_date) >= 4 and release_date[:4].isdigit():
        y = int(release_date[:4])
        if 1900 <= y <= 2100:
            year = y
    director = first_text('director')
    studio = first_text('studio')
    maker = first_text('maker') or studio
    label = first_text('label')
    number = first_text('num', 'id')
    if number and not re.match(r'^[A-Za-z0-9_-]{3,32}$', number):
        number = ''
    genres = list(dict.fromkeys(
        el.text.strip()
        for el in list(root.findall('genre')) + list(root.findall('tag'))
        if el.text and el.text.strip()
    ))[:20]
    actors = []
    seen_actors: set[str] = set()
    for actor_el in root.findall('actor'):
        name_el = actor_el.find('name')
        name = name_el.text.strip() if name_el is not None and name_el.text else ''
        if name and name.lower() not in seen_actors:
            seen_actors.add(name.lower())
            actors.append(name)
            if len(actors) >= 24:
                break
    if not any([title, overview, number, actors, genres, studio, director]):
        return None
    is_jav = bool(number and re.match(r'^(?:FC2[-_]?PPV[-_]?\d{5,10}|[A-Za-z]{2,10}[-_]\d{2,7}|\d{3}[A-Za-z]{2,10}[-_]\d{2,7})$', number, re.I))
    media_type = 'jav' if is_jav else ('series' if tag_name in {'episodedetails', 'tvshow'} else 'movie')
    return {
        'media_type': media_type,
        'title': title,
        'original_title': original_title,
        'overview': overview,
        'year': year,
        'release_date': release_date,
        'director': director,
        'studio': studio,
        'maker': maker if is_jav else '',
        'label': label if is_jav else '',
        'number': number.upper() if is_jav else '',
        'normalized_number': re.sub(r'[^A-Za-z0-9]', '', number).upper() if is_jav else '',
        'genres': genres,
        'actors': actors,
    }


_SIDECAR_DIR_CACHE: dict[str, tuple[int, frozenset[str]]] = {}


def _sidecar_entries(parent: Path) -> frozenset[str]:
    key = str(parent)
    try:
        mtime_ns = parent.stat().st_mtime_ns
    except OSError:
        return frozenset()
    cached = _SIDECAR_DIR_CACHE.get(key)
    if cached and cached[0] == mtime_ns:
        return cached[1]
    names: list[str] = []
    try:
        with os.scandir(parent) as it:
            for entry in it:
                low = entry.name.lower()
                if low.endswith('.nfo') or low.endswith('.jpg'):
                    names.append(low)
    except OSError:
        return frozenset()
    result = frozenset(names)
    if len(_SIDECAR_DIR_CACHE) >= 128:
        _SIDECAR_DIR_CACHE.clear()
    _SIDECAR_DIR_CACHE[key] = (mtime_ns, result)
    return result


def ingest_local_sidecar_metadata(db, media_id: int, path: Path, force: bool = False) -> bool:
    """Read-only backfill of same-directory Kodi/Emby .nfo and JPEG poster/fanart."""
    changed = False
    try:
        if force:
            _SIDECAR_DIR_CACHE.pop(str(path.parent), None)
        entries = _sidecar_entries(path.parent)
        if not entries:
            return False
        stem_low = path.stem.lower()
        has_nfo = f'{stem_low}.nfo' in entries or 'movie.nfo' in entries
        if has_nfo:
            meta_row = db.execute('SELECT metadata_status FROM media_catalog_meta WHERE media_id=?', (media_id,)).fetchone()
            if force or not meta_row or meta_row['metadata_status'] != 'matched':
                nfo_candidates = [path.with_suffix('.nfo'), path.parent / 'movie.nfo']
                parsed = None
                for cand in nfo_candidates:
                    if cand.name.lower() not in entries:
                        continue
                    parsed = _parse_local_nfo(cand)
                    if parsed:
                        break
                if parsed:
                    fields = {k: '本地 NFO' for k in ('title', 'original_title', 'overview', 'year', 'release_date', 'director', 'studio', 'maker', 'label', 'number') if parsed.get(k)}
                    bind_input = catalog_schema.CatalogBindInput(
                        media_type=parsed['media_type'],
                        metadata_status='matched',
                        localized_title=parsed['title'][:512],
                        original_title=parsed['original_title'][:512],
                        overview=parsed['overview'][:16000],
                        year=parsed['year'] or 0,
                        release_date=parsed['release_date'][:64],
                        director=parsed['director'][:160],
                        studio=parsed['studio'][:160],
                        maker=parsed['maker'][:160],
                        label=parsed['label'][:160],
                        number=parsed['number'][:128],
                        normalized_number=parsed['normalized_number'][:128],
                        actors=[catalog_schema.ActorInput(name=name[:160], category='jav' if parsed['media_type'] == 'jav' else 'general') for name in parsed['actors']],
                        field_sources=fields,
                    )
                    catalog_schema.bind_catalog(db, media_id, bind_input)
                    changed = True
                    if parsed['genres']:
                        tag_row = db.execute('SELECT tags FROM media WHERE id=?', (media_id,)).fetchone()
                        existing_tags = json.loads(tag_row['tags']) if tag_row and tag_row['tags'] else []
                        merged_tags = list(dict.fromkeys([*(t for t in existing_tags if isinstance(t, str)), *(t[:48] for t in parsed['genres'])]))
                        db.execute('UPDATE media SET tags=? WHERE id=?', (json.dumps(merged_tags, ensure_ascii=False), media_id))
        cover_names = (f'{stem_low}-poster.jpg', f'{stem_low}-fanart.jpg', f'{stem_low}.jpg', 'poster.jpg', 'fanart.jpg')
        if any(name in entries for name in cover_names):
            row = db.execute('SELECT custom_cover FROM media WHERE id=?', (media_id,)).fetchone()
            if row and (force or not row['custom_cover']):
                stem = path.stem
                cover_candidates = [
                    path.parent / f'{stem}-poster.jpg',
                    path.parent / f'{stem}-fanart.jpg',
                    path.parent / f'{stem}.jpg',
                    path.parent / 'poster.jpg',
                    path.parent / 'fanart.jpg',
                ]
                for cand in cover_candidates:
                    if cand.name.lower() not in entries or cand.is_symlink() or not cand.is_file():
                        continue
                    size = cand.stat().st_size
                    if size <= 0 or size > covers.MAX_BYTES:
                        continue
                    data = cand.read_bytes()
                    if not data.startswith(b'\xff\xd8\xff'):
                        continue
                    import uuid as _uuid
                    rel = f'covers/{_uuid.uuid4().hex}.jpg'
                    target = DATA / rel
                    target.parent.mkdir(parents=True, exist_ok=True)
                    target.write_bytes(data)
                    if force:
                        db.execute('UPDATE media SET custom_cover=?, updated_at=? WHERE id=?', (rel, time.time(), media_id))
                    else:
                        db.execute('UPDATE media SET custom_cover=?, updated_at=? WHERE id=? AND (custom_cover IS NULL OR custom_cover="")', (rel, time.time(), media_id))
                    changed = True
                    break
    except Exception:
        pass
    return changed


def scan_file(root_id: int, path: Path, cancelled=None, existing=None, resolved_path: str | None = None, thumbnails=None) -> bool:
    """Probe outside write transactions; refreshing technical metadata preserves user edits."""
    # Only the durable desktop service supports enqueueing inside the metadata
    # transaction. Legacy synchronous/component queues keep their submit API.
    atomic_thumbnails=isinstance(thumbnails,ThumbnailService)
    def scan_write():return thumbnails.scan_write(connection) if atomic_thumbnails else connection()
    def check_cancelled():
        if cancelled is not None and cancelled.is_set():raise ScanCancelled()
    check_cancelled()
    resolved = resolved_path or str(path.resolve())
    stat = path.stat()
    if existing is not None:
        old = existing.get(resolved)
    else:
        with read_connection() as db:
            old = db.execute("SELECT * FROM media WHERE path=?", (resolved,)).fetchone()
    old=identity_service.observe(root_id,Path(resolved),stat,dict(old) if old else None)
    if old and old.get('identity_review'):return False
    if not file_service.allow_scan(Path(resolved)):return False
    unchanged = old and old["modified"] == stat.st_mtime and old["size"] == stat.st_size
    if unchanged:
        needs_cover=not old["thumbnail"] or not valid_thumbnail(THUMBS / f"{old['id']}.jpg")
        enqueued=False
        if old["missing"] or old["root_id"] != root_id:
            with database_timing.scope('scan-media'),scan_write() as db:
                check_cancelled()
                db.execute("UPDATE media SET missing=0,root_id=? WHERE id=?", (root_id, old["id"]))
                if atomic_thumbnails and needs_cover:
                    thumbnails.jobs.schedule_in(db,old['id']);enqueued=True
                check_cancelled()
        if needs_cover:
            if thumbnails:
                if not enqueued:thumbnails.submit(path, old['id'], old['duration'] or 0, True)
            else:
                thumb = thumbnail(path, old["id"], old["duration"] or 0, force=True, cancelled=cancelled)
                if thumb:
                    with connection() as db:
                        db.execute("UPDATE media SET thumbnail=?,updated_at=? WHERE id=?", (thumb,time.time(),old["id"]))
        return False
    with scan_readiness.item() as observation:
        with background_read(path,cancelled):metadata = probe(path, cancelled)
        observation.probed()
        if not metadata["video_codec"]:
            raise ValueError("无法读取视频信息，请检查文件或 FFprobe")
        if media_identity.encoded(path.stat())!=media_identity.encoded(stat):raise ValueError('探测期间源文件变化，请重新扫描')
        title, kind, season, episode = parse_title(path)
        now = time.time()
        color = metadata.get('video_color') or {}
        color.update(source_modified=stat.st_mtime,source_size=stat.st_size)
        observation.ready()
        with database_timing.scope('scan-media') as trace,scan_write() as db:
            observation.writing(trace['scope_id'])
            check_cancelled()
            if media_identity.encoded(path.stat())!=media_identity.encoded(stat):raise ValueError('等待保存期间源文件变化，请重新扫描')
            if old:
                media_id = old["id"]
                db.execute("""UPDATE media SET root_id=?,name=?,ext=?,size=?,modified=?,duration=?,width=?,height=?,
                    video_codec=?,audio_tracks=?,subtitles=?,video_color=?,missing=0,updated_at=? WHERE id=?""",
                    (root_id,path.name,path.suffix.lower(),stat.st_size,stat.st_mtime,metadata["duration"],
                     metadata["width"],metadata["height"],metadata["video_codec"],json.dumps(metadata["audio_tracks"]),
                     json.dumps(metadata["subtitles"]),json.dumps(color),now,media_id))
            else:
                fresh_id=next_media_id(db)
                cur = db.execute("""INSERT INTO media(id,path,root_id,name,title,kind,season,episode,ext,size,modified,
                    duration,width,height,video_codec,audio_tracks,subtitles,video_color,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                    (fresh_id,resolved,root_id,path.name,title,kind,season,episode,path.suffix.lower(),stat.st_size,stat.st_mtime,
                     metadata["duration"],metadata["width"],metadata["height"],metadata["video_codec"],
                     json.dumps(metadata["audio_tracks"]),json.dumps(metadata["subtitles"]),json.dumps(color),now,now))
                media_id = cur.lastrowid
            db.execute('UPDATE media SET source_identity=? WHERE id=?',(media_identity.encoded(stat),media_id))
            series_library.assign(db,media_id)
            ingest_local_sidecar_metadata(db,media_id,path)
            if atomic_thumbnails:thumbnails.jobs.schedule_in(db,media_id)
            check_cancelled()
        observation.committed()
    if thumbnails:
        if not atomic_thumbnails:thumbnails.submit(path, media_id, metadata['duration'], True)
    else:
        thumb = thumbnail(path, media_id, metadata["duration"], force=True, cancelled=cancelled)
        if thumb:
            with database_timing.scope('cover-publish'),connection() as db:
                db.execute("UPDATE media SET thumbnail=?,updated_at=? WHERE id=?", (thumb,time.time(),media_id))
    return True


def process_thumbnail(expected, cancelled, gate):
    media_id=expected['media_id'];path=Path(expected['path']);errors=[]
    def unchanged():
        try:
            stat=path.stat()
            if stat.st_size!=expected['size'] or stat.st_mtime!=expected['modified']:return False
            with read_connection() as db:
                row=db.execute('''SELECT m.root_id,m.path,m.size,m.modified,m.missing,m.file_state,j.revision
                    FROM media m JOIN thumbnail_jobs j ON j.media_id=m.id WHERE m.id=?''',(media_id,)).fetchone()
                return row is not None and not row['missing'] and row['file_state']=='normal' and all(row[key]==expected[key] for key in ['root_id','path','size','modified','revision'])
        except OSError:return False
    if not unchanged():return False,'源文件已变化或不可读取，请刷新该目录后重试'
    with read_connection() as db:duration=db.execute('SELECT duration FROM media WHERE id=?',(media_id,)).fetchone()[0] or 0
    thumb=thumbnail(path,media_id,duration,force=True,cancelled=cancelled,publish_if=unchanged,
                    frame_time=expected.get('frame_time'),errors=errors,publish_gate=gate)
    with database_timing.scope('cover-publish'),gate:
        if cancelled.is_set():raise ScanCancelled()
        if thumb and unchanged():
            with connection() as db:
                if cancelled.is_set():raise ScanCancelled()  # May have waited for another writer.
                # The read snapshot may predate waiting for the writer. Reject
                # a superseded job atomically, not just in the preflight check.
                success=db.execute('''UPDATE media SET thumbnail=?,updated_at=? WHERE id=?
                    AND root_id IS ? AND path=? AND size IS ? AND modified IS ? AND missing=0 AND file_state='normal'
                    AND EXISTS(SELECT 1 FROM thumbnail_jobs WHERE media_id=? AND revision=? AND state='pending')''',
                    (thumb,time.time(),media_id,expected['root_id'],expected['path'],expected['size'],expected['modified'],
                     media_id,expected['revision'])).rowcount>0
                if success:
                    deleted=db.execute("DELETE FROM thumbnail_jobs WHERE media_id=? AND revision=? AND state='pending'",
                        (media_id,expected['revision'])).rowcount
                    if deleted!=1:raise sqlite3.IntegrityError('封面任务状态已变化，未完成提交')
                    if cancelled.is_set():raise ScanCancelled()
            # Only construct the receipt after connection() actually commits.
            return CommittedThumbnail() if success else (False,'索引已变化，请刷新目录后重试')
    return False,'\n'.join(errors)[-1600:] or '未能生成有效预览图；不代表视频无法播放'


def reconcile_scan_presence(root_id,found):
    """Read the completed root without holding the writer/save queue.

    Recheck every candidate in the write itself: file operations, relocation or
    another metadata update may have changed a row after the read snapshot.
    """
    with database_timing.scope('scan-reconcile'):
        with read_connection() as db:
            changes=[(int(row['path'] not in found),row['id'],root_id,row['path'],row['missing'],
                    row['source_identity'],row['size'],row['modified'])
                for row in db.execute("SELECT id,path,missing,source_identity,size,modified FROM media WHERE root_id=? AND file_state='normal'",(root_id,))
                if row['missing']!=int(row['path'] not in found)]
        if not changes:return 0
        with connection() as db:
            result=db.executemany('''UPDATE media SET missing=? WHERE id=? AND root_id=? AND path=?
                AND missing IS ? AND source_identity IS ? AND size IS ? AND modified IS ?
                AND file_state='normal' ''',changes)
            return result.rowcount


def scan_index_batch(paths):
    """At most 128 candidate paths, including records owned by an old root.

    Exact path lookup preserves relocation/nested-root reconciliation without
    retaining a whole-library dictionary or a long-lived WAL read transaction.
    """
    if not paths:return {}
    if len(paths)>128:raise ValueError('Scan index batch exceeds limit')
    with read_connection() as db:
        return {row['path']:dict(row) for row in db.execute(
            'SELECT path,id,root_id,modified,size,missing,thumbnail,duration,source_identity,file_state FROM media WHERE path IN ('+
            ','.join('?' for _ in paths)+')',paths)}


IGNORED_SCAN_DIRS = frozenset({
    '$recycle.bin', 'system volume information', '$winreagent',
    'config.msi', 'recovery', 'msocache', 'found.000',
    '.trashes', '.spotlight-v100', '.fseventsd',
})


def load_scan_ignore_dirs() -> frozenset[str]:
    extra: set[str] = set()
    try:
        with read_connection() as db:
            row = db.execute("SELECT value FROM preferences WHERE key='scanIgnoreDirs'").fetchone()
        if row:
            parsed = json.loads(row['value'])
            if isinstance(parsed, list):
                extra = {str(v).strip().lower() for v in parsed if isinstance(v, str) and v.strip()}
    except Exception:
        pass
    return IGNORED_SCAN_DIRS | extra


def run_scan(entries: list[dict], manager: ScanManager):
    ignored_dirs = load_scan_ignore_dirs()
    with read_connection() as db:
        # Registration/relocation already stores canonical absolute paths. Do
        # not re-resolve every offline root before processing the first video.
        all_roots = [(row['id'], Path(row['path'])) for row in db.execute("SELECT id,path FROM roots")]
    index = RootPathIndex(all_roots)
    manager.update(state='running')

    # No context exit joins the image worker: metadata completion is independent.
    with nullcontext(thumbnail_service) as thumbnails:
        for entry in entries:
            if manager.cancelled.is_set(): return
            root = Path(entry['path'])
            manager.update(current=str(root))
            if not root.is_dir():
                manager.error(root, '目录离线或无法访问，保留原有索引')
                continue
            thumbnails.activate(entry['id'])
            found = set()
            walk_failed = False

            def walk_error(error):
                nonlocal walk_failed
                walk_failed = True
                reason = '目录无访问权限；本次不会标记缺失视频' if isinstance(error, PermissionError) else '部分目录无法读取；本次不会标记缺失视频'
                manager.error(error.filename or root, reason)

            def plain_path(path):
                try:return not path.is_symlink() and not (getattr(path.lstat(),'st_file_attributes',0)&0x400)
                except OSError as exc:
                    walk_error(exc)
                    return False

            def process(path, resolved, existing):
                if manager.cancelled.is_set(): return
                try:
                    updated = scan_file(entry['id'], path, manager.cancelled, existing, resolved, thumbnails=thumbnails)
                except ScanCancelled:
                    return
                except Exception as exc:
                    manager.error(path, str(exc))
                    updated = False
                manager.advance(updated)

            workers = max(1, min(2, os.cpu_count() or 2))
            pending = set()
            with ThreadPoolExecutor(max_workers=workers, thread_name_prefix='avhub-scan') as executor:
                for directory, dirs, files in os.walk(root, onerror=walk_error):
                    if manager.cancelled.is_set(): break
                    # A separately registered subtree is scanned by its own root.
                    # Prune it here instead of traversing it repeatedly for every ancestor.
                    dirs[:] = [name for name in dirs if name.lower() not in ignored_dirs
                        and plain_path(Path(directory)/name)
                        and index.owner((Path(directory) / name).resolve()) in (None, entry['id'])]
                    for offset in range(0,len(files),128):
                        if manager.cancelled.is_set():break
                        candidates=[]
                        for name in files[offset:offset+128]:
                            if manager.cancelled.is_set():break
                            path=Path(directory)/name
                            if path.suffix.lower() not in VIDEO_EXTENSIONS or not plain_path(path):continue
                            resolved=path.resolve()
                            if index.owner(resolved) in (None,entry['id']):candidates.append((path,str(resolved)))
                        existing=scan_index_batch([resolved for _,resolved in candidates])
                        for path,resolved in candidates:
                            if manager.cancelled.is_set():break
                            found.add(resolved)
                            manager.discovered()
                            manager.update(current=str(path))
                            pending.add(executor.submit(process,path,resolved,existing))
                            while len(pending)>=workers*2 and not manager.cancelled.is_set():
                                done,pending=wait(pending,timeout=.2,return_when=FIRST_COMPLETED)
                                for future in done:future.result()
                if manager.cancelled.is_set():
                    for future in pending: future.cancel()
                else:
                    for future in pending: future.result()
            if manager.cancelled.is_set(): return
            if not walk_failed and root.is_dir():
                reconcile_scan_presence(entry['id'],found)
        manager.update(discovery_done=True)


def retry_scan_errors(failed_paths: list[str], manager: ScanManager):
    with read_connection() as db:
        all_roots = [(row['id'], Path(row['path'])) for row in db.execute("SELECT id,path FROM roots")]
    index = RootPathIndex(all_roots)
    manager.update(state='running')
    file_candidates: list[tuple[int, Path, str]] = []
    seen: set[str] = set()
    for raw in failed_paths:
        if manager.cancelled.is_set():
            return
        if not raw:
            continue
        path = Path(raw)
        try:
            if not path.exists():
                continue
            resolved = path.resolve()
        except OSError as exc:
            manager.error(path, str(exc))
            continue
        key = str(resolved)
        if key in seen:
            continue
        seen.add(key)
        owner = index.owner(resolved)
        if owner is None:
            continue
        if path.is_file() and path.suffix.lower() in VIDEO_EXTENSIONS:
            file_candidates.append((owner, path, key))
        elif path.is_dir():
            try:
                next(os.scandir(path), None)
            except OSError as exc:
                reason = '目录无访问权限' if isinstance(exc, PermissionError) else str(exc)
                manager.error(path, reason)
    for owner_id, _, _ in file_candidates:
        thumbnail_service.activate(owner_id)
    for offset in range(0, len(file_candidates), 128):
        if manager.cancelled.is_set():
            return
        chunk = file_candidates[offset:offset + 128]
        existing = scan_index_batch([resolved for _, _, resolved in chunk])
        for owner_id, path, resolved in chunk:
            if manager.cancelled.is_set():
                return
            manager.discovered()
            manager.update(current=str(path))
            try:
                updated = scan_file(owner_id, path, manager.cancelled, existing, resolved, thumbnails=thumbnail_service)
            except ScanCancelled:
                return
            except Exception as exc:
                manager.error(path, str(exc))
                updated = False
            manager.advance(updated)
    manager.update(discovery_done=True)


def row_dict(row: sqlite3.Row) -> dict[str, Any]:
    item = dict(row)
    # Legacy/restored indexes may have nullable technical metadata. Keep the
    # client contract stable without probing an offline source just to display it.
    item['ext'] = item.get('ext') or Path(item['path']).suffix.lower()
    for key in ("audio_tracks", "subtitles", "tags",'video_color'):
        item[key] = json.loads(item.get(key) or ('{}' if key=='video_color' else '[]'))
    item["thumbnail_url"] = f"/thumbs/{item['id']}?v={item.get('updated_at') or 0}" if item.get("thumbnail") or item.get('custom_cover') else None
    return item


playback = PlaybackManager(HLS)
SESSION_TOKEN = os.environ.get("AVHUB_SESSION_TOKEN", "")
SERVER_PORT = int(os.environ.get("AVHUB_PORT", "8765"))


def persist_scan_checkpoint(root_id, state):
    with database_timing.scope('scan-checkpoint'),connection() as db:
        if state == 'active':
            db.execute("INSERT INTO scan_checkpoint(id,root_id,updated_at) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET root_id=excluded.root_id,updated_at=excluded.updated_at",
                       (root_id, time.time()))
        elif state == 'interrupted':
            db.execute("UPDATE scan_checkpoint SET updated_at=? WHERE id=1", (time.time(),))
        else:
            db.execute("DELETE FROM scan_checkpoint WHERE id=1")


runtime_evidence=RuntimeEvidence(lambda:DATA)
database_timing.on_slow=lambda sample:runtime_evidence.capture('database-long-tail',sample)
scanner = ScanManager(persist_scan_checkpoint,runtime_evidence.capture)
@contextmanager
def thumbnail_connection():
    with database_timing.scope('cover-queue'),connection() as db:yield db


thumbnail_service = ThumbnailService(thumbnail_connection,process_thumbnail,read_connection,runtime_evidence.capture,
    scope=lambda:database_timing.current_scope())
data_jobs=DataJobs(lambda:DATA)
def native_sources():
    with read_connection() as db:paths={row['path'] for row in db.execute('SELECT path FROM media')}
    # A retained rollback may reference a prepared file imported as a media
    # source. Do not make that backup's source disappear during cache eviction.
    for path in (DATA/'backups').glob('before-restore-*.db'):
        try:
            with closing(sqlite3.connect(path.resolve().as_uri()+'?mode=ro',uri=True)) as db:
                paths.update(row[0] for row in db.execute('SELECT path FROM media'))
        except (OSError,sqlite3.DatabaseError):raise HTTPException(409,'回滚副本的源文件记录无法确认，暂不清理原画缓存')
    return paths
native_prepare=NativePrepare(lambda:DATA,native_sources)


@asynccontextmanager
async def background_lifespan(app):
    task=None
    async def sweep():
        ticks=0
        while True:
            await asyncio.sleep(10)
            ticks+=1
            # One transient OS/cache error must not stop the other maintenance
            # step or permanently retire the ten-second loop. No mutation is
            # replayed here: these are the existing idempotent sweeps only.
            await service_lifecycle.attempt('playback-sweep',playback.sweep)
            await service_lifecycle.attempt('data-sweep',data_jobs.sweep)
            if ticks%6==0 and os.environ.get('AVHUB_HEADLESS_TEST')!='1':
                await service_lifecycle.attempt('auto-backup',lambda:trigger_auto_backup(False))
    try:
        error=await service_lifecycle.attempt('covers-start',thumbnail_service.start,threaded=False)
        if error:raise error
        task=asyncio.create_task(sweep())
        yield
    finally:
        # Request both cancellations before waiting on any individual cleanup.
        failures=[]
        for name,operation in [('scan-pause',scanner.pause_for_shutdown),('covers-stop',thumbnail_service.request_stop)]:
            error=await service_lifecycle.attempt(name,operation,threaded=False)
            if error:failures.append((name,error))
        if task:
            task.cancel()
            try:await task
            except asyncio.CancelledError:pass
            except Exception as error:
                service_lifecycle.outcome('maintenance-stop',error);failures.append(('maintenance-stop',error))
        # Always attempt every independent owner, including after partial start.
        # Preserve failure evidence and report AFTER cleanup, never claim success
        # for a worker which explicitly returned False at its own join deadline.
        for name,operation in [('playback-close',playback.close),('native-close',native_prepare.close),
            ('scan-close',scanner.close),('covers-close',thumbnail_service.close),
            ('data-close',data_jobs.close),('recycle-close',recycle_service.close)]:
            error=await service_lifecycle.attempt(name,operation,require_completed=True)
            if error:failures.append((name,error))
        if failures:
            raise RuntimeError('后台组件清理未全部完成：'+', '.join(name for name,_ in failures)) from failures[0][1]


@asynccontextmanager
async def lifespan(app):
    startup_trace.mark('lifespan-start')
    with DB_LOCK:db_anchor.start(DB)
    startup_trace.mark('wal-anchor-ready')
    try:
        async with background_lifespan(app):yield
    finally:
        # Even worker startup/cleanup failures must not retain a library handle.
        def close_database():
            with DB_LOCK:db_anchor.close()
        await asyncio.to_thread(close_database)


bootstrap()
startup_trace.mark('file-recovery-start')
file_service=file_operations.FileOperations(connection,read_connection,(ROOT,APP_HOME,DATA,Path(os.environ.get('WINDIR','C:/Windows'))))
file_service.recover()
identity_service=media_identity.MediaIdentity(file_service,lambda p:parse_title(p)[0],sidecar_subtitles)
from .recycle_records import RecycleRecords
recycle_service=RecycleRecords(file_service)
recycle_service.recover()
startup_trace.mark('file-recovery-ready')
with connection() as db:
    checkpoint = db.execute("SELECT root_id FROM scan_checkpoint WHERE id=1").fetchone()
if checkpoint:
    scanner.restore_interrupted(checkpoint['root_id'])
app = FastAPI(title="AVHub", docs_url=None, redoc_url=None, lifespan=lifespan)
app.add_middleware(file_operations.FileReadFence,service=file_service)
PROFILE_PROGRESS = os.environ.get('AVHUB_PROFILE_PROGRESS') == '1'
if PROFILE_PROGRESS:
    from .progress_timing import ProgressTiming
    app.add_middleware(ProgressTiming)


@app.middleware("http")
async def protect_desktop_session(request: Request, call_next):
    reason = local_request_error(request, SERVER_PORT, bool(SESSION_TOKEN))
    response = JSONResponse({'detail': reason}, status_code=403) if reason else await desktop_response(request, call_next)
    response.headers.update(SECURITY_HEADERS)
    return response


async def desktop_response(request: Request, call_next):
    if not SESSION_TOKEN:
        return await call_next(request)
    if request.url.path == "/api/health" and request.method == "GET":
        return await call_next(request)
    is_app_entry = request.url.path == "/" and request.method == "GET"
    supplied = request.cookies.get("avhub_session", "") or request.headers.get("x-avhub-token", "")
    if not is_app_entry and not hmac.compare_digest(supplied, SESSION_TOKEN):
        return JSONResponse({"detail": "桌面会话无效，请重新启动 AVHub"}, status_code=403)
    response = await call_next(request)
    if is_app_entry:
        response.set_cookie("avhub_session", SESSION_TOKEN, httponly=True, samesite="strict", path="/")
    return response

class RootInput(BaseModel): path: str
class RelocateInput(BaseModel): path: str
class ProgressInput(BaseModel):
    progress: float = Field(ge=0, allow_inf_nan=False)
    watched: bool = False
    updated_at: float | None = Field(default=None, ge=0, allow_inf_nan=False)
class FavoriteInput(BaseModel): favorite: bool
class PlaybackActivityInput(BaseModel):
    owner: str = Field(pattern=r'^[a-f0-9]{32}$')
    playing: bool
    media_id:int|None=Field(default=None,ge=1)
    present:bool=True
    prepared:bool=False
    preparing:bool=False
class WatchedInput(BaseModel): watched: bool
class PreferencesInput(BaseModel):
    values: dict[str,Any] = Field(max_length=100)
    updated_at: float = Field(default_factory=lambda:time.time()*1000,ge=0,allow_inf_nan=False)
    import_only_missing: bool = False

@app.post('/api/playback/activity')
def playback_activity(value:PlaybackActivityInput):
    if not file_service.activity(value.owner,value.media_id,value.present):return {'ok':True}
    thumbnail_service.playback_activity(value.owner,value.playing)
    source=None
    if value.media_id and value.present:
        with read_connection() as db:
            row=db.execute('SELECT path FROM media WHERE id=?',(value.media_id,)).fetchone()
        if row:source=Path(row['path'])
    native_prepare.activity(value.owner,source,value.playing,value.present,value.prepared)
    background_reads.activity(value.owner,value.present and value.preparing)
    return {'ok':True}

class StorageCleanupInput(BaseModel):
    token: str = Field(pattern=r'^[a-f0-9]{64}$')
    rollback_days: int | None = Field(default=None,ge=7,le=3650)

@app.get('/api/storage')
def storage_status(rollback_days:Annotated[int|None,Query(ge=7,le=3650)]=None):
    return storage_management.public(storage_snapshot(rollback_days))


def storage_snapshot(rollback_days):
    with playback.lock:active=set(playback.sessions)
    # Keep restore exclusion, but never hold playback controls across inventory
    # traversal or immutable rollback SQLite reads.
    with DB_READ_GATE.read():return storage_management.plan(DATA,DB,rollback_days,active)

@app.post('/api/storage/cleanup')
def storage_cleanup(value:StorageCleanupInput):
    preview=storage_snapshot(value.rollback_days)
    if not hmac.compare_digest(preview['cleanup']['token'],value.token):raise HTTPException(409,'可清理内容已变化，请刷新预览后再确认')
    result={'ok':True,'removed':0,'freed_bytes':0,'skipped':0,'recoverable':False,'remaining':0}
    offset=0;backups=preview['_backups'];deadline=time.monotonic()+storage_management.CLEAN_REQUEST_SECONDS
    while offset<len(preview['_files']):
        end=min(len(preview['_files']),offset+storage_management.CLEAN_BATCH_FILES)
        batch={**preview,'_files':preview['_files'][offset:end],'_folders':preview['_folders'] if end==len(preview['_files']) else [],
               '_backups':backups,'_deadline':time.monotonic()+storage_management.CLEAN_BATCH_SECONDS}
        try:
            with scanner.lock,playback.lock,thumbnail_service.mutation(),DB_READ_GATE.read(),DB_LOCK,artwork_readers.lock:
                scanner.require_idle()
                if data_jobs.active:raise HTTPException(409,'请先完成数据备份或恢复任务')
                with closing(sqlite3.connect(DB.absolute().as_uri()+'?mode=ro',uri=True)) as db:
                    db.execute('BEGIN')
                    if offset==0:storage_management.validate(DATA,db,preview,set(playback.sessions))
                    else:storage_management.validate_batch(DATA,db,batch,set(playback.sessions))
                cleaned=storage_management.clean(DATA,batch)
                try:backups=storage_management.rollback_inventory(DATA)
                except OSError:result['stopped_reason']='无法核对回滚副本，已停止，请检查磁盘后刷新预览'
            offset+=cleaned['_processed']
            for key in ('removed','freed_bytes','skipped'):result[key]+=cleaned[key]
        except HTTPException as exc:
            if offset==0:raise
            result['stopped_reason']=exc.detail;break
        if result.get('stopped_reason') or time.monotonic()>=deadline:break
        storage_management.yield_batch()
    result['remaining']=len(preview['_files'])-offset
    return result


class MissingArtworkCleanupInput(BaseModel):
    token:str=Field(pattern=r'^[a-f0-9]{64}$')
    media_ids:list[Annotated[int,Field(ge=1)]]=Field(min_length=1,max_length=48)
    page:int=Field(default=1,ge=1)
    page_size:int=Field(default=24,ge=1,le=48)


def active_artwork_media(db):
    # Caller holds playback/preparation/file locks; no extra DB/read-gate nesting.
    now=time.monotonic()
    ids=set(file_service.readers)|set(file_service.pending)
    ids.update(value[0] for value in file_service.activities.values() if value[1]>now)
    if thumbnail_service.current:ids.add(thumbnail_service.current)
    sources={str(job.get('source')) for job in native_prepare.jobs.values() if job.get('state') in ('running','waiting','validating')}
    for session in playback.sessions.values():
        source=getattr(getattr(session,'indexed',None),'source',None)
        if source:sources.add(str(source))
        if session.process and isinstance(session.process.args,(tuple,list)):sources.update(str(arg) for arg in session.process.args)
    if sources:
        ids.update(row['id'] for row in db.execute("SELECT id,path FROM media WHERE missing=1 AND file_state='normal'") if row['path'] in sources)
    return ids


@app.get('/api/storage/missing-artwork')
def missing_artwork_status(page:Annotated[int,Query(ge=1)]=1,page_size:Annotated[int,Query(ge=1,le=48)]=24):
    return storage_management.public(missing_artwork_snapshot(page,page_size))


def missing_artwork_snapshot(page,page_size):
    with playback.lock,native_prepare.lock,file_service.lock,read_connection() as db:
        active=active_artwork_media(db)
    # Slow/offline filesystem checks must not hold the playback control locks.
    with read_connection() as db:
        db.execute('BEGIN')
        return missing_artwork.preview(DATA,db,page,page_size,active)


@app.post('/api/storage/missing-artwork/cleanup')
def missing_artwork_cleanup(value:MissingArtworkCleanupInput):
    # Expensive root enumeration and rollback DB reads are preflight, not
    # playback-control critical sections. Revalidate their evidence below.
    report=missing_artwork_snapshot(value.page,value.page_size)
    if not hmac.compare_digest(report['token'],value.token):raise HTTPException(409,'失效封面或目录状态已变化，请刷新预览后重新选择')
    # Keep restoration exclusive but allow concurrent original-file Range reads.
    # DB_LOCK protects backup snapshots; the artwork pin fence protects covers.
    with scanner.lock,playback.lock,native_prepare.lock,thumbnail_service.mutation(),file_service.lock,DB_READ_GATE.read(),DB_LOCK,artwork_readers.lock:
        scanner.require_idle();file_service.require_idle()
        if data_jobs.active:raise HTTPException(409,'请先完成数据备份或恢复任务')
        with connection() as db:
            missing_artwork.validate_snapshot(DATA,db,report,value.media_ids,active_artwork_media(db))
            return missing_artwork.clean(DATA,db,report,value.media_ids)
class PlaybackInput(BaseModel):
    client_token: str | None = Field(default=None, pattern=r'^[a-f0-9]{32}$')
    start: float = Field(default=0, ge=0, allow_inf_nan=False)
    seek_preroll: float = Field(default=0, ge=0, le=10, allow_inf_nan=False)
    indexed_ts: bool = False
    progressive_ts: bool = True
    indexed_remux: bool = False
    force_transcode: bool = False
    prefer_original: bool = False
    skip_direct: bool = False
    skip_prepared:bool=False
    quality: Literal['auto','compat','1080p','720p','480p'] = 'auto'
    allow_video_transcode:bool=False
    allow_audio_transcode:bool=False
    audio_track_index: int | None = Field(default=None, ge=0)
EditInput = MetadataInput
class PlaylistInput(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    media_id: int | None = Field(default=None, ge=1)
class PlaylistOrderInput(BaseModel): media_ids: list[int]
class PlaylistMoveInput(BaseModel):
    direction: Literal[-1,1]
    expected_revision: int = Field(ge=0)

@app.get('/api/preferences')
def get_preferences():
    with read_connection() as db:
        rows=db.execute('SELECT key,value FROM preferences WHERE key IN ('+','.join('?' for _ in GLOBAL_KEYS)+')',tuple(GLOBAL_KEYS))
        values={}
        for row in rows:
            try:values[row['key']]=validate_preference(row['key'],json.loads(row['value']))
            except (HTTPException,ValueError,TypeError):continue
        return {'values':values}

@app.get('/api/preferences/subtitle/{media_id}')
def get_subtitle_preference(media_id:int):
    with read_connection() as db:
        row=db.execute('SELECT value FROM preferences WHERE key=?',(f'subtitle.{media_id}',)).fetchone()
        try:value=validate_preference(f'subtitle.{media_id}',json.loads(row['value'])) if row else None
        except (HTTPException,ValueError,TypeError):value=None
        return {'value':value}


def native_prepare_enabled():
    with read_connection() as db:
        row=db.execute("SELECT value FROM preferences WHERE key='nativePrepare'").fetchone()
    try:return bool(row) and json.loads(row['value']) is True
    except (ValueError,TypeError):return False

@app.patch('/api/preferences')
def set_preferences(body:PreferencesInput):
    values={key:validate_preference(key,value) for key,value in body.values.items()}
    if 'subtitleAppearance' in values and isinstance(values['subtitleAppearance'], dict):
        set_bilingual_ass_style(values['subtitleAppearance'])
    with connection() as db:
        for key,value in values.items():
            if body.import_only_missing:
                db.execute('INSERT OR IGNORE INTO preferences VALUES(?,?,?)',(key,json.dumps(value),body.updated_at))
            else:
                db.execute('''INSERT INTO preferences VALUES(?,?,?) ON CONFLICT(key) DO UPDATE
                    SET value=excluded.value,updated_at=excluded.updated_at WHERE preferences.updated_at<=excluded.updated_at''',
                    (key,json.dumps(value),body.updated_at))
        # Return the accepted value, including when a stale/import-only write
        # was ignored. The transaction must commit before this receipt is sent.
        appearance_receipt = {}
        if 'appearance' in values:
            row = db.execute("SELECT value FROM preferences WHERE key='appearance'").fetchone()
            appearance_receipt['appearance'] = json.loads(row[0]) if row else None
    if 'nativePrepare' in values and not native_prepare_enabled():native_prepare.cancel_pending()
    return {'ok':True,**appearance_receipt}

class ScreenshotSettingsInput(BaseModel):
    directory: str = ''
    shortcut: Literal['C'] = 'C'

@app.get('/api/screenshots/settings')
def screenshot_settings():
    return screenshots.settings_info(DATA,connection)

@app.put('/api/screenshots/settings')
def save_screenshot_settings(body:ScreenshotSettingsInput):
    value=validate_preference('screenshots',body.model_dump())
    screenshots.destination(DATA,value)  # Reject an offline custom directory before persisting.
    # Explicit settings saves must still work after restoring a backup with a
    # later clock, while remaining newer than delayed legacy preference writes.
    with connection() as db:
        previous=db.execute("SELECT updated_at FROM preferences WHERE key='screenshots'").fetchone()
        stamp=max(time.time()*1000,previous[0]+1 if previous else 0)
        db.execute('''INSERT INTO preferences VALUES('screenshots',?,?) ON CONFLICT(key) DO UPDATE
                      SET value=excluded.value,updated_at=excluded.updated_at''',(json.dumps(value),stamp))
    return screenshot_settings()

@app.get('/api/screenshots/directory')
def screenshot_directory():
    return {'path':str(screenshots.destination(DATA,screenshots.preferences(connection),True))}

@app.post('/api/media/{media_id}/screenshot')
async def save_screenshot(media_id:int,request:Request,
                          time:Annotated[float,Query(ge=0,le=31536000,allow_inf_nan=False)],
                          capture_id:Annotated[str,Query(pattern=r'^[a-f0-9]{32}$')]):
    result = await screenshot_store.upload(request,DATA,read_connection,media_id,time,capture_id)
    try:
        src = Path(str(result.get('path') or ''))
        if src.is_file() and src.stat().st_size <= 8 * 1024 * 1024:
            gallery_dir = DATA / 'gallery' / str(media_id)
            gallery_dir.mkdir(parents=True, exist_ok=True)
            existing = [p for p in gallery_dir.iterdir() if p.is_file() and p.suffix.lower() in ('.jpg', '.png')]
            target = gallery_dir / f'cap_{capture_id[:12]}.png'
            if len(existing) < 12 and not target.exists():
                shutil.copy2(src, target)
    except OSError:
        pass
    return result

@app.get('/api/screenshots/{capture_id}')
def saved_screenshot(capture_id:str):
    if not re.fullmatch(r'[a-f0-9]{32}',capture_id):raise HTTPException(422,'截图标识无效')
    return screenshot_store.lookup(capture_id)

@app.get('/api/app-info')
def app_info():
    # Report the directory already chosen by the launcher; never select a new
    # location or write a probe file merely to show this information.
    return {'version':BUILD['version'],'build_id':BUILD['build_id'],'api_protocol':BUILD['api_protocol'],
            'data_directory':str(DATA),'frozen':FROZEN}


@app.get("/api/health")
def health():
    from .sqlite_runtime import status as sqlite_runtime_status
    engine=sqlite_runtime_status()
    result={"ok": True, "ffmpeg": Path(executable("ffmpeg")).is_file() or shutil.which(executable("ffmpeg")) is not None,
            "ffprobe": Path(executable("ffprobe")).is_file() or shutil.which(executable("ffprobe")) is not None,
            "data_dir": str(DATA), "frozen": FROZEN, "port": SERVER_PORT, **BUILD,
            "sqlite_runtime":{key:engine[key] for key in ('version','policy','verified')},
            "desktop_session": bool(SESSION_TOKEN),
            "renderer_test":not FROZEN and getattr(app.state,'renderer_test',False) is True,
            "session_id": hashlib.sha256(SESSION_TOKEN.encode()).hexdigest()[:16] if SESSION_TOKEN else None}
    startup_trace.ready()
    return result


@app.get('/api/diagnostics')
def diagnostics():
    result=diagnostics_report(DATA,DB,BUILD,bool(SESSION_TOKEN),FROZEN,
                              {name:executable(name) for name in ['ffmpeg','ffprobe']},playback)
    with read_connection() as db:
        result['thumbnail_jobs']={row['state']:row['count'] for row in db.execute('SELECT state,COUNT(*) AS count FROM thumbnail_jobs GROUP BY state')}
    result['database_timing']=database_timing.report()
    result['database_write_queue']=DB_LOCK.status()
    result['data_job_recovery']=dict(data_jobs.recovery)
    result['scan_readiness']=scan_readiness.report()
    result['database_lifecycle']=db_anchor.status()
    result['service_lifecycle']=service_lifecycle.report()
    result['background_reads']=background_reads.snapshot()
    result['thumbnail_service']=thumbnail_service.snapshot()
    result['runtime_evidence']=runtime_evidence.report()
    result['recycle_bridge']={**getattr(recycle_service.bridge,'stats',{}),'active':bool(getattr(recycle_service.bridge,'process',None))}
    result['recycle_snapshot']={**recycle_service.snapshot_metrics}
    return result


@app.post("/api/shutdown")
def shutdown_desktop(request: Request):
    if not SESSION_TOKEN or not hmac.compare_digest(request.headers.get("x-avhub-token", ""), SESSION_TOKEN):
        raise HTTPException(403, "无权关闭本地服务")
    server = getattr(app.state, "uvicorn_server", None)
    if server is None: raise HTTPException(503, "服务当前无法安全关闭")
    scanner.pause_for_shutdown()
    thumbnail_service.request_stop()
    threading.Thread(target=lambda: setattr(server, "should_exit", True), name="avhub-shutdown", daemon=True).start()
    return {"ok": True}


def file_bridge(request:Request):
    if not SESSION_TOKEN or not hmac.compare_digest(request.headers.get('x-avhub-token',''),SESSION_TOKEN):
        raise HTTPException(403,'文件写操作仅允许受信任的桌面接口')

class FilePermissionInput(BaseModel):
    rename:bool=False
    recycle:bool=False
    permanent_delete:bool=False
class FileActionInput(BaseModel):
    media_id:int=Field(ge=1)
    action:Literal['rename','recycle']
    stem:str|None=Field(default=None,max_length=255)
    preview_token:str|None=Field(default=None,pattern=r'^[a-f0-9]{32}$')
class FilePreviewInput(BaseModel):
    media_ids:list[int]=Field(min_length=1,max_length=500)
class FileResultInput(BaseModel):
    success:bool
    error:str=Field(default='',max_length=1000)
class RecycleRecordInput(BaseModel):
    action:Literal['restore','delete','clear']
    confirmed:bool=False
    preview_token:str|None=Field(default=None,pattern=r'^[a-f0-9]{32}$')
class RecyclePreviewInput(BaseModel):
    record_ids:list[str]=Field(min_length=1,max_length=500)
    action:Literal['restore','delete','clear']
class SourceDecisionInput(BaseModel):
    decision:Literal['keep','reset']
    signature:str=Field(pattern=r'^[a-f0-9]{64}$')

@contextmanager
def file_mutation(media_id=None):
    with scanner.lock,playback.lock,native_prepare.lock,thumbnail_service.mutation(),file_service.lock:
        scanner.require_idle()
        if data_jobs.active:raise HTTPException(409,'请先完成数据备份或恢复任务')
        if media_id is not None:file_source_busy(media_id)
        yield

def file_source_busy(media_id):
    # Caller holds the scan/playback/preparation/thumbnail/file-operation locks.
    with read_connection() as db:row=db.execute('SELECT path FROM media WHERE id=?',(media_id,)).fetchone()
    source=Path(row['path']) if row else None
    if thumbnail_service.current==media_id:raise HTTPException(409,'该文件正在生成封面，请稍后再试')
    if any(job.get('source')==str(source) and job.get('state') in ('running','waiting','validating') for job in native_prepare.jobs.values()):raise HTTPException(409,'该文件正在无损准备，请先取消任务')
    for session in playback.sessions.values():
        if getattr(getattr(session,'indexed',None),'source',None)==source or (session.process and str(source) in session.process.args):raise HTTPException(409,'播放任务仍持有该文件，请先关闭播放器')

@app.post('/api/file-operations/preview')
def preview_file_operations(body:FilePreviewInput,request:Request):
    file_bridge(request)
    if any(media_id<=0 or media_id>=2**53 for media_id in body.media_ids):raise HTTPException(422,'媒体标识无效')
    with file_mutation():return file_service.preview_recycle(body.media_ids,file_source_busy)

@app.delete('/api/file-operations/preview/{preview_token}')
def release_file_preview(preview_token:str,request:Request):
    file_bridge(request)
    with file_service.lock:file_service.previews.pop(preview_token,None)
    return {'ok':True}

@app.get('/api/file-permissions')
def file_permissions(ids:str):
    values=ids.split(',')
    if len(values)>100 or not all(value.isdecimal() and 0<int(value)<2**53 for value in values):raise HTTPException(422,'目录列表无效')
    return file_service.permissions([int(value) for value in values])

@app.put('/api/roots/{root_id}/file-permissions')
def set_file_permissions(root_id:int,body:FilePermissionInput,request:Request):
    file_bridge(request)
    with file_mutation():return file_service.authorize(root_id,body.rename,body.recycle,body.permanent_delete)

@app.get('/api/media/{media_id}/file-actions')
def file_action_info(media_id:int):return file_service.info(media_id)

@app.get('/api/file-operations')
def file_history(page:int=Query(1,ge=1)):return file_service.history(page)

@app.get('/api/file-states')
def file_states(page:int=Query(1,ge=1),state:Literal['all','missing','recycled','review','pending']='all'):
    return file_service.states(page,state)

@app.get('/api/recycle-records')
def recycle_records(page:int=Query(1,ge=1),q:str=Query('',max_length=200),refresh:bool=False):
    try:return recycle_service.list(page,q,refresh)
    except OSError as error:raise HTTPException(409,str(error)) from error

@app.get('/api/source-changes')
def source_changes(page:int=Query(1,ge=1)):return identity_service.list(page)

@app.get('/api/recycle-records/{op_id}/location')
def recycle_record_location(op_id:str):
    if not re.fullmatch(r'[a-f0-9]{32}',op_id):raise HTTPException(422,'回收记录标识无效')
    return recycle_service.location(op_id)

@app.post('/api/source-changes/{change_id}/resolve')
def resolve_source_change(change_id:str,body:SourceDecisionInput,request:Request):
    file_bridge(request)
    if not re.fullmatch(r'[a-f0-9]{32}',change_id):raise HTTPException(422,'来源记录标识无效')
    try:result=identity_service.resolve(change_id,body.decision,body.signature,probe,commit_source_decision,file_mutation)
    except OSError as error:raise HTTPException(409,'来源已变化或离线，请刷新媒体库：'+str(error)) from error
    with read_connection() as db:item=db.execute('SELECT * FROM media WHERE id=?',(result['media_id'],)).fetchone()
    if item:thumbnail_service.submit(Path(item['path']),item['id'],item['duration'] or 0,True)
    return result

@app.post('/api/recycle-records/preview')
def recycle_record_preview(body:RecyclePreviewInput,request:Request):
    file_bridge(request)
    if any(not re.fullmatch(r'[a-f0-9]{32}',value) for value in body.record_ids):raise HTTPException(422,'回收记录标识无效')
    try:return recycle_service.preview(body.record_ids,body.action)
    except OSError as error:raise HTTPException(409,str(error)) from error

@app.delete('/api/recycle-records/preview/{token}')
def release_recycle_record_preview(token:str,request:Request):
    file_bridge(request)
    with file_service.lock:recycle_service.previews.pop(token,None)
    return {'ok':True}

@app.post('/api/recycle-records/{op_id}/recheck')
def recheck_recycle_record(op_id:str,request:Request):
    file_bridge(request)
    if not re.fullmatch(r'[a-f0-9]{32}',op_id):raise HTTPException(422,'回收记录标识无效')
    return recycle_service.recheck(op_id)

@app.post('/api/recycle-records/{op_id}')
def recycle_record_action(op_id:str,body:RecycleRecordInput,request:Request):
    file_bridge(request)
    if not re.fullmatch(r'[a-f0-9]{32}',op_id):raise HTTPException(422,'回收记录标识无效')
    try:return recycle_service.execute(op_id,body.action,body.confirmed,body.preview_token,file_mutation)
    except (OSError,sqlite3.DatabaseError) as error:
        uncertain=recycle_service.unresolved_check(op_id)
        raise HTTPException(409,('操作结果未确认，请先核对：' if uncertain else '文件操作未完成：')+str(error)) from error

@app.post('/api/media/{media_id}/recheck-file')
def recheck_file(media_id:int,request:Request):
    file_bridge(request)
    with file_mutation(media_id):return file_service.recheck(media_id)

@app.post('/api/media/{media_id}/forget-missing')
def forget_missing(media_id:int,request:Request):
    file_bridge(request)
    with file_mutation(media_id):return file_service.forget_missing(media_id)

@app.post('/api/file-operations')
def execute_file_action(body:FileActionInput,request:Request):
    file_bridge(request)
    with file_mutation(body.media_id):
        if body.action=='rename':
            try:return file_service.rename(body.media_id,body.stem)
            except OSError:raise HTTPException(409,'文件被占用或权限不足，重命名未完成；请查看操作记录')
        return file_service.prepare(body.media_id,'recycle',preview_token=body.preview_token)

@app.post('/api/file-operations/{op_id}/verify')
def verify_file_action(op_id:str,request:Request):
    file_bridge(request);return file_service.verify(op_id)

@app.post('/api/file-operations/{op_id}/result')
def finish_file_action(op_id:str,body:FileResultInput,request:Request):
    file_bridge(request);return file_service.finish(op_id,body.success,body.error)

@app.get("/api/roots")
def roots(check_available: bool = True):
    with read_connection() as db: entries = [dict(x) for x in db.execute("SELECT * FROM roots ORDER BY path")]
    return [{**entry, 'available': Path(entry['path']).is_dir() if check_available else None} for entry in entries]

@app.get('/api/roots/status')
def root_status(ids: str = Query(..., pattern=r'^\d+(,\d+)*$', max_length=1024)):
    values = list(dict.fromkeys(int(value) for value in ids.split(',')))
    if len(values) > 100: raise HTTPException(422, '单次最多检查 100 个目录')
    with read_connection() as db:
        entries = [dict(row) for row in db.execute(
            f"SELECT id,path FROM roots WHERE id IN ({','.join('?' for _ in values)})", values)]
    return [{**entry, 'available': Path(entry['path']).is_dir()} for entry in entries]

@app.post("/api/roots", status_code=201)
def add_root(body: RootInput):
    path = Path(body.path).expanduser()
    if not path.is_dir(): raise HTTPException(400, "目录不存在或无法访问")
    # Resolve once at registration, including Windows 8.3 aliases. The scan
    # trie relies on this contract and must not probe every offline root/file.
    path = path.resolve()
    with scanner.lock, connection() as db:
        scanner.require_idle()
        file_service.require_idle()
        db.execute("INSERT OR IGNORE INTO roots(path,added_at) VALUES(?,?)", (str(path), time.time()))
        row = db.execute("SELECT * FROM roots WHERE path=?", (str(path),)).fetchone()
    return dict(row)

@app.delete("/api/roots/{root_id}")
def remove_root(root_id: int):
    with scanner.lock, thumbnail_service.mutation(), connection() as db:
        scanner.require_idle()
        file_service.require_idle()
        db.execute('DELETE FROM root_file_permissions WHERE root_id=?',(root_id,))
        db.execute("DELETE FROM roots WHERE id=?", (root_id,)); db.execute("UPDATE media SET missing=1 WHERE root_id=?", (root_id,))
        db.execute('DELETE FROM thumbnail_jobs WHERE root_id=?',(root_id,))
    return {"ok": True}


@app.post("/api/roots/{root_id}/relocate")
def relocate_root(root_id: int, body: RelocateInput):
    target = Path(body.path).expanduser()
    if not target.is_dir(): raise HTTPException(400, "新目录不存在或无法访问")
    target = target.resolve()
    with scanner.lock, thumbnail_service.mutation(), DB_LOCK, connection() as db:
        scanner.require_idle()
        file_service.require_idle()
        db.execute('DELETE FROM root_file_permissions WHERE root_id=?',(root_id,))
        root = db.execute("SELECT * FROM roots WHERE id=?", (root_id,)).fetchone()
        if not root: raise HTTPException(404, "原媒体目录不存在")
        old = Path(root["path"]).resolve()
        if target == old: raise HTTPException(400, "新旧目录相同")
        if target == old or old in target.parents or target in old.parents:
            raise HTTPException(400, "新旧目录不能互相包含")
        duplicate = db.execute("SELECT id FROM roots WHERE path=? AND id<>?", (str(target), root_id)).fetchone()
        if duplicate: raise HTTPException(409, "该目录已在媒体库中")
        rows = db.execute("SELECT id,path FROM media WHERE root_id=?", (root_id,)).fetchall()
        replacements = []
        for row in rows:
            try:
                relative = Path(row["path"]).resolve().relative_to(old)
            except ValueError:
                continue
            new_path = str((target / relative).resolve())
            conflict = db.execute("SELECT id FROM media WHERE path=? AND id<>?", (new_path, row["id"])).fetchone()
            if conflict: raise HTTPException(409, f"新目录中存在重复索引：{relative}")
            replacements.append((new_path, int(not (target / relative).is_file()), row["id"]))
        db.execute("UPDATE roots SET path=? WHERE id=?", (str(target), root_id))
        db.executemany("UPDATE media SET path=?,missing=? WHERE id=?", replacements)
        db.execute('DELETE FROM thumbnail_jobs WHERE root_id=?',(root_id,))
    return {"id": root_id, "path": str(target), "available": True, "relocated": len(replacements)}



@app.get("/api/backup")
def create_backup(full: bool = False, thumbnails: bool = False):
    backup_dir = DATA / "backups"
    backup_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
    destination = backup_dir / f"avhub-backup-{stamp}.{'zip' if full else 'db'}"
    snapshot=backup_dir/f'.snapshot-{uuid.uuid4().hex}.db' if full else destination
    try:
        with backup_snapshot(snapshot):
            if full:library_backup.create(destination,snapshot,DATA,thumbnails,valid_thumbnail,build=BUILD,open_image=open_backup_image)
    except Exception as exc:
        destination.unlink(missing_ok=True)
        raise HTTPException(500, f"创建备份失败：{exc}") from exc
    finally:
        if full:snapshot.unlink(missing_ok=True)
    return FileResponse(destination, filename=destination.name, media_type="application/zip" if full else "application/vnd.sqlite3",
                        background=BackgroundTask(destination.unlink, missing_ok=True))


AUTO_BACKUP_RETENTION = 7


def _list_auto_backups() -> list[dict[str, Any]]:
    auto_dir = DATA / "auto-backups"
    if not auto_dir.is_dir():
        return []
    entries: list[dict[str, Any]] = []
    for p in auto_dir.iterdir():
        try:
            if not p.is_file() or p.is_symlink() or not p.name.startswith("avhub-auto-") or p.suffix != ".db":
                continue
            st = p.stat()
            entries.append({"name": p.name, "size": st.st_size, "modified": int(st.st_mtime * 1000)})
        except OSError:
            continue
    entries.sort(key=lambda item: item["modified"], reverse=True)
    return entries


@app.get("/api/backup/auto")
def list_auto_backups():
    items = _list_auto_backups()
    today_prefix = f"avhub-auto-{datetime.now().strftime('%Y%m%d')}-"
    today_done = any(it["name"].startswith(today_prefix) for it in items)
    return {
        "retention": AUTO_BACKUP_RETENTION,
        "today_done": today_done,
        "total_bytes": sum(it["size"] for it in items),
        "items": items,
    }


@app.post("/api/backup/auto")
def trigger_auto_backup(force: bool = False):
    if scanner.busy():
        return {"ok": False, "created": False, "skipped": "scanning", "items": _list_auto_backups()}
    with read_connection() as db:
        media_count = int(db.execute("SELECT COUNT(*) FROM media").fetchone()[0])
    if media_count == 0 and not force:
        return {"ok": True, "created": False, "skipped": "empty", "items": _list_auto_backups()}
    existing = _list_auto_backups()
    today_prefix = f"avhub-auto-{datetime.now().strftime('%Y%m%d')}-"
    if not force and any(it["name"].startswith(today_prefix) for it in existing):
        return {"ok": True, "created": False, "skipped": "today_exists", "items": existing}
    auto_dir = DATA / "auto-backups"
    auto_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    dest = auto_dir / f"avhub-auto-{stamp}.db"
    if dest.exists():
        dest = auto_dir / f"avhub-auto-{stamp}-{uuid.uuid4().hex[:4]}.db"
    try:
        with backup_snapshot(dest):
            pass
    except Exception as exc:
        dest.unlink(missing_ok=True)
        raise HTTPException(500, f"自动备份失败：{exc}") from exc
    items = _list_auto_backups()
    for stale in items[AUTO_BACKUP_RETENTION:]:
        try:
            (auto_dir / stale["name"]).unlink(missing_ok=True)
        except OSError:
            pass
    items = _list_auto_backups()
    return {
        "ok": True,
        "created": True,
        "name": dest.name,
        "retention": AUTO_BACKUP_RETENTION,
        "total_bytes": sum(it["size"] for it in items),
        "items": items,
    }


def _build_nfo_xml(row: dict, actors: list[str]) -> str:
    import xml.etree.ElementTree as ET

    def add(parent, tag: str, value):
        text = str(value).strip() if value is not None else ''
        if text:
            el = ET.SubElement(parent, tag)
            el.text = text
            return el
        return None

    is_episode = row.get('kind') == 'episode' or (
        row.get('media_type') in ('series', 'anime') and row.get('episode') is not None
    )
    root = ET.Element('episodedetails' if is_episode else 'movie')
    display_title = row.get('localized_title') or row.get('title') or row.get('name') or ''
    add(root, 'title', display_title)
    if row.get('original_title') and row.get('original_title') != display_title:
        add(root, 'originaltitle', row.get('original_title'))
    if row.get('number'):
        add(root, 'num', row['number'])
        uid = add(root, 'uniqueid', row['number'])
        if uid is not None:
            uid.set('type', 'avhub')
            uid.set('default', 'true')
    if row.get('year') and int(row['year']) > 0:
        add(root, 'year', int(row['year']))
    if row.get('release_date'):
        add(root, 'premiered', row['release_date'])
        add(root, 'releasedate', row['release_date'])
    duration = float(row.get('duration') or 0)
    if duration > 0:
        add(root, 'runtime', max(1, round(duration / 60)))
    add(root, 'plot', row.get('overview'))
    if row.get('user_note'):
        add(root, 'outline', row.get('user_note'))
        add(root, 'avhub_note', row.get('user_note'))
    add(root, 'studio', row.get('studio') or row.get('maker'))
    add(root, 'label', row.get('label'))
    add(root, 'director', row.get('director'))
    if row.get('rating') is not None and int(row['rating']) > 0:
        add(root, 'userrating', min(10, int(row['rating']) * 2))
    if row.get('watched'):
        add(root, 'watched', 'true')
        add(root, 'playcount', 1)
    if is_episode:
        if row.get('season') is not None:
            add(root, 'season', int(row['season']))
        if row.get('episode') is not None:
            add(root, 'episode', int(row['episode']))
    raw_tags = row.get('tags') or '[]'
    try:
        tags = json.loads(raw_tags) if isinstance(raw_tags, str) else list(raw_tags)
    except Exception:
        tags = []
    for tag in tags:
        if isinstance(tag, str) and tag.strip():
            add(root, 'genre', tag.strip())
            add(root, 'tag', tag.strip())
    for actor_name in actors:
        if actor_name and actor_name.strip():
            actor_el = ET.SubElement(root, 'actor')
            add(actor_el, 'name', actor_name.strip())
    if row.get('width') or row.get('height') or row.get('video_codec') or duration > 0:
        fileinfo = ET.SubElement(root, 'fileinfo')
        details = ET.SubElement(fileinfo, 'streamdetails')
        video = ET.SubElement(details, 'video')
        add(video, 'codec', row.get('video_codec'))
        if row.get('width'):
            add(video, 'width', int(row['width']))
        if row.get('height'):
            add(video, 'height', int(row['height']))
        if duration > 0:
            add(video, 'durationinseconds', int(round(duration)))
        try:
            a_tracks = json.loads(row.get('audio_tracks') or '[]') if isinstance(row.get('audio_tracks'), str) else (row.get('audio_tracks') or [])
            if isinstance(a_tracks, list):
                for tr in a_tracks[:4]:
                    if isinstance(tr, dict):
                        audio_el = ET.SubElement(details, 'audio')
                        add(audio_el, 'codec', tr.get('codec') or tr.get('codec_name'))
                        if tr.get('channels'):
                            add(audio_el, 'channels', int(tr['channels']))
                        add(audio_el, 'language', tr.get('language'))
        except Exception:
            pass
    ET.indent(root, space='  ')
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + ET.tostring(root, encoding='unicode') + '\n'


@app.get('/api/export/nfo')
def export_nfo_archive(only_matched: bool = False, media_ids: str = ''):
    import io
    import zipfile

    id_list: list[int] = []
    if media_ids.strip():
        for part in media_ids.split(','):
            part = part.strip()
            if part.isdigit() and int(part) > 0:
                id_list.append(int(part))
        id_list = list(dict.fromkeys(id_list))[:500]
        if not id_list:
            raise HTTPException(400, '媒体 ID 参数无效')

    with read_connection() as db:
        roots = {int(r['id']): Path(r['path']) for r in db.execute('SELECT id, path FROM roots').fetchall()}
        clauses = ['m.missing = 0']
        params: list[int] = []
        if only_matched:
            clauses.append("c.metadata_status = 'matched'")
        if id_list:
            placeholders = ','.join('?' for _ in id_list)
            clauses.append(f'm.id IN ({placeholders})')
            params.extend(id_list)
        where = ' AND '.join(clauses)
        rows = db.execute(
            f'''SELECT m.id, m.path, m.root_id, m.name, m.title, m.kind, m.season, m.episode,
                       m.duration, m.width, m.height, m.video_codec, m.audio_tracks, m.rating, m.watched, m.user_note, m.tags,
                       c.media_type, c.metadata_status, c.number, c.maker, c.label, c.studio,
                       c.director, c.release_date, c.overview, c.original_title, c.localized_title, c.year
                FROM media m
                LEFT JOIN media_catalog_meta c ON c.media_id = m.id
                WHERE {where}
                ORDER BY m.id ASC''',
            params,
        ).fetchall()
        actor_rows = db.execute(
            'SELECT ma.media_id, a.name FROM media_actors ma JOIN actors a ON a.id = ma.actor_id ORDER BY ma.media_id ASC, ma.position ASC'
        ).fetchall()
    actors_by_media: dict[int, list[str]] = {}
    for ar in actor_rows:
        actors_by_media.setdefault(int(ar['media_id']), []).append(str(ar['name']))

    used_names: set[str] = set()
    manifest_items: list[dict] = []
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, mode='w', compression=zipfile.ZIP_DEFLATED) as zf:
        for r in rows:
            item = dict(r)
            mid = int(item['id'])
            media_path = Path(item['path'])
            root_path = roots.get(int(item['root_id'])) if item.get('root_id') is not None else None
            rel_nfo: str | None = None
            if root_path:
                try:
                    rel = media_path.relative_to(root_path).with_suffix('.nfo')
                    root_label = re.sub(r'[<>:"/\\|?*]+', '_', root_path.name or f'root-{item["root_id"]}').strip('._ ') or f'root-{item["root_id"]}'
                    rel_nfo = f'nfo/{root_label}/{rel.as_posix()}'
                except ValueError:
                    rel_nfo = None
            if not rel_nfo:
                stem = re.sub(r'[<>:"/\\|?*]+', '_', media_path.stem or f'media-{mid}').strip('._ ') or f'media-{mid}'
                rel_nfo = f'nfo/{stem}.nfo'
            candidate = rel_nfo
            suffix = 2
            while candidate.lower() in used_names:
                p = Path(rel_nfo)
                candidate = f'{p.parent.as_posix()}/{p.stem}_{suffix}.nfo'
                suffix += 1
            used_names.add(candidate.lower())
            xml_text = _build_nfo_xml(item, actors_by_media.get(mid, []))
            zf.writestr(candidate, xml_text.encode('utf-8'))
            manifest_items.append({'media_id': mid, 'nfo_path': candidate, 'source_name': item['name']})
        manifest = {
            'format': 'kodi-jellyfin-emby-nfo',
            'exported_at': datetime.now().isoformat(timespec='seconds'),
            'only_matched': only_matched,
            'total_exported': len(manifest_items),
            'items': manifest_items,
        }
        zf.writestr('manifest.json', json.dumps(manifest, ensure_ascii=False, indent=2).encode('utf-8'))
    return Response(
        content=buf.getvalue(),
        media_type='application/zip',
        headers={
            'Content-Disposition': 'attachment; filename="avhub-nfo-export.zip"',
            'X-AVHub-Export-Count': str(len(manifest_items)),
        },
    )


def validate_backup(path: Path) -> None:
    try:
        db = sqlite3.connect(path.absolute().as_uri()+'?mode=ro', uri=True)
        try:
            integrity = db.execute("PRAGMA quick_check").fetchone()
            if not integrity or integrity[0] != "ok": raise ValueError("数据库完整性检查失败")
            tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            if not {"roots", "media", "playlists", "playlist_items"}.issubset(tables):
                raise ValueError("文件不是有效的 AVHub 媒体库备份")
            columns = {row[1] for row in db.execute("PRAGMA table_info(media)")}
            if not {"id", "path", "title", "progress", "favorite"}.issubset(columns):
                raise ValueError("备份版本过旧或结构不完整")
        finally: db.close()
    except sqlite3.DatabaseError as exc:
        raise ValueError("无法读取备份数据库") from exc


@app.post("/api/backup/restore")
async def restore_backup(request: Request):
    if scanner.busy(): raise HTTPException(409, "扫描期间不能恢复备份")
    backup_dir = DATA / "backups"
    backup_dir.mkdir(parents=True, exist_ok=True)
    # Cancellation/disconnect must also remove incomplete application uploads.
    staging=Path(tempfile.mkdtemp(prefix='restore-',dir=backup_dir))
    uploaded=staging/'upload';total=0
    try:
        with uploaded.open('xb') as handle:
            async for chunk in request.stream():
                total+=len(chunk)
                if total>library_backup.MAX_ARCHIVE:raise HTTPException(413,'完整备份不能超过 2 GB')
                handle.write(chunk)
        return await run_in_threadpool(prepare_restore,uploaded,staging)
    finally:
        # An owned, freshly created staging directory only; never a source root.
        shutil.rmtree(staging,ignore_errors=True)


def prepare_restore(uploaded:Path,staging:Path):
    images=None
    try:
        with uploaded.open('rb') as file:prefix=file.read(16)
        if prefix.startswith(b'PK'):
            uploaded,images=library_backup.unpack(uploaded,staging/'unpacked',validate_backup,valid_thumbnail)
        else:
            if uploaded.stat().st_size>library_backup.MAX_DATABASE:raise HTTPException(413,'数据库备份不能超过 512 MB')
            validate_backup(uploaded)
    except ValueError as exc:raise HTTPException(400,str(exc)) from exc
    try:return install_library_backup(uploaded,images,staging)
    except HTTPException:raise
    except ValueError as exc:raise HTTPException(400,str(exc)) from exc
    except (OSError,sqlite3.DatabaseError) as exc:
        raise HTTPException(503,'恢复未完成，已尝试回滚并保留恢复前数据库；请检查数据目录或磁盘后再试') from exc


def install_library_backup(uploaded:Path,images=None,staging=None,reserve=None):
    backup_dir=DATA/'backups'
    rollback = backup_dir / f"before-restore-{datetime.now().strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:8]}.db"
    new_covers=[];old_thumbnails=[]
    with scanner.lock, playback.lock, thumbnail_service.mutation(), file_service.lock, DB_READ_GATE.write(), DB_LOCK, db_anchor.suspend():
        scanner.require_idle()
        file_service.require_idle()
        if file_service.readers or any(value[1]>time.monotonic() for value in file_service.activities.values()):raise HTTPException(409,'请先关闭正在打开的视频再恢复媒体库')
        old_scan_job=scanner.snapshot()
        if playback.sessions: raise HTTPException(409, "请先关闭正在播放的视频再恢复备份")
        # Reserve the commit's peak before touching the live DB or artwork.
        # Inspection's upload/unpack budget alone does not cover rollback and
        # replaced-thumbnail staging. A budget failure must precede mutation.
        with closing(sqlite3.connect(DB.absolute().as_uri()+'?mode=ro',uri=True)) as current:
            additional=current.execute('PRAGMA page_count').fetchone()[0]*current.execute('PRAGMA page_size').fetchone()[0]
        for relative in images or ():
            if relative.startswith('covers/'):additional+=(uploaded.parent/relative).stat().st_size
            elif (old:=DATA/relative).exists():
                if old.is_symlink() or old.resolve()!=DATA.resolve()/relative:raise ValueError('缩略图位置含链接，恢复已取消')
                additional+=old.stat().st_size
        if reserve:reserve(additional)
        elif shutil.disk_usage(DATA).free<128*1024**2+additional:raise OSError('恢复所需磁盘空间不足，尚未修改媒体库')
        live = sqlite3.connect(DB)
        saved = sqlite3.connect(rollback)
        try: live.backup(saved)
        finally: saved.close(); live.close()
        try:
            if images is not None:
                # Cover UUIDs are remapped, so another library cannot overwrite
                # current covers. Old covers remain available to the rollback DB.
                with closing(sqlite3.connect(uploaded)) as db:
                    # Keep restored thumbnail references NULL until their new
                    # files are published. A crash cannot show the old library's
                    # same-ID image, or pair an old DB with new thumbnail bytes.
                    db.execute('UPDATE media SET thumbnail=NULL')
                    for relative in sorted(images):
                        source=uploaded.parent/relative
                        if relative.startswith('covers/'):
                            target=DATA/'covers'/f'{uuid.uuid4().hex}.jpg';target.parent.mkdir(parents=True,exist_ok=True)
                            if target.parent.resolve().parent!=DATA.resolve():raise ValueError('封面目录位置含外部链接，恢复已取消')
                            with source.open('rb') as input_file,target.open('xb') as output:
                                new_covers.append(target);shutil.copyfileobj(input_file,output)
                            db.execute('UPDATE media SET custom_cover=? WHERE custom_cover=?',(f'covers/{target.name}',relative))
                    db.commit()
            source = sqlite3.connect(uploaded.absolute().as_uri()+'?mode=ro', uri=True)
            live = sqlite3.connect(DB)
            try:
                source.backup(live)
                live.execute("PRAGMA wal_checkpoint(TRUNCATE)")
            finally: live.close(); source.close()
            bootstrap()
            with connection() as db:
                db.execute('DELETE FROM root_file_permissions')
                db.execute("UPDATE file_operations SET state='review',error='从备份恢复的未完成操作需要人工核对' WHERE state='prepared'")
                db.execute("UPDATE recycle_actions SET state='review',error='从备份恢复的未完成操作需要核对结果，不会自动执行' WHERE state IN ('prepared','dispatched')")
                db.execute("UPDATE media SET file_state='review',missing=1 WHERE file_state='pending'")
                if images is not None:
                    for relative in sorted(name for name in images if name.startswith('thumbnails/')):
                        target=DATA/relative
                        if target.is_symlink() or target.parent.resolve().parent!=DATA.resolve():raise ValueError('缩略图位置含链接，恢复已取消')
                        previous=None
                        if target.exists():
                            previous=staging/'previous-thumbnails'/target.name;previous.parent.mkdir(parents=True,exist_ok=True)
                            shutil.copyfile(target,previous)
                        temporary=target.with_name(f'.restore-{uuid.uuid4().hex}.jpg')
                        try:
                            shutil.copyfile(uploaded.parent/relative,temporary);temporary.replace(target)
                            old_thumbnails.append((target,previous))
                        finally:temporary.unlink(missing_ok=True)
                        db.execute('UPDATE media SET thumbnail=? WHERE id=?',(relative,int(target.stem)))
                db.execute('DELETE FROM thumbnail_jobs')
                if images is None:
                    db.execute("ATTACH DATABASE ? AS before_restore", (str(rollback),))
                    db.execute("""UPDATE media SET thumbnail=NULL WHERE thumbnail IS NOT NULL
                        AND NOT EXISTS (SELECT 1 FROM before_restore.media AS old
                          WHERE old.id=media.id AND old.path=media.path
                          AND old.size IS NOT NULL AND old.modified IS NOT NULL
                          AND old.size IS media.size AND old.modified IS media.modified
                          AND old.thumbnail IS NOT NULL)""")
                    old_columns={row[1] for row in db.execute('PRAGMA before_restore.table_info(media)')}
                    if 'custom_cover' in old_columns:
                        db.execute('''UPDATE media SET custom_cover=NULL WHERE custom_cover IS NOT NULL
                            AND NOT EXISTS (SELECT 1 FROM before_restore.media old WHERE old.id=media.id AND old.path=media.path
                            AND old.custom_cover=media.custom_cover AND old.size IS media.size AND old.modified IS media.modified)''')
                    else:db.execute('UPDATE media SET custom_cover=NULL')
                for row in db.execute('SELECT id,custom_cover FROM media WHERE custom_cover IS NOT NULL').fetchall():
                    path=covers.owned_path(DATA,row['custom_cover'])
                    if not path or not valid_thumbnail(path):db.execute('UPDATE media SET custom_cover=NULL WHERE id=?',(row['id'],))
                for row in db.execute("SELECT id,thumbnail FROM media WHERE thumbnail IS NOT NULL").fetchall():
                    if not valid_thumbnail(THUMBS / f"{row['id']}.jpg"):
                        db.execute("UPDATE media SET thumbnail=NULL WHERE id=?", (row["id"],))
            file_service.reload_blocked()
            recycle_service.invalidate()
            thumbnail_service.reload_control()
            with connection() as db:checkpoint=db.execute('SELECT root_id FROM scan_checkpoint WHERE id=1').fetchone()
            if checkpoint:scanner.restore_interrupted(checkpoint['root_id'])
            else:scanner.job=None
        except Exception:
            source = sqlite3.connect(rollback.absolute().as_uri()+'?mode=ro', uri=True)
            live = sqlite3.connect(DB)
            try: source.backup(live)
            finally: live.close(); source.close()
            file_service.reload_blocked()
            for target,previous in old_thumbnails:
                if previous:shutil.copyfile(previous,target)
                else:target.unlink(missing_ok=True)
            for target in new_covers:target.unlink(missing_ok=True)
            scanner.job=old_scan_job
            thumbnail_service.reload_control()
            raise
    return {"ok": True, "message": "媒体库已恢复，请检查目录状态并重新扫描",'full':images is not None}

class BackupJobInput(BaseModel):
    full: bool = True
    thumbnails: bool = False


@contextmanager
def backup_snapshot(snapshot,check=lambda:None,reserve=lambda size:None):
    # Restore exclusion remains for the job, not the ordinary writer queue.
    # Pin immutable manual-cover names before edits can discard old references.
    with DB_READ_GATE.read(),ExitStack() as pins:
        with DB_LOCK:
            with closing(sqlite3.connect(DB)) as source,closing(sqlite3.connect(snapshot)) as target:
                reserve(source.execute('PRAGMA page_count').fetchone()[0]*source.execute('PRAGMA page_size').fetchone()[0])
                source.backup(target,pages=256,progress=lambda *_:check())
                references=[row[0] for row in target.execute('SELECT DISTINCT custom_cover FROM media WHERE custom_cover IS NOT NULL')]
            paths=[path for relative in references if (path:=covers.owned_path(DATA,relative))]
            pins.enter_context(artwork_readers.pin(paths))
        try:yield
        finally:
            pins.close()
            # A concurrent edit may have retired a pinned cover. Recheck after
            # releasing the pins; ordinary/current references stay untouched.
            with suppress(OSError,sqlite3.DatabaseError):
                with closing(sqlite3.connect(DB.absolute().as_uri()+'?mode=ro',uri=True)) as db:
                    for relative in references:covers.discard(db,DATA,relative)


@contextmanager
def open_backup_image(path,row):
    source=None
    try:
        # backup_snapshot already owns restore exclusion. Do not nest a read
        # gate: a waiting restore writer would deadlock a reentrant reader.
        with DB_LOCK,covers.reader_lock:
            # Same-ID automatic thumbnails can be republished for a changed
            # source. Omit those instead of associating the wrong image with
            # the immutable database snapshot. Manual covers have unique names.
            current=True
            if path.parent==THUMBS:
                with closing(sqlite3.connect(DB.absolute().as_uri()+'?mode=ro',uri=True)) as db:
                    live=db.execute('SELECT path,size,modified,thumbnail FROM media WHERE id=?',(row[0],)).fetchone()
                current=live is not None and tuple(live)==(*row[3:],row[2])
            if current:
                if path.is_symlink() or path.resolve()!=DATA.resolve()/path.relative_to(DATA):raise ValueError('封面位置含链接，备份已取消')
                source=path.open('rb')
        yield source
    finally:
        if source:source.close()


def build_backup_job(job,value):
    snapshot=job.folder/'library.db';destination=job.folder/('avhub-library.zip' if value.full else 'avhub-backup.db')
    job.progress('snapshot',0,1)
    with backup_snapshot(snapshot,job.check,job.reserve):
        job.progress('snapshot',1,1)
        if value.full:library_backup.create(destination,snapshot,DATA,value.thumbnails,valid_thumbnail,job.progress,job.check,BUILD,open_backup_image,job.reserve)
        else:snapshot.replace(destination)
    return {'filename':destination.name,'bytes':destination.stat().st_size}

@app.post('/api/data-jobs/backup',status_code=202)
def start_backup_job(value:BackupJobInput):
    job=data_jobs.allocate('backup');data_jobs.run(job,lambda current:build_backup_job(current,value));return job.public()

def inspect_backup_job(job):
    uploaded=job.folder/'upload'
    with uploaded.open('rb') as file:full=file.read(16).startswith(b'PK')
    build=None
    if full:
        database,images=library_backup.unpack(uploaded,job.folder/'unpacked',validate_backup,valid_thumbnail,job.progress,job.check,job.reserve)
        import zipfile
        with zipfile.ZipFile(uploaded) as archive:build=json.loads(archive.read('manifest.json')).get('build')
    else:
        if uploaded.stat().st_size>library_backup.MAX_DATABASE:raise HTTPException(413,'数据库备份不能超过 512 MB')
        job.progress('database-check',0,1);validate_backup(uploaded);database=uploaded;images=None
    job.database=database;job.images=images;job.check()
    job.progress('directories',0,1)
    result=backup_summary(database,full,build)
    with read_connection() as db:result['current_media']=db.execute('SELECT COUNT(*) FROM media').fetchone()[0]
    job.progress('directories',1,1);return result

@app.post('/api/data-jobs/inspect',status_code=202)
async def start_inspect_job(request:Request):
    job=data_jobs.allocate('inspect');total=0
    try:
        job.progress('uploading')
        with (job.folder/'upload').open('xb') as file:
            async for chunk in request.stream():
                total+=len(chunk)
                if total>library_backup.MAX_ARCHIVE:raise HTTPException(413,'完整备份不能超过 2 GB')
                job.reserve(len(chunk))
                file.write(chunk)
        data_jobs.run(job,inspect_backup_job);return job.public()
    except BaseException:
        job.cancelled.set();job.state='cancelled';data_jobs.remove_files(job)
        with data_jobs.lock:
            if data_jobs.active==job.id:data_jobs.active=None
        raise

@app.get('/api/data-jobs/{identity}')
def data_job_status(identity:str):return data_jobs.get(identity).public()

@app.post('/api/data-jobs/{identity}/cancel')
def cancel_data_job(identity:str):return data_jobs.cancel(identity)

@app.post('/api/data-jobs/{identity}/restore',status_code=202)
def commit_data_job(identity:str):
    scanner.require_idle()
    file_service.require_idle()
    def commit(job):
        job.progress('committing')
        try:return install_library_backup(job.database,job.images,job.folder,job.reserve)
        except (OSError,sqlite3.DatabaseError) as exc:raise HTTPException(503,'恢复未完成，已尝试回滚并保留恢复前数据库；请检查磁盘或权限') from exc
    return data_jobs.commit(identity,commit).public()

@app.get('/api/data-jobs/{identity}/download')
def download_data_job(identity:str):
    job=data_jobs.get(identity)
    with job.lock:
        if job.kind!='backup' or job.state!='ready' or job.cancelled.is_set():raise HTTPException(409,'备份尚未准备好')
        path=job.folder/job.result['filename'];job.pins+=1
    def release():
        with job.lock:job.pins-=1;job.touched=time.monotonic()
    class PinnedFileResponse(FileResponse):
        async def __call__(self,scope,receive,send):
            try:await super().__call__(scope,receive,send)
            finally:release()
    return PinnedFileResponse(path,filename=path.name,media_type='application/zip' if path.suffix=='.zip' else 'application/vnd.sqlite3')

@app.post("/api/scan", status_code=202)
def scan(root_id: int | None = None):
    with scanner.lock:
        file_service.require_idle()
        with connection() as db:
            entries = [dict(x) for x in db.execute("SELECT * FROM roots WHERE (? IS NULL OR id=?)", (root_id,root_id))]
        if not entries: raise HTTPException(400, "请先添加有效的视频目录")
        return scanner.start(root_id, lambda manager: run_scan(entries, manager))

@app.post("/api/scan/resume", status_code=202)
def resume_scan():
    with scanner.lock:
        file_service.require_idle()
        job = scanner.snapshot()
        if not job or job.get('state') != 'interrupted':
            raise HTTPException(409, "没有可继续的中断扫描")
        root_id = job.get('root_id')
        with connection() as db:
            entries = [dict(x) for x in db.execute("SELECT * FROM roots WHERE (? IS NULL OR id=?)", (root_id,root_id))]
        if not entries:
            with connection() as db: db.execute("DELETE FROM scan_checkpoint WHERE id=1")
            raise HTTPException(400, "原扫描目录已不存在，请重新添加目录后刷新媒体库")
        return scanner.start(root_id, lambda manager: run_scan(entries, manager))

@app.get("/api/scan")
def scan_status():
    return scanner.snapshot()

@app.post("/api/scan/cancel")
def cancel_scan():
    return scanner.cancel()

@app.post("/api/scan/pause")
def pause_scan():
    return scanner.pause_for_shutdown()

@app.post("/api/scan/clear-errors")
def clear_scan_errors():
    return scanner.clear_errors()

@app.post("/api/scan/retry-errors", status_code=202)
def retry_scan_error_items():
    with scanner.lock:
        file_service.require_idle()
        scanner.require_idle()
        job = scanner.snapshot()
        if not job or not job.get('errors'):
            raise HTTPException(400, "当前没有可重试的扫描错误")
        failed_paths = list(dict.fromkeys(
            item['path'] for item in job['errors'] if isinstance(item, dict) and item.get('path')
        ))
        if not failed_paths:
            raise HTTPException(400, "当前没有可重试的文件路径")
        return scanner.start(job.get('root_id'), lambda manager: retry_scan_errors(failed_paths, manager))

@app.get('/api/thumbnails')
def thumbnail_status():
    return thumbnail_service.snapshot()


@app.post('/api/thumbnails/pause')
def pause_thumbnails():
    return thumbnail_service.pause()


@app.post('/api/thumbnails/resume')
def resume_thumbnails():
    return thumbnail_service.pause(False)


class ThumbnailPriority(BaseModel):
    ids: list[int] = Field(max_length=120)


@app.post('/api/thumbnails/priority')
def thumbnail_priority(body: ThumbnailPriority):
    thumbnail_service.prioritize(list(dict.fromkeys(body.ids)))
    return {'ok':True}


@app.get('/api/thumbnails/versions')
def thumbnail_versions(ids: str = Query(...,pattern=r'^\d+(,\d+)*$',max_length=2048)):
    values=list(dict.fromkeys(int(value) for value in ids.split(',')))
    if len(values)>120:raise HTTPException(422,'单次最多检查 120 个封面')
    with read_connection() as db:
        rows=db.execute(f"SELECT * FROM media WHERE id IN ({','.join('?' for _ in values)})",values)
        return [{'id':row['id'],'thumbnail_url':row_dict(row)['thumbnail_url']} for row in rows]


@app.get('/api/thumbnails/failed')
def failed_thumbnails(page: int = Query(1,ge=1),page_size: int = Query(20,ge=1,le=50)):
    with read_connection() as db:
        db.execute('BEGIN')
        total=db.execute("SELECT COUNT(*) FROM thumbnail_jobs WHERE state='failed'").fetchone()[0]
        page=min(page,max(1,(total+page_size-1)//page_size))
        rows=db.execute('''SELECT j.media_id,m.title,j.last_error,j.attempted_at,j.frame_time
            FROM thumbnail_jobs j JOIN media m ON m.id=j.media_id WHERE j.state='failed'
            ORDER BY j.attempted_at DESC,j.media_id LIMIT ? OFFSET ?''',(page_size,(page-1)*page_size))
        return {'items':[dict(row) for row in rows],'total':total,'page':page,'pages':max(1,(total+page_size-1)//page_size)}


@app.get('/api/media/{media_id}/thumbnail')
def media_thumbnail_status(media_id: int):
    item=media_record(media_id)
    with read_connection() as db:row=db.execute('SELECT state,last_error,frame_time,attempted_at FROM thumbnail_jobs WHERE media_id=?',(media_id,)).fetchone()
    result=dict(row) if row else {'state':'idle','last_error':'','frame_time':None,'attempted_at':0}
    return {**result,'thumbnail_url':item['thumbnail_url']}


class ThumbnailRetry(BaseModel):
    frame_time: float | None = Field(default=None,ge=0,allow_inf_nan=False)


@app.post('/api/media/{media_id}/thumbnail/retry')
def retry_thumbnail(media_id: int, body: ThumbnailRetry):
    item=media_record(media_id)
    if item['missing']:raise HTTPException(409,'视频已离线，请先重新定位或刷新目录')
    if body.frame_time is not None and item['duration'] and body.frame_time>=item['duration']:
        raise HTTPException(400,'截图时间必须小于视频时长')
    try:stat=Path(item['path']).stat()
    except OSError:raise HTTPException(409,'源文件离线或不可读取')
    if stat.st_size!=item['size'] or stat.st_mtime!=item['modified']:
        raise HTTPException(409,'源文件已变化，请先刷新该目录')
    with thumbnail_service.gate,connection() as db:
        current=db.execute('SELECT * FROM media WHERE id=? AND missing=0',(media_id,)).fetchone()
        if not current or any(current[key]!=item[key] for key in ['path','root_id','size','modified']):
            raise HTTPException(409,'索引已变化，请刷新后重试')
        if not db.execute('SELECT 1 FROM roots WHERE id=?',(current['root_id'],)).fetchone():
            raise HTTPException(409,'媒体目录已移除，请重新添加后扫描')
        db.execute('''INSERT INTO thumbnail_jobs(media_id,root_id,path,size,modified,revision,frame_time,priority)
            VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(media_id) DO UPDATE SET root_id=excluded.root_id,
            path=excluded.path,size=excluded.size,modified=excluded.modified,revision=excluded.revision,
            state='pending',attempted_at=0,last_error='',frame_time=excluded.frame_time,priority=excluded.priority,ready_at=0''',
            (media_id,current['root_id'],current['path'],current['size'],current['modified'],uuid.uuid4().hex,body.frame_time,time.time()))
        # The revision fence rejects the old decode even if it finishes right now.
    thumbnail_service.wake.set()
    return media_thumbnail_status(media_id)


@app.post('/api/updates/check')
def check_updates():
    from .updates import check
    return check(BUILD['version'])

@app.get("/api/media")
def media(q: str = "", view: str = "all", favorite: bool = False, unwatched: bool = False,
          kind: Literal['video','movie','episode'] | None = None,
          media_type: Literal['movie','series','anime','documentary','jav','other'] | None = None,
          metadata_status: Literal['matched','unmatched','conflict','failed'] | None = None,
          genre: str = "", exclude_genre: str = "", actor: str = "", maker: str = "", label: str = "", series: str = "", date_from: str = "",
          format_ext: str = "", watch_status: Literal['all','watched','unwatched'] = 'all',
          rating_filter: Literal['5','4plus','rated','unrated'] | None = None,
          duration_band: Literal['short','medium','long'] | None = None,
          size_band: Literal['small','medium','large','huge'] | None = None,
          hdr_only: Literal['yes'] | None = None,
          resolution: Literal['8K','4K','QHD','FHD','HD','SD'] | None = None,
          has_subtitles: Literal['yes','no','zh','foreign'] | None = None,
          has_note: Literal['yes'] | None = None,
          root_id: int | None = None, folder: str = '', recursive: bool = True, limit: int = Query(300, ge=1, le=1000),
          page: int | None = Query(None, ge=1), page_size: int = Query(48, ge=1, le=120),
          sort: Literal['recent','recent_asc','added','added_asc','modified_desc','modified_asc','name','name_desc','duration_desc','duration_asc','resolution_desc','resolution_asc','size_desc','size_asc','rating_desc','rating_asc','year_desc','year_asc','number_asc','number_desc','release_date_asc','release_date_desc','maker_asc','maker_desc'] = 'recent'):
    sql = "SELECT * FROM media WHERE missing=0"; args: list[Any] = []
    if q:
        literal_query = q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        sql += " AND (title LIKE ? ESCAPE '\\' OR name LIKE ? ESCAPE '\\' OR tags LIKE ? ESCAPE '\\' OR user_note LIKE ? ESCAPE '\\' OR EXISTS (SELECT 1 FROM main.media_catalog_meta c WHERE c.media_id=media.id AND (c.number LIKE ? ESCAPE '\\' OR c.normalized_number LIKE ? ESCAPE '\\' OR c.localized_title LIKE ? ESCAPE '\\')))"
        args += [f"%{literal_query}%"] * 7
    if view == "movies": sql += " AND kind='movie'"
    if view == "series": sql += " AND kind='episode'"
    if kind: sql += " AND kind=?"; args.append(kind)
    if media_type:
        if media_type == 'other':
            sql += " AND ((EXISTS (SELECT 1 FROM media_catalog_meta c WHERE c.media_id=media.id AND c.media_type='other')) OR (NOT EXISTS (SELECT 1 FROM media_catalog_meta c WHERE c.media_id=media.id) AND kind='video'))"
        else:
            sql += " AND EXISTS (SELECT 1 FROM media_catalog_meta c WHERE c.media_id=media.id AND c.media_type=?)"; args.append(media_type)
    if metadata_status:
        if metadata_status == 'unmatched':
            sql += " AND (NOT EXISTS (SELECT 1 FROM media_catalog_meta c WHERE c.media_id=media.id) OR EXISTS (SELECT 1 FROM media_catalog_meta c WHERE c.media_id=media.id AND c.metadata_status='unmatched'))"
        else:
            sql += " AND EXISTS (SELECT 1 FROM media_catalog_meta c WHERE c.media_id=media.id AND c.metadata_status=?)"; args.append(metadata_status)
    if genre:
        sql += " AND EXISTS (SELECT 1 FROM json_each(media.tags) WHERE json_each.value=?)"; args.append(genre)
    if exclude_genre:
        sql += " AND NOT EXISTS (SELECT 1 FROM json_each(media.tags) WHERE json_each.value=?)"; args.append(exclude_genre)
    if actor:
        sql += " AND EXISTS (SELECT 1 FROM media_actors ma JOIN actors a ON a.id=ma.actor_id WHERE ma.media_id=media.id AND a.name=?)"; args.append(actor)
    if maker:
        sql += " AND EXISTS (SELECT 1 FROM media_catalog_meta c WHERE c.media_id=media.id AND c.maker=?)"; args.append(maker)
    if label:
        sql += " AND EXISTS (SELECT 1 FROM media_catalog_meta c WHERE c.media_id=media.id AND c.label=?)"; args.append(label)
    if series:
        sql += " AND EXISTS (SELECT 1 FROM main.media_source_records sr WHERE sr.media_id=media.id AND json_extract(sr.fields_json,'$.seriesName')=?)"; args.append(series)
    if date_from:
        sql += " AND EXISTS (SELECT 1 FROM media_catalog_meta c WHERE c.media_id=media.id AND c.release_date>=?)"; args.append(date_from)
    if view == "continue": sql += " AND progress>0 AND watched=0"
    if view == "history": sql += " AND last_played>0"
    if format_ext:
        normalized_ext = format_ext.lower()
        if not normalized_ext.startswith('.'): normalized_ext = '.' + normalized_ext
        if normalized_ext not in VIDEO_EXTENSIONS: raise HTTPException(400, "不支持的媒体格式筛选")
        sql += " AND ext=?"; args.append(normalized_ext)
    if root_id is not None: sql += " AND root_id=?"; args.append(root_id)
    folder = relative_folder(folder)
    if folder or not recursive:
        if root_id is None: raise HTTPException(400, '请先选择媒体目录')
        with read_connection() as db:
            root = db.execute('SELECT path FROM roots WHERE id=?', (root_id,)).fetchone()
        if not root: raise HTTPException(404, '媒体目录不存在')
        clause, folder_args = directory_clause(directory_prefix(root['path'], folder), recursive)
        sql += ' AND ' + clause; args += folder_args
    if favorite: sql += " AND favorite=1"
    if unwatched or watch_status == 'unwatched': sql += " AND watched=0"
    elif watch_status == 'watched': sql += " AND watched=1"
    if duration_band == 'short': sql += " AND duration>0 AND duration<=1800"
    elif duration_band == 'medium': sql += " AND duration>1800 AND duration<=5400"
    elif duration_band == 'long': sql += " AND duration>5400"
    if size_band == 'small': sql += " AND size>0 AND size<1073741824"
    elif size_band == 'medium': sql += " AND size>=1073741824 AND size<4294967296"
    elif size_band == 'large': sql += " AND size>=4294967296 AND size<10737418240"
    elif size_band == 'huge': sql += " AND size>=10737418240"
    if hdr_only == 'yes':
        sql += " AND (video_color LIKE '%\"hdr\": true%' OR video_color LIKE '%\"hdr\":true%' OR video_color LIKE '%smpte2084%' OR video_color LIKE '%arib-std-b67%')"
    if has_subtitles in {'yes', 'no', 'zh', 'foreign'}:
        sub_root = DATA / 'subtitles'
        any_att: list[int] = []
        zh_att: list[int] = []
        if sub_root.is_dir():
            zh_pat = re.compile(r'(?:^|[._\-\s])(zh|chs|cht|zho|chi|cn|sc|tc|bilingual)(?:$|[._\-\s])|中文|简体|繁体|双语', re.I)
            try:
                for ent in sub_root.iterdir():
                    if not ent.is_dir() or not ent.name.isdigit():
                        continue
                    mid = int(ent.name)
                    try:
                        files = [f.name for f in ent.iterdir() if f.is_file() and f.suffix.lower() in {'.srt', '.ass', '.ssa', '.vtt'}]
                    except OSError:
                        continue
                    if files:
                        any_att.append(mid)
                        if any(zh_pat.search(fn) for fn in files):
                            zh_att.append(mid)
            except OSError:
                pass
        has_emb = "(subtitles IS NOT NULL AND subtitles != '' AND subtitles != '[]')"
        emb_zh = "(subtitles LIKE '%\"zh%' OR subtitles LIKE '%\"chi%' OR subtitles LIKE '%\"zho%' OR subtitles LIKE '%\"chs%' OR subtitles LIKE '%\"cht%' OR subtitles LIKE '%中文%' OR subtitles LIKE '%简体%' OR subtitles LIKE '%繁体%' OR subtitles LIKE '%雙語%' OR subtitles LIKE '%双语%')"
        any_clause = f"({has_emb} OR id IN ({','.join(map(str, any_att))}))" if any_att else has_emb
        zh_clause = f"({emb_zh} OR id IN ({','.join(map(str, zh_att))}))" if zh_att else emb_zh
        if has_subtitles == 'yes':
            sql += f" AND {any_clause}"
        elif has_subtitles == 'no':
            sql += f" AND NOT {any_clause}"
        elif has_subtitles == 'zh':
            sql += f" AND {zh_clause}"
        elif has_subtitles == 'foreign':
            sql += f" AND {any_clause} AND NOT {zh_clause}"
    if rating_filter == '5':
        sql += " AND rating=5"
    elif rating_filter == '4plus':
        sql += " AND rating>=4"
    elif rating_filter == 'rated':
        sql += " AND rating IS NOT NULL AND rating>0"
    elif rating_filter == 'unrated':
        sql += " AND (rating IS NULL OR rating=0)"
    if has_note == 'yes':
        sql += " AND user_note IS NOT NULL AND TRIM(user_note) != ''"
    if resolution:
        if resolution not in media_order.RESOLUTION_BANDS: raise HTTPException(400,'不支持的分辨率筛选')
        low,high=media_order.RESOLUTION_BANDS[resolution]
        sql += f' AND ({media_order.SHORT_EDGE})>=?'; args.append(low)
        if high is not None:
            sql += f' AND ({media_order.SHORT_EDGE})<?'; args.append(high)
    catalog_orders = {
        'number_asc': "COALESCE((SELECT NULLIF(c.normalized_number,'') FROM main.media_catalog_meta c WHERE c.media_id=media.id),'')='', (SELECT c.normalized_number FROM main.media_catalog_meta c WHERE c.media_id=media.id) ASC, id ASC",
        'number_desc': "COALESCE((SELECT NULLIF(c.normalized_number,'') FROM main.media_catalog_meta c WHERE c.media_id=media.id),'')='', (SELECT c.normalized_number FROM main.media_catalog_meta c WHERE c.media_id=media.id) DESC, id ASC",
        'release_date_asc': "COALESCE((SELECT NULLIF(c.release_date,'') FROM main.media_catalog_meta c WHERE c.media_id=media.id),'')='', (SELECT c.release_date FROM main.media_catalog_meta c WHERE c.media_id=media.id) ASC, id ASC",
        'release_date_desc': "COALESCE((SELECT NULLIF(c.release_date,'') FROM main.media_catalog_meta c WHERE c.media_id=media.id),'')='', (SELECT c.release_date FROM main.media_catalog_meta c WHERE c.media_id=media.id) DESC, id ASC",
        'rating_desc': "(rating IS NULL OR rating<=0), rating DESC, id ASC",
        'rating_asc': "(rating IS NULL OR rating<=0), rating ASC, id ASC",
        'year_desc': "COALESCE(NULLIF((SELECT c.year FROM main.media_catalog_meta c WHERE c.media_id=media.id),0),0)=0, COALESCE((SELECT c.year FROM main.media_catalog_meta c WHERE c.media_id=media.id),0) DESC, id ASC",
        'year_asc': "COALESCE(NULLIF((SELECT c.year FROM main.media_catalog_meta c WHERE c.media_id=media.id),0),0)=0, COALESCE((SELECT c.year FROM main.media_catalog_meta c WHERE c.media_id=media.id),0) ASC, id ASC",
        'maker_asc': "COALESCE((SELECT NULLIF(c.maker,'') FROM main.media_catalog_meta c WHERE c.media_id=media.id),'')='', (SELECT c.maker FROM main.media_catalog_meta c WHERE c.media_id=media.id) COLLATE NOCASE ASC, id ASC",
        'maker_desc': "COALESCE((SELECT NULLIF(c.maker,'') FROM main.media_catalog_meta c WHERE c.media_id=media.id),'')='', (SELECT c.maker FROM main.media_catalog_meta c WHERE c.media_id=media.id) COLLATE NOCASE DESC, id ASC",
    }
    order = catalog_orders.get(sort) or media_order.ORDERS[sort]
    # Keep the legacy list endpoint compatible; new clients always supply page.
    if not isinstance(page, int):
        with read_connection() as db:
            return [row_dict(x) for x in db.execute(sql + ' ORDER BY ' + order + ' LIMIT ?', [*args,limit])]
    with read_connection() as db:
        db.execute('BEGIN')
        # Contains searches cannot use the recent-order index to match text.
        # For a whole-library search, counting in physical row order avoids
        # random heap lookups through that index. Selective matches then sort a
        # small result set; broad matches retain indexed order and bounded LIMIT.
        search_scan = bool(q) and view == 'all' and root_id is None and media_type is None and metadata_status is None and not genre and not exclude_genre and not actor and not maker and not label and not series and not date_from and not favorite and not unwatched and watch_status == 'all' and not format_ext and not duration_band and not size_band and not hdr_only and not resolution and not has_subtitles and not rating_filter and not has_note
        count_sql = sql.replace('FROM media', 'FROM media NOT INDEXED', 1) if search_scan else sql
        matching_ids = None
        if search_scan:
            total, matching_ids = media_search.count_and_ids(db, count_sql, args)
            singleton_id = matching_ids[0] if total == 1 else None
        else:
            # A bare id is unambiguous ONLY for exactly one match. Filtered
            # searches retain their selective indexes and original count path.
            count_select = 'SELECT COUNT(*),id' if q else 'SELECT COUNT(*)'
            counted = db.execute(count_sql.replace('SELECT *', count_select, 1), args).fetchone()
            total = counted[0]
            singleton_id = counted[1] if q and total == 1 else None
        pages = max(1, (total + page_size - 1) // page_size)
        page = min(page, pages)
        if total==0:
            rows=[]  # Counting already proved empty in this read snapshot.
        elif q and total==1:
            rows=db.execute('SELECT * FROM media WHERE id=?',(singleton_id,))
        elif matching_ids is not None:
            # A bounded set of IDs avoids evaluating LIKE again. NOT INDEXED
            # still permits integer primary-key lookups, then the usual sort.
            placeholders = ','.join('?' for _ in matching_ids)
            rows = db.execute('SELECT * FROM media NOT INDEXED WHERE id IN (' + placeholders +
                ') ORDER BY ' + order + ' LIMIT ? OFFSET ?',
                [*matching_ids, page_size, (page-1)*page_size])
        else:
            rows = db.execute(sql + ' ORDER BY ' + order + ' LIMIT ? OFFSET ?', [*args,page_size,(page-1)*page_size])
        items = [row_dict(x) for x in rows]
        if items:
            ph = ','.join('?' for _ in items)
            meta_rows = {
                r['media_id']: dict(r)
                for r in db.execute(
                    f"SELECT media_id,media_type,metadata_status,number,normalized_number,maker,studio,release_date,localized_title,year FROM main.media_catalog_meta WHERE media_id IN ({ph})",
                    [item['id'] for item in items],
                )
            }
            for item in items:
                meta = meta_rows.get(item['id'])
                if meta:
                    item['catalog_media_type'] = meta['media_type']
                    item['catalog_metadata_status'] = meta['metadata_status']
                    item['catalog_number'] = meta['number']
                    item['catalog_normalized_number'] = meta['normalized_number']
                    item['catalog_maker'] = meta['maker']
                    item['catalog_studio'] = meta['studio']
                    item['catalog_release_date'] = meta['release_date']
                    item['catalog_localized_title'] = meta['localized_title']
                    item['catalog_year'] = meta['year']
        return {'items': items, 'total':total, 'page':page, 'page_size':page_size, 'pages':pages}


@app.get('/api/roots/{root_id}/folders')
def media_folders(root_id: int, folder: str = '', q: str = '', page: int = Query(1, ge=1),
                  page_size: int = Query(60, ge=1, le=100), focus: str = ''):
    folder = relative_folder(folder)
    with read_connection() as db:
        db.execute('BEGIN')
        root = db.execute('SELECT path FROM roots WHERE id=?', (root_id,)).fetchone()
        if not root: raise HTTPException(404, '媒体目录不存在')
        prefix = directory_prefix(root['path'], folder)
        clause, args = directory_clause(prefix)
        cte = f'''WITH descendants AS (
            SELECT substr(path,?) AS rest FROM media WHERE root_id=? AND missing=0 AND {clause}
          ), children AS (
            SELECT substr(rest,1,instr(rest,?)-1) AS name, COUNT(*) AS count,
              MAX(instr(substr(rest,instr(rest,?)+1),?)>0) AS has_children
            FROM descendants WHERE instr(rest,?)>0 GROUP BY name
          ) '''
        params = [len(prefix)+1, root_id, *args, os.sep, os.sep, os.sep, os.sep]
        search = " WHERE name LIKE ? ESCAPE '\\'" if q else ''
        search_args = [f'%{like_literal(q)}%'] if q else []
        total = db.execute(cte + 'SELECT COUNT(*) FROM children' + search, [*params, *search_args]).fetchone()[0]
        if focus and not q:
            # Reveal a deep-linked child without downloading every sibling page.
            exists=db.execute(cte+'SELECT 1 FROM children WHERE name=?',[*params,focus]).fetchone()
            if exists:
                before=db.execute(cte+'SELECT COUNT(*) FROM children WHERE name COLLATE NOCASE < ? COLLATE NOCASE OR (name COLLATE NOCASE = ? COLLATE NOCASE AND name < ?)',[*params,focus,focus,focus]).fetchone()[0]
                page=before//page_size+1
        page = min(page, max(1, (total + page_size - 1)//page_size))
        rows = db.execute(cte + 'SELECT * FROM children' + search + ' ORDER BY name COLLATE NOCASE,name LIMIT ? OFFSET ?',
                          [*params, *search_args, page_size, (page-1)*page_size]).fetchall()
        counts = db.execute(f'''SELECT COUNT(*) AS total,
            COALESCE(SUM(instr(substr(path,?),?)=0),0) AS direct
            FROM media WHERE root_id=? AND missing=0 AND {clause}''',
                            [len(prefix)+1, os.sep, root_id, *args]).fetchone()
        return {'folder': folder, 'items': [{'name': row['name'], 'folder': '/'.join(filter(None, [folder, row['name']])),
                                           'count': row['count'],'has_children':bool(row['has_children'])} for row in rows],
                'total': total, 'video_count': counts['total'], 'direct_count': counts['direct'],
                'page': page, 'pages': max(1, (total + page_size-1)//page_size)}


@app.get('/api/media/{media_id}/siblings')
def media_siblings(media_id: int, page: int | None = Query(None, ge=1), page_size: int = Query(40, ge=1, le=100),
                   scope: Literal['series', 'directory'] = 'directory'):
    with read_connection() as db:
        db.execute('BEGIN')
        current = db.execute('SELECT * FROM media WHERE id=? AND missing=0', (media_id,)).fetchone()
        if not current: raise HTTPException(404, '视频不存在或已离线')
        clause, args, fields, target_args, effective_scope = playback_selection(current, scope)
        sql = ' FROM media WHERE missing=0 AND ' + clause
        total = db.execute('SELECT COUNT(*)' + sql, args).fetchone()[0]
        # Stable filename ordering, including duplicate names/titles.
        ordering = ','.join(fields)
        target = ','.join('?' for _ in fields)
        before = f' AND ({ordering}) < ({target})'
        after = f' AND ({ordering}) > ({target})'
        index = db.execute('SELECT COUNT(*)' + sql + before, [*args, *target_args]).fetchone()[0]
        previous = db.execute('SELECT *' + sql + before + ' ORDER BY ' + ','.join(field+' DESC' for field in fields) + ' LIMIT 1', [*args, *target_args]).fetchone()
        following = db.execute('SELECT *' + sql + after + ' ORDER BY ' + ordering + ' LIMIT 1', [*args, *target_args]).fetchone()
        pages = max(1, (total + page_size-1)//page_size)
        page = min(page if isinstance(page, int) else index//page_size+1, pages)
        rows = db.execute('SELECT *' + sql + ' ORDER BY ' + ordering + ' LIMIT ? OFFSET ?', [*args, page_size, (page-1)*page_size])
        group = db.execute('SELECT title FROM series_groups WHERE id=?', (current['series_id'],)).fetchone() if effective_scope == 'series' else None
        return {'items': [row_dict(row) for row in rows], 'total': total, 'index': index,
                'current_id': media_id, 'requested_scope': scope, 'scope': effective_scope,
                'name': (group['title'] if group else current['title']) if effective_scope == 'series' else '同目录视频',
                'page': page, 'pages': pages, 'page_size': page_size,
                'previous': row_dict(previous) if previous else None, 'next': row_dict(following) if following else None}

def attached_subtitles(media_id: int) -> list[dict[str, str]]:
    folder = DATA / 'subtitles' / str(media_id)
    if not folder.is_dir() or folder.is_symlink():
        return []
    out: list[dict[str, str]] = []
    for entry in sorted(folder.iterdir(), key=lambda p: p.name.lower()):
        if entry.is_symlink() or not entry.is_file():
            continue
        if entry.suffix.lower() in {'.srt', '.ass', '.ssa', '.vtt'}:
            out.append({'name': entry.name, 'path': str(entry)})
    return out


class AttachSubtitleInput(BaseModel):
    name: str = Field(min_length=1, max_length=240)
    content_base64: str = Field(min_length=1)


class OnlineSubtitleSearchInput(BaseModel):
    query: str = Field(min_length=2, max_length=240)
    lang: str = Field(default='zh', max_length=16)
    opensubtitles_api_key: str = Field(default='', max_length=160)


class OnlineSubtitleDownloadInput(BaseModel):
    provider: str = Field(min_length=2, max_length=40)
    download_ref: str = Field(min_length=1, max_length=600)
    title: str = Field(default='', max_length=240)
    lang: str = Field(default='zh', max_length=16)
    opensubtitles_api_key: str = Field(default='', max_length=160)


@app.post("/api/media/{media_id}/subtitles/online-search")
def online_search_subtitles(media_id: int, body: OnlineSubtitleSearchInput):
    from . import online_subtitles
    media_record(media_id)
    try:
        return online_subtitles.search_online_subtitles(body.query, body.lang, body.opensubtitles_api_key)
    except Exception as exc:
        raise HTTPException(400, str(exc)) from exc


@app.post("/api/media/{media_id}/subtitles/online-download")
def online_download_subtitle(media_id: int, body: OnlineSubtitleDownloadInput):
    from . import online_subtitles
    item = media_record(media_id)
    folder = DATA / 'subtitles' / str(media_id)
    try:
        res = online_subtitles.download_online_subtitle(
            body.provider, body.download_ref, body.title, body.lang, folder, body.opensubtitles_api_key,
        )
        return {**res, 'media_id': item['id']}
    except Exception as exc:
        raise HTTPException(400, str(exc)) from exc


@app.post("/api/media/{media_id}/subtitles/attach")
def attach_media_subtitle(media_id: int, body: AttachSubtitleInput):
    import base64
    item = media_record(media_id)
    raw_name = Path(body.name).name
    suffix = Path(raw_name).suffix.lower()
    if suffix not in {'.srt', '.ass', '.ssa', '.vtt'}:
        raise HTTPException(400, '仅支持 .srt / .ass / .ssa / .vtt 字幕文件')
    safe_stem = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', '_', Path(raw_name).stem).strip(' .') or 'subtitle'
    safe_name = f'{safe_stem[:160]}{suffix}'
    try:
        data = base64.b64decode(body.content_base64, validate=True)
    except Exception as exc:
        raise HTTPException(400, '字幕内容编码无效') from exc
    if not data or len(data) > 16 * 1024 * 1024:
        raise HTTPException(400, '字幕文件为空或超过 16 MB 限制')
    folder = DATA / 'subtitles' / str(media_id)
    folder.mkdir(parents=True, exist_ok=True)
    target = folder / safe_name
    target.write_bytes(data)
    return {'ok': True, 'name': safe_name, 'path': str(target), 'media_id': item['id']}


@app.delete("/api/media/{media_id}/subtitles/attached/{filename}")
def delete_attached_subtitle(media_id: int, filename: str):
    if not re.fullmatch(r'[^<>:"/\\|?*\x00-\x1f]{1,200}\.(?:srt|ass|ssa|vtt)', filename, re.I):
        raise HTTPException(400, '字幕文件名无效')
    folder = (DATA / 'subtitles' / str(media_id)).resolve()
    target = (folder / filename).resolve()
    if target.parent != folder or not target.is_file() or target.is_symlink():
        raise HTTPException(404, '未找到已关联的私有字幕副本')
    target.unlink(missing_ok=True)
    return {'ok': True, 'name': filename}


def _load_ai_whisper_dir() -> str:
    try:
        with read_connection() as db:
            row = db.execute("SELECT value FROM preferences WHERE key='aiWhisperDir'").fetchone()
        if row:
            parsed = json.loads(row['value'])
            if isinstance(parsed, str):
                return parsed.strip()
    except Exception:
        pass
    return ''


def _auto_set_default_subtitle(media_id: int, output_path: str) -> None:
    try:
        target_res = str(Path(output_path).resolve()).lower()
    except OSError:
        return
    with connection() as db:
        row = db.execute('SELECT * FROM media WHERE id=?', (media_id,)).fetchone()
        if not row:
            return
        item = row_dict(row)
        if item.get('missing') or item.get('file_state', 'normal') != 'normal':
            return
        external = sidecar_subtitles(Path(item['path'])) + file_service.linked_subtitles(media_id, Path(item['path']), db) + attached_subtitles(media_id)
        matched = next((t['path'] for t in external if t.get('path') and str(Path(t['path']).resolve()).lower() == target_res), None)
        if not matched:
            return
        state = media_playback_state.read(db, item, external)
        state['subtitle'] = matched
        db.execute(
            '''INSERT INTO preferences VALUES(?,?,?) ON CONFLICT(key) DO UPDATE
               SET value=excluded.value,updated_at=excluded.updated_at WHERE preferences.updated_at<=excluded.updated_at''',
            (f'playback.{media_id}', json.dumps(state), time.time() * 1000),
        )


def _media_actor_names(media_id: int) -> list[str]:
    with read_connection() as db:
        rows = db.execute(
            'SELECT a.name FROM media_actors ma JOIN actors a ON a.id=ma.actor_id WHERE ma.media_id=? ORDER BY ma.position ASC, a.name ASC LIMIT 8',
            (media_id,),
        ).fetchall()
    return [str(r['name']).strip() for r in rows if r['name'] and str(r['name']).strip()]


ai_subtitle_manager = AiSubtitleManager(
    lambda: DATA,
    lambda: executable('ffmpeg'),
    custom_dir_fn=_load_ai_whisper_dir,
    on_complete=_auto_set_default_subtitle,
)


class AiSubtitleInput(BaseModel):
    language: Literal['auto', 'ja', 'en', 'zh', 'ko'] = 'auto'
    model: str = Field(default='small', min_length=1, max_length=400)
    translate_provider: Literal['none', 'llama_cpp', 'google'] = 'none'
    target_lang: Literal['zh-CN', 'zh-TW', 'en', 'ja'] = 'zh-CN'
    bilingual: bool = True
    bilingual_ass: bool = False
    llama_url: str = Field(default='http://127.0.0.1:8080', max_length=300)
    llama_model: str = Field(default='', max_length=120)
    llama_api_key: str = Field(default='', max_length=240)
    custom_prompt: str = Field(default='', max_length=1500)
    auto_set_default: bool = True


class AiTranslateTestInput(BaseModel):
    provider: Literal['llama_cpp', 'google'] = 'llama_cpp'
    llama_url: str = Field(default='http://127.0.0.1:8080', max_length=300)
    llama_model: str = Field(default='', max_length=120)
    llama_api_key: str = Field(default='', max_length=240)


class AiCurateInput(BaseModel):
    action: Literal['translate_overview', 'suggest_tags', 'summarize_note']
    llama_url: str = Field(default='http://127.0.0.1:8080', max_length=300)
    llama_model: str = Field(default='', max_length=120)
    llama_api_key: str = Field(default='', max_length=240)
    apply: bool = False


@app.post('/api/media/{media_id}/ai-curate')
def ai_curate_media(media_id: int, body: AiCurateInput):
    item = media_record(media_id)
    with read_connection() as db:
        cat = db.execute('SELECT localized_title, overview FROM media_catalog_meta WHERE media_id=?', (media_id,)).fetchone()
    title = str((cat['localized_title'] if cat and cat['localized_title'] else '') or item.get('title') or item.get('name') or f'#{media_id}')
    overview = str((cat['overview'] if cat and cat['overview'] else '') or '')
    actors = _media_actor_names(media_id)
    existing_tags = [str(t) for t in (item.get('tags') or []) if isinstance(t, str)]
    try:
        res = curate_media_with_llama(
            body.action,
            title,
            overview,
            actors,
            existing_tags,
            DATA,
            media_id,
            body.llama_url,
            body.llama_model,
            body.llama_api_key,
        )
    except (ValueError, RuntimeError) as exc:
        raise HTTPException(400, str(exc)) from exc
    except Exception as exc:
        raise HTTPException(400, f'本地大模型调用失败：{exc}') from exc
    if body.apply and body.action == 'translate_overview' and res.get('overview'):
        now = time.time()
        with connection() as db:
            exists = db.execute('SELECT 1 FROM media_catalog_meta WHERE media_id=?', (media_id,)).fetchone()
            if exists:
                db.execute('UPDATE media_catalog_meta SET overview=?, updated_at=? WHERE media_id=?', (res['overview'], now, media_id))
            else:
                db.execute('INSERT INTO media_catalog_meta(media_id, overview, updated_at) VALUES(?,?,?)', (media_id, res['overview'], now))
        res['applied'] = True
    return res


class AiSearchParseInput(BaseModel):
    query: str = Field(..., min_length=1, max_length=300)
    llama_url: str = Field(default='http://127.0.0.1:8080', max_length=256)
    llama_model: str = Field(default='', max_length=120)
    llama_api_key: str = Field(default='', max_length=256)


@app.post('/api/library/ai-search-parse')
def ai_search_parse(body: AiSearchParseInput):
    genres: list[str] = []
    with read_connection() as db:
        rows = db.execute('SELECT tags FROM media WHERE missing=0 AND tags IS NOT NULL LIMIT 300').fetchall()
    seen_g: set[str] = set()
    for r in rows:
        try:
            for t in json.loads(r['tags'] or '[]'):
                if isinstance(t, str) and t.strip() and t.strip() not in seen_g:
                    seen_g.add(t.strip())
                    genres.append(t.strip())
                    if len(genres) >= 40:
                        break
        except Exception:
            continue
        if len(genres) >= 40:
            break
    try:
        return parse_natural_query_with_llama(
            body.query,
            body.llama_url,
            body.llama_model,
            body.llama_api_key,
            available_genres=genres,
        )
    except (ValueError, RuntimeError) as exc:
        raise HTTPException(400, str(exc)) from exc
    except Exception as exc:
        raise HTTPException(400, f'本地大模型语义解析失败：{exc}') from exc


@app.get('/api/subtitles/search')
def search_media_subtitles(q: str = Query(..., min_length=1, max_length=200), limit: int = Query(20, ge=1, le=50)):
    with connection() as db:
        hits = search_indexed_subtitles(db, DATA, q, limit=limit)
    return {'items': hits}


@app.get('/api/subtitles/ai/status')
def ai_subtitle_status():
    return ai_subtitle_manager.status()


class AiSubtitleInstallInput(BaseModel):
    kind: Literal['engine', 'model']
    target_id: str = Field(min_length=1, max_length=80)
    mirror: Literal['hf-mirror', 'huggingface'] = 'hf-mirror'


@app.post('/api/subtitles/ai/install')
def start_ai_subtitle_install(body: AiSubtitleInstallInput):
    try:
        return ai_subtitle_manager.start_install(body.kind, body.target_id, body.mirror)
    except (RuntimeError, ValueError) as exc:
        raise HTTPException(400, str(exc)) from exc


@app.post('/api/subtitles/ai/install/cancel')
def cancel_ai_subtitle_install():
    return ai_subtitle_manager.cancel_install()


@app.post('/api/subtitles/ai/test-translate')
def test_ai_translate(body: AiTranslateTestInput):
    try:
        return test_translation_provider(body.provider, body.llama_url, body.llama_model, body.llama_api_key)
    except Exception as exc:
        raise HTTPException(400, f'翻译服务测试失败：{exc}') from exc


@app.post('/api/media/{media_id}/subtitles/ai-generate')
def start_ai_subtitle_job(media_id: int, body: AiSubtitleInput):
    item = media_record(media_id)
    if item.get('missing') or not item.get('path'):
        raise HTTPException(400, '原视频文件不可用或磁盘离线')
    src = Path(item['path'])
    if not src.is_file():
        raise HTTPException(400, '原视频文件不存在')
    actors = _media_actor_names(media_id)
    try:
        return ai_subtitle_manager.enqueue(
            media_id,
            str(item.get('title') or item.get('name') or f'#{media_id}'),
            src,
            body.language,
            body.model,
            float(item.get('duration') or 0),
            translate_provider=body.translate_provider,
            target_lang=body.target_lang,
            bilingual=body.bilingual,
            bilingual_ass=body.bilingual_ass,
            llama_url=body.llama_url,
            llama_model=body.llama_model,
            llama_api_key=body.llama_api_key,
            context_actors=actors,
            custom_prompt=body.custom_prompt,
            auto_set_default=body.auto_set_default,
        )
    except (RuntimeError, ValueError) as exc:
        raise HTTPException(400, str(exc)) from exc


class AiTranslateExistingInput(BaseModel):
    subtitle_path: str = Field(default='', max_length=2000)
    embedded_index: int | None = Field(default=None, ge=0)
    translate_provider: Literal['llama_cpp', 'google'] = 'llama_cpp'
    target_lang: Literal['zh-CN', 'zh-TW', 'en', 'ja'] = 'zh-CN'
    bilingual: bool = True
    bilingual_ass: bool = False
    llama_url: str = Field(default='http://127.0.0.1:8080', max_length=300)
    llama_model: str = Field(default='', max_length=120)
    llama_api_key: str = Field(default='', max_length=240)
    custom_prompt: str = Field(default='', max_length=1500)
    auto_set_default: bool = True


@app.post('/api/media/{media_id}/subtitles/ai-translate')
def start_ai_translate_existing_job(media_id: int, body: AiTranslateExistingInput):
    item = media_record(media_id)
    actors = _media_actor_names(media_id)
    title = str(item.get('title') or item.get('name') or f'#{media_id}')
    if body.embedded_index is not None:
        if item.get('missing') or not item.get('path'):
            raise HTTPException(400, '原视频文件不可用或磁盘离线')
        src_video = Path(item['path'])
        if not src_video.is_file():
            raise HTTPException(400, '原视频文件不存在')
        track = next((t for t in (item.get('subtitles') or []) if isinstance(t, dict) and t.get('index') == body.embedded_index), None)
        if not track:
            raise HTTPException(404, '内嵌字幕轨道不存在，请刷新媒体库后重试')
        codec = str(track.get('codec') or '').lower()
        if codec not in TEXT_SUBTITLE_CODECS:
            raise HTTPException(422, '该内嵌字幕为图像字幕（如 PGS/VobSub），暂不支持直接文本翻译')
        lbl = ' · '.join(p for p in [str(track.get('title') or '').strip(), str(track.get('language') or '').strip().upper()] if p) or f'内嵌轨 #{body.embedded_index}'
        try:
            return ai_subtitle_manager.enqueue_translate_existing(
                media_id,
                title,
                translate_provider=body.translate_provider,
                target_lang=body.target_lang,
                bilingual=body.bilingual,
                llama_url=body.llama_url,
                llama_model=body.llama_model,
                llama_api_key=body.llama_api_key,
                context_actors=actors,
                custom_prompt=body.custom_prompt,
                auto_set_default=body.auto_set_default,
                source_video=src_video,
                embedded_index=body.embedded_index,
                embedded_label=lbl,
            )
        except (RuntimeError, ValueError) as exc:
            raise HTTPException(400, str(exc)) from exc

    if not body.subtitle_path.strip():
        raise HTTPException(400, '请选择要翻译的外挂或内嵌字幕')
    allowed: list[Path] = []
    if item.get('path') and not item.get('missing'):
        src_video = Path(item['path'])
        if src_video.is_file():
            allowed += [Path(s['path']) for s in sidecar_subtitles(src_video) if isinstance(s, dict) and s.get('path')]
    allowed += [Path(s['path']) for s in attached_subtitles(media_id) if s.get('path')]
    req_resolved = str(Path(body.subtitle_path).resolve()).lower()
    matched = next((p for p in allowed if p.is_file() and str(p.resolve()).lower() == req_resolved), None)
    if not matched:
        raise HTTPException(404, '所选字幕不在该影片的外挂或私有字幕列表中')
    try:
        return ai_subtitle_manager.enqueue_translate_existing(
            media_id,
            title,
            matched,
            translate_provider=body.translate_provider,
            target_lang=body.target_lang,
            bilingual=body.bilingual,
            bilingual_ass=body.bilingual_ass,
            llama_url=body.llama_url,
            llama_model=body.llama_model,
            llama_api_key=body.llama_api_key,
            context_actors=actors,
            custom_prompt=body.custom_prompt,
            auto_set_default=body.auto_set_default,
        )
    except (RuntimeError, ValueError) as exc:
        raise HTTPException(400, str(exc)) from exc


class AiRetryTranslateInput(BaseModel):
    translate_provider: Literal['llama_cpp', 'google'] | None = None
    target_lang: Literal['zh-CN', 'zh-TW', 'en', 'ja'] | None = None
    bilingual: bool | None = None
    bilingual_ass: bool | None = None
    llama_url: str | None = Field(default=None, max_length=300)
    llama_model: str | None = Field(default=None, max_length=120)
    llama_api_key: str | None = Field(default=None, max_length=240)
    custom_prompt: str | None = Field(default=None, max_length=1500)
    auto_set_default: bool | None = None


@app.post('/api/subtitles/ai/jobs/{job_id}/retry-translate')
def retry_ai_subtitle_translate(job_id: str, body: AiRetryTranslateInput | None = None):
    if not re.fullmatch(r'[a-f0-9]{8,32}', job_id):
        raise HTTPException(400, '任务编号无效')
    try:
        overrides = body.model_dump(exclude_none=True) if body is not None else {}
        return ai_subtitle_manager.retry_translate(job_id, overrides)
    except LookupError as exc:
        raise HTTPException(404, str(exc)) from exc
    except (RuntimeError, ValueError) as exc:
        raise HTTPException(400, str(exc)) from exc


@app.post('/api/subtitles/ai/jobs/{job_id}/cancel')
def cancel_ai_subtitle_job(job_id: str):
    if not re.fullmatch(r'[a-f0-9]{8,32}', job_id):
        raise HTTPException(400, '任务编号无效')
    res = ai_subtitle_manager.cancel(job_id)
    if not res:
        raise HTTPException(404, '未找到字幕生成任务')
    return res


def _resolve_verified_media_subtitle(media_id: int, raw_path: str) -> tuple[Path, bool]:
    item = media_record(media_id)
    allowed: list[Path] = []
    if item.get('path') and not item.get('missing'):
        src_video = Path(item['path'])
        if src_video.is_file():
            allowed += [Path(s['path']) for s in sidecar_subtitles(src_video) if isinstance(s, dict) and s.get('path')]
            allowed += [Path(s['path']) for s in file_service.linked_subtitles(media_id, src_video) if isinstance(s, dict) and s.get('path')]
    attached = [Path(s['path']) for s in attached_subtitles(media_id) if s.get('path')]
    allowed += attached
    req_resolved = str(Path(raw_path).resolve()).lower()
    matched = next((p for p in allowed if p.is_file() and str(p.resolve()).lower() == req_resolved), None)
    if not matched:
        raise HTTPException(404, '所选字幕不在该影片的可用字幕列表中')
    is_attached = any(str(p.resolve()).lower() == req_resolved for p in attached)
    return matched, is_attached


@app.get('/api/media/{media_id}/subtitles/content')
def read_media_subtitle_content(media_id: int, path: str = Query(..., min_length=1, max_length=2000)):
    matched, is_attached = _resolve_verified_media_subtitle(media_id, path)
    entries = parse_subtitle_file(matched)
    out = []
    for idx, (tc, txt) in enumerate(entries[:6000], 1):
        start_s, end_s = parse_timecode_bounds(tc)
        out.append({'index': idx, 'start_sec': round(start_s, 3), 'end_sec': round(end_s, 3), 'timecode': tc, 'text': txt})
    return {'name': matched.name, 'path': str(matched), 'is_attached': is_attached, 'total': len(entries), 'entries': out}


class SubtitleEditEntryInput(BaseModel):
    timecode: str = Field(min_length=5, max_length=80)
    text: str = Field(max_length=1000)


class SubtitleSaveEditInput(BaseModel):
    subtitle_path: str = Field(min_length=1, max_length=2000)
    entries: list[SubtitleEditEntryInput] = Field(min_length=1, max_length=6000)
    offset_ms: int = Field(default=0, ge=-600000, le=600000)
    set_default: bool = True


@app.post('/api/media/{media_id}/subtitles/save-edit')
def save_media_subtitle_edit(media_id: int, body: SubtitleSaveEditInput):
    matched, is_attached = _resolve_verified_media_subtitle(media_id, body.subtitle_path)
    out_dir = DATA / 'subtitles' / str(media_id)
    out_dir.mkdir(parents=True, exist_ok=True)
    if is_attached and matched.suffix.lower() == '.srt':
        dest = matched
    else:
        stem = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', '_', matched.stem).strip(' .')[:118] or f'sub_{media_id}'
        dest = out_dir / (f'{stem}.srt' if stem.endswith('.edited') else f'{stem}.edited.srt')
    rows: list[tuple[str, str]] = []
    for ent in body.entries:
        txt = ent.text.strip()
        if not txt:
            continue
        tc = shift_srt_timecode(ent.timecode.strip(), body.offset_ms)
        rows.append((tc, txt))
    if not rows:
        raise HTTPException(400, '字幕内容不能为空')
    tmp = dest.with_suffix(dest.suffix + '.tmp')
    tmp.write_text(render_srt(rows), encoding='utf-8')
    os.replace(tmp, dest)
    if body.set_default:
        _auto_set_default_subtitle(media_id, str(dest))
    return {'ok': True, 'path': str(dest), 'name': dest.name, 'count': len(rows)}


@app.get("/api/media/{media_id}/chapters")
def list_media_chapters(media_id: int):
    item = media_record(media_id)
    if item.get('missing') or not item.get('path'):
        return {'items': []}
    media_path = Path(item['path'])
    if not media_path.is_file():
        return {'items': []}
    ffprobe = executable('ffprobe')
    if not ffprobe:
        return {'items': []}
    try:
        proc = subprocess.run(
            [ffprobe, '-v', 'quiet', '-print_format', 'json', '-show_chapters', str(media_path)],
            capture_output=True, text=True, timeout=5,
            creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0),
        )
        if proc.returncode != 0 or not proc.stdout:
            return {'items': []}
        parsed = json.loads(proc.stdout)
        raw_chapters = parsed.get('chapters') if isinstance(parsed, dict) else []
        out = []
        for idx, ch in enumerate(raw_chapters if isinstance(raw_chapters, list) else []):
            if not isinstance(ch, dict):
                continue
            try:
                start = max(0.0, float(ch.get('start_time', 0)))
                end = max(start, float(ch.get('end_time', start)))
            except (TypeError, ValueError):
                continue
            tags = ch.get('tags') if isinstance(ch.get('tags'), dict) else {}
            title = str(tags.get('title') or tags.get('TITLE') or '').strip() or f'章节 {idx + 1}'
            out.append({'index': idx, 'title': title[:120], 'start': round(start, 2), 'end': round(end, 2)})
            if len(out) >= 100:
                break
        return {'items': out}
    except Exception:
        return {'items': []}


@app.get("/api/media/{media_id}")
def one_media(media_id: int):
    item=media_record(media_id)
    subtitles=sidecar_subtitles(Path(item['path']))+file_service.linked_subtitles(media_id,Path(item['path']))+attached_subtitles(media_id)
    item['external_subtitles']=list({value['path']:value for value in subtitles}.values())
    return item


def media_record(media_id: int):
    with read_connection() as db: row = db.execute("SELECT m.*,g.title AS series_title FROM media m LEFT JOIN series_groups g ON g.id=m.series_id WHERE m.id=?", (media_id,)).fetchone()
    if not row: raise HTTPException(404, "视频不存在")
    return row_dict(row)


@app.get('/api/media/{media_id}/playback-state')
def get_media_playback_state(media_id:int):
    item=one_media(media_id)
    with read_connection() as db:
        state=media_playback_state.read(db,item,item['external_subtitles'])
    return {**state,'external_subtitles':item['external_subtitles']}


class MediaPlaybackStateInput(BaseModel):
    source:str=Field(pattern=r'^[a-f0-9]{64}$')
    changes:dict[str,Any]
    updated_at:float=Field(default_factory=lambda:time.time()*1000,ge=0,allow_inf_nan=False)


@app.patch('/api/media/{media_id}/playback-state')
def set_media_playback_state(media_id:int,body:MediaPlaybackStateInput):
    with connection() as db:
        row=db.execute('SELECT * FROM media WHERE id=?',(media_id,)).fetchone()
        if not row:raise HTTPException(404,'视频不存在')
        item=row_dict(row)
        if item.get('missing') or item.get('file_state','normal')!='normal':raise HTTPException(409,'源视频尚未就绪，未保存播放记忆')
        external=sidecar_subtitles(Path(item['path']))+file_service.linked_subtitles(media_id,Path(item['path']),db)+attached_subtitles(media_id)
        state=media_playback_state.read(db,item,external)
        if state['source']!=body.source:raise HTTPException(409,'源视频或轨道已变化，未覆盖播放记忆')
        changes=media_playback_state.validate_changes(item,external,body.changes)
        state.update(changes)
        db.execute('''INSERT INTO preferences VALUES(?,?,?) ON CONFLICT(key) DO UPDATE
            SET value=excluded.value,updated_at=excluded.updated_at WHERE preferences.updated_at<=excluded.updated_at''',
            (f'playback.{media_id}',json.dumps(state),body.updated_at))
    return {'ok':True}

@app.get("/api/media/{media_id}/next")
def next_episode(media_id: int, scope: Literal['series', 'directory'] | None = None):
    if scope is not None:
        return {'next': media_siblings(media_id, page=None, page_size=1, scope=scope)['next']}
    with read_connection() as db:
        db.execute('BEGIN')
        current = db.execute("SELECT id,title,kind,season,episode,series_id,root_id FROM media WHERE id=? AND missing=0", (media_id,)).fetchone()
        if not current: raise HTTPException(404, "视频不存在或已离线")
        if current["kind"] != "episode" or current["episode"] is None:
            return {"next": None}
        season = current["season"] if current["season"] is not None else 1
        identity = 'series_id=?' if current['series_id'] else 'title=? AND root_id IS ?'
        identity_args = [current['series_id']] if current['series_id'] else [current['title'],current['root_id']]
        row = db.execute("""SELECT * FROM media WHERE missing=0 AND kind='episode' AND """+identity+""" AND id<>?
            AND (COALESCE(season,1)>? OR (COALESCE(season,1)=? AND episode>?))
            ORDER BY COALESCE(season,1),episode,id LIMIT 1""",
            [*identity_args, media_id, season, season, current["episode"]]).fetchone()
        return {"next": row_dict(row) if row else None}

@app.get('/api/media/{media_id}/random')
def random_next(media_id:int,playlist_id:int|None=None,scope:Literal['series','directory']='directory'):
    with read_connection() as db:
        db.execute('BEGIN')
        current=db.execute('SELECT * FROM media WHERE id=? AND missing=0',(media_id,)).fetchone()
        if not current:raise HTTPException(404,'视频不存在或已离线')
        if playlist_id is not None:
            if not db.execute('SELECT 1 FROM playlist_items WHERE playlist_id=? AND media_id=?',(playlist_id,media_id)).fetchone():
                raise HTTPException(404,'当前视频已不在播放列表中')
            sql=' FROM media m JOIN playlist_items i ON i.media_id=m.id WHERE i.playlist_id=? AND m.missing=0 AND m.id<>?'
            args=[playlist_id,media_id]
            order=' ORDER BY i.position,i.media_id'
        else:
            clause,params,fields,_,_=playback_selection(current,scope)
            sql=' FROM media WHERE missing=0 AND id<>? AND '+clause
            args=[media_id,*params];order=' ORDER BY '+','.join(fields)
        total=db.execute('SELECT COUNT(*)'+sql,args).fetchone()[0]
        if not total:return {'next':None,'candidates':0}
        row=db.execute(('SELECT m.*' if playlist_id is not None else 'SELECT *')+sql+order+' LIMIT 1 OFFSET ?',
                       [*args,random.randrange(total)]).fetchone()
        return {'next':row_dict(row),'candidates':total}

@app.patch("/api/media/{media_id}")
def edit_media(media_id: int, body: EditInput):
    if not body.model_fields_set:return one_media(media_id)
    with connection() as db:edit_metadata(db,[media_id],body)
    return one_media(media_id)

@app.get('/api/schema/migrations')
def schema_migrations():
    with read_connection() as db:
        return {'migrations': catalog_schema.migrations(db)}

@app.get('/api/media/{media_id}/catalog')
def media_catalog(media_id: int):
    with read_connection() as db:
        return catalog_schema.get_catalog(db, media_id)

@app.put('/api/media/{media_id}/catalog/bind')
def bind_media_catalog(media_id: int, body: catalog_schema.CatalogBindInput):
    with connection() as db:
        return catalog_schema.bind_catalog(db, media_id, body)


@app.get('/api/catalog/actors')
def catalog_actors(category: Literal['all','jav','general'] = 'all', q: str = '', limit: int = Query(500, ge=1, le=2000)):
    with read_connection() as db:
        sql = '''SELECT a.id,a.name,a.category,a.aliases_json,a.portrait,a.biography,
            COUNT(DISTINCT m.id) AS media_count,
            SUM(CASE WHEN m.watched=0 THEN 1 ELSE 0 END) AS unwatched_count,
            MAX(m.created_at) AS latest_added
            FROM actors a
            JOIN media_actors ma ON ma.actor_id=a.id
            JOIN media m ON m.id=ma.media_id AND m.missing=0'''
        args: list[Any] = []
        clauses: list[str] = []
        if category != 'all':
            clauses.append('a.category=?'); args.append(category)
        if q.strip():
            lit = q.strip().replace('\\','\\\\').replace('%','\\%').replace('_','\\_')
            clauses.append("(a.name LIKE ? ESCAPE '\\' OR a.aliases_json LIKE ? ESCAPE '\\')")
            args += [f'%{lit}%', f'%{lit}%']
        if clauses:
            sql += ' WHERE ' + ' AND '.join(clauses)
        sql += ' GROUP BY a.id ORDER BY media_count DESC, a.name ASC LIMIT ?'
        args.append(limit)
        rows = db.execute(sql, args).fetchall()
        items = []
        for r in rows:
            try:
                aliases = json.loads(r['aliases_json'] or '[]')
            except Exception:
                aliases = []
            items.append({
                'id': r['id'], 'name': r['name'], 'category': r['category'],
                'aliases': aliases if isinstance(aliases, list) else [],
                'portrait': r['portrait'], 'biography': r['biography'],
                'media_count': r['media_count'],
                'unwatched_count': r['unwatched_count'] or 0,
                'latest_added': r['latest_added'] or 0,
            })
        return {'items': items}


@app.get('/api/catalog/facets')
def catalog_facets():
    with read_connection() as db:
        formats = [r[0].lstrip('.').lower() for r in db.execute("SELECT DISTINCT ext FROM media WHERE missing=0 AND ext!='' ORDER BY ext").fetchall()]
        genres = [r[0] for r in db.execute("SELECT DISTINCT j.value FROM media m, json_each(m.tags) j WHERE m.missing=0 AND j.value!='' ORDER BY j.value LIMIT 200").fetchall()]
        makers = [r[0] for r in db.execute("SELECT DISTINCT c.maker FROM media_catalog_meta c JOIN media m ON m.id=c.media_id WHERE m.missing=0 AND c.maker!='' ORDER BY c.maker LIMIT 200").fetchall()]
        labels = [r[0] for r in db.execute("SELECT DISTINCT c.label FROM media_catalog_meta c JOIN media m ON m.id=c.media_id WHERE m.missing=0 AND c.label!='' ORDER BY c.label LIMIT 200").fetchall()]
        series = [r[0] for r in db.execute("SELECT DISTINCT json_extract(sr.fields_json,'$.seriesName') AS s FROM media_source_records sr JOIN media m ON m.id=sr.media_id WHERE m.missing=0 AND s IS NOT NULL AND s!='' ORDER BY s LIMIT 200").fetchall()]
        actors = [r[0] for r in db.execute("SELECT DISTINCT a.name FROM actors a JOIN media_actors ma ON ma.actor_id=a.id JOIN media m ON m.id=ma.media_id WHERE m.missing=0 ORDER BY a.name LIMIT 300").fetchall()]
        return {'formats': formats, 'genres': genres, 'makers': makers, 'labels': labels, 'series': series, 'actors': actors}


class ActorAliasInput(BaseModel):
    alias: str = Field(..., min_length=1, max_length=60)


@app.get('/api/media/{media_id}/versions')
def list_media_versions(media_id: int):
    with read_connection() as db:
        row = db.execute('SELECT normalized_number FROM media_catalog_meta WHERE media_id=?', (media_id,)).fetchone()
        norm = (row['normalized_number'] if row else '') or ''
        if not norm.strip():
            return {'items': []}
        rows = db.execute(
            '''SELECT m.id, m.title, m.name, m.ext, m.size, m.duration, m.width, m.height, m.video_codec
               FROM media m
               JOIN media_catalog_meta c ON c.media_id = m.id
               WHERE m.missing = 0 AND m.id != ? AND c.normalized_number = ?
               ORDER BY (COALESCE(m.width,0)*COALESCE(m.height,0)) DESC, COALESCE(m.size,0) DESC, m.id ASC
               LIMIT 20''',
            (media_id, norm.strip()),
        ).fetchall()
    return {'items': [dict(r) for r in rows]}


@app.get('/api/media/{media_id}/related')
def list_related_media(media_id: int, limit: int = Query(default=10, ge=1, le=24)):
    with read_connection() as db:
        current = db.execute('SELECT id, series_id, tags, path FROM media WHERE id=?', (media_id,)).fetchone()
        if not current:
            raise HTTPException(404, '视频不存在')
        meta_row = db.execute('SELECT maker, label FROM media_catalog_meta WHERE media_id=?', (media_id,)).fetchone()
        actor_ids = [r[0] for r in db.execute('SELECT actor_id FROM media_actors WHERE media_id=?', (media_id,)).fetchall()]
        maker = (meta_row['maker'] if meta_row else '') or ''
        label = (meta_row['label'] if meta_row else '') or ''
        series_id = current['series_id']
        try:
            tags = [t for t in json.loads(current['tags'] or '[]') if isinstance(t, str) and t.strip()][:8]
        except Exception:
            tags = []
        scores: dict[int, int] = {}
        reasons: dict[int, list[str]] = {}
        def add_reason(mid: int, text: str):
            lst = reasons.setdefault(mid, [])
            if text not in lst:
                lst.append(text)
        if actor_ids:
            ph = ','.join('?' for _ in actor_ids)
            for r in db.execute(
                f'SELECT ma.media_id, COUNT(*) AS cnt FROM media_actors ma JOIN media m ON m.id=ma.media_id '
                f'WHERE m.missing=0 AND ma.media_id!=? AND ma.actor_id IN ({ph}) GROUP BY ma.media_id LIMIT 120',
                [media_id, *actor_ids],
            ):
                cnt = int(r[1])
                scores[r[0]] = scores.get(r[0], 0) + 30 * cnt
                add_reason(r[0], f'{cnt} 位共同演员' if cnt > 1 else '同演员')
        if series_id is not None:
            for r in db.execute(
                'SELECT id FROM media WHERE missing=0 AND id!=? AND series_id=? LIMIT 60',
                (media_id, series_id),
            ):
                scores[r[0]] = scores.get(r[0], 0) + 25
                add_reason(r[0], '同系列')
        if maker:
            for r in db.execute(
                'SELECT c.media_id FROM media_catalog_meta c JOIN media m ON m.id=c.media_id '
                'WHERE m.missing=0 AND c.media_id!=? AND c.maker=? LIMIT 80',
                (media_id, maker),
            ):
                scores[r[0]] = scores.get(r[0], 0) + 15
                add_reason(r[0], '同片商')
        if label:
            for r in db.execute(
                'SELECT c.media_id FROM media_catalog_meta c JOIN media m ON m.id=c.media_id '
                'WHERE m.missing=0 AND c.media_id!=? AND c.label=? LIMIT 80',
                (media_id, label),
            ):
                scores[r[0]] = scores.get(r[0], 0) + 12
                add_reason(r[0], '同厂牌')
        if tags:
            ph = ','.join('?' for _ in tags)
            for r in db.execute(
                f'SELECT m.id, COUNT(*) AS cnt FROM media m, json_each(m.tags) j '
                f'WHERE m.missing=0 AND m.id!=? AND j.value IN ({ph}) GROUP BY m.id LIMIT 100',
                [media_id, *tags],
            ):
                cnt = int(r[1])
                scores[r[0]] = scores.get(r[0], 0) + 7 * cnt
                add_reason(r[0], f'{cnt} 个共同标签')
        if len(scores) < limit and current['path']:
            parent_dir = str(Path(current['path']).parent)
            if parent_dir:
                clause, folder_args = directory_clause(directory_prefix(parent_dir), False)
                for r in db.execute(
                    f'SELECT id FROM media WHERE missing=0 AND id!=? AND {clause} ORDER BY created_at DESC, id DESC LIMIT 24',
                    [media_id, *folder_args],
                ):
                    scores[r[0]] = scores.get(r[0], 0) + 3
                    add_reason(r[0], '同目录')
        if not scores:
            return {'items': []}
        ranked_ids = [mid for mid, _ in sorted(scores.items(), key=lambda kv: (-kv[1], -kv[0]))[:limit]]
        ph = ','.join('?' for _ in ranked_ids)
        rows_by_id = {r['id']: row_dict(r) for r in db.execute(f'SELECT * FROM media WHERE id IN ({ph})', ranked_ids)}
        meta_rows = {
            r['media_id']: dict(r)
            for r in db.execute(
                f'SELECT media_id,media_type,metadata_status,number,normalized_number,maker,studio,release_date,localized_title,year '
                f'FROM media_catalog_meta WHERE media_id IN ({ph})',
                ranked_ids,
            )
        }
        items = []
        for mid in ranked_ids:
            item = rows_by_id.get(mid)
            if not item:
                continue
            meta = meta_rows.get(mid)
            if meta:
                item['catalog_media_type'] = meta['media_type']
                item['catalog_metadata_status'] = meta['metadata_status']
                item['catalog_number'] = meta['number']
                item['catalog_normalized_number'] = meta['normalized_number']
                item['catalog_maker'] = meta['maker']
                item['catalog_studio'] = meta['studio']
                item['catalog_release_date'] = meta['release_date']
                item['catalog_localized_title'] = meta['localized_title']
                item['catalog_year'] = meta['year']
            if reasons.get(mid):
                item['related_reason'] = ' · '.join(reasons[mid][:2])
            items.append(item)
        return {'items': items}


@app.get('/api/media/{media_id}/gallery')
def list_media_gallery(media_id: int):
    gallery_dir = DATA / 'gallery' / str(media_id)
    if not gallery_dir.is_dir():
        return {'items': []}
    files = sorted(
        p.name for p in gallery_dir.iterdir()
        if p.is_file() and re.fullmatch(r'[a-zA-Z0-9_-]{1,64}\.(?:jpg|png)', p.name)
    )[:12]
    return {'items': [f'/gallery/{media_id}/{name}' for name in files]}


@app.post('/api/media/{media_id}/gallery')
async def upload_media_gallery(media_id: int, request: Request):
    content_type = (request.headers.get('content-type') or '').split(';')[0].strip().lower()
    if content_type not in ('image/jpeg', 'image/png'):
        raise HTTPException(415, '剧照仅支持 JPEG/PNG 图片')
    data = await request.body()
    if not data or len(data) > 8 * 1024 * 1024:
        raise HTTPException(413, '单张剧照不能超过 8 MB')
    is_jpg = data[:3] == b'\xff\xd8\xff'
    is_png = data[:8] == b'\x89PNG\r\n\x1a\n'
    if (content_type == 'image/jpeg' and not is_jpg) or (content_type == 'image/png' and not is_png):
        raise HTTPException(400, '图片内容与类型不匹配')
    ext = '.jpg' if is_jpg else '.png'
    digest = hashlib.sha256(data).hexdigest()[:16]
    with read_connection() as db:
        if not db.execute('SELECT 1 FROM media WHERE id=?', (media_id,)).fetchone():
            raise HTTPException(404, '视频不存在')
    gallery_dir = DATA / 'gallery' / str(media_id)
    gallery_dir.mkdir(parents=True, exist_ok=True)
    existing = sorted(
        p for p in gallery_dir.iterdir()
        if p.is_file() and re.fullmatch(r'[a-zA-Z0-9_-]{1,64}\.(?:jpg|png)', p.name)
    )
    for item in existing:
        if item.stem.endswith(f'_{digest}'):
            return {'ok': True, 'url': f'/gallery/{media_id}/{item.name}'}
    if len(existing) >= 12:
        return {'ok': True, 'url': f'/gallery/{media_id}/{existing[-1].name}', 'limit_reached': True}
    filename = f'{len(existing)+1:02d}_{digest}{ext}'
    target = gallery_dir / filename
    temp = gallery_dir / f'.{uuid.uuid4().hex}.tmp'
    temp.write_bytes(data)
    temp.replace(target)
    return {'ok': True, 'url': f'/gallery/{media_id}/{filename}'}


@app.get('/gallery/{media_id}/{filename}')
def get_media_gallery_image(media_id: int, filename: str):
    if not re.fullmatch(r'[a-zA-Z0-9_-]{1,64}\.(?:jpg|png)', filename):
        raise HTTPException(400, '剧照文件名无效')
    candidate = DATA / 'gallery' / str(media_id) / filename
    if not candidate.is_file():
        raise HTTPException(404, '剧照不存在')
    mime = 'image/jpeg' if filename.endswith('.jpg') else 'image/png'
    return FileResponse(candidate, media_type=mime, headers={'Cache-Control': 'private, max-age=3600'})


@app.put('/api/catalog/actors/{actor_id}/portrait')
async def upload_actor_portrait(actor_id: int, request: Request):
    content_type = (request.headers.get('content-type') or '').split(';')[0].strip().lower()
    if content_type not in ('image/jpeg', 'image/png'):
        raise HTTPException(415, '演员头像仅支持 JPEG/PNG 图片')
    data = await request.body()
    if not data or len(data) > 4 * 1024 * 1024:
        raise HTTPException(413, '演员头像不能超过 4 MB')
    is_jpg = data[:3] == b'\xff\xd8\xff'
    is_png = data[:8] == b'\x89PNG\r\n\x1a\n'
    if (content_type == 'image/jpeg' and not is_jpg) or (content_type == 'image/png' and not is_png):
        raise HTTPException(400, '图片内容与类型不匹配')
    ext = '.jpg' if is_jpg else '.png'
    other_ext = '.png' if is_jpg else '.jpg'
    with connection() as db:
        row = db.execute('SELECT id FROM actors WHERE id=?', (actor_id,)).fetchone()
        if not row:
            raise HTTPException(404, '演员不存在')
        portraits_dir = DATA / 'actor-portraits'
        portraits_dir.mkdir(parents=True, exist_ok=True)
        target = portraits_dir / f'{actor_id}{ext}'
        temp = portraits_dir / f'{actor_id}.{uuid.uuid4().hex}.tmp'
        temp.write_bytes(data)
        temp.replace(target)
        stale = portraits_dir / f'{actor_id}{other_ext}'
        if stale.exists():
            try:
                stale.unlink()
            except OSError:
                pass
        portrait_url = f'/actor-portraits/{actor_id}?v={int(time.time())}'
        db.execute('UPDATE actors SET portrait=?, updated_at=? WHERE id=?', (portrait_url, time.time(), actor_id))
    return {'ok': True, 'portrait': portrait_url}


@app.get('/actor-portraits/{actor_id}')
def get_actor_portrait(actor_id: int):
    portraits_dir = DATA / 'actor-portraits'
    for ext, mime in (('.jpg', 'image/jpeg'), ('.png', 'image/png')):
        candidate = portraits_dir / f'{actor_id}{ext}'
        if candidate.is_file():
            return FileResponse(candidate, media_type=mime, headers={'Cache-Control': 'private, max-age=3600'})
    raise HTTPException(404, '演员头像不存在')


@app.post('/api/catalog/actors/{actor_id}/aliases')
def add_actor_alias(actor_id: int, body: ActorAliasInput):
    clean = body.alias.strip()
    if not clean:
        raise HTTPException(400, '别名不能为空')
    with connection() as db:
        row = db.execute('SELECT id, name, aliases_json FROM actors WHERE id=?', (actor_id,)).fetchone()
        if not row:
            raise HTTPException(404, '演员不存在')
        try:
            aliases = json.loads(row['aliases_json'] or '[]')
        except Exception:
            aliases = []
        if not isinstance(aliases, list):
            aliases = []
        if clean != row['name'] and clean not in aliases:
            aliases.append(clean)
        db.execute('UPDATE actors SET aliases_json=?, updated_at=? WHERE id=?', (json.dumps(aliases, ensure_ascii=False), time.time(), actor_id))
        return {'id': actor_id, 'aliases': aliases}


class ActorUpdateInput(BaseModel):
    biography: str | None = Field(default=None, max_length=4000)
    category: str | None = Field(default=None, pattern=r'^(jav|general)$')
    aliases: list[str] | None = Field(default=None, max_length=64)


@app.patch('/api/catalog/actors/{actor_id}')
def update_actor(actor_id: int, body: ActorUpdateInput):
    with connection() as db:
        row = db.execute('SELECT id, name, biography, category, aliases_json FROM actors WHERE id=?', (actor_id,)).fetchone()
        if not row:
            raise HTTPException(404, '演员不存在')
        next_bio = row['biography'] if body.biography is None else body.biography.strip()
        next_cat = row['category'] if body.category is None else body.category
        if body.aliases is None:
            try:
                next_aliases = json.loads(row['aliases_json'] or '[]')
            except Exception:
                next_aliases = []
            if not isinstance(next_aliases, list):
                next_aliases = []
        else:
            seen: set[str] = set()
            next_aliases = []
            for raw in body.aliases:
                clean = str(raw).strip()[:60]
                if clean and clean != row['name'] and clean not in seen:
                    seen.add(clean)
                    next_aliases.append(clean)
        db.execute(
            'UPDATE actors SET biography=?, category=?, aliases_json=?, updated_at=? WHERE id=?',
            (next_bio, next_cat, json.dumps(next_aliases, ensure_ascii=False), time.time(), actor_id),
        )
    return {'id': actor_id, 'biography': next_bio, 'category': next_cat, 'aliases': next_aliases}


class ActorMergeInput(BaseModel):
    source_id: int = Field(ge=1)


@app.get('/api/catalog/actors/{actor_id}/costars')
def actor_costars(actor_id: int, limit: int = Query(12, ge=1, le=30)):
    with read_connection() as db:
        rows = db.execute('''
            SELECT a.id, a.name, a.category, a.portrait, a.updated_at, COUNT(DISTINCT ma2.media_id) AS shared_count
            FROM media_actors ma1
            JOIN media_actors ma2 ON ma2.media_id = ma1.media_id AND ma2.actor_id != ma1.actor_id
            JOIN media m ON m.id = ma1.media_id AND m.missing = 0
            JOIN actors a ON a.id = ma2.actor_id
            WHERE ma1.actor_id = ?
            GROUP BY a.id
            ORDER BY shared_count DESC, a.name ASC
            LIMIT ?
        ''', (actor_id, limit)).fetchall()
    return {'items': [
        {
            'id': int(r['id']),
            'name': str(r['name']),
            'category': str(r['category'] or 'general'),
            'portrait': f"/actor-portraits/{r['id']}?v={int(r['updated_at'] or 0)}" if r['portrait'] else '',
            'shared_count': int(r['shared_count']),
        }
        for r in rows
    ]}


@app.post('/api/catalog/actors/{actor_id}/merge')
def merge_actor(actor_id: int, body: ActorMergeInput):
    if body.source_id == actor_id:
        raise HTTPException(400, '不能将演员合并到自身')
    with connection() as db:
        target = db.execute('SELECT id, name, biography, portrait, aliases_json FROM actors WHERE id=?', (actor_id,)).fetchone()
        source = db.execute('SELECT id, name, biography, portrait, aliases_json FROM actors WHERE id=?', (body.source_id,)).fetchone()
        if not target or not source:
            raise HTTPException(404, '演员不存在')
        try:
            target_aliases = json.loads(target['aliases_json'] or '[]')
        except Exception:
            target_aliases = []
        try:
            source_aliases = json.loads(source['aliases_json'] or '[]')
        except Exception:
            source_aliases = []
        seen: set[str] = set()
        merged_aliases: list[str] = []
        for raw in [*(target_aliases if isinstance(target_aliases, list) else []), source['name'], *(source_aliases if isinstance(source_aliases, list) else [])]:
            clean = str(raw).strip()[:60]
            if clean and clean != target['name'] and clean not in seen:
                seen.add(clean)
                merged_aliases.append(clean)
        next_bio = target['biography'] or source['biography'] or ''
        next_portrait = target['portrait'] or source['portrait'] or ''
        db.execute(
            'INSERT OR IGNORE INTO media_actors(media_id, actor_id, position) SELECT media_id, ?, position FROM media_actors WHERE actor_id=?',
            (actor_id, body.source_id),
        )
        db.execute('DELETE FROM media_actors WHERE actor_id=?', (body.source_id,))
        db.execute(
            'UPDATE actors SET biography=?, portrait=?, aliases_json=?, updated_at=? WHERE id=?',
            (next_bio, next_portrait, json.dumps(merged_aliases, ensure_ascii=False), time.time(), actor_id),
        )
        db.execute('DELETE FROM actors WHERE id=?', (body.source_id,))
    return {'id': actor_id, 'merged_source_id': body.source_id, 'aliases': merged_aliases}


@app.get('/api/export/csv')
def export_library_csv():
    import csv, io
    with read_connection() as db:
        rows = db.execute('''
            SELECT m.id, m.title, m.name, m.path, m.ext, m.size, m.duration, m.width, m.height,
                   m.video_codec, m.rating, m.watched, m.favorite, m.tags, m.user_note,
                   COALESCE(c.number, '') AS catalog_number,
                   COALESCE(c.media_type, m.kind, '') AS media_type,
                   COALESCE(c.localized_title, '') AS localized_title,
                   (SELECT GROUP_CONCAT(a.name, ' / ') FROM media_actors ma JOIN actors a ON a.id = ma.actor_id WHERE ma.media_id = m.id) AS actor_names
            FROM media m
            LEFT JOIN media_catalog_meta c ON c.media_id = m.id
            WHERE m.missing = 0
            ORDER BY m.id ASC
        ''').fetchall()
    buf = io.StringIO()
    buf.write('\ufeff')
    writer = csv.writer(buf)
    writer.writerow(['ID', '标题', '番号', '类型', '文件名', '所在路径', '体积(MB)', '时长(分)', '分辨率', '格式', '视频编码', '评分', '已看', '收藏', '演员', '标签', '观影笔记'])
    for r in rows:
        try:
            tags_str = ' / '.join(t for t in json.loads(r['tags'] or '[]') if isinstance(t, str) and t.strip())
        except Exception:
            tags_str = ''
        w, h = int(r['width'] or 0), int(r['height'] or 0)
        res = f'{w}x{h}' if w > 0 and h > 0 else ''
        writer.writerow([
            r['id'],
            r['localized_title'] or r['title'] or r['name'] or '',
            r['catalog_number'] or '',
            r['media_type'] or '',
            r['name'] or '',
            r['path'] or '',
            round(float(r['size'] or 0) / (1024 * 1024), 1),
            round(float(r['duration'] or 0) / 60.0, 1),
            res,
            str(r['ext'] or '').lstrip('.').upper(),
            r['video_codec'] or '',
            r['rating'] if r['rating'] is not None else '',
            '是' if r['watched'] else '否',
            '是' if r['favorite'] else '否',
            r['actor_names'] or '',
            tags_str,
            r['user_note'] or '',
        ])
    return Response(
        content=buf.getvalue().encode('utf-8'),
        media_type='text/csv; charset=utf-8',
        headers={'X-AVHub-Export-Count': str(len(rows))},
    )


@app.get('/api/library/stats')
def library_stats():
    with read_connection() as db:
        rows = db.execute('''
            SELECT m.size, m.duration, m.width, m.height, m.ext, m.watched, m.favorite, m.progress, m.last_played,
                   m.kind, m.thumbnail, m.custom_cover, COALESCE(c.media_type, '') AS catalog_media_type,
                   COALESCE(c.metadata_status, '') AS catalog_metadata_status,
                   COALESCE(c.overview, '') AS catalog_overview, COALESCE(c.maker, '') AS catalog_maker, m.tags
            FROM media m
            LEFT JOIN media_catalog_meta c ON c.media_id = m.id
            WHERE m.missing = 0
        ''').fetchall()
        missing_actors_count = db.execute('''
            SELECT COUNT(*) FROM media m
            WHERE m.missing = 0 AND NOT EXISTS (SELECT 1 FROM media_actors ma WHERE ma.media_id = m.id)
        ''').fetchone()[0]
        sub_root = DATA / 'subtitles'
        attached_sub_ids: set[int] = set()
        if sub_root.is_dir():
            try:
                for ent in sub_root.iterdir():
                    if ent.is_dir() and ent.name.isdigit():
                        try:
                            if any(f.is_file() and f.suffix.lower() in {'.srt', '.ass', '.ssa', '.vtt'} for f in ent.iterdir()):
                                attached_sub_ids.add(int(ent.name))
                        except OSError:
                            pass
            except OSError:
                pass
        no_emb_rows = db.execute('''
            SELECT id FROM media WHERE missing = 0 AND (subtitles IS NULL OR subtitles = '' OR subtitles = '[]')
        ''').fetchall()
        missing_subtitles_count = sum(1 for r in no_emb_rows if int(r['id']) not in attached_sub_ids)
        actor_rows = db.execute('''
            SELECT a.id, a.name, COUNT(ma.media_id) AS cnt
            FROM actors a
            JOIN media_actors ma ON ma.actor_id = a.id
            JOIN media m ON m.id = ma.media_id AND m.missing = 0
            GROUP BY a.id
            ORDER BY cnt DESC, a.name ASC
            LIMIT 10
        ''').fetchall()
        watched_actor_rows = db.execute('''
            SELECT a.id, a.name, COUNT(ma.media_id) AS cnt, SUM(COALESCE(m.duration, 0)) AS dur
            FROM actors a
            JOIN media_actors ma ON ma.actor_id = a.id
            JOIN media m ON m.id = ma.media_id AND m.missing = 0 AND (m.watched = 1 OR m.last_played > 0)
            GROUP BY a.id
            ORDER BY cnt DESC, dur DESC, a.name ASC
            LIMIT 10
        ''').fetchall()
        top_rated_rows = db.execute('''
            SELECT id, COALESCE(NULLIF(title, ''), name) AS title, rating, duration, favorite
            FROM media
            WHERE missing = 0 AND rating >= 4
            ORDER BY rating DESC, favorite DESC, last_played DESC, id DESC
            LIMIT 12
        ''').fetchall()
    total_items = len(rows)
    total_bytes = 0
    total_duration = 0.0
    watched_count = 0
    favorite_count = 0
    in_progress_count = 0
    matched_count = 0
    missing_cover_count = 0
    missing_overview_count = 0
    unmatched_count = 0
    res_counts = {'8K': 0, '4K': 0, 'QHD': 0, 'FHD': 0, 'HD': 0, 'SD': 0, 'OTHER': 0}
    fmt_counts: dict[str, int] = {}
    tag_counts: dict[str, int] = {}
    watched_tag_counts: dict[str, int] = {}
    watched_maker_counts: dict[str, int] = {}
    watched_duration = 0.0
    type_counts: dict[str, int] = {}
    monthly_counts: dict[str, list[float]] = {}
    daily_counts: dict[str, list[float]] = {}
    hourly_counts = [0] * 24
    import datetime as _dt
    now_dt = _dt.datetime.now()
    recent_months: list[str] = []
    y, mo = now_dt.year, now_dt.month
    for _ in range(12):
        recent_months.append(f'{y:04d}-{mo:02d}')
        mo -= 1
        if mo == 0:
            mo = 12
            y -= 1
    recent_months.reverse()
    recent_set = set(recent_months)
    today_date = now_dt.date()
    recent_days = [(today_date - _dt.timedelta(days=offset)).strftime('%Y-%m-%d') for offset in range(29, -1, -1)]
    recent_day_set = set(recent_days)
    yearly_days = [(today_date - _dt.timedelta(days=offset)).strftime('%Y-%m-%d') for offset in range(363, -1, -1)]
    yearly_day_set = set(yearly_days)
    yearly_counts: dict[str, int] = {}
    for r in rows:
        lp = r['last_played']
        has_watched_activity = bool(r['watched']) or bool(lp)
        if lp:
            try:
                ts = float(lp)
                if ts > 1e11:
                    ts /= 1000.0
                if ts > 0:
                    dt_item = _dt.datetime.fromtimestamp(ts)
                    mk = dt_item.strftime('%Y-%m')
                    if mk in recent_set:
                        bucket = monthly_counts.setdefault(mk, [0.0, 0.0])
                        bucket[0] += 1.0
                        bucket[1] += float(r['duration'] or 0) / 3600.0
                    dk = dt_item.strftime('%Y-%m-%d')
                    if dk in recent_day_set:
                        dbucket = daily_counts.setdefault(dk, [0.0, 0.0])
                        dbucket[0] += 1.0
                        dbucket[1] += float(r['duration'] or 0) / 3600.0
                    if dk in yearly_day_set:
                        yearly_counts[dk] = yearly_counts.get(dk, 0) + 1
                    hourly_counts[dt_item.hour] += 1
            except (ValueError, OSError, OverflowError):
                pass
        if r['watched']:
            watched_duration += float(r['duration'] or 0)
        elif float(r['progress'] or 0) > 0:
            watched_duration += min(float(r['duration'] or 0), float(r['progress'] or 0))
        if has_watched_activity:
            maker = str(r['catalog_maker'] or '').strip()
            if maker:
                watched_maker_counts[maker] = watched_maker_counts.get(maker, 0) + 1
        total_bytes += int(r['size'] or 0)
        total_duration += float(r['duration'] or 0)
        if r['watched']:
            watched_count += 1
        elif float(r['progress'] or 0) > 0:
            in_progress_count += 1
        if r['favorite']:
            favorite_count += 1
        if (r['catalog_metadata_status'] or '') == 'matched':
            matched_count += 1
        else:
            unmatched_count += 1
        if not (r['thumbnail'] or r['custom_cover']):
            missing_cover_count += 1
        if not (r['catalog_overview'] or '').strip():
            missing_overview_count += 1
        w, h = int(r['width'] or 0), int(r['height'] or 0)
        short = min(w, h) if (w > 0 and h > 0) else 0
        if short >= 4320:
            res_counts['8K'] += 1
        elif short >= 2160:
            res_counts['4K'] += 1
        elif short >= 1440:
            res_counts['QHD'] += 1
        elif short >= 1080:
            res_counts['FHD'] += 1
        elif short >= 720:
            res_counts['HD'] += 1
        elif short > 0:
            res_counts['SD'] += 1
        else:
            res_counts['OTHER'] += 1
        ext = str(r['ext'] or '').lstrip('.').upper()
        if ext:
            fmt_counts[ext] = fmt_counts.get(ext, 0) + 1
        mtype = str(r['catalog_media_type'] or '') or ('movie' if r['kind'] == 'movie' else 'series' if r['kind'] == 'episode' else 'other')
        type_counts[mtype] = type_counts.get(mtype, 0) + 1
        raw_tags = r['tags']
        if raw_tags:
            try:
                parsed = json.loads(raw_tags)
                if isinstance(parsed, list):
                    for t in parsed:
                        if isinstance(t, str) and t.strip():
                            key = t.strip()
                            tag_counts[key] = tag_counts.get(key, 0) + 1
                            if has_watched_activity:
                                watched_tag_counts[key] = watched_tag_counts.get(key, 0) + 1
            except (ValueError, TypeError):
                pass
    res_labels = [('8K', '8K'), ('4K', '4K'), ('QHD', '2K'), ('FHD', '1080P'), ('HD', '720P'), ('SD', 'SD'), ('OTHER', '未知')]
    return {
        'total_items': total_items,
        'total_bytes': total_bytes,
        'total_duration_seconds': round(total_duration, 1),
        'watched_count': watched_count,
        'favorite_count': favorite_count,
        'in_progress_count': in_progress_count,
        'matched_count': matched_count,
        'resolutions': [{'key': k, 'label': lbl, 'count': res_counts[k]} for k, lbl in res_labels if res_counts[k] > 0],
        'formats': [{'ext': k, 'count': v} for k, v in sorted(fmt_counts.items(), key=lambda x: (-x[1], x[0]))[:8]],
        'top_tags': [{'tag': k, 'count': v} for k, v in sorted(tag_counts.items(), key=lambda x: (-x[1], x[0]))[:14]],
        'top_actors': [{'id': int(a['id']), 'name': str(a['name']), 'count': int(a['cnt'])} for a in actor_rows],
        'media_types': [{'type': k, 'count': v} for k, v in sorted(type_counts.items(), key=lambda x: (-x[1], x[0]))],
        'monthly_activity': [{'month': mk, 'count': int(monthly_counts.get(mk, [0.0, 0.0])[0]), 'hours': round(monthly_counts.get(mk, [0.0, 0.0])[1], 1)} for mk in recent_months],
        'daily_activity': [{'date': dk, 'count': int(daily_counts.get(dk, [0.0, 0.0])[0]), 'hours': round(daily_counts.get(dk, [0.0, 0.0])[1], 1)} for dk in recent_days],
        'yearly_heatmap': [{'date': dk, 'count': int(yearly_counts.get(dk, 0))} for dk in yearly_days],
        'watched_hours': round(watched_duration / 3600.0, 1),
        'watched_actors': [{'id': int(a['id']), 'name': str(a['name']), 'count': int(a['cnt']), 'hours': round(float(a['dur'] or 0) / 3600.0, 1)} for a in watched_actor_rows],
        'watched_tags': [{'tag': k, 'count': v} for k, v in sorted(watched_tag_counts.items(), key=lambda x: (-x[1], x[0]))[:10]],
        'watched_makers': [{'maker': k, 'count': v} for k, v in sorted(watched_maker_counts.items(), key=lambda x: (-x[1], x[0]))[:8]],
        'hourly_activity': [{'hour': h, 'count': hourly_counts[h]} for h in range(24)],
        'top_rated': [{'id': int(r['id']), 'title': str(r['title']), 'rating': float(r['rating'] or 0), 'duration': float(r['duration'] or 0), 'favorite': bool(r['favorite'])} for r in top_rated_rows],
        'completeness': {
            'unmatched': unmatched_count,
            'missing_cover': missing_cover_count,
            'missing_overview': missing_overview_count,
            'missing_actors': int(missing_actors_count),
            'missing_subtitles': int(missing_subtitles_count),
        },
    }


@app.get('/api/library/journal')
def library_journal(date: str = Query(..., pattern=r'^\d{4}-\d{2}-\d{2}$')):
    import datetime as _dt
    try:
        target_day = _dt.date.fromisoformat(date)
    except ValueError:
        raise HTTPException(400, '日期格式无效')
    day_start = _dt.datetime(target_day.year, target_day.month, target_day.day, 0, 0, 0).timestamp()
    day_end = day_start + 86400.0
    with read_connection() as db:
        rows = db.execute(
            'SELECT m.id, m.title, m.name, cm.localized_title AS catalog_localized_title, '
            'm.duration, m.progress, m.watched, m.favorite, m.rating, m.user_note, m.last_played, m.width, m.height, m.ext '
            'FROM media m LEFT JOIN media_catalog_meta cm ON cm.media_id = m.id '
            'WHERE m.last_played IS NOT NULL AND m.last_played > 0 '
            'AND ((m.last_played >= ? AND m.last_played < ?) OR (m.last_played >= ? AND m.last_played < ?)) '
            'ORDER BY m.last_played DESC LIMIT 100',
            (day_start, day_end, day_start * 1000.0, day_end * 1000.0),
        ).fetchall()
    items = []
    total_dur = 0.0
    for r in rows:
        ts = float(r['last_played'] or 0)
        if ts > 1e11:
            ts /= 1000.0
        dur = float(r['duration'] or 0)
        total_dur += dur
        time_str = _dt.datetime.fromtimestamp(ts).strftime('%H:%M') if ts > 0 else ''
        items.append({
            'id': int(r['id']),
            'title': str(r['catalog_localized_title'] or r['title'] or r['name'] or ''),
            'name': str(r['name'] or ''),
            'duration': round(dur, 1),
            'progress': round(float(r['progress'] or 0), 1),
            'watched': bool(r['watched']),
            'favorite': bool(r['favorite']),
            'rating': int(r['rating']) if r['rating'] is not None else None,
            'user_note': str(r['user_note'] or ''),
            'played_at': time_str,
            'width': int(r['width'] or 0),
            'height': int(r['height'] or 0),
            'ext': str(r['ext'] or '').lstrip('.').upper(),
        })
    return {
        'date': date,
        'count': len(items),
        'total_duration_seconds': round(total_dur, 1),
        'items': items,
    }


@app.get('/api/library/incomplete')
def library_incomplete(kind: Literal['unmatched', 'cover', 'overview', 'actors', 'anomalous'] = 'unmatched', limit: int = Query(default=60, ge=1, le=120)):
    with read_connection() as db:
        if kind == 'anomalous':
            rows = db.execute(
                "SELECT * FROM media WHERE missing=0 AND (COALESCE(size,0)=0 OR COALESCE(duration,0)<=0 OR COALESCE(width,0)<=0 OR COALESCE(video_codec,'')='') ORDER BY created_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
        elif kind == 'cover':
            rows = db.execute(
                "SELECT * FROM media WHERE missing=0 AND COALESCE(thumbnail,'')='' AND COALESCE(custom_cover,'')='' ORDER BY created_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
        elif kind == 'overview':
            rows = db.execute(
                "SELECT m.* FROM media m LEFT JOIN media_catalog_meta c ON c.media_id=m.id "
                "WHERE m.missing=0 AND TRIM(COALESCE(c.overview,''))='' ORDER BY m.created_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
        elif kind == 'actors':
            rows = db.execute(
                "SELECT m.* FROM media m WHERE m.missing=0 AND NOT EXISTS (SELECT 1 FROM media_actors ma WHERE ma.media_id=m.id) "
                "ORDER BY m.created_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
        else:
            rows = db.execute(
                "SELECT m.* FROM media m LEFT JOIN media_catalog_meta c ON c.media_id=m.id "
                "WHERE m.missing=0 AND COALESCE(c.metadata_status,'')!='matched' ORDER BY m.created_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
        items = [row_dict(r) for r in rows]
        if items:
            ph = ','.join('?' for _ in items)
            meta_rows = {
                r['media_id']: dict(r)
                for r in db.execute(
                    f'SELECT media_id,media_type,metadata_status,number,normalized_number,maker,studio,release_date,localized_title,year '
                    f'FROM media_catalog_meta WHERE media_id IN ({ph})',
                    [item['id'] for item in items],
                )
            }
            for item in items:
                meta = meta_rows.get(item['id'])
                if meta:
                    item['catalog_media_type'] = meta['media_type']
                    item['catalog_metadata_status'] = meta['metadata_status']
                    item['catalog_number'] = meta['number']
                    item['catalog_normalized_number'] = meta['normalized_number']
                    item['catalog_maker'] = meta['maker']
                    item['catalog_studio'] = meta['studio']
                    item['catalog_release_date'] = meta['release_date']
                    item['catalog_localized_title'] = meta['localized_title']
                    item['catalog_year'] = meta['year']
    return {'items': items, 'kind': kind}


@app.get('/api/library/tags')
def library_tags():
    counts: dict[str, int] = {}
    with read_connection() as db:
        for r in db.execute("SELECT tags FROM media WHERE missing=0 AND tags IS NOT NULL AND tags!='' AND tags!='[]'"):
            try:
                parsed = json.loads(r['tags'])
            except Exception:
                continue
            if not isinstance(parsed, list):
                continue
            for t in parsed:
                if isinstance(t, str) and t.strip():
                    key = t.strip()
                    counts[key] = counts.get(key, 0) + 1
    items = [{'tag': k, 'count': v} for k, v in sorted(counts.items(), key=lambda kv: (-kv[1], kv[0].lower()))]
    return {'items': items, 'total': len(items)}


class TagRenameInput(BaseModel):
    source: str = Field(min_length=1, max_length=60)
    target: str = Field(min_length=1, max_length=60)


class TagDeleteInput(BaseModel):
    tag: str = Field(min_length=1, max_length=60)


@app.post('/api/library/tags/rename')
def rename_library_tag(body: TagRenameInput):
    src = body.source.strip()
    dst = body.target.strip()
    if not src or not dst:
        raise HTTPException(400, '标签名称不能为空')
    if src == dst:
        return {'ok': True, 'updated': 0}
    updated = 0
    now = time.time()
    with connection() as db:
        rows = db.execute("SELECT id, tags FROM media WHERE tags IS NOT NULL AND tags!='' AND tags!='[]'").fetchall()
        for r in rows:
            try:
                parsed = json.loads(r['tags'])
            except Exception:
                continue
            if not isinstance(parsed, list):
                continue
            cleaned = [t.strip() for t in parsed if isinstance(t, str) and t.strip()]
            if src not in cleaned:
                continue
            merged = list(dict.fromkeys(dst if t == src else t for t in cleaned))
            db.execute('UPDATE media SET tags=?, updated_at=? WHERE id=?', (json.dumps(merged, ensure_ascii=False), now, r['id']))
            updated += 1
    return {'ok': True, 'updated': updated}


@app.post('/api/library/tags/delete')
def delete_library_tag(body: TagDeleteInput):
    target = body.tag.strip()
    if not target:
        raise HTTPException(400, '标签名称不能为空')
    updated = 0
    now = time.time()
    with connection() as db:
        rows = db.execute("SELECT id, tags FROM media WHERE tags IS NOT NULL AND tags!='' AND tags!='[]'").fetchall()
        for r in rows:
            try:
                parsed = json.loads(r['tags'])
            except Exception:
                continue
            if not isinstance(parsed, list):
                continue
            cleaned = [t.strip() for t in parsed if isinstance(t, str) and t.strip()]
            if target not in cleaned:
                continue
            remaining = [t for t in cleaned if t != target]
            db.execute('UPDATE media SET tags=?, updated_at=? WHERE id=?', (json.dumps(remaining, ensure_ascii=False), now, r['id']))
            updated += 1
    return {'ok': True, 'updated': updated}


class TagRuleInput(BaseModel):
    keyword: str = Field(min_length=1, max_length=80)
    tag: str = Field(min_length=1, max_length=60)
    scope: Literal['all', 'filename', 'path', 'title'] = 'all'
    preview: bool = True


@app.post('/api/library/tags/apply-rule')
def apply_library_tag_rule(body: TagRuleInput):
    kw = body.keyword.strip()
    tag = body.tag.strip()
    if not kw or not tag:
        raise HTTPException(400, '关键词与目标标签不能为空')
    needle = kw.lower()
    matched_rows: list[tuple[int, str, str, list[str]]] = []
    with read_connection() as db:
        rows = db.execute('SELECT id, title, name, path, tags FROM media WHERE missing=0').fetchall()
    for r in rows:
        haystack = (
            f"{r['name'] or ''} {r['path'] or ''} {r['title'] or ''}" if body.scope == 'all'
            else str(r['name'] or '') if body.scope == 'filename'
            else str(r['path'] or '') if body.scope == 'path'
            else str(r['title'] or '')
        ).lower()
        if needle not in haystack:
            continue
        try:
            existing = [t.strip() for t in json.loads(r['tags'] or '[]') if isinstance(t, str) and t.strip()]
        except Exception:
            existing = []
        if tag in existing:
            continue
        matched_rows.append((int(r['id']), str(r['title'] or r['name'] or ''), str(r['name'] or ''), existing))
    if body.preview:
        return {
            'ok': True,
            'preview': True,
            'matched': len(matched_rows),
            'samples': [{'id': mid, 'title': title, 'name': name} for mid, title, name, _ in matched_rows[:8]],
        }
    now = time.time()
    with connection() as db:
        for mid, _, _, existing in matched_rows:
            db.execute(
                'UPDATE media SET tags=?, updated_at=? WHERE id=?',
                (json.dumps([*existing, tag], ensure_ascii=False), now, mid),
            )
    return {'ok': True, 'preview': False, 'updated': len(matched_rows)}


@app.post('/api/library/tags/auto-specs')
def auto_tag_library_specs():
    zh_re = re.compile(r'(zh|chi|chs|cht|zho|中文|简|繁|汉|國語|国语)', re.IGNORECASE)
    updated = 0
    now = time.time()
    with connection() as db:
        rows = db.execute('SELECT id, width, height, subtitles, tags FROM media WHERE missing=0').fetchall()
        for r in rows:
            try:
                existing = [t.strip() for t in json.loads(r['tags'] or '[]') if isinstance(t, str) and t.strip()]
            except Exception:
                existing = []
            additions: list[str] = []
            w, h = int(r['width'] or 0), int(r['height'] or 0)
            short = min(w, h) if (w > 0 and h > 0) else 0
            if short >= 4320 and '8K' not in existing:
                additions.append('8K')
            elif short >= 2160 and '4K' not in existing:
                additions.append('4K')
            if '中文字幕' not in existing:
                try:
                    subs = json.loads(r['subtitles'] or '[]')
                except Exception:
                    subs = []
                if isinstance(subs, list) and any(
                    isinstance(s, dict) and zh_re.search(f"{s.get('language') or ''} {s.get('title') or ''}")
                    for s in subs
                ):
                    additions.append('中文字幕')
            if additions:
                merged = list(dict.fromkeys([*existing, *additions]))
                db.execute('UPDATE media SET tags=?, updated_at=? WHERE id=?', (json.dumps(merged, ensure_ascii=False), now, r['id']))
                updated += 1
    return {'ok': True, 'updated': updated}


class ExportClipInput(BaseModel):
    start: float = Field(ge=0, allow_inf_nan=False)
    end: float = Field(gt=0, allow_inf_nan=False)


class ExportReelInput(BaseModel):
    segments: list[ExportClipInput] = Field(min_length=2, max_length=24)


@app.post('/api/media/{media_id}/export-reel')
def export_media_reel(media_id: int, body: ExportReelInput):
    from starlette.background import BackgroundTask
    total_dur = 0.0
    for seg in body.segments:
        if seg.end <= seg.start or (seg.end - seg.start) > 1800:
            raise HTTPException(400, '片段起止时间无效（单段需大于 0 且不超过 30 分钟）')
        total_dur += (seg.end - seg.start)
    if total_dur > 7200:
        raise HTTPException(400, '合集总时长不能超过 120 分钟')
    item = media_record(media_id)
    if item.get('missing') or not item.get('path'):
        raise HTTPException(404, '原视频文件不可用')
    source_path = Path(item['path'])
    if not source_path.is_file():
        raise HTTPException(404, '原视频文件不存在或磁盘离线')
    suffix = source_path.suffix.lower()
    if suffix not in {'.mp4', '.mkv', '.mov', '.ts', '.m4v', '.webm'}:
        suffix = '.mp4'
    export_dir = DATA / 'exports'
    work_dir = export_dir / f'reel_{media_id}_{uuid.uuid4().hex[:10]}'
    work_dir.mkdir(parents=True, exist_ok=True)
    ffmpeg = executable('ffmpeg')
    part_paths: list[Path] = []
    try:
        for idx, seg in enumerate(body.segments):
            part = work_dir / f'part_{idx:02d}{suffix}'
            cmd = [
                ffmpeg, '-v', 'error', '-nostdin',
                '-ss', f'{seg.start:.3f}', '-to', f'{seg.end:.3f}',
                '-i', str(source_path),
                '-c', 'copy', '-map', '0:v?', '-map', '0:a?', '-map', '0:s?',
                '-avoid_negative_ts', 'make_zero',
                '-y', str(part),
            ]
            code, _, err = scan_process(cmd, 180, None)
            if code != 0 or not part.is_file() or part.stat().st_size == 0:
                detail = (err.decode('utf-8', errors='replace').strip() if isinstance(err, (bytes, bytearray)) else str(err or '')).splitlines()
                raise HTTPException(500, f"第 {idx + 1} 段无损切片失败：{detail[-1][:140] if detail else '容器不支持流拷贝'}")
            part_paths.append(part)
        list_file = work_dir / 'concat.txt'
        lines = ["file '" + str(p).replace("'", "'\\''") + "'" for p in part_paths]
        list_file.write_text('\n'.join(lines) + '\n', encoding='utf-8')
        out_path = work_dir / f'reel_merged{suffix}'
        concat_cmd = [
            ffmpeg, '-v', 'error', '-nostdin',
            '-f', 'concat', '-safe', '0',
            '-i', str(list_file),
            '-c', 'copy',
            '-y', str(out_path),
        ]
        code, _, err = scan_process(concat_cmd, 240, None)
        if code != 0 or not out_path.is_file() or out_path.stat().st_size == 0:
            detail = (err.decode('utf-8', errors='replace').strip() if isinstance(err, (bytes, bytearray)) else str(err or '')).splitlines()
            raise HTTPException(500, f"无损合集拼接失败：{detail[-1][:140] if detail else '流参数不一致或容器不支持拼接'}")
    except BaseException:
        shutil.rmtree(work_dir, ignore_errors=True)
        raise
    safe_stem = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', '_', source_path.stem).strip(' .')[:100] or f'media_{media_id}'
    dl_name = f'{safe_stem}_reel_{len(part_paths)}clips{suffix}'
    return FileResponse(out_path, filename=dl_name, media_type='application/octet-stream', background=BackgroundTask(shutil.rmtree, work_dir, True))


@app.post('/api/media/{media_id}/export-clip')
def export_media_clip(media_id: int, body: ExportClipInput):
    from starlette.background import BackgroundTask
    if body.end <= body.start or (body.end - body.start) > 3600:
        raise HTTPException(400, '片段起止时间无效（结束时间需大于开始时间，且单段不超过 60 分钟）')
    item = media_record(media_id)
    if item.get('missing') or not item.get('path'):
        raise HTTPException(404, '原视频文件不可用')
    source_path = Path(item['path'])
    if not source_path.is_file():
        raise HTTPException(404, '原视频文件不存在或磁盘离线')
    suffix = source_path.suffix.lower()
    if suffix not in {'.mp4', '.mkv', '.mov', '.ts', '.m4v', '.webm'}:
        suffix = '.mp4'
    export_dir = DATA / 'exports'
    export_dir.mkdir(parents=True, exist_ok=True)
    tmp_out = export_dir / f'clip_{media_id}_{uuid.uuid4().hex[:10]}{suffix}'
    ffmpeg = executable('ffmpeg')
    cmd = [
        ffmpeg, '-v', 'error', '-nostdin',
        '-ss', f'{body.start:.3f}', '-to', f'{body.end:.3f}',
        '-i', str(source_path),
        '-c', 'copy', '-map', '0:v?', '-map', '0:a?', '-map', '0:s?',
        '-avoid_negative_ts', 'make_zero',
        '-y', str(tmp_out),
    ]
    code, _, err = scan_process(cmd, 180, None)
    if code != 0 or not tmp_out.is_file() or tmp_out.stat().st_size == 0:
        tmp_out.unlink(missing_ok=True)
        detail = (err.decode('utf-8', errors='replace').strip() if isinstance(err, (bytes, bytearray)) else str(err or '')).splitlines()
        raise HTTPException(500, f"无损片段导出失败：{detail[-1][:160] if detail else '容器不支持流拷贝'}")
    safe_stem = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', '_', source_path.stem).strip(' .')[:120] or f'media_{media_id}'
    dl_name = f'{safe_stem}_{int(body.start)}s-{int(body.end)}s{suffix}'
    return FileResponse(tmp_out, filename=dl_name, media_type='application/octet-stream', background=BackgroundTask(tmp_out.unlink, missing_ok=True))


@app.post('/api/media/{media_id}/reingest-sidecar')
def reingest_media_sidecar(media_id: int):
    item = media_record(media_id)
    if item.get('missing') or not item.get('path'):
        raise HTTPException(404, '原视频文件不可用')
    path = Path(item['path'])
    if not path.is_file():
        raise HTTPException(404, '原视频文件不存在或磁盘离线')
    with connection() as db:
        updated = ingest_local_sidecar_metadata(db, media_id, path, force=True)
    return {'ok': True, 'media_id': media_id, 'updated': updated}


@app.post('/api/roots/{root_id}/reingest-sidecars')
def reingest_root_sidecars(root_id: int):
    with read_connection() as db:
        root_row = db.execute('SELECT id, path FROM roots WHERE id=?', (root_id,)).fetchone()
        if not root_row:
            raise HTTPException(404, '媒体目录不存在')
        rows = db.execute('SELECT id, path FROM media WHERE root_id=? AND missing=0 ORDER BY id ASC', (root_id,)).fetchall()
    _SIDECAR_DIR_CACHE.clear()
    updated = 0
    with connection() as db:
        for row in rows:
            p = Path(row['path'])
            if p.is_file() and ingest_local_sidecar_metadata(db, int(row['id']), p, force=True):
                updated += 1
    return {'ok': True, 'root_id': root_id, 'processed': len(rows), 'updated': updated}


@app.get('/api/storage/preview-cache')
def preview_cache_status():
    def measure(folder: Path, recursive: bool = False):
        if not folder.is_dir():
            return {'files': 0, 'bytes': 0}
        count, total = 0, 0
        iterator = folder.rglob('*') if recursive else folder.iterdir()
        for p in iterator:
            try:
                if p.is_file() and not p.is_symlink():
                    count += 1
                    total += p.stat().st_size
            except OSError:
                continue
        return {'files': count, 'bytes': total}
    thumbs_count, thumbs_bytes, hd_count, hd_bytes = 0, 0, 0, 0
    thumbs_dir = DATA / 'thumbs'
    if thumbs_dir.is_dir():
        for p in thumbs_dir.iterdir():
            try:
                if not p.is_file() or p.is_symlink():
                    continue
                sz = p.stat().st_size
                if p.name.endswith('.hd2.jpg') or p.name.endswith('.hd.jpg'):
                    hd_count += 1
                    hd_bytes += sz
                else:
                    thumbs_count += 1
                    thumbs_bytes += sz
            except OSError:
                continue
    return {
        'hover_previews': measure(DATA / 'hover-previews'),
        'storyboards': measure(DATA / 'storyboards'),
        'thumbs': {'files': thumbs_count, 'bytes': thumbs_bytes},
        'hd_thumbs': {'files': hd_count, 'bytes': hd_bytes},
        'gallery': measure(DATA / 'gallery', recursive=True),
        'native_captures': measure(DATA / 'native-captures', recursive=True),
        'ai_temp': measure(DATA / 'ai-subtitles-tmp', recursive=True),
        'exports': measure(DATA / 'exports', recursive=True),
        'managed_subtitles': measure(DATA / 'subtitles', recursive=True),
    }


@app.post('/api/storage/preview-cache/clear')
def clear_preview_cache():
    removed, freed = 0, 0
    for name in ('hover-previews', 'storyboards', 'native-captures', 'ai-subtitles-tmp', 'exports'):
        folder = (DATA / name).resolve()
        if not folder.is_dir():
            continue
        for p in list(folder.rglob('*')):
            try:
                resolved = p.resolve()
                if folder in resolved.parents and resolved.is_file() and not p.is_symlink():
                    sz = resolved.stat().st_size
                    resolved.unlink(missing_ok=True)
                    removed += 1
                    freed += sz
            except OSError:
                continue
    thumbs_dir = (DATA / 'thumbs').resolve()
    if thumbs_dir.is_dir():
        for p in list(thumbs_dir.iterdir()):
            try:
                if not (p.name.endswith('.hd2.jpg') or p.name.endswith('.hd.jpg')) or p.is_symlink():
                    continue
                resolved = p.resolve()
                if resolved.parent == thumbs_dir and resolved.is_file():
                    sz = resolved.stat().st_size
                    resolved.unlink(missing_ok=True)
                    removed += 1
                    freed += sz
            except OSError:
                continue
    return {'ok': True, 'removed': removed, 'freed_bytes': freed}


@app.get('/api/library/largest')
def library_largest(
    watch_status: Literal['all', 'watched', 'unwatched'] = 'all',
    root_id: int | None = None,
    mode: Literal['largest', 'short'] = 'largest',
    limit: int = Query(default=50, ge=1, le=100),
):
    clauses = ['missing=0', 'COALESCE(size,0)>0']
    args: list[Any] = []
    if mode == 'short':
        clauses.append('COALESCE(duration,0)>0 AND duration<=60')
    if watch_status == 'watched':
        clauses.append('watched=1')
    elif watch_status == 'unwatched':
        clauses.append('watched=0')
    if root_id is not None:
        clauses.append('root_id=?')
        args.append(root_id)
    where = ' AND '.join(clauses)
    order = 'duration ASC, size DESC, id ASC' if mode == 'short' else 'size DESC, id ASC'
    with read_connection() as db:
        rows = db.execute(
            f'SELECT id, title, name, path, root_id, ext, size, duration, width, height, video_codec, watched, favorite '
            f'FROM media WHERE {where} ORDER BY {order} LIMIT ?',
            [*args, limit],
        ).fetchall()
    items = []
    total_bytes = 0
    for r in rows:
        size = int(r['size'] or 0)
        duration = float(r['duration'] or 0)
        total_bytes += size
        bitrate = round((size * 8.0 / duration) / 1_000_000.0, 1) if duration > 1 else 0.0
        items.append({
            'id': r['id'],
            'title': r['title'] or r['name'],
            'name': r['name'],
            'path': r['path'],
            'root_id': r['root_id'],
            'ext': (r['ext'] or '').lstrip('.').upper(),
            'size': size,
            'duration': round(duration, 1),
            'width': int(r['width'] or 0),
            'height': int(r['height'] or 0),
            'video_codec': r['video_codec'] or '',
            'watched': bool(r['watched']),
            'favorite': bool(r['favorite']),
            'bitrate_mbps': bitrate,
        })
    return {'items': items, 'total_bytes': total_bytes}


@app.get('/api/library/duplicates')
def library_duplicates():
    with read_connection() as db:
        rows = db.execute('''
            SELECT m.id, m.title, m.name, m.path, m.ext, m.size, m.duration, m.width, m.height,
                   m.video_codec, m.audio_tracks, COALESCE(c.normalized_number, '') AS catalog_normalized_number,
                   COALESCE(c.number, '') AS catalog_number
            FROM media m
            LEFT JOIN media_catalog_meta c ON c.media_id = m.id
            WHERE m.missing = 0
            ORDER BY m.id ASC
        ''').fetchall()
    used: set[int] = set()
    groups = []

    def count_managed_subs(mid: int) -> int:
        sub_dir = DATA / 'subtitles' / str(mid)
        if not sub_dir.is_dir():
            return 0
        try:
            return sum(1 for p in sub_dir.iterdir() if p.is_file() and p.suffix.lower() in {'.srt', '.ass', '.ssa', '.vtt'})
        except OSError:
            return 0

    def first_audio_codec(raw_tracks: Any) -> str:
        try:
            tracks = json.loads(raw_tracks) if isinstance(raw_tracks, str) else raw_tracks
            if isinstance(tracks, list) and tracks and isinstance(tracks[0], dict):
                return str(tracks[0].get('codec') or tracks[0].get('codec_name') or '').upper()
        except Exception:
            pass
        return ''

    def format_entry(r):
        mid = int(r['id'])
        w, h = int(r['width'] or 0), int(r['height'] or 0)
        sz = int(r['size'] or 0)
        dur = float(r['duration'] or 0)
        bitrate = round((sz * 8.0) / dur / 1_000_000.0, 1) if (sz > 0 and dur > 1.0) else 0.0
        sub_cnt = count_managed_subs(mid)
        short_edge = min(w, h) if (w > 0 and h > 0) else 0
        res = '8K' if short_edge >= 4320 else '4K' if short_edge >= 2160 else '2K' if short_edge >= 1440 else '1080P' if short_edge >= 1080 else '720P' if short_edge >= 720 else ('SD' if short_edge > 0 else '')
        return {
            'id': mid,
            'title': str(r['title'] or r['name'] or ''),
            'name': str(r['name'] or ''),
            'path': str(r['path'] or ''),
            'ext': str(r['ext'] or '').lstrip('.').upper(),
            'size': sz,
            'duration': round(dur, 1),
            'width': w,
            'height': h,
            'resolution': res,
            'video_codec': str(r['video_codec'] or '').upper(),
            'audio_codec': first_audio_codec(r['audio_tracks']),
            'bitrate_mbps': bitrate,
            'subtitle_count': sub_cnt,
            'number': str(r['catalog_number'] or r['catalog_normalized_number'] or ''),
            '_short': short_edge,
        }

    def add_group(reason: str, label: str, bucket):
        if len(bucket) < 2:
            return
        entries = [format_entry(r) for r in bucket]
        entries.sort(key=lambda x: (x['_short'], x['bitrate_mbps'], x['subtitle_count'], x['size'], -x['id']), reverse=True)
        for idx, item in enumerate(entries):
            item['recommended'] = idx == 0
            item.pop('_short', None)
            used.add(item['id'])
        reclaim = sum(item['size'] for item in entries[1:])
        groups.append({'reason': reason, 'label': label, 'reclaimable_bytes': reclaim, 'items': entries})

    # 1. Exact normalized catalog number (JAV / FC2 / etc.)
    by_number: dict[str, list] = {}
    for r in rows:
        num = (r['catalog_normalized_number'] or '').strip().upper()
        if num:
            by_number.setdefault(num, []).append(r)
    for num, bucket in by_number.items():
        if len(bucket) >= 2:
            add_group('number', f'相同番号 · {bucket[0]["catalog_number"] or num}', bucket)

    # 2. Identical file size + rounded duration (exact copies)
    by_size_dur: dict[tuple[int, int], list] = {}
    for r in rows:
        if r['id'] in used:
            continue
        sz = int(r['size'] or 0)
        dur = int(round(float(r['duration'] or 0)))
        if sz > 1024 * 1024 and dur > 0:
            by_size_dur.setdefault((sz, dur), []).append(r)
    for (_, _), bucket in by_size_dur.items():
        if len(bucket) >= 2:
            add_group('exact-size', '相同文件大小与时长', bucket)

    # 3. Same normalized title + similar duration (+/- 3s)
    by_title: dict[str, list] = {}
    for r in rows:
        if r['id'] in used:
            continue
        raw_title = str(r['title'] or '').strip().lower()
        norm = re.sub(r'[\s._\-\[\]()（）【】]+', '', raw_title)
        if len(norm) >= 3:
            by_title.setdefault(norm, []).append(r)
    for _, bucket in by_title.items():
        if len(bucket) < 2:
            continue
        bucket.sort(key=lambda r: float(r['duration'] or 0))
        cluster = [bucket[0]]
        for r in bucket[1:]:
            if abs(float(r['duration'] or 0) - float(cluster[0]['duration'] or 0)) <= 3.0:
                cluster.append(r)
            else:
                if len(cluster) >= 2:
                    add_group('title-duration', f'同名同片长 · {cluster[0]["title"]}', cluster)
                cluster = [r]
        if len(cluster) >= 2:
            add_group('title-duration', f'同名同片长 · {cluster[0]["title"]}', cluster)

    # 4. Multi-quality versions (same base title after stripping resolution/codec/release tags + duration +/- 5s)
    quality_strip_re = re.compile(
        r'(?:2160p|1440p|1080p|720p|480p|4k|8k|uhd|fhd|hdr10\+?|hdr|dv|dolby|vision|atmos|bluray|blu-?ray|bdrip|web-?dl|webrip|remux|x264|x265|h\.?264|h\.?265|hevc|av1|aac|flac|dts|ac3|ddp|chs|cht|sub|uncensored|leak|10bit|8bit|60fps|30fps)',
        re.IGNORECASE,
    )
    by_base_title: dict[str, list] = {}
    for r in rows:
        if r['id'] in used:
            continue
        raw_title = quality_strip_re.sub(' ', str(r['title'] or ''))
        base_norm = re.sub(r'[\s._\-\[\]()（）【】]+', '', raw_title.lower())
        if len(base_norm) >= 3:
            by_base_title.setdefault(base_norm, []).append(r)
    for _, bucket in by_base_title.items():
        if len(bucket) < 2:
            continue
        bucket.sort(key=lambda r: float(r['duration'] or 0))
        cluster = [bucket[0]]
        for r in bucket[1:]:
            if abs(float(r['duration'] or 0) - float(cluster[0]['duration'] or 0)) <= 5.0:
                cluster.append(r)
            else:
                if len(cluster) >= 2:
                    add_group('multi-quality', f'同片多画质版本 · {cluster[0]["title"]}', cluster)
                cluster = [r]
        if len(cluster) >= 2:
            add_group('multi-quality', f'同片多画质版本 · {cluster[0]["title"]}', cluster)

    groups.sort(key=lambda g: g['reclaimable_bytes'], reverse=True)
    capped = groups[:100]
    return {
        'groups': capped,
        'total_groups': len(groups),
        'total_items': sum(len(g['items']) for g in groups),
        'reclaimable_bytes': sum(g['reclaimable_bytes'] for g in groups),
    }


@app.get('/api/library/smart-collections')
def library_smart_collections():
    with read_connection() as db:
        existing_names = {str(r['name'] or '').strip().lower() for r in db.execute('SELECT name FROM playlists').fetchall()}
        candidates = []

        # 1. Series with >= 3 works
        series_rows = db.execute('''
            SELECT COALESCE(NULLIF(TRIM(c.series_name), ''), '') AS grp, m.id
            FROM media m
            JOIN media_catalog_meta c ON c.media_id = m.id
            WHERE m.missing = 0 AND TRIM(COALESCE(c.series_name, '')) != ''
            ORDER BY m.added_at DESC
        ''').fetchall()
        by_series: dict[str, list[int]] = {}
        for r in series_rows:
            by_series.setdefault(str(r['grp']), []).append(int(r['id']))
        for name, ids in sorted(by_series.items(), key=lambda kv: len(kv[1]), reverse=True)[:10]:
            if len(ids) >= 3:
                title = f'系列 · {name}'
                candidates.append({'kind': 'series', 'name': name, 'playlist_name': title, 'count': len(ids), 'media_ids': ids[:120], 'archived': title.lower() in existing_names or name.lower() in existing_names})

        # 2. Makers with >= 4 works
        maker_rows = db.execute('''
            SELECT COALESCE(NULLIF(TRIM(c.maker), ''), '') AS grp, m.id
            FROM media m
            JOIN media_catalog_meta c ON c.media_id = m.id
            WHERE m.missing = 0 AND TRIM(COALESCE(c.maker, '')) != ''
            ORDER BY m.added_at DESC
        ''').fetchall()
        by_maker: dict[str, list[int]] = {}
        for r in maker_rows:
            by_maker.setdefault(str(r['grp']), []).append(int(r['id']))
        for name, ids in sorted(by_maker.items(), key=lambda kv: len(kv[1]), reverse=True)[:8]:
            if len(ids) >= 4:
                title = f'厂牌 · {name}'
                candidates.append({'kind': 'maker', 'name': name, 'playlist_name': title, 'count': len(ids), 'media_ids': ids[:120], 'archived': title.lower() in existing_names or name.lower() in existing_names})

        # 3. Top tags with >= 5 works
        tag_rows = db.execute('''
            SELECT t.name AS grp, mt.media_id AS id
            FROM media_tags mt
            JOIN tags t ON t.id = mt.tag_id
            JOIN media m ON m.id = mt.media_id
            WHERE m.missing = 0 AND TRIM(COALESCE(t.name, '')) != ''
            ORDER BY m.added_at DESC
        ''').fetchall()
        by_tag: dict[str, list[int]] = {}
        for r in tag_rows:
            by_tag.setdefault(str(r['grp']), []).append(int(r['id']))
        for name, ids in sorted(by_tag.items(), key=lambda kv: len(kv[1]), reverse=True)[:10]:
            if len(ids) >= 5:
                title = f'专题 · {name}'
                candidates.append({'kind': 'tag', 'name': name, 'playlist_name': title, 'count': len(ids), 'media_ids': ids[:120], 'archived': title.lower() in existing_names or name.lower() in existing_names})

    candidates.sort(key=lambda c: (c['archived'], -c['count']))
    return {'items': candidates[:18]}


@app.post('/api/library/batch')
def batch_media(body: BulkInput):
    with connection() as db:
        db.execute('BEGIN IMMEDIATE')
        has_catalog = any(v is not None for v in (body.catalog_media_type, body.maker, body.label, body.year))
        has_base = bool(body.changes.model_fields_set or body.add_tags or body.remove_tags or body.favorite is not None or body.watched is not None)
        if not has_base and not has_catalog:
            raise HTTPException(422, '请至少选择一项修改')
        result = edit_metadata(db,body.media_ids,body.changes,body.add_tags,body.remove_tags,body.favorite,body.watched,merge_group=True) if has_base else {'updated': len(set(body.media_ids))}
        if has_catalog:
            now = time.time()
            for media_id in dict.fromkeys(body.media_ids):
                existing = db.execute('SELECT media_type, maker, label, year FROM media_catalog_meta WHERE media_id=?', (media_id,)).fetchone()
                if existing:
                    db.execute(
                        'UPDATE media_catalog_meta SET media_type=?, maker=?, label=?, year=?, updated_at=? WHERE media_id=?',
                        (
                            body.catalog_media_type if body.catalog_media_type is not None else existing['media_type'],
                            body.maker.strip() if body.maker is not None else existing['maker'],
                            body.label.strip() if body.label is not None else existing['label'],
                            body.year if body.year is not None else existing['year'],
                            now,
                            media_id,
                        ),
                    )
                else:
                    db.execute(
                        '''INSERT INTO media_catalog_meta(media_id, media_type, metadata_status, maker, label, year, updated_at)
                           VALUES(?, ?, 'matched', ?, ?, ?, ?)''',
                        (
                            media_id,
                            body.catalog_media_type or 'other',
                            (body.maker or '').strip(),
                            (body.label or '').strip(),
                            body.year or 0,
                            now,
                        ),
                    )
        return result


@app.get('/api/series')
def grouped_series(q: str = '', root_id: int | None = None, page: int = Query(1,ge=1),page_size: int = Query(24,ge=1,le=96)):
    # Old/restored indexes can still need an actual migration. Only that
    # exceptional repair joins the writer queue; ordinary browsing stays read-only.
    with read_connection() as db:
        repair=db.execute("SELECT 1 FROM media INDEXED BY media_series_unassigned WHERE kind='episode' AND series_id IS NULL LIMIT 1").fetchone()
    if repair:
        with connection() as db:series_library.backfill(db)
    with read_connection() as db:
        db.execute('BEGIN')
        return series_library.listing(db,q,root_id,page,page_size,infer=False)


@app.get('/api/series/{series_id}')
def series_detail(series_id:int,season:str|None=None,root_id:int|None=None,page:int=Query(1,ge=1),page_size:int=Query(48,ge=1,le=96)):
    with read_connection() as db:
        db.execute('BEGIN')
        return series_library.detail(db,series_id,season,page,page_size,row_dict,root_id)


class SeriesTitleInput(BaseModel):
    title:str=Field(min_length=1,max_length=300)


@app.patch('/api/series/{series_id}')
def rename_series(series_id:int,body:SeriesTitleInput):
    title=series_library.clean_title(body.title)
    with connection() as db:
        if not db.execute('SELECT 1 FROM series_groups WHERE id=?',(series_id,)).fetchone():raise HTTPException(404,'剧集分组不存在')
        db.execute('UPDATE series_groups SET title=? WHERE id=?',(title,series_id))
    return {'id':series_id,'title':title}


def _bookmark_thumb_dir() -> Path:
    return DATA / 'bookmark-thumbs'


def _purge_bookmark_thumbs(media_id: int, bookmark_id: int, keep: Path | None = None):
    directory = _bookmark_thumb_dir()
    if not directory.is_dir():
        return
    prefix = f'bm_{media_id}_{bookmark_id}_'
    for candidate in directory.glob(f'{prefix}*.jpg'):
        if keep and candidate == keep:
            continue
        candidate.unlink(missing_ok=True)


class WebDavSyncInput(BaseModel):
    url: str = Field(min_length=8, max_length=500)
    username: str = Field(default='', max_length=160)
    password: str = Field(default='', max_length=240)
    merge_before_push: bool = True


@app.post('/api/sync/webdav/test')
def sync_webdav_test(body: WebDavSyncInput):
    from . import cloud_sync
    try:
        return cloud_sync.test_webdav_connection(body.url, body.username, body.password)
    except Exception as exc:
        raise HTTPException(400, str(exc)) from exc


@app.post('/api/sync/webdav/push')
def sync_webdav_push(body: WebDavSyncInput):
    from . import cloud_sync
    merged_stats = None
    try:
        if body.merge_before_push:
            remote = cloud_sync.webdav_pull_payload(body.url, body.username, body.password)
            if remote and remote.get('schema') == 'avhub-sync-v1':
                with connection() as db:
                    merged_stats = cloud_sync.merge_sync_payload(db, remote)
        with read_connection() as db:
            payload = cloud_sync.export_sync_payload(db)
        res = cloud_sync.webdav_push_payload(body.url, body.username, body.password, payload)
        return {
            **res,
            'counts': {
                'media': len(payload['media']),
                'bookmarks': len(payload['bookmarks']),
                'playlists': len(payload['playlists']),
            },
            'merged': merged_stats,
        }
    except Exception as exc:
        raise HTTPException(400, str(exc)) from exc


@app.post('/api/sync/webdav/pull')
def sync_webdav_pull(body: WebDavSyncInput):
    from . import cloud_sync
    try:
        remote = cloud_sync.webdav_pull_payload(body.url, body.username, body.password)
        if not remote:
            raise HTTPException(404, 'WebDAV 目录中尚未找到同步文件（avhub-sync-v1.json），请先在任意一台设备上执行「上传同步」')
        with connection() as db:
            stats = cloud_sync.merge_sync_payload(db, remote)
        return {'ok': True, 'stats': stats, 'exported_at': remote.get('exported_at', 0)}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(400, str(exc)) from exc


class WebhookNotifyInput(BaseModel):
    provider: Literal['generic', 'bark', 'feishu', 'wecom'] = 'generic'
    url: str = Field(min_length=8, max_length=600)
    title: str = Field(default='AVHub 通知', max_length=120)
    body: str = Field(default='', max_length=1000)
    event: str = Field(default='notice', max_length=40)


@app.post('/api/notify/webhook')
def notify_webhook(body: WebhookNotifyInput):
    from . import webhook_notify
    try:
        return webhook_notify.send_webhook(body.provider, body.url, body.title, body.body, body.event)
    except Exception as exc:
        raise HTTPException(400, str(exc)) from exc


class RemoteStreamCreateInput(BaseModel):
    title: str = Field(min_length=1, max_length=240)
    url: str = Field(min_length=8, max_length=1200)
    source_type: Literal['direct', 'm3u8', 'webdav', 'alist'] = 'direct'
    username: str = Field(default='', max_length=160)
    password: str = Field(default='', max_length=240)
    note: str = Field(default='', max_length=500)


class RemoteStreamUpdateInput(BaseModel):
    title: str | None = Field(default=None, max_length=240)
    note: str | None = Field(default=None, max_length=500)
    favorite: bool | None = None
    touch_played: bool = False


class RemoteWebDavBrowseInput(BaseModel):
    url: str = Field(min_length=8, max_length=1000)
    username: str = Field(default='', max_length=160)
    password: str = Field(default='', max_length=240)


@app.get('/api/remote-streams')
def list_remote_streams():
    with read_connection() as db:
        rows = db.execute(
            'SELECT id, title, url, source_type, username, (password != "") AS has_auth, note, favorite, last_played, created_at, updated_at '
            'FROM remote_streams ORDER BY favorite DESC, COALESCE(last_played, 0) DESC, created_at DESC'
        ).fetchall()
    return {'items': [{**dict(r), 'favorite': bool(r['favorite']), 'has_auth': bool(r['has_auth'])} for r in rows]}


@app.post('/api/remote-streams')
def create_remote_stream(body: RemoteStreamCreateInput):
    from . import remote_streams
    clean_url = remote_streams.validate_stream_url(body.url)
    now = time.time()
    stype = 'm3u8' if clean_url.lower().split('?', 1)[0].endswith('.m3u8') else body.source_type
    with connection() as db:
        existing = db.execute('SELECT id FROM remote_streams WHERE url=? LIMIT 1', (clean_url,)).fetchone()
        if existing:
            sid = int(existing['id'])
            db.execute(
                'UPDATE remote_streams SET title=?, source_type=?, username=COALESCE(NULLIF(?,""),username), '
                'password=COALESCE(NULLIF(?,""),password), note=COALESCE(NULLIF(?,""),note), updated_at=? WHERE id=?',
                (body.title.strip(), stype, body.username.strip(), body.password, body.note.strip(), now, sid),
            )
            return {'ok': True, 'id': sid, 'updated': True}
        cur = db.execute(
            'INSERT INTO remote_streams(title, url, source_type, username, password, note, favorite, created_at, updated_at) VALUES(?,?,?,?,?,?,0,?,?)',
            (body.title.strip(), clean_url, stype, body.username.strip(), body.password, body.note.strip(), now, now),
        )
        return {'ok': True, 'id': int(cur.lastrowid), 'updated': False}


@app.patch('/api/remote-streams/{stream_id}')
def update_remote_stream(stream_id: int, body: RemoteStreamUpdateInput):
    now = time.time()
    with connection() as db:
        row = db.execute('SELECT * FROM remote_streams WHERE id=?', (stream_id,)).fetchone()
        if not row:
            raise HTTPException(404, '远程流条目不存在')
        next_title = body.title.strip() if body.title is not None and body.title.strip() else row['title']
        next_note = body.note.strip() if body.note is not None else row['note']
        next_fav = int(body.favorite) if body.favorite is not None else int(row['favorite'])
        next_played = now if body.touch_played else row['last_played']
        db.execute(
            'UPDATE remote_streams SET title=?, note=?, favorite=?, last_played=?, updated_at=? WHERE id=?',
            (next_title, next_note, next_fav, next_played, now, stream_id),
        )
    return {'ok': True, 'id': stream_id, 'favorite': bool(next_fav)}


@app.delete('/api/remote-streams/{stream_id}')
def delete_remote_stream(stream_id: int):
    with connection() as db:
        cur = db.execute('DELETE FROM remote_streams WHERE id=?', (stream_id,))
        if not cur.rowcount:
            raise HTTPException(404, '远程流条目不存在')
    return {'ok': True, 'id': stream_id}


class RemoteM3uImportInput(BaseModel):
    content: str = Field(min_length=4, max_length=2_000_000)


@app.post('/api/remote-streams/import-m3u')
def import_remote_m3u(body: RemoteM3uImportInput):
    from . import remote_streams
    parsed = remote_streams.parse_m3u_playlist(body.content)
    if not parsed:
        raise HTTPException(400, '未在 M3U 文件中识别到有效的 http(s) 视频流地址')
    now = time.time()
    added = 0
    skipped = 0
    with connection() as db:
        for item in parsed:
            if db.execute('SELECT 1 FROM remote_streams WHERE url=? LIMIT 1', (item['url'],)).fetchone():
                skipped += 1
                continue
            stype = 'm3u8' if item['url'].lower().split('?', 1)[0].endswith('.m3u8') else 'direct'
            db.execute(
                'INSERT INTO remote_streams(title, url, source_type, username, password, note, favorite, created_at, updated_at) VALUES(?,?,?,"","",?,0,?,?)',
                (item['title'], item['url'], stype, item['group'], now, now),
            )
            added += 1
    return {'ok': True, 'total': len(parsed), 'added': added, 'skipped': skipped}


@app.post('/api/remote-streams/webdav-browse')
def webdav_browse_remote_streams(body: RemoteWebDavBrowseInput):
    from . import remote_streams
    try:
        return remote_streams.browse_webdav_videos(body.url, body.username, body.password)
    except Exception as exc:
        raise HTTPException(400, str(exc)) from exc


@app.get('/api/remote-streams/{stream_id}/launch-target')
def remote_stream_launch_target(stream_id: int):
    from . import remote_streams
    with read_connection() as db:
        row = db.execute('SELECT id, title, url, username, password FROM remote_streams WHERE id=?', (stream_id,)).fetchone()
    if not row:
        raise HTTPException(404, '远程流条目不存在')
    auth = remote_streams.build_auth_header(str(row['username'] or ''), str(row['password'] or ''))
    headers = {'Authorization': auth} if auth else {}
    return {'id': int(row['id']), 'title': str(row['title']), 'url': str(row['url']), 'headers': headers}


class AiThemePlaylistInput(BaseModel):
    prompt: str = Field(min_length=2, max_length=300)
    limit: int = Field(default=10, ge=3, le=20)
    llama_url: str = Field(default='http://127.0.0.1:8080/v1', max_length=400)
    llama_model: str = Field(default='', max_length=160)
    llama_api_key: str = Field(default='', max_length=240)


class AiViewingReportInput(BaseModel):
    llama_url: str = Field(default='http://127.0.0.1:8080/v1', max_length=400)
    llama_model: str = Field(default='', max_length=160)
    llama_api_key: str = Field(default='', max_length=240)


@app.post('/api/ai/curate-playlist')
def ai_curate_playlist(body: AiThemePlaylistInput):
    from . import ai_curator
    with read_connection() as db:
        rows = db.execute('''
            SELECT m.id, COALESCE(NULLIF(m.title, ''), m.name) AS title, m.width, m.height,
                   m.duration, m.rating, m.watched, m.favorite, m.tags
            FROM media m
            WHERE m.missing = 0
            ORDER BY COALESCE(m.rating, 0) DESC, m.favorite DESC, m.created_at DESC
            LIMIT 120
        ''').fetchall()
        actor_rows = db.execute('''
            SELECT ma.media_id, a.name FROM media_actors ma JOIN actors a ON a.id = ma.actor_id
        ''').fetchall()
    actors_by_mid: dict[int, list[str]] = {}
    for ar in actor_rows:
        actors_by_mid.setdefault(int(ar['media_id']), []).append(str(ar['name']))
    candidates: list[dict[str, Any]] = []
    by_id: dict[int, dict[str, Any]] = {}
    for r in rows:
        mid = int(r['id'])
        short = min(int(r['width'] or 0), int(r['height'] or 0))
        res = '8K' if short >= 4320 else '4K' if short >= 2160 else '2K' if short >= 1440 else '1080P' if short >= 1080 else ''
        try:
            tags = [str(t) for t in json.loads(r['tags'] or '[]') if t][:6]
        except (ValueError, TypeError):
            tags = []
        item = {
            'id': mid,
            'title': str(r['title']),
            'res': res,
            'duration_min': round(float(r['duration'] or 0) / 60.0),
            'rating': float(r['rating']) if r['rating'] is not None else None,
            'watched': bool(r['watched']),
            'favorite': bool(r['favorite']),
            'tags': tags,
            'actors': actors_by_mid.get(mid, [])[:3],
        }
        candidates.append(item)
        by_id[mid] = item
    try:
        result = ai_curator.curate_theme_playlist(body.prompt, candidates, body.llama_url, body.llama_model, body.llama_api_key, body.limit)
        enriched_picks = [{**p, 'title': by_id[p['id']]['title'], 'res': by_id[p['id']]['res'], 'rating': by_id[p['id']]['rating']} for p in result['picks'] if p['id'] in by_id]
        return {'playlist_name': result['playlist_name'], 'summary': result['summary'], 'picks': enriched_picks}
    except Exception as exc:
        raise HTTPException(400, str(exc)) from exc


@app.post('/api/ai/viewing-report')
def ai_viewing_report(body: AiViewingReportInput):
    from . import ai_curator
    stats = library_stats()
    with read_connection() as db:
        recent = db.execute('''
            SELECT COALESCE(NULLIF(title, ''), name) AS title, rating
            FROM media WHERE missing = 0 AND (last_played > 0 OR watched = 1)
            ORDER BY COALESCE(last_played, 0) DESC, id DESC LIMIT 25
        ''').fetchall()
    recent_titles = [f"{r['title']}" + (f"（★{r['rating']}）" if r['rating'] else '') for r in recent]
    top_actors = ', '.join(a['name'] for a in stats['watched_actors'][:5]) or '暂无'
    top_tags = ', '.join(t['tag'] for t in stats['watched_tags'][:6]) or '暂无'
    summary = (
        f"总藏片 {stats['total_items']} 部，已看 {stats['watched_count']} 部（累计 {stats['watched_hours']} 小时），"
        f"收藏 {stats['favorite_count']} 部；最常看演员：{top_actors}；高频标签：{top_tags}。"
    )
    try:
        return ai_curator.generate_viewing_report(summary, recent_titles, body.llama_url, body.llama_model, body.llama_api_key)
    except Exception as exc:
        raise HTTPException(400, str(exc)) from exc


class ExternalHistoryImportInput(BaseModel):
    content: str = Field(min_length=2, max_length=2_500_000)


def _parse_external_history_entries(raw: str) -> list[dict[str, Any]]:
    import csv as _csv
    import io as _io
    text = (raw or '').lstrip('\ufeff').strip()
    entries: list[dict[str, Any]] = []
    if text.startswith('[') or text.startswith('{'):
        data = json.loads(text)
        rows = data if isinstance(data, list) else (data.get('items') or data.get('movies') or data.get('history') or [])
        if isinstance(rows, list):
            for r in rows:
                if not isinstance(r, dict):
                    continue
                obj = r.get('movie') or r.get('show') or r
                if not isinstance(obj, dict):
                    continue
                title = str(obj.get('title') or r.get('title') or r.get('name') or '').strip()
                if not title:
                    continue
                raw_rating = r.get('rating') if r.get('rating') is not None else obj.get('rating')
                rating: float | None = None
                try:
                    if raw_rating is not None and str(raw_rating).strip():
                        rv = float(raw_rating)
                        if rv > 5:
                            rv = round(rv / 2.0, 1)
                        if 0.5 <= rv <= 5.0:
                            rating = rv
                except (TypeError, ValueError):
                    pass
                year = 0
                try:
                    year = int(obj.get('year') or r.get('year') or 0)
                except (TypeError, ValueError):
                    year = 0
                comment = str(r.get('comment') or r.get('note') or r.get('review') or '').strip()[:500]
                entries.append({'title': title, 'year': year, 'rating': rating, 'comment': comment})
        return entries

    reader = _csv.DictReader(_io.StringIO(text))
    for row in reader:
        if not isinstance(row, dict):
            continue
        norm_row = {str(k or '').strip().lower(): str(v or '').strip() for k, v in row.items()}
        title = ''
        for k in ('标题', '片名', '名称', 'title', 'name', 'movie'):
            if norm_row.get(k):
                title = norm_row[k]
                break
        if not title:
            continue
        rating = None
        for k in ('我的评分', '评分', 'rating', 'score', 'stars'):
            if norm_row.get(k):
                m = re.search(r'(\d+(?:\.\d+)?)', norm_row[k])
                if m:
                    rv = float(m.group(1))
                    if rv > 5:
                        rv = round(rv / 2.0, 1)
                    if 0.5 <= rv <= 5.0:
                        rating = rv
                break
        year = 0
        for k in ('年份', 'year', '发行年份'):
            if norm_row.get(k):
                m = re.search(r'(19\d\d|20\d\d)', norm_row[k])
                if m:
                    year = int(m.group(1))
                break
        comment = ''
        for k in ('短评', '评论', '备注', 'comment', 'note', 'review'):
            if norm_row.get(k):
                comment = norm_row[k][:500]
                break
        entries.append({'title': title, 'year': year, 'rating': rating, 'comment': comment})
    return entries


@app.post('/api/library/import-history')
def import_external_history(body: ExternalHistoryImportInput):
    try:
        entries = _parse_external_history_entries(body.content)
    except Exception as exc:
        raise HTTPException(400, f'无法解析导入文件（请确认是标准 CSV 或 JSON）：{exc}') from exc
    if not entries:
        raise HTTPException(400, '未在文件中识别到有效的影片记录（需包含 标题/title 列）')

    def _norm_title(s: str) -> str:
        return re.sub(r'[\s\-_:：·,，.。!?！？()（）\[\]【】]+', '', (s or '').lower())

    now = time.time()
    matched_updated = 0
    skipped = 0
    with connection() as db:
        media_rows = db.execute('''
            SELECT m.id, m.title, m.name, m.rating, m.user_note,
                   COALESCE(c.localized_title, '') AS loc_title, COALESCE(c.original_title, '') AS orig_title,
                   COALESCE(c.normalized_number, c.number, '') AS code
            FROM media m LEFT JOIN media_catalog_meta c ON c.media_id = m.id
            WHERE m.missing = 0
        ''').fetchall()
        title_index: dict[str, dict[str, Any]] = {}
        for mr in media_rows:
            rec = dict(mr)
            for cand in (rec['title'], rec['loc_title'], rec['orig_title'], Path(str(rec['name'] or '')).stem, rec['code']):
                nk = _norm_title(str(cand or ''))
                if len(nk) >= 2 and nk not in title_index:
                    title_index[nk] = rec

        for entry in entries[:2000]:
            nk = _norm_title(entry['title'])
            hit = title_index.get(nk)
            if hit:
                mid = int(hit['id'])
                next_rating = int(round(entry['rating'])) if entry['rating'] is not None else hit['rating']
                cur_note = str(hit['user_note'] or '').strip()
                next_note = cur_note or entry['comment']
                db.execute(
                    'UPDATE media SET watched=1, rating=?, user_note=?, last_played=COALESCE(last_played, ?) WHERE id=?',
                    (next_rating, next_note, now, mid),
                )
                matched_updated += 1
            else:
                skipped += 1
    return {
        'ok': True,
        'total_parsed': len(entries),
        'matched_updated': matched_updated,
        'skipped': skipped,
    }


@app.get('/api/bookmarks')
def list_all_bookmarks(limit: int = Query(default=200, ge=1, le=500)):
    with read_connection() as db:
        rows = db.execute(
            'SELECT b.id, b.media_id, b.position, b.end_position, b.label, b.tag, b.created_at, '
            'COALESCE(NULLIF(m.title, ""), m.name) AS media_title, m.missing, m.duration '
            'FROM media_bookmarks b JOIN media m ON m.id = b.media_id '
            'ORDER BY b.created_at DESC, b.id DESC LIMIT ?',
            (limit,),
        ).fetchall()
    return {'items': [{**dict(r), 'thumb_url': f'/bookmark-thumbs/{r["media_id"]}/{r["id"]}'} for r in rows]}


@app.get('/api/media/{media_id}/bookmarks')
def list_bookmarks(media_id: int):
    with read_connection() as db:
        if not db.execute('SELECT 1 FROM media WHERE id=?', (media_id,)).fetchone():
            raise HTTPException(404, '视频不存在')
        rows = db.execute(
            'SELECT id, media_id, position, end_position, label, tag, created_at FROM media_bookmarks WHERE media_id=? ORDER BY position ASC, id ASC',
            (media_id,),
        ).fetchall()
    return {'items': [{**dict(r), 'thumb_url': f'/bookmark-thumbs/{media_id}/{r["id"]}'} for r in rows]}


class BookmarkInput(BaseModel):
    position: float = Field(ge=0, allow_inf_nan=False)
    end_position: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    label: str = Field(default='', max_length=120)
    tag: str = Field(default='', max_length=40)


@app.post('/api/media/{media_id}/bookmarks')
def add_bookmark(media_id: int, body: BookmarkInput):
    clean_label = body.label.strip()[:120]
    clean_tag = body.tag.strip()[:40]
    with connection() as db:
        row = db.execute('SELECT duration FROM media WHERE id=?', (media_id,)).fetchone()
        if not row:
            raise HTTPException(404, '视频不存在')
        count = db.execute('SELECT COUNT(*) FROM media_bookmarks WHERE media_id=?', (media_id,)).fetchone()[0]
        if count >= 100:
            raise HTTPException(400, '单个视频最多保存 100 个书签')
        duration = float(row['duration'] or 0)
        pos = round(min(body.position, duration) if duration > 0 else body.position, 2)
        end_pos: float | None = None
        if body.end_position is not None:
            cand_end = round(min(body.end_position, duration) if duration > 0 else body.end_position, 2)
            if cand_end > pos + 0.5:
                end_pos = cand_end
        now = time.time()
        cursor = db.execute(
            'INSERT INTO media_bookmarks(media_id, position, end_position, label, tag, created_at) VALUES(?,?,?,?,?,?)',
            (media_id, pos, end_pos, clean_label, clean_tag, now),
        )
        bm_id = cursor.lastrowid
    return {'id': bm_id, 'media_id': media_id, 'position': pos, 'end_position': end_pos, 'label': clean_label, 'tag': clean_tag, 'created_at': now, 'thumb_url': f'/bookmark-thumbs/{media_id}/{bm_id}'}


class BookmarkPatchInput(BaseModel):
    label: str | None = Field(default=None, max_length=120)
    end_position: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    tag: str | None = Field(default=None, max_length=40)


@app.patch('/api/media/{media_id}/bookmarks/{bookmark_id}')
def update_bookmark(media_id: int, bookmark_id: int, body: BookmarkPatchInput):
    fields = body.model_fields_set
    with connection() as db:
        row = db.execute(
            'SELECT b.id, b.media_id, b.position, b.end_position, b.label, b.tag, b.created_at, m.duration '
            'FROM media_bookmarks b JOIN media m ON m.id=b.media_id WHERE b.id=? AND b.media_id=?',
            (bookmark_id, media_id),
        ).fetchone()
        if not row:
            raise HTTPException(404, '书签不存在')
        next_label = body.label.strip()[:120] if 'label' in fields and body.label is not None else row['label']
        next_tag = body.tag.strip()[:40] if 'tag' in fields and body.tag is not None else (row['tag'] or '')
        next_end = row['end_position']
        if 'end_position' in fields:
            if body.end_position is None:
                next_end = None
            else:
                duration = float(row['duration'] or 0)
                cand_end = round(min(body.end_position, duration) if duration > 0 else body.end_position, 2)
                next_end = cand_end if cand_end > float(row['position']) + 0.5 else None
        db.execute(
            'UPDATE media_bookmarks SET label=?, end_position=?, tag=? WHERE id=? AND media_id=?',
            (next_label, next_end, next_tag, bookmark_id, media_id),
        )
    return {
        'id': row['id'],
        'media_id': row['media_id'],
        'position': row['position'],
        'end_position': next_end,
        'label': next_label,
        'tag': next_tag,
        'created_at': row['created_at'],
        'thumb_url': f'/bookmark-thumbs/{media_id}/{bookmark_id}',
    }


@app.delete('/api/media/{media_id}/bookmarks/{bookmark_id}')
def delete_bookmark(media_id: int, bookmark_id: int):
    with connection() as db:
        cursor = db.execute('DELETE FROM media_bookmarks WHERE id=? AND media_id=?', (bookmark_id, media_id))
        if not cursor.rowcount:
            raise HTTPException(404, '书签不存在')
    _purge_bookmark_thumbs(media_id, bookmark_id)
    return {'ok': True}


@app.get('/bookmark-thumbs/{media_id}/{bookmark_id}')
def bookmark_thumbnail(media_id: int, bookmark_id: int):
    with read_connection() as db:
        row = db.execute(
            'SELECT b.position, m.path, m.duration, m.missing '
            'FROM media_bookmarks b JOIN media m ON m.id = b.media_id '
            'WHERE b.id=? AND b.media_id=?',
            (bookmark_id, media_id),
        ).fetchone()
    if not row:
        raise HTTPException(404, '书签不存在')
    source_path = Path(row['path']) if row['path'] else None
    if row['missing'] or not source_path or not source_path.is_file():
        raise HTTPException(404, '原视频文件不可用')
    st = source_path.stat()
    duration = max(0.0, float(row['duration'] or 0.0))
    pos = max(0.0, float(row['position'] or 0.0))
    if duration > 0.2:
        pos = min(pos, max(0.0, duration - 0.1))
    digest = hashlib.sha1(f'{media_id}:{bookmark_id}:{pos:.2f}:{st.st_size}:{st.st_mtime_ns}'.encode('utf-8')).hexdigest()[:16]
    cache_dir = _bookmark_thumb_dir()
    cache_dir.mkdir(parents=True, exist_ok=True)
    cache_file = cache_dir / f'bm_{media_id}_{bookmark_id}_{digest}.jpg'
    if cache_file.is_file() and cache_file.stat().st_size > 0:
        return FileResponse(cache_file, media_type='image/jpeg', headers={'Cache-Control': 'private, max-age=3600'})
    ffmpeg = executable('ffmpeg')
    cmd = [
        ffmpeg, '-v', 'error', '-nostdin', '-ss', f'{pos:.2f}', '-i', str(source_path),
        '-frames:v', '1', '-vf', "scale='min(480,iw)':-2", '-q:v', '4',
        '-f', 'image2pipe', '-vcodec', 'mjpeg', 'pipe:1',
    ]
    code, out, _ = scan_process(cmd, 12, None)
    if code != 0 or not out or not out.startswith(b'\xff\xd8'):
        raise HTTPException(404, '无法截取书签预览帧')
    tmp_file = cache_dir / f'.tmp_{media_id}_{bookmark_id}_{digest}_{os.getpid()}.jpg'
    tmp_file.write_bytes(out)
    os.replace(tmp_file, cache_file)
    _purge_bookmark_thumbs(media_id, bookmark_id, keep=cache_file)
    return FileResponse(cache_file, media_type='image/jpeg', headers={'Cache-Control': 'private, max-age=3600'})


@app.get('/api/media/{media_id}/cover-candidates')
def cover_candidates(media_id: int, at: float | None = None, count: int = Query(8, ge=4, le=16)):
    import base64
    from concurrent.futures import ThreadPoolExecutor
    with read_connection() as db:
        row = db.execute('SELECT path, duration, missing FROM media WHERE id=?', (media_id,)).fetchone()
    if not row:
        raise HTTPException(404, '视频不存在')
    source_path = Path(row['path']) if row['path'] else None
    if row['missing'] or not source_path or not source_path.is_file():
        raise HTTPException(404, '原视频文件不可用，无法截取封面帧')
    duration = max(0.0, float(row['duration'] or 0.0))
    cache_file = None
    if at is None:
        st = source_path.stat()
        digest = hashlib.sha1(f'{media_id}:{st.st_size}:{st.st_mtime_ns}:{count}'.encode('utf-8')).hexdigest()[:16]
        cache_dir = DATA / 'storyboards'
        cache_dir.mkdir(parents=True, exist_ok=True)
        cache_file = cache_dir / f'sb_{media_id}_{count}_{digest}.json'
        if cache_file.is_file():
            try:
                cached = json.loads(cache_file.read_text(encoding='utf-8'))
                if isinstance(cached, dict) and isinstance(cached.get('frames'), list) and cached['frames']:
                    return {'duration': cached.get('duration', round(duration, 2)), 'frames': cached['frames'], 'cached': True}
            except Exception:
                cache_file.unlink(missing_ok=True)
    if at is not None:
        if not math.isfinite(at) or at < 0:
            raise HTTPException(400, '时间点参数无效')
        points = [min(at, max(0.0, duration - 0.1)) if duration > 0.2 else at]
    elif duration > 1.0:
        span = 0.88
        start_r = 0.05
        step = span / max(1, count - 1)
        points = [round(min(duration * (start_r + step * i), max(0.0, duration - 0.1)), 2) for i in range(count)]
    else:
        points = [0.0]
    ffmpeg = executable('ffmpeg')
    source = str(source_path)
    def grab(sec: float):
        cmd = [ffmpeg, '-v', 'error', '-nostdin', '-ss', f'{sec:.2f}', '-i', source,
               '-frames:v', '1', '-vf', "scale='min(960,iw)':-2", '-q:v', '3',
               '-f', 'image2pipe', '-vcodec', 'mjpeg', 'pipe:1']
        code, out, _ = scan_process(cmd, 12, None)
        if code != 0 or not out or not out.startswith(b'\xff\xd8'):
            return None
        t = int(sec)
        h, rem = divmod(t, 3600)
        m, s = divmod(rem, 60)
        label = f'{h}:{m:02d}:{s:02d}' if h else f'{m:02d}:{s:02d}'
        return {'seconds': round(sec, 2), 'label': label, 'dataUrl': 'data:image/jpeg;base64,' + base64.b64encode(out).decode('ascii')}
    with ThreadPoolExecutor(max_workers=min(4, len(points))) as pool:
        frames = [item for item in pool.map(grab, points) if item]
    result = {'duration': round(duration, 2), 'frames': frames}
    if cache_file and frames:
        try:
            cache_file.write_text(json.dumps(result, ensure_ascii=False), encoding='utf-8')
            siblings = sorted((DATA / 'storyboards').glob('sb_*.json'), key=lambda p: p.stat().st_mtime, reverse=True)
            for stale in siblings[60:]:
                stale.unlink(missing_ok=True)
        except Exception:
            pass
    return result


@app.get('/api/media/{media_id}/hover-preview')
def hover_preview(media_id: int):
    import base64
    from concurrent.futures import ThreadPoolExecutor
    with read_connection() as db:
        row = db.execute('SELECT path, duration, missing FROM media WHERE id=?', (media_id,)).fetchone()
    if not row:
        raise HTTPException(404, '视频不存在')
    source_path = Path(row['path']) if row['path'] else None
    if row['missing'] or not source_path or not source_path.is_file():
        raise HTTPException(404, '原视频文件不可用')
    st = source_path.stat()
    digest = hashlib.sha1(f'{media_id}:{st.st_size}:{st.st_mtime_ns}'.encode('utf-8')).hexdigest()[:16]
    cache_dir = DATA / 'hover-previews'
    cache_dir.mkdir(parents=True, exist_ok=True)
    cache_file = cache_dir / f'hp_{media_id}_{digest}.json'
    if cache_file.is_file():
        try:
            cached = json.loads(cache_file.read_text(encoding='utf-8'))
            if isinstance(cached, dict) and isinstance(cached.get('frames'), list) and cached['frames']:
                return {'frames': cached['frames']}
        except Exception:
            cache_file.unlink(missing_ok=True)
    duration = max(0.0, float(row['duration'] or 0.0))
    if duration > 1.0:
        ratios = (0.12, 0.28, 0.48, 0.68, 0.84)
        points = [round(min(duration * r, max(0.0, duration - 0.1)), 2) for r in ratios]
    else:
        points = [0.0]
    ffmpeg = executable('ffmpeg')
    source = str(source_path)

    def grab(sec: float):
        cmd = [
            ffmpeg, '-v', 'error', '-nostdin', '-ss', f'{sec:.2f}', '-i', source,
            '-frames:v', '1', '-vf', "scale='min(400,iw)':-2", '-q:v', '6',
            '-f', 'image2pipe', '-vcodec', 'mjpeg', 'pipe:1',
        ]
        code, out, _ = scan_process(cmd, 10, None)
        if code != 0 or not out or not out.startswith(b'\xff\xd8'):
            return None
        return 'data:image/jpeg;base64,' + base64.b64encode(out).decode('ascii')

    with ThreadPoolExecutor(max_workers=min(3, len(points))) as pool:
        frames = [item for item in pool.map(grab, points) if item]
    if frames:
        tmp_file = cache_dir / f'.tmp_hp_{media_id}_{digest}_{os.getpid()}.json'
        tmp_file.write_text(json.dumps({'frames': frames}), encoding='utf-8')
        os.replace(tmp_file, cache_file)
        for stale in cache_dir.glob(f'hp_{media_id}_*.json'):
            if stale != cache_file:
                stale.unlink(missing_ok=True)
        existing = list(cache_dir.glob('hp_*.json'))
        if len(existing) > 500:
            existing.sort(key=lambda p: p.stat().st_mtime if p.exists() else 0.0)
            for old in existing[:-500]:
                old.unlink(missing_ok=True)
    return {'frames': frames}


@app.put('/api/media/{media_id}/cover')
async def upload_cover(media_id:int,request:Request):
    return await covers.upload(request,DATA,media_id,connection,executable('ffmpeg'),executable('ffprobe'),scan_process,row_dict)


@app.delete('/api/media/{media_id}/cover')
def reset_cover(media_id:int):
    return covers.reset(DATA,media_id,connection,row_dict)

@app.post("/api/media/{media_id}/favorite")
def toggle_favorite(media_id: int):
    with connection() as db: db.execute("UPDATE media SET favorite=1-favorite WHERE id=?", (media_id,))
    return one_media(media_id)

@app.put("/api/media/{media_id}/favorite")
def set_favorite(media_id: int, body: FavoriteInput):
    with connection() as db:
        cursor = db.execute("UPDATE media SET favorite=? WHERE id=?", (int(body.favorite), media_id))
        if not cursor.rowcount: raise HTTPException(404, "视频不存在")
    return one_media(media_id)

@app.put('/api/media/{media_id}/watched')
def set_watched(media_id:int,body:WatchedInput):
    with connection() as db:
        if not db.execute('UPDATE media SET manual_watched=?,watched=? WHERE id=?',
                          (int(body.watched),int(body.watched),media_id)).rowcount:raise HTTPException(404,'视频不存在')
    return one_media(media_id)

@app.delete('/api/media/{media_id}/watched')
def automatic_watched(media_id:int):
    with connection() as db:
        if not db.execute('''UPDATE media SET manual_watched=NULL,
            watched=CASE WHEN duration>0 AND progress>=duration*.92 THEN 1 ELSE 0 END WHERE id=?''',(media_id,)).rowcount:
            raise HTTPException(404,'视频不存在')
    return one_media(media_id)

def native_media_path(media_id:int)->Path:
    item=media_record(media_id)
    if item.get('missing'):raise HTTPException(404,'视频文件已离线')
    source=Path(item['path']).resolve()
    if source.suffix.lower() not in VIDEO_EXTENSIONS or not source.is_file():raise HTTPException(404,'视频文件不存在或格式不受支持')
    return source

@app.get('/api/media/{media_id}/native-path')
def indexed_native_path(media_id:int):
    # Resolve an indexed ID only. OS actions belong to trusted Electron IPC.
    return {'path':str(native_media_path(media_id))}

from .native_playback import NativeReadLeases
native_read_leases = NativeReadLeases(file_service)

class NativeReadInput(BaseModel):
    owner:str=Field(pattern=r'^[a-f0-9]{32}$')
    engine:Literal['legacy','render-d3d11']='legacy'

@app.post('/api/media/{media_id}/native-read')
def acquire_native_read(media_id:int,body:NativeReadInput,request:Request):
    file_bridge(request)
    resolved={}
    def resolve(value):
        item=media_record(value)
        resolved['title']=item['title']
        source=native_media_path(value)
        actual=source.stat()
        if (item.get('size') is not None and item['size']!=actual.st_size) or (item.get('modified') is not None and abs(item['modified']-actual.st_mtime)>.000001):
            raise HTTPException(409,'源视频已变化，请刷新索引后再启动原生播放')
        resolved['color']=item.get('video_color') or {}
        # MPV owns legacy-window decoding and source interpretation. Metadata
        # completeness is diagnostic, never a prerequisite for a read lease.
        return source
    source=native_read_leases.acquire(body.owner,media_id,resolve)
    try:
        thumbnail_service.playback_activity(body.owner,True)
        background_reads.activity(body.owner,True)
        native_prepare.activity(body.owner,source,True,True,False)
    except BaseException:
        native_read_leases.release(body.owner)
        raise
    return {'path':str(source),'title':resolved['title'],'color':resolved['color']}

@app.delete('/api/native-read/{owner}')
def release_native_read(owner:str,request:Request):
    file_bridge(request)
    native_read_leases.release(owner)
    background_reads.activity(owner,False)
    thumbnail_service.playback_activity(owner,False)
    native_prepare.activity(owner,None,False,False)
    return {'ok':True}

class NativeSurfaceInput(BaseModel):
    host:int=Field(strict=True,gt=0,le=0xffffffff)
    host_pid:int=Field(strict=True,gt=0,le=0xffffffff)
    decoder_pid:int=Field(strict=True,gt=0,le=0xffffffff)

@app.post('/api/native-read/{owner}/surface')
def raise_native_surface(owner:str,body:NativeSurfaceInput,request:Request):
    file_bridge(request)
    from .native_window import windows_surface,raise_owned_surface
    with file_service.lock:
        if owner not in native_read_leases.leases:
            raise HTTPException(409,'原生播放会话已关闭')
        return raise_owned_surface(windows_surface(),body.host,body.host_pid,body.decoder_pid)

class NativeEmbedInput(BaseModel):
    parent:int=Field(strict=True,gt=0,le=0xffffffff)
    host:int=Field(strict=True,gt=0,le=0xffffffff)
    overlay:int=Field(strict=True,gt=0,le=0xffffffff)
    pid:int=Field(strict=True,gt=0,le=0xffffffff)
    rect:dict

@app.post('/api/native-read/{owner}/embed')
def embed_native_surface(owner:str,body:NativeEmbedInput,request:Request):
    file_bridge(request)
    from .native_window import windows_surface
    with file_service.lock:
        if owner not in native_read_leases.leases:raise HTTPException(409,'原生播放会话已关闭')
        rect=body.rect;clip=rect.get('clip')
        numbers=[rect.get(k) for k in ('x','y','width','height')]+([clip.get(k) for k in ('x','y','width','height')] if isinstance(clip,dict) else [])
        if len(numbers)!=8 or any(type(n) not in (int,float) or not math.isfinite(n) or abs(n)>32768 for n in numbers) or type(rect.get('visible')) is not bool or rect['width']<1 or rect['height']<1 or any(clip[k]<0 for k in ('x','y','width','height')) or clip['x']+clip['width']>rect['width']+1 or clip['y']+clip['height']>rect['height']+1:
            raise HTTPException(422,'原生播放区域无效')
        radius=rect.get('radius',0)
        if type(radius) not in (int,float) or not math.isfinite(radius) or not 0<=radius<=128:raise HTTPException(422,'原生播放圆角无效')
        return windows_surface().embed(body.parent,body.host,body.overlay,body.pid,rect)

@app.put("/api/media/{media_id}/progress")
def save_progress(media_id: int, body: ProgressInput, response: Response = None, request: Request = None):
    started = time.perf_counter() if PROFILE_PROGRESS else None
    if started is not None and request is not None:
        timing = request.scope.get('avhub_progress_timing')
        if isinstance(timing, dict):timing['handler_entered'] = started
    stamp = body.updated_at if body.updated_at is not None else time.time() * 1000
    with database_timing.scope('progress-save') as trace:
        with connection() as db:
            row = db.execute("SELECT duration FROM media WHERE id=?", (media_id,)).fetchone()
            if not row: raise HTTPException(404, "视频不存在")
            progress = min(body.progress, row["duration"]) if row["duration"] else body.progress
            db.execute("UPDATE media SET progress=?,watched=COALESCE(manual_watched,?),last_played=?,progress_updated_at=? WHERE id=? AND progress_updated_at<=?",
                       (progress, int(body.watched), time.time(), stamp, media_id, stamp))
            result=dict(db.execute("SELECT id,progress,watched,last_played FROM media WHERE id=?", (media_id,)).fetchone())
        if response is not None:response.headers['X-AVHub-Save-Trace']=str(trace['scope_id'])
        if response is not None and started is not None:
            response.headers['X-AVHub-Progress-Handler-Ms']=f'{(time.perf_counter()-started)*1000:.3f}'
        return result

@app.delete("/api/media/{media_id}/history")
def clear_history(media_id: int):
    stamp = time.time() * 1000
    with connection() as db:
        cursor = db.execute("UPDATE media SET progress=0,watched=COALESCE(manual_watched,0),last_played=NULL,progress_updated_at=? WHERE id=?", (stamp, media_id))
        if not cursor.rowcount: raise HTTPException(404, "视频不存在")
    return one_media(media_id)

@app.delete("/api/history")
def clear_all_history():
    stamp = time.time() * 1000
    with connection() as db:
        cursor = db.execute("UPDATE media SET progress=0,watched=COALESCE(manual_watched,0),last_played=NULL,progress_updated_at=? WHERE last_played IS NOT NULL OR progress>0", (stamp,))
        cleared = cursor.rowcount
    return {"ok": True, "cleared": cleared}

@app.get("/api/playlists")
def playlists():
    with read_connection() as db: return [dict(x) for x in db.execute("SELECT p.*,COUNT(i.media_id) AS count FROM playlists p LEFT JOIN playlist_items i ON p.id=i.playlist_id GROUP BY p.id ORDER BY p.created_at DESC")]

@app.post("/api/playlists", status_code=201)
def create_playlist(body: PlaylistCreateInput):
    with connection() as db: return playlist_create(db,body)

@app.get("/api/playlists/{playlist_id}")
def playlist_detail(playlist_id: int, page: int | None = Query(None, ge=1), page_size: int = Query(40, ge=1, le=100), q: str = ''):
    with read_connection() as db:
        db.execute('BEGIN')
        if isinstance(page,int): return playlist_page_query(db, playlist_id, row_dict, page, page_size, q)
        playlist = db.execute("SELECT * FROM playlists WHERE id=?", (playlist_id,)).fetchone()
        if not playlist: raise HTTPException(404, "播放列表不存在")
        items = [row_dict(row) for row in db.execute("""SELECT m.* FROM playlist_items i
            JOIN media m ON m.id=i.media_id WHERE i.playlist_id=? ORDER BY i.position,i.media_id""", (playlist_id,))]
    return {**dict(playlist), "items": items, "count": len(items)}


@app.get('/api/playlists/{playlist_id}/export')
def export_playlist(playlist_id: int, format: str = Query('m3u8', pattern=r'^(m3u8|json)$')):
    with read_connection() as db:
        playlist = db.execute('SELECT id, name FROM playlists WHERE id=?', (playlist_id,)).fetchone()
        if not playlist:
            raise HTTPException(404, '播放列表不存在')
        rows = db.execute(
            '''SELECT m.id, m.path, m.name, m.title, m.duration
               FROM playlist_items i JOIN media m ON m.id = i.media_id
               WHERE i.playlist_id=?
               ORDER BY i.position ASC, i.media_id ASC''',
            (playlist_id,),
        ).fetchall()
    pl_name = str(playlist['name'])
    if format == 'json':
        payload = {
            'format': 'avhub-playlist-v1',
            'exported_at': datetime.now().isoformat(timespec='seconds'),
            'name': pl_name,
            'items': [
                {
                    'media_id': int(r['id']),
                    'path': str(r['path']),
                    'name': str(r['name']),
                    'title': str(r['title']),
                    'duration': float(r['duration'] or 0),
                }
                for r in rows
            ],
        }
        return Response(
            content=json.dumps(payload, ensure_ascii=False, indent=2).encode('utf-8'),
            media_type='application/json; charset=utf-8',
            headers={'X-AVHub-Export-Count': str(len(rows))},
        )
    lines = ['#EXTM3U', f'#PLAYLIST:{pl_name}']
    for r in rows:
        dur = int(round(float(r['duration'] or 0))) if r['duration'] else -1
        title = str(r['title'] or r['name'] or '').replace('\r', ' ').replace('\n', ' ').strip()
        lines.append(f'#EXTINF:{dur},{title}')
        lines.append(str(r['path']))
    return Response(
        content=('\n'.join(lines) + '\n').encode('utf-8'),
        media_type='application/vnd.apple.mpegurl; charset=utf-8',
        headers={'X-AVHub-Export-Count': str(len(rows))},
    )


class PlaylistImportInput(BaseModel):
    name: str = Field(default='', max_length=80)
    format: str = Field(default='m3u8', pattern=r'^(m3u8|json)$')
    content: str = Field(min_length=1, max_length=4_000_000)


@app.post('/api/playlists/import', status_code=201)
def import_playlist(body: PlaylistImportInput):
    from urllib.parse import unquote

    text = body.content.lstrip('\ufeff')
    suggested_name = body.name.strip()
    entries: list[dict] = []
    if body.format == 'json':
        try:
            parsed = json.loads(text)
        except Exception as exc:
            raise HTTPException(400, 'JSON 片单格式无效') from exc
        if not isinstance(parsed, dict) or not isinstance(parsed.get('items'), list):
            raise HTTPException(400, 'JSON 片单缺少 items 列表')
        if not suggested_name and isinstance(parsed.get('name'), str):
            suggested_name = parsed['name'].strip()
        for item in parsed['items']:
            if isinstance(item, dict):
                entries.append({
                    'media_id': item.get('media_id') if isinstance(item.get('media_id'), int) else None,
                    'path': str(item.get('path') or '').strip(),
                    'name': str(item.get('name') or '').strip(),
                })
    else:
        for raw_line in text.splitlines():
            line = raw_line.strip()
            if not line:
                continue
            if line.startswith('#PLAYLIST:') and not suggested_name:
                suggested_name = line[len('#PLAYLIST:'):].strip()
                continue
            if line.startswith('#'):
                continue
            if line.lower().startswith('file:///'):
                line = unquote(line[8:])
            entries.append({'media_id': None, 'path': line, 'name': Path(line).name})

    base_name = (suggested_name or '导入片单')[:72]
    with connection() as db:
        media_rows = db.execute('SELECT id, path, name FROM media WHERE missing=0').fetchall()
        by_norm: dict[str, int] = {}
        by_name: dict[str, list[int]] = {}
        valid_ids: set[int] = set()
        for r in media_rows:
            mid = int(r['id'])
            valid_ids.add(mid)
            if r['path']:
                by_norm[os.path.normcase(os.path.normpath(str(r['path'])))] = mid
            if r['name']:
                by_name.setdefault(str(r['name']).lower(), []).append(mid)

        matched_ids: list[int] = []
        seen: set[int] = set()
        skipped = 0
        for entry in entries:
            found: int | None = None
            raw_path = entry.get('path') or ''
            if raw_path:
                found = by_norm.get(os.path.normcase(os.path.normpath(raw_path)))
            if found is None and entry.get('media_id') in valid_ids:
                found = int(entry['media_id'])
            if found is None and entry.get('name'):
                cands = by_name.get(str(entry['name']).lower(), [])
                if len(cands) == 1:
                    found = cands[0]
            if found is not None:
                if found not in seen:
                    seen.add(found)
                    matched_ids.append(found)
            else:
                skipped += 1

        existing_names = {str(r[0]) for r in db.execute('SELECT name FROM playlists').fetchall()}
        final_name = base_name
        if final_name in existing_names:
            candidate = f'{base_name} (导入)'
            idx = 2
            while candidate in existing_names:
                candidate = f'{base_name} (导入 {idx})'
                idx += 1
            final_name = candidate[:80]

        now = time.time()
        cursor = db.execute('INSERT INTO playlists(name, created_at) VALUES(?, ?)', (final_name, now))
        playlist_id = int(cursor.lastrowid)
        for pos, mid in enumerate(matched_ids):
            db.execute(
                'INSERT OR IGNORE INTO playlist_items(playlist_id, media_id, position) VALUES(?, ?, ?)',
                (playlist_id, mid, pos),
            )
    return {
        'ok': True,
        'id': playlist_id,
        'name': final_name,
        'matched': len(matched_ids),
        'skipped': skipped,
        'total': len(entries),
    }

@app.patch("/api/playlists/{playlist_id}")
def rename_playlist(playlist_id: int, body: PlaylistInput, compact: bool = False):
    name = body.name.strip()
    if not name: raise HTTPException(422, "播放列表名称不能为空")
    with connection() as db:
        try:
            cursor = db.execute("UPDATE playlists SET name=? WHERE id=?", (name, playlist_id))
        except sqlite3.IntegrityError as exc:
            raise HTTPException(409, "已有同名播放列表") from exc
        if not cursor.rowcount: raise HTTPException(404, "播放列表不存在")
        if compact: return playlist_summary(db, playlist_id)
    return playlist_detail(playlist_id)

@app.delete("/api/playlists/{playlist_id}")
def delete_playlist(playlist_id: int):
    with connection() as db:
        if not db.execute("SELECT 1 FROM playlists WHERE id=?", (playlist_id,)).fetchone(): raise HTTPException(404, "播放列表不存在")
        db.execute("DELETE FROM playlist_items WHERE playlist_id=?", (playlist_id,))
        db.execute("DELETE FROM playlists WHERE id=?", (playlist_id,))
    return {"ok": True}

@app.post('/api/playlists/{playlist_id}/items/batch')
def batch_playlist_items(playlist_id: int, body: PlaylistBatchInput):
    with connection() as db: return playlist_batch(db,playlist_id,body)


@app.post('/api/playlists/{playlist_id}/items/restore')
def restore_playlist_items(playlist_id: int, body: PlaylistRestoreInput):
    with connection() as db: return playlist_restore(db,playlist_id,body)


@app.post("/api/playlists/{playlist_id}/items/{media_id}")
def add_playlist_item(playlist_id: int, media_id: int, compact: bool = False):
    with connection() as db:
        if not db.execute("SELECT 1 FROM playlists WHERE id=?", (playlist_id,)).fetchone(): raise HTTPException(404, "播放列表不存在")
        if not db.execute("SELECT 1 FROM media WHERE id=? AND missing=0", (media_id,)).fetchone(): raise HTTPException(404, "视频不存在或已离线")
        position = db.execute("SELECT COALESCE(MAX(position),0)+1 FROM playlist_items WHERE playlist_id=?",(playlist_id,)).fetchone()[0]
        changed = db.execute("INSERT OR IGNORE INTO playlist_items(playlist_id,media_id,position) VALUES(?,?,?)",(playlist_id,media_id,position)).rowcount
        if changed: db.execute('UPDATE playlists SET revision=revision+1 WHERE id=?',(playlist_id,))
        if compact: return {'ok':True, **playlist_summary(db,playlist_id)}
    return {"ok":True, **playlist_detail(playlist_id)}

@app.delete("/api/playlists/{playlist_id}/items/{media_id}")
def remove_playlist_item(playlist_id: int, media_id: int, compact: bool = False, expected_revision: int | None = None):
    with connection() as db:
        if not db.execute("SELECT 1 FROM playlists WHERE id=?", (playlist_id,)).fetchone(): raise HTTPException(404, "播放列表不存在")
        if expected_revision is not None and playlist_summary(db,playlist_id)['revision'] != expected_revision:
            raise HTTPException(409, '播放列表内容已变化，请刷新后重试')
        changed = db.execute("DELETE FROM playlist_items WHERE playlist_id=? AND media_id=?", (playlist_id, media_id)).rowcount
        if changed: db.execute('UPDATE playlists SET revision=revision+1 WHERE id=?',(playlist_id,))
        if compact: return playlist_summary(db,playlist_id)
    return playlist_detail(playlist_id)

@app.put("/api/playlists/{playlist_id}/items")
def reorder_playlist_items(playlist_id: int, body: PlaylistOrderInput):
    if len(body.media_ids) != len(set(body.media_ids)):
        raise HTTPException(422, "播放列表顺序中不能包含重复视频")
    with connection() as db:
        if not db.execute("SELECT 1 FROM playlists WHERE id=?", (playlist_id,)).fetchone(): raise HTTPException(404, "播放列表不存在")
        existing = [row[0] for row in db.execute("SELECT media_id FROM playlist_items WHERE playlist_id=?", (playlist_id,))]
        if set(existing) != set(body.media_ids): raise HTTPException(409, "播放列表内容已变化，请刷新后重试")
        db.executemany("UPDATE playlist_items SET position=? WHERE playlist_id=? AND media_id=?",
                       [(position, playlist_id, media_id) for position, media_id in enumerate(body.media_ids, 1)])
        db.execute('UPDATE playlists SET revision=revision+1 WHERE id=?',(playlist_id,))
    return playlist_detail(playlist_id)


@app.post('/api/playlists/{playlist_id}/items/{media_id}/move')
def move_playlist_item(playlist_id: int, media_id: int, body: PlaylistMoveInput):
    with connection() as db:
        db.execute('BEGIN IMMEDIATE')
        if playlist_summary(db,playlist_id)['revision'] != body.expected_revision:
            raise HTTPException(409, '播放列表内容已变化，请刷新后重试')
        current = db.execute('SELECT position FROM playlist_items WHERE playlist_id=? AND media_id=?',(playlist_id,media_id)).fetchone()
        if not current: raise HTTPException(404, '视频已不在播放列表中')
        op, order = ('<','DESC') if body.direction==-1 else ('>','ASC')
        neighbor = db.execute(f'''SELECT media_id,position FROM playlist_items WHERE playlist_id=?
            AND (position {op} ? OR (position=? AND media_id {op} ?)) ORDER BY position {order},media_id {order} LIMIT 1''',
                              (playlist_id,current['position'],current['position'],media_id)).fetchone()
        if neighbor:
            if neighbor['position'] == current['position']:
                # Repair legacy tied positions once, preserving their deterministic order.
                ids = [row[0] for row in db.execute('SELECT media_id FROM playlist_items WHERE playlist_id=? ORDER BY position,media_id',(playlist_id,))]
                index = ids.index(media_id); other = index+body.direction
                ids[index],ids[other] = ids[other],ids[index]
                db.executemany('UPDATE playlist_items SET position=? WHERE playlist_id=? AND media_id=?',[(index,playlist_id,item) for index,item in enumerate(ids)])
            else:
                db.execute('UPDATE playlist_items SET position=? WHERE playlist_id=? AND media_id=?',(neighbor['position'],playlist_id,media_id))
                db.execute('UPDATE playlist_items SET position=? WHERE playlist_id=? AND media_id=?',(current['position'],playlist_id,neighbor['media_id']))
            db.execute('UPDATE playlists SET revision=revision+1 WHERE id=?',(playlist_id,))
        return playlist_summary(db,playlist_id)


@app.get('/api/playlists/{playlist_id}/queue')
def playlist_queue(playlist_id: int, media_id: int | None = None, page: int | None = Query(None, ge=1),
                   page_size: int = Query(40, ge=1, le=100), q: str = '', shuffle: bool = False):
    with read_connection() as db:
        db.execute('BEGIN')
        if media_id is None:
            summary = playlist_summary(db,playlist_id)
            first = db.execute('''SELECT m.id FROM playlist_items i JOIN media m ON m.id=i.media_id
                WHERE i.playlist_id=? AND m.missing=0 ORDER BY i.position,i.media_id LIMIT 1 OFFSET ?''',
                (playlist_id,random.randrange(summary['playable_count']) if shuffle and summary['playable_count'] else 0)).fetchone()
            if not first: raise HTTPException(404, '播放列表中没有可播放视频')
            media_id = first['id']
        return playlist_page_query(db,playlist_id,row_dict,page,page_size,q,media_id)

def thumbnail_cache_policy(version, updated_at):
    try:
        value=float(version) if version is not None else None
        if value is not None and math.isfinite(value) and value==float(updated_at or 0):return 'private, max-age=300'
    except (ValueError,TypeError,OverflowError):pass
    return 'no-cache'


def thumbnail_headers(policy, info):
    identity=f'{info.st_dev}:{info.st_ino}:{info.st_size}:{info.st_mtime_ns}'
    return {'Cache-Control':policy,'ETag':'"'+hashlib.sha256(identity.encode()).hexdigest()+'"'}


def thumbnail_unchanged(request, headers):
    # GET validators compare representation identity, not the media source.
    # Weak validators and * have standard If-None-Match semantics.
    return request is not None and any(value.strip().removeprefix('W/') in ('*',headers['ETag'])
        for value in request.headers.get('if-none-match','').split(','))


@app.get("/thumbs/{media_id}")
def get_thumb(media_id: int, v: str | None = None, request: Request = None):
    # Restore fence first, then the cover handle fence; never the writer queue.
    # Discard cannot unlink between selecting a cover and opening its handle.
    with read_connection() as db,covers.reader_lock:
        custom=db.execute('SELECT custom_cover,updated_at FROM media WHERE id=?',(media_id,)).fetchone()
        # Only current, version-addressed application artwork may be reused.
        # Missing/stale/invalid versions still revalidate; errors never cache.
        cache=thumbnail_cache_policy(v,custom['updated_at']) if custom else 'no-cache'
        source=None
        if custom and custom['custom_cover']:
            path=covers.owned_path(DATA,custom['custom_cover'])
            if path and valid_thumbnail(path):
                try:source=path.open('rb')
                except OSError:pass
    if source:
        released=False
        release_lock=threading.Lock()
        def release():
            nonlocal released
            with release_lock:
                if released:return
                released=True
                source.close()
                with read_connection() as db:covers.discard(db,DATA,custom['custom_cover'])
        def chunks():
            try:
                while block:=source.read(65536):yield block
            finally:release()
        headers=thumbnail_headers(cache,os.fstat(source.fileno()))
        if thumbnail_unchanged(request,headers):
            release();return Response(status_code=304,headers=headers)
        return StreamingResponse(chunks(),media_type='image/jpeg',headers=headers,background=BackgroundTask(release))
    with read_connection() as db,artwork_readers.lock:
        row = db.execute("SELECT thumbnail,updated_at FROM media WHERE id=?", (media_id,)).fetchone()
        if not row:
            raise HTTPException(404, '预览图缓存已失效，请刷新媒体库', headers={'Cache-Control':'no-store'})
        path = THUMBS / f"{media_id}.jpg"
        if not (row['thumbnail'] and valid_thumbnail(path)):
            hd_fallback = THUMBS / f"{media_id}.hd2.jpg"
            if valid_thumbnail(hd_fallback):
                path = hd_fallback
            else:
                raise HTTPException(404, '预览图尚未生成或缓存已失效，请刷新媒体库',headers={'Cache-Control':'no-store'})
        try:info=path.stat()
        except OSError:raise HTTPException(404,'预览图缓存已失效，请刷新媒体库',headers={'Cache-Control':'no-store'})
        headers=thumbnail_headers(thumbnail_cache_policy(v,row['updated_at']),info)
        if thumbnail_unchanged(request,headers):return Response(status_code=304,headers=headers)
        return artwork_readers.PinnedArtworkResponse(path, media_type='image/jpeg', headers=headers,stat_result=info)


@app.get("/thumbs/{media_id}/hd")
def get_thumb_hd(media_id: int, v: str | None = None, request: Request = None):
    with read_connection() as db:
        row = db.execute("SELECT path,duration,missing,custom_cover,updated_at,modified FROM media WHERE id=?", (media_id,)).fetchone()
    if not row:
        raise HTTPException(404, '视频不存在', headers={'Cache-Control':'no-store'})
    if row['custom_cover']:
        return get_thumb(media_id, v=v, request=request)
    hd_path = THUMBS / f"{media_id}.hd2.jpg"
    legacy_hd = THUMBS / f"{media_id}.hd.jpg"
    if legacy_hd.exists():
        legacy_hd.unlink(missing_ok=True)
    if row['missing']:
        if hd_path.exists():
            hd_path.unlink(missing_ok=True)
        return get_thumb(media_id, v=v, request=request)
    source_mtime = float(row['modified'] or 0)
    hd_valid = valid_thumbnail(hd_path)
    if hd_valid and source_mtime > 0:
        try:
            if hd_path.stat().st_mtime + 1 < source_mtime:
                hd_valid = False
        except OSError:
            hd_valid = False
    if not hd_valid and row['path'] and Path(row['path']).is_file():
        duration = float(row['duration'] or 0)
        seek = max(0, min(duration * .12, 60, max(0, duration - .05))) if duration > 0 else 0
        try:
            existing_hd = sorted(THUMBS.glob('*.hd2.jpg'), key=lambda p: p.stat().st_mtime if p.exists() else 0)
            for stale in existing_hd[:-199]:
                if stale != hd_path:
                    stale.unlink(missing_ok=True)
            handle, name = tempfile.mkstemp(prefix=f'{media_id}-hd-', suffix='.jpg', dir=THUMBS)
            os.close(handle)
            temp = Path(name)
            try:
                cmd = [executable("ffmpeg"), "-v", "error", "-nostdin", "-y", "-ss", str(seek), "-i", str(row['path']), "-frames:v", "1", "-vf", "scale='min(1920,iw)':-2", "-q:v", "2", str(temp)]
                scan_process(cmd, 15, None)
                if valid_thumbnail(temp):
                    temp.replace(hd_path)
                    hd_valid = True
            finally:
                if temp.exists():
                    temp.unlink(missing_ok=True)
        except Exception:
            pass
    if hd_valid and valid_thumbnail(hd_path):
        with artwork_readers.lock:
            try:
                info = hd_path.stat()
            except OSError:
                return get_thumb(media_id, v=v, request=request)
            headers = thumbnail_headers(thumbnail_cache_policy(v, row['updated_at']), info)
            if thumbnail_unchanged(request, headers):
                return Response(status_code=304, headers=headers)
            return artwork_readers.PinnedArtworkResponse(hd_path, media_type='image/jpeg', headers=headers, stat_result=info)
    return get_thumb(media_id, v=v, request=request)

@app.api_route("/media/{media_id}/file", methods=["GET", "HEAD"])
def media_file(media_id: int):
    # A new Range must not wait on the scanner/editor's Python write mutex.
    # Retain the restore/read gate and a query-only WAL snapshot; the response
    # still validates/opens the current source and cancels obsolete readers.
    with read_connection() as db: row = db.execute("SELECT path FROM media WHERE id=? AND missing=0",(media_id,)).fetchone()
    if not row: raise HTTPException(404)
    return original_file_response(row["path"])


@app.get('/api/media/{media_id}/native-prepare')
def native_prepare_info(media_id:int):
    try:return native_prepare.info(Path(media_record(media_id)['path']))|{'enabled':native_prepare_enabled()}
    except OSError:raise HTTPException(404,'原视频不存在或不可访问，无法验证无损副本')


@app.post('/api/media/{media_id}/native-prepare')
def native_prepare_start(media_id:int):
    item=media_record(media_id)
    if item['missing']:raise HTTPException(404,'原视频已离线')
    try:
        with native_prepare.lock:
            if not native_prepare_enabled():raise HTTPException(409,'MKV 无损播放准备已关闭，请在设置 → 播放偏好中启用')
            return native_prepare.start(Path(item['path']),executable('ffmpeg'),executable('ffprobe'),scan_process,stream_packets)
    except OSError:raise HTTPException(503,'无损准备无法读写，请检查原文件和应用缓存目录权限')


@app.post('/api/media/{media_id}/native-prepare/cancel')
def native_prepare_cancel(media_id:int):
    try:return native_prepare.cancel(Path(media_record(media_id)['path']))
    except OSError:raise HTTPException(404,'原文件或无损准备任务不存在')


@app.delete('/api/media/{media_id}/native-prepare')
def native_prepare_clear(media_id:int):
    try:return native_prepare.clear(Path(media_record(media_id)['path']))
    except OSError:raise HTTPException(409,'原文件或缓存不可访问，已停止清理')


@app.api_route('/media/{media_id}/prepared',methods=['GET','HEAD'])
def prepared_media_file(media_id:int):
    if not native_prepare_enabled():raise HTTPException(409,'无损副本已停用，请使用原文件播放')
    item=media_record(media_id)
    if item['missing']:raise HTTPException(404,'原文件已离线，无法验证无损副本')
    try:key,path=native_prepare.pin(Path(item['path']))
    except OSError:raise HTTPException(404,'原文件或缓存不可访问')
    try:return PinnedPreparedResponse(original_file_response(path),native_prepare,key)
    except BaseException:native_prepare.unpin(key);raise


@app.get("/media/{media_id}/subtitle")
def subtitle(media_id: int, path: str):
    video = one_media(media_id)
    try:
        video_path = Path(video["path"]).resolve(strict=True)
        candidate = Path(path).resolve(strict=True)
    except OSError as exc:
        raise HTTPException(404, "字幕文件不存在") from exc
    if candidate.suffix.lower() not in SUB_EXTENSIONS or candidate.parent != video_path.parent:
        raise HTTPException(403, "字幕文件必须是影片同目录下的 SRT、VTT、ASS 或 SSA 文件")
    if candidate.suffix.lower() in {'.ass','.ssa'}:
        with candidate.open('rb') as source: data=source.read(MAX_SUBTITLE_BYTES+1)
        if len(data) > MAX_SUBTITLE_BYTES: raise HTTPException(413, '字幕文件不能超过 4 MB')
        try: text = decode_text(data)
        except UnicodeError as exc: raise HTTPException(422, '字幕编码无法识别') from exc
        return convert_ass(text, DATA / 'subtitle-cache', executable('ffmpeg'), scan_process)
    return FileResponse(candidate, media_type="text/vtt" if candidate.suffix.lower()==".vtt" else "text/plain")


@app.post('/api/subtitles/convert-ass')
async def import_ass(request: Request):
    data = bytearray()
    async for chunk in request.stream():
        if len(data)+len(chunk) > MAX_SUBTITLE_BYTES: raise HTTPException(413, '字幕文件不能超过 4 MB')
        data.extend(chunk)
    try: text = data.decode('utf-8-sig')
    except UnicodeError as exc: raise HTTPException(422, '上传字幕请使用 UTF-8 编码') from exc
    return await run_in_threadpool(convert_ass,text,DATA/'subtitle-cache',executable('ffmpeg'),scan_process)


TEXT_SUBTITLE_CODECS = {"subrip", "srt", "ass", "ssa", "mov_text", "webvtt", "text"}


@app.get("/media/{media_id}/subtitle/embedded")
def embedded_subtitle(media_id: int, index: int = Query(..., ge=0)):
    """Convert a selected embedded text subtitle to browser-readable WebVTT."""
    item = one_media(media_id)
    if item["missing"]:
        raise HTTPException(404, "视频文件已离线")
    try:
        source = Path(item["path"]).resolve(strict=True)
    except OSError as exc:
        raise HTTPException(404, "视频文件不存在") from exc
    track = next((value for value in item["subtitles"] if value.get("index") == index), None)
    if not track:
        raise HTTPException(404, "内嵌字幕轨道不存在，请刷新媒体库后重试")
    codec = str(track.get("codec") or "").lower()
    if codec not in TEXT_SUBTITLE_CODECS:
        raise HTTPException(422, "该内嵌字幕是图像字幕，暂不支持转换")

    folder = DATA / "subtitle-cache"
    folder.mkdir(parents=True, exist_ok=True)
    temporary = tempfile.TemporaryDirectory(prefix="embedded-", dir=folder)
    target = Path(temporary.name) / "subtitle.vtt"
    command = [executable("ffmpeg"), "-hide_banner", "-loglevel", "error", "-nostdin", "-y",
               "-i", str(source), "-map", f"0:{index}", "-c:s", "webvtt", "-f", "webvtt", str(target)]
    try:
        code, _, error = scan_process(command, 60)
        if code != 0 or not target.is_file() or target.stat().st_size == 0:
            raise HTTPException(422, "内嵌字幕转换失败：" + error.decode("utf-8", errors="replace")[-500:])
        return FileResponse(target, media_type="text/vtt; charset=utf-8", filename="embedded.vtt",
                            background=BackgroundTask(temporary.cleanup))
    except HTTPException:
        temporary.cleanup()
        raise
    except Exception as exc:
        temporary.cleanup()
        raise HTTPException(422, "内嵌字幕转换失败，请重试") from exc

def direct_playable(item: dict) -> bool:
    audio = item["audio_tracks"]
    codec = audio[0].get("codec") if audio else None
    if item["ext"] in {".mp4", ".m4v"}:
        return item["video_codec"] == "h264" and codec in {None, "aac", "mp3"}
    if item["ext"] == ".webm":
        return item["video_codec"] in {"vp8", "vp9", "av1"} and codec in {None, "opus", "vorbis"}
    return False


def remux_playable(item: dict) -> bool:
    """H.264 video can be sent through HLS without the expensive video encode."""
    return item.get("video_codec", "").lower() == "h264"


def selected_audio(item: dict, audio_track_index: int | None) -> dict | None:
    tracks = item.get("audio_tracks") or []
    if audio_track_index is not None:
        return next((track for track in tracks if track.get("index") == audio_track_index), None)
    return tracks[0] if tracks else None


@app.post("/api/media/{media_id}/playback")
def start_playback(media_id: int, body: PlaybackInput):
    began=time.perf_counter();stages={}
    item = media_record(media_id)
    stages['metadata_ms']=round((time.perf_counter()-began)*1000,2)
    started=time.perf_counter()
    source = Path(item["path"])
    if item["missing"] or not source.is_file():
        raise HTTPException(404, "视频文件不存在，请检查磁盘连接后刷新媒体库")
    stages['source_check_ms']=round((time.perf_counter()-started)*1000,2)
    def measured(result):
        stages['total_ms']=round((time.perf_counter()-began)*1000,2)
        return {**result,'preparation':stages}
    start = min(body.start, max(0, item["duration"] - .1)) if item["duration"] else body.start
    tracks = item.get('audio_tracks') or []
    if body.audio_track_index is not None and not any(track.get('index') == body.audio_track_index for track in tracks):
        raise HTTPException(400, "所选音轨不存在，请刷新媒体库后重试")
    if (not body.force_transcode and not body.skip_direct and body.quality == 'auto'
            and body.audio_track_index is None and (body.prefer_original or direct_playable(item))):
        prepared=not body.skip_prepared and source.suffix.lower()=='.mkv' and native_prepare_enabled() and native_prepare.ready(source,touch=True)
        return measured({"mode": "direct", "state": "ready", "url": f"/media/{media_id}/prepared" if prepared else f"/media/{media_id}/file", "offset": 0, "start": start,'prepared':bool(prepared),
                'color':{'source':item.get('video_color') or {},'label':'原文件直放 · 不改编码、位深或色彩','warning':'HDR 实际显示取决于浏览器、显卡、系统 HDR 设置与显示器；旧索引的色彩信息会在需要兼容转码时补测'},
                "reason": "由浏览器直接解码原视频，跳播按需读取文件"})
    if not body.force_transcode and body.quality == 'auto' and remux_playable(item):
        audio = selected_audio(item, body.audio_track_index)
        copy_audio = audio is None or audio.get("codec", "").lower() in {'aac','mp3'}
        if not copy_audio and not body.allow_audio_transcode:
            raise HTTPException(422,'原画模式不会自动转换音轨；请选择浏览器支持的音轨、主动允许音频兼容，或用系统播放器播放原片')
        if (body.indexed_ts and item['ext'].lower() == '.ts' and body.audio_track_index is None and copy_audio):
            started=time.perf_counter()
            result=playback.create_indexed_ts(source, executable('ffprobe'), scan_process,
                        video_color=item.get('video_color'),client_token=body.client_token,start=start,progressive=body.progressive_ts,stream=stream_packets)
            stages['task_ms']=round((time.perf_counter()-started)*1000,2)
            return measured({'mode':'remux', 'start':start,
                             'reason':'TS 关键帧索引直读，随机跳播复用同一解码器', **result})
        if body.indexed_remux and item['ext'].lower() in {'.mkv','.mp4','.m4v','.mov','.avi','.flv'}:
            started=time.perf_counter()
            result=playback.create_indexed_remux(source,executable('ffprobe'),executable('ffmpeg'),scan_process,
                audio_track_index=body.audio_track_index,copy_audio=copy_audio,video_color=item.get('video_color'),client_token=body.client_token,
                batch_run=run_remux_window if item['ext'].lower()=='.mkv' and copy_audio else None)
            stages['task_ms']=round((time.perf_counter()-started)*1000,2)
            return measured({'mode':'remux','start':start,
                'reason':'关键帧索引按需封装，跳播不重建视频源；保留原视频编码',**result})
        reason = ("切换音轨，保留原视频编码" if body.audio_track_index is not None else
                  "浏览器原片播放失败，保留原视频编码重新封装" if body.skip_direct else "保留原视频编码转换封装")
        video_copy_args=[]
        if source.suffix.lower() in {'.mp4','.m4v','.mov'}:
            from .mp4_timeline import container_copy_color
            from .video_color import h264_copy_color_args
            try:video_copy_args=h264_copy_color_args(container_copy_color(source,threading.Event()))
            except (ValueError,OSError,KeyError,IndexError) as exc:
                raise HTTPException(422,'无法确认容器色彩可无损保留，请使用原片播放：'+str(exc)[:160]) from exc
        started=time.perf_counter()
        # Copy-mode output may begin at the next keyframe. Include a short
        # decode lead-in, then let the browser seek to the requested position.
        # Older clients retain the original zero-preroll contract.
        result=playback.create(source, executable("ffmpeg"), max(0,start-body.seek_preroll),
                        audio_track_index=body.audio_track_index, copy_video=True, copy_audio=copy_audio,video_color=item.get('video_color'),client_token=body.client_token,video_copy_args=video_copy_args)
        stages['task_ms']=round((time.perf_counter()-started)*1000,2)
        return measured({'mode':'remux','reason':reason,'start':start,**result})
    if not body.allow_video_transcode:
        raise HTTPException(422,'当前浏览器无法通过此路径保持原画播放；已停止自动转码，不会降低分辨率、位深或将 HDR 转为 SDR。可尝试无损准备、系统播放器，或主动确认有损兼容播放')
    audio=selected_audio(item,body.audio_track_index)
    copy_audio=audio is None or audio.get('codec','').lower() in {'aac','mp3'}
    if not copy_audio and not body.allow_audio_transcode:
        raise HTTPException(422,'音轨需要有损兼容转换，请明确允许音频转换后再继续')
    max_height = {'1080p':1080, '720p':720, '480p':480}.get(body.quality)
    color=item.get('video_color') or {}
    stat=source.stat()
    if color.get('version')!=1 or color.get('source_modified')!=stat.st_mtime or color.get('source_size')!=stat.st_size:
        started=time.perf_counter()
        color=probe(source).get('video_color') or {}
        stages['color_probe_ms']=round((time.perf_counter()-started)*1000,2)
        color.update(source_modified=stat.st_mtime,source_size=stat.st_size)
        with connection() as db: db.execute('UPDATE media SET video_color=? WHERE id=?',(json.dumps(color),media_id))
    started=time.perf_counter()
    result=playback.create(source, executable("ffmpeg"), start, max_height, body.audio_track_index,copy_audio=copy_audio,video_color=color,client_token=body.client_token)
    stages['task_ms']=round((time.perf_counter()-started)*1000,2)
    return measured({'mode':'hls','reason':"按所选画质重新编码" if max_height else "使用兼容编码播放，尽量保留源分辨率",**result})


@app.get("/api/playback/{token}")
def playback_status(token: str, position: float | None = Query(None, ge=0, allow_inf_nan=False)):
    return playback.status(token, position if isinstance(position, (float, int)) else None)


@app.delete("/api/playback/{token}")
def stop_playback(token: str):
    playback.stop(token)
    return {"ok": True}


@app.post("/api/playback/{token}/stop")
def stop_playback_beacon(token: str):
    # sendBeacon on tab close; idle expiry also handles browser crashes.
    return stop_playback(token)

@app.get("/media/hls/{token}/{name}")
def hls_file(token: str, name: str, request:Request=None):
    if name.endswith('.m3u8'):
        # FFmpeg replaces this growing file atomically. FileResponse stats and
        # opens separately, so it can pair an old Content-Length with a newer
        # body. A single opened snapshot keeps the HTTP response consistent.
        content = playback.manifest(token)
        return Response(content, media_type='application/vnd.apple.mpegurl', headers={'Cache-Control':'no-store'})
    def prepare(cancelled):
        revision=request.headers.get('x-avhub-seek-revision','0') if request else '0'
        revision=int(revision) if re.fullmatch(r'\d{1,10}',revision) and int(revision)<=2147483647 else 0
        fragment=playback.remux_fragment(token,name,cancelled,revision) or playback.indexed_fragment(token,name)
        if fragment is not None:return fragment
        source=playback.open_fragment(token,name)
        return source,b'',os.fstat(source.fileno()).st_size
    return PreparedFragmentResponse(prepare,lambda reader:playback.release_fragment(token,reader))


class SeekInput(BaseModel):
    position:float=Field(ge=0,allow_inf_nan=False)
    revision:int=Field(ge=1,le=2147483647)


@app.post('/api/playback/{token}/seek')
def prioritize_seek(token:str,value:SeekInput):return playback.seek(token,value.position,value.revision)

STATIC = ROOT / "app" / "static"
BRAND_SVG = (STATIC / "avhub.svg") if (STATIC / "avhub.svg").exists() else (ROOT / "cinema-os" / "public" / "avhub.svg")


@app.get("/avhub.svg", include_in_schema=False)
def application_brand():
    return FileResponse(BRAND_SVG, media_type="image/svg+xml", headers={"Cache-Control": "no-cache"})


if STATIC.exists():
    app.mount("/assets", StaticFiles(directory=STATIC / "assets"), name="assets")

    @app.api_route("/api/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"])
    def api_not_found(path: str):
        raise HTTPException(404, "API 接口不存在")

    @app.get("/{path:path}")
    def frontend(path: str): return FileResponse(STATIC / "index.html", headers={"Cache-Control": "no-store"})
