import {useEffect,useState} from 'react';
import {recognizeQuery} from '../../engine/query.mjs';
import type {RecordItem,Snapshot} from '../../engine/contracts.mjs';
import {readLive} from '../services/LiveCatalog';
import type {Media} from '../types/catalog';

const scraperCoverCache=new Map<string,string>();

export function useLiveArtwork(media:Media,preferOriginal?:boolean):Media;
export function useLiveArtwork(media?:Media,preferOriginal?:boolean):Media|undefined;
export function useLiveArtwork(media?:Media,preferOriginal=false):Media|undefined{
 const url=media?.dataOrigin==='live'&&!media.poster?media.nativeData?.thumbnailUrl||'':'';
 const [loaded,setLoaded]=useState('');
 const [scraperArt,setScraperArt]=useState('');
 const mediaNum=media?.mediaType==='jav'?media.number:'';
 useEffect(()=>{
  if(!preferOriginal||!media||media.dataOrigin!=='live'||!window.cinemaScraper){setScraperArt('');return;}
  const cached=scraperCoverCache.get(media.id);
  if(cached!==undefined){setScraperArt(cached);return;}
  let cancelled=false;
  const rawCode=mediaNum||media.title;
  const rec=recognizeQuery(rawCode,'jav');
  const targetNorm=rec.normalizedNumber.toUpperCase();
  const targetTitle=media.title.trim().toLowerCase();
  void window.cinemaScraper.command({op:'snapshot'}).then(async value=>{
   if(cancelled)return;
   const snap=value as Snapshot;
   const matched=snap.records?.find((r:RecordItem)=>{
    const num=typeof r.fields.number==='string'?r.fields.number.replace(/[^A-Za-z0-9]/g,'').toUpperCase():'';
    const norm=typeof r.fields.normalizedNumber==='string'?r.fields.normalizedNumber.toUpperCase():num;
    if(targetNorm&&norm&&norm===targetNorm)return true;
    const title=typeof r.fields.title==='string'?r.fields.title.trim().toLowerCase():'';
    return Boolean(title&&targetTitle&&(title===targetTitle||targetTitle.includes(title)));
   });
   const asset=matched?.assets?.find(a=>a.variant==='original')??matched?.assets?.find(a=>a.role==='backdrop'||a.role==='poster')??matched?.assets?.[0];
   if(!asset){scraperCoverCache.set(media.id,'');return;}
   const img=await window.cinemaScraper!.command({op:'image',id:matched!.id,assetId:asset.id}).catch(()=>null) as {dataUrl?:unknown}|null;
   if(!cancelled&&img&&typeof img.dataUrl==='string'&&img.dataUrl.startsWith('data:image/')){
    scraperCoverCache.set(media.id,img.dataUrl);
    setScraperArt(img.dataUrl);
   }
  }).catch(()=>{});
  return ()=>{cancelled=true;};
 },[preferOriginal,media?.id,media?.dataOrigin,media?.title,media?.mediaType,mediaNum]);
 useEffect(()=>{
  if(!url){setLoaded('');return;}
  setLoaded('');
  const controller=new AbortController();
  const target=preferOriginal?url.replace(/(\?|$)/,'/hd$1'):url;
  void readLive(target,controller.signal).then(value=>{
   if(typeof value==='string'&&value.startsWith('data:image/'))setLoaded(value);
  }).catch(()=>{});
  return ()=>controller.abort();
 },[media?.id,url,preferOriginal]);
 if(!media)return media;
 const art=scraperArt||loaded;
 if(!art)return media;
 return {...media,poster:art,backdrop:art,landscape:art};
}
