import {app,BrowserWindow,Menu,dialog,globalShortcut,ipcMain,nativeTheme,net,shell} from 'electron';
import {createHash} from 'node:crypto';
import {createWriteStream,readFileSync} from 'node:fs';
import {readFile,rename,stat,unlink,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {loadDesktopIcon} from './appIcon';
import {attachCinemaScraper} from './cinemaScraperBridge';
import {LanCompanionServer} from './lanCompanion';

type PlaybackBridge=(action:'status'|'snapshot'|'open'|'close'|'show'|'toggle-pause'|'toggle-mute'|'toggle-pip'|'toggle-fullscreen'|'pip-size'|'pip-corner'|'seek'|'seek-relative'|'volume'|'volume-delta'|'bookmark'|'screenshot'|'cycle-sub'|'cycle-audio'|'next'|'previous'|'ab-loop'|'frame-step'|'frame-back-step'|'speed-down'|'speed-up'|'speed-reset'|'brightness'|'contrast'|'saturation'|'gamma'|'sub-delay'|'sub-scale'|'sub-pos'|'subtitle-style'|'audio-delay'|'audio-preset'|'reset-video',input?:unknown)=>Promise<unknown>;
type FileOpBridge=(input:unknown)=>Promise<unknown>;
type FolderBridge=(owner:BrowserWindow,kind?:'media'|'screenshots')=>Promise<{cancelled?:boolean;path?:string}>;
type DesktopActionsBridge={
 mediaAction:(mediaId:number,action:'reveal'|'open')=>Promise<{ok:boolean}>;
 appCommand:(command:'data-folder'|'project-page')=>Promise<{ok:boolean}>;
 dataLocation:()=>Promise<{current:string;default:string;next:string;locked:boolean}>;
 playRemoteStream?:(url:string,title:string,headers:Record<string,string>,subtitlePath?:string)=>Promise<{ok:boolean}>;
};

// A separate capability from avhubDesktop: no arbitrary URL, headers, method,
// native command or source path crosses this bridge.
export function cinemaReadOnlyWindow(root:string,origin:string,token:string,playback?:PlaybackBridge,fileOp?:FileOpBridge,chooseFolder?:FolderBridge,desktopActions?:DesktopActionsBridge){
 const normalizedRoot=process.platform==='win32'?root.replace(/^([a-z]):/,(_,d:string)=>`${d.toUpperCase()}:`):root;
 const entry=pathToFileURL(path.join(normalizedRoot,'cinema-os/dist/index.html')).href;
 const expected=JSON.parse(readFileSync(path.join(root,'app/build-info.json'),'utf8')) as {api_protocol:number;build_id:string};
 nativeTheme.themeSource='dark';
 const window=new BrowserWindow({title:'AVHub',icon:loadDesktopIcon(root,process.resourcesPath,app.isPackaged),show:app.isPackaged||process.env.AVHUB_HEADLESS_TEST!=='1',width:1440,height:900,minWidth:608,minHeight:400,backgroundColor:'#141516',autoHideMenuBar:true,titleBarStyle:'hidden',titleBarOverlay:{color:'#00000000',symbolColor:'#f3f4f6',height:56},webPreferences:{preload:path.join(__dirname,'cinemaPreload.js'),contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true,partition:'persist:cinema-os'}});
 const detachScraper=attachCinemaScraper(root,window,entry);
 const requests=new Map<string,{controller:AbortController;cancelled:boolean}>();
 const trusted=(event:Electron.IpcMainInvokeEvent)=>{
  if(event.sender!==window.webContents||event.senderFrame!==window.webContents.mainFrame||event.senderFrame.url!==entry)throw new Error('只读窗口来源无效');
 };
 ipcMain.handle('cinema:cancel',(event,id:unknown)=>{trusted(event);const item=typeof id==='string'?requests.get(id):undefined;if(item){item.cancelled=true;item.controller.abort();}});
 ipcMain.handle('cinema:mutate',async(event,input:unknown)=>{
  trusted(event);
  if(!input||typeof input!=='object'||!('method' in input)||typeof input.method!=='string'||!('path' in input)||typeof input.path!=='string'||input.path.length>4096)throw new Error('写入请求无效');
  const method=input.method.toUpperCase();
  const url=new URL(input.path,origin);
  if(!input.path.startsWith('/')||input.path.startsWith('//')||url.origin!==origin||url.hash||url.username||url.password)throw new Error('此写入接口不在白名单中');
  const body=(input as {body?:unknown}).body;
  const isObject=(v:unknown):v is Record<string,unknown>=>Boolean(v)&&typeof v==='object'&&!Array.isArray(v);
  let payload:string|undefined;
  let binaryPayload:Buffer|undefined;
  let contentType:string|undefined;
  if(method==='PUT'&&/^\/api\/media\/[1-9]\d*\/favorite$/.test(url.pathname)&&url.search===''){
   if(!isObject(body)||typeof body.favorite!=='boolean'||Object.keys(body).length!==1)throw new Error('收藏参数无效');
   payload=JSON.stringify({favorite:body.favorite});
  }else if(method==='PUT'&&/^\/api\/media\/[1-9]\d*\/watched$/.test(url.pathname)&&url.search===''){
   if(!isObject(body)||typeof body.watched!=='boolean'||Object.keys(body).length!==1)throw new Error('观看状态参数无效');
   payload=JSON.stringify({watched:body.watched});
  }else if(method==='DELETE'&&/^\/api\/media\/[1-9]\d*\/watched$/.test(url.pathname)&&url.search===''&&body===undefined){
   payload=undefined;
  }else if(method==='DELETE'&&/^\/api\/media\/[1-9]\d*\/history$/.test(url.pathname)&&url.search===''&&body===undefined){
   payload=undefined;
  }else if(method==='DELETE'&&url.pathname==='/api/history'&&url.search===''&&body===undefined){
   payload=undefined;
  }else if(method==='POST'&&/^\/api\/media\/[1-9]\d*\/bookmarks$/.test(url.pathname)&&url.search===''){
   if(!isObject(body)||typeof body.position!=='number'||!Number.isFinite(body.position)||body.position<0||(body.end_position!==undefined&&body.end_position!==null&&(typeof body.end_position!=='number'||!Number.isFinite(body.end_position)||body.end_position<0))||(body.label!==undefined&&(typeof body.label!=='string'||body.label.length>120))||(body.tag!==undefined&&(typeof body.tag!=='string'||body.tag.length>40)))throw new Error('书签参数无效');
   payload=JSON.stringify({position:body.position,...(body.end_position!==undefined?{end_position:body.end_position}:{}),label:typeof body.label==='string'?body.label.trim():'',...(typeof body.tag==='string'?{tag:body.tag.trim()}:{})});
  }else if(method==='PATCH'&&/^\/api\/media\/[1-9]\d*\/bookmarks\/[1-9]\d*$/.test(url.pathname)&&url.search===''){
   if(!isObject(body)||!Object.keys(body).length||Object.keys(body).some(k=>!['label','end_position','tag'].includes(k)))throw new Error('书签备注参数无效');
   if(body.label!==undefined&&(typeof body.label!=='string'||body.label.length>120))throw new Error('书签备注参数无效');
   if(body.tag!==undefined&&(typeof body.tag!=='string'||body.tag.length>40))throw new Error('书签标签参数无效');
   if(body.end_position!==undefined&&body.end_position!==null&&(typeof body.end_position!=='number'||!Number.isFinite(body.end_position)||body.end_position<0))throw new Error('片段结束时间无效');
   payload=JSON.stringify({...(body.label!==undefined?{label:body.label.trim()}:{}),...(body.tag!==undefined?{tag:body.tag.trim()}:{}),...('end_position' in body?{end_position:body.end_position}:{})});
  }else if(method==='DELETE'&&/^\/api\/media\/[1-9]\d*\/bookmarks\/[1-9]\d*$/.test(url.pathname)&&url.search===''&&body===undefined){
   payload=undefined;
  }else if(method==='DELETE'&&/^\/api\/media\/[1-9]\d*\/subtitles\/attached\/[^/?#]+$/.test(url.pathname)&&url.search===''&&body===undefined){
   payload=undefined;
  }else if(method==='POST'&&/^\/api\/media\/[1-9]\d*\/subtitles\/save-edit$/.test(url.pathname)&&url.search===''){
   if(!isObject(body)||typeof body.subtitle_path!=='string'||!body.subtitle_path.trim()||body.subtitle_path.length>2000||!Array.isArray(body.entries)||!body.entries.length||body.entries.length>6000)throw new Error('字幕保存参数无效');
   const entries=body.entries.map(item=>{
    if(!isObject(item)||typeof item.timecode!=='string'||typeof item.text!=='string'||item.timecode.length>80||item.text.length>1000)throw new Error('字幕条目格式无效');
    return {timecode:item.timecode,text:item.text};
   });
   const offsetMs=typeof body.offset_ms==='number'&&Number.isInteger(body.offset_ms)&&body.offset_ms>=-600000&&body.offset_ms<=600000?body.offset_ms:0;
   payload=JSON.stringify({subtitle_path:body.subtitle_path.trim(),entries,offset_ms:offsetMs,set_default:body.set_default!==false});
  }else if(method==='POST'&&/^\/api\/media\/[1-9]\d*\/subtitles\/attach$/.test(url.pathname)&&url.search===''){
   if(!isObject(body)||typeof body.name!=='string'||!body.name.trim()||body.name.length>240||typeof body.content_base64!=='string'||!body.content_base64||body.content_base64.length>22*1024*1024)throw new Error('字幕上传参数无效');
   payload=JSON.stringify({name:body.name.trim(),content_base64:body.content_base64});
  }else if(method==='POST'&&url.pathname==='/api/library/ai-search-parse'&&url.search===''){
   if(!isObject(body)||typeof body.query!=='string'||!body.query.trim()||body.query.length>300)throw new Error('AI 语义找片参数无效');
   payload=JSON.stringify({
    query:body.query.trim(),
    llama_url:typeof body.llama_url==='string'&&body.llama_url.trim()?body.llama_url.trim().slice(0,256):'http://127.0.0.1:8080',
    llama_model:typeof body.llama_model==='string'?body.llama_model.trim().slice(0,120):'',
    llama_api_key:typeof body.llama_api_key==='string'?body.llama_api_key.trim().slice(0,256):'',
   });
  }else if(method==='POST'&&/^\/api\/media\/[1-9]\d*\/ai-curate$/.test(url.pathname)&&url.search===''){
   if(!isObject(body)||!['translate_overview','suggest_tags','summarize_note'].includes(String(body.action)))throw new Error('AI 整理参数无效');
   payload=JSON.stringify({
    action:String(body.action),
    llama_url:typeof body.llama_url==='string'?body.llama_url.slice(0,300):'http://127.0.0.1:8080',
    llama_model:typeof body.llama_model==='string'?body.llama_model.slice(0,120):'',
    llama_api_key:typeof body.llama_api_key==='string'?body.llama_api_key.slice(0,240):'',
    apply:body.apply===true,
   });
  }else if(method==='POST'&&/^\/api\/media\/[1-9]\d*\/subtitles\/ai-generate$/.test(url.pathname)&&url.search===''){
   if(!isObject(body)||(body.language!==undefined&&!['auto','ja','en','zh','ko'].includes(String(body.language)))||(body.model!==undefined&&(typeof body.model!=='string'||!body.model.trim()||body.model.length>400)))throw new Error('AI 字幕生成参数无效');
   const tp=typeof body.translate_provider==='string'&&['none','llama_cpp','google'].includes(body.translate_provider)?body.translate_provider:'none';
   const tl=typeof body.target_lang==='string'&&['zh-CN','zh-TW','en','ja'].includes(body.target_lang)?body.target_lang:'zh-CN';
   payload=JSON.stringify({
    language:typeof body.language==='string'?body.language:'auto',
    model:typeof body.model==='string'&&body.model.trim()?body.model.trim():'small',
    translate_provider:tp,
    target_lang:tl,
    bilingual:body.bilingual!==false,
    bilingual_ass:body.bilingual_ass===true,
    llama_url:typeof body.llama_url==='string'?body.llama_url.slice(0,300):'http://127.0.0.1:8080',
    llama_model:typeof body.llama_model==='string'?body.llama_model.slice(0,120):'',
    llama_api_key:typeof body.llama_api_key==='string'?body.llama_api_key.slice(0,240):'',
    custom_prompt:typeof body.custom_prompt==='string'?body.custom_prompt.slice(0,1500):'',
    auto_set_default:body.auto_set_default!==false,
   });
  }else if(method==='POST'&&/^\/api\/media\/[1-9]\d*\/subtitles\/ai-translate$/.test(url.pathname)&&url.search===''){
   if(!isObject(body)||!['llama_cpp','google'].includes(String(body.translate_provider)))throw new Error('字幕翻译参数无效');
   const hasEmbedded=typeof body.embedded_index==='number'&&Number.isInteger(body.embedded_index)&&body.embedded_index>=0;
   const hasPath=typeof body.subtitle_path==='string'&&body.subtitle_path.trim().length>0&&body.subtitle_path.length<=2000;
   if(!hasEmbedded&&!hasPath)throw new Error('请选择要翻译的外挂或内嵌字幕');
   const tl=typeof body.target_lang==='string'&&['zh-CN','zh-TW','en','ja'].includes(body.target_lang)?body.target_lang:'zh-CN';
   payload=JSON.stringify({
    ...(hasEmbedded?{embedded_index:body.embedded_index}:{subtitle_path:String(body.subtitle_path).trim()}),
    translate_provider:String(body.translate_provider),
    target_lang:tl,
    bilingual:body.bilingual!==false,
    bilingual_ass:body.bilingual_ass===true,
    llama_url:typeof body.llama_url==='string'?body.llama_url.slice(0,300):'http://127.0.0.1:8080',
    llama_model:typeof body.llama_model==='string'?body.llama_model.slice(0,120):'',
    llama_api_key:typeof body.llama_api_key==='string'?body.llama_api_key.slice(0,240):'',
    custom_prompt:typeof body.custom_prompt==='string'?body.custom_prompt.slice(0,1500):'',
    auto_set_default:body.auto_set_default!==false,
   });
  }else if(method==='POST'&&url.pathname==='/api/subtitles/ai/install'&&url.search===''){
   if(!isObject(body)||!['engine','model'].includes(String(body.kind))||typeof body.target_id!=='string'||!body.target_id.trim()||body.target_id.length>80)throw new Error('安装参数无效');
   const mirror=body.mirror==='huggingface'?'huggingface':'hf-mirror';
   payload=JSON.stringify({kind:String(body.kind),target_id:body.target_id.trim(),mirror});
  }else if(method==='POST'&&url.pathname==='/api/subtitles/ai/install/cancel'&&url.search===''&&body===undefined){
   payload=undefined;
  }else if(method==='POST'&&url.pathname==='/api/subtitles/ai/test-translate'&&url.search===''){
   if(!isObject(body)||!['llama_cpp','google'].includes(String(body.provider)))throw new Error('翻译测试参数无效');
   payload=JSON.stringify({
    provider:String(body.provider),
    llama_url:typeof body.llama_url==='string'?body.llama_url.slice(0,300):'http://127.0.0.1:8080',
    llama_model:typeof body.llama_model==='string'?body.llama_model.slice(0,120):'',
    llama_api_key:typeof body.llama_api_key==='string'?body.llama_api_key.slice(0,240):'',
   });
  }else if(method==='POST'&&/^\/api\/subtitles\/ai\/jobs\/[a-f0-9]{8,32}\/retry-translate$/.test(url.pathname)&&url.search===''){
   const b=isObject(body)?body:{};
   payload=JSON.stringify({
    ...(b.translate_provider==='llama_cpp'||b.translate_provider==='google'?{translate_provider:b.translate_provider}:{}),
    ...(typeof b.target_lang==='string'&&['zh-CN','zh-TW','en','ja'].includes(b.target_lang)?{target_lang:b.target_lang}:{}),
    ...(typeof b.bilingual==='boolean'?{bilingual:b.bilingual}:{}),
    ...(typeof b.bilingual_ass==='boolean'?{bilingual_ass:b.bilingual_ass}:{}),
    ...(typeof b.llama_url==='string'&&b.llama_url.trim()?{llama_url:b.llama_url.slice(0,300)}:{}),
    ...(typeof b.llama_model==='string'?{llama_model:b.llama_model.slice(0,120)}:{}),
    ...(typeof b.llama_api_key==='string'?{llama_api_key:b.llama_api_key.slice(0,240)}:{}),
    ...(typeof b.custom_prompt==='string'?{custom_prompt:b.custom_prompt.slice(0,1500)}:{}),
    ...(typeof b.auto_set_default==='boolean'?{auto_set_default:b.auto_set_default}:{}),
   });
  }else if(method==='POST'&&/^\/api\/subtitles\/ai\/jobs\/[a-f0-9]{8,32}\/cancel$/.test(url.pathname)&&url.search===''&&body===undefined){
   payload=undefined;
  }else if(method==='PATCH'&&/^\/api\/media\/[1-9]\d*\/playback-state$/.test(url.pathname)&&url.search===''){
   if(!isObject(body)||typeof body.source!=='string'||!/^[a-f0-9]{64}$/.test(body.source)||!isObject(body.changes))throw new Error('播放记忆参数无效');
   const keys=Object.keys(body.changes);
   if(!keys.length||keys.some(k=>!['audio','subtitle','delay','rotate'].includes(k)))throw new Error('播放记忆字段无效');
   payload=JSON.stringify({source:body.source,changes:body.changes});
  }else if(method==='PATCH'&&/^\/api\/media\/[1-9]\d*$/.test(url.pathname)&&url.search===''){
   if(!isObject(body)||Object.keys(body).length!==1)throw new Error('媒体更新参数无效');
   if('rating' in body){
    if(body.rating!==null&&(typeof body.rating!=='number'||!Number.isInteger(body.rating)||body.rating<0||body.rating>5))throw new Error('评分参数无效');
    payload=JSON.stringify({rating:body.rating});
   }else if('user_note' in body){
    if(typeof body.user_note!=='string'||body.user_note.length>4000)throw new Error('观影笔记参数无效');
    payload=JSON.stringify({user_note:body.user_note});
   }else throw new Error('不支持的媒体更新字段');
  }else if(method==='POST'&&url.pathname==='/api/playlists'&&url.search===''){
   if(!isObject(body)||typeof body.name!=='string'||!body.name.trim()||body.name.length>80)throw new Error('播放列表名称无效');
   if(body.media_id!==undefined&&(typeof body.media_id!=='number'||!Number.isSafeInteger(body.media_id)||body.media_id<1))throw new Error('播放列表视频参数无效');
   payload=JSON.stringify({name:body.name.trim(),...(body.media_id!==undefined?{media_id:body.media_id}:{})});
  }else if(method==='PATCH'&&/^\/api\/playlists\/[1-9]\d*$/.test(url.pathname)&&Array.from(url.searchParams.keys()).every(k=>k==='compact')){
   if(!isObject(body)||typeof body.name!=='string'||!body.name.trim()||body.name.length>80||Object.keys(body).length!==1)throw new Error('播放列表名称无效');
   payload=JSON.stringify({name:body.name.trim()});
  }else if(method==='DELETE'&&/^\/api\/playlists\/[1-9]\d*$/.test(url.pathname)&&url.search===''&&body===undefined){
   payload=undefined;
  }else if((method==='POST'||method==='DELETE')&&/^\/api\/playlists\/[1-9]\d*\/items\/[1-9]\d*$/.test(url.pathname)&&Array.from(url.searchParams.keys()).every(k=>['compact','expected_revision'].includes(k))&&body===undefined){
   payload=undefined;
  }else if(method==='PUT'&&/^\/api\/playlists\/[1-9]\d*\/items$/.test(url.pathname)&&url.search===''){
   if(!isObject(body)||!Array.isArray(body.media_ids)||body.media_ids.some(id=>typeof id!=='number'||!Number.isSafeInteger(id)||id<1))throw new Error('播放列表排序参数无效');
   payload=JSON.stringify({media_ids:body.media_ids});
  }else if(method==='POST'&&/^\/api\/playlists\/[1-9]\d*\/items\/batch$/.test(url.pathname)&&url.search===''){
   if(!isObject(body)||body.action!=='remove'||!Array.isArray(body.media_ids)||!body.media_ids.length||body.media_ids.length>500||body.media_ids.some(id=>typeof id!=='number'||!Number.isSafeInteger(id)||id<1)||typeof body.expected_revision!=='number'||!Number.isSafeInteger(body.expected_revision)||body.expected_revision<0)throw new Error('播放列表批量参数无效');
   payload=JSON.stringify({action:'remove',media_ids:body.media_ids,expected_revision:body.expected_revision});
  }else if(method==='PUT'&&/^\/api\/media\/[1-9]\d*\/catalog\/bind$/.test(url.pathname)&&url.search===''){
   if(!isObject(body))throw new Error('元数据绑定参数无效');
   payload=JSON.stringify(body);
  }else if(method==='PUT'&&/^\/api\/media\/[1-9]\d*\/cover$/.test(url.pathname)&&url.search===''){
   if(!isObject(body)||typeof body.dataUrl!=='string'||Object.keys(body).length!==1)throw new Error('封面参数无效');
   const match=/^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=]+)$/.exec(body.dataUrl);
   if(!match)throw new Error('封面仅支持 JPEG/PNG 图片');
   const bytes=Buffer.from(match[2],'base64');
   if(!bytes.length||bytes.length>8*1024*1024)throw new Error('封面图片不能超过 8 MB');
   contentType=match[1];binaryPayload=bytes;
  }else if(method==='POST'&&/^\/api\/media\/[1-9]\d*\/gallery$/.test(url.pathname)&&url.search===''){
   if(!isObject(body)||typeof body.dataUrl!=='string'||Object.keys(body).length!==1)throw new Error('剧照参数无效');
   const match=/^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=]+)$/.exec(body.dataUrl);
   if(!match)throw new Error('剧照仅支持 JPEG/PNG 图片');
   const bytes=Buffer.from(match[2],'base64');
   if(!bytes.length||bytes.length>8*1024*1024)throw new Error('单张剧照不能超过 8 MB');
   contentType=match[1];binaryPayload=bytes;
  }else if(method==='DELETE'&&/^\/api\/media\/[1-9]\d*\/cover$/.test(url.pathname)&&url.search===''&&body===undefined){
   payload=undefined;
  }else if(method==='POST'&&url.pathname==='/api/roots'&&url.search===''){
   if(!isObject(body)||typeof body.path!=='string'||!body.path.trim()||body.path.length>4096||Object.keys(body).length!==1)throw new Error('媒体目录路径无效');
   payload=JSON.stringify({path:body.path.trim()});
  }else if(method==='DELETE'&&/^\/api\/roots\/[1-9]\d*$/.test(url.pathname)&&url.search===''&&body===undefined){
   payload=undefined;
  }else if(method==='POST'&&/^\/api\/roots\/[1-9]\d*\/relocate$/.test(url.pathname)&&url.search===''){
   if(!isObject(body)||typeof body.path!=='string'||!body.path.trim()||body.path.length>4096||Object.keys(body).length!==1)throw new Error('重定位目录路径无效');
   payload=JSON.stringify({path:body.path.trim()});
  }else if(method==='POST'&&url.pathname==='/api/library/batch'&&url.search===''){
   if(!isObject(body)||!Array.isArray(body.media_ids)||!body.media_ids.length||body.media_ids.length>500||body.media_ids.some(id=>typeof id!=='number'||!Number.isSafeInteger(id)||id<1))throw new Error('批量操作视频参数无效');
   const cleanTags=(v:unknown)=>Array.isArray(v)&&v.length<=30&&v.every(t=>typeof t==='string'&&t.length<=60)?v.map(t=>(t as string).trim()).filter(Boolean):undefined;
   const changes:Record<string,unknown>={};
   if(isObject(body.changes)){
    const c=body.changes;
    if(c.kind==='video'||c.kind==='movie'||c.kind==='episode')changes.kind=c.kind;
    if(typeof c.series_title==='string'&&c.series_title.trim().length<=300)changes.series_title=c.series_title.trim();
    if(typeof c.season==='number'&&Number.isInteger(c.season)&&c.season>=0&&c.season<=9999)changes.season=c.season;
    if('rating' in c&&(c.rating===null||(typeof c.rating==='number'&&Number.isInteger(c.rating)&&c.rating>=0&&c.rating<=5)))changes.rating=c.rating;
   }
   const catalogType=typeof body.catalog_media_type==='string'&&['movie','series','anime','documentary','jav','other'].includes(body.catalog_media_type)?body.catalog_media_type:undefined;
   const maker=typeof body.maker==='string'&&body.maker.trim()&&body.maker.trim().length<=160?body.maker.trim():undefined;
   const label=typeof body.label==='string'&&body.label.trim()&&body.label.trim().length<=160?body.label.trim():undefined;
   const year=typeof body.year==='number'&&Number.isInteger(body.year)&&body.year>=1900&&body.year<=2100?body.year:undefined;
   payload=JSON.stringify({media_ids:body.media_ids,...(Object.keys(changes).length?{changes}:{}),...(typeof body.favorite==='boolean'?{favorite:body.favorite}:{}),...(typeof body.watched==='boolean'?{watched:body.watched}:{}),...(cleanTags(body.add_tags)?{add_tags:cleanTags(body.add_tags)}:{}),...(cleanTags(body.remove_tags)?{remove_tags:cleanTags(body.remove_tags)}:{}),...(catalogType?{catalog_media_type:catalogType}:{}),...(maker?{maker}:{}),...(label?{label}:{}),...(year!==undefined?{year}:{})});
  }else if(method==='POST'&&url.pathname==='/api/scan'&&Array.from(url.searchParams.keys()).every(k=>k==='root_id')&&body===undefined){
   const rootId=url.searchParams.get('root_id');
   if(rootId!==null&&!/^[1-9]\d*$/.test(rootId))throw new Error('扫描目录参数无效');
   payload=undefined;
  }else if(method==='POST'&&url.pathname==='/api/backup/auto'&&Array.from(url.searchParams.keys()).every(k=>k==='force')&&body===undefined){
   payload=undefined;
  }else if(method==='POST'&&url.pathname==='/api/storage/preview-cache/clear'&&url.search===''&&body===undefined){
   payload=undefined;
  }else if(method==='POST'&&(/^\/api\/media\/[1-9]\d*\/reingest-sidecar$/.test(url.pathname)||/^\/api\/roots\/[1-9]\d*\/reingest-sidecars$/.test(url.pathname))&&url.search===''&&body===undefined){
   payload=undefined;
  }else if(method==='POST'&&/^\/api\/scan\/(resume|pause|cancel|clear-errors|retry-errors)$/.test(url.pathname)&&url.search===''&&body===undefined){
   payload=undefined;
  }else if(method==='POST'&&/^\/api\/catalog\/actors\/[1-9]\d*\/aliases$/.test(url.pathname)&&url.search===''){
   if(!isObject(body)||typeof body.alias!=='string'||!body.alias.trim()||body.alias.trim().length>60||Object.keys(body).length!==1)throw new Error('演员别名参数无效');
   payload=JSON.stringify({alias:body.alias.trim()});
  }else if(method==='PATCH'&&/^\/api\/catalog\/actors\/[1-9]\d*$/.test(url.pathname)&&url.search===''){
   if(!isObject(body))throw new Error('演员资料参数无效');
   const out:Record<string,unknown>={};
   if('biography' in body){if(typeof body.biography!=='string'||body.biography.length>4000)throw new Error('演员简介参数无效');out.biography=body.biography;}
   if('category' in body){if(body.category!=='jav'&&body.category!=='general')throw new Error('演员分类参数无效');out.category=body.category;}
   if('aliases' in body){if(!Array.isArray(body.aliases)||body.aliases.length>64||body.aliases.some(a=>typeof a!=='string'||a.length>60))throw new Error('演员别名列表无效');out.aliases=body.aliases;}
   if(!Object.keys(out).length)throw new Error('演员资料参数为空');
   payload=JSON.stringify(out);
  }else if(method==='POST'&&/^\/api\/catalog\/actors\/[1-9]\d*\/merge$/.test(url.pathname)&&url.search===''){
   if(!isObject(body)||typeof body.source_id!=='number'||!Number.isSafeInteger(body.source_id)||body.source_id<1||Object.keys(body).length!==1)throw new Error('合并演员参数无效');
   payload=JSON.stringify({source_id:body.source_id});
  }else if(method==='PUT'&&/^\/api\/catalog\/actors\/[1-9]\d*\/portrait$/.test(url.pathname)&&url.search===''){
   if(!isObject(body)||typeof body.dataUrl!=='string'||Object.keys(body).length!==1)throw new Error('演员头像参数无效');
   const match=/^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=]+)$/.exec(body.dataUrl);
   if(!match)throw new Error('演员头像仅支持 JPEG/PNG 图片');
   const bytes=Buffer.from(match[2],'base64');
   if(!bytes.length||bytes.length>4*1024*1024)throw new Error('演员头像不能超过 4 MB');
   contentType=match[1];binaryPayload=bytes;
  }else if(method==='POST'&&url.pathname==='/api/storage/cleanup'&&url.search===''){
   payload=isObject(body)?JSON.stringify(body):undefined;
  }else if(method==='POST'&&url.pathname==='/api/storage/missing-artwork/cleanup'&&url.search===''){
   payload=isObject(body)?JSON.stringify(body):undefined;
  }else if((method==='PUT'||method==='PATCH')&&url.pathname==='/api/preferences'&&url.search===''){
   if(!isObject(body))throw new Error('偏好设置参数无效');
   payload=JSON.stringify(body);
  }else if(method==='POST'&&/^\/api\/thumbnails\/(pause|resume)$/.test(url.pathname)&&url.search===''&&body===undefined){
   payload=undefined;
  }else if(method==='POST'&&/^\/api\/media\/[1-9]\d*\/thumbnail\/retry$/.test(url.pathname)&&url.search===''){
   payload=isObject(body)?JSON.stringify(body):JSON.stringify({});
  }else if(method==='PUT'&&url.pathname==='/api/screenshots/settings'&&url.search===''){
   if(!isObject(body)||typeof body.directory!=='string'||body.directory.length>4096)throw new Error('截图目录参数无效');
   payload=JSON.stringify({directory:body.directory.trim(),shortcut:'C'});
  }else if(method==='POST'&&url.pathname==='/api/updates/check'&&url.search===''&&body===undefined){
   payload=undefined;
  }else if(method==='POST'&&url.pathname==='/api/library/tags/rename'&&url.search===''){
   if(!isObject(body)||Object.keys(body).length!==2||typeof body.source!=='string'||!body.source.trim()||body.source.length>60||typeof body.target!=='string'||!body.target.trim()||body.target.length>60)throw new Error('标签重命名参数无效');
   payload=JSON.stringify({source:body.source.trim(),target:body.target.trim()});
  }else if(method==='POST'&&url.pathname==='/api/library/tags/delete'&&url.search===''){
   if(!isObject(body)||Object.keys(body).length!==1||typeof body.tag!=='string'||!body.tag.trim()||body.tag.length>60)throw new Error('标签删除参数无效');
   payload=JSON.stringify({tag:body.tag.trim()});
  }else if(method==='POST'&&url.pathname==='/api/library/tags/auto-specs'&&url.search===''&&body===undefined){
   payload=undefined;
  }else if(method==='POST'&&url.pathname==='/api/library/tags/apply-rule'&&url.search===''){
   if(!isObject(body)||typeof body.keyword!=='string'||!body.keyword.trim()||body.keyword.length>80||typeof body.tag!=='string'||!body.tag.trim()||body.tag.length>60||(body.scope!==undefined&&!['all','filename','path','title'].includes(String(body.scope)))||(body.preview!==undefined&&typeof body.preview!=='boolean'))throw new Error('自动打标规则参数无效');
   payload=JSON.stringify({keyword:body.keyword.trim(),tag:body.tag.trim(),scope:body.scope??'all',preview:body.preview!==false});
  }else if(method==='POST'&&url.pathname==='/api/remote-streams'&&url.search===''){
   if(!isObject(body)||typeof body.url!=='string'||!body.url.trim())throw new Error('远程流参数无效');
   payload=JSON.stringify(body);
  }else if((method==='PATCH'||method==='DELETE')&&/^\/api\/remote-streams\/[1-9]\d*$/.test(url.pathname)&&url.search===''){
   payload=method==='PATCH'&&isObject(body)?JSON.stringify(body):undefined;
  }else if(method==='POST'&&url.pathname==='/api/remote-streams/webdav-browse'&&url.search===''){
   if(!isObject(body)||typeof body.url!=='string'||!body.url.trim())throw new Error('WebDAV 目录参数无效');
   payload=JSON.stringify(body);
  }else if(method==='POST'&&url.pathname==='/api/remote-streams/import-m3u'&&url.search===''){
   if(!isObject(body)||typeof body.content!=='string'||!body.content.trim())throw new Error('M3U 播单内容无效');
   payload=JSON.stringify(body);
  }else if(method==='POST'&&/^\/api\/sync\/webdav\/(test|push|pull)$/.test(url.pathname)&&url.search===''){
   if(!isObject(body)||typeof body.url!=='string'||!body.url.trim())throw new Error('WebDAV 同步参数无效');
   payload=JSON.stringify(body);
  }else if(method==='POST'&&url.pathname==='/api/notify/webhook'&&url.search===''){
   if(!isObject(body)||typeof body.url!=='string'||!body.url.trim())throw new Error('Webhook 推送参数无效');
   payload=JSON.stringify(body);
  }else if(method==='POST'&&/^\/api\/media\/[1-9]\d*\/subtitles\/online-(search|download)$/.test(url.pathname)&&url.search===''){
   if(!isObject(body))throw new Error('在线字幕请求参数无效');
   payload=JSON.stringify(body);
  }else if(method==='POST'&&/^\/api\/ai\/(curate-playlist|viewing-report)$/.test(url.pathname)&&url.search===''){
   if(!isObject(body))throw new Error('AI 策展参数无效');
   payload=JSON.stringify(body);
  }else if(method==='POST'&&url.pathname==='/api/library/import-history'&&url.search===''){
   if(!isObject(body)||typeof body.content!=='string'||!body.content.trim())throw new Error('导入观影记录参数无效');
   payload=JSON.stringify(body);
  }else{
   throw new Error('此写入接口不在白名单中');
  }
  const longTimeout=/^\/api\/(ai\/|sync\/webdav\/|remote-streams\/webdav-browse|media\/\d+\/subtitles\/online-|library\/import-history)/.test(url.pathname);
  const response=await fetch(url,{method,headers:{'X-AVHub-Token':token,...(binaryPayload?{'Content-Type':contentType!}:payload!==undefined?{'Content-Type':'application/json'}:{})},body:binaryPayload?new Uint8Array(binaryPayload):payload,redirect:'error',signal:AbortSignal.timeout(longTimeout?95000:15000)});
  if(!response.ok){
   let detail=`操作失败（${response.status}）`;
   try{const err=await response.json() as {detail?:unknown};if(typeof err.detail==='string'&&err.detail)detail=err.detail;}catch{}
   throw new Error(detail);
  }
  const result=await response.json();
  if((method==='PUT'||method==='PATCH')&&url.pathname==='/api/preferences'&&isObject(body)&&isObject(body.values)&&body.values.subtitleAppearance&&playback){
   void playback('subtitle-style',body.values.subtitleAppearance).catch(()=>{});
  }
  return result;
 });
 ipcMain.handle('cinema:file-op',async(event,input:unknown)=>{
  trusted(event);
  if(input&&typeof input==='object'&&!Array.isArray(input)&&(input as {action?:unknown}).action==='reveal-scan-error'){
   const req=input as {path?:unknown};
   const target=typeof req.path==='string'?req.path.trim():'';
   if(!target)throw new Error('扫描错误路径无效');
   const scanRes=await fetch(new URL('/api/scan',origin),{method:'GET',headers:{'X-AVHub-Token':token},redirect:'error',signal:AbortSignal.timeout(8000)});
   if(!scanRes.ok)throw new Error('无法读取扫描错误状态');
   const snap=await scanRes.json() as {errors?:{path?:string}[]}|null;
   const allowed=Array.isArray(snap?.errors)&&snap.errors.some(e=>e&&typeof e.path==='string'&&e.path===target);
   if(!allowed)throw new Error('仅支持定位当前扫描错误列表中的路径');
   try{
    await stat(target);
    shell.showItemInFolder(target);
    return {ok:true};
   }catch{
    const parent=path.dirname(target);
    try{
     const info=await stat(parent);
     if(info.isDirectory()){
      const openErr=await shell.openPath(parent);
      if(openErr)throw new Error('无法打开所在目录');
      return {ok:true,parentOpened:true};
     }
    }catch{}
    throw new Error('该文件或目录当前不存在或磁盘已离线');
   }
  }
  if(!fileOp)throw new Error('文件操作桥接尚未就绪');
  return fileOp(input);
 });
 ipcMain.handle('cinema:choose-folder',async(event,kind:unknown)=>{
  trusted(event);
  if(kind==='whisper'){
   const picked=await dialog.showOpenDialog(window,{title:'选择 PotPlayer 或本地 Whisper 引擎/模型目录',properties:['openDirectory']});
   if(picked.canceled||!picked.filePaths.length)return {cancelled:true};
   return {path:picked.filePaths[0]};
  }
  if(!chooseFolder)throw new Error('目录选择桥接尚未就绪');
  return chooseFolder(window,kind==='screenshots'?'screenshots':'media');
 });
 ipcMain.handle('cinema:media-action',async(event,input:unknown)=>{
  trusted(event);
  if(!desktopActions)throw new Error('文件定位桥接尚未就绪');
  if(!input||typeof input!=='object'||!('mediaId' in input)||!('action' in input))throw new Error('文件操作参数无效');
  const mediaId=(input as {mediaId:unknown}).mediaId,action=(input as {action:unknown}).action;
  if(typeof mediaId!=='number'||!Number.isSafeInteger(mediaId)||mediaId<1||(action!=='reveal'&&action!=='open'))throw new Error('文件操作参数无效');
  return desktopActions.mediaAction(mediaId,action);
 });
 const triggerBossHide=()=>{
  if(playback)void playback('close').catch(()=>{});
  if(!window.isDestroyed()){
   window.webContents.send('avhub:boss-hide');
   if(!window.isMinimized())window.minimize();
  }
 };
 const launchRemoteStreamById=async(streamId:number,subtitlePath?:string)=>{
  if(!desktopActions?.playRemoteStream)throw new Error('远程流播放桥接尚未就绪');
  const res=await fetch(new URL(`/api/remote-streams/${streamId}/launch-target`,origin),{method:'GET',headers:{'X-AVHub-Token':token},redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!res.ok)throw new Error('无法读取远程流信息');
  const data=await res.json() as {url?:string;title?:string;headers?:Record<string,string>};
  if(!data.url)throw new Error('远程流地址无效');
  const out=await desktopActions.playRemoteStream(data.url,String(data.title||'AVHub 远程流'),data.headers&&typeof data.headers==='object'?data.headers:{},subtitlePath||undefined);
  void fetch(new URL(`/api/remote-streams/${streamId}`,origin),{method:'PATCH',headers:{'X-AVHub-Token':token,'Content-Type':'application/json'},body:JSON.stringify({touch_played:true}),signal:AbortSignal.timeout(5000)}).catch(()=>{});
  return out;
 };
 const companion=new LanCompanionServer({
  origin,
  token,
  playback:playback?(action,input)=>playback(action as Parameters<PlaybackBridge>[0],input):undefined,
  onBossHide:triggerBossHide,
  onTvRemote:(action)=>{if(!window.isDestroyed())window.webContents.send('avhub:tv-remote',action);},
  onDesktopAction:(action)=>{if(!window.isDestroyed())window.webContents.send('avhub:companion-action',action);},
  onPlayRemoteStream:async(streamId)=>{await launchRemoteStreamById(streamId);},
 });
 ipcMain.handle('cinema:companion',async(event,action:unknown,payload?:unknown)=>{
  trusted(event);
  if(action==='status')return companion.status();
  if(action==='start')return companion.start();
  if(action==='stop')return companion.stop();
  if(action==='rotate-pin')return companion.rotatePin();
  if(action==='sync-state'&&payload&&typeof payload==='object'&&!Array.isArray(payload)){
   companion.updateDesktopState(payload as Parameters<LanCompanionServer['updateDesktopState']>[0]);
   return {ok:true};
  }
  throw new Error('局域网伴侣操作无效');
 });
 ipcMain.handle('cinema:play-remote-stream',async(event,input:unknown)=>{
  trusted(event);
  const streamId=typeof input==='number'?input:(input&&typeof input==='object'&&!Array.isArray(input)?(input as {streamId?:unknown}).streamId:0);
  const pickSubtitle=Boolean(input&&typeof input==='object'&&!Array.isArray(input)&&(input as {pickSubtitle?:unknown}).pickSubtitle===true);
  if(typeof streamId!=='number'||!Number.isInteger(streamId)||streamId<=0)throw new Error('远程流 ID 无效');
  let subtitlePath='';
  if(pickSubtitle){
   const picked=await dialog.showOpenDialog(window,{
    title:'选择要挂载到远程流的外挂字幕',
    properties:['openFile'],
    filters:[{name:'字幕文件 (.srt/.ass/.ssa/.vtt)',extensions:['srt','ass','ssa','vtt']}],
   });
   if(picked.canceled||!picked.filePaths.length)return {cancelled:true};
   subtitlePath=picked.filePaths[0];
  }
  return launchRemoteStreamById(streamId,subtitlePath||undefined);
 });
 try{globalShortcut.register('CommandOrControl+Shift+H',triggerBossHide);}catch{}
 ipcMain.handle('cinema:app-command',async(event,command:unknown)=>{
  trusted(event);
  if(command==='boss-hide'){triggerBossHide();return {ok:true};}
  if(command==='toggle-fullscreen'){const next=!window.isFullScreen();window.setFullScreen(next);return {ok:true,fullscreen:next};}
  if(command==='exit-fullscreen'){if(window.isFullScreen())window.setFullScreen(false);return {ok:true,fullscreen:false};}
  if(command==='screenshots-folder'){
   const res=await fetch(new URL('/api/screenshots/settings',origin),{method:'GET',headers:{'X-AVHub-Token':token},redirect:'error',signal:AbortSignal.timeout(8000)});
   if(!res.ok)throw new Error('无法读取截图目录设置');
   const data=await res.json() as {effective_directory?:string;default_directory?:string};
   const dir=String(data.effective_directory||data.default_directory||'').trim();
   if(!dir)throw new Error('截图目录尚未就绪');
   const openErr=await shell.openPath(dir);
   if(openErr)throw new Error('无法打开截图目录（可能尚未生成过截图）');
   return {ok:true,path:dir};
  }
  if(!desktopActions)throw new Error('应用操作桥接尚未就绪');
  if(command!=='data-folder'&&command!=='project-page')throw new Error('应用操作无效');
  return desktopActions.appCommand(command);
 });
 ipcMain.handle('cinema:data-location',async event=>{
  trusted(event);
  if(!desktopActions)throw new Error('数据目录桥接尚未就绪');
  return desktopActions.dataLocation();
 });
 ipcMain.handle('cinema:set-theme',(event,theme:unknown)=>{
  trusted(event);
  const raw=typeof theme==='string'?theme:'dark';
  const next=raw.startsWith('light')?'light':'dark';
  const overlayLightSymbols=raw==='dark'||raw==='light-immersive';
  nativeTheme.themeSource=next;
  window.setBackgroundColor(next==='dark'?'#141516':'#f6f7f8');
  if(process.platform==='win32'&&typeof window.setTitleBarOverlay==='function'){
   window.setTitleBarOverlay({color:'#00000000',symbolColor:overlayLightSymbols?'#f3f4f6':'#18181b',height:56});
  }
 });
 ipcMain.handle('cinema:export-backup',async(event,full:unknown)=>{
  trusted(event);
  const fullArchive=full===true;
  const save=await dialog.showSaveDialog(window,{
   title:'导出 AVHub 媒体库备份',
   defaultPath:fullArchive?'avhub-backup.zip':'avhub-backup.db',
   filters:fullArchive?[{name:'AVHub 完整备份 (ZIP)',extensions:['zip']}]:[{name:'SQLite 数据库备份 (.db)',extensions:['db']}],
  });
  if(save.canceled||!save.filePath)return {cancelled:true};
  const response=await fetch(new URL(fullArchive?'/api/backup?full=true':'/api/backup',origin),{method:'GET',headers:{'X-AVHub-Token':token},redirect:'error',signal:AbortSignal.timeout(120000)});
  if(!response.ok)throw new Error(`导出备份失败（${response.status}）`);
  const bytes=Buffer.from(await response.arrayBuffer());
  const temp=`${save.filePath}.tmp-${Date.now()}`;
  await writeFile(temp,bytes);
  await rename(temp,save.filePath);
  return {ok:true,path:save.filePath};
 });
 ipcMain.handle('cinema:export-nfo',async(event,options:unknown)=>{
  trusted(event);
  let matchedOnly=options===true;
  let mediaIds:number[]=[];
  if(options&&typeof options==='object'&&!Array.isArray(options)){
   const opts=options as {onlyMatched?:unknown;mediaIds?:unknown};
   matchedOnly=opts.onlyMatched===true;
   if(Array.isArray(opts.mediaIds))mediaIds=opts.mediaIds.filter((n):n is number=>typeof n==='number'&&Number.isInteger(n)&&n>0).slice(0,500);
  }
  const save=await dialog.showSaveDialog(window,{
   title:'导出标准 .nfo 元数据包',
   defaultPath:mediaIds.length?`avhub-nfo-selected-${mediaIds.length}.zip`:matchedOnly?'avhub-nfo-matched.zip':'avhub-nfo-all.zip',
   filters:[{name:'Kodi / Jellyfin / Emby NFO 压缩包 (ZIP)',extensions:['zip']}],
  });
  if(save.canceled||!save.filePath)return {cancelled:true};
  const params=new URLSearchParams();
  if(matchedOnly)params.set('only_matched','true');
  if(mediaIds.length)params.set('media_ids',mediaIds.join(','));
  const qs=params.toString()?`?${params.toString()}`:'';
  const response=await fetch(new URL(`/api/export/nfo${qs}`,origin),{method:'GET',headers:{'X-AVHub-Token':token},redirect:'error',signal:AbortSignal.timeout(120000)});
  if(!response.ok)throw new Error(`导出 .nfo 失败（${response.status}）`);
  const count=Number(response.headers.get('x-avhub-export-count')??0)||0;
  const bytes=Buffer.from(await response.arrayBuffer());
  const temp=`${save.filePath}.tmp-${Date.now()}`;
  await writeFile(temp,bytes);
  await rename(temp,save.filePath);
  return {ok:true,path:save.filePath,count};
 });
 ipcMain.handle('cinema:export-csv',async event=>{
  trusted(event);
  const stamp=new Date().toISOString().slice(0,10).replace(/-/g,'');
  const save=await dialog.showSaveDialog(window,{
   title:'导出媒体库清单 (CSV)',
   defaultPath:`avhub-library-${stamp}.csv`,
   filters:[{name:'CSV 表格 (Excel 兼容)',extensions:['csv']}],
  });
  if(save.canceled||!save.filePath)return {cancelled:true};
  const response=await fetch(new URL('/api/export/csv',origin),{method:'GET',headers:{'X-AVHub-Token':token},redirect:'error',signal:AbortSignal.timeout(60000)});
  if(!response.ok)throw new Error(`导出 CSV 失败（${response.status}）`);
  const count=Number(response.headers.get('x-avhub-export-count')??0)||0;
  const bytes=Buffer.from(await response.arrayBuffer());
  const temp=`${save.filePath}.tmp-${Date.now()}`;
  await writeFile(temp,bytes);
  await rename(temp,save.filePath);
  return {ok:true,path:save.filePath,count};
 });
 ipcMain.handle('cinema:export-subtitle',async(event,input:unknown)=>{
  trusted(event);
  if(!input||typeof input!=='object'||Array.isArray(input))throw new Error('字幕导出参数无效');
  const req=input as {mediaId?:unknown;subtitlePath?:unknown};
  if(typeof req.mediaId!=='number'||!Number.isInteger(req.mediaId)||req.mediaId<=0||typeof req.subtitlePath!=='string'||!req.subtitlePath.trim())throw new Error('字幕导出参数无效');
  const response=await fetch(new URL(`/api/media/${req.mediaId}/playback-state`,origin),{method:'GET',headers:{'X-AVHub-Token':token},redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw new Error(`读取字幕列表失败（${response.status}）`);
  const data=await response.json() as {external_subtitles?:unknown};
  const subs=Array.isArray(data.external_subtitles)?data.external_subtitles:[];
  const reqNorm=path.resolve(req.subtitlePath).toLowerCase();
  const matched=subs.find((s):s is {path:string;name?:string}=>Boolean(s&&typeof s==='object'&&typeof (s as {path?:unknown}).path==='string'&&path.resolve((s as {path:string}).path).toLowerCase()===reqNorm));
  if(!matched)throw new Error('所选字幕不在当前影片的可用字幕列表中');
  const baseName=path.basename(matched.path);
  const ext=path.extname(baseName).replace(/^\./,'').toLowerCase()||'srt';
  const save=await dialog.showSaveDialog(window,{
   title:'导出字幕文件',
   defaultPath:baseName,
   filters:[{name:`字幕文件 (.${ext})`,extensions:[ext,'srt','ass','vtt']}],
  });
  if(save.canceled||!save.filePath)return {cancelled:true};
  const bytes=await readFile(matched.path);
  const temp=`${save.filePath}.tmp-${Date.now()}`;
  await writeFile(temp,bytes);
  await rename(temp,save.filePath);
  return {ok:true,path:save.filePath,name:path.basename(save.filePath)};
 });
 ipcMain.handle('cinema:export-playlist',async(event,input:unknown)=>{
  trusted(event);
  if(!input||typeof input!=='object'||Array.isArray(input))throw new Error('片单参数无效');
  const req=input as {id?:unknown;name?:unknown;format?:unknown};
  if(typeof req.id!=='number'||!Number.isInteger(req.id)||req.id<=0)throw new Error('片单参数无效');
  const format=req.format==='json'?'json':'m3u8';
  const safeName=String(typeof req.name==='string'?req.name:'playlist').replace(/[<>:"/\\|?*]+/g,'_').trim()||'playlist';
  const save=await dialog.showSaveDialog(window,{
   title:format==='json'?'导出片单 (JSON)':'导出片单 (M3U8)',
   defaultPath:`${safeName}.${format}`,
   filters:format==='json'?[{name:'AVHub 片单 (JSON)',extensions:['json']}]:[{name:'标准播放列表 (M3U8)',extensions:['m3u8','m3u']}],
  });
  if(save.canceled||!save.filePath)return {cancelled:true};
  const response=await fetch(new URL(`/api/playlists/${req.id}/export?format=${format}`,origin),{method:'GET',headers:{'X-AVHub-Token':token},redirect:'error',signal:AbortSignal.timeout(30000)});
  if(!response.ok)throw new Error(`导出片单失败（${response.status}）`);
  const count=Number(response.headers.get('x-avhub-export-count')??0)||0;
  const bytes=Buffer.from(await response.arrayBuffer());
  const temp=`${save.filePath}.tmp-${Date.now()}`;
  await writeFile(temp,bytes);
  await rename(temp,save.filePath);
  return {ok:true,path:save.filePath,count,format};
 });
 ipcMain.handle('cinema:export-clip',async(event,input:unknown)=>{
  trusted(event);
  if(!input||typeof input!=='object'||Array.isArray(input))throw new Error('片段参数无效');
  const req=input as {mediaId?:unknown;start?:unknown;end?:unknown;defaultName?:unknown;ext?:unknown};
  if(typeof req.mediaId!=='number'||!Number.isInteger(req.mediaId)||req.mediaId<=0)throw new Error('媒体 ID 无效');
  if(typeof req.start!=='number'||typeof req.end!=='number'||!Number.isFinite(req.start)||!Number.isFinite(req.end)||req.start<0||req.end<=req.start||req.end-req.start>3600)throw new Error('起止时间无效（单段不超过 60 分钟）');
  const rawExt=typeof req.ext==='string'?req.ext.trim().toLowerCase().replace(/^\./,''):'mp4';
  const safeExt=['mp4','mkv','mov','ts','m4v','webm'].includes(rawExt)?rawExt:'mp4';
  const safeName=String(typeof req.defaultName==='string'?req.defaultName:`clip_${req.mediaId}`).replace(/[<>:"/\\|?*]+/g,'_').trim().slice(0,120)||`clip_${req.mediaId}`;
  const save=await dialog.showSaveDialog(window,{
   title:'无损导出视频片段（原画流拷贝）',
   defaultPath:`${safeName}.${safeExt}`,
   filters:[{name:`原容器视频 (.${safeExt})`,extensions:[safeExt]}],
  });
  if(save.canceled||!save.filePath)return {cancelled:true};
  const response=await fetch(new URL(`/api/media/${req.mediaId}/export-clip`,origin),{
   method:'POST',
   headers:{'X-AVHub-Token':token,'Content-Type':'application/json'},
   body:JSON.stringify({start:req.start,end:req.end}),
   redirect:'error',
   signal:AbortSignal.timeout(180000),
  });
  if(!response.ok){
   let detail=`无损导出片段失败（${response.status}）`;
   try{const err=await response.json() as {detail?:string};if(err?.detail)detail=String(err.detail);}catch{}
   throw new Error(detail);
  }
  const bytes=Buffer.from(await response.arrayBuffer());
  const temp=`${save.filePath}.tmp-${Date.now()}`;
  await writeFile(temp,bytes);
  await rename(temp,save.filePath);
  return {ok:true,path:save.filePath,bytes:bytes.length};
 });
 ipcMain.handle('cinema:export-reel',async(event,input:unknown)=>{
  trusted(event);
  if(!input||typeof input!=='object'||Array.isArray(input))throw new Error('合集参数无效');
  const req=input as {mediaId?:unknown;segments?:unknown;defaultName?:unknown;ext?:unknown};
  if(typeof req.mediaId!=='number'||!Number.isInteger(req.mediaId)||req.mediaId<=0)throw new Error('媒体 ID 无效');
  if(!Array.isArray(req.segments)||req.segments.length<2||req.segments.length>24)throw new Error('请至少选择 2 个片段（最多 24 段）');
  const segments=req.segments.map(item=>{
   if(!item||typeof item!=='object'||Array.isArray(item))throw new Error('片段时间无效');
   const s=(item as {start?:unknown;end?:unknown});
   if(typeof s.start!=='number'||typeof s.end!=='number'||!Number.isFinite(s.start)||!Number.isFinite(s.end)||s.start<0||s.end<=s.start||s.end-s.start>1800)throw new Error('存在无效起止时间（单段不超过 30 分钟）');
   return {start:s.start,end:s.end};
  });
  const rawExt=typeof req.ext==='string'?req.ext.trim().toLowerCase().replace(/^\./,''):'mp4';
  const safeExt=['mp4','mkv','mov','ts','m4v','webm'].includes(rawExt)?rawExt:'mp4';
  const safeName=String(typeof req.defaultName==='string'?req.defaultName:`reel_${req.mediaId}`).replace(/[<>:"/\\|?*]+/g,'_').trim().slice(0,120)||`reel_${req.mediaId}`;
  const save=await dialog.showSaveDialog(window,{
   title:'无损拼接导出精彩合集（原画流拷贝）',
   defaultPath:`${safeName}_reel.${safeExt}`,
   filters:[{name:`原容器视频 (.${safeExt})`,extensions:[safeExt]}],
  });
  if(save.canceled||!save.filePath)return {cancelled:true};
  const response=await fetch(new URL(`/api/media/${req.mediaId}/export-reel`,origin),{
   method:'POST',
   headers:{'X-AVHub-Token':token,'Content-Type':'application/json'},
   body:JSON.stringify({segments}),
   redirect:'error',
   signal:AbortSignal.timeout(300000),
  });
  if(!response.ok){
   let detail=`无损合集导出失败（${response.status}）`;
   try{const err=await response.json() as {detail?:string};if(err?.detail)detail=String(err.detail);}catch{}
   throw new Error(detail);
  }
  const bytes=Buffer.from(await response.arrayBuffer());
  const temp=`${save.filePath}.tmp-${Date.now()}`;
  await writeFile(temp,bytes);
  await rename(temp,save.filePath);
  return {ok:true,path:save.filePath,bytes:bytes.length,count:segments.length};
 });
 ipcMain.handle('cinema:import-playlist',async event=>{
  trusted(event);
  const picked=await dialog.showOpenDialog(window,{
   title:'选择要导入的片单文件 (.m3u8 / .json)',
   properties:['openFile'],
   filters:[{name:'片单文件 (.m3u8 / .m3u / .json)',extensions:['m3u8','m3u','json']}],
  });
  if(picked.canceled||!picked.filePaths.length)return {cancelled:true};
  const filePath=picked.filePaths[0];
  const ext=path.extname(filePath).toLowerCase();
  const format=ext==='.json'?'json':'m3u8';
  const raw=await readFile(filePath);
  if(raw.length>4*1024*1024)throw new Error('片单文件过大（最大 4 MB）');
  const stem=path.basename(filePath,ext).slice(0,72);
  const response=await fetch(new URL('/api/playlists/import',origin),{method:'POST',headers:{'X-AVHub-Token':token,'Content-Type':'application/json'},body:JSON.stringify({name:stem,format,content:raw.toString('utf8')}),redirect:'error',signal:AbortSignal.timeout(30000)});
  if(!response.ok){
   let detail=`导入片单失败（${response.status}）`;
   try{const err=await response.json() as {detail?:string};if(err?.detail)detail=String(err.detail);}catch{}
   throw new Error(detail);
  }
  return await response.json();
 });
 ipcMain.handle('cinema:import-actor-portraits',async event=>{
  trusted(event);
  const picked=await dialog.showOpenDialog(window,{
   title:'选择包含演员头像图片的本地文件夹（按演员名或别名自动匹配）',
   properties:['openDirectory'],
  });
  if(picked.canceled||!picked.filePaths.length)return {cancelled:true};
  const folderPath=picked.filePaths[0];
  const {readdir}=await import('node:fs/promises');
  const fileMap=new Map<string,string>();
  const scanDir=async(dir:string,depth:number)=>{
   const entries=await readdir(dir,{withFileTypes:true}).catch(()=>[]);
   for(const ent of entries){
    if(fileMap.size>=500)break;
    const full=path.join(dir,ent.name);
    if(ent.isDirectory()&&depth<1){await scanDir(full,depth+1);continue;}
    if(!ent.isFile())continue;
    const ext=path.extname(ent.name).toLowerCase();
    if(!['.jpg','.jpeg','.png'].includes(ext))continue;
    const stem=path.basename(ent.name,ext).trim().toLowerCase();
    if(stem&&!fileMap.has(stem))fileMap.set(stem,full);
   }
  };
  await scanDir(folderPath,0);
  if(!fileMap.size)return {ok:true,matched:0,skipped:0,totalFiles:0};
  const actorsRes=await fetch(new URL('/api/catalog/actors?limit=2000',origin),{method:'GET',headers:{'X-AVHub-Token':token},redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!actorsRes.ok)throw new Error(`读取演员列表失败（${actorsRes.status}）`);
  const actorsData=await actorsRes.json() as {items?:{id?:number;name?:string;aliases?:string[];portrait?:string}[]};
  const actors=Array.isArray(actorsData.items)?actorsData.items:[];
  let matched=0,skipped=0;
  for(const actor of actors){
   if(typeof actor.id!=='number'||!actor.name)continue;
   const keys=[actor.name,...(Array.isArray(actor.aliases)?actor.aliases:[])].map(s=>s.trim().toLowerCase()).filter(Boolean);
   const hitPath=keys.map(k=>fileMap.get(k)).find(Boolean);
   if(!hitPath)continue;
   const bytes=await readFile(hitPath).catch(()=>null);
   if(!bytes||!bytes.length||bytes.length>8*1024*1024){skipped++;continue;}
   const ext=path.extname(hitPath).toLowerCase();
   const mime=ext==='.png'?'image/png':'image/jpeg';
   const putRes=await fetch(new URL(`/api/catalog/actors/${actor.id}/portrait`,origin),{method:'PUT',headers:{'X-AVHub-Token':token,'Content-Type':mime},body:bytes,redirect:'error',signal:AbortSignal.timeout(15000)}).catch(()=>null);
   if(putRes&&putRes.ok)matched++;
   else skipped++;
  }
  return {ok:true,matched,skipped,totalFiles:fileMap.size};
 });
 ipcMain.handle('cinema:import-subtitles',async event=>{
  trusted(event);
  const picked=await dialog.showOpenDialog(window,{
   title:'选择包含外挂字幕 (.srt / .ass / .ssa / .vtt) 的本地文件夹（按文件名或番号自动匹配）',
   properties:['openDirectory'],
  });
  if(picked.canceled||!picked.filePaths.length)return {cancelled:true};
  const folderPath=picked.filePaths[0];
  const {readdir}=await import('node:fs/promises');
  const subFiles:{name:string;full:string;stem:string;norm:string}[]=[];
  const langSuffix=/\.(?:zh(?:-[a-z]+)?|chs|cht|sc|tc|cn|en|eng|ja|jp|jpn|ko|kor|default|forced)$/i;
  const scanDir=async(dir:string,depth:number)=>{
   const entries=await readdir(dir,{withFileTypes:true}).catch(()=>[]);
   for(const ent of entries){
    if(subFiles.length>=500)break;
    const full=path.join(dir,ent.name);
    if(ent.isDirectory()&&depth<1){await scanDir(full,depth+1);continue;}
    if(!ent.isFile())continue;
    const ext=path.extname(ent.name).toLowerCase();
    if(!['.srt','.ass','.ssa','.vtt'].includes(ext))continue;
    let stem=path.basename(ent.name,ext).trim();
    while(langSuffix.test(stem))stem=stem.replace(langSuffix,'').trim();
    const norm=stem.toLowerCase().replace(/[^a-z0-9]+/g,'');
    if(stem)subFiles.push({name:ent.name,full,stem:stem.toLowerCase(),norm});
   }
  };
  await scanDir(folderPath,0);
  if(!subFiles.length)return {ok:true,matched:0,skipped:0,totalFiles:0};
  const byStem=new Map<string,number>();
  const byNum=new Map<string,number>();
  for(let page=1;page<=20;page++){
   const res=await fetch(new URL(`/api/media?page=${page}&page_size=120&sort=added`,origin),{method:'GET',headers:{'X-AVHub-Token':token},redirect:'error',signal:AbortSignal.timeout(15000)});
   if(!res.ok)break;
   const data=await res.json() as {items?:{id?:number;name?:string;catalog_normalized_number?:string}[];pages?:number};
   const list=Array.isArray(data.items)?data.items:[];
   for(const item of list){
    if(typeof item.id!=='number'||item.id<=0)continue;
    if(typeof item.name==='string'&&item.name){
     const s=path.basename(item.name,path.extname(item.name)).trim().toLowerCase();
     if(s&&!byStem.has(s))byStem.set(s,item.id);
    }
    if(typeof item.catalog_normalized_number==='string'&&item.catalog_normalized_number){
     const n=item.catalog_normalized_number.toLowerCase().replace(/[^a-z0-9]+/g,'');
     if(n&&!byNum.has(n))byNum.set(n,item.id);
    }
   }
   if(page>=(data.pages??1))break;
  }
  let matched=0,skipped=0;
  for(const sub of subFiles){
   const mediaId=byStem.get(sub.stem)??(sub.norm.length>=5?byNum.get(sub.norm):undefined);
   if(!mediaId){skipped++;continue;}
   try{
    const bytes=await readFile(sub.full);
    if(!bytes.length||bytes.length>16*1024*1024){skipped++;continue;}
    const up=await fetch(new URL(`/api/media/${mediaId}/subtitles/attach`,origin),{
     method:'POST',
     headers:{'X-AVHub-Token':token,'Content-Type':'application/json'},
     body:JSON.stringify({name:sub.name,content_base64:bytes.toString('base64')}),
     redirect:'error',
     signal:AbortSignal.timeout(15000),
    });
    if(up.ok)matched++;else skipped++;
   }catch{skipped++;}
  }
  return {ok:true,matched,skipped,totalFiles:subFiles.length};
 });
 ipcMain.handle('cinema:attach-subtitle',async(event,mediaId:unknown)=>{
  trusted(event);
  if(typeof mediaId!=='number'||!Number.isSafeInteger(mediaId)||mediaId<=0)throw new Error('媒体 ID 无效');
  const picked=await dialog.showOpenDialog(window,{
   title:'选择要关联的本地字幕文件 (.srt / .ass / .ssa / .vtt)',
   properties:['openFile'],
   filters:[{name:'字幕文件 (.srt / .ass / .ssa / .vtt)',extensions:['srt','ass','ssa','vtt']}],
  });
  if(picked.canceled||!picked.filePaths.length)return {cancelled:true};
  const filePath=picked.filePaths[0];
  const bytes=await readFile(filePath);
  if(!bytes.length||bytes.length>16*1024*1024)throw new Error('字幕文件为空或超过 16 MB 限制');
  const response=await fetch(new URL(`/api/media/${mediaId}/subtitles/attach`,origin),{
   method:'POST',
   headers:{'X-AVHub-Token':token,'Content-Type':'application/json'},
   body:JSON.stringify({name:path.basename(filePath),content_base64:bytes.toString('base64')}),
   redirect:'error',
   signal:AbortSignal.timeout(15000),
  });
  if(!response.ok){
   let detail=`关联字幕失败（${response.status}）`;
   try{const err=await response.json() as {detail?:string};if(err?.detail)detail=String(err.detail);}catch{}
   throw new Error(detail);
  }
  return await response.json();
 });
 ipcMain.handle('cinema:restore-backup',async event=>{
  trusted(event);
  const picked=await dialog.showOpenDialog(window,{
   title:'选择要恢复的 AVHub 备份文件',
   properties:['openFile'],
   filters:[{name:'AVHub 备份 (.db / .zip)',extensions:['db','zip']}],
  });
  if(picked.canceled||!picked.filePaths.length)return {cancelled:true};
  const filePath=picked.filePaths[0];
  const info=await stat(filePath);
  if(info.size>2*1024*1024*1024)throw new Error('备份文件不能超过 2 GB');
  const bytes=await readFile(filePath);
  const response=await fetch(new URL('/api/backup/restore',origin),{method:'POST',headers:{'X-AVHub-Token':token,'Content-Type':'application/octet-stream'},body:new Uint8Array(bytes),redirect:'error',signal:AbortSignal.timeout(120000)});
  if(!response.ok){
   let detail=`恢复备份失败（${response.status}）`;
   try{const err=await response.json() as {detail?:unknown};if(typeof err.detail==='string'&&err.detail)detail=err.detail;}catch{}
   throw new Error(detail);
  }
  return response.json();
 });
 ipcMain.handle('cinema:playback',async(event,input:unknown)=>{
  trusted(event);
  if(!playback)throw new Error('原生播放桥接尚未就绪');
  if(!input||typeof input!=='object'||!('action' in input)||typeof input.action!=='string')throw new Error('原生播放请求无效');
  if(input.action==='status')return playback('status');
  if(input.action==='open'){
   const body=input as {mediaId?:unknown;start?:unknown;paused?:unknown;replace?:unknown;notice?:unknown;upNext?:unknown};
   if(!Number.isSafeInteger(body.mediaId)||Number(body.mediaId)<1||typeof body.start!=='number'||!Number.isFinite(body.start)||body.start<0||body.start>1e8||(body.paused!==undefined&&typeof body.paused!=='boolean')||(body.replace!==undefined&&typeof body.replace!=='boolean')||(body.notice!==undefined&&(typeof body.notice!=='string'||body.notice.length>120))||(body.upNext!==undefined&&(typeof body.upNext!=='string'||body.upNext.length>140)))throw new Error('原生播放参数无效');
   return playback('open',{mediaId:body.mediaId,start:body.start,paused:body.paused===true,replace:body.replace===true,...(typeof body.notice==='string'&&body.notice.trim()?{notice:body.notice.trim()}:{}),...(typeof body.upNext==='string'&&body.upNext.trim()?{upNext:body.upNext.trim()}:{})});
  }
  if(input.action==='show'||input.action==='close'){
   const session=(input as {session?:unknown}).session;
   if(typeof session!=='string'||!/^[a-f0-9]{32}$/.test(session))throw new Error('原生播放会话无效');
   return playback(input.action,session);
  }
  if(['toggle-pause','toggle-mute','toggle-pip','bookmark','screenshot','ab-loop','frame-step','frame-back-step','speed-down','speed-up','speed-reset','reset-video'].includes(input.action)){
   const session=(input as {session?:unknown}).session;
   if(typeof session!=='string'||!/^[a-f0-9]{32}$/.test(session))throw new Error('原生播放会话无效');
   return playback(input.action as Parameters<PlaybackBridge>[0],{session});
  }
  if(['seek','seek-relative','pip-size','pip-corner','brightness','contrast','saturation','gamma','sub-delay','sub-scale','sub-pos','audio-delay','audio-preset'].includes(input.action)){
   const body=input as {session?:unknown;value?:unknown};
   if(typeof body.session!=='string'||!/^[a-f0-9]{32}$/.test(body.session)||typeof body.value!=='number'||!Number.isFinite(body.value))throw new Error('原生播放控制参数无效');
   return playback(input.action as Parameters<PlaybackBridge>[0],{session:body.session,value:body.value});
  }
  throw new Error('不支持的原生播放操作');
 });
 let activeUpdateDownload:{filename:string;controller:AbortController;partPath:string}|null=null;
 const downloadedUpdatePaths=new Set<string>();
 const emitUpdateProgress=(payload:{filename:string;status:'downloading'|'verifying'|'done'|'cancelled'|'error';received:number;total:number;speedBps:number;path?:string;verified?:boolean;error?:string})=>{
  if(!window.isDestroyed())window.webContents.send('avhub:update-download',payload);
 };
 ipcMain.handle('cinema:download-update',async(event,input:unknown)=>{
  trusted(event);
  if(!input||typeof input!=='object'||!('action' in input)||typeof (input as {action?:unknown}).action!=='string')throw new Error('更新下载请求无效');
  const req=input as {action:string;tag?:unknown;filename?:unknown;sha256?:unknown;path?:unknown};
  if(req.action==='cancel'){
   if(activeUpdateDownload){
    const current=activeUpdateDownload;
    activeUpdateDownload=null;
    current.controller.abort();
    void unlink(current.partPath).catch(()=>{});
    emitUpdateProgress({filename:current.filename,status:'cancelled',received:0,total:0,speedBps:0});
   }
   return {ok:true};
  }
  if(req.action==='reveal'){
   if(typeof req.path!=='string'||!downloadedUpdatePaths.has(req.path))throw new Error('仅支持打开本次下载的更新包');
   shell.showItemInFolder(req.path);
   return {ok:true};
  }
  if(req.action==='launch-installer'){
   if(typeof req.path!=='string'||!downloadedUpdatePaths.has(req.path))throw new Error('仅支持运行本次下载并校验通过的安装程序');
   const base=path.basename(req.path);
   if(!/^AVHub-Setup-(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)-x64\.exe$/i.test(base))throw new Error('仅支持启动 AVHub 标准安装程序');
   const confirm=await dialog.showMessageBox(window,{
    type:'question',
    buttons:['退出并运行安装程序','取消'],
    defaultId:0,
    cancelId:1,
    title:'准备安装新版本',
    message:`即将关闭 AVHub 并启动 ${base}`,
    detail:'升级安装仅更新程序文件，你的片库数据库、书签、笔记与设置将完整保留。',
   });
   if(confirm.response!==0)return {cancelled:true};
   const openErr=await shell.openPath(req.path);
   if(openErr)throw new Error(`无法启动安装程序：${openErr}`);
   setTimeout(()=>{app.quit();},350);
   return {ok:true};
  }
  if(req.action!=='start')throw new Error('不支持的更新下载操作');
  if(activeUpdateDownload)throw new Error('已有更新包正在下载中，请等待完成或先取消');
  const tag=typeof req.tag==='string'?req.tag.trim():'';
  const filename=typeof req.filename==='string'?req.filename.trim():'';
  const expectedSha=typeof req.sha256==='string'&&/^[0-9a-fA-F]{64}$/.test(req.sha256)?req.sha256.toLowerCase():'';
  const tagMatch=/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(tag);
  const fileMatch=/^AVHub-(Setup|folder-portable|portable)-(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)-x64\.(zip|exe)$/.exec(filename);
  if(!tagMatch||!fileMatch||`${tagMatch[1]}.${tagMatch[2]}.${tagMatch[3]}`!==`${fileMatch[2]}.${fileMatch[3]}.${fileMatch[4]}`)throw new Error('更新包版本或文件名无效');
  const ext=fileMatch[5];
  const save=await dialog.showSaveDialog(window,{
   title:'保存 AVHub 更新包',
   defaultPath:path.join(app.getPath('downloads'),filename),
   filters:[{name:ext==='zip'?'绿色便携版压缩包 (.zip)':'Windows 安装程序 (.exe)',extensions:[ext]}],
  });
  if(save.canceled||!save.filePath)return {cancelled:true};
  const targetPath=save.filePath;
  const partPath=`${targetPath}.avhub-download.part`;
  const url=`https://github.com/jhlxlml/avhub/releases/download/${tag}/${filename}`;
  const controller=new AbortController();
  activeUpdateDownload={filename,controller,partPath};
  let received=0,total=0;
  try{
   emitUpdateProgress({filename,status:'downloading',received:0,total:0,speedBps:0});
   const res=await net.fetch(url,{signal:controller.signal,headers:{'User-Agent':'AVHub-desktop-updater'}});
   if(!res.ok||!res.body)throw new Error(`下载失败（HTTP ${res.status}），可检查网络或前往 GitHub 下载`);
   const lenHeader=Number(res.headers.get('content-length')||'0');
   if(Number.isFinite(lenHeader)&&lenHeader>0)total=lenHeader;
   const hash=expectedSha?createHash('sha256'):null;
   const out=createWriteStream(partPath);
   const reader=res.body.getReader();
   const startedAt=Date.now();
   let lastEmit=0;
   try{
    while(true){
     const {done,value}=await reader.read();
     if(done)break;
     if(!value||!value.byteLength)continue;
     received+=value.byteLength;
     if(hash)hash.update(value);
     if(!out.write(value))await new Promise<void>((resolve,reject)=>{out.once('drain',resolve);out.once('error',reject);});
     const now=Date.now();
     if(now-lastEmit>=180){
      lastEmit=now;
      const elapsedSec=Math.max(0.2,(now-startedAt)/1000);
      emitUpdateProgress({filename,status:'downloading',received,total,speedBps:Math.round(received/elapsedSec)});
     }
    }
    await new Promise<void>((resolve,reject)=>{out.end((err?:Error|null)=>err?reject(err):resolve());});
   }catch(err){
    out.destroy();
    throw err;
   }
   let verified=false;
   if(hash&&expectedSha){
    emitUpdateProgress({filename,status:'verifying',received,total:total||received,speedBps:0});
    const actual=hash.digest('hex');
    if(actual!==expectedSha)throw new Error('安装包 SHA-256 校验未通过，已自动丢弃临时文件，请重试');
    verified=true;
   }
   await rename(partPath,targetPath);
   downloadedUpdatePaths.add(targetPath);
   emitUpdateProgress({filename,status:'done',received,total:total||received,speedBps:0,path:targetPath,verified});
   return {ok:true,path:targetPath,verified};
  }catch(err){
   await unlink(partPath).catch(()=>{});
   if(controller.signal.aborted){
    emitUpdateProgress({filename,status:'cancelled',received,total,speedBps:0});
    return {cancelled:true};
   }
   const msg=err instanceof Error?err.message:'下载失败，请稍后重试或前往 GitHub 下载';
   emitUpdateProgress({filename,status:'error',received,total,speedBps:0,error:msg});
   throw new Error(msg);
  }finally{
   if(activeUpdateDownload?.controller===controller)activeUpdateDownload=null;
  }
 });
 ipcMain.handle('cinema:read',async(event,input:unknown)=>{
  trusted(event);
  if(!input||typeof input!=='object'||!('id' in input)||typeof input.id!=='string'||!/^[\w-]{1,80}$/.test(input.id)||!('path' in input)||typeof input.path!=='string'||input.path.length>4096)throw new Error('读取请求无效');
  const url=new URL(input.path,origin);
  const rules:[RegExp,string[]][]=[[/^\/api\/health$/,[]],[/^\/api\/roots$/,['check_available']],[/^\/api\/roots\/status$/,['ids']],[/^\/api\/scan$/,[]],[/^\/api\/file-permissions$/,['ids']],[/^\/api\/roots\/\d+\/folders$/,['folder','page','page_size']],[/^\/api\/media$/,['q','view','kind','media_type','metadata_status','genre','exclude_genre','actor','maker','label','series','date_from','favorite','watch_status','rating_filter','format_ext','duration_band','resolution','has_subtitles','has_note','size_band','hdr_only','root_id','folder','recursive','page','page_size','sort']],[/^\/api\/media\/[1-9]\d*$/,[]],[/^\/api\/media\/[1-9]\d*\/next$/,['scope']],[/^\/api\/media\/[1-9]\d*\/siblings$/,['page','page_size','scope']],[/^\/api\/media\/[1-9]\d*\/catalog$/,[]],[/^\/api\/media\/[1-9]\d*\/gallery$/,[]],[/^\/api\/media\/[1-9]\d*\/cover-candidates$/,['at','count']],[/^\/api\/media\/[1-9]\d*\/hover-preview$/,[]],[/^\/api\/media\/[1-9]\d*\/playback-state$/,[]],[/^\/api\/media\/[1-9]\d*\/subtitles\/content$/,['path']],[/^\/api\/bookmarks$/,['limit']],[/^\/api\/media\/[1-9]\d*\/bookmarks$/,[]],[/^\/api\/media\/[1-9]\d*\/chapters$/,[]],[/^\/api\/media\/[1-9]\d*\/versions$/,[]],[/^\/api\/media\/[1-9]\d*\/related$/,['limit']],[/^\/api\/library\/duplicates$/,[]],[/^\/api\/library\/smart-collections$/,[]],[/^\/api\/library\/stats$/,[]],[/^\/api\/library\/journal$/,['date']],[/^\/api\/library\/incomplete$/,['kind','limit']],[/^\/api\/library\/tags$/,[]],[/^\/api\/library\/largest$/,['watch_status','root_id','mode','limit']],[/^\/api\/storage\/preview-cache$/,[]],[/^\/api\/backup\/auto$/,[]],[/^\/api\/catalog\/actors$/,['category','q','limit']],[/^\/api\/catalog\/actors\/[1-9]\d*\/costars$/,['limit']],[/^\/api\/catalog\/facets$/,[]],[/^\/api\/media\/[1-9]\d*\/file-actions$/,[]],[/^\/api\/file-operations$/,['page']],[/^\/api\/file-states$/,['page','state']],[/^\/api\/source-changes$/,['page']],[/^\/api\/recycle-records$/,['page','q','refresh']],[/^\/api\/storage$/,[]],[/^\/api\/storage\/missing-artwork$/,[]],[/^\/api\/preferences$/,[]],[/^\/api\/subtitles\/ai\/status$/,[]],[/^\/api\/subtitles\/search$/,['q','limit']],[/^\/api\/screenshots\/settings$/,[]],[/^\/api\/diagnostics$/,[]],[/^\/api\/thumbnails$/,[]],[/^\/api\/thumbnails\/failed$/,['page','page_size']],[/^\/api\/series$/,['q','root_id','page','page_size']],[/^\/api\/series\/[1-9]\d*$/,['season','root_id','page','page_size']],[/^\/api\/playlists$/,[]],[/^\/api\/playlists\/[1-9]\d*$/,['page','page_size','q']],[/^\/api\/remote-streams$/,[]],[/^\/thumbs\/[1-9]\d*(?:\/hd)?$/,['v']],[/^\/actor-portraits\/[1-9]\d*$/,['v']],[/^\/gallery\/[1-9]\d*\/[a-zA-Z0-9_-]{1,64}\.(?:jpg|png)$/,['v']],[/^\/bookmark-thumbs\/[1-9]\d*\/[1-9]\d*$/,['v']]];
  const rule=rules.find(([pattern])=>pattern.test(url.pathname));
  if(!input.path.startsWith('/')||input.path.startsWith('//')||url.origin!==origin||url.hash||url.username||url.password||!rule||Array.from(url.searchParams.keys()).some(key=>!rule[1].includes(key)||url.searchParams.getAll(key).length!==1))throw new Error('此接口不在只读白名单中');
  if(url.pathname==='/api/media'&&(!url.searchParams.has('page')||Number(url.searchParams.get('page_size')??48)>120))throw new Error('媒体查询必须使用分页');
  if(requests.has(input.id))throw new Error('重复的读取请求');
  const controller=new AbortController(),entryState={controller,cancelled:false};requests.set(input.id,entryState);
  const timer=setTimeout(()=>controller.abort(),15000);
  try{
   const response=await fetch(url,{method:'GET',headers:{'X-AVHub-Token':token},redirect:'error',signal:controller.signal});
   if(!response.ok)throw new Error(`读取失败（${response.status}），请刷新后重试`);
   const image=url.pathname.startsWith('/thumbs/')||url.pathname.startsWith('/actor-portraits/')||url.pathname.startsWith('/gallery/')||url.pathname.startsWith('/bookmark-thumbs/'),maximum=image?12*1024*1024:8*1024*1024;
   const contentType=response.headers.get('content-type')??'';
   if(image?!/^image\/(jpeg|png|webp)(;|$)/i.test(contentType):!/^application\/json(;|$)/i.test(contentType))throw new Error('本地服务返回类型不匹配');
   const chunks:Uint8Array[]=[];let size=0;
   if(!response.body)throw new Error('本地服务没有返回内容');
   for await(const chunk of response.body){size+=chunk.length;if(size>maximum){controller.abort();throw new Error('读取内容超过限制');}chunks.push(chunk);}
   const bytes=Buffer.concat(chunks);
   if(image)return `data:${contentType.split(';')[0]};base64,${bytes.toString('base64')}`;
   const value:unknown=JSON.parse(bytes.toString('utf8'));
   if(url.pathname==='/api/health'&&(!value||typeof value!=='object'||!('api_protocol' in value)||value.api_protocol!==expected.api_protocol||!('build_id' in value)||value.build_id!==expected.build_id))throw new Error('本地服务版本不匹配，请重新构建并启动');
   return value;
  }catch(error){
   if(entryState.cancelled&&(controller.signal.aborted||(error instanceof Error&&error.name==='AbortError')))return undefined;
   throw error;
  }finally{clearTimeout(timer);requests.delete(input.id);}
 });
 window.webContents.session.setPermissionCheckHandler((_wc,permission)=>permission==='clipboard-sanitized-write');
 window.webContents.session.setPermissionRequestHandler((_contents,permission,callback)=>callback(permission==='clipboard-sanitized-write'));
 const assets=pathToFileURL(path.join(normalizedRoot,'cinema-os/dist')+path.sep).href;
 window.webContents.session.webRequest.onBeforeRequest((details,callback)=>callback({cancel:!details.url.startsWith(assets)&&!details.url.startsWith('data:')&&!details.url.startsWith('blob:')}));
 window.webContents.setWindowOpenHandler(()=>({action:'deny'}));
 window.webContents.on('context-menu',(_event,params)=>{
  const template:Electron.MenuItemConstructorOptions[]=[];
  if(params.isEditable){
   template.push(
    {label:'撤销',role:'undo',enabled:params.editFlags.canUndo},
    {label:'重做',role:'redo',enabled:params.editFlags.canRedo},
    {type:'separator'},
    {label:'剪切',role:'cut',enabled:params.editFlags.canCut},
    {label:'复制',role:'copy',enabled:params.editFlags.canCopy},
    {label:'粘贴',role:'paste',enabled:params.editFlags.canPaste},
    {label:'删除',role:'delete',enabled:params.editFlags.canDelete},
    {type:'separator'},
    {label:'全选',role:'selectAll',enabled:params.editFlags.canSelectAll},
   );
  }else if(params.selectionText&&params.selectionText.trim()){
   template.push(
    {label:'复制',role:'copy'},
    {label:'全选',role:'selectAll'},
   );
  }
  if(template.length)Menu.buildFromTemplate(template).popup({window});
 });
 window.webContents.on('will-navigate',(event,url)=>{if(url!==entry)event.preventDefault();});
 window.on('app-command',(_event,cmd)=>{
  if(window.isDestroyed())return;
  if(cmd==='browser-backward')window.webContents.send('avhub:nav','back');
  else if(cmd==='browser-forward')window.webContents.send('avhub:nav','forward');
 });
 window.webContents.on('will-attach-webview',event=>event.preventDefault());
 window.once('closed',()=>{try{globalShortcut.unregister('CommandOrControl+Shift+H');}catch{}void companion.stop().catch(()=>{});requests.forEach(item=>{item.cancelled=true;item.controller.abort();});requests.clear();if(activeUpdateDownload){activeUpdateDownload.controller.abort();void unlink(activeUpdateDownload.partPath).catch(()=>{});activeUpdateDownload=null;}detachScraper();ipcMain.removeHandler('cinema:read');ipcMain.removeHandler('cinema:mutate');ipcMain.removeHandler('cinema:file-op');ipcMain.removeHandler('cinema:choose-folder');ipcMain.removeHandler('cinema:media-action');ipcMain.removeHandler('cinema:app-command');ipcMain.removeHandler('cinema:data-location');ipcMain.removeHandler('cinema:set-theme');ipcMain.removeHandler('cinema:export-backup');ipcMain.removeHandler('cinema:export-nfo');ipcMain.removeHandler('cinema:export-csv');ipcMain.removeHandler('cinema:export-playlist');ipcMain.removeHandler('cinema:export-clip');ipcMain.removeHandler('cinema:export-reel');ipcMain.removeHandler('cinema:import-playlist');ipcMain.removeHandler('cinema:import-actor-portraits');ipcMain.removeHandler('cinema:import-subtitles');ipcMain.removeHandler('cinema:attach-subtitle');ipcMain.removeHandler('cinema:restore-backup');ipcMain.removeHandler('cinema:cancel');ipcMain.removeHandler('cinema:playback');ipcMain.removeHandler('cinema:download-update');ipcMain.removeHandler('cinema:companion');ipcMain.removeHandler('cinema:play-remote-stream');});
 void window.loadURL(entry);
 return window;
}
