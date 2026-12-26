import {useEffect,useState} from 'react';
import {ArrowUpRight,MessageSquareText,Play,Search,X} from 'lucide-react';
import {Badge,Button,Empty,Modal} from './ui';
import {formatClock,searchLiveSubtitles,type LiveSubtitleSearchHit} from '../services/LiveCatalog';

function highlightTerm(text:string,q:string){
 const term=q.trim();
 if(!term)return text;
 const idx=text.toLowerCase().indexOf(term.toLowerCase());
 if(idx<0)return text;
 return <>
  {text.slice(0,idx)}
  <mark style={{background:'var(--accent)',color:'var(--accent-ink)',padding:'0 3px',borderRadius:4}}>{text.slice(idx,idx+term.length)}</mark>
  {text.slice(idx+term.length)}
 </>;
}

export function SubtitleSearchModal({
 privacy,
 onPlayAt,
 onOpenDetail,
 onClose,
}:{
 privacy:boolean;
 onPlayAt:(mediaId:number,seconds:number)=>void;
 onOpenDetail:(mediaId:number)=>void;
 onClose:()=>void;
}){
 const [query,setQuery]=useState('');
 const [hits,setHits]=useState<LiveSubtitleSearchHit[]>([]);
 const [loading,setLoading]=useState(false);
 const [searched,setSearched]=useState(false);

 useEffect(()=>{
  const q=query.trim();
  if(q.length<2){setHits([]);setLoading(false);setSearched(false);return;}
  const ctrl=new AbortController();
  const timer=window.setTimeout(()=>{
   setLoading(true);
   void searchLiveSubtitles(q,60,ctrl.signal).then(res=>{
    if(!ctrl.signal.aborted){setHits(res);setSearched(true);}
   }).catch(()=>{
    if(!ctrl.signal.aborted){setHits([]);setSearched(true);}
   }).finally(()=>{
    if(!ctrl.signal.aborted)setLoading(false);
   });
  },200);
  return ()=>{window.clearTimeout(timer);ctrl.abort();};
 },[query]);

 return <Modal wide title="全库台词搜片 · 直跳对白秒数" onClose={onClose}>
  <div className="stack" style={{gap:12}}>
   <div className="inline-search-box" style={{width:'100%'}}>
    <Search size={15}/>
    <input autoFocus aria-label="输入台词关键词" placeholder="输入任意一句中文/日文/英文台词，跨全库检索外挂与 AI 字幕…" value={query} onChange={e=>setQuery(e.target.value)}/>
    {query&&<button type="button" className="search-clear-btn" aria-label="清空台词搜索" onClick={()=>setQuery('')}><X size={13}/></button>}
   </div>
   {loading?<div className="skeleton"/>:!searched?<Empty title="输入 2 个以上字符开始台词搜片">自动检索媒体库内全部外挂字幕与离线 AI 生成字幕，命中后可一键 MPV 空降到说这句台词的那一秒。</Empty>:!hits.length?<Empty title={`未找到包含「${query.trim()}」的台词`}>可以换个近义词，或先为影片生成离线 AI 字幕。</Empty>:<div className="stack" style={{gap:8,maxHeight:440,overflowY:'auto'}}>
    <div style={{fontSize:12.5,opacity:0.75}}>共命中 <strong>{hits.length}</strong> 条台词（点击直接空降该秒播放）</div>
    {hits.map((hit,i)=><div key={`${hit.media_id}-${hit.start_sec}-${i}`} style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,padding:'10px 12px',borderRadius:12,background:'var(--surface-2,rgba(255,255,255,0.04))'}}>
     <div style={{minWidth:0,flex:1}}>
      <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:4,flexWrap:'wrap'}}>
       <Badge tone="green"><MessageSquareText size={11}/> {formatClock(hit.start_sec)}</Badge>
       <strong style={{fontSize:13,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',maxWidth:360}}>{privacy?'已隐藏影片':hit.title}</strong>
      </div>
      <div style={{fontSize:13.5,lineHeight:1.5}}>{highlightTerm(hit.text,query)}</div>
      <div style={{fontSize:11.5,opacity:0.65,marginTop:3,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{privacy?'已隐藏文件名':hit.filename}</div>
     </div>
     <div className="actions" style={{flexShrink:0}}>
      <Button className="primary" onClick={()=>{onClose();onPlayAt(hit.media_id,hit.start_sec);}}><Play size={13} fill="currentColor"/>空降播放</Button>
      <Button title="查看作品详情" onClick={()=>{onClose();onOpenDetail(hit.media_id);}}><ArrowUpRight size={14}/></Button>
     </div>
    </div>)}
   </div>}
  </div>
 </Modal>;
}
