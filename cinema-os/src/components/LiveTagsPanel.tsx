import {useEffect,useState} from 'react';
import {Pencil,RefreshCw,Search,Sparkles,Trash2,X} from 'lucide-react';
import {Badge,Button,Empty,Modal,Notice,SectionTitle} from './ui';
import {autoTagLiveLibrarySpecs,deleteLiveLibraryTag,fetchLiveLibraryTags,renameLiveLibraryTag,type LiveTagCount} from '../services/LiveCatalog';

export function LiveTagsPanel({active,revision,onReload,onExploreQuery,notify}:{active:boolean;revision:number;onReload:()=>void;onExploreQuery?:(q:string)=>void;notify:(msg:string)=>void}){
 const [tags,setTags]=useState<LiveTagCount[]>([]);
 const [loading,setLoading]=useState(false);
 const [busy,setBusy]=useState(false);
 const [query,setQuery]=useState('');
 const [tick,setTick]=useState(0);
 const [renameSource,setRenameSource]=useState('');
 const [renameTarget,setRenameTarget]=useState('');
 const [deleteTarget,setDeleteTarget]=useState('');

 useEffect(()=>{
  if(!active)return;
  const controller=new AbortController();
  setLoading(true);
  void fetchLiveLibraryTags(controller.signal).then(items=>{
   if(!controller.signal.aborted)setTags(items);
  }).catch(()=>{}).finally(()=>{
   if(!controller.signal.aborted)setLoading(false);
  });
  return ()=>controller.abort();
 },[active,revision,tick]);

 const q=query.trim().toLowerCase();
 const visible=q?tags.filter(t=>t.tag.toLowerCase().includes(q)):tags;

 return <>
  <SectionTitle title={`全库标签管理${tags.length?` (${tags.length})`:''}`}>
   <div className="actions">
    <Button className="primary" disabled={busy} onClick={async()=>{
     setBusy(true);
     try{
      const res=await autoTagLiveLibrarySpecs();
      const n=Number(res.updated??0);
      setTick(v=>v+1);onReload();
      notify(n>0?`已按规格与内嵌字幕为 ${n} 部作品自动补标（4K / 8K / 中文字幕）。`:'当前所有符合规格的作品均已完成补标。');
     }catch(err){notify(err instanceof Error?err.message:'自动补标失败');}
     finally{setBusy(false);}
    }}><Sparkles size={14}/>按规格自动补标</Button>
    <Button disabled={loading} onClick={()=>setTick(v=>v+1)}><RefreshCw size={14}/>刷新</Button>
   </div>
  </SectionTitle>
  <Notice>支持全库重命名或合并同义标签（输入已有标签名即可合并去重）、批量删除冗余标签，以及按 4K/8K 与内嵌中文字幕自动补标；全程只更新元数据索引，不改动原视频文件。</Notice>
  <div className="inline-search-box" style={{maxWidth:'360px'}}>
   <Search size={14}/>
   <input aria-label="搜索标签" placeholder="搜索标签名称…" value={query} onChange={e=>setQuery(e.target.value)}/>
   {query&&<button type="button" className="search-clear-btn" aria-label="清空标签搜索" onClick={()=>setQuery('')}><X size={12}/></button>}
  </div>
  {loading&&!tags.length?<div className="skeleton"/>:!visible.length?<Empty title={tags.length?'没有匹配的标签':'暂无标签'}>在作品详情页添加标签，或点击右上角「按规格自动补标」。</Empty>:<div className="table-wrap">
   <table>
    <thead><tr><th>标签名称</th><th>关联作品数</th><th>操作</th></tr></thead>
    <tbody>
     {visible.map(item=><tr key={item.tag}>
      <td>{onExploreQuery?<button type="button" className="text-button" onClick={()=>onExploreQuery(item.tag)}>{item.tag}</button>:<strong>{item.tag}</strong>}</td>
      <td><Badge>{item.count} 部</Badge></td>
      <td><div className="actions">
       <Button disabled={busy} onClick={()=>{setRenameSource(item.tag);setRenameTarget(item.tag);}}><Pencil size={13}/>重命名 / 合并</Button>
       <Button className="danger" disabled={busy} onClick={()=>setDeleteTarget(item.tag)}><Trash2 size={13}/>删除</Button>
      </div></td>
     </tr>)}
    </tbody>
   </table>
  </div>}
  {renameSource&&<Modal title={`重命名 / 合并标签「${renameSource}」`} onClose={()=>setRenameSource('')}>
   <form className="stack" onSubmit={async e=>{
    e.preventDefault();
    const next=renameTarget.trim();
    if(!next||busy)return;
    setBusy(true);
    try{
     const res=await renameLiveLibraryTag(renameSource,next);
     const mergedIntoExisting=tags.some(t=>t.tag===next&&t.tag!==renameSource);
     setRenameSource('');setTick(v=>v+1);onReload();
     notify(mergedIntoExisting?`已将「${renameSource}」合并至「${next}」（更新 ${Number(res.updated??0)} 部作品）。`:`已将「${renameSource}」重命名为「${next}」（更新 ${Number(res.updated??0)} 部作品）。`);
    }catch(err){notify(err instanceof Error?err.message:'重命名标签失败');}
    finally{setBusy(false);}
   }}>
    <label>新标签名称（若与已有标签同名将自动合并去重）
     <input value={renameTarget} onChange={e=>setRenameTarget(e.target.value)} maxLength={60} required autoFocus/>
    </label>
    <div className="dialog-actions">
     <Button type="button" disabled={busy} onClick={()=>setRenameSource('')}>取消</Button>
     <Button type="submit" className="primary" disabled={busy||!renameTarget.trim()||renameTarget.trim()===renameSource}>确认应用</Button>
    </div>
   </form>
  </Modal>}
  {deleteTarget&&<Modal title={`删除标签「${deleteTarget}」`} onClose={()=>setDeleteTarget('')}>
   <div className="stack">
    <p>将从所有作品中移除标签「{deleteTarget}」，不会影响原视频文件或其他元数据。</p>
    <div className="dialog-actions">
     <Button type="button" disabled={busy} onClick={()=>setDeleteTarget('')}>取消</Button>
     <Button type="button" className="danger" disabled={busy} onClick={async()=>{
      setBusy(true);
      try{
       const res=await deleteLiveLibraryTag(deleteTarget);
       setDeleteTarget('');setTick(v=>v+1);onReload();
       notify(`已从 ${Number(res.updated??0)} 部作品中移除标签「${deleteTarget}」。`);
      }catch(err){notify(err instanceof Error?err.message:'删除标签失败');}
      finally{setBusy(false);}
     }}>确认删除</Button>
    </div>
   </div>
  </Modal>}
 </>;
}
