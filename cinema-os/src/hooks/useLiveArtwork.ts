import {useEffect,useState} from 'react';
import {recognizeQuery} from '../../engine/query.mjs';
import type {RecordItem,Snapshot} from '../../engine/contracts.mjs';
import {readLive} from '../services/LiveCatalog';
import type {Media} from '../types/catalog';

const MAX_ART_CACHE=320;
const artCache=new Map<string,string>();
const inFlightArt=new Map<string,Promise<string>>();
const scraperCoverCache=new Map<string,string>();
let scraperSnapCache:{at:number;promise:Promise<Snapshot>}|null=null;

function getCachedArt(key:string){
 const hit=artCache.get(key);
 if(hit===undefined)return '';
 artCache.delete(key);
 artCache.set(key,hit);
 return hit;
}

function setCachedArt(key:string,value:string){
 if(artCache.has(key))artCache.delete(key);
 else if(artCache.size>=MAX_ART_CACHE){
  const oldest=artCache.keys().next().value;
  if(oldest!==undefined)artCache.delete(oldest);
 }
 artCache.set(key,value);
}

function fetchArtOnce(target:string,signal:AbortSignal){
 const existing=inFlightArt.get(target);
 if(existing)return existing;
 const promise=readLive(target,signal).then(value=>{
  if(typeof value==='string'&&value.startsWith('data:image/')){
   setCachedArt(target,value);
   return value;
  }
  return '';
 }).catch(()=>'').finally(()=>{
  if(inFlightArt.get(target)===promise)inFlightArt.delete(target);
 });
 inFlightArt.set(target,promise);
 return promise;
}

export function getScraperSnapshot(){
 const now=Date.now();
 if(scraperSnapCache&&now-scraperSnapCache.at<15000)return scraperSnapCache.promise;
 const promise=(window.cinemaScraper!.command({op:'snapshot'}) as Promise<Snapshot>).catch(err=>{
  if(scraperSnapCache?.promise===promise)scraperSnapCache=null;
  throw err;
 });
 scraperSnapCache={at:now,promise};
 return promise;
}

export function getCachedScraperCover(mediaId:string){
 return scraperCoverCache.get(mediaId)??'';
}

export function useLiveArtwork(media:Media,preferOriginal?:boolean):Media;
export function useLiveArtwork(media?:Media,preferOriginal?:boolean):Media|undefined;
export function useLiveArtwork(media?:Media,preferOriginal=false):Media|undefined{
 const url=media?.dataOrigin==='live'&&!media.poster?media.nativeData?.thumbnailUrl||'':'';
 const target=url?(preferOriginal?url.replace(/(\?|$)/,'/hd$1'):url):'';
 const mediaId=media?.id??'';
 const [loadedState,setLoadedState]=useState<{target:string;src:string}>(()=>({target,src:target?(getCachedArt(target)||(preferOriginal&&url?getCachedArt(url):'')):''}));
 const [scraperState,setScraperState]=useState<{id:string;src:string}>(()=>({id:mediaId,src:preferOriginal&&media?.dataOrigin==='live'?(scraperCoverCache.get(mediaId)??''):''}));
 const mediaNum=media?.mediaType==='jav'?media.number:'';
 useEffect(()=>{
  if(!preferOriginal||!media||media.dataOrigin!=='live'||!window.cinemaScraper){setScraperState({id:mediaId,src:''});return;}
  const cached=scraperCoverCache.get(media.id);
  if(cached!==undefined){setScraperState({id:media.id,src:cached});return;}
  setScraperState({id:media.id,src:''});
  let cancelled=false;
  const rawCode=mediaNum||media.title;
  const rec=recognizeQuery(rawCode,'jav');
  const targetNorm=rec.normalizedNumber.toUpperCase();
  const targetTitle=media.title.trim().toLowerCase();
  void getScraperSnapshot().then(async snap=>{
   if(cancelled)return;
   const matched=snap.records?.find((r:RecordItem)=>{
    const num=typeof r.fields.number==='string'?r.fields.number.replace(/[^A-Za-z0-9]/g,'').toUpperCase():'';
    const norm=typeof r.fields.normalizedNumber==='string'?r.fields.normalizedNumber.toUpperCase():num;
    if(targetNorm&&norm&&norm===targetNorm)return true;
    const title=typeof r.fields.title==='string'?r.fields.title.trim().toLowerCase():'';
    return Boolean(title&&targetTitle&&(title===targetTitle||targetTitle.includes(title)));
   });
   const asset=matched?.assets?.find(a=>a.variant==='original')??matched?.assets?.find(a=>a.role==='backdrop'||a.role==='poster')??matched?.assets?.[0];
   if(!asset){scraperCoverCache.set(media.id,'');return;}
   const img=await window.cinemaScraper!.command({op:'image',id:matched!.id,assetId:asset.id,optional:true}).catch(()=>null) as {dataUrl?:unknown}|null;
   if(!cancelled&&img&&typeof img.dataUrl==='string'&&img.dataUrl.startsWith('data:image/')){
    scraperCoverCache.set(media.id,img.dataUrl);
    setScraperState({id:media.id,src:img.dataUrl});
   }
  }).catch(()=>{});
  return ()=>{cancelled=true;};
 },[preferOriginal,mediaId,media?.dataOrigin,media?.title,media?.mediaType,mediaNum]);
 useEffect(()=>{
  if(!target){setLoadedState({target:'',src:''});return;}
  const cached=getCachedArt(target);
  if(cached){setLoadedState({target,src:cached});return;}
  const preview=preferOriginal&&url?getCachedArt(url):'';
  setLoadedState({target,src:preview});
  let cancelled=false;
  const controller=new AbortController();
  void fetchArtOnce(target,controller.signal).then(value=>{
   if(!cancelled&&value)setLoadedState({target,src:value});
  });
  return ()=>{cancelled=true;controller.abort();};
 },[target,url,preferOriginal]);
 if(!media)return media;
 const loaded=loadedState.target===target?loadedState.src:(target?(getCachedArt(target)||(preferOriginal&&url?getCachedArt(url):'')):'');
 const scraperArt=preferOriginal&&media.dataOrigin==='live'&&!media.nativeData?.hasCustomCover?(scraperState.id===media.id?scraperState.src:(scraperCoverCache.get(media.id)??'')):'';
 const art=scraperArt||loaded;
 if(!art)return media;
 return {...media,poster:art,backdrop:art,landscape:art};
}
