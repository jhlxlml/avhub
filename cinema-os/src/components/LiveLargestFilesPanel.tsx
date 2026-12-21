import {useEffect,useState} from 'react';
import {ArrowUpRight,FolderOpen,RefreshCw,Trash2} from 'lucide-react';
import {Badge,Button,Empty,Modal,Notice,SectionTitle} from './ui';
import {clearLivePreviewCache,fetchLiveLargestMedia,fetchLivePreviewCache,fileOpLive,formatBytes,runLiveMediaAction,type LiveLargestItem,type LivePreviewCacheStats} from '../services/LiveCatalog';

export function LiveLargestFilesPanel({active,roots,revision,onReload,onOpenMedia,notify}:{active:boolean;roots:readonly {id:number;path:string}[];revision:number;onReload:()=>void;onOpenMedia?:(mediaId:number)=>void;notify:(msg:string)=>void}){
 const [mode,setMode]=useState<'largest'|'short'>('largest');
 const [watchStatus,setWatchStatus]=useState<'all'|'watched'|'unwatched'>('all');
 const [rootId,setRootId]=useState<number|undefined>(undefined);
 const [items,setItems]=useState<LiveLargestItem[]>([]);
 const [totalBytes,setTotalBytes]=useState(0);
 const [cacheStats,setCacheStats]=useState<LivePreviewCacheStats|null>(null);
 const [clearingCache,setClearingCache]=useState(false);
 const [loading,setLoading]=useState(false);
 const [busy,setBusy]=useState(false);
 const [tick,setTick]=useState(0);
 const [confirmRecycle,setConfirmRecycle]=useState<LiveLargestItem|null>(null);

 useEffect(()=>{
  if(!active)return;
  const controller=new AbortController();
  setLoading(true);
  void Promise.all([
   fetchLiveLargestMedia(watchStatus,rootId,50,controller.signal,mode).then(res=>{
    if(!controller.signal.aborted){setItems(res.items);setTotalBytes(res.total_bytes);}
   }).catch(()=>{}),
   fetchLivePreviewCache(controller.signal).then(res=>{
    if(!controller.signal.aborted)setCacheStats(res);
   }).catch(()=>{}),
  ]).finally(()=>{
   if(!controller.signal.aborted)setLoading(false);
  });
  return ()=>controller.abort();
 },[active,mode,watchStatus,rootId,revision,tick]);

 const resLabel=(w:number,h:number)=>{const s=Math.min(w,h);return s>=4320?'8K':s>=2160?'4K':s>=1440?'2K':s>=1080?'1080P':s>=720?'720P':s>0?'SD':'-';};

 const clearableBytes=(cacheStats?.hover_previews.bytes??0)+(cacheStats?.storyboards.bytes??0)+(cacheStats?.native_captures.bytes??0)+(cacheStats?.ai_temp.bytes??0);
 const clearableFiles=(cacheStats?.hover_previews.files??0)+(cacheStats?.storyboards.files??0)+(cacheStats?.native_captures.files??0)+(cacheStats?.ai_temp.files??0);
 const cacheBuckets=cacheStats?[
  {label:'缩略图索引',files:cacheStats.thumbs.files,bytes:cacheStats.thumbs.bytes,clearable:false},
  {label:'作品画廊',files:cacheStats.gallery.files,bytes:cacheStats.gallery.bytes,clearable:false},
  {label:'时间轴预览',files:cacheStats.storyboards.files,bytes:cacheStats.storyboards.bytes,clearable:true},
  {label:'悬停预览',files:cacheStats.hover_previews.files,bytes:cacheStats.hover_previews.bytes,clearable:true},
  {label:'临时抓帧/AI 缓存',files:cacheStats.native_captures.files+cacheStats.ai_temp.files,bytes:cacheStats.native_captures.bytes+cacheStats.ai_temp.bytes,clearable:true},
 ]:[];
 const totalCacheBytes=cacheBuckets.reduce((s,b)=>s+b.bytes,0);
 const fmtDur=(sec:number)=>{const s=Math.max(0,Math.round(sec));const m=Math.floor(s/60);return m?`${m}:${String(s%60).padStart(2,'0')}`:`${s} 秒`;};

 return <>
  {cacheStats&&<article className="panel" style={{marginBottom:'14px'}}>
   <div className="section-heading">
    <div>
     <h3>应用自有缓存治理 <Badge>{formatBytes(totalCacheBytes)||'0 B'}</Badge></h3>
     <p>仅统计应用自有缓存目录，清理操作只移除可再生预览与临时抓帧，绝不触碰原视频、自定义封面与已保存字幕。</p>
    </div>
    <div className="actions">
     <Button disabled={clearingCache||clearableFiles===0} onClick={async()=>{
      setClearingCache(true);
      try{
       const res=await clearLivePreviewCache();
       const removed=Number(res.removed??0),freed=Number(res.freed_bytes??0);
       setTick(v=>v+1);
       notify(removed>0?`已清理 ${removed} 份可再生缓存，释放 ${formatBytes(freed)||'0 B'}（原片、封面与字幕未受影响）。`:'当前没有可清理的可再生缓存。');
      }catch(err){notify(err instanceof Error?err.message:'清理缓存失败');}
      finally{setClearingCache(false);}
     }}><Trash2 size={14}/>{clearingCache?'清理中…':`一键瘦身 (${formatBytes(clearableBytes)||'0 B'})`}</Button>
    </div>
   </div>
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(160px,1fr))',gap:'10px',marginTop:'10px'}}>
    {cacheBuckets.map(b=>{
     const pct=totalCacheBytes>0?Math.max(b.bytes>0?3:0,Math.round((b.bytes/totalCacheBytes)*100)):0;
     return <div key={b.label} style={{padding:'10px 12px',borderRadius:'10px',background:'color-mix(in srgb, var(--bg) 42%, var(--surface))'}}>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:'6px',fontSize:'12.5px'}}>
       <strong>{b.label}</strong>
       <span style={{color:'var(--muted)'}}>{formatBytes(b.bytes)||'0 B'}</span>
      </div>
      <div style={{height:'4px',borderRadius:'999px',background:'color-mix(in srgb, var(--text) 8%, transparent)',overflow:'hidden',margin:'7px 0 5px'}}>
       <div style={{height:'100%',width:`${pct}%`,borderRadius:'999px',background:b.clearable?'var(--accent)':'color-mix(in srgb, var(--text) 35%, transparent)'}}/>
      </div>
      <small style={{fontSize:'11.5px',color:'var(--muted)'}}>{b.files} 个文件 · {b.clearable?'可安全清理':'常驻索引'}</small>
     </div>;
    })}
   </div>
  </article>}
  <SectionTitle title={mode==='short'?`疑似样本 / 极短片 ≤60s (${items.length})`:`空间占用排行 Top ${items.length || 50}`}>
   <div className="actions">
    <div className="tabs" role="group" aria-label="空间筛查模式">
     <Button aria-pressed={mode==='largest'} onClick={()=>setMode('largest')}>大文件排行</Button>
     <Button aria-pressed={mode==='short'} onClick={()=>setMode('short')}>疑似样本 (&le;60s)</Button>
    </div>
    <div className="tabs" role="group" aria-label="按观看状态筛选大文件">
     {([['all','全部'],['watched','已看完'],['unwatched','未看']] as const).map(([v,lbl])=><Button key={v} aria-pressed={watchStatus===v} onClick={()=>setWatchStatus(v)}>{lbl}</Button>)}
    </div>
    {roots.length>1&&<select aria-label="按目录筛选大文件" value={rootId===undefined?'':String(rootId)} onChange={e=>setRootId(e.target.value===''?undefined:Number(e.target.value))}><option value="">全部目录</option>{roots.map(r=><option key={r.id} value={r.id}>{r.path}</option>)}</select>}
    <Button disabled={loading} onClick={()=>setTick(v=>v+1)}><RefreshCw size={14}/>刷新</Button>
   </div>
  </SectionTitle>
  {items.length>0&&<Notice>{mode==='short'?`共筛选出 ${items.length} 个时长不超过 60 秒的极短视频（合计 ${formatBytes(totalBytes)}），常见于下载残留样本或片头；移入回收站严格遵循目录权限授权。`:`当前榜单前 ${items.length} 部影片共占用 ${formatBytes(totalBytes)} 磁盘空间；移入回收站严格遵循各目录写权限授权，不会静默永久删除。`}</Notice>}
  {loading&&!items.length?<div className="skeleton"/>:!items.length?<Empty title={mode==='short'?'未发现 ≤60 秒的极短片':'暂无匹配的大文件'}>切换上方筛选条件或扫描媒体目录后查看。</Empty>:<div className="table-wrap">
   <table>
    <thead><tr><th>#</th><th>作品</th><th>{mode==='short'?'时长 / 体积':'体积'}</th><th>规格 / 码率</th><th>状态</th><th>操作</th></tr></thead>
    <tbody>
     {items.map((item,idx)=><tr key={item.id}>
      <td><small>{idx+1}</small></td>
      <td><div className="stack" style={{gap:'2px'}}><strong title={item.path}>{item.title}</strong><small style={{color:'var(--muted)'}}>{item.name}</small></div></td>
      <td><strong>{mode==='short'?`${fmtDur(item.duration)} · ${formatBytes(item.size)}`:formatBytes(item.size)}</strong></td>
      <td><span>{resLabel(item.width,item.height)}{item.ext?` · ${item.ext}`:''}{item.bitrate_mbps>0?` · ${item.bitrate_mbps} Mbps`:''}</span></td>
      <td><div className="actions">{item.watched&&<Badge tone="green">已看</Badge>}{item.favorite&&<Badge tone="amber">收藏</Badge>}{!item.watched&&!item.favorite&&<Badge>未看</Badge>}</div></td>
      <td><div className="actions">
       {onOpenMedia&&<Button onClick={()=>onOpenMedia(item.id)}><ArrowUpRight size={13}/>详情</Button>}
       <Button aria-label={`在资源管理器中显示 ${item.name}`} title="定位文件" onClick={()=>void runLiveMediaAction(item.id,'reveal').catch(err=>notify(err instanceof Error?err.message:'无法定位文件'))}><FolderOpen size={13}/></Button>
       <Button className="danger" disabled={busy} aria-label={`移入回收站 ${item.name}`} title="移入系统回收站" onClick={()=>setConfirmRecycle(item)}><Trash2 size={13}/></Button>
      </div></td>
     </tr>)}
    </tbody>
   </table>
  </div>}
  {confirmRecycle&&<Modal title="确认移入系统回收站" onClose={()=>setConfirmRecycle(null)}>
   <div className="stack">
    <p>将「<strong>{confirmRecycle.title}</strong>」（{formatBytes(confirmRecycle.size)}）移入 Windows 系统回收站？可在「回收记录」中随时恢复。</p>
    <div className="dialog-actions">
     <Button type="button" disabled={busy} onClick={()=>setConfirmRecycle(null)}>取消</Button>
     <Button type="button" className="danger" disabled={busy} onClick={async()=>{
      setBusy(true);
      try{
       const res=await fileOpLive({action:'recycle',id:confirmRecycle.id});
       if(!res||res.ok!==true)throw new Error('回收结果未确认，请核对回收记录');
       setConfirmRecycle(null);setTick(v=>v+1);onReload();
       notify(`已将「${confirmRecycle.title}」移入系统回收站。`);
      }catch(err){notify(err instanceof Error?err.message:'回收失败（请检查该目录是否已开启允许回收权限）');}
      finally{setBusy(false);}
     }}>确认移入回收站</Button>
    </div>
   </div>
  </Modal>}
 </>;
}
