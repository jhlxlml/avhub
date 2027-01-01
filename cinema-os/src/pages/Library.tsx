import {useEffect,useMemo,useRef,useState} from 'react';
import {Grid2X2,LayoutGrid,List,Folder,SlidersHorizontal,ArrowUpRight,ArrowDownWideNarrow,ArrowUpNarrowWide,X,RectangleHorizontal,RectangleVertical,SquarePen,Trash2,History,Play,Heart,Plus,Eye,FolderOpen,ExternalLink,FileCog,RefreshCw,Monitor,GalleryHorizontalEnd,Bookmark,Pin,Shuffle,Star} from 'lucide-react';
import {Badge,Button,Empty,MediaCard,Modal,MoreMenu} from '../components/ui';
import {ActorAvatar} from '../components/ActorAvatar';
import {FloatingPagination} from '../components/FloatingPagination';
import {openContextMenu} from '../components/ContextMenu';
import {usePreference} from '../hooks/usePreference';
import {collectionSorts,orderCollection,resolutionOptions} from '../services/collectionOrder';
import {fetchLiveActorCostars,liveSort,type LiveActor,type LiveActorCostar,type LiveFacets,type LiveMediaQuery} from '../services/LiveCatalog';
import {mediaLabels,type Media} from '../types/catalog';
export type SmartFilterPreset={id:string;name:string;pinned?:boolean;category:string;query:string;mediaKind:string;resolution:string;genre:string;excludeGenre?:string;watch:string;ratingFilter?:string;hasNote?:string;sizeBand?:string;hdrOnly?:string;status:string;actor:string;maker:string;label:string;series:string;date:string;format:string;durationBand:string;subtitles?:string;sort:string;direction:string;rootId?:number;folder?:string;recursive?:boolean};
export type MediaActions={open:(m:Media)=>void;play:(m:Media)=>void;playAt?:(m:Media,seconds:number)=>void;playEpisode?:(m:Media,id:string)=>void;favorite:(m:Media)=>void;playlist:(m:Media)=>void};
export function Library({items,category,query,privacy,actions,onBatch,onCategory,onQueryChange,readOnly=false,cardOrientation='portrait',onCardOrientationChange,liveQuery,liveRevision=0,liveFacets,liveRoots,liveActors,onOpenActorProfile,liveListFolders,liveListSeries,liveLoadSeriesDetail,onQuickScanRoot,scanBusy=false,onOpenRecycleRecords,onOpenRecentRecycle,onCardOpenExternal,onCardRevealFile,onCardToggleWatched,onCardQuickRate,onCardQuickPlaylist,recentPlaylistName,onCardFileAction,onCardScrape,onCardClearHistory,onClearAllHistory,onPlayQueue,pendingPreset}:{items:readonly Media[];category:string;query:string;privacy:boolean;actions:MediaActions;onBatch:(ids:string[],action:string,selectedMedia?:Media[])=>void;onCategory:(category:string)=>void;onQueryChange:(query:string)=>void;readOnly?:boolean;embedded?:boolean;cardOrientation?:'portrait'|'landscape';onCardOrientationChange?:(next:'portrait'|'landscape')=>void;liveQuery?:(params:LiveMediaQuery,signal:AbortSignal)=>Promise<{items:Media[];total:number;page:number;pages:number}>;liveRevision?:number;liveFacets?:LiveFacets;liveRoots?:readonly {id:number;path:string;available:boolean|null}[];liveActors?:readonly LiveActor[];onOpenActorProfile?:(actor:LiveActor)=>void;liveListFolders?:(rootId:number,folder:string,signal:AbortSignal)=>Promise<{name:string;folder:string;count:number}[]>;liveListSeries?:(q:string,page:number,signal:AbortSignal)=>Promise<{items:{id:number;title:string;count:number;availableCount:number}[];total:number;page:number;pages:number}>;liveLoadSeriesDetail?:(seriesId:number,season:string|null,page:number,signal:AbortSignal)=>Promise<{id:number;title:string;items:Media[];seasons:{season:number|null;count:number}[];total:number;page:number;pages:number}>;onQuickScanRoot?:(rootId:number)=>void;scanBusy?:boolean;onOpenRecycleRecords?:()=>void;onOpenRecentRecycle?:()=>void;onCardOpenExternal?:(m:Media)=>void;onCardRevealFile?:(m:Media)=>void;onCardToggleWatched?:(m:Media)=>void;onCardQuickRate?:(m:Media,rating:number)=>void;onCardQuickPlaylist?:(m:Media)=>void;recentPlaylistName?:string;onCardFileAction?:(m:Media)=>void;onCardScrape?:(m:Media)=>void;onCardClearHistory?:(m:Media)=>void;onClearAllHistory?:()=>void;onPlayQueue?:(items:Media[],shuffle?:boolean)=>void;pendingPreset?:{preset:SmartFilterPreset;key:number}|null}){
 const initial={layout:'poster',sort:'added',direction:'desc',mediaKind:'',resolution:'',genre:'',excludeGenre:'',watch:'',ratingFilter:'',hasNote:'',sizeBand:'',hdrOnly:'',status:'',actor:'',maker:'',label:'',series:'',date:'',rootId:undefined as number|undefined,folder:'',format:'',durationBand:'',subtitles:'',recursive:true,page:1,size:185,filters:false,folders:false,selection:[] as string[],art:false};
 type LibraryViewState=typeof initial;
 type PersistedViewPrefs=Pick<LibraryViewState,'layout'|'sort'|'direction'|'size'|'art'|'recursive'>;
 const viewPrefsStorageKey='cinema-os-v2:library-view-prefs';
 const [views,setViews]=useState<Record<string,LibraryViewState>>(()=>{
  if(readOnly)return {};
  try{
   const raw=localStorage.getItem(viewPrefsStorageKey);
   if(!raw)return {};
   const parsed:unknown=JSON.parse(raw);
   if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))return {};
   const restored:Record<string,LibraryViewState>={};
   for(const [cat,entry] of Object.entries(parsed as Record<string,unknown>)){
    if(!entry||typeof entry!=='object'||Array.isArray(entry))continue;
    const rec=entry as Record<string,unknown>;
    const base=cat==='history'?{...initial,sort:'recent'}:initial;
    const nextLayout=rec.layout==='poster'||rec.layout==='gallery'||rec.layout==='compact'||rec.layout==='list'?rec.layout:base.layout;
    const nextSort=typeof rec.sort==='string'&&rec.sort?rec.sort:base.sort;
    const nextDir=rec.direction==='asc'||rec.direction==='desc'?rec.direction:base.direction;
    const nextSize=typeof rec.size==='number'&&Number.isFinite(rec.size)&&rec.size>=140&&rec.size<=300?rec.size:base.size;
    const nextArt=typeof rec.art==='boolean'?rec.art:base.art;
    const nextRec=typeof rec.recursive==='boolean'?rec.recursive:base.recursive;
    restored[cat]={...base,layout:nextLayout,sort:nextSort,direction:nextDir,size:nextSize,art:nextArt,recursive:nextRec};
   }
   return restored;
  }catch{return {};}
 });
 const persistViews=(nextViews:Record<string,LibraryViewState>)=>{
  if(readOnly)return;
  const payload:Record<string,PersistedViewPrefs>={};
  for(const [cat,v] of Object.entries(nextViews)){
   payload[cat]={layout:v.layout,sort:v.sort,direction:v.direction,size:v.size,art:v.art,recursive:v.recursive};
  }
  try{localStorage.setItem(viewPrefsStorageKey,JSON.stringify(payload));}catch{}
 };
 const [storedPageSize,setStoredPageSize]=usePreference<number>('library-page-size',48);
 const [smartPresetsRaw,setSmartPresetsRaw]=usePreference<string>('library-smart-presets','[]');
 const smartPresets=useMemo<SmartFilterPreset[]>(()=>{try{const parsed:unknown=JSON.parse(smartPresetsRaw);return Array.isArray(parsed)?parsed.filter((item):item is SmartFilterPreset=>Boolean(item)&&typeof item==='object'&&typeof (item as SmartFilterPreset).id==='string'&&typeof (item as SmartFilterPreset).name==='string'):[];}catch{return [];}},[smartPresetsRaw]);
 const saveSmartPresets=(next:SmartFilterPreset[])=>{
  const serialized=JSON.stringify(next.slice(0,20));
  setSmartPresetsRaw(serialized);
  try{localStorage.setItem('cinema-os-v2:library-smart-presets',JSON.stringify(serialized));}catch{}
  window.dispatchEvent(new Event('avhub:smart-presets-changed'));
 };
 const [savePresetOpen,setSavePresetOpen]=useState(false);
 const [presetName,setPresetName]=useState('');
 const [renamePresetId,setRenamePresetId]=useState<string|null>(null);
 const [shuffleBusy,setShuffleBusy]=useState(false);
 const [clearHistoryOpen,setClearHistoryOpen]=useState(false);
 const [historyFilter,setHistoryFilter]=useState<'all'|'today'|'week'|'month'|'unfinished'>('all');
 const pageSize=([24,48,96] as const).includes(storedPageSize as 24|48|96)?storedPageSize:48;
 const [selectMode,setSelectMode]=useState(false);
 const [sizeMenuOpen,setSizeMenuOpen]=useState(false);
 const sizeMenuRef=useRef<HTMLDivElement>(null);
 const [recycleMenuOpen,setRecycleMenuOpen]=useState(false);
 const recycleMenuRef=useRef<HTMLDivElement>(null);
 const posterGridRef=useRef<HTMLDivElement>(null);
 const marqueeAreaRef=useRef<HTMLDivElement>(null);
 const selectionRef=useRef<string[]>([]);
 const [marqueeRect,setMarqueeRect]=useState<{left:number;top:number;width:number;height:number}|null>(null);
 const lastSelectIdx=useRef<number>(-1);
 useEffect(()=>{
  if(!selectMode)return;
  const onEsc=(e:KeyboardEvent)=>{
   if(e.key!=='Escape'||document.querySelector('dialog[open]'))return;
   const active=document.activeElement as HTMLElement|null;
   if(active&&['INPUT','TEXTAREA','SELECT'].includes(active.tagName))return;
   setSelectMode(false);
   update({selection:[]});
  };
  document.addEventListener('keydown',onEsc);
  return ()=>document.removeEventListener('keydown',onEsc);
 },[selectMode,category]);
 useEffect(()=>{
  if(!sizeMenuOpen&&!recycleMenuOpen)return;
  const outside=(e:PointerEvent)=>{
   if(sizeMenuOpen&&!sizeMenuRef.current?.contains(e.target as Node))setSizeMenuOpen(false);
   if(recycleMenuOpen&&!recycleMenuRef.current?.contains(e.target as Node))setRecycleMenuOpen(false);
  };
  const esc=(e:KeyboardEvent)=>{if(e.key==='Escape'){setSizeMenuOpen(false);setRecycleMenuOpen(false);}};
  document.addEventListener('pointerdown',outside);
  document.addEventListener('keydown',esc);
  return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',esc);};
 },[sizeMenuOpen,recycleMenuOpen]);
 const coverSizePresets=[{label:'紧凑',value:160},{label:'标准',value:200},{label:'舒适',value:240},{label:'大图',value:300}] as const;
 const liveResOptions=[['8K','8K'],['4K','4K'],['QHD','2K'],['FHD','FHD'],['HD','HD'],['SD','SD']] as const;
 const view=views[category]??(category==='history'?{...initial,sort:'recent'}:initial);
 const {layout,sort,direction,mediaKind,resolution,genre,excludeGenre,watch,ratingFilter,hasNote,sizeBand,hdrOnly,status,actor,maker,label,series,date,rootId,folder,format,durationBand,subtitles,recursive,page,size,filters,folders,art}=view;
 selectionRef.current=view.selection;
 useEffect(()=>{
  if(!liveQuery||!selectMode||layout==='list')return;
  const onDown=(e:MouseEvent)=>{
   if(e.button!==0||document.querySelector('dialog[open]'))return;
   const host=marqueeAreaRef.current;
   if(!host||host.offsetParent===null)return;
   const target=e.target as HTMLElement|null;
   if(!target)return;
   if(target.closest('.sidebar,.topbar,.collection-actions,.result-bar,.bulk-selection-bar,.filter-drawer-backdrop,.filter-panel,.folder-strip,.smart-presets-bar,.more-popover,.cover-size-popover,.recycle-popover,.floating-pagination,.more-trigger,.card-external-btn,input,select,textarea,dialog'))return;
   const sidebar=document.querySelector<HTMLElement>('.sidebar');
   const minLeft=sidebar?sidebar.getBoundingClientRect().right:0;
   const topbar=document.querySelector<HTMLElement>('.topbar');
   const minTop=topbar?topbar.getBoundingClientRect().bottom:0;
   if(e.clientX<minLeft||e.clientY<minTop)return;
   const startPageX=e.clientX+window.scrollX,startPageY=e.clientY+window.scrollY;
   const baseSet=new Set(selectionRef.current);
   let dragging=false,lastClientX=e.clientX,lastClientY=e.clientY,rafId=0;
   const compute=()=>{
    const anchorX=startPageX-window.scrollX,anchorY=startPageY-window.scrollY;
    const dx=lastClientX-anchorX,dy=lastClientY-anchorY;
    const left=Math.min(anchorX,lastClientX),top=Math.min(anchorY,lastClientY),width=Math.abs(dx),height=Math.abs(dy);
    setMarqueeRect({left,top,width,height});
    const nextSet=new Set(baseSet);
    host.querySelectorAll<HTMLElement>('.media-card[data-media-id]').forEach(el=>{
     const r=el.getBoundingClientRect();
     if(r.right>=left&&r.left<=left+width&&r.bottom>=top&&r.top<=top+height){
      const mid=el.dataset.mediaId;
      if(mid){
       if(baseSet.has(mid))nextSet.delete(mid);
       else nextSet.add(mid);
      }
     }
    });
    update({selection:Array.from(nextSet)});
   };
   const tick=()=>{
    rafId=0;
    if(!dragging)return;
    let dyScroll=0;
    if(lastClientY>window.innerHeight-56)dyScroll=14;
    else if(lastClientY<minTop+48)dyScroll=-14;
    if(dyScroll!==0){
     const prevY=window.scrollY;
     window.scrollBy(0,dyScroll);
     if(window.scrollY!==prevY)compute();
     rafId=window.requestAnimationFrame(tick);
    }
   };
   const onMove=(ev:MouseEvent)=>{
    lastClientX=ev.clientX;lastClientY=ev.clientY;
    const anchorX=startPageX-window.scrollX,anchorY=startPageY-window.scrollY;
    if(!dragging){
     if(Math.hypot(lastClientX-anchorX,lastClientY-anchorY)<5)return;
     dragging=true;
     document.body.classList.add('is-marquee-selecting');
    }
    compute();
    if(!rafId&&(lastClientY>window.innerHeight-56||lastClientY<minTop+48))rafId=window.requestAnimationFrame(tick);
   };
   const onUp=()=>{
    window.removeEventListener('mousemove',onMove);
    window.removeEventListener('mouseup',onUp);
    if(rafId)window.cancelAnimationFrame(rafId);
    document.body.classList.remove('is-marquee-selecting');
    setMarqueeRect(null);
    if(dragging){
     const suppress=(clickEv:MouseEvent)=>{clickEv.preventDefault();clickEv.stopPropagation();};
     window.addEventListener('click',suppress,{capture:true,once:true});
     window.setTimeout(()=>window.removeEventListener('click',suppress,{capture:true}),60);
    }
   };
   window.addEventListener('mousemove',onMove);
   window.addEventListener('mouseup',onUp);
  };
  window.addEventListener('mousedown',onDown);
  return ()=>window.removeEventListener('mousedown',onDown);
 },[liveQuery,selectMode,layout,category]);
 const update=(patch:Partial<typeof initial>)=>setViews(previous=>{const base=previous[category]??(category==='history'?{...initial,sort:'recent'}:initial);const nextView={...base,...patch,...(Object.keys(patch).some(key=>['sort','direction','mediaKind','resolution','genre','excludeGenre','watch','ratingFilter','hasNote','sizeBand','hdrOnly','status','actor','maker','label','series','date','rootId','folder','format','durationBand','subtitles','recursive'].includes(key))?{page:1,selection:[]}: {})};const next={...previous,[category]:nextView};if(Object.keys(patch).some(key=>['layout','sort','direction','size','art','recursive'].includes(key)))persistViews(next);return next;});
 const previousQuery=useRef({category,query});
 useEffect(()=>{const previous=previousQuery.current;previousQuery.current={category,query};if(previous.category===category&&previous.query!==query)update({page:1,selection:[]});},[category,query]);
 const collection=['favorites','continue','history','recent','unmatched'].includes(category);
 const jav=category==='jav'||collection&&mediaKind==='jav';
 const [liveResult,setLiveResult]=useState<{items:Media[];total:number;page:number;pages:number}|null>(null);
 const [liveLoading,setLiveLoading]=useState(false);
 const [debouncedQuery,setDebouncedQuery]=useState(query);
 useEffect(()=>{
  if(!liveQuery||!query.trim()){setDebouncedQuery(query);return;}
  const timer=setTimeout(()=>setDebouncedQuery(query),160);
  return ()=>clearTimeout(timer);
 },[liveQuery,query]);
 const [liveSubFolders,setLiveSubFolders]=useState<{name:string;folder:string;count:number}[]>([]);
 const [spotlightCostars,setSpotlightCostars]=useState<LiveActorCostar[]>([]);
 const matchedSpotlightActor=useMemo(()=>{
  if(!liveActors?.length)return null;
  const key=(actor||query.trim()).toLowerCase();
  if(!key)return null;
  return liveActors.find(a=>a.name.toLowerCase()===key||a.aliases.some(al=>al.toLowerCase()===key))??null;
 },[liveActors,actor,query]);
 useEffect(()=>{
  const aid=matchedSpotlightActor?.id.startsWith('live:actor:')?Number(matchedSpotlightActor.id.slice('live:actor:'.length)):0;
  if(!aid){setSpotlightCostars([]);return;}
  const ctrl=new AbortController();
  void fetchLiveActorCostars(aid,6,ctrl.signal).then(res=>{if(!ctrl.signal.aborted)setSpotlightCostars(res);}).catch(()=>{if(!ctrl.signal.aborted)setSpotlightCostars([]);});
  return ()=>ctrl.abort();
 },[matchedSpotlightActor?.id]);
 const [seriesMode,setSeriesMode]=useState(false);
 const [seriesGroups,setSeriesGroups]=useState<{id:number;title:string;count:number;availableCount:number}[]>([]);
 const [selectedSeries,setSelectedSeries]=useState<{id:number;title:string;items:Media[];seasons:{season:number|null;count:number}[]}|null>(null);
 const [selectedSeason,setSelectedSeason]=useState<string|null>(null);
 useEffect(()=>{if(category!=='series'){setSeriesMode(false);setSelectedSeries(null);}},[category]);
 useEffect(()=>{
  if(category!=='series'||!seriesMode||!liveListSeries)return;
  const controller=new AbortController();
  void liveListSeries(query.trim(),1,controller.signal).then(res=>setSeriesGroups(res.items)).catch(()=>{});
  return ()=>controller.abort();
 },[category,seriesMode,liveListSeries,query,liveRevision]);
 useEffect(()=>{
  if(!selectedSeries||!liveLoadSeriesDetail)return;
  const controller=new AbortController();
  void liveLoadSeriesDetail(selectedSeries.id,selectedSeason,1,controller.signal).then(res=>setSelectedSeries({id:res.id,title:res.title,items:res.items,seasons:res.seasons})).catch(()=>{});
  return ()=>controller.abort();
 },[selectedSeries?.id,selectedSeason,liveLoadSeriesDetail,liveRevision]);
 useEffect(()=>{
  if(!liveListFolders||!folders||rootId===undefined){setLiveSubFolders([]);return;}
  const controller=new AbortController();
  void liveListFolders(rootId,folder,controller.signal).then(setLiveSubFolders).catch(()=>{});
  return ()=>controller.abort();
 },[liveListFolders,folders,rootId,folder]);
 const buildLiveQueryParams=(targetPage:number):LiveMediaQuery=>{
  const mappedSort=['added','recent','modified','name','duration','resolution','size','number','releaseDate','maker'].includes(sort)?liveSort(sort,direction):'added';
  const effectiveType=collection||category==='all'?mediaKind:category;
  const kindValue=effectiveType==='movie'?'movie':effectiveType==='series'?'episode':undefined;
  const mediaTypeValue=(['jav','anime','documentary','other'] as const).find(t=>t===effectiveType);
  const metadataStatusValue=(['matched','unmatched','conflict','failed'] as const).find(s=>s===(category==='unmatched'?'unmatched':status));
  const viewValue=category==='continue'?'continue':category==='history'?'history':undefined;
  const resValue=(['8K','4K','QHD','FHD','HD','SD'] as const).find(r=>r===resolution);
  const durValue=(['short','medium','long'] as const).find(d=>d===durationBand);
  const sizeValue=(['small','medium','large','huge'] as const).find(s=>s===sizeBand);
  const subValue=(['yes','no','zh','foreign'] as const).find(s=>s===subtitles);
  const ratingValue=(['5','4plus','rated','unrated'] as const).find(r=>r===ratingFilter);
  const watchValue=(['watched','unwatched'] as const).find(w=>w===watch);
  return {
   page:targetPage,page_size:pageSize,sort:mappedSort,
   ...(debouncedQuery.trim()?{q:debouncedQuery.trim()}:{}),
   ...(viewValue?{view:viewValue}:{}),
   ...(kindValue?{kind:kindValue}:{}),
   ...(mediaTypeValue?{media_type:mediaTypeValue}:{}),
   ...(metadataStatusValue?{metadata_status:metadataStatusValue}:{}),
   ...(genre?{genre}:{}),
   ...(excludeGenre?{exclude_genre:excludeGenre}:{}),
   ...(actor?{actor}:{}),
   ...(maker?{maker}:{}),
   ...(label?{label}:{}),
   ...(series?{series}:{}),
   ...(date?{date_from:date}:{}),
   ...(category==='favorites'?{favorite:true}:{}),
   ...(watchValue?{watch_status:watchValue}:{}),
   ...(ratingValue?{rating_filter:ratingValue}:{}),
   ...(format?{format_ext:format}:{}),
   ...(durValue?{duration_band:durValue}:{}),
   ...(sizeValue?{size_band:sizeValue}:{}),
   ...(hdrOnly==='yes'?{hdr_only:'yes' as const}:{}),
   ...(resValue?{resolution:resValue}:{}),
   ...(subValue?{has_subtitles:subValue}:{}),
   ...(hasNote==='yes'?{has_note:'yes' as const}:{}),
   ...(rootId!==undefined?{root_id:rootId,folder,recursive}:{}),
  };
 };
 useEffect(()=>{
  if(!liveQuery)return;
  const controller=new AbortController();
  setLiveLoading(true);
  void liveQuery(buildLiveQueryParams(page),controller.signal).then(res=>setLiveResult(res)).catch(()=>{}).finally(()=>{if(!controller.signal.aborted)setLiveLoading(false);});
  return ()=>controller.abort();
 },[liveQuery,liveRevision,category,debouncedQuery,mediaKind,status,genre,excludeGenre,actor,maker,label,series,date,resolution,watch,ratingFilter,hasNote,sizeBand,hdrOnly,format,durationBand,subtitles,sort,direction,page,pageSize,rootId,folder,recursive]);
 const filtered=useMemo(()=>liveQuery?[]:orderCollection(items.filter(m=>(category==='all'||category==='recent'||category==='unmatched'&&m.metadataStatus!=='matched'||category==='favorites'&&m.favorite||category==='continue'&&m.progress>0&&!m.watched||category==='history'&&m.lastPlayed>0||m.mediaType===category)&&(!collection||!mediaKind||m.mediaType===mediaKind)&&(!query||[m.title,m.originalTitle,m.mediaType==='jav'?`${m.number} ${m.maker} ${m.seriesName}`:'',...m.cast.map(a=>a.name)].some(s=>s.toLowerCase().includes(query.toLowerCase())))&&(!genre||m.genres.includes(genre))&&(!watch||(watch==='watched'?m.watched:!m.watched))&&(!status||m.metadataStatus===status)&&(!folder||m.folder===folder||recursive&&m.folder.startsWith(folder+'/'))&&(!format||m.technical.container.toLowerCase()===format)&&(!durationBand||(durationBand==='short'?m.duration>0&&m.duration<=30:durationBand==='medium'?m.duration>30&&m.duration<=90:m.duration>90))&&(!actor||m.cast.some(a=>a.name===actor))&&(!maker||m.mediaType==='jav'&&m.maker===maker)&&(!label||m.mediaType==='jav'&&m.label===label)&&(!series||m.mediaType==='jav'&&m.seriesName===series)&&(!date||m.mediaType==='jav'&&m.releaseDate>=date)),sort,direction,resolution),[liveQuery,items,category,mediaKind,query,genre,watch,status,actor,maker,label,series,date,sort,direction,resolution,folder,format,durationBand,recursive]);
 const liveSyncedItems=useMemo(()=>{
  if(!liveQuery||!liveResult)return [];
  const byId=new Map(items.map(item=>[item.id,item]));
  return liveResult.items.map(item=>byId.get(item.id)??item);
 },[liveQuery,liveResult,items]);
 const totalCount=liveQuery?(liveResult?.total??0):filtered.length;
 const pages=liveQuery?Math.max(1,liveResult?.pages??1):Math.max(1,Math.ceil(filtered.length/pageSize)),current=Math.min(page,pages),rawVisible=liveQuery?liveSyncedItems:filtered.slice((current-1)*pageSize,current*pageSize),visible=category==='history'&&historyFilter!=='all'?rawVisible.filter(m=>{const now=new Date(),startToday=new Date(now.getFullYear(),now.getMonth(),now.getDate()).getTime();if(historyFilter==='today')return (m.lastPlayed||0)>=startToday;if(historyFilter==='week')return (m.lastPlayed||0)>=startToday-6*86400000;if(historyFilter==='month')return (m.lastPlayed||0)>=startToday-29*86400000;return !m.watched;}):rawVisible,javItems=items.filter(m=>m.mediaType==='jav');
 const goPage=(next:number)=>{const clamped=Math.min(pages,Math.max(1,next));if(clamped===current)return;update({page:clamped,selection:[]});window.scrollTo(0,0);};
 const selection=view.selection.filter(id=>visible.some(m=>m.id===id));

 const rootLabel=rootId!==undefined?(liveRoots?.find(r=>r.id===rootId)?.path.split(/[\\/]/).filter(Boolean).pop()||`目录 #${rootId}`):'';
 const conditions=[['mediaKind','媒体类型',mediaLabels[mediaKind as keyof typeof mediaLabels]??''],['resolution','分辨率',resolutionOptions.find(([value])=>value===resolution)?.[1]??resolution],['genre','类型标签',genre],['excludeGenre','排除标签',excludeGenre],['watch','观看状态',watch==='watched'?'已看':watch?'未看':''],['ratingFilter','我的评分',({['5']:'5 星精选', ['4plus']:'4 星及以上', rated:'已评分', unrated:'未评分'} as Record<string,string>)[ratingFilter]??''],['hasNote','观影笔记',hasNote==='yes'?'仅有笔记':''],['sizeBand','文件体积',({small:'< 1 GB',medium:'1–4 GB',large:'4–10 GB',huge:'≥ 10 GB'} as Record<string,string>)[sizeBand]??''],['hdrOnly','色彩动态',hdrOnly==='yes'?'仅 HDR':''],['status','元数据',({matched:'已匹配',unmatched:'未刮削',conflict:'多来源冲突',failed:'匹配失败'} as Record<string,string>)[status]??status],['actor','演员',actor],['maker','片商',maker],['label','厂牌',label],['series','系列',series],['date','发行日期起',date],['rootId','根目录',rootLabel],['folder','目录',folder],['format','格式',format.toUpperCase()],['durationBand','时长',({short:'30 分钟以内',medium:'30–90 分钟',long:'90 分钟以上'} as Record<string,string>)[durationBand]??''],['subtitles','字幕状态',({yes:'有字幕',no:'无字幕',zh:'有中文字幕',foreign:'仅外语字幕'} as Record<string,string>)[subtitles]??''],['recursive','目录范围',folder&&!recursive?'仅当前目录':'']] as const;
 const selectedConditions=conditions.filter(([, ,value])=>value);
 const hasAdvancedConditions=selectedConditions.some(([key])=>key!=='resolution'&&key!=='rootId');
 const showConditionsBar=Boolean(query)||selectedConditions.length>0;
 const suggestedPresetName=[...(query.trim()?[query.trim()]:[]),...selectedConditions.map(([,,v])=>v)].slice(0,3).join(' · ')||'自定义筛选';
 const applySmartPreset=(preset:SmartFilterPreset)=>{
  if(preset.category!==category)onCategory(preset.category);
  onQueryChange(preset.query);
  setViews(prev=>{const next={...prev,[preset.category]:{...(prev[preset.category]??(preset.category==='history'?{...initial,sort:'recent'}:initial)),mediaKind:preset.mediaKind,resolution:preset.resolution,genre:preset.genre,excludeGenre:preset.excludeGenre??'',watch:preset.watch,ratingFilter:preset.ratingFilter??'',hasNote:preset.hasNote??'',sizeBand:preset.sizeBand??'',hdrOnly:preset.hdrOnly??'',status:preset.status,actor:preset.actor,maker:preset.maker,label:preset.label,series:preset.series,date:preset.date,format:preset.format,durationBand:preset.durationBand,subtitles:preset.subtitles??'',rootId:preset.rootId,folder:preset.folder??'',recursive:preset.recursive??true,sort:preset.sort,direction:preset.direction,page:1,selection:[]}};persistViews(next);return next;});
 };
 useEffect(()=>{
  if(pendingPreset?.preset)applySmartPreset(pendingPreset.preset);
 },[pendingPreset?.key]);
 const clearSmartPreset=()=>{
  onQueryChange('');
  update({mediaKind:'',resolution:'',genre:'',excludeGenre:'',watch:'',ratingFilter:'',hasNote:'',sizeBand:'',hdrOnly:'',status:'',actor:'',maker:'',label:'',series:'',date:'',rootId:undefined,folder:'',format:'',durationBand:'',subtitles:'',recursive:true,page:1,selection:[]});
 };
 const builtinQuickPresets:readonly SmartFilterPreset[]=[
  {id:'builtin-4k-unwatched',name:'4K 未看',category,query:'',mediaKind:'',resolution:'4K',genre:'',watch:'unwatched',status:'',actor:'',maker:'',label:'',series:'',date:'',format:'',durationBand:'',sort:'added',direction:'desc'},
  {id:'builtin-4k-hdr',name:'4K HDR',category,query:'',mediaKind:'',resolution:'4K',genre:'',watch:'',hdrOnly:'yes',status:'',actor:'',maker:'',label:'',series:'',date:'',format:'',durationBand:'',sort:'added',direction:'desc'},
  {id:'builtin-zh-sub',name:'有中字',category,query:'',mediaKind:'',resolution:'',genre:'',watch:'',subtitles:'zh',status:'',actor:'',maker:'',label:'',series:'',date:'',format:'',durationBand:'',sort:'added',direction:'desc'},
  {id:'builtin-5star',name:'5 星精选',category,query:'',mediaKind:'',resolution:'',genre:'',watch:'',ratingFilter:'5',status:'',actor:'',maker:'',label:'',series:'',date:'',format:'',durationBand:'',sort:'added',direction:'desc'},
  {id:'builtin-large-files',name:'大片 4–10GB',category,query:'',mediaKind:'',resolution:'',genre:'',watch:'',sizeBand:'large',status:'',actor:'',maker:'',label:'',series:'',date:'',format:'',durationBand:'',sort:'size',direction:'desc'},
  {id:'builtin-long-unwatched',name:'长片未看',category,query:'',mediaKind:'',resolution:'',genre:'',watch:'unwatched',status:'',actor:'',maker:'',label:'',series:'',date:'',format:'',durationBand:'long',sort:'added',direction:'desc'},
  {id:'builtin-unmatched',name:'待刮削',category,query:'',mediaKind:'',resolution:'',genre:'',watch:'',status:'unmatched',actor:'',maker:'',label:'',series:'',date:'',format:'',durationBand:'',sort:'added',direction:'desc'},
 ];
 const isPresetActive=(p:SmartFilterPreset)=>p.category===category&&p.query===query&&p.mediaKind===mediaKind&&p.resolution===resolution&&p.genre===genre&&(p.excludeGenre??'')===excludeGenre&&p.watch===watch&&(p.ratingFilter??'')===ratingFilter&&(p.hasNote??'')===hasNote&&(p.sizeBand??'')===sizeBand&&(p.hdrOnly??'')===hdrOnly&&p.status===status&&p.actor===actor&&p.maker===maker&&p.label===label&&p.series===series&&p.date===date&&p.format===format&&p.durationBand===durationBand&&(p.subtitles??'')===subtitles&&(p.rootId===undefined?rootId===undefined:p.rootId===rootId)&&(p.folder??'')===folder;
 const cardMoreItems=(m:Media)=>liveQuery?[
  {label:'播放',icon:Play,onSelect:()=>actions.play(m)},
  {label:m.favorite?'取消收藏':'收藏',icon:Heart,onSelect:()=>actions.favorite(m)},
  ...(onCardToggleWatched?[{label:m.watched?'标为未看':'标为已看',icon:Eye,onSelect:()=>onCardToggleWatched(m)}]:[]),
  ...(category==='history'&&onCardClearHistory?[{label:'移出播放历史',icon:History,onSelect:()=>onCardClearHistory(m)}]:[]),
  {label:'加入片单',icon:Plus,onSelect:()=>actions.playlist(m)},
  ...(onCardQuickPlaylist&&recentPlaylistName?[{label:`快速加入「${recentPlaylistName.slice(0,12)}」`,icon:Bookmark,onSelect:()=>onCardQuickPlaylist(m)}]:[]),
  ...(onCardQuickRate?[{label:'快捷评 5 星',icon:Star,onSelect:()=>onCardQuickRate(m,5)},{label:'快捷评 4 星',icon:Star,onSelect:()=>onCardQuickRate(m,4)}]:[]),
  ...(onCardScrape?[{label:'去刮削中心',icon:RefreshCw,onSelect:()=>onCardScrape(m)}]:[]),
  ...(onCardRevealFile?[{label:'在资源管理器中显示',icon:FolderOpen,onSelect:()=>onCardRevealFile(m)}]:[]),
  ...(onCardOpenExternal?[{label:'用系统播放器打开',icon:ExternalLink,onSelect:()=>onCardOpenExternal(m)}]:[]),
  ...(onCardFileAction?[{label:'整理文件（重命名/回收）',icon:FileCog,onSelect:()=>onCardFileAction(m)}]:[]),
 ]:undefined;
 return <section className={`library-workspace ${liveQuery&&selectMode?'is-select-mode':''}`}>
 {!liveQuery&&<div className="collection-controls">
 <div className="collection-tabs" role="group" aria-label={collection?'当前集合媒体类型':'媒体分类'}>{readOnly&&category==='jav'&&<Button onClick={()=>onCategory('all')}>全部媒体</Button>}{collection?[['','全部类型'],...Object.entries(mediaLabels)].map(([id,label])=><Button key={id} aria-pressed={mediaKind===id} onClick={()=>update({mediaKind:id,...(id!=='jav'?{actor:'',maker:'',label:'',series:'',date:''}:{})})}>{label}</Button>):jav?[['','全部作品'],['unmatched','未刮削'],['conflict','来源冲突'],['failed','匹配失败']].map(([id,label])=><Button key={id} aria-pressed={status===id} onClick={()=>update({status:id})}>{label}</Button>):[['all','全部媒体'],...(readOnly?[['jav','JAV']]:[]),['movie','电影'],['series','电视剧'],['anime','动漫'],['documentary','纪录片'],['other','其他视频'],['recent','最近添加'],['unmatched','未匹配']].map(([id,label])=><Button key={id} aria-pressed={category===id} onClick={()=>onCategory(id)}>{label}</Button>)}</div>
 </div>}<div className={`collection-actions ${liveQuery?'is-live-toolbar':''}`}>{liveQuery?<>
  <div className="live-browse-tools" role="group" aria-label="浏览与筛选">
   <div className="live-tool-pill">
    <Button className="live-icon-btn" aria-label="目录" title="目录" aria-expanded={folders} aria-controls={`folders-${category}-preview`} aria-pressed={folders} onClick={()=>update({folders:!folders})}><Folder size={16}/></Button>
    {liveRoots&&<select className="live-toolbar-select live-root-select" aria-label="按目录筛选" value={rootId===undefined?'':String(rootId)} onChange={e=>update({rootId:e.target.value===''?undefined:Number(e.target.value),folder:''})}><option value="">全部目录</option>{liveRoots.map(r=><option key={r.id} value={r.id}>{r.path}{r.available===false?'（离线）':''}</option>)}</select>}
    {rootId!==undefined&&onQuickScanRoot&&<Button className="live-icon-btn" aria-label="快速增量扫描当前目录" title="仅增量刷新当前目录" disabled={scanBusy} onClick={()=>onQuickScanRoot(rootId)}><RefreshCw size={15} className={scanBusy?'icon-spin':''}/></Button>}
   </div>
   <div className="sort-combo-pill">
    <select className="live-toolbar-select" aria-label="排序" value={sort} onChange={e=>update({sort:e.target.value})}>{[...collectionSorts,...(jav||collection?[['number','番号'],['releaseDate','发行日期'],['maker','片商']]:[])].map(([v,t])=><option key={v} value={v}>{t}</option>)}</select>
    <Button className="live-icon-btn" aria-label={direction==='asc'?'切换为降序':'切换为升序'} title={direction==='asc'?'升序（点击切换为降序）':'降序（点击切换为升序）'} onClick={()=>update({direction:direction==='asc'?'desc':'asc'})}>{direction==='asc'?<ArrowUpNarrowWide size={16}/>:<ArrowDownWideNarrow size={16}/>}</Button>
   </div>
   <div className="live-tool-pill">
    <Button className="live-icon-btn live-filter-btn" aria-label="筛选" title={(()=>{const c=selectedConditions.filter(([k])=>!['resolution','folder','recursive'].includes(k)).length;return c?`筛选（已启用 ${c} 项）`:'筛选';})()} aria-expanded={filters} aria-pressed={filters||hasAdvancedConditions} onClick={()=>update({filters:!filters})}><SlidersHorizontal size={16}/>{(()=>{const c=selectedConditions.filter(([k])=>!['resolution','folder','recursive'].includes(k)).length;return c?<span className="live-btn-badge" aria-hidden="true">{c}</span>:null;})()}</Button>
    <Button className="live-icon-btn" aria-label="随机一部" title="在当前筛选结果中随机挑选一部" disabled={shuffleBusy||totalCount===0} onClick={async()=>{if(shuffleBusy||totalCount===0)return;setShuffleBusy(true);try{if(liveQuery){const randPage=pages>1?Math.floor(Math.random()*pages)+1:current;const pool=randPage===current&&visible.length?visible:(await liveQuery(buildLiveQueryParams(randPage),new AbortController().signal)).items;const picked=pool[Math.floor(Math.random()*pool.length)];if(picked)actions.open(picked);}else if(filtered.length){actions.open(filtered[Math.floor(Math.random()*filtered.length)]);}}catch{}finally{setShuffleBusy(false);}}}><Shuffle size={16}/></Button>
    <Button className="live-icon-btn" aria-label={selectMode?'退出批量':'批量整理'} title={selectMode?'退出批量整理':'批量整理'} aria-pressed={selectMode} onClick={()=>{if(selectMode){setSelectMode(false);update({selection:[]});}else{setSelectMode(true);}}}><SquarePen size={16}/></Button>
    {(onOpenRecycleRecords||onOpenRecentRecycle)&&<div className="recycle-menu-wrap" ref={recycleMenuRef}>
     <Button className="live-icon-btn" aria-label="回收站记录" title="回收站与恢复" aria-expanded={recycleMenuOpen} onClick={()=>setRecycleMenuOpen(v=>!v)}><Trash2 size={16}/></Button>
     {recycleMenuOpen&&<div className="recycle-popover" role="menu" aria-label="回收站菜单">
      {onOpenRecentRecycle&&<button type="button" role="menuitem" onClick={()=>{setRecycleMenuOpen(false);onOpenRecentRecycle();}}><History size={15}/><span>最近回收</span></button>}
      {onOpenRecycleRecords&&<button type="button" role="menuitem" onClick={()=>{setRecycleMenuOpen(false);onOpenRecycleRecords();}}><Trash2 size={15}/><span>全部回收记录</span></button>}
     </div>}
    </div>}
   </div>
  </div>
  <div className="live-toolbar-right">
   <div className="resolution-expanded live-resolution-pill" role="group" aria-label="分辨率筛选">
    <Button aria-label="全部分辨率" title="显示所有分辨率" aria-pressed={!resolution} onClick={()=>update({resolution:''})}><Monitor size={16}/></Button>
    {liveResOptions.map(([value,label])=><Button key={value} aria-label={'筛选 '+label} aria-pressed={resolution===value} onClick={()=>update({resolution:value})}>{label}</Button>)}
   </div>
   <select className="resolution-compact live-toolbar-select" aria-label="分辨率筛选" title="分辨率筛选" value={resolution} onChange={event=>update({resolution:event.target.value})}><option value="">全部分辨率</option>{liveResOptions.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select>
   <div className="live-view-controls">
    <div className="cover-size-control" ref={sizeMenuRef}>
     <Button className="live-icon-btn" aria-label="调整封面大小" aria-expanded={sizeMenuOpen} disabled={layout==='list'} title="调整封面大小" onClick={()=>setSizeMenuOpen(v=>!v)}><GalleryHorizontalEnd size={16}/></Button>
     {sizeMenuOpen&&layout!=='list'&&<div className="cover-size-popover" role="group" aria-label="封面大小设置">
      <div className="cover-size-heading"><span>封面大小</span><strong>{coverSizePresets.reduce((best,p)=>Math.abs(p.value-size)<Math.abs(best.value-size)?p:best,coverSizePresets[1]).label}</strong></div>
      <input aria-label="卡片大小" type="range" min="160" max="300" step="20" value={Math.max(160,Math.min(300,size))} onChange={e=>update({size:Number(e.target.value)})}/>
      <div className="cover-size-presets">{coverSizePresets.map(p=><button type="button" key={p.label} aria-pressed={Math.abs(size-p.value)<=15} onClick={()=>update({size:p.value})}>{p.label}</button>)}</div>
     </div>}
    </div>
    {onCardOrientationChange&&<Button className="live-icon-btn" aria-label="切换横竖封面" title={cardOrientation==='landscape'?'当前：横版 16:9（点击切换为竖版）':'当前：竖版 2:3（点击切换为横版）'} aria-pressed={cardOrientation==='landscape'} onClick={()=>onCardOrientationChange(cardOrientation==='landscape'?'portrait':'landscape')}>{cardOrientation==='landscape'?<RectangleHorizontal size={16}/>:<RectangleVertical size={16}/>}</Button>}
    <div className="segmented live-view-switch">{[[LayoutGrid,'poster','海报墙'],[Grid2X2,'gallery','画廊墙'],[List,'list','列表视图']].map(([Icon,id,text])=>{const Glyph=Icon as typeof LayoutGrid;return <Button key={String(id)} aria-label={String(text)} aria-pressed={layout===id} onClick={()=>update({layout:String(id)})}><Glyph size={16}/></Button>;})}</div>
   </div>
  </div>
 </>:<>
  <div className="resolution-expanded" role="group" aria-label="分辨率筛选"><Button aria-label="全部分辨率" aria-pressed={!resolution} onClick={()=>update({resolution:''})}>全部</Button>{resolutionOptions.map(([value,label])=><Button key={value} aria-label={'筛选 '+label} aria-pressed={resolution===value} onClick={()=>update({resolution:value})}>{label}</Button>)}</div><select className="resolution-compact" aria-label="分辨率筛选" title="分辨率筛选" value={resolution} onChange={event=>update({resolution:event.target.value})}><option value="">全部分辨率</option>{resolutionOptions.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select><div className="library-toolbar collection-toolbar"><Button aria-label="筛选" aria-expanded={filters} aria-pressed={filters} onClick={()=>update({filters:!filters})}><SlidersHorizontal size={16}/></Button><select aria-label="排序" value={sort} onChange={e=>update({sort:e.target.value})}>{[...collectionSorts,...(jav||collection?[['number','番号'],['releaseDate','发行日期'],['maker','片商']]:[])].map(([v,t])=><option key={v} value={v}>{t}</option>)}</select><Button aria-label={direction==='asc'?'切换为降序':'切换为升序'} title={direction==='asc'?'升序（点击切换为降序）':'降序（点击切换为升序）'} onClick={()=>update({direction:direction==='asc'?'desc':'asc'})}>{direction==='asc'?<ArrowUpNarrowWide size={17}/>:<ArrowDownWideNarrow size={17}/>}</Button><div className="segmented">{[[LayoutGrid,'poster','海报墙'],[Grid2X2,'compact','紧凑网格'],[List,'list','列表视图']].map(([Icon,id,text])=>{const Glyph=Icon as typeof LayoutGrid;return <Button key={String(id)} aria-label={String(text)} aria-pressed={layout===id} onClick={()=>update({layout:String(id)})}><Glyph size={17}/></Button>;})}</div>{onCardOrientationChange&&<Button aria-label="切换横竖封面" title={cardOrientation==='landscape'?'当前：横版 16:9（点击切换为竖版）':'当前：竖版 2:3（点击切换为横版）'} aria-pressed={cardOrientation==='landscape'} onClick={()=>onCardOrientationChange(cardOrientation==='landscape'?'portrait':'landscape')}>{cardOrientation==='landscape'?<RectangleHorizontal size={17}/>:<RectangleVertical size={17}/>}</Button>}<Button aria-label="目录" title="目录" aria-expanded={folders} aria-controls={`folders-${category}-${readOnly?'snapshot':'preview'}`} aria-pressed={folders} onClick={()=>update({folders:!folders})}><Folder size={17}/></Button></div>
 </>}</div>
 {(liveQuery||smartPresets.length>0)&&<div className="smart-presets-strip" role="group" aria-label="快捷与自定义智能视图"><span className="smart-presets-label"><Bookmark size={12}/>视图</span>{smartPresets.map(preset=><div key={preset.id} className={`smart-preset-pill ${isPresetActive(preset)?'is-active':''}`}><button type="button" className="smart-preset-apply" onClick={()=>isPresetActive(preset)?clearSmartPreset():applySmartPreset(preset)}>{preset.name}</button><button type="button" className={`smart-preset-del ${preset.pinned?'is-pinned':''}`} aria-pressed={Boolean(preset.pinned)} aria-label={preset.pinned?`取消固定 ${preset.name}`:`固定 ${preset.name} 到侧栏`} title={preset.pinned?'取消固定到侧栏':'固定到侧栏'} onClick={()=>saveSmartPresets(smartPresets.map(x=>x.id===preset.id?{...x,pinned:!x.pinned}:x))}><Pin size={11}/></button><button type="button" className="smart-preset-del" aria-label={`重命名智能视图 ${preset.name}`} title="重命名" onClick={()=>{setRenamePresetId(preset.id);setPresetName(preset.name);setSavePresetOpen(true);}}><SquarePen size={11}/></button><button type="button" className="smart-preset-del" aria-label={`删除智能视图 ${preset.name}`} title="删除" onClick={()=>saveSmartPresets(smartPresets.filter(x=>x.id!==preset.id))}><X size={11}/></button></div>)}{liveQuery&&builtinQuickPresets.filter(b=>!smartPresets.some(s=>s.name===b.name)).slice(0,5).map(preset=><div key={preset.id} className={`smart-preset-pill is-builtin ${isPresetActive(preset)?'is-active':''}`}><button type="button" className="smart-preset-apply" onClick={()=>isPresetActive(preset)?clearSmartPreset():applySmartPreset(preset)}>{preset.name}</button></div>)}{liveQuery&&showConditionsBar&&<button type="button" className="smart-preset-save-inline" onClick={()=>{setRenamePresetId(null);setPresetName(suggestedPresetName);setSavePresetOpen(true);}}><Plus size={12}/><span>存为视图</span></button>}</div>}
 {!liveQuery&&showConditionsBar&&<div className="active-conditions-wrap"><div className="active-conditions" role="group" aria-label="已选条件">{query&&<Button className="condition-chip" aria-label="移除搜索条件" onClick={()=>onQueryChange('')}><span>搜索：{privacy&&jav?'已隐藏':query}</span><X size={12}/></Button>}{selectedConditions.map(([key,name,value])=><Button key={key} className="condition-chip" aria-label={'移除'+name+'条件'} onClick={()=>update(key==='recursive'?{recursive:true}:key==='rootId'?{rootId:undefined,folder:''}:{[key]:''})}><span>{name}：{privacy&&jav&&['actor','maker','label','series','folder','rootId'].includes(key)?'已隐藏':value}</span><X size={12}/></Button>)}<Button className="clear-conditions" onClick={clearSmartPreset}>一键清除</Button></div><Button className="save-preset-btn" onClick={()=>{setRenamePresetId(null);setPresetName(suggestedPresetName);setSavePresetOpen(true);}}><Bookmark size={12}/><span>保存视图</span></Button></div>}
 {savePresetOpen&&<Modal title={renamePresetId?'重命名智能视图':'保存为智能视图'} onClose={()=>{setSavePresetOpen(false);setRenamePresetId(null);}}><form className="stack" onSubmit={e=>{e.preventDefault();const clean=presetName.trim();if(!clean)return;if(renamePresetId){saveSmartPresets(smartPresets.map(p=>p.id===renamePresetId?{...p,name:clean}:p));}else{const next:SmartFilterPreset={id:`preset-${Date.now()}`,name:clean,category,query,mediaKind,resolution,genre,excludeGenre,watch,ratingFilter,hasNote,sizeBand,hdrOnly,status,actor,maker,label,series,date,format,durationBand,subtitles,sort,direction,...(rootId!==undefined?{rootId}:{}),...(folder?{folder}:{}),...(!recursive?{recursive:false}:{})};saveSmartPresets([next,...smartPresets.filter(p=>p.name!==clean)]);}setSavePresetOpen(false);setRenamePresetId(null);}}><label>智能视图名称<input value={presetName} onChange={e=>setPresetName(e.target.value)} maxLength={40} required autoFocus placeholder="例如：4K 未看"/></label><div className="actions"><Button type="button" onClick={()=>{setSavePresetOpen(false);setRenamePresetId(null);}}>取消</Button><Button type="submit" className="primary" disabled={!presetName.trim()}>{renamePresetId?'保存名称':'保存视图'}</Button></div></form></Modal>}
 {filters&&(liveQuery?<div className="filter-drawer-backdrop" onClick={e=>{if(e.target===e.currentTarget)update({filters:false});}} onKeyDown={e=>{if(e.key==='Escape')update({filters:false});}}>
  <aside className="filter-drawer" role="dialog" aria-label="筛选条件">
   <div className="filter-drawer-header">
    <h3>筛选条件</h3>
    <div className="actions">
     {hasAdvancedConditions&&<Button onClick={()=>{onQueryChange('');update({mediaKind:'',genre:'',excludeGenre:'',watch:'',ratingFilter:'',hasNote:'',sizeBand:'',hdrOnly:'',status:'',actor:'',maker:'',label:'',series:'',date:'',format:'',durationBand:'',subtitles:'',page:1,selection:[]});}}>重置</Button>}
     <Button aria-label="关闭筛选" onClick={()=>update({filters:false})}><X size={16}/></Button>
    </div>
   </div>
   <div className="filter-drawer-body">
    <div className="drawer-field-group">
     <div className="drawer-field-head">
      <span className="drawer-field-label">快捷智能视图</span>
      {showConditionsBar&&<Button className="save-preset-btn" onClick={()=>{setRenamePresetId(null);setPresetName(suggestedPresetName);setSavePresetOpen(true);}}><Bookmark size={12}/><span>保存当前筛选</span></Button>}
     </div>
     <div className="drawer-chip-group" role="group" aria-label="快捷智能视图">
      {builtinQuickPresets.map(preset=><button key={preset.id} type="button" aria-pressed={isPresetActive(preset)} onClick={()=>isPresetActive(preset)?clearSmartPreset():applySmartPreset(preset)}>{preset.name}</button>)}
      {smartPresets.map(preset=><button key={preset.id} type="button" aria-pressed={isPresetActive(preset)} onClick={()=>applySmartPreset(preset)}>{preset.name}</button>)}
     </div>
    </div>
    <div className="drawer-field-group">
     <span className="drawer-field-label">观看状态</span>
     <div className="drawer-chip-group" role="group" aria-label="观看状态">
      {([['','全部'],['watched','已看'],['unwatched','未看']] as const).map(([v,t])=><button key={v} type="button" aria-pressed={watch===v} onClick={()=>update({watch:v})}>{t}</button>)}
     </div>
    </div>
    <div className="drawer-field-group">
     <span className="drawer-field-label">时长</span>
     <div className="drawer-chip-group" role="group" aria-label="时长筛选">
      {([['','全部'],['short','≤30 分'],['medium','30–90 分'],['long','≥90 分']] as const).map(([v,t])=><button key={v} type="button" aria-pressed={durationBand===v} onClick={()=>update({durationBand:v})}>{t}</button>)}
     </div>
    </div>
    <div className="drawer-field-group">
     <span className="drawer-field-label">文件体积</span>
     <div className="drawer-chip-group" role="group" aria-label="文件体积筛选">
      {([['','全部'],['small','< 1 GB'],['medium','1–4 GB'],['large','4–10 GB'],['huge','≥ 10 GB']] as const).map(([v,t])=><button key={v} type="button" aria-pressed={sizeBand===v} onClick={()=>update({sizeBand:v})}>{t}</button>)}
     </div>
    </div>
    <div className="drawer-field-group">
     <span className="drawer-field-label">色彩动态范围</span>
     <div className="drawer-chip-group" role="group" aria-label="色彩动态筛选">
      {([['','全部'],['yes','仅 HDR']] as const).map(([v,t])=><button key={v} type="button" aria-pressed={hdrOnly===v} onClick={()=>update({hdrOnly:v})}>{t}</button>)}
     </div>
    </div>
    <div className="drawer-field-group">
     <span className="drawer-field-label">我的评分</span>
     <div className="drawer-chip-group" role="group" aria-label="评分筛选">
      {([['','全部'],['5','5 星'],['4plus','≥4 星'],['rated','已评分'],['unrated','未评分']] as const).map(([v,t])=><button key={v} type="button" aria-pressed={ratingFilter===v} onClick={()=>update({ratingFilter:v})}>{t}</button>)}
     </div>
    </div>
    <div className="drawer-field-group">
     <span className="drawer-field-label">观影笔记</span>
     <div className="drawer-chip-group" role="group" aria-label="笔记筛选">
      {([['','全部'],['yes','仅有笔记']] as const).map(([v,t])=><button key={v} type="button" aria-pressed={hasNote===v} onClick={()=>update({hasNote:v})}>{t}</button>)}
     </div>
    </div>
    <div className="drawer-field-group">
     <span className="drawer-field-label">字幕状态</span>
     <div className="drawer-chip-group" role="group" aria-label="字幕筛选">
      {([['','全部'],['yes','有字幕'],['no','无字幕'],['zh','有中文字幕'],['foreign','仅外语字幕']] as const).map(([v,t])=><button key={v} type="button" aria-pressed={subtitles===v} onClick={()=>update({subtitles:v})}>{t}</button>)}
     </div>
    </div>
    <div className="drawer-field-group">
     <span className="drawer-field-label">元数据</span>
     <div className="drawer-chip-group" role="group" aria-label="元数据">
      {([['','全部'],['matched','已匹配'],['unmatched','未刮削'],['conflict','冲突'],['failed','失败']] as const).map(([v,t])=><button key={v} type="button" aria-pressed={status===v} onClick={()=>update({status:v})}>{t}</button>)}
     </div>
    </div>
    {(category==='all'||collection)&&<label>媒体类型<select aria-label="媒体类型筛选" value={mediaKind} onChange={event=>update({mediaKind:event.target.value,...(event.target.value!=='jav'?{actor:'',maker:'',label:'',series:'',date:''}:{})})}><option value="">全部类型</option>{Object.entries(mediaLabels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>}
    <label>文件格式<select aria-label="文件格式" value={format} onChange={event=>update({format:event.target.value})}><option value="">全部格式</option>{(liveFacets?.formats.length?liveFacets.formats:Array.from(new Set(items.map(media=>media.technical.container.toLowerCase())))).map(value=><option key={value} value={value}>{value.toUpperCase()}</option>)}</select></label>
    <label>类型标签<select aria-label="类型标签" value={genre} onChange={e=>update({genre:e.target.value})}><option value="">全部标签</option>{(liveFacets?.genres.length?liveFacets.genres:Array.from(new Set(items.flatMap(item=>item.genres)))).map(g=><option key={g}>{g}</option>)}</select></label>
    <label>排除标签<select aria-label="排除标签" value={excludeGenre} onChange={e=>update({excludeGenre:e.target.value})}><option value="">不排除</option>{(liveFacets?.genres.length?liveFacets.genres:Array.from(new Set(items.flatMap(item=>item.genres)))).map(g=><option key={g}>{g}</option>)}</select></label>
    {jav&&<>
     <label>演员<select aria-label="演员" value={actor} onChange={e=>update({actor:e.target.value})}><option value="">全部演员</option>{(liveFacets?.actors.length?liveFacets.actors:Array.from(new Set(javItems.flatMap(m=>m.cast.map(a=>a.name))))).map(a=><option key={a}>{a}</option>)}</select></label>
     <label>片商<select aria-label="片商" value={maker} onChange={e=>update({maker:e.target.value})}><option value="">全部片商</option>{(liveFacets?.makers.length?liveFacets.makers:Array.from(new Set(javItems.map(m=>m.maker))).filter(Boolean)).map(a=><option key={a}>{a}</option>)}</select></label>
     <label>厂牌<select aria-label="厂牌" value={label} onChange={e=>update({label:e.target.value})}><option value="">全部厂牌</option>{(liveFacets?.labels.length?liveFacets.labels:Array.from(new Set(javItems.map(item=>item.label))).filter(Boolean)).map(value=><option key={value}>{value}</option>)}</select></label>
     <label>系列<select aria-label="系列" value={series} onChange={e=>update({series:e.target.value})}><option value="">全部系列</option>{(liveFacets?.series.length?liveFacets.series:Array.from(new Set(javItems.map(item=>item.seriesName))).filter(Boolean)).map(value=><option key={value}>{value}</option>)}</select></label>
     <label>发行日期起<input aria-label="发行日期起" type="date" value={date} onChange={e=>update({date:e.target.value})}/></label>
     <Button aria-pressed={art} onClick={()=>update({art:!art})}>{art?'切换封面':'切换剧照'}</Button>
    </>}
   </div>
   <div className="filter-drawer-footer"><Button className="primary" onClick={()=>update({filters:false})}>完成（共 {totalCount} 部）</Button></div>
  </aside>
 </div>:<div className="filter-panel"><label>文件格式<select aria-label="文件格式" value={format} onChange={event=>update({format:event.target.value})}><option value="">全部格式</option>{Array.from(new Set(items.map(media=>media.technical.container.toLowerCase()))).map(value=><option key={value} value={value}>{value.toUpperCase()}</option>)}</select></label><label>时长<select aria-label="时长筛选" value={durationBand} onChange={event=>update({durationBand:event.target.value})}><option value="">全部时长</option><option value="short">30 分钟以内</option><option value="medium">30–90 分钟</option><option value="long">90 分钟以上</option></select></label><label>类型标签<select aria-label="类型标签" value={genre} onChange={e=>update({genre:e.target.value})}><option value="">全部标签</option>{Array.from(new Set(items.flatMap(item=>item.genres))).map(g=><option key={g}>{g}</option>)}</select></label><label>观看状态<select aria-label="观看状态" value={watch} onChange={e=>update({watch:e.target.value})}><option value="">全部状态</option><option value="watched">已看</option><option value="unwatched">未看</option></select></label><label>元数据<select aria-label="元数据" value={status} onChange={e=>update({status:e.target.value})}><option value="">全部匹配状态</option><option value="matched">已匹配</option><option value="unmatched">未刮削</option><option value="conflict">多来源冲突</option><option value="failed">匹配失败</option></select></label>{jav&&<><label>演员<select aria-label="演员" value={actor} onChange={e=>update({actor:e.target.value})}><option value="">全部演员</option>{Array.from(new Set(javItems.flatMap(m=>m.cast.map(a=>a.name)))).map(a=><option key={a}>{a}</option>)}</select></label><label>片商<select aria-label="片商" value={maker} onChange={e=>update({maker:e.target.value})}><option value="">全部片商</option>{Array.from(new Set(javItems.map(m=>m.maker))).filter(Boolean).map(a=><option key={a}>{a}</option>)}</select></label><label>厂牌<select aria-label="厂牌" value={label} onChange={e=>update({label:e.target.value})}><option value="">全部厂牌</option>{Array.from(new Set(javItems.map(item=>item.label))).filter(Boolean).map(value=><option key={value}>{value}</option>)}</select></label><label>系列<select aria-label="系列" value={series} onChange={e=>update({series:e.target.value})}><option value="">全部系列</option>{Array.from(new Set(javItems.map(item=>item.seriesName))).filter(Boolean).map(value=><option key={value}>{value}</option>)}</select></label><label>发行日期起<input aria-label="发行日期起" type="date" value={date} onChange={e=>update({date:e.target.value})}/></label><Button aria-pressed={art} onClick={()=>update({art:!art})}>{art?'切换封面':'切换剧照'}</Button></>}</div>)}
 {matchedSpotlightActor&&(()=>{
  const a=matchedSpotlightActor;
  const totalWorks=Math.max(a.mediaCount||0,totalCount);
  const unwatched=a.unwatchedCount??0;
  const watched=Math.max(0,totalWorks-unwatched);
  const pct=totalWorks>0?Math.round((watched/totalWorks)*100):0;
  return <section className="actor-spotlight-card" aria-label={`演员档案：${a.name}`}>
   {a.portrait&&!(privacy&&a.category==='jav')&&<img className="actor-spotlight-bg" src={a.portrait} alt="" aria-hidden="true"/>}
   <div className="actor-spotlight-avatar"><ActorAvatar name={a.name} portrait={a.portrait} alt={a.name} privateImage={privacy&&a.category==='jav'} large/></div>
   <div className="actor-spotlight-body">
    <div className="actor-spotlight-head">
     <h3>{privacy&&a.category==='jav'?'隐私演员':a.name}</h3>
     <Badge>{a.category==='jav'?'JAV':'影视'}</Badge>
     <Badge>{totalWorks} 部收录</Badge>
     {totalWorks>0&&<Badge tone={unwatched===0?'green':undefined}>已看 {watched}/{totalWorks} ({pct}%)</Badge>}
    </div>
    {a.aliases.length>0&&!(privacy&&a.category==='jav')&&<p className="actor-spotlight-aliases">别名：{a.aliases.slice(0,4).join(' / ')}</p>}
    {totalWorks>0&&<div className="actor-spotlight-progress" aria-label={`已看进度 ${pct}%`}><span style={{width:`${pct}%`}}/></div>}
    {spotlightCostars.length>0&&<div className="actor-spotlight-costars">
     <span className="muted-inline">高频搭档</span>
     {spotlightCostars.map(cs=><button key={cs.id} type="button" className="actor-spotlight-costar-chip" title={`切换到 ${cs.name}（合作 ${cs.sharedCount} 部）`} onClick={()=>{if(actor)update({actor:cs.name});else onQueryChange(cs.name);}}><ActorAvatar name={cs.name} portrait={cs.portrait} alt={cs.name} privateImage={privacy&&cs.category==='jav'}/><span>{privacy&&cs.category==='jav'?'搭档':cs.name}</span><small>{cs.sharedCount}</small></button>)}
    </div>}
   </div>
   <div className="actor-spotlight-actions">
    {onPlayQueue&&visible.length>0&&<Button className="primary" onClick={()=>onPlayQueue(visible,false)}><Play size={14} fill="currentColor"/>连播作品</Button>}
    {onOpenActorProfile&&<Button onClick={()=>onOpenActorProfile(a)}>完整档案<ArrowUpRight size={14}/></Button>}
    {actor&&<Button aria-label="清除演员筛选" onClick={()=>update({actor:''})}><X size={14}/></Button>}
   </div>
  </section>;
 })()}
 <div className={`result-bar ${liveQuery?'is-live-status-bar':''}`}><span className="result-count-text">共 {totalCount} 部作品 · 本页 {visible.length} 个{selection.length?` · 已选 ${selection.length} 项`:''}{liveLoading?' · 加载中…':''}</span>{category==='history'&&<div className="tabs history-quick-filters" role="group" aria-label="播放历史筛选">{([['all','全部'],['today','今天'],['week','近 7 天'],['month','本月'],['unfinished','未看完']] as const).map(([id,label])=><Button key={id} aria-pressed={historyFilter===id} onClick={()=>setHistoryFilter(id)}>{label}</Button>)}</div>}{liveQuery&&showConditionsBar&&<div className="active-conditions-wrap"><div className="active-conditions" role="group" aria-label="已选条件">{query&&<Button className="condition-chip" aria-label="移除搜索条件" onClick={()=>onQueryChange('')}><span>搜索：{privacy&&jav?'已隐藏':query}</span><X size={12}/></Button>}{selectedConditions.map(([key,name,value])=><Button key={key} className="condition-chip" aria-label={'移除'+name+'条件'} onClick={()=>update(key==='recursive'?{recursive:true}:key==='rootId'?{rootId:undefined,folder:''}:{[key]:''})}><span>{name}：{privacy&&jav&&['actor','maker','label','series','folder','rootId'].includes(key)?'已隐藏':value}</span><X size={12}/></Button>)}<Button className="clear-conditions" onClick={clearSmartPreset}>一键清除</Button></div><Button className="save-preset-btn" onClick={()=>{setRenamePresetId(null);setPresetName(suggestedPresetName);setSavePresetOpen(true);}}><Bookmark size={12}/><span>保存视图</span></Button></div>}<div className="actions">{category==='unmatched'&&liveQuery&&visible.length>0&&<Button className="primary" onClick={()=>onBatch(visible.map(m=>m.id),'metadata',visible)}><RefreshCw size={14}/>批量刮削本页 ({visible.length})</Button>}{subtitles==='no'&&liveQuery&&visible.length>0&&<Button className="primary" onClick={()=>onBatch(visible.map(m=>m.id),'ai-subtitles',visible)}>批量 AI 补全本页字幕 ({visible.length})</Button>}{liveQuery&&onPlayQueue&&visible.length>0&&<><Button onClick={()=>onPlayQueue(visible,false)}><Play size={14}/>连播本页</Button><Button onClick={()=>onPlayQueue(visible,true)}><Shuffle size={14}/>随机连播</Button></>}{category==='history'&&onClearAllHistory&&totalCount>0&&<Button className="danger" onClick={()=>setClearHistoryOpen(true)}><Trash2 size={14}/>清空历史</Button>}{category==='series'&&liveListSeries&&<Button aria-pressed={seriesMode} onClick={()=>{setSeriesMode(!seriesMode);setSelectedSeries(null);setSelectedSeason(null);}}>{seriesMode?'全部单集':'按剧集分组'}</Button>}{!readOnly&&!liveQuery&&<><Button onClick={()=>update({selection:selection.length?[]:visible.map(m=>m.id)})}>{selection.length?'取消选择':'选择本页'}</Button>{selection.length>0&&<><Button className="primary" onClick={()=>onBatch(selection,'edit')}>批量编辑</Button><MoreMenu label="所选媒体操作" items={[{label:'批量收藏',onSelect:()=>onBatch(selection,'favorite')},{label:'批量取消收藏',onSelect:()=>onBatch(selection,'unfavorite')},{label:'标为已看',onSelect:()=>onBatch(selection,'watched')},{label:'标为未看',onSelect:()=>onBatch(selection,'unwatched')},{label:'批量加入片单',onSelect:()=>onBatch(selection,'playlist')},{label:'批量刮削',onSelect:()=>onBatch(selection,'metadata')}]}/></>}</>}{!liveQuery&&<label className="size-control">卡片大小<input aria-label="卡片大小" type="range" min="140" max="240" step="20" value={size} onChange={e=>update({size:Number(e.target.value)})}/></label>}</div></div>
 {liveQuery&&selectMode&&<div className="bulk-selection-bar is-floating" role="region" aria-label="批量选择">
  <span className="bulk-count-pill">已选 <strong>{selection.length}</strong> 项{selection.length===0&&layout!=='list'&&<em className="bulk-hint">· 拖拽可框选</em>}</span>
  <div className="bulk-group">
   <Button onClick={()=>update({selection:visible.map(m=>m.id)})}>选中本页</Button>
   <Button disabled={!visible.length} onClick={()=>update({selection:visible.filter(m=>!selection.includes(m.id)).map(m=>m.id)})}>反选</Button>
   <Button disabled={!selection.length} onClick={()=>update({selection:[]})}>清空</Button>
  </div>
  <span className="bulk-sep" aria-hidden="true"/>
  <div className="bulk-group">
   <Button className="primary" disabled={!selection.length} onClick={()=>onBatch(selection,'metadata',visible.filter(m=>selection.includes(m.id)))}><RefreshCw size={15}/>批量刮削</Button>
   <Button disabled={!selection.length} onClick={()=>onBatch(selection,'ai-subtitles',visible.filter(m=>selection.includes(m.id)))}>AI 字幕</Button>
   {onPlayQueue&&<Button disabled={!selection.length} onClick={()=>onPlayQueue(visible.filter(m=>selection.includes(m.id)),false)}><Play size={15}/>连播所选</Button>}
   <Button disabled={!selection.length} onClick={()=>onBatch(selection,'edit')}><SquarePen size={15}/>编辑所选</Button>
   <Button disabled={!selection.length} onClick={()=>onBatch(selection,'rename-batch',visible.filter(m=>selection.includes(m.id)))}><FileCog size={15}/>智能命名</Button>
   <Button disabled={!selection.length} onClick={()=>onBatch(selection,'playlist')}><Plus size={15}/>加入片单</Button>
   <Button className="danger" disabled={!selection.length} onClick={()=>onBatch(selection,'recycle')}><Trash2 size={15}/>移入回收站</Button>
   {selection.length>0&&<MoreMenu label="所选媒体操作" items={[{label:'批量 AI 生成离线字幕',onSelect:()=>onBatch(selection,'ai-subtitles',visible.filter(m=>selection.includes(m.id)))},{label:'批量 AI 中译润色简介',onSelect:()=>onBatch(selection,'ai-translate-overview',visible.filter(m=>selection.includes(m.id)))},{label:'批量 AI 补全标签',onSelect:()=>onBatch(selection,'ai-suggest-tags',visible.filter(m=>selection.includes(m.id)))},{label:'按规则批量重命名…',onSelect:()=>onBatch(selection,'rename-batch',visible.filter(m=>selection.includes(m.id)))},{label:'批量收藏',onSelect:()=>onBatch(selection,'favorite')},{label:'批量取消收藏',onSelect:()=>onBatch(selection,'unfavorite')},{label:'标为已看',onSelect:()=>onBatch(selection,'watched')},{label:'标为未看',onSelect:()=>onBatch(selection,'unwatched')},{label:'清除观看进度与历史',onSelect:()=>onBatch(selection,'clear-history')},{label:'批量移除标签',onSelect:()=>onBatch(selection,'remove-tag')},{label:'批量设为 5 星',onSelect:()=>onBatch(selection,'rate-5')},{label:'批量设为 4 星',onSelect:()=>onBatch(selection,'rate-4')},{label:'批量设为 3 星',onSelect:()=>onBatch(selection,'rate-3')},{label:'批量清除评分',onSelect:()=>onBatch(selection,'rate-clear')},{label:'导出所选 .nfo (.zip)',onSelect:()=>onBatch(selection,'export-nfo')},{label:'批量重抽缩略图',onSelect:()=>onBatch(selection,'retry-thumbs')},{label:'批量重读本地 .nfo',onSelect:()=>onBatch(selection,'reingest-sidecar')}]}/>}
  </div>
  <span className="bulk-sep" aria-hidden="true"/>
  <Button className="bulk-exit-btn" onClick={()=>{setSelectMode(false);update({selection:[]});}}><X size={15}/>退出批量</Button>
 </div>}
 {folders&&<div className="folder-strip" id={`folders-${category}-${readOnly?'snapshot':'preview'}`}><label className="checkbox-line folder-recursive-toggle"><input type="checkbox" aria-label="包含子目录" checked={recursive} onChange={event=>update({recursive:event.target.checked})}/>包含子目录</label><Button aria-pressed={rootId===undefined&&!folder} onClick={()=>update({rootId:undefined,folder:''})}>全部目录</Button>{liveRoots?<>
  {liveRoots.map(r=><Button key={r.id} aria-pressed={rootId===r.id&&!folder} onClick={()=>update({rootId:r.id,folder:''})}><Folder size={15}/>{r.path}</Button>)}
  {rootId!==undefined&&folder&&(()=>{const segs=folder.split('/').filter(Boolean);return <div className="folder-breadcrumbs" role="navigation" aria-label="子目录层级">{segs.map((seg,i)=>{const prefix=segs.slice(0,i+1).join('/');return <Button key={prefix} className="folder-crumb" aria-pressed={prefix===folder} onClick={()=>update({folder:prefix})}><span className="folder-crumb-sep" aria-hidden="true">/</span>{seg}</Button>;})}</div>;})()}
  {rootId!==undefined&&liveSubFolders.map(sub=><Button key={sub.folder} className="folder-sub-btn" aria-pressed={folder===sub.folder} onClick={()=>update({folder:sub.folder})}><Folder size={14}/>{sub.name}<span className="folder-sub-count">{sub.count}</span></Button>)}
  {rootId!==undefined&&onPlayQueue&&visible.length>0&&<Button className="primary folder-play-btn" onClick={()=>onPlayQueue(visible,false)}><Play size={14} fill="currentColor"/>连播此目录 ({visible.length})</Button>}
 </>:Array.from(new Set(items.flatMap(media=>{const parts=media.folder.split('/');return parts.slice(1).map((_,index)=>parts.slice(0,index+2).join('/'));}))).map(f=><Button key={f} aria-pressed={folder===f} onClick={()=>update({folder:f})}><Folder size={15}/>{f}</Button>)}</div>}
 {seriesMode&&category==='series'?(selectedSeries?(()=>{
  const eps=selectedSeries.items;
  const watchedCnt=eps.filter(e=>e.watched).length;
  const pct=eps.length?Math.round((watchedCnt/eps.length)*100):0;
  const totalMins=Math.round(eps.reduce((s,e)=>s+(e.duration||0),0));
  const playableEps=eps.filter(e=>e.fileState!=='missing');
  const nextEp=playableEps.find(e=>!e.watched&&e.progress>0)??playableEps.find(e=>!e.watched)??playableEps[0];
  const skipKey=`series:${selectedSeries.id}`;
  const readSkip=(storageKey:string)=>{try{const raw=localStorage.getItem(storageKey);const map=raw?JSON.parse(raw) as Record<string,unknown>:null;return map&&typeof map[skipKey]==='number'?Number(map[skipKey]):0;}catch{return 0;}};
  const writeSkip=(storageKey:string,val:number)=>{try{const raw=localStorage.getItem(storageKey);const map=raw?JSON.parse(raw) as Record<string,number>:{};if(val>0)map[skipKey]=val;else delete map[skipKey];localStorage.setItem(storageKey,JSON.stringify(map));}catch{}};
  return <>
   <article className="panel series-detail-banner">
    <div className="section-heading">
     <div className="series-detail-meta">
      <div className="actions">
       <Button onClick={()=>{setSelectedSeries(null);setSelectedSeason(null);}}>返回剧集分组</Button>
       <h3>{selectedSeries.title}</h3>
       <Badge tone={pct===100?'green':'amber'}>已看 {watchedCnt}/{eps.length} 集（{pct}%）</Badge>
       {(()=>{const epNums=eps.map(e=>e.nativeData?.episode).filter((n):n is number=>typeof n==='number'&&Number.isInteger(n)&&n>0);if(epNums.length<2)return null;const set=new Set(epNums);const lo=Math.min(...epNums),hi=Math.max(...epNums);if(hi-lo>200)return null;const missing:number[]=[];for(let n=lo;n<=hi;n++){if(!set.has(n))missing.push(n);}return missing.length>0?<span title={`缺失集数：${missing.map(n=>`E${String(n).padStart(2,'0')}`).join('、')}`}><Badge tone="amber">疑缺 {missing.length} 集（{missing.slice(0,3).map(n=>`E${String(n).padStart(2,'0')}`).join('、')}{missing.length>3?'…':''}）</Badge></span>:null;})()}
       {totalMins>0&&<small className="muted-inline">{totalMins>=60?`${(totalMins/60).toFixed(1)} 小时`:`${totalMins} 分钟`}</small>}
      </div>
      {eps.length>0&&<progress className="series-detail-progress" max={eps.length} value={watchedCnt}/>}
     </div>
     <div className="actions">
      {nextEp&&<Button className="primary" onClick={()=>actions.play(nextEp)}><Play size={14} fill="currentColor"/>{nextEp.progress>0&&!nextEp.watched?'继续观看':'播放下一集'}</Button>}
      {onPlayQueue&&playableEps.length>1&&<Button onClick={()=>onPlayQueue(playableEps,false)}>顺序连播本季 ({playableEps.length})</Button>}
      {eps.length>0&&watchedCnt<eps.length&&<Button onClick={()=>onBatch(eps.map(e=>e.id),'watched')}>本季标为已看</Button>}
      {watchedCnt>0&&<Button onClick={()=>onBatch(eps.map(e=>e.id),'unwatched')}>本季标为未看</Button>}
     </div>
    </div>
    <div className="series-detail-subbar">
     <div className="actions">
      <Button aria-pressed={selectedSeason===null} onClick={()=>setSelectedSeason(null)}>全部季 ({selectedSeries.seasons.reduce((s,x)=>s+x.count,0)||eps.length})</Button>
      {selectedSeries.seasons.map(s=><Button key={String(s.season)} aria-pressed={selectedSeason===(s.season===null?'none':String(s.season))} onClick={()=>setSelectedSeason(s.season===null?'none':String(s.season))}>{s.season===null?'未分季':`第 ${s.season} 季`} ({s.count})</Button>)}
     </div>
     <div className="series-skip-controls">
      <label><span>跳过片头</span><input type="number" min={0} max={600} step={5} defaultValue={readSkip('cinema-os-v2:series-intro-skip')} key={`${skipKey}:intro`} aria-label="本系列片头跳过秒数" onChange={e=>writeSkip('cinema-os-v2:series-intro-skip',Math.max(0,Math.min(600,Math.floor(Number(e.target.value)||0))))}/><span>秒</span></label>
      <label><span>跳过片尾</span><input type="number" min={0} max={600} step={5} defaultValue={readSkip('cinema-os-v2:series-outro-skip')} key={`${skipKey}:outro`} aria-label="本系列片尾提前切下集秒数" onChange={e=>writeSkip('cinema-os-v2:series-outro-skip',Math.max(0,Math.min(600,Math.floor(Number(e.target.value)||0))))}/><span>秒</span></label>
     </div>
    </div>
   </article>
   <div className={`poster-grid ${layout==='compact'?'compact':''} ${cardOrientation==='landscape'?'landscape-grid':''}`} style={{'--card-size':`${layout==='compact'?140:size}px`} as React.CSSProperties}>{eps.map(m=><MediaCard key={m.id} media={m} landscape={cardOrientation==='landscape'} privacy={privacy} onOpen={()=>actions.open(m)} onPlay={()=>actions.play(m)} onPlayAt={actions.playAt?sec=>actions.playAt!(m,sec):undefined} onFavorite={()=>actions.favorite(m)} onPlaylist={()=>actions.playlist(m)} moreItems={cardMoreItems(m)} onOpenExternal={onCardOpenExternal?()=>onCardOpenExternal(m):undefined}/>)}</div>
  </>;
 })():seriesGroups.length===0?<Empty title="暂无剧集分组"/>:<div className="live-series-grid">{seriesGroups.map(group=><button className="panel" key={group.id} onClick={()=>{setSelectedSeason(null);setSelectedSeries({id:group.id,title:group.title,items:[],seasons:[]});}}><h3>{group.title}</h3><p>{group.availableCount} / {group.count} 集可用</p></button>)}</div>):<>
  <div ref={marqueeAreaRef} className={liveQuery&&selectMode&&layout!=='list'?'marquee-area':undefined}>
   {visible.length===0&&liveLoading?<div className={`poster-grid ${layout==='compact'?'compact':''} ${cardOrientation==='landscape'||(jav&&art)?'landscape-grid':''}`} style={{'--card-size':`${layout==='compact'?140:size}px`} as React.CSSProperties} aria-label="正在加载媒体">{Array.from({length:12},(_,i)=><div key={i} className="poster-skeleton-card"><div className="poster-skeleton-thumb"/><div className="poster-skeleton-line"/><div className="poster-skeleton-line short"/></div>)}</div>:visible.length===0&&!liveLoading?<Empty action={showConditionsBar?<Button onClick={()=>{onQueryChange('');update({mediaKind:'',resolution:'',genre:'',watch:'',status:'',actor:'',maker:'',label:'',series:'',date:'',folder:'',format:'',durationBand:'',recursive:true,page:1,selection:[]});}}>清除全部筛选</Button>:undefined}/>:layout==='list'?<div className={`table-wrap ${liveLoading?'is-loading':''}`}><table><thead><tr><th>{readOnly?'资料':'选择'}</th><th>作品 / 番号</th><th>类型</th><th>文件状态</th><th>来源</th><th>操作</th></tr></thead><tbody>{visible.map((m,idx)=>{const stateMap:Record<string,[string,string]>={online:['在线','green'],offline:['离线',''],missing:['缺失','amber'],changed:['待确认','amber'],recycled:['已回收','amber']};const [stLabel,stTone]=stateMap[m.fileState]??[m.fileState,''];const handleToggle=(shift?:boolean)=>{if(shift&&lastSelectIdx.current>=0&&lastSelectIdx.current<visible.length){const lo=Math.min(lastSelectIdx.current,idx),hi=Math.max(lastSelectIdx.current,idx);update({selection:Array.from(new Set([...selection,...visible.slice(lo,hi+1).map(x=>x.id)]))});}else{lastSelectIdx.current=idx;update({selection:selection.includes(m.id)?selection.filter(id=>id!==m.id):[...selection,m.id]});}};return <tr key={m.id} onContextMenu={e=>{if(readOnly)return;const base=[{label:liveQuery?'播放':'模拟播放',icon:Play,onSelect:()=>actions.play(m)},{label:'查看详情',icon:ArrowUpRight,onSelect:()=>actions.open(m)},{label:m.favorite?'取消收藏':'收藏',icon:Heart,onSelect:()=>actions.favorite(m)},{label:'加入片单',icon:Plus,onSelect:()=>actions.playlist(m)}];const baseLabels=new Set(base.map(it=>it.label));const extra=(cardMoreItems(m)??[]).filter(it=>!baseLabels.has(it.label)).map((it,i)=>({...it,dividerBefore:i===0}));openContextMenu(e,[...base,...extra]);}}><td>{readOnly?<Badge>只读</Badge>:<input type="checkbox" aria-label={`选择 ${privacy&&m.mediaType==='jav'?'隐私作品':m.title}`} checked={selection.includes(m.id)} onClick={e=>{if(e.shiftKey){e.preventDefault();handleToggle(true);}}} onChange={()=>handleToggle(false)}/>}</td><td><div className="table-media-cell"><div className="table-thumb-wrap">{m.poster?<img className={`table-thumb ${privacy&&m.mediaType==='jav'?'private-image':''}`} src={m.landscape||m.poster} alt="" loading="lazy"/>:<div className="table-thumb table-thumb-empty"/>}{m.duration>0&&<span className="table-thumb-dur">{m.duration}分</span>}{m.progress>0&&!m.watched&&<span className="table-thumb-progress" aria-hidden="true"><i style={{width:`${Math.min(100,Math.max(4,Math.round(m.progress)))}%`}}/></span>}</div><div className="table-media-meta"><button className="text-button table-media-title" onClick={()=>actions.open(m)}>{privacy&&m.mediaType==='jav'?'已隐藏作品':m.mediaType==='jav'?`${m.number} · ${m.title}`:m.title}</button><div className="table-media-sub">{m.technical.resolution&&m.technical.resolution!=='未提供'&&<span className="table-spec-tag">{m.technical.resolution.split('×')[0]&&Number(m.technical.resolution.split('×')[0])>=3840?'4K':m.technical.resolution.split('×')[0]&&Number(m.technical.resolution.split('×')[0])>=1920?'FHD':m.technical.resolution}</span>}{m.technical.container&&m.technical.container!=='未提供'&&<span className="table-spec-tag">{m.technical.container.toUpperCase()}</span>}{m.watched?<span>已看完</span>:m.progress>0?<span>已播 {Math.round(m.progress)}%</span>:null}{!(privacy&&m.mediaType==='jav')&&m.cast.length>0&&<span className="table-media-cast">{m.cast.slice(0,3).map(a=>a.name).join(' / ')}</span>}</div></div></div></td><td>{mediaLabels[m.mediaType]}</td><td><Badge tone={stTone}>{stLabel}</Badge></td><td>{m.provider}</td><td><div className="table-row-actions">{!readOnly&&<Button className="table-play-btn" aria-label={`播放 ${m.title}`} onClick={()=>actions.play(m)}><Play size={14} fill="currentColor"/></Button>}<Button className={m.favorite&&!readOnly?'is-fav-active':''} onClick={()=>readOnly?actions.open(m):actions.favorite(m)}>{!readOnly&&<Heart size={13} fill={m.favorite?'currentColor':'none'}/>}{readOnly?'查看资料':m.favorite?'取消收藏':'收藏'}</Button></div></td></tr>;})}</tbody></table></div>:category==='history'?<div className={`history-timeline ${liveLoading?'is-loading':''}`}>{(()=>{const now=new Date(),startToday=new Date(now.getFullYear(),now.getMonth(),now.getDate()).getTime(),startYesterday=startToday-86400000,startWeek=startToday-6*86400000,buckets=new Map<string,{label:string;items:{m:Media;idx:number}[]}>();visible.forEach((m,idx)=>{const ts=m.lastPlayed||0;let key='earlier',label='更早';if(ts>=startToday){key='today';label='今天';}else if(ts>=startYesterday){key='yesterday';label='昨天';}else if(ts>=startWeek){key='week';label='最近 7 天';}else if(ts>0){const d=new Date(ts);key=`${d.getFullYear()}-${d.getMonth()+1}`;label=`${d.getFullYear()} 年 ${d.getMonth()+1} 月`;}const bucket=buckets.get(key)??{label,items:[]};bucket.items.push({m,idx});buckets.set(key,bucket);});return Array.from(buckets.entries()).map(([key,group])=><div key={key} className="history-group"><div className="history-group-head"><span className="history-dot" aria-hidden="true"/><h3>{group.label}</h3><span className="history-group-count">{group.items.length} 部</span></div><div className={`poster-grid ${layout==='compact'?'compact':''} ${cardOrientation==='landscape'||(jav&&art)?'landscape-grid':''}`} style={{'--card-size':`${layout==='compact'?140:size}px`} as React.CSSProperties}>{group.items.map(({m,idx})=><MediaCard key={m.id} media={m} landscape={cardOrientation==='landscape'||(jav&&art)} privacy={privacy} selected={selection.includes(m.id)} selectMode={selectMode} readOnly={readOnly} onSelect={readOnly?undefined:(shift)=>{if(shift&&lastSelectIdx.current>=0&&lastSelectIdx.current<visible.length){const lo=Math.min(lastSelectIdx.current,idx),hi=Math.max(lastSelectIdx.current,idx);update({selection:Array.from(new Set([...selection,...visible.slice(lo,hi+1).map(x=>x.id)]))});}else{lastSelectIdx.current=idx;update({selection:selection.includes(m.id)?selection.filter(id=>id!==m.id):[...selection,m.id]});}}} onOpen={()=>actions.open(m)} onPlay={()=>actions.play(m)} onPlayAt={actions.playAt?sec=>actions.playAt!(m,sec):undefined} onFavorite={()=>actions.favorite(m)} onPlaylist={()=>actions.playlist(m)} moreItems={cardMoreItems(m)} onOpenExternal={onCardOpenExternal?()=>onCardOpenExternal(m):undefined}/>)}</div></div>);})()}</div>:<div ref={posterGridRef} className={`poster-grid ${layout==='compact'?'compact':''} ${layout==='gallery'?'is-gallery':''} ${cardOrientation==='landscape'||layout==='gallery'||(jav&&art)?'landscape-grid':''} ${liveLoading?'is-loading':''}`} style={{'--card-size':`${layout==='compact'?140:layout==='gallery'?Math.max(240,size):size}px`} as React.CSSProperties} onKeyDown={e=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown',' '].includes(e.key))return;const target=e.target as HTMLElement|null;if(!target||['INPUT','TEXTAREA','SELECT'].includes(target.tagName))return;const card=target.closest<HTMLElement>('.media-card');const grid=posterGridRef.current;if(!card||!grid)return;const cards=Array.from(grid.querySelectorAll<HTMLElement>('.media-card'));const idx=cards.indexOf(card);if(idx<0)return;if(e.key===' '){if(target.classList.contains('poster-link')||target.classList.contains('card-title')){e.preventDefault();const item=visible[idx];if(item)actions.play(item);}return;}const cols=Math.max(1,getComputedStyle(grid).gridTemplateColumns.split(/\s+/).filter(Boolean).length);const delta=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:e.key==='ArrowDown'?cols:-cols;const nextIdx=Math.max(0,Math.min(cards.length-1,idx+delta));if(nextIdx!==idx){e.preventDefault();cards[nextIdx]?.querySelector<HTMLButtonElement>('.poster-link')?.focus();}}}>{visible.map((m,idx)=><MediaCard key={m.id} media={m} landscape={cardOrientation==='landscape'||(jav&&art)} privacy={privacy} selected={selection.includes(m.id)} selectMode={selectMode} readOnly={readOnly} onSelect={readOnly?undefined:(shift)=>{if(shift&&lastSelectIdx.current>=0&&lastSelectIdx.current<visible.length){const lo=Math.min(lastSelectIdx.current,idx),hi=Math.max(lastSelectIdx.current,idx);update({selection:Array.from(new Set([...selection,...visible.slice(lo,hi+1).map(x=>x.id)]))});}else{lastSelectIdx.current=idx;update({selection:selection.includes(m.id)?selection.filter(id=>id!==m.id):[...selection,m.id]});}}} onOpen={()=>actions.open(m)} onPlay={()=>actions.play(m)} onPlayAt={actions.playAt?sec=>actions.playAt!(m,sec):undefined} onFavorite={()=>actions.favorite(m)} onPlaylist={()=>actions.playlist(m)} moreItems={cardMoreItems(m)} onOpenExternal={onCardOpenExternal?()=>onCardOpenExternal(m):undefined}/>)}</div>}
  {clearHistoryOpen&&onClearAllHistory&&<Modal title="清空播放历史" onClose={()=>setClearHistoryOpen(false)}><div className="stack"><p>确定要清除所有视频的播放记录与进度吗？此操作不会影响收藏、片单或任何本地视频文件。</p><div className="actions"><Button className="danger" onClick={()=>{setClearHistoryOpen(false);onClearAllHistory();}}>确认清空</Button><Button onClick={()=>setClearHistoryOpen(false)}>取消</Button></div></div></Modal>}
  </div>
  {marqueeRect&&<div className="marquee-box" style={{left:marqueeRect.left,top:marqueeRect.top,width:marqueeRect.width,height:marqueeRect.height}} aria-hidden="true"/>}
  <FloatingPagination
   page={current}
   pages={pages}
   total={totalCount}
   pageSize={pageSize}
   visibleCount={visible.length}
   loading={liveLoading}
   suppressFloat={selectMode}
   label="媒体库分页"
   pageSizeOptions={[24,48,96]}
   onPageChange={goPage}
   onPageSizeChange={n=>{setStoredPageSize(n);update({page:1,selection:[]});window.scrollTo(0,0);}}
  />
 </>}
 </section>;
}
