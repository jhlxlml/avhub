from __future__ import annotations

import html
import io
import json
import re
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path
from typing import Any


UA = 'AVHub-Desktop/1.0 (https://github.com/jhlxlml/avhub)'


def _http_get(url: str, headers: dict[str, str] | None = None, timeout: int = 15) -> tuple[int, bytes, str]:
    req_headers = {'User-Agent': UA, **(headers or {})}
    req = urllib.request.Request(url, method='GET', headers=req_headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.status, resp.read(), resp.headers.get('Content-Type', '')


def _http_post_json(url: str, payload: dict[str, Any], headers: dict[str, str] | None = None, timeout: int = 15) -> dict[str, Any]:
    req_headers = {'User-Agent': UA, 'Content-Type': 'application/json', 'Accept': 'application/json', **(headers or {})}
    body = json.dumps(payload).encode('utf-8')
    req = urllib.request.Request(url, data=body, method='POST', headers=req_headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode('utf-8', errors='replace'))


def _search_opensubtitles(query: str, lang: str, api_key: str) -> list[dict[str, Any]]:
    if not api_key.strip():
        return []
    params: dict[str, str] = {'query': query.strip()}
    if lang and lang != 'all':
        params['languages'] = 'zh-cn,zh-tw' if lang == 'zh' else lang
    url = 'https://api.opensubtitles.com/api/v1/subtitles?' + urllib.parse.urlencode(params)
    _, raw, _ = _http_get(url, headers={'Api-Key': api_key.strip(), 'Accept': 'application/json'}, timeout=15)
    data = json.loads(raw.decode('utf-8', errors='replace'))
    out: list[dict[str, Any]] = []
    for item in (data.get('data') or [])[:25]:
        attrs = item.get('attributes') or {}
        files = attrs.get('files') or []
        if not files or not isinstance(files[0], dict):
            continue
        file_id = files[0].get('file_id')
        if not file_id:
            continue
        file_name = str(files[0].get('file_name') or attrs.get('release') or query).strip()
        out.append({
            'id': f'os:{file_id}',
            'provider': 'opensubtitles',
            'title': file_name,
            'language': str(attrs.get('language') or ''),
            'downloads': int(attrs.get('download_count') or 0),
            'format': 'srt',
            'download_ref': str(file_id),
        })
    return out


def _search_subtitlecat(query: str, lang: str) -> list[dict[str, Any]]:
    url = 'https://www.subtitlecat.com/index.php?search=' + urllib.parse.quote(query.strip())
    _, raw, _ = _http_get(url, timeout=15)
    page = raw.decode('utf-8', errors='replace')
    out: list[dict[str, Any]] = []
    seen: set[str] = set()
    for match in re.finditer(r'<a\s+href="(subs/[^"]+\.html)"[^>]*>([^<]+)</a>', page, re.I):
        href = match.group(1).strip()
        title = html.unescape(match.group(2)).strip()
        if not href or href in seen:
            continue
        seen.add(href)
        out.append({
            'id': f'subcat:{href}',
            'provider': 'subtitlecat',
            'title': title or Path(href).stem,
            'language': 'zh-CN' if lang == 'zh' else (lang if lang != 'all' else 'multi'),
            'downloads': 0,
            'format': 'srt',
            'download_ref': f'https://www.subtitlecat.com/{href.lstrip("/")}',
        })
        if len(out) >= 20:
            break
    return out


def search_online_subtitles(query: str, lang: str = 'zh', opensubtitles_api_key: str = '') -> dict[str, Any]:
    q = (query or '').strip()
    if len(q) < 2:
        raise ValueError('请输入至少 2 个字符的片名或番号')
    items: list[dict[str, Any]] = []
    errors: list[str] = []
    if opensubtitles_api_key.strip():
        try:
            items.extend(_search_opensubtitles(q, lang, opensubtitles_api_key))
        except Exception as exc:
            errors.append(f'OpenSubtitles: {exc}')
    try:
        items.extend(_search_subtitlecat(q, lang))
    except Exception as exc:
        errors.append(f'SubtitleCat: {exc}')
    return {'items': items, 'errors': errors}


def _extract_subtitle_bytes(raw: bytes, fallback_name: str) -> tuple[str, bytes]:
    if raw[:4] == b'PK\x03\x04':
        with zipfile.ZipFile(io.BytesIO(raw)) as zf:
            for info in zf.infolist():
                if info.is_dir():
                    continue
                ext = Path(info.filename).suffix.lower()
                if ext in {'.srt', '.ass', '.ssa', '.vtt'}:
                    return Path(info.filename).name, zf.read(info)
        raise RuntimeError('下载的压缩包中未找到支持的字幕文件（.srt/.ass/.vtt）')
    return fallback_name, raw


def download_online_subtitle(
    provider: str,
    download_ref: str,
    title: str,
    lang: str,
    target_dir: Path,
    opensubtitles_api_key: str = '',
) -> dict[str, Any]:
    prov = (provider or '').strip().lower()
    raw_bytes = b''
    filename = ''

    if prov == 'opensubtitles':
        if not opensubtitles_api_key.strip():
            raise ValueError('下载 OpenSubtitles 字幕需要填写 OpenSubtitles API Key')
        data = _http_post_json(
            'https://api.opensubtitles.com/api/v1/download',
            {'file_id': int(download_ref)},
            headers={'Api-Key': opensubtitles_api_key.strip()},
            timeout=20,
        )
        link = str(data.get('link') or '').strip()
        if not link:
            raise RuntimeError('OpenSubtitles 未返回下载链接（可能超出每日限额）')
        filename = str(data.get('file_name') or f'{title}.srt')
        _, raw_bytes, _ = _http_get(link, timeout=25)
    elif prov == 'subtitlecat':
        if not download_ref.startswith('https://www.subtitlecat.com/subs/'):
            raise ValueError('无效的 SubtitleCat 字幕链接')
        _, page_raw, _ = _http_get(download_ref, timeout=15)
        page = page_raw.decode('utf-8', errors='replace')
        wanted_codes = ['zh-CN', 'zh-TW', 'zh', 'ja', 'en'] if lang in {'zh', 'all'} else [lang, 'en', 'zh-CN']
        dl_href = ''
        for code in wanted_codes:
            m = re.search(rf'href="(/subs[^"]*-{re.escape(code)}\.srt)"', page, re.I)
            if m:
                dl_href = m.group(1)
                break
        if not dl_href:
            m = re.search(r'href="(/subs[^"]+\.srt)"', page, re.I)
            if m:
                dl_href = m.group(1)
        if not dl_href:
            raise RuntimeError('未在该字幕页面找到可下载的 .srt 链接')
        dl_url = 'https://www.subtitlecat.com' + dl_href
        _, raw_bytes, _ = _http_get(dl_url, timeout=25)
        filename = Path(urllib.parse.unquote(dl_href)).name or f'{title}.srt'
    else:
        raise ValueError(f'不支持的在线字幕源：{provider}')

    if not raw_bytes or len(raw_bytes) > 16 * 1024 * 1024:
        raise RuntimeError('下载的字幕文件为空或体积过大')

    extracted_name, final_bytes = _extract_subtitle_bytes(raw_bytes, filename or f'{title}.srt')
    suffix = Path(extracted_name).suffix.lower()
    if suffix not in {'.srt', '.ass', '.ssa', '.vtt'}:
        suffix = '.srt'
    stem = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', '_', Path(extracted_name).stem or title or 'online_sub').strip(' .')[:140] or 'online_sub'
    safe_name = f'{stem}.online{suffix}'
    target_dir.mkdir(parents=True, exist_ok=True)
    out_path = target_dir / safe_name
    out_path.write_bytes(final_bytes)
    return {'ok': True, 'name': safe_name, 'path': str(out_path), 'bytes': len(final_bytes)}
