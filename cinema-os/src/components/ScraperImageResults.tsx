import {Button} from './ui';
import type {Task,RecordItem} from '../../engine/contracts.mjs';

export function ScraperImageResults({task,record,busy,run}:{task:Task;record?:RecordItem;busy:boolean;run:(input:Record<string,unknown>)=>Promise<boolean>}){
 if(!task.imageResults)return null;
 const results=task.imageResults,complete=results.filter(result=>result.state==='complete').length,failed=results.filter(result=>result.state==='failed').length;
 return <details className="detail-disclosure"><summary>图片结果 · 成功 {complete} · 失败 {failed} · 待处理 {results.length-complete-failed}</summary><ul className="scraper-image-results">{results.map((result,index)=>{
  const asset=record?.assets.find(asset=>asset.url===result.url&&(!task.imageAssetIds||task.imageAssetIds.includes(asset.id))),label=asset?.variant==='original'?'原始封面':asset?.variant==='thumbnail'?'来源缩略图':asset?.role==='cover'?'封面':asset?.role==='poster'?'海报':asset?.role==='actor'?'演员图片':asset?.role==='backdrop'?'背景图':'图片';
  return <li key={result.url}><div><span>{index+1}. {label} · {result.state==='complete'?'成功':result.state==='failed'?'失败':'待处理'}</span>{result.reason&&<p>{result.reason}</p>}</div>{result.state==='failed'&&asset&&['partial','failed'].includes(task.state)&&<Button disabled={busy||record?.revision!==task.recordRevision} aria-label={`重试第 ${index+1} 张图片`} onClick={()=>void run({op:'retry-image',taskId:task.id,assetId:asset.id})}>重试此项</Button>}</li>;
 })}</ul></details>;
}
