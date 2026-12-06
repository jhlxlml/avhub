import {useMemo,useState} from 'react';
import {ArrowLeft,Search,UserRound,X} from 'lucide-react';
import {Badge,Button,Empty,Modal,Notice,SectionTitle} from './ui';
import {FloatingPagination} from './FloatingPagination';
import {CachedImage} from './ScraperCachedImage';
import type {RecordItem,Json} from '../../engine/contracts.mjs';

export function ScraperActors({records,privacy,run,onOpen}:{records:RecordItem[];privacy:boolean;run:(input:Record<string,unknown>)=>Promise<boolean>;onOpen:(record:RecordItem)=>void}){
 const [query,setQuery]=useState(''),[page,setPage]=useState(1),[selected,setSelected]=useState(''),[editing,setEditing]=useState<{record:RecordItem;index:number;aliases:string}|null>(null),[error,setError]=useState('');
 const people=useMemo(()=>{
  const entries=records.flatMap(record=>Array.isArray(record.fields.cast)?record.fields.cast.flatMap((actor,index)=>actor&&typeof actor==='object'&&!Array.isArray(actor)&&typeof actor.name==='string'?[{record,index,actor,name:actor.name}]:[]):[]);
  const groups=new Map<string,typeof entries>();entries.forEach(entry=>{const namespace=entry.record.fieldSources.cast,id=entry.actor.externalId,key=typeof id==='string'&&id&&['tmdb','dmm'].includes(namespace)?`${namespace}:${id}`:`${entry.record.id}:${entry.index}`;groups.set(key,[...(groups.get(key)??[]),entry]);});
  return [...groups].map(([key,refs])=>{
   const portraitRef=refs.find(r=>typeof r.actor.portrait==='string'&&r.actor.portrait&&r.record.assets.some(a=>a.role==='actor'&&a.url===r.actor.portrait));
   const portraitAsset=portraitRef?portraitRef.record.assets.find(a=>a.role==='actor'&&a.url===portraitRef.actor.portrait):undefined;
   const sources=Array.from(new Set(refs.map(r=>String(r.record.fieldSources.cast||'')).filter(Boolean)));
   return {key,refs,name:refs[0].name,aliases:Array.from(new Set(refs.flatMap(ref=>Array.isArray(ref.actor.aliases)?ref.actor.aliases.filter((value):value is string=>typeof value==='string'):[]))),works:new Set(refs.map(ref=>ref.record.id)).size,portraitRef,portraitAsset,sources};
  }).sort((a,b)=>b.works-a.works||a.name.localeCompare(b.name,'zh-CN'));
 },[records]);
 const filtered=people.filter(person=>[person.name,...person.aliases].some(name=>name.toLowerCase().includes(query.toLowerCase()))),person=people.find(person=>person.key===selected);
 const initialOf=(name:string)=>name.trim().slice(0,1).toUpperCase();
 return <div className="actors-stage">
  <div className="library-toolbar">
   <div className="search">
    <Search size={15}/>
    <input aria-label="独立演员搜索" placeholder="搜索演员姓名或来源别名" value={query} onChange={event=>{setQuery(event.target.value);setPage(1);}}/>
    {query&&<button type="button" className="search-clear-btn" aria-label="清空演员搜索" onClick={()=>{setQuery('');setPage(1);}}><X size={12}/></button>}
   </div>
   <span className="muted-inline">共 {filtered.length} 位演员</span>
   {person&&<Button onClick={()=>setSelected('')}><ArrowLeft size={15}/>返回演员列表</Button>}
  </div>
  {person?<div className="actor-detail-stage">
   <section className="actor-profile actor-profile-hero panel">
    <div className="actor-portrait-frame">
     {person.portraitRef&&person.portraitAsset?<CachedImage className={privacy?'private-image':''} record={person.portraitRef.record} assetId={person.portraitAsset.id}/>:<span className="actor-placeholder actor-initial is-large">{privacy?<UserRound size={36}/>:(initialOf(person.name)||<UserRound size={36}/>)}</span>}
    </div>
    <div className="actor-profile-body">
     <div className="actor-profile-head">
      <h2>{privacy?'隐私演员':person.name}</h2>
      <div className="actor-stats-row">
       <Badge>{person.works} 份作品资料</Badge>
       {person.sources.map(src=><Badge key={src}>{src.toUpperCase()}</Badge>)}
      </div>
     </div>
     <div className="actor-alias-section">
      <div className="tag-row">
       <span className="actor-alias-label">来源别名</span>
       {person.aliases.length?person.aliases.map(alias=><Badge key={alias}>{privacy?'别名已隐藏':alias}</Badge>):<span className="muted-inline">暂无别名</span>}
      </div>
     </div>
    </div>
   </section>
   <SectionTitle title={`关联资料 (${person.refs.length})`}/>
   <div className="scraper-actor-works">
    {person.refs.map(ref=>{
     const image=ref.record.assets.find(asset=>asset.role==='actor'&&asset.url===ref.actor.portrait)??ref.record.assets.find(asset=>asset.role==='cover'||asset.role==='poster');
     return <article className="panel scraper-actor-work-card" key={`${ref.record.id}:${ref.index}`}>
      <div className="scraper-actor-work-head">
       {image&&<div className={`scraper-actor-thumb ${privacy?'redacted':''}`}><CachedImage record={ref.record} assetId={image.id}/></div>}
       <div className="grow">
        <h3>{privacy&&ref.record.mediaType==='jav'?'隐私作品':String(ref.record.fields.title)}</h3>
        <p className="muted-inline">来源：{String(ref.record.fieldSources.cast??'未记录来源')}</p>
       </div>
      </div>
      {typeof ref.actor.biography==='string'&&ref.actor.biography&&<details className="detail-disclosure"><summary>来源人物资料</summary><p className={privacy?'redacted':''}>{ref.actor.biography}</p></details>}
      <div className="actions">
       <Button className="primary" onClick={()=>onOpen(ref.record)}>查看作品资料</Button>
       <Button onClick={()=>{setError('');setEditing({record:ref.record,index:ref.index,aliases:person.aliases.join(' / ')});}}>更正别名</Button>
      </div>
     </article>;
    })}
   </div>
  </div>:filtered.length?<>
   <div className="actor-grid">
    {filtered.slice((page-1)*48,page*48).map(p=><button key={p.key} className="actor-tile panel" onClick={()=>setSelected(p.key)}>
     <div className="actor-tile-avatar">
      {p.portraitRef&&p.portraitAsset?<CachedImage className={privacy?'private-image':''} record={p.portraitRef.record} assetId={p.portraitAsset.id}/>:<span className="actor-placeholder actor-initial">{privacy?<UserRound size={28}/>:(initialOf(p.name)||<UserRound size={28}/>)}</span>}
     </div>
     <div className="actor-tile-info">
      <h3>{privacy?'隐私演员':p.name}</h3>
      {p.aliases.length>0&&<p title={privacy?'别名已隐藏':p.aliases.join(' / ')}>{privacy?'别名已隐藏':p.aliases.join(' / ')}</p>}
     </div>
     <div className="actor-tile-meta">
      {p.sources[0]&&<Badge>{p.sources[0].toUpperCase()}</Badge>}
      <span>{p.works} 份资料</span>
     </div>
    </button>)}
   </div>
   <FloatingPagination page={page} pages={Math.max(1,Math.ceil(filtered.length/48))} total={filtered.length} pageSize={48} visibleCount={filtered.slice((page-1)*48,page*48).length} label="独立演员分页" onPageChange={p=>{setPage(p);window.scrollTo(0,0);}}/>
  </>:<Empty title="暂无演员资料">先收录含演员信息的候选，或明确导入 NFO / JSON。</Empty>}
  {editing&&<Modal title="更正作品演员别名" onClose={()=>setEditing(null)}><Notice>只更正这份作品资料，演员字段将人工锁定；不会合并其他同名演员。</Notice>{error&&<Notice tone="error">{error}</Notice>}<label>别名（使用 / 分隔）<input aria-label="作品演员别名" value={editing.aliases} onChange={event=>setEditing({...editing,aliases:event.target.value})}/></label><Button className="primary" onClick={()=>{const cast=editing.record.fields.cast;if(!Array.isArray(cast))return;const original=cast[editing.index] as Record<string,Json>,aliases=Array.from(new Set(editing.aliases.split('/').map(value=>value.trim()).filter(Boolean)));void run({op:'edit',id:editing.record.id,revision:editing.record.revision,fields:{cast:cast.map((value,index)=>index===editing.index?{...original,aliases}:value)}}).then(success=>success?setEditing(null):setError('保存失败，请关闭后重新打开资料再试。'));}}>保存演员别名</Button></Modal>}
 </div>;
}
