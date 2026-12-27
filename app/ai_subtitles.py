"""Offline AI subtitle generation via local Whisper / faster-whisper engines.

Supports:
- Standalone Faster-Whisper-XXL (including PotPlayer's Engine/Model directories)
- whisper.cpp CLI + GGML .bin models (including PotPlayer's Model directory)
- Python faster-whisper (can also load PotPlayer's CTranslate2 model folders locally)
- OpenAI Whisper CLI

Strictly read-only on original media files: extracts audio into an
application-owned temporary directory, writes the generated .srt into
DATA/subtitles/<media_id>/, and removes the temporary audio file on exit.
"""
from __future__ import annotations

import hashlib
import importlib.util
import json
import os
import queue
import re
import shutil
import subprocess
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
import zipfile
from pathlib import Path
from typing import Any, Callable

ALLOWED_LANGUAGES = {'auto', 'ja', 'en', 'zh', 'ko'}
ALLOWED_MODELS = {'tiny', 'base', 'small', 'medium', 'large-v3'}
ALLOWED_TRANSLATE_PROVIDERS = {'none', 'llama_cpp', 'google'}
ALLOWED_TARGET_LANGS = {'zh-CN', 'zh-TW', 'en', 'ja'}
_TARGET_LANG_NAMES = {'zh-CN': '简体中文', 'zh-TW': '繁體中文', 'en': 'English', 'ja': '日本語'}

_ENGINE_EXE_MAP = {
    'faster-whisper-xxl.exe': ('faster-whisper-xxl', 'Faster-Whisper-XXL (独立引擎)'),
    'whisper-faster.exe': ('faster-whisper-xxl', 'Faster-Whisper (独立引擎)'),
    'faster-whisper-xxl': ('faster-whisper-xxl', 'Faster-Whisper-XXL (独立引擎)'),
    'whisper-cli.exe': ('whisper-cpp', 'whisper.cpp CLI'),
    'whisper-cpp.exe': ('whisper-cpp', 'whisper.cpp CLI'),
    'whisper-cli': ('whisper-cpp', 'whisper.cpp CLI'),
}


def format_srt_time(seconds: float) -> str:
    ms_total = max(0, int(round(seconds * 1000)))
    h, rem = divmod(ms_total, 3_600_000)
    m, rem = divmod(rem, 60_000)
    s, ms = divmod(rem, 1000)
    return f'{h:02d}:{m:02d}:{s:02d},{ms:03d}'


def srt_time_to_seconds(ts: str) -> float:
    m = re.match(r'^(\d+):(\d{2}):(\d{2})[.,](\d{1,3})$', ts.strip())
    if not m:
        return 0.0
    ms = int(m.group(4).ljust(3, '0')[:3])
    return int(m.group(1)) * 3600 + int(m.group(2)) * 60 + int(m.group(3)) + ms / 1000.0


def parse_timecode_bounds(tc: str) -> tuple[float, float]:
    if '-->' not in tc:
        return 0.0, 0.0
    left, right = tc.split('-->', 1)
    return srt_time_to_seconds(left), srt_time_to_seconds(right)


def shift_srt_timecode(tc: str, offset_ms: int) -> str:
    if not offset_ms or '-->' not in tc:
        return tc
    start, end = parse_timecode_bounds(tc)
    delta = offset_ms / 1000.0
    new_start = max(0.0, start + delta)
    new_end = max(new_start + 0.05, end + delta)
    return f'{format_srt_time(new_start)} --> {format_srt_time(new_end)}'


def parse_srt(content: str) -> list[tuple[str, str]]:
    blocks = re.split(r'\r?\n\s*\r?\n', content.strip())
    entries: list[tuple[str, str]] = []
    for block in blocks:
        lines = [ln.strip() for ln in block.splitlines() if ln.strip()]
        if len(lines) < 2:
            continue
        tc_idx = 1 if '-->' in lines[1] else (0 if '-->' in lines[0] else -1)
        if tc_idx < 0 or tc_idx + 1 >= len(lines):
            continue
        timecode = lines[tc_idx]
        text = '\n'.join(lines[tc_idx + 1:]).strip()
        if text:
            entries.append((timecode, text))
    return entries


def _norm_vtt_ts(raw: str) -> str:
    part = raw.strip().split()[0].replace('.', ',')
    if part.count(':') == 1:
        part = '00:' + part
    return part


def _ass_ts_to_srt(raw: str) -> str:
    m = re.match(r'^(\d+):(\d{2}):(\d{2})[.,](\d{1,3})$', raw.strip())
    if not m:
        return '00:00:00,000'
    ms = m.group(4).ljust(3, '0')[:3]
    return f'{int(m.group(1)):02d}:{m.group(2)}:{m.group(3)},{ms}'


def parse_subtitle_file(path: Path) -> list[tuple[str, str]]:
    raw = path.read_text(encoding='utf-8-sig', errors='replace')
    suffix = path.suffix.lower()
    if suffix == '.srt':
        return parse_srt(raw)
    if suffix == '.vtt':
        body = re.sub(r'^WEBVTT[^\n]*\n+', '', raw.strip(), flags=re.I)
        entries: list[tuple[str, str]] = []
        for block in re.split(r'\r?\n\s*\r?\n', body):
            lines = [ln.strip() for ln in block.splitlines() if ln.strip()]
            tc_idx = next((i for i, ln in enumerate(lines) if '-->' in ln), -1)
            if tc_idx < 0 or tc_idx + 1 >= len(lines):
                continue
            left, right = lines[tc_idx].split('-->', 1)
            tc = f'{_norm_vtt_ts(left)} --> {_norm_vtt_ts(right)}'
            txt = re.sub(r'<[^>]+>', '', '\n'.join(lines[tc_idx + 1:])).strip()
            if txt:
                entries.append((tc, txt))
        return entries
    if suffix in {'.ass', '.ssa'}:
        entries = []
        for line in raw.splitlines():
            if not line.startswith('Dialogue:'):
                continue
            parts = line[len('Dialogue:'):].split(',', 9)
            if len(parts) < 10:
                continue
            tc = f'{_ass_ts_to_srt(parts[1])} --> {_ass_ts_to_srt(parts[2])}'
            txt = re.sub(r'\{[^}]*\}', '', parts[9]).replace('\\N', '\n').replace('\\n', '\n').strip()
            if txt:
                entries.append((tc, txt))
        return entries
    return parse_srt(raw)


def render_srt(entries: list[tuple[str, str]]) -> str:
    out: list[str] = []
    for idx, (tc, text) in enumerate(entries, 1):
        out.append(f'{idx}\n{tc}\n{text}\n')
    return '\n'.join(out)


def _srt_ts_to_ass(seconds: float) -> str:
    cs_total = max(0, int(round(seconds * 100)))
    h, rem = divmod(cs_total, 360_000)
    m, rem = divmod(rem, 6_000)
    s, cs = divmod(rem, 100)
    return f'{h}:{m:02d}:{s:02d}.{cs:02d}'


def _escape_ass_text(text: str) -> str:
    return text.replace('{', '（').replace('}', '）').replace('\r\n', '\n').replace('\r', '\n').replace('\n', '\\N').strip()


_CURRENT_ASS_STYLE: dict[str, Any] = {}


def set_bilingual_ass_style(style: dict[str, Any] | None) -> None:
    global _CURRENT_ASS_STYLE
    _CURRENT_ASS_STYLE = dict(style) if isinstance(style, dict) else {}


def _hex_to_ass_bgr(hex_color: str, fallback: str = '&H00FFFFFF') -> str:
    m = re.fullmatch(r'#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})', (hex_color or '').strip())
    if not m:
        return fallback
    r, g, b = m.group(1).upper(), m.group(2).upper(), m.group(3).upper()
    return f'&H00{b}{g}{r}'


def render_bilingual_ass(entries: list[tuple[str, str, str]], style: dict[str, Any] | None = None) -> str:
    st = style if isinstance(style, dict) else {}
    raw_size = int(st.get('size') or 30)
    scale = max(0.75, min(1.35, raw_size / 30.0))
    primary_size = max(40, min(78, int(round(56 * scale))))
    secondary_size = max(26, min(52, int(round(36 * scale))))
    primary_color = _hex_to_ass_bgr(str(st.get('color') or '#ffffff'), '&H00FFFFFF')
    margin_v = max(20, min(100, int(st.get('margin_v') or 42)))
    header = (
        '[Script Info]\n'
        'Title: AVHub Bilingual Subtitles\n'
        'ScriptType: v4.00+\n'
        'PlayResX: 1920\n'
        'PlayResY: 1080\n'
        'WrapStyle: 0\n'
        'ScaledBorderAndShadow: yes\n\n'
        '[V4+ Styles]\n'
        'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, '
        'Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, '
        'Alignment, MarginL, MarginR, MarginV, Encoding\n'
        f'Style: Primary,Microsoft YaHei UI,{primary_size},{primary_color},&H000000FF,&H0014181C,&H64000000,-1,0,0,0,100,100,0,0,1,2.4,1.2,2,48,48,{margin_v},1\n'
        f'Style: Secondary,Microsoft YaHei UI,{secondary_size},&H00CFD6D3,&H000000FF,&H0014181C,&H64000000,0,0,0,0,100,100,0,0,1,1.8,0.8,2,48,48,{margin_v},1\n\n'
        '[Events]\n'
        'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n'
    )
    lines: list[str] = [header]
    for tc, primary, secondary in entries:
        start_s, end_s = parse_timecode_bounds(tc)
        p_txt = _escape_ass_text(primary)
        s_txt = _escape_ass_text(secondary)
        if not p_txt and not s_txt:
            continue
        if s_txt and s_txt.lower() != p_txt.lower():
            body = f'{p_txt}\\N{{\\rSecondary}}{s_txt}'
        else:
            body = p_txt or s_txt
        lines.append(f'Dialogue: 0,{_srt_ts_to_ass(start_s)},{_srt_ts_to_ass(end_s)},Primary,,0,0,0,,{body}\n')
    return ''.join(lines)


_HALLUCINATION_EXACT = {
    'ご視聴ありがとうございました',
    'ご覧いただきありがとうございました',
    'ご視聴ありがとうございます',
    'チャンネル登録よろしくお願いします',
    'チャンネル登録お願いします',
    '高評価よろしくお願いします',
    '次の動画でお会いしましょう',
    '最後までご視聴ありがとうございました',
    'thank you for watching',
    'thanks for watching',
    'please subscribe',
    'like and subscribe',
    'amara.org',
    '시청해주셔서 감사합니다',
    '구독과 좋아요',
    '感谢观看',
    '谢谢观看',
    '请订阅',
}
_HALLUCINATION_CONTAINS = (
    '字幕作成',
    '字幕提供',
    '字幕制作',
    '字幕由',
    '优优独播剧场',
    'subtitles by',
    'captions by',
    'mbc 뉴스',
    'sbs 뉴스',
    'kbs 뉴스',
    'amara.org',
)
_PUNCT_ONLY_RE = re.compile(r'^[\s\W_♪♫★☆※・…~～\-—=+|/\\]+$')


def _norm_hallucination(text: str) -> str:
    s = re.sub(r'\s+', ' ', text).strip().lower()
    return s.strip(' 。、.!?,，…~～♪♫[]()【】「」"\'·-')


def clean_srt_entries(entries: list[tuple[str, str]]) -> list[tuple[str, str]]:
    cleaned: list[tuple[str, str]] = []
    last_norm = ''
    repeat_run = 0
    for tc, text in entries:
        raw = text.strip()
        if not raw or _PUNCT_ONLY_RE.match(raw):
            continue
        norm = _norm_hallucination(raw)
        if not norm:
            continue
        if norm in _HALLUCINATION_EXACT or any(k in norm for k in _HALLUCINATION_CONTAINS):
            continue
        if norm == last_norm:
            repeat_run += 1
            if repeat_run >= 2:
                continue
        else:
            last_norm = norm
            repeat_run = 0
        cleaned.append((tc, raw))
    return cleaned


def normalize_openai_endpoint(raw_url: str) -> str:
    u = (raw_url or '').strip().rstrip('/')
    if not u:
        u = 'http://127.0.0.1:8080'
    parsed = urllib.parse.urlparse(u)
    if parsed.scheme not in {'http', 'https'} or not parsed.netloc:
        raise ValueError('本地大模型 API 地址无效，需以 http:// 或 https:// 开头')
    if u.endswith('/chat/completions'):
        return u
    if u.endswith('/v1'):
        return f'{u}/chat/completions'
    return f'{u}/v1/chat/completions'


def _strip_think_tags(text: str) -> str:
    cleaned = re.sub(r'<think>[\s\S]*?</think>', '', text, flags=re.I)
    cleaned = re.sub(r'<think>[\s\S]*$', '', cleaned, flags=re.I)
    return cleaned.strip()


def _translate_batch_llama_cpp(
    texts: list[str],
    target_lang: str,
    llama_url: str,
    llama_model: str,
    llama_api_key: str,
    context_title: str = '',
    context_actors: list[str] | None = None,
    custom_prompt: str = '',
    prev_context: list[tuple[str, str]] | None = None,
) -> list[str]:
    endpoint = normalize_openai_endpoint(llama_url)
    lang_name = _TARGET_LANG_NAMES.get(target_lang, '简体中文')
    numbered = '\n'.join(f'[{i + 1}] {t.replace(chr(10), " ")}' for i, t in enumerate(texts))
    sys_parts = [
        f'你是专业影视字幕翻译。将以下带编号的字幕逐条自然准确地翻译为{lang_name}。',
        '严格保持编号格式 `[序号] 译文`，逐条对应，不要合并、不要漏译、不要输出任何解释或多余文字。',
    ]
    ctx_bits: list[str] = []
    if context_title.strip():
        ctx_bits.append(f'片名：{context_title.strip()[:120]}')
    actors_clean = [a.strip() for a in (context_actors or []) if isinstance(a, str) and a.strip()][:8]
    if actors_clean:
        ctx_bits.append(f'演职员：{"、".join(actors_clean)}')
    if ctx_bits:
        sys_parts.append('影片背景信息（仅供理解语境与人名参考，无需翻译）：' + '；'.join(ctx_bits) + '。')
    if custom_prompt.strip():
        sys_parts.append(f'用户补充术语/风格要求：{custom_prompt.strip()[:1500]}')
    system_prompt = ''.join(sys_parts)
    if prev_context:
        prev_lines = '\n'.join(
            f'原文：{src.replace(chr(10), " ")} -> 译文：{tr.replace(chr(10), " ")}'
            for src, tr in prev_context[-2:]
        )
        user_content = (
            f'以下为前文已翻译的最后几句（仅供参考语气与称呼一致性，请勿重复输出）：\n{prev_lines}\n\n'
            f'请翻译以下带编号的字幕：\n{numbered}'
        )
    else:
        user_content = numbered
    est_tokens = max(512, min(2048, sum(len(t) for t in texts) * 4 + 384))
    base_payload: dict[str, Any] = {
        'messages': [
            {'role': 'system', 'content': system_prompt},
            {'role': 'user', 'content': user_content},
        ],
        'temperature': 0.2,
        'max_tokens': est_tokens,
        'stream': False,
    }
    if llama_model.strip():
        base_payload['model'] = llama_model.strip()
    payload: dict[str, Any] = {
        **base_payload,
        'frequency_penalty': 0.2,
        'chat_template_kwargs': {'enable_thinking': False},
        'reasoning_budget': 0,
    }
    headers = {'Content-Type': 'application/json'}
    if llama_api_key.strip():
        headers['Authorization'] = f'Bearer {llama_api_key.strip()}'

    def _post(body_obj: dict[str, Any]) -> Any:
        req = urllib.request.Request(endpoint, data=json.dumps(body_obj).encode('utf-8'), headers=headers, method='POST')
        with urllib.request.urlopen(req, timeout=120) as resp:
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
        raise RuntimeError('大模型未返回有效翻译结果')
    content = _strip_think_tags(str(choices[0].get('message', {}).get('content', '') or ''))
    mapped: dict[int, str] = {}
    for line in content.splitlines():
        m = re.match(r'^\[(\d+)\]\s*(.+)$', line.strip())
        if m:
            idx = int(m.group(1))
            if 1 <= idx <= len(texts):
                mapped[idx] = m.group(2).strip()
    if len(mapped) == len(texts):
        return [mapped[i + 1] for i in range(len(texts))]
    plain_lines = [ln.strip() for ln in content.splitlines() if ln.strip()]
    if len(plain_lines) == len(texts):
        return [re.sub(r'^\[\d+\]\s*', '', ln) for ln in plain_lines]
    return [mapped.get(i + 1, texts[i]) for i in range(len(texts))]


def _translate_batch_google(texts: list[str], target_lang: str) -> list[str]:
    sep = '\n<<<AVHUB_SEP>>>\n'
    joined = sep.join(t.replace('\n', ' ') for t in texts)
    query = urllib.parse.urlencode({'client': 'gtx', 'sl': 'auto', 'tl': target_lang, 'dt': 't', 'q': joined})
    url = f'https://translate.googleapis.com/translate_a/single?{query}'
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(req, timeout=25) as resp:
        parsed = json.loads(resp.read().decode('utf-8', errors='replace'))
    if not isinstance(parsed, list) or not parsed or not isinstance(parsed[0], list):
        raise RuntimeError('Google 翻译返回格式异常')
    full = ''.join(str(seg[0]) for seg in parsed[0] if isinstance(seg, list) and seg and seg[0])
    parts = [p.strip() for p in re.split(r'\s*<<<\s*AVHUB_SEP\s*>>>\s*', full)]
    if len(parts) == len(texts):
        return parts
    # Fallback: translate individually if separator was altered
    out: list[str] = []
    for t in texts:
        q1 = urllib.parse.urlencode({'client': 'gtx', 'sl': 'auto', 'tl': target_lang, 'dt': 't', 'q': t})
        r1 = urllib.request.Request(f'https://translate.googleapis.com/translate_a/single?{q1}', headers={'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(r1, timeout=15) as resp1:
            p1 = json.loads(resp1.read().decode('utf-8', errors='replace'))
        out.append(''.join(str(seg[0]) for seg in p1[0] if isinstance(seg, list) and seg and seg[0]).strip() or t)
    return out


def test_translation_provider(provider: str, llama_url: str = '', llama_model: str = '', llama_api_key: str = '') -> dict[str, Any]:
    if provider == 'llama_cpp':
        translated = _translate_batch_llama_cpp(['Hello, world!'], 'zh-CN', llama_url, llama_model, llama_api_key)
        return {'ok': True, 'sample': translated[0], 'endpoint': normalize_openai_endpoint(llama_url)}
    if provider == 'google':
        translated = _translate_batch_google(['Hello, world!'], 'zh-CN')
        return {'ok': True, 'sample': translated[0]}
    raise ValueError('不支持的翻译服务')


def _checkpoint_file(tmp_dir: Path, dst_srt: Path) -> Path:
    key = hashlib.sha1(str(dst_srt.resolve()).lower().encode('utf-8')).hexdigest()[:16]
    return tmp_dir / f'ckpt_{key}.json'


def _friendly_translate_error(exc: Exception, prov_label: str) -> str:
    low = str(exc).lower()
    if '10061' in low or 'connection refused' in low or 'actively refused' in low or 'urlopen error' in low:
        return f'无法连接 {prov_label} 服务（请先启动本地大模型 API 或检查地址端口），已保留进度，可点击「继续翻译」断点续译'
    if 'timed out' in low or 'timeout' in low:
        return f'{prov_label} 响应超时（已自动限制最大输出并关闭思考链），已保留进度，可点击「继续翻译」断点续译'
    return f'{prov_label} 翻译中断（已保留进度，可点击「继续翻译」断点续译）'


def translate_srt_file(
    src_srt: Path,
    dst_srt: Path,
    provider: str,
    target_lang: str,
    bilingual: bool,
    llama_url: str,
    llama_model: str,
    llama_api_key: str,
    cancel_ev: threading.Event,
    on_progress: Callable[[int, int], None] | None = None,
    mono_dst_srt: Path | None = None,
    context_title: str = '',
    context_actors: list[str] | None = None,
    custom_prompt: str = '',
    checkpoint_path: Path | None = None,
    bilingual_ass: bool = False,
) -> int:
    entries = parse_subtitle_file(src_srt)
    if not entries:
        return 0
    batch_size = 8 if provider == 'llama_cpp' else 18
    result_entries: list[tuple[str, str]] = []
    mono_entries: list[tuple[str, str]] = []
    prev_context: list[tuple[str, str]] = []
    total = len(entries)
    start_idx = 0
    if checkpoint_path and checkpoint_path.is_file():
        try:
            ckpt = json.loads(checkpoint_path.read_text(encoding='utf-8'))
            if (
                isinstance(ckpt, dict)
                and ckpt.get('total') == total
                and isinstance(ckpt.get('mono'), list)
                and isinstance(ckpt.get('result'), list)
                and 0 < len(ckpt['mono']) < total
                and len(ckpt['mono']) == len(ckpt['result'])
            ):
                mono_entries = [(str(a), str(b)) for a, b in ckpt['mono']]
                result_entries = [(str(a), str(b)) for a, b in ckpt['result']]
                start_idx = len(mono_entries)
                prev_context = [
                    (entries[i][1], mono_entries[i][1])
                    for i in range(max(0, start_idx - 2), start_idx)
                ]
                if on_progress:
                    on_progress(start_idx, total)
        except Exception:
            result_entries = []
            mono_entries = []
            prev_context = []
            start_idx = 0

    for start in range(start_idx, total, batch_size):
        if cancel_ev.is_set():
            return len(result_entries)
        chunk = entries[start:start + batch_size]
        src_texts = [t for _, t in chunk]
        if provider == 'llama_cpp':
            trans_texts = _translate_batch_llama_cpp(
                src_texts,
                target_lang,
                llama_url,
                llama_model,
                llama_api_key,
                context_title=context_title,
                context_actors=context_actors,
                custom_prompt=custom_prompt,
                prev_context=prev_context,
            )
        elif provider == 'google':
            trans_texts = _translate_batch_google(src_texts, target_lang)
        else:
            trans_texts = src_texts
        batch_pairs: list[tuple[str, str]] = []
        for (tc, orig), trans in zip(chunk, trans_texts):
            clean_trans = (trans or '').strip()
            mono_text = clean_trans or orig
            mono_entries.append((tc, mono_text))
            batch_pairs.append((orig, mono_text))
            if bilingual and clean_trans and clean_trans.lower() != orig.strip().lower():
                merged = f'{clean_trans}\n{orig}'
            else:
                merged = mono_text
            result_entries.append((tc, merged))
        prev_context = batch_pairs[-2:]
        if checkpoint_path is not None:
            try:
                checkpoint_path.parent.mkdir(parents=True, exist_ok=True)
                tmp_ckpt = checkpoint_path.with_suffix('.tmp')
                tmp_ckpt.write_text(
                    json.dumps({'total': total, 'mono': mono_entries, 'result': result_entries}, ensure_ascii=False),
                    encoding='utf-8',
                )
                os.replace(tmp_ckpt, checkpoint_path)
            except OSError:
                pass
        if on_progress:
            on_progress(min(total, start + len(chunk)), total)

    # Auto-repair pass: if llama.cpp skipped any foreign-language lines, re-translate only those missed lines
    if not cancel_ev.is_set() and provider == 'llama_cpp' and target_lang in {'zh-CN', 'zh-TW'} and len(mono_entries) == len(entries):
        foreign_re = re.compile(r'[\u3040-\u30ff\uac00-\ud7af]|[A-Za-z]{4,}')
        missed_indices = [
            idx for idx, ((_, orig), (_, tr)) in enumerate(zip(entries, mono_entries))
            if orig.strip() and tr.strip().lower() == orig.strip().lower() and foreign_re.search(orig)
        ]
        if 0 < len(missed_indices) <= 24:
            for m_start in range(0, len(missed_indices), 8):
                if cancel_ev.is_set():
                    break
                sub_idxs = missed_indices[m_start:m_start + 8]
                sub_texts = [entries[i][1] for i in sub_idxs]
                try:
                    repaired = _translate_batch_llama_cpp(
                        sub_texts,
                        target_lang,
                        llama_url,
                        llama_model,
                        llama_api_key,
                        context_title=context_title,
                        context_actors=context_actors,
                        custom_prompt=custom_prompt,
                    )
                    for idx_i, rep in zip(sub_idxs, repaired):
                        clean_rep = (rep or '').strip()
                        tc, orig = entries[idx_i]
                        if clean_rep and clean_rep.lower() != orig.strip().lower():
                            mono_entries[idx_i] = (tc, clean_rep)
                            result_entries[idx_i] = (tc, f'{clean_rep}\n{orig}' if bilingual else clean_rep)
                except Exception:
                    break

    if bilingual and bilingual_ass and dst_srt.suffix.lower() == '.ass':
        ass_rows = [(entries[i][0], mono_entries[i][1], entries[i][1]) for i in range(len(entries))]
        dst_srt.write_text(render_bilingual_ass(ass_rows, style=_CURRENT_ASS_STYLE), encoding='utf-8')
    else:
        dst_srt.write_text(render_srt(result_entries), encoding='utf-8')
    if bilingual and mono_dst_srt is not None and mono_dst_srt != dst_srt:
        mono_dst_srt.write_text(render_srt(mono_entries), encoding='utf-8')
    if checkpoint_path is not None:
        checkpoint_path.unlink(missing_ok=True)
    return len(result_entries)


INSTALLABLE_ENGINES: list[dict[str, Any]] = [
    {
        'id': 'whisper-cpp-cuda',
        'name': 'whisper.cpp (NVIDIA CUDA 加速)',
        'desc': '适合 NVIDIA 显卡，识别速度最快（免装 Python）',
        'variant': 'cuda',
        'size_label': '约 60–120 MB',
    },
    {
        'id': 'whisper-cpp-cpu',
        'name': 'whisper.cpp (通用 CPU 版)',
        'desc': '兼容所有 Windows 电脑，无需独显（免装 Python）',
        'variant': 'cpu',
        'size_label': '约 15–30 MB',
    },
]

INSTALLABLE_MODELS: list[dict[str, Any]] = [
    {'id': 'ggml-small', 'filename': 'ggml-small.bin', 'name': 'small', 'size_label': '约 488 MB', 'desc': '轻量快速，适合日常快速出字'},
    {'id': 'ggml-medium', 'filename': 'ggml-medium.bin', 'name': 'medium', 'size_label': '约 1.5 GB', 'desc': '速度与识别准确度均衡'},
    {'id': 'ggml-large-v3-turbo', 'filename': 'ggml-large-v3-turbo.bin', 'name': 'large-v3-turbo', 'size_label': '约 1.6 GB', 'desc': '高精度且极快 · 强烈推荐', 'recommended': True},
    {'id': 'ggml-large-v3', 'filename': 'ggml-large-v3.bin', 'name': 'large-v3', 'size_label': '约 3.1 GB', 'desc': '最高准确度（建议 6GB+ 显存）'},
]

_WHISPER_RELEASES_API = 'https://api.github.com/repos/ggml-org/whisper.cpp/releases?per_page=10'
_ALLOWED_DOWNLOAD_HOSTS = {
    'github.com',
    'api.github.com',
    'objects.githubusercontent.com',
    'release-assets.githubusercontent.com',
    'huggingface.co',
    'hf-mirror.com',
    'cdn-lfs.huggingface.co',
    'cdn-lfs-us-1.huggingface.co',
    'cdn-lfs.hf.co',
}


def _pick_whisper_asset_from_list(assets: list[Any], variant: str) -> tuple[str, str] | None:
    zips = [
        a for a in assets
        if isinstance(a, dict)
        and str(a.get('name', '')).lower().endswith('.zip')
        and str(a.get('browser_download_url', '')).startswith('https://')
    ]
    if not zips:
        return None
    chosen = None
    if variant == 'cuda':
        for kw in ('cuda-12', 'cublas-12', 'cuda-11', 'cublas-11', 'cublas', 'cuda'):
            chosen = next(
                (a for a in zips if kw in str(a['name']).lower() and 'x64' in str(a['name']).lower() and 'arm64' not in str(a['name']).lower()),
                None,
            )
            if chosen:
                break
    else:
        for exact in ('whisper-bin-x64.zip', 'whisper-blas-bin-x64.zip'):
            chosen = next((a for a in zips if str(a['name']).lower() == exact), None)
            if chosen:
                break
        if not chosen:
            chosen = next(
                (
                    a for a in zips
                    if 'bin-x64' in str(a['name']).lower()
                    and 'arm64' not in str(a['name']).lower()
                    and 'cublas' not in str(a['name']).lower()
                    and 'cuda' not in str(a['name']).lower()
                ),
                None,
            )
    if not chosen:
        return None
    return str(chosen['browser_download_url']), str(chosen['name'])


def _resolve_whisper_engine_asset(variant: str, release_api: str = _WHISPER_RELEASES_API) -> tuple[str, str]:
    req = urllib.request.Request(release_api, headers={'User-Agent': 'AVHub/1.0', 'Accept': 'application/vnd.github+json'})
    with urllib.request.urlopen(req, timeout=25) as resp:
        data = json.loads(resp.read().decode('utf-8', errors='replace'))
    releases = data if isinstance(data, list) else ([data] if isinstance(data, dict) else [])
    for rel in releases:
        if not isinstance(rel, dict):
            continue
        assets = rel.get('assets')
        if not isinstance(assets, list) or not assets:
            continue
        picked = _pick_whisper_asset_from_list(assets, variant)
        if picked:
            return picked
    raise RuntimeError(f'未在最近的 whisper.cpp 发布包中找到适配 Windows x64 ({variant}) 的预编译压缩包')


def _extract_engine_zip(zip_path: Path, target_dir: Path) -> Path:
    target_dir.mkdir(parents=True, exist_ok=True)
    target_root = target_dir.resolve()
    extracted_cli: Path | None = None
    extracted_fallback: Path | None = None
    with zipfile.ZipFile(zip_path, 'r') as zf:
        zip_names = {Path(info.filename).name.lower() for info in zf.infolist() if not info.is_dir()}
        has_cli = 'whisper-cli.exe' in zip_names or 'whisper-cpp.exe' in zip_names
        for info in zf.infolist():
            if info.is_dir():
                continue
            name = Path(info.filename).name
            low = name.lower()
            if not name or not (low.endswith('.exe') or low.endswith('.dll')):
                continue
            if has_cli and low == 'main.exe':
                continue
            dest = (target_root / name).resolve()
            if dest.parent != target_root:
                raise RuntimeError('压缩包内文件路径异常，已阻止解压')
            with zf.open(info, 'r') as src, open(dest, 'wb') as out:
                shutil.copyfileobj(src, out, length=256 * 1024)
            if low in {'whisper-cli.exe', 'whisper-cpp.exe'}:
                extracted_cli = dest
            elif low == 'main.exe':
                extracted_fallback = dest
    if extracted_cli and extracted_cli.is_file():
        (target_root / 'main.exe').unlink(missing_ok=True)
        return extracted_cli
    if extracted_fallback and extracted_fallback.is_file():
        return extracted_fallback
    raise RuntimeError('压缩包中未找到 whisper-cli.exe 或 main.exe')


def _stream_download(
    url: str,
    part_path: Path,
    cancel_ev: threading.Event,
    on_progress: Callable[[int, int], None],
    allow_localhost: bool = False,
) -> None:
    parsed = urllib.parse.urlparse(url)
    host = (parsed.hostname or '').lower()
    if allow_localhost and host in {'127.0.0.1', 'localhost'}:
        pass
    elif parsed.scheme != 'https' or (host not in _ALLOWED_DOWNLOAD_HOSTS and not host.endswith('.githubusercontent.com') and not host.endswith('.huggingface.co') and not host.endswith('.hf-mirror.com') and not host.endswith('.hf.co')):
        raise RuntimeError(f'不允许的下载来源地址：{host or url}')
    part_path.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, headers={'User-Agent': 'AVHub/1.0'})
    downloaded = 0
    try:
        with urllib.request.urlopen(req, timeout=30) as resp, open(part_path, 'wb') as out:
            total = int(resp.headers.get('Content-Length') or 0)
            last_emit = 0.0
            while True:
                if cancel_ev.is_set():
                    break
                chunk = resp.read(256 * 1024)
                if not chunk:
                    break
                out.write(chunk)
                downloaded += len(chunk)
                now = time.monotonic()
                if now - last_emit >= 0.25:
                    last_emit = now
                    on_progress(downloaded, total)
            on_progress(downloaded, total)
        if cancel_ev.is_set():
            part_path.unlink(missing_ok=True)
    except Exception:
        part_path.unlink(missing_ok=True)
        raise


def _default_search_roots(custom_dir: str = '', managed_dir: Path | None = None) -> list[Path]:
    candidates: list[Path] = []
    if managed_dir is not None:
        candidates.append(managed_dir)
    if custom_dir and custom_dir.strip():
        candidates.append(Path(custom_dir.strip()))
    for drive in ('D:', 'C:', 'E:'):
        candidates.append(Path(f'{drive}\\Program Files\\DAUM\\PotPlayer'))
        candidates.append(Path(f'{drive}\\Program Files (x86)\\DAUM\\PotPlayer'))
    appdata = os.environ.get('APPDATA', '')
    localappdata = os.environ.get('LOCALAPPDATA', '')
    if appdata:
        candidates.append(Path(appdata) / 'PotPlayerMini64')
        candidates.append(Path(appdata) / 'PotPlayerMini')
    if localappdata:
        candidates.append(Path(localappdata) / 'PotPlayerMini64')
    seen: set[str] = set()
    existing: list[Path] = []
    for p in candidates:
        try:
            if not p.is_dir() or p.is_symlink():
                continue
            key = str(p.resolve()).lower()
            if key not in seen:
                seen.add(key)
                existing.append(p)
        except OSError:
            continue
    return existing


def _scan_dir_for_whisper(root: Path) -> tuple[list[dict[str, str]], list[dict[str, str]]]:
    engines: list[dict[str, str]] = []
    models: list[dict[str, str]] = []
    seen_eng: set[str] = set()
    seen_mdl: set[str] = set()

    def visit(folder: Path, depth: int) -> None:
        if depth > 4:
            return
        try:
            entries = list(folder.iterdir())
        except OSError:
            return
        has_model_bin = False
        has_ct2_meta = False
        folder_has_cli = any(
            not e.is_symlink() and e.is_file() and e.name.lower() in {'whisper-cli.exe', 'whisper-cpp.exe', 'whisper-cli'}
            for e in entries
        )
        subdirs: list[Path] = []
        for entry in entries:
            try:
                if entry.is_symlink():
                    continue
                if entry.is_dir():
                    subdirs.append(entry)
                elif entry.is_file():
                    low = entry.name.lower()
                    if low in _ENGINE_EXE_MAP:
                        eid, lbl = _ENGINE_EXE_MAP[low]
                        rpath = str(entry.resolve())
                        if rpath.lower() not in seen_eng:
                            seen_eng.add(rpath.lower())
                            engines.append({'id': eid, 'label': f'{lbl} ({root.name})', 'path': rpath})
                    elif low == 'main.exe' and 'whisper' in str(folder).lower():
                        if folder_has_cli or 'const-me' in str(folder).lower():
                            continue
                        rpath = str(entry.resolve())
                        if rpath.lower() not in seen_eng:
                            seen_eng.add(rpath.lower())
                            backend = folder.name
                            engines.append({'id': 'whisper-cpp', 'label': f'whisper.cpp {backend} ({root.name})', 'path': rpath})
                    elif low == 'model.bin':
                        has_model_bin = True
                    elif low in {'config.json', 'tokenizer.json', 'vocabulary.txt', 'vocabulary.json'}:
                        has_ct2_meta = True
                    elif low.endswith('.bin') and ('ggml' in low or 'whisper' in low):
                        try:
                            if entry.stat().st_size >= 15 * 1024 * 1024:
                                rpath = str(entry.resolve())
                                if rpath.lower() not in seen_mdl:
                                    seen_mdl.add(rpath.lower())
                                    models.append({
                                        'id': rpath,
                                        'name': entry.stem,
                                        'format': 'ggml',
                                        'path': rpath,
                                        'parent_dir': str(folder.resolve()),
                                    })
                        except OSError:
                            pass
            except OSError:
                continue

        if has_model_bin and has_ct2_meta:
            rpath = str(folder.resolve())
            if rpath.lower() not in seen_mdl:
                seen_mdl.add(rpath.lower())
                models.append({
                    'id': rpath,
                    'name': folder.name,
                    'format': 'ct2',
                    'path': rpath,
                    'parent_dir': str(folder.parent.resolve()),
                })
            return

        # Prioritize likely whisper/model/engine subdirectories at top level
        for sub in subdirs:
            low_sub = sub.name.lower()
            if depth == 0 and low_sub in {'skins', 'logos', 'iconpack', 'playlist', 'capture', 'urlList'.lower(), 'pxshader', 'avishader', 'html', 'doc'}:
                continue
            visit(sub, depth + 1)

    visit(root, 0)
    return engines, models


def detect_ai_subtitle_engines(custom_dir: str = '', managed_dir: Path | None = None) -> dict[str, Any]:
    engines: list[dict[str, str]] = []
    local_models: list[dict[str, str]] = []
    detected_dirs: list[str] = []
    seen_eng: set[str] = set()
    seen_mdl: set[str] = set()

    for root in _default_search_roots(custom_dir, managed_dir):
        e_list, m_list = _scan_dir_for_whisper(root)
        if e_list or m_list:
            detected_dirs.append(str(root))
        for e in e_list:
            k = e.get('path', e['id']).lower()
            if k not in seen_eng:
                seen_eng.add(k)
                engines.append(e)
        for m in m_list:
            k = m['path'].lower()
            if k not in seen_mdl:
                seen_mdl.add(k)
                local_models.append(m)

    if importlib.util.find_spec('faster_whisper') is not None:
        engines.append({'id': 'faster-whisper', 'label': 'faster-whisper (Python)'})
    whisper_bin = shutil.which('whisper')
    if whisper_bin:
        engines.append({'id': 'whisper-cli', 'label': 'OpenAI Whisper CLI', 'path': whisper_bin})
    cpp_bin = shutil.which('whisper-cli') or shutil.which('whisper-cpp')
    if cpp_bin and cpp_bin.lower() not in seen_eng:
        engines.append({'id': 'whisper-cpp', 'label': 'whisper.cpp CLI', 'path': cpp_bin})

    def _eng_rank(e: dict[str, str]) -> int:
        p = (e.get('path') or '').lower()
        is_cli = p.endswith('whisper-cli.exe') or p.endswith('whisper-cpp.exe') or p.endswith('whisper-cli')
        if e['id'] == 'whisper-cpp' and 'cuda' in p:
            return 0 if is_cli else 1
        if e['id'] == 'whisper-cpp' and 'vulkan' in p:
            return 2 if is_cli else 3
        if e['id'] == 'faster-whisper-xxl':
            return 4
        if e['id'] == 'whisper-cpp':
            return 5 if is_cli else 6
        if e['id'] == 'faster-whisper':
            return 7
        return 8

    engines.sort(key=_eng_rank)

    available = len(engines) > 0
    if available:
        hint = ''
    elif local_models:
        hint = f'已在本地发现 {len(local_models)} 个 Whisper 模型，但尚未检测到识别引擎；可点击下方一键下载 whisper.cpp 预编译引擎，或选择已有引擎目录。'
    else:
        hint = '未检测到本地 Whisper 引擎；可直接在下方「下载引擎与模型」一键安装到应用私有目录，或点击「复用目录」指向 PotPlayer 等已有目录。'
    return {
        'available': available,
        'engine': engines[0]['id'] if available else None,
        'engines': engines,
        'local_models': local_models,
        'custom_dir': custom_dir.strip(),
        'detected_dirs': detected_dirs,
        'hint': hint,
    }


class AiSubtitleManager:
    def __init__(
        self,
        data_dir_fn: Callable[[], Path],
        ffmpeg_fn: Callable[[], str | None],
        custom_dir_fn: Callable[[], str] | None = None,
        transcriber: Callable[[Path, Path, str, str, str, threading.Event], None] | None = None,
        on_complete: Callable[[int, str], None] | None = None,
    ):
        self._data_dir_fn = data_dir_fn
        self._ffmpeg_fn = ffmpeg_fn
        self._custom_dir_fn = custom_dir_fn or (lambda: '')
        self._custom_transcriber = transcriber
        self._on_complete = on_complete
        self._lock = threading.Lock()
        self._jobs: dict[str, dict[str, Any]] = {}
        self._order: list[str] = []
        self._cancels: dict[str, threading.Event] = {}
        self._queue: queue.Queue[str] = queue.Queue()
        self._worker: threading.Thread | None = None
        self._install_lock = threading.Lock()
        self._install_job: dict[str, Any] | None = None
        self._install_cancel: threading.Event | None = None

    def _managed_dir(self) -> Path:
        return self._data_dir_fn() / 'whisper'

    def _install_snapshot(self, info: dict[str, Any], job_pub: dict[str, Any] | None) -> dict[str, Any]:
        managed = self._managed_dir()
        eng_paths = [str(e.get('path') or '').lower() for e in info.get('engines', [])]
        mdl_names = {str(m.get('name') or '').lower() for m in info.get('local_models', [])}
        engines_cat = [
            {
                **e,
                'installed': any(
                    (e['variant'] == 'cuda' and 'cuda' in p)
                    or (e['variant'] == 'cpu' and ('\\cpu\\' in p or '/cpu/' in p or (info.get('available') and 'whisper-cli' in p and 'cuda' not in p)))
                    for p in eng_paths
                ),
            }
            for e in INSTALLABLE_ENGINES
        ]
        models_cat = [
            {
                **m,
                'installed': (m['id'].lower() in mdl_names) or (managed / 'models' / m['filename']).is_file(),
            }
            for m in INSTALLABLE_MODELS
        ]
        return {
            'managed_dir': str(managed),
            'engines': engines_cat,
            'models': models_cat,
            'job': job_pub,
            'manual_links': {
                'engine_releases': 'https://github.com/ggml-org/whisper.cpp/releases',
                'models_repo': 'https://huggingface.co/ggerganov/whisper.cpp/tree/main',
            },
        }

    def start_install(self, kind: str, target_id: str, mirror: str = 'hf-mirror', url_override: str = '') -> dict[str, Any]:
        if kind not in {'engine', 'model'}:
            raise ValueError('无效的安装类型')
        if mirror not in {'hf-mirror', 'huggingface'}:
            mirror = 'hf-mirror'
        if kind == 'engine':
            spec = next((e for e in INSTALLABLE_ENGINES if e['id'] == target_id), None)
            if not spec:
                raise ValueError('未知的引擎版本')
            label = spec['name']
        else:
            spec = next((m for m in INSTALLABLE_MODELS if m['id'] == target_id), None)
            if not spec:
                raise ValueError('未知的模型名称')
            label = f"模型 {spec['name']} ({spec['size_label']})"

        with self._install_lock:
            if self._install_job and self._install_job.get('status') in {'downloading', 'extracting'}:
                raise RuntimeError('已有下载安装任务正在进行中，请等待完成或先取消')
            cancel_ev = threading.Event()
            job = {
                'id': uuid.uuid4().hex[:12],
                'kind': kind,
                'target_id': target_id,
                'label': label,
                'mirror': mirror,
                'status': 'downloading',
                'progress': 0,
                'downloaded_bytes': 0,
                'total_bytes': 0,
                'message': f'正在连接下载源：{label}…',
                'error': '',
                'started_at': time.time(),
                'finished_at': None,
            }
            self._install_job = job
            self._install_cancel = cancel_ev

        def _update_inst(**fields: Any) -> None:
            with self._install_lock:
                if self._install_job and self._install_job.get('id') == job['id']:
                    self._install_job.update(fields)

        def _worker() -> None:
            managed = self._managed_dir()
            tmp_dir = managed / '.tmp'
            tmp_dir.mkdir(parents=True, exist_ok=True)
            part_path = tmp_dir / f'{job["id"]}.part'
            try:
                if kind == 'engine':
                    if url_override:
                        dl_url, asset_name = url_override, f'{target_id}.zip'
                    else:
                        _update_inst(message=f'正在查询最新 {label} 发布包…')
                        dl_url, asset_name = _resolve_whisper_engine_asset(spec['variant'])
                    _update_inst(message=f'正在下载 {asset_name}…')

                    def _on_prog(dl: int, total: int) -> None:
                        pct = min(92, int((dl / total) * 92)) if total > 0 else 15
                        _update_inst(progress=pct, downloaded_bytes=dl, total_bytes=total, message=f'正在下载 {asset_name}…')

                    _stream_download(dl_url, part_path, cancel_ev, _on_prog, allow_localhost=bool(url_override))
                    if cancel_ev.is_set():
                        _update_inst(status='cancelled', message='已取消下载', finished_at=time.time())
                        return
                    _update_inst(status='extracting', progress=95, message=f'下载完成，正在解压安装到私有目录…')
                    dest_dir = managed / 'engine' / spec['variant']
                    _extract_engine_zip(part_path, dest_dir)
                    part_path.unlink(missing_ok=True)
                    _update_inst(status='completed', progress=100, message=f'已安装 {label}，立即可用', finished_at=time.time())
                else:
                    filename = spec['filename']
                    if url_override:
                        dl_url = url_override
                    elif mirror == 'hf-mirror':
                        dl_url = f'https://hf-mirror.com/ggerganov/whisper.cpp/resolve/main/{filename}'
                    else:
                        dl_url = f'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/{filename}'
                    _update_inst(message=f'正在下载 {filename}…')

                    def _on_prog(dl: int, total: int) -> None:
                        pct = min(99, int((dl / total) * 99)) if total > 0 else 10
                        _update_inst(progress=pct, downloaded_bytes=dl, total_bytes=total, message=f'正在下载 {filename}…')

                    _stream_download(dl_url, part_path, cancel_ev, _on_prog, allow_localhost=bool(url_override))
                    if cancel_ev.is_set():
                        _update_inst(status='cancelled', message='已取消下载', finished_at=time.time())
                        return
                    models_dir = managed / 'models'
                    models_dir.mkdir(parents=True, exist_ok=True)
                    final_path = models_dir / filename
                    os.replace(part_path, final_path)
                    _update_inst(status='completed', progress=100, message=f'模型 {filename} 下载完成，已自动加入可选列表', finished_at=time.time())
            except Exception as exc:
                part_path.unlink(missing_ok=True)
                _update_inst(status='failed', error=str(exc), message=f'下载安装失败：{label}', finished_at=time.time())

        threading.Thread(target=_worker, name='avhub-ai-sub-install', daemon=True).start()
        return dict(job)

    def cancel_install(self) -> dict[str, Any]:
        with self._install_lock:
            if self._install_cancel:
                self._install_cancel.set()
            if self._install_job and self._install_job.get('status') in {'downloading', 'extracting'}:
                self._install_job['message'] = '正在取消下载…'
            return dict(self._install_job) if self._install_job else {'ok': True}

    def _ensure_worker(self) -> None:
        if self._worker and self._worker.is_alive():
            return
        self._worker = threading.Thread(target=self._run_loop, name='avhub-ai-sub', daemon=True)
        self._worker.start()

    def status(self) -> dict[str, Any]:
        with self._install_lock:
            job_pub = dict(self._install_job) if self._install_job else None
        info = detect_ai_subtitle_engines(self._custom_dir_fn(), self._managed_dir())
        now = time.time()
        with self._lock:
            jobs = []
            for jid in reversed(self._order[-30:]):
                raw = self._jobs.get(jid)
                if not raw:
                    continue
                pub = self._public(raw)
                if pub.get('status') in {'extracting', 'transcribing', 'translating'} and pub.get('started_at'):
                    pub['elapsed_sec'] = max(0, int(now - float(pub['started_at'])))
                jobs.append(pub)
        return {**info, 'jobs': jobs, 'install': self._install_snapshot(info, job_pub)}

    def enqueue(
        self,
        media_id: int,
        title: str,
        source_path: Path,
        language: str = 'auto',
        model: str = 'small',
        duration: float = 0.0,
        translate_provider: str = 'none',
        target_lang: str = 'zh-CN',
        bilingual: bool = True,
        llama_url: str = 'http://127.0.0.1:8080',
        llama_model: str = '',
        llama_api_key: str = '',
        context_actors: list[str] | None = None,
        custom_prompt: str = '',
        auto_set_default: bool = True,
        bilingual_ass: bool = False,
    ) -> dict[str, Any]:
        lang = language if language in ALLOWED_LANGUAGES else 'auto'
        t_prov = translate_provider if translate_provider in ALLOWED_TRANSLATE_PROVIDERS else 'none'
        t_lang = target_lang if target_lang in ALLOWED_TARGET_LANGS else 'zh-CN'
        info = detect_ai_subtitle_engines(self._custom_dir_fn(), self._managed_dir())
        local_map = {m['id']: m for m in info['local_models']}
        selected_local = local_map.get(model)
        mdl = model if (model in ALLOWED_MODELS or selected_local) else 'small'
        mdl_label = selected_local['name'] if selected_local else mdl
        if not self._custom_transcriber and not info['available']:
            raise RuntimeError(info['hint'])
        if t_prov == 'llama_cpp':
            normalize_openai_endpoint(llama_url)
        job_id = uuid.uuid4().hex[:16]
        now = time.time()
        job = {
            'id': job_id,
            'media_id': media_id,
            'title': title,
            'language': lang,
            'model': mdl_label,
            'translate_provider': t_prov,
            'target_lang': t_lang,
            'bilingual': bool(bilingual),
            'bilingual_ass': bool(bilingual_ass),
            'auto_set_default': bool(auto_set_default),
            'status': 'queued',
            'progress': 0,
            'message': '排队等待提取音轨…',
            'output_name': '',
            'output_path': '',
            'error': '',
            'failed_stage': '',
            'can_retry_translate': False,
            'created_at': now,
            'started_at': None,
            'finished_at': None,
            'elapsed_sec': 0,
            'segments': 0,
            'last_ts': 0.0,
            'duration': max(0.0, float(duration or 0.0)),
            '_source': str(source_path),
            '_model_ref': mdl,
            '_local_model': selected_local,
            '_llama_url': llama_url,
            '_llama_model': llama_model,
            '_llama_api_key': llama_api_key,
            '_context_actors': list(context_actors or []),
            '_custom_prompt': (custom_prompt or '').strip()[:1500],
        }
        with self._lock:
            self._jobs[job_id] = job
            self._order.append(job_id)
            self._cancels[job_id] = threading.Event()
            if len(self._order) > 60:
                old = self._order.pop(0)
                if self._jobs.get(old, {}).get('status') in {'completed', 'failed', 'cancelled'}:
                    self._jobs.pop(old, None)
                    self._cancels.pop(old, None)
            self._ensure_worker()
        self._queue.put(job_id)
        return self._public(job)

    def enqueue_translate_existing(
        self,
        media_id: int,
        title: str,
        subtitle_path: Path | None = None,
        translate_provider: str = 'llama_cpp',
        target_lang: str = 'zh-CN',
        bilingual: bool = True,
        llama_url: str = 'http://127.0.0.1:8080',
        llama_model: str = '',
        llama_api_key: str = '',
        context_actors: list[str] | None = None,
        custom_prompt: str = '',
        auto_set_default: bool = True,
        bilingual_ass: bool = False,
        source_video: Path | None = None,
        embedded_index: int | None = None,
        embedded_label: str = '',
    ) -> dict[str, Any]:
        if translate_provider not in {'llama_cpp', 'google'}:
            raise ValueError('请选择有效的翻译方式（本地大模型或 Google 翻译）')
        t_lang = target_lang if target_lang in ALLOWED_TARGET_LANGS else 'zh-CN'
        if translate_provider == 'llama_cpp':
            normalize_openai_endpoint(llama_url)
        is_embedded = embedded_index is not None
        if is_embedded:
            if not source_video or not source_video.is_file():
                raise RuntimeError('原视频文件不存在，无法提取内嵌字幕')
            src_label = embedded_label.strip() or f'内嵌字幕 #{embedded_index}'
        else:
            if not subtitle_path or not subtitle_path.is_file():
                raise RuntimeError('所选字幕文件不存在')
            src_label = subtitle_path.name
        job_id = uuid.uuid4().hex[:16]
        now = time.time()
        job = {
            'id': job_id,
            'media_id': media_id,
            'title': title,
            'language': 'embedded' if is_embedded else 'existing',
            'model': src_label,
            'translate_provider': translate_provider,
            'target_lang': t_lang,
            'bilingual': bool(bilingual),
            'bilingual_ass': bool(bilingual_ass),
            'auto_set_default': bool(auto_set_default),
            'status': 'queued',
            'progress': 0,
            'message': f'排队等待{"提取并" if is_embedded else ""}翻译字幕：{src_label}…',
            'output_name': '',
            'output_path': '',
            'error': '',
            'failed_stage': '',
            'can_retry_translate': False,
            'created_at': now,
            'started_at': None,
            'finished_at': None,
            'elapsed_sec': 0,
            'segments': 0,
            'last_ts': 0.0,
            'duration': 0.0,
            '_mode': 'translate-embedded' if is_embedded else 'translate-only',
            '_source': str(source_video) if source_video else '',
            '_embedded_index': int(embedded_index) if is_embedded else None,
            '_source_sub': str(subtitle_path) if subtitle_path else '',
            '_llama_url': llama_url,
            '_llama_model': llama_model,
            '_llama_api_key': llama_api_key,
            '_context_actors': list(context_actors or []),
            '_custom_prompt': (custom_prompt or '').strip()[:1500],
        }
        with self._lock:
            self._jobs[job_id] = job
            self._order.append(job_id)
            self._cancels[job_id] = threading.Event()
            if len(self._order) > 60:
                old = self._order.pop(0)
                if self._jobs.get(old, {}).get('status') in {'completed', 'failed', 'cancelled'}:
                    self._jobs.pop(old, None)
                    self._cancels.pop(old, None)
            self._ensure_worker()
        self._queue.put(job_id)
        return self._public(job)

    def cancel(self, job_id: str) -> dict[str, Any] | None:
        with self._lock:
            job = self._jobs.get(job_id)
            ev = self._cancels.get(job_id)
            if not job:
                return None
            if ev:
                ev.set()
            if job['status'] == 'queued':
                job['status'] = 'cancelled'
                job['message'] = '已取消'
                job['finished_at'] = time.time()
            return self._public(job)

    def retry_translate(self, job_id: str, overrides: dict[str, Any] | None = None) -> dict[str, Any]:
        ov = overrides or {}
        with self._lock:
            job = self._jobs.get(job_id)
            if not job:
                raise LookupError('未找到该字幕任务')
            if job.get('status') in {'queued', 'extracting', 'transcribing', 'translating'}:
                raise ValueError('该任务正在运行中，无需重试')
            source_sub_raw = str(job.get('_source_sub') or '')
            mode = str(job.get('_mode') or 'transcribe')
            embedded_index = job.get('_embedded_index')
            source_video_raw = str(job.get('_source') or '')
            media_id = int(job['media_id'])
            title = str(job.get('title') or f'#{media_id}')
            t_prov = str(ov.get('translate_provider') or job.get('translate_provider') or 'llama_cpp')
            if t_prov not in {'llama_cpp', 'google'}:
                t_prov = 'llama_cpp'
            t_lang = str(ov.get('target_lang') or job.get('target_lang') or 'zh-CN')
            bilingual = bool(ov['bilingual']) if 'bilingual' in ov and ov['bilingual'] is not None else bool(job.get('bilingual', True))
            bilingual_ass = bool(ov['bilingual_ass']) if 'bilingual_ass' in ov and ov['bilingual_ass'] is not None else bool(job.get('bilingual_ass', False))
            auto_set_default = bool(ov['auto_set_default']) if 'auto_set_default' in ov and ov['auto_set_default'] is not None else bool(job.get('auto_set_default', True))
            llama_url = str(ov['llama_url']) if ov.get('llama_url') else str(job.get('_llama_url') or 'http://127.0.0.1:8080')
            llama_model = str(ov['llama_model']) if 'llama_model' in ov and ov['llama_model'] is not None else str(job.get('_llama_model') or '')
            llama_api_key = str(ov['llama_api_key']) if 'llama_api_key' in ov and ov['llama_api_key'] is not None else str(job.get('_llama_api_key') or '')
            custom_prompt = str(ov['custom_prompt']) if 'custom_prompt' in ov and ov['custom_prompt'] is not None else str(job.get('_custom_prompt') or '')
            context_actors = list(job.get('_context_actors') or [])
            embedded_label = str(job.get('model') or '')

        if source_sub_raw and Path(source_sub_raw).is_file():
            return self.enqueue_translate_existing(
                media_id,
                title,
                Path(source_sub_raw),
                translate_provider=t_prov,
                target_lang=t_lang,
                bilingual=bilingual,
                llama_url=llama_url,
                llama_model=llama_model,
                llama_api_key=llama_api_key,
                context_actors=context_actors,
                custom_prompt=custom_prompt,
                auto_set_default=auto_set_default,
                bilingual_ass=bilingual_ass,
            )
        if mode == 'translate-embedded' and embedded_index is not None and source_video_raw and Path(source_video_raw).is_file():
            return self.enqueue_translate_existing(
                media_id,
                title,
                translate_provider=t_prov,
                target_lang=t_lang,
                bilingual=bilingual,
                llama_url=llama_url,
                llama_model=llama_model,
                llama_api_key=llama_api_key,
                context_actors=context_actors,
                custom_prompt=custom_prompt,
                auto_set_default=auto_set_default,
                bilingual_ass=bilingual_ass,
                source_video=Path(source_video_raw),
                embedded_index=int(embedded_index),
                embedded_label=embedded_label,
            )
        raise RuntimeError('未找到可续译的原语字幕文件，请重新生成')

    @staticmethod
    def _public(job: dict[str, Any]) -> dict[str, Any]:
        return {k: v for k, v in job.items() if not k.startswith('_')}

    def _update(self, job_id: str, **fields: Any) -> None:
        with self._lock:
            job = self._jobs.get(job_id)
            if job:
                job.update(fields)

    def _run_loop(self) -> None:
        while True:
            job_id = self._queue.get()
            try:
                self._process_job(job_id)
            except Exception as exc:
                self._update(job_id, status='failed', error=str(exc), message='字幕生成失败', finished_at=time.time())
            finally:
                self._queue.task_done()

    def _process_job(self, job_id: str) -> None:
        with self._lock:
            job = self._jobs.get(job_id)
            cancel_ev = self._cancels.get(job_id)
            if not job or not cancel_ev:
                return
            if cancel_ev.is_set() or job['status'] == 'cancelled':
                job['status'] = 'cancelled'
                job['finished_at'] = time.time()
                return
            mode = str(job.get('_mode') or 'transcribe')
            media_id = int(job['media_id'])
            title = str(job.get('title') or '')
            t_prov = str(job.get('translate_provider') or 'none')
            t_lang = str(job.get('target_lang') or 'zh-CN')
            bilingual = bool(job.get('bilingual', True))
            bilingual_ass = bool(job.get('bilingual_ass', False))
            auto_set_default = bool(job.get('auto_set_default', True))
            llama_url = str(job.get('_llama_url') or 'http://127.0.0.1:8080')
            llama_model = str(job.get('_llama_model') or '')
            llama_api_key = str(job.get('_llama_api_key') or '')
            context_actors = list(job.get('_context_actors') or [])
            custom_prompt = str(job.get('_custom_prompt') or '')
            started_at = time.time()
            job['started_at'] = started_at
            if mode == 'translate-only':
                source_sub = Path(str(job.get('_source_sub') or ''))
            elif mode == 'translate-embedded':
                source_path = Path(str(job.get('_source') or ''))
                embedded_index = int(job.get('_embedded_index'))
            else:
                source_path = Path(job['_source'])
                lang = str(job['language'])
                mdl_label = str(job['model'])
                mdl_ref = str(job.get('_model_ref') or mdl_label)
                local_model = job.get('_local_model')
                duration = float(job.get('duration') or 0.0)

        if mode in {'translate-only', 'translate-embedded'}:
            tmp_src_srt: Path | None = None
            try:
                if mode == 'translate-embedded':
                    if not source_path.is_file():
                        self._update(job_id, status='failed', error='原视频文件不存在或磁盘离线', message='文件不可访问', finished_at=time.time())
                        return
                    ffmpeg = self._ffmpeg_fn()
                    if not ffmpeg:
                        raise RuntimeError('未找到 FFmpeg，无法提取内嵌字幕')
                    tmp_dir = self._data_dir_fn() / 'tmp-ai-sub'
                    tmp_dir.mkdir(parents=True, exist_ok=True)
                    tmp_src_srt = tmp_dir / f'{job_id}.src.srt'
                    self._update(job_id, status='extracting', progress=5, message=f'正在提取内嵌文本字幕轨 #{embedded_index}…')
                    proc = subprocess.run(
                        [ffmpeg, '-hide_banner', '-loglevel', 'error', '-y', '-i', str(source_path), '-map', f'0:{embedded_index}', '-f', 'srt', str(tmp_src_srt)],
                        stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, timeout=90,
                        creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0),
                    )
                    if proc.returncode != 0 or not tmp_src_srt.is_file() or tmp_src_srt.stat().st_size == 0:
                        err_txt = (proc.stderr.decode('utf-8', errors='replace') if proc.stderr else '').strip()
                        raise RuntimeError(err_txt or '提取内嵌字幕失败（请确认该轨道为文本字幕）')
                    source_sub = tmp_src_srt
                    raw_stem = f'{source_path.stem}.embedded_{embedded_index}'
                else:
                    if not source_sub.is_file():
                        self._update(job_id, status='failed', error='原字幕文件不存在', message='字幕不可访问', finished_at=time.time())
                        return
                    raw_stem = source_sub.stem

                out_dir = self._data_dir_fn() / 'subtitles' / str(media_id)
                out_dir.mkdir(parents=True, exist_ok=True)
                tmp_dir = self._data_dir_fn() / 'tmp-ai-sub'
                tmp_dir.mkdir(parents=True, exist_ok=True)
                safe_stem = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', '_', raw_stem).strip(' .') or f'sub_{media_id}'
                suffix = 'bilingual' if bilingual else t_lang.lower()
                ext = 'ass' if (bilingual and bilingual_ass) else 'srt'
                trans_name = f'{safe_stem[:118]}.{suffix}.{ext}'
                trans_path = out_dir / trans_name
                mono_path = (out_dir / f'{safe_stem[:118]}.{t_lang.lower()}.srt') if bilingual else None
                ckpt_path = _checkpoint_file(tmp_dir, trans_path)
                prov_label = 'llama.cpp' if t_prov == 'llama_cpp' else 'Google 翻译'
                self._update(job_id, status='translating', progress=10, message=f'正在解析并翻译字幕（{prov_label}）…')

                def _on_only_prog(done_cnt: int, total_cnt: int) -> None:
                    elapsed = max(1, int(time.time() - started_at))
                    pct = min(99, 10 + int((done_cnt / max(1, total_cnt)) * 89))
                    self._update(job_id, progress=pct, segments=done_cnt, elapsed_sec=elapsed, message=f'正在翻译字幕 {done_cnt}/{total_cnt} 条（{prov_label}）· 已耗时 {elapsed}s')

                try:
                    count = translate_srt_file(
                        source_sub,
                        trans_path,
                        t_prov,
                        t_lang,
                        bilingual,
                        llama_url,
                        llama_model,
                        llama_api_key,
                        cancel_ev,
                        on_progress=_on_only_prog,
                        mono_dst_srt=mono_path,
                        context_title=title,
                        context_actors=context_actors,
                        custom_prompt=custom_prompt,
                        checkpoint_path=ckpt_path,
                        bilingual_ass=bilingual_ass,
                    )
                except Exception as exc:
                    self._update(
                        job_id,
                        status='failed',
                        failed_stage='translating',
                        can_retry_translate=True,
                        error=str(exc),
                        message=_friendly_translate_error(exc, prov_label),
                        finished_at=time.time(),
                    )
                    return
                if cancel_ev.is_set():
                    trans_path.unlink(missing_ok=True)
                    if mono_path:
                        mono_path.unlink(missing_ok=True)
                    self._update(job_id, status='cancelled', message='已取消', finished_at=time.time())
                    return
                if count <= 0 or not trans_path.is_file():
                    raise RuntimeError('未从原字幕中解析出有效字幕条目')
                if auto_set_default and self._on_complete:
                    try:
                        self._on_complete(media_id, str(trans_path))
                    except Exception:
                        pass
                extra_hint = '（已同步生成纯译文单语轨，MPV 按 Shift+V 可自由切换）' if bilingual else ''
                self._update(
                    job_id,
                    status='completed',
                    progress=100,
                    segments=count,
                    elapsed_sec=max(1, int(time.time() - started_at)),
                    message=f'已翻译 {count} 条字幕：{trans_name}{extra_hint}',
                    output_name=trans_name,
                    output_path=str(trans_path),
                    finished_at=time.time(),
                )
                return
            finally:
                if tmp_src_srt is not None:
                    tmp_src_srt.unlink(missing_ok=True)

        if not source_path.is_file():
            self._update(job_id, status='failed', error='原视频文件不存在或磁盘离线', message='文件不可访问', finished_at=time.time())
            return

        data_dir = self._data_dir_fn()
        tmp_dir = data_dir / 'tmp-ai-sub'
        tmp_dir.mkdir(parents=True, exist_ok=True)
        wav_path = tmp_dir / f'{job_id}.wav'
        out_dir = data_dir / 'subtitles' / str(media_id)
        out_dir.mkdir(parents=True, exist_ok=True)
        safe_stem = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', '_', source_path.stem).strip(' .') or f'media_{media_id}'
        out_name = f'{safe_stem[:130]}.ai.{lang}.srt'
        out_path = out_dir / out_name

        try:
            self._update(job_id, status='extracting', progress=2, message='正在高速提取 16kHz 语音轨道…')
            if self._custom_transcriber:
                wav_path.write_bytes(b'RIFF')
            else:
                ffmpeg = self._ffmpeg_fn()
                if not ffmpeg:
                    raise RuntimeError('未找到 FFmpeg，无法提取音轨')

                def _fmt_ext_clock(sec: float) -> str:
                    t = max(0, int(sec))
                    h, rem = divmod(t, 3600)
                    m, s = divmod(rem, 60)
                    return f'{h}:{m:02d}:{s:02d}' if h else f'{m:02d}:{s:02d}'

                def _run_extract(cmd: list[str]) -> tuple[int, str]:
                    proc = subprocess.Popen(
                        cmd,
                        stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                        creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0),
                    )
                    ext_state = {'sec': 0.0, 'speed': ''}

                    def _prog_reader() -> None:
                        if not proc.stdout:
                            return
                        for raw_ln in iter(proc.stdout.readline, b''):
                            ln = raw_ln.decode('utf-8', errors='replace').strip()
                            if ln.startswith('out_time_us='):
                                try:
                                    us = int(ln.split('=', 1)[1])
                                    if us > 0:
                                        ext_state['sec'] = us / 1_000_000.0
                                except ValueError:
                                    pass
                            elif ln.startswith('speed='):
                                spd = ln.split('=', 1)[1].strip()
                                if spd and spd != 'N/A':
                                    ext_state['speed'] = spd

                    rt = threading.Thread(target=_prog_reader, daemon=True)
                    rt.start()
                    while proc.poll() is None:
                        if cancel_ev.is_set():
                            proc.terminate()
                            rt.join(timeout=2)
                            return -2, ''
                        elapsed = max(1, int(time.time() - started_at))
                        cur_sec = float(ext_state['sec'])
                        if duration > 0 and cur_sec > 0:
                            pct = min(19, max(2, 2 + int((cur_sec / duration) * 17)))
                            spd_part = f' · {ext_state["speed"]}' if ext_state['speed'] else ''
                            msg = f'正在提取音轨 {_fmt_ext_clock(cur_sec)} / {_fmt_ext_clock(duration)}{spd_part} · 已耗时 {elapsed}s'
                        else:
                            pct = min(18, 2 + elapsed // 2)
                            msg = f'正在高速提取 16kHz 语音轨道（已耗时 {elapsed}s）…'
                        self._update(job_id, progress=pct, elapsed_sec=elapsed, message=msg)
                        time.sleep(0.4)
                    rt.join(timeout=2)
                    err_txt = (proc.stderr.read().decode('utf-8', errors='replace') if proc.stderr else '').strip()
                    return proc.returncode if proc.returncode is not None else -1, err_txt

                fast_cmd = [
                    ffmpeg, '-hide_banner', '-loglevel', 'error', '-y',
                    '-discard:v', 'all', '-i', str(source_path),
                    '-vn', '-sn', '-dn', '-map', '0:a:0',
                    '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le',
                    '-af', 'aresample=resampler=swr:filter_size=16',
                    '-progress', 'pipe:1', '-nostats', '-f', 'wav', str(wav_path),
                ]
                rc, err_txt = _run_extract(fast_cmd)
                if rc == -2:
                    self._update(job_id, status='cancelled', message='已取消', finished_at=time.time())
                    return
                if rc != 0 or not wav_path.is_file() or wav_path.stat().st_size == 0:
                    wav_path.unlink(missing_ok=True)
                    fallback_cmd = [
                        ffmpeg, '-hide_banner', '-loglevel', 'error', '-y',
                        '-i', str(source_path), '-vn', '-sn', '-dn',
                        '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le',
                        '-progress', 'pipe:1', '-nostats', '-f', 'wav', str(wav_path),
                    ]
                    rc, err_txt = _run_extract(fallback_cmd)
                    if rc == -2:
                        self._update(job_id, status='cancelled', message='已取消', finished_at=time.time())
                        return
                    if rc != 0 or not wav_path.is_file() or wav_path.stat().st_size == 0:
                        raise RuntimeError(err_txt or 'FFmpeg 提取音轨失败')

            if cancel_ev.is_set():
                self._update(job_id, status='cancelled', message='已取消', finished_at=time.time())
                return

            self._update(job_id, status='transcribing', progress=20, message=f'正在加载模型并离线识别（{mdl_label}）…')
            if self._custom_transcriber:
                self._custom_transcriber(wav_path, out_path, lang, mdl_ref, 'custom', cancel_ev)
            else:
                info = detect_ai_subtitle_engines(self._custom_dir_fn(), self._managed_dir())
                if not info['available']:
                    raise RuntimeError(info['hint'])
                self._run_engine(job_id, info['engines'], local_model, wav_path, out_path, lang, mdl_ref, duration, started_at, cancel_ev)

            if cancel_ev.is_set():
                out_path.unlink(missing_ok=True)
                self._update(job_id, status='cancelled', message='已取消', finished_at=time.time())
                return
            if not out_path.is_file() or out_path.stat().st_size == 0:
                raise RuntimeError('语音识别未生成有效字幕内容')

            # Post-process Whisper SRT to remove common hallucinations and repetition loops
            raw_entries = parse_srt(out_path.read_text(encoding='utf-8-sig', errors='replace'))
            cleaned_entries = clean_srt_entries(raw_entries)
            removed_cnt = max(0, len(raw_entries) - len(cleaned_entries))
            if cleaned_entries and removed_cnt > 0:
                out_path.write_text(render_srt(cleaned_entries), encoding='utf-8')

            # Persist already-generated original SRT immediately so translation errors can resume without re-running Whisper
            self._update(job_id, _source_sub=str(out_path), output_name=out_name, output_path=str(out_path))

            final_name = out_name
            final_path = out_path
            if t_prov in {'llama_cpp', 'google'}:
                prov_label = 'llama.cpp' if t_prov == 'llama_cpp' else 'Google 翻译'
                self._update(job_id, status='translating', progress=76, message=f'语音识别完成，正在调用 {prov_label} 翻译字幕…')
                suffix = 'bilingual' if bilingual else t_lang.lower()
                ext = 'ass' if (bilingual and bilingual_ass) else 'srt'
                trans_stem = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', '_', out_path.stem).strip(' .')[:118] or f'sub_{media_id}'
                trans_name = f'{trans_stem}.{suffix}.{ext}'
                trans_path = out_dir / trans_name
                mono_path = (out_dir / f'{trans_stem}.{t_lang.lower()}.srt') if bilingual else None
                ckpt_path = _checkpoint_file(tmp_dir, trans_path)

                def _on_trans_prog(done_cnt: int, total_cnt: int) -> None:
                    elapsed = max(1, int(time.time() - started_at))
                    pct = min(99, 76 + int((done_cnt / max(1, total_cnt)) * 23))
                    self._update(job_id, progress=pct, elapsed_sec=elapsed, message=f'正在翻译字幕 {done_cnt}/{total_cnt} 条（{prov_label}）· 已耗时 {elapsed}s')

                try:
                    translate_srt_file(
                        out_path,
                        trans_path,
                        t_prov,
                        t_lang,
                        bilingual,
                        llama_url,
                        llama_model,
                        llama_api_key,
                        cancel_ev,
                        on_progress=_on_trans_prog,
                        mono_dst_srt=mono_path,
                        context_title=title,
                        context_actors=context_actors,
                        custom_prompt=custom_prompt,
                        checkpoint_path=ckpt_path,
                        bilingual_ass=bilingual_ass,
                    )
                except Exception as exc:
                    self._update(
                        job_id,
                        status='failed',
                        failed_stage='translating',
                        can_retry_translate=True,
                        error=str(exc),
                        message=f'语音识别已完成（已保留原语字幕 {out_name}）；{_friendly_translate_error(exc, prov_label)}',
                        output_name=out_name,
                        output_path=str(out_path),
                        finished_at=time.time(),
                    )
                    return
                if cancel_ev.is_set():
                    trans_path.unlink(missing_ok=True)
                    if mono_path:
                        mono_path.unlink(missing_ok=True)
                    self._update(job_id, status='cancelled', message='已取消', finished_at=time.time())
                    return
                if trans_path.is_file() and trans_path.stat().st_size > 0:
                    final_name = trans_name
                    final_path = trans_path

            if auto_set_default and self._on_complete:
                try:
                    self._on_complete(media_id, str(final_path))
                except Exception:
                    pass
            clean_note = f'（已清洗 {removed_cnt} 条幻觉/重复片段）' if removed_cnt > 0 else ''
            self._update(
                job_id,
                status='completed',
                progress=100,
                message=f'已生成离线字幕：{final_name}{clean_note}',
                output_name=final_name,
                output_path=str(final_path),
                finished_at=time.time(),
            )
        finally:
            wav_path.unlink(missing_ok=True)

    def _run_subprocess_streaming(
        self,
        job_id: str,
        cmd: list[str],
        cwd: str | None,
        duration: float,
        started_at: float,
        cancel_ev: threading.Event,
    ) -> tuple[int, str]:
        proc = subprocess.Popen(
            cmd,
            cwd=cwd,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0),
        )
        tail_lines: list[str] = []
        state = {'pct': 20, 'segments': 0, 'last_ts': 0.0}
        ts_re = re.compile(r'\[(\d{2}):(\d{2}):(\d{2})[.,]\d+\s*-->\s*(\d{2}):(\d{2}):(\d{2})')
        ts_short_re = re.compile(r'\[(\d{2}):(\d{2})[.,]\d+\s*-->\s*(\d{2}):(\d{2})')
        pct_re = re.compile(r'progress\s*=\s*(\d{1,3})%|(\d{1,3})%\s*\|')

        def _fmt_clock(sec: float) -> str:
            t = max(0, int(sec))
            h, rem = divmod(t, 3600)
            m, s = divmod(rem, 60)
            return f'{h}:{m:02d}:{s:02d}' if h else f'{m:02d}:{s:02d}'

        def _reader() -> None:
            if not proc.stdout:
                return
            for raw_line in iter(proc.stdout.readline, b''):
                line = raw_line.decode('utf-8', errors='replace').strip()
                if not line:
                    continue
                tail_lines.append(line)
                if len(tail_lines) > 25:
                    tail_lines.pop(0)
                changed = False
                m_ts = ts_re.search(line)
                if m_ts:
                    end_sec = int(m_ts.group(4)) * 3600 + int(m_ts.group(5)) * 60 + int(m_ts.group(6))
                    state['segments'] += 1
                    state['last_ts'] = max(state['last_ts'], float(end_sec))
                    if duration > 0:
                        state['pct'] = max(state['pct'], min(98, 20 + int((end_sec / duration) * 78)))
                    changed = True
                else:
                    m_short = ts_short_re.search(line)
                    if m_short:
                        end_sec = int(m_short.group(3)) * 60 + int(m_short.group(4))
                        state['segments'] += 1
                        state['last_ts'] = max(state['last_ts'], float(end_sec))
                        if duration > 0:
                            state['pct'] = max(state['pct'], min(98, 20 + int((end_sec / duration) * 78)))
                        changed = True
                m_pct = pct_re.search(line)
                if m_pct:
                    raw_pct = int(m_pct.group(1) or m_pct.group(2) or 0)
                    state['pct'] = max(state['pct'], min(98, 20 + int(raw_pct * 0.78)))
                    changed = True
                if changed:
                    elapsed = max(1, int(time.time() - started_at))
                    ts_part = f'已识别至 {_fmt_clock(state["last_ts"])}' + (f' / {_fmt_clock(duration)}' if duration > 0 else '') if state['last_ts'] > 0 else '正在推理识别'
                    seg_part = f' · {state["segments"]} 条' if state['segments'] > 0 else ''
                    self._update(
                        job_id,
                        progress=state['pct'],
                        segments=state['segments'],
                        last_ts=state['last_ts'],
                        elapsed_sec=elapsed,
                        message=f'{ts_part}{seg_part} · 已耗时 {elapsed}s',
                    )

        t = threading.Thread(target=_reader, daemon=True)
        t.start()
        while proc.poll() is None:
            if cancel_ev.is_set():
                proc.terminate()
                break
            elapsed = max(1, int(time.time() - started_at))
            if state['segments'] == 0 and state['pct'] <= 20:
                self._update(job_id, elapsed_sec=elapsed, message=f'正在加载模型并初始化推理（已耗时 {elapsed}s）…')
            else:
                self._update(job_id, elapsed_sec=elapsed)
            time.sleep(0.5)
        t.join(timeout=3)
        return proc.returncode if proc.returncode is not None else -1, '\n'.join(tail_lines[-8:])

    def _run_engine(
        self,
        job_id: str,
        engines: list[dict[str, str]],
        local_model: dict[str, str] | None,
        wav_path: Path,
        out_path: Path,
        lang: str,
        mdl_ref: str,
        duration: float,
        started_at: float,
        cancel_ev: threading.Event,
    ) -> None:
        # Pick the engine that best matches the selected local model format
        chosen = engines[0]
        if local_model:
            fmt = local_model.get('format')
            if fmt == 'ggml':
                match = next((e for e in engines if e['id'] == 'whisper-cpp'), None)
                if match:
                    chosen = match
                else:
                    raise RuntimeError('所选为 GGML (.bin) 模型，需要 whisper-cli.exe / whisper.cpp 引擎配合使用')
            elif fmt == 'ct2':
                match = next((e for e in engines if e['id'] in {'faster-whisper-xxl', 'faster-whisper'}), None)
                if match:
                    chosen = match
                else:
                    raise RuntimeError('所选为 Faster-Whisper (CTranslate2) 模型，需要 faster-whisper-xxl.exe 或 Python faster-whisper 引擎')

        engine_id = chosen['id']
        exe_path = chosen.get('path', '')

        if engine_id == 'faster-whisper-xxl':
            if not exe_path or not Path(exe_path).is_file():
                raise RuntimeError('未找到 faster-whisper-xxl 可执行文件')
            cmd = [exe_path, str(wav_path), '--output_format', 'srt', '--output_dir', str(wav_path.parent)]
            if local_model and local_model.get('format') == 'ct2':
                model_name = local_model['name']
                if model_name.lower().startswith('faster-whisper-'):
                    model_name = model_name[len('faster-whisper-'):]
                cmd += ['--model', model_name, '--model_dir', local_model['parent_dir']]
            else:
                cmd += ['--model', mdl_ref]
            if lang != 'auto':
                cmd += ['--language', lang]
            code, err_txt = self._run_subprocess_streaming(job_id, cmd, str(Path(exe_path).parent), duration, started_at, cancel_ev)
            if cancel_ev.is_set():
                return
            generated = wav_path.with_suffix('.srt')
            if code != 0 or not generated.is_file():
                raise RuntimeError(err_txt or 'Faster-Whisper-XXL 识别失败')
            shutil.move(str(generated), str(out_path))
            return

        if engine_id == 'whisper-cpp':
            if not exe_path or not Path(exe_path).is_file():
                raise RuntimeError('未找到 whisper.cpp 可执行文件')
            if not local_model or local_model.get('format') != 'ggml':
                raise RuntimeError('whisper.cpp 需要选择本地 GGML (.bin) 模型文件')
            out_base = wav_path.with_suffix('')
            cmd = [exe_path, '-m', local_model['path'], '-f', str(wav_path), '-osrt', '-of', str(out_base), '-pp', '-mc', '0', '-l', 'auto' if lang == 'auto' else lang]
            code, err_txt = self._run_subprocess_streaming(job_id, cmd, str(Path(exe_path).parent), duration, started_at, cancel_ev)
            if cancel_ev.is_set():
                return
            generated = Path(f'{out_base}.srt')
            if code != 0 or not generated.is_file():
                raise RuntimeError(err_txt or 'whisper.cpp 识别失败')
            shutil.move(str(generated), str(out_path))
            return

        if engine_id == 'faster-whisper':
            from faster_whisper import WhisperModel  # type: ignore
            if local_model and local_model.get('format') == 'ct2':
                model = WhisperModel(local_model['path'], device='auto', compute_type='auto', local_files_only=True)
            else:
                model = WhisperModel(mdl_ref, device='auto', compute_type='auto')
            segments, _info = model.transcribe(str(wav_path), language=None if lang == 'auto' else lang, vad_filter=True)
            lines: list[str] = []
            idx = 0
            for seg in segments:
                if cancel_ev.is_set():
                    return
                txt = (seg.text or '').strip()
                if not txt:
                    continue
                idx += 1
                lines.append(f'{idx}\n{format_srt_time(seg.start)} --> {format_srt_time(seg.end)}\n{txt}\n')
                elapsed = max(1, int(time.time() - started_at))
                pct = min(98, 20 + int((seg.end / duration) * 78)) if duration > 0 else min(95, 20 + idx // 4)
                self._update(job_id, progress=pct, segments=idx, last_ts=float(seg.end), elapsed_sec=elapsed, message=f'已识别 {idx} 条字幕 · 已耗时 {elapsed}s')
            out_path.write_text('\n'.join(lines), encoding='utf-8')
            return

        if engine_id == 'whisper-cli':
            whisper_bin = exe_path or shutil.which('whisper')
            if not whisper_bin:
                raise RuntimeError('未找到 whisper 命令')
            cmd = [whisper_bin, str(wav_path), '--model', mdl_ref, '--output_format', 'srt', '--output_dir', str(wav_path.parent)]
            if lang != 'auto':
                cmd += ['--language', lang]
            code, err_txt = self._run_subprocess_streaming(job_id, cmd, None, duration, started_at, cancel_ev)
            if cancel_ev.is_set():
                return
            generated = wav_path.with_suffix('.srt')
            if code != 0 or not generated.is_file():
                raise RuntimeError(err_txt or 'Whisper CLI 识别失败')
            shutil.move(str(generated), str(out_path))
            return

        raise RuntimeError(f'暂不支持的离线识别引擎：{engine_id}')
