import type {Media} from '../types/catalog';

declare global {
 interface Window {cinemaReadOnly?:{read:(id:string,path:string)=>Promise<unknown>;cancel:(id:string)=>Promise<void>}}
}

// Validation belongs here, where untyped service responses enter the UI.
function object(value:unknown){
 if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('本地服务返回了无效记录');
 return value as Record<string,unknown>;
}
function number(value:unknown,fallback=0){
 if(value===null||value===undefined)return fallback;
 if(typeof value!=='number'||!Number.isFinite(value))throw new Error('本地服务返回了无效数值');
 return value;
}
function text(value:unknown){
 if(value===null||value===undefined)return '';
 if(typeof value!=='string')throw new Error('本地服务返回了无效文本');
 return value;
}
function flag(value:unknown){
 if(value===true||value===1)return true;
 if(value===false||value===0||value===null||value===undefined)return false;
 throw new Error('本地服务返回了无效状态');
}
function id(value:unknown){const parsed=number(value);if(!Number.isSafeInteger(parsed)||parsed<1)throw new Error('本地服务返回了无效身份');return parsed;}
function array(value:unknown){if(!Array.isArray(value))throw new Error('本地服务返回了无效列表');return value as unknown[];}

export async function readLive(path:string,signal:AbortSignal){
 const bridge=window.cinemaReadOnly;
 if(!bridge)throw new Error('请使用 Cinema OS 只读桌面入口打开媒体库');
 if(signal.aborted)throw new DOMException('读取已取消','AbortError');
 const requestId=crypto.randomUUID();
 const cancel=()=>{void bridge.cancel(requestId);};
 signal.addEventListener('abort',cancel,{once:true});
 try{
  const value=await bridge.read(requestId,path);
  if(signal.aborted)throw new DOMException('读取已取消','AbortError');
  return value;
 }finally{signal.removeEventListener('abort',cancel);}
}

export function adaptLiveMedia(value:unknown):Media{
 const row=object(value),mediaId=id(row.id),durationSeconds=Math.max(0,number(row.duration)),progressSeconds=Math.max(0,number(row.progress));
 const userRating=row.rating===null||row.rating===undefined?null:number(row.rating);
 if(userRating!==null&&(!Number.isInteger(userRating)||userRating<0||userRating>5))throw new Error('用户评分量表不匹配');
 const thumbnailUrl=text(row.thumbnail_url);
 if(thumbnailUrl&&!new RegExp(`^/thumbs/${mediaId}(?:\\?v=[\\d.eE+-]+)?$`).test(thumbnailUrl))throw new Error('本地封面地址无效');
 const path=text(row.path),filename=text(row.name)||path.split(/[\\/]/).at(-1)||'未命名文件';
 const kind=text(row.kind)||'video';
 if(!['video','movie','episode'].includes(kind))throw new Error('本地媒体类型尚不受支持');
 const mediaType=kind==='movie'?'movie':'other';
 const tags=array(row.tags??[]).map(text),width=number(row.width),height=number(row.height),size=number(row.size);
 const audio=array(row.audio_tracks??[]).map(track=>text(object(track).codec)).filter(Boolean);
 const color=object(row.video_color??{});
 const colorDescription=[text(color.hdr),text(color.pix_fmt),number(color.bit_depth)?`${number(color.bit_depth)} bit`:'',text(color.transfer),text(color.primaries),text(color.matrix),text(color.range)].filter(Boolean).join(' / ')||'未提供';
 const seriesId=row.series_id===null||row.series_id===undefined?null:id(row.series_id);
 return {id:`live:media:${mediaId}`,dataOrigin:'live',nativeData:{mediaId,kind,season:row.season==null?null:number(row.season),episode:row.episode==null?null:number(row.episode),seriesId,durationSeconds,progressSeconds,userRating,thumbnailUrl},mediaType,title:text(row.title)||filename,originalTitle:'',localizedTitle:'',year:0,overview:'',duration:Math.round(durationSeconds/60*10)/10,genres:tags,rating:null,ratingSource:'未提供来源评分',poster:'',backdrop:'',landscape:'',gallery:[],cast:[],director:'',provider:'AVHub 本地索引',externalIds:{avhub:String(mediaId)},metadataStatus:'unmatched',sourceRecords:[],manualEdits:{},fieldSources:{},metadataUpdatedAt:number(row.updated_at)?new Date(number(row.updated_at)*1000).toLocaleString():'未提供',favorite:flag(row.favorite),progress:durationSeconds>0?Math.min(100,progressSeconds/durationSeconds*100):0,watched:flag(row.watched),lastPlayed:number(row.last_played)*1000,added:number(row.created_at)*1000,fileModifiedAt:row.modified==null?undefined:number(row.modified)*1000,fileSizeBytes:size,folder:path.slice(0,Math.max(path.lastIndexOf('/'),path.lastIndexOf('\\'))),filename,fileState:flag(row.missing)?'missing':'online',technical:{container:text(row.ext).replace(/^\./,'').toUpperCase()||'未提供',video:text(row.video_codec)||'未提供',audio:audio.join(' / ')||'未提供',color:colorDescription,resolution:width&&height?`${width} × ${height}`:'未提供',size:size?`${(size/1024/1024).toFixed(1)} MB`:'未提供'}};
}

export function livePage(value:unknown){
 const row=object(value),page=id(row.page),pages=id(row.pages),total=number(row.total);
 if(!Number.isSafeInteger(total)||total<0||page>pages)throw new Error('分页结果无效');
 return {items:array(row.items),total,page,pages};
}
export function liveRoots(value:unknown){return array(value).map(value=>{const row=object(value);if(row.available!==null&&typeof row.available!=='boolean')throw new Error('目录状态无效');return {id:id(row.id),path:text(row.path),available:row.available};});}
export function liveSeries(value:unknown){const row=object(value);return {id:id(row.id),title:text(row.title),count:number(row.count),availableCount:number(row.available_count)};}
export function liveEpisodes(value:unknown){const row=object(value);return {...livePage(value),id:id(row.id),title:text(row.title),seasons:array(row.seasons).map(value=>{const item=object(value);return {season:item.season===null?null:number(item.season),count:number(item.count)};})};}
export function liveFolders(value:unknown){const row=object(value);return {...livePage(value),items:array(row.items).map(value=>{const item=object(value);return {name:text(item.name),folder:text(item.folder),count:number(item.count)};})};}

export const liveSorts=[['added','添加时间'],['recent','最近播放'],['modified','修改时间'],['name','标题'],['duration','时长'],['resolution','分辨率'],['size','文件大小']] as const;
export function liveSort(sort:string,direction:string){
 if(sort==='added'||sort==='recent')return direction==='asc'?`${sort}_asc`:sort;
 if(sort==='name')return direction==='asc'?'name':'name_desc';
 return `${sort}_${direction}`;
}
