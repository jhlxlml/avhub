import {BrowserWindow,ipcMain} from 'electron';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

// A separate capability from avhubDesktop: no arbitrary URL, headers, method,
// native command or source path crosses this bridge.
export function cinemaReadOnlyWindow(root:string,origin:string,token:string){
 const entry=pathToFileURL(path.join(root,'cinema-os/dist/index.html')).href;
 const expected=JSON.parse(readFileSync(path.join(root,'app/build-info.json'),'utf8')) as {api_protocol:number;build_id:string};
 const window=new BrowserWindow({title:'AVHub · Cinema OS · 只读媒体库',width:1440,height:900,minWidth:608,minHeight:400,backgroundColor:'#141516',autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,'cinemaPreload.js'),contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true,partition:'cinema-read-only'}});
 const requests=new Map<string,AbortController>();
 const trusted=(event:Electron.IpcMainInvokeEvent)=>{
  if(event.sender!==window.webContents||event.senderFrame!==window.webContents.mainFrame||event.senderFrame.url!==entry)throw new Error('只读窗口来源无效');
 };
 ipcMain.handle('cinema:cancel',(event,id:unknown)=>{trusted(event);if(typeof id==='string')requests.get(id)?.abort();});
 ipcMain.handle('cinema:read',async(event,input:unknown)=>{
  trusted(event);
  if(!input||typeof input!=='object'||!('id' in input)||typeof input.id!=='string'||!/^[\w-]{1,80}$/.test(input.id)||!('path' in input)||typeof input.path!=='string'||input.path.length>4096)throw new Error('读取请求无效');
  const url=new URL(input.path,origin);
  const rules:[RegExp,string[]][]=[[/^\/api\/health$/,[]],[/^\/api\/roots$/,['check_available']],[/^\/api\/roots\/\d+\/folders$/,['folder','page','page_size']],[/^\/api\/media$/,['q','view','kind','favorite','watch_status','format_ext','duration_band','resolution','root_id','folder','recursive','page','page_size','sort']],[/^\/api\/media\/[1-9]\d*$/,[]],[/^\/api\/series$/,['q','root_id','page','page_size']],[/^\/api\/series\/[1-9]\d*$/,['season','root_id','page','page_size']],[/^\/thumbs\/[1-9]\d*$/,['v']]];
  const rule=rules.find(([pattern])=>pattern.test(url.pathname));
  if(!input.path.startsWith('/')||input.path.startsWith('//')||url.origin!==origin||url.hash||url.username||url.password||!rule||Array.from(url.searchParams.keys()).some(key=>!rule[1].includes(key)||url.searchParams.getAll(key).length!==1))throw new Error('此接口不在只读白名单中');
  if(url.pathname==='/api/media'&&(!url.searchParams.has('page')||Number(url.searchParams.get('page_size')??48)>120))throw new Error('媒体查询必须使用分页');
  if(requests.has(input.id))throw new Error('重复的读取请求');
  const controller=new AbortController();requests.set(input.id,controller);
  const timer=setTimeout(()=>controller.abort(),15000);
  try{
   const response=await fetch(url,{method:'GET',headers:{'X-AVHub-Token':token},redirect:'error',signal:controller.signal});
   if(!response.ok)throw new Error(`读取失败（${response.status}），请刷新后重试`);
   const image=url.pathname.startsWith('/thumbs/'),maximum=image?12*1024*1024:8*1024*1024;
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
  }finally{clearTimeout(timer);requests.delete(input.id);}
 });
 window.webContents.session.setPermissionCheckHandler(()=>false);
 window.webContents.session.setPermissionRequestHandler((_contents,_permission,callback)=>callback(false));
 const assets=pathToFileURL(path.join(root,'cinema-os/dist')+path.sep).href;
 window.webContents.session.webRequest.onBeforeRequest((details,callback)=>callback({cancel:!details.url.startsWith(assets)&&!details.url.startsWith('data:')&&!details.url.startsWith('blob:')}));
 window.webContents.setWindowOpenHandler(()=>({action:'deny'}));
 window.webContents.on('will-navigate',(event,url)=>{if(url!==entry)event.preventDefault();});
 window.webContents.on('will-attach-webview',event=>event.preventDefault());
 window.once('closed',()=>{requests.forEach(controller=>controller.abort());requests.clear();ipcMain.removeHandler('cinema:read');ipcMain.removeHandler('cinema:cancel');});
 void window.loadURL(entry);
 return window;
}
