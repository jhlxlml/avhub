import {useEffect,useRef,useState} from 'react';
import {RefreshCw,Trash2} from 'lucide-react';
import {Badge,Button,Modal,Notice} from './ui';
import {fetchLiveCoverCandidates,formatBytes,formatClock} from '../services/LiveCatalog';

export type CompareVersionItem={
 id:number;
 title:string;
 path?:string;
 resolution?:string;
 video_codec?:string;
 audio_codec?:string;
 bitrate_mbps?:number;
 subtitle_count?:number;
 ext?:string;
 size:number;
 duration:number;
 recommended?:boolean;
};

export function VersionCompareModal({
 items,
 onRecycle,
 onClose,
}:{
 items:readonly CompareVersionItem[];
 onRecycle?:(item:CompareVersionItem)=>void;
 onClose:()=>void;
}){
 const [leftId,setLeftId]=useState(items[0]?.id??0);
 const [rightId,setRightId]=useState(items[1]?.id??items[0]?.id??0);
 const left=items.find(i=>i.id===leftId)??items[0];
 const right=items.find(i=>i.id===rightId)??items[1]??items[0];

 const maxDur=Math.max(10,Math.floor(Math.min(left?.duration||0,right?.duration||0)||Math.max(left?.duration||0,right?.duration||0)||120));
 const [atSec,setAtSec]=useState(()=>Math.max(5,Math.floor(maxDur*0.25)));
 const [split,setSplit]=useState(50);
 const [leftFrame,setLeftFrame]=useState('');
 const [rightFrame,setRightFrame]=useState('');
 const [loading,setLoading]=useState(false);
 const [err,setErr]=useState('');
 const stageRef=useRef<HTMLDivElement>(null);
 const draggingRef=useRef(false);

 const loadFrames=(sec:number)=>{
  if(!left||!right)return;
  const ctrl=new AbortController();
  setLoading(true);setErr('');
  void Promise.all([
   fetchLiveCoverCandidates(left.id,sec,ctrl.signal).then(r=>r.frames[0]?.dataUrl||''),
   fetchLiveCoverCandidates(right.id,sec,ctrl.signal).then(r=>r.frames[0]?.dataUrl||''),
  ]).then(([lf,rf])=>{
   if(ctrl.signal.aborted)return;
   setLeftFrame(lf);
   setRightFrame(rf);
   if(!lf&&!rf)setErr('未能从所选视频中抽取对比帧，请确认文件在线。');
  }).catch(e=>{
   if(!ctrl.signal.aborted)setErr(e instanceof Error?e.message:'抽取对比帧失败');
  }).finally(()=>{
   if(!ctrl.signal.aborted)setLoading(false);
  });
  return ()=>ctrl.abort();
 };

 useEffect(()=>loadFrames(atSec),[left?.id,right?.id,atSec]);

 const updateSplitFromClientX=(clientX:number)=>{
  const rect=stageRef.current?.getBoundingClientRect();
  if(!rect||rect.width<=0)return;
  const pct=Math.max(2,Math.min(98,((clientX-rect.left)/rect.width)*100));
  setSplit(Math.round(pct*10)/10);
 };

 if(!left||!right)return null;

 const fmtSpec=(it:CompareVersionItem)=>[it.resolution,it.video_codec,it.audio_codec,it.bitrate_mbps?`${it.bitrate_mbps} Mbps`:'',it.ext,it.size?formatBytes(it.size):''].filter(Boolean).join(' · ');

 return <Modal title="同片多版本逐帧画质对比台" onClose={onClose} wide>
  <div className="stack" style={{gap:'12px'}}>
   {items.length>2&&<div style={{display:'flex',gap:'10px',alignItems:'center',flexWrap:'wrap'}}>
    <label style={{display:'flex',alignItems:'center',gap:'6px',fontSize:'12.5px'}}>左侧 A<select value={left.id} onChange={e=>setLeftId(Number(e.target.value))}>{items.map(it=><option key={it.id} value={it.id}>{it.resolution||it.ext||`#${it.id}`} · {formatBytes(it.size)||it.title}</option>)}</select></label>
    <label style={{display:'flex',alignItems:'center',gap:'6px',fontSize:'12.5px'}}>右侧 B<select value={right.id} onChange={e=>setRightId(Number(e.target.value))}>{items.map(it=><option key={it.id} value={it.id}>{it.resolution||it.ext||`#${it.id}`} · {formatBytes(it.size)||it.title}</option>)}</select></label>
   </div>}
   <div style={{display:'flex',alignItems:'center',gap:'8px',flexWrap:'wrap'}}>
    <span style={{fontSize:'12.5px',color:'var(--muted)'}}>对比时间点：{formatClock(atSec)}</span>
    <input type="range" min={1} max={Math.max(2,maxDur-2)} value={Math.min(Math.max(1,atSec),Math.max(2,maxDur-2))} style={{flex:'1 1 160px'}} onChange={e=>setAtSec(Number(e.target.value))}/>
    {[0.1,0.25,0.5,0.75].map(r=><Button key={r} disabled={loading} onClick={()=>setAtSec(Math.max(1,Math.floor(maxDur*r)))}>{Math.round(r*100)}%</Button>)}
    <Button disabled={loading} onClick={()=>loadFrames(atSec)}><RefreshCw size={13} className={loading?'icon-spin':''}/>刷新帧</Button>
   </div>
   {err&&<Notice tone="error">{err}</Notice>}
   <div
    ref={stageRef}
    className="compare-stage"
    onPointerDown={e=>{draggingRef.current=true;e.currentTarget.setPointerCapture(e.pointerId);updateSplitFromClientX(e.clientX);}}
    onPointerMove={e=>{if(draggingRef.current)updateSplitFromClientX(e.clientX);}}
    onPointerUp={()=>{draggingRef.current=false;}}
   >
    {rightFrame&&<img className="compare-layer" src={rightFrame} alt="右侧版本画面"/>}
    {leftFrame&&<img className="compare-layer" src={leftFrame} alt="左侧版本画面" style={{clipPath:`inset(0 ${100-split}% 0 0)`}}/>}
    <span className="compare-corner-tag is-left">A · {left.resolution||left.ext||'版本 A'}{left.recommended?'（推荐）':''}</span>
    <span className="compare-corner-tag is-right">B · {right.resolution||right.ext||'版本 B'}{right.recommended?'（推荐）':''}</span>
    <div className="compare-divider" style={{left:`${split}%`}}><span className="compare-handle">⇄</span></div>
   </div>
   <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:'12px'}}>
    {([['A（左侧）',left],['B（右侧）',right]] as const).map(([lbl,it])=><div key={`${lbl}-${it.id}`} className="panel" style={{padding:'12px 14px'}}>
     <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:'8px',marginBottom:'6px'}}>
      <strong>{lbl} {it.recommended&&<Badge tone="green">推荐保留</Badge>}</strong>
      {onRecycle&&!it.recommended&&<Button className="danger" onClick={()=>{onClose();onRecycle(it);}}><Trash2 size={13}/>移入回收站</Button>}
     </div>
     <div style={{fontSize:'12.5px',color:'var(--text)',marginBottom:'4px'}}>{fmtSpec(it)||it.title}</div>
     {typeof it.subtitle_count==='number'&&it.subtitle_count>0&&<div style={{marginBottom:'4px'}}><Badge tone="green">已关联字幕 · {it.subtitle_count}</Badge></div>}
     {it.path&&<small style={{color:'var(--muted)',wordBreak:'break-all',fontSize:'11.5px'}}>{it.path}</small>}
    </div>)}
   </div>
  </div>
 </Modal>;
}
