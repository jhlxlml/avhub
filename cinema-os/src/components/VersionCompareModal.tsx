import {useEffect,useRef,useState} from 'react';
import {ArrowLeftRight,Columns2,RefreshCw,SlidersHorizontal,Trash2,ZoomIn,ZoomOut} from 'lucide-react';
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
 const [mode,setMode]=useState<'split'|'side'>('split');
 const [zoom,setZoom]=useState<1|2|3>(1);
 const [pan,setPan]=useState({x:0,y:0});
 const [split,setSplit]=useState(50);
 const [leftFrame,setLeftFrame]=useState('');
 const [rightFrame,setRightFrame]=useState('');
 const [loading,setLoading]=useState(false);
 const [err,setErr]=useState('');
 const stageRef=useRef<HTMLDivElement>(null);
 const draggingRef=useRef(false);
 const panDragRef=useRef<{x:number;y:number;px:number;py:number}|null>(null);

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
 const sizeDiff=left.size&&right.size?Math.abs(left.size-right.size):0;
 const zoomStyle=zoom>1?{transform:`translate(${pan.x}px,${pan.y}px) scale(${zoom})`,transformOrigin:'center center'}:undefined;

 return <Modal title="同片多版本逐帧画质对比台" onClose={onClose} wide>
  <div className="hub-modal" style={{gap:'12px'}}>
   <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:'10px',flexWrap:'wrap'}}>
    <div className="hub-segmented" role="group" aria-label="画质对比视图模式">
     <button type="button" className={`hub-seg-btn ${mode==='split'?'is-active':''}`} onClick={()=>setMode('split')}><SlidersHorizontal size={13}/>分屏拉杆</button>
     <button type="button" className={`hub-seg-btn ${mode==='side'?'is-active':''}`} onClick={()=>setMode('side')}><Columns2 size={13}/>并排双图</button>
    </div>
    <div className="actions" style={{gap:'6px'}}>
     <Button onClick={()=>{setLeftId(right.id);setRightId(left.id);}} title="交换左右版本"><ArrowLeftRight size={13}/>交换 A/B</Button>
     {([1,2,3] as const).map(z=><Button key={z} className={zoom===z?'primary':undefined} onClick={()=>{setZoom(z);if(z===1)setPan({x:0,y:0});}}>{z===1?<ZoomOut size={13}/>:<ZoomIn size={13}/>}{z}×</Button>)}
     {sizeDiff>0&&<Badge>体积差 {formatBytes(sizeDiff)}</Badge>}
    </div>
   </div>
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
   {mode==='split'?<div
    ref={stageRef}
    className="compare-stage"
    onPointerDown={e=>{
     if(zoom>1&&e.shiftKey){panDragRef.current={x:e.clientX,y:e.clientY,px:pan.x,py:pan.y};e.currentTarget.setPointerCapture(e.pointerId);return;}
     draggingRef.current=true;e.currentTarget.setPointerCapture(e.pointerId);updateSplitFromClientX(e.clientX);
    }}
    onPointerMove={e=>{
     if(panDragRef.current){setPan({x:panDragRef.current.px+(e.clientX-panDragRef.current.x),y:panDragRef.current.py+(e.clientY-panDragRef.current.y)});return;}
     if(draggingRef.current)updateSplitFromClientX(e.clientX);
    }}
    onPointerUp={()=>{draggingRef.current=false;panDragRef.current=null;}}
   >
    {rightFrame&&<img className="compare-layer" src={rightFrame} alt="右侧版本画面" style={zoomStyle}/>}
    {leftFrame&&<img className="compare-layer" src={leftFrame} alt="左侧版本画面" style={{...zoomStyle,clipPath:`inset(0 ${100-split}% 0 0)`}}/>}
    <span className="compare-corner-tag is-left">A · {left.resolution||left.ext||'版本 A'}{left.recommended?'（推荐）':''}</span>
    <span className="compare-corner-tag is-right">B · {right.resolution||right.ext||'版本 B'}{right.recommended?'（推荐）':''}</span>
    <div className="compare-divider" style={{left:`${split}%`}}><span className="compare-handle">⇄</span></div>
   </div>:<div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:'10px'}}>
    {([['A',left,leftFrame],['B',right,rightFrame]] as const).map(([tag,it,frame])=><div
     key={`${tag}-${it.id}`}
     style={{position:'relative',aspectRatio:'16 / 9',borderRadius:12,overflow:'hidden',background:'var(--bg)',border:'1px solid var(--border)',cursor:zoom>1?'grab':'default'}}
     onPointerDown={e=>{if(zoom<=1)return;panDragRef.current={x:e.clientX,y:e.clientY,px:pan.x,py:pan.y};e.currentTarget.setPointerCapture(e.pointerId);}}
     onPointerMove={e=>{if(!panDragRef.current)return;setPan({x:panDragRef.current.px+(e.clientX-panDragRef.current.x),y:panDragRef.current.py+(e.clientY-panDragRef.current.y)});}}
     onPointerUp={()=>{panDragRef.current=null;}}
    >
     {frame&&<img src={frame} alt={`版本 ${tag}`} draggable={false} style={{width:'100%',height:'100%',objectFit:'contain',display:'block',...zoomStyle}}/>}
     <span className="compare-corner-tag is-left">{tag} · {it.resolution||it.ext||`版本 ${tag}`}{it.recommended?'（推荐）':''}</span>
    </div>)}
   </div>}
   {zoom>1&&<div className="hub-row-sub" style={{marginTop:0}}>当前 {zoom}× 同步细节放大：{mode==='side'?'直接拖动任意画面同步平移':'按住 Shift 拖动可同步平移细节区域'}。</div>}
   <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:'12px'}}>
    {([['A（左侧）',left],['B（右侧）',right]] as const).map(([lbl,it])=><div key={`${lbl}-${it.id}`} className="hub-section-card" style={{padding:'12px 14px'}}>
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
