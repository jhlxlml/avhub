import {useEffect,useState,type Dispatch,type SetStateAction} from 'react';
import {Palette,PlayCircle,Subtitles,HardDrive,Keyboard,Info,Check,Copy,FolderOpen,RefreshCw,Download,Upload,ExternalLink,Search,X,ChevronRight} from 'lucide-react';
import {homeRotationDefaults,type HomeRotation} from '../hooks/useHomeRotation';
import {usePreference} from '../hooks/usePreference';
import type {PlaybackPreferences} from '../hooks/usePlaybackPreferences';
import {chooseLiveFolder,cleanupLiveStorage,exportLiveNfo,getLiveDataLocation,getLiveDiagnostics,getLiveFailedThumbnails,getLivePreferences,getLiveScreenshotSettings,getLiveStorage,getLiveThumbnailStatus,importLiveExternalHistory,pullLiveWebDav,pushLiveWebDav,retryLiveThumbnail,runLiveAppCommand,runLiveCompanion,saveLivePreferences,saveLiveScreenshotSettings,sendLiveWebhook,testLiveWebDav,toggleLiveThumbnails,type LiveCompanionStatus} from '../services/LiveCatalog';
import {generateQrMatrix,qrMatrixToSvgPath} from '../lib/qrcode';
import {PreviewDesktopTools} from './PreviewDesktopTools';
import {Badge,Button,Notice,SectionTitle} from '../components/ui';
import {THEMES} from '../theme';

const liveTabs=[
 {id:'外观与首页',icon:Palette},
 {id:'播放',icon:PlayCircle},
 {id:'字幕',icon:Subtitles},
 {id:'存储与备份',icon:HardDrive},
 {id:'快捷键',icon:Keyboard},
 {id:'关于',icon:Info},
] as const;

type LiveTabId=(typeof liveTabs)[number]['id'];

const liveSearchIndex:readonly {tab:LiveTabId;title:string;desc:string;keywords:string}[]=[
 {tab:'外观与首页',title:'界面主题',desc:'8 款深色影院与浅色美术馆主题',keywords:'主题 皮肤 暗黑 亮色 深色 浅色 外观 配色 石墨 温暖 纸色 午夜 星海 胶片 琥珀 霓虹 极光 绯红 樱雾 晨光 晴空 蔚蓝'},
 {tab:'外观与首页',title:'减少动画',desc:'同步尊重系统 prefers-reduced-motion',keywords:'动画 动效 过渡 性能 减少'},
 {tab:'外观与首页',title:'卡片悬停多帧预览',desc:'鼠标悬停媒体卡片时自动轮播关键帧预览（基于自有缓存）',keywords:'悬停 预览 多帧 缩略图 卡片 轮播 缓存'},
 {tab:'外观与首页',title:'JAV 隐私展示',desc:'即时隐藏标题番号并模糊封面',keywords:'隐私 模糊 封面 番号 隐藏'},
 {tab:'外观与首页',title:'启动时自动增量扫描',desc:'打开应用时静默扫描已绑定目录，自动入库新增与变更文件',keywords:'启动 自动 扫描 刷新 增量 目录 同步'},
 {tab:'外观与首页',title:'首页精选轮播',desc:'自动切换、切换间隔、淡入叠化与悬停暂停',keywords:'首页 轮播 精选 切换 间隔 淡入 过渡 悬停 聚焦 固定'},
 {tab:'播放',title:'自动播放下一个视频',desc:'播完自动切至同目录或同剧集下一项',keywords:'连播 自动 下一集 下一部 队列 播放'},
 {tab:'播放',title:'连播切换范围',desc:'同目录 / 同剧集',keywords:'连播 范围 目录 剧集 队列 播放'},
 {tab:'播放',title:'继续上次进度',desc:'打开视频时自动接续上次播放位置',keywords:'进度 续播 记忆 播放'},
 {tab:'播放',title:'跳播模式',desc:'快速 / 智能 / 精确帧定位策略',keywords:'跳播 快进 拖动 mpv 关键帧 精确 智能 快速'},
 {tab:'播放',title:'鼠标侧键跳播步长',desc:'1–120 秒',keywords:'鼠标 侧键 步长 快进 快退 秒'},
 {tab:'播放',title:'原分辨率截图目录（C 键）',desc:'设置独立播放窗口截图保存路径',keywords:'截图 目录 路径 保存 原分辨率 c键'},
 {tab:'播放',title:'画质策略',desc:'原始文件无损直出，禁止静默有损转码',keywords:'画质 无损 原画 转码'},
 {tab:'播放',title:'默认首选音轨语言',desc:'自动匹配日语/中文/英语多音轨，不覆盖单部手动选择',keywords:'音轨 语言 日语 中文 英语 首选 音频 多音轨'},
 {tab:'播放',title:'局域网伴侣与手机无线遥控',desc:'开启后可在同一 Wi-Fi 下用手机/平板浏览片库推播或无线遥控电脑 MPV（默认关闭）',keywords:'局域网 伴侣 手机 平板 遥控 投屏 推播 配对码 lan remote'},
 {tab:'字幕',title:'字幕字号',desc:'22px–38px，下次启动独立播放窗口生效',keywords:'字幕 字号 大小 字体 预览'},
 {tab:'字幕',title:'字幕颜色',desc:'纯净白 / 暖黄色 / 浅蓝色',keywords:'字幕 颜色 白色 黄色 蓝色'},
 {tab:'字幕',title:'字幕背景不透明度',desc:'0% 无底色，最高 85%',keywords:'字幕 背景 透明 不透明度 底色 对比度'},
 {tab:'字幕',title:'默认首选字幕语言',desc:'自动识别外挂与内嵌字幕语言，详情页支持一键套用',keywords:'字幕 语言 中文 简中 双语 日语 英语 首选 自动'},
 {tab:'存储与备份',title:'应用存储分布与缓存清理',desc:'查看数据库、缩略图、封面与无损缓存占用',keywords:'存储 空间 缓存 清理 数据库 缩略图 封面 占用'},
 {tab:'存储与备份',title:'应用数据目录',desc:'打开本地数据目录位置',keywords:'数据 目录 路径 文件夹 存储'},
 {tab:'存储与备份',title:'封面抽帧队列',desc:'暂停/恢复后台抽帧任务与失败重试',keywords:'抽帧 缩略图 封面 队列 失败 重试 暂停'},
 {tab:'存储与备份',title:'数据备份与恢复',desc:'导出数据库 (.db) / 完整包 (.zip) 或从备份恢复',keywords:'备份 导出 恢复 导入 数据库 zip db'},
 {tab:'存储与备份',title:'标准 .nfo 批量导出',desc:'导出 Kodi / Jellyfin / Emby 兼容的标准 XML .nfo 元数据包（不改动原媒体目录）',keywords:'nfo xml kodi jellyfin emby 导出 元数据 批量'},
 {tab:'快捷键',title:'播放窗口快捷键',desc:'播放/暂停、快进快退、音量、旋转画面、缩放与截图',keywords:'快捷键 键盘 mpv 旋转 缩放 音量 静音 截图 全屏 字幕 关闭'},
 {tab:'快捷键',title:'媒体库与全局导航快捷键',desc:'Ctrl+K 全局搜索、Ctrl+B 侧栏、Alt+← 返回、Esc 关闭',keywords:'快捷键 搜索 指令 侧栏 返回 退出 导航'},
 {tab:'关于',title:'检查更新与项目主页',desc:'Cinema OS 2.0 版本信息与更新检查',keywords:'关于 版本 更新 主页 cinema os'},
 {tab:'关于',title:'运行环境诊断',desc:'API 协议、构建指纹、Python、FFmpeg/FFprobe 与缓存状态',keywords:'诊断 环境 ffmpeg ffprobe python 构建 版本 日志 关于'},
];

const previewGroups=['通用','外观','首页','媒体库','播放','字幕','JAV 刮削','通用影视刮削','代理与网络','图片处理','存储与缓存','隐私','快捷键','性能','任务与日志','数据备份','关于'];
const formatBytes=(bytes:unknown)=>typeof bytes==='number'&&Number.isFinite(bytes)?(bytes>=1024*1024*1024?`${(bytes/1024/1024/1024).toFixed(2)} GB`:`${(bytes/1024/1024).toFixed(1)} MB`):'0 MB';

const mpvShortcuts:[string,string[]][]=[
 ['播放 / 暂停',['Space','K','右键']],
 ['快退 / 快进 5 秒',['←','→']],
 ['快退 / 快进 10 秒',['J','L']],
 ['音量调节 / 静音',['↑','↓','滚轮','M']],
 ['旋转画面',['R','Shift + R']],
 ['缩放与还原',['Ctrl + 滚轮','+','-','0']],
 ['缩放后平移画面',['左键拖动']],
 ['上一条 / 下一条',['PageUp','PageDown']],
 ['原分辨率截图',['C']],
 ['保存书签 / 高光区间 / 跳转',['B','Alt + B','Shift + B','Ctrl + B']],
 ['切换内嵌章节 / 章节书签清单 / 回片头',['Alt + ←','Alt + →','Shift + M','Home']],
 ['A-B 片段循环 / 原画参数',['Shift + L','I']],
 ['对比度 / 亮度 / 饱和度 / 全还原',['1·2','3·4','5·6','Ctrl + 0']],
 ['切换音轨 / 字幕轨 / 字幕位置',['A','Shift + V','Shift + ↑↓']],
 ['倍速调节 / 复位',['[',']','Backspace']],
 ['置顶 / 全屏 / 字幕 / 关闭',['T','F','V','Q']],
];

const browseShortcuts:[string,string[]][]=[
 ['全局搜索与指令',['Ctrl + K','/']],
 ['收起 / 展开侧栏',['Ctrl + B']],
 ['返回上一页',['Alt + ←']],
 ['灯箱切图 / 缩放',['←','→','双击 / 滚轮']],
 ['快捷键速查',['?']],
 ['关闭弹窗 / 退出',['Esc']],
];

function KeyCombo({keys}:{keys:readonly string[]}){
 return <div className="kbd-combo">{keys.map((k,i)=><span key={k} className="kbd-part">{i>0&&<span className="kbd-sep">/</span>}<kbd>{k}</kbd></span>)}</div>;
}

export function Settings({liveMode=false,defaultStartPage='home',setDefaultStartPage,onExportBackup,onRestoreBackup,onCheckUpdates,availableUpdateVersion='',onOpenAvailableUpdate,autoScanOnStart=false,setAutoScanOnStart,autoCheckUpdates=false,setAutoCheckUpdates,playback,homePinned,onHomeUnpin,homeExcludeJav=false,setHomeExcludeJav,homeRotation,setHomeRotation,theme,setTheme,privacy,setPrivacy,reduced,setReduced,count,setCount,notify}:{liveMode?:boolean;defaultStartPage?:'home'|'last'|'all'|'jav'|'history';setDefaultStartPage?:(p:'home'|'last'|'all'|'jav'|'history')=>void;onExportBackup?:(full:boolean)=>void;onRestoreBackup?:()=>void;onCheckUpdates?:()=>void;availableUpdateVersion?:string;onOpenAvailableUpdate?:()=>void;autoScanOnStart?:boolean;setAutoScanOnStart?:(b:boolean)=>void;autoCheckUpdates?:boolean;setAutoCheckUpdates?:(b:boolean)=>void;playback:PlaybackPreferences;homePinned:string;onHomeUnpin:()=>void;homeExcludeJav?:boolean;setHomeExcludeJav?:(b:boolean)=>void;homeRotation:HomeRotation;setHomeRotation:Dispatch<SetStateAction<HomeRotation>>;theme:string;setTheme:(s:string)=>void;privacy:boolean;setPrivacy:(b:boolean)=>void;reduced:boolean;setReduced:(b:boolean)=>void;count:number;setCount:(n:number)=>void;notify:(s:string)=>void}){
 const liveIds=liveTabs.map(t=>t.id);
 const [group,setGroup]=useState<string>(liveMode?liveTabs[0].id:previewGroups[0]);
 const [groupFilter,setGroupFilter]=useState('');
 const [capacity,setCapacity]=useState(2048),[proxy,setProxy]=useState(''),[savedProxy,setSavedProxy]=useState(''),[quality,setQuality]=useState('original');
 const [autoPipOnMinimize,setAutoPipOnMinimize]=useState<boolean>(()=>{try{return localStorage.getItem('cinema-os-v2:auto-pip-on-minimize')!=='0';}catch{return true;}});
 const [liveBusy,setLiveBusy]=useState(false);
 const [dataLoc,setDataLoc]=useState<{current:string;default:string;next:string;locked:boolean}|null>(null);
 const [storageInfo,setStorageInfo]=useState<Record<string,unknown>|null>(null);
 const [thumbStatus,setThumbStatus]=useState<Record<string,unknown>|null>(null);
 const [failedThumbs,setFailedThumbs]=useState<{id:number;title:string;reason:string}[]>([]);
 const [diagnostics,setDiagnostics]=useState<Record<string,unknown>|null>(null);
 const [serverPrefs,setServerPrefs]=useState<{mouseSeekSeconds:number;mouseSideAction:'seek'|'playlist'|'chapter'|'bookmark'|'speed';mpvWheelAction:'volume'|'seek';mpvStartWindow:'normal'|'fullscreen'|'ontop';keyboardSeekSeconds:number;keyboardLongSeekSeconds:number;autoNext:boolean;queueScope:'directory'|'series';mpvSeekPolicy:'exact'|'fast'|'smart';mpvEnhancePreset:'none'|'night'|'vivid'|'shadow'|'warm';subtitleSize:22|26|30|34|38;subtitleColor:'#ffffff'|'#ffe38a'|'#9de7ff';subtitleBg:number;screenshotDir:string;screenshotEffective:string;loaded:boolean}>({mouseSeekSeconds:5,mouseSideAction:'seek',mpvWheelAction:'volume',mpvStartWindow:'normal',keyboardSeekSeconds:5,keyboardLongSeekSeconds:10,autoNext:true,queueScope:'directory',mpvSeekPolicy:'fast',mpvEnhancePreset:'none',subtitleSize:30,subtitleColor:'#ffffff',subtitleBg:0.65,screenshotDir:'',screenshotEffective:'',loaded:false});
 const [panelTick,setPanelTick]=useState(0);
 const [hoverPreview,setHoverPreview]=useState(()=>{try{return localStorage.getItem('cinema-os-hover-preview')!=='false';}catch{return true;}});
 const [preferredSubLang,setPreferredSubLang]=usePreference<'auto'|'zh'|'bilingual'|'ja'|'en'>('subtitle-preferred-lang','auto');
 const [preferredAudioLang,setPreferredAudioLang]=usePreference<'auto'|'ja'|'zh'|'en'>('audio-preferred-lang','auto');
 const [companion,setCompanion]=useState<LiveCompanionStatus>({running:false,port:null,pin:'',urls:[]});
 const [companionBusy,setCompanionBusy]=useState(false);
 const [companionUrlIdx,setCompanionUrlIdx]=useState(0);
 const [companionCopied,setCompanionCopied]=useState(false);
 const [davUrl,setDavUrl]=useState(()=>{try{return localStorage.getItem('cinema-os-v2:webdav-url')||'';}catch{return '';}});
 const [davUser,setDavUser]=useState(()=>{try{return localStorage.getItem('cinema-os-v2:webdav-user')||'';}catch{return '';}});
 const [davPass,setDavPass]=useState(()=>{try{return localStorage.getItem('cinema-os-v2:webdav-pass')||'';}catch{return '';}});
 const [davBusy,setDavBusy]=useState(false);
 const [davStatus,setDavStatus]=useState('');
 const [davAutoPull,setDavAutoPull]=useState(()=>{try{return localStorage.getItem('cinema-os-v2:webdav-auto-pull')==='1';}catch{return false;}});
 const [davAutoPush,setDavAutoPush]=useState(()=>{try{return localStorage.getItem('cinema-os-v2:webdav-auto-push')==='1';}catch{return false;}});
 const [whEnabled,setWhEnabled]=useState(()=>{try{return localStorage.getItem('cinema-os-v2:webhook-enabled')==='1';}catch{return false;}});
 const [whProvider,setWhProvider]=useState<'bark'|'feishu'|'wecom'|'generic'>(()=>{try{const v=localStorage.getItem('cinema-os-v2:webhook-provider');return v==='feishu'||v==='wecom'||v==='generic'?v:'bark';}catch{return 'bark';}});
 const [whUrl,setWhUrl]=useState(()=>{try{return localStorage.getItem('cinema-os-v2:webhook-url')||'';}catch{return '';}});
 const [whBusy,setWhBusy]=useState(false);
 const [extImpBusy,setExtImpBusy]=useState(false);

 useEffect(()=>{
  const valid=liveMode?(liveIds as readonly string[]):previewGroups;
  if(!valid.includes(group))setGroup(valid[0]);
 },[liveMode]);

 useEffect(()=>{
  if(!liveMode)return;
  const controller=new AbortController();
  if(group==='存储与备份'){
   void getLiveDataLocation().then(setDataLoc).catch(()=>{});
   void getLiveStorage(controller.signal).then(setStorageInfo).catch(()=>{});
   void getLiveThumbnailStatus(controller.signal).then(setThumbStatus).catch(()=>{});
   void getLiveFailedThumbnails(controller.signal).then(res=>{
    const list=Array.isArray(res.items)?res.items:[];
    setFailedThumbs(list.flatMap(item=>{
     if(!item||typeof item!=='object'||Array.isArray(item))return [];
     const r=item as Record<string,unknown>;
     const id=typeof r.media_id==='number'?r.media_id:typeof r.id==='number'?r.id:0;
     return id>0?[{id,title:typeof r.title==='string'&&r.title?r.title:`视频 #${id}`,reason:typeof r.last_error==='string'&&r.last_error?r.last_error:typeof r.reason==='string'?r.reason:'抽帧失败'}]:[];
    }));
   }).catch(()=>{});
  }else if(group==='关于'){
   void getLiveDiagnostics(controller.signal).then(setDiagnostics).catch(()=>{});
  }else if(group==='播放'||group==='字幕'){
   if(group==='播放')void runLiveCompanion('status').then(st=>{if(!controller.signal.aborted)setCompanion(st);}).catch(()=>{});
   void Promise.all([getLivePreferences(controller.signal),getLiveScreenshotSettings(controller.signal).catch(()=>null)]).then(([raw,shot])=>{
    const vals=raw.values&&typeof raw.values==='object'&&!Array.isArray(raw.values)?raw.values as Record<string,unknown>:{};
    const sec=typeof vals.mouseSeekSeconds==='number'&&Number.isFinite(vals.mouseSeekSeconds)?vals.mouseSeekSeconds:5;
    const sideAct=(vals.mouseSideAction==='playlist'||vals.mouseSideAction==='chapter'||vals.mouseSideAction==='bookmark'||vals.mouseSideAction==='speed')?vals.mouseSideAction:'seek';
    const keySec=typeof vals.keyboardSeekSeconds==='number'&&Number.isFinite(vals.keyboardSeekSeconds)?vals.keyboardSeekSeconds:5;
    const longKeySec=typeof vals.keyboardLongSeekSeconds==='number'&&Number.isFinite(vals.keyboardLongSeekSeconds)?vals.keyboardLongSeekSeconds:10;
    const auto=vals.autoNext!==false;
    const scope=vals.queueScope==='series'?'series':'directory';
    const seek=vals.mpvSeekPolicy==='exact'||vals.mpvSeekPolicy==='smart'?vals.mpvSeekPolicy:'fast';
    const enhance=(vals.mpvEnhancePreset==='night'||vals.mpvEnhancePreset==='vivid'||vals.mpvEnhancePreset==='shadow'||vals.mpvEnhancePreset==='warm')?vals.mpvEnhancePreset:'none';
    const wheelAct=vals.mpvWheelAction==='seek'?'seek':'volume';
    const startWin=(vals.mpvStartWindow==='fullscreen'||vals.mpvStartWindow==='ontop')?vals.mpvStartWindow:'normal';
    const sub=vals.subtitleAppearance&&typeof vals.subtitleAppearance==='object'&&!Array.isArray(vals.subtitleAppearance)?vals.subtitleAppearance as Record<string,unknown>:{};
    const subSize=([22,26,30,34,38] as const).includes(sub.size as 22|26|30|34|38)?(sub.size as 22|26|30|34|38):30;
    const subColor=(['#ffffff','#ffe38a','#9de7ff'] as const).includes(sub.color as '#ffffff'|'#ffe38a'|'#9de7ff')?(sub.color as '#ffffff'|'#ffe38a'|'#9de7ff'):'#ffffff';
    const subBg=typeof sub.background==='number'&&Number.isFinite(sub.background)?Math.max(0,Math.min(0.85,sub.background)):0.65;
    const sDir=shot&&typeof shot.directory==='string'?shot.directory:'';
    const sEff=shot&&typeof shot.effective_directory==='string'?shot.effective_directory:shot&&typeof shot.default_directory==='string'?shot.default_directory:'';
    setServerPrefs({mouseSeekSeconds:sec,mouseSideAction:sideAct,mpvWheelAction:wheelAct,mpvStartWindow:startWin,keyboardSeekSeconds:keySec,keyboardLongSeekSeconds:longKeySec,autoNext:auto,queueScope:scope,mpvSeekPolicy:seek,mpvEnhancePreset:enhance,subtitleSize:subSize,subtitleColor:subColor,subtitleBg:subBg,screenshotDir:sDir,screenshotEffective:sEff,loaded:true});
   }).catch(()=>{});
  }
  return ()=>controller.abort();
 },[liveMode,group,panelTick]);

 const saveLivePlaybackPref=async(patch:Record<string,unknown>,nextState:Partial<typeof serverPrefs>)=>{
  setLiveBusy(true);
  try{
   await saveLivePreferences(patch);
   setServerPrefs(prev=>({...prev,...nextState,loaded:true}));
   notify('偏好已保存。');
  }catch(err){notify(err instanceof Error?err.message:'保存偏好失败');}
  finally{setLiveBusy(false);}
 };
 const saveMouseSeek=async(seconds:number)=>{
  const clamped=Math.max(1,Math.min(120,Math.round(seconds)));
  await saveLivePlaybackPref({mouseSeekSeconds:clamped},{mouseSeekSeconds:clamped});
 };

 if(liveMode){
  const q=groupFilter.trim().toLowerCase();
  const searchHits=q?liveSearchIndex.filter(item=>item.tab.toLowerCase().includes(q)||item.title.toLowerCase().includes(q)||item.desc.toLowerCase().includes(q)||item.keywords.toLowerCase().includes(q)):[];

  return <section className="settings-shell-live">
   <div className="settings-topbar">
    <nav className="settings-pill-nav" aria-label="设置分组">
     {liveTabs.map(({id,icon:Icon})=><button key={id} type="button" className={!q&&group===id?'active':''} onClick={()=>{setGroup(id);setGroupFilter('');}}><Icon size={15}/><span>{id}</span></button>)}
    </nav>
    <div className="settings-filter-box">
     <Search size={14}/>
     <input aria-label="筛选设置分组" placeholder="搜索设置…" value={groupFilter} onChange={e=>setGroupFilter(e.target.value)} onKeyDown={e=>{if(e.key==='Escape'){setGroupFilter('');}else if(e.key==='Enter'&&searchHits.length){setGroup(searchHits[0].tab);setGroupFilter('');}}}/>
     {groupFilter&&<button type="button" className="search-clear-btn" aria-label="清空设置筛选" onClick={()=>setGroupFilter('')}><X size={12}/></button>}
    </div>
   </div>

   <div className="settings-stage">
    {q&&<div className="settings-group">
     <div className="settings-group-head">
      <h2 className="settings-group-title">搜索结果 · {searchHits.length} 项</h2>
      <button type="button" className="text-button" onClick={()=>setGroupFilter('')}>清空搜索</button>
     </div>
     {searchHits.length?<div className="settings-card">
      {searchHits.map(hit=><button key={`${hit.tab}-${hit.title}`} type="button" className="settings-search-hit" onClick={()=>{setGroup(hit.tab);setGroupFilter('');}}>
       <div className="settings-search-hit-copy"><strong>{hit.title}</strong><span>{hit.desc}</span></div>
       <div className="settings-search-hit-meta"><Badge>{hit.tab}</Badge><ChevronRight size={14}/></div>
      </button>)}
     </div>:<div className="settings-card settings-search-empty">
      <p>未找到与「{groupFilter.trim()}」匹配的设置项</p>
      <Button onClick={()=>setGroupFilter('')}>清空搜索</Button>
     </div>}
    </div>}

    {!q&&group==='外观与首页'&&<>
     <div className="settings-group">
      <div className="settings-group-head">
       <h2 className="settings-group-title">界面外观</h2>
       <Badge tone="green">本地媒体库</Badge>
      </div>
      <div className="settings-card">
       <div className="theme-picker-grid" role="radiogroup" aria-label="界面主题">
        {THEMES.map(item=><button key={item.id} type="button" className={`theme-preview-card is-${item.mode} ${theme===item.id?'is-selected':''}`} aria-pressed={theme===item.id} onClick={()=>setTheme(item.id)}>
         <div className="theme-mini-window" style={{background:item.preview.bg}}>
          <div className="theme-mini-rail" style={{background:item.preview.rail}}><i style={{background:item.preview.accent}}/><i/><i/></div>
          <div className="theme-mini-body">
           <div className="theme-mini-hero" style={{background:`linear-gradient(135deg, ${item.preview.heroFrom}, ${item.preview.heroTo})`}}>
            <span className="theme-mini-pill" style={{background:item.preview.accent}}/>
           </div>
           <div className="theme-mini-cards"><i style={{background:item.preview.card}}/><i style={{background:item.preview.card}}/><i style={{background:item.preview.card}}/></div>
          </div>
         </div>
         <div className="theme-preview-meta">
          <strong>{item.name}</strong>
          <small>{item.desc}</small>
          {theme===item.id&&<span className="theme-check" style={{background:item.preview.accent,color:item.mode==='light'?'#ffffff':'#101416'}}><Check size={12}/></span>}
         </div>
        </button>)}
       </div>
       <div className="setting-row"><div><h3>减少动画</h3><p>同步尊重系统 prefers-reduced-motion</p></div><input aria-label="减少动画" type="checkbox" checked={reduced} onChange={e=>setReduced(e.target.checked)}/></div>
       <div className="setting-row"><div><h3>卡片悬停多帧预览</h3><p>悬停媒体卡片 0.4 秒后自动轮播关键帧预览，减弱动画或隐私模式下自动停用</p></div><input aria-label="卡片悬停多帧预览" type="checkbox" checked={hoverPreview} onChange={e=>{const next=e.target.checked;setHoverPreview(next);try{localStorage.setItem('cinema-os-hover-preview',next?'true':'false');}catch{}document.documentElement.dataset.hoverPreview=next?'true':'false';}}/></div>
       <div className="setting-row"><div><h3>JAV 隐私展示</h3><p>即时隐藏标题番号并模糊封面</p></div><input aria-label="JAV 隐私展示" type="checkbox" checked={privacy} onChange={e=>setPrivacy(e.target.checked)}/></div>
       {setAutoScanOnStart&&<div className="setting-row"><div><h3>启动时自动增量扫描</h3><p>打开应用时静默扫描已绑定目录，自动入库新增与变更文件</p></div><input aria-label="启动时自动增量扫描" type="checkbox" checked={autoScanOnStart} onChange={e=>setAutoScanOnStart(e.target.checked)}/></div>}
       {setDefaultStartPage&&<div className="setting-row"><div><h3>默认启动页面</h3><p>下次打开应用时直接进入指定页面或恢复上次浏览位置</p></div><div className="segmented-inline" role="group" aria-label="默认启动页面">{([['home','首页'],['last','上次浏览页'],['all','全部媒体'],['jav','JAV 影像库'],['history','最近播放']] as const).map(([val,label])=><button key={val} type="button" aria-pressed={defaultStartPage===val} onClick={()=>setDefaultStartPage(val)}>{label}</button>)}</div></div>}
      </div>
     </div>

     <div className="settings-group">
      <div className="settings-group-head">
       <h2 className="settings-group-title">首页精选轮播</h2>
       <button type="button" className="text-button" onClick={()=>setHomeRotation({...homeRotationDefaults})}>恢复默认</button>
      </div>
      {homePinned&&<Notice>当前固定作品：{homePinned}。<Button onClick={onHomeUnpin}>恢复每日精选</Button></Notice>}
      <div className="settings-card">
       <div className="setting-row"><div><h3>自动切换精选作品</h3><p>按候选顺序循环展示</p></div><input type="checkbox" aria-label="自动切换精选作品" checked={homeRotation.enabled} onChange={e=>setHomeRotation(v=>({...v,enabled:e.target.checked}))}/></div>
       {setHomeExcludeJav&&<div className="setting-row"><div><h3>今日精选排除 JAV 类型</h3><p>默认不排除；开启隐私模式时会自动排除 JAV</p></div><input type="checkbox" aria-label="今日精选排除 JAV 类型" checked={homeExcludeJav} onChange={e=>setHomeExcludeJav(e.target.checked)}/></div>}
       <div className="setting-row"><div><h3>切换间隔</h3><p>5–120 秒</p></div><label className="rotation-interval"><input type="range" aria-label="精选自动切换间隔" min="5" max="120" step="1" value={homeRotation.seconds} onChange={e=>setHomeRotation(v=>({...v,seconds:Number(e.target.value)}))}/><output>{homeRotation.seconds} 秒</output></label></div>
       <div className="setting-row"><div><h3>切换效果</h3></div><div className="segmented-inline" role="group" aria-label="精选切换效果">{([['fade','淡入叠化'],['none','直接切换']] as const).map(([val,label])=><button key={val} type="button" aria-pressed={homeRotation.transition===val} onClick={()=>setHomeRotation(v=>({...v,transition:val}))}>{label}</button>)}</div></div>
       <div className="setting-row"><div><h3>过渡时长</h3><p>100–1500 毫秒</p></div><label className="rotation-interval"><input type="range" aria-label="精选淡入过渡时长" min="100" max="1500" step="50" disabled={homeRotation.transition==='none'} value={homeRotation.transitionMs} onChange={e=>setHomeRotation(v=>({...v,transitionMs:Number(e.target.value)}))}/><output>{homeRotation.transitionMs} ms</output></label></div>
       <div className="setting-row"><div><h3>悬停或聚焦时暂停</h3></div><input type="checkbox" aria-label="鼠标悬停时暂停精选轮播" checked={homeRotation.pauseOnHover} onChange={e=>setHomeRotation(v=>({...v,pauseOnHover:e.target.checked,pauseOnFocus:e.target.checked}))}/></div>
      </div>
     </div>
    </>}

    {!q&&group==='播放'&&<>
     <div className="settings-group">
      <h2 className="settings-group-title">播放行为</h2>
      <div className="settings-card">
       <div className="setting-row"><div><h3>自动播放下一个视频</h3><p>播完自动切至同目录或同剧集下一项</p></div><input aria-label="自动播放下一个视频" type="checkbox" checked={serverPrefs.autoNext} disabled={liveBusy} onChange={e=>void saveLivePlaybackPref({autoNext:e.target.checked},{autoNext:e.target.checked})}/></div>
       <div className="setting-row"><div><h3>连播切换范围</h3></div><div className="segmented-inline" role="group" aria-label="连播切换范围">{([['directory','同目录'],['series','同剧集']] as const).map(([val,label])=><button key={val} type="button" disabled={liveBusy} aria-pressed={serverPrefs.queueScope===val} onClick={()=>void saveLivePlaybackPref({queueScope:val},{queueScope:val})}>{label}</button>)}</div></div>
       <div className="setting-row"><div><h3>继续上次进度</h3><p>打开视频时自动接续上次播放位置</p></div><input aria-label="继续上次进度" type="checkbox" checked={playback.resume} onChange={e=>playback.setResume(e.target.checked)}/></div>
      </div>
     </div>

     <div className="settings-group">
      <h2 className="settings-group-title">播放器控制</h2>
      <div className="settings-card">
       <div className="setting-row"><div><h3>跳播模式</h3><p>拖动进度条与快进时的帧定位策略</p></div><div className="segmented-inline" role="group" aria-label="跳播模式">{([['fast','快速'],['smart','智能'],['exact','精确']] as const).map(([val,label])=><button key={val} type="button" disabled={liveBusy} aria-pressed={serverPrefs.mpvSeekPolicy===val} onClick={()=>void saveLivePlaybackPref({mpvSeekPolicy:val},{mpvSeekPolicy:val})}>{label}</button>)}</div></div>
       <div className="setting-row"><div><h3>MPV 实时画质与夜间音效预设</h3><p>零重编码、不改原文件，启动独立 MPV 时实时生效（夜间影院启用动态压缩防半夜巨响）</p></div><div className="segmented-inline" role="group" aria-label="MPV 实时增强预设">{([['none','原画默认'],['night','夜间影院'],['vivid','清晰锐化'],['shadow','暗部提亮'],['warm','护眼柔和']] as const).map(([val,label])=><button key={val} type="button" disabled={liveBusy} aria-pressed={serverPrefs.mpvEnhancePreset===val} onClick={()=>void saveLivePlaybackPref({mpvEnhancePreset:val},{mpvEnhancePreset:val})}>{label}</button>)}</div></div>
       <div className="setting-row"><div><h3>MPV 最小化行为</h3><p>默认最小化时自动收缩为紧贴右下角悬浮栏正上方的原画无损画中画小窗；也可切为仅收进悬浮栏隐藏画面</p></div><div className="segmented-inline" role="group" aria-label="MPV 最小化行为"><button type="button" aria-pressed={autoPipOnMinimize} onClick={()=>{setAutoPipOnMinimize(true);try{localStorage.setItem('cinema-os-v2:auto-pip-on-minimize','1');}catch{}notify('已开启：最小化 MPV 时自动转为右下角画中画小窗');}}>自动画中画小窗</button><button type="button" aria-pressed={!autoPipOnMinimize} onClick={()=>{setAutoPipOnMinimize(false);try{localStorage.setItem('cinema-os-v2:auto-pip-on-minimize','0');}catch{}notify('已设为：最小化时隐藏画面并收进右下角悬浮栏');}}>仅收进悬浮栏</button></div></div>
       <div className="setting-row"><div><h3>MPV 鼠标侧键功能</h3><p>独立播放器内按下鼠标侧键后退/前进的功能（按住 Ctrl + 侧键可执行辅助切集或快进）</p></div><div className="segmented-inline" role="group" aria-label="MPV 鼠标侧键功能">{([['seek','快退/快进'],['playlist','上一/下集'],['chapter','上一/下章节'],['bookmark','上一/下书签'],['speed','调倍速']] as const).map(([val,label])=><button key={val} type="button" disabled={liveBusy} aria-pressed={serverPrefs.mouseSideAction===val} onClick={()=>void saveLivePlaybackPref({mouseSideAction:val},{mouseSideAction:val})}>{label}</button>)}</div></div>
       <div className="setting-row"><div><h3>MPV 鼠标滚轮功能</h3><p>独立播放器内上下滚动滚轮的默认操作（下次打开播放器生效）</p></div><div className="segmented-inline" role="group" aria-label="MPV 鼠标滚轮功能">{([['volume','调节音量（默认）'],['seek','快进 / 快退']] as const).map(([val,label])=><button key={val} type="button" disabled={liveBusy} aria-pressed={serverPrefs.mpvWheelAction===val} onClick={()=>void saveLivePlaybackPref({mpvWheelAction:val},{mpvWheelAction:val})}>{label}</button>)}</div></div>
       <div className="setting-row"><div><h3>MPV 默认启动窗口模式</h3><p>新启动独立 MPV 播放窗口时的默认状态</p></div><div className="segmented-inline" role="group" aria-label="MPV 默认启动窗口模式">{([['normal','普通窗口'],['fullscreen','自动全屏'],['ontop','启动即置顶']] as const).map(([val,label])=><button key={val} type="button" disabled={liveBusy} aria-pressed={serverPrefs.mpvStartWindow===val} onClick={()=>void saveLivePlaybackPref({mpvStartWindow:val},{mpvStartWindow:val})}>{label}</button>)}</div></div>
       <div className="setting-row"><div><h3>鼠标侧键跳播步长</h3><p>1–120 秒</p></div><div className="actions"><input className="compact-num-input" aria-label="侧键跳播步长" type="number" min={1} max={120} value={serverPrefs.mouseSeekSeconds} onChange={e=>setServerPrefs(s=>({...s,mouseSeekSeconds:Number(e.target.value)||5}))}/><Button disabled={liveBusy} onClick={()=>void saveMouseSeek(serverPrefs.mouseSeekSeconds)}>保存</Button></div></div>
       <div className="setting-row"><div><h3>键盘快进 / 快退步长（←/→ 与 J/L）</h3><p>短步长 1–60 秒 · 长步长 5–120 秒（下次打开播放器生效）</p></div><div className="actions"><input className="compact-num-input" aria-label="方向键跳播步长" type="number" min={1} max={60} value={serverPrefs.keyboardSeekSeconds} onChange={e=>setServerPrefs(s=>({...s,keyboardSeekSeconds:Number(e.target.value)||5}))}/><input className="compact-num-input" aria-label="JL 键跳播步长" type="number" min={5} max={120} value={serverPrefs.keyboardLongSeekSeconds} onChange={e=>setServerPrefs(s=>({...s,keyboardLongSeekSeconds:Number(e.target.value)||10}))}/><Button disabled={liveBusy} onClick={()=>{const k=Math.max(1,Math.min(60,Math.round(serverPrefs.keyboardSeekSeconds)));const lk=Math.max(5,Math.min(120,Math.round(serverPrefs.keyboardLongSeekSeconds)));void saveLivePlaybackPref({keyboardSeekSeconds:k,keyboardLongSeekSeconds:lk},{keyboardSeekSeconds:k,keyboardLongSeekSeconds:lk});}}>保存</Button></div></div>
       <div className="setting-row"><div><h3>原分辨率截图目录（C 键）</h3><p>{serverPrefs.screenshotDir||serverPrefs.screenshotEffective||'默认应用截图目录'}</p></div><div className="actions"><Button disabled={liveBusy} onClick={async()=>{setLiveBusy(true);try{const picked=await chooseLiveFolder('screenshots');if(picked){const saved=await saveLiveScreenshotSettings(picked);setServerPrefs(prev=>({...prev,screenshotDir:typeof saved.directory==='string'?saved.directory:picked,screenshotEffective:typeof saved.effective_directory==='string'?saved.effective_directory:picked}));notify('截图目录已更新。');}}catch(err){notify(err instanceof Error?err.message:'保存截图目录失败');}finally{setLiveBusy(false);}}}>选择目录</Button>{serverPrefs.screenshotDir&&<Button disabled={liveBusy} onClick={async()=>{setLiveBusy(true);try{const saved=await saveLiveScreenshotSettings('');setServerPrefs(prev=>({...prev,screenshotDir:'',screenshotEffective:typeof saved.effective_directory==='string'?saved.effective_directory:typeof saved.default_directory==='string'?saved.default_directory:''}));notify('已恢复默认截图目录。');}catch(err){notify(err instanceof Error?err.message:'恢复默认截图目录失败');}finally{setLiveBusy(false);}}}>恢复默认</Button>}</div></div>
       <div className="setting-row"><div><h3>画质策略</h3><p>原始文件无损直出，禁止静默有损转码</p></div><Badge tone="green">原始无损</Badge></div>
       <div className="setting-row"><div><h3>默认首选音轨语言</h3><p>多音轨影片启动 MPV 时自动优先选择（不覆盖单部手动切换）</p></div><div className="segmented-inline" role="group" aria-label="默认首选音轨语言">{([['auto','自动'],['ja','日语'],['zh','中文'],['en','英语']] as const).map(([val,label])=><button key={val} type="button" aria-pressed={preferredAudioLang===val} onClick={()=>{setPreferredAudioLang(val);notify(`首选音轨语言已设为「${label}」。`);}}>{label}</button>)}</div></div>
      </div>
     </div>

     <div className="settings-group">
      <h2 className="settings-group-title">局域网伴侣与手机无线遥控</h2>
      <div className="settings-card">
       <div className="setting-row">
        <div>
         <h3>局域网手机伴侣服务</h3>
         <p>{companion.running?`已开启 · 端口 ${companion.port ?? ''} · 同一 Wi-Fi 下手机浏览器打开即可遥控 MPV 或选片推播`:'默认关闭，仅限同一局域网设备通过 6 位动态配对码访问，关闭应用自动停止'}</p>
        </div>
        <div className="actions">
         <Badge tone={companion.running?'green':undefined}>{companion.running?'运行中':'未开启'}</Badge>
         <Button className={companion.running?'danger':'primary'} disabled={companionBusy} onClick={async()=>{
          setCompanionBusy(true);
          try{
           const next=await runLiveCompanion(companion.running?'stop':'start');
           setCompanion(next);
           notify(next.running?'局域网伴侣已开启，可用手机浏览器访问下方地址。':'局域网伴侣已停止。');
          }catch(err){notify(err instanceof Error?err.message:'切换局域网伴侣失败');}
          finally{setCompanionBusy(false);}
         }}>{companion.running?'停止服务':'开启服务'}</Button>
        </div>
       </div>
       {companion.running&&<>
        <div className="setting-row">
         <div><h3>6 位动态配对码</h3><p>防止同网段未授权访问，重置后已连接设备需重新验证</p></div>
         <div className="actions">
          <Badge tone="amber">{companion.pin}</Badge>
          <Button disabled={companionBusy} onClick={async()=>{
           setCompanionBusy(true);
           try{
            const next=await runLiveCompanion('rotate-pin');
            setCompanion(next);
            notify(`配对码已重置为 ${next.pin}。`);
           }catch(err){notify(err instanceof Error?err.message:'重置配对码失败');}
           finally{setCompanionBusy(false);}
          }}><RefreshCw size={14}/>重置配对码</Button>
         </div>
        </div>
        <div className="setting-row">
         <div>
          <h3>手机扫码直连（免输 IP 与配对码）</h3>
          <p>{(companion.urls[companionUrlIdx]||companion.urls[0])||`http://127.0.0.1:${companion.port ?? ''}/?pin=${companion.pin}`}</p>
          <p style={{marginTop:4,opacity:0.75}}>同一 Wi-Fi 下用手机相机或浏览器扫码，自动登录随身影院（支持手机原画+字幕直看、跨端进度同步与客厅大屏无线遥控）</p>
         </div>
         <div className="actions" style={{alignItems:'center',gap:14,flexWrap:'wrap'}}>
          {(()=>{
           const target=(companion.urls[companionUrlIdx]||companion.urls[0])||`http://127.0.0.1:${companion.port ?? ''}/?pin=${companion.pin}`;
           const matrix=generateQrMatrix(target);
           return matrix?<div style={{background:'#ffffff',padding:8,borderRadius:12,display:'inline-flex',boxShadow:'0 4px 16px rgba(0,0,0,0.2)'}} title="手机扫码直连 AVHub 随身影院">
            <svg width={124} height={124} viewBox={`0 0 ${matrix.length} ${matrix.length}`} shapeRendering="crispEdges" aria-label="局域网伴侣扫码直连二维码">
             <rect width={matrix.length} height={matrix.length} fill="#ffffff"/>
             <path d={qrMatrixToSvgPath(matrix)} fill="#111827"/>
            </svg>
           </div>:null;
          })()}
          <div style={{display:'flex',flexDirection:'column',gap:8}}>
           {companion.urls.length>1&&<select aria-label="选择局域网网卡地址" value={Math.min(companionUrlIdx,companion.urls.length-1)} onChange={e=>setCompanionUrlIdx(Number(e.target.value))}>
            {companion.urls.map((u,idx)=><option key={u} value={idx}>网卡 {idx+1}: {u.replace(/^http:\/\//,'').replace(/\/\?.*$/,'')}</option>)}
           </select>}
           <Button onClick={()=>{
            const target=(companion.urls[companionUrlIdx]||companion.urls[0])||`http://127.0.0.1:${companion.port ?? ''}/?pin=${companion.pin}`;
            void navigator.clipboard?.writeText(target).then(()=>{
             setCompanionCopied(true);
             window.setTimeout(()=>setCompanionCopied(false),1800);
             notify('已复制手机直连地址（含配对码，打开即自动登录）。');
            }).catch(()=>notify('无法写入剪贴板'));
           }}>{companionCopied?<Check size={14}/>:<Copy size={14}/>}{companionCopied?'已复制地址':'复制直连地址'}</Button>
          </div>
         </div>
        </div>
       </>}
      </div>
     </div>
    </>}

    {!q&&group==='字幕'&&<>
     <div className="settings-group">
      <h2 className="settings-group-title">字幕外观预览</h2>
      <div className="subtitle-cinema-stage">
       <div className="subtitle-cinema-line" style={{fontSize:serverPrefs.subtitleSize,color:serverPrefs.subtitleColor,background:`rgba(10,14,18,${serverPrefs.subtitleBg})`}}>光影之间，故事继续。</div>
      </div>
     </div>

     <div className="settings-group">
      <h2 className="settings-group-title">字体与对比度</h2>
      <div className="settings-card">
       <div className="setting-row"><div><h3>字幕字号</h3><p>下次打开视频生效</p></div><div className="segmented-inline" role="group" aria-label="字幕字号">{([22,26,30,34,38] as const).map(sz=><button key={sz} type="button" disabled={liveBusy} aria-pressed={serverPrefs.subtitleSize===sz} onClick={()=>void saveLivePlaybackPref({subtitleAppearance:{size:sz,color:serverPrefs.subtitleColor,background:serverPrefs.subtitleBg}},{subtitleSize:sz})}>{sz}px</button>)}</div></div>
       <div className="setting-row"><div><h3>字幕颜色</h3></div><div className="color-swatch-row" role="group" aria-label="字幕颜色">{([['#ffffff','纯净白'],['#ffe38a','暖黄色'],['#9de7ff','浅蓝色']] as const).map(([hex,label])=><button key={hex} type="button" className={`color-swatch-btn ${serverPrefs.subtitleColor===hex?'is-selected':''}`} aria-label={label} aria-pressed={serverPrefs.subtitleColor===hex} title={label} disabled={liveBusy} onClick={()=>void saveLivePlaybackPref({subtitleAppearance:{size:serverPrefs.subtitleSize,color:hex,background:serverPrefs.subtitleBg}},{subtitleColor:hex})}><span style={{background:hex}}/></button>)}</div></div>
       <div className="setting-row"><div><h3>字幕背景不透明度</h3><p>0% 无底色，最高 85%</p></div><label className="rotation-interval"><input aria-label="字幕背景不透明度" type="range" min="0" max="0.85" step="0.05" disabled={liveBusy} value={serverPrefs.subtitleBg} onChange={e=>setServerPrefs(prev=>({...prev,subtitleBg:Number(e.target.value)}))} onMouseUp={()=>void saveLivePlaybackPref({subtitleAppearance:{size:serverPrefs.subtitleSize,color:serverPrefs.subtitleColor,background:serverPrefs.subtitleBg}},{})} onTouchEnd={()=>void saveLivePlaybackPref({subtitleAppearance:{size:serverPrefs.subtitleSize,color:serverPrefs.subtitleColor,background:serverPrefs.subtitleBg}},{})}/><output>{Math.round(serverPrefs.subtitleBg*100)}%</output></label></div>
       <div className="setting-row"><div><h3>默认首选字幕语言</h3><p>自动识别外挂/内嵌字幕语言标签，并在作品详情页提供一键套用</p></div><div className="segmented-inline" role="group" aria-label="默认首选字幕语言">{([['auto','自动'],['zh','中文'],['bilingual','双语'],['ja','日语'],['en','英语']] as const).map(([val,label])=><button key={val} type="button" aria-pressed={preferredSubLang===val} onClick={()=>{setPreferredSubLang(val);notify(`首选字幕语言已设为「${label}」。`);}}>{label}</button>)}</div></div>
      </div>
     </div>
    </>}

    {!q&&group==='存储与备份'&&<>
     <div className="settings-group">
      <div className="settings-group-head">
       <h2 className="settings-group-title">应用存储分布</h2>
       <button type="button" className="text-button" disabled={liveBusy} onClick={()=>setPanelTick(t=>t+1)}>刷新统计</button>
      </div>
      <div className="settings-card">
       {storageInfo?(()=>{
        const cats=(storageInfo.categories&&typeof storageInfo.categories==='object'&&!Array.isArray(storageInfo.categories)?storageInfo.categories:{}) as Record<string,{bytes?:number;files?:number}>;
        const cleanup=(storageInfo.cleanup&&typeof storageInfo.cleanup==='object'&&!Array.isArray(storageInfo.cleanup)?storageInfo.cleanup:null) as {files?:number;bytes?:number;token?:string;rollback_days?:number|null}|null;
        const segments=[
         {key:'database',label:'数据库',bytes:Number(cats.database?.bytes??0),color:'#60a5fa'},
         {key:'thumbnails',label:'视频缩略图',bytes:Number(cats.thumbnails?.bytes??0),color:'#86efac'},
         {key:'covers',label:'自定义封面',bytes:Number(cats.covers?.bytes??0),color:'#f0c975'},
         {key:'native-cache',label:'无损播放缓存',bytes:Number(cats['native-cache']?.bytes??0),color:'#c084fc'},
         {key:'backups',label:'备份暂存',bytes:Number(cats.backups?.bytes??0),color:'#94a3b8'},
        ];
        const total=Math.max(1,Number(storageInfo.total_bytes??0)||segments.reduce((s,x)=>s+x.bytes,0));
        return <div className="storage-visual-block">
         <div className="storage-total-row"><span>应用数据总占用</span><strong>{formatBytes(storageInfo.total_bytes)}</strong></div>
         <div className="storage-bar" role="img" aria-label="存储占比条">{segments.filter(s=>s.bytes>0).map(s=><span key={s.key} style={{width:`${Math.max(2,(s.bytes/total)*100)}%`,background:s.color}} title={`${s.label}：${formatBytes(s.bytes)}`}/>)}</div>
         <div className="storage-legend">{segments.map(s=><span key={s.key}><i style={{background:s.color}}/>{s.label} <em>{formatBytes(s.bytes)}</em></span>)}</div>
         <div className="storage-actions-row">
          <span>{cleanup?`可安全清理 ${cleanup.files??0} 项（${formatBytes(cleanup.bytes)}）`:'暂无可清理缓存'}</span>
          <Button className="primary" disabled={liveBusy||!cleanup?.token||!cleanup?.files} onClick={async()=>{if(!cleanup?.token)return;setLiveBusy(true);try{const res=await cleanupLiveStorage({token:cleanup.token,rollback_days:cleanup.rollback_days??null});notify(`已清理 ${Number(res.removed??0)} 个文件，释放约 ${formatBytes(res.freed_bytes)}。`);setPanelTick(t=>t+1);}catch(err){notify(err instanceof Error?err.message:'清理缓存失败');}finally{setLiveBusy(false);}}}>清理缓存</Button>
         </div>
        </div>;
       })():<div className="setting-row"><div><h3>正在读取存储统计…</h3></div></div>}
       {dataLoc&&<div className="setting-row"><div><h3>应用数据目录</h3><p>{dataLoc.current}</p></div><Button onClick={()=>void runLiveAppCommand('data-folder').catch(err=>notify(err instanceof Error?err.message:'无法打开数据目录'))}><FolderOpen size={14}/>打开目录</Button></div>}
      </div>
     </div>

     <div className="settings-group">
      <h2 className="settings-group-title">封面抽帧队列</h2>
      <div className="settings-card">
       <div className="setting-row">
        <div><h3>后台抽帧任务</h3><p>{thumbStatus?`${thumbStatus.paused?'已暂停':'运行中'} · 待处理 ${Number(thumbStatus.pending??0)} · 失败 ${Number(thumbStatus.failed??0)}`:'读取中…'}</p></div>
        <div className="actions">
         <Button disabled={liveBusy||!thumbStatus} onClick={async()=>{setLiveBusy(true);try{setThumbStatus(await toggleLiveThumbnails(Boolean(thumbStatus?.paused)));notify(thumbStatus?.paused?'已恢复抽帧任务。':'已暂停抽帧任务。');}catch(err){notify(err instanceof Error?err.message:'操作失败');}finally{setLiveBusy(false);}}}>{thumbStatus?.paused?'恢复任务':'暂停任务'}</Button>
         <Button disabled={liveBusy} onClick={()=>setPanelTick(t=>t+1)}><RefreshCw size={14}/></Button>
        </div>
       </div>
       {failedThumbs.map(item=><div className="setting-row" key={item.id}><div><h3>{item.title}</h3><p>{item.reason}</p></div><Button disabled={liveBusy} onClick={async()=>{setLiveBusy(true);try{await retryLiveThumbnail(item.id);notify(`已重试「${item.title}」。`);setPanelTick(t=>t+1);}catch(err){notify(err instanceof Error?err.message:'重试失败');}finally{setLiveBusy(false);}}}>重试</Button></div>)}
      </div>
     </div>

     {onExportBackup&&<div className="settings-group">
      <h2 className="settings-group-title">数据备份与恢复</h2>
      <div className="settings-card">
       <div className="setting-row">
        <div><h3>导出备份</h3><p>保存媒体库索引、收藏、片单与自定义封面</p></div>
        <div className="actions">
         <Button className="primary" onClick={()=>onExportBackup(false)}><Download size={14}/>数据库 (.db)</Button>
         <Button onClick={()=>onExportBackup(true)}><Download size={14}/>完整包 (.zip)</Button>
        </div>
       </div>
       {onRestoreBackup&&<div className="setting-row"><div><h3>从备份恢复</h3><p>恢复前建议停止扫描与视频播放</p></div><Button onClick={onRestoreBackup}><Upload size={14}/>选择备份文件</Button></div>}
       <div className="setting-row">
        <div><h3>标准 .nfo 批量导出</h3><p>导出 Kodi / Jellyfin / Emby 兼容的标准 XML .nfo 压缩包，不改动任何原媒体目录</p></div>
        <div className="actions">
         <Button disabled={liveBusy} onClick={async()=>{setLiveBusy(true);try{const res=await exportLiveNfo(true);if(!res.cancelled)notify(`已导出 ${Number(res.count??0)} 份已匹配 .nfo 至 ${String(res.path??'')}`);}catch(err){notify(err instanceof Error?err.message:'导出 .nfo 失败');}finally{setLiveBusy(false);}}}><Download size={14}/>仅已匹配 (.zip)</Button>
         <Button disabled={liveBusy} onClick={async()=>{setLiveBusy(true);try{const res=await exportLiveNfo(false);if(!res.cancelled)notify(`已导出 ${Number(res.count??0)} 份全部媒体 .nfo 至 ${String(res.path??'')}`);}catch(err){notify(err instanceof Error?err.message:'导出 .nfo 失败');}finally{setLiveBusy(false);}}}><Download size={14}/>全部媒体 (.zip)</Button>
        </div>
       </div>
       <div className="setting-row">
        <div><h3>多机工作流配置迁移</h3><p>一键导出/导入智能视图、AI 字幕与翻译设置（自动剔除 API Key）、字幕外观、MPV 操控习惯、重命名模板与主题（不含任何本机路径）</p></div>
        <div className="actions">
         <Button onClick={async()=>{
          try{
           const entries:Record<string,string>={};
           for(let i=0;i<localStorage.length;i++){
            const k=localStorage.key(i);
            if(k&&k.startsWith('cinema-os-v2:')&&k!=='cinema-os-v2:webdav-pass'&&k!=='cinema-os-v2:webhook-url'){
             let v=localStorage.getItem(k);
             if(v===null)continue;
             if(k==='cinema-os-v2:ai-sub-translate'){
              try{const o=JSON.parse(v) as Record<string,unknown>;delete o.llamaApiKey;v=JSON.stringify(o);}catch{}
             }
             entries[k]=v;
            }
           }
           const portableKeys=['mpvSeekPolicy','subtitleAppearance','mouseSeekSeconds','keyboardSeekSeconds','keyboardLongSeekSeconds','mouseSideAction','playbackSpeed','scanIgnoreDirs','autoScanIntervalMinutes','appearance'] as const;
           const srvPrefs:Record<string,unknown>={};
           try{
            const raw=await getLivePreferences(new AbortController().signal);
            const vals=raw.values&&typeof raw.values==='object'&&!Array.isArray(raw.values)?raw.values as Record<string,unknown>:{};
            portableKeys.forEach(pk=>{if(pk in vals&&vals[pk]!==undefined)srvPrefs[pk]=vals[pk];});
           }catch{}
           const blob=new Blob([JSON.stringify({schema:'avhub-preferences-v2',exportedAt:new Date().toISOString(),preferences:entries,serverPreferences:srvPrefs},null,2)],{type:'application/json;charset=utf-8'});
           const url=URL.createObjectURL(blob);
           const a=document.createElement('a');a.href=url;a.download=`avhub-workflow-${new Date().toISOString().slice(0,10)}.json`;a.click();
           setTimeout(()=>URL.revokeObjectURL(url),1000);
           notify(`已导出 ${Object.keys(entries).length} 项前端偏好与 ${Object.keys(srvPrefs).length} 项播放器/扫描配置（已自动剔除 API Key）。`);
          }catch{notify('导出工作流配置失败');}
         }}><Download size={14}/>导出配置 (.json)</Button>
         <label className="button" style={{cursor:'pointer'}}><Upload size={14}/>导入配置<input type="file" accept="application/json,.json" hidden aria-label="导入个人偏好配置" onChange={e=>{
          const file=e.target.files?.[0];e.target.value='';
          if(!file)return;
          if(file.size>262144){notify('配置文件过大（上限 256 KB）。');return;}
          const reader=new FileReader();
          reader.onload=async()=>{
           try{
            const parsed=JSON.parse(String(reader.result||'')) as {schema?:unknown;preferences?:unknown;serverPreferences?:unknown};
            if(!parsed||(parsed.schema!=='avhub-preferences-v1'&&parsed.schema!=='avhub-preferences-v2')||!parsed.preferences||typeof parsed.preferences!=='object'||Array.isArray(parsed.preferences))throw new Error('无效的 AVHub 配置文件格式');
            const entries=Object.entries(parsed.preferences as Record<string,unknown>).filter(([k,v])=>k.startsWith('cinema-os-v2:')&&typeof v==='string'&&v.length<=65536).slice(0,80);
            if(!entries.length)throw new Error('配置文件中未包含有效偏好项');
            entries.forEach(([k,v])=>localStorage.setItem(k,v as string));
            window.dispatchEvent(new Event('avhub:smart-presets-changed'));
            let srvCount=0;
            if(parsed.serverPreferences&&typeof parsed.serverPreferences==='object'&&!Array.isArray(parsed.serverPreferences)){
             const allowed=new Set(['mpvSeekPolicy','subtitleAppearance','mouseSeekSeconds','keyboardSeekSeconds','keyboardLongSeekSeconds','mouseSideAction','playbackSpeed','scanIgnoreDirs','autoScanIntervalMinutes','appearance']);
             const patch:Record<string,unknown>={};
             Object.entries(parsed.serverPreferences as Record<string,unknown>).forEach(([k,v])=>{if(allowed.has(k)&&v!==undefined){patch[k]=v;srvCount++;}});
             if(srvCount>0)await saveLivePreferences(patch).catch(()=>{srvCount=0;});
            }
            notify(`已导入 ${entries.length} 项前端偏好${srvCount?`与 ${srvCount} 项播放器配置`:''}，智能视图已即时生效。`);
           }catch(err){notify(err instanceof Error?err.message:'导入工作流配置失败');}
          };
          reader.readAsText(file,'utf-8');
         }}/></label>
        </div>
       </div>
      </div>
     </div>}
     {liveMode&&<div className="settings-group">
      <h2 className="settings-group-title">WebDAV 多设备云同步（跨电脑同步观影记忆）</h2>
      <div className="settings-card">
       <div className="setting-row">
        <div>
         <h3>同步服务器配置（坚果云 / 群晖 NAS / Alist / Nextcloud）</h3>
         <p>仅同步观看进度、收藏、评分、观影笔记、精彩书签与片单（不上传大视频文件），按时间戳智能增量合并。</p>
        </div>
       </div>
       <div className="setting-row" style={{flexDirection:'column',alignItems:'stretch',gap:10}}>
        <div className="hub-form-grid" style={{gridTemplateColumns:'2fr 1fr 1fr'}}>
         <input aria-label="WebDAV 地址" placeholder="WebDAV 目录地址，如 https://dav.jianguoyun.com/dav/AVHub" value={davUrl} onChange={e=>{setDavUrl(e.target.value);try{localStorage.setItem('cinema-os-v2:webdav-url',e.target.value);}catch{}}}/>
         <input aria-label="WebDAV 用户名" placeholder="用户名 / 邮箱" value={davUser} onChange={e=>{setDavUser(e.target.value);try{localStorage.setItem('cinema-os-v2:webdav-user',e.target.value);}catch{}}}/>
         <input aria-label="WebDAV 应用密码" type="password" placeholder="应用专用密码" value={davPass} onChange={e=>{setDavPass(e.target.value);try{localStorage.setItem('cinema-os-v2:webdav-pass',e.target.value);}catch{}}}/>
        </div>
        <div className="actions" style={{flexWrap:'wrap'}}>
         <Button disabled={davBusy||!davUrl.trim()} onClick={async()=>{
          setDavBusy(true);setDavStatus('');
          try{
           const res=await testLiveWebDav(davUrl.trim(),davUser.trim(),davPass);
           setDavStatus(`连接正常（HTTP ${String(res.status??200)}），目标文件：${String(res.target||'')}`);
           notify('WebDAV 连通性测试通过。');
          }catch(err){const msg=err instanceof Error?err.message:'WebDAV 连接失败';setDavStatus(msg);notify(msg);}
          finally{setDavBusy(false);}
         }}>测试连通</Button>
         <Button className="primary" disabled={davBusy||!davUrl.trim()} onClick={async()=>{
          setDavBusy(true);setDavStatus('');
          try{
           const res=await pushLiveWebDav(davUrl.trim(),davUser.trim(),davPass,true);
           const c=(res.counts&&typeof res.counts==='object'?res.counts:{}) as Record<string,number>;
           const msg=`双向合并并上传成功（${formatBytes(Number(res.bytes??0))||'已写入'} · 影片状态 ${c.media??0} · 书签 ${c.bookmarks??0} · 片单 ${c.playlists??0}）`;
           setDavStatus(msg);notify(msg);
          }catch(err){const msg=err instanceof Error?err.message:'WebDAV 上传同步失败';setDavStatus(msg);notify(msg);}
          finally{setDavBusy(false);}
         }}><Upload size={14}/>{davBusy?'同步中…':'双向合并并上传'}</Button>
         <Button disabled={davBusy||!davUrl.trim()} onClick={async()=>{
          setDavBusy(true);setDavStatus('');
          try{
           const res=await pullLiveWebDav(davUrl.trim(),davUser.trim(),davPass);
           const s=(res.stats&&typeof res.stats==='object'?res.stats:{}) as Record<string,number>;
           const msg=`已从云端拉取合并：更新影片 ${s.media_updated??0} 部 · 新增书签 ${s.bookmarks_added??0} 条 · 合并片单 ${s.playlists_merged??0} 个`;
           setDavStatus(msg);notify(msg);
          }catch(err){const msg=err instanceof Error?err.message:'WebDAV 拉取合并失败';setDavStatus(msg);notify(msg);}
          finally{setDavBusy(false);}
         }}><Download size={14}/>仅从云端拉取合并</Button>
        </div>
        {davStatus&&<div className={`hub-banner ${davStatus.includes('失败')?'is-error':''}`}>{davStatus}</div>}
       </div>
       <div className="setting-row">
        <div><h3>启动时自动拉取云端更新</h3><p>打开 AVHub 后自动从 WebDAV 拉取并合并其他电脑的新进度、书签与片单</p></div>
        <Button className={davAutoPull?'primary':undefined} aria-pressed={davAutoPull} onClick={()=>{const next=!davAutoPull;setDavAutoPull(next);try{localStorage.setItem('cinema-os-v2:webdav-auto-pull',next?'1':'0');}catch{}}}>{davAutoPull?'已开启':'已关闭'}</Button>
       </div>
       <div className="setting-row">
        <div><h3>每 30 分钟后台自动双向同步</h3><p>定时先合并远端再上传本地变更，彻底免去手动同步操作</p></div>
        <Button className={davAutoPush?'primary':undefined} aria-pressed={davAutoPush} onClick={()=>{const next=!davAutoPush;setDavAutoPush(next);try{localStorage.setItem('cinema-os-v2:webdav-auto-push',next?'1':'0');}catch{}}}>{davAutoPush?'已开启':'已关闭'}</Button>
       </div>
      </div>
     </div>}
     {liveMode&&<div className="settings-group">
      <h2 className="settings-group-title">任务完成 Webhook 手机推送</h2>
      <div className="settings-card">
       <div className="setting-row">
        <div>
         <h3>自动推送 AI 字幕队列与扫描完成提醒</h3>
         <p>支持 Bark、飞书机器人、企业微信机器人与自定义 JSON Webhook，人离开电脑也能第一时间收到任务完成或异常通知。</p>
        </div>
        <Button className={whEnabled?'primary':undefined} aria-pressed={whEnabled} onClick={()=>{const next=!whEnabled;setWhEnabled(next);try{localStorage.setItem('cinema-os-v2:webhook-enabled',next?'1':'0');}catch{}}}>{whEnabled?'已开启':'已关闭'}</Button>
       </div>
       <div className="setting-row" style={{flexDirection:'column',alignItems:'stretch',gap:10}}>
        <div className="hub-form-grid" style={{gridTemplateColumns:'160px 1fr auto'}}>
         <select aria-label="推送通道类型" value={whProvider} onChange={e=>{const v=e.target.value as 'bark'|'feishu'|'wecom'|'generic';setWhProvider(v);try{localStorage.setItem('cinema-os-v2:webhook-provider',v);}catch{}}}>
          <option value="bark">Bark (iOS)</option>
          <option value="feishu">飞书机器人</option>
          <option value="wecom">企业微信机器人</option>
          <option value="generic">自定义 JSON</option>
         </select>
         <input aria-label="Webhook 地址" placeholder={whProvider==='bark'?'如 https://api.day.app/你的Key':'填写机器人 Webhook URL'} value={whUrl} onChange={e=>{setWhUrl(e.target.value);try{localStorage.setItem('cinema-os-v2:webhook-url',e.target.value);}catch{}}}/>
         <Button className="primary" disabled={whBusy||!whUrl.trim()} onClick={async()=>{
          setWhBusy(true);
          try{
           await sendLiveWebhook(whProvider,whUrl.trim(),'AVHub 测试推送','Webhook 手机推送配置成功！后续 AI 字幕队列完成时将自动通知你。','test');
           notify('测试推送已发送，请检查手机通知。');
          }catch(err){notify(err instanceof Error?err.message:'测试推送失败');}
          finally{setWhBusy(false);}
         }}>{whBusy?'发送中…':'发送测试'}</Button>
        </div>
       </div>
      </div>
     </div>}
     {liveMode&&<div className="settings-group">
      <h2 className="settings-group-title">豆瓣 / Trakt 观影记录批量导入</h2>
      <div className="settings-card">
       <div className="setting-row">
        <div>
         <h3>导入外部观影历史与评分（CSV / JSON）</h3>
         <p>自动匹配本地片库回填「已看状态、星级评分、短评笔记」。</p>
        </div>
        <div className="actions">
         <label className="button primary" style={{cursor:extImpBusy?'wait':'pointer'}}>
          <Upload size={14}/>{extImpBusy?'导入中…':'选择 CSV / JSON'}
          <input type="file" accept=".csv,.json,text/csv,application/json" hidden disabled={extImpBusy} onChange={e=>{
           const file=e.target.files?.[0];e.target.value='';
           if(!file)return;
           if(file.size>2_400_000){notify('导入文件不能超过 2.4 MB');return;}
           const reader=new FileReader();
           reader.onload=async()=>{
            setExtImpBusy(true);
            try{
             const res=await importLiveExternalHistory(String(reader.result||''));
             notify(`导入完成（解析 ${Number(res.total_parsed??0)} 条）：匹配本地库更新 ${Number(res.matched_updated??0)} 部。`);
            }catch(err){notify(err instanceof Error?err.message:'导入观影记录失败');}
            finally{setExtImpBusy(false);}
           };
           reader.readAsText(file,'utf-8');
          }}/>
         </label>
        </div>
       </div>
      </div>
     </div>}
    </>}

    {!q&&group==='快捷键'&&<>
     <div className="settings-group">
      <h2 className="settings-group-title">播放窗口快捷键</h2>
      <div className="settings-card">
       {mpvShortcuts.map(([action,keys])=><div className="setting-row is-compact-row" key={action}><div><h3>{action}</h3></div><KeyCombo keys={keys}/></div>)}
      </div>
     </div>
     <div className="settings-group">
      <h2 className="settings-group-title">媒体库与全局导航</h2>
      <div className="settings-card">
       {browseShortcuts.map(([action,keys])=><div className="setting-row is-compact-row" key={action}><div><h3>{action}</h3></div><KeyCombo keys={keys}/></div>)}
      </div>
     </div>
    </>}

    {!q&&group==='关于'&&<>
     <div className="settings-about-hero">
      <div>
       <div className="about-mark">AV<span>HUB</span></div>
       <h2>Cinema OS 2.0</h2>
       <p>无损本地桌面影院 · Electron + FastAPI + MPV</p>
      </div>
      <div className="actions">
       {onCheckUpdates&&<Button className="primary" onClick={onCheckUpdates}>检查更新</Button>}
       <Button onClick={()=>void runLiveAppCommand('project-page').catch(err=>notify(err instanceof Error?err.message:'无法打开项目主页'))}><ExternalLink size={14}/>项目主页</Button>
       <Button onClick={()=>setPanelTick(t=>t+1)}><RefreshCw size={14}/></Button>
      </div>
     </div>
     {availableUpdateVersion&&onOpenAvailableUpdate&&<Notice>检测到新版本 <strong>AVHub {availableUpdateVersion}</strong> 已发布。<Button className="primary" onClick={onOpenAvailableUpdate}>查看更新并直接下载</Button></Notice>}
     {setAutoCheckUpdates&&<div className="settings-group">
      <h2 className="settings-group-title">更新偏好</h2>
      <div className="settings-card">
       <div className="setting-row"><div><h3>启动时静默检查更新</h3><p>打开应用后在后台检查一次正式发布，发现新版本仅显示提示徽标，不打扰观影</p></div><input aria-label="启动时静默检查更新" type="checkbox" checked={autoCheckUpdates} onChange={e=>setAutoCheckUpdates(e.target.checked)}/></div>
      </div>
     </div>}
     {diagnostics&&(()=>{
      const build=(diagnostics.build&&typeof diagnostics.build==='object'&&!Array.isArray(diagnostics.build)?diagnostics.build:{}) as Record<string,unknown>;
      const tools=(diagnostics.tools&&typeof diagnostics.tools==='object'&&!Array.isArray(diagnostics.tools)?diagnostics.tools:{}) as Record<string,unknown>;
      const pb=(diagnostics.playback&&typeof diagnostics.playback==='object'&&!Array.isArray(diagnostics.playback)?diagnostics.playback:{}) as Record<string,unknown>;
      return <div className="settings-group">
       <h2 className="settings-group-title">运行环境诊断</h2>
       <div className="settings-card">
        <div className="setting-row is-compact-row"><div><h3>应用版本</h3></div><span className="mono-val">{String(build.version??'未知')} · API {String(build.api_protocol??'-')}</span></div>
        <div className="setting-row is-compact-row"><div><h3>服务构建指纹</h3></div><span className="mono-val">{String(build.build_id??'未知')}</span></div>
        <div className="setting-row is-compact-row"><div><h3>运行模式</h3></div><span className="mono-val">{String(diagnostics.mode??'未知')} · Python {String(diagnostics.python??'-')}</span></div>
        <div className="setting-row is-compact-row"><div><h3>FFmpeg / FFprobe</h3></div><span className="mono-val">{String(tools.ffmpeg??'已检测')} / {String(tools.ffprobe??'已检测')}</span></div>
        <div className="setting-row is-compact-row"><div><h3>临时播放缓存</h3></div><span className="mono-val">{formatBytes(pb.cache_bytes)}</span></div>
        <div className="setting-row is-compact-row"><div><h3>数据目录</h3></div><span className="mono-val">{String(diagnostics.data_dir??'未知')}</span></div>
       </div>
      </div>;
     })()}
    </>}
   </div>
  </section>;
 }

 /* Preview harness layout (preserves all preview Playwright specs) */
 return <><div className="settings-layout"><nav aria-label="设置分组">{previewGroups.map(g=><button key={g} className={group===g?'active':''} onClick={()=>setGroup(g)}>{g}</button>)}</nav><div className="settings-content"><SectionTitle title={group}/>
 {group==='通用'&&<>
  <div className="setting-row"><div><h3>独立预览环境</h3><p>偏好只保存在 cinema-os-v2 命名空间。</p></div><Badge tone="green">PREVIEW</Badge></div>
  <div className="setting-row"><div><h3>界面语言</h3><p>中文优先排版</p></div><span>简体中文</span></div>
  <Notice>未连接正式服务。主媒体库的影片、演员、评分和任务均为合成示例。用户选择的资料在侧栏“只读快照”独立预览。</Notice>
 </>}
 {group==='首页'&&<>{homePinned&&<Notice>当前固定作品：{homePinned}。<Button onClick={onHomeUnpin}>恢复每日精选</Button></Notice>}<div className="setting-row"><div><h3>自动切换精选作品</h3><p>按候选顺序循环展示。</p></div><input type="checkbox" aria-label="自动切换精选作品" checked={homeRotation.enabled} onChange={event=>setHomeRotation(value=>({...value,enabled:event.target.checked}))}/></div><div className="setting-row"><div><h3>自动切换间隔</h3><p>5–120 秒</p></div><label className="rotation-interval"><input type="range" aria-label="精选自动切换间隔" min="5" max="120" step="1" value={homeRotation.seconds} onChange={event=>setHomeRotation(value=>({...value,seconds:Number(event.target.value)}))}/><output>{homeRotation.seconds} 秒</output></label></div><div className="setting-row"><div><h3>精选切换效果</h3><p>淡入叠化或直接切换</p></div><select aria-label="精选切换效果" value={homeRotation.transition} onChange={event=>setHomeRotation(value=>({...value,transition:event.target.value==='none'?'none':'fade'}))}><option value="fade">淡入叠化</option><option value="none">直接切换</option></select></div><div className="setting-row"><div><h3>淡入过渡时长</h3><p>100–1500 毫秒</p></div><label className="rotation-interval"><input type="range" aria-label="精选淡入过渡时长" min="100" max="1500" step="50" disabled={homeRotation.transition==='none'} value={homeRotation.transitionMs} onChange={event=>setHomeRotation(value=>({...value,transitionMs:Number(event.target.value)}))}/><output>{homeRotation.transitionMs} 毫秒</output></label></div><div className="setting-row"><div><h3>鼠标悬停时暂停</h3></div><input type="checkbox" aria-label="鼠标悬停时暂停精选轮播" checked={homeRotation.pauseOnHover} onChange={event=>setHomeRotation(value=>({...value,pauseOnHover:event.target.checked}))}/></div><div className="setting-row"><div><h3>操作精选按钮时暂停</h3></div><input type="checkbox" aria-label="焦点位于精选区域时暂停轮播" checked={homeRotation.pauseOnFocus} onChange={event=>setHomeRotation(value=>({...value,pauseOnFocus:event.target.checked}))}/></div><Button onClick={()=>setHomeRotation({...homeRotationDefaults})}>恢复轮播默认设置</Button></>}
 {group==='外观'&&<><div className="setting-row"><div><h3>界面主题</h3><p>8 款深色影院与浅色美术馆主题</p></div><select aria-label="界面主题" value={theme} onChange={e=>setTheme(e.target.value)}>{THEMES.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></div><div className="setting-row"><div><h3>减少动画</h3><p>同时尊重系统 prefers-reduced-motion。</p></div><input aria-label="减少动画" type="checkbox" checked={reduced} onChange={e=>setReduced(e.target.checked)}/></div><div className="theme-swatch"><i/><i/><i/><i/></div></>}
 {(group==='媒体库'||group==='性能')&&<>
  <div className="setting-row"><div><h3>合成目录规模</h3><p>重新生成独立示例，不读取视频。当前个人预览状态会重置。</p></div><select aria-label="合成目录规模" value={count} onChange={e=>setCount(Number(e.target.value))}>{[100,500,1000,5000].map(n=><option key={n}>{n}</option>)}</select></div>
  <Notice>媒体墙每页最多 48 个卡片，图片懒加载。不会一次向 DOM 插入全部 5000 项。</Notice>
 </>}
 {group==='播放'&&<>
  <label>模拟播放器模式<select aria-label="模拟播放器默认模式" value={playback.engine} onChange={event=>playback.setEngine(event.target.value)}><option value="embedded">D3D11 内嵌布局模拟</option><option value="independent">独立 MPV 控制台模拟</option></select></label>
  <div className="setting-row"><div><h3>模拟自动下一部</h3><p>计时结束后按队列切换；不启动真实播放。</p></div><input aria-label="模拟自动下一部" type="checkbox" checked={playback.autoNext} onChange={event=>playback.setAutoNext(event.target.checked)}/></div>
  <div className="setting-row"><div><h3>继续上次进度</h3><p>演示偏好</p></div><input aria-label="继续上次进度" type="checkbox" checked={playback.resume} onChange={e=>playback.setResume(e.target.checked)}/></div>
  <div className="setting-row"><div><h3>鼠标侧键跳播模拟</h3><p>在模拟视频区域使用侧键改变演示进度。</p></div><input aria-label="鼠标侧键跳播模拟" type="checkbox" checked={playback.mouseSeek} onChange={event=>playback.setMouseSeek(event.target.checked)}/></div>
  <label>截图目录标签<input aria-label="截图目录标签" maxLength={200} value={playback.screenshotFolder} onChange={event=>playback.setScreenshotFolder(event.target.value)}/></label>
  <label>播放质量策略<select value={quality} onChange={e=>setQuality(e.target.value)}><option value="original">原始质量 · 禁止有损转换</option><option value="compatibility" disabled>有损兼容播放 · 尚未接入</option></select></label>
  <Notice>不存在自动有损降级。预览不启动 MPV / FFmpeg，也不解码真实视频。</Notice>
 </>}
 {group==='字幕'&&<><label>字幕大小 · {playback.subtitleSize}px<input aria-label="字幕大小" type="range" min="20" max="42" value={playback.subtitleSize} onChange={e=>playback.setSubtitleSize(Number(e.target.value))}/></label><div className="subtitle-sample" style={{fontSize:playback.subtitleSize}}>光影之间，故事继续。<small>字幕外观演示</small></div></>}
 {group==='隐私'&&<div className="setting-row"><div><h3>JAV 隐私展示</h3><p>即时隐藏作品标题和编号、模糊封面；元数据保持完整。</p></div><input aria-label="JAV 隐私展示" type="checkbox" checked={privacy} onChange={e=>setPrivacy(e.target.checked)}/></div>}
 {(group==='JAV 刮削'||group==='通用影视刮削')&&<><Notice>来源未接入。下面展示未来契约范围，不代表站点已可用。</Notice><div className="tag-row">{(group==='JAV 刮削'?['DMM','FC2','JavBus','JavDB','MGStage','AVBase']:['TMDB','Local NFO','本地图片','人工编辑']).map(p=><Badge key={p}>{p} · 规划</Badge>)}</div><div className="panel"><h3>人工字段优先</h3><p>来源原始记录与用户覆盖值分离，重新刮削不会覆盖人工值。候选必须核对身份。</p></div></>}
 {group==='代理与网络'&&<><Notice>仅保存本页演示值，不发送请求，不改变系统代理。</Notice><label>演示代理地址<input aria-label="演示代理地址" placeholder="http://127.0.0.1:7890" value={proxy} onChange={e=>setProxy(e.target.value)}/></label><Button onClick={()=>{setSavedProxy(proxy);notify('演示代理偏好已保存于当前预览状态。');}}>保存演示值</Button><p>当前演示值：{savedProxy||'未设置'}</p></>}
 {group==='图片处理'&&<><Notice>示例图片包含原创 SVG 与生成的场景图片。只读快照可展示用户明确选择的本地图片；裁切、翻译、图片下载后端尚未接入。</Notice><p>完整封面、竖版海报、横幅与剧照拥有独立字段，不用裁切海报替代原图存档。</p></>}
 {group==='存储与缓存'&&<><label>模拟缓存容量 · {capacity} MB<input type="range" min="512" max="8192" step="512" value={capacity} onChange={e=>setCapacity(Number(e.target.value))}/></label><Notice>演示容量设置，不读取磁盘。实际清理须由具有缓存归属与活跃读取保护的服务执行。</Notice></>}
 {group==='快捷键'&&<dl className="facts"><div><dt>搜索</dt><dd>Ctrl / Cmd + K</dd></div><div><dt>关闭对话框</dt><dd>Escape</dd></div><div><dt>模拟播放 / 暂停</dt><dd>Space（非表单控件）</dd></div><div><dt>模拟跳播</dt><dd>← / →</dd></div><div><dt>键盘导航</dt><dd>Tab / Shift + Tab</dd></div></dl>}
 {group==='任务与日志'&&<><Notice>任务只通过显式控件推进；最多保留 100 个演示任务、每项最近 20 条日志。</Notice><p>在刮削中心创建批次、查看单项进度、注入失败和重试。</p></>}
 {group==='数据备份'&&<><Notice>媒体管理提供模拟备份与恢复确认。尚未接入正式备份引擎。</Notice><p>恢复备份后必须重新授权目录整理；备份不包含原视频。</p></>}
 {group==='关于'&&<><div className="about-mark">AV<span>HUB</span></div><h2>Cinema OS 2.0</h2><p>独立的新一代桌面媒体操作界面</p><Badge tone="amber">C0–C5 UI PREVIEW</Badge><p>原创抽象视觉 / 合成元数据 / React + Electron</p><Notice>C6 真实刮削与 C7 正式整合不在本轮范围。</Notice></>}
 <PreviewDesktopTools group={group} count={count}/>
 </div></div></>;
}
