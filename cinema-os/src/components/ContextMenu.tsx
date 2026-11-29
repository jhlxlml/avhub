import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {LucideIcon} from 'lucide-react';

export type ContextMenuItem={
 label:string;
 icon?:LucideIcon;
 onSelect:()=>void;
 disabled?:boolean;
 danger?:boolean;
 dividerBefore?:boolean;
};

export type ContextMenuState={
 x:number;
 y:number;
 items:ContextMenuItem[];
};

const listeners=new Set<(state:ContextMenuState|null)=>void>();

export function openContextMenu(event:{preventDefault:()=>void;stopPropagation:()=>void;clientX:number;clientY:number},items:ContextMenuItem[]){
 if(!items.length)return;
 event.preventDefault();
 event.stopPropagation();
 const next:ContextMenuState={x:event.clientX,y:event.clientY,items};
 listeners.forEach(fn=>fn(next));
}

export function ContextMenuHost(){
 const [state,setState]=useState<ContextMenuState|null>(null);
 useEffect(()=>{
  listeners.add(setState);
  return ()=>{listeners.delete(setState);};
 },[]);
 return <ContextMenu state={state} onClose={()=>setState(null)}/>;
}

export function ContextMenu({state,onClose}:{state:ContextMenuState|null;onClose:()=>void}){
 const ref=useRef<HTMLDivElement>(null);
 const [pos,setPos]=useState<{left:number;top:number}>({left:0,top:0});

 useLayoutEffect(()=>{
  if(!state)return;
  const el=ref.current;
  const w=el?.offsetWidth||210;
  const h=el?.offsetHeight||Math.min(state.items.length*38+16,360);
  setPos({
   left:Math.max(8,Math.min(state.x,window.innerWidth-w-8)),
   top:Math.max(8,Math.min(state.y,window.innerHeight-h-8)),
  });
 },[state]);

 useEffect(()=>{
  if(!state)return;
  const onDown=(e:MouseEvent)=>{
   if(ref.current&&!ref.current.contains(e.target as Node))onClose();
  };
  const onKey=(e:KeyboardEvent)=>{
   if(e.key==='Escape'){e.preventDefault();onClose();}
  };
  const onScroll=()=>onClose();
  window.addEventListener('mousedown',onDown,true);
  window.addEventListener('keydown',onKey,true);
  window.addEventListener('scroll',onScroll,true);
  window.addEventListener('resize',onScroll);
  return ()=>{
   window.removeEventListener('mousedown',onDown,true);
   window.removeEventListener('keydown',onKey,true);
   window.removeEventListener('scroll',onScroll,true);
   window.removeEventListener('resize',onScroll);
  };
 },[state,onClose]);

 if(!state||!state.items.length)return null;

 return <div ref={ref} className="context-menu" role="menu" style={{left:`${pos.left}px`,top:`${pos.top}px`}} onContextMenu={e=>e.preventDefault()}>
  {state.items.map((item,idx)=>{
   const Icon=item.icon;
   return <div key={`${item.label}-${idx}`}>
    {item.dividerBefore&&idx>0&&<div className="context-menu-divider" role="separator"/>}
    <button type="button" role="menuitem" className={item.danger?'danger':''} disabled={item.disabled} onClick={()=>{onClose();item.onSelect();}}>
     {Icon&&<Icon size={15}/>}
     <span>{item.label}</span>
    </button>
   </div>;
  })}
 </div>;
}
