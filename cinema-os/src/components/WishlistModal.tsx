import {useEffect,useMemo,useState} from 'react';
import {ArrowUpRight,CheckCircle2,Heart,Plus,Radar,RefreshCw,Search,Trash2,X} from 'lucide-react';
import {Badge,Button,Empty,Modal,Notice} from './ui';
import {addLiveWishlist,deleteLiveWishlist,listLiveWishlist,type LiveWishlistItem} from '../services/LiveCatalog';
import type {Media} from '../types/catalog';
import type {Candidate,Snapshot} from '../../engine/contracts.mjs';

const normCode=(s:string)=>s.replace(/[^A-Za-z0-9]+/g,'').toUpperCase();

export function WishlistModal({
 initialQuery='',
 initialTab='wishlist',
 localItems,
 privacy,
 onOpenDetail,
 onScrapeQuery,
 onClose,
 notify,
}:{
 initialQuery?:string;
 initialTab?:'wishlist'|'radar';
 localItems:readonly Media[];
 privacy:boolean;
 onOpenDetail:(mediaId:number)=>void;
 onScrapeQuery:(query:string,mediaType:'movie'|'jav')=>void;
 onClose:()=>void;
 notify:(msg:string)=>void;
}){
 const [tab,setTab]=useState<'wishlist'|'radar'>(initialQuery?'radar':initialTab);
 const [items,setItems]=useState<LiveWishlistItem[]>([]);
 const [loading,setLoading]=useState(true);
 const [filter,setFilter]=useState<'all'|'wanted'|'acquired'>('all');
 const [quickInput,setQuickInput]=useState('');
 const [quickNote,setQuickNote]=useState('');
 const [busy,setBusy]=useState(false);

 // Online Radar state
 const [radarQuery,setRadarQuery]=useState(initialQuery);
 const [radarType,setRadarType]=useState<'jav'|'movie'>(/^[A-Za-z]{2,6}-?\d{2,5}$/i.test(initialQuery.trim())||/[\u3040-\u30ff]/.test(initialQuery)?'jav':'jav');
 const [radarBusy,setRadarBusy]=useState(false);
 const [radarError,setRadarError]=useState('');
 const [radarCandidates,setRadarCandidates]=useState<Candidate[]>([]);
 const [radarTaskId,setRadarTaskId]=useState('');

 const localLookup=useMemo(()=>{
  const codes=new Map<string,number>();
  const titles=new Map<string,number>();
  for(const m of localItems){
   const mid=m.nativeData?.mediaId;
   if(!mid)continue;
   if(m.mediaType==='jav'&&m.number){
    const c=normCode(m.number);
    if(c.length>=4)codes.set(c,mid);
   }
   const nc=normCode(m.filename);
   if(nc.length>=5&&!codes.has(nc))codes.set(nc,mid);
   const tl=m.title.trim().toLowerCase();
   if(tl.length>=3)titles.set(tl,mid);
  }
  return {codes,titles};
 },[localItems]);

 const refreshWishlist=async()=>{
  setLoading(true);
  try{setItems(await listLiveWishlist());}
  catch{setItems([]);}
  finally{setLoading(false);}
 };

 useEffect(()=>{void refreshWishlist();},[]);

 const runRadarSearch=async(qRaw?:string)=>{
  const q=(qRaw??radarQuery).trim();
  if(!q)return;
  if(!window.cinemaScraper){setRadarError('联网刮削引擎未就绪');return;}
  setRadarBusy(true);setRadarError('');setRadarCandidates([]);
  try{
   const provider=radarType==='jav'?'auto':'tmdb';
   await window.cinemaScraper.command({op:'search',provider,query:q,mediaType:radarType});
   const snap=await window.cinemaScraper.command({op:'snapshot'}) as Snapshot;
   const latest=snap.tasks.find(t=>t.query.trim().toLowerCase()===q.toLowerCase())??snap.tasks[0];
   if(latest){
    setRadarTaskId(latest.id);
    setRadarCandidates(latest.candidates??[]);
   }
  }catch(err){
   setRadarError(err instanceof Error?err.message:'联网检索失败');
  }finally{setRadarBusy(false);}
 };

 useEffect(()=>{
  if(!radarTaskId||!window.cinemaScraper)return;
  let alive=true;
  const timer=window.setInterval(async()=>{
   try{
    const snap=await window.cinemaScraper!.command({op:'snapshot'}) as Snapshot;
    const task=snap.tasks.find(t=>t.id===radarTaskId);
    if(!alive||!task)return;
    setRadarCandidates(task.candidates??[]);
    if(!['queued','searching','downloading'].includes(task.state)){
     setRadarBusy(false);
     window.clearInterval(timer);
    }
   }catch{}
  },900);
  return ()=>{alive=false;window.clearInterval(timer);};
 },[radarTaskId]);

 useEffect(()=>{
  if(initialQuery.trim())void runRadarSearch(initialQuery);
 },[initialQuery]);

 const visibleWishlist=items.filter(it=>filter==='all'?true:it.status===filter);
 const wantedCount=items.filter(it=>it.status==='wanted').length;
 const acquiredCount=items.filter(it=>it.status==='acquired').length;

 return <Modal wide title="联网想看清单 & 新作雷达" onClose={onClose}>
  <div className="stack" style={{gap:12}}>
   <div className="tabs" role="tablist">
    <Button role="tab" aria-selected={tab==='wishlist'} className={tab==='wishlist'?'primary':undefined} onClick={()=>setTab('wishlist')}><Heart size={14}/>想看清单 ({wantedCount}{acquiredCount?` · 已入库 ${acquiredCount}`:''})</Button>
    <Button role="tab" aria-selected={tab==='radar'} className={tab==='radar'?'primary':undefined} onClick={()=>setTab('radar')}><Radar size={14}/>联网新作雷达</Button>
   </div>

   {tab==='wishlist'&&<>
    <form style={{display:'flex',gap:8,flexWrap:'wrap'}} onSubmit={async e=>{
     e.preventDefault();
     const raw=quickInput.trim();
     if(!raw||busy)return;
     setBusy(true);
     try{
      const isCode=/^[A-Za-z]{2,6}-?\d{2,5}$/i.test(raw);
      await addLiveWishlist({title:raw,number:isCode?raw.toUpperCase():'',media_type:isCode?'jav':'movie',note:quickNote.trim()});
      setQuickInput('');setQuickNote('');
      await refreshWishlist();
      notify(`已将「${raw}」加入想看清单`);
     }catch(err){notify(err instanceof Error?err.message:'加入想看清单失败');}
     finally{setBusy(false);}
    }}>
     <input aria-label="输入番号或片名加入想看" placeholder="输入番号（如 SSIS-001）或想看的片名…" value={quickInput} onChange={e=>setQuickInput(e.target.value)} style={{flex:2,minWidth:200}}/>
     <input aria-label="想看备注" placeholder="备注（可选，如画质要求/来源）" value={quickNote} onChange={e=>setQuickNote(e.target.value)} style={{flex:1,minWidth:150}}/>
     <Button className="primary" type="submit" disabled={busy||!quickInput.trim()}><Plus size={14}/>加入想看</Button>
    </form>
    <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap'}}>
     <div className="actions">
      {([['all',`全部 (${items.length})`],['wanted',`待入库 (${wantedCount})`],['acquired',`已入库 (${acquiredCount})`]] as const).map(([k,lbl])=><Button key={k} className={filter===k?'primary':undefined} onClick={()=>setFilter(k)}>{lbl}</Button>)}
     </div>
     <Button onClick={()=>void refreshWishlist()}><RefreshCw size={13}/>核销本地库</Button>
    </div>
    {loading?<div className="skeleton"/>:!visibleWishlist.length?<Empty title="想看清单为空">可在上方手动输入番号/片名，或切到「联网新作雷达」搜索未入库作品一键收藏；本地下载入库后将自动核销。</Empty>:<div className="stack" style={{gap:8,maxHeight:400,overflowY:'auto'}}>
     {visibleWishlist.map(item=><div key={item.id} style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,padding:'10px 12px',borderRadius:12,background:'var(--surface-2,rgba(255,255,255,0.04))'}}>
      <div style={{minWidth:0,flex:1}}>
       <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
        <Badge tone={item.status==='acquired'?'green':'amber'}>{item.status==='acquired'?<><CheckCircle2 size={11}/> 已入库</>:'待入库'}</Badge>
        {item.number&&<Badge>{item.number}</Badge>}
        <strong style={{fontSize:13.5,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',maxWidth:360}}>{privacy&&item.media_type==='jav'?'已隐藏作品':item.title}</strong>
       </div>
       <div style={{fontSize:12,opacity:0.75,marginTop:4}}>
        {[item.release_date||item.year||'',item.actors.slice(0,3).join(' / '),item.source_provider?`来源 ${item.source_provider.toUpperCase()}`:'',item.note?`备注：${item.note}`:''].filter(Boolean).join(' · ')||'等待入库自动核销'}
       </div>
      </div>
      <div className="actions" style={{flexShrink:0}}>
       {item.matched_media_id?<Button className="primary" onClick={()=>{onClose();onOpenDetail(item.matched_media_id!);}}><ArrowUpRight size={14}/>打开影片</Button>:<Button onClick={()=>{onClose();onScrapeQuery(item.number||item.title,item.media_type==='jav'?'jav':'movie');}}>查详情</Button>}
       <Button className="danger" title="移出想看清单" onClick={async()=>{try{await deleteLiveWishlist(item.id);setItems(prev=>prev.filter(x=>x.id!==item.id));}catch{}}}><Trash2 size={14}/></Button>
      </div>
     </div>)}
    </div>}
   </>}

   {tab==='radar'&&<>
    <form style={{display:'flex',gap:8,flexWrap:'wrap'}} onSubmit={e=>{e.preventDefault();void runRadarSearch();}}>
     <select aria-label="检索类型" value={radarType} onChange={e=>setRadarType(e.target.value as 'jav'|'movie')}>
      <option value="jav">JAV / 番号 / 演员</option>
      <option value="movie">电影 / 剧集 (TMDB)</option>
     </select>
     <input autoFocus aria-label="联网搜索新作或未入库作品" placeholder="输入演员名、番号或电影名，联网比对本地片库…" value={radarQuery} onChange={e=>setRadarQuery(e.target.value)} style={{flex:1,minWidth:220}}/>
     <Button className="primary" type="submit" disabled={radarBusy||!radarQuery.trim()}><Search size={14}/>{radarBusy?'联网检索中…':'雷达扫描'}</Button>
    </form>
    {radarError&&<Notice tone="error">{radarError}</Notice>}
    {!radarCandidates.length?<Empty title={radarBusy?'正在联网拉取多源候选…':'输入演员名、番号或片名开始雷达扫描'}>自动比对本地片库，高亮标注「已入库」与「未入库」，缺片一键加入想看清单。</Empty>:<div className="stack" style={{gap:8,maxHeight:400,overflowY:'auto'}}>
     {radarCandidates.map(cand=>{
      const f=cand.fields??{};
      const cNum=String(f.normalizedNumber||f.number||'').trim();
      const cTitle=String(f.localizedTitle||f.title||cNum||'未命名').trim();
      const cCode=normCode(cNum);
      const localId=(cCode.length>=4?localLookup.codes.get(cCode):undefined)??localLookup.titles.get(cTitle.toLowerCase());
      const inWish=items.some(w=>(cCode.length>=4&&normCode(w.number)===cCode)||w.title.toLowerCase()===cTitle.toLowerCase());
      const cActors=Array.isArray(f.cast)?f.cast.map(a=>typeof a==='string'?a:a&&typeof a==='object'&&typeof (a as {name?:unknown}).name==='string'?(a as {name:string}).name:'').filter(Boolean):[];
      return <div key={cand.id} style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,padding:'10px 12px',borderRadius:12,background:'var(--surface-2,rgba(255,255,255,0.04))'}}>
       <div style={{minWidth:0,flex:1}}>
        <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
         {localId?<Badge tone="green">库中已有</Badge>:<Badge tone="amber">未入库</Badge>}
         {cNum&&<Badge>{cNum}</Badge>}
         <Badge>{cand.provider.toUpperCase()}</Badge>
         <strong style={{fontSize:13.5,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',maxWidth:360}}>{privacy&&radarType==='jav'?'已隐藏作品':cTitle}</strong>
        </div>
        <div style={{fontSize:12,opacity:0.75,marginTop:4}}>
         {[typeof f.releaseDate==='string'?f.releaseDate:'',cActors.slice(0,3).join(' / ')].filter(Boolean).join(' · ')||'联网检索结果'}
        </div>
       </div>
       <div className="actions" style={{flexShrink:0}}>
        {localId?<Button onClick={()=>{onClose();onOpenDetail(localId);}}><ArrowUpRight size={14}/>打开本地片</Button>:inWish?<Badge tone="green">已在想看</Badge>:<Button className="primary" onClick={async()=>{
         try{
          await addLiveWishlist({
           title:cTitle,
           number:cNum,
           media_type:radarType,
           release_date:typeof f.releaseDate==='string'?f.releaseDate:'',
           actors:cActors,
           overview:typeof f.localizedOverview==='string'?f.localizedOverview:typeof f.overview==='string'?f.overview:'',
           source_provider:cand.provider,
           source_url:typeof f.sourceURL==='string'?f.sourceURL:'',
          });
          await refreshWishlist();
          notify(`已将「${cNum||cTitle}」加入想看清单`);
         }catch(err){notify(err instanceof Error?err.message:'加入想看失败');}
        }}><Plus size={14}/>加入想看</Button>}
       </div>
      </div>;
     })}
    </div>}
   </>}
  </div>
 </Modal>;
}
