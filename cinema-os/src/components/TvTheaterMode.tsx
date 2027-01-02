import {useEffect,useMemo,useRef,useState} from 'react';
import {Bookmark,ChevronLeft,ChevronRight,Film,Gamepad2,Heart,Info,Layers,ListVideo,Maximize2,Minimize2,Play,RectangleHorizontal,RectangleVertical,Search,Shuffle,Star,X} from 'lucide-react';
import {Badge,Button} from './ui';
import {ActorAvatar} from './ActorAvatar';
import {isActorPrivate,isMediaPrivate,type PrivacyScope} from '../services/privacy';
import {isLiveArtPending,useLiveArtwork} from '../hooks/useLiveArtwork';
import {adaptLiveMedia,fetchLiveHoverPreview,fetchLiveMediaVersions,formatBytes,formatClock,listLiveBookmarks,livePlaylistDetail,loadLiveSeriesDetail,readLive,runLiveAppCommand,syncLiveCompanionState,type LiveBookmark,type LiveMediaQuery,type LiveMediaVersion} from '../services/LiveCatalog';
import type {Actor,Media} from '../types/catalog';
import type {SmartFilterPreset} from '../pages/Library';

function shortResBadge(raw:string):string{
 if(!raw||raw==='未提供')return '';
 if(/^(8K|4K|2K|1080P|720P|SD)$/i.test(raw.trim()))return raw.trim().toUpperCase();
 const parts=raw.split(/[×xX]/).map(s=>Number(s.trim()));
 const s=parts.length===2&&parts.every(Number.isFinite)?Math.min(parts[0],parts[1]):0;
 return s>=4320?'8K':s>=2160?'4K':s>=1440?'2K':s>=1080?'1080P':s>=720?'720P':s>0?'SD':'';
}

function TvPosterCard({
 media,
 focused,
 portrait,
 privacy,
 privacyScope='all',
 onFocus,
 onPlay,
}:{
 media:Media;
 focused:boolean;
 portrait:boolean;
 privacy:boolean;
 privacyScope?:PrivacyScope;
 onFocus:()=>void;
 onPlay:()=>void;
}){
 const m=useLiveArtwork(media,false);
 const hidden=isMediaPrivate(privacy,m.mediaType,privacyScope);
 const ref=useRef<HTMLButtonElement>(null);
 useEffect(()=>{
  if(focused)ref.current?.scrollIntoView({behavior:document.documentElement.dataset.reduced==='true'?'auto':'smooth',inline:'center',block:'nearest'});
 },[focused]);
 const art=hidden?'':(m.poster||m.backdrop);
 const resTag=shortResBadge(m.technical.resolution);
 return <button ref={ref} type="button" className={`tv-poster-card ${portrait?'is-portrait':''} ${focused?'is-focused':''}`} onMouseEnter={onFocus} onFocus={onFocus} onClick={onPlay}>
  <div className="tv-poster-art">
   {art?<img src={art} alt={hidden?'已隐藏':m.title} loading="lazy" decoding="async"/>:!hidden&&isLiveArtPending(m)?<div className="tv-poster-empty" aria-hidden="true"/>:<div className="tv-poster-empty">{hidden?'PRIVATE':'NO ART'}</div>}
   <div className="tv-poster-badges">
    {resTag&&<span className="tv-poster-res">{resTag}</span>}
    {m.favorite&&<span className="tv-poster-fav" aria-label="已收藏">♥</span>}
   </div>
   {m.duration>0&&<span className="tv-poster-dur">{m.duration}m</span>}
   {m.progress>0&&!m.watched&&<span className="tv-poster-bar"><i style={{width:`${Math.min(100,Math.round(m.progress))}%`}}/></span>}
  </div>
  <div className="tv-poster-title">{hidden?'隐私作品':m.title}</div>
 </button>;
}

function TvActorCard({
 actor,
 focused,
 privacy,
 privacyScope='all',
 onFocus,
 onSelect,
}:{
 actor:Actor & {mediaCount?:number};
 focused:boolean;
 privacy:boolean;
 privacyScope?:PrivacyScope;
 onFocus:()=>void;
 onSelect:()=>void;
}){
 const ref=useRef<HTMLButtonElement>(null);
 useEffect(()=>{
  if(focused)ref.current?.scrollIntoView({behavior:document.documentElement.dataset.reduced==='true'?'auto':'smooth',inline:'center',block:'nearest'});
 },[focused]);
 const hidden=isActorPrivate(privacy,actor.category,privacyScope);
 return <button ref={ref} type="button" className={`tv-actor-card ${focused?'is-focused':''}`} onMouseEnter={onFocus} onFocus={onFocus} onClick={onSelect}>
  <div className="tv-actor-avatar">
   <ActorAvatar name={actor.name} portrait={actor.portrait} alt={hidden?'隐私演员':actor.name} privateImage={hidden} large/>
  </div>
  <strong>{hidden?'隐私演员':actor.name}</strong>
  {typeof actor.mediaCount==='number'&&actor.mediaCount>0&&<small>{actor.mediaCount} 部作品</small>}
 </button>;
}

export function TvTheaterMode({
 rows,
 allItems,
 playlists=[],
 smartPresets=[],
 actors=[],
 privacy,
 privacyScope='all',
 onQueryLibrary,
 onPlay,
 onPlayAt,
 onPlayQueue,
 onOpenDetail,
 onOpenMediaId,
 onToggleFavorite,
 onClose,
}:{
 rows:{id:string;title:string;items:readonly Media[]}[];
 allItems:readonly Media[];
 playlists?:readonly {id:string;name:string;ids:string[]}[];
 smartPresets?:readonly SmartFilterPreset[];
 actors?:readonly (Actor & {mediaCount?:number})[];
 privacy:boolean;
 privacyScope?:PrivacyScope;
 onQueryLibrary?:(params:LiveMediaQuery,signal:AbortSignal)=>Promise<{items:Media[];total:number;page:number;pages:number}>;
 onPlay:(m:Media)=>void;
 onPlayAt?:(m:Media,seconds:number)=>void;
 onPlayQueue?:(items:Media[],shuffle?:boolean)=>void;
 onOpenDetail:(m:Media)=>void;
 onOpenMediaId?:(mediaId:number)=>void;
 onToggleFavorite:(m:Media)=>void;
 onClose:()=>void;
}){
 const tabs=useMemo(()=>[
  {id:'browse',title:'全部片库',items:[] as readonly Media[]},
  ...rows.filter(r=>r.items.length>0),
  ...(smartPresets.length?[{id:'smart',title:'智能片单',items:[] as readonly Media[]}]:[]),
  ...(playlists.length?[{id:'playlists',title:'我的片单',items:[] as readonly Media[]}]:[]),
  ...(actors.length?[{id:'actors',title:'演员',items:[] as readonly Media[]}]:[]),
 ],[rows,smartPresets.length,playlists.length,actors.length]);

 const [tabIdx,setTabIdx]=useState(()=>tabs.length>1?1:0);
 const [colIdx,setColIdx]=useState(0);
 const [prevTabIdx,setPrevTabIdx]=useState<number|null>(null);
 const [gamepadConnected,setGamepadConnected]=useState(false);
 const [isFullscreen,setIsFullscreen]=useState(false);
 const [portraitCards,setPortraitCards]=useState<boolean>(()=>{try{return localStorage.getItem('cinema-os-v2:tv-aspect')==='portrait';}catch{return false;}});
 const [motionBg,setMotionBg]=useState<boolean>(()=>{try{return localStorage.getItem('cinema-os-v2:tv-motion-bg')!=='0';}catch{return true;}});
 const [hudIdle,setHudIdle]=useState(false);
 const [clockStr,setClockStr]=useState(()=>new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}));
 const [osdToast,setOsdToast]=useState('');

 // Full-library TV browse & search state
 const [searchText,setSearchText]=useState('');
 const [browseFilter,setBrowseFilter]=useState<'all'|'4k'|'unwatched'|'fav'|'zh'>('all');
 const [browseSort,setBrowseSort]=useState<'added'|'rating'|'duration'|'title'>('added');
 const [browsePage,setBrowsePage]=useState(1);
 const [browseItems,setBrowseItems]=useState<Media[]>([]);
 const [browseTotal,setBrowseTotal]=useState(0);
 const [browsePages,setBrowsePages]=useState(1);
 const [browseLoading,setBrowseLoading]=useState(false);

 // Playlist channel state
 const [selectedPlId,setSelectedPlId]=useState(()=>playlists[0]?.id??'');
 const [plItems,setPlItems]=useState<Media[]>([]);
 const [plLoading,setPlLoading]=useState(false);

 // Smart preset dynamic channel state
 const [selectedSmartId,setSelectedSmartId]=useState(()=>smartPresets[0]?.id??'');
 const [smartItems,setSmartItems]=useState<Media[]>([]);
 const [smartLoading,setSmartLoading]=useState(false);

 // Dynamic preview backdrop frames
 const [previewFrames,setPreviewFrames]=useState<string[]>([]);
 const [previewIdx,setPreviewIdx]=useState(0);

 // Quick drawer state (bookmarks / episodes / versions) with keyboard/gamepad focus
 const [drawerOpen,setDrawerOpen]=useState(false);
 const [drawerTab,setDrawerTab]=useState<'bookmarks'|'episodes'|'versions'>('bookmarks');
 const [drawerIdx,setDrawerIdx]=useState(0);
 const [focusedBookmarks,setFocusedBookmarks]=useState<LiveBookmark[]>([]);
 const [focusedVersions,setFocusedVersions]=useState<LiveMediaVersion[]>([]);
 const [focusedEpisodes,setFocusedEpisodes]=useState<Media[]>([]);

 const searchInputRef=useRef<HTMLInputElement>(null);
 const trackRef=useRef<HTMLDivElement>(null);
 const idleTimerRef=useRef<ReturnType<typeof setTimeout>|null>(null);
 const toastTimerRef=useRef<ReturnType<typeof setTimeout>|null>(null);

 const showOsd=(msg:string)=>{
  setOsdToast(msg);
  if(toastTimerRef.current)clearTimeout(toastTimerRef.current);
  toastTimerRef.current=setTimeout(()=>setOsdToast(''),1700);
 };

 const safeTab=Math.min(tabIdx,Math.max(0,tabs.length-1));
 const curTab=tabs[safeTab];
 const isBrowse=curTab?.id==='browse';
 const isSmart=curTab?.id==='smart';
 const isPlaylists=curTab?.id==='playlists';
 const isActors=curTab?.id==='actors';

 // Wake HUD on any interaction, fade after 4s idle
 const bumpHud=()=>{
  setHudIdle(false);
  if(idleTimerRef.current)clearTimeout(idleTimerRef.current);
  idleTimerRef.current=setTimeout(()=>{
   const activeEl=document.activeElement;
   const typing=activeEl&&(activeEl.tagName==='INPUT'||activeEl.tagName==='TEXTAREA'||activeEl.tagName==='SELECT');
   if(!typing)setHudIdle(true);
  },4000);
 };

 useEffect(()=>{
  const id=setInterval(()=>setClockStr(new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})),20000);
  const prevHtml=document.documentElement.style.overflow;
  const prevBody=document.body.style.overflow;
  document.documentElement.style.overflow='hidden';
  document.body.style.overflow='hidden';
  bumpHud();
  return ()=>{
   clearInterval(id);
   if(idleTimerRef.current)clearTimeout(idleTimerRef.current);
   if(toastTimerRef.current)clearTimeout(toastTimerRef.current);
   document.documentElement.style.overflow=prevHtml;
   document.body.style.overflow=prevBody;
  };
 },[]);

 // Load dynamic smart preset items when in smart channel
 useEffect(()=>{
  if(!isSmart||!smartPresets.length||!onQueryLibrary)return;
  const preset=smartPresets.find(p=>p.id===selectedSmartId)??smartPresets[0];
  if(!preset)return;
  const ctrl=new AbortController();
  setSmartLoading(true);
  const params:LiveMediaQuery={
   page:1,
   page_size:48,
   sort:preset.sort||'added',
   ...(preset.query?{q:preset.query}:{}),
   ...(preset.resolution==='8K'||preset.resolution==='4K'||preset.resolution==='QHD'||preset.resolution==='FHD'||preset.resolution==='HD'||preset.resolution==='SD'?{resolution:preset.resolution}:{}),
   ...(preset.genre?{genre:preset.genre}:{}),
   ...(preset.watch==='unwatched'||preset.watch==='watched'?{watch_status:preset.watch}:{}),
   ...(preset.actor?{actor:preset.actor}:{}),
   ...(preset.subtitles==='has'||preset.subtitles==='none'||preset.subtitles==='zh'?{subtitles:preset.subtitles}:{}),
   ...(preset.ratingFilter==='4plus'||preset.ratingFilter==='5'||preset.ratingFilter==='rated'||preset.ratingFilter==='unrated'?{rating_filter:preset.ratingFilter}:{}),
   ...(preset.hdrOnly==='yes'?{hdr_only:'yes'}:{}),
  };
  void onQueryLibrary(params,ctrl.signal).then(res=>{
   if(!ctrl.signal.aborted){setSmartItems(res.items);setColIdx(0);}
  }).catch(()=>{if(!ctrl.signal.aborted)setSmartItems([]);}).finally(()=>{if(!ctrl.signal.aborted)setSmartLoading(false);});
  return ()=>ctrl.abort();
 },[isSmart,selectedSmartId,smartPresets,onQueryLibrary]);

 // Load playlist items when in playlists channel
 useEffect(()=>{
  if(!isPlaylists||!selectedPlId)return;
  const pl=playlists.find(p=>p.id===selectedPlId)??playlists[0];
  if(!pl)return;
  if(!onQueryLibrary){
   const byId=new Map(allItems.map(m=>[m.id,m]));
   setPlItems(pl.ids.map(id=>byId.get(id)).filter((m):m is Media=>Boolean(m)));
   setColIdx(0);
   return;
  }
  const numId=Number(pl.id);
  if(!Number.isSafeInteger(numId)||numId<=0)return;
  const ctrl=new AbortController();
  setPlLoading(true);
  void readLive(`/api/playlists/${numId}?page=1&page_size=48`,ctrl.signal).then(raw=>{
   if(ctrl.signal.aborted)return;
   const detail=livePlaylistDetail(raw);
   const adapted=detail.items.flatMap(it=>{
    if(!it||typeof it!=='object'||Array.isArray(it))return [];
    try{return [adaptLiveMedia(it as Record<string,unknown>)];}catch{return [];}
   });
   setPlItems(adapted);
   setColIdx(0);
  }).catch(()=>{if(!ctrl.signal.aborted)setPlItems([]);}).finally(()=>{if(!ctrl.signal.aborted)setPlLoading(false);});
  return ()=>ctrl.abort();
 },[isPlaylists,selectedPlId,playlists,onQueryLibrary,allItems]);

 // Load full-library browse items
 useEffect(()=>{
  if(!isBrowse)return;
  if(!onQueryLibrary){
   const q=searchText.trim().toLowerCase();
   const list=allItems.filter(m=>{
    if(q&&![m.title,m.mediaType==='jav'?m.number:'',...m.cast.map(a=>a.name),...m.genres].some(s=>s.toLowerCase().includes(q)))return false;
    if(browseFilter==='4k'&&!['4K','8K'].includes(shortResBadge(m.technical.resolution)))return false;
    if(browseFilter==='unwatched'&&m.watched)return false;
    if(browseFilter==='fav'&&!m.favorite)return false;
    return true;
   });
   setBrowseItems(list.slice((browsePage-1)*36,browsePage*36));
   setBrowseTotal(list.length);
   setBrowsePages(Math.max(1,Math.ceil(list.length/36)));
   setColIdx(0);
   return;
  }
  const ctrl=new AbortController();
  const timer=setTimeout(()=>{
   setBrowseLoading(true);
   const qParams:LiveMediaQuery={
    page:browsePage,
    page_size:36,
    sort:browseSort,
    ...(searchText.trim()?{q:searchText.trim()}:{}),
    ...(browseFilter==='4k'?{resolution:'4K'}:{}),
    ...(browseFilter==='unwatched'?{watch_status:'unwatched'}:{}),
    ...(browseFilter==='fav'?{favorite:true}:{}),
    ...(browseFilter==='zh'?{has_subtitles:'zh'}:{}),
   };
   void onQueryLibrary(qParams,ctrl.signal).then(res=>{
    if(ctrl.signal.aborted)return;
    setBrowseItems(res.items);
    setBrowseTotal(res.total);
    setBrowsePages(Math.max(1,res.pages));
    setColIdx(0);
   }).catch(()=>{}).finally(()=>{
    if(!ctrl.signal.aborted)setBrowseLoading(false);
   });
  },searchText.trim()?180:0);
  return ()=>{clearTimeout(timer);ctrl.abort();};
 },[isBrowse,onQueryLibrary,allItems,searchText,browseFilter,browseSort,browsePage]);

 const toggleAspect=()=>{
  setPortraitCards(v=>{
   const next=!v;
   try{localStorage.setItem('cinema-os-v2:tv-aspect',next?'portrait':'landscape');}catch{}
   showOsd(next?'已切换为竖版海报':'已切换为横版剧照');
   return next;
  });
 };

 const toggleMotionBg=()=>{
  setMotionBg(v=>{
   const next=!v;
   try{localStorage.setItem('cinema-os-v2:tv-motion-bg',next?'1':'0');}catch{}
   showOsd(next?'动态预览背景已开启':'动态预览背景已关闭');
   return next;
  });
 };

 const exitTheater=()=>{
  void runLiveAppCommand('exit-fullscreen').catch(()=>{});
  if(document.fullscreenElement)void document.exitFullscreen?.().catch(()=>{});
  onClose();
 };

 const toggleFullscreen=()=>{
  if(window.cinemaReadOnly?.appCommand){
   void runLiveAppCommand('toggle-fullscreen').then(res=>{
    const fs=Boolean(res?.fullscreen);
    setIsFullscreen(fs);
    showOsd(fs?'已进入全屏模式':'已退出全屏');
   }).catch(()=>{});
  }else if(!document.fullscreenElement){
   void document.documentElement.requestFullscreen?.().then(()=>{setIsFullscreen(true);showOsd('已进入全屏模式');}).catch(()=>{});
  }else{
   void document.exitFullscreen?.().then(()=>{setIsFullscreen(false);showOsd('已退出全屏');}).catch(()=>{});
  }
 };

 const visibleActors=useMemo(()=>actors.slice(0,48),[actors]);
 const activeList:readonly Media[]=isBrowse?browseItems:isSmart?smartItems:isPlaylists?plItems:isActors?[]:(curTab?.items.slice(0,36)??[]);
 const activeCount=isActors?visibleActors.length:activeList.length;
 const safeCol=activeCount?Math.min(colIdx,activeCount-1):0;
 const focusedRaw=isActors?undefined:activeList[safeCol];
 const focusedActor=isActors?visibleActors[safeCol]:undefined;
 const focused=useLiveArtwork(focusedRaw??(allItems[0] as Media),true);

 const hidden=Boolean(!isActors&&focused&&isMediaPrivate(privacy,focused.mediaType,privacyScope));

 // Sync current TV Theater focus to LAN Companion for live remote echo
 useEffect(()=>{
  const target=isActors?undefined:focusedRaw;
  syncLiveCompanionState({
   tv:{
    open:true,
    mediaId:target?.nativeData?.mediaId,
    title:isActors?(focusedActor?.name?`演员：${focusedActor.name}`:undefined):target?.title,
    res:target?.technical?.resolution||undefined,
    duration:target?.duration?target.duration*60:undefined,
    favorite:Boolean(target?.favorite),
    section:curTab?.title,
   },
  });
 },[isActors,focusedRaw?.nativeData?.mediaId,focusedRaw?.title,focusedRaw?.technical?.resolution,focusedRaw?.duration,focusedRaw?.favorite,focusedActor?.name,curTab?.title]);

 useEffect(()=>()=>{syncLiveCompanionState({tv:{open:false}});},[]);

 // Dynamic preview backdrop loader (1.2s dwell -> cycle frames every 2.4s)
 useEffect(()=>{
  setPreviewFrames([]);
  setPreviewIdx(0);
  const mediaId=focusedRaw?.nativeData?.mediaId;
  if(!motionBg||isActors||hidden||!mediaId||focusedRaw?.fileState==='missing')return;
  const ctrl=new AbortController();
  const dwell=setTimeout(()=>{
   void fetchLiveHoverPreview(mediaId,ctrl.signal).then(frames=>{
    if(!ctrl.signal.aborted&&frames.length>1)setPreviewFrames(frames);
   }).catch(()=>{});
  },1200);
  return ()=>{clearTimeout(dwell);ctrl.abort();};
 },[motionBg,isActors,hidden,focusedRaw?.nativeData?.mediaId,focusedRaw?.fileState]);

 useEffect(()=>{
  if(previewFrames.length<=1)return;
  const id=setInterval(()=>setPreviewIdx(i=>(i+1)%previewFrames.length),2400);
  return ()=>clearInterval(id);
 },[previewFrames]);

 // Fetch bookmarks, versions & series episodes for focused live media
 useEffect(()=>{
  setFocusedBookmarks([]);
  setFocusedVersions([]);
  setFocusedEpisodes([]);
  setDrawerOpen(false);
  setDrawerIdx(0);
  const mediaId=focusedRaw?.nativeData?.mediaId;
  if(isActors||hidden||!mediaId||!onQueryLibrary)return;
  const ctrl=new AbortController();
  const timer=setTimeout(()=>{
   void listLiveBookmarks(mediaId,ctrl.signal).then(res=>{if(!ctrl.signal.aborted)setFocusedBookmarks(res);}).catch(()=>{});
   void fetchLiveMediaVersions(mediaId,ctrl.signal).then(res=>{if(!ctrl.signal.aborted)setFocusedVersions(res);}).catch(()=>{});
   const sid=focusedRaw?.nativeData?.seriesId;
   if(sid){
    void loadLiveSeriesDetail(sid,null,1,ctrl.signal).then(res=>{if(!ctrl.signal.aborted&&res.items.length>1)setFocusedEpisodes(res.items);}).catch(()=>{});
   }
  },220);
  return ()=>{clearTimeout(timer);ctrl.abort();};
 },[isActors,hidden,focusedRaw?.nativeData?.mediaId,focusedRaw?.nativeData?.seriesId,onQueryLibrary]);

 const drawerTabs=useMemo(()=>([
  ...(focusedBookmarks.length?['bookmarks' as const]:[]),
  ...(focusedEpisodes.length>1?['episodes' as const]:[]),
  ...(focusedVersions.length?['versions' as const]:[]),
 ]),[focusedBookmarks.length,focusedEpisodes.length,focusedVersions.length]);

 const drawerLen=drawerTab==='bookmarks'?focusedBookmarks.length:drawerTab==='episodes'?focusedEpisodes.length:focusedVersions.length;
 const safeDrawerIdx=drawerLen?Math.min(drawerIdx,drawerLen-1):0;

 const activateDrawerItem=(idx:number)=>{
  if(!focused)return;
  if(drawerTab==='bookmarks'){
   const bm=focusedBookmarks[idx];
   if(!bm)return;
   showOsd(`空降书签 ${formatClock(bm.position)}`);
   if(onPlayAt)onPlayAt(focused,bm.position);else onPlay(focused);
  }else if(drawerTab==='episodes'){
   const ep=focusedEpisodes[idx];
   if(ep)onPlay(ep);
  }else{
   const v=focusedVersions[idx];
   if(!v)return;
   const found=allItems.find(x=>x.nativeData?.mediaId===v.id);
   if(found)onPlay(found);
   else if(onOpenMediaId){exitTheater();onOpenMediaId(v.id);}
  }
 };

 const handleFavorite=(m:Media)=>{
  onToggleFavorite(m);
  showOsd(m.favorite?'已取消收藏':'♥ 已加入收藏');
 };

 const stateRef=useRef({safeTab,safeCol,prevTabIdx,tabs,activeList,activeCount,isBrowse,isActors,browsePage,browsePages,focused:focusedRaw,focusedActor,drawerOpen,drawerTab,drawerTabs,drawerLen,safeDrawerIdx});
 stateRef.current={safeTab,safeCol,prevTabIdx,tabs,activeList,activeCount,isBrowse,isActors,browsePage,browsePages,focused:focusedRaw,focusedActor,drawerOpen,drawerTab,drawerTabs,drawerLen,safeDrawerIdx};

 const openSearch=(initial='')=>{
  if(stateRef.current.safeTab!==0)setPrevTabIdx(stateRef.current.safeTab);
  setTabIdx(0);
  setDrawerOpen(false);
  if(initial){setSearchText(initial);setBrowsePage(1);showOsd(`筛选：${initial}`);}
  bumpHud();
  if(!initial)requestAnimationFrame(()=>searchInputRef.current?.focus());
 };

 const openQuickDrawer=()=>{
  const dt=stateRef.current.drawerTabs;
  if(!dt.length){showOsd('当前影片暂无书签、剧集或多版本');return;}
  if(!dt.includes(stateRef.current.drawerTab))setDrawerTab(dt[0]);
  setDrawerIdx(0);
  setDrawerOpen(v=>!v);
 };

 const pickRandom=()=>{
  bumpHud();
  const len=stateRef.current.activeCount;
  if(len>0){
   const next=Math.floor(Math.random()*len);
   setColIdx(next);
   showOsd(`随机定位第 ${next+1} 项`);
  }
 };

 const move=(dr:number,dc:number)=>{
  bumpHud();
  const st=stateRef.current;
  if(st.drawerOpen){
   if(dr!==0&&st.drawerLen>0){
    setDrawerIdx((st.safeDrawerIdx+dr+st.drawerLen)%st.drawerLen);
   }else if(dc!==0&&st.drawerTabs.length>1){
    const cur=Math.max(0,st.drawerTabs.indexOf(st.drawerTab));
    const nextTab=st.drawerTabs[(cur+dc+st.drawerTabs.length)%st.drawerTabs.length];
    setDrawerTab(nextTab);
    setDrawerIdx(0);
   }
   return;
  }
  if(dr!==0){
   const nt=(st.safeTab+dr+st.tabs.length)%st.tabs.length;
   setPrevTabIdx(null);
   setTabIdx(nt);
   setColIdx(0);
   setDrawerOpen(false);
   showOsd(st.tabs[nt]?.title||'');
   return;
  }
  if(dc!==0&&st.activeCount){
   const next=st.safeCol+dc;
   if(next>=st.activeCount&&st.isBrowse&&st.browsePage<st.browsePages){
    setBrowsePage(p=>{const np=p+1;showOsd(`第 ${np} / ${st.browsePages} 页`);return np;});
   }else if(next<0&&st.isBrowse&&st.browsePage>1){
    setBrowsePage(p=>{const np=p-1;showOsd(`第 ${np} / ${st.browsePages} 页`);return np;});
   }else{
    setColIdx(Math.max(0,Math.min(st.activeCount-1,next)));
   }
  }
 };

 useEffect(()=>{
  const onKey=(e:KeyboardEvent)=>{
   bumpHud();
   const target=e.target as HTMLElement|null;
   const inInput=Boolean(target&&(target.tagName==='INPUT'||target.tagName==='TEXTAREA'));
   if(inInput){
    if(e.key==='Escape'||e.key==='Enter'||e.key==='ArrowDown'){e.preventDefault();searchInputRef.current?.blur();}
    return;
   }
   const st=stateRef.current;
   if(e.key==='F11'){e.preventDefault();toggleFullscreen();return;}
   if(e.key==='Escape'||e.key==='Backspace'){
    e.preventDefault();
    if(st.drawerOpen){setDrawerOpen(false);}
    else if(e.key==='Backspace'&&st.isBrowse&&st.prevTabIdx!==null){setTabIdx(st.prevTabIdx);setPrevTabIdx(null);setSearchText('');showOsd(`返回 ${st.tabs[st.prevTabIdx]?.title||''}`);}
    else exitTheater();
   }
   else if(e.key==='/'||e.key.toLowerCase()==='s'){e.preventDefault();openSearch();}
   else if(e.key==='ArrowUp'){e.preventDefault();move(-1,0);}
   else if(e.key==='ArrowDown'){e.preventDefault();move(1,0);}
   else if(e.key==='ArrowLeft'){e.preventDefault();move(0,e.shiftKey?-5:-1);}
   else if(e.key==='ArrowRight'){e.preventDefault();move(0,e.shiftKey?5:1);}
   else if(e.key==='PageUp'){e.preventDefault();move(0,-5);}
   else if(e.key==='PageDown'){e.preventDefault();move(0,5);}
   else if(e.key==='Home'){e.preventDefault();setColIdx(0);}
   else if(e.key==='End'){e.preventDefault();if(st.activeCount)setColIdx(st.activeCount-1);}
   else if(e.key==='Tab'){e.preventDefault();move(e.shiftKey?-1:1,0);}
   else if(e.key==='Enter'||e.key===' '){
    e.preventDefault();
    if(st.drawerOpen)activateDrawerItem(st.safeDrawerIdx);
    else if(st.isActors&&st.focusedActor)openSearch(st.focusedActor.name);
    else if(st.focused){
     if(e.shiftKey&&onPlayAt){onPlayAt(st.focused,0);showOsd('从 00:00 重新播放');}
     else onPlay(st.focused);
    }
   }
   else if(/^[1-9]$/.test(e.key)&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!st.drawerOpen){
    const targetTab=Number(e.key)-1;
    if(targetTab<st.tabs.length){
     e.preventDefault();
     setTabIdx(targetTab);setColIdx(0);
     showOsd(`频道：${st.tabs[targetTab]?.title||''}`);
    }
   }
   else if(e.key.toLowerCase()==='q'&&!st.isActors&&onPlayQueue&&st.activeList.length>0){
    e.preventDefault();
    const rest=st.activeList.slice(st.safeCol).filter(m=>m.fileState!=='missing');
    if(rest.length){onPlayQueue(rest,false);showOsd(`连播当前频道剩余 ${rest.length} 部`);}
   }
   else if(e.key.toLowerCase()==='f'&&st.focused){e.preventDefault();handleFavorite(st.focused);}
   else if(e.key.toLowerCase()==='i'&&st.focused){e.preventDefault();exitTheater();onOpenDetail(st.focused);}
   else if(e.key.toLowerCase()==='b'&&!st.isActors){e.preventDefault();openQuickDrawer();}
   else if(e.key.toLowerCase()==='r'){e.preventDefault();pickRandom();}
  };
  window.addEventListener('keydown',onKey);
  const onRemote=(ev:Event)=>{
   const action=(ev as CustomEvent<string>).detail;
   bumpHud();
   const st=stateRef.current;
   if(action==='up')move(-1,0);
   else if(action==='down')move(1,0);
   else if(action==='left')move(0,-1);
   else if(action==='right')move(0,1);
   else if(action==='ok'){
    if(st.drawerOpen)activateDrawerItem(st.safeDrawerIdx);
    else if(st.isActors&&st.focusedActor)openSearch(st.focusedActor.name);
    else if(st.focused)onPlay(st.focused);
   }else if(action==='back'){
    if(st.drawerOpen)setDrawerOpen(false);
    else if(st.isBrowse&&st.prevTabIdx!==null){setTabIdx(st.prevTabIdx);setPrevTabIdx(null);setSearchText('');showOsd(`返回 ${st.tabs[st.prevTabIdx]?.title||''}`);}
    else exitTheater();
   }else if(action==='favorite'&&st.focused)handleFavorite(st.focused);
   else if(action==='random')pickRandom();
   else if(action.startsWith('search:')){
    const q=action.slice(7).trim();
    if(q){openSearch(q);showOsd(`手机搜片：${q}`);}
   }
  };
  window.addEventListener('avhub:tv-remote-action',onRemote);
  return ()=>{window.removeEventListener('keydown',onKey);window.removeEventListener('avhub:tv-remote-action',onRemote);};
 },[onClose,onPlay,onOpenDetail,onToggleFavorite]);

 useEffect(()=>{
  let raf=0;
  let lastMove=0;
  const prevBtns=new Map<number,boolean>();
  const onConn=()=>{setGamepadConnected(true);showOsd('游戏手柄已连接');};
  const onDisc=()=>setGamepadConnected(navigator.getGamepads?.().some(Boolean)??false);
  window.addEventListener('gamepadconnected',onConn);
  window.addEventListener('gamepaddisconnected',onDisc);
  const poll=()=>{
   const pads=navigator.getGamepads?.()??[];
   const pad=pads.find(Boolean);
   if(pad){
    setGamepadConnected(true);
    const now=performance.now();
    const axX=pad.axes[0]??0,axY=pad.axes[1]??0;
    const up=pad.buttons[12]?.pressed||axY<-0.55;
    const down=pad.buttons[13]?.pressed||axY>0.55;
    const left=pad.buttons[14]?.pressed||axX<-0.55;
    const right=pad.buttons[15]?.pressed||axX>0.55;
    if(now-lastMove>165){
     if(up){move(-1,0);lastMove=now;}
     else if(down){move(1,0);lastMove=now;}
     else if(left){move(0,-1);lastMove=now;}
     else if(right){move(0,1);lastMove=now;}
    }
    const edge=(idx:number)=>Boolean(pad.buttons[idx]?.pressed)&&!prevBtns.get(idx);
    const st=stateRef.current;
    if(edge(0)){
     if(st.drawerOpen)activateDrawerItem(st.safeDrawerIdx);
     else if(st.isActors&&st.focusedActor)openSearch(st.focusedActor.name);
     else if(st.focused)onPlay(st.focused);
    }
    else if(edge(1)){
     if(st.drawerOpen)setDrawerOpen(false);
     else if(st.isBrowse&&st.prevTabIdx!==null){setTabIdx(st.prevTabIdx);setPrevTabIdx(null);setSearchText('');}
     else exitTheater();
    }
    else if(edge(2)&&st.focused){exitTheater();onOpenDetail(st.focused);}
    else if(edge(3)&&st.focused)handleFavorite(st.focused);
    else if(edge(4))move(-1,0);
    else if(edge(5))move(1,0);
    [0,1,2,3,4,5].forEach(i=>prevBtns.set(i,Boolean(pad.buttons[i]?.pressed)));
   }
   raf=requestAnimationFrame(poll);
  };
  raf=requestAnimationFrame(poll);
  return ()=>{
   cancelAnimationFrame(raf);
   window.removeEventListener('gamepadconnected',onConn);
   window.removeEventListener('gamepaddisconnected',onDisc);
  };
 },[onClose,onPlay,onOpenDetail,onToggleFavorite]);

 const staticBg=isActors?(focusedActor&&!isActorPrivate(privacy,focusedActor.category,privacyScope)?focusedActor.portrait:''):(!hidden&&focused?(focused.backdrop||focused.poster):'');
 const activeBg=(!isActors&&motionBg&&previewFrames.length>0)?previewFrames[previewIdx%previewFrames.length]:staticBg;
 const heroSpecs=!isActors&&focused?[
  shortResBadge(focused.technical.resolution),
  focused.technical.video&&focused.technical.video!=='未提供'?focused.technical.video.split('·')[0].trim().toUpperCase():'',
  focused.technical.container&&focused.technical.container!=='未提供'?focused.technical.container.toUpperCase():'',
  focused.fileSizeBytes&&focused.fileSizeBytes>0?formatBytes(focused.fileSizeBytes):'',
 ].filter(Boolean):[];
 const hasQuickExtras=drawerTabs.length>0;

 return <div className={`tv-theater-overlay ${hudIdle&&!drawerOpen?'is-hud-idle':''}`} role="dialog" aria-modal="true" aria-label="客厅大屏剧场模式" onMouseMove={bumpHud} onClick={bumpHud}>
  {activeBg&&<img key={activeBg} className="tv-theater-backdrop is-fade-in" src={activeBg} alt="" aria-hidden="true"/>}
  <div className="tv-theater-scrim"/>
  {osdToast&&<div className="tv-osd-toast" role="status" aria-live="polite">{osdToast}</div>}
  <header className="tv-theater-header">
   <div className="tv-theater-brand">
    <span>AVHUB</span><strong>THEATER</strong>
    {gamepadConnected&&<Badge tone="green"><Gamepad2 size={13}/>手柄</Badge>}
    <div className="tv-shelf-pills" role="tablist" aria-label="大屏分区快速跳转">
     {tabs.map((tab,idx)=><button key={tab.id} type="button" role="tab" aria-selected={idx===safeTab} className={`tv-shelf-pill ${idx===safeTab?'is-active':''}`} onClick={()=>{setPrevTabIdx(null);setTabIdx(idx);setColIdx(0);setDrawerOpen(false);}}>{tab.title}</button>)}
    </div>
   </div>
   <div className="tv-theater-hints">
    <span className="tv-clock">{clockStr}</span>
    <div className="tv-icon-group" role="group" aria-label="大屏快捷工具">
     <button type="button" className="tv-icon-btn" aria-label="搜片" title="搜索全库影片 (S 或 /)" onClick={()=>openSearch()}><Search size={16}/></button>
     <button type="button" className="tv-icon-btn" aria-label="手气不错" title="随机挑选一部 (R)" onClick={pickRandom}><Shuffle size={16}/></button>
     <button type="button" className={`tv-icon-btn ${motionBg?'is-on':''}`} aria-label={motionBg?'关闭动态预览背景':'开启动态预览背景'} title={motionBg?'动态预览背景：已开启（悬停自动轮播预览帧）':'动态预览背景：已关闭'} onClick={toggleMotionBg}><Film size={16}/></button>
     <button type="button" className="tv-icon-btn" aria-label={portraitCards?'切换为横版剧照':'切换为竖版海报'} title={portraitCards?'当前：竖版海报（点击切换为横版剧照）':'当前：横版剧照（点击切换为竖版海报）'} onClick={toggleAspect}>{portraitCards?<RectangleVertical size={16}/>:<RectangleHorizontal size={16}/>}</button>
     <button type="button" className="tv-icon-btn" aria-label={isFullscreen?'退出全屏':'进入全屏'} title={isFullscreen?'退出全屏 (F11)':'进入全屏 (F11)'} onClick={toggleFullscreen}>{isFullscreen?<Minimize2 size={16}/>:<Maximize2 size={16}/>}</button>
    </div>
    <button type="button" className="tv-icon-btn is-close" aria-label="退出客厅大屏" title="退出客厅大屏 (Esc)" onClick={exitTheater}><X size={17}/></button>
   </div>
  </header>

  {isSmart&&smartPresets.length>0&&<div className="tv-browse-bar">
   <div className="tv-browse-filters">
    {smartPresets.map(p=><button key={p.id} type="button" className={`tv-shelf-pill ${(selectedSmartId||smartPresets[0]?.id)===p.id?'is-active':''}`} onClick={()=>{setSelectedSmartId(p.id);setColIdx(0);}}>{p.name}</button>)}
    {smartLoading&&<span className="tv-row-count">动态加载中…</span>}
   </div>
  </div>}

  {isBrowse&&<div className="tv-browse-bar">
   <div className="tv-search-box">
    <Search size={15}/>
    <input ref={searchInputRef} aria-label="大屏全库搜索" placeholder="搜索全库片名、番号、演员或标签（按 Enter 确认选片）…" value={searchText} onChange={e=>{setSearchText(e.target.value);setBrowsePage(1);}}/>
    {searchText&&<button type="button" className="tv-search-clear" aria-label="清空搜索" onClick={()=>{setSearchText('');setBrowsePage(1);}}><X size={13}/></button>}
   </div>
   <div className="tv-browse-filters">
    {prevTabIdx!==null&&<button type="button" className="tv-shelf-pill" onClick={()=>{setTabIdx(prevTabIdx);setPrevTabIdx(null);setSearchText('');}}>← 返回{tabs[prevTabIdx]?.title}</button>}
    {([['all','全部'],['4k','4K+'],['unwatched','未看'],['fav','已收藏'],['zh','有中字']] as const).map(([id,lbl])=><button key={id} type="button" className={`tv-shelf-pill ${browseFilter===id?'is-active':''}`} onClick={()=>{setBrowseFilter(id);setBrowsePage(1);}}>{lbl}</button>)}
    <select aria-label="大屏排序" className="tv-sort-select" value={browseSort} onChange={e=>{setBrowseSort(e.target.value as typeof browseSort);setBrowsePage(1);}}>
     <option value="added">最近入库</option>
     <option value="rating">评分最高</option>
     <option value="duration">时长最长</option>
     <option value="title">按片名</option>
    </select>
   </div>
  </div>}

  {isPlaylists&&playlists.length>0&&<div className="tv-browse-bar">
   <div className="tv-browse-filters">
    {playlists.map(pl=><button key={pl.id} type="button" className={`tv-shelf-pill ${pl.id===selectedPlId?'is-active':''}`} onClick={()=>setSelectedPlId(pl.id)}>{pl.name} ({pl.ids.length})</button>)}
   </div>
   {onPlayQueue&&plItems.length>0&&<div className="tv-browse-filters">
    <Button className="primary" onClick={()=>onPlayQueue(plItems,false)}><ListVideo size={14}/>连播整个片单 ({plItems.length})</Button>
    <Button onClick={()=>onPlayQueue(plItems,true)}><Shuffle size={14}/>随机连播</Button>
   </div>}
  </div>}

  <div className="tv-stage-spacer" onDoubleClick={()=>{if(!isActors&&focused)onPlay(focused);}}/>

  {isActors&&focusedActor?<section className="tv-theater-hero">
   <div className="tv-hero-main">
    <div className="tv-hero-badges">
     <Badge>{focusedActor.category==='jav'?'JAV 演员':'影视演员'}</Badge>
     {typeof focusedActor.mediaCount==='number'&&<Badge>{focusedActor.mediaCount} 部作品</Badge>}
    </div>
    <h1>{focusedActor.name}</h1>
    {focusedActor.aliases.length>0&&<div className="tv-hero-submeta"><span>别名：{focusedActor.aliases.slice(0,5).join(' / ')}</span></div>}
    {focusedActor.biography&&<p className="tv-hero-overview">{focusedActor.biography}</p>}
    <div className="tv-hero-actions">
     <Button className="primary" onClick={()=>openSearch(focusedActor.name)}><Play size={16} fill="currentColor"/>查看全部作品</Button>
     <span className="tv-key-legend"><kbd>←→</kbd> 选演员 · <kbd>Enter</kbd> 看作品 · <kbd>↑↓</kbd> 切分区</span>
    </div>
   </div>
  </section>:focused&&<section className="tv-theater-hero">
   <div className="tv-hero-main">
    <div className="tv-hero-badges">
     {heroSpecs.map(s=><Badge key={s}>{s}</Badge>)}
     {focused.duration>0&&<Badge>{focused.duration} 分钟</Badge>}
     {Boolean(focused.technical.color&&/hdr|bt\.?2020|10-?bit|dolby/i.test(focused.technical.color))&&<Badge tone="amber">HDR</Badge>}
     {((focused.nativeData?.embeddedSubtitles?.length??0)>0||focused.genres.some(g=>g.includes('字幕')||g.includes('中字')))&&<Badge tone="green">有字幕</Badge>}
     {Boolean(focused.nativeData?.userNote?.trim())&&<Badge>有笔记</Badge>}
     {focused.nativeData?.userRating&&<Badge tone="amber"><Star size={12} fill="currentColor"/>{focused.nativeData.userRating}/5</Badge>}
     {focused.watched&&<Badge tone="green">已看</Badge>}
     {focused.progress>0&&!focused.watched&&<Badge>已播 {Math.round(focused.progress)}%</Badge>}
     {motionBg&&previewFrames.length>1&&<Badge>动态预览中</Badge>}
    </div>
    <h1>{hidden?'隐私作品已隐藏':focused.title}</h1>
    {!hidden&&(focused.cast.length>0||focused.genres.length>0)&&<div className="tv-hero-submeta">
     {focused.cast.slice(0,4).map(a=><button key={a.id} type="button" className="tv-actor-link" title={`在大屏中查看「${a.name}」的全部作品`} onClick={()=>openSearch(a.name)}>{a.name}</button>)}
     {focused.cast.length>0&&focused.genres.length>0&&<span>·</span>}
     {focused.genres.length>0&&<span>{focused.genres.slice(0,5).join(' · ')}</span>}
    </div>}
    {!hidden&&focused.overview&&<p className="tv-hero-overview">{focused.overview}</p>}
    <div className="tv-hero-actions">
     <Button className="primary" onClick={()=>onPlay(focused)}><Play size={18} fill="currentColor"/>{focused.progress>0&&!focused.watched?'继续播放':'立即播放'}</Button>
     <Button className="tv-fav-btn" aria-label={focused.favorite?'已收藏':'收藏'} title={focused.favorite?'取消收藏':'收藏'} aria-pressed={focused.favorite} onClick={()=>handleFavorite(focused)}><Heart size={16} fill={focused.favorite?'currentColor':'none'}/></Button>
     {hasQuickExtras&&<Button onClick={openQuickDrawer}><Layers size={16}/>{focusedBookmarks.length?`书签 (${focusedBookmarks.length})`:focusedEpisodes.length>1?`选集 (${focusedEpisodes.length})`:`版本 (${focusedVersions.length+1})`}</Button>}
     <Button onClick={()=>{exitTheater();onOpenDetail(focused);}}><Info size={16}/>作品详情</Button>
     <span className="tv-key-legend"><kbd>←→</kbd> 选片 · <kbd>Shift+←→</kbd> 快进 5 部 · <kbd>↑↓</kbd> 切分区 · <kbd>B</kbd> 抽屉 · <kbd>Enter</kbd> 播放</span>
    </div>
   </div>
  </section>}

  {drawerOpen&&!isActors&&focused&&<aside className="tv-quick-drawer" aria-label="大屏快捷抽屉">
   <div className="tv-drawer-head">
    <div className="tv-drawer-tabs">
     {focusedBookmarks.length>0&&<button type="button" className={`tv-shelf-pill ${drawerTab==='bookmarks'?'is-active':''}`} onClick={()=>{setDrawerTab('bookmarks');setDrawerIdx(0);}}><Bookmark size={12}/>书签 ({focusedBookmarks.length})</button>}
     {focusedEpisodes.length>1&&<button type="button" className={`tv-shelf-pill ${drawerTab==='episodes'?'is-active':''}`} onClick={()=>{setDrawerTab('episodes');setDrawerIdx(0);}}><ListVideo size={12}/>选集 ({focusedEpisodes.length})</button>}
     {focusedVersions.length>0&&<button type="button" className={`tv-shelf-pill ${drawerTab==='versions'?'is-active':''}`} onClick={()=>{setDrawerTab('versions');setDrawerIdx(0);}}><Layers size={12}/>其他版本 ({focusedVersions.length})</button>}
    </div>
    <button type="button" className="tv-icon-btn" aria-label="关闭抽屉" onClick={()=>setDrawerOpen(false)}><X size={16}/></button>
   </div>
   <div className="tv-drawer-list">
    {drawerTab==='bookmarks'&&focusedBookmarks.map((bm,idx)=><button key={bm.id} type="button" className={`tv-drawer-item ${idx===safeDrawerIdx?'is-current':''}`} onMouseEnter={()=>setDrawerIdx(idx)} onClick={()=>activateDrawerItem(idx)}>
     <strong>{formatClock(bm.position)}{bm.end_position&&bm.end_position>bm.position?` → ${formatClock(bm.end_position)}`:''}</strong>
     <span>{bm.label||(bm.tag?`#${bm.tag}`:'精彩书签')}</span>
    </button>)}
    {drawerTab==='episodes'&&focusedEpisodes.map((ep,idx)=><button key={ep.id} type="button" className={`tv-drawer-item ${idx===safeDrawerIdx?'is-current':''}`} onMouseEnter={()=>setDrawerIdx(idx)} onClick={()=>activateDrawerItem(idx)}>
     <strong>{ep.nativeData?.season!=null?`S${String(ep.nativeData.season).padStart(2,'0')}`:''}{ep.nativeData?.episode!=null?`E${String(ep.nativeData.episode).padStart(2,'0')}`:ep.title.slice(0,12)}</strong>
     <span>{ep.title}</span>
    </button>)}
    {drawerTab==='versions'&&focusedVersions.map((v,idx)=>{
     const s=Math.min(v.width||0,v.height||0);
     const resTag=s>=4320?'8K':s>=2160?'4K':s>=1440?'2K':s>=1080?'1080P':s>=720?'720P':'';
     return <button key={v.id} type="button" className={`tv-drawer-item ${idx===safeDrawerIdx?'is-current':''}`} onMouseEnter={()=>setDrawerIdx(idx)} onClick={()=>activateDrawerItem(idx)}>
      <strong>{[resTag,v.ext.replace(/^\./,'').toUpperCase(),v.size?formatBytes(v.size):''].filter(Boolean).join(' · ')||`版本 #${v.id}`}</strong>
      <span>{v.title||v.name}</span>
     </button>;
    })}
   </div>
   <div className="tv-drawer-hint"><kbd>↑↓</kbd> 选择 · <kbd>←→</kbd> 切页签 · <kbd>Enter</kbd> 播放 · <kbd>Esc</kbd> 关闭</div>
  </aside>}

  <section className="tv-bottom-ribbon">
   <div className="tv-ribbon-head">
    <h3>{curTab?.title} <span>{isBrowse?(browseLoading?'加载中…':`${activeCount?safeCol+1:0} / ${browseTotal} 部`):isPlaylists?(plLoading?'加载中…':`${activeCount?safeCol+1:0} / ${activeCount} 部`):isActors?`${activeCount?safeCol+1:0} / ${activeCount} 位`:`${activeCount?safeCol+1:0} / ${activeCount}`}</span></h3>
    <div className="tv-ribbon-controls">
     {activeCount>3&&<div className="tv-ribbon-arrows">
      <button type="button" className="tv-icon-btn is-glass" aria-label="向左翻动" title="向左翻动 3 项" onClick={()=>move(0,-3)}><ChevronLeft size={16}/></button>
      <button type="button" className="tv-icon-btn is-glass" aria-label="向右翻动" title="向右翻动 3 项" onClick={()=>move(0,3)}><ChevronRight size={16}/></button>
     </div>}
     {isBrowse&&browsePages>1&&<div className="tv-pager">
      <Button disabled={browsePage<=1||browseLoading} onClick={()=>setBrowsePage(p=>Math.max(1,p-1))}><ChevronLeft size={14}/>上一页</Button>
      <span>第 {browsePage} / {browsePages} 页</span>
      <Button disabled={browsePage>=browsePages||browseLoading} onClick={()=>setBrowsePage(p=>Math.min(browsePages,p+1))}>下一页<ChevronRight size={14}/></Button>
     </div>}
    </div>
   </div>
   {isActors?(
    <div ref={trackRef} className="tv-shelf-track" onWheel={e=>{if(Math.abs(e.deltaY)>Math.abs(e.deltaX)){e.currentTarget.scrollLeft+=e.deltaY;}}}>
     {visibleActors.map((a,idx)=><TvActorCard key={a.id} actor={a} focused={idx===safeCol} privacy={privacy} privacyScope={privacyScope} onFocus={()=>setColIdx(idx)} onSelect={()=>openSearch(a.name)}/>)}
    </div>
   ):!activeList.length&&!browseLoading&&!plLoading?<div className="tv-ribbon-empty">未找到匹配作品，试试更换关键词或切换上方分区。</div>:
   <div ref={trackRef} className="tv-shelf-track" onWheel={e=>{if(Math.abs(e.deltaY)>Math.abs(e.deltaX)){e.currentTarget.scrollLeft+=e.deltaY;}}}>
    {activeList.map((item,cIdx)=><TvPosterCard key={item.id} media={item} focused={cIdx===safeCol} portrait={portraitCards} privacy={privacy} privacyScope={privacyScope} onFocus={()=>setColIdx(cIdx)} onPlay={()=>onPlay(item)}/>)}
   </div>}
  </section>
 </div>;
}
