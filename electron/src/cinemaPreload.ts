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
 chooseFolder:(kind?:'media'|'screenshots'):Promise<unknown>=>ipcRenderer.invoke('cinema:choose-folder',kind),
 mediaAction:(mediaId:number,action:'reveal'|'open'):Promise<unknown>=>ipcRenderer.invoke('cinema:media-action',{mediaId,action}),
 appCommand:(command:'data-folder'|'project-page'):Promise<unknown>=>ipcRenderer.invoke('cinema:app-command',command),
 dataLocation:():Promise<unknown>=>ipcRenderer.invoke('cinema:data-location'),
 setTheme:(theme:'dark'|'light'):Promise<unknown>=>ipcRenderer.invoke('cinema:set-theme',theme),
 exportBackup:(full=false):Promise<unknown>=>ipcRenderer.invoke('cinema:export-backup',full),
 exportNfo:(onlyMatched=false):Promise<unknown>=>ipcRenderer.invoke('cinema:export-nfo',onlyMatched),
 restoreBackup:():Promise<unknown>=>ipcRenderer.invoke('cinema:restore-backup'),
 cancel:(id:string):Promise<void>=>ipcRenderer.invoke('cinema:cancel',id),
 playbackStatus:():Promise<unknown>=>ipcRenderer.invoke('cinema:playback',{action:'status'}),
 play:(mediaId:number,start=0,paused=false,replace=false):Promise<unknown>=>ipcRenderer.invoke('cinema:playback',{action:'open',mediaId,start,paused,replace}),
 showPlayback:(session:string):Promise<unknown>=>ipcRenderer.invoke('cinema:playback',{action:'show',session}),
 closePlayback:(session:string):Promise<unknown>=>ipcRenderer.invoke('cinema:playback',{action:'close',session}),
 onPlaybackState:(listener:(value:unknown)=>void)=>subscribe('avhub:native-state',listener),
 onPlaybackEvent:(listener:(value:unknown)=>void)=>subscribe('avhub:native-event',listener),
 onPlaybackClosed:(listener:(value:unknown)=>void)=>subscribe('avhub:native-closed',listener),
});
contextBridge.exposeInMainWorld('cinemaScraper',Object.freeze({
 command:(input:unknown):Promise<unknown>=>ipcRenderer.invoke('cinema:scraper',input),
}));
