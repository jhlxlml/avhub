import {useEffect,useState} from 'react';
import type {RecordItem} from '../../engine/contracts.mjs';
const MAX_SCRAPER_IMG_CACHE=200;
const scraperImgCache=new Map<string,string>();
function getCachedScraperImg(key:string){
 const hit=scraperImgCache.get(key);
 if(hit===undefined)return '';
 scraperImgCache.delete(key);
 scraperImgCache.set(key,hit);
 return hit;
}
function setCachedScraperImg(key:string,value:string){
 if(scraperImgCache.has(key))scraperImgCache.delete(key);
 else if(scraperImgCache.size>=MAX_SCRAPER_IMG_CACHE){
  const oldest=scraperImgCache.keys().next().value;
  if(oldest!==undefined)scraperImgCache.delete(oldest);
 }
 scraperImgCache.set(key,value);
}
export function CachedImage({record,assetId,onOpen,className}:{record:RecordItem;assetId:string;onOpen?:()=>void;className?:string}){
 const cacheKey=`${record.id}:${record.revision}:${assetId}`;
 const [image,setImage]=useState(()=>getCachedScraperImg(cacheKey));
 useEffect(()=>{
  const hit=getCachedScraperImg(cacheKey);
  if(hit){setImage(hit);return;}
  let active=true;
  setImage('');
  void window.cinemaScraper!.command({op:'image',id:record.id,assetId,optional:true}).then(value=>{
   const url=(value as {dataUrl?:string}|null)?.dataUrl;
   if(typeof url==='string'&&url.startsWith('data:image/')){
    setCachedScraperImg(cacheKey,url);
    if(active)setImage(url);
   }
  }).catch(()=>{});
  return()=>{active=false;};
 },[cacheKey,record.id,assetId]);
 return image?(onOpen?<button type="button" className="gallery-item" aria-label="查看大图" onClick={onOpen}><img className={className} src={image} alt="独立缓存图片" loading="lazy" decoding="async"/></button>:<img className={className} src={image} alt="独立缓存图片" loading="lazy" decoding="async"/>):<span className="scraper-image-placeholder">尚未缓存</span>;
}
