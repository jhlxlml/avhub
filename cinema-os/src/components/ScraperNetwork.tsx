import {useEffect,useState} from 'react';
import {Badge,Button,Notice} from './ui';
import type {NetworkSettings,ProviderStatus} from '../../engine/contracts.mjs';

export function ScraperNetwork({settings,providers,busy,run}:{settings:NetworkSettings;providers:ProviderStatus[];busy:boolean;run:(input:Record<string,unknown>)=>Promise<boolean>}){
 const [mode,setMode]=useState(settings.mode),[proxy,setProxy]=useState(settings.proxy),[userAgent,setUserAgent]=useState(settings.userAgent??''),[provider,setProvider]=useState('tmdb'),[testing,setTesting]=useState(false),[result,setResult]=useState(''),[batchResults,setBatchResults]=useState<{id:string;label:string;status?:number;elapsedMs?:number;error?:string}[]>([]);
 useEffect(()=>{setMode(settings.mode);setProxy(settings.proxy);setUserAgent(settings.userAgent??'');setResult('');setBatchResults([]);},[settings.mode,settings.proxy,settings.userAgent]);
 const remoteProviders=providers.filter(item=>item.id!=='local');
 const testAll=async()=>{
  if(testing||busy)return;
  setTesting(true);setResult('');setBatchResults([]);
  try{
   const rows=await Promise.all(remoteProviders.map(async item=>{
    try{
     const value=await window.cinemaScraper!.command({op:'network-test',provider:item.id}) as {networkTest:{status:number;elapsedMs:number}};
     return {id:item.id,label:item.label,status:value.networkTest.status,elapsedMs:value.networkTest.elapsedMs};
    }catch(error){
     return {id:item.id,label:item.label,error:error instanceof Error?error.message:'连接失败'};
    }
   }));
   setBatchResults(rows);
  }finally{setTesting(false);}
 };
 return <section className="panel stack" aria-label="独立刮削网络设置"><h3>代理与连接检查</h3><label>连接方式<select aria-label="刮削网络模式" value={mode} disabled={busy||testing} onChange={event=>setMode(event.target.value as NetworkSettings['mode'])}><option value="direct">直连</option><option value="system">系统代理（Electron）</option><option value="custom">自定义代理（HTTP / SOCKS5）</option></select></label>{mode==='custom'&&<label>代理地址<input aria-label="刮削代理地址" value={proxy} disabled={busy||testing} placeholder="http://127.0.0.1:7890" maxLength={300} onChange={event=>setProxy(event.target.value)}/><small>支持 http:// 或 socks5:// 地址</small></label>}<label>自定义 User-Agent（可选）<input aria-label="自定义 User-Agent" value={userAgent} disabled={busy||testing} placeholder="留空使用默认 User-Agent" maxLength={400} onChange={event=>setUserAgent(event.target.value)}/></label><Button disabled={busy||testing} onClick={()=>void run({op:'network-settings',mode,proxy,userAgent})}>保存网络设置</Button><div className="actions"><select aria-label="检查连接来源" value={provider} disabled={testing||busy} onChange={event=>setProvider(event.target.value)}>{remoteProviders.map(item=><option value={item.id} key={item.id}>{item.label}</option>)}</select><Button disabled={busy||testing} onClick={()=>{setTesting(true);setResult('');setBatchResults([]);void window.cinemaScraper!.command({op:'network-test',provider}).then(value=>{const {networkTest}=value as {networkTest:{status:number;elapsedMs:number;mode:string}};setResult(`HTTP ${networkTest.status} · ${networkTest.elapsedMs} ms · ${networkTest.mode}`);}).catch(error=>setResult(error instanceof Error?error.message:'连接检查失败')).finally(()=>setTesting(false));}}>{testing?'正在检查…':'检查连接'}</Button><Button disabled={busy||testing} onClick={()=>void testAll()}>{testing?'检测中…':'检测全部来源'}</Button></div>{result&&<Notice>{result}</Notice>}{batchResults.length>0&&<div className="network-batch-grid">{batchResults.map(r=><div className="network-batch-row" key={r.id}><strong>{r.label}</strong>{r.error?<Badge tone="amber">{r.error.slice(0,22)}</Badge>:<Badge tone={r.status&&r.status<400?'green':''}>HTTP {r.status} · {r.elapsedMs}ms</Badge>}</div>)}</div>}</section>;
}
