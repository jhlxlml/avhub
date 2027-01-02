import {useState,type Dispatch,type SetStateAction} from 'react';
import {Plus,Play,ArrowUp,ArrowDown,Trash2,Undo2,Pencil,ChevronLeft,ChevronRight,ListVideo,Shuffle,SquarePen,ShieldCheck,List,Search,Check,ChevronUp,ChevronDown,X,Star,Film,ArrowUpRight,GripVertical,Download,Upload,Bookmark} from 'lucide-react';
import {Badge,Button,Empty,Modal,Notice,SectionTitle} from '../components/ui';
import {FloatingPagination} from '../components/FloatingPagination';
import {openContextMenu} from '../components/ContextMenu';
import {useLiveArtwork} from '../hooks/useLiveArtwork';
import {downloadPlaylistPoster} from '../lib/playlistPoster';
import {formatBytes,formatClock as formatDurationClock} from '../services/LiveCatalog';
import {matchesTextOrPinyin} from '../services/pinyin';
import {isMediaPrivate,type PrivacyScope} from '../services/privacy';
import type {Media} from '../types/catalog';
import type {MediaActions,SmartFilterPreset} from './Library';

const formatClock=(seconds:number)=>Number.isFinite(seconds)&&seconds>0?formatDurationClock(seconds):'';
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
function PlaylistRowArt({media,privateImage}:{media:Media;privateImage:boolean}){
 const resolved=useLiveArtwork(media);
 const src=resolved.poster||resolved.backdrop;
 return src?<img className={`row-art ${privateImage?'private-image':''}`} src={src} alt="" loading="lazy" decoding="async"/>:<span className="row-art"/>;
}
function LivePlaylistCoverImg({media,privateImage}:{media:Media;privateImage:boolean}){
 const resolved=useLiveArtwork(media);
 const src=resolved.landscape||resolved.poster||resolved.backdrop;
 return src?<img src={src} alt="" decoding="async" className={privateImage?'private-image':''}/>:<div className="pl-cover-placeholder"><Film size={36}/></div>;
}
function LivePlaylistCover({items,privacy,privacyScope='all',count}:{items:readonly Media[];privacy:boolean;privacyScope?:PrivacyScope;count:number}){
 const collage=items.length>=4?items.slice(0,4):[];
 const first=items[0];
 const resolvedFirst=useLiveArtwork(first);
 const ambientSrc=first&&!isMediaPrivate(privacy,first.mediaType,privacyScope)?(resolvedFirst?.landscape||resolvedFirst?.poster||resolvedFirst?.backdrop||''):'';
 return <>{ambientSrc&&<img className="pl-summary-ambient" src={ambientSrc} alt="" aria-hidden="true" decoding="async"/>}<div className={`pl-hero-cover ${collage.length?'is-collage':''}`}>{collage.length?<div className="pl-cover-collage">{collage.map(m=><LivePlaylistCoverImg key={m.id} media={m} privateImage={isMediaPrivate(privacy,m.mediaType,privacyScope)}/>)}</div>:first?<LivePlaylistCoverImg media={first} privateImage={isMediaPrivate(privacy,first.mediaType,privacyScope)}/>:<div className="pl-cover-placeholder"><Film size={36}/></div>}<span className="pl-cover-scrim" aria-hidden="true"/><span className="pl-cover-badge"><ListVideo size={13}/>{count}</span></div></>;
}
function LivePlaylistItemRow({media,index,total,selecting,checked,privateImage,draggable,dragging,dragOver,onDragStart,onDragOver,onDrop,onDragEnd,onToggle,onPlay,onPlayFromStart,onOpen,onMoveUp,onMoveDown,onMoveTop,onMoveBottom,onRemove}:{media:Media;index:number;total:number;selecting:boolean;checked:boolean;privateImage:boolean;draggable?:boolean;dragging?:boolean;dragOver?:boolean;onDragStart?:()=>void;onDragOver?:(e:React.DragEvent)=>void;onDrop?:()=>void;onDragEnd?:()=>void;onToggle:()=>void;onPlay:()=>void;onPlayFromStart?:()=>void;onOpen:()=>void;onMoveUp:()=>void;onMoveDown:()=>void;onMoveTop?:()=>void;onMoveBottom?:()=>void;onRemove:()=>void}){
 const resolved=useLiveArtwork(media);
 const src=resolved.landscape||resolved.poster||resolved.backdrop;
 const dur=formatClock(media.nativeData?.durationSeconds??0);
 const res=resolutionTag(media.technical.resolution);
 const prog=formatClock(media.nativeData?.progressSeconds??0);
 const offline=media.fileState==='missing';
 const strippedFile=media.filename.replace(/\.[^.]+$/,'').trim().toLowerCase();
 const showFilename=Boolean(media.filename)&&strippedFile!==media.title.trim().toLowerCase();
 const castPreview=!showFilename&&media.cast.length>0?media.cast.slice(0,3).map(a=>a.name).join(' / '):'';
 const progPct=media.watched?100:media.progress>0?Math.min(100,Math.max(4,media.progress)):0;
 return <li className={`pl-video-row ${offline?'is-offline':''} ${checked?'is-checked':''} ${dragging?'is-dragging':''} ${dragOver?'is-drag-over':''}`} draggable={draggable} onDragStart={onDragStart} onDragOver={onDragOver} onDrop={onDrop} onDragEnd={onDragEnd} onContextMenu={e=>{
  if(selecting)return;
  openContextMenu(e,[
   ...(!offline?[{label:'立即播放',icon:Play,onSelect:onPlay}]:[]),
   ...(!offline&&media.progress>0&&onPlayFromStart?[{label:'从头播放',icon:Play,onSelect:onPlayFromStart}]:[]),
   {label:'查看详情',icon:ArrowUpRight,onSelect:onOpen},
   ...(onMoveTop?[{label:'移至顶部',icon:ArrowUp,disabled:index===0,onSelect:onMoveTop,dividerBefore:true}]:[]),
   {label:'上移',icon:ChevronUp,disabled:index===0,onSelect:onMoveUp,dividerBefore:!onMoveTop},
   {label:'下移',icon:ChevronDown,disabled:index===total-1,onSelect:onMoveDown},
   ...(onMoveBottom?[{label:'移至末尾',icon:ArrowDown,disabled:index===total-1,onSelect:onMoveBottom}]:[]),
   {label:'从片单移除',icon:Trash2,danger:true,onSelect:onRemove,dividerBefore:true},
  ]);
 }}>
  {draggable&&<span className="pl-drag-handle" aria-hidden="true" title="拖动调整顺序"><GripVertical size={15}/></span>}
  {selecting&&<input type="checkbox" className="pl-pick" aria-label={`选择片单作品 ${privateImage?'隐私作品':media.title}`} checked={checked} onChange={onToggle}/>}
  <button type="button" className="pl-item-main" disabled={offline} onClick={selecting?onToggle:onPlay}>
   <span className="pl-index">{index+1}</span>
   <span className="pl-item-cover">
    {src?<img src={src} alt="" loading="lazy" decoding="async" className={privateImage?'private-image':''}/>:<span className="pl-cover-placeholder"><Film size={20}/></span>}
    {!offline&&!selecting&&<span className="pl-cover-play" aria-hidden="true"><Play size={18} fill="currentColor"/></span>}
    {dur&&<span className="pl-item-dur">{dur}</span>}
    {progPct>0&&<span className="pl-item-prog-track"><span className={`pl-item-prog ${media.watched?'is-watched':''}`} style={{width:`${progPct}%`}}/></span>}
   </span>
   <span className="pl-item-copy">
    <span className="pl-item-title">{privateImage?'隐私作品':media.title}</span>
    <span className="pl-item-meta">
     {offline?<span className="pl-offline-text">文件离线</span>:<>
      {res&&<span className="card-res-pill">{res}</span>}
      <span>{media.technical.container&&media.technical.container!=='未提供'?media.technical.container:'视频'}</span>
      {media.watched?<span className="pl-watched-pill">已看完</span>:prog?<span>· 看到 {prog}</span>:null}
      {media.nativeData?.userRating!=null&&<span className="card-rating-pill"><Star size={11} fill="currentColor"/>{media.nativeData.userRating}</span>}
     </>}
    </span>
    {showFilename?<span className="pl-item-filename" title={media.filename}>{privateImage?'文件名已隐藏':media.filename}</span>:castPreview?<span className="pl-item-filename">{privateImage?'演员已隐藏':castPreview}</span>:null}
   </span>
  </button>
  <div className="pl-item-actions">
   <button type="button" aria-label={`查看详情 ${media.title}`} title="查看详情" onClick={onOpen}><ArrowUpRight size={15}/></button>
   <button type="button" aria-label={`上移片单作品 ${index+1}`} title="上移" disabled={index===0} onClick={onMoveUp}><ChevronUp size={15}/></button>
   <button type="button" aria-label={`下移片单作品 ${index+1}`} title="下移" disabled={index===total-1} onClick={onMoveDown}><ChevronDown size={15}/></button>
   <button type="button" className="pl-remove-btn" aria-label={`从片单移除 ${media.title}`} title="从片单移除" onClick={onRemove}><X size={15}/></button>
  </div>
 </li>;
}

export type Playlist={id:string;name:string;ids:string[]};
export type LivePlaylistOps={create:(name:string)=>Promise<void>;rename:(id:number,name:string)=>Promise<void>;remove:(id:number)=>Promise<void>;removeItems:(id:number,mediaIds:number[])=>Promise<void>;reorder:(id:number,mediaIds:number[])=>Promise<void>;playQueue?:(items:Media[])=>void;exportList?:(id:number,name:string,format:'m3u8'|'json')=>Promise<void>;importList?:()=>Promise<void>;openBookmarks?:()=>void;onError?:(message:string)=>void};
export function Playlists({lists,setLists,selectedId,onSelect,items,actions,privacy,privacyScope='all',liveOps,smartPresets=[],onOpenSmartPreset}:{lists:Playlist[];setLists:Dispatch<SetStateAction<Playlist[]>>;selectedId:string;onSelect:(id:string)=>void;items:readonly Media[];actions:MediaActions;privacy:boolean;privacyScope?:PrivacyScope;liveOps?:LivePlaylistOps;smartPresets?:readonly SmartFilterPreset[];onOpenSmartPreset?:(preset:SmartFilterPreset)=>void}){
 const [dialog,setDialog]=useState(''),[name,setName]=useState(''),[createName,setCreateName]=useState(''),[editingName,setEditingName]=useState(false),[confirmDelete,setConfirmDelete]=useState(false),[selecting,setSelecting]=useState(false),[query,setQuery]=useState(''),[watchFilter,setWatchFilter]=useState<'all'|'unwatched'|'watched'>('all'),[page,setPage]=useState(1),[selection,setSelection]=useState<string[]>([]),[undo,setUndo]=useState<{list:Playlist;index:number}|null>(null),[dragId,setDragId]=useState<string|null>(null),[dragOverId,setDragOverId]=useState<string|null>(null);
 const selected=lists.find(list=>list.id===selectedId)??lists[0];
 const allSelectedMedia=selected?.ids.flatMap(id=>{const m=items.find(item=>item.id===id);return m?[m]:[];})??[];
 const filtered=allSelectedMedia.filter(media=>(watchFilter==='unwatched'?!media.watched:watchFilter==='watched'?media.watched:true)&&(!query||[media.title,media.filename,media.mediaType==='jav'?media.number:'',...media.cast.map(a=>a.name),...media.genres].some(value=>matchesTextOrPinyin(value,query))));
 const pages=Math.max(1,Math.ceil(filtered.length/48)),current=Math.min(page,pages),visible=filtered.slice((current-1)*48,current*48);
 const toMediaIds=(ids:string[])=>ids.flatMap(id=>{const m=items.find(item=>item.id===id);return m?.nativeData?.mediaId?[m.nativeData.mediaId]:[];});
 const update=(ids:string[])=>{if(!selected)return;if(liveOps){const removed=selected.ids.filter(id=>!ids.includes(id));const task=removed.length?liveOps.removeItems(Number(selected.id),toMediaIds(removed)):liveOps.reorder(Number(selected.id),toMediaIds(ids));void task.then(()=>setSelection([])).catch(err=>liveOps.onError?.(err instanceof Error?err.message:'片单更新失败'));return;}setUndo({list:structuredClone(selected),index:lists.indexOf(selected)});setLists(lists.map(list=>list.id===selected.id?{...list,ids}:list));setSelection([]);};

 if(liveOps){
  const playable=allSelectedMedia.filter(m=>m.fileState==='online');
  const unwatchedPlayable=playable.filter(m=>!m.watched);
  const watchedMedia=allSelectedMedia.filter(m=>m.watched);
  const watchedCount=watchedMedia.length;
  const watchedPct=allSelectedMedia.length?Math.round((watchedCount/allSelectedMedia.length)*100):0;
  const remainSeconds=allSelectedMedia.filter(m=>!m.watched).reduce((sum,m)=>sum+(m.nativeData?.durationSeconds??0),0);
  const totalSeconds=allSelectedMedia.reduce((sum,m)=>sum+(m.nativeData?.durationSeconds??0),0);
  const totalBytes=allSelectedMedia.reduce((sum,m)=>sum+(m.fileSizeBytes??0),0);
  const coverMedia=allSelectedMedia[0];
  const playQueueItems=(list:Media[],shuffle:boolean)=>{
   if(!list.length)return;
   const queue=shuffle?[...list].sort(()=>Math.random()-0.5):list;
   if(liveOps.playQueue)liveOps.playQueue(queue);
   else actions.play(queue[0]);
  };
  const playAll=(shuffle:boolean)=>playQueueItems(playable,shuffle);
  return <section className="pl-inline-page">
   <div className="pl-page-header">
    <nav className="pl-tab-strip" aria-label="播放列表">
     {lists.length?lists.map(list=><button type="button" key={list.id} className={list.id===selected?.id?'selected':''} aria-pressed={list.id===selected?.id} onClick={()=>{onSelect(list.id);setQuery('');setPage(1);setSelection([]);setSelecting(false);setEditingName(false);setConfirmDelete(false);}}><ListVideo size={14}/><span>{list.name}</span><small>{list.ids.length}</small></button>):<span className="pl-no-lists">还没有播放列表，右侧输入名称即可创建</span>}
    </nav>
    <form className="pl-create-form" onSubmit={event=>{event.preventDefault();const n=createName.trim();if(!n)return;void liveOps.create(n).then(()=>{setCreateName('');setQuery('');setPage(1);}).catch(err=>liveOps.onError?.(err instanceof Error?err.message:'创建片单失败'));}}>
     <input aria-label="播放列表名称" maxLength={80} placeholder="新建片单…" value={createName} onChange={e=>setCreateName(e.target.value)}/>
     <Button className="primary pl-create-btn" type="submit" disabled={!createName.trim()}><Plus size={15}/>新建片单</Button>
     {liveOps.importList&&<Button type="button" onClick={()=>{void liveOps.importList?.().catch(err=>liveOps.onError?.(err instanceof Error?err.message:'导入片单失败'));}}><Upload size={15}/>导入片单</Button>}
     {liveOps.openBookmarks&&<Button type="button" onClick={liveOps.openBookmarks}><Bookmark size={15}/>精彩书签</Button>}
    </form>
   </div>
   {smartPresets.length>0&&onOpenSmartPreset&&<div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap',marginBottom:12,padding:'8px 12px',borderRadius:12,background:'var(--surface-2,rgba(255,255,255,0.03))'}}>
    <span className="muted-inline" style={{fontSize:12.5,fontWeight:600}}>动态智能片单（自动更新）</span>
    {smartPresets.map(p=><Button key={p.id} type="button" onClick={()=>onOpenSmartPreset(p)}><Bookmark size={13}/>{p.name}</Button>)}
   </div>}
   {!selected?<Empty title="暂无片单">在上方输入名称创建片单，再从视频卡片加入作品。</Empty>:<div className="pl-workspace-grid">
    <aside className="pl-summary-card" aria-label="片单信息">
     <LivePlaylistCover items={allSelectedMedia} privacy={privacy} privacyScope={privacyScope} count={selected.ids.length}/>
     <div className="pl-summary-heading">
      {editingName?<form className="pl-inline-rename" onSubmit={e=>{e.preventDefault();const n=name.trim();if(!n)return;void liveOps.rename(Number(selected.id),n).then(()=>setEditingName(false)).catch(err=>liveOps.onError?.(err instanceof Error?err.message:'重命名失败'));}}>
       <input aria-label="片单名称" maxLength={80} autoFocus value={name} onChange={e=>setName(e.target.value)}/>
       <div className="actions"><Button className="primary" type="submit" disabled={!name.trim()}>保存</Button><Button type="button" onClick={()=>setEditingName(false)}>取消</Button></div>
       </form>:<><h3>{selected.name}</h3><small>{selected.ids.length} 个视频{allSelectedMedia.length>0?` · 已看 ${watchedCount}/${allSelectedMedia.length} (${watchedPct}%)`:''}{remainSeconds>0&&watchedCount>0&&watchedCount<allSelectedMedia.length?` · 剩余 ${(remainSeconds/3600).toFixed(1)} 小时`:''}{playable.length<selected.ids.length?` · ${playable.length} 个可播放`:''}{totalSeconds>0?` · ${formatClock(totalSeconds)}`:''}{totalBytes>0?` · ${formatBytes(totalBytes)}`:''}</small>{allSelectedMedia.length>0&&<div style={{height:5,borderRadius:999,background:'color-mix(in srgb,var(--text) 10%,transparent)',overflow:'hidden',marginTop:8}} aria-label={`片单观影进度 ${watchedPct}%`}><div style={{height:'100%',width:`${watchedPct}%`,borderRadius:999,background:'var(--accent)',transition:'width .25s ease'}}/></div>}</>}
      </div>
      <div className="pl-start-actions">
       <Button className="primary" disabled={!playable.length} onClick={()=>playAll(false)}><Play size={15}/>播放全部</Button>
       {unwatchedPlayable.length>0&&unwatchedPlayable.length<playable.length&&<Button onClick={()=>playQueueItems(unwatchedPlayable,false)}><Play size={15}/>连播未看 ({unwatchedPlayable.length})</Button>}
       <Button disabled={!playable.length} onClick={()=>playAll(true)}><Shuffle size={15}/>随机播放</Button>
     </div>
     {confirmDelete?<div className="pl-confirm-delete-row">
      <Button className="danger" onClick={()=>{void liveOps.remove(Number(selected.id)).then(()=>setConfirmDelete(false)).catch(err=>liveOps.onError?.(err instanceof Error?err.message:'删除片单失败'));}}>确认删除片单</Button>
      <Button onClick={()=>setConfirmDelete(false)}>取消</Button>
     </div>:<div className="pl-manage-grid">
      <Button aria-label="重命名片单" onClick={()=>{setName(selected.name);setEditingName(true);setConfirmDelete(false);}}><SquarePen size={14}/>重命名</Button>
      <Button className="danger-ghost" aria-label="删除片单" onClick={()=>setConfirmDelete(true)}><Trash2 size={14}/>删除列表</Button>
      {liveOps.exportList&&<>
       <Button disabled={!selected.ids.length} onClick={()=>{void liveOps.exportList?.(Number(selected.id),selected.name,'m3u8').catch(err=>liveOps.onError?.(err instanceof Error?err.message:'导出 M3U8 失败'));}}><Download size={14}/>导出 M3U8</Button>
       <Button disabled={!selected.ids.length} onClick={()=>{void liveOps.exportList?.(Number(selected.id),selected.name,'json').catch(err=>liveOps.onError?.(err instanceof Error?err.message:'导出 JSON 失败'));}}><Download size={14}/>导出 JSON</Button>
       <Button disabled={!allSelectedMedia.length} onClick={()=>{void downloadPlaylistPoster(selected.name,allSelectedMedia,privacy).catch(err=>liveOps.onError?.(err instanceof Error?err.message:'导出分享海报失败'));}}><Download size={14}/>分享海报</Button>
      </>}
     </div>}
    </aside>
    <section className="pl-videos-panel" aria-label="片单视频">
     <div className="pl-videos-toolbar">
      <div className="pl-toolbar-left">
       {(query||watchFilter!=='all')&&<span className="pl-order-label">{filtered.length} 项</span>}
       <div className="tabs pl-watch-tabs" role="group" aria-label="按观看状态筛选片单">
        {([['all','全部'],['unwatched','未看'],['watched','已看']] as const).map(([v,lbl])=><Button key={v} aria-pressed={watchFilter===v} onClick={()=>{setWatchFilter(v);setPage(1);setSelection([]);}}>{lbl}</Button>)}
       </div>
       {watchedCount>0&&<Button onClick={()=>{const remain=selected.ids.filter(id=>!watchedMedia.some(w=>w.id===id));update(remain);}}><Trash2 size={14}/>移出已看 ({watchedCount})</Button>}
       <Button className="pl-select-toggle" aria-pressed={selecting} disabled={!visible.length} onClick={()=>{setSelecting(v=>!v);setSelection([]);}}><Check size={14}/>{selecting?'结束多选':'多选视频'}</Button>
       {allSelectedMedia.length>1&&!query&&watchFilter==='all'&&<select aria-label="片单智能重排" defaultValue="" onChange={e=>{const mode=e.target.value;e.target.value='';if(!mode)return;const resRank=(m:Media)=>{const p=m.technical.resolution.split(/[×x]/i).map(Number);return p.length===2&&p.every(Number.isFinite)?Math.min(p[0],p[1]):0;};const sorted=[...allSelectedMedia];if(mode==='unwatched')sorted.sort((a,b)=>Number(a.watched)-Number(b.watched)||b.added-a.added);else if(mode==='resolution')sorted.sort((a,b)=>resRank(b)-resRank(a)||(b.fileSizeBytes??0)-(a.fileSizeBytes??0));else if(mode==='duration')sorted.sort((a,b)=>(b.nativeData?.durationSeconds??0)-(a.nativeData?.durationSeconds??0));else if(mode==='name')sorted.sort((a,b)=>a.title.localeCompare(b.title,'zh-CN'));else if(mode==='shuffle')sorted.sort(()=>Math.random()-0.5);update(sorted.map(m=>m.id));}}><option value="">智能重排…</option><option value="unwatched">未看优先</option><option value="resolution">按分辨率降序</option><option value="duration">按时长降序</option><option value="name">按名称 A→Z</option><option value="shuffle">随机打乱</option></select>}
      </div>
      <div className="pl-search-wrap"><Search size={15}/><input aria-label="片单搜索" placeholder="搜索此片单" value={query} onChange={e=>{setQuery(e.target.value);setPage(1);setSelection([]);}}/>{query&&<button type="button" className="search-clear-btn" aria-label="清空片单搜索" onClick={()=>{setQuery('');setPage(1);setSelection([]);}}><X size={12}/></button>}</div>
     </div>
     {selecting&&<div className="pl-bulk-row">
      <span>已选 {selection.length} 项</span>
      <Button onClick={()=>setSelection(visible.map(m=>m.id))}>选中本页</Button>
      <Button disabled={!selection.length} onClick={()=>setSelection([])}>清空选择</Button>
      {liveOps.playQueue&&<Button className="primary" disabled={!selection.length} onClick={()=>{const picked=playable.filter(m=>selection.includes(m.id));if(picked.length)liveOps.playQueue?.(picked);}}><Play size={14} fill="currentColor"/>连播所选（{selection.length}）</Button>}
      <Button className="danger" disabled={!selection.length} onClick={()=>update(selected.ids.filter(id=>!selection.includes(id)))}><X size={14}/>移除所选（{selection.length}）</Button>
     </div>}
     {filtered.length===0?<Empty title={query?'片单中没有匹配的作品':'片单等待你的第一部作品'}>从任意视频卡片或详情页点击“加入片单”。</Empty>:<ol className="pl-video-list">
      {visible.map(media=>{
       const idx=selected.ids.indexOf(media.id);
       const canDrag=!selecting&&!query&&selected.ids.length>1;
       return <LivePlaylistItemRow key={media.id} media={media} index={idx} total={selected.ids.length} selecting={selecting} checked={selection.includes(media.id)} privateImage={isMediaPrivate(privacy,media.mediaType,privacyScope)} draggable={canDrag} dragging={dragId===media.id} dragOver={dragOverId===media.id&&dragId!==media.id} onDragStart={()=>setDragId(media.id)} onDragOver={e=>{if(!canDrag||!dragId||dragId===media.id)return;e.preventDefault();setDragOverId(media.id);}} onDrop={()=>{if(!canDrag||!dragId||dragId===media.id)return;const from=selected.ids.indexOf(dragId),to=selected.ids.indexOf(media.id);setDragId(null);setDragOverId(null);if(from<0||to<0||from===to)return;const next=[...selected.ids];const [moved]=next.splice(from,1);next.splice(to,0,moved);update(next);}} onDragEnd={()=>{setDragId(null);setDragOverId(null);}} onToggle={()=>setSelection(prev=>prev.includes(media.id)?prev.filter(id=>id!==media.id):[...prev,media.id])} onPlay={()=>{const rest=playable.slice(Math.max(0,playable.findIndex(m=>m.id===media.id)));if(liveOps.playQueue&&rest.length)liveOps.playQueue(rest);else actions.play(media);}} onPlayFromStart={actions.playAt?()=>actions.playAt!(media,0):undefined} onOpen={()=>actions.open(media)} onMoveUp={()=>update(selected.ids.toSpliced(idx-1,2,selected.ids[idx],selected.ids[idx-1]))} onMoveDown={()=>update(selected.ids.toSpliced(idx,2,selected.ids[idx+1],selected.ids[idx]))} onMoveTop={idx>0?()=>update([media.id,...selected.ids.filter(id=>id!==media.id)]):undefined} onMoveBottom={idx<selected.ids.length-1?()=>update([...selected.ids.filter(id=>id!==media.id),media.id]):undefined} onRemove={()=>update(selected.ids.filter(id=>id!==media.id))}/>;
      })}
     </ol>}
     <FloatingPagination page={current} pages={pages} total={filtered.length} pageSize={48} visibleCount={visible.length} label="片单分页" prevLabel="上一页片单" nextLabel="下一页片单" onPageChange={p=>{setPage(p);window.scrollTo(0,0);}}/>
    </section>
   </div>}
  </section>;
 }

 return <><div className="actions"><Button className="primary" onClick={()=>{setName('');setDialog('create');}}><Plus size={15}/>新建片单</Button><Badge>PREVIEW · 会话片单</Badge></div><div className="tabs">{lists.map(list=><Button key={list.id} aria-pressed={list.id===selected?.id} onClick={()=>{onSelect(list.id);setQuery('');setPage(1);setSelection([]);}}>{list.name} · {list.ids.length}</Button>)}</div>
 {undo&&<Notice>片单更改可撤销。<Button onClick={()=>{setLists(previous=>previous.some(list=>list.id===undo.list.id)?previous.map(list=>list.id===undo.list.id?undo.list:list):previous.toSpliced(Math.min(undo.index,previous.length),0,undo.list));onSelect(undo.list.id);setUndo(null);}}><Undo2 size={14}/>撤销片单更改</Button></Notice>}
 {!selected?<Empty title="暂无片单">创建片单后，从作品卡片加入媒体。</Empty>:<><SectionTitle title={selected.name}><Button aria-label="重命名片单" onClick={()=>{setName(selected.name);setDialog('rename');}}><Pencil size={16}/></Button><Button aria-label="删除片单" onClick={()=>setDialog('delete')}><Trash2 size={16}/></Button>{selected.ids.length>0&&<Button onClick={()=>{const online=selected.ids.flatMap(id=>{const item=items.find(media=>media.id===id);return item?.fileState==='online'?[item]:[];});if(!online.length)return;actions.play(online[0]);}}><Play size={15}/>模拟播放片单</Button>}</SectionTitle>
 <div className="library-toolbar"><label className="search"><input aria-label="片单搜索" placeholder="搜索当前片单" value={query} onChange={event=>{setQuery(event.target.value);setPage(1);setSelection([]);}}/></label><Button disabled={!visible.length} onClick={()=>setSelection(selection.length?[]:visible.map(media=>media.id))}>{selection.length?'取消选择':'选择本页'}</Button><Button disabled={!selection.length} onClick={()=>update(selected.ids.filter(id=>!selection.includes(id)))}>移除所选（{selection.length}）</Button></div>
 {filtered.length===0?<Empty title={query?'片单中没有匹配的作品':'片单等待你的第一部作品'}>从任意卡片或详情页加入作品。</Empty>:visible.map(media=>{const index=selected.ids.indexOf(media.id);return <article className="work-row" key={media.id}><input type="checkbox" aria-label={`选择片单作品 ${privacy&&media.mediaType==='jav'?'隐私作品':media.title}`} checked={selection.includes(media.id)} onChange={()=>setSelection(previous=>previous.includes(media.id)?previous.filter(id=>id!==media.id):[...previous,media.id])}/><span className="ordinal">{String(index+1).padStart(2,'0')}</span><PlaylistRowArt media={media} privateImage={privacy&&media.mediaType==='jav'}/><div className="grow"><button className="text-button" onClick={()=>actions.open(media)}>{privacy&&media.mediaType==='jav'?'隐私作品':media.title}</button><p>{media.duration} 分钟</p></div><Button aria-label={`上移片单作品 ${index+1}`} disabled={index===0} onClick={()=>update(selected.ids.toSpliced(index-1,2,selected.ids[index],selected.ids[index-1]))}><ArrowUp size={16}/></Button><Button aria-label={`下移片单作品 ${index+1}`} disabled={index===selected.ids.length-1} onClick={()=>update(selected.ids.toSpliced(index,2,selected.ids[index+1],selected.ids[index]))}><ArrowDown size={16}/></Button><Button onClick={()=>update(selected.ids.filter(id=>id!==media.id))}>移除</Button></article>;})}
 <div className="pagination"><span>{filtered.length} 部作品</span><Button aria-label="上一页片单" disabled={current===1} onClick={()=>setPage(current-1)}><ChevronLeft size={16}/></Button><span>{current} / {pages}</span><Button aria-label="下一页片单" disabled={current===pages} onClick={()=>setPage(current+1)}><ChevronRight size={16}/></Button></div></>}
 {dialog&&<Modal title={dialog==='create'?'创建片单':dialog==='rename'?'重命名片单':'删除片单'} onClose={()=>setDialog('')}><Notice>仅更新独立预览会话；删除与移除可撤销，不删除媒体文件。</Notice>{dialog==='delete'?<><p>删除「{selected?.name}」及片单引用？</p><Button className="danger" onClick={()=>{if(selected){setUndo({list:structuredClone(selected),index:lists.indexOf(selected)});setLists(lists.filter(list=>list.id!==selected.id));}setDialog('');}}>确认删除片单</Button></>:<form className="stack" onSubmit={event=>{event.preventDefault();if(dialog==='create'){const id=crypto.randomUUID();setLists(previous=>[...previous,{id,name:name.trim(),ids:[]}]);onSelect(id);}else if(selected){setUndo({list:structuredClone(selected),index:lists.indexOf(selected)});setLists(lists.map(list=>list.id===selected.id?{...list,name:name.trim()}:list));}setDialog('');setQuery('');setPage(1);}}><label>{dialog==='create'?'创建片单':'片单名称'}<input required maxLength={60} value={name} onChange={event=>setName(event.target.value)}/></label><Button className="primary" type="submit" disabled={!name.trim()||lists.some(list=>list.name===name.trim()&&(dialog==='create'||list.id!==selected?.id))}>{dialog==='create'?'新建片单':'保存片单名称'}</Button></form>}</Modal>}
 </>;
}
