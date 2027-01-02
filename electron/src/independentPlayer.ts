import {mkdir,mkdtemp,readFile,writeFile,lstat,realpath,rm,rename,stat,unlink} from 'node:fs/promises';
import {spawn,type ChildProcess} from 'node:child_process';
import path from 'node:path';
import {randomBytes} from 'node:crypto';
import type {BrowserWindow} from 'electron';
import {MpvClient} from './mpvClient';
import {independentInput} from './independentInput';
import {independentControllerForTheme} from './independentController';
import {nativeAppearance,nativeThemeColors,nativeColorsJson,type NativeColors} from './nativeTheme';
import {captureNativeFrame} from './nativeCapture';
import {nativeTrackChoice,rememberedTrack,type MediaPlaybackState} from './nativeTrackMemory';
import {defaultSubtitleAppearance,subtitleOptions,subtitleStyle} from './nativeSubtitle';
import {startupFailure} from './nativeFailure';
import {prepareNativeShaderCache} from './nativeShaderCache';
type Deps={data:()=>string;runtime:()=>string;origin:()=>string;token:()=>string;log:(text:string)=>void;api:(route:string,method?:string,body?:unknown)=>Promise<any>;send:(channel:string,value?:unknown)=>void;main?:()=>BrowserWindow|null};
type Session={client:MpvClient;mediaId:number;title:string;sourcePath?:string;owner:string;shaderCache?:string;directory?:string;thumbCache?:Map<number,{path:string;w:number;h:number}>;thumbWanted?:number;thumbBusy?:boolean;thumbChild?:ChildProcess;closing:boolean;stopped:boolean;cleanupError:string;failed:boolean;failure?:unknown;ended:boolean;ready:boolean;timer:ReturnType<typeof setInterval>;publishTimer?:ReturnType<typeof setTimeout>;persist:Promise<unknown>;pending?:Promise<unknown>;capture?:Promise<unknown>;memory:MediaPlaybackState;externalSubtitles:string[];memoryRetired:boolean;lastMemory:string;lastAudio:string;saveError:string;revision:number;started:number;theme?:NativeColors;themeSent?:string;themePending?:Promise<void>;pip?:boolean;savedOntop?:boolean;pipUnbind?:()=>void};
type Activity={owner:string;media_id:number;present:boolean;playing:boolean;preparing:boolean};
/** A true MPV-owned window: no Electron video host or controls renderer. */
export class IndependentPlayer{
  private active:Session|null=null;private closing:Promise<void>|null=null;private cancelled=false;
  private pipPrefs:{size:'sm'|'md'|'lg';corner:'br'|'bl'|'tr'|'tl'}={size:'md',corner:'br'};
  private pipPrefsLoaded=false;
  private activityWrites=new WeakMap<Session,Promise<unknown>>();
  private activityWanted=new WeakMap<Session,Activity>();
  private activityState=new WeakMap<Session,string>();
  constructor(private deps:Deps){}
  get hasSession(){return this.active!==null;}
  canSwitch(){return Boolean(this.active&&this.active.ready&&!this.active.closing&&!this.active.stopped&&!this.active.failed&&!['closed','error'].includes(this.active.client.snapshot.phase));}
  async switchMedia(mediaId:number,start:number,paused=false,preloadedPrefs?:any,notice?:string,upNext?:string){
    const s=this.active;
    if(!s||!this.canSwitch()){
      if(s)await this.close().catch(()=>{});
      return this.open(mediaId,start,paused,preloadedPrefs,notice);
    }
    if(s.mediaId===mediaId&&!s.closing&&!s.stopped&&s.client.snapshot.phase!=='closed'&&s.client.snapshot.phase!=='error'){
      s.client.seek(start,Date.now());
      void Promise.all([
        s.client.command(['set_property','window-minimized',false]).catch(()=>{}),
        s.client.command(['set_property','pause',paused]).catch(()=>{}),
      ]);
      return {session:s.client.session,presentation:'independent'};
    }
    const oldOwner=s.owner,newOwner=randomBytes(16).toString('hex');
    let acquired=false;
    try{
      const [,memory]=await Promise.all([
        this.save(s,false).catch(()=>{}),
        this.deps.api(`/api/media/${mediaId}/playback-state`),
      ]);
      if(this.active!==s||s.closing||s.stopped||['closed','error'].includes(s.client.snapshot.phase))throw new Error('独立播放会话已关闭');
      await s.client.command(['stop']).catch(()=>{});
      await this.deps.api(`/api/native-read/${oldOwner}`,'DELETE');
      const source=await this.deps.api(`/api/media/${mediaId}/native-read`,'POST',{owner:newOwner});
      acquired=true;
      if(this.active!==s||s.closing||s.stopped||['closed','error'].includes(s.client.snapshot.phase))throw new Error('独立播放会话已关闭');
      const externalSubtitles=(memory.external_subtitles??[]).map((v:any)=>String(v.path));
      s.mediaId=mediaId;s.title=String(source.title);s.sourcePath=String(source.path);s.owner=newOwner;s.memory=memory;s.externalSubtitles=externalSubtitles;
      s.thumbWanted=undefined;if(s.thumbChild){try{s.thumbChild.kill();}catch{}s.thumbChild=undefined;}s.thumbCache?.clear();
      if(s.directory)void rm(path.join(s.directory,'thumbs'),{recursive:true,force:true}).catch(()=>{});
      s.ended=false;s.memoryRetired=false;s.lastMemory='';s.started=performance.now();
      s.client.snapshot.phase='starting';
      void this.activity(s,true).catch(()=>this.deps.log('native-independent-priority-not-saved'));
      await s.client.command(['set_property','start',String(start)]);
      await s.client.command(['loadfile',String(source.path),'replace']);
      void Promise.all([
        s.client.command(['script-message-to','avhub_ui','title',s.title]).catch(()=>{}),
        s.client.command(['script-message-to','avhub_ui','up-next',upNext??'']).catch(()=>{}),
        this.toast(s,notice?`▶ ${s.title} · ${notice}`:`▶ ${s.title}`,notice?3.4:2.6),
        s.client.command(['set_property','ab-loop-a','no']).catch(()=>{}),
        s.client.command(['set_property','ab-loop-b','no']).catch(()=>{}),
        s.client.command(['set_property','video-rotate',[90,180,270].includes(Number(memory.rotate))?Number(memory.rotate):0]).catch(()=>{}),
        s.client.command(['set_property','video-zoom',0]).catch(()=>{}),
        s.client.command(['set_property','video-pan-x',0]).catch(()=>{}),
        s.client.command(['set_property','video-pan-y',0]).catch(()=>{}),
        s.client.command(['set_property','brightness',0]).catch(()=>{}),
        s.client.command(['set_property','contrast',0]).catch(()=>{}),
        s.client.command(['set_property','saturation',0]).catch(()=>{}),
        s.client.command(['set_property','sub-delay',0]).catch(()=>{}),
        s.client.command(['set_property','window-minimized',false]).catch(()=>{}),
        s.client.command(['set_property','pause',paused]).catch(()=>{}),
        this.syncBookmarks(s),
      ]);
      if(memory.audio!==null||memory.subtitle!==null||memory.delay!==0||externalSubtitles.length>0){
        void (async()=>{
          try{
            let tracks:any[]=[];
            for(let attempt=0;attempt<10;attempt++){
              await new Promise(resolve=>setTimeout(resolve,150));
              if(this.active!==s||s.mediaId!==mediaId||s.closing)return;
              const got=await s.client.command(['get_property','track-list']).catch(()=>[]);
              if(Array.isArray(got)&&got.length>0){tracks=got;break;}
            }
            if(this.active!==s||s.mediaId!==mediaId||s.closing)return;
            await this.restoreTracksAndSubtitles(s.client,tracks,memory,externalSubtitles);
          }catch{}
        })();
      }
      this.publish(s);this.deps.log('native-player-switch engine=mpv presentation=independent source=original');
      return {session:s.client.session,presentation:'independent'};
    }catch{
      if(acquired&&s.owner!==newOwner)void this.deps.api(`/api/native-read/${newOwner}`,'DELETE').catch(()=>{});
      await this.close(true).catch(()=>{});
      return this.open(mediaId,start,paused,preloadedPrefs,notice);
    }
  }
  async prepareOpen(){
    const s=this.active;if(!s)return;
    if(s.stopped&&s.ready)throw new Error('播放窗口已关闭，请先重试保存或处理会话清理');
    if(!s.failed)throw new Error('请先关闭当前独立播放器');
    try{await this.close(!s.ready);}catch(cleanup){throw startupFailure(s.failure??new Error(s.client.snapshot.error||'原生会话清理未完成'),cleanup);}
  }
  private view(s:Session){return {...s.client.snapshot,session:s.client.session,mediaId:s.mediaId,sourceIdentity:s.memory.source,title:s.title,presentation:'independent',embedded:false,pip:Boolean(s.pip),revision:s.revision,saveError:s.saveError,stopped:s.stopped||s.client.snapshot.phase==='closed',recovery:s.stopped?(s.saveError?'save':'cleanup'):null,cleanupError:s.cleanupError};}
  private event(s:Session,kind:string,detail?:string){this.deps.send('avhub:native-event',{session:s.client.session,kind,detail});}
  private publish(s:Session){
    if(this.active!==s||s.closing)return;s.revision++;
    const activity=JSON.stringify(this.activityBody(s,true));
    if(this.activityState.get(s)!==activity){this.activityState.set(s,activity);void this.activity(s,true).catch(()=>this.deps.log('native-independent-priority-not-saved'));}
    if(s.client.snapshot.phase==='error'&&!s.failed){s.failed=true;this.deps.log('native-independent-failure '+JSON.stringify({transport:s.client.transport,failureCode:s.client.snapshot.failureCode??null}));this.event(s,'error',s.client.snapshot.error||'独立播放失败，未自动转码');}
    if(s.client.snapshot.phase==='ready')s.ended=false;
    if(s.ready&&s.client.snapshot.phase==='ended'&&s.client.endReason==='natural'&&!s.ended){s.ended=true;this.event(s,'ended');}
    if(!s.publishTimer)s.publishTimer=setTimeout(()=>{s.publishTimer=undefined;if(this.active===s&&!s.closing)this.deps.send('avhub:native-state',this.view(s));},200);
  }
  async open(mediaId:number,start:number,paused=false,preloadedPrefs?:any,notice?:string,upNext?:string){
    if(this.active)throw new Error('请先关闭当前独立播放器');this.cancelled=false;
    const owner=randomBytes(16).toString('hex');let s:Session|undefined;
    try{
      const prepareSessionDir=async()=>{
        const parent=path.join(this.deps.data(),'native-inputs');await mkdir(parent,{recursive:true});
        const [parentStat,parentReal,dataReal]=await Promise.all([lstat(parent),realpath(parent),realpath(this.deps.data())]);
        if(parentStat.isSymbolicLink()||parentReal!==path.join(dataReal,'native-inputs'))throw new Error('独立播放器配置目录含外部链接');
        return mkdtemp(path.join(parent,'session-'));
      };
      const [source,prefs,memory,shaderCache,sessionDir]=await Promise.all([this.deps.api(`/api/media/${mediaId}/native-read`,'POST',{owner}),preloadedPrefs?Promise.resolve(preloadedPrefs):this.deps.api('/api/preferences'),this.deps.api(`/api/media/${mediaId}/playback-state`),prepareNativeShaderCache(this.deps.data()).catch(()=>{this.deps.log('native-shader-cache-unavailable');return undefined;}),prepareSessionDir()]);
      if(this.cancelled){void rm(sessionDir,{recursive:true,force:true}).catch(()=>{});throw new Error('独立播放启动已取消');}
      const externalSubtitles=(memory.external_subtitles??[]).map((v:any)=>String(v.path));
      const client=new MpvClient(()=>{if(s)this.publish(s);},()=>{if(s&&this.active===s&&!s.closing)void this.close().catch(error=>this.event(s!,'error',String(error.message)));},args=>{
        if(!s||this.active!==s||s.closing||args.length<2||args[0]!=='avhub')return;
        const cmd=String(args[1]);
        if(cmd==='hover-thumb'&&args.length===3){const sec=Number(args[2]);if(Number.isFinite(sec)&&sec>=0)void this.requestHoverThumb(s,Math.floor(sec)).catch(()=>{});return;}
        if(cmd==='save-clip'&&args.length===4){const st=Number(args[2]),ed=Number(args[3]);if(Number.isFinite(st)&&Number.isFinite(ed)&&st>=0&&ed>st+0.5)void this.saveClip(s,Math.floor(st),Math.floor(ed)).catch(()=>{});return;}
        if(args.length!==2)return;
        if(cmd==='screenshot')void this.capture(s).catch(()=>{});
        else if(cmd==='set-cover')void this.captureCover(s).catch(()=>{});
        else if(cmd==='bookmark')void this.bookmark(s).catch(()=>{});
        else if(cmd==='bookmark-note')void this.bookmarkAndNote(s).catch(()=>{});
        else if(cmd==='next-bookmark')void this.jumpBookmark(s,1).catch(()=>{});
        else if(cmd==='prev-bookmark')void this.jumpBookmark(s,-1).catch(()=>{});
        else if(cmd==='next-chapter')void this.stepChapter(s,1).catch(()=>{});
        else if(cmd==='prev-chapter')void this.stepChapter(s,-1).catch(()=>{});
        else if(cmd==='seek-start')void this.seekStart(s).catch(()=>{});
        else if(cmd==='cycle-audio')void this.cycleTrack(s,'audio').catch(()=>{});
        else if(cmd==='cycle-sub')void this.cycleTrack(s,'sub').catch(()=>{});
        else if(cmd==='toggle-ontop')void this.toggleOntop(s).catch(()=>{});
        else if(cmd==='ab-loop')void this.toggleAbLoop(s).catch(()=>{});
        else if(cmd==='dbl-click'){if(s.pip)void this.setPip(s,false).catch(()=>{});else void s.client.command(['cycle','fullscreen']).catch(()=>{});}
        else if(cmd==='pip-size-sm'||cmd==='pip-size-md'||cmd==='pip-size-lg'){const sz=cmd.slice(9) as 'sm'|'md'|'lg';void this.updatePipPrefs(s,{size:sz}).catch(()=>{});}
        else if(cmd==='speed-down'||cmd==='speed-up'||cmd==='speed-reset')void this.adjustSpeed(s,cmd).catch(()=>{});
        else if(cmd==='set-intro'||cmd==='set-outro'){
          const p=s.client.playbackProperties??s.client.snapshot.properties;
          const pos=typeof p['time-pos']==='number'&&Number.isFinite(p['time-pos'])?Math.max(0,p['time-pos']):0;
          const dur=typeof p.duration==='number'&&Number.isFinite(p.duration)&&p.duration>0?p.duration:0;
          if(cmd==='set-intro'){
            const sec=Math.max(0,Math.min(600,Math.floor(pos)));
            this.event(s,'set-intro',String(sec));
            const mm=Math.floor(sec/60),ss=sec%60;
            void this.toast(s,`已将 ${String(mm).padStart(2,'0')}:${String(ss).padStart(2,'0')} 设为本剧集跳过片头`,2.4);
          }else if(dur>0){
            const rem=Math.max(0,Math.min(600,Math.floor(dur-pos)));
            this.event(s,'set-outro',String(rem));
            void this.toast(s,`已设片尾剩余 ${rem} 秒自动切下一集`,2.4);
          }
        }
        else if(cmd==='next'||cmd==='previous')this.event(s,cmd);
      });
      client.snapshot.seekPolicy=prefs.values?.mpvSeekPolicy??'fast';
      s={client,mediaId,title:String(source.title),sourcePath:String(source.path),owner,shaderCache,directory:sessionDir,thumbCache:new Map(),closing:false,stopped:false,cleanupError:'',failed:false,ended:false,ready:false,timer:setInterval(()=>{if(s&&!s.closing)void this.save(s).catch(()=>{});},3000),persist:Promise.resolve(),memory,externalSubtitles,memoryRetired:false,lastMemory:'',lastAudio:'',saveError:'',revision:0,started:performance.now()};
      this.active=s;
      s.theme??=nativeThemeColors(prefs.values?.appearance);
      const initialTheme=s.theme;
      const input=path.join(sessionDir,'input.conf');
      const controller=path.join(sessionDir,'avhub_ui.lua');
      s.themeSent=nativeColorsJson(initialTheme);
      await Promise.all([
        this.activity(s,true),
        writeFile(input,independentInput(prefs.values?.mouseSeekSeconds??5,prefs.values?.keyboardSeekSeconds??5,prefs.values?.keyboardLongSeekSeconds??10,prefs.values?.mouseSideAction??'seek',prefs.values?.mpvWheelAction==='seek'?'seek':'volume'),{encoding:'utf8',flag:'wx'}),
        writeFile(controller,independentControllerForTheme(initialTheme,client.snapshot.seekPolicy),{encoding:'utf8',flag:'wx'}),
      ]);
      if(this.cancelled)throw new Error('独立播放启动已取消');
      const restore=async()=>{
        const tracks=await client.command(['get_property','track-list']) as any[];
        await this.restoreTracksAndSubtitles(client,Array.isArray(tracks)?tracks:[],memory,externalSubtitles);
      };
      const audio=prefs.values?.audio||{volume:1,muted:false},style=subtitleStyle(prefs.values?.subtitleAppearance??defaultSubtitleAppearance);
      const savedRotate=[90,180,270].includes(Number(memory.rotate))?Number(memory.rotate):0;
      const enhance=String(prefs.values?.mpvEnhancePreset||'none');
      const enhanceArgs=enhance==='night'?['--af=lavfi=[dynaudnorm=f=150:g=15:p=0.9]']:enhance==='vivid'?['--sharpen=0.6','--contrast=4','--saturation=6']:enhance==='shadow'?['--gamma=10','--brightness=4']:enhance==='warm'?['--gamma=-4','--contrast=-3','--saturation=-6']:[];
      const startWindow=String(prefs.values?.mpvStartWindow||'normal');
      const windowArgs=startWindow==='fullscreen'?['--fullscreen=yes']:startWindow==='ontop'?['--ontop=yes']:[];
      await client.start(this.deps.runtime(),String(source.path),null,start,[`--volume=${Math.max(0,Math.min(100,Number(audio.volume)*100))}`,'--volume-max=150',`--mute=${audio.muted===true?'yes':'no'}`,`--speed=${Number(prefs.values?.playbackSpeed)||1}`,...(savedRotate?[`--video-rotate=${savedRotate}`]:[]),...enhanceArgs,...windowArgs,'--sub-ass-override=no',...(shaderCache?[`--gpu-shader-cache-dir=${shaderCache}`]:[]),...subtitleOptions(style).map(([key,value])=>`--${key}=${value}`)],memory.audio!==null||memory.subtitle!==null||memory.delay!==0||externalSubtitles.length>0?restore:undefined,input,controller,!paused);
      // OSD cannot render until the native output exists. Keep the source startup
      // budget while MPV is starting, then allow 2s for the actual controller.
      const uiStarted=performance.now(),uiDeadline=uiStarted+30000;let uiReady=false,outputReadyDeadline:number|undefined;
      do{
        if(client.snapshot.phase==='error'||client.snapshot.phase==='closed')break;
        if(client.snapshot.phase!=='starting')outputReadyDeadline??=performance.now()+2000;
        try{uiReady=await client.command(['get_property','user-data/avhub-ui/version'])===1;}catch{}
        if(uiReady)break;if(s.closing||this.cancelled)throw new Error('独立播放启动已取消');
        await new Promise(resolve=>setTimeout(resolve,10));
      }while(performance.now()<uiDeadline&&(outputReadyDeadline===undefined||performance.now()<outputReadyDeadline));
      this.deps.log(`native-controls-startup ready=${uiReady} elapsed_ms=${Math.round(performance.now()-uiStarted)} phase=${client.snapshot.phase}`);
      if(!uiReady)throw new Error(client.snapshot.error||'独立播放控制栏初始化失败，请重试或切回内嵌模式');
      await client.command(['script-message-to','avhub_ui','title',s.title]);
      if(upNext)void client.command(['script-message-to','avhub_ui','up-next',upNext]).catch(()=>{});
      if(notice)void this.toast(s,notice,3.2);
      void this.syncBookmarks(s);
      if(this.active!==s||s.closing||this.cancelled||['closed','error'].includes(client.snapshot.phase))throw new Error(client.snapshot.error||'独立播放启动已取消');
      s.ready=true;
      // Appearance is optional UI state; a late color sync must not tear down
      // an already decoded video or release its active-reader protection.
      try{await this.flushTheme(s);}catch{this.deps.log('native-theme-sync failed');}
      this.publish(s);this.deps.log('native-player-start engine=mpv presentation=independent source=original');
      return {session:client.session,presentation:'independent'};
    }catch(error){
      if(s){s.failed=true;s.failure=error;try{await this.close(true);}catch(cleanup){throw startupFailure(error,cleanup);}}
      else{try{await this.deps.api(`/api/native-read/${owner}`,'DELETE');}catch(cleanup){throw startupFailure(error,cleanup);}}
      throw error;
    }
  }
  private activityBody(s:Session,present:boolean):Activity{
    const snap=s.client.snapshot,live=present&&!s.stopped&&snap.phase!=='closed';
    const preparing=live&&(snap.phase==='starting'||snap.pendingSeek!=null||snap.seekMode!=null||snap.properties.seeking===true);
    return {owner:s.owner,media_id:s.mediaId,present:present&&!s.stopped,playing:live&&(preparing||snap.properties.pause===false&&snap.properties['eof-reached']!==true),preparing};
  }
  private activity(s:Session,present:boolean):Promise<unknown>{
    this.activityWanted.set(s,this.activityBody(s,present));
    const running=this.activityWrites.get(s);if(running)return running;
    const task:Promise<unknown>=Promise.resolve().then(async()=>{
      while(this.activityWanted.has(s)){
        const body=this.activityWanted.get(s)!;this.activityWanted.delete(s);
        try{await this.deps.api('/api/playback/activity','POST',body);}catch(error){if(!this.activityWanted.has(s))throw error;}
      }
    }).finally(()=>{
      if(this.activityWrites.get(s)===task)this.activityWrites.delete(s);
      const remaining=this.activityWanted.get(s);if(remaining)return this.activity(s,remaining.present);
    });
    this.activityWrites.set(s,task);return task;
  }
  private save(s:Session,final=false){
    if(!final&&s.pending)return s.pending;
    const task=s.persist.catch(()=>{}).then(async()=>{
      const p=s.client.playbackProperties??s.client.snapshot.properties,writes:Promise<unknown>[]=[],values:Record<string,unknown>={};
      if(typeof p['time-pos']==='number')writes.push(this.deps.api(`/api/media/${s.mediaId}/progress`,'PUT',{progress:p['time-pos'],watched:p['eof-reached']===true,updated_at:Date.now()}));
      if(s.ready){
        const tracks=Array.isArray(p['track-list'])?p['track-list']:[],audio=rememberedTrack(tracks,'audio',p.aid as number);
        const external=tracks.find((t:any)=>t.type==='sub'&&t.id===p.sid&&t.external)?.['external-filename'];
        const matchedExternal=typeof external==='string'?s.externalSubtitles.find(sub=>path.resolve(sub).toLowerCase()===path.resolve(external).toLowerCase()):undefined;
        const subtitle=matchedExternal??rememberedTrack(tracks,'sub',p.sid===false?'no':p.sid as number|string);
        const rawRot=typeof p['video-rotate']==='number'?((Math.round(p['video-rotate'])%360)+360)%360:undefined;
        const rotate=rawRot!==undefined&&[0,90,180,270].includes(rawRot)?rawRot:undefined;
        const changes={...(audio!==undefined?{audio}:{}),...(subtitle!==undefined?{subtitle}:{}),...(typeof p['sub-delay']==='number'?{delay:p['sub-delay']}:{}),...(rotate!==undefined?{rotate}:{})};
        const signature=JSON.stringify(changes);
        if(!s.memoryRetired&&signature!==s.lastMemory&&Object.keys(changes).length)writes.push(this.deps.api(`/api/media/${s.mediaId}/playback-state`,'PATCH',{source:s.memory.source,changes,updated_at:Date.now()}).then(()=>{s.lastMemory=signature;}).catch(error=>{if(error.status===409)s.memoryRetired=true;else throw error;}));
        if(typeof p.volume==='number'&&typeof p.mute==='boolean'&&typeof p.speed==='number'){
          const sp=s.client.snapshot.seekPolicy;
          const audioState={audio:{volume:Math.max(0,Math.min(1,p.volume/100)),muted:p.mute},...([.5,.75,1,1.25,1.5,2].includes(p.speed)?{playbackSpeed:p.speed}:{}),...(sp==='exact'||sp==='fast'||sp==='smart'?{mpvSeekPolicy:sp}:{})};const audioSignature=JSON.stringify(audioState);
          if(audioSignature!==s.lastAudio){Object.assign(values,audioState);writes.push(this.deps.api('/api/preferences','PATCH',{values,updated_at:Date.now()}).then(()=>{s.lastAudio=audioSignature;}));}
        }
      }
      if(!final)void this.activity(s,true).catch(()=>this.deps.log('native-independent-priority-not-saved'));
      const previous=s.saveError;
      try{const settled=await Promise.allSettled(writes),failed=settled.find(value=>value.status==='rejected');if(failed?.status==='rejected')throw failed.reason;s.saveError='';}catch(error){s.saveError='播放进度或设置尚未保存，请重试保存';throw error;}
      finally{if(previous!==s.saveError)this.publish(s);}
    });s.persist=task;s.pending=task;void task.finally(()=>{if(s.pending===task)s.pending=undefined;}).catch(()=>{});return task;
  }
  private capture(s:Session){
    if(s.capture)return s.capture;if(s.closing)return Promise.reject(new Error('独立播放正在关闭'));
    const task=(async()=>{
      try{await s.client.command(['script-message-to','avhub_ui','capture','pending']);const result=await captureNativeFrame(this.deps,s);await s.client.command(['script-message-to','avhub_ui','capture','saved']).catch(()=>{});this.event(s,'gallery-updated',String(s.mediaId));return result;}
      catch(error){await s.client.command(['script-message-to','avhub_ui','capture','error']).catch(()=>{});this.event(s,'error',error instanceof Error?error.message:'截图失败');throw error;}
    })();s.capture=task;void task.finally(()=>{if(s.capture===task)s.capture=undefined;}).catch(()=>{});return task;
  }
  private captureCover(s:Session){
    if(s.capture)return s.capture;if(s.closing)return Promise.reject(new Error('独立播放正在关闭'));
    const task=(async()=>{
      try{
        await this.toast(s,'正在将当前帧设为封面…',1.8);
        const result=await captureNativeFrame(this.deps,s,undefined,true);
        await this.toast(s,'已将当前帧设为作品封面',2.4);
        this.event(s,'cover-updated',String(s.mediaId));
        return result;
      }catch(error){
        const msg=error instanceof Error?error.message:'设置封面失败';
        await this.toast(s,msg,2.4,true);
        this.event(s,'error',msg);
        throw error;
      }
    })();s.capture=task;void task.finally(()=>{if(s.capture===task)s.capture=undefined;}).catch(()=>{});return task;
  }
  private toast(s:Session,message:string,seconds=2.2,isError=false){
    return s.client.command(['script-message-to','avhub_ui','toast',message,String(seconds),isError?'error':'info']).catch(()=>{});
  }
  private async requestHoverThumb(s:Session,sec:number){
    if(s.closing||s.stopped||!s.directory||!s.sourcePath)return;
    const cache=s.thumbCache??(s.thumbCache=new Map());
    const hit=cache.get(sec);
    if(hit){
      await s.client.command(['script-message-to','avhub_ui','hover-thumb',String(sec),hit.path,String(hit.w),String(hit.h)]).catch(()=>{});
      return;
    }
    s.thumbWanted=sec;
    if(s.thumbBusy)return;
    s.thumbBusy=true;
    const ffmpeg=path.resolve(path.dirname(this.deps.runtime()),'..',process.platform==='win32'?'ffmpeg.exe':'ffmpeg');
    const thumbDir=path.join(s.directory,'thumbs');
    try{
      await mkdir(thumbDir,{recursive:true});
      while(s.thumbWanted!==undefined&&!s.closing&&!s.stopped&&this.active===s){
        const targetSec=s.thumbWanted;
        s.thumbWanted=undefined;
        const cached=cache.get(targetSec);
        if(cached){
          await s.client.command(['script-message-to','avhub_ui','hover-thumb',String(targetSec),cached.path,String(cached.w),String(cached.h)]).catch(()=>{});
          continue;
        }
        const mediaIdAtStart=s.mediaId;
        const sourceAtStart=s.sourcePath;
        if(!sourceAtStart)break;
        const outPath=path.join(thumbDir,`t_${mediaIdAtStart}_${targetSec}.bgra`);
        const tmpPath=`${outPath}.tmp`;
        const w=224;
        const ok=await new Promise<boolean>(resolve=>{
          const child=spawn(ffmpeg,['-hide_banner','-loglevel','error','-ss',String(targetSec),'-i',sourceAtStart,'-an','-sn','-dn','-frames:v','1','-vf',`scale=${w}:-2:flags=fast_bilinear`,'-pix_fmt','bgra','-f','rawvideo','-y',tmpPath],{windowsHide:true,stdio:'ignore'});
          s.thumbChild=child;
          const timer=setTimeout(()=>{try{child.kill();}catch{}},2500);
          child.once('error',()=>{clearTimeout(timer);if(s.thumbChild===child)s.thumbChild=undefined;resolve(false);});
          child.once('exit',code=>{clearTimeout(timer);if(s.thumbChild===child)s.thumbChild=undefined;resolve(code===0);});
        });
        if(!ok||s.closing||s.stopped||s.mediaId!==mediaIdAtStart){
          await unlink(tmpPath).catch(()=>{});
          continue;
        }
        const info=await stat(tmpPath).catch(()=>null);
        const bytes=info?.size??0;
        const h=Math.floor(bytes/(w*4));
        if(h<48||h>400||h*w*4!==bytes){
          await unlink(tmpPath).catch(()=>{});
          continue;
        }
        await rename(tmpPath,outPath).catch(async()=>{await unlink(tmpPath).catch(()=>{});});
        if(cache.size>=32){
          const oldest=cache.keys().next().value;
          if(oldest!==undefined){const old=cache.get(oldest);cache.delete(oldest);if(old)void unlink(old.path).catch(()=>{});}
        }
        cache.set(targetSec,{path:outPath,w,h});
        await s.client.command(['script-message-to','avhub_ui','hover-thumb',String(targetSec),outPath,String(w),String(h)]).catch(()=>{});
      }
    }finally{
      s.thumbBusy=false;
    }
  }
  private async syncBookmarks(s:Session){
    if(s.closing||s.stopped)return;
    try{
      const res=await this.deps.api(`/api/media/${s.mediaId}/bookmarks`) as {items?:{position?:number;label?:string}[]}|null;
      const list=(Array.isArray(res?.items)?res.items:[])
        .filter((b):b is {position:number;label?:string}=>typeof b?.position==='number'&&Number.isFinite(b.position)&&b.position>=0)
        .slice(0,100)
        .map(b=>({pos:b.position,label:typeof b.label==='string'?b.label.slice(0,48):''}));
      await s.client.command(['script-message-to','avhub_ui','bookmarks',JSON.stringify(list)]).catch(()=>{});
    }catch{}
  }
  private async bookmark(s:Session){
    if(s.closing||s.stopped)return;
    const p=s.client.playbackProperties??s.client.snapshot.properties;
    const rawPos=typeof p['time-pos']==='number'&&Number.isFinite(p['time-pos'])?p['time-pos']:0;
    const pos=Math.max(0,Math.floor(rawPos));
    const h=Math.floor(pos/3600),min=Math.floor((pos%3600)/60),sec=pos%60;
    const clock=h>0?`${h}:${String(min).padStart(2,'0')}:${String(sec).padStart(2,'0')}`:`${String(min).padStart(2,'0')}:${String(sec).padStart(2,'0')}`;
    try{
      await this.deps.api(`/api/media/${s.mediaId}/bookmarks`,'POST',{position:pos,label:`快捷书签 ${clock}`});
      await this.toast(s,`已保存精彩书签 ${clock}`,2.2);
      void this.syncBookmarks(s);
      this.event(s,'media-synced',String(s.mediaId));
    }catch(error){
      await this.toast(s,'保存书签失败',2.2,true);
      this.event(s,'error',error instanceof Error?error.message:'保存书签失败');
    }
  }
  private async bookmarkAndNote(s:Session){
    if(s.closing||s.stopped)return;
    const p=s.client.playbackProperties??s.client.snapshot.properties;
    const rawPos=typeof p['time-pos']==='number'&&Number.isFinite(p['time-pos'])?p['time-pos']:0;
    const pos=Math.max(0,Math.floor(rawPos));
    const h=Math.floor(pos/3600),min=Math.floor((pos%3600)/60),sec=pos%60;
    const clock=h>0?`${h}:${String(min).padStart(2,'0')}:${String(sec).padStart(2,'0')}`:`${String(min).padStart(2,'0')}:${String(sec).padStart(2,'0')}`;
    try{
      await this.deps.api(`/api/media/${s.mediaId}/bookmarks`,'POST',{position:pos,label:`观影速记 ${clock}`,tag:'笔记'});
      const media=await this.deps.api(`/api/media/${s.mediaId}`) as {user_note?:string}|null;
      const existing=typeof media?.user_note==='string'?media.user_note.trim():'';
      const entry=`- [${clock}] 精彩瞬间`;
      const nextNote=existing?(existing.includes(entry)?existing:`${existing}\n${entry}`):entry;
      await this.deps.api(`/api/media/${s.mediaId}/user-note`,'PUT',{note:nextNote.slice(0,4000)});
      await this.toast(s,`已打书签并记入观影笔记 ${clock}`,2.4);
      void this.syncBookmarks(s);
      this.event(s,'media-synced',String(s.mediaId));
    }catch(error){
      await this.toast(s,'记录书签与笔记失败',2.2,true);
      this.event(s,'error',error instanceof Error?error.message:'记录书签与笔记失败');
    }
  }
  private async saveClip(s:Session,startPos:number,endPos:number){
    if(s.closing||s.stopped)return;
    const fmt=(t:number)=>{const h=Math.floor(t/3600),m=Math.floor((t%3600)/60),sec=t%60;return h>0?`${h}:${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`:`${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`;};
    const range=`${fmt(startPos)} → ${fmt(endPos)}`;
    try{
      await this.deps.api(`/api/media/${s.mediaId}/bookmarks`,'POST',{position:startPos,end_position:endPos,label:`高光片段 ${range}`,tag:'高光'});
      await this.toast(s,`已保存高光片段 ${range}`,2.6);
      void this.syncBookmarks(s);
    }catch(error){
      await this.toast(s,'保存高光片段失败',2.2,true);
      this.event(s,'error',error instanceof Error?error.message:'保存高光片段失败');
    }
  }
  private async jumpBookmark(s:Session,direction:1|-1){
    if(s.closing||s.stopped)return;
    try{
      const res=await this.deps.api(`/api/media/${s.mediaId}/bookmarks`) as {items?:{position?:number;label?:string}[]}|null;
      const list=(Array.isArray(res?.items)?res.items:[])
        .filter((b):b is {position:number;label?:string}=>typeof b?.position==='number'&&Number.isFinite(b.position)&&b.position>=0)
        .sort((a,b)=>a.position-b.position);
      if(!list.length){await this.toast(s,'当前影片暂无书签（按 B 添加）',2.2);return;}
      const p=s.client.playbackProperties??s.client.snapshot.properties;
      const cur=typeof p['time-pos']==='number'&&Number.isFinite(p['time-pos'])?p['time-pos']:0;
      let targetIdx=0;
      if(direction>0){
        const idx=list.findIndex(b=>b.position>cur+1.5);
        targetIdx=idx>=0?idx:0;
      }else{
        let idx=-1;
        for(let i=list.length-1;i>=0;i--){if(list[i].position<cur-1.5){idx=i;break;}}
        targetIdx=idx>=0?idx:list.length-1;
      }
      const target=list[targetIdx];
      s.client.seek(target.position,Date.now());
      const pos=Math.floor(target.position),h=Math.floor(pos/3600),min=Math.floor((pos%3600)/60),sec=pos%60;
      const clock=h>0?`${h}:${String(min).padStart(2,'0')}:${String(sec).padStart(2,'0')}`:`${String(min).padStart(2,'0')}:${String(sec).padStart(2,'0')}`;
      const label=target.label?` · ${target.label}`:'';
      await this.toast(s,`书签 ${targetIdx+1}/${list.length}：${clock}${label}`,2.4);
    }catch{
      await this.toast(s,'读取书签失败',2.0,true);
    }
  }
  private async stepChapter(s:Session,delta:1|-1){
    if(s.closing||s.stopped)return;
    const [rawList,rawCur]=await Promise.all([
      s.client.command(['get_property','chapter-list']).catch(()=>[]),
      s.client.command(['get_property','chapter']).catch(()=>-1),
    ]);
    const list=(Array.isArray(rawList)?rawList:[]) as {title?:string;time?:number}[];
    if(!list.length){await this.toast(s,'当前影片无内嵌章节',2.0);return;}
    const cur=typeof rawCur==='number'&&Number.isInteger(rawCur)?rawCur:-1;
    const nextIdx=Math.max(0,Math.min(list.length-1,(cur<0?0:cur)+delta));
    await s.client.command(['set_property','chapter',nextIdx]).catch(()=>{});
    const item=list[nextIdx]??{};
    const t=typeof item.time==='number'&&Number.isFinite(item.time)?Math.max(0,Math.floor(item.time)):0;
    const h=Math.floor(t/3600),min=Math.floor((t%3600)/60),sec=t%60;
    const clock=h>0?`${h}:${String(min).padStart(2,'0')}:${String(sec).padStart(2,'0')}`:`${String(min).padStart(2,'0')}:${String(sec).padStart(2,'0')}`;
    const title=typeof item.title==='string'&&item.title.trim()?` · ${item.title.trim()}`:'';
    await this.toast(s,`章节 ${nextIdx+1}/${list.length}${title} (${clock})`,2.4);
  }
  private async seekStart(s:Session){
    if(s.closing||s.stopped)return;
    s.client.seek(0,Date.now());
    await this.toast(s,'已回到片头 00:00',1.8);
  }
  private formatExternalSubTitle(filePath:string){
    const base=path.basename(filePath);
    const low=base.toLowerCase();
    if(low.endsWith('.bilingual.ass'))return `双语精排(ASS) · ${base}`;
    if(low.endsWith('.bilingual.srt'))return `双语字幕 · ${base}`;
    if(low.endsWith('.zh-cn.srt'))return `单语(简中) · ${base}`;
    if(low.endsWith('.zh-tw.srt'))return `单语(繁中) · ${base}`;
    if(low.endsWith('.en.srt'))return `单语(EN) · ${base}`;
    if(low.endsWith('.ja.srt'))return `单语(JA) · ${base}`;
    if(/\.ai\.[a-z-]+\.srt$/i.test(low))return `AI 原语 · ${base}`;
    return base;
  }
  private async restoreTracksAndSubtitles(client:MpvClient,tracks:any[],memory:any,externalSubtitles:string[]){
    const audioId=nativeTrackChoice(tracks,'audio',memory.audio);
    if(audioId!==undefined)await client.command(['set_property','aid',audioId]);
    const wantSub=typeof memory.subtitle==='string'?memory.subtitle:null;
    const wantNorm=wantSub&&!wantSub.startsWith('embedded:')?path.resolve(wantSub).toLowerCase():'';
    const loadedByPath=new Map<string,number>();
    for(const t of tracks){
      if(t?.type==='sub'&&t.external&&typeof t['external-filename']==='string'&&typeof t.id==='number'){
        loadedByPath.set(path.resolve(t['external-filename']).toLowerCase(),t.id);
      }
    }
    // Load all external/attached/AI subtitles (e.g. bilingual + mono + original) so Shift+V & OSD can cycle freely
    for(const subPath of externalSubtitles){
      const norm=path.resolve(subPath).toLowerCase();
      const isSelected=Boolean(wantNorm&&norm===wantNorm);
      const existingId=loadedByPath.get(norm);
      if(existingId!==undefined){
        if(isSelected)await client.command(['set_property','sid',existingId]).catch(()=>{});
        continue;
      }
      const mode=isSelected?'select':wantSub===''?'auto':'auto';
      await client.command(['sub-add',subPath,mode,this.formatExternalSubTitle(subPath)]).catch(()=>{});
    }
    if(wantSub===''){
      await client.command(['set_property','sid','no']).catch(()=>{});
    }else if(wantSub&&wantSub.startsWith('embedded:')){
      const subId=nativeTrackChoice(tracks,'sub',wantSub);
      if(subId!==undefined)await client.command(['set_property','sid',subId]).catch(()=>{});
    }
    await client.command(['set_property','sub-delay',Number(memory.delay)||0]).catch(()=>{});
  }
  private async cycleTrack(s:Session,kind:'audio'|'sub'){
    if(s.closing||s.stopped)return;
    const raw=await s.client.command(['get_property','track-list']).catch(()=>[]);
    const tracks=(Array.isArray(raw)?raw:[]).filter((t:any)=>t&&t.type===kind&&typeof t.id==='number');
    if(!tracks.length){
      await this.toast(s,kind==='audio'?'无可用音轨':'无可用字幕轨',2.0);
      return;
    }
    const prop=kind==='audio'?'aid':'sid';
    const cur=await s.client.command(['get_property',prop]).catch(()=>false);
    const curIdx=tracks.findIndex((t:any)=>t.id===cur);
    if(kind==='sub'&&curIdx===tracks.length-1){
      await s.client.command(['set_property','sid','no']).catch(()=>{});
      await this.toast(s,'字幕：已关闭',2.0);
      return;
    }
    const next=tracks[(curIdx+1)%tracks.length];
    await s.client.command(['set_property',prop,next.id]).catch(()=>{});
    const desc=kind==='sub'&&next.external&&typeof next['external-filename']==='string'
      ? (next.title||this.formatExternalSubTitle(next['external-filename']))
      : [next.title,next.lang,next.codec].filter(Boolean).join(' · ')||`轨道 #${next.id}`;
    await this.toast(s,`${kind==='audio'?'音轨':'字幕'}：${desc}`,2.4);
  }
  private async toggleOntop(s:Session){
    if(s.closing||s.stopped)return;
    const cur=await s.client.command(['get_property','ontop']).catch(()=>false);
    const next=!cur;
    await s.client.command(['set_property','ontop',next]).catch(()=>{});
    await this.toast(s,next?'窗口置顶：开':'窗口置顶：关',1.8);
  }
  private async toggleAbLoop(s:Session){
    if(s.closing||s.stopped)return;
    await s.client.command(['ab-loop']).catch(()=>{});
    const [aRaw,bRaw]=await Promise.all([
      s.client.command(['get_property','ab-loop-a']).catch(()=>'no'),
      s.client.command(['get_property','ab-loop-b']).catch(()=>'no'),
    ]);
    const fmt=(v:number)=>{const t=Math.max(0,Math.floor(v)),h=Math.floor(t/3600),m=Math.floor((t%3600)/60),sec=t%60;return h>0?`${h}:${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`:`${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`;};
    const hasA=typeof aRaw==='number'&&Number.isFinite(aRaw);
    const hasB=typeof bRaw==='number'&&Number.isFinite(bRaw);
    const msg=hasA&&hasB?`A-B 循环：${fmt(aRaw)} → ${fmt(bRaw)}`:hasA?`A-B 循环起点：${fmt(aRaw)}（再按 Shift+L 设终点）`:'A-B 循环：已取消';
    await this.toast(s,msg,2.4);
  }
  private async adjustSpeed(s:Session,mode:'speed-down'|'speed-up'|'speed-reset'){
    if(s.closing||s.stopped)return;
    const steps=[0.5,0.75,1,1.25,1.5,2];
    let next=1;
    if(mode!=='speed-reset'){
      const curRaw=await s.client.command(['get_property','speed']).catch(()=>1);
      const cur=typeof curRaw==='number'&&Number.isFinite(curRaw)?curRaw:1;
      let idx=steps.findIndex(v=>Math.abs(v-cur)<0.05);
      if(idx<0)idx=steps.findIndex(v=>v>=cur);
      if(idx<0)idx=steps.length-1;
      next=steps[Math.max(0,Math.min(steps.length-1,idx+(mode==='speed-up'?1:-1)))];
    }
    await s.client.command(['set_property','speed',next]).catch(()=>{});
    await this.toast(s,`播放倍速：${next}x`,1.8);
  }
  async updateAppearance(input:unknown){
    const value=input as {session?:unknown;appearance?:unknown};
    if(!value||typeof value!=='object'||Object.keys(value).length!==2||typeof value.session!=='string'||!(/^[a-f0-9]{32}$/).test(value.session))throw new Error('原生窗口配色会话无效');
    const colors=nativeThemeColors(nativeAppearance(value.appearance)),s=this.active;
    if(!s||s.client.session!==value.session||s.closing||s.stopped)return {applied:false};
    s.theme=colors;
    try{await this.flushTheme(s);}catch(error){if(s.closing||s.stopped||this.active!==s)return {applied:false};throw error;}
    return {applied:s.ready&&s.themeSent===nativeColorsJson(colors)};
  }
  private flushTheme(s:Session):Promise<void>{
    if(s.themePending)return s.themePending;
    if(!s.ready||!s.theme||s.themeSent===nativeColorsJson(s.theme))return Promise.resolve();
    const task=(async()=>{
      while(this.active===s&&s.ready&&!s.closing&&!s.stopped&&s.theme){
        const encoded=nativeColorsJson(s.theme);if(encoded===s.themeSent)break;
        await s.client.command(['script-message-to','avhub_ui','theme',encoded]);s.themeSent=encoded;
      }
    })();s.themePending=task.finally(()=>{s.themePending=undefined;});return s.themePending;
  }
  private async loadPipPrefs(){
    if(this.pipPrefsLoaded)return;
    this.pipPrefsLoaded=true;
    try{
      const raw=await readFile(path.join(this.deps.data(),'pip-prefs.json'),'utf8');
      const o=JSON.parse(raw) as {size?:unknown;corner?:unknown};
      if(o.size==='sm'||o.size==='md'||o.size==='lg')this.pipPrefs.size=o.size;
      if(o.corner==='br'||o.corner==='bl'||o.corner==='tr'||o.corner==='tl')this.pipPrefs.corner=o.corner;
    }catch{}
  }
  private async savePipPrefs(){
    try{await writeFile(path.join(this.deps.data(),'pip-prefs.json'),JSON.stringify(this.pipPrefs),'utf8');}catch{}
  }
  private async updatePipPrefs(s:Session,patch:Partial<{size:'sm'|'md'|'lg';corner:'br'|'bl'|'tr'|'tl'}>){
    await this.loadPipPrefs();
    this.pipPrefs={...this.pipPrefs,...patch};
    await this.savePipPrefs();
    if(s.pip&&!s.stopped){
      const geom=this.computePipGeometry();
      await s.client.command(['set_property','geometry',geom]).catch(()=>{});
      const sizeLabels={sm:'迷你 320×180',md:'标准 432×243',lg:'舒适 560×315'};
      await this.toast(s,`小窗尺寸：${sizeLabels[this.pipPrefs.size]}`,1.4);
    }
  }
  private computePipGeometry(){
    const sizes={sm:[320,180],md:[432,243],lg:[560,315]} as const;
    const [dockW,pipH]=sizes[this.pipPrefs.size]??sizes.md;
    const margin=24;
    const corner=this.pipPrefs.corner;
    try{
      const {screen}=require('electron') as typeof import('electron');
      const win=this.deps.main?.();
      const disp=win&&!win.isDestroyed()?screen.getDisplayMatching(win.getBounds()):screen.getPrimaryDisplay();
      const wa=disp.workArea;
      const x=corner==='bl'||corner==='tl'?Math.round(wa.x+margin):Math.round(wa.x+wa.width-margin-dockW);
      const y=corner==='tl'||corner==='tr'?Math.round(wa.y+margin):Math.round(wa.y+wa.height-margin-pipH);
      const r=screen.dipToScreenRect(null,{x,y,width:dockW,height:pipH});
      return `${r.width}x${r.height}${r.x>=0?`+${r.x}`:r.x}${r.y>=0?`+${r.y}`:r.y}`;
    }catch{
      return `${dockW}x${pipH}-${margin}-${margin}`;
    }
  }
  private async setPip(s:Session,next:boolean){
    if(s.stopped)throw new Error('播放窗口已关闭');
    if(next){
      await this.loadPipPrefs();
      const curOntop=await s.client.command(['get_property','ontop']).catch(()=>false);
      s.savedOntop=Boolean(curOntop);
      const geom=this.computePipGeometry();
      await s.client.command(['set_property','fullscreen',false]).catch(()=>{});
      await s.client.command(['set_property','window-minimized',false]).catch(()=>{});
      await s.client.command(['set_property','border',false]).catch(()=>{});
      await s.client.command(['set_property','window-dragging',true]).catch(()=>{});
      await s.client.command(['set_property','ontop',true]).catch(()=>{});
      await s.client.command(['set_property','geometry',geom]).catch(()=>{});
      s.pip=true;
      await this.toast(s,'画中画小窗（可拖动 · 双击还原 · Alt+1/2/3 切尺寸）',2.2);
    }else{
      s.pipUnbind?.();s.pipUnbind=undefined;
      await s.client.command(['set_property','window-minimized',false]).catch(()=>{});
      await s.client.command(['set_property','border',true]).catch(()=>{});
      await s.client.command(['set_property','ontop',Boolean(s.savedOntop)]).catch(()=>{});
      await s.client.command(['set_property','geometry','1280x720']).catch(()=>{});
      s.pip=false;
      await this.toast(s,'已还原播放窗口',1.4);
    }
    this.publish(s);
  }
  async invoke(action:unknown,input:unknown){
    const s=this.active;if(!s)throw new Error('独立播放已关闭');
    if(action==='snapshot')return this.view(s);
    if(action==='recover'){await this.prepareOpen();return {ok:true};}
    if(['close','discard-close','show','flush','replay'].includes(String(action))){
      if(input!==s.client.session)throw new Error('独立播放会话已过期');
      if(s.closing&&action!=='close')throw new Error('独立播放正在关闭');
      if(action==='close')await this.close();
      else if(action==='discard-close'){
        if(!s.stopped||!s.saveError)throw new Error('没有可放弃的已关闭播放进度');
        await this.close(true);
      }
      else if(action==='flush')await this.save(s,true);
      else{
        if(s.stopped)throw new Error('播放窗口已关闭，请先处理未保存进度');
        if(action==='show'){
          if(s.pip)await this.setPip(s,false);
          else await s.client.command(['set_property','window-minimized',false]);
        }
        else{s.client.seek(0);await s.client.command(['set_property','pause',false]);}
      }
      return {ok:true};
    }
    const request=input as {session?:unknown;value?:unknown;inputAt?:unknown};
    if(!request||typeof request!=='object'||request.session!==s.client.session||s.closing)throw new Error('独立播放会话已过期');
    if(action==='show-settings'){if(s.stopped)throw new Error('播放窗口已关闭');await s.client.command(['script-message-to','avhub_ui','show-settings']);return {ok:true};}
    if(action==='diagnostics')return {engine:'mpv-exe',transport:s.client.transport,seek:s.client.snapshot.seekDiagnostics??null,sourceLoads:s.client.snapshot.sourceLoads,hardwareDecoder:s.client.snapshot.properties['hwdec-current']??null};
    if(action==='seek-policy'){
      const value=request.value;
      if(s.stopped||(value!=='exact'&&value!=='fast'&&value!=='smart'))throw new Error('跳播模式无效');
      await s.client.command(['script-message-to','avhub_ui','seek-policy',value]);
      s.client.snapshot.seekPolicy=value;s.client.emit();return {ok:true};
    }
    if(action==='seek'){
      if(s.stopped||s.capture||typeof request.value!=='number'||!Number.isFinite(request.value)||request.value<0||request.value>1e8)throw new Error('独立播放跳播参数无效或截图正在保存');
      const at=request.inputAt,now=Date.now();s.client.seek(request.value,typeof at==='number'&&at>=now-30000&&at<=now+100?at:null);return {ok:true};
    }
    if(action==='seek-relative'){
      if(s.stopped||s.capture||typeof request.value!=='number'||!Number.isFinite(request.value)||Math.abs(request.value)>300)throw new Error('独立播放快进参数无效');
      const p=s.client.playbackProperties??s.client.snapshot.properties;
      const cur=typeof p['time-pos']==='number'&&Number.isFinite(p['time-pos'])?p['time-pos']:0;
      const dur=typeof p.duration==='number'&&Number.isFinite(p.duration)&&p.duration>0?p.duration:1e8;
      const target=Math.max(0,Math.min(dur,cur+request.value));
      s.client.seek(target,Date.now());
      return {ok:true};
    }
    if(action==='toggle-pause'){
      if(s.stopped)throw new Error('播放窗口已关闭');
      await s.client.command(['cycle','pause']);
      return {ok:true};
    }
    if(action==='toggle-mute'){
      if(s.stopped)throw new Error('播放窗口已关闭');
      await s.client.command(['cycle','mute']);
      return {ok:true};
    }
    if(action==='volume'){
      if(s.stopped||typeof request.value!=='number'||!Number.isFinite(request.value))throw new Error('音量参数无效');
      const next=Math.max(0,Math.min(150,Math.round(request.value)));
      await s.client.command(['set_property','volume',next]);
      await this.toast(s,`音量 ${next}%`,1.2);
      return {ok:true,volume:next};
    }
    if(action==='volume-delta'){
      if(s.stopped||typeof request.value!=='number'||!Number.isFinite(request.value)||Math.abs(request.value)>50)throw new Error('音量参数无效');
      const p=s.client.playbackProperties??s.client.snapshot.properties;
      const cur=typeof p.volume==='number'&&Number.isFinite(p.volume)?p.volume:100;
      const next=Math.max(0,Math.min(150,Math.round(cur+request.value)));
      await s.client.command(['set_property','volume',next]);
      await this.toast(s,`音量 ${next}%`,1.4);
      return {ok:true,volume:next};
    }
    if(action==='bookmark'){await this.bookmark(s);return {ok:true};}
    if(action==='toggle-pip'){await this.setPip(s,!s.pip);return {ok:true,pip:Boolean(s.pip)};}
    if(action==='toggle-fullscreen'){
      if(s.stopped)throw new Error('播放窗口已关闭');
      const raw=await s.client.command(['get_property','fullscreen']).catch(()=>s.client.snapshot.properties.fullscreen);
      const next=raw!==true;
      if(next&&s.pip)await this.setPip(s,false);
      await s.client.command(['set_property','window-minimized',false]).catch(()=>{});
      await s.client.command(['set_property','fullscreen',next]);
      s.client.snapshot.properties.fullscreen=next;
      await this.toast(s,next?'已进入全屏':'已退出全屏',1.4);
      return {ok:true,fullscreen:next};
    }
    if(action==='pip-size'){const list=['sm','md','lg'] as const;const idx=typeof request.value==='number'?Math.max(0,Math.min(2,Math.round(request.value))):1;await this.updatePipPrefs(s,{size:list[idx]});return {ok:true,size:list[idx]};}
    if(action==='pip-corner'){const list=['br','bl','tr','tl'] as const;const idx=typeof request.value==='number'?Math.max(0,Math.min(3,Math.round(request.value))):0;await this.updatePipPrefs(s,{corner:list[idx]});return {ok:true,corner:list[idx]};}
    if(action==='ab-loop'){await this.toggleAbLoop(s);return {ok:true};}
    if(action==='frame-step'){if(s.stopped)throw new Error('播放窗口已关闭');await s.client.command(['frame-step']);return {ok:true};}
    if(action==='frame-back-step'){if(s.stopped)throw new Error('播放窗口已关闭');await s.client.command(['frame-back-step']);return {ok:true};}
    if(action==='speed-down'||action==='speed-up'||action==='speed-reset'){await this.adjustSpeed(s,action);return {ok:true};}
    if(action==='brightness'||action==='contrast'||action==='saturation'||action==='gamma'){
      if(s.stopped||typeof request.value!=='number'||!Number.isFinite(request.value))throw new Error('画面参数无效');
      const v=Math.max(-50,Math.min(50,Math.round(request.value)));
      await s.client.command(['set_property',action,v]);
      const names:Record<string,string>={brightness:'亮度',contrast:'对比度',saturation:'饱和度',gamma:'伽马'};
      await this.toast(s,`${names[action]} ${v>0?`+${v}`:v}`,1.2);
      return {ok:true,value:v};
    }
    if(action==='sub-delay'||action==='audio-delay'){
      if(s.stopped||typeof request.value!=='number'||!Number.isFinite(request.value))throw new Error('延迟参数无效');
      const limit=action==='sub-delay'?30:10;
      const v=Math.max(-limit,Math.min(limit,Number(request.value.toFixed(2))));
      await s.client.command(['set_property',action,v]);
      await this.toast(s,`${action==='sub-delay'?'字幕延迟':'音频延迟'} ${v>0?`+${v}`:v}s`,1.4);
      return {ok:true,value:v};
    }
    if(action==='audio-preset'){
      if(s.stopped||typeof request.value!=='number'||!Number.isFinite(request.value))throw new Error('音效预设参数无效');
      const mode=Math.max(0,Math.min(2,Math.round(request.value)));
      const filters=['','lavfi=[dynaudnorm=f=150:g=15:p=0.9:m=6]','lavfi=[equalizer=f=1000:t=o:w=1.5:g=3,equalizer=f=3000:t=o:w=1.5:g=4,dynaudnorm=f=200:g=15]'];
      const labels=['原声直通','深夜防炸耳（动态均衡）','人声清晰增强'];
      await s.client.command(['set_property','af',filters[mode]]);
      await this.toast(s,`音效预设：${labels[mode]}`,1.6);
      return {ok:true,value:mode};
    }
    if(action==='sub-scale'){
      if(s.stopped||typeof request.value!=='number'||!Number.isFinite(request.value))throw new Error('字幕字号参数无效');
      const v=Math.max(0.4,Math.min(2.5,Math.round(request.value*10)/10));
      await s.client.command(['set_property','sub-scale',v]);
      await this.toast(s,`字幕字号 ${v.toFixed(1)}×`,1.4);
      return {ok:true,value:v};
    }
    if(action==='sub-pos'){
      if(s.stopped||typeof request.value!=='number'||!Number.isFinite(request.value))throw new Error('字幕位置参数无效');
      const v=Math.max(50,Math.min(100,Math.round(request.value)));
      await s.client.command(['set_property','sub-pos',v]);
      await this.toast(s,`字幕位置 ${v}%`,1.4);
      return {ok:true,value:v};
    }
    if(action==='subtitle-style'){
      if(s.stopped)return {ok:true,applied:false};
      const style=subtitleStyle(input);
      await Promise.all(subtitleOptions(style).map(([key,v])=>s.client.command(['set_property',key,v])));
      await this.toast(s,'字幕外观已实时同步',1.4);
      return {ok:true,applied:true};
    }
    if(action==='reset-video'){
      if(s.stopped)throw new Error('播放窗口已关闭');
      await Promise.all([
        s.client.command(['set_property','brightness',0]).catch(()=>{}),
        s.client.command(['set_property','contrast',0]).catch(()=>{}),
        s.client.command(['set_property','saturation',0]).catch(()=>{}),
        s.client.command(['set_property','gamma',0]).catch(()=>{}),
        s.client.command(['set_property','sub-delay',0]).catch(()=>{}),
        s.client.command(['set_property','audio-delay',0]).catch(()=>{}),
        s.client.command(['set_property','sub-scale',1]).catch(()=>{}),
        s.client.command(['set_property','sub-pos',100]).catch(()=>{}),
        s.client.command(['set_property','af','']).catch(()=>{}),
      ]);
      await this.toast(s,'已恢复原画与原声默认参数',1.6);
      return {ok:true};
    }
    if(action==='cycle-sub'){await this.cycleTrack(s,'sub');return {ok:true};}
    if(action==='cycle-audio'){await this.cycleTrack(s,'audio');return {ok:true};}
    if(action==='next'||action==='previous'){this.event(s,action);return {ok:true};}
    if(action==='screenshot')return this.capture(s);
    throw new Error('此操作由独立 MPV 窗口控制');
  }
  async cancelStartup(){this.cancelled=true;if(this.active)await this.active.client.stop();}
  close(discard=false):Promise<void>{
    if(this.closing)return this.closing;const s=this.active;if(!s)return Promise.resolve();
    this.closing=(async()=>{
      s.closing=true;s.pipUnbind?.();s.pipUnbind=undefined;s.thumbWanted=undefined;if(s.thumbChild){try{s.thumbChild.kill();}catch{}s.thumbChild=undefined;}clearInterval(s.timer);clearTimeout(s.publishTimer);
      s.publishTimer=undefined;s.cleanupError='';
      if(s.capture){let timer:ReturnType<typeof setTimeout>|undefined;try{await Promise.race([s.capture.catch(()=>{}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('截图仍在保存，请稍后重试关闭')),5000);})]);}finally{clearTimeout(timer);}}
      // Saving can fail after the user has closed the native window. Confirm
      // process exit and release its fence independently; retain the snapshot
      // for an explicit retry/discard instead of claiming it is still playing.
      let unsaved:unknown;
      if(discard)await s.persist.catch(()=>{});
      else await this.save(s,true).catch(error=>{unsaved=error;});
      await s.client.stop();s.stopped=true;
      if(s.shaderCache)await prepareNativeShaderCache(this.deps.data(),'closed').catch(()=>{this.deps.log('native-shader-cache-cleanup-unavailable');});
      try{
        await this.activity(s,false);await this.deps.api(`/api/native-read/${s.owner}`,'DELETE');
      }catch(error){s.cleanupError='播放窗口已关闭，文件占用保护尚未清理，请重试';throw error;}
      if(s.directory){const parent=path.join(await realpath(this.deps.data()),'native-inputs');if(!(await lstat(s.directory)).isSymbolicLink()&&await realpath(s.directory)===path.join(parent,path.basename(s.directory)))await rm(s.directory,{recursive:true,force:true});else this.deps.log('native-input-cleanup-refused ownership-changed');}
      s.directory=undefined;
      if(unsaved)throw new Error(s.saveError);
      this.active=null;this.deps.send('avhub:native-closed',{session:s.client.session,mediaId:s.mediaId,ended:s.client.snapshot.properties['eof-reached']===true});this.deps.log('native-independent-closed '+JSON.stringify({transport:s.client.transport}));
    })().finally(()=>{if(this.active===s){s.closing=false;if(!s.stopped)s.timer=setInterval(()=>{if(!s.closing)void this.save(s).catch(()=>{});},3000);this.publish(s);}this.closing=null;});return this.closing;
  }
}
