import {test} from 'node:test';
import assert from 'node:assert/strict';
import {searchProvider,hydrateCandidate} from '../../build/cinema-os/scraper-engine/providers.mjs';
import {recognizeBatch} from '../../build/cinema-os/scraper-engine/query.mjs';

const credentials={tmdbToken:'',dmmApiId:'',dmmAffiliateId:''};
const response=(html,status=200)=>({status,headers:new Headers({'content-type':'text/html; charset=utf-8'}),bytes:Buffer.from(html)});
const signal=()=>new AbortController().signal;
const dbSearch='<div class="movie-list"><a class="box" href="/v/FixtureA"><div class="video-title"><strong>DEMO-00123</strong>虚构资料甲</div></a><a class="box" href="/v/FixtureB"><div class="video-title"><strong>DEMO-00123</strong>虚构资料乙</div></a><a class="box" href="https://untrusted.invalid/v/evil"><div class="video-title">广告</div></a></div>';
const dbDetail='<h2 class="title is-4"><strong class="current-title">虚构资料甲 &amp; 原名</strong></h2><a class="button is-white copy-to-clipboard" data-clipboard-text="DEMO-00123"></a><div><strong>片商:</strong><span>虚构片商</span></div><div><strong>日期:</strong><span>2020/1/2</span></div><div><strong>類別:</strong><a>剧情</a></div><div><strong>演員:</strong><a class="actor-female">虚构演员</a></div><img class="video-cover" src="https://c0.jdbstatic.com/covers/fixture.jpg"><div class="tile-images preview-images"><a class="tile-item" href="https://c0.jdbstatic.com/samples/fixture.jpg"></a><a class="tile-item" href="http://127.0.0.1/private.jpg"></a></div>';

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
 for(const provider of ['javbus','javdb']){
  await assert.rejects(()=>searchProvider(provider,'Title','movie',credentials,signal(),request),/仅用于 JAV/);
  await assert.rejects(()=>searchProvider(provider,'cid:fixture','jav',credentials,signal(),request),/内容 ID/);
  await assert.rejects(()=>searchProvider(provider,'FC2-PPV-1234567','jav',credentials,signal(),request),/FC2/);
  assert.equal(recognizeBatch(['cid:fixture'],'jav',provider)[0].status,'blocked');
 }
 const [candidate]=await searchProvider('javdb','DEMO-00123','jav',credentials,signal(),async()=>response(dbSearch));await assert.rejects(()=>hydrateCandidate({...candidate,externalId:'../search?q=private'},credentials,signal(),request),/详情地址/);assert.equal(calls,0);
});
