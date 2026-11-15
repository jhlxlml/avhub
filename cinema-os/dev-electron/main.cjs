const {app,BrowserWindow,session}=require('electron');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const previewRoot=path.resolve(__dirname,'..');
app.setPath('userData',process.env.CINEMA_TEST_PROFILE||path.join(previewRoot,'..','build','cinema-os','profile'));
const dev=process.argv.includes('--dev');
const entry=dev?'http://127.0.0.1:5192/':pathToFileURL(path.join(previewRoot,'dist','index.html')).href;
let previewWindow;
app.whenReady().then(()=>{
 session.defaultSession.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false));
 session.defaultSession.setPermissionCheckHandler(()=>false);
 session.defaultSession.webRequest.onBeforeRequest((details,callback)=>{
  const url=new URL(details.url);
  const allowed=dev?url.origin==='http://127.0.0.1:5192'||url.origin==='ws://127.0.0.1:5192':url.protocol==='file:'&&decodeURIComponent(url.pathname).replace(/^\//,'').toLowerCase().startsWith(path.join(previewRoot,'dist').replaceAll('\\','/').toLowerCase()+'/');
  callback({cancel:!allowed&&!['data:','blob:','devtools:'].includes(url.protocol)});
 });
 const win=new BrowserWindow({title:'AVHub · Cinema OS 2.0 Preview',show:false,width:1440,height:900,minWidth:608,minHeight:400,backgroundColor:'#141516',autoHideMenuBar:true,webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true}});
 previewWindow=win;
 win.once('ready-to-show',()=>{win.show();win.focus();console.log('[Cinema OS] 桌面窗口已显示。关闭窗口即可结束预览；终端保持运行是正常现象。');});
 win.once('closed',()=>{previewWindow=undefined;});
 win.webContents.on('did-fail-load',(_event,code,description,url)=>{console.error(`[Cinema OS] 页面加载失败：${code} ${description} ${url}`);});
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
 win.webContents.on('will-navigate',(event,url)=>{if(url.split('#')[0]!==entry)event.preventDefault();});
 win.webContents.on('will-attach-webview',event=>event.preventDefault());
 void win.loadURL(entry).catch(error=>{console.error('[Cinema OS] 无法加载预览页面：',error.message);win.show();});
});
app.on('window-all-closed',()=>app.quit());
