from __future__ import annotations

import base64
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any


SYNC_FILENAME = 'avhub-sync-v1.json'


def _norm_code(value: str) -> str:
    return re.sub(r'[^A-Za-z0-9]+', '', value or '').upper()


def _validate_webdav_url(raw_url: str) -> str:
    url = (raw_url or '').strip().rstrip('/')
    if not url:
        raise ValueError('请先填写 WebDAV 地址')
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme not in {'http', 'https'} or not parsed.netloc:
        raise ValueError('WebDAV 地址必须以 http:// 或 https:// 开头')
    return url


def _auth_headers(username: str, password: str) -> dict[str, str]:
    headers = {'User-Agent': 'AVHub-Desktop/WebDAV-Sync'}
    if username or password:
        token = base64.b64encode(f'{username}:{password}'.encode('utf-8')).decode('ascii')
        headers['Authorization'] = f'Basic {token}'
    return headers


def _target_file_url(base_url: str) -> str:
    clean = _validate_webdav_url(base_url)
    if clean.lower().endswith('.json'):
        return clean
    return f'{clean}/{SYNC_FILENAME}'


def test_webdav_connection(url: str, username: str, password: str) -> dict[str, Any]:
    target = _validate_webdav_url(url)
    headers = _auth_headers(username, password)
    req = urllib.request.Request(target, method='OPTIONS', headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            return {'ok': True, 'status': resp.status, 'target': _target_file_url(target)}
    except urllib.error.HTTPError as exc:
        if exc.code in {200, 204, 207, 405}:
            return {'ok': True, 'status': exc.code, 'target': _target_file_url(target)}
        if exc.code in {401, 403}:
            raise RuntimeError(f'WebDAV 认证失败（HTTP {exc.code}），请检查用户名或应用专用密码') from exc
        raise RuntimeError(f'WebDAV 连接失败（HTTP {exc.code}）') from exc
    except Exception as exc:
        raise RuntimeError(f'无法连接 WebDAV 服务器：{exc}') from exc


def export_sync_payload(db) -> dict[str, Any]:
    media_rows = db.execute('''
        SELECT m.id, m.name, m.title, m.progress, m.watched, m.favorite, m.user_rating,
               m.user_note, m.last_played, m.progress_updated_at,
               COALESCE(c.normalized_number, c.number, '') AS code
        FROM media m
        LEFT JOIN media_catalog_meta c ON c.media_id = m.id
        WHERE m.missing = 0 AND (
            m.progress > 0 OR m.watched = 1 OR m.favorite = 1 OR
            m.user_rating IS NOT NULL OR COALESCE(m.user_note, '') != ''
        )
    ''').fetchall()
    media_map: dict[int, dict[str, Any]] = {}
    media_entries: list[dict[str, Any]] = []
    for r in media_rows:
        entry = {
            'code': _norm_code(str(r['code'] or '')),
            'name': str(r['name'] or '').strip(),
            'title': str(r['title'] or '').strip(),
            'progress': float(r['progress'] or 0),
            'watched': bool(r['watched']),
            'favorite': bool(r['favorite']),
            'user_rating': float(r['user_rating']) if r['user_rating'] is not None else None,
            'user_note': str(r['user_note'] or ''),
            'last_played': float(r['last_played'] or 0),
            'updated_at': float(r['progress_updated_at'] or r['last_played'] or 0),
        }
        media_map[int(r['id'])] = entry
        media_entries.append(entry)

    bm_rows = db.execute('''
        SELECT b.position, b.end_position, b.label, b.tag, b.created_at,
               m.name, m.title, COALESCE(c.normalized_number, c.number, '') AS code
        FROM media_bookmarks b
        JOIN media m ON m.id = b.media_id AND m.missing = 0
        LEFT JOIN media_catalog_meta c ON c.media_id = m.id
        ORDER BY b.created_at DESC LIMIT 1000
    ''').fetchall()
    bookmarks = [{
        'code': _norm_code(str(r['code'] or '')),
        'name': str(r['name'] or '').strip(),
        'title': str(r['title'] or '').strip(),
        'position': float(r['position'] or 0),
        'end_position': float(r['end_position']) if r['end_position'] is not None else None,
        'label': str(r['label'] or ''),
        'tag': str(r['tag'] or ''),
        'created_at': float(r['created_at'] or 0),
    } for r in bm_rows]

    pl_rows = db.execute('SELECT id, name FROM playlists ORDER BY created_at DESC').fetchall()
    playlists: list[dict[str, Any]] = []
    for pl in pl_rows:
        pitems = db.execute('''
            SELECT m.name, m.title, COALESCE(c.normalized_number, c.number, '') AS code
            FROM playlist_items pi
            JOIN media m ON m.id = pi.media_id AND m.missing = 0
            LEFT JOIN media_catalog_meta c ON c.media_id = m.id
            WHERE pi.playlist_id = ?
            ORDER BY pi.position ASC, pi.media_id ASC
        ''', (pl['id'],)).fetchall()
        playlists.append({
            'name': str(pl['name'] or '').strip(),
            'items': [{
                'code': _norm_code(str(x['code'] or '')),
                'name': str(x['name'] or '').strip(),
                'title': str(x['title'] or '').strip(),
            } for x in pitems],
        })

    wish_rows = db.execute('SELECT title, number, media_type, year, release_date, actors_json, cover_url, overview, source_provider, source_url, note, status, created_at, updated_at FROM wishlist_items').fetchall()
    wishlist = [dict(w) for w in wish_rows]

    return {
        'schema': 'avhub-sync-v1',
        'exported_at': time.time(),
        'media': media_entries,
        'bookmarks': bookmarks,
        'playlists': playlists,
        'wishlist': wishlist,
    }


def _build_local_media_lookup(db) -> tuple[dict[str, int], dict[str, int], dict[str, int]]:
    rows = db.execute('''
        SELECT m.id, m.name, m.title, COALESCE(c.normalized_number, c.number, '') AS code
        FROM media m LEFT JOIN media_catalog_meta c ON c.media_id = m.id
        WHERE m.missing = 0
    ''').fetchall()
    by_code: dict[str, int] = {}
    by_name: dict[str, int] = {}
    by_title: dict[str, int] = {}
    for r in rows:
        mid = int(r['id'])
        code = _norm_code(str(r['code'] or ''))
        if len(code) >= 4 and code not in by_code:
            by_code[code] = mid
        name = str(r['name'] or '').strip().lower()
        if name and name not in by_name:
            by_name[name] = mid
        title = str(r['title'] or '').strip().lower()
        if len(title) >= 3 and title not in by_title:
            by_title[title] = mid
    return by_code, by_name, by_title


def _resolve_media_id(entry: dict[str, Any], by_code: dict[str, int], by_name: dict[str, int], by_title: dict[str, int]) -> int | None:
    code = _norm_code(str(entry.get('code') or ''))
    if len(code) >= 4 and code in by_code:
        return by_code[code]
    name = str(entry.get('name') or '').strip().lower()
    if name and name in by_name:
        return by_name[name]
    title = str(entry.get('title') or '').strip().lower()
    if len(title) >= 3 and title in by_title:
        return by_title[title]
    return None


def merge_sync_payload(db, payload: dict[str, Any]) -> dict[str, int]:
    if not isinstance(payload, dict) or payload.get('schema') != 'avhub-sync-v1':
        raise ValueError('远端同步文件格式不受支持')
    by_code, by_name, by_title = _build_local_media_lookup(db)
    stats = {'media_updated': 0, 'bookmarks_added': 0, 'playlists_merged': 0, 'wishlist_merged': 0}

    for entry in payload.get('media') or []:
        if not isinstance(entry, dict):
            continue
        mid = _resolve_media_id(entry, by_code, by_name, by_title)
        if not mid:
            continue
        local = db.execute(
            'SELECT progress, watched, favorite, user_rating, user_note, last_played, progress_updated_at FROM media WHERE id=?',
            (mid,),
        ).fetchone()
        if not local:
            continue
        remote_ts = float(entry.get('updated_at') or entry.get('last_played') or 0)
        local_ts = float(local['progress_updated_at'] or local['last_played'] or 0)
        changed = False
        next_prog = float(local['progress'] or 0)
        next_watched = int(local['watched'] or 0)
        next_last = local['last_played']
        next_ts = local_ts
        if remote_ts > local_ts or (float(entry.get('progress') or 0) > next_prog and local_ts == 0):
            next_prog = max(0.0, float(entry.get('progress') or 0))
            next_watched = 1 if entry.get('watched') else next_watched
            next_last = max(float(local['last_played'] or 0), float(entry.get('last_played') or 0)) or None
            next_ts = max(local_ts, remote_ts)
            changed = True
        next_fav = 1 if (local['favorite'] or entry.get('favorite')) else 0
        if next_fav != int(local['favorite'] or 0):
            changed = True
        next_rating = local['user_rating']
        if next_rating is None and entry.get('user_rating') is not None:
            next_rating = float(entry['user_rating'])
            changed = True
        next_note = str(local['user_note'] or '')
        remote_note = str(entry.get('user_note') or '').strip()
        if not next_note.strip() and remote_note:
            next_note = remote_note
            changed = True
        if changed:
            db.execute(
                'UPDATE media SET progress=?, watched=?, favorite=?, user_rating=?, user_note=?, last_played=?, progress_updated_at=? WHERE id=?',
                (next_prog, next_watched, next_fav, next_rating, next_note, next_last, next_ts, mid),
            )
            stats['media_updated'] += 1

    for bm in payload.get('bookmarks') or []:
        if not isinstance(bm, dict):
            continue
        mid = _resolve_media_id(bm, by_code, by_name, by_title)
        if not mid:
            continue
        pos = float(bm.get('position') or 0)
        exists = db.execute(
            'SELECT 1 FROM media_bookmarks WHERE media_id=? AND ABS(position - ?) < 1.5 LIMIT 1',
            (mid, pos),
        ).fetchone()
        if not exists:
            db.execute(
                'INSERT INTO media_bookmarks(media_id, position, end_position, label, tag, created_at) VALUES(?,?,?,?,?,?)',
                (mid, pos, bm.get('end_position'), str(bm.get('label') or '')[:120], str(bm.get('tag') or '')[:40], float(bm.get('created_at') or time.time())),
            )
            stats['bookmarks_added'] += 1

    for pl in payload.get('playlists') or []:
        if not isinstance(pl, dict):
            continue
        pl_name = str(pl.get('name') or '').strip()
        if not pl_name:
            continue
        row = db.execute('SELECT id FROM playlists WHERE name=? LIMIT 1', (pl_name,)).fetchone()
        if row:
            pl_id = int(row['id'])
        else:
            cur = db.execute('INSERT INTO playlists(name, created_at, revision) VALUES(?,?,1)', (pl_name, time.time()))
            pl_id = int(cur.lastrowid)
        added_any = False
        max_pos_row = db.execute('SELECT COALESCE(MAX(position), -1) AS mp FROM playlist_items WHERE playlist_id=?', (pl_id,)).fetchone()
        pos_idx = int(max_pos_row['mp']) + 1
        for item in pl.get('items') or []:
            if not isinstance(item, dict):
                continue
            mid = _resolve_media_id(item, by_code, by_name, by_title)
            if not mid:
                continue
            if not db.execute('SELECT 1 FROM playlist_items WHERE playlist_id=? AND media_id=?', (pl_id, mid)).fetchone():
                db.execute('INSERT INTO playlist_items(playlist_id, media_id, position, added_at) VALUES(?,?,?,?)', (pl_id, mid, pos_idx, time.time()))
                pos_idx += 1
                added_any = True
        if added_any:
            stats['playlists_merged'] += 1

    for w in payload.get('wishlist') or []:
        if not isinstance(w, dict):
            continue
        title = str(w.get('title') or '').strip()
        number = str(w.get('number') or '').strip().upper()
        if not title:
            continue
        exists = None
        if number:
            exists = db.execute('SELECT id FROM wishlist_items WHERE UPPER(number)=? LIMIT 1', (number,)).fetchone()
        if not exists:
            exists = db.execute('SELECT id FROM wishlist_items WHERE LOWER(title)=LOWER(?) LIMIT 1', (title,)).fetchone()
        if not exists:
            now = time.time()
            db.execute(
                'INSERT INTO wishlist_items(title, number, media_type, year, release_date, actors_json, cover_url, overview, source_provider, source_url, note, status, created_at, updated_at) '
                'VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
                (
                    title, number, str(w.get('media_type') or 'movie'), int(w.get('year') or 0),
                    str(w.get('release_date') or ''), str(w.get('actors_json') or '[]'),
                    str(w.get('cover_url') or ''), str(w.get('overview') or ''),
                    str(w.get('source_provider') or ''), str(w.get('source_url') or ''),
                    str(w.get('note') or ''), 'acquired' if w.get('status') == 'acquired' else 'wanted',
                    float(w.get('created_at') or now), float(w.get('updated_at') or now),
                ),
            )
            stats['wishlist_merged'] += 1

    return stats


def webdav_pull_payload(url: str, username: str, password: str) -> dict[str, Any] | None:
    file_url = _target_file_url(url)
    headers = _auth_headers(username, password)
    req = urllib.request.Request(file_url, method='GET', headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=25) as resp:
            raw = resp.read().decode('utf-8')
            data = json.loads(raw)
            return data if isinstance(data, dict) else None
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            return None
        if exc.code in {401, 403}:
            raise RuntimeError(f'WebDAV 认证失败（HTTP {exc.code}）') from exc
        raise RuntimeError(f'WebDAV 拉取失败（HTTP {exc.code}）') from exc
    except Exception as exc:
        raise RuntimeError(f'WebDAV 拉取失败：{exc}') from exc


def webdav_push_payload(url: str, username: str, password: str, payload: dict[str, Any]) -> dict[str, Any]:
    file_url = _target_file_url(url)
    headers = _auth_headers(username, password)
    headers['Content-Type'] = 'application/json; charset=utf-8'
    body = json.dumps(payload, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    req = urllib.request.Request(file_url, data=body, method='PUT', headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=25) as resp:
            return {'ok': True, 'status': resp.status, 'bytes': len(body), 'target': file_url}
    except urllib.error.HTTPError as exc:
        if exc.code in {401, 403}:
            raise RuntimeError(f'WebDAV 写入被拒绝（HTTP {exc.code}），请检查账号权限') from exc
        raise RuntimeError(f'WebDAV 上传失败（HTTP {exc.code}）') from exc
    except Exception as exc:
        raise RuntimeError(f'WebDAV 上传失败：{exc}') from exc
