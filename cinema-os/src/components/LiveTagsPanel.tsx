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
 const [savedRules,setSavedRules]=useState<{keyword:string;tag:string;scope:'all'|'filename'|'path'|'title'}[]>(()=>{
  try{
   const raw=JSON.parse(localStorage.getItem('cinema-os-v2:auto-tag-rules')||'[]') as unknown;
   return Array.isArray(raw)?raw.filter((r):r is {keyword:string;tag:string;scope:'all'|'filename'|'path'|'title'}=>Boolean(r)&&typeof r==='object'&&typeof (r as {keyword?:unknown}).keyword==='string'&&typeof (r as {tag?:unknown}).tag==='string').slice(0,40):[];
  }catch{return [];}
 });
 const [runRulesOnScan,setRunRulesOnScan]=useState<boolean>(()=>{try{return localStorage.getItem('cinema-os-v2:auto-tag-rules-on-scan')==='1';}catch{return false;}});
 const persistRules=(next:{keyword:string;tag:string;scope:'all'|'filename'|'path'|'title'}[])=>{
  const trimmed=next.slice(0,40);
  setSavedRules(trimmed);
  try{localStorage.setItem('cinema-os-v2:auto-tag-rules',JSON.stringify(trimmed));}catch{}
 };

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
  <article className="panel tag-rule-card">
   <div className="section-heading">
    <div>
     <h3>自定义关键词自动打标（先预览后应用）</h3>
     <p>按文件名、路径或标题关键词批量补打标签，自动跳过已有该标签的作品，不修改原文件。</p>
    </div>
   </div>
   <div className="hub-chips" style={{marginBottom:'10px'}} role="group" aria-label="常用自动打标规则模板">
    <span className="muted-inline" style={{fontSize:'12px',alignSelf:'center'}}>快捷模板：</span>
    {([
     ['HDR','HDR','all'],
     ['60fps','高帧率','filename'],
     ['Remux','原盘Remux','filename'],
     ['IMAX','IMAX','all'],
     ['中字','中文字幕','all'],
     ['无码','无码','all'],
    ] as const).map(([kw,tg,sc])=><button key={kw} type="button" className="hub-chip" disabled={busy} onClick={async()=>{
     setRuleKeyword(kw);setRuleTag(tg);setRuleScope(sc);setBusy(true);
     try{
      const res=await applyLiveTagRule(kw,tg,sc,true);
      const samples=Array.isArray(res.samples)?res.samples.flatMap(s=>{
       if(!s||typeof s!=='object'||Array.isArray(s))return [];
       const o=s as Record<string,unknown>;
       return typeof o.id==='number'?[{id:o.id,title:String(o.title??''),name:String(o.name??'')}]:[];
      }):[];
      setRulePreview({keyword:kw,tag:tg,scope:sc,matched:Number(res.matched??0),samples});
     }catch(err){notify(err instanceof Error?err.message:'预览匹配失败');}
     finally{setBusy(false);}
    }}>{kw} → #{tg}</button>)}
   </div>
   <div className="tag-rule-form">
    <input aria-label="匹配关键词" placeholder="匹配关键词，如 HDR / 无码 / 中字..." value={ruleKeyword} maxLength={80} onChange={e=>{setRuleKeyword(e.target.value);setRulePreview(null);}}/>
    <input aria-label="目标标签名" placeholder="要打上的标签名..." value={ruleTag} maxLength={60} onChange={e=>{setRuleTag(e.target.value);setRulePreview(null);}}/>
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
    <Button disabled={busy||!ruleKeyword.trim()||!ruleTag.trim()||savedRules.length>=40} onClick={()=>{
     const kw=ruleKeyword.trim(),tg=ruleTag.trim();
     if(!kw||!tg)return;
     persistRules([...savedRules.filter(r=>!(r.keyword===kw&&r.tag===tg&&r.scope===ruleScope)),{keyword:kw,tag:tg,scope:ruleScope}]);
     notify(`已保存自动归类规则：「${kw}」→ 标签「${tg}」。`);
    }}>存为规则</Button>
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
   {rulePreview&&<div className={`tag-rule-preview ${rulePreview.matched>0?'is-matched':''}`}>
    {rulePreview.matched===0?<span>未找到包含「{rulePreview.keyword}」且尚未打标「{rulePreview.tag}」的作品。</span>:<>
     <span>预计命中 <strong>{rulePreview.matched}</strong> 部作品{rulePreview.samples.length?`（样例：${rulePreview.samples.slice(0,4).map(s=>s.title||s.name).join('、')}${rulePreview.matched>4?' 等':''}）`:''}</span>
    </>}
   </div>}
   {savedRules.length>0&&<div style={{marginTop:'12px',paddingTop:'12px',borderTop:'1px solid color-mix(in srgb, var(--text) 7%, transparent)',display:'flex',flexDirection:'column',gap:'8px'}}>
    <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:'10px',flexWrap:'wrap'}}>
     <label className="checkbox-line perm-toggle" style={{margin:0,fontSize:'12.5px'}}>
      <input type="checkbox" checked={runRulesOnScan} onChange={e=>{setRunRulesOnScan(e.target.checked);try{localStorage.setItem('cinema-os-v2:auto-tag-rules-on-scan',e.target.checked?'1':'0');}catch{}notify(e.target.checked?'已开启：每次扫描完成后自动运行全部归类规则。':'已关闭扫描后自动归类。');}}/>
      <span>每次扫描完成后自动运行已保存规则 ({savedRules.length})</span>
     </label>
     <Button disabled={busy} onClick={async()=>{
      setBusy(true);
      try{
       let totalUpdated=0;
       for(const r of savedRules){
        try{const res=await applyLiveTagRule(r.keyword,r.tag,r.scope,false);totalUpdated+=Number(res.updated??0);}catch{}
       }
       setTick(v=>v+1);onReload();
       notify(totalUpdated>0?`已执行 ${savedRules.length} 条归类规则，共为 ${totalUpdated} 部作品补打标签。`:`已执行 ${savedRules.length} 条归类规则，暂无新增需补标作品。`);
      }finally{setBusy(false);}
     }}><Sparkles size={13}/>立即执行全部规则</Button>
    </div>
    <div className="tag-row">
     {savedRules.map(r=><span className="tag-chip" key={`${r.scope}:${r.keyword}:${r.tag}`}><button type="button" className="tag-chip-link" title="点击立即预览此规则命中数" onClick={async()=>{setRuleKeyword(r.keyword);setRuleTag(r.tag);setRuleScope(r.scope);setBusy(true);try{const res=await applyLiveTagRule(r.keyword,r.tag,r.scope,true);const samples=Array.isArray(res.samples)?res.samples.flatMap(s=>{if(!s||typeof s!=='object'||Array.isArray(s))return [];const o=s as Record<string,unknown>;return typeof o.id==='number'?[{id:o.id,title:String(o.title??''),name:String(o.name??'')}]:[];}):[];setRulePreview({keyword:r.keyword,tag:r.tag,scope:r.scope,matched:Number(res.matched??0),samples});}catch(err){notify(err instanceof Error?err.message:'预览匹配失败');}finally{setBusy(false);}}}>{r.keyword} → #{r.tag}</button><button type="button" aria-label={`移除规则 ${r.keyword}`} onClick={()=>persistRules(savedRules.filter(x=>!(x.keyword===r.keyword&&x.tag===r.tag&&x.scope===r.scope)))}><X size={12}/></button></span>)}
    </div>
   </div>}
  </article>
  <div className="inline-search-box tags-search-bar">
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
