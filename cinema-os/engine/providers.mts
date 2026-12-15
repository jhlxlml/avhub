import {randomUUID} from 'node:crypto';
import {object,list,string,type Candidate,type Credentials,type MediaKind,type Json,type Asset,type ProviderId,type SearchProvider,type ScraperPreferences,type SourceAttempt} from './contracts.mjs';
import {recognizeQuery} from './query.mjs';
import {searchJavWeb,hydrateJavWeb} from './jav-web.mjs';
import {searchAirav,hydrateAirav} from './mdcz-airav.mjs';
import {translateGoogle} from './mdcz-google.mjs';

export type Transport=(url:URL,options:RequestInit,maximum:number)=>Promise<{status:number;headers:Headers;bytes:Uint8Array}>;
export const createTransport=(fetcher:(url:URL,options:RequestInit)=>Promise<Response>):Transport=>async(url,options,maximum)=>{
 let response:Response;
 const timeoutSignal=AbortSignal.timeout(20000);
 try{response=await fetcher(url,{...options,redirect:options.redirect??'manual',signal:AbortSignal.any([options.signal??new AbortController().signal,timeoutSignal])});}
 catch(error){
  if(options.signal?.aborted)throw new Error('请求已取消');
  if(timeoutSignal.aborted)throw new Error('请求超时（20s）；请检查网络和代理配置');
  const cause=error&&typeof error==='object'&&'cause' in error?(error as {cause?:unknown}).cause:null;
  const rawMsg=[error instanceof Error?error.message:String(error||''),cause instanceof Error?cause.message:String(cause||'')].filter(Boolean).join(' / ');
  if(/Redirect was cancelled/i.test(rawMsg))throw new Error('来源触发了重定向跳转，请检查镜像域名或来源验证状态');
  const code=/ERR_[A-Z0-9_]+/.exec(rawMsg)?.[0]||rawMsg.slice(0,80);
  throw new Error(code?`无法连接来源（${code}）；请检查网络和代理配置`:'无法连接来源；请检查网络和代理配置');
 }
 if(!response.body)return {status:response.status,headers:response.headers,bytes:new Uint8Array()};
 const chunks:Uint8Array[]=[];let size=0;
 for await(const chunk of response.body){size+=chunk.length;if(size>maximum){await response.body.cancel().catch(()=>{});throw new Error('来源响应超过大小限制');}chunks.push(chunk);}
 return {status:response.status,headers:response.headers,bytes:Buffer.concat(chunks)};
};
export const transport=createTransport((url,options)=>fetch(url,options));

const rawRecord=(row:Record<string,unknown>):Json=>JSON.parse(JSON.stringify(row)) as Json;
const text=(value:unknown)=>value==null?'':string(value,32000);
const numeric=(value:unknown)=>typeof value==='number'&&Number.isFinite(value)?value:null;
const items=(value:unknown)=>value==null?[]:list(value);
const tmdbAsset=(value:unknown,role:Asset['role']):Asset[]=>typeof value==='string'&&/^\/[A-Za-z0-9_.\/-]+\.(jpg|png|webp)$/.test(value)&&!value.includes('..')?[{id:randomUUID(),role,url:`https://image.tmdb.org/t/p/original${value}`}]:[];
const names=(value:unknown)=>items(value).map(item=>text(object(item).name)).filter(Boolean);
function tmdbAuth(url:URL,rawToken:string):Record<string,string>{
 const token=rawToken.trim().replace(/^Bearer\s+/i,'').trim();
 if(/^[a-f0-9]{32}$/i.test(token)){url.searchParams.set('api_key',token);return {};}
 return {Authorization:`Bearer ${token}`};
}

async function api(url:URL,signal:AbortSignal,request:Transport,headers:Record<string,string>={}){
 const response=await request(url,{method:'GET',headers,signal},4*1024*1024);
 if(response.status===401||response.status===403)throw new Error('来源拒绝访问：凭证无效、权限不足或地区受限');
 if(response.status===429)throw new Error('来源限流，请稍后手动重试');
 if(response.status<200||response.status>=300)throw new Error(`来源响应失败（HTTP ${response.status}）`);
 if(!(response.headers.get('content-type')??'').includes('json'))throw new Error('来源返回了非 JSON 内容，可能存在访问限制');
 let value:unknown;try{value=JSON.parse(Buffer.from(response.bytes).toString('utf8'));}catch{throw new Error('来源返回了无效 JSON');}return object(value);
}

function tmdbCandidate(row:Record<string,unknown>,mediaType:MediaKind,hydrated=false):Candidate{
 const externalId=typeof row.id==='number'&&Number.isSafeInteger(row.id)&&row.id>0?String(row.id):'';
 if(!externalId)throw new Error('TMDB 返回了无效作品 ID');
 const television=mediaType==='series'||mediaType==='anime';
 const fields:Record<string,Json>={title:text(television?row.name:row.title),originalTitle:text(television?row.original_name:row.original_title),overview:text(row.overview)};
 const released=text(television?row.first_air_date:row.release_date);if(released)fields.releaseDate=released;
 const score=numeric(row.vote_average);if(score!==null)fields.rating={value:score,scale:10,source:'TMDB'};
 const duration=numeric(row.runtime);if(duration!==null)fields.durationSeconds=duration*60;
 if(row.genres)fields.genres=names(row.genres);
 fields.externalIds={tmdb:externalId,...(typeof row.imdb_id==='string'&&row.imdb_id?{imdb:row.imdb_id}:{})};fields.sourceURL=`https://www.themoviedb.org/${television?'tv':'movie'}/${externalId}`;
 const assets=[...tmdbAsset(row.poster_path,'poster'),...tmdbAsset(row.backdrop_path,'backdrop')];
 if(hydrated){
  const credits=object(row.credits??{});
  fields.cast=items(credits.cast).map(value=>{const actor=object(value);const portrait=tmdbAsset(actor.profile_path,'actor');assets.push(...portrait);return {externalId:String(actor.id??''),name:text(actor.name),character:text(actor.character),portrait:portrait[0]?.url??'',aliases:[]};});
  fields.director=items(credits.crew).map(object).filter(person=>person.job==='Director').map(person=>text(person.name)).join(' / ');
  const images=object(row.images??{});assets.push(...items(images.backdrops).slice(0,12).flatMap(value=>tmdbAsset(object(value).file_path,'gallery')));
  const external=object(row.external_ids??{});if(typeof external.imdb_id==='string'&&external.imdb_id)fields.externalIds={tmdb:externalId,imdb:external.imdb_id};
  const videos=object(row.videos??{});const trailer=items(videos.results).map(object).find(video=>video.site==='YouTube'&&video.type==='Trailer'&&typeof video.key==='string'&&/^[A-Za-z0-9_-]{1,30}$/.test(video.key));if(trailer)fields.trailer=`https://www.youtube.com/watch?v=${trailer.key}`;
  if(television)fields.seasons=items(row.seasons).map(value=>{const season=object(value);return {number:numeric(season.season_number),title:text(season.name),overview:text(season.overview),episodeCount:numeric(season.episode_count)};});
 }
 return {id:randomUUID(),provider:'tmdb',externalId,mediaType,identity:`tmdb:${television?'tv':'movie'}:${externalId}`,fields,assets,hydrated,raw:rawRecord(row)};
}

function javWebOptions(id:ProviderId,credentials:Credentials,preferences?:ScraperPreferences){
 if(id==='javdb')return {origin:preferences?.mirrors?.javdb,cookie:credentials.javdbCookie};
 if(id==='javbus')return {origin:preferences?.mirrors?.javbus,cookie:credentials.javbusCookie};
 return undefined;
}
export async function searchProvider(id:ProviderId,query:string,mediaType:MediaKind,credentials:Credentials,signal:AbortSignal,request:Transport=transport,preferences?:ScraperPreferences):Promise<Candidate[]>{
 if(id==='local')throw new Error('本地来源请通过明确选取文件导入');
 const recognized=recognizeQuery(query,mediaType);
 if(recognized.kind==='invalid')throw new Error(recognized.message);
 if(recognized.kind==='fc2'&&id!=='fc2'&&id!=='javdb')throw new Error('FC2 编号仅发送到 FC2 或 JavDB 来源，不转交其他供应商');
 if(id==='fc2'&&recognized.kind!=='fc2')throw new Error('FC2 来源需要明确的 FC2-PPV 编号');
 query=recognized.query;
 if(id==='airav'){
  if(mediaType!=='jav')throw new Error('AirAV 仅用于 JAV');
  if(recognized.kind==='dmm-id')throw new Error('DMM 内容 ID 不能作为 AirAV 查询，请使用番号或片名');
  return searchAirav(query,signal,request);
 }
 if(id==='javbus'||id==='javdb'||id==='avbase'||id==='mgstage'||id==='fc2'){
  if(mediaType!=='jav')throw new Error('JavBus / JavDB / AVBase / MGStage 仅用于 JAV');
  if(recognized.kind==='dmm-id')throw new Error('DMM 内容 ID 不能作为 JavBus / JavDB / AVBase / MGStage 查询，请使用番号或片名');
  return searchJavWeb(id,query,signal,request,javWebOptions(id,credentials,preferences));
 }
 if(id==='tmdb'){
  if(!credentials.tmdbToken)throw new Error('请先配置 TMDB API Key（v3）或 Read Access Token（v4）');
  if(mediaType==='jav'||mediaType==='other')throw new Error('TMDB 不作为 JAV 数据源；请选择适合的来源或媒体类型');
  const type=mediaType==='series'||mediaType==='anime'?'tv':'movie',direct=query.match(/^tmdb:(movie|tv):(\d+)$/i);
  if(direct&&direct[1].toLowerCase()!==type)throw new Error('外部 ID 类型与所选媒体类型不一致');
  const url=new URL(`https://api.themoviedb.org/3/${direct?`${type}/${direct[2]}`:`search/${type}`}`);url.searchParams.set('language','zh-CN');
  if(direct)url.searchParams.set('append_to_response','credits,images,external_ids,videos');else{url.searchParams.set('query',query);url.searchParams.set('include_adult','false');url.searchParams.set('page','1');}
  const result=await api(url,signal,request,tmdbAuth(url,credentials.tmdbToken));
  return direct?[tmdbCandidate(result,mediaType,true)]:items(result.results).slice(0,12).map(value=>tmdbCandidate(object(value),mediaType));
 }
 if(!credentials.dmmApiId||!credentials.dmmAffiliateId)throw new Error('请先配置 DMM API ID 与 Affiliate ID');
 if(mediaType!=='jav')throw new Error('DMM/FANZA 适配器仅用于 JAV');
 const url=new URL('https://api.dmm.com/affiliate/v3/ItemList');
 Object.entries({api_id:credentials.dmmApiId,affiliate_id:credentials.dmmAffiliateId,site:'FANZA',service:'digital',floor:'videoa',hits:'12',output:'json',...(query.startsWith('cid:')?{cid:query.slice(4)}:{keyword:query})}).forEach(([key,value])=>url.searchParams.set(key,value));
 const result=object((await api(url,signal,request)).result);
 if(Number(result.status)!==200)throw new Error('DMM 返回业务错误，请检查凭证及来源权限');
 return items(result.items).slice(0,12).map(value=>{
  const row=object(value),externalId=text(row.content_id)||text(row.product_id);if(!externalId)throw new Error('DMM 返回了无效内容 ID');
  const info=object(row.iteminfo??{}),images=object(row.imageURL??{}),samples=object(row.sampleImageURL??{}),large=object(samples.sample_l??{}),assets:Asset[]=[];
  const asset=(value:unknown,role:Asset['role'])=>{if(typeof value!=='string'||!value)return;const url=new URL(value);if(url.protocol!=='https:'||!['pics.dmm.co.jp','cc3001.dmm.co.jp','sampleimg.dmm.co.jp'].includes(url.hostname))return;assets.push({id:randomUUID(),role,url:url.href});};
  asset(images.large,'cover');items(large.image).slice(0,12).forEach(value=>asset(value,'gallery'));
  const fields:Record<string,Json>={title:text(row.title),contentId:externalId,number:text(row.product_id)||externalId,overview:text(row.comment),releaseDate:text(row.date).slice(0,10),maker:names(info.maker).join(' / '),label:names(info.label).join(' / '),seriesName:names(info.series).join(' / '),director:names(info.director).join(' / '),genres:names(info.genre),cast:items(info.actress).map(value=>{const actor=object(value);return {externalId:String(actor.id??''),name:text(actor.name),aliases:[]};})};
  const samplesMovie=object(row.sampleMovieURL??{});const trailer=Object.values(samplesMovie).find(value=>typeof value==='string'&&value.startsWith('https://'));if(typeof trailer==='string')fields.trailer=trailer;if(typeof row.URL==='string')fields.sourceURL=row.URL;
  const runtime=typeof row.volume==='number'?String(row.volume):text(row.volume);if(/^\d+$/.test(runtime))fields.durationSeconds=Number(runtime)*60;
  const review=object(row.review??{}),average=typeof review.average==='number'?review.average:typeof review.average==='string'&&/^\d+(\.\d+)?$/.test(review.average)?Number(review.average):null;if(average!==null&&average>=0&&average<=5)fields.rating={value:average,scale:5,source:'DMM'};
  // The API response's request envelope may include credentials; keep item data only.
  return {id:randomUUID(),provider:'dmm',externalId,mediaType,identity:`dmm:${externalId}`,fields,assets,hydrated:true,raw:rawRecord(row)};
 });
}

export function mergeMissingFields(primary:Candidate,supplement:Candidate):Candidate{
 const mergedFields:Record<string,Json>={...primary.fields};
 const origins:Record<string,string>={...(primary.fieldOrigins??{})};
 const fillIfEmpty=(key:string)=>{
  const cur=mergedFields[key];
  const empty=cur===undefined||cur===null||(typeof cur==='string'&&!cur.trim())||(Array.isArray(cur)&&cur.length===0);
  const val=supplement.fields[key];
  const hasVal=val!==undefined&&val!==null&&(typeof val!=='string'||val.trim().length>0)&&(!Array.isArray(val)||val.length>0);
  if(empty&&hasVal){
   mergedFields[key]=val;
   origins[key]=supplement.provider;
  }
 };
 ['localizedTitle','localizedOverview','overview','releaseDate','maker','studio','genres','cast'].forEach(fillIfEmpty);
 const existingUrls=new Set(primary.assets.map(a=>a.url));
 const extraAssets=supplement.assets.filter(a=>a.role==='gallery'&&!existingUrls.has(a.url)).slice(0,6);
 return {...primary,fields:mergedFields,fieldOrigins:origins,assets:[...primary.assets,...extraAssets]};
}

export async function hydrateCandidate(candidate:Candidate,credentials:Credentials,signal:AbortSignal,request:Transport=transport,preferences?:ScraperPreferences){
 if(candidate.hydrated)return candidate;
 if(candidate.provider==='airav'){
  const full=await hydrateAirav(candidate.externalId,candidate.numberCheck?.query??candidate.externalId,signal,request);
  return full?{...full,id:candidate.id}:{...candidate,hydrated:true};
 }
 if(candidate.provider==='javbus'||candidate.provider==='javdb'||candidate.provider==='avbase'||candidate.provider==='mgstage'||candidate.provider==='fc2'){
  let hydrated=await hydrateJavWeb(candidate,signal,request,javWebOptions(candidate.provider,credentials,preferences));
  const needsChinese=!(typeof hydrated.fields.localizedTitle==='string'&&hydrated.fields.localizedTitle.trim())||!(typeof hydrated.fields.overview==='string'&&hydrated.fields.overview.trim());
  const airavEnabled=Boolean(preferences?.javPriority?.includes('airav'));
  const num=typeof hydrated.fields.number==='string'?hydrated.fields.number.trim():'';
  if(needsChinese&&airavEnabled&&num){
   const sup=await hydrateAirav(num,num,signal,request).catch(()=>null);
   if(sup)hydrated=mergeMissingFields(hydrated,sup);
  }
  return hydrated;
 }
 if(candidate.provider!=='tmdb')throw new Error('来源不支持详情请求');
 const candidates=await searchProvider('tmdb',candidate.identity,candidate.mediaType,credentials,signal,request,preferences);
 return {...candidates[0],id:candidate.id};
}

export async function searchSources(id:SearchProvider,query:string,mediaType:MediaKind,preferences:ScraperPreferences,credentials:Credentials,signal:AbortSignal,request:Transport,onAttempt:(attempt:SourceAttempt,index:number,total:number)=>void){
 const recognized=recognizeQuery(query,mediaType);if(recognized.kind==='invalid')throw new Error(recognized.message);
 const order=id!=='auto'?[id]:mediaType!=='jav'?['tmdb' as const]:recognized.kind==='fc2'?(['fc2','javdb'] as const):recognized.kind==='dmm-id'?['dmm' as const]:preferences.javPriority;
 const candidates:Candidate[]=[],attempts:SourceAttempt[]=[];
 for(const source of order){
  signal.throwIfAborted();let attempt:SourceAttempt;
  try{const found=await searchProvider(source,query,mediaType,credentials,signal,request,preferences);candidates.push(...found);attempt={provider:source,state:found.length?'candidates':'empty',count:found.length,reason:found.length?'候选仍需人工审阅':'来源没有候选'};}
  catch(error){if(signal.aborted)throw error;attempt={provider:source,state:'failed',count:0,reason:error instanceof Error?error.message:'来源请求失败'};}
  attempts.push(attempt);onAttempt(attempt,attempts.length,order.length);
  if(id==='auto'&&preferences.mode==='first'&&candidates.length)break;
 }
 return {candidates,attempts};
}

export async function enrichCandidate(candidate:Candidate,input:Record<string,unknown>,credentials:Credentials,signal:AbortSignal,request:Transport){
 if(!candidate.hydrated)throw new Error('请先加载完整候选资料');
 const type=string(input.type,30),fields={...candidate.fields},assets=[...candidate.assets],fieldOrigins={...candidate.fieldOrigins};
 const raw=object(candidate.raw),history=raw.enrichments===undefined?[]:list(raw.enrichments,1000);
 let result:Json;
 if(type==='translate'){
  if(input.confirmed!==true)throw new Error('翻译前需要明确同意将所选文本发送到 Google 翻译');
  const keys=list(input.keys,2).map(value=>string(value,30));if(!keys.length||new Set(keys).size!==keys.length||keys.some(key=>!['title','overview'].includes(key)))throw new Error('请选择标题或简介');
  if(input.target!==undefined&&!['zh-CN','zh-TW'].includes(String(input.target)))throw new Error('翻译目标仅支持简体或繁体中文');
  const target=input.target==='zh-TW'?'zh-TW':'zh-CN',translated:Record<string,Json>={};
  for(const key of keys){
   const original=string(candidate.fields[key],2000),value=await translateGoogle(original,target,signal,request),destination=key==='title'?'localizedTitle':'localizedOverview';
   fields[destination]=value;fieldOrigins[destination]='google-translate';translated[destination]={original,text:value,target};
  }
  result={provider:'google-translate',fields:translated};
 }else{
  if(candidate.provider!=='tmdb'||!credentials.tmdbToken)throw new Error('此项补充需要 TMDB 候选与有效 Token');
  const media=candidate.mediaType==='series'||candidate.mediaType==='anime'?'tv':'movie',url=new URL('https://api.themoviedb.org/3/');
  if(type==='person'){
   const id=string(input.externalId,20),cast=items(fields.cast).map(object);if(!/^[1-9]\d{0,9}$/.test(id)||Number(id)>2147483647||!cast.some(actor=>actor.externalId===id))throw new Error('演员 ID 不属于当前候选');
   url.pathname=`/3/person/${id}`;url.searchParams.set('language','zh-CN');const person=await api(url,signal,request,tmdbAuth(url,credentials.tmdbToken));if(String(person.id)!==id)throw new Error('TMDB 返回的演员身份不同');
   const portraits=tmdbAsset(person.profile_path,'actor');assets.push(...portraits);
   fields.cast=cast.map(actor=>actor.externalId===id?{...rawRecord(actor) as Record<string,Json>,aliases:Array.from(new Set([...items(actor.aliases).map(text),...items(person.also_known_as).map(text)])).filter(Boolean),biography:text(person.biography),birthday:text(person.birthday),placeOfBirth:text(person.place_of_birth),profileFetchedAt:new Date().toISOString(),profileSourceURL:`https://www.themoviedb.org/person/${id}`,...(portraits[0]?{portrait:portraits[0].url}:{})}:rawRecord(actor));result={type,externalId:id,raw:rawRecord(person)};
  }else if(type==='season'){
   const number=input.number,seasons=items(fields.seasons).map(object);if(media!=='tv'||typeof number!=='number'||!Number.isSafeInteger(number)||number<0||number>2147483647||!seasons.some(season=>season.number===number))throw new Error('季编号不属于当前候选');
   url.pathname=`/3/tv/${candidate.externalId}/season/${number}`;url.searchParams.set('language','zh-CN');const season=await api(url,signal,request,tmdbAuth(url,credentials.tmdbToken));if(season.season_number!==number)throw new Error('TMDB 返回的季身份不同');
   const episodes=items(season.episodes).map(value=>{const episode=object(value),stills=tmdbAsset(episode.still_path,'gallery');assets.push(...stills);return {externalId:String(episode.id??''),number:numeric(episode.episode_number),title:text(episode.name),overview:text(episode.overview),airDate:text(episode.air_date),durationSeconds:numeric(episode.runtime)===null?null:Number(episode.runtime)*60,still:stills[0]?.url??''};});
   fields.seasons=seasons.map(previous=>previous.number===number?{...rawRecord(previous) as Record<string,Json>,title:text(season.name),overview:text(season.overview),episodes,episodesFetchedAt:new Date().toISOString(),sourceURL:`https://www.themoviedb.org/tv/${candidate.externalId}/season/${number}`}:rawRecord(previous));result={type,number,raw:rawRecord(season)};
  }else throw new Error('不支持的资料补充类型');
 }
 return {...candidate,fields,assets,fieldOrigins,raw:{...rawRecord(raw) as Record<string,Json>,enrichments:[...history as Json[],{at:new Date().toISOString(),result}]}};
}
