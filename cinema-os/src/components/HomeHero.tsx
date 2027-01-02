import {useEffect,useRef,useState} from 'react';
import {useFeatureTransition} from '../hooks/useFeatureTransition';
import {useLiveArtwork} from '../hooks/useLiveArtwork';
import type {HomeRotation} from '../hooks/useHomeRotation';
import {ArrowUpRight,ChevronLeft,ChevronRight,FolderPlus,Play,Pause,Heart} from 'lucide-react';
import {Button} from './ui';
import {isMediaPrivate,type PrivacyScope} from '../services/privacy';
import {mediaLabels,type Media} from '../types/catalog';
import type {MediaActions} from '../pages/Library';

const homePortraitCache=new Map<string,boolean>();
const artCacheKey=(src:string)=>src.length>256?`${src.length}:${src.slice(0,96)}:${src.slice(-64)}`:src;

function FeatureThumb({media,privateImage=false}:{media:Media;privateImage?:boolean}){
 const resolved=useLiveArtwork(media);
 const src=resolved.poster||resolved.backdrop;
 return src?<img src={src} alt="" decoding="async" className={privateImage?'private-image':undefined}/>:null;
}

export function HomeHero({media,features,onSelect,actions,onLibrary,onAddFolder,hasRoots,pinned,rotation,onRotationEnabled,suspended,reduced,landscape=false,privacy=false,privacyScope='all'}:{media:Media|undefined;features:Media[];onSelect:(id:string)=>void;actions:MediaActions;onLibrary:()=>void;onAddFolder?:()=>void;hasRoots?:boolean;pinned:boolean;rotation:HomeRotation;onRotationEnabled:(enabled:boolean)=>void;suspended:boolean;reduced:boolean;landscape?:boolean;privacy?:boolean;privacyScope?:PrivacyScope}){
 const [requestedId,setRequestedId]=useState<string>();
 const requested=features.find(item=>item.id===requestedId)||media;
 useEffect(()=>setRequestedId(undefined),[media?.id,pinned]);
 const loadedRequested=useLiveArtwork(requested,true);
 const {shown,outgoing,phase,fade,outgoingRef,copyRef,retry}=useFeatureTransition(loadedRequested,rotation,reduced,onSelect);
 const select=(id:string)=>{if(id===requestedId&&phase==='error')retry();else setRequestedId(id);};
 const currentArtKey=shown?.backdrop?artCacheKey(shown.backdrop):'';
 const heroRef=useRef<HTMLElement>(null),lastHeroIdRef=useRef(shown?.id??''),[hovered,setHovered]=useState(false),[focused,setFocused]=useState(false),[visible,setVisible]=useState(true),[active,setActive]=useState(()=>!document.hidden&&document.hasFocus()),[portraitState,setPortraitState]=useState<{key:string;portrait:boolean}>(()=>({key:currentArtKey,portrait:currentArtKey?(homePortraitCache.get(currentArtKey)??false):false}));
 const portraitArt=Boolean(currentArtKey&&(portraitState.key===currentArtKey?portraitState.portrait:homePortraitCache.get(currentArtKey)===true));
 useEffect(()=>{
  const sameMedia=lastHeroIdRef.current===(shown?.id??'');
  lastHeroIdRef.current=shown?.id??'';
  const src=shown?.backdrop;
  if(!src||!currentArtKey){setPortraitState({key:'',portrait:false});return;}
  const cached=homePortraitCache.get(currentArtKey);
  if(cached!==undefined){setPortraitState({key:currentArtKey,portrait:cached});return;}
  if(!sameMedia)setPortraitState({key:currentArtKey,portrait:false});
  else setPortraitState(prev=>({key:currentArtKey,portrait:prev.portrait}));
  let cancelled=false;
  const img=new Image();
  img.onload=()=>{
   const isPortrait=img.naturalHeight>img.naturalWidth*1.05;
   if(homePortraitCache.size>=160){const oldest=homePortraitCache.keys().next().value;if(oldest!==undefined)homePortraitCache.delete(oldest);}
   homePortraitCache.set(currentArtKey,isPortrait);
   if(!cancelled)setPortraitState({key:currentArtKey,portrait:isPortrait});
  };
  img.onerror=()=>{if(!cancelled&&!sameMedia)setPortraitState({key:currentArtKey,portrait:false});};
  img.src=src;
  return ()=>{cancelled=true;};
 },[currentArtKey,shown?.backdrop,shown?.id]);
 const nextId=features.length>1?features[(features.findIndex(item=>item.id===shown?.id)+1)%features.length].id:undefined;
 useEffect(()=>{const update=()=>setActive(!document.hidden&&document.hasFocus());window.addEventListener('focus',update);window.addEventListener('blur',update);document.addEventListener('visibilitychange',update);return()=>{window.removeEventListener('focus',update);window.removeEventListener('blur',update);document.removeEventListener('visibilitychange',update);};},[]);
 useEffect(()=>{const observer=new IntersectionObserver(([entry])=>setVisible(entry.isIntersecting),{threshold:0});if(heroRef.current)observer.observe(heroRef.current);return()=>observer.disconnect();},[]);
 const rotationState=phase!=='idle'?phase:!rotation.enabled?'disabled':pinned?'pinned':suspended?'dialog':!active?'background':!visible?'offscreen':rotation.pauseOnHover&&hovered?'hover':rotation.pauseOnFocus&&focused?'focus':!nextId?'single':'running';
 useEffect(()=>{
  if(rotationState!=='running'||!nextId)return;
  const timer=setTimeout(()=>setRequestedId(nextId),rotation.seconds*1000);
  return()=>clearTimeout(timer);
 },[rotationState,rotation.seconds,nextId,shown?.id]);
 if(!shown)return <section ref={heroRef} className="hero hero-empty"><h1>{hasRoots===false?'你的私人影院，从添加目录开始。':'你的下一场放映，从这里开始。'}</h1><p>{hasRoots===false?'选择本地视频目录，AVHub 将以只读方式建立索引与封面预览，原文件始终保持原样。':'暂无可用的精选影片。可以先浏览媒体库，补充横幅图片。'}</p><div className="actions">{hasRoots===false&&onAddFolder&&<Button className="primary" onClick={onAddFolder}><FolderPlus size={16}/>添加本地媒体目录</Button>}<Button className={hasRoots===false&&onAddFolder?'':'primary'} onClick={onLibrary}>浏览媒体库<ArrowUpRight size={16}/></Button></div></section>;
 const index=features.findIndex(item=>item.id===shown.id);
 const hidden=isMediaPrivate(privacy,shown.mediaType,shown.dataOrigin==='live'?privacyScope:'jav');
 const heroRes=(()=>{const p=shown.technical.resolution.split('×').map(s=>Number(s.trim()));const s=p.length===2&&p.every(Number.isFinite)?Math.min(p[0],p[1]):0;return s>=4320?'8K':s>=2160?'4K':s>=1440?'2K':s>=1080?'1080P':s>=720?'720P':s>0?'SD':'';})();
 const heroContainer=shown.technical.container&&shown.technical.container!=='未提供'?shown.technical.container.toUpperCase():'';
 const heroFolderName=shown.folder?shown.folder.split(/[\\/]/).filter(Boolean).pop()||'':'';
 const hasRichMeta=Boolean(shown.year||shown.genres.length);
 return <section ref={heroRef} onMouseEnter={()=>setHovered(true)} onMouseLeave={()=>setHovered(false)} onFocusCapture={()=>setFocused(true)} onBlurCapture={event=>{if(!event.currentTarget.contains(event.relatedTarget))setFocused(false);}} onKeyDown={event=>{if(features.length>1&&(event.key==='ArrowLeft'||event.key==='ArrowRight')){const t=event.target as HTMLElement|null;if(t&&(t.tagName==='INPUT'||t.tagName==='TEXTAREA'))return;event.preventDefault();select(features[(index+(event.key==='ArrowRight'?1:-1)+features.length)%features.length].id);}}} className={`hero feature-hero ${portraitArt&&!hidden?'is-portrait-art':''} ${hidden?'is-private-hero':''}`} data-orientation={landscape?'landscape':'portrait'} data-transition-state={phase} data-transition-effect={fade?'fade':'none'} data-rotation-state={rotationState} data-feature-id={shown.id} aria-label="首页精选" style={!hidden&&shown.backdrop?{backgroundImage:`url("${shown.backdrop}")`}:undefined}>
  {portraitArt&&!hidden&&shown.backdrop&&<img className="hero-portrait-fg" src={shown.backdrop} alt="" aria-hidden="true" decoding="async"/>}
  {!hidden&&outgoing&&<div ref={outgoingRef} className="feature-backdrop-outgoing" aria-hidden="true" style={{backgroundImage:`url("${outgoing}")`}}/>}<div ref={copyRef} className="hero-copy"><p className="hero-original">{hidden?'隐私保护已开启':shown.originalTitle&&shown.originalTitle!==shown.title?shown.originalTitle:mediaLabels[shown.mediaType]}</p><h1 title={hidden?'隐私作品':shown.title}>{hidden?'隐私作品':shown.title}</h1><div className="hero-meta">{heroRes&&<span className="hero-res-pill">{heroRes}</span>}{shown.year>0&&<span>{shown.year}</span>}{shown.duration>0&&<span>{shown.duration} 分钟</span>}{!hidden&&shown.genres.length>0&&<span>{shown.genres.slice(0,2).join(' · ')}</span>}{!hasRichMeta&&heroContainer&&<span>{heroContainer}</span>}{!hidden&&!hasRichMeta&&heroFolderName&&<span>{heroFolderName}</span>}{shown.rating!==null&&<span>{shown.rating.toFixed(1)} · {shown.dataOrigin==='live'?'我的评分':'合成评分'}</span>}</div>{!hidden&&shown.overview.trim()&&<p className="hero-description">{shown.overview}</p>}<div className="actions"><Button className="primary" onClick={()=>actions.play(shown)}><Play size={18} fill="currentColor"/>{shown.dataOrigin==='live'?(shown.progress>0&&!shown.watched?'继续播放':'播放'):'模拟播放'}</Button><Button className="hero-detail" onClick={()=>actions.open(shown)}>探索作品<ArrowUpRight size={16}/></Button><Button className="hero-fav-btn" aria-label={shown.favorite?'取消收藏精选':'收藏精选'} aria-pressed={shown.favorite} title={shown.favorite?'取消收藏':'收藏'} onClick={()=>actions.favorite(shown)}><Heart size={16} fill={shown.favorite?'currentColor':'none'}/></Button></div></div>
  <div className="feature-footer">{phase==='error'&&<span className="feature-artwork-error" role="status">横幅暂不可用，保留当前影片。<Button onClick={retry}>重试横幅</Button></span>}<span className="feature-caption">{pinned?'我的精选':'今日精选'}<span>{String(index+1).padStart(2,'0')} / {String(features.length).padStart(2,'0')}</span></span>{features.length>1&&<div className="feature-navigation" role="group" aria-label="切换精选影片"><Button aria-label={rotation.enabled?'暂停精选轮播':'恢复精选轮播'} aria-pressed={!rotation.enabled} onClick={()=>onRotationEnabled(!rotation.enabled)}>{rotation.enabled?<Pause size={16}/>:<Play size={16}/>}</Button><Button aria-label="上一部精选" onClick={()=>select(features[(index-1+features.length)%features.length].id)}><ChevronLeft size={18}/></Button><div className="feature-thumbnails">{features.map(item=><Button key={item.id} className="feature-thumbnail" aria-label={isMediaPrivate(privacy,item.mediaType,item.dataOrigin==='live'?privacyScope:'jav')?'隐私精选':`精选：${item.title}`} aria-pressed={item.id===shown.id} onClick={()=>select(item.id)}><FeatureThumb media={item} privateImage={isMediaPrivate(privacy,item.mediaType,item.dataOrigin==='live'?privacyScope:'jav')}/></Button>)}</div><Button aria-label="下一部精选" onClick={()=>select(features[(index+1)%features.length].id)}><ChevronRight size={18}/></Button></div>}</div>
 </section>;
}
