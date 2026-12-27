import {useEffect,useState} from 'react';
import {ArrowUpRight,Bookmark,Check,MessageSquareText,Play,Search,X} from 'lucide-react';
import {Badge,Button,Empty,Modal} from './ui';
import {addLiveBookmark,formatClock,searchLiveSubtitles,type LiveSubtitleSearchHit} from '../services/LiveCatalog';

const RECENT_KEY='cinema-os-v2:sub-search-recent';

function readRecent():string[]{
 try{
  const raw=localStorage.getItem(RECENT_KEY);
  const arr=raw?JSON.parse(raw) as unknown:null;
  return Array.isArray(arr)?arr.filter((x):x is string=>typeof x==='string'&&Boolean(x.trim())).slice(0,6):[];
 }catch{return [];}
}

function saveRecent(term:string):string[]{
 const t=term.trim();
 if(t.length<2)return readRecent();
 const next=[t,...readRecent().filter(x=>x!==t)].slice(0,6);
 try{localStorage.setItem(RECENT_KEY,JSON.stringify(next));}catch{}
 return next;
}

function highlightTerm(text:string,q:string){
 const term=q.trim();
 if(!term)return text;
 const idx=text.toLowerCase().indexOf(term.toLowerCase());
 if(idx<0)return text;
 return <>
  {text.slice(0,idx)}
  <mark style={{background:'var(--accent)',color:'var(--accent-ink)',padding:'0 4px',borderRadius:4}}>{text.slice(idx,idx+term.length)}</mark>
  {text.slice(idx+term.length)}
 </>;
}

export function SubtitleSearchModal({
 privacy,
 onPlayAt,
 onOpenDetail,
 onNotify,
 onClose,
}:{
 privacy:boolean;
 onPlayAt:(mediaId:number,seconds:number)=>void;
 onOpenDetail:(mediaId:number)=>void;
 onNotify?:(msg:string)=>void;
 onClose:()=>void;
}){
 const [query,setQuery]=useState('');
 const [hits,setHits]=useState<LiveSubtitleSearchHit[]>([]);
 const [loading,setLoading]=useState(false);
 const [searched,setSearched]=useState(false);
 const [activeIdx,setActiveIdx]=useState(0);
 const [recent,setRecent]=useState<string[]>(readRecent);
 const [savedKeys,setSavedKeys]=useState<Record<string,boolean>>({});
 const [savingKey,setSavingKey]=useState('');

 useEffect(()=>{
  const q=query.trim();
  if(q.length<2){setHits([]);setLoading(false);setSearched(false);setActiveIdx(0);return;}
  const ctrl=new AbortController();
  const timer=window.setTimeout(()=>{
   setLoading(true);
   void searchLiveSubtitles(q,60,ctrl.signal).then(res=>{
    if(!ctrl.signal.aborted){setHits(res);setSearched(true);setActiveIdx(0);if(res.length)setRecent(saveRecent(q));}
   }).catch(()=>{
    if(!ctrl.signal.aborted){setHits([]);setSearched(true);setActiveIdx(0);}
   }).finally(()=>{
    if(!ctrl.signal.aborted)setLoading(false);
   });
  },200);
  return ()=>{window.clearTimeout(timer);ctrl.abort();};
 },[query]);

 const saveHitAsBookmark=async(hit:LiveSubtitleSearchHit,key:string)=>{
  if(savingKey||savedKeys[key])return;
  setSavingKey(key);
  try{
   const label=hit.text.replace(/\s+/g,' ').trim().slice(0,80)||`台词 ${formatClock(hit.start_sec)}`;
   await addLiveBookmark(hit.media_id,hit.start_sec,label,{tag:'台词'});
   setSavedKeys(prev=>({...prev,[key]:true}));
   onNotify?.(`已将「${hit.title}」${formatClock(hit.start_sec)} 台词存为精彩书签。`);
  }catch(err){
   onNotify?.(err instanceof Error?err.message:'保存台词书签失败');
  }finally{
   setSavingKey('');
  }
 };

 const clampedIdx=hits.length?Math.max(0,Math.min(activeIdx,hits.length-1)):0;

 return <Modal wide title="全库台词搜片 · 直跳对白秒数" onClose={onClose}>
  <div className="hub-modal">
   <div className="inline-search-box" style={{width:'100%',minHeight:40}}>
    <Search size={15}/>
    <input
     autoFocus
     aria-label="输入台词关键词"
     placeholder="输入任意一句中文/日文/英文台词，↑↓ 选择、Enter 空降播放…"
     value={query}
     onChange={e=>setQuery(e.target.value)}
     onKeyDown={e=>{
      if(!hits.length)return;
      if(e.key==='ArrowDown'){e.preventDefault();setActiveIdx(i=>(i+1)%hits.length);}
      else if(e.key==='ArrowUp'){e.preventDefault();setActiveIdx(i=>(i-1+hits.length)%hits.length);}
      else if(e.key==='Enter'){
       e.preventDefault();
       const picked=hits[clampedIdx];
       if(picked){onClose();onPlayAt(picked.media_id,picked.start_sec);}
      }
     }}
    />
    {query&&<button type="button" className="search-clear-btn" aria-label="清空台词搜索" onClick={()=>setQuery('')}><X size={13}/></button>}
   </div>
   {!query.trim()&&recent.length>0&&<div className="hub-chips" role="group" aria-label="最近台词搜索">
    <span className="muted-inline" style={{fontSize:12,alignSelf:'center'}}>最近搜索：</span>
    {recent.map(term=><button key={term} type="button" className="hub-chip" onClick={()=>setQuery(term)}>{term}</button>)}
    <button type="button" className="text-button" style={{fontSize:12}} onClick={()=>{try{localStorage.removeItem(RECENT_KEY);}catch{}setRecent([]);}}>清空</button>
   </div>}
   {loading?<div className="skeleton"/>:!searched?<Empty title="输入 2 个以上字符开始台词搜片">自动检索媒体库内全部外挂字幕与离线 AI 生成字幕，命中后可一键 MPV 空降该秒或存为精彩书签。</Empty>:!hits.length?<Empty title={`未找到包含「${query.trim()}」的台词`}>可以换个近义词，或先为影片生成离线 AI 字幕。</Empty>:<>
    <div className="hub-row-sub" style={{marginTop:0}}>共命中 <strong>{hits.length}</strong> 条台词 · 使用 ↑↓ 选择，Enter 直跳播放，或点击「存书签」永久收藏该句对白</div>
    <div className="hub-list" style={{maxHeight:430}}>
     {hits.map((hit,i)=>{
      const key=`${hit.media_id}-${hit.start_sec}-${i}`;
      const isSaved=Boolean(savedKeys[key]);
      const isActive=i===clampedIdx;
      return <div key={key} className="hub-row" style={isActive?{borderColor:'var(--accent)',background:'color-mix(in srgb, var(--accent) 8%, var(--surface))'}:undefined} onMouseEnter={()=>setActiveIdx(i)}>
       <div className="hub-row-main">
        <div className="hub-row-head" style={{marginBottom:4}}>
         <Badge tone="green"><MessageSquareText size={11}/> {formatClock(hit.start_sec)}</Badge>
         <strong className="hub-row-title">{privacy?'已隐藏影片':hit.title}</strong>
        </div>
        <div style={{fontSize:13.5,lineHeight:1.5,color:'var(--text)'}}>{highlightTerm(hit.text,query)}</div>
        <div className="hub-row-sub">{privacy?'已隐藏文件名':hit.filename}</div>
       </div>
       <div className="actions" style={{flexShrink:0}}>
        <Button className="primary" onClick={()=>{onClose();onPlayAt(hit.media_id,hit.start_sec);}}><Play size={13} fill="currentColor"/>空降播放</Button>
        <Button disabled={savingKey===key||isSaved} title="将此句台词与时间点存为精彩书签" onClick={()=>void saveHitAsBookmark(hit,key)}>
         {isSaved?<><Check size={13}/>已存</>:<><Bookmark size={13}/>存书签</>}
        </Button>
        <Button title="查看作品详情" onClick={()=>{onClose();onOpenDetail(hit.media_id);}}><ArrowUpRight size={14}/></Button>
       </div>
      </div>;
     })}
    </div>
   </>}
  </div>
 </Modal>;
}
