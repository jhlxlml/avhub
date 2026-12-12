import type {Media} from '../types/catalog';

export const canFeature=(media:Media,excludeJav=false)=>(!excludeJav||media.mediaType!=='jav')&&media.fileState==='online'&&Boolean(media.title&&(media.backdrop||(media.dataOrigin==='live'&&media.nativeData?.thumbnailUrl)));

// Called once per catalogue/session or an explicit pin change. No playback or network work.
export function selectHomeFeatures(items:readonly Media[],day:string,pinnedId='',excludeJav=false){
 const pinned=items.find(media=>media.id===pinnedId&&canFeature(media,excludeJav));
 if(pinned)return [pinned];
 const ranked=items.filter(media=>canFeature(media,excludeJav)&&!(media.progress>0&&!media.watched)).toSorted((a,b)=>{
  const score=(media:Media)=>(media.watched?0:40)+(media.favorite?20:0)+(media.rating??0);
  return score(b)-score(a)||b.added-a.added||a.id.localeCompare(b.id,'en',{numeric:true});
 });
 const artKey=(media:Media)=>media.backdrop||media.nativeData?.thumbnailUrl||media.id;
 const pool=ranked.reduce<Media[]>((pool,media)=>pool.length>=24||pool.some(other=>artKey(other)===artKey(media))?pool:[...pool,media],[]);
 if(!pool.length)return [];
 const seed=Array.from(day).reduce((hash,character)=>(Math.imul(hash,31)+character.charCodeAt(0))>>>0,0);
 const start=seed%pool.length;
 return [...pool.slice(start),...pool.slice(0,start)].slice(0,5);
}
