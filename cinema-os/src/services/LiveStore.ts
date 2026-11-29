import {useCallback,useEffect,useRef,useState} from 'react';
import {adaptLiveMedia,addLiveActorAlias,addLivePlaylistItem,addLiveRoot,batchLiveLibrary,bindLiveCatalog,cancelLiveScan,checkLiveUpdates,chooseLiveFolder,clearLiveHistory,closeLivePlayback,createLivePlaylist,deleteLivePlaylist,exportLiveBackup,fetchLiveActors,fetchLiveFacets,fileOpLive,getNextLiveEpisode,listLiveFolders,listLiveSeries,livePage,livePlaylistDetail,livePlaylists,liveRecycleRecords,liveRoots,liveScanStatus,loadLiveSeriesDetail,mergeLiveCatalog,parseLiveFileActions,pauseLiveScan,playLive,queryLiveMedia,readLive,relocateLiveRoot,removeLivePlaylistItem,removeLivePlaylistItems,removeLiveRoot,renameLivePlaylist,reorderLivePlaylistItems,resetLiveCover,restoreLiveBackup,resumeLiveScan,setLiveCover,setLiveFavorite,setLiveRating,setLiveWatched,showLivePlayback,startLiveScan,subscribeLivePlayback,type LiveActor,type LiveFacets,type LiveFileActions,type LiveMediaQuery,type LivePlaylist,type LiveRecycleRecord,type LiveScanStatus} from './LiveCatalog';
import type {Media} from '../types/catalog';
import type {Playlist} from '../pages/Playlists';

export type LiveRoot={id:number;path:string;available:boolean|null};

export function useLiveStore(enabled:boolean,autoNext=false,resume=true){
 const [ready,setReady]=useState(false);
 const [error,setError]=useState('');
 const [revision,setRevision]=useState(0);
 const [items,setItems]=useState<Media[]>([]);
 const [homeContinue,setHomeContinue]=useState<Media[]>([]);
 const [homeFavorites,setHomeFavorites]=useState<Media[]>([]);
 const [homeHistory,setHomeHistory]=useState<Media[]>([]);
 const [actors,setActors]=useState<LiveActor[]>([]);
 const [facets,setFacets]=useState<LiveFacets>({formats:[],genres:[],makers:[],labels:[],series:[],actors:[]});
 const [roots,setRoots]=useState<LiveRoot[]>([]);
 const [playlists,setPlaylists]=useState<Playlist[]>([]);
 const [playlistItems,setPlaylistItems]=useState<Media[]>([]);
 const [playlistMeta,setPlaylistMeta]=useState<LivePlaylist[]>([]);
 const [recycleRecords,setRecycleRecords]=useState<LiveRecycleRecord[]>([]);
 const [rootPerms,setRootPerms]=useState<Record<string,{rename:boolean;recycle:boolean}>>({});
 const [scan,setScan]=useState<LiveScanStatus|null>(null);
 const [playback,setPlayback]=useState<{session?:string;mediaId:number;title:string;phase:string;error?:string}|null>(null);
 const playBusy=useRef(false);
 const playQueueRef=useRef<Media[]>([]);
 const autoNextRef=useRef(autoNext);
 autoNextRef.current=autoNext;
 const resumeRef=useRef(resume);
 resumeRef.current=resume;

 const reload=useCallback(()=>setRevision(v=>v+1),[]);

 const launchPlay=useCallback(async(media:Media)=>{
  const native=media.nativeData;if(!native||playBusy.current)return;
  playBusy.current=true;
  const start=resumeRef.current&&!media.watched&&native.progressSeconds>0?native.progressSeconds:0;
  try{
   if(playback?.session&&!playback.error)await closeLivePlayback(playback.session).catch(()=>{});
   setPlayback({mediaId:native.mediaId,title:media.title,phase:'starting'});
   const res=await playLive(native.mediaId,start,false);
   setPlayback(current=>current?.mediaId===native.mediaId?{...current,session:res.session||current.session,phase:'ready'}:current);
  }catch(err){
   setPlayback({mediaId:native.mediaId,title:media.title,phase:'error',error:err instanceof Error?err.message:'原生播放启动失败'});
  }finally{playBusy.current=false;}
 },[playback]);

 const startPlay=useCallback(async(media:Media)=>{
  playQueueRef.current=[];
  await launchPlay(media);
 },[launchPlay]);

 const startPlayQueue=useCallback(async(queue:Media[])=>{
  if(!queue.length)return;
  playQueueRef.current=queue;
  await launchPlay(queue[0]);
 },[launchPlay]);

 useEffect(()=>{
  if(!enabled)return;
  return subscribeLivePlayback({
   onState:state=>{const err=typeof state.error==='string'&&state.error?state.error:undefined;setPlayback(current=>current&&(!state.session||!current.session||state.session===current.session)?{...current,session:typeof state.session==='string'?state.session:current.session,phase:typeof state.phase==='string'?state.phase:current.phase,error:err}:current);},
   onEvent:event=>{const detail=event.detail;if(event.kind==='error'&&typeof detail==='string')setPlayback(current=>current?{...current,phase:'error',error:detail}:null);},
   onClosed:payload=>{
    setPlayback(null);
    reload();
    if(payload.ended===true&&typeof payload.mediaId==='number'&&Number.isSafeInteger(payload.mediaId)){
     const queue=playQueueRef.current;
     const idx=queue.findIndex(item=>item.nativeData?.mediaId===payload.mediaId);
     if(idx>=0&&idx+1<queue.length){
      void launchPlay(queue[idx+1]);
      return;
     }
     playQueueRef.current=[];
     if(autoNextRef.current){
      void getNextLiveEpisode(payload.mediaId,new AbortController().signal).then(next=>{if(next)void launchPlay(next);}).catch(()=>{});
     }
    }else if(payload.ended!==true){
     playQueueRef.current=[];
    }
   },
  });
 },[enabled,reload,launchPlay]);

 useEffect(()=>{
  if(!enabled)return;
  const controller=new AbortController();
  setError('');
  void (async()=>{
   try{
    await readLive('/api/health',controller.signal);
    const [rootsRaw,mediaPage1,continueRaw,favRaw,historyRaw,actorsRes,facetsRes,plRaw,recycleRaw,scanRaw]=await Promise.all([
     readLive('/api/roots',controller.signal),
     readLive('/api/media?page=1&page_size=120&sort=added',controller.signal),
     readLive('/api/media?page=1&page_size=12&view=continue&sort=recent',controller.signal).catch(()=>null),
     readLive('/api/media?page=1&page_size=12&favorite=true&sort=added',controller.signal).catch(()=>null),
     readLive('/api/media?page=1&page_size=12&view=history&sort=recent',controller.signal).catch(()=>null),
     fetchLiveActors(controller.signal).catch(()=>[] as LiveActor[]),
     fetchLiveFacets(controller.signal).catch(()=>({formats:[],genres:[],makers:[],labels:[],series:[],actors:[]})),
     readLive('/api/playlists',controller.signal),
     readLive('/api/recycle-records?page=1',controller.signal),
     readLive('/api/scan',controller.signal).catch(()=>null),
    ]);
    const parsedRoots=liveRoots(rootsRaw);
    setRoots(parsedRoots);
    if(parsedRoots.length){
     const perms=await readLive(`/api/file-permissions?ids=${parsedRoots.map(r=>r.id).join(',')}`,controller.signal).catch(()=>({}));
     if(perms&&typeof perms==='object'&&!Array.isArray(perms))setRootPerms(perms as Record<string,{rename:boolean;recycle:boolean}>);
    }
    const first=livePage(mediaPage1);
    setItems(first.items.map(adaptLiveMedia));
    setHomeContinue(continueRaw?livePage(continueRaw).items.map(adaptLiveMedia):[]);
    setHomeFavorites(favRaw?livePage(favRaw).items.map(adaptLiveMedia):[]);
    setHomeHistory(historyRaw?livePage(historyRaw).items.map(adaptLiveMedia):[]);
    setActors(actorsRes);
    setFacets(facetsRes);
    if(scanRaw)setScan(liveScanStatus(scanRaw));
    const pls=livePlaylists(plRaw);
    setPlaylistMeta(pls);
    const plDetails=await Promise.all(pls.map(async pl=>{
     try{
      const d=livePlaylistDetail(await readLive(`/api/playlists/${pl.id}?page=1&page_size=100`,controller.signal));
      const adapted=d.items.map(adaptLiveMedia);
      return {playlist:{id:String(pl.id),name:pl.name,ids:adapted.map(m=>m.id)},media:adapted};
     }catch{return {playlist:{id:String(pl.id),name:pl.name,ids:[]},media:[] as Media[]};}
    }));
    setPlaylists(plDetails.map(entry=>entry.playlist));
    setPlaylistItems(Array.from(new Map(plDetails.flatMap(entry=>entry.media).map(m=>[m.id,m])).values()));
    setRecycleRecords(liveRecycleRecords(recycleRaw).items);
    setReady(true);
   }catch(err){
    if(!controller.signal.aborted)setError(err instanceof Error?err.message:'连接本地服务失败');
   }
  })();
  return ()=>controller.abort();
 },[enabled,revision]);

 const syncItem=useCallback((updated:Media)=>{
  setItems(prev=>prev.some(item=>item.id===updated.id)?prev.map(item=>item.id===updated.id?updated:item):[...prev,updated]);
 },[]);

 const loadDetail=useCallback(async(mediaId:number,signal:AbortSignal)=>{
  const [raw,cat]=await Promise.all([readLive(`/api/media/${mediaId}`,signal),readLive(`/api/media/${mediaId}/catalog`,signal)]);
  const merged=mergeLiveCatalog(adaptLiveMedia(raw),cat);
  syncItem(merged);
  return merged;
 },[syncItem]);

 const closePlay=useCallback(async()=>{
  if(!playback?.session)return;
  await closeLivePlayback(playback.session);
  setPlayback(null);
  reload();
 },[playback,reload]);

 const showPlay=useCallback(async()=>{
  if(playback?.session)await showLivePlayback(playback.session);
 },[playback]);

 const toggleFavorite=useCallback(async(media:Media)=>{
  const id=media.nativeData?.mediaId;if(!id)return;
  syncItem(await setLiveFavorite(id,!media.favorite));
 },[syncItem]);

 const toggleWatched=useCallback(async(media:Media)=>{
  const id=media.nativeData?.mediaId;if(!id)return;
  syncItem(await setLiveWatched(id,!media.watched));
 },[syncItem]);

 const updateRating=useCallback(async(media:Media,rating:number|null)=>{
  const id=media.nativeData?.mediaId;if(!id)return;
  syncItem(await setLiveRating(id,rating));
 },[syncItem]);

 const bindCatalog=useCallback(async(media:Media,payload:Record<string,unknown>)=>{
  const id=media.nativeData?.mediaId;if(!id)return;
  const cat=await bindLiveCatalog(id,payload);
  syncItem(mergeLiveCatalog(media,cat));
  reload();
 },[syncItem,reload]);

 const addToPlaylist=useCallback(async(playlistId:number,mediaId:number)=>{
  await addLivePlaylistItem(playlistId,mediaId);
  reload();
 },[reload]);

 const addManyToPlaylist=useCallback(async(playlistId:number,mediaIds:number[])=>{
  for(const mediaId of mediaIds){await addLivePlaylistItem(playlistId,mediaId);}
  reload();
 },[reload]);

 const createPlaylist=useCallback(async(name:string,mediaId?:number)=>{
  await createLivePlaylist(name,mediaId);
  reload();
 },[reload]);

 const createPlaylistWithItems=useCallback(async(name:string,mediaIds:number[])=>{
  const created=await createLivePlaylist(name,mediaIds[0]) as {id?:unknown}|null;
  const playlistId=created&&typeof created.id==='number'?created.id:0;
  if(playlistId>0){
   for(const mediaId of mediaIds.slice(1)){await addLivePlaylistItem(playlistId,mediaId);}
  }
  reload();
 },[reload]);

 const renamePlaylist=useCallback(async(playlistId:number,name:string)=>{
  await renameLivePlaylist(playlistId,name);
  reload();
 },[reload]);

 const removePlaylist=useCallback(async(playlistId:number)=>{
  await deleteLivePlaylist(playlistId);
  reload();
 },[reload]);

 const removePlaylistItem=useCallback(async(playlistId:number,mediaId:number)=>{
  const meta=playlistMeta.find(p=>p.id===playlistId);
  await removeLivePlaylistItem(playlistId,mediaId,meta?.revision??0);
  reload();
 },[playlistMeta,reload]);

 const removePlaylistItems=useCallback(async(playlistId:number,mediaIds:number[])=>{
  const meta=playlistMeta.find(p=>p.id===playlistId);
  await removeLivePlaylistItems(playlistId,mediaIds,meta?.revision??0);
  reload();
 },[playlistMeta,reload]);

 const reorderPlaylist=useCallback(async(playlistId:number,mediaIds:number[])=>{
  await reorderLivePlaylistItems(playlistId,mediaIds);
  reload();
 },[reload]);

 const setPermission=useCallback(async(rootId:number,rename:boolean,recycle:boolean)=>{
  await fileOpLive({action:'permissions',id:rootId,rename,recycle});
  setRootPerms(prev=>({...prev,[String(rootId)]:{rename,recycle}}));
 },[]);

 const getFileActions=useCallback(async(mediaId:number):Promise<LiveFileActions>=>{
  return parseLiveFileActions(await readLive(`/api/media/${mediaId}/file-actions`,new AbortController().signal));
 },[]);

 const activeScan=Boolean(scan&&['discovering','scanning','cancelling','running','paused'].includes(scan.status));
 useEffect(()=>{
  if(!enabled||!activeScan)return;
  const timer=setInterval(()=>{
   const controller=new AbortController();
   void readLive('/api/scan',controller.signal).then(raw=>{
    if(!raw){setScan(null);return;}
    const next=liveScanStatus(raw);
    setScan(next);
    if(!['discovering','scanning','cancelling','running','paused'].includes(next.status))reload();
   }).catch(()=>{});
  },1200);
  return ()=>clearInterval(timer);
 },[enabled,activeScan,reload]);

 const refreshScan=useCallback(async()=>{
  const raw=await readLive('/api/scan',new AbortController().signal);
  setScan(raw?liveScanStatus(raw):null);
 },[]);

 const addRoot=useCallback(async()=>{
  const selected=await chooseLiveFolder();
  if(!selected)return null;
  const created=await addLiveRoot(selected);
  reload();
  return created;
 },[reload]);

 const startScan=useCallback(async(rootId?:number)=>{
  await startLiveScan(rootId);
  await refreshScan();
 },[refreshScan]);

 const pauseScan=useCallback(async()=>{
  await pauseLiveScan();
  await refreshScan();
 },[refreshScan]);

 const resumeScan=useCallback(async()=>{
  await resumeLiveScan();
  await refreshScan();
 },[refreshScan]);

 const cancelScan=useCallback(async()=>{
  await cancelLiveScan();
  await refreshScan();
  reload();
 },[refreshScan,reload]);

 const queryMedia=useCallback((params:LiveMediaQuery,signal:AbortSignal)=>queryLiveMedia(params,signal),[]);
 const listFolders=useCallback((rootId:number,folder:string,signal:AbortSignal)=>listLiveFolders(rootId,folder,signal),[]);
 const setCover=useCallback(async(mediaId:number,dataUrl:string)=>{
  const updated=await setLiveCover(mediaId,dataUrl);
  syncItem(updated);
  reload();
  return updated;
 },[syncItem,reload]);
 const resetCover=useCallback(async(mediaId:number)=>{
  const updated=await resetLiveCover(mediaId);
  syncItem(updated);
  reload();
  return updated;
 },[syncItem,reload]);
 const clearHistory=useCallback(async(mediaId:number)=>{
  const updated=await clearLiveHistory(mediaId);
  syncItem(updated);
  reload();
  return updated;
 },[syncItem,reload]);
 const removeRoot=useCallback(async(rootId:number)=>{
  await removeLiveRoot(rootId);
  reload();
 },[reload]);
 const relocateRoot=useCallback(async(rootId:number)=>{
  const selected=await chooseLiveFolder();
  if(!selected)return null;
  const res=await relocateLiveRoot(rootId,selected);
  reload();
  return res;
 },[reload]);
 const batchLibrary=useCallback(async(payload:{media_ids:number[];changes?:{kind?:'video'|'movie'|'episode';series_title?:string;season?:number;rating?:number|null};favorite?:boolean;watched?:boolean;add_tags?:string[];remove_tags?:string[]})=>{
  const res=await batchLiveLibrary(payload);
  reload();
  return res;
 },[reload]);
 const listSeries=useCallback((q:string,page:number,signal:AbortSignal)=>listLiveSeries(q,page,signal),[]);
 const loadSeriesDetail=useCallback((seriesId:number,season:string|null,page:number,signal:AbortSignal)=>loadLiveSeriesDetail(seriesId,season,page,signal),[]);
 const playNext=useCallback(async(mediaId:number)=>{
  const next=await getNextLiveEpisode(mediaId,new AbortController().signal);
  if(!next)return false;
  await startPlay(next);
  return true;
 },[startPlay]);
 const exportBackup=useCallback((full=false)=>exportLiveBackup(full),[]);
 const restoreBackup=useCallback(async()=>{
  const res=await restoreLiveBackup();
  if(!res.cancelled)reload();
  return res;
 },[reload]);
 const addActorAlias=useCallback(async(actorId:number,alias:string)=>{
  const res=await addLiveActorAlias(actorId,alias);
  const aliases=Array.isArray(res.aliases)?res.aliases.filter((a):a is string=>typeof a==='string'):[];
  setActors(prev=>prev.map(a=>a.id===`live:actor:${actorId}`?{...a,aliases}:a));
  reload();
  return aliases;
 },[reload]);
 const checkUpdates=useCallback(()=>checkLiveUpdates(),[]);

 return {ready,error,revision,items,homeContinue,homeFavorites,homeHistory,actors,facets,roots,rootPerms,playlists,playlistItems,playlistMeta,recycleRecords,scan,playback,setPlayback,reload,cacheItem:syncItem,loadDetail,startPlay,startPlayQueue,closePlay,showPlay,playNext,addActorAlias,exportBackup,restoreBackup,checkUpdates,toggleFavorite,toggleWatched,updateRating,bindCatalog,setCover,resetCover,clearHistory,removeRoot,relocateRoot,batchLibrary,listSeries,loadSeriesDetail,addToPlaylist,addManyToPlaylist,createPlaylist,createPlaylistWithItems,renamePlaylist,removePlaylist,removePlaylistItem,removePlaylistItems,reorderPlaylist,setPermission,getFileActions,addRoot,startScan,pauseScan,resumeScan,cancelScan,queryMedia,listFolders};
}
