"""Offline AI subtitle generation via local Whisper / faster-whisper engines.

Strictly read-only on original media files: extracts audio into an
application-owned temporary directory, writes the generated .srt into
DATA/subtitles/<media_id>/, and removes the temporary audio file on exit.
"""
from __future__ import annotations

import importlib.util
import queue
import re
import shutil
import subprocess
import sys
import threading
import time
import uuid
from pathlib import Path
from typing import Any, Callable

ALLOWED_LANGUAGES = {'auto', 'ja', 'en', 'zh', 'ko'}
ALLOWED_MODELS = {'tiny', 'base', 'small', 'medium', 'large-v3'}


def format_srt_time(seconds: float) -> str:
    ms_total = max(0, int(round(seconds * 1000)))
    h, rem = divmod(ms_total, 3_600_000)
    m, rem = divmod(rem, 60_000)
    s, ms = divmod(rem, 1000)
    return f'{h:02d}:{m:02d}:{s:02d},{ms:03d}'


def detect_ai_subtitle_engines() -> dict[str, Any]:
    engines: list[dict[str, str]] = []
    if importlib.util.find_spec('faster_whisper') is not None:
        engines.append({'id': 'faster-whisper', 'label': 'faster-whisper (Python)'})
    whisper_bin = shutil.which('whisper')
    if whisper_bin:
        engines.append({'id': 'whisper-cli', 'label': 'OpenAI Whisper CLI', 'path': whisper_bin})
    cpp_bin = shutil.which('whisper-cli') or shutil.which('whisper-cpp')
    if cpp_bin:
        engines.append({'id': 'whisper-cpp', 'label': 'whisper.cpp CLI', 'path': cpp_bin})
    available = len(engines) > 0
    return {
        'available': available,
        'engine': engines[0]['id'] if available else None,
        'engines': engines,
        'hint': '' if available else '未检测到本地 Whisper 引擎；可在 Python 环境中运行 `pip install faster-whisper`（推荐，支持 CPU/CUDA 离线识别）或安装 OpenAI Whisper CLI 后即可使用。',
    }


class AiSubtitleManager:
    def __init__(
        self,
        data_dir_fn: Callable[[], Path],
        ffmpeg_fn: Callable[[], str | None],
        transcriber: Callable[[Path, Path, str, str, str, threading.Event], None] | None = None,
    ):
        self._data_dir_fn = data_dir_fn
        self._ffmpeg_fn = ffmpeg_fn
        self._custom_transcriber = transcriber
        self._lock = threading.Lock()
        self._jobs: dict[str, dict[str, Any]] = {}
        self._order: list[str] = []
        self._cancels: dict[str, threading.Event] = {}
        self._queue: queue.Queue[str] = queue.Queue()
        self._worker: threading.Thread | None = None

    def _ensure_worker(self) -> None:
        if self._worker and self._worker.is_alive():
            return
        self._worker = threading.Thread(target=self._run_loop, name='avhub-ai-sub', daemon=True)
        self._worker.start()

    def status(self) -> dict[str, Any]:
        info = detect_ai_subtitle_engines()
        with self._lock:
            jobs = [dict(self._jobs[jid]) for jid in reversed(self._order[-30:]) if jid in self._jobs]
        return {**info, 'jobs': jobs}

    def enqueue(self, media_id: int, title: str, source_path: Path, language: str = 'auto', model: str = 'small') -> dict[str, Any]:
        lang = language if language in ALLOWED_LANGUAGES else 'auto'
        mdl = model if model in ALLOWED_MODELS else 'small'
        if not self._custom_transcriber:
            info = detect_ai_subtitle_engines()
            if not info['available']:
                raise RuntimeError(info['hint'])
        job_id = uuid.uuid4().hex[:16]
        now = time.time()
        job = {
            'id': job_id,
            'media_id': media_id,
            'title': title,
            'language': lang,
            'model': mdl,
            'status': 'queued',
            'progress': 0,
            'message': '排队等待提取音轨…',
            'output_name': '',
            'output_path': '',
            'error': '',
            'created_at': now,
            'finished_at': None,
            '_source': str(source_path),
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
            source_path = Path(job['_source'])
            media_id = int(job['media_id'])
            lang = str(job['language'])
            mdl = str(job['model'])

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
            self._update(job_id, status='extracting', progress=15, message='正在无损提取 16kHz 语音轨道…')
            if self._custom_transcriber:
                wav_path.write_bytes(b'RIFF')
            else:
                ffmpeg = self._ffmpeg_fn()
                if not ffmpeg:
                    raise RuntimeError('未找到 FFmpeg，无法提取音轨')
                proc = subprocess.Popen(
                    [ffmpeg, '-hide_banner', '-loglevel', 'error', '-y', '-i', str(source_path), '-vn', '-ac', '1', '-ar', '16000', '-f', 'wav', str(wav_path)],
                    stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
                    creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0),
                )
                while proc.poll() is None:
                    if cancel_ev.is_set():
                        proc.terminate()
                        self._update(job_id, status='cancelled', message='已取消', finished_at=time.time())
                        return
                    time.sleep(0.2)
                if proc.returncode != 0 or not wav_path.is_file():
                    err_txt = (proc.stderr.read().decode('utf-8', errors='replace') if proc.stderr else '').strip()
                    raise RuntimeError(err_txt or 'FFmpeg 提取音轨失败')

            if cancel_ev.is_set():
                self._update(job_id, status='cancelled', message='已取消', finished_at=time.time())
                return

            self._update(job_id, status='transcribing', progress=45, message=f'正在离线识别语音（模型 {mdl}）…')
            if self._custom_transcriber:
                self._custom_transcriber(wav_path, out_path, lang, mdl, 'custom', cancel_ev)
            else:
                info = detect_ai_subtitle_engines()
                if not info['available']:
                    raise RuntimeError(info['hint'])
                engine_id = str(info['engine'])
                self._run_engine(engine_id, wav_path, out_path, lang, mdl, cancel_ev)

            if cancel_ev.is_set():
                out_path.unlink(missing_ok=True)
                self._update(job_id, status='cancelled', message='已取消', finished_at=time.time())
                return
            if not out_path.is_file() or out_path.stat().st_size == 0:
                raise RuntimeError('语音识别未生成有效字幕内容')
            self._update(
                job_id,
                status='completed',
                progress=100,
                message=f'已生成离线字幕：{out_name}',
                output_name=out_name,
                output_path=str(out_path),
                finished_at=time.time(),
            )
        finally:
            wav_path.unlink(missing_ok=True)

    def _run_engine(self, engine_id: str, wav_path: Path, out_path: Path, lang: str, mdl: str, cancel_ev: threading.Event) -> None:
        if engine_id == 'faster-whisper':
            from faster_whisper import WhisperModel  # type: ignore
            model = WhisperModel(mdl, device='auto', compute_type='auto')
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
            out_path.write_text('\n'.join(lines), encoding='utf-8')
            return

        if engine_id == 'whisper-cli':
            whisper_bin = shutil.which('whisper')
            if not whisper_bin:
                raise RuntimeError('未找到 whisper 命令')
            cmd = [whisper_bin, str(wav_path), '--model', mdl, '--output_format', 'srt', '--output_dir', str(wav_path.parent)]
            if lang != 'auto':
                cmd += ['--language', lang]
            proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
            while proc.poll() is None:
                if cancel_ev.is_set():
                    proc.terminate()
                    return
                time.sleep(0.25)
            generated = wav_path.with_suffix('.srt')
            if proc.returncode != 0 or not generated.is_file():
                err_txt = (proc.stderr.read().decode('utf-8', errors='replace') if proc.stderr else '').strip()
                raise RuntimeError(err_txt or 'Whisper CLI 识别失败')
            shutil.move(str(generated), str(out_path))
            return

        raise RuntimeError(f'暂不支持的离线识别引擎：{engine_id}')
