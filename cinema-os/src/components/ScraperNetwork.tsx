import {useEffect,useState} from 'react';
import {Badge,Button,Notice} from './ui';
import type {NetworkSettings,ProviderStatus} from '../../engine/contracts.mjs';

function describeStatus(id:string,status:number,authConfigured?:boolean):{label:string;tone:'green'|'amber'|''}{
 if(status>=200&&status<400)return {label:`正常 · ${status}`,tone:'green'};
 if((id==='tmdb'&&status===401)||(id==='dmm'&&status===400)){
  return authConfigured===false?{label:`已连通 · 待配凭证`,tone:'green'}:{label:`凭证无效 · ${status}`,tone:'amber'};
 }
 if(status===403)return {label:'需验证/受限 · 403',tone:'amber'};
 if(status===429)return {label:'请求限流 · 429',tone:'amber'};
 return {label:`HTTP ${status}`,tone:'amber'};
}

export function ScraperNetwork({settings,providers,busy,run}:{settings:NetworkSettings;providers:ProviderStatus[];busy:boolean;run:(input:Record<string,unknown>)=>Promise<boolean>}){
 const [mode,setMode]=useState(settings.mode),[proxy,setProxy]=useState(settings.proxy),[userAgent,setUserAgent]=useState(settings.userAgent??''),[provider,setProvider]=useState('tmdb'),[testing,setTesting]=useState(false),[result,setResult]=useState(''),[batchResults,setBatchResults]=useState<{id:string;label:string;status?:number;elapsedMs?:number;authConfigured?:boolean;error?:string}[]>([]);
 useEffect(()=>{setMode(settings.mode);setProxy(settings.proxy);setUserAgent(settings.userAgent??'');setResult('');setBatchResults([]);},[settings.mode,settings.proxy,settings.userAgent]);
 const remoteProviders=[...providers.filter(item=>item.id!=='local').map(item=>({id:item.id,label:item.label})),{id:'gfriends',label:'Gfriends（头像库）'}];
 const testAll=async()=>{
  if(testing||busy)return;
  setTesting(true);setResult('');setBatchResults([]);
  try{
   const rows=await Promise.all(remoteProviders.map(async item=>{
    try{
     const value=await window.cinemaScraper!.command({op:'network-test',provider:item.id}) as {networkTest:{status:number;elapsedMs:number;authConfigured?:boolean}};
     return {id:item.id,label:item.label,status:value.networkTest.status,elapsedMs:value.networkTest.elapsedMs,authConfigured:value.networkTest.authConfigured};
    }catch(error){
     return {id:item.id,label:item.label,error:error instanceof Error?error.message:'连接失败'};
    }
   }));
   setBatchResults(rows);
  }finally{setTesting(false);}
 };
 return <section className="panel stack" aria-label="独立刮削网络设置"><h3>代理与连接检查</h3><label>连接方式<select aria-label="刮削网络模式" value={mode} disabled={busy||testing} onChange={event=>setMode(event.target.value as NetworkSettings['mode'])}><option value="direct">直连</option><option value="system">系统代理（Electron）</option><option value="custom">自定义代理（HTTP / SOCKS5）</option></select></label>{mode==='custom'&&<label>代理地址<input aria-label="刮削代理地址" value={proxy} disabled={busy||testing} placeholder="http://127.0.0.1:7890" maxLength={300} onChange={event=>setProxy(event.target.value)}/><small>支持 http:// 或 socks5:// 地址</small></label>}<label>自定义 User-Agent（可选）<input aria-label="自定义 User-Agent" value={userAgent} disabled={busy||testing} placeholder="留空使用默认 User-Agent" maxLength={400} onChange={event=>setUserAgent(event.target.value)}/></label><div className="actions"><Button className="primary" disabled={busy||testing} onClick={()=>void run({op:'network-settings',mode,proxy,userAgent})}>保存网络设置</Button></div><div className="scraper-subblock"><div className="actions"><select aria-label="检查连接来源" value={provider} disabled={testing||busy} onChange={event=>setProvider(event.target.value)}>{remoteProviders.map(item=><option value={item.id} key={item.id}>{item.label}</option>)}</select><Button disabled={busy||testing} onClick={()=>{setTesting(true);setResult('');setBatchResults([]);void window.cinemaScraper!.command({op:'network-test',provider}).then(value=>{const {networkTest}=value as {networkTest:{status:number;elapsedMs:number;mode:string;authConfigured?:boolean}};const info=describeStatus(provider,networkTest.status,networkTest.authConfigured);setResult(`${info.label} · ${networkTest.elapsedMs} ms · ${networkTest.mode}`);}).catch(error=>setResult(error instanceof Error?error.message:'连接检查失败')).finally(()=>setTesting(false));}}>{testing?'正在检查…':'检查连接'}</Button><Button disabled={busy||testing} onClick={()=>void testAll()}>{testing?'检测中…':'检测全部来源'}</Button></div>{result&&<Notice>{result}</Notice>}{batchResults.length>0&&<div className="network-batch-grid">{batchResults.map(r=>{const info=typeof r.status==='number'?describeStatus(r.id,r.status,r.authConfigured):null;return <div className="network-batch-row" key={r.id} title={r.error||`${r.label}：${info?.label??''} (${r.elapsedMs??0}ms)`}><strong>{r.label}</strong>{r.error?<Badge tone="amber">{r.error.length>18?`${r.error.slice(0,18)}…`:r.error}</Badge>:<span className="network-batch-meta"><Badge tone={info?.tone??''}>{info?.label}</Badge><small>{r.elapsedMs}ms</small></span>}</div>;})}</div>}</div></section>;
}
