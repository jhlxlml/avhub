import {useEffect,useState} from 'react';
import {Download,Globe,KeyRound,Search} from 'lucide-react';
import {Badge,Button,Empty,Modal,Notice} from './ui';
import {downloadLiveOnlineSubtitle,searchLiveOnlineSubtitles,type LiveOnlineSubtitleCandidate} from '../services/LiveCatalog';

export function OnlineSubtitleModal({
 mediaId,
 defaultQuery,
 onAttached,
 onClose,
}:{
 mediaId:number;
 defaultQuery:string;
 onAttached:(path:string,name:string)=>Promise<void>;
 onClose:()=>void;
}){
 const [query,setQuery]=useState(defaultQuery);
 const [lang,setLang]=useState<'zh'|'ja'|'en'|'all'>('zh');
 const [apiKey,setApiKey]=useState(()=>{try{return localStorage.getItem('cinema-os-v2:opensubtitles-key')||'';}catch{return '';}});
 const [showKey,setShowKey]=useState(false);
 const [items,setItems]=useState<LiveOnlineSubtitleCandidate[]>([]);
 const [errors,setErrors]=useState<string[]>([]);
 const [searching,setSearching]=useState(false);
 const [searched,setSearched]=useState(false);
 const [downloadingId,setDownloadingId]=useState('');
 const [notice,setNotice]=useState('');

 const doSearch=async(qRaw?:string)=>{
  const q=(qRaw??query).trim();
  if(q.length<2)return;
  setSearching(true);setNotice('');setErrors([]);
  try{
   const res=await searchLiveOnlineSubtitles(mediaId,q,lang,apiKey.trim());
   setItems(res.items);
   setErrors(res.errors);
   setSearched(true);
  }catch(err){
   setErrors([err instanceof Error?err.message:'联网检索字幕失败']);
   setItems([]);
   setSearched(true);
  }finally{setSearching(false);}
 };

 useEffect(()=>{
  if(defaultQuery.trim().length>=2)void doSearch(defaultQuery);
 },[]);

 return <Modal wide title="在线字幕雷达 · 联网搜字幕一键挂载" onClose={onClose}>
  <div className="stack" style={{gap:12}}>
   <Notice>默认内置免 Key 公共字幕源（SubtitleCat），也可选填 OpenSubtitles API Key 扩大覆盖率；下载的字幕存入 AVHub 应用托管目录，绝不修改原视频文件夹。</Notice>
   <form style={{display:'flex',gap:8,flexWrap:'wrap'}} onSubmit={e=>{e.preventDefault();void doSearch();}}>
    <input autoFocus aria-label="字幕搜索片名或番号" value={query} onChange={e=>setQuery(e.target.value)} placeholder="输入片名、英文名或番号…" style={{flex:1,minWidth:220}}/>
    <select aria-label="目标字幕语言" value={lang} onChange={e=>setLang(e.target.value as 'zh'|'ja'|'en'|'all')}>
     <option value="zh">中文字幕</option>
     <option value="ja">日文字幕</option>
     <option value="en">英文字幕</option>
     <option value="all">全部语言</option>
    </select>
    <Button type="button" onClick={()=>setShowKey(v=>!v)}><KeyRound size={14}/>{apiKey.trim()?'已配 Key':'OpenSubtitles Key'}</Button>
    <Button className="primary" type="submit" disabled={searching||query.trim().length<2}><Search size={14}/>{searching?'检索中…':'联网搜字幕'}</Button>
   </form>
   {showKey&&<div style={{display:'flex',gap:8,alignItems:'center',padding:'8px 10px',borderRadius:10,background:'var(--surface-2,rgba(255,255,255,0.04))'}}>
    <span style={{fontSize:12.5,opacity:0.8,whiteSpace:'nowrap'}}>OpenSubtitles API Key（可选）</span>
    <input type="password" value={apiKey} onChange={e=>{setApiKey(e.target.value);try{localStorage.setItem('cinema-os-v2:opensubtitles-key',e.target.value);}catch{}}} placeholder="粘贴个人 API Key 以启用 OpenSubtitles 官方接口" style={{flex:1}}/>
   </div>}
   {notice&&<Notice tone={notice.includes('失败')?'error':'info'}>{notice}</Notice>}
   {errors.length>0&&!items.length&&<Notice tone="error">{errors.join('；')}</Notice>}
   {searching?<div className="skeleton"/>:!searched?<Empty title="输入片名或番号开始联网检索">命中后点击「下载并挂载」即可自动设为本片默认字幕。</Empty>:!items.length?<Empty title="未找到匹配的在线字幕">可尝试简化片名、改用英文原名或番号重试，也可以直接使用「AI 离线生成字幕」。</Empty>:<div className="stack" style={{gap:8,maxHeight:380,overflowY:'auto'}}>
    {items.map(it=><div key={it.id} style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,padding:'10px 12px',borderRadius:12,background:'var(--surface-2,rgba(255,255,255,0.04))'}}>
     <div style={{minWidth:0,flex:1}}>
      <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
       <Badge tone="green"><Globe size={11}/> {it.provider.toUpperCase()}</Badge>
       {it.language&&<Badge>{it.language}</Badge>}
       {it.downloads>0&&<span style={{fontSize:11.5,opacity:0.7}}>{it.downloads} 次下载</span>}
      </div>
      <div style={{fontSize:13,fontWeight:600,marginTop:4,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}} title={it.title}>{it.title}</div>
     </div>
     <Button className="primary" disabled={Boolean(downloadingId)} onClick={async()=>{
      setDownloadingId(it.id);setNotice('');
      try{
       const res=await downloadLiveOnlineSubtitle(mediaId,it.provider,it.download_ref,it.title,lang,apiKey.trim());
       const savedPath=String(res.path||'');
       const savedName=String(res.name||it.title);
       if(savedPath)await onAttached(savedPath,savedName);
       onClose();
      }catch(err){
       setNotice(err instanceof Error?err.message:'下载字幕失败');
      }finally{setDownloadingId('');}
     }}><Download size={14}/>{downloadingId===it.id?'下载挂载中…':'下载并挂载'}</Button>
    </div>)}
   </div>}
  </div>
 </Modal>;
}
