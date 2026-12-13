import {useEffect,useRef,useState} from 'react';
import {FileUp} from 'lucide-react';
import {Badge,Button,Notice} from './ui';
import {mediaLabels,type MediaType} from '../types/catalog';
import {recognizeQuery,type BatchPreview,type QueryRecognition} from '../../engine/query.mjs';

export function ScraperSearchPanel({query,setQuery,provider,setProvider,mediaType,setMediaType,privacy,busy,run,onCreated,onImport,initialBatch=null,initialSearchKey,existingCompleteKeys}:{query:string;setQuery:(value:string)=>void;provider:string;setProvider:(value:string)=>void;mediaType:MediaType;setMediaType:(value:MediaType)=>void;privacy:boolean;busy:boolean;run:(input:Record<string,unknown>)=>Promise<boolean>;onCreated:()=>void;onImport:()=>void;initialBatch?:{queries:string[];mediaType:MediaType;provider?:string;key:number}|null;initialSearchKey?:number;existingCompleteKeys?:ReadonlySet<string>}){
 const [mode,setMode]=useState('single'),[recognition,setRecognition]=useState<QueryRecognition|null>(null),[text,setText]=useState(''),[preview,setPreview]=useState<BatchPreview|null>(null),[confirmed,setConfirmed]=useState(false),[previewing,setPreviewing]=useState(false),[error,setError]=useState(''),[skipExisting,setSkipExisting]=useState(true);
 const skipReset=useRef(false);
 useEffect(()=>{if(!initialSearchKey)return;setMode('single');},[initialSearchKey]);
 useEffect(()=>{
  if(!initialBatch)return;
  const nextProvider=initialBatch.provider??(initialBatch.mediaType==='jav'?'auto':'tmdb');
  skipReset.current=true;
  setMode('batch');
  setText(initialBatch.queries.join('\n'));
  setMediaType(initialBatch.mediaType);
  setProvider(nextProvider);
  setPreview(null);
  setConfirmed(false);
  if(initialBatch.queries.length&&window.cinemaScraper){
   let cancelled=false;
   setError('');setPreviewing(true);
   void window.cinemaScraper.command({op:'preview-batch',provider:nextProvider,mediaType:initialBatch.mediaType,queries:initialBatch.queries}).then(value=>{if(!cancelled)setPreview((value as {batch:BatchPreview}).batch);}).catch(err=>{if(!cancelled)setError(err instanceof Error?err.message:'无法预览批次');}).finally(()=>{if(!cancelled)setPreviewing(false);});
   return ()=>{cancelled=true;};
  }
 },[initialBatch?.key]);
 useEffect(()=>{let current=true;setRecognition(null);void window.cinemaScraper!.command({op:'identify',query,mediaType}).then(value=>{if(current)setRecognition((value as {recognition:QueryRecognition}).recognition);}).catch(error=>{if(current)setError(error instanceof Error?error.message:'无法识别查询');});return()=>{current=false;};},[query,mediaType]);
 useEffect(()=>{if(skipReset.current){skipReset.current=false;return;}setPreview(null);setConfirmed(false);setError('');},[text,provider,mediaType,skipExisting]);
 const rawQueries=text.split(/\r?\n/).filter(line=>line.trim());
 const normKey=(s:string)=>s.trim().toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]+/g,'');
 const queries=skipExisting&&existingCompleteKeys?.size?rawQueries.filter(line=>{const rec=recognizeQuery(line,mediaType);const k1=normKey(rec.normalizedNumber||rec.query||line);const k2=normKey(line);return !existingCompleteKeys.has(k1)&&!existingCompleteKeys.has(k2);}):rawQueries;
 const skippedExistingCount=rawQueries.length-queries.length;
 const hidden=privacy&&mediaType==='jav',working=busy||previewing;
 const detectedJav=mediaType!=='jav'&&query.trim()?recognizeQuery(query,'jav'):null;
 const cleanBatchText=(raw:string)=>{
  const lines=raw.split(/[\r\n,;\t]+/).map(s=>s.trim()).filter(Boolean).map(s=>{
   const base=s.includes('\\')||s.includes('/')?s.split(/[\\/]/).filter(Boolean).pop()||s:s;
   return base.replace(/\.(?:mp4|mkv|avi|wmv|mov|flv|ts|m4v|rmvb|webm)$/i,'').trim();
  }).filter(Boolean);
  const seen=new Set<string>();
  const dedup:string[]=[];
  for(const line of lines){
   const k=normKey(line);
   if(k&&!seen.has(k)){seen.add(k);dedup.push(line);}
  }
  const javHits=dedup.filter(l=>{const r=recognizeQuery(l,'jav');return r.kind==='jav-number'||r.kind==='fc2';}).length;
  if(dedup.length>0&&javHits>=Math.ceil(dedup.length*0.5)&&mediaType!=='jav'){
   setMediaType('jav');setProvider('auto');
  }
  return dedup.join('\n');
 };
 const create=()=>{void run(mode==='single'?{op:'search',provider,query,mediaType}:{op:'batch-search',provider,mediaType,queries,confirmed}).then(success=>{if(success)onCreated();});};
 return <div className="scraper-search-stage"><section className="panel scraper-search-card"><div className="tabs" role="group" aria-label="刮削检索模式"><Button disabled={working} aria-pressed={mode==='single'} onClick={()=>setMode('single')}>单条检索</Button><Button disabled={working} aria-pressed={mode==='batch'} onClick={()=>setMode('batch')}>批量检索</Button></div>{error&&<Notice tone="error">{error}</Notice>}
 <form className="scraper-search" onSubmit={event=>{event.preventDefault();create();}}><label>媒体类型<select aria-label="刮削媒体类型" value={mediaType} disabled={working} onChange={event=>{const type=event.target.value as MediaType;setMediaType(type);setProvider(type==='jav'?'auto':'tmdb');}}>{Object.entries(mediaLabels).filter(([type])=>type!=='other').map(([id,label])=><option value={id} key={id}>{label}</option>)}</select></label><label>来源<select aria-label="真实刮削来源" value={provider} disabled={working} onChange={event=>{const next=event.target.value;setProvider(next);if(next==='tmdb'&&mediaType==='jav')setMediaType('movie');else if(['javdb','javbus','avbase','airav','mgstage','fc2','dmm'].includes(next)&&mediaType!=='jav')setMediaType('jav');}}><option value="auto">自动 · 按来源优先级</option><option value="tmdb">TMDB · 官方 API</option><option value="javdb">JavDB · MDCz 页面适配</option><option value="javbus">JavBus · MDCz 页面适配</option><option value="avbase">AVBase · MDCz 结构化资料</option><option value="airav">AirAV · 中文标题与简介</option><option value="mgstage">MGStage · MDCz 页面适配</option><option value="fc2">FC2 · MDCz 编号直查</option><option value="dmm">DMM / FANZA · 官方 API</option></select></label>
 {mode==='single'?<><label className="grow">番号、片名或外部 ID<input aria-label="真实候选搜索" className={hidden?'private-input':''} maxLength={300} required disabled={working} value={query} onChange={event=>setQuery(event.target.value)} placeholder={mediaType==='jav'?'番号或 cid:内容ID':'片名或 tmdb:movie:ID / tmdb:tv:ID'}/></label><Button className="primary" type="submit" disabled={working||!query.trim()||!recognition||recognition.kind==='invalid'||(recognition.kind==='fc2'&&!['fc2','javdb','auto'].includes(provider))}>搜索来源</Button></>:<div className="scraper-batch-input"><label>每行一个检索请求<textarea aria-label="批量检索内容" className={hidden?'private-input':''} rows={7} maxLength={35000} disabled={working} value={text} onChange={event=>setText(event.target.value)} placeholder={mediaType==='jav'?'DEMO-00123\ncid:明确的内容ID':'片名\ntmdb:movie:11'}/></label><div className="scraper-batch-toolbar"><div className="scraper-batch-meta"><span>{queries.length} 行待检{skippedExistingCount>0?`（已跳过 ${skippedExistingCount} 项完整资料）`:''} · 最多预览 100 行，每批 ≤50 任务</span>{existingCompleteKeys&&existingCompleteKeys.size>0&&<label className="checkbox-line"><input type="checkbox" disabled={working} checked={skipExisting} onChange={e=>setSkipExisting(e.target.checked)}/>跳过已有完整资料</label>}</div><div className="actions"><Button disabled={working} type="button" onClick={async()=>{try{const clip=await navigator.clipboard.readText();if(!clip.trim()){setError('剪贴板为空');return;}setText(cleanBatchText(clip));}catch{setError('无法读取系统剪贴板，请直接 Ctrl+V 粘贴后点击「清洗去重」');}}}>从剪贴板粘贴</Button>{text.trim()&&<Button disabled={working} type="button" onClick={()=>setText(cleanBatchText(text))}>清洗去重</Button>}<Button className="primary" disabled={working||!queries.length} type="button" onClick={()=>{setError('');setPreviewing(true);void window.cinemaScraper!.command({op:'preview-batch',provider,mediaType,queries}).then(value=>setPreview((value as {batch:BatchPreview}).batch)).catch(error=>setError(error instanceof Error?error.message:'无法预览批次')).finally(()=>setPreviewing(false));}}>预览批次</Button></div></div></div>}
 </form>
 {mode==='single'&&query.trim()&&recognition&&<Notice tone={recognition.kind==='invalid'?'error':''}><span aria-label="查询识别结果">{recognition.kind!=='keyword'&&recognition.kind!=='invalid'&&<Badge>{hidden?'编号已隐藏':recognition.display}</Badge>}{recognition.part!==null&&<Badge>Part {recognition.part}</Badge>}{recognition.message}{recognition.kind==='fc2'&&!['fc2','javdb','auto'].includes(provider)&&<Button onClick={()=>setProvider('auto')}>切换为自动（FC2 → JavDB）</Button>}{detectedJav&&(detectedJav.kind==='jav-number'||detectedJav.kind==='fc2')&&<Button onClick={()=>{setMediaType('jav');setProvider('auto');setQuery(detectedJav.query);}}>检测到番号 {detectedJav.display}，切换为 JAV 搜索</Button>}</span></Notice>}
 {mode==='batch'&&preview&&<section aria-label="批量检索预览"><div className="actions"><Badge>有效 {preview.readyCount}</Badge><Badge>重复 {preview.duplicateCount}</Badge><Badge>跳过 {preview.blockedCount}</Badge><span>可用名额 {preview.availableSlots}</span></div><div className="table-wrap"><table><thead><tr><th>行</th><th>输入</th><th>检索请求</th><th>处理</th><th>说明</th></tr></thead><tbody>{preview.rows.map(row=><tr key={row.index}><td>{row.index}</td><td className={hidden?'redacted':''}>{row.input}</td><td className={hidden?'redacted':''}>{row.recognition.query}</td><td>{({ready:'创建任务',duplicate:'请求去重',blocked:'跳过'})[row.status]}</td><td>{row.reason}</td></tr>)}</tbody></table></div><label className="checkbox-line"><input aria-label="确认批量检索请求" type="checkbox" disabled={working} checked={confirmed} onChange={event=>setConfirmed(event.target.checked)}/>已核对有效请求，同意将它们发送到所选来源</label><Button className="primary" type="button" disabled={working||!confirmed||!preview.readyCount||preview.readyCount>preview.availableSlots} onClick={create}>创建批量任务（{preview.readyCount}）</Button></section>}</section>
 <div className="panel scraper-import-card"><div><h3>导入本地资料</h3><p>选择 NFO / JSON 元数据文件导入独立目录，不修改本地原文件。</p></div><Button onClick={onImport}><FileUp size={16}/>导入本地资料</Button></div></div>;
}
