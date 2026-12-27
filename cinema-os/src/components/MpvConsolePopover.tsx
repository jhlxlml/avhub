import {useState} from 'react';
import {Bookmark,Camera,Gauge,Repeat,RotateCcw,RotateCw,SlidersHorizontal,Timer,X} from 'lucide-react';
import {Button} from './ui';
import {addLiveBookmark,formatClock} from '../services/LiveCatalog';

type ConsoleControl=(action:'seek-relative'|'screenshot'|'ab-loop'|'speed-up'|'pip-size'|'pip-corner'|'brightness'|'contrast'|'saturation'|'gamma'|'sub-delay'|'audio-delay'|'reset-video',value?:number)=>Promise<void>;

export function MpvConsolePopover({
 mediaId,
 timePos,
 sleepLabel,
 onCycleSleep,
 onControl,
 onNotify,
 onClose,
}:{
 mediaId:number;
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
 const [bmLabel,setBmLabel]=useState('');
 const [bmTag,setBmTag]=useState('');
 const [bmBusy,setBmBusy]=useState(false);

 const setPic=(prop:'brightness'|'contrast'|'saturation'|'gamma',val:number,setter:(v:number)=>void)=>{
  setter(val);
  void onControl(prop,val).catch(()=>{});
 };

 const stepDelay=(prop:'sub-delay'|'audio-delay',cur:number,delta:number,limit:number,setter:(v:number)=>void)=>{
  const next=delta===0?0:Math.max(-limit,Math.min(limit,Number((cur+delta).toFixed(2))));
  setter(next);
  void onControl(prop,next).catch(()=>{});
 };

 const resetAll=()=>{
  setBrightness(0);setContrast(0);setSaturation(0);setGamma(0);setSubDelay(0);setAudioDelay(0);
  void onControl('reset-video').then(()=>onNotify('已恢复 MPV 原画默认参数。')).catch(()=>{});
 };

 const saveLabeledBookmark=async()=>{
  if(!mediaId||bmBusy)return;
  setBmBusy(true);
  try{
   const pos=Math.max(0,Math.floor(timePos));
   const label=bmLabel.trim()||`精彩时刻 ${formatClock(pos)}`;
   await addLiveBookmark(mediaId,pos,label,{tag:bmTag.trim()});
   setBmLabel('');setBmTag('');
   onNotify(`已保存书签「${label}」(${formatClock(pos)})`);
  }catch(err){
   onNotify(err instanceof Error?err.message:'保存书签失败');
  }finally{
   setBmBusy(false);
  }
 };

 return <div className="mpv-console-popover" role="dialog" aria-label="MPV 实时放映控制台">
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
    <span>小窗尺寸 / 停靠角</span>
    <div className="actions" style={{gap:4}}>
     {(['迷你','标准','舒适'] as const).map((lbl,i)=><Button key={lbl} style={{minHeight:24,padding:'2px 7px',fontSize:11}} onClick={()=>void onControl('pip-size',i).then(()=>onNotify(`小窗默认尺寸已设为「${lbl}」`)).catch(()=>{})}>{lbl}</Button>)}
     {(['右下','左下','右上','左上'] as const).map((lbl,i)=><Button key={lbl} style={{minHeight:24,padding:'2px 6px',fontSize:11}} onClick={()=>void onControl('pip-corner',i).then(()=>onNotify(`小窗默认停靠角已设为「${lbl}」`)).catch(()=>{})}>{lbl}</Button>)}
    </div>
   </div>
  </div>
  <div className="mpv-console-bm">
   <input aria-label="书签备注" placeholder={`在 ${formatClock(timePos)} 记一句高光备注…`} value={bmLabel} onChange={e=>setBmLabel(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')void saveLabeledBookmark();}}/>
   <input aria-label="书签标签" style={{maxWidth:78}} placeholder="标签" value={bmTag} onChange={e=>setBmTag(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')void saveLabeledBookmark();}}/>
   <Button className="primary" disabled={bmBusy||!mediaId} style={{minHeight:30,padding:'4px 10px',fontSize:12,flexShrink:0}} onClick={()=>void saveLabeledBookmark()}><Bookmark size={12}/>存书签</Button>
  </div>
 </div>;
}
