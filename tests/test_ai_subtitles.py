import tempfile
import threading
import time
import unittest
from pathlib import Path

from app.ai_subtitles import AiSubtitleManager, format_srt_time


class AiSubtitlesTests(unittest.TestCase):
    def test_format_srt_time(self):
        self.assertEqual(format_srt_time(0), '00:00:00,000')
        self.assertEqual(format_srt_time(3661.25), '01:01:01,250')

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


if __name__ == '__main__':
    unittest.main()
