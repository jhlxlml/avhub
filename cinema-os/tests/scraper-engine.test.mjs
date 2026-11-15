import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,readdirSync} from 'node:fs';
import path from 'node:path';
import {ScraperEngine} from '../../build/cinema-os/scraper-engine/engine.mjs';
import {searchProvider,hydrateCandidate} from '../../build/cinema-os/scraper-engine/providers.mjs';
import {AssetCache} from '../../build/cinema-os/scraper-engine/cache.mjs';

mkdirSync('build/cinema-os',{recursive:true});
const folder=()=>mkdtempSync(path.resolve('build/cinema-os/scraper-engine-test-'));
const credentials={tmdbToken:'TEST_TMDB_SECRET',dmmApiId:'TEST_DMM_SECRET',dmmAffiliateId:'TEST_AFFILIATE_SECRET'};
const response=(value,status=200)=>({status,headers:new Headers({'content-type':'application/json'}),bytes:Buffer.from(JSON.stringify(value))});
const details={id:11,title:'协议样本作品',original_title:'Fixture Movie',overview:'只用于协议测试',runtime:90,release_date:'2020-01-02',vote_average:8,poster_path:'/fixture.jpg',genres:[{id:1,name:'剧情'}],credits:{cast:[{id:10,name:'虚构演员',character:'角色',profile_path:'/actor.jpg'}],crew:[{job:'Director',name:'虚构导演'}]},images:{backdrops:[{file_path:'/scene.jpg'}]}};
const fixture=async(url)=>response(url.pathname.includes('/search/')?{results:[details]}:details);
const waitFor=async(engine,predicate)=>{const end=Date.now()+5000;while(Date.now()<end){const snapshot=engine.snapshot();if(predicate(snapshot))return snapshot;await new Promise(resolve=>setTimeout(resolve,5));}throw new Error('Fixture task did not reach expected state');};

test('batch preview is local; confirmed creation is atomic at capacity and bulk controls retain task identities',async()=>{
 let calls=0;
 const engine=new ScraperEngine(folder(),()=>credentials,()=>'session',async(url)=>{calls++;return fixture(url);});
 const input={provider:'tmdb',mediaType:'movie',queries:['tmdb:movie:11','TMDB : movie : 11','tmdb:tv:11','Other']};
 const preview=await engine.invoke({op:'preview-batch',...input});
 assert.equal(preview.batch.readyCount,2);assert.equal(preview.batch.duplicateCount,1);assert.equal(preview.batch.blockedCount,1);assert.equal(calls,0);assert.equal(engine.snapshot().tasks.length,0);
 await assert.rejects(()=>engine.invoke({op:'batch-search',...input}),/确认/);assert.equal(engine.snapshot().tasks.length,0);
 const batch=await engine.invoke({op:'batch-search',...input,confirmed:true});assert.equal(batch.ids.length,2);
 await waitFor(engine,snapshot=>snapshot.tasks.every(task=>task.state==='needs-confirmation'));
 await engine.invoke({op:'control-many',ids:batch.ids,action:'pause'});assert.ok(engine.snapshot().tasks.every(task=>task.state==='paused'));
 await engine.invoke({op:'control-many',ids:batch.ids,action:'resume'});await waitFor(engine,snapshot=>snapshot.tasks.every(task=>task.state==='needs-confirmation'));
 await engine.invoke({op:'control-many',ids:batch.ids,action:'cancel'});assert.ok(engine.snapshot().tasks.every(task=>task.state==='cancelled'));
 await engine.invoke({op:'control-many',ids:batch.ids,action:'retry'});await waitFor(engine,snapshot=>snapshot.tasks.every(task=>task.state==='needs-confirmation'));
 assert.deepEqual(engine.snapshot().tasks.map(task=>task.id),batch.ids);
 await engine.invoke({op:'batch-search',provider:'tmdb',mediaType:'movie',queries:Array.from({length:47},(_,index)=>`Item ${index}`),confirmed:true});
 await waitFor(engine,snapshot=>snapshot.tasks.every(task=>task.state==='needs-confirmation'));
 const before=engine.snapshot();await assert.rejects(()=>engine.invoke({op:'batch-search',provider:'tmdb',mediaType:'movie',queries:['One','Two'],confirmed:true}),/本批未创建/);assert.deepEqual(engine.snapshot(),before);
 await engine.close();
});

test('bulk pause aborts an active source request and preserves queued work for explicit resume',async()=>{
 let aborted=0;
 const engine=new ScraperEngine(folder(),()=>credentials,()=>'session',async(_url,options)=>new Promise((_resolve,reject)=>{options.signal.addEventListener('abort',()=>{aborted++;reject(new Error('aborted fixture'));},{once:true});}));
 const batch=await engine.invoke({op:'batch-search',provider:'tmdb',mediaType:'movie',queries:['One','Two'],confirmed:true});
 await engine.invoke({op:'control-many',ids:batch.ids,action:'pause'});
 await new Promise(resolve=>setImmediate(resolve));assert.equal(aborted,1);assert.ok(engine.snapshot().tasks.every(task=>task.state==='paused'));
 await engine.invoke({op:'control-many',ids:batch.ids,action:'cancel'});assert.ok(engine.snapshot().tasks.every(task=>task.state==='cancelled'));await engine.close();
});

test('official TMDB search and hydration preserve source IDs, seconds, actors and image roles',async()=>{
 const calls=[];const request=async(url,options)=>{calls.push({url,options});return fixture(url);};
 const candidates=await searchProvider('tmdb','样本','movie',credentials,new AbortController().signal,request);
 assert.equal(candidates[0].identity,'tmdb:movie:11');assert.equal(candidates[0].hydrated,false);assert.equal(calls[0].options.headers.Authorization,'Bearer TEST_TMDB_SECRET');
 const hydrated=await hydrateCandidate(candidates[0],credentials,new AbortController().signal,request);
 assert.equal(hydrated.id,candidates[0].id);assert.equal(hydrated.fields.durationSeconds,5400);assert.deepEqual(hydrated.fields.rating,{value:8,scale:10,source:'TMDB'});assert.equal(hydrated.fields.cast[0].name,'虚构演员');assert.deepEqual(new Set(hydrated.assets.map(asset=>asset.role)),new Set(['poster','actor','gallery']));
 await assert.rejects(()=>searchProvider('tmdb','tmdb:tv:11','movie',credentials,new AbortController().signal,request));
 const series=await searchProvider('tmdb','tmdb:tv:11','anime',credentials,new AbortController().signal,async(url)=>{assert.equal(url.pathname,'/3/tv/11');return response({...details,name:'虚构动漫',original_name:'Anime',seasons:[{season_number:0,name:'特别篇',episode_count:1}]});});assert.equal(series[0].mediaType,'anime');assert.equal(series[0].fields.seasons[0].number,0);
});

test('DMM maps complete product data and omits credential request envelopes',async()=>{
 const products=await searchProvider('dmm','cid:fixture001','jav',credentials,new AbortController().signal,async(url)=>{
  assert.equal(url.hostname,'api.dmm.com');assert.equal(url.searchParams.get('cid'),'fixture001');
  return response({request:{api_id:'TEST_DMM_SECRET'},result:{status:200,items:[{content_id:'fixture001',product_id:'FIXTURE-001',title:'虚构 JAV 协议样本',date:'2020-02-03 00:00:00',volume:'120',review:{average:'4.5'},iteminfo:{actress:[{id:1,name:'虚构演员'}],maker:[{name:'虚构片商'}]},imageURL:{large:'https://pics.dmm.co.jp/fixture.jpg'},sampleImageURL:{sample_l:{image:['https://pics.dmm.co.jp/scene.jpg']}}}]}});
 });
 assert.equal(products[0].fields.durationSeconds,7200);assert.equal(products[0].fields.rating.scale,5);assert.equal(products[0].fields.maker,'虚构片商');assert.equal(products[0].hydrated,true);assert.ok(!JSON.stringify(products).includes('TEST_DMM_SECRET'));
});

test('credential errors, rate limits and unsupported providers fail honestly',async()=>{
 let calls=0;const request=async()=>{calls++;return response({},429);};
 await assert.rejects(()=>searchProvider('tmdb','query','movie',{...credentials,tmdbToken:''},new AbortController().signal,request),/Token/);assert.equal(calls,0);
 await assert.rejects(()=>searchProvider('tmdb','query','movie',credentials,new AbortController().signal,request),/限流/);
 await assert.rejects(()=>searchProvider('tmdb','query','jav',credentials,new AbortController().signal,request),/JAV/);
});

test('persisted candidates need identity confirmation; merges keep manual empty values and reject stale revisions',async()=>{
 const directory=folder(),engine=new ScraperEngine(directory,()=>credentials,()=>'session',fixture);
 const queued=await engine.invoke({op:'search',provider:'tmdb',query:'Fixture',mediaType:'movie'});
 let snapshot=await waitFor(engine,snapshot=>snapshot.tasks[0].state==='needs-confirmation');assert.equal(snapshot.records.length,0);
 let candidate=snapshot.tasks[0].candidates[0];
 await assert.rejects(()=>engine.invoke({op:'apply',taskId:queued.id,candidateId:candidate.id,keys:['title'],confirmed:true}),/完整资料/);
 await engine.invoke({op:'hydrate',taskId:queued.id,candidateId:candidate.id});candidate=engine.snapshot().tasks[0].candidates[0];
 await assert.rejects(()=>engine.invoke({op:'apply',taskId:queued.id,candidateId:candidate.id,keys:['title'],confirmed:false}),/身份/);
 await engine.invoke({op:'apply',taskId:queued.id,candidateId:candidate.id,keys:Object.keys(candidate.fields),confirmed:true});
 let record=engine.snapshot().records[0];assert.ok(record.id.startsWith('scrape:'));
 await engine.invoke({op:'edit',id:record.id,revision:record.revision,fields:{overview:''}});record=engine.snapshot().records[0];
 await assert.rejects(()=>engine.invoke({op:'edit',id:record.id,revision:1,fields:{title:'stale'}}),/变化/);
 const second=await engine.invoke({op:'search',provider:'tmdb',query:'Fixture',mediaType:'movie'});snapshot=await waitFor(engine,snapshot=>snapshot.tasks.find(task=>task.id===second.id)?.state==='needs-confirmation');candidate=snapshot.tasks.find(task=>task.id===second.id).candidates[0];await engine.invoke({op:'hydrate',taskId:second.id,candidateId:candidate.id});
 await engine.invoke({op:'apply',taskId:second.id,candidateId:candidate.id,recordId:record.id,revision:record.revision,keys:['overview','title'],confirmed:true});assert.equal(engine.snapshot().records[0].fields.overview,'');assert.equal(engine.snapshot().records[0].fieldSources.overview,'manual');
 await engine.close();const reopened=new ScraperEngine(directory,()=>credentials,()=>'session',fixture);assert.equal(reopened.snapshot().records[0].id,record.id);assert.equal(reopened.snapshot().records[0].sources.length,2);assert.ok(!readFileSync(path.join(directory,'catalogue.json'),'utf8').includes('TEST_TMDB_SECRET'));await reopened.close();
});

test('pause, cancel and restart recovery abort real task work without pretending completion',async()=>{
 let aborted=false;const blocked=async(_url,options)=>new Promise((_resolve,reject)=>{options.signal.addEventListener('abort',()=>{aborted=true;reject(new Error('aborted'));},{once:true});});
 const directory=folder(),engine=new ScraperEngine(directory,()=>credentials,()=>'session',blocked);
 const task=await engine.invoke({op:'search',provider:'tmdb',query:'等待取消','mediaType':'movie'});await waitFor(engine,snapshot=>snapshot.tasks[0].state==='searching');await engine.invoke({op:'task',id:task.id,action:'pause'});assert.equal(aborted,true);assert.equal(engine.snapshot().tasks[0].state,'paused');await engine.close();
 const reopened=new ScraperEngine(directory,()=>credentials,()=>'session',fixture);assert.equal(reopened.snapshot().tasks[0].state,'paused');await reopened.invoke({op:'task',id:task.id,action:'resume'});await waitFor(reopened,snapshot=>snapshot.tasks[0].state==='needs-confirmation');await reopened.invoke({op:'task',id:task.id,action:'cancel'});assert.equal(reopened.snapshot().tasks[0].state,'cancelled');await reopened.close();
});

test('local imports are real persistent independent records and foreign directories are rejected',async()=>{
 const directory=folder(),engine=new ScraperEngine(directory,()=>credentials,()=>'empty',fixture);
 await engine.invoke({op:'import',items:[{name:'owned.nfo',mediaType:'jav',fields:{title:'明确选取的虚构资料',number:'DEMO-1',cast:[{name:'虚构演员',aliases:['别名']}]},raw:{customField:'保留'}}]});const record=engine.snapshot().records[0];assert.equal(record.sources[0].raw.customField,'保留');assert.equal(record.assets.length,0);await assert.rejects(()=>engine.invoke({op:'remove-file',path:'E:/downloads'}),/未授权/);await assert.rejects(()=>engine.invoke({op:'search',provider:'FC2',mediaType:'jav',query:'x'}),/尚未实现/);await engine.close();
 const other=folder();writeFileSync(path.join(other,'user.txt'),'untouched');assert.throws(()=>new ScraperEngine(other,()=>credentials,()=>'empty'),/非刮削/);assert.equal(readFileSync(path.join(other,'user.txt'),'utf8'),'untouched');
});

test('exports stay inside owned storage, escape XML and preserve complete JSON sources',async()=>{
 const directory=folder(),engine=new ScraperEngine(directory,()=>credentials,()=>'empty',fixture);
 await engine.invoke({op:'import',items:[{name:'owned.nfo',mediaType:'jav',fields:{title:'A & B <样本>',number:'DEMO-1',durationSeconds:5400,cast:[{name:'虚构演员',aliases:['别名']}],rating:{value:4,scale:5,source:'fixture'}},raw:{extra:'保留'}}]});const record=engine.snapshot().records[0];
 const exported=await engine.invoke({op:'export',id:record.id,revision:record.revision,format:'nfo'});const target=engine.exportPath(exported.id);assert.ok(target.startsWith(directory+path.sep+'exports'+path.sep));const xml=readFileSync(target,'utf8');assert.match(xml,/A &amp; B &lt;样本&gt;/);assert.match(xml,/<runtime>90<\/runtime>/);assert.match(xml,/<alias>别名<\/alias>/);
 const complete=await engine.invoke({op:'export',id:record.id,revision:record.revision,format:'json'});assert.equal(JSON.parse(readFileSync(engine.exportPath(complete.id),'utf8')).sources[0].raw.extra,'保留');assert.throws(()=>engine.exportPath('../../outside.json'),/无效/);
 await assert.rejects(()=>engine.invoke({op:'delete-record',id:record.id,revision:record.revision,confirmed:false}),/确认/);await engine.invoke({op:'delete-record',id:record.id,revision:record.revision,confirmed:true});assert.equal(engine.snapshot().records.length,0);assert.ok(readFileSync(engine.exportPath(complete.id)).length>0);await engine.close();
});

test('image cache validates URLs, bytes and checksums; cancellation leaves no cached entry',async()=>{
 const directory=folder(),png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6QmQAAAAASUVORK5CYII=','base64');let calls=0;
 const cache=new AssetCache(directory,async()=>{calls++;return {status:200,headers:new Headers({'etag':'fixture'}),bytes:png};});
 await assert.rejects(()=>cache.download('https://127.0.0.1/private',new AbortController().signal),/允许名单/);assert.equal(calls,0);
 const url='https://image.tmdb.org/t/p/original/fixture.png';await cache.download(url,new AbortController().signal);await cache.download(url,new AbortController().signal);assert.equal(calls,1);assert.match(cache.read(url),/^data:image\/png;base64,/);
 const image=path.join(directory,'images',readdirSync(path.join(directory,'images'))[0]);writeFileSync(image,'corrupt');assert.throws(()=>cache.read(url),/校验失败/);cache.clear();assert.equal(cache.stats().entries,0);
 const controller=new AbortController(),cancelled=new AssetCache(folder(),async()=>{controller.abort();return {status:200,headers:new Headers(),bytes:png};});await assert.rejects(()=>cancelled.download(url,controller.signal),/取消/);assert.equal(cancelled.stats().entries,0);
});

test('the task bound never discards an active or awaiting-confirmation task',async()=>{
 const engine=new ScraperEngine(folder(),()=>credentials,()=>'session',fixture),ids=[];
 for(let index=0;index<50;index++){const task=await engine.invoke({op:'search',provider:'tmdb',query:String(index),mediaType:'movie'});ids.push(task.id);await waitFor(engine,snapshot=>snapshot.tasks.find(item=>item.id===task.id)?.state==='needs-confirmation');}
 await assert.rejects(()=>engine.invoke({op:'search',provider:'tmdb',query:'overflow',mediaType:'movie'}),/50/);assert.deepEqual(engine.snapshot().tasks.map(task=>task.id),ids);await engine.close();
});
