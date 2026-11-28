import {useEffect,useRef,useState} from 'react';
import type {Media} from '../types/catalog';
import type {HomeRotation} from './useHomeRotation';

export function useFeatureTransition(media:Media|undefined,rotation:HomeRotation,reduced:boolean,onCommit:(id:string)=>void){
 const [shown,setShown]=useState(media),[outgoing,setOutgoing]=useState<string>(),[phase,setPhase]=useState('idle'),[attempt,setAttempt]=useState(0);
 const current=useRef(media),outgoingRef=useRef<HTMLDivElement>(null),copyRef=useRef<HTMLDivElement>(null);
 const [systemReduced,setSystemReduced]=useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
 const fade=rotation.transition==='fade'&&!reduced&&!systemReduced;
 useEffect(()=>{const query=matchMedia('(prefers-reduced-motion: reduce)');const update=()=>setSystemReduced(query.matches);query.addEventListener('change',update);return()=>query.removeEventListener('change',update);},[]);
 useEffect(()=>{
  if(!media){current.current=undefined;setShown(undefined);setOutgoing(undefined);setPhase('idle');return;}
  if(media.dataOrigin==='live'&&!media.backdrop){
   current.current=media;setShown(media);setOutgoing(undefined);
   setPhase(media.nativeData?.thumbnailUrl?'loading':'idle');
   return;
  }
  if(current.current?.id===media.id&&current.current.backdrop===media.backdrop){
   current.current=media;setShown(media);
   if(!fade){setOutgoing(undefined);setPhase('idle');}else setPhase(value=>value==='loading'||value==='error'?'idle':value);
   return;
  }
  let cancelled=false;
  const image=new Image();image.src=media.backdrop;setOutgoing(undefined);setPhase('loading');
  void image.decode().then(()=>{
   if(cancelled)return;
   const previous=current.current;current.current=media;setShown(media);
   setOutgoing(fade&&previous?.backdrop?previous.backdrop:undefined);setPhase(fade&&previous?.backdrop?'fading':'idle');onCommit(media.id);
  },()=>{if(!cancelled)setPhase('error');});
  return()=>{cancelled=true;};
 },[media,fade,rotation.transitionMs,attempt,onCommit]);
 useEffect(()=>{
  if(!outgoing||!fade||!outgoingRef.current)return;
  const background=outgoingRef.current.animate([{opacity:1},{opacity:0}],{duration:rotation.transitionMs,easing:'ease-in-out',fill:'forwards'});
  const text=copyRef.current?.animate([{opacity:.45},{opacity:1}],{duration:rotation.transitionMs,easing:'ease-out'});
  void background.finished.then(()=>{setOutgoing(undefined);setPhase('idle');},()=>{});
  return()=>{background.cancel();text?.cancel();};
 },[outgoing,shown?.id,fade,rotation.transitionMs]);
 return {shown,outgoing,phase,fade,outgoingRef,copyRef,retry:()=>setAttempt(value=>value+1)};
}
