import {useEffect,useState} from 'react';
import {Bookmark,Check,Film,Pencil,Play,Scissors,X} from 'lucide-react';
import {Badge,Button,Modal,Notice,SectionTitle} from './ui';
import {addLiveBookmark,deleteLiveBookmark,exportLiveClip,exportLiveReel,formatBytes,formatClock,listLiveBookmarks,listLiveChapters,loadLiveBookmarkThumb,updateLiveBookmark,type LiveBookmark,type LiveChapter} from '../services/LiveCatalog';
import type {Media} from '../types/catalog';

const parseClock=(raw:string)=>{
 const trimmed=raw.trim();
 if(!trimmed)return null;
 if(/^\d+(?:\.\d+)?$/.test(trimmed))return Number(trimmed);
 const parts=trimmed.split(':').map(Number);
 if((parts.length===2||parts.length===3)&&parts.every(n=>Number.isFinite(n)&&n>=0))return parts.length===2?parts[0]*60+parts[1]:parts[0]*3600+parts[1]*60+parts[2];
 return null;
};

export function DetailBookmarksSection({media,hidden,privacy,onPlay,onPlayAt,onPlayReel}:{media:Media;hidden:boolean;privacy:boolean;onPlay:(m:Media)=>void;onPlayAt?:(m:Media,seconds:number)=>void;onPlayReel?:(entries:{media:Media;position:number;endPosition?:number|null;label?:string;tag?:string}[])=>void}){
 const [bookmarks,setBookmarks]=useState<LiveBookmark[]>([]);
 const [chapters,setChapters]=useState<LiveChapter[]>([]);
 const [bmThumbs,setBmThumbs]=useState<Record<number,string>>({});
 const [bmTime,setBmTime]=useState('');
 const [bmEnd,setBmEnd]=useState('');
 const [bmTag,setBmTag]=useState('');
 const [bmLabel,setBmLabel]=useState('');
 const [bmBusy,setBmBusy]=useState(false);
 const [bmError,setBmError]=useState('');
 const [editingBmId,setEditingBmId]=useState<number|null>(null);
 const [editingBmLabel,setEditingBmLabel]=useState('');
 const [clipTarget,setClipTarget]=useState<{start:string;end:string;label:string}|null>(null);
 const [clipBusy,setClipBusy]=useState(false);
 const [clipMsg,setClipMsg]=useState('');
 const [reelOpen,setReelOpen]=useState(false);
 const [reelSelected,setReelSelected]=useState<number[]>([]);
 const [reelDefaultSpan,setReelDefaultSpan]=useState(20);
 const [reelBusy,setReelBusy]=useState(false);
 const [reelMsg,setReelMsg]=useState('');

 useEffect(()=>{
  const mediaId=media.nativeData?.mediaId;
  setBmThumbs({});
  if(media.dataOrigin!=='live'||!mediaId){setBookmarks([]);setChapters([]);setBmError('');return;}
  const controller=new AbortController();
  void listLiveBookmarks(mediaId,controller.signal).then(items=>{
   if(!controller.signal.aborted)setBookmarks(items);
  }).catch(()=>{if(!controller.signal.aborted)setBookmarks([]);});
  if(media.fileState!=='missing'){
   void listLiveChapters(mediaId,controller.signal).then(items=>{
    if(!controller.signal.aborted)setChapters(items);
   }).catch(()=>{if(!controller.signal.aborted)setChapters([]);});
  }else setChapters([]);
  return ()=>controller.abort();
 },[media.dataOrigin,media.nativeData?.mediaId,media.fileState]);

 useEffect(()=>{
  if(media.dataOrigin!=='live'||media.fileState==='missing'||(privacy&&media.mediaType==='jav')||!bookmarks.length)return;
  const pending=bookmarks.filter(bm=>!bmThumbs[bm.id]&&bm.thumb_url);
  if(!pending.length)return;
  const controller=new AbortController();
  let cursor=0;
  const worker=async()=>{
   while(!controller.signal.aborted&&cursor<pending.length){
    const bm=pending[cursor++];
    const src=await loadLiveBookmarkThumb(bm.thumb_url,controller.signal).catch(()=>'');
    if(!controller.signal.aborted&&src)setBmThumbs(prev=>prev[bm.id]===src?prev:{...prev,[bm.id]:src});
   }
  };
  void Promise.all(Array.from({length:Math.min(3,pending.length)},()=>worker()));
  return ()=>controller.abort();
 },[bookmarks,media.dataOrigin,media.fileState,privacy,media.mediaType]);

 const playPosition=(sec:number)=>{if(onPlayAt)onPlayAt(media,sec);else onPlay(media);};

 return <section className="detail-bookmarks-section">
  <SectionTitle title={`精彩片段 / 章节书签${bookmarks.length?` (${bookmarks.length})`:''}`}>
   {bookmarks.length>=2&&media.fileState!=='missing'&&!hidden&&<Button className="detail-fill-clock-btn" onClick={()=>{setReelSelected(bookmarks.map(b=>b.id));setReelMsg('');setReelOpen(true);}}><Scissors size={13}/>无损合集导出</Button>}
   {onPlayReel&&bookmarks.length>0&&media.fileState!=='missing'&&<Button className="detail-fill-clock-btn" onClick={()=>onPlayReel(bookmarks.map(b=>({media,position:b.position,endPosition:b.end_position,label:b.label,tag:b.tag})))}><Play size={13} fill="currentColor"/>串烧连播 ({bookmarks.length})</Button>}
   {media.nativeData?.progressSeconds&&media.nativeData.progressSeconds>0?<Button className="detail-fill-clock-btn" onClick={()=>setBmTime(formatClock(media.nativeData!.progressSeconds))}>填入当前进度 ({formatClock(media.nativeData.progressSeconds)})</Button>:null}
  </SectionTitle>
  <div className="detail-bookmarks-card">
   {chapters.length>0&&<div className="stack" style={{gap:'8px',marginBottom:'10px'}}>
    <span className="muted-inline">视频内嵌章节 ({chapters.length})</span>
    <div className="insights-chip-list">
     {chapters.map(ch=><button key={ch.index} type="button" className="insights-chip" disabled={media.fileState==='missing'} title={`从 ${formatClock(ch.start)} 开始播放`} onClick={()=>playPosition(ch.start)}><span>{hidden?`章节 ${ch.index+1}`:ch.title}</span><small>{formatClock(ch.start)}</small></button>)}
    </div>
   </div>}
   {bookmarks.length>0?<div className="bookmark-card-grid">
    {bookmarks.map(bm=>{
     const thumb=!hidden?bmThumbs[bm.id]:'';
     const isEditing=editingBmId===bm.id;
     const saveEdit=async()=>{
      const mediaId=media.nativeData?.mediaId;
      if(!mediaId)return;
      setBmBusy(true);setBmError('');
      try{
       const updated=await updateLiveBookmark(mediaId,bm.id,editingBmLabel.trim());
       setBookmarks(prev=>prev.map(x=>x.id===bm.id?updated:x));
       setEditingBmId(null);
      }catch(err){setBmError(err instanceof Error?err.message:'更新书签备注失败');}
      finally{setBmBusy(false);}
     };
     return <div key={bm.id} className="bookmark-card">
      <button type="button" className="bookmark-card-play" disabled={media.fileState==='missing'} title={`从 ${formatClock(bm.position)} 开始播放`} onClick={()=>{if(!isEditing)playPosition(bm.position);}}>
       <div className="bookmark-thumb">
        {thumb?<img src={thumb} alt={bm.label||`书签 ${formatClock(bm.position)}`} decoding="async" loading="lazy"/>:<div className="bookmark-thumb-fallback">{hidden?<span>PRIVATE</span>:<Film size={18}/>}</div>}
        <span className="bookmark-thumb-play" aria-hidden="true"><Play size={16} fill="currentColor"/></span>
        <span className="bookmark-thumb-clock">{bm.end_position&&bm.end_position>bm.position?`${formatClock(bm.position)} → ${formatClock(bm.end_position)} · ${Math.round(bm.end_position-bm.position)}s`:formatClock(bm.position)}</span>
       </div>
       {!isEditing&&<div className="bookmark-card-meta"><span className={`bookmark-card-label ${hidden?'redacted':''}`}>{hidden?'已隐藏':bm.label||`时间点 ${formatClock(bm.position)}`}</span>{!hidden&&bm.tag&&<Badge>{bm.tag}</Badge>}</div>}
      </button>
      {isEditing&&<form className="bookmark-inline-edit" onSubmit={e=>{e.preventDefault();void saveEdit();}}>
       <input aria-label="编辑书签备注" value={editingBmLabel} maxLength={120} autoFocus onChange={e=>setEditingBmLabel(e.target.value)} onKeyDown={e=>{if(e.key==='Escape')setEditingBmId(null);}}/>
       <button type="submit" disabled={bmBusy} aria-label="保存书签备注" title="保存"><Check size={12}/></button>
       <button type="button" aria-label="取消编辑" title="取消" onClick={()=>setEditingBmId(null)}><X size={12}/></button>
      </form>}
      {!hidden&&!isEditing&&media.fileState!=='missing'&&<button type="button" className="bookmark-card-edit bookmark-card-clip" aria-label={`无损导出片段 ${formatClock(bm.position)}`} title="无损导出片段 (-c copy)" onClick={()=>{const dur=media.nativeData?.durationSeconds??0;const defaultEnd=bm.end_position&&bm.end_position>bm.position?bm.end_position:(dur>0?Math.min(dur,bm.position+30):bm.position+30);setClipMsg('');setClipTarget({start:formatClock(bm.position),end:formatClock(defaultEnd),label:bm.label||''});}}><Scissors size={11}/></button>}
      {!hidden&&!isEditing&&<button type="button" className="bookmark-card-edit" aria-label={`编辑书签备注 ${formatClock(bm.position)}`} title="重命名书签" onClick={()=>{setEditingBmId(bm.id);setEditingBmLabel(bm.label||'');}}><Pencil size={11}/></button>}
      <button type="button" className="bookmark-card-del" aria-label={`删除书签 ${formatClock(bm.position)}`} title="删除书签" onClick={async()=>{
       const mediaId=media.nativeData?.mediaId;
       if(!mediaId)return;
       try{
        await deleteLiveBookmark(mediaId,bm.id);
        setBookmarks(prev=>prev.filter(x=>x.id!==bm.id));
        setBmThumbs(prev=>{const next={...prev};delete next[bm.id];return next;});
        if(editingBmId===bm.id)setEditingBmId(null);
       }catch(err){setBmError(err instanceof Error?err.message:'删除书签失败');}
      }}><X size={12}/></button>
     </div>;
    })}
   </div>:<p className="detail-bookmarks-hint">暂无书签，可在下方输入时间点，或在 MPV 播放窗口按 B 键保存书签、按 Alt+B 标记高光起止区间（Shift+M 呼出速跳清单）。</p>}
   <form className="bookmark-add-form" onSubmit={async e=>{
    e.preventDefault();
    const mediaId=media.nativeData?.mediaId;
    if(!mediaId||bmBusy)return;
    const sec=parseClock(bmTime);
    if(sec===null){setBmError('时间格式支持 MM:SS、HH:MM:SS 或纯秒数');return;}
    const endSec=bmEnd.trim()?parseClock(bmEnd):null;
    if(bmEnd.trim()&&(endSec===null||endSec<=sec+0.5)){setBmError('结束时间需晚于开始时间至少 1 秒');return;}
    setBmBusy(true);setBmError('');
    try{
     const created=await addLiveBookmark(mediaId,sec,bmLabel.trim(),{end_position:endSec,tag:bmTag.trim()});
     setBookmarks(prev=>[...prev,created].sort((a,b)=>a.position-b.position));
     setBmTime('');setBmEnd('');setBmTag('');setBmLabel('');
    }catch(err){setBmError(err instanceof Error?err.message:'添加书签失败');}
    finally{setBmBusy(false);}
   }}>
    <input aria-label="书签时间点" placeholder="起点 如 12:30" value={bmTime} onChange={e=>setBmTime(e.target.value)} maxLength={16}/>
    <input aria-label="片段结束时间" placeholder="终点（可选）" value={bmEnd} onChange={e=>setBmEnd(e.target.value)} maxLength={16}/>
    <input aria-label="场景标签" placeholder="标签 如 高光" value={bmTag} onChange={e=>setBmTag(e.target.value)} maxLength={40}/>
    <input aria-label="书签备注" placeholder="片段备注（可选）" value={bmLabel} onChange={e=>setBmLabel(e.target.value)} maxLength={120}/>
    <Button type="submit" disabled={bmBusy||!bmTime.trim()}><Bookmark size={14}/>添加片段</Button>
   </form>
   {bmError&&<p className="tab-context">{bmError}</p>}
  </div>
  {clipTarget&&<Modal title="无损导出视频片段（原画流拷贝）" onClose={()=>{if(!clipBusy)setClipTarget(null);}}>
   <div className="stack">
    <Notice>采用 FFmpeg <code>-c copy</code> 原画流拷贝，零重编码、不损画质、绝不修改原文件；受关键帧边界影响，实际起止点可能略有几秒偏差。</Notice>
    <div className="clip-time-row">
     <label>开始时间<input value={clipTarget.start} disabled={clipBusy} onChange={e=>setClipTarget(prev=>prev?{...prev,start:e.target.value}:null)} placeholder="如 05:20"/></label>
     <label>结束时间<input value={clipTarget.end} disabled={clipBusy} onChange={e=>setClipTarget(prev=>prev?{...prev,end:e.target.value}:null)} placeholder="如 05:50"/></label>
    </div>
    {clipMsg&&<p className="tab-context">{clipMsg}</p>}
    <div className="dialog-actions">
     <Button type="button" disabled={clipBusy} onClick={()=>setClipTarget(null)}>取消</Button>
     <Button type="button" className="primary" disabled={clipBusy} onClick={async()=>{
      const mediaId=media.nativeData?.mediaId;
      if(!mediaId||!clipTarget)return;
      const start=parseClock(clipTarget.start);
      const end=parseClock(clipTarget.end);
      if(start===null||end===null||end<=start){setClipMsg('请输入有效的起止时间（结束时间需大于开始时间）');return;}
      if(end-start>3600){setClipMsg('单次导出片段不能超过 60 分钟');return;}
      setClipBusy(true);setClipMsg('');
      try{
       const stem=(media.filename||media.title||`clip_${mediaId}`).replace(/\.[^.]+$/,'').slice(0,80);
       const ext=(media.technical.container||'mp4').toLowerCase().replace(/[^a-z0-9]/g,'')||'mp4';
       const res=await exportLiveClip(mediaId,start,end,`${stem}_${Math.floor(start)}s-${Math.floor(end)}s`,ext);
       if(res.cancelled){setClipBusy(false);return;}
       setClipMsg(`导出完成（${formatBytes(Number(res.bytes??0))||'已保存'}）：${String(res.path??'')}`);
      }catch(err){setClipMsg(err instanceof Error?err.message:'无损导出失败');}
      finally{setClipBusy(false);}
     }}><Scissors size={14}/>{clipBusy?'无损导出中…':'选择保存位置并导出'}</Button>
    </div>
   </div>
  </Modal>}
  {reelOpen&&<Modal title="多书签无损合集导出（原画流拷贝）" onClose={()=>{if(!reelBusy)setReelOpen(false);}}>
   <div className="stack">
    <Notice>勾选 2 个以上名场面书签，全程采用 FFmpeg <code>-c copy</code> 无损切片与拼接，零重编码、原画质直出、绝不改动原文件。</Notice>
    <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,flexWrap:'wrap'}}>
     <span className="muted-inline">已选 {reelSelected.length} / {bookmarks.length} 段</span>
     <label style={{display:'inline-flex',alignItems:'center',gap:6,fontSize:12.5}}>无终点书签默认截取
      <input type="number" min={5} max={300} value={reelDefaultSpan} disabled={reelBusy} onChange={e=>setReelDefaultSpan(Math.max(5,Math.min(300,Number(e.target.value)||20)))} style={{width:64,padding:'4px 8px'}}/> 秒
     </label>
    </div>
    <div style={{display:'flex',flexDirection:'column',gap:8,maxHeight:300,overflowY:'auto'}}>
     {bookmarks.map(bm=>{
      const checked=reelSelected.includes(bm.id);
      const dur=media.nativeData?.durationSeconds??0;
      const endSec=bm.end_position&&bm.end_position>bm.position?bm.end_position:(dur>0?Math.min(dur,bm.position+reelDefaultSpan):bm.position+reelDefaultSpan);
      const thumb=bmThumbs[bm.id];
      return <label key={bm.id} style={{display:'flex',alignItems:'center',gap:10,padding:'8px 10px',borderRadius:10,background:'var(--surface-2,rgba(255,255,255,0.04))',cursor:'pointer'}}>
       <input type="checkbox" checked={checked} disabled={reelBusy} onChange={()=>{setReelSelected(prev=>checked?prev.filter(x=>x!==bm.id):[...prev,bm.id]);}}/>
       {thumb?<img src={thumb} alt="" style={{width:64,height:36,objectFit:'cover',borderRadius:6,flexShrink:0}}/>:<div style={{width:64,height:36,borderRadius:6,background:'rgba(128,128,128,0.18)',display:'grid',placeItems:'center',flexShrink:0}}><Film size={14}/></div>}
       <div style={{minWidth:0,flex:1}}>
        <div style={{fontSize:13,fontWeight:600,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{bm.label||`时间点 ${formatClock(bm.position)}`}</div>
        <div className="muted-inline" style={{fontSize:12}}>{formatClock(bm.position)} → {formatClock(endSec)}（约 {Math.max(1,Math.round(endSec-bm.position))} 秒）</div>
       </div>
      </label>;
     })}
    </div>
    {reelMsg&&<p className="tab-context">{reelMsg}</p>}
    <div className="dialog-actions">
     <Button type="button" disabled={reelBusy} onClick={()=>setReelOpen(false)}>取消</Button>
     <Button type="button" className="primary" disabled={reelBusy||reelSelected.length<2} onClick={async()=>{
      const mediaId=media.nativeData?.mediaId;
      if(!mediaId)return;
      const dur=media.nativeData?.durationSeconds??0;
      const chosen=bookmarks.filter(b=>reelSelected.includes(b.id)).sort((a,b)=>a.position-b.position).map(b=>{
       const end=b.end_position&&b.end_position>b.position?b.end_position:(dur>0?Math.min(dur,b.position+reelDefaultSpan):b.position+reelDefaultSpan);
       return {start:b.position,end};
      }).filter(s=>s.end>s.start+0.5);
      if(chosen.length<2){setReelMsg('有效片段不足 2 段，请调整勾选或默认截取时长');return;}
      setReelBusy(true);setReelMsg('');
      try{
       const stem=(media.filename||media.title||`reel_${mediaId}`).replace(/\.[^.]+$/,'').slice(0,80);
       const ext=(media.technical.container||'mp4').toLowerCase().replace(/[^a-z0-9]/g,'')||'mp4';
       const res=await exportLiveReel(mediaId,chosen,stem,ext);
       if(res.cancelled){setReelBusy(false);return;}
       setReelMsg(`无损合集导出完成（${chosen.length} 段 · ${formatBytes(Number(res.bytes??0))||'已保存'}）：${String(res.path??'')}`);
      }catch(err){setReelMsg(err instanceof Error?err.message:'无损合集导出失败');}
      finally{setReelBusy(false);}
     }}><Scissors size={14}/>{reelBusy?'无损拼接导出中…':`拼接导出 (${reelSelected.length} 段)`}</Button>
    </div>
   </div>
  </Modal>}
 </section>;
}
