import {useState} from 'react';
import {usePreference} from '../hooks/usePreference';
import {Button,Modal,Notice,SectionTitle} from '../components/ui';

// UI simulations of existing desktop workflows; no filesystem or service bridge.
export function PreviewDesktopTools({group,count}:{group:string;count:number}){
 const [directory,setDirectory]=usePreference<string>('data-location-label','Preview:/Cinema-data');
 const [draft,setDraft]=useState(''),[confirm,setConfirm]=useState(false),[checked,setChecked]=useState(false),[report,setReport]=useState(''),[update,setUpdate]=useState('');
 return <>{group==='通用'&&<><SectionTitle title="数据位置与迁移演示"/><p>当前预览标签：{directory}</p><label>目标目录标签<input aria-label="数据目录标签" value={draft} maxLength={200} placeholder="Preview:/Cinema-new" onChange={event=>setDraft(event.target.value)}/></label><Button disabled={!draft.trim()||draft.trim()===directory} onClick={()=>{setChecked(false);setConfirm(true);}}>预览数据位置变更</Button><Notice>仅保存目录标签；不检查磁盘、不复制数据库，不启动迁移。</Notice></>}
 {group==='性能'&&<><SectionTitle title="预览诊断"/><Button onClick={()=>setReport(JSON.stringify({mode:'UI PREVIEW',catalogCount:count,renderLimit:48,viewport:{width:innerWidth,height:innerHeight,dpr:devicePixelRatio},reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches,backend:'not connected',videoEngine:'not started',capturedAt:new Date().toISOString()},null,2))}>采集当前 UI 诊断</Button>{report&&<pre aria-label="UI 诊断报告">{report}</pre>}<p>该报告仅含预览运行条件，不代表真实播放性能或正式服务诊断。</p></>}
 {group==='关于'&&<><Button onClick={()=>setUpdate('模拟检查完成：此独立 UI 没有更新服务器。未发送网络请求。')}>模拟检查更新</Button>{update&&<Notice>{update}</Notice>}</>}
 {confirm&&<Modal title="确认数据位置演示" onClose={()=>setConfirm(false)}><Notice>正式流程需要空目标、空间检查、迁移任务、重启及失败回退；此处仅演示确认与标签更新，原数据不变。</Notice><p>{directory} → {draft.trim()}</p><label className="checkbox-line"><input type="checkbox" checked={checked} onChange={event=>setChecked(event.target.checked)}/>确认仅改变预览标签</label><Button className="primary" disabled={!checked} onClick={()=>{setDirectory(draft.trim());setDraft('');setConfirm(false);}}>确认模拟迁移</Button></Modal>}
 </>;
}
