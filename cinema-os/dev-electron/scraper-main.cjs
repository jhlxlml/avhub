const {app,BrowserWindow,ipcMain,session,safeStorage,dialog,shell}=require('electron');
const path=require('node:path');
const fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'../..');
const home=path.resolve(process.env.CINEMA_SCRAPER_HOME||path.join(app.getPath('appData'),'AVHub-Cinema-Scraper'));
fs.mkdirSync(home,{recursive:true});
const marker=path.join(home,'cinema-scraper-profile.json');
if(fs.lstatSync(home).isSymbolicLink()||fs.existsSync(path.join(home,'library.db')))throw new Error('不能使用正式媒体库或链接作为独立刮削目录');
if(fs.existsSync(marker)){if(JSON.parse(fs.readFileSync(marker,'utf8')).owner!=='avhub-cinema-scraper-v1')throw new Error('目录归属不匹配');}
else{if(fs.readdirSync(home).length)throw new Error('请使用空的独立刮削目录');fs.writeFileSync(marker,JSON.stringify({owner:'avhub-cinema-scraper-v1'}));}
app.setPath('userData',home);
const locked=app.requestSingleInstanceLock();if(!locked)app.quit();
let engine,window,allowQuit=false,closing=false;
const entry=pathToFileURL(path.join(root,'cinema-os/dist/index.html')).href;
const secretFile=path.join(home,'credentials.enc');
let saved={tmdbToken:'',dmmApiId:'',dmmAffiliateId:''},storage='empty';
app.whenReady().then(async()=>{
 if(!locked)return;
 if(fs.existsSync(secretFile)){
  if(!safeStorage.isEncryptionAvailable())throw new Error('Windows 安全存储不可用，未读取凭证');
  saved=JSON.parse(safeStorage.decryptString(fs.readFileSync(secretFile)));storage='encrypted';
 }
 const credentials=()=>({tmdbToken:process.env.CINEMA_TMDB_TOKEN||saved.tmdbToken,dmmApiId:process.env.CINEMA_DMM_API_ID||saved.dmmApiId,dmmAffiliateId:process.env.CINEMA_DMM_AFFILIATE_ID||saved.dmmAffiliateId});
 const {ScraperEngine}=await import(pathToFileURL(path.join(root,'build/cinema-os/scraper-engine/engine.mjs')).href);
 engine=new ScraperEngine(path.join(home,'scrape-data'),credentials,()=>storage);
 ipcMain.handle('cinema:scraper',async(event,input)=>{
  if(!window||event.sender!==window.webContents||event.senderFrame!==window.webContents.mainFrame||event.senderFrame.url!==entry)throw new Error('刮削操作来源无效');
  if(input&&typeof input==='object'&&input.op==='provider-help'){const url=input.provider==='tmdb'?'https://developer.themoviedb.org/docs/authentication-application':input.provider==='dmm'?'https://affiliate.dmm.com/api/':null;if(!url)throw new Error('来源无效');await shell.openExternal(url);return engine.snapshot();}
  if(input&&typeof input==='object'&&input.op==='reveal-export'){if(typeof input.id!=='string')throw new Error('导出 ID 无效');shell.showItemInFolder(engine.exportPath(input.id));return engine.snapshot();}
  if(input&&typeof input==='object'&&input.op==='configure'){
   const keys=input.provider==='tmdb'?['tmdbToken']:input.provider==='dmm'?['dmmApiId','dmmAffiliateId']:[];if(!keys.length)throw new Error('来源无效');
   if(keys.some(key=>typeof input[key]!=='string'||input[key].length>4096||/[\r\n]/.test(input[key]))||typeof input.remember!=='boolean')throw new Error('凭证格式无效');
   const next={...saved,...Object.fromEntries(keys.map(key=>[key,input[key].trim()]))};
   if(input.remember){
    if(!safeStorage.isEncryptionAvailable())throw new Error('安全存储不可用，请取消记住凭证后仅在本次会话使用');
    const temp=secretFile+'.tmp';fs.writeFileSync(temp,safeStorage.encryptString(JSON.stringify(next)),{mode:0o600});fs.renameSync(temp,secretFile);storage='encrypted';
   }else{if(fs.existsSync(secretFile))fs.unlinkSync(secretFile);storage=Object.values(next).some(Boolean)?'session':'empty';}
   saved=next;return engine.snapshot();
  }
  return engine.invoke(input);
 });
 session.defaultSession.setPermissionCheckHandler(()=>false);
 session.defaultSession.setPermissionRequestHandler((_contents,_permission,callback)=>callback(false));
 const assets=pathToFileURL(path.join(root,'cinema-os/dist')+path.sep).href;
 session.defaultSession.webRequest.onBeforeRequest((details,callback)=>callback({cancel:!details.url.startsWith(assets)&&!details.url.startsWith('data:')&&!details.url.startsWith('blob:')}));
 window=new BrowserWindow({title:'AVHub · Cinema OS · 独立刮削',width:1440,height:900,minWidth:608,minHeight:400,backgroundColor:'#111517',autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,'scraper-preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true}});
 window.webContents.setWindowOpenHandler(()=>({action:'deny'}));window.webContents.on('will-navigate',(event,url)=>{if(url!==entry)event.preventDefault();});window.webContents.on('will-attach-webview',event=>event.preventDefault());
 window.on('close',event=>{if(!allowQuit){event.preventDefault();app.quit();}});
 await window.loadURL(entry);
}).catch(error=>{dialog.showErrorBox('独立刮削启动失败',error.message);allowQuit=true;app.quit();});
app.on('before-quit',event=>{if(allowQuit||!engine)return;event.preventDefault();if(closing)return;closing=true;engine.close().then(()=>{allowQuit=true;app.quit();}).catch(()=>{closing=false;dialog.showErrorBox('独立目录保存失败','请检查磁盘空间后重试关闭；没有操作原媒体文件。');});});
app.on('window-all-closed',()=>app.quit());
