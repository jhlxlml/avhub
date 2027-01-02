import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {ArrowLeft,Play,Heart,Plus,RefreshCw,Pencil,Check,Star,ZoomIn,ChevronLeft,ChevronRight,FolderOpen,ExternalLink,ImagePlus,RotateCcw,RotateCw,FileCog,Trash2,Eye,X,Copy,Film,Sparkles} from 'lucide-react';
import {Badge,Button,SectionTitle,Notice,MoreMenu,Empty,Modal} from '../components/ui';
import {ActorAvatar} from '../components/ActorAvatar';
import {AiSubtitleStudioModal,type AiSubTranslatePrefs} from '../components/AiSubtitleStudioModal';
import {SubtitleEditorModal} from '../components/SubtitleEditorModal';
import {OnlineSubtitleModal} from '../components/OnlineSubtitleModal';
import {VersionCompareModal} from '../components/VersionCompareModal';
import {ContactSheetModal} from '../components/ContactSheetModal';
import {DetailBookmarksSection} from '../components/DetailBookmarksSection';
import {getCachedScraperCover,getScraperSnapshot,useLiveArtwork} from '../hooks/useLiveArtwork';
import {addLiveBookmark,attachLiveSubtitle,curateLiveMedia,deleteLiveAttachedSubtitle,detectSubtitleLang,exportLiveSubtitle,fetchLiveCoverCandidates,fetchLiveHoverPreview,fetchLiveMediaVersions,formatBytes,formatClock,getLivePlaybackState,listLiveGallery,loadLiveGalleryImage,patchLivePlaybackState,readLiveSubtitleContent,runLiveAppCommand,setLiveUserNote,toUploadableCoverDataUrl,uploadLiveGalleryImage,uploadLiveSubtitleFile,type LiveCoverCandidate,type LiveMediaVersion,type LivePlaybackState,type LiveSubtitleEntry} from '../services/LiveCatalog';
import {isMediaPrivate,type PrivacyScope} from '../services/privacy';
import {recognizeQuery} from '../../engine/query.mjs';
import type {RecordItem,Snapshot} from '../../engine/contracts.mjs';
import type {Actor,Media} from '../types/catalog';
import type {MediaActions} from './Library';
const autoSyncedCovers=new Set<number>();
const skippedAutoCovers=new Set<number>();
const heroOrientationCache=new Map<string,'landscape'|'portrait'>();
const artCacheKey=(src:string)=>src.length>256?`${src.length}:${src.slice(0,96)}:${src.slice(-64)}`:src;
const liveGalleryPathCache=new Map<number,string[]>();
const liveGalleryCache=new Map<number,{src:string;label:string;cover:boolean}[]>();
const scraperGalleryCache=new Map<string,{src:string;label:string;cover:boolean}[]>();
export function Detail({media:rawMedia,privacy,privacyScope='all',actions,back,onActor,onBrowse,onCopy,onTagClick,onScrape,onEdit,onEpisode,onWatched,onRating,onBind,onReingestSidecar,onFileAction,onClearHistory,onResetCover,onSyncCover,onUploadCover,onRetryThumbnail,onRevealFile,onOpenFile,onAddTag,onRemoveTag,onLiveScrape,onPlayNext,onPlayAt,onPlayReel,onOpenMediaId,seriesEpisodes=[],readOnly=false,showLocalHeader=false}:{media:Media;privacy:boolean;privacyScope?:PrivacyScope;actions:MediaActions;back:()=>void;onActor:(a:Actor)=>void;onBrowse:(q:string)=>void;onCopy?:(text:string,label:string)=>void;onTagClick?:(tag:string)=>void;onScrape:()=>void;onEdit:()=>void;onEpisode:(id:string,watched:boolean)=>void;onWatched?:(m:Media)=>void;onRating?:(m:Media,rating:number|null)=>void;onBind?:(m:Media)=>void;onReingestSidecar?:(m:Media)=>void;onFileAction?:(m:Media)=>void;onClearHistory?:(m:Media)=>void;onResetCover?:(m:Media)=>void;onSyncCover?:(m:Media,dataUrl:string)=>void;onUploadCover?:(m:Media,dataUrl:string)=>void;onRetryThumbnail?:(m:Media)=>void;onRevealFile?:(m:Media)=>void;onOpenFile?:(m:Media)=>void;onAddTag?:(m:Media,tag:string)=>void;onRemoveTag?:(m:Media,tag:string)=>void;onLiveScrape?:(m:Media)=>void;onPlayNext?:(m:Media)=>void;onPlayAt?:(m:Media,seconds:number)=>void;onPlayReel?:(entries:{media:Media;position:number;endPosition?:number|null;label?:string;tag?:string}[])=>void;onOpenMediaId?:(mediaId:number)=>void;seriesEpisodes?:readonly Media[];readOnly?:boolean;showLocalHeader?:boolean}){
 const m=useLiveArtwork(rawMedia,true);
 const coverPicker=useRef<HTMLInputElement>(null);
 const galleryPicker=useRef<HTMLInputElement>(null);
 const [galleryUploading,setGalleryUploading]=useState(false);
 const [newTag,setNewTag]=useState('');
 const [userNoteDraft,setUserNoteDraft]=useState(rawMedia.nativeData?.userNote??'');
 const [userNoteSaved,setUserNoteSaved]=useState(rawMedia.nativeData?.userNote??'');
 const [noteSaving,setNoteSaving]=useState(false);
 const [noteStatus,setNoteStatus]=useState('');
 const [noteEditing,setNoteEditing]=useState(!(rawMedia.nativeData?.userNote??'').trim());
 const noteInputRef=useRef<HTMLTextAreaElement>(null);
 const [transcriptOpen,setTranscriptOpen]=useState(false);
 const [transcriptPath,setTranscriptPath]=useState('');
 const [transcriptQuery,setTranscriptQuery]=useState('');
 const [transcriptEntries,setTranscriptEntries]=useState<LiveSubtitleEntry[]>([]);
 const [transcriptLoading,setTranscriptLoading]=useState(false);
 useEffect(()=>{setTranscriptOpen(false);setTranscriptPath('');setTranscriptQuery('');setTranscriptEntries([]);},[rawMedia.id]);
 useEffect(()=>{
  const id=m.nativeData?.mediaId;
  if(!transcriptOpen||!id||!transcriptPath)return;
  const ctrl=new AbortController();
  setTranscriptLoading(true);
  void readLiveSubtitleContent(id,transcriptPath,ctrl.signal).then(res=>{if(!ctrl.signal.aborted)setTranscriptEntries(res.entries);}).catch(()=>{if(!ctrl.signal.aborted)setTranscriptEntries([]);}).finally(()=>{if(!ctrl.signal.aborted)setTranscriptLoading(false);});
  return ()=>ctrl.abort();
 },[transcriptOpen,m.nativeData?.mediaId,transcriptPath]);
 useEffect(()=>{
  const initial=rawMedia.nativeData?.userNote??'';
  setUserNoteDraft(initial);setUserNoteSaved(initial);setNoteStatus('');setNoteEditing(!initial.trim());
 },[rawMedia.id,rawMedia.nativeData?.userNote]);
 useEffect(()=>{
  const mediaId=rawMedia.nativeData?.mediaId;
  if(!mediaId)return;
  const onSynced=(ev:Event)=>{
   const d=(ev as CustomEvent<{mediaId?:number;kind?:string}>).detail;
   if(!d||d.mediaId!==mediaId)return;
   if(d.kind==='gallery-updated'){
    liveGalleryPathCache.delete(mediaId);
    liveGalleryCache.delete(mediaId);
   }else if(d.kind==='cover-updated'){
    skippedAutoCovers.add(mediaId);
    autoSyncedCovers.add(mediaId);
   }
  };
  window.addEventListener('avhub:media-synced',onSynced);
  return ()=>window.removeEventListener('avhub:media-synced',onSynced);
 },[rawMedia.nativeData?.mediaId]);
 useEffect(()=>{
  const el=noteInputRef.current;
  if(!el||!noteEditing)return;
  el.style.height='auto';
  el.style.height=`${Math.min(520,Math.max(136,el.scrollHeight))}px`;
 },[userNoteDraft,noteEditing]);
 const [hoverRating,setHoverRating]=useState(0);
 const [tab,setTab]=useState('overview'),[season,setSeason]=useState(m.mediaType==='series'||m.mediaType==='anime'?m.seasons[0]?.number??1:1),[part,setPart]=useState(0),[image,setImage]=useState(''),[fullOverview,setFullOverview]=useState(false);
 const [lbZoom,setLbZoom]=useState(1),[lbPan,setLbPan]=useState({x:0,y:0}),[lbCoverState,setLbCoverState]=useState<'idle'|'saving'|'done'>('idle');
 const lbDrag=useRef<{x:number;y:number;px:number;py:number}|null>(null);
 useEffect(()=>{setLbZoom(1);setLbPan({x:0,y:0});setLbCoverState('idle');},[image]);
 const [framePickerOpen,setFramePickerOpen]=useState(false),[frameLoading,setFrameLoading]=useState(false),[frameError,setFrameError]=useState(''),[frameCandidates,setFrameCandidates]=useState<LiveCoverCandidate[]>([]),[frameDuration,setFrameDuration]=useState(0),[selectedFrameIdx,setSelectedFrameIdx]=useState(0),[customSecond,setCustomSecond]=useState(0),[grabbingCustom,setGrabbingCustom]=useState(false);
 useEffect(()=>{
  const mediaId=m.nativeData?.mediaId;
  if(!framePickerOpen||m.dataOrigin!=='live'||!mediaId)return;
  const controller=new AbortController();
  setFrameLoading(true);setFrameError('');setFrameCandidates([]);setSelectedFrameIdx(0);
  void fetchLiveCoverCandidates(mediaId,undefined,controller.signal).then(res=>{
   if(controller.signal.aborted)return;
   setFrameDuration(res.duration);
   setCustomSecond(Math.round(res.duration*0.25));
   setFrameCandidates(res.frames);
   if(!res.frames.length)setFrameError('未能从视频中抽取到有效帧。');
  }).catch(err=>{
   if(!controller.signal.aborted)setFrameError(err instanceof Error?err.message:'抽取候选帧失败');
  }).finally(()=>{
   if(!controller.signal.aborted)setFrameLoading(false);
  });
  return ()=>controller.abort();
 },[framePickerOpen,m.dataOrigin,m.nativeData?.mediaId]);
 useEffect(()=>{setFramePickerOpen(false);setStoryboardFrames([]);setStoryboardError('');},[m.id]);
 const [storyboardCount,setStoryboardCount]=useState<9|12>(9);
 const [storyboardFrames,setStoryboardFrames]=useState<LiveCoverCandidate[]>([]);
 const [storyboardLoading,setStoryboardLoading]=useState(false);
 const [storyboardError,setStoryboardError]=useState('');
 const [quickStripFrames,setQuickStripFrames]=useState<string[]>([]);
 useEffect(()=>{
  setQuickStripFrames([]);
  const mediaId=m.nativeData?.mediaId;
  if(m.dataOrigin!=='live'||!mediaId||m.fileState==='missing'||isMediaPrivate(privacy,m.mediaType,privacyScope))return;
  const ctrl=new AbortController();
  const timer=window.setTimeout(()=>{
   void fetchLiveHoverPreview(mediaId,ctrl.signal).then(frames=>{
    if(!ctrl.signal.aborted&&frames.length>1)setQuickStripFrames(frames);
   }).catch(()=>{});
  },220);
  return ()=>{window.clearTimeout(timer);ctrl.abort();};
 },[m.dataOrigin,m.nativeData?.mediaId,m.fileState,privacy,m.mediaType]);
 const generateStoryboard=async(targetCount:9|12=storyboardCount)=>{
  const mediaId=m.nativeData?.mediaId;
  if(!mediaId)return;
  setStoryboardLoading(true);setStoryboardError('');
  try{
   const res=await fetchLiveCoverCandidates(mediaId,undefined,undefined,targetCount);
   setStoryboardFrames(res.frames);
   if(!res.frames.length)setStoryboardError('未能从视频中抽取到预览帧。');
  }catch(err){setStoryboardError(err instanceof Error?err.message:'生成时间轴预览失败');}
  finally{setStoryboardLoading(false);}
 };
 const [playbackState,setPlaybackState]=useState<LivePlaybackState|null>(null),[subSaving,setSubSaving]=useState(false),[subNotice,setSubNotice]=useState(''),[subDragOver,setSubDragOver]=useState(false);
 useEffect(()=>{
  const mediaId=m.nativeData?.mediaId;
  if(m.dataOrigin!=='live'||!mediaId||m.fileState==='missing')return;
  let dragDepth=0;
  const hasFiles=(e:DragEvent)=>Boolean(e.dataTransfer&&Array.from(e.dataTransfer.types).includes('Files'));
  const onEnter=(e:DragEvent)=>{if(!hasFiles(e))return;e.preventDefault();dragDepth++;setSubDragOver(true);};
  const onOver=(e:DragEvent)=>{if(!hasFiles(e))return;e.preventDefault();if(e.dataTransfer)e.dataTransfer.dropEffect='copy';};
  const onLeave=(e:DragEvent)=>{if(!hasFiles(e))return;dragDepth=Math.max(0,dragDepth-1);if(dragDepth===0)setSubDragOver(false);};
  const onDrop=async(e:DragEvent)=>{
   if(!hasFiles(e))return;
   e.preventDefault();dragDepth=0;setSubDragOver(false);
   const files=Array.from(e.dataTransfer?.files??[]).filter(f=>/\.(srt|ass|ssa|vtt)$/i.test(f.name)&&f.size>0&&f.size<=16*1024*1024);
   if(!files.length){setTab('technical');setSubNotice('未检测到有效外挂字幕文件（支持 .srt / .ass / .ssa / .vtt，≤ 16 MB）。');return;}
   setSubSaving(true);setSubNotice('');
   try{
    let lastPath='';let count=0;
    for(const file of files.slice(0,8)){
     const dataUrl=await new Promise<string>(resolve=>{const r=new FileReader();r.onload=()=>resolve(typeof r.result==='string'?r.result:'');r.onerror=()=>resolve('');r.readAsDataURL(file);});
     const idx=dataUrl.indexOf(',');
     if(idx<0)continue;
     const res=await uploadLiveSubtitleFile(mediaId,file.name,dataUrl.slice(idx+1));
     if(typeof res.path==='string'&&res.path)lastPath=res.path;
     count++;
    }
    const refreshed=await getLivePlaybackState(mediaId);
    setPlaybackState(refreshed);
    if(lastPath&&refreshed.source){
     await patchLivePlaybackState(mediaId,refreshed.source,{subtitle:lastPath});
     setPlaybackState(prev=>prev?{...prev,subtitle:lastPath}:prev);
    }
    setTab('technical');
    setSubNotice(count>1?`已拖放关联 ${count} 份外挂字幕，并设为默认字幕。`:`已拖放关联字幕「${files[0].name}」并设为默认字幕。`);
   }catch(err){setTab('technical');setSubNotice(err instanceof Error?err.message:'拖放关联字幕失败');}
   finally{setSubSaving(false);}
  };
  window.addEventListener('dragenter',onEnter);window.addEventListener('dragover',onOver);window.addEventListener('dragleave',onLeave);window.addEventListener('drop',onDrop);
  return ()=>{window.removeEventListener('dragenter',onEnter);window.removeEventListener('dragover',onOver);window.removeEventListener('dragleave',onLeave);window.removeEventListener('drop',onDrop);setSubDragOver(false);};
 },[m.dataOrigin,m.nativeData?.mediaId,m.fileState]);
 useEffect(()=>{
  if(!framePickerOpen||frameDuration<=1)return;
  const onStep=(e:KeyboardEvent)=>{
   const target=e.target as HTMLElement|null;
   if(target&&(target.tagName==='INPUT'||target.tagName==='TEXTAREA'||target.tagName==='SELECT'))return;
   if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
    e.preventDefault();
    const delta=(e.shiftKey?5:1)*(e.key==='ArrowRight'?1:-1);
    setCustomSecond(s=>Math.max(0,Math.min(Math.floor(frameDuration),s+delta)));
   }
  };
  window.addEventListener('keydown',onStep);
  return ()=>window.removeEventListener('keydown',onStep);
 },[framePickerOpen,frameDuration]);
 const [aiSubOpen,setAiSubOpen]=useState(false);
 const [onlineSubOpen,setOnlineSubOpen]=useState(false);
 const [aiSubMode,setAiSubMode]=useState<'generate'|'translate'>('generate');
 const [aiSubSourcePath,setAiSubSourcePath]=useState('');
 const [subEditTarget,setSubEditTarget]=useState<{name:string;path:string}|null>(null);
 const [aiCurateBusy,setAiCurateBusy]=useState<''|'overview'|'tags'|'note'>('');
 const [aiCurateErr,setAiCurateErr]=useState('');
 const [aiOverviewOverride,setAiOverviewOverride]=useState<string|null>(null);
 const [aiSuggestedTags,setAiSuggestedTags]=useState<string[]>([]);
 useEffect(()=>{setAiOverviewOverride(null);setAiSuggestedTags([]);setAiCurateErr('');},[m.id]);
 const [aiSubTrans,setAiSubTrans]=useState<AiSubTranslatePrefs>(()=>{
  try{
   const raw=localStorage.getItem('cinema-os-v2:ai-sub-translate');
   if(raw){
    const o=JSON.parse(raw) as Record<string,unknown>;
    return {
     provider:o.provider==='llama_cpp'||o.provider==='google'?o.provider:'none',
     targetLang:o.targetLang==='zh-TW'||o.targetLang==='en'||o.targetLang==='ja'?o.targetLang:'zh-CN',
     bilingual:o.bilingual!==false,
     bilingualAss:o.bilingualAss!==false,
     llamaUrl:typeof o.llamaUrl==='string'&&o.llamaUrl?o.llamaUrl:'http://127.0.0.1:8080',
     llamaModel:typeof o.llamaModel==='string'?o.llamaModel:'',
     llamaApiKey:typeof o.llamaApiKey==='string'?o.llamaApiKey:'',
     customPrompt:typeof o.customPrompt==='string'?o.customPrompt:'',
     autoSetDefault:o.autoSetDefault!==false,
    };
   }
  }catch{}
  return {provider:'none',targetLang:'zh-CN',bilingual:true,bilingualAss:true,llamaUrl:'http://127.0.0.1:8080',llamaModel:'',llamaApiKey:'',customPrompt:'',autoSetDefault:true};
 });
 const updateAiSubTrans=(patch:Partial<AiSubTranslatePrefs>)=>setAiSubTrans(prev=>{const next={...prev,...patch};try{localStorage.setItem('cinema-os-v2:ai-sub-translate',JSON.stringify(next));}catch{}return next;});
 const [versions,setVersions]=useState<LiveMediaVersion[]>([]);
 const [versionCompareOpen,setVersionCompareOpen]=useState(false);
 const [contactSheetOpen,setContactSheetOpen]=useState(false);
 const [trackMenu,setTrackMenu]=useState<{kind:'audio'|'subtitle';top:number;left:number}|null>(null);
 const trackMenuRef=useRef<HTMLDivElement>(null);
 const trackPopoverRef=useRef<HTMLDivElement>(null);
 const openTrackMenu=(kind:'audio'|'subtitle',el:HTMLButtonElement)=>{
  if(trackMenu?.kind===kind){setTrackMenu(null);return;}
  const r=el.getBoundingClientRect();
  const menuW=320;
  const left=Math.max(12,Math.min(window.innerWidth-menuW-12,r.left));
  const top=Math.min(window.innerHeight-180,r.bottom+6);
  setTrackMenu({kind,top,left});
 };
 useEffect(()=>{
  if(!trackMenu)return;
  const onDown=(e:MouseEvent)=>{
   const t=e.target as Node;
   if(trackMenuRef.current?.contains(t)||trackPopoverRef.current?.contains(t))return;
   setTrackMenu(null);
  };
  const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')setTrackMenu(null);};
  const onScroll=()=>setTrackMenu(null);
  window.addEventListener('mousedown',onDown);
  window.addEventListener('keydown',onKey);
  window.addEventListener('scroll',onScroll,{passive:true});
  window.addEventListener('resize',onScroll,{passive:true});
  return ()=>{window.removeEventListener('mousedown',onDown);window.removeEventListener('keydown',onKey);window.removeEventListener('scroll',onScroll);window.removeEventListener('resize',onScroll);};
 },[trackMenu]);
 useEffect(()=>{
  const mediaId=m.nativeData?.mediaId;
  if(m.dataOrigin!=='live'||!mediaId){setVersions([]);return;}
  const controller=new AbortController();
  void fetchLiveMediaVersions(mediaId,controller.signal).then(items=>{
   if(!controller.signal.aborted)setVersions(items);
  }).catch(()=>{if(!controller.signal.aborted)setVersions([]);});
  return ()=>controller.abort();
 },[m.dataOrigin,m.nativeData?.mediaId]);
 useEffect(()=>{
  const mediaId=m.nativeData?.mediaId;
  if(m.dataOrigin!=='live'||!mediaId||m.fileState==='missing'){setPlaybackState(null);setSubNotice('');return;}
  const controller=new AbortController();
  void getLivePlaybackState(mediaId,controller.signal).then(st=>{
   if(!controller.signal.aborted){setPlaybackState(st);setSubNotice('');}
  }).catch(()=>{if(!controller.signal.aborted)setPlaybackState(null);});
  return ()=>controller.abort();
 },[m.dataOrigin,m.nativeData?.mediaId,m.fileState]);
 const embeddedSubs=m.nativeData?.embeddedSubtitles??[];
 const audioTracks=m.nativeData?.audioTracks??[];
 const externalSubs=playbackState?.externalSubtitles??[];
 const totalSubCount=embeddedSubs.length+externalSubs.length;
 const preferredSubLang=(()=>{try{return localStorage.getItem('cinema-os-v2:subtitle-preferred-lang')||'auto';}catch{return 'auto';}})();
 const preferredSubMatch=preferredSubLang!=='auto'?(externalSubs.find(sub=>detectSubtitleLang(sub.name)?.code===preferredSubLang)?.path??(()=>{const emb=embeddedSubs.find(sub=>detectSubtitleLang(`${sub.title||''} ${sub.language||''}`)?.code===preferredSubLang);return emb?`embedded:${emb.index}`:null;})()):null;
 const selectAudioTrack=async(nextAudio:number|null)=>{
  const mediaId=m.nativeData?.mediaId;
  if(!mediaId||!playbackState?.source||subSaving)return;
  setSubSaving(true);setSubNotice('');
  try{
   await patchLivePlaybackState(mediaId,playbackState.source,{audio:nextAudio});
   setPlaybackState(prev=>prev?{...prev,audio:nextAudio}:prev);
   setSubNotice(nextAudio===null?'已恢复自动选择音轨。':'已保存默认音轨，启动 MPV 时自动切换。');
  }catch(err){
   setSubNotice(err instanceof Error?err.message:'保存音轨偏好失败');
  }finally{
   setSubSaving(false);
  }
 };
 const selectSubtitle=async(nextSub:string|null)=>{
  const mediaId=m.nativeData?.mediaId;
  if(!mediaId||!playbackState?.source||subSaving)return;
  setSubSaving(true);setSubNotice('');
  try{
   await patchLivePlaybackState(mediaId,playbackState.source,{subtitle:nextSub});
   setPlaybackState(prev=>prev?{...prev,subtitle:nextSub}:prev);
   setSubNotice(nextSub===null?'已恢复自动选择字幕。':nextSub===''?'已设为默认关闭字幕。':'已保存默认字幕，启动 MPV 时自动加载。');
  }catch(err){
   setSubNotice(err instanceof Error?err.message:'保存字幕偏好失败');
  }finally{
   setSubSaving(false);
  }
 };
 const live=m.dataOrigin==='live';
 const [heroOrientation,setHeroOrientation]=useState<'unknown'|'landscape'|'portrait'>(()=>m.backdrop?(heroOrientationCache.get(artCacheKey(m.backdrop))??'unknown'):'unknown');
 const [posterLandscape,setPosterLandscape]=useState(()=>(m.backdrop&&heroOrientationCache.get(artCacheKey(m.backdrop))?heroOrientationCache.get(artCacheKey(m.backdrop))==='landscape':live));
 const heroArtRef=useRef<HTMLImageElement>(null);
 const [scraperGallery,setScraperGallery]=useState<{src:string;label:string;cover:boolean}[]>([]);
 const [liveGalleryPaths,setLiveGalleryPaths]=useState<string[]>([]);
 const [liveGallery,setLiveGallery]=useState<{src:string;label:string;cover:boolean}[]>([]);
 const [matchedRecord,setMatchedRecord]=useState<RecordItem|null>(null);
 useEffect(()=>{
  const cached=m.backdrop?heroOrientationCache.get(artCacheKey(m.backdrop)):undefined;
  setPosterLandscape(cached?cached==='landscape':live);
 },[m.id,m.backdrop,live]);
 useEffect(()=>{
  const mediaId=m.nativeData?.mediaId;
  if(!live||!mediaId){setLiveGalleryPaths([]);setLiveGallery([]);return;}
  const cachedImgs=liveGalleryCache.get(mediaId);
  if(cachedImgs){setLiveGallery(cachedImgs);}else{setLiveGallery([]);}
  const cachedPaths=liveGalleryPathCache.get(mediaId);
  if(cachedPaths){setLiveGalleryPaths(cachedPaths);return;}
  setLiveGalleryPaths([]);
  const controller=new AbortController();
  void listLiveGallery(mediaId,controller.signal).then(paths=>{
   if(controller.signal.aborted)return;
   liveGalleryPathCache.set(mediaId,paths);
   setLiveGalleryPaths(paths);
  }).catch(()=>{});
  return ()=>controller.abort();
 },[live,m.nativeData?.mediaId]);
 useEffect(()=>{
  const mediaId=m.nativeData?.mediaId;
  if((tab!=='gallery'&&!image)||!live||!mediaId||!liveGalleryPaths.length)return;
  if(liveGalleryCache.has(mediaId)){setLiveGallery(liveGalleryCache.get(mediaId)!);return;}
  const controller=new AbortController();
  void Promise.all(liveGalleryPaths.map(async (p,i)=>{
   const dataUrl=await loadLiveGalleryImage(p,controller.signal).catch(()=>'');
   return dataUrl?{src:dataUrl,label:`本地剧照 ${String(i+1).padStart(2,'0')}`,cover:false}:null;
  })).then(items=>{
   if(controller.signal.aborted)return;
   const loaded=items.filter((item):item is {src:string;label:string;cover:boolean}=>Boolean(item));
   liveGalleryCache.set(mediaId,loaded);
   setLiveGallery(loaded);
  }).catch(()=>{});
  return ()=>controller.abort();
 },[tab,image,live,m.nativeData?.mediaId,liveGalleryPaths]);
 useEffect(()=>{
  setScraperGallery([]);setMatchedRecord(null);
  if(!live||!window.cinemaScraper)return;
  let cancelled=false;
  const rawCode=m.mediaType==='jav'&&m.number?m.number:m.title;
  const rec=recognizeQuery(rawCode,'jav');
  const targetNorm=rec.normalizedNumber.toUpperCase();
  const targetTitle=m.title.trim().toLowerCase();
  void getScraperSnapshot().then(snap=>{
   if(cancelled)return;
   const matched=snap.records?.find((r:RecordItem)=>{
    const num=typeof r.fields.number==='string'?r.fields.number.replace(/[^A-Za-z0-9]/g,'').toUpperCase():'';
    const norm=typeof r.fields.normalizedNumber==='string'?r.fields.normalizedNumber.toUpperCase():num;
    if(targetNorm&&norm&&norm===targetNorm)return true;
    const title=typeof r.fields.title==='string'?r.fields.title.trim().toLowerCase():'';
    return Boolean(title&&targetTitle&&(title===targetTitle||targetTitle.includes(title)));
   })??null;
   if(!cancelled)setMatchedRecord(matched);
  }).catch(()=>{});
  return ()=>{cancelled=true;};
 },[live,m.id,m.title,m.mediaType]);
 useEffect(()=>{
  if((tab!=='gallery'&&!image)||!live||!window.cinemaScraper||!matchedRecord?.assets?.length)return;
  const cached=scraperGalleryCache.get(matchedRecord.id);
  if(cached){setScraperGallery(cached);return;}
  let cancelled=false;
  void Promise.all(matchedRecord.assets.map(async asset=>{
   const img=await window.cinemaScraper!.command({op:'image',id:matchedRecord.id,assetId:asset.id,optional:true}).catch(()=>null) as {dataUrl?:unknown}|null;
   if(!img||typeof img.dataUrl!=='string'||!img.dataUrl.startsWith('data:image/'))return null;
   const label=asset.variant==='original'?'完整封面':asset.variant==='thumbnail'?'来源缩略图':asset.role==='poster'?'海报':asset.role==='backdrop'?'横幅':'剧照';
   return {src:img.dataUrl,label,cover:asset.role==='poster'||asset.role==='backdrop'||asset.variant==='original'};
  })).then(items=>{
   if(cancelled)return;
   const loaded=items.filter((item):item is {src:string;label:string;cover:boolean}=>Boolean(item));
   scraperGalleryCache.set(matchedRecord.id,loaded);
   setScraperGallery(loaded);
  }).catch(()=>{});
  return ()=>{cancelled=true;};
 },[tab,image,live,matchedRecord]);
 const jav=m.mediaType==='jav',episodic=m.mediaType==='series'||m.mediaType==='anime',hidden=isMediaPrivate(privacy,m.mediaType,m.dataOrigin==='live'?privacyScope:'jav');
 const rStr=(k:string)=>matchedRecord&&typeof matchedRecord.fields[k]==='string'?matchedRecord.fields[k] as string:'';
 const rGenres=matchedRecord&&Array.isArray(matchedRecord.fields.genres)?matchedRecord.fields.genres.filter((g):g is string=>typeof g==='string'):[];
 const rCast:Actor[]=matchedRecord&&Array.isArray(matchedRecord.fields.cast)?matchedRecord.fields.cast.flatMap(item=>{if(!item||typeof item!=='object'||Array.isArray(item))return [];const a=item as Record<string,unknown>;const name=typeof a.name==='string'?a.name:'';if(!name)return [];return [{id:`c6:${name}`,name,aliases:Array.isArray(a.aliases)?a.aliases.filter((x):x is string=>typeof x==='string'):[],category:matchedRecord.mediaType==='jav'?'jav':'general',portrait:typeof a.portrait==='string'?a.portrait:'',biography:'',sourceRecords:[]}];}):[];
 const rYear=matchedRecord&&typeof matchedRecord.fields.year==='number'?matchedRecord.fields.year:0;
 const rSources=matchedRecord?matchedRecord.sources.map(s=>({provider:s.provider,externalId:s.externalId,updatedAt:s.at,fields:Object.fromEntries(Object.entries(s.fields).map(([k,v])=>[k,typeof v==='string'?v:JSON.stringify(v)])),raw:{}})):[];
 const displayGenres=m.genres.length?m.genres:rGenres;
 const displayCast=m.cast.length?m.cast:rCast;
 const displayOverview=m.overview||rStr('localizedOverview')||rStr('overview');
 const displayOriginal=m.originalTitle||rStr('originalTitle');
 const displayLocalized=m.localizedTitle||rStr('localizedTitle')||rStr('title');
 const displayDirector=m.director||rStr('director');
 const displayYear=m.year||rYear||(rStr('releaseDate')?Number(rStr('releaseDate').slice(0,4))||0:0);
 const displaySources=m.sourceRecords.length?m.sourceRecords:rSources;
 const displayFieldSources=Object.keys(m.fieldSources).length?m.fieldSources:(matchedRecord?.fieldSources??{});
 const displayManualEdits=Object.keys(m.manualEdits).length?m.manualEdits:Object.fromEntries(Object.entries(matchedRecord?.manualEdits??{}).map(([k,v])=>[k,typeof v==='string'?v:JSON.stringify(v)]));
 const isJavView=jav||matchedRecord?.mediaType==='jav';
 const javNumber=jav?m.number:rStr('number');
 const javRelease=jav?m.releaseDate:rStr('releaseDate');
 const javMaker=jav?m.maker:rStr('maker');
 const javLabel=jav?m.label:rStr('label');
 const javSeries=jav?m.seriesName:rStr('seriesName');
 const javStudio=jav?m.studio:rStr('studio');
 const javContentId=jav?m.contentId:rStr('contentId');
 const fields=isJavView?[['番号',javNumber],['中文标题',displayLocalized],['原名',displayOriginal],['发行日期',javRelease],['导演',displayDirector],['片商',javMaker],['厂牌',javLabel],['系列',javSeries],['工作室',javStudio],['内容 ID',javContentId],['演员别名',jav?Object.entries(m.actorAliases).map(([k,v])=>`${k}: ${v.join(' / ')}`).join('；'):''],['字幕',jav?m.subtitleInfo.join(' / '):''],['预告片',jav?m.trailer||'':''],['分段',jav&&m.parts.length?`${m.parts.length} 段 · 当前 Part ${part+1}`:'']]:[['原名',displayOriginal],['中文名称',displayLocalized],['导演',displayDirector],['发行年份',displayYear?String(displayYear):''],['评分来源',m.ratingSource]];
 const primaryFields=live?fields.filter(([name,val])=>Boolean(val)&&name!=='内容 ID'&&!(name==='评分来源'&&val==='未提供来源评分')):fields.filter(([name])=>jav?['发行日期','片商','系列','字幕'].includes(name):name==='导演');
 const extraFields=fields.filter(field=>!primaryFields.includes(field)&&(live?Boolean(field[1])&&!(field[0]==='评分来源'&&field[1]==='未提供来源评分'):true));
 const cover=jav?(m.cover||(live?m.poster:'')):(live?m.poster:'');
 const stills=Array.from(new Set([...m.gallery,...(jav?m.screenshots:[])])).filter(src=>src&&src!==cover);
 const baseGallery=[...(cover?[{src:cover,label:'完整封面',cover:true}]:[]),...liveGallery,...stills.map((src,index)=>({src,label:'剧照 '+String(index+1).padStart(2,'0'),cover:false}))];
 const effectiveScraperGallery=liveGallery.length>0?scraperGallery.filter(s=>s.cover):scraperGallery;
 const galleryImages=effectiveScraperGallery.length?[...effectiveScraperGallery,...baseGallery.filter(b=>!effectiveScraperGallery.some(s=>s.src===b.src))]:baseGallery;
 useEffect(()=>{
  if(!image||hidden)return;
  const step=(dir:'back'|'forward')=>{
   if(galleryImages.length<=1){if(dir==='back')setImage('');return;}
   const idx=galleryImages.findIndex(item=>item.src===image);
   const cur=idx>=0?idx:0;
   setImage(galleryImages[(cur+(dir==='forward'?1:-1)+galleryImages.length)%galleryImages.length].src);
  };
  let lastAt=0;
  const handle=(dir:'back'|'forward')=>{const now=Date.now();if(now-lastAt<120)return;lastAt=now;step(dir);};
  const unsub=window.cinemaReadOnly?.onNav?.(handle);
  const onUp=(e:MouseEvent)=>{if(e.button===3){e.preventDefault();handle('back');}else if(e.button===4){e.preventDefault();handle('forward');}};
  window.addEventListener('mouseup',onUp);
  return ()=>{unsub?.();window.removeEventListener('mouseup',onUp);};
 },[image,hidden,galleryImages]);
 const scrapedCover=live?(scraperGallery.find(i=>i.cover)?.src??scraperGallery[0]?.src??getCachedScraperCover(m.id)):'';
 useEffect(()=>{
  const id=m.nativeData?.mediaId;
  if(!live||!id||!scrapedCover||!onSyncCover||m.nativeData?.hasCustomCover||autoSyncedCovers.has(id)||skippedAutoCovers.has(id))return;
  autoSyncedCovers.add(id);
  onSyncCover(m,scrapedCover);
 },[live,m.nativeData?.mediaId,m.nativeData?.hasCustomCover,scrapedCover]);
 const useScrapedCover=Boolean(scrapedCover&&!m.nativeData?.hasCustomCover&&!(m.nativeData?.mediaId&&skippedAutoCovers.has(m.nativeData.mediaId)));
 const displayPoster=useScrapedCover?scrapedCover:(m.poster||scrapedCover);
 const displayBackdrop=useScrapedCover?scrapedCover:(m.backdrop||scrapedCover);
 const cachedScraperCount=matchedRecord&&scraperGalleryCache.has(matchedRecord.id)?scraperGalleryCache.get(matchedRecord.id)!.filter(item=>!item.cover).length:0;
 const galleryBadgeCount=(tab==='gallery'||!live)?galleryImages.length:Math.max(galleryImages.length,(cover?1:0)+(liveGalleryPaths.length>0?liveGalleryPaths.length:cachedScraperCount)+stills.length);
 const displayBackdropKey=displayBackdrop?artCacheKey(displayBackdrop):'';
 const lastHeroMediaIdRef=useRef(m.id);
 useEffect(()=>{
  const sameMedia=lastHeroMediaIdRef.current===m.id;
  lastHeroMediaIdRef.current=m.id;
  const img=heroArtRef.current;
  if(img?.complete&&img.naturalWidth>0&&displayBackdropKey){
   const next=img.naturalWidth>=img.naturalHeight*1.08?'landscape':'portrait';
   if(heroOrientationCache.size>=160){const oldest=heroOrientationCache.keys().next().value;if(oldest!==undefined)heroOrientationCache.delete(oldest);}
   heroOrientationCache.set(displayBackdropKey,next);
   setHeroOrientation(next);
  }else if(displayBackdropKey){
   const cached=heroOrientationCache.get(displayBackdropKey);
   if(cached)setHeroOrientation(cached);
   else if(!sameMedia)setHeroOrientation('unknown');
  }else{
   setHeroOrientation('unknown');
  }
 },[m.id,displayBackdropKey]);
 const portraitHero=Boolean(displayBackdrop&&!hidden&&heroOrientation==='portrait');
 const pendingHero=Boolean(displayBackdrop&&!hidden&&heroOrientation==='unknown');
 const selectedImage=galleryImages.find(item=>item.src===image)??(image&&image===displayPoster?{src:displayPoster,label:'完整封面',cover:true}:undefined),imageIndex=galleryImages.findIndex(item=>item.src===image);
 const fieldLabels:Record<string,string>={title:'标题',overview:'简介',originalTitle:'原名',localizedTitle:'中文名称',year:'年份',rating:'评分',director:'导演',releaseDate:'发行日期',number:'番号',normalizedNumber:'标准番号',contentId:'内容 ID',maker:'片商',label:'厂牌',seriesName:'系列',studio:'工作室',subtitleInfo:'字幕',genres:'类型标签'};
 const originFields=Array.from(new Set([...Object.keys(displayFieldSources),...Object.keys(displayManualEdits)]));
 const technicalFields=[['封装格式',m.technical.container],['视频编码',m.technical.video],['视频尺寸',m.technical.resolution],['音频编码',m.technical.audio],['色彩与动态范围',m.technical.color],['文件大小',m.technical.size]];
 const fileStateLabel=live?(m.fileState==='missing'?'文件缺失':'文件可用'):readOnly?'未连接视频':({online:'在线',offline:'离线',missing:'文件缺失',changed:'身份待确认',recycled:'已回收'})[m.fileState];
 useEffect(()=>setImage(''),[m.id,hidden]);
 useEffect(()=>{
  const onKey=(event:KeyboardEvent)=>{
   if(event.altKey&&event.key==='ArrowLeft'){event.preventDefault();back();return;}
   if(event.ctrlKey||event.metaKey||event.altKey)return;
   const target=event.target as HTMLElement|null;
   if(target&&(target.tagName==='INPUT'||target.tagName==='TEXTAREA'||target.tagName==='SELECT'||target.isContentEditable))return;
   if(document.querySelector('[role="dialog"]'))return;
   if(event.shiftKey&&event.key==='Enter'&&(!readOnly||live)){event.preventDefault();actions.play(m);return;}
   if(event.shiftKey)return;
   const k=event.key.toLowerCase();
   if(k==='f'&&(!readOnly||live)){event.preventDefault();actions.favorite(m);}
   else if(k==='w'&&onWatched){event.preventDefault();onWatched(m);}
   else if(k==='p'&&(!readOnly||live)){event.preventDefault();actions.playlist(m);}
   else if(k==='e'&&(onBind||(!readOnly&&!live))){event.preventDefault();if(onBind)onBind(m);else onEdit();}
  };
  window.addEventListener('keydown',onKey);
  return ()=>window.removeEventListener('keydown',onKey);
 },[back,m,readOnly,live,actions,onWatched,onBind,onEdit]);
 useEffect(()=>{
  if(!selectedImage||galleryImages.length<2)return;
  const onKey=(event:KeyboardEvent)=>{
   if(event.key==='ArrowLeft'){event.preventDefault();setImage(galleryImages[(imageIndex-1+galleryImages.length)%galleryImages.length].src);}
   else if(event.key==='ArrowRight'){event.preventDefault();setImage(galleryImages[(imageIndex+1)%galleryImages.length].src);}
  };
  window.addEventListener('keydown',onKey);
  return ()=>window.removeEventListener('keydown',onKey);
 },[selectedImage?.src,imageIndex,galleryImages.length]);
 const resumeText=live&&m.progress>0&&!m.watched&&m.nativeData?.progressSeconds&&m.nativeData.progressSeconds>0?(()=>{const t=Math.floor(m.nativeData.progressSeconds),h=Math.floor(t/3600),min=Math.floor((t%3600)/60),sec=t%60;return h>0?`${h}:${String(min).padStart(2,'0')}:${String(sec).padStart(2,'0')}`:`${min}:${String(sec).padStart(2,'0')}`;})():'';
 const isMatched=Boolean(matchedRecord||m.metadataStatus==='matched');
 const aiLlmReady=aiSubTrans.provider!=='none';
 const liveMoreItems=[
  ...(onWatched?[{label:m.watched?'取消已看':'标记已看',icon:Eye,onSelect:()=>onWatched(m)}]:[]),
  ...(onLiveScrape&&isMatched?[{label:'去刮削中心',icon:RefreshCw,onSelect:()=>onLiveScrape(m)}]:[]),
  ...(onCopy&&!hidden?[{label:'复制作品信息卡片',icon:Copy,onSelect:()=>{const parts=[javNumber?`[${javNumber}]`:'',m.title,displayCast.length?`演员：${displayCast.slice(0,4).map(a=>a.name).join(' / ')}`:'',m.duration>0?`时长：${m.duration} 分钟`:'',m.technical.resolution&&m.technical.resolution!=='未提供'?`规格：${m.technical.resolution} ${m.technical.container.toUpperCase()}`.trim():''].filter(Boolean);onCopy(parts.join(' · '),'作品信息');}}]:[]),
  ...(onBind?[{label:'绑定资料',icon:Pencil,onSelect:()=>onBind(m)}]:[]),
  ...(onReingestSidecar&&m.fileState!=='missing'&&m.nativeData?.mediaId?[{label:'重读本地 .nfo 与封面',icon:RefreshCw,onSelect:()=>onReingestSidecar(m)}]:[]),
  ...(onUploadCover?[{label:'上传本地封面',icon:ImagePlus,onSelect:()=>coverPicker.current?.click()}]:[]),
  ...(onUploadCover&&m.fileState!=='missing'&&m.nativeData?.mediaId?[{label:'选帧设为封面',icon:Film,onSelect:()=>setFramePickerOpen(true)}]:[]),
  ...(onUploadCover&&displayPoster?[{label:'顺时针旋转封面 90°',icon:RotateCw,onSelect:()=>{const img=new Image();img.onload=()=>{if(!img.naturalWidth||!img.naturalHeight)return;const canvas=document.createElement('canvas');canvas.width=img.naturalHeight;canvas.height=img.naturalWidth;const ctx=canvas.getContext('2d');if(!ctx)return;ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(Math.PI/2);ctx.drawImage(img,-img.naturalWidth/2,-img.naturalHeight/2);const rotated=canvas.toDataURL('image/jpeg',0.92);if(m.nativeData?.mediaId){skippedAutoCovers.add(m.nativeData.mediaId);autoSyncedCovers.add(m.nativeData.mediaId);}onUploadCover(m,rotated);};img.src=displayPoster;}}]:[]),
  ...(onSyncCover&&scrapedCover?[{label:'应用刮削封面',icon:ImagePlus,onSelect:()=>{if(m.nativeData?.mediaId){skippedAutoCovers.delete(m.nativeData.mediaId);autoSyncedCovers.add(m.nativeData.mediaId);}onSyncCover(m,scrapedCover);}}]:[]),
  ...(onRetryThumbnail?[{label:'重新抽帧封面',icon:RefreshCw,onSelect:()=>onRetryThumbnail(m)}]:[]),
  ...(onResetCover?[{label:'恢复默认封面',icon:RotateCcw,onSelect:()=>{if(m.nativeData?.mediaId)skippedAutoCovers.add(m.nativeData.mediaId);onResetCover(m);}}]:[]),
  ...(onRevealFile?[{label:'在资源管理器中显示',icon:FolderOpen,onSelect:()=>onRevealFile(m)}]:[]),
  ...(onOpenFile?[{label:'用系统默认应用打开',icon:ExternalLink,onSelect:()=>onOpenFile(m)}]:[]),
  ...(onFileAction?[{label:'整理文件',icon:FileCog,onSelect:()=>onFileAction(m)}]:[]),
  ...(onClearHistory&&(m.progress>0||m.lastPlayed>0||m.watched)?[{label:'清除播放历史',icon:Trash2,danger:true,onSelect:()=>onClearHistory(m)}]:[]),
 ];

 const specPills=live?[
  (()=>{const p=m.technical.resolution.split('×').map(s=>Number(s.trim()));const s=p.length===2&&p.every(Number.isFinite)?Math.min(p[0],p[1]):0;return s>=4320?'8K':s>=2160?'4K':s>=1440?'2K':s>=1080?'1080P':s>=720?'720P':s>0?'SD':'';})(),
  /hdr|bt\.?2020|pq|hlg|dolby/i.test(`${m.technical.video} ${m.technical.color||''}`)?'HDR':'',
  m.technical.video&&m.technical.video!=='未提供'?m.technical.video.split('·')[0].trim().toUpperCase():'',
  m.technical.audio&&m.technical.audio!=='未提供'?m.technical.audio.split('·')[0].trim().toUpperCase():'',
  m.technical.container&&m.technical.container!=='未提供'?m.technical.container.toUpperCase():'',
  (()=>{const durSec=m.nativeData?.durationSeconds??(m.duration*60);return m.fileSizeBytes&&durSec>10?`${((m.fileSizeBytes*8)/durSec/1_000_000).toFixed(1)} Mbps`:'';})(),
  m.fileSizeBytes&&m.fileSizeBytes>0?(m.fileSizeBytes>=1024**3?`${(m.fileSizeBytes/1024**3).toFixed(1)} GB`:`${Math.max(1,Math.round(m.fileSizeBytes/1024**2))} MB`):'',
  totalSubCount>0&&!playbackState?.source?`字幕 · ${totalSubCount}`:'',
 ].filter(Boolean):[];

 return <>{subDragOver&&<div className="detail-drop-overlay" role="status" aria-live="polite"><div className="detail-drop-card"><strong>松开以关联外挂字幕</strong><span>支持 .srt / .ass / .ssa / .vtt（自动设为默认字幕，不改动原视频文件）</span></div></div>}{live&&onUploadCover&&<input ref={coverPicker} type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label="上传本地封面" onChange={event=>{const file=event.target.files?.[0];event.target.value='';if(!file)return;const reader=new FileReader();reader.onload=()=>{if(typeof reader.result==='string'){if(m.nativeData?.mediaId){skippedAutoCovers.add(m.nativeData.mediaId);autoSyncedCovers.add(m.nativeData.mediaId);}onUploadCover(m,reader.result);}};reader.readAsDataURL(file);}}/>}{live&&m.nativeData?.mediaId&&<input ref={galleryPicker} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden aria-label="上传本地剧照" onChange={async event=>{const files=Array.from(event.target.files??[]);event.target.value='';const mediaId=m.nativeData?.mediaId;if(!files.length||!mediaId)return;setGalleryUploading(true);try{const added:{src:string;label:string;cover:boolean}[]=[];for(const file of files.slice(0,12)){const dataUrl=await new Promise<string>(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(typeof reader.result==='string'?reader.result:'');reader.onerror=()=>resolve('');reader.readAsDataURL(file);});const converted=dataUrl?await toUploadableCoverDataUrl(dataUrl):null;if(!converted)continue;const res=await uploadLiveGalleryImage(mediaId,converted).catch(()=>null);if(res&&res.ok){added.push({src:converted,label:`本地剧照`,cover:false});}}if(added.length){liveGalleryPathCache.delete(mediaId);setLiveGallery(prev=>{const next=[...prev,...added];liveGalleryCache.set(mediaId,next);return next;});}}finally{setGalleryUploading(false);}}}/>}{showLocalHeader&&<div className="detail-local-heading"><Button className="detail-back" aria-label="返回浏览" onClick={back}><ArrowLeft size={19}/></Button><span>作品详情</span></div>}<div className={`detail-hero ${readOnly?'snapshot-detail':''} ${!displayBackdrop?'without-artwork':''} ${hidden?'private-detail':''} ${portraitHero?'is-portrait-hero':''} ${pendingHero?'is-pending-art':''}`}>{displayBackdrop&&!hidden&&<img ref={heroArtRef} className={`detail-hero-art ${heroOrientation==='portrait'?'portrait':heroOrientation==='landscape'?'landscape':'pending'}`} src={displayBackdrop} alt="" aria-hidden="true" decoding="async" onLoad={e=>{const next=e.currentTarget.naturalWidth>=e.currentTarget.naturalHeight*1.08?'landscape':'portrait';if(displayBackdropKey){if(heroOrientationCache.size>=160){const oldest=heroOrientationCache.keys().next().value;if(oldest!==undefined)heroOrientationCache.delete(oldest);}heroOrientationCache.set(displayBackdropKey,next);}setHeroOrientation(next);}}/>}<div className="detail-intro">{isJavView&&javNumber&&<div className="detail-number"><span>{hidden?'隐私作品':javNumber}</span>{!hidden&&onCopy&&<button type="button" className="copy-inline-btn" aria-label="复制番号" title="复制番号" onClick={()=>onCopy(javNumber,'番号')}><Copy size={13}/></button>}</div>}<h1>{hidden?'已隐藏标题':m.title}</h1>{(hidden||(displayOriginal&&displayOriginal!==m.title))&&<p className="original-title">{hidden?'隐私展示已开启':displayOriginal}</p>}<div className="actions detail-summary-meta"><Badge tone="amber">{live?`我的评分：${m.nativeData?.userRating!=null?m.nativeData.userRating+'/5':'未评分'}`:m.rating!==null?<><Star size={12}/>{m.rating.toFixed(1)} · {readOnly?'快照评分':'合成评分'}</>:'尚无评分'}</Badge>{displayYear>0&&<span>{displayYear}</span>}{m.duration>0&&<span>{m.duration} 分钟</span>}{displayGenres.length>0&&<span>{displayGenres.join(' / ')}</span>}<Badge>{live?(matchedRecord||m.metadataStatus==='matched'?'已匹配资料':'本地媒体'):({matched:'资料已匹配',unmatched:'待补充资料',conflict:'来源有冲突',failed:'匹配失败'})[m.metadataStatus]}</Badge></div>{(specPills.length>0||(live&&playbackState?.source&&(audioTracks.length>1||totalSubCount>0)))&&<div className="detail-spec-strip" ref={trackMenuRef} aria-label="媒体硬件规格">{specPills.map(spec=><span key={spec} className="detail-spec-pill">{spec}</span>)}{live&&playbackState?.source&&audioTracks.length>1&&(()=>{
 const activeAudio=playbackState.audio===null||playbackState.audio===undefined?null:audioTracks.find(t=>t.index===playbackState.audio);
 const audioLabel=activeAudio?([activeAudio.language||'',activeAudio.title||`#${activeAudio.index}`].filter(Boolean).join(' · ')):'自动';
 return <button type="button" disabled={subSaving} className={`detail-spec-pill detail-track-pill ${trackMenu?.kind==='audio'?'is-open':''}`} aria-label="默认起播音轨" aria-expanded={trackMenu?.kind==='audio'} onClick={e=>openTrackMenu('audio',e.currentTarget)}><span>音轨</span><strong>{audioLabel}</strong><ChevronRight size={11} className="detail-track-caret"/></button>;
})()}{live&&playbackState?.source&&totalSubCount>0&&(()=>{
 const curSub=playbackState.subtitle;
 const activeExt=typeof curSub==='string'&&curSub&&!curSub.startsWith('embedded:')?externalSubs.find(s=>s.path===curSub):undefined;
 const activeEmb=typeof curSub==='string'&&curSub.startsWith('embedded:')?embeddedSubs.find(s=>`embedded:${s.index}`===curSub):undefined;
 const subLabel=curSub===''?'关闭':activeExt?(detectSubtitleLang(activeExt.name)?.label||activeExt.name.replace(/\.[^.]+$/,'').slice(0,12)):activeEmb?(detectSubtitleLang(`${activeEmb.title||''} ${activeEmb.language||''}`)?.label||activeEmb.language||`内嵌 #${activeEmb.index}`):`自动 (${totalSubCount})`;
 return <button type="button" disabled={subSaving} className={`detail-spec-pill detail-track-pill ${trackMenu?.kind==='subtitle'?'is-open':''}`} aria-label="默认起播字幕" aria-expanded={trackMenu?.kind==='subtitle'} onClick={e=>openTrackMenu('subtitle',e.currentTarget)}><span>字幕</span><strong>{subLabel}</strong><ChevronRight size={11} className="detail-track-caret"/></button>;
})()}</div>}
{trackMenu&&live&&playbackState?.source&&createPortal(<div ref={trackPopoverRef} className="detail-track-popover" style={{top:trackMenu.top,left:trackMenu.left}} role="menu" aria-label={trackMenu.kind==='audio'?'选择默认起播音轨':'选择默认起播字幕'}>
 {trackMenu.kind==='audio'?<>
  <button type="button" role="menuitemradio" aria-checked={playbackState.audio==null} className={`detail-track-option ${playbackState.audio==null?'is-selected':''}`} onClick={()=>{setTrackMenu(null);void selectAudioTrack(null);}}><span className="detail-track-option-copy"><strong>自动选择</strong><small>按播放器默认策略</small></span>{playbackState.audio==null&&<Check size={14}/>}</button>
  {audioTracks.map(tr=>{const selected=playbackState.audio===tr.index;return <button key={tr.index} type="button" role="menuitemradio" aria-checked={selected} className={`detail-track-option ${selected?'is-selected':''}`} onClick={()=>{setTrackMenu(null);void selectAudioTrack(tr.index);}}><span className="detail-track-option-copy"><strong>{[tr.language||'',tr.title||`音轨 #${tr.index}`].filter(Boolean).join(' · ')}</strong>{tr.codec&&<small>{tr.codec.toUpperCase()}</small>}</span>{selected&&<Check size={14}/>}</button>;})}
 </>:<>
  <button type="button" role="menuitemradio" aria-checked={playbackState.subtitle==null} className={`detail-track-option ${playbackState.subtitle==null?'is-selected':''}`} onClick={()=>{setTrackMenu(null);void selectSubtitle(null);}}><span className="detail-track-option-copy"><strong>自动选择</strong><small>共 {totalSubCount} 条可用字幕</small></span>{playbackState.subtitle==null&&<Check size={14}/>}</button>
  <button type="button" role="menuitemradio" aria-checked={playbackState.subtitle===''} className={`detail-track-option ${playbackState.subtitle===''?'is-selected':''}`} onClick={()=>{setTrackMenu(null);void selectSubtitle('');}}><span className="detail-track-option-copy"><strong>关闭字幕</strong><small>起播时不加载字幕</small></span>{playbackState.subtitle===''&&<Check size={14}/>}</button>
  {externalSubs.map(sub=>{const selected=playbackState.subtitle===sub.path;const lang=detectSubtitleLang(sub.name)?.label;const ext=(sub.name.split('.').pop()||'').toUpperCase();return <button key={sub.path} type="button" role="menuitemradio" aria-checked={selected} className={`detail-track-option ${selected?'is-selected':''}`} onClick={()=>{setTrackMenu(null);void selectSubtitle(sub.path);}}><span className="detail-track-option-copy"><strong>{[lang||'外挂字幕',ext].filter(Boolean).join(' · ')}</strong><small title={hidden?'已隐藏字幕文件名':sub.name}>{hidden?'已隐藏字幕文件名':sub.name}</small></span>{selected&&<Check size={14}/>}</button>;})}
  {embeddedSubs.map(sub=>{const val=`embedded:${sub.index}`;const selected=playbackState.subtitle===val;const lang=detectSubtitleLang(`${sub.title||''} ${sub.language||''}`)?.label;return <button key={val} type="button" role="menuitemradio" aria-checked={selected} className={`detail-track-option ${selected?'is-selected':''}`} onClick={()=>{setTrackMenu(null);void selectSubtitle(val);}}><span className="detail-track-option-copy"><strong>{lang||sub.title||sub.language||`内嵌轨道 #${sub.index}`}</strong><small>内嵌 · {(sub.codec||'SUB').toUpperCase()}</small></span>{selected&&<Check size={14}/>}</button>;})}
 </>}
</div>,document.body)}{live&&versions.length>0&&onOpenMediaId&&<div className="detail-spec-strip detail-versions-strip" aria-label="同番号其他版本"><span className="detail-versions-label">其他版本</span>{versions.map(v=>{const short=Math.min(v.width||0,v.height||0);const resLabel=short>=4320?'8K':short>=2160?'4K':short>=1440?'2K':short>=1080?'1080P':short>=720?'720P':short>0?'SD':'';const parts=[resLabel,v.ext?v.ext.replace(/^\./,'').toUpperCase():'',v.size?formatBytes(v.size):''].filter(Boolean).join(' · ');return <button key={v.id} type="button" className="detail-spec-pill is-clickable" title={hidden?'切换版本':v.name||v.title} onClick={()=>onOpenMediaId(v.id)}>{parts||`版本 #${v.id}`}</button>;})}{!hidden&&m.nativeData?.mediaId&&<button type="button" className="detail-spec-pill is-clickable" title="并排逐帧对比当前版本与其他版本的画质" onClick={()=>setVersionCompareOpen(true)}>⇄ 画质对比</button>}</div>}<div className="actions detail-main-actions">{live?<><Button className="primary" aria-label="播放" onClick={()=>actions.play(m)}><Play size={16} fill="currentColor"/>{resumeText?`继续播放 · ${resumeText}`:'播放'}</Button>{resumeText&&onPlayAt&&<Button aria-label="从头重新播放" title="从 00:00 重新开始播放" onClick={()=>onPlayAt(m,0)}><RotateCcw size={15}/></Button>}{onPlayNext&&m.nativeData?.kind==='episode'&&<Button onClick={()=>onPlayNext(m)}>播放下一集</Button>}<Button className="detail-fav-btn" aria-label={m.favorite?'已收藏':'收藏'} title={m.favorite?'取消收藏':'收藏'} aria-pressed={m.favorite} onClick={()=>actions.favorite(m)}><Heart size={16} fill={m.favorite?'currentColor':'none'}/></Button><Button onClick={()=>actions.playlist(m)}><Plus size={16}/>加入片单</Button>{onRating&&<div className="star-rating-bar" role="group" aria-label="我的评分" onMouseLeave={()=>setHoverRating(0)}>{[1,2,3,4,5].map(v=>{const current=m.nativeData?.userRating??0;const active=(hoverRating||current)>=v;return <button key={v} type="button" className={`star-btn ${active?'is-active':''}`} aria-label={`评分 ${v} 星`} aria-pressed={current===v} title={current===v?'点击清除评分':`评为 ${v} 星`} onMouseEnter={()=>setHoverRating(v)} onClick={()=>onRating(m,current===v?null:v)}><Star size={16} fill={active?'currentColor':'none'}/></button>;})}</div>}{onLiveScrape&&!isMatched&&<Button onClick={()=>onLiveScrape(m)}><RefreshCw size={16}/>去刮削中心</Button>}{liveMoreItems.length>0&&<MoreMenu compact label="作品更多操作" items={liveMoreItems}/>}</>:readOnly?<Badge>只读资料 · 未连接视频</Badge>:<><Button className="primary" onClick={()=>actions.play(m)}><Play size={16} fill="currentColor"/>模拟播放</Button><Button className="detail-fav-btn" aria-label={m.favorite?'已收藏':'收藏'} title={m.favorite?'取消收藏':'收藏'} aria-pressed={m.favorite} onClick={()=>actions.favorite(m)}><Heart size={16} fill={m.favorite?'currentColor':'none'}/></Button>{!readOnly&&<MoreMenu compact label="作品更多操作" items={[{label:'加入片单',icon:Plus,onSelect:()=>actions.playlist(m)},{label:'重新刮削',icon:RefreshCw,onSelect:onScrape},{label:'手动更正',icon:Pencil,onSelect:onEdit}]}/>}</>} </div></div>{portraitHero&&<div className="detail-hero-poster-wrap"><div className="detail-hero-poster"><img src={displayBackdrop} alt="" aria-hidden="true" decoding="async"/></div></div>}</div>
 <div className="tabs">{([['overview','作品概览',0],['gallery','影像画廊',hidden?0:galleryBadgeCount],['technical','媒体文件',0],['sources','来源与字段',hidden?0:displaySources.length]] as const).map(([id,label,cnt])=><Button key={id} aria-pressed={tab===id} onClick={()=>setTab(id)}>{label}{cnt>0&&<span className="tab-count" aria-hidden="true">{cnt}</span>}</Button>)}<div className="tab-spacer"/></div>
 {tab==='overview'&&<div className="detail-columns"><div><SectionTitle title={isJavView?'作品资料':'关于作品'}/><div className="detail-about-card"><div className={`detail-poster ${posterLandscape?'landscape':''}`}>{displayPoster?!hidden?<button type="button" className="detail-poster-btn" aria-label="查看完整封面" title="点击查看完整封面" onClick={()=>setImage(displayPoster)}><img src={displayPoster} alt={live?'本地索引封面':readOnly?'用户选择的封面':'原创合成海报'} decoding="async" onLoad={e=>setPosterLandscape(e.currentTarget.naturalWidth>e.currentTarget.naturalHeight*1.1)}/></button>:<img src={displayPoster} alt={live?'本地索引封面':readOnly?'用户选择的封面':'原创合成海报'} decoding="async" onLoad={e=>setPosterLandscape(e.currentTarget.naturalWidth>e.currentTarget.naturalHeight*1.1)}/>:<div className="detail-no-poster"><span>暂无封面</span></div>}{hidden&&<span className="private-poster-label">PRIVATE</span>}</div><div className="detail-about-meta"><div className="detail-overview"><p className={'detail-description '+(fullOverview?'':'summary-clamped')+((aiOverviewOverride??displayOverview)||hidden?'':' is-empty-overview')}>{hidden?'作品标题、内容与剧照已隐藏。元数据仍完整保留。':(aiOverviewOverride??displayOverview)||'暂无作品简介，可通过「去刮削中心」或「绑定资料」补充。'}</p><div className="actions">{!hidden&&(aiOverviewOverride??displayOverview).length>60&&<Button className="overview-toggle" aria-expanded={fullOverview} onClick={()=>setFullOverview(!fullOverview)}>{fullOverview?'收起简介':'展开简介'}</Button>}{live&&aiLlmReady&&!hidden&&m.nativeData?.mediaId&&(aiOverviewOverride??displayOverview)&&<Button className="overview-toggle" disabled={Boolean(aiCurateBusy)} onClick={async()=>{const id=m.nativeData?.mediaId;if(!id)return;setAiCurateBusy('overview');setAiCurateErr('');try{const res=await curateLiveMedia(id,'translate_overview',{llama_url:aiSubTrans.llamaUrl,llama_model:aiSubTrans.llamaModel,llama_api_key:aiSubTrans.llamaApiKey,apply:true});if(typeof res.overview==='string'&&res.overview){setAiOverviewOverride(res.overview);setFullOverview(true);}}catch(e){setAiCurateErr(e instanceof Error?e.message:'AI 润色简介失败');}finally{setAiCurateBusy('');}}}>{aiCurateBusy==='overview'?'AI 译润中…':'AI 中译润色'}</Button>}</div></div>{primaryFields.length>0&&<dl className={`facts ${hidden?'redacted':''}`}>{primaryFields.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{['片商','系列'].includes(k)&&v?<button className="text-button" onClick={()=>onBrowse(v)}>{v}</button>:v||'未提供'}</dd></div>)}</dl>}{(!live||extraFields.length>0)&&<details className="detail-disclosure"><summary>更多作品资料</summary><dl className={'facts '+(hidden?'redacted':'')}>{extraFields.map(([name,value])=><div key={name}><dt>{name}</dt><dd>{value||'未提供'}</dd></div>)}</dl></details>}<div className="tag-row">{live&&onRemoveTag&&m.genres.length?m.genres.map(g=><span className="tag-chip" key={g}>{onTagClick?<button type="button" className="tag-chip-link" onClick={()=>onTagClick(g)}>{g}</button>:g}<button type="button" aria-label={`移除标签 ${g}`} onClick={()=>onRemoveTag(m,g)}><X size={12}/></button></span>):displayGenres.map(g=>onTagClick?<button type="button" className="tag-chip tag-chip-link" key={g} onClick={()=>onTagClick(g)}>{g}</button>:<Badge key={g}>{g}</Badge>)}</div>{live&&onAddTag&&<><form className="tag-add-form" onSubmit={e=>{e.preventDefault();const t=newTag.trim();if(!t)return;onAddTag(m,t);setNewTag('');}}><input aria-label="添加标签" placeholder="输入新标签…" maxLength={60} value={newTag} onChange={e=>setNewTag(e.target.value)}/><Button type="submit" disabled={!newTag.trim()}>添加标签</Button>{aiLlmReady&&m.nativeData?.mediaId&&<Button type="button" disabled={Boolean(aiCurateBusy)} onClick={async()=>{const id=m.nativeData?.mediaId;if(!id)return;setAiCurateBusy('tags');setAiCurateErr('');try{const res=await curateLiveMedia(id,'suggest_tags',{llama_url:aiSubTrans.llamaUrl,llama_model:aiSubTrans.llamaModel,llama_api_key:aiSubTrans.llamaApiKey});const list=Array.isArray(res.tags)?res.tags.filter((x):x is string=>typeof x==='string'&&Boolean(x.trim())):[];setAiSuggestedTags(list);if(!list.length)setAiCurateErr('未生成新的标签建议。');}catch(e){setAiCurateErr(e instanceof Error?e.message:'AI 推荐标签失败');}finally{setAiCurateBusy('');}}}>{aiCurateBusy==='tags'?'AI 分析中…':'AI 推荐标签'}</Button>}</form>{aiSuggestedTags.length>0&&<div className="tag-row" style={{marginTop:'8px'}}><span className="muted-inline">AI 建议（点击添加）：</span>{aiSuggestedTags.map(t=><button key={t} type="button" className="tag-chip tag-chip-link" onClick={()=>{onAddTag(m,t);setAiSuggestedTags(prev=>prev.filter(x=>x!==t));}}>+ {t}</button>)}<button type="button" className="text-button" onClick={()=>{aiSuggestedTags.forEach(t=>onAddTag(m,t));setAiSuggestedTags([]);}}>全部添加</button></div>}{aiCurateErr&&<p className="tab-context" style={{color:'var(--red)',marginTop:'6px'}}>{aiCurateErr}</p>}</>}</div></div>{live&&!hidden&&m.fileState!=='missing'&&quickStripFrames.length>1&&(()=>{const durSec=m.nativeData?.durationSeconds??(m.duration*60);return <section className="detail-note-section"><SectionTitle title="时间轴剧照速览"><div className="actions"><Button style={{minHeight:28,padding:'3px 10px',fontSize:12}} onClick={()=>setContactSheetOpen(true)}><Film size={13}/>故事板总览图</Button><Button style={{minHeight:28,padding:'3px 10px',fontSize:12}} onClick={()=>setTab('gallery')}>更多高分帧</Button></div></SectionTitle><div className="detail-filmstrip" role="list" aria-label="时间轴剧照速览">{quickStripFrames.map((src,idx)=>{const sec=durSec>0?Math.max(0,Math.floor(((idx+0.5)/quickStripFrames.length)*durSec)):0;return <button key={idx} type="button" role="listitem" className="detail-filmstrip-item" title={`点击从 ${formatClock(sec)} 空降播放`} onClick={()=>{if(onPlayAt&&durSec>0)onPlayAt(m,sec);else actions.play(m);}}><img src={src} alt={`时间轴预览 ${formatClock(sec)}`} loading="lazy" decoding="async"/><span className="detail-filmstrip-pill"><Play size={10} fill="currentColor"/>{formatClock(sec)}</span></button>;})}</div></section>;})()}{live&&<DetailBookmarksSection media={m} hidden={hidden} privacy={privacy} onPlay={actions.play} onPlayAt={onPlayAt} onPlayReel={onPlayReel}/>}{live&&!hidden&&m.nativeData?.mediaId&&externalSubs.length>0&&(()=>{const activeSub=transcriptPath&&externalSubs.some(s=>s.path===transcriptPath)?transcriptPath:(playbackState?.subtitle&&externalSubs.some(s=>s.path===playbackState.subtitle)?playbackState.subtitle:externalSubs[0].path);const q=transcriptQuery.trim().toLowerCase();const matched=q?transcriptEntries.filter(e=>e.text.toLowerCase().includes(q)||e.timecode.includes(q)):transcriptEntries;return <section className="detail-note-section"><SectionTitle title="台词速览与空降"><Button onClick={()=>{if(!transcriptOpen&&!transcriptPath)setTranscriptPath(activeSub);setTranscriptOpen(v=>!v);}}>{transcriptOpen?'收起台词列表':`展开台词速览 (${externalSubs.length} 轨)`}</Button></SectionTitle>{transcriptOpen&&<div className="panel" style={{padding:'14px 16px'}}><div style={{display:'flex',gap:'8px',alignItems:'center',flexWrap:'wrap',marginBottom:'10px'}}><input style={{flex:'1 1 200px'}} aria-label="搜索本片台词" placeholder="搜索本片台词关键词，点击任意一句直接空降播放…" value={transcriptQuery} onChange={e=>setTranscriptQuery(e.target.value)}/>{externalSubs.length>1&&<select aria-label="选择字幕轨" value={activeSub} onChange={e=>setTranscriptPath(e.target.value)}>{externalSubs.map(s=><option key={s.path} value={s.path}>{s.name}</option>)}</select>}<Badge>{matched.length} / {transcriptEntries.length} 条</Badge>{matched.length>0&&onCopy&&<Button style={{minHeight:30,padding:'3px 10px',fontSize:12}} onClick={()=>{const plain=matched.map(e=>e.text.replace(/\s+/g,' ').trim()).filter(Boolean).join('\n');onCopy(plain,`纯台词文本（${matched.length} 句）`);}}><Copy size={12}/>复制纯台词</Button>}</div>{transcriptLoading?<p className="tab-context">正在读取字幕台词…</p>:!matched.length?<p className="tab-context">{transcriptEntries.length?'未找到匹配该关键词的台词。':'该字幕文件暂无可解析台词。'}</p>:<div style={{maxHeight:'280px',overflowY:'auto',display:'flex',flexDirection:'column',gap:'4px'}}>{matched.slice(0,200).map(entry=><div key={entry.index} style={{display:'flex',alignItems:'flex-start',gap:'8px',padding:'6px 9px',borderRadius:'8px',background:'color-mix(in srgb, var(--bg) 38%, var(--surface))'}}><button type="button" style={{display:'flex',alignItems:'flex-start',gap:'10px',textAlign:'left',padding:0,border:0,background:'transparent',color:'var(--text)',cursor:'pointer',fontSize:'13px',lineHeight:1.5,flex:'1 1 auto',minWidth:0}} title={`点击从 ${formatClock(entry.start_sec)} 起播`} onClick={()=>{if(onPlayAt)onPlayAt(m,entry.start_sec);else actions.play(m);}}><span style={{flex:'0 0 auto',fontVariantNumeric:'tabular-nums',color:'var(--accent)',fontWeight:600,fontSize:'12px',paddingTop:'2px'}}>{formatClock(entry.start_sec)}</span><span style={{flex:'1 1 auto',whiteSpace:'pre-wrap',wordBreak:'break-word'}}>{entry.text}</span></button>{onCopy&&<button type="button" className="text-button" style={{fontSize:'11.5px',flexShrink:0}} title="复制带时间戳台词引用" onClick={()=>onCopy(`[${formatClock(entry.start_sec)}] ${entry.text.replace(/\s+/g,' ').trim()}`,'台词金句')}>复制</button>}<button type="button" className="text-button" style={{fontSize:'11.5px',flexShrink:0}} title="将此句台词存为精彩书签" onClick={()=>{const mid=m.nativeData?.mediaId;if(!mid)return;const lbl=entry.text.replace(/\s+/g,' ').trim().slice(0,80)||`台词 ${formatClock(entry.start_sec)}`;void addLiveBookmark(mid,entry.start_sec,lbl,{tag:'台词'}).then(()=>setSubNotice(`已将 ${formatClock(entry.start_sec)} 台词存为精彩书签。`)).catch(()=>{});}}>★ 书签</button></div>)}</div>}</div>}</section>;})()}{live&&m.nativeData?.mediaId&&(()=>{const mediaId=m.nativeData.mediaId;const isDirty=userNoteDraft!==userNoteSaved;const showEditor=noteEditing||!userNoteDraft.trim()||isDirty;const saveNote=async()=>{if(noteSaving||!isDirty)return;setNoteSaving(true);setNoteStatus('');try{await setLiveUserNote(mediaId,userNoteDraft);setUserNoteSaved(userNoteDraft);setNoteStatus('已保存');if(userNoteDraft.trim())setNoteEditing(false);}catch(err){setNoteStatus(err instanceof Error?err.message:'保存失败');}finally{setNoteSaving(false);}};const renderInlineBold=(text:string)=>text.split(/(\*\*[^*]+\*\*)/g).map((seg,i)=>seg.startsWith('**')&&seg.endsWith('**')&&seg.length>4?<strong key={i}>{seg.slice(2,-2)}</strong>:seg);const renderNoteBlocks=(text:string)=>text.split(/\n+/).map(l=>l.trim()).filter(Boolean).map((line,idx)=>{const headingMatch=line.match(/^(?:\*\*([^*\n]{1,36})\*\*|【([^】\n]{1,36})】|#{1,4}\s+(.{1,36}))$/);if(headingMatch){const headingText=(headingMatch[1]||headingMatch[2]||headingMatch[3]||'').trim();return <h4 key={idx} className="detail-note-heading">{headingText}</h4>;}const bulletMatch=line.match(/^(?:[-*•·]|\d+[.、)])\s+(.+)$/);if(bulletMatch)return <p key={idx} className="detail-note-bullet"><span className="detail-note-dot" aria-hidden="true"/><span>{renderInlineBold(bulletMatch[1])}</span></p>;return <p key={idx} className="detail-note-para">{renderInlineBold(line)}</p>;});return <section className="detail-note-section"><SectionTitle title="我的观影笔记">{noteStatus?<span className={`detail-note-status ${noteStatus.includes('失败')?'is-error':noteStatus==='已保存'?'is-saved':''}`}>{noteStatus==='已保存'&&<Check size={12}/>}{noteStatus}</span>:isDirty?<span className="detail-note-status is-dirty">未保存修改</span>:null}</SectionTitle><div className={`detail-note-card ${showEditor?'is-editing':'is-reading'}`}>{showEditor?<textarea ref={noteInputRef} className="detail-note-input" aria-label="我的观影笔记" rows={4} maxLength={4000} placeholder="记录观后感、精彩片段备忘或来源备注（独立保存，重新刮削或重读 .nfo 不会覆盖，支持全局搜索）…" value={userNoteDraft} onChange={e=>{setUserNoteDraft(e.target.value);setNoteStatus('');}} onKeyDown={e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();void saveNote();}}}/>:<div className="detail-note-prose" role="button" tabIndex={0} title="点击编辑观影笔记" onClick={()=>{if(!window.getSelection()?.toString()){setNoteEditing(true);requestAnimationFrame(()=>noteInputRef.current?.focus());}}} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setNoteEditing(true);requestAnimationFrame(()=>noteInputRef.current?.focus());}}}>{renderNoteBlocks(userNoteDraft)}</div>}<div className="detail-note-footer"><span className="detail-note-hint">{userNoteDraft.length>0?`${userNoteDraft.length} / 4000 字${showEditor?' · Ctrl+Enter 保存':' · 点击正文可编辑'}`:'支持全局搜索与「仅有笔记」筛选'}</span><div className="detail-note-actions">{aiLlmReady&&<Button type="button" className="detail-note-ai-btn" disabled={Boolean(aiCurateBusy)||noteSaving} onClick={async()=>{setAiCurateBusy('note');setNoteStatus('');try{const res=await curateLiveMedia(mediaId,'summarize_note',{llama_url:aiSubTrans.llamaUrl,llama_model:aiSubTrans.llamaModel,llama_api_key:aiSubTrans.llamaApiKey});if(typeof res.summary==='string'&&res.summary){const sum=res.summary;setUserNoteDraft(prev=>prev.trim()?`${prev.trim()}\n\n【AI 看点摘要】\n${sum}`:sum);setNoteEditing(true);setNoteStatus('已生成摘要，点击保存即可写入');}}catch(err){setNoteStatus(err instanceof Error?err.message:'AI 摘要生成失败');}finally{setAiCurateBusy('');}}}><Sparkles size={14}/>{aiCurateBusy==='note'?'AI 提炼中…':'AI 生成看点摘要'}</Button>}{showEditor?<>{(isDirty||userNoteSaved.trim())&&<Button disabled={noteSaving} onClick={()=>{setUserNoteDraft(userNoteSaved);setNoteStatus('');if(userNoteSaved.trim())setNoteEditing(false);}}>{isDirty?'取消修改':'收起编辑'}</Button>}<Button className="primary" disabled={noteSaving||!isDirty} onClick={()=>void saveNote()}><Check size={14}/>{noteSaving?'保存中…':'保存笔记'}</Button></>:<>{onCopy&&<Button type="button" onClick={()=>onCopy(userNoteDraft,'观影笔记')}><Copy size={14}/>复制</Button>}<Button type="button" onClick={()=>{setNoteEditing(true);requestAnimationFrame(()=>noteInputRef.current?.focus());}}><Pencil size={14}/>编辑笔记</Button></>}</div></div></div></section>;})()}{jav&&<><SectionTitle title="分段影片"/>{!m.parts.length&&<p>{live?'本地索引未提供分段信息。':'快照未提供分段信息。'}</p>}<div className="stack">{m.parts.map((p,i)=><Button key={p.id} aria-pressed={part===i} onClick={()=>setPart(i)}>{!readOnly&&<Play size={15}/ >}{p.label}<span className={hidden?'redacted':''}>{p.filename}</span>{part===i&&<Check size={15}/>}</Button>)}</div></>}
 {episodic&&<><SectionTitle title="季与单集"><select aria-label="季选择" value={season} onChange={e=>setSeason(Number(e.target.value))}>{m.seasons.map(s=><option key={s.number} value={s.number}>{s.number===0?'特别篇':`第 ${s.number} 季`}</option>)}</select></SectionTitle><p>{m.englishTitle} · {displayOriginal}</p><div className="episode-list">{m.seasons.find(s=>s.number===season)?.episodes.map(e=><article key={e.id}>{e.still&&<img src={e.still} alt={readOnly?'用户选择的单集剧照':'原创单集剧照'} loading="lazy"/>}<div><h3>{e.title}</h3><p>{e.overview}</p>{!readOnly&&<progress aria-label="单集进度" max="100" value={e.progress}/>}</div>{!readOnly&&<><Button onClick={()=>{onEpisode(e.id,e.watched);}}>{e.watched&&<Check size={14}/>}已看{!e.watched&&' · 标记'}</Button><Button aria-label={`播放 ${e.title}`} onClick={()=>actions.playEpisode?actions.playEpisode(m,e.id):actions.play(m)}><Play size={16}/></Button></>}</article>)}</div>{!readOnly&&<Button onClick={()=>{const episode=m.seasons.flatMap(season=>season.episodes).find(episode=>!episode.watched);if(episode&&actions.playEpisode)actions.playEpisode(m,episode.id);}}>{live?'播放下一集':'模拟播放下一集'}</Button>}{!m.seasons.length&&!seriesEpisodes.length&&<p>{live?'本地索引未提供季集信息。':'快照未提供季集信息。'}</p>}</>}
 {live&&seriesEpisodes.length>0&&<><SectionTitle title={`同系列剧集 (${seriesEpisodes.length})`}>{m.nativeData?.seriesId&&(()=>{const key=`series:${m.nativeData.seriesId}`;const readSkip=(storageKey:string)=>{try{const raw=localStorage.getItem(storageKey);const map=raw?JSON.parse(raw) as Record<string,unknown>:null;return map&&typeof map[key]==='number'?Number(map[key]):0;}catch{return 0;}};const writeSkip=(storageKey:string,val:number)=>{try{const raw=localStorage.getItem(storageKey);const map=raw?JSON.parse(raw) as Record<string,number>:{};if(val>0)map[key]=val;else delete map[key];localStorage.setItem(storageKey,JSON.stringify(map));}catch{}};const curIntro=readSkip('cinema-os-v2:series-intro-skip');const curOutro=readSkip('cinema-os-v2:series-outro-skip');return <div className="series-skip-controls"><label><span>跳过片头</span><input type="number" min={0} max={600} step={5} defaultValue={curIntro} key={`${key}:intro`} aria-label="本剧集片头跳过秒数" onChange={e=>writeSkip('cinema-os-v2:series-intro-skip',Math.max(0,Math.min(600,Math.floor(Number(e.target.value)||0))))}/><span>秒</span></label><label><span>跳过片尾</span><input type="number" min={0} max={600} step={5} defaultValue={curOutro} key={`${key}:outro`} aria-label="本剧集片尾提前切下集秒数" onChange={e=>writeSkip('cinema-os-v2:series-outro-skip',Math.max(0,Math.min(600,Math.floor(Number(e.target.value)||0))))}/><span>秒</span></label><button type="button" className="ai-sub-mini-pill" title="一键套用番剧标准（片头 90s / 片尾 90s）" onClick={()=>{writeSkip('cinema-os-v2:series-intro-skip',90);writeSkip('cinema-os-v2:series-outro-skip',90);setSubNotice('已将本剧集设为番剧标准：自动跳过 90s 片头与 90s 片尾。');}}>90s 标准</button></div>;})()}</SectionTitle><div className="episode-list">{seriesEpisodes.map(ep=><article key={ep.id}><div><h3><button className="text-button" onClick={()=>actions.open(ep)}>{ep.nativeData?.season!=null?`S${String(ep.nativeData.season).padStart(2,'0')}`:''}{ep.nativeData?.episode!=null?`E${String(ep.nativeData.episode).padStart(2,'0')} · `:''}{ep.title}</button></h3><p>{ep.duration?`${ep.duration} 分钟`:'时长未提供'}{ep.watched?' · 已看':ep.progress>0?` · 已播 ${Math.round(ep.progress)}%`:''}</p></div><Button aria-label={`播放 ${ep.title}`} onClick={()=>actions.play(ep)}><Play size={16}/></Button></article>)}</div></>}
 </div><aside><SectionTitle title={isJavView?'出演演员':'演职人员'}>{displayCast.length>0&&<span className="subsection-count">{displayCast.length} 位</span>}</SectionTitle>{displayCast.length?<div className={`detail-cast-grid ${hidden?'redacted':''}`}>{displayCast.map(a=><button type="button" className="actor-row actor-card-chip" key={a.id} onClick={()=>onActor(a)}><span className="detail-cast-avatar"><ActorAvatar name={a.name} portrait={a.portrait} alt={readOnly?'用户选择的人物图片':'原创人物占位'}/></span><span className="detail-cast-info"><strong>{a.name}</strong>{a.aliases.length>0&&<small>{a.aliases[0]}</small>}</span></button>)}</div>:<p className="detail-cast-empty">暂无演职人员信息</p>}<details className="detail-disclosure source-disclosure"><summary>资料来源与更新<span>{displaySources.length} 份来源</span></summary><p>{displaySources.length} 份来源记录 · 更新于 {matchedRecord?.updatedAt||m.metadataUpdatedAt}</p><p>手动编辑 {Object.keys(displayManualEdits).length} 个字段</p>{!live&&<Notice>{readOnly?'来自用户选中的快照；没有在线核实或连接视频。':'合成示例，不是真实外部资料。'}</Notice>}</details></aside></div>}
 {tab==='gallery'&&<section className="detail-tab-section"><SectionTitle title="影像画廊"><Badge>{hidden?'隐私展示':galleryImages.length+' 张影像'}</Badge>{live&&!hidden&&m.nativeData?.mediaId&&<>{m.fileState!=='missing'&&<Button onClick={()=>setContactSheetOpen(true)}><Film size={15}/>故事板总览图</Button>}<Button onClick={()=>void runLiveAppCommand('screenshots-folder').catch(()=>{})}><FolderOpen size={15}/>打开截图目录</Button><Button disabled={galleryUploading} onClick={()=>galleryPicker.current?.click()}><ImagePlus size={15}/>{galleryUploading?'上传中…':'添加本地剧照'}</Button></>}</SectionTitle>{hidden?<Empty title="隐私模式已隐藏影像">关闭顶栏隐私模式后查看封面和剧照。</Empty>:!galleryImages.length?<Empty title="暂无可展示的影像">{live?'本地索引未提供封面或剧照。':readOnly?'快照未提供可用图片；可重新选择资料与对应图片。':'当前作品尚未提供封面或剧照。'}</Empty>:<div className="detail-gallery">{galleryImages.map(item=><button key={item.src} className={'gallery-item '+(item.cover?'is-cover':'')} aria-label={'查看'+item.label} onClick={()=>setImage(item.src)}><div className="gallery-preview"><img src={item.src} alt={item.label} loading="lazy"/></div><span className="gallery-caption"><span>{item.label}</span><ZoomIn size={15}/></span></button>)}</div>}{live&&!hidden&&m.nativeData?.mediaId&&m.fileState!=='missing'&&<div className="detail-storyboard-section"><SectionTitle title="时间轴预览帧（Storyboard）"><div className="segmented" role="group" aria-label="预览帧数量">{([9,12] as const).map(cnt=><Button key={cnt} aria-pressed={storyboardCount===cnt} disabled={storyboardLoading} onClick={()=>{setStoryboardCount(cnt);if(storyboardFrames.length)void generateStoryboard(cnt);}}>{cnt} 帧</Button>)}</div><Button className="primary" disabled={storyboardLoading} onClick={()=>void generateStoryboard(storyboardCount)}><RefreshCw size={14} className={storyboardLoading?'icon-spin':''}/>{storyboardLoading?'抽帧中…':storyboardFrames.length?'重新生成':'生成时间轴预览'}</Button></SectionTitle>{storyboardError&&<Notice tone="error">{storyboardError}</Notice>}{storyboardLoading&&!storyboardFrames.length?<div className="storyboard-grid">{Array.from({length:storyboardCount},(_,i)=><div key={i} className="skeleton storyboard-skeleton"/>)}</div>:storyboardFrames.length>0?<div className="storyboard-grid">{storyboardFrames.map((frame,idx)=><article key={`${frame.seconds}-${idx}`} className="storyboard-card"><button type="button" className="storyboard-thumb-btn" title={`点击从 ${frame.label} 起播`} onClick={()=>{if(onPlayAt)onPlayAt(m,frame.seconds);else actions.play(m);}}><img src={frame.dataUrl} alt={`预览帧 ${frame.label}`} loading="lazy"/><span className="storyboard-time-pill"><Play size={11} fill="currentColor"/>{frame.label}</span></button>{onUploadCover&&<button type="button" className="storyboard-cover-btn" onClick={()=>{if(m.nativeData?.mediaId){skippedAutoCovers.add(m.nativeData.mediaId);autoSyncedCovers.add(m.nativeData.mediaId);}onUploadCover(m,frame.dataUrl);}}>设为封面</button>}</article>)}</div>:<p className="tab-context">点击「生成时间轴预览」按片长均匀抽帧并本地缓存；点击任意帧可直接从该时间点起播，或一键设为作品封面。</p>}</div>}</section>}
 {tab==='technical'&&<section className="detail-tab-section"><SectionTitle title="媒体文件"><Badge>{live?'本地文件':readOnly?'只读资料':fileStateLabel}</Badge></SectionTitle>{!live&&<p className="tab-context">{readOnly?'以下值来自快照；没有连接视频或读取源目录，缺失信息不会推测。':'合成文件信息；没有读取原视频、转码或启动 MPV。'}</p>}<div className="detail-file-layout"><section><h3>文件资料</h3><dl className="facts"><div><dt>{readOnly&&!live?'来源文件':'文件名'}</dt><dd className="copy-fact-cell"><span>{hidden?'文件名已隐藏':m.filename||'未提供'}</span>{!hidden&&m.filename&&onCopy&&<button type="button" className="copy-inline-btn" aria-label="复制文件名" title="复制文件名" onClick={()=>onCopy(m.filename,'文件名')}><Copy size={13}/></button>}</dd></div><div><dt>{readOnly&&!live?'资料位置':'所在目录'}</dt><dd className="copy-fact-cell"><span>{hidden?'路径已隐藏':m.folder||'未提供'}</span>{!hidden&&m.folder&&onCopy&&<button type="button" className="copy-inline-btn" aria-label="复制路径" title="复制所在目录" onClick={()=>onCopy(m.folder,'目录路径')}><Copy size={13}/></button>}</dd></div><div><dt>可用状态</dt><dd>{fileStateLabel}</dd></div><div><dt>文件修改时间</dt><dd>{m.fileModifiedAt!==undefined?new Date(m.fileModifiedAt).toLocaleString('zh-CN'):'未提供'}</dd></div></dl>{jav&&<><h3>分段资料 <span className="subsection-count">{m.parts.length} 段</span></h3>{m.parts.length?<div className="detail-part-files">{m.parts.map(item=><div key={item.id}><span>{item.label}</span><span>{hidden?'文件名已隐藏':item.filename||'未提供文件名'}</span></div>)}</div>:<p className="tab-context">未提供分段文件资料。</p>}</>}</section><section><h3>视频与音频</h3><dl className="facts">{technicalFields.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value||'未提供'}</dd></div>)}</dl></section></div>{live&&<section className="detail-subtitles-section"><h3>字幕轨道与默认字幕 <span className="subsection-count">{totalSubCount} 条可用</span><Button disabled={subSaving} onClick={async()=>{const id=m.nativeData?.mediaId;if(!id)return;setSubSaving(true);try{const res=await attachLiveSubtitle(id);if(res.cancelled)return;const refreshed=await getLivePlaybackState(id);setPlaybackState(refreshed);const attachedPath=typeof res.path==='string'?res.path:'';if(attachedPath&&refreshed.source){await patchLivePlaybackState(id,refreshed.source,{subtitle:attachedPath});setPlaybackState(prev=>prev?{...prev,subtitle:attachedPath}:prev);}}catch{}finally{setSubSaving(false);}}}>关联本地字幕</Button>{m.fileState!=='missing'&&<Button onClick={()=>setOnlineSubOpen(true)}>联网搜字幕</Button>}{m.fileState!=='missing'&&<Button onClick={()=>{setAiSubMode('generate');setAiSubOpen(true);}}>AI 离线生成字幕</Button>}{preferredSubMatch&&playbackState?.subtitle!==preferredSubMatch&&<Button disabled={subSaving||!playbackState?.source} onClick={()=>void selectSubtitle(preferredSubMatch)}>套用首选语言</Button>}{Boolean(playbackState?.delay)&&<Button disabled={subSaving||!playbackState?.source} onClick={async()=>{const id=m.nativeData?.mediaId;if(!id||!playbackState?.source)return;setSubSaving(true);try{await patchLivePlaybackState(id,playbackState.source,{delay:0});setPlaybackState(prev=>prev?{...prev,delay:0}:prev);setSubNotice('已复位字幕时间轴偏移为 0 秒。');}catch{}finally{setSubSaving(false);}}}>复位字幕偏移 ({playbackState!.delay>0?'+':''}{playbackState!.delay.toFixed(1)}s)</Button>}</h3>{totalSubCount===0?<p className="tab-context">未发现同目录外挂字幕（.srt / .ass / .vtt）或内嵌字幕轨。</p>:<div className="subtitle-track-list" role="radiogroup" aria-label="默认字幕选择"><button type="button" role="radio" aria-checked={playbackState?.subtitle===null||playbackState?.subtitle===undefined} disabled={subSaving||!playbackState?.source} className={`subtitle-track-btn ${playbackState?.subtitle===null||playbackState?.subtitle===undefined?'is-active':''}`} onClick={()=>void selectSubtitle(null)}><span>自动选择</span><small>按播放器默认策略</small></button><button type="button" role="radio" aria-checked={playbackState?.subtitle===''} disabled={subSaving||!playbackState?.source} className={`subtitle-track-btn ${playbackState?.subtitle===''?'is-active':''}`} onClick={()=>void selectSubtitle('')}><span>默认关闭字幕</span><small>启动时不显示字幕</small></button>{externalSubs.map(sub=>{const lang=detectSubtitleLang(sub.name);const mediaId=m.nativeData?.mediaId;const isAttached=Boolean(mediaId&&(sub.path.includes(`subtitles\\${mediaId}\\`)||sub.path.includes(`subtitles/${mediaId}/`)));return <button key={sub.path} type="button" role="radio" aria-checked={playbackState?.subtitle===sub.path} disabled={subSaving||!playbackState?.source} className={`subtitle-track-btn ${playbackState?.subtitle===sub.path?'is-active':''}`} onClick={()=>void selectSubtitle(sub.path)}><span>{hidden?'已隐藏字幕文件名':sub.name}</span><span className="actions">{lang&&<Badge tone="green">{lang.label}</Badge>}<Badge>{isAttached?'已关联':'外挂'}</Badge><span role="button" tabIndex={0} className="text-button" aria-label={`预览或编辑字幕 ${sub.name}`} onClick={e=>{e.stopPropagation();setSubEditTarget({name:sub.name,path:sub.path});}} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.currentTarget.click();}}}>预览/编辑</span><span role="button" tabIndex={0} className="text-button" aria-label={`翻译字幕 ${sub.name}`} onClick={e=>{e.stopPropagation();setAiSubMode('translate');setAiSubSourcePath(sub.path);if(aiSubTrans.provider==='none')updateAiSubTrans({provider:'llama_cpp'});setAiSubOpen(true);}} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.currentTarget.click();}}}>翻译</span>{mediaId&&<span role="button" tabIndex={0} className="text-button" aria-label={`导出字幕 ${sub.name}`} onClick={async e=>{e.stopPropagation();try{const res=await exportLiveSubtitle(mediaId,sub.path);if(!res.cancelled&&typeof res.path==='string')setSubNotice(`已导出字幕至 ${res.path}`);}catch(err){setSubNotice(err instanceof Error?err.message:'导出字幕失败');}}} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.currentTarget.click();}}}>导出</span>}{isAttached&&mediaId&&<span role="button" tabIndex={0} className="text-button" aria-label={`移除关联字幕 ${sub.name}`} onClick={async e=>{e.stopPropagation();setSubSaving(true);try{await deleteLiveAttachedSubtitle(mediaId,sub.name);const refreshed=await getLivePlaybackState(mediaId);setPlaybackState(refreshed);setSubNotice(`已移除关联字幕「${sub.name}」。`);}catch{}finally{setSubSaving(false);}}} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.currentTarget.click();}}}>移除</span>}</span></button>;})}{embeddedSubs.map(sub=>{const val=`embedded:${sub.index}`;const lang=detectSubtitleLang(`${sub.title||''} ${sub.language||''}`);const isTextSub=['subrip','srt','ass','ssa','mov_text','webvtt','text'].includes((sub.codec||'').toLowerCase());return <button key={val} type="button" role="radio" aria-checked={playbackState?.subtitle===val} disabled={subSaving||!playbackState?.source} className={`subtitle-track-btn ${playbackState?.subtitle===val?'is-active':''}`} onClick={()=>void selectSubtitle(val)}><span>{sub.title||sub.language||`内嵌轨道 #${sub.index}`}</span><span className="actions">{lang&&<Badge tone="green">{lang.label}</Badge>}<Badge>{(sub.codec||'SUB').toUpperCase()} · 内嵌</Badge>{isTextSub&&<span role="button" tabIndex={0} className="text-button" aria-label={`翻译内嵌字幕 #${sub.index}`} onClick={e=>{e.stopPropagation();setAiSubMode('translate');setAiSubSourcePath(val);if(aiSubTrans.provider==='none')updateAiSubTrans({provider:'llama_cpp'});setAiSubOpen(true);}} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.currentTarget.click();}}}>翻译</span>}</span></button>;})}</div>}{subNotice&&<p className="tab-context subtitle-notice">{subNotice}</p>}</section>}{jav&&<details className="detail-disclosure"><summary>查看 NFO 原文</summary><pre className={hidden?'redacted':''}>{m.nfo.slice(0,16000)||'未提供 NFO。'}</pre>{m.nfo.length>16000&&<p className="tab-context">展示前 16,000 字符，原始资料保留在来源记录中。</p>}</details>}</section>}
 {tab==='sources'&&<section className="detail-tab-section"><SectionTitle title="来源与字段"><Badge>{displaySources.length} 份来源</Badge></SectionTitle>{!live&&<p className="tab-context">{readOnly?'资料来自所选快照，未进行在线核实；保留原始记录与字段归属。':'人工覆盖优先保留；来源候选仍需核对身份，不自动合并作品。'}</p>}{hidden?<Empty title="隐私模式已隐藏来源资料">关闭顶栏隐私模式后查看原始值和来源。</Empty>:<>{!displaySources.length?<Empty title="暂无来源记录">当前资料未提供来源记录，尚未在线核实。</Empty>:<div className="source-grid detail-source-grid">{displaySources.map((source,index)=>{const rawText=JSON.stringify(source.raw,null,2);return <article className="panel source-record" key={index}><div className="source-record-heading"><h3>{source.provider}</h3><span>{source.updatedAt||'更新时间未提供'}</span></div><p className="source-identity">{source.externalId||'未提供来源 ID'}</p>{Object.keys(source.fields).length?<dl className="facts">{Object.entries(source.fields).map(([key,value])=><div key={key}><dt>{fieldLabels[key]||key}</dt><dd>{value.length>180?<details className="source-long-value"><summary>{value.slice(0,90)}…</summary><p>{value}</p></details>:value||'未提供'}</dd></div>)}</dl>:<p className="tab-context">此来源未提供标准字段。</p>}<details className="detail-disclosure"><summary>原始来源记录</summary><pre>{rawText.slice(0,16000)}</pre>{rawText.length>16000&&<p className="tab-context">展示前 16,000 字符。</p>}</details></article>;})}</div>}<section className="detail-field-origins"><SectionTitle title="最终字段来源"/>{!originFields.length?<Empty title="暂无字段归属">当前资料未记录字段来源或人工覆盖。</Empty>:<div className="table-wrap"><table><thead><tr><th>字段</th><th>采用来源</th><th>人工覆盖</th></tr></thead><tbody>{originFields.map(key=><tr key={key}><td>{fieldLabels[key]||key}</td><td>{key in displayManualEdits?'用户手动':displayFieldSources[key]||'未提供'}</td><td>{key in displayManualEdits?<><Badge>人工锁定</Badge><span className="manual-field-value">{displayManualEdits[key]||'空值'}</span></>:'未设置'}</td></tr>)}</tbody></table></div>}</section></>}</section>}
 {!hidden&&selectedImage&&<Modal title={selectedImage.label} onClose={()=>setImage('')} frameless><div className="gallery-lightbox-stage" onClick={e=>{if(e.target===e.currentTarget)setImage('');}} onWheel={e=>{e.preventDefault();setLbZoom(z=>{const next=Math.max(1,Math.min(3,Number((z+(e.deltaY<0?.25:-.25)).toFixed(2))));if(next<=1)setLbPan({x:0,y:0});return next;});}} onPointerMove={e=>{if(!lbDrag.current)return;const dx=e.clientX-lbDrag.current.x,dy=e.clientY-lbDrag.current.y;setLbPan({x:lbDrag.current.px+dx,y:lbDrag.current.py+dy});}} onPointerUp={()=>{lbDrag.current=null;}} onPointerCancel={()=>{lbDrag.current=null;}}><button type="button" className="lightbox-icon-btn lightbox-close" aria-label="关闭对话框" title="关闭 (Esc)" onClick={()=>setImage('')}><X size={20}/></button>{galleryImages.length>1&&<button type="button" className="lightbox-icon-btn lightbox-nav lightbox-prev" aria-label="上一张影像" title="上一张 (←)" onClick={()=>setImage(galleryImages[((imageIndex>=0?imageIndex:0)-1+galleryImages.length)%galleryImages.length].src)}><ChevronLeft size={24}/></button>}<img className={`gallery-lightbox-image ${lbZoom>1?'is-zoomed':''}`} src={selectedImage.src} alt={selectedImage.label} decoding="async" draggable={false} style={lbZoom>1?{transform:`translate(${lbPan.x}px, ${lbPan.y}px) scale(${lbZoom})`}:undefined} onDoubleClick={()=>{setLbZoom(z=>z>1?1:2);setLbPan({x:0,y:0});}} onPointerDown={e=>{if(lbZoom<=1)return;e.currentTarget.setPointerCapture(e.pointerId);lbDrag.current={x:e.clientX,y:e.clientY,px:lbPan.x,py:lbPan.y};}}/>{galleryImages.length>1&&<button type="button" className="lightbox-icon-btn lightbox-nav lightbox-next" aria-label="下一张影像" title="下一张 (→)" onClick={()=>setImage(galleryImages[((imageIndex>=0?imageIndex:0)+1)%galleryImages.length].src)}><ChevronRight size={24}/></button>}<div className="lightbox-meta-bar"><h2>{selectedImage.label}</h2>{galleryImages.length>1&&<span>{(imageIndex>=0?imageIndex:0)+1} / {galleryImages.length}</span>}{lbZoom>1?<button type="button" className="lightbox-action-btn" onClick={()=>{setLbZoom(1);setLbPan({x:0,y:0});}}>{Math.round(lbZoom*100)}% · 重置</button>:<span>双击或滚轮缩放</span>}{live&&onSyncCover&&(selectedImage.src.startsWith('data:image/')||selectedImage.src.startsWith('blob:'))&&<button type="button" className={`lightbox-action-btn ${lbCoverState==='done'?'is-done':''}`} disabled={lbCoverState==='saving'} onClick={async()=>{if(m.nativeData?.mediaId){skippedAutoCovers.add(m.nativeData.mediaId);autoSyncedCovers.add(m.nativeData.mediaId);}setLbCoverState('saving');try{await Promise.resolve(onSyncCover(m,selectedImage.src));setLbCoverState('done');}catch{setLbCoverState('idle');}}}>{lbCoverState==='saving'?'设置中…':lbCoverState==='done'?'已设为作品封面':'设为作品封面'}</button>}</div></div></Modal>}
 {versionCompareOpen&&live&&m.nativeData?.mediaId&&versions.length>0&&<VersionCompareModal items={[{id:m.nativeData.mediaId,title:m.title,resolution:m.technical.resolution,video_codec:m.technical.video,audio_codec:m.technical.audio,ext:m.technical.container,size:m.fileSizeBytes??0,duration:m.nativeData.durationSeconds??(m.duration*60),recommended:true},...versions.map(v=>{const s=Math.min(v.width||0,v.height||0);return {id:v.id,title:v.title||v.name,resolution:s>=4320?'8K':s>=2160?'4K':s>=1440?'2K':s>=1080?'1080P':s>=720?'720P':'',ext:v.ext.replace(/^\./,'').toUpperCase(),size:v.size,duration:v.duration};})]} onClose={()=>setVersionCompareOpen(false)}/>}
 {framePickerOpen&&onUploadCover&&m.nativeData?.mediaId&&<Modal title="选帧设为封面" onClose={()=>setFramePickerOpen(false)}><div className="frame-picker-body">{frameError&&<Notice tone="error">{frameError}</Notice>}{frameLoading?<div className="frame-picker-grid">{Array.from({length:8},(_,i)=><div key={i} className="skeleton frame-picker-skeleton"/>)}</div>:frameCandidates.length>0&&<div className="frame-picker-grid" role="radiogroup" aria-label="候选封面帧">{frameCandidates.map((frame,idx)=><button key={`${frame.seconds}-${idx}`} type="button" role="radio" aria-checked={selectedFrameIdx===idx} className={`frame-picker-item ${selectedFrameIdx===idx?'is-selected':''}`} onClick={()=>setSelectedFrameIdx(idx)} onDoubleClick={()=>{if(m.nativeData?.mediaId){skippedAutoCovers.add(m.nativeData.mediaId);autoSyncedCovers.add(m.nativeData.mediaId);}onUploadCover(m,frame.dataUrl);setFramePickerOpen(false);}}><img src={frame.dataUrl} alt={`时间点 ${frame.label}`}/><span className="frame-picker-time">{frame.label}</span></button>)}</div>}{frameDuration>1&&<div className="frame-picker-custom"><label><span>自定义时间点</span><input type="range" min={0} max={Math.max(1,Math.floor(frameDuration))} step={1} value={customSecond} onChange={e=>setCustomSecond(Number(e.target.value))}/><strong>{(()=>{const h=Math.floor(customSecond/3600),min=Math.floor((customSecond%3600)/60),s=customSecond%60;return h?`${h}:${String(min).padStart(2,'0')}:${String(s).padStart(2,'0')}`:`${String(min).padStart(2,'0')}:${String(s).padStart(2,'0')}`;})()}</strong></label><div className="actions">{([-5,-1,1,5] as const).map(d=><Button key={d} type="button" disabled={grabbingCustom} title={d<0?`后退 ${Math.abs(d)} 秒`:`前进 ${d} 秒`} onClick={()=>setCustomSecond(s=>Math.max(0,Math.min(Math.floor(frameDuration),s+d)))}>{d>0?`+${d}s`:`${d}s`}</Button>)}<Button disabled={grabbingCustom} onClick={async()=>{const mediaId=m.nativeData?.mediaId;if(!mediaId)return;setGrabbingCustom(true);setFrameError('');try{const res=await fetchLiveCoverCandidates(mediaId,customSecond);if(res.frames[0]){setFrameCandidates(prev=>[res.frames[0],...prev]);setSelectedFrameIdx(0);}else setFrameError('该时间点未能截取到有效画面。');}catch(err){setFrameError(err instanceof Error?err.message:'截帧失败');}finally{setGrabbingCustom(false);}}}>{grabbingCustom?'截帧中…':'截取此时间点'}</Button></div></div>}<div className="actions frame-picker-actions"><Button onClick={()=>setFramePickerOpen(false)}>取消</Button><Button className="primary" disabled={!frameCandidates[selectedFrameIdx]} onClick={()=>{const chosen=frameCandidates[selectedFrameIdx];if(!chosen)return;if(m.nativeData?.mediaId){skippedAutoCovers.add(m.nativeData.mediaId);autoSyncedCovers.add(m.nativeData.mediaId);}onUploadCover(m,chosen.dataUrl);setFramePickerOpen(false);}}>设为作品封面</Button></div></div></Modal>}
 {aiSubOpen&&live&&m.nativeData?.mediaId&&<AiSubtitleStudioModal mediaId={m.nativeData.mediaId} mediaTitle={hidden?'隐私作品':m.title} mode={aiSubMode} onModeChange={setAiSubMode} sourcePath={aiSubSourcePath} onSourcePathChange={setAiSubSourcePath} externalSubs={externalSubs} embeddedSubs={embeddedSubs} playbackState={playbackState} onPlaybackStateChange={setPlaybackState} onSelectSubtitle={selectSubtitle} transPrefs={aiSubTrans} onUpdateTransPrefs={updateAiSubTrans} onClose={()=>setAiSubOpen(false)}/>}
 {onlineSubOpen&&live&&m.nativeData?.mediaId&&<OnlineSubtitleModal mediaId={m.nativeData.mediaId} defaultQuery={m.mediaType==='jav'&&m.number?m.number:(m.originalTitle||m.title)} onAttached={async(savedPath,savedName)=>{const id=m.nativeData?.mediaId;if(!id)return;const refreshed=await getLivePlaybackState(id).catch(()=>null);if(refreshed){setPlaybackState(refreshed);if(refreshed.source){await patchLivePlaybackState(id,refreshed.source,{subtitle:savedPath}).catch(()=>{});setPlaybackState(prev=>prev?{...prev,subtitle:savedPath}:prev);}}setSubNotice(`已联网下载并挂载字幕「${savedName}」并设为默认字幕。`);}} onClose={()=>setOnlineSubOpen(false)}/>}
 {subEditTarget&&live&&m.nativeData?.mediaId&&<SubtitleEditorModal mediaId={m.nativeData.mediaId} subtitleName={subEditTarget.name} subtitlePath={subEditTarget.path} onJumpPlay={onPlayAt?(sec=>onPlayAt(m,sec)):undefined} onSaved={async(_p,savedName,cnt)=>{const id=m.nativeData?.mediaId;if(id){const refreshed=await getLivePlaybackState(id).catch(()=>null);if(refreshed)setPlaybackState(refreshed);}setSubNotice(`已保存字幕「${savedName}」（共 ${cnt} 条）并设为默认字幕。`);}} onClose={()=>setSubEditTarget(null)}/>}
 {contactSheetOpen&&live&&!hidden&&m.nativeData?.mediaId&&m.fileState!=='missing'&&<ContactSheetModal media={m} onPlayAt={onPlayAt?(sec=>onPlayAt(m,sec)):undefined} onSetCover={onUploadCover?(async dataUrl=>{if(m.nativeData?.mediaId){skippedAutoCovers.add(m.nativeData.mediaId);autoSyncedCovers.add(m.nativeData.mediaId);}await Promise.resolve(onUploadCover(m,dataUrl));}):undefined} onGallerySaved={()=>{const mediaId=m.nativeData?.mediaId;if(!mediaId)return;liveGalleryPathCache.delete(mediaId);liveGalleryCache.delete(mediaId);void listLiveGallery(mediaId,new AbortController().signal).then(paths=>setLiveGalleryPaths(paths)).catch(()=>{});}} onClose={()=>setContactSheetOpen(false)}/>}

 </>;
}
