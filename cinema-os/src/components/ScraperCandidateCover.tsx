import {useEffect,useState} from 'react';
import {Eye} from 'lucide-react';
import {Button,Notice} from './ui';
import type {Candidate} from '../../engine/contracts.mjs';

export function ScraperCandidateCover({candidate,taskId,disabled,privacy,onPending}:{candidate:Candidate;taskId:string;disabled:boolean;privacy:boolean;onPending:(delta:number)=>void}){
 const covers=candidate.assets.filter(asset=>asset.role==='cover'||asset.role==='poster'),[selected,setSelected]=useState(''),asset=covers.find(asset=>asset.id===selected)??covers[0],[data,setData]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{setData('');setError('');},[candidate.id,asset?.id]);
 if(!asset)return null;
 return <div>{covers.length>1&&<label>封面版本<select aria-label="候选封面版本" disabled={disabled||busy} value={asset.id} onChange={event=>setSelected(event.target.value)}>{covers.map(asset=><option key={asset.id} value={asset.id}>{asset.variant==='original'?'原始封面':asset.variant==='thumbnail'?'来源缩略图':asset.role==='cover'?'封面':'海报'}</option>)}</select></label>}{asset.variant==='thumbnail'&&<p>来源缩略图，适合快速预览。</p>}{data?<img className={`scraper-candidate-cover ${privacy?'redacted':''}`} src={data} alt="候选封面预览"/>:<Button disabled={disabled||busy} onClick={()=>{setBusy(true);onPending(1);setError('');void window.cinemaScraper!.command({op:'candidate-image',taskId,candidateId:candidate.id,assetId:asset.id}).then(value=>setData((value as {dataUrl:string}).dataUrl)).catch(error=>setError(error instanceof Error?error.message:'封面预览失败')).finally(()=>{setBusy(false);onPending(-1);});}}><Eye size={16}/>{busy?'正在缓存预览…':'预览候选封面'}</Button>}{error&&<Notice tone="error">{error}</Notice>}</div>;
}
