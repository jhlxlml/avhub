import {useEffect,useRef,useState} from 'react';
import {Aperture,LibraryBig,Film,Tv,Clapperboard,Heart,CirclePlay,History,ListVideo,Search,ArrowLeft,ArrowUpNarrowWide,ArrowDownWideNarrow,SlidersHorizontal,Folder,ChevronLeft,ChevronRight,X,Sun,Moon,PanelLeftClose,PanelLeftOpen,RefreshCw,Files,Plus,Trash2,Pencil} from 'lucide-react';
import {Badge,Button,Empty,MediaCard,Modal,Notice} from '../components/ui';
import {Detail} from './Detail';
import {Snapshots} from './Snapshots';
import {usePreference} from '../hooks/usePreference';
import {adaptLiveMedia,addLivePlaylistItem,bindLiveCatalog,closeLivePlayback,createLivePlaylist,deleteLivePlaylist,fileOpLive,liveEpisodes,liveFolders,livePage,livePlaylistDetail,livePlaylists,liveRecycleRecords,liveRoots,liveSeries,liveSort,liveSorts,mergeLiveCatalog,parseLiveFileActions,playLive,readLive,removeLivePlaylistItem,renameLivePlaylist,setLiveFavorite,setLiveRating,setLiveWatched,showLivePlayback,subscribeLivePlayback,type LiveFileActions,type LivePlaylist,type LiveRecycleRecord} from '../services/LiveCatalog';
import type {Media} from '../types/catalog';

function useArtwork(media:Media){
 const [poster,setPoster]=useState('');
 useEffect(()=>{
  setPoster('');const controller=new AbortController();
  if(media.nativeData?.thumbnailUrl)void readLive(media.nativeData.thumbnailUrl,controller.signal).then(value=>{if(typeof value!=='string'||!value.startsWith('data:image/'))throw new Error('图片内容无效');setPoster(value);}).catch(()=>{});
  return()=>controller.abort();
 },[media.id,media.nativeData?.thumbnailUrl]);
 return {...media,poster,landscape:poster};
}
function LiveCard({media,onOpen,onPlay,onFavorite,onPlaylist}:{media:Media;onOpen:()=>void;onPlay:()=>void;onFavorite:()=>void;onPlaylist:()=>void}){
 const artwork=useArtwork(media);
 return <MediaCard media={artwork} privacy={false} readOnly onOpen={onOpen} onPlay={onPlay} onFavorite={onFavorite} onPlaylist={onPlaylist}/>;
}
function LiveDetail({media,back,onPlay,onFavorite,onPlaylist,onWatched,onRating,onBind,onFileAction}:{media:Media;back:()=>void;onPlay:(media:Media)=>void;onFavorite:(media:Media)=>void;onPlaylist:(media:Media)=>void;onWatched:(media:Media)=>void;onRating:(media:Media,rating:number|null)=>void;onBind:(media:Media)=>void;onFileAction:(media:Media)=>void}){
 const artwork=useArtwork(media);
 return <Detail media={artwork} privacy={false} readOnly actions={{open:()=>{},play:onPlay,favorite:onFavorite,playlist:onPlaylist}} back={back} onActor={()=>{}} onBrowse={()=>{}} onScrape={()=>{}} onEdit={()=>{}} onEpisode={()=>{}} onWatched={onWatched} onRating={onRating} onBind={onBind} onFileAction={onFileAction}/>;
}
const categories=[['all','全部媒体',LibraryBig],['movie','电影',Film],['series','电视剧',Tv],['favorites','我的收藏',Heart],['continue','继续观看',CirclePlay],['history','最近播放',History],['playlists','播放列表',ListVideo],['recycle','回收记录',Trash2],['snapshots','只读快照',Files]] as const;
const initial={q:'',kind:'',sort:'added',direction:'desc',resolution:'',watch:'all',format:'',duration:'',root:'',folder:'',recursive:true,page:1};
const errorMessage=(error:unknown)=>error instanceof Error?error.message:'读取失败，请重试';

export function LiveWorkspace(){
 const [theme,setTheme]=usePreference<string>('theme','dark'),[collapsed,setCollapsed]=usePreference<boolean>('collapsed',false);
 const [category,setCategory]=useState('all'),[views,setViews]=useState<Record<string,typeof initial>>({});
 const view=views[category]??initial;
 const update=(patch:Partial<typeof initial>)=>setViews(previous=>({...previous,[category]:{...(previous[category]??initial),...patch,page:patch.page??1}}));
 const [ready,setReady]=useState(false),[serviceError,setServiceError]=useState(''),[revision,setRevision]=useState(0),[roots,setRoots]=useState<ReturnType<typeof liveRoots>>([]);
 const [result,setResult]=useState<{items:Media[];groups:ReturnType<typeof liveSeries>[];total:number;page:number;pages:number}>({items:[],groups:[],total:0,page:1,pages:1});
 const [loading,setLoading]=useState(false),[error,setError]=useState(''),[filters,setFilters]=useState(false),[folders,setFolders]=useState(false);
 const [folderPage,setFolderPage]=useState(1),[directory,setDirectory]=useState<ReturnType<typeof liveFolders>|null>(null),[folderError,setFolderError]=useState('');
 const [group,setGroup]=useState<{id:number;title:string}|null>(null),[season,setSeason]=useState(''),[episodePage,setEpisodePage]=useState(1),[seasons,setSeasons]=useState<{season:number|null;count:number}[]>([]);
 const [detailId,setDetailId]=useState<number|null>(null),[detail,setDetail]=useState<Media|null>(null),[detailError,setDetailError]=useState('');
 const [playback,setPlayback]=useState<{session?:string;mediaId:number;title:string;phase:string;error?:string}|null>(null);
 const [actionError,setActionError]=useState('');
 const [playlists,setPlaylists]=useState<LivePlaylist[]>([]),[activePlaylist,setActivePlaylist]=useState<{id:number;name:string;revision:number}|null>(null),[playlistPage,setPlaylistPage]=useState(1);
 const [recycleList,setRecycleList]=useState<{items:LiveRecycleRecord[];total:number;page:number;pages:number}>({items:[],total:0,page:1,pages:1}),[recyclePage,setRecyclePage]=useState(1);
 const [permModal,setPermModal]=useState(false),[rootPerms,setRootPerms]=useState<Record<string,{rename:boolean;recycle:boolean}>>({});
 const [bindTarget,setBindTarget]=useState<Media|null>(null),[bindForm,setBindForm]=useState({media_type:'other',number:'',studio:'',director:'',year:'',overview:''});
 const [fileTarget,setFileTarget]=useState<Media|null>(null),[fileInfo,setFileInfo]=useState<LiveFileActions|null>(null),[renameStem,setRenameStem]=useState(''),[recyclePreviewToken,setRecyclePreviewToken]=useState('');
 const [playlistTarget,setPlaylistTarget]=useState<Media|null>(null),[newPlaylistName,setNewPlaylistName]=useState(''),[renameTarget,setRenameTarget]=useState<LivePlaylist|null>(null),[renameValue,setRenameValue]=useState('');
 const search=useRef<HTMLInputElement>(null),cancelRead=useRef<AbortController|null>(null),playBusy=useRef(false);
 useEffect(()=>{document.documentElement.dataset.theme=theme;},[theme]);
 useEffect(()=>subscribeLivePlayback({
  onState:state=>{const err=typeof state.error==='string'&&state.error?state.error:undefined;setPlayback(current=>current&&(!state.session||!current.session||state.session===current.session)?{...current,session:typeof state.session==='string'?state.session:current.session,phase:typeof state.phase==='string'?state.phase:current.phase,error:err}:current);},
  onEvent:event=>{const detail=event.detail;if(event.kind==='error'&&typeof detail==='string')setPlayback(current=>current?{...current,phase:'error',error:detail}:null);},
  onClosed:()=>{setPlayback(null);setRevision(value=>value+1);},
 }),[]);
 useEffect(()=>{
  const key=(event:KeyboardEvent)=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();search.current?.focus();}};
  window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
 },[]);
 useEffect(()=>{
  const controller=new AbortController();setReady(false);setServiceError('');
  void readLive('/api/health',controller.signal).then(()=>readLive('/api/roots',controller.signal)).then(value=>{setRoots(liveRoots(value));setReady(true);}).catch(error=>{if(!controller.signal.aborted)setServiceError(errorMessage(error));});
  return()=>controller.abort();
 },[revision]);
 useEffect(()=>{
  if(!ready||category==='snapshots')return;
  const controller=new AbortController();cancelRead.current=controller;setLoading(true);setError('');
  // Never leave previous results under a new filter or collection label.
  setResult({items:[],groups:[],total:0,page:1,pages:1});
  const timer=setTimeout(()=>{
   if(category==='playlists'&&!activePlaylist){
    void readLive('/api/playlists',controller.signal).then(value=>{setPlaylists(livePlaylists(value));}).catch(error=>{if(!controller.signal.aborted)setError(errorMessage(error));}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return;
   }
   if(category==='recycle'){
    const params=new URLSearchParams({page:String(recyclePage)});
    if(view.q)params.set('q',view.q);
    void readLive(`/api/recycle-records?${params}`,controller.signal).then(value=>{setRecycleList(liveRecycleRecords(value));}).catch(error=>{if(!controller.signal.aborted)setError(errorMessage(error));}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return;
   }
   if(category==='playlists'&&activePlaylist){
    const params=new URLSearchParams({page:String(playlistPage),page_size:'48'});
    if(view.q)params.set('q',view.q);
    void readLive(`/api/playlists/${activePlaylist.id}?${params}`,controller.signal).then(value=>{const parsed=livePlaylistDetail(value);setActivePlaylist({id:parsed.id,name:parsed.name,revision:parsed.revision});setResult({...parsed,items:parsed.items.map(adaptLiveMedia),groups:[]});}).catch(error=>{if(!controller.signal.aborted)setError(errorMessage(error));}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return;
   }
   const params=new URLSearchParams({page:String(group?episodePage:view.page),page_size:'48'});
   if(view.root)params.set('root_id',view.root);
   if(group&&season)params.set('season',season);
   if(!group){
    params.set('q',view.q);
    if(category!=='series'){
     params.set('sort',liveSort(view.sort,view.direction));params.set('view',['continue','history'].includes(category)?category:category==='movie'?'movies':'all');
     if(category==='favorites')params.set('favorite','true');
     if(view.kind)params.set('kind',view.kind);
     if(view.resolution)params.set('resolution',view.resolution);
     params.set('watch_status',view.watch);
     if(view.format)params.set('format_ext',view.format);
     if(view.duration)params.set('duration_band',view.duration);
     if(view.root){params.set('folder',view.folder);params.set('recursive',String(view.recursive));}
    }
   }
   const path=group?`/api/series/${group.id}`:category==='series'?'/api/series':'/api/media';
   void readLive(`${path}?${params}`,controller.signal).then(value=>{
    if(group){const parsed=liveEpisodes(value);if(parsed.id!==group.id)throw new Error('剧集身份不匹配');setSeasons(parsed.seasons);setResult({...parsed,items:parsed.items.map(adaptLiveMedia),groups:[]});}
    else{const parsed=livePage(value);setResult({...parsed,items:category==='series'?[]:parsed.items.map(adaptLiveMedia),groups:category==='series'?parsed.items.map(liveSeries):[]});}
   }).catch(error=>{if(!controller.signal.aborted)setError(errorMessage(error));}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  },200);
  return()=>{clearTimeout(timer);controller.abort();};
 },[ready,category,view,group,season,episodePage,activePlaylist?.id,playlistPage,recyclePage,revision]);
 useEffect(()=>{
  setDirectory(null);setFolderError('');if(!ready||!folders||!view.root||group||category==='series')return;
  const controller=new AbortController(),params=new URLSearchParams({folder:view.folder,page:String(folderPage),page_size:'48'});
  void readLive(`/api/roots/${view.root}/folders?${params}`,controller.signal).then(value=>setDirectory(liveFolders(value))).catch(error=>{if(!controller.signal.aborted)setFolderError(errorMessage(error));});
  return()=>controller.abort();
 },[ready,folders,view.root,view.folder,folderPage,group,category,revision]);
 useEffect(()=>{
  setDetail(null);setDetailError('');if(detailId===null||!ready)return;
  const controller=new AbortController();
  void Promise.all([readLive(`/api/media/${detailId}`,controller.signal),readLive(`/api/media/${detailId}/catalog`,controller.signal)]).then(([value,cat])=>{const parsed=mergeLiveCatalog(adaptLiveMedia(value),cat);if(parsed.nativeData?.mediaId!==detailId)throw new Error('作品身份不匹配');setDetail(parsed);}).catch(error=>{if(!controller.signal.aborted)setDetailError(errorMessage(error));});
  return()=>controller.abort();
 },[detailId,ready,revision]);
 const navigate=(next:string)=>{setCategory(next);setGroup(null);setDetailId(null);setActivePlaylist(null);setPlaylistPage(1);setRecyclePage(1);setSeason('');setEpisodePage(1);setFolders(false);window.scrollTo(0,0);};
 const open=(media:Media)=>{setDetailId(media.nativeData!.mediaId);window.scrollTo(0,0);};
 const syncUpdated=(updated:Media)=>{
  setResult(prev=>({...prev,items:prev.items.map(item=>item.id===updated.id?updated:item)}));
  setDetail(prev=>prev?.id===updated.id?updated:prev);
 };
 const runMutation=async<T,>(task:()=>Promise<T>):Promise<T|undefined>=>{
  setActionError('');
  try{return await task();}catch(err){setActionError(errorMessage(err));return undefined;}
 };
 const toggleFavorite=async(media:Media)=>{
  const id=media.nativeData?.mediaId;if(!id)return;
  const updated=await runMutation(()=>setLiveFavorite(id,!media.favorite));
  if(updated){syncUpdated(updated);if(category==='favorites')setRevision(v=>v+1);}
 };
 const toggleWatched=async(media:Media)=>{
  const id=media.nativeData?.mediaId;if(!id)return;
  const updated=await runMutation(()=>setLiveWatched(id,!media.watched));
  if(updated)syncUpdated(updated);
 };
 const updateRating=async(media:Media,rating:number|null)=>{
  const id=media.nativeData?.mediaId;if(!id)return;
  const updated=await runMutation(()=>setLiveRating(id,rating));
  if(updated)syncUpdated(updated);
 };
 const openPlaylistPicker=async(media:Media)=>{
  setPlaylistTarget(media);setNewPlaylistName('');
  const list=await runMutation(()=>readLive('/api/playlists',new AbortController().signal));
  if(list)setPlaylists(livePlaylists(list));
 };
 const openPermModal=async()=>{
  setPermModal(true);
  if(!roots.length)return;
  const res=await runMutation(()=>readLive(`/api/file-permissions?ids=${roots.map(r=>r.id).join(',')}`,new AbortController().signal));
  if(res&&typeof res==='object'&&!Array.isArray(res))setRootPerms(res as Record<string,{rename:boolean;recycle:boolean}>);
 };
 const openBindModal=(media:Media)=>{
  setBindTarget(media);
  setBindForm({media_type:media.mediaType,number:media.mediaType==='jav'?media.number:'',studio:media.mediaType==='jav'?media.studio:'',director:media.director||'',year:media.year?String(media.year):'',overview:media.overview||''});
 };
 const openFileModal=async(media:Media)=>{
  const id=media.nativeData?.mediaId;if(!id)return;
  setFileTarget(media);setFileInfo(null);setRecyclePreviewToken('');setRenameStem(media.filename.replace(/\.[^.]+$/,''));
  const info=await runMutation(()=>readLive(`/api/media/${id}/file-actions`,new AbortController().signal));
  if(info)setFileInfo(parseLiveFileActions(info));
 };
 const startPlay=async(media:Media)=>{
  const native=media.nativeData;if(!native||playBusy.current)return;
  playBusy.current=true;
  const start=!media.watched&&native.progressSeconds>0?native.progressSeconds:0;
  try{
   if(playback?.session&&!playback.error)await closeLivePlayback(playback.session).catch(()=>{});
   setPlayback({mediaId:native.mediaId,title:media.title,phase:'starting'});
   const result=await playLive(native.mediaId,start,false);
   setPlayback(current=>current?.mediaId===native.mediaId?{...current,session:result.session||current.session,phase:'ready'}:current);
  }catch(err){
   setPlayback({mediaId:native.mediaId,title:media.title,phase:'error',error:errorMessage(err)});
  }finally{playBusy.current=false;}
 };
 const grouped=category==='series',isPlaylistList=category==='playlists'&&!activePlaylist,isDetail=detailId!==null;
 const title=isDetail?'作品详情':activePlaylist?.name??group?.title??categories.find(([id])=>id===category)?.[1]??'媒体库';
 const conditions=[['q','搜索',view.q],['kind','类型',({movie:'电影',episode:'单集',video:'其他视频'} as Record<string,string>)[view.kind]],['resolution','分辨率',view.resolution],['watch','观看状态',view.watch==='all'?'':view.watch==='watched'?'已看':'未看'],['format','格式',view.format],['duration','时长',({short:'30 分钟以内',medium:'30–90 分钟',long:'90 分钟以上'} as Record<string,string>)[view.duration]],['root','目录',roots.find(root=>String(root.id)===view.root)?.path],['folder','子目录',view.folder],['recursive','目录范围',view.recursive?'':'仅当前目录']] as const;
 const selected=conditions.filter(([, ,value])=>value);
 return <div className={`app live-workspace ${collapsed?'nav-collapsed':''} ${isDetail?'immersive-shell':''}`}><aside className="sidebar"><button className="brand" onClick={()=>navigate('all')} aria-label="AVHub 媒体库"><div className="brand-icon"><Aperture size={26}/></div><span>AV<span className="brand-light">HUB</span></span></button><nav aria-label="主导航">{categories.map(([id,label,Icon])=><button key={id} title={label} aria-label={label} aria-current={category===id?'page':undefined} className={category===id?'active':''} onClick={()=>navigate(id)}><Icon size={18}/><span>{label}</span></button>)}<button disabled title="正式索引尚无 JAV 分类；专用界面可在独立预览中查看" aria-label="JAV 影像库尚未接入"><Clapperboard size={18}/><span>JAV 影像库</span></button></nav><div className="sidebar-bottom"><Button aria-label="收起或展开导航" aria-expanded={!collapsed} onClick={()=>setCollapsed(!collapsed)}>{collapsed?<PanelLeftOpen size={18}/>:<PanelLeftClose size={18}/>}<span>{collapsed?'展开侧栏':'收起侧栏'}</span></Button></div></aside>
 <div className="workspace"><header className="topbar"><div className="actions">{(isDetail||group||activePlaylist)&&<Button aria-label="返回浏览" onClick={()=>{if(isDetail)setDetailId(null);else if(activePlaylist){setActivePlaylist(null);setPlaylistPage(1);}else{setGroup(null);setSeason('');setEpisodePage(1);}}}><ArrowLeft size={19}/></Button>}<span className="workspace-title">{title}</span></div><div className="top-actions">{!isDetail&&!group&&!isPlaylistList&&category!=='snapshots'&&<label className="search header-search"><Search size={18}/><input ref={search} aria-label="媒体搜索" placeholder="搜索当前媒体库" value={view.q} onChange={event=>update({q:event.target.value})}/><kbd>Ctrl K</kbd></label>}<Button aria-label="目录权限" onClick={()=>void openPermModal()}>目录权限</Button><Button aria-label="刷新媒体库" onClick={()=>setRevision(value=>value+1)}><RefreshCw size={17}/></Button><Button aria-label="切换主题" onClick={()=>setTheme(theme==='dark'?'light':'dark')}>{theme==='dark'?<Sun size={17}/>:<Moon size={17}/>}</Button><Badge>本地媒体库</Badge></div></header>
 <main className={`content ${isDetail?'page-detail':'page-all'}`}>
 {actionError&&<Notice tone="error">{actionError}<Button onClick={()=>setActionError('')}>关闭提示</Button></Notice>}
 {playback&&<Notice tone={playback.error?'error':'info'}>{playback.error?`${playback.title} · ${playback.error}`:`正在原生播放：${playback.title}`}{playback.session&&!playback.error&&<><Button onClick={()=>void runMutation(()=>showLivePlayback(playback.session!))}>显示播放窗口</Button><Button onClick={async()=>{const ok=await runMutation(async()=>{await closeLivePlayback(playback.session!);return true;});if(ok){setPlayback(null);setRevision(v=>v+1);}}}>关闭播放</Button></>}{playback.error&&<Button onClick={()=>setPlayback(null)}>关闭提示</Button>}</Notice>}
 {serviceError?<Notice tone="error">{serviceError}<Button onClick={()=>setRevision(value=>value+1)}>重试连接</Button></Notice>:!ready?<Notice>正在校验本地服务与读取目录…</Notice>:category==='snapshots'?<Snapshots privacy={false}/>:isDetail?detailError?<Notice tone="error">{detailError}<Button onClick={()=>setRevision(value=>value+1)}>重试</Button></Notice>:detail?<LiveDetail key={detail.id} media={detail} back={()=>setDetailId(null)} onPlay={media=>void startPlay(media)} onFavorite={media=>void toggleFavorite(media)} onPlaylist={media=>void openPlaylistPicker(media)} onWatched={media=>void toggleWatched(media)} onRating={(media,rating)=>void updateRating(media,rating)} onBind={openBindModal} onFileAction={media=>void openFileModal(media)}/>:<Notice>正在读取作品详情…</Notice>:isPlaylistList?<section className="library-workspace">
 <div className="collection-actions live-controls"><div className="actions"><input aria-label="新建播放列表名称" placeholder="输入新播放列表名称" value={newPlaylistName} onChange={e=>setNewPlaylistName(e.target.value)}/><Button disabled={!newPlaylistName.trim()} onClick={async()=>{const created=await runMutation(()=>createLivePlaylist(newPlaylistName.trim()));if(created){setNewPlaylistName('');setRevision(v=>v+1);}}}><Plus size={16}/>新建播放列表</Button></div></div>
 {loading?<Notice>正在读取播放列表…</Notice>:error?<Notice tone="error">{error}<Button onClick={()=>setRevision(v=>v+1)}>重试</Button></Notice>:playlists.length?<div className="live-series-grid">{playlists.map(pl=><article className="panel" key={pl.id}><button className="text-button" onClick={()=>{setActivePlaylist({id:pl.id,name:pl.name,revision:pl.revision});setPlaylistPage(1);}}><ListVideo size={24}/><h3>{pl.name}</h3><p>{pl.count} 个视频</p></button><div className="actions"><Button aria-label={`重命名 ${pl.name}`} onClick={()=>{setRenameTarget(pl);setRenameValue(pl.name);}}><Pencil size={14}/></Button><Button aria-label={`删除 ${pl.name}`} onClick={async()=>{const ok=await runMutation(()=>deleteLivePlaylist(pl.id));if(ok)setRevision(v=>v+1);}}><Trash2 size={14}/></Button></div></article>)}</div>:<Empty title="暂无播放列表">输入名称创建第一个播放列表，或从视频卡片直接加入片单。</Empty>}
 </section>:category==='recycle'?<section className="library-workspace">
 <div className="collection-actions live-controls"><div className="actions"><Button onClick={()=>void runMutation(()=>fileOpLive({action:'recycle-bin'}))}>打开系统回收站</Button></div><div className="library-meta"><span>{recycleList.total} 条回收记录</span></div></div>
 {loading?<Notice>正在读取回收记录…</Notice>:error?<Notice tone="error">{error}<Button onClick={()=>setRevision(v=>v+1)}>重试</Button></Notice>:recycleList.items.length?<div className="live-series-grid">{recycleList.items.map(rec=><article className="panel" key={rec.id}><h3>{rec.title||'未命名记录'}</h3><p>{rec.source}</p><p>状态：{rec.status}</p><div className="actions"><Button onClick={async()=>{const ok=await runMutation(()=>fileOpLive({action:'recheck-record',id:rec.id}));if(ok)setRevision(v=>v+1);}}>核对结果</Button>{rec.can_restore&&<Button onClick={async()=>{const ok=await runMutation(()=>fileOpLive({action:'restore-record',id:rec.id}));if(ok)setRevision(v=>v+1);}}>恢复原目录</Button>}</div></article>)}</div>:<Empty title="暂无回收记录">仅在启用目录权限并移入系统回收站后产生记录。</Empty>}
 <div className="pagination"><Button aria-label="上一页" disabled={recycleList.page<=1} onClick={()=>setRecyclePage(recycleList.page-1)}><ChevronLeft size={16}/></Button><span>{recycleList.page} / {recycleList.pages}</span><Button aria-label="下一页" disabled={recycleList.page>=recycleList.pages} onClick={()=>setRecyclePage(recycleList.page+1)}><ChevronRight size={16}/></Button></div>
 </section>:<section className="library-workspace">
 <div className="collection-actions live-controls"><div className="live-primary-filters"><select aria-label="媒体类型" disabled={grouped} value={view.kind} onChange={event=>update({kind:event.target.value})}><option value="">全部类型</option><option value="movie">电影</option><option value="episode">单集</option><option value="video">其他视频</option></select><select aria-label="分辨率筛选" disabled={grouped} value={view.resolution} onChange={event=>update({resolution:event.target.value})}><option value="">全部分辨率</option>{['8K','4K','QHD','FHD','HD','SD'].map(value=><option key={value}>{value}</option>)}</select><select aria-label="根目录" value={view.root} onChange={event=>{update({root:event.target.value,folder:'',recursive:true});setFolderPage(1);}}><option value="">全部目录</option>{roots.map(root=><option key={root.id} value={root.id}>{root.path} · {root.available===null?'状态未知':root.available?'可访问':'不可访问'}</option>)}</select></div><div className="library-toolbar"><Button aria-label="筛选" disabled={grouped} aria-expanded={filters&&!grouped} onClick={()=>setFilters(!filters)}><SlidersHorizontal size={17}/></Button><select aria-label="排序" disabled={grouped} value={grouped?'name':view.sort} onChange={event=>update({sort:event.target.value})}>{liveSorts.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select><Button disabled={grouped} aria-label={view.direction==='asc'?'切换为降序':'切换为升序'} onClick={()=>update({direction:view.direction==='asc'?'desc':'asc'})}>{view.direction==='asc'?<ArrowUpNarrowWide size={17}/>:<ArrowDownWideNarrow size={17}/>}</Button><Button disabled={grouped} aria-label="目录" aria-expanded={folders&&!grouped} onClick={()=>setFolders(!folders)}><Folder size={17}/></Button></div></div>
 {!grouped&&selected.length>0&&<div className="active-conditions" role="group" aria-label="已选条件">{selected.map(([key,label,value])=><Button key={key} aria-label={`移除${label}条件`} onClick={()=>{if(key==='root')update({root:'',folder:'',recursive:true});else update({[key]:key==='watch'?'all':key==='recursive'?true:''});}}>{label}：{value}<X size={12}/></Button>)}<Button onClick={()=>update({...initial,sort:view.sort,direction:view.direction})}>一键清除</Button></div>}
 {filters&&!grouped&&<div className="filter-panel"><label>观看状态<select aria-label="观看状态" value={view.watch} onChange={event=>update({watch:event.target.value})}><option value="all">全部状态</option><option value="watched">已看</option><option value="unwatched">未看</option></select></label><label>文件格式<select aria-label="文件格式" value={view.format} onChange={event=>update({format:event.target.value})}><option value="">全部格式</option>{['mkv','mp4','avi','mov','webm','m4v','wmv','flv','ts','m2ts','mts'].map(value=><option key={value}>{value}</option>)}</select></label><label>时长<select aria-label="时长筛选" value={view.duration} onChange={event=>update({duration:event.target.value})}><option value="">全部时长</option><option value="short">30 分钟以内</option><option value="medium">30–90 分钟</option><option value="long">90 分钟以上</option></select></label></div>}
 {folders&&!grouped&&<div className="live-directory">{!view.root?<Notice>先选择根目录以浏览子目录。</Notice>:<><div className="actions"><Button disabled={!view.folder} onClick={()=>{update({folder:view.folder.split('/').slice(0,-1).join('/')});setFolderPage(1);}}>上级目录</Button><span>{view.folder||'根目录'}</span><label><input type="checkbox" checked={view.recursive} onChange={event=>update({recursive:event.target.checked})}/>包含子目录</label></div>{folderError?<Notice tone="error">{folderError}</Notice>:directory?<><div className="folder-strip">{directory.items.map(folder=><Button key={folder.folder} onClick={()=>{update({folder:folder.folder});setFolderPage(1);}}><Folder size={16}/>{folder.name}<small>{folder.count}</small></Button>)}{!directory.items.length&&<span>没有子目录</span>}</div><div className="actions"><Button aria-label="上一页目录" disabled={directory.page<=1} onClick={()=>setFolderPage(value=>value-1)}><ChevronLeft size={16}/></Button><span>目录 {directory.page} / {directory.pages}</span><Button aria-label="下一页目录" disabled={directory.page>=directory.pages} onClick={()=>setFolderPage(value=>value+1)}><ChevronRight size={16}/></Button></div></>:<Notice>正在读取目录…</Notice>}</>}</div>}
 {group&&<div className="actions"><label>季<select aria-label="季选择" value={season} onChange={event=>{setSeason(event.target.value);setEpisodePage(1);}}><option value="">全部季</option>{seasons.map(item=><option key={item.season??'unknown'} value={item.season??'unknown'}>{item.season===null?'未标季':item.season===0?'特别篇':`第 ${item.season} 季`} · {item.count} 集</option>)}</select></label></div>}
 {loading?<Notice>正在读取媒体库…<Button onClick={()=>{cancelRead.current?.abort();setLoading(false);setError('读取已取消，点击重试继续。');}}>取消读取</Button></Notice>:error?<Notice tone="error">{error}<Button onClick={()=>setRevision(value=>value+1)}>重试</Button></Notice>:<><div className="library-meta"><span>{result.total} {grouped&&!group?'部剧集':'个媒体文件'}</span><span>{grouped&&!group?'按剧名排列':'服务端分页 · 每页 48 项'}</span></div>{result.groups.length?<div className="live-series-grid">{result.groups.map(item=><button className="panel" key={item.id} onClick={()=>{setGroup({id:item.id,title:item.title});setEpisodePage(1);setSeason('');}}><Tv size={28}/><h3>{item.title}</h3><p>{item.count} 集 · {item.availableCount} 集索引可用</p></button>)}</div>:result.items.length?<div className="media-grid" style={{'--card-size':'185px'} as React.CSSProperties}>{result.items.map(media=><div key={media.id}><LiveCard media={media} onOpen={()=>open(media)} onPlay={()=>void startPlay(media)} onFavorite={()=>void toggleFavorite(media)} onPlaylist={()=>void openPlaylistPicker(media)}/>{activePlaylist&&media.nativeData&&<Button onClick={async()=>{const res=await runMutation(()=>removeLivePlaylistItem(activePlaylist.id,media.nativeData!.mediaId,activePlaylist.revision));if(res)setRevision(v=>v+1);}}>移出片单</Button>}</div>)}</div>:<Empty title={view.q||selected.length?'没有符合条件的媒体':'媒体库中暂无作品'}>调整条件或在原 AVHub 中管理目录后刷新。</Empty>}<div className="pagination"><Button aria-label="上一页" disabled={result.page<=1} onClick={()=>group?setEpisodePage(result.page-1):activePlaylist?setPlaylistPage(result.page-1):update({page:result.page-1})}><ChevronLeft size={16}/></Button><span>{result.page} / {result.pages}</span><Button aria-label="下一页" disabled={result.page>=result.pages} onClick={()=>group?setEpisodePage(result.page+1):activePlaylist?setPlaylistPage(result.page+1):update({page:result.page+1})}><ChevronRight size={16}/></Button></div></>}
 </section>}
 </main></div>
 {playlistTarget&&<Modal title={`加入片单 · ${playlistTarget.title}`} onClose={()=>setPlaylistTarget(null)}>
  <div className="actions"><input aria-label="新片单名称" placeholder="新建播放列表名称" value={newPlaylistName} onChange={e=>setNewPlaylistName(e.target.value)}/><Button disabled={!newPlaylistName.trim()} onClick={async()=>{const id=playlistTarget.nativeData?.mediaId;if(!id)return;const ok=await runMutation(()=>createLivePlaylist(newPlaylistName.trim(),id));if(ok){setPlaylistTarget(null);setRevision(v=>v+1);}}}>创建并加入</Button></div>
  <div className="folder-strip">{playlists.map(pl=><Button key={pl.id} onClick={async()=>{const id=playlistTarget.nativeData?.mediaId;if(!id)return;const ok=await runMutation(()=>addLivePlaylistItem(pl.id,id));if(ok){setPlaylistTarget(null);setRevision(v=>v+1);}}}>{pl.name}（{pl.count}）</Button>)}{!playlists.length&&<span>暂无播放列表，请先新建。</span>}</div>
 </Modal>}
 {renameTarget&&<Modal title="重命名播放列表" onClose={()=>setRenameTarget(null)}>
  <div className="actions"><input aria-label="播放列表新名称" value={renameValue} onChange={e=>setRenameValue(e.target.value)}/><Button disabled={!renameValue.trim()} onClick={async()=>{const ok=await runMutation(()=>renameLivePlaylist(renameTarget.id,renameValue.trim()));if(ok){setRenameTarget(null);setRevision(v=>v+1);}}}>保存名称</Button></div>
 </Modal>}
 {permModal&&<Modal title="媒体目录整理权限（默认只读）" onClose={()=>setPermModal(false)}>
  <div className="folder-strip">{roots.map(root=>{const p=rootPerms[String(root.id)]??{rename:false,recycle:false};return <article className="panel" key={root.id}><strong>{root.path}</strong><div className="actions"><label><input type="checkbox" checked={p.rename} onChange={async e=>{const ok=await runMutation(()=>fileOpLive({action:'permissions',id:root.id,rename:e.target.checked,recycle:p.recycle}));if(ok)setRootPerms(prev=>({...prev,[String(root.id)]:{...p,rename:e.target.checked}}));}}/>允许重命名</label><label><input type="checkbox" checked={p.recycle} onChange={async e=>{const ok=await runMutation(()=>fileOpLive({action:'permissions',id:root.id,rename:p.rename,recycle:e.target.checked}));if(ok)setRootPerms(prev=>({...prev,[String(root.id)]:{...p,recycle:e.target.checked}}));}}/>允许移入系统回收站</label></div></article>;})}{!roots.length&&<span>暂无媒体目录</span>}</div>
 </Modal>}
 {bindTarget&&<Modal title={`绑定元数据 · ${bindTarget.title}`} onClose={()=>setBindTarget(null)}>
  <div className="filter-panel">
   <label>媒体类型<select value={bindForm.media_type} onChange={e=>setBindForm(f=>({...f,media_type:e.target.value}))}><option value="movie">电影</option><option value="series">剧集</option><option value="anime">动漫</option><option value="documentary">纪录片</option><option value="jav">JAV</option><option value="other">其他</option></select></label>
   <label>番号 / 编号<input value={bindForm.number} onChange={e=>setBindForm(f=>({...f,number:e.target.value}))}/></label>
   <label>片商 / 制作<input value={bindForm.studio} onChange={e=>setBindForm(f=>({...f,studio:e.target.value}))}/></label>
   <label>导演<input value={bindForm.director} onChange={e=>setBindForm(f=>({...f,director:e.target.value}))}/></label>
   <label>年份<input type="number" value={bindForm.year} onChange={e=>setBindForm(f=>({...f,year:e.target.value}))}/></label>
   <label>简介<textarea rows={3} value={bindForm.overview} onChange={e=>setBindForm(f=>({...f,overview:e.target.value}))}/></label>
   <label>导入 C6 导出 JSON<input type="file" accept=".json" onChange={async e=>{const file=e.target.files?.[0];if(!file)return;try{const data=JSON.parse(await file.text()) as Record<string,unknown>;setBindForm(f=>({...f,media_type:typeof data.mediaType==='string'?data.mediaType:f.media_type,number:typeof data.number==='string'?data.number:f.number,studio:typeof data.studio==='string'?data.studio:f.studio,director:typeof data.director==='string'?data.director:f.director,year:typeof data.year==='number'?String(data.year):f.year,overview:typeof data.overview==='string'?data.overview:f.overview}));}catch{setActionError('C6 JSON 解析失败');}}}/></label>
   <Button className="primary" onClick={async()=>{const id=bindTarget.nativeData?.mediaId;if(!id)return;const ok=await runMutation(()=>bindLiveCatalog(id,{expected_source_identity:bindTarget.nativeData?.sourceIdentity??null,media_type:bindForm.media_type,metadata_status:'matched',number:bindForm.number.trim(),normalized_number:bindForm.number.trim().toUpperCase(),studio:bindForm.studio.trim(),director:bindForm.director.trim(),year:Number(bindForm.year)||0,overview:bindForm.overview.trim(),manual_edits:{...(bindForm.studio.trim()?{studio:bindForm.studio.trim()}:{}),...(bindForm.overview.trim()?{overview:bindForm.overview.trim()}:{})}}));if(ok){setBindTarget(null);setRevision(v=>v+1);}}}>确认绑定（核对文件身份）</Button>
  </div>
 </Modal>}
 {fileTarget&&<Modal title={`整理文件 · ${fileTarget.filename}`} onClose={()=>setFileTarget(null)}>
  {!fileInfo?<Notice>正在检查目录权限与文件占用…</Notice>:<div className="filter-panel">
   {fileInfo.reason&&<Notice>{fileInfo.reason}</Notice>}
   <div className="actions"><input aria-label="新文件名（不含扩展名）" value={renameStem} onChange={e=>setRenameStem(e.target.value)} disabled={!fileInfo.rename}/><Button disabled={!fileInfo.rename||!renameStem.trim()} onClick={async()=>{const id=fileTarget.nativeData?.mediaId;if(!id)return;const ok=await runMutation(()=>fileOpLive({action:'rename',id,stem:renameStem.trim()}));if(ok){setFileTarget(null);setRevision(v=>v+1);}}}>重命名文件</Button></div>
   <div className="actions">{!recyclePreviewToken?<Button disabled={!fileInfo.recycle} onClick={async()=>{const id=fileTarget.nativeData?.mediaId;if(!id)return;const preview=await runMutation(()=>fileOpLive({action:'preview',ids:[id]}));if(preview&&typeof preview.token==='string')setRecyclePreviewToken(preview.token);}}>预检移入系统回收站</Button>:<Button className="primary" onClick={async()=>{const id=fileTarget.nativeData?.mediaId;if(!id)return;const ok=await runMutation(()=>fileOpLive({action:'recycle',id,previewToken:recyclePreviewToken}));if(ok){setFileTarget(null);setDetailId(null);setRevision(v=>v+1);}}}>确认移入系统回收站</Button>}</div>
  </div>}
 </Modal>}
 </div>;
}
