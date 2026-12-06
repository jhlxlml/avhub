import {randomUUID} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,writeFileSync,renameSync,readdirSync,lstatSync,statfsSync} from 'node:fs';
import path from 'node:path';
import {AssetCache} from './cache.mjs';
import {parseBackup,type BackupPreview} from './backups.mjs';
import {writeNfo} from './nfo.mjs';
import {recognizeQuery,recognizeBatch,type QueryRecognition,type BatchPreview} from './query.mjs';
import {searchProvider,searchSources,hydrateCandidate,enrichCandidate,transport,type Transport} from './providers.mjs';
import {findActorPortraitJavWeb} from './jav-web.mjs';
import {findGfriendsPortrait} from './gfriends.mjs';
import {object,string,list,kind,provider,fields,revision,defaultScraperPreferences,type Json,type Store,type Task,type RecordItem,type Credentials,type Snapshot,type Candidate,type ProviderStatus,type ImageResult} from './contracts.mjs';

const owner='avhub-cinema-scraper-v1' as const;
const terminal=['complete','partial','failed','cancelled'];
type NewTask=Pick<Task,'kind'|'provider'|'query'|'mediaType'> & Partial<Pick<Task,'recordId'|'recordRevision'|'imageAssetIds'>>;
const jsonRows=(value:Json|undefined)=>Array.isArray(value)?value.filter((row):row is Record<string,Json>=>Boolean(row)&&typeof row==='object'&&!Array.isArray(row)):[];
function mergeSupplementedField(key:string,incoming:Json,previous:Json|undefined):Json{
 if(!['cast','seasons'].includes(key)||!Array.isArray(incoming)||!Array.isArray(previous))return incoming;
 const rows=previous.filter((row):row is Record<string,Json>=>Boolean(row)&&typeof row==='object'&&!Array.isArray(row));
 return incoming.map(row=>{
  if(!row||typeof row!=='object'||Array.isArray(row))return row;
  const identity=key==='cast'?'externalId':'number',id=row[identity];if(key==='cast'?typeof id!=='string'||!id:typeof id!=='number')return row;
  const old=rows.find(previous=>previous[identity]===id);if(!old)return row;
  return {...old,...row,...(key==='cast'&&!row.profileSourceURL&&Array.isArray(old.aliases)&&(!Array.isArray(row.aliases)||row.aliases.length===0)?{aliases:old.aliases}:{}),...(key==='cast'&&!row.profileSourceURL&&old.portrait&&!row.portrait?{portrait:old.portrait}:{})};
 });
}
export class ScraperEngine{
 private state:Store={owner,version:1,records:[],tasks:[]};
 private cache:AssetCache;
 private controller:AbortController|null=null;
 private running:Promise<void>|null=null;
 private closed=false;
 private storageError='';
 constructor(private directory:string,private credentials:()=>Credentials,private storage:()=>Snapshot['credentialStorage'],private request:Transport=transport){
  mkdirSync(directory,{recursive:true});if(lstatSync(directory).isSymbolicLink())throw new Error('刮削数据目录不能是链接');
  const marker=path.join(directory,'owner.json');
  if(existsSync(marker)){if(JSON.parse(readFileSync(marker,'utf8')).owner!==owner)throw new Error('数据目录不属于 Cinema OS 刮削中心');}
  else{if(readdirSync(directory).length)throw new Error('拒绝使用已有内容的非刮削目录');writeFileSync(marker,JSON.stringify({owner,version:1}),{mode:0o600});}
  const file=path.join(directory,'catalogue.json');
  if(existsSync(file)){
   const value=object(JSON.parse(readFileSync(file,'utf8')));
   if(value.owner!==owner||value.version!==1)throw new Error('独立目录格式不匹配');
   // This file is application-owned. Validate its envelope and persisted object
   // identities before recovery; network and IPC values have their own boundary.
   const records=list(value.records,500) as RecordItem[],tasks=list(value.tasks,50) as Task[];
   if(records.some(record=>!record.id?.startsWith('scrape:')||!Number.isSafeInteger(record.revision))||tasks.some(task=>typeof task.id!=='string'||!['queued','searching','downloading','needs-confirmation',...terminal,'paused'].includes(task.state)))throw new Error('独立目录损坏，已拒绝覆盖');
   this.state={owner,version:1,records,preferences:value.preferences as Store['preferences'],tasks:tasks.map(task=>['queued','searching','downloading'].includes(task.state)?{...task,state:'paused',reason:'上次运行中断，请明确继续',updatedAt:new Date().toISOString()}:task)};
  }
  this.cache=new AssetCache(directory,request);this.commit(this.state);
 }
 private commit(next:Store){
  const body=JSON.stringify(next);if(Buffer.byteLength(body)>32*1024*1024)throw new Error('独立目录达到容量限制，请清除已结束任务');
  const disk=statfsSync(this.directory);if(disk.bavail*disk.bsize<256*1024*1024+Buffer.byteLength(body))throw new Error('剩余空间不足，未保存变更');
  const file=path.join(this.directory,'catalogue.json'),temp=path.join(this.directory,`${randomUUID()}.tmp`);writeFileSync(temp,body,{mode:0o600});renameSync(temp,file);this.state=next;
 }
 private updateTask(id:string,patch:Partial<Task>,log:string){this.commit({...this.state,tasks:this.state.tasks.map(task=>task.id===id?{...task,...patch,updatedAt:new Date().toISOString(),logs:[...task.logs.slice(-19),log]}:task)});}
 snapshot():Snapshot{
  const secrets=this.credentials();
  const providers:ProviderStatus[]=[{id:'local',label:'本地 NFO / JSON',status:'local',description:'仅明确选择文件；资料存入独立目录'},{id:'tmdb',label:'TMDB',status:secrets.tmdbToken?'configured':'credentials-required',description:'官方 API；已实现协议适配，实际连通性以请求结果为准'},{id:'dmm',label:'DMM / FANZA',status:secrets.dmmApiId&&secrets.dmmAffiliateId?'configured':'credentials-required',description:'官方 Affiliate API；受账号权限及地区限制'},...(['avbase','airav','javdb','javbus','mgstage','fc2'] as const).map(id=>({id,label:id==='javdb'?'JavDB':id==='avbase'?'AVBase':id==='airav'?'AirAV（中文）':id==='mgstage'?'MGStage':id==='fc2'?'FC2':'JavBus',status:'public-page' as const,description:id==='airav'?'中文标题、中文简介与剧照补充源；支持自动按字段补全':'MDCz 页面解析适配；无需 API 凭证，可能需要登录或地区验证，实际可用性以任务结果为准'}))];
  return structuredClone({storageError:this.storageError,records:this.state.records,tasks:this.state.tasks,providers,preferences:this.state.preferences??defaultScraperPreferences,cache:this.cache.stats(),credentialStorage:this.storage(),cookieConfigured:{javdb:Boolean(secrets.javdbCookie),javbus:Boolean(secrets.javbusCookie)}});
 }
 private enqueueMany(inputs:NewTask[]){
  const retained=this.state.tasks.length+inputs.length>50?this.state.tasks.filter(task=>!terminal.includes(task.state)):this.state.tasks;
  if(retained.length+inputs.length>50)throw new Error('最多保留 50 个任务，本批未创建；请先结束或清理任务');
  const now=new Date().toISOString(),tasks=inputs.map((input):Task=>({...input,id:randomUUID(),state:'queued',progress:0,reason:'',logs:['任务已持久化，等待执行'],candidates:[],createdAt:now,updatedAt:now}));
  this.commit({...this.state,tasks:[...retained,...tasks]});this.kick();return tasks.map(task=>task.id);
 }
 private enqueue(input:NewTask){return this.enqueueMany([input])[0];}
 private controlTasks(ids:string[],action:string,retryUrl?:string){
  const selected=new Set(ids);if(!ids.length||ids.some(id=>!this.state.tasks.some(task=>task.id===id)))throw new Error('所选任务不存在');
  if(!['pause','cancel','resume','retry'].includes(action))throw new Error('不支持的任务操作');
  const eligible=this.state.tasks.filter(task=>selected.has(task.id)&&(action==='resume'?task.state==='paused':action==='retry'?['partial','failed','cancelled'].includes(task.state):!terminal.includes(task.state)));
  if(!eligible.length)throw new Error('没有符合当前操作条件的任务');
  const active=this.state.tasks.find(task=>['searching','downloading'].includes(task.state));
  const restarting=action==='resume'||action==='retry',state=restarting?'queued' as const:action==='pause'?'paused' as const:'cancelled' as const;
  this.commit({...this.state,tasks:this.state.tasks.map(task=>eligible.some(item=>item.id===task.id)?{...task,state,reason:restarting?'':action==='pause'?'用户暂停':'用户取消',progress:restarting?0:task.progress,...(action==='retry'&&task.imageResults?{imageResults:task.imageResults.map(result=>result.state==='failed'&&(!retryUrl||result.url===retryUrl)?{...result,state:'pending' as const,reason:''}:result)}:{}),updatedAt:new Date().toISOString(),logs:[...task.logs.slice(-19),restarting?'用户明确重新排队':action==='pause'?'任务已暂停，取消进行中请求':'任务已取消']}:task)});
  if(!restarting&&active&&eligible.some(task=>task.id===active.id))this.controller?.abort();
  if(restarting)this.kick();
 }
 private kick(){if(!this.closed&&!this.storageError&&!this.running&&!this.controller){this.running=this.work().catch(error=>{this.storageError=error instanceof Error?error.message:'任务存储失败，请检查空间后重新启动';}).finally(()=>{this.running=null;if(!this.closed&&!this.storageError&&this.state.tasks.some(task=>task.state==='queued'))this.kick();});}}
 private async work(){
  while(!this.closed){
   const task=this.state.tasks.find(task=>task.state==='queued');if(!task)return;
   const controller=new AbortController();this.controller=controller;
   try{
    if(task.kind==='search'){
     this.updateTask(task.id,{state:'searching',progress:10,reason:''},'正在请求真实来源');
     const {candidates,attempts}=await searchSources(task.provider,task.query,task.mediaType,this.state.preferences??defaultScraperPreferences,this.credentials(),controller.signal,this.request,(attempt,index,total)=>this.updateTask(task.id,{progress:Math.round(10+55*index/total)},attempt.provider+' · '+attempt.reason));
     if(controller.signal.aborted)continue;
     this.updateTask(task.id,{candidates,sourceAttempts:attempts,state:candidates.length?'needs-confirmation':attempts.some(item=>item.state==='failed')?'failed':'complete',progress:candidates.length?70:100,reason:candidates.length?'请核对候选身份':attempts.some(item=>item.state==='failed')?attempts.filter(item=>item.state==='failed').map(item=>item.provider+'：'+item.reason).join('；'):'来源没有返回候选'},`收到 ${candidates.length} 个候选；没有自动匹配或合并身份`);
    }else{
     const record=this.state.records.find(record=>record.id===task.recordId);if(!record||record.revision!==task.recordRevision)throw new Error('资料版本已变化，请按当前资料重新建立图片任务');
     const selected=task.imageAssetIds?new Set(task.imageAssetIds):null;
     const results:ImageResult[]=Array.from(new Set(record.assets.filter(asset=>!selected||selected.has(asset.id)).map(asset=>asset.url))).map(url=>task.imageResults?.find(result=>result.url===url)??{url,state:'pending',reason:''});
     this.updateTask(task.id,{state:'downloading',imageResults:[...results],progress:results.length?Math.round(results.filter(result=>result.state!=='pending').length/results.length*100):0,reason:''},'下载到应用拥有的缓存；单项失败继续处理其他图片');
     for(const [index,result] of results.entries()){
      if(controller.signal.aborted)break;if(result.state!=='pending')continue;
      let reason='';
      try{await this.cache.download(result.url,controller.signal);}
      catch(error){if(controller.signal.aborted)break;reason=error instanceof Error?error.message:'图片请求失败';}
      if(controller.signal.aborted)break;
      results[index]={...result,state:reason?'failed':'complete',reason};
      this.updateTask(task.id,{imageResults:[...results],progress:Math.round(results.filter(result=>result.state!=='pending').length/results.length*100)},`图片 ${index+1}/${results.length} ${reason?'失败，继续下一项':'已校验并缓存'}`);
     }
     if(!controller.signal.aborted){const failed=results.filter(result=>result.state==='failed').length,success=results.filter(result=>result.state==='complete').length;
      this.updateTask(task.id,{state:failed?success?'partial':'failed':'complete',progress:100,reason:`成功 ${success} 项，失败 ${failed} 项；当前缓存保留 ${results.filter(result=>this.cache.has(result.url)).length} 项（受容量限制）`},failed?'图片处理结束，失败项等待明确重试':'图片任务完成');}
    }
   }catch(error){if(!controller.signal.aborted)this.updateTask(task.id,{state:'failed',reason:error instanceof Error?error.message:'来源操作失败'},'任务失败，未自动重试');}
   finally{if(this.controller===controller)this.controller=null;}
  }
 }
 async invoke(value:unknown):Promise<Snapshot|{id:string}|{ids:string[]}|{dataUrl:string;provider?:string;url?:string;reason?:string}|{recognition:QueryRecognition}|{batch:BatchPreview}|{backup:BackupPreview}> {
  if(this.closed)throw new Error('刮削服务正在关闭');
  const input=object(value),op=string(input.op,40);
  if(op==='snapshot')return this.snapshot();
  if(op==='identify')return {recognition:recognizeQuery(string(input.query,300),kind(input.mediaType))};
  if(op==='preview-batch'||op==='batch-search'){
   const source=input.provider==='auto'?'auto':provider(input.provider),mediaType=kind(input.mediaType),queries=list(input.queries,100).map(value=>string(value,3000));
   const rows=recognizeBatch(queries,mediaType,source),ready=rows.filter(row=>row.status==='ready');
   if(op==='preview-batch')return {batch:{rows,readyCount:ready.length,duplicateCount:rows.filter(row=>row.status==='duplicate').length,blockedCount:rows.filter(row=>row.status==='blocked').length,availableSlots:50-this.state.tasks.filter(task=>!terminal.includes(task.state)).length}};
   if(this.storageError)throw new Error(this.storageError);
   if(input.confirmed!==true)throw new Error('请先核对批次预览并明确确认');
   if(!ready.length)throw new Error('本批没有有效的检索请求');
   return {ids:this.enqueueMany(ready.map(row=>({kind:'search',provider:source,mediaType,query:row.recognition.query})))};
  }
  if(this.storageError)throw new Error(this.storageError);
  if(op==='source-preferences'){
   const javPriority=list(input.javPriority,6).map(provider);if(!javPriority.length||new Set(javPriority).size!==javPriority.length||javPriority.some(id=>!['dmm','javdb','javbus','avbase','mgstage','airav'].includes(id))||!['first','all'].includes(String(input.mode)))throw new Error('来源排序或策略无效');
   const currentAps=this.state.preferences?.actorPortraitSource??'auto';
   const aps=input.actorPortraitSource===undefined?currentAps:(['auto','gfriends','avbase','javbus','tmdb'].includes(String(input.actorPortraitSource))?String(input.actorPortraitSource) as 'auto'|'gfriends'|'avbase'|'javbus'|'tmdb':(()=>{throw new Error('演员头像默认来源无效');})());
   let mirrors=this.state.preferences?.mirrors??{};
   if(input.mirrors!==undefined){
    const rawMirrors=object(input.mirrors);
    const parseHost=(v:unknown)=>{
     if(v===undefined||v===null||v==='')return undefined;
     const clean=string(v,128).replace(/^https?:\/\//i,'').replace(/\/+$/,'').toLowerCase();
     if(!clean)return undefined;
     if(!/^[a-z0-9][a-z0-9.-]{1,120}\.[a-z]{2,}$/.test(clean))throw new Error('镜像域名格式无效，请仅填写域名（如 javdb.com）');
     return clean;
    };
    const javdbHost=parseHost(rawMirrors.javdb),javbusHost=parseHost(rawMirrors.javbus);
    mirrors={...(javdbHost?{javdb:javdbHost}:{}),...(javbusHost?{javbus:javbusHost}:{})};
   }
   this.commit({...this.state,preferences:{javPriority,mode:input.mode as 'first'|'all',actorPortraitSource:aps,mirrors}});return this.snapshot();
  }
  if(op==='actor-portrait-source'){
   const raw=String(input.source??'auto');
   if(!['auto','gfriends','avbase','javbus','tmdb'].includes(raw))throw new Error('演员头像默认来源无效');
   const prev=this.state.preferences??defaultScraperPreferences;
   this.commit({...this.state,preferences:{...prev,actorPortraitSource:raw as 'auto'|'gfriends'|'avbase'|'javbus'|'tmdb'}});
   return this.snapshot();
  }
  if(op==='fetch-actor-portrait'){
   const name=string(input.name,120);
   if(!name)throw new Error('演员姓名不能为空');
   const aliases=Array.isArray(input.aliases)?input.aliases.filter((x):x is string=>typeof x==='string'&&x.trim().length>0).slice(0,10):[];
   const category=input.category==='general'?'general':'jav';
   const requestedSource=typeof input.source==='string'&&['auto','gfriends','avbase','javbus','tmdb'].includes(input.source)?input.source as 'auto'|'gfriends'|'avbase'|'javbus'|'tmdb':(this.state.preferences?.actorPortraitSource??'auto');
   const names=[name,...aliases].map(s=>s.trim()).filter(Boolean);
   const nameSet=new Set(names.map(s=>s.toLowerCase()));
   const findInRecords=(preferredProvider?:string)=>{
    for(const rec of this.state.records){
     if(preferredProvider&&!rec.sources.some(s=>s.provider===preferredProvider))continue;
     const cast=Array.isArray(rec.fields.cast)?rec.fields.cast:[];
     for(const item of cast){
      if(!item||typeof item!=='object'||Array.isArray(item))continue;
      const c=item as Record<string,unknown>;
      const nm=typeof c.name==='string'?c.name.trim().toLowerCase():'',pUrl=typeof c.portrait==='string'?c.portrait.trim():'';
      if(!nm||!pUrl||!nameSet.has(nm))continue;
      const asset=rec.assets.find(a=>a.role==='actor'&&a.url===pUrl);
      if(asset)return {url:asset.url,provider:rec.sources[0]?.provider??'local'};
     }
    }
    return null;
   };
   const cachedHit=findInRecords(requestedSource==='auto'?undefined:requestedSource)??(requestedSource==='auto'?null:findInRecords());
   if(cachedHit){
    try{
     if(!this.cache.has(cachedHit.url))await this.cache.download(cachedHit.url,new AbortController().signal);
     return {dataUrl:this.cache.read(cachedHit.url),provider:cachedHit.provider,url:cachedHit.url};
    }catch{}
   }
   const order:('gfriends'|'avbase'|'javbus'|'tmdb')[]=requestedSource==='auto'?(category==='general'?['tmdb','gfriends','avbase','javbus']:['gfriends','avbase','javbus','tmdb']):[requestedSource];
   const attempts:string[]=[];
   const controller=new AbortController();
   for(const src of order){
    let srcError='';
    let srcConnected=false;
    if(src==='gfriends'){
     try{
      const portraitUrl=await findGfriendsPortrait(names,this.directory,controller.signal,this.request);
      srcConnected=true;
      if(portraitUrl){
       if(!this.cache.has(portraitUrl))await this.cache.download(portraitUrl,controller.signal);
       return {dataUrl:this.cache.read(portraitUrl),provider:'gfriends',url:portraitUrl};
      }
     }catch(err){
      srcError=err instanceof Error?err.message:'请求失败';
     }
     attempts.push(`GFRIENDS: ${srcError||(srcConnected?'已连接，未找到匹配头像':'未找到匹配头像')}`);
     continue;
    }
    for(const qName of names.slice(0,2)){
     try{
      let portraitUrl='';
      if(src==='tmdb'){
       const token=this.credentials().tmdbToken.trim();
       if(!token){srcError='未配置凭证';break;}
       const url=new URL('https://api.themoviedb.org/3/search/person');
       url.searchParams.set('query',qName);
       url.searchParams.set('language','zh-CN');
       const cleanTok=token.replace(/^Bearer\s+/i,'').trim();
       const headers:Record<string,string>={Accept:'application/json'};
       if(/^[a-f0-9]{32}$/i.test(cleanTok))url.searchParams.set('api_key',cleanTok);
       else headers.Authorization=`Bearer ${cleanTok}`;
       const res=await this.request(url,{method:'GET',headers,signal:controller.signal},2*1024*1024);
       srcConnected=true;
       if(res.status>=200&&res.status<300){
        const parsed=JSON.parse(Buffer.from(res.bytes).toString('utf8')) as {results?:{profile_path?:unknown}[]};
        const hit=Array.isArray(parsed.results)?parsed.results.find(r=>typeof r?.profile_path==='string'&&/^\/[A-Za-z0-9_./-]+\.(jpg|png|webp)$/.test(r.profile_path)):null;
        if(hit&&typeof hit.profile_path==='string')portraitUrl=`https://image.tmdb.org/t/p/w500${hit.profile_path}`;
       }else{
        srcError=`HTTP ${res.status}`;
       }
      }else{
       const javOpts=src==='javbus'?{origin:this.state.preferences?.mirrors?.javbus,cookie:this.credentials().javbusCookie}:undefined;
       portraitUrl=await findActorPortraitJavWeb(src,qName,controller.signal,this.request,javOpts);
       srcConnected=true;
      }
      if(portraitUrl){
       if(!this.cache.has(portraitUrl))await this.cache.download(portraitUrl,controller.signal);
       return {dataUrl:this.cache.read(portraitUrl),provider:src,url:portraitUrl};
      }
     }catch(err){
      srcError=err instanceof Error?err.message:'请求失败';
     }
    }
    attempts.push(`${src.toUpperCase()}: ${srcError||(srcConnected?'已连接，未找到匹配头像':'未找到匹配头像')}`);
   }
   return {dataUrl:'',provider:'',reason:attempts.join('；')||'未找到匹配头像'};
  }
  if(op==='search'){

   const source=input.provider==='auto'?'auto':provider(input.provider),mediaType=kind(input.mediaType),query=string(input.query,300);if(!query)throw new Error('请输入番号、片名或来源 ID');
   return {id:this.enqueue({kind:'search',provider:source,mediaType,query})};
  }
  if(op==='import'){
   const selected=list(input.items,100);if(!selected.length)throw new Error('请选择元数据文件');if(this.state.records.length+selected.length>500)throw new Error('独立目录最多收录 500 项');
   const now=new Date().toISOString(),records=selected.map(value=>{
    const row=object(value),mediaType=kind(row.mediaType),data=fields(row.fields);if(typeof data.title!=='string'||!data.title.trim())throw new Error('导入资料需要标题');
    const record:RecordItem={id:`scrape:${randomUUID()}`,mediaType,identity:`local:${randomUUID()}`,revision:1,fields:data,manualEdits:{},fieldSources:Object.fromEntries(Object.keys(data).map(key=>[key,'local'])),sources:[{provider:'local',externalId:string(row.name,300),at:now,fields:data,raw:fields(row.raw??data)}],assets:[],updatedAt:now};return record;
   });
   this.commit({...this.state,records:[...this.state.records,...records]});return this.snapshot();
  }
  if(op==='review-record'){
   const record=this.state.records.find(record=>record.id===string(input.id,100));if(!record||record.revision!==revision(input.revision))throw new Error('资料已变化，请刷新后重新审阅');
   const retained=this.state.tasks.length>=50?this.state.tasks.filter(task=>!terminal.includes(task.state)):this.state.tasks;if(retained.length>=50)throw new Error('任务已满，请先结束或清理任务');
   const candidate:Candidate={id:randomUUID(),provider:'local',externalId:record.id,mediaType:record.mediaType,identity:record.identity,fields:structuredClone(record.fields),fieldOrigins:{...record.fieldSources},raw:{kind:'local-record-review',recordId:record.id,revision:record.revision},assets:structuredClone(record.assets),hydrated:true};
   const now=new Date().toISOString(),task:Task={id:randomUUID(),kind:'search',provider:'local',query:String(record.fields.title),mediaType:record.mediaType,state:'needs-confirmation',progress:70,reason:'正在审阅当前独立资料，没有请求原始来源',logs:['从独立记录建立本地审阅；外部补充需另行明确请求'],candidates:[candidate],createdAt:now,updatedAt:now};
   this.commit({...this.state,tasks:[...retained,task]});return {id:task.id};
  }
  if(op==='task'){
   this.controlTasks([string(input.id,80)],string(input.action,30));return this.snapshot();
  }
  if(op==='retry-image'){
   const task=this.state.tasks.find(task=>task.id===string(input.taskId,80)),record=this.state.records.find(record=>record.id===task?.recordId),asset=record?.assets.find(asset=>asset.id===string(input.assetId,100));
   if(!task||task.kind!=='images'||!['partial','failed'].includes(task.state)||!record||record.revision!==task.recordRevision||!asset||!task.imageResults?.some(result=>result.url===asset.url&&result.state==='failed'))throw new Error('图片失败项已变化，请按当前资料重新建立任务');
   this.controlTasks([task.id],'retry',asset.url);return this.snapshot();
  }
  if(op==='control-many'){this.controlTasks(list(input.ids,50).map(value=>string(value,80)),string(input.action,30));return this.snapshot();}
  if(op==='candidate-image'){
   const taskId=string(input.taskId,80),task=this.state.tasks.find(task=>task.id===taskId),candidate=task?.candidates.find(candidate=>candidate.id===string(input.candidateId,80)),asset=candidate?.assets.find(asset=>asset.id===string(input.assetId,80));
   if(!task||task.state!=='needs-confirmation'||!asset)throw new Error('候选图片不存在或任务已失效');if(this.controller)throw new Error('请先等待或暂停正在执行的来源任务');
   const controller=new AbortController();this.controller=controller;this.updateTask(taskId,{state:'downloading',reason:'正在缓存所选候选图片'},'明确请求封面预览，尚未收录作品');
   try{await this.cache.download(asset.url,controller.signal);controller.signal.throwIfAborted();const dataUrl=this.cache.read(asset.url);this.updateTask(taskId,{state:'needs-confirmation',reason:'封面预览已缓存，仍需核对候选身份'},'预览只使用原图字节，未应用资料');return {dataUrl};}
   catch(error){if(!controller.signal.aborted)this.updateTask(taskId,{state:'needs-confirmation',reason:'图片预览失败，原候选已保留'},'图片预览请求失败');throw error;}
   finally{if(this.controller===controller)this.controller=null;this.kick();}
  }
  if(op==='hydrate'||op==='enrich'){
   const taskId=string(input.taskId,80),candidateId=string(input.candidateId,80),task=this.state.tasks.find(task=>task.id===taskId),candidate=task?.candidates.find(candidate=>candidate.id===candidateId);
   if(!task||task.state!=='needs-confirmation'||!candidate)throw new Error('候选已过期，请重新搜索');
   // Hydration is also cancellable through the task control. It never applies data.
   if(this.controller)throw new Error('请先等待或暂停当前来源任务');
   const controller=new AbortController();this.controller=controller;this.updateTask(task.id,{state:'searching',reason:op==='enrich'?'正在补充候选资料':'正在加载候选详情'},op==='enrich'?'明确请求补充资料，完成后仍需审阅':'请求完整资料与图片清单');
   try{const complete=op==='enrich'?await enrichCandidate(candidate,input,this.credentials(),controller.signal,this.request):await hydrateCandidate(candidate,this.credentials(),controller.signal,this.request,this.state.preferences);if(!controller.signal.aborted)this.updateTask(task.id,{state:'needs-confirmation',candidates:task.candidates.map(item=>item.id===candidate.id?complete:item),reason:'请核对候选身份'},'详情已加载，尚未应用');}
   catch(error){if(!controller.signal.aborted)this.updateTask(task.id,{state:op==='enrich'?'needs-confirmation':'failed',reason:(op==='enrich'?'补充失败：':'')+(error instanceof Error?error.message:'详情加载失败')},'来源请求失败，未应用新字段');}
   finally{if(this.controller===controller)this.controller=null;this.kick();}return this.snapshot();
  }
  if(op==='apply'){
   if(input.confirmed!==true)throw new Error('需要明确核对并确认作品身份');
   const taskId=string(input.taskId,80),candidateId=string(input.candidateId,80),task=this.state.tasks.find(task=>task.id===taskId),candidate=task?.candidates.find(candidate=>candidate.id===candidateId);
   if(!task||task.state!=='needs-confirmation'||!candidate?.hydrated)throw new Error('候选尚未加载完整资料或已经失效');
   if(candidate.numberCheck?.status==='different'&&input.numberDifferenceConfirmed!==true)throw new Error('候选番号与查询或列表存在差异，请另行复核并明确确认差异');
   const selected=list(input.keys,100).map(key=>string(key,100));if(!selected.length||selected.some(key=>!(key in candidate.fields)))throw new Error('请选择有效字段');
   const recordId=input.recordId?string(input.recordId,100):'',existing=recordId?this.state.records.find(record=>record.id===recordId):undefined;
   if(recordId&&(!existing||existing.revision!==revision(input.revision)))throw new Error('资料已变化，请刷新后重新审阅');
   if(existing&&existing.mediaType!==candidate.mediaType)throw new Error('候选类型与目标资料不一致');
   if(!existing&&this.state.records.length>=500)throw new Error('独立目录已满');
   const now=new Date().toISOString(),changes=Object.fromEntries(selected.filter(key=>!existing||!(key in existing.manualEdits)).map(key=>[key,existing&&candidate.provider==='tmdb'&&existing.identity===candidate.identity&&existing.fieldSources[key]==='tmdb'?mergeSupplementedField(key,candidate.fields[key],existing.fields[key]):candidate.fields[key]]));
   const mergedFields={...existing?.fields,...changes},manualAssets=existing?.manualAssets??[],proposedAssets=input.includeImages===true?candidate.assets:existing?.assets??[];
   const linkedImages=new Set([...jsonRows(mergedFields.cast).flatMap(actor=>typeof actor.portrait==='string'?[actor.portrait]:[]),...jsonRows(mergedFields.seasons).flatMap(season=>jsonRows(season.episodes).flatMap(episode=>typeof episode.still==='string'?[episode.still]:[]))]);
   const linkedAssets=existing?.assets.filter(asset=>linkedImages.has(asset.url)&&!proposedAssets.some(item=>item.url===asset.url&&item.role===asset.role))??[];
   const assets=[...[...proposedAssets,...linkedAssets].filter(asset=>!manualAssets.some(manual=>manual.id===asset.id)&&(asset.role==='gallery'||!manualAssets.some(manual=>manual.role===asset.role))),...manualAssets];
   const record:RecordItem={id:existing?.id??`scrape:${randomUUID()}`,mediaType:candidate.mediaType,identity:existing?.identity??candidate.identity,revision:(existing?.revision??0)+1,fields:mergedFields,manualEdits:existing?.manualEdits??{},fieldSources:{...existing?.fieldSources,...Object.fromEntries(Object.keys(changes).map(key=>[key,candidate.fieldOrigins?.[key]??candidate.provider]))},sources:[...(existing?.sources??[]),{provider:candidate.provider,externalId:candidate.externalId,at:now,fields:candidate.fields,raw:candidate.raw,...(candidate.fieldOrigins?{fieldOrigins:candidate.fieldOrigins}:{}),...(candidate.numberCheck?{numberCheck:candidate.numberCheck,numberDifferenceConfirmed:candidate.numberCheck.status==='different'}:{})}],assets,...(existing?.manualAssets?{manualAssets:existing.manualAssets}:{}),updatedAt:now};
   const completed={...task,state:'complete' as const,progress:100,reason:'已确认收录到独立目录',logs:[...task.logs.slice(-19),'人工确认后持久化；正式媒体库未改变']};
   this.commit({...this.state,records:existing?this.state.records.map(item=>item.id===record.id?record:item):[...this.state.records,record],tasks:this.state.tasks.map(item=>item.id===taskId?completed:item)});return this.snapshot();
  }
  if(op==='edit'){
   const id=string(input.id,100),expected=revision(input.revision),patch=fields(input.fields),record=this.state.records.find(record=>record.id===id);
   if(!record||record.revision!==expected)throw new Error('资料已变化，请刷新后重试');
   if('title' in patch&&(typeof patch.title!=='string'||!patch.title.trim()))throw new Error('标题不能为空');
   const next={...record,revision:record.revision+1,fields:{...record.fields,...patch},manualEdits:{...record.manualEdits,...patch},fieldSources:{...record.fieldSources,...Object.fromEntries(Object.keys(patch).map(key=>[key,'manual']))},updatedAt:new Date().toISOString()};
   this.commit({...this.state,records:this.state.records.map(record=>record.id===id?next:record)});return this.snapshot();
  }
  if(op==='export'){
   const id=string(input.id,100),expected=revision(input.revision),record=this.state.records.find(record=>record.id===id);if(!record||record.revision!==expected)throw new Error('资料已变化');
   const format=string(input.format,10);if(!['nfo','json'].includes(format))throw new Error('不支持的导出格式');
   return this.writeExport(format==='nfo'?writeNfo(record):JSON.stringify(record,null,2),format,record.revision);
  }
  if(op==='backup-export')return this.writeExport(JSON.stringify({owner:'avhub-cinema-scraper-backup-v1',version:1,at:new Date().toISOString(),records:this.state.records,preferences:this.state.preferences??defaultScraperPreferences}),'json',1);
  if(op==='backup-preview'||op==='backup-restore'){
   const backup=parseBackup(input.body),conflicts=backup.records.filter(record=>this.state.records.some(existing=>existing.id===record.id)).map(record=>record.id);
   if(op==='backup-preview')return {backup:{records:backup.records.map(record=>({id:record.id,title:String(record.fields.title),mediaType:record.mediaType,sources:record.sources.length,manualFields:Object.keys(record.manualEdits).length})),conflicts,hasPreferences:Boolean(backup.preferences)}};
   if(input.confirmed!==true)throw new Error('恢复前需要明确确认');if(conflicts.length)throw new Error('备份含已存在的资料 ID，未覆盖或合并');if(this.state.records.length+backup.records.length>500)throw new Error('恢复后超过 500 份资料限制');
   this.commit({...this.state,records:[...this.state.records,...backup.records],preferences:backup.preferences??this.state.preferences});return this.snapshot();
  }
  if(op==='delete-record'){

   const id=string(input.id,100),expected=revision(input.revision),record=this.state.records.find(record=>record.id===id);if(!record||record.revision!==expected)throw new Error('资料已变化，请刷新后重试');
   if(input.confirmed!==true)throw new Error('需要确认仅删除独立资料');
   if(this.state.tasks.some(task=>task.kind==='images'&&task.recordId===id&&['queued','downloading'].includes(task.state)))throw new Error('请先暂停或取消此资料的图片任务');
   this.commit({...this.state,records:this.state.records.filter(record=>record.id!==id),tasks:this.state.tasks.map(task=>task.kind==='images'&&task.recordId===id&&task.state==='paused'?{...task,state:'cancelled',reason:'独立资料已由用户删除'}:task)});return this.snapshot();
  }
  if(op==='local-image'){
   const id=string(input.id,100),record=this.state.records.find(record=>record.id===id);if(!record||record.revision!==revision(input.revision))throw new Error('资料已变化，请刷新');
   if(this.state.tasks.some(task=>task.kind==='images'&&task.recordId===id&&['queued','downloading'].includes(task.state)))throw new Error('请先暂停此资料的图片任务');
   const role=string(input.role,20);if(!['poster','cover','backdrop','gallery'].includes(role))throw new Error('本地图片角色无效');
   const body=string(input.base64,16*1024*1024);if(!/^[A-Za-z0-9+/]*={0,2}$/.test(body)||body.length%4!==0)throw new Error('图片编码无效');const bytes=Buffer.from(body,'base64');if(bytes.toString('base64')!==body)throw new Error('图片编码不完整');
   const url=this.cache.importImage(bytes),asset={id:randomUUID(),role:role as RecordItem['assets'][number]['role'],url},manualAssets=[...(record.manualAssets??[]).filter(item=>item.role!==role||(role==='gallery'&&item.url!==url)),asset],now=new Date().toISOString();
   const next={...record,revision:record.revision+1,manualAssets,assets:[...record.assets.filter(item=>role==='gallery'?item.url!==url:item.role!==role),asset],sources:[...record.sources,{provider:'local' as const,externalId:string(input.name,300),at:now,fields:{},raw:{kind:'local-artwork',role,url}}],updatedAt:now};
   this.commit({...this.state,records:this.state.records.map(item=>item.id===id?next:item)});return this.snapshot();
  }
  if(op==='images'){

   const id=string(input.id,100),expected=revision(input.revision),record=this.state.records.find(record=>record.id===id);if(!record||record.revision!==expected)throw new Error('资料已变化');
   const imageAssetIds=input.assetIds===undefined?undefined:list(input.assetIds,10000).map(value=>string(value,100)),available=new Set(record.assets.map(asset=>asset.id));
   if(imageAssetIds&&(!imageAssetIds.length||new Set(imageAssetIds).size!==imageAssetIds.length||imageAssetIds.some(id=>!available.has(id))))throw new Error('请选择当前资料中的有效图片，不允许空选择、重复或外部图片 ID');
   return {id:this.enqueue({kind:'images',provider:record.sources.at(-1)!.provider,mediaType:record.mediaType,query:'',recordId:id,recordRevision:expected,...(imageAssetIds?{imageAssetIds}:{})})};
  }
  if(op==='image'){
   const record=this.state.records.find(record=>record.id===string(input.id,100)),asset=record?.assets.find(asset=>asset.id===string(input.assetId,100));if(!asset)throw new Error('图片记录不存在');
   if(input.optional===true&&!this.cache.has(asset.url))return {dataUrl:''};
   return {dataUrl:this.cache.read(asset.url)};
  }
  if(op==='cache-asset'){
   const record=this.state.records.find(record=>record.id===string(input.id,100)),asset=record?.assets.find(asset=>asset.id===string(input.assetId,100));if(!asset)throw new Error('图片记录不存在');
   if(!this.cache.has(asset.url))await this.cache.download(asset.url,new AbortController().signal);
   return {dataUrl:this.cache.read(asset.url)};
  }
  if(op==='clear-history'){this.commit({...this.state,tasks:this.state.tasks.filter(task=>!terminal.includes(task.state))});return this.snapshot();}
  if(op==='clear-cache'){if(this.state.tasks.some(task=>task.kind==='images'&&['queued','downloading'].includes(task.state)))throw new Error('请先暂停或取消图片任务，再清理缓存');this.cache.clear();return this.snapshot();}
  throw new Error('未授权的刮削操作');
 }
 private writeExport(body:string,format:string,expected:number){
  if(Buffer.byteLength(body)>32*1024*1024)throw new Error('导出内容超过 32 MiB');
   const directory=path.join(this.directory,'exports');mkdirSync(directory,{recursive:true});if(lstatSync(directory).isSymbolicLink())throw new Error('导出目录归属异常');
   const exportId=`${randomUUID()}-r${expected}.${format}`,file=path.join(directory,exportId);
   const disk=statfsSync(this.directory);if(disk.bavail*disk.bsize<256*1024*1024+Buffer.byteLength(body))throw new Error('剩余空间不足，未导出');
   const temp=path.join(directory,`${randomUUID()}.tmp`);writeFileSync(temp,body,{mode:0o600,flag:'wx'});renameSync(temp,file);return {id:exportId};
 }
 exportPath(id:string){if(!/^[a-f0-9-]{36}-r\d+\.(nfo|json)$/.test(id))throw new Error('导出记录无效');const directory=path.join(this.directory,'exports'),file=path.join(directory,id);if(!existsSync(file)||lstatSync(directory).isSymbolicLink()||lstatSync(file).isSymbolicLink())throw new Error('导出记录不存在或归属异常');return file;}
 async close(){this.closed=true;this.controller?.abort();this.commit({...this.state,tasks:this.state.tasks.map(task=>['queued','searching','downloading'].includes(task.state)?{...task,state:'paused',reason:'应用关闭，等待明确继续'}:task)});await this.running;}
}
