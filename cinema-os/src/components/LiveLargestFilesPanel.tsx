import {useEffect,useState} from 'react';
import {ArrowUpRight,FolderOpen,RefreshCw,Trash2} from 'lucide-react';
import {Badge,Button,Empty,Modal,Notice,SectionTitle} from './ui';
import {fetchLiveLargestMedia,fileOpLive,formatBytes,runLiveMediaAction,type LiveLargestItem} from '../services/LiveCatalog';

export function LiveLargestFilesPanel({active,roots,revision,onReload,onOpenMedia,notify}:{active:boolean;roots:readonly {id:number;path:string}[];revision:number;onReload:()=>void;onOpenMedia?:(mediaId:number)=>void;notify:(msg:string)=>void}){
 const [watchStatus,setWatchStatus]=useState<'all'|'watched'|'unwatched'>('all');
 const [rootId,setRootId]=useState<number|undefined>(undefined);
 const [items,setItems]=useState<LiveLargestItem[]>([]);
 const [totalBytes,setTotalBytes]=useState(0);
 const [loading,setLoading]=useState(false);
 const [busy,setBusy]=useState(false);
 const [tick,setTick]=useState(0);
 const [confirmRecycle,setConfirmRecycle]=useState<LiveLargestItem|null>(null);

 useEffect(()=>{
  if(!active)return;
  const controller=new AbortController();
  setLoading(true);
  void fetchLiveLargestMedia(watchStatus,rootId,50,controller.signal).then(res=>{
   if(!controller.signal.aborted){setItems(res.items);setTotalBytes(res.total_bytes);}
  }).catch(()=>{}).finally(()=>{
   if(!controller.signal.aborted)setLoading(false);
  });
  return ()=>controller.abort();
 },[active,watchStatus,rootId,revision,tick]);

 const resLabel=(w:number,h:number)=>{const s=Math.min(w,h);return s>=4320?'8K':s>=2160?'4K':s>=1440?'2K':s>=1080?'1080P':s>=720?'720P':s>0?'SD':'-';};

 return <>
  <SectionTitle title={`空间占用排行 Top ${items.length || 50}`}>
   <div className="actions">
    <div className="tabs" role="group" aria-label="按观看状态筛选大文件">
     {([['all','全部'],['watched','已看完'],['unwatched','未看']] as const).map(([v,lbl])=><Button key={v} aria-pressed={watchStatus===v} onClick={()=>setWatchStatus(v)}>{lbl}</Button>)}
    </div>
    {roots.length>1&&<select aria-label="按目录筛选大文件" value={rootId===undefined?'':String(rootId)} onChange={e=>setRootId(e.target.value===''?undefined:Number(e.target.value))}><option value="">全部目录</option>{roots.map(r=><option key={r.id} value={r.id}>{r.path}</option>)}</select>}
    <Button disabled={loading} onClick={()=>setTick(v=>v+1)}><RefreshCw size={14}/>刷新</Button>
   </div>
  </SectionTitle>
  {items.length>0&&<Notice>当前榜单前 {items.length} 部影片共占用 <strong>{formatBytes(totalBytes)}</strong> 磁盘空间；移入回收站严格遵循各目录写权限授权，不会静默永久删除。</Notice>}
  {loading&&!items.length?<div className="skeleton"/>:!items.length?<Empty title="暂无匹配的大文件">切换上方筛选条件或扫描媒体目录后查看。</Empty>:<div className="table-wrap">
   <table>
    <thead><tr><th>#</th><th>作品</th><th>体积</th><th>规格 / 码率</th><th>状态</th><th>操作</th></tr></thead>
    <tbody>
     {items.map((item,idx)=><tr key={item.id}>
      <td><small>{idx+1}</small></td>
      <td><div className="stack" style={{gap:'2px'}}><strong title={item.path}>{item.title}</strong><small style={{color:'var(--muted)'}}>{item.name}</small></div></td>
      <td><strong>{formatBytes(item.size)}</strong></td>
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
