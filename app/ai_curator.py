"""Local llama.cpp / OpenAI-compatible AI library curator (overview translation, tag suggestions, note summaries)."""
from __future__ import annotations

import json
import re
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

from .ai_subtitles import _strip_think_tags, normalize_openai_endpoint, parse_subtitle_file


def _call_llama_chat(
    system_prompt: str,
    user_prompt: str,
    llama_url: str,
    llama_model: str = '',
    llama_api_key: str = '',
    max_tokens: int = 768,
) -> str:
    endpoint = normalize_openai_endpoint(llama_url)
    base_payload: dict[str, Any] = {
        'messages': [
            {'role': 'system', 'content': system_prompt},
            {'role': 'user', 'content': user_prompt},
        ],
        'temperature': 0.3,
        'max_tokens': max(128, min(1536, int(max_tokens))),
        'stream': False,
    }
    if llama_model.strip():
        base_payload['model'] = llama_model.strip()
    payload: dict[str, Any] = {
        **base_payload,
        'frequency_penalty': 0.15,
        'chat_template_kwargs': {'enable_thinking': False},
        'reasoning_budget': 0,
    }
    headers = {'Content-Type': 'application/json'}
    if llama_api_key.strip():
        headers['Authorization'] = f'Bearer {llama_api_key.strip()}'

    def _post(body_obj: dict[str, Any]) -> Any:
        req = urllib.request.Request(endpoint, data=json.dumps(body_obj).encode('utf-8'), headers=headers, method='POST')
        with urllib.request.urlopen(req, timeout=90) as resp:
            return json.loads(resp.read().decode('utf-8', errors='replace'))

    try:
        data = _post(payload)
    except urllib.error.HTTPError as exc:
        if exc.code in {400, 422}:
            data = _post(base_payload)
        else:
            raise
    choices = data.get('choices') if isinstance(data, dict) else None
    if not isinstance(choices, list) or not choices:
        raise RuntimeError('本地大模型未返回有效内容')
    return _strip_think_tags(str(choices[0].get('message', {}).get('content', '') or ''))


def _sample_media_subtitles(data_dir: Path, media_id: int, max_lines: int = 45) -> str:
    sub_dir = data_dir / 'subtitles' / str(media_id)
    if not sub_dir.is_dir():
        return ''
    files = sorted(
        (f for f in sub_dir.iterdir() if f.is_file() and f.suffix.lower() in {'.srt', '.ass', '.ssa', '.vtt'}),
        key=lambda f: (0 if 'zh-cn' in f.name.lower() or 'bilingual' in f.name.lower() else 1, -f.stat().st_mtime),
    )
    if not files:
        return ''
    try:
        entries = parse_subtitle_file(files[0])
    except Exception:
        return ''
    if not entries:
        return ''
    step = max(1, len(entries) // max_lines)
    sampled = [entries[i][1].replace('\n', ' ').strip() for i in range(0, len(entries), step)][:max_lines]
    return '\n'.join(s for s in sampled if s)[:2400]


def curate_media_with_llama(
    action: str,
    title: str,
    overview: str,
    actors: list[str],
    existing_tags: list[str],
    data_dir: Path,
    media_id: int,
    llama_url: str,
    llama_model: str = '',
    llama_api_key: str = '',
) -> dict[str, Any]:
    actors_str = '、'.join(a.strip() for a in actors if a and a.strip())[:240]
    tags_str = '、'.join(t.strip() for t in existing_tags if t and t.strip())[:240]
    if action == 'translate_overview':
        src = (overview or '').strip()
        if not src:
            raise ValueError('当前作品暂无可翻译或润色的简介')
        sys_p = '你是专业影视资料编辑。将以下作品简介自然、流畅地翻译并润色为简体中文。直接输出中文简介正文，不要添加标题、引号或多余解释。'
        usr_p = f'片名：{title}\n' + (f'演职员：{actors_str}\n' if actors_str else '') + f'原始简介：\n{src[:2000]}'
        result = _call_llama_chat(sys_p, usr_p, llama_url, llama_model, llama_api_key, max_tokens=900)
        if not result:
            raise RuntimeError('未生成有效中文简介')
        return {'action': action, 'overview': result.strip()[:3000]}

    if action == 'suggest_tags':
        sub_excerpt = _sample_media_subtitles(data_dir, media_id, max_lines=30)
        sys_p = (
            '你是私人影库整理助手。根据影片信息推荐 4 到 6 个简洁精准的中文分类标签（每个标签 2–8 个字，如题材、氛围、风格、场景）。'
            '仅输出用中文逗号或换行分隔的标签词，不要输出序号、# 号、解释或已有标签。'
        )
        parts = [f'片名：{title}']
        if actors_str:
            parts.append(f'演职员：{actors_str}')
        if overview.strip():
            parts.append(f'简介：{overview.strip()[:800]}')
        if tags_str:
            parts.append(f'已有标签（请避免重复）：{tags_str}')
        if sub_excerpt:
            parts.append(f'字幕节选：\n{sub_excerpt[:1200]}')
        raw = _call_llama_chat(sys_p, '\n'.join(parts), llama_url, llama_model, llama_api_key, max_tokens=256)
        existing_low = {t.strip().lower() for t in existing_tags if t}
        out_tags: list[str] = []
        seen: set[str] = set()
        for tok in re.split(r'[,，、\n;/|]+', raw):
            clean = re.sub(r'^[\d.\-*•#\s]+', '', tok).strip(' 「」"\'()（）')
            if not clean or len(clean) > 20:
                continue
            low = clean.lower()
            if low in existing_low or low in seen:
                continue
            seen.add(low)
            out_tags.append(clean)
            if len(out_tags) >= 8:
                break
        return {'action': action, 'tags': out_tags}

    if action == 'summarize_note':
        sub_excerpt = _sample_media_subtitles(data_dir, media_id, max_lines=45)
        if not overview.strip() and not sub_excerpt:
            raise ValueError('当前作品尚无简介或已生成字幕，无法提炼看点摘要')
        sys_p = (
            '你是私人影库观影笔记助手。根据影片资料与字幕节选，用简体中文写一段简明精炼的观影看点摘要（120–220 字，可分 2–3 个要点或自然段落）。'
            '直接输出纯文本正文，不要使用 Markdown 星号（**）或井号（#）标题，也不要套话。'
        )
        parts = [f'片名：{title}']
        if actors_str:
            parts.append(f'演职员：{actors_str}')
        if overview.strip():
            parts.append(f'简介：{overview.strip()[:1000]}')
        if sub_excerpt:
            parts.append(f'字幕节选：\n{sub_excerpt[:1800]}')
        summary = _call_llama_chat(sys_p, '\n'.join(parts), llama_url, llama_model, llama_api_key, max_tokens=512)
        if not summary:
            raise RuntimeError('未生成有效看点摘要')
        cleaned_lines = [re.sub(r'^#{1,4}\s+', '', ln).replace('**', '') for ln in summary.strip().splitlines()]
        cleaned = '\n'.join(cleaned_lines).strip()
        return {'action': action, 'summary': cleaned[:2000]}

    raise ValueError('不支持的 AI 整理操作')
