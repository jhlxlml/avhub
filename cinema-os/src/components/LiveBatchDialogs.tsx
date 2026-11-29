import {useEffect,useRef,useState} from 'react';
import {Badge,Button,Empty,Modal,Notice} from './ui';
import {fileOpLive,getLiveRecycleRecords} from '../services/LiveCatalog';

function formatBytes(bytes:number){
 if(!Number.isFinite(bytes)||bytes<=0)return '大小未知';
 const units=['B','KB','MB','GB','TB'];
 let v=bytes,i=0;
 while(v>=1024&&i<units.length-1){v/=1024;i++;}
 return `${v.toFixed(v>=10||i===0?0:1)} ${units[i]}`;
}

export function LiveBulkEditModal({ids,initialFocus,onApply,onClose}:{ids:number[];initialFocus?:'add'|'remove';onApply:(payload:{media_ids:number[];changes?:{kind?:'video'|'movie'|'episode';series_title?:string;season?:number;rating?:number|null};favorite?:boolean;watched?:boolean;add_tags?:string[];remove_tags?:string[]})=>Promise<void>;onClose:()=>void}){
 const [kind,setKind]=useState('');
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
