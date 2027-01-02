import type {Media} from '../types/catalog';

declare global {
 interface Window {
  cinemaReadOnly?:{
   read:(id:string,path:string)=>Promise<unknown>;
   mutate?:(method:string,path:string,body?:unknown)=>Promise<unknown>;
   fileOp?:(input:unknown)=>Promise<unknown>;
   chooseFolder?:(kind?:'media'|'screenshots'|'whisper')=>Promise<unknown>;
   mediaAction?:(mediaId:number,action:'reveal'|'open')=>Promise<unknown>;
   appCommand?:(command:'data-folder'|'project-page'|'boss-hide'|'screenshots-folder'|'toggle-fullscreen'|'exit-fullscreen')=>Promise<unknown>;
   dataLocation?:()=>Promise<unknown>;
 setTheme?:(theme:'dark'|'light'|'light-immersive')=>Promise<unknown>;
   exportBackup?:(full?:boolean)=>Promise<unknown>;
   exportNfo?:(options?:boolean|{onlyMatched?:boolean;mediaIds?:number[]})=>Promise<unknown>;
   exportCsv?:()=>Promise<unknown>;
   exportPlaylist?:(id:number,name:string,format?:'m3u8'|'json')=>Promise<unknown>;
   exportClip?:(mediaId:number,start:number,end:number,defaultName?:string,ext?:string)=>Promise<unknown>;
   exportReel?:(mediaId:number,segments:{start:number;end:number}[],defaultName?:string,ext?:string)=>Promise<unknown>;
   exportSubtitle?:(mediaId:number,subtitlePath:string)=>Promise<unknown>;
   importPlaylist?:()=>Promise<unknown>;
   importActorPortraits?:()=>Promise<unknown>;
   importSubtitles?:()=>Promise<unknown>;
   attachSubtitle?:(mediaId:number)=>Promise<unknown>;
   restoreBackup?:()=>Promise<unknown>;
   cancel:(id:string)=>Promise<void>;
   playbackStatus?:()=>Promise<unknown>;
   play?:(mediaId:number,start?:number,paused?:boolean,replace?:boolean,notice?:string,upNext?:string)=>Promise<unknown>;
   showPlayback?:(session:string)=>Promise<unknown>;
   closePlayback?:(session:string)=>Promise<unknown>;
   controlPlayback?:(action:'toggle-pause'|'toggle-mute'|'toggle-pip'|'pip-size'|'pip-corner'|'seek'|'seek-relative'|'bookmark'|'screenshot'|'ab-loop'|'frame-step'|'frame-back-step'|'speed-down'|'speed-up'|'speed-reset'|'brightness'|'contrast'|'saturation'|'gamma'|'sub-delay'|'sub-scale'|'sub-pos'|'audio-delay'|'audio-preset'|'reset-video',session:string,value?:number)=>Promise<unknown>;
   onPlaybackState?:(listener:(value:unknown)=>void)=>()=>void;
   onPlaybackEvent?:(listener:(value:unknown)=>void)=>()=>void;
   onPlaybackClosed?:(listener:(value:unknown)=>void)=>()=>void;
   onBossHide?:(listener:()=>void)=>()=>void;
   onNav?:(listener:(direction:'back'|'forward')=>void)=>()=>void;
   downloadUpdate?:(tag:string,filename:string,sha256?:string)=>Promise<unknown>;
   cancelUpdateDownload?:()=>Promise<unknown>;
   revealDownloadedUpdate?:(filePath:string)=>Promise<unknown>;
   launchDownloadedUpdate?:(filePath:string)=>Promise<unknown>;
   onUpdateDownload?:(listener:(value:unknown)=>void)=>()=>void;
   companion?:(action:'status'|'start'|'stop'|'rotate-pin'|'sync-state',payload?:unknown)=>Promise<unknown>;
   playRemoteStream?:(streamId:number,pickSubtitle?:boolean)=>Promise<unknown>;
   onTvRemote?:(listener:(action:string)=>void)=>()=>void;
   onCompanionAction?:(listener:(action:unknown)=>void)=>()=>void;
  };
 }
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
 const catType=text(row.catalog_media_type);
 const mediaType=(['movie','series','anime','documentary','jav','other'].includes(catType)?catType:kind==='movie'?'movie':'other') as Media['mediaType'];
 const catStatus=text(row.catalog_metadata_status);
 const metadataStatus=(['matched','unmatched','conflict','failed'].includes(catStatus)?catStatus:'unmatched') as Media['metadataStatus'];
 const tags=array(row.tags??[]).map(text),width=number(row.width),height=number(row.height),size=number(row.size);
 const audioTracks=array(row.audio_tracks??[]).flatMap((track,idx)=>{
  const t=object(track);
  const index=typeof t.index==='number'&&Number.isInteger(t.index)&&t.index>=0?t.index:idx;
  return [{index,codec:text(t.codec),language:text(t.language),title:text(t.title)}];
 });
 const audio=audioTracks.map(track=>track.codec).filter(Boolean);
 const embeddedSubtitles=array(row.subtitles??[]).flatMap(track=>{
  const obj=object(track);
  const idx=typeof obj.index==='number'&&Number.isInteger(obj.index)?obj.index:-1;
  if(idx<0)return [];
  return [{index:idx,codec:text(obj.codec),language:text(obj.language),title:text(obj.title)}];
 });
 const color=object(row.video_color??{});
 const colorDescription=[text(color.hdr),text(color.pix_fmt),number(color.bit_depth)?`${number(color.bit_depth)} bit`:'',text(color.transfer),text(color.primaries),text(color.matrix),text(color.range)].filter(Boolean).join(' / ')||'未提供';
 const seriesId=row.series_id===null||row.series_id===undefined?null:id(row.series_id);
 const base={id:`live:media:${mediaId}`,dataOrigin:'live' as const,nativeData:{mediaId,kind,season:row.season==null?null:number(row.season),episode:row.episode==null?null:number(row.episode),seriesId,durationSeconds,progressSeconds,userRating,userNote:text(row.user_note),thumbnailUrl,hasCustomCover:Boolean(row.custom_cover),embeddedSubtitles,audioTracks},title:text(row.title)||filename,originalTitle:'',localizedTitle:text(row.catalog_localized_title),year:number(row.catalog_year),overview:'',duration:Math.round(durationSeconds/60*10)/10,genres:tags,rating:null,ratingSource:'未提供来源评分',poster:'',backdrop:'',landscape:'',gallery:[],cast:[],director:'',provider:'AVHub 本地索引',externalIds:{avhub:String(mediaId)},metadataStatus,sourceRecords:[],manualEdits:{},fieldSources:{},metadataUpdatedAt:number(row.updated_at)?new Date(number(row.updated_at)*1000).toLocaleString():'未提供',favorite:flag(row.favorite),progress:durationSeconds>0?Math.min(100,progressSeconds/durationSeconds*100):0,watched:flag(row.watched),lastPlayed:number(row.last_played)*1000,added:number(row.created_at)*1000,fileModifiedAt:row.modified==null?undefined:number(row.modified)*1000,fileSizeBytes:size,folder:path.slice(0,Math.max(path.lastIndexOf('/'),path.lastIndexOf('\\'))),filename,fileState:flag(row.missing)?'missing' as const:'online' as const,technical:{container:text(row.ext).replace(/^\./,'').toUpperCase()||'未提供',video:text(row.video_codec)||'未提供',audio:audio.join(' / ')||'未提供',color:colorDescription,resolution:width&&height?`${width} × ${height}`:'未提供',size:size?`${(size/1024/1024).toFixed(1)} MB`:'未提供'}};
 if(mediaType==='jav'){
  return {...base,mediaType:'jav',number:text(row.catalog_number),normalizedNumber:text(row.catalog_normalized_number),contentId:'',maker:text(row.catalog_maker),label:'',seriesName:'',actresses:[],actorAliases:{},releaseDate:text(row.catalog_release_date),studio:text(row.catalog_studio),screenshots:[],subtitleInfo:[],partNumber:1,parts:[],trailer:null,nfo:'',cover:''};
 }
 if(mediaType==='series'||mediaType==='anime'){
  return {...base,mediaType,englishTitle:'',seasons:[]};
 }
 return {...base,mediaType};
}

export function livePage(value:unknown){
 const row=object(value),page=id(row.page),pages=id(row.pages),total=number(row.total);
 if(!Number.isSafeInteger(total)||total<0||page>pages)throw new Error('分页结果无效');
 return {items:array(row.items),total,page,pages};
}
export function liveRoots(value:unknown){return array(value).map(value=>{const row=object(value);if(row.available!==null&&typeof row.available!=='boolean')throw new Error('目录状态无效');return {id:id(row.id),path:text(row.path),available:row.available};});}
function liveSeries(value:unknown){const row=object(value);return {id:id(row.id),title:text(row.title),count:number(row.count),availableCount:number(row.available_count)};}
function liveEpisodes(value:unknown){const row=object(value);return {...livePage(value),id:id(row.id),title:text(row.title),seasons:array(row.seasons).map(value=>{const item=object(value);return {season:item.season===null?null:number(item.season),count:number(item.count)};})};}
function liveFolders(value:unknown){const row=object(value);return {...livePage(value),items:array(row.items).map(value=>{const item=object(value);return {name:text(item.name),folder:text(item.folder),count:number(item.count)};})};}
export function liveSort(sort:string,direction:string){
 if(sort==='added')return direction==='asc'?'added_asc':'added';
 if(sort==='recent'||sort==='lastPlayed')return direction==='asc'?'recent_asc':'recent';
 if(sort==='name'||sort==='title')return direction==='asc'?'name':'name_desc';
 if(sort==='releaseDate')return `release_date_${direction}`;
 return `${sort}_${direction}`;
}

export type LiveUpdateDownloadProgress={filename:string;status:'downloading'|'verifying'|'done'|'cancelled'|'error';received:number;total:number;speedBps:number;path?:string;verified?:boolean;error?:string};
export async function downloadLiveUpdate(tag:string,filename:string,sha256?:string){
 const bridge=window.cinemaReadOnly;
 if(!bridge?.downloadUpdate)throw new Error('更新下载桥接尚未就绪');
 return object(await bridge.downloadUpdate(tag,filename,sha256));
}
export async function cancelLiveUpdateDownload(){
 const bridge=window.cinemaReadOnly;
 if(!bridge?.cancelUpdateDownload)return;
 await bridge.cancelUpdateDownload();
}
export async function revealLiveUpdateDownload(filePath:string){
 const bridge=window.cinemaReadOnly;
 if(!bridge?.revealDownloadedUpdate)throw new Error('文件夹桥接尚未就绪');
 await bridge.revealDownloadedUpdate(filePath);
}
export async function launchLiveUpdateInstaller(filePath:string){
 const bridge=window.cinemaReadOnly;
 if(!bridge?.launchDownloadedUpdate)throw new Error('安装程序启动桥接尚未就绪');
 return object(await bridge.launchDownloadedUpdate(filePath));
}
export function subscribeLiveUpdateDownload(listener:(progress:LiveUpdateDownloadProgress)=>void){
 const bridge=window.cinemaReadOnly;
 if(!bridge?.onUpdateDownload)return ()=>{};
 return bridge.onUpdateDownload(raw=>{
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return;
  const o=raw as Record<string,unknown>;
  const status=o.status;
  if(typeof o.filename!=='string'||(status!=='downloading'&&status!=='verifying'&&status!=='done'&&status!=='cancelled'&&status!=='error'))return;
  listener({filename:o.filename,status,received:number(o.received),total:number(o.total),speedBps:number(o.speedBps),...(typeof o.path==='string'?{path:o.path}:{}),...(typeof o.verified==='boolean'?{verified:o.verified}:{}),...(typeof o.error==='string'?{error:o.error}:{})});
 });
}
export async function playLive(mediaId:number,start=0,paused=false,replace=false,notice?:string,upNext?:string){
 const bridge=window.cinemaReadOnly;
 if(!bridge?.play)throw new Error('原生播放桥接尚未就绪');
 const result=object(await bridge.play(mediaId,start,paused,replace,notice,upNext));
 return {session:text(result.session)};
}
export async function showLivePlayback(session:string){
 const bridge=window.cinemaReadOnly;
 if(!bridge?.showPlayback)return;
 await bridge.showPlayback(session);
}
export async function closeLivePlayback(session:string){
 const bridge=window.cinemaReadOnly;
 if(!bridge?.closePlayback)return;
 await bridge.closePlayback(session);
}
export async function controlLivePlayback(action:'toggle-pause'|'toggle-mute'|'toggle-pip'|'pip-size'|'pip-corner'|'seek'|'seek-relative'|'bookmark'|'screenshot'|'ab-loop'|'frame-step'|'frame-back-step'|'speed-down'|'speed-up'|'speed-reset'|'brightness'|'contrast'|'saturation'|'gamma'|'sub-delay'|'sub-scale'|'sub-pos'|'audio-delay'|'audio-preset'|'reset-video',session:string,value?:number){
 const bridge=window.cinemaReadOnly;
 if(!bridge?.controlPlayback)return;
 await bridge.controlPlayback(action,session,value);
}
export type LivePlaylist={id:number;name:string;count:number;revision:number;created_at:number};
export async function mutateLive(method:string,path:string,body?:unknown){
 const bridge=window.cinemaReadOnly;
 if(!bridge?.mutate)throw new Error('个人状态写入桥接尚未就绪');
 return bridge.mutate(method,path,body);
}
export function livePlaylists(value:unknown):LivePlaylist[]{
 return array(value).map(item=>{const row=object(item);return {id:id(row.id),name:text(row.name),count:number(row.count),revision:number(row.revision),created_at:number(row.created_at)};});
}
export function livePlaylistDetail(value:unknown){
 const row=object(value);
 return {...livePage(value),id:id(row.id),name:text(row.name),revision:number(row.revision),count:number(row.count)};
}
export async function setLiveFavorite(mediaId:number,favorite:boolean){return adaptLiveMedia(await mutateLive('PUT',`/api/media/${mediaId}/favorite`,{favorite}));}
export async function setLiveWatched(mediaId:number,watched:boolean){return adaptLiveMedia(await mutateLive('PUT',`/api/media/${mediaId}/watched`,{watched}));}
export async function setLiveRating(mediaId:number,rating:number|null){return adaptLiveMedia(await mutateLive('PATCH',`/api/media/${mediaId}`,{rating}));}
export async function setLiveUserNote(mediaId:number,userNote:string){return adaptLiveMedia(await mutateLive('PATCH',`/api/media/${mediaId}`,{user_note:userNote}));}
export async function createLivePlaylist(name:string,mediaId?:number){return object(await mutateLive('POST','/api/playlists',{name,...(mediaId!==undefined?{media_id:mediaId}:{})}));}
export async function renameLivePlaylist(playlistId:number,name:string){return object(await mutateLive('PATCH',`/api/playlists/${playlistId}?compact=true`,{name}));}
export async function deleteLivePlaylist(playlistId:number){return object(await mutateLive('DELETE',`/api/playlists/${playlistId}`));}
export async function addLivePlaylistItem(playlistId:number,mediaId:number){return object(await mutateLive('POST',`/api/playlists/${playlistId}/items/${mediaId}?compact=true`));}
export async function removeLivePlaylistItem(playlistId:number,mediaId:number,expectedRevision:number){return object(await mutateLive('DELETE',`/api/playlists/${playlistId}/items/${mediaId}?compact=true&expected_revision=${expectedRevision}`));}
export async function removeLivePlaylistItems(playlistId:number,mediaIds:number[],expectedRevision:number){return object(await mutateLive('POST',`/api/playlists/${playlistId}/items/batch`,{action:'remove',media_ids:mediaIds,expected_revision:expectedRevision}));}
export async function reorderLivePlaylistItems(playlistId:number,mediaIds:number[]){return object(await mutateLive('PUT',`/api/playlists/${playlistId}/items`,{media_ids:mediaIds}));}
export type LiveRecycleRecord={id:string;title:string;source:string;status:string;can_restore:boolean};
export function liveRecycleRecords(value:unknown){
 const row=object(value);
 return {...livePage(value),items:array(row.items).map(item=>{const rec=object(item);return {id:text(rec.id),title:text(rec.title),source:text(rec.source),status:text(rec.status),can_restore:Boolean(rec.can_restore)};})};
}
export async function fileOpLive(input:Record<string,unknown>){
 const bridge=window.cinemaReadOnly;
 if(!bridge?.fileOp)throw new Error('文件操作桥接尚未就绪');
 return object(await bridge.fileOp(input));
}
export async function chooseLiveFolder(kind?:'media'|'screenshots'|'whisper'){
 const bridge=window.cinemaReadOnly;
 if(!bridge?.chooseFolder)throw new Error('目录选择桥接尚未就绪');
 const res=object(await bridge.chooseFolder(kind));
 if(res.cancelled)return null;
 return text(res.path);
}
export async function addLiveRoot(path:string){return object(await mutateLive('POST','/api/roots',{path}));}
export async function startLiveScan(rootId?:number){return object(await mutateLive('POST',rootId?`/api/scan?root_id=${rootId}`:'/api/scan'));}
export async function pauseLiveScan(){return object(await mutateLive('POST','/api/scan/pause'));}
export async function resumeLiveScan(){return object(await mutateLive('POST','/api/scan/resume'));}
export async function cancelLiveScan(){return object(await mutateLive('POST','/api/scan/cancel'));}
export async function clearLiveScanErrors(){return object(await mutateLive('POST','/api/scan/clear-errors'));}
export async function retryLiveScanErrors(){return object(await mutateLive('POST','/api/scan/retry-errors'));}
export type LiveScanErrorItem={path:string;message:string};
export type LiveScanErrorSummary={message:string;count:number};
export type LiveScanStatus={status:string;phase:string;scanned:number;total:number;added:number;updated:number;errors:number;errorItems:LiveScanErrorItem[];errorSummary:LiveScanErrorSummary[];message:string;current_file:string;root_id:number|null};
export function liveScanStatus(value:unknown):LiveScanStatus{
 const row=object(value);
 const state=text(row.state)||text(row.status)||'idle';
 const errorList=Array.isArray(row.errors)?row.errors:[];
 const errorItems:LiveScanErrorItem[]=errorList.flatMap(entry=>{
  if(!entry||typeof entry!=='object'||Array.isArray(entry))return [];
  const item=entry as Record<string,unknown>;
  const msg=text(item.message);
  const p=text(item.path);
  return msg||p?[{path:p,message:msg||'未知扫描错误'}]:[];
 });
 const rawSummary=Array.isArray(row.error_summary)?row.error_summary:[];
 const parsedSummary:LiveScanErrorSummary[]=rawSummary.flatMap(entry=>{
  if(!entry||typeof entry!=='object'||Array.isArray(entry))return [];
  const item=entry as Record<string,unknown>;
  const msg=text(item.message);
  const cnt=number(item.count);
  return msg&&cnt>0?[{message:msg,count:cnt}]:[];
 });
 const errorSummary=parsedSummary.length?parsedSummary:Array.from(
  errorItems.reduce((map,item)=>{map.set(item.message,(map.get(item.message)??0)+1);return map;},new Map<string,number>()).entries()
 ).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).map(([message,count])=>({message,count}));
 const errorCount=row.error_count!==undefined?number(row.error_count):typeof row.errors==='number'?row.errors:errorItems.length;
 const firstError=errorItems.length?errorItems[0].message:'';
 return {status:state,phase:text(row.phase)||state,scanned:number(row.processed??row.scanned),total:number(row.total),added:number(row.added),updated:number(row.updated),errors:errorCount,errorItems,errorSummary,message:text(row.message)||firstError,current_file:text(row.current??row.current_file),root_id:row.root_id==null?null:number(row.root_id)};
}
export type LiveMediaQuery={q?:string;view?:string;kind?:'video'|'movie'|'episode';media_type?:'movie'|'series'|'anime'|'documentary'|'jav'|'other';metadata_status?:'matched'|'unmatched'|'conflict'|'failed';genre?:string;exclude_genre?:string;actor?:string;maker?:string;label?:string;series?:string;date_from?:string;favorite?:boolean;watch_status?:'all'|'watched'|'unwatched';rating_filter?:'5'|'4plus'|'rated'|'unrated';format_ext?:string;duration_band?:'short'|'medium'|'long';resolution?:'8K'|'4K'|'QHD'|'FHD'|'HD'|'SD';has_subtitles?:'yes'|'no'|'zh'|'foreign';has_note?:'yes';size_band?:'small'|'medium'|'large'|'huge';hdr_only?:'yes';root_id?:number;folder?:string;recursive?:boolean;page:number;page_size:number;sort:string};
export async function queryLiveMedia(params:LiveMediaQuery,signal:AbortSignal){
 const search=new URLSearchParams({page:String(params.page),page_size:String(params.page_size),sort:params.sort});
 if(params.q)search.set('q',params.q);
 if(params.view)search.set('view',params.view);
 if(params.kind)search.set('kind',params.kind);
 if(params.media_type)search.set('media_type',params.media_type);
 if(params.metadata_status)search.set('metadata_status',params.metadata_status);
 if(params.genre)search.set('genre',params.genre);
 if(params.exclude_genre)search.set('exclude_genre',params.exclude_genre);
 if(params.actor)search.set('actor',params.actor);
 if(params.maker)search.set('maker',params.maker);
 if(params.label)search.set('label',params.label);
 if(params.series)search.set('series',params.series);
 if(params.date_from)search.set('date_from',params.date_from);
 if(params.favorite)search.set('favorite','true');
 if(params.watch_status&&params.watch_status!=='all')search.set('watch_status',params.watch_status);
 if(params.rating_filter)search.set('rating_filter',params.rating_filter);
 if(params.format_ext)search.set('format_ext',params.format_ext);
 if(params.duration_band)search.set('duration_band',params.duration_band);
 if(params.resolution)search.set('resolution',params.resolution);
 if(params.has_subtitles)search.set('has_subtitles',params.has_subtitles);
 if(params.has_note)search.set('has_note',params.has_note);
 if(params.size_band)search.set('size_band',params.size_band);
 if(params.hdr_only)search.set('hdr_only',params.hdr_only);
 if(params.root_id!==undefined){
  search.set('root_id',String(params.root_id));
  if(params.folder)search.set('folder',params.folder);
  if(params.recursive===false)search.set('recursive','false');
 }
 const parsed=livePage(await readLive(`/api/media?${search.toString()}`,signal));
 return {items:parsed.items.map(adaptLiveMedia),total:parsed.total,page:parsed.page,pages:parsed.pages};
}
export type LiveActor={id:string;name:string;category:'jav'|'general';aliases:string[];portrait:string;biography:string;sourceRecords:{provider:string;name:string}[];mediaCount:number;unwatchedCount:number;latestAdded:number};
export type LiveFacets={formats:string[];genres:string[];makers:string[];labels:string[];series:string[];actors:string[]};
export async function fetchLiveActors(signal:AbortSignal):Promise<LiveActor[]>{
 const raw=await readLive('/api/catalog/actors?limit=500',signal);
 if(!raw||typeof raw!=='object'||!Array.isArray((raw as {items?:unknown}).items))return [];
 return ((raw as {items:unknown[]}).items).flatMap(item=>{
  if(!item||typeof item!=='object'||Array.isArray(item))return [];
  const r=item as Record<string,unknown>;
  const name=typeof r.name==='string'?r.name:'';
  if(!name)return [];
  return [{id:`live:actor:${String(r.id??name)}`,name,category:r.category==='jav'?'jav':'general',aliases:Array.isArray(r.aliases)?r.aliases.filter((a):a is string=>typeof a==='string'):[],portrait:typeof r.portrait==='string'?r.portrait:'',biography:typeof r.biography==='string'?r.biography:'',sourceRecords:[],mediaCount:typeof r.media_count==='number'?r.media_count:0,unwatchedCount:typeof r.unwatched_count==='number'?r.unwatched_count:0,latestAdded:typeof r.latest_added==='number'?r.latest_added:0}];
 });
}
export type LiveMediaVersion={id:number;title:string;name:string;ext:string;size:number;duration:number;width:number;height:number;video_codec:string};
export async function fetchLiveMediaVersions(mediaId:number,signal:AbortSignal=new AbortController().signal):Promise<LiveMediaVersion[]>{
 const raw=object(await readLive(`/api/media/${mediaId}/versions`,signal));
 return array(raw.items??[]).flatMap(item=>{
  if(!item||typeof item!=='object'||Array.isArray(item))return [];
  const o=item as Record<string,unknown>;
  if(typeof o.id!=='number')return [];
  return [{id:o.id,title:text(o.title),name:text(o.name),ext:text(o.ext),size:number(o.size),duration:number(o.duration),width:number(o.width),height:number(o.height),video_codec:text(o.video_codec)}];
 });
}
export async function fetchLiveRelatedMedia(mediaId:number,limit=10,signal:AbortSignal=new AbortController().signal):Promise<Media[]>{
 const raw=object(await readLive(`/api/media/${mediaId}/related?limit=${Math.max(1,Math.min(24,limit))}`,signal));
 return array(raw.items??[]).flatMap(item=>{
  if(!item||typeof item!=='object'||Array.isArray(item))return [];
  const rec=item as Record<string,unknown>;
  try{
   const adapted=adaptLiveMedia(rec);
   const reason=typeof rec.related_reason==='string'?rec.related_reason.trim():'';
   if(reason&&adapted.nativeData)adapted.nativeData={...adapted.nativeData,relatedReason:reason};
   return [adapted];
  }catch{return [];}
 });
}
export async function setLiveActorPortrait(actorId:number,dataUrl:string){
 const res=object(await mutateLive('PUT',`/api/catalog/actors/${actorId}/portrait`,{dataUrl}));
 portraitCache.set(`/actor-portraits/${actorId}`,dataUrl);
 return res;
}
const portraitCache=new Map<string,string>();
const MAX_CONCURRENT_PORTRAIT=8;
const portraitQueue:(()=>void)[]=[];
let activePortraitCount=0;
function runPortraitSlot<T>(task:()=>Promise<T>):Promise<T>{
 return new Promise<T>((resolve,reject)=>{
  const start=()=>{
   activePortraitCount++;
   void task().then(resolve,reject).finally(()=>{
    activePortraitCount=Math.max(0,activePortraitCount-1);
    const next=portraitQueue.shift();
    if(next)next();
   });
  };
  if(activePortraitCount<MAX_CONCURRENT_PORTRAIT)start();
  else portraitQueue.push(start);
 });
}
export function getCachedLivePortrait(path?:string){
 if(!path||!path.startsWith('/actor-portraits/'))return '';
 return portraitCache.get(path)??'';
}
export async function loadLivePortrait(path:string,signal:AbortSignal){
 if(!path.startsWith('/actor-portraits/'))return '';
 const cached=portraitCache.get(path);
 if(cached)return cached;
 return runPortraitSlot(async()=>{
  if(signal.aborted)return '';
  const hit=portraitCache.get(path);
  if(hit)return hit;
  const dataUrl=await readLive(path,signal);
  if(typeof dataUrl==='string'&&dataUrl.startsWith('data:image/')){
   if(portraitCache.size>400)portraitCache.clear();
   portraitCache.set(path,dataUrl);
   return dataUrl;
  }
  return '';
 });
}
const galleryCache=new Map<string,string>();
export async function listLiveGallery(mediaId:number,signal:AbortSignal):Promise<string[]>{
 const raw=object(await readLive(`/api/media/${mediaId}/gallery`,signal));
 return array(raw.items??[]).filter((x):x is string=>typeof x==='string'&&x.startsWith('/gallery/'));
}
export async function uploadLiveGalleryImage(mediaId:number,dataUrl:string){
 return object(await mutateLive('POST',`/api/media/${mediaId}/gallery`,{dataUrl}));
}
export async function loadLiveGalleryImage(path:string,signal:AbortSignal){
 if(!path.startsWith('/gallery/'))return '';
 const cached=galleryCache.get(path);
 if(cached)return cached;
 const dataUrl=await readLive(path,signal);
 if(typeof dataUrl==='string'&&dataUrl.startsWith('data:image/')){
  if(galleryCache.size>200)galleryCache.clear();
  galleryCache.set(path,dataUrl);
  return dataUrl;
 }
 return '';
}
export async function addLiveActorAlias(actorId:number,alias:string){
 return object(await mutateLive('POST',`/api/catalog/actors/${actorId}/aliases`,{alias}));
}
export type LiveActorCostar={id:number;name:string;category:'jav'|'general';portrait:string;sharedCount:number};
export async function fetchLiveActorCostars(actorId:number,limit=12,signal?:AbortSignal):Promise<LiveActorCostar[]>{
 const raw=object(await readLive(`/api/catalog/actors/${actorId}/costars?limit=${limit}`,signal??new AbortController().signal));
 const items=Array.isArray(raw.items)?raw.items:[];
 return items.flatMap(entry=>{
  if(!entry||typeof entry!=='object'||Array.isArray(entry))return [];
  const o=entry as Record<string,unknown>;
  const id=number(o.id);
  const name=text(o.name);
  if(!id||!name)return [];
  return [{id,name,category:o.category==='jav'?'jav':'general',portrait:text(o.portrait),sharedCount:number(o.shared_count)}];
 });
}
export async function updateLiveActor(actorId:number,payload:{biography?:string;category?:'jav'|'general';aliases?:string[]}){
 return object(await mutateLive('PATCH',`/api/catalog/actors/${actorId}`,payload));
}
export async function mergeLiveActor(targetId:number,sourceId:number){
 return object(await mutateLive('POST',`/api/catalog/actors/${targetId}/merge`,{source_id:sourceId}));
}
export type LiveGlobalBookmark={id:number;media_id:number;position:number;end_position:number|null;label:string;tag:string;created_at:number;media_title:string;missing:boolean;duration:number;thumb_url:string};
export async function listAllLiveBookmarks(signal?:AbortSignal):Promise<LiveGlobalBookmark[]>{
 const raw=object(await readLive('/api/bookmarks?limit=200',signal??new AbortController().signal));
 return Array.isArray(raw.items)?raw.items.flatMap(item=>{
  if(!item||typeof item!=='object'||Array.isArray(item))return [];
  const o=item as Record<string,unknown>;
  const id=typeof o.id==='number'?o.id:0;
  const media_id=typeof o.media_id==='number'?o.media_id:0;
  if(id<=0||media_id<=0)return [];
  const endPos=typeof o.end_position==='number'&&Number.isFinite(o.end_position)&&o.end_position>0?o.end_position:null;
  return [{id,media_id,position:typeof o.position==='number'?o.position:0,end_position:endPos,label:text(o.label),tag:text(o.tag),created_at:typeof o.created_at==='number'?o.created_at:0,media_title:text(o.media_title)||`视频 #${media_id}`,missing:Boolean(o.missing),duration:typeof o.duration==='number'?o.duration:0,thumb_url:text(o.thumb_url)}];
 }):[];
}
export async function fetchLiveFacets(signal:AbortSignal):Promise<LiveFacets>{
 const raw=await readLive('/api/catalog/facets',signal);
 const arr=(v:unknown)=>Array.isArray(v)?v.filter((x):x is string=>typeof x==='string'):[];
 const obj=(raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{}) as Record<string,unknown>;
 return {formats:arr(obj.formats),genres:arr(obj.genres),makers:arr(obj.makers),labels:arr(obj.labels),series:arr(obj.series),actors:arr(obj.actors)};
}
export async function listLiveFolders(rootId:number,folder:string,signal:AbortSignal){
 const search=new URLSearchParams({page:'1',page_size:'48'});
 if(folder)search.set('folder',folder);
 return liveFolders(await readLive(`/api/roots/${rootId}/folders?${search.toString()}`,signal)).items;
}
const bookmarkThumbCache=new Map<string,string>();
export type LiveBookmark={id:number;media_id:number;position:number;end_position:number|null;label:string;tag:string;created_at:number;thumb_url:string};
export type LiveChapter={index:number;title:string;start:number;end:number};
export async function listLiveChapters(mediaId:number,signal?:AbortSignal):Promise<LiveChapter[]>{
 const res=object(await readLive(`/api/media/${mediaId}/chapters`,signal??new AbortController().signal));
 return array(res.items).map((raw,i)=>{const row=object(raw);return {index:number(row.index,i),title:text(row.title)||`章节 ${i+1}`,start:number(row.start),end:number(row.end)};});
}
export async function listLiveBookmarks(mediaId:number,signal?:AbortSignal):Promise<LiveBookmark[]>{
 const raw=object(await readLive(`/api/media/${mediaId}/bookmarks`,signal??new AbortController().signal));
 return Array.isArray(raw.items)?raw.items.flatMap(item=>{
  if(!item||typeof item!=='object'||Array.isArray(item))return [];
  const o=item as Record<string,unknown>;
  if(typeof o.id!=='number'||typeof o.position!=='number')return [];
  const mid=typeof o.media_id==='number'?o.media_id:mediaId;
  const thumbUrl=typeof o.thumb_url==='string'&&o.thumb_url.startsWith('/bookmark-thumbs/')?o.thumb_url:`/bookmark-thumbs/${mid}/${o.id}`;
  const endPos=typeof o.end_position==='number'&&Number.isFinite(o.end_position)&&o.end_position>0?o.end_position:null;
  return [{id:o.id,media_id:mid,position:o.position,end_position:endPos,label:text(o.label),tag:text(o.tag),created_at:number(o.created_at),thumb_url:thumbUrl}];
 }):[];
}
export async function addLiveBookmark(mediaId:number,position:number,label:string,options?:{end_position?:number|null;tag?:string}):Promise<LiveBookmark>{
 const o=object(await mutateLive('POST',`/api/media/${mediaId}/bookmarks`,{position,label,...(options?.end_position!=null?{end_position:options.end_position}:{}),...(options?.tag?{tag:options.tag}:{})}));
 const bmId=id(o.id);
 const thumbUrl=typeof o.thumb_url==='string'&&o.thumb_url.startsWith('/bookmark-thumbs/')?o.thumb_url:`/bookmark-thumbs/${mediaId}/${bmId}`;
 const endPos=typeof o.end_position==='number'&&Number.isFinite(o.end_position)&&o.end_position>0?o.end_position:null;
 return {id:bmId,media_id:mediaId,position:number(o.position),end_position:endPos,label:text(o.label),tag:text(o.tag),created_at:number(o.created_at),thumb_url:thumbUrl};
}
export async function updateLiveBookmark(mediaId:number,bookmarkId:number,label:string,options?:{end_position?:number|null;tag?:string}):Promise<LiveBookmark>{
 const o=object(await mutateLive('PATCH',`/api/media/${mediaId}/bookmarks/${bookmarkId}`,{label,...(options&&'end_position' in options?{end_position:options.end_position}:{}),...(options?.tag!==undefined?{tag:options.tag}:{})}));
 const bmId=id(o.id);
 const thumbUrl=typeof o.thumb_url==='string'&&o.thumb_url.startsWith('/bookmark-thumbs/')?o.thumb_url:`/bookmark-thumbs/${mediaId}/${bmId}`;
 const endPos=typeof o.end_position==='number'&&Number.isFinite(o.end_position)&&o.end_position>0?o.end_position:null;
 return {id:bmId,media_id:mediaId,position:number(o.position),end_position:endPos,label:text(o.label),tag:text(o.tag),created_at:number(o.created_at),thumb_url:thumbUrl};
}
export async function deleteLiveBookmark(mediaId:number,bookmarkId:number){
 bookmarkThumbCache.delete(`/bookmark-thumbs/${mediaId}/${bookmarkId}`);
 return object(await mutateLive('DELETE',`/api/media/${mediaId}/bookmarks/${bookmarkId}`));
}
export async function loadLiveBookmarkThumb(path:string,signal:AbortSignal):Promise<string>{
 if(!path.startsWith('/bookmark-thumbs/'))return '';
 const cached=bookmarkThumbCache.get(path);
 if(cached)return cached;
 const dataUrl=await readLive(path,signal);
 if(typeof dataUrl==='string'&&dataUrl.startsWith('data:image/')){
  if(bookmarkThumbCache.size>200)bookmarkThumbCache.clear();
  bookmarkThumbCache.set(path,dataUrl);
  return dataUrl;
 }
 return '';
}
export type LiveLibraryStats={total_items:number;total_bytes:number;total_duration_seconds:number;watched_count:number;favorite_count:number;in_progress_count:number;matched_count:number;watched_hours:number;resolutions:{key:string;label:string;count:number}[];formats:{ext:string;count:number}[];top_tags:{tag:string;count:number}[];top_actors:{id:number;name:string;count:number}[];media_types:{type:string;count:number}[];monthly_activity:{month:string;count:number;hours:number}[];daily_activity:{date:string;count:number;hours:number}[];yearly_heatmap:{date:string;count:number}[];watched_actors:{id:number;name:string;count:number;hours:number}[];watched_tags:{tag:string;count:number}[];watched_makers:{maker:string;count:number}[];hourly_activity:{hour:number;count:number}[];top_rated:{id:number;title:string;rating:number;duration:number;favorite:boolean}[];completeness:{unmatched:number;missing_cover:number;missing_overview:number;missing_actors:number;missing_subtitles:number}};
export async function fetchLiveLibraryStats(signal?:AbortSignal):Promise<LiveLibraryStats>{
 const raw=object(await readLive('/api/library/stats',signal??new AbortController().signal));
 const list=<T,>(v:unknown,map:(o:Record<string,unknown>)=>T|null)=>Array.isArray(v)?v.flatMap(it=>{if(!it||typeof it!=='object'||Array.isArray(it))return [];const mapped=map(it as Record<string,unknown>);return mapped?[mapped]:[];}):[];
 return {
  total_items:number(raw.total_items),
  total_bytes:number(raw.total_bytes),
  total_duration_seconds:number(raw.total_duration_seconds),
  watched_count:number(raw.watched_count),
  favorite_count:number(raw.favorite_count),
  in_progress_count:number(raw.in_progress_count),
  matched_count:number(raw.matched_count),
  watched_hours:number(raw.watched_hours),
  resolutions:list(raw.resolutions,o=>({key:text(o.key),label:text(o.label),count:number(o.count)})),
  formats:list(raw.formats,o=>({ext:text(o.ext),count:number(o.count)})),
  top_tags:list(raw.top_tags,o=>({tag:text(o.tag),count:number(o.count)})),
  top_actors:list(raw.top_actors,o=>typeof o.id==='number'?{id:o.id,name:text(o.name),count:number(o.count)}:null),
  media_types:list(raw.media_types,o=>({type:text(o.type),count:number(o.count)})),
  monthly_activity:list(raw.monthly_activity,o=>({month:text(o.month),count:number(o.count),hours:number(o.hours)})),
  daily_activity:list(raw.daily_activity,o=>({date:text(o.date),count:number(o.count),hours:number(o.hours)})),
  yearly_heatmap:list(raw.yearly_heatmap,o=>({date:text(o.date),count:number(o.count)})),
  watched_actors:list(raw.watched_actors,o=>typeof o.id==='number'?{id:o.id,name:text(o.name),count:number(o.count),hours:number(o.hours)}:null),
  watched_tags:list(raw.watched_tags,o=>({tag:text(o.tag),count:number(o.count)})),
  watched_makers:list(raw.watched_makers,o=>({maker:text(o.maker),count:number(o.count)})),
  hourly_activity:list(raw.hourly_activity,o=>({hour:number(o.hour),count:number(o.count)})),
  top_rated:list(raw.top_rated,o=>typeof o.id==='number'?{id:o.id,title:text(o.title),rating:number(o.rating),duration:number(o.duration),favorite:o.favorite===true}:null),
  completeness:(()=>{const c=raw.completeness&&typeof raw.completeness==='object'&&!Array.isArray(raw.completeness)?raw.completeness as Record<string,unknown>:{};return {unmatched:number(c.unmatched),missing_cover:number(c.missing_cover),missing_overview:number(c.missing_overview),missing_actors:number(c.missing_actors),missing_subtitles:number(c.missing_subtitles)};})(),
 };
}
export async function fetchLiveIncompleteMedia(kind:'unmatched'|'cover'|'overview'|'actors'|'anomalous',limit=60,signal:AbortSignal=new AbortController().signal):Promise<Media[]>{
 const raw=object(await readLive(`/api/library/incomplete?kind=${kind}&limit=${Math.max(1,Math.min(120,limit))}`,signal));
 return array(raw.items??[]).flatMap(item=>{
  if(!item||typeof item!=='object'||Array.isArray(item))return [];
  try{return [adaptLiveMedia(item as Record<string,unknown>)];}catch{return [];}
 });
}
export type LiveTagCount={tag:string;count:number};
export async function fetchLiveLibraryTags(signal:AbortSignal=new AbortController().signal):Promise<LiveTagCount[]>{
 const raw=object(await readLive('/api/library/tags',signal));
 return array(raw.items??[]).flatMap(item=>{
  if(!item||typeof item!=='object'||Array.isArray(item))return [];
  const o=item as Record<string,unknown>;
  return typeof o.tag==='string'&&o.tag?[{tag:o.tag,count:number(o.count)}]:[];
 });
}
export async function renameLiveLibraryTag(source:string,target:string){
 return object(await mutateLive('POST','/api/library/tags/rename',{source,target}));
}
export async function deleteLiveLibraryTag(tag:string){
 return object(await mutateLive('POST','/api/library/tags/delete',{tag}));
}
export async function autoTagLiveLibrarySpecs(){
 return object(await mutateLive('POST','/api/library/tags/auto-specs'));
}
export async function applyLiveTagRule(keyword:string,tag:string,scope:'all'|'filename'|'path'|'title'='all',preview=true){
 return object(await mutateLive('POST','/api/library/tags/apply-rule',{keyword,tag,scope,preview}));
}
export type LiveLargestItem={id:number;title:string;name:string;path:string;root_id:number|null;ext:string;size:number;duration:number;width:number;height:number;video_codec:string;watched:boolean;favorite:boolean;bitrate_mbps:number};
export type LiveJournalItem={id:number;title:string;name:string;duration:number;progress:number;watched:boolean;favorite:boolean;rating:number|null;user_note:string;played_at:string;width:number;height:number;ext:string};
export type LiveJournalDay={date:string;count:number;total_duration_seconds:number;items:LiveJournalItem[]};
export async function fetchLiveJournalByDate(date:string,signal?:AbortSignal):Promise<LiveJournalDay>{
 const raw=object(await readLive(`/api/library/journal?date=${encodeURIComponent(date)}`,signal??new AbortController().signal));
 const items=array(raw.items??[]).flatMap(entry=>{
  if(!entry||typeof entry!=='object'||Array.isArray(entry))return [];
  const o=entry as Record<string,unknown>;
  if(typeof o.id!=='number')return [];
  return [{id:o.id,title:text(o.title),name:text(o.name),duration:number(o.duration),progress:number(o.progress),watched:Boolean(o.watched),favorite:Boolean(o.favorite),rating:typeof o.rating==='number'?o.rating:null,user_note:text(o.user_note),played_at:text(o.played_at),width:number(o.width),height:number(o.height),ext:text(o.ext)}];
 });
 return {date:text(raw.date)||date,count:number(raw.count,items.length),total_duration_seconds:number(raw.total_duration_seconds),items};
}
export type LivePreviewCacheStats={hover_previews:{files:number;bytes:number};storyboards:{files:number;bytes:number};thumbs:{files:number;bytes:number};hd_thumbs:{files:number;bytes:number};gallery:{files:number;bytes:number};native_captures:{files:number;bytes:number};ai_temp:{files:number;bytes:number}};
export async function reingestLiveSidecar(mediaId:number){
 return object(await mutateLive('POST',`/api/media/${mediaId}/reingest-sidecar`));
}
export async function reingestLiveRootSidecars(rootId:number){
 return object(await mutateLive('POST',`/api/roots/${rootId}/reingest-sidecars`));
}
export async function fetchLivePreviewCache(signal?:AbortSignal):Promise<LivePreviewCacheStats>{
 const raw=object(await readLive('/api/storage/preview-cache',signal??new AbortController().signal));
 const bucket=(v:unknown)=>{const o=v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};return {files:number(o.files),bytes:number(o.bytes)};};
 return {hover_previews:bucket(raw.hover_previews),storyboards:bucket(raw.storyboards),thumbs:bucket(raw.thumbs),hd_thumbs:bucket(raw.hd_thumbs),gallery:bucket(raw.gallery),native_captures:bucket(raw.native_captures),ai_temp:bucket(raw.ai_temp)};
}
export type LiveAutoBackupItem={name:string;size:number;modified:number};
export type LiveAutoBackupStatus={retention:number;today_done:boolean;total_bytes:number;items:LiveAutoBackupItem[]};
export async function fetchLiveAutoBackups(signal?:AbortSignal):Promise<LiveAutoBackupStatus>{
 const raw=object(await readLive('/api/backup/auto',signal??new AbortController().signal));
 const items=array(raw.items??[]).flatMap(v=>{
  const o=object(v);
  const name=text(o.name);
  return name?[{name,size:number(o.size),modified:number(o.modified)}]:[];
 });
 return {retention:number(raw.retention,7),today_done:Boolean(raw.today_done),total_bytes:number(raw.total_bytes),items};
}
export async function runLiveAutoBackup(force=false){
 return object(await mutateLive('POST',force?'/api/backup/auto?force=true':'/api/backup/auto'));
}
export async function clearLivePreviewCache(){
 return object(await mutateLive('POST','/api/storage/preview-cache/clear'));
}
export async function fetchLiveLargestMedia(watchStatus:'all'|'watched'|'unwatched'='all',rootId?:number,limit=50,signal:AbortSignal=new AbortController().signal,mode:'largest'|'short'='largest'):Promise<{items:LiveLargestItem[];total_bytes:number}>{
 const qs=new URLSearchParams({watch_status:watchStatus,limit:String(Math.max(1,Math.min(100,limit))),mode});
 if(rootId!==undefined)qs.set('root_id',String(rootId));
 const raw=object(await readLive(`/api/library/largest?${qs.toString()}`,signal));
 const items=array(raw.items??[]).flatMap(item=>{
  if(!item||typeof item!=='object'||Array.isArray(item))return [];
  const o=item as Record<string,unknown>;
  if(typeof o.id!=='number')return [];
  return [{id:o.id,title:text(o.title),name:text(o.name),path:text(o.path),root_id:typeof o.root_id==='number'?o.root_id:null,ext:text(o.ext),size:number(o.size),duration:number(o.duration),width:number(o.width),height:number(o.height),video_codec:text(o.video_codec),watched:Boolean(o.watched),favorite:Boolean(o.favorite),bitrate_mbps:number(o.bitrate_mbps)}];
 });
 return {items,total_bytes:number(raw.total_bytes)};
}
export type LiveDuplicateItem={id:number;title:string;name:string;path:string;ext:string;size:number;duration:number;width:number;height:number;resolution:string;video_codec:string;audio_codec:string;bitrate_mbps:number;subtitle_count:number;number:string;recommended:boolean};
export type LiveDuplicateGroup={reason:string;label:string;reclaimable_bytes:number;items:LiveDuplicateItem[]};
export type LiveDuplicatesReport={groups:LiveDuplicateGroup[];total_groups:number;total_items:number;reclaimable_bytes:number};
export async function fetchLiveDuplicates(signal?:AbortSignal):Promise<LiveDuplicatesReport>{
 const raw=object(await readLive('/api/library/duplicates',signal??new AbortController().signal));
 const groups=Array.isArray(raw.groups)?raw.groups.flatMap(g=>{
  if(!g||typeof g!=='object'||Array.isArray(g))return [];
  const obj=g as Record<string,unknown>;
  const items=Array.isArray(obj.items)?obj.items.flatMap(it=>{
   if(!it||typeof it!=='object'||Array.isArray(it))return [];
   const r=it as Record<string,unknown>;
   if(typeof r.id!=='number')return [];
   return [{id:r.id,title:text(r.title),name:text(r.name),path:text(r.path),ext:text(r.ext),size:number(r.size),duration:number(r.duration),width:number(r.width),height:number(r.height),resolution:text(r.resolution),video_codec:text(r.video_codec),audio_codec:text(r.audio_codec),bitrate_mbps:number(r.bitrate_mbps),subtitle_count:number(r.subtitle_count),number:text(r.number),recommended:Boolean(r.recommended)}];
  }):[];
  return items.length>=2?[{reason:text(obj.reason),label:text(obj.label),reclaimable_bytes:number(obj.reclaimable_bytes),items}]:[];
 }):[];
 return {groups,total_groups:number(raw.total_groups),total_items:number(raw.total_items),reclaimable_bytes:number(raw.reclaimable_bytes)};
}
export type LivePlaybackState={source:string;audio:number|null;subtitle:string|null;delay:number;externalSubtitles:{name:string;path:string}[]};
export function formatBytes(bytes:number,empty=''):string{
 if(!Number.isFinite(bytes)||bytes<=0)return empty;
 const units=['B','KB','MB','GB','TB'];
 let v=bytes,i=0;
 while(v>=1024&&i<units.length-1){v/=1024;i++;}
 return `${v.toFixed(v>=10||i===0?0:1)} ${units[i]}`;
}
export function formatClock(sec:number):string{
 const t=Math.max(0,Math.floor(sec)),h=Math.floor(t/3600),min=Math.floor((t%3600)/60),s=t%60;
 return h>0?`${h}:${String(min).padStart(2,'0')}:${String(s).padStart(2,'0')}`:`${String(min).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
}
export function detectSubtitleLang(text:string):{code:'bilingual'|'zh'|'ja'|'en';label:string}|null{
 const s=text.toLowerCase();
 if(/双语|中英|中日|chs[._&+-]?(eng|jpn)|zh[._&+-]?(en|ja)|bilingual/.test(s))return {code:'bilingual',label:'双语'};
 if(/cht|zh[-_]?tw|zh[-_]?hk|traditional|繁/.test(s))return {code:'zh',label:'繁中'};
 if(/chs|zh[-_]?cn|chi|zho|sc|简|中字|中文/.test(s))return {code:'zh',label:'简中'};
 if(/jpn|jap|ja\b|日字|日语|日文/.test(s))return {code:'ja',label:'日语'};
 if(/eng|en\b|英字|英语|英文/.test(s))return {code:'en',label:'英语'};
 return null;
}
export async function getLivePlaybackState(mediaId:number,signal?:AbortSignal):Promise<LivePlaybackState>{
 const raw=object(await readLive(`/api/media/${mediaId}/playback-state`,signal??new AbortController().signal));
 const externalSubtitles=Array.isArray(raw.external_subtitles)?raw.external_subtitles.flatMap(item=>{
  if(!item||typeof item!=='object'||Array.isArray(item))return [];
  const obj=item as Record<string,unknown>;
  if(typeof obj.path!=='string'||!obj.path)return [];
  return [{name:typeof obj.name==='string'&&obj.name?obj.name:obj.path.split(/[\\/]/).at(-1)||obj.path,path:obj.path}];
 }):[];
 return {source:text(raw.source),audio:typeof raw.audio==='number'?raw.audio:null,subtitle:typeof raw.subtitle==='string'?raw.subtitle:null,delay:typeof raw.delay==='number'?raw.delay:0,externalSubtitles};
}
export async function patchLivePlaybackState(mediaId:number,source:string,changes:{audio?:number|null;subtitle?:string|null;delay?:number}){
 return object(await mutateLive('PATCH',`/api/media/${mediaId}/playback-state`,{source,changes}));
}
const hoverPreviewCache=new Map<number,string[]>();
export async function fetchLiveHoverPreview(mediaId:number,signal:AbortSignal):Promise<string[]>{
 const cached=hoverPreviewCache.get(mediaId);
 if(cached)return cached;
 const raw=object(await readLive(`/api/media/${mediaId}/hover-preview`,signal));
 const frames=Array.isArray(raw.frames)?raw.frames.filter((x):x is string=>typeof x==='string'&&x.startsWith('data:image/')):[];
 if(frames.length){
  if(hoverPreviewCache.size>80){const oldest=hoverPreviewCache.keys().next().value;if(oldest!==undefined)hoverPreviewCache.delete(oldest);}
  hoverPreviewCache.set(mediaId,frames);
 }
 return frames;
}
export type LiveCoverCandidate={seconds:number;label:string;dataUrl:string};
export async function fetchLiveCoverCandidates(mediaId:number,at?:number,signal?:AbortSignal,count?:number):Promise<{duration:number;frames:LiveCoverCandidate[]}>{
 const params=new URLSearchParams();
 if(typeof at==='number'&&Number.isFinite(at)&&at>=0)params.set('at',String(Number(at.toFixed(2))));
 if(typeof count==='number'&&Number.isInteger(count)&&count>=4&&count<=16)params.set('count',String(count));
 const qs=params.toString()?`?${params.toString()}`:'';
 const raw=object(await readLive(`/api/media/${mediaId}/cover-candidates${qs}`,signal??new AbortController().signal));
 const frames=Array.isArray(raw.frames)?raw.frames.flatMap(item=>{
  if(!item||typeof item!=='object'||Array.isArray(item))return [];
  const obj=item as Record<string,unknown>;
  if(typeof obj.seconds!=='number'||typeof obj.label!=='string'||typeof obj.dataUrl!=='string'||!obj.dataUrl.startsWith('data:image/'))return [];
  return [{seconds:obj.seconds,label:obj.label,dataUrl:obj.dataUrl}];
 }):[];
 return {duration:typeof raw.duration==='number'&&Number.isFinite(raw.duration)?raw.duration:0,frames};
}
export async function setLiveCover(mediaId:number,dataUrl:string){return adaptLiveMedia(await mutateLive('PUT',`/api/media/${mediaId}/cover`,{dataUrl}));}
export async function toUploadableCoverDataUrl(dataUrl:string):Promise<string|null>{
 if(/^data:image\/(jpeg|png);base64,/.test(dataUrl))return dataUrl;
 if(!dataUrl.startsWith('data:image/')&&!dataUrl.startsWith('blob:'))return null;
 const img=new Image();
 img.src=dataUrl;
 await img.decode().catch(()=>null);
 if(!img.naturalWidth||!img.naturalHeight)return null;
 const canvas=document.createElement('canvas');
 canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
 const ctx=canvas.getContext('2d');
 if(!ctx)return null;
 ctx.drawImage(img,0,0);
 const converted=canvas.toDataURL('image/jpeg',0.92);
 return /^data:image\/jpeg;base64,/.test(converted)?converted:null;
}
export async function resetLiveCover(mediaId:number){return adaptLiveMedia(await mutateLive('DELETE',`/api/media/${mediaId}/cover`));}
export async function clearLiveHistory(mediaId:number){return adaptLiveMedia(await mutateLive('DELETE',`/api/media/${mediaId}/history`));}
export async function clearAllLiveHistory(){return object(await mutateLive('DELETE','/api/history'));}
export async function removeLiveRoot(rootId:number){return object(await mutateLive('DELETE',`/api/roots/${rootId}`));}
export async function relocateLiveRoot(rootId:number,path:string){return object(await mutateLive('POST',`/api/roots/${rootId}/relocate`,{path}));}
export type LiveBatchPayload={media_ids:number[];changes?:{kind?:'video'|'movie'|'episode';series_title?:string;season?:number;rating?:number|null};favorite?:boolean;watched?:boolean;add_tags?:string[];remove_tags?:string[];catalog_media_type?:'movie'|'series'|'anime'|'documentary'|'jav'|'other';maker?:string;label?:string;year?:number};
export async function batchLiveLibrary(payload:LiveBatchPayload){return object(await mutateLive('POST','/api/library/batch',payload));}
export async function listLiveSeries(q:string,page:number,signal:AbortSignal){
 const search=new URLSearchParams({page:String(page),page_size:'24'});
 if(q)search.set('q',q);
 const parsed=livePage(await readLive(`/api/series?${search.toString()}`,signal));
 return {items:parsed.items.map(liveSeries),total:parsed.total,page:parsed.page,pages:parsed.pages};
}
export async function loadLiveSeriesDetail(seriesId:number,season:string|null,page:number,signal:AbortSignal){
 const search=new URLSearchParams({page:String(page),page_size:'48'});
 if(season!==null)search.set('season',season);
 const detail=liveEpisodes(await readLive(`/api/series/${seriesId}?${search.toString()}`,signal));
 return {...detail,items:detail.items.map(adaptLiveMedia)};
}
export async function getNextLiveEpisode(mediaId:number,signal:AbortSignal){
 const row=object(await readLive(`/api/media/${mediaId}/next`,signal));
 return row.next?adaptLiveMedia(row.next):null;
}
export async function getLiveSiblings(mediaId:number,scope:'directory'|'series',signal:AbortSignal){
 const row=object(await readLive(`/api/media/${mediaId}/siblings?page_size=1&scope=${scope}`,signal));
 return {previous:row.previous?adaptLiveMedia(row.previous):null,next:row.next?adaptLiveMedia(row.next):null,scope:text(row.scope)||scope};
}
export async function exportLiveBackup(full=false){
 const bridge=window.cinemaReadOnly;
 if(!bridge?.exportBackup)throw new Error('备份导出桥接尚未就绪');
 return object(await bridge.exportBackup(full));
}
export async function exportLiveNfo(options:boolean|{onlyMatched?:boolean;mediaIds?:number[]}=false){
 const bridge=window.cinemaReadOnly;
 if(!bridge?.exportNfo)throw new Error('NFO 导出桥接尚未就绪');
 return object(await bridge.exportNfo(options));
}
export async function exportLiveCsv(){
 const bridge=window.cinemaReadOnly;
 if(!bridge?.exportCsv)throw new Error('CSV 导出桥接尚未就绪');
 return object(await bridge.exportCsv());
}
export async function exportLivePlaylist(playlistId:number,name:string,format:'m3u8'|'json'='m3u8'){
 const bridge=window.cinemaReadOnly;
 if(!bridge?.exportPlaylist)throw new Error('片单导出桥接尚未就绪');
 return object(await bridge.exportPlaylist(playlistId,name,format));
}
export async function exportLiveClip(mediaId:number,start:number,end:number,defaultName?:string,ext?:string){
 const bridge=window.cinemaReadOnly;
 if(!bridge?.exportClip)throw new Error('无损片段导出桥接尚未就绪');
 return object(await bridge.exportClip(mediaId,start,end,defaultName,ext));
}
export async function exportLiveReel(mediaId:number,segments:{start:number;end:number}[],defaultName?:string,ext?:string){
 const bridge=window.cinemaReadOnly;
 if(!bridge?.exportReel)throw new Error('无损合集导出桥接尚未就绪');
 return object(await bridge.exportReel(mediaId,segments,defaultName,ext));
}
export async function importLivePlaylist(){
 const bridge=window.cinemaReadOnly;
 if(!bridge?.importPlaylist)throw new Error('片单导入桥接尚未就绪');
 return object(await bridge.importPlaylist());
}
export async function importLiveActorPortraits(){
 const bridge=window.cinemaReadOnly;
 if(!bridge?.importActorPortraits)throw new Error('演员头像导入桥接尚未就绪');
 return object(await bridge.importActorPortraits());
}
export async function importLiveSubtitles(){
 const bridge=window.cinemaReadOnly;
 if(!bridge?.importSubtitles)throw new Error('外挂字幕批量匹配桥接尚未就绪');
 return object(await bridge.importSubtitles());
}
export async function attachLiveSubtitle(mediaId:number){
 const bridge=window.cinemaReadOnly;
 if(!bridge?.attachSubtitle)throw new Error('字幕关联桥接尚未就绪');
 return object(await bridge.attachSubtitle(mediaId));
}
export async function uploadLiveSubtitleFile(mediaId:number,name:string,contentBase64:string){
 return object(await mutateLive('POST',`/api/media/${mediaId}/subtitles/attach`,{name,content_base64:contentBase64}));
}
export type LiveAiLocalModel={id:string;name:string;format:'ct2'|'ggml'|string;path:string;parent_dir:string};
export type LiveAiInstallItem={id:string;name:string;desc:string;size_label:string;installed:boolean;recommended?:boolean;variant?:string;filename?:string};
export type LiveAiInstallJob={id:string;kind:'engine'|'model';target_id:string;label:string;mirror:string;status:'downloading'|'extracting'|'completed'|'failed'|'cancelled';progress:number;downloaded_bytes:number;total_bytes:number;message:string;error:string};
export type LiveAiInstallCatalog={managed_dir:string;engines:LiveAiInstallItem[];models:LiveAiInstallItem[];job:LiveAiInstallJob|null;manual_links:{engine_releases:string;models_repo:string}};
export type LiveAiSubtitleJob={id:string;media_id:number;title:string;language:string;model:string;status:'queued'|'extracting'|'transcribing'|'translating'|'completed'|'failed'|'cancelled';progress:number;message:string;output_name:string;output_path:string;error:string;failed_stage?:string;can_retry_translate?:boolean;elapsed_sec:number;segments:number;last_ts:number;duration:number};
export type LiveAiSubtitleStatus={available:boolean;engine:string|null;engines:{id:string;label:string}[];local_models:LiveAiLocalModel[];custom_dir:string;detected_dirs:string[];hint:string;jobs:LiveAiSubtitleJob[];install?:LiveAiInstallCatalog};
export async function testLiveWebDav(url:string,username:string,password:string){
 return object(await mutateLive('POST','/api/sync/webdav/test',{url,username,password}));
}
export async function pushLiveWebDav(url:string,username:string,password:string,mergeBeforePush=true){
 return object(await mutateLive('POST','/api/sync/webdav/push',{url,username,password,merge_before_push:mergeBeforePush}));
}
export async function pullLiveWebDav(url:string,username:string,password:string){
 return object(await mutateLive('POST','/api/sync/webdav/pull',{url,username,password}));
}
export async function sendLiveWebhook(provider:'generic'|'bark'|'feishu'|'wecom',url:string,title:string,body:string,event='notice'){
 return object(await mutateLive('POST','/api/notify/webhook',{provider,url,title,body,event}));
}
export function fireConfiguredWebhook(title:string,body:string,event='notice'){
 try{
  if(localStorage.getItem('cinema-os-v2:webhook-enabled')!=='1')return;
  const url=(localStorage.getItem('cinema-os-v2:webhook-url')||'').trim();
  const prov=(localStorage.getItem('cinema-os-v2:webhook-provider')||'bark') as 'generic'|'bark'|'feishu'|'wecom';
  if(!url)return;
  void sendLiveWebhook(prov,url,title,body,event).catch(()=>{});
 }catch{}
}
export type LiveOnlineSubtitleCandidate={id:string;provider:string;title:string;language:string;downloads:number;format:string;download_ref:string};
export async function searchLiveOnlineSubtitles(mediaId:number,query:string,lang='zh',opensubtitlesApiKey=''){
 const o=object(await mutateLive('POST',`/api/media/${mediaId}/subtitles/online-search`,{query,lang,opensubtitles_api_key:opensubtitlesApiKey}));
 const items:LiveOnlineSubtitleCandidate[]=Array.isArray(o.items)?o.items.flatMap(it=>{
  if(!it||typeof it!=='object'||Array.isArray(it))return [];
  const r=it as Record<string,unknown>;
  return [{
   id:text(r.id),
   provider:text(r.provider),
   title:text(r.title),
   language:text(r.language),
   downloads:number(r.downloads),
   format:text(r.format)||'srt',
   download_ref:text(r.download_ref),
  }];
 }):[];
 const errors=Array.isArray(o.errors)?o.errors.filter((e):e is string=>typeof e==='string'):[];
 return {items,errors};
}
export async function downloadLiveOnlineSubtitle(mediaId:number,provider:string,downloadRef:string,title:string,lang='zh',opensubtitlesApiKey=''){
 return object(await mutateLive('POST',`/api/media/${mediaId}/subtitles/online-download`,{provider,download_ref:downloadRef,title,lang,opensubtitles_api_key:opensubtitlesApiKey}));
}
export type LiveRemoteStream={id:number;title:string;url:string;source_type:'direct'|'m3u8'|'webdav'|'alist';username:string;has_auth:boolean;note:string;favorite:boolean;last_played:number|null;created_at:number;updated_at:number};
export async function listLiveRemoteStreams(signal?:AbortSignal):Promise<LiveRemoteStream[]>{
 const o=object(await readLive('/api/remote-streams',signal??new AbortController().signal));
 return Array.isArray(o.items)?o.items.flatMap(it=>{
  if(!it||typeof it!=='object'||Array.isArray(it))return [];
  const r=it as Record<string,unknown>;
  const id=number(r.id);
  if(id<=0)return [];
  const st=text(r.source_type);
  return [{
   id,
   title:text(r.title),
   url:text(r.url),
   source_type:st==='m3u8'||st==='webdav'||st==='alist'?st:'direct',
   username:text(r.username),
   has_auth:r.has_auth===true,
   note:text(r.note),
   favorite:r.favorite===true,
   last_played:typeof r.last_played==='number'?r.last_played:null,
   created_at:number(r.created_at),
   updated_at:number(r.updated_at),
  }];
 }):[];
}
export async function addLiveRemoteStream(input:{title:string;url:string;source_type?:'direct'|'m3u8'|'webdav'|'alist';username?:string;password?:string;note?:string}){
 return object(await mutateLive('POST','/api/remote-streams',input));
}
export async function updateLiveRemoteStream(id:number,patch:{title?:string;note?:string;favorite?:boolean}){
 return object(await mutateLive('PATCH',`/api/remote-streams/${id}`,patch));
}
export async function deleteLiveRemoteStream(id:number){
 return object(await mutateLive('DELETE',`/api/remote-streams/${id}`));
}
export async function browseLiveWebDavVideos(url:string,username='',password=''){
 const o=object(await mutateLive('POST','/api/remote-streams/webdav-browse',{url,username,password}));
 const folders=Array.isArray(o.folders)?o.folders.flatMap(f=>f&&typeof f==='object'&&!Array.isArray(f)?[{name:text((f as Record<string,unknown>).name),url:text((f as Record<string,unknown>).url)}]:[]):[];
 const videos=Array.isArray(o.videos)?o.videos.flatMap(v=>v&&typeof v==='object'&&!Array.isArray(v)?[{name:text((v as Record<string,unknown>).name),url:text((v as Record<string,unknown>).url),size:number((v as Record<string,unknown>).size),ext:text((v as Record<string,unknown>).ext)}]:[]):[];
 return {url:text(o.url),folders,videos};
}
export async function importLiveRemoteM3u(content:string){
 return object(await mutateLive('POST','/api/remote-streams/import-m3u',{content}));
}
export async function playLiveRemoteStream(streamId:number,pickSubtitle=false){
 const bridge=window.cinemaReadOnly;
 if(!bridge?.playRemoteStream)throw new Error('远程流播放桥接尚未就绪');
 return object(await bridge.playRemoteStream(streamId,pickSubtitle));
}
export type LiveAiThemePlaylistResult={playlist_name:string;summary:string;picks:{id:number;title:string;res:string;rating:number|null;reason:string}[]};
export async function curateLiveThemePlaylist(prompt:string,limit=10,options:{llama_url?:string;llama_model?:string;llama_api_key?:string}={}){
 const o=object(await mutateLive('POST','/api/ai/curate-playlist',{prompt,limit,...options}));
 const picks=Array.isArray(o.picks)?o.picks.flatMap(p=>{
  if(!p||typeof p!=='object'||Array.isArray(p))return [];
  const r=p as Record<string,unknown>;
  const id=number(r.id);
  return id>0?[{id,title:text(r.title),res:text(r.res),rating:typeof r.rating==='number'?r.rating:null,reason:text(r.reason)}]:[];
 }):[];
 return {playlist_name:text(o.playlist_name),summary:text(o.summary),picks} as LiveAiThemePlaylistResult;
}
export async function generateLiveViewingReport(options:{llama_url?:string;llama_model?:string;llama_api_key?:string}={}){
 const o=object(await mutateLive('POST','/api/ai/viewing-report',options));
 return text(o.report);
}
export async function importLiveExternalHistory(content:string){
 return object(await mutateLive('POST','/api/library/import-history',{content}));
}
export type LiveSubtitleSearchHit={media_id:number;title:string;filename:string;start_sec:number;text:string};
export async function curateLiveMedia(mediaId:number,action:'translate_overview'|'suggest_tags'|'summarize_note',options:{llama_url?:string;llama_model?:string;llama_api_key?:string;apply?:boolean}={}){
 return object(await mutateLive('POST',`/api/media/${mediaId}/ai-curate`,{action,...options}));
}
export async function searchLiveSubtitles(q:string,limit=12,signal?:AbortSignal):Promise<LiveSubtitleSearchHit[]>{
 const o=object(await readLive(`/api/subtitles/search?q=${encodeURIComponent(q)}&limit=${limit}`,signal??new AbortController().signal));
 return Array.isArray(o.items)?o.items.flatMap(it=>{
  if(!it||typeof it!=='object'||Array.isArray(it))return [];
  const r=it as Record<string,unknown>;
  const mid=number(r.media_id);
  return mid>0?[{media_id:mid,title:text(r.title),filename:text(r.filename),start_sec:number(r.start_sec),text:text(r.text)}]:[];
 }):[];
}
export async function getLiveAiSubtitleStatus(signal?:AbortSignal):Promise<LiveAiSubtitleStatus>{
 const o=object(await readLive('/api/subtitles/ai/status',signal??new AbortController().signal));
 const engines=Array.isArray(o.engines)?o.engines.flatMap(e=>e&&typeof e==='object'&&!Array.isArray(e)?[{id:text((e as Record<string,unknown>).id),label:text((e as Record<string,unknown>).label)}]:[]):[];
 const local_models=Array.isArray(o.local_models)?o.local_models.flatMap(m=>{
  if(!m||typeof m!=='object'||Array.isArray(m))return [];
  const r=m as Record<string,unknown>;
  const idVal=text(r.id),nameVal=text(r.name);
  return idVal&&nameVal?[{id:idVal,name:nameVal,format:text(r.format),path:text(r.path),parent_dir:text(r.parent_dir)}]:[];
 }):[];
 const detected_dirs=Array.isArray(o.detected_dirs)?o.detected_dirs.filter((d):d is string=>typeof d==='string'):[];
 const jobs=Array.isArray(o.jobs)?o.jobs.flatMap(j=>{
  if(!j||typeof j!=='object'||Array.isArray(j))return [];
  const r=j as Record<string,unknown>;
  return [{id:text(r.id),media_id:number(r.media_id),title:text(r.title),language:text(r.language),model:text(r.model),status:(text(r.status)||'queued') as LiveAiSubtitleJob['status'],progress:number(r.progress),message:text(r.message),output_name:text(r.output_name),output_path:text(r.output_path),error:text(r.error),failed_stage:text(r.failed_stage),can_retry_translate:r.can_retry_translate===true,elapsed_sec:number(r.elapsed_sec),segments:number(r.segments),last_ts:number(r.last_ts),duration:number(r.duration)}];
 }):[];
 const rawInst=o.install&&typeof o.install==='object'&&!Array.isArray(o.install)?o.install as Record<string,unknown>:null;
 const parseItems=(arr:unknown):LiveAiInstallItem[]=>Array.isArray(arr)?arr.flatMap(it=>{
  if(!it||typeof it!=='object'||Array.isArray(it))return [];
  const r=it as Record<string,unknown>;
  const idVal=text(r.id);
  return idVal?[{id:idVal,name:text(r.name),desc:text(r.desc),size_label:text(r.size_label),installed:r.installed===true,recommended:r.recommended===true,variant:text(r.variant)||undefined,filename:text(r.filename)||undefined}]:[];
 }):[];
 const rawJob=rawInst?.job&&typeof rawInst.job==='object'&&!Array.isArray(rawInst.job)?rawInst.job as Record<string,unknown>:null;
 const rawLinks=rawInst?.manual_links&&typeof rawInst.manual_links==='object'&&!Array.isArray(rawInst.manual_links)?rawInst.manual_links as Record<string,unknown>:null;
 const install:LiveAiInstallCatalog|undefined=rawInst?{
  managed_dir:text(rawInst.managed_dir),
  engines:parseItems(rawInst.engines),
  models:parseItems(rawInst.models),
  job:rawJob?{id:text(rawJob.id),kind:text(rawJob.kind)==='engine'?'engine':'model',target_id:text(rawJob.target_id),label:text(rawJob.label),mirror:text(rawJob.mirror),status:(text(rawJob.status)||'downloading') as LiveAiInstallJob['status'],progress:number(rawJob.progress),downloaded_bytes:number(rawJob.downloaded_bytes),total_bytes:number(rawJob.total_bytes),message:text(rawJob.message),error:text(rawJob.error)}:null,
  manual_links:{engine_releases:text(rawLinks?.engine_releases),models_repo:text(rawLinks?.models_repo)},
 }:undefined;
 return {available:o.available===true,engine:typeof o.engine==='string'?o.engine:null,engines,local_models,custom_dir:text(o.custom_dir),detected_dirs,hint:text(o.hint),jobs,install};
}
export type LiveAiTranslateOptions={translate_provider?:'none'|'llama_cpp'|'google';target_lang?:'zh-CN'|'zh-TW'|'en'|'ja';bilingual?:boolean;bilingual_ass?:boolean;llama_url?:string;llama_model?:string;llama_api_key?:string;custom_prompt?:string;auto_set_default?:boolean};
export async function startLiveAiSubtitle(mediaId:number,language:'auto'|'ja'|'en'|'zh'|'ko'='auto',model='small',translate?:LiveAiTranslateOptions){
 return object(await mutateLive('POST',`/api/media/${mediaId}/subtitles/ai-generate`,{language,model,...(translate??{})}));
}
export async function startLiveSubtitleTranslate(mediaId:number,target:string|{embedded_index:number},options:{translate_provider:'llama_cpp'|'google';target_lang?:'zh-CN'|'zh-TW'|'en'|'ja';bilingual?:boolean;bilingual_ass?:boolean;llama_url?:string;llama_model?:string;llama_api_key?:string;custom_prompt?:string;auto_set_default?:boolean}){
 const src=typeof target==='string'?{subtitle_path:target}:{embedded_index:target.embedded_index};
 return object(await mutateLive('POST',`/api/media/${mediaId}/subtitles/ai-translate`,{...src,...options}));
}
export type LiveSubtitleEntry={index:number;start_sec:number;end_sec:number;timecode:string;text:string};
export type LiveSubtitleContent={name:string;path:string;is_attached:boolean;total:number;entries:LiveSubtitleEntry[]};
export async function readLiveSubtitleContent(mediaId:number,subtitlePath:string,signal?:AbortSignal):Promise<LiveSubtitleContent>{
 const o=object(await readLive(`/api/media/${mediaId}/subtitles/content?path=${encodeURIComponent(subtitlePath)}`,signal??new AbortController().signal));
 const entries=Array.isArray(o.entries)?o.entries.flatMap(it=>{
  if(!it||typeof it!=='object'||Array.isArray(it))return [];
  const r=it as Record<string,unknown>;
  return [{index:number(r.index),start_sec:number(r.start_sec),end_sec:number(r.end_sec),timecode:text(r.timecode),text:text(r.text)}];
 }):[];
 return {name:text(o.name),path:text(o.path),is_attached:o.is_attached===true,total:number(o.total),entries};
}
export async function saveLiveSubtitleEdit(mediaId:number,subtitlePath:string,entries:{timecode:string;text:string}[],offsetMs=0,setDefault=true){
 return object(await mutateLive('POST',`/api/media/${mediaId}/subtitles/save-edit`,{subtitle_path:subtitlePath,entries,offset_ms:offsetMs,set_default:setDefault}));
}
export async function exportLiveSubtitle(mediaId:number,subtitlePath:string){
 const bridge=window.cinemaReadOnly;
 if(!bridge?.exportSubtitle)throw new Error('字幕导出桥接尚未就绪');
 return object(await bridge.exportSubtitle(mediaId,subtitlePath));
}
export async function startLiveAiSubtitleInstall(kind:'engine'|'model',targetId:string,mirror:'hf-mirror'|'huggingface'='hf-mirror'){
 return object(await mutateLive('POST','/api/subtitles/ai/install',{kind,target_id:targetId,mirror}));
}
export async function cancelLiveAiSubtitleInstall(){
 return object(await mutateLive('POST','/api/subtitles/ai/install/cancel'));
}
export async function testLiveAiTranslate(provider:'llama_cpp'|'google',llama_url='http://127.0.0.1:8080',llama_model='',llama_api_key=''){
 return object(await mutateLive('POST','/api/subtitles/ai/test-translate',{provider,llama_url,llama_model,llama_api_key}));
}
export async function retryLiveAiSubtitleTranslate(jobId:string,options?:LiveAiTranslateOptions){
 return object(await mutateLive('POST',`/api/subtitles/ai/jobs/${jobId}/retry-translate`,options??{}));
}
export async function cancelLiveAiSubtitle(jobId:string){
 return object(await mutateLive('POST',`/api/subtitles/ai/jobs/${jobId}/cancel`));
}
export async function deleteLiveAttachedSubtitle(mediaId:number,filename:string){
 return object(await mutateLive('DELETE',`/api/media/${mediaId}/subtitles/attached/${encodeURIComponent(filename)}`));
}
export async function restoreLiveBackup(){
 const bridge=window.cinemaReadOnly;
 if(!bridge?.restoreBackup)throw new Error('备份恢复桥接尚未就绪');
 return object(await bridge.restoreBackup());
}
export async function checkLiveUpdates(){return object(await mutateLive('POST','/api/updates/check'));}
export function mergeLiveCatalog(media:Media,rawCatalog:unknown):Media{
 const cat=object(rawCatalog);
 const sourceIdentity=cat.source_identity==null?undefined:text(cat.source_identity);
 const actors=array(cat.actors??[]).map(item=>{const a=object(item);return {id:text(a.id)||`actor:${text(a.name)}`,name:text(a.name),aliases:array(a.aliases??[]).map(text),category:(a.category==='jav'?'jav':'general') as 'jav'|'general',portrait:text(a.portrait),biography:text(a.biography),sourceRecords:[]};});
 const sourceRecords=array(cat.source_records??[]).map(item=>{const r=object(item);return {provider:text(r.provider),externalId:text(r.externalId),updatedAt:text(r.updatedAt),fields:Object.fromEntries(Object.entries(object(r.fields??{})).map(([k,v])=>[k,text(v)])),raw:Object.fromEntries(Object.entries(object(r.raw??{})).map(([k,v])=>[k,text(v)]))};});
 const fieldSources=Object.fromEntries(Object.entries(object(cat.field_sources??{})).map(([k,v])=>[k,text(v)]));
 const manualEdits=Object.fromEntries(Object.entries(object(cat.manual_edits??{})).map(([k,v])=>[k,text(v)]));
 if(!cat.bound)return {...media,nativeData:media.nativeData?{...media.nativeData,sourceIdentity}:media.nativeData,sourceRecords,fieldSources,manualEdits,cast:actors};
 const mediaType=(['movie','series','anime','documentary','jav','other'].includes(text(cat.media_type))?text(cat.media_type):media.mediaType) as Media['mediaType'];
 const metadataStatus=(['matched','unmatched','conflict','failed'].includes(text(cat.metadata_status))?text(cat.metadata_status):media.metadataStatus) as Media['metadataStatus'];
 const base={...media,nativeData:media.nativeData?{...media.nativeData,sourceIdentity}:media.nativeData,metadataStatus,originalTitle:text(cat.original_title)||media.originalTitle,localizedTitle:text(cat.localized_title)||media.localizedTitle,year:number(cat.year)||media.year,overview:text(cat.overview)||media.overview,director:text(cat.director)||media.director,cast:actors,sourceRecords,fieldSources,manualEdits};
 if(mediaType==='jav'){
  return {...base,mediaType:'jav',number:text(cat.number),normalizedNumber:text(cat.normalized_number),contentId:text(cat.content_id),maker:text(cat.maker),label:text(cat.label),seriesName:'',actresses:actors,actorAliases:{},releaseDate:text(cat.release_date),studio:text(cat.studio),screenshots:[],subtitleInfo:[],partNumber:1,parts:[],trailer:null,nfo:'',cover:''};
 }
 if(mediaType==='series'||mediaType==='anime'){
  return {...base,mediaType,englishTitle:text(cat.original_title),seasons:[]};
 }
 return {...base,mediaType};
}
export async function bindLiveCatalog(mediaId:number,payload:Record<string,unknown>){
 return object(await mutateLive('PUT',`/api/media/${mediaId}/catalog/bind`,payload));
}
export type LiveFileActions={rename:boolean;recycle:boolean;reason:string;name:string;rename_reason:string;recycle_reason:string};
export function parseLiveFileActions(value:unknown):LiveFileActions{
 const row=object(value);
 return {rename:Boolean(row.rename),recycle:Boolean(row.recycle),reason:text(row.reason),name:text(row.name),rename_reason:text(row.rename_reason),recycle_reason:text(row.recycle_reason)};
}
export function subscribeLivePlayback(handlers:{onState?:(value:Record<string,unknown>)=>void;onEvent?:(value:Record<string,unknown>)=>void;onClosed?:(value:Record<string,unknown>)=>void}){
 const bridge=window.cinemaReadOnly;
 if(!bridge)return ()=>{};
 const unsubscribers=[
  bridge.onPlaybackState?.(value=>{if(value&&typeof value==='object'&&!Array.isArray(value))handlers.onState?.(value as Record<string,unknown>);}),
  bridge.onPlaybackEvent?.(value=>{if(value&&typeof value==='object'&&!Array.isArray(value))handlers.onEvent?.(value as Record<string,unknown>);}),
  bridge.onPlaybackClosed?.(value=>{if(value&&typeof value==='object'&&!Array.isArray(value))handlers.onClosed?.(value as Record<string,unknown>);}),
 ].filter((fn):fn is ()=>void=>typeof fn==='function');
 return ()=>unsubscribers.forEach(fn=>fn());
}
export async function runLiveMediaAction(mediaId:number,action:'reveal'|'open'){
 const bridge=window.cinemaReadOnly;
 if(!bridge?.mediaAction)throw new Error('文件定位桥接尚未就绪');
 return object(await bridge.mediaAction(mediaId,action));
}
export type LiveCompanionStatus={running:boolean;port:number|null;pin:string;urls:string[]};
export type LiveCompanionDesktopState={
 queue?:{id:number;title:string;duration:number}[];
 queueIndex?:number;
 sleep?:{mode:'off'|'eof'|'minutes';endAt:number};
 tv?:{open:boolean;mediaId?:number;title?:string;res?:string;duration?:number;favorite?:boolean;section?:string};
 privacy?:boolean;
};
export async function runLiveCompanion(action:'status'|'start'|'stop'|'rotate-pin'):Promise<LiveCompanionStatus>{
 if(!window.cinemaReadOnly?.companion)return {running:false,port:null,pin:'',urls:[]};
 const o=object(await window.cinemaReadOnly.companion(action));
 const status:LiveCompanionStatus={
  running:o.running===true,
  port:typeof o.port==='number'?o.port:null,
  pin:text(o.pin),
  urls:Array.isArray(o.urls)?o.urls.filter((u):u is string=>typeof u==='string'):[],
 };
 if(action!=='status')window.dispatchEvent(new CustomEvent('avhub:companion-changed',{detail:status}));
 return status;
}
export function syncLiveCompanionState(patch:LiveCompanionDesktopState){
 if(!window.cinemaReadOnly?.companion)return;
 void window.cinemaReadOnly.companion('sync-state',patch).catch(()=>{});
}
export type LiveSmartCollectionCandidate={
 kind:'series'|'maker'|'tag';
 name:string;
 playlist_name:string;
 count:number;
 media_ids:number[];
 archived:boolean;
};
export async function fetchLiveSmartCollections(signal:AbortSignal):Promise<LiveSmartCollectionCandidate[]>{
 const o=object(await readLive('/api/library/smart-collections',signal));
 const raw=Array.isArray(o.items)?o.items:[];
 return raw.flatMap(it=>{
  if(!it||typeof it!=='object'||Array.isArray(it))return [];
  const r=it as Record<string,unknown>;
  const kind=r.kind==='series'||r.kind==='maker'||r.kind==='tag'?r.kind:'tag';
  const ids=Array.isArray(r.media_ids)?r.media_ids.filter((x):x is number=>typeof x==='number'&&x>0):[];
  return typeof r.name==='string'&&r.name&&ids.length?[{
   kind,
   name:r.name,
   playlist_name:typeof r.playlist_name==='string'&&r.playlist_name?r.playlist_name:r.name,
   count:number(r.count,ids.length),
   media_ids:ids,
   archived:Boolean(r.archived),
  }]:[];
 });
}
export async function runLiveAppCommand(command:'data-folder'|'project-page'|'boss-hide'|'screenshots-folder'|'toggle-fullscreen'|'exit-fullscreen'){
 const bridge=window.cinemaReadOnly;
 if(!bridge?.appCommand)throw new Error('应用操作桥接尚未就绪');
 return object(await bridge.appCommand(command));
}
export async function getLiveDataLocation(){
 const bridge=window.cinemaReadOnly;
 if(!bridge?.dataLocation)return null;
 const row=object(await bridge.dataLocation());
 return {current:text(row.current),default:text(row.default),next:text(row.next),locked:Boolean(row.locked)};
}
export async function getLiveStorage(signal:AbortSignal){return object(await readLive('/api/storage',signal));}
export async function cleanupLiveStorage(body?:Record<string,unknown>){return object(await mutateLive('POST','/api/storage/cleanup',body));}
export async function getLiveThumbnailStatus(signal:AbortSignal){return object(await readLive('/api/thumbnails',signal));}
export async function toggleLiveThumbnails(paused:boolean){return object(await mutateLive('POST',paused?'/api/thumbnails/resume':'/api/thumbnails/pause'));}
export async function getLiveFailedThumbnails(signal:AbortSignal){return object(await readLive('/api/thumbnails/failed?page=1&page_size=24',signal));}
export async function retryLiveThumbnail(mediaId:number,frameTime?:number){return object(await mutateLive('POST',`/api/media/${mediaId}/thumbnail/retry`,frameTime!==undefined?{frame_time:frameTime}:{}));}
export async function getLiveDiagnostics(signal:AbortSignal){return object(await readLive('/api/diagnostics',signal));}
export async function getLivePreferences(signal:AbortSignal){return object(await readLive('/api/preferences',signal));}
export async function saveLivePreferences(values:Record<string,unknown>){return object(await mutateLive('PATCH','/api/preferences',{values,updated_at:Date.now()}));}
export async function getLiveScreenshotSettings(signal:AbortSignal){return object(await readLive('/api/screenshots/settings',signal));}
export async function saveLiveScreenshotSettings(directory:string){return object(await mutateLive('PUT','/api/screenshots/settings',{directory,shortcut:'C'}));}
export async function getLiveRootStatuses(ids:number[],signal:AbortSignal){
 if(!ids.length)return {} as Record<number,boolean>;
 const raw=array(await readLive(`/api/roots/status?ids=${ids.join(',')}`,signal));
 return Object.fromEntries(raw.map(item=>{const r=object(item);return [id(r.id),r.available===true];})) as Record<number,boolean>;
}
export async function getLiveFileStates(state:'all'|'missing'|'recycled'|'review'|'pending',signal:AbortSignal,page=1){
 return object(await readLive(`/api/file-states?page=${page}&state=${state}`,signal));
}
export async function getLiveSourceChanges(signal:AbortSignal,page=1){
 return object(await readLive(`/api/source-changes?page=${page}`,signal));
}
export async function getLiveFileOperations(signal:AbortSignal,page=1){
 return object(await readLive(`/api/file-operations?page=${page}`,signal));
}
export async function getLiveRecycleRecords(signal:AbortSignal,page=1,q='',refresh=false){
 const params=new URLSearchParams({page:String(page),refresh:String(refresh)});
 if(q.trim())params.set('q',q.trim());
 return object(await readLive(`/api/recycle-records?${params.toString()}`,signal));
}
export async function parseLiveAiSearch(query:string,options?:{llama_url?:string;llama_model?:string;llama_api_key?:string}){
 return object(await mutateLive('POST','/api/library/ai-search-parse',{query,...(options??{})}));
}
