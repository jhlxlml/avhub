import {useEffect,useState} from 'react';
import {readLive} from '../services/LiveCatalog';
import type {Media} from '../types/catalog';

export function useLiveArtwork(media:Media):Media;
export function useLiveArtwork(media?:Media):Media|undefined;
export function useLiveArtwork(media?:Media):Media|undefined{
 const url=media?.dataOrigin==='live'&&!media.poster?media.nativeData?.thumbnailUrl||'':'';
 const [loaded,setLoaded]=useState('');
 useEffect(()=>{
  if(!url){setLoaded('');return;}
  setLoaded('');
  const controller=new AbortController();
  void readLive(url,controller.signal).then(value=>{
   if(typeof value==='string'&&value.startsWith('data:image/'))setLoaded(value);
  }).catch(()=>{});
  return ()=>controller.abort();
 },[media?.id,url]);
 if(!media||!url||!loaded)return media;
 return {...media,poster:loaded,backdrop:loaded,landscape:loaded};
}
