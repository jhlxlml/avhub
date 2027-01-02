import {useEffect,useRef,useState} from 'react';
import {Bookmark,Camera,Gauge,Repeat,RotateCcw,RotateCw,Scissors,SlidersHorizontal,Timer,X} from 'lucide-react';
import {Button} from './ui';
import {addLiveBookmark,exportLiveClip,formatBytes,formatClock} from '../services/LiveCatalog';

type ConsoleControl=(action:'seek-relative'|'screenshot'|'ab-loop'|'speed-up'|'pip-size'|'pip-corner'|'brightness'|'contrast'|'saturation'|'gamma'|'sub-delay'|'sub-scale'|'sub-pos'|'audio-delay'|'audio-preset'|'reset-video',value?:number)=>Promise<void>;

export function MpvConsolePopover({
 mediaId,
 mediaTitle,
 seriesId,
 timePos,
 sleepLabel,
 onCycleSleep,
 onControl,
 onNotify,
 onClose,
}:{
 mediaId:number;
 mediaTitle?:string;
 seriesId?:number|null;
 timePos:number;
 sleepLabel?:string;
 onCycleSleep?:()=>void;
 onControl:ConsoleControl;
 onNotify:(msg:string)=>void;
 onClose:()=>void;
}){
 const [brightness,setBrightness]=useState(0);
 const [contrast,setContrast]=useState(0);
 const [saturation,setSaturation]=useState(0);
 const [gamma,setGamma]=useState(0);
 const [subDelay,setSubDelay]=useState(0);
 const [audioDelay,setAudioDelay]=useState(0);
 const [subScale,setSubScale]=useState<number>(()=>{
  try{const v=Number(localStorage.getItem('cinema-os-v2:mpv-sub-scale')||'1');return Number.isFinite(v)&&v>=0.4&&v<=2.5?Math.round(v*10)/10:1;}catch{return 1;}
 });
 const [subPos,setSubPos]=useState<number>(()=>{
  try{const v=Number(localStorage.getItem('cinema-os-v2:mpv-sub-pos')||'100');return Number.isFinite(v)&&v>=50&&v<=100?Math.round(v):100;}catch{return 100;}
 });
 const [audioPreset,setAudioPreset]=useState<0|1|2>(()=>{
  try{const v=Number(localStorage.getItem('cinema-os-v2:mpv-audio-preset')||'0');return v===1||v===2?v:0;}catch{return 0;}
 });
 const [introSkipSec,setIntroSkipSec]=useState<number>(()=>{
  if(!seriesId)return 0;
  try{const raw=localStorage.getItem('cinema-os-v2:series-intro-skip');const map=raw?JSON.parse(raw) as Record<string,unknown>:null;return map&&typeof map[`series:${seriesId}`]==='number'?Number(map[`series:${seriesId}`]):0;}catch{return 0;}
 });
 const [bmLabel,setBmLabel]=useState('');
 const [bmTag,setBmTag]=useState('');
 const [bmBusy,setBmBusy]=useState(false);
 const [rangeA,setRangeA]=useState<number|null>(null);
 const [rangeB,setRangeB]=useState<number|null>(null);
 const [clipBusy,setClipBusy]=useState(false);
 const popRef=useRef<HTMLDivElement>(null);

 useEffect(()=>{
  const onDown=(e:MouseEvent)=>{
   const target=e.target as HTMLElement|null;
   if(!target||popRef.current?.contains(target))return;
   if(target.closest('[aria-label="MPV 实时控制台与快捷工具"]'))return;
   onClose();
  };
  const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopPropagation();onClose();}};
  document.addEventListener('mousedown',onDown);
  window.addEventListener('keydown',onKey);
  return ()=>{document.removeEventListener('mousedown',onDown);window.removeEventListener('keydown',onKey);};
 },[onClose]);

 const setPic=(prop:'brightness'|'contrast'|'saturation'|'gamma',val:number,setter:(v:number)=>void)=>{
  setter(val);
  void onControl(prop,val).catch(()=>{});
 };

 const stepDelay=(prop:'sub-delay'|'audio-delay',cur:number,delta:number,limit:number,setter:(v:number)=>void)=>{
  const next=delta===0?0:Math.max(-limit,Math.min(limit,Number((cur+delta).toFixed(2))));
  setter(next);
  void onControl(prop,next).catch(()=>{});
 };

 const saveIntroSkip=(sec:number)=>{
  if(!seriesId)return;
  const clean=Math.max(0,Math.floor(sec));
  try{
   const raw=localStorage.getItem('cinema-os-v2:series-intro-skip');
   const map=raw?JSON.parse(raw) as Record<string,number>:{};
   if(clean>0)map[`series:${seriesId}`]=clean;
   else delete map[`series:${seriesId}`];
   localStorage.setItem('cinema-os-v2:series-intro-skip',JSON.stringify(map));
  }catch{}
  setIntroSkipSec(clean);
  onNotify(clean>0?`已设本剧片头跳过：${formatClock(clean)}（后续剧集起播自动跳过）`:'已清除本剧片头跳过设置。');
 };

 const updateSubScale=(nextRaw:number)=>{
  const next=Math.max(0.4,Math.min(2.5,Math.round(nextRaw*10)/10));
  setSubScale(next);
  try{localStorage.setItem('cinema-os-v2:mpv-sub-scale',String(next));}catch{}
  void onControl('sub-scale',next).catch(()=>{});
 };

 const updateSubPos=(nextRaw:number)=>{
  const next=Math.max(50,Math.min(100,Math.round(nextRaw)));
  setSubPos(next);
  try{localStorage.setItem('cinema-os-v2:mpv-sub-pos',String(next));}catch{}
  void onControl('sub-pos',next).catch(()=>{});
 };

 const resetAll=()=>{
  setBrightness(0);setContrast(0);setSaturation(0);setGamma(0);setSubDelay(0);setAudioDelay(0);setAudioPreset(0);setSubScale(1);setSubPos(100);
  try{localStorage.setItem('cinema-os-v2:mpv-audio-preset','0');localStorage.setItem('cinema-os-v2:mpv-sub-scale','1');localStorage.setItem('cinema-os-v2:mpv-sub-pos','100');}catch{}
  void onControl('reset-video').then(()=>onNotify('已恢复 MPV 原画与原声默认参数。')).catch(()=>{});
 };

 const resolvedRange=():{start:number;end:number}|null=>{
  if(rangeA===null)return null;
  const rawB=rangeB!==null?rangeB:Math.max(0,Math.floor(timePos));
  const start=Math.min(rangeA,rawB),end=Math.max(rangeA,rawB);
  if(end-start<1)return null;
  return {start,end};
 };

 const saveLabeledBookmark=async()=>{
  if(!mediaId||bmBusy)return;
  setBmBusy(true);
  try{
   const span=resolvedRange();
   const pos=span?span.start:Math.max(0,Math.floor(timePos));
   const label=bmLabel.trim()||(span?`高光区间 ${formatClock(span.start)}–${formatClock(span.end)}`:`精彩时刻 ${formatClock(pos)}`);
   await addLiveBookmark(mediaId,pos,label,{...(span?{end_position:span.end}:{}),tag:bmTag.trim()});
   setBmLabel('');setBmTag('');
   if(span){setRangeA(null);setRangeB(null);}
   onNotify(span?`已保存区间书签「${label}」(${formatClock(span.start)} → ${formatClock(span.end)})`:`已保存书签「${label}」(${formatClock(pos)})`);
  }catch(err){
   onNotify(err instanceof Error?err.message:'保存书签失败');
  }finally{
   setBmBusy(false);
  }
 };

 const exportRangeClip=async()=>{
  if(!mediaId||clipBusy)return;
  const span=resolvedRange();
  if(!span){onNotify('请先标记起点 A，并在播放到更晚位置后标记终点 B（至少间隔 1 秒）。');return;}
  if(span.end-span.start>3600){onNotify('单次无损导出片段不能超过 60 分钟。');return;}
  setClipBusy(true);
  try{
   const stem=(mediaTitle||`clip_${mediaId}`).replace(/[\\/:*?"<>|]+/g,'_').slice(0,64);
   const res=await exportLiveClip(mediaId,span.start,span.end,`${stem}_${Math.floor(span.start)}s-${Math.floor(span.end)}s`,'mp4');
   if(!res.cancelled){
    onNotify(`无损片段已导出（${formatBytes(Number(res.bytes??0))||'原画流拷贝'}）：${String(res.path??'')}`);
   }
  }catch(err){
   onNotify(err instanceof Error?err.message:'无损导出片段失败');
  }finally{
   setClipBusy(false);
  }
 };

 return <div ref={popRef} className="mpv-console-popover" role="dialog" aria-label="MPV 实时放映控制台">
  <div className="mpv-console-head">
   <strong><SlidersHorizontal size={14}/> MPV 实时无损控制台</strong>
   <div className="actions" style={{gap:4}}>
    <Button style={{minHeight:26,padding:'2px 8px',fontSize:11.5}} onClick={resetAll}><RotateCcw size={12}/>归零</Button>
    <Button aria-label="关闭控制台" style={{minHeight:26,padding:'2px 6px'}} onClick={onClose}><X size={13}/></Button>
   </div>
  </div>
  <div className="actions" style={{gap:5,flexWrap:'wrap'}}>
   <Button style={{minHeight:26,padding:'2px 8px',fontSize:11.5}} onClick={()=>void onControl('seek-relative',-10).catch(()=>{})}><RotateCcw size={12}/>−10s</Button>
   <Button style={{minHeight:26,padding:'2px 8px',fontSize:11.5}} onClick={()=>void onControl('seek-relative',10).catch(()=>{})}><RotateCw size={12}/>+10s</Button>
   <Button style={{minHeight:26,padding:'2px 8px',fontSize:11.5}} onClick={()=>void onControl('screenshot').then(()=>onNotify('已触发原画截图')).catch(()=>{})}><Camera size={12}/>截图</Button>
   <Button style={{minHeight:26,padding:'2px 8px',fontSize:11.5}} onClick={()=>void onControl('ab-loop').catch(()=>{})}><Repeat size={12}/>A-B</Button>
   <Button style={{minHeight:26,padding:'2px 8px',fontSize:11.5}} onClick={()=>void onControl('speed-up').catch(()=>{})}><Gauge size={12}/>倍速</Button>
   {onCycleSleep&&<Button className={sleepLabel?'primary':undefined} style={{minHeight:26,padding:'2px 8px',fontSize:11.5}} onClick={onCycleSleep}><Timer size={12}/>{sleepLabel||'定时'}</Button>}
  </div>
  <div className="mpv-console-grid">
   {([
    ['亮度',brightness,'brightness',setBrightness],
    ['对比度',contrast,'contrast',setContrast],
    ['饱和度',saturation,'saturation',setSaturation],
    ['伽马',gamma,'gamma',setGamma],
   ] as const).map(([label,val,key,setter])=><label key={key} className="mpv-console-slider">
    <span>{label} <em>{val>0?`+${val}`:val}</em></span>
    <input type="range" min={-50} max={50} step={1} value={val} onChange={e=>setPic(key,Number(e.target.value),setter)}/>
   </label>)}
  </div>
  <div className="mpv-console-delays">
   <div className="mpv-console-delay-row">
    <span>字幕延迟 <strong>{subDelay>0?`+${subDelay.toFixed(1)}s`:`${subDelay.toFixed(1)}s`}</strong></span>
    <div className="actions" style={{gap:4}}>
     <Button style={{minHeight:24,padding:'2px 7px',fontSize:11}} onClick={()=>stepDelay('sub-delay',subDelay,-0.5,30,setSubDelay)}>−0.5s</Button>
     <Button style={{minHeight:24,padding:'2px 7px',fontSize:11}} onClick={()=>stepDelay('sub-delay',subDelay,-0.1,30,setSubDelay)}>−0.1s</Button>
     <Button style={{minHeight:24,padding:'2px 7px',fontSize:11}} onClick={()=>stepDelay('sub-delay',subDelay,0,30,setSubDelay)}>0</Button>
     <Button style={{minHeight:24,padding:'2px 7px',fontSize:11}} onClick={()=>stepDelay('sub-delay',subDelay,0.1,30,setSubDelay)}>+0.1s</Button>
     <Button style={{minHeight:24,padding:'2px 7px',fontSize:11}} onClick={()=>stepDelay('sub-delay',subDelay,0.5,30,setSubDelay)}>+0.5s</Button>
    </div>
   </div>
   <div className="mpv-console-delay-row">
    <span>声画延迟 <strong>{audioDelay>0?`+${audioDelay.toFixed(2)}s`:`${audioDelay.toFixed(2)}s`}</strong></span>
    <div className="actions" style={{gap:4}}>
     <Button style={{minHeight:24,padding:'2px 7px',fontSize:11}} onClick={()=>stepDelay('audio-delay',audioDelay,-0.2,10,setAudioDelay)}>−0.2s</Button>
     <Button style={{minHeight:24,padding:'2px 7px',fontSize:11}} onClick={()=>stepDelay('audio-delay',audioDelay,-0.05,10,setAudioDelay)}>−0.05s</Button>
     <Button style={{minHeight:24,padding:'2px 7px',fontSize:11}} onClick={()=>stepDelay('audio-delay',audioDelay,0,10,setAudioDelay)}>0</Button>
     <Button style={{minHeight:24,padding:'2px 7px',fontSize:11}} onClick={()=>stepDelay('audio-delay',audioDelay,0.05,10,setAudioDelay)}>+0.05s</Button>
     <Button style={{minHeight:24,padding:'2px 7px',fontSize:11}} onClick={()=>stepDelay('audio-delay',audioDelay,0.2,10,setAudioDelay)}>+0.2s</Button>
    </div>
   </div>
   <div className="mpv-console-delay-row">
    <span>字幕字号 / 位置 <strong>{subScale.toFixed(1)}× · {subPos}%</strong></span>
    <div className="actions" style={{gap:4}}>
     <Button style={{minHeight:24,padding:'2px 7px',fontSize:11}} title="缩小字幕" onClick={()=>updateSubScale(subScale-0.1)}>A−</Button>
     <Button style={{minHeight:24,padding:'2px 7px',fontSize:11}} title="重置字幕字号" onClick={()=>updateSubScale(1)}>1.0×</Button>
     <Button style={{minHeight:24,padding:'2px 7px',fontSize:11}} title="放大字幕" onClick={()=>updateSubScale(subScale+0.1)}>A+</Button>
     <Button style={{minHeight:24,padding:'2px 7px',fontSize:11}} title="上移字幕位置" onClick={()=>updateSubPos(subPos-3)}>↑</Button>
     <Button style={{minHeight:24,padding:'2px 7px',fontSize:11}} title="下移字幕位置" onClick={()=>updateSubPos(subPos+3)}>↓</Button>
     {subPos!==100&&<Button style={{minHeight:24,padding:'2px 6px',fontSize:11}} title="恢复底部默认位置" onClick={()=>updateSubPos(100)}>底</Button>}
    </div>
   </div>
   <div className="mpv-console-delay-row">
    <span>深夜听感音效</span>
    <div className="actions" style={{gap:4}}>
     {([['原声直通',0],['深夜防炸耳',1],['人声清晰',2]] as const).map(([lbl,val])=><Button key={lbl} className={audioPreset===val?'primary':undefined} style={{minHeight:24,padding:'2px 7px',fontSize:11}} onClick={()=>{setAudioPreset(val);try{localStorage.setItem('cinema-os-v2:mpv-audio-preset',String(val));}catch{}void onControl('audio-preset',val).then(()=>onNotify(`已切换音效：${lbl}（已记住偏好）`)).catch(()=>{});}}>{lbl}</Button>)}
    </div>
   </div>
   {Boolean(seriesId)&&<div className="mpv-console-delay-row">
    <span>本剧跳过片头{introSkipSec>0?` (${formatClock(introSkipSec)})`:''}</span>
    <div className="actions" style={{gap:4}}>
     <Button style={{minHeight:24,padding:'2px 8px',fontSize:11}} disabled={Math.floor(timePos)<5} title="把当前播放时刻记为本剧片头长度" onClick={()=>saveIntroSkip(Math.floor(timePos))}>设当前为片头 ({formatClock(timePos)})</Button>
     {introSkipSec>0&&<Button style={{minHeight:24,padding:'2px 7px',fontSize:11}} onClick={()=>saveIntroSkip(0)}>清除</Button>}
    </div>
   </div>}
   <div className="mpv-console-delay-row">
    <span>小窗尺寸 / 停靠角</span>
    <div className="actions" style={{gap:4}}>
     {(['迷你','标准','舒适'] as const).map((lbl,i)=><Button key={lbl} style={{minHeight:24,padding:'2px 7px',fontSize:11}} onClick={()=>void onControl('pip-size',i).then(()=>onNotify(`小窗默认尺寸已设为「${lbl}」`)).catch(()=>{})}>{lbl}</Button>)}
     {(['右下','左下','右上','左上'] as const).map((lbl,i)=><Button key={lbl} style={{minHeight:24,padding:'2px 6px',fontSize:11}} onClick={()=>void onControl('pip-corner',i).then(()=>onNotify(`小窗默认停靠角已设为「${lbl}」`)).catch(()=>{})}>{lbl}</Button>)}
    </div>
   </div>
  </div>
  <div className="mpv-console-range">
   <span className="mpv-console-range-label">区间书签 / 无损截取</span>
   <div className="actions" style={{gap:4,flexWrap:'wrap'}}>
    <Button className={rangeA!==null?'primary':undefined} style={{minHeight:24,padding:'2px 7px',fontSize:11}} onClick={()=>{const s=Math.max(0,Math.floor(timePos));setRangeA(s);if(rangeB!==null&&rangeB<=s)setRangeB(null);onNotify(`已锁定区间起点 A：${formatClock(s)}`);}}>A {rangeA!==null?formatClock(rangeA):'起点'}</Button>
    <Button className={rangeB!==null?'primary':undefined} disabled={rangeA===null} style={{minHeight:24,padding:'2px 7px',fontSize:11}} onClick={()=>{const s=Math.max(0,Math.floor(timePos));setRangeB(s);onNotify(`已锁定区间终点 B：${formatClock(s)}`);}}>B {rangeB!==null?formatClock(rangeB):'终点'}</Button>
    {rangeA!==null&&<Button style={{minHeight:24,padding:'2px 6px',fontSize:11}} title="清除区间点" onClick={()=>{setRangeA(null);setRangeB(null);}}>清除</Button>}
    {rangeA!==null&&<Button disabled={clipBusy} style={{minHeight:24,padding:'2px 7px',fontSize:11}} title="使用 FFmpeg -c copy 原画无损截取当前区间" onClick={()=>void exportRangeClip()}><Scissors size={11}/>{clipBusy?'导出中…':'无损导出'}</Button>}
   </div>
  </div>
  <div className="mpv-console-bm">
   <input aria-label="书签备注" placeholder={rangeA!==null?`保存 ${formatClock(rangeA)} → ${formatClock(rangeB??Math.floor(timePos))} 区间备注…`:`在 ${formatClock(timePos)} 记一句高光备注…`} value={bmLabel} onChange={e=>setBmLabel(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')void saveLabeledBookmark();}}/>
   <input aria-label="书签标签" style={{maxWidth:78}} placeholder="标签" value={bmTag} onChange={e=>setBmTag(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')void saveLabeledBookmark();}}/>
   <Button className="primary" disabled={bmBusy||!mediaId} style={{minHeight:30,padding:'4px 10px',fontSize:12,flexShrink:0}} onClick={()=>void saveLabeledBookmark()}><Bookmark size={12}/>{rangeA!==null?'存区间':'存书签'}</Button>
  </div>
 </div>;
}
