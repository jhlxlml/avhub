import {useCallback,useEffect,useState} from 'react';
import {ArrowUpRight,CheckSquare,Film,Play,Scissors,Search,Shuffle,Trash2,X} from 'lucide-react';
import {Badge,Button,Empty,Modal,Notice} from './ui';
import {deleteLiveBookmark,exportLiveClip,formatClock,listAllLiveBookmarks,loadLiveBookmarkThumb,mergeLiveActor,type LiveFacets,type LiveGlobalBookmark,type LiveMediaQuery} from '../services/LiveCatalog';
import type {Actor,Media} from '../types/catalog';

export function LiveGlobalBookmarksModal({revision,privacy,onOpenDetail,onPlayAt,onPlayQueue,onClose}:{revision:number;privacy:boolean;onOpenDetail:(mediaId:number)=>void;onPlayAt:(mediaId:number,position:number)=>Promise<void>;onPlayQueue?:(items:LiveGlobalBookmark[],shuffle?:boolean)=>Promise<void>;onClose:()=>void}){
 const [items,setItems]=useState<LiveGlobalBookmark[]>([]);
 const [thumbs,setThumbs]=useState<Record<number,string>>({});
 const [query,setQuery]=useState('');
 const [clipsOnly,setClipsOnly]=useState(false);
 const [activeTag,setActiveTag]=useState('');
 const [loading,setLoading]=useState(true);
 const [clipNotice,setClipNotice]=useState('');
 const [exportingId,setExportingId]=useState<number|null>(null);
 const [selectMode,setSelectMode]=useState(false);
 const [selectedIds,setSelectedIds]=useState<number[]>([]);
 const [batchBusy,setBatchBusy]=useState(false);

 useEffect(()=>{
  const controller=new AbortController();
  setLoading(true);
  void listAllLiveBookmarks(controller.signal).then(res=>{if(!controller.signal.aborted)setItems(res);}).catch(()=>{if(!controller.signal.aborted)setItems([]);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return ()=>controller.abort();
 },[revision]);

 const allTags=Array.from(new Set(items.map(b=>b.tag).filter(Boolean)));
 const clipCount=items.filter(b=>b.end_position!=null&&b.end_position>b.position).length;
 const q=query.trim().toLowerCase();
 const filtered=items.filter(b=>{
  if(clipsOnly&&!(b.end_position!=null&&b.end_position>b.position))return false;
  if(activeTag&&b.tag!==activeTag)return false;
  if(q&&!b.media_title.toLowerCase().includes(q)&&!b.label.toLowerCase().includes(q)&&!b.tag.toLowerCase().includes(q))return false;
  return true;
 });

 useEffect(()=>{
  if(privacy||!filtered.length)return;
  const pending=filtered.slice(0,60).filter(b=>!thumbs[b.id]&&b.thumb_url&&!b.missing);
  if(!pending.length)return;
  const controller=new AbortController();
  let cursor=0;
  const worker=async()=>{
   while(!controller.signal.aborted&&cursor<pending.length){
    const bm=pending[cursor++];
    const src=await loadLiveBookmarkThumb(bm.thumb_url,controller.signal).catch(()=>'');
    if(!controller.signal.aborted&&src)setThumbs(prev=>prev[bm.id]===src?prev:{...prev,[bm.id]:src});
   }
  };
  void Promise.all(Array.from({length:Math.min(3,pending.length)},()=>worker()));
  return ()=>controller.abort();
 },[filtered,privacy]);

 return <Modal title={`高光时刻影院 · 精彩书签与片段（${items.length}）`} onClose={onClose} wide>
  <div className="stack">
   <div className="actions" style={{justifyContent:'space-between'}}>
    <div className="inline-search-box" style={{flex:1,minWidth:'220px'}}>
     <Search size={14}/>
     <input aria-label="搜索书签" placeholder="按影片名、备注或场景标签筛选…（MPV 按 B 存点，Alt+B 标区间）" value={query} onChange={e=>setQuery(e.target.value)}/>
     {query&&<button type="button" className="search-clear-btn" aria-label="清空书签搜索" onClick={()=>setQuery('')}><X size={12}/></button>}
    </div>
    {onPlayQueue&&(()=>{const playable=(selectMode&&selectedIds.length?filtered.filter(b=>selectedIds.includes(b.id)):filtered).filter(b=>!b.missing);return playable.length>0?<><Button className="primary" onClick={()=>void onPlayQueue(playable,false)}><Play size={14} fill="currentColor"/>{selectMode&&selectedIds.length?`连播已选 (${playable.length})`:`高光串烧连播 (${playable.length})`}</Button>{playable.length>1&&<Button onClick={()=>void onPlayQueue(playable,true)}><Shuffle size={14}/>随机串烧</Button>}</>:null;})()}
    {filtered.length>0&&<Button className={selectMode?'primary':undefined} onClick={()=>{setSelectMode(v=>!v);setSelectedIds([]);}}><CheckSquare size={14}/>{selectMode?'退出多选':'多选'}</Button>}
    {selectMode&&selectedIds.length>0&&<Button className="danger" disabled={batchBusy} onClick={async()=>{
     setBatchBusy(true);
     try{
      const targets=items.filter(b=>selectedIds.includes(b.id));
      for(const bm of targets)await deleteLiveBookmark(bm.media_id,bm.id);
      setItems(prev=>prev.filter(b=>!selectedIds.includes(b.id)));
      setSelectedIds([]);
      setClipNotice(`已删除 ${targets.length} 条书签。`);
     }catch(err){setClipNotice(err instanceof Error?err.message:'批量删除书签失败');}
     finally{setBatchBusy(false);}
    }}><Trash2 size={14}/>删除所选 ({selectedIds.length})</Button>}
   </div>
   {(clipCount>0||allTags.length>0)&&<div className="insights-chip-list" role="group" aria-label="高光片段筛选">
    <button type="button" className="insights-chip" aria-pressed={!clipsOnly&&!activeTag} onClick={()=>{setClipsOnly(false);setActiveTag('');}}><span>全部 ({items.length})</span></button>
    {clipCount>0&&<button type="button" className="insights-chip" aria-pressed={clipsOnly} onClick={()=>setClipsOnly(v=>!v)}><span>仅区间片段 ({clipCount})</span></button>}
    {allTags.map(t=><button key={t} type="button" className="insights-chip" aria-pressed={activeTag===t} onClick={()=>setActiveTag(prev=>prev===t?'':t)}><span>#{t}</span></button>)}
   </div>}
   {clipNotice&&<Notice tone={clipNotice.includes('失败')?'error':'info'}>{clipNotice}</Notice>}
   {loading?<p className="tab-context">正在加载高光书签…</p>:!filtered.length?<Empty title={items.length?'没有匹配的片段':'暂无高光书签'}>在详情页添加片段，或在 MPV 播放窗口按 B 存书签、按 Alt+B 标记起止高光区间。</Empty>:<div className="global-bookmark-grid">
    {filtered.map(bm=>{
     const thumb=!privacy?thumbs[bm.id]:'';
     const isClip=bm.end_position!=null&&bm.end_position>bm.position;
     const checked=selectedIds.includes(bm.id);
     const clipEnd=isClip?bm.end_position!:(bm.duration>0?Math.min(bm.duration,bm.position+20):bm.position+20);
     return <article className={`global-bookmark-card ${checked?'is-checked':''}`} key={bm.id} style={checked?{outline:'2px solid var(--accent)'}:undefined}>
      <button type="button" className="bookmark-card-play" disabled={!selectMode&&bm.missing} title={selectMode?'点击勾选/取消':isClip?`播放区间 ${formatClock(bm.position)} → ${formatClock(bm.end_position!)}`:`从 ${formatClock(bm.position)} 开始播放`} onClick={()=>{if(selectMode){setSelectedIds(prev=>checked?prev.filter(x=>x!==bm.id):[...prev,bm.id]);}else void onPlayAt(bm.media_id,bm.position);}}>
       <div className="bookmark-thumb">
        {thumb?<img src={thumb} alt={bm.label||bm.media_title} decoding="async" loading="lazy"/>:<div className="bookmark-thumb-fallback">{privacy?<span>PRIVATE</span>:<Film size={20}/>}</div>}
        <span className="bookmark-thumb-play" aria-hidden="true"><Play size={16} fill="currentColor"/></span>
        <span className="bookmark-thumb-clock">{isClip?`${formatClock(bm.position)} → ${formatClock(bm.end_position!)}`:formatClock(bm.position)}</span>
       </div>
      </button>
      <div className="global-bookmark-info">
       <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:'6px'}}>
        <button type="button" className="text-button global-bookmark-title" onClick={()=>onOpenDetail(bm.media_id)}>{privacy?'已隐藏影片':bm.media_title}</button>
        {!bm.missing&&!privacy&&clipEnd>bm.position+0.5&&<button type="button" className="text-button" disabled={exportingId===bm.id} title={isClip?'无损流拷贝导出该区间短片 (-c copy)':'从该书签起无损截取 20 秒短片 (-c copy)'} aria-label="无损导出该区间片段" style={{display:'inline-flex',alignItems:'center',gap:'3px',fontSize:'11.5px',flexShrink:0}} onClick={async()=>{setExportingId(bm.id);setClipNotice('');try{const res=await exportLiveClip(bm.media_id,bm.position,clipEnd,`${bm.media_title.replace(/[\\/:*?"<>|]/g,'_').slice(0,40)}_${Math.floor(bm.position)}s-${Math.floor(clipEnd)}s`);if(!res.cancelled&&typeof res.path==='string')setClipNotice(`已无损导出短片至 ${res.path}`);}catch(err){setClipNotice(err instanceof Error?err.message:'无损导出片段失败');}finally{setExportingId(null);}}}><Scissors size={12}/>{exportingId===bm.id?'导出中…':isClip?'无损剪辑':'截 20s'}</button>}
       </div>
       <small>{bm.tag?`#${bm.tag} · `:''}{bm.label||`时间点 ${formatClock(bm.position)}`}</small>
      </div>
     </article>;
    })}
   </div>}
  </div>
 </Modal>;
}

export function LiveActorMergeModal({actor,actors,onMerged,onClose,notify}:{actor:Actor;actors:readonly Actor[];onMerged:(aliases:string[])=>void;onClose:()=>void;notify:(msg:string)=>void}){
 const [sourceId,setSourceId]=useState('');
 const [busy,setBusy]=useState(false);
 const targetId=actor.id.startsWith('live:actor:')?Number(actor.id.slice('live:actor:'.length)):0;
 const others=actors.filter(a=>a.id!==actor.id&&a.id.startsWith('live:actor:'));
 return <Modal title={`合并重复演员到「${actor.name}」`} onClose={onClose}>
  <div className="stack">
   <Notice>将所选重复演员的全部作品与别名安全合并到「{actor.name}」名下，并删除被合并的重复条目；不会修改任何本地视频文件。</Notice>
   <label>选择要合并进来的重复演员
    <select aria-label="选择重复演员" value={sourceId} onChange={e=>setSourceId(e.target.value)}>
     <option value="">请选择重复演员…</option>
     {others.map(a=><option key={a.id} value={a.id.slice('live:actor:'.length)}>{a.name}{a.aliases.length?`（${a.aliases.slice(0,2).join(' / ')}）`:''}</option>)}
    </select>
   </label>
   <div className="dialog-actions">
    <Button type="button" disabled={busy} onClick={onClose}>取消</Button>
    <Button type="button" className="primary" disabled={busy||!sourceId||targetId<=0} onClick={async()=>{
     const sid=Number(sourceId);if(!Number.isSafeInteger(sid)||sid<=0)return;
     setBusy(true);
     try{
      const res=await mergeLiveActor(targetId,sid);
      const mergedAliases=Array.isArray(res.aliases)?res.aliases.filter((x):x is string=>typeof x==='string'):actor.aliases;
      onMerged(mergedAliases);
      onClose();
      notify(`已将重复演员合并到「${actor.name}」。`);
     }catch(err){notify(err instanceof Error?err.message:'合并演员失败');}
     finally{setBusy(false);}
    }}>{busy?'合并中…':'确认合并'}</Button>
   </div>
  </div>
 </Modal>;
}

export function LiveCatalogHubModal({facets,onSelect,onClose}:{facets:LiveFacets;onSelect:(kind:'maker'|'series'|'label',value:string)=>void;onClose:()=>void}){
 const [tab,setTab]=useState<'maker'|'series'|'label'>('maker');
 const [query,setQuery]=useState('');
 const list=tab==='maker'?facets.makers:tab==='series'?facets.series:facets.labels;
 const q=query.trim().toLowerCase();
 const visible=q?list.filter(item=>item.toLowerCase().includes(q)):list;
 return <Modal title="片商 / 系列 / 厂牌探索" onClose={onClose}>
  <div className="hub-modal">
   <div className="hub-segmented" role="tablist" aria-label="探索维度">
    <button type="button" role="tab" aria-selected={tab==='maker'} className={`hub-seg-btn ${tab==='maker'?'is-active':''}`} onClick={()=>setTab('maker')}>片商 ({facets.makers.length})</button>
    <button type="button" role="tab" aria-selected={tab==='series'} className={`hub-seg-btn ${tab==='series'?'is-active':''}`} onClick={()=>setTab('series')}>系列 ({facets.series.length})</button>
    <button type="button" role="tab" aria-selected={tab==='label'} className={`hub-seg-btn ${tab==='label'?'is-active':''}`} onClick={()=>setTab('label')}>厂牌 ({facets.labels.length})</button>
   </div>
   <div className="inline-search-box" style={{width:'100%',minHeight:38}}>
    <Search size={14}/>
    <input autoFocus aria-label="筛选专题" placeholder="输入名称快速筛选…" value={query} onChange={e=>setQuery(e.target.value)}/>
    {query&&<button type="button" className="search-clear-btn" aria-label="清空筛选" onClick={()=>setQuery('')}><X size={12}/></button>}
   </div>
   {!visible.length?<Empty title="暂无可探索条目">刮削并绑定作品元数据后，此处会自动聚合片商、系列与厂牌。</Empty>:<div className="hub-chips" style={{maxHeight:'340px',overflowY:'auto',alignContent:'flex-start'}}>
    {visible.map(name=><button key={name} type="button" className="hub-chip" onClick={()=>{onSelect(tab,name);onClose();}}>{name}</button>)}
   </div>}
  </div>
 </Modal>;
}

export function LiveRandomPickerModal({items,liveQuery,privacy,onOpen,onPlay,onClose}:{items:readonly Media[];liveQuery?:(params:LiveMediaQuery,signal:AbortSignal)=>Promise<{items:Media[];total:number;page:number;pages:number}>;privacy:boolean;onOpen:(m:Media)=>void;onPlay:(m:Media)=>void;onClose:()=>void}){
 const [scope,setScope]=useState<'all'|'unwatched'|'4k'|'favorite'>('unwatched');
 const [pool,setPool]=useState<Media[]>([]);
 const [picked,setPicked]=useState<Media|null>(null);
 const [loading,setLoading]=useState(false);

 const pickFrom=useCallback((list:readonly Media[],excludeId?:string)=>{
  const usable=list.filter(m=>m.fileState!=='missing');
  if(!usable.length)return null;
  const others=excludeId&&usable.length>1?usable.filter(m=>m.id!==excludeId):usable;
  return others[Math.floor(Math.random()*others.length)]??usable[0];
 },[]);

 useEffect(()=>{
  const controller=new AbortController();
  if(!liveQuery){
   const filtered=items.filter(m=>m.fileState!=='missing'&&(scope==='unwatched'?!m.watched:scope==='4k'?/(4K|8K|2160|3840|4320|7680)/i.test(m.technical.resolution):scope==='favorite'?m.favorite:true));
   setPool(filtered);
   setPicked(pickFrom(filtered));
   return;
  }
  setLoading(true);
  const q:LiveMediaQuery={page:1,page_size:120,sort:'added',...(scope==='unwatched'?{watch_status:'unwatched'}:scope==='4k'?{resolution:'4K'}:scope==='favorite'?{favorite:true}:{})};
  void liveQuery(q,controller.signal).then(res=>{
   if(controller.signal.aborted)return;
   setPool(res.items);
   setPicked(pickFrom(res.items));
  }).catch(()=>{if(!controller.signal.aborted){setPool([]);setPicked(null);}}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return ()=>controller.abort();
 },[scope,liveQuery,items,pickFrom]);

 useEffect(()=>{
  const onKey=(e:KeyboardEvent)=>{
   if(e.target instanceof HTMLInputElement||e.target instanceof HTMLTextAreaElement)return;
   if(e.key===' '||e.key.toLowerCase()==='r'){
    if(pool.length>1){e.preventDefault();setPicked(cur=>pickFrom(pool,cur?.id));}
   }else if(e.key==='Enter'&&picked){
    e.preventDefault();onClose();onPlay(picked);
   }
  };
  window.addEventListener('keydown',onKey);
  return ()=>window.removeEventListener('keydown',onKey);
 },[pool,picked,pickFrom,onClose,onPlay]);

 const hidden=Boolean(picked&&privacy&&picked.mediaType==='jav');
 return <Modal title="今晚看什么 · 随机抽片" onClose={onClose} wide>
  <div className="hub-modal">
   <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:'10px',flexWrap:'wrap'}}>
    <div className="hub-segmented" role="tablist" aria-label="抽片范围">
     {([['unwatched','未看优先'],['all','全部影片'],['4k','4K 高清'],['favorite','我的收藏']] as const).map(([id,label])=><button key={id} type="button" role="tab" aria-selected={scope===id} className={`hub-seg-btn ${scope===id?'is-active':''}`} onClick={()=>setScope(id)}>{label}</button>)}
    </div>
    <span className="muted-inline" style={{fontSize:'12px'}}>按 <kbd>Space</kbd> / <kbd>R</kbd> 换一部 · <kbd>Enter</kbd> 播放</span>
   </div>
   {loading?<div className="skeleton" style={{height:'200px'}} aria-label="正在抽选影片"/>:!picked?<Empty title="当前范围暂无可抽选影片">切换上方筛选条件再试一次。</Empty>:<div className="random-picker-card hub-section-card" style={{padding:'14px'}}>
    <div className="random-picker-thumb">{picked.landscape||picked.poster?<img src={picked.landscape||picked.poster} alt="" className={hidden?'private-image':''}/>:<div className="no-poster"><Film size={28}/></div>}</div>
    <div className="random-picker-info">
     <h3>{hidden?'隐私作品':picked.mediaType==='jav'&&picked.number?`${picked.number} · ${picked.title}`:picked.title}</h3>
     <div className="actions">
      {picked.technical.resolution&&picked.technical.resolution!=='未提供'&&<Badge>{picked.technical.resolution}</Badge>}
      {picked.duration>0&&<Badge>{picked.duration} 分钟</Badge>}
      {picked.year>0&&<Badge>{picked.year}</Badge>}
      {picked.watched&&<Badge tone="green">已看</Badge>}
     </div>
     {picked.overview&&!hidden&&<p className="random-picker-overview">{picked.overview}</p>}
     {picked.genres.length>0&&!hidden&&<div className="actions">{picked.genres.slice(0,5).map(g=><Badge key={g}>{g}</Badge>)}</div>}
     <div className="actions" style={{marginTop:'auto',paddingTop:'10px'}}>
      <Button className="primary" onClick={()=>{onClose();onPlay(picked);}}><Play size={15} fill="currentColor"/>立即播放</Button>
      <Button onClick={()=>{onClose();onOpen(picked);}}><ArrowUpRight size={15}/>查看详情</Button>
      <Button disabled={pool.length<=1} onClick={()=>setPicked(cur=>pickFrom(pool,cur?.id))}><Shuffle size={15}/>换一部</Button>
     </div>
    </div>
   </div>}
  </div>
 </Modal>;
}
