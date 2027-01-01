import {createRoot} from 'react-dom/client';
import {Fragment,lazy,Suspense,useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {Activity,ArrowUp,Camera,Cloud,FileText,Gauge,Home,Keyboard,LayoutGrid,LibraryBig,Clapperboard,Film,Tv,Sparkles,Heart,History,ListVideo,MessageSquareText,PictureInPicture2,Repeat,ScanLine,FolderCog,Settings as SettingsIcon,Search,EyeOff,Eye,ArrowUpRight,ArrowLeft,Play,Pause,Plus,ChevronLeft,ChevronRight,ChevronDown,SlidersHorizontal,GripVertical,Check,Sun,Moon,PanelLeftClose,PanelLeftOpen,ScanSearch,UsersRound,FolderHeart,CirclePlay,X,Files,RefreshCw,Timer,Trash2,FolderPlus,UserRound,ImagePlus,AlertCircle,Palette,ExternalLink,FileCog,FolderOpen,RotateCcw,RotateCw,Volume2,VolumeX,Bookmark} from 'lucide-react';
import {Badge,Button,Empty,MediaCard,Modal,Notice,SectionTitle,MoreMenu} from './components/ui';
import {ContextMenuHost} from './components/ContextMenu';
import {FloatingPagination} from './components/FloatingPagination';
import {createPreviewCatalog} from './services/PreviewCatalog';
import {useLiveStore} from './services/LiveStore';
import {applyLiveTagRule,clearAllLiveHistory,curateLiveMedia,exportLiveNfo,exportLivePlaylist,fetchLiveActorCostars,fetchLiveCoverCandidates,fetchLiveRelatedMedia,fileOpLive,fireConfiguredWebhook,formatClock,getLiveAiSubtitleStatus,importLiveActorPortraits,importLivePlaylist,listAllLiveBookmarks,parseLiveAiSearch,pullLiveWebDav,pushLiveWebDav,reingestLiveSidecar,retryLiveThumbnail,runLiveAppCommand,runLiveMediaAction,searchLiveSubtitles,setLiveActorPortrait,syncLiveCompanionState,toUploadableCoverDataUrl,updateLiveActor,type LiveActorCostar,type LiveAiSubtitleJob,type LiveGlobalBookmark,type LiveSubtitleSearchHit} from './services/LiveCatalog';
import {bindFormFromMedia,bindFormFromRecord,buildBindCatalogPayload,extractRecordGenres,syncScrapedActorPortraits,syncScrapedCoverToLive,syncScrapedGalleryToLive} from './services/scraperBind';
import {ActorAvatar} from './components/ActorAvatar';
import {LiveBatchRecycleModal,LiveBatchRenameModal,LiveBulkEditModal,LiveRecentRecycleModal,LiveRecycleRecordsModal} from './components/LiveBatchDialogs';
import {LiveActorMergeModal,LiveCatalogHubModal,LiveRandomPickerModal} from './components/LiveFeatureModals';
import {MpvConsolePopover} from './components/MpvConsolePopover';
import {CompanionPopover} from './components/CompanionPopover';
import {ActorCostarGraph} from './components/ActorCostarGraph';
import {UpdateModal,type UpdateModalInfo} from './components/UpdateModal';
import {firstIndexLetter,matchesTextOrPinyin} from './services/pinyin';
import {LiveBindModal} from './components/LiveBindModal';
import {LiveFileActionModal} from './components/LiveFileActionModal';
import {actors} from './data/preview';
import {usePreference} from './hooks/usePreference';
import {usePlaybackPreferences} from './hooks/usePlaybackPreferences';
import {previewEpisodeQueue} from './services/previewPlayback';
import {useHomeRotation} from './hooks/useHomeRotation';
import {HomeHero} from './components/HomeHero';
import {canFeature,selectHomeFeatures} from './services/homeFeatures';
import {useHomeLayout} from './hooks/useHomeLayout';
import {useLiveArtwork} from './hooks/useLiveArtwork';
import {Library,type MediaActions,type SmartFilterPreset} from './pages/Library';
import {Settings} from './pages/Settings';
import type {Actor,Media,PreviewTask} from './types/catalog';
import type {RecordItem} from '../engine/contracts.mjs';
import {recognizeQuery} from '../engine/query.mjs';
import {THEMES,getThemeSpec,isLightTheme} from './theme';
import './styles.css';

const Detail=lazy(()=>import('./pages/Detail').then(m=>({default:m.Detail})));
const Metadata=lazy(()=>import('./pages/Metadata').then(m=>({default:m.Metadata})));
const ScrapeDialog=lazy(()=>import('./pages/Metadata').then(m=>({default:m.ScrapeDialog})));
const Player=lazy(()=>import('./pages/Player').then(m=>({default:m.Player})));
const Playlists=lazy(()=>import('./pages/Playlists').then(m=>({default:m.Playlists})));
const Management=lazy(()=>import('./pages/Management').then(m=>({default:m.Management})));
const Snapshots=lazy(()=>import('./pages/Snapshots').then(m=>({default:m.Snapshots})));
const ScraperWorkspace=lazy(()=>import('./pages/ScraperWorkspace').then(m=>({default:m.ScraperWorkspace})));
const LiveManagementPanel=lazy(()=>import('./components/LiveManagementPanel').then(m=>({default:m.LiveManagementPanel})));
const TvTheaterMode=lazy(()=>import('./components/TvTheaterMode').then(m=>({default:m.TvTheaterMode})));
const BookmarksWallModal=lazy(()=>import('./components/BookmarksWallModal').then(m=>({default:m.BookmarksWallModal})));
const NotesHubModal=lazy(()=>import('./components/NotesHubModal').then(m=>({default:m.NotesHubModal})));
const BatchAiSubtitleModal=lazy(()=>import('./components/BatchAiSubtitleModal').then(m=>({default:m.BatchAiSubtitleModal})));
const BackgroundTaskCenterModal=lazy(()=>import('./components/BackgroundTaskCenterModal').then(m=>({default:m.BackgroundTaskCenterModal})));
const SubtitleSearchModal=lazy(()=>import('./components/SubtitleSearchModal').then(m=>({default:m.SubtitleSearchModal})));
const RemoteStreamsModal=lazy(()=>import('./components/RemoteStreamsModal').then(m=>({default:m.RemoteStreamsModal})));
const AiPlaylistModal=lazy(()=>import('./components/AiPlaylistModal').then(m=>({default:m.AiPlaylistModal})));

const navGroups=[{label:'探索空间',items:[['home','首页',Home],['all','全部媒体',LibraryBig],['jav','JAV 影像库',Clapperboard],['movie','电影',Film],['series','电视剧',Tv],['anime','动漫',Sparkles]]},{label:'我的收藏',items:[['favorites','我的收藏',Heart],['continue','继续观看',CirclePlay],['history','最近播放',History],['playlists','我的片单',FolderHeart]]},{label:'工作空间',items:[['metadata','刮削中心',ScanSearch],['actors','演员',UsersRound],['management','媒体管理',FolderCog],['snapshots','只读快照',Files]]}];
const TOP_LEVEL_PAGES=['home','all','jav','movie','series','anime','favorites','continue','history','playlists','actors','management'];
const LIBRARY_PAGES=['all','jav','movie','series','anime','documentary','other','favorites','continue','history','recent','unmatched'];
type StartPagePref='home'|'last'|'all'|'jav'|'history';
type Route={page:string;id?:string};
function SearchRowArt({media:rawMedia,privateImage}:{media:Media;privateImage:boolean}){
 const media=useLiveArtwork(rawMedia);
 const src=media.poster||media.backdrop;
 return src?<img src={src} alt="" className={privateImage?'private-image':''}/>:<span className="row-art"/>;
}
function App(){
 const liveMode=Boolean(window.cinemaReadOnly);
 const playbackPreferences=usePlaybackPreferences(),[episodeId,setEpisodeId]=useState(''),[autoStart,setAutoStart]=useState(false);
 const live=useLiveStore(liveMode,playbackPreferences.autoNext,playbackPreferences.resume);
 const [theme,setTheme]=usePreference<string>('theme','dark'),[privacy,setPrivacy]=usePreference<boolean>('privacy',false),[reduced,setReduced]=usePreference<boolean>('reduced-motion',false),[collapsed,setCollapsed]=usePreference<boolean>('collapsed',false),[collapsedGroupsRaw,setCollapsedGroupsRaw]=usePreference<string>('nav-collapsed-groups',''),[cardOrientation,setCardOrientation]=usePreference<'portrait'|'landscape'>(liveMode?'live-card-orientation':'card-orientation',liveMode?'landscape':'portrait'),[defaultStartPage,setDefaultStartPage]=usePreference<StartPagePref>('default-start-page','home'),[count,setCount]=useState(100);
 const catalog=useMemo(()=>createPreviewCatalog(liveMode?100:count),[count,liveMode]);
 const [revision,setRevision]=useState(0),[route,setRoute]=useState<Route>(()=>{if(!liveMode)return {page:'home'};if(defaultStartPage==='last'){try{const saved=localStorage.getItem('cinema-os-v2:last-visited-page')||'';if(TOP_LEVEL_PAGES.includes(saved))return {page:saved};}catch{}return {page:'home'};}return {page:TOP_LEVEL_PAGES.includes(defaultStartPage)?defaultStartPage:'home'};}),[libraryQueries,setLibraryQueries]=useState<Record<string,string>>({}),[toast,setToast]=useState(''),[search,setSearch]=useState(false),[searchQ,setSearchQ]=useState(''),[searchIdx,setSearchIdx]=useState(0),[scrape,setScrape]=useState<Media|null>(null),[edit,setEdit]=useState<Media|null>(null),[editTitle,setEditTitle]=useState(''),[editOverview,setEditOverview]=useState(''),[editExtra,setEditExtra]=useState<Record<string,string>>({}),[actor,setActor]=useState<Actor|null>(null),[actorType,setActorType]=useState('all'),[alias,setAlias]=useState(''),[aliasMap,setAliasMap]=useState<Record<string,string>>({}),[tasks,setTasks]=useState<PreviewTask[]>([]),[previewPlaylists,setPreviewPlaylists]=useState([{id:'list-1',name:'周末的放映室',ids:['preview-0','preview-4','preview-8']}]),[playlistTargets,setPlaylistTargets]=useState<{id:string;mediaId?:number}[]>([]),[listId,setListId]=useState('list-1'),[customize,setCustomize]=useState(false),[homeReady,setHomeReady]=useState(false),[bulkEdit,setBulkEdit]=useState<string[]>([]),[bulkTag,setBulkTag]=useState(''),[actorQuery,setActorQuery]=useState(''),[actorLetter,setActorLetter]=useState('');
 const [newLiveList,setNewLiveList]=useState(''),[bindTarget,setBindTarget]=useState<Media|null>(null),[bindRecord,setBindRecord]=useState<RecordItem|null>(null),[bindForm,setBindForm]=useState({media_type:'other',number:'',localized_title:'',maker:'',label:'',studio:'',director:'',release_date:'',year:'',overview:''}),[bindCoverAsset,setBindCoverAsset]=useState<{recordId:string;assetId:string}|null>(null),[applyBindCover,setApplyBindCover]=useState(true),[bindSearch,setBindSearch]=useState(''),[bindCandidates,setBindCandidates]=useState<Media[]>([]),[bindAutoMatched,setBindAutoMatched]=useState(false),[fileTarget,setFileTarget]=useState<Media|null>(null),[recycledNotice,setRecycledNotice]=useState<{id:string;title:string}[]>([]),[recentRecycleOpen,setRecentRecycleOpen]=useState(false),[recycleRecordsOpen,setRecycleRecordsOpen]=useState(false),[bulkMode,setBulkMode]=useState<'add'|'remove'>('add'),[bulkRecycleIds,setBulkRecycleIds]=useState<number[]>([]),[bulkRenameMedia,setBulkRenameMedia]=useState<Media[]>([]),[renamedUndoBatch,setRenamedUndoBatch]=useState<{id:number;oldStem:string;newStem:string}[]>([]),[liveSearchItems,setLiveSearchItems]=useState<Media[]>([]),[liveActorItems,setLiveActorItems]=useState<Media[]>([]),[liveRelatedItems,setLiveRelatedItems]=useState<Media[]>([]),[liveSeriesEpisodes,setLiveSeriesEpisodes]=useState<Media[]>([]),[detailItem,setDetailItem]=useState<Media|null>(null),[scrapeRequest,setScrapeRequest]=useState<{query:string;mediaType:Media['mediaType'];key:number}|null>(null),[scrapeBatchRequest,setScrapeBatchRequest]=useState<{queries:string[];mediaType:'movie'|'series'|'anime'|'documentary'|'jav';provider?:string;key:number}|null>(null),[scrapeTargetMedia,setScrapeTargetMedia]=useState<Media|null>(null),[lastScrapedMedia,setLastScrapedMedia]=useState<Media|null>(null),[scrapeBatchTargets,setScrapeBatchTargets]=useState<Record<string,Media>>({});
 const [lastLibrary,setLastLibrary]=useState(()=>LIBRARY_PAGES.includes(route.page)?route.page:'all'),[actorSort,setActorSort]=usePreference<'count'|'unwatched'|'recent'|'name'|'no-portrait'>('actor-sort','count'),[actorPage,setActorPage]=useState(1),[actorWorksFilter,setActorWorksFilter]=useState<'all'|'unwatched'|'4k'|'favorite'>('all'),[actorWorksSort,setActorWorksSort]=usePreference<'added'|'name'|'duration'|'rating'>('actor-works-sort','added'),[liveActorCostars,setLiveActorCostars]=useState<LiveActorCostar[]>([]),[editingActorBio,setEditingActorBio]=useState(false),[actorBioDraft,setActorBioDraft]=useState(''),[syncingPortraits,setSyncingPortraits]=useState(false),[actorPortraitSource,setActorPortraitSource]=useState<'auto'|'gfriends'|'avbase'|'javbus'|'tmdb'>('auto'),[liveRelatedLabel,setLiveRelatedLabel]=useState(''),[visitedPages,setVisitedPages]=useState<Record<string,boolean>>({}),[themeMenuOpen,setThemeMenuOpen]=useState(false),[shortcutsOpen,setShortcutsOpen]=useState(false),[updateModal,setUpdateModal]=useState<UpdateModalInfo|null>(null);
 const [autoScanOnStart,setAutoScanOnStart]=usePreference<boolean>('auto-scan-on-start',false);
 const [autoCheckUpdates,setAutoCheckUpdates]=usePreference<boolean>('auto-check-updates',false);
 const [silentUpdateInfo,setSilentUpdateInfo]=useState<UpdateModalInfo|null>(null);
 const [portraitBatch,setPortraitBatch]=useState<{done:number;total:number;synced:number;skipped:number;currentName:string;providers:Record<string,number>}|null>(null);
 const portraitCancelRef=useRef(false);
 const [aiCurateBatch,setAiCurateBatch]=useState<{label:string;done:number;total:number;ok:number;skipped:number;failed:number}|null>(null);
 const aiCurateCancelRef=useRef(false);
 const [aiSearchBusy,setAiSearchBusy]=useState(false);
 const [tvModeOpen,setTvModeOpen]=useState(false);
 const [taskCenterOpen,setTaskCenterOpen]=useState(false);
 const [subSearchOpen,setSubSearchOpen]=useState(false);
 const [batchAiSubTargets,setBatchAiSubTargets]=useState<{ids:number[];titles:Record<number,string>}|null>(null);
 const [remoteStreamsOpen,setRemoteStreamsOpen]=useState(false);
 const [aiPlaylistOpen,setAiPlaylistOpen]=useState(false);
 const [toolboxOpen,setToolboxOpen]=useState(false);
 const toolboxRef=useRef<HTMLDivElement>(null);
 const [actorTimelineMode,setActorTimelineMode]=useState(false);
 const [actorCostarGraphOpen,setActorCostarGraphOpen]=useState(true);
 const [actorCostarFilter,setActorCostarFilter]=useState('');
 const [sleepTimer,setSleepTimer]=useState<{mode:'off'|'15'|'30'|'60'|'eof';endAt:number}>({mode:'off',endAt:0});
 const [sleepRemainMin,setSleepRemainMin]=useState(0);
 const [mpvConsoleOpen,setMpvConsoleOpen]=useState(false);
 const [showBackTop,setShowBackTop]=useState(false);
 useEffect(()=>{
  const onScroll=()=>setShowBackTop(window.scrollY>480);
  window.addEventListener('scroll',onScroll,{passive:true});
  return ()=>window.removeEventListener('scroll',onScroll);
 },[]);
 const prevMinimizedRef=useRef(false);
 useEffect(()=>{
  const isMin=Boolean(live.playback?.minimized);
  const wasMin=prevMinimizedRef.current;
  prevMinimizedRef.current=isMin;
  if(!wasMin&&isMin&&live.playback?.session&&!live.playback.pip){
   try{
    if(localStorage.getItem('cinema-os-v2:auto-pip-on-minimize')!=='0'){
     void live.controlPlay('toggle-pip').catch(()=>{});
    }
   }catch{}
  }
 },[live.playback?.minimized,live.playback?.pip,live.playback?.session,live.controlPlay]);
 const [dockHover,setDockHover]=useState<{sec:number;pct:number;src:string}|null>(null);
 const dockPreviewCacheRef=useRef<Map<string,string>>(new Map());
 const dockPreviewTimerRef=useRef<number>(0);
 const dockPreviewAbortRef=useRef<AbortController|null>(null);
 const lastAutoRuleScanRef=useRef('');
 const [actorYearFilter,setActorYearFilter]=useState<number|null>(null);
 const [bookmarksOpen,setBookmarksOpen]=useState(false);
 const [notesHubOpen,setNotesHubOpen]=useState(false);
 const [mergeActorOpen,setMergeActorOpen]=useState(false);
 const [catalogHubOpen,setCatalogHubOpen]=useState(false);
 const [randomPickerOpen,setRandomPickerOpen]=useState(false);
 const [queueDrawerOpen,setQueueDrawerOpen]=useState(false);
 const [recentSearchesRaw,setRecentSearchesRaw]=usePreference<string>('recent-searches','');
 const recentSearches=useMemo(()=>recentSearchesRaw?recentSearchesRaw.split('\n').filter(Boolean):[],[recentSearchesRaw]);
 const prevScanStatus=useRef<string>('');
 useEffect(()=>{
  const st=live.scan?.status??'';
  const prev=prevScanStatus.current;
  prevScanStatus.current=st;
  if(liveMode&&['discovering','scanning','running'].includes(prev)&&st==='completed'&&live.scan){
   const wasAuto=autoScanActive.current;
   autoScanActive.current=false;
   const added=live.scan.added||0,updated=live.scan.updated||0,errors=live.scan.errors||0;
   if(wasAuto){
    if(added>0||updated>0||errors>0)notify(`启动增量扫描完成：${added>0?`新发现 ${added} 部影片`:''}${added>0&&updated>0?'，':''}${updated>0?`更新 ${updated} 项`:''}${errors?`（${errors} 项异常）`:''}。`);
   }else{
    notify(`扫描完成：共检查 ${live.scan.scanned} 项，新增 ${added} 部，更新 ${updated} 项${errors?`（${errors} 项异常）`:''}。`);
   }
  }
 },[liveMode,live.scan?.status,live.scan?.scanned,live.scan?.added,live.scan?.updated,live.scan?.errors]);
 const didAutoScan=useRef(false);
 const autoScanActive=useRef(false);
 useEffect(()=>{
  if(!liveMode||!autoScanOnStart||!live.ready||!live.roots.length||didAutoScan.current)return;
  didAutoScan.current=true;
  autoScanActive.current=true;
  void live.startScan().catch(()=>{autoScanActive.current=false;});
 },[liveMode,autoScanOnStart,live.ready,live.roots.length,live.startScan]);
 const didSilentUpdateCheck=useRef(false);
 useEffect(()=>{
  if(!liveMode||!autoCheckUpdates||!live.ready||didSilentUpdateCheck.current)return;
  didSilentUpdateCheck.current=true;
  const timer=window.setTimeout(()=>{
   void live.checkUpdates().then(res=>{
    if(res&&res.status==='available'&&typeof res.version==='string'){
     const downloads=Array.isArray(res.downloads)?res.downloads.flatMap(d=>{if(!d||typeof d!=='object'||Array.isArray(d))return [];const o=d as Record<string,unknown>;return typeof o.filename==='string'?[{format:typeof o.format==='string'?o.format:'',filename:o.filename,bytes:typeof o.bytes==='number'?o.bytes:0,...(typeof o.sha256==='string'?{sha256:o.sha256}:{})}]:[];}):[];
     const rawNotes=typeof res.notes==='string'?res.notes.replace(/<!--[\s\S]*?-->/g,'').trim():'';
     setSilentUpdateInfo({status:'available',version:res.version,tag:typeof res.tag==='string'?res.tag:`v${res.version}`,publishedAt:typeof res.published_at==='string'?res.published_at:'',notes:rawNotes,downloads});
    }
   }).catch(()=>{});
  },3000);
  return ()=>window.clearTimeout(timer);
 },[liveMode,autoCheckUpdates,live.ready,live.checkUpdates]);
 const themeMenuRef=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(!themeMenuOpen)return;const onDown=(e:MouseEvent)=>{if(themeMenuRef.current&&!themeMenuRef.current.contains(e.target as Node))setThemeMenuOpen(false);};const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')setThemeMenuOpen(false);};document.addEventListener('mousedown',onDown);window.addEventListener('keydown',onKey);return()=>{document.removeEventListener('mousedown',onDown);window.removeEventListener('keydown',onKey);};},[themeMenuOpen]);
 useEffect(()=>{if(!toolboxOpen)return;const onDown=(e:MouseEvent)=>{if(toolboxRef.current&&!toolboxRef.current.contains(e.target as Node))setToolboxOpen(false);};const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')setToolboxOpen(false);};document.addEventListener('mousedown',onDown);window.addEventListener('keydown',onKey);return()=>{document.removeEventListener('mousedown',onDown);window.removeEventListener('keydown',onKey);};},[toolboxOpen]);
 useEffect(()=>{setVisitedPages(prev=>prev[route.page]?prev:{...prev,[route.page]:true});if(liveMode&&TOP_LEVEL_PAGES.includes(route.page)){try{localStorage.setItem('cinema-os-v2:last-visited-page',route.page);}catch{}}},[liveMode,route.page]);
 useEffect(()=>{setActorPage(1);},[actorType,actorSort,actorQuery,actorLetter]);
 const [pinnedFeature,setPinnedFeature]=usePreference<string>('home-feature','');
 const [homeExcludeJav,setHomeExcludeJav]=usePreference<boolean>('home-exclude-jav',false);
 const effectiveExcludeJav=homeExcludeJav||privacy;
 const [homeFeatureExtra,setHomeFeatureExtra]=useState<Media[]>([]);
 const [homeRotation,setHomeRotation]=useHomeRotation();
 const [featureId,setFeatureId]=useState(''),[featureDay]=useState(()=>{const now=new Date();return [now.getFullYear(),now.getMonth()+1,now.getDate()].join('-');});
 const featurePool=useMemo(()=>{
  if(!liveMode)return catalog.list();
  if(!homeFeatureExtra.length)return live.items;
  const seen=new Set(live.items.map(m=>m.id));
  return [...live.items,...homeFeatureExtra.filter(m=>!seen.has(m.id))];
 },[liveMode,live.items,homeFeatureExtra,catalog]);
 useEffect(()=>{
  if(!liveMode||!live.ready){setHomeFeatureExtra([]);return;}
  if(selectHomeFeatures(live.items,featureDay,pinnedFeature,effectiveExcludeJav).length>=5){setHomeFeatureExtra([]);return;}
  const controller=new AbortController();
  void (async()=>{
   const queries=effectiveExcludeJav?([{media_type:'movie' as const,page:1,page_size:24,sort:'added'},{media_type:'series' as const,page:1,page_size:24,sort:'added'},{media_type:'other' as const,page:1,page_size:24,sort:'added'}]):([{page:2,page_size:48,sort:'added'}]);
   const batches=await Promise.all(queries.map(q=>live.queryMedia(q,controller.signal).then(r=>r.items).catch(()=>[] as Media[])));
   if(!controller.signal.aborted)setHomeFeatureExtra(batches.flat());
  })();
  return ()=>controller.abort();
 },[liveMode,live.ready,live.items,live.queryMedia,featureDay,pinnedFeature,effectiveExcludeJav]);
 const featureIds=useMemo(()=>selectHomeFeatures(featurePool,featureDay,pinnedFeature,effectiveExcludeJav).map(media=>media.id),[featurePool,featureDay,pinnedFeature,effectiveExcludeJav]);
 const {layout:homeLayout,setLayout:setHomeLayout,resetLayout}=useHomeLayout();
 const modules=homeLayout.order,hiddenModules=homeLayout.hidden,query=libraryQueries[lastLibrary]??'';
 const setQuery=(value:string)=>setLibraryQueries(previous=>({...previous,[lastLibrary]:value}));
 const routeHistory=useRef<{route:Route;scroll:number;library:string}[]>([]),routeForward=useRef<{route:Route;scroll:number;library:string}[]>([]),detailListRef=useRef<string[]>([]),lastSideNavAt=useRef(0),scrolls=useRef(new Map<string,number>()),searchInput=useRef<HTMLInputElement>(null),librarySearch=useRef<HTMLInputElement>(null),actorSearch=useRef<HTMLInputElement>(null);
 const previewItems=useMemo(()=>[...catalog.list()], [catalog,revision]);
 const items=liveMode?live.items:previewItems;
 const playlists=liveMode?live.playlists:previewPlaylists;
 const setPlaylists=setPreviewPlaylists;
 const refresh=()=>{if(liveMode)live.reload();else setRevision(r=>r+1);};
 const notify=useCallback((s:string)=>setToast(s),[]);
 useEffect(()=>{if(!toast)return;const timer=setTimeout(()=>setToast(''),4500);return()=>clearTimeout(timer);},[toast]);
 useEffect(()=>{const mode=isLightTheme(theme)?'light':'dark';document.documentElement.dataset.theme=theme;document.documentElement.dataset.colorScheme=mode;document.documentElement.dataset.reduced=String(reduced);void window.cinemaReadOnly?.setTheme?.(mode);},[theme,reduced]);
 useEffect(()=>{const focusSearch=()=>{if(librarySearch.current)librarySearch.current.focus();else if(actorSearch.current)actorSearch.current.focus();else {const scoped=Array.from(document.querySelectorAll<HTMLInputElement>('main input[aria-label="任务搜索"],main input[aria-label="文件搜索"],main input[aria-label="快照搜索"],main input[aria-label="独立目录搜索"]')).find(input=>input.checkVisibility());if(scoped)scoped.focus();else setSearch(true);}};const key=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();setSearch(v=>!v);return;}if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&!e.altKey&&e.key.toLowerCase()==='b'){e.preventDefault();setCollapsed(!collapsed);return;}if(e.altKey&&e.key==='ArrowLeft'&&route.page==='actors'&&actor){e.preventDefault();setActor(null);return;}if(e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!e.altKey){const target=e.target as HTMLElement|null;if(target&&(target.tagName==='INPUT'||target.tagName==='TEXTAREA'||target.tagName==='SELECT'||target.isContentEditable))return;e.preventDefault();focusSearch();return;}if(e.key==='?'&&!e.ctrlKey&&!e.metaKey&&!e.altKey){const target=e.target as HTMLElement|null;if(target&&(target.tagName==='INPUT'||target.tagName==='TEXTAREA'||target.tagName==='SELECT'||target.isContentEditable))return;e.preventDefault();setShortcutsOpen(v=>!v);}};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[route.page,actor,collapsed]);
 useEffect(()=>{setHomeReady(true);},[]);
 const go=(page:string,id?:string)=>{if(page===route.page&&id===route.id)return;scrolls.current.set(`${route.page}:${route.id||''}`,window.scrollY);routeHistory.current.push({route,scroll:window.scrollY,library:lastLibrary});routeForward.current=[];setRoute({page,id});if(['all','jav','movie','series','anime','documentary','other','favorites','continue','history','recent','unmatched'].includes(page)){setLastLibrary(page);}requestAnimationFrame(()=>window.scrollTo(0,scrolls.current.get(`${page}:${id||''}`)||0));};
 const back=()=>{const prior=routeHistory.current.pop();if(prior)routeForward.current.push({route,scroll:window.scrollY,library:lastLibrary});setRoute(prior?.route||{page:'home'});if(prior)setLastLibrary(prior.library);requestAnimationFrame(()=>requestAnimationFrame(()=>{window.scrollTo(0,prior?.scroll||0);const opener=route.id?document.querySelector<HTMLButtonElement>(`[data-media-id="${CSS.escape(route.id)}"] .card-title`):null;if(opener?.checkVisibility())opener.focus({preventScroll:true});}));};
 const forward=()=>{const next=routeForward.current.pop();if(!next)return;routeHistory.current.push({route,scroll:window.scrollY,library:lastLibrary});setRoute(next.route);setLastLibrary(next.library);requestAnimationFrame(()=>window.scrollTo(0,next.scroll||0));};
 const handleSideNavRef=useRef<(dir:'back'|'forward')=>void>(()=>{});
 handleSideNavRef.current=(dir:'back'|'forward')=>{
  const now=Date.now();
  if(now-lastSideNavAt.current<120)return;
  lastSideNavAt.current=now;
  if(document.querySelector('.gallery-lightbox-stage'))return;
  if(dir==='back'){
   if(search){setSearch(false);return;}
   if(shortcutsOpen){setShortcutsOpen(false);return;}
   if(updateModal){setUpdateModal(null);return;}
   if(queueDrawerOpen){setQueueDrawerOpen(false);return;}
   if(bookmarksOpen){setBookmarksOpen(false);return;}
   if(catalogHubOpen){setCatalogHubOpen(false);return;}
   if(customize){setCustomize(false);return;}
   if(randomPickerOpen){setRandomPickerOpen(false);return;}
   if(recentRecycleOpen){setRecentRecycleOpen(false);return;}
   if(recycleRecordsOpen){setRecycleRecordsOpen(false);return;}
   if(mergeActorOpen){setMergeActorOpen(false);return;}
   if(route.page==='actors'&&actor){setActor(null);return;}
   if(routeHistory.current.length>0)back();
   return;
  }
  if(routeForward.current.length>0)forward();
 };
 const detailIdx=route.page==='detail'&&route.id?detailListRef.current.indexOf(route.id):-1;
 const prevDetailId=detailIdx>0?detailListRef.current[detailIdx-1]:'';
 const nextDetailId=detailIdx>=0&&detailIdx<detailListRef.current.length-1?detailListRef.current[detailIdx+1]:'';
 const stepDetail=(targetId:string)=>{if(!targetId)return;setRoute({page:'detail',id:targetId});window.scrollTo(0,0);};
 useEffect(()=>{
  if(route.page!=='detail')return;
  const onBracket=(e:KeyboardEvent)=>{
   if(e.ctrlKey||e.metaKey||e.altKey)return;
   const target=e.target as HTMLElement|null;
   if(target&&(target.tagName==='INPUT'||target.tagName==='TEXTAREA'||target.tagName==='SELECT'||target.isContentEditable))return;
   if(e.key==='['&&prevDetailId){e.preventDefault();stepDetail(prevDetailId);}
   else if(e.key===']'&&nextDetailId){e.preventDefault();stepDetail(nextDetailId);}
  };
  window.addEventListener('keydown',onBracket);
  return ()=>window.removeEventListener('keydown',onBracket);
 },[route.page,prevDetailId,nextDetailId]);
 useEffect(()=>{
  if(!liveMode||route.page!=='detail')return;
  const targets=[nextDetailId,prevDetailId].filter(id=>id.startsWith('live:media:')).map(id=>Number(id.slice('live:media:'.length))).filter(n=>Number.isSafeInteger(n)&&n>0);
  if(!targets.length)return;
  const ctrl=new AbortController();
  const timer=window.setTimeout(()=>{
   targets.forEach(mid=>{void live.loadDetail(mid,ctrl.signal).catch(()=>{});});
  },260);
  return ()=>{window.clearTimeout(timer);ctrl.abort();};
 },[liveMode,route.page,prevDetailId,nextDetailId]);
 useEffect(()=>{
  const unsub=window.cinemaReadOnly?.onNav?.(dir=>handleSideNavRef.current(dir));
  const onMouseUp=(e:MouseEvent)=>{
   if(e.button===3){e.preventDefault();handleSideNavRef.current('back');}
   else if(e.button===4){e.preventDefault();handleSideNavRef.current('forward');}
  };
  const onKeyNav=(e:KeyboardEvent)=>{
   if(e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey){
    if(e.key==='ArrowLeft'){e.preventDefault();handleSideNavRef.current('back');}
    else if(e.key==='ArrowRight'){e.preventDefault();handleSideNavRef.current('forward');}
   }
  };
  window.addEventListener('mouseup',onMouseUp);
  window.addEventListener('keydown',onKeyNav);
  return ()=>{unsub?.();window.removeEventListener('mouseup',onMouseUp);window.removeEventListener('keydown',onKeyNav);};
 },[]);
 const media=route.id?(liveMode?((detailItem?.id===route.id?detailItem:undefined)??live.items.find(item=>item.id===route.id)):catalog.detail(route.id)):undefined;
 const detailMediaId=liveMode&&route.page==='detail'&&route.id?.startsWith('live:media:')?Number(route.id.slice('live:media:'.length)):media?.nativeData?.mediaId;
 useEffect(()=>{
  if(!liveMode||route.page!=='detail'||!detailMediaId||!Number.isSafeInteger(detailMediaId))return;
  window.scrollTo({top:0,behavior:reduced?'auto':'smooth'});
  const controller=new AbortController();
  void live.loadDetail(detailMediaId,controller.signal).then(loaded=>setDetailItem(loaded)).catch(()=>{});
  return ()=>controller.abort();
 },[liveMode,route.page,detailMediaId,live.revision]);
 const actions:MediaActions={open:m=>{const domIds=Array.from(document.querySelectorAll<HTMLElement>('main .media-card[data-media-id]')).filter(el=>el.checkVisibility()).map(el=>el.dataset.mediaId||'').filter(Boolean);const uniqueDom=Array.from(new Set(domIds));if(uniqueDom.includes(m.id))detailListRef.current=uniqueDom;else if(!detailListRef.current.includes(m.id))detailListRef.current=items.map(x=>x.id);if(liveMode){live.cacheItem(m);setDetailItem(m);}go('detail',m.id);},playEpisode:(m,id)=>{setAutoStart(false);setEpisodeId(id);if(liveMode)void live.startPlay(m);else go('player',m.id);},play:m=>{if(liveMode){void live.startPlay(m);return;}setAutoStart(false);setEpisodeId('');if(m.fileState!=='online'){notify('此合成文件离线或身份状态不可播放。');return;}m.lastPlayed=Date.now();refresh();go('player',m.id);},playAt:liveMode?(m,sec)=>{void live.startPlay(m,sec);}:undefined,favorite:m=>{if(liveMode){if(detailItem?.id===m.id)setDetailItem(prev=>prev?{...prev,favorite:!prev.favorite}:prev);void live.toggleFavorite(m).then(u=>{if(u&&detailItem?.id===u.id)setDetailItem(prev=>prev?{...prev,favorite:u.favorite}:prev);}).catch(err=>{if(detailItem?.id===m.id)setDetailItem(prev=>prev?{...prev,favorite:m.favorite}:prev);notify(err instanceof Error?err.message:'操作失败');});return;}m.favorite=!m.favorite;refresh();},playlist:m=>setPlaylistTargets([{id:m.id,mediaId:m.nativeData?.mediaId}])};
 const openExternal=useCallback((m:Media)=>{const id=m.nativeData?.mediaId;if(!id)return;void runLiveMediaAction(id,'open').catch(err=>notify(err instanceof Error?err.message:'无法使用系统默认应用打开'));},[notify]);
 const revealFile=useCallback((m:Media)=>{const id=m.nativeData?.mediaId;if(!id)return;void runLiveMediaAction(id,'reveal').catch(err=>notify(err instanceof Error?err.message:'无法在资源管理器中定位文件'));},[notify]);
 const openFileAction=useCallback((m:Media)=>{if(m.nativeData?.mediaId)setFileTarget(m);},[]);
 const openLiveScrape=useCallback((m:Media)=>{const raw=m.mediaType==='jav'&&m.number?m.number:m.title;const javRec=recognizeQuery(raw,'jav');const isJav=m.mediaType==='jav'||javRec.kind==='jav-number'||javRec.kind==='fc2';setScrapeTargetMedia(m);setScrapeRequest({query:isJav&&javRec.kind!=='keyword'&&javRec.kind!=='invalid'?javRec.query:raw,mediaType:isJav?'jav':m.mediaType==='series'||m.mediaType==='anime'?m.mediaType:'movie',key:Date.now()});go('metadata');},[go]);
 const homeCardMore=(m:Media)=>liveMode?[
  {label:'播放',icon:Play,onSelect:()=>actions.play(m)},
  {label:m.favorite?'取消收藏':'收藏',icon:Heart,onSelect:()=>actions.favorite(m)},
  {label:m.watched?'标为未看':'标为已看',icon:Eye,onSelect:()=>void live.toggleWatched(m).catch(err=>notify(err instanceof Error?err.message:'操作失败'))},
  ...(m.progress>0&&!m.watched&&m.nativeData?.mediaId?[{label:'移出继续观看',icon:History,onSelect:()=>{const id=m.nativeData?.mediaId;if(!id)return;void live.clearHistory(id).then(()=>notify('已移出继续观看。')).catch(err=>notify(err instanceof Error?err.message:'操作失败'));}}]:[]),
  {label:'加入片单',icon:Plus,onSelect:()=>actions.playlist(m)},
  {label:'去刮削中心',icon:RefreshCw,onSelect:()=>openLiveScrape(m)},
  {label:'在资源管理器中显示',icon:FolderOpen,onSelect:()=>revealFile(m)},
  {label:'用系统播放器打开',icon:ExternalLink,onSelect:()=>openExternal(m)},
  {label:'整理文件（重命名/回收）',icon:FileCog,onSelect:()=>openFileAction(m)},
 ]:undefined;
 const cards=(mediaItems:readonly Media[],landscape=false)=><div className={landscape||cardOrientation==='landscape'?'landscape-row':'poster-row'}>{mediaItems.map(m=><MediaCard key={m.id} media={m} privacy={privacy} landscape={landscape||cardOrientation==='landscape'} onOpen={()=>actions.open(m)} onPlay={()=>actions.play(m)} onPlayAt={actions.playAt?sec=>actions.playAt!(m,sec):undefined} onFavorite={()=>actions.favorite(m)} onPlaylist={()=>actions.playlist(m)} moreItems={homeCardMore(m)} onOpenExternal={liveMode?()=>openExternal(m):undefined}/>)}</div>;
 useEffect(()=>{
  if(!liveMode||!bindTarget)return;
  const controller=new AbortController();
  void live.queryMedia({q:bindSearch.trim(),page:1,page_size:20,sort:'added'},controller.signal).then(res=>setBindCandidates(res.items)).catch(()=>{});
  return ()=>controller.abort();
 },[liveMode,Boolean(bindTarget),bindSearch]);
 useEffect(()=>{
  if(!liveMode||!search)return;
  const controller=new AbortController();
  void live.queryMedia({q:searchQ.trim(),page:1,page_size:12,sort:'added'},controller.signal).then(res=>setLiveSearchItems(res.items)).catch(()=>{});
  return ()=>controller.abort();
 },[liveMode,search,searchQ,live.revision]);
 useEffect(()=>{
  if(sleepTimer.mode==='off')return;
  if(sleepTimer.mode==='eof'){
   if(!live.playback?.session){setSleepTimer({mode:'off',endAt:0});return;}
   const dur=live.playback.duration??0,pos=live.playback.timePos??0;
   if(live.playback.phase==='ended'||(dur>10&&pos>=dur-1.5)){
    setSleepTimer({mode:'off',endAt:0});
    void live.closePlay().catch(()=>{});
    notify('睡眠定时（播完本片）已触发，已保存进度并关闭播放窗口。');
   }
   return;
  }
  const tick=()=>{
   const left=Math.max(0,sleepTimer.endAt-Date.now());
   setSleepRemainMin(Math.ceil(left/60000));
   if(left<=0){
    setSleepTimer({mode:'off',endAt:0});
    if(live.playback?.session){
     void live.closePlay().catch(()=>{});
     notify('睡眠定时已到，已保存播放进度并关闭 MPV 窗口。');
    }
   }
  };
  tick();
  const id=window.setInterval(tick,5000);
  return ()=>window.clearInterval(id);
 },[sleepTimer,live.playback?.session]);
 useEffect(()=>{
  if(!liveMode||!window.cinemaReadOnly?.onBossHide)return;
  return window.cinemaReadOnly.onBossHide(()=>setPrivacy(true));
 },[liveMode,setPrivacy]);
 useEffect(()=>{
  if(!liveMode||!window.cinemaReadOnly?.onTvRemote)return;
  return window.cinemaReadOnly.onTvRemote(action=>{
   if(action==='enter'){setTvModeOpen(true);notify('手机伴侣已开启客厅大屏模式');return;}
   if(action==='exit'){setTvModeOpen(false);void window.cinemaReadOnly?.appCommand?.('exit-fullscreen').catch(()=>{});return;}
   if(action==='fullscreen'){void window.cinemaReadOnly?.appCommand?.('toggle-fullscreen').catch(()=>{});return;}
   setTvModeOpen(true);
   window.dispatchEvent(new CustomEvent('avhub:tv-remote-action',{detail:action}));
   if(action.startsWith('search:'))window.setTimeout(()=>window.dispatchEvent(new CustomEvent('avhub:tv-remote-action',{detail:action})),160);
  });
 },[liveMode]);
 useEffect(()=>{
  if(!liveMode)return;
  syncLiveCompanionState({
   queue:live.activeQueue.map(e=>({id:e.media.nativeData?.mediaId??0,title:e.label?`${e.media.title} (${e.label})`:e.media.title,duration:(e.media.duration||0)*60})).filter(it=>it.id>0),
   queueIndex:live.playback?.queueIndex??-1,
   sleep:{mode:sleepTimer.mode==='off'||sleepTimer.mode==='eof'?sleepTimer.mode:'minutes',endAt:sleepTimer.endAt},
  });
 },[liveMode,live.activeQueue,live.playback?.queueIndex,sleepTimer]);
 useEffect(()=>{
  if(!liveMode||!window.cinemaReadOnly?.onCompanionAction)return;
  return window.cinemaReadOnly.onCompanionAction(raw=>{
   if(!raw||typeof raw!=='object'||Array.isArray(raw))return;
   const act=raw as {type?:unknown;mode?:unknown;minutes?:unknown;mediaId?:unknown;index?:unknown};
   if(act.type==='sleep'){
    if(act.mode==='eof'){setSleepTimer({mode:'eof',endAt:0});notify('手机伴侣已开启睡眠定时：播完本片自动停止。');}
    else if(act.mode==='minutes'){const mins=typeof act.minutes==='number'&&act.minutes>0?act.minutes:30;const modeKey=mins<=15?'15':mins>=60?'60':'30';setSleepTimer({mode:modeKey,endAt:Date.now()+mins*60000});notify(`手机伴侣已开启睡眠定时：${mins} 分钟后停止。`);}
    else{setSleepTimer({mode:'off',endAt:0});notify('手机伴侣已关闭睡眠定时。');}
    return;
   }
   if(act.type==='queue-clear'){live.clearPlayQueue();notify('手机伴侣已清空待播队列。');return;}
   if(act.type==='queue-remove'&&typeof act.index==='number'){live.removeFromPlayQueue(act.index);return;}
   if(act.type==='queue-jump'&&typeof act.index==='number'){void live.jumpPlayQueue(act.index);return;}
   if(act.type==='queue-append'&&typeof act.mediaId==='number'&&act.mediaId>0){
    const mid=act.mediaId;
    void (async()=>{
     const target=live.items.find(m=>m.nativeData?.mediaId===mid)??await live.loadDetail(mid,new AbortController().signal).catch(()=>null);
     if(!target)return;
     const curMedia=live.items.find(x=>x.nativeData?.mediaId===live.playback?.mediaId);
     const added=live.appendToPlayQueue([target],curMedia);
     if(added)notify(`手机伴侣已将「${target.title}」加入待播队列。`);
    })();
   }
  });
 },[liveMode,live.items,live.playback?.mediaId,live.appendToPlayQueue,live.clearPlayQueue,live.jumpPlayQueue,live.loadDetail,live.removeFromPlayQueue]);
 useEffect(()=>{
  if(live.autoScanNotice){notify(live.autoScanNotice);live.clearAutoScanNotice();}
 },[live.autoScanNotice]);
 useEffect(()=>{
  if(!liveMode||route.page!=='actors'||!window.cinemaScraper)return;
  void window.cinemaScraper.command({op:'snapshot'}).then(res=>{
   const pref=(res as {preferences?:{actorPortraitSource?:unknown}}|null)?.preferences?.actorPortraitSource;
   if(pref==='auto'||pref==='gfriends'||pref==='avbase'||pref==='javbus'||pref==='tmdb')setActorPortraitSource(pref);
  }).catch(()=>{});
 },[liveMode,route.page]);
 useEffect(()=>{
  setEditingActorBio(false);
  if(!liveMode||route.page!=='actors'||!actor){setLiveActorItems([]);setLiveActorCostars([]);return;}
  const controller=new AbortController();
  void live.queryMedia({actor:actor.name,page:1,page_size:120,sort:'added'},controller.signal).then(res=>setLiveActorItems(res.items)).catch(()=>{});
  const aid=actor.id.startsWith('live:actor:')?Number(actor.id.slice('live:actor:'.length)):0;
  if(aid>0)void fetchLiveActorCostars(aid,12,controller.signal).then(list=>{if(!controller.signal.aborted)setLiveActorCostars(list);}).catch(()=>{if(!controller.signal.aborted)setLiveActorCostars([]);});
  else setLiveActorCostars([]);
  return ()=>controller.abort();
 },[liveMode,route.page,actor?.name,actor?.id,live.revision]);
 useEffect(()=>{
  if(!liveMode||route.page!=='detail'||!media){setLiveRelatedItems([]);setLiveRelatedLabel('');setLiveSeriesEpisodes([]);return;}
  const controller=new AbortController();
  const loadRelated=async()=>{
   const mediaId=media.nativeData?.mediaId;
   if(mediaId){
    const related=await fetchLiveRelatedMedia(mediaId,10,controller.signal).catch(()=>[]);
    if(!controller.signal.aborted&&related.length>0){
     const primaryActor=media.cast[0]?.name;
     const label=primaryActor?`相关推荐 · ${primaryActor}`:media.mediaType==='jav'&&media.maker?`相关推荐 · ${media.maker}`:'相关作品推荐';
     setLiveRelatedItems(related);
     setLiveRelatedLabel(label);
     return;
    }
   }
   const r=await live.queryMedia({media_type:media.mediaType,page:1,page_size:10,sort:'added'},controller.signal).catch(()=>null);
   if(!controller.signal.aborted){
    setLiveRelatedItems((r?.items??[]).filter(item=>item.id!==media.id).slice(0,8));
    setLiveRelatedLabel('');
   }
  };
  void loadRelated();
  if(media.nativeData?.seriesId){
   void live.loadSeriesDetail(media.nativeData.seriesId,null,1,controller.signal).then(res=>setLiveSeriesEpisodes(res.items)).catch(()=>setLiveSeriesEpisodes([]));
  }else{
   setLiveSeriesEpisodes([]);
  }
  return ()=>controller.abort();
 },[liveMode,route.page,media?.id,media?.mediaType,media?.cast.length,media?.genres.length,media?.nativeData?.seriesId,live.revision]);
 const boundKeys=useMemo(()=>{
  const keys=new Set<string>();
  if(!liveMode)return keys;
  live.items.forEach(item=>{
   if(item.mediaType==='jav'&&item.number)keys.add(`num:${item.number.replace(/[^A-Za-z0-9]/g,'').toUpperCase()}`);
   if(item.title.trim())keys.add(`title:${item.title.trim().toLowerCase()}`);
  });
  return keys;
 },[liveMode,live.items]);
 const liveActors=useMemo(()=>liveMode?(live.actors.length?live.actors:Array.from(live.items.flatMap(m=>m.cast).reduce((map,a)=>{if(!map.has(a.name))map.set(a.name,a);return map;},new Map<string,Actor>()).values())):actors,[liveMode,live.actors,live.items]);
 const actorBase=useMemo(()=>liveActors.filter(a=>(actorType==='all'||a.category===actorType)&&(actorSort!=='no-portrait'||!a.portrait)&&(actorSort!=='unwatched'||(a.unwatchedCount??0)>0)&&[a.name,...a.aliases,...Object.entries(aliasMap).filter(([,id])=>id===a.id).map(([name])=>name)].some(name=>matchesTextOrPinyin(name,actorQuery))),[liveActors,actorType,actorSort,aliasMap,actorQuery]);
 const actorAvailableLetters=useMemo(()=>new Set(actorBase.map(a=>firstIndexLetter(a.name))),[actorBase]);
 const visibleActors=useMemo(()=>{
  const base=actorLetter?actorBase.filter(a=>firstIndexLetter(a.name)===actorLetter):actorBase;
  if(actorSort==='name')return [...base].sort((a,b)=>a.name.localeCompare(b.name,'zh-CN'));
  if(actorSort==='unwatched')return [...base].sort((a,b)=>(b.unwatchedCount??0)-(a.unwatchedCount??0)||(b.mediaCount??0)-(a.mediaCount??0)||a.name.localeCompare(b.name,'zh-CN'));
  if(actorSort==='recent')return [...base].sort((a,b)=>(b.latestAdded??0)-(a.latestAdded??0)||(b.mediaCount??0)-(a.mediaCount??0));
  return base;
 },[actorBase,actorLetter,actorSort]);
 const libraryPage=['all','jav','movie','series','anime','documentary','other','favorites','continue','history','recent','unmatched'].includes(route.page);
 const pageTitle=route.page==='detail'?'作品详情':route.page==='player'?'放映室':String(navGroups.flatMap(g=>g.items).find(([id])=>id===route.page)?.[1]||({anime:'动漫',documentary:'纪录片',other:'其他视频',recent:'最近添加',unmatched:'未匹配',settings:'设置'} as Record<string,string>)[route.page]||'媒体库');
 const selectedFeatures=featureIds.flatMap(id=>{const item=featurePool.find(media=>media.id===id);return item&&canFeature(item,effectiveExcludeJav)?[item]:[];});
 const homeFeatures=selectedFeatures.length?selectedFeatures:selectHomeFeatures(featurePool,featureDay,'',effectiveExcludeJav);
 const hero=homeFeatures.find(media=>media.id===featureId)||homeFeatures[0];
 const currentList=playlists.find(p=>p.id===listId)||playlists[0];
 const moduleItems=(name:string)=>name==='继续观看'?(liveMode?live.homeContinue:items.filter(m=>m.progress>0&&!m.watched)):name==='4K 未看精选'?(liveMode?live.home4kUnwatched:items.filter(m=>!m.watched&&['4K','8K'].includes(m.technical.resolution))):name==='电影推荐'?items.filter(m=>m.mediaType==='movie'):name==='电视剧推荐'?items.filter(m=>m.mediaType==='series'):name==='JAV 分类入口'?items.filter(m=>m.mediaType==='jav'):name==='动漫与纪录片'?items.filter(m=>['anime','documentary'].includes(m.mediaType)):name==='收藏影片'?(liveMode?live.homeFavorites:items.filter(m=>m.favorite)):name==='最近播放'?(liveMode?live.homeHistory:items.filter(m=>m.lastPlayed>0)):items;
 const homeRecommendations=useMemo(()=>{
  if(!liveMode)return [];
  const pool=items.filter(m=>!m.watched&&m.fileState!=='missing'&&!(effectiveExcludeJav&&m.mediaType==='jav'));
  if(!pool.length)return [];
  const favActors=new Map<string,number>();
  const favGenres=new Map<string,number>();
  [...live.homeFavorites,...live.homeHistory,...items.filter(m=>m.favorite||(m.nativeData?.userRating??0)>=4)].forEach(m=>{
   const w=(m.favorite?2:0)+((m.nativeData?.userRating??0)>=4?2:1);
   m.cast.forEach(a=>favActors.set(a.name,(favActors.get(a.name)??0)+w));
   m.genres.forEach(g=>favGenres.set(g,(favGenres.get(g)??0)+w));
  });
  if(!favActors.size&&!favGenres.size)return [];
  return pool
   .map(m=>{
    let score=0;
    m.cast.forEach(a=>{score+=(favActors.get(a.name)??0)*3;});
    m.genres.forEach(g=>{score+=(favGenres.get(g)??0)*1.2;});
    if(['4K','8K'].includes(m.technical.resolution))score+=0.5;
    return {m,score};
   })
   .filter(x=>x.score>0)
   .sort((a,b)=>b.score-a.score)
   .slice(0,6)
   .map(x=>x.m);
 },[liveMode,items,live.homeFavorites,live.homeHistory,effectiveExcludeJav]);
 const shownOnHome=new Set(hero?[hero.id]:[]);
 const homeSections=modules.filter(name=>!hiddenModules.includes(name)).map(name=>{const mediaItems=['最近扫描任务','智能快捷入口'].includes(name)?[]:moduleItems(name).filter(m=>!shownOnHome.has(m.id)).slice(0,name==='继续观看'?4:6);mediaItems.forEach(m=>shownOnHome.add(m.id));return {name,mediaItems};});
 const lookupBatchTarget=useCallback((taskQuery:string):Media|undefined=>{
  const raw=taskQuery.trim().toLowerCase();
  if(!raw)return undefined;
  const norm=raw.replace(/[^a-z0-9]/g,'');
  return scrapeBatchTargets[raw]??(norm?scrapeBatchTargets[`norm:${norm}`]:undefined);
 },[scrapeBatchTargets]);
 const batch=(ids:string[],action:string,selectedMedia?:Media[])=>{
  if(liveMode){
   const mediaIds=ids.map(id=>Number(id.replace('live:media:',''))).filter(n=>Number.isSafeInteger(n)&&n>0);
   if(action==='edit'){setBulkMode('add');setBulkEdit(ids);return;}
   if(action==='remove-tag'){setBulkMode('remove');setBulkEdit(ids);return;}
   if(action==='recycle'){
    if(!mediaIds.length)return;
    setBulkRecycleIds(mediaIds);
    return;
   }
   if(action==='export-nfo'){
    if(!mediaIds.length)return;
    void exportLiveNfo({mediaIds}).then(res=>{if(!res.cancelled)notify(`已导出所选 ${Number(res.count??0)} 份 .nfo 至 ${String(res.path??'')}`);}).catch(err=>notify(err instanceof Error?err.message:'导出 .nfo 失败'));
    return;
   }
   if(action==='rename-batch'){
    const targets=selectedMedia?.length?selectedMedia:items.filter(m=>ids.includes(m.id));
    if(!targets.length)return;
    setBulkRenameMedia(targets);
    return;
   }
   if(action==='rate-5'||action==='rate-4'||action==='rate-3'||action==='rate-clear'){
    if(!mediaIds.length)return;
    const rating=action==='rate-clear'?null:Number(action.slice(5));
    void live.batchLibrary({media_ids:mediaIds,changes:{rating}}).then(()=>notify(rating===null?`已清除 ${mediaIds.length} 部作品的评分。`:`已将 ${mediaIds.length} 部作品设为 ${rating} 星。`)).catch(err=>notify(err instanceof Error?err.message:'批量评分失败'));
    return;
   }
   if(action==='metadata'){
    const selected=selectedMedia&&selectedMedia.length?selectedMedia:ids.flatMap(id=>{const m=live.items.find(item=>item.id===id);return m?[m]:[];});
    const nextMap:Record<string,Media>={};
    const queries=selected.map(m=>{
     const raw=m.mediaType==='jav'&&m.number?m.number:m.title;
     const rec=recognizeQuery(raw,'jav');
     const q=(rec.kind==='jav-number'||rec.kind==='fc2')?rec.query:raw;
     const key=q.trim().toLowerCase();
     if(key)nextMap[key]=m;
     const norm=key.replace(/[^a-z0-9]/g,'');
     if(norm)nextMap[`norm:${norm}`]=m;
     return q;
    }).filter(Boolean);
    const hasJav=selected.some(m=>{const rec=recognizeQuery(m.mediaType==='jav'&&m.number?m.number:m.title,'jav');return m.mediaType==='jav'||rec.kind==='jav-number'||rec.kind==='fc2';});
    if(queries.length){setScrapeTargetMedia(null);setScrapeBatchTargets(nextMap);setScrapeBatchRequest({queries,mediaType:hasJav?'jav':'movie',provider:hasJav?'auto':'tmdb',key:Date.now()});}
    go('metadata');
    return;
   }
   if(!mediaIds.length)return;
   if(action==='playlist'){setPlaylistTargets(mediaIds.map(mediaId=>({id:`live:media:${mediaId}`,mediaId})));return;}
   if(action==='favorite')void live.batchLibrary({media_ids:mediaIds,favorite:true}).then(()=>notify(`已收藏 ${mediaIds.length} 部作品。`)).catch(err=>notify(err instanceof Error?err.message:'批量收藏失败'));
   else if(action==='retry-thumbs')void Promise.allSettled(mediaIds.map(id=>retryLiveThumbnail(id))).then(res=>{const ok=res.filter(r=>r.status==='fulfilled').length;live.reload();notify(`已将 ${ok}/${mediaIds.length} 部作品重新加入缩略图抽帧队列。`);});
   else if(action==='reingest-sidecar')void Promise.allSettled(mediaIds.map(id=>reingestLiveSidecar(id))).then(res=>{const upd=res.filter(r=>r.status==='fulfilled'&&Boolean((r.value as {updated?:unknown})?.updated)).length;live.reload();notify(`已重读 ${mediaIds.length} 部作品的同目录 .nfo 与封面，更新 ${upd} 部。`);});
   else if(action==='unfavorite')void live.batchLibrary({media_ids:mediaIds,favorite:false}).then(()=>notify(`已取消收藏 ${mediaIds.length} 部作品。`)).catch(err=>notify(err instanceof Error?err.message:'批量取消收藏失败'));
   else if(action==='watched')void live.batchLibrary({media_ids:mediaIds,watched:true}).then(()=>notify(`已标记 ${mediaIds.length} 部作品为已看。`)).catch(err=>notify(err instanceof Error?err.message:'批量标记失败'));
   else if(action==='unwatched')void live.batchLibrary({media_ids:mediaIds,watched:false}).then(()=>notify(`已标记 ${mediaIds.length} 部作品为未看。`)).catch(err=>notify(err instanceof Error?err.message:'批量标记失败'));
   else if(action==='clear-history')void Promise.allSettled(mediaIds.map(id=>live.clearHistory(id))).then(res=>{const ok=res.filter(r=>r.status==='fulfilled').length;live.reload();notify(`已清除 ${ok} 部作品的观看进度与历史。`);});
   else if(action==='ai-subtitles'){
    const selected=selectedMedia&&selectedMedia.length?selectedMedia:items.filter(m=>ids.includes(m.id));
    const onlineMedia=selected.filter(m=>m.fileState!=='missing'&&m.nativeData?.mediaId);
    const targetIds=onlineMedia.length?onlineMedia.map(m=>m.nativeData!.mediaId):mediaIds;
    const titles:Record<number,string>={};
    onlineMedia.forEach(m=>{if(m.nativeData?.mediaId)titles[m.nativeData.mediaId]=m.title;});
    if(!targetIds.length){notify('所选影片均处于离线状态，无法生成字幕。');return;}
    setBatchAiSubTargets({ids:targetIds,titles});
   }else if(action==='ai-translate-overview'||action==='ai-suggest-tags'){
    if(aiCurateBatch){notify('已有批量 AI 策展任务正在运行，请等待完成或先停止。');return;}
    const curateAction=action==='ai-translate-overview'?'translate_overview':'suggest_tags';
    const label=action==='ai-translate-overview'?'批量 AI 中译润色简介':'批量 AI 补全标签';
    let llamaUrl='http://127.0.0.1:8080',llamaModel='',llamaApiKey='';
    try{
     const t=JSON.parse(localStorage.getItem('cinema-os-v2:ai-sub-translate')||'{}') as Record<string,unknown>;
     if(typeof t.llamaUrl==='string'&&t.llamaUrl)llamaUrl=t.llamaUrl;
     if(typeof t.llamaModel==='string')llamaModel=t.llamaModel;
     if(typeof t.llamaApiKey==='string')llamaApiKey=t.llamaApiKey;
    }catch{}
    aiCurateCancelRef.current=false;
    setAiCurateBatch({label,done:0,total:mediaIds.length,ok:0,skipped:0,failed:0});
    void (async()=>{
     let done=0,ok=0,skipped=0,failed=0;
     for(const mid of mediaIds){
      if(aiCurateCancelRef.current)break;
      try{
       const res=await curateLiveMedia(mid,curateAction,{llama_url:llamaUrl,llama_model:llamaModel,llama_api_key:llamaApiKey,apply:curateAction==='translate_overview'});
       if(curateAction==='suggest_tags'){
        const tags=Array.isArray(res.tags)?res.tags.filter((x):x is string=>typeof x==='string'&&Boolean(x.trim())):[];
        if(tags.length){await live.batchLibrary({media_ids:[mid],add_tags:tags});ok++;}
        else skipped++;
       }else{
        ok++;
       }
      }catch(err){
       const msg=err instanceof Error?err.message:'';
       if(msg.includes('暂无可翻译'))skipped++;
       else failed++;
      }
      done++;
      setAiCurateBatch({label,done,total:mediaIds.length,ok,skipped,failed});
     }
     setAiCurateBatch(null);
     if(ok>0)live.reload();
     notify(`${aiCurateCancelRef.current?'已停止':'已完成'}${label}：成功 ${ok} 部${skipped?`，跳过 ${skipped} 部`:''}${failed?`，失败 ${failed} 部`:''}。`);
    })();
   }
   return;
  }
  if(action==='edit'){setBulkEdit(ids);return;}if(action==='playlist'){setPlaylistTargets(ids.map(id=>({id})));return;}if(action==='metadata'){setTasks(t=>[...t,...ids.slice(0,Math.max(0,100-t.length)).flatMap(id=>{const m=catalog.detail(id);return m?[{id:crypto.randomUUID(),mediaId:id,title:m.mediaType==='jav'?m.number:m.title,state:'等待中' as const,paused:false,progress:0,logs:['已通过明确选择建立演示任务'],reason:''}]:[];})]);go('metadata');return;}ids.forEach(id=>{const m=catalog.detail(id);if(m){if(action==='favorite')m.favorite=true;if(action==='unfavorite')m.favorite=false;if(action==='watched')m.watched=true;if(action==='unwatched')m.watched=false;}});refresh();notify(`已更新 ${ids.length} 个预览条目。`);
 };
 const liveNavCount=(id:string)=>!liveMode?0:id==='continue'?live.homeContinue.length:id==='favorites'?live.homeFavorites.length:id==='playlists'?live.playlists.length:id==='actors'?live.actors.length:0;
 const isScanningNow=Boolean(liveMode&&live.scan&&['discovering','scanning','running'].includes(live.scan.status));
 useEffect(()=>{
  if(!liveMode||!live.scan||live.scan.status!=='completed')return;
  const sig=`${live.scan.scanned}:${live.scan.updated}:${live.scan.total}`;
  if(lastAutoRuleScanRef.current===sig)return;
  lastAutoRuleScanRef.current=sig;
  try{
   if(localStorage.getItem('cinema-os-v2:auto-tag-rules-on-scan')!=='1')return;
   const raw=JSON.parse(localStorage.getItem('cinema-os-v2:auto-tag-rules')||'[]') as unknown;
   const rules=Array.isArray(raw)?raw.filter((r):r is {keyword:string;tag:string;scope:'all'|'filename'|'path'|'title'}=>Boolean(r)&&typeof r==='object'&&typeof (r as {keyword?:unknown}).keyword==='string'&&typeof (r as {tag?:unknown}).tag==='string'):[];
   if(!rules.length)return;
   void (async()=>{
    let totalUpdated=0;
    for(const r of rules){
     try{const res=await applyLiveTagRule(r.keyword,r.tag,r.scope||'all',false);totalUpdated+=Number(res.updated??0);}catch{}
    }
    if(totalUpdated>0){live.reload();notify(`扫描完成，自动归类规则已为 ${totalUpdated} 部作品补打标签。`);}
   })();
  }catch{}
  if(live.scan.updated>0){
   notify(`目录扫描完成，发现 ${live.scan.updated} 部新增/更新作品（可前往「待刮削」或「最近入库」快速整理）。`);
  }
 },[liveMode,live.scan?.status,live.scan?.scanned,live.scan?.updated]);
 useEffect(()=>{
  if(!liveMode)return;
  const getDav=()=>{
   try{
    const url=(localStorage.getItem('cinema-os-v2:webdav-url')||'').trim();
    const user=(localStorage.getItem('cinema-os-v2:webdav-user')||'').trim();
    const pass=localStorage.getItem('cinema-os-v2:webdav-pass')||'';
    return url?{url,user,pass}:null;
   }catch{return null;}
  };
  const autoPullTimer=window.setTimeout(()=>{
   try{
    if(localStorage.getItem('cinema-os-v2:webdav-auto-pull')!=='1')return;
    const dav=getDav();
    if(!dav)return;
    void pullLiveWebDav(dav.url,dav.user,dav.pass).then(res=>{
     const s=(res.stats&&typeof res.stats==='object'?res.stats:{}) as Record<string,number>;
     const total=(s.media_updated??0)+(s.bookmarks_added??0)+(s.playlists_merged??0);
     if(total>0){live.reload();notify(`WebDAV 启动自动同步完成（更新 ${s.media_updated??0} 部影片 · ${s.bookmarks_added??0} 条书签）。`);}
    }).catch(()=>{});
   }catch{}
  },3500);
  const autoPushTimer=window.setInterval(()=>{
   try{
    if(localStorage.getItem('cinema-os-v2:webdav-auto-push')!=='1')return;
    const dav=getDav();
    if(!dav)return;
    void pushLiveWebDav(dav.url,dav.user,dav.pass,true).catch(()=>{});
   }catch{}
  },30*60*1000);
  return ()=>{window.clearTimeout(autoPullTimer);window.clearInterval(autoPushTimer);};
 },[liveMode]);
 const collapsedGroups=collapsedGroupsRaw?collapsedGroupsRaw.split(',').filter(Boolean):[];
 const toggleNavGroup=(label:string)=>setCollapsedGroupsRaw((collapsedGroups.includes(label)?collapsedGroups.filter(x=>x!==label):[...collapsedGroups,label]).join(','));
 const readAllSmartPresets=():SmartFilterPreset[]=>{
  try{
   const raw=localStorage.getItem('cinema-os-v2:library-smart-presets');
   if(!raw)return [];
   const outer:unknown=JSON.parse(raw);
   const list:unknown=typeof outer==='string'?JSON.parse(outer):outer;
   return Array.isArray(list)?list.filter((item):item is SmartFilterPreset=>Boolean(item)&&typeof item==='object'&&typeof (item as SmartFilterPreset).id==='string'&&typeof (item as SmartFilterPreset).name==='string'):[];
  }catch{return [];}
 };
 const [allSmartPresets,setAllSmartPresets]=useState<SmartFilterPreset[]>(readAllSmartPresets);
 const pinnedPresets=useMemo(()=>allSmartPresets.filter(p=>Boolean(p.pinned)),[allSmartPresets]);
 const [pendingSmartPreset,setPendingSmartPreset]=useState<{preset:SmartFilterPreset;key:number}|null>(null);
 const [activeAiSubJob,setActiveAiSubJob]=useState<LiveAiSubtitleJob|null>(null);
 const [activeAiSubCount,setActiveAiSubCount]=useState(0);
 const lastAiSubIdRef=useRef<string>('');
 useEffect(()=>{
  if(!liveMode)return;
  let alive=true,timer=0;
  const poll=async()=>{
   try{
    const st=await getLiveAiSubtitleStatus();
    if(!alive)return;
    const activeList=st.jobs.filter(j=>j.status==='queued'||j.status==='extracting'||j.status==='transcribing'||j.status==='translating');
    const running=activeList.find(j=>j.status!=='queued')??activeList[0]??null;
    setActiveAiSubJob(running);
    setActiveAiSubCount(activeList.length);
    if(running){
     lastAiSubIdRef.current=running.id;
    }else if(lastAiSubIdRef.current){
     const prev=st.jobs.find(j=>j.id===lastAiSubIdRef.current);
     lastAiSubIdRef.current='';
     if(prev?.status==='completed'){const msg=`离线 AI 字幕已生成：「${prev.title}」(${prev.output_name})`;notify(msg);fireConfiguredWebhook('AVHub 离线 AI 字幕完成',msg,'ai-subtitle-completed');}
     else if(prev?.status==='failed'&&prev.can_retry_translate){const msg=`「${prev.title}」原语字幕已保留，但翻译中断；开启翻译服务后可在详情页点击「继续翻译」断点续译。`;notify(msg);fireConfiguredWebhook('AVHub 字幕翻译中断',msg,'ai-subtitle-failed');}
     else if(prev?.status==='failed')notify(`离线 AI 字幕生成失败：「${prev.title}」${prev.error?` · ${prev.error}`:''}`);
    }
    timer=window.setTimeout(()=>void poll(),running?2000:12000);
   }catch{
    if(alive)timer=window.setTimeout(()=>void poll(),12000);
   }
  };
  const onChanged=()=>{window.clearTimeout(timer);void poll();};
  void poll();
  window.addEventListener('avhub:ai-sub-changed',onChanged);
  return ()=>{alive=false;window.clearTimeout(timer);window.removeEventListener('avhub:ai-sub-changed',onChanged);};
 },[liveMode]);
 const [searchSubHits,setSearchSubHits]=useState<LiveSubtitleSearchHit[]>([]);
 const [searchBookmarks,setSearchBookmarks]=useState<LiveGlobalBookmark[]>([]);
 const searchResultsRef=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  if(!search||!liveMode)return;
  const ctrl=new AbortController();
  void listAllLiveBookmarks(ctrl.signal).then(list=>{if(!ctrl.signal.aborted)setSearchBookmarks(list);}).catch(()=>{});
  return ()=>ctrl.abort();
 },[search,liveMode]);
 useEffect(()=>{
  if(!search)return;
  const el=searchResultsRef.current?.querySelector<HTMLElement>('button.is-active');
  el?.scrollIntoView({block:'nearest'});
 },[search,searchIdx]);
 useEffect(()=>{
  const q=searchQ.trim();
  if(!search||!liveMode||q.length<2||q.startsWith('>')){setSearchSubHits([]);return;}
  const ctrl=new AbortController();
  const timer=window.setTimeout(()=>{
   void searchLiveSubtitles(q,8,ctrl.signal).then(hits=>{if(!ctrl.signal.aborted)setSearchSubHits(hits);}).catch(()=>{if(!ctrl.signal.aborted)setSearchSubHits([]);});
  },220);
  return ()=>{window.clearTimeout(timer);ctrl.abort();};
 },[search,liveMode,searchQ]);
 useEffect(()=>{
  const sync=()=>setAllSmartPresets(readAllSmartPresets());
  window.addEventListener('avhub:smart-presets-changed',sync);
  window.addEventListener('storage',sync);
  return ()=>{window.removeEventListener('avhub:smart-presets-changed',sync);window.removeEventListener('storage',sync);};
 },[]);
 return <div className={`app ${collapsed?'nav-collapsed':''} ${['home','detail','player'].includes(route.page)?'immersive-shell':''} ${route.page==='player'?'player-shell':''}`}><aside className="sidebar"><button className="brand" onClick={()=>go('home')} aria-label="AVHub 首页"><div className="brand-icon"><svg viewBox="0 0 42 42" width="26" height="26" aria-hidden="true"><rect width="42" height="42" rx="12" fill="var(--accent)"/><path transform="translate(10 10) scale(.9166666667)" d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" fill="var(--accent-ink)" stroke="var(--accent-ink)" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"/></svg></div><span>AV<span className="brand-light">HUB</span></span></button><nav id="cinema-navigation" aria-label="主导航">{navGroups.map(g=>{const groupHidden=!collapsed&&collapsedGroups.includes(g.label);return <div className={`nav-group ${groupHidden?'is-group-collapsed':''}`} key={g.label}><div className="nav-caption nav-caption-btn" tabIndex={0} aria-expanded={!groupHidden} onClick={()=>toggleNavGroup(g.label)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggleNavGroup(g.label);}}}><span>{g.label}</span><span className="nav-caption-chevron" aria-hidden="true"><ChevronDown size={12}/></span></div>{!groupHidden&&g.items.filter(([id])=>liveMode?id!=='snapshots':id!=='anime').map(([id,label,Icon])=>{const Glyph=Icon as typeof Home;const sid=String(id);const cnt=liveNavCount(sid);return <button key={sid} title={String(label)} aria-label={String(label)} aria-current={route.page===id||(id==='all'&&['documentary','other','recent','unmatched',...(liveMode?[]:['anime'])].includes(route.page))?'page':undefined} className={route.page===id||(id==='all'&&['documentary','other','recent','unmatched',...(liveMode?[]:['anime'])].includes(route.page))?'active':''} onClick={()=>{setActor(null);go(sid);}}><Glyph size={18}/><span>{String(label)}</span>{!liveMode&&id==='metadata'&&<span className="nav-number">{items.filter(m=>m.metadataStatus!=='matched').length}</span>}{liveMode&&cnt>0&&<span className="nav-number" aria-hidden="true">{cnt}</span>}{sid==='management'&&isScanningNow&&<span className="nav-scan-dot" aria-hidden="true"/>}</button>;})}</div>;})}{pinnedPresets.length>0&&(()=>{const groupHidden=!collapsed&&collapsedGroups.includes('智能视图');return <div className={`nav-group ${groupHidden?'is-group-collapsed':''}`} key="智能视图"><div className="nav-caption nav-caption-btn" tabIndex={0} aria-expanded={!groupHidden} onClick={()=>toggleNavGroup('智能视图')} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggleNavGroup('智能视图');}}}><span>智能视图</span><span className="nav-caption-chevron" aria-hidden="true"><ChevronDown size={12}/></span></div>{!groupHidden&&pinnedPresets.map(preset=><button key={preset.id} title={preset.name} aria-label={`智能视图：${preset.name}`} onClick={()=>{setActor(null);go(preset.category||'all');setPendingSmartPreset({preset,key:Date.now()});}}><Bookmark size={17}/><span>{preset.name}</span></button>)}</div>;})()}</nav><div className="sidebar-bottom"><button className={route.page==='settings'?'active':''} onClick={()=>go('settings')} title={silentUpdateInfo?`设置 · 发现新版本 v${silentUpdateInfo.version}`:'设置'} aria-label="设置"><SettingsIcon size={18}/><span>设置</span>{silentUpdateInfo&&<span className="nav-scan-dot" aria-hidden="true"/>}</button><button aria-label="收起或展开导航" aria-controls="cinema-navigation" aria-expanded={!collapsed} title={collapsed?'展开侧栏 (Ctrl+B)':'收起侧栏 (Ctrl+B)'} onClick={()=>setCollapsed(!collapsed)}>{collapsed?<PanelLeftOpen size={18}/>:<PanelLeftClose size={18}/>}<span>{collapsed?'展开侧栏':'收起侧栏'}</span></button></div></aside>
 <div className="workspace"><header className="topbar"><div className="actions">{route.page==='detail'&&<Button className="detail-back" aria-label="返回浏览" onClick={back}><ArrowLeft size={18}/></Button>}{route.page!=='home'&&(['detail','player'].includes(route.page)?<span className="workspace-title">{pageTitle}</span>:<h1 className="workspace-title">{pageTitle}</h1>)}{route.page==='detail'&&(prevDetailId||nextDetailId)&&<div className="detail-step-group" role="group" aria-label="切换上下部作品"><Button className="detail-step-btn" disabled={!prevDetailId} aria-label="上一部" title="上一部 ([)" onClick={()=>stepDetail(prevDetailId)}><ChevronLeft size={18}/></Button><Button className="detail-step-btn" disabled={!nextDetailId} aria-label="下一部" title="下一部 (])" onClick={()=>stepDetail(nextDetailId)}><ChevronRight size={18}/></Button></div>}{liveMode&&route.page==='metadata'&&(scrapeTargetMedia||lastScrapedMedia)&&<Button className="scraper-return-btn" onClick={()=>{const t=scrapeTargetMedia||lastScrapedMedia;if(t)actions.open(t);}}><ArrowLeft size={15}/><span>返回作品详情</span></Button>}</div><div className="top-actions">{!search&&!scrape&&(libraryPage?<div className="search header-search"><Search size={16}/><input ref={librarySearch} aria-label={route.page==='jav'?'番号或演员搜索':'媒体搜索'} placeholder={route.page==='jav'?'搜索番号、作品、演员':'搜索当前媒体库'} value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button type="button" className="search-clear-btn" aria-label="清空搜索" onClick={()=>setQuery('')}><X size={14}/></button>}<button type="button" className="header-cmd-pill" title="打开全局命令面板 (Ctrl+K)" onClick={()=>setSearch(true)}><kbd>Ctrl K</kbd></button></div>:route.page==='actors'?<div className="search header-search"><Search size={16}/><input ref={actorSearch} aria-label="演员搜索" placeholder="搜索演员与别名" value={actorQuery} onChange={e=>{setActorQuery(e.target.value);setActor(null);}}/>{actorQuery&&<button type="button" className="search-clear-btn" aria-label="清空演员搜索" onClick={()=>{setActorQuery('');setActor(null);}}><X size={14}/></button>}<button type="button" className="header-cmd-pill" title="打开全局命令面板 (Ctrl+K)" onClick={()=>setSearch(true)}><kbd>Ctrl K</kbd></button></div>:!['metadata','management','settings','player','snapshots'].includes(route.page)&&<button className="top-search" title="全局搜索与命令面板 (Ctrl+K)" aria-label="打开全局搜索与命令面板" onClick={()=>setSearch(true)}><Search size={16}/><span>搜索影片、书签或执行指令…</span><kbd>Ctrl K</kbd></button>)} <Button aria-label={privacy?'关闭隐私模式':'开启隐私模式'} aria-pressed={privacy} onClick={()=>setPrivacy(!privacy)}>{privacy?<EyeOff size={16}/>:<Eye size={16}/>}</Button><Button aria-label="客厅大屏模式" title="客厅大屏剧场模式（方向键 / 游戏手柄操作）" onClick={()=>setTvModeOpen(true)}><Tv size={16}/></Button>{liveMode&&<CompanionPopover notify={notify}/>}{liveMode&&<div className="hub-toolbox-wrap" ref={toolboxRef}><Button aria-label="影院工具箱" aria-expanded={toolboxOpen} title="影院工具箱（台词搜片 / 远程直链 / AI 策展 / 后台任务）" onClick={()=>setToolboxOpen(v=>!v)}><LayoutGrid size={16}/>{(activeAiSubCount>0||isScanningNow)&&<span style={{marginLeft:4,fontSize:11,fontWeight:700}}>{activeAiSubCount+(isScanningNow?1:0)}</span>}</Button>{toolboxOpen&&<div className="hub-toolbox-popover" role="menu" aria-label="影院工具箱"><div className="hub-toolbox-head"><span>影院工具箱</span><small>Ctrl+K 也可直达</small></div><button type="button" role="menuitem" className="hub-toolbox-item" onClick={()=>{setToolboxOpen(false);setSubSearchOpen(true);}}><span className="hub-toolbox-icon"><MessageSquareText size={16}/></span><span className="hub-toolbox-copy"><strong>全库台词搜片</strong><small>检索字幕对白并直跳该秒</small></span></button><button type="button" role="menuitem" className="hub-toolbox-item" onClick={()=>{setToolboxOpen(false);setBookmarksOpen(true);}}><span className="hub-toolbox-icon"><Bookmark size={16}/></span><span className="hub-toolbox-copy"><strong>高光书签墙</strong><small>全库书签检索与跨片无损串烧</small></span></button><button type="button" role="menuitem" className="hub-toolbox-item" onClick={()=>{setToolboxOpen(false);setNotesHubOpen(true);}}><span className="hub-toolbox-icon"><FileText size={16}/></span><span className="hub-toolbox-copy"><strong>观影笔记簿</strong><small>全库笔记检索、编辑与 Markdown 导出</small></span></button><button type="button" role="menuitem" className="hub-toolbox-item" onClick={()=>{setToolboxOpen(false);setRemoteStreamsOpen(true);}}><span className="hub-toolbox-icon"><Cloud size={16}/></span><span className="hub-toolbox-copy"><strong>远程直链影院</strong><small>WebDAV / Alist / M3U8 原画直播</small></span></button><button type="button" role="menuitem" className="hub-toolbox-item" onClick={()=>{setToolboxOpen(false);setAiPlaylistOpen(true);}}><span className="hub-toolbox-icon"><Sparkles size={16}/></span><span className="hub-toolbox-copy"><strong>AI 策展师与月报</strong><small>一句话生成片单与私人观影总结</small></span></button><button type="button" role="menuitem" className="hub-toolbox-item" onClick={()=>{setToolboxOpen(false);setTaskCenterOpen(true);}}><span className="hub-toolbox-icon"><Activity size={16}/></span><span className="hub-toolbox-copy"><strong>后台任务中心</strong><small>{activeAiSubCount>0?`AI 字幕队列 ${activeAiSubCount} 项进行中`:isScanningNow?'目录扫描进行中':'扫描 / AI 队列 / 手机伴侣总览'}</small></span></button><button type="button" role="menuitem" className="hub-toolbox-item" onClick={()=>{setToolboxOpen(false);setShortcutsOpen(true);}}><span className="hub-toolbox-icon"><Keyboard size={16}/></span><span className="hub-toolbox-copy"><strong>快捷键速查</strong><small>全站 / 客厅大屏 / MPV 快捷键（按 ? 呼出）</small></span></button></div>}</div>}{liveMode&&<Button aria-label="刷新媒体库" title={isScanningNow?'正在扫描媒体库…':'扫描媒体目录并刷新'} onClick={()=>{if(isScanningNow){live.reload();notify('正在扫描媒体库，已刷新当前视图。');return;}if(!live.roots.length){live.reload();notify('尚未添加媒体目录，请先在媒体管理中添加目录。');return;}notify('正在扫描媒体目录并刷新…');void live.startScan().then(next=>{if(!next||!['discovering','scanning','cancelling','running','paused'].includes(next.status))notify('媒体库扫描完成，已更新列表。');}).catch(err=>{live.reload();notify(err instanceof Error?err.message:'启动扫描失败，已刷新当前列表');});}}><RefreshCw size={16} className={isScanningNow?'icon-spin':''}/></Button>}{liveMode?<div className="topbar-theme-group" role="group" aria-label="主题外观"><div className="theme-popover-wrap" ref={themeMenuRef}><Button aria-label="选择主题皮肤" aria-expanded={themeMenuOpen} title={`主题：${getThemeSpec(theme).name}`} onClick={()=>setThemeMenuOpen(v=>!v)}><Palette size={16}/></Button>{themeMenuOpen&&<div className="theme-popover" role="menu" aria-label="主题皮肤列表"><div className="theme-popover-head"><span>主题皮肤</span><small>{getThemeSpec(theme).name}</small></div><div className="theme-popover-grid">{THEMES.map(item=><button key={item.id} type="button" role="menuitemradio" aria-checked={theme===item.id} className={`theme-popover-item ${theme===item.id?'is-selected':''}`} onClick={()=>{setTheme(item.id);setThemeMenuOpen(false);}}><span className="theme-popover-swatch" style={{background:item.preview.bg,borderColor:item.preview.accent}}><i style={{background:item.preview.accent}}/></span><span className="theme-popover-label"><strong>{item.name}</strong><small>{item.mode==='dark'?'深色':'浅色'}</small></span>{theme===item.id&&<Check size={14}/>}</button>)}</div></div>}</div><Button aria-label="切换主题" onClick={()=>setTheme(isLightTheme(theme)?'dark':'light')}>{isLightTheme(theme)?<Moon size={16}/>:<Sun size={16}/>}</Button></div>:<Button aria-label="切换主题" onClick={()=>setTheme(isLightTheme(theme)?'dark':'light')}>{isLightTheme(theme)?<Moon size={16}/>:<Sun size={16}/>}</Button>}{liveMode&&live.playback?.pip&&!live.playback.error&&<button type="button" className="live-status-pill" title={`${live.playback.title} · 小窗画中画播放中（点击还原大窗，或双击小窗还原）`} aria-label="还原画中画播放窗口" onClick={()=>void live.showPlay()}><PictureInPicture2 size={12}/><span>小窗播放中 · 还原</span></button>}{liveMode&&activeAiSubJob&&<button type="button" className="live-status-pill is-scanning" title={`${activeAiSubJob.title} · ${activeAiSubJob.message}${activeAiSubCount>1?`（队列中还有 ${activeAiSubCount-1} 项）`:''}（点击打开后台任务中心）`} aria-label="离线 AI 字幕生成进度" onClick={()=>setTaskCenterOpen(true)}><RefreshCw size={12} className="icon-spin"/><span>AI 字幕{activeAiSubCount>1?` 1/${activeAiSubCount} ·`:''} {activeAiSubJob.progress}%{activeAiSubJob.elapsed_sec>0?` · ${activeAiSubJob.elapsed_sec}s`:''}</span></button>}{liveMode?<button type="button" className={`live-status-pill ${live.scan&&['discovering','scanning','running'].includes(live.scan.status)?'is-scanning':''}`} title={live.scan&&['discovering','scanning','running'].includes(live.scan.status)?`正在扫描媒体库 (${live.scan.scanned}/${live.scan.total})`:'本地媒体库已连接 · 点击管理目录'} aria-label="本地媒体库状态" onClick={()=>go('management')}><span className="live-status-dot" aria-hidden="true"/>{live.scan&&['discovering','scanning','running'].includes(live.scan.status)&&<span>扫描中 {live.scan.total?`${live.scan.scanned}/${live.scan.total}`:''}</span>}</button>:<Badge tone="amber">PREVIEW</Badge>}{route.page==='home'&&<Button aria-label="自定义首页" onClick={()=>setCustomize(true)}><SlidersHorizontal size={16}/></Button>}</div></header>
 <main className={`content page-${route.page}`}>
 <Suspense fallback={<div className="skeleton" aria-label="正在加载页面"/>}>
 {liveMode&&live.error&&<Notice tone="error">{live.error}<Button onClick={()=>live.reload()}>重试连接</Button></Notice>}
 {route.page==='home'&&<><HomeHero reduced={reduced} landscape={cardOrientation==='landscape'} media={hero} features={homeFeatures} onSelect={setFeatureId} actions={actions} onLibrary={()=>go('all')} hasRoots={liveMode?live.roots.length>0:undefined} onAddFolder={liveMode?()=>{void live.addRoot().then(r=>{if(r){notify('已添加本地媒体目录并开始扫描…');void live.startScan();}}).catch(err=>notify(err instanceof Error?err.message:'添加目录失败'));}:undefined} pinned={Boolean(pinnedFeature&&hero?.id===pinnedFeature)} rotation={homeRotation} onRotationEnabled={enabled=>setHomeRotation(value=>({...value,enabled}))} suspended={customize||search||Boolean(scrape)||Boolean(edit)||playlistTargets.length>0||bulkEdit.length>0}/>{!homeReady?<div className="skeleton" aria-label="正在准备预览"/>:homeSections.filter(({name,mediaItems})=>!liveMode||(name==='最近扫描任务'?Boolean(live.scan&&live.scan.status!=='idle'):name==='智能快捷入口'?false:mediaItems.length>0)).map(({name,mediaItems})=><section key={name} className="home-section"><SectionTitle title={name}><button className="text-button" onClick={()=>go(name==='最近扫描任务'?'management':name==='智能快捷入口'?'metadata':name==='JAV 分类入口'?'jav':name==='继续观看'?'continue':name==='电影推荐'?'movie':name==='电视剧推荐'?'series':name==='收藏影片'?'favorites':name==='最近播放'?'history':'all')}>查看全部<ArrowUpRight size={14}/></button></SectionTitle>{name==='最近扫描任务'?<div className={`work-row ${liveMode&&(!live.scan||live.scan.status==='idle')?'is-compact':''}`}><ScanLine/><div className="grow"><h3>媒体目录扫描</h3><p>{liveMode?(live.scan&&live.scan.status!=='idle'?`${live.scan.status}${live.scan.total?` · ${live.scan.scanned}/${live.scan.total}`:''}${live.scan.message?` · ${live.scan.message}`:''}`:'就绪'):'尚未创建演示扫描。'}</p></div><Button onClick={()=>go('management')}>打开目录管理</Button></div>:name==='智能快捷入口'?<div className="quick-grid">{[['metadata','完善元数据','匹配、比较与人工更正',ScanSearch],['management','整理本地媒体','目录、权限与文件记录',FolderCog],['actors','沿着演员发现','人物、别名与作品关联',UsersRound]].map(([id,title,desc,Icon])=>{const Glyph=Icon as typeof Home;return <button className="panel" key={String(id)} onClick={()=>go(String(id))}><Glyph/><h3>{String(title)}</h3><p>{String(desc)}</p></button>;})}</div>:mediaItems.length?cards(mediaItems,name==='继续观看'):<Empty title={name==='收藏影片'?'收藏你喜欢的作品':'暂无可展示的作品'}>从媒体库选择作品后，这里会随预览状态更新。</Empty>}</section>)}{liveMode&&homeReady&&homeRecommendations.length>0&&<section className="home-section"><SectionTitle title="猜你想看"><button className="text-button" onClick={()=>go('all')}>探索全部<ArrowUpRight size={14}/></button></SectionTitle>{cards(homeRecommendations)}</section>}{liveMode&&homeReady&&live.actors.length>0&&<section className="home-section"><SectionTitle title="热门演员"><button className="text-button" onClick={()=>go('actors')}>全部演员<ArrowUpRight size={14}/></button></SectionTitle><div className="home-actors-strip">{live.actors.slice(0,16).map(a=><button type="button" className="home-actor-pill" key={a.id} title={`${a.name} · ${a.mediaCount} 部作品`} onClick={()=>{setActor(a);go('actors');}}><span className="home-actor-avatar"><ActorAvatar name={a.name} portrait={a.portrait} alt={a.name} privateImage={privacy&&a.category==='jav'}/></span><strong>{a.name}</strong><small>{a.mediaCount} 部作品</small></button>)}</div></section>}</>}
 <div hidden={!libraryPage}><Library key={count} items={items} category={lastLibrary} query={query} privacy={privacy} actions={actions} onBatch={batch} onCategory={go} onQueryChange={setQuery} pendingPreset={pendingSmartPreset} cardOrientation={cardOrientation} onCardOrientationChange={liveMode?setCardOrientation:undefined} liveQuery={liveMode?live.queryMedia:undefined} liveRevision={liveMode?live.revision:0} liveFacets={liveMode?live.facets:undefined} liveRoots={liveMode?live.roots:undefined} liveActors={liveMode?live.actors:undefined} onOpenActorProfile={liveMode?a=>{setActor(a);go('actors');}:undefined} liveListFolders={liveMode?live.listFolders:undefined} liveListSeries={liveMode?live.listSeries:undefined} liveLoadSeriesDetail={liveMode?live.loadSeriesDetail:undefined} onQuickScanRoot={liveMode?rootId=>{void live.startScan(rootId).then(()=>notify('已启动当前目录增量扫描。')).catch(err=>notify(err instanceof Error?err.message:'启动目录扫描失败'));}:undefined} scanBusy={Boolean(liveMode&&live.scan&&['discovering','scanning','cancelling','running'].includes(live.scan.status))} onOpenRecycleRecords={liveMode?()=>setRecycleRecordsOpen(true):undefined} onOpenRecentRecycle={liveMode?()=>setRecentRecycleOpen(true):undefined} onCardOpenExternal={liveMode?openExternal:undefined} onCardRevealFile={liveMode?revealFile:undefined} onCardToggleWatched={liveMode?m=>void live.toggleWatched(m).catch(err=>notify(err instanceof Error?err.message:'操作失败')):undefined} onCardQuickRate={liveMode?(m,r)=>void live.updateRating(m,r).then(()=>notify(`已为「${m.title}」评为 ${r} 星。`)).catch(err=>notify(err instanceof Error?err.message:'评分失败')):undefined} recentPlaylistName={liveMode&&playlists[0]?playlists[0].name:undefined} onCardQuickPlaylist={liveMode&&playlists[0]?m=>{const mid=m.nativeData?.mediaId;if(!mid)return;void live.addManyToPlaylist(Number(playlists[0].id),[mid]).then(()=>notify(`已快速加入片单「${playlists[0].name}」。`)).catch(err=>notify(err instanceof Error?err.message:'加入片单失败'));}:undefined} onCardFileAction={liveMode?m=>void openFileAction(m):undefined} onCardScrape={liveMode?openLiveScrape:undefined} onCardClearHistory={liveMode?m=>{const id=m.nativeData?.mediaId;if(!id)return;void live.clearHistory(id).then(()=>notify('已移出播放历史。')).catch(err=>notify(err instanceof Error?err.message:'移出历史失败'));}:undefined} onClearAllHistory={liveMode?()=>{void clearAllLiveHistory().then(res=>{live.reload();notify(`已清空 ${Number(res.cleared??0)} 条播放历史记录。`);}).catch(err=>notify(err instanceof Error?err.message:'清空历史失败'));}:undefined} onPlayQueue={liveMode?(list,shuffle)=>{const playable=list.filter(m=>m.fileState!=='missing'&&m.nativeData?.mediaId);if(!playable.length){notify('当前页面没有可播放的视频。');return;}const queue=shuffle?[...playable].sort(()=>Math.random()-0.5):playable;void live.startPlayQueue(queue);notify(shuffle?`已开始随机连播 ${queue.length} 部影片。`:`已开始顺序连播 ${queue.length} 部影片。`);}:undefined}/></div>
 {route.page==='detail'&&media&&<Detail media={media} privacy={privacy} actions={actions} back={back} onActor={a=>{setActor(a);go('actors');}} onBrowse={q=>{go('jav');setLibraryQueries(previous=>({...previous,jav:q}));}} onCopy={(txt,label)=>{void navigator.clipboard?.writeText(txt).then(()=>notify(`已复制${label}：${txt}`)).catch(()=>notify('无法写入剪贴板'));}} onTagClick={tag=>{go('all');setLibraryQueries(previous=>({...previous,all:tag}));}} onScrape={()=>setScrape(media)} seriesEpisodes={liveMode?liveSeriesEpisodes:undefined} onWatched={liveMode?m=>{if(detailItem?.id===m.id)setDetailItem(prev=>prev?{...prev,watched:!prev.watched}:prev);void live.toggleWatched(m).then(u=>{if(u&&detailItem?.id===u.id)setDetailItem(prev=>prev?{...prev,watched:u.watched,progress:u.progress}:prev);}).catch(err=>{if(detailItem?.id===m.id)setDetailItem(prev=>prev?{...prev,watched:m.watched}:prev);notify(err instanceof Error?err.message:'操作失败');});}:undefined} onRating={liveMode?(m,r)=>{const prevRating=m.nativeData?.userRating??null;if(detailItem?.id===m.id)setDetailItem(prev=>prev&&prev.nativeData?{...prev,nativeData:{...prev.nativeData,userRating:r}}:prev);void live.updateRating(m,r).then(u=>{if(u&&detailItem?.id===u.id)setDetailItem(prev=>prev&&prev.nativeData?{...prev,nativeData:{...prev.nativeData,userRating:u.nativeData?.userRating??r}}:prev);}).catch(err=>{if(detailItem?.id===m.id)setDetailItem(prev=>prev&&prev.nativeData?{...prev,nativeData:{...prev.nativeData,userRating:prevRating}}:prev);notify(err instanceof Error?err.message:'评分失败');});}:undefined} onBind={liveMode?m=>{setBindTarget(m);setBindRecord(null);setBindCoverAsset(null);setBindForm(bindFormFromMedia(m));}:undefined} onReingestSidecar={liveMode?m=>{const id=m.nativeData?.mediaId;if(!id)return;void reingestLiveSidecar(id).then(res=>{live.reload();notify(res.updated?'已重新读取同目录 .nfo 与本地封面。':'未在同目录检测到可用的 .nfo 或本地封面文件。');}).catch(err=>notify(err instanceof Error?err.message:'重读本地 .nfo 失败'));}:undefined} onLiveScrape={liveMode?m=>{const raw=m.mediaType==='jav'&&m.number?m.number:m.title;const javRec=recognizeQuery(raw,'jav');const isJav=m.mediaType==='jav'||javRec.kind==='jav-number'||javRec.kind==='fc2';setScrapeTargetMedia(m);setScrapeRequest({query:isJav&&javRec.kind!=='keyword'&&javRec.kind!=='invalid'?javRec.query:raw,mediaType:isJav?'jav':m.mediaType==='series'||m.mediaType==='anime'?m.mediaType:'movie',key:Date.now()});go('metadata');}:undefined} onResetCover={liveMode?m=>{const id=m.nativeData?.mediaId;if(!id)return;void live.resetCover(id).then(()=>notify('已恢复默认视频缩略图。')).catch(err=>notify(err instanceof Error?err.message:'恢复封面失败'));}:undefined} onSyncCover={liveMode?async(m,dataUrl)=>{const id=m.nativeData?.mediaId;if(!id)return;try{const converted=await toUploadableCoverDataUrl(dataUrl);if(!converted){notify('此图片格式无法转换为封面。');return;}await live.setCover(id,converted);notify('已用刮削封面替换媒体库封面。');}catch(err){notify(err instanceof Error?err.message:'替换封面失败');}}:undefined} onUploadCover={liveMode?async(m,dataUrl)=>{const id=m.nativeData?.mediaId;if(!id)return;try{const converted=await toUploadableCoverDataUrl(dataUrl);if(!converted){notify('所选图片格式无法转换为封面。');return;}await live.setCover(id,converted);notify('已上传并应用本地封面。');}catch(err){notify(err instanceof Error?err.message:'上传本地封面失败');}}:undefined} onRetryThumbnail={liveMode?m=>{const id=m.nativeData?.mediaId;if(!id)return;void retryLiveThumbnail(id).then(()=>{live.reload();notify('已重新加入缩略图抽帧队列。');}).catch(err=>notify(err instanceof Error?err.message:'重新抽帧失败'));}:undefined} onRevealFile={liveMode?m=>{const id=m.nativeData?.mediaId;if(!id)return;void runLiveMediaAction(id,'reveal').catch(err=>notify(err instanceof Error?err.message:'无法在资源管理器中定位文件'));}:undefined} onOpenFile={liveMode?m=>{const id=m.nativeData?.mediaId;if(!id)return;void runLiveMediaAction(id,'open').catch(err=>notify(err instanceof Error?err.message:'无法使用系统默认应用打开'));}:undefined} onAddTag={liveMode?(m,tag)=>{const id=m.nativeData?.mediaId;if(!id)return;const prevGenres=m.genres;if(detailItem?.id===m.id&&!prevGenres.includes(tag))setDetailItem(prev=>prev?{...prev,genres:[...prev.genres,tag]}:prev);void live.batchLibrary({media_ids:[id],add_tags:[tag]}).then(()=>notify(`已添加标签「${tag}」。`)).catch(err=>{if(detailItem?.id===m.id)setDetailItem(prev=>prev?{...prev,genres:prevGenres}:prev);notify(err instanceof Error?err.message:'添加标签失败');});}:undefined} onRemoveTag={liveMode?(m,tag)=>{const id=m.nativeData?.mediaId;if(!id)return;const prevGenres=m.genres;if(detailItem?.id===m.id)setDetailItem(prev=>prev?{...prev,genres:prev.genres.filter(g=>g!==tag)}:prev);void live.batchLibrary({media_ids:[id],remove_tags:[tag]}).then(()=>notify(`已移除标签「${tag}」。`)).catch(err=>{if(detailItem?.id===m.id)setDetailItem(prev=>prev?{...prev,genres:prevGenres}:prev);notify(err instanceof Error?err.message:'移除标签失败');});}:undefined} onClearHistory={liveMode?m=>{const id=m.nativeData?.mediaId;if(!id)return;const prevState={progress:m.progress,watched:m.watched,lastPlayed:m.lastPlayed,progressSeconds:m.nativeData?.progressSeconds??0};if(detailItem?.id===m.id)setDetailItem(prev=>prev?{...prev,progress:0,watched:false,lastPlayed:0,nativeData:prev.nativeData?{...prev.nativeData,progressSeconds:0}:prev.nativeData}:prev);void live.clearHistory(id).then(()=>notify('已清除播放进度与历史。')).catch(err=>{if(detailItem?.id===m.id)setDetailItem(prev=>prev?{...prev,progress:prevState.progress,watched:prevState.watched,lastPlayed:prevState.lastPlayed,nativeData:prev.nativeData?{...prev.nativeData,progressSeconds:prevState.progressSeconds}:prev.nativeData}:prev);notify(err instanceof Error?err.message:'清除历史失败');});}:undefined} onPlayNext={liveMode?m=>{const id=m.nativeData?.mediaId;if(!id)return;void live.playNext(id).then(ok=>{if(!ok)notify('当前剧集暂无下一集。');}).catch(err=>notify(err instanceof Error?err.message:'加载下一集失败'));}:undefined} onPlayAt={liveMode?(m,sec)=>{void live.startPlay(m,sec);}:undefined} onPlayReel={liveMode?entries=>{void live.startPlayBookmarkQueue(entries);notify(`已开始无损高光串烧（${entries.length} 个片段）。`);}:undefined} onOpenMediaId={liveMode?mediaId=>go('detail',`live:media:${mediaId}`):undefined} onFileAction={liveMode?openFileAction:undefined} onEdit={()=>{setEdit(media);setEditTitle(media.title);setEditOverview(media.overview);setEditExtra({originalTitle:media.originalTitle,localizedTitle:media.localizedTitle,director:media.director,...(media.mediaType==='jav'?{number:media.number,normalizedNumber:media.normalizedNumber,contentId:media.contentId,maker:media.maker,label:media.label,seriesName:media.seriesName,releaseDate:media.releaseDate,studio:media.studio,subtitleInfo:media.subtitleInfo.join(' / ')}:{})});}} onEpisode={(id,watched)=>{if(media.mediaType==='series'||media.mediaType==='anime'){media.seasons.flatMap(s=>s.episodes).filter(e=>e.id===id).forEach(e=>{e.watched=!watched;});refresh();}}}/>}
 {route.page==='detail'&&media&&(()=>{const relList=(liveMode?liveRelatedItems:items.filter(m=>m.id!==media.id&&m.mediaType===media.mediaType)).slice(0,8);return relList.length>0?<section className="home-section"><SectionTitle title={liveMode&&liveRelatedLabel?liveRelatedLabel:media.mediaType==='jav'?'相关系列与作品':'更多相似推荐'}/>{liveMode&&relList.some(r=>r.nativeData?.relatedReason)?<div className={cardOrientation==='landscape'?'landscape-row':'poster-row'}>{relList.map(m=><div key={m.id} style={{display:'flex',flexDirection:'column',gap:4}}><MediaCard media={m} privacy={privacy} landscape={cardOrientation==='landscape'} onOpen={()=>actions.open(m)} onPlay={()=>actions.play(m)} onPlayAt={actions.playAt?sec=>actions.playAt!(m,sec):undefined} onFavorite={()=>actions.favorite(m)} onPlaylist={()=>actions.playlist(m)} moreItems={homeCardMore(m)} onOpenExternal={()=>openExternal(m)}/>{m.nativeData?.relatedReason&&<span style={{fontSize:11,color:'var(--muted)',padding:'0 4px',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}} title={m.nativeData.relatedReason}>✦ {m.nativeData.relatedReason}</span>}</div>)}</div>:cards(relList)}</section>:null;})()}
 {route.page==='player'&&media&&<Player key={episodeId||media.id} preferences={playbackPreferences} startPlaying={autoStart} media={episodeId?previewEpisodeQueue(media).find(episode=>episode.id===episodeId)??media:media} queue={episodeId?previewEpisodeQueue(media):currentList?.ids.includes(media.id)?currentList.ids.flatMap(id=>{const m=catalog.detail(id);return m?[m]:[];}):items.filter(m=>m.fileState==='online').slice(0,20)} privacy={privacy} onBack={back} onPlay={(next,start=false)=>{setAutoStart(start);if(episodeId)setEpisodeId(next.id);else setRoute({page:'player',id:next.id});}} onProgress={progress=>{if(episodeId&&(media.mediaType==='series'||media.mediaType==='anime')){const episode=media.seasons.flatMap(season=>season.episodes).find(episode=>episode.id===episodeId);if(episode){episode.progress=progress;episode.watched=progress>=95;}}else{media.progress=progress;media.lastPlayed=Date.now();}refresh();}} notify={notify}/>}
 <div hidden={route.page!=='metadata'}>{(route.page==='metadata'||visitedPages.metadata)&&(liveMode?<ScraperWorkspace embedded active={route.page==='metadata'} initialSearch={scrapeRequest} initialBatch={scrapeBatchRequest} targetMediaLabel={scrapeTargetMedia?.title} resolveTargetLabel={q=>lookupBatchTarget(q)?.title??''} onClearTargetMedia={()=>setScrapeTargetMedia(null)} boundKeys={boundKeys} onBatchBindRecords={async records=>{let bound=0,skipped=0;const norm=(s:string)=>s.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]+/g,'');for(const record of records){const form=bindFormFromRecord(record);const rawNum=(form.number||(typeof record.fields.normalizedNumber==='string'?record.fields.normalizedNumber:'')).trim();const rawTitle=typeof record.fields.title==='string'?record.fields.title.trim():'';const searchKey=rawNum||rawTitle;if(!searchKey){skipped++;continue;}const res=await live.queryMedia({q:searchKey,page:1,page_size:20,sort:'added'},new AbortController().signal).catch(()=>({items:[] as Media[]}));const numNorm=rawNum.replace(/[^A-Za-z0-9]/g,'').toUpperCase();const titleNorm=norm(rawTitle);const matched=res.items.find(m=>{if(numNorm&&numNorm.length>=4){const mCode=(m.filename+' '+m.title).replace(/[^A-Za-z0-9]/g,'').toUpperCase();if(mCode.includes(numNorm))return true;}return Boolean(titleNorm.length>=3&&(norm(m.title)===titleNorm||norm(m.filename).includes(titleNorm)));});if(!matched){skipped++;continue;}try{const saved=await live.bindCatalog(matched,buildBindCatalogPayload(matched,form,record));const genres=extractRecordGenres(record);const mediaId=matched.nativeData?.mediaId;if(genres.length&&mediaId)await live.batchLibrary({media_ids:[mediaId],add_tags:genres}).catch(()=>{});if(mediaId){await syncScrapedCoverToLive(record,mediaId,live.setCover);await syncScrapedGalleryToLive(record,mediaId);}if(saved)await syncScrapedActorPortraits(record,saved);bound++;}catch{skipped++;}}if(bound>0)live.reload();return {bound,skipped};}} onBindToLibrary={async(record,autoBind,taskQuery)=>{const cover=record.assets.find(a=>a.role==='backdrop')??record.assets.find(a=>a.role==='poster')??record.assets[0];const form=bindFormFromRecord(record);const bindOne=async(target:Media)=>{const bound=await live.bindCatalog(target,buildBindCatalogPayload(target,form,record));const genres=extractRecordGenres(record);const mediaId=target.nativeData?.mediaId;if(genres.length&&mediaId)await live.batchLibrary({media_ids:[mediaId],add_tags:genres}).catch(()=>{});if(mediaId){await syncScrapedCoverToLive(record,mediaId,live.setCover);await syncScrapedGalleryToLive(record,mediaId);}if(bound&&(await syncScrapedActorPortraits(record,bound))>0)live.reload();};const autoTarget=scrapeTargetMedia??(taskQuery?lookupBatchTarget(taskQuery):undefined);if(autoBind&&autoTarget){try{await bindOne(autoTarget);setLastScrapedMedia(autoTarget);notify(`已收录并自动绑定到「${autoTarget.title}」。`);if(scrapeTargetMedia&&autoTarget.id===scrapeTargetMedia.id)setScrapeTargetMedia(null);}catch(err){notify(err instanceof Error?err.message:'自动绑定失败');}return;}const searchKey=form.number||(typeof record.fields.title==='string'?record.fields.title:'');let matched:Media|undefined=scrapeTargetMedia??undefined;let queried:Media[]=[];if(!matched&&searchKey){const res=await live.queryMedia({q:searchKey,page:1,page_size:20,sort:'added'},new AbortController().signal).catch(()=>({items:[] as Media[]}));queried=res.items;const needle=(form.number||searchKey).toLowerCase();matched=queried.find(m=>m.title.toLowerCase().includes(needle)||m.filename.toLowerCase().includes(needle))??queried[0];}const fallback=matched??live.items[0];if(!fallback){notify('媒体库暂无可绑定的视频，请先添加并扫描目录。');return;}setBindTarget(fallback);setBindRecord(record);setBindCandidates(queried.length?queried:live.items);setBindSearch(matched?searchKey:'');setBindAutoMatched(Boolean(matched));setBindCoverAsset(cover?{recordId:record.id,assetId:cover.id}:null);setApplyBindCover(Boolean(cover));setBindForm(form);}}/>:<Metadata catalog={catalog} items={items} tasks={tasks} setTasks={setTasks} onSearch={setScrape} privacy={privacy}/>)}</div>
 <div hidden={route.page!=='management'}>{(route.page==='management'||visitedPages.management)&&(liveMode?<LiveManagementPanel active={route.page==='management'} roots={live.roots} rootPerms={live.rootPerms} scan={live.scan} revision={live.revision} onAddRoot={live.addRoot} onStartScan={live.startScan} onPauseScan={live.pauseScan} onResumeScan={live.resumeScan} onCancelScan={live.cancelScan} onClearScanErrors={live.clearScanErrors} onRetryScanErrors={live.retryScanErrors} onRelocateRoot={live.relocateRoot} onRemoveRoot={live.removeRoot} onSetPermission={live.setPermission} onReload={live.reload} onOpenMedia={mediaId=>go('detail',`live:media:${mediaId}`)} onExploreQuery={q=>{go('all');setLibraryQueries(prev=>({...prev,all:q}));}} onExploreNoSubtitles={()=>{setActor(null);go('all');setPendingSmartPreset({preset:{id:'builtin-no-subtitles',name:'无外挂字幕',category:'all',query:'',mediaKind:'',resolution:'',genre:'',watch:'',subtitles:'no',ratingFilter:'',hdrOnly:'',status:'',actor:'',maker:'',label:'',series:'',date:'',format:'',durationBand:'',sort:'added',direction:'desc'},key:Date.now()});notify('已筛选全部无外挂字幕作品，可进入详情使用联网搜字幕或离线 AI 生成。');}} onBatchScrape={itemsList=>batch(itemsList.map(m=>m.id),'metadata',itemsList)} notify={notify}/>:<Management playlists={playlists} key={count} onIndex={(id,action)=>{if(action==='forget')catalog.removeMissing(id);else if(action==='delete')catalog.purgeRecycled(id);else catalog.renewIdentity(id);setPlaylists(ps=>ps.map(p=>({...p,ids:p.ids.filter(x=>x!==id)})));refresh();}} onRestore={(snapshot,playlistSnapshot)=>{catalog.restore(snapshot);setPlaylists(playlistSnapshot.map(p=>({...p,ids:p.ids.filter(id=>snapshot.some(m=>m.id===id))})));refresh();}} items={items} onChange={(id,changes)=>{const m=catalog.detail(id);if(m)Object.assign(m,changes);refresh();}} notify={notify} privacy={privacy}/>)}</div>
 <div hidden={route.page!=='snapshots'}>{(route.page==='snapshots'||visitedPages.snapshots)&&<Snapshots privacy={privacy}/>}</div>
 <div hidden={route.page!=='settings'}>{(route.page==='settings'||visitedPages.settings)&&<Settings liveMode={liveMode} defaultStartPage={defaultStartPage} setDefaultStartPage={liveMode?setDefaultStartPage:undefined} autoScanOnStart={autoScanOnStart} setAutoScanOnStart={liveMode?setAutoScanOnStart:undefined} autoCheckUpdates={autoCheckUpdates} setAutoCheckUpdates={liveMode?setAutoCheckUpdates:undefined} availableUpdateVersion={silentUpdateInfo?.version||''} onOpenAvailableUpdate={silentUpdateInfo?()=>setUpdateModal(silentUpdateInfo):undefined} onExportBackup={liveMode?full=>void live.exportBackup(full).then(res=>{if(!res.cancelled)notify('媒体库备份已导出。');}).catch(err=>notify(err instanceof Error?err.message:'导出备份失败')):undefined} onRestoreBackup={liveMode?()=>void live.restoreBackup().then(res=>{if(!res.cancelled)notify('媒体库备份已恢复。');}).catch(err=>notify(err instanceof Error?err.message:'恢复备份失败')):undefined} onCheckUpdates={liveMode?()=>void live.checkUpdates().then(res=>{const st=typeof res.status==='string'?res.status:'';const ver=typeof res.version==='string'?res.version:'';if(st==='available'||st==='pending'){const downloads=Array.isArray(res.downloads)?res.downloads.flatMap(d=>{if(!d||typeof d!=='object'||Array.isArray(d))return [];const o=d as Record<string,unknown>;return typeof o.filename==='string'?[{format:typeof o.format==='string'?o.format:'',filename:o.filename,bytes:typeof o.bytes==='number'?o.bytes:0,...(typeof o.sha256==='string'?{sha256:o.sha256}:{})}]:[];}):[];const rawNotes=typeof res.notes==='string'?res.notes.replace(/<!--[\s\S]*?-->/g,'').trim():'';const info:UpdateModalInfo={status:st,version:ver,tag:typeof res.tag==='string'?res.tag:`v${ver}`,publishedAt:typeof res.published_at==='string'?res.published_at:'',notes:rawNotes,downloads};setSilentUpdateInfo(st==='available'?info:null);setUpdateModal(info);}else if(st==='unpublished'){notify('暂未检测到正式发布记录。');}else{setSilentUpdateInfo(null);notify(ver?`当前已是最新版本（v${ver}）。`:'当前已是最新版本。');}}).catch(err=>notify(err instanceof Error?err.message:'检查更新失败')):undefined} playback={playbackPreferences} homePinned={pinnedFeature?(featurePool.find(media=>media.id===pinnedFeature)?.title||'不可用的作品'):''} onHomeUnpin={()=>{setPinnedFeature('');setFeatureId('');}} homeExcludeJav={homeExcludeJav} setHomeExcludeJav={setHomeExcludeJav} homeRotation={homeRotation} setHomeRotation={setHomeRotation} theme={theme} setTheme={setTheme} privacy={privacy} setPrivacy={setPrivacy} reduced={reduced} setReduced={setReduced} count={count} setCount={n=>{setCount(n);setTasks([]);setPlaylists([{id:'list-1',name:'周末的放映室',ids:['preview-0','preview-4','preview-8']}]);notify(`已生成 ${n} 条独立合成数据。`);}} notify={notify}/>}</div>
 {route.page==='actors'&&<>{actor?(()=>{const allActorWorks=liveMode?liveActorItems:items.filter(m=>m.cast.some(a=>a.id===actor.id));const totalMins=Math.round(allActorWorks.reduce((s,m)=>s+(m.duration||0),0));const favCount=allActorWorks.filter(m=>m.favorite).length;const watchedCount=allActorWorks.filter(m=>m.watched).length;const ratedWorks=allActorWorks.map(m=>m.nativeData?.userRating).filter((r):r is number=>typeof r==='number'&&r>0);const avgRating=ratedWorks.length?ratedWorks.reduce((a,b)=>a+b,0)/ratedWorks.length:0;const yearMap=new Map<number,number>();allActorWorks.forEach(m=>{if(m.year&&m.year>1900)yearMap.set(m.year,(yearMap.get(m.year)??0)+1);});const actorYears=Array.from(yearMap.entries()).sort((a,b)=>b[0]-a[0]);const actorWorks=allActorWorks.filter(m=>(actorYearFilter?m.year===actorYearFilter:true)&&(!actorCostarFilter||m.cast.some(a=>a.name===actorCostarFilter))&&(actorWorksFilter==='favorite'?m.favorite:actorWorksFilter==='unwatched'?!m.watched:actorWorksFilter==='4k'?['4K','8K'].includes(m.technical.resolution):true)).sort((a,b)=>actorWorksSort==='name'?a.title.localeCompare(b.title,'zh-CN'):actorWorksSort==='duration'?(b.duration||0)-(a.duration||0):actorWorksSort==='rating'?(b.nativeData?.userRating??b.rating??0)-(a.nativeData?.userRating??a.rating??0):(b.added||0)-(a.added||0));const unwatchedActorWorks=allActorWorks.filter(m=>!m.watched&&m.fileState!=='missing'&&m.nativeData?.mediaId);const liveActorId=liveMode&&actor.id.startsWith('live:actor:')?Number(actor.id.slice('live:actor:'.length)):0;return <div className="actor-detail-stage"><div className="actor-back-bar"><Button onClick={()=>{setActorYearFilter(null);setActor(null);}}><ArrowLeft size={16}/>全部演员</Button><div className="actions">{liveMode&&allActorWorks.length>0&&<Button onClick={async()=>{const ids=allActorWorks.map(m=>m.nativeData?.mediaId).filter((id):id is number=>typeof id==='number'&&id>0);if(!ids.length)return;try{const plName=`${actor.name} · 作品集`;await live.createPlaylistWithItems(plName,ids);notify(`已创建片单「${plName}」（共 ${ids.length} 部作品）。`);}catch(err){notify(err instanceof Error?err.message:'生成演员片单失败');}}}><ListVideo size={14}/>生成演员片单</Button>}{liveActorId>0&&<><Button disabled={syncingPortraits} onClick={async()=>{if(syncingPortraits||!window.cinemaScraper)return;setSyncingPortraits(true);try{const res=await window.cinemaScraper.command({op:'fetch-actor-portrait',name:actor.name,aliases:actor.aliases,category:actor.category,source:actorPortraitSource}) as {dataUrl?:unknown;provider?:unknown;reason?:unknown}|null;const converted=res&&typeof res.dataUrl==='string'&&res.dataUrl?await toUploadableCoverDataUrl(res.dataUrl):null;if(converted){await setLiveActorPortrait(liveActorId,converted);setActor(prev=>prev?{...prev,portrait:converted}:prev);live.reload();notify(`已从 ${String(res?.provider||actorPortraitSource).toUpperCase()} 获取「${actor.name}」头像。`);}else{notify(`未获取到「${actor.name}」头像：${String(res?.reason||'未找到匹配结果')}`);}}catch(err){notify(err instanceof Error?err.message:'刮削演员头像失败');}finally{setSyncingPortraits(false);}}}><RefreshCw size={14} className={syncingPortraits?'icon-spin':''}/>{syncingPortraits?'刮削头像中…':'刮削头像'}</Button><Button onClick={()=>{setActorBioDraft(actor.biography||'');setEditingActorBio(v=>!v);}}>{editingActorBio?'取消编辑':'编辑简介'}</Button><Button onClick={()=>setMergeActorOpen(true)}>合并重复演员</Button></>}{allActorWorks.length>0&&<Button onClick={()=>{const targetCat=actor.category==='jav'?'jav':'all';go(targetCat);setLibraryQueries(prev=>({...prev,[targetCat]:actor.name}));}}>在媒体库查看<ArrowUpRight size={14}/></Button>}</div></div><section className="actor-profile actor-profile-hero panel">{actor.portrait&&!(privacy&&actor.category==='jav')&&<img className="actor-hero-ambient" src={actor.portrait} alt="" aria-hidden="true" decoding="async"/>}{liveActorId>0?<label className="actor-avatar-upload actor-portrait-frame" title="点击更换演员头像"><ActorAvatar name={actor.name} portrait={actor.portrait} alt="演员头像" privateImage={privacy&&actor.category==='jav'} large/><span className="actor-avatar-overlay"><ImagePlus size={20}/><span>更换头像</span></span><input type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label="上传演员头像" onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;const reader=new FileReader();reader.onload=async()=>{if(typeof reader.result!=='string')return;try{const converted=await toUploadableCoverDataUrl(reader.result);if(!converted){notify('所选图片格式无法转换为头像。');return;}await setLiveActorPortrait(liveActorId,converted);setActor(prev=>prev?{...prev,portrait:converted}:prev);live.reload();notify('已更新演员头像。');}catch(err){notify(err instanceof Error?err.message:'上传演员头像失败');}};reader.readAsDataURL(file);}}/></label>:<div className="actor-portrait-frame"><ActorAvatar name={actor.name} portrait={actor.portrait} alt={liveMode?'演员头像':'原创人物占位'} privateImage={privacy&&actor.category==='jav'} large/></div>}<div className="actor-profile-body"><div className="actor-profile-head"><h2>{actor.name}</h2><div className="actor-stats-row"><Badge>{actor.category==='jav'?'JAV 演员':'通用影视演员'}</Badge><Badge>{allActorWorks.length} 部作品</Badge>{allActorWorks.length>0&&<Badge tone={watchedCount===allActorWorks.length?'green':undefined}>已看 {watchedCount}/{allActorWorks.length}</Badge>}{avgRating>0&&<Badge tone="amber">均分 {avgRating.toFixed(1)} ★</Badge>}{totalMins>0&&<Badge>{totalMins>=60?`${(totalMins/60).toFixed(1)} 小时`:`${totalMins} 分钟`}</Badge>}{favCount>0&&<Badge tone="amber">{favCount} 部已收藏</Badge>}</div></div>{editingActorBio&&liveActorId>0?<form className="actor-bio-edit" onSubmit={async e=>{e.preventDefault();try{await updateLiveActor(liveActorId,{biography:actorBioDraft});setActor(prev=>prev?{...prev,biography:actorBioDraft.trim()}:prev);setEditingActorBio(false);live.reload();notify('已保存演员简介。');}catch(err){notify(err instanceof Error?err.message:'保存演员简介失败');}}}><textarea rows={3} maxLength={4000} value={actorBioDraft} onChange={e=>setActorBioDraft(e.target.value)} placeholder="输入演员简介或备注…"/><div className="actions"><Button className="primary" type="submit">保存简介</Button><Button type="button" onClick={()=>setEditingActorBio(false)}>取消</Button></div></form>:<p className="actor-bio-text">{actor.biography||'暂无简介，可点击右上角「编辑简介」补充人物资料。'}</p>}<div className="actor-alias-section"><div className="tag-row"><span className="actor-alias-label">别名</span>{(()=>{const allAliases=[...actor.aliases,...Object.entries(aliasMap).filter(([,id])=>id===actor.id).map(([al])=>al)];return allAliases.length?allAliases.map(al=><span className="tag-chip" key={al}><span>{al}</span><button type="button" aria-label={`移除别名 ${al}`} title={`移除别名 ${al}`} onClick={async()=>{if(liveActorId>0){const next=actor.aliases.filter(x=>x!==al);try{await updateLiveActor(liveActorId,{aliases:next});setActor(prev=>prev?{...prev,aliases:next}:prev);live.reload();notify(`已移除别名「${al}」。`);}catch(err){notify(err instanceof Error?err.message:'移除别名失败');}}else{setAliasMap(prev=>{const next={...prev};delete next[al];return next;});setActor(prev=>prev?{...prev,aliases:prev.aliases.filter(x=>x!==al)}:prev);notify(`已移除别名「${al}」。`);}}}><X size={12}/></button></span>):<span className="muted-inline">暂无别名</span>;})()}</div>{(!liveMode||liveActorId>0)&&<form className="actor-alias-form" onSubmit={async e=>{e.preventDefault();const nextAlias=alias.trim();if(!nextAlias)return;if(liveActorId>0){try{const updatedAliases=await live.addActorAlias(liveActorId,nextAlias);setActor(prev=>prev?{...prev,aliases:updatedAliases}:prev);setAlias('');notify('已保存演员别名。');}catch(err){notify(err instanceof Error?err.message:'保存演员别名失败');}return;}setAliasMap(a=>({...a,[nextAlias]:actor.id}));setAlias('');notify('预览演员别名已归一。');}}><input aria-label="新别名" value={alias} required maxLength={60} onChange={e=>setAlias(e.target.value)} placeholder="输入别名以归一到此演员"/><Button type="submit">归一到此演员</Button></form>}</div>{actor.sourceRecords.length>0&&<div className="actor-sources-strip">{actor.sourceRecords.map(s=><Badge key={s.provider}>{s.provider} · {s.name}</Badge>)}</div>}</div></section>{liveMode&&liveActorCostars.length>0&&<section className="actor-costars-section"><SectionTitle title={`高频合作演员 (${liveActorCostars.length})`}><Button aria-pressed={actorCostarGraphOpen} onClick={()=>setActorCostarGraphOpen(v=>!v)}>{actorCostarGraphOpen?'切换胶囊列表':'合作关系星图'}</Button></SectionTitle>{actorCostarGraphOpen?<ActorCostarGraph actorName={actor.name} actorPortrait={actor.portrait} actorCategory={actor.category} costars={liveActorCostars} privacy={privacy} selectedCostarName={actorCostarFilter} onSelectCostar={setActorCostarFilter} onNavigateCostar={cs=>{setActorCostarFilter('');setActorYearFilter(null);const matched=liveActors.find(a=>a.id===`live:actor:${cs.id}`);if(matched)setActor(matched);else setActor({id:`live:actor:${cs.id}`,name:cs.name,category:cs.category,aliases:[],portrait:cs.portrait,biography:'',sourceRecords:[]});}}/>:<div className="home-actors-strip">{liveActorCostars.map(cs=><button type="button" className="home-actor-pill" key={cs.id} title={`${cs.name} · 合作 ${cs.sharedCount} 部`} onClick={()=>{setActorCostarFilter('');setActorYearFilter(null);const matched=liveActors.find(a=>a.id===`live:actor:${cs.id}`);if(matched)setActor(matched);else setActor({id:`live:actor:${cs.id}`,name:cs.name,category:cs.category,aliases:[],portrait:cs.portrait,biography:'',sourceRecords:[]});}}><span className="home-actor-avatar"><ActorAvatar name={cs.name} portrait={cs.portrait} alt={cs.name} privateImage={privacy&&cs.category==='jav'}/></span><strong>{cs.name}</strong><small>合作 {cs.sharedCount} 部</small></button>)}</div>}</section>}<SectionTitle title={`关联作品 (${actorWorks.length})`}><div className="actor-works-controls">{([['all','全部'],['unwatched','未看'],['4k','4K'],['favorite','已收藏']] as const).map(([v,t])=><Button key={v} aria-pressed={actorWorksFilter===v} onClick={()=>setActorWorksFilter(v)}>{t}</Button>)}{actorYears.length>1&&<Button aria-pressed={actorTimelineMode} onClick={()=>setActorTimelineMode(v=>!v)}>{actorTimelineMode?'网格视图':'年份时间线'}</Button>}{liveMode&&unwatchedActorWorks.length>0&&<Button className="primary" onClick={()=>{void live.startPlayQueue(unwatchedActorWorks);notify(`已开始连播「${actor.name}」的 ${unwatchedActorWorks.length} 部未看作品。`);}}><Play size={14} fill="currentColor"/>连播未看 ({unwatchedActorWorks.length})</Button>}<select aria-label="演员作品排序" value={actorWorksSort} onChange={e=>setActorWorksSort(e.target.value as 'added'|'name'|'duration'|'rating')}><option value="added">最近添加</option><option value="name">按名称</option><option value="duration">按时长</option><option value="rating">按评分</option></select></div></SectionTitle>{actorYears.length>1&&<div className="insights-chip-list" role="group" aria-label="按发行年份筛选" style={{marginBottom:'12px'}}><button type="button" className="insights-chip" aria-pressed={actorYearFilter===null} onClick={()=>setActorYearFilter(null)}>全部年份</button>{actorYears.map(([yr,cnt])=><button key={yr} type="button" className="insights-chip" aria-pressed={actorYearFilter===yr} onClick={()=>setActorYearFilter(prev=>prev===yr?null:yr)}>{yr} <span>{cnt}</span></button>)}</div>}{actorWorks.length?(actorTimelineMode?(()=>{const grouped=new Map<string,Media[]>();actorWorks.forEach(m=>{const k=m.year&&m.year>1900?String(m.year):'未知年份';const list=grouped.get(k)??[];list.push(m);grouped.set(k,list);});const groups=Array.from(grouped.entries()).sort((a,b)=>a[0]==='未知年份'?1:b[0]==='未知年份'?-1:Number(b[0])-Number(a[0]));return <div className="stack" style={{gap:18}}>{groups.map(([yr,list])=><section key={yr}><div style={{display:'flex',alignItems:'center',gap:10,marginBottom:10}}><Badge tone="green">{yr}</Badge><span className="muted-inline">{list.length} 部作品</span></div>{cards(list.slice(0,24))}</section>)}</div>;})():cards(actorWorks.slice(0,48))):<Empty title="当前筛选无匹配作品">切换上方筛选条件查看该演员的全部作品。</Empty>}</div>;})():(()=>{const noPortraitCount=liveActors.filter(a=>!a.portrait).length;return <div className="actors-stage"><div className="actor-toolbar"><div className="actor-toolbar-group"><div className="tabs actor-filter-bar">{[['all','全部演员'],['jav','JAV 演员'],['general','影视演员']].map(([id,label])=><Button key={id} aria-pressed={actorType===id} onClick={()=>setActorType(id)}>{label}</Button>)}</div><div className="tabs actor-filter-bar">{([['count','按作品数'],...(liveMode?[['unwatched','有未看'],['recent','最近更新']] as const:[]),['name','按姓名'],['no-portrait',noPortraitCount>0?`缺头像 (${noPortraitCount})`:'缺头像']] as const).map(([id,label])=><Button key={id} aria-pressed={actorSort===id} onClick={()=>setActorSort(id)}>{label}</Button>)}</div></div>{liveMode&&<div className="actor-toolbar-tools"><select aria-label="演员头像默认刮削源" title="演员头像默认刮削源" value={actorPortraitSource} disabled={syncingPortraits} onChange={e=>{const next=e.target.value as 'auto'|'gfriends'|'avbase'|'javbus'|'tmdb';setActorPortraitSource(next);if(window.cinemaScraper)void window.cinemaScraper.command({op:'actor-portrait-source',source:next}).then(()=>notify(`演员头像默认刮削源已设为 ${next==='auto'?'自动':next.toUpperCase()}。`)).catch(err=>notify(err instanceof Error?err.message:'保存默认源失败'));}}><option value="auto">头像源：自动</option><option value="gfriends">头像源：Gfriends</option><option value="avbase">头像源：AVBase</option><option value="javbus">头像源：JavBus</option><option value="tmdb">头像源：TMDB</option></select>{noPortraitCount>0&&<Button className="primary" disabled={syncingPortraits} onClick={async()=>{if(syncingPortraits||!window.cinemaScraper)return;const missing=liveActors.filter(a=>!a.portrait&&a.id.startsWith('live:actor:'));if(!missing.length)return;portraitCancelRef.current=false;setSyncingPortraits(true);const providers:Record<string,number>={};setPortraitBatch({done:0,total:missing.length,synced:0,skipped:0,currentName:missing[0].name,providers:{}});try{let synced=0,skipped=0,done=0,lastReason='';for(const a of missing){if(portraitCancelRef.current)break;setPortraitBatch({done,total:missing.length,synced,skipped,currentName:a.name,providers:{...providers}});const aid=Number(a.id.slice('live:actor:'.length));if(!Number.isSafeInteger(aid)||aid<=0){done++;skipped++;continue;}const res=await window.cinemaScraper.command({op:'fetch-actor-portrait',name:a.name,aliases:a.aliases,category:a.category,source:actorPortraitSource}).catch(()=>null) as {dataUrl?:unknown;provider?:unknown;reason?:unknown}|null;const converted=res&&typeof res.dataUrl==='string'&&res.dataUrl?await toUploadableCoverDataUrl(res.dataUrl):null;if(converted){await setLiveActorPortrait(aid,converted).catch(()=>{});synced++;const prov=typeof res?.provider==='string'&&res.provider?res.provider.toUpperCase():actorPortraitSource.toUpperCase();providers[prov]=(providers[prov]??0)+1;}else{skipped++;if(res&&typeof res.reason==='string'&&res.reason)lastReason=res.reason;}done++;setPortraitBatch({done,total:missing.length,synced,skipped,currentName:a.name,providers:{...providers}});}if(synced>0){live.reload();const summary=Object.entries(providers).map(([k,v])=>`${k} ${v}`).join(' · ');notify(`${portraitCancelRef.current?'已停止批量抓图，':''}共补全 ${synced} 位演员头像${summary?`（${summary}）`:''}。`);}else if(portraitCancelRef.current){notify('已停止批量抓图。');}else{notify(lastReason?`暂未获取到可用头像（${lastReason}）；可切换默认源或点击演员手动上传。`:'未找到可匹配头像，可切换默认源或点击演员手动上传。');}}catch(err){notify(err instanceof Error?err.message:'刮削演员头像失败');}finally{setSyncingPortraits(false);setPortraitBatch(null);}}}><RefreshCw size={14} className={syncingPortraits?'icon-spin':''}/>{syncingPortraits?'刮削头像中…':`刮削缺失头像 (${noPortraitCount})`}</Button>}<Button disabled={syncingPortraits} onClick={async()=>{if(syncingPortraits)return;setSyncingPortraits(true);try{const res=await importLiveActorPortraits();if(res.cancelled)return;const matched=Number(res.matched??0),totalFiles=Number(res.totalFiles??0);if(matched>0){live.reload();notify(`已从本地文件夹匹配导入 ${matched} 位演员头像（共扫描 ${totalFiles} 张图片）。`);}else{notify(totalFiles?`扫描了 ${totalFiles} 张图片，但未匹配到当前库内演员名或别名。`:'所选文件夹中没有可用的 JPG/PNG 头像图片。');}}catch(err){notify(err instanceof Error?err.message:'导入本地头像失败');}finally{setSyncingPortraits(false);}}}><ImagePlus size={14}/>导入本地头像库</Button></div>}</div>{portraitBatch&&<div className="panel actor-batch-progress" role="status" aria-live="polite"><div className="actor-batch-head"><div><strong>正在补全演员头像 · {portraitBatch.done} / {portraitBatch.total}</strong><small>当前：{portraitBatch.currentName} · 命中 {portraitBatch.synced} · 未命中 {portraitBatch.skipped}</small></div><div className="actions">{Object.entries(portraitBatch.providers).map(([prov,cnt])=><Badge key={prov} tone="green">{prov} {cnt}</Badge>)}<Button className="danger" onClick={()=>{portraitCancelRef.current=true;}}>停止</Button></div></div><progress max={Math.max(1,portraitBatch.total)} value={portraitBatch.done} aria-label="批量补全头像进度"/></div>}<div className="actor-summary-strip"><span>共 {visibleActors.length} 位演员{actorLetter?` · 首字母 ${actorLetter}`:''}{actorQuery.trim()?`（匹配「${actorQuery.trim()}」）`:''}</span>{liveMode&&noPortraitCount>0&&<span className="muted-inline">· 仍有 {noPortraitCount} 位待补全头像</span>}</div>{actorBase.length>12&&<div className="insights-chip-list" role="group" aria-label="演员首字母快速索引" style={{marginBottom:'10px'}}><button type="button" className="insights-chip" aria-pressed={!actorLetter} onClick={()=>setActorLetter('')}>全部</button>{'ABCDEFGHIJKLMNOPQRSTUVWXYZ#'.split('').map(ch=>{const has=actorAvailableLetters.has(ch);return <button key={ch} type="button" className="insights-chip" disabled={!has&&actorLetter!==ch} aria-pressed={actorLetter===ch} style={{minWidth:'28px',justifyContent:'center',padding:'2px 6px',opacity:has||actorLetter===ch?1:0.35}} onClick={()=>setActorLetter(prev=>prev===ch?'':ch)}>{ch}</button>;})}</div>}{!visibleActors.length&&<Empty title="没有找到演员">试试姓名、已归一的别名或切换筛选条件。</Empty>}{(()=>{const actorPages=Math.max(1,Math.ceil(visibleActors.length/48));const curActorPage=Math.min(actorPage,actorPages);const actorSlice=visibleActors.slice((curActorPage-1)*48,curActorPage*48);return <><div className="actor-grid">{actorSlice.map(a=>{const workCount=liveMode&&typeof (a as {mediaCount?:number}).mediaCount==='number'?(a as {mediaCount?:number}).mediaCount:items.filter(m=>m.cast.some(p=>p.id===a.id)).length;return <button className="actor-tile panel" key={a.id} onClick={()=>{setActorWorksFilter('all');setActor(a);}}><div className="actor-tile-avatar"><ActorAvatar name={a.name} portrait={a.portrait} alt={liveMode?'演员头像':'原创人物占位'} privateImage={privacy&&a.category==='jav'}/></div><div className="actor-tile-info"><h3>{a.name}</h3>{a.aliases.length>0&&<p title={a.aliases.join(' / ')}>{a.aliases.join(' / ')}</p>}</div><div className="actor-tile-meta"><Badge>{a.category==='jav'?'JAV':'影视'}</Badge><span>{workCount} 部作品{liveMode&&(a.unwatchedCount??0)>0?` · ${a.unwatchedCount} 未看`:''}</span></div></button>;})}</div><FloatingPagination page={curActorPage} pages={actorPages} total={visibleActors.length} pageSize={48} visibleCount={actorSlice.length} label="演员分页" prevLabel="上一页演员" nextLabel="下一页演员" onPageChange={p=>{setActorPage(p);window.scrollTo(0,0);}}/></>;})()}</div>;})()}</>}
 {route.page==='playlists'&&<Playlists lists={playlists} setLists={setPlaylists} selectedId={listId} onSelect={setListId} items={liveMode?live.playlistItems:items} actions={actions} privacy={privacy} smartPresets={liveMode?allSmartPresets:[]} onOpenSmartPreset={liveMode?preset=>{setActor(null);go(preset.category||'all');setPendingSmartPreset({preset,key:Date.now()});}:undefined} liveOps={liveMode?{create:name=>live.createPlaylist(name),rename:(id,name)=>live.renamePlaylist(id,name),remove:id=>live.removePlaylist(id),removeItems:(id,mediaIds)=>live.removePlaylistItems(id,mediaIds),reorder:(id,mediaIds)=>live.reorderPlaylist(id,mediaIds),playQueue:q=>void live.startPlayQueue(q),exportList:async(id,name,format)=>{const res=await exportLivePlaylist(id,name,format);if(!res.cancelled)notify(`已导出片单「${name}」（${Number(res.count??0)} 部）至 ${String(res.path??'')}`);},importList:async()=>{const res=await importLivePlaylist();if(res.cancelled)return;live.reload();if(typeof res.id==='number')setListId(String(res.id));const skipped=Number(res.skipped??0);notify(`已导入片单「${String(res.name??'导入片单')}」（匹配 ${Number(res.matched??0)} 部${skipped?`，未命中 ${skipped} 项`:''}）`);},openBookmarks:()=>setBookmarksOpen(true),onError:notify}:undefined}/>}
 </Suspense>
 </main></div>
 {liveMode&&live.playback&&!live.playback.pip&&(()=>{const dockMedia=live.items.find(x=>x.nativeData?.mediaId===live.playback?.mediaId);const dockArt=dockMedia&&!(privacy&&dockMedia.mediaType==='jav')?(dockMedia.landscape||dockMedia.poster||''):'';const showMiniThumb=Boolean(live.playback.minimized&&dockArt&&!live.playback.error);const cycleSleep=()=>{const order:Array<'off'|'eof'|'15'|'30'|'60'>=['off','eof','15','30','60'];const next=order[(order.indexOf(sleepTimer.mode)+1)%order.length];if(next==='off'){setSleepTimer({mode:'off',endAt:0});notify('已关闭睡眠定时器');}else if(next==='eof'){setSleepTimer({mode:'eof',endAt:0});notify('已开启睡眠定时：播完当前影片后自动关闭播放器');}else{const mins=Number(next);setSleepTimer({mode:next,endAt:Date.now()+mins*60000});setSleepRemainMin(mins);notify(`已设置睡眠定时：${mins} 分钟后自动保存进度并关闭播放窗口`);}};return <div className={`playback-dock ${live.playback.error?'is-error':''} ${live.playback.minimized?'is-minimized':''}`} role="status" aria-live="polite"><div className="playback-dock-top">{showMiniThumb?<button type="button" className="playback-dock-thumb" title="MPV 已最小化 · 点击恢复播放窗口" onClick={()=>void live.showPlay()}><img src={dockArt} alt=""/></button>:<span className="playback-dock-dot" aria-hidden="true"/>}<div className="playback-dock-title-wrap"><span className="playback-dock-title" title={live.playback.error?`${live.playback.title} · ${live.playback.error}`:live.playback.title}>{live.playback.minimized&&<Badge tone="amber">已最小化</Badge>}{live.playback.queueTotal&&live.playback.queueTotal>1&&<Badge>{(live.playback.queueIndex??0)+1}/{live.playback.queueTotal}</Badge>}<span className="playback-dock-title-text">{live.playback.error?`${live.playback.title} · ${live.playback.error}`:live.playback.title}</span></span></div>{live.playback.session&&!live.playback.error&&<div className="playback-dock-win-actions"><Button className={live.playback.minimized?'primary':undefined} onClick={()=>void live.showPlay()}>{live.playback.minimized?'恢复窗口':'显示窗口'}</Button><Button className="playback-dock-icon-btn" aria-label="关闭播放窗口" title="关闭播放窗口" onClick={async()=>{try{await live.closePlay();}catch(err){notify(err instanceof Error?err.message:'关闭播放失败');}}}><X size={13}/></Button></div>}{live.playback.error&&<div className="playback-dock-win-actions"><Button onClick={()=>live.setPlayback(null)}>关闭提示</Button></div>}</div>{live.playback.session&&!live.playback.error&&<div className="playback-dock-bottom"><Button className="playback-dock-icon-btn playback-dock-play-btn" aria-label={live.playback.paused?'继续播放':'暂停播放'} title={live.playback.paused?'继续播放':'暂停'} onClick={()=>void live.controlPlay('toggle-pause').catch(()=>{})}>{live.playback.paused?<Play size={13} fill="currentColor"/>:<Pause size={13}/>}</Button>{typeof live.playback.duration==='number'&&live.playback.duration>0?<div className="playback-dock-scrubber"><span className="playback-dock-clock">{formatClock(live.playback.timePos??0)}</span><div className="dock-scrub-wrap" onMouseLeave={()=>{window.clearTimeout(dockPreviewTimerRef.current);dockPreviewAbortRef.current?.abort();setDockHover(null);}} onMouseMove={e=>{const dur=live.playback?.duration??0;const mid=live.playback?.mediaId??0;if(!dur||!mid||privacy)return;const rect=e.currentTarget.getBoundingClientRect();const pct=Math.max(0,Math.min(1,(e.clientX-rect.left)/Math.max(1,rect.width)));const sec=Math.floor(pct*dur);const bucket=Math.floor(sec/5)*5;const cacheKey=`${mid}:${bucket}`;const cached=dockPreviewCacheRef.current.get(cacheKey)||'';setDockHover(prev=>({sec,pct:Math.max(8,Math.min(92,pct*100)),src:cached||(prev?.src||'')}));if(cached)return;window.clearTimeout(dockPreviewTimerRef.current);dockPreviewTimerRef.current=window.setTimeout(()=>{dockPreviewAbortRef.current?.abort();const ctrl=new AbortController();dockPreviewAbortRef.current=ctrl;void fetchLiveCoverCandidates(mid,bucket,ctrl.signal).then(res=>{const src=res.frames[0]?.dataUrl||'';if(!ctrl.signal.aborted&&src){if(dockPreviewCacheRef.current.size>120)dockPreviewCacheRef.current.clear();dockPreviewCacheRef.current.set(cacheKey,src);setDockHover(cur=>cur?{...cur,src}:cur);}}).catch(()=>{});},160);}}>{dockHover&&<div className="dock-scrub-preview" style={{left:`${dockHover.pct}%`}}>{dockHover.src?<img src={dockHover.src} alt=""/>:<div className="dock-scrub-preview-empty">载入预览帧…</div>}<div className="dock-scrub-preview-clock">{formatClock(dockHover.sec)}</div></div>}<input type="range" className="playback-dock-range" aria-label="播放进度" min={0} max={Math.max(1,Math.floor(live.playback.duration))} value={Math.min(Math.floor(live.playback.duration),Math.floor(live.playback.timePos??0))} onChange={e=>void live.controlPlay('seek',Number(e.target.value)).catch(()=>{})}/></div><span className="playback-dock-clock">{formatClock(live.playback.duration)}</span></div>:<span className="playback-dock-spacer"/>}<Button className="playback-dock-icon-btn" aria-label={live.playback.muted?'取消静音':'静音'} title={live.playback.muted?'取消静音':'静音'} onClick={()=>void live.controlPlay('toggle-mute').catch(()=>{})}>{live.playback.muted?<VolumeX size={13}/>:<Volume2 size={13}/>}</Button><Button className="playback-dock-icon-btn" aria-label="切换右下角画中画小窗" title="原生画中画小窗（可拖动 · 双击还原）" onClick={()=>void live.controlPlay('toggle-pip').catch(()=>{})}><PictureInPicture2 size={13}/></Button><Button className={`playback-dock-icon-btn ${mpvConsoleOpen?'primary':''}`} aria-label="MPV 实时控制台与快捷工具" aria-expanded={mpvConsoleOpen} title="MPV 控制台（画面/延迟微调、截图、书签、A-B、倍速、睡眠定时）" onClick={()=>setMpvConsoleOpen(v=>!v)}><SlidersHorizontal size={13}/></Button><Button className="playback-dock-icon-btn" aria-label="打开接下来播放队列" title={live.playback.queueTotal&&live.playback.queueTotal>1?`接下来播放 (${(live.playback.queueIndex??0)+1}/${live.playback.queueTotal})`:'接下来播放队列'} onClick={()=>setQueueDrawerOpen(true)}><ListVideo size={13}/></Button></div>}{mpvConsoleOpen&&live.playback.session&&!live.playback.error&&<MpvConsolePopover mediaId={live.playback.mediaId} mediaTitle={live.playback.title} seriesId={live.playback.seriesId} timePos={live.playback.timePos??0} sleepLabel={sleepTimer.mode==='eof'?'播完停':sleepTimer.mode!=='off'?`${sleepRemainMin}m`:undefined} onCycleSleep={cycleSleep} onControl={(action,value)=>live.controlPlay(action,value)} onNotify={notify} onClose={()=>setMpvConsoleOpen(false)}/>}</div>;})()}
 {showBackTop&&!tvModeOpen&&<button type="button" className={`back-to-top-btn ${liveMode&&live.playback&&!live.playback.pip?'has-dock':''}`} aria-label="回到顶部" title="回到顶部" onClick={()=>window.scrollTo({top:0,behavior:reduced?'auto':'smooth'})}><ArrowUp size={17}/></button>}
 {toast&&(()=>{const isErr=/(失败|错误|无效|无法|拒绝|未确认)/.test(toast);return <div className={`toast ${isErr?'is-error':''}`} role={isErr?'alert':'status'}>{isErr?<AlertCircle size={17}/>:<Check size={17}/>}{toast}<Button aria-label="关闭通知" onClick={()=>setToast('')}><X size={14}/></Button></div>;})()}
 {liveMode&&renamedUndoBatch.length>0&&<div className="toast" role="status" style={{bottom:toast||recycledNotice.length?'74px':'24px'}}><Check size={17}/>已按规则重命名 {renamedUndoBatch.length} 个文件<Button onClick={async()=>{const batch=[...renamedUndoBatch].reverse();setRenamedUndoBatch([]);let undone=0,failed=0;for(const item of batch){try{await fileOpLive({action:'rename',id:item.id,stem:item.oldStem});undone++;}catch{failed++;}}live.reload();notify(failed?`已撤销 ${undone} 项重命名，${failed} 项失败。`:`已撤销 ${undone} 个文件的重命名。`);}}>撤销本次重命名</Button><Button aria-label="关闭重命名提示" onClick={()=>setRenamedUndoBatch([])}><X size={14}/></Button></div>}
 {aiCurateBatch&&<div className="toast" role="status" aria-live="polite" style={{bottom:liveMode&&live.playback?'88px':toast?'74px':'24px'}}><Sparkles size={16}/><span><strong>{aiCurateBatch.label}</strong> · {aiCurateBatch.done}/{aiCurateBatch.total}（成功 {aiCurateBatch.ok}{aiCurateBatch.skipped?` · 跳过 ${aiCurateBatch.skipped}`:''}{aiCurateBatch.failed?` · 失败 ${aiCurateBatch.failed}`:''}）</span><Button className="danger" onClick={()=>{aiCurateCancelRef.current=true;}}>停止</Button></div>}
 {liveMode&&recycledNotice.length>0&&<div className="toast" role="status" style={{bottom:toast?'74px':'24px'}}><Trash2 size={17}/>已将 {recycledNotice.length===1?recycledNotice[0].title:`${recycledNotice.length} 个视频`} 移入系统回收站{recycledNotice.length===1&&<Button onClick={async()=>{const rec=recycledNotice[0];try{await fileOpLive({action:'restore-record',id:rec.id});setRecycledNotice([]);live.reload();notify(`已恢复「${rec.title}」。`);}catch(err){notify(err instanceof Error?err.message:'恢复失败');}}}>恢复视频</Button>}<Button onClick={()=>{setRecycledNotice([]);setRecycleRecordsOpen(true);}}>查看回收记录</Button><Button aria-label="关闭回收提示" onClick={()=>setRecycledNotice([])}><X size={14}/></Button></div>}
 {tvModeOpen&&<Suspense fallback={null}><TvTheaterMode rows={liveMode?[
  ...(live.homeContinue.length?[{id:'continue',title:'继续观看',items:live.homeContinue}]:[]),
  ...(homeRecommendations.length?[{id:'recommend',title:'猜你想看',items:homeRecommendations}]:[]),
  ...(live.homeFavorites.length?[{id:'fav',title:'我的收藏',items:live.homeFavorites}]:[]),
  ...(live.home4kUnwatched.length?[{id:'4k',title:'4K 未看精选',items:live.home4kUnwatched}]:[]),
  ...(()=>{const topRated=items.filter(m=>(m.nativeData?.userRating??0)>=4).slice(0,24);return topRated.length?[{id:'top',title:'高分精选',items:topRated}]:[];})(),
  ...(live.homeHistory.length?[{id:'history',title:'最近看过',items:live.homeHistory}]:[]),
  {id:'recent',title:'最近入库',items:items.slice(0,24)},
 ]:[{id:'all',title:'全部作品',items:items.slice(0,24)}]} allItems={items} playlists={playlists} smartPresets={liveMode?allSmartPresets:[]} actors={liveActors} privacy={privacy} onQueryLibrary={liveMode?live.queryMedia:undefined} onPlay={m=>actions.play(m)} onPlayAt={liveMode?(m,sec)=>void live.startPlay(m,sec):undefined} onPlayQueue={liveMode?(list,shuf)=>void live.startPlayQueue(shuf?[...list].sort(()=>Math.random()-0.5):list):undefined} onOpenDetail={m=>actions.open(m)} onOpenMediaId={liveMode?mid=>go('detail',`live:media:${mid}`):undefined} onToggleFavorite={m=>actions.favorite(m)} onClose={()=>setTvModeOpen(false)}/></Suspense>}
 {updateModal&&<UpdateModal info={updateModal} onClose={()=>setUpdateModal(null)} onOpenGitHub={()=>{void runLiveAppCommand('project-page').catch(err=>notify(err instanceof Error?err.message:'无法打开项目主页'));setUpdateModal(null);}}/>}
 {liveMode&&taskCenterOpen&&<Suspense fallback={null}><BackgroundTaskCenterModal scan={live.scan} onStartScan={()=>{void live.startScan().then(()=>notify('已启动媒体库目录扫描')).catch(err=>notify(err instanceof Error?err.message:'启动扫描失败'));}} onOpenManagement={()=>go('management')} onOpenMediaId={mid=>go('detail',`live:media:${mid}`)} onClose={()=>setTaskCenterOpen(false)} notify={notify}/></Suspense>}
 {liveMode&&subSearchOpen&&<Suspense fallback={null}><SubtitleSearchModal privacy={privacy} onPlayAt={(mid,sec)=>{void live.loadDetail(mid,new AbortController().signal).then(m=>{if(m)void live.startPlay(m,sec);}).catch(()=>notify('无法空降播放该影片'));}} onOpenDetail={mid=>go('detail',`live:media:${mid}`)} onNotify={notify} onClose={()=>setSubSearchOpen(false)}/></Suspense>}
 {liveMode&&batchAiSubTargets&&<Suspense fallback={null}><BatchAiSubtitleModal mediaIds={batchAiSubTargets.ids} mediaTitles={batchAiSubTargets.titles} onQueued={(ok,total)=>{if(ok>0)notify(`已将 ${ok}/${total} 部影片排入离线 AI 字幕后台队列。`);}} onOpenTasks={()=>setTaskCenterOpen(true)} onClose={()=>setBatchAiSubTargets(null)}/></Suspense>}
 {liveMode&&remoteStreamsOpen&&<Suspense fallback={null}><RemoteStreamsModal onClose={()=>setRemoteStreamsOpen(false)} notify={notify}/></Suspense>}
 {liveMode&&aiPlaylistOpen&&<Suspense fallback={null}><AiPlaylistModal onOpenDetail={mid=>go('detail',`live:media:${mid}`)} onCreatedPlaylist={()=>live.reload()} onClose={()=>setAiPlaylistOpen(false)} notify={notify}/></Suspense>}
 {shortcutsOpen&&<Modal title="快捷键速查" onClose={()=>setShortcutsOpen(false)}><div className="shortcuts-modal-grid"><section><h3>浏览与详情页</h3><dl className="shortcuts-list"><div><dt>全站命令面板 / 当前页搜索</dt><dd><kbd>Ctrl + K</kbd> / <kbd>/</kbd></dd></div><div><dt>老板键（隐身 + 停播 + 最小化）</dt><dd><kbd>Ctrl + Shift + H</kbd></dd></div><div><dt>收起 / 展开侧栏</dt><dd><kbd>Ctrl + B</kbd></dd></div><div><dt>返回上一页 / 前进下一页</dt><dd><kbd>Alt + ←/→</kbd> / <kbd>鼠标侧键</kbd></dd></div><div><dt>详情页切上一部 / 下一部</dt><dd><kbd>[</kbd> / <kbd>]</kbd></dd></div><div><dt>卡片中键播放 / 悬停预览空降</dt><dd><kbd>中键</kbd> / <kbd>Shift + 点击</kbd></dd></div><div><dt>媒体库键盘浏览</dt><dd><kbd>↑↓←→</kbd> / <kbd>Enter</kbd> / <kbd>Space</kbd></dd></div><div><dt>详情页收藏 / 标为已看</dt><dd><kbd>F</kbd> / <kbd>W</kbd></dd></div><div><dt>详情页片单 / 编辑资料</dt><dd><kbd>P</kbd> / <kbd>E</kbd></dd></div><div><dt>详情页立即播放</dt><dd><kbd>Shift + Enter</kbd></dd></div><div><dt>灯箱切图与缩放</dt><dd><kbd>←</kbd> / <kbd>→</kbd> / <kbd>滚轮</kbd></dd></div><div><dt>打开 / 关闭速查</dt><dd><kbd>?</kbd> / <kbd>Esc</kbd></dd></div></dl><h3 style={{marginTop:14}}>客厅大屏模式</h3><dl className="shortcuts-list"><div><dt>切换频道与焦点海报</dt><dd><kbd>↑↓←→</kbd> / <kbd>1–9</kbd></dd></div><div><dt>起播当前 / 从头重播</dt><dd><kbd>Enter</kbd> / <kbd>Shift + Enter</kbd></dd></div><div><dt>连播本频道剩余 / 抽屉清单</dt><dd><kbd>Q</kbd> / <kbd>B</kbd></dd></div><div><dt>快速搜片 / 手气不错</dt><dd><kbd>S</kbd> / <kbd>R</kbd></dd></div><div><dt>收藏作品 / 作品详情</dt><dd><kbd>F</kbd> / <kbd>I</kbd></dd></div><div><dt>退出客厅大屏</dt><dd><kbd>Esc</kbd></dd></div></dl></section><section><h3>独立 MPV 播放窗口</h3><dl className="shortcuts-list"><div><dt>播放 / 暂停</dt><dd><kbd>Space</kbd> / <kbd>K</kbd> / <kbd>右键</kbd></dd></div><div><dt>快退 / 快进 5 秒</dt><dd><kbd>←</kbd> / <kbd>→</kbd></dd></div><div><dt>快退 / 快进 10 秒</dt><dd><kbd>J</kbd> / <kbd>L</kbd></dd></div><div><dt>音量（最高 150%）/ 静音</dt><dd><kbd>↑</kbd> / <kbd>↓</kbd> / <kbd>M</kbd></dd></div><div><dt>音频延迟微调（±0.1s）</dt><dd><kbd>Ctrl + Z</kbd> / <kbd>Ctrl + X</kbd></dd></div><div><dt>旋转画面</dt><dd><kbd>R</kbd> / <kbd>Shift + R</kbd></dd></div><div><dt>缩放 / 原画截图 / 设当前帧为封面</dt><dd><kbd>Ctrl + 滚轮</kbd> / <kbd>C</kbd> / <kbd>Shift + C</kbd></dd></div><div><dt>书签 / 书签+记笔记 / 高光 / 跳转</dt><dd><kbd>B</kbd> / <kbd>N</kbd> / <kbd>Alt + B</kbd> / <kbd>Shift + B</kbd></dd></div><div><dt>切换内嵌章节 / 章节书签清单 / 回片头</dt><dd><kbd>Alt + ←/→</kbd> / <kbd>Shift + M</kbd> / <kbd>Home</kbd></dd></div><div><dt>A-B 片段循环 / 原画参数面板</dt><dd><kbd>Shift + L</kbd> / <kbd>I</kbd></dd></div><div><dt>切换音轨 / 字幕轨</dt><dd><kbd>A</kbd> / <kbd>Shift + V</kbd></dd></div><div><dt>鼠标侧键（可在设置切换）</dt><dd><kbd>侧键后退 / 前进</kbd></dd></div><div><dt>逐帧步进 / 画面镜像</dt><dd><kbd>,</kbd> / <kbd>.</kbd> / <kbd>H</kbd></dd></div><div><dt>画面比例切换 / 一键全还原</dt><dd><kbd>Shift + A</kbd> / <kbd>Ctrl + 0</kbd></dd></div><div><dt>对比度 / 亮度 / 饱和度微调</dt><dd><kbd>1·2</kbd> / <kbd>3·4</kbd> / <kbd>5·6</kbd></dd></div><div><dt>播放倍速 / 快捷循环 / 复位</dt><dd><kbd>[</kbd> / <kbd>]</kbd> / <kbd>Shift + S</kbd> / <kbd>Backspace</kbd></dd></div><div><dt>字幕显隐 / 延迟 / 缩放 / 位置</dt><dd><kbd>V</kbd> / <kbd>Z·X</kbd> / <kbd>G·Shift+G</kbd> / <kbd>Shift + ↑↓</kbd></dd></div><div><dt>窗口置顶 / 全屏 / 睡眠定时 / 关闭</dt><dd><kbd>T</kbd> / <kbd>F</kbd> / <kbd>Ctrl + T</kbd> / <kbd>Q</kbd></dd></div><div><dt>画中画小窗尺寸 / 双击还原</dt><dd><kbd>Alt + 1·2·3</kbd> / <kbd>双击小窗</kbd></dd></div></dl></section></div></Modal>}
 {search&&(()=>{
  const q=searchQ.trim().toLowerCase();
  const mediaResults=(liveMode?(q?liveSearchItems.length?liveSearchItems:items.filter(m=>[m.title,m.mediaType==='jav'?m.number:'',...m.cast.flatMap(a=>[a.name,...a.aliases])].some(s=>matchesTextOrPinyin(s,q))).slice(0,8):liveSearchItems):items.filter(m=>[m.title,m.mediaType==='jav'?m.number:'',...m.cast.flatMap(a=>[a.name,...a.aliases]),...Object.entries(aliasMap).filter(([,id])=>m.cast.some(a=>a.id===id)).map(([alias])=>alias)].some(s=>matchesTextOrPinyin(s,q))).slice(0,8));
  const actorResults=q?liveActors.filter(a=>[a.name,...a.aliases].some(s=>matchesTextOrPinyin(s,q))).slice(0,4):[];
  const bookmarkResults=liveMode&&q?searchBookmarks.filter(b=>!b.missing&&[b.label,b.tag,b.media_title,formatClock(b.position)].some(s=>matchesTextOrPinyin(s,q))).slice(0,5):[];
  const playlistResults=q?playlists.filter(p=>matchesTextOrPinyin(p.name,q)).slice(0,4):[];
  const allGenres=liveMode&&live.facets?.genres?.length?live.facets.genres:Array.from(new Set(items.flatMap(m=>m.genres)));
  const tagResults=q?allGenres.filter(g=>matchesTextOrPinyin(g,q)).slice(0,5):[];
  const builtinSmartPresets:SmartFilterPreset[]=[
   {id:'builtin-4k-unwatched',name:'4K 未看',category:'all',query:'',mediaKind:'',resolution:'4K',genre:'',watch:'unwatched',status:'',actor:'',maker:'',label:'',series:'',date:'',format:'',durationBand:'',sort:'added',direction:'desc'},
   {id:'builtin-4k-hdr',name:'4K HDR',category:'all',query:'',mediaKind:'',resolution:'4K',genre:'',watch:'',hdrOnly:'yes',status:'',actor:'',maker:'',label:'',series:'',date:'',format:'',durationBand:'',sort:'added',direction:'desc'},
   {id:'builtin-5star',name:'5 星精选',category:'all',query:'',mediaKind:'',resolution:'',genre:'',watch:'',ratingFilter:'5',status:'',actor:'',maker:'',label:'',series:'',date:'',format:'',durationBand:'',sort:'added',direction:'desc'},
   {id:'builtin-large-files',name:'大片 4–10GB',category:'all',query:'',mediaKind:'',resolution:'',genre:'',watch:'',sizeBand:'large',status:'',actor:'',maker:'',label:'',series:'',date:'',format:'',durationBand:'',sort:'size',direction:'desc'},
   {id:'builtin-long-unwatched',name:'长片未看',category:'all',query:'',mediaKind:'',resolution:'',genre:'',watch:'unwatched',status:'',actor:'',maker:'',label:'',series:'',date:'',format:'',durationBand:'long',sort:'added',direction:'desc'},
   {id:'builtin-unmatched',name:'待刮削',category:'all',query:'',mediaKind:'',resolution:'',genre:'',watch:'',status:'unmatched',actor:'',maker:'',label:'',series:'',date:'',format:'',durationBand:'',sort:'added',direction:'desc'},
  ];
  const combinedPresets=[...allSmartPresets,...builtinSmartPresets.filter(b=>!allSmartPresets.some(s=>s.name===b.name))];
  const presetResults=q?combinedPresets.filter(p=>matchesTextOrPinyin(p.name,q)).slice(0,4):[];
  const openSmartPreset=(preset:SmartFilterPreset)=>{setActor(null);go(preset.category||'all');setPendingSmartPreset({preset,key:Date.now()});};
  const cmdQuery=q.startsWith('>')?q.slice(1).trim():q;
  const allCommands=[
   ...combinedPresets.map(p=>({id:`cmd-preset-${p.id}`,label:`智能视图：${p.name}`,keywords:`preset view 视图 筛选 ${p.name} ${p.resolution} ${p.hdrOnly?'hdr':''} ${p.watch==='unwatched'?'未看':''}`,run:()=>openSmartPreset(p)})),
   ...(liveMode?[
    {id:'cmd-companion',label:'打开局域网手机伴侣（扫码直连 / 开关）',keywords:'companion mobile qr phone 手机 伴侣 扫码 遥控 二维码',run:()=>{window.dispatchEvent(new Event('avhub:open-companion'));}},
    ...(live.home4kUnwatched.length>0?[{id:'cmd-play-random-4k',label:'随机立即播放一部 4K 未看影片',keywords:'4k random play 随机 播放 未看',run:()=>{const pool=live.home4kUnwatched.filter(m=>m.fileState!=='missing');const picked=pool[Math.floor(Math.random()*pool.length)];if(picked){actions.play(picked);notify(`正在随机播放 4K 未看：「${picked.title}」`);}}}]:[]),
    {id:'cmd-scan',label:'扫描媒体库目录',keywords:'scan 扫描 刷新 目录',run:()=>{go('management');void live.startScan().catch(err=>notify(err instanceof Error?err.message:'启动扫描失败'));}},
    {id:'cmd-management',label:'打开媒体管理',keywords:'management 媒体管理 目录 统计 空间 标签',run:()=>go('management')},
    {id:'cmd-bookmarks',label:'打开跨片精彩书签画廊',keywords:'bookmark 书签 片段 时间点 章节',run:()=>setBookmarksOpen(true)},
    {id:'cmd-notes-hub',label:'打开全库观影笔记簿（支持 Markdown 导出）',keywords:'note journal 笔记 观影 影评 markdown 导出',run:()=>setNotesHubOpen(true)},
    ...(live.activeQueue.length>0?[{id:'cmd-queue',label:`查看当前播放队列 (${live.activeQueue.length})`,keywords:'queue 队列 播放列表 连播',run:()=>setQueueDrawerOpen(true)}]:[]),
    {id:'cmd-catalog-hub',label:'探索片商 / 系列 / 厂牌',keywords:'maker series label 片商 系列 厂牌 专题',run:()=>setCatalogHubOpen(true)},
    {id:'cmd-boss-hide',label:'老板键：立即隐身并停播（Ctrl+Shift+H）',keywords:'boss hide stealth 老板键 隐身 隐藏 停播 最小化',run:()=>{void runLiveAppCommand('boss-hide').catch(()=>{});}},
    {id:'cmd-updates',label:'检查应用更新',keywords:'update version 更新 版本 升级',run:()=>{void live.checkUpdates().then(res=>{const st=typeof res.status==='string'?res.status:'';const ver=typeof res.version==='string'?res.version:'';if(st==='available'||st==='pending'){const downloads=Array.isArray(res.downloads)?res.downloads.flatMap(d=>{if(!d||typeof d!=='object'||Array.isArray(d))return [];const o=d as Record<string,unknown>;return typeof o.filename==='string'?[{format:typeof o.format==='string'?o.format:'',filename:o.filename,bytes:typeof o.bytes==='number'?o.bytes:0,...(typeof o.sha256==='string'?{sha256:o.sha256}:{})}]:[];}):[];const rawNotes=typeof res.notes==='string'?res.notes.replace(/<!--[\s\S]*?-->/g,'').trim():'';setUpdateModal({status:st,version:ver,tag:typeof res.tag==='string'?res.tag:`v${ver}`,publishedAt:typeof res.published_at==='string'?res.published_at:'',notes:rawNotes,downloads});}else notify(ver?`当前已是最新版本（v${ver}）。`:'当前已是最新版本。');}).catch(err=>notify(err instanceof Error?err.message:'检查更新失败'));}},
   ]:[]),
   {id:'cmd-go-home',label:'前往：首页',keywords:'home 首页 主页',run:()=>{setActor(null);go('home');}},
   {id:'cmd-go-all',label:'前往：全部媒体库',keywords:'library all 全部 片库 媒体库',run:()=>{setActor(null);go('all');}},
   {id:'cmd-go-favorites',label:'前往：我的收藏',keywords:'favorite 收藏 喜欢',run:()=>{setActor(null);go('favorites');}},
   {id:'cmd-go-continue',label:'前往：继续观看',keywords:'continue 继续 观看 进度',run:()=>{setActor(null);go('continue');}},
   {id:'cmd-go-history',label:'前往：最近播放历史',keywords:'history 最近 播放 历史',run:()=>{setActor(null);go('history');}},
   {id:'cmd-go-playlists',label:'前往：我的片单',keywords:'playlist 片单 列表',run:()=>{setActor(null);go('playlists');}},
   {id:'cmd-go-actors',label:'前往：演员库',keywords:'actor 演员 人物',run:()=>{setActor(null);go('actors');}},
   {id:'cmd-theme',label:isLightTheme(theme)?'切换为深色主题（石墨夜色）':'切换为浅色主题（温暖纸色）',keywords:'theme 主题 浅色 暗色 深色',run:()=>setTheme(isLightTheme(theme)?'dark':'light')},
   ...THEMES.filter(t=>t.id!==theme).map(t=>({id:`cmd-theme-${t.id}`,label:`切换主题：${t.name}（${t.desc}）`,keywords:`theme 主题 皮肤 ${t.name} ${t.desc} ${t.id}`,run:()=>setTheme(t.id)})),
   {id:'cmd-privacy',label:privacy?'关闭隐私展示模式':'开启隐私展示模式',keywords:'privacy 隐私 模糊 隐藏',run:()=>setPrivacy(!privacy)},
   {id:'cmd-sidebar',label:collapsed?'展开左侧导航栏':'收起左侧导航栏',keywords:'sidebar 侧栏 导航 折叠',run:()=>setCollapsed(!collapsed)},
   {id:'cmd-scrape',label:'前往刮削中心',keywords:'scrape metadata 刮削 元数据',run:()=>go('metadata')},
   {id:'cmd-tv-mode',label:'进入客厅大屏剧场模式（10-Foot TV Mode）',keywords:'tv theater 大屏 电视 客厅 手柄 剧场',run:()=>setTvModeOpen(true)},
   ...(liveMode?[{id:'cmd-task-center',label:'打开后台任务中心（扫描 / AI 字幕队列 / 伴侣）',keywords:'task queue 后台 任务 队列 字幕 扫描 伴侣',run:()=>setTaskCenterOpen(true)},{id:'cmd-sub-search',label:'全库台词搜片（检索对白并直跳该秒）',keywords:'subtitle quote 台词 字幕 搜片 对白 检索',run:()=>setSubSearchOpen(true)},{id:'cmd-remote-streams',label:'打开远程媒体源 & 直链影院（WebDAV / Alist / M3U8）',keywords:'remote stream webdav alist m3u8 远程 直链 网盘 直播',run:()=>setRemoteStreamsOpen(true)},{id:'cmd-ai-playlist',label:'AI 策展师：一句话生成主题片单 & 私人观影月报',keywords:'ai playlist report 策展 片单 月报 总结 推荐',run:()=>setAiPlaylistOpen(true)}]:[]),
   {id:'cmd-random',label:'今晚看什么（随机抽片）',keywords:'random shuffle 随机 抽选 手气 今晚',run:()=>setRandomPickerOpen(true)},
   {id:'cmd-shortcuts',label:'快捷键速查（?）',keywords:'shortcut key 快捷键 键盘 帮助',run:()=>setShortcutsOpen(true)},
   {id:'cmd-settings',label:'打开应用设置',keywords:'settings 设置 偏好',run:()=>go('settings')},
  ];
  const cmdResults=(q.startsWith('>')||!q)?allCommands.filter(c=>!cmdQuery||`${c.label} ${c.keywords}`.toLowerCase().includes(cmdQuery)):allCommands.filter(c=>`${c.label} ${c.keywords}`.toLowerCase().includes(cmdQuery)).slice(0,4);
  type SearchEntry={key:string;group:string;kind:'media';media:Media}|{key:string;group:string;kind:'subtitle';hit:LiveSubtitleSearchHit}|{key:string;group:string;kind:'bookmark';bookmark:LiveGlobalBookmark}|{key:string;group:string;kind:'actor';actor:Actor}|{key:string;group:string;kind:'playlist';playlist:(typeof playlists)[number]}|{key:string;group:string;kind:'preset';preset:SmartFilterPreset}|{key:string;group:string;kind:'tag';tag:string}|{key:string;group:string;kind:'cmd';label:string;run:()=>void};
  const entries:SearchEntry[]=[
   ...(q.startsWith('>')?[]:mediaResults.map(m=>({key:`m:${m.id}`,group:'影片',kind:'media' as const,media:m}))),
   ...(q.startsWith('>')?[]:searchSubHits.map((hit,idx)=>({key:`sub:${hit.media_id}:${hit.start_sec}:${idx}`,group:'台词命中',kind:'subtitle' as const,hit}))),
   ...(q.startsWith('>')?[]:bookmarkResults.map(bm=>({key:`bm:${bm.id}`,group:'精彩书签',kind:'bookmark' as const,bookmark:bm}))),
   ...(q.startsWith('>')?[]:presetResults.map(p=>({key:`sv:${p.id}`,group:'智能视图',kind:'preset' as const,preset:p}))),
   ...(q.startsWith('>')?[]:actorResults.map(a=>({key:`a:${a.id}`,group:'演员',kind:'actor' as const,actor:a}))),
   ...(q.startsWith('>')?[]:playlistResults.map(p=>({key:`p:${p.id}`,group:'我的片单',kind:'playlist' as const,playlist:p}))),
   ...(q.startsWith('>')?[]:tagResults.map(t=>({key:`t:${t}`,group:'标签',kind:'tag' as const,tag:t}))),
   ...cmdResults.map(c=>({key:c.id,group:'快捷指令',kind:'cmd' as const,label:c.label,run:c.run})),
  ];
  const clampedIdx=entries.length?Math.max(0,Math.min(searchIdx,entries.length-1)):0;
  const runEntry=(entry:SearchEntry,shift=false)=>{
   const trimmed=searchQ.trim();
   if(trimmed&&!trimmed.startsWith('>'))setRecentSearchesRaw([trimmed,...recentSearches.filter(x=>x!==trimmed)].slice(0,8).join('\n'));
   setSearch(false);
   if(entry.kind==='media'){if(shift)actions.play(entry.media);else actions.open(entry.media);}
   else if(entry.kind==='subtitle'){
    const target=live.items.find(m=>m.nativeData?.mediaId===entry.hit.media_id);
    if(target){void live.startPlay(target,entry.hit.start_sec);notify(`正在空降「${entry.hit.title}」${formatClock(entry.hit.start_sec)}…`);}
    else{go('detail',`live:media:${entry.hit.media_id}`);notify(`已打开「${entry.hit.title}」（台词位置 ${formatClock(entry.hit.start_sec)}）`);}
   }
   else if(entry.kind==='bookmark'){
    const bm=entry.bookmark;
    void (async()=>{
     const target=live.items.find(m=>m.nativeData?.mediaId===bm.media_id)??await live.loadDetail(bm.media_id,new AbortController().signal).catch(()=>null);
     if(target){void live.startPlay(target,bm.position);notify(`正在空降书签「${bm.label||bm.media_title}」${formatClock(bm.position)}…`);}
     else go('detail',`live:media:${bm.media_id}`);
    })();
   }
   else if(entry.kind==='preset'){openSmartPreset(entry.preset);}
   else if(entry.kind==='actor'){setActor(entry.actor);go('actors');}
   else if(entry.kind==='playlist'){setListId(entry.playlist.id);go('playlists');}
   else if(entry.kind==='tag'){go('all');setLibraryQueries(prev=>({...prev,all:entry.tag}));}
   else entry.run();
  };
  return <Modal title="搜索与快捷指令" onClose={()=>setSearch(false)} wide>
   <div className="spotlight-shell">
    <div className="search large"><Search size={19}/><input ref={searchInput} autoFocus aria-label="全局搜索" placeholder="搜索片名、番号、演员、标签、片单（支持拼音首字母），或输入 > 执行快捷指令…" value={searchQ} onChange={e=>{setSearchQ(e.target.value);setSearchIdx(0);}} onKeyDown={e=>{
     if(!entries.length)return;
     if(e.key==='ArrowDown'){e.preventDefault();setSearchIdx(i=>(i+1)%entries.length);}
     else if(e.key==='ArrowUp'){e.preventDefault();setSearchIdx(i=>(i-1+entries.length)%entries.length);}
     else if(e.key==='Enter'){
      e.preventDefault();
      const picked=entries[clampedIdx];
      if(picked)runEntry(picked,e.shiftKey);
     }
    }}/>{liveMode&&searchQ.trim().length>=2&&!searchQ.trim().startsWith('>')&&<Button type="button" disabled={aiSearchBusy} style={{flexShrink:0,minHeight:'30px',padding:'4px 10px',fontSize:'12px'}} title="用本地 llama.cpp 将自然语言描述解析为精准媒体库筛选条件" onClick={async()=>{
     if(aiSearchBusy)return;
     let llamaUrl='http://127.0.0.1:8080',llamaModel='',llamaApiKey='';
     try{
      const t=JSON.parse(localStorage.getItem('cinema-os-v2:ai-sub-translate')||'{}') as Record<string,unknown>;
      if(typeof t.llamaUrl==='string'&&t.llamaUrl)llamaUrl=t.llamaUrl;
      if(typeof t.llamaModel==='string')llamaModel=t.llamaModel;
      if(typeof t.llamaApiKey==='string')llamaApiKey=t.llamaApiKey;
     }catch{}
     setAiSearchBusy(true);
     try{
      const res=await parseLiveAiSearch(searchQ.trim(),{llama_url:llamaUrl,llama_model:llamaModel,llama_api_key:llamaApiKey});
      const preset:SmartFilterPreset={
       id:`ai-search-${Date.now()}`,
       name:String(res.summary||searchQ.trim()),
       category:String(res.category||'all'),
       query:String(res.query||''),
       mediaKind:'',
       resolution:String(res.resolution||''),
       genre:String(res.genre||''),
       watch:String(res.watch||''),
       subtitles:String(res.subtitles||''),
       ratingFilter:String(res.ratingFilter||''),
       hdrOnly:String(res.hdrOnly||''),
       status:'',
       actor:String(res.actor||''),
       maker:String(res.maker||''),
       label:'',
       series:'',
       date:String(res.date||''),
       format:'',
       durationBand:String(res.durationBand||''),
       sort:'added',
       direction:'desc',
      };
      setSearch(false);
      openSmartPreset(preset);
      notify(`AI 语义找片已应用：${String(res.summary||searchQ.trim())}`);
     }catch(err){notify(err instanceof Error?err.message:'AI 语义找片失败，请确认本地 llama.cpp 已启动');}
     finally{setAiSearchBusy(false);}
    }}><Sparkles size={13}/>{aiSearchBusy?'解析中…':'AI 语义找片'}</Button>}{searchQ&&<button type="button" className="search-clear-btn" aria-label="清空全局搜索" onClick={()=>{setSearchQ('');setSearchIdx(0);searchInput.current?.focus();}}><X size={15}/></button>}<kbd>ESC</kbd></div>
    {!q&&recentSearches.length>0&&<div className="search-history-strip" role="group" aria-label="最近搜索"><span className="muted-inline">最近搜索</span>{recentSearches.map(term=><button key={term} type="button" className="insights-chip" onClick={()=>{setSearchQ(term);setSearchIdx(0);searchInput.current?.focus();}}><span>{term}</span></button>)}<button type="button" className="text-button" onClick={()=>setRecentSearchesRaw('')}>清空</button></div>}
    <div className="search-results" ref={searchResultsRef}>{entries.map((entry,i)=>{
     const showGroupHeader=i===0||entries[i-1].group!==entry.group;
     const header=showGroupHeader?<div className="spotlight-group-label" role="presentation">{entry.group}</div>:null;
     if(entry.kind==='media'){
      const m=entry.media;
      return <Fragment key={entry.key}>{header}<button className={i===clampedIdx?'is-active':''} onMouseEnter={()=>setSearchIdx(i)} onClick={()=>runEntry(entry)}><SearchRowArt media={m} privateImage={privacy&&m.mediaType==='jav'}/><span>{privacy&&m.mediaType==='jav'?'隐私作品':m.mediaType==='jav'?`${m.number} · ${m.title}`:m.title}<small>{[m.year||'',m.provider||'',m.duration?`${m.duration} 分钟`:''].filter(Boolean).join(' · ')}</small></span><ArrowUpRight size={16}/></button></Fragment>;
     }
     if(entry.kind==='subtitle'){
      const h=entry.hit;
      return <Fragment key={entry.key}>{header}<button className={i===clampedIdx?'is-active':''} onMouseEnter={()=>setSearchIdx(i)} onClick={()=>runEntry(entry)}><span className="search-cmd-icon"><Play size={15} fill="currentColor"/></span><span>{privacy?'隐私台词命中':h.text}<small>{privacy?'隐私作品':h.title} · {formatClock(h.start_sec)}（点击空降播放）</small></span><Badge tone="green">台词</Badge></button></Fragment>;
     }
     if(entry.kind==='bookmark'){
      const b=entry.bookmark;
      const span=b.end_position&&b.end_position>b.position?`${formatClock(b.position)} → ${formatClock(b.end_position)}`:formatClock(b.position);
      return <Fragment key={entry.key}>{header}<button className={i===clampedIdx?'is-active':''} onMouseEnter={()=>setSearchIdx(i)} onClick={()=>runEntry(entry)}><span className="search-cmd-icon"><Bookmark size={15}/></span><span>{privacy?'隐私书签':b.label||`精彩时刻 ${formatClock(b.position)}`}<small>{privacy?'隐私作品':b.media_title} · {span}{b.tag?` · #${b.tag}`:''}</small></span><Badge tone="amber">书签</Badge></button></Fragment>;
     }
     if(entry.kind==='actor'){
      const a=entry.actor;
      return <Fragment key={entry.key}>{header}<button className={i===clampedIdx?'is-active':''} onMouseEnter={()=>setSearchIdx(i)} onClick={()=>runEntry(entry)}><ActorAvatar name={a.name} portrait={a.portrait} alt={a.name} privateImage={privacy&&a.category==='jav'}/><span>{a.name}<small>演员档案{a.aliases.length?` · ${a.aliases.slice(0,2).join(' / ')}`:''}</small></span><Badge>演员</Badge></button></Fragment>;
     }
     if(entry.kind==='playlist'){
      const p=entry.playlist;
      return <Fragment key={entry.key}>{header}<button className={i===clampedIdx?'is-active':''} onMouseEnter={()=>setSearchIdx(i)} onClick={()=>runEntry(entry)}><span className="search-cmd-icon"><ListVideo size={16}/></span><span>{p.name}<small>播放片单 · {p.ids.length} 部作品</small></span><Badge>片单</Badge></button></Fragment>;
     }
     if(entry.kind==='preset'){
      return <Fragment key={entry.key}>{header}<button className={i===clampedIdx?'is-active':''} onMouseEnter={()=>setSearchIdx(i)} onClick={()=>runEntry(entry)}><span className="search-cmd-icon"><Bookmark size={16}/></span><span>{entry.preset.name}<small>一键套用筛选视图</small></span><Badge>智能视图</Badge></button></Fragment>;
     }
     if(entry.kind==='tag'){
      return <Fragment key={entry.key}>{header}<button className={i===clampedIdx?'is-active':''} onMouseEnter={()=>setSearchIdx(i)} onClick={()=>runEntry(entry)}><span className="search-cmd-icon"><Search size={16}/></span><span>{entry.tag}<small>按标签筛选片库</small></span><Badge>标签</Badge></button></Fragment>;
     }
     return <Fragment key={entry.key}>{header}<button className={i===clampedIdx?'is-active':''} onMouseEnter={()=>setSearchIdx(i)} onClick={()=>runEntry(entry)}><span className="search-cmd-icon"><SlidersHorizontal size={16}/></span><span>{entry.label}<small>快捷指令</small></span><Badge>指令</Badge></button></Fragment>;
    })}</div>
    {searchQ&&!entries.length&&<Empty/>}
    <div className="spotlight-footer" aria-hidden="true">
     <span><kbd>↑</kbd><kbd>↓</kbd> 选择</span>
     <span><kbd>Enter</kbd> 打开</span>
     <span><kbd>Shift</kbd>+<kbd>Enter</kbd> 直接播放</span>
     <span><kbd>&gt;</kbd> 快捷指令</span>
    </div>
   </div>
  </Modal>;
 })()}
 {scrape&&<Suspense fallback={null}><ScrapeDialog catalog={catalog} target={scrape} onClose={()=>setScrape(null)} onApplied={()=>{setTasks(previous=>previous.map(task=>task.mediaId===scrape.id&&task.state==='需要人工确认'?{...task,state:'完成',progress:100,logs:[...task.logs.slice(-19),'人工确认已应用到预览元数据']}:task));refresh();notify('元数据已应用到预览；人工覆盖已保留。');}} privacy={privacy}/></Suspense>}
 {edit&&<Modal title="手动更正元数据" onClose={()=>setEdit(null)}><Notice>人工值独立保留；后续合成刮削不会覆盖。</Notice><form onSubmit={e=>{e.preventDefault();catalog.edit(edit.id,{...editExtra,title:editTitle.trim(),overview:editOverview});refresh();setEdit(null);notify('人工编辑已保存到预览目录。');}}><label>标题<input required maxLength={300} value={editTitle} onChange={e=>setEditTitle(e.target.value)}/></label><label>简介<textarea value={editOverview} onChange={e=>setEditOverview(e.target.value)} rows={5}/></label><div className="filter-panel">{Object.entries(editExtra).map(([key,value])=><label key={key}>{({originalTitle:'原名',localizedTitle:'中文名称',director:'导演',number:'番号',normalizedNumber:'标准番号',contentId:'内容 ID',maker:'片商',label:'厂牌',seriesName:'系列',releaseDate:'发行日期',studio:'工作室',subtitleInfo:'字幕信息'} as Record<string,string>)[key]}<input value={value} maxLength={300} onChange={e=>setEditExtra(f=>({...f,[key]:e.target.value}))}/></label>)}</div><div className="dialog-actions"><Button className="primary" type="submit" disabled={!editTitle.trim()}>保存人工覆盖</Button></div></form></Modal>}
 {playlistTargets.length>0&&<Modal title={playlistTargets.length>1?`批量加入片单 (${playlistTargets.length} 项)`:'加入片单'} onClose={()=>setPlaylistTargets([])}>{liveMode&&<div className="actions"><input aria-label="新片单名称" placeholder="新建播放列表名称" value={newLiveList} onChange={e=>setNewLiveList(e.target.value)}/><Button disabled={!newLiveList.trim()} onClick={async()=>{const ids=playlistTargets.map(t=>t.mediaId).filter((id):id is number=>typeof id==='number'&&id>0);if(!ids.length)return;try{await live.createPlaylistWithItems(newLiveList.trim(),ids);setNewLiveList('');setPlaylistTargets([]);notify(ids.length>1?`已创建片单并加入 ${ids.length} 部作品。`:'已创建并加入片单。');}catch(err){notify(err instanceof Error?err.message:'创建片单失败');}}}>创建并加入</Button></div>}<div className="stack">{playlists.map(p=><Button key={p.id} onClick={async()=>{if(liveMode){const ids=playlistTargets.map(t=>t.mediaId).filter((id):id is number=>typeof id==='number'&&id>0);if(!ids.length)return;try{await live.addManyToPlaylist(Number(p.id),ids);setPlaylistTargets([]);notify(ids.length>1?`已将 ${ids.length} 部作品加入「${p.name}」。`:`已加入「${p.name}」。`);}catch(err){notify(err instanceof Error?err.message:'加入片单失败');}return;}const addIds=playlistTargets.map(t=>t.id);setPlaylists(ps=>ps.map(x=>x.id===p.id?{...x,ids:Array.from(new Set([...x.ids,...addIds]))}:x));setPlaylistTargets([]);notify(addIds.length>1?`已将 ${addIds.length} 部作品加入「${p.name}」。`:`已加入「${p.name}」。`);}}><ListVideo size={16}/>{p.name}{playlistTargets.length===1&&p.ids.includes(playlistTargets[0].id)&&<Check size={16}/>}</Button>)}</div></Modal>}
 {bindTarget&&<LiveBindModal liveMode={liveMode} target={bindTarget} onChangeTarget={setBindTarget} record={bindRecord} form={bindForm} setForm={setBindForm} search={bindSearch} setSearch={setBindSearch} candidates={bindCandidates} liveItems={live.items} autoMatched={bindAutoMatched} coverAsset={bindCoverAsset} applyCover={applyBindCover} setApplyCover={setApplyBindCover} onBindCatalog={live.bindCatalog} onAddGenres={(mediaId,genres)=>live.batchLibrary({media_ids:[mediaId],add_tags:genres})} onSetCover={live.setCover} onReload={live.reload} onClose={()=>{setBindTarget(null);setBindRecord(null);setBindCoverAsset(null);setBindAutoMatched(false);}} notify={notify}/>}
 {fileTarget&&<LiveFileActionModal target={fileTarget} getFileActions={live.getFileActions} onRenamed={live.reload} onRecycled={rec=>{back();live.reload();if(rec)setRecycledNotice([rec]);else notify('已移入系统回收站。');}} onClose={()=>setFileTarget(null)} notify={notify}/>}
 {bulkEdit.length>0&&(liveMode?<LiveBulkEditModal ids={bulkEdit.map(id=>Number(id.replace('live:media:',''))).filter(n=>Number.isSafeInteger(n)&&n>0)} initialFocus={bulkMode} onApply={async payload=>{await live.batchLibrary(payload);notify(`已批量整理 ${payload.media_ids.length} 个作品。`);}} onClose={()=>setBulkEdit([])}/>:<Modal title="批量编辑预览标签" onClose={()=>setBulkEdit([])}><Notice>明确选择 {bulkEdit.length} 个条目，只更新预览元数据，不修改文件。</Notice><form onSubmit={e=>{e.preventDefault();const tag=bulkTag.trim();if(!tag)return;bulkEdit.forEach(id=>{const m=catalog.detail(id);if(m){m.genres=Array.from(new Set([...m.genres,tag]));m.manualEdits.genres=m.genres.join(' / ');m.fieldSources.genres='用户手动';}});refresh();setBulkEdit([]);setBulkTag('');notify('已批量添加预览标签。');}}><label>添加标签<input required maxLength={60} value={bulkTag} onChange={e=>setBulkTag(e.target.value)}/></label><Button className="primary" type="submit" disabled={!bulkTag.trim()}>应用到所选条目</Button></form></Modal>)}
 {bulkRecycleIds.length>0&&<LiveBatchRecycleModal ids={bulkRecycleIds} onDone={records=>{live.reload();setRecycledNotice(records);}} onClose={()=>setBulkRecycleIds([])}/>}
 {bulkRenameMedia.length>0&&<LiveBatchRenameModal mediaList={bulkRenameMedia} onDone={res=>{live.reload();if(res.renamed.length>0)setRenamedUndoBatch(res.renamed);if(res.failed)notify(`已重命名 ${res.ok} 项，失败 ${res.failed} 项（${res.errors[0]}）。`);else if(!res.renamed.length)notify('未执行重命名。');}} onClose={()=>setBulkRenameMedia([])}/>}
 {liveMode&&mergeActorOpen&&actor&&<LiveActorMergeModal actor={actor} actors={liveActors} onMerged={mergedAliases=>{setActor(prev=>prev?{...prev,aliases:mergedAliases}:prev);live.reload();}} onClose={()=>setMergeActorOpen(false)} notify={notify}/>}
 {liveMode&&queueDrawerOpen&&(live.activeQueue.length>0||live.playback)&&(()=>{const curMedia=live.items.find(x=>x.nativeData?.mediaId===live.playback?.mediaId);const queuedIds=new Set(live.activeQueue.map(e=>e.media.id));if(curMedia)queuedIds.add(curMedia.id);const suggestions=(homeRecommendations.length?homeRecommendations:live.items).filter(m=>m.fileState!=='missing'&&m.nativeData?.mediaId&&!queuedIds.has(m.id)).slice(0,5);return <Modal wide title={`接下来播放 · Up Next (${live.activeQueue.length||(curMedia?1:0)})`} onClose={()=>setQueueDrawerOpen(false)}><div className="hub-modal"><div className="actions queue-modal-toolbar"><span className="muted-inline">点击任意条目立即切换，支持上下调序、打乱剩余或追加推荐影片</span><div className="actions">{live.activeQueue.length>2&&<Button onClick={()=>{live.shuffleRemainingQueue();notify('已打乱剩余播放队列顺序。');}}>打乱剩余</Button>}{live.activeQueue.length>0&&<Button onClick={async()=>{const ids=Array.from(new Set(live.activeQueue.map(e=>e.media.nativeData?.mediaId).filter((id):id is number=>typeof id==='number'&&id>0)));if(!ids.length)return;try{await live.createPlaylistWithItems(`播放队列 ${new Date().toLocaleDateString('zh-CN')}`,ids);notify(`已将 ${ids.length} 部影片另存为新片单。`);}catch(err){notify(err instanceof Error?err.message:'另存为片单失败');}}}>另存为片单</Button>}</div></div>{live.activeQueue.length>0?<div className="table-wrap queue-table-scroll"><table><tbody>{live.activeQueue.map((entry,idx)=>{const isCurrent=(live.playback?.queueIndex??-1)===idx;return <tr key={`${entry.media.id}-${entry.position??'m'}-${idx}`} className={isCurrent?'is-current-queue-row':undefined}><td><small>{idx+1}</small></td><td><button type="button" className="text-button" onClick={()=>{void live.jumpPlayQueue(idx);}}>{isCurrent&&<Badge tone="amber">播放中</Badge>} {privacy&&entry.media.mediaType==='jav'?'隐私作品':entry.media.title}{entry.position!==undefined?` · ${formatClock(entry.position)}${entry.label?` (${entry.label})`:''}`:''}</button></td><td><div className="actions" style={{gap:4,justifyContent:'flex-end'}}><Button disabled={idx===0} aria-label="上移" title="上移" onClick={()=>live.movePlayQueueItem(idx,idx-1)}>↑</Button><Button disabled={idx===live.activeQueue.length-1} aria-label="下移" title="下移" onClick={()=>live.movePlayQueueItem(idx,idx+1)}>↓</Button><Button aria-label={`从队列移除第 ${idx+1} 项`} onClick={()=>live.removeFromPlayQueue(idx)}><X size={13}/></Button></div></td></tr>;})}</tbody></table></div>:<p className="tab-context">当前仅播放单部影片，可从下方一键追加推荐影片组成连续播放队列。</p>}{suggestions.length>0&&<div className="hub-section-card" style={{padding:'10px 12px'}}><div style={{fontSize:12,color:'var(--muted)',marginBottom:8}}>推荐追加到队尾（猜你想看）</div><div style={{display:'flex',flexDirection:'column',gap:6}}>{suggestions.map(s=><div key={s.id} style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8}}><span style={{fontSize:12.5,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{privacy&&s.mediaType==='jav'?'隐私作品':s.title}</span><Button style={{minHeight:26,padding:'2px 9px',fontSize:11.5,flexShrink:0}} onClick={()=>{const added=live.appendToPlayQueue([s],curMedia);if(added)notify(`已将「${s.title}」加入接下来播放队尾。`);}}><Plus size={12}/>追加</Button></div>)}</div></div>}</div></Modal>;})()}
 {liveMode&&notesHubOpen&&<Suspense fallback={null}><NotesHubModal privacy={privacy} queryMedia={live.queryMedia} onPlay={m=>actions.play(m)} onOpenDetail={m=>actions.open(m)} onOpenMediaId={mid=>{setNotesHubOpen(false);go('detail',`live:media:${mid}`);}} onSaved={live.reload} onNotify={notify} onClose={()=>setNotesHubOpen(false)}/></Suspense>}
 {liveMode&&bookmarksOpen&&<Suspense fallback={null}><BookmarksWallModal privacy={privacy} onNotify={notify} onOpenDetail={mediaId=>{setBookmarksOpen(false);go('detail',`live:media:${mediaId}`);}} onPlayAt={async(mediaId,position)=>{const target=items.find(m=>m.nativeData?.mediaId===mediaId)??await live.loadDetail(mediaId,new AbortController().signal).catch(()=>null);if(target){setBookmarksOpen(false);void live.startPlay(target,position);}else notify('未找到对应视频。');}} onPlayReel={async bmList=>{const mediaMap=new Map<number,Media>();for(const item of items){if(item.nativeData?.mediaId)mediaMap.set(item.nativeData.mediaId,item);}const missingIds=Array.from(new Set(bmList.map(b=>b.media_id).filter(id=>!mediaMap.has(id)))).slice(0,30);await Promise.all(missingIds.map(async id=>{const loaded=await live.loadDetail(id,new AbortController().signal).catch(()=>null);if(loaded)mediaMap.set(id,loaded);}));const queue=bmList.flatMap(b=>{const m=mediaMap.get(b.media_id);return m?[{media:m,position:b.position,endPosition:b.end_position,label:b.label,tag:b.tag}]:[];});if(!queue.length){notify('所选书签均无可用视频文件。');return;}void live.startPlayBookmarkQueue(queue);notify(`已开始跨片高光无损串烧（${queue.length} 个片段，PageUp/PageDown 可切下一段）。`);}} onClose={()=>setBookmarksOpen(false)}/></Suspense>}
 {liveMode&&catalogHubOpen&&<LiveCatalogHubModal facets={live.facets} onSelect={(_kind,value)=>{go('all');setLibraryQueries(prev=>({...prev,all:value}));}} onClose={()=>setCatalogHubOpen(false)}/>}
 {randomPickerOpen&&<LiveRandomPickerModal items={items} liveQuery={liveMode?live.queryMedia:undefined} privacy={privacy} onOpen={m=>actions.open(m)} onPlay={m=>actions.play(m)} onClose={()=>setRandomPickerOpen(false)}/>}
 {recentRecycleOpen&&<LiveRecentRecycleModal onRestored={live.reload} onOpenAll={()=>setRecycleRecordsOpen(true)} onClose={()=>setRecentRecycleOpen(false)} notify={notify}/>}
 {recycleRecordsOpen&&<LiveRecycleRecordsModal onChanged={live.reload} onOpenPermissions={()=>go('management')} onClose={()=>setRecycleRecordsOpen(false)} notify={notify}/>}
 {customize&&<Modal title="安排你的首页" onClose={()=>setCustomize(false)}><div className="feature-preference"><h3>首页精选</h3><div className="actions"><Button aria-pressed={!pinnedFeature} onClick={()=>{setPinnedFeature('');setFeatureId('');}}>每日精选</Button><Button disabled={!hero} aria-pressed={Boolean(pinnedFeature)} onClick={()=>{if(hero){setPinnedFeature(hero.id);setFeatureId(hero.id);}}}>固定当前作品</Button></div><label className="checkbox-line" style={{marginTop:'8px'}}><input type="checkbox" checked={homeExcludeJav} onChange={e=>setHomeExcludeJav(e.target.checked)}/>今日精选排除 JAV 类型</label>{pinnedFeature&&<p>{featurePool.find(media=>media.id===pinnedFeature)?.title||'原固定作品已不在目录中'}{!homeFeatures.some(media=>media.id===pinnedFeature)&&' · 当前不可展示，已回退每日精选'}</p>}</div><div className="stack">{modules.map((name,i)=><div className="module-row" key={name}><GripVertical size={16}/><label className="checkbox-line"><input type="checkbox" checked={!hiddenModules.includes(name)} onChange={()=>setHomeLayout(layout=>({...layout,hidden:layout.hidden.includes(name)?layout.hidden.filter(n=>n!==name):[...layout.hidden,name]}))}/>{name}</label><Button disabled={i===0} onClick={()=>setHomeLayout(layout=>({...layout,order:layout.order.toSpliced(i-1,2,layout.order[i],layout.order[i-1])}))}>上移</Button><Button disabled={i===modules.length-1} onClick={()=>setHomeLayout(layout=>({...layout,order:layout.order.toSpliced(i,2,layout.order[i+1],layout.order[i])}))}>下移</Button></div>)}</div><div className="dialog-actions"><Button onClick={resetLayout}>恢复默认首页</Button></div></Modal>}
 <ContextMenuHost/>
 </div>;
}
try{
 const savedTheme=localStorage.getItem('cinema-os-v2:theme');
 if(savedTheme){
  const t=JSON.parse(savedTheme);
  if(typeof t==='string'&&t){
   document.documentElement.dataset.theme=t;
   document.documentElement.dataset.colorScheme=isLightTheme(t)?'light':'dark';
  }
 }
}catch{}
createRoot(document.getElementById('root')!).render(!window.cinemaReadOnly&&window.cinemaScraper?<Suspense fallback={<div className="skeleton"/>}><ScraperWorkspace/></Suspense>:<App/>);
