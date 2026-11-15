import {createPreviewMedia} from '../data/preview';
import type {Catalog,MediaType,MetadataPatch} from '../types/catalog';
export function createPreviewCatalog(count=100):Catalog{
 const items=createPreviewMedia(count);
 return {
  purgeRecycled:id=>{const index=items.findIndex(m=>m.id===id&&m.fileState==='recycled');if(index>=0)items.splice(index,1);},
  removeMissing:id=>{const index=items.findIndex(m=>m.id===id&&m.fileState==='missing');if(index>=0)items.splice(index,1);},
  renewIdentity:id=>{const index=items.findIndex(m=>m.id===id&&m.fileState==='changed');if(index<0)return;const fresh={...structuredClone(items[index]),id:crypto.randomUUID(),favorite:false,progress:0,watched:false,lastPlayed:0,fileState:'online' as const,manualEdits:{},fieldSources:{},metadataStatus:'unmatched' as const};items[index]=fresh;return fresh;},
  restore:snapshot=>{items.splice(0,items.length,...structuredClone(snapshot));},
  list:()=>items,detail:id=>items.find(m=>m.id===id),
  providers:()=>['DMM','FC2','JavBus','JavDB','MGStage','AVBase','TMDB','Local NFO'].map(id=>({id,label:id,types:(id==='TMDB'?['movie','series','anime','documentary']:id==='Local NFO'?['movie','series','anime','documentary','jav']:['jav']) as MediaType[],status:'planned'})),
  searchCandidates:(query,type,provider)=>items.filter(m=>m.mediaType===type&&[m.title,m.originalTitle,m.externalIds.preview,m.mediaType==='jav'?m.number:''].some(s=>s.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))).slice(0,6).flatMap(m=>m.sourceRecords.filter((_,i)=>provider==='auto'||i===0).map((s,i)=>({id:`${m.id}-${i}`,mediaId:m.id,provider:provider==='auto'?s.provider:`${provider}（合成候选）`,externalId:s.externalId,identity:m.mediaType==='jav'?m.number:m.externalIds.preview,title:s.fields.title,overview:s.fields.overview,poster:m.poster,fields:s.fields}))),
  previewUpdate:(mediaId,candidate,fields,fieldSources)=>({mediaId,candidate,fields,fieldSources}),
  applyUpdate:(patch:MetadataPatch)=>{const m=items.find(m=>m.id===patch.mediaId);if(!m)return;Object.entries(patch.fields).filter(([key])=>!(key in m.manualEdits)).forEach(([key,value])=>{if(key==='title')m.title=value;if(key==='overview')m.overview=value;if(key==='releaseDate'&&m.mediaType==='jav')m.releaseDate=value;m.fieldSources[key]=patch.fieldSources[key];});m.sourceRecords.push({provider:patch.candidate.provider,externalId:patch.candidate.externalId,updatedAt:'2026-11-14',fields:patch.fields,raw:patch.candidate.fields});m.metadataStatus='matched';},
  edit:(id,fields)=>{const m=items.find(m=>m.id===id);if(!m)return;m.manualEdits={...m.manualEdits,...fields};if(fields.title)m.title=fields.title;if(fields.overview)m.overview=fields.overview;(['originalTitle','localizedTitle','director'] as const).forEach(key=>{if(fields[key]!==undefined)m[key]=fields[key];});if(m.mediaType==='jav'){(['number','normalizedNumber','contentId','maker','label','seriesName','releaseDate','studio'] as const).forEach(key=>{if(fields[key]!==undefined)m[key]=fields[key];});if(fields.subtitleInfo!==undefined)m.subtitleInfo=fields.subtitleInfo.split(' / ').filter(Boolean);}Object.keys(fields).forEach(key=>{m.fieldSources[key]='用户手动';});},
 };
}
