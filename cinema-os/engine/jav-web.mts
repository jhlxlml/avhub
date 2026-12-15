import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import path from 'node:path';
import type * as CheerioNS from 'cheerio';
import {classifyJavbusPage,parseJavbusDetail,parseJavdbDetail,normalizeText} from './mdcz-pages.mjs';

function resolveCheerioLoad():typeof CheerioNS.load{
 const resourcesPath=(process as NodeJS.Process&{resourcesPath?:string}).resourcesPath;
 const candidates:string[]=[import.meta.url,...(resourcesPath?[path.join(resourcesPath,'app.asar','package.json')]:[])];
 let lastError:unknown;
 for(const base of candidates){
  try{
   const mod=createRequire(base)('cheerio') as typeof CheerioNS;
   if(typeof mod.load==='function')return mod.load;
  }catch(err){
   lastError=err;
  }
 }
 throw lastError;
}
const load=resolveCheerioLoad();
import type {Candidate,Json,Asset} from './contracts.mjs';
import type {Transport} from './providers.mjs';
import {compareCandidateNumber} from './query.mjs';
import {readAvbaseSearch,parseAvbaseDetail,buildAvbaseDetailUrl} from './mdcz-avbase.mjs';
import {parseMgstageDetail} from './mdcz-mgstage.mjs';
import {parseFc2Detail,isFc2NotFoundPage} from './mdcz-fc2.mjs';

type WebProvider='javbus'|'javdb'|'avbase'|'mgstage'|'fc2';
export type JavWebOptions={origin?:string;cookie?:string};
const origins={javbus:'https://www.javbus.com',javdb:'https://javdb.com',avbase:'https://www.avbase.net',mgstage:'https://www.mgstage.com',fc2:'https://adult.contents.fc2.com'};
function resolveOrigin(id:WebProvider,override?:string){
 if(!override)return origins[id];
 const clean=override.trim().replace(/^https?:\/\//i,'').replace(/\/+$/,'').toLowerCase();
 if(/^[a-z0-9][a-z0-9.-]{1,120}\.[a-z]{2,}$/.test(clean))return `https://${clean}`;
 return origins[id];
}
export const javImageHosts=['c0.jdbstatic.com','pics.javbus.com','www.javbus.com','pics.dmm.co.jp','awsimgsrc.dmm.co.jp','cc3001.dmm.co.jp','sampleimg.dmm.co.jp','img.dmm.co.jp','www.avbase.net','cdn.avbase.net','img.avbase.net','media.avbase.net','image.avbase.net','images.avbase.net','static.avbase.net','image.mgstage.com','contents-thumbnail2.fc2.com','contents-thumbnail.fc2.com'];
// FC2's page-provided originals use numbered storage hosts, not its thumbnail
// hosts. Keep the hostname family exact; no arbitrary subdomains or suffixes.
export const isJavImageHost=(hostname:string)=>javImageHosts.includes(hostname)||/^storage\d{5,6}\.contents\.fc2\.com$/.test(hostname);

async function page(id:WebProvider,url:URL,signal:AbortSignal,request:Transport,opts?:JavWebOptions){
 const headers:Record<string,string>={Accept:'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8','accept-language':id==='mgstage'||id==='avbase'?'ja-JP,ja;q=0.9,en;q=0.8':id==='javbus'?'zh-CN,zh;q=0.9,zh-TW;q=0.8,en;q=0.7':'zh-TW,zh;q=0.9,en;q=0.8'};
 if(id==='javbus'||id==='javdb')headers.Referer=`${url.origin}/`;
 if(opts?.cookie&&opts.cookie.trim()){headers.Cookie=opts.cookie.trim();headers.Referer=`${url.origin}/`;}
 const response=await request(url,{method:'GET',redirect:'follow',headers,signal},4*1024*1024);
 if(response.status===429)throw new Error('来源限流，请稍后手动重试');
 if(response.status>=300&&response.status<400)throw new Error('来源要求跳转或验证，当前不自动跟随；请检查来源访问权限');
 if(response.status===401||response.status===403)throw new Error('来源拒绝访问，可能需要登录、验证或存在地区限制');
 if(response.status===404)return null;
 if(response.status!==200)throw new Error(`来源响应失败（HTTP ${response.status}）`);
 if(!(response.headers.get('content-type')??'').includes('text/html'))throw new Error('来源没有返回 HTML 页面');
 const html=Buffer.from(response.bytes).toString('utf8'),$=load(html);
 if(/cf-chl-|id=["']challenge-form|<title>\s*Just a moment/i.test(html))throw new Error('来源返回访问验证页，未绕过验证');
 if(id==='mgstage'&&/年齢確認|年齢認証|Age Verification/i.test($('title').text()))throw new Error('MGStage 要求年龄验证，尚未取得作品资料');
 if(id==='javbus'){
  const classification=classifyJavbusPage(html);
  if(classification==='verification_required'||classification==='login_wall'){
   const pageTitle=normalizeText($('title').text()).slice(0,48);
   const cookieNames=response.headers.get('x-avhub-cookies')||'';
   const finalUrl=response.headers.get('x-avhub-final-url')||'';
   const diag=[pageTitle?`页面：${pageTitle}`:'',cookieNames?`Cookies：${cookieNames}`:'',finalUrl?`URL：${finalUrl}`:''].filter(Boolean).join(' · ');
   throw new Error(`JavBus 要求年龄、地区验证或登录，未获取影片资料${diag?`（${diag}）`:''}`);
  }
 }else if(id==='javdb'&&(html.includes('Due to copyright restrictions')||html.includes('banned your access')))throw new Error('JavDB 限制当前地区或 IP 访问');
 return $;
}

function detailURL(id:WebProvider,value:string,baseOrigin?:string){
 const targetOrigin=baseOrigin||origins[id];
 const url=new URL(value,targetOrigin);
 const pattern=id==='fc2'?/^\/article\/\d{5,10}\/$/:id==='mgstage'?/^\/product\/product_detail\/[A-Za-z0-9][A-Za-z0-9_-]{0,99}\/?$/:id==='avbase'?/^\/works\/(?:[A-Za-z0-9][A-Za-z0-9_.-]{0,79}:)?[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/:id==='javdb'?/^\/v\/[A-Za-z0-9]+$/:/^\/[A-Za-z0-9][A-Za-z0-9_.-]{0,100}$/;
 if(url.origin!==targetOrigin||url.username||url.password||url.search||url.hash||!pattern.test(url.pathname))throw new Error('来源详情地址无效');
 if(id==='mgstage'&&!url.pathname.endsWith('/'))url.pathname+='/';
 return url;
}

export async function searchJavWeb(id:WebProvider,query:string,signal:AbortSignal,request:Transport,opts?:JavWebOptions):Promise<Candidate[]>{
 const baseOrigin=resolveOrigin(id,opts?.origin);
 if(id==='fc2'){
  const digits=query.match(/^FC2-PPV-(\d{5,10})$/)?.[1];if(!digits)throw new Error('FC2 来源需要明确的 FC2-PPV 编号');
  const candidate:Candidate={id:randomUUID(),provider:'fc2',externalId:`article/${digits}/`,mediaType:'jav',identity:`fc2:${digits}`,fields:{},assets:[],hydrated:false,raw:{query},numberCheck:compareCandidateNumber(query,query)};
  const url=detailURL(id,`/${candidate.externalId}`,baseOrigin),$=await page(id,url,signal,request,opts);if(!$||isFc2NotFoundPage($))return [];
  return [fc2Candidate(candidate,$)];
 }
 if(id==='javbus'&&/^[A-Za-z0-9][A-Za-z0-9_-]{2,40}$/.test(query.trim())){
  const code=query.trim().toUpperCase();
  const directUrl=detailURL(id,`/${code}`,baseOrigin);
  const $direct=await page(id,directUrl,signal,request,opts);
  if($direct){
   const parsed=parseJavbusDetail($direct,directUrl.href);
   if(parsed&&parsed.number){
    const externalId=directUrl.pathname.slice(1);
    return [{id:randomUUID(),provider:id,externalId,mediaType:'jav' as const,identity:`${id}:${externalId}`,fields:{title:parsed.title||parsed.number,number:parsed.number,sourceURL:directUrl.href},assets:[],hydrated:false,numberCheck:compareCandidateNumber(query,parsed.number),raw:{searchURL:directUrl.href,detailURL:directUrl.href,title:parsed.title||parsed.number,number:parsed.number}}];
   }
  }
 }
 const url=new URL(id==='mgstage'?'/search/cSearch.php':id==='javbus'?`/search/${encodeURIComponent(query)}`:id==='avbase'?'/works':'/search',baseOrigin);if(id!=='javbus')url.searchParams.set(id==='mgstage'?'search_word':'q',query);
 const $=await page(id,url,signal,request,opts);if(!$)return [];
 if(id==='mgstage'){
  const links=$("a[href*='/product/product_detail/']").toArray(),seen=new Set<string>();
  if(!links.length){if($('.no-results,.search_no_result').length||/検索結果[\s\S]{0,40}0件|該当する商品がありません/.test($('body').text()))return [];throw new Error('未识别到 MGStage 搜索结构，可能存在访问限制或页面变化');}
  const candidates=links.slice(0,100).flatMap(element=>{
   const card=$(element),href=card.attr('href');if(!href)return [];
   const target=new URL(href,url);if(target.origin!==origins.mgstage||target.search||target.hash)return [];
   const detail=detailURL(id,target.href),externalId=detail.pathname.slice(1);if(seen.has(externalId))return [];seen.add(externalId);
   const number=detail.pathname.split('/').filter(Boolean).at(-1)!,title=normalizeText(card.attr('title')||card.find('img').attr('alt')||card.text())||number;
   return [{id:randomUUID(),provider:id,externalId,mediaType:'jav' as const,identity:`mgstage:${externalId}`,fields:{title,number,sourceURL:detail.href},assets:[],hydrated:false,numberCheck:compareCandidateNumber(query,number),raw:{searchURL:url.href,detailURL:detail.href,title,number}}];
  }).slice(0,12);
  if(!candidates.length)throw new Error('MGStage 搜索页没有有效的同站作品地址，未认定为空结果');
  return candidates;
 }
 if(id==='avbase'){
  const works=readAvbaseSearch($),groups=new Map<string,typeof works>();
  works.forEach(work=>{
   const number=normalizeText(work.work_id),prefix=normalizeText(work.prefix),title=normalizeText(work.title);if(!number||!title)throw new Error('AVBase 搜索作品缺少编号或标题');
   const target=detailURL(id,buildAvbaseDetailUrl(origins[id],prefix,number)),externalId=target.pathname.slice(1);
   groups.set(externalId,[...(groups.get(externalId)??[]),work]);
  });
  return [...groups].slice(0,12).map(([externalId,variants])=>{
   const work=variants[0],number=normalizeText(work.work_id),title=normalizeText(work.title);
   return {id:randomUUID(),provider:id,externalId,mediaType:'jav',identity:`avbase:${externalId}`,fields:{title,number,sourceURL:new URL(`/${externalId}`,origins[id]).href},assets:[],hydrated:false,numberCheck:compareCandidateNumber(query,number),raw:JSON.parse(JSON.stringify({searchURL:url.href,searchWorks:variants})) as Json};
  });
 }
 const selector=id==='javbus'?'a.movie-box':'.movie-list a.box';
 const cards=$(selector).toArray();
 if(!cards.length){
  if(id==='javbus'){
   const direct=parseJavbusDetail($,url.href);
   if(direct&&direct.number){
    const detail=detailURL(id,`/${direct.number}`,baseOrigin);
    const externalId=detail.pathname.slice(1);
    return [{id:randomUUID(),provider:id,externalId,mediaType:'jav' as const,identity:`${id}:${externalId}`,fields:{title:direct.title||direct.number,number:direct.number,sourceURL:detail.href},assets:[],hydrated:false,numberCheck:compareCandidateNumber(query,direct.number),raw:{searchURL:url.href,detailURL:detail.href,title:direct.title||direct.number,number:direct.number}}];
   }
  }
  if($('.no-results,.empty-message').length||/沒有找到|没有找到|No results found/i.test($('.movie-list,#waterfall,.section-container').text()))return [];
  throw new Error('未识别到来源结果结构；可能需要登录、页面已变化或当前没有可解析的结果，未自动认定无匹配');
 }
 const seen=new Set<string>();
 return cards.slice(0,24).flatMap(element=>{
  const card=$(element),href=card.attr('href');if(!href)return [];
  // Only fixed-source detail links become selectable candidates; external ads are ignored.
  const target=new URL(href,url);if(target.origin!==baseOrigin||!(id==='javdb'?/^\/v\/[A-Za-z0-9]+$/:/^\/[A-Za-z0-9][A-Za-z0-9_.-]{0,100}$/).test(target.pathname)||target.search||target.hash||seen.has(target.href))return [];
  seen.add(target.href);const externalId=target.pathname.slice(1),number=normalizeText(card.find(id==='javdb'?'.video-title strong':'date').first().text()),title=normalizeText(card.find(id==='javdb'?'.video-title':'.photo-info span').first().text());
  if(!title)return [];
  return [{id:randomUUID(),provider:id,externalId,mediaType:'jav' as const,identity:`${id}:${externalId}`,fields:{title,...(number?{number}:{}),sourceURL:target.href},assets:[],hydrated:false,numberCheck:compareCandidateNumber(query,number),raw:{searchURL:url.href,detailURL:target.href,title,number}}];
 }).slice(0,12);
}

function fc2Candidate(candidate:Candidate,$:ReturnType<typeof load>):Candidate{
 const data=parseFc2Detail($),expected=candidate.externalId.match(/^article\/(\d{5,10})\/$/)?.[1];
 if(!data||!data.number||data.number!==`FC2-PPV-${expected}`)throw new Error('FC2 页面缺少可验证的标题或编号，可能需要访问验证；未猜测作品身份');
 const fields:Record<string,Json>={title:data.title,number:data.number,sourceURL:`${origins.fc2}/${candidate.externalId}`,genres:data.genres,cast:[]};
 if(data.studio)fields.studio=data.studio;if(data.plot)fields.overview=data.plot;if(data.release_date)fields.releaseDate=data.release_date;if(data.durationSeconds!==undefined)fields.durationSeconds=data.durationSeconds;
 // Prefer the original URL explicitly supplied by the page, never synthesize
 // a larger thumbnail URL or promote a sample scene into the cover role.
 const assets:Asset[]=[{role:'cover' as const,url:data.original_cover_url,variant:'original' as const},{role:'cover' as const,url:data.poster_url,variant:'thumbnail' as const},...data.scene_images.slice(0,12).map(url=>({role:'gallery' as const,url,variant:undefined}))].flatMap(asset=>{if(!asset.url)return [];const url=new URL(asset.url);return url.protocol==='https:'&&!url.port&&!url.username&&!url.password&&isJavImageHost(url.hostname)?[{id:randomUUID(),role:asset.role,url:url.href,...(asset.variant?{variant:asset.variant}:{})}]:[];}).filter((asset,index,assets)=>assets.findIndex(item=>item.role===asset.role&&item.url===asset.url)===index);
 return {...candidate,fields,assets,hydrated:true,numberCheck:compareCandidateNumber(candidate.numberCheck?.query??'',candidate.numberCheck?.searchNumber??'',data.number),raw:JSON.parse(JSON.stringify(data)) as Json};
}

export async function hydrateJavWeb(candidate:Candidate,signal:AbortSignal,request:Transport,opts?:JavWebOptions):Promise<Candidate>{
 const id=candidate.provider;if(id!=='javbus'&&id!=='javdb'&&id!=='avbase'&&id!=='mgstage'&&id!=='fc2')throw new Error('无效的网页来源');
 const baseOrigin=resolveOrigin(id,opts?.origin);
 const url=detailURL(id,`/${candidate.externalId}`,baseOrigin),$=await page(id,url,signal,request,opts);if(!$)throw new Error('来源详情不存在');
 if(id==='fc2')return fc2Candidate(candidate,$);
 const data=id==='mgstage'?parseMgstageDetail($):id==='avbase'?parseAvbaseDetail($):id==='javbus'?parseJavbusDetail($,url.href):parseJavdbDetail($,url.href);
 if(!data||!data.number){if($('form[action="/user_sessions"]').length)throw new Error('JavDB 此作品要求登录，当前未获取完整资料');throw new Error('来源详情缺少标题或作品编号；可能页面变化，未收录不完整身份');}
 if('rawWork' in data){
  const sourceId=detailURL('avbase',buildAvbaseDetailUrl(origins.avbase,data.rawWork?.prefix??undefined,data.number)).pathname.slice(1);
  if(sourceId!==candidate.externalId)throw new Error('AVBase 详情作品 ID 或片商前缀与候选不同，请重新检索，不合并不同作品');
 }
 const rawPortraits:'actorPortraits' extends keyof typeof data?Record<string,string>:Record<string,string>='actorPortraits' in data&&data.actorPortraits?data.actorPortraits:{};
 const safePortrait=(name:string)=>{
  const raw=rawPortraits[name];if(!raw)return '';
  try{const u=new URL(raw);return u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&(isJavImageHost(u.hostname)||u.origin===baseOrigin)?u.href:'';}catch{return '';}
 };
 const castList=data.actors.map(name=>({name,portrait:safePortrait(name),aliases:[] as string[]}));
 const fields:Record<string,Json>={title:data.title,number:data.number,sourceURL:url.href,genres:data.genres,cast:castList};
 Object.entries({releaseDate:data.release_date,maker:data.studio,label:data.publisher,seriesName:data.series,director:data.director}).forEach(([key,value])=>{if(value)fields[key]=value;});
 if('plot' in data&&data.plot)fields.overview=data.plot;
 if('durationSeconds' in data&&data.durationSeconds!==undefined)fields.durationSeconds=data.durationSeconds;
 // A rating without an observed scale is preserved as such rather than guessed.
 if('rating' in data&&data.rating!==undefined)fields.rating={value:data.rating,scale:'ratingText' in data&&data.ratingText&&/\/\s*5(?:$|\D)/.test(data.ratingText)?5:null,source:id==='mgstage'?'MGStage':id==='javdb'?'JavDB':'JavBus'};
 const portraitAssets=castList.flatMap(item=>'portrait' in item&&item.portrait?[{role:'actor' as const,url:item.portrait}]:[]);
 const assets=[{role:'cover' as const,url:data.thumb_url},...(id==='avbase'?[{role:'poster' as const,url:data.poster_url}]:[]),...data.scene_images.slice(0,12).map(url=>({role:'gallery' as const,url})),...portraitAssets].flatMap(asset=>{
  if(!asset.url)return [];const url=new URL(asset.url);if(url.protocol!=='https:'||url.port||url.username||url.password||!(isJavImageHost(url.hostname)||url.origin===baseOrigin))return [];
  return [{id:randomUUID(),role:asset.role,url:url.href}];
 });
 return {...candidate,fields,assets,hydrated:true,numberCheck:compareCandidateNumber(candidate.numberCheck?.query??'',candidate.numberCheck?.searchNumber??'',data.number),raw:JSON.parse(JSON.stringify({...data,...(id==='avbase'?{search:candidate.raw}:{}),sourceURL:url.href})) as Json};
}

export async function findActorPortraitJavWeb(id:'avbase'|'javbus',name:string,signal:AbortSignal,request:Transport,opts?:JavWebOptions):Promise<string>{
 const needle=name.trim();
 if(!needle)return '';
 const needleLower=needle.toLowerCase();
 const baseOrigin=resolveOrigin(id,opts?.origin);
 const safeUrl=(raw:string)=>{
  try{const u=new URL(raw);return u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&(isJavImageHost(u.hostname)||u.origin===baseOrigin)?u.href:'';}catch{return '';}
 };
 const fetchHtml=async(targetUrl:URL)=>{
  const headers:Record<string,string>={Accept:'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8','accept-language':id==='avbase'?'ja-JP,ja;q=0.9,en;q=0.8':'zh-TW,zh;q=0.9,en;q=0.8'};
  if(opts?.cookie&&opts.cookie.trim()){headers.Cookie=opts.cookie.trim();headers.Referer=`${baseOrigin}/`;}
  const response=await request(targetUrl,{method:'GET',redirect:'follow',headers,signal},4*1024*1024);
  if(response.status===429)throw new Error('来源限流，请稍后手动重试');
  if(response.status===401||response.status===403)throw new Error('来源拒绝访问（HTTP '+response.status+'）');
  if(response.status===404)return null;
  if(response.status!==200)throw new Error(`来源响应失败（HTTP ${response.status}）`);
  const html=Buffer.from(response.bytes).toString('utf8');
  if(/cf-chl-|id=["']challenge-form|<title>\s*Just a moment/i.test(html))throw new Error('来源返回访问验证页，未绕过验证');
  if(id==='javbus'){
   const cls=classifyJavbusPage(html);
   if(cls==='verification_required'||cls==='login_wall')throw new Error('JavBus 要求验证或登录');
  }
  return load(html);
 };
 if(id==='javbus'){
  const url=new URL(`/searchstar/${encodeURIComponent(needle)}`,baseOrigin);
  const $=await fetchHtml(url);
  if(!$)return '';
  let fallback='';
  for(const el of $('a.avatar-box, .avatar-box').toArray()){
   const box=$(el),img=box.find('img').first();
   const label=normalizeText(box.find('span').first().text()||img.attr('title')||img.attr('alt')||'');
   const rawSrc=img.attr('src')||'';
   if(!rawSrc||/nowprinting/i.test(rawSrc))continue;
   const abs=safeUrl(new URL(rawSrc,url.href).href);
   if(!abs)continue;
   if(label.toLowerCase()===needleLower)return abs;
   if(!fallback&&(!label||label.toLowerCase().includes(needleLower)))fallback=abs;
  }
  return fallback;
 }
 const parseAvbaseTalents=($doc:ReturnType<typeof load>,pageUrl:string)=>{
  for(const el of $doc('a[href*="/talents/"]').toArray()){
   const box=$doc(el),img=box.find('img').first();
   const label=normalizeText(box.text()||img.attr('alt')||'');
   const rawSrc=img.attr('src')||'';
   if(!rawSrc)continue;
   const abs=safeUrl(new URL(rawSrc,pageUrl).href);
   if(abs&&label&&(label.toLowerCase()===needleLower||label.toLowerCase().includes(needleLower)))return abs;
  }
  const nextJson=$doc('script#__NEXT_DATA__').first().text();
  if(nextJson){
   try{
    const parsed=JSON.parse(nextJson) as {props?:{pageProps?:{talents?:{name?:string;image_url?:string;primary?:{name?:string;image_url?:string}}[];actors?:{name?:string;image_url?:string}[]}}};
    const pp=parsed?.props?.pageProps;
    const list=[...(pp?.talents??[]).flatMap(t=>[t,t.primary].filter(Boolean)),...(pp?.actors??[])];
    for(const entry of list){
     const nm=normalizeText(entry?.name??'');
     const img=typeof entry?.image_url==='string'?safeUrl(entry.image_url):'';
     if(nm&&img&&(nm.toLowerCase()===needleLower||nm.toLowerCase().includes(needleLower)))return img;
    }
   }catch{}
  }
  return '';
 };
 const talentsUrl=new URL('/talents',baseOrigin);
 talentsUrl.searchParams.set('q',needle);
 const $talents=await fetchHtml(talentsUrl).catch(()=>null);
 if($talents){
  const hit=parseAvbaseTalents($talents,talentsUrl.href);
  if(hit)return hit;
 }
 const worksUrl=new URL('/works',baseOrigin);
 worksUrl.searchParams.set('q',needle);
 const $=await fetchHtml(worksUrl);
 if(!$)return '';
 const directHit=parseAvbaseTalents($,worksUrl.href);
 if(directHit)return directHit;
 try{
  const works=readAvbaseSearch($);
  for(const work of works){
   const w=work as {casts?:{actor?:{name?:string|null;image_url?:string|null}|null}[];actors?:{name?:string|null;image_url?:string|null}[]};
   const actors=[...(w.casts??[]).map(c=>c.actor),...(w.actors??[])];
   for(const entry of actors){
    const nm=normalizeText(entry?.name??'');
    const img=typeof entry?.image_url==='string'?safeUrl(entry.image_url):'';
    if(nm&&img&&(nm.toLowerCase()===needleLower||nm.toLowerCase().includes(needleLower)))return img;
   }
  }
 }catch{}
 return '';
}
