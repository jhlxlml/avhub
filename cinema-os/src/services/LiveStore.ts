import {useCallback,useEffect,useRef,useState} from 'react';
import {adaptLiveMedia,addLiveActorAlias,addLivePlaylistItem,addLiveRoot,batchLiveLibrary,bindLiveCatalog,cancelLiveScan,checkLiveUpdates,chooseLiveFolder,clearLiveHistory,clearLiveScanErrors,closeLivePlayback,controlLivePlayback,createLivePlaylist,deleteLivePlaylist,detectSubtitleLang,exportLiveBackup,fetchLiveActors,fetchLiveFacets,fileOpLive,getLivePlaybackState,getLivePreferences,getLiveSiblings,getNextLiveEpisode,listLiveFolders,listLiveSeries,livePage,livePlaylistDetail,livePlaylists,liveRecycleRecords,liveRoots,liveScanStatus,loadLiveSeriesDetail,mergeLiveCatalog,parseLiveFileActions,patchLivePlaybackState,pauseLiveScan,playLive,queryLiveMedia,readLive,relocateLiveRoot,removeLivePlaylistItem,removeLivePlaylistItems,removeLiveRoot,renameLivePlaylist,reorderLivePlaylistItems,resetLiveCover,restoreLiveBackup,resumeLiveScan,retryLiveScanErrors,setLiveCover,setLiveFavorite,setLiveRating,setLiveWatched,showLivePlayback,startLiveScan,subscribeLivePlayback,type LiveActor,type LiveBatchPayload,type LiveFacets,type LiveFileActions,type LiveMediaQuery,type LivePlaylist,type LiveRecycleRecord,type LiveScanStatus} from './LiveCatalog';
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
 const [home4kUnwatched,setHome4kUnwatched]=useState<Media[]>([]);
 const [actors,setActors]=useState<LiveActor[]>([]);
 const [facets,setFacets]=useState<LiveFacets>({formats:[],genres:[],makers:[],labels:[],series:[],actors:[]});
 const [roots,setRoots]=useState<LiveRoot[]>([]);
 const [playlists,setPlaylists]=useState<Playlist[]>([]);
 const [playlistItems,setPlaylistItems]=useState<Media[]>([]);
 const [playlistMeta,setPlaylistMeta]=useState<LivePlaylist[]>([]);
 const [recycleRecords,setRecycleRecords]=useState<LiveRecycleRecord[]>([]);
 const [rootPerms,setRootPerms]=useState<Record<string,{rename:boolean;recycle:boolean;permanentDelete:boolean}>>({});
 const [scan,setScan]=useState<LiveScanStatus|null>(null);
 const [autoScanNotice,setAutoScanNotice]=useState<string|null>(null);
 const autoScanTriggeredRef=useRef(false);
 const autoScanPendingRef=useRef(false);
 const activeScanRef=useRef(false);
 const [playback,setPlayback]=useState<{session?:string;mediaId:number;seriesId?:number|null;title:string;phase:string;error?:string;queueIndex?:number;queueTotal?:number;timePos?:number;duration?:number;paused?:boolean;muted?:boolean;minimized?:boolean;pip?:boolean}|null>(null);
 const playbackRef=useRef(playback);
 playbackRef.current=playback;
 const playBusy=useRef(false);
 const switchingRef=useRef(false);
 const playQueueRef=useRef<Media[]>([]);
 const bookmarkQueueRef=useRef<{media:Media;position:number;endPosition?:number|null;label?:string;tag?:string}[]>([]);
 const bookmarkIndexRef=useRef<number>(-1);
 const [activeQueue,setActiveQueue]=useState<{media:Media;position?:number;endPosition?:number|null;label?:string;tag?:string}[]>([]);
 const outroTriggeredRef=useRef<number|null>(null);
 const clipEndTriggeredRef=useRef<number|null>(null);
 const autoNextRef=useRef(autoNext);
 autoNextRef.current=autoNext;
 const resumeRef=useRef(resume);
 resumeRef.current=resume;

 const reload=useCallback(()=>setRevision(v=>v+1),[]);

 const launchPlay=useCallback(async(media:Media,startOverride?:number,customNotice?:string,queueMeta?:{queueIndex:number;queueTotal:number})=>{
  const native=media.nativeData;if(!native||playBusy.current)return;
  playBusy.current=true;
  switchingRef.current=true;
  outroTriggeredRef.current=null;
  clipEndTriggeredRef.current=null;
  let start=typeof startOverride==='number'&&Number.isFinite(startOverride)&&startOverride>=0?startOverride:(resumeRef.current&&!media.watched&&native.progressSeconds>0?native.progressSeconds:0);
  let startNotice:string|undefined=customNotice;
  if(start===0&&startOverride===undefined&&native.seriesId){
   try{
    const raw=localStorage.getItem('cinema-os-v2:series-intro-skip');
    const map=raw?JSON.parse(raw) as Record<string,unknown>:null;
    const skip=map&&typeof map[`series:${native.seriesId}`]==='number'?Number(map[`series:${native.seriesId}`]):0;
    const maxSec=media.duration>0?media.duration*60-15:600;
    if(skip>0&&skip<maxSec){
     start=skip;
     const m=Math.floor(skip/60),sec=Math.floor(skip%60);
     startNotice=`已自动跳过片头 ${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}（按 Home 回到开头）`;
    }
   }catch{}
  }
  try{
   const current=playbackRef.current;
   const canReuse=Boolean(current?.session&&!current.error);
   const queue=playQueueRef.current;
   const qIdx=queue.findIndex(item=>item.nativeData?.mediaId===native.mediaId);
   const qInfo=queueMeta??(qIdx>=0&&queue.length>1?{queueIndex:qIdx,queueTotal:queue.length}:{});
   setPlayback({session:canReuse?current!.session:undefined,mediaId:native.mediaId,seriesId:native.seriesId,title:media.title,phase:'starting',timePos:start,duration:native.durationSeconds||undefined,paused:false,muted:current?.muted,...qInfo});
   const prefLang=(()=>{try{return localStorage.getItem('cinema-os-v2:subtitle-preferred-lang')||'auto';}catch{return 'auto';}})();
   const prefAudio=(()=>{try{return localStorage.getItem('cinema-os-v2:audio-preferred-lang')||'auto';}catch{return 'auto';}})();
   if(prefLang!=='auto'||prefAudio!=='auto'){
    await getLivePlaybackState(native.mediaId).then(async st=>{
     if(!st.source)return;
     const changes:{audio?:number|null;subtitle?:string|null}={};
     if(prefLang!=='auto'&&st.subtitle===null){
      const extMatch=st.externalSubtitles.find(sub=>detectSubtitleLang(sub.name)?.code===prefLang)?.path;
      const embMatch=(native.embeddedSubtitles??[]).find(sub=>detectSubtitleLang(`${sub.title||''} ${sub.language||''}`)?.code===prefLang);
      const chosen=extMatch??(embMatch?`embedded:${embMatch.index}`:null);
      if(chosen)changes.subtitle=chosen;
     }
     if(prefAudio!=='auto'&&st.audio===null){
      const audioMatch=(native.audioTracks??[]).find(tr=>detectSubtitleLang(`${tr.title||''} ${tr.language||''}`)?.code===prefAudio);
      if(audioMatch)changes.audio=audioMatch.index;
     }
     if(Object.keys(changes).length)await patchLivePlaybackState(native.mediaId,st.source,changes);
    }).catch(()=>{});
   }
   const bmQ=bookmarkQueueRef.current;
   const nextTitle=bmQ.length>0&&bookmarkIndexRef.current>=0&&bookmarkIndexRef.current+1<bmQ.length
    ?(bmQ[bookmarkIndexRef.current+1].label||bmQ[bookmarkIndexRef.current+1].media.title)
    :(qIdx>=0&&qIdx+1<queue.length?queue[qIdx+1].title:undefined);
   const res=await playLive(native.mediaId,start,false,canReuse,startNotice,nextTitle);
   setPlayback(active=>active?.mediaId===native.mediaId?{...active,session:res.session||active.session,phase:'ready'}:active);
   const activeSession=res.session||current?.session;
   if(activeSession){
    try{
     const savedAudioPreset=Number(localStorage.getItem('cinema-os-v2:mpv-audio-preset')||'0');
     if(savedAudioPreset===1||savedAudioPreset===2){
      void controlLivePlayback('audio-preset',activeSession,savedAudioPreset).catch(()=>{});
     }
     const savedSubScale=Number(localStorage.getItem('cinema-os-v2:mpv-sub-scale')||'1');
     if(Number.isFinite(savedSubScale)&&savedSubScale>=0.4&&savedSubScale<=2.5&&Math.abs(savedSubScale-1)>0.01){
      void controlLivePlayback('sub-scale',activeSession,savedSubScale).catch(()=>{});
     }
     const savedSubPos=Number(localStorage.getItem('cinema-os-v2:mpv-sub-pos')||'100');
     if(Number.isFinite(savedSubPos)&&savedSubPos>=50&&savedSubPos<=100&&savedSubPos!==100){
      void controlLivePlayback('sub-pos',activeSession,savedSubPos).catch(()=>{});
     }
    }catch{}
   }
  }catch(err){
   setPlayback({mediaId:native.mediaId,title:media.title,phase:'error',error:err instanceof Error?err.message:'原生播放启动失败'});
  }finally{switchingRef.current=false;playBusy.current=false;}
 },[]);

 const navigatePlayback=useCallback(async(direction:'previous'|'next',currentMediaId:number,fromEnded=false)=>{
  if(playBusy.current)return;
  const bmQueue=bookmarkQueueRef.current;
  if(bmQueue.length>0&&bookmarkIndexRef.current>=0){
   const nextIdx=direction==='next'?bookmarkIndexRef.current+1:bookmarkIndexRef.current-1;
   if(nextIdx>=0&&nextIdx<bmQueue.length){
    bookmarkIndexRef.current=nextIdx;
    const entry=bmQueue[nextIdx];
    const label=entry.label?` · ${entry.label}`:'';
    const prefix=entry.endPosition&&entry.endPosition>entry.position?'高光串烧':'书签合集';
    await launchPlay(entry.media,entry.position,`${prefix} ${nextIdx+1}/${bmQueue.length}${label}`,{queueIndex:nextIdx,queueTotal:bmQueue.length});
   }
   return;
  }
  const queue=playQueueRef.current;
  const idx=queue.findIndex(item=>item.nativeData?.mediaId===currentMediaId);
  if(idx>=0){
   const target=direction==='next'?queue[idx+1]:queue[idx-1];
   if(target)await launchPlay(target);
   return;
  }
  const controller=new AbortController();
  const prefs=await getLivePreferences(controller.signal).catch(()=>null);
  const vals=prefs&&typeof prefs.values==='object'&&prefs.values&&!Array.isArray(prefs.values)?prefs.values as Record<string,unknown>:{};
  if(fromEnded&&vals.autoNext===false)return;
  const scope=vals.queueScope==='series'?'series':'directory';
  const siblings=await getLiveSiblings(currentMediaId,scope,controller.signal).catch(()=>null);
  const target=direction==='next'?siblings?.next:siblings?.previous;
  if(target)await launchPlay(target);
 },[launchPlay]);

 const startPlay=useCallback(async(media:Media,startOverride?:number)=>{
  playQueueRef.current=[];
  bookmarkQueueRef.current=[];
  bookmarkIndexRef.current=-1;
  setActiveQueue([]);
  await launchPlay(media,startOverride);
 },[launchPlay]);

 const startPlayQueue=useCallback(async(queue:Media[])=>{
  if(!queue.length)return;
  bookmarkQueueRef.current=[];
  bookmarkIndexRef.current=-1;
  playQueueRef.current=queue;
  setActiveQueue(queue.map(media=>({media})));
  await launchPlay(queue[0]);
 },[launchPlay]);

 const startPlayBookmarkQueue=useCallback(async(entries:{media:Media;position:number;endPosition?:number|null;label?:string;tag?:string}[])=>{
  if(!entries.length)return;
  playQueueRef.current=[];
  bookmarkQueueRef.current=entries;
  bookmarkIndexRef.current=0;
  setActiveQueue(entries);
  const first=entries[0];
  const label=first.label?` · ${first.label}`:'';
  const prefix=first.endPosition&&first.endPosition>first.position?'高光串烧':'书签合集';
  await launchPlay(first.media,first.position,`${prefix} 1/${entries.length}${label}`,{queueIndex:0,queueTotal:entries.length});
 },[launchPlay]);

 const jumpPlayQueue=useCallback(async(index:number)=>{
  const bmQueue=bookmarkQueueRef.current;
  if(bmQueue.length>0){
   if(index<0||index>=bmQueue.length)return;
   bookmarkIndexRef.current=index;
   const entry=bmQueue[index];
   const label=entry.label?` · ${entry.label}`:'';
   const prefix=entry.endPosition&&entry.endPosition>entry.position?'高光串烧':'书签合集';
   await launchPlay(entry.media,entry.position,`${prefix} ${index+1}/${bmQueue.length}${label}`,{queueIndex:index,queueTotal:bmQueue.length});
   return;
  }
  const queue=playQueueRef.current;
  if(index<0||index>=queue.length)return;
  await launchPlay(queue[index]);
 },[launchPlay]);

 const removeFromPlayQueue=useCallback((index:number)=>{
  const bmQueue=bookmarkQueueRef.current;
  if(bmQueue.length>0){
   if(index<0||index>=bmQueue.length)return;
   const next=bmQueue.filter((_,i)=>i!==index);
   bookmarkQueueRef.current=next;
   if(bookmarkIndexRef.current>index)bookmarkIndexRef.current-=1;
   else if(bookmarkIndexRef.current>=next.length)bookmarkIndexRef.current=next.length-1;
   setActiveQueue(next);
   setPlayback(cur=>cur?{...cur,queueIndex:Math.max(0,bookmarkIndexRef.current),queueTotal:next.length}:cur);
   return;
  }
  const queue=playQueueRef.current;
  if(index<0||index>=queue.length)return;
  const next=queue.filter((_,i)=>i!==index);
  playQueueRef.current=next;
  setActiveQueue(next.map(media=>({media})));
  setPlayback(cur=>{
   if(!cur)return cur;
   const qIdx=next.findIndex(m=>m.nativeData?.mediaId===cur.mediaId);
   return {...cur,queueIndex:qIdx>=0?qIdx:undefined,queueTotal:next.length>1?next.length:undefined};
  });
 },[]);

 const shuffleRemainingQueue=useCallback(()=>{
  const curIdx=playbackRef.current?.queueIndex??0;
  const bmQueue=bookmarkQueueRef.current;
  if(bmQueue.length>curIdx+2){
   const head=bmQueue.slice(0,curIdx+1);
   const tail=bmQueue.slice(curIdx+1).sort(()=>Math.random()-0.5);
   const next=[...head,...tail];
   bookmarkQueueRef.current=next;
   setActiveQueue(next);
   return;
  }
  const queue=playQueueRef.current;
  if(queue.length>curIdx+2){
   const head=queue.slice(0,curIdx+1);
   const tail=queue.slice(curIdx+1).sort(()=>Math.random()-0.5);
   const next=[...head,...tail];
   playQueueRef.current=next;
   setActiveQueue(next.map(media=>({media})));
  }
 },[]);

 const movePlayQueueItem=useCallback((fromIdx:number,toIdx:number)=>{
  const bmQueue=bookmarkQueueRef.current;
  if(bmQueue.length>0){
   if(fromIdx<0||toIdx<0||fromIdx>=bmQueue.length||toIdx>=bmQueue.length||fromIdx===toIdx)return;
   const next=[...bmQueue];
   const [moved]=next.splice(fromIdx,1);
   next.splice(toIdx,0,moved);
   bookmarkQueueRef.current=next;
   const cur=bookmarkIndexRef.current;
   const nextCur=cur===fromIdx?toIdx:cur>fromIdx&&cur<=toIdx?cur-1:cur<fromIdx&&cur>=toIdx?cur+1:cur;
   bookmarkIndexRef.current=nextCur;
   setActiveQueue(next);
   setPlayback(p=>p?{...p,queueIndex:Math.max(0,nextCur),queueTotal:next.length}:p);
   return;
  }
  const queue=playQueueRef.current;
  if(fromIdx<0||toIdx<0||fromIdx>=queue.length||toIdx>=queue.length||fromIdx===toIdx)return;
  const next=[...queue];
  const [moved]=next.splice(fromIdx,1);
  next.splice(toIdx,0,moved);
  playQueueRef.current=next;
  const activeMid=playbackRef.current?.mediaId;
  const nextCur=activeMid?next.findIndex(m=>m.nativeData?.mediaId===activeMid):(playbackRef.current?.queueIndex??0);
  setActiveQueue(next.map(media=>({media})));
  setPlayback(p=>p?{...p,queueIndex:Math.max(0,nextCur),queueTotal:next.length}:p);
 },[]);

 const appendToPlayQueue=useCallback((additions:Media[],currentMedia?:Media)=>{
  const playable=additions.filter(m=>m.fileState!=='missing'&&m.nativeData?.mediaId);
  if(!playable.length)return 0;
  const base=playQueueRef.current.length?[...playQueueRef.current]:(currentMedia?[currentMedia]:[]);
  const seen=new Set(base.map(m=>m.id));
  const fresh=playable.filter(m=>!seen.has(m.id));
  if(!fresh.length)return 0;
  const next=[...base,...fresh];
  playQueueRef.current=next;
  const activeMid=playbackRef.current?.mediaId;
  const idx=activeMid?Math.max(0,next.findIndex(m=>m.nativeData?.mediaId===activeMid)):0;
  setActiveQueue(next.map(media=>({media})));
  setPlayback(p=>p?{...p,queueIndex:idx,queueTotal:next.length}:p);
  return fresh.length;
 },[]);

 useEffect(()=>{
  if(!enabled)return;
  return subscribeLivePlayback({
   onState:state=>{
    const err=typeof state.error==='string'&&state.error?state.error:undefined;
    const props=state.properties&&typeof state.properties==='object'&&!Array.isArray(state.properties)?state.properties as Record<string,unknown>:null;
    const timePos=props&&typeof props['time-pos']==='number'&&Number.isFinite(props['time-pos'])?props['time-pos']:undefined;
    const duration=props&&typeof props.duration==='number'&&Number.isFinite(props.duration)&&props.duration>0?props.duration:undefined;
    const paused=props&&typeof props.pause==='boolean'?props.pause:undefined;
    const muted=props&&typeof props.mute==='boolean'?props.mute:undefined;
    const minimized=props&&typeof props['window-minimized']==='boolean'?props['window-minimized']:undefined;
    const pip=typeof state.pip==='boolean'?state.pip:undefined;
    setPlayback(current=>current&&(!state.session||!current.session||state.session===current.session)?{
     ...current,
     session:typeof state.session==='string'?state.session:current.session,
     phase:typeof state.phase==='string'?state.phase:current.phase,
     error:err,
     ...(timePos!==undefined?{timePos}:{}),
     ...(duration!==undefined?{duration}:{}),
     ...(paused!==undefined?{paused}:{}),
     ...(muted!==undefined?{muted}:{}),
     ...(minimized!==undefined?{minimized}:{}),
     ...(pip!==undefined?{pip}:{}),
    }:current);
    const active=playbackRef.current;
    const bmIdx=bookmarkIndexRef.current;
    const bmEntry=bmIdx>=0?bookmarkQueueRef.current[bmIdx]:undefined;
    if(active&&bmEntry&&bmEntry.endPosition!=null&&bmEntry.endPosition>bmEntry.position+0.5&&timePos!==undefined&&paused===false&&timePos>=bmEntry.endPosition&&clipEndTriggeredRef.current!==bmIdx){
     clipEndTriggeredRef.current=bmIdx;
     if(bmIdx+1<bookmarkQueueRef.current.length){
      void navigatePlayback('next',active.mediaId,true);
     }else if(active.session){
      void controlLivePlayback('toggle-pause',active.session).catch(()=>{});
     }
    }else if(active&&active.seriesId&&timePos!==undefined&&duration!==undefined&&duration>60&&paused===false&&outroTriggeredRef.current!==active.mediaId){
     try{
      const raw=localStorage.getItem('cinema-os-v2:series-outro-skip');
      const map=raw?JSON.parse(raw) as Record<string,unknown>:null;
      const outro=map&&typeof map[`series:${active.seriesId}`]==='number'?Number(map[`series:${active.seriesId}`]):0;
      if(outro>0&&outro<duration/2&&duration-timePos<=outro){
       outroTriggeredRef.current=active.mediaId;
       void navigatePlayback('next',active.mediaId,true);
      }
     }catch{}
    }
   },
   onEvent:event=>{
    const detail=event.detail;
    if(event.kind==='error'&&typeof detail==='string'){
     setPlayback(current=>current?{...current,phase:'error',error:detail}:null);
     return;
    }
    const active=playbackRef.current;
    if(!active)return;
    if(typeof event.session==='string'&&active.session&&event.session!==active.session)return;
    if(event.kind==='previous')void navigatePlayback('previous',active.mediaId,false);
    else if(event.kind==='next')void navigatePlayback('next',active.mediaId,false);
    else if(event.kind==='ended')void navigatePlayback('next',active.mediaId,true);
    else if((event.kind==='set-intro'||event.kind==='set-outro')&&active.seriesId&&typeof detail==='string'){
     const sec=Math.max(0,Math.min(600,Math.floor(Number(detail)||0)));
     const key=event.kind==='set-intro'?'cinema-os-v2:series-intro-skip':'cinema-os-v2:series-outro-skip';
     try{
      const raw=localStorage.getItem(key);
      const map=raw?JSON.parse(raw) as Record<string,number>:{};
      if(sec>0)map[`series:${active.seriesId}`]=sec;
      else delete map[`series:${active.seriesId}`];
      localStorage.setItem(key,JSON.stringify(map));
     }catch{}
    }else if(event.kind==='cover-updated'||event.kind==='gallery-updated'||event.kind==='media-synced'){
     const targetId=Number(detail)||active.mediaId;
     window.dispatchEvent(new CustomEvent('avhub:media-synced',{detail:{mediaId:targetId,kind:event.kind}}));
     reload();
    }
   },
   onClosed:payload=>{
    if(switchingRef.current)return;
    const active=playbackRef.current;
    if(typeof payload.session==='string'&&active?.session&&payload.session!==active.session)return;
    setPlayback(null);
    reload();
    setTimeout(reload,500);
    if(payload.ended===true&&typeof payload.mediaId==='number'&&Number.isSafeInteger(payload.mediaId)){
     void navigatePlayback('next',payload.mediaId,true);
    }else if(payload.ended!==true){
     playQueueRef.current=[];
     bookmarkQueueRef.current=[];
     bookmarkIndexRef.current=-1;
     setActiveQueue([]);
    }
   },
  });
 },[enabled,reload,navigatePlayback]);

 useEffect(()=>{
  if(!enabled)return;
  const controller=new AbortController();
  setError('');
  void (async()=>{
   try{
    const [,rootsRaw,mediaPage1,continueRaw,favRaw,historyRaw,uhdRaw,scanRaw]=await Promise.all([
     readLive('/api/health',controller.signal),
     readLive('/api/roots',controller.signal),
     readLive('/api/media?page=1&page_size=48&sort=added',controller.signal),
     readLive('/api/media?page=1&page_size=12&view=continue&sort=recent',controller.signal).catch(()=>null),
     readLive('/api/media?page=1&page_size=12&favorite=true&sort=added',controller.signal).catch(()=>null),
     readLive('/api/media?page=1&page_size=12&view=history&sort=recent',controller.signal).catch(()=>null),
     readLive('/api/media?page=1&page_size=12&resolution=4K&watch_status=unwatched&sort=added',controller.signal).catch(()=>null),
     readLive('/api/scan',controller.signal).catch(()=>null),
    ]);
    if(controller.signal.aborted)return;
    const parsedRoots=liveRoots(rootsRaw);
    setRoots(parsedRoots);
    const first=livePage(mediaPage1);
    setItems(first.items.map(adaptLiveMedia));
    setHomeContinue(continueRaw?livePage(continueRaw).items.map(adaptLiveMedia):[]);
    setHomeFavorites(favRaw?livePage(favRaw).items.map(adaptLiveMedia):[]);
    setHomeHistory(historyRaw?livePage(historyRaw).items.map(adaptLiveMedia):[]);
    setHome4kUnwatched(uhdRaw?livePage(uhdRaw).items.map(adaptLiveMedia):[]);
    if(scanRaw)setScan(liveScanStatus(scanRaw));
    setReady(true);
    await new Promise<void>(resolve=>setTimeout(resolve,0));
    if(controller.signal.aborted)return;

    const [actorsRes,facetsRes,plRaw,recycleRaw]=await Promise.all([
     fetchLiveActors(controller.signal).catch(()=>[] as LiveActor[]),
     fetchLiveFacets(controller.signal).catch(()=>({formats:[],genres:[],makers:[],labels:[],series:[],actors:[]})),
     readLive('/api/playlists',controller.signal).catch(()=>null),
     readLive('/api/recycle-records?page=1',controller.signal).catch(()=>null),
     ...(parsedRoots.length?[readLive(`/api/file-permissions?ids=${parsedRoots.map(r=>r.id).join(',')}`,controller.signal).then(permsRaw=>{
      if(controller.signal.aborted||!Array.isArray(permsRaw))return;
      const map:Record<string,{rename:boolean;recycle:boolean;permanentDelete:boolean}>={};
      for(const row of permsRaw){
       if(row&&typeof row==='object'&&!Array.isArray(row)){
        const r=row as Record<string,unknown>;
        const id=typeof r.root_id==='number'?String(r.root_id):'';
        if(id)map[id]={rename:r.rename===true,recycle:r.recycle===true,permanentDelete:r.permanentDelete===true};
       }
      }
      setRootPerms(map);
     }).catch(()=>{})]:[]),
    ]);
    if(controller.signal.aborted)return;
    setActors(actorsRes);
    setFacets(facetsRes);
    if(recycleRaw)setRecycleRecords(liveRecycleRecords(recycleRaw).items);
    if(plRaw){
     const pls=livePlaylists(plRaw);
     setPlaylistMeta(pls);
     const plDetails=await Promise.all(pls.map(async pl=>{
      try{
       const d=livePlaylistDetail(await readLive(`/api/playlists/${pl.id}?page=1&page_size=100`,controller.signal));
       const adapted=d.items.map(adaptLiveMedia);
       return {playlist:{id:String(pl.id),name:pl.name,ids:adapted.map(m=>m.id)},media:adapted};
      }catch{return {playlist:{id:String(pl.id),name:pl.name,ids:[]},media:[] as Media[]};}
     }));
     if(controller.signal.aborted)return;
     setPlaylists(plDetails.map(entry=>entry.playlist));
     setPlaylistItems(Array.from(new Map(plDetails.flatMap(entry=>entry.media).map(m=>[m.id,m])).values()));
    }
   }catch(err){
    if(!controller.signal.aborted)setError(err instanceof Error?err.message:'连接本地服务失败');
   }
  })();
  return ()=>controller.abort();
 },[enabled,revision]);

 const syncItem=useCallback((updated:Media)=>{
  const replace=(list:Media[])=>list.some(item=>item.id===updated.id)?list.map(item=>item.id===updated.id?updated:item):list;
  setItems(prev=>prev.some(item=>item.id===updated.id)?prev.map(item=>item.id===updated.id?updated:item):[...prev,updated]);
  setHomeContinue(prev=>updated.watched?prev.filter(item=>item.id!==updated.id):replace(prev));
  setHomeFavorites(prev=>updated.favorite?(prev.some(item=>item.id===updated.id)?prev.map(item=>item.id===updated.id?updated:item):[updated,...prev].slice(0,12)):prev.filter(item=>item.id!==updated.id));
  setHomeHistory(prev=>replace(prev));
  setHome4kUnwatched(prev=>updated.watched?prev.filter(item=>item.id!==updated.id):replace(prev));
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
  const id=media.nativeData?.mediaId;if(!id)return null;
  const updated=await setLiveFavorite(id,!media.favorite);
  syncItem(updated);
  return updated;
 },[syncItem]);

 const toggleWatched=useCallback(async(media:Media)=>{
  const id=media.nativeData?.mediaId;if(!id)return null;
  const updated=await setLiveWatched(id,!media.watched);
  syncItem(updated);
  return updated;
 },[syncItem]);

 const updateRating=useCallback(async(media:Media,rating:number|null)=>{
  const id=media.nativeData?.mediaId;if(!id)return null;
  const updated=await setLiveRating(id,rating);
  syncItem(updated);
  return updated;
 },[syncItem]);

 const bindCatalog=useCallback(async(media:Media,payload:Record<string,unknown>)=>{
  const id=media.nativeData?.mediaId;if(!id)return null;
  const cat=await bindLiveCatalog(id,payload);
  syncItem(mergeLiveCatalog(media,cat));
  reload();
  return cat;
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

 const setPermission=useCallback(async(rootId:number,rename:boolean,recycle:boolean,permanentDelete:boolean)=>{
  await fileOpLive({action:'permissions',id:rootId,rename,recycle,permanentDelete});
  setRootPerms(prev=>({...prev,[String(rootId)]:{rename,recycle,permanentDelete}}));
 },[]);

 const getFileActions=useCallback(async(mediaId:number):Promise<LiveFileActions>=>{
  return parseLiveFileActions(await readLive(`/api/media/${mediaId}/file-actions`,new AbortController().signal));
 },[]);

 const activeScan=Boolean(scan&&['discovering','scanning','cancelling','running','paused'].includes(scan.status));
 activeScanRef.current=activeScan;
 useEffect(()=>{
  if(!enabled||!activeScan)return;
  const timer=setInterval(()=>{
   const controller=new AbortController();
   void readLive('/api/scan',controller.signal).then(raw=>{
    if(!raw){setScan(null);return;}
    const next=liveScanStatus(raw);
    setScan(next);
    if(!['discovering','scanning','cancelling','running','paused'].includes(next.status)){
     if(autoScanPendingRef.current){
      autoScanPendingRef.current=false;
      if(next.status==='completed'&&next.updated>0)setAutoScanNotice(`自动增量扫描完成，新增或更新 ${next.updated} 部作品`);
     }
     reload();
    }
   }).catch(()=>{});
  },1200);
  return ()=>clearInterval(timer);
 },[enabled,activeScan,reload]);

 useEffect(()=>{
  if(!enabled||!ready||!roots.length)return;
  const controller=new AbortController();
  let intervalTimer:ReturnType<typeof setInterval>|null=null;
  let startupTimer:ReturnType<typeof setTimeout>|null=null;
  const triggerQuietScan=()=>{
   if(playbackRef.current||activeScanRef.current)return;
   autoScanPendingRef.current=true;
   void startLiveScan().then(()=>readLive('/api/scan',new AbortController().signal)).then(raw=>{
    if(raw)setScan(liveScanStatus(raw));
   }).catch(()=>{autoScanPendingRef.current=false;});
  };
  void getLivePreferences(controller.signal).then(res=>{
   if(controller.signal.aborted)return;
   const vals=(res.values&&typeof res.values==='object'&&!Array.isArray(res.values)?res.values:{}) as Record<string,unknown>;
   const onStartup=vals.autoScanOnStartup===true;
   const intervalMin=typeof vals.autoScanIntervalMinutes==='number'?vals.autoScanIntervalMinutes:0;
   if(onStartup&&!autoScanTriggeredRef.current){
    autoScanTriggeredRef.current=true;
    startupTimer=setTimeout(triggerQuietScan,3500);
   }
   if(intervalMin>0){
    intervalTimer=setInterval(triggerQuietScan,intervalMin*60*1000);
   }
  }).catch(()=>{});
  return ()=>{
   controller.abort();
   if(startupTimer)clearTimeout(startupTimer);
   if(intervalTimer)clearInterval(intervalTimer);
  };
 },[enabled,ready,roots.length,revision]);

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
  const raw=await readLive('/api/scan',new AbortController().signal);
  const next=raw?liveScanStatus(raw):null;
  setScan(next);
  if(!next||!['discovering','scanning','cancelling','running','paused'].includes(next.status))reload();
  return next;
 },[reload]);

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

 const clearScanErrors=useCallback(async()=>{
  const raw=await clearLiveScanErrors();
  setScan(liveScanStatus(raw));
 },[]);

 const retryScanErrors=useCallback(async()=>{
  await retryLiveScanErrors();
  const raw=await readLive('/api/scan',new AbortController().signal);
  const next=raw?liveScanStatus(raw):null;
  setScan(next);
  if(!next||!['discovering','scanning','cancelling','running','paused'].includes(next.status))reload();
  return next;
 },[reload]);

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
 const batchLibrary=useCallback(async(payload:LiveBatchPayload)=>{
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

 const controlPlay=useCallback(async(action:'toggle-pause'|'toggle-mute'|'toggle-pip'|'pip-size'|'pip-corner'|'seek'|'seek-relative'|'bookmark'|'screenshot'|'ab-loop'|'frame-step'|'frame-back-step'|'speed-down'|'speed-up'|'speed-reset'|'brightness'|'contrast'|'saturation'|'gamma'|'sub-delay'|'sub-scale'|'sub-pos'|'audio-delay'|'audio-preset'|'reset-video',value?:number)=>{
  const session=playbackRef.current?.session;
  if(!session)return;
  await controlLivePlayback(action,session,value);
 },[]);

 const stepPlayQueue=useCallback(async(direction:'previous'|'next')=>{
  const active=playbackRef.current;
  if(!active)return;
  await navigatePlayback(direction,active.mediaId,false);
 },[navigatePlayback]);

 const clearPlayQueue=useCallback(()=>{
  playQueueRef.current=[];
  bookmarkQueueRef.current=[];
  bookmarkIndexRef.current=-1;
  setActiveQueue([]);
  setPlayback(p=>p?{...p,queueIndex:undefined,queueTotal:undefined}:p);
 },[]);

 return {ready,error,revision,items,homeContinue,homeFavorites,homeHistory,home4kUnwatched,actors,facets,roots,rootPerms,playlists,playlistItems,playlistMeta,recycleRecords,scan,autoScanNotice,clearAutoScanNotice:()=>setAutoScanNotice(null),playback,activeQueue,setPlayback,reload,cacheItem:syncItem,loadDetail,startPlay,startPlayQueue,startPlayBookmarkQueue,jumpPlayQueue,removeFromPlayQueue,clearPlayQueue,shuffleRemainingQueue,movePlayQueueItem,appendToPlayQueue,controlPlay,stepPlayQueue,closePlay,showPlay,playNext,addActorAlias,exportBackup,restoreBackup,checkUpdates,toggleFavorite,toggleWatched,updateRating,bindCatalog,setCover,resetCover,clearHistory,removeRoot,relocateRoot,batchLibrary,listSeries,loadSeriesDetail,addToPlaylist,addManyToPlaylist,createPlaylist,createPlaylistWithItems,renamePlaylist,removePlaylist,removePlaylistItem,removePlaylistItems,reorderPlaylist,setPermission,getFileActions,addRoot,startScan,pauseScan,resumeScan,cancelScan,clearScanErrors,retryScanErrors,queryMedia,listFolders};
}
