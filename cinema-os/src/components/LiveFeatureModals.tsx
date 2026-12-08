import {useEffect,useState} from 'react';
import {Film,Play,Search,X} from 'lucide-react';
import {Badge,Button,Empty,Modal,Notice} from './ui';
import {listAllLiveBookmarks,loadLiveBookmarkThumb,mergeLiveActor,type LiveFacets,type LiveGlobalBookmark} from '../services/LiveCatalog';
import type {Actor} from '../types/catalog';

function formatClock(sec:number){
 const t=Math.max(0,Math.floor(sec)),h=Math.floor(t/3600),min=Math.floor((t%3600)/60),s=t%60;
 return h>0?`${h}:${String(min).padStart(2,'0')}:${String(s).padStart(2,'0')}`:`${String(min).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
}

export function LiveGlobalBookmarksModal({revision,privacy,onOpenDetail,onPlayAt,onClose}:{revision:number;privacy:boolean;onOpenDetail:(mediaId:number)=>void;onPlayAt:(mediaId:number,position:number)=>Promise<void>;onClose:()=>void}){
 const [items,setItems]=useState<LiveGlobalBookmark[]>([]);
 const [thumbs,setThumbs]=useState<Record<number,string>>({});
 const [query,setQuery]=useState('');
 const [loading,setLoading]=useState(true);

 useEffect(()=>{
  const controller=new AbortController();
  setLoading(true);
  void listAllLiveBookmarks(controller.signal).then(res=>{if(!controller.signal.aborted)setItems(res);}).catch(()=>{if(!controller.signal.aborted)setItems([]);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return ()=>controller.abort();
 },[revision]);

 const q=query.trim().toLowerCase();
 const filtered=q?items.filter(b=>b.media_title.toLowerCase().includes(q)||b.label.toLowerCase().includes(q)):items;

 useEffect(()=>{
  if(privacy||!filtered.length)return;
  const pending=filtered.slice(0,24).filter(b=>!thumbs[b.id]&&b.thumb_url&&!b.missing);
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

 return <Modal title={`跨片精彩书签（${items.length}）`} onClose={onClose}>
  <div className="stack">
   <div className="inline-search-box" style={{width:'100%'}}>
    <Search size={14}/>
    <input aria-label="搜索书签" placeholder="按影片名或书签备注筛选…（MPV 播放窗口按 B 键可随时保存）" value={query} onChange={e=>setQuery(e.target.value)}/>
    {query&&<button type="button" className="search-clear-btn" aria-label="清空书签搜索" onClick={()=>setQuery('')}><X size={12}/></button>}
   </div>
   {loading?<p className="tab-context">正在加载书签…</p>:!filtered.length?<Empty title={items.length?'没有匹配的书签':'暂无精彩书签'}>在任意作品详情页添加书签，或在 MPV 播放窗口按 B 键保存当前时间点。</Empty>:<div className="global-bookmark-grid">
    {filtered.map(bm=>{
     const thumb=!privacy?thumbs[bm.id]:'';
     return <article className="global-bookmark-card" key={bm.id}>
      <button type="button" className="bookmark-card-play" disabled={bm.missing} title={`从 ${formatClock(bm.position)} 开始播放`} onClick={()=>void onPlayAt(bm.media_id,bm.position)}>
       <div className="bookmark-thumb">
        {thumb?<img src={thumb} alt={bm.label||bm.media_title} decoding="async" loading="lazy"/>:<div className="bookmark-thumb-fallback">{privacy?<span>PRIVATE</span>:<Film size={20}/>}</div>}
        <span className="bookmark-thumb-play" aria-hidden="true"><Play size={16} fill="currentColor"/></span>
        <span className="bookmark-thumb-clock">{formatClock(bm.position)}</span>
       </div>
      </button>
      <div className="global-bookmark-info">
       <button type="button" className="text-button global-bookmark-title" onClick={()=>onOpenDetail(bm.media_id)}>{privacy?'已隐藏影片':bm.media_title}</button>
       <small>{bm.label||`时间点 ${formatClock(bm.position)}`}</small>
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
  <div className="stack">
   <div className="tabs">
    <Button aria-pressed={tab==='maker'} onClick={()=>setTab('maker')}>片商 ({facets.makers.length})</Button>
    <Button aria-pressed={tab==='series'} onClick={()=>setTab('series')}>系列 ({facets.series.length})</Button>
    <Button aria-pressed={tab==='label'} onClick={()=>setTab('label')}>厂牌 ({facets.labels.length})</Button>
   </div>
   <div className="inline-search-box" style={{width:'100%'}}>
    <Search size={14}/>
    <input aria-label="筛选专题" placeholder="输入名称快速筛选…" value={query} onChange={e=>setQuery(e.target.value)}/>
    {query&&<button type="button" className="search-clear-btn" aria-label="清空筛选" onClick={()=>setQuery('')}><X size={12}/></button>}
   </div>
   {!visible.length?<Empty title="暂无可探索条目">刮削并绑定作品元数据后，此处会自动聚合片商、系列与厂牌。</Empty>:<div className="insights-chip-list" style={{maxHeight:'340px',overflowY:'auto'}}>
    {visible.map(name=><button key={name} type="button" className="insights-chip" onClick={()=>{onSelect(tab,name);onClose();}}><span>{name}</span></button>)}
   </div>}
  </div>
 </Modal>;
}
