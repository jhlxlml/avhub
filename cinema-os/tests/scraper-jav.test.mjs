import {avPage,avWork,avSearch} from './fixtures/avbase.mjs';
import {mgSearch,mgDetail} from './fixtures/mgstage.mjs';
import {fc2Detail} from './fixtures/fc2.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync} from 'node:fs';
import path from 'node:path';
import {writeNfo} from '../../build/cinema-os/scraper-engine/nfo.mjs';
import {parseBackup} from '../../build/cinema-os/scraper-engine/backups.mjs';
import {ScraperEngine} from '../../build/cinema-os/scraper-engine/engine.mjs';
import {searchProvider,hydrateCandidate} from '../../build/cinema-os/scraper-engine/providers.mjs';
import {findGfriendsPortrait,isGfriendsImageUrl} from '../../build/cinema-os/scraper-engine/gfriends.mjs';
import {recognizeBatch,compareCandidateNumber} from '../../build/cinema-os/scraper-engine/query.mjs';

const credentials={tmdbToken:'',dmmApiId:'',dmmAffiliateId:''};
const response=(html,status=200)=>({status,headers:new Headers({'content-type':'text/html; charset=utf-8'}),bytes:Buffer.from(html)});
const signal=()=>new AbortController().signal;
const dbSearch='<div class="movie-list"><a class="box" href="/v/FixtureA"><div class="video-title"><strong>DEMO-00123</strong>虚构资料甲</div></a><a class="box" href="/v/FixtureB"><div class="video-title"><strong>DEMO-00123</strong>虚构资料乙</div></a><a class="box" href="https://untrusted.invalid/v/evil"><div class="video-title">广告</div></a></div>';
const dbDetail='<h2 class="title is-4"><strong class="current-title">虚构资料甲 &amp; 原名</strong></h2><a class="button is-white copy-to-clipboard" data-clipboard-text="DEMO-00123"></a><div><strong>片商:</strong><span>虚构片商</span></div><div><strong>日期:</strong><span>2020/1/2</span></div><div><strong>類別:</strong><a>剧情</a></div><div><strong>演員:</strong><a class="actor-female">虚构演员</a></div><img class="video-cover" src="https://c0.jdbstatic.com/covers/fixture.jpg"><div class="tile-images preview-images"><a class="tile-item" href="https://c0.jdbstatic.com/samples/fixture.jpg"></a><a class="tile-item" href="http://127.0.0.1/private.jpg"></a></div>';
const waitFor=async(engine,predicate)=>{const end=Date.now()+5000;while(Date.now()<end){const snapshot=engine.snapshot();if(predicate(snapshot))return snapshot;await new Promise(resolve=>setTimeout(resolve,5));}throw new Error('Jav fixture did not reach expected state');};

test('FC2 direct IDs preserve zeros, source facts and duration without invented actors or labels',async()=>{
 const urls=[];const candidates=await searchProvider('fc2','FC2-PPV-0012345','jav',credentials,signal(),async url=>{urls.push(url.href);return response(fc2Detail);});const item=candidates[0];assert.equal(item.identity,'fc2:0012345');assert.equal(item.fields.number,'FC2-PPV-0012345');assert.equal(item.fields.title,'虚构 FC2 作品');assert.equal(item.fields.durationSeconds,3723);assert.equal(item.fields.releaseDate,'2021-02-03');assert.deepEqual(item.fields.cast,[]);assert.equal(item.fields.label,undefined);assert.equal(item.fields.seriesName,undefined);assert.equal(item.fields.studio,'虚构销售者');assert.deepEqual(item.assets.map(asset=>asset.role),['cover','gallery']);assert.equal(urls[0],'https://adult.contents.fc2.com/article/0012345/');assert.equal(item.numberCheck.status,'same');
});

test('FC2 prefers an explicit original cover and falls back from unapproved metadata without inventing image URLs',async()=>{
 const original='https://storage202000.contents.fc2.com/file/fixture/original.jpg';
 for(const url of [original,'https://unapproved.example/original.jpg','http://storage202000.contents.fc2.com/file/fixture/original.jpg','https://storage202000.contents.fc2.com.evil.example/file.jpg','https://storage202000x.contents.fc2.com/file.jpg','https://storage202000.contents.fc2.com:444/file.jpg']){
  const [candidate]=await searchProvider('fc2','FC2-PPV-0012345','jav',credentials,signal(),async()=>response(`<meta property="og:image" content="${url}">${fc2Detail}`));
  assert.equal(candidate.assets.filter(asset=>asset.role==='cover').length,url===original?2:1);
  assert.equal(candidate.assets.find(asset=>asset.role==='cover').variant,url===original?'original':'thumbnail');
  assert.equal(candidate.assets.find(asset=>asset.role==='cover').url,url===original?original:'https://contents-thumbnail2.fc2.com/fixture/cover.jpg');
  assert.equal(candidate.assets.find(asset=>asset.role==='gallery').url,'https://contents-thumbnail2.fc2.com/fixture/scene.jpg');
 }
 const engine=new ScraperEngine(mkdtempSync(path.resolve('build/cinema-os/fc2-variants-')),()=>credentials,()=>'empty',async()=>response('<meta property="og:image" content="'+original+'">'+fc2Detail));
 const {id}=await engine.invoke({op:'search',provider:'fc2',mediaType:'jav',query:'FC2-PPV-0012345'});await waitFor(engine,s=>s.tasks[0].state==='needs-confirmation');const candidate=engine.snapshot().tasks[0].candidates[0];await engine.invoke({op:'apply',taskId:id,candidateId:candidate.id,keys:['title','number'],includeImages:true,confirmed:true});
 const nfo=writeNfo(engine.snapshot().records[0]);assert.equal((nfo.match(/<cover>/g)??[]).length,1);assert.ok(nfo.includes(original));
 const backup=await engine.invoke({op:'backup-export'}),body=JSON.parse(readFileSync(engine.exportPath(backup.id),'utf8'));assert.deepEqual(parseBackup(body).records,engine.snapshot().records);body.records[0].assets[0].variant='invented';assert.throws(()=>parseBackup(body),/图片版本/);await engine.close();
});

test('FC2 source refuses foreign numbering, missing identity and unverifiable pages',async()=>{
 let calls=0;await assert.rejects(()=>searchProvider('fc2','DEMO-00123','jav',credentials,signal(),async()=>{calls++;throw new Error('Unexpected');}),/FC2/);assert.equal(calls,0);
 assert.deepEqual(await searchProvider('fc2','FC2-PPV-0012345','jav',credentials,signal(),async()=>response('<title>お探しの商品が見つかりません</title>')),[]);
 await assert.rejects(()=>searchProvider('fc2','FC2-PPV-0012345','jav',credentials,signal(),async()=>response('<title>verification</title>')),/可验证/);
 await assert.rejects(()=>searchProvider('fc2','FC2-PPV-0012345','jav',credentials,signal(),async()=>response(fc2Detail.replaceAll('0012345','0012346'))),/可验证/);
 assert.equal(recognizeBatch(['FC2-PPV-0012345','DEMO-00123'],'jav','fc2')[0].status,'ready');assert.equal(recognizeBatch(['FC2-PPV-0012345','DEMO-00123'],'jav','fc2')[1].status,'blocked');
});

test('MDCz MGStage parses observed metadata and original score without an age cookie or guessed publisher',async()=>{
 const calls=[];const request=async(url,options)=>{calls.push({url,options});return response(url.pathname.startsWith('/search/')?mgSearch:mgDetail);};
 const candidates=await searchProvider('mgstage','259LUXU-00123','jav',credentials,signal(),request);assert.equal(candidates.length,2);assert.equal(candidates[0].identity,'mgstage:product/product_detail/259LUXU-00123/');assert.equal(candidates[1].numberCheck.status,'different');
 const detail=await hydrateCandidate(candidates[0],credentials,signal(),request);assert.equal(detail.fields.title,'虚构页面作品甲');assert.equal(detail.fields.overview,'虚构简介');assert.equal(detail.fields.releaseDate,'2021-02-03');assert.equal(detail.fields.cast[0].name,'虚构演员');assert.deepEqual(detail.fields.rating,{value:4.5,scale:5,source:'MGStage'});assert.equal(detail.fields.label,undefined);assert.equal(detail.numberCheck.status,'same');assert.deepEqual(detail.assets.map(asset=>asset.role),['cover','gallery']);assert.ok(calls.every(call=>!new Headers(call.options.headers).has('cookie')));assert.equal(calls[0].url.searchParams.get('search_word'),'259LUXU-00123');
});

test('MGStage access failures and changed layouts do not turn into empty successful searches',async()=>{
 for(const [body,status,pattern] of [['',403,/拒绝访问/],['',302,/跳转或验证/],['<title>年齢確認</title>',200,/年龄验证/],['<div>unexpected</div>',200,/MGStage 搜索结构/],['',429,/限流/]])await assert.rejects(()=>searchProvider('mgstage','SIRO-00123','jav',credentials,signal(),async()=>response(body,status)),pattern);
 assert.deepEqual(await searchProvider('mgstage','SIRO-00123','jav',credentials,signal(),async()=>response('<div class="search_no_result">検索結果0件</div>')),[]);
 await assert.rejects(()=>searchProvider('mgstage','SIRO-00123','jav',credentials,signal(),async()=>response('<a href="https://untrusted.invalid/product/product_detail/fixture/">ad</a>')),/同站作品地址/);
 const [candidate]=await searchProvider('mgstage','259LUXU-00123','jav',credentials,signal(),async()=>response(mgSearch));let calls=0;await assert.rejects(()=>hydrateCandidate({...candidate,externalId:'product/product_detail/../../private'},credentials,signal(),async()=>{calls++;throw new Error('Unexpected request');}),/详情地址/);assert.equal(calls,0);
 await assert.rejects(()=>hydrateCandidate(candidate,credentials,signal(),async()=>response('<title>title without identity</title>')),/作品编号/);
});

test('MGStage keeps unknown score scale and does not double or invent ratings',async()=>{
 const [candidate]=await searchProvider('mgstage','259LUXU-00123','jav',credentials,signal(),async()=>response(mgSearch));
 const unknownScale=await hydrateCandidate(candidate,credentials,signal(),async()=>response(mgDetail.replace('4.5 / 5','4.5')));assert.deepEqual(unknownScale.fields.rating,{value:4.5,scale:null,source:'MGStage'});assert.equal(unknownScale.raw.ratingText,'4.5');
 const absent=await hydrateCandidate(candidate,credentials,signal(),async()=>response(mgDetail.replace('4.5 / 5','未评分')));assert.equal(absent.fields.rating,undefined);
});

test('MGStage reviewed data, source score and neutral cache survive restart',async()=>{
 mkdirSync('build/cinema-os',{recursive:true});const directory=mkdtempSync(path.resolve('build/cinema-os/mgstage-record-test-')),png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3ioAAAAASUVORK5CYII=','base64');let imageCalls=0;
 const request=async url=>{if(url.hostname==='image.mgstage.com'){imageCalls++;return {status:200,headers:new Headers({'content-type':'image/png'}),bytes:png};}return response(url.pathname.startsWith('/search/')?mgSearch:mgDetail);};
 const engine=new ScraperEngine(directory,()=>credentials,()=>'empty',request),queued=await engine.invoke({op:'search',provider:'mgstage',query:'259LUXU-00123',mediaType:'jav'});await waitFor(engine,s=>s.tasks[0].state==='needs-confirmation');const candidateId=engine.snapshot().tasks[0].candidates[0].id;await engine.invoke({op:'hydrate',taskId:queued.id,candidateId});const candidate=engine.snapshot().tasks[0].candidates[0];await engine.invoke({op:'apply',taskId:queued.id,candidateId,keys:Object.keys(candidate.fields),includeImages:true,confirmed:true});const record=engine.snapshot().records[0];await engine.invoke({op:'images',id:record.id,revision:record.revision});await waitFor(engine,s=>s.tasks.every(task=>task.state==='complete'));assert.equal(imageCalls,2);await engine.close();
 const reopened=new ScraperEngine(directory,()=>credentials,()=>'empty',request);assert.deepEqual(reopened.snapshot().records[0],record);assert.equal(reopened.snapshot().records[0].sources[0].raw.ratingText,'4.5 / 5');const image=await reopened.invoke({op:'image',id:record.id,assetId:record.assets[0].id});assert.deepEqual(Buffer.from(image.dataUrl.split(',')[1],'base64'),png);assert.equal(imageCalls,2);await reopened.close();
});

test('MDCz AVBase reuse separates maker identities, preserves products and maps structured metadata',async()=>{
 const request=async url=>response(avPage(url.search?avSearch:{work:avWork}));
 const candidates=await searchProvider('avbase','DEMO-00123','jav',credentials,signal(),request);
 assert.equal(candidates.length,3);assert.equal(candidates[0].raw.searchWorks.length,2);assert.notEqual(candidates[0].identity,candidates[1].identity);assert.equal(candidates[2].numberCheck.status,'different');
 const detail=await hydrateCandidate(candidates[0],credentials,signal(),request);assert.equal(detail.identity,'avbase:works/makerA:DEMO-00123');assert.equal(detail.fields.title,'虚构结构化作品');assert.equal(detail.fields.durationSeconds,5400);assert.equal(detail.fields.overview,'虚构简介');assert.equal(detail.fields.releaseDate,'2021-02-03');assert.equal(detail.fields.cast[0].name,'虚构演员');assert.deepEqual(detail.assets.map(asset=>asset.role),['cover','poster','gallery','gallery']);assert.equal(detail.raw.rawWork.products[0].unknownSourceField,'原字段保留');assert.equal(detail.raw.rawWork.products[1].iteminfo.volume,'120');assert.equal(detail.raw.search.searchWorks.length,2);
});

test('AVBase does not treat changed page structures as misses or unknown duration text as minutes',async()=>{
 for(const html of ['<html>script-only page</html>',avPage({}),avPage({works:null}),'<script id="__NEXT_DATA__">bad json</script>'])await assert.rejects(()=>searchProvider('avbase','DEMO-00123','jav',credentials,signal(),async()=>response(html)),/AVBase/);
 assert.deepEqual(await searchProvider('avbase','DEMO-00123','jav',credentials,signal(),async()=>response(avPage({works:[]}))),[]);
 const [candidate]=await searchProvider('avbase','DEMO-00123','jav',credentials,signal(),async()=>response(avPage(avSearch)));
 const detail=await hydrateCandidate(candidate,credentials,signal(),async()=>response(avPage({work:{...avWork,products:[{iteminfo:{volume:'1時間30分'}}]}})));assert.equal(detail.fields.durationSeconds,undefined);assert.equal(detail.raw.rawWork.products[0].iteminfo.volume,'1時間30分');
});

test('AVBase refuses changed maker/work identities and foreign or malformed source paths',async()=>{
 const [candidate]=await searchProvider('avbase','DEMO-00123','jav',credentials,signal(),async()=>response(avPage(avSearch)));
 for(const work of [{...avWork,prefix:'makerB'},{...avWork,work_id:'DEMO-99999'}])await assert.rejects(()=>hydrateCandidate(candidate,credentials,signal(),async()=>response(avPage({work}))),/片商前缀/);
 let calls=0;await assert.rejects(()=>hydrateCandidate({...candidate,externalId:'works/../../search?q=private'},credentials,signal(),async()=>{calls++;throw new Error('Unexpected request');}),/详情地址/);assert.equal(calls,0);
 await assert.rejects(()=>searchProvider('avbase','DEMO-00123','jav',credentials,signal(),async()=>response(avPage({works:[{...avWork,prefix:'https://untrusted.invalid/'}]}))),/详情地址/);
});

test('AVBase source products survive reviewed apply, JSON export and restart without filling unknown fields',async()=>{
 mkdirSync('build/cinema-os',{recursive:true});const directory=mkdtempSync(path.resolve('build/cinema-os/avbase-record-test-')),engine=new ScraperEngine(directory,()=>credentials,()=>'empty',async url=>response(avPage(url.search?avSearch:{work:avWork})));
 const queued=await engine.invoke({op:'search',provider:'avbase',query:'DEMO-00123',mediaType:'jav'});await waitFor(engine,s=>s.tasks[0].state==='needs-confirmation');const candidateId=engine.snapshot().tasks[0].candidates[0].id;await engine.invoke({op:'hydrate',taskId:queued.id,candidateId});const candidate=engine.snapshot().tasks[0].candidates[0];await engine.invoke({op:'apply',taskId:queued.id,candidateId,keys:Object.keys(candidate.fields),confirmed:true});const record=engine.snapshot().records[0];assert.equal(record.fieldSources.overview,'avbase');assert.equal(record.fields.rating,undefined);assert.equal(record.sources[0].raw.rawWork.products.length,2);const exported=await engine.invoke({op:'export',id:record.id,revision:record.revision,format:'json'});assert.equal(JSON.parse(readFileSync(engine.exportPath(exported.id),'utf8')).sources[0].raw.rawWork.products[0].unknownSourceField,'原字段保留');await engine.close();const reopened=new ScraperEngine(directory,()=>credentials,()=>'empty');assert.deepEqual(reopened.snapshot().records[0],record);await reopened.close();
});

test('number evidence preserves zeros and separates format agreement from identity approval',()=>{
 assert.equal(compareCandidateNumber('ｄｅｍｏ＿００１２３-CD02','DEMO-00123').status,'same');
 assert.equal(compareCandidateNumber('DEMO-00123','DEMO-123').status,'different');
 assert.equal(compareCandidateNumber('DEMO-00123','DEMO-00123','DEMO-99999').status,'different');
 assert.equal(compareCandidateNumber('虚构片名','DEMO-00123','DEMO-99999').status,'different');
 assert.equal(compareCandidateNumber('虚构片名','DEMO-00123','DEMO-00123').status,'unknown');
 assert.equal(compareCandidateNumber('DEMO-00123','DEMO-00123','特殊编号').status,'unknown');
});

test('number differences require their own confirmation and remain in persisted source history',async()=>{
 mkdirSync('build/cinema-os',{recursive:true});const directory=mkdtempSync(path.resolve('build/cinema-os/jav-review-test-'));
 const engine=new ScraperEngine(directory,()=>credentials,()=>'empty',async(url)=>response(url.pathname==='/search'?dbSearch:dbDetail.replaceAll('DEMO-00123','DEMO-99999')));
 const queued=await engine.invoke({op:'search',provider:'javdb',query:'DEMO-00123',mediaType:'jav'});await waitFor(engine,s=>s.tasks[0].state==='needs-confirmation');
 const candidateId=engine.snapshot().tasks[0].candidates[0].id;await engine.invoke({op:'hydrate',taskId:queued.id,candidateId});const candidate=engine.snapshot().tasks[0].candidates[0];assert.equal(candidate.numberCheck.status,'different');
 const apply={op:'apply',taskId:queued.id,candidateId,keys:['title','number'],confirmed:true};await assert.rejects(()=>engine.invoke(apply),/差异/);assert.equal(engine.snapshot().records.length,0);
 await engine.invoke({...apply,numberDifferenceConfirmed:true});const record=engine.snapshot().records[0];assert.equal(record.sources[0].numberCheck.searchNumber,'DEMO-00123');assert.equal(record.sources[0].numberCheck.detailNumber,'DEMO-99999');assert.equal(record.sources[0].numberDifferenceConfirmed,true);await engine.close();
 const reopened=new ScraperEngine(directory,()=>credentials,()=>'empty');assert.deepEqual(reopened.snapshot().records[0].sources,record.sources);await reopened.close();
});

test('JavDB reviewed metadata and neutral image fixture survive restart byte-for-byte without another request',async()=>{
 mkdirSync('build/cinema-os',{recursive:true});const directory=mkdtempSync(path.resolve('build/cinema-os/jav-cache-test-')),png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3ioAAAAASUVORK5CYII=','base64');
 let calls=0;const request=async(url)=>{calls++;return url.hostname==='c0.jdbstatic.com'?{status:200,headers:new Headers({'content-type':'image/png'}),bytes:png}:response(url.pathname==='/search'?dbSearch:dbDetail);};
 const engine=new ScraperEngine(directory,()=>credentials,()=>'empty',request);const queued=await engine.invoke({op:'search',provider:'javdb',query:'DEMO-00123',mediaType:'jav'});await waitFor(engine,s=>s.tasks[0].state==='needs-confirmation');const candidateId=engine.snapshot().tasks[0].candidates[0].id;await engine.invoke({op:'hydrate',taskId:queued.id,candidateId});const candidate=engine.snapshot().tasks[0].candidates[0];
 await engine.invoke({op:'apply',taskId:queued.id,candidateId,keys:Object.keys(candidate.fields),includeImages:true,confirmed:true});const record=engine.snapshot().records[0];await engine.invoke({op:'images',id:record.id,revision:record.revision});await waitFor(engine,s=>s.tasks.every(task=>task.state==='complete'));
 assert.equal(engine.snapshot().cache.entries,2);const before=await engine.invoke({op:'image',id:record.id,assetId:record.assets[0].id});assert.deepEqual(Buffer.from(before.dataUrl.split(',')[1],'base64'),png);await engine.close();
 const requestsBefore=calls,reopened=new ScraperEngine(directory,()=>credentials,()=>'empty',request);assert.equal(reopened.snapshot().records[0].id,record.id);assert.equal(reopened.snapshot().records[0].sources[0].numberCheck.status,'same');assert.deepEqual(await reopened.invoke({op:'image',id:record.id,assetId:record.assets[0].id}),before);assert.equal(calls,requestsBefore);await reopened.close();
});

test('MDCz JavDB parser retains ambiguous works as separate candidates and preserves source IDs during hydration',async()=>{
 const calls=[];const request=async(url)=>{calls.push(url.href);return response(url.pathname==='/search'?dbSearch:dbDetail);};
 const candidates=await searchProvider('javdb','DEMO-00123','jav',credentials,signal(),request);
 assert.equal(candidates.length,2);assert.notEqual(candidates[0].identity,candidates[1].identity);assert.equal(candidates[0].hydrated,false);assert.equal(new URL(calls[0]).searchParams.get('q'),'DEMO-00123');
 const detail=await hydrateCandidate(candidates[0],credentials,signal(),request);assert.equal(detail.id,candidates[0].id);assert.equal(detail.identity,'javdb:v/FixtureA');assert.equal(detail.fields.number,'DEMO-00123');assert.equal(detail.fields.title,'虚构资料甲 & 原名');assert.equal(detail.fields.maker,'虚构片商');assert.equal(detail.fields.releaseDate,'2020-01-02');assert.equal(detail.fields.cast[0].name,'虚构演员');assert.equal(detail.assets.length,2);assert.equal(detail.assets[0].role,'cover');assert.ok(!detail.assets.some(asset=>asset.role==='poster'));
 const allActors=await hydrateCandidate(candidates[0],credentials,signal(),async()=>response(dbDetail.replace('<a class="actor-female">虚构演员</a>','<a class="actor-female">虚构演员</a><a>虚构男演员</a>')));assert.equal(allActors.fields.cast.length,2);
});

test('MDCz JavBus labels, actors and image roles are adapted without inferred poster downloads',async()=>{
 const search='<a class="movie-box" href="/DEMO-00123"><div class="photo-info"><span>虚构作品<date>DEMO-00123</date></span></div></a>';
 const html='<h3>DEMO-00123 虚构作品</h3><p><span class="header">識別碼:</span>DEMO-00123</p><p><span class="header">發行日期:</span>2021-02-03</p><div class="star-name"><a>虚构演员</a></div><a href="/studio/fixture">虚构片商</a><a class="bigImage" href="https://pics.javbus.com/cover/fixture_b.jpg"></a><div id="sample-waterfall"><a href="https://pics.javbus.com/sample/fixture.jpg"></a></div>';
 const request=async(url)=>response(url.pathname.startsWith('/search/')?search:html);
 const [candidate]=await searchProvider('javbus','DEMO-00123','jav',credentials,signal(),request);const detail=await hydrateCandidate(candidate,credentials,signal(),request);
 assert.equal(detail.identity,'javbus:DEMO-00123');assert.equal(detail.fields.title,'虚构作品');assert.equal(detail.fields.releaseDate,'2021-02-03');assert.equal(detail.fields.cast[0].name,'虚构演员');assert.deepEqual(detail.assets.map(asset=>asset.role),['cover','gallery']);assert.equal(detail.fields.rating,undefined);assert.equal(detail.fields.label,undefined);
});

test('public page adapters report challenges, redirects and changed layouts instead of false successful misses',async()=>{
 for(const [provider,body,status,pattern] of [['javbus','',302,/跳转或验证/],['javbus','<div id="ageVerify">verify</div>',200,/年龄/],['javdb','<title>Just a moment</title>',200,/访问验证/],['javdb','Due to copyright restrictions',200,/地区/],['javdb','<html>unexpected layout</html>',200,/结果结构/],['javdb','',429,/限流/]])await assert.rejects(()=>searchProvider(provider,'DEMO-00123','jav',credentials,signal(),async()=>response(body,status)),pattern);
 assert.deepEqual(await searchProvider('javdb','DEMO-00123','jav',credentials,signal(),async()=>response('<div class="no-results">No results found</div>')),[]);
 const [candidate]=await searchProvider('javdb','DEMO-00123','jav',credentials,signal(),async()=>response(dbSearch));await assert.rejects(()=>hydrateCandidate(candidate,credentials,signal(),async()=>response('<form action="/user_sessions"><input type="password"></form>')),/登录/);
});

test('website requests refuse wrong type, DMM IDs, FC2 and foreign detail links before network',async()=>{
 let calls=0;const request=async()=>{calls++;throw new Error('Unexpected network');};
 for(const provider of ['javbus','javdb','avbase','mgstage']){
  await assert.rejects(()=>searchProvider(provider,'Title','movie',credentials,signal(),request),/仅用于 JAV/);
  await assert.rejects(()=>searchProvider(provider,'cid:fixture','jav',credentials,signal(),request),/内容 ID/);
  if(provider!=='javdb')await assert.rejects(()=>searchProvider(provider,'FC2-PPV-1234567','jav',credentials,signal(),request),/FC2/);
  assert.equal(recognizeBatch(['cid:fixture'],'jav',provider)[0].status,'blocked');
 }
 const [candidate]=await searchProvider('javdb','DEMO-00123','jav',credentials,signal(),async()=>response(dbSearch));await assert.rejects(()=>hydrateCandidate({...candidate,externalId:'../search?q=private'},credentials,signal(),request),/详情地址/);assert.equal(calls,0);
});

test('Gfriends portrait lookup parses Filetree.json, matches aliases, and caches index locally',async()=>{
 mkdirSync('build/cinema-os',{recursive:true});
 const dir=mkdtempSync(path.resolve('build/cinema-os/gfriends-test-'));
 const filetree=JSON.stringify({Content:{'9-Studio':{'虚构演员.jpg':'AI-Fix-虚构演员.jpg?t=12345'}}});
 let calls=0;
 const req=async(url)=>{calls++;assert.equal(url.hostname,'raw.githubusercontent.com');return {status:200,headers:new Headers({'content-type':'application/json'}),bytes:Buffer.from(filetree)};};
 const url1=await findGfriendsPortrait(['未知别名','虚构演员'],dir,signal(),req);
 assert.ok(url1.startsWith('https://raw.githubusercontent.com/gfriends/gfriends/master/Content/9-Studio/'));
 assert.equal(isGfriendsImageUrl(new URL(url1)),true);
 const url2=await findGfriendsPortrait(['虚构演员'],dir,signal(),req);
 assert.equal(url2,url1);
 assert.equal(calls,1);
});

test('AirAV JSON adapter parses Chinese title, overview, actors, tags and assets',async()=>{
 const jsonResp=(obj,status=200)=>({status,headers:new Headers({'content-type':'application/json'}),bytes:Buffer.from(JSON.stringify(obj))});
 const airavItem={barcode:'DEMO-00123',name:'中文标题样例',description:'这是一段中文剧情简介。',publish_date:'2024-05-01',actors:[{name:'虚构演员'}],tags:[{name:'剧情'},{name:'高清'}],factories:[{name:'虚构片商'}],img_url:'https://wiki-img.airav.wiki/cover/demo.jpg',images:['https://wiki-img.airav.wiki/sample/1.jpg','http://evil.invalid/bad.jpg']};
 const list=await searchProvider('airav','DEMO-00123','jav',credentials,signal(),async()=>jsonResp({result:[airavItem]}));
 assert.equal(list.length,1);
 assert.equal(list[0].identity,'airav:DEMO-00123');
 assert.equal(list[0].fields.title,'中文标题样例');
 assert.equal(list[0].fields.localizedTitle,'中文标题样例');
 assert.equal(list[0].fields.overview,'这是一段中文剧情简介。');
 assert.deepEqual(list[0].fields.genres,['剧情','高清']);
 assert.equal(list[0].fields.cast[0].name,'虚构演员');
 assert.deepEqual(list[0].assets.map(a=>a.role),['cover','gallery']);
});

test('hydrateCandidate auto-supplements missing localizedTitle and overview from AirAV without overwriting primary fields',async()=>{
 const jsonResp=(obj)=>({status:200,headers:new Headers({'content-type':'application/json'}),bytes:Buffer.from(JSON.stringify(obj))});
 const airavDetail={result:{barcode:'DEMO-00123',name:'中文补全标题',description:'来自 AirAV 的中文简介',actors:[{name:'补充演员'}],tags:[{name:'中文标签'}]}};
 const request=async(url)=>{
  if(url.hostname==='airav.io'||url.hostname==='www.airav.wiki')return jsonResp(airavDetail);
  return response(url.pathname==='/search'?dbSearch:dbDetail);
 };
 const [candidate]=await searchProvider('javdb','DEMO-00123','jav',credentials,signal(),request);
 const merged=await hydrateCandidate(candidate,credentials,signal(),request,{javPriority:['avbase','airav','javdb'],mode:'first'});
 assert.equal(merged.fields.title,'虚构资料甲 & 原名');
 assert.equal(merged.fields.localizedTitle,'中文补全标题');
 assert.equal(merged.fields.overview,'来自 AirAV 的中文简介');
 assert.deepEqual(merged.fields.genres,['剧情']);
 assert.equal(merged.fields.cast[0].name,'虚构演员');
});
