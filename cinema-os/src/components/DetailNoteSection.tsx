import {useEffect,useRef,useState} from 'react';
import {Check,Copy,Pencil,Sparkles} from 'lucide-react';
import {Button,SectionTitle} from './ui';
import type {AiSubTranslatePrefs} from './AiSubtitleStudioModal';
import {curateLiveMedia,setLiveUserNote} from '../services/LiveCatalog';

export function DetailNoteSection({
 mediaId,
 initialNote,
 aiLlmReady,
 aiSubTrans,
 onCopy,
}:{
 mediaId:number;
 initialNote:string;
 aiLlmReady:boolean;
 aiSubTrans:AiSubTranslatePrefs;
 onCopy?:(text:string,label:string)=>void;
}){
 const [draft,setDraft]=useState(initialNote);
 const [saved,setSaved]=useState(initialNote);
 const [saving,setSaving]=useState(false);
 const [status,setStatus]=useState('');
 const [editing,setEditing]=useState(!initialNote.trim());
 const [aiBusy,setAiBusy]=useState(false);
 const inputRef=useRef<HTMLTextAreaElement>(null);

 useEffect(()=>{
  setDraft(initialNote);
  setSaved(initialNote);
  setStatus('');
  setEditing(!initialNote.trim());
  setAiBusy(false);
 },[mediaId,initialNote]);

 useEffect(()=>{
  const el=inputRef.current;
  if(!el||!editing)return;
  el.style.height='auto';
  el.style.height=`${Math.min(520,Math.max(136,el.scrollHeight))}px`;
 },[draft,editing]);

 const isDirty=draft!==saved;
 const showEditor=editing||!draft.trim()||isDirty;

 const saveNote=async()=>{
  if(saving||!isDirty)return;
  setSaving(true);
  setStatus('');
  try{
   await setLiveUserNote(mediaId,draft);
   setSaved(draft);
   setStatus('已保存');
   if(draft.trim())setEditing(false);
  }catch(err){
   setStatus(err instanceof Error?err.message:'保存失败');
  }finally{
   setSaving(false);
  }
 };

 const renderInlineBold=(text:string)=>text.split(/(\*\*[^*]+\*\*)/g).map((seg,i)=>seg.startsWith('**')&&seg.endsWith('**')&&seg.length>4?<strong key={i}>{seg.slice(2,-2)}</strong>:seg);
 const renderNoteBlocks=(text:string)=>text.split(/\n+/).map(l=>l.trim()).filter(Boolean).map((line,idx)=>{
  const headingMatch=line.match(/^(?:\*\*([^*\n]{1,36})\*\*|【([^】\n]{1,36})】|#{1,4}\s+(.{1,36}))$/);
  if(headingMatch){
   const headingText=(headingMatch[1]||headingMatch[2]||headingMatch[3]||'').trim();
   return <h4 key={idx} className="detail-note-heading">{headingText}</h4>;
  }
  const bulletMatch=line.match(/^(?:[-*•·]|\d+[.、)])\s+(.+)$/);
  if(bulletMatch)return <p key={idx} className="detail-note-bullet"><span className="detail-note-dot" aria-hidden="true"/><span>{renderInlineBold(bulletMatch[1])}</span></p>;
  return <p key={idx} className="detail-note-para">{renderInlineBold(line)}</p>;
 });

 return <section className="detail-note-section">
  <SectionTitle title="我的观影笔记">
   {status?<span className={`detail-note-status ${status.includes('失败')?'is-error':status==='已保存'?'is-saved':''}`}>{status==='已保存'&&<Check size={12}/>}{status}</span>:isDirty?<span className="detail-note-status is-dirty">未保存修改</span>:null}
  </SectionTitle>
  <div className={`detail-note-card ${showEditor?'is-editing':'is-reading'}`}>
   {showEditor?<textarea ref={inputRef} className="detail-note-input" aria-label="我的观影笔记" rows={4} maxLength={4000} placeholder="记录观后感、精彩片段备忘或来源备注（独立保存，重新刮削或重读 .nfo 不会覆盖，支持全局搜索）…" value={draft} onChange={e=>{setDraft(e.target.value);setStatus('');}} onKeyDown={e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();void saveNote();}}}/>:<div className="detail-note-prose" role="button" tabIndex={0} title="点击编辑观影笔记" onClick={()=>{if(!window.getSelection()?.toString()){setEditing(true);requestAnimationFrame(()=>inputRef.current?.focus());}}} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setEditing(true);requestAnimationFrame(()=>inputRef.current?.focus());}}}>{renderNoteBlocks(draft)}</div>}
   <div className="detail-note-footer">
    <span className="detail-note-hint">{draft.length>0?`${draft.length} / 4000 字${showEditor?' · Ctrl+Enter 保存':' · 点击正文可编辑'}`:'支持全局搜索与「仅有笔记」筛选'}</span>
    <div className="detail-note-actions">
     {aiLlmReady&&<Button type="button" className="detail-note-ai-btn" disabled={aiBusy||saving} onClick={async()=>{
      setAiBusy(true);setStatus('');
      try{
       const res=await curateLiveMedia(mediaId,'summarize_note',{llama_url:aiSubTrans.llamaUrl,llama_model:aiSubTrans.llamaModel,llama_api_key:aiSubTrans.llamaApiKey});
       if(typeof res.summary==='string'&&res.summary){
        const sum=res.summary;
        setDraft(prev=>prev.trim()?`${prev.trim()}\n\n【AI 看点摘要】\n${sum}`:sum);
        setEditing(true);
        setStatus('已生成摘要，点击保存即可写入');
       }
      }catch(err){setStatus(err instanceof Error?err.message:'AI 摘要生成失败');}
      finally{setAiBusy(false);}
     }}><Sparkles size={14}/>{aiBusy?'AI 提炼中…':'AI 生成看点摘要'}</Button>}
     {showEditor?<>
      {(isDirty||saved.trim())&&<Button disabled={saving} onClick={()=>{setDraft(saved);setStatus('');if(saved.trim())setEditing(false);}}>{isDirty?'取消修改':'收起编辑'}</Button>}
      <Button className="primary" disabled={saving||!isDirty} onClick={()=>void saveNote()}><Check size={14}/>{saving?'保存中…':'保存笔记'}</Button>
     </>:<>
      {onCopy&&<Button type="button" onClick={()=>onCopy(draft,'观影笔记')}><Copy size={14}/>复制</Button>}
      <Button type="button" onClick={()=>{setEditing(true);requestAnimationFrame(()=>inputRef.current?.focus());}}><Pencil size={14}/>编辑笔记</Button>
     </>}
    </div>
   </div>
  </div>
 </section>;
}
