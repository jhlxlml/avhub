import {useEffect,useState} from 'react';
import {Check,Copy,RefreshCw,Smartphone} from 'lucide-react';
import {Badge,Button,Modal} from './ui';
import {generateQrMatrix,qrMatrixToSvgPath} from '../lib/qrcode';
import {runLiveCompanion,type LiveCompanionStatus} from '../services/LiveCatalog';

export function CompanionPopover({notify}:{notify:(msg:string)=>void}){
 const [open,setOpen]=useState(false);
 const [status,setStatus]=useState<LiveCompanionStatus>({running:false,port:null,pin:'',urls:[]});
 const [busy,setBusy]=useState(false);
 const [urlIdx,setUrlIdx]=useState(0);
 const [copied,setCopied]=useState(false);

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
  const fallback=()=>{
   const host=document.querySelector('dialog[open]')??document.body;
   const ta=document.createElement('textarea');
   ta.value=target;ta.setAttribute('readonly','');ta.style.position='fixed';ta.style.opacity='0';ta.style.pointerEvents='none';
   host.appendChild(ta);ta.focus();ta.select();
   const ok=document.execCommand('copy');
   host.removeChild(ta);
   if(ok)done();else notify('无法写入剪贴板');
  };
  if(navigator.clipboard?.writeText){
   void navigator.clipboard.writeText(target).then(done).catch(fallback);
  }else{
   fallback();
  }
 };

 return <>
  {status.running&&<button type="button" className="live-status-pill" aria-label="局域网手机伴侣运行中" title={`手机伴侣运行中（端口 ${status.port??''}）· 点击查看二维码或停止`} onClick={()=>setOpen(true)}>
   <Smartphone size={13}/><span>手机伴侣</span>
  </button>}
  {open&&<Modal title="局域网手机伴侣" onClose={()=>setOpen(false)}>
   <div className="hub-modal">
    <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10}}>
     <div style={{display:'flex',alignItems:'center',gap:8}}>
      <Smartphone size={16}/>
      <strong>无线遥控与随身看片</strong>
      <Badge tone={status.running?'green':undefined}>{status.running?'运行中':'未开启'}</Badge>
     </div>
     <Button className={status.running?'danger':'primary'} disabled={busy} onClick={()=>void toggleService()}>{status.running?'停止服务':'开启服务'}</Button>
    </div>
    {status.running?<>
     <div style={{display:'flex',gap:16,alignItems:'center',flexWrap:'wrap'}}>
      {matrix&&<div style={{background:'#ffffff',padding:8,borderRadius:12,display:'inline-flex',flexShrink:0,boxShadow:'0 4px 16px rgba(0,0,0,0.2)'}} title="手机扫码直连 AVHub 随身影院">
       <svg width={124} height={124} viewBox={`0 0 ${matrix.length} ${matrix.length}`} shapeRendering="crispEdges" aria-label="局域网伴侣扫码直连二维码">
        <rect width={matrix.length} height={matrix.length} fill="#ffffff"/>
        <path d={qrMatrixToSvgPath(matrix)} fill="#111827"/>
       </svg>
      </div>}
      <div style={{flex:1,minWidth:180,display:'flex',flexDirection:'column',gap:9}}>
       <div style={{display:'flex',alignItems:'center',gap:8}}>
        <Badge tone="amber">PIN {status.pin}</Badge>
        <Button disabled={busy} onClick={()=>void rotatePin()} title="重置 6 位配对码"><RefreshCw size={13}/>重置配对码</Button>
       </div>
       {status.urls.length>1&&<select aria-label="选择局域网网卡地址" value={safeIdx} onChange={e=>setUrlIdx(Number(e.target.value))}>
        {status.urls.map((u,idx)=><option key={u} value={idx}>网卡 {idx+1}: {u.replace(/^http:\/\//,'').replace(/\/\?.*$/,'')}</option>)}
       </select>}
       <Button className="primary" style={{borderRadius:10}} onClick={copyUrl}>{copied?<Check size={14}/>:<Copy size={14}/>}{copied?'已复制地址':'复制直连地址'}</Button>
      </div>
     </div>
     <div style={{fontSize:12,fontFamily:'ui-monospace,SFMono-Regular,Menlo,Consolas,monospace',padding:'8px 10px',borderRadius:8,background:'var(--surface)',border:'1px solid var(--border)',wordBreak:'break-all',userSelect:'text',color:'var(--muted)'}}>{target}</div>
     <p style={{margin:0,fontSize:12,color:'var(--muted)',lineHeight:1.5}}>同一 Wi-Fi 下手机扫码即免密直连，支持遥控 MPV、管理待播队列、睡眠定时与客厅大屏遥控，关闭应用自动停止。</p>
    </>:<p style={{margin:0,fontSize:13,color:'var(--muted)',lineHeight:1.6}}>默认关闭，仅限同一局域网设备通过 6 位动态配对码访问。开启后可用手机扫码无线遥控 MPV 或随身浏览片库，关闭软件自动停止。</p>}
   </div>
  </Modal>}
 </>;
}
