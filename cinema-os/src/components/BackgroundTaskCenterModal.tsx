import {useEffect,useState} from 'react';
import {Activity,ArrowUpRight,CheckCircle2,FolderSync,RefreshCw,RotateCcw,Smartphone,Sparkles,XCircle} from 'lucide-react';
import {Badge,Button,Empty,Modal} from './ui';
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

 return <Modal title="后台任务中心" onClose={onClose}>
  <div className="stack" style={{gap:14}}>
   <section className="panel" style={{padding:14}}>
    <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10,flexWrap:'wrap'}}>
     <div style={{display:'flex',alignItems:'center',gap:8}}>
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
    {scan&&<div style={{marginTop:8,fontSize:12.5,opacity:0.82}}>
     {scanRunning?`已扫描 ${scan.scanned} / ${scan.total||'…'}（${scanPct}%）· 更新 ${scan.updated} · 错误 ${scan.errors}`
      :scan.scanned>0?`上次扫描：共 ${scan.scanned} 项 · 更新 ${scan.updated} · 错误 ${scan.errors}`
      :'当前无进行中的目录扫描任务'}
    </div>}
   </section>

   <section className="panel" style={{padding:14}}>
    <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10,flexWrap:'wrap'}}>
     <div style={{display:'flex',alignItems:'center',gap:8}}>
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
        notify(next.running?'局域网手机伴侣已开启，可在「设置 → 播放」扫码直连。':'局域网手机伴侣已停止。');
       }catch(err){notify(err instanceof Error?err.message:'切换局域网伴侣失败');}
       finally{setCompanionBusy(false);}
      }}>{companion.running?'停止':'快速开启'}</Button>
     </div>
    </div>
    {companion.running&&companion.urls[0]&&<div style={{marginTop:8,fontSize:12,opacity:0.78,wordBreak:'break-all'}}>{companion.urls[0]}</div>}
   </section>

   <section className="panel" style={{padding:14}}>
    <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10,marginBottom:10}}>
     <div style={{display:'flex',alignItems:'center',gap:8}}>
      <Sparkles size={16}/>
      <strong>离线 AI 字幕与翻译队列</strong>
      {activeJobs.length>0&&<Badge tone="amber">{activeJobs.length} 项进行中</Badge>}
     </div>
     <Button onClick={()=>void refresh()}><RefreshCw size={13}/>刷新</Button>
    </div>

    {loading?<div className="skeleton"/>:jobs.length===0?<Empty title="暂无 AI 字幕任务">在任意作品详情页点击「AI 离线字幕」即可加入离线语音识别与翻译队列。</Empty>:<div className="stack" style={{gap:8,maxHeight:320,overflowY:'auto'}}>
     {[...activeJobs,...recentJobs].map(job=>{
      const running=['queued','extracting','transcribing','translating'].includes(job.status);
      const tone=running?'amber':job.status==='completed'?'green':'red';
      const label=job.status==='queued'?'排队中':job.status==='extracting'?'提取音轨':job.status==='transcribing'?'识别中':job.status==='translating'?'翻译中':job.status==='completed'?'已完成':job.status==='cancelled'?'已取消':'已中断';
      return <div key={job.id} style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10,padding:'10px 12px',borderRadius:10,background:'var(--surface-2,rgba(255,255,255,0.04))'}}>
       <div style={{minWidth:0,flex:1}}>
        <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
         <Badge tone={tone}>{running?<Activity size={11}/>:job.status==='completed'?<CheckCircle2 size={11}/>:<XCircle size={11}/>} {label}{running?` ${job.progress}%`:''}</Badge>
         <strong style={{fontSize:13,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',maxWidth:280}}>{job.title||`作品 #${job.media_id}`}</strong>
        </div>
        <div style={{fontSize:12,opacity:0.76,marginTop:4,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{job.message||job.error||job.output_name||''}</div>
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
