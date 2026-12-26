import {useEffect,useState} from 'react';
import {Check,Download,FolderOpen,Languages,RefreshCw,RotateCcw,Sparkles,Wand2} from 'lucide-react';
import {Badge,Button,Modal,Notice} from './ui';
import {cancelLiveAiSubtitle,cancelLiveAiSubtitleInstall,chooseLiveFolder,exportLiveSubtitle,formatBytes,getLiveAiSubtitleStatus,getLivePlaybackState,retryLiveAiSubtitleTranslate,saveLivePreferences,startLiveAiSubtitle,startLiveAiSubtitleInstall,startLiveSubtitleTranslate,testLiveAiTranslate,type LiveAiSubtitleStatus,type LivePlaybackState} from '../services/LiveCatalog';

export type AiSubTranslatePrefs={
 provider:'none'|'llama_cpp'|'google';
 targetLang:'zh-CN'|'zh-TW'|'en'|'ja';
 bilingual:boolean;
 bilingualAss:boolean;
 llamaUrl:string;
 llamaModel:string;
 llamaApiKey:string;
 customPrompt:string;
 autoSetDefault:boolean;
};

type ExternalSub={name:string;path:string;language?:string};
type EmbeddedSub={index:number;codec?:string;language?:string;title?:string};

const TEXT_CODECS=new Set(['subrip','srt','ass','ssa','mov_text','webvtt','text']);
const LANG_OPTIONS:[string,string][]=[['zh-CN','简体中文'],['zh-TW','繁體中文'],['en','English'],['ja','日本語']];

export function AiSubtitleStudioModal({
 mediaId,
 mediaTitle,
 mode,
 onModeChange,
 sourcePath,
 onSourcePathChange,
 externalSubs,
 embeddedSubs,
 playbackState,
 onPlaybackStateChange,
 onSelectSubtitle,
 transPrefs,
 onUpdateTransPrefs,
 onClose,
}:{
 mediaId:number;
 mediaTitle:string;
 mode:'generate'|'translate';
 onModeChange:(m:'generate'|'translate')=>void;
 sourcePath:string;
 onSourcePathChange:(p:string)=>void;
 externalSubs:ExternalSub[];
 embeddedSubs:EmbeddedSub[];
 playbackState:LivePlaybackState|null;
 onPlaybackStateChange:(st:LivePlaybackState)=>void;
 onSelectSubtitle:(sub:string)=>Promise<void>;
 transPrefs:AiSubTranslatePrefs;
 onUpdateTransPrefs:(patch:Partial<AiSubTranslatePrefs>)=>void;
 onClose:()=>void;
}){
 const [status,setStatus]=useState<LiveAiSubtitleStatus|null>(null);
 const [lang,setLang]=useState<'auto'|'ja'|'en'|'zh'|'ko'>(()=>{
  try{
   const o=JSON.parse(localStorage.getItem('cinema-os-v2:ai-sub-gen')||'{}') as Record<string,unknown>;
   return o.lang==='ja'||o.lang==='en'||o.lang==='zh'||o.lang==='ko'?o.lang:'auto';
  }catch{return 'auto';}
 });
 const [model,setModel]=useState<string>(()=>{
  try{
   const o=JSON.parse(localStorage.getItem('cinema-os-v2:ai-sub-gen')||'{}') as Record<string,unknown>;
   return typeof o.model==='string'&&o.model?o.model:'small';
  }catch{return 'small';}
 });
 const [busy,setBusy]=useState(false);
 const [err,setErr]=useState('');
 const [testState,setTestState]=useState<{tone:'idle'|'ok'|'error';text:string}>({tone:'idle',text:''});
 const [exportMsg,setExportMsg]=useState('');
 const [installOpen,setInstallOpen]=useState(false);
 const [glossary,setGlossary]=useState<{src:string;dst:string}[]>(()=>{
  try{
   const raw=JSON.parse(localStorage.getItem('cinema-os-v2:ai-sub-glossary')||'[]') as unknown;
   return Array.isArray(raw)?raw.filter((x):x is {src:string;dst:string}=>Boolean(x)&&typeof x==='object'&&typeof (x as {src?:unknown}).src==='string'&&typeof (x as {dst?:unknown}).dst==='string'&&Boolean((x as {src:string}).src.trim())&&Boolean((x as {dst:string}).dst.trim())).slice(0,30):[];
  }catch{return [];}
 });
 const [glSrc,setGlSrc]=useState('');
 const [glDst,setGlDst]=useState('');
 const saveGlossary=(next:{src:string;dst:string}[])=>{
  const trimmed=next.slice(0,30);
  setGlossary(trimmed);
  try{localStorage.setItem('cinema-os-v2:ai-sub-glossary',JSON.stringify(trimmed));}catch{}
 };
 const effectiveCustomPrompt=(()=>{
  const base=transPrefs.customPrompt.trim();
  if(!glossary.length)return base;
  const lines=glossary.map(g=>`${g.src} => ${g.dst}`).join('；');
  return `${base?`${base}\n`:''}【必须严格统一的专有名词译名表】${lines}`.slice(0,1500);
 })();
 const [installAutoOpened,setInstallAutoOpened]=useState(false);
 const [installMirror,setInstallMirror]=useState<'hf-mirror'|'huggingface'>(()=>{
  try{return localStorage.getItem('cinema-os-v2:ai-sub-mirror')==='huggingface'?'huggingface':'hf-mirror';}catch{return 'hf-mirror';}
 });
 const setMirror=(m:'hf-mirror'|'huggingface')=>{setInstallMirror(m);try{localStorage.setItem('cinema-os-v2:ai-sub-mirror',m);}catch{}};

 useEffect(()=>{
  let active=true;
  let autoPicked=false;
  const poll=async()=>{
   try{
    const st=await getLiveAiSubtitleStatus();
    if(!active)return;
    setStatus(st);
    if(!autoPicked&&st.local_models.length>0){
     autoPicked=true;
     setModel(prev=>st.local_models.some(lm=>lm.id===prev)?prev:st.local_models[0].id);
    }
    if(!installAutoOpened&&(!st.available||st.local_models.length===0)){
     setInstallAutoOpened(true);
     setInstallOpen(true);
    }
    const done=st.jobs.find(j=>j.media_id===mediaId&&j.status==='completed'&&j.output_path);
    if(done){
     const refreshed=await getLivePlaybackState(mediaId).catch(()=>null);
     if(active&&refreshed)onPlaybackStateChange(refreshed);
    }
   }catch{}
  };
  void poll();
  const timer=window.setInterval(()=>void poll(),1500);
  return ()=>{active=false;window.clearInterval(timer);};
 },[mediaId,installAutoOpened]);

 const textEmb=embeddedSubs.filter(s=>TEXT_CODECS.has((s.codec||'').toLowerCase()));
 const translatableCount=externalSubs.length+textEmb.length;
 const defaultSource=externalSubs[0]?.path||(textEmb[0]?`embedded:${textEmb[0].index}`:'');
 const chosenSource=sourcePath||defaultSource;
 const effectiveProvider:'none'|'llama_cpp'|'google'=mode==='translate'&&transPrefs.provider==='none'?'llama_cpp':transPrefs.provider;
 const showTranslateConfig=mode==='translate'||effectiveProvider!=='none';
 const showLlamaConfig=effectiveProvider==='llama_cpp';
 const curJobs=(status?.jobs??[]).filter(j=>j.media_id===mediaId).slice(0,5);
 const chosenModelLabel=status?.local_models.find(lm=>lm.id===model)?.name||model;
 const targetLangLabel=LANG_OPTIONS.find(([id])=>id===transPrefs.targetLang)?.[1]||transPrefs.targetLang;

 const saveGenPrefs=(nextLang:'auto'|'ja'|'en'|'zh'|'ko',nextModel:string)=>{
  try{localStorage.setItem('cinema-os-v2:ai-sub-gen',JSON.stringify({lang:nextLang,model:nextModel}));}catch{}
 };

 const runSubmit=async()=>{
  setBusy(true);setErr('');
  try{
   if(mode==='translate'){
    const prov=effectiveProvider==='google'?'google':'llama_cpp';
    const targetArg=chosenSource.startsWith('embedded:')?{embedded_index:Number(chosenSource.slice(9))}:chosenSource;
    await startLiveSubtitleTranslate(mediaId,targetArg,{
     translate_provider:prov,
     target_lang:transPrefs.targetLang,
     bilingual:transPrefs.bilingual,
     bilingual_ass:transPrefs.bilingualAss,
     llama_url:transPrefs.llamaUrl,
     llama_model:transPrefs.llamaModel,
     llama_api_key:transPrefs.llamaApiKey,
     custom_prompt:effectiveCustomPrompt,
     auto_set_default:transPrefs.autoSetDefault,
    });
   }else{
    await startLiveAiSubtitle(mediaId,lang,model,{
     translate_provider:effectiveProvider,
     target_lang:transPrefs.targetLang,
     bilingual:transPrefs.bilingual,
     bilingual_ass:transPrefs.bilingualAss,
     llama_url:transPrefs.llamaUrl,
     llama_model:transPrefs.llamaModel,
     llama_api_key:transPrefs.llamaApiKey,
     custom_prompt:effectiveCustomPrompt,
     auto_set_default:transPrefs.autoSetDefault,
    });
   }
   window.dispatchEvent(new Event('avhub:ai-sub-changed'));
   const st=await getLiveAiSubtitleStatus();
   setStatus(st);
  }catch(e){
   setErr(e instanceof Error?e.message:'启动字幕任务失败');
  }finally{
   setBusy(false);
  }
 };

 const summaryText=mode==='translate'
  ? `${effectiveProvider==='llama_cpp'?'llama.cpp':'Google 翻译'} → ${targetLangLabel}${transPrefs.bilingual?' · 双语+单语双轨':''}${transPrefs.autoSetDefault?' · 自动设为默认':''}`
  : `Whisper (${chosenModelLabel})${effectiveProvider==='none'?' · 仅原语识别':` → ${effectiveProvider==='llama_cpp'?'llama.cpp':'Google'} ${targetLangLabel}${transPrefs.bilingual?' · 双语+单语双轨':''}`}${transPrefs.autoSetDefault?' · 自动设为默认':''}`;

 const stageLabel=(st:string)=>st==='queued'?'排队中':st==='extracting'?'提取轨道':st==='transcribing'?'语音识别中':st==='translating'?'AI 翻译中':st==='completed'?'已完成':st==='failed'?'已中断':'已取消';

 return <Modal wide title="AI 离线字幕与翻译工作室" onClose={onClose}>
  <div className="ai-sub-studio">
   {/* Immersive Top Hero Context Bar */}
   <section className="ai-sub-hero">
    <div className="ai-sub-hero-top">
     <div className="ai-sub-mode-bar" role="tablist" aria-label="AI 字幕模式">
      <button type="button" role="tab" aria-selected={mode==='generate'} className={`ai-sub-mode-tab ${mode==='generate'?'is-active':''}`} onClick={()=>{setErr('');onModeChange('generate');}}>
       <Wand2 size={14}/><span>语音识别生成</span>
      </button>
      <button type="button" role="tab" aria-selected={mode==='translate'} disabled={!translatableCount} className={`ai-sub-mode-tab ${mode==='translate'?'is-active':''}`} onClick={()=>{setErr('');onModeChange('translate');if(!sourcePath&&defaultSource)onSourcePathChange(defaultSource);if(transPrefs.provider==='none')onUpdateTransPrefs({provider:'llama_cpp'});}}>
       <Languages size={14}/><span>翻译已有字幕</span><em className="ai-sub-tab-count">{translatableCount}</em>
      </button>
     </div>
     <div className="ai-sub-engine-bar">
      {mode==='generate'&&(status?.available
       ?<span className="ai-sub-status-chip is-ready"><i className="ai-sub-dot" aria-hidden="true"/>{status.engines[0]?.label||status.engine}{(status.local_models.length>0)?` · ${status.local_models.length} 模型`:''}</span>
       :<span className="ai-sub-status-chip is-warn"><i className="ai-sub-dot" aria-hidden="true"/>未检测到 Whisper 引擎</span>)}
      {mode==='generate'&&<Button className="ai-sub-dir-btn" disabled={busy} onClick={async()=>{
       try{
        const dir=await chooseLiveFolder('whisper');
        if(!dir)return;
        await saveLivePreferences({aiWhisperDir:dir});
        const st=await getLiveAiSubtitleStatus();
        setStatus(st);
        if(st.local_models.length>0){setModel(st.local_models[0].id);saveGenPrefs(lang,st.local_models[0].id);}
       }catch(e){setErr(e instanceof Error?e.message:'设置目录失败');}
      }}><FolderOpen size={14}/>复用目录</Button>}
      {mode==='generate'&&<Button className={`ai-sub-dir-btn ${installOpen?'is-active':''}`} onClick={()=>setInstallOpen(v=>!v)}><Download size={14}/>{installOpen?'收起下载':'下载引擎 / 模型'}</Button>}
     </div>
    </div>
    <div className="ai-sub-hero-meta">
     <span className="ai-sub-media-title" title={mediaTitle}>{mediaTitle}</span>
     {mode==='generate'&&(status?.custom_dir||status?.detected_dirs.length)?<span className="ai-sub-dir-path" title={status.custom_dir||status.detected_dirs.join(' · ')}>{status.custom_dir||status.detected_dirs[0]}</span>:null}
    </div>
    {mode==='generate'&&status&&!status.available&&!installOpen&&<Notice tone="error">{status.hint}</Notice>}
   </section>

   {/* Built-in Whisper Engine & Model Download Center */}
   {mode==='generate'&&installOpen&&status?.install&&(()=>{
    const inst=status.install;
    const iJob=inst.job;
    const isDownloading=Boolean(iJob&&(iJob.status==='downloading'||iJob.status==='extracting'));
    const runInstall=async(kind:'engine'|'model',targetId:string)=>{
     setErr('');
     try{
      await startLiveAiSubtitleInstall(kind,targetId,installMirror);
      const st=await getLiveAiSubtitleStatus();
      setStatus(st);
     }catch(e){setErr(e instanceof Error?e.message:'启动下载失败');}
    };
    return <section className="ai-sub-install-panel">
     <div className="ai-sub-install-head">
      <div>
       <h3>内置离线引擎与模型下载中心</h3>
       <p>一键安装到应用私有目录（免装 Python，不污染系统），完成后自动识别立即可用。</p>
      </div>
      <div className="ai-sub-lang-pills" role="radiogroup" aria-label="模型下载源">
       <button type="button" role="radio" aria-checked={installMirror==='hf-mirror'} className={`ai-sub-mini-pill ${installMirror==='hf-mirror'?'is-active':''}`} onClick={()=>setMirror('hf-mirror')}>国内镜像 (hf-mirror)</button>
       <button type="button" role="radio" aria-checked={installMirror==='huggingface'} className={`ai-sub-mini-pill ${installMirror==='huggingface'?'is-active':''}`} onClick={()=>setMirror('huggingface')}>HuggingFace 官方</button>
      </div>
     </div>

     {iJob&&<div className={`ai-sub-job-card ${isDownloading?'is-running':iJob.status==='completed'?'is-done':iJob.status==='failed'?'is-failed':'is-muted'}`}>
      <div className="ai-sub-job-top">
       <div className="ai-sub-job-title">
        <Badge tone={iJob.status==='completed'?'green':iJob.status==='failed'?'amber':undefined}>{iJob.status==='downloading'?'下载中':iJob.status==='extracting'?'解压安装中':iJob.status==='completed'?'已安装':iJob.status==='failed'?'失败':'已取消'}</Badge>
        <strong>{iJob.message}</strong>
       </div>
       <div className="ai-sub-job-metrics">
        {isDownloading&&<span className="ai-sub-job-pct">{iJob.progress}%{iJob.downloaded_bytes>0?` · ${formatBytes(iJob.downloaded_bytes)}${iJob.total_bytes>0?` / ${formatBytes(iJob.total_bytes)}`:''}`:''}</span>}
        {isDownloading&&<Button onClick={()=>void cancelLiveAiSubtitleInstall().then(()=>getLiveAiSubtitleStatus().then(setStatus)).catch(()=>{})}>取消下载</Button>}
       </div>
      </div>
      {isDownloading&&<div className="ai-sub-progress-track" role="progressbar" aria-valuenow={iJob.progress} aria-valuemin={0} aria-valuemax={100}><div className="ai-sub-progress-fill" style={{width:`${Math.max(4,Math.min(100,iJob.progress))}%`}}/></div>}
      {iJob.error&&<p className="ai-sub-job-error">{iJob.error}</p>}
     </div>}

     <div className="ai-sub-install-group">
      <div className="ai-sub-install-label">1. 预编译语音识别引擎（二选一，有 NVIDIA 显卡优先选 CUDA）</div>
      <div className="ai-sub-grid-2">
       {inst.engines.map(eng=><div key={eng.id} className={`ai-sub-dl-card ${eng.installed?'is-installed':''}`}>
        <div className="ai-sub-dl-info">
         <strong>{eng.name}</strong>
         <span>{eng.desc} · {eng.size_label}</span>
        </div>
        {eng.installed?<Badge tone="green">已安装</Badge>:<Button className="primary" disabled={isDownloading} onClick={()=>void runInstall('engine',eng.id)}><Download size={13}/>下载安装</Button>}
       </div>)}
      </div>
     </div>

     <div className="ai-sub-install-group">
      <div className="ai-sub-install-label">2. 离线 GGML 语音模型（至少下载 1 个）</div>
      <div className="ai-sub-grid-2">
       {inst.models.map(mdl=><div key={mdl.id} className={`ai-sub-dl-card ${mdl.installed?'is-installed':''}`}>
        <div className="ai-sub-dl-info">
         <strong>{mdl.name}{mdl.recommended&&<em className="ai-sub-rec-tag">推荐</em>}</strong>
         <span>{mdl.desc} · {mdl.size_label}</span>
        </div>
        {mdl.installed?<Badge tone="green">已就绪</Badge>:<Button disabled={isDownloading} onClick={()=>void runInstall('model',mdl.id)}><Download size={13}/>下载模型</Button>}
       </div>)}
      </div>
     </div>

     <div className="ai-sub-install-foot">
      <span>私有安装目录：<code>{inst.managed_dir}</code></span>
      <span>若需手动下载，也可放入任意目录后点击上方「复用目录」直接接入。</span>
     </div>
    </section>;
   })()}

   {/* Step 01: Source / Recognition */}
   <section className="ai-sub-card">
    <div className="ai-sub-card-head">
     <span className="ai-sub-step-num">01</span>
     <div>
      <h3>{mode==='generate'?'离线语音识别':'选择待翻译字幕'}</h3>
      <p>{mode==='generate'?'本地无损提取 16kHz 音轨并离线转写，已开启 Whisper 防复读与幻觉台词清洗，绝不改动原片。':'支持外挂/私有字幕及 MKV 内嵌文本字幕直译，跳过语音识别，原文件只读保护。'}</p>
     </div>
    </div>
    {mode==='generate'?<div className="ai-sub-grid-2">
     <label className="ai-sub-field">
      <span>原片语音语言</span>
      <select value={lang} onChange={e=>{const v=e.target.value as 'auto'|'ja'|'en'|'zh'|'ko';setLang(v);saveGenPrefs(v,model);}}>
       <option value="auto">自动检测</option>
       <option value="ja">日语（JAV / 动漫推荐）</option>
       <option value="en">英语</option>
       <option value="zh">中文</option>
       <option value="ko">韩语</option>
      </select>
     </label>
     <label className="ai-sub-field">
      <span>Whisper 识别模型</span>
      <select value={model} onChange={e=>{const v=e.target.value;setModel(v);saveGenPrefs(lang,v);}}>
       {(status?.local_models.length??0)>0&&<optgroup label="本地已有模型（直接复用，免下载）">
        {status!.local_models.map(lm=><option key={lm.id} value={lm.id}>{lm.name}（{lm.format==='ct2'?'Faster-Whisper':'GGML'}）</option>)}
       </optgroup>}
       <optgroup label="标准模型名称">
        <option value="tiny">tiny（极速）</option>
        <option value="base">base（轻量）</option>
        <option value="small">small（均衡 · 推荐）</option>
        <option value="medium">medium（高精度）</option>
        <option value="large-v3">large-v3（最高精度 · 需显存）</option>
       </optgroup>
      </select>
     </label>
    </div>:<label className="ai-sub-field">
     <span>字幕来源轨道</span>
     <select value={chosenSource} onChange={e=>onSourcePathChange(e.target.value)}>
      {externalSubs.length>0&&<optgroup label="外挂 / 私有字幕">
       {externalSubs.map(sub=><option key={sub.path} value={sub.path}>{sub.name}</option>)}
      </optgroup>}
      {textEmb.length>0&&<optgroup label="内嵌文本字幕（免语音识别直译）">
       {textEmb.map(sub=><option key={`embedded:${sub.index}`} value={`embedded:${sub.index}`}>{sub.title||sub.language||`内嵌轨道 #${sub.index}`}（{(sub.codec||'TEXT').toUpperCase()}）</option>)}
      </optgroup>}
     </select>
    </label>}
   </section>

   {/* Step 02: Translation & Output */}
   <section className="ai-sub-card">
    <div className="ai-sub-card-head">
     <span className="ai-sub-step-num">02</span>
     <div>
      <h3>智能翻译与输出策略</h3>
      <p>翻译中断时自动保留原语字幕与已完成批次，支持随时断点续译；双语模式同步生成纯译文单语轨。</p>
     </div>
    </div>

    <div className="ai-sub-provider-row" role="radiogroup" aria-label="翻译引擎选择">
     {mode==='generate'&&<button type="button" role="radio" aria-checked={effectiveProvider==='none'} className={`ai-sub-provider-pill ${effectiveProvider==='none'?'is-active':''}`} onClick={()=>{setTestState({tone:'idle',text:''});onUpdateTransPrefs({provider:'none'});}}>
      <strong>仅原语字幕</strong><span>不调用翻译引擎</span>
     </button>}
     <button type="button" role="radio" aria-checked={effectiveProvider==='llama_cpp'} className={`ai-sub-provider-pill ${effectiveProvider==='llama_cpp'?'is-active':''}`} onClick={()=>{setTestState({tone:'idle',text:''});onUpdateTransPrefs({provider:'llama_cpp'});}}>
      <strong>本地大模型 llama.cpp</strong><span>OpenAI 兼容 API · 上下文连贯</span>
     </button>
     <button type="button" role="radio" aria-checked={effectiveProvider==='google'} className={`ai-sub-provider-pill ${effectiveProvider==='google'?'is-active':''}`} onClick={()=>{setTestState({tone:'idle',text:''});onUpdateTransPrefs({provider:'google'});}}>
      <strong>Google 翻译</strong><span>免费快捷 · 免部署</span>
     </button>
    </div>

    {showTranslateConfig&&<div className="ai-sub-translate-body">
     <div className="ai-sub-lang-bar">
      <span className="ai-sub-inline-label">目标语言</span>
      <div className="ai-sub-lang-pills" role="radiogroup" aria-label="目标翻译语言">
       {LANG_OPTIONS.map(([id,label])=><button key={id} type="button" role="radio" aria-checked={transPrefs.targetLang===id} className={`ai-sub-mini-pill ${transPrefs.targetLang===id?'is-active':''}`} onClick={()=>onUpdateTransPrefs({targetLang:id as AiSubTranslatePrefs['targetLang']})}>{label}</button>)}
      </div>
     </div>

     {showLlamaConfig&&<div className="ai-sub-llama-box">
      <div style={{display:'flex',flexWrap:'wrap',gap:6,marginBottom:8}}>
       {([
        ['本地 llama.cpp','http://127.0.0.1:8080/v1',''],
        ['DeepSeek','https://api.deepseek.com/v1','deepseek-chat'],
        ['OpenAI','https://api.openai.com/v1','gpt-4o-mini'],
        ['Gemini','https://generativelanguage.googleapis.com/v1beta/openai','gemini-2.5-flash'],
        ['硅基流动','https://api.siliconflow.cn/v1','Qwen/Qwen2.5-72B-Instruct'],
        ['OpenRouter','https://openrouter.ai/api/v1','google/gemini-2.5-flash'],
       ] as const).map(([label,baseUrl,modelName])=><button key={label} type="button" className={`ai-sub-mini-pill ${transPrefs.llamaUrl.trim()===baseUrl?'is-active':''}`} onClick={()=>onUpdateTransPrefs({llamaUrl:baseUrl,llamaModel:modelName})}>{label}</button>)}
      </div>
      <div className="ai-sub-grid-2">
       <label className="ai-sub-field">
        <span>llama.cpp / OpenAI API 地址</span>
        <input value={transPrefs.llamaUrl} onChange={e=>onUpdateTransPrefs({llamaUrl:e.target.value})} placeholder="http://127.0.0.1:8080"/>
       </label>
       <label className="ai-sub-field">
        <span>模型名（可选）</span>
        <input value={transPrefs.llamaModel} onChange={e=>onUpdateTransPrefs({llamaModel:e.target.value})} placeholder="留空使用 llama-server 默认模型"/>
       </label>
      </div>
      <div className="ai-sub-grid-2">
       <label className="ai-sub-field">
        <span>术语 / 风格提示词（自动附带片名与演员）</span>
        <input value={transPrefs.customPrompt} maxLength={500} onChange={e=>onUpdateTransPrefs({customPrompt:e.target.value})} placeholder="如：口语自然、保留敬语、特定人名译法"/>
       </label>
       <label className="ai-sub-field">
        <span>API Key（本地可留空）</span>
        <input type="password" value={transPrefs.llamaApiKey} onChange={e=>onUpdateTransPrefs({llamaApiKey:e.target.value})} placeholder="可选"/>
       </label>
      </div>
      <div className="ai-sub-field" style={{marginTop:'8px'}}>
       <span>专有名词 / 人名译名锁定表（全局共享，分批翻译时保持前后统一 · {glossary.length}/30）</span>
       <div style={{display:'flex',gap:'6px',alignItems:'center',flexWrap:'wrap'}}>
        <input style={{flex:'1 1 120px'}} value={glSrc} maxLength={40} placeholder="原词（如：あずさ / 義父）" onChange={e=>setGlSrc(e.target.value)}/>
        <span style={{color:'var(--muted)',fontSize:'12px'}}>→</span>
        <input style={{flex:'1 1 120px'}} value={glDst} maxLength={40} placeholder="锁定译名（如：梓 / 公公）" onChange={e=>setGlDst(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();const s=glSrc.trim(),d=glDst.trim();if(!s||!d)return;saveGlossary([...glossary.filter(x=>x.src!==s),{src:s,dst:d}]);setGlSrc('');setGlDst('');}}}/>
        <Button type="button" disabled={!glSrc.trim()||!glDst.trim()||glossary.length>=30} onClick={()=>{const s=glSrc.trim(),d=glDst.trim();if(!s||!d)return;saveGlossary([...glossary.filter(x=>x.src!==s),{src:s,dst:d}]);setGlSrc('');setGlDst('');}}>添加词条</Button>
       </div>
       {glossary.length>0&&<div className="tag-row" style={{marginTop:'6px'}}>{glossary.map(g=><span className="tag-chip" key={g.src}><span>{g.src} → {g.dst}</span><button type="button" aria-label={`移除词条 ${g.src}`} onClick={()=>saveGlossary(glossary.filter(x=>x.src!==g.src))}>×</button></span>)}</div>}
      </div>
     </div>}

     <div className="ai-sub-test-row">
      <Button type="button" disabled={busy} onClick={async()=>{
       const prov=effectiveProvider==='google'?'google':'llama_cpp';
       setBusy(true);setTestState({tone:'idle',text:'正在测试翻译连通性…'});
       try{
        const res=await testLiveAiTranslate(prov,transPrefs.llamaUrl,transPrefs.llamaModel,transPrefs.llamaApiKey);
        setTestState({tone:'ok',text:`连通正常 · 示例译文：「${String(res.sample||'OK')}」`});
       }catch(e){
        setTestState({tone:'error',text:e instanceof Error?e.message:'翻译连通性测试失败'});
       }finally{setBusy(false);}
      }}><Sparkles size={14}/>测试翻译连通性</Button>
      {testState.text&&<span className={`ai-sub-test-pill is-${testState.tone}`}>{testState.text}</span>}
     </div>
    </div>}

    <div className="ai-sub-toggles">
     {showTranslateConfig&&<label className="ai-sub-toggle">
      <input type="checkbox" checked={transPrefs.bilingual} onChange={e=>onUpdateTransPrefs({bilingual:e.target.checked})}/>
      <span>双语字幕 + 纯译文单语轨<em>MPV 按 Shift+V 自由切换</em></span>
     </label>}
     {showTranslateConfig&&transPrefs.bilingual&&<label className="ai-sub-toggle">
      <input type="checkbox" checked={transPrefs.bilingualAss} onChange={e=>onUpdateTransPrefs({bilingualAss:e.target.checked})}/>
      <span>精排双语 .ass<em>译文大字高亮 + 原文小字淡色</em></span>
     </label>}
     <label className="ai-sub-toggle">
      <input type="checkbox" checked={transPrefs.autoSetDefault} onChange={e=>onUpdateTransPrefs({autoSetDefault:e.target.checked})}/>
      <span>完成后自动设为该影片默认字幕</span>
     </label>
    </div>
   </section>

   {err&&<Notice tone="error">{err}</Notice>}
   {exportMsg&&<Notice>{exportMsg}</Notice>}

   {/* Live Jobs & Resumable History */}
   {curJobs.length>0&&<section className="ai-sub-jobs">
    <div className="ai-sub-jobs-head">
     <h4>本片任务进度与记录</h4>
     <span>{curJobs.length} 条记录</span>
    </div>
    <div className="ai-sub-job-list">
     {curJobs.map(j=>{
      const activeJob=j.status==='queued'||j.status==='extracting'||j.status==='transcribing'||j.status==='translating';
      const toneClass=j.status==='completed'?'is-done':j.status==='failed'?'is-failed':activeJob?'is-running':'is-muted';
      return <article key={j.id} className={`ai-sub-job-card ${toneClass}`}>
       <div className="ai-sub-job-top">
        <div className="ai-sub-job-title">
         <Badge tone={j.status==='completed'?'green':j.status==='failed'?'amber':undefined}>{stageLabel(j.status)}</Badge>
         <strong>{j.message||j.status}</strong>
        </div>
        <div className="ai-sub-job-metrics">
         {activeJob&&<span className="ai-sub-job-pct">{j.progress}%{j.elapsed_sec>0?` · ${j.elapsed_sec}s`:''}</span>}
         {activeJob&&<Button onClick={()=>void cancelLiveAiSubtitle(j.id).then(()=>{window.dispatchEvent(new Event('avhub:ai-sub-changed'));return getLiveAiSubtitleStatus().then(setStatus);}).catch(()=>{})}>取消</Button>}
         {j.status==='failed'&&j.can_retry_translate&&<Button className="primary" disabled={busy} onClick={async()=>{
          setBusy(true);setErr('');
          try{
           const prov=effectiveProvider==='google'?'google':'llama_cpp';
           await retryLiveAiSubtitleTranslate(j.id,{
            translate_provider:prov,
            target_lang:transPrefs.targetLang,
            bilingual:transPrefs.bilingual,
            bilingual_ass:transPrefs.bilingualAss,
            llama_url:transPrefs.llamaUrl,
            llama_model:transPrefs.llamaModel,
            llama_api_key:transPrefs.llamaApiKey,
            custom_prompt:effectiveCustomPrompt,
            auto_set_default:transPrefs.autoSetDefault,
           });
           window.dispatchEvent(new Event('avhub:ai-sub-changed'));
           const st=await getLiveAiSubtitleStatus();
           setStatus(st);
          }catch(e){setErr(e instanceof Error?e.message:'继续翻译失败');}
          finally{setBusy(false);}
         }}><RotateCcw size={13}/>继续翻译（免重识别）</Button>}
         {j.status==='failed'&&j.output_path&&playbackState?.source&&<Button onClick={()=>void onSelectSubtitle(j.output_path).then(onClose)}>先用原语字幕</Button>}
         {j.status==='completed'&&j.output_path&&<>
          <Button onClick={async()=>{
           try{
            const res=await exportLiveSubtitle(mediaId,j.output_path);
            if(!res.cancelled&&typeof res.path==='string')setExportMsg(`已导出字幕至 ${res.path}`);
           }catch(e){setErr(e instanceof Error?e.message:'导出字幕失败');}
          }}><Download size={13}/>导出</Button>
          {playbackState?.source&&<Button className="primary" onClick={()=>void onSelectSubtitle(j.output_path).then(onClose)}><Check size={13}/>设为默认</Button>}
         </>}
        </div>
       </div>
       {activeJob&&<div className="ai-sub-progress-track" role="progressbar" aria-valuenow={j.progress} aria-valuemin={0} aria-valuemax={100}><div className="ai-sub-progress-fill" style={{width:`${Math.max(4,Math.min(100,j.progress))}%`}}/></div>}
       {j.error&&<p className="ai-sub-job-error">{j.error}</p>}
      </article>;
     })}
    </div>
   </section>}

   {/* Sticky Summary & Action Footer */}
   <footer className="ai-sub-footer">
    <span className="ai-sub-summary" title={summaryText}>{summaryText}</span>
    <div className="actions">
     <Button onClick={onClose}>关闭</Button>
     <Button className="primary" disabled={busy||(mode==='generate'?!status?.available:!chosenSource)} onClick={()=>void runSubmit()}>
      {busy?<><RefreshCw size={14} className="icon-spin"/>提交中…</>:mode==='translate'?'开始翻译字幕':'开始离线生成'}
     </Button>
    </div>
   </footer>
  </div>
 </Modal>;
}
