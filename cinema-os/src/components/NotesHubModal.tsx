import {useEffect,useMemo,useState} from 'react';
import {ArrowUpRight,Calendar,Check,Download,FileText,Pencil,Play,RefreshCw,Search,Star,X} from 'lucide-react';
import {Badge,Button,Empty,Modal} from './ui';
import {fetchLiveJournalByDate,fetchLiveLibraryStats,setLiveUserNote,type LiveJournalDay,type LiveMediaQuery} from '../services/LiveCatalog';
import type {Media} from '../types/catalog';

export function NotesHubModal({
 privacy,
 queryMedia,
 onPlay,
 onOpenDetail,
 onOpenMediaId,
 onSaved,
 onNotify,
 onClose,
}:{
 privacy:boolean;
 queryMedia:(params:LiveMediaQuery,signal:AbortSignal)=>Promise<{items:Media[];total:number;page:number;pages:number}>;
 onPlay:(m:Media)=>void;
 onOpenDetail:(m:Media)=>void;
 onOpenMediaId?:(mediaId:number)=>void;
 onSaved:()=>void;
 onNotify:(msg:string)=>void;
 onClose:()=>void;
}){
 const [items,setItems]=useState<Media[]>([]);
 const [loading,setLoading]=useState(true);
 const [query,setQuery]=useState('');
 const [editingId,setEditingId]=useState<number|null>(null);
 const [draft,setDraft]=useState('');
 const [saving,setSaving]=useState(false);
 const [tick,setTick]=useState(0);
 const [heatmapOpen,setHeatmapOpen]=useState(true);
 const [heatmapCells,setHeatmapCells]=useState<{date:string;count:number}[]>([]);
 const [journalDate,setJournalDate]=useState('');
 const [journalDay,setJournalDay]=useState<LiveJournalDay|null>(null);
 const [journalLoading,setJournalLoading]=useState(false);

 useEffect(()=>{
  const ctrl=new AbortController();
  void fetchLiveLibraryStats(ctrl.signal).then(res=>{
   if(!ctrl.signal.aborted&&Array.isArray(res.yearly_heatmap)){
    setHeatmapCells(res.yearly_heatmap.slice(-182));
   }
  }).catch(()=>{});
  return ()=>ctrl.abort();
 },[tick]);

 useEffect(()=>{
  if(!journalDate){setJournalDay(null);return;}
  const ctrl=new AbortController();
  setJournalLoading(true);
  void fetchLiveJournalByDate(journalDate,ctrl.signal).then(res=>{
   if(!ctrl.signal.aborted)setJournalDay(res);
  }).catch(()=>{
   if(!ctrl.signal.aborted)setJournalDay(null);
  }).finally(()=>{
   if(!ctrl.signal.aborted)setJournalLoading(false);
  });
  return ()=>ctrl.abort();
 },[journalDate]);

 const heatmapStats=useMemo(()=>{
  const activeDays=heatmapCells.filter(c=>c.count>0).length;
  const totalCount=heatmapCells.reduce((s,c)=>s+c.count,0);
  let streak=0;
  for(let i=heatmapCells.length-1;i>=0;i--){
   if(heatmapCells[i].count>0)streak++;
   else if(i<heatmapCells.length-1)break;
  }
  const maxVal=Math.max(1,...heatmapCells.map(c=>c.count));
  return {activeDays,totalCount,streak,maxVal};
 },[heatmapCells]);

 useEffect(()=>{
  const ctrl=new AbortController();
  setLoading(true);
  void queryMedia({has_note:'yes',page:1,page_size:120,sort:'recent'},ctrl.signal).then(res=>{
   if(!ctrl.signal.aborted)setItems(res.items.filter(m=>Boolean(m.nativeData?.userNote?.trim())));
  }).catch(()=>{
   if(!ctrl.signal.aborted)setItems([]);
  }).finally(()=>{
   if(!ctrl.signal.aborted)setLoading(false);
  });
  return ()=>ctrl.abort();
 },[queryMedia,tick]);

 const filtered=useMemo(()=>{
  const q=query.trim().toLowerCase();
  if(!q)return items;
  return items.filter(m=>[m.title,m.nativeData?.userNote||'',...m.genres,...m.cast.map(a=>a.name)].some(s=>s.toLowerCase().includes(q)));
 },[items,query]);

 const exportMarkdown=()=>{
  if(!filtered.length)return;
  const dateStr=new Date().toISOString().slice(0,10);
  const lines:string[]=[`# AVHub 观影笔记簿 (${dateStr})`,`> 共收录 ${filtered.length} 部作品的观影笔记`,''];
  filtered.forEach((m,i)=>{
   const title=privacy&&m.mediaType==='jav'?'隐私作品':m.title;
   const meta=[m.year>0?String(m.year):'',m.duration>0?`${m.duration} 分钟`:'',m.nativeData?.userRating?`★ ${m.nativeData.userRating}/5`:''].filter(Boolean).join(' · ');
   lines.push(`## ${i+1}. ${title}`);
   if(meta)lines.push(`*${meta}*`);
   lines.push('');
   lines.push((m.nativeData?.userNote||'').trim());
   lines.push('','---','');
  });
  const blob=new Blob([lines.join('\n')],{type:'text/markdown;charset=utf-8'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;a.download=`AVHub-观影笔记-${dateStr}.md`;
  document.body.appendChild(a);a.click();document.body.removeChild(a);
  URL.revokeObjectURL(url);
  onNotify(`已导出 ${filtered.length} 条观影笔记至 Markdown 文件。`);
 };

 const saveEdit=async(mediaId:number)=>{
  if(saving)return;
  setSaving(true);
  try{
   await setLiveUserNote(mediaId,draft);
   setItems(prev=>prev.map(m=>m.nativeData?.mediaId===mediaId?{...m,nativeData:{...m.nativeData,userNote:draft}}:m).filter(m=>Boolean(m.nativeData?.userNote?.trim())));
   setEditingId(null);
   onSaved();
   onNotify('观影笔记已保存。');
  }catch(e){
   onNotify(e instanceof Error?e.message:'保存观影笔记失败');
  }finally{
   setSaving(false);
  }
 };

 return <Modal wide title="观影笔记簿 · 全库检索与 Markdown 归档" onClose={onClose}>
  <div className="hub-modal">
   <div className="hub-form-bar" style={{alignItems:'center'}}>
    <div className="inline-search-box" style={{flex:'1 1 240px',minHeight:38}}>
     <Search size={15}/>
     <input autoFocus aria-label="搜索观影笔记" placeholder="搜索片名、笔记正文、演员或标签…" value={query} onChange={e=>setQuery(e.target.value)}/>
     {query&&<button type="button" className="search-clear-btn" aria-label="清空搜索" onClick={()=>setQuery('')}><X size={13}/></button>}
    </div>
    <Button disabled={loading} onClick={()=>setTick(v=>v+1)}><RefreshCw size={14} className={loading?'icon-spin':''}/>刷新</Button>
    {heatmapCells.length>0&&<Button aria-pressed={heatmapOpen} onClick={()=>setHeatmapOpen(v=>!v)}><Calendar size={14}/>{heatmapOpen?'收起足迹':'观影足迹'}</Button>}
    <Button className="primary" disabled={!filtered.length} onClick={exportMarkdown}><Download size={14}/>导出 Markdown ({filtered.length})</Button>
   </div>
   {heatmapOpen&&heatmapCells.length>0&&<section className="notes-heatmap-card" aria-label="近半年观影足迹热力图">
    <div className="notes-heatmap-head">
     <strong><Calendar size={14}/>近半年观影足迹</strong>
     <div className="notes-heatmap-metrics">
      <span>活跃 <b>{heatmapStats.activeDays}</b> 天</span>
      <span>累计 <b>{heatmapStats.totalCount}</b> 部</span>
      {heatmapStats.streak>0&&<Badge tone="green">连续 {heatmapStats.streak} 天</Badge>}
     </div>
    </div>
    <div className="notes-heatmap-grid" role="group" aria-label="每日观影热力图方格">
     {heatmapCells.map(cell=>{
      const lvl=cell.count===0?0:Math.min(4,Math.ceil((cell.count/heatmapStats.maxVal)*4));
      const selected=journalDate===cell.date;
      return cell.count>0?<button key={cell.date} type="button" className={`heatmap-cell lvl-${lvl} ${selected?'is-selected':''}`} title={`${cell.date}：观看 ${cell.count} 部（点击展开当日记录）`} aria-pressed={selected} onClick={()=>setJournalDate(selected?'':cell.date)}/>:<span key={cell.date} className="heatmap-cell lvl-0" title={`${cell.date}：0 部`}/>;
     })}
    </div>
    {journalDate&&<div className="notes-heatmap-day">
     <div className="notes-heatmap-day-head">
      <strong>📅 {journalDate} 观影记录{journalDay&&journalDay.total_duration_seconds>0?` · ${(journalDay.total_duration_seconds/60).toFixed(0)} 分钟`:''}</strong>
      <Button style={{minHeight:24,padding:'2px 8px',fontSize:11.5}} onClick={()=>setJournalDate('')}><X size={12}/>收起</Button>
     </div>
     {journalLoading?<span className="muted-inline">加载当日观影记录…</span>:journalDay&&journalDay.items.length>0?<div className="notes-heatmap-day-list">
      {journalDay.items.map(p=><div key={`p-${p.id}`} className="notes-heatmap-day-row">
       <span className="notes-heatmap-day-title">{privacy?'隐私作品':p.title||p.name}{!privacy&&p.user_note?<small> · 「{p.user_note.slice(0,28)}」</small>:''}</span>
       <div className="actions" style={{gap:6}}>
        {typeof p.rating==='number'&&p.rating>0&&<Badge tone="amber">★ {p.rating}</Badge>}
        {p.watched&&<Badge tone="green">已看</Badge>}
        {onOpenMediaId&&<Button style={{minHeight:24,padding:'2px 8px',fontSize:11.5}} onClick={()=>onOpenMediaId(p.id)}>详情<ArrowUpRight size={11}/></Button>}
       </div>
      </div>)}
     </div>:<span className="muted-inline">当日暂无详细观影记录。</span>}
    </div>}
   </section>}
   {loading&&!items.length?<div className="skeleton"/>:!filtered.length?<Empty title={items.length?'未找到匹配的观影笔记':'还没有写过观影笔记'}>{items.length?'换个关键词试试。':'在任意作品详情页或手机伴侣中写下观影笔记，这里会自动汇聚成册。'}</Empty>:<>
    <div className="hub-row-sub" style={{marginTop:0}}>共收录 <strong>{filtered.length}</strong> 篇观影笔记（支持就地编辑，重新刮削不会覆盖）</div>
    <div className="hub-list" style={{maxHeight:460}}>
     {filtered.map(m=>{
      const mid=m.nativeData?.mediaId??0;
      const isEditing=editingId===mid&&mid>0;
      const hidden=privacy&&m.mediaType==='jav';
      const note=m.nativeData?.userNote??'';
      return <article key={m.id} className="hub-section-card" style={{padding:'12px 14px',display:'flex',flexDirection:'column',gap:8}}>
       <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap'}}>
        <div style={{display:'flex',alignItems:'center',gap:7,minWidth:0,flex:1}}>
         <FileText size={14} style={{flexShrink:0,color:'var(--accent)'}}/>
         <strong style={{fontSize:13.5,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{hidden?'隐私作品':m.title}</strong>
         {m.nativeData?.userRating!=null&&<Badge tone="amber"><Star size={11} fill="currentColor"/>{m.nativeData.userRating}/5</Badge>}
         {m.duration>0&&<Badge>{m.duration} 分钟</Badge>}
        </div>
        <div className="actions" style={{gap:5,flexShrink:0}}>
         {!isEditing&&mid>0&&<Button style={{minHeight:26,padding:'2px 8px',fontSize:11.5}} onClick={()=>{setEditingId(mid);setDraft(note);}}><Pencil size={12}/>编辑</Button>}
         <Button style={{minHeight:26,padding:'2px 8px',fontSize:11.5}} onClick={()=>{onClose();onOpenDetail(m);}}><ArrowUpRight size={12}/>详情</Button>
         {m.fileState!=='missing'&&<Button className="primary" style={{minHeight:26,padding:'2px 9px',fontSize:11.5}} onClick={()=>{onClose();onPlay(m);}}><Play size={11} fill="currentColor"/>播放</Button>}
        </div>
       </div>
       {isEditing?<div style={{display:'flex',flexDirection:'column',gap:8}}>
        <textarea rows={4} maxLength={4000} autoFocus value={draft} onChange={e=>setDraft(e.target.value)} style={{width:'100%',padding:'9px 11px',borderRadius:9,border:'1px solid var(--border)',background:'color-mix(in srgb,var(--bg) 50%,var(--surface))',color:'var(--text)',fontSize:13,lineHeight:1.55,resize:'vertical'}}/>
        <div className="actions" style={{justifyContent:'flex-end',gap:6}}>
         <Button disabled={saving} onClick={()=>setEditingId(null)}>取消</Button>
         <Button className="primary" disabled={saving} onClick={()=>void saveEdit(mid)}><Check size={13}/>{saving?'保存中…':'保存'}</Button>
        </div>
       </div>:<p style={{margin:0,fontSize:13,lineHeight:1.6,color:'var(--text)',whiteSpace:'pre-wrap',wordBreak:'break-word'}}>{hidden?'隐私模式下已隐藏笔记正文':note}</p>}
      </article>;
     })}
    </div>
   </>}
  </div>
 </Modal>;
}
