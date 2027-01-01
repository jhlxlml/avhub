import {useEffect,useState,type ReactNode} from 'react';
import {Check,Download,ExternalLink,FolderOpen,Package,Play,ShieldCheck,X} from 'lucide-react';
import {Badge,Button,Modal,Notice} from './ui';
import {cancelLiveUpdateDownload,downloadLiveUpdate,launchLiveUpdateInstaller,revealLiveUpdateDownload,subscribeLiveUpdateDownload,type LiveUpdateDownloadProgress} from '../services/LiveCatalog';

export type UpdateDownloadItem={format:string;filename:string;bytes:number;sha256?:string};
export type UpdateModalInfo={status:string;version:string;tag:string;publishedAt:string;notes:string;downloads:UpdateDownloadItem[]};

function formatBytes(bytes:number){
 if(bytes>=1024**3)return `${(bytes/1024**3).toFixed(2)} GB`;
 if(bytes>=1024**2)return `${(bytes/1024**2).toFixed(1)} MB`;
 if(bytes>=1024)return `${Math.max(1,Math.round(bytes/1024))} KB`;
 return `${bytes} B`;
}

function renderInlineMarkdown(text:string):ReactNode[]{
 const parts:ReactNode[]=[];
 const pattern=/(\*\*[^*]+\*\*|`[^`]+`)/g;
 let last=0,idx=0,match:RegExpExecArray|null;
 while((match=pattern.exec(text))!==null){
  if(match.index>last)parts.push(text.slice(last,match.index));
  const token=match[0];
  if(token.startsWith('**')&&token.endsWith('**'))parts.push(<strong key={`b-${idx++}`}>{token.slice(2,-2)}</strong>);
  else if(token.startsWith('`')&&token.endsWith('`'))parts.push(<code key={`c-${idx++}`}>{token.slice(1,-1)}</code>);
  last=match.index+token.length;
 }
 if(last<text.length)parts.push(text.slice(last));
 return parts;
}

function ReleaseNotesView({notes}:{notes:string}){
 const lines=notes.replace(/\r\n/g,'\n').split('\n');
 const blocks:ReactNode[]=[];
 let listItems:{indent:number;text:string}[]=[];
 const flushList=(key:string)=>{
  if(!listItems.length)return;
  blocks.push(<ul key={key} className="update-notes-list">{listItems.map((it,i)=><li key={i} className={it.indent>=2?'is-nested':undefined}>{renderInlineMarkdown(it.text)}</li>)}</ul>);
  listItems=[];
 };
 lines.forEach((raw,i)=>{
  const trimmed=raw.trim();
  if(!trimmed){flushList(`ul-${i}`);return;}
  if(/^###\s+/.test(trimmed)){flushList(`ul-${i}`);blocks.push(<h5 key={`h5-${i}`}>{renderInlineMarkdown(trimmed.replace(/^###\s+/,''))}</h5>);return;}
  if(/^##\s+/.test(trimmed)){flushList(`ul-${i}`);blocks.push(<h4 key={`h4-${i}`}>{renderInlineMarkdown(trimmed.replace(/^##\s+/,''))}</h4>);return;}
  if(/^#\s+/.test(trimmed)){flushList(`ul-${i}`);blocks.push(<h3 key={`h3-${i}`}>{renderInlineMarkdown(trimmed.replace(/^#\s+/,''))}</h3>);return;}
  const bullet=/^(\s*)[-*]\s+(.*)$/.exec(raw);
  if(bullet){listItems.push({indent:bullet[1].length,text:bullet[2].trim()});return;}
  flushList(`ul-${i}`);
  blocks.push(<p key={`p-${i}`}>{renderInlineMarkdown(trimmed)}</p>);
 });
 flushList('ul-end');
 return <div className="update-notes-box">{blocks}</div>;
}

export function UpdateModal({info,onClose,onOpenGitHub}:{info:UpdateModalInfo;onClose:()=>void;onOpenGitHub:()=>void}){
 const [progress,setProgress]=useState<Record<string,LiveUpdateDownloadProgress>>({});
 const [activeFile,setActiveFile]=useState<string>('');
 const [error,setError]=useState('');

 useEffect(()=>subscribeLiveUpdateDownload(ev=>{
  setProgress(prev=>({...prev,[ev.filename]:ev}));
  if(ev.status==='done'||ev.status==='cancelled'||ev.status==='error'){
   setActiveFile(cur=>cur===ev.filename?'':cur);
  }
 }),[]);

 const startDownload=async(item:UpdateDownloadItem)=>{
  if(activeFile)return;
  setError('');
  setActiveFile(item.filename);
  try{
   const res=await downloadLiveUpdate(info.tag,item.filename,item.sha256);
   if(res.cancelled)setActiveFile('');
  }catch(err){
   setActiveFile('');
   setError(err instanceof Error?err.message:'下载失败，请稍后重试或前往 GitHub 下载');
  }
 };

 return <Modal title={`发现新版本 AVHub ${info.version}`} wide onClose={onClose}>
  <div className="update-modal-body">
   <div className="update-modal-meta">
    <Badge tone="amber">{info.tag}</Badge>
    <Badge tone={info.status==='available'?'green':''}>{info.status==='available'?'正式安装包已就绪':'发布构建中'}</Badge>
    {info.publishedAt&&<span>发布于 {new Date(info.publishedAt).toLocaleDateString('zh-CN')}</span>}
   </div>
   {error&&<Notice tone="error">{error}</Notice>}
   {info.downloads.length>0&&<div className="update-downloads-list">
    {info.downloads.map(d=>{
     const st=progress[d.filename];
     const isDownloading=st?.status==='downloading'||st?.status==='verifying';
     const isDone=st?.status==='done'&&Boolean(st.path);
     const pct=st&&st.total>0?Math.min(100,Math.round((st.received/st.total)*100)):0;
     const hasInstaller=info.downloads.some(x=>x.format==='installer');
     const isRecommended=hasInstaller?d.format==='installer':d.format==='folder';
     const formatDesc=d.format==='installer'?'Windows 标准安装包（支持覆盖升级，自动创建快捷方式）':d.format==='folder'?'绿色免安装便携版（解压即用）':'单文件便携版（免解压）';
     return <div key={d.filename} className={`update-download-card ${isRecommended?'is-recommended':''}`}>
      <div className="update-download-main">
       <div className="update-download-info">
        <div className="update-download-name-row">
         <Package size={15}/>
         <strong title={d.filename}>{d.filename}</strong>
         {isRecommended&&<Badge tone="amber">推荐</Badge>}
        </div>
        <div className="update-download-sub">
         <span>{formatDesc}</span>
         <span>·</span>
         <span>{formatBytes(d.bytes)}</span>
         {isDone&&st.verified&&<span className="update-verified-tag"><ShieldCheck size={12}/>SHA-256 已校验</span>}
        </div>
       </div>
       <div className="update-download-actions">
        {isDownloading?<Button onClick={()=>void cancelLiveUpdateDownload().catch(()=>{})}><X size={14}/>取消</Button>:isDone&&st.path?<>
         {d.format==='installer'&&<Button className="primary" onClick={()=>void launchLiveUpdateInstaller(st.path!).catch(err=>setError(err instanceof Error?err.message:'无法启动安装程序'))}><Play size={14} fill="currentColor"/>退出并安装</Button>}
         <Button className={d.format==='installer'?undefined:'primary'} onClick={()=>void revealLiveUpdateDownload(st.path!).catch(err=>setError(err instanceof Error?err.message:'无法打开文件夹'))}><FolderOpen size={14}/>打开文件夹</Button>
        </>:<Button className={isRecommended?'primary':undefined} disabled={Boolean(activeFile)} onClick={()=>void startDownload(d)}><Download size={14}/>直接下载</Button>}
       </div>
      </div>
      {isDownloading&&<div className="update-download-progress">
       <progress max={100} value={st.status==='verifying'?100:pct} aria-label={`下载 ${d.filename}`}/>
       <div className="update-download-progress-meta">
        <span>{st.status==='verifying'?'正在校验 SHA-256 完整性…':`${pct}% · ${formatBytes(st.received)} / ${formatBytes(st.total||d.bytes)}`}</span>
        {st.status==='downloading'&&st.speedBps>0&&<span>{formatBytes(st.speedBps)}/s</span>}
       </div>
      </div>}
      {isDone&&st.path&&<div className="update-download-done"><Check size={13}/><span title={st.path}>已保存到：{st.path}</span></div>}
     </div>;
    })}
   </div>}
   {info.notes&&<ReleaseNotesView notes={info.notes}/>}
   <div className="update-modal-footer">
    <Button onClick={onOpenGitHub}><ExternalLink size={14}/>前往 GitHub 查看</Button>
    <Button onClick={onClose}>稍后再说</Button>
   </div>
  </div>
 </Modal>;
}
