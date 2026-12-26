import {useState} from 'react';
import {ArrowUpRight,Copy,FileText,Info,ListPlus,Send,Sparkles} from 'lucide-react';
import {Badge,Button,Empty,Modal} from './ui';
import {curateLiveThemePlaylist,fireConfiguredWebhook,generateLiveViewingReport,mutateLive,type LiveAiThemePlaylistResult} from '../services/LiveCatalog';

function readAiEndpointConfig(){
 try{
  const o=JSON.parse(localStorage.getItem('cinema-os-v2:ai-sub-translate')||'{}') as Record<string,unknown>;
  return {
   llama_url:typeof o.llamaUrl==='string'&&o.llamaUrl.trim()?o.llamaUrl.trim():'http://127.0.0.1:8080/v1',
   llama_model:typeof o.llamaModel==='string'?o.llamaModel.trim():'',
   llama_api_key:typeof o.llamaApiKey==='string'?o.llamaApiKey.trim():'',
  };
 }catch{
  return {llama_url:'http://127.0.0.1:8080/v1',llama_model:'',llama_api_key:''};
 }
}

const PROMPTS=[
 '挑 10 部适合周五深夜放松的 4K 高分佳作',
 '从未看过的影片中挑 8 部口碑或画质最出众的冷门遗珠',
 '按节奏明快、时长适中挑选 8 部适合晚饭后观看的作品',
 '把已收藏里风格最统一的 10 部作品编成一张主题片单',
];

export function AiPlaylistModal({
 onOpenDetail,
 onCreatedPlaylist,
 onClose,
 notify,
}:{
 onOpenDetail:(mediaId:number)=>void;
 onCreatedPlaylist:()=>void;
 onClose:()=>void;
 notify:(msg:string)=>void;
}){
 const [tab,setTab]=useState<'playlist'|'report'>('playlist');
 const [prompt,setPrompt]=useState('');
 const [busy,setBusy]=useState(false);
 const [err,setErr]=useState('');
 const [result,setResult]=useState<LiveAiThemePlaylistResult|null>(null);
 const [saving,setSaving]=useState(false);
 const [report,setReport]=useState('');

 const runCurate=async(qRaw?:string)=>{
  const q=(qRaw??prompt).trim();
  if(q.length<2||busy)return;
  setBusy(true);setErr('');
  try{
   const cfg=readAiEndpointConfig();
   const res=await curateLiveThemePlaylist(q,10,cfg);
   setResult(res);
  }catch(e){
   setErr(e instanceof Error?e.message:'AI 生成主题片单失败，请检查本地 llama.cpp 或云端 API 配置');
  }finally{setBusy(false);}
 };

 const runReport=async()=>{
  if(busy)return;
  setBusy(true);setErr('');
  try{
   const cfg=readAiEndpointConfig();
   const txt=await generateLiveViewingReport(cfg);
   setReport(txt);
  }catch(e){
   setErr(e instanceof Error?e.message:'生成私人观影月报失败，请检查大模型配置');
  }finally{setBusy(false);}
 };

 return <Modal wide title="AI 策展师 · 主题片单生成与私人观影月报" onClose={onClose}>
  <div className="hub-modal">
   <div className="hub-segmented" role="tablist">
    <button type="button" role="tab" aria-selected={tab==='playlist'} className={`hub-seg-btn ${tab==='playlist'?'is-active':''}`} onClick={()=>setTab('playlist')}><Sparkles size={14}/>AI 主题片单生成</button>
    <button type="button" role="tab" aria-selected={tab==='report'} className={`hub-seg-btn ${tab==='report'?'is-active':''}`} onClick={()=>setTab('report')}><FileText size={14}/>AI 私人观影月报</button>
   </div>

   <div className="hub-banner">
    <Info size={15} style={{flexShrink:0}}/>
    <span>复用你在「AI 离线字幕」中配置的本地 <code>llama.cpp</code> 或云端 DeepSeek / OpenAI / Gemini 接口，支持离线与云端双模运行。</span>
   </div>
   {err&&<div className="hub-banner is-error">{err}</div>}

   {tab==='playlist'&&<>
    <form className="hub-form-bar" onSubmit={e=>{e.preventDefault();void runCurate();}}>
     <input autoFocus aria-label="输入片单主题或观影心情" placeholder="一句话描述你想看的主题或心情，AI 自动从你的片库挑选…" value={prompt} onChange={e=>setPrompt(e.target.value)} style={{flex:1,minWidth:240}}/>
     <Button className="primary" type="submit" disabled={busy||prompt.trim().length<2}><Sparkles size={14}/>{busy?'策展思考中…':'生成片单'}</Button>
    </form>
    <div className="hub-chips">
     {PROMPTS.map(p=><button key={p} type="button" className={`hub-chip ${prompt===p?'is-active':''}`} onClick={()=>{setPrompt(p);void runCurate(p);}}>{p}</button>)}
    </div>
    {!result?<Empty title={busy?'AI 策展师正在翻阅你的片库…':'输入一句话灵感，一键生成专属片单'}>结合你的片库标签、分辨率、评分与观看记录智能挑选，并附上每部片的推荐理由。</Empty>:<div className="hub-modal">
     <div className="hub-toolbar">
      <div>
       <strong style={{fontSize:15}}>{result.playlist_name}</strong>
       {result.summary&&<p className="hub-row-sub" style={{whiteSpace:'normal'}}>{result.summary}</p>}
      </div>
      <Button className="primary" disabled={saving||!result.picks.length} onClick={async()=>{
       setSaving(true);
       try{
        const created=await mutateLive('POST','/api/playlists',{name:result.playlist_name}) as {id?:number};
        if(typeof created?.id==='number'){
         await mutateLive('POST',`/api/playlists/${created.id}/items`,{media_ids:result.picks.map(p=>p.id)});
         onCreatedPlaylist();
         notify(`已保存 AI 主题片单「${result.playlist_name}」（共 ${result.picks.length} 部）。`);
         onClose();
        }
       }catch(e){setErr(e instanceof Error?e.message:'保存片单失败');}
       finally{setSaving(false);}
      }}><ListPlus size={14}/>{saving?'保存中…':`保存为正式片单 (${result.picks.length} 部)`}</Button>
     </div>
     <div className="hub-list">
      {result.picks.map((p,i)=><div key={p.id} className="hub-row">
       <div className="hub-row-main">
        <div className="hub-row-head">
         <Badge>{i+1}</Badge>
         {p.res&&<Badge tone="green">{p.res}</Badge>}
         {p.rating!=null&&<Badge tone="amber">★ {p.rating}</Badge>}
         <strong className="hub-row-title">{p.title}</strong>
        </div>
        {p.reason&&<div className="hub-row-sub">💡 {p.reason}</div>}
       </div>
       <Button title="查看详情" onClick={()=>{onClose();onOpenDetail(p.id);}}><ArrowUpRight size={14}/></Button>
      </div>)}
     </div>
    </div>}
   </>}

   {tab==='report'&&<>
    <div className="hub-toolbar">
     <div className="actions">
      <Button className="primary" disabled={busy} onClick={()=>void runReport()}><Sparkles size={14}/>{busy?'撰写月报中…':'生成我的私人观影月报'}</Button>
      {report&&<>
       <Button onClick={()=>{void navigator.clipboard?.writeText(report).then(()=>notify('已复制观影月报到剪贴板')).catch(()=>{});}}><Copy size={14}/>复制全文</Button>
       <Button onClick={()=>{fireConfiguredWebhook('AVHub 私人观影月报',report,'viewing-report');notify('已发送到已配置的 Webhook 手机通道');}}><Send size={14}/>推送到手机</Button>
      </>}
     </div>
    </div>
    {!report?<Empty title={busy?'正在汇总你的观影足迹并撰写影评…':'点击上方按钮生成你的私人观影月报'}>自动结合你的藏片规模、累计观影时长、高频演员与近期看过影片，生成一份专属影迷报告。</Empty>:<div className="hub-report-paper">{report}</div>}
   </>}
  </div>
 </Modal>;
}
