import {useEffect,useState} from 'react';
import {Activity,ArrowUpRight,Check,CheckCircle2,Copy,FolderSync,RefreshCw,RotateCcw,Smartphone,Sparkles,XCircle} from 'lucide-react';
import {Badge,Button,Empty,Modal} from './ui';
import {generateQrMatrix,qrMatrixToSvgPath} from '../lib/qrcode';
import {cancelLiveAiSubtitle,getLiveAiSubtitleStatus,retryLiveAiSubtitleTranslate,runLiveCompanion,type LiveAiSubtitleJob,type LiveCompanionStatus,type LiveScanStatus} from '../services/LiveCatalog';

export function BackgroundTaskCenterModal({
 scan,
 onStartScan,
 onOpenManagement,
 onOpenMediaId,
 onClose,
 notify,
}:{
 scan:LiveScanStatus|null;
 onStartScan:()=>void;
 onOpenManagement:()=>void;
 onOpenMediaId:(mediaId:number)=>void;
 onClose:()=>void;
 notify:(msg:string)=>void;
}){
 const [jobs,setJobs]=useState<LiveAiSubtitleJob[]>([]);
 const [loading,setLoading]=useState(true);
 const [busyId,setBusyId]=useState('');
 const [companion,setCompanion]=useState<LiveCompanionStatus>({running:false,port:null,pin:'',urls:[]});
 const [companionBusy,setCompanionBusy]=useState(false);
 const [companionUrlIdx,setCompanionUrlIdx]=useState(0);
 const [copied,setCopied]=useState(false);

 const refresh=async()=>{
  try{
   const [subSt,compSt]=await Promise.all([
    getLiveAiSubtitleStatus().catch(()=>null),
    runLiveCompanion('status').catch(()=>({running:false,port:null,pin:'',urls:[]})),
   ]);
   if(subSt)setJobs(subSt.jobs);
   setCompanion(compSt);
  }finally{setLoading(false);}
 };

 useEffect(()=>{
  void refresh();
  const timer=window.setInterval(()=>{void refresh();},2500);
  return ()=>window.clearInterval(timer);
 },[]);

 const scanRunning=Boolean(scan&&['discovering','scanning','running','cancelling'].includes(scan.status));
 const scanPct=scan&&scan.total>0?Math.min(100,Math.round((scan.scanned/scan.total)*100)):0;
 const activeJobs=jobs.filter(j=>['queued','extracting','transcribing','translating'].includes(j.status));
 const recentJobs=jobs.filter(j=>!['queued','extracting','transcribing','translating'].includes(j.status)).slice(0,12);

 return <Modal wide title="后台任务中心" onClose={onClose}>
  <div className="hub-modal">
   <section className="hub-section-card">
    <div className="hub-toolbar">
     <div className="hub-row-head">
      <FolderSync size={16}/>
      <strong>媒体库扫描</strong>
      <Badge tone={scanRunning?'amber':scan?.status==='error'?'red':'green'}>
       {scanRunning?'扫描中':scan?.status==='error'?'异常':'就绪'}
      </Badge>
     </div>
     <div className="actions">
      <Button disabled={scanRunning} onClick={onStartScan}><RefreshCw size={13} className={scanRunning?'icon-spin':''}/>{scanRunning?'扫描中…':'立即扫描'}</Button>
      <Button onClick={()=>{onClose();onOpenManagement();}}>媒体管理</Button>
     </div>
    </div>
    {scan&&<div className="hub-row-sub" style={{marginTop:0}}>
     {scanRunning?`已扫描 ${scan.scanned} / ${scan.total||'…'}（${scanPct}%）· 更新 ${scan.updated} · 错误 ${scan.errors}`
      :scan.scanned>0?`上次扫描：共 ${scan.scanned} 项 · 更新 ${scan.updated} · 错误 ${scan.errors}`
      :'当前无进行中的目录扫描任务'}
    </div>}
   </section>

   <section className="hub-section-card">
    <div className="hub-toolbar">
     <div className="hub-row-head">
      <Smartphone size={16}/>
      <strong>局域网手机伴侣</strong>
      <Badge tone={companion.running?'green':undefined}>{companion.running?`运行中 · 端口 ${companion.port??''}`:'未开启'}</Badge>
     </div>
     <div className="actions">
      {companion.running&&<Badge tone="amber">PIN {companion.pin}</Badge>}
      <Button className={companion.running?'danger':'primary'} disabled={companionBusy} onClick={async()=>{
       setCompanionBusy(true);
       try{
        const next=await runLiveCompanion(companion.running?'stop':'start');
        setCompanion(next);
        notify(next.running?'局域网手机伴侣已开启，可直接扫码或复制地址连接。':'局域网手机伴侣已停止。');
       }catch(err){notify(err instanceof Error?err.message:'切换局域网伴侣失败');}
       finally{setCompanionBusy(false);}
      }}>{companion.running?'停止':'快速开启'}</Button>
     </div>
    </div>
    {companion.running&&(()=>{
     const safeIdx=Math.min(companionUrlIdx,Math.max(0,companion.urls.length-1));
     const target=(companion.urls[safeIdx]||companion.urls[0])||`http://127.0.0.1:${companion.port??''}/?pin=${companion.pin}`;
     const matrix=generateQrMatrix(target);
     const copyUrl=()=>{
      const done=()=>{setCopied(true);window.setTimeout(()=>setCopied(false),1800);notify('已复制手机直连地址（含配对码，打开即自动登录）。');};
      if(navigator.clipboard?.writeText){
       void navigator.clipboard.writeText(target).then(done).catch(()=>notify('无法写入剪贴板'));
      }else{
       const ta=document.createElement('textarea');
       ta.value=target;
       ta.style.position='fixed';
       ta.style.opacity='0';
       document.body.appendChild(ta);
       ta.select();
       const ok=document.execCommand('copy');
       document.body.removeChild(ta);
       if(ok)done();else notify('无法写入剪贴板');
      }
     };
     return <div style={{display:'flex',alignItems:'center',gap:14,marginTop:10,flexWrap:'wrap'}}>
      {matrix&&<div style={{background:'#ffffff',padding:7,borderRadius:10,display:'inline-flex',flexShrink:0,boxShadow:'0 4px 14px rgba(0,0,0,0.18)'}} title="手机扫码直连 AVHub 随身影院">
       <svg width={104} height={104} viewBox={`0 0 ${matrix.length} ${matrix.length}`} shapeRendering="crispEdges" aria-label="局域网伴侣扫码直连二维码">
        <rect width={matrix.length} height={matrix.length} fill="#ffffff"/>
        <path d={qrMatrixToSvgPath(matrix)} fill="#111827"/>
       </svg>
      </div>}
      <div style={{flex:1,minWidth:220,display:'flex',flexDirection:'column',gap:8}}>
       <div className="hub-row-sub" style={{marginTop:0,whiteSpace:'normal',wordBreak:'break-all',userSelect:'text',fontFamily:'ui-monospace,SFMono-Regular,Menlo,Consolas,monospace',fontSize:12,padding:'7px 10px',borderRadius:8,background:'var(--surface)',border:'1px solid var(--border)'}}>{target}</div>
       <div className="actions" style={{flexWrap:'wrap',gap:8}}>
        <Button onClick={copyUrl}>{copied?<Check size={13}/>:<Copy size={13}/>}{copied?'已复制地址':'复制直连地址'}</Button>
        {companion.urls.length>1&&<select aria-label="选择局域网网卡地址" value={safeIdx} onChange={e=>setCompanionUrlIdx(Number(e.target.value))}>
         {companion.urls.map((u,idx)=><option key={u} value={idx}>网卡 {idx+1}: {u.replace(/^http:\/\//,'').replace(/\/\?.*$/,'')}</option>)}
        </select>}
       </div>
       <div className="hub-row-sub" style={{marginTop:0,fontSize:11.5}}>同一 Wi-Fi 下手机扫码或复制链接打开，免输配对码自动直连</div>
      </div>
     </div>;
    })()}
   </section>

   <section className="hub-section-card">
    <div className="hub-toolbar">
     <div className="hub-row-head">
      <Sparkles size={16}/>
      <strong>离线 AI 字幕与翻译队列</strong>
      {activeJobs.length>0&&<Badge tone="amber">{activeJobs.length} 项进行中</Badge>}
     </div>
     <Button onClick={()=>void refresh()}><RefreshCw size={13}/>刷新</Button>
    </div>

    {loading?<div className="skeleton"/>:jobs.length===0?<Empty title="暂无 AI 字幕任务">在任意作品详情页点击「AI 离线字幕」即可加入离线语音识别与翻译队列。</Empty>:<div className="hub-list" style={{maxHeight:300}}>
     {[...activeJobs,...recentJobs].map(job=>{
      const running=['queued','extracting','transcribing','translating'].includes(job.status);
      const tone=running?'amber':job.status==='completed'?'green':'red';
      const label=job.status==='queued'?'排队中':job.status==='extracting'?'提取音轨':job.status==='transcribing'?'识别中':job.status==='translating'?'翻译中':job.status==='completed'?'已完成':job.status==='cancelled'?'已取消':'已中断';
      return <div key={job.id} className="hub-row" style={{background:'var(--surface)'}}>
       <div className="hub-row-main">
        <div className="hub-row-head">
         <Badge tone={tone}>{running?<Activity size={11}/>:job.status==='completed'?<CheckCircle2 size={11}/>:<XCircle size={11}/>} {label}{running?` ${job.progress}%`:''}</Badge>
         <strong className="hub-row-title" style={{maxWidth:280}}>{job.title||`作品 #${job.media_id}`}</strong>
        </div>
        <div className="hub-row-sub">{job.message||job.error||job.output_name||''}</div>
       </div>
       <div className="actions" style={{flexShrink:0}}>
        {running&&<Button className="danger" disabled={busyId===job.id} onClick={async()=>{
         setBusyId(job.id);
         try{await cancelLiveAiSubtitle(job.id);notify('已请求取消字幕任务');await refresh();}
         catch(err){notify(err instanceof Error?err.message:'取消任务失败');}
         finally{setBusyId('');}
        }}>取消</Button>}
        {!running&&job.can_retry_translate&&<Button className="primary" disabled={busyId===job.id} onClick={async()=>{
         setBusyId(job.id);
         try{await retryLiveAiSubtitleTranslate(job.id);notify('已发起断点续译（免重新识别）');await refresh();}
         catch(err){notify(err instanceof Error?err.message:'断点续译失败');}
         finally{setBusyId('');}
        }}><RotateCcw size={13}/>续译</Button>}
        <Button title="打开作品详情" onClick={()=>{onClose();onOpenMediaId(job.media_id);}}><ArrowUpRight size={14}/></Button>
       </div>
      </div>;
     })}
    </div>}
   </section>
  </div>
 </Modal>;
}
