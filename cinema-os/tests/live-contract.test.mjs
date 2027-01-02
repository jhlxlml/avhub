import {test} from 'node:test';
import assert from 'node:assert/strict';
import {adaptLiveMedia,livePage,liveScanStatus,liveSort} from '../src/services/LiveCatalog.ts';

test('formal identity, seconds, progress and user rating remain distinct',()=>{
 const media=adaptLiveMedia({id:7,title:'作品',name:'clip.mkv',path:'C:\\owned\\clip.mkv',kind:'episode',series_id:8,season:0,episode:2,duration:5400,progress:1350,rating:4,favorite:1,watched:0,last_played:1700000000,tags:['测试'],audio_tracks:[],thumbnail_url:'/thumbs/7?v=1700000000.5'});
 assert.equal(media.id,'live:media:7');assert.equal(media.mediaType,'other');
 assert.equal(media.duration,90);assert.equal(media.progress,25);
 assert.equal(media.nativeData.durationSeconds,5400);assert.equal(media.nativeData.progressSeconds,1350);
 assert.equal(media.nativeData.seriesId,8);assert.equal(media.nativeData.episode,2);assert.equal(media.nativeData.season,0);
 assert.equal(media.nativeData.userRating,4);assert.equal(media.rating,null);assert.equal(media.year,0);assert.equal(media.backdrop,'');
 assert.equal(media.lastPlayed,1700000000000);assert.equal(media.favorite,true);
});
test('untrusted identity, rating, arrays and remote artwork fail at the boundary',()=>{
 for(const patch of [{id:'7'},{id:-1},{rating:8},{tags:{}},{kind:'jav'},{thumbnail_url:'/thumbs/8?v=1'},{thumbnail_url:'https://example.com/art.jpg'}])assert.throws(()=>adaptLiveMedia({id:7,...patch}));
 assert.throws(()=>livePage({items:[],total:2,page:3,pages:2}));
});
test('unknown duration does not fabricate playback progress or source score',()=>{
 const media=adaptLiveMedia({id:1,kind:'video',duration:null,progress:100,rating:null});
 assert.equal(media.progress,0);assert.equal(media.nativeData.progressSeconds,100);assert.equal(media.rating,null);
});
test('all UI sorts map to backend sort spellings',()=>{
 assert.deepEqual(['added','recent','lastPlayed','modified','name','title','duration','resolution','size','rating','year','number','releaseDate','maker'].flatMap(sort=>['asc','desc'].map(direction=>liveSort(sort,direction))),['added_asc','added','recent_asc','recent','recent_asc','recent','modified_asc','modified_desc','name','name_desc','name','name_desc','duration_asc','duration_desc','resolution_asc','resolution_desc','size_asc','size_desc','rating_asc','rating_desc','year_asc','year_desc','number_asc','number_desc','release_date_asc','release_date_desc','maker_asc','maker_desc']);
});
test('adaptLiveMedia consumes catalog enrichment fields',()=>{
 const media=adaptLiveMedia({id:9,title:'Raw',name:'raw.mp4',kind:'video',catalog_media_type:'jav',catalog_metadata_status:'matched',catalog_number:'SSIS-001',catalog_normalized_number:'SSIS001',catalog_maker:'S1',catalog_release_date:'2024-06-01',catalog_year:2024,catalog_localized_title:'中文片名'});
 assert.equal(media.mediaType,'jav');assert.equal(media.metadataStatus,'matched');
 if(media.mediaType==='jav'){assert.equal(media.number,'SSIS-001');assert.equal(media.maker,'S1');assert.equal(media.releaseDate,'2024-06-01');}
 assert.equal(media.year,2024);assert.equal(media.localizedTitle,'中文片名');
});
test('liveScanStatus accepts ScanManager snapshot shape with errors array',()=>{
 const parsed=liveScanStatus({id:'abc',root_id:1,state:'completed',total:12,processed:12,updated:2,current:'',error_count:3,errors:[{path:'a.mp4',message:'无法读取'},{path:'b.mp4',message:'无法读取'}],error_summary:[{message:'无法读取',count:2},{message:'权限不足',count:1}]});
 assert.equal(parsed.status,'completed');assert.equal(parsed.scanned,12);assert.equal(parsed.total,12);assert.equal(parsed.errors,3);assert.equal(parsed.message,'无法读取');assert.equal(parsed.root_id,1);
 assert.equal(parsed.errorItems.length,2);assert.equal(parsed.errorItems[0].path,'a.mp4');
 assert.equal(parsed.errorSummary.length,2);assert.equal(parsed.errorSummary[0].count,2);
});
