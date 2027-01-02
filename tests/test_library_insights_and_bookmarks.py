import json
import unittest
import test_stability
from app import main as m


class LibraryInsightsAndBookmarksTests(unittest.TestCase):
    def setUp(self):
        with m.connection() as db:
            db.execute('DELETE FROM media_bookmarks')
            db.execute('DELETE FROM media_actors')
            db.execute('DELETE FROM actors')
            db.execute('DELETE FROM media_catalog_meta')
            db.execute('DELETE FROM media')
            db.execute(
                'INSERT INTO media(id,path,name,title,ext,size,duration,width,height,watched,favorite,progress,tags,created_at,updated_at) '
                'VALUES(1,?,?,?,?,?,?,?,?,?,?,?,?,0,0)',
                ('C:/v/a.mp4', 'a.mp4', 'Movie Alpha', '.mp4', 4_000_000_000, 3600.0, 3840, 2160, 1, 1, 0, json.dumps(['4K', '动作'])),
            )
            db.execute(
                'INSERT INTO media(id,path,name,title,ext,size,duration,width,height,watched,favorite,progress,tags,created_at,updated_at) '
                'VALUES(2,?,?,?,?,?,?,?,?,?,?,?,?,0,0)',
                ('C:/v/b.mkv', 'b.mkv', 'Movie Alpha', '.mkv', 1_500_000_000, 3601.0, 1920, 1080, 0, 0, 120.0, json.dumps(['动作'])),
            )
            db.execute(
                "INSERT INTO media_catalog_meta(media_id,media_type,metadata_status,number,normalized_number) VALUES(1,'jav','matched','ABC-123','ABC123')"
            )
            db.execute(
                "INSERT INTO media_catalog_meta(media_id,media_type,metadata_status,number,normalized_number) VALUES(2,'jav','matched','ABC-123','ABC123')"
            )
            db.execute("INSERT INTO actors(id,name,category) VALUES(1,'Actor One','jav')")
            db.execute('INSERT INTO media_actors(media_id,actor_id,position) VALUES(1,1,0)')

    def test_library_stats_joins_catalog_meta_and_actors(self):
        stats = m.library_stats()
        self.assertEqual(stats['total_items'], 2)
        self.assertEqual(stats['watched_count'], 1)
        self.assertEqual(stats['in_progress_count'], 1)
        self.assertEqual(stats['favorite_count'], 1)
        self.assertEqual(stats['matched_count'], 2)
        self.assertEqual({r['key']: r['count'] for r in stats['resolutions']}, {'4K': 1, 'FHD': 1})
        self.assertEqual(stats['top_actors'][0]['name'], 'Actor One')
        self.assertEqual(len(stats['monthly_activity']), 12)
        self.assertEqual(len(stats['daily_activity']), 30)

    def test_library_duplicates_groups_by_catalog_number_and_recommends_highest_quality(self):
        report = m.library_duplicates()
        self.assertEqual(report['total_groups'], 1)
        group = report['groups'][0]
        self.assertEqual(group['reason'], 'number')
        self.assertEqual([item['id'] for item in group['items']], [1, 2])
        self.assertTrue(group['items'][0]['recommended'])
        self.assertFalse(group['items'][1]['recommended'])
        self.assertEqual(group['reclaimable_bytes'], 1_500_000_000)

    def test_bookmarks_crud_and_ordering(self):
        b2 = m.add_bookmark(1, m.BookmarkInput(position=600.0, label='高潮'))
        b1 = m.add_bookmark(1, m.BookmarkInput(position=95.5, label='开场'))
        self.assertEqual(b1['thumb_url'], f'/bookmark-thumbs/1/{b1["id"]}')
        listed = m.list_bookmarks(1)['items']
        self.assertEqual([x['id'] for x in listed], [b1['id'], b2['id']])
        self.assertEqual(listed[0]['label'], '开场')
        self.assertEqual(listed[0]['thumb_url'], f'/bookmark-thumbs/1/{b1["id"]}')
        m.delete_bookmark(1, b1['id'])
        self.assertEqual([x['id'] for x in m.list_bookmarks(1)['items']], [b2['id']])

    def test_bookmark_thumbnail_caches_and_cleans_up_on_delete(self):
        from pathlib import Path
        import tempfile
        from unittest import mock

        with tempfile.TemporaryDirectory() as tmp:
            sample = Path(tmp) / 'clip.mp4'
            sample.write_bytes(b'fake-video-content')
            with m.connection() as db:
                db.execute('UPDATE media SET path=? WHERE id=1', (str(sample),))
            bm = m.add_bookmark(1, m.BookmarkInput(position=12.5, label='章节一'))
            fake_jpeg = b'\xff\xd8\xff\xe0FAKEJPEG\xff\xd9'
            calls = []

            def fake_scan(cmd, timeout, cancel):
                calls.append(cmd)
                return (0, fake_jpeg, b'')

            with mock.patch.object(m, 'scan_process', side_effect=fake_scan):
                res1 = m.bookmark_thumbnail(1, bm['id'])
                res2 = m.bookmark_thumbnail(1, bm['id'])
            self.assertEqual(len(calls), 1)
            self.assertEqual(Path(res1.path), Path(res2.path))
            self.assertTrue(Path(res1.path).is_file())
            self.assertEqual(Path(res1.path).read_bytes(), fake_jpeg)

            m.delete_bookmark(1, bm['id'])
            self.assertFalse(Path(res1.path).exists())

    def test_hover_preview_caches_frames_and_invalidates_on_source_change(self):
        from pathlib import Path
        import tempfile
        from unittest import mock

        with tempfile.TemporaryDirectory() as tmp:
            sample = Path(tmp) / 'movie.mp4'
            sample.write_bytes(b'original-video-bytes')
            with m.connection() as db:
                db.execute('UPDATE media SET path=?, duration=120.0 WHERE id=1', (str(sample),))
            fake_jpeg = b'\xff\xd8\xff\xe0HOVERJPEG\xff\xd9'
            calls = []

            def fake_scan(cmd, timeout, cancel):
                calls.append(cmd)
                return (0, fake_jpeg, b'')

            with mock.patch.object(m, 'scan_process', side_effect=fake_scan):
                first = m.hover_preview(1)
                second = m.hover_preview(1)
            self.assertEqual(len(first['frames']), 5)
            self.assertEqual(first['frames'], second['frames'])
            self.assertEqual(len(calls), 5)

            sample.write_bytes(b'modified-video-bytes-longer')
            with mock.patch.object(m, 'scan_process', side_effect=fake_scan):
                third = m.hover_preview(1)
            self.assertEqual(len(third['frames']), 5)
            self.assertEqual(len(calls), 10)
            cache_files = list((m.DATA / 'hover-previews').glob('hp_1_*.json'))
            self.assertEqual(len(cache_files), 1)

    def test_export_nfo_archive_generates_valid_kodi_xml_zip(self):
        import io
        import xml.etree.ElementTree as ET
        import zipfile

        with m.connection() as db:
            db.execute(
                "UPDATE media_catalog_meta SET maker='Studio X', overview='测试简介', year=2025 WHERE media_id=1"
            )
            db.execute("UPDATE media_catalog_meta SET metadata_status='unmatched' WHERE media_id=2")

        res_matched = m.export_nfo_archive(only_matched=True)
        self.assertEqual(res_matched.headers.get('X-AVHub-Export-Count'), '1')
        with zipfile.ZipFile(io.BytesIO(res_matched.body), 'r') as zf:
            names = zf.namelist()
            self.assertIn('manifest.json', names)
            manifest = json.loads(zf.read('manifest.json').decode('utf-8'))
            self.assertEqual(manifest['total_exported'], 1)
            nfo_name = manifest['items'][0]['nfo_path']
            root = ET.fromstring(zf.read(nfo_name).decode('utf-8'))
            self.assertEqual(root.tag, 'movie')
            self.assertEqual(root.findtext('title'), 'Movie Alpha')
            self.assertEqual(root.findtext('num'), 'ABC-123')
            self.assertEqual(root.findtext('studio'), 'Studio X')
            self.assertEqual(root.findtext('plot'), '测试简介')
            self.assertEqual(root.findtext('year'), '2025')
            self.assertEqual([a.findtext('name') for a in root.findall('actor')], ['Actor One'])
            self.assertIn('4K', [g.text for g in root.findall('genre')])

        res_all = m.export_nfo_archive(only_matched=False)
        self.assertEqual(res_all.headers.get('X-AVHub-Export-Count'), '2')

    def test_clear_all_history_resets_progress_and_last_played(self):
        with m.connection() as db:
            db.execute('UPDATE media SET last_played=1700000000.0, progress=45.0 WHERE id=1')
            db.execute('UPDATE media SET last_played=1700001000.0, progress=120.0 WHERE id=2')
        res = m.clear_all_history()
        self.assertTrue(res['ok'])
        self.assertEqual(res['cleared'], 2)
        with m.read_connection() as db:
            rows = db.execute('SELECT progress, last_played FROM media ORDER BY id').fetchall()
        for r in rows:
            self.assertEqual(r['progress'], 0)
            self.assertIsNone(r['last_played'])

    def test_playlist_export_and_import_m3u8_and_json(self):
        with m.connection() as db:
            db.execute('DELETE FROM playlist_items')
            db.execute('DELETE FROM playlists')
            pl_id = db.execute("INSERT INTO playlists(name,created_at) VALUES('周末片单',100.0)").lastrowid
            db.execute('INSERT INTO playlist_items(playlist_id,media_id,position) VALUES(?,1,0)', (pl_id,))
            db.execute('INSERT INTO playlist_items(playlist_id,media_id,position) VALUES(?,2,1)', (pl_id,))

        m3u_res = m.export_playlist(pl_id, format='m3u8')
        self.assertEqual(m3u_res.headers.get('X-AVHub-Export-Count'), '2')
        m3u_text = m3u_res.body.decode('utf-8')
        self.assertIn('#EXTM3U', m3u_text)
        self.assertIn('#PLAYLIST:周末片单', m3u_text)
        self.assertIn('C:/v/a.mp4', m3u_text)

        imported_m3u = m.import_playlist(m.PlaylistImportInput(name='', format='m3u8', content=m3u_text + 'C:/v/missing.mp4\n'))
        self.assertTrue(imported_m3u['ok'])
        self.assertEqual(imported_m3u['name'], '周末片单 (导入)')
        self.assertEqual(imported_m3u['matched'], 2)
        self.assertEqual(imported_m3u['skipped'], 1)

        json_res = m.export_playlist(pl_id, format='json')
        json_text = json_res.body.decode('utf-8')
        imported_json = m.import_playlist(m.PlaylistImportInput(name='备份恢复片单', format='json', content=json_text))
        self.assertTrue(imported_json['ok'])
        self.assertEqual(imported_json['name'], '备份恢复片单')
        self.assertEqual(imported_json['matched'], 2)
        self.assertEqual(imported_json['skipped'], 0)

    def test_update_actor_bio_and_selected_nfo_export(self):
        updated = m.update_actor(1, m.ActorUpdateInput(biography='实力派演员简介', category='general', aliases=['别名A', '别名B', '别名A']))
        self.assertEqual(updated['biography'], '实力派演员简介')
        self.assertEqual(updated['category'], 'general')
        self.assertEqual(updated['aliases'], ['别名A', '别名B'])
        removed = m.update_actor(1, m.ActorUpdateInput(aliases=['别名B']))
        self.assertEqual(removed['aliases'], ['别名B'])
        with m.read_connection() as db:
            row = db.execute('SELECT biography, category, aliases_json FROM actors WHERE id=1').fetchone()
        self.assertEqual(row['biography'], '实力派演员简介')
        self.assertEqual(row['category'], 'general')
        self.assertEqual(json.loads(row['aliases_json']), ['别名B'])

        selected_nfo = m.export_nfo_archive(only_matched=False, media_ids='2')
        self.assertEqual(selected_nfo.headers.get('X-AVHub-Export-Count'), '1')

    def test_batch_catalog_metadata_and_chapters_endpoint(self):
        m.batch_media(m.BulkInput(media_ids=[1, 2], catalog_media_type='movie', maker='Studio X', label='Label Y', year=2025))
        with m.read_connection() as db:
            rows = db.execute('SELECT media_id, media_type, maker, label, year FROM media_catalog_meta ORDER BY media_id').fetchall()
        self.assertEqual(len(rows), 2)
        for r in rows:
            self.assertEqual((r['media_type'], r['maker'], r['label'], r['year']), ('movie', 'Studio X', 'Label Y', 2025))
        # Partial update preserves existing maker/label/year
        m.batch_media(m.BulkInput(media_ids=[1], catalog_media_type='documentary'))
        with m.read_connection() as db:
            r1 = db.execute('SELECT media_type, maker, label, year FROM media_catalog_meta WHERE media_id=1').fetchone()
        self.assertEqual((r1['media_type'], r1['maker'], r1['label'], r1['year']), ('documentary', 'Studio X', 'Label Y', 2025))
        # Missing/fake media path returns empty chapter list safely
        self.assertEqual(m.list_media_chapters(1), {'items': []})

    def test_bookmark_patch_and_related_media_and_actor_unwatched_counts(self):
        from fastapi import HTTPException

        bm = m.add_bookmark(1, m.BookmarkInput(position=45.0, label='初始备注'))
        patched = m.update_bookmark(1, bm['id'], m.BookmarkPatchInput(label='精彩名场面'))
        self.assertEqual(patched['label'], '精彩名场面')
        self.assertEqual(m.list_bookmarks(1)['items'][0]['label'], '精彩名场面')
        with self.assertRaises(HTTPException) as ctx:
            m.update_bookmark(1, 999999, m.BookmarkPatchInput(label='不存在'))
        self.assertEqual(ctx.exception.status_code, 404)

        with m.connection() as db:
            db.execute(
                'INSERT INTO media(id,path,name,title,ext,size,duration,width,height,watched,favorite,progress,tags,created_at,updated_at) '
                'VALUES(3,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
                ('C:/v/c.mp4', 'c.mp4', 'Movie CoStar', '.mp4', 1_000_000, 1800.0, 1920, 1080, 0, 0, 0, json.dumps(['剧情']), 2000.0, 2000.0),
            )
            db.execute("INSERT INTO media_catalog_meta(media_id,media_type,metadata_status,maker) VALUES(3,'jav','matched','Studio S')")
            db.execute("UPDATE media_catalog_meta SET maker='Studio S' WHERE media_id IN (1,2)")
            db.execute('INSERT INTO media_actors(media_id,actor_id,position) VALUES(3,1,0)')

        related = m.list_related_media(1, limit=5)['items']
        # Media 3 shares actor (+30) and maker (+15) = 45, outranking Media 2 (maker +15, tag +6 = 21)
        self.assertEqual([item['id'] for item in related], [3, 2])

        actors = m.catalog_actors(category='all', q='', limit=50)['items']
        actor_one = next(a for a in actors if a['id'] == 1)
        self.assertEqual(actor_one['media_count'], 2)
        self.assertEqual(actor_one['unwatched_count'], 1)
        self.assertEqual(actor_one['latest_added'], 2000.0)

    def test_library_completeness_and_incomplete_media_endpoint(self):
        stats = m.library_stats()
        comp = stats['completeness']
        self.assertEqual(comp['unmatched'], 0)
        self.assertEqual(comp['missing_cover'], 2)
        self.assertEqual(comp['missing_overview'], 2)
        self.assertEqual(comp['missing_actors'], 1)

        missing_actors = m.library_incomplete(kind='actors', limit=20)['items']
        self.assertEqual([item['id'] for item in missing_actors], [2])
        missing_cover = m.library_incomplete(kind='cover', limit=20)['items']
        self.assertEqual(sorted(item['id'] for item in missing_cover), [1, 2])

        versions = m.list_media_versions(1)['items']
        self.assertEqual([item['id'] for item in versions], [2])

    def test_library_tags_list_rename_merge_delete_and_auto_specs(self):
        tags = m.library_tags()['items']
        self.assertEqual({t['tag']: t['count'] for t in tags}, {'动作': 2, '4K': 1})

        # Rename '动作' -> '剧情'
        res_rename = m.rename_library_tag(m.TagRenameInput(source='动作', target='剧情'))
        self.assertEqual(res_rename['updated'], 2)
        self.assertEqual({t['tag']: t['count'] for t in m.library_tags()['items']}, {'剧情': 2, '4K': 1})

        # Merge '4K' into '剧情' (must deduplicate on media 1)
        res_merge = m.rename_library_tag(m.TagRenameInput(source='4K', target='剧情'))
        self.assertEqual(res_merge['updated'], 1)
        self.assertEqual({t['tag']: t['count'] for t in m.library_tags()['items']}, {'剧情': 2})

        # Auto-specs adds '4K' back to media 1 (3840x2160) and '中文字幕' when embedded zh sub exists
        with m.connection() as db:
            db.execute("UPDATE media SET subtitles=? WHERE id=2", (json.dumps([{'index': 0, 'language': 'chi', 'title': '简体中文'}]),))
        res_auto = m.auto_tag_library_specs()
        self.assertEqual(res_auto['updated'], 2)
        tag_map = {t['tag']: t['count'] for t in m.library_tags()['items']}
        self.assertEqual(tag_map['4K'], 1)
        self.assertEqual(tag_map['中文字幕'], 1)

        # Delete '剧情'
        res_del = m.delete_library_tag(m.TagDeleteInput(tag='剧情'))
        self.assertEqual(res_del['updated'], 2)
        self.assertNotIn('剧情', {t['tag'] for t in m.library_tags()['items']})

    def test_library_largest_orders_by_size_and_filters_watch_status(self):
        all_res = m.library_largest(watch_status='all', root_id=None, limit=10)
        self.assertEqual([item['id'] for item in all_res['items']], [1, 2])
        self.assertEqual(all_res['total_bytes'], 5_500_000_000)
        self.assertGreater(all_res['items'][0]['bitrate_mbps'], 0)

        watched_res = m.library_largest(watch_status='watched', root_id=None, limit=10)
        self.assertEqual([item['id'] for item in watched_res['items']], [1])

        unwatched_res = m.library_largest(watch_status='unwatched', root_id=None, limit=10)
        self.assertEqual([item['id'] for item in unwatched_res['items']], [2])

    def test_library_journal_returns_items_played_on_target_date(self):
        import datetime as _dt
        ts = _dt.datetime(2026, 6, 15, 20, 30, 0).timestamp()
        with m.connection() as db:
            db.execute('UPDATE media SET last_played=? WHERE id=1', (ts,))
        res = m.library_journal(date='2026-06-15')
        self.assertEqual(res['date'], '2026-06-15')
        self.assertEqual([item['id'] for item in res['items']], [1])


if __name__ == '__main__':
    unittest.main()
