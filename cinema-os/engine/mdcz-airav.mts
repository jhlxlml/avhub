import {randomUUID} from 'node:crypto';
import type {Asset,Candidate,Json} from './contracts.mjs';
import type {Transport} from './providers.mjs';
import {compareCandidateNumber} from './query.mjs';

const AIRAV_ORIGIN='https://airav.io';

export const airavImageHosts=['airav.io','www.airav.io','wiki-img.airav.io','img.airav.io','cdn.airav.io','wiki-img.airav.wiki','img.airav.wiki','cdn.airav.wiki','www.airav.wiki'];

function safeAiravImage(raw:unknown):string{
 if(typeof raw!=='string'||!raw.trim())return '';
 try{
  const u=new URL(raw.trim());
  if(u.protocol!=='https:'||u.port||u.username||u.password)return '';
  if(airavImageHosts.includes(u.hostname)||u.hostname.endsWith('.airav.io')||u.hostname.endsWith('.airav.wiki'))return u.href;
  return '';
 }catch{
  return '';
 }
}

function parseAiravItem(raw:Record<string,unknown>,query:string,hydrated:boolean):Candidate|null{
 const barcode=typeof raw.barcode==='string'?raw.barcode.trim():'';
 const title=typeof raw.name==='string'?raw.name.trim():'';
 if(!barcode||!title)return null;
 const overview=typeof raw.description==='string'?raw.description.trim():'';
 const releaseDate=typeof raw.publish_date==='string'?raw.publish_date.trim().slice(0,10):'';
 const actors=Array.isArray(raw.actors)?raw.actors.flatMap(a=>{
  if(!a||typeof a!=='object'||Array.isArray(a))return [];
  const nm=typeof (a as {name?:unknown}).name==='string'?(a as {name:string}).name.trim():'';
  return nm?[{name:nm,portrait:'',aliases:[] as string[]}]:[];
 }):[];
 const genres=Array.isArray(raw.tags)?raw.tags.flatMap(t=>{
  if(!t||typeof t!=='object'||Array.isArray(t))return [];
  const nm=typeof (t as {name?:unknown}).name==='string'?(t as {name:string}).name.trim():'';
  return nm?[nm]:[];
 }):[];
 const factories=Array.isArray(raw.factories)?raw.factories.flatMap(f=>{
  if(!f||typeof f!=='object'||Array.isArray(f))return [];
  const nm=typeof (f as {name?:unknown}).name==='string'?(f as {name:string}).name.trim():'';
  return nm?[nm]:[];
 }):[];
 const coverUrl=safeAiravImage(raw.img_url);
 const galleryUrls=Array.isArray(raw.images)?raw.images.map(safeAiravImage).filter(Boolean).slice(0,12):[];
 const assets:Asset[]=[
  ...(coverUrl?[{id:randomUUID(),role:'cover' as const,url:coverUrl}]:[]),
  ...galleryUrls.map(url=>({id:randomUUID(),role:'gallery' as const,url})),
 ];
 const fields:Record<string,Json>={
  title,
  localizedTitle:title,
  number:barcode,
  sourceURL:`${AIRAV_ORIGIN}/video/${encodeURIComponent(barcode)}`,
  genres,
  cast:actors,
 };
 if(overview){fields.overview=overview;fields.localizedOverview=overview;}
 if(releaseDate)fields.releaseDate=releaseDate;
 if(factories[0]){fields.maker=factories[0];fields.studio=factories[0];}
 return {
  id:randomUUID(),
  provider:'airav',
  externalId:barcode,
  mediaType:'jav',
  identity:`airav:${barcode}`,
  fields,
  assets,
  hydrated,
  numberCheck:compareCandidateNumber(query,barcode,hydrated?barcode:undefined),
  raw:JSON.parse(JSON.stringify(raw)) as Json,
 };
}

export async function searchAirav(query:string,signal:AbortSignal,request:Transport):Promise<Candidate[]>{
 const url=new URL('/api/video/list',AIRAV_ORIGIN);
 url.searchParams.set('lang','zh-TW');
 url.searchParams.set('lng','zh-TW');
 url.searchParams.set('search',query);
 const res=await request(url,{method:'GET',headers:{Accept:'application/json','accept-language':'zh-TW,zh;q=0.9'},redirect:'follow',signal},4*1024*1024);
 if(res.status===429)throw new Error('AirAV 限流，请稍后手动重试');
 if(res.status===401||res.status===403)throw new Error(`AirAV 拒绝访问（HTTP ${res.status}）`);
 if(res.status===404)return [];
 if(res.status!==200)throw new Error(`AirAV 响应失败（HTTP ${res.status}）`);
 const parsed=JSON.parse(Buffer.from(res.bytes).toString('utf8')) as {result?:unknown};
 const items=Array.isArray(parsed.result)?parsed.result:[];
 return items.flatMap(entry=>{
  if(!entry||typeof entry!=='object'||Array.isArray(entry))return [];
  const cand=parseAiravItem(entry as Record<string,unknown>,query,false);
  return cand?[cand]:[];
 }).slice(0,12);
}

export async function hydrateAirav(barcode:string,query:string,signal:AbortSignal,request:Transport):Promise<Candidate|null>{
 const clean=barcode.trim();
 if(!clean)return null;
 const url=new URL(`/api/video/barcode/${encodeURIComponent(clean)}`,AIRAV_ORIGIN);
 url.searchParams.set('lang','zh-TW');
 url.searchParams.set('lng','zh-TW');
 const res=await request(url,{method:'GET',headers:{Accept:'application/json','accept-language':'zh-TW,zh;q=0.9'},redirect:'follow',signal},4*1024*1024);
 if(res.status===404)return null;
 if(res.status!==200)throw new Error(`AirAV 详情响应失败（HTTP ${res.status}）`);
 const parsed=JSON.parse(Buffer.from(res.bytes).toString('utf8')) as {result?:unknown};
 if(!parsed.result||typeof parsed.result!=='object'||Array.isArray(parsed.result))return null;
 return parseAiravItem(parsed.result as Record<string,unknown>,query||clean,true);
}
