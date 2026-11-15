import {useEffect,useRef,useState} from 'react';
import {Aperture,LibraryBig,Film,Tv,Clapperboard,Heart,CirclePlay,History,Search,ArrowLeft,ArrowUpNarrowWide,ArrowDownWideNarrow,SlidersHorizontal,Folder,ChevronLeft,ChevronRight,X,Sun,Moon,PanelLeftClose,PanelLeftOpen,RefreshCw,Files} from 'lucide-react';
import {Badge,Button,Empty,MediaCard,Notice} from '../components/ui';
import {Detail} from './Detail';
import {Snapshots} from './Snapshots';
import {usePreference} from '../hooks/usePreference';
import {adaptLiveMedia,liveEpisodes,liveFolders,livePage,liveRoots,liveSeries,liveSort,liveSorts,readLive} from '../services/LiveCatalog';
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
function LiveCard({media,onOpen}:{media:Media;onOpen:()=>void}){
 const artwork=useArtwork(media);
 return <MediaCard media={artwork} privacy={false} readOnly onOpen={onOpen} onPlay={()=>{}} onFavorite={()=>{}} onPlaylist={()=>{}}/>;
}
function LiveDetail({media,back}:{media:Media;back:()=>void}){
 const artwork=useArtwork(media);
 return <Detail media={artwork} privacy={false} readOnly actions={{open:()=>{},play:()=>{},favorite:()=>{},playlist:()=>{}}} back={back} onActor={()=>{}} onBrowse={()=>{}} onScrape={()=>{}} onEdit={()=>{}} onEpisode={()=>{}}/>;
}
const categories=[['all','全部媒体',LibraryBig],['movie','电影',Film],['series','电视剧',Tv],['favorites','我的收藏',Heart],['continue','继续观看',CirclePlay],['history','最近播放',History],['snapshots','只读快照',Files]] as const;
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
 const search=useRef<HTMLInputElement>(null),cancelRead=useRef<AbortController|null>(null);
 useEffect(()=>{document.documentElement.dataset.theme=theme;},[theme]);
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
 },[ready,category,view,group,season,episodePage,revision]);
 useEffect(()=>{
  setDirectory(null);setFolderError('');if(!ready||!folders||!view.root||group||category==='series')return;
  const controller=new AbortController(),params=new URLSearchParams({folder:view.folder,page:String(folderPage),page_size:'48'});
  void readLive(`/api/roots/${view.root}/folders?${params}`,controller.signal).then(value=>setDirectory(liveFolders(value))).catch(error=>{if(!controller.signal.aborted)setFolderError(errorMessage(error));});
  return()=>controller.abort();
 },[ready,folders,view.root,view.folder,folderPage,group,category,revision]);
 useEffect(()=>{
  setDetail(null);setDetailError('');if(detailId===null||!ready)return;
  const controller=new AbortController();
  void readLive(`/api/media/${detailId}`,controller.signal).then(value=>{const parsed=adaptLiveMedia(value);if(parsed.nativeData?.mediaId!==detailId)throw new Error('作品身份不匹配');setDetail(parsed);}).catch(error=>{if(!controller.signal.aborted)setDetailError(errorMessage(error));});
  return()=>controller.abort();
 },[detailId,ready,revision]);
 const navigate=(next:string)=>{setCategory(next);setGroup(null);setDetailId(null);setSeason('');setEpisodePage(1);setFolders(false);window.scrollTo(0,0);};
 const open=(media:Media)=>{setDetailId(media.nativeData!.mediaId);window.scrollTo(0,0);};
 const grouped=category==='series',isDetail=detailId!==null;
 const title=isDetail?'作品详情':group?.title??categories.find(([id])=>id===category)?.[1]??'媒体库';
 const conditions=[['q','搜索',view.q],['kind','类型',({movie:'电影',episode:'单集',video:'其他视频'} as Record<string,string>)[view.kind]],['resolution','分辨率',view.resolution],['watch','观看状态',view.watch==='all'?'':view.watch==='watched'?'已看':'未看'],['format','格式',view.format],['duration','时长',({short:'30 分钟以内',medium:'30–90 分钟',long:'90 分钟以上'} as Record<string,string>)[view.duration]],['root','目录',roots.find(root=>String(root.id)===view.root)?.path],['folder','子目录',view.folder],['recursive','目录范围',view.recursive?'':'仅当前目录']] as const;
 const selected=conditions.filter(([, ,value])=>value);
 return <div className={`app live-workspace ${collapsed?'nav-collapsed':''} ${isDetail?'immersive-shell':''}`}><aside className="sidebar"><button className="brand" onClick={()=>navigate('all')} aria-label="AVHub 媒体库"><div className="brand-icon"><Aperture size={26}/></div><span>AV<span className="brand-light">HUB</span></span></button><nav aria-label="主导航">{categories.map(([id,label,Icon])=><button key={id} title={label} aria-label={label} aria-current={category===id?'page':undefined} className={category===id?'active':''} onClick={()=>navigate(id)}><Icon size={18}/><span>{label}</span></button>)}<button disabled title="正式索引尚无 JAV 分类；专用界面可在独立预览中查看" aria-label="JAV 影像库尚未接入"><Clapperboard size={18}/><span>JAV 影像库</span></button></nav><div className="sidebar-bottom"><Button aria-label="收起或展开导航" aria-expanded={!collapsed} onClick={()=>setCollapsed(!collapsed)}>{collapsed?<PanelLeftOpen size={18}/>:<PanelLeftClose size={18}/>}<span>{collapsed?'展开侧栏':'收起侧栏'}</span></Button></div></aside>
 <div className="workspace"><header className="topbar"><div className="actions">{(isDetail||group)&&<Button aria-label="返回浏览" onClick={()=>{if(isDetail)setDetailId(null);else{setGroup(null);setSeason('');setEpisodePage(1);}}}><ArrowLeft size={19}/></Button>}<span className="workspace-title">{title}</span></div><div className="top-actions">{!isDetail&&!group&&category!=='snapshots'&&<label className="search header-search"><Search size={18}/><input ref={search} aria-label="媒体搜索" placeholder="搜索当前媒体库" value={view.q} onChange={event=>update({q:event.target.value})}/><kbd>Ctrl K</kbd></label>}<Button aria-label="刷新媒体库" onClick={()=>setRevision(value=>value+1)}><RefreshCw size={17}/></Button><Button aria-label="切换主题" onClick={()=>setTheme(theme==='dark'?'light':'dark')}>{theme==='dark'?<Sun size={17}/>:<Moon size={17}/>}</Button><Badge>只读媒体库</Badge></div></header>
 <main className={`content ${isDetail?'page-detail':'page-all'}`}>
 {serviceError?<Notice tone="error">{serviceError}<Button onClick={()=>setRevision(value=>value+1)}>重试连接</Button></Notice>:!ready?<Notice>正在校验本地服务与读取目录…</Notice>:category==='snapshots'?<Snapshots privacy={false}/>:isDetail?detailError?<Notice tone="error">{detailError}<Button onClick={()=>setRevision(value=>value+1)}>重试</Button></Notice>:detail?<LiveDetail key={detail.id} media={detail} back={()=>setDetailId(null)}/>:<Notice>正在读取作品详情…</Notice>:<section className="library-workspace">
 <div className="collection-actions live-controls"><div className="live-primary-filters"><select aria-label="媒体类型" disabled={grouped} value={view.kind} onChange={event=>update({kind:event.target.value})}><option value="">全部类型</option><option value="movie">电影</option><option value="episode">单集</option><option value="video">其他视频</option></select><select aria-label="分辨率筛选" disabled={grouped} value={view.resolution} onChange={event=>update({resolution:event.target.value})}><option value="">全部分辨率</option>{['8K','4K','QHD','FHD','HD','SD'].map(value=><option key={value}>{value}</option>)}</select><select aria-label="根目录" value={view.root} onChange={event=>{update({root:event.target.value,folder:'',recursive:true});setFolderPage(1);}}><option value="">全部目录</option>{roots.map(root=><option key={root.id} value={root.id}>{root.path} · {root.available===null?'状态未知':root.available?'可访问':'不可访问'}</option>)}</select></div><div className="library-toolbar"><Button aria-label="筛选" disabled={grouped} aria-expanded={filters&&!grouped} onClick={()=>setFilters(!filters)}><SlidersHorizontal size={17}/></Button><select aria-label="排序" disabled={grouped} value={grouped?'name':view.sort} onChange={event=>update({sort:event.target.value})}>{liveSorts.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select><Button disabled={grouped} aria-label={view.direction==='asc'?'切换为降序':'切换为升序'} onClick={()=>update({direction:view.direction==='asc'?'desc':'asc'})}>{view.direction==='asc'?<ArrowUpNarrowWide size={17}/>:<ArrowDownWideNarrow size={17}/>}</Button><Button disabled={grouped} aria-label="目录" aria-expanded={folders&&!grouped} onClick={()=>setFolders(!folders)}><Folder size={17}/></Button></div></div>
 {!grouped&&selected.length>0&&<div className="active-conditions" role="group" aria-label="已选条件">{selected.map(([key,label,value])=><Button key={key} aria-label={`移除${label}条件`} onClick={()=>{if(key==='root')update({root:'',folder:'',recursive:true});else update({[key]:key==='watch'?'all':key==='recursive'?true:''});}}>{label}：{value}<X size={12}/></Button>)}<Button onClick={()=>update({...initial,sort:view.sort,direction:view.direction})}>一键清除</Button></div>}
 {filters&&!grouped&&<div className="filter-panel"><label>观看状态<select aria-label="观看状态" value={view.watch} onChange={event=>update({watch:event.target.value})}><option value="all">全部状态</option><option value="watched">已看</option><option value="unwatched">未看</option></select></label><label>文件格式<select aria-label="文件格式" value={view.format} onChange={event=>update({format:event.target.value})}><option value="">全部格式</option>{['mkv','mp4','avi','mov','webm','m4v','wmv','flv','ts','m2ts','mts'].map(value=><option key={value}>{value}</option>)}</select></label><label>时长<select aria-label="时长筛选" value={view.duration} onChange={event=>update({duration:event.target.value})}><option value="">全部时长</option><option value="short">30 分钟以内</option><option value="medium">30–90 分钟</option><option value="long">90 分钟以上</option></select></label></div>}
 {folders&&!grouped&&<div className="live-directory">{!view.root?<Notice>先选择根目录以浏览子目录。</Notice>:<><div className="actions"><Button disabled={!view.folder} onClick={()=>{update({folder:view.folder.split('/').slice(0,-1).join('/')});setFolderPage(1);}}>上级目录</Button><span>{view.folder||'根目录'}</span><label><input type="checkbox" checked={view.recursive} onChange={event=>update({recursive:event.target.checked})}/>包含子目录</label></div>{folderError?<Notice tone="error">{folderError}</Notice>:directory?<><div className="folder-strip">{directory.items.map(folder=><Button key={folder.folder} onClick={()=>{update({folder:folder.folder});setFolderPage(1);}}><Folder size={16}/>{folder.name}<small>{folder.count}</small></Button>)}{!directory.items.length&&<span>没有子目录</span>}</div><div className="actions"><Button aria-label="上一页目录" disabled={directory.page<=1} onClick={()=>setFolderPage(value=>value-1)}><ChevronLeft size={16}/></Button><span>目录 {directory.page} / {directory.pages}</span><Button aria-label="下一页目录" disabled={directory.page>=directory.pages} onClick={()=>setFolderPage(value=>value+1)}><ChevronRight size={16}/></Button></div></>:<Notice>正在读取目录…</Notice>}</>}</div>}
 {group&&<div className="actions"><label>季<select aria-label="季选择" value={season} onChange={event=>{setSeason(event.target.value);setEpisodePage(1);}}><option value="">全部季</option>{seasons.map(item=><option key={item.season??'unknown'} value={item.season??'unknown'}>{item.season===null?'未标季':item.season===0?'特别篇':`第 ${item.season} 季`} · {item.count} 集</option>)}</select></label></div>}
 {loading?<Notice>正在读取媒体库…<Button onClick={()=>{cancelRead.current?.abort();setLoading(false);setError('读取已取消，点击重试继续。');}}>取消读取</Button></Notice>:error?<Notice tone="error">{error}<Button onClick={()=>setRevision(value=>value+1)}>重试</Button></Notice>:<><div className="library-meta"><span>{result.total} {grouped&&!group?'部剧集':'个媒体文件'}</span><span>{grouped&&!group?'按剧名排列':'服务端分页 · 每页 48 项'}</span></div>{result.groups.length?<div className="live-series-grid">{result.groups.map(item=><button className="panel" key={item.id} onClick={()=>{setGroup({id:item.id,title:item.title});setEpisodePage(1);setSeason('');}}><Tv size={28}/><h3>{item.title}</h3><p>{item.count} 集 · {item.availableCount} 集索引可用</p></button>)}</div>:result.items.length?<div className="media-grid" style={{'--card-size':'185px'} as React.CSSProperties}>{result.items.map(media=><LiveCard key={media.id} media={media} onOpen={()=>open(media)}/>)}</div>:<Empty title={view.q||selected.length?'没有符合条件的媒体':'媒体库中暂无作品'}>调整条件或在原 AVHub 中管理目录后刷新。</Empty>}<div className="pagination"><Button aria-label="上一页" disabled={result.page<=1} onClick={()=>group?setEpisodePage(result.page-1):update({page:result.page-1})}><ChevronLeft size={16}/></Button><span>{result.page} / {result.pages}</span><Button aria-label="下一页" disabled={result.page>=result.pages} onClick={()=>group?setEpisodePage(result.page+1):update({page:result.page+1})}><ChevronRight size={16}/></Button></div></>}
 </section>}
 </main></div></div>;
}
