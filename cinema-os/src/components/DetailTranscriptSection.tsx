import {useEffect,useState} from 'react';
import {Copy} from 'lucide-react';
import {Badge,Button,SectionTitle} from './ui';
import {addLiveBookmark,formatClock,readLiveSubtitleContent,type LiveSubtitleEntry} from '../services/LiveCatalog';

export function DetailTranscriptSection({
 mediaId,
 externalSubs,
 activeSubtitlePath,
 onPlayAt,
 onCopy,
 onNotice,
}:{
 mediaId:number;
 externalSubs:readonly {name:string;path:string}[];
 activeSubtitlePath?:string|null;
 onPlayAt:(sec:number)=>void;
 onCopy?:(text:string,label:string)=>void;
 onNotice:(msg:string)=>void;
}){
 const [open,setOpen]=useState(false);
 const [path,setPath]=useState('');
 const [query,setQuery]=useState('');
 const [entries,setEntries]=useState<LiveSubtitleEntry[]>([]);
 const [loading,setLoading]=useState(false);

 useEffect(()=>{
  setOpen(false);setPath('');setQuery('');setEntries([]);
 },[mediaId]);

 useEffect(()=>{
  if(!open||!mediaId||!path)return;
  const ctrl=new AbortController();
  setLoading(true);
  void readLiveSubtitleContent(mediaId,path,ctrl.signal)
   .then(res=>{if(!ctrl.signal.aborted)setEntries(res.entries);})
   .catch(()=>{if(!ctrl.signal.aborted)setEntries([]);})
   .finally(()=>{if(!ctrl.signal.aborted)setLoading(false);});
  return ()=>ctrl.abort();
 },[open,mediaId,path]);

 if(!externalSubs.length)return null;

 const activeSub=path&&externalSubs.some(s=>s.path===path)
  ?path
  :(activeSubtitlePath&&externalSubs.some(s=>s.path===activeSubtitlePath)?activeSubtitlePath:externalSubs[0].path);
 const q=query.trim().toLowerCase();
 const matched=q?entries.filter(e=>e.text.toLowerCase().includes(q)||e.timecode.includes(q)):entries;

 return <section className="detail-note-section">
  <SectionTitle title="台词速览与空降">
   <Button onClick={()=>{if(!open&&!path)setPath(activeSub);setOpen(v=>!v);}}>{open?'收起台词列表':`展开台词速览 (${externalSubs.length} 轨)`}</Button>
  </SectionTitle>
  {open&&<div className="panel" style={{padding:'14px 16px'}}>
   <div style={{display:'flex',gap:'8px',alignItems:'center',flexWrap:'wrap',marginBottom:'10px'}}>
    <input style={{flex:'1 1 200px'}} aria-label="搜索本片台词" placeholder="搜索本片台词关键词，点击任意一句直接空降播放…" value={query} onChange={e=>setQuery(e.target.value)}/>
    {externalSubs.length>1&&<select aria-label="选择字幕轨" value={activeSub} onChange={e=>setPath(e.target.value)}>{externalSubs.map(s=><option key={s.path} value={s.path}>{s.name}</option>)}</select>}
    <Badge>{matched.length} / {entries.length} 条</Badge>
    {matched.length>0&&onCopy&&<Button style={{minHeight:30,padding:'3px 10px',fontSize:12}} onClick={()=>{const plain=matched.map(e=>e.text.replace(/\s+/g,' ').trim()).filter(Boolean).join('\n');onCopy(plain,`纯台词文本（${matched.length} 句）`);}}><Copy size={12}/>复制纯台词</Button>}
   </div>
   {loading?<p className="tab-context">正在读取字幕台词…</p>:!matched.length?<p className="tab-context">{entries.length?'未找到匹配该关键词的台词。':'该字幕文件暂无可解析台词。'}</p>:<div style={{maxHeight:'280px',overflowY:'auto',display:'flex',flexDirection:'column',gap:'4px'}}>
    {matched.slice(0,200).map(entry=><div key={entry.index} style={{display:'flex',alignItems:'flex-start',gap:'8px',padding:'6px 9px',borderRadius:'8px',background:'color-mix(in srgb, var(--bg) 38%, var(--surface))'}}>
     <button type="button" style={{display:'flex',alignItems:'flex-start',gap:'10px',textAlign:'left',padding:0,border:0,background:'transparent',color:'var(--text)',cursor:'pointer',fontSize:'13px',lineHeight:1.5,flex:'1 1 auto',minWidth:0}} title={`点击从 ${formatClock(entry.start_sec)} 起播`} onClick={()=>onPlayAt(entry.start_sec)}>
      <span style={{flex:'0 0 auto',fontVariantNumeric:'tabular-nums',color:'var(--accent)',fontWeight:600,fontSize:'12px',paddingTop:'2px'}}>{formatClock(entry.start_sec)}</span>
      <span style={{flex:'1 1 auto',whiteSpace:'pre-wrap',wordBreak:'break-word'}}>{entry.text}</span>
     </button>
     {onCopy&&<button type="button" className="text-button" style={{fontSize:'11.5px',flexShrink:0}} title="复制带时间戳台词引用" onClick={()=>onCopy(`[${formatClock(entry.start_sec)}] ${entry.text.replace(/\s+/g,' ').trim()}`,'台词金句')}>复制</button>}
     <button type="button" className="text-button" style={{fontSize:'11.5px',flexShrink:0}} title="将此句台词存为精彩书签" onClick={()=>{const lbl=entry.text.replace(/\s+/g,' ').trim().slice(0,80)||`台词 ${formatClock(entry.start_sec)}`;void addLiveBookmark(mediaId,entry.start_sec,lbl,{tag:'台词'}).then(()=>onNotice(`已将 ${formatClock(entry.start_sec)} 台词存为精彩书签。`)).catch(()=>{});}}>★ 书签</button>
    </div>)}
   </div>}
  </div>}
 </section>;
}
