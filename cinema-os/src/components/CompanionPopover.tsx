import {useEffect,useRef,useState} from 'react';
import {Check,Copy,RefreshCw,Smartphone} from 'lucide-react';
import {Badge,Button} from './ui';
import {generateQrMatrix,qrMatrixToSvgPath} from '../lib/qrcode';
import {runLiveCompanion,type LiveCompanionStatus} from '../services/LiveCatalog';

export function CompanionPopover({notify}:{notify:(msg:string)=>void}){
 const [open,setOpen]=useState(false);
 const [status,setStatus]=useState<LiveCompanionStatus>({running:false,port:null,pin:'',urls:[]});
 const [busy,setBusy]=useState(false);
 const [urlIdx,setUrlIdx]=useState(0);
 const [copied,setCopied]=useState(false);
 const wrapRef=useRef<HTMLDivElement>(null);

 useEffect(()=>{
  void runLiveCompanion('status').then(setStatus).catch(()=>{});
  const onChanged=(e:Event)=>{
   const detail=(e as CustomEvent<LiveCompanionStatus>).detail;
   if(detail&&typeof detail.running==='boolean')setStatus(detail);
  };
  const onOpen=()=>setOpen(true);
  window.addEventListener('avhub:companion-changed',onChanged);
  window.addEventListener('avhub:open-companion',onOpen);
  return ()=>{
   window.removeEventListener('avhub:companion-changed',onChanged);
   window.removeEventListener('avhub:open-companion',onOpen);
  };
 },[]);

 useEffect(()=>{
  if(!open)return;
  void runLiveCompanion('status').then(setStatus).catch(()=>{});
  const onDown=(e:MouseEvent)=>{
   if(wrapRef.current&&!wrapRef.current.contains(e.target as Node))setOpen(false);
  };
  const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpen(false);};
  window.addEventListener('mousedown',onDown);
  window.addEventListener('keydown',onKey);
  return ()=>{window.removeEventListener('mousedown',onDown);window.removeEventListener('keydown',onKey);};
 },[open]);

 const safeIdx=Math.min(urlIdx,Math.max(0,status.urls.length-1));
 const target=(status.urls[safeIdx]||status.urls[0])||`http://127.0.0.1:${status.port??''}/?pin=${status.pin}`;
 const matrix=status.running?generateQrMatrix(target):null;

 const toggleService=async()=>{
  setBusy(true);
  try{
   const next=await runLiveCompanion(status.running?'stop':'start');
   setStatus(next);
   notify(next.running?'局域网手机伴侣已开启，可直接扫码或复制地址连接。':'局域网手机伴侣已停止。');
  }catch(err){notify(err instanceof Error?err.message:'切换局域网伴侣失败');}
  finally{setBusy(false);}
 };

 const rotatePin=async()=>{
  setBusy(true);
  try{
   const next=await runLiveCompanion('rotate-pin');
   setStatus(next);
   notify(`配对码已重置为 ${next.pin}。`);
  }catch(err){notify(err instanceof Error?err.message:'重置配对码失败');}
  finally{setBusy(false);}
 };

 const copyUrl=()=>{
  const done=()=>{setCopied(true);window.setTimeout(()=>setCopied(false),1800);notify('已复制手机直连地址（含配对码，打开即自动登录）。');};
  if(navigator.clipboard?.writeText){
   void navigator.clipboard.writeText(target).then(done).catch(()=>notify('无法写入剪贴板'));
  }else{
   const ta=document.createElement('textarea');
   ta.value=target;ta.style.position='fixed';ta.style.opacity='0';
   document.body.appendChild(ta);ta.select();
   const ok=document.execCommand('copy');
   document.body.removeChild(ta);
   if(ok)done();else notify('无法写入剪贴板');
  }
 };

 return <div className="hub-toolbox-wrap" ref={wrapRef}>
  <Button aria-label="局域网手机伴侣" aria-expanded={open} title={status.running?`手机伴侣运行中（端口 ${status.port??''}）· 点击扫码直连`:'局域网手机伴侣（点击快速开启并扫码）'} onClick={()=>setOpen(v=>!v)}>
   <Smartphone size={16}/>
   {status.running&&<span className="live-status-dot" style={{marginLeft:4}} aria-hidden="true"/>}
  </Button>
  {open&&<div className="hub-toolbox-popover" style={{width:316,padding:14}} role="dialog" aria-label="局域网手机伴侣快捷面板">
   <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,marginBottom:10}}>
    <div style={{display:'flex',alignItems:'center',gap:7}}>
     <Smartphone size={15}/>
     <strong style={{fontSize:13.5}}>局域网手机伴侣</strong>
     <Badge tone={status.running?'green':undefined}>{status.running?'运行中':'未开启'}</Badge>
    </div>
    <Button className={status.running?'danger':'primary'} disabled={busy} onClick={()=>void toggleService()}>{status.running?'停止':'开启'}</Button>
   </div>
   {status.running?<>
    <div style={{display:'flex',gap:12,alignItems:'center'}}>
     {matrix&&<div style={{background:'#ffffff',padding:7,borderRadius:10,display:'inline-flex',flexShrink:0,boxShadow:'0 4px 14px rgba(0,0,0,0.22)'}} title="手机扫码直连 AVHub 随身影院">
      <svg width={108} height={108} viewBox={`0 0 ${matrix.length} ${matrix.length}`} shapeRendering="crispEdges" aria-label="局域网伴侣扫码直连二维码">
       <rect width={matrix.length} height={matrix.length} fill="#ffffff"/>
       <path d={qrMatrixToSvgPath(matrix)} fill="#111827"/>
      </svg>
     </div>}
     <div style={{flex:1,minWidth:0,display:'flex',flexDirection:'column',gap:7}}>
      <div style={{display:'flex',alignItems:'center',gap:6}}>
       <Badge tone="amber">PIN {status.pin}</Badge>
       <Button disabled={busy} onClick={()=>void rotatePin()} title="重置 6 位配对码"><RefreshCw size={12}/></Button>
      </div>
      {status.urls.length>1&&<select aria-label="选择局域网网卡地址" value={safeIdx} onChange={e=>setUrlIdx(Number(e.target.value))} style={{fontSize:11.5}}>
       {status.urls.map((u,idx)=><option key={u} value={idx}>网卡 {idx+1}: {u.replace(/^http:\/\//,'').replace(/\/\?.*$/,'')}</option>)}
      </select>}
      <Button onClick={copyUrl}>{copied?<Check size={13}/>:<Copy size={13}/>}{copied?'已复制地址':'复制直连地址'}</Button>
     </div>
    </div>
    <div style={{marginTop:10,fontSize:11.5,fontFamily:'ui-monospace,SFMono-Regular,Menlo,Consolas,monospace',padding:'6px 9px',borderRadius:8,background:'var(--surface)',border:'1px solid var(--border)',wordBreak:'break-all',userSelect:'text',color:'var(--muted)'}}>{target}</div>
    <p style={{margin:'8px 0 0',fontSize:11.5,color:'var(--muted)',lineHeight:1.45}}>同一 Wi-Fi 下手机扫码即免密直连，支持遥控 MPV、管理待播队列、睡眠定时与客厅大屏遥控。</p>
   </>:<p style={{margin:0,fontSize:12.5,color:'var(--muted)',lineHeight:1.5}}>开启后可在同一 Wi-Fi 下用手机扫码无线遥控 MPV、查看待播队列、设定睡眠定时或本机原画直看，关闭软件自动停止。</p>}
  </div>}
 </div>;
}
