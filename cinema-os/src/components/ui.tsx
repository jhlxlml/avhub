import {useEffect,useId,useRef,useState,type ReactNode,type ButtonHTMLAttributes} from 'react';
import {X,ArrowUpRight,Film,Heart,Play,Plus,Star,Ellipsis,type LucideIcon} from 'lucide-react';
import {useLiveArtwork} from '../hooks/useLiveArtwork';
import type {Media} from '../types/catalog';
export function Button({children,className='',title,...props}:ButtonHTMLAttributes<HTMLButtonElement>){return <button className={`button ${className}`} title={title??props['aria-label']} {...props}>{children}</button>;}
export function MoreMenu({label='更多操作',items}:{label?:string;items:{label:string;onSelect:()=>void;icon?:LucideIcon;disabled?:boolean;danger?:boolean}[]}){
 const id=useId(),popover=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),[open,setOpen]=useState(false);
 return <><button ref={trigger} className="button more-trigger" title={label} aria-label={label} aria-controls={id} aria-expanded={open} onClick={event=>{
  const menu=popover.current!,rect=event.currentTarget.getBoundingClientRect();
  menu.style.left=`${Math.max(12,Math.min(rect.right-220,innerWidth-232))}px`;
  menu.style.top=`${Math.max(12,Math.min(rect.bottom+8,innerHeight-Math.min(items.length*43+16,320)-12))}px`;
  menu.togglePopover();
  if(menu.matches(':popover-open'))menu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
 }}><Ellipsis size={18}/><span>更多</span></button><div id={id} ref={popover} popover="auto" role="group" aria-label={label} className="more-popover" onToggle={event=>setOpen(event.currentTarget.matches(':popover-open'))}>{items.map(({label,onSelect,icon:Icon,disabled,danger})=><button key={label} className={danger?'danger':''} disabled={disabled} onClick={()=>{popover.current!.hidePopover();trigger.current?.focus();onSelect();}}>{Icon&&<Icon size={16}/>}<span>{label}</span></button>)}</div></>;
}
export function Badge({children,tone=''}:{children:ReactNode;tone?:string}){return <span className={`badge ${tone}`}>{children}</span>;}
export function SectionTitle({title,children}:{title:string;children?:ReactNode}){return <div className="section-heading"><div><h2>{title}</h2></div><div className="actions">{children}</div></div>;}
export function Empty({title='没有符合条件的媒体',children}:{title?:string;children?:ReactNode}){return <div className="empty"><Film size={32}/><h3>{title}</h3><p>{children||'试试调整搜索或筛选条件。'}</p></div>;}
export function Notice({children,tone=''}:{children:ReactNode;tone?:string}){return <div className={`notice ${tone}`} role={tone==='error'?'alert':'status'}>{children}</div>;}
export function Modal({title,children,onClose,wide=false}:{title:string;children:ReactNode;onClose:()=>void;wide?:boolean}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const previous=document.activeElement;const dialog=ref.current!;dialog.showModal();return()=>{dialog.close();if(previous instanceof HTMLElement)previous.focus();};},[]);
 return <dialog className={wide?'modal wide':'modal'} ref={ref} aria-label={title} onCancel={e=>{e.preventDefault();onClose();}} onClick={e=>{if(e.target===e.currentTarget){const r=e.currentTarget.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)onClose();}}}><header><div><h2>{title}</h2></div><Button aria-label="关闭对话框" onClick={onClose}><X size={18}/></Button></header><div className="modal-body">{children}</div></dialog>;
}
export function MediaCard({media:rawMedia,privacy,onOpen,onFavorite,onPlay,onPlaylist,selected,onSelect,landscape=false,readOnly=false}:{media:Media;privacy:boolean;onOpen:()=>void;onFavorite:()=>void;onPlay:()=>void;onPlaylist:()=>void;selected?:boolean;onSelect?:()=>void;landscape?:boolean;readOnly?:boolean}){
 const media=useLiveArtwork(rawMedia);
 const hidden=privacy&&media.mediaType==='jav';
 const live=media.dataOrigin==='live';
 const liveBadge=(()=>{
  if(!live)return media.dataOrigin==='snapshot'?'只读快照':media.mediaType==='jav'?'JAV · 合成':media.technical.resolution.startsWith('3840')?'4K · 合成':'PREVIEW';
  const parts=media.technical.resolution.split('×').map(s=>Number(s.trim()));
  const shortEdge=parts.length===2&&parts.every(Number.isFinite)?Math.min(parts[0],parts[1]):0;
  const q=shortEdge>=2160?'4K':shortEdge>=1440?'2K':shortEdge>=1080?'1080p':shortEdge>=720?'720p':media.technical.container;
  return `${media.watched?'已看 · ':''}${q||'视频'}`;
 })();
 return <article className={`media-card ${landscape?'landscape':''} ${selected?'selected':''}`} data-media-id={media.id}>
  <div className="poster"><button className="poster-link" onClick={onOpen} aria-label={hidden?'查看隐私作品':`查看 ${media.title}`}>
   {media.poster?<img src={landscape?media.landscape:media.poster} alt="" loading="lazy" decoding="async" className={hidden?'private-image':''}/>:<div className="no-poster"><Film/><span>暂无封面</span></div>}
   <div className="poster-type">{liveBadge}</div>{!live&&<span className="poster-word">{hidden?'PRIVATE':media.originalTitle.split(' ').slice(0,2).join('\n')}</span>}<span className="poster-arrow"><ArrowUpRight size={20}/></span>
  </button>{onSelect&&<input className="card-select" type="checkbox" aria-label={`选择 ${hidden?'隐私作品':media.title}`} checked={selected} onChange={onSelect}/>}
  {(!readOnly||live)&&<div className="card-tools"><Button aria-label={live||readOnly?'原生播放':'模拟播放'} onClick={onPlay}><Play size={15}/></Button><Button aria-label={media.favorite?'取消收藏':'收藏'} aria-pressed={media.favorite} onClick={onFavorite}><Heart size={15} fill={media.favorite?'currentColor':'none'}/></Button><Button aria-label="加入片单" onClick={onPlaylist}><Plus size={15}/></Button></div>}
  {media.progress>0&&<div className="watch-line"><i style={{width:`${media.progress}%`}}/></div>}</div>
  <button className="card-title" onClick={onOpen}>{hidden?'已隐藏作品':media.mediaType==='jav'?(media.number||media.title):media.title}</button><div className="card-meta"><span>{hidden?'隐私模式':media.mediaType==='jav'?media.title:live?`${media.duration?`${media.duration} 分钟`:media.technical.container}${media.nativeData?.episode!=null?' · 第 '+media.nativeData.episode+' 集':''}`:`${media.year||'年份未提供'} · ${media.genres[0]||'未分类'}`}</span><span>{media.nativeData?.userRating!=null?<>我的 {media.nativeData.userRating}/5</>:media.rating!==null?<><Star size={11}/>{media.rating.toFixed(1)}</>:live&&media.watched?'已看完':'未评分'}</span></div>{media.mediaType==='jav'&&(!live||media.sourceRecords.length>0||media.parts.length>1)&&<div className="card-provenance">{media.parts.length} 段聚合 <span>·</span> {media.sourceRecords.length} 个{media.dataOrigin==='snapshot'?'资料来源':live?'来源':'合成来源'}</div>}
 </article>;
}
