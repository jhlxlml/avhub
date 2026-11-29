import type {Dispatch,SetStateAction} from 'react';
import type {RecordItem} from '../../engine/contracts.mjs';
import type {Media} from '../types/catalog';
import {buildBindCatalogPayload,extractRecordGenres,syncScrapedActorPortraits,syncScrapedCoverToLive,syncScrapedGalleryToLive,type BindFormState} from '../services/scraperBind';
import {Button,Modal,Notice} from './ui';

export function LiveBindModal({liveMode,target,onChangeTarget,record,form,setForm,search,setSearch,candidates,liveItems,autoMatched,coverAsset,applyCover,setApplyCover,onBindCatalog,onAddGenres,onSetCover,onReload,onClose,notify}:{
 liveMode:boolean;
 target:Media;
 onChangeTarget:(m:Media)=>void;
 record:RecordItem|null;
 form:BindFormState;
 setForm:Dispatch<SetStateAction<BindFormState>>;
 search:string;
 setSearch:(q:string)=>void;
 candidates:readonly Media[];
 liveItems:readonly Media[];
 autoMatched:boolean;
 coverAsset:{recordId:string;assetId:string}|null;
 applyCover:boolean;
 setApplyCover:(v:boolean)=>void;
 onBindCatalog:(target:Media,payload:Record<string,unknown>)=>Promise<unknown>;
 onAddGenres:(mediaId:number,genres:string[])=>Promise<unknown>;
 onSetCover:(mediaId:number,dataUrl:string)=>Promise<unknown>;
 onReload?:()=>void;
 onClose:()=>void;
 notify:(msg:string)=>void;
}){
 const options=Array.from(new Map([target,...candidates,...liveItems].map(m=>[m.id,m])).values());

 const submit=async()=>{
  try{
   const payload=buildBindCatalogPayload(target,form,record);
   const bound=await onBindCatalog(target,payload);
   const genres=extractRecordGenres(record);
   const mediaId=target.nativeData?.mediaId;
   if(genres.length&&mediaId){
    await onAddGenres(mediaId,genres).catch(()=>{});
   }
   if(record&&coverAsset&&applyCover&&mediaId){
    await syncScrapedCoverToLive(record,mediaId,onSetCover,coverAsset.assetId);
   }
   if(record&&mediaId){
    await syncScrapedGalleryToLive(record,mediaId);
   }
   if(record&&bound){
    const synced=await syncScrapedActorPortraits(record,bound);
    if(synced>0)onReload?.();
   }
   onClose();
   notify('元数据绑定成功。');
  }catch(err){
   notify(err instanceof Error?err.message:'绑定失败');
  }
 };

 return <Modal title={`绑定元数据 · ${target.title}`} onClose={onClose}>
  <div className="stack">
   {autoMatched&&<Notice>已按来源/番号自动匹配目标正式视频，可直接确认绑定或改选其他视频。</Notice>}
   {liveMode&&<label>搜索正式库视频<input aria-label="搜索正式库视频" placeholder="片名、番号或文件名" value={search} onChange={e=>setSearch(e.target.value)}/></label>}
   {liveMode&&<label>目标正式视频<select aria-label="目标正式视频" value={target.id} onChange={e=>{const chosen=options.find(m=>m.id===e.target.value);if(chosen)onChangeTarget(chosen);}}>{options.map(m=><option key={m.id} value={m.id}>{m.title} ({m.filename})</option>)}</select></label>}
   <div className="modal-two-col">
    <label>媒体类型<select value={form.media_type} onChange={e=>setForm(f=>({...f,media_type:e.target.value}))}><option value="movie">电影</option><option value="series">剧集</option><option value="anime">动漫</option><option value="documentary">纪录片</option><option value="jav">JAV</option><option value="other">其他</option></select></label>
    <label>番号 / 编号<input value={form.number} onChange={e=>setForm(f=>({...f,number:e.target.value}))}/></label>
   </div>
   <label>中文标题<input value={form.localized_title} onChange={e=>setForm(f=>({...f,localized_title:e.target.value}))}/></label>
   <div className="modal-two-col">
    <label>片商（Maker）<input value={form.maker} onChange={e=>setForm(f=>({...f,maker:e.target.value}))}/></label>
    <label>厂牌（Label）<input value={form.label} onChange={e=>setForm(f=>({...f,label:e.target.value}))}/></label>
    <label>工作室 / 制作<input value={form.studio} onChange={e=>setForm(f=>({...f,studio:e.target.value}))}/></label>
    <label>导演<input value={form.director} onChange={e=>setForm(f=>({...f,director:e.target.value}))}/></label>
    <label>发行日期<input placeholder="YYYY-MM-DD" value={form.release_date} onChange={e=>setForm(f=>({...f,release_date:e.target.value}))}/></label>
    <label>年份<input type="number" value={form.year} onChange={e=>setForm(f=>({...f,year:e.target.value}))}/></label>
   </div>
   <label>简介<textarea rows={3} value={form.overview} onChange={e=>setForm(f=>({...f,overview:e.target.value}))}/></label>
   <label>导入 C6 导出 JSON<input type="file" accept=".json" onChange={async e=>{const file=e.target.files?.[0];if(!file)return;try{const data=JSON.parse(await file.text()) as Record<string,unknown>;setForm(f=>({...f,media_type:typeof data.mediaType==='string'?data.mediaType:f.media_type,number:typeof data.number==='string'?data.number:f.number,localized_title:typeof data.localizedTitle==='string'?data.localizedTitle:f.localized_title,maker:typeof data.maker==='string'?data.maker:f.maker,label:typeof data.label==='string'?data.label:f.label,studio:typeof data.studio==='string'?data.studio:f.studio,director:typeof data.director==='string'?data.director:f.director,release_date:typeof data.releaseDate==='string'?data.releaseDate:f.release_date,year:typeof data.year==='number'?String(data.year):f.year,overview:typeof data.overview==='string'?data.overview:f.overview}));}catch{notify('C6 JSON 解析失败');}}}/></label>
   {coverAsset&&<label className="checkbox-line"><input type="checkbox" checked={applyCover} onChange={e=>setApplyCover(e.target.checked)}/>同时将 C6 已缓存封面应用到正式库</label>}
   <Button className="primary" onClick={()=>void submit()}>确认绑定（核对文件身份）</Button>
  </div>
 </Modal>;
}
