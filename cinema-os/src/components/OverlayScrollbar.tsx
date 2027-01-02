import {useEffect,useRef,useState} from 'react';

const TOP_OFFSET=60;
const BOTTOM_OFFSET=8;

export function OverlayScrollbar(){
 const [thumb,setThumb]=useState<{top:number;height:number;visible:boolean}>({top:0,height:0,visible:false});
 const [active,setActive]=useState(false);
 const [dragging,setDragging]=useState(false);
 const hideTimerRef=useRef<number>(0);

 const measure=()=>{
  const doc=document.documentElement;
  const scrollH=doc.scrollHeight;
  const viewH=window.innerHeight;
  const maxScroll=scrollH-viewH;
  if(maxScroll<=4){
   setThumb(prev=>prev.visible?{top:0,height:0,visible:false}:prev);
   return;
  }
  const trackH=Math.max(40,viewH-TOP_OFFSET-BOTTOM_OFFSET);
  const ratio=viewH/scrollH;
  const height=Math.max(32,Math.min(trackH,Math.round(trackH*ratio)));
  const top=Math.round((window.scrollY/maxScroll)*(trackH-height));
  setThumb({top,height,visible:true});
 };

 const showBriefly=()=>{
  setActive(true);
  window.clearTimeout(hideTimerRef.current);
  hideTimerRef.current=window.setTimeout(()=>setActive(false),900);
 };

 useEffect(()=>{
  measure();
  const innerTimers=new WeakMap<HTMLElement,number>();
  const activeEls=new Set<HTMLElement>();
  const onAnyScroll=(ev:Event)=>{
   const t=ev.target;
   if(!t||t===document||t===document.documentElement||t===document.body){
    measure();
    showBriefly();
    return;
   }
   if(t instanceof HTMLElement){
    t.dataset.scrolling='true';
    activeEls.add(t);
    const prev=innerTimers.get(t);
    if(prev)window.clearTimeout(prev);
    innerTimers.set(t,window.setTimeout(()=>{
     delete t.dataset.scrolling;
     innerTimers.delete(t);
     activeEls.delete(t);
    },900));
   }
  };
  const onResize=()=>measure();
  document.addEventListener('scroll',onAnyScroll,{capture:true,passive:true});
  window.addEventListener('resize',onResize,{passive:true});
  const ro=new ResizeObserver(()=>measure());
  ro.observe(document.documentElement);
  if(document.body)ro.observe(document.body);
  return ()=>{
   document.removeEventListener('scroll',onAnyScroll,true);
   window.removeEventListener('resize',onResize);
   window.clearTimeout(hideTimerRef.current);
   for(const el of activeEls){
    const timer=innerTimers.get(el);
    if(timer)window.clearTimeout(timer);
    delete el.dataset.scrolling;
   }
   activeEls.clear();
   ro.disconnect();
  };
 },[]);

 if(!thumb.visible)return null;

 const onTrackDown=(e:React.MouseEvent<HTMLDivElement>)=>{
  if(e.target!==e.currentTarget)return;
  e.preventDefault();
  const rect=e.currentTarget.getBoundingClientRect();
  const clickY=e.clientY-rect.top;
  const trackH=Math.max(40,rect.height);
  const travel=Math.max(1,trackH-thumb.height);
  const targetTop=Math.max(0,Math.min(travel,clickY-thumb.height/2));
  const maxScroll=Math.max(1,document.documentElement.scrollHeight-window.innerHeight);
  window.scrollTo({top:(targetTop/travel)*maxScroll,behavior:'smooth'});
  showBriefly();
 };

 const onThumbDown=(e:React.MouseEvent)=>{
  e.preventDefault();
  e.stopPropagation();
  const startY=e.clientY;
  const startScroll=window.scrollY;
  const doc=document.documentElement;
  const maxScroll=Math.max(1,doc.scrollHeight-window.innerHeight);
  const trackH=Math.max(40,window.innerHeight-TOP_OFFSET-BOTTOM_OFFSET);
  const travel=Math.max(1,trackH-thumb.height);
  setDragging(true);
  setActive(true);
  window.clearTimeout(hideTimerRef.current);
  const onMove=(ev:MouseEvent)=>{
   const dy=ev.clientY-startY;
   window.scrollTo(0,Math.max(0,Math.min(maxScroll,startScroll+(dy/travel)*maxScroll)));
  };
  const onUp=()=>{
   setDragging(false);
   showBriefly();
   window.removeEventListener('mousemove',onMove);
   window.removeEventListener('mouseup',onUp);
  };
  window.addEventListener('mousemove',onMove);
  window.addEventListener('mouseup',onUp);
 };

 return <div className={`overlay-scrollbar ${active||dragging?'is-visible':''} ${dragging?'is-dragging':''}`} aria-hidden="true" onMouseDown={onTrackDown} onMouseEnter={()=>{window.clearTimeout(hideTimerRef.current);setActive(true);}} onMouseLeave={()=>{if(!dragging)showBriefly();}}>
  <div className="overlay-scrollbar-thumb" style={{transform:`translateY(${thumb.top}px)`,height:`${thumb.height}px`}} onMouseDown={onThumbDown}/>
 </div>;
}
