from __future__ import annotations

import base64
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any


VIDEO_EXTS = {'.mp4', '.mkv', '.mov', '.ts', '.m4v', '.webm', '.avi', '.flv', '.m3u8', '.mts', '.m2ts', '.wmv'}


def validate_stream_url(raw_url: str) -> str:
    url = (raw_url or '').strip()
    if not url:
        raise ValueError('请填写视频流或目录地址')
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme not in {'http', 'https'} or not parsed.netloc:
        raise ValueError('地址必须以 http:// 或 https:// 开头')
    return url


def build_auth_header(username: str, password: str) -> str:
    if not username and not password:
        return ''
    token = base64.b64encode(f'{username}:{password}'.encode('utf-8')).decode('ascii')
    return f'Basic {token}'


def browse_webdav_videos(raw_url: str, username: str = '', password: str = '') -> dict[str, Any]:
    url = validate_stream_url(raw_url)
    if not url.endswith('/'):
        url += '/'
    headers = {
        'User-Agent': 'AVHub-Desktop/Remote-Browser',
        'Depth': '1',
        'Content-Type': 'application/xml; charset=utf-8',
    }
    auth = build_auth_header(username, password)
    if auth:
        headers['Authorization'] = auth
    body = (
        b'<?xml version="1.0" encoding="utf-8"?>'
        b'<d:propfind xmlns:d="DAV:">'
        b'<d:prop><d:displayname/><d:getcontentlength/><d:resourcetype/></d:prop>'
        b'</d:propfind>'
    )
    req = urllib.request.Request(url, data=body, method='PROPFIND', headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=18) as resp:
            xml_bytes = resp.read()
    except urllib.error.HTTPError as exc:
        if exc.code in {401, 403}:
            raise RuntimeError(f'WebDAV 认证失败（HTTP {exc.code}），请检查账号或密码') from exc
        raise RuntimeError(f'WebDAV 目录读取失败（HTTP {exc.code}）') from exc
    except Exception as exc:
        raise RuntimeError(f'无法连接远程目录：{exc}') from exc

    try:
        root = ET.fromstring(xml_bytes)
    except ET.ParseError as exc:
        raise RuntimeError('远程服务器未返回标准 WebDAV XML 目录列表') from exc

    parsed_base = urllib.parse.urlparse(url)
    base_path = urllib.parse.unquote(parsed_base.path).rstrip('/')
    folders: list[dict[str, Any]] = []
    videos: list[dict[str, Any]] = []

    for resp_el in root.iter():
        if not resp_el.tag.lower().endswith('response'):
            continue
        href = ''
        is_dir = False
        size = 0
        display_name = ''
        for child in resp_el.iter():
            tag = child.tag.lower()
            if tag.endswith('href') and child.text and not href:
                href = child.text.strip()
            elif tag.endswith('collection'):
                is_dir = True
            elif tag.endswith('getcontentlength') and child.text:
                try:
                    size = int(child.text.strip())
                except ValueError:
                    size = 0
            elif tag.endswith('displayname') and child.text:
                display_name = child.text.strip()
        if not href:
            continue
        full_url = urllib.parse.urljoin(url, href)
        item_path = urllib.parse.unquote(urllib.parse.urlparse(full_url).path).rstrip('/')
        if item_path == base_path:
            continue
        name = display_name or Path(item_path).name or full_url
        if is_dir or href.endswith('/'):
            folders.append({'name': name, 'url': full_url if full_url.endswith('/') else full_url + '/'})
        else:
            ext = Path(name).suffix.lower()
            if ext in VIDEO_EXTS:
                videos.append({'name': name, 'url': full_url, 'size': size, 'ext': ext.lstrip('.').upper()})

    folders.sort(key=lambda x: x['name'].lower())
    videos.sort(key=lambda x: x['name'].lower())
    return {'url': url, 'folders': folders[:120], 'videos': videos[:200]}


def parse_m3u_playlist(raw_content: str) -> list[dict[str, str]]:
    import re
    text = (raw_content or '').lstrip('\ufeff')
    entries: list[dict[str, str]] = []
    pending_title = ''
    pending_group = ''
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        if line.startswith('#EXTINF:'):
            g_match = re.search(r'group-title="([^"]+)"', line, re.I)
            pending_group = g_match.group(1).strip()[:80] if g_match else ''
            comma = line.rfind(',')
            pending_title = line[comma + 1:].strip()[:200] if comma >= 0 else ''
            continue
        if line.startswith('#'):
            continue
        if line.lower().startswith(('http://', 'https://')):
            try:
                clean = validate_stream_url(line)
            except ValueError:
                pending_title = ''
                pending_group = ''
                continue
            title = pending_title or Path(urllib.parse.unquote(urllib.parse.urlparse(clean).path)).stem or '远程频道'
            entries.append({'title': title[:240], 'url': clean, 'group': pending_group})
            pending_title = ''
            pending_group = ''
            if len(entries) >= 500:
                break
    return entries
