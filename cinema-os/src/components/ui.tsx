import {memo,useEffect,useId,useRef,useState,type ReactNode,type ButtonHTMLAttributes} from 'react';
import {X,ArrowUpRight,Check,Film,Heart,Play,Plus,Star,Ellipsis,ExternalLink,type LucideIcon} from 'lucide-react';
import {openContextMenu} from './ContextMenu';
import {isLiveArtPending,useLiveArtwork} from '../hooks/useLiveArtwork';
import {fetchLiveHoverPreview} from '../services/LiveCatalog';
import {isMediaPrivate,type PrivacyScope} from '../services/privacy';
import type {Media} from '../types/catalog';
if(typeof document!=='undefined'&&typeof localStorage!=='undefined'){
 try{document.documentElement.dataset.hoverPreview=localStorage.getItem('cinema-os-hover-preview')==='false'?'false':'true';}catch{}
}
export function Button({children,className='',title,...props}:ButtonHTMLAttributes<HTMLButtonElement>){return <button className={`button ${className}`} title={title??props['aria-label']} {...props}>{children}</button>;}
export function MoreMenu({label='更多操作',items,compact=false}:{label?:string;items:{label:string;onSelect:()=>void;icon?:LucideIcon;disabled?:boolean;danger?:boolean}[];compact?:boolean}){
 const id=useId(),popover=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),[open,setOpen]=useState(false);
 return <><button ref={trigger} type="button" className={`button more-trigger ${compact?'is-compact':''}`} title={label} aria-label={label} aria-controls={id} aria-expanded={open} onClick={event=>{
  event.stopPropagation();
  const menu=popover.current!,rect=event.currentTarget.getBoundingClientRect();
  const estHeight=Math.min(items.length*40+16,320);
  const openUp=rect.bottom+estHeight+12>innerHeight&&rect.top-estHeight-8>12;
  menu.style.left=`${Math.max(12,Math.min(rect.right-220,innerWidth-232))}px`;
  menu.style.top=`${openUp?Math.max(12,rect.top-estHeight-8):Math.max(12,Math.min(rect.bottom+8,innerHeight-estHeight-12))}px`;
  menu.togglePopover();
  if(menu.matches(':popover-open'))menu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
 }}><Ellipsis size={compact?16:18}/>{!compact&&<span>更多</span>}</button><div id={id} ref={popover} popover="auto" role="group" aria-label={label} className="more-popover" onToggle={event=>setOpen(event.currentTarget.matches(':popover-open'))} onKeyDown={e=>{
  if(e.key!=='ArrowDown'&&e.key!=='ArrowUp')return;
  const btns=Array.from(popover.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')??[]);
  if(!btns.length)return;
  e.preventDefault();
  const cur=btns.indexOf(document.activeElement as HTMLButtonElement);
  const next=e.key==='ArrowDown'?(cur+1)%btns.length:(cur-1+btns.length)%btns.length;
  btns[next]?.focus();
 }}>{items.map(({label,onSelect,icon:Icon,disabled,danger})=><button key={label} type="button" className={danger?'danger':''} disabled={disabled} onClick={()=>{popover.current!.hidePopover();trigger.current?.focus();onSelect();}}>{Icon&&<Icon size={16}/>}<span>{label}</span></button>)}</div></>;
}
export function Badge({children,tone=''}:{children:ReactNode;tone?:string}){return <span className={`badge ${tone}`}>{children}</span>;}
export function SectionTitle({title,children}:{title:string;children?:ReactNode}){return <div className="section-heading"><div><h2>{title}</h2></div><div className="actions">{children}</div></div>;}
export function Empty({title='没有符合条件的媒体',children,action}:{title?:string;children?:ReactNode;action?:ReactNode}){return <div className="empty"><span className="empty-icon" aria-hidden="true"><Film size={24}/></span><h3>{title}</h3><p>{children||'试试调整搜索或筛选条件。'}</p>{action&&<div className="empty-action">{action}</div>}</div>;}
export function Notice({children,tone=''}:{children:ReactNode;tone?:string}){return <div className={`notice ${tone}`} role={tone==='error'?'alert':'status'}>{children}</div>;}
export function Modal({title,children,onClose,wide=false,frameless=false}:{title:string;children:ReactNode;onClose:()=>void;wide?:boolean;frameless?:boolean}){
 const ref=useRef<HTMLDialogElement>(null);
 const backdropDownRef=useRef(false);
 useEffect(()=>{const previous=document.activeElement;const dialog=ref.current!;dialog.showModal();return()=>{dialog.close();if(previous instanceof HTMLElement)previous.focus();};},[]);
 const isOutsideDialog=(e:React.MouseEvent<HTMLDialogElement>)=>{
  if(e.target!==e.currentTarget)return false;
  if(frameless)return true;
  const r=e.currentTarget.getBoundingClientRect();
  return e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom;
 };
 if(frameless){
  return <dialog className="modal modal-lightbox" ref={ref} aria-label={title} onCancel={e=>{e.preventDefault();onClose();}} onMouseDown={e=>{backdropDownRef.current=isOutsideDialog(e);}} onClick={e=>{if(backdropDownRef.current&&isOutsideDialog(e))onClose();backdropDownRef.current=false;}}>{children}</dialog>;
 }
 return <dialog className={wide?'modal wide':'modal'} ref={ref} aria-label={title} onCancel={e=>{e.preventDefault();onClose();}} onMouseDown={e=>{backdropDownRef.current=isOutsideDialog(e);}} onClick={e=>{if(backdropDownRef.current&&isOutsideDialog(e))onClose();backdropDownRef.current=false;}}><header><div><h2>{title}</h2></div><Button aria-label="关闭对话框" onClick={onClose}><X size={18}/></Button></header><div className="modal-body">{children}</div></dialog>;
}
function formatDurationClock(seconds:number){
 if(!Number.isFinite(seconds)||seconds<=0)return '';
 const total=Math.floor(seconds);
 const h=Math.floor(total/3600),m=Math.floor((total%3600)/60),s=total%60;
 return h>0?`${h}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`:`${m}:${String(s).padStart(2,'0')}`;
}
function formatFileSize(bytes?:number){
 if(!bytes||!Number.isFinite(bytes)||bytes<=0)return '';
 if(bytes>=1024*1024*1024)return `${(bytes/(1024*1024*1024)).toFixed(1)} GB`;
 if(bytes>=1024*1024)return `${Math.round(bytes/(1024*1024))} MB`;
 return `${Math.max(1,Math.round(bytes/1024))} KB`;
}
function resolutionTag(resolution:string){
 const parts=resolution.split('×').map(s=>Number(s.trim()));
 const shortEdge=parts.length===2&&parts.every(Number.isFinite)?Math.min(parts[0],parts[1]):0;
 if(shortEdge>=4320)return '8K';
 if(shortEdge>=2160)return '4K';
 if(shortEdge>=1440)return '2K';
 if(shortEdge>=1080)return 'FHD';
 if(shortEdge>=720)return 'HD';
 if(shortEdge>0)return 'SD';
 return '';
}
export const MediaCard=memo(function MediaCard({media:rawMedia,privacy,privacyScope='all',onOpen,onFavorite,onPlay,onPlayAt,onPlaylist,selected,onSelect,selectMode=false,landscape=false,readOnly=false,moreItems,onOpenExternal}:{media:Media;privacy:boolean;privacyScope?:PrivacyScope;onOpen:()=>void;onFavorite:()=>void;onPlay:()=>void;onPlayAt?:(seconds:number)=>void;onPlaylist:()=>void;selected?:boolean;onSelect?:(shiftKey?:boolean)=>void;selectMode?:boolean;landscape?:boolean;readOnly?:boolean;moreItems?:{label:string;onSelect:()=>void;icon?:LucideIcon;disabled?:boolean;danger?:boolean}[];onOpenExternal?:()=>void}){
 const media=useLiveArtwork(rawMedia);
 const live=media.dataOrigin==='live';
 const hidden=isMediaPrivate(privacy,media.mediaType,live?privacyScope:'jav');
 const resPill=live?resolutionTag(media.technical.resolution):'';
 const durationClock=live?formatDurationClock(media.nativeData?.durationSeconds??0):'';
 const sizeLabel=live?formatFileSize(media.fileSizeBytes):'';
 const formatLabel=live&&media.technical.container&&media.technical.container!=='未提供'?media.technical.container:'';
 const liveBadge=live?'':(media.dataOrigin==='snapshot'?'只读快照':media.mediaType==='jav'?'JAV · 合成':media.technical.resolution.startsWith('3840')?'4K · 合成':'PREVIEW');
 const remainSec=live&&media.progress>0&&!media.watched&&media.nativeData?.durationSeconds?Math.max(0,media.nativeData.durationSeconds-(media.nativeData.progressSeconds||0)):0;
 const remainLabel=remainSec>=60?`剩 ${Math.ceil(remainSec/60)} 分钟`:remainSec>0?`剩 ${Math.ceil(remainSec)} 秒`:'';
 const [previewFrames,setPreviewFrames]=useState<string[]>([]),[previewIdx,setPreviewIdx]=useState(0),[scrubbing,setScrubbing]=useState(false);
 const hoverTimerRef=useRef<number|null>(null),cycleTimerRef=useRef<number|null>(null),hoverAbortRef=useRef<AbortController|null>(null);
 const stopPreview=()=>{
  if(hoverTimerRef.current!==null){window.clearTimeout(hoverTimerRef.current);hoverTimerRef.current=null;}
  if(cycleTimerRef.current!==null){window.clearInterval(cycleTimerRef.current);cycleTimerRef.current=null;}
  if(hoverAbortRef.current){hoverAbortRef.current.abort();hoverAbortRef.current=null;}
  setPreviewFrames([]);setPreviewIdx(0);setScrubbing(false);
 };
 useEffect(()=>stopPreview,[media.id,hidden,selectMode]);
 const startPreview=()=>{
  const mediaId=media.nativeData?.mediaId;
  if(!live||!mediaId||media.fileState==='missing'||hidden||selectMode)return;
  if(typeof document!=='undefined'&&(document.documentElement.dataset.reduced==='true'||document.documentElement.dataset.hoverPreview==='false'))return;
  if(hoverTimerRef.current!==null||hoverAbortRef.current||previewFrames.length)return;
  hoverTimerRef.current=window.setTimeout(()=>{
   hoverTimerRef.current=null;
   const controller=new AbortController();
   hoverAbortRef.current=controller;
   void fetchLiveHoverPreview(mediaId,controller.signal).then(frames=>{
    if(controller.signal.aborted||!frames.length)return;
    setPreviewFrames(frames);
    setPreviewIdx(0);
    if(frames.length>1){
     cycleTimerRef.current=window.setInterval(()=>{
      setPreviewIdx(idx=>(idx+1)%frames.length);
     },900);
    }
   }).catch(()=>{}).finally(()=>{
    if(hoverAbortRef.current===controller)hoverAbortRef.current=null;
   });
  },360);
 };
 const scrubPreview=(e:React.MouseEvent<HTMLDivElement>)=>{
  if(previewFrames.length<=1||hidden||selectMode)return;
  const rect=e.currentTarget.getBoundingClientRect();
  if(rect.width<=0)return;
  const pct=Math.max(0,Math.min(0.999,(e.clientX-rect.left)/rect.width));
  const nextIdx=Math.floor(pct*previewFrames.length);
  if(cycleTimerRef.current!==null){window.clearInterval(cycleTimerRef.current);cycleTimerRef.current=null;}
  if(!scrubbing)setScrubbing(true);
  if(nextIdx!==previewIdx)setPreviewIdx(nextIdx);
 };
 const activePreviewSrc=previewFrames.length>0?previewFrames[previewIdx%previewFrames.length]:'';
 const previewSec=previewFrames.length>1&&media.nativeData?.durationSeconds?Math.round(((previewIdx+0.5)/previewFrames.length)*media.nativeData.durationSeconds):0;
 const previewClock=previewSec>0?formatDurationClock(previewSec):'';
 return <article className={`media-card ${landscape?'landscape':''} ${selected?'selected':''} ${selectMode?'select-mode':''}`} data-media-id={media.id} onMouseDown={e=>{if(e.button===1&&!selectMode&&(!readOnly||live))e.preventDefault();}} onAuxClick={e=>{if(e.button===1&&!selectMode&&(!readOnly||live)){e.preventDefault();if(previewSec>0&&onPlayAt)onPlayAt(previewSec);else onPlay();}}} onContextMenu={e=>{
  if(selectMode)return;
  const base=[
   ...(!readOnly||live?[{label:live||readOnly?'播放':'模拟播放',icon:Play,onSelect:onPlay}]:[]),
   ...(live&&media.progress>0&&onPlayAt?[{label:'从头播放',icon:Play,onSelect:()=>onPlayAt(0)}]:[]),
   {label:'查看详情',icon:ArrowUpRight,onSelect:onOpen},
   ...(!readOnly||live?[
    {label:media.favorite?'取消收藏':'收藏',icon:Heart,onSelect:onFavorite},
    {label:'加入片单',icon:Plus,onSelect:onPlaylist},
   ]:[]),
  ];
  const baseLabels=new Set(base.map(i=>i.label));
  const extra=(moreItems??[]).filter(i=>!baseLabels.has(i.label)).map((item,idx)=>({...item,dividerBefore:idx===0}));
  openContextMenu(e,[...base,...extra]);
 }}>
  <div className="poster" onMouseEnter={startPreview} onMouseMove={scrubPreview} onMouseLeave={stopPreview}><button className="poster-link" onClick={e=>{if(selectMode&&onSelect)onSelect(e.shiftKey);else if(e.shiftKey&&previewSec>0&&onPlayAt)onPlayAt(previewSec);else onOpen();}} aria-label={hidden?'查看隐私作品':`查看 ${media.title}`}>
   {media.poster?<img src={landscape?media.landscape:media.poster} alt="" loading="lazy" decoding="async" className={hidden?'private-image':''}/>:isLiveArtPending(media)?<div className="no-poster is-loading" aria-hidden="true"/>:<div className="no-poster"><Film/><span>暂无封面</span></div>}
   {activePreviewSrc&&!hidden&&<img className="poster-preview-frame" src={activePreviewSrc} alt="" aria-hidden="true" decoding="async"/>}
   {previewFrames.length>1&&!hidden&&<div className={`poster-preview-bars ${scrubbing?'is-scrubbing':''}`} aria-hidden="true">{previewFrames.map((_,i)=><span key={i} className={i===previewIdx?'is-active':''}/>)}</div>}
   {liveBadge&&<div className="poster-type">{liveBadge}</div>}
   {live&&media.watched&&<span className="poster-watched" title="已看完"><Check size={11} strokeWidth={2.6}/>已看</span>}
   {!live&&<span className="poster-word">{hidden?'PRIVATE':media.originalTitle.split(' ').slice(0,2).join('\n')}</span>}
   {remainLabel&&<span className="poster-remaining">{remainLabel}</span>}
   {durationClock&&<span className="poster-duration">{durationClock}</span>}
  </button>{activePreviewSrc&&previewClock&&!hidden&&(onPlayAt?<button type="button" className="poster-scrub-clock" title={`从 ${previewClock} 空降播放`} onClick={e=>{e.stopPropagation();onPlayAt(previewSec);}}><Play size={10} fill="currentColor"/><span>{previewClock}</span></button>:<span className="poster-scrub-clock" aria-hidden="true">{previewClock}</span>)}{onSelect&&(!live||selectMode)&&<input className="card-select" type="checkbox" aria-label={`选择 ${hidden?'隐私作品':media.title}`} checked={selected} onClick={e=>{if(e.shiftKey){e.preventDefault();onSelect(true);}}} onChange={()=>onSelect(false)}/>}
  {(!readOnly||live)&&!selectMode&&<div className="card-tools"><Button aria-label={live||readOnly?'播放':'模拟播放'} onClick={onPlay}><Play size={15}/></Button><Button aria-label={media.favorite?'取消收藏':'收藏'} aria-pressed={media.favorite} onClick={onFavorite}><Heart size={15} fill={media.favorite?'currentColor':'none'}/></Button><Button aria-label="加入片单" onClick={onPlaylist}><Plus size={15}/></Button></div>}
  {media.progress>0&&<div className="watch-line"><i style={{width:`${media.progress}%`}}/></div>}</div>
  {live?<div className="card-footer-live">
   <div className="card-title-row">
    <button className="card-title" onClick={onOpen} title={hidden?'已隐藏作品':media.title}>{hidden?'已隐藏作品':media.mediaType==='jav'?(media.number||media.title):media.title}</button>
    {moreItems&&moreItems.length>0&&<MoreMenu compact label={`更多操作 ${media.title}`} items={moreItems}/>}
   </div>
   <div className="card-meta card-meta-live">
    <div className="card-meta-specs">
     {resPill&&<span className="card-res-pill">{resPill}</span>}
     <span>{[formatLabel,sizeLabel].filter(Boolean).join(' · ')||(media.duration?`${media.duration} 分钟`:'视频')}</span>
     {media.nativeData?.userRating!=null&&<span className="card-rating-pill" title={`我的评分 ${media.nativeData.userRating}/5`}><Star size={11} fill="currentColor"/>{media.nativeData.userRating}</span>}
    </div>
    {onOpenExternal&&<button type="button" className="card-external-btn" aria-label={`用系统播放器打开 ${media.title}`} title="用系统播放器打开" disabled={media.fileState==='missing'} onClick={event=>{event.stopPropagation();onOpenExternal();}}><ExternalLink size={14}/></button>}
   </div>
  </div>:<>
   <button className="card-title" onClick={onOpen}>{hidden?'已隐藏作品':media.mediaType==='jav'?(media.number||media.title):media.title}</button><div className="card-meta"><span>{hidden?'隐私模式':media.mediaType==='jav'?media.title:`${media.year||'年份未提供'} · ${media.genres[0]||'未分类'}`}</span><span>{media.rating!==null?<><Star size={11}/>{media.rating.toFixed(1)}</>:'未评分'}</span></div>
  </>}
  {media.mediaType==='jav'&&(!live||media.sourceRecords.length>0||media.parts.length>1)&&<div className="card-provenance">{media.parts.length} 段聚合 <span>·</span> {media.sourceRecords.length} 个{media.dataOrigin==='snapshot'?'资料来源':live?'来源':'合成来源'}</div>}
 </article>;
});
