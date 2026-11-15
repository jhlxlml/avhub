import type {Actor,Media,MediaType,SourceRecord} from '../types/catalog';

export const snapshotLimits={files:100,items:500,totalBytes:64*1024*1024,metadataBytes:5*1024*1024,nfoBytes:1024*1024,imageBytes:12*1024*1024};

// Unknown JSON / XML is validated here, before the viewer receives typed media.
export function parseSnapshotMetadata(fileName:string,text:string):Media[]{
 if(text.includes('\ufffd'))throw new Error(`${fileName}：请使用 UTF-8 编码的快照。`);
 const xml=/\.nfo$/i.test(fileName);
 let input:unknown;
 if(xml){
  if(/<!DOCTYPE|<!ENTITY/i.test(text))throw new Error(`${fileName}：不支持 DTD 或实体声明。`);
  const doc=new DOMParser().parseFromString(text,'application/xml');
  if(doc.querySelector('parsererror'))throw new Error(`${fileName}：NFO XML 格式有误。`);
  const root=doc.documentElement;
  if(!['movie','tvshow','episodedetails'].includes(root.localName))throw new Error(`${fileName}：支持 movie、tvshow 或 episodedetails NFO。`);
  const value=(...names:string[])=>Array.from(root.children).find(node=>names.includes(node.localName))?.textContent?.trim()??'';
  const values=(...names:string[])=>Array.from(root.children).filter(node=>names.includes(node.localName)).map(node=>node.textContent?.trim()??'').filter(Boolean);
  const cast=Array.from(root.children).filter(node=>node.localName==='actor').map(node=>({name:Array.from(node.children).find(child=>child.localName==='name')?.textContent?.trim()??'',aliases:Array.from(node.querySelectorAll('alias,altname')).map(alias=>alias.textContent?.trim()??'').filter(Boolean),portrait:Array.from(node.children).find(child=>child.localName==='thumb')?.textContent?.trim()??''}));
  const rating=Array.from(root.querySelectorAll('ratings>rating')).find(node=>node.getAttribute('default')==='true')??root.querySelector('ratings>rating');
  const poster=Array.from(root.children).find(node=>node.localName==='thumb'&&node.getAttribute('aspect')==='poster')?.textContent?.trim()??value('thumb','poster');
  const nfo={mediaType:value('mediatype')||(root.localName==='movie'?(value('num','number')?'jav':'movie'):'series'),title:value('title'),originalTitle:value('originaltitle'),localizedTitle:value('title_zh'),overview:value('plot','outline'),year:value('year'),durationMinutes:value('runtime'),rating:rating?.querySelector('value')?.textContent?.trim()||value('rating'),ratingSource:rating?.getAttribute('name')||value('ratingsource'),genres:values('genre','tag'),cast,director:value('director'),number:value('num','number'),contentId:value('contentid'),maker:value('maker','studio'),label:value('label','publisher'),studio:value('studio'),seriesName:value('set','series'),releaseDate:value('premiered','releasedate'),poster,cover:value('cover')||poster,backdrop:root.querySelector('fanart>thumb')?.textContent?.trim()||value('backdrop'),gallery:Array.from(root.querySelectorAll('scene_images>image,extrafanart>thumb')).map(node=>node.textContent?.trim()??'').filter(Boolean),subtitleInfo:values('subtitle'),parts:Array.from(root.querySelectorAll('parts>part')).map((node,index)=>({label:node.getAttribute('label')||`Part ${index+1}`,filename:node.textContent?.trim()??''})),externalIds:Object.fromEntries(Array.from(root.children).filter(node=>node.localName==='uniqueid').map(node=>[node.getAttribute('type')||'nfo',node.textContent?.trim()??'']))};
  if(root.localName==='episodedetails')Object.assign(nfo,{seasons:[{number:Number(value('season')||0),episodes:[{number:Number(value('episode')||1),title:value('title'),overview:value('plot'),still:value('thumb')}]}]});
  input=nfo;
 }else input=JSON.parse(text.replace(/^\uFEFF/,'')) as unknown;

 const object=(value:unknown,field:string)=>{if(!value||typeof value!=='object'||Array.isArray(value))throw new Error(`${fileName}：${field} 必须是对象。`);return value as Record<string,unknown>;};
 const list=(value:unknown,field:string)=>{if(value===undefined||value===null)return [];if(!Array.isArray(value)||value.length>500)throw new Error(`${fileName}：${field} 必须是至多 500 项的数组。`);return value as unknown[];};
 const string=(value:unknown,field:string,limit=32000)=>{if(value===undefined||value===null)return '';if(typeof value!=='string'||value.length>limit)throw new Error(`${fileName}：${field} 必须是文本，最多 ${limit} 字符。`);return value.trim();};
 const strings=(value:unknown,field:string)=>typeof value==='string'?[string(value,field)].filter(Boolean):list(value,field).map(item=>string(item,field)).filter(Boolean);
 const number=(value:unknown,field:string,max:number)=>{if(value===undefined||value===null||value==='')return 0;const result=typeof value==='number'?value:typeof value==='string'&&/^\d+(?:\.\d+)?$/.test(value.trim())?Number(value):NaN;if(!Number.isFinite(result)||result<0||result>max)throw new Error(`${fileName}：${field} 数值无效。`);return result;};
 const stringMap=(value:unknown,field:string)=>value===undefined?{}:Object.fromEntries(Object.entries(object(value,field)).map(([key,value])=>[key,string(value,`${field}.${key}`)]));
 const outer=Array.isArray(input)?null:object(input,'快照');
 if(outer?.schemaVersion!==undefined&&outer.schemaVersion!==1)throw new Error(`${fileName}：仅支持 schemaVersion 1。`);
 const records=Array.isArray(input)?list(input,'快照条目'):outer?.items!==undefined?list(outer.items,'items'):[outer];
 if(!records.length)throw new Error(`${fileName}：没有可预览的条目。`);
 return records.map((value,index)=>{
  const record=object(value,`第 ${index+1} 项`),title=string(record.title,'title',1000);
  if(!title)throw new Error(`${fileName}：第 ${index+1} 项缺少标题。`);
  const kind=string(record.mediaType??record.type,'mediaType')||'movie',mediaType=kind==='tvshow'?'series':kind;
  if(!['movie','series','anime','documentary','jav','other'].includes(mediaType))throw new Error(`${fileName}：不支持媒体类型 ${kind}。`);
  const type=mediaType as MediaType,id=`snapshot-${crypto.randomUUID()}`;
  const cast=list(record.cast??record.actresses,'cast').map((value,i):Actor=>{
   const person=typeof value==='string'?{name:value}:object(value,'演员'),name=string(person.name,'演员姓名',300);
   if(!name)throw new Error(`${fileName}：演员条目缺少姓名。`);
   return {id:`${id}-actor-${i}`,name,aliases:strings(person.aliases,'演员别名'),category:type==='jav'?'jav':'general',portrait:string(person.portrait??person.thumb,'演员头像'),biography:string(person.biography,'演员简介'),sourceRecords:[{provider:'用户快照',name}]};
  });
  const technical=stringMap(record.technical,'technical');
  const year=number(record.year,'year',9999);
  if(!Number.isInteger(year))throw new Error(`${fileName}：年份必须是整数。`);
  const sourceRecords=list(record.sourceRecords,'sourceRecords').map((value):SourceRecord=>{const source=object(value,'来源记录');return {provider:string(source.provider,'来源名称')||'快照来源',externalId:string(source.externalId,'来源 ID'),updatedAt:string(source.updatedAt,'来源更新时间')||'未提供',fields:stringMap(source.fields,'来源字段'),raw:{document:JSON.stringify(source.raw??source)}};});
  const fields={title,originalTitle:string(record.originalTitle??record.original_title,'originalTitle'),overview:string(record.overview??record.plot,'overview')};
  sourceRecords.push({provider:xml?'本地 NFO':'本地 JSON',externalId:fileName,updatedAt:'未提供',fields,raw:{fileName,document:text}});
  const base={id,dataOrigin:'snapshot' as const,fileModifiedAt:record.fileModifiedAt===undefined?undefined:number(record.fileModifiedAt,'文件修改时间（毫秒）',8640000000000000),fileSizeBytes:record.fileSizeBytes===undefined?undefined:number(record.fileSizeBytes,'文件大小（字节）',Number.MAX_SAFE_INTEGER),title,originalTitle:fields.originalTitle,localizedTitle:string(record.localizedTitle??record.title_zh,'localizedTitle'),year,overview:fields.overview,duration:number(record.durationMinutes??record.runtime??record.duration,'时长（分钟）',100000),genres:strings(record.genres??record.tags,'genres'),rating:record.rating===undefined||record.rating===null||record.rating===''?null:number(record.rating,'rating',10),ratingSource:string(record.ratingSource,'ratingSource')||'快照原值 · 来源未提供',poster:string(record.poster,'poster'),backdrop:string(record.backdrop,'backdrop'),landscape:string(record.landscape,'landscape'),gallery:strings(record.gallery??record.screenshots,'gallery'),cast,director:string(record.director,'director'),provider:'只读快照',externalIds:stringMap(record.externalIds,'externalIds'),metadataStatus:(record.metadataStatus==='conflict'?'conflict':sourceRecords.length>1?'matched':'unmatched') as Media['metadataStatus'],sourceRecords,manualEdits:stringMap(record.manualEdits,'manualEdits'),fieldSources:stringMap(record.fieldSources,'fieldSources'),metadataUpdatedAt:string(record.metadataUpdatedAt,'metadataUpdatedAt')||'未提供',favorite:false,progress:0,watched:false,lastPlayed:0,added:Date.now()-index,folder:`快照:/${fileName}`,filename:fileName,fileState:'offline' as const,technical:{container:technical.container||'未连接视频',video:technical.video||'未提供',audio:technical.audio||'未提供',color:technical.color||'未提供',resolution:technical.resolution||'未提供',size:technical.size||'未读取视频'}};
  if(type==='jav'){
   const code=string(record.number??record.num,'番号');
   const aliases=record.actorAliases===undefined?{}:Object.fromEntries(Object.entries(object(record.actorAliases,'actorAliases')).map(([name,value])=>[name,strings(value,'演员别名')]));
   const parts=list(record.parts,'parts').map((value,i)=>{const part=typeof value==='string'?{filename:value}:object(value,'分段');return {id:`${id}-part-${i}`,label:string(part.label,'分段名称')||`Part ${i+1}`,filename:string(part.filename,'分段文件名')};});
   return {...base,mediaType:'jav',number:code,normalizedNumber:string(record.normalizedNumber,'normalizedNumber')||code.replace(/[-_\s]/g,''),contentId:string(record.contentId,'contentId'),maker:string(record.maker,'maker'),label:string(record.label,'label'),seriesName:string(record.seriesName,'seriesName'),actresses:cast,actorAliases:{...Object.fromEntries(cast.map(person=>[person.name,person.aliases])),...aliases},releaseDate:string(record.releaseDate,'releaseDate'),studio:string(record.studio,'studio'),screenshots:base.gallery,subtitleInfo:strings(record.subtitleInfo,'subtitleInfo'),partNumber:1,parts,trailer:null,nfo:xml?text:'',cover:string(record.cover,'cover')||base.poster};
  }
  if(type==='series'||type==='anime'){
   const seasons=list(record.seasons,'seasons').map(value=>{const season=object(value,'季'),seasonNumber=number(season.number,'季号',9999);return {number:seasonNumber,episodes:list(season.episodes,'episodes').map((value,i)=>{const episode=object(value,'单集');return {id:`${id}-episode-${seasonNumber}-${i}`,number:number(episode.number,'集号',99999),title:string(episode.title,'单集标题',1000)||'未提供单集标题',overview:string(episode.overview,'单集简介'),still:string(episode.still,'单集剧照'),progress:0,watched:false};})};});
   return {...base,mediaType:type,englishTitle:string(record.englishTitle,'englishTitle'),seasons};
  }
  return {...base,mediaType:type};
 });
}

// Only blobs from the user's explicitly selected raster files become resources.
export function attachSnapshotImages(items:Media[],images:ReadonlyMap<string,string>){
 const warnings=new Set<string>();
 const resolve=(reference:string)=>{
  if(!reference)return '';
  if(/^[a-z][a-z0-9+.-]*:/i.test(reference)&&!/^[a-z]:[\\/]/i.test(reference)){warnings.add('外部图片引用未加载；请手动选择对应的本地图片。');return '';}
  const name=reference.replaceAll('\\','/').split('/').at(-1)!.toLowerCase(),url=images.get(name);
  if(!url)warnings.add(`未选择或无法唯一匹配图片：${name}`);
  return url??'';
 };
 const media=items.map(item=>{
  const poster=resolve(item.poster),backdrop=resolve(item.backdrop)||poster;
  const cast=item.cast.map(person=>({...person,portrait:resolve(person.portrait)}));
  const assets={poster,backdrop,landscape:resolve(item.landscape)||backdrop,gallery:item.gallery.map(resolve).filter(Boolean),cast};
  if(item.mediaType==='jav')return {...item,...assets,actresses:cast,cover:resolve(item.cover)||poster,screenshots:item.screenshots.map(resolve).filter(Boolean)};
  if(item.mediaType==='series'||item.mediaType==='anime')return {...item,...assets,seasons:item.seasons.map(season=>({...season,episodes:season.episodes.map(episode=>({...episode,still:resolve(episode.still)}))}))};
  return {...item,...assets};
 });
 return {media,warnings:[...warnings]};
}
