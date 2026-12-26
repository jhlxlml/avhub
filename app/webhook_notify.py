from __future__ import annotations

import json
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any


def _validate_url(raw: str) -> str:
    url = (raw or '').strip()
    if not url:
        raise ValueError('请先填写 Webhook 推送地址')
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme not in {'http', 'https'} or not parsed.netloc:
        raise ValueError('推送地址必须以 http:// 或 https:// 开头')
    return url


def send_webhook(provider: str, url: str, title: str, body: str, event: str = 'notice') -> dict[str, Any]:
    target = _validate_url(url)
    kind = (provider or 'generic').strip().lower()
    clean_title = (title or 'AVHub 通知').strip()[:120]
    clean_body = (body or '').strip()[:1000]
    headers = {'User-Agent': 'AVHub-Desktop/Webhook', 'Content-Type': 'application/json; charset=utf-8'}

    if kind == 'bark':
        payload: dict[str, Any] = {'title': clean_title, 'body': clean_body, 'group': 'AVHub'}
    elif kind == 'feishu':
        payload = {
            'msg_type': 'text',
            'content': {'text': f'{clean_title}\n{clean_body}'.strip()},
        }
    elif kind == 'wecom':
        payload = {
            'msgtype': 'text',
            'text': {'content': f'{clean_title}\n{clean_body}'.strip()},
        }
    else:
        payload = {
            'source': 'AVHub',
            'event': event,
            'title': clean_title,
            'body': clean_body,
            'timestamp': int(time.time()),
        }

    data = json.dumps(payload, ensure_ascii=False).encode('utf-8')
    req = urllib.request.Request(target, data=data, method='POST', headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            return {'ok': True, 'status': resp.status}
    except urllib.error.HTTPError as exc:
        raise RuntimeError(f'Webhook 推送失败（HTTP {exc.code}）') from exc
    except Exception as exc:
        raise RuntimeError(f'Webhook 推送失败：{exc}') from exc
