"""Regression tests for Cinema OS catalog filtering, sorting, actors, facets, and HD thumbs."""
import json
import os
import time
import unittest
from pathlib import Path
from unittest.mock import patch

import test_correctness as fixture
from app import catalog_schema, main as m


class CinemaCatalogApiTests(unittest.TestCase):
    def setUp(self):
        fixture.CorrectnessTests.setUp(self)
        with m.connection() as db:
            db.execute('INSERT INTO roots(id,path,added_at) VALUES(1,?,0)', (str(self.folder),))
            db.executemany(
                '''INSERT INTO media(id,path,root_id,name,title,kind,ext,size,duration,width,height,
                   created_at,updated_at,tags,favorite,missing,modified)
                   VALUES(?,?,1,?,?,?,'.mp4',1024,3600,1920,1080,?,0,?,0,0,?)''',
                [
                    (101, str(self.folder / 'alpha.mp4'), 'alpha.mp4', 'Raw Alpha', 'video', 100, json.dumps(['剧情', '精选'], ensure_ascii=False), 100),
                    (102, str(self.folder / 'beta.mp4'), 'beta.mp4', 'Raw Beta', 'video', 200, json.dumps(['喜剧'], ensure_ascii=False), 200),
                    (103, str(self.folder / 'gamma.mp4'), 'gamma.mp4', 'Raw Gamma', 'movie', 300, json.dumps(['动作'], ensure_ascii=False), 300),
                ],
            )
            catalog_schema.bind_catalog(
                db,
                101,
                catalog_schema.CatalogBindInput(
                    media_type='jav',
                    metadata_status='matched',
                    number='SSIS-001',
                    normalized_number='SSIS001',
                    maker='S1',
                    label='S1 NO.1 STYLE',
                    studio='S1',
                    release_date='2024-06-01',
                    localized_title='中文片名甲',
                    year=2024,
                    actors=[{'name': '三上悠亚', 'category': 'jav', 'aliases': ['Yua Mikami']}],
                    source_records=[{'provider': 'javdb', 'external_id': 'ssis001', 'fields': {'seriesName': 'S1经典系列'}}],
                ),
            )
            catalog_schema.bind_catalog(
                db,
                102,
                catalog_schema.CatalogBindInput(
                    media_type='jav',
                    metadata_status='matched',
                    number='ABW-200',
                    normalized_number='ABW200',
                    maker='Prestige',
                    label='ABSOLUTELY WONDERFUL',
                    studio='Prestige',
                    release_date='2023-02-15',
                    localized_title='中文片名乙',
                    year=2023,
                    actors=[{'name': '凉森玲梦', 'category': 'jav', 'aliases': []}],
                    source_records=[{'provider': 'javdb', 'external_id': 'abw200', 'fields': {'seriesName': 'ABW系列'}}],
                ),
            )

    def test_media_filters_and_enrichment(self):
        jav = m.media(media_type='jav', page=1, page_size=24)
        self.assertEqual({item['id'] for item in jav['items']}, {101, 102})
        self.assertEqual(jav['items'][0]['catalog_media_type'], 'jav')

        unmatched = m.media(metadata_status='unmatched', page=1, page_size=24)
        self.assertIn(103, {item['id'] for item in unmatched['items']})
        self.assertNotIn(101, {item['id'] for item in unmatched['items']})

        by_genre = m.media(genre='精选', page=1, page_size=24)
        self.assertEqual([item['id'] for item in by_genre['items']], [101])

        by_actor = m.media(actor='三上悠亚', page=1, page_size=24)
        self.assertEqual([item['id'] for item in by_actor['items']], [101])

        by_maker = m.media(maker='Prestige', page=1, page_size=24)
        self.assertEqual([item['id'] for item in by_maker['items']], [102])

        by_label = m.media(label='S1 NO.1 STYLE', page=1, page_size=24)
        self.assertEqual([item['id'] for item in by_label['items']], [101])

        by_series = m.media(series='S1经典系列', page=1, page_size=24)
        self.assertEqual([item['id'] for item in by_series['items']], [101])

        by_date = m.media(date_from='2024-01-01', page=1, page_size=24)
        self.assertEqual([item['id'] for item in by_date['items']], [101])

    def test_search_matches_catalog_number_and_localized_title(self):
        by_number = m.media(q='SSIS-001', page=1, page_size=24)
        self.assertEqual([item['id'] for item in by_number['items']], [101])

        by_norm = m.media(q='ABW200', page=1, page_size=24)
        self.assertEqual([item['id'] for item in by_norm['items']], [102])

        by_localized = m.media(q='中文片名甲', page=1, page_size=24)
        self.assertEqual([item['id'] for item in by_localized['items']], [101])

    def test_catalog_sorts_keep_unmatched_at_end(self):
        asc = m.media(media_type='jav', sort='number_asc', page=1, page_size=24)
        self.assertEqual([item['id'] for item in asc['items']], [102, 101])

        desc = m.media(media_type='jav', sort='release_date_desc', page=1, page_size=24)
        self.assertEqual([item['id'] for item in desc['items']], [101, 102])

        maker_asc = m.media(media_type='jav', sort='maker_asc', page=1, page_size=24)
        self.assertEqual([item['id'] for item in maker_asc['items']], [102, 101])

    def test_actors_aliases_and_facets(self):
        actors = m.catalog_actors(category='jav', limit=500)['items']
        self.assertEqual(len(actors), 2)
        yua = next(a for a in actors if a['name'] == '三上悠亚')
        self.assertEqual(yua['media_count'], 1)

        updated = m.add_actor_alias(yua['id'], m.ActorAliasInput(alias='鬼头桃菜'))
        self.assertIn('鬼头桃菜', updated['aliases'])
        reloaded = m.catalog_actors(category='jav', q='鬼头桃菜', limit=500)['items']
        self.assertEqual([a['name'] for a in reloaded], ['三上悠亚'])

        facets = m.catalog_facets()
        self.assertIn('S1', facets['makers'])
        self.assertIn('S1 NO.1 STYLE', facets['labels'])
        self.assertIn('S1经典系列', facets['series'])
        self.assertIn('三上悠亚', facets['actors'])
        self.assertIn('精选', facets['genres'])

    def test_hd_thumb_invalidation_on_newer_source_mtime(self):
        video_file = self.folder / 'alpha.mp4'
        video_file.write_bytes(b'fake-video')
        hd_path = m.THUMBS / '101.hd2.jpg'
        legacy_hd = m.THUMBS / '101.hd.jpg'
        valid_jpeg = b'\xff\xd8\xff\xe0' + b'\x00' * 128 + b'\xff\xd9'
        hd_path.write_bytes(valid_jpeg)
        legacy_hd.write_bytes(valid_jpeg)
        old_time = time.time() - 3600
        os.utime(hd_path, (old_time, old_time))

        with m.connection() as db:
            db.execute('UPDATE media SET modified=? WHERE id=101', (time.time(),))

        called = []

        def fake_scan_process(cmd, timeout, cancelled):
            called.append(cmd)
            Path(cmd[-1]).write_bytes(valid_jpeg)
            return 0, b'', b''

        with patch.object(m, 'scan_process', side_effect=fake_scan_process):
            resp = m.get_thumb_hd(101, v=None, request=None)
        self.assertEqual(resp.status_code, 200)
        self.assertFalse(legacy_hd.exists())
        self.assertEqual(len(called), 1)
        self.assertIn("scale='min(1920,iw)':-2", called[0])


if __name__ == '__main__':
    unittest.main()
