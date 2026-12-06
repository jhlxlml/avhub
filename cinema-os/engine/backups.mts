import {object,string,list,kind,provider,fields,revision,type RecordItem,type ScraperPreferences,type Json} from './contracts.mjs';

export type BackupPreview={records:{id:string;title:string;mediaType:string;sources:number;manualFields:number}[];conflicts:string[];hasPreferences:boolean};
export function parseBackup(value:unknown){
 const input=object(value);if(input.owner!=='avhub-cinema-scraper-backup-v1'||input.version!==1)throw new Error('不是受支持的 Cinema OS 独立资料备份');
 if(Buffer.byteLength(JSON.stringify(input))>32*1024*1024)throw new Error('备份超过 32 MiB');
 const stringMap=(value:unknown)=>Object.fromEntries(Object.entries(object(value)).map(([key,value])=>[key,string(value,1000)]));
 const records=list(input.records,500).map(value=>{
  const row=object(value),id=string(row.id,100);if(!/^scrape:[a-f0-9-]{36}$/.test(id))throw new Error('备份包含非独立资料 ID');
  const data=fields(row.fields),manualEdits=fields(row.manualEdits),fieldSources=stringMap(row.fieldSources);
  if(typeof data.title!=='string'||!data.title.trim()||Object.keys(data).some(key=>!fieldSources[key]))throw new Error('备份标题或字段来源不完整');
  if(Object.entries(manualEdits).some(([key,value])=>JSON.stringify(data[key])!==JSON.stringify(value)||fieldSources[key]!=='manual'))throw new Error('备份的人工覆盖与当前字段不一致');
  const sources=list(row.sources,10000).map(value=>{const source=object(value);return {provider:provider(source.provider),externalId:string(source.externalId,300),at:string(source.at,100),fields:fields(source.fields),raw:JSON.parse(JSON.stringify(source.raw)) as Json,...(source.fieldOrigins?{fieldOrigins:stringMap(source.fieldOrigins)}:{}),...(source.numberCheck?{numberCheck:parseNumberCheck(source.numberCheck)}:{}),...(typeof source.numberDifferenceConfirmed==='boolean'?{numberDifferenceConfirmed:source.numberDifferenceConfirmed}:{})};});if(!sources.length)throw new Error('备份缺少来源历史');
  const assets=list(row.assets,10000).map(value=>{const asset=object(value),role=string(asset.role,20);if(!['poster','cover','backdrop','gallery','actor'].includes(role))throw new Error('备份图片角色无效');if(asset.variant!==undefined&&!['original','thumbnail'].includes(String(asset.variant)))throw new Error('备份图片版本无效');return {id:string(asset.id,100),role:role as RecordItem['assets'][number]['role'],url:string(asset.url,3000),...(asset.variant?{variant:asset.variant as 'original'|'thumbnail'}:{})};});
  const manualAssets=row.manualAssets===undefined?undefined:list(row.manualAssets,10000).map(value=>{const item=object(value),asset=assets.find(asset=>asset.id===item.id);if(!asset||asset.url!==item.url||asset.role!==item.role||!/^local-image:[a-f0-9]{64}$/.test(asset.url))throw new Error('备份本地图片引用不一致');return asset;});
  const updatedAt=string(row.updatedAt,100);if(!Number.isFinite(Date.parse(updatedAt)))throw new Error('备份更新时间无效');
  return {id,mediaType:kind(row.mediaType),identity:string(row.identity,300),revision:revision(row.revision),fields:data,manualEdits,fieldSources,sources,assets,...(manualAssets?{manualAssets}:{}),updatedAt};
 });
 if(new Set(records.map(record=>record.id)).size!==records.length)throw new Error('备份包含重复资料 ID');
 let preferences:ScraperPreferences|undefined;
 if(input.preferences){const value=object(input.preferences),javPriority=list(value.javPriority,6).map(provider);if(!javPriority.length||new Set(javPriority).size!==javPriority.length||javPriority.some(id=>!['dmm','javdb','javbus','avbase','mgstage','airav'].includes(id))||!['first','all'].includes(String(value.mode)))throw new Error('备份来源设置无效');const aps=typeof value.actorPortraitSource==='string'&&['auto','gfriends','avbase','javbus','tmdb'].includes(value.actorPortraitSource)?value.actorPortraitSource as 'auto'|'gfriends'|'avbase'|'javbus'|'tmdb':'auto';preferences={javPriority,mode:value.mode as 'first'|'all',actorPortraitSource:aps};}
 return {records,preferences};
}

function parseNumberCheck(value:unknown){
 const row=object(value),status=string(row.status,20);if(!['same','different','unknown'].includes(status))throw new Error('备份番号对照状态无效');
 return {query:string(row.query,300),requestedNumber:string(row.requestedNumber,300),searchNumber:string(row.searchNumber,300),detailNumber:row.detailNumber===null?null:string(row.detailNumber,300),status:status as 'same'|'different'|'unknown'};
}
