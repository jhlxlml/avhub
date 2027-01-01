import {useEffect,useMemo,useState} from 'react';
import {ArrowUpRight,Bookmark,CheckSquare,Play,RefreshCw,Scissors,Search,Square,Trash2,X} from 'lucide-react';
import {Badge,Button,Empty,Modal} from './ui';
import {deleteLiveBookmark,exportLiveClip,formatBytes,formatClock,listAllLiveBookmarks,loadLiveBookmarkThumb,type LiveGlobalBookmark} from '../services/LiveCatalog';

export function BookmarksWallModal({
 privacy,
 onPlayAt,
 onPlayReel,
 onOpenDetail,
 onNotify,
 onClose,
}:{
 privacy:boolean;
 onPlayAt:(mediaId:number,seconds:number)=>void;
 onPlayReel:(items:LiveGlobalBookmark[])=>Promise<void>;
 onOpenDetail:(mediaId:number)=>void;
 onNotify?:(msg:string)=>void;
 onClose:()=>void;
}){
 const [items,setItems]=useState<LiveGlobalBookmark[]>([]);
 const [thumbs,setThumbs]=useState<Record<number,string>>({});
 const [loading,setLoading]=useState(true);
 const [query,setQuery]=useState('');
 const [tagFilter,setTagFilter]=useState('');
 const [selected,setSelected]=useState<number[]>([]);
 const [busy,setBusy]=useState(false);
 const [clippingId,setClippingId]=useState<number|null>(null);
 const [tick,setTick]=useState(0);

 useEffect(()=>{
  const ctrl=new AbortController();
  setLoading(true);
  void listAllLiveBookmarks(ctrl.signal).then(res=>{
   if(!ctrl.signal.aborted){
    setItems(res);
    setSelected(prev=>prev.filter(id=>res.some(b=>b.id===id)));
   }
  }).catch(()=>{
   if(!ctrl.signal.aborted)setItems([]);
  }).finally(()=>{
   if(!ctrl.signal.aborted)setLoading(false);
  });
  return ()=>ctrl.abort();
 },[tick]);

 const tags=useMemo(()=>{
  const counts=new Map<string,number>();
  items.forEach(b=>{const t=b.tag.trim();if(t)counts.set(t,(counts.get(t)??0)+1);});
  return Array.from(counts.entries()).sort((a,b)=>b[1]-a[1]).slice(0,16);
 },[items]);

 const filtered=useMemo(()=>{
  const q=query.trim().toLowerCase();
  return items.filter(b=>{
   if(tagFilter&&b.tag.trim()!==tagFilter)return false;
   if(!q)return true;
   return b.media_title.toLowerCase().includes(q)||b.label.toLowerCase().includes(q)||b.tag.toLowerCase().includes(q)||formatClock(b.position).includes(q);
  });
 },[items,query,tagFilter]);

 useEffect(()=>{
  if(privacy||!filtered.length)return;
  const pending=filtered.slice(0,48).filter(b=>b.thumb_url&&!thumbs[b.id]);
  if(!pending.length)return;
  const ctrl=new AbortController();
  let cursor=0;
  const worker=async()=>{
   while(!ctrl.signal.aborted&&cursor<pending.length){
    const bm=pending[cursor++];
    const src=await loadLiveBookmarkThumb(bm.thumb_url,ctrl.signal).catch(()=>'');
    if(!ctrl.signal.aborted&&src)setThumbs(prev=>prev[bm.id]===src?prev:{...prev,[bm.id]:src});
   }
  };
  void Promise.all(Array.from({length:Math.min(4,pending.length)},()=>worker()));
  return ()=>ctrl.abort();
 },[filtered,privacy]);

 const togglePick=(id:number)=>setSelected(prev=>prev.includes(id)?prev.filter(x=>x!==id):[...prev,id]);
 const onlineFiltered=filtered.filter(b=>!b.missing);
 const selectedItems=items.filter(b=>selected.includes(b.id)&&!b.missing);

 const handlePlayReel=async(list:LiveGlobalBookmark[])=>{
  const playable=list.filter(b=>!b.missing);
  if(!playable.length||busy)return;
  setBusy(true);
  try{
   await onPlayReel(playable);
   onClose();
  }finally{
   setBusy(false);
  }
 };

 const handleDelete=async(bm:LiveGlobalBookmark)=>{
  try{
   await deleteLiveBookmark(bm.media_id,bm.id);
   setItems(prev=>prev.filter(x=>x.id!==bm.id));
   setSelected(prev=>prev.filter(id=>id!==bm.id));
  }catch{}
 };

 const handleExportClip=async(bm:LiveGlobalBookmark)=>{
  if(bm.missing||clippingId!==null)return;
  const start=Math.max(0,bm.position);
  const end=bm.end_position&&bm.end_position>start?bm.end_position:start+30;
  setClippingId(bm.id);
  try{
   const stem=(bm.media_title||`clip_${bm.media_id}`).replace(/[\\/:*?"<>|]+/g,'_').slice(0,64);
   const res=await exportLiveClip(bm.media_id,start,end,`${stem}_${Math.floor(start)}s-${Math.floor(end)}s`,'mp4');
   if(!res.cancelled)onNotify?.(`无损片段已导出（${formatBytes(Number(res.bytes??0))||'原画流拷贝'}）：${String(res.path??'')}`);
  }catch(err){
   onNotify?.(err instanceof Error?err.message:'无损导出片段失败');
  }finally{
   setClippingId(null);
  }
 };

 return <Modal wide title="高光书签墙 · 跨片检索与无损串烧" onClose={onClose}>
  <div className="hub-modal">
   <div className="hub-form-bar" style={{alignItems:'center'}}>
    <div className="inline-search-box" style={{flex:'1 1 240px',minHeight:38}}>
     <Search size={15}/>
     <input autoFocus aria-label="搜索全库书签" placeholder="搜索片名、书签备注、标签或时间点…" value={query} onChange={e=>setQuery(e.target.value)}/>
     {query&&<button type="button" className="search-clear-btn" aria-label="清空搜索" onClick={()=>setQuery('')}><X size={13}/></button>}
    </div>
    <Button disabled={loading} onClick={()=>setTick(v=>v+1)}><RefreshCw size={14} className={loading?'icon-spin':''}/>刷新</Button>
    {onlineFiltered.length>0&&<Button onClick={()=>{
     const ids=onlineFiltered.map(b=>b.id);
     const allPicked=ids.every(id=>selected.includes(id));
     setSelected(allPicked?selected.filter(id=>!ids.includes(id)):Array.from(new Set([...selected,...ids])));
    }}>{onlineFiltered.every(b=>selected.includes(b.id))?'取消全选':'全选当前'}</Button>}
    <Button className="primary" disabled={busy||(selectedItems.length===0&&onlineFiltered.length===0)} onClick={()=>void handlePlayReel(selectedItems.length?selectedItems:onlineFiltered.slice(0,30))}>
     <Play size={14} fill="currentColor"/>
     {selectedItems.length?`串烧连播已选 (${selectedItems.length})`:`串烧连播全部 (${Math.min(30,onlineFiltered.length)})`}
    </Button>
   </div>

   {tags.length>0&&<div className="hub-chips" role="group" aria-label="按标签筛选书签">
    <button type="button" className={`hub-chip ${!tagFilter?'is-active':''}`} onClick={()=>setTagFilter('')}>全部 ({items.length})</button>
    {tags.map(([tag,cnt])=><button key={tag} type="button" className={`hub-chip ${tagFilter===tag?'is-active':''}`} onClick={()=>setTagFilter(tagFilter===tag?'':tag)}>#{tag} ({cnt})</button>)}
   </div>}

   {loading&&!items.length?<div className="skeleton"/>:!filtered.length?<Empty title={items.length?'没有匹配的书签':'暂无精彩书签'}>{items.length?'换个关键词或标签试试。':'在 MPV 播放时按 B / N 键，或在作品详情页与台词搜片中添加精彩书签。'}</Empty>:<>
    <div className="hub-row-sub" style={{marginTop:0}}>
     共 <strong>{filtered.length}</strong> 个书签{selectedItems.length>0?` · 已勾选 ${selectedItems.length} 个（支持跨多部影片无损串烧连播）`:' · 点击卡片缩略图或「空降」直跳该秒'}
    </div>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(250px,1fr))',gap:12,maxHeight:450,overflowY:'auto',paddingRight:4}}>
     {filtered.map(bm=>{
      const picked=selected.includes(bm.id);
      const thumb=!privacy?thumbs[bm.id]:'';
      return <article key={bm.id} className="hub-section-card" style={{padding:10,display:'flex',flexDirection:'column',gap:8,border:picked?'1.5px solid var(--accent)':undefined,opacity:bm.missing?0.6:1}}>
       <div style={{position:'relative',aspectRatio:'16 / 9',borderRadius:8,overflow:'hidden',background:'color-mix(in srgb, var(--bg) 60%, var(--surface))'}}>
        <button type="button" disabled={bm.missing} style={{width:'100%',height:'100%',padding:0,border:0,background:'none',cursor:bm.missing?'not-allowed':'pointer',display:'block'}} title={bm.missing?'文件离线':`点击从 ${formatClock(bm.position)} 起播`} onClick={()=>{onClose();onPlayAt(bm.media_id,bm.position);}}>
         {thumb?<img src={thumb} alt="" style={{width:'100%',height:'100%',objectFit:'cover',display:'block'}}/>:<div style={{width:'100%',height:'100%',display:'flex',alignItems:'center',justifyContent:'center',color:'var(--muted)'}}><Bookmark size={22}/></div>}
         <span style={{position:'absolute',left:6,bottom:6,padding:'2px 7px',borderRadius:6,background:'rgba(10,12,16,.78)',color:'#fff',fontSize:11,fontWeight:700,fontVariantNumeric:'tabular-nums'}}>
          {formatClock(bm.position)}{bm.end_position&&bm.end_position>bm.position?` → ${formatClock(bm.end_position)} · ${Math.round(bm.end_position-bm.position)}s`:''}
         </span>
        </button>
        {!bm.missing&&<button type="button" aria-label={picked?'取消勾选书签':'勾选加入串烧'} onClick={()=>togglePick(bm.id)} style={{position:'absolute',top:6,right:6,width:26,height:26,borderRadius:7,border:0,background:picked?'var(--accent)':'rgba(10,12,16,.72)',color:picked?'var(--accent-ink)':'#fff',display:'inline-flex',alignItems:'center',justifyContent:'center',cursor:'pointer'}}>
         {picked?<CheckSquare size={14}/>:<Square size={14}/>}
        </button>}
       </div>
       <div style={{minWidth:0,flex:1}}>
        <div style={{display:'flex',alignItems:'center',gap:6,marginBottom:3}}>
         <strong style={{fontSize:13,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',flex:1}} title={privacy?'已隐藏':bm.label||bm.media_title}>{privacy?'隐私书签':bm.label||`精彩时刻 ${formatClock(bm.position)}`}</strong>
         {bm.tag&&<Badge tone="green">{bm.tag}</Badge>}
        </div>
        <div className="hub-row-sub" style={{marginTop:0,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}} title={privacy?'已隐藏影片':bm.media_title}>{privacy?'已隐藏影片':bm.media_title}</div>
       </div>
       <div className="actions" style={{gap:6}}>
        <Button className="primary" disabled={bm.missing} style={{flex:1,minHeight:30,padding:'4px 8px',fontSize:12}} onClick={()=>{onClose();onPlayAt(bm.media_id,bm.position);}}><Play size={12} fill="currentColor"/>空降</Button>
        {!bm.missing&&<Button disabled={clippingId!==null} style={{minHeight:30,padding:'4px 8px'}} title="无损流拷贝导出此片段 (-c copy)" onClick={()=>void handleExportClip(bm)}><Scissors size={13}/></Button>}
        <Button style={{minHeight:30,padding:'4px 8px'}} title="查看作品详情" onClick={()=>{onClose();onOpenDetail(bm.media_id);}}><ArrowUpRight size={13}/></Button>
        <Button style={{minHeight:30,padding:'4px 8px'}} title="删除书签" onClick={()=>void handleDelete(bm)}><Trash2 size={13}/></Button>
       </div>
      </article>;
     })}
    </div>
   </>}
  </div>
 </Modal>;
}
