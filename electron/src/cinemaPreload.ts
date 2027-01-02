import {contextBridge,ipcRenderer} from 'electron';

const subscribe=(channel:string,listener:(value:unknown)=>void)=>{
 const wrapped=(_event:Electron.IpcRendererEvent,value:unknown)=>listener(value);
 ipcRenderer.on(channel,wrapped);
 return ()=>ipcRenderer.removeListener(channel,wrapped);
};

contextBridge.exposeInMainWorld('cinemaReadOnly',{
 read:(id:string,path:string):Promise<unknown>=>ipcRenderer.invoke('cinema:read',{id,path}),
 mutate:(method:string,path:string,body?:unknown):Promise<unknown>=>ipcRenderer.invoke('cinema:mutate',{method,path,body}),
 fileOp:(input:unknown):Promise<unknown>=>ipcRenderer.invoke('cinema:file-op',input),
 chooseFolder:(kind?:'media'|'screenshots'|'whisper'):Promise<unknown>=>ipcRenderer.invoke('cinema:choose-folder',kind),
 mediaAction:(mediaId:number,action:'reveal'|'open'):Promise<unknown>=>ipcRenderer.invoke('cinema:media-action',{mediaId,action}),
 appCommand:(command:'data-folder'|'project-page'|'boss-hide'|'screenshots-folder'|'toggle-fullscreen'|'exit-fullscreen'):Promise<unknown>=>ipcRenderer.invoke('cinema:app-command',command),
 dataLocation:():Promise<unknown>=>ipcRenderer.invoke('cinema:data-location'),
 setTheme:(theme:'dark'|'light'|'light-immersive'):Promise<unknown>=>ipcRenderer.invoke('cinema:set-theme',theme),
 exportBackup:(full=false):Promise<unknown>=>ipcRenderer.invoke('cinema:export-backup',full),
 exportNfo:(options:boolean|{onlyMatched?:boolean;mediaIds?:number[]}=false):Promise<unknown>=>ipcRenderer.invoke('cinema:export-nfo',options),
 exportCsv:():Promise<unknown>=>ipcRenderer.invoke('cinema:export-csv'),
 exportPlaylist:(id:number,name:string,format:'m3u8'|'json'='m3u8'):Promise<unknown>=>ipcRenderer.invoke('cinema:export-playlist',{id,name,format}),
 exportClip:(mediaId:number,start:number,end:number,defaultName?:string,ext?:string):Promise<unknown>=>ipcRenderer.invoke('cinema:export-clip',{mediaId,start,end,defaultName,ext}),
 exportReel:(mediaId:number,segments:{start:number;end:number}[],defaultName?:string,ext?:string):Promise<unknown>=>ipcRenderer.invoke('cinema:export-reel',{mediaId,segments,defaultName,ext}),
 exportSubtitle:(mediaId:number,subtitlePath:string):Promise<unknown>=>ipcRenderer.invoke('cinema:export-subtitle',{mediaId,subtitlePath}),
 importPlaylist:():Promise<unknown>=>ipcRenderer.invoke('cinema:import-playlist'),
 importActorPortraits:():Promise<unknown>=>ipcRenderer.invoke('cinema:import-actor-portraits'),
 importSubtitles:():Promise<unknown>=>ipcRenderer.invoke('cinema:import-subtitles'),
 attachSubtitle:(mediaId:number):Promise<unknown>=>ipcRenderer.invoke('cinema:attach-subtitle',mediaId),
 restoreBackup:():Promise<unknown>=>ipcRenderer.invoke('cinema:restore-backup'),
 cancel:(id:string):Promise<void>=>ipcRenderer.invoke('cinema:cancel',id),
 playbackStatus:():Promise<unknown>=>ipcRenderer.invoke('cinema:playback',{action:'status'}),
 play:(mediaId:number,start=0,paused=false,replace=false,notice?:string,upNext?:string):Promise<unknown>=>ipcRenderer.invoke('cinema:playback',{action:'open',mediaId,start,paused,replace,...(notice?{notice}:{}),...(upNext?{upNext}:{})}),
 showPlayback:(session:string):Promise<unknown>=>ipcRenderer.invoke('cinema:playback',{action:'show',session}),
 closePlayback:(session:string):Promise<unknown>=>ipcRenderer.invoke('cinema:playback',{action:'close',session}),
 controlPlayback:(action:'toggle-pause'|'toggle-mute'|'toggle-pip'|'pip-size'|'pip-corner'|'seek'|'seek-relative'|'bookmark'|'screenshot'|'ab-loop'|'frame-step'|'frame-back-step'|'speed-down'|'speed-up'|'speed-reset'|'brightness'|'contrast'|'saturation'|'gamma'|'sub-delay'|'sub-scale'|'sub-pos'|'audio-delay'|'audio-preset'|'reset-video',session:string,value?:number):Promise<unknown>=>ipcRenderer.invoke('cinema:playback',{action,session,...(value!==undefined?{value}:{})}),
 onPlaybackState:(listener:(value:unknown)=>void)=>subscribe('avhub:native-state',listener),
 onPlaybackEvent:(listener:(value:unknown)=>void)=>subscribe('avhub:native-event',listener),
 onPlaybackClosed:(listener:(value:unknown)=>void)=>subscribe('avhub:native-closed',listener),
 onBossHide:(listener:()=>void)=>subscribe('avhub:boss-hide',()=>listener()),
 onNav:(listener:(direction:'back'|'forward')=>void)=>subscribe('avhub:nav',value=>{if(value==='back'||value==='forward')listener(value);}),
 downloadUpdate:(tag:string,filename:string,sha256?:string):Promise<unknown>=>ipcRenderer.invoke('cinema:download-update',{action:'start',tag,filename,...(sha256?{sha256}:{})}),
 cancelUpdateDownload:():Promise<unknown>=>ipcRenderer.invoke('cinema:download-update',{action:'cancel'}),
 revealDownloadedUpdate:(filePath:string):Promise<unknown>=>ipcRenderer.invoke('cinema:download-update',{action:'reveal',path:filePath}),
 launchDownloadedUpdate:(filePath:string):Promise<unknown>=>ipcRenderer.invoke('cinema:download-update',{action:'launch-installer',path:filePath}),
 onUpdateDownload:(listener:(value:unknown)=>void)=>subscribe('avhub:update-download',listener),
 companion:(action:'status'|'start'|'stop'|'rotate-pin'|'sync-state',payload?:unknown):Promise<unknown>=>ipcRenderer.invoke('cinema:companion',action,payload),
 playRemoteStream:(streamId:number,pickSubtitle=false):Promise<unknown>=>ipcRenderer.invoke('cinema:play-remote-stream',{streamId,pickSubtitle}),
 onTvRemote:(listener:(action:string)=>void)=>subscribe('avhub:tv-remote',value=>{if(typeof value==='string')listener(value);}),
 onCompanionAction:(listener:(action:unknown)=>void)=>subscribe('avhub:companion-action',listener),
});
contextBridge.exposeInMainWorld('cinemaScraper',Object.freeze({
 command:(input:unknown):Promise<unknown>=>ipcRenderer.invoke('cinema:scraper',input),
}));
