import {useEffect,useState} from 'react';
import {Activity,CheckCircle2,Sparkles} from 'lucide-react';
import {Badge,Button,Modal,Notice} from './ui';
import {getLiveAiSubtitleStatus,startLiveAiSubtitle,type LiveAiSubtitleStatus} from '../services/LiveCatalog';

export function BatchAiSubtitleModal({
 mediaIds,
 mediaTitles,
 onQueued,
 onOpenTasks,
 onClose,
}:{
 mediaIds:readonly number[];
 mediaTitles:Record<number,string>;
 onQueued:(queued:number,total:number)=>void;
 onOpenTasks?:()=>void;
 onClose:()=>void;
}){
 const [status,setStatus]=useState<LiveAiSubtitleStatus|null>(null);
 const [loading,setLoading]=useState(true);
 const [lang,setLang]=useState<'auto'|'ja'|'en'|'zh'|'ko'>(()=>{
  try{
   const g=JSON.parse(localStorage.getItem('cinema-os-v2:ai-sub-gen')||'{}') as Record<string,unknown>;
   return g.lang==='ja'||g.lang==='en'||g.lang==='zh'||g.lang==='ko'?g.lang:'auto';
  }catch{return 'auto';}
 });
 const [model,setModel]=useState(()=>{
  try{
   const g=JSON.parse(localStorage.getItem('cinema-os-v2:ai-sub-gen')||'{}') as Record<string,unknown>;
   return typeof g.model==='string'&&g.model?g.model:'small';
  }catch{return 'small';}
 });
 const [provider,setProvider]=useState<'none'|'llama_cpp'|'google'>(()=>{
  try{
   const t=JSON.parse(localStorage.getItem('cinema-os-v2:ai-sub-translate')||'{}') as Record<string,unknown>;
   return t.provider==='llama_cpp'||t.provider==='google'?t.provider:'none';
  }catch{return 'none';}
 });
 const [targetLang,setTargetLang]=useState<'zh-CN'|'zh-TW'|'en'|'ja'>(()=>{
  try{
   const t=JSON.parse(localStorage.getItem('cinema-os-v2:ai-sub-translate')||'{}') as Record<string,unknown>;
   return t.targetLang==='zh-TW'||t.targetLang==='en'||t.targetLang==='ja'?t.targetLang:'zh-CN';
  }catch{return 'zh-CN';}
 });
 const [bilingual,setBilingual]=useState(()=>{
  try{
   const t=JSON.parse(localStorage.getItem('cinema-os-v2:ai-sub-translate')||'{}') as Record<string,unknown>;
   return t.bilingual!==false;
  }catch{return true;}
 });
 const [bilingualAss,setBilingualAss]=useState(()=>{
  try{
   const t=JSON.parse(localStorage.getItem('cinema-os-v2:ai-sub-translate')||'{}') as Record<string,unknown>;
   return t.bilingualAss!==false;
  }catch{return true;}
 });
 const [busy,setBusy]=useState(false);
 const [progress,setProgress]=useState<{done:number;ok:number;failed:number}>({done:0,ok:0,failed:0});
 const [finished,setFinished]=useState(false);
 const [err,setErr]=useState('');

 useEffect(()=>{
  const ctrl=new AbortController();
  setLoading(true);
  void getLiveAiSubtitleStatus(ctrl.signal).then(st=>{
   if(ctrl.signal.aborted)return;
   setStatus(st);
   if(st.local_models.length&&!st.local_models.some(m=>m.id===model)){
    setModel(st.local_models[0].id);
   }
  }).catch(e=>{
   if(!ctrl.signal.aborted)setErr(e instanceof Error?e.message:'无法检测本地 AI 字幕引擎状态');
  }).finally(()=>{
   if(!ctrl.signal.aborted)setLoading(false);
  });
  return ()=>ctrl.abort();
 },[]);

 const submitBatch=async()=>{
  if(busy||!mediaIds.length)return;
  setBusy(true);setErr('');setProgress({done:0,ok:0,failed:0});
  let llamaUrl='http://127.0.0.1:8080',llamaModel='',llamaApiKey='',customPrompt='',autoSetDefault=true;
  try{
   localStorage.setItem('cinema-os-v2:ai-sub-gen',JSON.stringify({lang,model}));
   const prev=JSON.parse(localStorage.getItem('cinema-os-v2:ai-sub-translate')||'{}') as Record<string,unknown>;
   if(typeof prev.llamaUrl==='string'&&prev.llamaUrl)llamaUrl=prev.llamaUrl;
   if(typeof prev.llamaModel==='string')llamaModel=prev.llamaModel;
   if(typeof prev.llamaApiKey==='string')llamaApiKey=prev.llamaApiKey;
   if(typeof prev.customPrompt==='string')customPrompt=prev.customPrompt;
   if(prev.autoSetDefault===false)autoSetDefault=false;
   localStorage.setItem('cinema-os-v2:ai-sub-translate',JSON.stringify({...prev,provider,targetLang,bilingual,bilingualAss}));
  }catch{}
  const transOpts={
   translate_provider:provider,
   target_lang:targetLang,
   bilingual,
   bilingual_ass:bilingualAss,
   llama_url:llamaUrl,
   llama_model:llamaModel,
   llama_api_key:llamaApiKey,
   custom_prompt:customPrompt,
   auto_set_default:autoSetDefault,
  };
  let ok=0,failed=0;
  for(let i=0;i<mediaIds.length;i++){
   try{
    await startLiveAiSubtitle(mediaIds[i],lang,model,transOpts);
    ok++;
   }catch{
    failed++;
   }
   setProgress({done:i+1,ok,failed});
  }
  window.dispatchEvent(new Event('avhub:ai-sub-changed'));
  setBusy(false);
  setFinished(true);
  onQueued(ok,mediaIds.length);
 };

 return <Modal title={`批量离线 AI 字幕入队 (${mediaIds.length} 部)`} onClose={onClose}>
  <div className="hub-modal">
   {loading?<div className="skeleton"/>:err?<Notice tone="error">{err}</Notice>:status&&!status.available?<Notice tone="error">{status.hint||'未检测到本地 Whisper 引擎，请先在任意作品详情的「AI 离线生成字幕」中安装或配置本地引擎。'}</Notice>:<>
    <div className="hub-banner">
     <Sparkles size={15}/>
     <span>将把所选 <strong>{mediaIds.length}</strong> 部影片依次排入后台串行 AI 字幕队列，不阻塞正常观影，原视频文件保持只读。</span>
    </div>
    <div className="hub-section-card" style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))',gap:10}}>
     <label style={{display:'flex',flexDirection:'column',gap:5,fontSize:12.5}}>
      <span style={{color:'var(--muted)'}}>识别源语言</span>
      <select value={lang} disabled={busy} onChange={e=>setLang(e.target.value as typeof lang)}>
       <option value="auto">自动检测</option>
       <option value="ja">日语 (JA)</option>
       <option value="en">英语 (EN)</option>
       <option value="zh">中文 (ZH)</option>
       <option value="ko">韩语 (KO)</option>
      </select>
     </label>
     <label style={{display:'flex',flexDirection:'column',gap:5,fontSize:12.5}}>
      <span style={{color:'var(--muted)'}}>本地语音模型</span>
      <select value={model} disabled={busy} onChange={e=>setModel(e.target.value)}>
       {status?.local_models.length?status.local_models.map(m=><option key={m.id} value={m.id}>{m.name||m.id}</option>):<option value={model}>{model}</option>}
      </select>
     </label>
     <label style={{display:'flex',flexDirection:'column',gap:5,fontSize:12.5}}>
      <span style={{color:'var(--muted)'}}>生成后自动翻译</span>
      <select value={provider} disabled={busy} onChange={e=>setProvider(e.target.value as typeof provider)}>
       <option value="none">仅生成原语字幕</option>
       <option value="llama_cpp">本地 llama.cpp / OpenAI API</option>
       <option value="google">Google 翻译</option>
      </select>
     </label>
     {provider!=='none'&&<label style={{display:'flex',flexDirection:'column',gap:5,fontSize:12.5}}>
      <span style={{color:'var(--muted)'}}>目标语言</span>
      <select value={targetLang} disabled={busy} onChange={e=>setTargetLang(e.target.value as typeof targetLang)}>
       <option value="zh-CN">简体中文</option>
       <option value="zh-TW">繁体中文</option>
       <option value="en">English</option>
       <option value="ja">日本語</option>
      </select>
     </label>}
    </div>
    {provider!=='none'&&<div className="actions" style={{gap:14,fontSize:12.5}}>
     <label className="checkbox-line"><input type="checkbox" disabled={busy} checked={bilingual} onChange={e=>setBilingual(e.target.checked)}/>生成双语字幕</label>
     {bilingual&&<label className="checkbox-line"><input type="checkbox" disabled={busy} checked={bilingualAss} onChange={e=>setBilingualAss(e.target.checked)}/>输出 .ass 精美双语样式</label>}
    </div>}
    <div className="hub-section-card" style={{padding:'10px 12px'}}>
     <div style={{fontSize:12,color:'var(--muted)',marginBottom:6}}>待入队影片预览（共 {mediaIds.length} 部）</div>
     <div style={{display:'flex',flexWrap:'wrap',gap:6}}>
      {mediaIds.slice(0,6).map(id=><Badge key={id}>{mediaTitles[id]||`#${id}`}</Badge>)}
      {mediaIds.length>6&&<Badge tone="amber">… 及另外 {mediaIds.length-6} 部</Badge>}
     </div>
    </div>
    {finished&&<div className="hub-banner" style={{borderColor:'var(--accent)'}}>
     <CheckCircle2 size={15}/>
     <span>入队完成：成功加入 <strong>{progress.ok}</strong> 部{progress.failed>0?`，跳过/离线 ${progress.failed} 部`:''}。后台将逐部自动执行。</span>
    </div>}
    <div className="dialog-actions">
     <Button type="button" disabled={busy} onClick={onClose}>{finished?'关闭':'取消'}</Button>
     {finished&&onOpenTasks?<Button className="primary" type="button" onClick={()=>{onClose();onOpenTasks();}}><Activity size={14}/>查看后台任务中心</Button>:<Button className="primary" type="button" disabled={busy||!mediaIds.length} onClick={()=>void submitBatch()}><Sparkles size={14}/>{busy?`正在入队 ${progress.done} / ${mediaIds.length}…`:`批量加入队列 (${mediaIds.length})`}</Button>}
    </div>
   </>}
  </div>
 </Modal>;
}
