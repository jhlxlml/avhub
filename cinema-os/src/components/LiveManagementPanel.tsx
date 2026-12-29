import {useEffect,useState} from 'react';
import {Folder,FolderPlus,RefreshCw,Search,Trash2,X,FolderOpen,ArrowUpRight,AlertTriangle,ChevronDown,ChevronUp,Copy,RotateCcw,CheckCircle2} from 'lucide-react';
import {Badge,Button,Empty,Notice,SectionTitle} from './ui';
import {FloatingPagination} from './FloatingPagination';
import {LiveTagsPanel} from './LiveTagsPanel';
import {LiveLargestFilesPanel} from './LiveLargestFilesPanel';
import {VersionCompareModal,type CompareVersionItem} from './VersionCompareModal';
import {downloadInsightsPoster} from '../lib/insightsPoster';
import {addLivePlaylistItem,exportLiveCsv,exportLiveNfo,fetchLiveDuplicates,fetchLiveIncompleteMedia,fetchLiveJournalByDate,fetchLiveLibraryStats,fetchLiveSmartCollections,fileOpLive,formatBytes,getLiveFailedThumbnails,getLiveFileOperations,getLiveFileStates,getLivePreferences,getLiveRecycleRecords,getLiveRootStatuses,getLiveSourceChanges,importLiveSubtitles,mutateLive,reingestLiveRootSidecars,retryLiveThumbnail,runLiveMediaAction,saveLivePreferences,type LiveDuplicatesReport,type LiveJournalDay,type LiveLibraryStats,type LiveScanStatus,type LiveSmartCollectionCandidate} from '../services/LiveCatalog';
import type {Media} from '../types/catalog';

type RootItem={id:number;path:string;available:boolean|null};
type ScanState=LiveScanStatus|null;
const scanStatusLabels:Record<string,string>={idle:'空闲',discovering:'发现文件中',scanning:'扫描中',running:'扫描中',cancelling:'正在取消',paused:'已暂停',interrupted:'已中断',cancelled:'已取消',completed:'已完成',failed:'扫描失败'};
type RecycleItem={id:string;name:string;title:string;source:string;size:number;created_at:number;status:string;error:string;can_recheck:boolean};
type FileStateItem={id:number;title:string;path:string;status:string;source_change_id?:string|null;recycle_id?:string|null};
type SourceChangeItem={id:string;media_id:number;kind:string;source:string;title:string;signature:string;size:number};
type FileOpItem={id:string;action:string;source:string;target:string|null;state:string;error:string;created_at:number};

const recycleLabels:Record<string,string>={available:'可恢复',restored:'已恢复',missing:'回收站中未找到',offline:'磁盘离线',deleted:'已永久删除',review:'待核对',pending:'操作中'};
const fileStateLabels:Record<string,string>={missing:'文件缺失',recycled:'已移入系统回收站',review:'待核对',pending:'操作中'};
const opActionLabels:Record<string,string>={rename:'重命名','external-rename':'外部改名识别',forget:'仅移除记录',recycle:'系统回收'};
const opStateLabels:Record<string,string>={prepared:'操作未完成',completed:'已完成',failed:'未执行或失败',review:'需要核对',undone:'已撤销'};

export function LiveManagementPanel({active,roots,rootPerms,scan,revision,onAddRoot,onStartScan,onPauseScan,onResumeScan,onCancelScan,onClearScanErrors,onRetryScanErrors,onRelocateRoot,onRemoveRoot,onSetPermission,onReload,onOpenMedia,onExploreQuery,onExploreNoSubtitles,onBatchScrape,notify}:{active:boolean;roots:readonly RootItem[];rootPerms:Record<string,{rename:boolean;recycle:boolean;permanentDelete:boolean}>;scan:ScanState;revision:number;onAddRoot:()=>Promise<unknown>;onStartScan:(rootId?:number)=>Promise<unknown>;onPauseScan:()=>Promise<unknown>;onResumeScan:()=>Promise<unknown>;onCancelScan:()=>Promise<unknown>;onClearScanErrors?:()=>Promise<unknown>;onRetryScanErrors?:()=>Promise<unknown>;onRelocateRoot:(rootId:number)=>Promise<unknown>;onRemoveRoot:(rootId:number)=>Promise<unknown>;onSetPermission:(rootId:number,rename:boolean,recycle:boolean,permanentDelete:boolean)=>Promise<unknown>;onReload:()=>void;onOpenMedia?:(mediaId:number)=>void;onExploreQuery?:(q:string)=>void;onExploreNoSubtitles?:()=>void;onBatchScrape?:(items:Media[])=>void;notify:(msg:string)=>void}){
 const [tab,setTab]=useState<'roots'|'states'|'duplicates'|'stats'|'space'|'tags'|'recycle'|'ops'>('roots');
 const [scanErrorsOpen,setScanErrorsOpen]=useState(false);
 const [dismissedScanKey,setDismissedScanKey]=useState('');
 const [scanErrorFilter,setScanErrorFilter]=useState('');
 const [scanErrorQuery,setScanErrorQuery]=useState('');
 const [scanErrorBusy,setScanErrorBusy]=useState(false);
 const [scanIgnoreDirs,setScanIgnoreDirs]=useState<string[]>([]);
 const [scanIgnoreInput,setScanIgnoreInput]=useState('');
 const [autoScanOnStartup,setAutoScanOnStartup]=useState(false);
 const [autoScanInterval,setAutoScanInterval]=useState<number>(0);
 const [scanPrefsBusy,setScanPrefsBusy]=useState(false);
 const [dupReport,setDupReport]=useState<LiveDuplicatesReport|null>(null);
 const [dupFilter,setDupFilter]=useState<'all'|'large'|'number'|'exact'>('all');
 const [dupLoading,setDupLoading]=useState(false);
 const [dupTick,setDupTick]=useState(0);
 const [confirmDupRecycle,setConfirmDupRecycle]=useState<{id:number;title:string;path:string}|null>(null);
 const [confirmDupBatch,setConfirmDupBatch]=useState<{label:string;items:{id:number;title:string}[];bytes:number}|null>(null);
 const [compareItems,setCompareItems]=useState<CompareVersionItem[]|null>(null);
 const [exportingNfo,setExportingNfo]=useState(false);
 const [dupBusy,setDupBusy]=useState(false);
 const [statsData,setStatsData]=useState<LiveLibraryStats|null>(null);
 const [statsLoading,setStatsLoading]=useState(false);
 const [statsTick,setStatsTick]=useState(0);
 const [smartCollections,setSmartCollections]=useState<LiveSmartCollectionCandidate[]>([]);
 const [archivingKey,setArchivingKey]=useState('');
 const [activityRange,setActivityRange]=useState<'30d'|'12m'>('30d');
 const [journalDate,setJournalDate]=useState('');
 const [journalDay,setJournalDay]=useState<LiveJournalDay|null>(null);
 const [journalLoading,setJournalLoading]=useState(false);
 useEffect(()=>{
  if(!journalDate){setJournalDay(null);return;}
  const ctrl=new AbortController();
  setJournalLoading(true);
  void fetchLiveJournalByDate(journalDate,ctrl.signal).then(res=>{if(!ctrl.signal.aborted)setJournalDay(res);}).catch(()=>{if(!ctrl.signal.aborted)setJournalDay(null);}).finally(()=>{if(!ctrl.signal.aborted)setJournalLoading(false);});
  return ()=>ctrl.abort();
 },[journalDate]);
 const [rootMeta,setRootMeta]=useState<Record<string,{label:string;coldArchive:boolean}>>(()=>{
  try{
   const raw=localStorage.getItem('cinema-os-v2:root-archive-meta');
   const o=raw?JSON.parse(raw) as Record<string,{label?:unknown;coldArchive?:unknown}>:null;
   if(!o||typeof o!=='object')return {};
   const out:Record<string,{label:string;coldArchive:boolean}>={};
   Object.entries(o).forEach(([k,v])=>{if(v&&typeof v==='object')out[k]={label:typeof v.label==='string'?v.label.slice(0,40):'',coldArchive:v.coldArchive===true};});
   return out;
  }catch{return {};}
 });
 const updateRootMeta=(rootId:number,patch:Partial<{label:string;coldArchive:boolean}>)=>{
  setRootMeta(prev=>{
   const cur=prev[String(rootId)]??{label:'',coldArchive:false};
   const next={...prev,[String(rootId)]:{...cur,...patch}};
   try{localStorage.setItem('cinema-os-v2:root-archive-meta',JSON.stringify(next));}catch{}
   return next;
  });
 };
 const [rootStatuses,setRootStatuses]=useState<Record<number,boolean>>({});
 const [localRev,setLocalRev]=useState(0);
 const [recycleQuery,setRecycleQuery]=useState('');
 const [recyclePage,setRecyclePage]=useState(1);
 const [recycleRefresh,setRecycleRefresh]=useState(false);
 const [recycleData,setRecycleData]=useState<{items:RecycleItem[];total:number;page:number;pages:number}>({items:[],total:0,page:1,pages:1});
 const [picked,setPicked]=useState<string[]>([]);
 const [recycleBusy,setRecycleBusy]=useState(false);
 const [stateFilter,setStateFilter]=useState<'all'|'missing'|'recycled'|'review'|'pending'>('all');
 const [stateQuery,setStateQuery]=useState('');
 const [statePage,setStatePage]=useState(1);
 const [stateData,setStateData]=useState<{items:FileStateItem[];total:number;page:number;pages:number}>({items:[],total:0,page:1,pages:1});
 const [statePicked,setStatePicked]=useState<number[]>([]);
 const [stateBusy,setStateBusy]=useState(false);
 const [anomalousItems,setAnomalousItems]=useState<Media[]>([]);
 const [failedThumbs,setFailedThumbs]=useState<{items:{media_id:number;title:string;last_error:string}[];total:number}>({items:[],total:0});
 const [healthBusy,setHealthBusy]=useState(false);
 const [healthTick,setHealthTick]=useState(0);
 useEffect(()=>{
  if(!active||tab!=='states')return;
  const ctrl=new AbortController();
  void Promise.all([
   fetchLiveIncompleteMedia('anomalous',40,ctrl.signal).then(res=>{if(!ctrl.signal.aborted)setAnomalousItems(res);}).catch(()=>{}),
   getLiveFailedThumbnails(ctrl.signal).then(res=>{
    if(ctrl.signal.aborted)return;
    const rawItems=Array.isArray(res.items)?res.items.flatMap(x=>{
     if(!x||typeof x!=='object'||Array.isArray(x))return [];
     const o=x as Record<string,unknown>;
     return typeof o.media_id==='number'?[{media_id:o.media_id,title:String(o.title??`#${o.media_id}`),last_error:String(o.last_error??'')}]:[];
    }):[];
    setFailedThumbs({items:rawItems,total:Number(res.total??rawItems.length)});
   }).catch(()=>{}),
  ]);
  return ()=>ctrl.abort();
 },[active,tab,revision,healthTick]);
 const [confirmForgetIds,setConfirmForgetIds]=useState<number[]>([]);
 const [stateHint,setStateHint]=useState<{text:string;needsScan:boolean}|null>(null);
 const [stateRev,setStateRev]=useState(0);
 const [sourceChanges,setSourceChanges]=useState<SourceChangeItem[]>([]);
 const [fileOps,setFileOps]=useState<FileOpItem[]>([]);
 const [confirmDeleteIds,setConfirmDeleteIds]=useState<string[]>([]);

 const scanBusy=Boolean(scan&&['discovering','scanning','cancelling','running'].includes(scan.status));
 const refreshAll=()=>{setRecycleRefresh(true);setLocalRev(v=>v+1);setStateRev(v=>v+1);setDupTick(v=>v+1);setStatsTick(v=>v+1);};
 const refreshStates=()=>setStateRev(v=>v+1);

 useEffect(()=>{
  if(!active||tab!=='roots')return;
  const controller=new AbortController();
  void getLivePreferences(controller.signal).then(res=>{
   if(controller.signal.aborted)return;
   const vals=(res.values&&typeof res.values==='object'&&!Array.isArray(res.values)?res.values:{}) as Record<string,unknown>;
   setScanIgnoreDirs(Array.isArray(vals.scanIgnoreDirs)?vals.scanIgnoreDirs.filter((v):v is string=>typeof v==='string'):[]);
   setAutoScanOnStartup(vals.autoScanOnStartup===true);
   setAutoScanInterval(typeof vals.autoScanIntervalMinutes==='number'?vals.autoScanIntervalMinutes:0);
  }).catch(()=>{});
  return ()=>controller.abort();
 },[active,tab,revision]);

 const updateScanPrefs=async(patch:Record<string,unknown>,msg:string)=>{
  setScanPrefsBusy(true);
  try{
   await saveLivePreferences(patch);
   if('scanIgnoreDirs' in patch&&Array.isArray(patch.scanIgnoreDirs))setScanIgnoreDirs(patch.scanIgnoreDirs as string[]);
   if('autoScanOnStartup' in patch)setAutoScanOnStartup(Boolean(patch.autoScanOnStartup));
   if('autoScanIntervalMinutes' in patch)setAutoScanInterval(Number(patch.autoScanIntervalMinutes)||0);
   onReload();
   notify(msg);
  }catch(err){notify(err instanceof Error?err.message:'保存扫描规则失败');}
  finally{setScanPrefsBusy(false);}
 };

 useEffect(()=>{
  if(!active||tab!=='stats')return;
  const controller=new AbortController();
  setStatsLoading(true);
  void Promise.all([
   fetchLiveLibraryStats(controller.signal),
   fetchLiveSmartCollections(controller.signal).catch(()=>[] as LiveSmartCollectionCandidate[]),
  ]).then(([res,cols])=>{
   if(!controller.signal.aborted){setStatsData(res);setSmartCollections(cols);}
  }).catch(()=>{}).finally(()=>{
   if(!controller.signal.aborted)setStatsLoading(false);
  });
  return ()=>controller.abort();
 },[active,tab,revision,statsTick]);

 useEffect(()=>{
  if(!active||tab!=='duplicates')return;
  const controller=new AbortController();
  setDupLoading(true);
  void fetchLiveDuplicates(controller.signal).then(res=>{
   if(!controller.signal.aborted)setDupReport(res);
  }).catch(()=>{}).finally(()=>{
   if(!controller.signal.aborted)setDupLoading(false);
  });
  return ()=>controller.abort();
 },[active,tab,revision,dupTick]);

 useEffect(()=>{
  if(!active)return;
  const controller=new AbortController();
  const rootIds=roots.map(r=>r.id);
  void Promise.all([
   getLiveRootStatuses(rootIds,controller.signal).then(setRootStatuses).catch(()=>{}),
   getLiveRecycleRecords(controller.signal,recyclePage,recycleQuery,recycleRefresh).then(res=>{
    setRecycleRefresh(false);
    const items=Array.isArray(res.items)?res.items.flatMap(entry=>{
     if(!entry||typeof entry!=='object'||Array.isArray(entry))return [];
     const r=entry as Record<string,unknown>;
     const id=typeof r.id==='string'?r.id:'';
     if(!id)return [];
     return [{id,name:typeof r.name==='string'?r.name:'',title:typeof r.title==='string'&&r.title?r.title:typeof r.name==='string'?r.name:id,source:typeof r.source==='string'?r.source:'',size:typeof r.size==='number'?r.size:0,created_at:typeof r.created_at==='number'?r.created_at:0,status:typeof r.status==='string'?r.status:'review',error:typeof r.error==='string'?r.error:'',can_recheck:Boolean(r.can_recheck)}];
    }):[];
    setRecycleData({items,total:typeof res.total==='number'?res.total:items.length,page:typeof res.page==='number'?res.page:1,pages:typeof res.pages==='number'?res.pages:1});
    setPicked(prev=>prev.filter(id=>items.some(i=>i.id===id)));
   }).catch(()=>{}),
   getLiveSourceChanges(controller.signal,1).then(res=>{
    const items=Array.isArray(res.items)?res.items.flatMap(entry=>{
     if(!entry||typeof entry!=='object'||Array.isArray(entry))return [];
     const r=entry as Record<string,unknown>;
     const id=typeof r.id==='string'?r.id:'';
     if(!id)return [];
     return [{id,media_id:typeof r.media_id==='number'?r.media_id:0,kind:typeof r.kind==='string'?r.kind:'',source:typeof r.source==='string'?r.source:'',title:typeof r.title==='string'?r.title:id,signature:typeof r.signature==='string'?r.signature:'',size:typeof r.size==='number'?r.size:0}];
    }):[];
    setSourceChanges(items);
   }).catch(()=>{}),
   getLiveFileOperations(controller.signal,1).then(res=>{
    const items=Array.isArray(res.items)?res.items.flatMap(entry=>{
     if(!entry||typeof entry!=='object'||Array.isArray(entry))return [];
     const r=entry as Record<string,unknown>;
     const id=typeof r.id==='string'?r.id:'';
     if(!id)return [];
     return [{id,action:typeof r.action==='string'?r.action:'',source:typeof r.source==='string'?r.source:'',target:typeof r.target==='string'?r.target:null,state:typeof r.state==='string'?r.state:'',error:typeof r.error==='string'?r.error:'',created_at:typeof r.created_at==='number'?r.created_at:0}];
    }):[];
    setFileOps(items);
   }).catch(()=>{}),
  ]);
  return ()=>controller.abort();
 },[active,revision,localRev,roots.length,recyclePage,recycleQuery]);

 useEffect(()=>{
  if(!active)return;
  const controller=new AbortController();
  void getLiveFileStates(stateFilter,controller.signal,statePage).then(res=>{
   if(controller.signal.aborted)return;
   const items=Array.isArray(res.items)?res.items.flatMap(entry=>{
    if(!entry||typeof entry!=='object'||Array.isArray(entry))return [];
    const r=entry as Record<string,unknown>;
    const id=typeof r.id==='number'?r.id:0;
    if(!id)return [];
    return [{id,title:typeof r.title==='string'&&r.title?r.title:typeof r.name==='string'?r.name:`#${id}`,path:typeof r.path==='string'?r.path:'',status:typeof r.status==='string'?r.status:'missing',source_change_id:typeof r.source_change_id==='string'?r.source_change_id:null,recycle_id:typeof r.recycle_id==='string'?r.recycle_id:null}];
   }):[];
   const pages=typeof res.pages==='number'?Math.max(1,res.pages):1;
   const total=typeof res.total==='number'?res.total:items.length;
   setStateData({items,total,page:typeof res.page==='number'?res.page:statePage,pages});
   setStatePicked(prev=>prev.filter(id=>items.some(i=>i.id===id)));
   if(statePage>pages)setStatePage(pages);
  }).catch(()=>{});
  return ()=>controller.abort();
 },[active,revision,stateRev,stateFilter,statePage]);

 const stateNeedle=stateQuery.trim().toLowerCase();
 const visibleStateItems=stateNeedle?stateData.items.filter(item=>item.title.toLowerCase().includes(stateNeedle)||item.path.toLowerCase().includes(stateNeedle)):stateData.items;
 const stateSelectable=visibleStateItems.filter(item=>item.status!=='pending');
 const stateChosen=visibleStateItems.filter(item=>statePicked.includes(item.id));
 const stateChosenRecheckable=stateChosen.filter(item=>!item.source_change_id&&!item.recycle_id&&item.status!=='pending');
 const stateChosenMissing=stateChosen.filter(item=>item.status==='missing'||(item.status==='recycled'&&!item.recycle_id));

 const runStateBatch=async(ids:number[],action:'recheck'|'forget')=>{
  if(!ids.length||stateBusy)return;
  setStateBusy(true);
  setStateHint(null);
  let okCount=0,restoredCount=0,reappearedCount=0;
  const removedIds:number[]=[];
  const messages:string[]=[];
  const errors:string[]=[];
  try{
   for(const id of ids){
    try{
     const res=await fileOpLive({action,id});
     if(res&&res.ok===true){
      okCount++;
      if(action==='forget')removedIds.push(id);
      else if(res.restored)restoredCount++;
      else if(typeof res.message==='string'&&res.message){
       if(/文件已出现|刷新媒体库/.test(res.message))reappearedCount++;
       messages.push(res.message);
      }
     }
    }catch(err){
     errors.push(err instanceof Error?err.message:'操作失败');
    }
   }
   if(removedIds.length){
    setStateData(prev=>({...prev,items:prev.items.filter(i=>!removedIds.includes(i.id)),total:Math.max(0,prev.total-removedIds.length)}));
   }
   setConfirmForgetIds([]);
   setStatePicked(prev=>prev.filter(id=>!removedIds.includes(id)));
   refreshStates();
   onReload();
   const hasStillExists=errors.some(e=>/文件仍然存在|刷新媒体库/.test(e));
   if(hasStillExists||reappearedCount>0){
    const text=hasStillExists
     ?`${errors.length} 个文件在磁盘上仍然存在，为保护数据不会移除记录；请点击右侧「重新扫描目录」将其恢复为正常状态。`
     :`检测到 ${reappearedCount} 个原文件已重新出现在磁盘上，请点击右侧「重新扫描目录」恢复索引状态。`;
    setStateHint({text,needsScan:true});
    notify(text);
   }else if(errors.length&&!okCount){
    setStateHint({text:errors[0],needsScan:false});
    notify(`操作失败：${errors[0]}`);
   }else if(action==='forget'){
    notify(errors.length?`已移除 ${okCount} 条失效记录，失败 ${errors.length} 条（${errors[0]}）。`:`已移除 ${okCount} 条失效索引记录（原文件未删除）。`);
   }else{
    notify(errors.length?`已核对 ${okCount} 项（恢复 ${restoredCount} 项），失败 ${errors.length} 项（${errors[0]}）。`:restoredCount>0?`已确认 ${restoredCount} 个原文件恢复，收藏、进度与片单保留。`:messages[0]||`已核对 ${okCount} 项文件状态，暂无恢复到原目录的文件。`);
   }
  }finally{
   setStateBusy(false);
  }
 };

 const selectable=recycleData.items.filter(item=>!['offline','review','pending'].includes(item.status));
 const chosen=recycleData.items.filter(item=>picked.includes(item.id));

 const runRecordBatch=async(recordIds:string[],action:'restore'|'delete'|'clear')=>{
  if(!recordIds.length||recycleBusy)return;
  setRecycleBusy(true);
  let token='';
  try{
   const preview=await fileOpLive({action:'preview-records',recordIds,recordAction:action});
   token=preview&&typeof preview.preview_token==='string'?preview.preview_token:'';
   const list=preview&&Array.isArray(preview.records)?preview.records:[];
   const eligible=list.filter((r):r is Record<string,unknown>=>Boolean(r)&&typeof r==='object'&&!Array.isArray(r)&&(r as Record<string,unknown>).eligible===true);
   if(!token||!eligible.length){
    const reasons=Array.from(new Set(list.flatMap(r=>r&&typeof r==='object'&&!Array.isArray(r)&&typeof (r as Record<string,unknown>).reason==='string'&&(r as Record<string,unknown>).reason?[(r as Record<string,unknown>).reason as string]:[])));
    setConfirmDeleteIds([]);
    notify(reasons.length?`无法执行：${reasons.slice(0,2).join('；')}`:'没有可安全执行的回收记录项。');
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
   onReload();
   refreshAll();
   if(errors.length&&!okCount)notify(`操作失败：${errors[0]}`);
   else if(errors.length)notify(`已完成 ${okCount} 项，失败 ${errors.length} 项（${errors[0]}）。`);
   else notify(action==='restore'?`已恢复 ${okCount} 个视频至原目录。`:action==='delete'?`已永久删除 ${okCount} 项。`:`已清除 ${okCount} 条回收记录。`);
  }catch(err){
   notify(err instanceof Error?err.message:'回收记录操作失败');
  }finally{
   if(token)void fileOpLive({action:'release-record-preview',previewToken:token}).catch(()=>{});
   setRecycleBusy(false);
  }
 };

 const onlineRootsCount=roots.filter(r=>(Object.hasOwn(rootStatuses,r.id)?rootStatuses[r.id]:r.available)!==false).length;
 return <section className="library-workspace">
  <div className="mgmt-health-strip" role="region" aria-label="媒体库健康概览">
   <button type="button" className={`mgmt-health-card ${tab==='roots'?'is-active':''}`} onClick={()=>setTab('roots')}>
    <div className="mgmt-health-top"><span className="mgmt-health-label">媒体目录</span><span className="mgmt-health-icon"><Folder size={15}/></span></div>
    <strong className="mgmt-health-value">{onlineRootsCount} / {roots.length}</strong>
    <small>{roots.length===0?'尚未添加目录':onlineRootsCount===roots.length?'全部在线':'含离线目录'}</small>
   </button>
   <button type="button" className={`mgmt-health-card ${tab==='states'?'is-active':''} ${stateData.total>0?'is-warn':''}`} onClick={()=>setTab('states')}>
    <div className="mgmt-health-top"><span className="mgmt-health-label">异常文件状态</span><span className="mgmt-health-icon"><AlertTriangle size={15}/></span></div>
    <strong className="mgmt-health-value">{stateData.total}</strong>
    <small>{stateData.total>0?'点击核对或批量清理':'所有文件正常在位'}</small>
   </button>
   <button type="button" className={`mgmt-health-card ${tab==='recycle'?'is-active':''}`} onClick={()=>setTab('recycle')}>
    <div className="mgmt-health-top"><span className="mgmt-health-label">回收记录</span><span className="mgmt-health-icon"><Trash2 size={15}/></span></div>
    <strong className="mgmt-health-value">{recycleData.total}</strong>
    <small>{recycleData.total>0?'可查看恢复或清除':'回收记录为空'}</small>
   </button>
  </div>
  <div className="tabs management-tabs" role="tablist" aria-label="媒体管理分组">
   <Button role="tab" aria-selected={tab==='roots'} aria-pressed={tab==='roots'} onClick={()=>setTab('roots')}>目录与权限<span className="tab-count" aria-hidden="true">{roots.length}</span></Button>
   <Button role="tab" aria-selected={tab==='states'} aria-pressed={tab==='states'} onClick={()=>setTab('states')}>文件状态{stateData.total>0&&<span className="tab-count is-amber" aria-hidden="true">{stateData.total}</span>}</Button>
   <Button role="tab" aria-selected={tab==='duplicates'} aria-pressed={tab==='duplicates'} onClick={()=>setTab('duplicates')}>重复与多版本{dupReport&&dupReport.total_groups>0&&<span className="tab-count" aria-hidden="true">{dupReport.total_groups}</span>}</Button>
   <Button role="tab" aria-selected={tab==='stats'} aria-pressed={tab==='stats'} onClick={()=>setTab('stats')}>片库统计</Button>
   <Button role="tab" aria-selected={tab==='space'} aria-pressed={tab==='space'} onClick={()=>setTab('space')}>空间排行</Button>
   <Button role="tab" aria-selected={tab==='tags'} aria-pressed={tab==='tags'} onClick={()=>setTab('tags')}>标签管理</Button>
   <Button role="tab" aria-selected={tab==='recycle'} aria-pressed={tab==='recycle'} onClick={()=>setTab('recycle')}>回收记录{recycleData.total>0&&<span className="tab-count" aria-hidden="true">{recycleData.total}</span>}</Button>
   <Button role="tab" aria-selected={tab==='ops'} aria-pressed={tab==='ops'} onClick={()=>setTab('ops')}>操作日志{fileOps.length>0&&<span className="tab-count" aria-hidden="true">{fileOps.length}</span>}</Button>
  </div>
  {tab==='roots'&&<>
  <SectionTitle title="媒体目录整理权限（默认只读）">
   <Button onClick={()=>void importLiveSubtitles().then(res=>{if(res.cancelled)return;const m=Number(res.matched??0),s=Number(res.skipped??0),t=Number(res.totalFiles??0);notify(t===0?'所选目录未找到 .srt/.ass/.ssa/.vtt 字幕文件。':`外挂字幕批量匹配完成：成功关联 ${m} 个，跳过 ${s} 个。`);if(m>0)onReload();}).catch(err=>notify(err instanceof Error?err.message:'批量匹配字幕失败'))}><FolderOpen size={15}/>批量匹配字幕</Button>
   <Button onClick={()=>void onAddRoot().then(added=>{if(added)notify('已添加媒体目录，可开始扫描。');}).catch(err=>notify(err instanceof Error?err.message:'添加目录失败'))}><FolderPlus size={15}/>添加媒体目录</Button>
   {roots.length>0&&<Button className="primary" disabled={scanBusy} onClick={()=>void onStartScan().catch(err=>notify(err instanceof Error?err.message:'启动扫描失败'))}>扫描全部目录</Button>}
  </SectionTitle>
  {scan&&scan.status!=='idle'&&(()=>{
   const scanKey=`${scan.status}:${scan.scanned}:${scan.total}:${scan.updated}:${scan.errors}`;
   const isCompactDone=(scan.status==='completed'||scan.status==='cancelled')&&scan.errors===0;
   if(isCompactDone&&dismissedScanKey===scanKey)return null;
   if(isCompactDone){
    return <div className="panel scan-status-panel is-compact" role="status">
     <div className="scan-compact-left">
      <CheckCircle2 size={16} className="scan-compact-icon"/>
      <strong>{scan.status==='completed'?'上次扫描已完成':'上次扫描已取消'}</strong>
      <span className="scan-compact-meta">已扫 {scan.scanned}/{scan.total} · 更新 {scan.updated} · 错误 0</span>
     </div>
     <button type="button" className="scan-compact-dismiss" aria-label="收起扫描状态" title="收起提示" onClick={()=>setDismissedScanKey(scanKey)}><X size={14}/></button>
    </div>;
   }
   const statusLabel=scanStatusLabels[scan.status]||scan.status;
   const errorItems=scan.errorItems??[];
   const errorSummary=scan.errorSummary??[];
   const needle=scanErrorQuery.trim().toLowerCase();
   const visibleErrors=errorItems.filter(item=>(!scanErrorFilter||item.message===scanErrorFilter)&&(!needle||item.path.toLowerCase().includes(needle)||item.message.toLowerCase().includes(needle)));
   const copyText=async(content:string,doneMsg:string)=>{
    try{await navigator.clipboard.writeText(content);notify(doneMsg);}
    catch{notify('复制失败，请检查系统剪贴板权限');}
   };
   const revealErrorPath=async(targetPath:string)=>{
    try{
     const res=await fileOpLive({action:'reveal-scan-error',path:targetPath});
     if(res&&res.parentOpened)notify('原文件已不在磁盘上，已为您打开所在目录。');
    }catch(err){notify(err instanceof Error?err.message:'无法定位该路径');}
   };
   return <article className={`panel scan-status-panel ${scan.errors>0?'has-errors':''}`}>
    <div className="section-heading">
     <div>
      <div className="scan-status-title-row">
       <h3>扫描状态：{statusLabel}</h3>
       <Badge tone={scan.status==='failed'?'red':scan.errors>0?'amber':scan.status==='completed'?'green':undefined}>{scan.errors>0?`${scan.errors} 项错误`:statusLabel}</Badge>
      </div>
      <p>
       已扫 {scan.scanned}/{scan.total} · 更新 {scan.updated} · <span className={scan.errors>0?'scan-error-count':undefined}>错误 {scan.errors}</span>
       {scan.errors>0&&scan.message&&!scanErrorsOpen?` · ${scan.message}`:''}
      </p>
      {scan.current_file&&<small>{scan.current_file}</small>}
     </div>
     <div className="actions">
      {['discovering','scanning','running'].includes(scan.status)&&<Button onClick={()=>void onPauseScan().catch(err=>notify(err instanceof Error?err.message:'暂停失败'))}>暂停</Button>}
      {(scan.status==='paused'||scan.status==='interrupted')&&<Button className="primary" onClick={()=>void onResumeScan().catch(err=>notify(err instanceof Error?err.message:'继续失败'))}>继续</Button>}
      {['discovering','scanning','cancelling','running','paused'].includes(scan.status)&&<Button onClick={()=>void onCancelScan().catch(err=>notify(err instanceof Error?err.message:'取消失败'))}>取消</Button>}
      {scan.errors>0&&<>
       <Button onClick={()=>setScanErrorsOpen(v=>!v)}>
        {scanErrorsOpen?<ChevronUp size={15}/>:<ChevronDown size={15}/>}
        {scanErrorsOpen?'收起错误详情':`查看错误详情 (${scan.errors})`}
       </Button>
       {!scanBusy&&onRetryScanErrors&&errorItems.length>0&&<Button className="primary" disabled={scanErrorBusy} onClick={async()=>{setScanErrorBusy(true);try{await onRetryScanErrors();notify('已开始重试失败项扫描。');}catch(err){notify(err instanceof Error?err.message:'重试失败');}finally{setScanErrorBusy(false);}}}><RotateCcw size={14}/>重试失败项</Button>}
       {!scanBusy&&onClearScanErrors&&<Button disabled={scanErrorBusy} onClick={async()=>{setScanErrorBusy(true);try{await onClearScanErrors();setScanErrorsOpen(false);setScanErrorFilter('');setScanErrorQuery('');notify('已清除本次扫描错误记录。');}catch(err){notify(err instanceof Error?err.message:'清除失败');}finally{setScanErrorBusy(false);}}}>忽略并清除</Button>}
      </>}
     </div>
    </div>
    {scan.total>0&&<progress max={scan.total} value={scan.scanned}/>}
    {scanErrorsOpen&&scan.errors>0&&<div className="scan-error-drawer" role="region" aria-label="扫描错误详情">
     {errorSummary.length>0&&<div className="scan-error-summary">
      <button type="button" className={`scan-error-chip ${!scanErrorFilter?'is-active':''}`} onClick={()=>setScanErrorFilter('')}>全部错误 ({scan.errors})</button>
      {errorSummary.map(item=><button key={item.message} type="button" className={`scan-error-chip ${scanErrorFilter===item.message?'is-active':''}`} onClick={()=>setScanErrorFilter(prev=>prev===item.message?'':item.message)}>{item.message} <span>×{item.count}</span></button>)}
     </div>}
     <div className="scan-error-toolbar">
      <div className="inline-search-box">
       <Search size={14}/>
       <input aria-label="筛选扫描错误" placeholder="搜索文件名、路径或错误原因..." value={scanErrorQuery} onChange={e=>setScanErrorQuery(e.target.value)}/>
       {scanErrorQuery&&<button type="button" className="search-clear-btn" aria-label="清空筛选" onClick={()=>setScanErrorQuery('')}><X size={12}/></button>}
      </div>
      <div className="actions">
       <Button onClick={()=>void copyText(visibleErrors.map(e=>`${e.path||'(无路径)'}\t${e.message}`).join('\n'),`已复制 ${visibleErrors.length} 条错误日志`)}><Copy size={14}/>复制错误日志</Button>
      </div>
     </div>
     {visibleErrors.length===0?<p className="scan-error-empty">当前筛选条件下无匹配错误项。</p>:<div className="scan-error-list">
      {visibleErrors.map((item,idx)=>{
       const parts=item.path.split(/[\\/]/).filter(Boolean);
       const baseName=parts.length?parts[parts.length-1]:item.path||'未知路径';
       return <div className="scan-error-row" key={`${item.path}-${idx}`}>
        <div className="scan-error-info">
         <div className="scan-error-head">
          <strong title={item.path}>{baseName}</strong>
          <Badge tone="amber">{item.message}</Badge>
         </div>
         {item.path&&<small title={item.path}>{item.path}</small>}
        </div>
        {item.path&&<div className="scan-error-actions">
         <Button onClick={()=>void revealErrorPath(item.path)}><FolderOpen size={14}/>定位</Button>
         <Button onClick={()=>void copyText(item.path,'已复制路径')}><Copy size={14}/>复制路径</Button>
        </div>}
       </div>;
      })}
     </div>}
     {scan.errors>errorItems.length&&<small className="scan-error-footnote">仅展示前 {errorItems.length} 条明细，上方原因分类统计涵盖全部 {scan.errors} 条错误。若已修复或移除损坏文件，可点击「重试失败项」或「重新扫描」更新状态。</small>}
    </div>}
   </article>;
  })()}

  {!roots.length?<Empty title="暂无媒体目录">点击右上角“添加媒体目录”以接入本地视频。</Empty>:<div className="root-cards-grid">
   {roots.map(r=>{
    const p=rootPerms[String(r.id)]??{rename:false,recycle:false,permanentDelete:false};
    const online=Object.hasOwn(rootStatuses,r.id)?rootStatuses[r.id]:r.available;
    const rm=rootMeta[String(r.id)]??{label:'',coldArchive:false};
    return <article className={`panel root-card ${rm.coldArchive&&online===false?'is-cold-offline':''}`} key={r.id}>
     <div className="root-card-header">
      <div className="root-card-title">
       <span className={`root-card-icon ${online===false?'is-offline':''}`} aria-hidden="true"><Folder size={17}/></span>
       <strong title={r.path}>{rm.label?`${rm.label} · ${r.path}`:r.path}</strong>
       {online!==null&&<Badge tone={online?'green':rm.coldArchive?'neutral':'amber'}>{online?'在线':rm.coldArchive?'冷备离线 · 资料可浏览':'离线'}</Badge>}
      </div>
      <div className="root-card-actions">
       <Button disabled={scanBusy||online===false} onClick={()=>void onStartScan(r.id).catch(err=>notify(err instanceof Error?err.message:'扫描目录失败'))}>扫描此目录</Button>
       <Button disabled={scanBusy||online===false} onClick={()=>void reingestLiveRootSidecars(r.id).then(res=>{onReload();notify(`已重读该目录本地 .nfo 与封面：共核查 ${Number(res.processed??0)} 部，更新 ${Number(res.updated??0)} 部。`);}).catch(err=>notify(err instanceof Error?err.message:'重读本地 .nfo 失败'))}>重读 .nfo</Button>
       <Button onClick={()=>void onRelocateRoot(r.id).then(res=>{if(res)notify('目录已重定位。');}).catch(err=>notify(err instanceof Error?err.message:'重定位失败'))}>重定位</Button>
       <Button className="danger-ghost" onClick={()=>void onRemoveRoot(r.id).then(()=>notify('已从媒体库移除目录（原文件未删除）。')).catch(err=>notify(err instanceof Error?err.message:'移除目录失败'))}>移除目录</Button>
      </div>
     </div>
     <div className="root-cold-bar">
      <input className="root-label-input" maxLength={40} value={rm.label} placeholder="硬盘备注（如：8TB 归档盘 / NAS）" aria-label={`目录 ${r.path} 硬盘备注`} onChange={e=>updateRootMeta(r.id,{label:e.target.value})}/>
      <label className="checkbox-line perm-toggle root-cold-toggle" title="开启后，拔出移动硬盘或 NAS 离线时将静默保留资料、封面与字幕浏览"><input type="checkbox" checked={rm.coldArchive} onChange={e=>updateRootMeta(r.id,{coldArchive:e.target.checked})}/><span>冷备归档盘</span></label>
     </div>
     <div className="root-card-perms">
      <label className="checkbox-line perm-toggle"><input type="checkbox" checked={p.rename} onChange={e=>void onSetPermission(r.id,e.target.checked,p.recycle,p.permanentDelete).catch(err=>notify(err instanceof Error?err.message:'权限设置失败'))}/><span>允许重命名</span></label>
      <label className="checkbox-line perm-toggle"><input type="checkbox" checked={p.recycle} onChange={e=>void onSetPermission(r.id,p.rename,e.target.checked,p.permanentDelete).catch(err=>notify(err instanceof Error?err.message:'权限设置失败'))}/><span>允许移入系统回收站</span></label>
      <label className="checkbox-line perm-toggle is-danger"><input type="checkbox" checked={p.permanentDelete} onChange={e=>void onSetPermission(r.id,p.rename,p.recycle,e.target.checked).catch(err=>notify(err instanceof Error?err.message:'权限设置失败'))}/><span>允许永久删除</span></label>
     </div>
    </article>;
   })}
  </div>}
  <article className="panel scan-rules-panel">
   <div className="section-heading">
    <div>
     <h3>扫描排除目录与自动增量扫描</h3>
     <p>扫描时默认跳过 Windows/macOS 系统受保护目录（如 $RECYCLE.BIN、System Volume Information）；可额外添加需忽略的子目录名。</p>
    </div>
   </div>
   <div className="scan-rules-grid">
    <div className="scan-rules-block">
     <label className="scan-rules-label">自定义忽略子目录名（不区分大小写）</label>
     <div className="scan-ignore-input-row">
      <input
       value={scanIgnoreInput}
       disabled={scanPrefsBusy}
       placeholder="输入目录名，如 Temp、Sample、Games..."
       onChange={e=>setScanIgnoreInput(e.target.value)}
       onKeyDown={e=>{
        if(e.key==='Enter'){
         e.preventDefault();
         const name=scanIgnoreInput.trim();
         if(!name||/[\\/]/.test(name)){notify('请输入单个子目录名（不能包含路径分隔符）');return;}
         if(scanIgnoreDirs.some(d=>d.toLowerCase()===name.toLowerCase())){setScanIgnoreInput('');return;}
         setScanIgnoreInput('');
         void updateScanPrefs({scanIgnoreDirs:[...scanIgnoreDirs,name]},`已添加忽略目录「${name}」`);
        }
       }}
      />
      <Button disabled={scanPrefsBusy||!scanIgnoreInput.trim()} onClick={()=>{
       const name=scanIgnoreInput.trim();
       if(!name||/[\\/]/.test(name)){notify('请输入单个子目录名（不能包含路径分隔符）');return;}
       if(scanIgnoreDirs.some(d=>d.toLowerCase()===name.toLowerCase())){setScanIgnoreInput('');return;}
       setScanIgnoreInput('');
       void updateScanPrefs({scanIgnoreDirs:[...scanIgnoreDirs,name]},`已添加忽略目录「${name}」`);
      }}>添加</Button>
     </div>
     <div className="scan-ignore-chips">
      {scanIgnoreDirs.map(dir=><span className="scan-ignore-chip" key={dir}>{dir}<button type="button" disabled={scanPrefsBusy} aria-label={`移除忽略目录 ${dir}`} onClick={()=>void updateScanPrefs({scanIgnoreDirs:scanIgnoreDirs.filter(d=>d!==dir)},`已移除忽略目录「${dir}」`)}><X size={12}/></button></span>)}
      {['Temp','Sample','@eaDir','Downloading','Games'].filter(preset=>!scanIgnoreDirs.some(d=>d.toLowerCase()===preset.toLowerCase())).map(preset=><button type="button" className="scan-ignore-preset" key={preset} disabled={scanPrefsBusy} onClick={()=>void updateScanPrefs({scanIgnoreDirs:[...scanIgnoreDirs,preset]},`已添加忽略目录「${preset}」`)}>+ {preset}</button>)}
     </div>
    </div>
    <div className="scan-rules-block">
     <label className="scan-rules-label">自动增量扫描（仅空闲且未播放时静默运行）</label>
     <div className="scan-auto-controls">
      <label className="checkbox-line perm-toggle">
       <input type="checkbox" disabled={scanPrefsBusy} checked={autoScanOnStartup} onChange={e=>void updateScanPrefs({autoScanOnStartup:e.target.checked},e.target.checked?'已开启启动时静默增量扫描':'已关闭启动时静默增量扫描')}/>
       <span>启动应用时静默增量扫描</span>
      </label>
      <label className="scan-interval-row">
       <span>定时增量扫描</span>
       <select aria-label="定时增量扫描间隔" disabled={scanPrefsBusy} value={autoScanInterval} onChange={e=>void updateScanPrefs({autoScanIntervalMinutes:Number(e.target.value)},Number(e.target.value)>0?`已开启每 ${e.target.value} 分钟静默增量扫描`:'已关闭定时增量扫描')}>
        <option value={0}>关闭</option>
        <option value={30}>每 30 分钟</option>
        <option value={60}>每 1 小时</option>
        <option value={120}>每 2 小时</option>
        <option value={360}>每 6 小时</option>
       </select>
      </label>
     </div>
    </div>
   </div>
  </article>
  </>}

  {tab==='recycle'&&<>
  <SectionTitle title={`回收记录${recycleData.total?` (${recycleData.total})`:''}`}>
   <div className="inline-search-box"><Search size={14}/><input aria-label="搜索回收记录" placeholder="搜索文件名或原目录" value={recycleQuery} onChange={e=>{setRecycleQuery(e.target.value);setRecyclePage(1);}}/>{recycleQuery&&<button type="button" className="search-clear-btn" aria-label="清空回收记录搜索" onClick={()=>{setRecycleQuery('');setRecyclePage(1);}}><X size={12}/></button>}</div>
   <Button disabled={recycleBusy} onClick={refreshAll}><RefreshCw size={15}/>核对回收站</Button>
   <Button onClick={()=>void fileOpLive({action:'recycle-bin'}).catch(err=>notify(err instanceof Error?err.message:'无法打开系统回收站'))}><Trash2 size={15}/>打开系统回收站</Button>
  </SectionTitle>
  {recycleData.items.length>0&&<div className="result-bar">
   <span>已选 {chosen.length} / {selectable.length} 项（本页）</span>
   <div className="actions">
    <Button disabled={recycleBusy||!selectable.length} onClick={()=>setPicked(selectable.map(i=>i.id))}>全选本页</Button>
    <Button disabled={recycleBusy||!selectable.length} onClick={()=>setPicked(prev=>selectable.filter(i=>!prev.includes(i.id)).map(i=>i.id))}>反选本页</Button>
    <Button disabled={recycleBusy||!chosen.length} onClick={()=>setPicked([])}>取消选择</Button>
    {chosen.some(i=>i.status==='available')&&<Button className="primary" disabled={recycleBusy} onClick={()=>void runRecordBatch(chosen.filter(i=>i.status==='available').map(i=>i.id),'restore')}>恢复所选</Button>}
    {chosen.some(i=>i.status==='available')&&<Button className="danger" disabled={recycleBusy} onClick={()=>setConfirmDeleteIds(chosen.map(i=>i.id))}>永久删除所选</Button>}
    {chosen.length>0&&chosen.every(i=>['restored','missing','deleted'].includes(i.status))&&<Button disabled={recycleBusy} onClick={()=>void runRecordBatch(chosen.map(i=>i.id),'clear')}>清除所选记录</Button>}
   </div>
  </div>}
  {confirmDeleteIds.length>0&&<Notice tone="error">确认永久删除这 {confirmDeleteIds.length} 项记录对应的回收站文件？删除后无法通过系统回收站恢复。<Button className="danger" disabled={recycleBusy} onClick={()=>void runRecordBatch(confirmDeleteIds,'delete')}>确认永久删除</Button><Button onClick={()=>setConfirmDeleteIds([])}>取消</Button></Notice>}
  {!recycleData.items.length?<Empty title="暂无回收记录">仅在启用目录权限并移入系统回收站后产生记录。</Empty>:<div className="live-series-grid">
   {recycleData.items.map(rec=>{
    const disabled=recycleBusy||['offline','review','pending'].includes(rec.status);
    return <article className="panel" key={rec.id}>
     <div className="section-heading">
      <label className="checkbox-line"><input type="checkbox" disabled={disabled} checked={picked.includes(rec.id)} onChange={e=>setPicked(prev=>e.target.checked?[...new Set([...prev,rec.id])]:prev.filter(id=>id!==rec.id))}/><strong>{rec.title}</strong></label>
      <Badge tone={rec.status==='available'?'green':rec.status==='deleted'||rec.status==='missing'?'amber':undefined}>{recycleLabels[rec.status]||rec.status}</Badge>
     </div>
     <p>{rec.source}</p>
     <small>{formatBytes(rec.size)}{rec.created_at?` · ${new Date(rec.created_at*1000).toLocaleString('zh-CN')}`:''}</small>
     {rec.error&&<p>{rec.error}</p>}
     <div className="actions">
      {rec.status==='available'&&<><Button className="primary" disabled={recycleBusy} onClick={()=>void runRecordBatch([rec.id],'restore')}>恢复原目录</Button><Button className="danger" disabled={recycleBusy} onClick={()=>setConfirmDeleteIds([rec.id])}>永久删除</Button></>}
      {['restored','missing','deleted'].includes(rec.status)&&<Button disabled={recycleBusy} onClick={()=>void runRecordBatch([rec.id],'clear')}>清除记录</Button>}
      {rec.can_recheck&&<Button disabled={recycleBusy} onClick={async()=>{try{await fileOpLive({action:'recheck-record',id:rec.id});onReload();refreshAll();}catch(err){notify(err instanceof Error?err.message:'核对失败');}}}>核对结果</Button>}
     </div>
    </article>;
   })}
  </div>}
  <FloatingPagination page={recycleData.page} pages={recycleData.pages} total={recycleData.total} pageSize={30} visibleCount={recycleData.items.length} disabled={recycleBusy} label="回收记录分页" onPageChange={p=>{setRecyclePage(p);window.scrollTo(0,0);}}/>
  </>}

  {tab==='states'&&<>
  <SectionTitle title={`文件状态管理${stateData.total?` (${stateData.total})`:''}`}>
   <div className="inline-search-box"><Search size={14}/><input aria-label="筛选文件路径" placeholder="按目录或文件名过滤本页…" value={stateQuery} onChange={e=>setStateQuery(e.target.value)}/>{stateQuery&&<button type="button" className="search-clear-btn" aria-label="清空路径筛选" onClick={()=>setStateQuery('')}><X size={12}/></button>}</div>
   <select aria-label="文件状态筛选" value={stateFilter} onChange={e=>{setStateFilter(e.target.value as typeof stateFilter);setStatePage(1);setStatePicked([]);}}>
    <option value="all">全部异常状态</option>
    <option value="missing">文件缺失</option>
    <option value="recycled">已移入系统回收站</option>
    <option value="review">待核对</option>
    <option value="pending">操作中</option>
   </select>
   <Button disabled={stateBusy} onClick={refreshStates}><RefreshCw size={15}/>刷新状态</Button>
  </SectionTitle>
  {stateData.items.length>0&&<div className="result-bar">
   <span>已选 {stateChosen.length} / {stateSelectable.length} 项（本页 · 共 {stateData.total} 项）</span>
   <div className="actions">
    <Button disabled={stateBusy||!stateSelectable.length} onClick={()=>setStatePicked(stateSelectable.map(i=>i.id))}>全选本页</Button>
    <Button disabled={stateBusy||!stateSelectable.length} onClick={()=>setStatePicked(prev=>stateSelectable.filter(i=>!prev.includes(i.id)).map(i=>i.id))}>反选本页</Button>
    <Button disabled={stateBusy||!stateChosen.length} onClick={()=>setStatePicked([])}>取消选择</Button>
    {stateChosenRecheckable.length>0&&<Button disabled={stateBusy} onClick={()=>void runStateBatch(stateChosenRecheckable.map(i=>i.id),'recheck')}>批量核对恢复 ({stateChosenRecheckable.length})</Button>}
    {stateChosenMissing.length>0&&<Button className="danger" disabled={stateBusy} onClick={()=>setConfirmForgetIds(stateChosenMissing.map(i=>i.id))}>批量移除记录 ({stateChosenMissing.length})</Button>}
   </div>
  </div>}
  {stateHint&&<Notice tone={stateHint.needsScan?'info':'error'}>{stateHint.text}{stateHint.needsScan&&<Button className="primary" disabled={scanBusy} onClick={()=>{setStateHint(null);void onStartScan().catch(err=>notify(err instanceof Error?err.message:'启动扫描失败'));}}>立即重新扫描目录</Button>}<Button onClick={()=>setStateHint(null)}>关闭提示</Button></Notice>}
  {confirmForgetIds.length>0&&<Notice tone="error">确认从媒体库移除这 {confirmForgetIds.length} 条缺失索引记录？不会删除磁盘文件；文件恢复后重新扫描将作为新记录收录。<Button className="danger" disabled={stateBusy} onClick={()=>void runStateBatch(confirmForgetIds,'forget')}>确认移除记录</Button><Button disabled={stateBusy} onClick={()=>setConfirmForgetIds([])}>取消</Button></Notice>}
  {!visibleStateItems.length?<Empty title={stateData.items.length?'当前筛选无匹配记录':'暂无异常文件状态'}>{stateData.items.length?'请调整目录或文件名筛选词。':'所有已索引的视频文件均正常在位。'}</Empty>:<div className="live-series-grid">
   {visibleStateItems.map(item=>{
    const disabled=stateBusy||item.status==='pending';
    return <article className="panel" key={item.id}>
     <div className="section-heading">
      <label className="checkbox-line"><input type="checkbox" disabled={disabled} checked={statePicked.includes(item.id)} onChange={e=>setStatePicked(prev=>e.target.checked?[...new Set([...prev,item.id])]:prev.filter(id=>id!==item.id))}/><strong>{item.title}</strong></label>
      <Badge tone="amber">{item.source_change_id?'来源变更待确认':fileStateLabels[item.status]||item.status}</Badge>
     </div>
     <p>{item.path}</p>
     <div className="actions">
      {!item.source_change_id&&!item.recycle_id&&<Button disabled={disabled} onClick={()=>void runStateBatch([item.id],'recheck')}>核对恢复</Button>}
      {item.status==='recycled'&&item.recycle_id&&<Button disabled={stateBusy} onClick={()=>setTab('recycle')}>前往回收记录</Button>}
      {(item.status==='missing'||(item.status==='recycled'&&!item.recycle_id))&&<Button className="danger" disabled={stateBusy} onClick={()=>void runStateBatch([item.id],'forget')}>仅移除记录</Button>}
     </div>
    </article>;
   })}
  </div>}
  <FloatingPagination page={stateData.page} pages={stateData.pages} total={stateData.total} pageSize={30} visibleCount={visibleStateItems.length} disabled={stateBusy} label="文件状态分页" onPageChange={p=>{setStatePage(p);window.scrollTo(0,0);}}/>

  <article className="panel" style={{marginTop:'16px',padding:'16px 18px'}}>
   <div className="section-heading">
    <div>
     <h3>媒体健康巡检 <Badge tone={anomalousItems.length+failedThumbs.total>0?'amber':'green'}>{anomalousItems.length+failedThumbs.total>0?`${anomalousItems.length+failedThumbs.total} 项需关注`:'全部健康'}</Badge></h3>
     <p>自动检测 0 字节、缺视频轨、无法探测时长的异常媒体，以及缩略图抽帧失败记录；所有操作均只读核查或重建应用自有缩略图缓存。</p>
    </div>
    <div className="actions">
     {failedThumbs.items.length>0&&<Button className="primary" disabled={healthBusy} onClick={async()=>{
      setHealthBusy(true);
      let ok=0;
      try{
       for(const ft of failedThumbs.items){
        try{await retryLiveThumbnail(ft.media_id);ok++;}catch{}
       }
       setHealthTick(v=>v+1);onReload();
       notify(`已为 ${ok}/${failedThumbs.items.length} 部影片重新发起缩略图抽帧。`);
      }finally{setHealthBusy(false);}
     }}><RefreshCw size={14}/>批量重抽失败缩略图 ({failedThumbs.total})</Button>}
     <Button disabled={healthBusy} onClick={()=>setHealthTick(v=>v+1)}><RefreshCw size={14}/>重新巡检</Button>
    </div>
   </div>
   {(anomalousItems.length>0||failedThumbs.items.length>0)&&<div className="stack" style={{marginTop:'12px',gap:'8px'}}>
    {anomalousItems.map(item=><div key={`anom-${item.id}`} className="dup-item-row">
     <div className="dup-item-main">
      <div className="dup-item-title">
       <strong>{item.title}</strong>
       <Badge tone="amber">元数据/流异常</Badge>
       {item.fileSizeBytes===0&&<span className="dup-spec-pill">0 B</span>}
       {!item.duration&&<span className="dup-spec-pill">无时长</span>}
      </div>
      <small className="dup-item-path" title={item.folder}>{item.filename}</small>
     </div>
     <div className="actions">
      {onOpenMedia&&item.nativeData?.mediaId&&<Button onClick={()=>onOpenMedia(item.nativeData!.mediaId)}>查看详情<ArrowUpRight size={14}/></Button>}
      {item.nativeData?.mediaId&&<Button title="定位文件" onClick={()=>void runLiveMediaAction(item.nativeData!.mediaId,'reveal').catch(err=>notify(err instanceof Error?err.message:'无法定位文件'))}><FolderOpen size={14}/></Button>}
     </div>
    </div>)}
    {failedThumbs.items.map(ft=><div key={`thumb-${ft.media_id}`} className="dup-item-row">
     <div className="dup-item-main">
      <div className="dup-item-title">
       <strong>{ft.title}</strong>
       <Badge tone="amber">缩略图失败</Badge>
      </div>
      {ft.last_error&&<small className="dup-item-path">{ft.last_error}</small>}
     </div>
     <div className="actions">
      <Button disabled={healthBusy} onClick={async()=>{try{await retryLiveThumbnail(ft.media_id);setHealthTick(v=>v+1);notify(`已重新排队抽帧「${ft.title}」。`);}catch(err){notify(err instanceof Error?err.message:'重抽缩略图失败');}}}>重抽缩略图</Button>
      {onOpenMedia&&<Button onClick={()=>onOpenMedia(ft.media_id)}>详情<ArrowUpRight size={14}/></Button>}
     </div>
    </div>)}
   </div>}
  </article>

  {sourceChanges.length>0&&<>
   <SectionTitle title={`来源变更待确认 (${sourceChanges.length})`}/>
   <div className="live-series-grid">
    {sourceChanges.map(item=><article className="panel" key={item.id}>
     <div className="section-heading"><strong>{item.title}</strong><Badge tone="amber">{item.kind==='replacement'?'文件身份已变化':'源文件有变化'}</Badge></div>
     <p>{item.source}</p>
     <small>{formatBytes(item.size)}</small>
     <div className="actions">
      <Button className="primary" onClick={async()=>{try{await fileOpLive({action:'resolve-source',id:item.id,decision:'keep',signature:item.signature});onReload();refreshAll();notify('已保留原媒体信息。');}catch(err){notify(err instanceof Error?err.message:'操作失败');}}}>保留原媒体信息</Button>
      <Button onClick={async()=>{try{await fileOpLive({action:'resolve-source',id:item.id,decision:'reset',signature:item.signature});onReload();refreshAll();notify('已作为新视频重新收录。');}catch(err){notify(err instanceof Error?err.message:'操作失败');}}}>作为新视频</Button>
     </div>
    </article>)}
   </div>
  </>}
  </>}

  {tab==='duplicates'&&<>
   <SectionTitle title="重复与多版本视频检测">
    <div className="actions">
     {dupReport&&dupReport.groups.some(g=>g.items.some(it=>!it.recommended))&&<Button className="danger" disabled={dupBusy} onClick={()=>{const targets=dupReport.groups.flatMap(g=>g.items.filter(it=>!it.recommended).map(it=>({id:it.id,title:it.title})));setConfirmDupBatch({label:`全部 ${dupReport.total_groups} 组重复项`,items:targets,bytes:dupReport.reclaimable_bytes});}}><Trash2 size={15}/>一键回收全部低画质副本</Button>}
     <Button disabled={dupLoading} onClick={()=>setDupTick(v=>v+1)}><RefreshCw size={15}/>{dupLoading?'检测中…':'重新检测'}</Button>
    </div>
   </SectionTitle>
   {dupReport&&dupReport.total_groups>0&&<>
    <Notice tone="info">发现 {dupReport.total_groups} 组疑似重复/多版本（共 {dupReport.total_items} 个视频，除推荐保留的高画质版外预计可释放 {formatBytes(dupReport.reclaimable_bytes)||'0 B'}）。清理操作严格受目录「系统回收」权限保护，不会永久删除文件。</Notice>
    <div className="actions" style={{gap:8,flexWrap:'wrap',marginBottom:8}}>
     {([['all','全部重复组'],['large','可释放 ≥ 1 GB'],['number','仅相同番号'],['exact','完全同大小与时长']] as const).map(([key,label])=><Button key={key} className={dupFilter===key?'primary':undefined} onClick={()=>setDupFilter(key)}>{label}</Button>)}
    </div>
   </>}
   {confirmDupBatch&&<Notice tone="error">确认将「{confirmDupBatch.label}」中的 {confirmDupBatch.items.length} 个非推荐低画质副本移入系统回收站（预计释放 {formatBytes(confirmDupBatch.bytes)||'0 B'}）？<Button className="danger" disabled={dupBusy} onClick={async()=>{setDupBusy(true);let ok=0,failed=0,lastErr='';try{for(const it of confirmDupBatch.items){try{const res=await fileOpLive({action:'recycle',id:it.id});if(res&&res.ok===true)ok++;else{failed++;if(typeof res?.message==='string'&&res.message)lastErr=res.message;}}catch(err){failed++;if(err instanceof Error)lastErr=err.message;}}if(ok>0){onReload();refreshAll();}setConfirmDupBatch(null);notify(failed?`已移入回收站 ${ok} 个，跳过/失败 ${failed} 个${lastErr?`（${lastErr}）`:''}。`:`已将 ${ok} 个低画质副本移入系统回收站，可在回收记录中恢复。`);}finally{setDupBusy(false);}}}>确认批量移入回收站</Button><Button disabled={dupBusy} onClick={()=>setConfirmDupBatch(null)}>取消</Button></Notice>}
   {confirmDupRecycle&&<Notice tone="error">确认将重复项「{confirmDupRecycle.title}」移入系统回收站？（{confirmDupRecycle.path}）<Button className="danger" disabled={dupBusy} onClick={async()=>{setDupBusy(true);try{const res=await fileOpLive({action:'recycle',id:confirmDupRecycle.id});if(res&&res.ok===true){notify(`已将「${confirmDupRecycle.title}」移入系统回收站，可在回收记录中恢复。`);setConfirmDupRecycle(null);onReload();refreshAll();}else{notify(typeof res?.message==='string'&&res.message?res.message:'无法移入系统回收站，请检查对应目录的回收权限。');}}catch(err){notify(err instanceof Error?err.message:'移入系统回收站失败');}finally{setDupBusy(false);}}}>确认移入回收站</Button><Button disabled={dupBusy} onClick={()=>setConfirmDupRecycle(null)}>取消</Button></Notice>}
   {dupLoading&&!dupReport?<div className="skeleton"/>:!dupReport||!dupReport.groups.length?<Empty title="未发现重复或多版本视频">当前媒体库内未检测到相同番号、完全相同大小时长或同名同片长的重复文件。</Empty>:<div className="stack dup-groups-list">
    {dupReport.groups.filter(g=>dupFilter==='all'?true:dupFilter==='large'?g.reclaimable_bytes>=1024*1024*1024:dupFilter==='number'?g.reason==='number':g.reason==='exact-size').map((g,gi)=><article className="panel dup-group-card" key={`${g.reason}-${gi}`}>
     <div className="section-heading">
      <div><strong>{g.label}</strong><small>{g.items.length} 个文件 · 预计可释放 {formatBytes(g.reclaimable_bytes)||'0 B'}</small></div>
      <div className="actions">
       <Button onClick={()=>setCompareItems(g.items)}>卷帘画质对比</Button>
       {g.items.filter(it=>!it.recommended).length>1&&<Button className="danger" disabled={dupBusy} onClick={()=>setConfirmDupBatch({label:g.label,items:g.items.filter(it=>!it.recommended).map(it=>({id:it.id,title:it.title})),bytes:g.reclaimable_bytes})}><Trash2 size={14}/>仅保留推荐版</Button>}
       <Badge tone={g.reason==='exact-size'||g.reason==='multi-quality'?'amber':'neutral'}>{g.reason==='number'?'相同番号':g.reason==='exact-size'?'相同大小与时长':g.reason==='multi-quality'?'同片多画质版本':'同名同片长'}</Badge>
      </div>
     </div>
     <div className="dup-items-list">
      {g.items.map(item=><div className={`dup-item-row ${item.recommended?'is-recommended':''}`} key={item.id}>
       <div className="dup-item-main">
        <div className="dup-item-title">
         <strong>{item.title}</strong>
         {item.recommended&&<Badge tone="green">推荐保留{[item.resolution,item.subtitle_count>0?'含字幕':''].filter(Boolean).length?` · ${[item.resolution,item.subtitle_count>0?'含字幕':''].filter(Boolean).join('/')}`:''}</Badge>}
         {item.resolution&&<span className="dup-spec-pill">{item.resolution}</span>}
         {item.video_codec&&<span className="dup-spec-pill">{item.video_codec}</span>}
         {item.audio_codec&&<span className="dup-spec-pill">{item.audio_codec}</span>}
         {item.bitrate_mbps>0&&<span className="dup-spec-pill">{item.bitrate_mbps} Mbps</span>}
         {item.subtitle_count>0&&<Badge tone="green">字幕 · {item.subtitle_count}</Badge>}
         {item.ext&&<span className="dup-spec-pill">{item.ext}</span>}
         {item.size>0&&<span className="dup-spec-pill">{formatBytes(item.size)}</span>}
        </div>
        <small className="dup-item-path" title={item.path}>{item.path}</small>
       </div>
       <div className="actions">
        {!item.recommended&&<Button className="danger" disabled={dupBusy} onClick={()=>setConfirmDupRecycle({id:item.id,title:item.title,path:item.path})}><Trash2 size={14}/>移入回收站</Button>}
        {onOpenMedia&&<Button onClick={()=>onOpenMedia(item.id)}>查看详情<ArrowUpRight size={14}/></Button>}
        <Button title="在资源管理器中显示" aria-label={`在资源管理器中显示 ${item.title}`} onClick={()=>void runLiveMediaAction(item.id,'reveal').catch(err=>notify(err instanceof Error?err.message:'无法打开文件位置'))}><FolderOpen size={15}/></Button>
       </div>
      </div>)}
     </div>
    </article>)}
   </div>}
   {compareItems&&<VersionCompareModal items={compareItems} onRecycle={it=>setConfirmDupRecycle({id:it.id,title:it.title,path:it.path||''})} onClose={()=>setCompareItems(null)}/>}
  </>}

  {tab==='stats'&&<>
   <SectionTitle title="媒体库统计与观影足迹">
    <div className="actions">
     {statsData&&statsData.total_items>0&&<Button className="primary" onClick={()=>{try{downloadInsightsPoster(statsData);notify('已导出高清观影足迹海报 (.png)');}catch(err){notify(err instanceof Error?err.message:'导出观影海报失败');}}}>导出观影海报 (.png)</Button>}
     <Button disabled={exportingNfo} onClick={async()=>{setExportingNfo(true);try{const res=await exportLiveCsv();if(!res.cancelled)notify(`已导出 ${Number(res.count??0)} 条片库清单至 ${String(res.path??'')}`);}catch(err){notify(err instanceof Error?err.message:'导出 CSV 失败');}finally{setExportingNfo(false);}}}>导出片库清单 (.csv)</Button>
     <Button disabled={exportingNfo} onClick={async()=>{setExportingNfo(true);try{const res=await exportLiveNfo({onlyMatched:true});if(!res.cancelled)notify(`已导出 ${Number(res.count??0)} 份已匹配作品 .nfo 至 ${String(res.path??'')}`);}catch(err){notify(err instanceof Error?err.message:'导出 .nfo 失败');}finally{setExportingNfo(false);}}}>{exportingNfo?'导出中…':'批量导出已匹配 .nfo'}</Button>
     <Button disabled={statsLoading} onClick={()=>setStatsTick(v=>v+1)}><RefreshCw size={15}/>{statsLoading?'统计中…':'刷新统计'}</Button>
    </div>
   </SectionTitle>
   {statsLoading&&!statsData?<div className="skeleton"/>:!statsData||statsData.total_items===0?<Empty title="暂无统计数据">添加并扫描本地视频目录后，这里会展示画质分布、总时长与观影足迹。</Empty>:(()=>{
    const totalHours=(statsData.total_duration_seconds/3600);
    const watchedPct=statsData.total_items>0?Math.round((statsData.watched_count/statsData.total_items)*100):0;
    const matchedPct=statsData.total_items>0?Math.round((statsData.matched_count/statsData.total_items)*100):0;
    const resColors:Record<string,string>={'8K':'#a855f7','4K':'#f59e0b','QHD':'#38bdf8','FHD':'#22c55e','HD':'#60a5fa','SD':'#94a3b8','OTHER':'#64748b'};
    const resTotal=Math.max(1,statsData.resolutions.reduce((s,r)=>s+r.count,0));
    return <div className="insights-layout">
     <div className="insights-kpi-grid">
      <div className="panel insights-kpi"><span>总影片数</span><strong>{statsData.total_items}</strong><small>已匹配资料 {statsData.matched_count} 部（{matchedPct}%）</small></div>
      <div className="panel insights-kpi"><span>总片长</span><strong>{totalHours>=10?`${Math.round(totalHours)} 小时`:`${totalHours.toFixed(1)} 小时`}</strong><small>约 {Math.round(statsData.total_duration_seconds/60)} 分钟</small></div>
      <div className="panel insights-kpi"><span>媒体总占用</span><strong>{formatBytes(statsData.total_bytes)||'0 B'}</strong><small>{statsData.formats.slice(0,3).map(f=>`${f.ext} ${f.count}`).join(' · ')||'本地视频'}</small></div>
      <div className="panel insights-kpi"><span>观影完成率</span><strong>{watchedPct}%</strong><small>已看 {statsData.watched_count} · 在看 {statsData.in_progress_count} · 收藏 {statsData.favorite_count}</small></div>
     </div>
     <article className="panel insights-card">
      {(()=>{
       const tot=Math.max(1,statsData.total_items);
       const coverScore=(1-Math.min(1,statsData.completeness.missing_cover/tot))*30;
       const matchScore=(statsData.matched_count/tot)*25;
       const metaScore=(1-Math.min(1,(statsData.completeness.missing_overview+statsData.completeness.missing_actors)/(tot*2)))*20;
       const subScore=(1-Math.min(1,statsData.completeness.missing_subtitles/tot))*15;
       const fileScore=(1-Math.min(1,stateData.total/tot))*10;
       const healthScore=Math.max(0,Math.min(100,Math.round(coverScore+matchScore+metaScore+subScore+fileScore)));
       const healthTone=healthScore>=85?'green':healthScore>=60?'amber':undefined;
       return <div className="section-heading" style={{marginBottom:10}}>
        <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
         <h3 style={{margin:0}}>片库健康度综合体检</h3>
         <Badge tone={healthTone}>健康分 {healthScore} / 100</Badge>
         {stateData.total>0&&<Badge tone="amber">{stateData.total} 项文件状态待核对</Badge>}
        </div>
        <div className="actions" style={{gap:6}}>
         <Button onClick={()=>setTab('duplicates')}>排查重复大文件</Button>
         <Button onClick={()=>setTab('space')}>空间瘦身治理</Button>
         <Button onClick={()=>setTab('states')}>文件异常与缩略图</Button>
        </div>
       </div>;
      })()}
      <div className="insights-kpi-grid">
       {([
        ['unmatched','待刮削',statsData.completeness.unmatched,'尚未匹配外部元数据'],
        ['cover','缺封面',statsData.completeness.missing_cover,'未生成缩略图或自定义封面'],
        ['overview','缺简介',statsData.completeness.missing_overview,'未填写作品剧情简介'],
        ['actors','缺演员',statsData.completeness.missing_actors,'未关联任何演职人员'],
       ] as const).map(([kind,label,cnt,desc])=><div key={kind} className="panel insights-kpi">
        <span>{label}</span>
        <strong>{cnt}</strong>
        <small>{desc}</small>
        {cnt>0&&onBatchScrape&&<Button onClick={async()=>{try{const batch=await fetchLiveIncompleteMedia(kind,60);if(!batch.length){notify(`当前没有「${label}」作品。`);return;}onBatchScrape(batch);}catch(err){notify(err instanceof Error?err.message:'加载缺失作品失败');}}}>送入批量刮削 ({Math.min(cnt,60)})</Button>}
       </div>)}
       <div className="panel insights-kpi">
        <span>缺外挂字幕</span>
        <strong>{statsData.completeness.missing_subtitles}</strong>
        <small>未检测到同目录或托管字幕</small>
        {statsData.completeness.missing_subtitles>0&&(onExploreNoSubtitles||onExploreQuery)&&<Button onClick={()=>onExploreNoSubtitles?onExploreNoSubtitles():onExploreQuery?.('')}>前往筛选无字幕 ({statsData.completeness.missing_subtitles})</Button>}
       </div>
      </div>
     </article>
     {statsData.resolutions.length>0&&<article className="panel insights-card">
      <h3>画质分布</h3>
      <div className="storage-bar" role="img" aria-label="画质分布占比条">{statsData.resolutions.map(r=><span key={r.key} style={{width:`${Math.max(3,(r.count/resTotal)*100)}%`,background:resColors[r.key]||'#64748b'}} title={`${r.label}：${r.count} 部`}/>)}</div>
      <div className="storage-legend">{statsData.resolutions.map(r=><span key={r.key}><i style={{background:resColors[r.key]||'#64748b'}}/>{r.label} <em>{r.count} 部（{Math.round((r.count/resTotal)*100)}%）</em></span>)}</div>
     </article>}
     {(()=>{
      const series=activityRange==='30d'
       ?statsData.daily_activity.map(d=>({label:d.date.slice(5),full:d.date,count:d.count,hours:d.hours}))
       :statsData.monthly_activity.map(mo=>({label:mo.month.slice(2),full:mo.month,count:mo.count,hours:mo.hours}));
      const totalPlayed=series.reduce((s,x)=>s+x.count,0);
      const totalPeriodHours=series.reduce((s,x)=>s+x.hours,0);
      const maxCnt=Math.max(1,...series.map(x=>x.count));
      const chartW=600,chartH=132,padB=22,padT=10,plotH=chartH-padB-padT;
      const step=series.length?chartW/series.length:20;
      const barW=Math.max(6,Math.min(28,step*0.64));
      return <article className="panel insights-card">
       <div className="section-heading">
        <div>
         <h3>观影习惯与活跃度看板</h3>
         <p>{activityRange==='30d'?'最近 30 天':'最近 12 个月'}共观看 {totalPlayed} 部（{totalPeriodHours.toFixed(1)} 小时） · 累计已看时长 {statsData.watched_hours.toFixed(1)} 小时</p>
        </div>
        <div className="segmented" role="group" aria-label="观影趋势时间范围">
         <Button aria-pressed={activityRange==='30d'} onClick={()=>setActivityRange('30d')}>近 30 天</Button>
         <Button aria-pressed={activityRange==='12m'} onClick={()=>setActivityRange('12m')}>近 12 个月</Button>
        </div>
       </div>
       {totalPlayed===0?<p className="tab-context">该时间段内暂无观影记录，开始播放影片后这里将自动绘制活跃度趋势。</p>:<div className="viewing-chart-wrap">
        <svg className="viewing-chart-svg" viewBox={`0 0 ${chartW} ${chartH}`} role="img" aria-label={activityRange==='30d'?'近 30 天观影活跃度柱状图':'近 12 个月观影活跃度柱状图'}>
         {series.map((pt,i)=>{
          const h=pt.count>0?Math.max(4,Math.round((pt.count/maxCnt)*plotH)):2;
          const x=i*step+(step-barW)/2;
          const y=padT+plotH-h;
          const showTick=activityRange==='12m'||i===0||i===series.length-1||i%5===0;
          return <g key={pt.full}>
           <rect x={x} y={y} width={barW} height={h} rx={Math.min(4,barW/2)} className={pt.count>0?'viewing-bar':'viewing-bar is-empty'}>
            <title>{`${pt.full}：${pt.count} 部${pt.hours>0?` · ${pt.hours} 小时`:''}`}</title>
           </rect>
           {showTick&&<text x={x+barW/2} y={chartH-4} textAnchor="middle" className="viewing-axis-label">{pt.label}</text>}
          </g>;
         })}
        </svg>
       </div>}
       {statsData.yearly_heatmap.length>0&&(()=>{
        const activeDays=statsData.yearly_heatmap.filter(d=>d.count>0).length;
        const yearTotal=statsData.yearly_heatmap.reduce((s,d)=>s+d.count,0);
        return <div className="yearly-heatmap-wrap">
         <div className="yearly-heatmap-head">
          <span>近 364 天观影热力日历（点击有记录的日期查看当日观影日记）</span>
          <small>活跃 {activeDays} 天 · 累计 {yearTotal} 部</small>
         </div>
         <div className="yearly-heatmap-grid" role="img" aria-label={`近 364 天观影热力日历，活跃 ${activeDays} 天`}>
          {statsData.yearly_heatmap.map(cell=>{
           const lvl=cell.count<=0?0:cell.count===1?1:cell.count<=3?2:cell.count<=6?3:4;
           const selected=journalDate===cell.date;
           return cell.count>0?<button key={cell.date} type="button" className={`heatmap-cell lvl-${lvl}`} style={{border:selected?'1.5px solid var(--text)':'0',padding:0,cursor:'pointer',transform:selected?'scale(1.25)':undefined}} aria-label={`查看 ${cell.date} 观影日记（${cell.count} 部）`} aria-pressed={selected} title={`${cell.date}：${cell.count} 部（点击展开当日观影日记）`} onClick={()=>setJournalDate(selected?'':cell.date)}/>:<span key={cell.date} className="heatmap-cell lvl-0" title={`${cell.date}：0 部`}/>;
          })}
         </div>
         {journalDate&&<div className="hub-section-card" style={{marginTop:12,padding:'12px 14px'}}>
          <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,marginBottom:8}}>
           <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
            <strong style={{fontSize:13.5}}>📅 观影日记 · {journalDate}</strong>
            {journalDay&&<Badge tone="green">{journalDay.count} 部 · {Math.round(journalDay.total_duration_seconds/60)} 分钟</Badge>}
           </div>
           <Button style={{minHeight:26,padding:'2px 8px',fontSize:12}} onClick={()=>setJournalDate('')}><X size={12}/>收起</Button>
          </div>
          {journalLoading?<p className="tab-context">正在载入当日观影记录…</p>:!journalDay||!journalDay.items.length?<p className="tab-context">当日暂无详细观影记录。</p>:<div style={{display:'flex',flexDirection:'column',gap:6}}>
           {journalDay.items.map(item=>{
            const short=Math.min(item.width||0,item.height||0);
            const resLbl=short>=4320?'8K':short>=2160?'4K':short>=1440?'2K':short>=1080?'1080P':short>=720?'720P':'';
            return <div key={item.id} style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',gap:10,padding:'8px 10px',borderRadius:9,background:'color-mix(in srgb,var(--bg) 45%,var(--surface))'}}>
             <div style={{minWidth:0,flex:1}}>
              <div style={{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap'}}>
               {item.played_at&&<Badge>{item.played_at}</Badge>}
               <strong style={{fontSize:13}}>{item.title}</strong>
               {resLbl&&<Badge>{resLbl}</Badge>}
               {item.rating!=null&&<Badge tone="amber">★ {item.rating}/5</Badge>}
               {item.watched&&<Badge tone="green">已看完</Badge>}
              </div>
              {item.user_note&&<p style={{margin:'5px 0 0',fontSize:12,color:'var(--muted)',lineHeight:1.45,whiteSpace:'pre-wrap'}}>{item.user_note.slice(0,180)}{item.user_note.length>180?'…':''}</p>}
             </div>
             {onOpenMedia&&<Button style={{minHeight:28,padding:'3px 10px',fontSize:12,flexShrink:0}} onClick={()=>onOpenMedia(item.id)}><ArrowUpRight size={13}/>详情</Button>}
            </div>;
           })}
          </div>}
         </div>}
        </div>;
       })()}
      </article>;
     })()}
     {(statsData.hourly_activity.some(h=>h.count>0)||statsData.top_rated.length>0)&&<div className="insights-two-col">
      <article className="panel insights-card">
       {(()=>{
        const hours=statsData.hourly_activity;
        const maxH=Math.max(1,...hours.map(h=>h.count));
        const peak=hours.reduce((best,cur)=>cur.count>best.count?cur:best,{hour:22,count:0});
        const persona=peak.count===0?'等待开播':peak.hour>=23||peak.hour<5?'深夜影迷':peak.hour>=18?'晚间剧场控':peak.hour>=12?'午后放映员':'晨间早鸟';
        return <>
         <div className="section-heading">
          <div>
           <h3>24 小时观影黄金时段</h3>
           <p>{peak.count>0?`最高频时段 ${String(peak.hour).padStart(2,'0')}:00（${peak.count} 部）`:'暂无时段分布数据'}</p>
          </div>
          <Badge tone="green">{persona}</Badge>
         </div>
         <div className="viewing-chart-wrap">
          <svg className="viewing-chart-svg" viewBox="0 0 480 104" role="img" aria-label="24 小时观影活跃时段柱状图">
           {hours.map(pt=>{
            const h=pt.count>0?Math.max(4,Math.round((pt.count/maxH)*72)):2;
            const x=pt.hour*20+4;
            const y=82-h;
            return <g key={pt.hour}>
             <rect x={x} y={y} width={12} height={h} rx={3} className={pt.count>0?'viewing-bar':'viewing-bar is-empty'}>
              <title>{`${String(pt.hour).padStart(2,'0')}:00 – ${String(pt.hour).padStart(2,'0')}:59：${pt.count} 部`}</title>
             </rect>
             {pt.hour%4===0&&<text x={x+6} y={98} textAnchor="middle" className="viewing-axis-label">{`${String(pt.hour).padStart(2,'0')}h`}</text>}
            </g>;
           })}
          </svg>
         </div>
        </>;
       })()}
      </article>
      <article className="panel insights-card">
       <div className="section-heading">
        <div>
         <h3>高分收藏殿堂（≥ 4★）</h3>
         <p>{statsData.top_rated.length?`精选 ${statsData.top_rated.length} 部高分佳作`:'给喜欢的作品打 4–5 星即可入选高分殿堂'}</p>
        </div>
        {statsData.top_rated.length>0&&<Button onClick={async()=>{
         try{
          const plName=`高分殿堂精选 (${new Date().getFullYear()})`;
          const created=await mutateLive('POST','/api/playlists',{name:plName}) as {id?:number};
          if(typeof created?.id==='number'){
           for(const item of statsData.top_rated)await addLivePlaylistItem(created.id,item.id);
           onReload();
           notify(`已生成高分纪念片单「${plName}」（共 ${statsData.top_rated.length} 部）。`);
          }
         }catch(err){notify(err instanceof Error?err.message:'生成纪念片单失败');}
        }}>生成纪念片单</Button>}
       </div>
       {!statsData.top_rated.length?<p className="tab-context">暂无 4 星及以上评分作品。</p>:<div className="insights-chip-list">
        {statsData.top_rated.map(item=><button key={item.id} type="button" className="insights-chip" onClick={()=>onOpenMedia?.(item.id)}><span>★ {item.rating.toFixed(item.rating%1===0?0:1)} · {item.title}</span>{item.duration>0&&<em>{Math.round(item.duration/60)}m</em>}</button>)}
       </div>}
      </article>
     </div>}
     {(statsData.watched_actors.length>0||statsData.watched_tags.length>0||statsData.watched_makers.length>0)&&<div className="insights-three-col">
      <article className="panel insights-card">
       <h3>最常观看演员 Top 10</h3>
       {!statsData.watched_actors.length?<p className="tab-context">暂无已看演员记录。</p>:<div className="insights-chip-list">{statsData.watched_actors.map(a=><button key={a.id} type="button" className="insights-chip" onClick={()=>onExploreQuery?.(a.name)}><span>{a.name}</span><em>{a.count} 部{a.hours>0?` · ${a.hours}h`:''}</em></button>)}</div>}
      </article>
      <article className="panel insights-card">
       <h3>高频观影标签</h3>
       {!statsData.watched_tags.length?<p className="tab-context">暂无已看标签记录。</p>:<div className="insights-chip-list">{statsData.watched_tags.map(t=><button key={t.tag} type="button" className="insights-chip" onClick={()=>onExploreQuery?.(t.tag)}><span>{t.tag}</span><em>{t.count}</em></button>)}</div>}
      </article>
      <article className="panel insights-card">
       <h3>常看厂牌 / 片商</h3>
       {!statsData.watched_makers.length?<p className="tab-context">暂无厂牌观影记录。</p>:<div className="insights-chip-list">{statsData.watched_makers.map(mk=><button key={mk.maker} type="button" className="insights-chip" onClick={()=>onExploreQuery?.(mk.maker)}><span>{mk.maker}</span><em>{mk.count} 部</em></button>)}</div>}
      </article>
     </div>}
     {smartCollections.length>0&&<article className="panel insights-card">
      <div className="section-heading" style={{marginBottom:10}}>
       <div>
        <h3 style={{margin:0}}>智能专题合集 · 一键归档</h3>
        <p style={{margin:'4px 0 0'}}>自动发现片库中高频系列、厂牌与主题标签（≥ 3 部作品），一键归档为专属播放片单。</p>
       </div>
      </div>
      <div className="insights-chip-list">
       {smartCollections.map(col=>{
        const key=`${col.kind}:${col.name}`;
        const kindLabel=col.kind==='series'?'系列':col.kind==='maker'?'厂牌':'专题';
        return <div key={key} style={{display:'inline-flex',alignItems:'center',gap:6,padding:'5px 10px',borderRadius:999,background:'color-mix(in srgb,var(--bg) 42%,var(--surface))',border:'1px solid var(--border)'}}>
         <Badge>{kindLabel}</Badge>
         <span style={{fontSize:12.5,fontWeight:600}}>{col.name}</span>
         <small style={{color:'var(--muted)',fontSize:11.5}}>{col.count} 部</small>
         {col.archived?<Badge tone="green">已归档</Badge>:<Button style={{minHeight:24,padding:'2px 9px',fontSize:11.5}} disabled={archivingKey===key} onClick={async()=>{
          setArchivingKey(key);
          try{
           const created=await mutateLive('POST','/api/playlists',{name:col.playlist_name}) as {id?:number};
           if(typeof created?.id==='number'){
            for(const mid of col.media_ids)await addLivePlaylistItem(created.id,mid);
            setSmartCollections(prev=>prev.map(x=>x.kind===col.kind&&x.name===col.name?{...x,archived:true}:x));
            onReload();
            notify(`已一键归档专题片单「${col.playlist_name}」（共 ${col.media_ids.length} 部）。`);
           }
          }catch(err){notify(err instanceof Error?err.message:'归档专题片单失败');}
          finally{setArchivingKey('');}
         }}>{archivingKey===key?'归档中…':'归档为片单'}</Button>}
        </div>;
       })}
      </div>
     </article>}
     <div className="insights-two-col">
      <article className="panel insights-card">
       <h3>热门标签</h3>
       {!statsData.top_tags.length?<p className="tab-context">暂无标签数据。</p>:<div className="insights-chip-list">{statsData.top_tags.map(t=><button key={t.tag} type="button" className="insights-chip" onClick={()=>onExploreQuery?.(t.tag)}><span>{t.tag}</span><em>{t.count}</em></button>)}</div>}
      </article>
      <article className="panel insights-card">
       <h3>常看 / 最多作品演员</h3>
       {!statsData.top_actors.length?<p className="tab-context">暂无演员关联数据。</p>:<div className="insights-chip-list">{statsData.top_actors.map(a=><button key={a.id} type="button" className="insights-chip" onClick={()=>onExploreQuery?.(a.name)}><span>{a.name}</span><em>{a.count} 部</em></button>)}</div>}
      </article>
     </div>
    </div>;
   })()}
  </>}

  {tab==='space'&&<LiveLargestFilesPanel active={active&&tab==='space'} roots={roots} revision={revision} onReload={onReload} onOpenMedia={onOpenMedia} notify={notify}/>}

  {tab==='tags'&&<LiveTagsPanel active={active&&tab==='tags'} revision={revision} onReload={onReload} onExploreQuery={onExploreQuery} notify={notify}/>}

  {tab==='ops'&&<>
   <SectionTitle title={`文件操作记录${fileOps.length?` (${fileOps.length})`:''}`}/>
   {!fileOps.length?<Empty title="暂无文件操作记录">重命名、系统回收或移除失效记录后会在此留下日志。</Empty>:<div className="stack">
    {fileOps.map(op=><div className="panel" key={op.id}>
     <div className="section-heading"><strong>{opActionLabels[op.action]||op.action} · {opStateLabels[op.state]||op.state}</strong><small>{op.created_at?new Date(op.created_at*1000).toLocaleString('zh-CN'):''}</small></div>
     <p>{op.source}{op.target?` → ${op.target}`:''}</p>
     {op.error&&<small>{op.error}</small>}
    </div>)}
   </div>}
   {compareItems&&<VersionCompareModal items={compareItems} onRecycle={it=>setConfirmDupRecycle({id:it.id,title:it.title,path:it.path||''})} onClose={()=>setCompareItems(null)}/>}
  </>}
 </section>;
}
