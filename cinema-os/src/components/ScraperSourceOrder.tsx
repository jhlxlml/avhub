import {useEffect,useState} from 'react';
import {ChevronUp,ChevronDown} from 'lucide-react';
import {Button} from './ui';
import type {ProviderId,ScraperPreferences} from '../../engine/contracts.mjs';
const labels:Record<string,string>={javdb:'JavDB',javbus:'JavBus',avbase:'AVBase',mgstage:'MGStage',dmm:'DMM / FANZA'};

export function ScraperSourceOrder({preferences,busy,run}:{preferences:ScraperPreferences;busy:boolean;run:(input:Record<string,unknown>)=>Promise<boolean>}){
 const [order,setOrder]=useState(preferences.javPriority),[mode,setMode]=useState(preferences.mode),key=preferences.javPriority.join(',');
 useEffect(()=>{setOrder(preferences.javPriority);setMode(preferences.mode);},[key,preferences.mode]);
 const move=(id:ProviderId,delta:number)=>setOrder(previous=>{const next=[...previous],index=next.indexOf(id);[next[index],next[index+delta]]=[next[index+delta],next[index]];return next;});
 return <section className="panel" aria-label="自动来源配置"><h3>自动来源与优先级</h3><p>仅在选择“自动来源”时使用。FC2 编号只请求 FC2，明确 DMM 内容 ID 只请求 DMM；普通影视只请求 TMDB。</p><label>请求策略<select aria-label="自动来源策略" value={mode} disabled={busy} onChange={event=>setMode(event.target.value as ScraperPreferences['mode'])}><option value="first">首个来源返回候选后停止</option><option value="all">请求全部已启用来源，分别审阅候选</option></select></label><div className="stack">{[...order,...Object.keys(labels).filter(id=>!order.includes(id as ProviderId))].map(id=><div className="actions" key={id}><label className="checkbox-line"><input type="checkbox" aria-label={`自动来源 ${labels[id]}`} checked={order.includes(id as ProviderId)} disabled={busy} onChange={event=>setOrder(previous=>event.target.checked?[...previous,id as ProviderId]:previous.filter(value=>value!==id))}/>{labels[id]}</label><Button aria-label={`上移 ${labels[id]}`} disabled={busy||order.indexOf(id as ProviderId)<=0} onClick={()=>move(id as ProviderId,-1)}><ChevronUp size={16}/></Button><Button aria-label={`下移 ${labels[id]}`} disabled={busy||!order.includes(id as ProviderId)||order.indexOf(id as ProviderId)===order.length-1} onClick={()=>move(id as ProviderId,1)}><ChevronDown size={16}/></Button></div>)}</div><Button className="primary" disabled={busy||!order.length} onClick={()=>void run({op:'source-preferences',javPriority:order,mode})}>保存自动来源配置</Button></section>;
}
