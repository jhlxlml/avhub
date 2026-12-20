import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch

import test_stability
from app import main as m
from app.scan_jobs import ThumbnailJobs, DeferredThumbnails, ThumbnailService
from app.scanning import ScanManager


class ScanJobsTests(unittest.TestCase):
    def setUp(self):
        temporary=tempfile.TemporaryDirectory(prefix='avhub-spooled-scan-');self.addCleanup(temporary.cleanup)
        # Seed the same canonical paths persisted by the production scanner.
        # TEMP can contain a real Windows 8.3 alias (RUNNER~1 on hosted runners).
        self.folder=Path(temporary.name).resolve();self.thumbs=self.folder/'thumbnails';self.thumbs.mkdir()
        for key,value in [('DATA',self.folder),('DB',self.folder/'library.db'),('THUMBS',self.thumbs)]:
            context=patch.object(m,key,value);context.start();self.addCleanup(context.stop)
        m.bootstrap();self.source=self.folder/'source';self.source.mkdir()
        self.manager=ScanManager();self.addCleanup(self.manager.close)
        self.jobs=ThumbnailJobs(m.connection,[1])
        with m.connection() as db:db.execute('INSERT INTO roots(id,path,added_at) VALUES(1,?,0)',(str(self.source),))

    def seed(self,count=1):
        for number in range(1,count+1):
            path=self.source/f'{number}.mp4';path.write_bytes(b'never modified')
            stat=path.stat()
            with m.connection() as db:
                db.execute('''INSERT INTO media(id,root_id,path,name,title,size,modified,duration,created_at,updated_at)
                    VALUES(?,1,?,?,?, ?,?,120,0,0)''',(number,str(path),path.name,path.stem,stat.st_size,stat.st_mtime))
            self.jobs.schedule(path,number,120,True)

    def test_short_and_canonical_source_reuse_the_same_seeded_media(self):
        from check_path_alias import short_path
        alias=short_path(self.source)
        if alias is None:self.skipTest('Host has no distinct 8.3 source alias')
        self.seed();self.assertTrue(alias.samefile(self.source))
        with patch.object(m,'probe',side_effect=AssertionError('unchanged alias must not re-probe')):
            self.assertFalse(m.scan_file(1,alias/'1.mp4'))
        with m.read_connection() as db:
            rows=db.execute('SELECT id,path FROM media').fetchall()
        self.assertEqual(len(rows),1);self.assertEqual(rows[0]['id'],1)
        self.assertEqual(rows[0]['path'],str((self.source/'1.mp4').resolve()))
        self.assertEqual((alias/'1.mp4').read_bytes(),b'never modified')

    def join(self, timeout=60):
        self.manager.thread.join(timeout);self.assertFalse(self.manager.busy(),f'scan still running after {timeout}s: {self.manager.snapshot()}')
        return self.manager.snapshot()

    def test_slow_thumbnail_does_not_block_hundreds_of_video_indexes(self):
        for number in range(80):(self.source/f'{number}.mp4').write_bytes(b'read only')
        entered=threading.Event();release=threading.Event()
        def slow(*a,**kw):
            entered.set()
            while not release.wait(.02):
                if kw['cancelled'].is_set():raise m.ScanCancelled()
            return None
        metadata={'duration':120,'width':320,'height':180,'video_codec':'h264','audio_tracks':[],'subtitles':[]}
        with patch.object(m,'probe',return_value=metadata),patch.object(m,'thumbnail',side_effect=slow):
            service=ThumbnailService(m.connection,m.process_thumbnail,m.read_connection)
            with patch.object(m,'thumbnail_service',service):
                service.start()
                try:
                    self.manager.start(1,lambda manager:m.run_scan([{'id':1,'path':str(self.source)}],manager))
                    self.assertTrue(entered.wait(3));snap=self.join()
                    self.assertEqual(snap['state'],'completed')
                    self.assertTrue(snap['discovery_done'],'thumbnail backpressure blocked indexing')
                    self.assertEqual((snap['processed'],snap['updated']),(80,80))
                    self.assertEqual(self.jobs.count(),80)
                    self.assertIsNotNone(service.snapshot()['current'])
                    # Directory management is no longer blocked by a slow cover.
                    self.manager.require_idle();service.pause();service.close()
                finally:release.set();service.close()
        self.assertEqual(self.jobs.count(),80)  # Interrupted images remain recoverable.
        self.assertTrue(all(p.read_bytes()==b'read only' for p in self.source.iterdir()))

    def test_cancel_then_new_worker_resumes_persisted_jobs(self):
        self.seed(4);entered=threading.Event();release=threading.Event()
        def slow(*job):entered.set();release.wait(5);return True
        def first(manager):
            with DeferredThumbnails(manager,slow,self.jobs):self.assertTrue(entered.wait(3));manager.cancelled.set();release.set()
        self.manager.start(1,first);self.assertEqual(self.join()['state'],'cancelled');self.assertEqual(self.jobs.count(),4)
        calls=[]
        def second(manager):
            with DeferredThumbnails(manager,lambda *job:calls.append(job[1]) or True,ThumbnailJobs(m.connection,[1])):pass
        self.manager.start(1,second);self.assertEqual(self.join()['state'],'completed')
        self.assertEqual(calls,[1,2,3,4]);self.assertEqual(self.jobs.count(),0)
        self.assertEqual(self.manager.snapshot()['thumbnails_pending'],0)

    def test_failed_fingerprint_cooldown_and_changed_source_retry(self):
        self.seed();key,_=self.jobs.next();self.assertTrue(self.jobs.finish(key,False))
        self.assertFalse(self.jobs.schedule(self.source/'1.mp4',1));self.assertEqual(self.jobs.count(),0)
        with m.connection() as db:db.execute('UPDATE media SET size=size+1 WHERE id=1')
        self.assertTrue(self.jobs.schedule(self.source/'1.mp4',1));self.assertEqual(self.jobs.count(),1)

    def test_old_completion_cannot_delete_replaced_job(self):
        self.seed();old,_=self.jobs.next()
        with m.connection() as db:db.execute('UPDATE media SET modified=modified+1 WHERE id=1')
        self.assertFalse(self.jobs.schedule(self.source/'1.mp4',1))  # Already counted pending.
        self.assertFalse(self.jobs.finish(old,True));self.assertEqual(self.jobs.count(),1)
        current,_=self.jobs.next();self.assertTrue(self.jobs.finish(current,True));self.assertFalse(self.jobs.finish(current,True))

    def test_missing_or_stale_job_does_not_touch_source(self):
        self.seed(2)
        with m.connection() as db:
            db.execute('UPDATE media SET missing=1 WHERE id=1');db.execute('DELETE FROM media WHERE id=2')
        calls=[]
        def run(manager):
            with DeferredThumbnails(manager,lambda *job:calls.append(job) or True,self.jobs):pass
        self.manager.start(1,run);self.join();self.assertEqual(calls,[]);self.assertEqual(self.jobs.count(),0)

    def test_reassigned_root_counts_job_when_old_root_was_not_active(self):
        self.seed()
        with m.connection() as db:db.execute('UPDATE thumbnail_jobs SET root_id=2 WHERE media_id=1')
        def run(manager):
            with DeferredThumbnails(manager,lambda *job:True,self.jobs) as images:
                images.submit(self.source/'1.mp4',1,120,True)
        self.manager.start(1,run);snap=self.join()
        self.assertEqual(snap['state'],'completed');self.assertEqual(snap['thumbnails_pending'],0)
        self.assertEqual(self.jobs.count(),0)

    def test_offline_root_preserves_jobs_without_loading_images(self):
        self.seed()
        with patch.object(m,'thumbnail',side_effect=AssertionError('offline source read')):
            self.manager.start(1,lambda manager:m.run_scan([{'id':1,'path':str(self.folder/'offline')}],manager))
            snap=self.join()
        self.assertEqual(snap['error_count'],1);self.assertEqual(snap['thumbnails_pending'],0)
        self.assertEqual(self.jobs.count(),1);self.assertEqual(m.media_record(1)['missing'],0)

    def test_worker_storage_failure_marks_scan_failed(self):
        self.seed()
        def run(manager):
            with DeferredThumbnails(manager,lambda *job:True,self.jobs):pass
        with patch.object(self.jobs,'next',side_effect=OSError('disk error')):
            self.manager.start(1,run);snap=self.join()
        self.assertEqual(snap['state'],'failed');self.assertIn('封面任务存储失败',snap['errors'][0]['message'])

    def test_subtitle_discovery_stats_only_name_and_extension_matches(self):
        stat_calls=0
        class FakeEntry:
            def __init__(self,p:Path): self.name=p.name; self.path=str(p)
            def is_file(self):
                nonlocal stat_calls; stat_calls+=1; return True
        class FakeScan:
            def __init__(self,items): self._items=items
            def __enter__(self): return iter(self._items)
            def __exit__(self,*_a): return False
        candidates=[FakeEntry(self.source/f'other-{i}.mkv') for i in range(10_000)]+[FakeEntry(self.source/'1.zh.srt'),FakeEntry(self.source/'1.folder.srt')]
        with patch('app.main.os.scandir',return_value=FakeScan(candidates)):
            self.assertEqual(len(m.sidecar_subtitles(self.source/'1.mp4')),2)
        self.assertEqual(stat_calls,2)

    def test_direct_start_never_enumerates_subtitles_and_exposes_stage_timings(self):
        self.seed()
        with patch.object(m,'sidecar_subtitles',side_effect=AssertionError('playback path enumerated subtitles')):
            result=m.start_playback(1,m.PlaybackInput(prefer_original=True))
        self.assertEqual(result['mode'],'direct')
        for key in ['metadata_ms','source_check_ms','total_ms']:self.assertGreaterEqual(result['preparation'][key],0)
        self.assertGreaterEqual(result['preparation']['total_ms'],result['preparation']['metadata_ms'])

    def test_scan_skips_system_dirs_and_exposes_error_summary_and_clear(self):
        sys_dir=self.source/'$RECYCLE.BIN'
        sys_dir.mkdir(exist_ok=True)
        (sys_dir/'ignored.mp4').write_bytes(b'not-a-video')
        svi_dir=self.source/'System Volume Information'
        svi_dir.mkdir(exist_ok=True)
        (svi_dir/'ignored2.mp4').write_bytes(b'not-a-video')
        good=self.source/'ok.mp4'
        good.write_bytes(b'video')
        with patch.object(m,'probe',return_value={'duration':10,'width':1280,'height':720,'video_codec':'h264','audio_tracks':[],'subtitles':[],'video_color':{}}), \
             patch.object(m,'thumbnail',return_value=None):
            self.manager.start(1,lambda mgr:m.run_scan([{'id':1,'path':str(self.source)}],mgr))
            snap=self.join()
        self.assertEqual(snap['state'],'completed')
        self.assertEqual(snap['total'],1)
        self.assertEqual(snap['error_count'],0)
        # Verify error_summary aggregation and clear_errors
        self.manager.error(str(good),'损坏文件')
        self.manager.error(str(self.source/'other.mp4'),'损坏文件')
        self.manager.error(str(self.source/'locked.mp4'),'无权限')
        snap2=self.manager.snapshot()
        self.assertEqual(snap2['error_count'],3)
        self.assertEqual(snap2['error_summary'],[{'message':'损坏文件','count':2},{'message':'无权限','count':1}])
        cleared=self.manager.clear_errors()
        self.assertEqual(cleared['error_count'],0)
        self.assertEqual(cleared['errors'],[])
        self.assertEqual(cleared['error_summary'],[])

    def test_custom_scan_ignore_dirs_and_viewing_stats(self):
        ignored_dir=self.source/'Sample'
        ignored_dir.mkdir(exist_ok=True)
        (ignored_dir/'skip.mp4').write_bytes(b'skip')
        kept=self.source/'keep.mp4'
        kept.write_bytes(b'keep')
        m.set_preferences(m.PreferencesInput(values={'scanIgnoreDirs':['Sample',' Temp '],'autoScanOnStartup':True,'autoScanIntervalMinutes':30},updated_at=10))
        with patch.object(m,'probe',return_value={'duration':3600,'width':1920,'height':1080,'video_codec':'h264','audio_tracks':[],'subtitles':[{'index':0,'language':'zh'}],'video_color':{}}), \
             patch.object(m,'thumbnail',return_value=None):
            self.manager.start(1,lambda mgr:m.run_scan([{'id':1,'path':str(self.source)}],mgr))
            snap=self.join()
        self.assertEqual(snap['state'],'completed')
        self.assertEqual(snap['total'],1)
        with_sub=m.media(has_subtitles='yes',page=1,page_size=20)
        without_sub=m.media(has_subtitles='no',page=1,page_size=20)
        self.assertEqual(with_sub['total'],1)
        self.assertEqual(without_sub['total'],0)
        stats=m.library_stats()
        self.assertEqual(len(stats['daily_activity']),30)
        self.assertEqual(len(stats['monthly_activity']),12)
        self.assertIn('watched_hours',stats)
        self.assertIn('watched_actors',stats)
        with m.connection() as db:
            db.execute("INSERT INTO actors(id,name,category,updated_at) VALUES(1,'Alice','jav',1),(2,'Bob','jav',1)")
            mid=db.execute('SELECT id FROM media LIMIT 1').fetchone()[0]
            db.execute('INSERT INTO media_actors(media_id,actor_id) VALUES(?,1),(?,2)',(mid,mid))
        costars=m.actor_costars(1,limit=10)
        self.assertEqual(len(costars['items']),1)
        self.assertEqual(costars['items'][0]['name'],'Bob')
        self.assertEqual(costars['items'][0]['shared_count'],1)
        sb_dir=self.folder/'storyboards';sb_dir.mkdir(exist_ok=True)
        (sb_dir/'sb_1.json').write_text('{}',encoding='utf-8')
        before=m.preview_cache_status()
        self.assertEqual(before['storyboards']['files'],1)
        cleared_cache=m.clear_preview_cache()
        self.assertEqual(cleared_cache['removed'],1)
        self.assertEqual(m.preview_cache_status()['storyboards']['files'],0)
        short_list=m.library_largest(mode='short',limit=20)
        self.assertEqual(len(short_list['items']),0)
        (self.source/'keep.nfo').write_text('<movie><title>Local NFO Title</title><plot>Offline plot</plot></movie>',encoding='utf-8')
        reingested=m.reingest_root_sidecars(1)
        self.assertEqual(reingested['processed'],1)
        self.assertEqual(reingested['updated'],1)
        prev_rule=m.apply_library_tag_rule(m.TagRuleInput(keyword='keep',tag='精选',scope='filename',preview=True))
        self.assertEqual(prev_rule['matched'],1)
        applied_rule=m.apply_library_tag_rule(m.TagRuleInput(keyword='keep',tag='精选',scope='filename',preview=False))
        self.assertEqual(applied_rule['updated'],1)
        again_rule=m.apply_library_tag_rule(m.TagRuleInput(keyword='keep',tag='精选',scope='filename',preview=True))
        self.assertEqual(again_rule['matched'],0)
        excl=m.media(exclude_genre='精选',page=1,page_size=20)
        self.assertEqual(excl['total'],0)
        unrated=m.media(rating_filter='unrated',page=1,page_size=20)
        self.assertEqual(unrated['total'],1)
        five_star=m.media(rating_filter='5',page=1,page_size=20)
        self.assertEqual(five_star['total'],0)
        csv_res=m.export_library_csv()
        self.assertEqual(csv_res.headers.get('X-AVHub-Export-Count'),'1')
        self.assertIn('keep.mp4',csv_res.body.decode('utf-8-sig'))
        mid=m.media(page=1,page_size=5)['items'][0]['id']
        m.edit_media(mid,m.EditInput(user_note='经典名场面备忘'))
        found_note=m.media(q='名场面',page=1,page_size=10)
        self.assertEqual(found_note['total'],1)
        self.assertEqual(found_note['items'][0]['user_note'],'经典名场面备忘')
        has_note_res=m.media(has_note='yes',page=1,page_size=10)
        self.assertEqual(has_note_res['total'],1)
        small_size_res=m.media(size_band='small',page=1,page_size=10)
        self.assertEqual(small_size_res['total'],1)
        huge_size_res=m.media(size_band='huge',page=1,page_size=10)
        self.assertEqual(huge_size_res['total'],0)
        hdr_res=m.media(hdr_only='yes',page=1,page_size=10)
        self.assertEqual(hdr_res['total'],0)
        with m.connection() as db:
            db.execute("UPDATE media SET video_color=? WHERE id=?",('{"hdr": true, "transfer": "smpte2084"}',mid))
        hdr_after=m.media(hdr_only='yes',page=1,page_size=10)
        self.assertEqual(hdr_after['total'],1)
        rel_empty=m.list_related_media(mid,limit=8)
        self.assertEqual(rel_empty['items'],[])
        with m.connection() as db:
            db.execute("INSERT INTO media(path,root_id,name,title,kind,ext,size,modified,duration,width,height,created_at,updated_at,missing) VALUES(?,1,'sibling.mp4','sibling','video','.mp4',100,1,60,1920,1080,2,2,0)",(str(self.source/'sibling.mp4'),))
        rel_sibling=m.list_related_media(mid,limit=8)
        self.assertEqual(len(rel_sibling['items']),1)
        self.assertEqual(rel_sibling['items'][0]['name'],'sibling.mp4')
        bm=m.add_bookmark(mid,m.BookmarkInput(position=10,end_position=25,label='高光开场',tag='高光'))
        self.assertEqual(bm['end_position'],25)
        self.assertEqual(bm['tag'],'高光')
        bm_upd=m.update_bookmark(mid,bm['id'],m.BookmarkPatchInput(label='经典高光',end_position=30,tag='名场面'))
        self.assertEqual(bm_upd['end_position'],30)
        self.assertEqual(bm_upd['tag'],'名场面')
        all_bms=m.list_all_bookmarks(limit=20)
        self.assertEqual(len(all_bms['items']),1)
        self.assertEqual(all_bms['items'][0]['end_position'],30)
        self.assertEqual(all_bms['items'][0]['tag'],'名场面')
        sub_file=self.source/'keep.srt'
        sub_file.write_text('1\n00:00:00,000 --> 00:00:02,000\nHello\n',encoding='utf-8')
        with patch.object(m.ai_subtitle_manager,'enqueue_translate_existing',return_value={'id':'job1','status':'queued'}) as mock_enq:
            res_tr=m.start_ai_translate_existing_job(mid,m.AiTranslateExistingInput(subtitle_path=str(sub_file),translate_provider='llama_cpp'))
            self.assertEqual(res_tr['id'],'job1')
            mock_enq.assert_called_once()
        csv_with_note=m.export_library_csv().body.decode('utf-8-sig')
        self.assertIn('观影笔记',csv_with_note)
        self.assertIn('经典名场面备忘',csv_with_note)


if __name__=='__main__':unittest.main()
