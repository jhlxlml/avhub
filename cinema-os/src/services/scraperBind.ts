import type {RecordItem} from '../../engine/contracts.mjs';
import type {Media} from '../types/catalog';
import {setLiveActorPortrait,toUploadableCoverDataUrl,uploadLiveGalleryImage} from './LiveCatalog';

export type BindFormState={
 media_type:string;
 number:string;
 localized_title:string;
 maker:string;
 label:string;
 studio:string;
 director:string;
 release_date:string;
 year:string;
 overview:string;
};

const str=(v:unknown)=>typeof v==='string'?v:'';

export function bindFormFromMedia(m:Media):BindFormState{
 return {
  media_type:m.mediaType,
  number:m.mediaType==='jav'?m.number:'',
  localized_title:m.localizedTitle||'',
  maker:m.mediaType==='jav'?m.maker:'',
  label:m.mediaType==='jav'?m.label:'',
  studio:m.mediaType==='jav'?m.studio:'',
  director:m.director||'',
  release_date:m.mediaType==='jav'?m.releaseDate:'',
  year:m.year?String(m.year):'',
  overview:m.overview||'',
 };
}

export function bindFormFromRecord(record:RecordItem):BindFormState{
 const releaseDate=str(record.fields.releaseDate);
 return {
  media_type:record.mediaType,
  number:str(record.fields.number),
  localized_title:str(record.fields.localizedTitle)||str(record.fields.title),
  maker:str(record.fields.maker),
  label:str(record.fields.label),
  studio:str(record.fields.studio)||str(record.fields.maker),
  director:str(record.fields.director),
  release_date:releaseDate,
  year:typeof record.fields.year==='number'?String(record.fields.year):(releaseDate?releaseDate.slice(0,4):''),
  overview:str(record.fields.localizedOverview)||str(record.fields.overview),
 };
}

export function extractRecordGenres(record:RecordItem|null):string[]{
 if(!record||!Array.isArray(record.fields.genres))return [];
 return record.fields.genres.filter((g):g is string=>typeof g==='string'&&g.trim().length>0).slice(0,30);
}

export function buildBindCatalogPayload(target:Media,form:BindFormState,record:RecordItem|null):Record<string,unknown>{
 const actors=record&&Array.isArray(record.fields.cast)?record.fields.cast.flatMap(item=>{
  if(!item||typeof item!=='object'||Array.isArray(item))return [];
  const a=item as Record<string,unknown>;
  const name=typeof a.name==='string'?a.name.trim():'';
  if(!name)return [];
  return [{
   name,
   category:record.mediaType==='jav'?'jav':'general',
   aliases:Array.isArray(a.aliases)?a.aliases.filter((x):x is string=>typeof x==='string').slice(0,64):[],
   portrait:'',
   biography:'',
  }];
 }).slice(0,128):undefined;

 const sourceRecords=record?record.sources.slice(0,32).map(s=>({
  provider:s.provider,
  external_id:s.externalId,
  updated_at:s.at,
  fields:Object.fromEntries(Object.entries(s.fields).map(([k,v])=>[k,typeof v==='string'?v:JSON.stringify(v)])),
  raw:{},
 })):undefined;

 const trimmedNumber=form.number.trim();
 const localizedTitle=form.localized_title.trim();
 const maker=form.maker.trim();
 const studio=form.studio.trim();
 const overview=form.overview.trim();

 return {
  expected_source_identity:target.nativeData?.sourceIdentity??null,
  media_type:form.media_type,
  metadata_status:'matched',
  number:trimmedNumber,
  normalized_number:trimmedNumber.replace(/[^A-Za-z0-9]/g,'').toUpperCase(),
  ...(record?{content_id:str(record.fields.contentId),original_title:str(record.fields.originalTitle),field_sources:record.fieldSources}:{}),
  ...(actors?{actors}:{}),
  ...(sourceRecords?{source_records:sourceRecords}:{}),
  localized_title:localizedTitle,
  maker,
  label:form.label.trim(),
  studio,
  director:form.director.trim(),
  release_date:form.release_date.trim(),
  year:Number(form.year)||0,
  overview,
  manual_edits:{
   ...(localizedTitle?{localized_title:localizedTitle}:{}),
   ...(maker?{maker}:{}),
   ...(studio?{studio}:{}),
   ...(overview?{overview}:{}),
  },
 };
}

export async function syncScrapedCoverToLive(record:RecordItem,mediaId:number,setCover:(mediaId:number,dataUrl:string)=>Promise<unknown>,preferredAssetId?:string){
 if(!window.cinemaScraper)return;
 const ordered=preferredAssetId
  ?record.assets.filter(a=>a.id===preferredAssetId)
  :[...record.assets].sort((a,b)=>(a.role==='backdrop'||a.role==='poster'||a.variant==='original'?0:1)-(b.role==='backdrop'||b.role==='poster'||b.variant==='original'?0:1));
 for(const asset of ordered){
  const img=await window.cinemaScraper.command({op:'cache-asset',id:record.id,assetId:asset.id}).catch(()=>null) as {dataUrl?:unknown}|null;
  const converted=img&&typeof img.dataUrl==='string'?await toUploadableCoverDataUrl(img.dataUrl):null;
  if(converted){
   await setCover(mediaId,converted).catch(()=>{});
   break;
  }
 }
}

export async function syncScrapedActorPortraits(record:RecordItem,boundCatalog:unknown):Promise<number>{
 if(!window.cinemaScraper||!Array.isArray(record.fields.cast)||!boundCatalog||typeof boundCatalog!=='object'||Array.isArray(boundCatalog))return 0;
 const rawActors=(boundCatalog as {actors?:unknown}).actors;
 if(!Array.isArray(rawActors)||!rawActors.length)return 0;
 const byName=new Map<string,{id:number;portrait:string}>();
 for(const entry of rawActors){
  if(!entry||typeof entry!=='object'||Array.isArray(entry))continue;
  const a=entry as Record<string,unknown>;
  const rawId=a.id;
  const id=typeof rawId==='number'?rawId:typeof rawId==='string'?Number(rawId.replace(/^(?:live:)?actor:/,'')):0;
  const name=typeof a.name==='string'?a.name.trim():'';
  if(Number.isSafeInteger(id)&&id>0&&name)byName.set(name.toLowerCase(),{id,portrait:typeof a.portrait==='string'?a.portrait:''});
 }
 let synced=0;
 for(const item of record.fields.cast){
  if(synced>=12)break;
  if(!item||typeof item!=='object'||Array.isArray(item))continue;
  const c=item as Record<string,unknown>;
  const name=typeof c.name==='string'?c.name.trim():'',url=typeof c.portrait==='string'?c.portrait.trim():'';
  if(!name||!url)continue;
  const target=byName.get(name.toLowerCase());
  if(!target||target.portrait.startsWith('/actor-portraits/'))continue;
  const asset=record.assets.find(a=>a.role==='actor'&&a.url===url);
  if(!asset)continue;
  const img=await window.cinemaScraper.command({op:'cache-asset',id:record.id,assetId:asset.id}).catch(()=>null) as {dataUrl?:unknown}|null;
  const converted=img&&typeof img.dataUrl==='string'?await toUploadableCoverDataUrl(img.dataUrl):null;
  if(converted){
   await setLiveActorPortrait(target.id,converted).catch(()=>{});
   synced++;
  }
 }
 return synced;
}

export async function syncScrapedGalleryToLive(record:RecordItem,mediaId:number){
 if(!window.cinemaScraper||!record.assets.length)return;
 const galleryAssets=record.assets.filter(a=>a.role==='gallery').slice(0,8);
 for(const asset of galleryAssets){
  const img=await window.cinemaScraper.command({op:'cache-asset',id:record.id,assetId:asset.id}).catch(()=>null) as {dataUrl?:unknown}|null;
  const converted=img&&typeof img.dataUrl==='string'?await toUploadableCoverDataUrl(img.dataUrl):null;
  if(converted){
   await uploadLiveGalleryImage(mediaId,converted).catch(()=>{});
  }
 }
}
