import base64
import json
import shutil
import tempfile
import unittest
from pathlib import Path

from fastapi import HTTPException
import test_stability
from app import main as m


class LocalSidecarAndSubtitlesTests(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix='avhub-sidecar-test-'))
        with m.connection() as db:
            db.execute('DELETE FROM media_actors')
            db.execute('DELETE FROM actors')
            db.execute('DELETE FROM media_catalog_meta')
            db.execute('DELETE FROM media')
            video = self.tmp / 'SSIS-001.mp4'
            video.write_bytes(b'fake-video')
            self.video_path = video
            db.execute(
                'INSERT INTO media(id,path,name,title,ext,size,duration,width,height,created_at,updated_at) '
                'VALUES(1,?,?,?,?,?,?,?,?,0,0)',
                (str(video), video.name, 'SSIS-001', '.mp4', 1024, 120.0, 1920, 1080),
            )

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)
        shutil.rmtree(m.DATA / 'subtitles' / '1', ignore_errors=True)

    def test_parse_local_nfo_jav_and_rejects_xxe(self):
        nfo = self.tmp / 'SSIS-001.nfo'
        nfo.write_text(
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<movie>'
            '<title>Sample Title</title>'
            '<num>ssis-001</num>'
            '<plot>Test overview</plot>'
            '<premiered>2025-06-15</premiered>'
            '<studio>S1</studio>'
            '<genre>Drama</genre>'
            '<actor><name>Actor A</name></actor>'
            '</movie>',
            encoding='utf-8',
        )
        parsed = m._parse_local_nfo(nfo)
        self.assertIsNotNone(parsed)
        self.assertEqual(parsed['media_type'], 'jav')
        self.assertEqual(parsed['number'], 'SSIS-001')
        self.assertEqual(parsed['year'], 2025)
        self.assertEqual(parsed['actors'], ['Actor A'])
        self.assertEqual(parsed['genres'], ['Drama'])

        xxe = self.tmp / 'xxe.nfo'
        xxe.write_text('<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><movie><title>&xxe;</title></movie>', encoding='utf-8')
        self.assertIsNone(m._parse_local_nfo(xxe))

    def test_ingest_local_sidecar_backfills_without_overwriting_matched_or_mutating_source(self):
        nfo = self.tmp / 'SSIS-001.nfo'
        nfo.write_text('<movie><title>Backfilled Title</title><num>SSIS-001</num><genre>Tag1</genre></movie>', encoding='utf-8')
        poster = self.tmp / 'SSIS-001-poster.jpg'
        poster.write_bytes(b'\xff\xd8\xff\xe0' + b'\x00' * 32)
        before_files = sorted(p.name for p in self.tmp.iterdir())

        with m.connection() as db:
            m.ingest_local_sidecar_metadata(db, 1, self.video_path)
            meta = db.execute('SELECT media_type, metadata_status, number FROM media_catalog_meta WHERE media_id=1').fetchone()
            media_row = db.execute('SELECT custom_cover, tags FROM media WHERE id=1').fetchone()
            cover = media_row['custom_cover']
            tags = json.loads(media_row['tags'] or '[]')

        self.assertEqual(meta['media_type'], 'jav')
        self.assertEqual(meta['metadata_status'], 'matched')
        self.assertEqual(meta['number'], 'SSIS-001')
        self.assertIn('Tag1', tags)
        self.assertTrue(cover and cover.startswith('covers/') and (m.DATA / cover).is_file())
        self.assertEqual(sorted(p.name for p in self.tmp.iterdir()), before_files)

        # Updating NFO must NOT overwrite already-matched metadata
        nfo.write_text('<movie><title>Changed Title</title><num>SSIS-999</num></movie>', encoding='utf-8')
        with m.connection() as db:
            m.ingest_local_sidecar_metadata(db, 1, self.video_path)
            meta2 = db.execute('SELECT number FROM media_catalog_meta WHERE media_id=1').fetchone()
        self.assertEqual(meta2['number'], 'SSIS-001')

    def test_attach_subtitle_stores_in_app_data_and_validates_inputs(self):
        payload = base64.b64encode(b'1\n00:00:01,000 --> 00:00:02,000\nHello\n').decode('ascii')
        res = m.attach_media_subtitle(1, m.AttachSubtitleInput(name='zh-hans.srt', content_base64=payload))
        self.assertTrue(res['ok'])
        self.assertEqual(res['name'], 'zh-hans.srt')
        attached = m.attached_subtitles(1)
        self.assertEqual(len(attached), 1)
        self.assertTrue(Path(attached[0]['path']).is_file())
        self.assertEqual(Path(attached[0]['path']).parent, m.DATA / 'subtitles' / '1')

        with self.assertRaises(HTTPException) as ctx:
            m.attach_media_subtitle(1, m.AttachSubtitleInput(name='bad.exe', content_base64=payload))
        self.assertEqual(ctx.exception.status_code, 400)

        with self.assertRaises(HTTPException) as ctx2:
            m.attach_media_subtitle(1, m.AttachSubtitleInput(name='bad.srt', content_base64='!!!not-base64!!!'))
        self.assertEqual(ctx2.exception.status_code, 400)

        del_res = m.delete_attached_subtitle(1, 'zh-hans.srt')
        self.assertTrue(del_res['ok'])
        self.assertEqual(m.attached_subtitles(1), [])
        with self.assertRaises(HTTPException) as ctx3:
            m.delete_attached_subtitle(1, '../escape.srt')
        self.assertEqual(ctx3.exception.status_code, 400)


if __name__ == '__main__':
    unittest.main()
