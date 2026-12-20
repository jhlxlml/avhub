import json
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

from app.ai_subtitles import (
    AiSubtitleManager,
    clean_srt_entries,
    detect_ai_subtitle_engines,
    format_srt_time,
    normalize_openai_endpoint,
    parse_srt,
    render_bilingual_ass,
    shift_srt_timecode,
    translate_srt_file,
)


class AiSubtitlesTests(unittest.TestCase):
    def test_format_srt_time(self):
        self.assertEqual(format_srt_time(0), '00:00:00,000')
        self.assertEqual(format_srt_time(3661.25), '01:01:01,250')

    def test_detects_potplayer_engine_and_ct2_models(self):
        with tempfile.TemporaryDirectory() as tmp:
            pot = Path(tmp) / 'PotPlayer'
            (pot / 'Engine').mkdir(parents=True)
            (pot / 'Engine' / 'faster-whisper-xxl.exe').write_bytes(b'MZ')
            ct2 = pot / 'Model' / 'faster-whisper-small'
            ct2.mkdir(parents=True)
            (ct2 / 'model.bin').write_bytes(b'bin')
            (ct2 / 'config.json').write_text('{}', encoding='utf-8')
            info = detect_ai_subtitle_engines(str(pot))
            self.assertTrue(info['available'])
            self.assertTrue(any(e['id'] == 'faster-whisper-xxl' for e in info['engines']))
            self.assertTrue(any(m['name'] == 'faster-whisper-small' and m['format'] == 'ct2' for m in info['local_models']))

    def test_enqueue_completes_into_private_subtitle_dir_and_cleans_wav(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            data_dir = root / 'data'
            src = root / 'sample_movie.mp4'
            src.write_bytes(b'fake-mp4')
            done_ev = threading.Event()

            def fake_transcribe(wav_path: Path, out_path: Path, lang: str, mdl: str, _eng: str, _cancel: threading.Event):
                self.assertTrue(wav_path.is_file())
                out_path.write_text(f'1\n00:00:00,000 --> 00:00:02,000\nHello {lang} {mdl}\n', encoding='utf-8')
                done_ev.set()

            mgr = AiSubtitleManager(lambda: data_dir, lambda: None, transcriber=fake_transcribe)
            job = mgr.enqueue(7, 'Sample Movie', src, language='ja', model='small')
            self.assertTrue(done_ev.wait(timeout=5))
            for _ in range(30):
                st = mgr.status()
                cur = next((j for j in st['jobs'] if j['id'] == job['id']), None)
                if cur and cur['status'] == 'completed':
                    break
                time.sleep(0.05)
            self.assertIsNotNone(cur)
            self.assertEqual(cur['status'], 'completed')
            self.assertEqual(cur['output_name'], 'sample_movie.ai.ja.srt')
            out_file = Path(cur['output_path'])
            self.assertTrue(out_file.is_file())
            self.assertIn('Hello ja small', out_file.read_text(encoding='utf-8'))
            self.assertEqual(list((data_dir / 'tmp-ai-sub').glob('*.wav')), [])

    def test_llama_cpp_bilingual_translation(self):
        self.assertEqual(normalize_openai_endpoint('http://127.0.0.1:8080'), 'http://127.0.0.1:8080/v1/chat/completions')
        self.assertEqual(normalize_openai_endpoint('http://127.0.0.1:11434/v1'), 'http://127.0.0.1:11434/v1/chat/completions')

        class _Handler(BaseHTTPRequestHandler):
            def do_POST(self):
                length = int(self.headers.get('Content-Length', '0'))
                _ = self.rfile.read(length)
                body = json.dumps({
                    'choices': [{'message': {'content': '<think>plan</think>\n[1] 你好，世界\n[2] 欢迎观看'}}]
                }).encode('utf-8')
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, format, *args):
                pass

        srv = HTTPServer(('127.0.0.1', 0), _Handler)
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        try:
            with tempfile.TemporaryDirectory() as tmp:
                src = Path(tmp) / 'in.srt'
                dst = Path(tmp) / 'out.srt'
                src.write_text('1\n00:00:00,000 --> 00:00:02,000\nHello world\n\n2\n00:00:02,000 --> 00:00:04,000\nWelcome\n', encoding='utf-8')
                cnt = translate_srt_file(
                    src, dst, 'llama_cpp', 'zh-CN', True,
                    f'http://127.0.0.1:{srv.server_port}', 'qwen', '', threading.Event(),
                )
                self.assertEqual(cnt, 2)
                parsed = parse_srt(dst.read_text(encoding='utf-8'))
                self.assertEqual(len(parsed), 2)
                self.assertEqual(parsed[0][1], '你好，世界\nHello world')
                self.assertEqual(parsed[1][1], '欢迎观看\nWelcome')
                vtt = Path(tmp) / 'clip.vtt'
                vtt.write_text('WEBVTT\n\n00:01.000 --> 00:03.500\nHello world\n\n00:04.000 --> 00:06.000\nWelcome\n', encoding='utf-8')
                data_dir = Path(tmp) / 'data'
                mgr = AiSubtitleManager(lambda: data_dir, lambda: None)
                job = mgr.enqueue_translate_existing(9, 'Clip', vtt, 'llama_cpp', 'zh-CN', True, f'http://127.0.0.1:{srv.server_port}')
                for _ in range(40):
                    cur = next((j for j in mgr.status()['jobs'] if j['id'] == job['id']), None)
                    if cur and cur['status'] == 'completed':
                        break
                    time.sleep(0.05)
                self.assertIsNotNone(cur)
                self.assertEqual(cur['status'], 'completed')
                self.assertEqual(cur['output_name'], 'clip.bilingual.srt')
                self.assertTrue(Path(cur['output_path']).is_file())
                mono_file = Path(cur['output_path']).parent / 'clip.zh-cn.srt'
                self.assertTrue(mono_file.is_file())
                mono_parsed = parse_srt(mono_file.read_text(encoding='utf-8'))
                self.assertEqual(mono_parsed[0][1], '你好，世界')
        finally:
            srv.shutdown()
            srv.server_close()


    def test_clean_srt_entries_removes_hallucinations_and_loops(self):
        entries = [
            ('00:00:00,000 --> 00:00:02,000', 'ご視聴ありがとうございました。'),
            ('00:00:02,000 --> 00:00:04,000', '♪ ♪'),
            ('00:00:04,000 --> 00:00:06,000', 'はい'),
            ('00:00:06,000 --> 00:00:08,000', 'はい'),
            ('00:00:08,000 --> 00:00:10,000', 'はい'),
            ('00:00:10,000 --> 00:00:12,000', 'はい'),
            ('00:00:12,000 --> 00:00:14,000', 'Subtitles by Amara.org'),
            ('00:00:14,000 --> 00:00:16,000', '今日はいい天気ですね'),
        ]
        cleaned = clean_srt_entries(entries)
        self.assertEqual([t for _, t in cleaned], ['はい', 'はい', '今日はいい天気ですね'])

    def test_context_aware_llama_prompt_and_on_complete_callback(self):
        captured: list[dict] = []

        class _CtxHandler(BaseHTTPRequestHandler):
            def do_POST(self):
                length = int(self.headers.get('Content-Length', '0'))
                payload = json.loads(self.rfile.read(length).decode('utf-8'))
                captured.append(payload)
                user_text = payload['messages'][1]['content']
                nums = [int(n) for n in __import__('re').findall(r'^\[(\d+)\]', user_text, flags=__import__('re').M)]
                reply = '\n'.join(f'[{n}] 译文{n}' for n in nums)
                body = json.dumps({'choices': [{'message': {'content': reply}}]}).encode('utf-8')
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, format, *args):
                pass

        srv = HTTPServer(('127.0.0.1', 0), _CtxHandler)
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        try:
            with tempfile.TemporaryDirectory() as tmp:
                src = Path(tmp) / 'multi.srt'
                dst = Path(tmp) / 'out.srt'
                # 14 lines -> 2 batches (12 + 2) so second batch receives prev_context
                lines = [f'{i}\n00:00:{i:02d},000 --> 00:00:{i:02d},500\nLine {i}\n' for i in range(1, 15)]
                src.write_text('\n'.join(lines), encoding='utf-8')
                cnt = translate_srt_file(
                    src, dst, 'llama_cpp', 'zh-CN', False,
                    f'http://127.0.0.1:{srv.server_port}', '', '', threading.Event(),
                    context_title='Starlight Story',
                    context_actors=['Alice', 'Bob'],
                    custom_prompt='口语自然，保留敬语',
                )
                self.assertEqual(cnt, 14)
                self.assertEqual(len(captured), 2)
                sys_msg = captured[0]['messages'][0]['content']
                self.assertIn('Starlight Story', sys_msg)
                self.assertIn('Alice、Bob', sys_msg)
                self.assertIn('口语自然，保留敬语', sys_msg)
                self.assertEqual(captured[0].get('chat_template_kwargs'), {'enable_thinking': False})
                self.assertEqual(captured[0].get('reasoning_budget'), 0)
                self.assertGreaterEqual(int(captured[0].get('max_tokens', 0)), 512)
                second_user = captured[1]['messages'][1]['content']
                self.assertIn('原文：Line 8 -> 译文：译文8', second_user)

                completed_cb: list[tuple[int, str]] = []
                data_dir = Path(tmp) / 'data'
                mgr = AiSubtitleManager(
                    lambda: data_dir,
                    lambda: None,
                    on_complete=lambda mid, p: completed_cb.append((mid, p)),
                )
                job = mgr.enqueue_translate_existing(
                    42, 'Starlight Story', src, 'llama_cpp', 'zh-CN', False,
                    f'http://127.0.0.1:{srv.server_port}', auto_set_default=True,
                )
                for _ in range(40):
                    cur = next((j for j in mgr.status()['jobs'] if j['id'] == job['id']), None)
                    if cur and cur['status'] == 'completed':
                        break
                    time.sleep(0.05)
                self.assertEqual(len(completed_cb), 1)
                self.assertEqual(completed_cb[0][0], 42)
        finally:
            srv.shutdown()
            srv.server_close()


    def test_retry_translate_preserves_whisper_srt_and_resumes_checkpoint(self):
        fail_on_second_call = {'should_fail': True, 'calls': 0}

        class _FlakyHandler(BaseHTTPRequestHandler):
            def do_POST(self):
                length = int(self.headers.get('Content-Length', '0'))
                payload = json.loads(self.rfile.read(length).decode('utf-8'))
                fail_on_second_call['calls'] += 1
                if fail_on_second_call['should_fail'] and fail_on_second_call['calls'] == 2:
                    self.send_response(503)
                    self.end_headers()
                    return
                user_text = payload['messages'][1]['content']
                nums = [int(n) for n in __import__('re').findall(r'^\[(\d+)\]', user_text, flags=__import__('re').M)]
                reply = '\n'.join(f'[{n}] 续译{n}' for n in nums)
                body = json.dumps({'choices': [{'message': {'content': reply}}]}).encode('utf-8')
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, format, *args):
                pass

        srv = HTTPServer(('127.0.0.1', 0), _FlakyHandler)
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        try:
            with tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                data_dir = root / 'data'
                src_video = root / 'demo.mp4'
                src_video.write_bytes(b'fake-mp4')
                whisper_calls = {'n': 0}

                def fake_transcribe(_wav: Path, out_path: Path, _lang: str, _mdl: str, _eng: str, _cancel: threading.Event):
                    whisper_calls['n'] += 1
                    lines = [f'{i}\n00:00:{i:02d},000 --> 00:00:{i:02d},500\nLine {i}\n' for i in range(1, 15)]
                    out_path.write_text('\n'.join(lines), encoding='utf-8')

                mgr = AiSubtitleManager(lambda: data_dir, lambda: None, transcriber=fake_transcribe)
                job = mgr.enqueue(
                    55, 'Demo', src_video, language='ja', model='small',
                    translate_provider='llama_cpp', target_lang='zh-CN', bilingual=False,
                    llama_url=f'http://127.0.0.1:{srv.server_port}',
                )
                cur = None
                for _ in range(50):
                    cur = next((j for j in mgr.status()['jobs'] if j['id'] == job['id']), None)
                    if cur and cur['status'] == 'failed':
                        break
                    time.sleep(0.05)
                self.assertIsNotNone(cur)
                self.assertEqual(cur['status'], 'failed')
                self.assertEqual(cur['failed_stage'], 'translating')
                self.assertTrue(cur['can_retry_translate'])
                self.assertTrue(Path(cur['output_path']).is_file())
                self.assertEqual(whisper_calls['n'], 1)
                self.assertEqual(fail_on_second_call['calls'], 2)

                # Now server recovers; retry_translate should NOT re-run Whisper and should resume from batch 2 (only 1 more call)
                fail_on_second_call['should_fail'] = False
                retry_job = mgr.retry_translate(job['id'])
                rcur = None
                for _ in range(50):
                    rcur = next((j for j in mgr.status()['jobs'] if j['id'] == retry_job['id']), None)
                    if rcur and rcur['status'] == 'completed':
                        break
                    time.sleep(0.05)
                self.assertIsNotNone(rcur)
                self.assertEqual(rcur['status'], 'completed')
                self.assertEqual(whisper_calls['n'], 1)
                self.assertEqual(fail_on_second_call['calls'], 3)
                parsed = parse_srt(Path(rcur['output_path']).read_text(encoding='utf-8'))
                self.assertEqual(len(parsed), 14)
                self.assertEqual(parsed[0][1], '续译1')
                self.assertEqual(parsed[13][1], '续译6')
        finally:
            srv.shutdown()
            srv.server_close()


    def test_managed_engine_zip_and_model_install_auto_detected(self):
        import io
        import zipfile

        zip_buf = io.BytesIO()
        with zipfile.ZipFile(zip_buf, 'w') as zf:
            zf.writestr('Release/main.exe', b'MZ-deprecated-stub')
            zf.writestr('Release/whisper-cli.exe', b'MZ-fake-exe')
            zf.writestr('Release/whisper.dll', b'MZ-fake-dll')
            zf.writestr('../evil.exe', b'ignored')
        zip_bytes = zip_buf.getvalue()
        model_bytes = b'GGML' + (b'\x00' * 1024)

        class _AssetHandler(BaseHTTPRequestHandler):
            def do_GET(self):
                body = zip_bytes if self.path.endswith('.zip') else model_bytes
                self.send_response(200)
                self.send_header('Content-Type', 'application/octet-stream')
                self.send_header('Content-Length', str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, format, *args):
                pass

        srv = HTTPServer(('127.0.0.1', 0), _AssetHandler)
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        try:
            with tempfile.TemporaryDirectory() as tmp:
                data_dir = Path(tmp) / 'data'
                mgr = AiSubtitleManager(lambda: data_dir, lambda: None)
                mgr.start_install('engine', 'whisper-cpp-cpu', url_override=f'http://127.0.0.1:{srv.server_port}/engine.zip')
                st = None
                for _ in range(50):
                    st = mgr.status()
                    if st['install']['job'] and st['install']['job']['status'] == 'completed':
                        break
                    time.sleep(0.05)
                self.assertIsNotNone(st)
                self.assertEqual(st['install']['job']['status'], 'completed')
                self.assertTrue((data_dir / 'whisper' / 'engine' / 'cpu' / 'whisper-cli.exe').is_file())
                self.assertFalse((data_dir / 'whisper' / 'engine' / 'cpu' / 'main.exe').exists())
                self.assertFalse((data_dir / 'whisper' / 'engine' / 'evil.exe').exists())
                # Even if a deprecated main.exe already exists next to whisper-cli.exe, ignore it
                (data_dir / 'whisper' / 'engine' / 'cpu' / 'main.exe').write_bytes(b'MZ-deprecated')
                st_again = mgr.status()
                resolved_data = str(data_dir.resolve()).lower()
                managed_engs = [e for e in st_again['engines'] if resolved_data in e.get('path', '').lower()]
                self.assertEqual(len(managed_engs), 1)
                self.assertTrue(managed_engs[0]['path'].lower().endswith('whisper-cli.exe'))
                self.assertTrue(any(e['id'] == 'whisper-cpp-cpu' and e['installed'] for e in st['install']['engines']))

                mgr.start_install('model', 'ggml-small', url_override=f'http://127.0.0.1:{srv.server_port}/ggml-small.bin')
                for _ in range(50):
                    st = mgr.status()
                    if st['install']['job'] and st['install']['job']['target_id'] == 'ggml-small' and st['install']['job']['status'] == 'completed':
                        break
                    time.sleep(0.05)
                self.assertEqual(st['install']['job']['status'], 'completed')
                self.assertTrue((data_dir / 'whisper' / 'models' / 'ggml-small.bin').is_file())
                self.assertTrue(any(m['id'] == 'ggml-small' and m['installed'] for m in st['install']['models']))
        finally:
            srv.shutdown()
            srv.server_close()


    def test_bilingual_ass_render_time_shift_and_missing_line_repair(self):
        self.assertEqual(
            shift_srt_timecode('00:00:01,500 --> 00:00:03,000', -500),
            '00:00:01,000 --> 00:00:02,500',
        )
        ass_text = render_bilingual_ass([('00:00:01,000 --> 00:00:03,500', '你好世界', 'Hello world')])
        self.assertIn('[V4+ Styles]', ass_text)
        self.assertIn('Dialogue: 0,0:00:01.00,0:00:03.50,Primary,,0,0,0,,你好世界\\N{\\rSecondary}Hello world', ass_text)

        calls = {'n': 0}

        class _SkipOnceHandler(BaseHTTPRequestHandler):
            def do_POST(self):
                length = int(self.headers.get('Content-Length', '0'))
                _ = self.rfile.read(length)
                calls['n'] += 1
                # First call intentionally skips [2], repair pass translates [1]
                reply = '[1] 你好' if calls['n'] == 1 else '[1] 谢谢'
                body = json.dumps({'choices': [{'message': {'content': reply}}]}).encode('utf-8')
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, format, *args):
                pass

        srv = HTTPServer(('127.0.0.1', 0), _SkipOnceHandler)
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        try:
            with tempfile.TemporaryDirectory() as tmp:
                src = Path(tmp) / 'ja.srt'
                dst_ass = Path(tmp) / 'ja.bilingual.ass'
                dst_mono = Path(tmp) / 'ja.zh-cn.srt'
                src.write_text('1\n00:00:00,000 --> 00:00:02,000\nこんにちは\n\n2\n00:00:02,000 --> 00:00:04,000\nありがとう\n', encoding='utf-8')
                cnt = translate_srt_file(
                    src, dst_ass, 'llama_cpp', 'zh-CN', True,
                    f'http://127.0.0.1:{srv.server_port}', '', '', threading.Event(),
                    mono_dst_srt=dst_mono, bilingual_ass=True,
                )
                self.assertEqual(cnt, 2)
                self.assertEqual(calls['n'], 2)
                ass_out = dst_ass.read_text(encoding='utf-8')
                self.assertIn('谢谢\\N{\\rSecondary}ありがとう', ass_out)
                mono_parsed = parse_srt(dst_mono.read_text(encoding='utf-8'))
                self.assertEqual(mono_parsed[1][1], '谢谢')
        finally:
            srv.shutdown()
            srv.server_close()


    def test_resolve_whisper_release_skips_empty_tag_and_picks_cuda12_x64(self):
        from app.ai_subtitles import _resolve_whisper_engine_asset

        fake_releases = [
            {'tag_name': 'v1.9.6', 'assets': []},
            {
                'tag_name': 'b5907',
                'assets': [
                    {'name': 'whisper-bin-win-cuda-13.5-arm64.zip', 'browser_download_url': 'https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-win-cuda-13.5-arm64.zip'},
                    {'name': 'whisper-bin-win-cuda-11.8.0-x64.zip', 'browser_download_url': 'https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-win-cuda-11.8.0-x64.zip'},
                    {'name': 'whisper-bin-win-cuda-12.4.0-x64.zip', 'browser_download_url': 'https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-win-cuda-12.4.0-x64.zip'},
                    {'name': 'whisper-bin-x64.zip', 'browser_download_url': 'https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-x64.zip'},
                ],
            },
        ]

        class _RelHandler(BaseHTTPRequestHandler):
            def do_GET(self):
                body = json.dumps(fake_releases).encode('utf-8')
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, format, *args):
                pass

        srv = HTTPServer(('127.0.0.1', 0), _RelHandler)
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        try:
            url_cuda, name_cuda = _resolve_whisper_engine_asset('cuda', f'http://127.0.0.1:{srv.server_port}/releases')
            self.assertEqual(name_cuda, 'whisper-bin-win-cuda-12.4.0-x64.zip')
            self.assertIn('/b5907/', url_cuda)
            url_cpu, name_cpu = _resolve_whisper_engine_asset('cpu', f'http://127.0.0.1:{srv.server_port}/releases')
            self.assertEqual(name_cpu, 'whisper-bin-x64.zip')
            self.assertIn('/b5907/', url_cpu)
        finally:
            srv.shutdown()
            srv.server_close()


    def test_subtitle_fulltext_search_incremental_and_dedup(self):
        import sqlite3
        from app.subtitle_search import search_subtitles

        with tempfile.TemporaryDirectory() as tmp:
            data_dir = Path(tmp) / 'data'
            sub_dir = data_dir / 'subtitles' / '101'
            sub_dir.mkdir(parents=True)
            (sub_dir / 'film.bilingual.srt').write_text(
                '1\n00:01:20,000 --> 00:01:23,000\n今天天气真不错\n今日はいい天気\n\n'
                '2\n00:05:10,000 --> 00:05:12,000\n谢谢光临\nありがとう\n',
                encoding='utf-8',
            )
            (sub_dir / 'film.zh-cn.srt').write_text(
                '1\n00:01:20,500 --> 00:01:23,000\n今天天气真不错\n',
                encoding='utf-8',
            )
            conn = sqlite3.connect(':memory:')
            conn.row_factory = sqlite3.Row
            conn.execute('CREATE TABLE media(id INTEGER PRIMARY KEY, title TEXT, name TEXT, missing INTEGER DEFAULT 0)')
            conn.execute('CREATE TABLE media_catalog_meta(media_id INTEGER PRIMARY KEY, localized_title TEXT)')
            conn.execute("INSERT INTO media(id, title, name, missing) VALUES(101, 'Demo Film', 'demo.mp4', 0)")
            conn.execute("INSERT INTO media_catalog_meta(media_id, localized_title) VALUES(101, '测试电影')")

            hits = search_subtitles(conn, data_dir, '天气真不错', force_sync=True)
            # Both bilingual & zh-cn hit around 80s -> deduplicated into 1 hit
            self.assertEqual(len(hits), 1)
            self.assertEqual(hits[0]['media_id'], 101)
            self.assertEqual(hits[0]['title'], '测试电影')
            self.assertGreaterEqual(hits[0]['start_sec'], 80.0)

            hits_ja = search_subtitles(conn, data_dir, 'ありがとう', force_sync=True)
            self.assertEqual(len(hits_ja), 1)
            self.assertEqual(hits_ja[0]['start_sec'], 310.0)
            conn.close()


if __name__ == '__main__':
    unittest.main()
