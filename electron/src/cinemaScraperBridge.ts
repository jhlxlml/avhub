import {app,BrowserWindow as ElectronBrowserWindow,ipcMain,safeStorage,session,shell,type BrowserWindow} from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

type NetworkConfig={mode:'direct'|'system'|'custom';proxy:string;userAgent:string};
type Credentials={tmdbToken:string;dmmApiId:string;dmmAffiliateId:string;javdbCookie?:string;javbusCookie?:string};
type ScraperEngineInstance={
 snapshot:()=>{tasks:{state:string}[];preferences?:{mirrors?:{javdb?:string;javbus?:string}};[key:string]:unknown};
 exportPath:(id:string)=>string;
 invoke:(input:unknown)=>Promise<Record<string,unknown>>;
 close:()=>Promise<void>;
};

const ALLOWED_HOSTS=[
 'api.themoviedb.org','api.dmm.com','www.javbus.com','javbus.com','javdb.com','www.javdb.com','www.avbase.net',
 'www.mgstage.com','adult.contents.fc2.com','translate.googleapis.com','image.tmdb.org',
 'pics.dmm.co.jp','cc3001.dmm.co.jp','sampleimg.dmm.co.jp','c0.jdbstatic.com',
 'pics.javbus.com','image.mgstage.com','contents-thumbnail2.fc2.com','contents-thumbnail.fc2.com',
 'raw.githubusercontent.com','airav.io','www.airav.io','www.airav.wiki','wiki-img.airav.wiki','img.airav.wiki','cdn.airav.wiki',
];

const TEST_URLS:Record<string,string>={
 tmdb:'https://api.themoviedb.org/3/configuration',
 dmm:'https://api.dmm.com/affiliate/v3/ItemList',
 javdb:'https://javdb.com/',
 javbus:'https://www.javbus.com/',
 avbase:'https://www.avbase.net/',
 airav:'https://airav.io/',
 mgstage:'https://www.mgstage.com/',
 fc2:'https://adult.contents.fc2.com/',
 gfriends:'https://raw.githubusercontent.com/gfriends/gfriends/master/Filetree.json',
};

function parseNetwork(input:unknown):NetworkConfig{
 if(!input||typeof input!=='object'||Array.isArray(input))throw new Error('网络配置格式无效');
 const obj=input as Record<string,unknown>;
 if(typeof obj.mode!=='string'||!['direct','system','custom'].includes(obj.mode)||typeof obj.proxy!=='string'||obj.proxy.length>300)throw new Error('网络配置格式无效');
 const rawUa=obj.userAgent===undefined?'':obj.userAgent;
 if(typeof rawUa!=='string'||rawUa.length>400||/[\r\n]/.test(rawUa))throw new Error('User-Agent 格式或长度无效');
 const userAgent=rawUa.trim();
 const mode=obj.mode as NetworkConfig['mode'];
 if(mode!=='custom')return {mode,proxy:'',userAgent};
 const url=new URL(obj.proxy);
 if(!['http:','socks5:'].includes(url.protocol)||url.username||url.password||!url.hostname||(!url.port&&url.protocol!=='http:')||!['','/'].includes(url.pathname)||url.search||url.hash){
  throw new Error('代理仅支持无账号密码的 http://主机:端口 或 socks5://主机:端口');
 }
 return {mode:'custom',proxy:url.href.replace(/\/$/,''),userAgent};
}

function resolveScraperHome():string{
 const home=path.resolve(process.env.CINEMA_SCRAPER_HOME||path.join(app.getPath('appData'),'AVHub-Cinema-Scraper'));
 fs.mkdirSync(home,{recursive:true});
 const marker=path.join(home,'cinema-scraper-profile.json');
 if(fs.lstatSync(home).isSymbolicLink()||fs.existsSync(path.join(home,'library.db')))throw new Error('不能使用正式媒体库或链接作为独立刮削目录');
 if(fs.existsSync(marker)){
  if((JSON.parse(fs.readFileSync(marker,'utf8')) as {owner?:unknown}).owner!=='avhub-cinema-scraper-v1')throw new Error('独立刮削目录归属不匹配');
 }else{
  if(fs.readdirSync(home).length)throw new Error('请使用空的独立刮削目录');
  fs.writeFileSync(marker,JSON.stringify({owner:'avhub-cinema-scraper-v1'}));
 }
 return home;
}

export function attachCinemaScraper(root:string,window:BrowserWindow,entry:string):()=>void{
 const engineDir=app.isPackaged?path.join(process.resourcesPath,'cinema-scraper'):path.join(root,'build/cinema-os/scraper-engine');
 const engineFile=path.join(engineDir,'engine.mjs');
 const providersFile=path.join(engineDir,'providers.mjs');
 const javWebFile=path.join(engineDir,'jav-web.mjs');
 let engine:ScraperEngineInstance|undefined;
 let initPromise:Promise<void>|undefined;
 let saved:Credentials={tmdbToken:'',dmmApiId:'',dmmAffiliateId:''};
 let storage='empty';
 let network:NetworkConfig={mode:'system',proxy:'',userAgent:''};
 let home='';
 let secretFile='';
 let networkFile='';
 let requestFn:(...args:unknown[])=>Promise<{status:number}>;
 let authWindow:BrowserWindow|null=null;
 let networkSessionRef:Electron.Session|null=null;

 const ensureReady=async()=>{
  if(engine)return;
  if(initPromise)return initPromise;
  initPromise=(async()=>{
   if(!fs.existsSync(engineFile)||!fs.existsSync(providersFile)||!fs.existsSync(javWebFile)){
    throw new Error('C6 刮削引擎尚未构建，请先运行 npm run cinema:build:scraper');
   }
   home=resolveScraperHome();
   secretFile=path.join(home,'credentials.enc');
   networkFile=path.join(home,'network.json');
   if(fs.existsSync(secretFile)){
    if(safeStorage.isEncryptionAvailable()){
     try{
      saved=JSON.parse(safeStorage.decryptString(fs.readFileSync(secretFile))) as Credentials;
      storage='encrypted';
     }catch{
      saved={tmdbToken:'',dmmApiId:'',dmmAffiliateId:''};
      storage='empty';
     }
    }
   }
   if(fs.existsSync(networkFile)){
    network=parseNetwork(JSON.parse(fs.readFileSync(networkFile,'utf8')));
   }
   const credentials=()=>({
    tmdbToken:process.env.CINEMA_TMDB_TOKEN||saved.tmdbToken,
    dmmApiId:process.env.CINEMA_DMM_API_ID||saved.dmmApiId,
    dmmAffiliateId:process.env.CINEMA_DMM_AFFILIATE_ID||saved.dmmAffiliateId,
    javdbCookie:saved.javdbCookie||'',
    javbusCookie:saved.javbusCookie||'',
   });
   const {isJavImageHost}=await import(pathToFileURL(javWebFile).href) as {isJavImageHost:(host:string)=>boolean};
   const {createTransport,transport}=await import(pathToFileURL(providersFile).href) as {
    createTransport:(fn:(url:URL,options:RequestInit)=>Promise<Response>)=>(...args:unknown[])=>Promise<{status:number}>;
    transport:(...args:unknown[])=>Promise<{status:number}>;
   };
   const {ScraperEngine}=await import(pathToFileURL(engineFile).href) as {
    ScraperEngine:new(dir:string,creds:()=>Credentials,storageFn:()=>string,req:(...args:unknown[])=>Promise<{status:number}>)=>ScraperEngineInstance;
   };
   const networkSession=session.fromPartition('persist:cinema-scraper-network',{cache:true});
   const defaultUserAgent=networkSession.getUserAgent();
   networkSessionRef=networkSession;
   networkSession.webRequest.onBeforeRequest((details,callback)=>{
    const url=new URL(details.url);
    if(authWindow&&!authWindow.isDestroyed()&&details.webContentsId===authWindow.webContents.id){
     callback({cancel:url.protocol!=='https:'&&url.protocol!=='http:'});
     return;
    }
    const mirrors=engine?.snapshot().preferences?.mirrors;
    const mirrorHosts=[mirrors?.javdb,mirrors?.javbus].filter((h):h is string=>typeof h==='string'&&h.length>0);
    callback({cancel:url.protocol!=='https:'||url.port!==''||!(ALLOWED_HOSTS.includes(url.hostname)||url.hostname.endsWith('.airav.io')||url.hostname.endsWith('.airav.wiki')||isJavImageHost(url.hostname)||mirrorHosts.includes(url.hostname))});
   });
   const sentCookieNamesByReq=new Map<number,string>();
   networkSession.webRequest.onBeforeSendHeaders((details,callback)=>{
    const headers={...details.requestHeaders};
    if(!authWindow||authWindow.isDestroyed()||details.webContentsId!==authWindow.webContents.id){
     const host=new URL(details.url).hostname;
     const mirrors=engine?.snapshot().preferences?.mirrors;
     const javdbHost=mirrors?.javdb||'javdb.com';
     const javbusHost=mirrors?.javbus||'www.javbus.com';
     const acceptVal=String(headers.Accept||headers.accept||'');
     if(acceptVal.includes('text/html')){
      delete headers['sec-fetch-mode'];delete headers['Sec-Fetch-Mode'];
      delete headers['sec-fetch-dest'];delete headers['Sec-Fetch-Dest'];
      delete headers['sec-fetch-site'];delete headers['Sec-Fetch-Site'];
      headers['Sec-Fetch-Mode']='navigate';
      headers['Sec-Fetch-Dest']='document';
      headers['Sec-Fetch-Site']='same-origin';
      headers['Sec-Fetch-User']='?1';
      headers['Upgrade-Insecure-Requests']='1';
     }
     const manual=(host===javdbHost||host.endsWith('.javdb.com'))?(saved.javdbCookie||''):(host===javbusHost||host.endsWith('javbus.com'))?(saved.javbusCookie||''):'';
     void Promise.all([
      networkSession.cookies.get({url:details.url}).catch(()=>[]),
      host.endsWith('javbus.com')?networkSession.cookies.get({domain:'javbus.com'}).catch(()=>[]):Promise.resolve([]),
     ]).then(([byUrl,byDom])=>{
      const merged=new Map<string,string>();
      const existing=typeof headers.Cookie==='string'?headers.Cookie:typeof headers.cookie==='string'?headers.cookie:'';
      for(const src of [manual,existing]){
       for(const part of src.split(';')){const idx=part.indexOf('=');if(idx>0)merged.set(part.slice(0,idx).trim(),part.slice(idx+1).trim());}
      }
      for(const c of [...byDom,...byUrl])merged.set(c.name,c.value);
      if(merged.size){
       headers.Cookie=[...merged.entries()].map(([k,v])=>`${k}=${v}`).join('; ');
       delete headers.cookie;
      }
      sentCookieNamesByReq.set(details.id,[...merged.keys()].join(',')||'none');
      if(sentCookieNamesByReq.size>200){const first=sentCookieNamesByReq.keys().next().value;if(first!==undefined)sentCookieNamesByReq.delete(first);}
      callback({requestHeaders:headers});
     }).catch(()=>callback({requestHeaders:headers}));
     return;
    }
    callback({requestHeaders:headers});
   });
   networkSession.webRequest.onHeadersReceived((details,callback)=>{
    const names=sentCookieNamesByReq.get(details.id);
    if(names!==undefined){
     sentCookieNamesByReq.delete(details.id);
     const responseHeaders={...(details.responseHeaders||{})};
     responseHeaders['x-avhub-cookies']=[names];
     responseHeaders['x-avhub-final-url']=[details.url];
     callback({responseHeaders});
     return;
    }
    callback({responseHeaders:details.responseHeaders});
   });
   const applyNetwork=async(config:NetworkConfig)=>{
    networkSession.setUserAgent(config.userAgent||defaultUserAgent);
    await networkSession.setProxy(config.mode==='custom'?{mode:'fixed_servers',proxyRules:config.proxy}:{mode:config.mode});
    await networkSession.closeAllConnections();
   };
   await applyNetwork(network);
   const sessionTransport=createTransport((url,options)=>networkSession.fetch(url.href,{...options,credentials:'include'}));
   requestFn=sessionTransport;
   engine=new ScraperEngine(path.join(home,'scrape-data'),credentials,()=>storage,requestFn);
   // Store applyNetwork on engine host closure via helper map? Keep local:
   applyNetworkRef=applyNetwork;
  })();
  return initPromise;
 };
 let applyNetworkRef:(config:NetworkConfig)=>Promise<void>=async()=>{};

 const snapshot=()=>{
  if(!engine)throw new Error('刮削引擎尚未就绪');
  return {...engine.snapshot(),network};
 };

 ipcMain.handle('cinema:scraper',async(event,input:unknown)=>{
  if(event.sender!==window.webContents||event.senderFrame!==window.webContents.mainFrame||event.senderFrame.url!==entry){
   throw new Error('刮削操作来源无效');
  }
  await ensureReady();
  if(!engine)throw new Error('刮削引擎尚未就绪');
  if(input&&typeof input==='object'&&!Array.isArray(input)){
   const req=input as Record<string,unknown>;
   if(req.op==='provider-help'){
    const url=req.provider==='tmdb'?'https://developer.themoviedb.org/docs/authentication-application':req.provider==='dmm'?'https://affiliate.dmm.com/api/':null;
    if(!url)throw new Error('来源无效');
    await shell.openExternal(url);
    return snapshot();
   }
   if(req.op==='reveal-export'){
    if(typeof req.id!=='string')throw new Error('导出 ID 无效');
    shell.showItemInFolder(engine.exportPath(req.id));
    return snapshot();
   }
   if(req.op==='configure'){
    const keys=req.provider==='tmdb'?['tmdbToken']:req.provider==='dmm'?['dmmApiId','dmmAffiliateId']:req.provider==='javdb'?['javdbCookie']:req.provider==='javbus'?['javbusCookie']:[];
    if(!keys.length)throw new Error('来源无效');
    if(keys.some(key=>typeof req[key]!=='string'||(req[key] as string).length>8192||/[\r\n]/.test(req[key] as string))||typeof req.remember!=='boolean')throw new Error('凭证格式无效');
    const next:Credentials={...saved};
    for(const key of keys){
     if(key==='tmdbToken')next.tmdbToken=(req.tmdbToken as string).trim();
     if(key==='dmmApiId')next.dmmApiId=(req.dmmApiId as string).trim();
     if(key==='dmmAffiliateId')next.dmmAffiliateId=(req.dmmAffiliateId as string).trim();
     if(key==='javdbCookie')next.javdbCookie=(req.javdbCookie as string).trim();
     if(key==='javbusCookie')next.javbusCookie=(req.javbusCookie as string).trim();
    }
    if(req.remember){
     if(!safeStorage.isEncryptionAvailable())throw new Error('安全存储不可用，请取消记住凭证后仅在本次会话使用');
     const temp=secretFile+'.tmp';
     fs.writeFileSync(temp,safeStorage.encryptString(JSON.stringify(next)),{mode:0o600});
     fs.renameSync(temp,secretFile);
     storage='encrypted';
    }else{
     if(fs.existsSync(secretFile))fs.unlinkSync(secretFile);
     storage=Object.values(next).some(Boolean)?'session':'empty';
    }
    saved=next;
    return snapshot();
   }
   if(req.op==='network-settings'){
    if(engine.snapshot().tasks.some(task=>['searching','downloading'].includes(task.state)))throw new Error('请先暂停或完成正在请求的任务，再更改网络设置');
    const next=parseNetwork(input);
    await applyNetworkRef(next);
    const temp=networkFile+'.tmp';
    fs.writeFileSync(temp,JSON.stringify(next),{mode:0o600});
    fs.renameSync(temp,networkFile);
    network=next;
    return snapshot();
   }
   if(req.op==='open-site-auth'){
    const target=typeof req.provider==='string'?req.provider:'';
    if(!['javdb','javbus','avbase','airav'].includes(target))throw new Error('仅支持 JavDB / JavBus / AVBase / AirAV 登录与验证窗口');
    const mirrors=engine.snapshot().preferences?.mirrors;
    const host=target==='javdb'?(mirrors?.javdb||'javdb.com'):target==='javbus'?(mirrors?.javbus||'www.javbus.com'):target==='airav'?'airav.io':'www.avbase.net';
    const targetUrl=`https://${host}/`;
    if(authWindow&&!authWindow.isDestroyed()){
     authWindow.focus();
     void authWindow.loadURL(targetUrl);
     return snapshot();
    }
    const win=new ElectronBrowserWindow({
     width:1040,
     height:760,
     title:`${target.toUpperCase()} 站点登录与验证 — 完成后关闭此窗口即可`,
     parent:window,
     autoHideMenuBar:true,
     webPreferences:{partition:'persist:cinema-scraper-network',contextIsolation:true,nodeIntegration:false,sandbox:true},
    });
    authWindow=win;
    win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    win.webContents.on('did-navigate',(_e,navUrl)=>{if(!win.isDestroyed())win.setTitle(`${target.toUpperCase()} 站点登录与验证 — ${navUrl}`);});
    win.on('closed',()=>{if(authWindow===win)authWindow=null;});
    void win.loadURL(targetUrl);
    return snapshot();
   }
   if(req.op==='clear-site-session'){
    if(networkSessionRef){
     await networkSessionRef.clearStorageData({storages:['cookies','localstorage']});
    }
    return snapshot();
   }
   if(req.op==='network-test'){
    if(typeof req.provider!=='string'||!Object.hasOwn(TEST_URLS,req.provider))throw new Error('不支持此网络检查来源');
    const mirrors=engine.snapshot().preferences?.mirrors;
    const mirrorHost=req.provider==='javdb'?mirrors?.javdb:req.provider==='javbus'?mirrors?.javbus:undefined;
    const targetUrl=new URL(mirrorHost?`https://${mirrorHost}/`:TEST_URLS[req.provider]);
    const cookie=req.provider==='javdb'?saved.javdbCookie:req.provider==='javbus'?saved.javbusCookie:'';
    const headers:Record<string,string>=cookie?{Cookie:cookie}:{};
    let method:'HEAD'|'GET'='HEAD';
    let authConfigured=true;
    if(req.provider==='tmdb'){
     const rawToken=(process.env.CINEMA_TMDB_TOKEN||saved.tmdbToken||'').trim().replace(/^Bearer\s+/i,'').trim();
     authConfigured=Boolean(rawToken);
     if(rawToken){
      method='GET';
      if(/^[a-f0-9]{32}$/i.test(rawToken))targetUrl.searchParams.set('api_key',rawToken);
      else headers.Authorization=`Bearer ${rawToken}`;
     }
    }else if(req.provider==='dmm'){
     const apiId=(process.env.CINEMA_DMM_API_ID||saved.dmmApiId||'').trim();
     const affId=(process.env.CINEMA_DMM_AFFILIATE_ID||saved.dmmAffiliateId||'').trim();
     authConfigured=Boolean(apiId&&affId);
     if(authConfigured){
      method='GET';
      targetUrl.searchParams.set('api_id',apiId);
      targetUrl.searchParams.set('affiliate_id',affId);
      targetUrl.searchParams.set('site','FANZA');
      targetUrl.searchParams.set('service','digital');
      targetUrl.searchParams.set('floor','videoa');
      targetUrl.searchParams.set('hits','1');
      targetUrl.searchParams.set('output','json');
     }
    }
    const start=Date.now();
    const response=await requestFn(targetUrl,{method,headers,redirect:'follow',signal:new AbortController().signal},65536);
    return {networkTest:{provider:req.provider,status:response.status,elapsedMs:Date.now()-start,mode:network.mode,authConfigured}};
   }
  }
  const result=await engine.invoke(input);
  return 'records' in result?{...result,network}:result;
 });

 return ()=>{
  ipcMain.removeHandler('cinema:scraper');
  if(authWindow&&!authWindow.isDestroyed())authWindow.close();
  authWindow=null;
  if(engine)void engine.close().catch(()=>{});
 };
}
