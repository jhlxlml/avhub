import {useEffect,useMemo,useState} from 'react';
import {ArrowUpRight,Check,Download,FileText,Pencil,Play,RefreshCw,Search,Star,X} from 'lucide-react';
import {Badge,Button,Empty,Modal} from './ui';
import {setLiveUserNote,type LiveMediaQuery} from '../services/LiveCatalog';
import type {Media} from '../types/catalog';

export function NotesHubModal({
 privacy,
 queryMedia,
 onPlay,
 onOpenDetail,
 onSaved,
 onNotify,
 onClose,
}:{
 privacy:boolean;
 queryMedia:(params:LiveMediaQuery,signal:AbortSignal)=>Promise<{items:Media[];total:number;page:number;pages:number}>;
 onPlay:(m:Media)=>void;
 onOpenDetail:(m:Media)=>void;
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
    <Button className="primary" disabled={!filtered.length} onClick={exportMarkdown}><Download size={14}/>导出 Markdown ({filtered.length})</Button>
   </div>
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
