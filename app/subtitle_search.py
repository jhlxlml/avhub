"""Incremental full-text subtitle search over application-owned DATA/subtitles/."""
from __future__ import annotations

import threading
import time
from pathlib import Path
from typing import Any

from .ai_subtitles import parse_subtitle_file, parse_timecode_bounds

_SUB_EXTS = {'.srt', '.ass', '.ssa', '.vtt'}
_SYNC_LOCK = threading.Lock()
_LAST_SYNC_AT = 0.0
_LAST_SYNC_DIR = ''


def ensure_tables(db: Any) -> None:
    db.execute(
        '''CREATE TABLE IF NOT EXISTS subtitle_index_files(
            file_path TEXT PRIMARY KEY,
            media_id INTEGER NOT NULL,
            filename TEXT NOT NULL,
            mtime REAL NOT NULL,
            size INTEGER NOT NULL
        )'''
    )
    db.execute(
        '''CREATE TABLE IF NOT EXISTS subtitle_lines(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            media_id INTEGER NOT NULL,
            file_path TEXT NOT NULL,
            filename TEXT NOT NULL,
            start_sec REAL NOT NULL,
            text TEXT NOT NULL
        )'''
    )
    db.execute('CREATE INDEX IF NOT EXISTS idx_subtitle_lines_media ON subtitle_lines(media_id)')
    db.execute('CREATE INDEX IF NOT EXISTS idx_subtitle_lines_file ON subtitle_lines(file_path)')


def sync_subtitle_index(db: Any, data_dir: Path, force: bool = False) -> dict[str, int]:
    global _LAST_SYNC_AT, _LAST_SYNC_DIR
    sub_root = data_dir / 'subtitles'
    root_key = str(sub_root)
    now = time.monotonic()
    with _SYNC_LOCK:
        if not force and _LAST_SYNC_DIR == root_key and (now - _LAST_SYNC_AT) < 3.0:
            return {'indexed': 0, 'removed': 0}
        ensure_tables(db)
        existing_rows = db.execute('SELECT file_path, mtime, size FROM subtitle_index_files').fetchall()
        existing = {str(r['file_path']): (float(r['mtime']), int(r['size'])) for r in existing_rows}
        disk_files: dict[str, tuple[int, Path, float, int]] = {}
        if sub_root.is_dir():
            try:
                for media_dir in sub_root.iterdir():
                    if not media_dir.is_dir() or not media_dir.name.isdigit():
                        continue
                    mid = int(media_dir.name)
                    try:
                        for f in media_dir.iterdir():
                            if not f.is_file() or f.suffix.lower() not in _SUB_EXTS:
                                continue
                            try:
                                st = f.stat()
                                if st.st_size <= 0 or st.st_size > 12 * 1024 * 1024:
                                    continue
                                disk_files[str(f.resolve())] = (mid, f, float(st.st_mtime), int(st.st_size))
                            except OSError:
                                continue
                    except OSError:
                        continue
            except OSError:
                pass

        removed = 0
        for stale in set(existing.keys()) - set(disk_files.keys()):
            db.execute('DELETE FROM subtitle_lines WHERE file_path=?', (stale,))
            db.execute('DELETE FROM subtitle_index_files WHERE file_path=?', (stale,))
            removed += 1

        indexed = 0
        for fpath, (mid, p, mtime, size) in disk_files.items():
            prev = existing.get(fpath)
            if prev and abs(prev[0] - mtime) < 1e-3 and prev[1] == size:
                continue
            try:
                entries = parse_subtitle_file(p)
            except Exception:
                entries = []
            db.execute('DELETE FROM subtitle_lines WHERE file_path=?', (fpath,))
            if entries:
                batch = []
                for tc, txt in entries[:6000]:
                    clean = ' '.join(ln.strip() for ln in txt.splitlines() if ln.strip())
                    if not clean:
                        continue
                    start_s, _ = parse_timecode_bounds(tc)
                    batch.append((mid, fpath, p.name, round(start_s, 2), clean[:400]))
                if batch:
                    db.executemany(
                        'INSERT INTO subtitle_lines(media_id, file_path, filename, start_sec, text) VALUES(?,?,?,?,?)',
                        batch,
                    )
            db.execute(
                'INSERT OR REPLACE INTO subtitle_index_files(file_path, media_id, filename, mtime, size) VALUES(?,?,?,?,?)',
                (fpath, mid, p.name, mtime, size),
            )
            indexed += 1

        _LAST_SYNC_AT = time.monotonic()
        _LAST_SYNC_DIR = root_key
        return {'indexed': indexed, 'removed': removed}


def search_subtitles(db: Any, data_dir: Path, query: str, limit: int = 24, force_sync: bool = False) -> list[dict[str, Any]]:
    q = (query or '').strip()
    if len(q) < 1:
        return []
    sync_subtitle_index(db, data_dir, force=force_sync)
    escaped = q.replace('\\', '\\\\').replace('%', '\\%').replace('_', '\\_')
    like_pat = f'%{escaped}%'
    cap = max(1, min(60, int(limit or 24)))
    rows = db.execute(
        '''SELECT s.media_id, s.filename, s.start_sec, s.text,
                  COALESCE(NULLIF(c.localized_title, ''), NULLIF(m.title, ''), m.name) AS media_title
           FROM subtitle_lines s
           JOIN media m ON m.id = s.media_id AND m.missing = 0
           LEFT JOIN media_catalog_meta c ON c.media_id = m.id
           WHERE s.text LIKE ? ESCAPE '\\'
           ORDER BY s.media_id DESC, s.start_sec ASC
           LIMIT ?''',
        (like_pat, cap * 3),
    ).fetchall()
    out: list[dict[str, Any]] = []
    seen_buckets: set[tuple[int, int]] = set()
    for r in rows:
        mid = int(r['media_id'])
        start_s = float(r['start_sec'] or 0.0)
        bucket = (mid, int(start_s // 2))
        if bucket in seen_buckets:
            continue
        seen_buckets.add(bucket)
        out.append({
            'media_id': mid,
            'title': str(r['media_title'] or f'#{mid}'),
            'filename': str(r['filename'] or ''),
            'start_sec': start_s,
            'text': str(r['text'] or ''),
        })
        if len(out) >= cap:
            break
    return out
