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


def curate_theme_playlist(
    prompt: str,
    candidates: list[dict[str, Any]],
    llama_url: str,
    llama_model: str = '',
    llama_api_key: str = '',
    limit: int = 10,
) -> dict[str, Any]:
    if not candidates:
        raise ValueError('当前片库没有可供策展的影片')
    safe_limit = max(3, min(20, int(limit)))
    lines: list[str] = []
    valid_ids: set[int] = set()
    for c in candidates[:120]:
        mid = int(c['id'])
        valid_ids.add(mid)
        meta = [
            f"ID:{mid}",
            str(c.get('title') or '')[:60],
            str(c.get('res') or ''),
            f"{int(c.get('duration_min') or 0)}m" if c.get('duration_min') else '',
            f"★{c['rating']}" if c.get('rating') else '',
            '已看' if c.get('watched') else '未看',
            '♥' if c.get('favorite') else '',
            ','.join(c.get('tags') or [])[:60],
            ','.join(c.get('actors') or [])[:40],
        ]
        lines.append(' | '.join([x for x in meta if x]))
    system_prompt = (
        '你是 AVHub 私人影院的资深策展师。根据用户的主题或心情，从候选片单中精选最契合的影片，'
        '仅输出严格 JSON 对象，格式如下（不要输出多余解释）：\n'
        '{"playlist_name":"简短有氛围的片单名","summary":"一句话片单导语","picks":[{"id":123,"reason":"20字以内推荐理由"}]}'
    )
    user_prompt = f'用户需求：{prompt.strip()[:300]}\n期望数量：最多 {safe_limit} 部\n\n候选片库：\n' + '\n'.join(lines)
    raw = _call_llama_chat(system_prompt, user_prompt, llama_url, llama_model, llama_api_key, max_tokens=1100)
    cleaned = re.sub(r'^```(?:json)?\s*|\s*```$', '', raw.strip(), flags=re.I)
    m = re.search(r'\{[\s\S]*\}', cleaned)
    if not m:
        raise RuntimeError('大模型未返回有效的 JSON 片单结果')
    parsed = json.loads(m.group(0))
    picks_out: list[dict[str, Any]] = []
    seen: set[int] = set()
    for p in (parsed.get('picks') or []):
        if not isinstance(p, dict):
            continue
        try:
            pid = int(p.get('id'))
        except (TypeError, ValueError):
            continue
        if pid in valid_ids and pid not in seen:
            seen.add(pid)
            picks_out.append({'id': pid, 'reason': str(p.get('reason') or '').strip()[:80]})
            if len(picks_out) >= safe_limit:
                break
    return {
        'playlist_name': str(parsed.get('playlist_name') or f'AI 策展 · {prompt.strip()[:16]}').strip()[:80],
        'summary': str(parsed.get('summary') or '').strip()[:240],
        'picks': picks_out,
    }


def generate_viewing_report(
    stats_summary: str,
    recent_titles: list[str],
    llama_url: str,
    llama_model: str = '',
    llama_api_key: str = '',
) -> dict[str, Any]:
    system_prompt = (
        '你是 AVHub 私人影院的影评编辑。请根据用户的本地观影统计与近期看过影片，'
        '撰写一份温暖、克制、有电影杂志质感的「私人观影月报」（300-500 字中文，分 3-4 个小段落，'
        '包含观影风格画像、近期亮点回顾与下月观影建议，不要编造未提供的影片名）。'
    )
    user_prompt = f'观影统计摘要：\n{stats_summary}\n\n近期看过影片：\n' + ('\n'.join(f'- {t}' for t in recent_titles[:25]) or '暂无')
    report = _call_llama_chat(system_prompt, user_prompt, llama_url, llama_model, llama_api_key, max_tokens=900)
    return {'report': report.strip()}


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


def parse_natural_query_with_llama(
    natural_query: str,
    llama_url: str,
    llama_model: str = '',
    llama_api_key: str = '',
    available_genres: list[str] | None = None,
) -> dict[str, Any]:
    q = (natural_query or '').strip()
    if not q:
        raise ValueError('请输入自然语言找片描述')
    genres_hint = '、'.join(g.strip() for g in (available_genres or [])[:40] if g and g.strip())
    sys_p = (
        '你是私人本地影库搜索条件解析器。把用户的中文或英文自然语言找片描述解析为严格 JSON 对象，只输出 JSON，不要 Markdown 代码块或任何解释。\n'
        '可用字段（未提及的留空字符串 ""）：\n'
        '- category: "" | "all" | "favorites" | "jav" | "movies" | "series"\n'
        '- query: 剩余关键词（如片名/番号，已被下面结构化字段吸收的词不要重复放入）\n'
        '- resolution: "" | "8K" | "4K" | "2K" | "1080P" | "720P"\n'
        '- watch: "" | "unwatched" | "watched"\n'
        '- subtitles: "" | "zh" | "yes" | "no" | "foreign"\n'
        '- ratingFilter: "" | "5" | "4+" | "3+" | "unrated"\n'
        '- hdrOnly: "" | "yes"\n'
        '- durationBand: "" | "short" | "medium" | "long"\n'
        '- genre: 题材或标签词\n'
        '- actor: 演员姓名\n'
        '- maker: 片商名\n'
        '- date: "" 或 "YYYY-MM-DD"（如"2024年后"→"2024-01-01"）\n'
        '- summary: 简短中文说明本次解析出的筛选意图（不超过 40 字）'
    )
    usr_p = f'用户找片描述：{q[:300]}' + (f'\n库内常见标签参考：{genres_hint}' if genres_hint else '')
    raw = _call_llama_chat(sys_p, usr_p, llama_url, llama_model, llama_api_key, max_tokens=320)
    m = re.search(r'\{[\s\S]*\}', raw)
    if not m:
        raise RuntimeError('本地大模型未返回可解析的筛选 JSON')
    try:
        parsed = json.loads(m.group(0))
    except Exception as exc:
        raise RuntimeError('本地大模型返回的筛选条件格式无效') from exc
    if not isinstance(parsed, dict):
        raise RuntimeError('本地大模型返回的筛选条件格式无效')

    def pick(key: str, allowed: set[str]) -> str:
        val = str(parsed.get(key) or '').strip()
        return val if val in allowed else ''

    date_val = str(parsed.get('date') or '').strip()
    if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', date_val):
        date_val = ''
    return {
        'category': pick('category', {'all', 'favorites', 'jav', 'movies', 'series'}) or 'all',
        'query': str(parsed.get('query') or '').strip()[:80],
        'resolution': pick('resolution', {'8K', '4K', '2K', '1080P', '720P'}),
        'watch': pick('watch', {'unwatched', 'watched'}),
        'subtitles': pick('subtitles', {'zh', 'yes', 'no', 'foreign'}),
        'ratingFilter': pick('ratingFilter', {'5', '4+', '3+', 'unrated'}),
        'hdrOnly': pick('hdrOnly', {'yes'}),
        'durationBand': pick('durationBand', {'short', 'medium', 'long'}),
        'genre': str(parsed.get('genre') or '').strip()[:40],
        'actor': str(parsed.get('actor') or '').strip()[:60],
        'maker': str(parsed.get('maker') or '').strip()[:60],
        'date': date_val,
        'summary': str(parsed.get('summary') or q).strip()[:80],
    }
