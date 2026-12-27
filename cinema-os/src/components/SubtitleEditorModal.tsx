import {useEffect,useMemo,useRef,useState} from 'react';
import {Clock,Play,Replace,RotateCcw,Save,Search,Sparkles,Trash2,Undo2} from 'lucide-react';
import {Badge,Button,Modal,Notice} from './ui';
import {formatClock,readLiveSubtitleContent,saveLiveSubtitleEdit,type LiveSubtitleEntry} from '../services/LiveCatalog';
import {convertTradToSimp} from '../lib/tradToSimp';

export function SubtitleEditorModal({
 mediaId,
 subtitleName,
 subtitlePath,
 onJumpPlay,
 onSaved,
 onClose,
}:{
 mediaId:number;
 subtitleName:string;
 subtitlePath:string;
 onJumpPlay?:(seconds:number)=>void;
 onSaved:(savedPath:string,savedName:string,count:number)=>void;
 onClose:()=>void;
}){
 const [loading,setLoading]=useState(true);
 const [saving,setSaving]=useState(false);
 const [err,setErr]=useState('');
 const [isAttached,setIsAttached]=useState(false);
 const [entries,setEntries]=useState<LiveSubtitleEntry[]>([]);
 const [dirty,setDirty]=useState(false);
 const [query,setQuery]=useState('');
 const [replaceText,setReplaceText]=useState('');
 const [showReplace,setShowReplace]=useState(false);
 const [customShiftSec,setCustomShiftSec]=useState('');
 const [cleanNotice,setCleanNotice]=useState('');
 const [offsetMs,setOffsetMs]=useState(0);
 const [editingIdx,setEditingIdx]=useState<number|null>(null);
 const [selectedIds,setSelectedIds]=useState<Set<number>>(()=>new Set());
 const [undoEntries,setUndoEntries]=useState<LiveSubtitleEntry[]|null>(null);
 const lastCheckedIdx=useRef<number|null>(null);

 useEffect(()=>{
  const ctrl=new AbortController();
  setLoading(true);setErr('');
  void readLiveSubtitleContent(mediaId,subtitlePath,ctrl.signal).then(res=>{
   if(ctrl.signal.aborted)return;
   setEntries(res.entries);
   setIsAttached(res.is_attached);
   setDirty(false);
   setOffsetMs(0);
   setSelectedIds(new Set());
   setUndoEntries(null);
  }).catch(e=>{
   if(!ctrl.signal.aborted)setErr(e instanceof Error?e.message:'读取字幕内容失败');
  }).finally(()=>{
   if(!ctrl.signal.aborted)setLoading(false);
  });
  return ()=>ctrl.abort();
 },[mediaId,subtitlePath]);

 const filtered=useMemo(()=>{
  const q=query.trim().toLowerCase();
  if(!q)return entries;
  return entries.filter(e=>e.text.toLowerCase().includes(q)||e.timecode.includes(q)||String(e.index)===q);
 },[entries,query]);

 const visible=filtered.slice(0,500);

 const updateText=(index:number,nextText:string)=>{
  setEntries(prev=>prev.map(e=>e.index===index?{...e,text:nextText}:e));
  setDirty(true);
 };

 const toggleSelect=(index:number,shiftKey:boolean)=>{
  setSelectedIds(prev=>{
   const next=new Set(prev);
   if(shiftKey&&lastCheckedIdx.current!==null){
    const a=visible.findIndex(e=>e.index===lastCheckedIdx.current);
    const b=visible.findIndex(e=>e.index===index);
    if(a>=0&&b>=0){
     const [lo,hi]=a<b?[a,b]:[b,a];
     const add=!prev.has(index);
     for(let i=lo;i<=hi;i++){
      if(add)next.add(visible[i].index);
      else next.delete(visible[i].index);
     }
     lastCheckedIdx.current=index;
     return next;
    }
   }
   if(next.has(index))next.delete(index);
   else next.add(index);
   lastCheckedIdx.current=index;
   return next;
  });
 };

 const deleteIndices=(targets:Set<number>)=>{
  if(!targets.size)return;
  setUndoEntries(entries);
  setEntries(prev=>prev.filter(e=>!targets.has(e.index)));
  setSelectedIds(prev=>{
   const next=new Set(prev);
   targets.forEach(id=>next.delete(id));
   return next;
  });
  if(editingIdx!==null&&targets.has(editingIdx))setEditingIdx(null);
  setDirty(true);
 };

 const allVisibleSelected=visible.length>0&&visible.every(e=>selectedIds.has(e.index));
 const toggleSelectAllVisible=()=>{
  setSelectedIds(prev=>{
   const next=new Set(prev);
   if(allVisibleSelected)visible.forEach(e=>next.delete(e.index));
   else visible.forEach(e=>next.add(e.index));
   return next;
  });
 };

 const handleSave=async()=>{
  setSaving(true);setErr('');
  try{
   const res=await saveLiveSubtitleEdit(mediaId,subtitlePath,entries.map(e=>({timecode:e.timecode,text:e.text})),offsetMs,true);
   setDirty(false);
   setOffsetMs(0);
   onSaved(String(res.path||subtitlePath),String(res.name||subtitleName),Number(res.count||entries.length));
   onClose();
  }catch(e){
   setErr(e instanceof Error?e.message:'保存字幕修改失败');
  }finally{
   setSaving(false);
  }
 };

 const handleCleanNoise=()=>{
  const cleaned:LiveSubtitleEntry[]=[];
  let removed=0;
  let lastNorm='';
  let repeatRun=0;
  for(const e of entries){
   const txt=e.text.trim();
   const norm=txt.replace(/[\s\p{P}\p{S}]+/gu,'').toLowerCase();
   if(!txt||!norm){removed++;continue;}
   if(norm===lastNorm){
    repeatRun++;
    if(repeatRun>=2){removed++;continue;}
   }else{
    lastNorm=norm;
    repeatRun=0;
   }
   cleaned.push(e);
  }
  if(removed===0){setCleanNotice('未发现空白行或异常连续重复行。');return;}
  setUndoEntries(entries);
  setEntries(cleaned);
  setDirty(true);
  setCleanNotice(`已一键清理 ${removed} 条空白或异常重复行（可点击「撤销」恢复）。`);
 };

 const handleConvertTradToSimp=()=>{
  let changedLines=0,changedChars=0;
  const next=entries.map(e=>{
   const res=convertTradToSimp(e.text);
   if(res.changed>0){changedLines++;changedChars+=res.changed;return {...e,text:res.text};}
   return e;
  });
  if(changedChars===0){setCleanNotice('当前字幕未检测到可转换的繁体中文字符。');return;}
  setUndoEntries(entries);
  setEntries(next);
  setDirty(true);
  setCleanNotice(`已离线将 ${changedLines} 条字幕中的 ${changedChars} 个繁体字转为简体（可点击「撤销」恢复）。`);
 };

 const handleReplaceAll=()=>{
  const find=query.trim();
  if(!find)return;
  let changed=0;
  const next=entries.map(e=>{
   if(!e.text.includes(find))return e;
   changed++;
   return {...e,text:e.text.split(find).join(replaceText)};
  });
  if(changed===0){setCleanNotice(`未找到包含「${find}」的字幕行。`);return;}
  setUndoEntries(entries);
  setEntries(next);
  setDirty(true);
  setCleanNotice(`已将 ${changed} 条字幕中的「${find}」替换为「${replaceText}」。`);
 };

 const hasChanges=dirty||offsetMs!==0;

 return <Modal wide title={`字幕预览与微调 · ${subtitleName}`} onClose={onClose}>
  <div className="sub-editor">
   <div className="sub-editor-toolbar">
    <div className="sub-editor-search">
     <Search size={14}/>
     <input value={query} onChange={e=>setQuery(e.target.value)} placeholder="搜索台词、人名或时间点…" aria-label="搜索字幕内容"/>
     {query&&<button type="button" className="text-button" onClick={()=>setQuery('')}>清空</button>}
     <button type="button" className="ai-sub-mini-pill" title="展开全文查找替换" onClick={()=>setShowReplace(v=>!v)}><Replace size={12}/>替换</button>
    </div>
    <div className="sub-editor-offset">
     <Clock size={14}/>
     <span>时间轴平移</span>
     <div className="sub-editor-offset-btns">
      {([-1000,-500,-100,100,500,1000] as const).map(d=><button key={d} type="button" className="ai-sub-mini-pill" onClick={()=>setOffsetMs(v=>Math.max(-600000,Math.min(600000,v+d)))}>{d>0?`+${d/1000}s`:`${d/1000}s`}</button>)}
      <form style={{display:'inline-flex',alignItems:'center',gap:4}} onSubmit={e=>{e.preventDefault();const sec=Number(customShiftSec.trim());if(Number.isFinite(sec)&&sec!==0){setOffsetMs(v=>Math.max(-600000,Math.min(600000,Math.round(v+sec*1000))));setCustomShiftSec('');}}}>
       <input aria-label="自定义偏移秒数" value={customShiftSec} onChange={e=>setCustomShiftSec(e.target.value)} placeholder="±秒" style={{width:52,padding:'2px 6px',fontSize:12,borderRadius:6}}/>
      </form>
      {offsetMs!==0&&<button type="button" className="ai-sub-mini-pill is-active" title="复位偏移" onClick={()=>setOffsetMs(0)}><RotateCcw size={12}/> {offsetMs>0?`+${offsetMs}ms`:`${offsetMs}ms`}</button>}
     </div>
    </div>
   </div>
   {showReplace&&<div style={{display:'flex',alignItems:'center',gap:8,padding:'6px 10px',borderRadius:10,background:'var(--surface-2,rgba(255,255,255,0.04))',marginBottom:8,flexWrap:'wrap'}}>
    <span style={{fontSize:12.5,opacity:0.8}}>将「{query.trim()||'上方搜索词'}」替换为</span>
    <input aria-label="替换为文本" value={replaceText} onChange={e=>setReplaceText(e.target.value)} placeholder="输入修正后的译文或人名…" style={{flex:1,minWidth:160,padding:'5px 10px',fontSize:12.5}}/>
    <Button className="primary" disabled={!query.trim()} onClick={handleReplaceAll}>全部替换</Button>
   </div>}
   {cleanNotice&&<Notice tone="info">{cleanNotice}</Notice>}

   <div className="sub-editor-meta">
    <div className="sub-editor-select-bar">
     {visible.length>0&&<label className="sub-editor-checkall">
      <input type="checkbox" checked={allVisibleSelected} onChange={toggleSelectAllVisible}/>
      <span>全选当前 ({visible.length})</span>
     </label>}
     <span>共 <strong>{entries.length}</strong> 条字幕{query?` · 匹配 ${filtered.length} 条`:''}{filtered.length>visible.length?`（显示前 ${visible.length} 条）`:''}</span>
     <Button className="sub-editor-del-btn" title="清除空白行、纯符号行与连续 3 条以上重复幻觉行" onClick={handleCleanNoise}><Sparkles size={13}/>智能净化</Button>
     <Button className="sub-editor-del-btn" title="纯本地离线将繁体中文字幕一键转为简体（零网络、毫秒级完成）" onClick={handleConvertTradToSimp}>繁 → 简</Button>
     {selectedIds.size>0&&<>
      <Button className="danger sub-editor-del-btn" onClick={()=>deleteIndices(selectedIds)}><Trash2 size={13}/>删除所选 ({selectedIds.size})</Button>
      <button type="button" className="text-button" onClick={()=>setSelectedIds(new Set())}>取消选择</button>
     </>}
     {undoEntries&&<Button className="sub-editor-del-btn" onClick={()=>{setEntries(undoEntries);setUndoEntries(null);setCleanNotice('');}}><Undo2 size={13}/>撤销更改</Button>}
    </div>
    <span>{isAttached&&subtitlePath.toLowerCase().endsWith('.srt')?'保存将更新此私有字幕':'保存将生成私有修订版 .edited.srt，不改动原目录'}</span>
   </div>

   {err&&<Notice tone="error">{err}</Notice>}

   {loading?<div className="sub-editor-empty">正在解析字幕条目…</div>
    :!visible.length?<div className="sub-editor-empty">{query?'未找到匹配该关键词的字幕':'当前字幕文件为空或格式暂无法解析'}</div>
    :<div className="sub-editor-list" role="list">
     {visible.map(ent=>{
      const shiftedStart=Math.max(0,ent.start_sec+offsetMs/1000);
      const isEd=editingIdx===ent.index;
      const isSel=selectedIds.has(ent.index);
      return <div key={ent.index} className={`sub-editor-row ${isEd?'is-editing':''} ${isSel?'is-selected':''}`} role="listitem">
       <label className="sub-editor-checkcol" onClick={e=>e.stopPropagation()}>
        <input type="checkbox" aria-label={`选择第 ${ent.index} 条字幕`} checked={isSel} onChange={e=>toggleSelect(ent.index,(e.nativeEvent as MouseEvent).shiftKey===true)}/>
       </label>
       <div className="sub-editor-timecol">
        <span className="sub-editor-idx">#{ent.index}</span>
        {onJumpPlay?<button type="button" className="sub-editor-jump" title={`从 ${formatClock(shiftedStart)} 起播`} onClick={()=>onJumpPlay(shiftedStart)}><Play size={11} fill="currentColor"/><span>{formatClock(shiftedStart)}</span></button>
         :<span className="sub-editor-clock">{formatClock(shiftedStart)}</span>}
       </div>
       <div className="sub-editor-textcol">
        {isEd?<textarea rows={Math.max(2,ent.text.split('\n').length)} value={ent.text} autoFocus onChange={e=>updateText(ent.index,e.target.value)} onBlur={()=>setEditingIdx(null)}/>
         :<button type="button" className="sub-editor-textbtn" title="点击直接编辑台词" onClick={()=>setEditingIdx(ent.index)}>{ent.text}</button>}
       </div>
       <button type="button" className="sub-editor-row-del" title="删除此条字幕" aria-label={`删除第 ${ent.index} 条字幕`} onClick={()=>deleteIndices(new Set([ent.index]))}><Trash2 size={14}/></button>
      </div>;
     })}
    </div>}

   <footer className="ai-sub-footer">
    <span className="ai-sub-summary">点击任意台词即可就地修正错别字；点击左侧时间点可直接跳转 MPV 核对画面。</span>
    <div className="actions">
     {hasChanges&&<Badge tone="amber">有未保存修改</Badge>}
     <Button onClick={onClose}>关闭</Button>
     <Button className="primary" disabled={saving||loading||!entries.length||!hasChanges} onClick={()=>void handleSave()}>
      {saving?'保存中…':<><Save size={14}/>保存并设为默认</>}
     </Button>
    </div>
   </footer>
  </div>
 </Modal>;
}
