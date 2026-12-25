import json
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

from app.ai_curator import curate_media_with_llama, parse_natural_query_with_llama


class AiCuratorTests(unittest.TestCase):
    def test_translate_overview_suggest_tags_and_summarize_note(self):
        replies = [
            '<think>thinking</think>这是一段自然流畅的中文简介。',
            '科幻, 悬疑, 治愈、高燃, 已有标签',
            '• 节奏紧凑，悬念层层递进\n• 视觉与配乐极具沉浸感',
            '{"category":"all","query":"","resolution":"4K","watch":"unwatched","subtitles":"zh","ratingFilter":"5","hdrOnly":"yes","durationBand":"long","genre":"悬疑","actor":"Alice","maker":"","date":"2024-01-01","summary":"2024年后未看4K中字5星悬疑长片"}',
        ]
        idx = {'i': 0}
        seen_prompts: list[str] = []

        class _Handler(BaseHTTPRequestHandler):
            def do_POST(self):
                length = int(self.headers.get('Content-Length', '0'))
                payload = json.loads(self.rfile.read(length).decode('utf-8'))
                seen_prompts.append(payload['messages'][1]['content'])
                reply = replies[min(idx['i'], len(replies) - 1)]
                idx['i'] += 1
                body = json.dumps({'choices': [{'message': {'content': reply}}]}).encode('utf-8')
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
            url = f'http://127.0.0.1:{srv.server_port}'
            with tempfile.TemporaryDirectory() as tmp:
                data_dir = Path(tmp) / 'data'
                sub_dir = data_dir / 'subtitles' / '77'
                sub_dir.mkdir(parents=True)
                (sub_dir / 'film.zh-cn.srt').write_text(
                    '1\n00:00:05,000 --> 00:00:08,000\n飞船即将跃迁至未知星域\n',
                    encoding='utf-8',
                )
                r1 = curate_media_with_llama(
                    'translate_overview', 'Starlight', 'A journey across stars.', ['Alice'], ['已有标签'], data_dir, 77, url
                )
                self.assertEqual(r1['overview'], '这是一段自然流畅的中文简介。')

                r2 = curate_media_with_llama(
                    'suggest_tags', 'Starlight', 'A journey across stars.', ['Alice'], ['已有标签'], data_dir, 77, url
                )
                self.assertEqual(r2['tags'], ['科幻', '悬疑', '治愈', '高燃'])
                self.assertIn('飞船即将跃迁至未知星域', seen_prompts[1])

                r3 = curate_media_with_llama(
                    'summarize_note', 'Starlight', 'A journey across stars.', ['Alice'], ['已有标签'], data_dir, 77, url
                )
                self.assertIn('节奏紧凑', r3['summary'])

                r4 = parse_natural_query_with_llama(
                    '2024年后Alice主演未看的4K中文字幕5星悬疑长片', url, available_genres=['悬疑', '科幻']
                )
                self.assertEqual(r4['resolution'], '4K')
                self.assertEqual(r4['watch'], 'unwatched')
                self.assertEqual(r4['subtitles'], 'zh')
                self.assertEqual(r4['ratingFilter'], '5')
                self.assertEqual(r4['hdrOnly'], 'yes')
                self.assertEqual(r4['actor'], 'Alice')
                self.assertEqual(r4['date'], '2024-01-01')
        finally:
            srv.shutdown()
            srv.server_close()


if __name__ == '__main__':
    unittest.main()
