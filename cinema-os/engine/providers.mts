import {randomUUID} from 'node:crypto';
import {object,list,string,type Candidate,type Credentials,type MediaKind,type Json,type Asset,type ProviderId} from './contracts.mjs';
import {recognizeQuery} from './query.mjs';
import {searchJavWeb,hydrateJavWeb} from './jav-web.mjs';

export type Transport=(url:URL,options:RequestInit,maximum:number)=>Promise<{status:number;headers:Headers;bytes:Uint8Array}>;
export const transport:Transport=async(url,options,maximum)=>{
 let response:Response;
 try{response=await fetch(url,{...options,redirect:'manual',signal:AbortSignal.any([options.signal??new AbortController().signal,AbortSignal.timeout(20000)])});}
 catch(error){if(options.signal?.aborted)throw new Error('请求已取消');throw new Error('无法连接来源或请求超时；请检查网络和来源配置');}
 if(!response.body)return {status:response.status,headers:response.headers,bytes:new Uint8Array()};
 const chunks:Uint8Array[]=[];let size=0;
 for await(const chunk of response.body){size+=chunk.length;if(size>maximum){await response.body.cancel().catch(()=>{});throw new Error('来源响应超过大小限制');}chunks.push(chunk);}
 return {status:response.status,headers:response.headers,bytes:Buffer.concat(chunks)};
};

const rawRecord=(row:Record<string,unknown>):Json=>JSON.parse(JSON.stringify(row)) as Json;
const text=(value:unknown)=>value==null?'':string(value,32000);
const numeric=(value:unknown)=>typeof value==='number'&&Number.isFinite(value)?value:null;
const items=(value:unknown)=>value==null?[]:list(value);
const tmdbAsset=(value:unknown,role:Asset['role']):Asset[]=>typeof value==='string'&&/^\/[A-Za-z0-9_.\/-]+\.(jpg|png|webp)$/.test(value)&&!value.includes('..')?[{id:randomUUID(),role,url:`https://image.tmdb.org/t/p/original${value}`}]:[];
const names=(value:unknown)=>items(value).map(item=>text(object(item).name)).filter(Boolean);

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
  fields.cast=items(credits.cast).slice(0,40).map(value=>{const actor=object(value);const portrait=tmdbAsset(actor.profile_path,'actor');assets.push(...portrait);return {externalId:String(actor.id??''),name:text(actor.name),character:text(actor.character),portrait:portrait[0]?.url??'',aliases:[]};});
  fields.director=items(credits.crew).map(object).filter(person=>person.job==='Director').map(person=>text(person.name)).join(' / ');
  const images=object(row.images??{});assets.push(...items(images.backdrops).slice(0,12).flatMap(value=>tmdbAsset(object(value).file_path,'gallery')));
  const external=object(row.external_ids??{});if(typeof external.imdb_id==='string'&&external.imdb_id)fields.externalIds={tmdb:externalId,imdb:external.imdb_id};
  const videos=object(row.videos??{});const trailer=items(videos.results).map(object).find(video=>video.site==='YouTube'&&video.type==='Trailer'&&typeof video.key==='string'&&/^[A-Za-z0-9_-]{1,30}$/.test(video.key));if(trailer)fields.trailer=`https://www.youtube.com/watch?v=${trailer.key}`;
  if(television)fields.seasons=items(row.seasons).map(value=>{const season=object(value);return {number:numeric(season.season_number),title:text(season.name),overview:text(season.overview),episodeCount:numeric(season.episode_count)};});
 }
 return {id:randomUUID(),provider:'tmdb',externalId,mediaType,identity:`tmdb:${television?'tv':'movie'}:${externalId}`,fields,assets,hydrated,raw:rawRecord(row)};
}

export async function searchProvider(id:ProviderId,query:string,mediaType:MediaKind,credentials:Credentials,signal:AbortSignal,request:Transport=transport):Promise<Candidate[]>{
 if(id==='local')throw new Error('本地来源请通过明确选取文件导入');
 const recognized=recognizeQuery(query,mediaType);
 if(recognized.kind==='invalid')throw new Error(recognized.message);
 if(recognized.kind==='fc2')throw new Error('FC2 在线适配尚未接入；不会将此查询发送到 DMM 或 TMDB，可先导入本地资料');
 query=recognized.query;
 if(id==='javbus'||id==='javdb'||id==='avbase'||id==='mgstage'){
  if(mediaType!=='jav')throw new Error('JavBus / JavDB / AVBase / MGStage 仅用于 JAV');
  if(recognized.kind==='dmm-id')throw new Error('DMM 内容 ID 不能作为 JavBus / JavDB / AVBase / MGStage 查询，请使用番号或片名');
  return searchJavWeb(id,query,signal,request);
 }
 if(id==='tmdb'){
  if(!credentials.tmdbToken)throw new Error('请先配置 TMDB API Read Access Token');
  if(mediaType==='jav'||mediaType==='other')throw new Error('TMDB 不作为 JAV 数据源；请选择适合的来源或媒体类型');
  const type=mediaType==='series'||mediaType==='anime'?'tv':'movie',direct=query.match(/^tmdb:(movie|tv):(\d+)$/i);
  if(direct&&direct[1].toLowerCase()!==type)throw new Error('外部 ID 类型与所选媒体类型不一致');
  const url=new URL(`https://api.themoviedb.org/3/${direct?`${type}/${direct[2]}`:`search/${type}`}`);url.searchParams.set('language','zh-CN');
  if(direct)url.searchParams.set('append_to_response','credits,images,external_ids,videos');else{url.searchParams.set('query',query);url.searchParams.set('include_adult','false');url.searchParams.set('page','1');}
  const result=await api(url,signal,request,{Authorization:`Bearer ${credentials.tmdbToken}`});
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

export async function hydrateCandidate(candidate:Candidate,credentials:Credentials,signal:AbortSignal,request:Transport=transport){
 if(candidate.hydrated)return candidate;
 if(candidate.provider==='javbus'||candidate.provider==='javdb'||candidate.provider==='avbase'||candidate.provider==='mgstage')return hydrateJavWeb(candidate,signal,request);
 if(candidate.provider!=='tmdb')throw new Error('来源不支持详情请求');
 const candidates=await searchProvider('tmdb',candidate.identity,candidate.mediaType,credentials,signal,request);
 return {...candidates[0],id:candidate.id};
}
