import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ArrowRight,ChevronLeft,ChevronRight,ChevronsLeft,ChevronsRight} from 'lucide-react';
import {Button} from './ui';

export function FloatingPagination({
 page,
 pages,
 total,
 pageSize,
 visibleCount,
 loading=false,
 disabled=false,
 suppressFloat=false,
 label='分页',
 prevLabel='上一页',
 nextLabel='下一页',
 summary,
 pageSizeOptions,
 onPageChange,
 onPageSizeChange,
}:{
 page:number;
 pages:number;
 total:number;
 pageSize:number;
 visibleCount:number;
 loading?:boolean;
 disabled?:boolean;
 suppressFloat?:boolean;
 label?:string;
 prevLabel?:string;
 nextLabel?:string;
 summary?:string;
 pageSizeOptions?:readonly number[];
 onPageChange:(next:number)=>void;
 onPageSizeChange?:(next:number)=>void;
}){
 const navRef=useRef<HTMLElement>(null);
 const [bottomHover,setBottomHover]=useState(false);
 const [focused,setFocused]=useState(false);
 const [jumpTarget,setJumpTarget]=useState(String(page));
 useLayoutEffect(()=>setJumpTarget(String(page)),[page]);

 const minSize=pageSizeOptions?.[0]??pageSize;
 const show=pages>1||(Boolean(pageSizeOptions&&onPageSizeChange)&&total>minSize);

 useEffect(()=>{
  if(!show||suppressFloat){setBottomHover(false);return;}
  let active=false;
  const onMove=(e:MouseEvent)=>{
   const el=navRef.current;
   if(!el||!el.checkVisibility?.()){if(active){active=false;setBottomHover(false);}return;}
   const remainingScroll=document.documentElement.scrollHeight-window.scrollY-window.innerHeight;
   const inZone=e.clientY>=window.innerHeight-88;
   const next=inZone&&remainingScroll>48;
   if(next!==active){active=next;setBottomHover(next);}
  };
  const onLeave=()=>{if(active){active=false;setBottomHover(false);}};
  window.addEventListener('mousemove',onMove,{passive:true});
  document.documentElement.addEventListener('mouseleave',onLeave);
  return ()=>{window.removeEventListener('mousemove',onMove);document.documentElement.removeEventListener('mouseleave',onLeave);};
 },[show,suppressFloat]);

 if(!show)return null;

 const busy=loading||disabled;
 const floating=!suppressFloat&&(bottomHover||focused);
 const go=(next:number)=>{
  const clamped=Math.min(pages,Math.max(1,next));
  if(clamped===page)return;
  onPageChange(clamped);
 };
 const start=(page-1)*pageSize+1;
 const end=(page-1)*pageSize+visibleCount;
 const summaryText=summary??(visibleCount>0?`显示 ${start.toLocaleString('zh-CN')}–${end.toLocaleString('zh-CN')} / 共 ${total.toLocaleString('zh-CN')} 项`:`共 ${total.toLocaleString('zh-CN')} 项`);

 return <nav
  ref={navRef}
  className={`pagination live-pagination ${pages<=1?'is-single-page':''} ${floating?'is-hover-floating':''}`}
  aria-label={label}
  onFocusCapture={()=>{if(bottomHover)setFocused(true);}}
  onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))setFocused(false);}}
 >
  <span className="pagination-summary">{summaryText}</span>
  {pages>1&&<div className="pagination-nav-buttons">
   {pages>3&&<Button aria-label="首页" title="首页" disabled={page<=1||busy} onClick={()=>go(1)}><ChevronsLeft size={15}/></Button>}
   <Button aria-label={prevLabel} title={prevLabel} disabled={page<=1||busy} onClick={()=>go(page-1)}><ChevronLeft size={15}/></Button>
   <span className="pagination-position">{page} / {pages}</span>
   <Button aria-label={nextLabel} title={nextLabel} disabled={page>=pages||busy} onClick={()=>go(page+1)}><ChevronRight size={15}/></Button>
   {pages>3&&<Button aria-label="末页" title="末页" disabled={page>=pages||busy} onClick={()=>go(pages)}><ChevronsRight size={15}/></Button>}
  </div>}
  <div className="pagination-tools">
   {pages>2&&<form className="pagination-jump-form" aria-label="跳转页面" onSubmit={e=>{e.preventDefault();if(!busy&&/^\d+$/.test(jumpTarget))go(Number(jumpTarget));}}>
    <input aria-label="跳转页码" type="number" min={1} max={pages} disabled={busy} placeholder="页码" value={jumpTarget} onChange={e=>setJumpTarget(e.target.value)}/>
    <Button aria-label="跳转" title="跳转" type="submit" disabled={busy||!/^\d+$/.test(jumpTarget)}><ArrowRight size={14}/></Button>
   </form>}
   {pageSizeOptions&&onPageSizeChange&&<select aria-label="每页数量" value={pageSize} disabled={busy} onChange={e=>onPageSizeChange(Number(e.target.value))}>
    {pageSizeOptions.map(n=><option key={n} value={n}>每页 {n} 个</option>)}
   </select>}
  </div>
 </nav>;
}
