import {useEffect,useState} from 'react';
import {Pencil,RefreshCw,Search,Sparkles,Trash2,X} from 'lucide-react';
import {Badge,Button,Empty,Modal,Notice,SectionTitle} from './ui';
import {applyLiveTagRule,autoTagLiveLibrarySpecs,deleteLiveLibraryTag,fetchLiveLibraryTags,renameLiveLibraryTag,type LiveTagCount} from '../services/LiveCatalog';

export function LiveTagsPanel({active,revision,onReload,onExploreQuery,notify}:{active:boolean;revision:number;onReload:()=>void;onExploreQuery?:(q:string)=>void;notify:(msg:string)=>void}){
 const [tags,setTags]=useState<LiveTagCount[]>([]);
 const [loading,setLoading]=useState(false);
 const [busy,setBusy]=useState(false);
 const [query,setQuery]=useState('');
 const [tick,setTick]=useState(0);
 const [renameSource,setRenameSource]=useState('');
 const [renameTarget,setRenameTarget]=useState('');
 const [deleteTarget,setDeleteTarget]=useState('');
 const [ruleKeyword,setRuleKeyword]=useState('');
 const [ruleTag,setRuleTag]=useState('');
 const [ruleScope,setRuleScope]=useState<'all'|'filename'|'path'|'title'>('all');
 const [rulePreview,setRulePreview]=useState<{keyword:string;tag:string;scope:string;matched:number;samples:{id:number;title:string;name:string}[]}|null>(null);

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
  <article className="panel" style={{margin:'12px 0'}}>
   <div className="section-heading">
    <div>
     <h3>自定义关键词自动打标（先预览后应用）</h3>
     <p>按文件名、路径或标题关键词批量补打标签，自动跳过已有该标签的作品，不修改原文件。</p>
    </div>
   </div>
   <div className="actions" style={{flexWrap:'wrap',marginTop:'8px'}}>
    <input aria-label="匹配关键词" placeholder="匹配关键词，如 HDR / 无码 / 中字..." value={ruleKeyword} maxLength={80} onChange={e=>{setRuleKeyword(e.target.value);setRulePreview(null);}} style={{minWidth:'180px',flex:1}}/>
    <input aria-label="目标标签名" placeholder="要打上的标签名..." value={ruleTag} maxLength={60} onChange={e=>{setRuleTag(e.target.value);setRulePreview(null);}} style={{minWidth:'150px',flex:1}}/>
    <select aria-label="匹配范围" value={ruleScope} onChange={e=>{setRuleScope(e.target.value as 'all'|'filename'|'path'|'title');setRulePreview(null);}}>
     <option value="all">文件名 / 路径 / 标题</option>
     <option value="filename">仅文件名</option>
     <option value="path">仅目录路径</option>
     <option value="title">仅作品标题</option>
    </select>
    <Button disabled={busy||!ruleKeyword.trim()||!ruleTag.trim()} onClick={async()=>{
     setBusy(true);
     try{
      const res=await applyLiveTagRule(ruleKeyword.trim(),ruleTag.trim(),ruleScope,true);
      const samples=Array.isArray(res.samples)?res.samples.flatMap(s=>{
       if(!s||typeof s!=='object'||Array.isArray(s))return [];
       const o=s as Record<string,unknown>;
       return typeof o.id==='number'?[{id:o.id,title:String(o.title??''),name:String(o.name??'')}]:[];
      }):[];
      setRulePreview({keyword:ruleKeyword.trim(),tag:ruleTag.trim(),scope:ruleScope,matched:Number(res.matched??0),samples});
     }catch(err){notify(err instanceof Error?err.message:'预览匹配失败');}
     finally{setBusy(false);}
    }}>预览命中</Button>
    {rulePreview&&rulePreview.matched>0&&<Button className="primary" disabled={busy} onClick={async()=>{
     setBusy(true);
     try{
      const res=await applyLiveTagRule(rulePreview.keyword,rulePreview.tag,ruleScope,false);
      const n=Number(res.updated??0);
      setRulePreview(null);setRuleKeyword('');setRuleTag('');
      setTick(v=>v+1);onReload();
      notify(`已为 ${n} 部匹配作品批量打上标签「${rulePreview.tag}」。`);
     }catch(err){notify(err instanceof Error?err.message:'批量打标失败');}
     finally{setBusy(false);}
    }}>确认打标 ({rulePreview.matched} 部)</Button>}
   </div>
   {rulePreview&&<div style={{marginTop:'10px',fontSize:'12px',color:'var(--muted)'}}>
    {rulePreview.matched===0?<span>未找到包含「{rulePreview.keyword}」且尚未打标「{rulePreview.tag}」的作品。</span>:<>
     <span>预计命中 <strong>{rulePreview.matched}</strong> 部作品{rulePreview.samples.length?`（样例：${rulePreview.samples.slice(0,4).map(s=>s.title||s.name).join('、')}${rulePreview.matched>4?' 等':''}）`:''}</span>
    </>}
   </div>}
  </article>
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
