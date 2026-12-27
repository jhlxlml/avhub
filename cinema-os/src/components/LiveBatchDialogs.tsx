import {useEffect,useMemo,useRef,useState} from 'react';
import {Badge,Button,Empty,Modal,Notice} from './ui';
import {fileOpLive,formatBytes,getLiveRecycleRecords,type LiveBatchPayload} from '../services/LiveCatalog';
import type {Media} from '../types/catalog';

export function LiveBulkEditModal({ids,initialFocus,onApply,onClose}:{ids:number[];initialFocus?:'add'|'remove';onApply:(payload:LiveBatchPayload)=>Promise<void>;onClose:()=>void}){
 const [kind,setKind]=useState('');
 const [catalogType,setCatalogType]=useState('');
 const [maker,setMaker]=useState('');
 const [label,setLabel]=useState('');
 const [year,setYear]=useState('');
 const [series,setSeries]=useState('');
 const [season,setSeason]=useState('');
 const [rating,setRating]=useState('keep');
 const [favorite,setFavorite]=useState('keep');
 const [watched,setWatched]=useState('keep');
 const [added,setAdded]=useState('');
 const [removed,setRemoved]=useState('');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');

 const submit=async(event:React.FormEvent)=>{
  event.preventDefault();
  setError('');
  const changes:{kind?:'video'|'movie'|'episode';series_title?:string;season?:number;rating?:number|null}={};
  if(kind==='video'||kind==='movie'||kind==='episode')changes.kind=kind;
  if(series.trim()){
   if(kind&&kind!=='episode'){setError('填写剧名时请选择剧集类型，或清空剧名。');return;}
   changes.kind='episode';
   changes.series_title=series.trim();
  }
  if(season!==''){
   const num=Number(season);
   if(!Number.isInteger(num)||num<0||num>9999){setError('季编号需为 0–9999 的整数，0 表示特别篇。');return;}
   changes.season=num;
  }
  if(rating!=='keep')changes.rating=rating==='none'?null:Number(rating);
  let parsedYear:number|undefined;
  if(year.trim()!==''){
   const num=Number(year.trim());
   if(!Number.isInteger(num)||num<1900||num>2100){setError('发行年份需为 1900–2100 的四位整数。');return;}
   parsedYear=num;
  }
  const split=(value:string)=>Array.from(new Set(value.split(/[,，]/).map(t=>t.trim()).filter(Boolean)));
  const add_tags=split(added);
  const remove_tags=split(removed);
  setBusy(true);
  try{
   await onApply({
    media_ids:ids,
    ...(Object.keys(changes).length?{changes}:{}),
    ...(favorite==='keep'?{}:{favorite:favorite==='yes'}),
    ...(watched==='keep'?{}:{watched:watched==='yes'}),
    ...(add_tags.length?{add_tags}:{}),
    ...(remove_tags.length?{remove_tags}:{}),
    ...(catalogType?{catalog_media_type:catalogType as LiveBatchPayload['catalog_media_type']}:{}),
    ...(maker.trim()?{maker:maker.trim()}:{}),
    ...(label.trim()?{label:label.trim()}:{}),
    ...(parsedYear!==undefined?{year:parsedYear}:{}),
   });
   onClose();
  }catch(err){
   setError(err instanceof Error?err.message:'批量整理失败');
  }finally{
   setBusy(false);
  }
 };

 return <Modal title={`批量整理 (${ids.length} 项)`} onClose={()=>{if(!busy)onClose();}} wide>
  <Notice>仅修改明确选中的 {ids.length} 个视频的库内信息；留空或保持不变的字段不会被改写，不修改原视频文件。</Notice>
  <form className="stack" onSubmit={e=>void submit(e)}>
   <div className="filter-panel">
    <label>分类归属<select aria-label="批量分类归属" value={catalogType} disabled={busy} onChange={e=>setCatalogType(e.target.value)}><option value="">保持不变</option><option value="movie">电影</option><option value="series">电视剧</option><option value="anime">动漫</option><option value="documentary">纪录片</option><option value="jav">JAV</option><option value="other">其他</option></select></label>
    <label>片商 / 制作方<input aria-label="批量片商" value={maker} maxLength={160} disabled={busy} placeholder="留空保持不变" onChange={e=>setMaker(e.target.value)}/></label>
    <label>厂牌 / 系列<input aria-label="批量厂牌" value={label} maxLength={160} disabled={busy} placeholder="留空保持不变" onChange={e=>setLabel(e.target.value)}/></label>
    <label>发行年份<input aria-label="批量年份" type="number" min="1900" max="2100" value={year} disabled={busy} placeholder="例如 2025（留空保持）" onChange={e=>setYear(e.target.value)}/></label>
    <label>类型<select aria-label="批量媒体类型" value={kind} disabled={busy} onChange={e=>setKind(e.target.value)}><option value="">保持不变</option><option value="video">未分类视频</option><option value="movie">电影</option><option value="episode">剧集</option></select></label>
    <label>剧名<input aria-label="批量剧名" value={series} maxLength={300} disabled={busy} placeholder="留空保持；填写将设为剧集" onChange={e=>setSeries(e.target.value)}/></label>
    <label>季编号<input aria-label="批量季编号" type="number" min="0" max="9999" value={season} disabled={busy} placeholder="留空保持（0 为特别篇）" onChange={e=>setSeason(e.target.value)}/></label>
    <label>评分<select aria-label="批量评分" value={rating} disabled={busy} onChange={e=>setRating(e.target.value)}><option value="keep">保持不变</option><option value="none">清除评分</option>{[0,1,2,3,4,5].map(n=><option key={n} value={n}>{n} 分</option>)}</select></label>
    <label>收藏<select aria-label="批量收藏" value={favorite} disabled={busy} onChange={e=>setFavorite(e.target.value)}><option value="keep">保持不变</option><option value="yes">收藏</option><option value="no">取消收藏</option></select></label>
    <label>观看状态<select aria-label="批量观看状态" value={watched} disabled={busy} onChange={e=>setWatched(e.target.value)}><option value="keep">保持不变</option><option value="yes">标记已看</option><option value="no">标记未看</option></select></label>
    <label>添加标签<input aria-label="批量添加标签" autoFocus={initialFocus==='add'} value={added} disabled={busy} placeholder="逗号分隔，保留原有标签" onChange={e=>setAdded(e.target.value)}/></label>
    <label>移除标签<input aria-label="批量移除标签" autoFocus={initialFocus==='remove'} value={removed} disabled={busy} placeholder="逗号分隔，仅移除这些标签" onChange={e=>setRemoved(e.target.value)}/></label>
   </div>
   {error&&<Notice tone="error">{error}</Notice>}
   <div className="dialog-actions"><Button disabled={busy} onClick={onClose}>取消</Button><Button className="primary" type="submit" disabled={busy}>应用到 {ids.length} 个视频</Button></div>
  </form>
 </Modal>;
}

type RecycleEntry={id:number;title:string;path:string;size:number;eligible:boolean;reason:string;status:'pending'|'skipped'|'running'|'success'|'failed'|'stopped'};
const statusText:Record<RecycleEntry['status'],string>={pending:'待回收',skipped:'跳过',running:'正在移入回收站',success:'已回收',failed:'失败',stopped:'未执行'};

export function LiveBatchRecycleModal({ids,onDone,onClose}:{ids:number[];onDone:(records:{id:string;title:string}[])=>void;onClose:()=>void}){
 const [phase,setPhase]=useState<'previewing'|'ready'|'running'|'finished'>('previewing');
 const [items,setItems]=useState<RecycleEntry[]>([]);
 const [token,setToken]=useState('');
 const [error,setError]=useState('');
 const [stopRequested,setStopRequested]=useState(false);
 const stopRef=useRef(false);
 const tokenRef=useRef('');
 const activeRef=useRef(true);
 const recordsRef=useRef<{id:string;title:string}[]>([]);

 useEffect(()=>{
  activeRef.current=true;
  stopRef.current=false;
  void fileOpLive({action:'preview',ids}).then(raw=>{
   if(!activeRef.current){
    const pt=raw&&typeof raw.preview_token==='string'?raw.preview_token:'';
    if(pt)void fileOpLive({action:'release-preview',previewToken:pt}).catch(()=>{});
    return;
   }
   const pt=raw&&typeof raw.preview_token==='string'?raw.preview_token:'';
   const list=raw&&Array.isArray(raw.items)?raw.items:[];
   if(!pt){
    setError('回收预检未返回有效令牌，请检查对应目录是否已开启“允许移入系统回收站”。');
    setPhase('ready');
    return;
   }
   tokenRef.current=pt;
   setToken(pt);
   setItems(list.flatMap(entry=>{
    if(!entry||typeof entry!=='object'||Array.isArray(entry))return [];
    const r=entry as Record<string,unknown>;
    const id=typeof r.id==='number'?r.id:0;
    if(!id)return [];
    const eligible=r.eligible===true;
    return [{id,title:typeof r.title==='string'?r.title:`#${id}`,path:typeof r.path==='string'?r.path:'',size:typeof r.size==='number'?r.size:0,eligible,reason:typeof r.reason==='string'?r.reason:'',status:eligible?'pending':'skipped'}];
   }));
   setPhase('ready');
  }).catch(err=>{
   if(activeRef.current){
    setError(err instanceof Error?err.message:'批量回收预检失败');
    setPhase('ready');
   }
  });
  return ()=>{
   activeRef.current=false;
   stopRef.current=true;
   if(tokenRef.current)void fileOpLive({action:'release-preview',previewToken:tokenRef.current}).catch(()=>{});
  };
 },[ids]);

 const eligible=items.filter(item=>item.eligible);
 const totalBytes=eligible.reduce((sum,item)=>sum+item.size,0);
 const count=(s:RecycleEntry['status'])=>items.filter(i=>i.status===s).length;

 const start=async()=>{
  if(phase!=='ready'||!eligible.length||!token)return;
  setPhase('running');
  setError('');
  recordsRef.current=[];
  const update=(id:number,status:RecycleEntry['status'],reason='')=>{
   if(activeRef.current)setItems(prev=>prev.map(i=>i.id===id?{...i,status,reason}:i));
  };
  for(const item of eligible){
   if(stopRef.current||!activeRef.current){update(item.id,'stopped','已停止后续任务');continue;}
   update(item.id,'running');
   try{
    const res=await fileOpLive({action:'recycle',id:item.id,previewToken:token});
    if(!res||res.ok!==true)throw new Error('回收结果未确认，请核对回收记录');
    update(item.id,'success');
    if(typeof res.operation_id==='string'&&res.operation_id)recordsRef.current.push({id:res.operation_id,title:item.title});
   }catch(err){
    const msg=err instanceof Error?err.message:'回收失败';
    update(item.id,'failed',msg);
    if(/未确认|尚未完成|预览已失效|服务响应异常/.test(msg)){
     stopRef.current=true;
     if(activeRef.current){setStopRequested(true);setError('操作结果不确定或预览已失效，已停止后续任务，请核对回收记录。');}
    }
   }
  }
  if(activeRef.current){
   setPhase('finished');
   if(recordsRef.current.length)onDone([...recordsRef.current]);
  }
 };

 return <Modal title={`批量移入系统回收站 (${ids.length} 项)`} onClose={()=>{if(phase!=='running')onClose();}} wide>
  <div className="stack">
   <Notice>逐项检查目录授权、文件身份与占用状态；将移入 Windows 系统回收站，不永久删除，收藏、进度与片单记录保留，可在回收记录中恢复。</Notice>
   {phase==='previewing'?<Notice>正在预检所选视频…</Notice>:<>
    <p><strong>{phase==='finished'?`已回收 ${count('success')} · 失败 ${count('failed')} · 跳过 ${count('skipped')} · 未执行 ${count('stopped')}`:phase==='running'?`已处理 ${count('success')+count('failed')} / ${eligible.length} 个`:`可回收 ${eligible.length} 个 · 总大小 ${formatBytes(totalBytes)} · 跳过 ${count('skipped')} 个`}</strong></p>
    <div className="stack" style={{maxHeight:'280px',overflow:'auto'}}>
     {items.map(item=><div className="panel" key={item.id}>
      <div className="section-heading"><strong>{item.title}</strong><Badge tone={item.status==='success'?'green':item.status==='failed'?'amber':undefined}>{statusText[item.status]}</Badge></div>
      <small>{item.path}</small>
      <p>{formatBytes(item.size)}{item.reason?` · ${item.reason}`:''}</p>
     </div>)}
    </div>
   </>}
   {error&&<Notice tone="error">{error}</Notice>}
   <div className="dialog-actions">
    {phase==='running'?<Button disabled={stopRequested} onClick={()=>{stopRef.current=true;setStopRequested(true);}}>停止后续任务</Button>:<Button onClick={onClose}>{phase==='finished'?'完成':'取消'}</Button>}
    {phase==='ready'&&<Button className="danger" disabled={!eligible.length||!token} onClick={()=>void start()}>确认移入回收站 ({eligible.length})</Button>}
   </div>
  </div>
 </Modal>;
}

type RecentRecycleItem={id:string;name:string;source:string;size:number;status:string};
const recentStatusLabels:Record<string,string>={available:'可恢复',restored:'已恢复',missing:'回收站中未找到',offline:'磁盘离线',deleted:'已永久删除',review:'待核对',pending:'操作中'};

export function LiveRecentRecycleModal({onRestored,onOpenAll,onClose,notify}:{onRestored:()=>void;onOpenAll:()=>void;onClose:()=>void;notify:(msg:string)=>void}){
 const [items,setItems]=useState<RecentRecycleItem[]>([]);
 const [total,setTotal]=useState(0);
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState(false);
 const [rev,setRev]=useState(0);

 useEffect(()=>{
  const controller=new AbortController();
  setLoading(true);
  void getLiveRecycleRecords(controller.signal,1,'',true).then(res=>{
   if(controller.signal.aborted)return;
   const rows=Array.isArray(res.items)?res.items.slice(0,6).flatMap(entry=>{
    if(!entry||typeof entry!=='object'||Array.isArray(entry))return [];
    const r=entry as Record<string,unknown>;
    const id=typeof r.id==='string'?r.id:'';
    if(!id)return [];
    return [{id,name:typeof r.name==='string'&&r.name?r.name:typeof r.title==='string'?r.title:id,source:typeof r.source==='string'?r.source:'',size:typeof r.size==='number'?r.size:0,status:typeof r.status==='string'?r.status:'review'}];
   }):[];
   setItems(rows);
   setTotal(typeof res.total==='number'?res.total:rows.length);
  }).catch(err=>{if(!controller.signal.aborted)notify(err instanceof Error?err.message:'读取最近回收失败');}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return ()=>controller.abort();
 },[rev]);

 const restore=async(item:RecentRecycleItem)=>{
  if(busy)return;
  setBusy(true);
  try{
   const res=await fileOpLive({action:'restore-record',id:item.id});
   if(!res||res.ok!==true)throw new Error('恢复未确认，请查看回收记录');
   onRestored();
   setRev(v=>v+1);
   notify(`已恢复「${item.name}」。`);
  }catch(err){
   notify(err instanceof Error?err.message:'恢复失败');
  }finally{
   setBusy(false);
  }
 };

 return <Modal title={`最近回收 (${total})`} onClose={()=>{if(!busy)onClose();}} wide>
  <div className="stack">
   <Notice>最近 6 条通过 AVHub 移入系统回收站的记录。恢复前会重新核对原目录、文件身份与权限，不覆盖同名文件。</Notice>
   {loading?<Notice>正在核对系统回收站…</Notice>:!items.length?<Empty title="暂无回收记录">通过 AVHub 回收的视频会显示在这里。</Empty>:<div className="stack">
    {items.map(item=><div className="panel" key={item.id}>
     <div className="section-heading">
      <div><strong>{item.name}</strong><p>{recentStatusLabels[item.status]||item.status} · {formatBytes(item.size)}</p><small>{item.source}</small></div>
      <div className="actions">
       {item.status==='available'?<Button className="primary" disabled={busy} onClick={()=>void restore(item)}>恢复</Button>:<Button disabled={busy} onClick={()=>{onClose();onOpenAll();}}>查看</Button>}
      </div>
     </div>
    </div>)}
   </div>}
   <div className="dialog-actions">
    <Button disabled={busy||loading} onClick={()=>setRev(v=>v+1)}>刷新</Button>
    <Button disabled={busy} onClick={()=>{onClose();onOpenAll();}}>查看全部回收记录</Button>
   </div>
  </div>
 </Modal>;
}

type FullRecycleItem={id:string;name:string;title:string;source:string;size:number;created_at:number;status:string;error:string;can_recheck:boolean};

export function LiveRecycleRecordsModal({onChanged,onOpenPermissions,onClose,notify}:{onChanged:()=>void;onOpenPermissions:()=>void;onClose:()=>void;notify:(msg:string)=>void}){
 const [query,setQuery]=useState('');
 const [page,setPage]=useState(1);
 const [refreshFlag,setRefreshFlag]=useState(true);
 const [rev,setRev]=useState(0);
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState(false);
 const [data,setData]=useState<{items:FullRecycleItem[];total:number;page:number;pages:number}>({items:[],total:0,page:1,pages:1});
 const [picked,setPicked]=useState<string[]>([]);
 const [confirmDeleteIds,setConfirmDeleteIds]=useState<string[]>([]);
 const [error,setError]=useState('');

 useEffect(()=>{
  const controller=new AbortController();
  setLoading(true);
  void getLiveRecycleRecords(controller.signal,page,query,refreshFlag).then(res=>{
   if(controller.signal.aborted)return;
   const rows=Array.isArray(res.items)?res.items.flatMap(entry=>{
    if(!entry||typeof entry!=='object'||Array.isArray(entry))return [];
    const r=entry as Record<string,unknown>;
    const id=typeof r.id==='string'?r.id:'';
    if(!id)return [];
    return [{id,name:typeof r.name==='string'&&r.name?r.name:typeof r.title==='string'?r.title:id,title:typeof r.title==='string'&&r.title?r.title:typeof r.name==='string'?r.name:id,source:typeof r.source==='string'?r.source:'',size:typeof r.size==='number'?r.size:0,created_at:typeof r.created_at==='number'?r.created_at:0,status:typeof r.status==='string'?r.status:'review',error:typeof r.error==='string'?r.error:'',can_recheck:r.can_recheck===true}];
   }):[];
   setData({items:rows,total:typeof res.total==='number'?res.total:rows.length,page:typeof res.page==='number'?res.page:page,pages:typeof res.pages==='number'?Math.max(1,res.pages):1});
   setPicked(prev=>prev.filter(id=>rows.some(item=>item.id===id&&!['offline','review','pending'].includes(item.status))));
   if(refreshFlag)setRefreshFlag(false);
  }).catch(err=>{
   if(!controller.signal.aborted)setError(err instanceof Error?err.message:'读取回收记录失败');
  }).finally(()=>{
   if(!controller.signal.aborted)setLoading(false);
  });
  return ()=>controller.abort();
 },[page,query,rev]);

 const selectable=data.items.filter(item=>!['offline','review','pending'].includes(item.status));
 const chosen=data.items.filter(item=>picked.includes(item.id));
 const reload=()=>{setRefreshFlag(true);setRev(v=>v+1);};

 const runBatch=async(recordIds:string[],action:'restore'|'delete'|'clear')=>{
  if(!recordIds.length||busy)return;
  setBusy(true);
  setError('');
  let token='';
  try{
   const preview=await fileOpLive({action:'preview-records',recordIds,recordAction:action});
   token=preview&&typeof preview.preview_token==='string'?preview.preview_token:'';
   const list=preview&&Array.isArray(preview.records)?preview.records:[];
   const eligible=list.filter((r):r is Record<string,unknown>=>Boolean(r)&&typeof r==='object'&&!Array.isArray(r)&&(r as Record<string,unknown>).eligible===true);
   if(!token||!eligible.length){
    const reasons=Array.from(new Set(list.flatMap(r=>r&&typeof r==='object'&&!Array.isArray(r)&&typeof (r as Record<string,unknown>).reason==='string'&&(r as Record<string,unknown>).reason?[(r as Record<string,unknown>).reason as string]:[])));
    setConfirmDeleteIds([]);
    setError(reasons.length?`无法执行：${reasons.slice(0,2).join('；')}`:'没有可安全执行的回收记录项。');
    return;
   }
   let okCount=0;
   const errors:string[]=[];
   for(const rec of eligible){
    const recId=typeof rec.id==='string'?rec.id:'';
    const recAction=typeof rec.action==='string'?rec.action:action;
    if(!recId)continue;
    try{
     const res=await fileOpLive({action:`${recAction}-record`,id:recId,confirmed:recAction==='delete',previewToken:token});
     if(res&&res.ok===true)okCount++;
    }catch(err){
     errors.push(err instanceof Error?err.message:'操作失败');
    }
   }
   setConfirmDeleteIds([]);
   setPicked([]);
   onChanged();
   reload();
   if(errors.length&&!okCount)setError(errors[0]);
   else if(errors.length)notify(`已完成 ${okCount} 项，失败 ${errors.length} 项（${errors[0]}）。`);
   else notify(action==='restore'?`已恢复 ${okCount} 个视频至原目录。`:action==='delete'?`已永久删除 ${okCount} 项。`:`已清除 ${okCount} 条回收记录。`);
  }catch(err){
   setError(err instanceof Error?err.message:'回收记录操作失败');
  }finally{
   if(token)void fileOpLive({action:'release-record-preview',previewToken:token}).catch(()=>{});
   setBusy(false);
  }
 };

 const deletePreviewItems=data.items.filter(item=>confirmDeleteIds.includes(item.id));
 const deleteBytes=deletePreviewItems.reduce((sum,item)=>sum+(item.size||0),0);

 return <Modal title={`回收记录${data.total?` (${data.total})`:''}`} onClose={()=>{if(!busy)onClose();}} wide>
  <div className="stack">
   <Notice>视频保存在 Windows 系统回收站，AVHub 不保存视频副本。恢复至原目录；永久删除仅处理精确匹配的项目（需在目录权限中开启「允许永久删除」）。</Notice>
   <div className="actions">
    <input aria-label="搜索回收记录" placeholder="搜索文件名或原目录" value={query} onChange={e=>{setQuery(e.target.value);setPage(1);}} style={{flex:1}}/>
    <Button disabled={busy||loading} onClick={reload}>核对回收站</Button>
    <Button disabled={busy} onClick={()=>void fileOpLive({action:'recycle-bin'}).catch(err=>notify(err instanceof Error?err.message:'无法打开系统回收站'))}>打开系统回收站</Button>
   </div>
   {error&&<Notice tone="error">{error}{/永久删除权限|目录.*权限/.test(error)&&<Button onClick={()=>{onClose();onOpenPermissions();}}>前往开启权限</Button>}</Notice>}
   {data.items.length>0&&<div className="result-bar">
    <span>已选 {chosen.length} / {selectable.length} 项（本页）</span>
    <div className="actions">
     <Button disabled={busy||loading||!selectable.length} onClick={()=>setPicked(selectable.map(i=>i.id))}>全选本页</Button>
     <Button disabled={busy||loading||!selectable.length} onClick={()=>setPicked(prev=>selectable.filter(i=>!prev.includes(i.id)).map(i=>i.id))}>反选本页</Button>
     <Button disabled={busy||!chosen.length} onClick={()=>setPicked([])}>取消选择</Button>
     {chosen.some(i=>i.status==='available')&&<Button className="primary" disabled={busy} onClick={()=>void runBatch(chosen.filter(i=>i.status==='available').map(i=>i.id),'restore')}>恢复所选</Button>}
     {chosen.some(i=>i.status==='available')&&<Button className="danger" disabled={busy} onClick={()=>setConfirmDeleteIds(chosen.map(i=>i.id))}>永久删除所选</Button>}
     {chosen.length>0&&chosen.every(i=>['restored','missing','deleted'].includes(i.status))&&<Button disabled={busy} onClick={()=>void runBatch(chosen.map(i=>i.id),'clear')}>清除所选记录</Button>}
    </div>
   </div>}
   {confirmDeleteIds.length>0&&<Notice tone="error">确认永久删除这 {confirmDeleteIds.length} 项（{formatBytes(deleteBytes)}）？删除后无法通过 Windows 系统回收站恢复。<Button className="danger" disabled={busy} onClick={()=>void runBatch(confirmDeleteIds,'delete')}>确认永久删除</Button><Button disabled={busy} onClick={()=>setConfirmDeleteIds([])}>取消</Button></Notice>}
   {loading&&!data.items.length?<Notice>正在核对系统回收站…</Notice>:!data.items.length?<Empty title="暂无回收记录">仅在启用目录权限并移入系统回收站后产生记录。</Empty>:<div className="stack">
    {data.items.map(rec=>{
     const disabled=busy||loading||['offline','review','pending'].includes(rec.status);
     return <div className="panel" key={rec.id}>
      <div className="section-heading">
       <label className="checkbox-line"><input type="checkbox" disabled={disabled} checked={picked.includes(rec.id)} onChange={e=>setPicked(prev=>e.target.checked?[...new Set([...prev,rec.id])]:prev.filter(id=>id!==rec.id))}/><strong>{rec.title}</strong></label>
       <Badge tone={rec.status==='available'?'green':rec.status==='deleted'||rec.status==='missing'?'amber':undefined}>{recentStatusLabels[rec.status]||rec.status}</Badge>
      </div>
      <p>{rec.source}</p>
      <small>{formatBytes(rec.size)}{rec.created_at?` · ${new Date(rec.created_at*1000).toLocaleString('zh-CN')}`:''}</small>
      {rec.error&&<p>{rec.error}</p>}
      <div className="actions">
       {rec.status==='available'&&<><Button className="primary" disabled={busy} onClick={()=>void runBatch([rec.id],'restore')}>恢复原目录</Button><Button className="danger" disabled={busy} onClick={()=>setConfirmDeleteIds([rec.id])}>永久删除</Button></>}
       {['restored','missing','deleted'].includes(rec.status)&&<Button disabled={busy} onClick={()=>void runBatch([rec.id],'clear')}>清除记录</Button>}
       {rec.can_recheck&&<Button disabled={busy} onClick={async()=>{setBusy(true);try{await fileOpLive({action:'recheck-record',id:rec.id});onChanged();reload();}catch(err){setError(err instanceof Error?err.message:'核对失败');}finally{setBusy(false);}}}>核对结果</Button>}
      </div>
     </div>;
    })}
   </div>}
   {data.pages>1&&<div className="pagination"><Button disabled={busy||page<=1} onClick={()=>setPage(p=>p-1)}>上一页</Button><span>{data.page} / {data.pages}</span><Button disabled={busy||page>=data.pages} onClick={()=>setPage(p=>p+1)}>下一页</Button></div>}
  </div>
 </Modal>;
}

const RENAME_TEMPLATES=[
 {label:'Emby / Jellyfin 标准',value:'{title} ({year}) [{resolution}]'},
 {label:'全规格收藏',value:'{title} ({year}) [{resolution} {codec} {hdr}]'},
 {label:'番号 标题',value:'{number} {title}'},
 {label:'番号 [演员] 标题',value:'{number} [{actor}] {title}'},
 {label:'[片商] 番号 标题',value:'[{maker}] {number} {title}'},
 {label:'保留原名（仅清洗）',value:'{orig}'},
] as const;

const WINDOWS_RESERVED_NAME=/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

function sanitizeStem(raw:string,maxLen=160){
 return raw.replace(/[<>:"/\\|?*\x00-\x1f]/g,' ').replace(/\s+/g,' ').replace(/[. ]+$/,'').trim().slice(0,maxLen);
}

function resolutionTag(raw:string){
 const w=Number(raw.split(/[×x]/i)[0]||0);
 if(w>=7680)return '8K';
 if(w>=3840)return '4K';
 if(w>=2560)return '2K';
 if(w>=1920)return 'FHD';
 if(w>=1280)return 'HD';
 return w>0?'SD':'';
}

export function renderRenameTemplate(template:string,m:Media,options?:{findText?:string;replaceText?:string;maxLen?:number;stripAds?:boolean}){
 const number=m.mediaType==='jav'?m.number:'';
 const title=(m.localizedTitle||m.title||'').trim();
 const actor=m.cast.slice(0,2).map(a=>a.name).join(' ');
 const year=m.year?String(m.year):'';
 const maker=m.mediaType==='jav'?m.maker:'';
 const label=m.mediaType==='jav'?m.label:'';
 const series=m.mediaType==='jav'?m.seriesName:'';
 const date=m.mediaType==='jav'?m.releaseDate:'';
 const resolution=m.technical.resolution&&m.technical.resolution!=='未提供'?resolutionTag(m.technical.resolution):'';
 const codec=m.technical.video&&m.technical.video!=='未提供'?m.technical.video.split('·')[0].trim().toUpperCase():'';
 const hdr=/hdr|pq|hlg|smpte2084|dolby/i.test(m.technical.color||'')?'HDR':'';
 const fn=m.filename||'';
 const dot=fn.lastIndexOf('.');
 let orig=dot>0?fn.slice(0,dot):fn;
 if(options?.stripAds){
  orig=orig
   .replace(/(?:\[[^\]]*(?:\.com|\.net|\.org|\.cc|\.tv|\.xyz|hhd800|javdb|sis001|98t|1024)[^\]]*\]|【[^】]*(?:\.com|\.net|\.org|广告|首发|论坛)[^】]*】)/gi,' ')
   .replace(/^[a-z0-9.-]+\.(?:com|net|org|cc|tv|xyz)\s*[@\-_]+\s*/i,'')
   .replace(/\s{2,}/g,' ')
   .trim();
 }
 let replaced=template
  .replace(/\{number\}/g,number)
  .replace(/\{title\}/g,title)
  .replace(/\{actor\}/g,actor)
  .replace(/\{year\}/g,year)
  .replace(/\{maker\}/g,maker)
  .replace(/\{label\}/g,label)
  .replace(/\{series\}/g,series)
  .replace(/\{date\}/g,date)
  .replace(/\{resolution\}/g,resolution)
  .replace(/\{codec\}/g,codec)
  .replace(/\{hdr\}/g,hdr)
  .replace(/\{orig\}/g,orig);
 if(options?.findText){
  replaced=replaced.split(options.findText).join(options.replaceText??'');
 }
 replaced=replaced
  .replace(/\[\s*\]/g,'')
  .replace(/\(\s*\)/g,'')
  .replace(/\s+\]/g,']')
  .replace(/\[\s+/g,'[')
  .replace(/\s+-\s*$/g,'')
  .replace(/^\s*-\s+/g,'');
 return sanitizeStem(replaced,options?.maxLen??160);
}

export function LiveBatchRenameModal({mediaList,onDone,onClose}:{mediaList:Media[];onDone:(summary:{ok:number;failed:number;errors:string[];renamed:{id:number;oldStem:string;newStem:string}[]})=>void;onClose:()=>void}){
 const [template,setTemplate]=useState(()=>{
  try{return localStorage.getItem('cinema-os-v2:rename-template')||'{number} {title}';}catch{return '{number} {title}';}
 });
 const [findText,setFindText]=useState('');
 const [replaceText,setReplaceText]=useState('');
 const [stripAds,setStripAds]=useState(true);
 const [autoTruncate,setAutoTruncate]=useState(true);
 const [statusFilter,setStatusFilter]=useState<'all'|'ready'|'conflict'|'skip'>('all');
 const [excluded,setExcluded]=useState<Record<string,boolean>>({});
 const [busy,setBusy]=useState(false);
 const [progress,setProgress]=useState({done:0,total:0});
 const [error,setError]=useState('');

 const updateTemplate=(next:string)=>{
  setTemplate(next);
  try{localStorage.setItem('cinema-os-v2:rename-template',next);}catch{}
 };

 const previewRows=useMemo(()=>{
  const folderCounts=new Map<string,number>();
  const draft=mediaList.map(m=>{
   const id=m.nativeData?.mediaId??0;
   const filename=m.filename||'';
   const dot=filename.lastIndexOf('.');
   const oldStem=dot>0?filename.slice(0,dot):filename;
   const ext=dot>0?filename.slice(dot):'';
   const maxStem=autoTruncate?Math.max(40,Math.min(140,240-(m.folder.length+1+ext.length))):160;
   const nextStem=renderRenameTemplate(template,m,{findText,replaceText,maxLen:maxStem,stripAds});
   const fullLen=m.folder.length+1+nextStem.length+ext.length;
   const key=`${m.folder.toLowerCase()}::${nextStem.toLowerCase()}${ext.toLowerCase()}`;
   if(nextStem&&!excluded[m.id])folderCounts.set(key,(folderCounts.get(key)??0)+1);
   return {m,id,oldStem,ext,nextStem,fullLen,key};
  });
  return draft.map(row=>{
   let status:'ready'|'skip'|'conflict'='ready';
   let reason='';
   if(excluded[row.m.id]){status='skip';reason='已取消勾选';}
   else if(!row.id||row.m.fileState==='missing'){status='skip';reason='文件缺失或不可用';}
   else if(!row.nextStem){status='conflict';reason='生成文件名为空';}
   else if(WINDOWS_RESERVED_NAME.test(row.nextStem)){status='conflict';reason='Windows 保留文件名';}
   else if(row.fullLen>245){status='conflict';reason=`路径过长 (${row.fullLen} 字)`;}
   else if(row.nextStem===row.oldStem){status='skip';reason='与原名一致';}
   else if((folderCounts.get(row.key)??0)>1){status='conflict';reason='同目录重名冲突';}
   return {...row,status,reason};
  });
 },[mediaList,template,findText,replaceText,stripAds,autoTruncate,excluded]);

 const readyRows=previewRows.filter(r=>r.status==='ready');
 const conflictCount=previewRows.filter(r=>r.status==='conflict').length;
 const skipCount=previewRows.filter(r=>r.status==='skip').length;
 const visibleRows=statusFilter==='all'?previewRows:previewRows.filter(r=>r.status===statusFilter);

 const execute=async()=>{
  if(!readyRows.length||busy)return;
  setBusy(true);setError('');setProgress({done:0,total:readyRows.length});
  let ok=0;
  const errors:string[]=[];
  const renamed:{id:number;oldStem:string;newStem:string}[]=[];
  try{
   for(let i=0;i<readyRows.length;i++){
    const row=readyRows[i];
    try{
     await fileOpLive({action:'rename',id:row.id,stem:row.nextStem});
     ok++;
     renamed.push({id:row.id,oldStem:row.oldStem,newStem:row.nextStem});
    }catch(err){
     errors.push(`${row.oldStem}：${err instanceof Error?err.message:'重命名失败'}`);
    }
    setProgress({done:i+1,total:readyRows.length});
   }
   onDone({ok,failed:errors.length,errors,renamed});
   onClose();
  }catch(err){
   setError(err instanceof Error?err.message:'批量整理命名失败');
  }finally{
   setBusy(false);
  }
 };

 return <Modal title={`智能片库整理引擎 · Dry-Run 预检（已选 ${mediaList.length} 项）`} onClose={()=>{if(!busy)onClose();}} wide>
  <div className="stack">
   <Notice>扩展名锁定不变；强制先 Dry-Run 差异预览并检测重名与 Windows 路径长度上限，严格遵守各目录「允许重命名」授权，不覆盖现有文件，完成后支持一键全部撤销。</Notice>
   <div className="hub-chips">
    {RENAME_TEMPLATES.map(t=><button key={t.label} type="button" className={`hub-chip ${template===t.value?'is-active':''}`} onClick={()=>updateTemplate(t.value)}>{t.label}</button>)}
    <button type="button" className={`hub-chip ${template==='{orig}'?'is-active':''}`} onClick={()=>{setStripAds(true);updateTemplate('{orig}');}}>仅清广告前缀</button>
   </div>
   <label>归档命名模板（支持 {'{number}'} {'{title}'} {'{actor}'} {'{year}'} {'{maker}'} {'{label}'} {'{series}'} {'{date}'} {'{resolution}'} {'{codec}'} {'{hdr}'} {'{orig}'}）
    <input value={template} onChange={e=>updateTemplate(e.target.value)} maxLength={140} placeholder="例如：{title} ({year}) [{resolution} {codec}]"/>
   </label>
   <div className="clip-time-row">
    <label>清洗查找文本（可选）<input value={findText} onChange={e=>setFindText(e.target.value)} maxLength={80} placeholder="如广告前缀或多余标记"/></label>
    <label>替换为<input value={replaceText} onChange={e=>setReplaceText(e.target.value)} maxLength={80} placeholder="留空表示移除"/></label>
   </div>
   <div className="actions" style={{justifyContent:'space-between'}}>
    <div className="tabs" role="tablist" aria-label="Dry-Run 状态筛选">
     <Button aria-pressed={statusFilter==='all'} onClick={()=>setStatusFilter('all')}>全部 ({previewRows.length})</Button>
     <Button aria-pressed={statusFilter==='ready'} onClick={()=>setStatusFilter('ready')}>可执行 ({readyRows.length})</Button>
     <Button aria-pressed={statusFilter==='conflict'} onClick={()=>setStatusFilter('conflict')}>冲突拦截 ({conflictCount})</Button>
     <Button aria-pressed={statusFilter==='skip'} onClick={()=>setStatusFilter('skip')}>跳过 ({skipCount})</Button>
    </div>
    <div className="actions">
     <label className="checkbox-line"><input type="checkbox" checked={stripAds} onChange={e=>setStripAds(e.target.checked)}/>智能清除广告/网址前缀</label>
     <label className="checkbox-line"><input type="checkbox" checked={autoTruncate} onChange={e=>setAutoTruncate(e.target.checked)}/>超长路径自动安全截断</label>
    </div>
   </div>
   {error&&<Notice tone="error">{error}</Notice>}
   <div className="table-wrap" style={{maxHeight:'320px',overflowY:'auto'}}>
    <table>
     <thead><tr><th>选</th><th>原文件名</th><th>Dry-Run 预览新文件名</th><th>预检状态</th></tr></thead>
     <tbody>
      {visibleRows.map(row=><tr key={row.m.id}>
       <td><input type="checkbox" aria-label={`包含 ${row.oldStem}`} checked={!excluded[row.m.id]} onChange={e=>setExcluded(prev=>({...prev,[row.m.id]:!e.target.checked}))}/></td>
       <td><small>{row.oldStem}{row.ext}</small></td>
       <td><strong>{row.nextStem?`${row.nextStem}${row.ext}`:'—'}</strong></td>
       <td><Badge tone={row.status==='ready'?'green':row.status==='conflict'?'amber':''}>{row.status==='ready'?'可执行':row.reason}</Badge></td>
      </tr>)}
     </tbody>
    </table>
   </div>
   <div className="dialog-actions">
    <span className="muted-inline">{busy?`正在执行 ${progress.done} / ${progress.total}…`:`可执行 ${readyRows.length} 项 · 跳过 ${skipCount} 项${conflictCount?` · 冲突拦截 ${conflictCount} 项`:''}`}</span>
    <Button type="button" disabled={busy} onClick={onClose}>取消</Button>
    <Button type="button" className="primary" disabled={busy||!readyRows.length} onClick={()=>void execute()}>{busy?`执行中 (${progress.done}/${progress.total})…`:`确认归档重命名 (${readyRows.length})`}</Button>
   </div>
  </div>
 </Modal>;
}
