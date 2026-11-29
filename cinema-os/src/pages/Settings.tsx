import {useEffect,useState,type Dispatch,type SetStateAction} from 'react';
import {homeRotationDefaults,type HomeRotation} from '../hooks/useHomeRotation';
import type {PlaybackPreferences} from '../hooks/usePlaybackPreferences';
import {chooseLiveFolder,cleanupLiveStorage,getLiveDataLocation,getLiveDiagnostics,getLiveFailedThumbnails,getLivePreferences,getLiveScreenshotSettings,getLiveStorage,getLiveThumbnailStatus,retryLiveThumbnail,runLiveAppCommand,saveLivePreferences,saveLiveScreenshotSettings,toggleLiveThumbnails} from '../services/LiveCatalog';
import {PreviewDesktopTools} from './PreviewDesktopTools';
import {Badge,Button,Empty,Notice,SectionTitle} from '../components/ui';

const liveGroups=['通用与外观','首页','播放','字幕','快捷键','媒体库与封面','存储与缓存','数据备份','诊断与关于'];
const previewGroups=['通用','外观','首页','媒体库','播放','字幕','JAV 刮削','通用影视刮削','代理与网络','图片处理','存储与缓存','隐私','快捷键','性能','任务与日志','数据备份','关于'];
const formatBytes=(bytes:unknown)=>typeof bytes==='number'&&Number.isFinite(bytes)?(bytes>=1024*1024*1024?`${(bytes/1024/1024/1024).toFixed(2)} GB`:`${(bytes/1024/1024).toFixed(1)} MB`):'未知';

export function Settings({liveMode=false,onExportBackup,onRestoreBackup,onCheckUpdates,playback,homePinned,onHomeUnpin,homeRotation,setHomeRotation,theme,setTheme,privacy,setPrivacy,reduced,setReduced,count,setCount,notify}:{liveMode?:boolean;onExportBackup?:(full:boolean)=>void;onRestoreBackup?:()=>void;onCheckUpdates?:()=>void;playback:PlaybackPreferences;homePinned:string;onHomeUnpin:()=>void;homeRotation:HomeRotation;setHomeRotation:Dispatch<SetStateAction<HomeRotation>>;theme:string;setTheme:(s:string)=>void;privacy:boolean;setPrivacy:(b:boolean)=>void;reduced:boolean;setReduced:(b:boolean)=>void;count:number;setCount:(n:number)=>void;notify:(s:string)=>void}){
 const groups=liveMode?liveGroups:previewGroups;
 const [group,setGroup]=useState(groups[0]),[groupFilter,setGroupFilter]=useState(''),[capacity,setCapacity]=useState(2048),[proxy,setProxy]=useState(''),[savedProxy,setSavedProxy]=useState(''),[quality,setQuality]=useState('original');
 const [liveBusy,setLiveBusy]=useState(false);
 const [dataLoc,setDataLoc]=useState<{current:string;default:string;next:string;locked:boolean}|null>(null);
 const [storageInfo,setStorageInfo]=useState<Record<string,unknown>|null>(null);
 const [thumbStatus,setThumbStatus]=useState<Record<string,unknown>|null>(null);
 const [failedThumbs,setFailedThumbs]=useState<{id:number;title:string;reason:string}[]>([]);
 const [diagnostics,setDiagnostics]=useState<Record<string,unknown>|null>(null);
 const [serverPrefs,setServerPrefs]=useState<{mouseSeekSeconds:number;autoNext:boolean;queueScope:'directory'|'series';mpvSeekPolicy:'exact'|'fast'|'smart';subtitleSize:22|26|30|34|38;subtitleColor:'#ffffff'|'#ffe38a'|'#9de7ff';subtitleBg:number;screenshotDir:string;screenshotEffective:string;loaded:boolean}>({mouseSeekSeconds:5,autoNext:true,queueScope:'directory',mpvSeekPolicy:'fast',subtitleSize:30,subtitleColor:'#ffffff',subtitleBg:0.65,screenshotDir:'',screenshotEffective:'',loaded:false});
 const [panelTick,setPanelTick]=useState(0);

 useEffect(()=>{
  if(!groups.includes(group))setGroup(groups[0]);
 },[liveMode]);

 useEffect(()=>{
  if(!liveMode)return;
  const controller=new AbortController();
  if(group==='存储与缓存'){
   void getLiveDataLocation().then(setDataLoc).catch(()=>{});
   void getLiveStorage(controller.signal).then(setStorageInfo).catch(()=>{});
  }else if(group==='媒体库与封面'){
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
  }else if(group==='诊断与关于'){
   void getLiveDiagnostics(controller.signal).then(setDiagnostics).catch(()=>{});
  }else if(group==='播放'||group==='字幕'){
   void Promise.all([getLivePreferences(controller.signal),getLiveScreenshotSettings(controller.signal).catch(()=>null)]).then(([raw,shot])=>{
    const vals=raw.values&&typeof raw.values==='object'&&!Array.isArray(raw.values)?raw.values as Record<string,unknown>:{};
    const sec=typeof vals.mouseSeekSeconds==='number'&&Number.isFinite(vals.mouseSeekSeconds)?vals.mouseSeekSeconds:5;
    const auto=vals.autoNext!==false;
    const scope=vals.queueScope==='series'?'series':'directory';
    const seek=vals.mpvSeekPolicy==='exact'||vals.mpvSeekPolicy==='smart'?vals.mpvSeekPolicy:'fast';
    const sub=vals.subtitleAppearance&&typeof vals.subtitleAppearance==='object'&&!Array.isArray(vals.subtitleAppearance)?vals.subtitleAppearance as Record<string,unknown>:{};
    const subSize=([22,26,30,34,38] as const).includes(sub.size as 22|26|30|34|38)?(sub.size as 22|26|30|34|38):30;
    const subColor=(['#ffffff','#ffe38a','#9de7ff'] as const).includes(sub.color as '#ffffff'|'#ffe38a'|'#9de7ff')?(sub.color as '#ffffff'|'#ffe38a'|'#9de7ff'):'#ffffff';
    const subBg=typeof sub.background==='number'&&Number.isFinite(sub.background)?Math.max(0,Math.min(0.85,sub.background)):0.65;
    const sDir=shot&&typeof shot.directory==='string'?shot.directory:'';
    const sEff=shot&&typeof shot.effective_directory==='string'?shot.effective_directory:shot&&typeof shot.default_directory==='string'?shot.default_directory:'';
    setServerPrefs({mouseSeekSeconds:sec,autoNext:auto,queueScope:scope,mpvSeekPolicy:seek,subtitleSize:subSize,subtitleColor:subColor,subtitleBg:subBg,screenshotDir:sDir,screenshotEffective:sEff,loaded:true});
   }).catch(()=>{});
  }
  return ()=>controller.abort();
 },[liveMode,group,panelTick]);

 const saveLivePlaybackPref=async(patch:Record<string,unknown>,nextState:Partial<typeof serverPrefs>)=>{
  setLiveBusy(true);
  try{
   await saveLivePreferences(patch);
   setServerPrefs(prev=>({...prev,...nextState,loaded:true}));
   notify('播放偏好已保存到本地服务。');
  }catch(err){notify(err instanceof Error?err.message:'保存播放偏好失败');}
  finally{setLiveBusy(false);}
 };
 const saveMouseSeek=async(seconds:number)=>{
  const clamped=Math.max(1,Math.min(120,Math.round(seconds)));
  await saveLivePlaybackPref({mouseSeekSeconds:clamped},{mouseSeekSeconds:clamped});
 };

 const groupKeywords:Record<string,string>={'通用与外观':'主题 暗黑 亮色 动画 隐私 语言','首页':'轮播 精选 过渡 悬停 固定','播放':'连播 跳播 截图 侧键 mpv 进度 画质','字幕':'字号 颜色 背景 样式','快捷键':'键盘 旋转 缩放 截图','媒体库与封面':'抽帧 失败 重试 缩略图','存储与缓存':'数据目录 缓存 清理 空间','数据备份':'导出 恢复 备份','诊断与关于':'版本 更新 日志 诊断'};
 const visibleGroups=groupFilter.trim()?groups.filter(g=>g.includes(groupFilter.trim())||(groupKeywords[g]??'').toLowerCase().includes(groupFilter.trim().toLowerCase())):groups;

 return <><div className="settings-layout"><nav aria-label="设置分组"><input className="settings-search" aria-label="筛选设置分组" placeholder="筛选设置…" value={groupFilter} onChange={e=>setGroupFilter(e.target.value)}/>{visibleGroups.map(g=><button key={g} className={group===g?'active':''} onClick={()=>setGroup(g)}>{g}</button>)}</nav><div className="settings-content"><SectionTitle title={group}/>
 {(group==='通用'||group==='通用与外观')&&<>
  <div className="setting-row"><div><h3>{liveMode?'本地实时媒体库':'独立预览环境'}</h3><p>{liveMode?'已连接本地 AVHub 服务，媒体与播放偏好实时保存。':'偏好只保存在 cinema-os-v2 命名空间。'}</p></div><Badge tone="green">{liveMode?'LIVE':'PREVIEW'}</Badge></div>
  <div className="setting-row"><div><h3>界面语言</h3><p>中文优先排版</p></div><span>简体中文</span></div>
  {liveMode&&<>
   <div className="setting-row"><div><h3>界面主题</h3><p>石墨夜色 / 温暖纸色</p></div><select aria-label="界面主题" value={theme} onChange={e=>setTheme(e.target.value)}><option value="dark">石墨夜色</option><option value="light">温暖纸色</option></select></div>
   <div className="setting-row"><div><h3>减少动画</h3><p>同时尊重系统 prefers-reduced-motion。</p></div><input aria-label="减少动画" type="checkbox" checked={reduced} onChange={e=>setReduced(e.target.checked)}/></div>
   <div className="setting-row"><div><h3>JAV 隐私展示</h3><p>即时隐藏作品标题和编号、模糊封面；元数据保持完整。</p></div><input aria-label="JAV 隐私展示" type="checkbox" checked={privacy} onChange={e=>setPrivacy(e.target.checked)}/></div>
  </>}
  {!liveMode&&<Notice>未连接正式服务。主媒体库的影片、演员、评分和任务均为合成示例。用户选择的资料在侧栏“只读快照”独立预览。</Notice>}
 </>}
 {group==='首页'&&<>{homePinned&&<Notice>当前固定作品：{homePinned}。固定期间暂停轮播。<Button onClick={onHomeUnpin}>恢复每日精选</Button></Notice>}<div className="setting-row"><div><h3>自动切换精选作品</h3><p>首页按候选顺序循环展示，不自动播放视频。</p></div><input type="checkbox" aria-label="自动切换精选作品" checked={homeRotation.enabled} onChange={event=>setHomeRotation(value=>({...value,enabled:event.target.checked}))}/></div><div className="setting-row"><div><h3>自动切换间隔</h3><p>5–120 秒；手动切换后重新计时。</p></div><label className="rotation-interval"><input type="range" aria-label="精选自动切换间隔" min="5" max="120" step="1" value={homeRotation.seconds} onChange={event=>setHomeRotation(value=>({...value,seconds:Number(event.target.value)}))}/><output>{homeRotation.seconds} 秒</output></label></div><div className="setting-row"><div><h3>精选切换效果</h3><p>淡入叠化或直接切换；减少动画优先使用直接切换。</p></div><select aria-label="精选切换效果" value={homeRotation.transition} onChange={event=>setHomeRotation(value=>({...value,transition:event.target.value==='none'?'none':'fade'}))}><option value="fade">淡入叠化</option><option value="none">直接切换</option></select></div><div className="setting-row"><div><h3>淡入过渡时长</h3><p>100–1500 毫秒；过渡完成后开始下一轮展示计时。</p></div><label className="rotation-interval"><input type="range" aria-label="精选淡入过渡时长" min="100" max="1500" step="50" disabled={homeRotation.transition==='none'} value={homeRotation.transitionMs} onChange={event=>setHomeRotation(value=>({...value,transitionMs:Number(event.target.value)}))}/><output>{homeRotation.transitionMs} 毫秒</output></label></div><div className="setting-row"><div><h3>鼠标悬停时暂停</h3><p>移出精选画面后，重新计时。</p></div><input type="checkbox" aria-label="鼠标悬停时暂停精选轮播" checked={homeRotation.pauseOnHover} onChange={event=>setHomeRotation(value=>({...value,pauseOnHover:event.target.checked}))}/></div><div className="setting-row"><div><h3>操作精选按钮时暂停</h3><p>焦点离开精选区域后，重新计时。</p></div><input type="checkbox" aria-label="焦点位于精选区域时暂停轮播" checked={homeRotation.pauseOnFocus} onChange={event=>setHomeRotation(value=>({...value,pauseOnFocus:event.target.checked}))}/></div><Notice>固定作品或只有一部候选时不轮播。切离首页、滚动离开主画面、打开弹窗或窗口失焦时暂停，返回后重新计时。偏好自动保存。</Notice><Button onClick={()=>setHomeRotation({...homeRotationDefaults})}>恢复轮播默认设置</Button></>}
 {group==='外观'&&<><div className="setting-row"><div><h3>界面主题</h3><p>石墨夜色 / 温暖纸色</p></div><select aria-label="界面主题" value={theme} onChange={e=>setTheme(e.target.value)}><option value="dark">石墨夜色</option><option value="light">温暖纸色</option></select></div><div className="setting-row"><div><h3>减少动画</h3><p>同时尊重系统 prefers-reduced-motion。</p></div><input aria-label="减少动画" type="checkbox" checked={reduced} onChange={e=>setReduced(e.target.checked)}/></div><div className="theme-swatch"><i/><i/><i/><i/></div></>}
 {(group==='媒体库'||group==='性能'||group==='媒体库与封面')&&<>
  {!liveMode&&<div className="setting-row"><div><h3>合成目录规模</h3><p>重新生成独立示例，不读取视频。当前个人预览状态会重置。</p></div><select aria-label="合成目录规模" value={count} onChange={e=>setCount(Number(e.target.value))}>{[100,500,1000,5000].map(n=><option key={n}>{n}</option>)}</select></div>}
  {liveMode&&<>
   <div className="setting-row">
    <div><h3>后台封面抽帧队列</h3><p>{thumbStatus?`状态：${thumbStatus.paused?'已暂停':'运行中'} · 待处理 ${Number(thumbStatus.pending??0)} · 失败 ${Number(thumbStatus.failed??0)}`:'正在读取封面任务状态…'}</p></div>
    <div className="actions">
     <Button disabled={liveBusy||!thumbStatus} onClick={async()=>{setLiveBusy(true);try{setThumbStatus(await toggleLiveThumbnails(Boolean(thumbStatus?.paused)));notify(thumbStatus?.paused?'已恢复后台封面任务。':'已暂停后台封面任务。');}catch(err){notify(err instanceof Error?err.message:'操作失败');}finally{setLiveBusy(false);}}}>{thumbStatus?.paused?'恢复封面任务':'暂停封面任务'}</Button>
     <Button disabled={liveBusy} onClick={()=>setPanelTick(t=>t+1)}>刷新状态</Button>
    </div>
   </div>
   {failedThumbs.length>0?<div className="stack"><h3>失败封面列表（最近 {failedThumbs.length} 项）</h3>{failedThumbs.map(item=><div className="work-row" key={item.id}><div className="grow"><strong>{item.title}</strong><p>{item.reason}</p></div><Button disabled={liveBusy} onClick={async()=>{setLiveBusy(true);try{await retryLiveThumbnail(item.id);notify(`已提交「${item.title}」封面重试。`);setPanelTick(t=>t+1);}catch(err){notify(err instanceof Error?err.message:'重试失败');}finally{setLiveBusy(false);}}}>重试抽帧</Button></div>)}</div>:<Notice>当前没有失败的封面任务。</Notice>}
  </>}
  <Notice>媒体墙每页最多 48 个卡片，图片懒加载。{liveMode?'大库分页由本地服务按页查询；原生抽帧默认 480px，详情与首页高清帧按需最高 1920px。':'不会一次向 DOM 插入全部 5000 项。'}</Notice>
 </>}
 {group==='播放'&&<>
  {!liveMode&&<label>模拟播放器模式<select aria-label="模拟播放器默认模式" value={playback.engine} onChange={event=>playback.setEngine(event.target.value)}><option value="embedded">D3D11 内嵌布局模拟</option><option value="independent">独立 MPV 控制台模拟</option></select></label>}
  <div className="setting-row"><div><h3>{liveMode?'自动播放下一个视频':'模拟自动下一部'}</h3><p>{liveMode?'当前视频播完后自动切换到同目录或同剧集的下一个视频。':'计时结束后按队列切换；不启动真实播放。'}</p></div><input aria-label={liveMode?'自动播放下一个视频':'模拟自动下一部'} type="checkbox" checked={liveMode?serverPrefs.autoNext:playback.autoNext} disabled={liveMode&&liveBusy} onChange={event=>{if(liveMode)void saveLivePlaybackPref({autoNext:event.target.checked},{autoNext:event.target.checked});else playback.setAutoNext(event.target.checked);}}/></div>
  {liveMode&&serverPrefs.loaded&&<div className="setting-row"><div><h3>连播切换范围</h3><p>上一个 / 下一个及自动连播的排序范围。</p></div><select aria-label="连播切换范围" value={serverPrefs.queueScope} disabled={liveBusy} onChange={event=>{const scope=event.target.value==='series'?'series':'directory';void saveLivePlaybackPref({queueScope:scope},{queueScope:scope});}}><option value="directory">同目录视频</option><option value="series">同剧集剧集</option></select></div>}
  <div className="setting-row"><div><h3>继续上次进度</h3><p>{liveMode?'下次打开自动从上次位置继续播放':'演示偏好'}</p></div><input aria-label="继续上次进度" type="checkbox" checked={playback.resume} onChange={e=>playback.setResume(e.target.checked)}/></div>
  {liveMode&&serverPrefs.loaded&&<>
   <div className="setting-row"><div><h3>跳播模式</h3><p>控制独立 MPV 窗口拖动进度条与快进时的定位策略。</p></div><select aria-label="跳播模式" value={serverPrefs.mpvSeekPolicy} disabled={liveBusy} onChange={event=>{const policy=event.target.value==='exact'||event.target.value==='smart'?event.target.value:'fast';void saveLivePlaybackPref({mpvSeekPolicy:policy},{mpvSeekPolicy:policy});}}><option value="fast">快速（关键帧）</option><option value="smart">智能（自动平衡）</option><option value="exact">精确（逐帧定位）</option></select></div>
   <div className="setting-row"><div><h3>鼠标侧键跳播步长（秒）</h3><p>同步到 AVHub 本地播放偏好（1–120 秒）。</p></div><div className="actions"><input aria-label="侧键跳播步长" type="number" min={1} max={120} value={serverPrefs.mouseSeekSeconds} onChange={e=>setServerPrefs(s=>({...s,mouseSeekSeconds:Number(e.target.value)||5}))}/><Button disabled={liveBusy} onClick={()=>void saveMouseSeek(serverPrefs.mouseSeekSeconds)}>保存步长</Button></div></div>
   <div className="setting-row"><div><h3>截图保存目录（快捷键 C）</h3><p>{serverPrefs.screenshotDir||serverPrefs.screenshotEffective||'默认应用截图目录'}</p></div><div className="actions"><Button disabled={liveBusy} onClick={async()=>{setLiveBusy(true);try{const picked=await chooseLiveFolder('screenshots');if(picked){const saved=await saveLiveScreenshotSettings(picked);setServerPrefs(prev=>({...prev,screenshotDir:typeof saved.directory==='string'?saved.directory:picked,screenshotEffective:typeof saved.effective_directory==='string'?saved.effective_directory:picked}));notify('截图保存目录已更新。');}}catch(err){notify(err instanceof Error?err.message:'保存截图目录失败');}finally{setLiveBusy(false);}}}>选择目录</Button>{serverPrefs.screenshotDir&&<Button disabled={liveBusy} onClick={async()=>{setLiveBusy(true);try{const saved=await saveLiveScreenshotSettings('');setServerPrefs(prev=>({...prev,screenshotDir:'',screenshotEffective:typeof saved.effective_directory==='string'?saved.effective_directory:typeof saved.default_directory==='string'?saved.default_directory:''}));notify('已恢复默认截图目录。');}catch(err){notify(err instanceof Error?err.message:'恢复默认截图目录失败');}finally{setLiveBusy(false);}}}>恢复默认</Button>}</div></div>
  </>}
  {!liveMode&&<><div className="setting-row"><div><h3>鼠标侧键跳播模拟</h3><p>在模拟视频区域使用侧键改变演示进度。</p></div><input aria-label="鼠标侧键跳播模拟" type="checkbox" checked={playback.mouseSeek} onChange={event=>playback.setMouseSeek(event.target.checked)}/></div><label>截图目录标签<input aria-label="截图目录标签" maxLength={200} value={playback.screenshotFolder} onChange={event=>playback.setScreenshotFolder(event.target.value)}/></label></>}
  <label>播放质量策略<select value={quality} onChange={e=>setQuality(e.target.value)}><option value="original">原始质量 · 禁止有损转换</option><option value="compatibility" disabled>有损兼容播放 · 尚未接入，需单独确认</option></select></label>
  <Notice>{liveMode?'默认以原始文件直出播放（独立 MPV 无损引擎），不进行有损转码或降低画质。':'不存在自动有损降级。预览不启动 MPV / FFmpeg，也不解码真实视频。'}</Notice>
 </>}
 {group==='字幕'&&(liveMode?<>
  <div className="setting-row"><div><h3>字幕字号</h3><p>应用于独立 MPV 窗口外挂与软字幕（下次启动播放生效）。</p></div><select aria-label="字幕字号" value={serverPrefs.subtitleSize} disabled={liveBusy} onChange={e=>{const size=Number(e.target.value) as 22|26|30|34|38;void saveLivePlaybackPref({subtitleAppearance:{size,color:serverPrefs.subtitleColor,background:serverPrefs.subtitleBg}},{subtitleSize:size});}}>{([22,26,30,34,38] as const).map(s=><option key={s} value={s}>{s}px</option>)}</select></div>
  <div className="setting-row"><div><h3>字幕颜色</h3><p>选择高对比度字幕前景色。</p></div><select aria-label="字幕颜色" value={serverPrefs.subtitleColor} disabled={liveBusy} onChange={e=>{const color=e.target.value as '#ffffff'|'#ffe38a'|'#9de7ff';void saveLivePlaybackPref({subtitleAppearance:{size:serverPrefs.subtitleSize,color,background:serverPrefs.subtitleBg}},{subtitleColor:color});}}><option value="#ffffff">纯净白</option><option value="#ffe38a">暖黄色</option><option value="#9de7ff">浅蓝色</option></select></div>
  <div className="setting-row"><div><h3>字幕背景不透明度 · {Math.round(serverPrefs.subtitleBg*100)}%</h3><p>0% 为无底色，最高 85%。</p></div><input aria-label="字幕背景不透明度" type="range" min="0" max="0.85" step="0.05" disabled={liveBusy} value={serverPrefs.subtitleBg} onChange={e=>setServerPrefs(prev=>({...prev,subtitleBg:Number(e.target.value)}))} onMouseUp={()=>void saveLivePlaybackPref({subtitleAppearance:{size:serverPrefs.subtitleSize,color:serverPrefs.subtitleColor,background:serverPrefs.subtitleBg}},{})} onTouchEnd={()=>void saveLivePlaybackPref({subtitleAppearance:{size:serverPrefs.subtitleSize,color:serverPrefs.subtitleColor,background:serverPrefs.subtitleBg}},{})}/></div>
  <div className="subtitle-sample" style={{fontSize:serverPrefs.subtitleSize,color:serverPrefs.subtitleColor,background:`rgba(12,14,18,${serverPrefs.subtitleBg})`}}>光影之间，故事继续。<small>独立 MPV 字幕外观预览</small></div>
 </>:<><label>字幕大小 · {playback.subtitleSize}px<input aria-label="字幕大小" type="range" min="20" max="42" value={playback.subtitleSize} onChange={e=>playback.setSubtitleSize(Number(e.target.value))}/></label><div className="subtitle-sample" style={{fontSize:playback.subtitleSize}}>光影之间，故事继续。<small>字幕外观演示</small></div></>)}
 {group==='隐私'&&<div className="setting-row"><div><h3>JAV 隐私展示</h3><p>即时隐藏作品标题和编号、模糊封面；元数据保持完整。</p></div><input aria-label="JAV 隐私展示" type="checkbox" checked={privacy} onChange={e=>setPrivacy(e.target.checked)}/></div>}
 {(group==='JAV 刮削'||group==='通用影视刮削')&&<><Notice>来源未接入。下面展示未来契约范围，不代表站点已可用。</Notice><div className="tag-row">{(group==='JAV 刮削'?['DMM','FC2','JavBus','JavDB','MGStage','AVBase']:['TMDB','Local NFO','本地图片','人工编辑']).map(p=><Badge key={p}>{p} · 规划</Badge>)}</div><div className="panel"><h3>人工字段优先</h3><p>来源原始记录与用户覆盖值分离，重新刮削不会覆盖人工值。候选必须核对身份。</p></div></>}
 {group==='代理与网络'&&<><Notice>仅保存本页演示值，不发送请求，不改变系统代理。</Notice><label>演示代理地址<input aria-label="演示代理地址" placeholder="http://127.0.0.1:7890" value={proxy} onChange={e=>setProxy(e.target.value)}/></label><Button onClick={()=>{setSavedProxy(proxy);notify('演示代理偏好已保存于当前预览状态。');}}>保存演示值</Button><p>当前演示值：{savedProxy||'未设置'}</p></>}
 {group==='图片处理'&&<><Notice>示例图片包含原创 SVG 与生成的场景图片。只读快照可展示用户明确选择的本地图片；裁切、翻译、图片下载后端尚未接入。</Notice><p>完整封面、竖版海报、横幅与剧照拥有独立字段，不用裁切海报替代原图存档。</p></>}
 {group==='存储与缓存'&&<>{liveMode?<>
  {dataLoc&&<div className="setting-row"><div><h3>应用数据目录</h3><p>{dataLoc.current}</p></div><Button onClick={()=>void runLiveAppCommand('data-folder').catch(err=>notify(err instanceof Error?err.message:'无法打开数据目录'))}>打开数据目录</Button></div>}
  {storageInfo?(()=>{
   const cats=(storageInfo.categories&&typeof storageInfo.categories==='object'&&!Array.isArray(storageInfo.categories)?storageInfo.categories:{}) as Record<string,{bytes?:number;files?:number}>;
   const cleanup=(storageInfo.cleanup&&typeof storageInfo.cleanup==='object'&&!Array.isArray(storageInfo.cleanup)?storageInfo.cleanup:null) as {files?:number;bytes?:number;token?:string;rollback_days?:number|null;protected_note?:string}|null;
   return <>
    <dl className="facts">
     <div><dt>应用数据合计</dt><dd>{formatBytes(storageInfo.total_bytes)}</dd></div>
     <div><dt>媒体库数据库</dt><dd>{formatBytes(cats.database?.bytes)}</dd></div>
     <div><dt>视频缩略图</dt><dd>{formatBytes(cats.thumbnails?.bytes)}</dd></div>
     <div><dt>手动封面</dt><dd>{formatBytes(cats.covers?.bytes)}</dd></div>
     <div><dt>无损播放副本</dt><dd>{formatBytes(cats['native-cache']?.bytes)}</dd></div>
     <div><dt>备份与暂存</dt><dd>{formatBytes(cats.backups?.bytes)}</dd></div>
    </dl>
    {cleanup&&<p>可安全清理 {cleanup.files??0} 个应用文件（约 {formatBytes(cleanup.bytes)}）{cleanup.protected_note?` · ${cleanup.protected_note}`:''}</p>}
    <div className="actions">
     <Button className="primary" disabled={liveBusy||!cleanup?.token||!cleanup?.files} onClick={async()=>{if(!cleanup?.token)return;setLiveBusy(true);try{const res=await cleanupLiveStorage({token:cleanup.token,rollback_days:cleanup.rollback_days??null});notify(`已清理 ${Number(res.removed??0)} 个文件，释放约 ${formatBytes(res.freed_bytes)}。`);setPanelTick(t=>t+1);}catch(err){notify(err instanceof Error?err.message:'清理缓存失败');}finally{setLiveBusy(false);}}}>清理可回收缓存</Button>
     <Button disabled={liveBusy} onClick={()=>setPanelTick(t=>t+1)}>刷新统计</Button>
    </div>
   </>;
  })():<Notice>正在读取存储统计…</Notice>}
  <Notice>所有衍生缓存归属应用数据目录，清理过程受活跃读取与播放保护，不会触碰原始视频文件。</Notice>
 </>:<><label>模拟缓存容量 · {capacity} MB<input type="range" min="512" max="8192" step="512" value={capacity} onChange={e=>setCapacity(Number(e.target.value))}/></label><Notice>演示容量设置，不读取磁盘。实际清理须由具有缓存归属与活跃读取保护的服务执行。</Notice></>}</>}
 {group==='快捷键'&&(liveMode?<>
  <Notice>播放快捷键在独立 MPV 播放窗口获得焦点时生效；浏览快捷键在主界面生效。</Notice>
  <dl className="facts">
   <div><dt>播放 / 暂停</dt><dd>Space / K / 右键</dd></div>
   <div><dt>快退 / 快进 5 秒</dt><dd>← / →</dd></div>
   <div><dt>快退 / 快进 10 秒</dt><dd>J / L</dd></div>
   <div><dt>鼠标侧键跳播</dt><dd>侧键后退 / 前进</dd></div>
   <div><dt>音量调节 / 静音</dt><dd>↑ / ↓ / 滚轮 / M</dd></div>
   <div><dt>旋转画面</dt><dd>R（顺时针）/ Shift + R（逆时针）</dd></div>
   <div><dt>画面缩放与还原</dt><dd>Ctrl + 滚轮 / + / - / 0（还原）</dd></div>
   <div><dt>缩放后平移画面</dt><dd>按住画面左键拖动</dd></div>
   <div><dt>上一条 / 下一条</dt><dd>PageUp / PageDown</dd></div>
   <div><dt>原分辨率截图</dt><dd>C</dd></div>
   <div><dt>全屏 / 显示字幕 / 关闭</dt><dd>F（或双击画面）/ V / Q</dd></div>
   <div><dt>媒体库搜索与返回</dt><dd>Ctrl + K / / / Alt + ← / Esc</dd></div>
  </dl>
 </>:<dl className="facts"><div><dt>搜索</dt><dd>Ctrl / Cmd + K</dd></div><div><dt>关闭对话框</dt><dd>Escape</dd></div><div><dt>模拟播放 / 暂停</dt><dd>Space（非表单控件）</dd></div><div><dt>模拟跳播</dt><dd>← / →</dd></div><div><dt>键盘导航</dt><dd>Tab / Shift + Tab</dd></div></dl>)}
 {group==='任务与日志'&&<><Notice>任务只通过显式控件推进；最多保留 100 个演示任务、每项最近 20 条日志。</Notice><p>在刮削中心创建批次、查看单项进度、注入失败和重试。</p></>}
 {group==='数据备份'&&<>{liveMode&&onExportBackup?<><div className="actions"><Button className="primary" onClick={()=>onExportBackup(false)}>导出数据库备份 (.db)</Button><Button onClick={()=>onExportBackup(true)}>导出完整备份 (.zip，含封面)</Button>{onRestoreBackup&&<Button onClick={onRestoreBackup}>从备份恢复</Button>}</div><Notice>备份仅包含媒体索引、播放进度、片单与自定义封面缓存，不含原视频文件。恢复前请先停止扫描与视频播放。</Notice></>:<><Notice>媒体管理提供模拟备份与恢复确认。尚未接入正式备份引擎。</Notice><p>恢复备份后必须重新授权目录整理；备份不包含原视频。</p></>}</>}
 {(group==='关于'||group==='诊断与关于')&&<>
  <div className="about-mark">AV<span>HUB</span></div>
  <h2>Cinema OS 2.0</h2>
  <p>独立的新一代桌面媒体操作界面</p>
  <Badge tone="amber">{liveMode?'LIVE · 本地媒体库':'C0–C5 UI PREVIEW'}</Badge>
  <p>{liveMode?'React + Electron + FastAPI + MPV 本地媒体库':'原创抽象视觉 / 合成元数据 / React + Electron'}</p>
  {liveMode&&<div className="actions">
   {onCheckUpdates&&<Button onClick={onCheckUpdates}>检查应用更新</Button>}
   <Button onClick={()=>void runLiveAppCommand('project-page').catch(err=>notify(err instanceof Error?err.message:'无法打开项目主页'))}>打开项目主页</Button>
   <Button onClick={()=>setPanelTick(t=>t+1)}>刷新诊断</Button>
  </div>}
  {liveMode&&(diagnostics?(()=>{
   const build=(diagnostics.build&&typeof diagnostics.build==='object'&&!Array.isArray(diagnostics.build)?diagnostics.build:{}) as Record<string,unknown>;
   const tools=(diagnostics.tools&&typeof diagnostics.tools==='object'&&!Array.isArray(diagnostics.tools)?diagnostics.tools:{}) as Record<string,unknown>;
   const pb=(diagnostics.playback&&typeof diagnostics.playback==='object'&&!Array.isArray(diagnostics.playback)?diagnostics.playback:{}) as Record<string,unknown>;
   return <dl className="facts">
    <div><dt>应用版本</dt><dd>{String(build.version??'未知')} · API {String(build.api_protocol??'-')}</dd></div>
    <div><dt>服务构建</dt><dd>{String(build.build_id??'未知')}</dd></div>
    <div><dt>运行模式</dt><dd>{String(diagnostics.mode??'未知')} · Python {String(diagnostics.python??'-')}</dd></div>
    <div><dt>实际数据目录</dt><dd>{String(diagnostics.data_dir??'未知')}</dd></div>
    <div><dt>FFmpeg / FFprobe</dt><dd>{String(tools.ffmpeg??'已检测')} / {String(tools.ffprobe??'已检测')}</dd></div>
    <div><dt>临时播放缓存</dt><dd>{formatBytes(pb.cache_bytes)}</dd></div>
   </dl>;
  })():<Empty title="正在读取运行诊断"/>)}
  {!liveMode&&<Notice>C6 真实刮削与 C7 正式整合不在本轮范围。</Notice>}
 </>}
 <PreviewDesktopTools group={group} count={count}/></div></div></>;
}
