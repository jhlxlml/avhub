import {useEffect,useRef,useState,type ChangeEvent} from 'react';
import {FileUp,Files,ArrowLeft,Check,Trash2} from 'lucide-react';
import {Badge,Button,Notice,SectionTitle} from '../components/ui';
import {attachSnapshotImages,parseSnapshotMetadata,snapshotLimits} from '../services/snapshots';
import {Library} from './Library';
import {Detail} from './Detail';
import {mediaLabels,type Actor,type Media} from '../types/catalog';

export function Snapshots({privacy}:{privacy:boolean}){
 const [items,setItems]=useState<Media[]>([]),[staged,setStaged]=useState<Media[]|null>(null),[warnings,setWarnings]=useState<string[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[category,setCategory]=useState('all'),[query,setQuery]=useState(''),[detail,setDetail]=useState<string|null>(null),[person,setPerson]=useState<Actor|null>(null),[revision,setRevision]=useState(0);
 const picker=useRef<HTMLInputElement>(null),activeUrls=useRef<string[]>([]),stagedUrls=useRef<string[]>([]),scroll=useRef(0);
 useEffect(()=>()=>{[...activeUrls.current,...stagedUrls.current].forEach(url=>URL.revokeObjectURL(url));},[]);
 const choose=async(event:ChangeEvent<HTMLInputElement>)=>{
  const files=Array.from(event.currentTarget.files??[]);event.currentTarget.value='';
  if(!files.length)return;
  setBusy(true);setError('');setWarnings([]);setStaged(null);
  stagedUrls.current.forEach(url=>URL.revokeObjectURL(url));stagedUrls.current=[];
  await Promise.resolve().then(async()=>{
   if(files.length>snapshotLimits.files||files.reduce((sum,file)=>sum+file.size,0)>snapshotLimits.totalBytes)throw new Error('每次最多选择 100 个文件，合计不超过 64 MB。');
   const metadata=files.filter(file=>/\.(nfo|json)$/i.test(file.name)),images=files.filter(file=>/\.(png|jpe?g|webp)$/i.test(file.name));
   if(metadata.length+images.length!==files.length)throw new Error('仅支持 NFO、JSON、PNG、JPEG、WebP；不会读取视频、数据库或目录。');
   if(!metadata.length)throw new Error('请至少选择一个 NFO 或 JSON 元数据文件。');
   metadata.forEach(file=>{if(file.size>(/\.nfo$/i.test(file.name)?snapshotLimits.nfoBytes:snapshotLimits.metadataBytes))throw new Error(`${file.name}：NFO 最大 1 MB，JSON 最大 5 MB。`);});
   images.forEach(file=>{if(file.size>snapshotLimits.imageBytes)throw new Error(`${file.name}：单张图片最大 12 MB。`);});
   const parsed=(await Promise.all(metadata.map(file=>file.text().then(text=>parseSnapshotMetadata(file.name,text))))).flat();
   if(parsed.length>snapshotLimits.items)throw new Error('每批最多预览 500 条媒体。');
   const pictureFiles=await Promise.all(images.map(async file=>{
    const header=new Uint8Array(await file.slice(0,16).arrayBuffer());
    const png=[137,80,78,71,13,10,26,10].every((byte,i)=>header[i]===byte),jpeg=header[0]===255&&header[1]===216&&header[2]===255,webp=String.fromCharCode(...header.slice(0,4))==='RIFF'&&String.fromCharCode(...header.slice(8,12))==='WEBP';
    const mime=png?'image/png':jpeg?'image/jpeg':webp?'image/webp':null;
    if(!mime)throw new Error(`${file.name}：图片内容不是受支持的 PNG、JPEG 或 WebP。`);
    return {file,mime};
   }));
   const names=new Set<string>(),ambiguous=new Set<string>(),imageMap=new Map<string,string>();
   pictureFiles.forEach(({file,mime})=>{
    const name=file.name.toLowerCase();if(names.has(name)){ambiguous.add(name);return;}names.add(name);
    const url=URL.createObjectURL(new Blob([file],{type:mime}));stagedUrls.current.push(url);imageMap.set(name,url);
   });
   ambiguous.forEach(name=>imageMap.delete(name));
   const resolved=attachSnapshotImages(parsed,imageMap);
   setStaged(resolved.media);setWarnings([...Array.from(ambiguous,name=>`图片重名，未自动选择：${name}`),...resolved.warnings]);
  }).catch((cause:unknown)=>{stagedUrls.current.forEach(url=>URL.revokeObjectURL(url));stagedUrls.current=[];setError(cause instanceof Error?cause.message:'无法读取所选快照。');}).finally(()=>setBusy(false));
 };
 const current=items.find(item=>item.id===detail);
 const back=()=>{setPerson(null);setDetail(null);requestAnimationFrame(()=>{window.scrollTo(0,scroll.current);document.querySelector<HTMLButtonElement>(`[data-snapshot-list] [data-media-id="${CSS.escape(detail??'')}"] .card-title`)?.focus({preventScroll:true});});};
 return <>{(!current&&!person||staged)&&<div className="page-heading"><div><p>用你选择的资料检查真实排版与字段，不接触正式媒体库。</p></div><Button className={items.length||staged?'':'primary'} disabled={busy} onClick={()=>picker.current!.click()}><FileUp size={17}/>{busy?'正在读取…':items.length||staged?'重新选择文件':'选择快照文件'}</Button></div>}
 <input ref={picker} type="file" hidden multiple accept=".nfo,.json,.png,.jpg,.jpeg,.webp" aria-label="选择快照文件" onChange={event=>void choose(event)}/>
 <Notice>只读取明确选中的文件。图片须一起选择；外部图片网址不会加载。资料仅保留在当前预览内存中，原文件不会改写，也不会上传。</Notice>
 {error&&<Notice tone="error">{error} 当前已打开的快照保持不变。</Notice>}
 {busy&&<Notice>正在解析所选元数据和本地图片…</Notice>}
 {staged&&<section className="snapshot-review panel"><SectionTitle title={`准备预览 ${staged.length} 条资料`}><Badge>尚未加入预览</Badge></SectionTitle><p>{Object.entries(mediaLabels).map(([type,label])=>{const count=staged.filter(item=>item.mediaType===type).length;return count?`${label} ${count}`:'';}).filter(Boolean).join(' · ')}</p><div className="table-wrap"><table><thead><tr><th>作品</th><th>类型</th><th>图片</th><th>来源文件</th></tr></thead><tbody>{staged.slice(0,8).map(item=><tr key={item.id}><td>{privacy&&item.mediaType==='jav'?'隐私作品':item.title}</td><td>{mediaLabels[item.mediaType]}</td><td>{item.poster?'已选择封面':'未提供封面'}</td><td>{privacy&&item.mediaType==='jav'?'来源文件已隐藏':item.filename}</td></tr>)}</tbody></table></div>{staged.length>8&&<p>另有 {staged.length-8} 条，开始预览后分页浏览。</p>}{warnings.length>0&&<details><summary>{warnings.length} 项资料提示</summary>{warnings.map(message=><p key={message}>{message}</p>)}</details>}<div className="dialog-actions"><Button onClick={()=>{stagedUrls.current.forEach(url=>URL.revokeObjectURL(url));stagedUrls.current=[];setStaged(null);setWarnings([]);}}>取消本批</Button><Button className="primary" onClick={()=>{activeUrls.current.forEach(url=>URL.revokeObjectURL(url));activeUrls.current=stagedUrls.current;stagedUrls.current=[];setItems(staged);setStaged(null);setDetail(null);setPerson(null);setQuery('');setCategory('all');setRevision(value=>value+1);}}><Check size={16}/>开始只读预览</Button></div></section>}
 {!items.length&&!staged&&!busy&&<div className="snapshot-empty"><Files size={34}/><h2>把资料带进来，看看真实的样子。</h2><p>同时选择 NFO / JSON 与对应的封面、剧照、演员图片。<br/>每批最多 500 条媒体、100 个文件、合计 64 MB。</p><details><summary>支持的资料格式</summary><p>JSON 接受单条对象、数组，或 schemaVersion: 1 的 items 清单。mediaType 支持 movie / series / anime / documentary / jav / other；时长单位为分钟。NFO 支持 movie / tvshow / episodedetails。缺失字段显示为未提供，不推测真实评分或发行日期。</p></details></div>}
 {items.length>0&&!staged&&<><div className="snapshot-heading"><span>{items.length} 条用户快照 · 未连接视频</span><Button onClick={()=>{activeUrls.current.forEach(url=>URL.revokeObjectURL(url));activeUrls.current=[];setItems([]);setDetail(null);setPerson(null);setWarnings([]);}}><Trash2 size={15}/>清除预览</Button></div>{person?<><Button onClick={()=>setPerson(null)}><ArrowLeft size={16}/>返回快照详情</Button><div className="actor-profile panel">{person.portrait&&<img src={person.portrait} alt="用户选择的人物图片" className={privacy&&person.category==='jav'?'private-image':''}/>}<div className={privacy&&person.category==='jav'?'redacted':''}><h2>{person.name}</h2><p>{person.aliases.length?person.aliases.join(' / '):'未提供别名'}</p><p>{person.biography||'快照未提供人物简介。'}</p></div></div></>:current?<Detail showLocalHeader key={current.id} media={current} privacy={privacy} readOnly actions={{open:item=>setDetail(item.id),play:()=>{},favorite:()=>{},playlist:()=>{}}} back={back} onActor={setPerson} onBrowse={value=>{setDetail(null);setCategory('jav');setQuery(value);}} onScrape={()=>{}} onEdit={()=>{}} onEpisode={()=>{}}/>:null}<div data-snapshot-list hidden={Boolean(current)||Boolean(person)}><label className="search snapshot-search"><input aria-label="快照搜索" value={query} onChange={event=>setQuery(event.target.value)} placeholder="搜索快照标题、番号或演员"/></label><Library key={revision} readOnly items={items} category={category} query={query} privacy={privacy} actions={{open:item=>{scroll.current=window.scrollY;setDetail(item.id);window.scrollTo(0,0);},play:()=>{},favorite:()=>{},playlist:()=>{}}} onBatch={()=>{}} onCategory={setCategory} onQueryChange={setQuery}/></div></>}
 </>;
}
