import {useEffect,useState} from 'react';
import {Download,Grid3x3,ImagePlus,Play,RefreshCw} from 'lucide-react';
import {Badge,Button,Empty,Modal} from './ui';
import {fetchLiveCoverCandidates,uploadLiveGalleryImage} from '../services/LiveCatalog';
import {renderContactSheet,type ContactFrame} from '../lib/contactSheet';
import type {Media} from '../types/catalog';

export function ContactSheetModal({
 media,
 onPlayAt,
 onSetCover,
 onGallerySaved,
 onClose,
}:{
 media:Media;
 onPlayAt?:(seconds:number)=>void;
 onSetCover?:(dataUrl:string)=>Promise<void>;
 onGallerySaved?:()=>void;
 onClose:()=>void;
}){
 const mediaId=media.nativeData?.mediaId??0;
 const [cols,setCols]=useState<3|4>(4);
 const [frames,setFrames]=useState<ContactFrame[]>([]);
 const [loading,setLoading]=useState(true);
 const [err,setErr]=useState('');
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState('');

 const count=cols===4?16:9;

 useEffect(()=>{
  if(!mediaId)return;
  const ctrl=new AbortController();
  setLoading(true);setErr('');setNotice('');
  void fetchLiveCoverCandidates(mediaId,undefined,ctrl.signal,count).then(res=>{
   if(!ctrl.signal.aborted)setFrames(res.frames);
  }).catch(e=>{
   if(!ctrl.signal.aborted)setErr(e instanceof Error?e.message:'抽取故事板画面帧失败');
  }).finally(()=>{
   if(!ctrl.signal.aborted)setLoading(false);
  });
  return ()=>ctrl.abort();
 },[mediaId,count]);

 const exportPng=async()=>{
  if(!frames.length||busy)return;
  setBusy(true);setNotice('');
  try{
   const url=await renderContactSheet(media,frames,cols,'image/png');
   const safeName=(media.title||media.filename||`media_${mediaId}`).replace(/[<>:"/\\|?*]+/g,'_').slice(0,80);
   const a=document.createElement('a');
   a.href=url;
   a.download=`${safeName}_${cols}x${cols}_contact_sheet.png`;
   a.click();
   setNotice(`已导出 ${cols}×${cols} 高清故事板总览图 (.png)`);
  }catch(e){
   setErr(e instanceof Error?e.message:'导出故事板失败');
  }finally{setBusy(false);}
 };

 const saveToGallery=async()=>{
  if(!frames.length||busy||!mediaId)return;
  setBusy(true);setNotice('');
  try{
   const jpegUrl=await renderContactSheet(media,frames,cols,'image/jpeg');
   await uploadLiveGalleryImage(mediaId,jpegUrl);
   onGallerySaved?.();
   setNotice('已将高清故事板总览图保存到本片剧照画廊');
  }catch(e){
   setErr(e instanceof Error?e.message:'保存到剧照画廊失败');
  }finally{setBusy(false);}
 };

 return <Modal wide title={`高清剧照故事板总览 · ${media.title}`} onClose={onClose}>
  <div className="hub-modal">
   <div className="hub-toolbar">
    <div className="hub-segmented" role="tablist">
     <button type="button" role="tab" aria-selected={cols===3} className={`hub-seg-btn ${cols===3?'is-active':''}`} onClick={()=>setCols(3)}><Grid3x3 size={14}/>3×3（9 格）</button>
     <button type="button" role="tab" aria-selected={cols===4} className={`hub-seg-btn ${cols===4?'is-active':''}`} onClick={()=>setCols(4)}><Grid3x3 size={14}/>4×4（16 格）</button>
    </div>
    <div className="actions">
     <Button disabled={loading||busy||!frames.length} onClick={()=>void saveToGallery()}><ImagePlus size={14}/>存为本片剧照</Button>
     <Button className="primary" disabled={loading||busy||!frames.length} onClick={()=>void exportPng()}><Download size={14}/>{busy?'生成中…':'导出高清总览图 (.png)'}</Button>
    </div>
   </div>

   {notice&&<div className="hub-banner">{notice}</div>}
   {err&&<div className="hub-banner is-error">{err}</div>}

   {loading?<div className="hub-section-card" style={{alignItems:'center',padding:'36px 16px'}}><RefreshCw size={22} className="icon-spin"/><span className="hub-row-sub">正在均匀抽取 {count} 格真实解码帧…</span></div>
    :!frames.length?<Empty title="未获取到画面帧">请确认视频文件在线且可正常解码。</Empty>
    :<div style={{display:'grid',gridTemplateColumns:`repeat(${cols},1fr)`,gap:10,maxHeight:460,overflowY:'auto',paddingRight:2}}>
     {frames.map(f=><div key={`${f.seconds}-${f.label}`} style={{position:'relative',borderRadius:10,overflow:'hidden',background:'#11161b'}}>
      <img src={f.dataUrl} alt={f.label} style={{width:'100%',aspectRatio:'16/9',objectFit:'cover',display:'block'}}/>
      <div style={{position:'absolute',inset:'auto 0 0 0',padding:'5px 7px',background:'linear-gradient(transparent,rgba(0,0,0,0.85))',display:'flex',alignItems:'center',justifyContent:'space-between',gap:4}}>
       <Badge>{f.label}</Badge>
       <div style={{display:'flex',gap:4}}>
        {onPlayAt&&<button type="button" title={`MPV 空降至 ${f.label}`} style={{border:0,borderRadius:6,padding:'3px 6px',background:'var(--accent)',color:'var(--accent-ink)',cursor:'pointer',display:'inline-flex',alignItems:'center'}} onClick={()=>{onClose();onPlayAt(f.seconds);}}><Play size={11} fill="currentColor"/></button>}
        {onSetCover&&<button type="button" title="将此帧设为作品封面" style={{border:0,borderRadius:6,padding:'3px 6px',background:'rgba(255,255,255,0.18)',color:'#fff',fontSize:11,cursor:'pointer'}} onClick={async()=>{try{await onSetCover(f.dataUrl);setNotice(`已将 ${f.label} 画面设为作品封面`);}catch{}}}>封面</button>}
       </div>
      </div>
     </div>)}
    </div>}
  </div>
 </Modal>;
}
