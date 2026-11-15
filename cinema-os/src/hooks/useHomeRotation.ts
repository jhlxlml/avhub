import {useEffect,useState} from 'react';

export const homeRotationDefaults={enabled:true,seconds:10,pauseOnHover:true,pauseOnFocus:true,transition:'fade' as 'fade'|'none',transitionMs:500};
export type HomeRotation=typeof homeRotationDefaults;

export function useHomeRotation(){
 const prefix='cinema-os-v2:home-rotation:';
 const [rotation,setRotation]=useState(()=>{
  const seconds=Number(localStorage.getItem(prefix+'seconds')??homeRotationDefaults.seconds);
  const transitionMs=Number(localStorage.getItem(prefix+'transitionMs')??homeRotationDefaults.transitionMs);
  const transition=localStorage.getItem(prefix+'transition')==='none'?'none' as const:'fade' as const;
  return {transition,transitionMs:Number.isInteger(transitionMs)&&transitionMs>=100&&transitionMs<=1500&&transitionMs%50===0?transitionMs:homeRotationDefaults.transitionMs,enabled:localStorage.getItem(prefix+'enabled')!=='false',seconds:Number.isInteger(seconds)&&seconds>=5&&seconds<=120?seconds:homeRotationDefaults.seconds,pauseOnHover:localStorage.getItem(prefix+'pauseOnHover')!=='false',pauseOnFocus:localStorage.getItem(prefix+'pauseOnFocus')!=='false'};
 });
 useEffect(()=>{Object.entries(rotation).forEach(([key,value])=>localStorage.setItem(prefix+key,String(value)));},[rotation]);
 return [rotation,setRotation] as const;
}
